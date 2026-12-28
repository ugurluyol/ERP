from __future__ import annotations

import io
import json
import os
import re
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Optional

REPO_ROOT = Path(__file__).resolve().parents[3]
SHARED_DIR = REPO_ROOT / "shared"
if str(SHARED_DIR) not in sys.path:
    sys.path.insert(0, str(SHARED_DIR))

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.aggregator import fetch_live_analytics_snapshot
from app.audit import record_analytics_audit
from app.catalog import (
    DEFAULT_LAYOUT_PRESETS,
    EXPORT_DATASET_BY_KEY,
    EXPORT_DATASET_CATALOG,
    WIDGET_BY_KEY,
    WIDGET_CATALOG,
)
from app.config import config
from app.database import AsyncSessionLocal, engine, get_db, init_db
from app.exporters import build_selective_excel, build_selective_pdf
from app.models import (
    AnalyticsAuditLog,
    AnalyticsDashboardLayout,
    AnalyticsExportHistory,
    AnalyticsExportPreset,
)
from app.seed import seed_analytics_data
from uyol_sdk.company_context import get_requested_company_id
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.service_licenses import attach_service_license_guard

ANALYTICS_ENTITY_TABLES = {
    "analytics_export_history": "analytics_export_history",
    "analytics_layouts": "analytics_dashboard_layouts",
    "analytics_presets": "analytics_export_presets",
    "analytics_explorer": "",
}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await init_dynamic_columns_schema(engine)
    async with AsyncSessionLocal() as db:
        await seed_analytics_data(db)
    yield


app = FastAPI(
    title="UYOL ERP — Servis 7: Statistika & Analitika (BI)",
    description="Bütün 6 servisdən canlı data analizi, fərdiləşdirilən əsas ekran şablonları və seçilmiş datalar üzrə Excel/PDF ixracı.",
    version=config.service_version,
    lifespan=lifespan,
)

def _parse_cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS", "").strip()
    if not raw:
        return ["http://localhost:3000", "http://127.0.0.1:3000", "*"]
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(x) for x in parsed]
    except Exception:
        pass
    return [x.strip() for x in raw.split(",") if x.strip()]


app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
attach_service_license_guard(app, "analytics")
app.include_router(
    create_dynamic_columns_router(
        service_name="07-analytics",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map=ANALYTICS_ENTITY_TABLES,
    )
)


# ============================================================================
# Schemas
# ============================================================================
class WidgetConfigItem(BaseModel):
    widget_key: str
    visible: bool = True
    width: str = "full"  # full | half
    order_index: int = 1


class LayoutCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    description: str = ""
    widgets_config: list[WidgetConfigItem]
    activate: bool = True


class LayoutUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    widgets_config: Optional[list[WidgetConfigItem]] = None


class DatasetSelection(BaseModel):
    dataset_key: str
    columns: list[str] = Field(default_factory=list)  # empty = all columns


class SelectiveExportRequest(BaseModel):
    report_title: str = Field(default="UYOL · Fərdi Analitik Hesabat", min_length=2, max_length=200)
    export_format: str = Field(default="xlsx")  # xlsx | pdf
    selections: list[DatasetSelection] = Field(..., min_length=1)


class ExportPresetCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    report_title: str = Field(default="UYOL · Analitik Hesabat", max_length=200)
    default_format: str = "xlsx"
    selections: list[DatasetSelection] = Field(..., min_length=1)


def _serialize_layout(row: AnalyticsDashboardLayout) -> dict[str, Any]:
    # Ensure any newly added catalog widgets are appended cleanly
    existing_keys = {w.get("widget_key") for w in (row.widgets_config or [])}
    normalized = list(row.widgets_config or [])
    next_idx = len(normalized) + 1
    for cat_w in WIDGET_CATALOG:
        if cat_w["widget_key"] not in existing_keys:
            normalized.append(
                {
                    "widget_key": cat_w["widget_key"],
                    "visible": False,
                    "width": cat_w["default_width"],
                    "order_index": next_idx,
                }
            )
            next_idx += 1
    normalized.sort(key=lambda x: x.get("order_index", 999))
    return {
        "id": row.id,
        "name": row.name,
        "description": row.description,
        "is_system_template": row.is_system_template,
        "is_active": row.is_active,
        "widgets_config": normalized,
        "visible_count": sum(1 for w in normalized if w.get("visible")),
        "created_by": row.created_by,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def _safe_filename(title: str, ext: str) -> str:
    trans = str.maketrans("əğıöşüçƏĞIÖŞÜÇ", "egiosucEGIOSUC")
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", title.translate(trans)).strip("_").lower()
    return f"{slug[:48] or 'uyol_statistika'}.{ext}"


# ============================================================================
# Health & Catalog
# ============================================================================
@app.get("/health")
async def health():
    return {"status": "ok", "service": config.service_name, "version": config.service_version}


@app.get("/api/v1/analytics/catalog")
async def get_catalog():
    return {
        "widgets": WIDGET_CATALOG,
        "export_datasets": EXPORT_DATASET_CATALOG,
    }


# ============================================================================
# Live Cross-Service Snapshot & Admin Statistics Hook
# ============================================================================
@app.get("/api/v1/analytics/snapshot")
async def get_live_snapshot(request: Request):
    req_cid = get_requested_company_id(request)
    snapshot = await fetch_live_analytics_snapshot(company_id=req_cid)
    return {
        **snapshot,
        "company_id": req_cid or "ALL",
        "widget_catalog": WIDGET_CATALOG,
        "export_catalog": EXPORT_DATASET_CATALOG,
    }


@app.get("/api/v1/analytics/statistics")
async def get_analytics_statistics(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    layouts = (
        await db.execute(select(AnalyticsDashboardLayout).where(AnalyticsDashboardLayout.tenant_id == tid))
    ).scalars().all()
    exports = (
        await db.execute(select(AnalyticsExportHistory).where(AnalyticsExportHistory.tenant_id == tid))
    ).scalars().all()
    presets = (
        await db.execute(select(AnalyticsExportPreset).where(AnalyticsExportPreset.tenant_id == tid))
    ).scalars().all()
    active_layout = next((l for l in layouts if l.is_active), None)
    return {
        "service": config.service_name,
        "kpis": {
            "dashboard_layouts_total": len(layouts),
            "custom_layouts_count": sum(1 for l in layouts if not l.is_system_template),
            "active_layout_name": active_layout.name if active_layout else "-",
            "export_presets_total": len(presets),
            "total_exports_generated": len(exports),
            "xlsx_exports_count": sum(1 for e in exports if e.export_format == "xlsx"),
            "pdf_exports_count": sum(1 for e in exports if e.export_format == "pdf"),
        },
    }


# ============================================================================
# Customizable Main Screen Layouts (CRUD + Activate + Reset)
# ============================================================================
@app.get("/api/v1/analytics/layouts")
async def list_layouts(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rows = (
        await db.execute(
            select(AnalyticsDashboardLayout)
            .where(AnalyticsDashboardLayout.tenant_id == tid)
            .order_by(desc(AnalyticsDashboardLayout.is_system_template), AnalyticsDashboardLayout.created_at)
        )
    ).scalars().all()
    return {
        "total": len(rows),
        "layouts": [_serialize_layout(r) for r in rows],
        "widget_catalog": WIDGET_CATALOG,
    }


@app.post("/api/v1/analytics/layouts")
async def create_layout(payload: LayoutCreate, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    clean_widgets = []
    for idx, w in enumerate(payload.widgets_config, start=1):
        if w.widget_key not in WIDGET_BY_KEY:
            raise HTTPException(status_code=400, detail=f"Naməlum vidcet açarı: {w.widget_key}")
        clean_widgets.append(
            {
                "widget_key": w.widget_key,
                "visible": w.visible,
                "width": "half" if w.width == "half" else "full",
                "order_index": idx,
            }
        )

    if payload.activate:
        existing = (
            await db.execute(select(AnalyticsDashboardLayout).where(AnalyticsDashboardLayout.tenant_id == tid))
        ).scalars().all()
        for row in existing:
            row.is_active = False

    new_layout = AnalyticsDashboardLayout(
        tenant_id=tid,
        name=payload.name.strip(),
        description=payload.description.strip(),
        is_system_template=False,
        is_active=payload.activate,
        widgets_config=clean_widgets,
        created_by="Elşən Məmmədov",
    )
    db.add(new_layout)
    await record_analytics_audit(
        db,
        action="LAYOUT_CREATED",
        entity_type="Ekran Şablonu",
        entity_ref=new_layout.name,
        summary=f"Yeni fərdi Statistika ekran şablonu yaradıldı: «{new_layout.name}»",
    )
    await db.commit()
    await db.refresh(new_layout)
    return _serialize_layout(new_layout)


@app.put("/api/v1/analytics/layouts/{layout_id}")
async def update_layout(layout_id: str, payload: LayoutUpdate, db: AsyncSession = Depends(get_db)):
    row = (
        await db.execute(
            select(AnalyticsDashboardLayout).where(
                AnalyticsDashboardLayout.id == layout_id,
                AnalyticsDashboardLayout.tenant_id == config.default_tenant_id,
            )
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Ekran şablonu tapılmadı.")

    if payload.name is not None:
        row.name = payload.name.strip()
    if payload.description is not None:
        row.description = payload.description.strip()
    if payload.widgets_config is not None:
        clean_widgets = []
        for idx, w in enumerate(payload.widgets_config, start=1):
            if w.widget_key not in WIDGET_BY_KEY:
                raise HTTPException(status_code=400, detail=f"Naməlum vidcet açarı: {w.widget_key}")
            clean_widgets.append(
                {
                    "widget_key": w.widget_key,
                    "visible": w.visible,
                    "width": "half" if w.width == "half" else "full",
                    "order_index": idx,
                }
            )
        row.widgets_config = clean_widgets

    await record_analytics_audit(
        db,
        action="LAYOUT_UPDATED",
        entity_type="Ekran Şablonu",
        entity_ref=row.name,
        summary=f"Statistika əsas ekran düzülüşü yeniləndi: «{row.name}»",
    )
    await db.commit()
    await db.refresh(row)
    return _serialize_layout(row)


@app.post("/api/v1/analytics/layouts/{layout_id}/activate")
async def activate_layout(layout_id: str, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rows = (
        await db.execute(select(AnalyticsDashboardLayout).where(AnalyticsDashboardLayout.tenant_id == tid))
    ).scalars().all()
    target = next((r for r in rows if r.id == layout_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Ekran şablonu tapılmadı.")
    for r in rows:
        r.is_active = r.id == layout_id
    await record_analytics_audit(
        db,
        action="LAYOUT_ACTIVATED",
        entity_type="Ekran Şablonu",
        entity_ref=target.name,
        summary=f"Aktiv Statistika ekran şablonu dəyişdirildi: «{target.name}»",
    )
    await db.commit()
    await db.refresh(target)
    return _serialize_layout(target)


@app.post("/api/v1/analytics/layouts/{layout_id}/reset")
async def reset_system_layout(layout_id: str, db: AsyncSession = Depends(get_db)):
    row = (
        await db.execute(
            select(AnalyticsDashboardLayout).where(
                AnalyticsDashboardLayout.id == layout_id,
                AnalyticsDashboardLayout.tenant_id == config.default_tenant_id,
            )
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Ekran şablonu tapılmadı.")
    default_match = next((p for p in DEFAULT_LAYOUT_PRESETS if p["name"] == row.name), DEFAULT_LAYOUT_PRESETS[0])
    row.widgets_config = default_match["widgets_config"]
    await db.commit()
    await db.refresh(row)
    return _serialize_layout(row)


@app.delete("/api/v1/analytics/layouts/{layout_id}")
async def delete_layout(layout_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    row = (
        await db.execute(
            select(AnalyticsDashboardLayout).where(
                AnalyticsDashboardLayout.id == layout_id,
                AnalyticsDashboardLayout.tenant_id == tid,
            )
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Ekran şablonu tapılmadı.")
    if row.is_system_template:
        raise HTTPException(status_code=400, detail="Sistem şablonunu silmək olmaz, lakin redaktə edə bilərsiniz.")
    was_active = row.is_active
    name = row.name
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="07-analytics",
        entity_type="analytics_layout",
        entity_label="BI Ekran Şablonu",
        entity_id=row.id,
        title=name,
        obj=row,
        request=request,
    )
    await db.delete(row)
    if was_active:
        fallback = (
            await db.execute(
                select(AnalyticsDashboardLayout).where(
                    AnalyticsDashboardLayout.tenant_id == tid,
                    AnalyticsDashboardLayout.is_system_template == True,  # noqa: E712
                )
            )
        ).scalars().first()
        if fallback:
            fallback.is_active = True
    await record_analytics_audit(
        db,
        action="LAYOUT_DELETED",
        entity_type="Ekran Şablonu",
        entity_ref=name,
        summary=f"Fərdi ekran şablonu silindi: «{name}»",
    )
    await db.commit()
    return {"deleted": True, "id": layout_id}


# ============================================================================
# Selective Multi-Dataset Excel & PDF Export Engine
# ============================================================================
@app.post("/api/v1/analytics/export")
async def export_selected_data(payload: SelectiveExportRequest, request: Request, db: AsyncSession = Depends(get_db)):
    fmt = payload.export_format.lower().strip()
    if fmt not in ("xlsx", "pdf"):
        raise HTTPException(status_code=400, detail="Format yalnız 'xlsx' (Excel) və ya 'pdf' ola bilər.")

    snapshot = await fetch_live_analytics_snapshot(company_id=get_requested_company_id(request))
    datasets_map: dict[str, list[dict]] = snapshot["datasets"]

    sections: list[dict[str, Any]] = []
    selected_ds_names: list[str] = []

    for sel in payload.selections:
        meta = EXPORT_DATASET_BY_KEY.get(sel.dataset_key)
        if not meta:
            raise HTTPException(status_code=400, detail=f"Naməlum data bölməsi: {sel.dataset_key}")

        all_cols = meta["columns"]
        if sel.columns:
            col_map = {c["key"]: c for c in all_cols}
            chosen_cols = [col_map[k] for k in sel.columns if k in col_map]
            if not chosen_cols:
                chosen_cols = all_cols
        else:
            chosen_cols = all_cols

        rows = datasets_map.get(sel.dataset_key, [])
        sections.append(
            {
                "dataset_key": sel.dataset_key,
                "label": meta["label"],
                "sheet_name": meta["sheet_name"],
                "columns": chosen_cols,
                "rows": rows,
            }
        )
        selected_ds_names.append(meta["label"])

    if fmt == "xlsx":
        file_bytes, total_rows = build_selective_excel(payload.report_title, sections)
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        filename = _safe_filename(payload.report_title, "xlsx")
    else:
        file_bytes, total_rows = build_selective_pdf(payload.report_title, sections)
        media_type = "application/pdf"
        filename = _safe_filename(payload.report_title, "pdf")

    hist = AnalyticsExportHistory(
        tenant_id=config.default_tenant_id,
        report_title=payload.report_title,
        export_format=fmt,
        selected_datasets=selected_ds_names,
        total_rows_exported=total_rows,
        file_size_bytes=len(file_bytes),
    )
    db.add(hist)
    await record_analytics_audit(
        db,
        action=f"EXPORT_{fmt.upper()}",
        entity_type="Analitik İxrac",
        entity_ref=filename,
        summary=f"Fərdi {fmt.upper()} hesabatı ixrac edildi: «{payload.report_title}» ({len(sections)} bölmə, {total_rows} sətir)",
        details={"datasets": selected_ds_names, "rows": total_rows, "bytes": len(file_bytes)},
    )
    await db.commit()

    return StreamingResponse(
        io.BytesIO(file_bytes),
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Export-Rows": str(total_rows),
        },
    )


# ============================================================================
# Export Presets & Export History
# ============================================================================
@app.get("/api/v1/analytics/export-presets")
async def list_export_presets(db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(AnalyticsExportPreset)
            .where(AnalyticsExportPreset.tenant_id == config.default_tenant_id)
            .order_by(desc(AnalyticsExportPreset.created_at))
        )
    ).scalars().all()
    return {
        "total": len(rows),
        "presets": [
            {
                "id": r.id,
                "name": r.name,
                "report_title": r.report_title,
                "default_format": r.default_format,
                "selections": r.selections,
                "created_by": r.created_by,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }


@app.post("/api/v1/analytics/export-presets")
async def create_export_preset(payload: ExportPresetCreate, db: AsyncSession = Depends(get_db)):
    row = AnalyticsExportPreset(
        tenant_id=config.default_tenant_id,
        name=payload.name.strip(),
        report_title=payload.report_title.strip(),
        default_format="pdf" if payload.default_format == "pdf" else "xlsx",
        selections=[s.model_dump() for s in payload.selections],
        created_by="Elşən Məmmədov",
    )
    db.add(row)
    await record_analytics_audit(
        db,
        action="EXPORT_PRESET_CREATED",
        entity_type="İxrac Şablonu",
        entity_ref=row.name,
        summary=f"Yeni ixrac şablonu yadda saxlanıldı: «{row.name}»",
    )
    await db.commit()
    await db.refresh(row)
    return {
        "id": row.id,
        "name": row.name,
        "report_title": row.report_title,
        "default_format": row.default_format,
        "selections": row.selections,
        "created_by": row.created_by,
    }


@app.delete("/api/v1/analytics/export-presets/{preset_id}")
async def delete_export_preset(preset_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    row = (
        await db.execute(
            select(AnalyticsExportPreset).where(
                AnalyticsExportPreset.id == preset_id,
                AnalyticsExportPreset.tenant_id == config.default_tenant_id,
            )
        )
    ).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="İxrac şablonu tapılmadı.")
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="07-analytics",
        entity_type="analytics_export_preset",
        entity_label="İxrac Şablonu",
        entity_id=row.id,
        title=row.name,
        subtitle=row.report_title or "",
        obj=row,
        request=request,
    )
    await db.delete(row)
    await db.commit()
    return {"deleted": True, "id": preset_id, "in_recycle_bin": True}


@app.get("/api/v1/analytics/export-history")
async def list_export_history(limit: int = Query(default=40, le=200), db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(AnalyticsExportHistory)
            .where(AnalyticsExportHistory.tenant_id == config.default_tenant_id)
            .order_by(desc(AnalyticsExportHistory.created_at))
            .limit(limit)
        )
    ).scalars().all()
    return {
        "total": len(rows),
        "history": [
            {
                "id": r.id,
                "report_title": r.report_title,
                "export_format": r.export_format,
                "selected_datasets": r.selected_datasets,
                "total_rows_exported": r.total_rows_exported,
                "file_size_bytes": r.file_size_bytes,
                "actor_name": r.actor_name,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }


# ============================================================================
# Immutable Audit Logs (DELETE strictly forbidden -> 403)
# ============================================================================
@app.get("/api/v1/analytics/audit-logs")
async def list_audit_logs(limit: int = Query(default=50, le=200), db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(AnalyticsAuditLog)
            .where(AnalyticsAuditLog.tenant_id == config.default_tenant_id)
            .order_by(desc(AnalyticsAuditLog.created_at))
            .limit(limit)
        )
    ).scalars().all()
    return {
        "total": len(rows),
        "logs": [
            {
                "id": r.id,
                "actor_name": r.actor_name,
                "action": r.action,
                "entity_type": r.entity_type,
                "entity_ref": r.entity_ref,
                "summary": r.summary,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
    }


@app.delete("/api/v1/analytics/audit-logs/{log_id}")
async def delete_audit_log_forbidden(log_id: str):
    raise HTTPException(
        status_code=403,
        detail="Audit logları toxunulmazdır və heç kim tərəfindən silinə bilməz.",
    )


from uyol_sdk.recycle_bin import attach_recycle_bin_routes

attach_recycle_bin_routes(
    app,
    get_db,
    {
        "analytics_layout": AnalyticsDashboardLayout,
        "analytics_export_preset": AnalyticsExportPreset,
    },
)
