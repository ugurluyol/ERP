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
    is_required: bool = False
    default_value: Optional[str] = None


class CellValueUpdate(BaseModel):
    value: Optional[str] = None


class TablePrefsUpdate(BaseModel):
    hidden_columns: list[str] = Field(default_factory=list)
    column_order: list[str] = Field(default_factory=list)


def create_dynamic_columns_router(
    *,
    service_name: str,
    get_db: Callable,
    tenant_id: str,
    storage_dir: Path,
    entity_table_map: dict[str, str],
) -> APIRouter:
    """
    Factory that builds a complete, microservice-local Dynamic Columns & Real DB DDL router
    mounted at /api/v1/schema on every U YOL microservice.
    """
    storage_dir.mkdir(parents=True, exist_ok=True)
    router = APIRouter(prefix="/api/v1/schema", tags=[f"{service_name}: Dinamik Cədvəl Sütunları & DB Update"])

    def _resolve_physical_table(entity_type: str) -> str:
        if entity_type in entity_table_map:
            return entity_table_map[entity_type]
        return ""

    @router.get("/tables")
    async def list_registered_tables(db: AsyncSession = Depends(get_db)):
        rows = (
            await db.execute(
                text("SELECT entity_type, COUNT(*) FROM uyol_dynamic_columns WHERE tenant_id=:tid GROUP BY entity_type"),
                {"tid": tenant_id},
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

    # IMPORTANT: Static /files/{file_id}/download route placed ABOVE /{entity_type}
    @router.get("/files/{file_id}/download")
    async def download_dynamic_file(file_id: str, db: AsyncSession = Depends(get_db)):
        row = (
            await db.execute(
                text(
                    "SELECT original_filename, stored_filename, content_type "
                    "FROM uyol_dynamic_files WHERE id=:fid AND tenant_id=:tid"
                ),
                {"fid": file_id, "tid": tenant_id},
            )
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Fayl tapılmadı.")
        file_path = storage_dir / row[1]
        if not file_path.exists():
            raise HTTPException(status_code=404, detail="Fayl diskdə tapılmadı.")
        return FileResponse(path=str(file_path), filename=row[0], media_type=row[2] or "application/octet-stream")

    @router.get("/{entity_type}")
    async def get_entity_schema(entity_type: str, db: AsyncSession = Depends(get_db)):
        phys_tbl = _resolve_physical_table(entity_type)
        exists, db_cols = await _table_exists_and_columns(db, phys_tbl)

        col_rows = (
            await db.execute(
                text(
                    "SELECT id, column_key, physical_column, label, data_type, options_json, "
                    "is_required, default_value, default_file_id, default_file_name, visible, order_index, created_at "
                    "FROM uyol_dynamic_columns "
                    "WHERE tenant_id=:tid AND entity_type=:et "
                    "ORDER BY order_index ASC, created_at ASC"
                ),
                {"tid": tenant_id, "et": entity_type},
            )
        ).fetchall()

        columns = [
            {
                "id": r[0],
                "column_key": r[1],
                "physical_column": r[2] or "",
                "label": r[3],
                "data_type": r[4],
                "options": json.loads(r[5] or "[]"),
                "is_required": bool(r[6]),
                "default_value": r[7],
                "default_file_id": r[8] or "",
                "default_file_name": r[9] or "",
                "visible": bool(r[10]),
                "order_index": int(r[11]),
                "created_at": r[12],
            }
            for r in col_rows
        ]

        pref_row = (
            await db.execute(
                text(
                    "SELECT hidden_columns_json, column_order_json "
                    "FROM uyol_dynamic_table_prefs WHERE tenant_id=:tid AND entity_type=:et"
                ),
                {"tid": tenant_id, "et": entity_type},
            )
        ).fetchone()
        hidden_columns = json.loads(pref_row[0] or "[]") if pref_row else []
        column_order = json.loads(pref_row[1] or "[]") if pref_row else []

        val_rows = (
            await db.execute(
                text(
                    "SELECT row_id, column_key, value_text, file_id, file_name "
                    "FROM uyol_dynamic_cell_values WHERE tenant_id=:tid AND entity_type=:et"
                ),
                {"tid": tenant_id, "et": entity_type},
            )
        ).fetchall()
        values_map: dict[str, dict[str, Any]] = {}
        for r in val_rows:
            values_map.setdefault(r[0], {})[r[1]] = {
                "value": r[2],
                "file_id": r[3] or "",
                "file_name": r[4] or "",
            }

        return {
            "service": service_name,
            "entity_type": entity_type,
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
        entity_type: str,
        label: str,
        column_key: Optional[str],
        data_type: str,
        options: list[str],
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

        # Ensure uniqueness
        dup = (
            await db.execute(
                text(
                    "SELECT id FROM uyol_dynamic_columns "
                    "WHERE tenant_id=:tid AND entity_type=:et AND column_key=:ck"
                ),
                {"tid": tenant_id, "et": entity_type, "ck": col_key},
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
                    "tid": tenant_id,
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
                "options_json, is_required, default_value, default_file_id, default_file_name, visible, order_index, created_at) "
                "VALUES (:id, :tid, :et, :pt, :ck, :pc, :lbl, :dt, :opts, :req, :dv, :dfid, :dfname, 1, 100, :ca)"
            ),
            {
                "id": col_id,
                "tid": tenant_id,
                "et": entity_type,
                "pt": phys_tbl,
                "ck": col_key,
                "pc": phys_col if db_updated else "",
                "lbl": clean_label,
                "dt": dtype,
                "opts": json.dumps(options, ensure_ascii=False),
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
            "entity_type": entity_type,
            "column_key": col_key,
            "physical_table": phys_tbl,
            "physical_column": phys_col if db_updated else "",
            "label": clean_label,
            "data_type": dtype,
            "options": options,
            "is_required": is_required,
            "default_value": validated_default,
            "default_file_id": default_file_id,
            "default_file_name": default_file_name,
            "visible": True,
            "order_index": 100,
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
        ctype = (request.headers.get("content-type") or "").lower()
        if "multipart/form-data" in ctype:
            form = await request.form()
            label = str(form.get("label") or "")
            column_key = str(form.get("column_key") or "") or None
            data_type = str(form.get("data_type") or "text")
            raw_opts = str(form.get("options") or "")
            options = [s.strip() for s in raw_opts.split(",") if s.strip()] if raw_opts else []
            is_required = str(form.get("is_required") or "false").lower() in ("true", "1", "yes", "on")
            default_value = str(form.get("default_value") or "") or None
            maybe_file = form.get("default_file")
            upload_obj = maybe_file if hasattr(maybe_file, "read") else None
            return await _create_column_impl(
                db=db,
                entity_type=entity_type,
                label=label,
                column_key=column_key,
                data_type=data_type,
                options=options,
                is_required=is_required,
                default_value=default_value,
                default_file=upload_obj,  # type: ignore[arg-type]
            )
        else:
            raw_json = await request.json()
            parsed = ColumnCreateJSON(**raw_json)
            return await _create_column_impl(
                db=db,
                entity_type=entity_type,
                label=parsed.label,
                column_key=parsed.column_key,
                data_type=parsed.data_type,
                options=parsed.options,
                is_required=parsed.is_required,
                default_value=parsed.default_value,
                default_file=None,
            )

    @router.delete("/{entity_type}/columns/{column_id}")
    async def delete_dynamic_column(entity_type: str, column_id: str, db: AsyncSession = Depends(get_db)):
        row = (
            await db.execute(
                text(
                    "SELECT id, column_key, physical_table, physical_column, label "
                    "FROM uyol_dynamic_columns WHERE id=:cid AND tenant_id=:tid AND entity_type=:et"
                ),
                {"cid": column_id, "tid": tenant_id, "et": entity_type},
            )
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Sütun tapılmadı.")

        col_key, phys_tbl, phys_col, label = row[1], row[2] or "", row[3] or "", row[4]

        # Clean stored cell values & files
        file_rows = (
            await db.execute(
                text(
                    "SELECT stored_filename FROM uyol_dynamic_files "
                    "WHERE tenant_id=:tid AND entity_type=:et AND column_key=:ck"
                ),
                {"tid": tenant_id, "et": entity_type, "ck": col_key},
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
            {"tid": tenant_id, "et": entity_type, "ck": col_key},
        )
        await db.execute(
            text("DELETE FROM uyol_dynamic_cell_values WHERE tenant_id=:tid AND entity_type=:et AND column_key=:ck"),
            {"tid": tenant_id, "et": entity_type, "ck": col_key},
        )
        await db.execute(
            text("DELETE FROM uyol_dynamic_columns WHERE id=:cid AND tenant_id=:tid"),
            {"cid": column_id, "tid": tenant_id},
        )

        # REAL DATABASE DDL: ALTER TABLE DROP COLUMN
        ddl_executed = ""
        db_updated = False
        if phys_tbl and phys_col:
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

    @router.put("/{entity_type}/rows/{row_id}/cells/{column_key}")
    async def update_cell_value(
        entity_type: str,
        row_id: str,
        column_key: str,
        body: CellValueUpdate,
        db: AsyncSession = Depends(get_db),
    ):
        col = (
            await db.execute(
                text(
                    "SELECT data_type, options_json, is_required, physical_table, physical_column "
                    "FROM uyol_dynamic_columns WHERE tenant_id=:tid AND entity_type=:et AND column_key=:ck"
                ),
                {"tid": tenant_id, "et": entity_type, "ck": column_key},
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
                {"tid": tenant_id, "et": entity_type, "rid": row_id, "ck": column_key},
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
                {"id": str(uuid4()), "tid": tenant_id, "et": entity_type, "rid": row_id, "ck": column_key, "v": validated, "ua": now_iso},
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
        file: UploadFile = File(...),
        db: AsyncSession = Depends(get_db),
    ):
        col = (
            await db.execute(
                text(
                    "SELECT data_type, physical_table, physical_column "
                    "FROM uyol_dynamic_columns WHERE tenant_id=:tid AND entity_type=:et AND column_key=:ck"
                ),
                {"tid": tenant_id, "et": entity_type, "ck": column_key},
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
                "tid": tenant_id,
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
                {"tid": tenant_id, "et": entity_type, "rid": row_id, "ck": column_key},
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
                {"id": str(uuid4()), "tid": tenant_id, "et": entity_type, "rid": row_id, "ck": column_key, "v": orig, "fid": file_id, "fn": orig, "ua": now_iso},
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
    async def save_table_preferences(entity_type: str, body: TablePrefsUpdate, db: AsyncSession = Depends(get_db)):
        now_iso = _utcnow_iso()
        existing = (
            await db.execute(
                text("SELECT 1 FROM uyol_dynamic_table_prefs WHERE tenant_id=:tid AND entity_type=:et"),
                {"tid": tenant_id, "et": entity_type},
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
                    "tid": tenant_id,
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
                    "tid": tenant_id,
                    "et": entity_type,
                    "hc": json.dumps(body.hidden_columns),
                    "co": json.dumps(body.column_order),
                    "ua": now_iso,
                },
            )
        await db.commit()
        return {"entity_type": entity_type, "hidden_columns": body.hidden_columns, "column_order": body.column_order}

    return router
