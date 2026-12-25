from __future__ import annotations

import uuid
from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, schema_args


def _uuid() -> str:
    return str(uuid.uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class EmailDomain(Base):
    """Supported mail domains: platform default (@uyol.app) + custom company domains (@sirket.az)."""

    __tablename__ = "email_domains"
    __table_args__ = (UniqueConstraint("domain", name="uq_email_domain"), schema_args())

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_name: Mapped[str] = mapped_column(String(160), default="UYOL Logistics MMC")
    domain: Mapped[str] = mapped_column(String(160), index=True, nullable=False)
    is_platform_default: Mapped[bool] = mapped_column(Boolean, default=False)
    mx_host: Mapped[str] = mapped_column(String(160), default="mail.uyol.app")
    # status: active | pending_dns | error
    status: Mapped[str] = mapped_column(String(32), default="active")
    provision_message: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class EmailMailbox(Base):
    """Links each ERP user account 1-to-1 with a real mailbox on mail.uyol.app (synced credentials)."""

    __tablename__ = "email_mailboxes"
    __table_args__ = (UniqueConstraint("email_address", name="uq_email_mailbox_addr"), schema_args())

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    user_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    company_name: Mapped[str] = mapped_column(String(160), default="UYOL Logistics MMC")
    display_name: Mapped[str] = mapped_column(String(140), default="")
    email_address: Mapped[str] = mapped_column(String(180), index=True, nullable=False)
    domain: Mapped[str] = mapped_column(String(160), index=True, default="uyol.app")
    role_code: Mapped[str] = mapped_column(String(48), default="dispatcher")

    imap_host: Mapped[str] = mapped_column(String(160), default="mail.uyol.app")
    imap_port: Mapped[int] = mapped_column(Integer, default=993)
    imap_ssl: Mapped[bool] = mapped_column(Boolean, default=True)
    smtp_host: Mapped[str] = mapped_column(String(160), default="mail.uyol.app")
    smtp_port: Mapped[int] = mapped_column(Integer, default=587)
    smtp_starttls: Mapped[bool] = mapped_column(Boolean, default=True)
    smtp_ssl: Mapped[bool] = mapped_column(Boolean, default=False)

    # Encrypted mailbox password (auto-synced when user sets/changes ERP password or logs in)
    encrypted_password: Mapped[str] = mapped_column(Text, default="")
    quota_mb: Mapped[int] = mapped_column(Integer, default=2048)
    signature_html: Mapped[str] = mapped_column(Text, default="")

    # provision_status: provisioned | linked | manual_pending | error | suspended
    provision_status: Mapped[str] = mapped_column(String(32), default="manual_pending")
    provision_message: Mapped[str] = mapped_column(String(300), default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_connected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class EmailDraft(Base):
    """Saved email drafts per user."""

    __tablename__ = "email_drafts"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    user_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    email_address: Mapped[str] = mapped_column(String(180), index=True, nullable=False)
    to_list: Mapped[str] = mapped_column(Text, default="")
    cc_list: Mapped[str] = mapped_column(Text, default="")
    bcc_list: Mapped[str] = mapped_column(Text, default="")
    subject: Mapped[str] = mapped_column(String(300), default="")
    body_text: Mapped[str] = mapped_column(Text, default="")
    body_html: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class EmailTemplate(Base):
    """Reusable logistics corporate email templates."""

    __tablename__ = "email_templates"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(64), default="Lojistika")
    subject: Mapped[str] = mapped_column(String(300), nullable=False)
    body_text: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[str] = mapped_column(String(140), default="Sistem")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class EmailProvisionLog(Base):
    """Audit trail of mailbox provisioning, password sync, and send events."""

    __tablename__ = "email_provision_logs"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    target_email: Mapped[str] = mapped_column(String(180), index=True, default="")
    driver: Mapped[str] = mapped_column(String(40), default="manual")
    success: Mapped[bool] = mapped_column(Boolean, default=True)
    detail: Mapped[str] = mapped_column(Text, default="")
    meta_json: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class EmailSchedule(Base):
    """Scheduled one-time emails and recurring automated calendar email rules."""

    __tablename__ = "email_schedules"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    user_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    mailbox_email: Mapped[str] = mapped_column(String(180), index=True, nullable=False)

    title: Mapped[str] = mapped_column(String(180), default="")
    # schedule_type: once | calendar_dates | weekly | monthly
    schedule_type: Mapped[str] = mapped_column(String(32), default="once", index=True)
    to_list: Mapped[str] = mapped_column(Text, nullable=False)
    cc_list: Mapped[str] = mapped_column(Text, default="")
    bcc_list: Mapped[str] = mapped_column(Text, default="")
    subject: Mapped[str] = mapped_column(String(300), nullable=False)
    body_text: Mapped[str] = mapped_column(Text, default="")
    body_html: Mapped[str] = mapped_column(Text, default="")

    timezone_name: Mapped[str] = mapped_column(String(64), default="Asia/Baku")
    # HH:MM in local timezone (e.g. "09:30")
    send_time: Mapped[str] = mapped_column(String(8), default="09:00")
    # Used for schedule_type == "once" (UTC)
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Used for schedule_type == "weekly" (0=Mon .. 6=Sun)
    days_of_week: Mapped[list] = mapped_column(JSON, default=list)
    # Used for schedule_type == "calendar_dates" (["YYYY-MM-DD", ...])
    calendar_dates: Mapped[list] = mapped_column(JSON, default=list)
    # Used for schedule_type == "monthly" ([1..31])
    days_of_month: Mapped[list] = mapped_column(JSON, default=list)
    start_date: Mapped[str] = mapped_column(String(16), default="")
    end_date: Mapped[str] = mapped_column(String(16), default="")

    # status: active | paused | completed | failed
    status: Mapped[str] = mapped_column(String(24), default="active", index=True)
    next_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    run_count: Mapped[int] = mapped_column(Integer, default=0)
    last_error: Mapped[str] = mapped_column(Text, default="")

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)
