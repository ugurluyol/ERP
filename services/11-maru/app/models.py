from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, schema_args


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class MaruTenantState(Base):
    """Per-tenant full Maru logistics workspace snapshot persisted in PostgreSQL."""

    __tablename__ = "maru_tenant_states"
    __table_args__ = schema_args()

    tenant_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    state_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    updated_by: Mapped[str] = mapped_column(String(180), default="Sistem")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)
