from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.contracts.events import EVENT_DRIVER_TELEMETRY, EVENT_EPOD_CAPTURED
from app.kernel.auth import RequestContext
from app.kernel.database import get_db
from app.kernel.entitlements import require_module
from app.kernel.entity_helpers import get_merged_columns, xlsx_streaming_response
from app.kernel.event_bus import DomainEvent, event_bus
from app.kernel.excel import export_rows_to_xlsx, parse_spreadsheet_bytes
from app.modules.fleet.models import FleetUnit

router = APIRouter(
    prefix="/api/v1/fleet",
    tags=["Module 8: Fleet, Drivers & Live Telemetry"],
    dependencies=[Depends(require_module("fleet"))],
)

mobile_router = APIRouter(
    prefix="/api/v1/mobile",
    tags=["Mobile App Ready API (External Driver/Customer Apps)"],
    dependencies=[Depends(require_module("fleet"))],
)

FLEET_COLUMNS = [
    {"key": "unit_code", "label": "Vahid kodu"},
    {"key": "driver_name", "label": "Sürücü"},
    {"key": "driver_phone", "label": "Telefon"},
    {"key": "vehicle_plate", "label": "Nömrə / Kod"},
    {"key": "vehicle_type", "label": "Nəqliyyat növü"},
    {"key": "status", "label": "Status"},
    {"key": "active_trip_code", "label": "Aktiv gediş"},
    {"key": "active_shipment_code", "label": "Daşıma №"},
    {"key": "origin_name", "label": "Çıxış"},
    {"key": "destination_name", "label": "Təyinat"},
    {"key": "speed_kmh", "label": "Sürət (km/s)"},
    {"key": "next_service_date", "label": "Texniki baxış"},
    {"key": "co2_kg_month", "label": "CO₂ (kq/ay)"},
]


class FleetUnitCreate(BaseModel):
    driver_name: str
    driver_phone: str = ""
    vehicle_plate: str
    vehicle_type: str = "tir"
    status: str = "en_route"
    active_trip_code: str = ""
    active_shipment_code: str = ""
    origin_name: str = "Bakı, AZ"
    destination_name: str = "İstanbul, TR"
    eta: str = "2026-12-20"
    current_lat: float = 40.4093
    current_lng: float = 49.8671
    speed_kmh: float = 75.0
    route_points: list[list[float]] = Field(default_factory=list)
    next_service_date: str = "2027-02-15"
    insurance_expiry: str = "2027-06-01"
    fuel_l_per_100km: float = 29.0
    co2_kg_month: float = 1250.0
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class TelemetryPingRequest(BaseModel):
    unit_code: str
    lat: float
    lng: float
    speed_kmh: float = 70.0
    heading: int = 0
    status: Optional[str] = None


class MobileEPodRequest(BaseModel):
    unit_code: str
    shipment_code: str
    recipient_name: str
    signature_data: str = "digital-signature-captured"
    photo_url: str = ""
    damage_reported: bool = False
    notes: str = ""


class CustomFieldsPatch(BaseModel):
    custom_fields: dict[str, Any]


def _serialize(u: FleetUnit) -> dict:
    return {
        "id": u.id,
        "unit_code": u.unit_code,
        "driver_name": u.driver_name,
        "driver_phone": u.driver_phone,
        "vehicle_plate": u.vehicle_plate,
        "vehicle_type": u.vehicle_type,
        "status": u.status,
        "active_trip_code": u.active_trip_code,
        "active_shipment_code": u.active_shipment_code,
        "origin_name": u.origin_name,
        "destination_name": u.destination_name,
        "eta": u.eta,
        "current_lat": u.current_lat,
        "current_lng": u.current_lng,
        "speed_kmh": u.speed_kmh,
        "heading": u.heading,
        "route_points": u.route_points or [],
        "route_progress": u.route_progress,
        "last_ping_at": u.last_ping_at,
        "next_service_date": u.next_service_date,
        "insurance_expiry": u.insurance_expiry,
        "fuel_l_per_100km": u.fuel_l_per_100km,
        "co2_kg_month": u.co2_kg_month,
        "custom_fields": u.custom_fields or {},
    }


def _interpolate_route(points: list[list[float]], progress: float) -> tuple[float, float]:
    if not points:
        return (40.4093, 49.8671)
    if len(points) == 1:
        return (points[0][0], points[0][1])
    p = max(0.0, min(1.0, progress))
    seg_total = len(points) - 1
    scaled = p * seg_total
    idx = min(int(scaled), seg_total - 1)
    frac = scaled - idx
    lat = points[idx][0] + (points[idx + 1][0] - points[idx][0]) * frac
    lng = points[idx][1] + (points[idx + 1][1] - points[idx][1]) * frac
    return (round(lat, 5), round(lng, 5))


@router.get("/units")
async def list_units(
    ctx: RequestContext = Depends(require_module("fleet")),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(FleetUnit).where(FleetUnit.tenant_id == ctx.tenant_id).order_by(FleetUnit.created_at.desc())
        )
    ).scalars().all()
    return [_serialize(r) for r in rows]


@router.post("/units")
async def create_unit(
    body: FleetUnitCreate,
    ctx: RequestContext = Depends(require_module("fleet")),
    db: AsyncSession = Depends(get_db),
):
    cnt = len((await db.execute(select(FleetUnit.id).where(FleetUnit.tenant_id == ctx.tenant_id))).all())
    u = FleetUnit(
        tenant_id=ctx.tenant_id,
        unit_code=f"FLT-{cnt + 101}",
        last_ping_at=datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
        **body.model_dump(),
    )
    db.add(u)
    await db.commit()
    await db.refresh(u)
    await event_bus.publish(
        DomainEvent(
            event_name=EVENT_DRIVER_TELEMETRY,
            tenant_id=ctx.tenant_id,
            source_module="fleet",
            payload=_serialize(u),
        )
    )
    return _serialize(u)


@router.post("/simulate-step")
async def simulate_gps_step(
    ctx: RequestContext = Depends(require_module("fleet")),
    db: AsyncSession = Depends(get_db),
):
    """Advances en-route global drivers along their routes and broadcasts live telemetry events."""
    rows = (
        await db.execute(select(FleetUnit).where(FleetUnit.tenant_id == ctx.tenant_id))
    ).scalars().all()
    updated = []
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    for u in rows:
        if u.status in ("en_route", "delayed") and u.route_points and len(u.route_points) >= 2:
            step = 0.04 if u.status == "en_route" else 0.015
            u.route_progress = (u.route_progress + step) % 1.0
            lat, lng = _interpolate_route(u.route_points, u.route_progress)
            u.current_lat = lat
            u.current_lng = lng
            u.last_ping_at = now_str
            payload = _serialize(u)
            updated.append(payload)
            await event_bus.publish(
                DomainEvent(
                    event_name=EVENT_DRIVER_TELEMETRY,
                    tenant_id=ctx.tenant_id,
                    source_module="fleet",
                    payload=payload,
                )
            )
    await db.commit()
    return {"updated_count": len(updated), "units": updated}


@router.patch("/units/{unit_id}/custom-fields")
async def patch_unit_custom(
    unit_id: str,
    body: CustomFieldsPatch,
    ctx: RequestContext = Depends(require_module("fleet")),
    db: AsyncSession = Depends(get_db),
):
    u = (await db.execute(select(FleetUnit).where(FleetUnit.id == unit_id, FleetUnit.tenant_id == ctx.tenant_id))).scalar_one_or_none()
    if not u:
        raise HTTPException(status_code=404, detail="Nəqliyyat vahidi tapılmadı")
    u.custom_fields = {**(u.custom_fields or {}), **body.custom_fields}
    await db.commit()
    return _serialize(u)


@router.get("/units/export")
async def export_units(
    ctx: RequestContext = Depends(require_module("fleet")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(FleetUnit).where(FleetUnit.tenant_id == ctx.tenant_id))).scalars().all()
    cols = await get_merged_columns(db, ctx.tenant_id, "fleet_units", FLEET_COLUMNS)
    return xlsx_streaming_response(export_rows_to_xlsx("Avtopark və Sürücülər", cols, [_serialize(r) for r in rows]), "uyol_fleet.xlsx")


@router.get("/units/template")
async def template_units(
    ctx: RequestContext = Depends(require_module("fleet")),
    db: AsyncSession = Depends(get_db),
):
    cols = await get_merged_columns(db, ctx.tenant_id, "fleet_units", FLEET_COLUMNS)
    sample = [{"unit_code": "FLT-999", "driver_name": "Kamran Həsənov", "driver_phone": "+994503334455", "vehicle_plate": "90-UY-445", "vehicle_type": "tir", "status": "en_route", "active_trip_code": "GDS-901", "active_shipment_code": "UY-SHP-1001", "origin_name": "Bakı, AZ", "destination_name": "İstanbul, TR", "speed_kmh": 78, "next_service_date": "2027-03-01", "co2_kg_month": 1300, "custom_fields": {}}]
    return xlsx_streaming_response(export_rows_to_xlsx("Avtopark Şablonu", cols, sample), "uyol_fleet_template.xlsx")


@router.post("/units/import")
async def import_units(
    file: UploadFile = File(...),
    ctx: RequestContext = Depends(require_module("fleet")),
    db: AsyncSession = Depends(get_db),
):
    raw = await file.read()
    cols = await get_merged_columns(db, ctx.tenant_id, "fleet_units", FLEET_COLUMNS)
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "fleet.xlsx", cols)
    cnt = len((await db.execute(select(FleetUnit.id).where(FleetUnit.tenant_id == ctx.tenant_id))).all())
    imported = 0
    for idx, rec in enumerate(records):
        drv = str(rec.get("driver_name") or "").strip()
        if not drv:
            errors.append({"row": idx + 2, "message": "Sürücü adı boşdur"})
            continue
        db.add(
            FleetUnit(
                tenant_id=ctx.tenant_id,
                unit_code=str(rec.get("unit_code") or f"FLT-{cnt + imported + 101}"),
                driver_name=drv,
                driver_phone=str(rec.get("driver_phone") or ""),
                vehicle_plate=str(rec.get("vehicle_plate") or f"99-UY-{cnt + imported + 100}"),
                vehicle_type=str(rec.get("vehicle_type") or "tir"),
                status=str(rec.get("status") or "idle"),
                active_trip_code=str(rec.get("active_trip_code") or ""),
                active_shipment_code=str(rec.get("active_shipment_code") or ""),
                origin_name=str(rec.get("origin_name") or "Bakı, AZ"),
                destination_name=str(rec.get("destination_name") or "İstanbul, TR"),
                speed_kmh=float(rec.get("speed_kmh") or 0),
                next_service_date=str(rec.get("next_service_date") or "2027-03-01"),
                co2_kg_month=float(rec.get("co2_kg_month") or 900),
                last_ping_at=datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}


# ---------- External Mobile App Ready Endpoints (/api/v1/mobile/*) ----------

@mobile_router.get("/trips")
async def mobile_list_trips(
    ctx: RequestContext = Depends(require_module("fleet")),
    db: AsyncSession = Depends(get_db),
):
    """Returns active driver 'gedişlər' formatted for the future U YOL Driver Mobile App."""
    rows = (await db.execute(select(FleetUnit).where(FleetUnit.tenant_id == ctx.tenant_id))).scalars().all()
    return {
        "terminology_note": "Sürücü tərəfdə 'gediş' termini istifadə olunur (U YOL Brend Kitabı v1.0).",
        "trips": [
            {
                "trip_code": u.active_trip_code or f"GDS-{u.unit_code}",
                "shipment_code": u.active_shipment_code,
                "driver_name": u.driver_name,
                "vehicle_plate": u.vehicle_plate,
                "route": f"{u.origin_name} → {u.destination_name}",
                "status": u.status,
                "eta": u.eta,
                "location": {"lat": u.current_lat, "lng": u.current_lng, "speed_kmh": u.speed_kmh},
            }
            for u in rows
        ],
    }


@mobile_router.post("/telemetry/ping")
async def mobile_telemetry_ping(
    body: TelemetryPingRequest,
    ctx: RequestContext = Depends(require_module("fleet")),
    db: AsyncSession = Depends(get_db),
):
    """Receives live GPS coordinates from Driver Mobile App and pushes them to the World Map."""
    u = (
        await db.execute(
            select(FleetUnit).where(FleetUnit.tenant_id == ctx.tenant_id, FleetUnit.unit_code == body.unit_code)
        )
    ).scalar_one_or_none()
    if not u:
        raise HTTPException(status_code=404, detail="Sürücü/vahid tapılmadı")
    u.current_lat = body.lat
    u.current_lng = body.lng
    u.speed_kmh = body.speed_kmh
    u.heading = body.heading
    if body.status:
        u.status = body.status
    u.last_ping_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    await db.commit()
    await db.refresh(u)

    payload = _serialize(u)
    await event_bus.publish(
        DomainEvent(
            event_name=EVENT_DRIVER_TELEMETRY,
            tenant_id=ctx.tenant_id,
            source_module="fleet",
            payload=payload,
        )
    )
    return {"accepted": True, "unit": payload}


@mobile_router.post("/epod")
async def mobile_submit_epod(
    body: MobileEPodRequest,
    ctx: RequestContext = Depends(require_module("fleet")),
    db: AsyncSession = Depends(get_db),
):
    """
    Receives digital ePOD from Driver Mobile App (or Dispatcher Simulator).
    Publishes EVENT_EPOD_CAPTURED -> TMS marks delivered + Finance auto-generates AR invoice!
    """
    await event_bus.publish(
        DomainEvent(
            event_name=EVENT_EPOD_CAPTURED,
            tenant_id=ctx.tenant_id,
            source_module="fleet",
            payload=body.model_dump(),
        )
    )
    return {
        "epod_recorded": True,
        "shipment_code": body.shipment_code,
        "event_published": EVENT_EPOD_CAPTURED,
        "message": "ePOD qəbul edildi: TMS statusu yeniləndi və Maliyyə modulunda faktura avtomatik yaradıldı.",
    }
