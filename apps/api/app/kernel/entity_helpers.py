from __future__ import annotations

import io
from typing import Any

from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.kernel.excel import export_rows_to_xlsx
from app.kernel.models import CustomColumnDefinition


async def get_merged_columns(
    db: AsyncSession,
    tenant_id: str,
    entity_type: str,
    builtin_columns: list[dict[str, str]],
) -> list[dict[str, Any]]:
    custom_cols = (
        await db.execute(
            select(CustomColumnDefinition)
            .where(
                CustomColumnDefinition.tenant_id == tenant_id,
                CustomColumnDefinition.entity_type == entity_type,
                CustomColumnDefinition.visible == True,  # noqa: E712
            )
            .order_by(CustomColumnDefinition.order_index, CustomColumnDefinition.created_at)
        )
    ).scalars().all()

    merged: list[dict[str, Any]] = [
        {**c, "is_custom": False} for c in builtin_columns
    ]
    for cc in custom_cols:
        merged.append(
            {
                "key": f"custom.{cc.column_key}",
                "label": cc.label,
                "is_custom": True,
            }
        )
    return merged


def xlsx_streaming_response(data: bytes, filename: str) -> StreamingResponse:
    return StreamingResponse(
        io.BytesIO(data),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
