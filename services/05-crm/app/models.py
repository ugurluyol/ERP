from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, schema_args
from app.decimal_utils import ExactMoney, ZERO


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class CrmAccount(Base):
    """B2B / B2C Logistics Customer Master (Company, 10-digit VÖEN, Tier, Credit Limit, Primary Lanes)."""

    __tablename__ = "crm_accounts"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    account_code: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    company_name: Mapped[str] = mapped_column(String(200), index=True, nullable=False)
    voen: Mapped[str] = mapped_column(String(20), default="")
    industry: Mapped[str] = mapped_column(String(80), default="İstehsal / Sənaye")
    tier: Mapped[str] = mapped_column(String(24), default="B-Orta")  # VIP | A-Korporativ | B-Orta | Yeni
    status: Mapped[str] = mapped_column(String(24), default="active")  # lead | active | churn_risk | inactive
    country: Mapped[str] = mapped_column(String(64), default="Azərbaycan")
    city: Mapped[str] = mapped_column(String(80), default="Bakı")
    primary_lanes: Mapped[str] = mapped_column(String(220), default="İstanbul → Bakı")
    preferred_mode: Mapped[str] = mapped_column(String(32), default="road")  # road|sea_fcl|sea_lcl|air|rail
    credit_limit_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=Decimal("15000.0000"))
    payment_term_days: Mapped[int] = mapped_column(Integer, default=15)

    contact_name: Mapped[str] = mapped_column(String(140), default="")
    contact_title: Mapped[str] = mapped_column(String(100), default="Logistika Meneceri")
    contact_phone: Mapped[str] = mapped_column(String(48), default="")
    contact_whatsapp: Mapped[str] = mapped_column(String(48), default="")
    contact_email: Mapped[str] = mapped_column(String(140), default="")
    instagram_handle: Mapped[str] = mapped_column(String(80), default="")

    owner_name: Mapped[str] = mapped_column(String(120), default="Kamran Vəliyev")
    source_channel: Mapped[str] = mapped_column(String(32), default="direct")  # whatsapp|instagram|facebook|linkedin|web|referral|direct
    nps_score: Mapped[int] = mapped_column(Integer, default=9)
    finance_synced: Mapped[bool] = mapped_column(Boolean, default=False)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class CrmDeal(Base):
    """Logistics Sales Pipeline / Opportunity (Kanban Stage, Route, Mode, Weight/CBM, Sell vs Est. Buy, Margin)."""

    __tablename__ = "crm_deals"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    deal_code: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(220), nullable=False)
    account_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    customer_name: Mapped[str] = mapped_column(String(200), nullable=False)

    stage: Mapped[str] = mapped_column(String(32), index=True, default="lead")  # lead|qualified|quote_sent|negotiation|won|lost
    source_channel: Mapped[str] = mapped_column(String(32), default="whatsapp")  # whatsapp|instagram|facebook|telegram|linkedin|web|call
    owner_name: Mapped[str] = mapped_column(String(120), default="Kamran Vəliyev")

    origin: Mapped[str] = mapped_column(String(120), default="İstanbul, Türkiyə")
    destination: Mapped[str] = mapped_column(String(120), default="Bakı, Azərbaycan")
    transport_mode: Mapped[str] = mapped_column(String(24), default="road")  # road|sea_fcl|sea_lcl|air|rail
    incoterms: Mapped[str] = mapped_column(String(16), default="DAP")
    cargo_description: Mapped[str] = mapped_column(String(220), default="Kommersiya yükü")
    weight_kg: Mapped[Decimal] = mapped_column(ExactMoney, default=Decimal("18000.0000"))
    volume_cbm: Mapped[Decimal] = mapped_column(ExactMoney, default=Decimal("68.0000"))

    currency: Mapped[str] = mapped_column(String(10), default="USD")
    sell_price_orig: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    est_buy_cost_orig: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    sell_price_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    est_profit_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    margin_pct: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)

    probability_pct: Mapped[int] = mapped_column(Integer, default=40)
    expected_close_date: Mapped[date] = mapped_column(Date, default=date.today)
    lost_reason: Mapped[str] = mapped_column(String(220), default="")
    converted_shipment_code: Mapped[str] = mapped_column(String(48), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class CrmQuote(Base):
    """Commercial Logistics Quote / Rate Proposal (Multi-line Freight + Customs + Insurance + Terminal, Incoterms)."""

    __tablename__ = "crm_quotes"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    quote_number: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    deal_id: Mapped[str] = mapped_column(String(64), default="")
    account_id: Mapped[str] = mapped_column(String(64), default="")
    customer_name: Mapped[str] = mapped_column(String(200), nullable=False)
    route_label: Mapped[str] = mapped_column(String(200), nullable=False)
    transport_mode: Mapped[str] = mapped_column(String(24), default="road")
    incoterms: Mapped[str] = mapped_column(String(16), default="DAP")
    transit_days: Mapped[int] = mapped_column(Integer, default=5)
    currency: Mapped[str] = mapped_column(String(10), default="USD")

    lines: Mapped[list] = mapped_column(JSON, default=list)  # [{description, buy_price, sell_price}]
    total_buy_orig: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    total_sell_orig: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    total_sell_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    margin_pct: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)

    valid_until: Mapped[date] = mapped_column(Date, default=date.today)
    status: Mapped[str] = mapped_column(String(24), default="draft")  # draft|sent|accepted|rejected|expired
    prepared_by: Mapped[str] = mapped_column(String(120), default="Kamran Vəliyev")
    terms_text: Mapped[str] = mapped_column(Text, default="Yükləmə/boşaltma üçün 24 saat pulsuz vaxt verilir. Sonrakı hər gün üçün 150 USD boşdayanma tətbiq olunur.")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class CrmSocialThread(Base):
    """Omnichannel Social Media Inbox (WhatsApp, Instagram DM, Facebook, Telegram, LinkedIn, Web Chat)."""

    __tablename__ = "crm_social_threads"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    channel: Mapped[str] = mapped_column(String(24), index=True, default="whatsapp")  # whatsapp|instagram|facebook|telegram|linkedin|web
    sender_name: Mapped[str] = mapped_column(String(160), nullable=False)
    sender_handle: Mapped[str] = mapped_column(String(120), default="")
    company_hint: Mapped[str] = mapped_column(String(180), default="")
    route_interest: Mapped[str] = mapped_column(String(180), default="")
    status: Mapped[str] = mapped_column(String(24), default="new")  # new|in_progress|converted|closed
    assigned_to: Mapped[str] = mapped_column(String(120), default="Leyla Həsənli")
    unread_count: Mapped[int] = mapped_column(Integer, default=1)
    converted_deal_id: Mapped[str] = mapped_column(String(64), default="")
    messages: Mapped[list] = mapped_column(JSON, default=list)  # [{sender, direction: in|out, text, sent_at}]
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class CrmSocialCampaign(Base):
    """Social Media Marketing Campaigns & Content Calendar with CPL & ROI calculation."""

    __tablename__ = "crm_social_campaigns"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    platform: Mapped[str] = mapped_column(String(32), default="instagram")  # instagram|facebook|linkedin|whatsapp|google_ads|tiktok
    target_corridor: Mapped[str] = mapped_column(String(140), default="Türkiyə → Bakı")
    start_date: Mapped[date] = mapped_column(Date, default=date.today)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    budget_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=Decimal("1000.0000"))
    spent_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    leads_generated: Mapped[int] = mapped_column(Integer, default=0)
    deals_won: Mapped[int] = mapped_column(Integer, default=0)
    revenue_azn: Mapped[Decimal] = mapped_column(ExactMoney, default=ZERO)
    status: Mapped[str] = mapped_column(String(24), default="active")  # planned|active|paused|completed
    post_caption: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class CrmActivity(Base):
    """Sales Follow-ups (Calls, Meetings, WhatsApp, Emails) & Customer Support/NPS Tickets."""

    __tablename__ = "crm_activities"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    record_kind: Mapped[str] = mapped_column(String(24), default="activity")  # activity | ticket
    activity_type: Mapped[str] = mapped_column(String(32), default="call")  # call|meeting|whatsapp|email|complaint|rate_inquiry
    subject: Mapped[str] = mapped_column(String(220), nullable=False)
    customer_name: Mapped[str] = mapped_column(String(180), default="")
    deal_code: Mapped[str] = mapped_column(String(40), default="")
    owner_name: Mapped[str] = mapped_column(String(120), default="Kamran Vəliyev")
    due_date: Mapped[date] = mapped_column(Date, default=date.today)
    priority: Mapped[str] = mapped_column(String(16), default="medium")  # low|medium|high|urgent
    status: Mapped[str] = mapped_column(String(24), default="open")  # open|done|escalated
    outcome_notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class CrmAuditLog(Base):
    """Immutable CRM Audit Log (also pushed to central 00-admin)."""

    __tablename__ = "crm_audit_logs"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    actor_name: Mapped[str] = mapped_column(String(120), default="Kamran Vəliyev")
    actor_role: Mapped[str] = mapped_column(String(40), default="sales_manager")
    action: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_ref: Mapped[str] = mapped_column(String(120), default="")
    summary: Mapped[str] = mapped_column(String(400), nullable=False)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
