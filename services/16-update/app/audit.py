from __future__ import annotations

import json
from typing import Any

import httpx
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app.config import config
from app.database import AsyncSessionLocal
from app.models import AuditLog


def _classify_request(method: str, path: str) -> tuple[str, str, str]:
    """Maps HTTP method + route path to clean Azerbaijani audit action & entity label."""
    p = path.lower()
    if "/import" in p:
        action = "IMPORT"
    elif "/export" in p:
        action = "EXPORT"
    elif method == "POST":
        action = "CREATE"
    elif method in ("PATCH", "PUT"):
        action = "UPDATE"
    elif method == "DELETE":
        action = "DELETE"
    else:
        action = method

    entity = "Lojistika"
    if "/expenses" in p:
        entity = "Əlavə Xərc"
    elif "/shipments" in p:
        entity = "Daşıma"
    elif "/vehicles" in p:
        entity = "Nəqliyyat Vasitəsi"
    elif "/drivers" in p:
        entity = "Sürücü"
    elif "/currencies" in p or "/currency" in p:
        entity = "Valyuta"
    elif "/wms" in p:
        entity = "Anbar (WMS)"
    elif "/rates" in p:
        entity = "Daşıyıcı Tarifi"
    elif "/columns" in p:
        entity = "Cədvəl Sütunu"
    elif "/exceptions" in p:
        entity = "Problem / İstisna"
    elif "/settings" in p:
        entity = "Servis Tənzimləməsi"
    elif "/statistics" in p:
        entity = "Statistika"
    elif "/logs" in p:
        entity = "Audit Log"

    verb_map = {
        "CREATE": "yeni qeyd yaratdı",
        "UPDATE": "məlumatı yenilədi",
        "DELETE": "qeydi sildi",
        "IMPORT": "Excel-dən kütləvi idxal etdi",
        "EXPORT": "hesabat/məlumat ixrac etdi",
    }
    summary = f"{entity} üzrə {verb_map.get(action, action)} ({method} {path})"
    return action, entity, summary


class ImmutableAuditMiddleware(BaseHTTPMiddleware):
    """
    Automatically logs EVERY write action (POST/PATCH/PUT/DELETE) and Export/Import
    across the entire 01-logistics service into the immutable `logistics_audit_logs` table.
    """

    async def dispatch(self, request: Request, call_next):
        method = request.method.upper()
        path = request.url.path
        should_log = (
            path.startswith("/api/v1/")
            and (method in ("POST", "PATCH", "PUT", "DELETE") or "/export" in path)
        )

        body_snapshot: dict[str, Any] = {}
        if should_log and method in ("POST", "PATCH", "PUT"):
            ctype = request.headers.get("content-type", "")
            if "application/json" in ctype:
                raw_body = await request.body()
                if raw_body:
                    try:
                        parsed = json.loads(raw_body.decode("utf-8", errors="replace"))
                        if isinstance(parsed, dict):
                            body_snapshot = {k: v for k, v in list(parsed.items())[:12]}
                    except Exception:
                        pass

                # Restore body stream for FastAPI downstream handler
                async def receive():
                    return {"type": "http.request", "body": raw_body, "more_body": False}

                request._receive = receive  # type: ignore[attr-defined]

        response = await call_next(request)

        if should_log:
            action, entity, summary = _classify_request(method, path)
            actor_name = request.headers.get("x-actor-name", "Elşən Məmmədov")
            actor_role = request.headers.get("x-actor-role", "owner")
            ip_addr = request.client.host if request.client else "127.0.0.1"

            # Enrich summary with concrete ref from payload if available
            ref = (
                body_snapshot.get("shipment_code")
                or body_snapshot.get("plate_number")
                or body_snapshot.get("code")
                or body_snapshot.get("reason")
                or body_snapshot.get("label")
                or body_snapshot.get("customer_name")
                or body_snapshot.get("first_name")
                or ""
            )
            if ref:
                summary = f"{entity} ({ref}): {summary.split('üzrə ', 1)[-1]}"
            if response.status_code >= 400:
                summary = f"[Rədd edildi HTTP {response.status_code}] {summary}"

            try:
                async with AsyncSessionLocal() as db:
                    db.add(
                        AuditLog(
                            tenant_id=config.default_tenant_id,
                            actor_name=actor_name,
                            actor_role=actor_role,
                            action=action,
                            entity_type=entity,
                            entity_ref=str(ref)[:120],
                            summary=summary[:395],
                            http_method=method,
                            path=path[:235],
                            details={"status_code": response.status_code, "payload": body_snapshot},
                            ip_address=ip_addr,
                        )
                    )
                    await db.commit()
            except Exception as exc:
                print(f"[AuditMiddleware] Failed to persist local log: {exc}")

            # Push audit log to Central Admin Service (00-admin :8000)
            try:
                async with httpx.AsyncClient(timeout=1.5) as client:
                    await client.post(
                        "http://127.0.0.1:8000/api/v1/admin/logs/ingest",
                        json={
                            "source_service": "01-logistics",
                            "actor_name": actor_name,
                            "actor_role": actor_role,
                            "action": action,
                            "entity_type": entity,
                            "entity_ref": str(ref)[:120],
                            "summary": summary[:395],
                            "http_method": method,
                            "path": path[:235],
                            "details": {"status_code": response.status_code, "payload": body_snapshot},
                            "ip_address": ip_addr,
                        },
                    )
            except Exception:
                pass

        return response
