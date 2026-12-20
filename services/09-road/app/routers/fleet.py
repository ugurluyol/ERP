from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import (
    RoadDriver,
    RoadNormSettings,
    RoadPartyRef,
    RoadTirCarnet,
    RoadTrailer,
    RoadTrip,
    RoadVehicle,
)
from app.schemas import (
    DriverCreateRequest,
    DriverUpdateRequest,
    TrailerCreateRequest,
    TrailerUpdateRequest,
    VehicleCreateRequest,
    VehicleUpdateRequest,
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
    compute_fleet_doc_issues,
    evaluate_vehicle_eligibility,
    today_iso,
)

router = APIRouter(prefix="/api/v1/road/fleet", tags=["Road Avtopark"])


@router.get("")
async def get_fleet_overview(request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    norm = await db.get(RoadNormSettings, tid)
    warn_days = norm.doc_warning_days if norm else 30

    vehicles = (await db.execute(select(RoadVehicle).where(RoadVehicle.tenant_id == tid))).scalars().all()
    trailers = (await db.execute(select(RoadTrailer).where(RoadTrailer.tenant_id == tid))).scalars().all()
    drivers = (await db.execute(select(RoadDriver).where(RoadDriver.tenant_id == tid))).scalars().all()
    tirs = (await db.execute(select(RoadTirCarnet).where(RoadTirCarnet.tenant_id == tid))).scalars().all()

    v_ser = [serialize_vehicle(v) for v in vehicles]
    tr_ser = [serialize_trailer(t) for t in trailers]
    d_ser = [serialize_driver(d) for d in drivers]
    tir_ser = [serialize_tir(c) for c in tirs]

    issues = compute_fleet_doc_issues(v_ser, tr_ser, d_ser, tir_ser, warn_days=warn_days)
    return {
        "vehicles": v_ser,
        "trailers": tr_ser,
        "drivers": d_ser,
        "issues": issues,
        "counts": {
            "vehicles_active": sum(1 for v in v_ser if v["is_active"]),
            "trailers_active": sum(1 for t in tr_ser if t["is_active"]),
            "drivers_active": sum(1 for d in d_ser if d["is_active"]),
            "issues_danger": sum(1 for i in issues if i["severity"] == "danger"),
            "issues_warn": sum(1 for i in issues if i["severity"] == "warn"),
        },
    }


@router.get("/eligibility")
async def check_wizard_eligibility(
    request: Request,
    scope: str = Query("int"),
    load_date: str = Query(""),
    est_days: int = Query(3),
    required_visas: str = Query("", description="Comma-separated visa codes e.g. RU,EU"),
    requires_platon: bool = Query(False),
    db: AsyncSession = Depends(get_db),
):
    """Situational Vehicle Eligibility Engine for 'Yeni reys' wizard."""
    tid = resolve_tenant(request)
    norm = await db.get(RoadNormSettings, tid)
    strict = bool(norm.doc_strict_mode) if norm else False

    vehicles = [serialize_vehicle(v) for v in (await db.execute(select(RoadVehicle).where(RoadVehicle.tenant_id == tid))).scalars().all()]
    trailers = [serialize_trailer(t) for t in (await db.execute(select(RoadTrailer).where(RoadTrailer.tenant_id == tid))).scalars().all()]
    drivers = [serialize_driver(d) for d in (await db.execute(select(RoadDriver).where(RoadDriver.tenant_id == tid))).scalars().all()]
    parties = [serialize_party(p) for p in (await db.execute(select(RoadPartyRef).where(RoadPartyRef.tenant_id == tid))).scalars().all()]
    trips = [serialize_trip(t, include_tasks=False) for t in (await db.execute(select(RoadTrip).where(RoadTrip.tenant_id == tid))).scalars().all()]
    tirs = [serialize_tir(c) for c in (await db.execute(select(RoadTirCarnet).where(RoadTirCarnet.tenant_id == tid))).scalars().all()]

    visas = [x.strip().upper() for x in required_visas.split(",") if x.strip()]
    evaluated = evaluate_vehicle_eligibility(
        vehicles,
        trailers,
        drivers,
        parties,
        trips,
        tirs,
        scope=scope,
        load_date_str=load_date or today_iso(),
        est_days=est_days,
        required_visas=visas,
        requires_platon=requires_platon,
        doc_strict_mode=strict,
    )
    return {
        "doc_strict_mode": strict,
        "eligible": [x for x in evaluated if x["eligible"]],
        "blocked": [x for x in evaluated if not x["eligible"]],
    }


@router.post("/vehicles")
async def create_vehicle(payload: VehicleCreateRequest, request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    plate = payload.plate_number.strip().upper()
    exists = (
        await db.execute(select(RoadVehicle).where(RoadVehicle.tenant_id == tid, RoadVehicle.plate_number == plate))
    ).scalar_one_or_none()
    if exists:
        raise HTTPException(status_code=409, detail=f"{plate} nömrəli maşın artıq mövcuddur")

    veh = RoadVehicle(
        tenant_id=tid,
        plate_number=plate,
        ownership_kind=payload.ownership_kind,
        brand=payload.brand,
        model=payload.model,
        year=payload.year,
        carrier_name=payload.carrier_name,
        attached_trailer_plate=payload.attached_trailer_plate.strip().upper(),
        default_driver_name=payload.default_driver_name,
        insurance_expiry=payload.insurance_expiry,
        tech_inspection_expiry=payload.tech_inspection_expiry,
        green_card_expiry=payload.green_card_expiry,
        tachograph_calib_expiry=payload.tachograph_calib_expiry,
        cmr_insurance_expiry=payload.cmr_insurance_expiry,
        platon_active=payload.platon_active,
        carrier_license_expiry=payload.carrier_license_expiry,
        has_gps=payload.has_gps,
        current_odometer_km=payload.current_odometer_km,
        notes=payload.notes,
        change_log=[{"date": today_iso(), "actor": actor, "note": "Avtoparka əlavə edildi"}],
    )
    db.add(veh)
    await record_audit(db, tid, actor, "CREATE", "vehicle", plate, f"Maşın əlavə edildi: {plate}")
    await db.commit()
    await db.refresh(veh)
    return {"vehicle": serialize_vehicle(veh)}


@router.patch("/vehicles/{vehicle_id}")
async def update_vehicle(vehicle_id: str, payload: VehicleUpdateRequest, request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    veh = (
        await db.execute(select(RoadVehicle).where(RoadVehicle.tenant_id == tid, RoadVehicle.id == vehicle_id))
    ).scalar_one_or_none()
    if not veh:
        raise HTTPException(status_code=404, detail="Maşın tapılmadı")

    updates = payload.model_dump(exclude_none=True)
    diff: dict = {}
    for k, val in updates.items():
        old = getattr(veh, k, None)
        if old != val:
            diff[k] = {"old": old, "new": val}
            setattr(veh, k, val)
    if diff:
        veh.change_log = (veh.change_log or []) + [
            {"date": today_iso(), "actor": actor, "note": ", ".join(f"{k}: {v['new']}" for k, v in diff.items())}
        ]
        await record_audit(db, tid, actor, "UPDATE", "vehicle", veh.plate_number, f"Maşın yeniləndi: {veh.plate_number}", diff)
        await db.commit()
        await db.refresh(veh)
    return {"vehicle": serialize_vehicle(veh)}


@router.post("/trailers")
async def create_trailer(payload: TrailerCreateRequest, request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    plate = payload.plate_number.strip().upper()
    exists = (
        await db.execute(select(RoadTrailer).where(RoadTrailer.tenant_id == tid, RoadTrailer.plate_number == plate))
    ).scalar_one_or_none()
    if exists:
        raise HTTPException(status_code=409, detail=f"{plate} nömrəli qoşqu artıq mövcuddur")

    tr = RoadTrailer(
        tenant_id=tid,
        plate_number=plate,
        trailer_type=payload.trailer_type,
        capacity_tons=payload.capacity_tons,
        volume_cbm=payload.volume_cbm,
        tech_inspection_expiry=payload.tech_inspection_expiry,
        assigned_truck_plate=payload.assigned_truck_plate.strip().upper(),
        notes=payload.notes,
        change_log=[{"date": today_iso(), "actor": actor, "note": "Qoşqu əlavə edildi"}],
    )
    db.add(tr)
    await record_audit(db, tid, actor, "CREATE", "trailer", plate, f"Qoşqu əlavə edildi: {plate}")
    await db.commit()
    await db.refresh(tr)
    return {"trailer": serialize_trailer(tr)}


@router.patch("/trailers/{trailer_id}")
async def update_trailer(trailer_id: str, payload: TrailerUpdateRequest, request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    tr = (
        await db.execute(select(RoadTrailer).where(RoadTrailer.tenant_id == tid, RoadTrailer.id == trailer_id))
    ).scalar_one_or_none()
    if not tr:
        raise HTTPException(status_code=404, detail="Qoşqu tapılmadı")

    updates = payload.model_dump(exclude_none=True)
    for k, val in updates.items():
        setattr(tr, k, val)
    tr.change_log = (tr.change_log or []) + [{"date": today_iso(), "actor": actor, "note": "Məlumat yeniləndi"}]
    await record_audit(db, tid, actor, "UPDATE", "trailer", tr.plate_number, f"Qoşqu yeniləndi: {tr.plate_number}", updates)
    await db.commit()
    await db.refresh(tr)
    return {"trailer": serialize_trailer(tr)}


@router.post("/drivers")
async def create_driver(payload: DriverCreateRequest, request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    drv = RoadDriver(
        tenant_id=tid,
        full_name=payload.full_name.strip(),
        employer_label=payload.employer_label,
        phone=payload.phone,
        telegram_handle=payload.telegram_handle,
        preferred_channel=payload.preferred_channel,
        license_categories=payload.license_categories,
        license_expiry=payload.license_expiry,
        passport_expiry=payload.passport_expiry,
        tachograph_card_expiry=payload.tachograph_card_expiry,
        qualification_expiry=payload.qualification_expiry,
        visas=payload.visas,
        default_truck_plate=payload.default_truck_plate.strip().upper(),
        notes=payload.notes,
        change_log=[{"date": today_iso(), "actor": actor, "note": "Sürücü əlavə edildi"}],
    )
    db.add(drv)
    await record_audit(db, tid, actor, "CREATE", "driver", drv.full_name, f"Sürücü əlavə edildi: {drv.full_name}")
    await db.commit()
    await db.refresh(drv)
    return {"driver": serialize_driver(drv)}


@router.patch("/drivers/{driver_id}")
async def update_driver(driver_id: str, payload: DriverUpdateRequest, request: Request, db: AsyncSession = Depends(get_db)):
    tid = resolve_tenant(request)
    actor = resolve_actor(request)
    drv = (
        await db.execute(select(RoadDriver).where(RoadDriver.tenant_id == tid, RoadDriver.id == driver_id))
    ).scalar_one_or_none()
    if not drv:
        raise HTTPException(status_code=404, detail="Sürücü tapılmadı")

    updates = payload.model_dump(exclude_none=True)
    for k, val in updates.items():
        setattr(drv, k, val)
    drv.change_log = (drv.change_log or []) + [{"date": today_iso(), "actor": actor, "note": "Sürücü məlumatı yeniləndi"}]
    await record_audit(db, tid, actor, "UPDATE", "driver", drv.full_name, f"Sürücü yeniləndi: {drv.full_name}", updates)
    await db.commit()
    await db.refresh(drv)
    return {"driver": serialize_driver(drv)}
