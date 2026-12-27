"""
UYOL ERP — Shared Service License & Entitlement Guard (`uyol_sdk.service_licenses`).

Evaluates 1-month per-service business licenses stored in `accounts.uyol.app`
(`account.metadata.serviceLicenses` with legacy fallback `account.metadata.allowedServices`)
and enforces real-time `expiresAt > utcnow()` checks across all 10 ERP microservices.

Rules:
  1. `SUPER_ADMIN` and `ERP_ADMIN` -> all services always enabled (`unlimited=True`).
  2. `ERP_BUSINESS_ADMIN`, `ERP_USER`, `ERP_DRIVER`:
     - Read `account.metadata.serviceLicenses`.
     - If `ERP_USER` / `ERP_DRIVER` has empty own `serviceLicenses`, fetch the tenant's
       `ERP_BUSINESS_ADMIN` metadata from `accounts.uyol.app` using `X-Service-Key`
       (cached per `tenantId` for 60s).
     - A service is ALLOWED iff `enabled == True` AND `parse_iso_utc(expiresAt) > utcnow()`.
     - Fallback if `serviceLicenses` is completely absent: `metadata.allowedServices`;
       if that is also absent -> `[]` (deny all).
     - For `ERP_USER` / `ERP_DRIVER`, intersect with employee role / custom services:
       `final_allowed = business_active_services ∩ employee_role_or_custom_services`.
  3. On every protected request, `expiresAt > utcnow()` is ALWAYS re-evaluated in real time
     even when token verification metadata is cached for 30-60s.
"""
from __future__ import annotations

import hashlib
import math
import os
import time
from datetime import datetime, timezone
from typing import Any, Callable, Optional

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

ERP_SERVICES_MANIFEST: list[dict[str, Any]] = [
    {
        "id": "admin",
        "code": "00-admin",
        "order": 0,
        "port": 8000,
        "name": "Admin & İdarəetmə",
        "shortName": "Admin",
        "category": "İdarəetmə & Təhlükəsizlik",
        "description": "Hesablar, rollar (RBAC), bildirişlər, biznes balansı, servislər kataloqu, valyuta və silinməz audit logları.",
        "defaultDurationMonths": 1,
        "licensable": False,
        "sellable": False,
        "ownerOnly": True,
        "mandatoryFor": ["SUPER_ADMIN", "ERP_ADMIN", "ERP_BUSINESS_ADMIN"],
        "status": "active",
    },
    {
        "id": "logistics",
        "code": "01-logistics",
        "order": 1,
        "port": 8001,
        "name": "Logistika",
        "shortName": "Logistika",
        "category": "Əməliyyat",
        "description": "Vahid Logistika sistemi: Situasiya əsaslı reys planlaması, Yeni reys ustası, TIR Carnet, Avtopark & Sürücülər, Soraqçalar, Yük Birləşdirmə, Anbar (WMS) və Tariflər & Əlavə Xərclər.",
        "defaultDurationMonths": 1,
        "licensable": True,
        "sellable": True,
        "ownerOnly": False,
        "mandatoryFor": [],
        "status": "active",
    },
    {
        "id": "tasks",
        "code": "02-tasks",
        "order": 2,
        "port": 8002,
        "name": "Tapşırıqlar & Komanda Çatı",
        "shortName": "Tapşırıqlar",
        "category": "Əməkdaşlıq",
        "description": "Lojistikaya uyğunlaşdırılmış Kanban lövhəsi, fərdi və qrup çatları, təqvim, KPI hesabatları və parametrlər.",
        "defaultDurationMonths": 1,
        "licensable": True,
        "sellable": True,
        "ownerOnly": False,
        "mandatoryFor": [],
        "status": "active",
    },
    {
        "id": "finance",
        "code": "03-finance",
        "order": 3,
        "port": 8003,
        "name": "Maliyyə & Mühasibatlıq",
        "shortName": "Maliyyə",
        "category": "Maliyyə",
        "description": "1C standartlı Reys Rentabelliyi (P&L), e-Qaimə & ƏDV (0%/18%), Debitor/Kreditor (AR/AP), Üzləşdirmə Aktı, Bank/Kassa və FX.",
        "defaultDurationMonths": 1,
        "licensable": True,
        "sellable": True,
        "ownerOnly": False,
        "mandatoryFor": [],
        "status": "active",
    },
    {
        "id": "hr",
        "code": "04-hr",
        "order": 4,
        "port": 8004,
        "name": "İnsan Resursları (HR)",
        "shortName": "İnsan Resursları",
        "category": "İnsan Resursları",
        "description": "Əməkdaşlar, Maaş mərkəzi (AR vergi/DSMF/İTS), sürücü sənəd arxivi, əmək müqavilələri, AETR, məzuniyyət və ad günləri.",
        "defaultDurationMonths": 1,
        "licensable": True,
        "sellable": True,
        "ownerOnly": False,
        "mandatoryFor": [],
        "status": "active",
    },
    {
        "id": "crm",
        "code": "05-crm",
        "order": 5,
        "port": 8005,
        "name": "CRM & Sosial Media",
        "shortName": "CRM",
        "category": "Satış & Marketinq",
        "description": "VÖEN müştəri bazası, Kanban satış qıfı, qiymət təklifləri, omnichannel sosial media inbox, kampaniyalar və SLA.",
        "defaultDurationMonths": 1,
        "licensable": True,
        "sellable": True,
        "ownerOnly": False,
        "mandatoryFor": [],
        "status": "active",
    },
    {
        "id": "legal",
        "code": "06-legal",
        "order": 6,
        "port": 8006,
        "name": "Hüquq & Gömrük (DGK)",
        "shortName": "Hüquq",
        "category": "Hüquq & Uyğunluq",
        "description": "Gömrük (DGK) bəyannamələri, vahid Müqavilələr mərkəzi + Şablon Studiyası, Sənəd Arxivi, E-İmza, CMR iddiaları və DOZVOL.",
        "defaultDurationMonths": 1,
        "licensable": True,
        "sellable": True,
        "ownerOnly": False,
        "mandatoryFor": [],
        "status": "active",
    },
    {
        "id": "analytics",
        "code": "07-analytics",
        "order": 7,
        "port": 8007,
        "name": "Statistika & Analitika (BI)",
        "shortName": "Statistika",
        "category": "Analitika",
        "description": "Fərdiləşdirilən BI paneli, interaktiv qrafiklər, bütün datalar cədvəli və seçimli Excel/PDF ixrac studiyası.",
        "defaultDurationMonths": 1,
        "licensable": True,
        "sellable": True,
        "ownerOnly": False,
        "mandatoryFor": ["SUPER_ADMIN", "ERP_ADMIN", "ERP_BUSINESS_ADMIN"],
        "status": "active",
    },
    {
        "id": "email",
        "code": "08-email",
        "order": 8,
        "port": 8008,
        "name": "Korporativ E-mail",
        "shortName": "E-mail",
        "category": "Kommunikasiya",
        "description": "mail.uyol.app IMAP/SMTP inteqrasiyalı vebmail, şablonlar, korporativ imza və şirkət domenləri.",
        "defaultDurationMonths": 1,
        "licensable": False,
        "sellable": False,
        "ownerOnly": False,
        "mandatoryFor": ["ALL"],
        "status": "active",
    },
    {
        "id": "webpage",
        "code": "10-webpage",
        "order": 10,
        "port": 8010,
        "name": "Web Page (Landing Studio)",
        "shortName": "Web Page",
        "category": "Satış & Marketinq",
        "description": "Kod yazmadan bir neçə dəqiqədə şirkət üçün landing page dizaynı, canlı dərc (/sites) və müraciət toplama.",
        "defaultDurationMonths": 1,
        "licensable": True,
        "sellable": True,
        "ownerOnly": False,
        "mandatoryFor": [],
        "status": "active",
    },
    {
        "id": "documents",
        "code": "12-documents",
        "order": 12,
        "port": 8012,
        "name": "UYOL Drive (Sənədlər & Fayllar)",
        "shortName": "Drive",
        "category": "Sənəd & Anbar",
        "description": "Google Drive üslublu mərkəzi sənəd saxlancı: qovluqlar, faylı endirmədən daxildə oxumaq/redaktə etmək, zibil qutusu və incə icazə nəzarəti.",
        "defaultDurationMonths": 1,
        "licensable": False,
        "sellable": False,
        "ownerOnly": False,
        "mandatoryFor": ["ALL"],
        "status": "active",
    },
    {
        "id": "telegram",
        "code": "13-telegram",
        "order": 13,
        "port": 8013,
        "name": "Telegram Sürücü Çatı",
        "shortName": "Telegram",
        "category": "Kommunikasiya",
        "description": "Ümumi UYOL Telegram botu ilə sürücülərlə canlı yazışma, səsli mesajlar, mesaj yönləndirmə və sənədlərin avtomatik bazaya ötürülməsi.",
        "defaultDurationMonths": 1,
        "licensable": True,
        "sellable": True,
        "ownerOnly": False,
        "mandatoryFor": [],
        "status": "active",
    },
    {
        "id": "tracking",
        "code": "14-tracking",
        "order": 14,
        "port": 8014,
        "name": "Müştəri Yük İzləmə (track.uyol.app)",
        "shortName": "Yük İzləmə",
        "category": "Əməliyyat",
        "description": "Yük sahibləri (müştərilər) üçün ultra-sadə ictimai yük izləmə saytı (track.uyol.app), 5 mərhələli canlı marşrut, ETA və WhatsApp paylaşım linkləri.",
        "defaultDurationMonths": 1,
        "licensable": True,
        "sellable": True,
        "ownerOnly": False,
        "mandatoryFor": [],
        "status": "active",
    },
    {
        "id": "studio",
        "code": "15-studio",
        "order": 15,
        "port": 8015,
        "name": "Modul Studiyası (No-Code ERP Builder)",
        "shortName": "Modul Studiyası",
        "category": "İdarəetmə & Təhlükəsizlik",
        "description": "Kod yazmadan şirkətin öz ehtiyacına uyğun yeni ERP bölmələri, cədvəllər (sıfırdan və ya Excel yükləyərək), iş tapşırıqları, qrafiklər və rol icazələri yaratmaq üçün 5 mərhələli studiya.",
        "defaultDurationMonths": 1,
        "licensable": True,
        "sellable": True,
        "ownerOnly": False,
        "mandatoryFor": [],
        "status": "active",
    },
]

LICENSED_ERP_SERVICES: list[str] = [s["id"] for s in ERP_SERVICES_MANIFEST]

# Canonical per-service sections (navigation tabs) — Single Source of Truth.
# Default policy: every employee granted access to a service gets ALL sections of that service
# UNLESS the owner explicitly restricts sections in `custom_allowed_sections`.
SERVICE_SECTIONS_CATALOG: dict[str, list[dict[str, str]]] = {
    "admin": [
        {"id": "notifications", "label": "Bildirişlər"},
        {"id": "accounts", "label": "Hesablar & Rollar"},
        {"id": "balance", "label": "Balans"},
        {"id": "services", "label": "Servislər"},
        {"id": "statistics", "label": "Statistika"},
        {"id": "valyuta", "label": "Valyuta"},
        {"id": "logs", "label": "Loglar (Sahib)"},
    ],
    "email": [
        {"id": "inbox", "label": "Poçt Qutusu (Webmail)"},
        {"id": "templates", "label": "Şablonlar & İmza"},
        {"id": "domains", "label": "Domenlər & Poçt Qutuları"},
    ],
    "logistics": [
        {"id": "home", "label": "Əməliyyat Ana Səhifəsi"},
        {"id": "yeni", "label": "Yeni Reys Açmaq"},
        {"id": "reysler", "label": "Reysləri İdarə Etmək"},
        {"id": "tir", "label": "TIR Carnet"},
        {"id": "avtopark", "label": "Avtopark & Sürücülər"},
        {"id": "soraqca", "label": "Lojistika Soraqçaları"},
        {"id": "consolidation", "label": "Yük Birləşdirmə & Dispetçer"},
        {"id": "wms", "label": "Anbar (WMS)"},
        {"id": "expenses", "label": "Tariflər & Əlavə Xərclər"},
    ],
    "documents": [
        {"id": "vault", "label": "UYOL Drive (Qovluqlar & Sənədlər)"},
        {"id": "links", "label": "Cədvəl Bağlantıları"},
    ],
    "telegram": [
        {"id": "chat", "label": "Sürücülər Çatı (Telegram)"},
        {"id": "drivers", "label": "Qoşulmuş Sürücülər"},
        {"id": "settings", "label": "Bot Ayarları"},
    ],
    "tracking": [
        {"id": "cargos", "label": "İzləmə Kodları & Linklər"},
        {"id": "settings", "label": "Müştəri Dəstək Kartı"},
    ],
    "tasks": [
        {"id": "kanban", "label": "Kanban & Tapşırıqlar"},
        {"id": "chat", "label": "Komanda Çatı & Qruplar"},
        {"id": "calendar", "label": "Təqvim"},
        {"id": "reports", "label": "Hesabatlar"},
        {"id": "settings", "label": "Parametrlər"},
    ],
    "finance": [
        {"id": "dashboard", "label": "Maliyyə Paneli"},
        {"id": "trips", "label": "Reys Rentabelliyi (P&L)"},
        {"id": "invoices", "label": "Fakturalar & e-Qaimə"},
        {"id": "company_pnl", "label": "Şirkət P&L & Paylar"},
        {"id": "arap", "label": "Debitor / Kreditor & Akt"},
        {"id": "treasury", "label": "Bank, Kassa & Təqvim"},
        {"id": "fleet", "label": "Avtopark & Sürücü"},
        {"id": "fx1c", "label": "Məzənnə, 1C & Jurnal"},
    ],
    "hr": [
        {"id": "dashboard", "label": "HR İcmal"},
        {"id": "employees", "label": "Əməkdaşlar & Hesablar"},
        {"id": "payroll", "label": "Maaş"},
        {"id": "birthdays", "label": "Ad Günləri (Təqvim)"},
        {"id": "drivers", "label": "Sürücü Sənədləri & Arxiv"},
        {"id": "contracts", "label": "Müqavilələr"},
        {"id": "attendance", "label": "Davamiyyət & AETR"},
        {"id": "leaves", "label": "Məzuniyyət & Ezamiyyət"},
        {"id": "recruitment", "label": "İşə Qəbul & SƏTƏM"},
    ],
    "crm": [
        {"id": "dashboard", "label": "CRM İcmal"},
        {"id": "accounts", "label": "Müştəri Bazası (VÖEN)"},
        {"id": "deals", "label": "Satış Qıfı (Kanban)"},
        {"id": "quotes", "label": "Qiymət Təklifləri"},
        {"id": "inbox", "label": "Sosial Media Inbox"},
        {"id": "campaigns", "label": "Sosial Kampaniyalar"},
        {"id": "activities", "label": "Aktivliklər & SLA"},
    ],
    "legal": [
        {"id": "dashboard", "label": "Hüquq İcmal"},
        {"id": "customs", "label": "Gömrük (DGK)"},
        {"id": "contracts", "label": "Müqavilələr"},
        {"id": "documents", "label": "Sənəd Arxivi & E-İmza"},
        {"id": "templates", "label": "Şablon Studiyası"},
        {"id": "claims", "label": "Yük İddiaları (CMR)"},
        {"id": "damage_signing", "label": "Zərər Aktı & İmza"},
        {"id": "permits", "label": "DOZVOL & İcazələr"},
    ],
    "analytics": [
        {"id": "dashboard", "label": "Əsas Ekran (Fərdiləşdirilən)"},
        {"id": "export", "label": "Excel & PDF İxrac Studiyası"},
        {"id": "explorer", "label": "Bütün Datalar (Cədvəllər)"},
    ],
    "webpage": [
        {"id": "dashboard", "label": "Dashboard"},
        {"id": "sites", "label": "Şablonlar & Səhifələrim"},
        {"id": "builder", "label": "Dizayn Studiyası"},
        {"id": "ai_import", "label": "Şəkil / Figma → Sayt"},
        {"id": "leads", "label": "Gələn Müraciətlər"},
    ],
    "studio": [
        {"id": "modules", "label": "Özəl Bölmələr & Sihirbaz"},
        {"id": "templates", "label": "Hazır Şablonlar"},
    ],
}

for _svc_entry in ERP_SERVICES_MANIFEST:
    _svc_entry["sections"] = SERVICE_SECTIONS_CATALOG.get(_svc_entry["id"], [])


def sanitize_section_overrides(
    raw_sections: Optional[dict[str, Any]],
    allowed_service_ids: set[str],
) -> dict[str, list[str]]:
    """
    Normalizes an employee's per-service section restrictions:
      - Only retains keys for services in `allowed_service_ids` (never `admin`).
      - Filters section IDs to valid IDs in `SERVICE_SECTIONS_CATALOG[svc_id]` in canonical order.
      - If ALL sections of a service are enabled, omits that service key so default-allow applies
        cleanly (including any future sections added to that service).
      - If a strict subset (including empty `[]`) is selected, persists that exact list.
    """
    if not isinstance(raw_sections, dict):
        return {}
    cleaned: dict[str, list[str]] = {}
    for raw_svc, raw_list in raw_sections.items():
        svc_id = str(raw_svc or "").strip().lower()
        if not svc_id or svc_id == "admin" or svc_id not in allowed_service_ids:
            continue
        catalog = SERVICE_SECTIONS_CATALOG.get(svc_id, [])
        if not catalog:
            continue
        if not isinstance(raw_list, list):
            continue
        valid_ids = [item["id"] for item in catalog]
        requested_set = {str(x).strip().lower() for x in raw_list if str(x).strip()}
        ordered_selected = [sid for sid in valid_ids if sid in requested_set]
        # Default policy: all sections enabled -> omit override key
        if len(ordered_selected) == len(valid_ids):
            continue
        cleaned[svc_id] = ordered_selected
    return cleaned


def resolve_allowed_sections(
    *,
    allowed_services: list[str],
    role_code: str,
    custom_allowed_sections: Optional[dict[str, Any]] = None,
    role_allowed_sections: Optional[dict[str, Any]] = None,
) -> dict[str, list[str]]:
    """
    Computes the effective allowed sections map `{ service_id: [section_id, ...] }`:
      - `super_admin` and `owner` ALWAYS receive every section of their allowed services.
      - Employees receive ALL sections by default for any allowed service NOT explicitly restricted
        in `custom_allowed_sections` (or `role_allowed_sections`).
    """
    is_privileged = str(role_code or "").strip().lower() in ("super_admin", "owner")
    custom_map = custom_allowed_sections if isinstance(custom_allowed_sections, dict) else {}
    role_map = role_allowed_sections if isinstance(role_allowed_sections, dict) else {}

    resolved: dict[str, list[str]] = {}
    for svc_id in allowed_services:
        catalog = SERVICE_SECTIONS_CATALOG.get(svc_id, [])
        all_ids = [item["id"] for item in catalog]
        if is_privileged or not all_ids:
            resolved[svc_id] = all_ids
            continue
        if svc_id in custom_map and isinstance(custom_map[svc_id], list):
            req = {str(x).strip().lower() for x in custom_map[svc_id] if str(x).strip()}
            resolved[svc_id] = [sid for sid in all_ids if sid in req]
        elif svc_id in role_map and isinstance(role_map[svc_id], list):
            req = {str(x).strip().lower() for x in role_map[svc_id] if str(x).strip()}
            resolved[svc_id] = [sid for sid in all_ids if sid in req]
        else:
            # Default: ALL sections permitted
            resolved[svc_id] = all_ids
    return resolved

# Business policy constants:
# - admin: owner-only (ERP_BUSINESS_ADMIN / SUPER_ADMIN), never employees, not sellable
# - email: mandatory for EVERYONE, not sellable
# - documents (UYOL Drive): mandatory for EVERYONE, not sellable (RBAC controls what each employee can do)
# - analytics: mandatory for owners (ERP_BUSINESS_ADMIN), assignable to employees
OWNER_ONLY_SERVICES: set[str] = {"admin"}
MANDATORY_FOR_ALL_SERVICES: set[str] = {"email", "documents"}
MANDATORY_FOR_OWNER_SERVICES: set[str] = {"admin", "email", "analytics", "documents"}
NON_SELLABLE_SERVICES: set[str] = {"admin", "email", "documents"}

UNLIMITED_CENTRAL_ROLES: set[str] = {"SUPER_ADMIN", "ERP_ADMIN"}
EMPLOYEE_CENTRAL_ROLES: set[str] = {"ERP_USER", "ERP_DRIVER"}
BUSINESS_ADMIN_CENTRAL_ROLES: set[str] = {"ERP_BUSINESS_ADMIN"}

TENANT_CACHE_TTL_SECONDS = 60.0
TOKEN_CACHE_TTL_SECONDS = 45.0

LICENSE_DENIED_CODE = "SERVICE_LICENSE_EXPIRED_OR_DISABLED"
LICENSE_DENIED_DETAIL = (
    "Bu servis üçün biznesinizin aktiv giriş icazəsi yoxdur və ya 1 aylıq müddəti bitib."
)

# In-memory TTL caches (invalidated instantly by webhook or `/internal/cache/clear-licenses`)
_tenant_license_cache: dict[str, tuple[float, dict[str, Any]]] = {}
_token_identity_cache: dict[str, tuple[float, dict[str, Any]]] = {}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def parse_iso_utc(raw: Any) -> Optional[datetime]:
    """Safely parses an ISO-8601 timestamp (including trailing `Z`) into UTC datetime."""
    if raw is None:
        return None
    if isinstance(raw, datetime):
        return raw.replace(tzinfo=timezone.utc) if raw.tzinfo is None else raw.astimezone(timezone.utc)
    s = str(raw).strip()
    if not s:
        return None
    if s.endswith("Z") or s.endswith("z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def extract_role_names_and_tenant(account: dict[str, Any]) -> tuple[set[str], str]:
    """Extracts uppercase central role names and tenantId from an `accounts.uyol.app` account object."""
    role_names: set[str] = set()
    tenant_id = ""
    raw_roles = account.get("roles") or []
    for item in raw_roles:
        if isinstance(item, dict):
            r_name = str(item.get("role") or item.get("roleName") or item.get("role_name") or "").strip().upper()
            t_id = str(item.get("tenantId") or item.get("tenant_id") or "").strip()
            if r_name:
                role_names.add(r_name)
            if t_id and not tenant_id:
                tenant_id = t_id
        elif isinstance(item, str) and item.strip():
            role_names.add(item.strip().upper())

    meta = account.get("metadata") or account.get("metadata_json") or {}
    if isinstance(meta, dict) and not tenant_id:
        tenant_id = str(meta.get("tenantId") or meta.get("tenant_id") or "").strip()
    return role_names, tenant_id


def invalidate_license_cache(tenant_id: Optional[str] = None, uid: Optional[str] = None) -> dict[str, int]:
    """Clears tenant and/or token verification caches immediately (called on webhook `account.updated`)."""
    cleared_tenants = 0
    cleared_tokens = 0

    if tenant_id:
        if _tenant_license_cache.pop(tenant_id.strip(), None) is not None:
            cleared_tenants += 1
        # Evict any cached token identities belonging to this tenant
        to_del = [
            k
            for k, (_ts, payload) in _token_identity_cache.items()
            if (payload.get("tenant_id") or "") == tenant_id.strip()
        ]
        for k in to_del:
            _token_identity_cache.pop(k, None)
            cleared_tokens += 1
    elif uid:
        to_del = [
            k
            for k, (_ts, payload) in _token_identity_cache.items()
            if (payload.get("uid") or "") == uid.strip()
        ]
        for k in to_del:
            _token_identity_cache.pop(k, None)
            cleared_tokens += 1
        # If updated account was a business admin, clear tenant cache too
        _tenant_license_cache.clear()
        cleared_tenants = -1
    else:
        cleared_tenants = len(_tenant_license_cache)
        cleared_tokens = len(_token_identity_cache)
        _tenant_license_cache.clear()
        _token_identity_cache.clear()

    return {"cleared_tenants": cleared_tenants, "cleared_tokens": cleared_tokens}


def _central_api_url() -> str:
    return (os.getenv("CENTRAL_ACCOUNT_API_URL") or "https://accounts.uyol.app").strip().rstrip("/")


def _central_service_key() -> str:
    return (os.getenv("CENTRAL_ACCOUNT_SERVICE_KEY") or "").strip()


def _admin_service_url() -> str:
    return (os.getenv("ADMIN_SERVICE_URL") or "http://127.0.0.1:8000").strip().rstrip("/")


def _internal_sync_secret() -> str:
    return (os.getenv("INTERNAL_SYNC_SECRET") or "uyol-internal-sync-change-in-prod").strip()


async def fetch_tenant_business_admin_metadata(tenant_id: str, *, force_refresh: bool = False) -> dict[str, Any]:
    """
    Fetches `ERP_BUSINESS_ADMIN` metadata for `tenant_id` from `accounts.uyol.app`
    using `X-Service-Key` and caches it for 60 seconds.
    """
    tid = (tenant_id or "").strip()
    if not tid:
        return {}

    now_mono = time.monotonic()
    if not force_refresh and tid in _tenant_license_cache:
        expires_mono, cached = _tenant_license_cache[tid]
        if now_mono < expires_mono:
            return cached

    service_key = _central_service_key()
    if not service_key:
        return {}

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(
                f"{_central_api_url()}/api/v1/admin/accounts",
                headers={"X-Service-Key": service_key},
                params={
                    "systemCode": "ERP",
                    "role": "ERP_BUSINESS_ADMIN",
                    "tenantId": tid,
                    "limit": 1,
                },
            )
        if resp.status_code >= 400:
            return {}
        data = resp.json()
        items = data.get("accounts") or data.get("items") or (data if isinstance(data, list) else [])
        if not items or not isinstance(items[0], dict):
            return {}
        meta = items[0].get("metadata") or items[0].get("metadata_json") or {}
        if not isinstance(meta, dict):
            meta = {}
        _tenant_license_cache[tid] = (now_mono + TENANT_CACHE_TTL_SECONDS, meta)
        return meta
    except Exception:
        return {}


def evaluate_service_licenses(
    *,
    roles: set[str] | list[str],
    metadata: Optional[dict[str, Any]] = None,
    tenant_metadata: Optional[dict[str, Any]] = None,
    employee_allowed_services: Optional[list[str]] = None,
    service_ids: Optional[list[str]] = None,
    now: Optional[datetime] = None,
) -> dict[str, Any]:
    """
    Pure, deterministic real-time license evaluation.
    Always checks `parse_iso_utc(expiresAt) > now` in real time.

    Returns:
      {
        "unlimited": bool,
        "allowed_services": list[str],           # final allowed (intersected for ERP_USER/ERP_DRIVER)
        "business_active_services": list[str],   # tenant active non-expired services
        "service_licenses": {
          "<svc_id>": {
            "serviceId": str,
            "enabled": bool,
            "grantedAt": str | None,
            "expiresAt": str | None,
            "daysLeft": int | None,
            "expired": bool,
            "active": bool,
          }
        }
      }
    """
    now_dt = now or utcnow()
    all_svcs = list(service_ids or LICENSED_ERP_SERVICES)
    role_set = {str(r).strip().upper() for r in (roles or []) if str(r).strip()}

    # 1. Role exception: SUPER_ADMIN & ERP_ADMIN always have all services open
    if role_set & UNLIMITED_CENTRAL_ROLES:
        lic_map = {
            sid: {
                "serviceId": sid,
                "enabled": True,
                "grantedAt": None,
                "expiresAt": None,
                "daysLeft": None,
                "expired": False,
                "active": True,
            }
            for sid in all_svcs
        }
        return {
            "unlimited": True,
            "allowed_services": list(all_svcs),
            "business_active_services": list(all_svcs),
            "service_licenses": lic_map,
        }

    own_meta = metadata if isinstance(metadata, dict) else {}
    t_meta = tenant_metadata if isinstance(tenant_metadata, dict) else {}

    is_employee = bool(role_set & EMPLOYEE_CENTRAL_ROLES) and not bool(role_set & BUSINESS_ADMIN_CENTRAL_ROLES)

    # 2. Pick serviceLicenses (for ERP_USER/ERP_DRIVER, fallback to tenant's ERP_BUSINESS_ADMIN metadata when own is empty)
    own_lics = own_meta.get("serviceLicenses")
    tenant_lics = t_meta.get("serviceLicenses")

    effective_lics: Optional[dict[str, Any]] = None
    if isinstance(own_lics, dict) and len(own_lics) > 0:
        effective_lics = own_lics
    elif is_employee and isinstance(tenant_lics, dict) and len(tenant_lics) > 0:
        effective_lics = tenant_lics

    # Fallback allowedServices (only when serviceLicenses is completely absent)
    effective_fallback_allowed: Optional[list[str]] = None
    if effective_lics is None:
        own_allowed = own_meta.get("allowedServices")
        tenant_allowed = t_meta.get("allowedServices")
        if isinstance(own_allowed, list) and len(own_allowed) > 0:
            effective_fallback_allowed = [str(x).strip().lower() for x in own_allowed if str(x).strip()]
        elif is_employee and isinstance(tenant_allowed, list) and len(tenant_allowed) > 0:
            effective_fallback_allowed = [str(x).strip().lower() for x in tenant_allowed if str(x).strip()]

    # 3. Evaluate each ERP service + enforce mandatory/owner-only core rules:
    #    - `admin`: ALWAYS active for owner (ERP_BUSINESS_ADMIN), NEVER active for employees (ERP_USER/ERP_DRIVER)
    #    - `email`: ALWAYS active (mandatory) for EVERYONE
    #    - `analytics`: ALWAYS active (mandatory) for owner; assignable by owner to employees
    lic_map: dict[str, dict[str, Any]] = {}
    business_active: list[str] = []

    for sid in all_svcs:
        is_owner_only = sid in OWNER_ONLY_SERVICES
        is_mandatory_all = sid in MANDATORY_FOR_ALL_SERVICES
        is_mandatory_owner = sid in MANDATORY_FOR_OWNER_SERVICES

        if is_owner_only and is_employee:
            # Multi-Admin support: allow `admin` service for delegated company admins
            # ONLY when `admin` is explicitly present in their role/custom `employee_allowed_services`.
            emp_set_check = {
                str(x).strip().lower() for x in (employee_allowed_services or []) if str(x).strip()
            }
            if "admin" in emp_set_check:
                lic_map[sid] = {
                    "serviceId": sid,
                    "enabled": True,
                    "grantedAt": None,
                    "expiresAt": None,
                    "daysLeft": None,
                    "expired": False,
                    "active": True,
                    "mandatory": False,
                    "ownerOnly": False,
                }
                business_active.append(sid)
                continue
            lic_map[sid] = {
                "serviceId": sid,
                "enabled": False,
                "grantedAt": None,
                "expiresAt": None,
                "daysLeft": 0,
                "expired": False,
                "active": False,
                "mandatory": False,
                "ownerOnly": True,
            }
            continue

        if is_mandatory_all or (is_mandatory_owner and not is_employee):
            lic_map[sid] = {
                "serviceId": sid,
                "enabled": True,
                "grantedAt": None,
                "expiresAt": None,
                "daysLeft": None,
                "expired": False,
                "active": True,
                "mandatory": True,
                "ownerOnly": is_owner_only,
            }
            business_active.append(sid)
            continue

        # For employees checking `analytics` (mandatory for owner -> active at business level, assignable to employee)
        if is_mandatory_owner and is_employee and not is_owner_only:
            lic_map[sid] = {
                "serviceId": sid,
                "enabled": True,
                "grantedAt": None,
                "expiresAt": None,
                "daysLeft": None,
                "expired": False,
                "active": True,
                "mandatory": False,
                "ownerOnly": False,
            }
            business_active.append(sid)
            continue

        if effective_lics is not None:
            entry = effective_lics.get(sid)
            if sid == "logistics":
                road_entry = effective_lics.get("road")
                if isinstance(road_entry, dict) and road_entry.get("enabled"):
                    if not (isinstance(entry, dict) and entry.get("enabled")):
                        entry = road_entry
            elif sid == "tracking" and entry is None:
                # Backward-compatible: if `tracking` is not explicitly configured yet,
                # inherit active license from `logistics` (or `road`) so logistics businesses see it immediately.
                log_entry = effective_lics.get("logistics") or effective_lics.get("road")
                if isinstance(log_entry, dict) and log_entry.get("enabled"):
                    entry = log_entry
            if isinstance(entry, dict):
                enabled = bool(entry.get("enabled", False))
                granted_at = entry.get("grantedAt")
                expires_at = entry.get("expiresAt")
                exp_dt = parse_iso_utc(expires_at)
                if exp_dt is not None:
                    diff_sec = (exp_dt - now_dt).total_seconds()
                    expired = diff_sec <= 0
                    days_left = max(0, math.ceil(diff_sec / 86400.0)) if diff_sec > 0 else 0
                else:
                    # Without a valid future expiresAt, license is NOT active!
                    expired = True
                    days_left = 0
                active = bool(enabled and not expired)
            else:
                enabled = False
                granted_at = None
                expires_at = None
                days_left = 0
                expired = False
                active = False
        elif effective_fallback_allowed is not None:
            enabled = sid in effective_fallback_allowed
            granted_at = None
            expires_at = None
            days_left = None
            expired = False
            active = enabled
        else:
            # Neither serviceLicenses nor allowedServices present -> deny non-mandatory services
            enabled = False
            granted_at = None
            expires_at = None
            days_left = 0
            expired = False
            active = False

        lic_map[sid] = {
            "serviceId": sid,
            "enabled": enabled,
            "grantedAt": granted_at,
            "expiresAt": expires_at,
            "daysLeft": days_left,
            "expired": expired,
            "active": active,
            "mandatory": False,
            "ownerOnly": is_owner_only,
        }
        if active:
            business_active.append(sid)

    # 4. Employee intersection rule:
    #    - `email` (MANDATORY_FOR_ALL_SERVICES) is ALWAYS included for employees
    #    - `admin` (OWNER_ONLY_SERVICES) is NEVER included for employees
    #    - other services: business_active ∩ employee_role_or_custom_services
    if is_employee:
        if employee_allowed_services is not None:
            emp_set = {
                str(s).strip().lower()
                for s in employee_allowed_services
                if str(s).strip() and str(s).strip().lower() not in OWNER_ONLY_SERVICES
            }
            final_allowed = [
                sid
                for sid in business_active
                if sid not in OWNER_ONLY_SERVICES and (sid in MANDATORY_FOR_ALL_SERVICES or sid in emp_set)
            ]
        else:
            final_allowed = [sid for sid in business_active if sid not in OWNER_ONLY_SERVICES]
    else:
        final_allowed = list(business_active)

    return {
        "unlimited": False,
        "allowed_services": final_allowed,
        "business_active_services": business_active,
        "service_licenses": lic_map,
    }


async def evaluate_account_licenses_async(
    *,
    account: dict[str, Any],
    employee_allowed_services: Optional[list[str]] = None,
    service_ids: Optional[list[str]] = None,
    now: Optional[datetime] = None,
) -> dict[str, Any]:
    """
    Async wrapper that automatically resolves tenant `ERP_BUSINESS_ADMIN` licenses from
    `accounts.uyol.app` (60s cache) when an `ERP_USER` / `ERP_DRIVER` lacks own `serviceLicenses`.
    """
    roles, tenant_id = extract_role_names_and_tenant(account)
    meta = account.get("metadata") or account.get("metadata_json") or {}
    if not isinstance(meta, dict):
        meta = {}

    tenant_meta: Optional[dict[str, Any]] = None
    is_employee = bool(roles & EMPLOYEE_CENTRAL_ROLES) and not bool(roles & BUSINESS_ADMIN_CENTRAL_ROLES)
    own_lics = meta.get("serviceLicenses")
    if is_employee and not (isinstance(own_lics, dict) and len(own_lics) > 0) and tenant_id:
        tenant_meta = await fetch_tenant_business_admin_metadata(tenant_id)

    return evaluate_service_licenses(
        roles=roles,
        metadata=meta,
        tenant_metadata=tenant_meta,
        employee_allowed_services=employee_allowed_services,
        service_ids=service_ids,
        now=now,
    )


async def _verify_token_identity(raw_token: str) -> Optional[dict[str, Any]]:
    """
    Resolves a Bearer token into cached identity + raw license metadata (TTL 45s):
      - If token looks like a JWT (3 dot-separated parts): verifies directly via
        `POST https://accounts.uyol.app/api/v1/auth/verify`.
      - Otherwise (opaque ERP session token from 00-admin): resolves via
        `GET {ADMIN_SERVICE_URL}/api/v1/auth/internal/entitlement` (with fallback to accounts.uyol.app).

    NOTE: Only the raw account metadata/roles are cached for 45s; `expiresAt > utcnow()`
    is ALWAYS checked in real time on every request!
    """
    tok = (raw_token or "").strip()
    if not tok:
        return None

    cache_key = hashlib.sha256(tok.encode("utf-8")).hexdigest()
    now_mono = time.monotonic()
    cached_entry = _token_identity_cache.get(cache_key)
    if cached_entry and now_mono < cached_entry[0]:
        return cached_entry[1]

    identity: Optional[dict[str, Any]] = None

    # Path A: Direct accounts.uyol.app JWT (e.g. header.payload.signature)
    if tok.count(".") == 2:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{_central_api_url()}/api/v1/auth/verify",
                    headers={"Authorization": f"Bearer {tok}"},
                    json={"token": tok},
                )
            if resp.status_code < 400:
                data = resp.json()
                account = data.get("account") if isinstance(data.get("account"), dict) else data
                if isinstance(account, dict) and (account.get("uid") or account.get("email") or account.get("roles") is not None):
                    roles, tid = extract_role_names_and_tenant(account)
                    full_name = (
                        str(account.get("fullName") or "").strip()
                        or f"{account.get('firstName', '')} {account.get('lastName', '')}".strip()
                        or str(account.get("username") or account.get("email") or "").strip()
                    )
                    identity = {
                        "uid": str(account.get("uid") or ""),
                        "email": str(account.get("email") or ""),
                        "full_name": full_name,
                        "role_code": sorted(roles)[0] if roles else "user",
                        "is_owner_or_super": bool(roles & (UNLIMITED_CENTRAL_ROLES | BUSINESS_ADMIN_CENTRAL_ROLES)),
                        "action_permissions": [],
                        "tenant_id": tid,
                        "roles": list(roles),
                        "account": account,
                        "employee_allowed_services": None,
                    }
        except Exception:
            identity = None

    # Path B: Opaque ERP session token -> ask 00-admin `/api/v1/auth/internal/entitlement`
    if identity is None:
        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                resp = await client.get(
                    f"{_admin_service_url()}/api/v1/auth/internal/entitlement",
                    headers={
                        "Authorization": f"Bearer {tok}",
                        "X-Internal-Sync-Secret": _internal_sync_secret(),
                    },
                )
            if resp.status_code < 400:
                data = resp.json()
                identity = {
                    "uid": str(data.get("uid") or ""),
                    "email": str(data.get("email") or ""),
                    "full_name": str(data.get("full_name") or data.get("email") or ""),
                    "role_code": str(data.get("role_code") or ((data.get("roles") or ["user"])[0])),
                    "is_owner_or_super": bool(data.get("is_owner_or_super", False)),
                    "action_permissions": list(data.get("action_permissions") or []),
                    "tenant_id": str(data.get("tenant_id") or ""),
                    "roles": list(data.get("roles") or []),
                    "account": data.get("account") or {
                        "uid": data.get("uid") or "",
                        "email": data.get("email") or "",
                        "roles": [{"role": r, "tenantId": data.get("tenant_id") or ""} for r in (data.get("roles") or [])],
                        "metadata": data.get("metadata") or {},
                    },
                    "employee_allowed_services": data.get("employee_allowed_services"),
                }
        except Exception:
            identity = None

    if identity is not None:
        _token_identity_cache[cache_key] = (now_mono + TOKEN_CACHE_TTL_SECONDS, identity)
    return identity


async def check_service_license_for_token(service_id: str, raw_token: str) -> tuple[bool, Optional[dict[str, Any]]]:
    """
    Verifies the token and checks real-time `service_id` entitlement (`expiresAt > utcnow()`).
    Returns `(True, evaluation)` if permitted, or `(False, error_payload)` if denied (403).
    """
    identity = await _verify_token_identity(raw_token)
    if identity is None:
        return False, {
            "status_code": 401,
            "body": {"detail": "Etibarsız və ya vaxtı bitmiş giriş tokeni."},
        }

    account = identity.get("account") or {}
    emp_services = identity.get("employee_allowed_services")
    eval_res = await evaluate_account_licenses_async(
        account=account,
        employee_allowed_services=emp_services,
        now=utcnow(),  # ALWAYS real-time check against current UTC time!
    )

    if eval_res["unlimited"]:
        return True, eval_res

    sid = service_id.strip().lower()
    if sid in eval_res["allowed_services"]:
        return True, eval_res

    lic_info = eval_res["service_licenses"].get(sid) or {}
    return False, {
        "status_code": 403,
        "body": {
            "code": LICENSE_DENIED_CODE,
            "service": sid,
            "expiresAt": lic_info.get("expiresAt"),
            "detail": LICENSE_DENIED_DETAIL,
        },
    }


def require_service_license(service_id: str) -> Callable:
    """FastAPI Dependency: `Depends(require_service_license("finance"))`."""

    async def _dependency(authorization: Optional[str] = Header(default=None)) -> dict[str, Any]:
        if not authorization or not authorization.lower().startswith("bearer "):
            raise HTTPException(status_code=401, detail="Giriş tələb olunur (Bearer token yoxdur).")
        raw_token = authorization.split(" ", 1)[1].strip()
        ok, payload = await check_service_license_for_token(service_id, raw_token)
        if not ok:
            status_code = (payload or {}).get("status_code", 403)
            body = (payload or {}).get("body") or {"detail": LICENSE_DENIED_DETAIL}
            raise HTTPException(status_code=status_code, detail=body)
        return payload or {}

    return _dependency


class ServiceLicenseMiddleware(BaseHTTPMiddleware):
    """
    Real-time service license enforcement middleware for every ERP microservice.
    - Exempts health, docs, CORS preflight, webhooks, internal sync, and explicit public paths.
    - Whenever an `Authorization: Bearer <token>` is present on any protected route,
      verifies the token & evaluates `expiresAt > utcnow()` in real time, returning exact
      HTTP 403 JSON `{code: "SERVICE_LICENSE_EXPIRED_OR_DISABLED", service, expiresAt, detail}`.
    - If `REQUIRE_LICENSE_AUTH=true` is set in env, unauthenticated requests without valid
      `X-Internal-Sync-Secret` are rejected with HTTP 401.
    """

    DEFAULT_EXEMPT_PREFIXES = (
        "/health",
        "/docs",
        "/redoc",
        "/openapi.json",
        "/internal/",
        "/api/v1/webhooks/",
    )

    def __init__(self, app, service_id: str, exempt_prefixes: tuple[str, ...] = ()):
        super().__init__(app)
        self.service_id = service_id.strip().lower()
        self.exempt_prefixes = self.DEFAULT_EXEMPT_PREFIXES + tuple(exempt_prefixes)

    async def dispatch(self, request: Request, call_next):
        if request.method.upper() == "OPTIONS":
            return await call_next(request)

        path = request.url.path or "/"
        for prefix in self.exempt_prefixes:
            if path == prefix or path.startswith(prefix):
                return await call_next(request)

        # Allow trusted internal microservice-to-microservice calls with matching secret
        sync_hdr = (request.headers.get("x-internal-sync-secret") or "").strip()
        if sync_hdr and sync_hdr == _internal_sync_secret():
            return await call_next(request)

        auth_hdr = (request.headers.get("authorization") or "").strip()
        if auth_hdr.lower().startswith("bearer "):
            raw_token = auth_hdr.split(" ", 1)[1].strip()
            ident = await _verify_token_identity(raw_token)
            if ident:
                request.state.audit_actor = {
                    "tenant_id": str(ident.get("tenant_id") or ""),
                    "actor_name": str(ident.get("full_name") or ident.get("email") or "İstifadəçi")[:120],
                    "actor_email": str(ident.get("email") or "")[:180],
                    "actor_role": str(ident.get("role_code") or "user")[:40],
                }
            ok, payload = await check_service_license_for_token(self.service_id, raw_token)
            if not ok:
                status_code = (payload or {}).get("status_code", 403)
                body = (payload or {}).get("body") or {"detail": LICENSE_DENIED_DETAIL}
                return JSONResponse(status_code=status_code, content=body)
            request.state.service_entitlement = payload
            return await call_next(request)

        # No Bearer token provided: enforce 401 only when strict mode is enabled via env
        if (os.getenv("REQUIRE_LICENSE_AUTH") or "").strip().lower() in ("1", "true", "yes"):
            return JSONResponse(
                status_code=401,
                content={"detail": "Giriş tələb olunur (Authorization: Bearer token yoxdur)."},
            )
        return await call_next(request)


def attach_service_license_guard(
    app: FastAPI,
    service_id: str,
    *,
    exempt_prefixes: tuple[str, ...] = (),
    attach_audit: bool = True,
) -> None:
    """
    Attaches `ServiceLicenseMiddleware`, universal `AuditTrailMiddleware` (for sibling services),
    AND an internal cache-invalidation route (`POST /internal/cache/clear-licenses`) to any UYOL FastAPI microservice.
    """
    if attach_audit and service_id.strip().lower() != "admin":
        from uyol_sdk.audit_middleware import attach_universal_audit_middleware

        attach_universal_audit_middleware(app, service_id)

    app.add_middleware(
        ServiceLicenseMiddleware,
        service_id=service_id,
        exempt_prefixes=exempt_prefixes,
    )

    @app.post("/internal/cache/clear-licenses", include_in_schema=False)
    async def _clear_service_license_cache(
        request: Request,
        x_internal_sync_secret: Optional[str] = Header(default=None),
    ):
        if (x_internal_sync_secret or "").strip() != _internal_sync_secret():
            raise HTTPException(status_code=403, detail="Forbidden")
        try:
            body = await request.json()
        except Exception:
            body = {}
        stats = invalidate_license_cache(
            tenant_id=body.get("tenant_id") if isinstance(body, dict) else None,
            uid=body.get("uid") if isinstance(body, dict) else None,
        )
        return {"ok": True, "service": service_id, **stats}
