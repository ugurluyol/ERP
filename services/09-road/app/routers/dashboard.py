from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import (
    RoadDriver,
    RoadMessageLog,
    RoadNormSettings,
    RoadPartyRef,
    RoadTirCarnet,
    RoadTrailer,
    RoadTrip,
    RoadUndoSnapshot,
    RoadVehicle,
)
from app.services.serializers import (
    record_audit,
    resolve_actor,
    resolve_tenant,
    serialize_driver,
    serialize_party,
    serialize_tir,
    serialize_trailer,
    serialize_trip,
    serialize_vehicle,
)
from app.services.workflow_engine import (
    STAGES,
    compute_fleet_doc_issues,
    compute_message_queue,
    compute_operational_alerts,
    today_iso,
)

router = APIRouter(prefix="/api/v1/road", tags=["Road Dashboard & Undo"])


@router.get("/dashboard")
async def get_road_dashboard(request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    norm = await db.get(RoadNormSettings, tid)
    warn_days = norm.doc_warning_days if norm else 30
    ret_stage = norm.return_load_alert_stage if norm else 5

    trips_rows = (
        await db.execute(
            select(RoadTrip).where(RoadTrip.tenant_id == tid).order_by(desc(RoadTrip.created_at))
        )
    ).scalars().all()
    vehicles_rows = (await db.execute(select(RoadVehicle).where(RoadVehicle.tenant_id == tid))).scalars().all()
    trailers_rows = (await db.execute(select(RoadTrailer).where(RoadTrailer.tenant_id == tid))).scalars().all()
    drivers_rows = (await db.execute(select(RoadDriver).where(RoadDriver.tenant_id == tid))).scalars().all()
    tirs_rows = (await db.execute(select(RoadTirCarnet).where(RoadTirCarnet.tenant_id == tid))).scalars().all()
    parties_rows = (await db.execute(select(RoadPartyRef).where(RoadPartyRef.tenant_id == tid))).scalars().all()
    sent_rows = (
        await db.execute(
            select(RoadMessageLog).where(RoadMessageLog.tenant_id == tid, RoadMessageLog.sent_date == today_iso())
        )
    ).scalars().all()

    trips = [serialize_trip(t, include_tasks=True) for t in trips_rows]
    active_trips = [t for t in trips if t["current_stage"] < 9]
    vehicles = [serialize_vehicle(v) for v in vehicles_rows]
    trailers = [serialize_trailer(tr) for tr in trailers_rows]
    drivers = [serialize_driver(d) for d in drivers_rows]
    tirs = [serialize_tir(c) for c in tirs_rows]
    parties = [serialize_party(p) for p in parties_rows]

    doc_issues = compute_fleet_doc_issues(vehicles, trailers, drivers, tirs, warn_days=warn_days)
    alerts = compute_operational_alerts(trips, doc_issues, return_load_stage=ret_stage)
    msg_queue = compute_message_queue(trips, drivers, parties, {r.msg_key for r in sent_rows})

    busy_plates = {t["truck_plate"] for t in active_trips if t["truck_plate"] and t["current_stage"] < 7}
    active_vehicles = [v for v in vehicles if v["is_active"]]
    free_vehicles = [v for v in active_vehicles if v["plate_number"] not in busy_plates]

    latest_undo = (
        await db.execute(
            select(RoadUndoSnapshot)
            .where(RoadUndoSnapshot.tenant_id == tid, RoadUndoSnapshot.is_consumed == False)  # noqa: E712
            .order_by(desc(RoadUndoSnapshot.created_at))
            .limit(1)
        )
    ).scalar_one_or_none()

    return {
        "stages": STAGES,
        "kpis": {
            "active_trips": len(active_trips),
            "pending_attention": sum(1 for t in active_trips if t["pending_tasks_count"] > 0),
            "free_vehicles": len(free_vehicles),
            "total_vehicles": len(active_vehicles),
            "active_tir_carnets": sum(1 for c in tirs if c["status"] in ("anbar", "sur", "reys")),
            "return_load_needed": sum(
                1
                for t in active_trips
                if t["ownership_kind"] in ("oz", "ortaq")
                and t["current_stage"] in (ret_stage, 6)
                and not t["return_trip_code"]
            ),
            "messages_pending": len(msg_queue),
            "doc_alerts": len(doc_issues),
        },
        "alerts": alerts,
        "active_trips": active_trips[:12],
        "last_undo": {
            "id": latest_undo.id,
            "action_label": latest_undo.action_label,
        }
        if latest_undo
        else None,
    }


@router.get("/undo/latest")
async def get_latest_undo(request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    snap = (
        await db.execute(
            select(RoadUndoSnapshot)
            .where(RoadUndoSnapshot.tenant_id == tid, RoadUndoSnapshot.is_consumed == False)  # noqa: E712
            .order_by(desc(RoadUndoSnapshot.created_at))
            .limit(1)
        )
    ).scalar_one_or_none()
    return {
        "last_undo": {"id": snap.id, "action_label": snap.action_label} if snap else None
    }


@router.post("/undo")
async def perform_undo(request: Request, db: AsyncSession = Depends(get_db)):
    """Undo latest Road trip or TIR Carnet action (Ctrl+Z support)."""
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    snap = (
        await db.execute(
            select(RoadUndoSnapshot)
            .where(RoadUndoSnapshot.tenant_id == tid, RoadUndoSnapshot.is_consumed == False)  # noqa: E712
            .order_by(desc(RoadUndoSnapshot.created_at))
            .limit(1)
        )
    ).scalar_one_or_none()
    if not snap:
        raise HTTPException(status_code=404, detail="Geri alınacaq əməliyyat yoxdur")

    if snap.entity_type == "trip":
        trip = await db.get(RoadTrip, snap.entity_id)
        if not trip:
            raise HTTPException(status_code=404, detail="Reys tapılmadı")
        for k, v in (snap.previous_state or {}).items():
            if hasattr(trip, k):
                setattr(trip, k, v)
        ref = trip.trip_code
    elif snap.entity_type == "tir":
        carnet = await db.get(RoadTirCarnet, snap.entity_id)
        if not carnet:
            raise HTTPException(status_code=404, detail="TIR Carnet tapılmadı")
        for k, v in (snap.previous_state or {}).items():
            if hasattr(carnet, k):
                setattr(carnet, k, v)
        ref = carnet.carnet_no
    else:
        raise HTTPException(status_code=400, detail="Dəstəklənməyən undo növü")

    snap.is_consumed = True
    await record_audit(db, tid, actor, "UNDO", snap.entity_type, ref, f"Geri alındı: {snap.action_label}")
    await db.commit()

    next_snap = (
        await db.execute(
            select(RoadUndoSnapshot)
            .where(RoadUndoSnapshot.tenant_id == tid, RoadUndoSnapshot.is_consumed == False)  # noqa: E712
            .order_by(desc(RoadUndoSnapshot.created_at))
            .limit(1)
        )
    ).scalar_one_or_none()
    return {
        "undone": snap.action_label,
        "entity_type": snap.entity_type,
        "entity_id": snap.entity_id,
        "next_undo": {"id": next_snap.id, "action_label": next_snap.action_label} if next_snap else None,
    }
