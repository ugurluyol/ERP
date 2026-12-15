from __future__ import annotations

from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.models import CrmAuditLog


async def record_crm_audit(
    db: AsyncSession,
    action: str,
    entity_type: str,
    summary: str,
    entity_ref: str = "",
    actor_name: str = "Kamran Vəliyev",
    actor_role: str = "sales_manager",
    http_method: str = "POST",
    path: str = "",
    details: dict[str, Any] | None = None,
) -> CrmAuditLog:
    log = CrmAuditLog(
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
                    "source_service": "05-crm",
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


async def push_account_to_finance(account_payload: dict[str, Any]) -> bool:
    """Best-effort microservice HTTP sync: registers CRM customer into 03-finance counterparties."""
    try:
        async with httpx.AsyncClient(timeout=2.5) as client:
            r = await client.post(
                f"{config.finance_service_url}/api/v1/finance/counterparties",
                headers={"X-User-Role": "finance_admin", "X-User-Name": "CRM%20Sync"},
                json=account_payload,
            )
            return r.status_code in (200, 201)
    except Exception:
        return False


async def convert_deal_to_logistics_shipment(shipment_payload: dict[str, Any]) -> str | None:
    """Best-effort microservice HTTP call: creates a live Shipment inside 01-logistics from a Won CRM Deal."""
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            r = await client.post(
                f"{config.logistics_service_url}/api/v1/logistics/shipments",
                json=shipment_payload,
            )
            if r.status_code in (200, 201):
                return r.json().get("shipment_code") or r.json().get("id")
    except Exception:
        pass
    return None
