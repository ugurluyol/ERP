from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.contracts.events import EVENT_QUOTE_ACCEPTED
from app.kernel.auth import RequestContext
from app.kernel.database import get_db
from app.kernel.entitlements import require_module
from app.kernel.entity_helpers import get_merged_columns, xlsx_streaming_response
from app.kernel.event_bus import DomainEvent, event_bus
from app.kernel.excel import export_rows_to_xlsx, parse_spreadsheet_bytes
from app.modules.commercial.models import CommercialAccount, Quote, RateTariff

router = APIRouter(
    prefix="/api/v1/commercial",
    tags=["Module 1: Commercial, CRM & Rates"],
    dependencies=[Depends(require_module("commercial"))],
)

ACCOUNT_COLUMNS = [
    {"key": "code", "label": "Kod"},
    {"key": "company_name", "label": "Şirkət adı"},
    {"key": "account_type", "label": "Növ"},
    {"key": "country", "label": "Ölkə"},
    {"key": "city", "label": "Şəhər"},
    {"key": "contact_name", "label": "Əlaqədar şəxs"},
    {"key": "contact_email", "label": "E-poçt"},
    {"key": "contact_phone", "label": "Telefon"},
    {"key": "credit_limit_azn", "label": "Kredit limiti (₼)"},
    {"key": "tier", "label": "Seqment"},
]

RATE_COLUMNS = [
    {"key": "code", "label": "Tarif kodu"},
    {"key": "carrier_name", "label": "Daşıyıcı"},
    {"key": "mode", "label": "Növ"},
    {"key": "origin", "label": "Çıxış"},
    {"key": "destination", "label": "Təyinat"},
    {"key": "equipment", "label": "Avadanlıq"},
    {"key": "buy_rate", "label": "Alış tarifi"},
    {"key": "surcharges", "label": "Əlavə rüsum (BAF/THC)"},
    {"key": "currency", "label": "Valyuta"},
    {"key": "transit_days", "label": "Tranzit (gün)"},
    {"key": "valid_until", "label": "Etibarlılıq"},
]

QUOTE_COLUMNS = [
    {"key": "quote_number", "label": "Təklif №"},
    {"key": "customer_name", "label": "Müştəri"},
    {"key": "mode", "label": "Daşıma növü"},
    {"key": "origin", "label": "Haradan"},
    {"key": "destination", "label": "Haraya"},
    {"key": "cargo_description", "label": "Yük təsviri"},
    {"key": "weight_kg", "label": "Çəki (kq)"},
    {"key": "volume_cbm", "label": "Həcm (CBM)"},
    {"key": "buy_cost", "label": "Alış dəyəri"},
    {"key": "margin_percent", "label": "Marja (%)"},
    {"key": "sell_price", "label": "Satış qiyməti"},
    {"key": "currency", "label": "Valyuta"},
    {"key": "status", "label": "Status"},
]


class AccountCreate(BaseModel):
    company_name: str
    account_type: str = "customer"
    country: str = "Azərbaycan"
    city: str = "Bakı"
    contact_name: str = ""
    contact_email: str = ""
    contact_phone: str = ""
    credit_limit_azn: float = 50000.0
    tier: str = "A"
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class RateCreate(BaseModel):
    carrier_name: str
    mode: str = "road"
    origin: str
    destination: str
    equipment: str = "TIR 90m³"
    buy_rate: float
    surcharges: float = 0.0
    currency: str = "USD"
    transit_days: int = 5
    valid_until: str = "2027-03-31"
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class QuoteCreate(BaseModel):
    customer_name: str
    mode: str = "road"
    origin: str
    destination: str
    cargo_description: str = "Ümumi kommersiya yükü"
    weight_kg: float = 1000.0
    volume_cbm: float = 5.0
    buy_cost: float = 1200.0
    margin_percent: float = 18.0
    sell_price: Optional[float] = None
    currency: str = "USD"
    notes: str = ""
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class CustomFieldsPatch(BaseModel):
    custom_fields: dict[str, Any]


def _serialize_account(a: CommercialAccount) -> dict:
    return {
        "id": a.id,
        "code": a.code,
        "company_name": a.company_name,
        "account_type": a.account_type,
        "country": a.country,
        "city": a.city,
        "contact_name": a.contact_name,
        "contact_email": a.contact_email,
        "contact_phone": a.contact_phone,
        "credit_limit_azn": a.credit_limit_azn,
        "tier": a.tier,
        "custom_fields": a.custom_fields or {},
    }


def _serialize_rate(r: RateTariff) -> dict:
    return {
        "id": r.id,
        "code": r.code,
        "carrier_name": r.carrier_name,
        "mode": r.mode,
        "origin": r.origin,
        "destination": r.destination,
        "equipment": r.equipment,
        "buy_rate": r.buy_rate,
        "surcharges": r.surcharges,
        "currency": r.currency,
        "transit_days": r.transit_days,
        "valid_until": r.valid_until,
        "custom_fields": r.custom_fields or {},
    }


def _serialize_quote(q: Quote) -> dict:
    return {
        "id": q.id,
        "quote_number": q.quote_number,
        "customer_name": q.customer_name,
        "mode": q.mode,
        "origin": q.origin,
        "destination": q.destination,
        "cargo_description": q.cargo_description,
        "weight_kg": q.weight_kg,
        "volume_cbm": q.volume_cbm,
        "buy_cost": q.buy_cost,
        "margin_percent": q.margin_percent,
        "sell_price": q.sell_price,
        "currency": q.currency,
        "status": q.status,
        "notes": q.notes,
        "custom_fields": q.custom_fields or {},
    }


# ---------- Accounts (CRM) ----------

@router.get("/accounts")
async def list_accounts(
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(CommercialAccount)
            .where(CommercialAccount.tenant_id == ctx.tenant_id)
            .order_by(CommercialAccount.created_at.desc())
        )
    ).scalars().all()
    return [_serialize_account(r) for r in rows]


@router.post("/accounts")
async def create_account(
    body: AccountCreate,
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    cnt = len((await db.execute(select(CommercialAccount.id).where(CommercialAccount.tenant_id == ctx.tenant_id))).all())
    acc = CommercialAccount(
        tenant_id=ctx.tenant_id,
        code=f"CRM-{cnt + 101}",
        **body.model_dump(),
    )
    db.add(acc)
    await db.commit()
    await db.refresh(acc)
    return _serialize_account(acc)


@router.patch("/accounts/{account_id}/custom-fields")
async def patch_account_custom(
    account_id: str,
    body: CustomFieldsPatch,
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    acc = (
        await db.execute(
            select(CommercialAccount).where(
                CommercialAccount.id == account_id, CommercialAccount.tenant_id == ctx.tenant_id
            )
        )
    ).scalar_one_or_none()
    if not acc:
        raise HTTPException(status_code=404, detail="Müştəri tapılmadı")
    acc.custom_fields = {**(acc.custom_fields or {}), **body.custom_fields}
    await db.commit()
    return _serialize_account(acc)


@router.get("/accounts/export")
async def export_accounts(
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(CommercialAccount).where(CommercialAccount.tenant_id == ctx.tenant_id))).scalars().all()
    cols = await get_merged_columns(db, ctx.tenant_id, "commercial_accounts", ACCOUNT_COLUMNS)
    data = export_rows_to_xlsx("CRM Hesablar", cols, [_serialize_account(r) for r in rows])
    return xlsx_streaming_response(data, "uyol_crm_accounts.xlsx")


@router.get("/accounts/template")
async def template_accounts(
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    cols = await get_merged_columns(db, ctx.tenant_id, "commercial_accounts", ACCOUNT_COLUMNS)
    sample = [{"code": "CRM-999", "company_name": "Nümunə Lojistika MMC", "account_type": "customer", "country": "Azərbaycan", "city": "Bakı", "contact_name": "Rəşad Əliyev", "contact_email": "info@example.az", "contact_phone": "+994501234567", "credit_limit_azn": 30000, "tier": "A", "custom_fields": {}}]
    return xlsx_streaming_response(export_rows_to_xlsx("CRM Şablon", cols, sample), "uyol_crm_template.xlsx")


@router.post("/accounts/import")
async def import_accounts(
    file: UploadFile = File(...),
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    raw = await file.read()
    cols = await get_merged_columns(db, ctx.tenant_id, "commercial_accounts", ACCOUNT_COLUMNS)
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "import.xlsx", cols)
    cnt = len((await db.execute(select(CommercialAccount.id).where(CommercialAccount.tenant_id == ctx.tenant_id))).all())
    imported = 0
    for idx, rec in enumerate(records):
        name = str(rec.get("company_name") or "").strip()
        if not name:
            errors.append({"row": idx + 2, "message": "Şirkət adı boşdur"})
            continue
        db.add(
            CommercialAccount(
                tenant_id=ctx.tenant_id,
                code=str(rec.get("code") or f"CRM-{cnt + imported + 101}"),
                company_name=name,
                account_type=str(rec.get("account_type") or "customer"),
                country=str(rec.get("country") or "Azərbaycan"),
                city=str(rec.get("city") or "Bakı"),
                contact_name=str(rec.get("contact_name") or ""),
                contact_email=str(rec.get("contact_email") or ""),
                contact_phone=str(rec.get("contact_phone") or ""),
                credit_limit_azn=float(rec.get("credit_limit_azn") or 25000),
                tier=str(rec.get("tier") or "A"),
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}


# ---------- Rates / Tariffs ----------

@router.get("/rates")
async def list_rates(
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(RateTariff)
            .where(RateTariff.tenant_id == ctx.tenant_id)
            .order_by(RateTariff.created_at.desc())
        )
    ).scalars().all()
    return [_serialize_rate(r) for r in rows]


@router.post("/rates")
async def create_rate(
    body: RateCreate,
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    cnt = len((await db.execute(select(RateTariff.id).where(RateTariff.tenant_id == ctx.tenant_id))).all())
    rate = RateTariff(tenant_id=ctx.tenant_id, code=f"RT-{cnt + 201}", **body.model_dump())
    db.add(rate)
    await db.commit()
    await db.refresh(rate)
    return _serialize_rate(rate)


@router.patch("/rates/{rate_id}/custom-fields")
async def patch_rate_custom(
    rate_id: str,
    body: CustomFieldsPatch,
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    rate = (
        await db.execute(
            select(RateTariff).where(RateTariff.id == rate_id, RateTariff.tenant_id == ctx.tenant_id)
        )
    ).scalar_one_or_none()
    if not rate:
        raise HTTPException(status_code=404, detail="Tarif tapılmadı")
    rate.custom_fields = {**(rate.custom_fields or {}), **body.custom_fields}
    await db.commit()
    return _serialize_rate(rate)


@router.get("/rates/export")
async def export_rates(
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(RateTariff).where(RateTariff.tenant_id == ctx.tenant_id))).scalars().all()
    cols = await get_merged_columns(db, ctx.tenant_id, "commercial_rates", RATE_COLUMNS)
    return xlsx_streaming_response(export_rows_to_xlsx("Tariflər", cols, [_serialize_rate(r) for r in rows]), "uyol_rates.xlsx")


@router.get("/rates/template")
async def template_rates(
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    cols = await get_merged_columns(db, ctx.tenant_id, "commercial_rates", RATE_COLUMNS)
    sample = [{"code": "RT-999", "carrier_name": "Maersk Line", "mode": "sea_fcl", "origin": "Şanxay, CN", "destination": "Poti / Bakı, AZ", "equipment": "40'HC", "buy_rate": 3200, "surcharges": 350, "currency": "USD", "transit_days": 28, "valid_until": "2027-06-30", "custom_fields": {}}]
    return xlsx_streaming_response(export_rows_to_xlsx("Tarif Şablon", cols, sample), "uyol_rates_template.xlsx")


@router.post("/rates/import")
async def import_rates(
    file: UploadFile = File(...),
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    raw = await file.read()
    cols = await get_merged_columns(db, ctx.tenant_id, "commercial_rates", RATE_COLUMNS)
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "rates.xlsx", cols)
    cnt = len((await db.execute(select(RateTariff.id).where(RateTariff.tenant_id == ctx.tenant_id))).all())
    imported = 0
    for idx, rec in enumerate(records):
        carrier = str(rec.get("carrier_name") or "").strip()
        if not carrier:
            errors.append({"row": idx + 2, "message": "Daşıyıcı adı boşdur"})
            continue
        db.add(
            RateTariff(
                tenant_id=ctx.tenant_id,
                code=str(rec.get("code") or f"RT-{cnt + imported + 201}"),
                carrier_name=carrier,
                mode=str(rec.get("mode") or "road"),
                origin=str(rec.get("origin") or "Bakı, AZ"),
                destination=str(rec.get("destination") or "İstanbul, TR"),
                equipment=str(rec.get("equipment") or "TIR 90m³"),
                buy_rate=float(rec.get("buy_rate") or 0),
                surcharges=float(rec.get("surcharges") or 0),
                currency=str(rec.get("currency") or "USD"),
                transit_days=int(float(rec.get("transit_days") or 5)),
                valid_until=str(rec.get("valid_until") or "2027-06-30"),
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}


# ---------- Quotes (Instant Quoting -> 1-Click Booking via EventBus) ----------

@router.get("/quotes")
async def list_quotes(
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(Quote)
            .where(Quote.tenant_id == ctx.tenant_id)
            .order_by(Quote.created_at.desc())
        )
    ).scalars().all()
    return [_serialize_quote(q) for q in rows]


@router.post("/quotes")
async def create_quote(
    body: QuoteCreate,
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    cnt = len((await db.execute(select(Quote.id).where(Quote.tenant_id == ctx.tenant_id))).all())
    sell = body.sell_price if body.sell_price is not None else round(body.buy_cost * (1 + body.margin_percent / 100.0), 2)
    q = Quote(
        tenant_id=ctx.tenant_id,
        quote_number=f"QT-2026-{cnt + 101:04d}",
        customer_name=body.customer_name,
        mode=body.mode,
        origin=body.origin,
        destination=body.destination,
        cargo_description=body.cargo_description,
        weight_kg=body.weight_kg,
        volume_cbm=body.volume_cbm,
        buy_cost=body.buy_cost,
        margin_percent=body.margin_percent,
        sell_price=sell,
        currency=body.currency,
        notes=body.notes,
        custom_fields=body.custom_fields,
    )
    db.add(q)
    await db.commit()
    await db.refresh(q)
    return _serialize_quote(q)


@router.post("/quotes/{quote_id}/accept")
async def accept_quote(
    quote_id: str,
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    """
    1-Click Quote -> Booking conversion via Domain Event Bus!
    Notice: commercial module NEVER imports TMS. It publishes EVENT_QUOTE_ACCEPTED,
    and TMS (if enabled) autonomously creates the shipment!
    """
    q = (
        await db.execute(select(Quote).where(Quote.id == quote_id, Quote.tenant_id == ctx.tenant_id))
    ).scalar_one_or_none()
    if not q:
        raise HTTPException(status_code=404, detail="Təklif tapılmadı")

    q.status = "converted"
    await db.commit()

    await event_bus.publish(
        DomainEvent(
            event_name=EVENT_QUOTE_ACCEPTED,
            tenant_id=ctx.tenant_id,
            source_module="commercial",
            payload={
                "quote_id": q.id,
                "quote_number": q.quote_number,
                "customer_name": q.customer_name,
                "mode": q.mode,
                "origin": q.origin,
                "destination": q.destination,
                "cargo_description": q.cargo_description,
                "weight_kg": q.weight_kg,
                "volume_cbm": q.volume_cbm,
                "buy_cost": q.buy_cost,
                "sell_price": q.sell_price,
                "currency": q.currency,
            },
        )
    )
    return {"quote": _serialize_quote(q), "event_published": EVENT_QUOTE_ACCEPTED}


@router.patch("/quotes/{quote_id}/custom-fields")
async def patch_quote_custom(
    quote_id: str,
    body: CustomFieldsPatch,
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    q = (await db.execute(select(Quote).where(Quote.id == quote_id, Quote.tenant_id == ctx.tenant_id))).scalar_one_or_none()
    if not q:
        raise HTTPException(status_code=404, detail="Təklif tapılmadı")
    q.custom_fields = {**(q.custom_fields or {}), **body.custom_fields}
    await db.commit()
    return _serialize_quote(q)


@router.get("/quotes/export")
async def export_quotes(
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(Quote).where(Quote.tenant_id == ctx.tenant_id))).scalars().all()
    cols = await get_merged_columns(db, ctx.tenant_id, "commercial_quotes", QUOTE_COLUMNS)
    return xlsx_streaming_response(export_rows_to_xlsx("Qiymət Təklifləri", cols, [_serialize_quote(r) for r in rows]), "uyol_quotes.xlsx")


@router.get("/quotes/template")
async def template_quotes(
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    cols = await get_merged_columns(db, ctx.tenant_id, "commercial_quotes", QUOTE_COLUMNS)
    sample = [{"quote_number": "QT-2026-0999", "customer_name": "AzərSənaye MMC", "mode": "road", "origin": "İstanbul, TR", "destination": "Bakı, AZ", "cargo_description": "Avadanlıq", "weight_kg": 4500, "volume_cbm": 18, "buy_cost": 2100, "margin_percent": 18, "sell_price": 2478, "currency": "USD", "status": "draft", "custom_fields": {}}]
    return xlsx_streaming_response(export_rows_to_xlsx("Təklif Şablonu", cols, sample), "uyol_quotes_template.xlsx")


@router.post("/quotes/import")
async def import_quotes(
    file: UploadFile = File(...),
    ctx: RequestContext = Depends(require_module("commercial")),
    db: AsyncSession = Depends(get_db),
):
    raw = await file.read()
    cols = await get_merged_columns(db, ctx.tenant_id, "commercial_quotes", QUOTE_COLUMNS)
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "quotes.xlsx", cols)
    cnt = len((await db.execute(select(Quote.id).where(Quote.tenant_id == ctx.tenant_id))).all())
    imported = 0
    for idx, rec in enumerate(records):
        cust = str(rec.get("customer_name") or "").strip()
        if not cust:
            errors.append({"row": idx + 2, "message": "Müştəri adı boşdur"})
            continue
        buy = float(rec.get("buy_cost") or 0)
        margin = float(rec.get("margin_percent") or 18)
        sell = float(rec.get("sell_price") or round(buy * (1 + margin / 100.0), 2))
        db.add(
            Quote(
                tenant_id=ctx.tenant_id,
                quote_number=str(rec.get("quote_number") or f"QT-2026-{cnt + imported + 101:04d}"),
                customer_name=cust,
                mode=str(rec.get("mode") or "road"),
                origin=str(rec.get("origin") or "İstanbul, TR"),
                destination=str(rec.get("destination") or "Bakı, AZ"),
                cargo_description=str(rec.get("cargo_description") or "Ümumi yük"),
                weight_kg=float(rec.get("weight_kg") or 1000),
                volume_cbm=float(rec.get("volume_cbm") or 5),
                buy_cost=buy,
                margin_percent=margin,
                sell_price=sell,
                currency=str(rec.get("currency") or "USD"),
                status=str(rec.get("status") or "draft"),
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}
