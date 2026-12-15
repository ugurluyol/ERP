from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_router import get_current_auth
from app.config import config
from app.database import get_db
from app.models import AdminNotification, AdminUserAccount

router = APIRouter(prefix="/api/v1/notifications", tags=["Bildirişlər & Təsdiqlər"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def serialize_notification(n: AdminNotification) -> dict[str, Any]:
    return {
        "id": n.id,
        "tenant_id": n.tenant_id,
        "recipient_user_id": n.recipient_user_id,
        "category": n.category,
        "severity": n.severity,
        "title": n.title,
        "message": n.message,
        "actor_name": n.actor_name,
        "actor_email": n.actor_email,
        "action_type": n.action_type,
        "action_entity_id": n.action_entity_id,
        "action_status": n.action_status,
        "action_url": n.action_url,
        "metadata": n.metadata_json or {},
        "is_read": n.is_read,
        "read_at": n.read_at.isoformat() if n.read_at else None,
        "created_at": n.created_at.isoformat() if n.created_at else None,
    }


async def create_notification(
    db: AsyncSession,
    *,
    tenant_id: str,
    recipient_user_id: str,
    title: str,
    message: str,
    category: str = "system",
    severity: str = "info",
    actor_name: str = "Sistem",
    actor_email: str = "",
    action_type: str = "",
    action_entity_id: str = "",
    action_status: str = "",
    action_url: str = "",
    metadata: dict[str, Any] | None = None,
) -> AdminNotification:
    notif = AdminNotification(
        tenant_id=tenant_id,
        recipient_user_id=recipient_user_id,
        category=category,
        severity=severity,
        title=title,
        message=message,
        actor_name=actor_name,
        actor_email=actor_email,
        action_type=action_type,
        action_entity_id=action_entity_id,
        action_status=action_status,
        action_url=action_url,
        metadata_json=metadata or {},
    )
    db.add(notif)
    return notif


async def seed_notifications(db: AsyncSession) -> None:
    has_any = (await db.execute(select(AdminNotification.id))).first()
    if has_any:
        return

    users = (await db.execute(select(AdminUserAccount))).scalars().all()
    by_email = {u.email: u for u in users}
    owner = by_email.get("elshan@uyol.az")
    super_adm = by_email.get("admin@uyol.az")
    kamran = by_email.get("kamran@uyol.az")

    if owner:
        db.add_all(
            [
                AdminNotification(
                    tenant_id=owner.tenant_id,
                    recipient_user_id=owner.id,
                    category="security",
                    severity="info",
                    title="Bildiriş Mərkəzi aktivləşdirildi",
                    message="Bütün təhlükəsizlik, əməkdaş şifrə yeniləmə təsdiqləri və əməliyyat xəbərdarlıqları artıq bu bölmədə canlı görünəcək.",
                    actor_name="U YOL Sistem",
                    actor_email="system@uyol.az",
                ),
                AdminNotification(
                    tenant_id=owner.tenant_id,
                    recipient_user_id=owner.id,
                    category="account",
                    severity="warning",
                    title="Aktivləşmə gözləyən əməkdaş: Nigar Sultanova",
                    message="Nigar Sultanova (nigar@uyol.az) üçün göndərilən şifrə təyin linki hələ tamamlanmayıb.",
                    actor_name="Hesab Sistemi",
                    actor_email="nigar@uyol.az",
                ),
            ]
        )
    if super_adm:
        db.add(
            AdminNotification(
                tenant_id=super_adm.tenant_id,
                recipient_user_id=super_adm.id,
                category="system",
                severity="success",
                title="8 Mikroservis sağlam işləyir",
                message="Admin, Lojistika, Tapşırıqlar, Maliyyə, HR, CRM, Hüquq və Statistika servisləri sinxron aktivdir.",
                actor_name="Platforma Monitorinq",
                actor_email="system@uyol.az",
            )
        )
    if kamran:
        db.add(
            AdminNotification(
                tenant_id=kamran.tenant_id,
                recipient_user_id=kamran.id,
                category="security",
                severity="info",
                title="Şifrə təhlükəsizliyi qaydası",
                message="Şifrənizi yeniləmək istədikdə tələbiniz Sahibkara bildiriş kimi gedəcək; təsdiq edildikdən sonra yeniləmə linki şəxsi e-poçtunuza göndəriləcək.",
                actor_name="Elşən Məmmədov",
                actor_email="elshan@uyol.az",
            )
        )
    await db.commit()


class BroadcastNotificationRequest(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    message: str = Field(..., min_length=2, max_length=2000)
    category: str = "system"
    severity: str = "info"
    recipient_user_id: Optional[str] = None  # None => all active employees in company


@router.get("")
async def list_notifications(
    unread_only: bool = Query(default=False),
    category: Optional[str] = Query(default=None),
    action_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
    auth=Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    user, _, _ = auth
    stmt = select(AdminNotification).where(AdminNotification.recipient_user_id == user.id)
    if unread_only:
        stmt = stmt.where(AdminNotification.is_read == False)  # noqa: E712
    if category:
        stmt = stmt.where(AdminNotification.category == category)
    if action_only:
        stmt = stmt.where(AdminNotification.action_status == "pending")

    rows = (await db.execute(stmt.order_by(desc(AdminNotification.created_at)).limit(limit))).scalars().all()

    unread_count = (
        await db.execute(
            select(func.count(AdminNotification.id)).where(
                AdminNotification.recipient_user_id == user.id,
                AdminNotification.is_read == False,  # noqa: E712
            )
        )
    ).scalar_one()

    pending_approvals_count = (
        await db.execute(
            select(func.count(AdminNotification.id)).where(
                AdminNotification.recipient_user_id == user.id,
                AdminNotification.action_status == "pending",
            )
        )
    ).scalar_one()

    return {
        "total": len(rows),
        "unread_count": int(unread_count or 0),
        "pending_approvals_count": int(pending_approvals_count or 0),
        "notifications": [serialize_notification(n) for n in rows],
    }


@router.get("/unread-count")
async def get_unread_count(auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    user, _, _ = auth
    unread_count = (
        await db.execute(
            select(func.count(AdminNotification.id)).where(
                AdminNotification.recipient_user_id == user.id,
                AdminNotification.is_read == False,  # noqa: E712
            )
        )
    ).scalar_one()
    pending_approvals_count = (
        await db.execute(
            select(func.count(AdminNotification.id)).where(
                AdminNotification.recipient_user_id == user.id,
                AdminNotification.action_status == "pending",
            )
        )
    ).scalar_one()
    return {
        "unread_count": int(unread_count or 0),
        "pending_approvals_count": int(pending_approvals_count or 0),
    }


@router.post("/{notification_id}/read")
async def mark_notification_read(
    notification_id: str, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)
):
    user, _, _ = auth
    notif = (
        await db.execute(
            select(AdminNotification).where(
                AdminNotification.id == notification_id,
                AdminNotification.recipient_user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if not notif:
        raise HTTPException(status_code=404, detail="Bildiriş tapılmadı.")
    notif.is_read = True
    notif.read_at = _utcnow()
    await db.commit()
    return {"notification": serialize_notification(notif)}


@router.post("/read-all")
async def mark_all_read(auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)):
    user, _, _ = auth
    rows = (
        await db.execute(
            select(AdminNotification).where(
                AdminNotification.recipient_user_id == user.id,
                AdminNotification.is_read == False,  # noqa: E712
            )
        )
    ).scalars().all()
    now = _utcnow()
    for n in rows:
        n.is_read = True
        n.read_at = now
    await db.commit()
    return {"marked_read": len(rows)}


@router.delete("/{notification_id}")
async def delete_notification(
    notification_id: str, auth=Depends(get_current_auth), db: AsyncSession = Depends(get_db)
):
    user, _, _ = auth
    notif = (
        await db.execute(
            select(AdminNotification).where(
                AdminNotification.id == notification_id,
                AdminNotification.recipient_user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if not notif:
        raise HTTPException(status_code=404, detail="Bildiriş tapılmadı.")
    if notif.action_status == "pending":
        raise HTTPException(
            status_code=400,
            detail="Təsdiq gözləyən bildirişi silməzdən əvvəl İcazə ver və ya Rədd et qərarını seçin.",
        )
    await db.delete(notif)
    await db.commit()
    return {"deleted": True}


@router.post("/broadcast")
async def broadcast_notification(
    body: BroadcastNotificationRequest,
    auth=Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
):
    actor, actor_role, _ = auth
    can_send = actor.role_code in ("super_admin", "owner") or (actor_role and actor_role.can_manage_employees)
    if not can_send:
        raise HTTPException(status_code=403, detail="Elan/bildiriş göndərmək üçün Sahibkar və ya Admin icazəsi tələb olunur.")

    if body.recipient_user_id:
        target = (
            await db.execute(select(AdminUserAccount).where(AdminUserAccount.id == body.recipient_user_id))
        ).scalar_one_or_none()
        if not target:
            raise HTTPException(status_code=404, detail="Hədəf istifadəçi tapılmadı.")
        if actor.role_code != "super_admin" and target.tenant_id != actor.tenant_id:
            raise HTTPException(status_code=403, detail="Başqa şirkətin əməkdaşına bildiriş göndərə bilməzsiniz.")
        recipients = [target]
    else:
        stmt = select(AdminUserAccount).where(AdminUserAccount.status != "suspended")
        if actor.role_code != "super_admin":
            stmt = stmt.where(
                AdminUserAccount.tenant_id == actor.tenant_id,
                AdminUserAccount.role_code != "super_admin",
            )
        recipients = (await db.execute(stmt)).scalars().all()

    sent = 0
    for r in recipients:
        await create_notification(
            db,
            tenant_id=r.tenant_id,
            recipient_user_id=r.id,
            title=body.title.strip(),
            message=body.message.strip(),
            category=body.category,
            severity=body.severity,
            actor_name=actor.full_name,
            actor_email=actor.email,
        )
        sent += 1
    await db.commit()
    return {"sent_count": sent}
