from __future__ import annotations

import csv
import io
from datetime import date
from decimal import Decimal
from typing import Any, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounting_engine import convert_to_azn, post_adjustment_note, resolve_exchange_rate
from app.audit import record_finance_audit
from app.config import config
from app.database import get_db
from app.decimal_utils import ZERO, money_str, q_money, q_rate, rate_str
from app.models import (
    FinanceAdjustmentNote,
    FinanceCounterparty,
    FinanceInvoice,
    FinancePayment,
)
from app.rbac import ActorContext, require_permission
from uyol_sdk.excel import export_rows_to_xlsx, xlsx_response

router = APIRouter(prefix="/api/v1/finance", tags=["Modul 2: AR/AP, Aging, Üzləşdirmə Aktı & Credit/Debit Notes"])


class CounterpartyCreate(BaseModel):
    code: Optional[str] = None
    name: str = Field(..., min_length=2, max_length=200)
    counterparty_type: str = Field(default="customer", pattern="^(customer|carrier|foreign_agent|supplier)$")
    voen: str = ""
    tax_regime: str = Field(default="vat_payer", pattern="^(vat_payer|simplified|non_resident)$")
    country: str = "Azərbaycan"
    default_currency: str = "AZN"
    payment_term_days: int = 15
    bank_iban: str = ""
    contact_email: str = ""
    contact_phone: str = ""


class CounterpartyPatch(BaseModel):
    name: Optional[str] = None
    voen: Optional[str] = None
    tax_regime: Optional[str] = None
    default_currency: Optional[str] = None
    payment_term_days: Optional[int] = None
    bank_iban: Optional[str] = None
    contact_email: Optional[str] = None
    contact_phone: Optional[str] = None
    is_active: Optional[bool] = None


class AdjustmentNoteCreate(BaseModel):
    note_type: str = Field(..., pattern="^(credit_note|debit_note)$")
    counterparty_id: str
    invoice_id: str = ""
    reason_category: str = Field(default="delay_penalty", pattern="^(delay_penalty|cargo_damage|price_adjustment|other)$")
    reason_text: str = Field(..., min_length=3, max_length=300)
    issue_date: date = Field(default_factory=date.today)
    amount_orig: Decimal
    currency: str = "AZN"
    exchange_rate: Optional[Decimal] = None
    auto_post: bool = True


def _aging_bucket(days_overdue: int) -> str:
    if days_overdue <= 0:
        return "current"
    if days_overdue <= 30:
        return "0_30"
    if days_overdue <= 60:
        return "31_60"
    if days_overdue <= 90:
        return "61_90"
    return "90_plus"


@router.get("/counterparties")
async def list_counterparties(
    counterparty_type: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("arap.view")),
):
    tid = config.default_tenant_id
    stmt = select(FinanceCounterparty).where(FinanceCounterparty.tenant_id == tid)
    if counterparty_type:
        stmt = stmt.where(FinanceCounterparty.counterparty_type == counterparty_type)
    cps = (await db.execute(stmt.order_by(FinanceCounterparty.name.asc()))).scalars().all()

    invoices = (
        await db.execute(
            select(FinanceInvoice).where(FinanceInvoice.tenant_id == tid, FinanceInvoice.status == "posted")
        )
    ).scalars().all()
    notes = (
        await db.execute(
            select(FinanceAdjustmentNote).where(
                FinanceAdjustmentNote.tenant_id == tid, FinanceAdjustmentNote.status == "posted"
            )
        )
    ).scalars().all()

    today = date.today()
    ar_by_cp: dict[str, Decimal] = {}
    ap_by_cp: dict[str, Decimal] = {}
    overdue_ar_by_cp: dict[str, Decimal] = {}
    overdue_ap_by_cp: dict[str, Decimal] = {}

    for inv in invoices:
        rem_orig = q_money(inv.total_orig - inv.paid_orig)
        if rem_orig <= ZERO:
            continue
        rem_azn = q_money(rem_orig * inv.exchange_rate_snapshot)
        if inv.doc_type in ("sales_invoice", "service_act"):
            ar_by_cp[inv.counterparty_id] = q_money(ar_by_cp.get(inv.counterparty_id, ZERO) + rem_azn)
            if inv.due_date < today:
                overdue_ar_by_cp[inv.counterparty_id] = q_money(overdue_ar_by_cp.get(inv.counterparty_id, ZERO) + rem_azn)
        else:
            ap_by_cp[inv.counterparty_id] = q_money(ap_by_cp.get(inv.counterparty_id, ZERO) + rem_azn)
            if inv.due_date < today:
                overdue_ap_by_cp[inv.counterparty_id] = q_money(overdue_ap_by_cp.get(inv.counterparty_id, ZERO) + rem_azn)

    cp_type_map = {c.id: c.counterparty_type for c in cps}
    for n in notes:
        ctype = cp_type_map.get(n.counterparty_id, "customer")
        if ctype == "customer":
            delta = -n.amount_azn if n.note_type == "credit_note" else n.amount_azn
            ar_by_cp[n.counterparty_id] = q_money(ar_by_cp.get(n.counterparty_id, ZERO) + delta)
        else:
            delta = -n.amount_azn if n.note_type == "debit_note" else n.amount_azn
            ap_by_cp[n.counterparty_id] = q_money(ap_by_cp.get(n.counterparty_id, ZERO) + delta)

    items = []
    for c in cps:
        ar_bal = ar_by_cp.get(c.id, ZERO)
        ap_bal = ap_by_cp.get(c.id, ZERO)
        items.append(
            {
                "id": c.id,
                "code": c.code,
                "name": c.name,
                "counterparty_type": c.counterparty_type,
                "voen": c.voen,
                "tax_regime": c.tax_regime,
                "country": c.country,
                "default_currency": c.default_currency,
                "payment_term_days": c.payment_term_days,
                "bank_iban": c.bank_iban,
                "contact_email": c.contact_email,
                "contact_phone": c.contact_phone,
                "is_active": c.is_active,
                "receivable_azn": money_str(ar_bal),
                "payable_azn": money_str(ap_bal),
                "overdue_receivable_azn": money_str(overdue_ar_by_cp.get(c.id, ZERO)),
                "overdue_payable_azn": money_str(overdue_ap_by_cp.get(c.id, ZERO)),
                "net_balance_azn": money_str(q_money(ar_bal - ap_bal)),
                "external_1c_id": c.external_1c_id,
                "sync_status": c.sync_status,
                "last_synced_at": c.last_synced_at.isoformat() if c.last_synced_at else None,
            }
        )
    return {"total": len(items), "counterparties": items}


@router.post("/counterparties")
async def create_counterparty(
    body: CounterpartyCreate,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("arap.manage")),
):
    tid = config.default_tenant_id
    code = (body.code or f"CP-{str(uuid4())[:6].upper()}").strip()
    cp = FinanceCounterparty(
        tenant_id=tid,
        code=code,
        name=body.name.strip(),
        counterparty_type=body.counterparty_type,
        voen=body.voen.strip(),
        tax_regime=body.tax_regime,
        country=body.country.strip(),
        default_currency=body.default_currency.strip().upper(),
        payment_term_days=body.payment_term_days,
        bank_iban=body.bank_iban.strip(),
        contact_email=body.contact_email.strip(),
        contact_phone=body.contact_phone.strip(),
        sync_status="pending",
    )
    db.add(cp)
    await record_finance_audit(
        db,
        actor,
        action="CREATE",
        entity_type="Kontragent",
        entity_ref=cp.code,
        summary=f"Yeni kontragent yaradıldı: {cp.name} (VÖEN: {cp.voen or 'Yoxdur'})",
        path="/api/v1/finance/counterparties",
    )
    await db.commit()
    await db.refresh(cp)
    return {"id": cp.id, "code": cp.code, "name": cp.name, "voen": cp.voen, "counterparty_type": cp.counterparty_type}


@router.patch("/counterparties/{cp_id}")
async def update_counterparty(
    cp_id: str,
    body: CounterpartyPatch,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("arap.manage")),
):
    tid = config.default_tenant_id
    cp = (
        await db.execute(select(FinanceCounterparty).where(FinanceCounterparty.id == cp_id, FinanceCounterparty.tenant_id == tid))
    ).scalar_one_or_none()
    if not cp:
        raise HTTPException(status_code=404, detail="Kontragent tapılmadı.")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(cp, k, v)
    cp.sync_status = "pending"
    await record_finance_audit(
        db,
        actor,
        action="UPDATE",
        entity_type="Kontragent",
        entity_ref=cp.code,
        summary=f"Kontragent yeniləndi: {cp.name}",
        http_method="PATCH",
        path=f"/api/v1/finance/counterparties/{cp_id}",
    )
    await db.commit()
    return {"id": cp.id, "name": cp.name, "voen": cp.voen, "sync_status": cp.sync_status}


@router.get("/ar-ap/aging")
async def get_aging_report(
    side: str = Query(default="ar", pattern="^(ar|ap)$"),
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("arap.view")),
):
    """AR / AP Aging Report across 0-30, 31-60, 61-90, 90+ overdue days buckets."""
    tid = config.default_tenant_id
    doc_types = ("sales_invoice", "service_act") if side == "ar" else ("vendor_bill",)
    invoices = (
        await db.execute(
            select(FinanceInvoice)
            .where(
                FinanceInvoice.tenant_id == tid,
                FinanceInvoice.status == "posted",
                FinanceInvoice.doc_type.in_(doc_types),
            )
            .order_by(FinanceInvoice.due_date.asc())
        )
    ).scalars().all()

    today = date.today()
    totals = {"current": ZERO, "0_30": ZERO, "31_60": ZERO, "61_90": ZERO, "90_plus": ZERO, "total": ZERO}
    by_cp: dict[str, dict[str, Any]] = {}
    overdue_items: list[dict[str, Any]] = []

    for inv in invoices:
        rem_orig = q_money(inv.total_orig - inv.paid_orig)
        if rem_orig <= ZERO:
            continue
        rem_azn = q_money(rem_orig * inv.exchange_rate_snapshot)
        days_overdue = (today - inv.due_date).days
        bucket = _aging_bucket(days_overdue)

        totals[bucket] = q_money(totals[bucket] + rem_azn)
        totals["total"] = q_money(totals["total"] + rem_azn)

        entry = by_cp.setdefault(
            inv.counterparty_id,
            {
                "counterparty_id": inv.counterparty_id,
                "counterparty_name": inv.counterparty_name,
                "counterparty_voen": inv.counterparty_voen,
                "current": ZERO,
                "0_30": ZERO,
                "31_60": ZERO,
                "61_90": ZERO,
                "90_plus": ZERO,
                "total": ZERO,
            },
        )
        entry[bucket] = q_money(entry[bucket] + rem_azn)
        entry["total"] = q_money(entry["total"] + rem_azn)

        overdue_items.append(
            {
                "invoice_id": inv.id,
                "invoice_number": inv.invoice_number,
                "counterparty_name": inv.counterparty_name,
                "issue_date": inv.issue_date.isoformat(),
                "due_date": inv.due_date.isoformat(),
                "days_overdue": max(0, days_overdue),
                "bucket": bucket,
                "currency": inv.currency,
                "remaining_orig": money_str(rem_orig),
                "remaining_azn": money_str(rem_azn),
            }
        )

    rows = [
        {
            "counterparty_id": v["counterparty_id"],
            "counterparty_name": v["counterparty_name"],
            "counterparty_voen": v["counterparty_voen"],
            "current": money_str(v["current"]),
            "0_30": money_str(v["0_30"]),
            "31_60": money_str(v["31_60"]),
            "61_90": money_str(v["61_90"]),
            "90_plus": money_str(v["90_plus"]),
            "total": money_str(v["total"]),
        }
        for v in by_cp.values()
    ]
    return {
        "side": side,
        "as_of_date": today.isoformat(),
        "totals": {k: money_str(v) for k, v in totals.items()},
        "by_counterparty": rows,
        "invoices": overdue_items,
    }


async def _build_reconciliation(
    db: AsyncSession, counterparty_id: str, date_from: Optional[date], date_to: Optional[date]
) -> dict[str, Any]:
    tid = config.default_tenant_id
    cp = (
        await db.execute(
            select(FinanceCounterparty).where(FinanceCounterparty.id == counterparty_id, FinanceCounterparty.tenant_id == tid)
        )
    ).scalar_one_or_none()
    if not cp:
        raise HTTPException(status_code=404, detail="Kontragent tapılmadı.")

    d_from = date_from or date(date.today().year, 1, 1)
    d_to = date_to or date.today()

    invoices = (
        await db.execute(
            select(FinanceInvoice).where(
                FinanceInvoice.tenant_id == tid,
                FinanceInvoice.counterparty_id == cp.id,
                FinanceInvoice.status == "posted",
            )
        )
    ).scalars().all()
    payments = (
        await db.execute(
            select(FinancePayment).where(
                FinancePayment.tenant_id == tid,
                FinancePayment.counterparty_id == cp.id,
                FinancePayment.status == "posted",
            )
        )
    ).scalars().all()
    notes = (
        await db.execute(
            select(FinanceAdjustmentNote).where(
                FinanceAdjustmentNote.tenant_id == tid,
                FinanceAdjustmentNote.counterparty_id == cp.id,
                FinanceAdjustmentNote.status == "posted",
            )
        )
    ).scalars().all()

    # Perspective: Debit increases receivable from counterparty (or decreases payable to them), Credit does the opposite
    events: list[dict[str, Any]] = []
    for inv in invoices:
        if inv.doc_type in ("sales_invoice", "service_act"):
            debit, credit = inv.total_azn, ZERO
            label = f"Satış fakturası {inv.invoice_number} ({inv.total_orig} {inv.currency})"
        else:
            debit, credit = ZERO, inv.total_azn
            label = f"Alış fakturası {inv.invoice_number} ({inv.total_orig} {inv.currency})"
        events.append({"date": inv.issue_date, "doc_no": inv.invoice_number, "doc_type": "Faktura", "description": label, "debit_azn": debit, "credit_azn": credit})

    for pay in payments:
        if pay.direction == "inflow":
            debit, credit = ZERO, pay.amount_azn
            label = f"Ödəniş daxilolması {pay.payment_number} ({pay.amount_orig} {pay.currency})"
        else:
            debit, credit = pay.amount_azn, ZERO
            label = f"Ödəniş məxarici {pay.payment_number} ({pay.amount_orig} {pay.currency})"
        events.append({"date": pay.payment_date, "doc_no": pay.payment_number, "doc_type": "Ödəniş", "description": label, "debit_azn": debit, "credit_azn": credit})

    for n in notes:
        if (cp.counterparty_type == "customer" and n.note_type == "debit_note") or (
            cp.counterparty_type != "customer" and n.note_type == "debit_note"
        ):
            debit, credit = n.amount_azn, ZERO
        else:
            debit, credit = ZERO, n.amount_azn
        events.append(
            {
                "date": n.issue_date,
                "doc_no": n.note_number,
                "doc_type": "Credit Note" if n.note_type == "credit_note" else "Debit Note",
                "description": f"{n.reason_text} ({n.amount_orig} {n.currency})",
                "debit_azn": debit,
                "credit_azn": credit,
            }
        )

    events.sort(key=lambda e: (e["date"], e["doc_no"]))

    opening_balance = ZERO
    period_rows: list[dict[str, Any]] = []
    period_debit = ZERO
    period_credit = ZERO

    for ev in events:
        if ev["date"] < d_from:
            opening_balance = q_money(opening_balance + ev["debit_azn"] - ev["credit_azn"])
        elif ev["date"] <= d_to:
            period_debit = q_money(period_debit + ev["debit_azn"])
            period_credit = q_money(period_credit + ev["credit_azn"])
            running = q_money(opening_balance + period_debit - period_credit)
            period_rows.append(
                {
                    "date": ev["date"].isoformat(),
                    "doc_no": ev["doc_no"],
                    "doc_type": ev["doc_type"],
                    "description": ev["description"],
                    "debit_azn": money_str(ev["debit_azn"]),
                    "credit_azn": money_str(ev["credit_azn"]),
                    "running_balance_azn": money_str(running),
                }
            )

    closing_balance = q_money(opening_balance + period_debit - period_credit)
    return {
        "title": "Qarşılıqlı Hesablaşmaların Üzləşdirmə Aktı (Акт сверки)",
        "company_name": "U YOL Logistics MMC",
        "company_voen": "1405982311",
        "counterparty": {
            "id": cp.id,
            "code": cp.code,
            "name": cp.name,
            "voen": cp.voen,
            "type": cp.counterparty_type,
        },
        "date_from": d_from.isoformat(),
        "date_to": d_to.isoformat(),
        "opening_balance_azn": money_str(opening_balance),
        "total_debit_azn": money_str(period_debit),
        "total_credit_azn": money_str(period_credit),
        "closing_balance_azn": money_str(closing_balance),
        "closing_summary_azn": (
            f"Kontragentin bizə borcu: {money_str(closing_balance)} AZN"
            if closing_balance > ZERO
            else f"Bizim kontragentə borcumuz: {money_str(abs(closing_balance))} AZN"
            if closing_balance < ZERO
            else "Qalıq borc yoxdur (0.0000 AZN)"
        ),
        "rows": period_rows,
    }


@router.get("/reconciliation/{counterparty_id}/export")
async def export_reconciliation_act(
    counterparty_id: str,
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
    format: str = "xlsx",
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("arap.view")),
):
    act = await _build_reconciliation(db, counterparty_id, date_from, date_to)
    cols = [
        {"key": "date", "label": "Tarix"},
        {"key": "doc_no", "label": "Sənəd №"},
        {"key": "doc_type", "label": "Sənəd Növü"},
        {"key": "description", "label": "Əməliyyat Təsviri"},
        {"key": "debit_azn", "label": "Debet (AZN)"},
        {"key": "credit_azn", "label": "Kredit (AZN)"},
        {"key": "running_balance_azn", "label": "Qalıq (AZN)"},
    ]
    rows = list(act["rows"])
    rows.append(
        {
            "date": act["date_to"],
            "doc_no": "YEKUN",
            "doc_type": "Qalıq",
            "description": act["closing_summary_azn"],
            "debit_azn": act["total_debit_azn"],
            "credit_azn": act["total_credit_azn"],
            "running_balance_azn": act["closing_balance_azn"],
        }
    )
    await record_finance_audit(
        db,
        actor,
        action="EXPORT",
        entity_type="Üzləşdirmə Aktı",
        entity_ref=act["counterparty"]["code"],
        summary=f"{act['counterparty']['name']} üçün Üzləşdirmə Aktı ({format.upper()}) ixrac edildi",
        http_method="GET",
        path=f"/api/v1/finance/reconciliation/{counterparty_id}/export",
    )
    await db.commit()

    if format.lower() == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow([c["label"] for c in cols])
        for r in rows:
            w.writerow([r.get(c["key"], "") for c in cols])
        return StreamingResponse(
            io.BytesIO(buf.getvalue().encode("utf-8-sig")),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="uzlesdirme_{act["counterparty"]["code"]}.csv"'},
        )
    return xlsx_response(
        export_rows_to_xlsx(f"Üzləşdirmə - {act['counterparty']['code']}", cols, rows),
        f"uzlesdirme_{act['counterparty']['code']}.xlsx",
    )


@router.get("/reconciliation/{counterparty_id}")
async def preview_reconciliation_act(
    counterparty_id: str,
    date_from: Optional[date] = None,
    date_to: Optional[date] = None,
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("arap.view")),
):
    return await _build_reconciliation(db, counterparty_id, date_from, date_to)


@router.get("/adjustment-notes")
async def list_adjustment_notes(
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("arap.view")),
):
    tid = config.default_tenant_id
    rows = (
        await db.execute(
            select(FinanceAdjustmentNote)
            .where(FinanceAdjustmentNote.tenant_id == tid)
            .order_by(desc(FinanceAdjustmentNote.issue_date), desc(FinanceAdjustmentNote.created_at))
        )
    ).scalars().all()
    return {
        "total": len(rows),
        "notes": [
            {
                "id": n.id,
                "note_number": n.note_number,
                "note_type": n.note_type,
                "counterparty_id": n.counterparty_id,
                "counterparty_name": n.counterparty_name,
                "invoice_id": n.invoice_id,
                "invoice_number": n.invoice_number,
                "reason_category": n.reason_category,
                "reason_text": n.reason_text,
                "issue_date": n.issue_date.isoformat(),
                "amount_orig": money_str(n.amount_orig),
                "currency": n.currency,
                "exchange_rate_snapshot": rate_str(n.exchange_rate_snapshot),
                "amount_azn": money_str(n.amount_azn),
                "status": n.status,
                "ledger_entry_id": n.ledger_entry_id,
            }
            for n in rows
        ],
    }


@router.post("/adjustment-notes")
async def create_adjustment_note(
    body: AdjustmentNoteCreate,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("arap.manage")),
):
    tid = config.default_tenant_id
    cp = (
        await db.execute(
            select(FinanceCounterparty).where(FinanceCounterparty.id == body.counterparty_id, FinanceCounterparty.tenant_id == tid)
        )
    ).scalar_one_or_none()
    if not cp:
        raise HTTPException(status_code=404, detail="Kontragent tapılmadı.")

    amt = q_money(body.amount_orig)
    if amt <= ZERO:
        raise HTTPException(status_code=400, detail="Məbləğ müsbət olmalıdır.")

    curr = body.currency.strip().upper()
    rate = q_rate(body.exchange_rate) if body.exchange_rate else await resolve_exchange_rate(db, curr, body.issue_date, tid)
    amt_azn = convert_to_azn(amt, rate)

    inv_num = ""
    if body.invoice_id:
        inv = (await db.execute(select(FinanceInvoice).where(FinanceInvoice.id == body.invoice_id))).scalar_one_or_none()
        inv_num = inv.invoice_number if inv else ""

    prefix = "CN" if body.note_type == "credit_note" else "DN"
    note = FinanceAdjustmentNote(
        tenant_id=tid,
        note_number=f"{prefix}-{body.issue_date.strftime('%Y%m%d')}-{str(uuid4())[:5].upper()}",
        note_type=body.note_type,
        counterparty_id=cp.id,
        counterparty_name=cp.name,
        invoice_id=body.invoice_id,
        invoice_number=inv_num,
        reason_category=body.reason_category,
        reason_text=body.reason_text,
        issue_date=body.issue_date,
        amount_orig=amt,
        currency=curr,
        exchange_rate_snapshot=rate,
        amount_azn=amt_azn,
        status="draft",
        created_by=actor.name,
    )
    db.add(note)
    await db.flush()

    if body.auto_post:
        await post_adjustment_note(db, note, actor.name, cp.counterparty_type)

    await record_finance_audit(
        db,
        actor,
        action="CREATE",
        entity_type="Credit/Debit Note",
        entity_ref=note.note_number,
        summary=f"{note.note_number} yaradıldı ({cp.name}, {amt} {curr}): {note.reason_text}",
        path="/api/v1/finance/adjustment-notes",
    )
    await db.commit()
    return {"id": note.id, "note_number": note.note_number, "status": note.status, "amount_azn": money_str(note.amount_azn)}
