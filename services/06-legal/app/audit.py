from __future__ import annotations

from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.models import LegalAuditLog


async def record_legal_audit(
    db: AsyncSession,
    action: str,
    entity_type: str,
    summary: str,
    entity_ref: str = "",
    actor_name: str = "Nigar Sultanova",
    actor_role: str = "legal_counsel",
    http_method: str = "POST",
    path: str = "",
    details: dict[str, Any] | None = None,
) -> LegalAuditLog:
    log = LegalAuditLog(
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
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            await client.post(
                f"{config.admin_service_url}/api/v1/admin/logs/ingest",
                json={
                    "source_service": "06-legal",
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
