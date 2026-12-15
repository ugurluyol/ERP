from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.accounting_engine import (
    calculate_vat,
    compute_driver_settlement,
    compute_fuel_variance,
    convert_to_azn,
    create_and_post_payment,
    post_adjustment_note,
    post_invoice,
)
from app.config import config
from app.decimal_utils import ZERO, q_money, q_rate
from app.models import (
    FinanceAdjustmentNote,
    FinanceAuditLog,
    FinanceCounterparty,
    FinanceDriverSettlement,
    FinanceExchangeRate,
    FinanceFleetExpense,
    FinanceInvoice,
    FinanceInvoiceLine,
    FinancePaymentCalendarItem,
    FinanceSettings,
    FinanceTreasuryAccount,
    FinanceTripCard,
    FinanceTripItem,
)


async def seed_finance_data(db: AsyncSession) -> None:
    tid = config.default_tenant_id
    existing = (await db.execute(select(FinanceSettings).where(FinanceSettings.tenant_id == tid))).scalar_one_or_none()
    if existing:
        return

    today = date.today()

    # 1. Finance Settings
    db.add(
        FinanceSettings(
            tenant_id=tid,
            company_name="U YOL Logistics MMC",
            company_voen="1405982311",
            base_currency="AZN",
            low_margin_threshold_pct=Decimal("12.0000"),
            pod_invoice_policy="warn",
            default_fuel_norm_l_100km=Decimal("30.0000"),
        )
    )

    # 2. Historical Exchange Rates (CBAR / AZN base) across multiple dates for FX Gain/Loss demo
    rate_dates = [
        (today - timedelta(days=95), {"USD": "1.700000", "EUR": "1.815000", "GBP": "2.120000", "TRY": "0.050200", "RUB": "0.018100"}),
        (today - timedelta(days=45), {"USD": "1.700000", "EUR": "1.830000", "GBP": "2.138000", "TRY": "0.049300", "RUB": "0.017800"}),
        (today - timedelta(days=15), {"USD": "1.700000", "EUR": "1.842000", "GBP": "2.145000", "TRY": "0.048800", "RUB": "0.017600"}),
        (today, {"USD": "1.700000", "EUR": "1.862000", "GBP": "2.164000", "TRY": "0.048500", "RUB": "0.017500"}),
    ]
    for rdate, mapping in rate_dates:
        for curr, val in mapping.items():
            db.add(
                FinanceExchangeRate(
                    tenant_id=tid,
                    rate_date=rdate,
                    currency_code=curr,
                    rate_to_azn=q_rate(val),
                    source="cbar",
                    notes="AR Mərkəzi Bankı rəsmi məzənnəsi",
                )
            )

    # 3. Realistic Azerbaijan & International Counterparties (with 10-digit VÖEN)
    cp_socar = FinanceCounterparty(
        tenant_id=tid, code="CP-1001", name="SOCAR Polymer MMC", counterparty_type="customer",
        voen="2902935611", tax_regime="vat_payer", country="Azərbaycan", default_currency="EUR",
        payment_term_days=20, bank_iban="AZ21PAHA40090000123456789001", contact_email="finance@socarpolymer.az", contact_phone="+994 12 404 53 00",
    )
    cp_azersun = FinanceCounterparty(
        tenant_id=tid, code="CP-1002", name="Azərsun Holding MMC", counterparty_type="customer",
        voen="1400038141", tax_regime="vat_payer", country="Azərbaycan", default_currency="AZN",
        payment_term_days=15, bank_iban="AZ48AIIB38050019441234567890", contact_email="ap@azersun.com", contact_phone="+994 12 404 19 19",
    )
    cp_baku_steel = FinanceCounterparty(
        tenant_id=tid, code="CP-1003", name="Baku Steel Company QSC", counterparty_type="customer",
        voen="1500062191", tax_regime="vat_payer", country="Azərbaycan", default_currency="USD",
        payment_term_days=30, bank_iban="AZ65IBAZ40060019449876543210", contact_email="logistics@bakusteel.com", contact_phone="+994 12 490 08 00",
    )
    cp_anadolu = FinanceCounterparty(
        tenant_id=tid, code="CP-2001", name="Anadolu Trans Lojistik A.Ş.", counterparty_type="carrier",
        voen="TR-340981223", tax_regime="non_resident", country="Türkiyə", default_currency="EUR",
        payment_term_days=15, bank_iban="TR330006100519786457841326", contact_email="accounting@anadolutrans.tr", contact_phone="+90 212 555 44 10",
    )
    cp_caspian_sub = FinanceCounterparty(
        tenant_id=tid, code="CP-2002", name="Xəzər Karqo Daşıyıcı MMC", counterparty_type="carrier",
        voen="1702419821", tax_regime="simplified", country="Azərbaycan", default_currency="AZN",
        payment_term_days=10, bank_iban="AZ12UBAZ01234567890123456789", contact_email="info@xezerkarqo.az", contact_phone="+994 50 311 45 20",
    )
    cp_europort = FinanceCounterparty(
        tenant_id=tid, code="CP-3001", name="EuroPort Freight GmbH", counterparty_type="foreign_agent",
        voen="DE-298441209", tax_regime="non_resident", country="Almaniya", default_currency="EUR",
        payment_term_days=20, bank_iban="DE89370400440532013000", contact_email="settlements@europort.de", contact_phone="+49 40 319 88 20",
    )
    db.add_all([cp_socar, cp_azersun, cp_baku_steel, cp_anadolu, cp_caspian_sub, cp_europort])
    await db.flush()

    # 4. Bank & Cash Treasury Accounts (AZN, USD, EUR, Nağd Kassa)
    acc_pasha_azn = FinanceTreasuryAccount(
        tenant_id=tid, name="PASHA Bank — Əsas AZN Hesabı", account_type="bank", bank_name="PASHA Bank ASC",
        iban="AZ77PAHA40060019440001234567", currency="AZN", opening_balance=Decimal("18500.0000"), current_balance=Decimal("18500.0000"),
    )
    acc_abb_eur = FinanceTreasuryAccount(
        tenant_id=tid, name="ABB — Beynəlxalq EUR Hesabı", account_type="bank", bank_name="Azərbaycan Beynəlxalq Bankı",
        iban="AZ19IBAZ40160019780005554321", currency="EUR", opening_balance=Decimal("4400.0000"), current_balance=Decimal("4400.0000"),
    )
    acc_kapital_usd = FinanceTreasuryAccount(
        tenant_id=tid, name="Kapital Bank — USD Hesabı", account_type="bank", bank_name="Kapital Bank ASC",
        iban="AZ84AIIB40160018400009998877", currency="USD", opening_balance=Decimal("3800.0000"), current_balance=Decimal("3800.0000"),
    )
    acc_cash_azn = FinanceTreasuryAccount(
        tenant_id=tid, name="Baş Ofis Nağd Kassa (AZN)", account_type="cash", bank_name="Daxili Kassa",
        iban="", currency="AZN", opening_balance=Decimal("3250.0000"), current_balance=Decimal("3250.0000"),
    )
    db.add_all([acc_pasha_azn, acc_abb_eur, acc_kapital_usd, acc_cash_azn])
    await db.flush()

    # 5. Trip Cards & P&L Items (5 realistic trips across months, incl. 1 Low Margin / Loss Alert & 1 missing POD)
    t1 = FinanceTripCard(
        tenant_id=tid, shipment_code="UY-2026-001", route_label="Sumqayıt → İstanbul (Beynəlxalq TIR)",
        transport_mode="road", is_international=True, customer_counterparty_id=cp_socar.id, customer_name=cp_socar.name,
        carrier_counterparty_id=cp_anadolu.id, carrier_name=cp_anadolu.name, vehicle_plate="90-UY-101",
        driver_name="Rəşad Əliyev", trip_date=today - timedelta(days=48), pod_uploaded=True, pod_document_ref="POD-CMR-8821.pdf", status="closed",
    )
    t2 = FinanceTripCard(
        tenant_id=tid, shipment_code="UY-2026-002", route_label="Bakı → Gəncə → Qazax (Daxili Daşıma + Anbar)",
        transport_mode="road", is_international=False, customer_counterparty_id=cp_azersun.id, customer_name=cp_azersun.name,
        carrier_name="U YOL Parkı", vehicle_plate="77-UY-204", driver_name="Elvin Hüseynov",
        trip_date=today - timedelta(days=28), pod_uploaded=True, pod_document_ref="POD-ACT-4410.pdf", status="closed",
    )
    t3 = FinanceTripCard(
        tenant_id=tid, shipment_code="UY-2026-003", route_label="Bakı Limanı → Poti → Hamburg (FCL Dəniz)",
        transport_mode="sea_fcl", is_international=True, customer_counterparty_id=cp_baku_steel.id, customer_name=cp_baku_steel.name,
        carrier_counterparty_id=cp_europort.id, carrier_name=cp_europort.name, vehicle_plate="MSCU-482910",
        driver_name="Konteyner Xətti", trip_date=today - timedelta(days=14), pod_uploaded=True, pod_document_ref="BOL-HBG-229.pdf", status="open",
    )
    # Low-margin trip (7.2% < 12% threshold -> triggers Low Margin Alert!)
    t4 = FinanceTripCard(
        tenant_id=tid, shipment_code="UY-2026-004", route_label="Tbilisi → Bakı (Təcili Refrijerator)",
        transport_mode="road", is_international=True, customer_counterparty_id=cp_azersun.id, customer_name=cp_azersun.name,
        carrier_counterparty_id=cp_caspian_sub.id, carrier_name=cp_caspian_sub.name, vehicle_plate="99-UY-315",
        driver_name="Tural Qasımov", trip_date=today - timedelta(days=6), pod_uploaded=False, pod_document_ref="", status="open",
    )
    # Historical trip (for monthly trend chart)
    t5 = FinanceTripCard(
        tenant_id=tid, shipment_code="UY-2026-005", route_label="İstanbul → Bakı (Polimer Xammalı)",
        transport_mode="road", is_international=True, customer_counterparty_id=cp_socar.id, customer_name=cp_socar.name,
        carrier_name="U YOL Parkı", vehicle_plate="90-UY-101", driver_name="Rəşad Əliyev",
        trip_date=today - timedelta(days=75), pod_uploaded=True, pod_document_ref="POD-CMR-7910.pdf", status="closed",
    )
    db.add_all([t1, t2, t3, t4, t5])
    await db.flush()

    def _ti(trip, side, cat, desc_txt, amt, curr, rate_str_val, dt, vat="vat_0", cp_name=""):
        a = q_money(amt)
        r = q_rate(rate_str_val)
        return FinanceTripItem(
            tenant_id=tid, trip_card_id=trip.id, side=side, category=cat, description=desc_txt,
            counterparty_name=cp_name, amount_orig=a, currency=curr, exchange_rate_snapshot=r,
            amount_azn=convert_to_azn(a, r), vat_mode=vat, item_date=dt,
        )

    db.add_all([
        # Trip 1 (Good margin ~26%)
        _ti(t1, "revenue", "Daşıma haqqı (Freight)", "Sumqayıt–İstanbul FTL daşıma", "4800", "EUR", "1.830000", t1.trip_date, "vat_0", cp_socar.name),
        _ti(t1, "revenue", "Boşdayanma / Demurrage", "2 gün yükləmə gözləmə haqqı", "300", "EUR", "1.830000", t1.trip_date, "vat_0", cp_socar.name),
        _ti(t1, "cost", "Muzdlu daşıyıcı (Subcontractor)", "Anadolu Trans fraxt alışı", "3450", "EUR", "1.830000", t1.trip_date, "vat_0", cp_anadolu.name),
        _ti(t1, "cost", "Yol / Sərhəd / DOZVOL xərci", "Gürcüstan və Türkiyə keçid rüsumu", "580", "AZN", "1.000000", t1.trip_date, "vat_exempt"),
        # Trip 2 (Domestic 18% VAT, healthy margin ~33%)
        _ti(t2, "revenue", "Daşıma haqqı (Freight)", "Bakı–Qazax daxili paylama", "5400", "AZN", "1.000000", t2.trip_date, "vat_18", cp_azersun.name),
        _ti(t2, "revenue", "Anbar / Terminal xidməti", "4 günlük cross-dock palet saxlama", "850", "AZN", "1.000000", t2.trip_date, "vat_18", cp_azersun.name),
        _ti(t2, "cost", "Yanacaq (Avtopark)", "77-UY-204 dizel sərfiyyatı", "1420", "AZN", "1.000000", t2.trip_date, "vat_18"),
        _ti(t2, "cost", "Sürücü bonusu / Ezamiyyət", "Sürücü reys haqqı və yol xərci", "950", "AZN", "1.000000", t2.trip_date, "vat_exempt"),
        # Trip 3 (Sea FCL USD, margin ~21%)
        _ti(t3, "revenue", "Daşıma haqqı (Freight)", "40HC konteyner dəniz fraxtı", "6200", "USD", "1.700000", t3.trip_date, "vat_0", cp_baku_steel.name),
        _ti(t3, "revenue", "Gömrük brokerliyi", "İxrac bəyannaməsi rəsmiləşdirilməsi", "650", "AZN", "1.000000", t3.trip_date, "vat_18", cp_baku_steel.name),
        _ti(t3, "cost", "Xarici agent xərci", "EuroPort Freight dəniz xətti alışı", "4750", "USD", "1.700000", t3.trip_date, "vat_0", cp_europort.name),
        _ti(t3, "cost", "Liman / Terminal rüsumu", "Poti liman THC xərci", "420", "USD", "1.700000", t3.trip_date, "vat_0"),
        # Trip 4 (LOW MARGIN ALERT: 6.4% — high subcontractor cost + emergency reefer fuel)
        _ti(t4, "revenue", "Daşıma haqqı (Freight)", "Tbilisi–Bakı soyuduculu daşıma", "3100", "AZN", "1.000000", t4.trip_date, "vat_0", cp_azersun.name),
        _ti(t4, "cost", "Muzdlu daşıyıcı (Subcontractor)", "Xəzər Karqo təcili maşın icarəsi", "2650", "AZN", "1.000000", t4.trip_date, "vat_exempt", cp_caspian_sub.name),
        _ti(t4, "cost", "Yol / Sərhəd / DOZVOL xərci", "Qırmızı Körpü gözləmə və soyuducu yanacağı", "250", "AZN", "1.000000", t4.trip_date, "vat_exempt"),
        # Trip 5 (Previous month history for chart)
        _ti(t5, "revenue", "Daşıma haqqı (Freight)", "İstanbul–Bakı polimer xammalı", "5600", "EUR", "1.815000", t5.trip_date, "vat_0", cp_socar.name),
        _ti(t5, "cost", "Yanacaq (Avtopark)", "90-UY-101 beynəlxalq reys yanacağı", "3100", "AZN", "1.000000", t5.trip_date, "vat_exempt"),
        _ti(t5, "cost", "Sürücü bonusu / Ezamiyyət", "Sürücü beynəlxalq reys ödənişi", "1850", "AZN", "1.000000", t5.trip_date, "vat_exempt"),
        _ti(t5, "cost", "Yol / Sərhəd / DOZVOL xərci", "Tranzit icazə və yol rüsumları", "1240", "AZN", "1.000000", t5.trip_date, "vat_exempt"),
    ])

    # 6. Helper to create & post invoices with exact VAT and ledger entries
    async def _mk_inv(
        inv_no, doc_type, cp, trip, issue_dt, due_dt, curr, rate_val, vat_mode, lines_spec,
        eq_status="signed", eq_num="", post_now=True,
    ) -> FinanceInvoice:
        rate = q_rate(rate_val)
        sub_o = ZERO
        vat_o = ZERO
        tot_o = ZERO
        l_objs = []
        for desc_l, qty_l, price_l in lines_spec:
            raw = q_money(q_money(qty_l) * q_money(price_l))
            ls, lv, lt = calculate_vat(raw, vat_mode)
            sub_o = q_money(sub_o + ls)
            vat_o = q_money(vat_o + lv)
            tot_o = q_money(tot_o + lt)
            l_objs.append(
                FinanceInvoiceLine(
                    description=desc_l, quantity=q_money(qty_l), unit_price=q_money(price_l),
                    vat_mode=vat_mode, line_subtotal=ls, line_vat=lv, line_total=lt,
                )
            )
        inv = FinanceInvoice(
            tenant_id=tid, invoice_number=inv_no, doc_type=doc_type,
            counterparty_id=cp.id, counterparty_name=cp.name, counterparty_voen=cp.voen,
            trip_card_id=trip.id if trip else "", shipment_code=trip.shipment_code if trip else "",
            issue_date=issue_dt, due_date=due_dt, currency=curr, exchange_rate_snapshot=rate,
            vat_mode=vat_mode, subtotal_orig=sub_o, vat_amount_orig=vat_o, total_orig=tot_o,
            subtotal_azn=convert_to_azn(sub_o, rate), vat_amount_azn=convert_to_azn(vat_o, rate),
            total_azn=convert_to_azn(tot_o, rate), status="draft", payment_status="unpaid",
            eqaime_series="EQF", eqaime_number=eq_num or inv_no.replace("-", ""), eqaime_status="draft",
            pod_verified=trip.pod_uploaded if trip else True,
            pod_warning="" if (not trip or trip.pod_uploaded) else f"Diqqət: {trip.shipment_code} üçün POD yüklənməyib.",
            created_by="Aynurə Kərimova",
        )
        db.add(inv)
        await db.flush()
        for lo in l_objs:
            lo.invoice_id = inv.id
            db.add(lo)
        await db.flush()
        if post_now:
            await post_invoice(db, inv, "Aynurə Kərimova")
            inv.eqaime_status = eq_status
        return inv

    # Sales Invoices across aging buckets + currencies + VAT modes
    inv_socar_1 = await _mk_inv(
        "INV-2026-101", "sales_invoice", cp_socar, t5, today - timedelta(days=75), today - timedelta(days=55),
        "EUR", "1.815000", "vat_0", [("İstanbul–Bakı beynəlxalq TIR daşınması (0% ƏDV)", "1", "5600")],
        eq_status="signed", eq_num="2609100451",
    )
    inv_socar_2 = await _mk_inv(
        "INV-2026-102", "sales_invoice", cp_socar, t1, today - timedelta(days=45), today - timedelta(days=20),
        "EUR", "1.830000", "vat_0",
        [("Sumqayıt–İstanbul FTL daşıma (0% ƏDV)", "1", "4800"), ("Yükləmə boşdayanma haqqı (2 gün)", "2", "150")],
        eq_status="sent_to_eqaime", eq_num="2610200812",
    )
    inv_azersun = await _mk_inv(
        "INV-2026-103", "sales_invoice", cp_azersun, t2, today - timedelta(days=25), today - timedelta(days=10),
        "AZN", "1.000000", "vat_18",
        [("Bakı–Qazax daxili paylama xidməti (18% ƏDV)", "1", "5400"), ("Anbar cross-dock saxlama (4 gün)", "4", "212.5")],
        eq_status="signed", eq_num="2611150922",
    )
    inv_baku_steel = await _mk_inv(
        "INV-2026-104", "sales_invoice", cp_baku_steel, t3, today - timedelta(days=105), today - timedelta(days=92),
        "USD", "1.700000", "vat_0", [("40HC Dəniz konteyner daşınması (Bakı–Hamburg)", "1", "6200")],
        eq_status="signed", eq_num="2608050114",
    )
    # Draft invoice without POD (shows POD warning!)
    await _mk_inv(
        "INV-2026-105", "sales_invoice", cp_azersun, t4, today - timedelta(days=2), today + timedelta(days=13),
        "AZN", "1.000000", "vat_0", [("Tbilisi–Bakı soyuduculu daşıma", "1", "3100")],
        eq_status="draft", eq_num="2612130990", post_now=False,
    )

    # Vendor Bills (AP)
    bill_anadolu = await _mk_inv(
        "BILL-2026-201", "vendor_bill", cp_anadolu, t1, today - timedelta(days=44), today - timedelta(days=14),
        "EUR", "1.830000", "vat_0", [("Anadolu Trans subpodrat daşıma (Sumqayıt–İstanbul)", "1", "3450")],
        eq_status="approved", eq_num="TR-INV-8812",
    )
    bill_caspian = await _mk_inv(
        "BILL-2026-202", "vendor_bill", cp_caspian_sub, t4, today - timedelta(days=5), today + timedelta(days=5),
        "AZN", "1.000000", "vat_exempt", [("Xəzər Karqo təcili maşın icarəsi (Sadələşdirilmiş vergi)", "1", "2650")],
        eq_status="signed", eq_num="2612100401",
    )
    await _mk_inv(
        "BILL-2026-203", "vendor_bill", cp_europort, t3, today - timedelta(days=12), today + timedelta(days=8),
        "EUR", "1.842000", "vat_0", [("EuroPort Freight dəniz fraxtı və terminal agentliyi", "1", "4150")],
        eq_status="approved", eq_num="DE-2026-441",
    )

    # 7. Multi-Invoice EUR Payment with Realized FX Gain!
    # SOCAR Polymer pays 7,600 EUR @ 1.862000:
    # - 5,600 EUR fully settles inv_socar_1 (booked @ 1.815000) -> FX Gain = 5600 * 0.047 = +263.2000 AZN
    # - 2,000 EUR partially settles inv_socar_2 (booked @ 1.830000) -> FX Gain = 2000 * 0.032 = +64.0000 AZN
    # Total Realized FX Gain = +327.2000 AZN!
    await create_and_post_payment(
        db,
        tenant_id=tid,
        direction="inflow",
        account=acc_abb_eur,
        counterparty_id=cp_socar.id,
        counterparty_name=cp_socar.name,
        payment_date=today - timedelta(days=3),
        amount_orig=Decimal("7600.0000"),
        currency="EUR",
        exchange_rate=q_rate("1.862000"),
        allocations=[
            {"invoice_id": inv_socar_1.id, "allocated_orig": Decimal("5600.0000")},
            {"invoice_id": inv_socar_2.id, "allocated_orig": Decimal("2000.0000")},
        ],
        bank_reference="SWIFT-IBAZ-20261212-881",
        notes="2 fakturanın birgə ödənişi (1 tam + 1 qismən)",
        actor_name="Aynurə Kərimova",
    )

    # Partial AZN payment from Azersun
    await create_and_post_payment(
        db,
        tenant_id=tid,
        direction="inflow",
        account=acc_pasha_azn,
        counterparty_id=cp_azersun.id,
        counterparty_name=cp_azersun.name,
        payment_date=today - timedelta(days=2),
        amount_orig=Decimal("4000.0000"),
        currency="AZN",
        exchange_rate=q_rate("1.000000"),
        allocations=[{"invoice_id": inv_azersun.id, "allocated_orig": Decimal("4000.0000")}],
        bank_reference="PAHA-AZN-44912",
        notes="Qismən daxilolma",
        actor_name="Aynurə Kərimova",
    )

    # Partial Outflow to Anadolu Trans (booked @ 1.830000, paid @ 1.862000 -> FX Loss on AP)
    await create_and_post_payment(
        db,
        tenant_id=tid,
        direction="outflow",
        account=acc_abb_eur,
        counterparty_id=cp_anadolu.id,
        counterparty_name=cp_anadolu.name,
        payment_date=today - timedelta(days=1),
        amount_orig=Decimal("1500.0000"),
        currency="EUR",
        exchange_rate=q_rate("1.862000"),
        allocations=[{"invoice_id": bill_anadolu.id, "allocated_orig": Decimal("1500.0000")}],
        bank_reference="SWIFT-OUT-9921",
        notes="Daşıyıcıya qismən ödəniş",
        actor_name="Aynurə Kərimova",
    )

    # 8. Adjustment Note (Debit Note penalty against carrier for 1-day late delivery)
    dn = FinanceAdjustmentNote(
        tenant_id=tid,
        note_number="DN-2026-001",
        note_type="debit_note",
        counterparty_id=cp_caspian_sub.id,
        counterparty_name=cp_caspian_sub.name,
        invoice_id=bill_caspian.id,
        invoice_number=bill_caspian.invoice_number,
        reason_category="delay_penalty",
        reason_text="Soyuducu temperatur rejiminin pozulması və 1 gün gecikmə cəriməsi",
        issue_date=today - timedelta(days=2),
        amount_orig=Decimal("250.0000"),
        currency="AZN",
        exchange_rate_snapshot=q_rate("1.000000"),
        amount_azn=Decimal("250.0000"),
        status="draft",
        created_by="Elşən Məmmədov",
    )
    db.add(dn)
    await db.flush()
    await post_adjustment_note(db, dn, "Elşən Məmmədov", cp_caspian_sub.counterparty_type)

    # 9. Payment Calendar Items (designed so a large upcoming tax + salary + fuel outflow highlights Cash Gap awareness)
    cal_rows = [
        (today + timedelta(days=3), "outflow", "fuel", "SOCAR Petrol aylıq yanacaq kartı ödənişi", "SOCAR Petroleum", "14500", "AZN"),
        (today + timedelta(days=5), "outflow", "tax", "Aylıq ƏDV və Mənfəət vergisi ödənişi (Dövlət Vergi Xidməti)", "DVX", "18200", "AZN"),
        (today + timedelta(days=7), "outflow", "rent", "Bakı Logistika Terminalı ofis və anbar icarəsi", "Abşeron Logistika Mərkəzi", "12800", "AZN"),
        (today + timedelta(days=10), "outflow", "salary", "Dekabr ayı əməkhaqqı və sürücü hesablaşmaları fondu", "Şirkət Heyəti", "36000", "AZN"),
        (today + timedelta(days=14), "inflow", "customer_receipt", "Yeni müqavilə üzrə avans daxilolması", "SOCAR Polymer MMC", "22000", "AZN"),
    ]
    for pdate, dirc, cat, title_c, cp_c, amt_c, curr_c in cal_rows:
        db.add(
            FinancePaymentCalendarItem(
                tenant_id=tid, planned_date=pdate, direction=dirc, category=cat,
                title=title_c, counterparty_name=cp_c, amount_orig=q_money(amt_c),
                currency=curr_c, amount_azn=q_money(amt_c), status="planned",
            )
        )

    # 10. Fleet Expenses (Own Vehicles — fuel norm vs actual variance + repair + insurance + fine)
    f1_norm, f1_var = compute_fuel_variance("2150", "30.0", "695")  # 645L norm vs 695L actual (+50L overrun!)
    f2_norm, f2_var = compute_fuel_variance("1180", "28.0", "324")  # 330.4L norm vs 324L actual (-6.4L economy)
    db.add_all([
        FinanceFleetExpense(
            tenant_id=tid, vehicle_plate="90-UY-101", vehicle_label="Mercedes-Benz Actros 1845",
            trip_card_id=t1.id, shipment_code=t1.shipment_code, category="fuel",
            description="Sumqayıt–İstanbul dizel yanacağı (SOCAR / Opet)", expense_date=today - timedelta(days=12),
            km_driven=Decimal("2150.0000"), fuel_norm_l_100km=Decimal("30.0000"),
            fuel_liters_norm=f1_norm, fuel_liters_actual=Decimal("695.0000"), fuel_variance_liters=f1_var,
            amount_orig=Decimal("1390.0000"), currency="AZN", exchange_rate_snapshot=q_rate("1.000000"), amount_azn=Decimal("1390.0000"),
        ),
        FinanceFleetExpense(
            tenant_id=tid, vehicle_plate="77-UY-204", vehicle_label="Volvo FH16 540",
            trip_card_id=t2.id, shipment_code=t2.shipment_code, category="fuel",
            description="Bakı–Qazax daxili reys dizel yanacağı", expense_date=today - timedelta(days=9),
            km_driven=Decimal("1180.0000"), fuel_norm_l_100km=Decimal("28.0000"),
            fuel_liters_norm=f2_norm, fuel_liters_actual=Decimal("324.0000"), fuel_variance_liters=f2_var,
            amount_orig=Decimal("648.0000"), currency="AZN", exchange_rate_snapshot=q_rate("1.000000"), amount_azn=Decimal("648.0000"),
        ),
        FinanceFleetExpense(
            tenant_id=tid, vehicle_plate="90-UY-101", vehicle_label="Mercedes-Benz Actros 1845",
            category="repair", description="Əyləc qəlibləri və yağ/filtr dəyişimi (Planlı servis)",
            expense_date=today - timedelta(days=6), amount_orig=Decimal("1120.0000"), currency="AZN",
            exchange_rate_snapshot=q_rate("1.000000"), amount_azn=Decimal("1120.0000"),
        ),
        FinanceFleetExpense(
            tenant_id=tid, vehicle_plate="99-UY-315", vehicle_label="MAN TGX 18.510 Refrijerator",
            category="insurance", description="İcbari + KASKO + Yaşıl Kart beynəlxalq sığorta",
            expense_date=today - timedelta(days=4), amount_orig=Decimal("1480.0000"), currency="AZN",
            exchange_rate_snapshot=q_rate("1.000000"), amount_azn=Decimal("1480.0000"),
        ),
        FinanceFleetExpense(
            tenant_id=tid, vehicle_plate="77-UY-204", vehicle_label="Volvo FH16 540",
            category="fine", description="Yol polisi sürət həddi cəriməsi (Gəncə magistralı)",
            expense_date=today - timedelta(days=3), amount_orig=Decimal("100.0000"), currency="AZN",
            exchange_rate_snapshot=q_rate("1.000000"), amount_azn=Decimal("100.0000"),
        ),
    ])

    # 11. Driver Settlements
    s1_base, s1_net = compute_driver_settlement("per_trip", 4, "5400", "82", "18500", "450", "320", "0")
    s2_base, s2_net = compute_driver_settlement("per_km", 6, "3850", "96", "14200", "0.35", "200", "100")
    s3_base, s3_net = compute_driver_settlement("percent_freight", 3, "2900", "54", "16000", "10", "250", "50")
    period_str = today.strftime("%Y-%m")
    db.add_all([
        FinanceDriverSettlement(
            tenant_id=tid, driver_name="Rəşad Əliyev", vehicle_plate="90-UY-101", period_label=period_str,
            calc_basis="per_trip", trips_count=4, total_km=Decimal("5400.0000"), total_tons=Decimal("82.0000"),
            freight_base_azn=Decimal("18500.0000"), rate_value=Decimal("450.0000"),
            base_earnings_azn=s1_base, per_diem_advance_azn=Decimal("320.0000"), fine_deductions_azn=ZERO,
            net_payable_azn=s1_net, status="approved", notes="Beynəlxalq TIR reysləri (4 × 450 AZN + ezamiyyət)",
        ),
        FinanceDriverSettlement(
            tenant_id=tid, driver_name="Elvin Hüseynov", vehicle_plate="77-UY-204", period_label=period_str,
            calc_basis="per_km", trips_count=6, total_km=Decimal("3850.0000"), total_tons=Decimal("96.0000"),
            freight_base_azn=Decimal("14200.0000"), rate_value=Decimal("0.3500"),
            base_earnings_azn=s2_base, per_diem_advance_azn=Decimal("200.0000"), fine_deductions_azn=Decimal("100.0000"),
            net_payable_azn=s2_net, status="calculated", notes="Yürüş əsaslı (0.35 AZN/km) — 100 AZN yol cəriməsi çıxılıb",
        ),
        FinanceDriverSettlement(
            tenant_id=tid, driver_name="Tural Qasımov", vehicle_plate="99-UY-315", period_label=period_str,
            calc_basis="percent_freight", trips_count=3, total_km=Decimal("2900.0000"), total_tons=Decimal("54.0000"),
            freight_base_azn=Decimal("16000.0000"), rate_value=Decimal("10.0000"),
            base_earnings_azn=s3_base, per_diem_advance_azn=Decimal("250.0000"), fine_deductions_azn=Decimal("50.0000"),
            net_payable_azn=s3_net, status="paid", notes="Fraxtın 10%-i + ezamiyyət − 50 AZN cərimə",
        ),
    ])

    db.add(
        FinanceAuditLog(
            tenant_id=tid,
            actor_name="Sistem",
            actor_role="finance_admin",
            action="SYSTEM_INIT",
            entity_type="Maliyyə Servisi",
            entity_ref="03-finance",
            summary="Servis 3: Maliyyə (1C uyğun mühasibatlıq, e-Qaimə, FX, AR/AP, Avtopark) ilkin məlumatlarla işə salındı.",
        )
    )
    await db.commit()
