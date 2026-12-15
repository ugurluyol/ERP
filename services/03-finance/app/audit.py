from __future__ import annotations

from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.models import FinanceAuditLog
from app.rbac import ActorContext


async def record_finance_audit(
    db: AsyncSession,
    actor: ActorContext,
    action: str,
    entity_type: str,
    summary: str,
    entity_ref: str = "",
    details: dict[str, Any] | None = None,
    http_method: str = "POST",
    path: str = "",
) -> FinanceAuditLog:
    """
    Writes an immutable local FinanceAuditLog row AND best-effort pushes the same event
    to central Servis 0: Admin (/api/v1/admin/logs/ingest) so the Owner has full visibility.
    """
    log = FinanceAuditLog(
        tenant_id=config.default_tenant_id,
        actor_name=actor.name,
        actor_role=actor.role,
        action=action.upper(),
        entity_type=entity_type,
        entity_ref=entity_ref,
        summary=summary,
        details=details or {},
    )
    db.add(log)

    # Best-effort push to 00-admin central immutable log store
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            await client.post(
                f"{config.admin_service_url}/api/v1/admin/logs/ingest",
                json={
                    "source_service": "03-finance",
                    "actor_name": actor.name,
                    "actor_role": actor.role,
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
