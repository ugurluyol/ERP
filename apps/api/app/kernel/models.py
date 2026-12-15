from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import Boolean, DateTime, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.kernel.database import Base, module_table_args


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Tenant(Base):
    __tablename__ = "platform_tenants"
    __table_args__ = module_table_args("platform")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    slug: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    plan_code: Mapped[str] = mapped_column(String(40), default="enterprise")
    base_currency: Mapped[str] = mapped_column(String(10), default="AZN")
    country: Mapped[str] = mapped_column(String(64), default="Azərbaycan")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class TenantModuleEntitlement(Base):
    """Controls module-by-module commercial sales & licensing per tenant."""

    __tablename__ = "platform_tenant_modules"
    __table_args__ = (
        UniqueConstraint("tenant_id", "module_key", name="uq_tenant_module"),
        module_table_args("platform"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    module_key: Mapped[str] = mapped_column(String(40), nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    seat_limit: Mapped[int] = mapped_column(Integer, default=50)
    tier: Mapped[str] = mapped_column(String(32), default="pro")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class User(Base):
    __tablename__ = "platform_users"
    __table_args__ = module_table_args("platform")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    email: Mapped[str] = mapped_column(String(160), unique=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    role: Mapped[str] = mapped_column(String(40), default="admin")
    password_hash: Mapped[str] = mapped_column(String(256), default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class CustomColumnDefinition(Base):
    """User-defined custom columns for any data table in the ERP."""

    __tablename__ = "platform_custom_columns"
    __table_args__ = (
        UniqueConstraint("tenant_id", "entity_type", "column_key", name="uq_tenant_entity_col"),
        module_table_args("platform"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    entity_type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    column_key: Mapped[str] = mapped_column(String(64), nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    data_type: Mapped[str] = mapped_column(String(32), default="text")  # text|number|currency|date|select|boolean
    options: Mapped[list] = mapped_column(JSON, default=list)
    visible: Mapped[bool] = mapped_column(Boolean, default=True)
    order_index: Mapped[int] = mapped_column(Integer, default=100)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class TableViewPreference(Base):
    """Stores hidden built-in columns and custom column order per tenant & table."""

    __tablename__ = "platform_table_preferences"
    __table_args__ = (
        UniqueConstraint("tenant_id", "entity_type", name="uq_tenant_table_pref"),
        module_table_args("platform"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    hidden_columns: Mapped[list] = mapped_column(JSON, default=list)
    column_order: Mapped[list] = mapped_column(JSON, default=list)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class OperationalException(Base):
    """Live Exception Command Center — solves the #2 Reddit logistics pain point."""

    __tablename__ = "platform_exceptions"
    __table_args__ = module_table_args("platform")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False)  # delay|lfd_risk|missing_pod|invoice_mismatch|customs_hold|low_margin
    severity: Mapped[str] = mapped_column(String(20), default="high")  # critical|high|medium|low
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    reference_type: Mapped[str] = mapped_column(String(40), default="shipment")
    reference_code: Mapped[str] = mapped_column(String(64), default="")
    owner_name: Mapped[str] = mapped_column(String(120), default="Əməliyyat Komandası")
    status: Mapped[str] = mapped_column(String(24), default="open")  # open|in_progress|resolved
    sla_due_at: Mapped[str] = mapped_column(String(40), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
