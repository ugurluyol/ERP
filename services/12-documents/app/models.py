from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, schema_args


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class DocumentFolder(Base):
    """Google Drive-style hierarchical folders per company tenant."""

    __tablename__ = "document_folders"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    parent_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    color: Mapped[str] = mapped_column(String(24), default="#DDF32C")
    created_by_name: Mapped[str] = mapped_column(String(140), default="Sistem")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)


class StoredDocument(Base):
    """Centralized UYOL Drive document / media file metadata (bytes persisted on storage volume)."""

    __tablename__ = "stored_documents"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    folder_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    original_filename: Mapped[str] = mapped_column(String(240), nullable=False)
    stored_filename: Mapped[str] = mapped_column(String(300), nullable=False)
    content_type: Mapped[str] = mapped_column(String(120), default="application/octet-stream")
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    sha256: Mapped[str] = mapped_column(String(64), index=True, default="")
    category: Mapped[str] = mapped_column(String(40), index=True, default="general")
    source: Mapped[str] = mapped_column(String(32), index=True, default="upload")  # upload | telegram | chat | erp | drive
    source_ref: Mapped[str] = mapped_column(String(180), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    tags_json: Mapped[list] = mapped_column(JSON, default=list)
    is_starred: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    uploaded_by_name: Mapped[str] = mapped_column(String(140), default="Sistem")
    uploaded_by_email: Mapped[str] = mapped_column(String(180), default="")
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class DocumentTableLink(Base):
    """Links a StoredDocument to any ERP database table + row (+ optional custom column) by URL/ID."""

    __tablename__ = "document_table_links"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    document_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("stored_documents.id", ondelete="CASCADE"), index=True, nullable=False
    )
    table_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)  # trips, invoices, contracts...
    row_id: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    column_key: Mapped[str] = mapped_column(String(80), default="documents")
    label: Mapped[str] = mapped_column(String(180), default="")
    linked_by_name: Mapped[str] = mapped_column(String(140), default="Sistem")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class PageFolderBinding(Base):
    """
    Company-wide binding between an ERP page (`page_key`, e.g. `work:fin_invoices` or `studio:<id>`)
    and 1 root UYOL Drive folder (which may contain unlimited subfolders).
    """

    __tablename__ = "page_folder_bindings"
    __table_args__ = (
        UniqueConstraint("tenant_id", "page_key", name="uq_page_folder_binding_tenant_page"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    page_key: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    page_label: Mapped[str] = mapped_column(String(180), default="")
    folder_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    created_by_name: Mapped[str] = mapped_column(String(140), default="Sistem")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)
