from __future__ import annotations

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.models import AnalyticsAuditLog


async def record_analytics_audit(
    db: AsyncSession,
    action: str,
    entity_type: str,
    summary: str,
    entity_ref: str = "",
    actor_name: str = "Elşən Məmmədov",
    details: dict | None = None,
) -> None:
    db.add(
        AnalyticsAuditLog(
            tenant_id=config.default_tenant_id,
            actor_name=actor_name,
            action=action,
            entity_type=entity_type,
            entity_ref=entity_ref,
            summary=summary,
            details=details or {},
        )
    )
    try:
        async with httpx.AsyncClient(timeout=1.5) as client:
            await client.post(
                f"{config.admin_service_url}/api/v1/admin/logs/ingest",
                json={
                    "source_service": "07-analytics",
                    "actor_name": actor_name,
                    "actor_role": "owner",
                    "action": action,
                    "entity_type": entity_type,
                    "entity_ref": entity_ref,
                    "summary": summary,
                    "http_method": "POST",
                    "path": "/api/v1/analytics",
                    "details": details or {},
                },
            )
    except Exception:
        pass
