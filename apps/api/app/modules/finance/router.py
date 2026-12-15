from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.contracts.events import (
    EVENT_EPOD_CAPTURED,
    EVENT_SHIPMENT_CREATED,
    EVENT_STORAGE_ACCRUED,
)
from app.kernel.auth import RequestContext
from app.kernel.database import AsyncSessionLocal, get_db
from app.kernel.entitlements import require_module
from app.kernel.entity_helpers import get_merged_columns, xlsx_streaming_response
from app.kernel.event_bus import DomainEvent, event_bus
from app.kernel.excel import export_rows_to_xlsx, parse_spreadsheet_bytes
from app.modules.finance.models import Invoice, JobCosting

router = APIRouter(
    prefix="/api/v1/finance",
    tags=["Module 5: Freight Accounting, Job P&L & Cash Flow"],
    dependencies=[Depends(require_module("finance"))],
)

FX_RATES_TO_AZN = {"AZN": 1.0, "USD": 1.70, "EUR": 1.85, "TRY": 0.048, "RUB": 0.019}

INVOICE_COLUMNS = [
    {"key": "invoice_number", "label": "Faktura №"},
    {"key": "invoice_type", "label": "Tip (AR/AP)"},
    {"key": "shipment_code", "label": "Daşıma №"},
    {"key": "counterparty_name", "label": "Qarşı tərəf"},
    {"key": "amount", "label": "Məbləğ"},
    {"key": "contracted_amount", "label": "Müqavilə tarifi"},
    {"key": "paid_amount", "label": "Ödənilib"},
    {"key": "currency", "label": "Valyuta"},
    {"key": "amount_azn", "label": "Məbləğ (₼ AZN)"},
    {"key": "due_date", "label": "Son ödəniş"},
    {"key": "status", "label": "Status"},
    {"key": "audit_note", "label": "Audit qeydi"},
]

JOB_COLUMNS = [
    {"key": "shipment_code", "label": "Daşıma №"},
    {"key": "customer_name", "label": "Müştəri"},
    {"key": "lane", "label": "Marşrut"},
    {"key": "revenue_sell", "label": "Satış gəliri"},
    {"key": "cost_buy", "label": "Alış xərci"},
    {"key": "extra_cost_demurrage", "label": "Demurrage/Detention"},
    {"key": "storage_cost", "label": "Anbar saxlama"},
    {"key": "net_profit", "label": "Xalis mənfəət"},
    {"key": "margin_percent", "label": "Marja (%)"},
    {"key": "currency", "label": "Valyuta"},
    {"key": "lfd_date", "label": "Last Free Day"},
]


class InvoiceCreate(BaseModel):
    invoice_type: str = "AR"
    shipment_code: str = ""
    counterparty_name: str
    amount: float
    contracted_amount: Optional[float] = None
    currency: str = "USD"
    due_date: str = "2027-01-15"
    extra_charges: list[dict[str, Any]] = Field(default_factory=list)
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class CashApplicationRequest(BaseModel):
    """Solves Reddit pain point #3: apply 1 consolidated bank transfer across multiple invoices."""
    bank_reference: str
    total_transfer_amount: float
    allocations: list[dict[str, Any]]  # [{"invoice_id": "...", "amount": 500.0}]


class AddDemurrageRequest(BaseModel):
    amount: float
    reason: str = "Limanda əlavə gözləmə (Demurrage/Detention)"


class CustomFieldsPatch(BaseModel):
    custom_fields: dict[str, Any]


def _serialize_inv(i: Invoice) -> dict:
    variance = round(i.amount - i.contracted_amount, 2) if i.contracted_amount else 0.0
    return {
        "id": i.id,
        "invoice_number": i.invoice_number,
        "invoice_type": i.invoice_type,
        "shipment_code": i.shipment_code,
        "counterparty_name": i.counterparty_name,
        "amount": i.amount,
        "contracted_amount": i.contracted_amount,
        "variance": variance,
        "paid_amount": i.paid_amount,
        "balance_due": round(max(0.0, i.amount - i.paid_amount), 2),
        "currency": i.currency,
        "fx_rate_to_azn": i.fx_rate_to_azn,
        "amount_azn": round(i.amount * i.fx_rate_to_azn, 2),
        "due_date": i.due_date,
        "status": i.status,
        "audit_note": i.audit_note,
        "extra_charges": i.extra_charges or [],
        "custom_fields": i.custom_fields or {},
    }


def _serialize_job(j: JobCosting) -> dict:
    total_cost = j.cost_buy + j.extra_cost_demurrage + j.storage_cost
    net_profit = round(j.revenue_sell - total_cost, 2)
    margin_pct = round((net_profit / j.revenue_sell) * 100.0, 1) if j.revenue_sell > 0 else 0.0
    return {
        "id": j.id,
        "shipment_code": j.shipment_code,
        "customer_name": j.customer_name,
        "lane": j.lane,
        "revenue_sell": j.revenue_sell,
        "cost_buy": j.cost_buy,
        "extra_cost_demurrage": j.extra_cost_demurrage,
        "storage_cost": j.storage_cost,
        "total_cost": round(total_cost, 2),
        "net_profit": net_profit,
        "margin_percent": margin_pct,
        "low_margin_alert": margin_pct < 12.0,
        "currency": j.currency,
        "lfd_date": j.lfd_date,
        "notes": j.notes,
        "custom_fields": j.custom_fields or {},
    }


@router.get("/summary")
async def finance_summary(
    ctx: RequestContext = Depends(require_module("finance")),
    db: AsyncSession = Depends(get_db),
):
    invoices = (await db.execute(select(Invoice).where(Invoice.tenant_id == ctx.tenant_id))).scalars().all()
    jobs = (await db.execute(select(JobCosting).where(JobCosting.tenant_id == ctx.tenant_id))).scalars().all()

    ar_total_azn = sum(i.amount * i.fx_rate_to_azn for i in invoices if i.invoice_type == "AR")
    ar_collected_azn = sum(i.paid_amount * i.fx_rate_to_azn for i in invoices if i.invoice_type == "AR")
    ap_total_azn = sum(i.amount * i.fx_rate_to_azn for i in invoices if i.invoice_type == "AP")
    audit_flagged = sum(1 for i in invoices if i.status == "audit_flagged")
    low_margin_jobs = sum(1 for j in jobs if _serialize_job(j)["low_margin_alert"])

    return {
        "ar_total_azn": round(ar_total_azn, 2),
        "ar_collected_azn": round(ar_collected_azn, 2),
        "ar_outstanding_azn": round(max(0.0, ar_total_azn - ar_collected_azn), 2),
        "ap_total_azn": round(ap_total_azn, 2),
        "audit_flagged_count": audit_flagged,
        "low_margin_jobs_count": low_margin_jobs,
        "fx_rates": FX_RATES_TO_AZN,
    }


@router.get("/invoices")
async def list_invoices(
    invoice_type: Optional[str] = None,
    ctx: RequestContext = Depends(require_module("finance")),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Invoice).where(Invoice.tenant_id == ctx.tenant_id)
    if invoice_type:
        stmt = stmt.where(Invoice.invoice_type == invoice_type)
    stmt = stmt.order_by(Invoice.created_at.desc())
    rows = (await db.execute(stmt)).scalars().all()
    return [_serialize_inv(r) for r in rows]


@router.post("/invoices")
async def create_invoice(
    body: InvoiceCreate,
    ctx: RequestContext = Depends(require_module("finance")),
    db: AsyncSession = Depends(get_db),
):
    cnt = len((await db.execute(select(Invoice.id).where(Invoice.tenant_id == ctx.tenant_id))).all())
    contracted = body.contracted_amount if body.contracted_amount is not None else body.amount
    fx = FX_RATES_TO_AZN.get(body.currency.upper(), 1.70)

    # Auto Carrier Invoice Audit (flags overcharge > 2%)
    status_val = "sent" if body.invoice_type == "AR" else "draft"
    audit_note = "Tarifə tam uyğundur"
    if body.invoice_type == "AP" and contracted > 0 and body.amount > contracted * 1.02:
        diff = round(body.amount - contracted, 2)
        status_val = "audit_flagged"
        audit_note = f"Diqqət: Daşıyıcı fakturası müqavilə tarifindən +{diff} {body.currency} artıqdır!"

    inv = Invoice(
        tenant_id=ctx.tenant_id,
        invoice_number=f"INV-{body.invoice_type}-2026-{cnt + 101:04d}",
        invoice_type=body.invoice_type,
        shipment_code=body.shipment_code,
        counterparty_name=body.counterparty_name,
        amount=body.amount,
        contracted_amount=contracted,
        currency=body.currency.upper(),
        fx_rate_to_azn=fx,
        due_date=body.due_date,
        status=status_val,
        audit_note=audit_note,
        extra_charges=body.extra_charges,
        custom_fields=body.custom_fields,
    )
    db.add(inv)
    await db.commit()
    await db.refresh(inv)
    return _serialize_inv(inv)


@router.post("/cash-application")
async def apply_consolidated_cash(
    body: CashApplicationRequest,
    ctx: RequestContext = Depends(require_module("finance")),
    db: AsyncSession = Depends(get_db),
):
    """Applies a single consolidated bank payment across multiple customer invoices."""
    updated = []
    for alloc in body.allocations:
        inv_id = alloc.get("invoice_id")
        amt = float(alloc.get("amount") or 0)
        if not inv_id or amt <= 0:
            continue
        inv = (
            await db.execute(select(Invoice).where(Invoice.id == inv_id, Invoice.tenant_id == ctx.tenant_id))
        ).scalar_one_or_none()
        if not inv:
            continue
        inv.paid_amount = round(inv.paid_amount + amt, 2)
        if inv.paid_amount >= inv.amount:
            inv.paid_amount = inv.amount
            inv.status = "paid"
        else:
            inv.status = "partially_paid"
        inv.audit_note = f"Bank köçürməsi ({body.bank_reference}) ilə uzlaşdırıldı"
        updated.append(_serialize_inv(inv))
    await db.commit()
    return {"bank_reference": body.bank_reference, "updated_invoices": updated}


@router.patch("/invoices/{invoice_id}/custom-fields")
async def patch_invoice_custom(
    invoice_id: str,
    body: CustomFieldsPatch,
    ctx: RequestContext = Depends(require_module("finance")),
    db: AsyncSession = Depends(get_db),
):
    inv = (await db.execute(select(Invoice).where(Invoice.id == invoice_id, Invoice.tenant_id == ctx.tenant_id))).scalar_one_or_none()
    if not inv:
        raise HTTPException(status_code=404, detail="Faktura tapılmadı")
    inv.custom_fields = {**(inv.custom_fields or {}), **body.custom_fields}
    await db.commit()
    return _serialize_inv(inv)


@router.get("/invoices/export")
async def export_invoices(
    ctx: RequestContext = Depends(require_module("finance")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(Invoice).where(Invoice.tenant_id == ctx.tenant_id))).scalars().all()
    cols = await get_merged_columns(db, ctx.tenant_id, "finance_invoices", INVOICE_COLUMNS)
    return xlsx_streaming_response(export_rows_to_xlsx("Fakturalar", cols, [_serialize_inv(r) for r in rows]), "uyol_invoices.xlsx")


@router.get("/invoices/template")
async def template_invoices(
    ctx: RequestContext = Depends(require_module("finance")),
    db: AsyncSession = Depends(get_db),
):
    cols = await get_merged_columns(db, ctx.tenant_id, "finance_invoices", INVOICE_COLUMNS)
    sample = [{"invoice_number": "INV-AR-2026-0999", "invoice_type": "AR", "shipment_code": "UY-SHP-1001", "counterparty_name": "AzərSənaye MMC", "amount": 2500, "contracted_amount": 2500, "paid_amount": 0, "currency": "USD", "amount_azn": 4250, "due_date": "2027-01-20", "status": "sent", "audit_note": "", "custom_fields": {}}]
    return xlsx_streaming_response(export_rows_to_xlsx("Faktura Şablonu", cols, sample), "uyol_invoices_template.xlsx")


@router.post("/invoices/import")
async def import_invoices(
    file: UploadFile = File(...),
    ctx: RequestContext = Depends(require_module("finance")),
    db: AsyncSession = Depends(get_db),
):
    raw = await file.read()
    cols = await get_merged_columns(db, ctx.tenant_id, "finance_invoices", INVOICE_COLUMNS)
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "invoices.xlsx", cols)
    cnt = len((await db.execute(select(Invoice.id).where(Invoice.tenant_id == ctx.tenant_id))).all())
    imported = 0
    for idx, rec in enumerate(records):
        cp = str(rec.get("counterparty_name") or "").strip()
        if not cp:
            errors.append({"row": idx + 2, "message": "Qarşı tərəf adı boşdur"})
            continue
        itype = str(rec.get("invoice_type") or "AR").upper()
        amt = float(rec.get("amount") or 0)
        contracted = float(rec.get("contracted_amount") or amt)
        curr = str(rec.get("currency") or "USD").upper()
        status_val = str(rec.get("status") or "sent")
        note = str(rec.get("audit_note") or "")
        if itype == "AP" and contracted > 0 and amt > contracted * 1.02:
            status_val = "audit_flagged"
            note = f"Avto-audit: +{round(amt - contracted, 2)} {curr} artıq məbləğ"
        db.add(
            Invoice(
                tenant_id=ctx.tenant_id,
                invoice_number=str(rec.get("invoice_number") or f"INV-{itype}-2026-{cnt + imported + 101:04d}"),
                invoice_type=itype,
                shipment_code=str(rec.get("shipment_code") or ""),
                counterparty_name=cp,
                amount=amt,
                contracted_amount=contracted,
                paid_amount=float(rec.get("paid_amount") or 0),
                currency=curr,
                fx_rate_to_azn=FX_RATES_TO_AZN.get(curr, 1.70),
                due_date=str(rec.get("due_date") or "2027-01-20"),
                status=status_val,
                audit_note=note,
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}


# ---------- Job Costing (Per-Shipment P&L) ----------

@router.get("/job-costings")
async def list_job_costings(
    ctx: RequestContext = Depends(require_module("finance")),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(JobCosting)
            .where(JobCosting.tenant_id == ctx.tenant_id)
            .order_by(JobCosting.created_at.desc())
        )
    ).scalars().all()
    return [_serialize_job(r) for r in rows]


@router.post("/job-costings/{job_id}/demurrage")
async def add_demurrage_charge(
    job_id: str,
    body: AddDemurrageRequest,
    ctx: RequestContext = Depends(require_module("finance")),
    db: AsyncSession = Depends(get_db),
):
    job = (
        await db.execute(select(JobCosting).where(JobCosting.id == job_id, JobCosting.tenant_id == ctx.tenant_id))
    ).scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job P&L tapılmadı")
    job.extra_cost_demurrage = round(job.extra_cost_demurrage + body.amount, 2)
    job.notes = f"{job.notes}\n+ {body.amount} {job.currency}: {body.reason}".strip()
    await db.commit()
    await db.refresh(job)
    return _serialize_job(job)


@router.get("/job-costings/export")
async def export_jobs(
    ctx: RequestContext = Depends(require_module("finance")),
    db: AsyncSession = Depends(get_db),
):
    rows = (await db.execute(select(JobCosting).where(JobCosting.tenant_id == ctx.tenant_id))).scalars().all()
    cols = await get_merged_columns(db, ctx.tenant_id, "finance_jobs", JOB_COLUMNS)
    return xlsx_streaming_response(export_rows_to_xlsx("Job Costing PnL", cols, [_serialize_job(r) for r in rows]), "uyol_job_costing.xlsx")


# ---------- Event Subscribers ----------

async def _on_shipment_created(evt: DomainEvent) -> None:
    p = evt.payload
    async with AsyncSessionLocal() as db:
        job = JobCosting(
            tenant_id=evt.tenant_id,
            shipment_code=p.get("shipment_code", ""),
            customer_name=p.get("customer_name", ""),
            lane=f"{p.get('origin', '')} → {p.get('destination', '')}",
            revenue_sell=float(p.get("sell_price") or 0),
            cost_buy=float(p.get("buy_cost") or 0),
            currency=p.get("currency", "USD"),
            lfd_date=p.get("last_free_day", ""),
        )
        db.add(job)
        await db.commit()


async def _on_epod_captured(evt: DomainEvent) -> None:
    """POD-Gated Instant Invoicing: auto-drafts AR invoice the moment driver submits ePOD!"""
    p = evt.payload
    code = p.get("shipment_code", "")
    if not code:
        return
    async with AsyncSessionLocal() as db:
        job = (
            await db.execute(
                select(JobCosting).where(
                    JobCosting.tenant_id == evt.tenant_id,
                    JobCosting.shipment_code == code,
                )
            )
        ).scalars().first()
        cnt = len((await db.execute(select(Invoice.id).where(Invoice.tenant_id == evt.tenant_id))).all())
        amount = job.revenue_sell if job else 1800.0
        curr = job.currency if job else "USD"
        inv = Invoice(
            tenant_id=evt.tenant_id,
            invoice_number=f"INV-AR-2026-{cnt + 101:04d}",
            invoice_type="AR",
            shipment_code=code,
            counterparty_name=job.customer_name if job else p.get("customer_name", "Müştəri"),
            amount=amount,
            contracted_amount=amount,
            currency=curr,
            fx_rate_to_azn=FX_RATES_TO_AZN.get(curr, 1.70),
            due_date="2027-01-10",
            status="sent",
            audit_note=f"ePOD ({p.get('recipient_name', 'Alıcı')}) təsdiqi ilə avtomatik yaradıldı",
        )
        db.add(inv)
        await db.commit()


async def _on_storage_accrued(evt: DomainEvent) -> None:
    p = evt.payload
    code = p.get("shipment_code")
    fee = float(p.get("amount") or 0)
    if not code or fee <= 0:
        return
    async with AsyncSessionLocal() as db:
        job = (
            await db.execute(
                select(JobCosting).where(
                    JobCosting.tenant_id == evt.tenant_id,
                    JobCosting.shipment_code == code,
                )
            )
        ).scalars().first()
        if job:
            job.storage_cost = round(job.storage_cost + fee, 2)
            await db.commit()


def register_finance_events() -> None:
    event_bus.subscribe(EVENT_SHIPMENT_CREATED, _on_shipment_created)
    event_bus.subscribe(EVENT_EPOD_CAPTURED, _on_epod_captured)
    event_bus.subscribe(EVENT_STORAGE_ACCRUED, _on_storage_accrued)
