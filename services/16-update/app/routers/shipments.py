from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.calculations import compute_shipment_financials
from app.config import config
from app.database import get_db
from app.models import Shipment, ShipmentExpense, Vehicle
from app.routers.core import get_merged_columns, get_settings_row
from uyol_sdk.currency import currency_service
from uyol_sdk.event_bus import ServiceEvent, service_bus
from uyol_sdk.excel import export_rows_to_xlsx, parse_spreadsheet_bytes, xlsx_response

router = APIRouter(prefix="/api/v1/logistics", tags=["Logistics: Shipments, Deadlines & Extra Expenses"])

EXPENSE_CATEGORIES = [
    "Yol rüsumu (Toll)",
    "Sərhəd / DOZVOL",
    "Əlavə yanacaq",
    "Yükləmə-boşaltma / Forklift",
    "Boşdayanma / Deadline",
    "Parkinq / Eskort",
    "Yol təmiri",
    "Liman / Terminal",
    "Digər",
]

SHIPMENT_COLUMNS = [
    {"key": "shipment_code", "label": "Daşıma №"},
    {"key": "customer_name", "label": "Müştəri"},
    {"key": "mode", "label": "Növ"},
    {"key": "origin", "label": "Çıxış"},
    {"key": "destination", "label": "Təyinat"},
    {"key": "vehicle_plate", "label": "Nəqliyyat"},
    {"key": "driver_display", "label": "Sürücü"},
    {"key": "weight_kg", "label": "Çəki (kq)"},
    {"key": "volume_cbm", "label": "Həcm (CBM)"},
    {"key": "freight_price", "label": "Daşıma qiyməti"},
    {"key": "freight_currency", "label": "Valyuta"},
    {"key": "loading_deadline", "label": "Yükləmə Deadline"},
    {"key": "unloading_deadline", "label": "Boşaltma Deadline"},
    {"key": "total_delay_days", "label": "Gecikmə (gün)"},
    {"key": "total_delay_fee", "label": "Gecikmə ödənişi"},
    {"key": "total_expenses_base", "label": "Cəmi Əlavə Xərc"},
    {"key": "status", "label": "Status"},
]

EXPENSE_COLUMNS = [
    {"key": "shipment_code", "label": "Daşıma №"},
    {"key": "vehicle_plate", "label": "Nəqliyyat"},
    {"key": "category", "label": "Kateqoriya"},
    {"key": "reason", "label": "Nə üçün ödənilib"},
    {"key": "amount", "label": "Məbləğ"},
    {"key": "currency", "label": "Valyuta"},
    {"key": "amount_base", "label": "Əsas valyutada"},
    {"key": "billable_to_customer", "label": "Müştəriyə əks olunur"},
    {"key": "expense_date", "label": "Tarix"},
]


class ExpenseInput(BaseModel):
    category: str = "Yol rüsumu (Toll)"
    reason: str = Field(..., min_length=1, max_length=260)
    amount: float = Field(..., gt=0)
    currency: str = "AZN"
    billable_to_customer: bool = False
    expense_date: str = ""
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class ExpenseUpdate(BaseModel):
    category: Optional[str] = None
    reason: Optional[str] = None
    amount: Optional[float] = None
    currency: Optional[str] = None
    billable_to_customer: Optional[bool] = None
    expense_date: Optional[str] = None


class ShipmentCreate(BaseModel):
    customer_name: str
    mode: str = "road"
    hierarchy_type: str = "direct"
    master_ref: str = ""
    origin: str
    destination: str
    cargo_description: str = "Ümumi kommersiya yükü"
    weight_kg: float = 10000.0
    volume_cbm: float = 40.0
    capacity_cbm: float = 90.0
    packages: int = 10
    vehicle_id: str = ""
    vehicle_plate: str = ""
    driver_display: str = ""
    carrier_name: str = "UYOL Parkı"
    freight_price: float = 2500.0
    freight_currency: str = "USD"
    daily_delay_fee: Optional[float] = None
    delay_fee_currency: Optional[str] = None
    loading_arrived_at: str = ""
    loading_deadline: str = ""
    loading_completed_at: str = ""
    unloading_arrived_at: str = ""
    unloading_deadline: str = ""
    unloading_completed_at: str = ""
    port_lfd_date: str = ""
    status: str = "planned"
    dispatch_stage: str = "Yükləmə gözləyir"
    etd: str = ""
    eta: str = ""
    notes: str = ""
    initial_expenses: list[ExpenseInput] = Field(default_factory=list)
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class ShipmentUpdate(BaseModel):
    customer_name: Optional[str] = None
    mode: Optional[str] = None
    hierarchy_type: Optional[str] = None
    master_ref: Optional[str] = None
    origin: Optional[str] = None
    destination: Optional[str] = None
    cargo_description: Optional[str] = None
    weight_kg: Optional[float] = None
    volume_cbm: Optional[float] = None
    capacity_cbm: Optional[float] = None
    vehicle_id: Optional[str] = None
    vehicle_plate: Optional[str] = None
    driver_display: Optional[str] = None
    carrier_name: Optional[str] = None
    freight_price: Optional[float] = None
    freight_currency: Optional[str] = None
    daily_delay_fee: Optional[float] = None
    delay_fee_currency: Optional[str] = None
    loading_arrived_at: Optional[str] = None
    loading_deadline: Optional[str] = None
    loading_completed_at: Optional[str] = None
    unloading_arrived_at: Optional[str] = None
    unloading_deadline: Optional[str] = None
    unloading_completed_at: Optional[str] = None
    port_lfd_date: Optional[str] = None
    status: Optional[str] = None
    dispatch_stage: Optional[str] = None
    etd: Optional[str] = None
    eta: Optional[str] = None
    notes: Optional[str] = None
    custom_fields: Optional[dict[str, Any]] = None


class CustomFieldsPatch(BaseModel):
    custom_fields: dict[str, Any]


async def _serialize_shipment(s: Shipment, expenses: list[ShipmentExpense], base_currency: str) -> dict:
    fin = compute_shipment_financials(s, expenses, base_currency=base_currency)
    load_pct = round(min(100.0, (s.volume_cbm / s.capacity_cbm) * 100.0), 1) if s.capacity_cbm > 0 else 0.0
    return {
        "id": s.id,
        "shipment_code": s.shipment_code,
        "tracking_code": s.tracking_code,
        "customer_name": s.customer_name,
        "mode": s.mode,
        "hierarchy_type": s.hierarchy_type,
        "master_ref": s.master_ref,
        "origin": s.origin,
        "destination": s.destination,
        "cargo_description": s.cargo_description,
        "weight_kg": s.weight_kg,
        "volume_cbm": s.volume_cbm,
        "capacity_cbm": s.capacity_cbm,
        "load_factor_pct": load_pct,
        "packages": s.packages,
        "vehicle_id": s.vehicle_id,
        "vehicle_plate": s.vehicle_plate,
        "driver_display": s.driver_display,
        "carrier_name": s.carrier_name,
        "freight_price": s.freight_price,
        "freight_currency": s.freight_currency,
        "daily_delay_fee": s.daily_delay_fee,
        "delay_fee_currency": s.delay_fee_currency,
        "loading_arrived_at": s.loading_arrived_at,
        "loading_deadline": s.loading_deadline,
        "loading_completed_at": s.loading_completed_at,
        "unloading_arrived_at": s.unloading_arrived_at,
        "unloading_deadline": s.unloading_deadline,
        "unloading_completed_at": s.unloading_completed_at,
        "port_lfd_date": s.port_lfd_date,
        "status": s.status,
        "dispatch_stage": s.dispatch_stage,
        "etd": s.etd,
        "eta": s.eta,
        "notes": s.notes,
        "custom_fields": s.custom_fields or {},
        **fin,
    }


async def _hydrate_shipments(db: AsyncSession, shipments: list[Shipment]) -> list[dict]:
    settings_row = await get_settings_row(db)
    await currency_service.refresh(force=False)
    ids = [s.id for s in shipments]
    exp_map: dict[str, list[ShipmentExpense]] = {sid: [] for sid in ids}
    if ids:
        exps = (
            await db.execute(
                select(ShipmentExpense)
                .where(ShipmentExpense.shipment_id.in_(ids))
                .order_by(ShipmentExpense.created_at.asc())
            )
        ).scalars().all()
        for ex in exps:
            exp_map.setdefault(ex.shipment_id, []).append(ex)
    return [await _serialize_shipment(s, exp_map.get(s.id, []), settings_row.base_currency) for s in shipments]


@router.get("/expense-categories")
async def get_expense_categories():
    return {"categories": EXPENSE_CATEGORIES}


@router.get("/shipments")
async def list_shipments(mode: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    stmt = select(Shipment).where(Shipment.tenant_id == config.default_tenant_id)
    if mode:
        stmt = stmt.where(Shipment.mode == mode)
    stmt = stmt.order_by(Shipment.created_at.desc())
    rows = (await db.execute(stmt)).scalars().all()
    return await _hydrate_shipments(db, rows)


@router.get("/shipments/export")
async def export_shipments(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(Shipment).where(Shipment.tenant_id == config.default_tenant_id))).scalars().all()
    hydrated = await _hydrate_shipments(db, rows)
    cols = await get_merged_columns(db, "logistics_shipments", SHIPMENT_COLUMNS)
    return xlsx_response(export_rows_to_xlsx("Daşımalar", cols, hydrated), "uyol_logistics_shipments.xlsx")


@router.get("/shipments/template")
async def template_shipments(db: AsyncSession = Depends(get_db)):
    cols = await get_merged_columns(db, "logistics_shipments", SHIPMENT_COLUMNS)
    sample = [{"shipment_code": "UY-LOG-9999", "customer_name": "Nümunə MMC", "mode": "road", "origin": "İstanbul, TR", "destination": "Bakı, AZ", "vehicle_plate": "90-UY-701", "driver_display": "Kamran Həsənov", "weight_kg": 15000, "volume_cbm": 55, "freight_price": 3100, "freight_currency": "USD", "loading_deadline": "2026-12-20", "unloading_deadline": "2026-12-26", "total_delay_days": 0, "total_delay_fee": 0, "total_expenses_base": 0, "status": "planned", "custom_fields": {}}]
    return xlsx_response(export_rows_to_xlsx("Daşıma Şablonu", cols, sample), "uyol_shipments_template.xlsx")


@router.post("/shipments/import")
async def import_shipments(file: UploadFile = File(...), db: AsyncSession = Depends(get_db)):
    raw = await file.read()
    settings_row = await get_settings_row(db)
    cols = await get_merged_columns(db, "logistics_shipments", SHIPMENT_COLUMNS)
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "shipments.xlsx", cols)
    cnt = len((await db.execute(select(Shipment.id).where(Shipment.tenant_id == config.default_tenant_id))).all())
    imported = 0
    for idx, rec in enumerate(records):
        cust = str(rec.get("customer_name") or "").strip()
        if not cust:
            errors.append({"row": idx + 2, "message": "Müştəri adı boşdur"})
            continue
        db.add(
            Shipment(
                tenant_id=config.default_tenant_id,
                shipment_code=str(rec.get("shipment_code") or f"UY-LOG-{cnt + imported + 1001}"),
                tracking_code=f"UYOL-{uuid4().hex[:6].upper()}",
                customer_name=cust,
                mode=str(rec.get("mode") or "road"),
                origin=str(rec.get("origin") or "İstanbul, TR"),
                destination=str(rec.get("destination") or "Bakı, AZ"),
                vehicle_plate=str(rec.get("vehicle_plate") or ""),
                driver_display=str(rec.get("driver_display") or ""),
                weight_kg=float(rec.get("weight_kg") or 0),
                volume_cbm=float(rec.get("volume_cbm") or 0),
                freight_price=float(rec.get("freight_price") or 0),
                freight_currency=str(rec.get("freight_currency") or "USD").upper(),
                daily_delay_fee=settings_row.default_daily_delay_fee,
                delay_fee_currency=settings_row.default_delay_fee_currency,
                loading_deadline=str(rec.get("loading_deadline") or ""),
                unloading_deadline=str(rec.get("unloading_deadline") or ""),
                status=str(rec.get("status") or "planned"),
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}


@router.get("/shipments/{shipment_id}")
async def get_shipment(shipment_id: str, db: AsyncSession = Depends(get_db)):
    s = (
        await db.execute(select(Shipment).where(Shipment.id == shipment_id, Shipment.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    if not s:
        raise HTTPException(status_code=404, detail="Daşıma tapılmadı")
    return (await _hydrate_shipments(db, [s]))[0]


@router.post("/shipments")
async def create_shipment(body: ShipmentCreate, db: AsyncSession = Depends(get_db)):
    settings_row = await get_settings_row(db)
    cnt = len((await db.execute(select(Shipment.id).where(Shipment.tenant_id == config.default_tenant_id))).all())
    data = body.model_dump(exclude={"initial_expenses"})

    # Apply company defaults for delay fee if omitted
    if data["daily_delay_fee"] is None:
        data["daily_delay_fee"] = settings_row.default_daily_delay_fee
    if not data["delay_fee_currency"]:
        data["delay_fee_currency"] = settings_row.default_delay_fee_currency

    data["freight_currency"] = (data["freight_currency"] or "USD").upper()
    data["delay_fee_currency"] = (data["delay_fee_currency"] or "USD").upper()

    # Bind Vehicle metadata automatically if vehicle_id selected
    if data.get("vehicle_id"):
        v = (await db.execute(select(Vehicle).where(Vehicle.id == data["vehicle_id"]))).scalar_one_or_none()
        if v:
            data["vehicle_plate"] = v.plate_number
            data["capacity_cbm"] = v.max_volume_cbm
            full_name = f"{v.driver_first_name} {v.driver_last_name}".strip()
            data["driver_display"] = f"{full_name} ({v.driver_phone})".strip() if full_name else v.plate_number

    code = f"UY-LOG-{cnt + 1001}"
    s = Shipment(
        tenant_id=config.default_tenant_id,
        shipment_code=code,
        tracking_code=f"UYOL-{uuid4().hex[:6].upper()}",
        **data,
    )
    db.add(s)
    await db.flush()

    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    for exp_in in body.initial_expenses:
        db.add(
            ShipmentExpense(
                tenant_id=config.default_tenant_id,
                shipment_id=s.id,
                shipment_code=s.shipment_code,
                vehicle_plate=s.vehicle_plate,
                category=exp_in.category,
                reason=exp_in.reason,
                amount=exp_in.amount,
                currency=exp_in.currency.upper(),
                billable_to_customer=exp_in.billable_to_customer,
                expense_date=exp_in.expense_date or today_str,
                custom_fields=exp_in.custom_fields,
            )
        )

    await db.commit()
    await db.refresh(s)
    hydrated = (await _hydrate_shipments(db, [s]))[0]
    await service_bus.publish(
        ServiceEvent(
            event_name="logistics.shipment.created",
            source_service="01-logistics",
            tenant_id=config.default_tenant_id,
            payload={"shipment_code": s.shipment_code, "customer_name": s.customer_name},
        )
    )
    return hydrated


@router.patch("/shipments/{shipment_id}")
async def update_shipment(shipment_id: str, body: ShipmentUpdate, db: AsyncSession = Depends(get_db)):
    s = (
        await db.execute(select(Shipment).where(Shipment.id == shipment_id, Shipment.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    if not s:
        raise HTTPException(status_code=404, detail="Daşıma tapılmadı")

    updates = body.model_dump(exclude_none=True)
    if updates.get("vehicle_id"):
        v = (await db.execute(select(Vehicle).where(Vehicle.id == updates["vehicle_id"]))).scalar_one_or_none()
        if v:
            updates["vehicle_plate"] = v.plate_number
            updates["capacity_cbm"] = v.max_volume_cbm
            full_name = f"{v.driver_first_name} {v.driver_last_name}".strip()
            updates["driver_display"] = f"{full_name} ({v.driver_phone})".strip() if full_name else v.plate_number

    for k, val in updates.items():
        if k in ("freight_currency", "delay_fee_currency") and isinstance(val, str):
            val = val.upper()
        if k == "custom_fields":
            s.custom_fields = {**(s.custom_fields or {}), **val}
        else:
            setattr(s, k, val)

    await db.commit()
    await db.refresh(s)
    hydrated = (await _hydrate_shipments(db, [s]))[0]
    if hydrated["total_delay_days"] > 0:
        await service_bus.publish(
            ServiceEvent(
                event_name="logistics.delay_fee.accrued",
                source_service="01-logistics",
                tenant_id=config.default_tenant_id,
                payload={
                    "shipment_code": s.shipment_code,
                    "delay_days": hydrated["total_delay_days"],
                    "delay_fee": hydrated["total_delay_fee"],
                    "currency": hydrated["delay_fee_currency"],
                },
            )
        )
    return hydrated


@router.patch("/shipments/{shipment_id}/custom-fields")
async def patch_shipment_custom(shipment_id: str, body: CustomFieldsPatch, db: AsyncSession = Depends(get_db)):
    s = (
        await db.execute(select(Shipment).where(Shipment.id == shipment_id, Shipment.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    if not s:
        raise HTTPException(status_code=404, detail="Daşıma tapılmadı")
    s.custom_fields = {**(s.custom_fields or {}), **body.custom_fields}
    await db.commit()
    return (await _hydrate_shipments(db, [s]))[0]


# ---------- Multi-Item Additional Expenses Endpoints ----------

@router.post("/shipments/{shipment_id}/expenses")
async def add_shipment_expense(shipment_id: str, body: ExpenseInput, db: AsyncSession = Depends(get_db)):
    s = (
        await db.execute(select(Shipment).where(Shipment.id == shipment_id, Shipment.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    if not s:
        raise HTTPException(status_code=404, detail="Daşıma tapılmadı")

    exp = ShipmentExpense(
        tenant_id=config.default_tenant_id,
        shipment_id=s.id,
        shipment_code=s.shipment_code,
        vehicle_plate=s.vehicle_plate,
        category=body.category,
        reason=body.reason.strip(),
        amount=body.amount,
        currency=body.currency.upper(),
        billable_to_customer=body.billable_to_customer,
        expense_date=body.expense_date or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        custom_fields=body.custom_fields,
    )
    db.add(exp)
    await db.commit()
    await service_bus.publish(
        ServiceEvent(
            event_name="logistics.expense.recorded",
            source_service="01-logistics",
            tenant_id=config.default_tenant_id,
            payload={
                "shipment_code": s.shipment_code,
                "reason": exp.reason,
                "amount": exp.amount,
                "currency": exp.currency,
                "billable_to_customer": exp.billable_to_customer,
            },
        )
    )
    return (await _hydrate_shipments(db, [s]))[0]


@router.patch("/expenses/{expense_id}")
async def update_expense(expense_id: str, body: ExpenseUpdate, db: AsyncSession = Depends(get_db)):
    exp = (
        await db.execute(
            select(ShipmentExpense).where(ShipmentExpense.id == expense_id, ShipmentExpense.tenant_id == config.default_tenant_id)
        )
    ).scalar_one_or_none()
    if not exp:
        raise HTTPException(status_code=404, detail="Əlavə xərc tapılmadı")
    for k, val in body.model_dump(exclude_none=True).items():
        if k == "currency" and isinstance(val, str):
            val = val.upper()
        setattr(exp, k, val)
    await db.commit()
    return {"id": exp.id, "reason": exp.reason, "amount": exp.amount, "currency": exp.currency}


@router.delete("/expenses/{expense_id}")
async def delete_expense(expense_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    exp = (
        await db.execute(
            select(ShipmentExpense).where(ShipmentExpense.id == expense_id, ShipmentExpense.tenant_id == config.default_tenant_id)
        )
    ).scalar_one_or_none()
    if not exp:
        raise HTTPException(status_code=404, detail="Əlavə xərc tapılmadı")
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="16-update",
        entity_type="update_expense",
        entity_label="Daşıma Xərci (Update)",
        entity_id=exp.id,
        title=f"{exp.reason} — {exp.amount} {exp.currency}",
        subtitle=exp.notes or "",
        obj=exp,
        request=request,
    )
    await db.delete(exp)
    await db.commit()
    return {"deleted": True, "in_recycle_bin": True}


@router.get("/expenses")
async def list_all_expenses(db: AsyncSession = Depends(get_db)):
    settings_row = await get_settings_row(db)
    await currency_service.refresh(force=False)
    rows = (
        await db.execute(
            select(ShipmentExpense)
            .where(ShipmentExpense.tenant_id == config.default_tenant_id)
            .order_by(ShipmentExpense.created_at.desc())
        )
    ).scalars().all()
    base = settings_row.base_currency
    return [
        {
            "id": e.id,
            "shipment_id": e.shipment_id,
            "shipment_code": e.shipment_code,
            "vehicle_plate": e.vehicle_plate,
            "category": e.category,
            "reason": e.reason,
            "amount": e.amount,
            "currency": e.currency,
            "amount_base": currency_service.convert(e.amount, e.currency, base),
            "base_currency": base,
            "billable_to_customer": e.billable_to_customer,
            "expense_date": e.expense_date,
            "custom_fields": e.custom_fields or {},
        }
        for e in rows
    ]


@router.patch("/expenses/{expense_id}/custom-fields")
async def patch_expense_custom(expense_id: str, body: CustomFieldsPatch, db: AsyncSession = Depends(get_db)):
    e = (
        await db.execute(
            select(ShipmentExpense).where(ShipmentExpense.id == expense_id, ShipmentExpense.tenant_id == config.default_tenant_id)
        )
    ).scalar_one_or_none()
    if not e:
        raise HTTPException(status_code=404, detail="Xərc tapılmadı")
    e.custom_fields = {**(e.custom_fields or {}), **body.custom_fields}
    await db.commit()
    return {"id": e.id, "custom_fields": e.custom_fields}


@router.get("/expenses/export")
async def export_expenses(db: AsyncSession = Depends(get_db)):
    data = await list_all_expenses(db)
    cols = await get_merged_columns(db, "logistics_expenses", EXPENSE_COLUMNS)
    return xlsx_response(export_rows_to_xlsx("Əlavə Xərclər", cols, data), "uyol_logistics_expenses.xlsx")
