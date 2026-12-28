from __future__ import annotations

from typing import Optional

from fastapi import Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine


def get_requested_company_id(request: Optional[Request], explicit_company_id: Optional[str] = None) -> Optional[str]:
    """
    Resolves the active Legal Entity (`company_id`) for a request.
    - Returns `None` when in Holding ("ALL" / all companies) view.
    - Returns the exact `company_id` string when filtered to a single Legal Entity.
    Precedence: explicit query/body param > `X-Company-Id` header.
    """
    raw = (explicit_company_id or "").strip()
    if not raw and request is not None:
        raw = (request.headers.get("x-company-id") or request.query_params.get("company_id") or "").strip()
    if not raw or raw.upper() in ("ALL", "*", "HOLDING", "NONE", "NULL"):
        return None
    return raw[:64]


async def ensure_columns_exist(
    engine: AsyncEngine,
    table_columns: dict[str, list[tuple[str, str]]],
) -> None:
    """
    Idempotently adds new columns (e.g., `company_id`, `owner_company_id`, `is_intercompany`)
    to existing PostgreSQL or SQLite tables without touching existing data.
    `table_columns`: { "table_name": [("col_name", "SQL_TYPE DEFAULT ..."), ...] }
    """
    dialect = engine.dialect.name
    async with engine.begin() as conn:
        for table_name, cols in table_columns.items():
            if dialect == "postgresql":
                for col_name, col_ddl in cols:
                    await conn.execute(
                        text(f'ALTER TABLE "{table_name}" ADD COLUMN IF NOT EXISTS "{col_name}" {col_ddl}')
                    )
            else:
                # SQLite: inspect PRAGMA table_info first
                res = await conn.execute(text(f'PRAGMA table_info("{table_name}")'))
                existing = {row[1] for row in res.fetchall()}
                for col_name, col_ddl in cols:
                    if col_name not in existing:
                        await conn.execute(
                            text(f'ALTER TABLE "{table_name}" ADD COLUMN "{col_name}" {col_ddl}')
                        )
