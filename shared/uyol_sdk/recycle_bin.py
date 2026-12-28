"""
UYOL ERP — Universal 7-Day Recycle Bin SDK (`uyol_sdk.recycle_bin`).

Provides:
  1. Lossless SQLAlchemy row serialization & typed deserialization (`serialize_sa_row`, `deserialize_sa_row`).
  2. `archive_to_recycle_bin(...)`: captures deleted records (plus optional child rows) into
     `00-admin`'s central `erp_recycle_bin_items` table BEFORE the owning service removes the live row.
     Also supports an in-process local capture callback for `00-admin` itself.
  3. `attach_recycle_bin_routes(app, get_db, model_registry, ...)`: registers standardized internal
     `POST /api/v1/internal/recycle-bin/restore` and `POST /api/v1/internal/recycle-bin/purge`
     endpoints on every microservice, protected by `X-Internal-Sync-Secret`.
"""
from __future__ import annotations

import os
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any, Awaitable, Callable, Optional
from uuid import UUID

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

DEFAULT_ADMIN_SERVICE_URL = os.getenv("ADMIN_SERVICE_URL", "http://127.0.0.1:8000")
DEFAULT_INTERNAL_SYNC_SECRET = os.getenv("INTERNAL_SYNC_SECRET", "uyol-internal-sync-change-in-prod")

# Optional in-process capture hook used by 00-admin itself to avoid HTTP loopback
_LOCAL_CAPTURE_CALLBACK: Optional[Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]] = None


def register_local_recycle_bin_capture(
    fn: Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]
) -> None:
    global _LOCAL_CAPTURE_CALLBACK
    _LOCAL_CAPTURE_CALLBACK = fn


SERVICE_LABELS: dict[str, str] = {
    "00-admin": "Admin",
    "02-tasks": "Tapşırıqlar",
    "03-finance": "Maliyyə",
    "04-hr": "İnsan Resursları (HR)",
    "05-crm": "CRM & Satış",
    "06-legal": "Hüquq & Gömrük",
    "07-analytics": "Statistika (BI)",
    "08-email": "Korporativ E-poçt",
    "10-webpage": "Web Page",
    "12-documents": "Sənədlər & Fayllar (Drive)",
    "13-telegram": "Telegram Çat",
    "14-tracking": "Müştəri Yük İzləmə",
    "15-studio": "Modul Studiyası",
    "16-update": "Logistika (Update)",
}


def _encode_value(val: Any) -> Any:
    if val is None or isinstance(val, (bool, int, float, str)):
        return val
    if isinstance(val, datetime):
        return {"__uyol_t": "datetime", "v": val.isoformat()}
    if isinstance(val, date):
        return {"__uyol_t": "date", "v": val.isoformat()}
    if isinstance(val, Decimal):
        return {"__uyol_t": "decimal", "v": str(val)}
    if isinstance(val, UUID):
        return str(val)
    if isinstance(val, list):
        return [_encode_value(x) for x in val]
    if isinstance(val, dict):
        return {str(k): _encode_value(v) for k, v in val.items()}
    return str(val)


def _decode_value(val: Any) -> Any:
    if isinstance(val, dict) and "__uyol_t" in val and "v" in val:
        kind = val["__uyol_t"]
        raw = val["v"]
        if kind == "datetime":
            dt = datetime.fromisoformat(raw)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt
        if kind == "date":
            return date.fromisoformat(raw)
        if kind == "decimal":
            return Decimal(str(raw))
    if isinstance(val, list):
        return [_decode_value(x) for x in val]
    if isinstance(val, dict):
        return {k: _decode_value(v) for k, v in val.items()}
    return val


def serialize_sa_row(obj: Any) -> dict[str, Any]:
    """Serializes all SQLAlchemy mapped columns of a model instance into JSON-safe dict."""
    mapper = sa_inspect(obj.__class__)
    out: dict[str, Any] = {}
    for col in mapper.columns:
        attr_name = col.key
        out[attr_name] = _encode_value(getattr(obj, attr_name, None))
    return out


def deserialize_sa_row(model_cls: Any, data: dict[str, Any]) -> dict[str, Any]:
    """Deserializes JSON snapshot back into valid typed kwargs for `model_cls`."""
    mapper = sa_inspect(model_cls)
    valid_cols = {c.key: c for c in mapper.columns}
    kwargs: dict[str, Any] = {}
    for k, v in (data or {}).items():
        if k not in valid_cols:
            continue
        decoded = _decode_value(v)
        # Coerce ISO date/datetime strings if column expects datetime/date
        col_type_name = type(valid_cols[k].type).__name__.lower()
        if isinstance(decoded, str):
            if "datetime" in col_type_name:
                try:
                    dt = datetime.fromisoformat(decoded)
                    if dt.tzinfo is None:
                        dt = dt.replace(tzinfo=timezone.utc)
                    decoded = dt
                except Exception:
                    pass
            elif col_type_name == "date":
                try:
                    decoded = date.fromisoformat(decoded[:10])
                except Exception:
                    pass
            elif "numeric" in col_type_name or "decimal" in col_type_name:
                try:
                    decoded = Decimal(decoded)
                except Exception:
                    pass
        kwargs[k] = decoded
    return kwargs


def _extract_attr_str(obj: Any, names: tuple[str, ...]) -> str:
    if obj is None:
        return ""
    for n in names:
        val = getattr(obj, n, None)
        if val is not None and str(val).strip():
            return str(val).strip()
    return ""


async def archive_to_recycle_bin(
    *,
    service_code: str,
    entity_type: str,
    entity_label: str,
    entity_id: str,
    title: str,
    subtitle: str = "",
    obj: Any = None,
    children: Optional[dict[str, list[Any]]] = None,
    payload: Optional[dict[str, Any]] = None,
    summary: Optional[dict[str, Any]] = None,
    request: Optional[Request] = None,
    tenant_id: str = "",
    company_id: str = "",
    actor_user_id: str = "",
    actor_name: str = "",
    actor_email: str = "",
    actor_role: str = "",
    restore_mode: str = "snapshot",
    retention_days: Optional[int] = None,
    admin_service_url: Optional[str] = None,
    internal_sync_secret: Optional[str] = None,
) -> Optional[dict[str, Any]]:
    """
    Captures a deleted record into `00-admin`'s central 7-day Recycle Bin.
    Returns `{"id": ..., "expires_at": ..., "retention_days": ...}` or `None` if capture fails gracefully.
    """
    if payload is None:
        snap_payload: dict[str, Any] = {}
        if obj is not None:
            snap_payload["row"] = serialize_sa_row(obj)
        if children:
            snap_payload["children"] = {
                ck: [serialize_sa_row(c_obj) if not isinstance(c_obj, dict) else c_obj for c_obj in c_list]
                for ck, c_list in children.items()
            }
    else:
        snap_payload = payload

    eff_tenant = (
        tenant_id
        or _extract_attr_str(obj, ("tenant_id",))
        or (request.headers.get("x-tenant-id", "").strip() if request else "")
        or "uyol-tenant-01"
    )
    eff_company = (
        company_id
        or _extract_attr_str(obj, ("company_id",))
        or (request.headers.get("x-company-id", "").strip() if request else "")
    )
    if eff_company.upper() == "ALL":
        eff_company = ""

    auth_header = (request.headers.get("authorization") or "").strip() if request else ""

    body: dict[str, Any] = {
        "tenant_id": eff_tenant[:64],
        "company_id": eff_company[:64],
        "service_code": service_code[:48],
        "service_label": SERVICE_LABELS.get(service_code, service_code),
        "entity_type": entity_type[:64],
        "entity_label": entity_label[:120],
        "entity_id": str(entity_id)[:120],
        "title": (title or f"{entity_label} #{entity_id}")[:240],
        "subtitle": (subtitle or "")[:300],
        "summary": summary or {},
        "payload": snap_payload,
        "restore_mode": restore_mode,
        "actor_user_id": actor_user_id[:64],
        "actor_name": actor_name[:120],
        "actor_email": actor_email[:180],
        "actor_role": actor_role[:40],
        "authorization": auth_header,
    }
    if retention_days is not None:
        body["retention_days"] = int(retention_days)

    # Fast in-process path when called inside 00-admin itself
    if _LOCAL_CAPTURE_CALLBACK is not None:
        try:
            return await _LOCAL_CAPTURE_CALLBACK(body)
        except Exception as exc:
            print(f"[recycle_bin] Local capture warning ({service_code}/{entity_type}): {exc}")
            return None

    base_url = (admin_service_url or os.getenv("ADMIN_SERVICE_URL") or DEFAULT_ADMIN_SERVICE_URL).rstrip("/")
    secret = internal_sync_secret or os.getenv("INTERNAL_SYNC_SECRET") or DEFAULT_INTERNAL_SYNC_SECRET
    headers = {"x-internal-sync-secret": secret}
    if auth_header:
        headers["authorization"] = auth_header

    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            resp = await client.post(
                f"{base_url}/api/v1/admin/recycle-bin/internal/capture",
                json=body,
                headers=headers,
            )
            if resp.status_code < 400:
                return resp.json()
            print(f"[recycle_bin] Capture HTTP {resp.status_code} ({service_code}/{entity_type}): {resp.text[:200]}")
    except Exception as exc:
        print(f"[recycle_bin] Capture failed ({service_code}/{entity_type}): {exc}")
    return None


class _InternalRestoreRequest(BaseModel):
    entity_type: str
    entity_id: str
    tenant_id: str = "uyol-tenant-01"
    company_id: str = ""
    payload: dict[str, Any] = Field(default_factory=dict)


class _InternalPurgeRequest(BaseModel):
    entity_type: str
    entity_id: str
    tenant_id: str = "uyol-tenant-01"
    company_id: str = ""
    payload: dict[str, Any] = Field(default_factory=dict)


def attach_recycle_bin_routes(
    app: FastAPI,
    get_db: Callable[..., Any],
    model_registry: dict[str, Any],
    *,
    custom_restore_handlers: Optional[
        dict[str, Callable[[AsyncSession, _InternalRestoreRequest], Awaitable[dict[str, Any]]]]
    ] = None,
    custom_purge_handlers: Optional[
        dict[str, Callable[[AsyncSession, _InternalPurgeRequest], Awaitable[dict[str, Any]]]]
    ] = None,
    internal_sync_secret: Optional[str] = None,
) -> None:
    """
    Attaches standardized internal Recycle Bin endpoints to a microservice:
      - POST /api/v1/internal/recycle-bin/restore
      - POST /api/v1/internal/recycle-bin/purge

    `model_registry` maps `entity_type` to either:
      - `ParentModel` (single table row), OR
      - `(ParentModel, {"child_key": ChildModel, ...})` (parent + ordered child rows).
    """

    def _check_secret(x_internal_sync_secret: Optional[str]) -> None:
        expected = internal_sync_secret or os.getenv("INTERNAL_SYNC_SECRET") or DEFAULT_INTERNAL_SYNC_SECRET
        if not x_internal_sync_secret or x_internal_sync_secret.strip() != expected:
            raise HTTPException(status_code=403, detail="Daxili sinxronizasiya icazəsi yoxdur.")

    @app.post("/api/v1/internal/recycle-bin/restore", include_in_schema=False)
    async def _internal_recycle_bin_restore(
        body: _InternalRestoreRequest,
        x_internal_sync_secret: Optional[str] = Header(default=None),
        db: AsyncSession = Depends(get_db),
    ):
        _check_secret(x_internal_sync_secret)
        etype = body.entity_type

        if custom_restore_handlers and etype in custom_restore_handlers:
            return await custom_restore_handlers[etype](db, body)

        spec = model_registry.get(etype)
        if spec is None:
            raise HTTPException(status_code=404, detail=f"Bərpa növü dəstəklənmir: {etype}")

        if isinstance(spec, tuple):
            parent_cls, child_map = spec
        else:
            parent_cls, child_map = spec, {}

        row_data = (body.payload or {}).get("row")
        if not isinstance(row_data, dict):
            raise HTTPException(status_code=400, detail="Bərpa üçün snapshot məlumatı tapılmadı.")

        kwargs = deserialize_sa_row(parent_cls, row_data)
        pk_cols = [c.key for c in sa_inspect(parent_cls).primary_key]
        if len(pk_cols) == 1 and pk_cols[0] in kwargs:
            existing = await db.get(parent_cls, kwargs[pk_cols[0]])
            if existing is not None:
                return {"restored": True, "already_exists": True, "entity_id": body.entity_id}

        try:
            parent_obj = parent_cls(**kwargs)
            db.add(parent_obj)
            await db.flush()

            children_payload = (body.payload or {}).get("children") or {}
            if isinstance(children_payload, dict) and isinstance(child_map, dict):
                for child_key, child_cls in child_map.items():
                    child_rows = children_payload.get(child_key) or []
                    for c_row in child_rows:
                        if isinstance(c_row, dict):
                            c_kwargs = deserialize_sa_row(child_cls, c_row)
                            db.add(child_cls(**c_kwargs))

            await db.commit()
            return {"restored": True, "entity_id": body.entity_id, "entity_type": etype}
        except IntegrityError as exc:
            await db.rollback()
            raise HTTPException(
                status_code=409,
                detail=f"Bu qeydi bərpa etmək mümkün olmadı — eyni unikal dəyərli (kod/e-poçt/nömrə) qeyd artıq mövcuddur: {str(exc.orig)[:160]}",
            )
        except Exception as exc:
            await db.rollback()
            raise HTTPException(status_code=500, detail=f"Bərpa xətası: {str(exc)[:200]}")

    @app.post("/api/v1/internal/recycle-bin/purge", include_in_schema=False)
    async def _internal_recycle_bin_purge(
        body: _InternalPurgeRequest,
        x_internal_sync_secret: Optional[str] = Header(default=None),
        db: AsyncSession = Depends(get_db),
    ):
        _check_secret(x_internal_sync_secret)
        etype = body.entity_type
        if custom_purge_handlers and etype in custom_purge_handlers:
            return await custom_purge_handlers[etype](db, body)
        return {"purged": True, "entity_id": body.entity_id, "entity_type": etype}
