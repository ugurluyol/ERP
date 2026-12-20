from __future__ import annotations

from copy import deepcopy
from datetime import date, datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import RoadRouteRef, RoadTirCarnet, RoadTrip, RoadVehicle
from app.schemas import (
    CheckpointAddRequest,
    CheckpointUpdateRequest,
    DocToggleRequest,
    OdometerRecordRequest,
    RoadEventRequest,
    StageActionRequest,
    StopToggleRequest,
    TripCreateRequest,
    TripUpdateRequest,
    VehicleSwapRequest,
)
from app.services.serializers import (
    push_undo_snapshot,
    record_audit,
    resolve_actor,
    resolve_tenant,
    serialize_trip,
    snapshot_trip_state,
)
from app.services.workflow_engine import (
    STAGES,
    compute_stage_index,
    default_checkpoints_for_route,
    default_stages,
    today_iso,
)

router = APIRouter(prefix="/api/v1/road/trips", tags=["Road Trips"])


async def _next_trip_seq(db: AsyncSession, tenant_id: str) -> int:
    cnt = (
        await db.execute(select(func.count(RoadTrip.id)).where(RoadTrip.tenant_id == tenant_id))
    ).scalar_one()
    return 101 + int(cnt)


async def _get_trip_or_404(db: AsyncSession, tenant_id: str, trip_id_or_code: str) -> RoadTrip:
    q = select(RoadTrip).where(
        RoadTrip.tenant_id == tenant_id,
        (RoadTrip.id == trip_id_or_code) | (RoadTrip.trip_code == trip_id_or_code),
    )
    trip = (await db.execute(q)).scalar_one_or_none()
    if not trip:
        raise HTTPException(status_code=404, detail="Reys tapılmadı")
    return trip


@router.get("")
async def list_trips(
    request: Request,
    status: str = Query("all", description="all | active | pending | closed | return_needed"),
    scope: str = Query("all", description="all | dom | int"),
    q: str = Query(""),
    order_group: str = Query(""),
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    rows = (
        await db.execute(
            select(RoadTrip).where(RoadTrip.tenant_id == tid).order_by(desc(RoadTrip.created_at))
        )
    ).scalars().all()

    items = [serialize_trip(t, include_tasks=True) for t in rows]
    if scope in ("dom", "int"):
        items = [x for x in items if x["scope"] == scope]
    if order_group:
        items = [x for x in items if x["order_group_code"] == order_group]
    if status == "active":
        items = [x for x in items if x["current_stage"] < 9]
    elif status == "pending":
        items = [x for x in items if x["current_stage"] < 9 and x["pending_tasks_count"] > 0]
    elif status == "closed":
        items = [x for x in items if x["current_stage"] >= 9]
    elif status == "return_needed":
        items = [
            x
            for x in items
            if x["ownership_kind"] in ("oz", "ortaq")
            and x["current_stage"] in (5, 6)
            and not x["return_trip_code"]
        ]

    search = q.strip().lower()
    if search:
        items = [
            x
            for x in items
            if search
            in " ".join(
                [
                    x["trip_code"],
                    x["order_group_code"],
                    x["client_name"],
                    x["origin"],
                    x["destination"],
                    x["cargo_name"],
                    x["truck_plate"],
                    x["trailer_plate"],
                    x["driver_name"],
                ]
            ).lower()
        ]

    return {"stages": STAGES, "total": len(items), "trips": items}


@router.post("")
async def create_trip(
    payload: TripCreateRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    seq = await _next_trip_seq(db, tid)
    base_code = f"R-{seq}"

    # Look up matching route reference for borders/distance/days
    route_q = select(RoadRouteRef).where(
        RoadRouteRef.tenant_id == tid,
        RoadRouteRef.origin == payload.origin,
        RoadRouteRef.destination == payload.destination,
    )
    if payload.via_route:
        route_q = route_q.where(RoadRouteRef.via_name == payload.via_route)
    route_ref = (await db.execute(route_q.limit(1))).scalar_one_or_none()

    borders = (route_ref.borders if route_ref else []) or []
    distance_km = payload.distance_km or (route_ref.distance_km if route_ref else 0.0)
    est_days = payload.est_days or (route_ref.est_days if route_ref else 3)

    units = payload.units or [
        type("U", (), {"truck_plate": "", "trailer_plate": "", "driver_name": "", "ownership_kind": "oz", "carrier_name": "", "tir_carnet_no": ""})()
    ]
    is_multi = len(units) > 1
    created_trips: list[RoadTrip] = []

    stops_data = [
        {
            "id": s.id or f"stp-{uuid4().hex[:6]}",
            "type": s.type,
            "place": s.place,
            "who": s.who,
            "kg": s.kg,
            "arrived": s.arrived,
            "done": s.done,
            "doc_no": s.doc_no,
        }
        for s in payload.stops
    ]

    for idx, u in enumerate(units):
        code = f"{base_code}-{idx + 1}" if is_multi else base_code
        # Determine previous unloading odometer for this vehicle (deadhead km tracking)
        prev_odo_km = None
        if u.truck_plate:
            veh = (
                await db.execute(
                    select(RoadVehicle).where(
                        RoadVehicle.tenant_id == tid,
                        RoadVehicle.plate_number == u.truck_plate,
                    )
                )
            ).scalar_one_or_none()
            if veh and veh.current_odometer_km > 0:
                prev_odo_km = veh.current_odometer_km

        # Auto-complete Stage 0 (Order) and Stage 1 (Vehicle assigned) if truck is chosen
        init_done = 2 if u.truck_plate else 1
        stages = default_stages(init_done, payload.load_date or today_iso())
        cps = default_checkpoints_for_route(payload.origin, payload.destination, payload.scope, borders)

        trip = RoadTrip(
            tenant_id=tid,
            trip_code=code,
            order_group_code=base_code if is_multi else "",
            unit_index=(idx + 1) if is_multi else 0,
            scope=payload.scope,
            transport_mode=payload.transport_mode,
            client_name=payload.client_name,
            sender_name=payload.sender_name,
            receiver_name=payload.receiver_name,
            dispatcher_name=payload.dispatcher_name or actor,
            origin=payload.origin,
            destination=payload.destination,
            via_route=payload.via_route or (route_ref.via_name if route_ref else ""),
            distance_km=distance_km,
            est_days=est_days,
            load_date=payload.load_date or today_iso(),
            truck_plate=u.truck_plate,
            trailer_plate=u.trailer_plate,
            driver_name=u.driver_name,
            ownership_kind=u.ownership_kind,
            carrier_name=u.carrier_name,
            tir_carnet_no=u.tir_carnet_no,
            cargo_name=payload.cargo_name,
            cargo_kg=round(payload.cargo_kg / len(units), 1) if is_multi and payload.cargo_kg else payload.cargo_kg,
            cargo_m3=payload.cargo_m3,
            cargo_pcs=payload.cargo_pcs,
            cargo_pack=payload.cargo_pack,
            cargo_ldm=payload.cargo_ldm,
            cargo_type=payload.cargo_type,
            cargo_temp=payload.cargo_temp,
            cargo_adr=payload.cargo_adr,
            stages=stages,
            current_stage=compute_stage_index(stages),
            stops=deepcopy(stops_data),
            checkpoints=cps,
            docs={"req": {"got": True, "date": today_iso(), "file": ""}},
            odometer={"prev_unloading_km": prev_odo_km} if prev_odo_km is not None else {},
            events=[],
            changes=[],
            back_of_trip_code=payload.back_of_trip_code,
            notes=payload.notes,
        )
        db.add(trip)
        created_trips.append(trip)

        # If a TIR Carnet was attached on creation, move its status to 'reys'
        if u.tir_carnet_no:
            tir = (
                await db.execute(
                    select(RoadTirCarnet).where(
                        RoadTirCarnet.tenant_id == tid,
                        RoadTirCarnet.carnet_no == u.tir_carnet_no,
                    )
                )
            ).scalar_one_or_none()
            if tir and tir.status in ("anbar", "sur"):
                tir.status = "reys"
                tir.trip_code = code
                if u.driver_name:
                    tir.driver_name = u.driver_name
                if u.truck_plate:
                    tir.truck_plate = u.truck_plate
                tir.history = (tir.history or []) + [
                    {
                        "date": today_iso(),
                        "action": "Reysə bağlandı",
                        "driver": tir.driver_name,
                        "truck": tir.truck_plate,
                        "trip": code,
                        "note": f"{payload.origin} → {payload.destination}",
                        "actor": actor,
                    }
                ]

    # Link return trip back to outbound trip if this was created as a return load
    if payload.back_of_trip_code and created_trips:
        orig = (
            await db.execute(
                select(RoadTrip).where(
                    RoadTrip.tenant_id == tid,
                    RoadTrip.trip_code == payload.back_of_trip_code,
                )
            )
        ).scalar_one_or_none()
        if orig:
            orig.return_trip_code = created_trips[0].trip_code

    await record_audit(
        db,
        tid,
        actor,
        "CREATE",
        "trip",
        base_code,
        f"Yeni {'çox-maşınlı sifariş' if is_multi else 'reys'} yaradıldı: {base_code} ({payload.origin} → {payload.destination})",
        {"units": len(created_trips), "client": payload.client_name},
    )
    await db.commit()
    for tr in created_trips:
        await db.refresh(tr)

    return {
        "order_group_code": base_code if is_multi else "",
        "created_count": len(created_trips),
        "trips": [serialize_trip(tr) for tr in created_trips],
    }


@router.get("/{trip_id}")
async def get_trip(trip_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    trip = await _get_trip_or_404(db, tid, trip_id)
    siblings: list[dict] = []
    if trip.order_group_code:
        sibs = (
            await db.execute(
                select(RoadTrip)
                .where(RoadTrip.tenant_id == tid, RoadTrip.order_group_code == trip.order_group_code)
                .order_by(RoadTrip.unit_index)
            )
        ).scalars().all()
        siblings = [serialize_trip(s, include_tasks=False) for s in sibs]
    return {
        "stages": STAGES,
        "trip": serialize_trip(trip, include_tasks=True),
        "order_siblings": siblings,
    }


@router.patch("/{trip_id}")
async def update_trip(
    trip_id: str,
    payload: TripUpdateRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    trip = await _get_trip_or_404(db, tid, trip_id)
    prev = snapshot_trip_state(trip)

    diff: dict[str, dict] = {}
    updates = payload.model_dump(exclude_none=True)
    for field, val in updates.items():
        old_val = getattr(trip, field, None)
        if old_val != val:
            diff[field] = {"old": old_val, "new": val}
            setattr(trip, field, val)
    if "gps_last_location" in updates:
        trip.gps_updated_at = datetime.now(timezone.utc).isoformat()

    if diff:
        await push_undo_snapshot(db, tid, f"{trip.trip_code} məlumat düzəlişi", "trip", trip.id, prev)
        await record_audit(db, tid, actor, "UPDATE", "trip", trip.trip_code, f"{trip.trip_code} yeniləndi", diff)
        await db.commit()
        await db.refresh(trip)

    return {"trip": serialize_trip(trip)}


@router.post("/{trip_id}/stage")
async def update_trip_stage(
    trip_id: str,
    payload: StageActionRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    trip = await _get_trip_or_404(db, tid, trip_id)
    if payload.stage_index < 0 or payload.stage_index >= len(STAGES):
        raise HTTPException(status_code=400, detail="Yanlış mərhələ indeksi")

    prev = snapshot_trip_state(trip)
    stages = deepcopy(trip.stages or default_stages(0))
    while len(stages) < len(STAGES):
        stages.append({"index": len(stages), "done": False, "date": "", "time": "", "place": "", "note": ""})

    st = stages[payload.stage_index]
    now_t = datetime.now().strftime("%H:%M")
    st["done"] = payload.done
    if payload.done:
        st["date"] = payload.date or st.get("date") or today_iso()
        st["time"] = payload.time or st.get("time") or now_t
        if payload.place:
            st["place"] = payload.place
        if payload.note:
            st["note"] = payload.note
        # Ensure all earlier stages are marked done when advancing via one-click
        for j in range(payload.stage_index):
            if not stages[j].get("done"):
                stages[j]["done"] = True
                stages[j]["date"] = stages[j].get("date") or today_iso()
    else:
        # Reopening stage also reopens any subsequent stages so timeline stays consistent
        for j in range(payload.stage_index, len(STAGES)):
            stages[j]["done"] = False

    trip.stages = stages
    trip.current_stage = compute_stage_index(stages)

    # Auto-update attached TIR Carnet to 'reys' when loading stage (4) completes
    if payload.done and payload.stage_index == 4 and trip.tir_carnet_no:
        tir = (
            await db.execute(
                select(RoadTirCarnet).where(
                    RoadTirCarnet.tenant_id == tid,
                    RoadTirCarnet.carnet_no == trip.tir_carnet_no,
                )
            )
        ).scalar_one_or_none()
        if tir and tir.status in ("anbar", "sur"):
            tir.status = "reys"
            tir.trip_code = trip.trip_code

    st_name = STAGES[payload.stage_index]["name"]
    label = f"{trip.trip_code}: «{st_name}» {'tamamlandı' if payload.done else 'yenidən açıldı'}"
    await push_undo_snapshot(db, tid, label, "trip", trip.id, prev)
    await record_audit(db, tid, actor, "STAGE", "trip", trip.trip_code, label, {"stage": payload.stage_index, "done": payload.done})
    await db.commit()
    await db.refresh(trip)

    return {"trip": serialize_trip(trip)}


@router.post("/{trip_id}/checkpoints")
async def add_checkpoint(
    trip_id: str,
    payload: CheckpointAddRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    trip = await _get_trip_or_404(db, tid, trip_id)
    prev = snapshot_trip_state(trip)

    cps = deepcopy(trip.checkpoints or [])
    cps.append(
        {
            "id": f"cp-{uuid4().hex[:6]}",
            "name": payload.name.strip(),
            "kind": payload.kind,
            "done": False,
            "date": "",
            "time": "",
            "note": "",
            "cmr_stamp": False,
            "cmr_no_stamp": False,
        }
    )
    trip.checkpoints = cps
    await push_undo_snapshot(db, tid, f"{trip.trip_code}: yeni yol nöqtəsi ({payload.name})", "trip", trip.id, prev)
    await record_audit(db, tid, actor, "CHECKPOINT_ADD", "trip", trip.trip_code, f"Yol nöqtəsi əlavə edildi: {payload.name}")
    await db.commit()
    await db.refresh(trip)
    return {"trip": serialize_trip(trip)}


@router.patch("/{trip_id}/checkpoints")
async def update_checkpoint(
    trip_id: str,
    payload: CheckpointUpdateRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    trip = await _get_trip_or_404(db, tid, trip_id)
    cps = deepcopy(trip.checkpoints or [])
    if payload.cp_index < 0 or payload.cp_index >= len(cps):
        raise HTTPException(status_code=400, detail="Yol nöqtəsi tapılmadı")

    prev = snapshot_trip_state(trip)
    cp = cps[payload.cp_index]
    if payload.done is not None:
        cp["done"] = payload.done
        if payload.done and not cp.get("date"):
            cp["date"] = today_iso()
            cp["time"] = datetime.now().strftime("%H:%M")
    if payload.date is not None:
        cp["date"] = payload.date
    if payload.time is not None:
        cp["time"] = payload.time
    if payload.note is not None:
        cp["note"] = payload.note
    if payload.cmr_stamp is not None:
        cp["cmr_stamp"] = payload.cmr_stamp
        if payload.cmr_stamp:
            cp["cmr_no_stamp"] = False
    if payload.cmr_no_stamp is not None:
        cp["cmr_no_stamp"] = payload.cmr_no_stamp
        if payload.cmr_no_stamp:
            cp["cmr_stamp"] = False

    trip.checkpoints = cps
    if cp.get("done"):
        trip.gps_last_location = cp.get("name", "")
        trip.gps_updated_at = datetime.now(timezone.utc).isoformat()

    await push_undo_snapshot(db, tid, f"{trip.trip_code}: nöqtə yeniləndi ({cp.get('name')})", "trip", trip.id, prev)
    await record_audit(db, tid, actor, "CHECKPOINT", "trip", trip.trip_code, f"Nöqtə yeniləndi: {cp.get('name')}")
    await db.commit()
    await db.refresh(trip)
    return {"trip": serialize_trip(trip)}


@router.post("/{trip_id}/docs")
async def toggle_doc(
    trip_id: str,
    payload: DocToggleRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    trip = await _get_trip_or_404(db, tid, trip_id)
    prev = snapshot_trip_state(trip)

    docs = deepcopy(trip.docs or {})
    docs[payload.doc_key] = {
        "got": payload.got,
        "file": payload.file_name,
        "note": payload.note,
        "date": today_iso() if payload.got else "",
    }
    trip.docs = docs

    await push_undo_snapshot(db, tid, f"{trip.trip_code}: sənəd ({payload.doc_key})", "trip", trip.id, prev)
    await record_audit(db, tid, actor, "DOC", "trip", trip.trip_code, f"Sənəd statusu: {payload.doc_key} = {payload.got}")
    await db.commit()
    await db.refresh(trip)
    return {"trip": serialize_trip(trip)}


@router.post("/{trip_id}/odometer")
async def record_odometer(
    trip_id: str,
    payload: OdometerRecordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    trip = await _get_trip_or_404(db, tid, trip_id)
    if payload.side not in ("loading", "unloading"):
        raise HTTPException(status_code=400, detail="side yalnız 'loading' və ya 'unloading' ola bilər")

    prev = snapshot_trip_state(trip)
    odo = deepcopy(trip.odometer or {})
    odo[f"{payload.side}_km"] = payload.km
    odo[f"{payload.side}_dt"] = payload.recorded_at or today_iso()
    if payload.photo_name:
        odo[f"{payload.side}_photo"] = payload.photo_name
    trip.odometer = odo

    # Keep fleet vehicle's latest odometer up to date
    if trip.truck_plate:
        veh = (
            await db.execute(
                select(RoadVehicle).where(
                    RoadVehicle.tenant_id == tid,
                    RoadVehicle.plate_number == trip.truck_plate,
                )
            )
        ).scalar_one_or_none()
        if veh and payload.km > (veh.current_odometer_km or 0):
            veh.current_odometer_km = payload.km

    side_lbl = "Yükləmə" if payload.side == "loading" else "Boşaltma"
    await push_undo_snapshot(db, tid, f"{trip.trip_code}: {side_lbl} odometri ({payload.km} km)", "trip", trip.id, prev)
    await record_audit(db, tid, actor, "ODOMETER", "trip", trip.trip_code, f"{side_lbl} odometri qeydə alındı: {payload.km} km")
    await db.commit()
    await db.refresh(trip)
    return {"trip": serialize_trip(trip)}


@router.post("/{trip_id}/stops")
async def toggle_groupage_stop(
    trip_id: str,
    payload: StopToggleRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    trip = await _get_trip_or_404(db, tid, trip_id)
    prev = snapshot_trip_state(trip)

    stops = deepcopy(trip.stops or [])
    target = next((s for s in stops if s.get("id") == payload.stop_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Aralıq nöqtə tapılmadı")
    if payload.arrived is not None:
        target["arrived"] = payload.arrived
    if payload.done is not None:
        target["done"] = payload.done
    if payload.doc_no is not None:
        target["doc_no"] = payload.doc_no
    trip.stops = stops

    await push_undo_snapshot(db, tid, f"{trip.trip_code}: aralıq nöqtə ({target.get('place')})", "trip", trip.id, prev)
    await record_audit(db, tid, actor, "STOP", "trip", trip.trip_code, f"Qruppaj nöqtəsi yeniləndi: {target.get('place')}")
    await db.commit()
    await db.refresh(trip)
    return {"trip": serialize_trip(trip)}


@router.post("/{trip_id}/events")
async def add_road_event(
    trip_id: str,
    payload: RoadEventRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    trip = await _get_trip_or_404(db, tid, trip_id)
    prev = snapshot_trip_state(trip)

    events = deepcopy(trip.events or [])
    events.append(
        {
            "date": payload.date or today_iso(),
            "time": payload.time or datetime.now().strftime("%H:%M"),
            "type": payload.type,
            "place": payload.place,
            "note": payload.note,
        }
    )
    trip.events = events
    if payload.place:
        trip.gps_last_location = payload.place
        trip.gps_updated_at = datetime.now(timezone.utc).isoformat()

    await push_undo_snapshot(db, tid, f"{trip.trip_code}: hadisə ({payload.type})", "trip", trip.id, prev)
    await record_audit(db, tid, actor, "EVENT", "trip", trip.trip_code, f"Hadisə: {payload.type} · {payload.place}")
    await db.commit()
    await db.refresh(trip)
    return {"trip": serialize_trip(trip)}


@router.post("/{trip_id}/swap")
async def swap_vehicle_or_driver(
    trip_id: str,
    payload: VehicleSwapRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    trip = await _get_trip_or_404(db, tid, trip_id)
    if payload.change_type not in ("truck", "trailer", "driver"):
        raise HTTPException(status_code=400, detail="change_type yalnız truck | trailer | driver ola bilər")

    prev = snapshot_trip_state(trip)
    field_map = {"truck": "truck_plate", "trailer": "trailer_plate", "driver": "driver_name"}
    fld = field_map[payload.change_type]
    old_val = getattr(trip, fld)
    setattr(trip, fld, payload.new_value)

    changes = deepcopy(trip.changes or [])
    changes.append(
        {
            "date": today_iso(),
            "change_type": payload.change_type,
            "from_val": old_val,
            "to_val": payload.new_value,
            "reason": payload.reason,
            "place": payload.place,
            "note": payload.note,
        }
    )
    trip.changes = changes

    await push_undo_snapshot(db, tid, f"{trip.trip_code}: {payload.change_type} dəyişdi", "trip", trip.id, prev)
    await record_audit(db, tid, actor, "SWAP", "trip", trip.trip_code, f"{payload.change_type} dəyişdi: {old_val} → {payload.new_value}")
    await db.commit()
    await db.refresh(trip)
    return {"trip": serialize_trip(trip)}
