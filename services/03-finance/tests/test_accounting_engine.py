from __future__ import annotations

from datetime import date
from decimal import Decimal
import pytest
import pytest_asyncio
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.accounting_engine import (
    calculate_vat,
    compute_driver_settlement,
    compute_fuel_variance,
    compute_realized_fx_diff,
    create_and_post_payment,
    post_invoice,
    storno_invoice,
    storno_payment,
)
from app.database import Base
from app.decimal_utils import ZERO, q_money, q_rate
from app.integrations.onec_adapter import onec_adapter
from app.models import (
    FinanceCounterparty,
    FinanceInvoice,
    FinanceLedgerEntry,
    FinanceLedgerLine,
    FinanceSettings,
    FinanceTreasuryAccount,
    FinanceTripCard,
)


@pytest_asyncio.fixture
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", future=True)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    Session = async_sessionmaker(engine, expire_on_commit=False)
    async with Session() as session:
        yield session
    await engine.dispose()


def test_exact_decimal_and_vat_modes():
    # Classic float trap 0.1 + 0.2 must be exact Decimal(18, 4)
    assert q_money("0.1") + q_money("0.2") == Decimal("0.3000")

    # 0% International Freight (AR Tax Code 165.1.4)
    sub0, vat0, tot0 = calculate_vat(Decimal("4500.00"), "vat_0")
    assert sub0 == Decimal("4500.0000")
    assert vat0 == Decimal("0.0000")
    assert tot0 == Decimal("4500.0000")

    # 18% Domestic Logistics / Warehousing
    sub18, vat18, tot18 = calculate_vat(Decimal("1250.55"), "vat_18")
    assert sub18 == Decimal("1250.5500")
    assert vat18 == Decimal("225.0990")
    assert tot18 == Decimal("1475.6490")

    # VAT Exempt (Simplified tax)
    sub_ex, vat_ex, tot_ex = calculate_vat(Decimal("980.00"), "vat_exempt")
    assert vat_ex == ZERO
    assert tot_ex == Decimal("980.0000")


def test_realized_fx_gain_and_loss_math():
    # AR (Customer invoice in EUR): booked at 1.800000, paid at 1.850000 -> +50 AZN FX Gain
    azn_pay, azn_inv, diff = compute_realized_fx_diff(
        Decimal("1000.0000"), Decimal("1.800000"), Decimal("1.850000"), is_receivable=True
    )
    assert azn_inv == Decimal("1800.0000")
    assert azn_pay == Decimal("1850.0000")
    assert diff == Decimal("50.0000")

    # AR Loss: booked at 1.850000, paid at 1.810000 -> -40 AZN FX Loss
    _, _, diff_loss = compute_realized_fx_diff(
        Decimal("1000.0000"), Decimal("1.850000"), Decimal("1.810000"), is_receivable=True
    )
    assert diff_loss == Decimal("-40.0000")

    # AP (Vendor Bill in EUR): booked at 1.850000, paid at 1.800000 -> paid less AZN => +50 AZN FX Gain
    _, _, ap_gain = compute_realized_fx_diff(
        Decimal("1000.0000"), Decimal("1.850000"), Decimal("1.800000"), is_receivable=False
    )
    assert ap_gain == Decimal("50.0000")


def test_fuel_variance_and_driver_settlement():
    norm_l, var_l = compute_fuel_variance(km_driven=Decimal("1200"), fuel_norm_l_100km=Decimal("30"), fuel_liters_actual=Decimal("385"))
    assert norm_l == Decimal("360.0000")
    assert var_l == Decimal("25.0000")  # 25L over-consumption

    base, net = compute_driver_settlement(
        calc_basis="percent_freight",
        trips_count=3,
        total_km=Decimal("3200"),
        total_tons=Decimal("60"),
        freight_base_azn=Decimal("15000.0000"),
        rate_value=Decimal("10.0000"),  # 10%
        per_diem_advance_azn=Decimal("300.0000"),
        fine_deductions_azn=Decimal("120.0000"),
    )
    assert base == Decimal("1500.0000")
    assert net == Decimal("1680.0000")


@pytest.mark.asyncio
async def test_multi_invoice_payment_with_fx_diff_and_storno(db_session):
    tid = "uyol-test"
    cp = FinanceCounterparty(tenant_id=tid, code="CP-001", name="SOCAR Polymer MMC", counterparty_type="customer", voen="1401234561")
    bank = FinanceTreasuryAccount(
        tenant_id=tid,
        name="PASHA Bank EUR",
        account_type="bank",
        bank_name="PASHA Bank",
        currency="EUR",
        opening_balance=Decimal("10000.0000"),
        current_balance=Decimal("10000.0000"),
    )
    db_session.add_all([cp, bank])
    await db_session.flush()

    # Invoice 1: 1000 EUR @ 1.800000 = 1800 AZN (0% VAT)
    inv1 = FinanceInvoice(
        tenant_id=tid,
        invoice_number="INV-2026-001",
        doc_type="sales_invoice",
        counterparty_id=cp.id,
        counterparty_name=cp.name,
        counterparty_voen=cp.voen,
        issue_date=date(2026, 11, 1),
        due_date=date(2026, 11, 16),
        currency="EUR",
        exchange_rate_snapshot=q_rate("1.800000"),
        vat_mode="vat_0",
        subtotal_orig=Decimal("1000.0000"),
        vat_amount_orig=ZERO,
        total_orig=Decimal("1000.0000"),
        subtotal_azn=Decimal("1800.0000"),
        vat_amount_azn=ZERO,
        total_azn=Decimal("1800.0000"),
    )
    # Invoice 2: 2000 EUR @ 1.820000 = 3640 AZN (0% VAT)
    inv2 = FinanceInvoice(
        tenant_id=tid,
        invoice_number="INV-2026-002",
        doc_type="sales_invoice",
        counterparty_id=cp.id,
        counterparty_name=cp.name,
        counterparty_voen=cp.voen,
        issue_date=date(2026, 11, 10),
        due_date=date(2026, 11, 25),
        currency="EUR",
        exchange_rate_snapshot=q_rate("1.820000"),
        vat_mode="vat_0",
        subtotal_orig=Decimal("2000.0000"),
        vat_amount_orig=ZERO,
        total_orig=Decimal("2000.0000"),
        subtotal_azn=Decimal("3640.0000"),
        vat_amount_azn=ZERO,
        total_azn=Decimal("3640.0000"),
    )
    db_session.add_all([inv1, inv2])
    await db_session.flush()

    e1 = await post_invoice(db_session, inv1, "Test Mühasib")
    e2 = await post_invoice(db_session, inv2, "Test Mühasib")
    assert e1.total_debit_azn == e1.total_credit_azn == Decimal("1800.0000")
    assert e2.total_debit_azn == e2.total_credit_azn == Decimal("3640.0000")

    # Single inflow payment of 1500 EUR @ 1.850000 allocated:
    # - 1000 EUR to inv1 (full paid) -> FX diff = 1000 * (1.85 - 1.80) = +50.0000 AZN
    # - 500 EUR to inv2 (partial paid) -> FX diff = 500 * (1.85 - 1.82) = +15.0000 AZN
    # Total realized FX Gain = +65.0000 AZN
    payment, allocs, pay_entry = await create_and_post_payment(
        db_session,
        tenant_id=tid,
        direction="inflow",
        account=bank,
        counterparty_id=cp.id,
        counterparty_name=cp.name,
        payment_date=date(2026, 12, 1),
        amount_orig=Decimal("1500.0000"),
        currency="EUR",
        exchange_rate=q_rate("1.850000"),
        allocations=[
            {"invoice_id": inv1.id, "allocated_orig": Decimal("1000.0000")},
            {"invoice_id": inv2.id, "allocated_orig": Decimal("500.0000")},
        ],
        bank_reference="PB-TRX-991",
        notes="Çoxlu faktura ödənişi",
        actor_name="Test Mühasib",
    )

    assert len(allocs) == 2
    assert payment.realized_fx_diff_azn == Decimal("65.0000")
    assert inv1.payment_status == "paid"
    assert inv2.payment_status == "partially_paid"
    assert inv2.paid_orig == Decimal("500.0000")
    assert bank.current_balance == Decimal("11500.0000")
    # Ledger balanced: Debit 223 = 2775.0000 | Credit 211 = 2710.0000 + Credit 611 = 65.0000
    assert pay_entry.total_debit_azn == pay_entry.total_credit_azn == Decimal("2775.0000")
    lines = (await db_session.execute(select(FinanceLedgerLine).where(FinanceLedgerLine.entry_id == pay_entry.id))).scalars().all()
    fx_line = next(l for l in lines if l.account_code == "611")
    assert fx_line.credit_azn == Decimal("65.0000")

    # Cannot storno inv1 while paid
    with pytest.raises(HTTPException) as exc:
        await storno_invoice(db_session, inv1, "Test Mühasib", "Səhv")
    assert exc.value.status_code == 400

    # Storno payment restores bank balance & invoice statuses and creates mirror ledger entry
    storno_pay = await storno_payment(db_session, payment, "Test Mühasib", "Bank geri qaytardı")
    assert payment.status == "cancelled"
    assert bank.current_balance == Decimal("10000.0000")
    assert inv1.payment_status == "unpaid"
    assert inv2.payment_status == "unpaid"
    assert storno_pay.reversed_entry_id == pay_entry.id
    assert storno_pay.total_debit_azn == storno_pay.total_credit_azn == Decimal("2775.0000")

    # Now inv1 can be stornoed cleanly
    storno_inv = await storno_invoice(db_session, inv1, "Test Mühasib", "Müştəri ləğv etdi")
    assert inv1.status == "cancelled"
    assert inv1.eqaime_status == "cancelled"
    assert storno_inv.reversed_entry_id == e1.id

    # Verify all ledger entries remain immutable & present in DB
    all_entries = (await db_session.execute(select(FinanceLedgerEntry))).scalars().all()
    assert len(all_entries) == 5

    # Verify 1C OData JSON & EnterpriseData XML serialization
    batch = {"counterparties": [onec_adapter.map_counterparty(cp)], "invoices": [onec_adapter.map_invoice(inv2)]}
    json_out = onec_adapter.serialize_batch(batch, "odata_json")
    xml_out = onec_adapter.serialize_batch(batch, "enterprisedata_xml")
    assert "Catalog_Контрагенты" in json_out
    assert "<EnterpriseData" in xml_out
    assert onec_adapter.parse_inbound_payload(xml_out, "enterprisedata_xml")["parsed_sections"]["invoices"] == 1


@pytest.mark.asyncio
async def test_pod_block_policy_prevents_posting_without_pod(db_session):
    tid = "uyol-pod"
    db_session.add(FinanceSettings(tenant_id=tid, pod_invoice_policy="block"))
    cp = FinanceCounterparty(tenant_id=tid, code="CP-POD", name="Azersun Holding", counterparty_type="customer", voen="1300456781")
    trip = FinanceTripCard(tenant_id=tid, shipment_code="SHP-POD-1", route_label="Bakı → İstanbul", pod_uploaded=False)
    db_session.add_all([cp, trip])
    await db_session.flush()

    inv = FinanceInvoice(
        tenant_id=tid,
        invoice_number="INV-POD-1",
        doc_type="sales_invoice",
        counterparty_id=cp.id,
        counterparty_name=cp.name,
        trip_card_id=trip.id,
        shipment_code=trip.shipment_code,
        issue_date=date(2026, 12, 10),
        due_date=date(2026, 12, 25),
        currency="AZN",
        exchange_rate_snapshot=q_rate("1.000000"),
        vat_mode="vat_18",
        subtotal_orig=Decimal("1000.0000"),
        vat_amount_orig=Decimal("180.0000"),
        total_orig=Decimal("1180.0000"),
        subtotal_azn=Decimal("1000.0000"),
        vat_amount_azn=Decimal("180.0000"),
        total_azn=Decimal("1180.0000"),
    )
    db_session.add(inv)
    await db_session.flush()

    with pytest.raises(HTTPException) as exc:
        await post_invoice(db_session, inv, "Test Mühasib")
    assert exc.value.status_code == 400
    assert exc.value.detail["code"] == "POD_REQUIRED"

    # Once POD is uploaded, posting succeeds with 18% VAT ledger lines (211 / 601 / 521)
    trip.pod_uploaded = True
    entry = await post_invoice(db_session, inv, "Test Mühasib")
    assert inv.status == "posted"
    assert entry.total_debit_azn == Decimal("1180.0000")
    lines = (await db_session.execute(select(FinanceLedgerLine).where(FinanceLedgerLine.entry_id == entry.id))).scalars().all()
    vat_line = next(l for l in lines if l.account_code == "521")
    assert vat_line.credit_azn == Decimal("180.0000")
