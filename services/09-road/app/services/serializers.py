from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from urllib.parse import unquote

from fastapi import Request
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.models import (
    RoadAuditLog,
    RoadCargoPreset,
    RoadDriver,
    RoadPartyRef,
    RoadRouteRef,
    RoadTirCarnet,
    RoadTrailer,
    RoadTrip,
    RoadUndoSnapshot,
    RoadVehicle,
)
from app.services.workflow_engine import (
    STAGES,
    TIR_STATUSES,
    build_stage_tasks,
    compute_odometer_metrics,
    compute_stage_index,
    days_until,
)


def resolve_tenant(request: Request) -> str:
    return request.headers.get("X-Tenant-Id") or config.default_tenant_id


def resolve_actor(request: Request) -> str:
    raw = request.headers.get("X-User-Name") or "Dispetçer"
    try:
        return unquote(raw)
    except Exception:
        return raw


def serialize_trip(t: RoadTrip, include_tasks: bool = True) -> dict[str, Any]:
    stage_idx = compute_stage_index(t.stages)
    base = {
        "id": t.id,
        "trip_code": t.trip_code,
        "order_group_code": t.order_group_code,
        "unit_index": t.unit_index,
        "scope": t.scope,
        "transport_mode": t.transport_mode,
        "client_name": t.client_name,
        "sender_name": t.sender_name,
        "receiver_name": t.receiver_name,
        "dispatcher_name": t.dispatcher_name,
        "origin": t.origin,
        "destination": t.destination,
        "via_route": t.via_route,
        "distance_km": t.distance_km,
        "est_days": t.est_days,
        "load_date": t.load_date,
        "truck_plate": t.truck_plate,
        "trailer_plate": t.trailer_plate,
        "driver_name": t.driver_name,
        "ownership_kind": t.ownership_kind,
        "carrier_name": t.carrier_name,
        "cmr_number": t.cmr_number,
        "tir_carnet_no": t.tir_carnet_no,
        "cargo_name": t.cargo_name,
        "cargo_kg": t.cargo_kg,
        "cargo_m3": t.cargo_m3,
        "cargo_pcs": t.cargo_pcs,
        "cargo_pack": t.cargo_pack,
        "cargo_ldm": t.cargo_ldm,
        "cargo_type": t.cargo_type,
        "cargo_temp": t.cargo_temp,
        "cargo_adr": t.cargo_adr,
        "stages": t.stages or [],
        "current_stage": stage_idx,
        "current_stage_label": STAGES[stage_idx]["name"] if stage_idx < len(STAGES) else "Reys bağlandı",
        "stops": t.stops or [],
        "checkpoints": t.checkpoints or [],
        "docs": t.docs or {},
        "odometer": t.odometer or {},
        "odometer_metrics": compute_odometer_metrics(t.odometer, t.distance_km),
        "events": t.events or [],
        "changes": t.changes or [],
        "needs_return_load": t.needs_return_load,
        "return_trip_code": t.return_trip_code,
        "back_of_trip_code": t.back_of_trip_code,
        "gps_last_location": t.gps_last_location,
        "gps_updated_at": t.gps_updated_at,
        "notes": t.notes,
        "created_at": t.created_at.isoformat() if t.created_at else "",
        "updated_at": t.updated_at.isoformat() if t.updated_at else "",
    }
    if include_tasks:
        base["stage_tasks"] = {
            str(i): build_stage_tasks(base, i) for i in range(len(STAGES))
        }
        active_idx = min(stage_idx, len(STAGES) - 1)
        base["current_tasks"] = base["stage_tasks"][str(active_idx)]
        base["pending_tasks_count"] = sum(
            1 for x in base["current_tasks"] if x.get("required") and not x.get("done")
        )
    return base


def serialize_vehicle(v: RoadVehicle) -> dict[str, Any]:
    return {
        "id": v.id,
        "plate_number": v.plate_number,
        "ownership_kind": v.ownership_kind,
        "brand": v.brand,
        "model": v.model,
        "year": v.year,
        "carrier_name": v.carrier_name,
        "attached_trailer_plate": v.attached_trailer_plate,
        "default_driver_name": v.default_driver_name,
        "insurance_expiry": v.insurance_expiry,
        "tech_inspection_expiry": v.tech_inspection_expiry,
        "green_card_expiry": v.green_card_expiry,
        "tachograph_calib_expiry": v.tachograph_calib_expiry,
        "cmr_insurance_expiry": v.cmr_insurance_expiry,
        "platon_active": v.platon_active,
        "carrier_license_expiry": v.carrier_license_expiry,
        "has_gps": v.has_gps,
        "current_odometer_km": v.current_odometer_km,
        "current_location": v.current_location,
        "is_active": v.is_active,
        "notes": v.notes,
        "change_log": v.change_log or [],
    }


def serialize_trailer(tr: RoadTrailer) -> dict[str, Any]:
    return {
        "id": tr.id,
        "plate_number": tr.plate_number,
        "trailer_type": tr.trailer_type,
        "capacity_tons": tr.capacity_tons,
        "volume_cbm": tr.volume_cbm,
        "tech_inspection_expiry": tr.tech_inspection_expiry,
        "assigned_truck_plate": tr.assigned_truck_plate,
        "is_active": tr.is_active,
        "notes": tr.notes,
        "change_log": tr.change_log or [],
    }


def serialize_driver(d: RoadDriver) -> dict[str, Any]:
    return {
        "id": d.id,
        "full_name": d.full_name,
        "employer_label": d.employer_label,
        "phone": d.phone,
        "telegram_handle": d.telegram_handle,
        "preferred_channel": d.preferred_channel,
        "license_categories": d.license_categories,
        "license_expiry": d.license_expiry,
        "passport_expiry": d.passport_expiry,
        "tachograph_card_expiry": d.tachograph_card_expiry,
        "qualification_expiry": d.qualification_expiry,
        "visas": d.visas or [],
        "default_truck_plate": d.default_truck_plate,
        "is_active": d.is_active,
        "notes": d.notes,
        "change_log": d.change_log or [],
    }


def serialize_tir(c: RoadTirCarnet) -> dict[str, Any]:
    st_label, st_tone = TIR_STATUSES.get(c.status, (c.status, "neutral"))
    dl = days_until(c.valid_until)
    return {
        "id": c.id,
        "carnet_no": c.carnet_no,
        "pages_count": c.pages_count,
        "valid_until": c.valid_until,
        "days_left": dl,
        "status": c.status,
        "status_label": st_label,
        "status_tone": st_tone,
        "driver_name": c.driver_name,
        "truck_plate": c.truck_plate,
        "trip_code": c.trip_code,
        "lost_note": c.lost_note,
        "notes": c.notes,
        "history": c.history or [],
        "created_at": c.created_at.isoformat() if c.created_at else "",
    }


def serialize_route(r: RoadRouteRef) -> dict[str, Any]:
    return {
        "id": r.id,
        "origin": r.origin,
        "destination": r.destination,
        "via_name": r.via_name,
        "scope": r.scope,
        "distance_km": r.distance_km,
        "est_days": r.est_days,
        "borders": r.borders or [],
        "required_visas": r.required_visas or [],
        "requires_platon": r.requires_platon,
    }


def serialize_party(p: RoadPartyRef) -> dict[str, Any]:
    return {
        "id": p.id,
        "party_type": p.party_type,
        "name": p.name,
        "entity_kind": p.entity_kind,
        "phone": p.phone,
        "telegram_handle": p.telegram_handle,
        "preferred_channel": p.preferred_channel,
        "email": p.email,
        "license_expiry": p.license_expiry,
        "cmr_insurance_expiry": p.cmr_insurance_expiry,
        "notes": p.notes,
    }


def serialize_cargo_preset(c: RoadCargoPreset) -> dict[str, Any]:
    return {
        "id": c.id,
        "name": c.name,
        "default_pack": c.default_pack,
        "default_trailer_type": c.default_trailer_type,
        "default_temp": c.default_temp,
    }


def snapshot_trip_state(t: RoadTrip) -> dict[str, Any]:
    return {
        "client_name": t.client_name,
        "sender_name": t.sender_name,
        "receiver_name": t.receiver_name,
        "origin": t.origin,
        "destination": t.destination,
        "via_route": t.via_route,
        "load_date": t.load_date,
        "truck_plate": t.truck_plate,
        "trailer_plate": t.trailer_plate,
        "driver_name": t.driver_name,
        "ownership_kind": t.ownership_kind,
        "carrier_name": t.carrier_name,
        "cmr_number": t.cmr_number,
        "tir_carnet_no": t.tir_carnet_no,
        "cargo_name": t.cargo_name,
        "cargo_kg": t.cargo_kg,
        "cargo_m3": t.cargo_m3,
        "cargo_pcs": t.cargo_pcs,
        "cargo_pack": t.cargo_pack,
        "cargo_ldm": t.cargo_ldm,
        "cargo_type": t.cargo_type,
        "cargo_temp": t.cargo_temp,
        "cargo_adr": t.cargo_adr,
        "stages": t.stages,
        "current_stage": t.current_stage,
        "stops": t.stops,
        "checkpoints": t.checkpoints,
        "docs": t.docs,
        "odometer": t.odometer,
        "events": t.events,
        "changes": t.changes,
        "gps_last_location": t.gps_last_location,
        "notes": t.notes,
    }


async def push_undo_snapshot(
    db: AsyncSession,
    tenant_id: str,
    action_label: str,
    entity_type: str,
    entity_id: str,
    previous_state: dict[str, Any],
) -> None:
    db.add(
        RoadUndoSnapshot(
            tenant_id=tenant_id,
            action_label=action_label,
            entity_type=entity_type,
            entity_id=entity_id,
            previous_state=previous_state,
        )
    )
    # Trim undo stack to latest 30 active snapshots per tenant
    old_snaps = (
        await db.execute(
            select(RoadUndoSnapshot)
            .where(RoadUndoSnapshot.tenant_id == tenant_id, RoadUndoSnapshot.is_consumed == False)  # noqa: E712
            .order_by(desc(RoadUndoSnapshot.created_at))
            .offset(30)
        )
    ).scalars().all()
    for s in old_snaps:
        await db.delete(s)


async def record_audit(
    db: AsyncSession,
    tenant_id: str,
    actor: str,
    action: str,
    entity_type: str,
    entity_ref: str,
    summary: str,
    diff: dict[str, Any] | None = None,
) -> None:
    db.add(
        RoadAuditLog(
            tenant_id=tenant_id,
            actor_name=actor,
            action=action,
            entity_type=entity_type,
            entity_ref=entity_ref,
            summary=summary,
            diff=diff or {},
        )
    )
