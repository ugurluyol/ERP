from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AnalyticsDashboardLayout(Base):
    """User-customizable main screen layout (pre-filled templates + custom user layouts)."""

    __tablename__ = "analytics_dashboard_layouts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True)
    name: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(Text, default="")
    is_system_template: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)
    # Ordered list of widget config objects:
    # [{"widget_key": "...", "visible": True, "width": "full"|"half", "order_index": 1}, ...]
    widgets_config: Mapped[list] = mapped_column(JSON, default=list)
    created_by: Mapped[str] = mapped_column(String(120), default="Sistem")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class AnalyticsExportPreset(Base):
    """Saved selective Excel/PDF export configurations."""

    __tablename__ = "analytics_export_presets"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True)
    name: Mapped[str] = mapped_column(String(160))
    report_title: Mapped[str] = mapped_column(String(200), default="U YOL · Analitik Hesabat")
    default_format: Mapped[str] = mapped_column(String(16), default="xlsx")  # xlsx | pdf
    # [{"dataset_key": "finance_trips", "columns": ["shipment_code", "revenue_azn", ...]}, ...]
    selections: Mapped[list] = mapped_column(JSON, default=list)
    created_by: Mapped[str] = mapped_column(String(120), default="İstifadəçi")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class AnalyticsExportHistory(Base):
    """History of every generated custom Excel/PDF report."""

    __tablename__ = "analytics_export_history"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True)
    report_title: Mapped[str] = mapped_column(String(200))
    export_format: Mapped[str] = mapped_column(String(16))  # xlsx | pdf
    selected_datasets: Mapped[list] = mapped_column(JSON, default=list)
    total_rows_exported: Mapped[int] = mapped_column(Integer, default=0)
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    actor_name: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class AnalyticsAuditLog(Base):
    """Immutable audit log for Servis 7 (deletion forbidden -> 403)."""

    __tablename__ = "analytics_audit_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True)
    actor_name: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    action: Mapped[str] = mapped_column(String(64))
    entity_type: Mapped[str] = mapped_column(String(64))
    entity_ref: Mapped[str] = mapped_column(String(120), default="")
    summary: Mapped[str] = mapped_column(Text)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
