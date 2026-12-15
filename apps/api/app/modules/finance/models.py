from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import DateTime, Float, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.kernel.database import Base, module_table_args


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Invoice(Base):
    """AR (Customer) and AP (Carrier/Agent) Invoices with automated tariff audit & multi-currency."""

    __tablename__ = "finance_invoices"
    __table_args__ = module_table_args("finance")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    invoice_number: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    invoice_type: Mapped[str] = mapped_column(String(16), default="AR")  # AR (Customer) | AP (Carrier/Vendor)
    shipment_code: Mapped[str] = mapped_column(String(40), index=True, default="")
    counterparty_name: Mapped[str] = mapped_column(String(160), nullable=False)
    amount: Mapped[float] = mapped_column(Float, default=0.0)
    contracted_amount: Mapped[float] = mapped_column(Float, default=0.0)  # For AP invoice audit
    paid_amount: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(10), default="USD")
    fx_rate_to_azn: Mapped[float] = mapped_column(Float, default=1.70)
    due_date: Mapped[str] = mapped_column(String(32), default="2027-01-15")
    status: Mapped[str] = mapped_column(String(24), default="draft")  # draft|sent|partially_paid|paid|overdue|audit_flagged
    audit_note: Mapped[str] = mapped_column(String(240), default="")
    extra_charges: Mapped[list] = mapped_column(JSON, default=list)  # demurrage, detention, lumper
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class JobCosting(Base):
    """Per-shipment P&L ledger with low-margin / loss alert and LFD penalty tracking."""

    __tablename__ = "finance_job_costings"
    __table_args__ = module_table_args("finance")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    shipment_code: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    customer_name: Mapped[str] = mapped_column(String(160), nullable=False)
    lane: Mapped[str] = mapped_column(String(160), default="")
    revenue_sell: Mapped[float] = mapped_column(Float, default=0.0)
    cost_buy: Mapped[float] = mapped_column(Float, default=0.0)
    extra_cost_demurrage: Mapped[float] = mapped_column(Float, default=0.0)
    storage_cost: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(10), default="USD")
    lfd_date: Mapped[str] = mapped_column(String(32), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
