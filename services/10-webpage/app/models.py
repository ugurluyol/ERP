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


class WebPageSite(Base):
    """User-built Landing Page project with customizable theme tokens, ordered visual blocks, SEO & live publishing."""

    __tablename__ = "webpage_sites"
    __table_args__ = (
        UniqueConstraint("slug", name="uq_webpage_site_slug"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    slug: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    tagline: Mapped[str] = mapped_column(String(240), default="")
    template_key: Mapped[str] = mapped_column(String(48), default="logistics_pro")
    status: Mapped[str] = mapped_column(String(20), index=True, default="draft")  # draft | published
    custom_domain: Mapped[str] = mapped_column(String(160), default="")

    seo_title: Mapped[str] = mapped_column(String(160), default="")
    seo_description: Mapped[str] = mapped_column(String(320), default="")

    # Customizable visual theme tokens (colors, fonts, radii)
    theme: Mapped[dict] = mapped_column(JSON, default=dict)
    # Ordered list of landing page sections: [{id, type, visible, bg_mode, data: {...}}, ...]
    sections: Mapped[list] = mapped_column(JSON, default=list)

    views_count: Mapped[int] = mapped_column(Integer, default=0)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_by: Mapped[str] = mapped_column(String(120), default="İstifadəçi")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class WebPageLead(Base):
    """Visitor contact / quote submissions captured from published landing pages."""

    __tablename__ = "webpage_leads"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    site_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("webpage_sites.id", ondelete="CASCADE"), index=True, nullable=False
    )
    site_slug: Mapped[str] = mapped_column(String(80), index=True, default="")
    full_name: Mapped[str] = mapped_column(String(140), nullable=False)
    company_name: Mapped[str] = mapped_column(String(160), default="")
    phone: Mapped[str] = mapped_column(String(48), default="")
    email: Mapped[str] = mapped_column(String(160), default="")
    subject: Mapped[str] = mapped_column(String(200), default="")
    message: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(24), default="new")  # new | contacted | converted | archived
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class WebPageRevision(Base):
    """Saved design snapshots for 1-click version restore."""

    __tablename__ = "webpage_revisions"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    site_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("webpage_sites.id", ondelete="CASCADE"), index=True, nullable=False
    )
    label: Mapped[str] = mapped_column(String(160), default="Avtomatik versiya")
    theme: Mapped[dict] = mapped_column(JSON, default=dict)
    sections: Mapped[list] = mapped_column(JSON, default=list)
    created_by: Mapped[str] = mapped_column(String(120), default="İstifadəçi")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
