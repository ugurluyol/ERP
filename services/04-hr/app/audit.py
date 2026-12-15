from __future__ import annotations

from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.models import HrAuditLog


async def record_hr_audit(
    db: AsyncSession,
    action: str,
    entity_type: str,
    summary: str,
    entity_ref: str = "",
    actor_name: str = "Elşən Məmmədov",
    actor_role: str = "hr_manager",
    http_method: str = "POST",
    path: str = "",
    details: dict[str, Any] | None = None,
) -> HrAuditLog:
    log = HrAuditLog(
        tenant_id=config.default_tenant_id,
        actor_name=actor_name,
        actor_role=actor_role,
        action=action.upper(),
        entity_type=entity_type,
        entity_ref=entity_ref,
        summary=summary,
        details=details or {},
    )
    db.add(log)

    # Push to central Servis 0: Admin immutable audit trail
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            await client.post(
                f"{config.admin_service_url}/api/v1/admin/logs/ingest",
                json={
                    "source_service": "04-hr",
                    "actor_name": actor_name,
                    "actor_role": actor_role,
                    "action": action.upper(),
                    "entity_type": entity_type,
                    "entity_ref": entity_ref,
                    "summary": summary,
                    "http_method": http_method,
                    "path": path,
                    "details": details or {},
                },
            )
    except Exception:
        pass
    return log


async def sync_employee_account_to_tasks(
    full_name: str,
    email: str,
    phone: str,
    department: str,
    role_code: str,
) -> bool:
    """Best-effort HTTP provisioning of the employee's system account inside 02-tasks."""
    mapped_role = role_code if role_code in {"owner", "manager", "dispatcher", "broker", "warehouse", "viewer"} else "dispatcher"
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            r = await client.post(
                f"{config.tasks_service_url}/api/v1/tasks/members",
                json={
                    "full_name": full_name,
                    "email": email or f"{full_name.lower().replace(' ', '.')}@uyol.az",
                    "phone": phone,
                    "department": department,
                    "role_code": mapped_role,
                },
            )
            return r.status_code in (200, 201)
    except Exception:
        return False
