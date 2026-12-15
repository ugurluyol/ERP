from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounting_engine import (
    convert_to_azn,
    create_and_post_payment,
    resolve_exchange_rate,
    storno_payment,
)
from app.audit import record_finance_audit
from app.config import config
from app.database import get_db
from app.decimal_utils import ZERO, money_str, q_money, q_rate, rate_str, to_decimal
from app.models import (
    FinanceCounterparty,
    FinanceInvoice,
    FinancePayment,
    FinancePaymentAllocation,
    FinancePaymentCalendarItem,
    FinanceTreasuryAccount,
)
from app.rbac import ActorContext, require_permission
from uyol_sdk.excel import parse_spreadsheet_bytes

router = APIRouter(prefix="/api/v1/finance", tags=["Modul 5: Bank, Kassa, Ödəniş Bağlama & Ödəniş Təqvimi"])


class TreasuryAccountCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    account_type: str = Field(default="bank", pattern="^(bank|cash)$")
    bank_name: str = ""
    iban: str = ""
    currency: str = "AZN"
    opening_balance: Decimal = ZERO


class PaymentAllocationInput(BaseModel):
    invoice_id: str
    allocated_orig: Decimal


class PaymentCreate(BaseModel):
    direction: str = Field(..., pattern="^(inflow|outflow)$")
    account_id: str
    counterparty_id: str
    payment_date: date = Field(default_factory=date.today)
    amount_orig: Decimal
    currency: Optional[str] = None
    exchange_rate: Optional[Decimal] = None
    bank_reference: str = ""
    notes: str = ""
    allocations: list[PaymentAllocationInput] = Field(default_factory=list)


class PaymentStornoRequest(BaseModel):
    reason: str = Field(default="Ödəniş stornosu", min_length=3, max_length=240)


class CalendarItemCreate(BaseModel):
    planned_date: date
    direction: str = Field(..., pattern="^(inflow|outflow)$")
    category: str = Field(default="carrier", pattern="^(customer_receipt|carrier|fuel|rent|tax|salary|other)$")
    title: str = Field(..., min_length=2, max_length=220)
    counterparty_name: str = ""
    amount_orig: Decimal
    currency: str = "AZN"


class CalendarStatusPatch(BaseModel):
    status: str = Field(..., pattern="^(planned|paid|overdue)$")


@router.get("/treasury/accounts")
async def list_treasury_accounts(
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("treasury.view")),
):
    tid = config.default_tenant_id
    accounts = (
        await db.execute(
            select(FinanceTreasuryAccount)
            .where(FinanceTreasuryAccount.tenant_id == tid)
            .order_by(FinanceTreasuryAccount.account_type.asc(), FinanceTreasuryAccount.name.asc())
        )
    ).scalars().all()

    today = date.today()
    items = []
    total_azn = ZERO
    for acc in accounts:
        rate = await resolve_exchange_rate(db, acc.currency, today, tid)
        bal_azn = convert_to_azn(acc.current_balance, rate)
        total_azn = q_money(total_azn + bal_azn)
        items.append(
            {
                "id": acc.id,
                "name": acc.name,
                "account_type": acc.account_type,
                "bank_name": acc.bank_name,
                "iban": acc.iban,
                "currency": acc.currency,
                "opening_balance": money_str(acc.opening_balance),
                "current_balance": money_str(acc.current_balance),
                "current_balance_azn": money_str(bal_azn),
                "rate_to_azn": rate_str(rate),
                "is_active": acc.is_active,
            }
        )
    return {"total_balance_azn": money_str(total_azn), "accounts": items}


@router.post("/treasury/accounts")
async def create_treasury_account(
    body: TreasuryAccountCreate,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("treasury.manage")),
):
    tid = config.default_tenant_id
    opening = q_money(body.opening_balance)
    acc = FinanceTreasuryAccount(
        tenant_id=tid,
        name=body.name.strip(),
        account_type=body.account_type,
        bank_name=body.bank_name.strip(),
        iban=body.iban.strip(),
        currency=body.currency.strip().upper(),
        opening_balance=opening,
        current_balance=opening,
    )
    db.add(acc)
    await record_finance_audit(
        db,
        actor,
        action="CREATE",
        entity_type="Bank/Kassa Hesabı",
        entity_ref=acc.name,
        summary=f"Yeni {'bank' if acc.account_type == 'bank' else 'kassa'} hesabı açıldı: {acc.name} ({acc.currency})",
        path="/api/v1/finance/treasury/accounts",
    )
    await db.commit()
    await db.refresh(acc)
    return {"id": acc.id, "name": acc.name, "currency": acc.currency, "current_balance": money_str(acc.current_balance)}


@router.get("/payments")
async def list_payments(
    direction: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("treasury.view")),
):
    tid = config.default_tenant_id
    stmt = select(FinancePayment).where(FinancePayment.tenant_id == tid)
    if direction:
        stmt = stmt.where(FinancePayment.direction == direction)
    payments = (await db.execute(stmt.order_by(desc(FinancePayment.payment_date), desc(FinancePayment.created_at)))).scalars().all()
    allocs = (await db.execute(select(FinancePaymentAllocation).where(FinancePaymentAllocation.tenant_id == tid))).scalars().all()

    by_pay: dict[str, list[dict[str, Any]]] = {}
    for a in allocs:
        by_pay.setdefault(a.payment_id, []).append(
            {
                "id": a.id,
                "invoice_id": a.invoice_id,
                "invoice_number": a.invoice_number,
                "allocated_orig": money_str(a.allocated_orig),
                "allocated_azn_at_payment": money_str(a.allocated_azn_at_payment),
                "allocated_azn_at_invoice": money_str(a.allocated_azn_at_invoice),
                "realized_fx_diff_azn": money_str(a.realized_fx_diff_azn),
            }
        )

    return {
        "total": len(payments),
        "payments": [
            {
                "id": p.id,
                "payment_number": p.payment_number,
                "direction": p.direction,
                "account_id": p.account_id,
                "account_name": p.account_name,
                "counterparty_id": p.counterparty_id,
                "counterparty_name": p.counterparty_name,
                "payment_date": p.payment_date.isoformat(),
                "amount_orig": money_str(p.amount_orig),
                "currency": p.currency,
                "exchange_rate_snapshot": rate_str(p.exchange_rate_snapshot),
                "amount_azn": money_str(p.amount_azn),
                "realized_fx_diff_azn": money_str(p.realized_fx_diff_azn),
                "status": p.status,
                "bank_reference": p.bank_reference,
                "notes": p.notes,
                "ledger_entry_id": p.ledger_entry_id,
                "storno_entry_id": p.storno_entry_id,
                "external_1c_id": p.external_1c_id,
                "sync_status": p.sync_status,
                "allocations": by_pay.get(p.id, []),
            }
            for p in payments
        ],
    }


@router.post("/payments")
async def create_payment_endpoint(
    body: PaymentCreate,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("treasury.manage")),
):
    tid = config.default_tenant_id
    account = (
        await db.execute(
            select(FinanceTreasuryAccount).where(FinanceTreasuryAccount.id == body.account_id, FinanceTreasuryAccount.tenant_id == tid)
        )
    ).scalar_one_or_none()
    if not account:
        raise HTTPException(status_code=404, detail="Bank/Kassa hesabı tapılmadı.")

    cp = (
        await db.execute(
            select(FinanceCounterparty).where(FinanceCounterparty.id == body.counterparty_id, FinanceCounterparty.tenant_id == tid)
        )
    ).scalar_one_or_none()
    if not cp:
        raise HTTPException(status_code=404, detail="Kontragent tapılmadı.")

    curr = (body.currency or account.currency).strip().upper()
    if curr != account.currency.upper():
        raise HTTPException(
            status_code=400,
            detail=f"Ödəniş valyutası ({curr}) seçilmiş hesabın valyutası ({account.currency}) ilə eyni olmalıdır.",
        )

    rate = q_rate(body.exchange_rate) if body.exchange_rate else await resolve_exchange_rate(db, curr, body.payment_date, tid)
    payment, allocs, entry = await create_and_post_payment(
        db,
        tenant_id=tid,
        direction=body.direction,
        account=account,
        counterparty_id=cp.id,
        counterparty_name=cp.name,
        payment_date=body.payment_date,
        amount_orig=body.amount_orig,
        currency=curr,
        exchange_rate=rate,
        allocations=[a.model_dump() for a in body.allocations],
        bank_reference=body.bank_reference,
        notes=body.notes,
        actor_name=actor.name,
    )
    await record_finance_audit(
        db,
        actor,
        action="PAYMENT_POST",
        entity_type="Ödəniş",
        entity_ref=payment.payment_number,
        summary=(
            f"{'Daxilolma' if body.direction == 'inflow' else 'Məxaric'} qeydə alındı: "
            f"{payment.payment_number} ({payment.amount_orig} {curr}, {len(allocs)} faktura bağlandı, FX fərqi: {payment.realized_fx_diff_azn} AZN)"
        ),
        path="/api/v1/finance/payments",
    )
    await db.commit()
    return {
        "id": payment.id,
        "payment_number": payment.payment_number,
        "amount_orig": money_str(payment.amount_orig),
        "currency": payment.currency,
        "amount_azn": money_str(payment.amount_azn),
        "realized_fx_diff_azn": money_str(payment.realized_fx_diff_azn),
        "ledger_entry_number": entry.entry_number,
        "allocations_count": len(allocs),
        "account_new_balance": money_str(account.current_balance),
    }


@router.post("/payments/{payment_id}/storno")
async def storno_payment_endpoint(
    payment_id: str,
    body: PaymentStornoRequest,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("treasury.manage")),
):
    tid = config.default_tenant_id
    payment = (
        await db.execute(select(FinancePayment).where(FinancePayment.id == payment_id, FinancePayment.tenant_id == tid))
    ).scalar_one_or_none()
    if not payment:
        raise HTTPException(status_code=404, detail="Ödəniş tapılmadı.")
    storno_entry = await storno_payment(db, payment, actor.name, body.reason)
    await record_finance_audit(
        db,
        actor,
        action="STORNO",
        entity_type="Ödəniş",
        entity_ref=payment.payment_number,
        summary=f"Ödəniş storno edildi: {payment.payment_number} ({storno_entry.entry_number})",
        path=f"/api/v1/finance/payments/{payment_id}/storno",
    )
    await db.commit()
    return {"id": payment.id, "status": payment.status, "storno_entry_number": storno_entry.entry_number}


@router.delete("/payments/{payment_id}")
async def forbid_payment_deletion(
    payment_id: str,
    _actor: ActorContext = Depends(require_permission("treasury.manage")),
):
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail={
            "code": "POSTED_DOCUMENT_IMMUTABLE",
            "message": "Təsdiqlənmiş ödəniş silinə bilməz! Ləğv etmək üçün Storno əməliyyatından istifadə edin.",
        },
    )


@router.post("/bank-statements/import")
async def import_bank_statement(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("treasury.manage")),
):
    """
    Imports CSV/Excel bank statement rows and automatically suggests matches against Counterparties (VÖEN / name)
    and open Invoices (invoice number / exact amount).
    """
    raw = await file.read()
    stmt_cols = [
        {"key": "date", "label": "Tarix"},
        {"key": "direction", "label": "İstiqamət"},
        {"key": "amount", "label": "Məbləğ"},
        {"key": "currency", "label": "Valyuta"},
        {"key": "voen", "label": "VÖEN"},
        {"key": "counterparty", "label": "Kontragent"},
        {"key": "reference", "label": "Sənəd"},
        {"key": "description", "label": "Təsvir"},
    ]
    rows, _errs = parse_spreadsheet_bytes(raw, file.filename or "statement.csv", stmt_cols)
    tid = config.default_tenant_id

    cps = (await db.execute(select(FinanceCounterparty).where(FinanceCounterparty.tenant_id == tid))).scalars().all()
    open_invs = (
        await db.execute(
            select(FinanceInvoice).where(
                FinanceInvoice.tenant_id == tid,
                FinanceInvoice.status == "posted",
                FinanceInvoice.payment_status != "paid",
            )
        )
    ).scalars().all()

    matched_rows = []
    for idx, row in enumerate(rows, start=1):
        merged = {**(row.get("custom_fields") or {}), **{k: v for k, v in row.items() if k != "custom_fields"}}
        norm = {str(k).strip().lower(): str(v).strip() for k, v in merged.items() if k is not None and v is not None}
        desc_text = norm.get("description") or norm.get("təsvir") or norm.get("tesvir") or norm.get("purpose") or ""
        voen_val = norm.get("voen") or norm.get("vöen") or ""
        cp_text = norm.get("counterparty") or norm.get("kontragent") or ""
        amt_raw = norm.get("amount") or norm.get("məbləğ") or norm.get("mebleg") or "0"
        curr = (norm.get("currency") or norm.get("valyuta") or "AZN").upper()
        direction = "outflow" if str(amt_raw).startswith("-") or norm.get("direction", "").lower() in ("outflow", "məxaric") else "inflow"
        amt = abs(q_money(to_decimal(amt_raw, ZERO)))

        matched_cp = None
        for c in cps:
            if (voen_val and c.voen and voen_val == c.voen) or (
                cp_text and cp_text.lower() in c.name.lower()
            ) or (c.voen and c.voen in desc_text):
                matched_cp = c
                break

        suggested_inv = None
        for inv in open_invs:
            rem = q_money(inv.total_orig - inv.paid_orig)
            if inv.invoice_number.lower() in desc_text.lower():
                suggested_inv = inv
                break
            if matched_cp and inv.counterparty_id == matched_cp.id and inv.currency == curr and rem == amt:
                suggested_inv = inv
                break

        matched_rows.append(
            {
                "row_no": idx,
                "date": norm.get("date") or norm.get("tarix") or date.today().isoformat(),
                "direction": direction,
                "amount": money_str(amt),
                "currency": curr,
                "reference": norm.get("reference") or norm.get("sənəd") or f"STMT-{idx}",
                "description": desc_text,
                "matched_counterparty_id": matched_cp.id if matched_cp else None,
                "matched_counterparty_name": matched_cp.name if matched_cp else None,
                "suggested_invoice_id": suggested_inv.id if suggested_inv else None,
                "suggested_invoice_number": suggested_inv.invoice_number if suggested_inv else None,
                "match_confidence": "high" if suggested_inv else "medium" if matched_cp else "unmatched",
            }
        )

    await record_finance_audit(
        db,
        actor,
        action="IMPORT",
        entity_type="Bank Çıxarışı",
        entity_ref=file.filename or "statement",
        summary=f"Bank çıxarışı yükləndi: {len(matched_rows)} sətir emal edildi",
        path="/api/v1/finance/bank-statements/import",
    )
    await db.commit()
    return {"filename": file.filename, "total_rows": len(matched_rows), "rows": matched_rows}


@router.get("/payment-calendar")
async def get_payment_calendar(
    days_ahead: int = 30,
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("treasury.view")),
):
    """
    Builds a rolling Payment Calendar combining:
    1) Explicit planned items (fuel, rent, tax, salary, carrier)
    2) Upcoming open AR/AP invoices due within days_ahead
    Detects Cash Gap (kassa kəsiri) whenever projected cumulative balance drops below 0 AZN!
    """
    tid = config.default_tenant_id
    today = date.today()
    horizon = today + timedelta(days=days_ahead)

    accounts = (await db.execute(select(FinanceTreasuryAccount).where(FinanceTreasuryAccount.tenant_id == tid))).scalars().all()
    starting_cash_azn = ZERO
    for acc in accounts:
        rate = await resolve_exchange_rate(db, acc.currency, today, tid)
        starting_cash_azn = q_money(starting_cash_azn + convert_to_azn(acc.current_balance, rate))

    manual_items = (
        await db.execute(
            select(FinancePaymentCalendarItem)
            .where(FinancePaymentCalendarItem.tenant_id == tid)
            .order_by(FinancePaymentCalendarItem.planned_date.asc())
        )
    ).scalars().all()

    open_invs = (
        await db.execute(
            select(FinanceInvoice).where(
                FinanceInvoice.tenant_id == tid,
                FinanceInvoice.status == "posted",
                FinanceInvoice.payment_status != "paid",
                FinanceInvoice.due_date <= horizon,
            )
        )
    ).scalars().all()

    timeline: list[dict[str, Any]] = []
    for m in manual_items:
        if m.status == "paid":
            continue
        timeline.append(
            {
                "id": m.id,
                "source": "manual",
                "planned_date": m.planned_date.isoformat(),
                "direction": m.direction,
                "category": m.category,
                "title": m.title,
                "counterparty_name": m.counterparty_name,
                "amount_orig": money_str(m.amount_orig),
                "currency": m.currency,
                "amount_azn": money_str(m.amount_azn),
                "status": "overdue" if m.planned_date < today else m.status,
            }
        )

    for inv in open_invs:
        rem_orig = q_money(inv.total_orig - inv.paid_orig)
        if rem_orig <= ZERO:
            continue
        rem_azn = q_money(rem_orig * inv.exchange_rate_snapshot)
        is_inflow = inv.doc_type in ("sales_invoice", "service_act")
        timeline.append(
            {
                "id": f"inv-{inv.id}",
                "source": "invoice",
                "planned_date": inv.due_date.isoformat(),
                "direction": "inflow" if is_inflow else "outflow",
                "category": "customer_receipt" if is_inflow else "carrier",
                "title": f"{inv.invoice_number} ({inv.counterparty_name})",
                "counterparty_name": inv.counterparty_name,
                "amount_orig": money_str(rem_orig),
                "currency": inv.currency,
                "amount_azn": money_str(rem_azn),
                "status": "overdue" if inv.due_date < today else "planned",
            }
        )

    timeline.sort(key=lambda x: (x["planned_date"], 0 if x["direction"] == "inflow" else 1))

    running = starting_cash_azn
    cash_gaps: list[dict[str, Any]] = []
    min_projected_azn = starting_cash_azn

    for item in timeline:
        amt_azn = Decimal(item["amount_azn"])
        # Conservative Treasury Rule: overdue unpaid customer invoices (already late)
        # are shown in the calendar for follow-up, but NOT optimistically added to cash before collection.
        if item["direction"] == "inflow":
            if item["status"] != "overdue":
                running = q_money(running + amt_azn)
        else:
            running = q_money(running - amt_azn)
        item["projected_balance_azn"] = money_str(running)
        item["is_cash_gap"] = running < ZERO
        if running < min_projected_azn:
            min_projected_azn = running
        if running < ZERO:
            cash_gaps.append(
                {
                    "date": item["planned_date"],
                    "title": item["title"],
                    "deficit_azn": money_str(abs(running)),
                }
            )

    return {
        "as_of_date": today.isoformat(),
        "starting_cash_azn": money_str(starting_cash_azn),
        "ending_projected_azn": money_str(running),
        "min_projected_azn": money_str(min_projected_azn),
        "has_cash_gap": len(cash_gaps) > 0,
        "cash_gaps": cash_gaps,
        "items": timeline,
    }


@router.post("/payment-calendar")
async def add_payment_calendar_item(
    body: CalendarItemCreate,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("treasury.manage")),
):
    tid = config.default_tenant_id
    curr = body.currency.strip().upper()
    rate = await resolve_exchange_rate(db, curr, body.planned_date, tid)
    amt = q_money(body.amount_orig)
    item = FinancePaymentCalendarItem(
        tenant_id=tid,
        planned_date=body.planned_date,
        direction=body.direction,
        category=body.category,
        title=body.title.strip(),
        counterparty_name=body.counterparty_name.strip(),
        amount_orig=amt,
        currency=curr,
        amount_azn=convert_to_azn(amt, rate),
        status="planned",
    )
    db.add(item)
    await record_finance_audit(
        db,
        actor,
        action="CREATE",
        entity_type="Ödəniş Təqvimi",
        entity_ref=item.planned_date.isoformat(),
        summary=f"Ödəniş təqviminə əlavə edildi: {item.title} ({amt} {curr})",
        path="/api/v1/finance/payment-calendar",
    )
    await db.commit()
    return {"id": item.id, "amount_azn": money_str(item.amount_azn)}


@router.patch("/payment-calendar/{item_id}")
async def patch_payment_calendar_item(
    item_id: str,
    body: CalendarStatusPatch,
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("treasury.manage")),
):
    item = (await db.execute(select(FinancePaymentCalendarItem).where(FinancePaymentCalendarItem.id == item_id))).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Təqvim maddəsi tapılmadı.")
    item.status = body.status
    await db.commit()
    return {"id": item.id, "status": item.status}
