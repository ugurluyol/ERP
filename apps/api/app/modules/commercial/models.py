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


class CommercialAccount(Base):
    __tablename__ = "commercial_accounts"
    __table_args__ = module_table_args("commercial")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    company_name: Mapped[str] = mapped_column(String(180), nullable=False)
    account_type: Mapped[str] = mapped_column(String(32), default="customer")  # customer|carrier|agent
    country: Mapped[str] = mapped_column(String(64), default="Azərbaycan")
    city: Mapped[str] = mapped_column(String(64), default="Bakı")
    contact_name: Mapped[str] = mapped_column(String(120), default="")
    contact_email: Mapped[str] = mapped_column(String(140), default="")
    contact_phone: Mapped[str] = mapped_column(String(64), default="")
    credit_limit_azn: Mapped[float] = mapped_column(Float, default=50000.0)
    tier: Mapped[str] = mapped_column(String(24), default="A")  # A|B|C|VIP
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class RateTariff(Base):
    __tablename__ = "commercial_rates"
    __table_args__ = module_table_args("commercial")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    carrier_name: Mapped[str] = mapped_column(String(120), nullable=False)
    mode: Mapped[str] = mapped_column(String(24), default="road")  # sea_fcl|sea_lcl|air|road|rail
    origin: Mapped[str] = mapped_column(String(120), nullable=False)
    destination: Mapped[str] = mapped_column(String(120), nullable=False)
    equipment: Mapped[str] = mapped_column(String(48), default="TIR 90m³")
    buy_rate: Mapped[float] = mapped_column(Float, default=0.0)
    surcharges: Mapped[float] = mapped_column(Float, default=0.0)  # BAF/CAF/THC
    currency: Mapped[str] = mapped_column(String(10), default="USD")
    transit_days: Mapped[int] = mapped_column(default=5)
    valid_until: Mapped[str] = mapped_column(String(32), default="2027-03-31")
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Quote(Base):
    __tablename__ = "commercial_quotes"
    __table_args__ = module_table_args("commercial")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    quote_number: Mapped[str] = mapped_column(String(32), nullable=False)
    customer_name: Mapped[str] = mapped_column(String(160), nullable=False)
    mode: Mapped[str] = mapped_column(String(24), default="road")
    origin: Mapped[str] = mapped_column(String(120), nullable=False)
    destination: Mapped[str] = mapped_column(String(120), nullable=False)
    cargo_description: Mapped[str] = mapped_column(String(200), default="Ümumi kommersiya yükü")
    weight_kg: Mapped[float] = mapped_column(Float, default=1000.0)
    volume_cbm: Mapped[float] = mapped_column(Float, default=5.0)
    buy_cost: Mapped[float] = mapped_column(Float, default=0.0)
    margin_percent: Mapped[float] = mapped_column(Float, default=18.0)
    sell_price: Mapped[float] = mapped_column(Float, default=0.0)
    currency: Mapped[str] = mapped_column(String(10), default="USD")
    status: Mapped[str] = mapped_column(String(24), default="draft")  # draft|sent|accepted|rejected|converted
    notes: Mapped[str] = mapped_column(Text, default="")
    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
