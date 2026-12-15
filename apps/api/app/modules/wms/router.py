from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.contracts.events import EVENT_STORAGE_ACCRUED
from app.kernel.auth import RequestContext
from app.kernel.database import get_db
from app.kernel.entitlements import require_module
from app.kernel.entity_helpers import get_merged_columns, xlsx_streaming_response
from app.kernel.event_bus import DomainEvent, event_bus
from app.kernel.excel import export_rows_to_xlsx, parse_spreadsheet_bytes
from app.modules.wms.models import WarehouseItem

router = APIRouter(
    prefix="/api/v1/wms",
    tags=["Module 3: Warehouse Management (WMS)"],
    dependencies=[Depends(require_module("wms"))],
)

WMS_COLUMNS = [
    {"key": "sku_code", "label": "SKU / Kod"},
    {"key": "barcode", "label": "Barkod"},
    {"key": "item_name", "label": "Məhsul / Yük"},
    {"key": "customer_name", "label": "Müştəri"},
    {"key": "shipment_code", "label": "Daşıma №"},
    {"key": "zone", "label": "Zona"},
    {"key": "bin_location", "label": "Rəf / Hüceyrə"},
    {"key": "quantity", "label": "Say"},
    {"key": "unit", "label": "Vahid"},
    {"key": "volume_cbm", "label": "Həcm (CBM)"},
    {"key": "lot_number", "label": "Partiya"},
    {"key": "expiry_date", "label": "Son istifadə"},
    {"key": "accrued_fee_azn", "label": "Saxlama haqqı (₼)"},
    {"key": "status", "label": "Status"},
]


class WarehouseItemCreate(BaseModel):
    sku_code: str
    barcode: str = ""
    item_name: str
    customer_name: str
    shipment_code: str = ""
    zone: str = "ZONA-A"
    bin_location: str = "A-01-01"
    quantity: int = 1
    unit: str = "palet"
    weight_kg: float = 500.0
    volume_cbm: float = 2.4
    lot_number: str = ""
    expiry_date: str = ""
    is_cross_dock: bool = False
    damage_noted: bool = False
    daily_storage_fee_azn: float = 14.0
    days_stored: int = 1
    status: str = "in_stock"
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class CustomFieldsPatch(BaseModel):
    custom_fields: dict[str, Any]


def _serialize(w: WarehouseItem) -> dict:
    return {
        "id": w.id,
        "sku_code": w.sku_code,
        "barcode": w.barcode,
        "item_name": w.item_name,
        "customer_name": w.customer_name,
        "shipment_code": w.shipment_code,
        "zone": w.zone,
        "bin_location": w.bin_location,
        "quantity": w.quantity,
        "unit": w.unit,
        "weight_kg": w.weight_kg,
        "volume_cbm": w.volume_cbm,
        "lot_number": w.lot_number,
        "expiry_date": w.expiry_date,
        "is_cross_dock": w.is_cross_dock,
        "damage_noted": w.damage_noted,
        "daily_storage_fee_azn": w.daily_storage_fee_azn,
        "days_stored": w.days_stored,
        "accrued_fee_azn": round(w.daily_storage_fee_azn * w.days_stored * max(1, w.quantity), 2),
        "status": w.status,
        "custom_fields": w.custom_fields or {},
    }


@router.get("/items")
async def list_items(
    ctx: RequestContext = Depends(require_module("wms")),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(WarehouseItem).where(WarehouseItem.tenant_id == ctx.tenant_id).order_by(WarehouseItem.created_at.desc())
        )
    ).scalars().all()
    return [_serialize(r) for r in rows]


@router.get("/zones")
async def zone_summary(
    ctx: RequestContext = Depends(require_module("wms")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(WarehouseItem).where(WarehouseItem.tenant_id == ctx.tenant_id))).scalars().all()
    capacities = {"ZONA-A": 120, "ZONA-B": 100, "SOYUQ": 50, "CROSS-DOCK": 60}
    stats = {z: {"zone": z, "capacity_cbm": cap, "used_cbm": 0.0, "items": 0} for z, cap in capacities.items()}
    for r in rows:
        z = r.zone if r.zone in stats else "ZONA-A"
        stats[z]["used_cbm"] = round(stats[z]["used_cbm"] + r.volume_cbm, 1)
        stats[z]["items"] += 1
    for s in stats.values():
        s["occupancy_pct"] = round(min(100.0, (s["used_cbm"] / s["capacity_cbm"]) * 100.0), 1)
    return {"zones": list(stats.values())}


@router.post("/items")
async def create_item(
    body: WarehouseItemCreate,
    ctx: RequestContext = Depends(require_module("wms")),
    db: AsyncSession = Depends(get_db),
):
    w = WarehouseItem(tenant_id=ctx.tenant_id, **body.model_dump())
    db.add(w)
    await db.commit()
    await db.refresh(w)
    return _serialize(w)


@router.post("/items/{item_id}/bill-storage")
async def bill_storage_to_finance(
    item_id: str,
    ctx: RequestContext = Depends(require_module("wms")),
    db: AsyncSession = Depends(get_db),
):
    w = (await db.execute(select(WarehouseItem).where(WarehouseItem.id == item_id, WarehouseItem.tenant_id == ctx.tenant_id))).scalar_one_or_none()
    if not w:
        raise HTTPException(status_code=404, detail="Stok qeydi tapılmadı")
    fee_usd = round((w.daily_storage_fee_azn * w.days_stored * max(1, w.quantity)) / 1.70, 2)
    await event_bus.publish(
        DomainEvent(
            event_name=EVENT_STORAGE_ACCRUED,
            tenant_id=ctx.tenant_id,
            source_module="wms",
            payload={"shipment_code": w.shipment_code, "sku_code": w.sku_code, "amount": fee_usd},
        )
    )
    return {"billed_usd": fee_usd, "shipment_code": w.shipment_code, "event_published": EVENT_STORAGE_ACCRUED}


@router.patch("/items/{item_id}/custom-fields")
async def patch_item_custom(
    item_id: str,
    body: CustomFieldsPatch,
    ctx: RequestContext = Depends(require_module("wms")),
    db: AsyncSession = Depends(get_db),
):
    w = (await db.execute(select(WarehouseItem).where(WarehouseItem.id == item_id, WarehouseItem.tenant_id == ctx.tenant_id))).scalar_one_or_none()
    if not w:
        raise HTTPException(status_code=404, detail="Stok tapılmadı")
    w.custom_fields = {**(w.custom_fields or {}), **body.custom_fields}
    await db.commit()
    return _serialize(w)


@router.get("/items/export")
async def export_items(
    ctx: RequestContext = Depends(require_module("wms")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(WarehouseItem).where(WarehouseItem.tenant_id == ctx.tenant_id))).scalars().all()
    cols = await get_merged_columns(db, ctx.tenant_id, "wms_inventory", WMS_COLUMNS)
    return xlsx_streaming_response(export_rows_to_xlsx("Anbar Stoku", cols, [_serialize(r) for r in rows]), "uyol_wms_inventory.xlsx")


@router.get("/items/template")
async def template_items(
    ctx: RequestContext = Depends(require_module("wms")),
    db: AsyncSession = Depends(get_db),
):
    cols = await get_merged_columns(db, ctx.tenant_id, "wms_inventory", WMS_COLUMNS)
    sample = [{"sku_code": "SKU-9001", "barcode": "4760012345678", "item_name": "Elektrik avadanlıqları", "customer_name": "AzərSənaye MMC", "shipment_code": "UY-SHP-1001", "zone": "ZONA-A", "bin_location": "A-02-04", "quantity": 6, "unit": "palet", "volume_cbm": 9.6, "lot_number": "LOT-2026-12", "expiry_date": "2028-01-01", "accrued_fee_azn": 252, "status": "in_stock", "custom_fields": {}}]
    return xlsx_streaming_response(export_rows_to_xlsx("Anbar Şablonu", cols, sample), "uyol_wms_template.xlsx")


@router.post("/items/import")
async def import_items(
    file: UploadFile = File(...),
    ctx: RequestContext = Depends(require_module("wms")),
    db: AsyncSession = Depends(get_db),
):
    raw = await file.read()
    cols = await get_merged_columns(db, ctx.tenant_id, "wms_inventory", WMS_COLUMNS)
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "wms.xlsx", cols)
    imported = 0
    for idx, rec in enumerate(records):
        name = str(rec.get("item_name") or "").strip()
        if not name:
            errors.append({"row": idx + 2, "message": "Məhsul adı boşdur"})
            continue
        db.add(
            WarehouseItem(
                tenant_id=ctx.tenant_id,
                sku_code=str(rec.get("sku_code") or f"SKU-{idx + 500}"),
                barcode=str(rec.get("barcode") or ""),
                item_name=name,
                customer_name=str(rec.get("customer_name") or "Müştəri"),
                shipment_code=str(rec.get("shipment_code") or ""),
                zone=str(rec.get("zone") or "ZONA-A"),
                bin_location=str(rec.get("bin_location") or "A-01-01"),
                quantity=int(float(rec.get("quantity") or 1)),
                unit=str(rec.get("unit") or "palet"),
                volume_cbm=float(rec.get("volume_cbm") or 2.0),
                lot_number=str(rec.get("lot_number") or ""),
                expiry_date=str(rec.get("expiry_date") or ""),
                status=str(rec.get("status") or "in_stock"),
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}
