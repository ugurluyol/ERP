from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import Boolean, DateTime, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.kernel.database import Base, module_table_args


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class DocumentTemplate(Base):
    """Built-in logistics templates (BoL, CMR, AWB, Invoice, etc.) + User Custom Templates."""

    __tablename__ = "documents_templates"
    __table_args__ = module_table_args("documents")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    code: Mapped[str] = mapped_column(String(48), nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(48), default="shipping")  # shipping|customs|finance|contract|custom
    description: Mapped[str] = mapped_column(String(300), default="")
    body_html: Mapped[str] = mapped_column(Text, nullable=False)
    variables: Mapped[list] = mapped_column(JSON, default=list)
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class StoredDocument(Base):
    """Persisted generated or uploaded documents with versioning and E-Signature ready fields."""

    __tablename__ = "documents_records"
    __table_args__ = module_table_args("documents")

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    doc_number: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    doc_type: Mapped[str] = mapped_column(String(48), default="CMR")  # BoL|CMR|AWB|Invoice|PackingList|Manifest|Contract|Custom
    template_id: Mapped[str] = mapped_column(String(64), default="")
    reference_type: Mapped[str] = mapped_column(String(32), default="shipment")  # shipment|quote|customs|invoice|account
    reference_code: Mapped[str] = mapped_column(String(64), default="")
    customer_name: Mapped[str] = mapped_column(String(160), default="")

    rendered_html: Mapped[str] = mapped_column(Text, default="")
    variables_snapshot: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(24), default="saved")  # draft|saved|issued|archived
    version: Mapped[int] = mapped_column(Integer, default=1)

    # E-Signature Integration-Ready Metadata (ASAN İmza / SİMA / DocuSign)
    esign_status: Mapped[str] = mapped_column(String(32), default="unsigned")  # unsigned|integration_ready|pending_signature|signed|rejected
    esign_provider: Mapped[str] = mapped_column(String(32), default="")  # asan_imza|sima|docusign
    esign_request_id: Mapped[str] = mapped_column(String(80), default="")
    esign_signer: Mapped[str] = mapped_column(String(160), default="")
    esign_history: Mapped[list] = mapped_column(JSON, default=list)

    custom_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    created_by: Mapped[str] = mapped_column(String(120), default="Elşən Məmmədov")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
