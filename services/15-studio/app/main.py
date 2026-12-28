from __future__ import annotations

import csv
import io
import json
import re
import sys
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Optional

REPO_ROOT = Path(__file__).resolve().parents[3]
SHARED_DIR = REPO_ROOT / "shared"
if str(SHARED_DIR) not in sys.path:
    sys.path.insert(0, str(SHARED_DIR))

import httpx
import openpyxl
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import engine, get_db, init_db
from app.models import StudioModule, StudioModuleRolePermission, StudioRow, StudioTable
from uyol_sdk.audit_middleware import attach_universal_audit_middleware
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.service_licenses import _verify_token_identity, attach_service_license_guard

MANDATORY_ADMIN_ROLES = ("super_admin", "owner", "company_admin")

DEFAULT_STATUS_OPTIONS: list[dict[str, Any]] = [
    {
        "key": "pending",
        "label": "Gözləyir",
        "color": "#F59E0B",
        "show_as_task": True,
        "next_key": "in_progress",
        "next_label": "İcraya götür",
    },
    {
        "key": "in_progress",
        "label": "İcradadır",
        "color": "#0284C7",
        "show_as_task": True,
        "next_key": "done",
        "next_label": "Tamamla",
    },
    {
        "key": "done",
        "label": "Tamamlandı",
        "color": "#10B981",
        "show_as_task": False,
        "next_key": "",
        "next_label": "",
    },
]

MODULE_TEMPLATES: list[dict[str, Any]] = [
    {
        "id": "fleet_repair",
        "name": "Avto Təmir & Texniki Xidmət",
        "description": "Nəqliyyat vasitələrinin planlı texniki baxışı, təmir sifarişləri və servis xərcləri.",
        "icon": "Wrench",
        "color": "#F59E0B",
        "nav_group": "custom",
        "table_name": "Təmir Sifarişləri",
        "columns": [
            {"key": "vehicle_plate", "label": "Maşın №", "type": "text", "required": True},
            {"key": "service_center", "label": "Servis Mərkəzi", "type": "text", "required": True},
            {"key": "issue_desc", "label": "Nasazlıq / İş Təsviri", "type": "text", "required": True},
            {"key": "repair_date", "label": "Tarix", "type": "date", "required": False},
            {"key": "cost_azn", "label": "Xərc (AZN)", "type": "number", "required": False},
            {"key": "status", "label": "Status", "type": "select", "options": ["Gözləyir", "İcradadır", "Tamamlandı"]},
        ],
        "status_column_key": "status",
        "analytics_config": {"sum_column": "cost_azn", "group_column": "status"},
    },
    {
        "id": "office_inventory",
        "name": "Ofis & Anbar İnventarı",
        "description": "Avadanlıq, kompüter, skaner və əsas vəsaitlərin təhkim edilməsi və say uçotu.",
        "icon": "Package",
        "color": "#0284C7",
        "nav_group": "custom",
        "table_name": "İnventar Siyahısı",
        "columns": [
            {"key": "asset_code", "label": "İnventar №", "type": "text", "required": True},
            {"key": "item_name", "label": "Avadanlıq Adı", "type": "text", "required": True},
            {"key": "category", "label": "Kateqoriya", "type": "select", "options": ["IT", "Mebel", "Anbar", "Digər"]},
            {"key": "assigned_to", "label": "Təhkim Edilən Şəxs", "type": "text", "required": False},
            {"key": "purchase_date", "label": "Alınma Tarixi", "type": "date", "required": False},
            {"key": "value_azn", "label": "Dəyər (AZN)", "type": "number", "required": False},
            {"key": "status", "label": "Status", "type": "select", "options": ["Gözləyir", "İstifadədə", "Təmirdə", "Silinib"]},
        ],
        "status_column_key": "status",
        "analytics_config": {"sum_column": "value_azn", "group_column": "category"},
    },
    {
        "id": "procurement",
        "name": "Təchizat & Satınalma Sifarişləri",
        "description": "Daxili alış tələbləri, təchizatçı təklifləri, təsdiq axını və ödəniş izləməsi.",
        "icon": "ShoppingCart",
        "color": "#10B981",
        "nav_group": "custom",
        "table_name": "Satınalma Tələbləri",
        "columns": [
            {"key": "request_no", "label": "Tələb №", "type": "text", "required": True},
            {"key": "supplier", "label": "Təchizatçı", "type": "text", "required": True},
            {"key": "item_desc", "label": "Məhsul / Xidmət", "type": "text", "required": True},
            {"key": "quantity", "label": "Say", "type": "number", "required": False},
            {"key": "total_azn", "label": "Cəmi Məbləğ (AZN)", "type": "number", "required": True},
            {"key": "due_date", "label": "Son Tarix", "type": "date", "required": False},
            {"key": "status", "label": "Status", "type": "select", "options": ["Gözləyir", "Təsdiqlənib", "Sifariş verilib", "Tamamlandı"]},
        ],
        "status_column_key": "status",
        "analytics_config": {"sum_column": "total_azn", "group_column": "status"},
    },
    {
        "id": "fuel_cards",
        "name": "Yanacaq Kartları & Limit İzləmə",
        "description": "Sürücülərə verilən yanacaq kartları, aylıq limitlər və faktiki sərfiyyat qeydiyyatı.",
        "icon": "Fuel",
        "color": "#8B5CF6",
        "nav_group": "custom",
        "table_name": "Yanacaq Kartları",
        "columns": [
            {"key": "card_no", "label": "Kart №", "type": "text", "required": True},
            {"key": "driver_name", "label": "Sürücü", "type": "text", "required": True},
            {"key": "vehicle_plate", "label": "Maşın №", "type": "text", "required": False},
            {"key": "monthly_limit_azn", "label": "Aylıq Limit (AZN)", "type": "number", "required": False},
            {"key": "spent_azn", "label": "Xərclənən (AZN)", "type": "number", "required": False},
            {"key": "status", "label": "Status", "type": "select", "options": ["Aktiv", "Limit dolub", "Bloklanıb"]},
        ],
        "status_column_key": "status",
        "analytics_config": {"sum_column": "spent_azn", "group_column": "status"},
    },
    {
        "id": "partner_tariffs",
        "name": "Partnyor & Agent Tarif Cədvəli",
        "description": "Xarici agentlərin və subpodratçıların marşrut üzrə aktual qiymət siyahısı.",
        "icon": "Globe2",
        "color": "#EC4899",
        "nav_group": "custom",
        "table_name": "Partnyor Tarifləri",
        "columns": [
            {"key": "partner_name", "label": "Partnyor / Agent", "type": "text", "required": True},
            {"key": "route", "label": "Marşrut", "type": "text", "required": True},
            {"key": "transport_type", "label": "Nəqliyyat Növü", "type": "select", "options": ["TIR (FTL)", "Konteyner", "Hava", "Dəmiryol"]},
            {"key": "price_usd", "label": "Qiymət (USD)", "type": "number", "required": True},
            {"key": "valid_until", "label": "Etibarlıdır", "type": "date", "required": False},
            {"key": "status", "label": "Status", "type": "select", "options": ["Aktiv", "Yenilənməli", "Arxiv"]},
        ],
        "status_column_key": "status",
        "analytics_config": {"sum_column": "price_usd", "group_column": "transport_type"},
    },
]


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _slugify(raw: str) -> str:
    tr = {
        "ə": "e", "ö": "o", "ü": "u", "ğ": "g", "ş": "s", "ç": "c", "ı": "i",
        "Ə": "e", "Ö": "o", "Ü": "u", "Ğ": "g", "Ş": "s", "Ç": "c", "İ": "i",
    }
    s = "".join(tr.get(ch, ch) for ch in (raw or "").strip().lower())
    s = re.sub(r"[^a-z0-9]+", "_", s).strip("_")
    return s[:64] or "col"


def _is_privileged(actor: dict[str, Any]) -> bool:
    rc = (actor.get("role_code") or "").lower()
    if rc in MANDATORY_ADMIN_ROLES:
        return True
    roles = [str(r).upper() for r in (actor.get("central_roles") or [])]
    return any(r in ("SUPER_ADMIN", "ERP_ADMIN", "ERP_BUSINESS_ADMIN") for r in roles)


async def _resolve_actor(
    request: Request,
    authorization: Optional[str] = None,
    x_internal_sync_secret: Optional[str] = None,
    x_tenant_id: Optional[str] = None,
) -> dict[str, Any]:
    if x_internal_sync_secret and x_internal_sync_secret == config.internal_sync_secret:
        return {
            "tenant_id": (x_tenant_id or config.default_tenant_id).strip() or config.default_tenant_id,
            "user_id": "internal",
            "full_name": "UYOL Sistem",
            "email": "system@uyol.app",
            "role_code": "owner",
            "central_roles": ["ERP_BUSINESS_ADMIN"],
            "action_permissions": ["*"],
        }

    raw_auth = authorization or request.headers.get("Authorization") or ""
    tok = raw_auth.replace("Bearer ", "").strip() if raw_auth.lower().startswith("bearer ") else raw_auth.strip()

    if tok:
        # 1. Verify against 00-admin /api/v1/auth/me for full ERP tenant_id, role_code, action_permissions
        try:
            async with httpx.AsyncClient(timeout=4.0) as client:
                r = await client.get(
                    f"{config.admin_service_url.rstrip('/')}/api/v1/auth/me",
                    headers={"Authorization": f"Bearer {tok}"},
                )
                if r.status_code == 200:
                    me = r.json() or {}
                    u = me.get("user") or me
                    return {
                        "tenant_id": u.get("tenant_id") or config.default_tenant_id,
                        "user_id": u.get("id") or "",
                        "full_name": u.get("full_name") or u.get("email") or "İstifadəçi",
                        "email": u.get("email") or "",
                        "role_code": (u.get("role_code") or "employee").lower(),
                        "central_roles": [u.get("central_erp_role")] if u.get("central_erp_role") else [],
                        "action_permissions": list(u.get("action_permissions") or []),
                    }
        except Exception:
            pass

        # 2. Fallback to shared token identity verifier
        try:
            ident = await _verify_token_identity(tok)
            if ident and ident.get("ok"):
                return {
                    "tenant_id": ident.get("tenant_id") or config.default_tenant_id,
                    "user_id": ident.get("uid") or "",
                    "full_name": ident.get("full_name") or ident.get("email") or "İstifadəçi",
                    "email": ident.get("email") or "",
                    "role_code": (ident.get("role_code") or "owner").lower(),
                    "central_roles": list(ident.get("roles") or []),
                    "action_permissions": list(ident.get("action_permissions") or []),
                }
        except Exception:
            pass

    if config.app_env == "dev":
        return {
            "tenant_id": (x_tenant_id or config.default_tenant_id).strip() or config.default_tenant_id,
            "user_id": "dev-owner",
            "full_name": "Dev Sahibkar",
            "email": "owner@uyol.app",
            "role_code": "owner",
            "central_roles": ["ERP_BUSINESS_ADMIN"],
            "action_permissions": ["*"],
        }
    raise HTTPException(status_code=401, detail="Sessiya tapılmadı və ya vaxtı bitib.")


def _has_action_perm(actor: dict[str, Any], perm_key: str) -> bool:
    if _is_privileged(actor):
        return True
    perms = actor.get("action_permissions") or []
    return "*" in perms or perm_key in perms


def _require_action_perm(actor: dict[str, Any], perm_key: str, msg: str) -> None:
    if not _has_action_perm(actor, perm_key):
        raise HTTPException(status_code=403, detail=msg)


def _infer_col_type(values: list[Any]) -> str:
    non_empty = [v for v in values if v is not None and str(v).strip() != ""]
    if not non_empty:
        return "text"
    sample = non_empty[:40]
    if all(isinstance(v, bool) or str(v).strip().lower() in ("true", "false", "bəli", "xeyr") for v in sample):
        return "boolean"
    num_hits = 0
    date_hits = 0
    for v in sample:
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            num_hits += 1
        elif isinstance(v, (date, datetime)):
            date_hits += 1
        else:
            s = str(v).strip()
            if re.fullmatch(r"-?\d+(?:[.,]\d+)?", s):
                num_hits += 1
            elif re.fullmatch(r"\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?", s) or re.fullmatch(r"\d{2}\.\d{2}\.\d{4}", s):
                date_hits += 1
    if num_hits >= max(1, int(len(sample) * 0.8)):
        return "number"
    if date_hits >= max(1, int(len(sample) * 0.8)):
        return "date"
    distinct = {str(v).strip() for v in sample}
    if 2 <= len(distinct) <= 8 and len(sample) >= 4 and all(len(x) <= 32 for x in distinct):
        return "select"
    return "text"


def _cell_to_json(val: Any) -> Any:
    if val is None:
        return ""
    if isinstance(val, datetime):
        return val.strftime("%Y-%m-%d %H:%M")
    if isinstance(val, date):
        return val.isoformat()
    if isinstance(val, (int, float, bool)):
        return val
    return str(val).strip()


def _parse_spreadsheet_bytes(filename: str, content: bytes) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Parses .xlsx or .csv into (columns_def, rows_as_dicts)."""
    ext = Path(filename or "").suffix.lower()
    raw_headers: list[str] = []
    raw_rows: list[list[Any]] = []

    if ext in (".xlsx", ".xlsm"):
        wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True, read_only=True)
        ws = wb.active
        if ws is None:
            raise HTTPException(status_code=400, detail="Excel faylında aktiv vərəq tapılmadı.")
        all_rows = list(ws.iter_rows(values_only=True))
        wb.close()
        non_empty_rows = [list(r) for r in all_rows if any(c is not None and str(c).strip() != "" for c in r)]
        if not non_empty_rows:
            raise HTTPException(status_code=400, detail="Excel faylı boşdur.")
        raw_headers = [str(c).strip() if c is not None and str(c).strip() else f"Sütun {i + 1}" for i, c in enumerate(non_empty_rows[0])]
        raw_rows = non_empty_rows[1:]
    elif ext in (".csv", ".txt", ".tsv"):
        decoded = ""
        for enc in ("utf-8-sig", "utf-8", "cp1254", "cp1251", "latin-1"):
            try:
                decoded = content.decode(enc)
                break
            except Exception:
                continue
        if not decoded.strip():
            raise HTTPException(status_code=400, detail="CSV faylı boşdur.")
        sample = decoded[:4096]
        delim = ";" if sample.count(";") > sample.count(",") else ("\t" if sample.count("\t") > sample.count(",") else ",")
        reader = list(csv.reader(io.StringIO(decoded), delimiter=delim))
        non_empty_rows = [r for r in reader if any(str(c).strip() != "" for c in r)]
        if not non_empty_rows:
            raise HTTPException(status_code=400, detail="CSV faylı boşdur.")
        raw_headers = [str(c).strip() or f"Sütun {i + 1}" for i, c in enumerate(non_empty_rows[0])]
        raw_rows = non_empty_rows[1:]
    else:
        raise HTTPException(status_code=400, detail="Yalnız .xlsx və .csv faylları dəstəklənir.")

    # Trim trailing empty headers
    while raw_headers and not raw_headers[-1]:
        raw_headers.pop()
    if not raw_headers:
        raise HTTPException(status_code=400, detail="Faylda sütun başlıqları tapılmadı.")

    # Deduplicate column keys cleanly
    used_keys: set[str] = set()
    columns: list[dict[str, Any]] = []
    for idx, label in enumerate(raw_headers):
        base_key = _slugify(label)
        key = base_key
        n = 2
        while key in used_keys:
            key = f"{base_key}_{n}"
            n += 1
        used_keys.add(key)
        col_vals = [r[idx] if idx < len(r) else None for r in raw_rows]
        ctype = _infer_col_type(col_vals)
        col_def: dict[str, Any] = {"key": key, "label": label[:80], "type": ctype, "required": False}
        if ctype == "select":
            col_def["options"] = sorted({str(v).strip() for v in col_vals if v is not None and str(v).strip()})[:20]
        columns.append(col_def)

    parsed_rows: list[dict[str, Any]] = []
    for r in raw_rows[:5000]:
        row_obj: dict[str, Any] = {}
        has_any = False
        for idx, col in enumerate(columns):
            val = _cell_to_json(r[idx] if idx < len(r) else "")
            if val != "":
                has_any = True
            row_obj[col["key"]] = val
        if has_any:
            parsed_rows.append(row_obj)

    return columns, parsed_rows


def _normalize_columns(raw_cols: list[dict[str, Any]]) -> list[dict[str, Any]]:
    used: set[str] = set()
    out: list[dict[str, Any]] = []
    for idx, c in enumerate(raw_cols or []):
        label = str(c.get("label") or c.get("key") or f"Sütun {idx + 1}").strip()[:80]
        base_key = _slugify(str(c.get("key") or label))
        key = base_key
        n = 2
        while key in used:
            key = f"{base_key}_{n}"
            n += 1
        used.add(key)
        ctype = str(c.get("type") or "text").strip().lower()
        if ctype not in ("text", "number", "date", "select", "boolean", "email", "phone", "url"):
            ctype = "text"
        opts = [str(o).strip() for o in (c.get("options") or []) if str(o).strip()]
        out.append(
            {
                "key": key,
                "label": label,
                "type": ctype,
                "required": bool(c.get("required", False)),
                "options": opts,
                "default_value": str(c.get("default_value") or ""),
            }
        )
    return out


def _serialize_table(t: StudioTable, row_count: int = 0) -> dict[str, Any]:
    return {
        "id": t.id,
        "tenant_id": t.tenant_id,
        "module_id": t.module_id,
        "page_key": t.page_key,
        "name": t.name,
        "description": t.description,
        "columns": t.columns_json or [],
        "status_column_key": t.status_column_key or "",
        "row_count": int(row_count),
        "created_by": t.created_by,
        "created_at": t.created_at.isoformat() if t.created_at else "",
        "updated_at": t.updated_at.isoformat() if t.updated_at else "",
    }


def _serialize_row(r: StudioRow) -> dict[str, Any]:
    return {
        "id": r.id,
        "table_id": r.table_id,
        "status": r.status or "",
        "data": r.data_json or {},
        **(r.data_json or {}),
        "created_by": r.created_by,
        "updated_by": r.updated_by,
        "created_at": r.created_at.isoformat() if r.created_at else "",
        "updated_at": r.updated_at.isoformat() if r.updated_at else "",
    }


def _compute_effective_module_perms(
    actor: dict[str, Any],
    role_perms: list[StudioModuleRolePermission],
) -> dict[str, bool]:
    if _is_privileged(actor):
        return {
            "can_view": True,
            "can_create": True,
            "can_edit": True,
            "can_delete": True,
            "can_export": True,
        }
    rc = (actor.get("role_code") or "").lower()
    match = next((p for p in role_perms if (p.role_code or "").lower() == rc), None)
    if not match:
        return {
            "can_view": False,
            "can_create": False,
            "can_edit": False,
            "can_delete": False,
            "can_export": False,
        }
    return {
        "can_view": bool(match.can_view),
        "can_create": bool(match.can_create),
        "can_edit": bool(match.can_edit),
        "can_delete": bool(match.can_delete),
        "can_export": bool(match.can_export),
    }


def _serialize_module(
    m: StudioModule,
    tables: list[dict[str, Any]],
    role_perms: list[StudioModuleRolePermission],
    actor: dict[str, Any],
) -> dict[str, Any]:
    eff = _compute_effective_module_perms(actor, role_perms)
    return {
        "id": m.id,
        "tenant_id": m.tenant_id,
        "slug": m.slug,
        "name": m.name,
        "description": m.description,
        "icon": m.icon,
        "color": m.color,
        "nav_group": m.nav_group,
        "is_active": bool(m.is_active),
        "status_options": m.status_options_json or DEFAULT_STATUS_OPTIONS,
        "analytics_config": m.analytics_config_json or {},
        "export_formats": m.export_formats_json or ["xlsx", "csv", "pdf", "doc", "json"],
        "tables": tables,
        "role_permissions": [
            {
                "role_code": p.role_code,
                "can_view": bool(p.can_view),
                "can_create": bool(p.can_create),
                "can_edit": bool(p.can_edit),
                "can_delete": bool(p.can_delete),
                "can_export": bool(p.can_export),
                "mandatory": p.role_code in MANDATORY_ADMIN_ROLES,
            }
            for p in role_perms
        ],
        "my_permissions": eff,
        "created_by": m.created_by,
        "created_at": m.created_at.isoformat() if m.created_at else "",
        "updated_at": m.updated_at.isoformat() if m.updated_at else "",
    }


# ---------- Pydantic Schemas ----------
class RolePermInput(BaseModel):
    role_code: str = Field(..., min_length=1, max_length=80)
    can_view: bool = True
    can_create: bool = False
    can_edit: bool = False
    can_delete: bool = False
    can_export: bool = False


class TableCreateInput(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    description: str = ""
    page_key: str = ""
    module_id: Optional[str] = None
    columns: list[dict[str, Any]] = Field(default_factory=list)
    status_column_key: str = ""
    initial_rows: list[dict[str, Any]] = Field(default_factory=list)


class ModuleCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    description: str = ""
    icon: str = "Layers"
    color: str = "#0284C7"
    nav_group: str = "custom"
    status_options: list[dict[str, Any]] = Field(default_factory=list)
    analytics_config: dict[str, Any] = Field(default_factory=dict)
    export_formats: list[str] = Field(default_factory=lambda: ["xlsx", "csv", "pdf", "doc", "json"])
    tables: list[TableCreateInput] = Field(default_factory=list)
    role_permissions: list[RolePermInput] = Field(default_factory=list)


class ModuleUpdateRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    icon: Optional[str] = None
    color: Optional[str] = None
    nav_group: Optional[str] = None
    is_active: Optional[bool] = None
    status_options: Optional[list[dict[str, Any]]] = None
    analytics_config: Optional[dict[str, Any]] = None
    export_formats: Optional[list[str]] = None
    role_permissions: Optional[list[RolePermInput]] = None


class RowCreateRequest(BaseModel):
    data: dict[str, Any] = Field(default_factory=dict)
    status: str = ""


class RowUpdateRequest(BaseModel):
    data: Optional[dict[str, Any]] = None
    status: Optional[str] = None


class ExportSheetInput(BaseModel):
    name: str = "Cədvəl"
    columns: list[dict[str, str]] = Field(default_factory=list)
    rows: list[dict[str, Any]] = Field(default_factory=list)


class ExportXlsxRequest(BaseModel):
    title: str = "UYOL ERP Hesabat"
    filename: str = "uyol_export.xlsx"
    sheets: list[ExportSheetInput] = Field(default_factory=list)


# ---------- FastAPI App ----------
@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await init_dynamic_columns_schema(engine)
    yield


app = FastAPI(title=config.service_name, version=config.service_version, lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
attach_universal_audit_middleware(app, "studio")
# Paid/licensable service guard on Modul Studiyası (/api/v1/studio/modules*).
# Page-level custom tables & universal Excel export remain accessible on every licensed page!
attach_service_license_guard(
    app,
    "studio",
    exempt_prefixes=(
        "/health",
        "/docs",
        "/openapi.json",
        "/api/v1/studio/page-tables",
        "/api/v1/studio/export",
    ),
)

app.include_router(
    create_dynamic_columns_router(
        service_name="15-studio",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map={"studio_modules": "studio_modules", "studio_tables": "studio_tables"},
    )
)


@app.get("/health", tags=["Health"])
async def health():
    return {
        "service": "15-studio",
        "status": "ok",
        "port": config.port,
        "db_engine": "postgresql" if config.is_postgres else "sqlite",
    }


@app.get("/api/v1/studio/templates", tags=["Modul Studiyası"])
async def list_templates():
    return {"templates": MODULE_TEMPLATES}


# ---------- MODULES CRUD ----------
@app.get("/api/v1/studio/modules", tags=["Modul Studiyası"])
async def list_modules(
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    tid = actor["tenant_id"]

    mods = (
        await db.execute(
            select(StudioModule)
            .where(StudioModule.tenant_id == tid, StudioModule.is_active.is_(True))
            .order_by(desc(StudioModule.created_at))
        )
    ).scalars().all()
    if not mods:
        return {"total": 0, "modules": []}

    mod_ids = [m.id for m in mods]
    tables = (
        await db.execute(
            select(StudioTable)
            .where(StudioTable.tenant_id == tid, StudioTable.module_id.in_(mod_ids))
            .order_by(StudioTable.created_at.asc())
        )
    ).scalars().all()
    perms = (
        await db.execute(
            select(StudioModuleRolePermission).where(
                StudioModuleRolePermission.tenant_id == tid,
                StudioModuleRolePermission.module_id.in_(mod_ids),
            )
        )
    ).scalars().all()

    tbl_ids = [t.id for t in tables]
    counts: dict[str, int] = {}
    if tbl_ids:
        c_rows = (
            await db.execute(
                select(StudioRow.table_id, func.count(StudioRow.id))
                .where(StudioRow.table_id.in_(tbl_ids))
                .group_by(StudioRow.table_id)
            )
        ).all()
        counts = {str(tid_k): int(cnt) for tid_k, cnt in c_rows}

    tables_by_mod: dict[str, list[dict[str, Any]]] = {}
    for t in tables:
        tables_by_mod.setdefault(t.module_id or "", []).append(_serialize_table(t, counts.get(t.id, 0)))

    perms_by_mod: dict[str, list[StudioModuleRolePermission]] = {}
    for p in perms:
        perms_by_mod.setdefault(p.module_id, []).append(p)

    out = []
    for m in mods:
        rp = perms_by_mod.get(m.id, [])
        serialized = _serialize_module(m, tables_by_mod.get(m.id, []), rp, actor)
        if serialized["my_permissions"]["can_view"]:
            out.append(serialized)
    return {"total": len(out), "modules": out}


async def _upsert_role_permissions(
    db: AsyncSession,
    tenant_id: str,
    module_id: str,
    incoming: list[RolePermInput],
) -> list[StudioModuleRolePermission]:
    # Always delete existing and recreate cleanly, enforcing mandatory owner/admin roles
    existing = (
        await db.execute(
            select(StudioModuleRolePermission).where(StudioModuleRolePermission.module_id == module_id)
        )
    ).scalars().all()
    for row in existing:
        await db.delete(row)
    await db.flush()

    by_code: dict[str, RolePermInput] = {}
    for item in incoming:
        code = item.role_code.strip().lower()
        if not code:
            continue
        by_code[code] = item

    # Mandatory roles: Owner & Admin ALWAYS have full access (cannot be revoked)
    for m_role in MANDATORY_ADMIN_ROLES:
        by_code[m_role] = RolePermInput(
            role_code=m_role,
            can_view=True,
            can_create=True,
            can_edit=True,
            can_delete=True,
            can_export=True,
        )

    created: list[StudioModuleRolePermission] = []
    for code, item in by_code.items():
        rp = StudioModuleRolePermission(
            tenant_id=tenant_id,
            module_id=module_id,
            role_code=code,
            can_view=bool(item.can_view),
            can_create=bool(item.can_create),
            can_edit=bool(item.can_edit),
            can_delete=bool(item.can_delete),
            can_export=bool(item.can_export),
        )
        db.add(rp)
        created.append(rp)
    await db.flush()
    return created


@app.post("/api/v1/studio/modules", status_code=201, tags=["Modul Studiyası"])
async def create_module(
    body: ModuleCreateRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_action_perm(actor, "studio.modules.create", "Yeni bölmə yaratmaq üçün «studio.modules.create» icazəsi tələb olunur.")
    tid = actor["tenant_id"]

    slug_base = _slugify(body.name)
    m = StudioModule(
        tenant_id=tid,
        slug=slug_base,
        name=body.name.strip(),
        description=body.description.strip(),
        icon=body.icon.strip() or "Layers",
        color=body.color.strip() or "#0284C7",
        nav_group=body.nav_group.strip() or "custom",
        status_options_json=body.status_options if body.status_options else DEFAULT_STATUS_OPTIONS,
        analytics_config_json=body.analytics_config or {},
        export_formats_json=body.export_formats or ["xlsx", "csv", "pdf", "doc", "json"],
        created_by=actor.get("full_name") or actor.get("email") or "",
    )
    db.add(m)
    await db.flush()

    page_key = f"studio:{m.id}"
    created_tables: list[dict[str, Any]] = []
    tables_input = body.tables or [
        TableCreateInput(
            name=f"{body.name.strip()} Cədvəli",
            columns=[
                {"key": "title", "label": "Başlıq / Ad", "type": "text", "required": True},
                {"key": "notes", "label": "Təsvir / Qeyd", "type": "text"},
                {"key": "status", "label": "Status", "type": "select", "options": ["Gözləyir", "İcradadır", "Tamamlandı"]},
            ],
            status_column_key="status",
        )
    ]

    default_status = ""
    if m.status_options_json:
        default_status = str(m.status_options_json[0].get("key") or m.status_options_json[0].get("label") or "")

    for t_in in tables_input:
        norm_cols = _normalize_columns(t_in.columns)
        st_col = t_in.status_column_key.strip()
        if not st_col:
            guess = next((c["key"] for c in norm_cols if "status" in c["key"] or "veziyyet" in c["key"]), "")
            st_col = guess
        tbl = StudioTable(
            tenant_id=tid,
            module_id=m.id,
            page_key=page_key,
            name=t_in.name.strip(),
            description=t_in.description.strip(),
            columns_json=norm_cols,
            status_column_key=st_col,
            created_by=actor.get("full_name") or "",
        )
        db.add(tbl)
        await db.flush()

        inserted_rows = 0
        for row_dict in (t_in.initial_rows or [])[:5000]:
            if not isinstance(row_dict, dict):
                continue
            r_status = str(row_dict.get(st_col) or default_status) if st_col else default_status
            db.add(
                StudioRow(
                    tenant_id=tid,
                    table_id=tbl.id,
                    data_json=row_dict,
                    status=r_status,
                    created_by=actor.get("full_name") or "",
                    updated_by=actor.get("full_name") or "",
                )
            )
            inserted_rows += 1
        created_tables.append(_serialize_table(tbl, inserted_rows))

    role_perms = await _upsert_role_permissions(db, tid, m.id, body.role_permissions)
    await db.commit()
    return {"module": _serialize_module(m, created_tables, role_perms, actor)}


@app.patch("/api/v1/studio/modules/{module_id}", tags=["Modul Studiyası"])
async def update_module(
    module_id: str,
    body: ModuleUpdateRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_action_perm(actor, "studio.modules.edit", "Bölməni redaktə etmək üçün «studio.modules.edit» icazəsi tələb olunur.")
    tid = actor["tenant_id"]

    m = (
        await db.execute(select(StudioModule).where(StudioModule.id == module_id, StudioModule.tenant_id == tid))
    ).scalar_one_or_none()
    if not m:
        raise HTTPException(status_code=404, detail="Bölmə tapılmadı.")

    if body.name is not None:
        m.name = body.name.strip()
    if body.description is not None:
        m.description = body.description.strip()
    if body.icon is not None:
        m.icon = body.icon.strip()
    if body.color is not None:
        m.color = body.color.strip()
    if body.nav_group is not None:
        m.nav_group = body.nav_group.strip()
    if body.is_active is not None:
        m.is_active = bool(body.is_active)
    if body.status_options is not None:
        m.status_options_json = body.status_options
    if body.analytics_config is not None:
        m.analytics_config_json = body.analytics_config
    if body.export_formats is not None:
        m.export_formats_json = body.export_formats
    m.updated_at = _utcnow()

    if body.role_permissions is not None:
        _require_action_perm(actor, "studio.modules.permissions", "Rol icazələrini dəyişmək üçün «studio.modules.permissions» icazəsi tələb olunur.")
        role_perms = await _upsert_role_permissions(db, tid, m.id, body.role_permissions)
    else:
        role_perms = (
            await db.execute(select(StudioModuleRolePermission).where(StudioModuleRolePermission.module_id == m.id))
        ).scalars().all()

    tables = (
        await db.execute(select(StudioTable).where(StudioTable.module_id == m.id).order_by(StudioTable.created_at.asc()))
    ).scalars().all()
    out_tables = []
    for t in tables:
        cnt = (await db.execute(select(func.count(StudioRow.id)).where(StudioRow.table_id == t.id))).scalar_one()
        out_tables.append(_serialize_table(t, int(cnt)))

    await db.commit()
    return {"module": _serialize_module(m, out_tables, role_perms, actor)}


@app.delete("/api/v1/studio/modules/{module_id}", tags=["Modul Studiyası"])
async def delete_module(
    module_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_action_perm(actor, "studio.modules.delete", "Bölməni silmək üçün «studio.modules.delete» icazəsi tələb olunur.")
    tid = actor["tenant_id"]
    m = (
        await db.execute(select(StudioModule).where(StudioModule.id == module_id, StudioModule.tenant_id == tid))
    ).scalar_one_or_none()
    if not m:
        raise HTTPException(status_code=404, detail="Bölmə tapılmadı.")
    mod_tables = (await db.execute(select(StudioTable).where(StudioTable.module_id == m.id))).scalars().all()
    mod_table_ids = [t.id for t in mod_tables]
    mod_rows = (
        (await db.execute(select(StudioRow).where(StudioRow.table_id.in_(mod_table_ids)))).scalars().all()
        if mod_table_ids
        else []
    )
    mod_perms = (
        await db.execute(select(StudioModuleRolePermission).where(StudioModuleRolePermission.module_id == m.id))
    ).scalars().all()
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="15-studio",
        entity_type="studio_module",
        entity_label="Özəl Bölmə (Modul Studiyası)",
        entity_id=m.id,
        title=m.name,
        subtitle=f"{len(mod_tables)} cədvəl · {len(mod_rows)} sətir",
        obj=m,
        children={"tables": mod_tables, "rows": mod_rows, "role_perms": mod_perms},
        request=request,
        tenant_id=tid,
        actor_user_id=actor.get("user_id", ""),
        actor_name=actor.get("full_name", ""),
        actor_email=actor.get("email", ""),
        actor_role=actor.get("role_code", ""),
    )
    await db.delete(m)
    await db.commit()
    return {"deleted": True, "id": module_id, "in_recycle_bin": True}


# ---------- PAGE CUSTOM TABLES & EXCEL IMPORT ----------
@app.get("/api/v1/studio/page-tables", tags=["Custom Tables & Excel"])
async def list_page_tables(
    request: Request,
    page_key: str = Query(default=""),
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    tid = actor["tenant_id"]
    stmt = select(StudioTable).where(StudioTable.tenant_id == tid)
    if page_key.strip():
        stmt = stmt.where(StudioTable.page_key == page_key.strip())
    tables = (await db.execute(stmt.order_by(StudioTable.created_at.asc()))).scalars().all()
    if not tables:
        return {"total": 0, "tables": []}

    tbl_ids = [t.id for t in tables]
    c_rows = (
        await db.execute(
            select(StudioRow.table_id, func.count(StudioRow.id))
            .where(StudioRow.table_id.in_(tbl_ids))
            .group_by(StudioRow.table_id)
        )
    ).all()
    counts = {str(k): int(v) for k, v in c_rows}
    return {"total": len(tables), "tables": [_serialize_table(t, counts.get(t.id, 0)) for t in tables]}


@app.post("/api/v1/studio/page-tables", status_code=201, tags=["Custom Tables & Excel"])
async def create_page_table(
    body: TableCreateInput,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_action_perm(actor, "tables.custom.create", "Yeni cədvəl yaratmaq üçün «tables.custom.create» icazəsi tələb olunur.")
    tid = actor["tenant_id"]

    norm_cols = _normalize_columns(body.columns)
    if not norm_cols:
        raise HTTPException(status_code=400, detail="Ən azı 1 sütun əlavə edin.")

    page_key = body.page_key.strip() or (f"studio:{body.module_id}" if body.module_id else "global")
    st_col = body.status_column_key.strip() or next(
        (c["key"] for c in norm_cols if "status" in c["key"]), ""
    )
    tbl = StudioTable(
        tenant_id=tid,
        module_id=body.module_id,
        page_key=page_key,
        name=body.name.strip(),
        description=body.description.strip(),
        columns_json=norm_cols,
        status_column_key=st_col,
        created_by=actor.get("full_name") or "",
    )
    db.add(tbl)
    await db.flush()

    inserted = 0
    for r in (body.initial_rows or [])[:5000]:
        if not isinstance(r, dict):
            continue
        db.add(
            StudioRow(
                tenant_id=tid,
                table_id=tbl.id,
                data_json=r,
                status=str(r.get(st_col) or "") if st_col else "",
                created_by=actor.get("full_name") or "",
                updated_by=actor.get("full_name") or "",
            )
        )
        inserted += 1

    await db.commit()
    return {"table": _serialize_table(tbl, inserted)}


@app.post("/api/v1/studio/page-tables/preview-excel", tags=["Custom Tables & Excel"])
async def preview_excel_file(
    request: Request,
    file: UploadFile = File(...),
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
):
    await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    content = await file.read()
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Fayl ölçüsü 15 MB-dan böyük ola bilməz.")
    cols, rows = _parse_spreadsheet_bytes(file.filename or "upload.xlsx", content)
    return {
        "filename": file.filename or "upload.xlsx",
        "suggested_table_name": Path(file.filename or "Yeni Cədvəl").stem.replace("_", " ").strip()[:100],
        "columns": cols,
        "total_rows": len(rows),
        "sample_rows": rows[:8],
        "rows": rows[:2000],
    }


@app.post("/api/v1/studio/page-tables/import-excel", status_code=201, tags=["Custom Tables & Excel"])
async def import_excel_to_table(
    request: Request,
    file: UploadFile = File(...),
    page_key: str = Form(default=""),
    table_name: str = Form(default=""),
    description: str = Form(default=""),
    module_id: str = Form(default=""),
    target_table_id: str = Form(default=""),
    column_mapping_json: str = Form(default=""),
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    tid = actor["tenant_id"]
    content = await file.read()
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Fayl ölçüsü 15 MB-dan böyük ola bilməz.")

    cols, rows = _parse_spreadsheet_bytes(file.filename or "upload.xlsx", content)

    # MODE B: Append rows into an EXISTING custom table
    if target_table_id.strip():
        _require_action_perm(actor, "tables.custom.import", "Mövcud cədvələ Excel yükləmək üçün «tables.custom.import» icazəsi tələb olunur.")
        tbl = (
            await db.execute(
                select(StudioTable).where(StudioTable.id == target_table_id.strip(), StudioTable.tenant_id == tid)
            )
        ).scalar_one_or_none()
        if not tbl:
            raise HTTPException(status_code=404, detail="Hədəf cədvəl tapılmadı.")

        col_map: dict[str, str] = {}
        if column_mapping_json.strip():
            try:
                col_map = json.loads(column_mapping_json)
            except Exception:
                col_map = {}

        target_cols = tbl.columns_json or []
        label_to_key = {str(c.get("label", "")).strip().lower(): c["key"] for c in target_cols}
        key_set = {c["key"] for c in target_cols}

        inserted = 0
        for raw_r in rows:
            mapped: dict[str, Any] = {}
            for src_col in cols:
                src_k = src_col["key"]
                src_lbl = src_col["label"].strip().lower()
                dest_k = col_map.get(src_k) or (src_k if src_k in key_set else label_to_key.get(src_lbl))
                if dest_k:
                    mapped[dest_k] = raw_r.get(src_k, "")
            if any(str(v).strip() != "" for v in mapped.values()):
                st_val = str(mapped.get(tbl.status_column_key) or "") if tbl.status_column_key else ""
                db.add(
                    StudioRow(
                        tenant_id=tid,
                        table_id=tbl.id,
                        data_json=mapped,
                        status=st_val,
                        created_by=actor.get("full_name") or "",
                        updated_by=actor.get("full_name") or "",
                    )
                )
                inserted += 1

        tbl.updated_at = _utcnow()
        await db.commit()
        total_cnt = (await db.execute(select(func.count(StudioRow.id)).where(StudioRow.table_id == tbl.id))).scalar_one()
        return {"mode": "append", "inserted_rows": inserted, "table": _serialize_table(tbl, int(total_cnt))}

    # MODE A: Create a BRAND-NEW custom table from Excel!
    _require_action_perm(actor, "tables.custom.create", "Excel-dən yeni cədvəl yaratmaq üçün «tables.custom.create» icazəsi tələb olunur.")
    final_name = table_name.strip() or Path(file.filename or "Excel Cədvəli").stem.replace("_", " ").strip()[:120]
    mod_id = module_id.strip() or None
    final_page_key = page_key.strip() or (f"studio:{mod_id}" if mod_id else "global")
    st_col = next((c["key"] for c in cols if "status" in c["key"] or "veziyyet" in c["key"]), "")

    tbl = StudioTable(
        tenant_id=tid,
        module_id=mod_id,
        page_key=final_page_key,
        name=final_name,
        description=description.strip() or f"Excel faylından ({file.filename}) yaradıldı",
        columns_json=cols,
        status_column_key=st_col,
        created_by=actor.get("full_name") or "",
    )
    db.add(tbl)
    await db.flush()

    inserted = 0
    for r in rows:
        st_val = str(r.get(st_col) or "") if st_col else ""
        db.add(
            StudioRow(
                tenant_id=tid,
                table_id=tbl.id,
                data_json=r,
                status=st_val,
                created_by=actor.get("full_name") or "",
                updated_by=actor.get("full_name") or "",
            )
        )
        inserted += 1

    await db.commit()
    return {"mode": "create", "inserted_rows": inserted, "table": _serialize_table(tbl, inserted)}


@app.delete("/api/v1/studio/page-tables/{table_id}", tags=["Custom Tables & Excel"])
async def delete_page_table(
    table_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_action_perm(actor, "tables.custom.delete", "Xüsusi cədvəli silmək üçün «tables.custom.delete» icazəsi tələb olunur.")
    tid = actor["tenant_id"]
    tbl = (
        await db.execute(select(StudioTable).where(StudioTable.id == table_id, StudioTable.tenant_id == tid))
    ).scalar_one_or_none()
    if not tbl:
        raise HTTPException(status_code=404, detail="Cədvəl tapılmadı.")
    tbl_rows = (await db.execute(select(StudioRow).where(StudioRow.table_id == tbl.id))).scalars().all()
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="15-studio",
        entity_type="studio_table",
        entity_label="Özəl Cədvəl",
        entity_id=tbl.id,
        title=tbl.name,
        subtitle=f"{len(tbl_rows)} sətir · {tbl.page_key or ''}",
        obj=tbl,
        children={"rows": tbl_rows},
        request=request,
        tenant_id=tid,
        actor_user_id=actor.get("user_id", ""),
        actor_name=actor.get("full_name", ""),
        actor_email=actor.get("email", ""),
        actor_role=actor.get("role_code", ""),
    )
    await db.delete(tbl)
    await db.commit()
    return {"deleted": True, "id": table_id, "in_recycle_bin": True}


# ---------- TABLE ROWS CRUD ----------
@app.get("/api/v1/studio/page-tables/{table_id}/rows", tags=["Custom Tables & Excel"])
async def list_table_rows(
    table_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    tid = actor["tenant_id"]
    tbl = (
        await db.execute(select(StudioTable).where(StudioTable.id == table_id, StudioTable.tenant_id == tid))
    ).scalar_one_or_none()
    if not tbl:
        raise HTTPException(status_code=404, detail="Cədvəl tapılmadı.")
    rows = (
        await db.execute(
            select(StudioRow).where(StudioRow.table_id == tbl.id).order_by(desc(StudioRow.created_at))
        )
    ).scalars().all()
    return {
        "table": _serialize_table(tbl, len(rows)),
        "total": len(rows),
        "rows": [_serialize_row(r) for r in rows],
    }


@app.post("/api/v1/studio/page-tables/{table_id}/rows", status_code=201, tags=["Custom Tables & Excel"])
async def create_table_row(
    table_id: str,
    body: RowCreateRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    tid = actor["tenant_id"]
    tbl = (
        await db.execute(select(StudioTable).where(StudioTable.id == table_id, StudioTable.tenant_id == tid))
    ).scalar_one_or_none()
    if not tbl:
        raise HTTPException(status_code=404, detail="Cədvəl tapılmadı.")

    data = dict(body.data or {})
    st_val = body.status.strip() or (str(data.get(tbl.status_column_key) or "") if tbl.status_column_key else "")
    if tbl.status_column_key and st_val and not data.get(tbl.status_column_key):
        data[tbl.status_column_key] = st_val

    row = StudioRow(
        tenant_id=tid,
        table_id=tbl.id,
        data_json=data,
        status=st_val,
        created_by=actor.get("full_name") or "",
        updated_by=actor.get("full_name") or "",
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return {"row": _serialize_row(row)}


@app.patch("/api/v1/studio/page-tables/{table_id}/rows/{row_id}", tags=["Custom Tables & Excel"])
async def update_table_row(
    table_id: str,
    row_id: str,
    body: RowUpdateRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    tid = actor["tenant_id"]
    tbl = (
        await db.execute(select(StudioTable).where(StudioTable.id == table_id, StudioTable.tenant_id == tid))
    ).scalar_one_or_none()
    if not tbl:
        raise HTTPException(status_code=404, detail="Cədvəl tapılmadı.")
    row = (
        await db.execute(select(StudioRow).where(StudioRow.id == row_id, StudioRow.table_id == tbl.id))
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Sətir tapılmadı.")

    merged = dict(row.data_json or {})
    if body.data is not None:
        merged.update(body.data)
    if body.status is not None:
        row.status = body.status.strip()
        if tbl.status_column_key:
            merged[tbl.status_column_key] = row.status
    elif tbl.status_column_key and tbl.status_column_key in merged:
        row.status = str(merged.get(tbl.status_column_key) or "")

    row.data_json = merged
    row.updated_by = actor.get("full_name") or ""
    row.updated_at = _utcnow()
    await db.commit()
    await db.refresh(row)
    return {"row": _serialize_row(row)}


@app.delete("/api/v1/studio/page-tables/{table_id}/rows/{row_id}", tags=["Custom Tables & Excel"])
async def delete_table_row(
    table_id: str,
    row_id: str,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    tid = actor["tenant_id"]
    row = (
        await db.execute(
            select(StudioRow).where(
                StudioRow.id == row_id,
                StudioRow.table_id == table_id,
                StudioRow.tenant_id == tid,
            )
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Sətir tapılmadı.")
    tbl = (await db.execute(select(StudioTable).where(StudioTable.id == table_id))).scalar_one_or_none()
    first_val = next((str(v) for v in (row.data_json or {}).values() if v not in (None, "")), row.id[:8])
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="15-studio",
        entity_type="studio_row",
        entity_label=f"Cədvəl Sətri ({tbl.name if tbl else 'Özəl'})",
        entity_id=row.id,
        title=f"{first_val}",
        subtitle=f"Status: {row.status or '—'}",
        obj=row,
        request=request,
        tenant_id=tid,
        actor_user_id=actor.get("user_id", ""),
        actor_name=actor.get("full_name", ""),
        actor_email=actor.get("email", ""),
        actor_role=actor.get("role_code", ""),
    )
    await db.delete(row)
    await db.commit()
    return {"deleted": True, "id": row_id, "in_recycle_bin": True}


# ---------- UNIVERSAL MULTI-SHEET EXCEL (.XLSX) EXPORT ----------
@app.post("/api/v1/studio/export/xlsx", tags=["Universal Export"])
async def export_universal_xlsx(
    body: ExportXlsxRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    x_tenant_id: Optional[str] = Header(default=None),
):
    actor = await _resolve_actor(request, authorization, x_internal_sync_secret, x_tenant_id)
    _require_action_perm(actor, "tables.export", "Məlumat ixracı üçün «tables.export» icazəsi tələb olunur.")

    wb = openpyxl.Workbook()
    # Remove default blank sheet if we have sheets
    sheets = body.sheets or [ExportSheetInput(name="Məlumatlar", columns=[], rows=[])]
    hdr_fill = PatternFill(start_color="1E1E1E", end_color="1E1E1E", fill_type="solid")
    hdr_font = Font(color="DDF32C", bold=True, size=11)
    alt_fill = PatternFill(start_color="F5F7FA", end_color="F5F7FA", fill_type="solid")

    used_sheet_names: set[str] = set()
    for s_idx, sh in enumerate(sheets):
        ws = wb.active if s_idx == 0 else wb.create_sheet()
        raw_name = re.sub(r"[\[\]:*?/\\]", "", (sh.name or f"Cedvel_{s_idx + 1}")).strip()[:28] or f"Cedvel_{s_idx + 1}"
        sname = raw_name
        n = 2
        while sname.lower() in used_sheet_names:
            sname = f"{raw_name[:24]}_{n}"
            n += 1
        used_sheet_names.add(sname.lower())
        ws.title = sname

        cols = sh.columns or []
        if not cols and sh.rows:
            cols = [{"key": k, "label": k} for k in sh.rows[0].keys()]

        # Header row
        for c_idx, col in enumerate(cols, start=1):
            cell = ws.cell(row=1, column=c_idx, value=col.get("label") or col.get("key") or "")
            cell.fill = hdr_fill
            cell.font = hdr_font
            cell.alignment = Alignment(horizontal="left", vertical="center")
        ws.row_dimensions[1].height = 24
        ws.freeze_panes = "A2"

        # Data rows
        col_widths = [max(14, len(str(c.get("label") or c.get("key") or "")) + 4) for c in cols]
        for r_idx, row in enumerate(sh.rows, start=2):
            for c_idx, col in enumerate(cols, start=1):
                val = row.get(col.get("key", ""), "")
                if isinstance(val, list):
                    val = ", ".join(str(x) for x in val)
                elif isinstance(val, dict):
                    val = json.dumps(val, ensure_ascii=False)
                elif isinstance(val, bool):
                    val = "Bəli" if val else "Xeyr"
                cell = ws.cell(row=r_idx, column=c_idx, value=val if val is not None else "")
                if r_idx % 2 == 1:
                    cell.fill = alt_fill
                col_widths[c_idx - 1] = min(48, max(col_widths[c_idx - 1], len(str(val or "")) + 3))

        for c_idx, w in enumerate(col_widths, start=1):
            ws.column_dimensions[get_column_letter(c_idx)].width = w

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    fname = re.sub(r"[^A-Za-z0-9_.-]+", "_", body.filename or "uyol_export.xlsx")
    if not fname.lower().endswith(".xlsx"):
        fname += ".xlsx"

    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


from uyol_sdk.recycle_bin import attach_recycle_bin_routes

attach_recycle_bin_routes(
    app,
    get_db,
    {
        "studio_module": (
            StudioModule,
            {"tables": StudioTable, "rows": StudioRow, "role_perms": StudioModuleRolePermission},
        ),
        "studio_table": (StudioTable, {"rows": StudioRow}),
        "studio_row": StudioRow,
    },
)
