from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_router import get_current_auth
from app.central_account_client import central_account_client
from app.config import config
from app.database import get_db
from app.landing_router import PLATFORM_ADMIN_ROLES
from app.models import AdminAuditLog, PlatformReleaseAnnouncement

router = APIRouter(prefix="/api/v1/admin/releases", tags=["Platform: Releases & Announcements"])


class ReleaseCreateBody(BaseModel):
    version: str = Field(default="", max_length=32)
    title: str = Field(..., min_length=3, max_length=200)
    summary: str = Field(default="", max_length=2000)
    category: str = Field(default="feature", pattern="^(feature|improvement|fix|announcement)$")
    highlights: list[str] = Field(default_factory=list)
    is_pinned: bool = False


def _serialize_release(r: PlatformReleaseAnnouncement) -> dict[str, Any]:
    return {
        "id": r.id,
        "version": r.version,
        "title": r.title,
        "summary": r.summary,
        "category": r.category,
        "highlights": r.highlights if isinstance(r.highlights, list) else [],
        "is_pinned": bool(r.is_pinned),
        "published_by": r.published_by,
        "published_at": r.published_at.isoformat() if r.published_at else "",
        "source": "live",
    }


async def _require_platform_publisher(
    request: Request,
    x_internal_sync_secret: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Allows SUPER_ADMIN / ERP_ADMIN (either local ERP session, accounts.uyol.app JWT, or admin.uyol.app internal secret)."""
    if (x_internal_sync_secret or "").strip() == config.internal_sync_secret:
        return {"actor_name": "UYOL Platforma Admini", "actor_role": "SUPER_ADMIN", "actor_email": "admin@uyol.app"}

    # Try local ERP session first
    try:
        user, _role, _sess = await get_current_auth(authorization=request.headers.get("authorization"), db=db)
        rc = (user.role_code or "").lower()
        if rc in ("super_admin", "erp_admin"):
            return {
                "actor_name": user.full_name or user.email,
                "actor_role": user.role_code,
                "actor_email": user.email or "",
            }
    except HTTPException:
        pass

    # Fallback: central accounts.uyol.app JWT (admin.uyol.app)
    auth_hdr = (request.headers.get("authorization") or "").strip()
    if config.central_account_enabled and auth_hdr.lower().startswith("bearer "):
        raw = auth_hdr[7:].strip()
        if raw.count(".") == 2:
            vr = await central_account_client.verify_token(raw)
            if vr.get("ok"):
                data = vr.get("data") or {}
                acc = data.get("account") or data
                raw_roles = acc.get("roles") or data.get("roles") or []
                role_set = set()
                for rr in raw_roles:
                    if isinstance(rr, dict):
                        rn = str(rr.get("role") or rr.get("roleName") or "").strip().upper()
                        if rn:
                            role_set.add(rn)
                    elif isinstance(rr, str) and rr.strip():
                        role_set.add(rr.strip().upper())
                if role_set & PLATFORM_ADMIN_ROLES:
                    fname = f"{acc.get('firstName', '')} {acc.get('lastName', '')}".strip() or acc.get("email") or "Platform Admin"
                    return {
                        "actor_name": str(fname)[:140],
                        "actor_role": "SUPER_ADMIN",
                        "actor_email": str(acc.get("email") or ""),
                    }

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Yalnız SUPER_ADMIN və ya ERP_ADMIN platforma yeniliyi/elanı yayımlaya bilər.",
    )


@router.get("")
async def list_releases(
    limit: int = 20,
    db: AsyncSession = Depends(get_db),
):
    """Readable by every authenticated ERP user across all tenants."""
    rows = (
        await db.execute(
            select(PlatformReleaseAnnouncement)
            .order_by(desc(PlatformReleaseAnnouncement.is_pinned), desc(PlatformReleaseAnnouncement.published_at))
            .limit(min(max(limit, 1), 100))
        )
    ).scalars().all()
    return {
        "releases": [_serialize_release(r) for r in rows],
    }


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_release(
    body: ReleaseCreateBody,
    actor: dict[str, str] = Depends(_require_platform_publisher),
    db: AsyncSession = Depends(get_db),
):
    cleaned_highlights = [str(h).strip() for h in body.highlights if str(h).strip()][:12]
    row = PlatformReleaseAnnouncement(
        version=(body.version or "").strip() or "Elan",
        title=body.title.strip(),
        summary=body.summary.strip(),
        category=body.category,
        highlights=cleaned_highlights,
        is_pinned=body.is_pinned,
        published_by=actor["actor_name"],
        published_at=datetime.now(timezone.utc),
    )
    db.add(row)
    db.add(
        AdminAuditLog(
            tenant_id=config.default_tenant_id,
            source_service="00-admin",
            actor_name=actor["actor_name"],
            actor_email=actor["actor_email"],
            actor_role=actor["actor_role"],
            action="RELEASE_PUBLISHED",
            entity_type="Platforma Yeniliyi",
            entity_ref=row.version,
            summary=f"Yeni platforma yeniliyi/elanı yayımlandı: {row.title}",
            http_method="POST",
            path="/api/v1/admin/releases",
            details={"version": row.version, "category": row.category, "is_pinned": row.is_pinned},
        )
    )
    await db.commit()
    await db.refresh(row)
    return _serialize_release(row)


@router.delete("/{release_id}")
async def delete_release(
    release_id: str,
    actor: dict[str, str] = Depends(_require_platform_publisher),
    db: AsyncSession = Depends(get_db),
):
    row = (
        await db.execute(select(PlatformReleaseAnnouncement).where(PlatformReleaseAnnouncement.id == release_id))
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="Yenilik/elan tapılmadı.")
    title = row.title
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="00-admin",
        entity_type="release_note",
        entity_label="Platforma Yeniliyi",
        entity_id=row.id,
        title=f"{row.version} — {row.title}",
        subtitle=(row.summary or "")[:180],
        obj=row,
        actor_name=actor["actor_name"],
        actor_email=actor["actor_email"],
        actor_role=actor["actor_role"],
    )
    await db.delete(row)
    db.add(
        AdminAuditLog(
            tenant_id=config.default_tenant_id,
            source_service="00-admin",
            actor_name=actor["actor_name"],
            actor_email=actor["actor_email"],
            actor_role=actor["actor_role"],
            action="RELEASE_DELETED",
            entity_type="Platforma Yeniliyi",
            entity_ref=release_id,
            summary=f"Platforma yeniliyi silindi: {title}",
            http_method="DELETE",
            path=f"/api/v1/admin/releases/{release_id}",
        )
    )
    await db.commit()
    return {"ok": True, "deleted_id": release_id}
