from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from typing import Any, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit_and_sync import (
    convert_deal_to_logistics_shipment,
    push_account_to_finance,
    record_crm_audit,
)
from app.config import config
from app.database import get_db
from app.decimal_utils import ZERO, money_str, q_money, to_azn
from app.models import CrmAccount, CrmDeal, CrmQuote
from uyol_sdk.company_context import get_requested_company_id
from uyol_sdk.excel import export_rows_to_xlsx, xlsx_response

router = APIRouter(prefix="/api/v1/crm", tags=["CRM: Müştərilər, Satış Qıfı (Deals) & Qiymət Təklifləri"])

DEAL_STAGES = [
    {"key": "lead", "label": "Yeni Sorğu (Lead)", "probability": 20},
    {"key": "qualified", "label": "Qiymətləndirmə", "probability": 40},
    {"key": "quote_sent", "label": "Təklif Göndərildi", "probability": 60},
    {"key": "negotiation", "label": "Danışıqlar", "probability": 80},
    {"key": "won", "label": "Qazanıldı (Won)", "probability": 100},
    {"key": "lost", "label": "İtirildi (Lost)", "probability": 0},
]

INCOTERMS = ["EXW", "FCA", "FOB", "CIF", "CIP", "DAP", "DDP"]


class AccountCreate(BaseModel):
    company_name: str = Field(..., min_length=2, max_length=200)
    voen: str = ""
    industry: str = "İstehsal / Sənaye"
    tier: str = Field(default="B-Orta", pattern="^(VIP|A-Korporativ|B-Orta|Yeni)$")
    status: str = Field(default="active", pattern="^(lead|active|churn_risk|inactive)$")
    country: str = "Azərbaycan"
    city: str = "Bakı"
    primary_lanes: str = "İstanbul → Bakı"
    preferred_mode: str = "road"
    credit_limit_azn: Decimal = Decimal("15000.0000")
    payment_term_days: int = 15
    contact_name: str = ""
    contact_title: str = "Logistika Meneceri"
    contact_phone: str = ""
    contact_whatsapp: str = ""
    contact_email: str = ""
    instagram_handle: str = ""
    owner_name: str = "Kamran Vəliyev"
    source_channel: str = "direct"
    sync_to_finance: bool = False
    notes: str = ""


class AccountPatch(BaseModel):
    tier: Optional[str] = None
    status: Optional[str] = None
    credit_limit_azn: Optional[Decimal] = None
    payment_term_days: Optional[int] = None
    contact_phone: Optional[str] = None
    contact_email: Optional[str] = None
    nps_score: Optional[int] = None
    notes: Optional[str] = None


class DealCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=220)
    account_id: str = ""
    customer_name: str = Field(..., min_length=2, max_length=200)
    stage: str = Field(default="lead", pattern="^(lead|qualified|quote_sent|negotiation|won|lost)$")
    source_channel: str = "whatsapp"
    owner_name: str = "Kamran Vəliyev"
    origin: str = "İstanbul, Türkiyə"
    destination: str = "Bakı, Azərbaycan"
    transport_mode: str = "road"
    incoterms: str = "DAP"
    cargo_description: str = "Kommersiya yükü"
    weight_kg: Decimal = Decimal("18000.0000")
    volume_cbm: Decimal = Decimal("68.0000")
    currency: str = "USD"
    sell_price_orig: Decimal = Decimal("4200.0000")
    est_buy_cost_orig: Decimal = Decimal("3300.0000")
    expected_close_date: date = Field(default_factory=lambda: date.today() + timedelta(days=10))
    notes: str = ""


class DealStagePatch(BaseModel):
    stage: str = Field(..., pattern="^(lead|qualified|quote_sent|negotiation|won|lost)$")
    lost_reason: str = ""


class QuoteLineInput(BaseModel):
    description: str
    buy_price: Decimal = ZERO
    sell_price: Decimal = ZERO


class QuoteCreate(BaseModel):
    deal_id: str = ""
    account_id: str = ""
    customer_name: str = Field(..., min_length=2, max_length=200)
    route_label: str = Field(..., min_length=3, max_length=200)
    transport_mode: str = "road"
    incoterms: str = "DAP"
    transit_days: int = 5
    currency: str = "USD"
    valid_until: date = Field(default_factory=lambda: date.today() + timedelta(days=14))
    terms_text: str = "Yükləmə/boşaltma üçün 24 saat pulsuz vaxt verilir. Sonrakı hər gün üçün 150 USD boşdayanma tətbiq olunur."
    lines: list[QuoteLineInput] = Field(..., min_length=1)


class QuoteStatusPatch(BaseModel):
    status: str = Field(..., pattern="^(draft|sent|accepted|rejected|expired)$")


def _compute_deal_financials(sell_orig: Decimal, buy_orig: Decimal, curr: str) -> tuple[Decimal, Decimal, Decimal]:
    sell_azn = to_azn(sell_orig, curr)
    buy_azn = to_azn(buy_orig, curr)
    profit_azn = q_money(sell_azn - buy_azn)
    margin = q_money((profit_azn / sell_azn) * Decimal("100")) if sell_azn > ZERO else ZERO
    return sell_azn, profit_azn, margin


def _serialize_account(a: CrmAccount) -> dict[str, Any]:
    return {
        "id": a.id,
        "company_id": getattr(a, "company_id", "") or "",
        "account_code": a.account_code,
        "company_name": a.company_name,
        "voen": a.voen,
        "industry": a.industry,
        "tier": a.tier,
        "status": a.status,
        "country": a.country,
        "city": a.city,
        "primary_lanes": a.primary_lanes,
        "preferred_mode": a.preferred_mode,
        "credit_limit_azn": money_str(a.credit_limit_azn),
        "payment_term_days": a.payment_term_days,
        "contact_name": a.contact_name,
        "contact_title": a.contact_title,
        "contact_phone": a.contact_phone,
        "contact_whatsapp": a.contact_whatsapp,
        "contact_email": a.contact_email,
        "instagram_handle": a.instagram_handle,
        "owner_name": a.owner_name,
        "source_channel": a.source_channel,
        "nps_score": a.nps_score,
        "finance_synced": a.finance_synced,
        "notes": a.notes,
    }


def _serialize_deal(d: CrmDeal) -> dict[str, Any]:
    return {
        "id": d.id,
        "company_id": getattr(d, "company_id", "") or "",
        "deal_code": d.deal_code,
        "title": d.title,
        "account_id": d.account_id,
        "customer_name": d.customer_name,
        "stage": d.stage,
        "source_channel": d.source_channel,
        "owner_name": d.owner_name,
        "origin": d.origin,
        "destination": d.destination,
        "transport_mode": d.transport_mode,
        "incoterms": d.incoterms,
        "cargo_description": d.cargo_description,
        "weight_kg": money_str(d.weight_kg),
        "volume_cbm": money_str(d.volume_cbm),
        "currency": d.currency,
        "sell_price_orig": money_str(d.sell_price_orig),
        "est_buy_cost_orig": money_str(d.est_buy_cost_orig),
        "sell_price_azn": money_str(d.sell_price_azn),
        "est_profit_azn": money_str(d.est_profit_azn),
        "margin_pct": money_str(d.margin_pct),
        "probability_pct": d.probability_pct,
        "expected_close_date": d.expected_close_date.isoformat(),
        "lost_reason": d.lost_reason,
        "converted_shipment_code": d.converted_shipment_code,
        "notes": d.notes,
    }


def _serialize_quote(q: CrmQuote) -> dict[str, Any]:
    return {
        "id": q.id,
        "company_id": getattr(q, "company_id", "") or "",
        "quote_number": q.quote_number,
        "deal_id": q.deal_id,
        "account_id": q.account_id,
        "customer_name": q.customer_name,
        "route_label": q.route_label,
        "transport_mode": q.transport_mode,
        "incoterms": q.incoterms,
        "transit_days": q.transit_days,
        "currency": q.currency,
        "lines": q.lines or [],
        "total_buy_orig": money_str(q.total_buy_orig),
        "total_sell_orig": money_str(q.total_sell_orig),
        "total_sell_azn": money_str(q.total_sell_azn),
        "margin_pct": money_str(q.margin_pct),
        "valid_until": q.valid_until.isoformat(),
        "status": q.status,
        "prepared_by": q.prepared_by,
        "terms_text": q.terms_text,
    }


@router.get("/meta")
async def get_crm_meta():
    return {
        "stages": DEAL_STAGES,
        "incoterms": INCOTERMS,
        "channels": ["whatsapp", "instagram", "facebook", "telegram", "linkedin", "web", "call", "referral"],
    }


# ---------- Accounts ----------

@router.get("/accounts/export")
async def export_crm_accounts(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rows_db = (await db.execute(select(CrmAccount).where(CrmAccount.tenant_id == tid).order_by(CrmAccount.company_name.asc()))).scalars().all()
    cols = [
        {"key": "account_code", "label": "Kod"},
        {"key": "company_name", "label": "Şirkət"},
        {"key": "voen", "label": "VÖEN"},
        {"key": "tier", "label": "Dərəcə"},
        {"key": "industry", "label": "Sektor"},
        {"key": "primary_lanes", "label": "Əsas Marşrutlar"},
        {"key": "credit_limit_azn", "label": "Kredit Limiti (AZN)"},
        {"key": "contact_name", "label": "Əlaqədar Şəxs"},
        {"key": "contact_phone", "label": "Telefon"},
        {"key": "status", "label": "Status"},
    ]
    return xlsx_response(export_rows_to_xlsx("CRM Müştəri Bazası", cols, [_serialize_account(a) for a in rows_db]), "uyol_crm_musteriler.xlsx")


@router.get("/accounts")
async def list_accounts(request: Request, tier: Optional[str] = None, status: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    stmt = select(CrmAccount).where(CrmAccount.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(CrmAccount.company_id == req_cid)
    if tier:
        stmt = stmt.where(CrmAccount.tier == tier)
    if status:
        stmt = stmt.where(CrmAccount.status == status)
    rows = (await db.execute(stmt.order_by(desc(CrmAccount.created_at)))).scalars().all()
    return {"total": len(rows), "accounts": [_serialize_account(a) for a in rows]}


@router.post("/accounts")
async def create_account(body: AccountCreate, request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    resolved_cid = (get_requested_company_id(request) or "").strip()
    code = f"ACC-{str(uuid4().int)[:5]}"
    synced_fin = False
    if body.sync_to_finance:
        synced_fin = await push_account_to_finance(
            {
                "name": body.company_name.strip(),
                "counterparty_type": "customer",
                "voen": body.voen.strip(),
                "country": body.country,
                "payment_term_days": body.payment_term_days,
                "contact_email": body.contact_email,
                "contact_phone": body.contact_phone,
            }
        )
    acc = CrmAccount(
        tenant_id=tid,
        company_id=resolved_cid,
        account_code=code,
        company_name=body.company_name.strip(),
        voen=body.voen.strip(),
        industry=body.industry,
        tier=body.tier,
        status=body.status,
        country=body.country,
        city=body.city,
        primary_lanes=body.primary_lanes,
        preferred_mode=body.preferred_mode,
        credit_limit_azn=q_money(body.credit_limit_azn),
        payment_term_days=body.payment_term_days,
        contact_name=body.contact_name,
        contact_title=body.contact_title,
        contact_phone=body.contact_phone,
        contact_whatsapp=body.contact_whatsapp or body.contact_phone,
        contact_email=body.contact_email,
        instagram_handle=body.instagram_handle,
        owner_name=body.owner_name,
        source_channel=body.source_channel,
        finance_synced=synced_fin,
        notes=body.notes,
    )
    db.add(acc)
    await record_crm_audit(
        db, action="CREATE_ACCOUNT", entity_type="CRM Müştəri", entity_ref=code, summary=f"Yeni müştəri əlavə edildi: {acc.company_name} (VÖEN: {acc.voen or '—'})", path="/api/v1/crm/accounts"
    )
    await db.commit()
    await db.refresh(acc)
    return _serialize_account(acc)


@router.post("/accounts/{account_id}/sync-finance")
async def sync_account_to_finance_endpoint(account_id: str, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    acc = (await db.execute(select(CrmAccount).where(CrmAccount.id == account_id, CrmAccount.tenant_id == tid))).scalar_one_or_none()
    if not acc:
        raise HTTPException(status_code=404, detail="Müştəri tapılmadı.")
    ok = await push_account_to_finance(
        {
            "name": acc.company_name,
            "counterparty_type": "customer",
            "voen": acc.voen,
            "country": acc.country,
            "payment_term_days": acc.payment_term_days,
            "contact_email": acc.contact_email,
            "contact_phone": acc.contact_phone,
        }
    )
    acc.finance_synced = ok
    await record_crm_audit(
        db, action="SYNC_FINANCE", entity_type="CRM Müştəri", entity_ref=acc.account_code, summary=f"{acc.company_name} Maliyyə servisinə (03-finance) göndərildi (status: {'Uğurlu' if ok else 'Gözləyir'})", path=f"/api/v1/crm/accounts/{account_id}/sync-finance"
    )
    await db.commit()
    return {"synced": ok, "account": _serialize_account(acc)}


@router.patch("/accounts/{account_id}")
async def patch_account(account_id: str, body: AccountPatch, db: AsyncSession = Depends(get_db)):
    acc = (await db.execute(select(CrmAccount).where(CrmAccount.id == account_id))).scalar_one_or_none()
    if not acc:
        raise HTTPException(status_code=404, detail="Müştəri tapılmadı.")
    for k, v in body.model_dump(exclude_none=True).items():
        if k == "credit_limit_azn":
            v = q_money(v)
        setattr(acc, k, v)
    await db.commit()
    return _serialize_account(acc)


# ---------- Deals Pipeline ----------

@router.get("/deals")
async def list_deals(request: Request, stage: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    stmt = select(CrmDeal).where(CrmDeal.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(CrmDeal.company_id == req_cid)
    if stage:
        stmt = stmt.where(CrmDeal.stage == stage)
    rows = (await db.execute(stmt.order_by(desc(CrmDeal.created_at)))).scalars().all()
    return {"total": len(rows), "stages": DEAL_STAGES, "deals": [_serialize_deal(d) for d in rows]}


@router.post("/deals")
async def create_deal(body: DealCreate, request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    resolved_cid = (get_requested_company_id(request) or "").strip()
    sell_o = q_money(body.sell_price_orig)
    buy_o = q_money(body.est_buy_cost_orig)
    curr = body.currency.strip().upper()
    sell_azn, prof_azn, margin = _compute_deal_financials(sell_o, buy_o, curr)
    prob = next((s["probability"] for s in DEAL_STAGES if s["key"] == body.stage), 40)

    deal = CrmDeal(
        tenant_id=tid,
        company_id=resolved_cid,
        deal_code=f"DL-{str(uuid4().int)[:5]}",
        title=body.title.strip(),
        account_id=body.account_id,
        customer_name=body.customer_name.strip(),
        stage=body.stage,
        source_channel=body.source_channel,
        owner_name=body.owner_name,
        origin=body.origin.strip(),
        destination=body.destination.strip(),
        transport_mode=body.transport_mode,
        incoterms=body.incoterms,
        cargo_description=body.cargo_description,
        weight_kg=q_money(body.weight_kg),
        volume_cbm=q_money(body.volume_cbm),
        currency=curr,
        sell_price_orig=sell_o,
        est_buy_cost_orig=buy_o,
        sell_price_azn=sell_azn,
        est_profit_azn=prof_azn,
        margin_pct=margin,
        probability_pct=prob,
        expected_close_date=body.expected_close_date,
        notes=body.notes,
    )
    db.add(deal)
    await record_crm_audit(
        db, action="CREATE_DEAL", entity_type="Satış Sövdələşməsi", entity_ref=deal.deal_code, summary=f"Yeni sövdələşmə: {deal.title} ({deal.customer_name}, {sell_o} {curr}, Marja {margin}%)", path="/api/v1/crm/deals"
    )
    await db.commit()
    await db.refresh(deal)
    return _serialize_deal(deal)


@router.patch("/deals/{deal_id}/stage")
async def move_deal_stage(deal_id: str, body: DealStagePatch, db: AsyncSession = Depends(get_db)):
    deal = (await db.execute(select(CrmDeal).where(CrmDeal.id == deal_id))).scalar_one_or_none()
    if not deal:
        raise HTTPException(status_code=404, detail="Sövdələşmə tapılmadı.")
    old = deal.stage
    deal.stage = body.stage
    deal.probability_pct = next((s["probability"] for s in DEAL_STAGES if s["key"] == body.stage), 50)
    if body.stage == "lost" and body.lost_reason:
        deal.lost_reason = body.lost_reason
    await record_crm_audit(
        db, action="MOVE_DEAL", entity_type="Satış Qıfı", entity_ref=deal.deal_code, summary=f"{deal.deal_code} mərhələsi dəyişdi: {old} → {body.stage}", http_method="PATCH", path=f"/api/v1/crm/deals/{deal_id}/stage"
    )
    await db.commit()
    return _serialize_deal(deal)


@router.post("/deals/{deal_id}/convert-to-shipment")
async def convert_deal_to_shipment_endpoint(deal_id: str, db: AsyncSession = Depends(get_db)):
    """One-click conversion from Won CRM Deal into a live Logistics Shipment in Servis 1 (01-logistics)."""
    deal = (await db.execute(select(CrmDeal).where(CrmDeal.id == deal_id))).scalar_one_or_none()
    if not deal:
        raise HTTPException(status_code=404, detail="Sövdələşmə tapılmadı.")
    if deal.converted_shipment_code:
        return {"already_converted": True, "shipment_code": deal.converted_shipment_code, "deal": _serialize_deal(deal)}

    ship_code = await convert_deal_to_logistics_shipment(
        {
            "customer_name": deal.customer_name,
            "mode": deal.transport_mode,
            "origin": deal.origin,
            "destination": deal.destination,
            "cargo_description": deal.cargo_description,
            "weight_kg": float(deal.weight_kg),
            "volume_cbm": float(deal.volume_cbm),
            "freight_price": float(deal.sell_price_orig),
            "freight_currency": deal.currency,
            "notes": f"CRM {deal.deal_code} sövdələşməsindən avtomatik yaradılıb ({deal.incoterms})",
        }
    )
    deal.stage = "won"
    deal.probability_pct = 100
    deal.converted_shipment_code = ship_code or f"UY-CRM-{deal.deal_code[-4:]}"
    await record_crm_audit(
        db, action="CONVERT_SHIPMENT", entity_type="CRM → Lojistika", entity_ref=deal.converted_shipment_code, summary=f"{deal.deal_code} qazanılaraq Lojistika sifarişinə çevrildi: {deal.converted_shipment_code}", path=f"/api/v1/crm/deals/{deal_id}/convert-to-shipment"
    )
    await db.commit()
    return {"converted": True, "live_logistics_created": bool(ship_code), "shipment_code": deal.converted_shipment_code, "deal": _serialize_deal(deal)}


# ---------- Commercial Quotes ----------

@router.get("/quotes")
async def list_quotes(request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    stmt = select(CrmQuote).where(CrmQuote.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(CrmQuote.company_id == req_cid)
    rows = (await db.execute(stmt.order_by(desc(CrmQuote.created_at)))).scalars().all()
    return {"total": len(rows), "quotes": [_serialize_quote(q) for q in rows]}


@router.post("/quotes")
async def create_quote(body: QuoteCreate, request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    resolved_cid = (get_requested_company_id(request) or "").strip()
    curr = body.currency.strip().upper()
    tot_buy = ZERO
    tot_sell = ZERO
    clean_lines = []
    for ln in body.lines:
        b = q_money(ln.buy_price)
        s = q_money(ln.sell_price)
        tot_buy = q_money(tot_buy + b)
        tot_sell = q_money(tot_sell + s)
        clean_lines.append({"description": ln.description, "buy_price": money_str(b), "sell_price": money_str(s)})

    sell_azn, _, margin = _compute_deal_financials(tot_sell, tot_buy, curr)
    q_no = f"QT-{date.today().strftime('%Y%m')}-{str(uuid4().int)[:4]}"
    q = CrmQuote(
        tenant_id=tid,
        company_id=resolved_cid,
        quote_number=q_no,
        deal_id=body.deal_id,
        account_id=body.account_id,
        customer_name=body.customer_name.strip(),
        route_label=body.route_label.strip(),
        transport_mode=body.transport_mode,
        incoterms=body.incoterms,
        transit_days=body.transit_days,
        currency=curr,
        lines=clean_lines,
        total_buy_orig=tot_buy,
        total_sell_orig=tot_sell,
        total_sell_azn=sell_azn,
        margin_pct=margin,
        valid_until=body.valid_until,
        status="draft",
        terms_text=body.terms_text,
    )
    db.add(q)
    await record_crm_audit(
        db, action="CREATE_QUOTE", entity_type="Qiymət Təklifi", entity_ref=q_no, summary=f"Yeni təklif: {q_no} ({q.customer_name}, {tot_sell} {curr}, Marja {margin}%)", path="/api/v1/crm/quotes"
    )
    await db.commit()
    await db.refresh(q)
    return _serialize_quote(q)


@router.patch("/quotes/{quote_id}")
async def update_quote_status(quote_id: str, body: QuoteStatusPatch, db: AsyncSession = Depends(get_db)):
    q = (await db.execute(select(CrmQuote).where(CrmQuote.id == quote_id))).scalar_one_or_none()
    if not q:
        raise HTTPException(status_code=404, detail="Təklif tapılmadı.")
    q.status = body.status
    await record_crm_audit(
        db, action="QUOTE_STATUS", entity_type="Qiymət Təklifi", entity_ref=q.quote_number, summary=f"{q.quote_number} statusu: {body.status}", http_method="PATCH", path=f"/api/v1/crm/quotes/{quote_id}"
    )
    await db.commit()
    return _serialize_quote(q)
