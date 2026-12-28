"""
UYOL ERP — Universal Immutable Audit Trail Middleware (`uyol_sdk.audit_middleware`).

Automatically records EVERY meaningful action across ALL 12 ERP microservices:
  - Table & data views (`TABLE_VIEW`, `VIEW`)
  - Creations (`CREATE`), updates (`UPDATE`), deletions (`DELETE`), exports (`EXPORT`)
  - ALL actors: employees (`ERP_USER`), company admins (`company_admin`), company owners
    (`owner` / `ERP_BUSINESS_ADMIN`), platform ERP admins (`ERP_ADMIN`), AND `SUPER_ADMIN`
  - Exact UTC date & time, actor name, actor email, actor role, tenant_id, IP, HTTP method,
    path, human-readable entity/table label, and sanitized payload/changed fields.
"""
from __future__ import annotations

import asyncio
import json
import os
import time
from typing import Any, Awaitable, Callable, Optional

import httpx
from fastapi import FastAPI, Request
from starlette.middleware.base import BaseHTTPMiddleware

SERVICE_CODE_MAP: dict[str, str] = {
    "admin": "00-admin",
    "logistics": "01-logistics",
    "tasks": "02-tasks",
    "finance": "03-finance",
    "hr": "04-hr",
    "crm": "05-crm",
    "legal": "06-legal",
    "analytics": "07-analytics",
    "email": "08-email",
    "road": "01-logistics",
    "webpage": "10-webpage",
    "documents": "12-documents",
    "telegram": "13-telegram",
    "tracking": "14-tracking",
    "studio": "15-studio",
    "update": "16-update",
}

SENSITIVE_KEY_FRAGMENTS = (
    "password",
    "passwd",
    "secret",
    "token",
    "otp",
    "pin",
    "hash",
    "api_key",
    "apikey",
    "authorization",
    "cookie",
    "private_key",
    "mfa_code",
)

# Noisy / non-data routes excluded from automatic GET view logging (mutations are still captured where appropriate)
SKIP_ALL_PREFIXES = (
    "/health",
    "/docs",
    "/redoc",
    "/openapi.json",
    "/internal/",
    "/api/v1/webhooks/",
    "/api/v1/telegram/webhook",
    "/api/v1/tracking/public",
    "/api/v1/admin/logs/ingest",
    "/api/v1/admin/logs/track",
    "/api/v1/admin/recycle-bin/internal",
    "/api/v1/internal/recycle-bin",
    "/api/v1/public/landing/events",
)

SKIP_GET_PREFIXES = (
    "/api/v1/admin/logs",
    "/api/v1/admin/config",
    "/api/v1/auth/me",
    "/api/v1/auth/tenant-info",
    "/api/v1/auth/tls-check",
    "/api/v1/auth/permissions-catalog",
    "/api/v1/notifications",
    "/api/v1/platform/services",
    "/api/v1/public/",
    "/api/v1/columns/schema",
)

# Mutations that already emit richer custom domain logs (to avoid exact duplicate entries)
SKIP_MUTATION_EXACT_PATHS = (
    "/api/v1/auth/login",
    "/api/v1/auth/logout",
    "/api/v1/auth/set-password",
    "/api/v1/auth/mfa/verify-login",
)

# Short debounce window (seconds) for identical GET table views by the same user
VIEW_DEBOUNCE_SECONDS = 15.0
_view_debounce_cache: dict[str, float] = {}


def _admin_service_url() -> str:
    return (os.getenv("ADMIN_SERVICE_URL") or "http://127.0.0.1:8000").strip().rstrip("/")


def _internal_sync_secret() -> str:
    return (os.getenv("INTERNAL_SYNC_SECRET") or "uyol-internal-sync-dev").strip()


def _client_ip(request: Request) -> str:
    xff = (request.headers.get("x-forwarded-for") or "").strip()
    if xff:
        return xff.split(",")[0].strip()[:64]
    if request.client and request.client.host:
        return str(request.client.host)[:64]
    return "127.0.0.1"


def _sanitize_value(val: Any, depth: int = 0) -> Any:
    if depth > 3:
        return "..."
    if isinstance(val, dict):
        out: dict[str, Any] = {}
        for idx, (k, v) in enumerate(val.items()):
            if idx >= 25:
                out["_truncated"] = f"+{len(val) - 25} sahə"
                break
            kl = str(k).lower()
            if any(frag in kl for frag in SENSITIVE_KEY_FRAGMENTS):
                out[str(k)] = "***"
            else:
                out[str(k)] = _sanitize_value(v, depth + 1)
        return out
    if isinstance(val, list):
        if len(val) > 15:
            return [_sanitize_value(x, depth + 1) for x in val[:15]] + [f"... (+{len(val) - 15})"]
        return [_sanitize_value(x, depth + 1) for x in val]
    if isinstance(val, str):
        return val if len(val) <= 160 else f"{val[:157]}..."
    return val


def _extract_payload_details(raw_body: bytes, content_type: str) -> dict[str, Any]:
    if not raw_body or "application/json" not in (content_type or "").lower():
        return {}
    if len(raw_body) > 131_072:
        return {"payload_size_bytes": len(raw_body)}
    try:
        parsed = json.loads(raw_body.decode("utf-8"))
    except Exception:
        return {}
    if isinstance(parsed, dict):
        sanitized = _sanitize_value(parsed)
        return {
            "changed_fields": list(sanitized.keys())[:25],
            "payload": sanitized,
        }
    if isinstance(parsed, list):
        return {"items_count": len(parsed)}
    return {}


def _describe_entity(service_id: str, path: str) -> tuple[str, bool]:
    """Returns (human_entity_label, is_table_resource)."""
    p = (path or "").lower()
    mapping: list[tuple[str, str, bool]] = [
        ("/api/v1/road/tables/trips", "Reyslər Cədvəli (Road)", True),
        ("/api/v1/road/tables/fleet", "Avtopark & Sürücülər Cədvəli", True),
        ("/api/v1/road/tables/tir", "TIR Carnet Cədvəli", True),
        ("/api/v1/road/state", "Road Reyslər / Avtopark / TIR", True),
        ("/api/v1/road", "Road Əməliyyatları", True),
        ("/api/v1/logistics/shipments", "Daşımalar Cədvəli", True),
        ("/api/v1/logistics/expenses", "Əlavə Xərclər Cədvəli", True),
        ("/api/v1/logistics/vehicles", "Nəqliyyat Vasitələri (TIR)", True),
        ("/api/v1/logistics/drivers", "Sürücülər Cədvəli", True),
        ("/api/v1/logistics/tir", "TIR Carnet Cədvəli", True),
        ("/api/v1/logistics/wms", "Anbar (WMS) Cədvəli", True),
        ("/api/v1/logistics/rates", "Daşıyıcı Tarifləri Cədvəli", True),
        ("/api/v1/logistics/consolidation", "Yük Birləşdirmə", False),
        ("/api/v1/logistics/statistics", "Lojistika Statistikası", False),
        ("/api/v1/finance/invoices", "Fakturalar & e-Qaimə Cədvəli", True),
        ("/api/v1/finance/trips", "Reys Rentabelliyi (P&L) Cədvəli", True),
        ("/api/v1/finance/treasury", "Bank & Kassa Cədvəli", True),
        ("/api/v1/finance/arap", "Debitor / Kreditor Cədvəli", True),
        ("/api/v1/finance", "Maliyyə & 1C", True),
        ("/api/v1/hr/payroll", "Maaş Cədvəli", True),
        ("/api/v1/hr/employees", "Əməkdaşlar Cədvəli (HR)", True),
        ("/api/v1/hr/drivers", "Sürücü Sənədləri Cədvəli", True),
        ("/api/v1/hr/vacancies", "Vakansiyalar", True),
        ("/api/v1/hr", "İnsan Resursları (HR)", True),
        ("/api/v1/crm/customers", "Müştərilər Cədvəli (CRM)", True),
        ("/api/v1/crm/deals", "Satış / Sövdələşmələr Cədvəli", True),
        ("/api/v1/crm/quotes", "Qiymət Təklifləri", True),
        ("/api/v1/crm", "CRM & Sosial Media", True),
        ("/api/v1/legal/contracts", "Müqavilələr Cədvəli", True),
        ("/api/v1/legal/customs", "Gömrük (DGK) Bəyannamələri Cədvəli", True),
        ("/api/v1/legal/documents", "Hüquq Sənədləri Arxivi", True),
        ("/api/v1/legal/claims", "CMR İddiaları", True),
        ("/api/v1/legal", "Hüquq & Gömrük", True),
        ("/api/v1/tasks/chat", "Komanda Çatı", False),
        ("/api/v1/tasks", "Tapşırıqlar Cədvəli / Kanban", True),
        ("/api/v1/analytics", "Statistika & BI Analitika", False),
        ("/api/v1/email", "Korporativ E-poçt", False),
        ("/api/v1/webpage", "Web Page (Landing Studio)", False),
        ("/api/v1/documents", "Sənədlər Bazası (File Vault)", True),
        ("/api/v1/telegram", "Telegram Sürücü Çatı", False),
        ("/api/v1/tracking", "Müştəri Yük İzləmə (track.uyol.app)", True),
        ("/api/v1/studio/modules", "Modul Studiyası (Özəl Bölmələr)", True),
        ("/api/v1/studio/page-tables", "Özəl Cədvəllər & Excel İdxal", True),
        ("/api/v1/studio/export", "Çoxformatlı Məlumat İxracı", True),
        ("/api/v1/studio", "Modul Studiyası", True),
        ("/api/v1/update", "Update (Yeni Logistika)", True),
        ("/api/v1/admin/global-roles", "Qlobal Rollar (Əsas Admin Panel)", True),
        ("/api/v1/admin/landing", "Landing Müraciətləri & Statistika", True),
        ("/api/v1/admin/balance", "Biznes Balansı", False),
        ("/api/v1/admin/currencies", "Valyuta Məzənnələri", True),
        ("/api/v1/admin/statistics", "Admin Statistikası", False),
        ("/api/v1/auth/accounts", "İstifadəçi Hesabları Cədvəli", True),
        ("/api/v1/auth/roles", "Rollar & İcazələr Cədvəli", True),
        ("/api/v1/auth/outbox", "Göndərilmiş E-poçtlar", True),
        ("/api/v1/schema", "Cədvəl Sütunları (DB Sxemi)", True),
        ("/api/v1/columns", "Dinamik Cədvəl Sütunları", True),
    ]
    for prefix, label, is_tbl in mapping:
        if p.startswith(prefix):
            return label, is_tbl
    return f"{SERVICE_CODE_MAP.get(service_id, service_id)} Bölməsi", False


def _extract_entity_ref(path: str, payload_details: dict[str, Any]) -> str:
    payload = payload_details.get("payload") if isinstance(payload_details, dict) else None
    if isinstance(payload, dict):
        for key in ("code", "email", "trip_code", "invoice_number", "plate_number", "full_name", "name", "title", "id"):
            val = payload.get(key)
            if isinstance(val, (str, int)) and str(val).strip():
                return str(val).strip()[:110]
    parts = [seg for seg in (path or "").strip("/").split("/") if seg]
    if len(parts) >= 4 and parts[-1] not in ("export", "statistics", "summary", "state", "approve", "reject"):
        return parts[-1][:110]
    return ""


def _build_action_and_summary(
    *,
    method: str,
    path: str,
    actor_name: str,
    entity_label: str,
    is_table: bool,
    entity_ref: str,
    payload_details: dict[str, Any],
) -> tuple[str, str]:
    m = method.upper()
    p = (path or "").lower()
    ref_suffix = f" ({entity_ref})" if entity_ref else ""

    if "/export" in p:
        return "EXPORT", f"{actor_name} «{entity_label}» məlumatlarını ixrac etdi{ref_suffix}"
    if m == "GET":
        act = "TABLE_VIEW" if is_table else "VIEW"
        return act, f"{actor_name} «{entity_label}» bölməsinə baxdı{ref_suffix}"
    if m == "POST":
        fields = payload_details.get("changed_fields") or []
        f_txt = f" · sahələr: {', '.join(fields[:6])}" if fields else ""
        return "CREATE", f"{actor_name} «{entity_label}» bölməsində yeni qeyd əlavə etdi{ref_suffix}{f_txt}"
    if m in ("PUT", "PATCH"):
        fields = payload_details.get("changed_fields") or []
        f_txt = f" · dəyişən sahələr: {', '.join(fields[:6])}" if fields else ""
        return "UPDATE", f"{actor_name} «{entity_label}» məlumatında dəyişiklik etdi{ref_suffix}{f_txt}"
    if m == "DELETE":
        return "DELETE", f"{actor_name} «{entity_label}» bölməsindən qeyd sildi{ref_suffix}"
    return m, f"{actor_name} «{entity_label}» üzərində {m} əməliyyatı icra etdi{ref_suffix}"


async def _post_audit_to_admin(entry: dict[str, Any]) -> None:
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            await client.post(
                f"{_admin_service_url()}/api/v1/admin/logs/ingest",
                headers={"X-Internal-Sync-Secret": _internal_sync_secret()},
                json=entry,
            )
    except Exception:
        # Never break user requests if 00-admin is momentarily restarting
        pass


LocalActorResolver = Callable[[Request], Awaitable[Optional[dict[str, str]]]]
LocalIngestCallback = Callable[[dict[str, Any]], Awaitable[None]]


class AuditTrailMiddleware(BaseHTTPMiddleware):
    """
    Universal Audit Trail Middleware capturing reads (table views) and writes
    (create/update/delete/export) for ALL user tiers (employee, company_admin,
    owner, ERP_ADMIN, SUPER_ADMIN) across all 12 microservices.
    """

    def __init__(
        self,
        app,
        service_id: str,
        *,
        local_actor_resolver: Optional[LocalActorResolver] = None,
        local_ingest_callback: Optional[LocalIngestCallback] = None,
    ):
        super().__init__(app)
        self.service_id = service_id.strip().lower()
        self.source_service = SERVICE_CODE_MAP.get(self.service_id, self.service_id)
        self.local_actor_resolver = local_actor_resolver
        self.local_ingest_callback = local_ingest_callback

    async def _resolve_actor(self, request: Request) -> Optional[dict[str, str]]:
        # 1. Reuse actor already resolved by ServiceLicenseMiddleware
        existing = getattr(request.state, "audit_actor", None)
        if isinstance(existing, dict) and (existing.get("actor_name") or existing.get("actor_email")):
            return existing

        # 2. Local resolver (used inside 00-admin to query DB directly without self-HTTP)
        if self.local_actor_resolver is not None:
            try:
                resolved = await self.local_actor_resolver(request)
                if resolved:
                    return resolved
            except Exception:
                pass

        # 3. Sibling microservice token resolution via shared cached verifier
        auth_hdr = (request.headers.get("authorization") or "").strip()
        if auth_hdr.lower().startswith("bearer "):
            raw_token = auth_hdr.split(" ", 1)[1].strip()
            try:
                from uyol_sdk.service_licenses import _verify_token_identity

                ident = await _verify_token_identity(raw_token)
                if ident:
                    acc = ident.get("account") or {}
                    full_name = (
                        ident.get("full_name")
                        or acc.get("fullName")
                        or f"{acc.get('firstName', '')} {acc.get('lastName', '')}".strip()
                        or ident.get("email")
                        or "İstifadəçi"
                    )
                    roles = ident.get("roles") or []
                    role_code = ident.get("role_code") or (roles[0] if roles else "user")
                    return {
                        "tenant_id": str(ident.get("tenant_id") or ""),
                        "actor_name": str(full_name)[:120],
                        "actor_email": str(ident.get("email") or "")[:180],
                        "actor_role": str(role_code)[:40],
                    }
            except Exception:
                pass
        return None

    async def dispatch(self, request: Request, call_next):
        method = request.method.upper()
        path = request.url.path or "/"

        if method == "OPTIONS":
            return await call_next(request)
        if any(path == p or path.startswith(p) for p in SKIP_ALL_PREFIXES):
            return await call_next(request)

        # Skip noisy GET polling routes
        is_get = method == "GET"
        if is_get and any(path == p or path.startswith(p) for p in SKIP_GET_PREFIXES):
            return await call_next(request)

        # Skip exact mutation endpoints that already write custom detailed audit logs
        if not is_get and path in SKIP_MUTATION_EXACT_PATHS:
            return await call_next(request)

        # Capture sanitized JSON request body for mutations before downstream consumes stream
        payload_details: dict[str, Any] = {}
        if method in ("POST", "PUT", "PATCH"):
            content_type = request.headers.get("content-type", "")
            if "application/json" in content_type.lower():
                raw_body = await request.body()
                payload_details = _extract_payload_details(raw_body, content_type)

        response = await call_next(request)

        # Only audit successful (or forbidden/conflict security-relevant) operations
        if response.status_code >= 500 or response.status_code == 404:
            return response

        actor = await self._resolve_actor(request)
        if not actor:
            # Skip unauthenticated public requests (unless explicitly authenticated)
            return response

        # Debounce repeated identical GET views within 15s for the same user
        if is_get and "/export" not in path.lower():
            dkey = f"{actor.get('actor_email') or actor.get('actor_name')}|{self.source_service}|{path}"
            now_mono = time.monotonic()
            prev = _view_debounce_cache.get(dkey, 0.0)
            if now_mono - prev < VIEW_DEBOUNCE_SECONDS:
                return response
            _view_debounce_cache[dkey] = now_mono
            if len(_view_debounce_cache) > 5000:
                cutoff = now_mono - VIEW_DEBOUNCE_SECONDS
                for k in [kk for kk, ts in _view_debounce_cache.items() if ts < cutoff]:
                    _view_debounce_cache.pop(k, None)

        entity_label, is_table = _describe_entity(self.service_id, path)
        entity_ref = _extract_entity_ref(path, payload_details)
        action, summary = _build_action_and_summary(
            method=method,
            path=path,
            actor_name=actor.get("actor_name") or actor.get("actor_email") or "İstifadəçi",
            entity_label=entity_label,
            is_table=is_table,
            entity_ref=entity_ref,
            payload_details=payload_details,
        )
        if response.status_code == 403:
            summary = f"[İCAZƏ RƏDD EDİLDİ · 403] {summary}"

        entry: dict[str, Any] = {
            "tenant_id": actor.get("tenant_id") or "",
            "source_service": self.source_service,
            "actor_name": actor.get("actor_name") or actor.get("actor_email") or "İstifadəçi",
            "actor_email": actor.get("actor_email") or "",
            "actor_role": actor.get("actor_role") or "user",
            "action": action,
            "entity_type": entity_label,
            "entity_ref": entity_ref,
            "summary": summary[:395],
            "http_method": method,
            "path": path[:235],
            "details": {
                "status_code": response.status_code,
                **({"query": str(request.url.query)[:200]} if request.url.query else {}),
                **payload_details,
            },
            "field_diffs": {},
            "ip_address": _client_ip(request),
        }

        if self.local_ingest_callback is not None:
            try:
                await self.local_ingest_callback(entry)
            except Exception:
                pass
        else:
            asyncio.create_task(_post_audit_to_admin(entry))

        return response


def attach_universal_audit_middleware(
    app: FastAPI,
    service_id: str,
    *,
    local_actor_resolver: Optional[LocalActorResolver] = None,
    local_ingest_callback: Optional[LocalIngestCallback] = None,
) -> None:
    app.add_middleware(
        AuditTrailMiddleware,
        service_id=service_id,
        local_actor_resolver=local_actor_resolver,
        local_ingest_callback=local_ingest_callback,
    )
