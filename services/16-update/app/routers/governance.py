from __future__ import annotations

import csv
import io
import json
from collections import defaultdict
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import JSONResponse, StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.calculations import compute_shipment_financials
from app.config import config
from app.database import get_db
from app.models import (
    AuditLog,
    CarrierRate,
    EnabledCurrency,
    LogisticsDriver,
    Shipment,
    ShipmentExpense,
    Vehicle,
    WarehouseItem,
)
from app.routers.core import get_merged_columns, get_settings_row
from uyol_sdk.currency import SUPPORTED_CURRENCIES, currency_service
from uyol_sdk.excel import export_rows_to_xlsx, parse_spreadsheet_bytes, xlsx_response

router = APIRouter(prefix="/api/v1/logistics", tags=["Logistics: Valyuta, Sürücülər, Loglar & Statistika"])


# ============================================================================
# 1. VALYUTA (Active ONLY when Finance service is NOT purchased)
# ============================================================================

class CurrencyAddRequest(BaseModel):
    code: str = Field(..., min_length=2, max_length=10)
    symbol: Optional[str] = None
    name: Optional[str] = None


class BaseCurrencyRequest(BaseModel):
    base_currency: str = Field(..., min_length=2, max_length=10)


@router.get("/currencies")
async def list_managed_currencies(db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    await currency_service.refresh(force=False)
    rows = (
        await db.execute(
            select(EnabledCurrency)
            .where(EnabledCurrency.tenant_id == config.default_tenant_id)
            .order_by(EnabledCurrency.created_at.asc())
        )
    ).scalars().all()

    fx = currency_service.snapshot(base_currency=s.base_currency)
    items = [
        {
            "id": r.id,
            "code": r.code,
            "symbol": r.symbol or r.code,
            "name": r.name or r.code,
            "is_base": r.code.upper() == s.base_currency.upper(),
            "rate_to_base": fx["rates_to_base"].get(r.code.upper(), currency_service.rate_between(r.code, s.base_currency)),
        }
        for r in rows
    ]
    return {
        "finance_service_enabled": s.finance_service_enabled,
        "base_currency": s.base_currency,
        "fx_source": fx["source"],
        "fx_is_live": fx["is_live"],
        "fx_updated_at": fx["updated_at"],
        "currencies": items,
        "available_catalog": SUPPORTED_CURRENCIES,
    }


@router.post("/currencies")
async def add_currency(body: CurrencyAddRequest, db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    if s.finance_service_enabled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Maliyyə servisi aktiv olduğu üçün valyutalar Maliyyə servisindən idarə olunur.",
        )
    code = body.code.strip().upper()
    existing = (
        await db.execute(
            select(EnabledCurrency).where(
                EnabledCurrency.tenant_id == config.default_tenant_id,
                EnabledCurrency.code == code,
            )
        )
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=400, detail=f"{code} valyutası artıq mövcuddur.")

    catalog_match = next((c for c in SUPPORTED_CURRENCIES if c["code"] == code), None)
    cur = EnabledCurrency(
        tenant_id=config.default_tenant_id,
        code=code,
        symbol=(body.symbol or (catalog_match["symbol"] if catalog_match else code)).strip(),
        name=(body.name or (catalog_match["name"] if catalog_match else code)).strip(),
    )
    db.add(cur)
    await db.commit()
    await db.refresh(cur)
    return {"id": cur.id, "code": cur.code, "symbol": cur.symbol, "name": cur.name}


@router.delete("/currencies/{currency_id}")
async def delete_currency(currency_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    if s.finance_service_enabled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Maliyyə servisi aktiv olduğu üçün valyutalar Maliyyə servisindən idarə olunur.",
        )
    cur = (
        await db.execute(
            select(EnabledCurrency).where(
                EnabledCurrency.id == currency_id,
                EnabledCurrency.tenant_id == config.default_tenant_id,
            )
        )
    ).scalar_one_or_none()
    if not cur:
        raise HTTPException(status_code=404, detail="Valyuta tapılmadı")
    if cur.code.upper() == s.base_currency.upper():
        raise HTTPException(status_code=400, detail="Əsas valyutanı silmək olmaz. Əvvəlcə başqa əsas valyuta seçin.")
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="16-update",
        entity_type="update_currency",
        entity_label="Valyuta (Update)",
        entity_id=cur.id,
        title=f"{cur.code} ({cur.symbol})",
        obj=cur,
        request=request,
    )
    await db.delete(cur)
    await db.commit()
    return {"deleted": True, "code": cur.code, "in_recycle_bin": True}


@router.patch("/currencies/base")
async def set_base_currency(body: BaseCurrencyRequest, db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    if s.finance_service_enabled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Maliyyə servisi aktiv olduğu üçün əsas valyuta Maliyyə servisindən təyin olunur.",
        )
    code = body.base_currency.strip().upper()
    s.base_currency = code
    await db.commit()
    return {"base_currency": s.base_currency}


# ============================================================================
# 2. SÜRÜCÜLƏR (Active ONLY when HR / İnsan Resursları service is NOT purchased)
# ============================================================================

DRIVER_COLUMNS = [
    {"key": "first_name", "label": "Ad"},
    {"key": "last_name", "label": "Soyad"},
    {"key": "phone", "label": "Mobil nömrə"},
    {"key": "license_number", "label": "Sürücülük vəsiqəsi"},
    {"key": "status", "label": "Status"},
    {"key": "notes", "label": "Qeyd"},
]


class DriverCreate(BaseModel):
    first_name: str = Field(..., min_length=1, max_length=80)
    last_name: str = Field(..., min_length=1, max_length=80)
    phone: str = Field(..., min_length=5, max_length=40)
    license_number: str = ""
    status: str = "active"
    notes: str = ""
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class DriverUpdate(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    phone: Optional[str] = None
    license_number: Optional[str] = None
    status: Optional[str] = None
    notes: Optional[str] = None
    custom_fields: Optional[dict[str, Any]] = None


class CustomFieldsPatch(BaseModel):
    custom_fields: dict[str, Any]


def _ser_driver(d: LogisticsDriver) -> dict:
    return {
        "id": d.id,
        "first_name": d.first_name,
        "last_name": d.last_name,
        "full_name": f"{d.first_name} {d.last_name}".strip(),
        "phone": d.phone,
        "license_number": d.license_number,
        "status": d.status,
        "notes": d.notes,
        "custom_fields": d.custom_fields or {},
    }


@router.get("/drivers/export")
async def export_drivers(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(LogisticsDriver).where(LogisticsDriver.tenant_id == config.default_tenant_id))).scalars().all()
    cols = await get_merged_columns(db, "logistics_drivers", DRIVER_COLUMNS)
    return xlsx_response(export_rows_to_xlsx("Sürücülər", cols, [_ser_driver(r) for r in rows]), "uyol_drivers.xlsx")


@router.get("/drivers/template")
async def template_drivers(db: AsyncSession = Depends(get_db)):
    cols = await get_merged_columns(db, "logistics_drivers", DRIVER_COLUMNS)
    sample = [{"first_name": "Nurlan", "last_name": "Əliyev", "phone": "+994 50 123 45 67", "license_number": "AZ-CE-12345", "status": "active", "notes": "", "custom_fields": {}}]
    return xlsx_response(export_rows_to_xlsx("Sürücü Şablonu", cols, sample), "uyol_drivers_template.xlsx")


@router.post("/drivers/import")
async def import_drivers(file: UploadFile = File(...), db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    if s.hr_service_enabled:
        raise HTTPException(status_code=403, detail="HR servisi aktivdir — sürücülər HR servisindən idarə olunur.")
    raw = await file.read()
    cols = await get_merged_columns(db, "logistics_drivers", DRIVER_COLUMNS)
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "drivers.xlsx", cols)
    imported = 0
    for idx, rec in enumerate(records):
        fn = str(rec.get("first_name") or "").strip()
        ln = str(rec.get("last_name") or "").strip()
        ph = str(rec.get("phone") or "").strip()
        if not fn or not ph:
            errors.append({"row": idx + 2, "message": "Ad və mobil nömrə məcburidir"})
            continue
        db.add(
            LogisticsDriver(
                tenant_id=config.default_tenant_id,
                first_name=fn,
                last_name=ln or "-",
                phone=ph,
                license_number=str(rec.get("license_number") or ""),
                status=str(rec.get("status") or "active"),
                notes=str(rec.get("notes") or ""),
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}


@router.get("/drivers")
async def list_drivers(db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    rows = (
        await db.execute(
            select(LogisticsDriver)
            .where(LogisticsDriver.tenant_id == config.default_tenant_id)
            .order_by(LogisticsDriver.created_at.desc())
        )
    ).scalars().all()
    return {
        "hr_service_enabled": s.hr_service_enabled,
        "drivers": [_ser_driver(r) for r in rows],
    }


@router.post("/drivers")
async def create_driver(body: DriverCreate, db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    if s.hr_service_enabled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="İnsan Resursları (HR) servisi aktiv olduğu üçün sürücülər HR servisindən idarə olunur.",
        )
    d = LogisticsDriver(tenant_id=config.default_tenant_id, **body.model_dump())
    db.add(d)
    await db.commit()
    await db.refresh(d)
    return _ser_driver(d)


@router.patch("/drivers/{driver_id}")
async def update_driver(driver_id: str, body: DriverUpdate, db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    if s.hr_service_enabled:
        raise HTTPException(status_code=403, detail="HR servisi aktivdir.")
    d = (
        await db.execute(
            select(LogisticsDriver).where(
                LogisticsDriver.id == driver_id, LogisticsDriver.tenant_id == config.default_tenant_id
            )
        )
    ).scalar_one_or_none()
    if not d:
        raise HTTPException(status_code=404, detail="Sürücü tapılmadı")
    for k, val in body.model_dump(exclude_none=True).items():
        if k == "custom_fields":
            d.custom_fields = {**(d.custom_fields or {}), **val}
        else:
            setattr(d, k, val)
    await db.commit()
    await db.refresh(d)
    return _ser_driver(d)


@router.patch("/drivers/{driver_id}/custom-fields")
async def patch_driver_custom(driver_id: str, body: CustomFieldsPatch, db: AsyncSession = Depends(get_db)):
    d = (await db.execute(select(LogisticsDriver).where(LogisticsDriver.id == driver_id))).scalar_one_or_none()
    if not d:
        raise HTTPException(status_code=404, detail="Sürücü tapılmadı")
    d.custom_fields = {**(d.custom_fields or {}), **body.custom_fields}
    await db.commit()
    return _ser_driver(d)


@router.delete("/drivers/{driver_id}")
async def delete_driver(driver_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    if s.hr_service_enabled:
        raise HTTPException(status_code=403, detail="HR servisi aktivdir.")
    d = (
        await db.execute(
            select(LogisticsDriver).where(
                LogisticsDriver.id == driver_id, LogisticsDriver.tenant_id == config.default_tenant_id
            )
        )
    ).scalar_one_or_none()
    if not d:
        raise HTTPException(status_code=404, detail="Sürücü tapılmadı")
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="16-update",
        entity_type="update_driver",
        entity_label="Sürücü (Update)",
        entity_id=d.id,
        title=d.full_name,
        subtitle=d.phone or "",
        obj=d,
        request=request,
    )
    await db.delete(d)
    await db.commit()
    return {"deleted": True, "in_recycle_bin": True}


# ============================================================================
# 3. LOGLAR (Immutable Owner-Only Service Audit Trail — DELETION FORBIDDEN!)
# ============================================================================

@router.get("/logs")
async def list_audit_logs(
    action: Optional[str] = None,
    entity_type: Optional[str] = None,
    limit: int = Query(default=200, le=1000),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(AuditLog).where(AuditLog.tenant_id == config.default_tenant_id)
    if action:
        stmt = stmt.where(AuditLog.action == action.upper())
    if entity_type:
        stmt = stmt.where(AuditLog.entity_type == entity_type)
    stmt = stmt.order_by(AuditLog.created_at.desc()).limit(limit)
    rows = (await db.execute(stmt)).scalars().all()
    return {
        "owner_only": True,
        "deletion_allowed": False,
        "retention_note": "Loglar dəyişdirilə və silinə bilməz (gələcəkdə yalnız şirkət sahibi üçün görünəcək).",
        "total": len(rows),
        "logs": [
            {
                "id": r.id,
                "actor_name": r.actor_name,
                "actor_role": r.actor_role,
                "action": r.action,
                "entity_type": r.entity_type,
                "entity_ref": r.entity_ref,
                "summary": r.summary,
                "http_method": r.http_method,
                "path": r.path,
                "details": r.details or {},
                "ip_address": r.ip_address,
                "created_at": r.created_at.isoformat() if r.created_at else "",
            }
            for r in rows
        ],
    }


@router.get("/logs/export")
async def export_audit_logs(format: str = "xlsx", db: AsyncSession = Depends(get_db)):
    res = await list_audit_logs(limit=1000, db=db)
    logs = res["logs"]
    cols = [
        {"key": "created_at", "label": "Tarix / Vaxt"},
        {"key": "actor_name", "label": "İstifadəçi"},
        {"key": "actor_role", "label": "Rol"},
        {"key": "action", "label": "Əməliyyat"},
        {"key": "entity_type", "label": "Bölmə"},
        {"key": "entity_ref", "label": "Obyekt"},
        {"key": "summary", "label": "Təsvir"},
        {"key": "ip_address", "label": "IP Ünvan"},
    ]
    if format.lower() == "json":
        return JSONResponse(content=logs)
    if format.lower() == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([c["label"] for c in cols])
        for row in logs:
            writer.writerow([row.get(c["key"], "") for c in cols])
        return StreamingResponse(
            io.BytesIO(buf.getvalue().encode("utf-8-sig")),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="uyol_logistics_logs.csv"'},
        )
    return xlsx_response(export_rows_to_xlsx("Audit Loglar", cols, logs), "uyol_logistics_logs.xlsx")


@router.delete("/logs/{log_id}")
@router.delete("/logs")
async def forbid_log_deletion(log_id: Optional[str] = None):
    """Hard security guard: nobody can delete audit logs."""
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail={
            "code": "AUDIT_LOG_IMMUTABLE",
            "message": "Audit loglarını silmək qəti qadağandır! Bütün əməliyyat qeydləri dəyişdirilməz olaraq saxlanılır.",
        },
    )


# ============================================================================
# 4. STATİSTİKA (Service-Level Statistics + Excel / CSV / JSON Multi-Export)
# ============================================================================

async def _compute_statistics(db: AsyncSession) -> dict[str, Any]:
    s = await get_settings_row(db)
    base = s.base_currency
    await currency_service.refresh(force=False)

    shipments = (await db.execute(select(Shipment).where(Shipment.tenant_id == config.default_tenant_id))).scalars().all()
    expenses = (await db.execute(select(ShipmentExpense).where(ShipmentExpense.tenant_id == config.default_tenant_id))).scalars().all()
    vehicles = (await db.execute(select(Vehicle).where(Vehicle.tenant_id == config.default_tenant_id))).scalars().all()
    wms_items = (await db.execute(select(WarehouseItem).where(WarehouseItem.tenant_id == config.default_tenant_id))).scalars().all()
    rates = (await db.execute(select(CarrierRate).where(CarrierRate.tenant_id == config.default_tenant_id))).scalars().all()

    exp_by_shp: dict[str, list[ShipmentExpense]] = defaultdict(list)
    for e in expenses:
        exp_by_shp[e.shipment_id].append(e)

    total_freight_base = 0.0
    total_delay_fee_base = 0.0
    total_delay_days = 0
    overdue_count = 0
    delivered_count = 0
    total_cbm = 0.0
    total_weight_kg = 0.0

    by_mode: dict[str, dict[str, Any]] = {}
    by_customer: dict[str, dict[str, Any]] = {}
    by_vehicle: dict[str, dict[str, Any]] = {}

    for shp in shipments:
        fin = compute_shipment_financials(shp, exp_by_shp.get(shp.id, []), base_currency=base)
        total_freight_base += fin["freight_price_base"]
        total_delay_fee_base += fin["total_delay_fee_base"]
        total_delay_days += fin["total_delay_days"]
        if fin["total_delay_days"] > 0:
            overdue_count += 1
        if shp.status == "delivered":
            delivered_count += 1
        total_cbm += shp.volume_cbm
        total_weight_kg += shp.weight_kg

        # By Mode
        m = by_mode.setdefault(shp.mode, {"mode": shp.mode, "count": 0, "revenue_base": 0.0, "volume_cbm": 0.0, "weight_kg": 0.0})
        m["count"] += 1
        m["revenue_base"] = round(m["revenue_base"] + fin["freight_price_base"], 2)
        m["volume_cbm"] = round(m["volume_cbm"] + shp.volume_cbm, 1)
        m["weight_kg"] = round(m["weight_kg"] + shp.weight_kg, 1)

        # By Customer
        c = by_customer.setdefault(
            shp.customer_name,
            {"customer_name": shp.customer_name, "shipments": 0, "freight_base": 0.0, "expenses_base": 0.0, "delay_days": 0, "delay_fee_base": 0.0},
        )
        c["shipments"] += 1
        c["freight_base"] = round(c["freight_base"] + fin["freight_price_base"], 2)
        c["expenses_base"] = round(c["expenses_base"] + fin["total_expenses_base"], 2)
        c["delay_days"] += fin["total_delay_days"]
        c["delay_fee_base"] = round(c["delay_fee_base"] + fin["total_delay_fee_base"], 2)

        # By Vehicle
        vp = shp.vehicle_plate or "Təyin edilməyib"
        v = by_vehicle.setdefault(vp, {"vehicle_plate": vp, "trips": 0, "freight_base": 0.0, "expenses_base": 0.0, "volume_cbm": 0.0})
        v["trips"] += 1
        v["freight_base"] = round(v["freight_base"] + fin["freight_price_base"], 2)
        v["expenses_base"] = round(v["expenses_base"] + fin["total_expenses_base"], 2)
        v["volume_cbm"] = round(v["volume_cbm"] + shp.volume_cbm, 1)

    # Expenses by Category
    by_exp_cat: dict[str, dict[str, Any]] = {}
    total_exp_base = 0.0
    billable_exp_base = 0.0
    for e in expenses:
        ab = currency_service.convert(e.amount, e.currency, base)
        total_exp_base += ab
        if e.billable_to_customer:
            billable_exp_base += ab
        cat = by_exp_cat.setdefault(e.category, {"category": e.category, "count": 0, "total_base": 0.0, "billable_base": 0.0})
        cat["count"] += 1
        cat["total_base"] = round(cat["total_base"] + ab, 2)
        if e.billable_to_customer:
            cat["billable_base"] = round(cat["billable_base"] + ab, 2)

    # Warehouse summary
    wms_storage_base = 0.0
    wms_used_cbm = 0.0
    for w in wms_items:
        wms_used_cbm += w.volume_cbm
        fee = w.daily_storage_fee * w.days_stored * max(1, w.quantity)
        wms_storage_base += currency_service.convert(fee, w.storage_currency, base)

    on_time_rate = round(((len(shipments) - overdue_count) / len(shipments)) * 100.0, 1) if shipments else 100.0
    active_vehicles = sum(1 for v in vehicles if v.status in ("on_trip", "loading", "unloading"))
    fleet_util = round((active_vehicles / len(vehicles)) * 100.0, 1) if vehicles else 0.0

    return {
        "base_currency": base,
        "summary": {
            "total_shipments": len(shipments),
            "delivered_shipments": delivered_count,
            "on_time_deadline_pct": on_time_rate,
            "overdue_shipments": overdue_count,
            "total_delay_days": total_delay_days,
            "total_freight_base": round(total_freight_base, 2),
            "total_delay_fee_base": round(total_delay_fee_base, 2),
            "total_expenses_base": round(total_exp_base, 2),
            "billable_expenses_base": round(billable_exp_base, 2),
            "internal_expenses_base": round(total_exp_base - billable_exp_base, 2),
            "total_volume_cbm": round(total_cbm, 1),
            "total_weight_tons": round(total_weight_kg / 1000.0, 2),
            "total_vehicles": len(vehicles),
            "fleet_utilization_pct": fleet_util,
            "wms_items_count": len(wms_items),
            "wms_used_cbm": round(wms_used_cbm, 1),
            "wms_storage_revenue_base": round(wms_storage_base, 2),
            "carrier_rates_count": len(rates),
        },
        "by_mode": list(by_mode.values()),
        "by_customer": sorted(by_customer.values(), key=lambda x: x["freight_base"], reverse=True),
        "by_expense_category": sorted(by_exp_cat.values(), key=lambda x: x["total_base"], reverse=True),
        "by_vehicle": sorted(by_vehicle.values(), key=lambda x: x["freight_base"], reverse=True),
    }


@router.get("/statistics")
async def get_statistics(db: AsyncSession = Depends(get_db)):
    return await _compute_statistics(db)


def _write_styled_sheet(wb: Workbook, title: str, headers: list[str], rows: list[list[Any]]) -> None:
    ws = wb.create_sheet(title=title[:31])
    h_fill = PatternFill(start_color="1E1E1E", end_color="1E1E1E", fill_type="solid")
    h_font = Font(name="Poppins", size=10, bold=True, color="DDF32C")
    b_font = Font(name="Poppins", size=10, color="333333")
    thin = Side(border_style="thin", color="E6E6E6")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    ws.row_dimensions[1].height = 26
    for idx, h in enumerate(headers, start=1):
        c = ws.cell(row=1, column=idx, value=h)
        c.fill = h_fill
        c.font = h_font
        c.alignment = Alignment(horizontal="left", vertical="center")
        c.border = border

    for r_idx, row in enumerate(rows, start=2):
        ws.row_dimensions[r_idx].height = 21
        for c_idx, val in enumerate(row, start=1):
            cell = ws.cell(row=r_idx, column=c_idx, value=val)
            cell.font = b_font
            cell.border = border

    for idx, h in enumerate(headers, start=1):
        ws.column_dimensions[get_column_letter(idx)].width = max(len(str(h)) + 6, 18)


@router.get("/statistics/export")
async def export_statistics(format: str = "xlsx", db: AsyncSession = Depends(get_db)):
    stats = await _compute_statistics(db)
    base = stats["base_currency"]
    fmt = format.lower()

    if fmt == "json":
        return StreamingResponse(
            io.BytesIO(json.dumps(stats, ensure_ascii=False, indent=2).encode("utf-8")),
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="uyol_logistics_statistics.json"'},
        )

    if fmt == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["Bölmə", "Göstərici", f"Dəyər ({base})"])
        for k, v in stats["summary"].items():
            w.writerow(["Ümumi İcmal", k, v])
        w.writerow([])
        w.writerow(["Müştəri", "Daşıma sayı", f"Daşıma gəliri ({base})", f"Əlavə xərclər ({base})", "Gecikmə günü", f"Gecikmə cəriməsi ({base})"])
        for c in stats["by_customer"]:
            w.writerow([c["customer_name"], c["shipments"], c["freight_base"], c["expenses_base"], c["delay_days"], c["delay_fee_base"]])
        return StreamingResponse(
            io.BytesIO(buf.getvalue().encode("utf-8-sig")),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="uyol_logistics_statistics.csv"'},
        )

    # Multi-sheet UYOL branded Excel workbook!
    wb = Workbook()
    wb.remove(wb.active)

    sm = stats["summary"]
    _write_styled_sheet(
        wb,
        "Ümumi İcmal",
        ["Göstərici", "Dəyər"],
        [
            ["Əsas Hesabat Valyutası", base],
            ["Ümumi Daşımalar", sm["total_shipments"]],
            ["Təhvil Verilmiş Daşımalar", sm["delivered_shipments"]],
            ["Vaxtında Deadline (%)", f"{sm['on_time_deadline_pct']}%"],
            ["Gecikən Daşıma Sayı", sm["overdue_shipments"]],
            ["Cəmi Gecikmə Günləri", sm["total_delay_days"]],
            [f"Ümumi Daşıma Dövriyyəsi ({base})", sm["total_freight_base"]],
            [f"Deadline Gecikmə Cəriməsi ({base})", sm["total_delay_fee_base"]],
            [f"Cəmi Əlavə Xərclər ({base})", sm["total_expenses_base"]],
            [f"Müştəriyə Əks Olunan Xərclər ({base})", sm["billable_expenses_base"]],
            [f"Daxili Xərclər ({base})", sm["internal_expenses_base"]],
            ["Ümumi Həcm (CBM)", sm["total_volume_cbm"]],
            ["Ümumi Çəki (Ton)", sm["total_weight_tons"]],
            ["Avtopark İstifadə Faizi (%)", f"{sm['fleet_utilization_pct']}%"],
            [f"Anbar Saxlama Gəliri ({base})", sm["wms_storage_revenue_base"]],
        ],
    )
    _write_styled_sheet(
        wb,
        "Müştəri Statistikası",
        ["Müştəri", "Daşıma Sayı", f"Dövriyyə ({base})", f"Əlavə Xərc ({base})", "Gecikmə (gün)", f"Gecikmə Cəriməsi ({base})"],
        [[c["customer_name"], c["shipments"], c["freight_base"], c["expenses_base"], c["delay_days"], c["delay_fee_base"]] for c in stats["by_customer"]],
    )
    _write_styled_sheet(
        wb,
        "Əlavə Xərclər",
        ["Kateqoriya", "Say", f"Cəmi ({base})", f"Müştəriyə Əks Olunan ({base})"],
        [[e["category"], e["count"], e["total_base"], e["billable_base"]] for e in stats["by_expense_category"]],
    )
    _write_styled_sheet(
        wb,
        "Nəqliyyat Vasitələri",
        ["Dövlət Nömrəsi", "Daşıma Sayı", f"Gəlir ({base})", f"Əlavə Xərc ({base})", "Həcm (CBM)"],
        [[v["vehicle_plate"], v["trips"], v["freight_base"], v["expenses_base"], v["volume_cbm"]] for v in stats["by_vehicle"]],
    )
    _write_styled_sheet(
        wb,
        "Daşıma Növləri",
        ["Daşıma Növü", "Say", f"Gəlir ({base})", "Həcm (CBM)", "Çəki (kq)"],
        [[m["mode"], m["count"], m["revenue_base"], m["volume_cbm"], m["weight_kg"]] for m in stats["by_mode"]],
    )

    buf = io.BytesIO()
    wb.save(buf)
    return xlsx_response(buf.getvalue(), "uyol_logistics_statistics.xlsx")
