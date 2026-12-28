from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, schema_args


def _uuid() -> str:
    return str(uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AdminCompanyConfig(Base):
    """Central company configuration owned by Admin Service."""

    __tablename__ = "admin_company_config"
    __table_args__ = schema_args()

    tenant_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    company_name: Mapped[str] = mapped_column(String(160), default="UYOL Logistics MMC")
    base_currency: Mapped[str] = mapped_column(String(10), default="AZN")
    finance_service_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    hr_service_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    recycle_bin_retention_days: Mapped[int] = mapped_column(Integer, default=7)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class AdminCurrency(Base):
    """Managed currencies owned by Admin Service (active when Finance service is NOT purchased)."""

    __tablename__ = "admin_currencies"
    __table_args__ = (
        UniqueConstraint("tenant_id", "code", name="uq_admin_tenant_currency"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    code: Mapped[str] = mapped_column(String(10), nullable=False)
    symbol: Mapped[str] = mapped_column(String(12), default="")
    name: Mapped[str] = mapped_column(String(80), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class AdminAuditLog(Base):
    """
    Central Immutable Audit Trail owned by Admin Service (Owner-Only Visibility).
    Records actions from Admin AND ingests audit events pushed from all other microservices (01-logistics, etc.).
    Deletion is strictly forbidden.
    """

    __tablename__ = "admin_audit_logs"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    source_service: Mapped[str] = mapped_column(String(48), index=True, default="00-admin")
    actor_name: Mapped[str] = mapped_column(String(120), default="Sistem")
    actor_email: Mapped[str] = mapped_column(String(180), default="")
    actor_role: Mapped[str] = mapped_column(String(40), default="system")
    action: Mapped[str] = mapped_column(String(32), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_ref: Mapped[str] = mapped_column(String(120), default="")
    summary: Mapped[str] = mapped_column(String(400), nullable=False)
    http_method: Mapped[str] = mapped_column(String(12), default="POST")
    path: Mapped[str] = mapped_column(String(240), default="")
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    field_diffs: Mapped[dict] = mapped_column(JSON, default=dict)  # {field: {"old": ..., "new": ...}}
    ip_address: Mapped[str] = mapped_column(String(64), default="127.0.0.1")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


# ============================================================================
# ENTERPRISE AUTH, ROLES (RBAC), INVITE-ONLY PASSWORD SETUP & EMAIL OUTBOX
# ============================================================================
class AdminRole(Base):
    """Customizable ERP Roles & Service Access Matrix."""

    __tablename__ = "admin_roles"
    __table_args__ = (
        UniqueConstraint("tenant_id", "code", name="uq_admin_role_code"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    code: Mapped[str] = mapped_column(String(48), nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(String(300), default="")
    # Services visible to this role: ["admin","logistics","tasks","finance","hr","crm","legal","analytics"]
    allowed_services: Mapped[list] = mapped_column(JSON, default=list)
    # Optional per-service section restrictions: {service_id: [section_ids]}; omitted key = all sections allowed
    allowed_sections: Mapped[dict] = mapped_column(JSON, default=dict)
    # Ultra-granular atomic action permissions: ["admin.users.create", "hr.payroll.transfer", ...]
    permissions_json: Mapped[list] = mapped_column(JSON, default=list)
    can_manage_owners: Mapped[bool] = mapped_column(Boolean, default=False)
    can_manage_employees: Mapped[bool] = mapped_column(Boolean, default=False)
    can_manage_roles: Mapped[bool] = mapped_column(Boolean, default=False)
    can_view_audit_logs: Mapped[bool] = mapped_column(Boolean, default=False)
    can_export_data: Mapped[bool] = mapped_column(Boolean, default=True)
    can_manage_schema: Mapped[bool] = mapped_column(Boolean, default=False)
    can_view_trips_readonly: Mapped[bool] = mapped_column(Boolean, default=False)  # trip_ro: view trips without editing
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class AdminUserAccount(Base):
    """
    Invite-only user accounts (NO public registration!).
    - super_admin creates company `owner` accounts -> sends email invite link to set password.
    - `owner` creates `employee` accounts -> sends email invite link to set password.
    """

    __tablename__ = "admin_user_accounts"
    __table_args__ = (
        UniqueConstraint("email", name="uq_admin_user_email"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    central_account_uid: Mapped[str] = mapped_column(String(80), index=True, default="")
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_name: Mapped[str] = mapped_column(String(160), default="UYOL Logistics MMC")
    subdomain: Mapped[str] = mapped_column(String(64), index=True, default="")
    full_name: Mapped[str] = mapped_column(String(140), nullable=False)
    email: Mapped[str] = mapped_column(String(180), index=True, nullable=False)
    personal_email: Mapped[str] = mapped_column(String(180), default="")
    phone: Mapped[str] = mapped_column(String(48), default="")
    department: Mapped[str] = mapped_column(String(100), default="Əməliyyat")
    position: Mapped[str] = mapped_column(String(120), default="")
    avatar_url: Mapped[str] = mapped_column(Text, default="")
    # Platform tier from mail.uyol.app / main admin panel: super_admin | business | user
    account_tier: Mapped[str] = mapped_column(String(24), index=True, default="user")
    # Job-position RBAC role inside ERP (AdminRole.code): super_admin | owner | dispatcher | accountant | custom...
    role_code: Mapped[str] = mapped_column(String(48), index=True, default="dispatcher")
    # Optional per-user service override; empty means inherit from AdminRole.allowed_services
    custom_allowed_services: Mapped[list] = mapped_column(JSON, default=list)
    # Optional per-service section (tab) restrictions: {service_id: [section_ids]}; omitted key = ALL sections allowed by default
    custom_allowed_sections: Mapped[dict] = mapped_column(JSON, default=dict)
    # User-level atomic permission overrides on top of their assigned AdminRole
    extra_permissions: Mapped[list] = mapped_column(JSON, default=list)
    revoked_permissions: Mapped[list] = mapped_column(JSON, default=list)
    # Multi-company access scope: [] = ALL legal entities in tenant; ["cmp_1"] = strict isolation to those entities
    allowed_company_ids: Mapped[list] = mapped_column(JSON, default=list)
    # Cached metadata from accounts.uyol.app (contains serviceLicenses, allowedServices, companyName, tenantId)
    central_metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)

    password_hash: Mapped[str] = mapped_column(String(256), default="")
    # status: pending_password | pending_otp | active | suspended | deleted
    status: Mapped[str] = mapped_column(String(32), index=True, default="pending_password")
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    phone_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    mfa_enabled: Mapped[bool] = mapped_column(Boolean, default=False)

    created_by_user_id: Mapped[str] = mapped_column(String(64), default="")
    created_by_uid: Mapped[str] = mapped_column(String(80), index=True, default="")
    created_by_email: Mapped[str] = mapped_column(String(180), default="")
    created_by_type: Mapped[str] = mapped_column(String(24), default="ADMIN")  # ADMIN | SERVICE | SELF | SYSTEM
    created_by_name: Mapped[str] = mapped_column(String(140), default="Sistem")
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class AdminAuthSession(Base):
    """Server-side revocable Bearer sessions for real Login / Logout / Revoke All."""

    __tablename__ = "admin_auth_sessions"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("admin_user_accounts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    central_access_token: Mapped[str] = mapped_column(Text, default="")
    central_refresh_token: Mapped[str] = mapped_column(Text, default="")
    user_agent: Mapped[str] = mapped_column(String(260), default="Web Browser")
    ip_address: Mapped[str] = mapped_column(String(64), default="127.0.0.1")
    is_revoked: Mapped[bool] = mapped_column(Boolean, default=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class AdminPasswordToken(Base):
    """Single-use time-limited invite / password-setup / password-reset token."""

    __tablename__ = "admin_password_tokens"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("admin_user_accounts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    purpose: Mapped[str] = mapped_column(String(24), default="invite")  # invite | reset
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class AdminEmailOutbox(Base):
    """Stores every sent invite / password-setup email (real SMTP delivery + local Admin preview)."""

    __tablename__ = "admin_email_outbox"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    recipient_email: Mapped[str] = mapped_column(String(180), index=True, nullable=False)
    recipient_name: Mapped[str] = mapped_column(String(140), default="")
    recipient_role: Mapped[str] = mapped_column(String(48), default="")
    subject: Mapped[str] = mapped_column(String(240), nullable=False)
    action_url: Mapped[str] = mapped_column(String(500), default="")
    body_text: Mapped[str] = mapped_column(Text, default="")
    delivery_status: Mapped[str] = mapped_column(String(32), default="outbox_ready")  # smtp_sent | outbox_ready | smtp_failed
    delivery_error: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class AdminPasswordResetRequest(Base):
    """Owner-approved password renewal request (Employee -> Owner Notification -> Approval -> Personal Email)."""

    __tablename__ = "admin_password_reset_requests"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    requester_user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("admin_user_accounts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    requester_name: Mapped[str] = mapped_column(String(140), nullable=False)
    requester_email: Mapped[str] = mapped_column(String(180), nullable=False)
    requester_role: Mapped[str] = mapped_column(String(48), default="dispatcher")
    target_personal_email: Mapped[str] = mapped_column(String(180), nullable=False)
    reason: Mapped[str] = mapped_column(String(300), default="")
    source: Mapped[str] = mapped_column(String(32), default="login_page")  # login_page | account_page
    # status: pending | approved | rejected | completed
    status: Mapped[str] = mapped_column(String(32), index=True, default="pending")
    approver_user_id: Mapped[str] = mapped_column(String(64), default="")
    approver_name: Mapped[str] = mapped_column(String(140), default="")
    decision_note: Mapped[str] = mapped_column(String(300), default="")
    email_sent_to: Mapped[str] = mapped_column(String(180), default="")
    outbox_id: Mapped[str] = mapped_column(String(64), default="")
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class AdminNotification(Base):
    """Platform-wide user notifications including actionable approval alerts."""

    __tablename__ = "admin_notifications"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    recipient_user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("admin_user_accounts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # category: password_reset | security | account | logistics | finance | hr | system
    category: Mapped[str] = mapped_column(String(40), index=True, default="system")
    # severity: info | warning | action_required | success | danger
    severity: Mapped[str] = mapped_column(String(32), default="info")
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, default="")
    actor_name: Mapped[str] = mapped_column(String(140), default="Sistem")
    actor_email: Mapped[str] = mapped_column(String(180), default="")
    # action_type: "" | approve_password_reset | link
    action_type: Mapped[str] = mapped_column(String(48), default="")
    action_entity_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    # action_status: "" | pending | approved | rejected
    action_status: Mapped[str] = mapped_column(String(32), default="")
    action_url: Mapped[str] = mapped_column(String(500), default="")
    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)
    is_read: Mapped[bool] = mapped_column(Boolean, index=True, default=False)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, default=_utcnow)


class AdminTenantBalance(Base):
    """Per-company ERP wallet balance (visible & managed strictly by Business Admins)."""

    __tablename__ = "admin_tenant_balances"
    __table_args__ = schema_args()

    tenant_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    balance_amount: Mapped[float] = mapped_column(Numeric(14, 2), default=0)
    currency: Mapped[str] = mapped_column(String(10), default="AZN")
    total_credited: Mapped[float] = mapped_column(Numeric(14, 2), default=0)
    total_spent: Mapped[float] = mapped_column(Numeric(14, 2), default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class AdminBalanceTransaction(Base):
    """Immutable-style ledger of tenant balance top-ups, service payments, and refunds."""

    __tablename__ = "admin_balance_transactions"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    # tx_type: topup | service_payment | refund | adjustment
    tx_type: Mapped[str] = mapped_column(String(32), index=True, default="topup")
    # direction: credit | debit
    direction: Mapped[str] = mapped_column(String(12), default="credit")
    amount: Mapped[float] = mapped_column(Numeric(14, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="AZN")
    balance_after: Mapped[float] = mapped_column(Numeric(14, 2), default=0)
    # payment_method: bank_transfer | bank_card | promo_code | manual
    payment_method: Mapped[str] = mapped_column(String(40), default="bank_transfer")
    # status: pending | completed | cancelled
    status: Mapped[str] = mapped_column(String(24), index=True, default="pending")
    reference_code: Mapped[str] = mapped_column(String(64), index=True, default="")
    description: Mapped[str] = mapped_column(String(300), default="")
    actor_name: Mapped[str] = mapped_column(String(140), default="")
    actor_email: Mapped[str] = mapped_column(String(180), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, default=_utcnow)


# ============================================================================
# PUBLIC LANDING PAGE LEADS & ANALYTICS (logistics.uyol.app -> admin.uyol.app)
# ============================================================================
class LandingLead(Base):
    """Inbound business applications submitted from the public logistics.uyol.app landing page."""

    __tablename__ = "landing_leads"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    company_name: Mapped[str] = mapped_column(String(160), nullable=False)
    email: Mapped[str] = mapped_column(String(180), index=True, nullable=False)
    phone: Mapped[str] = mapped_column(String(48), nullable=False)
    monthly_trips: Mapped[int] = mapped_column(Integer, default=1)
    lang: Mapped[str] = mapped_column(String(16), index=True, default="AZ")
    # status: new | contacted | qualified | converted | rejected
    status: Mapped[str] = mapped_column(String(32), index=True, default="new")
    admin_notes: Mapped[str] = mapped_column(Text, default="")
    assigned_to: Mapped[str] = mapped_column(String(160), default="")
    source: Mapped[str] = mapped_column(String(80), default="logistics.uyol.app")
    utm_source: Mapped[str] = mapped_column(String(120), default="")
    utm_medium: Mapped[str] = mapped_column(String(120), default="")
    utm_campaign: Mapped[str] = mapped_column(String(120), default="")
    referrer: Mapped[str] = mapped_column(String(400), default="")
    visitor_id: Mapped[str] = mapped_column(String(80), index=True, default="")
    ip_address: Mapped[str] = mapped_column(String(64), default="")
    user_agent: Mapped[str] = mapped_column(String(320), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class LandingAnalyticsEvent(Base):
    """Lightweight privacy-safe telemetry events from the public logistics.uyol.app landing page."""

    __tablename__ = "landing_analytics_events"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    # event_type: page_view | cta_click | login_click | section_view | lang_switch | form_start | lead_submitted
    event_type: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    visitor_id: Mapped[str] = mapped_column(String(80), index=True, default="")
    session_id: Mapped[str] = mapped_column(String(80), index=True, default="")
    path: Mapped[str] = mapped_column(String(200), default="/")
    lang: Mapped[str] = mapped_column(String(16), index=True, default="AZ")
    section: Mapped[str] = mapped_column(String(64), default="")
    label: Mapped[str] = mapped_column(String(120), default="")
    referrer: Mapped[str] = mapped_column(String(400), default="")
    utm_source: Mapped[str] = mapped_column(String(120), default="")
    utm_medium: Mapped[str] = mapped_column(String(120), default="")
    utm_campaign: Mapped[str] = mapped_column(String(120), default="")
    device_type: Mapped[str] = mapped_column(String(24), index=True, default="desktop")
    user_agent: Mapped[str] = mapped_column(String(320), default="")
    ip_hash: Mapped[str] = mapped_column(String(64), default="")
    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, default=_utcnow)


class PlatformReleaseAnnouncement(Base):
    """Global ERP release notes & live announcements published by SUPER_ADMIN / ERP_ADMIN."""

    __tablename__ = "admin_platform_releases"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    version: Mapped[str] = mapped_column(String(32), index=True, default="v2.8.0")
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    summary: Mapped[str] = mapped_column(Text, default="")
    # category: feature | improvement | fix | announcement
    category: Mapped[str] = mapped_column(String(32), default="feature")
    highlights: Mapped[list] = mapped_column(JSON, default=list)
    is_pinned: Mapped[bool] = mapped_column(Boolean, default=False)
    published_by: Mapped[str] = mapped_column(String(140), default="UYOL Komandası")
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, default=_utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class AdminLegalEntity(Base):
    """
    Legal Entities (Hüquqi Şəxslər) inside a single Holding / Tenant workspace.
    Shared database across all companies; business records simply tag `company_id`.
    Supports Variant 3 Emergency Failover (frozen -> standby promoted to default) and Smart Tax Limits.
    """

    __tablename__ = "admin_legal_entities"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=lambda: f"cmp_{uuid4().hex[:12]}")
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    code: Mapped[str] = mapped_column(String(24), index=True, default="MAIN")
    name: Mapped[str] = mapped_column(String(180), nullable=False)
    short_name: Mapped[str] = mapped_column(String(80), default="")
    color: Mapped[str] = mapped_column(String(16), default="#DDF32C")
    voen: Mapped[str] = mapped_column(String(48), default="")
    legal_address: Mapped[str] = mapped_column(String(280), default="")
    director_name: Mapped[str] = mapped_column(String(140), default="")
    country: Mapped[str] = mapped_column(String(64), default="Azərbaycan")
    # tax_regime: vat_18 | simplified | foreign_0 | exempt
    tax_regime: Mapped[str] = mapped_column(String(32), default="vat_18")
    # Default 200,000 AZN annual threshold (0 = unlimited / no warning)
    annual_tax_limit_azn: Mapped[float] = mapped_column(Numeric(16, 2), default=200000)
    tax_alert_threshold_pct: Mapped[int] = mapped_column(Integer, default=85)
    doc_prefix: Mapped[str] = mapped_column(String(24), default="UY")
    doc_prefixes: Mapped[dict] = mapped_column(JSON, default=dict)
    # [{bank_name, currency, iban, swift, account_no}]
    bank_accounts: Mapped[list] = mapped_column(JSON, default=list)
    stamp_data_url: Mapped[str] = mapped_column(Text, default="")
    signature_data_url: Mapped[str] = mapped_column(Text, default="")
    # status: active | standby | frozen
    status: Mapped[str] = mapped_column(String(24), index=True, default="active")
    is_default: Mapped[bool] = mapped_column(Boolean, index=True, default=False)
    frozen_reason: Mapped[str] = mapped_column(String(300), default="")
    frozen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class AdminUserCompanyMembership(Base):
    """
    Per-Company Access Pass & Independent Role/Permissions Matrix.
    Allows an Owner to grant an employee access to work for multiple legal entities (MMCs),
    with DIFFERENT roles, positions, and atomic permissions in each company.
    """

    __tablename__ = "admin_user_company_memberships"
    __table_args__ = (
        UniqueConstraint("user_id", "company_id", name="uq_user_company_membership"),
        schema_args(),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("admin_user_accounts.id", ondelete="CASCADE"), index=True, nullable=False
    )
    company_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("admin_legal_entities.id", ondelete="CASCADE"), index=True, nullable=False
    )
    role_code: Mapped[str] = mapped_column(String(48), default="dispatcher")
    position_title: Mapped[str] = mapped_column(String(120), default="")
    extra_permissions: Mapped[list] = mapped_column(JSON, default=list)
    revoked_permissions: Mapped[list] = mapped_column(JSON, default=list)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    granted_by_name: Mapped[str] = mapped_column(String(140), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class ErpRecycleBinItem(Base):
    """
    Universal 7-Day ERP Recycle Bin (`erp_recycle_bin_items`).
    Stores lossless snapshots of deleted records across ALL active UYOL ERP microservices
    (and tracks native soft-deleted files/accounts) for 7 days (configurable by Owner),
    enabling 1-click restore and automatic permanent purge after expiration.
    """

    __tablename__ = "erp_recycle_bin_items"
    __table_args__ = schema_args()

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    tenant_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    company_id: Mapped[str] = mapped_column(String(64), index=True, default="")
    service_code: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    service_label: Mapped[str] = mapped_column(String(120), default="")
    entity_type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    entity_label: Mapped[str] = mapped_column(String(120), default="")
    entity_id: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    subtitle: Mapped[str] = mapped_column(String(300), default="")
    summary_json: Mapped[dict] = mapped_column(JSON, default=dict)
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict)
    restore_mode: Mapped[str] = mapped_column(String(24), default="snapshot")  # snapshot | native
    deleted_by_user_id: Mapped[str] = mapped_column(String(64), default="")
    deleted_by_name: Mapped[str] = mapped_column(String(140), default="Sistem")
    deleted_by_email: Mapped[str] = mapped_column(String(180), default="")
    deleted_by_role: Mapped[str] = mapped_column(String(48), default="")
    retention_days: Mapped[int] = mapped_column(Integer, default=7)
    deleted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, default=_utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)
    status: Mapped[str] = mapped_column(String(24), index=True, default="in_trash")  # in_trash | restored | purged
    restored_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    restored_by_name: Mapped[str] = mapped_column(String(140), default="")
    purged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    purged_by_name: Mapped[str] = mapped_column(String(140), default="")
