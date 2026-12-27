from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _uid() -> str:
    return str(uuid4())


class StudioModule(Base):
    """User-created ERP section/module built with the 5-step Modul Studiyası Wizard."""

    __tablename__ = "studio_modules"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    slug: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    icon: Mapped[str] = mapped_column(String(48), default="Layers", nullable=False)
    color: Mapped[str] = mapped_column(String(24), default="#0284C7", nullable=False)
    # Which navigation group this module appears under: custom | logistics | finance | hr | legal | crm
    nav_group: Mapped[str] = mapped_column(String(48), default="custom", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # Workflow status stages shown as Task Cards in "İş Tapşırıqları"
    status_options_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    # Analytics chart preferences ({ sum_column, group_column, chart_title })
    analytics_config_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    # Enabled export formats (["xlsx", "csv", "pdf", "doc", "json"])
    export_formats_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    created_by: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class StudioTable(Base):
    """Custom DB table — attached either to a StudioModule OR directly to an existing ERP page_key."""

    __tablename__ = "studio_tables"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    module_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("studio_modules.id", ondelete="CASCADE"), index=True, nullable=True
    )
    # e.g. "studio:<module_id>" OR "work:fin_invoices", "work:hr_hiring", etc.
    page_key: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    # List of { key, label, type, required?, options?, default_value? }
    columns_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    status_column_key: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    created_by: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class StudioRow(Base):
    """Data row stored inside a StudioTable (manually added or imported from Excel/CSV)."""

    __tablename__ = "studio_rows"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    table_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("studio_tables.id", ondelete="CASCADE"), index=True, nullable=False
    )
    data_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    status: Mapped[str] = mapped_column(String(80), default="", index=True, nullable=False)
    created_by: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    updated_by: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)


class StudioModuleRolePermission(Base):
    """Per-role access matrix for each custom StudioModule. Owner & Admin are always mandatory."""

    __tablename__ = "studio_module_role_permissions"
    __table_args__ = (UniqueConstraint("module_id", "role_code", name="uq_studio_mod_role"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    module_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("studio_modules.id", ondelete="CASCADE"), index=True, nullable=False
    )
    role_code: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    can_view: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    can_create: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    can_edit: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    can_delete: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    can_export: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
