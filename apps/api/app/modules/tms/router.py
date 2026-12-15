from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.contracts.events import (
    EVENT_EPOD_CAPTURED,
    EVENT_QUOTE_ACCEPTED,
    EVENT_SHIPMENT_CREATED,
    EVENT_SHIPMENT_STATUS_CHANGED,
)
from app.kernel.auth import RequestContext
from app.kernel.database import AsyncSessionLocal, get_db
from app.kernel.entitlements import require_module
from app.kernel.entity_helpers import get_merged_columns, xlsx_streaming_response
from app.kernel.event_bus import DomainEvent, event_bus
from app.kernel.excel import export_rows_to_xlsx, parse_spreadsheet_bytes
from app.modules.tms.models import Shipment

router = APIRouter(
    prefix="/api/v1/tms",
    tags=["Module 2: Transportation & Freight Ops (TMS)"],
    dependencies=[Depends(require_module("tms"))],
)

SHIPMENT_COLUMNS = [
    {"key": "shipment_code", "label": "Daşıma №"},
    {"key": "tracking_code", "label": "İzləmə kodu"},
    {"key": "customer_name", "label": "Müştəri"},
    {"key": "mode", "label": "Növ"},
    {"key": "hierarchy_type", "label": "Struktur (MBL/HBL)"},
    {"key": "master_ref", "label": "Master Ref"},
    {"key": "origin", "label": "Çıxış"},
    {"key": "destination", "label": "Təyinat"},
    {"key": "carrier_name", "label": "Daşıyıcı"},
    {"key": "container_or_plate", "label": "Konteyner / Nömrə"},
    {"key": "weight_kg", "label": "Çəki (kq)"},
    {"key": "volume_cbm", "label": "Həcm (CBM)"},
    {"key": "status", "label": "Status"},
    {"key": "eta", "label": "ETA"},
    {"key": "last_free_day", "label": "Last Free Day"},
    {"key": "pod_status", "label": "POD"},
    {"key": "sell_price", "label": "Satış"},
    {"key": "currency", "label": "Valyuta"},
]

CITY_COORDS = {
    "bakı": (40.4093, 49.8671),
    "baku": (40.4093, 49.8671),
    "gəncə": (40.6828, 46.3606),
    "qəbələ": (40.9814, 47.8458),
    "istanbul": (41.0082, 28.9784),
    "poti": (42.1462, 41.6719),
    "tbilisi": (41.7151, 44.8271),
    "dubay": (25.2048, 55.2708),
    "dubai": (25.2048, 55.2708),
    "rotterdam": (51.9244, 4.4777),
    "hamburg": (53.5511, 9.9937),
    "şanxay": (31.2304, 121.4737),
    "shanghai": (31.2304, 121.4737),
    "moskva": (55.7558, 37.6173),
    "almatı": (43.2220, 76.8512),
    "frankfurt": (50.1109, 8.6821),
    "mersin": (36.8121, 34.6415),
}


def _guess_coords(place: str, default: tuple[float, float]) -> tuple[float, float]:
    low = place.lower()
    for k, coords in CITY_COORDS.items():
        if k in low:
            return coords
    return default


class ShipmentCreate(BaseModel):
    customer_name: str
    carrier_name: str = "U YOL Fleet"
    mode: str = "road"
    hierarchy_type: str = "direct"
    master_ref: str = ""
    incoterms: str = "DAP"
    origin: str
    destination: str
    cargo_description: str = "Ümumi kommersiya yükü"
    container_or_plate: str = ""
    weight_kg: float = 1000.0
    volume_cbm: float = 10.0
    capacity_cbm: float = 68.0
    packages: int = 10
    status: str = "booked"
    etd: str = "2026-12-15"
    eta: str = "2026-12-20"
    last_free_day: str = ""
    assigned_driver: str = ""
    buy_cost: float = 1500.0
    sell_price: float = 1950.0
    currency: str = "USD"
    notes: str = ""
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class ShipmentUpdate(BaseModel):
    status: Optional[str] = None
    progress_percent: Optional[int] = None
    eta: Optional[str] = None
    last_free_day: Optional[str] = None
    pod_status: Optional[str] = None
    assigned_driver: Optional[str] = None
    container_or_plate: Optional[str] = None
    milestone_note: Optional[str] = None
    custom_fields: Optional[dict[str, Any]] = None


class CustomFieldsPatch(BaseModel):
    custom_fields: dict[str, Any]


def _serialize(s: Shipment) -> dict:
    load_factor = round(min(100.0, (s.volume_cbm / s.capacity_cbm) * 100.0), 1) if s.capacity_cbm > 0 else 0.0
    margin = round(s.sell_price - s.buy_cost, 2)
    margin_pct = round((margin / s.sell_price) * 100.0, 1) if s.sell_price > 0 else 0.0
    return {
        "id": s.id,
        "shipment_code": s.shipment_code,
        "tracking_code": s.tracking_code,
        "hierarchy_type": s.hierarchy_type,
        "master_ref": s.master_ref,
        "quote_ref": s.quote_ref,
        "customer_name": s.customer_name,
        "carrier_name": s.carrier_name,
        "mode": s.mode,
        "incoterms": s.incoterms,
        "origin": s.origin,
        "destination": s.destination,
        "origin_lat": s.origin_lat,
        "origin_lng": s.origin_lng,
        "dest_lat": s.dest_lat,
        "dest_lng": s.dest_lng,
        "cargo_description": s.cargo_description,
        "container_or_plate": s.container_or_plate,
        "weight_kg": s.weight_kg,
        "volume_cbm": s.volume_cbm,
        "capacity_cbm": s.capacity_cbm,
        "load_factor_pct": load_factor,
        "packages": s.packages,
        "status": s.status,
        "progress_percent": s.progress_percent,
        "etd": s.etd,
        "eta": s.eta,
        "last_free_day": s.last_free_day,
        "pod_status": s.pod_status,
        "assigned_driver": s.assigned_driver,
        "buy_cost": s.buy_cost,
        "sell_price": s.sell_price,
        "margin": margin,
        "margin_percent": margin_pct,
        "currency": s.currency,
        "milestones": s.milestones or [],
        "notes": s.notes,
        "custom_fields": s.custom_fields or {},
    }


@router.get("/shipments")
async def list_shipments(
    mode: Optional[str] = None,
    status: Optional[str] = None,
    ctx: RequestContext = Depends(require_module("tms")),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Shipment).where(Shipment.tenant_id == ctx.tenant_id)
    if mode:
        stmt = stmt.where(Shipment.mode == mode)
    if status:
        stmt = stmt.where(Shipment.status == status)
    stmt = stmt.order_by(Shipment.created_at.desc())
    rows = (await db.execute(stmt)).scalars().all()
    return [_serialize(r) for r in rows]


@router.post("/shipments")
async def create_shipment(
    body: ShipmentCreate,
    ctx: RequestContext = Depends(require_module("tms")),
    db: AsyncSession = Depends(get_db),
):
    cnt = len((await db.execute(select(Shipment.id).where(Shipment.tenant_id == ctx.tenant_id))).all())
    olat, olng = _guess_coords(body.origin, (40.4093, 49.8671))
    dlat, dlng = _guess_coords(body.destination, (41.0082, 28.9784))
    code = f"UY-SHP-{cnt + 1001}"
    trk = f"UYOL-{uuid4().hex[:8].upper()}"

    s = Shipment(
        tenant_id=ctx.tenant_id,
        shipment_code=code,
        tracking_code=trk,
        origin_lat=olat,
        origin_lng=olng,
        dest_lat=dlat,
        dest_lng=dlng,
        milestones=[
            {
                "stage": "Sifariş yaradıldı",
                "location": body.origin,
                "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M"),
                "completed": True,
            }
        ],
        **body.model_dump(),
    )
    db.add(s)
    await db.commit()
    await db.refresh(s)

    await event_bus.publish(
        DomainEvent(
            event_name=EVENT_SHIPMENT_CREATED,
            tenant_id=ctx.tenant_id,
            source_module="tms",
            payload=_serialize(s),
        )
    )
    return _serialize(s)


@router.patch("/shipments/{shipment_id}")
async def update_shipment(
    shipment_id: str,
    body: ShipmentUpdate,
    ctx: RequestContext = Depends(require_module("tms")),
    db: AsyncSession = Depends(get_db),
):
    s = (
        await db.execute(
            select(Shipment).where(Shipment.id == shipment_id, Shipment.tenant_id == ctx.tenant_id)
        )
    ).scalar_one_or_none()
    if not s:
        raise HTTPException(status_code=404, detail="Daşıma tapılmadı")

    old_status = s.status
    for field in ("status", "progress_percent", "eta", "last_free_day", "pod_status", "assigned_driver", "container_or_plate"):
        val = getattr(body, field)
        if val is not None:
            setattr(s, field, val)
    if body.custom_fields is not None:
        s.custom_fields = {**(s.custom_fields or {}), **body.custom_fields}
    if body.milestone_note:
        ms = list(s.milestones or [])
        ms.append(
            {
                "stage": body.milestone_note,
                "location": s.destination if s.status == "delivered" else s.origin,
                "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M"),
                "completed": True,
            }
        )
        s.milestones = ms

    await db.commit()
    await db.refresh(s)

    if body.status and body.status != old_status:
        await event_bus.publish(
            DomainEvent(
                event_name=EVENT_SHIPMENT_STATUS_CHANGED,
                tenant_id=ctx.tenant_id,
                source_module="tms",
                payload={
                    "shipment_id": s.id,
                    "shipment_code": s.shipment_code,
                    "old_status": old_status,
                    "new_status": s.status,
                    "customer_name": s.customer_name,
                },
            )
        )
    return _serialize(s)


@router.patch("/shipments/{shipment_id}/custom-fields")
async def patch_shipment_custom(
    shipment_id: str,
    body: CustomFieldsPatch,
    ctx: RequestContext = Depends(require_module("tms")),
    db: AsyncSession = Depends(get_db),
):
    s = (
        await db.execute(
            select(Shipment).where(Shipment.id == shipment_id, Shipment.tenant_id == ctx.tenant_id)
        )
    ).scalar_one_or_none()
    if not s:
        raise HTTPException(status_code=404, detail="Daşıma tapılmadı")
    s.custom_fields = {**(s.custom_fields or {}), **body.custom_fields}
    await db.commit()
    return _serialize(s)


@router.get("/shipments/export")
async def export_shipments(
    ctx: RequestContext = Depends(require_module("tms")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(Shipment).where(Shipment.tenant_id == ctx.tenant_id))).scalars().all()
    cols = await get_merged_columns(db, ctx.tenant_id, "tms_shipments", SHIPMENT_COLUMNS)
    return xlsx_streaming_response(export_rows_to_xlsx("Daşımalar", cols, [_serialize(r) for r in rows]), "uyol_shipments.xlsx")


@router.get("/shipments/template")
async def template_shipments(
    ctx: RequestContext = Depends(require_module("tms")),
    db: AsyncSession = Depends(get_db),
):
    cols = await get_merged_columns(db, ctx.tenant_id, "tms_shipments", SHIPMENT_COLUMNS)
    sample = [
        {
            "shipment_code": "UY-SHP-9999",
            "tracking_code": "UYOL-DEMO99",
            "customer_name": "Xəzər Ticarət MMC",
            "mode": "road",
            "hierarchy_type": "direct",
            "master_ref": "",
            "origin": "Bakı, AZ",
            "destination": "İstanbul, TR",
            "carrier_name": "U YOL Fleet",
            "container_or_plate": "90-UY-777",
            "weight_kg": 12400,
            "volume_cbm": 44,
            "status": "booked",
            "eta": "2026-12-22",
            "last_free_day": "2026-12-26",
            "pod_status": "pending",
            "sell_price": 3450,
            "currency": "USD",
            "custom_fields": {},
        }
    ]
    return xlsx_streaming_response(export_rows_to_xlsx("Daşıma Şablonu", cols, sample), "uyol_shipments_template.xlsx")


@router.post("/shipments/import")
async def import_shipments(
    file: UploadFile = File(...),
    ctx: RequestContext = Depends(require_module("tms")),
    db: AsyncSession = Depends(get_db),
):
    raw = await file.read()
    cols = await get_merged_columns(db, ctx.tenant_id, "tms_shipments", SHIPMENT_COLUMNS)
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "shipments.xlsx", cols)
    cnt = len((await db.execute(select(Shipment.id).where(Shipment.tenant_id == ctx.tenant_id))).all())
    imported = 0
    for idx, rec in enumerate(records):
        cust = str(rec.get("customer_name") or "").strip()
        if not cust:
            errors.append({"row": idx + 2, "message": "Müştəri adı boşdur"})
            continue
        origin = str(rec.get("origin") or "Bakı, AZ")
        dest = str(rec.get("destination") or "İstanbul, TR")
        olat, olng = _guess_coords(origin, (40.4093, 49.8671))
        dlat, dlng = _guess_coords(dest, (41.0082, 28.9784))
        db.add(
            Shipment(
                tenant_id=ctx.tenant_id,
                shipment_code=str(rec.get("shipment_code") or f"UY-SHP-{cnt + imported + 1001}"),
                tracking_code=str(rec.get("tracking_code") or f"UYOL-{uuid4().hex[:8].upper()}"),
                hierarchy_type=str(rec.get("hierarchy_type") or "direct"),
                master_ref=str(rec.get("master_ref") or ""),
                customer_name=cust,
                carrier_name=str(rec.get("carrier_name") or "U YOL Fleet"),
                mode=str(rec.get("mode") or "road"),
                origin=origin,
                destination=dest,
                origin_lat=olat,
                origin_lng=olng,
                dest_lat=dlat,
                dest_lng=dlng,
                container_or_plate=str(rec.get("container_or_plate") or ""),
                weight_kg=float(rec.get("weight_kg") or 1000),
                volume_cbm=float(rec.get("volume_cbm") or 10),
                status=str(rec.get("status") or "booked"),
                eta=str(rec.get("eta") or "2026-12-25"),
                last_free_day=str(rec.get("last_free_day") or ""),
                pod_status=str(rec.get("pod_status") or "pending"),
                sell_price=float(rec.get("sell_price") or 0),
                currency=str(rec.get("currency") or "USD"),
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}


# ---------- Event Subscribers (Decoupled Microservice Integration) ----------

async def _on_quote_accepted(evt: DomainEvent) -> None:
    """When Commercial publishes quote.accepted, TMS autonomously creates a Booking."""
    p = evt.payload
    async with AsyncSessionLocal() as db:
        cnt = len((await db.execute(select(Shipment.id).where(Shipment.tenant_id == evt.tenant_id))).all())
        origin = p.get("origin", "Bakı, AZ")
        dest = p.get("destination", "İstanbul, TR")
        olat, olng = _guess_coords(origin, (40.4093, 49.8671))
        dlat, dlng = _guess_coords(dest, (41.0082, 28.9784))
        s = Shipment(
            tenant_id=evt.tenant_id,
            shipment_code=f"UY-SHP-{cnt + 1001}",
            tracking_code=f"UYOL-{uuid4().hex[:8].upper()}",
            quote_ref=p.get("quote_number", ""),
            customer_name=p.get("customer_name", "Müştəri"),
            mode=p.get("mode", "road"),
            origin=origin,
            destination=dest,
            origin_lat=olat,
            origin_lng=olng,
            dest_lat=dlat,
            dest_lng=dlng,
            cargo_description=p.get("cargo_description", "Ümumi yük"),
            weight_kg=float(p.get("weight_kg") or 1000),
            volume_cbm=float(p.get("volume_cbm") or 5),
            buy_cost=float(p.get("buy_cost") or 0),
            sell_price=float(p.get("sell_price") or 0),
            currency=p.get("currency", "USD"),
            status="booked",
            progress_percent=10,
            eta="2026-12-24",
            milestones=[
                {
                    "stage": f"Təklifdən ({p.get('quote_number')}) avtomatik yaradıldı",
                    "location": origin,
                    "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M"),
                    "completed": True,
                }
            ],
        )
        db.add(s)
        await db.commit()
        await db.refresh(s)
        await event_bus.publish(
            DomainEvent(
                event_name=EVENT_SHIPMENT_CREATED,
                tenant_id=evt.tenant_id,
                source_module="tms",
                payload=_serialize(s),
            )
        )


async def _on_epod_captured(evt: DomainEvent) -> None:
    """When Fleet Mobile API receives ePOD, TMS marks shipment delivered & POD signed."""
    code = evt.payload.get("shipment_code")
    if not code:
        return
    async with AsyncSessionLocal() as db:
        s = (
            await db.execute(
                select(Shipment).where(
                    Shipment.tenant_id == evt.tenant_id,
                    Shipment.shipment_code == code,
                )
            )
        ).scalar_one_or_none()
        if not s:
            return
        s.status = "delivered"
        s.progress_percent = 100
        s.pod_status = "signed"
        ms = list(s.milestones or [])
        ms.append(
            {
                "stage": f"ePOD təsdiqləndi ({evt.payload.get('recipient_name', 'Alıcı')})",
                "location": s.destination,
                "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M"),
                "completed": True,
            }
        )
        s.milestones = ms
        await db.commit()


def register_tms_events() -> None:
    event_bus.subscribe(EVENT_QUOTE_ACCEPTED, _on_quote_accepted)
    event_bus.subscribe(EVENT_EPOD_CAPTURED, _on_epod_captured)
