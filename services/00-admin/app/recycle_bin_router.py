"""
UYOL ERP — Central 7-Day Recycle Bin Router & Auto-Purge Worker (`00-admin`).

Features:
  - Captures deleted records from ALL active ERP microservices (00-admin, 02-tasks, 03-finance,
    04-hr, 05-crm, 06-legal, 07-analytics, 08-email, 10-webpage, 12-documents, 13-telegram,
    14-tracking, 15-studio, 16-update).
  - Holds every deleted item for 7 days (default; Owner-configurable 7 / 14 / 30 days).
  - Multi-company (`company_id`) isolated & RBAC-protected (`admin.recycle_bin.view`,
    `admin.recycle_bin.restore`, `admin.recycle_bin.purge`).
  - 1-click Restore (single & bulk) dispatching back to the owning microservice.
  - Background hourly Auto-Purge Worker that permanently removes expired records (and triggers
    physical disk file cleanup on `12-documents` and account purge on `00-admin`).
"""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_router import get_current_auth, user_has_action_permission
from app.auth_security import hash_token
from app.config import config
from app.database import AsyncSessionLocal, get_db
from app.models import (
    AdminAuditLog,
    AdminAuthSession,
    AdminCompanyConfig,
    AdminCurrency,
    AdminLegalEntity,
    AdminNotification,
    AdminRole,
    AdminUserAccount,
    AdminUserCompanyMembership,
    ErpRecycleBinItem,
    LandingLead,
    PlatformReleaseAnnouncement,
)
from uyol_sdk.company_context import get_requested_company_id
from uyol_sdk.recycle_bin import (
    SERVICE_LABELS,
    deserialize_sa_row,
    register_local_recycle_bin_capture,
)

router = APIRouter(prefix="/api/v1/admin/recycle-bin", tags=["Admin: Səbət (7 Günlük Zibil Qutusu)"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _service_base_url(service_code: str) -> str:
    mapping = {
        "02-tasks": config.tasks_service_url,
        "03-finance": config.finance_service_url,
        "04-hr": config.hr_service_url,
        "05-crm": config.crm_service_url,
        "06-legal": config.legal_service_url,
        "07-analytics": config.analytics_service_url,
        "08-email": config.email_service_url,
        "10-webpage": config.webpage_service_url,
        "12-documents": config.documents_service_url,
        "13-telegram": config.telegram_service_url,
        "14-tracking": config.tracking_service_url,
        "15-studio": config.studio_service_url,
        "16-update": config.update_service_url,
    }
    return (mapping.get(service_code) or "").rstrip("/")


def _is_owner_or_super(user: AdminUserAccount) -> bool:
    return user.role_code in ("super_admin", "owner") or user.account_tier == "business"


def _serialize_item(item: ErpRecycleBinItem, include_payload: bool = False) -> dict[str, Any]:
    now = _utcnow()
    exp = item.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    remaining_sec = max(0, int((exp - now).total_seconds()))
    out = {
        "id": item.id,
        "tenant_id": item.tenant_id,
        "company_id": item.company_id or "",
        "service_code": item.service_code,
        "service_label": item.service_label or SERVICE_LABELS.get(item.service_code, item.service_code),
        "entity_type": item.entity_type,
        "entity_label": item.entity_label or item.entity_type,
        "entity_id": item.entity_id,
        "title": item.title,
        "subtitle": item.subtitle or "",
        "summary": item.summary_json or {},
        "restore_mode": item.restore_mode or "snapshot",
        "deleted_by_user_id": item.deleted_by_user_id or "",
        "deleted_by_name": item.deleted_by_name or "Sistem",
        "deleted_by_email": item.deleted_by_email or "",
        "deleted_by_role": item.deleted_by_role or "",
        "retention_days": item.retention_days or 7,
        "deleted_at": item.deleted_at.isoformat() if item.deleted_at else "",
        "expires_at": exp.isoformat(),
        "remaining_seconds": remaining_sec,
        "expiring_soon": item.status == "in_trash" and remaining_sec <= 86400,
        "status": item.status,
        "restored_at": item.restored_at.isoformat() if item.restored_at else None,
        "restored_by_name": item.restored_by_name or "",
        "purged_at": item.purged_at.isoformat() if item.purged_at else None,
        "purged_by_name": item.purged_by_name or "",
    }
    if include_payload:
        out["payload"] = item.payload_json or {}
    return out


async def _get_tenant_retention_days(db: AsyncSession, tenant_id: str) -> int:
    cfg = (
        await db.execute(select(AdminCompanyConfig).where(AdminCompanyConfig.tenant_id == tenant_id))
    ).scalar_one_or_none()
    if cfg and cfg.recycle_bin_retention_days and cfg.recycle_bin_retention_days > 0:
        return int(cfg.recycle_bin_retention_days)
    return 7


async def _resolve_actor_from_auth(db: AsyncSession, authorization: str) -> dict[str, str]:
    auth_hdr = (authorization or "").strip()
    if not auth_hdr.lower().startswith("bearer "):
        return {}
    raw_token = auth_hdr[7:].strip()
    if not raw_token:
        return {}
    digest = hash_token(raw_token)
    sess = (
        await db.execute(
            select(AdminAuthSession).where(
                AdminAuthSession.token_hash == digest,
                AdminAuthSession.is_revoked.is_(False),
            )
        )
    ).scalar_one_or_none()
    if not sess:
        return {}
    u = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == sess.user_id))).scalar_one_or_none()
    if not u:
        return {}
    return {
        "tenant_id": u.tenant_id or config.default_tenant_id,
        "actor_user_id": u.id,
        "actor_name": u.full_name or u.email,
        "actor_email": u.email or "",
        "actor_role": u.role_code or "user",
    }


async def _get_user_allowed_companies(db: AsyncSession, user: AdminUserAccount) -> Optional[set[str]]:
    """Returns None if unrestricted (Owner/SuperAdmin/Holding), else set of allowed company_ids."""
    if _is_owner_or_super(user):
        return None
    mbs = (
        await db.execute(
            select(AdminUserCompanyMembership).where(
                AdminUserCompanyMembership.user_id == user.id,
                AdminUserCompanyMembership.is_active.is_(True),
            )
        )
    ).scalars().all()
    if mbs:
        return {m.company_id for m in mbs}
    if user.allowed_company_ids:
        return set(user.allowed_company_ids)
    return None


async def capture_recycle_bin_item_in_db(db: AsyncSession, data: dict[str, Any]) -> dict[str, Any]:
    """Core capture routine shared by HTTP internal endpoint and local 00-admin callback."""
    actor_info: dict[str, str] = {}
    if not data.get("actor_name") and data.get("authorization"):
        actor_info = await _resolve_actor_from_auth(db, str(data.get("authorization") or ""))

    tenant_id = (
        (data.get("tenant_id") or "").strip()
        or actor_info.get("tenant_id")
        or config.default_tenant_id
    )[:64]

    req_days = data.get("retention_days")
    retention_days = int(req_days) if req_days and int(req_days) > 0 else await _get_tenant_retention_days(db, tenant_id)
    now = _utcnow()
    expires_at = now + timedelta(days=retention_days)

    service_code = str(data.get("service_code") or "00-admin")[:48]
    entity_type = str(data.get("entity_type") or "record")[:64]
    entity_id = str(data.get("entity_id") or "")[:120]

    # Deduplicate if an identical in_trash item already exists for this native resource
    existing = (
        await db.execute(
            select(ErpRecycleBinItem).where(
                ErpRecycleBinItem.tenant_id == tenant_id,
                ErpRecycleBinItem.service_code == service_code,
                ErpRecycleBinItem.entity_type == entity_type,
                ErpRecycleBinItem.entity_id == entity_id,
                ErpRecycleBinItem.status == "in_trash",
            )
        )
    ).scalar_one_or_none()

    if existing is not None:
        existing.title = str(data.get("title") or existing.title)[:240]
        existing.subtitle = str(data.get("subtitle") or existing.subtitle)[:300]
        existing.summary_json = data.get("summary") or existing.summary_json or {}
        if data.get("payload"):
            existing.payload_json = data.get("payload")
        existing.deleted_at = now
        existing.expires_at = expires_at
        existing.retention_days = retention_days
        await db.commit()
        return {
            "id": existing.id,
            "expires_at": expires_at.isoformat(),
            "retention_days": retention_days,
        }

    item = ErpRecycleBinItem(
        tenant_id=tenant_id,
        company_id=str(data.get("company_id") or "")[:64],
        service_code=service_code,
        service_label=str(data.get("service_label") or SERVICE_LABELS.get(service_code, service_code))[:120],
        entity_type=entity_type,
        entity_label=str(data.get("entity_label") or entity_type)[:120],
        entity_id=entity_id,
        title=str(data.get("title") or f"{entity_type} #{entity_id}")[:240],
        subtitle=str(data.get("subtitle") or "")[:300],
        summary_json=data.get("summary") or {},
        payload_json=data.get("payload") or {},
        restore_mode=str(data.get("restore_mode") or "snapshot")[:24],
        deleted_by_user_id=str(data.get("actor_user_id") or actor_info.get("actor_user_id") or "")[:64],
        deleted_by_name=str(data.get("actor_name") or actor_info.get("actor_name") or "İstifadəçi")[:140],
        deleted_by_email=str(data.get("actor_email") or actor_info.get("actor_email") or "")[:180],
        deleted_by_role=str(data.get("actor_role") or actor_info.get("actor_role") or "")[:48],
        retention_days=retention_days,
        deleted_at=now,
        expires_at=expires_at,
        status="in_trash",
    )
    db.add(item)
    await db.commit()
    return {
        "id": item.id,
        "expires_at": expires_at.isoformat(),
        "retention_days": retention_days,
    }


async def _local_capture_hook(data: dict[str, Any]) -> dict[str, Any]:
    async with AsyncSessionLocal() as db:
        return await capture_recycle_bin_item_in_db(db, data)


# Register in-process capture hook for 00-admin
register_local_recycle_bin_capture(_local_capture_hook)


# ============================================================================
# 1. INTERNAL CAPTURE ENDPOINT (called by all other microservices on DELETE)
# ============================================================================
class RecycleBinCaptureBody(BaseModel):
    tenant_id: str = ""
    company_id: str = ""
    service_code: str
    service_label: str = ""
    entity_type: str
    entity_label: str = ""
    entity_id: str
    title: str
    subtitle: str = ""
    summary: dict[str, Any] = Field(default_factory=dict)
    payload: dict[str, Any] = Field(default_factory=dict)
    restore_mode: str = "snapshot"
    actor_user_id: str = ""
    actor_name: str = ""
    actor_email: str = ""
    actor_role: str = ""
    authorization: str = ""
    retention_days: Optional[int] = None


@router.post("/internal/capture", include_in_schema=False)
async def internal_capture_item(
    body: RecycleBinCaptureBody,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    if not x_internal_sync_secret or x_internal_sync_secret.strip() != config.internal_sync_secret:
        raise HTTPException(status_code=403, detail="Daxili sinxronizasiya icazəsi yoxdur.")
    payload = body.model_dump()
    if not payload.get("authorization") and authorization:
        payload["authorization"] = authorization
    return await capture_recycle_bin_item_in_db(db, payload)


# ============================================================================
# 2. LOCAL 00-ADMIN RESTORE & PURGE HANDLERS
# ============================================================================
_LOCAL_ADMIN_MODELS: dict[str, Any] = {
    "role": AdminRole,
    "company": AdminLegalEntity,
    "currency": AdminCurrency,
    "notification": AdminNotification,
    "landing_lead": LandingLead,
    "release_note": PlatformReleaseAnnouncement,
}


async def _restore_local_admin_item(db: AsyncSession, item: ErpRecycleBinItem) -> dict[str, Any]:
    if item.entity_type == "account":
        acc = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == item.entity_id))).scalar_one_or_none()
        if not acc:
            raise HTTPException(status_code=404, detail="Bərpa ediləcək istifadəçi hesabı artıq bazada yoxdur.")
        acc.status = "active"
        await db.flush()
        return {"restored": True, "entity_id": item.entity_id}

    model_cls = _LOCAL_ADMIN_MODELS.get(item.entity_type)
    if model_cls is None:
        raise HTTPException(status_code=400, detail=f"Admin bərpa növü tapılmadı: {item.entity_type}")

    row_data = (item.payload_json or {}).get("row")
    if not isinstance(row_data, dict):
        raise HTTPException(status_code=400, detail="Bərpa məlumatı (snapshot) mövcud deyil.")

    kwargs = deserialize_sa_row(model_cls, row_data)
    existing = await db.get(model_cls, item.entity_id)
    if existing is not None:
        return {"restored": True, "already_exists": True, "entity_id": item.entity_id}
    try:
        db.add(model_cls(**kwargs))
        await db.flush()
        return {"restored": True, "entity_id": item.entity_id}
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=409,
            detail=f"Eyni unikal kodlu/adlı qeyd artıq mövcuddur: {str(exc.orig)[:140]}",
        )


async def _purge_local_admin_item(db: AsyncSession, item: ErpRecycleBinItem) -> None:
    if item.entity_type == "account":
        acc = (await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == item.entity_id))).scalar_one_or_none()
        if acc and acc.status == "deleted":
            await db.delete(acc)
            await db.flush()


async def _dispatch_restore_to_service(db: AsyncSession, item: ErpRecycleBinItem) -> dict[str, Any]:
    if item.service_code == "00-admin":
        return await _restore_local_admin_item(db, item)

    base_url = _service_base_url(item.service_code)
    if not base_url:
        raise HTTPException(status_code=400, detail=f"Servis ünvanı konfiqurasiya olunmayıb: {item.service_code}")

    req_body = {
        "entity_type": item.entity_type,
        "entity_id": item.entity_id,
        "tenant_id": item.tenant_id,
        "company_id": item.company_id or "",
        "payload": item.payload_json or {},
    }
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.post(
                f"{base_url}/api/v1/internal/recycle-bin/restore",
                json=req_body,
                headers={"x-internal-sync-secret": config.internal_sync_secret},
            )
            if resp.status_code >= 400:
                detail = resp.text[:250]
                try:
                    detail = resp.json().get("detail") or detail
                except Exception:
                    pass
                raise HTTPException(status_code=resp.status_code, detail=detail)
            return resp.json()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"{item.service_label or item.service_code} servisi ilə əlaqə alınmadı: {str(exc)[:180]}",
        )


async def _dispatch_purge_to_service(db: AsyncSession, item: ErpRecycleBinItem) -> None:
    if item.service_code == "00-admin":
        await _purge_local_admin_item(db, item)
        return
    if item.restore_mode not in ("native", "snapshot_with_file"):
        return
    base_url = _service_base_url(item.service_code)
    if not base_url:
        return
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            await client.post(
                f"{base_url}/api/v1/internal/recycle-bin/purge",
                json={
                    "entity_type": item.entity_type,
                    "entity_id": item.entity_id,
                    "tenant_id": item.tenant_id,
                    "company_id": item.company_id or "",
                    "payload": item.payload_json or {},
                },
                headers={"x-internal-sync-secret": config.internal_sync_secret},
            )
    except Exception as exc:
        print(f"[recycle_bin] Native purge call failed ({item.service_code}/{item.entity_id}): {exc}")


# ============================================================================
# 3. USER-FACING RECYCLE BIN ENDPOINTS
# ============================================================================
@router.get("")
async def list_recycle_bin_items(
    request: Request,
    status_filter: str = Query(default="in_trash", alias="status"),
    service_code: str = Query(default=""),
    q: str = Query(default=""),
    all_companies: bool = Query(default=False),
    limit: int = Query(default=200, ge=1, le=500),
    authorization: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    user, role, _sess = await get_current_auth(authorization=authorization, db=db)
    if not _is_owner_or_super(user) and not user_has_action_permission(user, role, "admin.recycle_bin.view"):
        raise HTTPException(status_code=403, detail="Səbət (Zibil Qutusu) bölməsinə baxmaq icazəniz yoxdur.")

    allowed_companies = await _get_user_allowed_companies(db, user)
    req_company = get_requested_company_id(request)

    stmt = select(ErpRecycleBinItem).where(ErpRecycleBinItem.tenant_id == user.tenant_id)
    if status_filter and status_filter != "all":
        stmt = stmt.where(ErpRecycleBinItem.status == status_filter)
    if service_code:
        stmt = stmt.where(ErpRecycleBinItem.service_code == service_code)
    if q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                ErpRecycleBinItem.title.ilike(like),
                ErpRecycleBinItem.subtitle.ilike(like),
                ErpRecycleBinItem.entity_label.ilike(like),
                ErpRecycleBinItem.deleted_by_name.ilike(like),
            )
        )

    if allowed_companies is not None:
        # Restricted user only sees their allowed companies + tenant-wide ("") records
        stmt = stmt.where(
            or_(
                ErpRecycleBinItem.company_id == "",
                ErpRecycleBinItem.company_id.in_(list(allowed_companies)),
            )
        )

    if req_company and not all_companies:
        if allowed_companies is None or req_company in allowed_companies:
            stmt = stmt.where(
                or_(
                    ErpRecycleBinItem.company_id == "",
                    ErpRecycleBinItem.company_id == req_company,
                )
            )

    rows = (
        await db.execute(stmt.order_by(desc(ErpRecycleBinItem.deleted_at)).limit(limit))
    ).scalars().all()

    # KPI stats for tenant
    now = _utcnow()
    soon_cutoff = now + timedelta(hours=24)
    month_cutoff = now - timedelta(days=30)

    in_trash_count = (
        await db.execute(
            select(func.count(ErpRecycleBinItem.id)).where(
                ErpRecycleBinItem.tenant_id == user.tenant_id,
                ErpRecycleBinItem.status == "in_trash",
            )
        )
    ).scalar() or 0

    expiring_soon_count = (
        await db.execute(
            select(func.count(ErpRecycleBinItem.id)).where(
                ErpRecycleBinItem.tenant_id == user.tenant_id,
                ErpRecycleBinItem.status == "in_trash",
                ErpRecycleBinItem.expires_at <= soon_cutoff,
            )
        )
    ).scalar() or 0

    restored_30d_count = (
        await db.execute(
            select(func.count(ErpRecycleBinItem.id)).where(
                ErpRecycleBinItem.tenant_id == user.tenant_id,
                ErpRecycleBinItem.status == "restored",
                ErpRecycleBinItem.restored_at >= month_cutoff,
            )
        )
    ).scalar() or 0

    retention_days = await _get_tenant_retention_days(db, user.tenant_id)

    return {
        "items": [_serialize_item(r, include_payload=False) for r in rows],
        "stats": {
            "in_trash_count": int(in_trash_count),
            "expiring_soon_count": int(expiring_soon_count),
            "restored_30d_count": int(restored_30d_count),
            "retention_days": retention_days,
        },
        "services": [{"code": k, "label": v} for k, v in SERVICE_LABELS.items()],
    }


@router.get("/{item_id}")
async def get_recycle_bin_item_detail(
    item_id: str,
    authorization: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    user, role, _sess = await get_current_auth(authorization=authorization, db=db)
    if not _is_owner_or_super(user) and not user_has_action_permission(user, role, "admin.recycle_bin.view"):
        raise HTTPException(status_code=403, detail="Səbət məlumatlarına baxmaq icazəniz yoxdur.")

    item = (
        await db.execute(
            select(ErpRecycleBinItem).where(
                ErpRecycleBinItem.id == item_id,
                ErpRecycleBinItem.tenant_id == user.tenant_id,
            )
        )
    ).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Səbət qeydi tapılmadı.")
    return {"item": _serialize_item(item, include_payload=True)}


@router.post("/{item_id}/restore")
async def restore_recycle_bin_item(
    item_id: str,
    authorization: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    user, role, _sess = await get_current_auth(authorization=authorization, db=db)
    if not _is_owner_or_super(user) and not user_has_action_permission(user, role, "admin.recycle_bin.restore"):
        raise HTTPException(status_code=403, detail="Silinmiş məlumatları bərpa etmək icazəniz yoxdur.")

    item = (
        await db.execute(
            select(ErpRecycleBinItem).where(
                ErpRecycleBinItem.id == item_id,
                ErpRecycleBinItem.tenant_id == user.tenant_id,
            )
        )
    ).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Səbət qeydi tapılmadı.")
    if item.status != "in_trash":
        raise HTTPException(status_code=400, detail="Bu qeyd artıq bərpa edilib və ya birdəfəlik silinib.")

    allowed_companies = await _get_user_allowed_companies(db, user)
    if allowed_companies is not None and item.company_id and item.company_id not in allowed_companies:
        raise HTTPException(status_code=403, detail="Bu şirkətin məlumatını bərpa etmək icazəniz yoxdur.")

    result = await _dispatch_restore_to_service(db, item)

    item.status = "restored"
    item.restored_at = _utcnow()
    item.restored_by_name = user.full_name or user.email
    db.add(
        AdminAuditLog(
            tenant_id=user.tenant_id,
            source_service="00-admin",
            actor_name=user.full_name or user.email,
            actor_email=user.email,
            actor_role=user.role_code,
            action="RECYCLE_BIN_RESTORED",
            entity_type=f"Səbət ({item.entity_label})",
            entity_ref=item.entity_id,
            summary=f"Səbətdən geri qaytarıldı: {item.title} [{item.service_label}]",
            http_method="POST",
            path=f"/api/v1/admin/recycle-bin/{item.id}/restore",
            details={
                "recycle_bin_id": item.id,
                "service_code": item.service_code,
                "entity_type": item.entity_type,
                "company_id": item.company_id,
            },
        )
    )
    await db.commit()
    return {
        "restored": True,
        "item": _serialize_item(item),
        "service_result": result,
    }


class BulkRestoreRequest(BaseModel):
    item_ids: list[str] = Field(default_factory=list)


@router.post("/restore-bulk")
async def restore_bulk_recycle_bin_items(
    body: BulkRestoreRequest,
    authorization: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    user, role, _sess = await get_current_auth(authorization=authorization, db=db)
    if not _is_owner_or_super(user) and not user_has_action_permission(user, role, "admin.recycle_bin.restore"):
        raise HTTPException(status_code=403, detail="Silinmiş məlumatları bərpa etmək icazəniz yoxdur.")

    restored_ids: list[str] = []
    errors: list[dict[str, str]] = []
    for iid in body.item_ids[:50]:
        item = (
            await db.execute(
                select(ErpRecycleBinItem).where(
                    ErpRecycleBinItem.id == iid,
                    ErpRecycleBinItem.tenant_id == user.tenant_id,
                    ErpRecycleBinItem.status == "in_trash",
                )
            )
        ).scalar_one_or_none()
        if not item:
            continue
        try:
            await _dispatch_restore_to_service(db, item)
            item.status = "restored"
            item.restored_at = _utcnow()
            item.restored_by_name = user.full_name or user.email
            restored_ids.append(item.id)
        except HTTPException as exc:
            errors.append({"id": iid, "title": item.title, "error": str(exc.detail)})
        except Exception as exc:
            errors.append({"id": iid, "title": item.title, "error": str(exc)[:160]})

    if restored_ids:
        db.add(
            AdminAuditLog(
                tenant_id=user.tenant_id,
                source_service="00-admin",
                actor_name=user.full_name or user.email,
                actor_email=user.email,
                actor_role=user.role_code,
                action="RECYCLE_BIN_BULK_RESTORED",
                entity_type="Səbət (Toplu Bərpa)",
                entity_ref=f"{len(restored_ids)} qeyd",
                summary=f"Səbətdən {len(restored_ids)} qeyd toplu geri qaytarıldı.",
                http_method="POST",
                path="/api/v1/admin/recycle-bin/restore-bulk",
                details={"restored_ids": restored_ids, "error_count": len(errors)},
            )
        )
    await db.commit()
    return {"restored_count": len(restored_ids), "restored_ids": restored_ids, "errors": errors}


@router.delete("/{item_id}/purge")
async def force_purge_recycle_bin_item(
    item_id: str,
    authorization: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    user, role, _sess = await get_current_auth(authorization=authorization, db=db)
    if not _is_owner_or_super(user) and not user_has_action_permission(user, role, "admin.recycle_bin.purge"):
        raise HTTPException(
            status_code=403,
            detail="7 gün bitmədən birdəfəlik silmək üçün yalnız Sahibkar və ya «admin.recycle_bin.purge» icazəsi tələb olunur.",
        )

    item = (
        await db.execute(
            select(ErpRecycleBinItem).where(
                ErpRecycleBinItem.id == item_id,
                ErpRecycleBinItem.tenant_id == user.tenant_id,
            )
        )
    ).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail="Səbət qeydi tapılmadı.")
    if item.status == "purged":
        return {"purged": True, "id": item_id}

    await _dispatch_purge_to_service(db, item)
    item.status = "purged"
    item.purged_at = _utcnow()
    item.purged_by_name = user.full_name or user.email
    item.payload_json = {}

    db.add(
        AdminAuditLog(
            tenant_id=user.tenant_id,
            source_service="00-admin",
            actor_name=user.full_name or user.email,
            actor_email=user.email,
            actor_role=user.role_code,
            action="RECYCLE_BIN_PURGED",
            entity_type=f"Səbət ({item.entity_label})",
            entity_ref=item.entity_id,
            summary=f"Vaxtından əvvəl birdəfəlik silindi: {item.title} [{item.service_label}]",
            http_method="DELETE",
            path=f"/api/v1/admin/recycle-bin/{item.id}/purge",
            details={"recycle_bin_id": item.id, "service_code": item.service_code},
        )
    )
    await db.commit()
    return {"purged": True, "id": item_id}


class RetentionSettingsPatch(BaseModel):
    retention_days: int = Field(ge=1, le=90)


@router.patch("/settings")
async def update_recycle_bin_settings(
    body: RetentionSettingsPatch,
    authorization: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    user, _role, _sess = await get_current_auth(authorization=authorization, db=db)
    if not _is_owner_or_super(user):
        raise HTTPException(status_code=403, detail="Saxlama müddətini yalnız Şirkət Sahibi dəyişə bilər.")

    cfg = (
        await db.execute(select(AdminCompanyConfig).where(AdminCompanyConfig.tenant_id == user.tenant_id))
    ).scalar_one_or_none()
    if cfg is None:
        cfg = AdminCompanyConfig(tenant_id=user.tenant_id, recycle_bin_retention_days=body.retention_days)
        db.add(cfg)
    else:
        cfg.recycle_bin_retention_days = body.retention_days

    db.add(
        AdminAuditLog(
            tenant_id=user.tenant_id,
            source_service="00-admin",
            actor_name=user.full_name or user.email,
            actor_email=user.email,
            actor_role=user.role_code,
            action="RECYCLE_BIN_SETTINGS_UPDATED",
            entity_type="Səbət Parametrləri",
            entity_ref=user.tenant_id,
            summary=f"Səbət saxlama müddəti yeniləndi: {body.retention_days} gün",
            http_method="PATCH",
            path="/api/v1/admin/recycle-bin/settings",
            details={"retention_days": body.retention_days},
        )
    )
    await db.commit()
    return {"retention_days": body.retention_days}


# ============================================================================
# 4. AUTOMATIC 7-DAY EXPIRY PURGE WORKER
# ============================================================================
async def run_recycle_bin_auto_purge() -> int:
    """Finds all expired `in_trash` items across all tenants and permanently purges them."""
    now = _utcnow()
    purged_count = 0
    async with AsyncSessionLocal() as db:
        expired = (
            await db.execute(
                select(ErpRecycleBinItem)
                .where(
                    ErpRecycleBinItem.status == "in_trash",
                    ErpRecycleBinItem.expires_at <= now,
                )
                .limit(200)
            )
        ).scalars().all()
        if not expired:
            return 0

        by_tenant: dict[str, list[str]] = {}
        for item in expired:
            try:
                await _dispatch_purge_to_service(db, item)
            except Exception as exc:
                print(f"[recycle_bin] Auto-purge dispatch warning for {item.id}: {exc}")
            item.status = "purged"
            item.purged_at = now
            item.purged_by_name = "Avtomatik 7 Günlük Təmizləyici"
            item.payload_json = {}
            by_tenant.setdefault(item.tenant_id, []).append(f"{item.entity_label}: {item.title}")
            purged_count += 1

        for tid, titles in by_tenant.items():
            db.add(
                AdminAuditLog(
                    tenant_id=tid,
                    source_service="00-admin",
                    actor_name="Sistem (Avtomatik Səbət Təmizləyici)",
                    actor_email="system@uyol.app",
                    actor_role="system",
                    action="RECYCLE_BIN_AUTO_PURGED",
                    entity_type="Səbət (Avtomatik Təmizləmə)",
                    entity_ref=f"{len(titles)} qeyd",
                    summary=f"Saxlama müddəti (7 gün) bitmiş {len(titles)} qeyd avtomatik birdəfəlik silindi.",
                    http_method="CRON",
                    path="/internal/recycle-bin/auto-purge",
                    details={"purged_count": len(titles), "sample": titles[:20]},
                )
            )
        await db.commit()
    return purged_count


async def recycle_bin_purge_loop() -> None:
    """Background task running once at startup (+45s) and every hour thereafter."""
    await asyncio.sleep(45)
    while True:
        try:
            count = await run_recycle_bin_auto_purge()
            if count > 0:
                print(f"[recycle_bin] Auto-purged {count} expired items.")
        except asyncio.CancelledError:
            break
        except Exception as exc:
            print(f"[recycle_bin] Auto-purge worker error: {exc}")
        await asyncio.sleep(3600)
