from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any
from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.decimal_utils import ONE, ZERO, q_money, q_rate, to_decimal
from app.models import (
    FinanceAdjustmentNote,
    FinanceExchangeRate,
    FinanceInvoice,
    FinanceInvoiceLine,
    FinanceLedgerEntry,
    FinanceLedgerLine,
    FinancePayment,
    FinancePaymentAllocation,
    FinanceSettings,
    FinanceTreasuryAccount,
    FinanceTripCard,
)

# Azerbaijan Chart of Accounts (AR Maliyyə Nazirliyi standartı)
CHART_OF_ACCOUNTS: dict[str, str] = {
    "211": "Alıcıların qısamüddətli debitor borcları (AR)",
    "221": "Kassa (Nağd pul vəsaitləri)",
    "223": "Bank hesablaşma hesabları",
    "241": "Əvəzləşdirilən ƏDV",
    "521": "Vergi öhdəlikləri (Hesablanmış ƏDV 18%)",
    "531": "Malsatan və daşıyıcılara kreditor borcları (AP)",
    "601": "Əsas əməliyyat gəlirləri (Daşıma / Xidmət)",
    "611": "Reallaşmış müsbət məzənnə fərqi (FX Gain)",
    "701": "Satışın maya dəyəri (Daşıyıcı / Subpodrat)",
    "721": "Avtopark və əməliyyat xərcləri",
    "731": "Reallaşmış mənfi məzənnə fərqi (FX Loss)",
}

# Default AZN reference rates (1 unit of currency = X AZN) if no historical row exists yet
DEFAULT_RATES_TO_AZN: dict[str, Decimal] = {
    "AZN": Decimal("1.000000"),
    "USD": Decimal("1.700000"),
    "EUR": Decimal("1.845000"),
    "GBP": Decimal("2.150000"),
    "TRY": Decimal("0.048500"),
    "RUB": Decimal("0.017500"),
    "GEL": Decimal("0.612000"),
}

VAT_RATES: dict[str, Decimal] = {
    "vat_0": Decimal("0.0000"),      # 0% Beynəlxalq yükdaşıma (AR VM m. 165.1.4)
    "vat_18": Decimal("0.1800"),     # 18% Daxili daşıma, anbar, brokerlik, terminal
    "vat_exempt": Decimal("0.0000"), # ƏDV-siz / Sadələşdirilmiş vergi
}

VALID_EQAIME_TRANSITIONS: dict[str, set[str]] = {
    "draft": {"approved", "cancelled"},
    "approved": {"sent_to_eqaime", "cancelled"},
    "sent_to_eqaime": {"signed", "cancelled"},
    "signed": {"cancelled"},
    "cancelled": set(),
}


def calculate_vat(subtotal: Decimal | str | int, vat_mode: str) -> tuple[Decimal, Decimal, Decimal]:
    """
    Exact Decimal(18,4) VAT calculator per Azerbaijan Tax Code:
    - vat_0: 0% international freight
    - vat_18: 18% domestic logistics / warehousing / brokerage
    - vat_exempt: simplified tax / VAT exempt
    Returns (subtotal, vat_amount, total).
    """
    mode = (vat_mode or "vat_0").strip().lower()
    if mode not in VAT_RATES:
        raise ValueError(f"Yanlış ƏDV rejimi: {vat_mode}. Dəstəklənənlər: vat_0, vat_18, vat_exempt")
    sub = q_money(subtotal)
    rate = VAT_RATES[mode]
    vat_amount = q_money(sub * rate)
    total = q_money(sub + vat_amount)
    return sub, vat_amount, total


def convert_to_azn(amount_orig: Decimal | str | int, rate_to_azn: Decimal | str | int) -> Decimal:
    """Convert original currency amount to AZN using exact Decimal(18,4) & rate DECIMAL(18,6)."""
    return q_money(to_decimal(amount_orig, ZERO) * q_rate(rate_to_azn))


def compute_realized_fx_diff(
    allocated_orig: Decimal,
    invoice_rate: Decimal,
    payment_rate: Decimal,
    is_receivable: bool,
) -> tuple[Decimal, Decimal, Decimal]:
    """
    Calculate Realized FX Gain/Loss in AZN when settling an invoice at a different FX rate.
    Returns (azn_at_payment, azn_at_invoice, realized_fx_diff_azn):
    - For Sales Invoice (AR, is_receivable=True):
        diff = allocated_orig * (payment_rate - invoice_rate)
        Positive = FX Gain (received more AZN than booked), Negative = FX Loss.
    - For Vendor Bill (AP, is_receivable=False):
        diff = allocated_orig * (invoice_rate - payment_rate)
        Positive = FX Gain (paid less AZN than booked), Negative = FX Loss.
    """
    alloc = q_money(allocated_orig)
    azn_pay = q_money(alloc * q_rate(payment_rate))
    azn_inv = q_money(alloc * q_rate(invoice_rate))
    if is_receivable:
        diff = q_money(azn_pay - azn_inv)
    else:
        diff = q_money(azn_inv - azn_pay)
    return azn_pay, azn_inv, diff


def compute_fuel_variance(
    km_driven: Decimal | str | int,
    fuel_norm_l_100km: Decimal | str | int,
    fuel_liters_actual: Decimal | str | int,
) -> tuple[Decimal, Decimal]:
    """Returns (norm_liters, variance_liters) where positive variance = over-consumption (artıq sərfiyyat)."""
    km = q_money(km_driven)
    norm_rate = q_money(fuel_norm_l_100km)
    actual = q_money(fuel_liters_actual)
    norm_liters = q_money((km * norm_rate) / Decimal("100"))
    variance = q_money(actual - norm_liters)
    return norm_liters, variance


def compute_driver_settlement(
    calc_basis: str,
    trips_count: int,
    total_km: Decimal | str | int,
    total_tons: Decimal | str | int,
    freight_base_azn: Decimal | str | int,
    rate_value: Decimal | str | int,
    per_diem_advance_azn: Decimal | str | int,
    fine_deductions_azn: Decimal | str | int,
) -> tuple[Decimal, Decimal]:
    """Returns (base_earnings_azn, net_payable_azn) with exact Decimal precision."""
    basis = (calc_basis or "per_trip").strip().lower()
    rate = q_money(rate_value)
    if basis == "per_trip":
        base_earn = q_money(Decimal(trips_count) * rate)
    elif basis == "per_km":
        base_earn = q_money(q_money(total_km) * rate)
    elif basis == "per_ton":
        base_earn = q_money(q_money(total_tons) * rate)
    elif basis == "percent_freight":
        base_earn = q_money(q_money(freight_base_azn) * (rate / Decimal("100")))
    else:
        raise ValueError(f"Naməlum sürücü hesablama növü: {calc_basis}")
    net = q_money(base_earn + q_money(per_diem_advance_azn) - q_money(fine_deductions_azn))
    return base_earn, net


async def get_finance_settings(db: AsyncSession, tenant_id: str | None = None) -> FinanceSettings:
    tid = tenant_id or config.default_tenant_id
    row = (await db.execute(select(FinanceSettings).where(FinanceSettings.tenant_id == tid))).scalar_one_or_none()
    if row is None:
        row = FinanceSettings(tenant_id=tid)
        db.add(row)
        await db.flush()
    return row


async def resolve_exchange_rate(
    db: AsyncSession,
    currency_code: str,
    target_date: date,
    tenant_id: str | None = None,
) -> Decimal:
    """Look up the historical exchange rate to AZN on or immediately before target_date."""
    code = (currency_code or "AZN").strip().upper()
    if code == "AZN":
        return ONE
    tid = tenant_id or config.default_tenant_id
    row = (
        await db.execute(
            select(FinanceExchangeRate)
            .where(
                FinanceExchangeRate.tenant_id == tid,
                FinanceExchangeRate.currency_code == code,
                FinanceExchangeRate.rate_date <= target_date,
            )
            .order_by(desc(FinanceExchangeRate.rate_date), desc(FinanceExchangeRate.created_at))
            .limit(1)
        )
    ).scalar_one_or_none()
    if row is not None:
        return q_rate(row.rate_to_azn)

    # Fallback: latest known rate for that currency regardless of date, else static default
    latest = (
        await db.execute(
            select(FinanceExchangeRate)
            .where(FinanceExchangeRate.tenant_id == tid, FinanceExchangeRate.currency_code == code)
            .order_by(desc(FinanceExchangeRate.rate_date))
            .limit(1)
        )
    ).scalar_one_or_none()
    if latest is not None:
        return q_rate(latest.rate_to_azn)
    return q_rate(DEFAULT_RATES_TO_AZN.get(code, ONE))


async def create_balanced_ledger_entry(
    db: AsyncSession,
    *,
    entry_date: date,
    source_type: str,
    source_id: str,
    description: str,
    lines: list[dict[str, Any]],
    created_by: str,
    reversed_entry_id: str = "",
    tenant_id: str | None = None,
) -> FinanceLedgerEntry:
    """
    Creates an immutable balanced double-entry journal entry.
    Strictly asserts SUM(debit_azn) == SUM(credit_azn) > 0.
    """
    tid = tenant_id or config.default_tenant_id
    if not lines:
        raise ValueError("Mühasibat jurnal yazısı boş ola bilməz.")

    total_debit = ZERO
    total_credit = ZERO
    prepared_lines: list[FinanceLedgerLine] = []

    for ln in lines:
        debit = q_money(ln.get("debit_azn", ZERO))
        credit = q_money(ln.get("credit_azn", ZERO))
        if debit == ZERO and credit == ZERO:
            continue
        if debit < ZERO or credit < ZERO:
            raise ValueError("Debet və ya Kredit məbləği mənfi ola bilməz.")
        acc_code = str(ln["account_code"])
        acc_name = ln.get("account_name") or CHART_OF_ACCOUNTS.get(acc_code, acc_code)
        total_debit = q_money(total_debit + debit)
        total_credit = q_money(total_credit + credit)
        prepared_lines.append(
            FinanceLedgerLine(
                account_code=acc_code,
                account_name=acc_name,
                counterparty_id=ln.get("counterparty_id", ""),
                debit_azn=debit,
                credit_azn=credit,
                memo=ln.get("memo", ""),
            )
        )

    if total_debit != total_credit:
        raise ValueError(f"Mühasibat jurnalı balanssızdır! Debet={total_debit} AZN, Kredit={total_credit} AZN")
    if total_debit == ZERO:
        raise ValueError("Mühasibat jurnalının məbləği sıfır ola bilməz.")

    entry = FinanceLedgerEntry(
        tenant_id=tid,
        entry_number=f"JE-{entry_date.strftime('%Y%m%d')}-{str(uuid4())[:6].upper()}",
        entry_date=entry_date,
        source_type=source_type,
        source_id=source_id,
        reversed_entry_id=reversed_entry_id,
        description=description,
        total_debit_azn=total_debit,
        total_credit_azn=total_credit,
        created_by=created_by,
    )
    db.add(entry)
    await db.flush()

    for fl in prepared_lines:
        fl.entry_id = entry.id
        db.add(fl)
    await db.flush()
    return entry


async def reverse_ledger_entry(
    db: AsyncSession,
    original_entry_id: str,
    *,
    reversal_date: date,
    reason: str,
    created_by: str,
    tenant_id: str | None = None,
) -> FinanceLedgerEntry:
    """Creates an exact opposite-side reversal (Storno) entry for an immutable posted journal entry."""
    orig = (
        await db.execute(select(FinanceLedgerEntry).where(FinanceLedgerEntry.id == original_entry_id))
    ).scalar_one_or_none()
    if orig is None:
        raise HTTPException(status_code=404, detail="Orijinal jurnal yazısı tapılmadı.")
    orig_lines = (
        await db.execute(select(FinanceLedgerLine).where(FinanceLedgerLine.entry_id == orig.id))
    ).scalars().all()

    swapped = [
        {
            "account_code": l.account_code,
            "account_name": l.account_name,
            "counterparty_id": l.counterparty_id,
            "debit_azn": l.credit_azn,
            "credit_azn": l.debit_azn,
            "memo": f"STORNO: {reason}",
        }
        for l in orig_lines
    ]
    return await create_balanced_ledger_entry(
        db,
        entry_date=reversal_date,
        source_type="storno",
        source_id=orig.source_id,
        reversed_entry_id=orig.id,
        description=f"STORNO ({orig.entry_number}): {reason}",
        lines=swapped,
        created_by=created_by,
        tenant_id=tenant_id or orig.tenant_id,
    )


async def post_invoice(
    db: AsyncSession,
    invoice: FinanceInvoice,
    actor_name: str,
) -> FinanceLedgerEntry:
    """
    Posts a draft invoice/vendor bill/service act into the immutable double-entry ledger.
    Enforces POD policy for sales invoices linked to a trip.
    """
    if invoice.status == "posted":
        raise HTTPException(status_code=400, detail="Bu faktura artıq təsdiqlənib (posted).")
    if invoice.status == "cancelled":
        raise HTTPException(status_code=400, detail="Ləğv edilmiş faktura təsdiqlənə bilməz.")

    settings = await get_finance_settings(db, invoice.tenant_id)
    if invoice.doc_type in ("sales_invoice", "service_act") and invoice.trip_card_id:
        trip = (
            await db.execute(select(FinanceTripCard).where(FinanceTripCard.id == invoice.trip_card_id))
        ).scalar_one_or_none()
        if trip and not trip.pod_uploaded:
            invoice.pod_verified = False
            invoice.pod_warning = f"{trip.shipment_code} reysi üçün çatdırılma təsdiqi (POD) yüklənməyib."
            if settings.pod_invoice_policy == "block":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail={
                        "code": "POD_REQUIRED",
                        "message": f"POD məhdudiyyəti aktivdir: {trip.shipment_code} üçün POD yüklənmədən faktura təsdiqlənə bilməz.",
                    },
                )

    lines: list[dict[str, Any]] = []
    if invoice.doc_type in ("sales_invoice", "service_act"):
        # Sales Invoice (AR): Debit 211 (Total) | Credit 601 (Subtotal) + Credit 521 (VAT 18% if > 0)
        lines.append(
            {
                "account_code": "211",
                "counterparty_id": invoice.counterparty_id,
                "debit_azn": invoice.total_azn,
                "credit_azn": ZERO,
                "memo": f"Satış fakturası {invoice.invoice_number} ({invoice.total_orig} {invoice.currency})",
            }
        )
        lines.append(
            {
                "account_code": "601",
                "counterparty_id": invoice.counterparty_id,
                "debit_azn": ZERO,
                "credit_azn": invoice.subtotal_azn,
                "memo": f"Gəlir tanınması {invoice.invoice_number}",
            }
        )
        if invoice.vat_amount_azn > ZERO:
            lines.append(
                {
                    "account_code": "521",
                    "counterparty_id": invoice.counterparty_id,
                    "debit_azn": ZERO,
                    "credit_azn": invoice.vat_amount_azn,
                    "memo": f"Hesablanmış ƏDV 18% ({invoice.invoice_number})",
                }
            )
    else:
        # Vendor Bill (AP): Debit 701 (Subtotal) + Debit 241 (Input VAT if > 0) | Credit 531 (Total)
        lines.append(
            {
                "account_code": "701",
                "counterparty_id": invoice.counterparty_id,
                "debit_azn": invoice.subtotal_azn,
                "credit_azn": ZERO,
                "memo": f"Daşıyıcı/Təchizatçı alışı {invoice.invoice_number}",
            }
        )
        if invoice.vat_amount_azn > ZERO:
            lines.append(
                {
                    "account_code": "241",
                    "counterparty_id": invoice.counterparty_id,
                    "debit_azn": invoice.vat_amount_azn,
                    "credit_azn": ZERO,
                    "memo": f"Əvəzləşdirilən ƏDV 18% ({invoice.invoice_number})",
                }
            )
        lines.append(
            {
                "account_code": "531",
                "counterparty_id": invoice.counterparty_id,
                "debit_azn": ZERO,
                "credit_azn": invoice.total_azn,
                "memo": f"Kreditor borcu {invoice.invoice_number} ({invoice.total_orig} {invoice.currency})",
            }
        )

    entry = await create_balanced_ledger_entry(
        db,
        entry_date=invoice.issue_date,
        source_type="invoice",
        source_id=invoice.id,
        description=f"Faktura təsdiqi: {invoice.invoice_number} — {invoice.counterparty_name}",
        lines=lines,
        created_by=actor_name,
        tenant_id=invoice.tenant_id,
    )
    invoice.status = "posted"
    invoice.ledger_entry_id = entry.id
    if invoice.eqaime_status == "draft":
        invoice.eqaime_status = "approved"
    invoice.sync_status = "pending"
    await db.flush()
    return entry


async def storno_invoice(
    db: AsyncSession,
    invoice: FinanceInvoice,
    actor_name: str,
    reason: str = "Mühasibat stornosu",
) -> FinanceLedgerEntry:
    """Reverses a posted invoice using an opposite-sign storno journal entry (never deletes)."""
    if invoice.status != "posted":
        raise HTTPException(status_code=400, detail="Yalnız təsdiqlənmiş (posted) faktura storno edilə bilər.")
    if q_money(invoice.paid_orig) > ZERO:
        raise HTTPException(
            status_code=400,
            detail="Bu fakturaya bağlı ödəniş mövcuddur. Əvvəlcə ödənişi storno edin və ya Credit/Debit Note yaradın.",
        )

    storno_entry = await reverse_ledger_entry(
        db,
        invoice.ledger_entry_id,
        reversal_date=date.today(),
        reason=f"{invoice.invoice_number} — {reason}",
        created_by=actor_name,
        tenant_id=invoice.tenant_id,
    )
    invoice.status = "cancelled"
    invoice.eqaime_status = "cancelled"
    invoice.storno_entry_id = storno_entry.id
    invoice.sync_status = "pending"
    await db.flush()
    return storno_entry


async def post_adjustment_note(
    db: AsyncSession,
    note: FinanceAdjustmentNote,
    actor_name: str,
    counterparty_type: str = "customer",
) -> FinanceLedgerEntry:
    """
    Posts a Credit Note or Debit Note (Claims / Penalties) into the immutable ledger:
    - Customer Credit Note (reduces AR): Debit 601 / Credit 211
    - Customer Debit Note (increases AR, e.g. delay penalty): Debit 211 / Credit 601
    - Carrier/Supplier Debit Note (penalty against carrier, reduces AP): Debit 531 / Credit 701
    - Carrier/Supplier Credit Note (extra charge from carrier, increases AP): Debit 701 / Credit 531
    """
    if note.status != "draft":
        raise HTTPException(status_code=400, detail="Yalnız qaralama düzəliş sənədi təsdiqlənə bilər.")

    is_customer = counterparty_type == "customer"
    if is_customer and note.note_type == "credit_note":
        lines = [
            {"account_code": "601", "counterparty_id": note.counterparty_id, "debit_azn": note.amount_azn, "credit_azn": ZERO, "memo": note.reason_text},
            {"account_code": "211", "counterparty_id": note.counterparty_id, "debit_azn": ZERO, "credit_azn": note.amount_azn, "memo": f"Credit Note {note.note_number}"},
        ]
    elif is_customer and note.note_type == "debit_note":
        lines = [
            {"account_code": "211", "counterparty_id": note.counterparty_id, "debit_azn": note.amount_azn, "credit_azn": ZERO, "memo": f"Debit Note {note.note_number}"},
            {"account_code": "601", "counterparty_id": note.counterparty_id, "debit_azn": ZERO, "credit_azn": note.amount_azn, "memo": note.reason_text},
        ]
    elif not is_customer and note.note_type == "debit_note":
        lines = [
            {"account_code": "531", "counterparty_id": note.counterparty_id, "debit_azn": note.amount_azn, "credit_azn": ZERO, "memo": f"Cərimə/Reklamasiya {note.note_number}"},
            {"account_code": "701", "counterparty_id": note.counterparty_id, "debit_azn": ZERO, "credit_azn": note.amount_azn, "memo": note.reason_text},
        ]
    else:
        lines = [
            {"account_code": "701", "counterparty_id": note.counterparty_id, "debit_azn": note.amount_azn, "credit_azn": ZERO, "memo": note.reason_text},
            {"account_code": "531", "counterparty_id": note.counterparty_id, "debit_azn": ZERO, "credit_azn": note.amount_azn, "memo": f"Əlavə öhdəlik {note.note_number}"},
        ]

    entry = await create_balanced_ledger_entry(
        db,
        entry_date=note.issue_date,
        source_type="adjustment_note",
        source_id=note.id,
        description=f"{'Credit Note' if note.note_type == 'credit_note' else 'Debit Note'} {note.note_number}: {note.reason_text}",
        lines=lines,
        created_by=actor_name,
        tenant_id=note.tenant_id,
    )
    note.status = "posted"
    note.ledger_entry_id = entry.id
    await db.flush()
    return entry


async def create_and_post_payment(
    db: AsyncSession,
    *,
    tenant_id: str,
    direction: str,
    account: FinanceTreasuryAccount,
    counterparty_id: str,
    counterparty_name: str,
    payment_date: date,
    amount_orig: Decimal,
    currency: str,
    exchange_rate: Decimal,
    allocations: list[dict[str, Any]],
    bank_reference: str,
    notes: str,
    actor_name: str,
) -> tuple[FinancePayment, list[FinancePaymentAllocation], FinanceLedgerEntry]:
    """
    Posts a bank/cash payment, allocates it across 0..N invoices (partial or full),
    automatically computes and books Realized FX Gain/Loss (611 / 731) into the immutable ledger,
    and updates account current_balance and invoice payment_status.
    """
    amt_orig = q_money(amount_orig)
    if amt_orig <= ZERO:
        raise HTTPException(status_code=400, detail="Ödəniş məbləği sıfırdan böyük olmalıdır.")

    rate = q_rate(exchange_rate)
    amt_azn = convert_to_azn(amt_orig, rate)
    cash_acc_code = "221" if account.account_type == "cash" else "223"

    # Validate allocations sum <= payment amount
    total_allocated_orig = ZERO
    validated_allocs: list[tuple[FinanceInvoice, Decimal]] = []
    for alloc in allocations:
        inv_id = alloc["invoice_id"]
        alloc_amt = q_money(alloc["allocated_orig"])
        if alloc_amt <= ZERO:
            raise HTTPException(status_code=400, detail="Bölüşdürülən məbləğ müsbət olmalıdır.")
        inv = (
            await db.execute(
                select(FinanceInvoice).where(FinanceInvoice.id == inv_id, FinanceInvoice.tenant_id == tenant_id)
            )
        ).scalar_one_or_none()
        if not inv:
            raise HTTPException(status_code=404, detail=f"Faktura tapılmadı: {inv_id}")
        if inv.status != "posted":
            raise HTTPException(status_code=400, detail=f"{inv.invoice_number} təsdiqlənməyib (posted deyil).")
        if inv.currency.upper() != currency.upper():
            raise HTTPException(
                status_code=400,
                detail=f"{inv.invoice_number} valyutası ({inv.currency}) ödəniş valyutası ({currency}) ilə uyğun deyil.",
            )
        if direction == "inflow" and inv.doc_type == "vendor_bill":
            raise HTTPException(status_code=400, detail=f"Daxilolma alış fakturasına ({inv.invoice_number}) bağlana bilməz.")
        if direction == "outflow" and inv.doc_type in ("sales_invoice", "service_act"):
            raise HTTPException(status_code=400, detail=f"Məxaric satış fakturasına ({inv.invoice_number}) bağlana bilməz.")

        remaining = q_money(inv.total_orig - inv.paid_orig)
        if alloc_amt > remaining:
            raise HTTPException(
                status_code=400,
                detail=f"{inv.invoice_number} üzrə qalıq borc {remaining} {inv.currency}-dir, {alloc_amt} bağlana bilməz.",
            )
        total_allocated_orig = q_money(total_allocated_orig + alloc_amt)
        validated_allocs.append((inv, alloc_amt))

    if total_allocated_orig > amt_orig:
        raise HTTPException(
            status_code=400,
            detail=f"Fakturalara bölüşdürülən cəm ({total_allocated_orig}) ödəniş məbləğindən ({amt_orig}) böyük ola bilməz.",
        )

    payment = FinancePayment(
        tenant_id=tenant_id,
        payment_number=f"PAY-{payment_date.strftime('%Y%m%d')}-{str(uuid4())[:6].upper()}",
        direction=direction,
        account_id=account.id,
        account_name=account.name,
        counterparty_id=counterparty_id,
        counterparty_name=counterparty_name,
        payment_date=payment_date,
        amount_orig=amt_orig,
        currency=currency.upper(),
        exchange_rate_snapshot=rate,
        amount_azn=amt_azn,
        realized_fx_diff_azn=ZERO,
        status="posted",
        bank_reference=bank_reference,
        notes=notes,
        created_by=actor_name,
        sync_status="pending",
    )
    db.add(payment)
    await db.flush()

    ledger_lines: list[dict[str, Any]] = []
    created_allocs: list[FinancePaymentAllocation] = []
    total_fx_diff = ZERO
    total_ar_ap_booked_azn = ZERO

    if direction == "inflow":
        # Cash/Bank receives amt_azn at payment date rate
        ledger_lines.append(
            {
                "account_code": cash_acc_code,
                "counterparty_id": counterparty_id,
                "debit_azn": amt_azn,
                "credit_azn": ZERO,
                "memo": f"Daxilolma {payment.payment_number} ({amt_orig} {currency})",
            }
        )
        for inv, alloc_amt in validated_allocs:
            azn_pay, azn_inv, fx_diff = compute_realized_fx_diff(
                alloc_amt, inv.exchange_rate_snapshot, rate, is_receivable=True
            )
            total_fx_diff = q_money(total_fx_diff + fx_diff)
            total_ar_ap_booked_azn = q_money(total_ar_ap_booked_azn + azn_inv)

            alloc_row = FinancePaymentAllocation(
                tenant_id=tenant_id,
                payment_id=payment.id,
                invoice_id=inv.id,
                invoice_number=inv.invoice_number,
                allocated_orig=alloc_amt,
                allocated_azn_at_payment=azn_pay,
                allocated_azn_at_invoice=azn_inv,
                realized_fx_diff_azn=fx_diff,
            )
            db.add(alloc_row)
            created_allocs.append(alloc_row)

            # Update invoice paid balance
            inv.paid_orig = q_money(inv.paid_orig + alloc_amt)
            inv.paid_azn = q_money(inv.paid_azn + azn_pay)
            inv.payment_status = "paid" if inv.paid_orig >= inv.total_orig else "partially_paid"
            inv.sync_status = "pending"

        # Unallocated portion (advance/prepayment) booked at payment rate
        unallocated_orig = q_money(amt_orig - total_allocated_orig)
        unallocated_azn = convert_to_azn(unallocated_orig, rate)
        ar_credit_azn = q_money(total_ar_ap_booked_azn + unallocated_azn)

        ledger_lines.append(
            {
                "account_code": "211",
                "counterparty_id": counterparty_id,
                "debit_azn": ZERO,
                "credit_azn": ar_credit_azn,
                "memo": f"Debitor bağlanması ({payment.payment_number})",
            }
        )
        if total_fx_diff > ZERO:
            ledger_lines.append(
                {
                    "account_code": "611",
                    "counterparty_id": counterparty_id,
                    "debit_azn": ZERO,
                    "credit_azn": total_fx_diff,
                    "memo": f"Reallaşmış müsbət məzənnə fərqi ({payment.payment_number})",
                }
            )
        elif total_fx_diff < ZERO:
            ledger_lines.append(
                {
                    "account_code": "731",
                    "counterparty_id": counterparty_id,
                    "debit_azn": abs(total_fx_diff),
                    "credit_azn": ZERO,
                    "memo": f"Reallaşmış mənfi məzənnə fərqi ({payment.payment_number})",
                }
            )
        account.current_balance = q_money(account.current_balance + amt_orig)
    else:
        # Outflow: Cash/Bank pays amt_azn at payment date rate
        ledger_lines.append(
            {
                "account_code": cash_acc_code,
                "counterparty_id": counterparty_id,
                "debit_azn": ZERO,
                "credit_azn": amt_azn,
                "memo": f"Ödəniş {payment.payment_number} ({amt_orig} {currency})",
            }
        )
        for inv, alloc_amt in validated_allocs:
            azn_pay, azn_inv, fx_diff = compute_realized_fx_diff(
                alloc_amt, inv.exchange_rate_snapshot, rate, is_receivable=False
            )
            total_fx_diff = q_money(total_fx_diff + fx_diff)
            total_ar_ap_booked_azn = q_money(total_ar_ap_booked_azn + azn_inv)

            alloc_row = FinancePaymentAllocation(
                tenant_id=tenant_id,
                payment_id=payment.id,
                invoice_id=inv.id,
                invoice_number=inv.invoice_number,
                allocated_orig=alloc_amt,
                allocated_azn_at_payment=azn_pay,
                allocated_azn_at_invoice=azn_inv,
                realized_fx_diff_azn=fx_diff,
            )
            db.add(alloc_row)
            created_allocs.append(alloc_row)

            inv.paid_orig = q_money(inv.paid_orig + alloc_amt)
            inv.paid_azn = q_money(inv.paid_azn + azn_pay)
            inv.payment_status = "paid" if inv.paid_orig >= inv.total_orig else "partially_paid"
            inv.sync_status = "pending"

        unallocated_orig = q_money(amt_orig - total_allocated_orig)
        unallocated_azn = convert_to_azn(unallocated_orig, rate)
        ap_debit_azn = q_money(total_ar_ap_booked_azn + unallocated_azn)

        ledger_lines.append(
            {
                "account_code": "531",
                "counterparty_id": counterparty_id,
                "debit_azn": ap_debit_azn,
                "credit_azn": ZERO,
                "memo": f"Kreditor bağlanması ({payment.payment_number})",
            }
        )
        if total_fx_diff > ZERO:
            ledger_lines.append(
                {
                    "account_code": "611",
                    "counterparty_id": counterparty_id,
                    "debit_azn": ZERO,
                    "credit_azn": total_fx_diff,
                    "memo": f"Reallaşmış müsbət məzənnə fərqi ({payment.payment_number})",
                }
            )
        elif total_fx_diff < ZERO:
            ledger_lines.append(
                {
                    "account_code": "731",
                    "counterparty_id": counterparty_id,
                    "debit_azn": abs(total_fx_diff),
                    "credit_azn": ZERO,
                    "memo": f"Reallaşmış mənfi məzənnə fərqi ({payment.payment_number})",
                }
            )
        account.current_balance = q_money(account.current_balance - amt_orig)

    payment.realized_fx_diff_azn = total_fx_diff
    entry = await create_balanced_ledger_entry(
        db,
        entry_date=payment_date,
        source_type="payment",
        source_id=payment.id,
        description=f"Ödəniş ({'Daxilolma' if direction == 'inflow' else 'Məxaric'}): {payment.payment_number} — {counterparty_name}",
        lines=ledger_lines,
        created_by=actor_name,
        tenant_id=tenant_id,
    )
    payment.ledger_entry_id = entry.id
    await db.flush()
    return payment, created_allocs, entry


async def storno_payment(
    db: AsyncSession,
    payment: FinancePayment,
    actor_name: str,
    reason: str = "Ödəniş stornosu",
) -> FinanceLedgerEntry:
    """Reverses a posted payment, restores account balance and invoice balances, and writes storno ledger entry."""
    if payment.status != "posted":
        raise HTTPException(status_code=400, detail="Yalnız təsdiqlənmiş (posted) ödəniş storno edilə bilər.")

    account = (
        await db.execute(select(FinanceTreasuryAccount).where(FinanceTreasuryAccount.id == payment.account_id))
    ).scalar_one_or_none()
    if account:
        if payment.direction == "inflow":
            account.current_balance = q_money(account.current_balance - payment.amount_orig)
        else:
            account.current_balance = q_money(account.current_balance + payment.amount_orig)

    allocs = (
        await db.execute(select(FinancePaymentAllocation).where(FinancePaymentAllocation.payment_id == payment.id))
    ).scalars().all()
    for a in allocs:
        inv = (await db.execute(select(FinanceInvoice).where(FinanceInvoice.id == a.invoice_id))).scalar_one_or_none()
        if inv:
            inv.paid_orig = max(ZERO, q_money(inv.paid_orig - a.allocated_orig))
            inv.paid_azn = max(ZERO, q_money(inv.paid_azn - a.allocated_azn_at_payment))
            if inv.paid_orig == ZERO:
                inv.payment_status = "unpaid"
            elif inv.paid_orig < inv.total_orig:
                inv.payment_status = "partially_paid"
            inv.sync_status = "pending"

    storno_entry = await reverse_ledger_entry(
        db,
        payment.ledger_entry_id,
        reversal_date=date.today(),
        reason=f"{payment.payment_number} — {reason}",
        created_by=actor_name,
        tenant_id=payment.tenant_id,
    )
    payment.status = "cancelled"
    payment.storno_entry_id = storno_entry.id
    payment.sync_status = "pending"
    await db.flush()
    return storno_entry
