from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, schema_args
from app.decimal_utils import ExactMoney, ExactRate, ONE, ZERO


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class FinanceSettings(Base):
    """Company-wide finance configuration: base currency (AZN), low margin threshold, POD invoice policy."""

    __tablename__ = "finance_settings"
    __table_args__ = schema_args()

    tenant_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    company_name: Mapped[str] = mapped_column(String(160), default="UYOL Logistics MMC")
    company_voen: Mapped[str] = mapped_column(String(20), default="1405982311")
    base_currency: Mapped[str] = mapped_column(String(10), default="AZN")
    low_margin_threshold_pct: Mapped[Decimal] = mapped_column(ExactMoney, default=Decimal("12.0000"))
    pod_invoice_policy: Mapped[str] = mapped_column(String(16), default="warn")  # warn | block | none
    default_fuel_norm_l_100km: Mapped[Decimal] = mapped_column(ExactMoney, default=Decimal("30.0000"))
    monthly_fixed_overhead_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=Decimal("8500.0000"))
    customs_brokerage_revenue_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class FinanceExchangeRate(Base):
    """Historical exchange rates table (AZN base currency) supporting CBAR / Live API / manual entry."""

    __tablename__ = "finance_exchange_rates"
    __table_args__ = (
        UniqueConstraint("tenant_id", "rate_date", "currency_code", name="uq_fin_rate_date_curr"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    rate_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    currency_code: Mapped[str] = mapped_column(String(10), index=True, nullable=False)  # AZN, USD, EUR, RUB, TRY, GBP
    rate_to_azn: Mapped[Decimal] = mapped_column(ExactRate, nullable=False)  # 1 unit of currency_code in AZN
    source: Mapped[str] = mapped_column(String(32), default="cbar")  # cbar | live_api | manual
    notes: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinanceCounterparty(Base):
    """Unified counterparty master (Customer, Carrier, Foreign Agent, Supplier) with 1C sync fields."""

    __tablename__ = "finance_counterparties"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    code: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    counterparty_type: Mapped[str] = mapped_column(String(32), default="customer")  # customer|carrier|foreign_agent|supplier
    voen: Mapped[str] = mapped_column(String(20), default="")  # 10-digit Azerbaijan Tax ID (VÖEN)
    tax_regime: Mapped[str] = mapped_column(String(32), default="vat_payer")  # vat_payer|simplified|non_resident
    country: Mapped[str] = mapped_column(String(64), default="Azərbaycan")
    default_currency: Mapped[str] = mapped_column(String(10), default="AZN")
    payment_term_days: Mapped[int] = mapped_column(Integer, default=15)
    bank_iban: Mapped[str] = mapped_column(String(64), default="")
    contact_email: Mapped[str] = mapped_column(String(140), default="")
    contact_phone: Mapped[str] = mapped_column(String(48), default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    # 1C Sync Readiness
    external_1c_id: Mapped[str] = mapped_column(String(80), default="")
    sync_status: Mapped[str] = mapped_column(String(20), default="pending")  # pending|synced|error
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinanceTripCard(Base):
    """Module 1: Job Costing & Trip P&L financial card linked via service API to 01-logistics shipment."""

    __tablename__ = "finance_trip_cards"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    is_intercompany: Mapped[bool] = mapped_column(Boolean, default=False)
    counter_company_id: Mapped[str] = mapped_column(String(64), default="")
    shipment_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    shipment_code: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    route_label: Mapped[str] = mapped_column(String(200), nullable=False)
    transport_mode: Mapped[str] = mapped_column(String(24), default="road")
    is_international: Mapped[bool] = mapped_column(Boolean, default=True)

    customer_counterparty_id: Mapped[str] = mapped_column(String(64), default="")
    customer_name: Mapped[str] = mapped_column(String(180), default="")
    carrier_counterparty_id: Mapped[str] = mapped_column(String(64), default="")
    carrier_name: Mapped[str] = mapped_column(String(180), default="UYOL Parkı")

    vehicle_id: Mapped[str] = mapped_column(String(64), default="")
    vehicle_plate: Mapped[str] = mapped_column(String(48), default="")
    driver_name: Mapped[str] = mapped_column(String(140), default="")

    # Multi-company / Holding / Cash-desk split, Partner-truck profit share & Manager commission
    company_entity: Mapped[str] = mapped_column(String(100), default="UYOL Logistics MMC")
    ownership_kind: Mapped[str] = mapped_column(String(20), default="oz")  # oz | ortaq | kenar
    partner_share_pct: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    manager_name: Mapped[str] = mapped_column(String(120), default="")
    manager_commission_pct: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)

    trip_date: Mapped[date] = mapped_column(Date, default=date.today)
    pod_uploaded: Mapped[bool] = mapped_column(Boolean, default=False)
    pod_document_ref: Mapped[str] = mapped_column(String(160), default="")
    status: Mapped[str] = mapped_column(String(24), default="open")  # open|closed
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinanceTripItem(Base):
    """Revenue & Cost line items on a Trip Card (Job Costing) with 1C sync fields."""

    __tablename__ = "finance_trip_items"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    trip_card_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("finance_trip_cards.id", ondelete="CASCADE"), index=True, nullable=False
    )
    side: Mapped[str] = mapped_column(String(16), nullable=False)  # revenue | cost
    category: Mapped[str] = mapped_column(String(64), nullable=False)
    description: Mapped[str] = mapped_column(String(260), nullable=False)
    counterparty_id: Mapped[str] = mapped_column(String(64), default="")
    counterparty_name: Mapped[str] = mapped_column(String(180), default="")

    amount_orig: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    currency: Mapped[str] = mapped_column(String(10), default="AZN")
    exchange_rate_snapshot: Mapped[Decimal] = mapped_column(ExactRate, nullable=False, default=ONE)
    amount_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    vat_mode: Mapped[str] = mapped_column(String(20), default="vat_0")  # vat_0 | vat_18 | vat_exempt
    item_date: Mapped[date] = mapped_column(Date, default=date.today)

    # 1C Sync Readiness (cost_items)
    external_1c_id: Mapped[str] = mapped_column(String(80), default="")
    sync_status: Mapped[str] = mapped_column(String(20), default="pending")
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinanceInvoice(Base):
    """Module 3: Sales Invoices, Service Acts, Vendor Bills + Azerbaijan VAT & e-Qaimə workflow + 1C sync."""

    __tablename__ = "finance_invoices"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    is_intercompany: Mapped[bool] = mapped_column(Boolean, default=False)
    counter_company_id: Mapped[str] = mapped_column(String(64), default="")
    invoice_number: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    doc_type: Mapped[str] = mapped_column(String(24), default="sales_invoice")  # sales_invoice|vendor_bill|service_act

    counterparty_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    counterparty_name: Mapped[str] = mapped_column(String(200), default="")
    counterparty_voen: Mapped[str] = mapped_column(String(20), default="")

    trip_card_id: Mapped[str] = mapped_column(String(64), default="")
    shipment_code: Mapped[str] = mapped_column(String(48), default="")

    issue_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    due_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    cmr_submitted_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    payment_term_days_after_cmr: Mapped[int] = mapped_column(Integer, default=0)
    groupage_split_label: Mapped[str] = mapped_column(String(140), default="")

    currency: Mapped[str] = mapped_column(String(10), default="AZN")
    exchange_rate_snapshot: Mapped[Decimal] = mapped_column(ExactRate, nullable=False, default=ONE)
    vat_mode: Mapped[str] = mapped_column(String(20), default="vat_0")  # vat_0 | vat_18 | vat_exempt

    subtotal_orig: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    vat_amount_orig: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    total_orig: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)

    subtotal_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    vat_amount_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    total_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)

    paid_orig: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    paid_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)

    status: Mapped[str] = mapped_column(String(20), default="draft")  # draft | posted | cancelled
    payment_status: Mapped[str] = mapped_column(String(24), default="unpaid")  # unpaid | partially_paid | paid

    # Azerbaijan e-Qaimə (e-taxes.gov.az readiness)
    eqaime_series: Mapped[str] = mapped_column(String(16), default="EQF")
    eqaime_number: Mapped[str] = mapped_column(String(40), default="")
    eqaime_status: Mapped[str] = mapped_column(String(24), default="draft")  # draft|approved|sent_to_eqaime|signed|cancelled

    pod_verified: Mapped[bool] = mapped_column(Boolean, default=True)
    pod_warning: Mapped[str] = mapped_column(String(240), default="")

    ledger_entry_id: Mapped[str] = mapped_column(String(64), default="")
    storno_entry_id: Mapped[str] = mapped_column(String(64), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")

    # 1C Sync Readiness
    external_1c_id: Mapped[str] = mapped_column(String(80), default="")
    sync_status: Mapped[str] = mapped_column(String(20), default="pending")
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinanceInvoiceLine(Base):
    """Line items belonging to an Invoice / Vendor Bill / Service Act."""

    __tablename__ = "finance_invoice_lines"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    invoice_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("finance_invoices.id", ondelete="CASCADE"), index=True, nullable=False
    )
    description: Mapped[str] = mapped_column(String(260), nullable=False)
    quantity: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=Decimal("1.0000"))
    unit_price: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    vat_mode: Mapped[str] = mapped_column(String(20), default="vat_0")
    line_subtotal: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    line_vat: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    line_total: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)


class FinanceAdjustmentNote(Base):
    """Module 2: Claims, Penalties, Credit Notes & Debit Notes adjusting counterparty balance."""

    __tablename__ = "finance_adjustment_notes"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    note_number: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    note_type: Mapped[str] = mapped_column(String(20), nullable=False)  # credit_note | debit_note
    counterparty_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    counterparty_name: Mapped[str] = mapped_column(String(200), default="")
    invoice_id: Mapped[str] = mapped_column(String(64), default="")
    invoice_number: Mapped[str] = mapped_column(String(48), default="")
    reason_category: Mapped[str] = mapped_column(String(40), default="delay_penalty")  # delay_penalty|cargo_damage|price_adjustment|other
    reason_text: Mapped[str] = mapped_column(String(300), nullable=False)
    issue_date: Mapped[date] = mapped_column(Date, default=date.today)

    amount_orig: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    currency: Mapped[str] = mapped_column(String(10), default="AZN")
    exchange_rate_snapshot: Mapped[Decimal] = mapped_column(ExactRate, nullable=False, default=ONE)
    amount_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)

    status: Mapped[str] = mapped_column(String(20), default="draft")  # draft | posted | cancelled
    ledger_entry_id: Mapped[str] = mapped_column(String(64), default="")
    created_by: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinanceTreasuryAccount(Base):
    """Module 5: Company Bank Accounts (AZN/USD/EUR) & Cash Registers with real-time balances."""

    __tablename__ = "finance_treasury_accounts"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    account_type: Mapped[str] = mapped_column(String(16), default="bank")  # bank | cash
    bank_name: Mapped[str] = mapped_column(String(140), default="")
    iban: Mapped[str] = mapped_column(String(64), default="")
    currency: Mapped[str] = mapped_column(String(10), default="AZN")
    opening_balance: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    current_balance: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinancePayment(Base):
    """Module 5: Bank & Cash Payments (Inflow / Outflow) with 1C sync and immutability."""

    __tablename__ = "finance_payments"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    payment_number: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    direction: Mapped[str] = mapped_column(String(16), nullable=False)  # inflow | outflow
    account_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    account_name: Mapped[str] = mapped_column(String(160), default="")
    counterparty_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    counterparty_name: Mapped[str] = mapped_column(String(200), default="")
    payment_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)

    amount_orig: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    currency: Mapped[str] = mapped_column(String(10), default="AZN")
    exchange_rate_snapshot: Mapped[Decimal] = mapped_column(ExactRate, nullable=False, default=ONE)
    amount_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    realized_fx_diff_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)

    status: Mapped[str] = mapped_column(String(20), default="posted")  # posted | cancelled
    bank_reference: Mapped[str] = mapped_column(String(120), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    ledger_entry_id: Mapped[str] = mapped_column(String(64), default="")
    storno_entry_id: Mapped[str] = mapped_column(String(64), default="")
    created_by: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")

    # 1C Sync Readiness
    external_1c_id: Mapped[str] = mapped_column(String(80), default="")
    sync_status: Mapped[str] = mapped_column(String(20), default="pending")
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinancePaymentAllocation(Base):
    """Module 5: Many-to-many allocation linking one Payment across multiple Invoices (partial/full + FX diff)."""

    __tablename__ = "finance_payment_allocations"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    payment_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("finance_payments.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    invoice_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("finance_invoices.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    invoice_number: Mapped[str] = mapped_column(String(48), default="")
    allocated_orig: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    allocated_azn_at_payment: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    allocated_azn_at_invoice: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    realized_fx_diff_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinancePaymentCalendarItem(Base):
    """Module 5: Planned inflows/outflows for Payment Calendar & Cash Gap warning."""

    __tablename__ = "finance_payment_calendar"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    planned_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    direction: Mapped[str] = mapped_column(String(16), nullable=False)  # inflow | outflow
    category: Mapped[str] = mapped_column(String(40), default="carrier")  # customer_receipt|carrier|fuel|rent|tax|salary|other
    title: Mapped[str] = mapped_column(String(220), nullable=False)
    counterparty_name: Mapped[str] = mapped_column(String(180), default="")
    amount_orig: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    currency: Mapped[str] = mapped_column(String(10), default="AZN")
    amount_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    status: Mapped[str] = mapped_column(String(20), default="planned")  # planned | paid | overdue
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinanceLedgerEntry(Base):
    """Immutable Double-Entry Accounting Journal Header. Never deleted; reversed via storno."""

    __tablename__ = "finance_ledger_entries"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    entry_number: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    entry_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    source_type: Mapped[str] = mapped_column(String(32), nullable=False)  # invoice|payment|adjustment_note|storno|fleet
    source_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    reversed_entry_id: Mapped[str] = mapped_column(String(64), default="")
    description: Mapped[str] = mapped_column(String(320), nullable=False)
    total_debit_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    total_credit_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    created_by: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinanceLedgerLine(Base):
    """Immutable Double-Entry Journal Line (Debit / Credit in AZN)."""

    __tablename__ = "finance_ledger_lines"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    entry_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("finance_ledger_entries.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    account_code: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    account_name: Mapped[str] = mapped_column(String(140), nullable=False)
    counterparty_id: Mapped[str] = mapped_column(String(64), default="")
    debit_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    credit_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    memo: Mapped[str] = mapped_column(String(240), default="")


class FinanceFleetExpense(Base):
    """Module 6: Own Fleet Expenses — fuel (norm vs actual variance), repair, parts, inspection, insurance, fines."""

    __tablename__ = "finance_fleet_expenses"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    vehicle_id: Mapped[str] = mapped_column(String(64), default="")
    vehicle_plate: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    vehicle_label: Mapped[str] = mapped_column(String(140), default="")
    trip_card_id: Mapped[str] = mapped_column(String(64), default="")
    shipment_code: Mapped[str] = mapped_column(String(48), default="")
    category: Mapped[str] = mapped_column(String(32), default="fuel")  # fuel|repair|parts|inspection|insurance|fine|toll
    description: Mapped[str] = mapped_column(String(260), nullable=False)
    expense_date: Mapped[date] = mapped_column(Date, index=True, default=date.today)

    km_driven: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    fuel_norm_l_100km: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=Decimal("30.0000"))
    fuel_liters_norm: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    fuel_liters_actual: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    fuel_variance_liters: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)

    amount_orig: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    currency: Mapped[str] = mapped_column(String(10), default="AZN")
    exchange_rate_snapshot: Mapped[Decimal] = mapped_column(ExactRate, nullable=False, default=ONE)
    amount_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinanceDriverSettlement(Base):
    """Module 6: Driver Settlement Sheet — trips/km/tonnage/% freight earnings + per diem advances - fine deductions."""

    __tablename__ = "finance_driver_settlements"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    driver_name: Mapped[str] = mapped_column(String(140), index=True, nullable=False)
    vehicle_plate: Mapped[str] = mapped_column(String(48), default="")
    period_label: Mapped[str] = mapped_column(String(40), nullable=False)  # e.g. "2026-12"
    calc_basis: Mapped[str] = mapped_column(String(24), default="per_trip")  # per_trip|per_km|per_ton|percent_freight

    trips_count: Mapped[int] = mapped_column(Integer, default=0)
    total_km: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    total_tons: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    freight_base_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    rate_value: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)

    base_earnings_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    per_diem_advance_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    fine_deductions_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    net_payable_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)

    status: Mapped[str] = mapped_column(String(20), default="calculated")  # calculated | approved | paid
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinanceOneCSyncLog(Base):
    """Module 7: 1C:Enterprise Sync Logs (OData JSON / EnterpriseData XML)."""

    __tablename__ = "finance_1c_sync_logs"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    entity_type: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_count: Mapped[int] = mapped_column(Integer, default=0)
    direction: Mapped[str] = mapped_column(String(16), default="export")  # export | import
    payload_format: Mapped[str] = mapped_column(String(32), default="odata_json")
    status: Mapped[str] = mapped_column(String(20), default="success")  # success | error
    message: Mapped[str] = mapped_column(String(400), default="")
    sample_payload: Mapped[str] = mapped_column(Text, default="")
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinanceIntercompanyEntry(Base):
    """
    Internal fleet lease / subcontracting between sister Legal Entities of the same Holding.
    - Shown as revenue for `owner_company_id` (fleet owner) when viewed alone.
    - Shown as cost for `operating_company_id` (trip seller) when viewed alone.
    - Automatically eliminated in Holding consolidated P&L so internal profit is never double-counted.
    """

    __tablename__ = "finance_intercompany_entries"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    trip_code: Mapped[str] = mapped_column(String(64), index=True, default="")
    vehicle_plate: Mapped[str] = mapped_column(String(64), default="")
    owner_company_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    owner_company_name: Mapped[str] = mapped_column(String(160), default="")
    operating_company_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    operating_company_name: Mapped[str] = mapped_column(String(160), default="")
    entry_date: Mapped[date] = mapped_column(Date, index=True, default=date.today)
    entry_type: Mapped[str] = mapped_column(String(32), default="fleet_lease")  # fleet_lease | subcontract | transfer
    amount_orig: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    currency: Mapped[str] = mapped_column(String(10), default="AZN")
    amount_azn: Mapped[Decimal] = mapped_column(ExactMoney, nullable=False, default=ZERO)
    description: Mapped[str] = mapped_column(String(280), default="")
    created_by: Mapped[str] = mapped_column(String(120), default="Sistem")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class FinanceAuditLog(Base):
    """Immutable Audit Log for every finance document creation, approval, status change, and payment allocation."""

    __tablename__ = "finance_audit_logs"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    actor_name: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    actor_role: Mapped[str] = mapped_column(String(40), default="finance_admin")
    action: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_ref: Mapped[str] = mapped_column(String(120), default="")
    summary: Mapped[str] = mapped_column(String(400), nullable=False)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
