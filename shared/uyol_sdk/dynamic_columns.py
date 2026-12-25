from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

ALLOWED_DATA_TYPES = {"text", "number", "currency", "date", "boolean", "select", "file"}

SQL_TYPE_MAP = {
    "text": "TEXT",
    "number": "NUMERIC",
    "currency": "NUMERIC",
    "date": "TEXT",
    "boolean": "INTEGER",
    "select": "TEXT",
    "file": "TEXT",
}


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _slugify(label: str) -> str:
    trans = str.maketrans("əğıöşüçƏĞIÖŞÜÇ", "egiosucegiosuc")
    clean = label.translate(trans).lower()
    clean = re.sub(r"[^a-z0-9]+", "_", clean).strip("_")
    if not clean:
        clean = f"col_{uuid4().hex[:6]}"
    if clean[0].isdigit():
        clean = f"c_{clean}"
    return clean[:48]


def _safe_ident(ident: str) -> str:
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", ident):
        raise ValueError(f"Unsafe SQL identifier: {ident}")
    return ident


def _safe_filename(name: str) -> str:
    base = Path(name or "file.bin").name
    clean = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    return clean[:120] or "fayl.bin"


def _normalize_and_validate_value(
    data_type: str,
    raw_value: Optional[str],
    is_required: bool,
    options: list[str],
    has_file: bool = False,
    is_default_check: bool = False,
) -> Optional[str]:
    val = (raw_value or "").strip()

    if data_type == "file":
        if is_required and not has_file and not val:
            msg = (
                "Məcburi fayl sütunu üçün mütləq default fayl yüklənməli və ya default fayl dəyəri qeyd olunmalıdır."
                if is_default_check
                else "Bu fayl sütunu məcburidir — fayl yüklənməlidir."
            )
            raise HTTPException(status_code=422, detail=msg)
        return val or None

    if not val:
        if is_required:
            msg = (
                "Məcburi doldurulma seçildikdə mütləq Default dəyər qeyd olunmalıdır!"
                if is_default_check
                else "Bu sütun məcburidir və boş saxlanıla bilməz!"
            )
            raise HTTPException(status_code=422, detail=msg)
        return None

    if data_type in ("number", "currency"):
        try:
            float(val.replace(",", "."))
            return val.replace(",", ".")
        except ValueError:
            raise HTTPException(status_code=422, detail=f"«{val}» düzgün rəqəm formatında deyil.")

    if data_type == "boolean":
        low = val.lower()
        if low in ("true", "1", "yes", "bəli", "beli", "on"):
            return "true"
        if low in ("false", "0", "no", "xeyr", "off"):
            return "false"
        raise HTTPException(status_code=422, detail="Bəli/Xeyr sütunu üçün dəyər 'true' (Bəli) və ya 'false' (Xeyr) olmalıdır.")

    if data_type == "date":
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", val):
            raise HTTPException(status_code=422, detail="Tarix YYYY-AA-GG formatında olmalıdır (məs: 2026-12-15).")
        return val

    if data_type == "select" and options:
        if val not in options:
            raise HTTPException(
                status_code=422,
                detail=f"Seçilmiş dəyər («{val}») siyahıdakı variantlardan biri olmalıdır: {', '.join(options)}",
            )
    return val


async def init_dynamic_columns_schema(engine: AsyncEngine) -> None:
    """Creates persistent metadata + cell value + file storage tables inside this microservice's DB."""
    ddl_statements = [
        """
        CREATE TABLE IF NOT EXISTS uyol_dynamic_columns (
            id TEXT PRIMARY KEY,
            tenant_id TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            physical_table TEXT DEFAULT '',
            column_key TEXT NOT NULL,
            physical_column TEXT DEFAULT '',
            label TEXT NOT NULL,
            data_type TEXT NOT NULL DEFAULT 'text',
            options_json TEXT DEFAULT '[]',
            target_forms_json TEXT DEFAULT '[]',
            is_required INTEGER NOT NULL DEFAULT 0,
            default_value TEXT,
            default_file_id TEXT DEFAULT '',
            default_file_name TEXT DEFAULT '',
            visible INTEGER NOT NULL DEFAULT 1,
            order_index INTEGER NOT NULL DEFAULT 100,
            created_at TEXT NOT NULL,
            UNIQUE(tenant_id, entity_type, column_key)
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS uyol_dynamic_cell_values (
            id TEXT PRIMARY KEY,
            tenant_id TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            row_id TEXT NOT NULL,
            column_key TEXT NOT NULL,
            value_text TEXT,
            file_id TEXT DEFAULT '',
            file_name TEXT DEFAULT '',
            updated_at TEXT NOT NULL,
            UNIQUE(tenant_id, entity_type, row_id, column_key)
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS uyol_dynamic_files (
            id TEXT PRIMARY KEY,
            tenant_id TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            row_id TEXT DEFAULT '',
            column_key TEXT NOT NULL,
            original_filename TEXT NOT NULL,
            stored_filename TEXT NOT NULL,
            content_type TEXT DEFAULT 'application/octet-stream',
            size_bytes INTEGER DEFAULT 0,
            created_at TEXT NOT NULL
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS uyol_dynamic_table_prefs (
            tenant_id TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            hidden_columns_json TEXT DEFAULT '[]',
            column_order_json TEXT DEFAULT '[]',
            updated_at TEXT NOT NULL,
            PRIMARY KEY (tenant_id, entity_type)
        )
        """,
    ]
    async with engine.begin() as conn:
        for stmt in ddl_statements:
            await conn.execute(text(stmt))

    # Idempotent migration for existing databases lacking target_forms_json
    try:
        async with engine.begin() as conn:
            await conn.execute(
                text("ALTER TABLE uyol_dynamic_columns ADD COLUMN target_forms_json TEXT DEFAULT '[]'")
            )
    except Exception:
        pass


async def _table_exists_and_columns(db: AsyncSession, table_name: str) -> tuple[bool, list[str]]:
    if not table_name:
        return False, []
    safe_tbl = _safe_ident(table_name)
    dialect = db.bind.dialect.name if db.bind else "sqlite"
    if dialect == "sqlite":
        res = await db.execute(
            text("SELECT name FROM sqlite_master WHERE type='table' AND name=:t"),
            {"t": safe_tbl},
        )
        if not res.scalar_one_or_none():
            return False, []
        cols_res = await db.execute(text(f'PRAGMA table_info("{safe_tbl}")'))
        return True, [row[1] for row in cols_res.fetchall()]
    else:
        res = await db.execute(
            text("SELECT column_name FROM information_schema.columns WHERE table_name=:t"),
            {"t": safe_tbl},
        )
        cols = [r[0] for r in res.fetchall()]
        return len(cols) > 0, cols


class ColumnCreateJSON(BaseModel):
    label: str = Field(..., min_length=1, max_length=120)
    column_key: Optional[str] = None
    data_type: str = "text"
    options: list[str] = Field(default_factory=list)
    target_forms: list[str] = Field(default_factory=list)
    is_required: bool = False
    default_value: Optional[str] = None


class ColumnUpdateJSON(BaseModel):
    label: Optional[str] = Field(default=None, min_length=1, max_length=120)
    options: Optional[list[str]] = None
    target_forms: Optional[list[str]] = None
    is_required: Optional[bool] = None
    default_value: Optional[str] = None
    visible: Optional[bool] = None
    order_index: Optional[int] = None


class CellValueUpdate(BaseModel):
    value: Optional[str] = None


class BatchCellsUpdate(BaseModel):
    cells: dict[str, Optional[str]] = Field(default_factory=dict)


class TablePrefsUpdate(BaseModel):
    hidden_columns: list[str] = Field(default_factory=list)
    column_order: list[str] = Field(default_factory=list)


def _clean_target_forms(raw: list[str] | None) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for item in raw or []:
        cleaned = re.sub(r"[^a-zA-Z0-9_.:-]+", "", str(item).strip())[:64]
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            out.append(cleaned)
    return out


def create_dynamic_columns_router(
    *,
    service_name: str,
    get_db: Callable,
    tenant_id: str,
    storage_dir: Path,
    entity_table_map: dict[str, str],
    actor_resolver: Optional[Callable] = None,
) -> APIRouter:
    """
    Factory that builds a complete, multi-tenant Dynamic Columns & Target-Form Input router
    mounted at /api/v1/schema on every U YOL microservice.
    """
    storage_dir.mkdir(parents=True, exist_ok=True)
    router = APIRouter(prefix="/api/v1/schema", tags=[f"{service_name}: Dinamik Cədvəl Sütunları & DB Update"])

    async def _resolve_ctx(request: Request) -> dict[str, Any]:
        auth_hdr = (request.headers.get("authorization") or "").strip()
        if auth_hdr.lower().startswith("bearer "):
            raw_token = auth_hdr[7:].strip()
            if raw_token:
                if actor_resolver is not None:
                    resolved = await actor_resolver(request)
                    if resolved:
                        return {
                            "authenticated": True,
                            "tenant_id": str(resolved.get("tenant_id") or tenant_id),
                            "is_owner_or_super": bool(resolved.get("is_owner_or_super", False)),
                            "permissions": set(resolved.get("permissions") or []),
                        }
                try:
                    from uyol_sdk.service_licenses import _verify_token_identity

                    ident = await _verify_token_identity(raw_token)
                    if ident:
                        return {
                            "authenticated": True,
                            "tenant_id": str(ident.get("tenant_id") or tenant_id),
                            "is_owner_or_super": bool(ident.get("is_owner_or_super", False)),
                            "permissions": set(ident.get("action_permissions") or []),
                        }
                except Exception:
                    pass
        return {
            "authenticated": False,
            "tenant_id": tenant_id,
            "is_owner_or_super": True,
            "permissions": set(),
        }

    def _require_perm(ctx: dict[str, Any], perm_key: str, detail: str) -> None:
        if not ctx.get("authenticated"):
            return
        if ctx.get("is_owner_or_super"):
            return
        if perm_key not in (ctx.get("permissions") or set()):
            raise HTTPException(status_code=403, detail=detail)

    def _resolve_physical_table(entity_type: str) -> str:
        if entity_type in entity_table_map:
            return entity_table_map[entity_type]
        return ""

    @router.get("/tables")
    async def list_registered_tables(request: Request, db: AsyncSession = Depends(get_db)):
        ctx = await _resolve_ctx(request)
        eff_tid = ctx["tenant_id"]
        rows = (
            await db.execute(
                text("SELECT entity_type, COUNT(*) FROM uyol_dynamic_columns WHERE tenant_id=:tid GROUP BY entity_type"),
                {"tid": eff_tid},
            )
        ).fetchall()
        counts = {r[0]: int(r[1]) for r in rows}
        return {
            "service": service_name,
            "tables": [
                {"entity_type": et, "physical_table": tbl, "custom_columns_count": counts.get(et, 0)}
                for et, tbl in entity_table_map.items()
            ],
        }

    @router.get("/by-target/{target_form_id}")
    async def list_columns_by_target_form(
        target_form_id: str,
        request: Request,
        db: AsyncSession = Depends(get_db),
    ):
        """Returns all custom columns bound as inputs to a specific task form ID for the caller's company."""
        ctx = await _resolve_ctx(request)
        eff_tid = ctx["tenant_id"]
        rows = (
            await db.execute(
                text(
                    "SELECT id, entity_type, column_key, physical_column, label, data_type, options_json, "
                    "target_forms_json, is_required, default_value, default_file_id, default_file_name, visible, order_index, created_at "
                    "FROM uyol_dynamic_columns "
                    "WHERE tenant_id=:tid AND visible=1 "
                    "ORDER BY order_index ASC, created_at ASC"
                ),
                {"tid": eff_tid},
            )
        ).fetchall()
        matched: list[dict[str, Any]] = []
        for r in rows:
            tforms = json.loads(r[7] or "[]")
            if target_form_id in tforms:
                matched.append(
                    {
                        "id": r[0],
                        "entity_type": r[1],
                        "column_key": r[2],
                        "physical_column": r[3] or "",
                        "label": r[4],
                        "data_type": r[5],
                        "options": json.loads(r[6] or "[]"),
                        "target_forms": tforms,
                        "is_required": bool(r[8]),
                        "default_value": r[9],
                        "default_file_id": r[10] or "",
                        "default_file_name": r[11] or "",
                        "visible": bool(r[12]),
                        "order_index": int(r[13]),
                        "created_at": r[14],
                    }
                )
        return {
            "service": service_name,
            "target_form_id": target_form_id,
            "total": len(matched),
            "columns": matched,
        }

    # IMPORTANT: Static /files/{file_id}/download route placed ABOVE /{entity_type}
    @router.get("/files/{file_id}/download")
    async def download_dynamic_file(file_id: str, request: Request, db: AsyncSession = Depends(get_db)):
        ctx = await _resolve_ctx(request)
        eff_tid = ctx["tenant_id"]
        row = (
            await db.execute(
                text(
                    "SELECT original_filename, stored_filename, content_type "
                    "FROM uyol_dynamic_files WHERE id=:fid AND tenant_id=:tid"
                ),
                {"fid": file_id, "tid": eff_tid},
            )
        ).fetchone()
        if not row:
            # Fallback to default tenant if file was uploaded without auth header
            row = (
                await db.execute(
                    text(
                        "SELECT original_filename, stored_filename, content_type "
                        "FROM uyol_dynamic_files WHERE id=:fid"
                    ),
                    {"fid": file_id},
                )
            ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Fayl tapılmadı.")
        file_path = storage_dir / row[1]
        if not file_path.exists():
            raise HTTPException(status_code=404, detail="Fayl diskdə tapılmadı.")
        return FileResponse(path=str(file_path), filename=row[0], media_type=row[2] or "application/octet-stream")

    @router.get("/{entity_type}")
    async def get_entity_schema(entity_type: str, request: Request, db: AsyncSession = Depends(get_db)):
        ctx = await _resolve_ctx(request)
        eff_tid = ctx["tenant_id"]
        phys_tbl = _resolve_physical_table(entity_type)
        exists, db_cols = await _table_exists_and_columns(db, phys_tbl)

        col_rows = (
            await db.execute(
                text(
                    "SELECT id, column_key, physical_column, label, data_type, options_json, "
                    "target_forms_json, is_required, default_value, default_file_id, default_file_name, visible, order_index, created_at "
                    "FROM uyol_dynamic_columns "
                    "WHERE tenant_id=:tid AND entity_type=:et "
                    "ORDER BY order_index ASC, created_at ASC"
                ),
                {"tid": eff_tid, "et": entity_type},
            )
        ).fetchall()

        val_rows = (
            await db.execute(
                text(
                    "SELECT row_id, column_key, value_text, file_id, file_name "
                    "FROM uyol_dynamic_cell_values WHERE tenant_id=:tid AND entity_type=:et"
                ),
                {"tid": eff_tid, "et": entity_type},
            )
        ).fetchall()
        values_map: dict[str, dict[str, Any]] = {}
        filled_counts: dict[str, int] = {}
        for r in val_rows:
            values_map.setdefault(r[0], {})[r[1]] = {
                "value": r[2],
                "file_id": r[3] or "",
                "file_name": r[4] or "",
            }
            if (r[2] is not None and str(r[2]).strip() != "") or (r[3] or ""):
                filled_counts[r[1]] = filled_counts.get(r[1], 0) + 1

        columns = [
            {
                "id": r[0],
                "column_key": r[1],
                "physical_column": r[2] or "",
                "label": r[3],
                "data_type": r[4],
                "options": json.loads(r[5] or "[]"),
                "target_forms": json.loads(r[6] or "[]"),
                "is_required": bool(r[7]),
                "default_value": r[8],
                "default_file_id": r[9] or "",
                "default_file_name": r[10] or "",
                "visible": bool(r[11]),
                "order_index": int(r[12]),
                "created_at": r[13],
                "filled_rows_count": filled_counts.get(r[1], 0),
            }
            for r in col_rows
        ]

        pref_row = (
            await db.execute(
                text(
                    "SELECT hidden_columns_json, column_order_json "
                    "FROM uyol_dynamic_table_prefs WHERE tenant_id=:tid AND entity_type=:et"
                ),
                {"tid": eff_tid, "et": entity_type},
            )
        ).fetchone()
        hidden_columns = json.loads(pref_row[0] or "[]") if pref_row else []
        column_order = json.loads(pref_row[1] or "[]") if pref_row else []

        return {
            "service": service_name,
            "entity_type": entity_type,
            "tenant_id": eff_tid,
            "physical_table": phys_tbl if exists else "",
            "db_columns": db_cols,
            "columns": columns,
            "custom_columns": columns,  # backward-compatible alias
            "hidden_columns": hidden_columns,
            "column_order": column_order,
            "values": values_map,
        }

    async def _create_column_impl(
        *,
        db: AsyncSession,
        eff_tid: str,
        entity_type: str,
        label: str,
        column_key: Optional[str],
        data_type: str,
        options: list[str],
        target_forms: list[str],
        is_required: bool,
        default_value: Optional[str],
        default_file: Optional[UploadFile],
    ) -> dict[str, Any]:
        dtype = (data_type or "text").strip().lower()
        if dtype not in ALLOWED_DATA_TYPES:
            raise HTTPException(
                status_code=422,
                detail=f"Dəstəklənməyən məlumat növü: {dtype}. İcazə verilənlər: {', '.join(sorted(ALLOWED_DATA_TYPES))}",
            )

        clean_label = label.strip()
        if not clean_label:
            raise HTTPException(status_code=422, detail="Sütun adı boş ola bilməz.")

        clean_targets = _clean_target_forms(target_forms)
        has_uploaded_default = default_file is not None and bool(default_file.filename)
        validated_default = _normalize_and_validate_value(
            data_type=dtype,
            raw_value=default_value,
            is_required=is_required,
            options=options,
            has_file=has_uploaded_default,
            is_default_check=True,
        )

        col_key = _slugify(column_key or clean_label)
        phys_col = _safe_ident(f"custom_{col_key}")

        # Ensure uniqueness per company (tenant)
        dup = (
            await db.execute(
                text(
                    "SELECT id FROM uyol_dynamic_columns "
                    "WHERE tenant_id=:tid AND entity_type=:et AND column_key=:ck"
                ),
                {"tid": eff_tid, "et": entity_type, "ck": col_key},
            )
        ).fetchone()
        if dup:
            raise HTTPException(status_code=409, detail=f"«{clean_label}» adlı sütun artıq mövcuddur.")

        default_file_id = ""
        default_file_name = ""
        if has_uploaded_default and default_file is not None:
            raw_bytes = await default_file.read()
            default_file_id = str(uuid4())
            orig = _safe_filename(default_file.filename or "default.bin")
            stored = f"{default_file_id}_{orig}"
            (storage_dir / stored).write_bytes(raw_bytes)
            default_file_name = orig
            await db.execute(
                text(
                    "INSERT INTO uyol_dynamic_files "
                    "(id, tenant_id, entity_type, row_id, column_key, original_filename, stored_filename, content_type, size_bytes, created_at) "
                    "VALUES (:id, :tid, :et, '__default__', :ck, :orig, :stored, :ct, :sz, :ca)"
                ),
                {
                    "id": default_file_id,
                    "tid": eff_tid,
                    "et": entity_type,
                    "ck": col_key,
                    "orig": orig,
                    "stored": stored,
                    "ct": default_file.content_type or "application/octet-stream",
                    "sz": len(raw_bytes),
                    "ca": _utcnow_iso(),
                },
            )
            if not validated_default:
                validated_default = orig

        # REAL DATABASE SCHEMA UPDATE (ALTER TABLE ADD COLUMN + Backfill existing rows!)
        phys_tbl = _resolve_physical_table(entity_type)
        ddl_executed = ""
        db_updated = False
        backfilled_rows = 0

        if phys_tbl:
            exists, existing_db_cols = await _table_exists_and_columns(db, phys_tbl)
            if exists:
                safe_tbl = _safe_ident(phys_tbl)
                sql_type = SQL_TYPE_MAP.get(dtype, "TEXT")
                if phys_col not in existing_db_cols:
                    ddl_sql = f'ALTER TABLE "{safe_tbl}" ADD COLUMN "{phys_col}" {sql_type}'
                    await db.execute(text(ddl_sql))
                    ddl_executed = ddl_sql
                    db_updated = True
                else:
                    ddl_executed = f'COLUMN "{phys_col}" ALREADY EXISTS ON "{safe_tbl}"'
                    db_updated = True

                # Backfill default value into existing rows of the physical table!
                if validated_default is not None or default_file_name:
                    backfill_val: Any = validated_default if validated_default is not None else default_file_name
                    if dtype == "boolean":
                        backfill_val = 1 if str(backfill_val).lower() == "true" else 0
                    elif dtype in ("number", "currency"):
                        backfill_val = float(backfill_val)
                    upd_res = await db.execute(
                        text(f'UPDATE "{safe_tbl}" SET "{phys_col}" = :dv WHERE "{phys_col}" IS NULL'),
                        {"dv": backfill_val},
                    )
                    backfilled_rows = int(upd_res.rowcount or 0)

        col_id = str(uuid4())
        now_iso = _utcnow_iso()
        await db.execute(
            text(
                "INSERT INTO uyol_dynamic_columns "
                "(id, tenant_id, entity_type, physical_table, column_key, physical_column, label, data_type, "
                "options_json, target_forms_json, is_required, default_value, default_file_id, default_file_name, visible, order_index, created_at) "
                "VALUES (:id, :tid, :et, :pt, :ck, :pc, :lbl, :dt, :opts, :tforms, :req, :dv, :dfid, :dfname, 1, 100, :ca)"
            ),
            {
                "id": col_id,
                "tid": eff_tid,
                "et": entity_type,
                "pt": phys_tbl,
                "ck": col_key,
                "pc": phys_col if db_updated else "",
                "lbl": clean_label,
                "dt": dtype,
                "opts": json.dumps(options, ensure_ascii=False),
                "tforms": json.dumps(clean_targets, ensure_ascii=False),
                "req": 1 if is_required else 0,
                "dv": validated_default,
                "dfid": default_file_id,
                "dfname": default_file_name,
                "ca": now_iso,
            },
        )
        await db.commit()

        return {
            "id": col_id,
            "tenant_id": eff_tid,
            "entity_type": entity_type,
            "column_key": col_key,
            "physical_table": phys_tbl,
            "physical_column": phys_col if db_updated else "",
            "label": clean_label,
            "data_type": dtype,
            "options": options,
            "target_forms": clean_targets,
            "is_required": is_required,
            "default_value": validated_default,
            "default_file_id": default_file_id,
            "default_file_name": default_file_name,
            "visible": True,
            "order_index": 100,
            "filled_rows_count": 0,
            "db_updated": db_updated,
            "ddl_executed": ddl_executed,
            "backfilled_rows": backfilled_rows,
        }

    @router.post("/{entity_type}/columns")
    async def create_dynamic_column(
        entity_type: str,
        request: Request,
        db: AsyncSession = Depends(get_db),
    ):
        ctx = await _resolve_ctx(request)
        _require_perm(ctx, "tables.columns.add", "Cədvələ yeni sütun əlavə etmək üçün «tables.columns.add» icazəsi tələb olunur.")

        ctype = (request.headers.get("content-type") or "").lower()
        if "multipart/form-data" in ctype:
            form = await request.form()
            label = str(form.get("label") or "")
            column_key = str(form.get("column_key") or "") or None
            data_type = str(form.get("data_type") or "text")
            raw_opts = str(form.get("options") or "")
            options = [s.strip() for s in raw_opts.split(",") if s.strip()] if raw_opts else []
            raw_targets = str(form.get("target_forms") or "")
            target_forms = [s.strip() for s in raw_targets.split(",") if s.strip()] if raw_targets else []
            if target_forms:
                _require_perm(
                    ctx,
                    "tables.columns.bind_inputs",
                    "Yeni sütunun input yerini (formunu) seçmək üçün «tables.columns.bind_inputs» icazəsi tələb olunur.",
                )
            is_required = str(form.get("is_required") or "false").lower() in ("true", "1", "yes", "on")
            default_value = str(form.get("default_value") or "") or None
            maybe_file = form.get("default_file")
            upload_obj = maybe_file if hasattr(maybe_file, "read") else None
            return await _create_column_impl(
                db=db,
                eff_tid=ctx["tenant_id"],
                entity_type=entity_type,
                label=label,
                column_key=column_key,
                data_type=data_type,
                options=options,
                target_forms=target_forms,
                is_required=is_required,
                default_value=default_value,
                default_file=upload_obj,  # type: ignore[arg-type]
            )
        else:
            raw_json = await request.json()
            parsed = ColumnCreateJSON(**raw_json)
            if parsed.target_forms:
                _require_perm(
                    ctx,
                    "tables.columns.bind_inputs",
                    "Yeni sütunun input yerini (formunu) seçmək üçün «tables.columns.bind_inputs» icazəsi tələb olunur.",
                )
            return await _create_column_impl(
                db=db,
                eff_tid=ctx["tenant_id"],
                entity_type=entity_type,
                label=parsed.label,
                column_key=parsed.column_key,
                data_type=parsed.data_type,
                options=parsed.options,
                target_forms=parsed.target_forms,
                is_required=parsed.is_required,
                default_value=parsed.default_value,
                default_file=None,
            )

    @router.patch("/{entity_type}/columns/{column_id}")
    async def update_dynamic_column(
        entity_type: str,
        column_id: str,
        body: ColumnUpdateJSON,
        request: Request,
        db: AsyncSession = Depends(get_db),
    ):
        ctx = await _resolve_ctx(request)
        eff_tid = ctx["tenant_id"]
        updates = body.model_dump(exclude_none=True)
        if not updates:
            raise HTTPException(status_code=422, detail="Yenilənəcək sahə göndərilməyib.")
        if set(updates.keys()) == {"target_forms"}:
            if ctx.get("authenticated") and not ctx.get("is_owner_or_super"):
                perms = ctx.get("permissions") or set()
                if "tables.columns.bind_inputs" not in perms and "tables.columns.edit_placement" not in perms:
                    raise HTTPException(
                        status_code=403,
                        detail="Sütunun input yerlərini dəyişmək üçün «tables.columns.bind_inputs» və ya «tables.columns.edit_placement» icazəsi tələb olunur.",
                    )
        else:
            _require_perm(
                ctx,
                "tables.columns.edit_placement",
                "Xüsusi sütun parametrlərini dəyişmək üçün «tables.columns.edit_placement» icazəsi tələb olunur.",
            )

        row = (
            await db.execute(
                text(
                    "SELECT id, column_key, label, data_type, options_json, target_forms_json, is_required, default_value, visible, order_index "
                    "FROM uyol_dynamic_columns WHERE id=:cid AND tenant_id=:tid AND entity_type=:et"
                ),
                {"cid": column_id, "tid": eff_tid, "et": entity_type},
            )
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Xüsusi sütun tapılmadı.")

        new_label = updates["label"].strip() if "label" in updates else row[2]
        new_opts = updates["options"] if "options" in updates else json.loads(row[4] or "[]")
        new_tforms = _clean_target_forms(updates["target_forms"]) if "target_forms" in updates else json.loads(row[5] or "[]")
        new_req = bool(updates["is_required"]) if "is_required" in updates else bool(row[6])
        new_dv = updates["default_value"] if "default_value" in updates else row[7]
        new_vis = bool(updates["visible"]) if "visible" in updates else bool(row[8])
        new_ord = int(updates["order_index"]) if "order_index" in updates else int(row[9])

        await db.execute(
            text(
                "UPDATE uyol_dynamic_columns "
                "SET label=:lbl, options_json=:opts, target_forms_json=:tforms, "
                "is_required=:req, default_value=:dv, visible=:vis, order_index=:ord "
                "WHERE id=:cid AND tenant_id=:tid"
            ),
            {
                "lbl": new_label,
                "opts": json.dumps(new_opts, ensure_ascii=False),
                "tforms": json.dumps(new_tforms, ensure_ascii=False),
                "req": 1 if new_req else 0,
                "dv": new_dv,
                "vis": 1 if new_vis else 0,
                "ord": new_ord,
                "cid": column_id,
                "tid": eff_tid,
            },
        )
        await db.commit()
        return {
            "id": column_id,
            "entity_type": entity_type,
            "column_key": row[1],
            "label": new_label,
            "data_type": row[3],
            "options": new_opts,
            "target_forms": new_tforms,
            "is_required": new_req,
            "default_value": new_dv,
            "visible": new_vis,
            "order_index": new_ord,
        }

    @router.delete("/{entity_type}/columns/{column_id}")
    async def delete_dynamic_column(
        entity_type: str,
        column_id: str,
        request: Request,
        db: AsyncSession = Depends(get_db),
    ):
        ctx = await _resolve_ctx(request)
        _require_perm(ctx, "tables.columns.delete", "Əlavə olunmuş sütunu silmək üçün «tables.columns.delete» icazəsi tələb olunur.")
        eff_tid = ctx["tenant_id"]

        row = (
            await db.execute(
                text(
                    "SELECT id, column_key, physical_table, physical_column, label "
                    "FROM uyol_dynamic_columns WHERE id=:cid AND tenant_id=:tid AND entity_type=:et"
                ),
                {"cid": column_id, "tid": eff_tid, "et": entity_type},
            )
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Sütun tapılmadı.")

        col_key, phys_tbl, phys_col, label = row[1], row[2] or "", row[3] or "", row[4]

        # Clean stored cell values & files for this company only
        file_rows = (
            await db.execute(
                text(
                    "SELECT stored_filename FROM uyol_dynamic_files "
                    "WHERE tenant_id=:tid AND entity_type=:et AND column_key=:ck"
                ),
                {"tid": eff_tid, "et": entity_type, "ck": col_key},
            )
        ).fetchall()
        for fr in file_rows:
            fp = storage_dir / fr[0]
            if fp.exists():
                try:
                    fp.unlink()
                except OSError:
                    pass

        await db.execute(
            text("DELETE FROM uyol_dynamic_files WHERE tenant_id=:tid AND entity_type=:et AND column_key=:ck"),
            {"tid": eff_tid, "et": entity_type, "ck": col_key},
        )
        await db.execute(
            text("DELETE FROM uyol_dynamic_cell_values WHERE tenant_id=:tid AND entity_type=:et AND column_key=:ck"),
            {"tid": eff_tid, "et": entity_type, "ck": col_key},
        )
        await db.execute(
            text("DELETE FROM uyol_dynamic_columns WHERE id=:cid AND tenant_id=:tid"),
            {"cid": column_id, "tid": eff_tid},
        )

        # REAL DATABASE DDL: ALTER TABLE DROP COLUMN (only if no other tenant uses this physical column!)
        ddl_executed = ""
        db_updated = False
        if phys_tbl and phys_col:
            other_use = (
                await db.execute(
                    text(
                        "SELECT 1 FROM uyol_dynamic_columns "
                        "WHERE entity_type=:et AND physical_column=:pc AND tenant_id!=:tid LIMIT 1"
                    ),
                    {"et": entity_type, "pc": phys_col, "tid": eff_tid},
                )
            ).fetchone()
            if not other_use:
                exists, existing_cols = await _table_exists_and_columns(db, phys_tbl)
                if exists and phys_col in existing_cols:
                    safe_tbl = _safe_ident(phys_tbl)
                    safe_col = _safe_ident(phys_col)
                    ddl_sql = f'ALTER TABLE "{safe_tbl}" DROP COLUMN "{safe_col}"'
                    try:
                        await db.execute(text(ddl_sql))
                        ddl_executed = ddl_sql
                        db_updated = True
                    except Exception as exc:
                        ddl_executed = f"METADATA_REMOVED (DDL fallback: {exc})"

        await db.commit()
        return {
            "deleted": True,
            "id": column_id,
            "label": label,
            "db_updated": db_updated,
            "ddl_executed": ddl_executed,
        }

    @router.post("/{entity_type}/rows/{row_id}/cells/batch")
    async def update_cells_batch(
        entity_type: str,
        row_id: str,
        body: BatchCellsUpdate,
        request: Request,
        db: AsyncSession = Depends(get_db),
    ):
        """Saves multiple dynamic column cell values for a single row in one request (used by task forms)."""
        ctx = await _resolve_ctx(request)
        eff_tid = ctx["tenant_id"]
        now_iso = _utcnow_iso()
        saved: dict[str, Optional[str]] = {}

        for column_key, raw_val in (body.cells or {}).items():
            col = (
                await db.execute(
                    text(
                        "SELECT data_type, options_json, is_required, physical_table, physical_column "
                        "FROM uyol_dynamic_columns WHERE tenant_id=:tid AND entity_type=:et AND column_key=:ck"
                    ),
                    {"tid": eff_tid, "et": entity_type, "ck": column_key},
                )
            ).fetchone()
            if not col:
                continue
            dtype, opts_json, is_req, phys_tbl, phys_col = col[0], col[1], bool(col[2]), col[3] or "", col[4] or ""
            if dtype == "file":
                continue
            options = json.loads(opts_json or "[]")
            validated = _normalize_and_validate_value(
                data_type=dtype,
                raw_value=raw_val,
                is_required=is_req,
                options=options,
                has_file=False,
                is_default_check=False,
            )
            existing = (
                await db.execute(
                    text(
                        "SELECT id FROM uyol_dynamic_cell_values "
                        "WHERE tenant_id=:tid AND entity_type=:et AND row_id=:rid AND column_key=:ck"
                    ),
                    {"tid": eff_tid, "et": entity_type, "rid": row_id, "ck": column_key},
                )
            ).fetchone()
            if existing:
                await db.execute(
                    text("UPDATE uyol_dynamic_cell_values SET value_text=:v, updated_at=:ua WHERE id=:id"),
                    {"v": validated, "ua": now_iso, "id": existing[0]},
                )
            else:
                await db.execute(
                    text(
                        "INSERT INTO uyol_dynamic_cell_values "
                        "(id, tenant_id, entity_type, row_id, column_key, value_text, file_id, file_name, updated_at) "
                        "VALUES (:id, :tid, :et, :rid, :ck, :v, '', '', :ua)"
                    ),
                    {
                        "id": str(uuid4()),
                        "tid": eff_tid,
                        "et": entity_type,
                        "rid": row_id,
                        "ck": column_key,
                        "v": validated,
                        "ua": now_iso,
                    },
                )
            if phys_tbl and phys_col:
                exists, existing_cols = await _table_exists_and_columns(db, phys_tbl)
                if exists and phys_col in existing_cols and "id" in existing_cols:
                    safe_tbl = _safe_ident(phys_tbl)
                    safe_col = _safe_ident(phys_col)
                    db_val: Any = validated
                    if validated is not None:
                        if dtype == "boolean":
                            db_val = 1 if validated == "true" else 0
                        elif dtype in ("number", "currency"):
                            db_val = float(validated)
                    await db.execute(
                        text(f'UPDATE "{safe_tbl}" SET "{safe_col}" = :v WHERE id = :rid'),
                        {"v": db_val, "rid": row_id},
                    )
            saved[column_key] = validated

        await db.commit()
        return {"row_id": row_id, "entity_type": entity_type, "saved": saved}

    @router.put("/{entity_type}/rows/{row_id}/cells/{column_key}")
    async def update_cell_value(
        entity_type: str,
        row_id: str,
        column_key: str,
        body: CellValueUpdate,
        request: Request,
        db: AsyncSession = Depends(get_db),
    ):
        ctx = await _resolve_ctx(request)
        eff_tid = ctx["tenant_id"]
        col = (
            await db.execute(
                text(
                    "SELECT data_type, options_json, is_required, physical_table, physical_column "
                    "FROM uyol_dynamic_columns WHERE tenant_id=:tid AND entity_type=:et AND column_key=:ck"
                ),
                {"tid": eff_tid, "et": entity_type, "ck": column_key},
            )
        ).fetchone()
        if not col:
            raise HTTPException(status_code=404, detail="Xüsusi sütun tapılmadı.")

        dtype, opts_json, is_req, phys_tbl, phys_col = col[0], col[1], bool(col[2]), col[3] or "", col[4] or ""
        options = json.loads(opts_json or "[]")
        validated = _normalize_and_validate_value(
            data_type=dtype,
            raw_value=body.value,
            is_required=is_req,
            options=options,
            has_file=False,
            is_default_check=False,
        )

        now_iso = _utcnow_iso()
        existing = (
            await db.execute(
                text(
                    "SELECT id FROM uyol_dynamic_cell_values "
                    "WHERE tenant_id=:tid AND entity_type=:et AND row_id=:rid AND column_key=:ck"
                ),
                {"tid": eff_tid, "et": entity_type, "rid": row_id, "ck": column_key},
            )
        ).fetchone()
        if existing:
            await db.execute(
                text("UPDATE uyol_dynamic_cell_values SET value_text=:v, updated_at=:ua WHERE id=:id"),
                {"v": validated, "ua": now_iso, "id": existing[0]},
            )
        else:
            await db.execute(
                text(
                    "INSERT INTO uyol_dynamic_cell_values "
                    "(id, tenant_id, entity_type, row_id, column_key, value_text, file_id, file_name, updated_at) "
                    "VALUES (:id, :tid, :et, :rid, :ck, :v, '', '', :ua)"
                ),
                {"id": str(uuid4()), "tid": eff_tid, "et": entity_type, "rid": row_id, "ck": column_key, "v": validated, "ua": now_iso},
            )

        # Also update the real physical table column!
        if phys_tbl and phys_col:
            exists, existing_cols = await _table_exists_and_columns(db, phys_tbl)
            if exists and phys_col in existing_cols and "id" in existing_cols:
                safe_tbl = _safe_ident(phys_tbl)
                safe_col = _safe_ident(phys_col)
                db_val: Any = validated
                if validated is not None:
                    if dtype == "boolean":
                        db_val = 1 if validated == "true" else 0
                    elif dtype in ("number", "currency"):
                        db_val = float(validated)
                await db.execute(
                    text(f'UPDATE "{safe_tbl}" SET "{safe_col}" = :v WHERE id = :rid'),
                    {"v": db_val, "rid": row_id},
                )

        await db.commit()
        return {"row_id": row_id, "column_key": column_key, "value": validated, "db_updated": bool(phys_tbl and phys_col)}

    @router.post("/{entity_type}/rows/{row_id}/cells/{column_key}/upload")
    async def upload_cell_file(
        entity_type: str,
        row_id: str,
        column_key: str,
        request: Request,
        file: UploadFile = File(...),
        db: AsyncSession = Depends(get_db),
    ):
        ctx = await _resolve_ctx(request)
        eff_tid = ctx["tenant_id"]
        col = (
            await db.execute(
                text(
                    "SELECT data_type, physical_table, physical_column "
                    "FROM uyol_dynamic_columns WHERE tenant_id=:tid AND entity_type=:et AND column_key=:ck"
                ),
                {"tid": eff_tid, "et": entity_type, "ck": column_key},
            )
        ).fetchone()
        if not col:
            raise HTTPException(status_code=404, detail="Fayl sütunu tapılmadı.")
        dtype, phys_tbl, phys_col = col[0], col[1] or "", col[2] or ""
        if dtype != "file":
            raise HTTPException(status_code=400, detail="Bu sütun fayl növü deyil.")

        raw_bytes = await file.read()
        if not raw_bytes:
            raise HTTPException(status_code=400, detail="Boş fayl yüklənə bilməz.")

        file_id = str(uuid4())
        orig = _safe_filename(file.filename or "sened.bin")
        stored = f"{file_id}_{orig}"
        (storage_dir / stored).write_bytes(raw_bytes)
        now_iso = _utcnow_iso()

        await db.execute(
            text(
                "INSERT INTO uyol_dynamic_files "
                "(id, tenant_id, entity_type, row_id, column_key, original_filename, stored_filename, content_type, size_bytes, created_at) "
                "VALUES (:id, :tid, :et, :rid, :ck, :orig, :stored, :ct, :sz, :ca)"
            ),
            {
                "id": file_id,
                "tid": eff_tid,
                "et": entity_type,
                "rid": row_id,
                "ck": column_key,
                "orig": orig,
                "stored": stored,
                "ct": file.content_type or "application/octet-stream",
                "sz": len(raw_bytes),
                "ca": now_iso,
            },
        )

        existing = (
            await db.execute(
                text(
                    "SELECT id FROM uyol_dynamic_cell_values "
                    "WHERE tenant_id=:tid AND entity_type=:et AND row_id=:rid AND column_key=:ck"
                ),
                {"tid": eff_tid, "et": entity_type, "rid": row_id, "ck": column_key},
            )
        ).fetchone()
        if existing:
            await db.execute(
                text(
                    "UPDATE uyol_dynamic_cell_values "
                    "SET value_text=:v, file_id=:fid, file_name=:fn, updated_at=:ua WHERE id=:id"
                ),
                {"v": orig, "fid": file_id, "fn": orig, "ua": now_iso, "id": existing[0]},
            )
        else:
            await db.execute(
                text(
                    "INSERT INTO uyol_dynamic_cell_values "
                    "(id, tenant_id, entity_type, row_id, column_key, value_text, file_id, file_name, updated_at) "
                    "VALUES (:id, :tid, :et, :rid, :ck, :v, :fid, :fn, :ua)"
                ),
                {"id": str(uuid4()), "tid": eff_tid, "et": entity_type, "rid": row_id, "ck": column_key, "v": orig, "fid": file_id, "fn": orig, "ua": now_iso},
            )

        if phys_tbl and phys_col:
            exists, existing_cols = await _table_exists_and_columns(db, phys_tbl)
            if exists and phys_col in existing_cols and "id" in existing_cols:
                safe_tbl = _safe_ident(phys_tbl)
                safe_col = _safe_ident(phys_col)
                await db.execute(
                    text(f'UPDATE "{safe_tbl}" SET "{safe_col}" = :v WHERE id = :rid'),
                    {"v": f"{file_id}:{orig}", "rid": row_id},
                )

        await db.commit()
        return {
            "row_id": row_id,
            "column_key": column_key,
            "file_id": file_id,
            "file_name": orig,
            "size_bytes": len(raw_bytes),
            "download_url": f"/api/v1/schema/files/{file_id}/download",
            "db_updated": bool(phys_tbl and phys_col),
        }

    @router.put("/{entity_type}/preferences")
    async def save_table_preferences(
        entity_type: str,
        body: TablePrefsUpdate,
        request: Request,
        db: AsyncSession = Depends(get_db),
    ):
        ctx = await _resolve_ctx(request)
        eff_tid = ctx["tenant_id"]
        now_iso = _utcnow_iso()
        existing = (
            await db.execute(
                text("SELECT 1 FROM uyol_dynamic_table_prefs WHERE tenant_id=:tid AND entity_type=:et"),
                {"tid": eff_tid, "et": entity_type},
            )
        ).fetchone()
        if existing:
            await db.execute(
                text(
                    "UPDATE uyol_dynamic_table_prefs "
                    "SET hidden_columns_json=:hc, column_order_json=:co, updated_at=:ua "
                    "WHERE tenant_id=:tid AND entity_type=:et"
                ),
                {
                    "hc": json.dumps(body.hidden_columns),
                    "co": json.dumps(body.column_order),
                    "ua": now_iso,
                    "tid": eff_tid,
                    "et": entity_type,
                },
            )
        else:
            await db.execute(
                text(
                    "INSERT INTO uyol_dynamic_table_prefs "
                    "(tenant_id, entity_type, hidden_columns_json, column_order_json, updated_at) "
                    "VALUES (:tid, :et, :hc, :co, :ua)"
                ),
                {
                    "tid": eff_tid,
                    "et": entity_type,
                    "hc": json.dumps(body.hidden_columns),
                    "co": json.dumps(body.column_order),
                    "ua": now_iso,
                },
            )
        await db.commit()
        return {"entity_type": entity_type, "hidden_columns": body.hidden_columns, "column_order": body.column_order}

    return router
