from __future__ import annotations

import re
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_router import GLOBAL_ROLE_TENANT_ID, _serialize_role
from app.config import config
from app.database import get_db
from app.landing_router import _require_platform_admin
from app.models import AdminAuditLog, AdminRole, AdminUserAccount
from uyol_sdk.permissions import (
    PERMISSION_CATEGORIES,
    PERMISSIONS_CATALOG,
    derive_services_from_permissions,
    has_any_admin_permission,
    sanitize_permission_keys,
)

router = APIRouter(
    prefix="/api/v1/admin/global-roles",
    tags=["Admin Panel: Global Roles & Permissions (admin.uyol.app)"],
)

LOCKED_GLOBAL_CODES = {"super_admin", "owner"}
NON_DELETABLE_GLOBAL_CODES = {"super_admin", "owner", "company_admin", "dispatcher"}


class GlobalRoleCreateRequest(BaseModel):
    code: str = Field(..., min_length=2, max_length=48)
    name: str = Field(..., min_length=2, max_length=120)
    description: str = Field(default="", max_length=300)
    permissions_json: list[str] = Field(default_factory=list)
    can_export_data: bool = True
    can_manage_schema: bool = False


class GlobalRoleUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    description: Optional[str] = Field(default=None, max_length=300)
    permissions_json: Optional[list[str]] = None
    can_export_data: Optional[bool] = None
    can_manage_schema: Optional[bool] = None


def _derive_global_services(perms: list[str], role_code: str = "") -> list[str]:
    svcs = list(derive_services_from_permissions(perms))
    if "email" not in svcs:
        svcs.append("email")
    if (role_code == "company_admin" or has_any_admin_permission(perms)) and "admin" not in svcs:
        svcs.insert(0, "admin")
    return svcs


def _enrich_global_role(r: AdminRole, usage_map: dict[str, int]) -> dict[str, Any]:
    base = _serialize_role(r)
    base["locked"] = r.code in LOCKED_GLOBAL_CODES
    base["deletable"] = r.code not in NON_DELETABLE_GLOBAL_CODES
    base["assigned_users_count"] = int(usage_map.get(r.code, 0))
    return base


async def _get_global_usage_counts(db: AsyncSession) -> dict[str, int]:
    """Aggregate read-only usage counts per global role code (zero company-private details exposed)."""
    rows = (
        await db.execute(
            select(AdminUserAccount.role_code, func.count(AdminUserAccount.id))
            .where(AdminUserAccount.status != "deleted")
            .group_by(AdminUserAccount.role_code)
        )
    ).all()
    return {str(code): int(cnt) for code, cnt in rows if code}


@router.get("/permissions-catalog")
async def get_global_permissions_catalog(
    _admin: dict[str, str] = Depends(_require_platform_admin),
):
    """Returns all 119 atomic ERP permissions grouped into 11 business categories."""
    return {
        "total": len(PERMISSIONS_CATALOG),
        "categories": PERMISSION_CATEGORIES,
        "permissions": PERMISSIONS_CATALOG,
    }


@router.get("")
async def list_global_roles(
    include_locked: bool = Query(default=True, description="Include super_admin / owner locked templates"),
    _admin: dict[str, str] = Depends(_require_platform_admin),
    db: AsyncSession = Depends(get_db),
):
    """
    Lists ONLY platform-wide Global Roles (`tenant_id == "__global__"`).
    STRICT NON-INTERFERENCE: Company-specific custom roles are NEVER returned here.
    """
    rows = (
        await db.execute(
            select(AdminRole)
            .where(AdminRole.tenant_id == GLOBAL_ROLE_TENANT_ID)
            .order_by(desc(AdminRole.is_system), AdminRole.created_at.asc())
        )
    ).scalars().all()
    if not include_locked:
        rows = [r for r in rows if r.code not in LOCKED_GLOBAL_CODES]

    usage_map = await _get_global_usage_counts(db)
    return {
        "scope": "global",
        "total": len(rows),
        "roles": [_enrich_global_role(r, usage_map) for r in rows],
        "permission_categories": PERMISSION_CATEGORIES,
        "permissions_catalog": PERMISSIONS_CATALOG,
    }


@router.get("/{role_id}")
async def get_global_role(
    role_id: str,
    _admin: dict[str, str] = Depends(_require_platform_admin),
    db: AsyncSession = Depends(get_db),
):
    """Returns a single Global Role. Returns 404 for company-specific custom roles."""
    r = (
        await db.execute(
            select(AdminRole).where(
                AdminRole.id == role_id,
                AdminRole.tenant_id == GLOBAL_ROLE_TENANT_ID,
            )
        )
    ).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="Qlobal rol tapılmadı.")
    usage_map = await _get_global_usage_counts(db)
    return _enrich_global_role(r, usage_map)


@router.post("", status_code=201)
async def create_global_role(
    body: GlobalRoleCreateRequest,
    admin: dict[str, str] = Depends(_require_platform_admin),
    db: AsyncSession = Depends(get_db),
):
    """
    Creates a new platform-wide Global Role (`tenant_id == "__global__"`).
    Immediately visible and assignable across ALL ERP companies.
    """
    code = re.sub(r"[^a-z0-9_]+", "_", body.code.strip().lower()).strip("_")
    if len(code) < 2:
        raise HTTPException(status_code=422, detail="Rol kodu ən az 2 latın simvolu/rəqəmdən ibarət olmalıdır.")
    if code in LOCKED_GLOBAL_CODES:
        raise HTTPException(status_code=400, detail="Bu sistem rol kodu qorunur.")

    dup = (
        await db.execute(
            select(AdminRole.id).where(
                AdminRole.tenant_id == GLOBAL_ROLE_TENANT_ID,
                AdminRole.code == code,
            )
        )
    ).first()
    if dup:
        raise HTTPException(status_code=409, detail=f"«{code}» kodlu qlobal rol artıq mövcuddur.")

    clean_perms = sanitize_permission_keys(body.permissions_json)
    if "email.inbox.use" not in clean_perms:
        clean_perms = ["email.inbox.use", *clean_perms]
    allowed_svcs = _derive_global_services(clean_perms, code)

    r = AdminRole(
        tenant_id=GLOBAL_ROLE_TENANT_ID,
        code=code,
        name=body.name.strip(),
        description=body.description.strip(),
        allowed_services=allowed_svcs,
        permissions_json=clean_perms,
        can_manage_owners=False,
        can_manage_employees=any(
            k in clean_perms for k in ("admin.users.view", "admin.users.create", "admin.users.edit")
        ),
        can_manage_roles=any(
            k in clean_perms for k in ("admin.roles.create", "admin.roles.edit", "admin.roles.assign")
        ),
        can_view_audit_logs=("admin.audit_logs.view" in clean_perms),
        can_export_data=body.can_export_data,
        can_manage_schema=body.can_manage_schema,
        can_view_trips_readonly=(
            "logistics.trip.view_readonly" in clean_perms and "logistics.trip.manage" not in clean_perms
        ),
        is_system=False,
    )
    db.add(r)
    db.add(
        AdminAuditLog(
            tenant_id=GLOBAL_ROLE_TENANT_ID,
            source_service="00-admin",
            actor_name=admin["actor"],
            actor_email=admin["actor"] if "@" in admin["actor"] else "",
            actor_role=admin["role"],
            action="GLOBAL_ROLE_CREATED",
            entity_type="Qlobal Rol (RBAC)",
            entity_ref=code,
            summary=f"admin.uyol.app yeni qlobal rol yaratdı: {r.name} ({code}, {len(clean_perms)} icazə)",
            http_method="POST",
            path="/api/v1/admin/global-roles",
            details={"code": code, "permission_count": len(clean_perms)},
        )
    )
    await db.commit()
    await db.refresh(r)
    return _enrich_global_role(r, {})


@router.patch("/{role_id}")
async def update_global_role(
    role_id: str,
    body: GlobalRoleUpdateRequest,
    admin: dict[str, str] = Depends(_require_platform_admin),
    db: AsyncSession = Depends(get_db),
):
    """
    Updates a platform-wide Global Role ONLY.
    STRICT NON-INTERFERENCE: Refuses (404) if `role_id` belongs to a company's custom role.
    """
    r = (
        await db.execute(
            select(AdminRole).where(
                AdminRole.id == role_id,
                AdminRole.tenant_id == GLOBAL_ROLE_TENANT_ID,
            )
        )
    ).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="Qlobal rol tapılmadı.")
    if r.code in LOCKED_GLOBAL_CODES:
        raise HTTPException(status_code=403, detail="Super Admin və Sahibkar qlobal şablonları kilidlidir.")

    updates = body.model_dump(exclude_none=True)
    diffs: dict[str, dict[str, Any]] = {}
    if "permissions_json" in updates:
        clean_perms = sanitize_permission_keys(updates["permissions_json"])
        if "email.inbox.use" not in clean_perms:
            clean_perms = ["email.inbox.use", *clean_perms]
        updates["permissions_json"] = clean_perms
        updates["allowed_services"] = _derive_global_services(clean_perms, r.code)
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
        if isinstance(v, str):
            v = v.strip()
        old_val = getattr(r, k, None)
        if old_val != v:
            diffs[k] = {"old": old_val, "new": v}
            setattr(r, k, v)

    if diffs:
        db.add(
            AdminAuditLog(
                tenant_id=GLOBAL_ROLE_TENANT_ID,
                source_service="00-admin",
                actor_name=admin["actor"],
                actor_email=admin["actor"] if "@" in admin["actor"] else "",
                actor_role=admin["role"],
                action="GLOBAL_ROLE_UPDATED",
                entity_type="Qlobal Rol (RBAC)",
                entity_ref=r.code,
                summary=f"admin.uyol.app qlobal rolu yenilədi: {r.name} ({r.code})",
                http_method="PATCH",
                path=f"/api/v1/admin/global-roles/{role_id}",
                field_diffs=diffs,
            )
        )
    await db.commit()
    await db.refresh(r)
    usage_map = await _get_global_usage_counts(db)
    return _enrich_global_role(r, usage_map)


@router.delete("/{role_id}")
async def delete_global_role(
    role_id: str,
    force: bool = Query(default=False, description="True olduqda bu roldakı istifadəçilər default dispatcher roluna keçirilir"),
    admin: dict[str, str] = Depends(_require_platform_admin),
    db: AsyncSession = Depends(get_db),
):
    """
    Deletes a Global Role ONLY (NEVER touches company-specific custom roles).
    Core system roles (`super_admin`, `owner`, `company_admin`, `dispatcher`) cannot be deleted.
    """
    r = (
        await db.execute(
            select(AdminRole).where(
                AdminRole.id == role_id,
                AdminRole.tenant_id == GLOBAL_ROLE_TENANT_ID,
            )
        )
    ).scalar_one_or_none()
    if not r:
        raise HTTPException(status_code=404, detail="Qlobal rol tapılmadı.")
    if r.code in NON_DELETABLE_GLOBAL_CODES:
        raise HTTPException(
            status_code=400,
            detail=f"«{r.code}» əsas platforma roludur və silinə bilməz (lakin icazələri redaktə edilə bilər).",
        )

    # Only count / reassign users whose company has NOT defined its own private role with the same code
    company_override_tenants = {
        row[0]
        for row in (
            await db.execute(
                select(AdminRole.tenant_id).where(
                    AdminRole.code == r.code,
                    AdminRole.tenant_id != GLOBAL_ROLE_TENANT_ID,
                )
            )
        ).all()
    }
    all_code_users = (
        await db.execute(
            select(AdminUserAccount).where(
                AdminUserAccount.role_code == r.code,
                AdminUserAccount.status != "deleted",
            )
        )
    ).scalars().all()
    assigned_users = [u for u in all_code_users if u.tenant_id not in company_override_tenants]
    if assigned_users and not force:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "GLOBAL_ROLE_IN_USE",
                "assigned_users_count": len(assigned_users),
                "message": f"Bu qlobal rol hazırda {len(assigned_users)} istifadəçiyə təyin olunub. Silmək üçün ?force=true göndərin (istifadəçilər default «dispatcher» roluna keçiriləcək).",
            },
        )

    reassigned = 0
    for u in assigned_users:
        u.role_code = "dispatcher"
        reassigned += 1

    role_code = r.code
    role_name = r.name
    await db.delete(r)
    db.add(
        AdminAuditLog(
            tenant_id=GLOBAL_ROLE_TENANT_ID,
            source_service="00-admin",
            actor_name=admin["actor"],
            actor_email=admin["actor"] if "@" in admin["actor"] else "",
            actor_role=admin["role"],
            action="GLOBAL_ROLE_DELETED",
            entity_type="Qlobal Rol (RBAC)",
            entity_ref=role_code,
            summary=f"admin.uyol.app qlobal rolu sildi: {role_name} ({role_code}, köçürülən istifadəçi: {reassigned})",
            http_method="DELETE",
            path=f"/api/v1/admin/global-roles/{role_id}",
            details={"reassigned_users": reassigned},
        )
    )
    await db.commit()
    return {"deleted": True, "id": role_id, "code": role_code, "reassigned_users": reassigned}
