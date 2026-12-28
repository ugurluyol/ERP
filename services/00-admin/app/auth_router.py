from __future__ import annotations

import asyncio
import imaplib
import re
import secrets
import ssl
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import desc, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_security import (
    generate_opaque_token,
    hash_password,
    hash_token,
    send_password_setup_email,
    verify_password,
)
from app.central_account_client import central_account_client, map_central_account_to_erp
from app.config import config
from uyol_sdk.permissions import (
    ALL_PERMISSION_KEYS,
    DEFAULT_ROLE_PERMISSIONS,
    PERMISSION_CATEGORIES,
    PERMISSIONS_CATALOG,
    derive_services_from_permissions,
    has_any_admin_permission,
    resolve_user_action_permissions,
    sanitize_permission_keys,
)
from uyol_sdk.service_licenses import (
    ERP_SERVICES_MANIFEST,
    LICENSED_ERP_SERVICES,
    MANDATORY_FOR_ALL_SERVICES,
    OWNER_ONLY_SERVICES,
    SERVICE_SECTIONS_CATALOG,
    evaluate_service_licenses,
    fetch_tenant_business_admin_metadata,
    invalidate_license_cache,
    resolve_allowed_sections,
    sanitize_section_overrides,
)
from app.database import get_db
from app.models import (
    AdminAuditLog,
    AdminAuthSession,
    AdminEmailOutbox,
    AdminLegalEntity,
    AdminNotification,
    AdminPasswordResetRequest,
    AdminPasswordToken,
    AdminRole,
    AdminUserAccount,
    AdminUserCompanyMembership,
)
from uyol_sdk.company_context import get_requested_company_id

router = APIRouter(prefix="/api/v1/auth", tags=["Auth: Login, Logout, Dəvət Linkləri, Rollar & Hesablar"])

# Dedicated tenant_id sentinel for platform-wide Global Roles managed by admin.uyol.app.
# Company-specific custom roles ALWAYS use `tenant_id = actor.tenant_id` and are strictly isolated.
GLOBAL_ROLE_TENANT_ID = "__global__"

ALL_ERP_SERVICES = [
    {
        "id": s["id"],
        "label": f"{s['order']}. {s['name']}",
        "shortName": s["shortName"],
        "mandatory": s["id"] in MANDATORY_FOR_ALL_SERVICES,
        "ownerOnly": s["id"] in OWNER_ONLY_SERVICES,
        "sellable": bool(s.get("sellable", True)),
        "sections": SERVICE_SECTIONS_CATALOG.get(s["id"], []),
    }
    for s in ERP_SERVICES_MANIFEST
]
ALL_SERVICE_IDS = [s["id"] for s in ALL_ERP_SERVICES]


async def _get_assignable_services_for_actor(
    db: AsyncSession,
    actor: AdminUserAccount,
    actor_role: AdminRole | None,
    actor_sess: AdminAuthSession | None = None,
) -> tuple[list[dict[str, Any]], set[str]]:
    """
    Returns the services an owner/super_admin is allowed to assign to employees:
      - ONLY services currently active for the owner (business_active_services)
      - NEVER includes OWNER_ONLY_SERVICES (`admin`)
      - ALWAYS includes MANDATORY_FOR_ALL_SERVICES (`email`) with `mandatory: True`
    """
    ent = await _compute_user_entitlement(db, actor, actor_role, sess=actor_sess)
    if ent.get("unlimited") or actor.role_code == "super_admin":
        active_set = set(ALL_SERVICE_IDS)
    else:
        active_set = set(ent.get("business_active_services") or ent.get("allowed_services") or [])

    active_set = (active_set | set(MANDATORY_FOR_ALL_SERVICES)) - set(OWNER_ONLY_SERVICES)
    items = [s for s in ALL_ERP_SERVICES if s["id"] in active_set]
    return items, active_set


def _sanitize_employee_services(requested: list[str], assignable_ids: set[str]) -> list[str]:
    """Filters employee services to owner's active services, strips `admin`, and always includes `email`."""
    cleaned = [
        str(s).strip().lower()
        for s in (requested or [])
        if str(s).strip().lower() in assignable_ids and str(s).strip().lower() not in OWNER_ONLY_SERVICES
    ]
    for mandatory_id in MANDATORY_FOR_ALL_SERVICES:
        if mandatory_id not in cleaned:
            cleaned.append(mandatory_id)
    # Preserve canonical manifest order
    order_map = {sid: idx for idx, sid in enumerate(ALL_SERVICE_IDS)}
    return sorted(set(cleaned), key=lambda x: order_map.get(x, 999))


def _parse_email_set(raw: str, extra: str = "") -> set[str]:
    out: set[str] = set()
    for part in f"{raw},{extra}".split(","):
        cleaned = part.strip().lower()
        if cleaned and "@" in cleaned:
            out.add(cleaned)
    return out


def _verify_imap_credentials_sync(email_addr: str, password: str) -> tuple[bool, str]:
    """Verify email + password directly against mail.uyol.app IMAP (993 SSL)."""
    host = (config.mail_imap_host or "mail.uyol.app").strip()
    port = int(config.mail_imap_port or 993)
    conn = None
    try:
        if config.mail_imap_ssl:
            ctx = ssl.create_default_context()
            conn = imaplib.IMAP4_SSL(host, port, ssl_context=ctx, timeout=10)
        else:
            conn = imaplib.IMAP4(host, port, timeout=10)
        conn.login(email_addr, password)
        try:
            conn.logout()
        except Exception:
            pass
        return True, "ok"
    except imaplib.IMAP4.error as exc:
        return False, f"imap_rejected: {exc}"
    except Exception as exc:
        return False, f"imap_unreachable: {exc}"
    finally:
        if conn is not None:
            try:
                conn.shutdown()
            except Exception:
                pass


async def _verify_mail_server_login(email_addr: str, password: str) -> tuple[bool, str]:
    if not config.mail_auth_enabled or not config.mail_imap_host:
        return False, "mail_auth_disabled"
    return await asyncio.to_thread(_verify_imap_credentials_sync, email_addr, password)


async def _sync_email_service(
    user: AdminUserAccount,
    *,
    event: str,
    raw_password: str | None = None,
) -> dict[str, Any]:
    """Best-effort sync of account / password to 08-email (mail.uyol.app) so 1 ERP login unlocks Webmail."""
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            r = await client.post(
                f"{config.email_service_url.rstrip('/')}/api/v1/email/internal/sync-account",
                headers={"X-Internal-Sync-Secret": config.internal_sync_secret},
                json={
                    "event": event,
                    "tenant_id": user.tenant_id,
                    "user_id": user.id,
                    "company_name": user.company_name,
                    "full_name": user.full_name,
                    "email": user.email,
                    "role_code": user.role_code,
                    "raw_password": raw_password,
                    "is_active": user.status != "suspended",
                },
            )
            if r.status_code < 300:
                return r.json()
    except Exception:
        pass
    return {"synced": False}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


async def _log_auth(
    db: AsyncSession,
    *,
    action: str,
    summary: str,
    actor_name: str = "Sistem",
    actor_email: str = "",
    actor_role: str = "system",
    entity_ref: str = "",
    path: str = "/api/v1/auth",
    ip_address: str = "127.0.0.1",
    tenant_id: str | None = None,
) -> None:
    db.add(
        AdminAuditLog(
            tenant_id=tenant_id or config.default_tenant_id,
            source_service="00-admin",
            actor_name=actor_name,
            actor_email=actor_email or (entity_ref if "@" in entity_ref else ""),
            actor_role=actor_role,
            action=action,
            entity_type="Hesab & Təhlükəsizlik",
            entity_ref=entity_ref,
            summary=summary,
            http_method="POST",
            path=path,
            ip_address=ip_address,
        )
    )


async def _get_role(db: AsyncSession, tenant_id: str, role_code: str) -> AdminRole | None:
    """
    Role resolution priority:
      1. Company-specific custom role (`tenant_id == user.tenant_id`)
      2. Platform-wide Global Role (`tenant_id == "__global__"`)
      3. Legacy fallback (`tenant_id == config.default_tenant_id`)
    """
    role = (
        await db.execute(
            select(AdminRole).where(AdminRole.tenant_id == tenant_id, AdminRole.code == role_code)
        )
    ).scalar_one_or_none()
    if role is None:
        role = (
            await db.execute(
                select(AdminRole).where(AdminRole.tenant_id == GLOBAL_ROLE_TENANT_ID, AdminRole.code == role_code)
            )
        ).scalar_one_or_none()
    if role is None and tenant_id != config.default_tenant_id:
        role = (
            await db.execute(
                select(AdminRole).where(AdminRole.tenant_id == config.default_tenant_id, AdminRole.code == role_code)
            )
        ).scalar_one_or_none()
    return role


def _serialize_role(r: AdminRole) -> dict[str, Any]:
    raw_perms = getattr(r, "permissions_json", None)
    if isinstance(raw_perms, list) and len(raw_perms) > 0:
        effective_perms = sanitize_permission_keys(raw_perms)
    else:
        effective_perms = list(DEFAULT_ROLE_PERMISSIONS.get(r.code, []))
    is_global = r.tenant_id == GLOBAL_ROLE_TENANT_ID
    return {
        "id": r.id,
        "code": r.code,
        "name": r.name,
        "description": r.description,
        "scope": "global" if is_global else "company",
        "is_global": is_global,
        "tenant_id": r.tenant_id,
        "allowed_services": r.allowed_services or [],
        "allowed_sections": getattr(r, "allowed_sections", None) or {},
        "permissions_json": effective_perms,
        "permission_count": len(effective_perms),
        "can_manage_owners": r.can_manage_owners,
        "can_manage_employees": r.can_manage_employees or any(
            k in effective_perms for k in ("admin.users.view", "admin.users.create", "admin.users.edit")
        ),
        "can_manage_roles": r.can_manage_roles or any(
            k in effective_perms for k in ("admin.roles.create", "admin.roles.edit", "admin.roles.assign")
        ),
        "can_view_audit_logs": r.can_view_audit_logs or ("admin.audit_logs.view" in effective_perms),
        "can_export_data": r.can_export_data,
        "can_manage_schema": r.can_manage_schema,
        "can_view_trips_readonly": bool(getattr(r, "can_view_trips_readonly", False))
        or ("logistics.trip.view_readonly" in effective_perms and "logistics.trip.manage" not in effective_perms),
        "is_admin_role": r.code in ("super_admin", "owner", "company_admin") or has_any_admin_permission(effective_perms),
        "is_system": r.is_system,
    }


def _central_roles_for_user(u: AdminUserAccount) -> list[str]:
    tier = getattr(u, "account_tier", None) or (
        "super_admin" if u.role_code == "super_admin" else "business" if u.role_code == "owner" else "user"
    )
    if u.role_code == "super_admin" or tier == "super_admin":
        return ["SUPER_ADMIN"]
    if u.role_code == "owner" or tier == "business":
        return ["ERP_BUSINESS_ADMIN"]
    return ["ERP_USER"]


def user_has_action_permission(u: AdminUserAccount, role: AdminRole | None, perm_key: str) -> bool:
    """Fast synchronous check for whether a user holds a given atomic action permission."""
    if u.role_code in ("super_admin", "owner"):
        return True
    role_perms = getattr(role, "permissions_json", None) if role else None
    if not (isinstance(role_perms, list) and len(role_perms) > 0):
        role_perms = DEFAULT_ROLE_PERMISSIONS.get(u.role_code, [])
    base = set(sanitize_permission_keys(role_perms))
    extras = set(sanitize_permission_keys(getattr(u, "extra_permissions", None)))
    revoked = set(sanitize_permission_keys(getattr(u, "revoked_permissions", None)))
    return perm_key in ((base | extras) - revoked)


def _employee_role_services(u: AdminUserAccount, role: AdminRole | None) -> list[str]:
    base_svcs: set[str] = set()
    if u.custom_allowed_services and len(u.custom_allowed_services) > 0:
        base_svcs.update(str(s).strip().lower() for s in u.custom_allowed_services if str(s).strip())
    elif role and role.allowed_services:
        base_svcs.update(str(s).strip().lower() for s in role.allowed_services if str(s).strip())
    else:
        base_svcs.update(["road", "logistics", "tasks", "email"])

    # Also derive required services from atomic role + user extra permissions (including Multi-Admin!)
    role_perms = getattr(role, "permissions_json", None) if role else None
    if not (isinstance(role_perms, list) and len(role_perms) > 0):
        role_perms = DEFAULT_ROLE_PERMISSIONS.get(u.role_code, [])
    extras = sanitize_permission_keys(getattr(u, "extra_permissions", None))
    revoked = set(sanitize_permission_keys(getattr(u, "revoked_permissions", None)))
    combined_perms = [k for k in (set(sanitize_permission_keys(role_perms)) | set(extras)) if k not in revoked]
    if combined_perms:
        base_svcs.update(derive_services_from_permissions(combined_perms))
    if u.role_code == "company_admin" or has_any_admin_permission(combined_perms):
        base_svcs.add("admin")
    base_svcs.add("email")
    return sorted(base_svcs)


async def _compute_user_entitlement(
    db: AsyncSession,
    u: AdminUserAccount,
    role: AdminRole | None,
    *,
    sess: AdminAuthSession | None = None,
    refresh_from_central: bool = False,
) -> dict[str, Any]:
    """
    Computes live real-time 1-month serviceLicenses entitlement for any ERP user:
      - SUPER_ADMIN / ERP_ADMIN -> all services unlimited
      - ERP_BUSINESS_ADMIN -> only enabled + unexpired services from metadata.serviceLicenses
      - ERP_USER / ERP_DRIVER -> business_active_services ∩ employee_role_or_custom_services
        (falls back to tenant's ERP_BUSINESS_ADMIN metadata from local DB or accounts.uyol.app 60s cache)
    """
    # Optional live refresh of own metadata from accounts.uyol.app on /me
    if refresh_from_central and sess is not None and central_account_client.enabled and getattr(sess, "central_access_token", ""):
        me_res = await _call_central_with_refresh(db, sess, lambda tok: central_account_client.get_me(tok))
        if me_res.get("ok"):
            acc_obj = (me_res.get("data") or {}).get("account") or me_res.get("data") or {}
            if isinstance(acc_obj, dict) and isinstance(acc_obj.get("metadata"), dict):
                u.central_metadata_json = acc_obj["metadata"]
                await db.commit()

    roles = _central_roles_for_user(u)
    own_meta = getattr(u, "central_metadata_json", None)
    if not isinstance(own_meta, dict):
        own_meta = {}

    tenant_meta: dict[str, Any] | None = None
    is_employee = "ERP_USER" in roles or "ERP_DRIVER" in roles
    own_lics = own_meta.get("serviceLicenses")
    if is_employee and not (isinstance(own_lics, dict) and len(own_lics) > 0):
        # 1. Try accounts.uyol.app tenant ERP_BUSINESS_ADMIN metadata (60s cached)
        fetched_meta = await fetch_tenant_business_admin_metadata(u.tenant_id)
        if fetched_meta:
            tenant_meta = fetched_meta
        else:
            # 2. Fallback to local tenant ERP_BUSINESS_ADMIN cached metadata
            biz_owner = (
                await db.execute(
                    select(AdminUserAccount).where(
                        AdminUserAccount.tenant_id == u.tenant_id,
                        AdminUserAccount.role_code == "owner",
                    )
                )
            ).scalars().first()
            if biz_owner and isinstance(getattr(biz_owner, "central_metadata_json", None), dict):
                tenant_meta = biz_owner.central_metadata_json

    emp_services = _employee_role_services(u, role) if is_employee else None
    return evaluate_service_licenses(
        roles=roles,
        metadata=own_meta,
        tenant_metadata=tenant_meta,
        employee_allowed_services=emp_services,
        service_ids=LICENSED_ERP_SERVICES,
    )


async def _broadcast_license_cache_clear(tenant_id: str | None = None, uid: str | None = None) -> None:
    """Flushes local 00-admin license cache and best-effort notifies sibling microservices."""
    invalidate_license_cache(tenant_id=tenant_id, uid=uid)
    urls = [
        config.logistics_service_url,
        config.tasks_service_url,
        config.finance_service_url,
        config.hr_service_url,
        config.crm_service_url,
        config.legal_service_url,
        config.analytics_service_url,
        config.email_service_url,
    ]
    payload = {"tenant_id": tenant_id, "uid": uid}
    headers = {"X-Internal-Sync-Secret": config.internal_sync_secret}
    async with httpx.AsyncClient(timeout=2.0) as client:
        for base in urls:
            if not base:
                continue
            try:
                await client.post(f"{base.rstrip('/')}/internal/cache/clear-licenses", headers=headers, json=payload)
            except Exception:
                pass


async def _resolve_company_membership_context(
    db: AsyncSession,
    user: AdminUserAccount,
    base_role: AdminRole | None,
    requested_company_id: Optional[str],
) -> tuple[AdminRole | None, AdminUserCompanyMembership | None, Optional[str]]:
    """
    Resolves the employee's active per-company Role & Permission override for `X-Company-Id`.
    - Owners & Super Admins always retain full access across every legal entity in their holding.
    - Employees with `AdminUserCompanyMembership` rows receive the EXACT role + extra/revoked
      permissions configured for the active company (e.g., Payroll enabled in Company A, disabled in Company B).
    """
    if (user.role_code or "").lower() in ("super_admin", "owner"):
        return base_role, None, requested_company_id

    rows = (
        await db.execute(
            select(AdminUserCompanyMembership)
            .where(
                AdminUserCompanyMembership.user_id == user.id,
                AdminUserCompanyMembership.is_active.is_(True),
            )
            .order_by(AdminUserCompanyMembership.created_at.asc())
        )
    ).scalars().all()
    if not rows:
        return base_role, None, requested_company_id

    chosen: AdminUserCompanyMembership | None = None
    if requested_company_id:
        chosen = next((r for r in rows if r.company_id == requested_company_id), None)
    if chosen is None:
        # Prefer the tenant's default legal entity if user has membership there, else first active membership
        def_ent = (
            await db.execute(
                select(AdminLegalEntity.id).where(
                    AdminLegalEntity.tenant_id == user.tenant_id,
                    AdminLegalEntity.is_default.is_(True),
                )
            )
        ).scalar_one_or_none()
        if def_ent:
            chosen = next((r for r in rows if r.company_id == def_ent), None)
        if chosen is None:
            chosen = rows[0]

    eff_role = await _get_role(db, user.tenant_id, chosen.role_code or user.role_code)
    return eff_role, chosen, chosen.company_id


def _serialize_user(
    u: AdminUserAccount,
    role: AdminRole | None,
    *,
    entitlement: dict[str, Any] | None = None,
    company_membership: AdminUserCompanyMembership | None = None,
    active_company_id: Optional[str] = None,
) -> dict[str, Any]:
    eff_role_code = (company_membership.role_code or u.role_code) if company_membership else u.role_code
    eff_extra_perms = (
        list(company_membership.extra_permissions or [])
        if company_membership is not None
        else list(getattr(u, "extra_permissions", None) or [])
    )
    eff_revoked_perms = (
        list(company_membership.revoked_permissions or [])
        if company_membership is not None
        else list(getattr(u, "revoked_permissions", None) or [])
    )
    eff_position = (
        (company_membership.position_title or u.position)
        if company_membership is not None
        else u.position
    )

    tier = getattr(u, "account_tier", None) or (
        "super_admin" if eff_role_code == "super_admin" else "business" if eff_role_code == "owner" else "user"
    )
    if eff_role_code == "super_admin" or tier == "super_admin":
        central_erp_role = "SUPER_ADMIN"
    elif eff_role_code == "owner" or tier == "business":
        central_erp_role = "ERP_BUSINESS_ADMIN"
    else:
        central_erp_role = "ERP_USER"

    if entitlement is None:
        own_meta = getattr(u, "central_metadata_json", None) if isinstance(getattr(u, "central_metadata_json", None), dict) else {}
        is_emp = central_erp_role in ("ERP_USER", "ERP_DRIVER")
        entitlement = evaluate_service_licenses(
            roles=[central_erp_role],
            metadata=own_meta,
            employee_allowed_services=_employee_role_services(u, role) if is_emp else None,
            service_ids=LICENSED_ERP_SERVICES,
        )

    # ONLY super_admin gets ALL_SERVICE_IDS unconditionally; owner (ERP_BUSINESS_ADMIN) & ERP_USER
    # strictly get active & unexpired services from serviceLicenses!
    if eff_role_code == "super_admin":
        allowed = list(ALL_SERVICE_IDS)
    else:
        allowed = list(entitlement.get("allowed_services") or [])

    resolved_sections = resolve_allowed_sections(
        allowed_services=allowed,
        role_code=eff_role_code,
        custom_allowed_sections=getattr(u, "custom_allowed_sections", None),
        role_allowed_sections=getattr(role, "allowed_sections", None) if role else None,
    )
    role_perms_raw = getattr(role, "permissions_json", None) if role else None
    action_permissions = resolve_user_action_permissions(
        role_code=eff_role_code,
        allowed_services=allowed,
        role_permissions=role_perms_raw if isinstance(role_perms_raw, list) and len(role_perms_raw) > 0 else None,
        extra_permissions=eff_extra_perms,
        revoked_permissions=eff_revoked_perms,
        allowed_sections=resolved_sections,
    )
    # When a per-company membership is active, also tighten allowed_services to services derived from its permissions + email
    if company_membership is not None and eff_role_code not in ("super_admin", "owner"):
        derived = set(derive_services_from_permissions(action_permissions)) | {"email"}
        allowed = [s for s in allowed if s in derived or s == "email"]
        if "email" not in allowed:
            allowed.append("email")
    action_set = set(action_permissions)
    is_admin_user = eff_role_code in ("super_admin", "owner", "company_admin") or has_any_admin_permission(action_permissions)
    if is_admin_user and "admin" not in allowed:
        allowed = ["admin", *allowed]

    perms = {
        "can_manage_owners": bool(role.can_manage_owners) if role else (eff_role_code == "super_admin"),
        "can_manage_employees": (
            eff_role_code in ("super_admin", "owner")
            or bool(role and role.can_manage_employees)
            or bool(action_set & {"admin.users.view", "admin.users.create", "admin.users.edit"})
        ),
        "can_manage_roles": (
            eff_role_code in ("super_admin", "owner")
            or bool(role and role.can_manage_roles)
            or bool(action_set & {"admin.roles.view", "admin.roles.create", "admin.roles.edit", "admin.roles.assign"})
        ),
        "can_assign_admins": eff_role_code in ("super_admin", "owner") or ("admin.admins.assign" in action_set),
        "can_view_balance": eff_role_code == "owner" or ("admin.balance.view" in action_set),
        "can_topup_balance": eff_role_code == "owner" or ("admin.balance.topup" in action_set),
        "can_view_audit_logs": (
            eff_role_code in ("super_admin", "owner")
            or bool(role and role.can_view_audit_logs)
            or ("admin.audit_logs.view" in action_set)
        ),
        "can_export_data": bool(role.can_export_data) if role else True,
        "can_manage_schema": bool(role.can_manage_schema) if role else (eff_role_code in ("super_admin", "owner")),
        "can_view_trips_readonly": (
            bool(getattr(role, "can_view_trips_readonly", False))
            if role
            else False
        )
        or ("logistics.trip.view_readonly" in action_set and "logistics.trip.manage" not in action_set),
    }
    return {
        "id": u.id,
        "central_account_uid": getattr(u, "central_account_uid", "") or "",
        "allowed_company_ids": list(getattr(u, "allowed_company_ids", None) or []),
        "active_company_id": active_company_id or "",
        "company_membership_active": company_membership is not None,
        "central_account_enabled": central_account_client.enabled,
        "central_account_url": central_account_client.base_url if central_account_client.enabled else "",
        "central_service_key_configured": central_account_client.has_service_key,
        "central_erp_role": central_erp_role,
        "tenant_id": u.tenant_id,
        "company_name": u.company_name,
        "subdomain": u.subdomain or "",
        "portal_url": config.frontend_base_url.rstrip("/"),
        "full_name": u.full_name,
        "email": u.email,
        "personal_email": u.personal_email or "",
        "primary_email": u.personal_email or u.email,
        "phone": u.phone,
        "department": u.department,
        "position": eff_position,
        "avatar_url": getattr(u, "avatar_url", "") or "",
        "account_tier": tier,
        "role_code": eff_role_code,
        "role_name": role.name if role else eff_role_code,
        "mail_auth_host": config.mail_imap_host if config.mail_auth_enabled else "",
        "allowed_services": allowed,
        "allowed_sections": resolved_sections,
        "action_permissions": action_permissions,
        "extra_permissions": sanitize_permission_keys(eff_extra_perms),
        "revoked_permissions": sanitize_permission_keys(eff_revoked_perms),
        "is_admin": is_admin_user,
        "service_licenses": entitlement.get("service_licenses") or {},
        "custom_allowed_services": u.custom_allowed_services or [],
        "custom_allowed_sections": getattr(u, "custom_allowed_sections", None) or {},
        "permissions": perms,
        "status": u.status,
        "email_verified": u.email_verified,
        "phone_verified": bool(getattr(u, "phone_verified", False)),
        "mfa_enabled": bool(getattr(u, "mfa_enabled", False)),
        "created_by_user_id": u.created_by_user_id or "",
        "created_by_uid": getattr(u, "created_by_uid", "") or "",
        "created_by_email": getattr(u, "created_by_email", "") or "",
        "created_by_type": getattr(u, "created_by_type", "") or "ADMIN",
        "created_by_name": u.created_by_name,
        "last_login_at": u.last_login_at.isoformat() if u.last_login_at else None,
        "created_at": u.created_at.isoformat() if u.created_at else None,
    }


async def _issue_invite_and_email(
    db: AsyncSession,
    *,
    user: AdminUserAccount,
    role_label: str,
    purpose: str = "invite",
    override_email: str | None = None,
) -> tuple[str, AdminEmailOutbox]:
    # Invalidate previous unused tokens for this user
    old_tokens = (
        await db.execute(
            select(AdminPasswordToken).where(
                AdminPasswordToken.user_id == user.id,
                AdminPasswordToken.used_at.is_(None),
            )
        )
    ).scalars().all()
    now = _utcnow()
    for ot in old_tokens:
        ot.used_at = now

    raw_token, token_digest = generate_opaque_token()
    db.add(
        AdminPasswordToken(
            user_id=user.id,
            token_hash=token_digest,
            purpose=purpose,
            expires_at=now + timedelta(hours=48),
        )
    )
    target_email = (override_email or user.personal_email or user.email).strip().lower()
    base_url = config.frontend_base_url.rstrip("/")
    action_url = f"{base_url}/set-password?token={raw_token}"
    login_url = f"{base_url}/login"
    subject, _body_text, delivery_status, delivery_error = send_password_setup_email(
        recipient_email=target_email,
        recipient_name=user.full_name,
        company_name=user.company_name,
        role_label=role_label,
        action_url=action_url,
        purpose=purpose,
        login_email=user.email,
        login_url=login_url,
    )
    # Never persist or expose the raw password-setup URL to owners/admins in outbox logs
    outbox = AdminEmailOutbox(
        tenant_id=user.tenant_id,
        recipient_email=target_email,
        recipient_name=user.full_name,
        recipient_role=role_label,
        subject=subject,
        action_url="",
        body_text=(
            f"Birdəfəlik şifrə linki və login məlumatları ({user.email}) "
            f"istifadəçinin əsas e-poçt ünvanına ({target_email}) göndərildi."
        ),
        delivery_status=delivery_status,
        delivery_error=delivery_error,
    )
    db.add(outbox)
    await db.flush()
    return action_url, outbox


def _serialize_reset_request(req: AdminPasswordResetRequest) -> dict[str, Any]:
    return {
        "id": req.id,
        "tenant_id": req.tenant_id,
        "requester_user_id": req.requester_user_id,
        "requester_name": req.requester_name,
        "requester_email": req.requester_email,
        "requester_role": req.requester_role,
        "target_personal_email": req.target_personal_email,
        "reason": req.reason,
        "source": req.source,
        "status": req.status,
        "approver_user_id": req.approver_user_id,
        "approver_name": req.approver_name,
        "decision_note": req.decision_note,
        "email_sent_to": req.email_sent_to,
        "outbox_id": req.outbox_id,
        "decided_at": req.decided_at.isoformat() if req.decided_at else None,
        "created_at": req.created_at.isoformat() if req.created_at else None,
    }


async def _create_password_reset_approval_request(
    db: AsyncSession,
    *,
    user: AdminUserAccount,
    source: str,
    reason: str = "",
    requested_personal_email: str = "",
) -> tuple[AdminPasswordResetRequest, list[AdminUserAccount]]:
    # Cancel any older pending requests from the same user to avoid duplicate clutter
    old_reqs = (
        await db.execute(
            select(AdminPasswordResetRequest).where(
                AdminPasswordResetRequest.requester_user_id == user.id,
                AdminPasswordResetRequest.status == "pending",
            )
        )
    ).scalars().all()
    for old_r in old_reqs:
        old_r.status = "rejected"
        old_r.decision_note = "Yeni sorğu ilə əvəz edildi."
        old_r.decided_at = _utcnow()
        old_notifs = (
            await db.execute(
                select(AdminNotification).where(
                    AdminNotification.action_entity_id == old_r.id,
                    AdminNotification.action_status == "pending",
                )
            )
        ).scalars().all()
        for on in old_notifs:
            on.action_status = "rejected"
            on.is_read = True

    personal_email = (user.personal_email or requested_personal_email or user.email).strip().lower()
    if requested_personal_email.strip() and not user.personal_email:
        user.personal_email = requested_personal_email.strip().lower()
        personal_email = user.personal_email

    req_row = AdminPasswordResetRequest(
        tenant_id=user.tenant_id,
        requester_user_id=user.id,
        requester_name=user.full_name,
        requester_email=user.email,
        requester_role=user.role_code,
        target_personal_email=personal_email,
        reason=reason.strip(),
        source=source,
        status="pending",
    )
    db.add(req_row)
    await db.flush()

    # Approvers: for employees -> company's Owners; for an Owner -> Super Admins
    if user.role_code == "owner":
        approvers = (
            await db.execute(
                select(AdminUserAccount).where(
                    AdminUserAccount.role_code == "super_admin",
                    AdminUserAccount.status == "active",
                )
            )
        ).scalars().all()
    else:
        approvers = (
            await db.execute(
                select(AdminUserAccount).where(
                    AdminUserAccount.tenant_id == user.tenant_id,
                    AdminUserAccount.role_code == "owner",
                    AdminUserAccount.status == "active",
                )
            )
        ).scalars().all()
        if not approvers:
            approvers = (
                await db.execute(
                    select(AdminUserAccount).where(
                        AdminUserAccount.role_code == "super_admin",
                        AdminUserAccount.status == "active",
                    )
                )
            ).scalars().all()

    role = await _get_role(db, user.tenant_id, user.role_code)
    role_label = role.name if role else user.role_code
    source_label = "Giriş Səhifəsi" if source == "login_page" else "Mənim Hesabım"
    reason_suffix = f" Qeyd: «{reason.strip()}»." if reason.strip() else ""

    for appr in approvers:
        db.add(
            AdminNotification(
                tenant_id=appr.tenant_id,
                recipient_user_id=appr.id,
                category="password_reset",
                severity="action_required",
                title=f"Şifrə yeniləmə icazəsi: {user.full_name}",
                message=(
                    f"{user.full_name} ({role_label}, {user.email}) «{source_label}» üzərindən şifrə yeniləmə tələb etdi.{reason_suffix} "
                    f"İcazə verdiyiniz halda şifrə yeniləmə linki əməkdaşın şəxsi e-poçtuna ({personal_email}) göndəriləcək."
                ),
                actor_name=user.full_name,
                actor_email=user.email,
                action_type="approve_password_reset",
                action_entity_id=req_row.id,
                action_status="pending",
                metadata_json={
                    "request_id": req_row.id,
                    "requester_name": user.full_name,
                    "requester_email": user.email,
                    "requester_role": role_label,
                    "target_personal_email": personal_email,
                    "source": source,
                    "reason": reason.strip(),
                },
            )
        )

    await _log_auth(
        db,
        action="PASSWORD_RESET_REQUESTED",
        summary=f"{user.full_name} ({user.email}) şifrə yeniləmə tələbi göndərdi -> Sahibkar təsdiqi gözlənilir (hədəf şəxsi mail: {personal_email}).",
        actor_name=user.full_name,
        actor_role=user.role_code,
        entity_ref=user.email,
        path=f"/api/v1/auth/{'forgot-password' if source == 'login_page' else 'request-password-reset'}",
        tenant_id=user.tenant_id,
    )
    return req_row, list(approvers)


def _is_creator_of_target(actor: AdminUserAccount, target: AdminUserAccount) -> bool:
    """
    v2.0.0 Rule: ERP_BUSINESS_ADMIN may only delete ERP_USER accounts that THEY created
    (checked via local user_id, central createdByUid, or createdByEmail).
    """
    if actor.role_code == "super_admin":
        return True
    if target.created_by_user_id and target.created_by_user_id == actor.id:
        return True
    actor_cuid = getattr(actor, "central_account_uid", "") or ""
    target_cb_uid = getattr(target, "created_by_uid", "") or ""
    if actor_cuid and target_cb_uid and actor_cuid == target_cb_uid:
        return True
    target_cb_email = (getattr(target, "created_by_email", "") or "").strip().lower()
    if target_cb_email and target_cb_email == (actor.email or "").strip().lower():
        return True
    return False


async def _call_central_with_refresh(db: AsyncSession, sess: AdminAuthSession, fn):
    """
    Executes a central API call with sess.central_access_token.
    If accounts.uyol.app responds 401 (expired access token) and sess.central_refresh_token exists,
    automatically calls POST /api/v1/auth/refresh, saves rotated tokens, and retries once.
    """
    token = getattr(sess, "central_access_token", "") or ""
    res = await fn(token)
    if (
        isinstance(res, dict)
        and not res.get("ok")
        and res.get("status_code") == 401
        and getattr(sess, "central_refresh_token", "")
    ):
        ref = await central_account_client.refresh_session(sess.central_refresh_token)
        if ref.get("ok") and ref.get("access_token"):
            sess.central_access_token = ref["access_token"]
            if ref.get("refresh_token"):
                sess.central_refresh_token = ref["refresh_token"]
            await db.commit()
            res = await fn(sess.central_access_token)
    return res


async def _upsert_user_from_central_account(
    db: AsyncSession, account_dict: dict[str, Any]
) -> AdminUserAccount:
    """Syncs/projects an authenticated accounts.uyol.app v2.0.0 user into local ERP RBAC table."""
    mapped = map_central_account_to_erp(account_dict, config.default_tenant_id)
    uid = mapped["uid"]
    email = mapped["email"]

    user: AdminUserAccount | None = None
    if uid:
        user = (
            await db.execute(select(AdminUserAccount).where(AdminUserAccount.central_account_uid == uid))
        ).scalar_one_or_none()
    if user is None and email:
        user = (
            await db.execute(select(AdminUserAccount).where(AdminUserAccount.email == email))
        ).scalar_one_or_none()

    if not mapped["is_active"]:
        if user:
            user.status = "pending_otp" if not mapped["is_verified"] else "suspended"
            await db.flush()
        if not mapped["is_verified"]:
            raise HTTPException(
                status_code=403,
                detail={
                    "code": "otp_required",
                    "email": mapped["primary_email"] or email,
                    "message": "Hesabınız hələ OTP ilə təsdiqlənməyib. Zəhmət olmasa primaryEmail ünvanınıza gələn 6 rəqəmli OTP kodunu daxil edin.",
                },
            )
        raise HTTPException(status_code=403, detail="Hesabınız Mərkəzi Hesab sistemində (accounts.uyol.app) deaktiv edilib.")

    # STRICT ERP ROLE GATE: ONLY ERP_BUSINESS_ADMIN and ERP_USER may enter ERP (applies to both new AND existing users!)
    if not mapped["has_erp_access"]:
        if user:
            sess_rows = (
                await db.execute(select(AdminAuthSession).where(AdminAuthSession.user_id == user.id))
            ).scalars().all()
            for s in sess_rows:
                s.is_revoked = True
            await db.flush()
        raise HTTPException(
            status_code=403,
            detail=(
                "ERP platformasına giriş icazəniz yoxdur. "
                "Yalnız «ERP_BUSINESS_ADMIN» və ya «ERP_USER» roluna sahib hesablar daxil ola bilər."
            ),
        )

    if user is None:
        user = AdminUserAccount(
            central_account_uid=uid,
            tenant_id=mapped["tenant_id"],
            company_name=mapped["company_name"],
            subdomain="",
            full_name=mapped["full_name"],
            email=email,
            personal_email=mapped["primary_email"] or email,
            phone=mapped["phone"],
            department=(
                "Platforma İdarəetməsi"
                if mapped["account_tier"] == "super_admin"
                else "Rəhbərlik"
                if mapped["account_tier"] == "business"
                else "Əməliyyat"
            ),
            position=(
                mapped["central_erp_role"]
                if mapped["account_tier"] == "super_admin"
                else "Şirkət Admini (ERP_BUSINESS_ADMIN)"
                if mapped["account_tier"] == "business"
                else f"Əməkdaş ({mapped['central_erp_role']})"
            ),
            account_tier=mapped["account_tier"],
            role_code=mapped["role_code"],
            central_metadata_json=mapped["metadata"],
            password_hash="",
            status="active",
            email_verified=mapped["is_verified"],
            phone_verified=mapped["phone_verified"],
            mfa_enabled=mapped["mfa_enabled"],
            created_by_uid=mapped["created_by_uid"],
            created_by_email=mapped["created_by_email"],
            created_by_type=mapped["created_by_type"] or "ADMIN",
            created_by_name=mapped["created_by_email"] or "accounts.uyol.app",
        )
        db.add(user)
        await db.flush()
        return user

    # Existing ERP projection -> keep synced with central identity & latest metadata (serviceLicenses!)
    if uid and not user.central_account_uid:
        user.central_account_uid = uid
    if mapped["full_name"] and "@" not in mapped["full_name"]:
        user.full_name = mapped["full_name"]
    if mapped["primary_email"]:
        user.personal_email = mapped["primary_email"]
    if mapped["phone"] and not user.phone:
        user.phone = mapped["phone"]
    if mapped["company_name"] and mapped["metadata"].get("companyName"):
        user.company_name = mapped["company_name"]
    if mapped["tenant_id"]:
        user.tenant_id = mapped["tenant_id"]
    if isinstance(mapped["metadata"], dict) and len(mapped["metadata"]) > 0:
        user.central_metadata_json = mapped["metadata"]
    user.email_verified = mapped["is_verified"]
    user.phone_verified = mapped["phone_verified"]
    user.mfa_enabled = mapped["mfa_enabled"]
    if mapped["created_by_uid"] and not getattr(user, "created_by_uid", ""):
        user.created_by_uid = mapped["created_by_uid"]
    if mapped["created_by_email"] and not getattr(user, "created_by_email", ""):
        user.created_by_email = mapped["created_by_email"]
    if mapped["created_by_type"]:
        user.created_by_type = mapped["created_by_type"]
    if mapped["account_tier"] == "super_admin":
        user.account_tier = "super_admin"
        user.role_code = "super_admin"
    elif mapped["account_tier"] == "business":
        user.account_tier = "business"
        user.role_code = "owner"
    else:
        user.account_tier = "user"
        if user.role_code in ("super_admin", "owner"):
            user.role_code = "dispatcher"
    if user.status in ("pending_password", "pending_otp"):
        user.status = "active"
    if user.status in ("suspended", "deleted"):
        raise HTTPException(status_code=403, detail="Hesabınız ERP-də bloklanıb və ya silinib. Rəhbərliklə əlaqə saxlayın.")
    await db.flush()
    return user


async def _create_session(
    db: AsyncSession,
    user: AdminUserAccount,
    request: Request,
    *,
    central_access_token: str = "",
    central_refresh_token: str = "",
) -> str:
    raw_token, digest = generate_opaque_token()
    ua = (request.headers.get("user-agent") or "Web Browser")[:240]
    ip = request.client.host if request.client else "127.0.0.1"
    db.add(
        AdminAuthSession(
            user_id=user.id,
            token_hash=digest,
            central_access_token=central_access_token,
            central_refresh_token=central_refresh_token,
            user_agent=ua,
            ip_address=ip,
            expires_at=_utcnow() + timedelta(days=7),
        )
    )
    user.last_login_at = _utcnow()
    return raw_token


async def get_current_auth(
    authorization: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> tuple[AdminUserAccount, AdminRole | None, AdminAuthSession]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Daxil olmamısınız. Zəhmət olmasa login olun.")
    raw = authorization.split(" ", 1)[1].strip()
    if not raw:
        raise HTTPException(status_code=401, detail="Etibarsız sessiya tokeni.")
    digest = hash_token(raw)
    sess = (
        await db.execute(
            select(AdminAuthSession).where(
                AdminAuthSession.token_hash == digest,
                AdminAuthSession.is_revoked == False,  # noqa: E712
            )
        )
    ).scalar_one_or_none()
    if not sess or _as_utc(sess.expires_at) < _utcnow():
        raise HTTPException(status_code=401, detail="Sessiyanız bitib və ya ləğv edilib. Yenidən daxil olun.")
    user = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == sess.user_id))).scalar_one_or_none()
    if not user or user.status != "active":
        raise HTTPException(status_code=403, detail="Hesabınız deaktivdir və ya hələ aktivləşdirilməyib.")
    role = await _get_role(db, user.tenant_id, user.role_code)
    return user, role, sess


# ============================================================================
# Seed Roles & Starter Demo Accounts (Idempotent)
# ============================================================================
async def seed_auth_data(db: AsyncSession) -> None:
    # Safe lightweight column migrations for existing SQLite / PostgreSQL databases
    for ddl in (
        "ALTER TABLE admin_user_accounts ADD COLUMN personal_email VARCHAR(180) DEFAULT ''",
        "ALTER TABLE admin_user_accounts ADD COLUMN subdomain VARCHAR(64) DEFAULT ''",
        "ALTER TABLE admin_user_accounts ADD COLUMN account_tier VARCHAR(24) DEFAULT 'user'",
        "ALTER TABLE admin_user_accounts ADD COLUMN central_account_uid VARCHAR(80) DEFAULT ''",
        "ALTER TABLE admin_user_accounts ADD COLUMN phone_verified BOOLEAN DEFAULT FALSE",
        "ALTER TABLE admin_user_accounts ADD COLUMN mfa_enabled BOOLEAN DEFAULT FALSE",
        "ALTER TABLE admin_user_accounts ADD COLUMN created_by_uid VARCHAR(80) DEFAULT ''",
        "ALTER TABLE admin_user_accounts ADD COLUMN created_by_email VARCHAR(180) DEFAULT ''",
        "ALTER TABLE admin_user_accounts ADD COLUMN created_by_type VARCHAR(24) DEFAULT 'ADMIN'",
        "ALTER TABLE admin_user_accounts ADD COLUMN central_metadata_json JSON DEFAULT '{}'",
        "ALTER TABLE admin_auth_sessions ADD COLUMN central_access_token TEXT DEFAULT ''",
        "ALTER TABLE admin_auth_sessions ADD COLUMN central_refresh_token TEXT DEFAULT ''",
        "ALTER TABLE admin_audit_logs ADD COLUMN field_diffs JSON DEFAULT '{}'",
        "ALTER TABLE admin_audit_logs ADD COLUMN actor_email VARCHAR(180) DEFAULT ''",
        "ALTER TABLE admin_roles ADD COLUMN can_view_trips_readonly BOOLEAN DEFAULT FALSE",
        "ALTER TABLE admin_roles ADD COLUMN allowed_sections JSON DEFAULT '{}'",
        "ALTER TABLE admin_roles ADD COLUMN permissions_json JSON DEFAULT '[]'",
        "ALTER TABLE admin_user_accounts ADD COLUMN custom_allowed_sections JSON DEFAULT '{}'",
        "ALTER TABLE admin_user_accounts ADD COLUMN extra_permissions JSON DEFAULT '[]'",
        "ALTER TABLE admin_user_accounts ADD COLUMN revoked_permissions JSON DEFAULT '[]'",
    ):
        try:
            await db.execute(text(ddl))
            await db.commit()
        except Exception:
            await db.rollback()

    tid = config.default_tenant_id
    gid = GLOBAL_ROLE_TENANT_ID

    # Migrate legacy system roles (previously seeded under `config.default_tenant_id`) to GLOBAL_ROLE_TENANT_ID
    legacy_sys_roles = (
        await db.execute(
            select(AdminRole).where(AdminRole.tenant_id == tid, AdminRole.is_system == True)  # noqa: E712
        )
    ).scalars().all()
    if legacy_sys_roles:
        existing_global_codes = {
            r[0]
            for r in (
                await db.execute(select(AdminRole.code).where(AdminRole.tenant_id == gid))
            ).all()
        }
        for lr in legacy_sys_roles:
            if lr.code in existing_global_codes:
                await db.delete(lr)
            else:
                lr.tenant_id = gid
                existing_global_codes.add(lr.code)
        await db.flush()

    has_roles = (await db.execute(select(AdminRole.id).where(AdminRole.tenant_id == gid))).first()
    if not has_roles:
        roles = [
            AdminRole(
                tenant_id=gid, code="super_admin", name="Platforma Baş Admini (Super Admin)",
                description="Əsas admin paneli: yeni şirkət sahibkarı hesabları yaradır və bütün platformanı idarə edir.",
                allowed_services=list(ALL_SERVICE_IDS),
                can_manage_owners=True, can_manage_employees=True, can_manage_roles=True,
                can_view_audit_logs=True, can_export_data=True, can_manage_schema=True, is_system=True,
            ),
            AdminRole(
                tenant_id=gid, code="owner", name="Şirkət Sahibkarı (Owner)",
                description="Şirkətinin bütün modullarına tam icazə; əməkdaş hesabları yaradır və rolları təyin edir.",
                allowed_services=list(ALL_SERVICE_IDS),
                can_manage_owners=False, can_manage_employees=True, can_manage_roles=True,
                can_view_audit_logs=True, can_export_data=True, can_manage_schema=True, is_system=True,
            ),
            AdminRole(
                tenant_id=gid, code="manager", name="Əməliyyat Meneceri",
                description="Lojistika, Tapşırıqlar, CRM, Hüquq və Statistika idarəetməsi.",
                allowed_services=["logistics", "tasks", "crm", "legal", "analytics"],
                can_manage_employees=False, can_export_data=True, can_manage_schema=True, is_system=True,
            ),
            AdminRole(
                tenant_id=gid, code="dispatcher", name="Dispetçer",
                description="Daşımalar, TIR parkı, əlavə xərclər, tapşırıqlar və komanda çatı.",
                allowed_services=["logistics", "tasks"],
                can_export_data=True, is_system=True,
            ),
            AdminRole(
                tenant_id=gid, code="accountant", name="Baş Mühasib / Maliyyəçi",
                description="Maliyyə (1C), fakturalar, e-Qaimə, bank/kassa və statistika.",
                allowed_services=["finance", "tasks", "analytics"],
                can_export_data=True, is_system=True,
            ),
            AdminRole(
                tenant_id=gid, code="hr_manager", name="HR Menecer",
                description="İnsan Resursları, sürücü sənədləri, əməkhaqqı, ad günləri və komanda çatı.",
                allowed_services=["hr", "tasks", "analytics"],
                can_export_data=True, is_system=True,
            ),
            AdminRole(
                tenant_id=gid, code="sales_crm", name="Satış & CRM Meneceri",
                description="CRM, müştəri bazası, qiymət təklifləri, sosial media inbox və tapşırıqlar.",
                allowed_services=["crm", "tasks", "analytics"],
                can_export_data=True, is_system=True,
            ),
            AdminRole(
                tenant_id=gid, code="legal_broker", name="Hüquqşünas & Gömrük Brokeri",
                description="Hüquq & Gömrük (DGK), sənəd arxivi, şablonlar, CMR iddialar və tapşırıqlar.",
                allowed_services=["legal", "logistics", "tasks"],
                can_export_data=True, is_system=True,
            ),
            AdminRole(
                tenant_id=gid, code="warehouse", name="Anbar (WMS) Operatoru",
                description="Anbar qəbulu, stok izləmə və tapşırıqlar.",
                allowed_services=["logistics", "tasks"],
                can_export_data=False, is_system=True,
            ),
            AdminRole(
                tenant_id=gid, code="viewer", name="Müşahidəçi (Yalnız Baxış)",
                description="Yalnız statistika və əməliyyatlara baxış.",
                allowed_services=["analytics", "tasks"],
                can_export_data=False, is_system=True,
            ),
        ]
        db.add_all(roles)
        await db.flush()

    # Ensure new Multi-Admin (`company_admin`) and `marketing_web` roles exist & backfill `permissions_json`
    existing_roles = (await db.execute(select(AdminRole).where(AdminRole.tenant_id == gid))).scalars().all()
    existing_codes = {r.code for r in existing_roles}
    if "company_admin" not in existing_codes:
        ca_perms = list(DEFAULT_ROLE_PERMISSIONS["company_admin"])
        ca_role = AdminRole(
            tenant_id=gid,
            code="company_admin",
            name="Admin (Şirkət Admini)",
            description="Birdən çox əməkdaşa təyin edilə bilən Şirkət Admini: hesablar, rollar, icazələr və əməliyyat idarəetməsi (Balans ayrıca icazə ilə).",
            allowed_services=derive_services_from_permissions(ca_perms),
            permissions_json=ca_perms,
            can_manage_owners=False,
            can_manage_employees=True,
            can_manage_roles=True,
            can_view_audit_logs=True,
            can_export_data=True,
            can_manage_schema=True,
            is_system=True,
        )
        db.add(ca_role)
        existing_roles.append(ca_role)
    if "marketing_web" not in existing_codes:
        mw_perms = list(DEFAULT_ROLE_PERMISSIONS["marketing_web"])
        mw_role = AdminRole(
            tenant_id=gid,
            code="marketing_web",
            name="Marketinq & Web Meneceri",
            description="Landing page studiyası, sosial media inbox, kampaniyalar və müraciətlər.",
            allowed_services=derive_services_from_permissions(mw_perms),
            permissions_json=mw_perms,
            can_export_data=True,
            is_system=True,
        )
        db.add(mw_role)
        existing_roles.append(mw_role)
    for er in existing_roles:
        if (not getattr(er, "permissions_json", None)) and er.code in DEFAULT_ROLE_PERMISSIONS:
            er.permissions_json = list(DEFAULT_ROLE_PERMISSIONS[er.code])
            if er.code not in ("super_admin", "owner"):
                derived = derive_services_from_permissions(er.permissions_json)
                if er.code == "company_admin" and "admin" not in derived:
                    derived.append("admin")
                er.allowed_services = derived
    await db.flush()

    # Remove legacy demo/test accounts if they exist from earlier test deployments
    demo_emails = ("elshan@uyol.az", "kamran@uyol.az", "aynura@uyol.az", "nigar@uyol.az")
    demo_rows = (
        await db.execute(select(AdminUserAccount).where(AdminUserAccount.email.in_(demo_emails)))
    ).scalars().all()
    for dr in demo_rows:
        await db.delete(dr)
    if demo_rows:
        await db.flush()

    # Ensure at least one real Super Admin exists (NEVER create demo accounts or hardcoded passwords!)
    has_super = (
        await db.execute(select(AdminUserAccount.id).where(AdminUserAccount.role_code == "super_admin"))
    ).first()
    if not has_super:
        admin_email = (config.bootstrap_admin_email or "admin@uyol.app").strip().lower()
        raw_pw = (config.bootstrap_admin_password or "").strip()
        generated = False
        if not raw_pw:
            raw_pw = secrets.token_urlsafe(15)
            generated = True
        super_adm = AdminUserAccount(
            tenant_id=tid,
            company_name="UYOL Platforma Administrasiyası",
            subdomain="",
            full_name="UYOL Baş Admin",
            email=admin_email,
            personal_email=admin_email,
            phone="",
            department="Platforma Admin",
            position="Baş Administrator",
            role_code="super_admin",
            password_hash=hash_password(raw_pw),
            status="active",
            email_verified=True,
            created_by_name="Sistem",
        )
        db.add(super_adm)
        if generated:
            print(
                f"[UYOL BOOTSTRAP] Initial Super Admin created: {admin_email} | One-time password: {raw_pw}",
                flush=True,
            )
    await db.commit()


# ============================================================================
# Schemas
# ============================================================================
class LoginRequest(BaseModel):
    email: str = Field(default="", max_length=180)
    identifier: str = Field(default="", max_length=180)
    password: str = Field(..., min_length=1, max_length=128)


class MfaLoginVerifyRequest(BaseModel):
    mfa_challenge_token: str = Field(..., min_length=10, max_length=512)
    code: str = Field(..., min_length=6, max_length=32)


class RegistrationVerifyOtpRequest(BaseModel):
    email: str = Field(..., min_length=4, max_length=180)
    code: str = Field(..., min_length=4, max_length=16)


class RegistrationResendOtpRequest(BaseModel):
    email: str = Field(..., min_length=4, max_length=180)


class CentralForgotPasswordRequest(BaseModel):
    identifier: str = Field(..., min_length=2, max_length=180)


class CentralResetPasswordConfirmRequest(BaseModel):
    email: str = ""
    otp: str = Field(..., min_length=4, max_length=64)
    new_password: str = Field(..., min_length=6, max_length=128)


class AcceptInvitationBody(BaseModel):
    token: str = Field(..., min_length=6, max_length=256)
    password: str = Field(..., min_length=6, max_length=128)
    username: str = ""
    first_name: str = ""
    last_name: str = ""
    phone_number: str = ""


class MfaEnableBody(BaseModel):
    code: str = Field(..., min_length=6, max_length=16)


class MfaPasswordCodeBody(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    code: str = Field(..., min_length=6, max_length=32)


class ChangeEmailRequestBody(BaseModel):
    new_email: str = Field(..., min_length=4, max_length=180)
    current_password: str = Field(..., min_length=1, max_length=128)


class OtpConfirmBody(BaseModel):
    code: str = Field(..., min_length=4, max_length=64)


class DeleteMeBody(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)


class AdminResetPasswordBody(BaseModel):
    new_password: str = Field(..., min_length=6, max_length=128)
    revoke_sessions: bool = True


class AdminVerifyEmployeeOtpBody(BaseModel):
    code: str = Field(..., min_length=4, max_length=16)


class SetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=16, max_length=200)
    new_password: str = Field(..., min_length=8, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: str = Field(..., min_length=4, max_length=180)
    personal_email: str = ""
    reason: str = ""


class RequestPasswordResetBody(BaseModel):
    personal_email: str = ""
    reason: str = ""


class ApproveResetRequestBody(BaseModel):
    target_email: Optional[str] = None
    decision_note: str = ""


class RejectResetRequestBody(BaseModel):
    decision_note: str = ""


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)


class ProfilePatchRequest(BaseModel):
    full_name: Optional[str] = None
    personal_email: Optional[str] = None
    phone: Optional[str] = None
    position: Optional[str] = None
    avatar_url: Optional[str] = None


class CreateOwnerRequest(BaseModel):
    company_name: str = Field(..., min_length=2, max_length=160)
    subdomain: str = ""
    full_name: str = Field(..., min_length=2, max_length=140)
    email: str = Field(..., min_length=4, max_length=180)
    personal_email: str = ""
    phone: str = ""
    position: str = "Təsisçi & Sahibkar"


class CreateEmployeeRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=140)
    email: str = Field(..., min_length=4, max_length=180)
    personal_email: str = ""
    phone: str = ""
    department: str = "Əməliyyat"
    position: str = ""
    role_code: str = "dispatcher"
    initial_password: str = ""
    custom_allowed_services: list[str] = Field(default_factory=list)
    custom_allowed_sections: dict[str, list[str]] = Field(default_factory=dict)
    extra_permissions: list[str] = Field(default_factory=list)
    revoked_permissions: list[str] = Field(default_factory=list)


class InternalMailAccountSyncRequest(BaseModel):
    email: str = Field(..., min_length=4, max_length=180)
    full_name: str = Field(..., min_length=2, max_length=140)
    company_name: str = "UYOL Logistics MMC"
    account_tier: str = "business"  # super_admin | business | user
    role_code: str = ""  # defaults to super_admin / owner / dispatcher based on account_tier
    tenant_id: str = ""
    phone: str = ""
    status: str = "active"  # active | suspended


class AccountUpdateRequest(BaseModel):
    full_name: Optional[str] = None
    personal_email: Optional[str] = None
    phone: Optional[str] = None
    department: Optional[str] = None
    position: Optional[str] = None
    role_code: Optional[str] = None
    custom_allowed_services: Optional[list[str]] = None
    custom_allowed_sections: Optional[dict[str, list[str]]] = None
    extra_permissions: Optional[list[str]] = None
    revoked_permissions: Optional[list[str]] = None
    status: Optional[str] = None  # active | suspended


class RoleCreateRequest(BaseModel):
    code: str = Field(..., min_length=2, max_length=48)
    name: str = Field(..., min_length=2, max_length=120)
    description: str = ""
    allowed_services: list[str] = Field(default_factory=lambda: ["road", "logistics", "tasks", "email"])
    permissions_json: list[str] = Field(default_factory=list)
    can_manage_employees: bool = False
    can_manage_roles: bool = False
    can_view_audit_logs: bool = False
    can_export_data: bool = True
    can_manage_schema: bool = False
    can_view_trips_readonly: bool = False


class RoleUpdateRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    allowed_services: Optional[list[str]] = None
    permissions_json: Optional[list[str]] = None
    can_manage_employees: Optional[bool] = None
    can_manage_roles: Optional[bool] = None
    can_view_audit_logs: Optional[bool] = None
    can_export_data: Optional[bool] = None
    can_manage_schema: Optional[bool] = None
    can_view_trips_readonly: Optional[bool] = None


RESERVED_SUBDOMAINS = {"www", "api", "mail", "smtp", "imap", "pop", "ftp", "ns1", "ns2", "cdn", "static", "admin"}


def _clean_subdomain(raw: str) -> str:
    return re.sub(r"[^a-z0-9-]+", "-", raw.strip().lower()).strip("-")[:48]


@router.get("/tenant-info")
async def get_tenant_info(
    request: Request,
    subdomain: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Resolves company branding & tenant metadata from *.uyol.app subdomain or ?subdomain=."""
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(":")[0].lower()
    sub = _clean_subdomain(subdomain or "")
    base_dom = config.base_domain.lower()
    if not sub and host.endswith(f".{base_dom}"):
        sub = _clean_subdomain(host[: -(len(base_dom) + 1)].split(".")[0])

    if not sub or sub in ("www", "admin", "erp", "app"):
        return {
            "found": True,
            "is_admin_portal": sub == "admin",
            "subdomain": sub or "admin",
            "base_domain": config.base_domain,
            "company_name": "UYOL Logistics ERP",
            "tenant_id": config.default_tenant_id,
        }

    owner = (
        await db.execute(
            select(AdminUserAccount).where(
                AdminUserAccount.subdomain == sub,
                AdminUserAccount.role_code == "owner",
            )
        )
    ).scalar_one_or_none()
    if not owner:
        owner = (
            await db.execute(select(AdminUserAccount).where(AdminUserAccount.subdomain == sub))
        ).scalars().first()
    if not owner:
        return {
            "found": False,
            "is_admin_portal": False,
            "subdomain": sub,
            "base_domain": config.base_domain,
            "company_name": "UYOL Logistics ERP",
            "tenant_id": None,
        }
    return {
        "found": True,
        "is_admin_portal": False,
        "subdomain": owner.subdomain,
        "base_domain": config.base_domain,
        "company_name": owner.company_name,
        "tenant_id": owner.tenant_id,
        "portal_url": f"{config.url_scheme}://{owner.subdomain}.{config.base_domain}",
    }


@router.get("/tls-check")
async def caddy_on_demand_tls_check(
    domain: str = Query(..., min_length=3),
    db: AsyncSession = Depends(get_db),
):
    """Caddy On-Demand TLS ask endpoint: returns 200 only for uyol.app & registered company subdomains."""
    dom = domain.strip().lower().split(":")[0]
    base_dom = config.base_domain.lower()
    if dom == base_dom or dom in (f"www.{base_dom}", f"admin.{base_dom}", f"erp.{base_dom}", f"uyol.{base_dom}"):
        return {"allowed": True, "domain": dom}
    if not dom.endswith(f".{base_dom}"):
        raise HTTPException(status_code=403, detail="Domain icazəli deyil.")
    sub = _clean_subdomain(dom[: -(len(base_dom) + 1)])
    if not sub or "." in dom[: -(len(base_dom) + 1)]:
        raise HTTPException(status_code=403, detail="Yanlış subdomain formatı.")
    exists = (await db.execute(select(AdminUserAccount.id).where(AdminUserAccount.subdomain == sub))).first()
    if not exists:
        raise HTTPException(status_code=403, detail="Qeydiyyatdan keçməmiş şirkət subdomain-i.")
    return {"allowed": True, "domain": dom, "subdomain": sub}


# ============================================================================
# 1. PUBLIC LOGIN (account.uyol.app + MFA), INVITE-LINK SETUP & WEBHOOK SYNC
# ============================================================================
@router.post("/login")
async def login(body: LoginRequest, request: Request, db: AsyncSession = Depends(get_db)):
    """
    Central Account (https://account.uyol.app) Primary Authentication:
    1. Authenticates identifier (email / username / phone) + password against account.uyol.app.
       - Supports 2FA / MFA challenge (`mfa_required: true`, `mfa_challenge_token`).
       - Projects central roles (`SUPER_ADMIN`, `ADMIN`/`OWNER`, `ERP:*`, `EMPLOYEE`) into ERP RBAC.
       - Stores central access/refresh token on the ERP session so logout & password-change stay synced.
    2. Optional legacy mail.uyol.app IMAP auth if MAIL_AUTH_ENABLED=true.
    3. Optional local password fallback only when allowed (for offline/bootstrap accounts without central_account_uid).
    4. Best-effort syncs credentials to 08-email (mail.uyol.app Webmail) so 1 login unlocks email too.
    """
    identifier = (body.identifier or body.email or "").strip()
    if not identifier:
        raise HTTPException(status_code=422, detail="E-poçt, istifadəçi adı və ya telefon nömrəsi daxil edin.")

    email_lookup = identifier.lower()
    user = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.email == email_lookup))).scalar_one_or_none()
    ip = request.client.host if request.client else "127.0.0.1"
    ua = (request.headers.get("user-agent") or "UYOL ERP Web")[:120]

    auth_via = "local_fallback"
    central_access_token = ""
    central_refresh_token = ""
    authenticated = False
    last_reason = "invalid_credentials"

    # 1. Primary: U-Yol Central Account API v2.0.0 (https://accounts.uyol.app)
    if central_account_client.enabled:
        c_res = await central_account_client.login(identifier, body.password, device_name=ua)
        if c_res.get("ok"):
            if c_res.get("mfa_required"):
                return {
                    "mfa_required": True,
                    "mfa_challenge_token": c_res.get("mfa_challenge_token") or "",
                    "expires_in_seconds": c_res.get("expires_in_seconds") or 300,
                    "auth_provider": "accounts.uyol.app",
                }
            account_dict = c_res.get("account") or {}
            user = await _upsert_user_from_central_account(db, account_dict)
            central_access_token = c_res.get("access_token") or ""
            central_refresh_token = c_res.get("refresh_token") or ""
            auth_via = "accounts.uyol.app"
            authenticated = True
        else:
            last_reason = str(c_res.get("error") or "central_rejected")
            c_status = c_res.get("status_code")
            if not c_res.get("unreachable"):
                if c_status == 423:
                    raise HTTPException(
                        status_code=423,
                        detail="Ardıcıl səhv şifrə cəhdlərinə görə hesabınız müvəqqəti kilidlənib. Bir qədər gözləyin və ya Şirkət Adminindən (ERP_BUSINESS_ADMIN) kilidi açmasını istəyin.",
                    )
                if c_status == 429:
                    raise HTTPException(
                        status_code=429,
                        detail="Çox sayda giriş cəhdi edildi. Zəhmət olmasa bir neçə dəqiqə sonra yenidən cəhd edin.",
                    )
                if c_status == 403:
                    # Per v2.0.0 spec: 403 on login means email/OTP not yet verified or account inactive
                    otp_email = (user.personal_email or user.email) if user else (identifier if "@" in identifier else "")
                    raise HTTPException(
                        status_code=403,
                        detail={
                            "code": "otp_required",
                            "email": otp_email,
                            "message": f"Hesabınız hələ aktiv deyil və ya e-poçt OTP təsdiqi tamamlanmayıb ({last_reason}). Primary e-poçtunuza gələn 6 rəqəmli OTP kodu ilə hesabınızı aktivləşdirin.",
                        },
                    )
                # If account is already linked to central DB and central explicitly rejected credentials, fail fast!
                if user and getattr(user, "central_account_uid", ""):
                    await _log_auth(
                        db,
                        action="LOGIN_FAILED",
                        summary=f"Mərkəzi Hesab (accounts.uyol.app) giriş rədd edildi ({last_reason}): {identifier}",
                        actor_name=user.full_name,
                        actor_role=user.role_code,
                        entity_ref=user.email,
                        path="/api/v1/auth/login",
                        ip_address=ip,
                        tenant_id=user.tenant_id,
                    )
                    await db.commit()
                    raise HTTPException(status_code=401, detail="E-poçt/istifadəçi adı və ya şifrə yanlışdır (accounts.uyol.app).")

    # 2. Legacy / Optional: mail.uyol.app IMAP
    if not authenticated and config.mail_auth_enabled and "@" in email_lookup:
        imap_ok, imap_reason = await _verify_mail_server_login(email_lookup, body.password)
        if imap_ok:
            if not user:
                super_set = _parse_email_set(config.super_admin_emails, config.bootstrap_admin_email)
                business_set = _parse_email_set(config.business_admin_emails)
                local_part, _, domain_part = email_lookup.partition("@")
                pretty_name = " ".join(w.capitalize() for w in re.split(r"[._-]+", local_part) if w) or email_lookup
                if email_lookup in super_set:
                    user = AdminUserAccount(
                        tenant_id=config.default_tenant_id,
                        company_name="UYOL Platforması",
                        subdomain="",
                        full_name=pretty_name,
                        email=email_lookup,
                        personal_email=email_lookup,
                        department="Platforma İdarəetməsi",
                        position="Super Admin",
                        account_tier="super_admin",
                        role_code="super_admin",
                        password_hash="",
                        status="active",
                        email_verified=True,
                        created_by_name="mail.uyol.app",
                    )
                    db.add(user)
                    await db.flush()
                elif email_lookup in business_set:
                    slug = _clean_subdomain(domain_part.split(".")[0] if domain_part != "uyol.app" else local_part)[:36] or "company"
                    new_tid = config.default_tenant_id if slug in ("uyol", "u-yol") else f"tenant-{slug}"
                    user = AdminUserAccount(
                        tenant_id=new_tid,
                        company_name=f"{pretty_name} MMC",
                        subdomain="",
                        full_name=pretty_name,
                        email=email_lookup,
                        personal_email=email_lookup,
                        department="Rəhbərlik",
                        position="Şirkət Hesabı (Business)",
                        account_tier="business",
                        role_code="owner",
                        password_hash="",
                        status="active",
                        email_verified=True,
                        created_by_name="mail.uyol.app",
                    )
                    db.add(user)
                    await db.flush()
                else:
                    raise HTTPException(
                        status_code=403,
                        detail="E-poçtunuz mail.uyol.app serverində təsdiqləndi, lakin ERP roluna bağlanmayıb.",
                    )
            if user.status == "suspended":
                raise HTTPException(status_code=403, detail="Hesabınız bloklanıb. Rəhbərliklə əlaqə saxlayın.")
            if user.status == "pending_password":
                user.status = "active"
                user.email_verified = True
            auth_via = "mail.uyol.app"
            authenticated = True
        else:
            last_reason = imap_reason

    # 3. Local password fallback (offline dev / bootstrap / invite-set password before central sync)
    if not authenticated:
        allow_local = bool(
            config.central_account_allow_local_fallback if central_account_client.enabled else config.mail_auth_allow_local_fallback
        )
        if not user:
            raise HTTPException(
                status_code=401,
                detail="E-poçt/istifadəçi adı və ya şifrə yanlışdır.",
            )
        if user.status == "pending_password":
            raise HTTPException(
                status_code=403,
                detail="Hesabınız hələ aktivləşdirilməyib. Dəvət linki ilə şifrə təyin edin.",
            )
        if user.status == "suspended":
            raise HTTPException(status_code=403, detail="Hesabınız bloklanıb. Rəhbərliklə əlaqə saxlayın.")

        local_ok = bool(allow_local and user.password_hash and verify_password(body.password, user.password_hash))
        if not local_ok:
            await _log_auth(
                db,
                action="LOGIN_FAILED",
                summary=f"Yanlış şifrə cəhdi ({last_reason}): {identifier}",
                actor_name=user.full_name,
                actor_role=user.role_code,
                entity_ref=user.email,
                path="/api/v1/auth/login",
                ip_address=ip,
                tenant_id=user.tenant_id,
            )
            await db.commit()
            raise HTTPException(status_code=401, detail="E-poçt/istifadəçi adı və ya şifrə yanlışdır.")
        auth_via = "local_fallback"

    token = await _create_session(
        db,
        user,
        request,
        central_access_token=central_access_token,
        central_refresh_token=central_refresh_token,
    )
    role = await _get_role(db, user.tenant_id, user.role_code)
    await _log_auth(
        db,
        action="LOGIN",
        summary=f"Sistemə daxil oldu ({auth_via}): {user.full_name} ({user.role_code})",
        actor_name=user.full_name,
        actor_role=user.role_code,
        entity_ref=user.email,
        path="/api/v1/auth/login",
        ip_address=ip,
        tenant_id=user.tenant_id,
    )
    await db.commit()
    await _sync_email_service(user, event="login_sync", raw_password=body.password)
    entitlement = await _compute_user_entitlement(db, user, role)
    serialized = _serialize_user(user, role, entitlement=entitlement)
    return {
        "mfa_required": False,
        "access_token": token,
        "token_type": "bearer",
        "auth_provider": auth_via,
        "allowed_services": serialized["allowed_services"],
        "service_licenses": serialized["service_licenses"],
        "user": serialized,
    }


@router.post("/login/mfa")
async def login_verify_mfa(body: MfaLoginVerifyRequest, request: Request, db: AsyncSession = Depends(get_db)):
    """Completes 2FA / MFA login challenge issued by https://accounts.uyol.app."""
    if not central_account_client.enabled:
        raise HTTPException(status_code=400, detail="Mərkəzi Hesab MFA inteqrasiyası aktiv deyil.")
    c_res = await central_account_client.verify_mfa(body.mfa_challenge_token, body.code)
    if not c_res.get("ok"):
        raise HTTPException(status_code=401, detail=c_res.get("error") or "MFA təsdiqləmə kodu yanlışdır və ya vaxtı bitib.")

    user = await _upsert_user_from_central_account(db, c_res.get("account") or {})
    token = await _create_session(
        db,
        user,
        request,
        central_access_token=c_res.get("access_token") or "",
        central_refresh_token=c_res.get("refresh_token") or "",
    )
    role = await _get_role(db, user.tenant_id, user.role_code)
    ip = request.client.host if request.client else "127.0.0.1"
    await _log_auth(
        db,
        action="LOGIN_MFA",
        summary=f"MFA ilə sistemə daxil oldu (accounts.uyol.app): {user.full_name} ({user.role_code})",
        actor_name=user.full_name,
        actor_role=user.role_code,
        entity_ref=user.email,
        path="/api/v1/auth/login/mfa",
        ip_address=ip,
        tenant_id=user.tenant_id,
    )
    await db.commit()
    entitlement = await _compute_user_entitlement(db, user, role)
    serialized = _serialize_user(user, role, entitlement=entitlement)
    return {
        "mfa_required": False,
        "access_token": token,
        "token_type": "bearer",
        "auth_provider": "accounts.uyol.app",
        "allowed_services": serialized["allowed_services"],
        "service_licenses": serialized["service_licenses"],
        "user": serialized,
    }


@router.post("/registration/verify-otp")
async def verify_registration_otp(
    body: RegistrationVerifyOtpRequest, request: Request, db: AsyncSession = Depends(get_db)
):
    """
    v2.0.0 Mandatory Registration OTP Verification for ERP_BUSINESS_ADMIN & ERP_USER:
    Activates account in https://accounts.uyol.app (`isActive: true`, `emailVerified: true`) and logs in.
    """
    c_res = await central_account_client.verify_registration_otp(body.email, body.code)
    if not c_res.get("ok"):
        raise HTTPException(
            status_code=c_res.get("status_code") or 400,
            detail=c_res.get("error") or "OTP kodu yanlışdır və ya müddəti bitib.",
        )

    account_dict = c_res.get("account") or {}
    if account_dict:
        user = await _upsert_user_from_central_account(db, account_dict)
        token = await _create_session(
            db,
            user,
            request,
            central_access_token=c_res.get("access_token") or "",
            central_refresh_token=c_res.get("refresh_token") or "",
        )
        role = await _get_role(db, user.tenant_id, user.role_code)
        await _log_auth(
            db,
            action="OTP_ACTIVATED",
            summary=f"Hesab qeydiyyat OTP kodu ilə aktivləşdirildi: {user.email}",
            actor_name=user.full_name,
            actor_role=user.role_code,
            entity_ref=user.email,
            path="/api/v1/auth/registration/verify-otp",
            tenant_id=user.tenant_id,
        )
        await db.commit()
        return {
            "activated": True,
            "access_token": token,
            "token_type": "bearer",
            "auth_provider": "accounts.uyol.app",
            "user": _serialize_user(user, role),
        }

    # If central API returned ok without embedded account, mark local user active
    email_low = body.email.strip().lower()
    local_u = (
        await db.execute(
            select(AdminUserAccount).where(
                (AdminUserAccount.personal_email == email_low) | (AdminUserAccount.email == email_low)
            )
        )
    ).scalars().first()
    if local_u:
        local_u.status = "active"
        local_u.email_verified = True
        await db.commit()
    return {"activated": True, "message": "Hesabınız OTP ilə təsdiqləndi. İndi daxil ola bilərsiniz."}


@router.post("/registration/resend-otp")
async def resend_registration_otp(body: RegistrationResendOtpRequest):
    """Resends 6-digit registration OTP to primaryEmail via https://accounts.uyol.app."""
    c_res = await central_account_client.resend_registration_otp(body.email)
    if not c_res.get("ok"):
        raise HTTPException(
            status_code=c_res.get("status_code") or 400,
            detail=c_res.get("error") or "OTP yenidən göndərilə bilmədi.",
        )
    return {"sent": True, "message": f"Yeni 6 rəqəmli təsdiq OTP kodu {body.email.strip().lower()} ünvanına göndərildi."}


@router.post("/central/forgot-password")
async def central_forgot_password(body: CentralForgotPasswordRequest):
    """Triggers 6-digit password-recovery OTP to account's primaryEmail on https://accounts.uyol.app."""
    c_res = await central_account_client.forgot_password(body.identifier)
    if not c_res.get("ok"):
        raise HTTPException(
            status_code=c_res.get("status_code") or 400,
            detail=c_res.get("error") or "OTP sorğusu uğursuz oldu.",
        )
    return {
        "sent": True,
        "message": "6 rəqəmli şifrə bərpa OTP kodu hesabın əsas e-poçt (primaryEmail) ünvanına göndərildi.",
    }


@router.post("/central/reset-password")
async def central_reset_password(body: CentralResetPasswordConfirmRequest, db: AsyncSession = Depends(get_db)):
    """Confirms 6-digit OTP & sets new password on https://accounts.uyol.app (unlocks + revokes sessions)."""
    c_res = await central_account_client.reset_password_with_otp(
        email=body.email, otp=body.otp, new_password=body.new_password
    )
    if not c_res.get("ok"):
        raise HTTPException(
            status_code=c_res.get("status_code") or 400,
            detail=c_res.get("error") or "OTP yanlışdır və ya vaxtı bitib.",
        )
    if body.email.strip():
        em = body.email.strip().lower()
        u = (
            await db.execute(
                select(AdminUserAccount).where((AdminUserAccount.email == em) | (AdminUserAccount.personal_email == em))
            )
        ).scalars().first()
        if u:
            u.password_hash = hash_password(body.new_password)
            if u.status in ("pending_password", "pending_otp"):
                u.status = "active"
            old_s = (await db.execute(select(AdminAuthSession).where(AdminAuthSession.user_id == u.id))).scalars().all()
            for s in old_s:
                s.is_revoked = True
            await db.commit()
    return {"reset": True, "message": "Şifrəniz uğurla yeniləndi. Yeni şifrənizlə daxil ola bilərsiniz."}


@router.post("/invitations/accept")
async def accept_central_invitation(body: AcceptInvitationBody, request: Request, db: AsyncSession = Depends(get_db)):
    """Accepts an admin invitation token from https://accounts.uyol.app."""
    c_res = await central_account_client.accept_invitation(
        token=body.token,
        password=body.password,
        username=body.username,
        first_name=body.first_name,
        last_name=body.last_name,
        phone_number=body.phone_number,
    )
    if not c_res.get("ok"):
        raise HTTPException(
            status_code=c_res.get("status_code") or 400,
            detail=c_res.get("error") or "Dəvət tokeni etibarsızdır və ya vaxtı bitib.",
        )
    data = c_res.get("data") or {}
    acc = data.get("account") or {}
    if acc:
        user = await _upsert_user_from_central_account(db, acc)
        token = await _create_session(
            db,
            user,
            request,
            central_access_token=data.get("accessToken") or "",
            central_refresh_token=data.get("refreshToken") or "",
        )
        role = await _get_role(db, user.tenant_id, user.role_code)
        await db.commit()
        return {"accepted": True, "access_token": token, "user": _serialize_user(user, role)}
    return {"accepted": True, "data": data}


@router.post("/webhooks/central-account")
async def central_account_webhook(
    request: Request,
    x_webhook_secret: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """
    Webhook receiver for real-time account & license push events from https://accounts.uyol.app
    (account.created, account.updated, account.roles_updated, account.suspended, account.deleted).
    Verifies either direct secret header (X-Webhook-Secret / X-Internal-Sync-Secret) OR
    HMAC-SHA256 signature header (X-Webhook-Signature / X-UYol-Signature / X-Signature).
    """
    import hashlib
    import hmac
    import json

    raw_body = await request.body()
    expected = (config.central_account_webhook_secret or config.internal_sync_secret or "").strip()
    if expected:
        provided_secret = (x_webhook_secret or x_internal_sync_secret or "").strip()
        sig_hdr = (
            request.headers.get("x-webhook-signature")
            or request.headers.get("x-uyol-signature")
            or request.headers.get("x-signature")
            or ""
        ).strip()
        sig_clean = sig_hdr.split("=", 1)[1].strip() if sig_hdr.lower().startswith("sha256=") else sig_hdr
        expected_hmac = hmac.new(expected.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()

        secret_ok = bool(provided_secret and hmac.compare_digest(provided_secret, expected))
        hmac_ok = bool(sig_clean and hmac.compare_digest(sig_clean.lower(), expected_hmac.lower()))
        if not (secret_ok or hmac_ok):
            raise HTTPException(status_code=403, detail="Etibarsız webhook imzası və ya açarı.")

    payload = json.loads(raw_body.decode("utf-8")) if raw_body else {}
    event = str(payload.get("event") or payload.get("type") or "").strip().lower()
    data = payload.get("data") or payload.get("payload") or payload
    uid = str(data.get("uid") or data.get("account_uid") or "").strip()
    email = str(data.get("email") or "").strip().lower()

    target: AdminUserAccount | None = None
    if uid:
        target = (
            await db.execute(select(AdminUserAccount).where(AdminUserAccount.central_account_uid == uid))
        ).scalar_one_or_none()
    if target is None and email:
        target = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.email == email))).scalar_one_or_none()

    if event in ("account.deleted", "account.suspended", "account.deactivated"):
        if target:
            target.status = "suspended"
            sess_rows = (
                await db.execute(select(AdminAuthSession).where(AdminAuthSession.user_id == target.id))
            ).scalars().all()
            for s in sess_rows:
                s.is_revoked = True
            await _log_auth(
                db,
                action="CENTRAL_WEBHOOK_SUSPEND",
                summary=f"account.uyol.app webhook ({event}): {target.email} deaktiv edildi və sessiyaları bağlandı.",
                entity_ref=target.email,
                path="/api/v1/auth/webhooks/central-account",
                tenant_id=target.tenant_id,
            )
            await db.commit()
        return {"received": True, "event": event, "affected": bool(target)}

    if event in ("account.created", "account.updated", "account.roles_updated"):
        acc_obj = data.get("account") if isinstance(data.get("account"), dict) else data
        if acc_obj and (acc_obj.get("email") or target):
            if target and not acc_obj.get("email"):
                acc_obj = {**acc_obj, "email": target.email, "uid": uid or target.central_account_uid}
            try:
                synced_user = await _upsert_user_from_central_account(db, acc_obj)
                await db.commit()
                await _broadcast_license_cache_clear(tenant_id=synced_user.tenant_id, uid=synced_user.central_account_uid or uid)
                return {"received": True, "event": event, "user_id": synced_user.id, "cache_cleared": True}
            except HTTPException:
                # If roles_updated removed ERP_BUSINESS_ADMIN / ERP_USER, persist the revoked sessions
                await db.commit()
                await _broadcast_license_cache_clear(tenant_id=target.tenant_id if target else None, uid=uid or None)
                return {"received": True, "event": event, "revoked_or_skipped": "no_erp_role", "cache_cleared": True}

    return {"received": True, "event": event}


@router.post("/internal/sync-mail-account")
async def internal_sync_mail_account(
    body: InternalMailAccountSyncRequest,
    x_internal_sync_secret: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """
    External Main Admin Panel (mail.uyol.app) sync endpoint:
    Registers or updates 'super_admin' / 'business' (company) accounts directly in ERP
    so company accounts are created ONLY in the main UYOL admin panel.
    """
    if config.internal_sync_secret and x_internal_sync_secret != config.internal_sync_secret:
        raise HTTPException(status_code=403, detail="Invalid internal sync secret.")

    email = body.email.strip().lower()
    tier = body.account_tier if body.account_tier in ("super_admin", "business", "user") else "business"
    role_code = body.role_code.strip() or ("super_admin" if tier == "super_admin" else "owner" if tier == "business" else "dispatcher")

    user = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.email == email))).scalar_one_or_none()
    if user:
        user.full_name = body.full_name.strip()
        user.company_name = body.company_name.strip()
        user.account_tier = tier
        user.role_code = role_code
        user.phone = body.phone.strip() or user.phone
        user.status = body.status if body.status in ("active", "suspended") else "active"
    else:
        slug = _clean_subdomain(body.company_name)[:36] or "company"
        tid = body.tenant_id.strip() or (config.default_tenant_id if slug in ("uyol", "u-yol") else f"tenant-{slug}")
        user = AdminUserAccount(
            tenant_id=tid,
            company_name=body.company_name.strip(),
            subdomain="",
            full_name=body.full_name.strip(),
            email=email,
            personal_email=email,
            phone=body.phone.strip(),
            department="Rəhbərlik" if tier in ("super_admin", "business") else "Əməliyyat",
            position="Super Admin" if tier == "super_admin" else "Şirkət Hesabı (Business)" if tier == "business" else "Əməkdaş",
            account_tier=tier,
            role_code=role_code,
            password_hash="",
            status=body.status if body.status in ("active", "suspended") else "active",
            email_verified=True,
            created_by_name="mail.uyol.app (Əsas Admin)",
        )
        db.add(user)

    await db.commit()
    await db.refresh(user)
    role = await _get_role(db, user.tenant_id, user.role_code)
    return {"synced": True, "account": _serialize_user(user, role)}


@router.get("/invite-info")
async def get_invite_info(token: str = Query(..., min_length=16), db: AsyncSession = Depends(get_db)):
    digest = hash_token(token.strip())
    rec = (
        await db.execute(select(AdminPasswordToken).where(AdminPasswordToken.token_hash == digest))
    ).scalar_one_or_none()
    if not rec:
        raise HTTPException(status_code=404, detail="Dəvət linki etibarsızdır və ya tapılmadı.")
    if rec.used_at is not None:
        raise HTTPException(status_code=400, detail="Bu şifrə təyin etmə linki artıq istifadə olunub.")
    if _as_utc(rec.expires_at) < _utcnow():
        raise HTTPException(status_code=400, detail="Bu linkin etibarlılıq müddəti bitib. Yeni link tələb edin.")

    user = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == rec.user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="İstifadəçi hesabı tapılmadı.")
    role = await _get_role(db, user.tenant_id, user.role_code)
    return {
        "valid": True,
        "purpose": rec.purpose,
        "full_name": user.full_name,
        "email": user.email,
        "company_name": user.company_name,
        "role_code": user.role_code,
        "role_name": role.name if role else user.role_code,
        "expires_at": rec.expires_at.isoformat(),
    }


@router.post("/set-password")
async def set_password_from_link(body: SetPasswordRequest, request: Request, db: AsyncSession = Depends(get_db)):
    digest = hash_token(body.token.strip())
    rec = (
        await db.execute(select(AdminPasswordToken).where(AdminPasswordToken.token_hash == digest))
    ).scalar_one_or_none()
    if not rec:
        raise HTTPException(status_code=404, detail="Dəvət linki etibarsızdır.")
    if rec.used_at is not None:
        raise HTTPException(status_code=400, detail="Bu link artıq istifadə olunub.")
    if _as_utc(rec.expires_at) < _utcnow():
        raise HTTPException(status_code=400, detail="Linkin vaxtı bitib. Yeni link göndərilməsini istəyin.")

    user = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == rec.user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="İstifadəçi tapılmadı.")
    if user.status == "suspended":
        raise HTTPException(status_code=403, detail="Hesab bloklandığı üçün şifrə təyin edilə bilməz.")

    user.password_hash = hash_password(body.new_password)
    user.status = "active"
    user.email_verified = True
    rec.used_at = _utcnow()

    # Revoke any old sessions if this was a password reset & mark approved reset requests completed
    if rec.purpose == "reset":
        old_sess = (
            await db.execute(select(AdminAuthSession).where(AdminAuthSession.user_id == user.id))
        ).scalars().all()
        for s in old_sess:
            s.is_revoked = True
        approved_reqs = (
            await db.execute(
                select(AdminPasswordResetRequest).where(
                    AdminPasswordResetRequest.requester_user_id == user.id,
                    AdminPasswordResetRequest.status == "approved",
                )
            )
        ).scalars().all()
        for ar in approved_reqs:
            ar.status = "completed"

    # Sync newly chosen password to accounts.uyol.app BEFORE creating session so central login succeeds immediately
    central_access_token = ""
    central_refresh_token = ""
    if getattr(user, "central_account_uid", "") and central_account_client.has_service_key:
        await central_account_client.admin_reset_password(user.central_account_uid, body.new_password, revoke_sessions=True)
    elif central_account_client.has_service_key:
        c_sync = await central_account_client.admin_create_account(
            email=user.email,
            primary_email=user.personal_email or user.email,
            password=body.new_password,
            full_name=user.full_name,
            phone=user.phone,
            role_code=user.role_code,
            tenant_id=user.tenant_id,
            company_name=user.company_name,
            department=user.department,
            position=user.position,
        )
        if c_sync.get("uid"):
            user.central_account_uid = c_sync["uid"]

    if central_account_client.enabled:
        c_login = await central_account_client.login(
            user.email, body.new_password, device_name=(request.headers.get("user-agent") or "UYOL ERP Web")[:120]
        )
        if c_login.get("ok") and not c_login.get("mfa_required"):
            central_access_token = c_login.get("access_token") or ""
            central_refresh_token = c_login.get("refresh_token") or ""
            acc_dict = c_login.get("account") or {}
            if isinstance(acc_dict.get("metadata"), dict) and len(acc_dict["metadata"]) > 0:
                user.central_metadata_json = acc_dict["metadata"]

    access_token = await _create_session(
        db,
        user,
        request,
        central_access_token=central_access_token,
        central_refresh_token=central_refresh_token,
    )
    role = await _get_role(db, user.tenant_id, user.role_code)
    await _log_auth(
        db,
        action="PASSWORD_SET",
        summary=f"{user.full_name} ({user.position or user.role_code}) dəvət/sıfırlama linki vasitəsilə şifrəsini təyin etdi və hesabı aktivləşdi.",
        actor_name=user.full_name,
        actor_role=user.role_code,
        entity_ref=user.email,
        path="/api/v1/auth/set-password",
        tenant_id=user.tenant_id,
    )
    await db.commit()
    await _sync_email_service(user, event="password_updated", raw_password=body.new_password)
    entitlement = await _compute_user_entitlement(db, user, role)
    serialized = _serialize_user(user, role, entitlement=entitlement)
    return {
        "activated": True,
        "access_token": access_token,
        "token_type": "bearer",
        "allowed_services": serialized["allowed_services"],
        "service_licenses": serialized["service_licenses"],
        "user": serialized,
    }


@router.post("/forgot-password")
async def forgot_password(body: ForgotPasswordRequest, db: AsyncSession = Depends(get_db)):
    email = body.email.strip().lower()
    user = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.email == email))).scalar_one_or_none()
    if user and user.status != "suspended":
        role = await _get_role(db, user.tenant_id, user.role_code)
        # Super Admin has no higher approver -> send direct reset link
        if user.role_code == "super_admin":
            target_mail = (user.personal_email or user.email).strip().lower()
            action_url, outbox = await _issue_invite_and_email(
                db,
                user=user,
                role_label=role.name if role else user.role_code,
                purpose="reset",
                override_email=target_mail,
            )
            await _log_auth(
                db,
                action="PASSWORD_RESET_LINK",
                summary=f"Super Admin şifrə sıfırlama linki göndərildi: {target_mail}",
                actor_name=user.full_name,
                actor_role=user.role_code,
                entity_ref=email,
                path="/api/v1/auth/forgot-password",
                tenant_id=user.tenant_id,
            )
            await db.commit()
            return {
                "sent": True,
                "approval_required": False,
                "message": f"Şifrə yeniləmə linki e-poçtunuza ({target_mail}) göndərildi.",
            }

        # Employees (and Company Owners) MUST get approval notification first!
        req_row, approvers = await _create_password_reset_approval_request(
            db,
            user=user,
            source="login_page",
            reason=body.reason,
            requested_personal_email=body.personal_email,
        )
        await db.commit()
        approver_label = "Platforma Baş Admininə" if user.role_code == "owner" else "Şirkət Sahibkarına"
        return {
            "sent": False,
            "approval_required": True,
            "status": "pending_owner_approval",
            "request_id": req_row.id,
            "notified_count": len(approvers),
            "message": (
                f"Şifrə yeniləmə tələbiniz {approver_label} bildiriş olaraq göndərildi. "
                f"İcazə verildikdən sonra şifrə yeniləmə linki şəxsi e-poçt ünvanınıza göndəriləcək."
            ),
        }
    return {
        "sent": False,
        "approval_required": True,
        "message": "Əgər bu e-poçt sistemdə mövcuddursa, şifrə yeniləmə tələbi təsdiq üçün Sahibkara bildiriş olaraq göndərildi.",
    }


@router.post("/request-password-reset")
async def request_password_reset_authenticated(
    body: RequestPasswordResetBody,
    auth=Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    """Logged-in employee clicks 'Şifrə Yeniləmə' -> sends approval notification to Company Owner."""
    user, _, _ = auth
    req_row, approvers = await _create_password_reset_approval_request(
        db,
        user=user,
        source="account_page",
        reason=body.reason,
        requested_personal_email=body.personal_email,
    )
    await db.commit()
    approver_label = "Platforma Baş Admininə" if user.role_code == "owner" else "Şirkət Sahibkarına"
    return {
        "requested": True,
        "approval_required": True,
        "request": _serialize_reset_request(req_row),
        "notified_count": len(approvers),
        "message": (
            f"Şifrə yeniləmə tələbiniz {approver_label} bildiriş olaraq göndərildi. "
            f"İcazə verildikdən sonra link şəxsi e-poçtunuza ({req_row.target_personal_email}) göndəriləcək."
        ),
    }


@router.get("/password-reset-requests")
async def list_password_reset_requests(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    auth=Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    actor, actor_role, _ = auth
    can_owners = actor.role_code == "super_admin" or (actor_role and actor_role.can_manage_owners)
    can_emps = actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)

    stmt = select(AdminPasswordResetRequest)
    if can_owners:
        pass
    elif can_emps:
        stmt = stmt.where(
            AdminPasswordResetRequest.tenant_id == actor.tenant_id,
            AdminPasswordResetRequest.requester_role != "super_admin",
        )
    else:
        stmt = stmt.where(AdminPasswordResetRequest.requester_user_id == actor.id)

    if status_filter:
        stmt = stmt.where(AdminPasswordResetRequest.status == status_filter)

    rows = (await db.execute(stmt.order_by(desc(AdminPasswordResetRequest.created_at)).limit(60))).scalars().all()
    return {
        "total": len(rows),
        "pending_count": sum(1 for r in rows if r.status == "pending"),
        "requests": [_serialize_reset_request(r) for r in rows],
    }


@router.post("/password-reset-requests/{req_id}/approve")
async def approve_password_reset_request(
    req_id: str,
    body: ApproveResetRequestBody,
    auth=Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    """Company Owner (or Super Admin) approves employee's password reset -> sends email to personal_email!"""
    actor, actor_role, _ = auth
    can_owners = actor.role_code == "super_admin" or (actor_role and actor_role.can_manage_owners)
    can_emps = actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)
    if not (can_owners or can_emps):
        raise HTTPException(status_code=403, detail="Şifrə yeniləmə tələbini yalnız Şirkət Sahibkarı və ya Baş Admin təsdiqləyə bilər.")

    req_row = (
        await db.execute(select(AdminPasswordResetRequest).where(AdminPasswordResetRequest.id == req_id))
    ).scalar_one_or_none()
    if not req_row:
        raise HTTPException(status_code=404, detail="Şifrə yeniləmə sorğusu tapılmadı.")
    if req_row.status != "pending":
        raise HTTPException(status_code=400, detail=f"Bu sorğu artıq icra olunub (status: {req_row.status}).")
    if not can_owners and (req_row.tenant_id != actor.tenant_id or req_row.requester_role in ("owner", "super_admin")):
        raise HTTPException(status_code=403, detail="Bu sorğunu təsdiqləmək üçün icazəniz yoxdur.")

    target_user = (
        await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == req_row.requester_user_id))
    ).scalar_one_or_none()
    if not target_user:
        raise HTTPException(status_code=404, detail="Əməkdaş hesabı tapılmadı.")

    # Personal email priority: Owner-verified override -> request personal email -> user.personal_email -> corporate email
    destination_email = (
        (body.target_email or "").strip().lower()
        or (req_row.target_personal_email or "").strip().lower()
        or (target_user.personal_email or "").strip().lower()
        or target_user.email
    )
    if destination_email and destination_email != target_user.email and not target_user.personal_email:
        target_user.personal_email = destination_email

    target_role = await _get_role(db, target_user.tenant_id, target_user.role_code)
    reset_url, outbox = await _issue_invite_and_email(
        db,
        user=target_user,
        role_label=target_role.name if target_role else target_user.role_code,
        purpose="reset",
        override_email=destination_email,
    )

    now = _utcnow()
    req_row.status = "approved"
    req_row.approver_user_id = actor.id
    req_row.approver_name = actor.full_name
    req_row.decision_note = body.decision_note.strip()
    req_row.email_sent_to = destination_email
    req_row.outbox_id = outbox.id
    req_row.decided_at = now

    # Mark all owner approval notifications for this request as approved & read
    linked_notifs = (
        await db.execute(
            select(AdminNotification).where(AdminNotification.action_entity_id == req_row.id)
        )
    ).scalars().all()
    for n in linked_notifs:
        n.action_status = "approved"
        n.is_read = True
        n.read_at = now
        meta = dict(n.metadata_json or {})
        meta["approved_by"] = actor.full_name
        meta["email_sent_to"] = destination_email
        n.metadata_json = meta

    # Notify the employee that their request was approved & link was sent to their primary email (never expose raw URL in notification)
    db.add(
        AdminNotification(
            tenant_id=target_user.tenant_id,
            recipient_user_id=target_user.id,
            category="password_reset",
            severity="success",
            title="Şifrə yeniləmə tələbiniz təsdiqləndi",
            message=(
                f"{actor.full_name} şifrə yeniləmə tələbinizə icazə verdi. "
                f"Yeni şifrə təyin etmə linki əsas e-poçt ünvanınıza ({destination_email}) göndərildi."
            ),
            actor_name=actor.full_name,
            actor_email=actor.email,
            action_type="",
            action_url="",
            metadata_json={"email_sent_to": destination_email, "request_id": req_row.id},
        )
    )

    await _log_auth(
        db,
        action="PASSWORD_RESET_APPROVED",
        summary=f"{actor.full_name} {target_user.full_name} üçün şifrə yeniləməyə icazə verdi -> link əsas e-poçta ({destination_email}) göndərildi.",
        actor_name=actor.full_name,
        actor_role=actor.role_code,
        entity_ref=destination_email,
        path=f"/api/v1/auth/password-reset-requests/{req_id}/approve",
        tenant_id=target_user.tenant_id,
    )
    await db.commit()
    return {
        "approved": True,
        "request": _serialize_reset_request(req_row),
        "email_sent_to": destination_email,
        "email_delivery_status": outbox.delivery_status,
    }


@router.post("/password-reset-requests/{req_id}/reject")
async def reject_password_reset_request(
    req_id: str,
    body: RejectResetRequestBody,
    auth=Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    """Company Owner (or Super Admin) rejects employee's password reset request."""
    actor, actor_role, _ = auth
    can_owners = actor.role_code == "super_admin" or (actor_role and actor_role.can_manage_owners)
    can_emps = actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)
    if not (can_owners or can_emps):
        raise HTTPException(status_code=403, detail="İcazəniz yoxdur.")

    req_row = (
        await db.execute(select(AdminPasswordResetRequest).where(AdminPasswordResetRequest.id == req_id))
    ).scalar_one_or_none()
    if not req_row:
        raise HTTPException(status_code=404, detail="Şifrə yeniləmə sorğusu tapılmadı.")
    if req_row.status != "pending":
        raise HTTPException(status_code=400, detail=f"Bu sorğu artıq icra olunub (status: {req_row.status}).")
    if not can_owners and (req_row.tenant_id != actor.tenant_id or req_row.requester_role in ("owner", "super_admin")):
        raise HTTPException(status_code=403, detail="Bu sorğunu rədd etmək üçün icazəniz yoxdur.")

    now = _utcnow()
    req_row.status = "rejected"
    req_row.approver_user_id = actor.id
    req_row.approver_name = actor.full_name
    req_row.decision_note = body.decision_note.strip() or "Sahibkar tərəfindən rədd edildi."
    req_row.decided_at = now

    linked_notifs = (
        await db.execute(
            select(AdminNotification).where(AdminNotification.action_entity_id == req_row.id)
        )
    ).scalars().all()
    for n in linked_notifs:
        n.action_status = "rejected"
        n.is_read = True
        n.read_at = now

    db.add(
        AdminNotification(
            tenant_id=req_row.tenant_id,
            recipient_user_id=req_row.requester_user_id,
            category="password_reset",
            severity="danger",
            title="Şifrə yeniləmə tələbiniz rədd edildi",
            message=f"{actor.full_name} şifrə yeniləmə sorğunuzu rədd etdi. Qeyd: {req_row.decision_note}",
            actor_name=actor.full_name,
            actor_email=actor.email,
            metadata_json={"request_id": req_row.id, "decision_note": req_row.decision_note},
        )
    )

    await _log_auth(
        db,
        action="PASSWORD_RESET_REJECTED",
        summary=f"{actor.full_name} {req_row.requester_name} üçün şifrə yeniləmə sorğusunu rədd etdi ({req_row.decision_note}).",
        actor_name=actor.full_name,
        actor_role=actor.role_code,
        entity_ref=req_row.requester_email,
        path=f"/api/v1/auth/password-reset-requests/{req_id}/reject",
        tenant_id=req_row.tenant_id,
    )
    await db.commit()
    return {"rejected": True, "request": _serialize_reset_request(req_row)}


# ============================================================================
# 2. CURRENT USER PROFILE, LIVE ENTITLEMENTS, PASSWORD CHANGE, SESSIONS & LOGOUT
# ============================================================================
@router.get("/me")
async def get_me(request: Request, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    user, base_role, sess = auth
    req_cid = get_requested_company_id(request)
    eff_role, membership, eff_cid = await _resolve_company_membership_context(db, user, base_role, req_cid)
    entitlement = await _compute_user_entitlement(db, user, eff_role, sess=sess, refresh_from_central=True)
    serialized = _serialize_user(
        user,
        eff_role,
        entitlement=entitlement,
        company_membership=membership,
        active_company_id=eff_cid,
    )
    return {
        "user": serialized,
        "allowed_services": serialized["allowed_services"],
        "allowed_sections": serialized["allowed_sections"],
        "action_permissions": serialized["action_permissions"],
        "service_licenses": serialized["service_licenses"],
        "active_company_id": serialized.get("active_company_id") or "",
        "session_id": sess.id,
    }


@router.get("/internal/entitlement", include_in_schema=False)
async def internal_resolve_entitlement(
    request: Request,
    x_internal_sync_secret: Optional[str] = Header(default=None),
    auth=Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    """Internal endpoint called by sibling microservices to resolve ERP Bearer token entitlements (company-scoped)."""
    if config.internal_sync_secret and (x_internal_sync_secret or "").strip() != config.internal_sync_secret:
        raise HTTPException(status_code=403, detail="Invalid internal sync secret.")
    user, base_role, sess = auth
    req_cid = get_requested_company_id(request)
    role, membership, eff_cid = await _resolve_company_membership_context(db, user, base_role, req_cid)
    roles = _central_roles_for_user(user)
    own_meta = getattr(user, "central_metadata_json", None) if isinstance(getattr(user, "central_metadata_json", None), dict) else {}
    is_emp = "ERP_USER" in roles or "ERP_DRIVER" in roles

    # For employees without own serviceLicenses, attach local business owner's metadata if available
    effective_meta = dict(own_meta)
    if is_emp and not (isinstance(effective_meta.get("serviceLicenses"), dict) and len(effective_meta.get("serviceLicenses")) > 0):
        biz_owner = (
            await db.execute(
                select(AdminUserAccount).where(
                    AdminUserAccount.tenant_id == user.tenant_id,
                    AdminUserAccount.role_code == "owner",
                )
            )
        ).scalars().first()
        if biz_owner and isinstance(getattr(biz_owner, "central_metadata_json", None), dict):
            effective_meta = dict(biz_owner.central_metadata_json)

    eff_role_code = (membership.role_code or user.role_code) if membership else user.role_code
    action_perms = resolve_user_action_permissions(
        role_code=eff_role_code,
        role_permissions=getattr(role, "permissions_json", None) if role else None,
        extra_permissions=list(membership.extra_permissions or []) if membership is not None else getattr(user, "extra_permissions", None),
        revoked_permissions=list(membership.revoked_permissions or []) if membership is not None else getattr(user, "revoked_permissions", None),
        allowed_services=None,
    )

    return {
        "uid": getattr(user, "central_account_uid", "") or user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role_code": eff_role_code,
        "active_company_id": eff_cid or "",
        "is_owner_or_super": eff_role_code in ("super_admin", "owner"),
        "action_permissions": action_perms,
        "tenant_id": user.tenant_id,
        "roles": roles,
        "metadata": effective_meta,
        "account": {
            "uid": getattr(user, "central_account_uid", "") or user.id,
            "email": user.email,
            "roles": [{"systemCode": "ERP", "role": r, "tenantId": user.tenant_id} for r in roles],
            "metadata": effective_meta,
        },
        "employee_allowed_services": _employee_role_services(user, role) if is_emp else None,
    }


@router.patch("/me")
async def update_me(body: ProfilePatchRequest, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    user, role, sess = auth
    if body.full_name is not None and body.full_name.strip():
        user.full_name = body.full_name.strip()
    if body.personal_email is not None:
        user.personal_email = body.personal_email.strip().lower()
    if body.phone is not None:
        user.phone = body.phone.strip()
    if body.position is not None:
        user.position = body.position.strip()
    if body.avatar_url is not None:
        av = body.avatar_url.strip()
        if len(av) > 600_000:
            raise HTTPException(status_code=400, detail="Profil şəkli çox böyükdür (maksimum 500 KB).")
        user.avatar_url = av
    await db.commit()
    await db.refresh(user)
    if central_account_client.enabled and getattr(sess, "central_access_token", ""):
        from app.central_account_client import split_full_name

        fn, ln = split_full_name(user.full_name)
        await _call_central_with_refresh(
            db,
            sess,
            lambda tok: central_account_client.update_me(
                tok,
                first_name=fn if body.full_name is not None else None,
                last_name=ln if body.full_name is not None else None,
                primary_email=user.personal_email if body.personal_email is not None else None,
                phone_number=user.phone if body.phone is not None else None,
            ),
        )
    return {"user": _serialize_user(user, role)}


@router.delete("/me")
async def delete_my_account(body: DeleteMeBody, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    """v2.0.0 Self soft-delete (DELETE /api/v1/accounts/me) with currentPassword verification."""
    user, _, sess = auth
    if central_account_client.enabled and getattr(sess, "central_access_token", ""):
        c_res = await _call_central_with_refresh(
            db, sess, lambda tok: central_account_client.delete_me(tok, body.current_password)
        )
        if not c_res.get("ok"):
            raise HTTPException(
                status_code=c_res.get("status_code") or 400,
                detail=c_res.get("error") or "Cari şifrə yanlışdır və ya hesab silinə bilmədi.",
            )
    elif user.password_hash and not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Cari şifrə yanlışdır.")

    user.status = "deleted"
    rows = (await db.execute(select(AdminAuthSession).where(AdminAuthSession.user_id == user.id))).scalars().all()
    for s in rows:
        s.is_revoked = True
    await _log_auth(
        db,
        action="SELF_ACCOUNT_DELETED",
        summary=f"{user.full_name} öz hesabını deaktiv/silindi etdi.",
        actor_name=user.full_name,
        actor_role=user.role_code,
        entity_ref=user.email,
        path="/api/v1/auth/me",
        tenant_id=user.tenant_id,
    )
    await db.commit()
    return {"deleted": True}


# --- Opt-in 2FA / MFA Management (accounts.uyol.app v2.0.0) ---
@router.post("/me/mfa/setup")
async def setup_my_mfa(auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    _, _, sess = auth
    if not getattr(sess, "central_access_token", ""):
        raise HTTPException(status_code=400, detail="2FA / MFA quraşdırmaq üçün accounts.uyol.app sessiyası aktiv olmalıdır.")
    c_res = await _call_central_with_refresh(db, sess, lambda tok: central_account_client.mfa_setup(tok))
    if not c_res.get("ok"):
        raise HTTPException(status_code=c_res.get("status_code") or 400, detail=c_res.get("error") or "MFA setup xətası.")
    return c_res["data"]


@router.post("/me/mfa/enable")
async def enable_my_mfa(body: MfaEnableBody, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    user, _, sess = auth
    if not getattr(sess, "central_access_token", ""):
        raise HTTPException(status_code=400, detail="2FA / MFA aktivləşdirmək üçün accounts.uyol.app sessiyası aktiv olmalıdır.")
    c_res = await _call_central_with_refresh(db, sess, lambda tok: central_account_client.mfa_enable(tok, body.code))
    if not c_res.get("ok"):
        raise HTTPException(status_code=c_res.get("status_code") or 400, detail=c_res.get("error") or "TOTP kodu yanlışdır.")
    user.mfa_enabled = True
    await _log_auth(
        db,
        action="MFA_ENABLED",
        summary=f"{user.full_name} 2FA / MFA təhlükəsizliyini aktiv etdi.",
        actor_name=user.full_name,
        actor_role=user.role_code,
        entity_ref=user.email,
        path="/api/v1/auth/me/mfa/enable",
        tenant_id=user.tenant_id,
    )
    await db.commit()
    return c_res["data"]


@router.post("/me/mfa/disable")
async def disable_my_mfa(
    body: MfaPasswordCodeBody, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)
):
    user, _, sess = auth
    if not getattr(sess, "central_access_token", ""):
        raise HTTPException(status_code=400, detail="2FA / MFA söndürmək üçün accounts.uyol.app sessiyası aktiv olmalıdır.")
    c_res = await _call_central_with_refresh(
        db, sess, lambda tok: central_account_client.mfa_disable(tok, body.current_password, body.code)
    )
    if not c_res.get("ok"):
        raise HTTPException(status_code=c_res.get("status_code") or 400, detail=c_res.get("error") or "Şifrə və ya MFA kodu yanlışdır.")
    user.mfa_enabled = False
    await _log_auth(
        db,
        action="MFA_DISABLED",
        summary=f"{user.full_name} 2FA / MFA təhlükəsizliyini deaktiv etdi.",
        actor_name=user.full_name,
        actor_role=user.role_code,
        entity_ref=user.email,
        path="/api/v1/auth/me/mfa/disable",
        tenant_id=user.tenant_id,
    )
    await db.commit()
    return {"mfa_enabled": False, "data": c_res["data"]}


@router.post("/me/mfa/backup-codes/regenerate")
async def regenerate_my_mfa_backup_codes(
    body: MfaPasswordCodeBody, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)
):
    _, _, sess = auth
    if not getattr(sess, "central_access_token", ""):
        raise HTTPException(status_code=400, detail="accounts.uyol.app sessiyası aktiv deyil.")
    c_res = await _call_central_with_refresh(
        db, sess, lambda tok: central_account_client.mfa_regenerate_backup_codes(tok, body.current_password, body.code)
    )
    if not c_res.get("ok"):
        raise HTTPException(status_code=c_res.get("status_code") or 400, detail=c_res.get("error") or "Backup kodları yenilənə bilmədi.")
    return c_res["data"]


# --- Change Email & Email/Phone OTP Verification (accounts.uyol.app v2.0.0) ---
@router.post("/me/change-email/request")
async def request_change_my_email(
    body: ChangeEmailRequestBody, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)
):
    _, _, sess = auth
    if not getattr(sess, "central_access_token", ""):
        raise HTTPException(status_code=400, detail="accounts.uyol.app sessiyası aktiv deyil.")
    c_res = await _call_central_with_refresh(
        db, sess, lambda tok: central_account_client.request_change_email(tok, body.new_email, body.current_password)
    )
    if not c_res.get("ok"):
        raise HTTPException(status_code=c_res.get("status_code") or 400, detail=c_res.get("error") or "E-poçt dəyişmə sorğusu alınmadı.")
    return {"sent": True, "data": c_res["data"]}


@router.post("/me/change-email/confirm")
async def confirm_change_my_email(
    body: OtpConfirmBody, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)
):
    user, role, sess = auth
    if not getattr(sess, "central_access_token", ""):
        raise HTTPException(status_code=400, detail="accounts.uyol.app sessiyası aktiv deyil.")
    c_res = await _call_central_with_refresh(
        db, sess, lambda tok: central_account_client.confirm_change_email(tok, body.code)
    )
    if not c_res.get("ok"):
        raise HTTPException(status_code=c_res.get("status_code") or 400, detail=c_res.get("error") or "OTP kodu yanlışdır.")
    acc = (c_res.get("data") or {}).get("account") or c_res.get("data") or {}
    if acc.get("email"):
        user.email = str(acc["email"]).strip().lower()
    if acc.get("primaryEmail"):
        user.personal_email = str(acc["primaryEmail"]).strip().lower()
    user.email_verified = True
    await db.commit()
    return {"confirmed": True, "user": _serialize_user(user, role)}


@router.post("/me/verify-email/request")
async def request_verify_my_email(auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    _, _, sess = auth
    if not getattr(sess, "central_access_token", ""):
        raise HTTPException(status_code=400, detail="accounts.uyol.app sessiyası aktiv deyil.")
    c_res = await _call_central_with_refresh(db, sess, lambda tok: central_account_client.verify_email_request(tok))
    if not c_res.get("ok"):
        raise HTTPException(status_code=c_res.get("status_code") or 400, detail=c_res.get("error") or "OTP göndərilə bilmədi.")
    return {"sent": True, "data": c_res["data"]}


@router.post("/me/verify-email/confirm")
async def confirm_verify_my_email(body: OtpConfirmBody, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    user, _, sess = auth
    if not getattr(sess, "central_access_token", ""):
        raise HTTPException(status_code=400, detail="accounts.uyol.app sessiyası aktiv deyil.")
    c_res = await _call_central_with_refresh(db, sess, lambda tok: central_account_client.verify_email_confirm(tok, body.code))
    if not c_res.get("ok"):
        raise HTTPException(status_code=c_res.get("status_code") or 400, detail=c_res.get("error") or "OTP yanlışdır.")
    user.email_verified = True
    await db.commit()
    return {"email_verified": True}


@router.post("/me/verify-phone/request")
async def request_verify_my_phone(auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    _, _, sess = auth
    if not getattr(sess, "central_access_token", ""):
        raise HTTPException(status_code=400, detail="accounts.uyol.app sessiyası aktiv deyil.")
    c_res = await _call_central_with_refresh(db, sess, lambda tok: central_account_client.verify_phone_request(tok))
    if not c_res.get("ok"):
        raise HTTPException(status_code=c_res.get("status_code") or 400, detail=c_res.get("error") or "Telefon OTP göndərilə bilmədi.")
    return {"sent": True, "data": c_res["data"]}


@router.post("/me/verify-phone/confirm")
async def confirm_verify_my_phone(body: OtpConfirmBody, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    user, _, sess = auth
    if not getattr(sess, "central_access_token", ""):
        raise HTTPException(status_code=400, detail="accounts.uyol.app sessiyası aktiv deyil.")
    c_res = await _call_central_with_refresh(db, sess, lambda tok: central_account_client.verify_phone_confirm(tok, body.code))
    if not c_res.get("ok"):
        raise HTTPException(status_code=c_res.get("status_code") or 400, detail=c_res.get("error") or "Telefon OTP yanlışdır.")
    user.phone_verified = True
    await db.commit()
    return {"phone_verified": True}


@router.post("/change-password")
async def change_password(
    body: ChangePasswordRequest, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)
):
    user, _, sess = auth
    if user.role_code not in ("super_admin", "owner"):
        raise HTTPException(
            status_code=403,
            detail="Əməkdaş şifrə yeniləməsi üçün əvvəlcə Şirkət Sahibkarının icazəsi tələb olunur. Zəhmət olmasa «Şifrə Yeniləmə Tələbi Göndər» düyməsindən istifadə edin.",
        )

    central_changed = False
    if central_account_client.enabled and getattr(sess, "central_access_token", ""):
        c_res = await _call_central_with_refresh(
            db,
            sess,
            lambda tok: central_account_client.change_my_password(
                tok, body.current_password, body.new_password, revoke_other_sessions=True
            ),
        )
        if not c_res.get("ok") and not c_res.get("skipped"):
            raise HTTPException(status_code=400, detail=c_res.get("error") or "Cari şifrə yanlışdır (accounts.uyol.app).")
        central_changed = bool(c_res.get("ok"))

    if not central_changed:
        if not user.password_hash or not verify_password(body.current_password, user.password_hash):
            raise HTTPException(status_code=400, detail="Cari şifrə yanlışdır.")

    user.password_hash = hash_password(body.new_password)
    await _log_auth(
        db,
        action="PASSWORD_CHANGED",
        summary=f"{user.full_name} öz şifrəsini yenilədi.",
        actor_name=user.full_name,
        actor_role=user.role_code,
        entity_ref=user.email,
        path="/api/v1/auth/change-password",
        tenant_id=user.tenant_id,
    )
    await db.commit()
    await _sync_email_service(user, event="password_updated", raw_password=body.new_password)
    return {"changed": True, "central_synced": central_changed}


@router.post("/logout")
async def logout(auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    user, _, sess = auth
    sess.is_revoked = True
    await _log_auth(
        db,
        action="LOGOUT",
        summary=f"Sistemdən çıxış etdi: {user.full_name}",
        actor_name=user.full_name,
        actor_role=user.role_code,
        entity_ref=user.email,
        path="/api/v1/auth/logout",
        tenant_id=user.tenant_id,
    )
    await db.commit()
    if getattr(sess, "central_access_token", ""):
        await central_account_client.logout(sess.central_access_token, logout_all=False)
    return {"logged_out": True}


@router.post("/logout-all")
async def logout_all_devices(auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    user, _, sess = auth
    rows = (
        await db.execute(select(AdminAuthSession).where(AdminAuthSession.user_id == user.id))
    ).scalars().all()
    for s in rows:
        s.is_revoked = True
    await db.commit()
    if getattr(sess, "central_access_token", ""):
        await central_account_client.logout(sess.central_access_token, logout_all=True)
    elif getattr(user, "central_account_uid", "") and central_account_client.has_service_key:
        await central_account_client.admin_revoke_sessions(user.central_account_uid)
    return {"logged_out_all": True, "revoked_count": len(rows)}


@router.get("/sessions")
async def list_my_sessions(auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    user, _, current_sess = auth
    rows = (
        await db.execute(
            select(AdminAuthSession)
            .where(AdminAuthSession.user_id == user.id, AdminAuthSession.is_revoked == False)  # noqa: E712
            .order_by(desc(AdminAuthSession.created_at))
        )
    ).scalars().all()
    central_sessions: list[dict[str, Any]] = []
    if central_account_client.enabled and getattr(current_sess, "central_access_token", ""):
        c_res = await _call_central_with_refresh(
            db, current_sess, lambda tok: central_account_client.list_my_sessions(tok)
        )
        if c_res.get("ok"):
            d = c_res.get("data") or {}
            raw_list = d.get("sessions") or d.get("items") or (d if isinstance(d, list) else [])
            for cs in raw_list:
                if isinstance(cs, dict):
                    central_sessions.append(
                        {
                            "id": f"central:{cs.get('id')}",
                            "central_session_id": str(cs.get("id") or ""),
                            "user_agent": cs.get("deviceName") or cs.get("userAgent") or cs.get("user_agent") or "Cihaz",
                            "ip_address": cs.get("ipAddress") or cs.get("ip_address") or "",
                            "system_code": cs.get("systemCode") or cs.get("system_code") or "ERP",
                            "is_current": bool(cs.get("isCurrent", cs.get("is_current", False))),
                            "source": "accounts.uyol.app",
                            "created_at": cs.get("createdAt") or cs.get("created_at"),
                            "expires_at": cs.get("expiresAt") or cs.get("expires_at"),
                        }
                    )
    local_sessions = [
        {
            "id": s.id,
            "user_agent": s.user_agent,
            "ip_address": s.ip_address,
            "is_current": s.id == current_sess.id,
            "source": "erp",
            "created_at": s.created_at.isoformat() if s.created_at else None,
            "expires_at": s.expires_at.isoformat() if s.expires_at else None,
        }
        for s in rows
    ]
    return {"sessions": central_sessions if central_sessions else local_sessions, "local_sessions": local_sessions}


@router.delete("/sessions/{session_id}")
async def revoke_single_my_session(session_id: str, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    """Revokes a single device session (either local ERP session or central accounts.uyol.app session)."""
    user, _, current_sess = auth
    if session_id.startswith("central:"):
        cid = session_id.split("central:", 1)[1]
        if not getattr(current_sess, "central_access_token", ""):
            raise HTTPException(status_code=400, detail="accounts.uyol.app sessiyası aktiv deyil.")
        c_res = await _call_central_with_refresh(
            db, current_sess, lambda tok: central_account_client.revoke_my_session(tok, cid)
        )
        if not c_res.get("ok"):
            raise HTTPException(status_code=c_res.get("status_code") or 400, detail=c_res.get("error") or "Sessiya ləğv edilə bilmədi.")
        return {"revoked": True, "session_id": session_id}

    sess_row = (
        await db.execute(
            select(AdminAuthSession).where(AdminAuthSession.id == session_id, AdminAuthSession.user_id == user.id)
        )
    ).scalar_one_or_none()
    if not sess_row:
        raise HTTPException(status_code=404, detail="Sessiya tapılmadı.")
    sess_row.is_revoked = True
    await db.commit()
    return {"revoked": True, "session_id": session_id}


# ============================================================================
# 3. ACCOUNT MANAGEMENT: ERP_BUSINESS_ADMIN & TENANT-SCOPED ERP_USER OPS
# ============================================================================
@router.get("/accounts")
async def list_accounts(
    created_by: Optional[str] = Query(default=None),
    include_deleted: bool = Query(default=False),
    auth=Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    user, role, _ = auth
    can_owners = bool(role.can_manage_owners) if role else (user.role_code == "super_admin")
    can_emps = bool(role.can_manage_employees) if role else (user.role_code in ("super_admin", "owner"))
    if not (can_owners or can_emps):
        raise HTTPException(status_code=403, detail="Hesabları idarə etmək üçün icazəniz yoxdur.")

    stmt = select(AdminUserAccount)
    if not can_owners:
        # ERP_BUSINESS_ADMIN only sees their own tenant accounts (excluding super_admin)
        stmt = stmt.where(
            AdminUserAccount.tenant_id == user.tenant_id,
            AdminUserAccount.role_code != "super_admin",
        )
    if not include_deleted:
        stmt = stmt.where(AdminUserAccount.status != "deleted")
    if created_by and created_by.strip():
        cb = created_by.strip().lower()
        if cb == "me":
            stmt = stmt.where(
                (AdminUserAccount.created_by_user_id == user.id)
                | (AdminUserAccount.created_by_email == user.email.lower())
            )
        else:
            stmt = stmt.where(
                (AdminUserAccount.created_by_email == cb)
                | (AdminUserAccount.created_by_uid == created_by.strip())
                | (AdminUserAccount.created_by_type == created_by.strip().upper())
            )
    users = (await db.execute(stmt.order_by(desc(AdminUserAccount.created_at)))).scalars().all()
    assignable_services, _assignable_ids = await _get_assignable_services_for_actor(db, user, role)

    # Preload per-company memberships for all listed users
    user_ids = [u.id for u in users]
    mb_by_user: dict[str, list[dict[str, Any]]] = {}
    if user_ids:
        mb_rows = (
            await db.execute(
                select(AdminUserCompanyMembership)
                .where(
                    AdminUserCompanyMembership.user_id.in_(user_ids),
                    AdminUserCompanyMembership.is_active.is_(True),
                )
                .order_by(AdminUserCompanyMembership.created_at.asc())
            )
        ).scalars().all()
        for mb in mb_rows:
            mb_by_user.setdefault(mb.user_id, []).append(
                {
                    "id": mb.id,
                    "company_id": mb.company_id,
                    "role_code": mb.role_code or "dispatcher",
                    "position_title": mb.position_title or "",
                    "extra_permissions": list(mb.extra_permissions or []),
                    "revoked_permissions": list(mb.revoked_permissions or []),
                    "is_active": True,
                }
            )

    out = []
    for u in users:
        r = await _get_role(db, u.tenant_id, u.role_code)
        u_ent = await _compute_user_entitlement(db, u, r)
        item = _serialize_user(u, r, entitlement=u_ent)
        item["company_memberships"] = mb_by_user.get(u.id, [])
        item["can_delete"] = bool(
            u.id != user.id
            and u.role_code != "super_admin"
            and (can_owners or (u.role_code != "owner" and _is_creator_of_target(user, u)))
        )
        out.append(item)
    return {
        "total": len(out),
        "accounts": out,
        "all_services": ALL_ERP_SERVICES,
        "assignable_services": assignable_services,
    }


@router.post("/accounts/owner")
async def create_owner_account(
    body: CreateOwnerRequest, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)
):
    """ONLY Super Admin provisions Company Owner accounts -> sends invite email link to set password."""
    actor, actor_role, _ = auth
    if not (actor.role_code == "super_admin" or (actor_role and actor_role.can_manage_owners)):
        raise HTTPException(status_code=403, detail="Sahibkar hesabı yalnız Əsas Admin Paneldən (Super Admin) yaradıla bilər.")

    email = body.email.strip().lower()
    dup = (await db.execute(select(AdminUserAccount.id).where(AdminUserAccount.email == email))).first()
    if dup:
        raise HTTPException(status_code=409, detail="Bu e-poçt ünvanı ilə hesab artıq mövcuddur.")

    slug = _clean_subdomain(body.company_name)[:36] or "company"
    new_tenant_id = config.default_tenant_id if slug in ("uyol", "u-yol") else f"tenant-{slug}"
    dup_tenant = (
        await db.execute(select(AdminUserAccount.id).where(AdminUserAccount.tenant_id == new_tenant_id))
    ).first()
    if dup_tenant and new_tenant_id != config.default_tenant_id:
        new_tenant_id = f"{new_tenant_id}-{int(_utcnow().timestamp())}"

    owner_user = AdminUserAccount(
        tenant_id=new_tenant_id,
        company_name=body.company_name.strip(),
        subdomain="",
        full_name=body.full_name.strip(),
        email=email,
        personal_email=body.personal_email.strip().lower() or email,
        phone=body.phone.strip(),
        department="Rəhbərlik",
        position=body.position.strip() or "Təsisçi & Sahibkar",
        role_code="owner",
        password_hash="",
        status="pending_password",
        email_verified=False,
        created_by_user_id=actor.id,
        created_by_name=actor.full_name,
    )
    db.add(owner_user)
    await db.flush()

    owner_role = await _get_role(db, owner_user.tenant_id, "owner")
    owner_primary_email = (owner_user.personal_email or owner_user.email).strip().lower()
    _invite_url, outbox = await _issue_invite_and_email(
        db,
        user=owner_user,
        role_label=owner_role.name if owner_role else "Şirkət Sahibkarı",
        purpose="invite",
        override_email=owner_primary_email,
    )
    await _log_auth(
        db,
        action="OWNER_CREATED",
        summary=f"Yeni Sahibkar hesabı yaradıldı və şifrə linki əsas e-poçta göndərildi: {owner_user.full_name} ({owner_user.company_name}, {owner_primary_email})",
        actor_name=actor.full_name,
        actor_role=actor.role_code,
        entity_ref=owner_primary_email,
        path="/api/v1/auth/accounts/owner",
    )
    await db.commit()
    central_sync = {"synced": False}
    if central_account_client.has_service_key:
        temp_pw = secrets.token_urlsafe(18)
        central_sync = await central_account_client.admin_create_account(
            email=owner_user.email,
            primary_email=owner_primary_email,
            password=temp_pw,
            full_name=owner_user.full_name,
            phone=owner_user.phone,
            role_code="owner",
            tenant_id=owner_user.tenant_id,
            company_name=owner_user.company_name,
            department=owner_user.department,
            position=owner_user.position,
        )
        if central_sync.get("uid"):
            owner_user.central_account_uid = central_sync["uid"]
            await db.commit()
    mail_sync = await _sync_email_service(owner_user, event="account_created")
    return {
        "account": _serialize_user(owner_user, owner_role),
        "invite_sent": True,
        "email_sent_to": owner_primary_email,
        "email_delivery_status": outbox.delivery_status,
        "central_sync": central_sync,
        "mailbox_sync": mail_sync,
    }


@router.post("/accounts/employee")
async def create_employee_account(
    body: CreateEmployeeRequest, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)
):
    """
    ERP_BUSINESS_ADMIN creates ERP_USER employee accounts:
    1. Only services currently active for the owner (excluding `admin`, with `email` mandatory) may be assigned.
    2. Creates the account in accounts.uyol.app with `primaryEmail = personal_email` -> 6-digit OTP is sent.
    3. Account stays in `pending_otp` until the owner enters & verifies the OTP via
       `POST /api/v1/auth/accounts/{id}/verify-otp`, which THEN sends the password-setup link
       to the employee's personal email!
    """
    actor, actor_role, actor_sess = auth
    can_emps = actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)
    if not can_emps:
        raise HTTPException(status_code=403, detail="Əməkdaş hesabı yaratmaq üçün ERP_BUSINESS_ADMIN icazəsi tələb olunur.")

    req_role_code = (body.role_code or "dispatcher").strip().lower() or "dispatcher"
    if req_role_code in ("super_admin", "owner"):
        raise HTTPException(status_code=400, detail="Əməkdaş üçün 'super_admin' və ya 'owner' rolu təyin edilə bilməz.")

    can_assign_admins = actor.role_code in ("super_admin", "owner") or user_has_action_permission(
        actor, actor_role, "admin.admins.assign"
    )
    target_role = await _get_role(db, actor.tenant_id, req_role_code)
    role_perms = (
        sanitize_permission_keys(getattr(target_role, "permissions_json", None))
        if target_role and getattr(target_role, "permissions_json", None)
        else list(DEFAULT_ROLE_PERMISSIONS.get(req_role_code, []))
    )
    extra_perms = sanitize_permission_keys(body.extra_permissions)
    revoked_perms = sanitize_permission_keys(body.revoked_permissions)
    effective_perm_keys = [k for k in (set(role_perms) | set(extra_perms)) if k not in set(revoked_perms)]
    grants_admin = req_role_code == "company_admin" or has_any_admin_permission(effective_perm_keys)
    if grants_admin and not can_assign_admins:
        raise HTTPException(
            status_code=403,
            detail="Başqasına Admin səlahiyyəti vermək üçün «admin.admins.assign» icazəsi tələb olunur.",
        )

    email = body.email.strip().lower()
    primary_email = (body.personal_email or email).strip().lower()
    dup = (await db.execute(select(AdminUserAccount.id).where(AdminUserAccount.email == email))).first()
    if dup:
        raise HTTPException(status_code=409, detail="Bu e-poçt ünvanı ilə hesab artıq mövcuddur.")

    _assignable_items, assignable_ids = await _get_assignable_services_for_actor(db, actor, actor_role, actor_sess)
    raw_svcs = list(body.custom_allowed_services or [])
    if not raw_svcs and effective_perm_keys:
        raw_svcs = derive_services_from_permissions(effective_perm_keys)
    sanitized_services = _sanitize_employee_services(raw_svcs, assignable_ids)
    if grants_admin and "admin" not in sanitized_services:
        sanitized_services = ["admin", *sanitized_services]
    sanitized_sections = sanitize_section_overrides(body.custom_allowed_sections, set(sanitized_services))

    position_label = body.position.strip() or (target_role.name if target_role else "Əməkdaş")
    emp_user = AdminUserAccount(
        tenant_id=actor.tenant_id,
        company_name=actor.company_name if actor.role_code == "owner" else "UYOL Logistics MMC",
        subdomain=actor.subdomain if actor.role_code == "owner" else "uyol",
        full_name=body.full_name.strip(),
        email=email,
        personal_email=primary_email,
        phone=body.phone.strip(),
        department=body.department.strip() or "Əməliyyat",
        position=position_label,
        account_tier="user",
        role_code=req_role_code,
        custom_allowed_services=sanitized_services,
        custom_allowed_sections=sanitized_sections,
        extra_permissions=extra_perms,
        revoked_permissions=revoked_perms,
        password_hash="",
        status="pending_otp",
        email_verified=False,
        created_by_user_id=actor.id,
        created_by_uid=getattr(actor, "central_account_uid", "") or "",
        created_by_email=actor.email,
        created_by_type="ADMIN",
        created_by_name=actor.full_name,
    )
    db.add(emp_user)
    await db.flush()

    central_sync: dict[str, Any] = {"synced": False}
    otp_required = False
    if central_account_client.enabled and (
        getattr(actor_sess, "central_access_token", "") or central_account_client.has_service_key
    ):
        temp_central_pw = secrets.token_urlsafe(18)
        central_sync = await _call_central_with_refresh(
            db,
            actor_sess,
            lambda tok: central_account_client.admin_create_account(
                email=emp_user.email,
                primary_email=primary_email,
                password=temp_central_pw,
                full_name=emp_user.full_name,
                phone=emp_user.phone,
                role_code="erp_user",
                tenant_id=emp_user.tenant_id,
                company_name=emp_user.company_name,
                department=emp_user.department,
                position=emp_user.position,
                actor_bearer_token=tok,
            ),
        )
        if not central_sync.get("synced") and not central_sync.get("unreachable"):
            await db.rollback()
            raise HTTPException(
                status_code=central_sync.get("status_code") or 400,
                detail=central_sync.get("error") or "Mərkəzi Hesab sistemində əməkdaş hesabı yaradıla bilmədi.",
            )
        if central_sync.get("uid"):
            emp_user.central_account_uid = central_sync["uid"]
            if central_sync.get("created_by_uid"):
                emp_user.created_by_uid = central_sync["created_by_uid"]
            if central_sync.get("created_by_email"):
                emp_user.created_by_email = central_sync["created_by_email"]
        otp_required = bool(central_sync.get("otp_required"))

    invite_sent = False
    delivery_status = "otp_pending"
    if otp_required:
        # Step 1 complete: Owner must enter & verify the OTP first; password-setup link is sent in /verify-otp!
        emp_user.status = "pending_otp"
        emp_user.email_verified = False
    else:
        # Fallback only when central OTP is not active (e.g. offline dev / already verified central account)
        emp_user.status = "pending_password"
        _invite_url, outbox = await _issue_invite_and_email(
            db, user=emp_user, role_label=position_label, purpose="invite", override_email=primary_email
        )
        invite_sent = True
        delivery_status = outbox.delivery_status

    await _log_auth(
        db,
        action="EMPLOYEE_CREATED",
        summary=(
            f"Yeni əməkdaş (ERP_USER) hesabı yaradıldı: {emp_user.full_name} ({position_label}, {email}, "
            f"əsas mail: {primary_email}, OTP gözlənilir: {otp_required})"
        ),
        actor_name=actor.full_name,
        actor_role=actor.role_code,
        entity_ref=email,
        path="/api/v1/auth/accounts/employee",
        tenant_id=actor.tenant_id,
    )
    await db.commit()

    mail_sync = await _sync_email_service(emp_user, event="account_created", raw_password=None)
    emp_ent = await _compute_user_entitlement(db, emp_user, target_role)
    return {
        "account": _serialize_user(emp_user, target_role, entitlement=emp_ent),
        "invite_sent": invite_sent,
        "email_delivery_status": delivery_status,
        "otp_required": otp_required,
        "primary_email": primary_email,
        "central_sync": central_sync,
        "mailbox_sync": mail_sync,
    }


@router.post("/accounts/{user_id}/verify-otp")
async def admin_verify_employee_otp_and_send_invite(
    user_id: str,
    body: AdminVerifyEmployeeOtpBody,
    auth=Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    """
    Step 2 of Employee Onboarding:
    1. Owner (`ERP_BUSINESS_ADMIN`) enters the 6-digit OTP sent during employee creation.
    2. Verifies OTP against `accounts.uyol.app` (`POST /api/v1/auth/registration/verify-otp`) WITHOUT changing owner's session.
    3. Immediately sends the one-time password-setup link (`/set-password?token=...`) to the employee's personal email!
    """
    actor, actor_role, _actor_sess = auth
    if not (actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)):
        raise HTTPException(status_code=403, detail="OTP təsdiqi üçün sahibkar icazəsi tələb olunur.")

    target = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Əməkdaş hesabı tapılmadı.")
    if actor.role_code != "super_admin" and target.tenant_id != actor.tenant_id:
        raise HTTPException(status_code=403, detail="Yalnız öz şirkətinizin əməkdaş hesabını təsdiqləyə bilərsiniz.")

    target_personal_email = (target.personal_email or target.email).strip().lower()
    if central_account_client.enabled:
        c_res = await central_account_client.verify_registration_otp(target_personal_email, body.code)
        if not c_res.get("ok"):
            raise HTTPException(
                status_code=c_res.get("status_code") or 400,
                detail=c_res.get("error") or "OTP kodu yanlışdır və ya müddəti bitib.",
            )
        acc_obj = c_res.get("account") or {}
        if acc_obj.get("uid") and not target.central_account_uid:
            target.central_account_uid = str(acc_obj["uid"])

    target.email_verified = True
    target.status = "pending_password"

    target_role = await _get_role(db, target.tenant_id, target.role_code)
    role_label = target.position.strip() or (target_role.name if target_role else "Əməkdaş")
    _invite_url, outbox = await _issue_invite_and_email(
        db,
        user=target,
        role_label=role_label,
        purpose="invite",
        override_email=target_personal_email,
    )
    await _log_auth(
        db,
        action="EMPLOYEE_OTP_VERIFIED",
        summary=(
            f"{actor.full_name} {target.full_name} ({target.email}) üçün qeydiyyat OTP-sini təsdiqlədi -> "
            f"şifrə təyin etmə linki əsas e-poçta ({target_personal_email}) göndərildi."
        ),
        actor_name=actor.full_name,
        actor_role=actor.role_code,
        entity_ref=target_personal_email,
        path=f"/api/v1/auth/accounts/{user_id}/verify-otp",
        tenant_id=target.tenant_id,
    )
    await db.commit()
    target_ent = await _compute_user_entitlement(db, target, target_role)
    return {
        "verified": True,
        "invite_sent": True,
        "personal_email": target_personal_email,
        "email_delivery_status": outbox.delivery_status,
        "account": _serialize_user(target, target_role, entitlement=target_ent),
        "message": f"OTP təsdiqləndi! Şifrə təyin etmə linki istifadəçinin əsas e-poçt ünvanına ({target_personal_email}) göndərildi.",
    }


@router.patch("/accounts/{user_id}")
async def update_account(
    user_id: str, body: AccountUpdateRequest, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)
):
    actor, actor_role, actor_sess = auth
    can_owners = actor.role_code == "super_admin" or (actor_role and actor_role.can_manage_owners)
    can_emps = actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)
    if not (can_owners or can_emps):
        raise HTTPException(status_code=403, detail="İcazə yoxdur.")

    target = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Hesab tapılmadı.")
    if not can_owners and (target.tenant_id != actor.tenant_id or target.role_code in ("super_admin", "owner")):
        raise HTTPException(status_code=403, detail="Bu hesabı redaktə etməyə icazəniz yoxdur.")

    if body.full_name is not None:
        target.full_name = body.full_name.strip()
    if body.personal_email is not None:
        target.personal_email = body.personal_email.strip().lower()
    if body.phone is not None:
        target.phone = body.phone.strip()
    if body.department is not None:
        target.department = body.department.strip()
    if body.position is not None:
        target.position = body.position.strip()
    if body.role_code is not None:
        if body.role_code in ("super_admin", "owner") and not can_owners:
            raise HTTPException(status_code=403, detail="Bu rolu təyin etməyə icazəniz yoxdur.")
        can_assign_admins = actor.role_code in ("super_admin", "owner") or user_has_action_permission(
            actor, actor_role, "admin.admins.assign"
        )
        next_role = await _get_role(db, target.tenant_id, body.role_code)
        next_role_perms = (
            sanitize_permission_keys(getattr(next_role, "permissions_json", None))
            if next_role and getattr(next_role, "permissions_json", None)
            else list(DEFAULT_ROLE_PERMISSIONS.get(body.role_code, []))
        )
        if (body.role_code == "company_admin" or has_any_admin_permission(next_role_perms)) and not can_assign_admins:
            raise HTTPException(
                status_code=403,
                detail="Admin rolu təyin etmək üçün «admin.admins.assign» icazəsi tələb olunur.",
            )
        target.role_code = body.role_code
        # Sync services cleanly when switching role (unless explicit custom_allowed_services also provided)
        if body.custom_allowed_services is None and target.role_code not in ("super_admin", "owner"):
            _items, assignable_ids = await _get_assignable_services_for_actor(db, actor, actor_role, actor_sess)
            derived = derive_services_from_permissions(
                list((set(next_role_perms) | set(getattr(target, "extra_permissions", None) or [])) - set(getattr(target, "revoked_permissions", None) or []))
            )
            cleaned_svcs = _sanitize_employee_services(derived, assignable_ids)
            if (body.role_code == "company_admin" or has_any_admin_permission(next_role_perms)) and "admin" not in cleaned_svcs:
                cleaned_svcs = ["admin", *cleaned_svcs]
            target.custom_allowed_services = cleaned_svcs
    if body.extra_permissions is not None:
        clean_extra = sanitize_permission_keys(body.extra_permissions)
        can_assign_admins = actor.role_code in ("super_admin", "owner") or user_has_action_permission(
            actor, actor_role, "admin.admins.assign"
        )
        if has_any_admin_permission(clean_extra) and not can_assign_admins:
            raise HTTPException(status_code=403, detail="Admin icazəsi əlavə etmək üçün «admin.admins.assign» tələb olunur.")
        target.extra_permissions = clean_extra
    if body.revoked_permissions is not None:
        target.revoked_permissions = sanitize_permission_keys(body.revoked_permissions)
    if (body.extra_permissions is not None or body.revoked_permissions is not None) and target.role_code not in ("super_admin", "owner"):
        # Ensure derived services stay in sync with newly added extra_permissions
        _items, assignable_ids = await _get_assignable_services_for_actor(db, actor, actor_role, actor_sess)
        cur_role = await _get_role(db, target.tenant_id, target.role_code)
        cur_role_perms = (
            sanitize_permission_keys(getattr(cur_role, "permissions_json", None))
            if cur_role and getattr(cur_role, "permissions_json", None)
            else list(DEFAULT_ROLE_PERMISSIONS.get(target.role_code, []))
        )
        eff_keys = list((set(cur_role_perms) | set(target.extra_permissions or [])) - set(target.revoked_permissions or []))
        derived_svcs = derive_services_from_permissions(eff_keys)
        merged_svcs = _sanitize_employee_services(
            list(set(target.custom_allowed_services or []) | set(derived_svcs)), assignable_ids
        )
        if (target.role_code == "company_admin" or has_any_admin_permission(eff_keys)) and "admin" not in merged_svcs:
            merged_svcs = ["admin", *merged_svcs]
        target.custom_allowed_services = merged_svcs
    if body.custom_allowed_services is not None:
        if target.role_code not in ("super_admin", "owner"):
            _items, assignable_ids = await _get_assignable_services_for_actor(db, actor, actor_role, actor_sess)
            target.custom_allowed_services = _sanitize_employee_services(body.custom_allowed_services, assignable_ids)
        else:
            target.custom_allowed_services = [s for s in body.custom_allowed_services if s in ALL_SERVICE_IDS]
    if body.custom_allowed_sections is not None:
        if target.role_code not in ("super_admin", "owner"):
            _items, assignable_ids = await _get_assignable_services_for_actor(db, actor, actor_role, actor_sess)
            effective_svcs = set(target.custom_allowed_services or []) or set(assignable_ids)
            target.custom_allowed_sections = sanitize_section_overrides(
                body.custom_allowed_sections,
                effective_svcs & set(assignable_ids),
            )
        else:
            target.custom_allowed_sections = {}
    elif body.custom_allowed_services is not None and target.role_code not in ("super_admin", "owner"):
        # Prune section overrides for any service that was just removed from the employee
        target.custom_allowed_sections = sanitize_section_overrides(
            getattr(target, "custom_allowed_sections", None),
            set(target.custom_allowed_services or []),
        )
    if body.status in ("active", "suspended"):
        if target.id == actor.id and body.status == "suspended":
            raise HTTPException(status_code=400, detail="Öz hesabınızı deaktiv edə bilməzsiniz.")
        if body.status == "active" and not target.password_hash and not getattr(target, "central_account_uid", ""):
            target.status = "pending_password"
        else:
            target.status = body.status
        if body.status == "suspended":
            sess_rows = (
                await db.execute(select(AdminAuthSession).where(AdminAuthSession.user_id == target.id))
            ).scalars().all()
            for s in sess_rows:
                s.is_revoked = True

    await _log_auth(
        db,
        action="ACCOUNT_UPDATED",
        summary=f"Hesab yeniləndi: {target.full_name} (Rol: {target.role_code}, Status: {target.status})",
        actor_name=actor.full_name,
        actor_role=actor.role_code,
        entity_ref=target.email,
        path=f"/api/v1/auth/accounts/{user_id}",
        tenant_id=target.tenant_id,
    )
    await db.commit()
    if getattr(target, "central_account_uid", "") and (
        getattr(actor_sess, "central_access_token", "") or central_account_client.has_service_key
    ):
        await _call_central_with_refresh(
            db,
            actor_sess,
            lambda tok: central_account_client.admin_update_account(
                target.central_account_uid,
                full_name=body.full_name,
                primary_email=body.personal_email,
                phone=body.phone,
                is_active=(body.status == "active") if body.status in ("active", "suspended") else None,
                actor_bearer_token=tok,
            ),
        )
    r = await _get_role(db, target.tenant_id, target.role_code)
    target_ent = await _compute_user_entitlement(db, target, r)
    return {"account": _serialize_user(target, r, entitlement=target_ent)}


@router.post("/accounts/{user_id}/resend-invite")
async def resend_invite_or_reset(
    user_id: str,
    purpose: str = Query(default="invite"),
    auth=Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    actor, actor_role, _ = auth
    can_owners = actor.role_code == "super_admin" or (actor_role and actor_role.can_manage_owners)
    can_emps = actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)
    if not (can_owners or can_emps):
        raise HTTPException(status_code=403, detail="İcazə yoxdur.")

    target = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Hesab tapılmadı.")
    if not can_owners and target.tenant_id != actor.tenant_id:
        raise HTTPException(status_code=403, detail="Bu hesaba giriş icazəniz yoxdur.")

    r = await _get_role(db, target.tenant_id, target.role_code)
    use_purpose = "reset" if (purpose == "reset" or target.password_hash) else "invite"
    dest_email = (target.personal_email or target.email).strip().lower()
    _invite_url, outbox = await _issue_invite_and_email(
        db,
        user=target,
        role_label=target.position.strip() or (r.name if r else target.role_code),
        purpose=use_purpose,
        override_email=dest_email,
    )
    await _log_auth(
        db,
        action="INVITE_RESENT",
        summary=f"Şifrə təyin/sıfırlama linki istifadəçinin əsas e-poçtuna göndərildi: {target.full_name} ({dest_email})",
        actor_name=actor.full_name,
        actor_role=actor.role_code,
        entity_ref=dest_email,
        path=f"/api/v1/auth/accounts/{user_id}/resend-invite",
        tenant_id=target.tenant_id,
    )
    await db.commit()
    return {
        "sent": True,
        "email": dest_email,
        "email_delivery_status": outbox.delivery_status,
        "message": f"Şifrə linki istifadəçinin əsas e-poçt ünvanına ({dest_email}) göndərildi.",
    }


@router.post("/accounts/{user_id}/revoke-sessions")
async def revoke_user_sessions(user_id: str, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    actor, actor_role, actor_sess = auth
    if not (actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)):
        raise HTTPException(status_code=403, detail="İcazə yoxdur.")
    target = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Hesab tapılmadı.")
    if actor.role_code != "super_admin" and target.tenant_id != actor.tenant_id:
        raise HTTPException(status_code=403, detail="Yalnız öz şirkətinizin hesablarını idarə edə bilərsiniz.")
    rows = (
        await db.execute(select(AdminAuthSession).where(AdminAuthSession.user_id == user_id))
    ).scalars().all()
    for s in rows:
        s.is_revoked = True
    await db.commit()
    if getattr(target, "central_account_uid", "") and (
        getattr(actor_sess, "central_access_token", "") or central_account_client.has_service_key
    ):
        await _call_central_with_refresh(
            db,
            actor_sess,
            lambda tok: central_account_client.admin_revoke_sessions(target.central_account_uid, actor_bearer_token=tok),
        )
    return {"revoked": len(rows)}


@router.post("/accounts/{user_id}/unlock")
async def unlock_user_account(user_id: str, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    """v2.0.0: ERP_BUSINESS_ADMIN unlocks a brute-force locked (HTTP 423) ERP_USER in accounts.uyol.app."""
    actor, actor_role, actor_sess = auth
    if not (actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)):
        raise HTTPException(status_code=403, detail="İcazə yoxdur.")
    target = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Hesab tapılmadı.")
    if actor.role_code != "super_admin" and target.tenant_id != actor.tenant_id:
        raise HTTPException(status_code=403, detail="Yalnız öz şirkətinizin hesabının kilidini aça bilərsiniz.")
    if getattr(target, "central_account_uid", ""):
        c_res = await _call_central_with_refresh(
            db,
            actor_sess,
            lambda tok: central_account_client.admin_unlock_account(target.central_account_uid, actor_bearer_token=tok),
        )
        if not c_res.get("ok"):
            raise HTTPException(status_code=c_res.get("status_code") or 400, detail=c_res.get("error") or "Kilid açıla bilmədi.")
    await _log_auth(
        db,
        action="ACCOUNT_UNLOCKED",
        summary=f"Hesabın giriş kilidi açıldı: {target.full_name} ({target.email})",
        actor_name=actor.full_name,
        actor_role=actor.role_code,
        entity_ref=target.email,
        path=f"/api/v1/auth/accounts/{user_id}/unlock",
        tenant_id=target.tenant_id,
    )
    await db.commit()
    return {"unlocked": True, "id": user_id}


@router.post("/accounts/{user_id}/resend-otp")
async def admin_resend_user_otp(user_id: str, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    """
    v2.0.0: ERP_BUSINESS_ADMIN resends registration OTP for an unverified ERP_USER via
    POST /api/v1/admin/accounts/{uid}/resend-otp (invalidates previous OTP & sends fresh 6-digit code).
    """
    actor, actor_role, actor_sess = auth
    if not (actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)):
        raise HTTPException(status_code=403, detail="İcazə yoxdur.")
    target = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Hesab tapılmadı.")
    if actor.role_code != "super_admin" and target.tenant_id != actor.tenant_id:
        raise HTTPException(status_code=403, detail="Yalnız öz şirkətinizin hesabları üçün OTP göndərə bilərsiniz.")

    target_email = (target.personal_email or target.email).strip().lower()
    if getattr(target, "central_account_uid", ""):
        c_res = await _call_central_with_refresh(
            db,
            actor_sess,
            lambda tok: central_account_client.admin_resend_otp(target.central_account_uid, actor_bearer_token=tok),
        )
    else:
        c_res = await central_account_client.resend_registration_otp(target_email)

    if not c_res.get("ok"):
        raise HTTPException(
            status_code=c_res.get("status_code") or 400,
            detail=c_res.get("error") or "Qeydiyyat OTP kodu yenidən göndərilə bilmədi.",
        )

    await _log_auth(
        db,
        action="OTP_RESENT",
        summary=f"Qeydiyyat OTP kodu yenidən göndərildi (köhnə OTP ləğv edildi): {target.full_name} ({target_email})",
        actor_name=actor.full_name,
        actor_role=actor.role_code,
        entity_ref=target_email,
        path=f"/api/v1/auth/accounts/{user_id}/resend-otp",
        tenant_id=target.tenant_id,
    )
    await db.commit()
    return {
        "sent": True,
        "id": user_id,
        "email": target_email,
        "message": f"Yeni 6 rəqəmli qeydiyyat OTP kodu {target_email} ünvanına göndərildi (köhnə OTP ləğv edildi).",
    }


@router.post("/accounts/{user_id}/restore")
async def restore_deleted_account(user_id: str, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    """v2.0.0: ERP_BUSINESS_ADMIN restores a soft-deleted ERP_USER account."""
    actor, actor_role, actor_sess = auth
    if not (actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)):
        raise HTTPException(status_code=403, detail="İcazə yoxdur.")
    target = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Hesab tapılmadı.")
    if actor.role_code != "super_admin" and target.tenant_id != actor.tenant_id:
        raise HTTPException(status_code=403, detail="Yalnız öz şirkətinizin hesabını bərpa edə bilərsiniz.")
    if getattr(target, "central_account_uid", ""):
        c_res = await _call_central_with_refresh(
            db,
            actor_sess,
            lambda tok: central_account_client.admin_restore_account(target.central_account_uid, actor_bearer_token=tok),
        )
        if not c_res.get("ok"):
            raise HTTPException(status_code=c_res.get("status_code") or 400, detail=c_res.get("error") or "Hesab bərpa edilə bilmədi.")
    target.status = "active"
    await _log_auth(
        db,
        action="ACCOUNT_RESTORED",
        summary=f"Silinmiş hesab bərpa edildi: {target.full_name} ({target.email})",
        actor_name=actor.full_name,
        actor_role=actor.role_code,
        entity_ref=target.email,
        path=f"/api/v1/auth/accounts/{user_id}/restore",
        tenant_id=target.tenant_id,
    )
    await db.commit()
    r = await _get_role(db, target.tenant_id, target.role_code)
    return {"restored": True, "account": _serialize_user(target, r)}


@router.post("/accounts/{user_id}/reset-password")
async def admin_reset_user_password(
    user_id: str, body: AdminResetPasswordBody, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)
):
    """v2.0.0: ERP_BUSINESS_ADMIN resets an ERP_USER's password directly in accounts.uyol.app (unlocks + revokes sessions)."""
    actor, actor_role, actor_sess = auth
    if not (actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)):
        raise HTTPException(status_code=403, detail="İcazə yoxdur.")
    target = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Hesab tapılmadı.")
    if actor.role_code != "super_admin" and (target.tenant_id != actor.tenant_id or target.role_code in ("super_admin", "owner")):
        raise HTTPException(status_code=403, detail="Bu hesabın şifrəsini sıfırlamağa icazəniz yoxdur.")
    if getattr(target, "central_account_uid", ""):
        c_res = await _call_central_with_refresh(
            db,
            actor_sess,
            lambda tok: central_account_client.admin_reset_password(
                target.central_account_uid, body.new_password, body.revoke_sessions, actor_bearer_token=tok
            ),
        )
        if not c_res.get("synced"):
            raise HTTPException(status_code=c_res.get("status_code") or 400, detail=c_res.get("error") or "Şifrə sıfırlana bilmədi.")
    target.password_hash = hash_password(body.new_password)
    if body.revoke_sessions:
        srows = (await db.execute(select(AdminAuthSession).where(AdminAuthSession.user_id == target.id))).scalars().all()
        for s in srows:
            s.is_revoked = True
    await _log_auth(
        db,
        action="ADMIN_PASSWORD_RESET",
        summary=f"{actor.full_name} {target.full_name} hesabının şifrəsini yenilədi.",
        actor_name=actor.full_name,
        actor_role=actor.role_code,
        entity_ref=target.email,
        path=f"/api/v1/auth/accounts/{user_id}/reset-password",
        tenant_id=target.tenant_id,
    )
    await db.commit()
    await _sync_email_service(target, event="password_updated", raw_password=body.new_password)
    return {"reset": True, "id": user_id}


@router.get("/central-audit-logs")
async def list_central_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    auth=Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    """Proxies filtered ERP audit logs from https://accounts.uyol.app for ERP_BUSINESS_ADMIN."""
    actor, actor_role, actor_sess = auth
    if not (actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_view_audit_logs)):
        raise HTTPException(status_code=403, detail="Audit jurnalına baxmaq üçün icazəniz yoxdur.")
    c_res = await _call_central_with_refresh(
        db,
        actor_sess,
        lambda tok: central_account_client.admin_list_audit_logs(actor_bearer_token=tok, limit=limit, offset=offset),
    )
    if not c_res.get("ok"):
        return {"connected": False, "logs": [], "total": 0, "error": c_res.get("error")}
    return {"connected": True, **(c_res.get("data") or {})}


@router.delete("/accounts/{user_id}")
async def delete_account(user_id: str, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    """
    v2.0.0 Creator-Ownership Soft-Delete Rule:
    - ERP_BUSINESS_ADMIN may ONLY delete ERP_USER accounts that THEY created (createdBy check).
    - Soft-deletes account (`status = 'deleted'`) + revokes all sessions so it can be restored via `/restore`.
    """
    actor, actor_role, actor_sess = auth
    can_owners = actor.role_code == "super_admin" or (actor_role and actor_role.can_manage_owners)
    can_emps = actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)
    if not (can_owners or can_emps):
        raise HTTPException(status_code=403, detail="İcazə yoxdur.")

    target = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Hesab tapılmadı.")
    if target.id == actor.id or target.role_code == "super_admin":
        raise HTTPException(status_code=400, detail="Bu hesabı silmək olmaz.")
    if target.role_code == "owner" and not can_owners:
        raise HTTPException(status_code=403, detail="ERP_BUSINESS_ADMIN hesabını başqa ERP_BUSINESS_ADMIN silə bilməz.")
    if not can_owners and target.tenant_id != actor.tenant_id:
        raise HTTPException(status_code=403, detail="Yalnız öz şirkətiniz daxilindəki hesabları idarə edə bilərsiniz.")
    if not can_owners and not _is_creator_of_target(actor, target):
        raise HTTPException(
            status_code=403,
            detail="Təhlükəsizlik qaydası: ERP_BUSINESS_ADMIN yalnız öz yaratdığı ERP_USER hesablarını silə bilər.",
        )

    central_uid = getattr(target, "central_account_uid", "") or ""
    if central_uid and (getattr(actor_sess, "central_access_token", "") or central_account_client.has_service_key):
        c_res = await _call_central_with_refresh(
            db,
            actor_sess,
            lambda tok: central_account_client.admin_delete_account(central_uid, actor_bearer_token=tok),
        )
        if not c_res.get("ok") and not c_res.get("skipped") and not c_res.get("unreachable"):
            raise HTTPException(
                status_code=c_res.get("status_code") or 403,
                detail=c_res.get("error") or "Mərkəzi Hesab sistemi bu hesabın silinməsinə icazə vermədi.",
            )

    email = target.email
    name = target.full_name
    target.status = "deleted"
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="00-admin",
        entity_type="account",
        entity_label="İstifadəçi Hesabı",
        entity_id=target.id,
        title=f"{name} ({email})",
        subtitle=f"Rol: {target.role_code} · Şöbə: {target.department}",
        obj=target,
        tenant_id=target.tenant_id,
        actor_user_id=actor.id,
        actor_name=actor.full_name or actor.email,
        actor_email=actor.email,
        actor_role=actor.role_code,
        restore_mode="native",
    )
    sess_rows = (await db.execute(select(AdminAuthSession).where(AdminAuthSession.user_id == target.id))).scalars().all()
    for s in sess_rows:
        s.is_revoked = True
    await _log_auth(
        db,
        action="ACCOUNT_DELETED",
        summary=f"Hesab soft-delete edildi və sessiyaları bağlandı: {name} ({email})",
        actor_name=actor.full_name,
        actor_role=actor.role_code,
        entity_ref=email,
        path=f"/api/v1/auth/accounts/{user_id}",
        tenant_id=target.tenant_id,
    )
    await db.commit()
    return {"deleted": True, "soft_deleted": True, "id": user_id}


# ============================================================================
# 4. ROLES & PERMISSIONS MATRIX
# ============================================================================
@router.get("/permissions-catalog")
async def get_permissions_catalog(auth=Depends(get_current_auth)):
    """Returns the complete ultra-granular atomic permissions catalog grouped by business category."""
    return {
        "total": len(PERMISSIONS_CATALOG),
        "categories": PERMISSION_CATEGORIES,
        "permissions": PERMISSIONS_CATALOG,
    }


@router.get("/roles")
async def list_roles(auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    """
    Returns roles visible to the logged-in user's company:
      1. All platform-wide Global Roles (`tenant_id == "__global__"`) usable by every company.
      2. This company's own Custom Roles (`tenant_id == actor.tenant_id`).
    NEVER returns another company's custom roles.
    """
    actor, actor_role, actor_sess = auth
    rows = (
        await db.execute(
            select(AdminRole)
            .where(AdminRole.tenant_id.in_([GLOBAL_ROLE_TENANT_ID, actor.tenant_id]))
            .order_by(desc(AdminRole.is_system), AdminRole.created_at)
        )
    ).scalars().all()
    # If this company has a customized company-scoped override for a global role code,
    # return the company's override instead of duplicating the global template row.
    company_codes = {r.code for r in rows if r.tenant_id == actor.tenant_id}
    global_codes = {r.code for r in rows if r.tenant_id == GLOBAL_ROLE_TENANT_ID}
    effective_rows = [
        r for r in rows if not (r.tenant_id == GLOBAL_ROLE_TENANT_ID and r.code in company_codes)
    ]
    # Sort: System/default roles -> Global custom roles -> Company custom roles
    rows_sorted = sorted(
        effective_rows,
        key=lambda r: (
            0 if (r.tenant_id == GLOBAL_ROLE_TENANT_ID or r.code in global_codes) else 1,
            0 if r.is_system else 1,
            r.created_at.timestamp() if r.created_at else 0,
        ),
    )
    assignable_services, _ids = await _get_assignable_services_for_actor(db, actor, actor_role, actor_sess)
    serialized_roles = []
    for r in rows_sorted:
        item = _serialize_role(r)
        item["is_company_override"] = bool(r.tenant_id == actor.tenant_id and r.code in global_codes)
        serialized_roles.append(item)
    return {
        "roles": serialized_roles,
        "all_services": ALL_ERP_SERVICES,
        "assignable_services": assignable_services,
        "permission_categories": PERMISSION_CATEGORIES,
        "permissions_catalog": PERMISSIONS_CATALOG,
    }


@router.post("/roles")
async def create_role(body: RoleCreateRequest, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    """Creates a company-scoped Custom Role (`tenant_id = actor.tenant_id`), isolated to this company."""
    actor, actor_role, actor_sess = auth
    if not (
        actor.role_code in ("super_admin", "owner")
        or (actor_role and actor_role.can_manage_roles)
        or user_has_action_permission(actor, actor_role, "admin.roles.create")
    ):
        raise HTTPException(status_code=403, detail="Rol yaratmaq üçün icazəniz yoxdur.")
    code = re.sub(r"[^a-z0-9_]+", "_", body.code.strip().lower()).strip("_")
    if len(code) < 2:
        raise HTTPException(status_code=422, detail="Rol kodu ən az 2 latın simvolu/rəqəmdən ibarət olmalıdır.")
    dup = (
        await db.execute(
            select(AdminRole.id).where(
                AdminRole.tenant_id.in_([GLOBAL_ROLE_TENANT_ID, actor.tenant_id]),
                AdminRole.code == code,
            )
        )
    ).first()
    if dup:
        raise HTTPException(status_code=409, detail="Bu rol kodu qlobal və ya şirkət rolları arasında artıq mövcuddur.")
    _items, assignable_ids = await _get_assignable_services_for_actor(db, actor, actor_role, actor_sess)
    clean_perms = sanitize_permission_keys(body.permissions_json)
    can_assign_admins = actor.role_code in ("super_admin", "owner") or user_has_action_permission(
        actor, actor_role, "admin.admins.assign"
    )
    if has_any_admin_permission(clean_perms) and not can_assign_admins:
        raise HTTPException(status_code=403, detail="Admin icazəli rol yaratmaq üçün «admin.admins.assign» tələb olunur.")

    derived_svcs = derive_services_from_permissions(clean_perms) if clean_perms else body.allowed_services
    allowed_svcs = _sanitize_employee_services(derived_svcs, assignable_ids)
    if has_any_admin_permission(clean_perms) and "admin" not in allowed_svcs:
        allowed_svcs = ["admin", *allowed_svcs]

    r = AdminRole(
        tenant_id=actor.tenant_id,
        code=code,
        name=body.name.strip(),
        description=body.description.strip(),
        allowed_services=allowed_svcs,
        permissions_json=clean_perms,
        can_manage_owners=False,
        can_manage_employees=body.can_manage_employees
        or any(k in clean_perms for k in ("admin.users.view", "admin.users.create", "admin.users.edit")),
        can_manage_roles=body.can_manage_roles
        or any(k in clean_perms for k in ("admin.roles.create", "admin.roles.edit", "admin.roles.assign")),
        can_view_audit_logs=body.can_view_audit_logs or ("admin.audit_logs.view" in clean_perms),
        can_export_data=body.can_export_data,
        can_manage_schema=body.can_manage_schema,
        can_view_trips_readonly=body.can_view_trips_readonly
        or ("logistics.trip.view_readonly" in clean_perms and "logistics.trip.manage" not in clean_perms),
        is_system=False,
    )
    db.add(r)
    await db.commit()
    await db.refresh(r)
    return _serialize_role(r)


@router.patch("/roles/{role_id}")
async def update_role(
    role_id: str,
    body: RoleUpdateRequest,
    for_company: bool = Query(default=False),
    auth=Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    actor, actor_role, actor_sess = auth
    if not (
        actor.role_code in ("super_admin", "owner")
        or (actor_role and actor_role.can_manage_roles)
        or user_has_action_permission(actor, actor_role, "admin.roles.edit")
    ):
        raise HTTPException(status_code=403, detail="Rolları redaktə etmək üçün icazəniz yoxdur.")
    r = (await db.execute(select(AdminRole).where(AdminRole.id == role_id))).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="Rol tapılmadı.")
    if r.code in ("super_admin", "owner") and actor.role_code != "super_admin":
        raise HTTPException(status_code=403, detail="Super Admin / Sahibkar rolunu dəyişmək olmaz.")
    if r.tenant_id == GLOBAL_ROLE_TENANT_ID and actor.role_code != "super_admin":
        if not for_company:
            raise HTTPException(
                status_code=403,
                detail="Qlobal rolları yalnız UYOL Əsas Admin Paneli dəyişə bilər. Öz şirkətiniz üçün fərdiləşdirmək üçün for_company=true istifadə edin.",
            )
        # Copy-on-write: NEVER mutate the shared __global__ template; create or fetch this company's own override row
        existing_override = (
            await db.execute(
                select(AdminRole).where(
                    AdminRole.tenant_id == actor.tenant_id,
                    AdminRole.code == r.code,
                )
            )
        ).scalar_one_or_none()
        if existing_override:
            r = existing_override
        else:
            override = AdminRole(
                tenant_id=actor.tenant_id,
                code=r.code,
                name=r.name,
                description=r.description,
                allowed_services=list(r.allowed_services or []),
                allowed_sections=dict(getattr(r, "allowed_sections", None) or {}),
                permissions_json=list(r.permissions_json or DEFAULT_ROLE_PERMISSIONS.get(r.code, [])),
                can_manage_owners=False,
                can_manage_employees=bool(r.can_manage_employees),
                can_manage_roles=bool(r.can_manage_roles),
                can_view_audit_logs=bool(r.can_view_audit_logs),
                can_export_data=bool(r.can_export_data),
                can_manage_schema=bool(r.can_manage_schema),
                can_view_trips_readonly=bool(getattr(r, "can_view_trips_readonly", False)),
                is_system=False,
            )
            db.add(override)
            await db.flush()
            r = override
    if r.tenant_id != GLOBAL_ROLE_TENANT_ID and r.tenant_id != actor.tenant_id and actor.role_code != "super_admin":
        raise HTTPException(status_code=403, detail="Başqa şirkətin rolunu redaktə etmək qadağandır.")
    _items, assignable_ids = await _get_assignable_services_for_actor(db, actor, actor_role, actor_sess)
    can_assign_admins = actor.role_code in ("super_admin", "owner") or user_has_action_permission(
        actor, actor_role, "admin.admins.assign"
    )
    diffs: dict[str, dict[str, Any]] = {}
    updates = body.model_dump(exclude_none=True)
    if "permissions_json" in updates:
        clean_perms = sanitize_permission_keys(updates["permissions_json"])
        if has_any_admin_permission(clean_perms) and not can_assign_admins:
            raise HTTPException(status_code=403, detail="Admin icazələrini dəyişmək üçün «admin.admins.assign» tələb olunur.")
        updates["permissions_json"] = clean_perms
        derived_svcs = derive_services_from_permissions(clean_perms)
        cleaned_svcs = _sanitize_employee_services(derived_svcs, assignable_ids)
        if (r.code == "company_admin" or has_any_admin_permission(clean_perms)) and "admin" not in cleaned_svcs:
            cleaned_svcs = ["admin", *cleaned_svcs]
        updates["allowed_services"] = cleaned_svcs
        updates["can_manage_employees"] = any(
            k in clean_perms for k in ("admin.users.view", "admin.users.create", "admin.users.edit")
        )
        updates["can_manage_roles"] = any(
            k in clean_perms for k in ("admin.roles.create", "admin.roles.edit", "admin.roles.assign")
        )
        updates["can_view_audit_logs"] = "admin.audit_logs.view" in clean_perms
        updates["can_view_trips_readonly"] = (
            "logistics.trip.view_readonly" in clean_perms and "logistics.trip.manage" not in clean_perms
        )

    for k, v in updates.items():
        if k == "allowed_services" and "permissions_json" not in updates:
            if r.code not in ("super_admin", "owner"):
                v = _sanitize_employee_services(v, assignable_ids)
            else:
                v = [s for s in v if s in ALL_SERVICE_IDS]
        old_val = getattr(r, k, None)
        if old_val != v:
            diffs[k] = {"old": old_val, "new": v}
            setattr(r, k, v)
    if diffs:
        db.add(
            AdminAuditLog(
                tenant_id=actor.tenant_id,
                source_service="00-admin",
                actor_name=actor.full_name,
                actor_role=actor.role_code,
                action="UPDATE",
                entity_type="Rol (RBAC)",
                entity_ref=r.code,
                summary=f"Rol yeniləndi: {r.name} ({r.code})",
                http_method="PATCH",
                path=f"/api/v1/auth/roles/{role_id}",
                field_diffs=diffs,
            )
        )
    await db.commit()
    await db.refresh(r)
    return _serialize_role(r)


@router.delete("/roles/{role_id}")
async def delete_role(role_id: str, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    actor, actor_role, _ = auth
    if not (
        actor.role_code in ("super_admin", "owner")
        or (actor_role and actor_role.can_manage_roles)
        or user_has_action_permission(actor, actor_role, "admin.roles.delete")
    ):
        raise HTTPException(status_code=403, detail="İcazə yoxdur.")
    r = (await db.execute(select(AdminRole).where(AdminRole.id == role_id))).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="Rol tapılmadı.")
    if r.is_system:
        raise HTTPException(status_code=400, detail="Sistem rollarını silmək olmaz.")
    if r.tenant_id == GLOBAL_ROLE_TENANT_ID and actor.role_code != "super_admin":
        raise HTTPException(status_code=403, detail="Qlobal rolları yalnız UYOL Əsas Admin Paneli silə bilər.")
    if r.tenant_id != GLOBAL_ROLE_TENANT_ID and r.tenant_id != actor.tenant_id and actor.role_code != "super_admin":
        raise HTTPException(status_code=403, detail="Başqa şirkətin rolunu silmək qadağandır.")
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="00-admin",
        entity_type="role",
        entity_label="Xüsusi Rol",
        entity_id=r.id,
        title=f"{r.name} ({r.code})",
        subtitle=r.description or "",
        obj=r,
        tenant_id=r.tenant_id,
        actor_user_id=actor.id,
        actor_name=actor.full_name or actor.email,
        actor_email=actor.email,
        actor_role=actor.role_code,
    )
    await db.delete(r)
    await db.commit()
    return {"deleted": True}


# ============================================================================
# 5. SENT EMAIL OUTBOX (Invite & Password-Reset Links Preview)
# ============================================================================
@router.get("/outbox")
async def list_email_outbox(
    limit: int = Query(default=40, le=100), auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)
):
    actor, actor_role, _ = auth
    can_owners = actor.role_code == "super_admin" or (actor_role and actor_role.can_manage_owners)
    can_emps = actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)
    if not (can_owners or can_emps):
        raise HTTPException(status_code=403, detail="E-poçt jurnalına baxmaq üçün icazəniz yoxdur.")

    stmt = select(AdminEmailOutbox)
    if not can_owners:
        stmt = stmt.where(AdminEmailOutbox.tenant_id == actor.tenant_id)
    rows = (await db.execute(stmt.order_by(desc(AdminEmailOutbox.created_at)).limit(limit))).scalars().all()
    return {
        "smtp_configured": bool(config.smtp_host),
        "total": len(rows),
        "emails": [
            {
                "id": e.id,
                "recipient_email": e.recipient_email,
                "recipient_name": e.recipient_name,
                "recipient_role": e.recipient_role,
                "subject": e.subject,
                "delivery_status": e.delivery_status,
                "delivery_error": e.delivery_error,
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e in rows
        ],
    }
