from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from typing import Any, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounting_engine import (
    VALID_EQAIME_TRANSITIONS,
    calculate_vat,
    convert_to_azn,
    get_finance_settings,
    post_invoice,
    resolve_exchange_rate,
    storno_invoice,
)
from app.audit import record_finance_audit
from app.config import config
from app.database import get_db
from app.decimal_utils import ZERO, money_str, q_money, q_rate, rate_str
from app.models import FinanceCounterparty, FinanceInvoice, FinanceInvoiceLine, FinanceTripCard
from app.rbac import ActorContext, require_permission
from uyol_sdk.company_context import get_requested_company_id
from uyol_sdk.excel import export_rows_to_xlsx, xlsx_response

router = APIRouter(prefix="/api/v1/finance/invoices", tags=["Modul 3: Fakturalama, Aktlar, ƏDV & e-Qaimə"])


class InvoiceLineInput(BaseModel):
    description: str = Field(..., min_length=2, max_length=260)
    quantity: Decimal = Decimal("1.0000")
    unit_price: Decimal
    vat_mode: Optional[str] = None


class InvoiceCreate(BaseModel):
    company_id: str = ""
    doc_prefix: str = ""
    type_prefix: str = ""
    separator: str = "-"
    include_year: bool = True
    is_intercompany: bool = False
    counter_company_id: str = ""
    doc_type: str = Field(default="sales_invoice", pattern="^(sales_invoice|vendor_bill|service_act)$")
    counterparty_id: str
    trip_card_id: str = ""
    issue_date: date = Field(default_factory=date.today)
    due_date: Optional[date] = None
    currency: str = "AZN"
    exchange_rate: Optional[Decimal] = None
    vat_mode: str = Field(default="vat_0", pattern="^(vat_0|vat_18|vat_exempt)$")
    eqaime_series: str = "EQF"
    eqaime_number: str = ""
    notes: str = ""
    auto_post: bool = False
    lines: list[InvoiceLineInput] = Field(..., min_length=1)


class EqaimeUpdate(BaseModel):
    eqaime_status: str = Field(..., pattern="^(draft|approved|sent_to_eqaime|signed|cancelled)$")
    eqaime_series: Optional[str] = None
    eqaime_number: Optional[str] = None


class StornoRequest(BaseModel):
    reason: str = Field(default="Mühasibat düzəlişi / Storno", min_length=3, max_length=240)


def _serialize_invoice(inv: FinanceInvoice, lines: list[FinanceInvoiceLine]) -> dict[str, Any]:
    today = date.today()
    rem_orig = q_money(inv.total_orig - inv.paid_orig)
    is_overdue = inv.status == "posted" and rem_orig > ZERO and inv.due_date < today
    return {
        "id": inv.id,
        "company_id": getattr(inv, "company_id", "") or "",
        "is_intercompany": bool(getattr(inv, "is_intercompany", False)),
        "counter_company_id": getattr(inv, "counter_company_id", "") or "",
        "invoice_number": inv.invoice_number,
        "doc_type": inv.doc_type,
        "counterparty_id": inv.counterparty_id,
        "counterparty_name": inv.counterparty_name,
        "counterparty_voen": inv.counterparty_voen,
        "trip_card_id": inv.trip_card_id,
        "shipment_code": inv.shipment_code,
        "issue_date": inv.issue_date.isoformat(),
        "due_date": inv.due_date.isoformat(),
        "is_overdue": is_overdue,
        "days_overdue": max(0, (today - inv.due_date).days) if is_overdue else 0,
        "currency": inv.currency,
        "exchange_rate_snapshot": rate_str(inv.exchange_rate_snapshot),
        "vat_mode": inv.vat_mode,
        "subtotal_orig": money_str(inv.subtotal_orig),
        "vat_amount_orig": money_str(inv.vat_amount_orig),
        "total_orig": money_str(inv.total_orig),
        "subtotal_azn": money_str(inv.subtotal_azn),
        "vat_amount_azn": money_str(inv.vat_amount_azn),
        "total_azn": money_str(inv.total_azn),
        "paid_orig": money_str(inv.paid_orig),
        "remaining_orig": money_str(rem_orig),
        "status": inv.status,
        "payment_status": inv.payment_status,
        "eqaime_series": inv.eqaime_series,
        "eqaime_number": inv.eqaime_number,
        "eqaime_status": inv.eqaime_status,
        "pod_verified": inv.pod_verified,
        "pod_warning": inv.pod_warning,
        "ledger_entry_id": inv.ledger_entry_id,
        "storno_entry_id": inv.storno_entry_id,
        "notes": inv.notes,
        "created_by": inv.created_by,
        "external_1c_id": inv.external_1c_id,
        "sync_status": inv.sync_status,
        "lines": [
            {
                "id": ln.id,
                "description": ln.description,
                "quantity": money_str(ln.quantity),
                "unit_price": money_str(ln.unit_price),
                "vat_mode": ln.vat_mode,
                "line_subtotal": money_str(ln.line_subtotal),
                "line_vat": money_str(ln.line_vat),
                "line_total": money_str(ln.line_total),
            }
            for ln in lines
        ],
    }


@router.get("/export")
async def export_invoices(
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("invoices.view")),
):
    tid = config.default_tenant_id
    invs = (
        await db.execute(
            select(FinanceInvoice)
            .where(FinanceInvoice.tenant_id == tid)
            .order_by(desc(FinanceInvoice.issue_date))
        )
    ).scalars().all()
    cols = [
        {"key": "invoice_number", "label": "Faktura №"},
        {"key": "doc_type", "label": "Növ"},
        {"key": "counterparty_name", "label": "Kontragent"},
        {"key": "counterparty_voen", "label": "VÖEN"},
        {"key": "issue_date", "label": "Tarix"},
        {"key": "due_date", "label": "Son ödəniş"},
        {"key": "vat_mode", "label": "ƏDV"},
        {"key": "total_orig", "label": "Məbləğ"},
        {"key": "currency", "label": "Valyuta"},
        {"key": "total_azn", "label": "Məbləğ (AZN)"},
        {"key": "eqaime_status", "label": "e-Qaimə"},
        {"key": "payment_status", "label": "Ödəniş"},
    ]
    rows = [
        {
            "invoice_number": i.invoice_number,
            "doc_type": i.doc_type,
            "counterparty_name": i.counterparty_name,
            "counterparty_voen": i.counterparty_voen,
            "issue_date": i.issue_date.isoformat(),
            "due_date": i.due_date.isoformat(),
            "vat_mode": i.vat_mode,
            "total_orig": money_str(i.total_orig),
            "currency": i.currency,
            "total_azn": money_str(i.total_azn),
            "eqaime_status": i.eqaime_status,
            "payment_status": i.payment_status,
        }
        for i in invs
    ]
    await record_finance_audit(
        db, actor, action="EXPORT", entity_type="Fakturalar", summary="Fakturalar reyestri Excel-ə ixrac edildi", http_method="GET", path="/api/v1/finance/invoices/export"
    )
    await db.commit()
    return xlsx_response(export_rows_to_xlsx("Fakturalar və e-Qaimə", cols, rows), "uyol_maliyye_fakturalar.xlsx")


@router.get("")
async def list_invoices(
    request: Request,
    doc_type: Optional[str] = None,
    status_filter: Optional[str] = None,
    eqaime_status: Optional[str] = None,
    vat_mode: Optional[str] = None,
    overdue_only: bool = False,
    unpaid_only: bool = False,
    db: AsyncSession = Depends(get_db),
    _actor: ActorContext = Depends(require_permission("invoices.view")),
):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    stmt = select(FinanceInvoice).where(FinanceInvoice.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(FinanceInvoice.company_id == req_cid)
    if doc_type:
        stmt = stmt.where(FinanceInvoice.doc_type == doc_type)
    if status_filter:
        stmt = stmt.where(FinanceInvoice.status == status_filter)
    if eqaime_status:
        stmt = stmt.where(FinanceInvoice.eqaime_status == eqaime_status)
    if vat_mode:
        stmt = stmt.where(FinanceInvoice.vat_mode == vat_mode)
    invs = (await db.execute(stmt.order_by(desc(FinanceInvoice.issue_date), desc(FinanceInvoice.created_at)))).scalars().all()
    all_lines = (await db.execute(select(FinanceInvoiceLine))).scalars().all()
    lines_by_inv: dict[str, list[FinanceInvoiceLine]] = {}
    for ln in all_lines:
        lines_by_inv.setdefault(ln.invoice_id, []).append(ln)

    serialized = [_serialize_invoice(i, lines_by_inv.get(i.id, [])) for i in invs]
    if overdue_only:
        serialized = [s for s in serialized if s["is_overdue"]]
    if unpaid_only:
        serialized = [s for s in serialized if s["status"] == "posted" and Decimal(s["remaining_orig"]) > ZERO]
    return {"total": len(serialized), "invoices": serialized}


@router.post("")
async def create_invoice(
    body: InvoiceCreate,
    request: Request,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("invoices.manage")),
):
    tid = config.default_tenant_id
    cp = (
        await db.execute(
            select(FinanceCounterparty).where(FinanceCounterparty.id == body.counterparty_id, FinanceCounterparty.tenant_id == tid)
        )
    ).scalar_one_or_none()
    if not cp:
        raise HTTPException(status_code=404, detail="Kontragent tapılmadı.")

    settings = await get_finance_settings(db, tid)
    trip_code = ""
    pod_verified = True
    pod_warning = ""
    if body.trip_card_id:
        trip = (await db.execute(select(FinanceTripCard).where(FinanceTripCard.id == body.trip_card_id))).scalar_one_or_none()
        if trip:
            trip_code = trip.shipment_code
            if body.doc_type in ("sales_invoice", "service_act") and not trip.pod_uploaded:
                pod_verified = False
                pod_warning = f"Diqqət: {trip.shipment_code} reysi üçün POD təsdiqi yüklənməyib."
                if settings.pod_invoice_policy == "block":
                    raise HTTPException(
                        status_code=400,
                        detail={
                            "code": "POD_REQUIRED",
                            "message": f"POD siyasəti 'block' rejimindədir: {trip.shipment_code} üçün POD yüklənmədən satış fakturası yaradıla bilməz.",
                        },
                    )

    curr = body.currency.strip().upper()
    rate = q_rate(body.exchange_rate) if body.exchange_rate else await resolve_exchange_rate(db, curr, body.issue_date, tid)
    due = body.due_date or (body.issue_date + timedelta(days=cp.payment_term_days or 15))

    subtotal_orig = ZERO
    vat_orig = ZERO
    total_orig = ZERO
    line_objs: list[FinanceInvoiceLine] = []

    for ln in body.lines:
        qty = q_money(ln.quantity)
        price = q_money(ln.unit_price)
        if qty <= ZERO or price < ZERO:
            raise HTTPException(status_code=400, detail="Faktura sətir miqdarı müsbət olmalıdır.")
        line_raw = q_money(qty * price)
        l_mode = ln.vat_mode or body.vat_mode
        l_sub, l_vat, l_tot = calculate_vat(line_raw, l_mode)
        subtotal_orig = q_money(subtotal_orig + l_sub)
        vat_orig = q_money(vat_orig + l_vat)
        total_orig = q_money(total_orig + l_tot)
        line_objs.append(
            FinanceInvoiceLine(
                description=ln.description,
                quantity=qty,
                unit_price=price,
                vat_mode=l_mode,
                line_subtotal=l_sub,
                line_vat=l_vat,
                line_total=l_tot,
            )
        )

    resolved_cid = (body.company_id or get_requested_company_id(request) or "").strip()[:64]
    sep = body.separator if body.separator in ("-", "/", ".") else "-"
    base_prefix = (
        body.type_prefix.strip().upper()[:16]
        if body.type_prefix.strip()
        else ("INV" if body.doc_type == "sales_invoice" else "ACT" if body.doc_type == "service_act" else "BILL")
    )
    parts: list[str] = []
    if body.doc_prefix.strip():
        parts.append(body.doc_prefix.strip().upper()[:16])
    parts.append(base_prefix)
    if body.include_year:
        parts.append(body.issue_date.strftime("%Y%m"))
    parts.append(str(uuid4())[:5].upper())
    inv_no = sep.join(parts)
    inv = FinanceInvoice(
        tenant_id=tid,
        company_id=resolved_cid,
        is_intercompany=body.is_intercompany,
        counter_company_id=body.counter_company_id.strip()[:64],
        invoice_number=inv_no,
        doc_type=body.doc_type,
        counterparty_id=cp.id,
        counterparty_name=cp.name,
        counterparty_voen=cp.voen,
        trip_card_id=body.trip_card_id,
        shipment_code=trip_code,
        issue_date=body.issue_date,
        due_date=due,
        currency=curr,
        exchange_rate_snapshot=rate,
        vat_mode=body.vat_mode,
        subtotal_orig=subtotal_orig,
        vat_amount_orig=vat_orig,
        total_orig=total_orig,
        subtotal_azn=convert_to_azn(subtotal_orig, rate),
        vat_amount_azn=convert_to_azn(vat_orig, rate),
        total_azn=convert_to_azn(total_orig, rate),
        status="draft",
        payment_status="unpaid",
        eqaime_series=body.eqaime_series or "EQF",
        eqaime_number=body.eqaime_number or f"{body.issue_date.strftime('%y%m')}{str(uuid4().int)[:6]}",
        eqaime_status="draft",
        pod_verified=pod_verified,
        pod_warning=pod_warning,
        notes=body.notes,
        created_by=actor.name,
        sync_status="pending",
    )
    db.add(inv)
    await db.flush()
    for lo in line_objs:
        lo.invoice_id = inv.id
        db.add(lo)
    await db.flush()

    if body.auto_post:
        await post_invoice(db, inv, actor.name)

    await record_finance_audit(
        db,
        actor,
        action="CREATE",
        entity_type="Faktura",
        entity_ref=inv.invoice_number,
        summary=f"Faktura yaradıldı: {inv.invoice_number} ({cp.name}, {total_orig} {curr}, {body.vat_mode})",
        path="/api/v1/finance/invoices",
    )
    await db.commit()
    return _serialize_invoice(inv, line_objs)


@router.post("/{invoice_id}/post")
async def post_invoice_endpoint(
    invoice_id: str,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("invoices.manage")),
):
    tid = config.default_tenant_id
    inv = (
        await db.execute(select(FinanceInvoice).where(FinanceInvoice.id == invoice_id, FinanceInvoice.tenant_id == tid))
    ).scalar_one_or_none()
    if not inv:
        raise HTTPException(status_code=404, detail="Faktura tapılmadı.")
    entry = await post_invoice(db, inv, actor.name)
    await record_finance_audit(
        db,
        actor,
        action="POST",
        entity_type="Faktura",
        entity_ref=inv.invoice_number,
        summary=f"Faktura təsdiqləndi və mühasibat jurnalına işləndi ({entry.entry_number})",
        path=f"/api/v1/finance/invoices/{invoice_id}/post",
    )
    await db.commit()
    lines = (await db.execute(select(FinanceInvoiceLine).where(FinanceInvoiceLine.invoice_id == inv.id))).scalars().all()
    return _serialize_invoice(inv, lines)


@router.patch("/{invoice_id}/eqaime")
async def update_eqaime_status(
    invoice_id: str,
    body: EqaimeUpdate,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("invoices.manage")),
):
    tid = config.default_tenant_id
    inv = (
        await db.execute(select(FinanceInvoice).where(FinanceInvoice.id == invoice_id, FinanceInvoice.tenant_id == tid))
    ).scalar_one_or_none()
    if not inv:
        raise HTTPException(status_code=404, detail="Faktura tapılmadı.")

    if body.eqaime_status != inv.eqaime_status:
        allowed = VALID_EQAIME_TRANSITIONS.get(inv.eqaime_status, set())
        if body.eqaime_status not in allowed:
            raise HTTPException(
                status_code=400,
                detail=f"Yanlış e-Qaimə keçidi: '{inv.eqaime_status}' → '{body.eqaime_status}'. İcazə verilənlər: {', '.join(sorted(allowed))}",
            )
    if body.eqaime_status in ("sent_to_eqaime", "signed") and inv.status != "posted":
        raise HTTPException(status_code=400, detail="e-Qaimə göndərmək üçün faktura əvvəlcə təsdiqlənməlidir (posted).")

    old_st = inv.eqaime_status
    inv.eqaime_status = body.eqaime_status
    if body.eqaime_series is not None:
        inv.eqaime_series = body.eqaime_series
    if body.eqaime_number is not None:
        inv.eqaime_number = body.eqaime_number
    inv.sync_status = "pending"

    await record_finance_audit(
        db,
        actor,
        action="EQAIME_STATUS",
        entity_type="e-Qaimə",
        entity_ref=inv.invoice_number,
        summary=f"{inv.invoice_number} e-Qaimə statusu dəyişdi: {old_st} → {inv.eqaime_status}",
        http_method="PATCH",
        path=f"/api/v1/finance/invoices/{invoice_id}/eqaime",
    )
    await db.commit()
    lines = (await db.execute(select(FinanceInvoiceLine).where(FinanceInvoiceLine.invoice_id == inv.id))).scalars().all()
    return _serialize_invoice(inv, lines)


@router.post("/{invoice_id}/storno")
async def storno_invoice_endpoint(
    invoice_id: str,
    body: StornoRequest,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("invoices.manage")),
):
    tid = config.default_tenant_id
    inv = (
        await db.execute(select(FinanceInvoice).where(FinanceInvoice.id == invoice_id, FinanceInvoice.tenant_id == tid))
    ).scalar_one_or_none()
    if not inv:
        raise HTTPException(status_code=404, detail="Faktura tapılmadı.")
    storno_entry = await storno_invoice(db, inv, actor.name, body.reason)
    await record_finance_audit(
        db,
        actor,
        action="STORNO",
        entity_type="Faktura",
        entity_ref=inv.invoice_number,
        summary=f"{inv.invoice_number} storno edildi ({storno_entry.entry_number}): {body.reason}",
        path=f"/api/v1/finance/invoices/{invoice_id}/storno",
    )
    await db.commit()
    lines = (await db.execute(select(FinanceInvoiceLine).where(FinanceInvoiceLine.invoice_id == inv.id))).scalars().all()
    return _serialize_invoice(inv, lines)


@router.delete("/{invoice_id}")
async def delete_invoice_endpoint(
    invoice_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
    actor: ActorContext = Depends(require_permission("invoices.manage")),
):
    """Immutable Ledger Rule: Posted/Cancelled invoices CANNOT be deleted (403); only drafts can be removed."""
    tid = config.default_tenant_id
    inv = (
        await db.execute(select(FinanceInvoice).where(FinanceInvoice.id == invoice_id, FinanceInvoice.tenant_id == tid))
    ).scalar_one_or_none()
    if not inv:
        raise HTTPException(status_code=404, detail="Faktura tapılmadı.")
    if inv.status != "draft":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "POSTED_DOCUMENT_IMMUTABLE",
                "message": "Təsdiqlənmiş (posted) və ya storno edilmiş maliyyə sənədi silinə bilməz! Yalnız Storno və ya Credit/Debit Note istifadə edin.",
            },
        )
    ref = inv.invoice_number
    inv_lines = (await db.execute(select(FinanceInvoiceLine).where(FinanceInvoiceLine.invoice_id == inv.id))).scalars().all()
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="03-finance",
        entity_type="finance_invoice",
        entity_label="Faktura (Qaralama)",
        entity_id=inv.id,
        title=f"{ref} — {inv.counterparty_name or 'Kontragent'}",
        subtitle=f"Məbləğ: {inv.total_amount} {inv.currency} · {len(inv_lines)} sətir",
        obj=inv,
        children={"lines": inv_lines},
        request=request,
        actor_name=actor.actor_name,
        actor_role=actor.role,
    )
    await db.delete(inv)
    await record_finance_audit(
        db, actor, action="DELETE", entity_type="Faktura (Qaralama)", entity_ref=ref, summary=f"Qaralama faktura Səbətə köçürüldü (7 gün): {ref}", http_method="DELETE", path=f"/api/v1/finance/invoices/{invoice_id}"
    )
    await db.commit()
    return {"deleted": True, "invoice_number": ref, "in_recycle_bin": True}
