from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import get_db
from app.models import CarrierRate, Shipment, Vehicle, WarehouseItem
from app.routers.core import get_merged_columns, get_settings_row
from uyol_sdk.currency import currency_service
from uyol_sdk.excel import export_rows_to_xlsx, parse_spreadsheet_bytes, xlsx_response

router = APIRouter(prefix="/api/v1/logistics", tags=["Logistics: WMS, Carrier Rates, Dispatch & Consolidation"])

WMS_COLUMNS = [
    {"key": "sku_code", "label": "SKU / Kod"},
    {"key": "barcode", "label": "Barkod"},
    {"key": "item_name", "label": "Məhsul"},
    {"key": "customer_name", "label": "Müştəri"},
    {"key": "shipment_code", "label": "Daşıma №"},
    {"key": "zone", "label": "Zona"},
    {"key": "bin_location", "label": "Rəf"},
    {"key": "quantity", "label": "Say"},
    {"key": "volume_cbm", "label": "CBM"},
    {"key": "expiry_date", "label": "FEFO Tarix"},
    {"key": "total_storage_fee", "label": "Saxlama haqqı"},
    {"key": "storage_currency", "label": "Valyuta"},
    {"key": "status", "label": "Status"},
]

RATE_COLUMNS = [
    {"key": "rate_code", "label": "Tarif №"},
    {"key": "carrier_name", "label": "Daşıyıcı"},
    {"key": "mode", "label": "Növ"},
    {"key": "origin", "label": "Çıxış"},
    {"key": "destination", "label": "Təyinat"},
    {"key": "equipment", "label": "Avadanlıq"},
    {"key": "buy_rate", "label": "Alış qiyməti"},
    {"key": "surcharges", "label": "Əlavə rüsum"},
    {"key": "currency", "label": "Valyuta"},
    {"key": "total_base", "label": "Cəmi (Əsas valyutada)"},
    {"key": "transit_days", "label": "Tranzit (gün)"},
    {"key": "reliability_score", "label": "Reytinq"},
]


class WmsItemCreate(BaseModel):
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
    volume_cbm: float = 2.0
    lot_number: str = ""
    expiry_date: str = ""
    is_cross_dock: bool = False
    damage_noted: bool = False
    daily_storage_fee: float = 15.0
    storage_currency: str = "AZN"
    days_stored: int = 1
    status: str = "in_stock"
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class CarrierRateCreate(BaseModel):
    carrier_name: str
    mode: str = "road"
    origin: str
    destination: str
    equipment: str = "TIR 90m³"
    buy_rate: float
    surcharges: float = 0.0
    currency: str = "USD"
    transit_days: int = 5
    reliability_score: float = 4.7
    valid_until: str = "2027-06-30"
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class CustomFieldsPatch(BaseModel):
    custom_fields: dict[str, Any]


# ---------- WMS ----------

def _ser_wms(w: WarehouseItem, base_curr: str) -> dict:
    total = round(w.daily_storage_fee * w.days_stored * max(1, w.quantity), 2)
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
        "daily_storage_fee": w.daily_storage_fee,
        "storage_currency": w.storage_currency,
        "days_stored": w.days_stored,
        "total_storage_fee": total,
        "total_storage_base": currency_service.convert(total, w.storage_currency, base_curr),
        "base_currency": base_curr,
        "status": w.status,
        "custom_fields": w.custom_fields or {},
    }


@router.get("/wms/items")
async def list_wms(db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    rows = (
        await db.execute(
            select(WarehouseItem).where(WarehouseItem.tenant_id == config.default_tenant_id).order_by(WarehouseItem.created_at.desc())
        )
    ).scalars().all()
    return [_ser_wms(r, s.base_currency) for r in rows]


@router.get("/wms/zones")
async def wms_zones(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(WarehouseItem).where(WarehouseItem.tenant_id == config.default_tenant_id))).scalars().all()
    caps = {"ZONA-A": 120.0, "ZONA-B": 100.0, "SOYUQ": 50.0, "CROSS-DOCK": 60.0}
    res = {z: {"zone": z, "capacity_cbm": c, "used_cbm": 0.0, "items": 0} for z, c in caps.items()}
    for r in rows:
        z = r.zone if r.zone in res else "ZONA-A"
        res[z]["used_cbm"] = round(res[z]["used_cbm"] + r.volume_cbm, 1)
        res[z]["items"] += 1
    for item in res.values():
        item["occupancy_pct"] = round(min(100.0, (item["used_cbm"] / item["capacity_cbm"]) * 100.0), 1)
    return {"zones": list(res.values())}


@router.post("/wms/items")
async def create_wms(body: WmsItemCreate, db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    data = body.model_dump()
    data["storage_currency"] = data["storage_currency"].upper()
    w = WarehouseItem(tenant_id=config.default_tenant_id, **data)
    db.add(w)
    await db.commit()
    await db.refresh(w)
    return _ser_wms(w, s.base_currency)


@router.patch("/wms/items/{item_id}/custom-fields")
async def patch_wms_custom(item_id: str, body: CustomFieldsPatch, db: AsyncSession = Depends(get_db)):
    w = (await db.execute(select(WarehouseItem).where(WarehouseItem.id == item_id))).scalar_one_or_none()
    if not w:
        raise HTTPException(status_code=404, detail="Anbar qeydi tapılmadı")
    w.custom_fields = {**(w.custom_fields or {}), **body.custom_fields}
    await db.commit()
    s = await get_settings_row(db)
    return _ser_wms(w, s.base_currency)


@router.get("/wms/items/export")
async def export_wms(db: AsyncSession = Depends(get_db)):
    data = await list_wms(db)
    cols = await get_merged_columns(db, "logistics_wms", WMS_COLUMNS)
    return xlsx_response(export_rows_to_xlsx("Anbar Stoku", cols, data), "uyol_wms.xlsx")


@router.get("/wms/items/template")
async def template_wms(db: AsyncSession = Depends(get_db)):
    cols = await get_merged_columns(db, "logistics_wms", WMS_COLUMNS)
    sample = [{"sku_code": "SKU-9001", "barcode": "4760012345678", "item_name": "Avadanlıq", "customer_name": "Nümunə MMC", "shipment_code": "UY-LOG-1001", "zone": "ZONA-A", "bin_location": "A-01-02", "quantity": 4, "volume_cbm": 8, "expiry_date": "", "total_storage_fee": 120, "storage_currency": "AZN", "status": "in_stock", "custom_fields": {}}]
    return xlsx_response(export_rows_to_xlsx("Anbar Şablonu", cols, sample), "uyol_wms_template.xlsx")


@router.post("/wms/items/import")
async def import_wms(file: UploadFile = File(...), db: AsyncSession = Depends(get_db)):
    raw = await file.read()
    cols = await get_merged_columns(db, "logistics_wms", WMS_COLUMNS)
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "wms.xlsx", cols)
    imported = 0
    for idx, rec in enumerate(records):
        name = str(rec.get("item_name") or "").strip()
        if not name:
            errors.append({"row": idx + 2, "message": "Məhsul adı boşdur"})
            continue
        db.add(
            WarehouseItem(
                tenant_id=config.default_tenant_id,
                sku_code=str(rec.get("sku_code") or f"SKU-{idx + 500}"),
                barcode=str(rec.get("barcode") or ""),
                item_name=name,
                customer_name=str(rec.get("customer_name") or "Müştəri"),
                shipment_code=str(rec.get("shipment_code") or ""),
                zone=str(rec.get("zone") or "ZONA-A"),
                bin_location=str(rec.get("bin_location") or "A-01-01"),
                quantity=int(float(rec.get("quantity") or 1)),
                volume_cbm=float(rec.get("volume_cbm") or 2.0),
                expiry_date=str(rec.get("expiry_date") or ""),
                storage_currency=str(rec.get("storage_currency") or "AZN").upper(),
                status=str(rec.get("status") or "in_stock"),
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}


# ---------- Carrier Rates ----------

def _ser_rate(r: CarrierRate, base_curr: str) -> dict:
    total = round(r.buy_rate + r.surcharges, 2)
    return {
        "id": r.id,
        "rate_code": r.rate_code,
        "carrier_name": r.carrier_name,
        "mode": r.mode,
        "origin": r.origin,
        "destination": r.destination,
        "equipment": r.equipment,
        "buy_rate": r.buy_rate,
        "surcharges": r.surcharges,
        "currency": r.currency,
        "total_native": total,
        "total_base": currency_service.convert(total, r.currency, base_curr),
        "base_currency": base_curr,
        "transit_days": r.transit_days,
        "reliability_score": r.reliability_score,
        "valid_until": r.valid_until,
        "custom_fields": r.custom_fields or {},
    }


@router.get("/rates")
async def list_rates(db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    await currency_service.refresh(force=False)
    rows = (
        await db.execute(
            select(CarrierRate).where(CarrierRate.tenant_id == config.default_tenant_id).order_by(CarrierRate.created_at.desc())
        )
    ).scalars().all()
    return [_ser_rate(r, s.base_currency) for r in rows]


@router.post("/rates")
async def create_rate(body: CarrierRateCreate, db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    cnt = len((await db.execute(select(CarrierRate.id).where(CarrierRate.tenant_id == config.default_tenant_id))).all())
    data = body.model_dump()
    data["currency"] = data["currency"].upper()
    r = CarrierRate(tenant_id=config.default_tenant_id, rate_code=f"CR-{cnt + 101}", **data)
    db.add(r)
    await db.commit()
    await db.refresh(r)
    return _ser_rate(r, s.base_currency)


@router.patch("/rates/{rate_id}/custom-fields")
async def patch_rate_custom(rate_id: str, body: CustomFieldsPatch, db: AsyncSession = Depends(get_db)):
    r = (await db.execute(select(CarrierRate).where(CarrierRate.id == rate_id))).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="Tarif tapılmadı")
    r.custom_fields = {**(r.custom_fields or {}), **body.custom_fields}
    await db.commit()
    s = await get_settings_row(db)
    return _ser_rate(r, s.base_currency)


@router.get("/rates/export")
async def export_rates(db: AsyncSession = Depends(get_db)):
    data = await list_rates(db)
    cols = await get_merged_columns(db, "logistics_rates", RATE_COLUMNS)
    return xlsx_response(export_rows_to_xlsx("Daşıyıcı Tarifləri", cols, data), "uyol_carrier_rates.xlsx")


@router.get("/rates/template")
async def template_rates(db: AsyncSession = Depends(get_db)):
    cols = await get_merged_columns(db, "logistics_rates", RATE_COLUMNS)
    sample = [{"rate_code": "CR-999", "carrier_name": "Maersk Line", "mode": "sea_fcl", "origin": "Şanxay, CN", "destination": "Bakı, AZ", "equipment": "40'HC", "buy_rate": 3200, "surcharges": 350, "currency": "USD", "total_base": 6035, "transit_days": 28, "reliability_score": 4.7, "custom_fields": {}}]
    return xlsx_response(export_rows_to_xlsx("Tarif Şablonu", cols, sample), "uyol_rates_template.xlsx")


@router.post("/rates/import")
async def import_rates(file: UploadFile = File(...), db: AsyncSession = Depends(get_db)):
    raw = await file.read()
    cols = await get_merged_columns(db, "logistics_rates", RATE_COLUMNS)
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "rates.xlsx", cols)
    cnt = len((await db.execute(select(CarrierRate.id).where(CarrierRate.tenant_id == config.default_tenant_id))).all())
    imported = 0
    for idx, rec in enumerate(records):
        carrier = str(rec.get("carrier_name") or "").strip()
        if not carrier:
            errors.append({"row": idx + 2, "message": "Daşıyıcı adı boşdur"})
            continue
        db.add(
            CarrierRate(
                tenant_id=config.default_tenant_id,
                rate_code=str(rec.get("rate_code") or f"CR-{cnt + imported + 101}"),
                carrier_name=carrier,
                mode=str(rec.get("mode") or "road"),
                origin=str(rec.get("origin") or "İstanbul, TR"),
                destination=str(rec.get("destination") or "Bakı, AZ"),
                equipment=str(rec.get("equipment") or "TIR 90m³"),
                buy_rate=float(rec.get("buy_rate") or 0),
                surcharges=float(rec.get("surcharges") or 0),
                currency=str(rec.get("currency") or "USD").upper(),
                transit_days=int(float(rec.get("transit_days") or 5)),
                reliability_score=float(rec.get("reliability_score") or 4.5),
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}


# ---------- Consolidation & Dispatch Summary ----------

@router.get("/consolidations")
async def list_consolidations(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(Shipment).where(Shipment.tenant_id == config.default_tenant_id))).scalars().all()
    groups: dict[str, dict] = {}
    for s in rows:
        key = s.master_ref or s.vehicle_plate or s.shipment_code
        if key not in groups:
            groups[key] = {
                "group_code": key,
                "vehicle_plate": s.vehicle_plate or "Təyin edilməyib",
                "mode": s.mode,
                "capacity_cbm": s.capacity_cbm,
                "used_cbm": 0.0,
                "total_weight_kg": 0.0,
                "shipments": [],
            }
        groups[key]["used_cbm"] = round(groups[key]["used_cbm"] + s.volume_cbm, 1)
        groups[key]["total_weight_kg"] = round(groups[key]["total_weight_kg"] + s.weight_kg, 1)
        groups[key]["shipments"].append(
            {
                "shipment_code": s.shipment_code,
                "customer_name": s.customer_name,
                "hierarchy_type": s.hierarchy_type,
                "route": f"{s.origin} → {s.destination}",
                "volume_cbm": s.volume_cbm,
                "weight_kg": s.weight_kg,
            }
        )
    out = []
    for g in groups.values():
        g["occupancy_pct"] = round(min(100.0, (g["used_cbm"] / g["capacity_cbm"]) * 100.0), 1) if g["capacity_cbm"] > 0 else 0.0
        out.append(g)
    return {"consolidations": out}


@router.get("/dispatch-board")
async def dispatch_board(db: AsyncSession = Depends(get_db)):
    vehicles = (await db.execute(select(Vehicle).where(Vehicle.tenant_id == config.default_tenant_id))).scalars().all()
    shipments = (await db.execute(select(Shipment).where(Shipment.tenant_id == config.default_tenant_id))).scalars().all()
    return {
        "available_vehicles": [
            {
                "id": v.id,
                "plate_number": v.plate_number,
                "brand_model": f"{v.brand} {v.model}",
                "max_volume_cbm": v.max_volume_cbm,
                "driver": f"{v.driver_first_name} {v.driver_last_name}".strip(),
                "phone": v.driver_phone,
                "location": v.current_location,
            }
            for v in vehicles
            if v.status == "available"
        ],
        "active_dispatches": [
            {
                "id": s.id,
                "shipment_code": s.shipment_code,
                "customer_name": s.customer_name,
                "route": f"{s.origin} → {s.destination}",
                "vehicle_plate": s.vehicle_plate,
                "driver_display": s.driver_display,
                "dispatch_stage": s.dispatch_stage,
                "status": s.status,
                "eta": s.eta,
            }
            for s in shipments
        ],
    }
