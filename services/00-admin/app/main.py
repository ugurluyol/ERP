from __future__ import annotations

import csv
import io
import json
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Optional

REPO_ROOT = Path(__file__).resolve().parents[3]
SHARED_DIR = REPO_ROOT / "shared"
if str(SHARED_DIR) not in sys.path:
    sys.path.insert(0, str(SHARED_DIR))

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_router import central_account_webhook, router as auth_router, seed_auth_data
from app.balance_router import router as balance_router
from app.global_roles_router import router as global_roles_router
from app.landing_router import router as landing_router
from app.notifications_router import router as notifications_router, seed_notifications
from app.config import config
from app.database import AsyncSessionLocal, engine, get_db, init_db
from app.models import AdminAuditLog, AdminCompanyConfig, AdminCurrency
from uyol_sdk.currency import SUPPORTED_CURRENCIES, currency_service
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.excel import export_rows_to_xlsx, xlsx_response
from uyol_sdk.service_licenses import ERP_SERVICES_MANIFEST, attach_service_license_guard

ADMIN_ENTITY_TABLES = {
    "admin_currencies": "admin_currencies",
    "admin_audit_logs": "admin_audit_logs",
    "admin_statistics": "admin_audit_logs",
}


async def _seed_admin(db: AsyncSession) -> None:
    tid = config.default_tenant_id
    existing = (await db.execute(select(AdminCompanyConfig).where(AdminCompanyConfig.tenant_id == tid))).scalar_one_or_none()
    if existing:
        return
    db.add(
        AdminCompanyConfig(
            tenant_id=tid,
            company_name="U YOL Logistics MMC",
            base_currency="AZN",
            finance_service_enabled=True,
            hr_service_enabled=True,
        )
    )
    db.add_all(
        [
            AdminCurrency(tenant_id=tid, code="AZN", symbol="₼", name="Azərbaycan Manatı"),
            AdminCurrency(tenant_id=tid, code="USD", symbol="$", name="ABŞ Dolları"),
            AdminCurrency(tenant_id=tid, code="EUR", symbol="€", name="Avro"),
            AdminCurrency(tenant_id=tid, code="TRY", symbol="₺", name="Türkiyə Lirəsi"),
            AdminCurrency(tenant_id=tid, code="GEL", symbol="₾", name="Gürcüstan Larisi"),
            AdminCurrency(tenant_id=tid, code="RUB", symbol="₽", name="Rusiya Rublu"),
        ]
    )
    db.add(
        AdminAuditLog(
            tenant_id=tid,
            source_service="00-admin",
            actor_name="Sistem",
            actor_role="system",
            action="SYSTEM_INIT",
            entity_type="Admin Servisi",
            entity_ref="00-admin",
            summary="Admin servisi (Valyuta, Statistika, Silinməz Loglar) işə salındı.",
            http_method="INIT",
            path="/system/init",
            details={"version": config.service_version},
        )
    )
    await db.commit()


async def _get_cfg(db: AsyncSession) -> AdminCompanyConfig:
    row = (await db.execute(select(AdminCompanyConfig).where(AdminCompanyConfig.tenant_id == config.default_tenant_id))).scalar_one_or_none()
    if row is None:
        row = AdminCompanyConfig(tenant_id=config.default_tenant_id)
        db.add(row)
        await db.commit()
        await db.refresh(row)
    return row


async def _record_admin_log(
    db: AsyncSession,
    action: str,
    entity_type: str,
    summary: str,
    entity_ref: str = "",
    http_method: str = "POST",
    path: str = "",
    details: dict | None = None,
) -> None:
    db.add(
        AdminAuditLog(
            tenant_id=config.default_tenant_id,
            source_service="00-admin",
            actor_name="Elşən Məmmədov",
            actor_role="owner",
            action=action,
            entity_type=entity_type,
            entity_ref=entity_ref,
            summary=summary,
            http_method=http_method,
            path=path,
            details=details or {},
        )
    )


async def _sync_to_logistics(patch_payload: dict[str, Any]) -> None:
    """Best-effort microservice sync to 01-logistics (never fails Admin if Logistics is offline)."""
    try:
        async with httpx.AsyncClient(timeout=2.5) as client:
            await client.patch(f"{config.logistics_service_url}/api/v1/logistics/settings", json=patch_payload)
    except Exception:
        pass


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await init_dynamic_columns_schema(engine)
    await currency_service.refresh(force=False)
    async with AsyncSessionLocal() as db:
        await seed_auth_data(db)
        await _seed_admin(db)
        await seed_notifications(db)
    yield


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description=(
        "U YOL Platforması — Servis 0: Admin (Müstəqil Mikroservis). "
        "Mərkəzləşdirilmiş Valyuta (Maliyyə alınmayıbsa), Bütün Servislər Üzrə Silinməz Audit Logları (Yalnız Şirkət Sahibi) "
        "və Çoxformatlı Statistika (Excel/CSV/JSON)."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
attach_service_license_guard(
    app,
    "admin",
    exempt_prefixes=(
        "/api/v1/auth/",
        "/api/v1/notifications/",
        "/api/v1/webhooks/",
        "/api/v1/platform/services",
        "/api/v1/admin/balance",
        "/api/v1/admin/logs/ingest",
        "/api/v1/admin/config",
        "/api/v1/public/landing/",
        "/api/v1/admin/landing/",
        "/api/v1/admin/global-roles",
    ),
)
app.include_router(auth_router)
app.include_router(balance_router)
app.include_router(global_roles_router)
app.include_router(landing_router)
app.include_router(notifications_router)


@app.post("/api/v1/webhooks/accounts", tags=["Webhooks"])
async def accounts_webhook_alias(
    request: Request,
    x_webhook_secret: Optional[str] = Header(default=None),
    x_internal_sync_secret: Optional[str] = Header(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Receives `account.updated` / `account.roles_updated` webhooks from accounts.uyol.app and flushes license caches."""
    return await central_account_webhook(
        request=request,
        x_webhook_secret=x_webhook_secret,
        x_internal_sync_secret=x_internal_sync_secret,
        db=db,
    )
app.include_router(
    create_dynamic_columns_router(
        service_name="00-admin",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map=ADMIN_ENTITY_TABLES,
    )
)


# ---------- Schemas ----------

class AdminConfigPatch(BaseModel):
    company_name: Optional[str] = None
    base_currency: Optional[str] = None
    finance_service_enabled: Optional[bool] = None
    hr_service_enabled: Optional[bool] = None


class CurrencyAddRequest(BaseModel):
    code: str = Field(..., min_length=2, max_length=10)
    symbol: Optional[str] = None
    name: Optional[str] = None


class BaseCurrencyRequest(BaseModel):
    base_currency: str = Field(..., min_length=2, max_length=10)


class IngestLogRequest(BaseModel):
    source_service: str = "01-logistics"
    actor_name: str = "Elşən Məmmədov"
    actor_role: str = "owner"
    action: str
    entity_type: str
    entity_ref: str = ""
    summary: str
    http_method: str = "POST"
    path: str = ""
    details: dict[str, Any] = Field(default_factory=dict)
    field_diffs: dict[str, Any] = Field(default_factory=dict)
    ip_address: str = "127.0.0.1"


# ---------- Health & Config ----------

@app.get("/health", tags=["Health"])
async def health():
    return {
        "status": "ok",
        "service": "00-admin",
        "version": config.service_version,
        "port": config.port,
        "currency_live": currency_service.snapshot()["is_live"],
    }


@app.get("/api/v1/platform/services", tags=["Platform: Service Discovery"])
async def get_platform_services_manifest():
    """
    Canonical machine-readable catalog of all ERP services (Single Source of Truth).
    Consumed by UYOL Main Admin Panel (`admin.uyol.app`) to auto-discover new ERP services
    without hardcoding service lists.
    """
    return JSONResponse(
        content={
            "platform": "U YOL ERP",
            "version": config.service_version,
            "total": len(ERP_SERVICES_MANIFEST),
            "services": ERP_SERVICES_MANIFEST,
        },
        headers={
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "public, max-age=60",
        },
    )


@app.get("/api/v1/admin/config", tags=["Admin: Config"])
async def get_admin_config(db: AsyncSession = Depends(get_db)):
    cfg = await _get_cfg(db)
    return {
        "tenant_id": cfg.tenant_id,
        "company_name": cfg.company_name,
        "base_currency": cfg.base_currency,
        "finance_service_enabled": cfg.finance_service_enabled,
        "hr_service_enabled": cfg.hr_service_enabled,
    }


@app.patch("/api/v1/admin/config", tags=["Admin: Config"])
async def patch_admin_config(body: AdminConfigPatch, db: AsyncSession = Depends(get_db)):
    cfg = await _get_cfg(db)
    updates = body.model_dump(exclude_none=True)
    for k, v in updates.items():
        if k == "base_currency" and isinstance(v, str):
            v = v.upper()
            updates[k] = v
        setattr(cfg, k, v)
    await _record_admin_log(
        db,
        action="UPDATE",
        entity_type="Admin Konfiqurasiya",
        summary=f"Platforma ayarları yeniləndi: {', '.join(updates.keys())}",
        http_method="PATCH",
        path="/api/v1/admin/config",
        details=updates,
    )
    await db.commit()
    await db.refresh(cfg)
    await _sync_to_logistics(updates)
    return {
        "tenant_id": cfg.tenant_id,
        "company_name": cfg.company_name,
        "base_currency": cfg.base_currency,
        "finance_service_enabled": cfg.finance_service_enabled,
        "hr_service_enabled": cfg.hr_service_enabled,
    }


# ---------- 1. VALYUTA (Inside Admin — Hidden when Finance Service is Purchased) ----------

@app.get("/api/v1/admin/currencies", tags=["Admin: Valyuta"])
async def list_admin_currencies(refresh: bool = False, db: AsyncSession = Depends(get_db)):
    cfg = await _get_cfg(db)
    await currency_service.refresh(force=refresh)
    rows = (
        await db.execute(
            select(AdminCurrency)
            .where(AdminCurrency.tenant_id == config.default_tenant_id)
            .order_by(AdminCurrency.created_at.asc())
        )
    ).scalars().all()
    fx = currency_service.snapshot(base_currency=cfg.base_currency)

    items = [
        {
            "id": r.id,
            "code": r.code,
            "symbol": r.symbol or r.code,
            "name": r.name or r.code,
            "is_base": r.code.upper() == cfg.base_currency.upper(),
            "rate_to_base": fx["rates_to_base"].get(r.code.upper(), currency_service.rate_between(r.code, cfg.base_currency)),
        }
        for r in rows
    ]
    return {
        "finance_service_enabled": cfg.finance_service_enabled,
        "base_currency": cfg.base_currency,
        "fx_source": fx["source"],
        "fx_is_live": fx["is_live"],
        "fx_updated_at": fx["updated_at"],
        "rates_to_base": fx["rates_to_base"],
        "currencies": items,
        "available_catalog": SUPPORTED_CURRENCIES,
    }


@app.post("/api/v1/admin/currencies", tags=["Admin: Valyuta"])
async def add_admin_currency(body: CurrencyAddRequest, db: AsyncSession = Depends(get_db)):
    cfg = await _get_cfg(db)
    if cfg.finance_service_enabled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Maliyyə servisi aktiv olduğu üçün valyutalar Maliyyə servisindən idarə olunur.",
        )
    code = body.code.strip().upper()
    exists = (
        await db.execute(
            select(AdminCurrency).where(AdminCurrency.tenant_id == config.default_tenant_id, AdminCurrency.code == code)
        )
    ).scalar_one_or_none()
    if exists:
        raise HTTPException(status_code=400, detail=f"{code} valyutası artıq əlavə olunub.")

    match = next((c for c in SUPPORTED_CURRENCIES if c["code"] == code), None)
    cur = AdminCurrency(
        tenant_id=config.default_tenant_id,
        code=code,
        symbol=(body.symbol or (match["symbol"] if match else code)).strip(),
        name=(body.name or (match["name"] if match else code)).strip(),
    )
    db.add(cur)
    await _record_admin_log(
        db,
        action="CREATE",
        entity_type="Valyuta",
        entity_ref=code,
        summary=f"Yeni valyuta əlavə edildi: {code} ({cur.name})",
        http_method="POST",
        path="/api/v1/admin/currencies",
    )
    await db.commit()
    await db.refresh(cur)

    # Mirror to Logistics so dropdowns stay in sync
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            await client.post(
                f"{config.logistics_service_url}/api/v1/logistics/currencies",
                json={"code": cur.code, "symbol": cur.symbol, "name": cur.name},
            )
    except Exception:
        pass
    return {"id": cur.id, "code": cur.code, "symbol": cur.symbol, "name": cur.name}


@app.delete("/api/v1/admin/currencies/{currency_id}", tags=["Admin: Valyuta"])
async def delete_admin_currency(currency_id: str, db: AsyncSession = Depends(get_db)):
    cfg = await _get_cfg(db)
    if cfg.finance_service_enabled:
        raise HTTPException(status_code=403, detail="Maliyyə servisi aktiv olduğu üçün valyutalar Maliyyə servisindən idarə olunur.")
    cur = (
        await db.execute(
            select(AdminCurrency).where(AdminCurrency.id == currency_id, AdminCurrency.tenant_id == config.default_tenant_id)
        )
    ).scalar_one_or_none()
    if not cur:
        raise HTTPException(status_code=404, detail="Valyuta tapılmadı")
    if cur.code.upper() == cfg.base_currency.upper():
        raise HTTPException(status_code=400, detail="Əsas valyutanı silmək olmaz. Əvvəlcə başqa əsas valyuta seçin.")
    code = cur.code
    await db.delete(cur)
    await _record_admin_log(
        db,
        action="DELETE",
        entity_type="Valyuta",
        entity_ref=code,
        summary=f"Valyuta silindi: {code}",
        http_method="DELETE",
        path=f"/api/v1/admin/currencies/{currency_id}",
    )
    await db.commit()

    # Best-effort mirror delete in Logistics
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            r = await client.get(f"{config.logistics_service_url}/api/v1/logistics/currencies")
            if r.status_code == 200:
                for lc in r.json().get("currencies", []):
                    if lc["code"] == code:
                        await client.delete(f"{config.logistics_service_url}/api/v1/logistics/currencies/{lc['id']}")
    except Exception:
        pass
    return {"deleted": True, "code": code}


@app.patch("/api/v1/admin/currencies/base", tags=["Admin: Valyuta"])
async def set_admin_base_currency(body: BaseCurrencyRequest, db: AsyncSession = Depends(get_db)):
    cfg = await _get_cfg(db)
    if cfg.finance_service_enabled:
        raise HTTPException(status_code=403, detail="Maliyyə servisi aktiv olduğu üçün əsas valyuta Maliyyə servisindən seçilir.")
    code = body.base_currency.strip().upper()
    cfg.base_currency = code
    await _record_admin_log(
        db,
        action="UPDATE",
        entity_type="Valyuta",
        entity_ref=code,
        summary=f"Əsas hesabat valyutası dəyişdirildi: {code}",
        http_method="PATCH",
        path="/api/v1/admin/currencies/base",
    )
    await db.commit()
    await _sync_to_logistics({"base_currency": code})
    return {"base_currency": cfg.base_currency}


# ---------- 2. LOGLAR (Central Immutable Audit Trail — Owner Only, NO Deletion!) ----------

@app.post("/api/v1/admin/logs/ingest", tags=["Admin: Loglar (Immutable)"])
async def ingest_service_log(body: IngestLogRequest, db: AsyncSession = Depends(get_db)):
    """Internal microservice endpoint: all sibling services (01-logistics, etc.) push every action here."""
    log = AdminAuditLog(tenant_id=config.default_tenant_id, **body.model_dump())
    db.add(log)
    await db.commit()
    await db.refresh(log)
    return {"ingested": True, "id": log.id}


@app.get("/api/v1/admin/logs", tags=["Admin: Loglar (Immutable)"])
async def list_admin_logs(
    source_service: Optional[str] = None,
    action: Optional[str] = None,
    limit: int = Query(default=300, le=1000),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(AdminAuditLog).where(AdminAuditLog.tenant_id == config.default_tenant_id)
    if source_service:
        stmt = stmt.where(AdminAuditLog.source_service == source_service)
    if action:
        stmt = stmt.where(AdminAuditLog.action == action.upper())
    stmt = stmt.order_by(AdminAuditLog.created_at.desc()).limit(limit)
    rows = (await db.execute(stmt)).scalars().all()
    return {
        "owner_only": True,
        "deletion_allowed": False,
        "total": len(rows),
        "logs": [
            {
                "id": r.id,
                "source_service": r.source_service,
                "actor_name": r.actor_name,
                "actor_role": r.actor_role,
                "action": r.action,
                "entity_type": r.entity_type,
                "entity_ref": r.entity_ref,
                "summary": r.summary,
                "http_method": r.http_method,
                "path": r.path,
                "details": r.details or {},
                "field_diffs": r.field_diffs or {},
                "ip_address": r.ip_address,
                "created_at": r.created_at.isoformat() if r.created_at else "",
            }
            for r in rows
        ],
    }


@app.get("/api/v1/admin/logs/export", tags=["Admin: Loglar (Immutable)"])
async def export_admin_logs(format: str = "xlsx", db: AsyncSession = Depends(get_db)):
    res = await list_admin_logs(limit=1000, db=db)
    logs = res["logs"]
    cols = [
        {"key": "created_at", "label": "Tarix / Vaxt"},
        {"key": "source_service", "label": "Servis"},
        {"key": "actor_name", "label": "İstifadəçi"},
        {"key": "actor_role", "label": "Rol"},
        {"key": "action", "label": "Əməliyyat"},
        {"key": "entity_type", "label": "Bölmə"},
        {"key": "entity_ref", "label": "Obyekt"},
        {"key": "summary", "label": "Təsvir"},
        {"key": "ip_address", "label": "IP"},
    ]
    await _record_admin_log(
        db,
        action="EXPORT",
        entity_type="Audit Log",
        summary=f"Mərkəzi audit logları {format.upper()} formatında ixrac edildi",
        http_method="GET",
        path="/api/v1/admin/logs/export",
    )
    await db.commit()

    if format.lower() == "json":
        return JSONResponse(content=logs)
    if format.lower() == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow([c["label"] for c in cols])
        for row in logs:
            w.writerow([row.get(c["key"], "") for c in cols])
        return StreamingResponse(
            io.BytesIO(buf.getvalue().encode("utf-8-sig")),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="uyol_admin_logs.csv"'},
        )
    return xlsx_response(export_rows_to_xlsx("Mərkəzi Audit Logları", cols, logs), "uyol_admin_logs.xlsx")


@app.delete("/api/v1/admin/logs/{log_id}", tags=["Admin: Loglar (Immutable)"])
@app.delete("/api/v1/admin/logs", tags=["Admin: Loglar (Immutable)"])
async def forbid_admin_log_deletion(log_id: Optional[str] = None):
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail={
            "code": "AUDIT_LOG_IMMUTABLE",
            "message": "Audit loglarını silmək qəti qadağandır! Heç bir istifadəçi log silə bilməz.",
        },
    )


# ---------- 3. STATİSTİKA (Aggregated by Admin Service across Business Microservices) ----------

@app.get("/api/v1/admin/statistics", tags=["Admin: Statistika"])
async def get_admin_statistics(db: AsyncSession = Depends(get_db)):
    cfg = await _get_cfg(db)
    connected: list[str] = []
    tasks_stats: dict[str, Any] | None = None
    finance_stats: dict[str, Any] | None = None
    hr_stats: dict[str, Any] | None = None
    crm_stats: dict[str, Any] | None = None
    legal_stats: dict[str, Any] | None = None
    analytics_stats: dict[str, Any] | None = None
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            rt = await client.get(f"{config.tasks_service_url}/api/v1/tasks/statistics")
            if rt.status_code == 200:
                tasks_stats = rt.json()
                connected.append("02-tasks")
    except Exception:
        pass
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            rf = await client.get(f"{config.finance_service_url}/api/v1/finance/statistics")
            if rf.status_code == 200:
                finance_stats = rf.json()
                connected.append("03-finance")
    except Exception:
        pass
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            rh = await client.get(f"{config.hr_service_url}/api/v1/hr/statistics")
            if rh.status_code == 200:
                hr_stats = rh.json()
                connected.append("04-hr")
    except Exception:
        pass
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            rc = await client.get(f"{config.crm_service_url}/api/v1/crm/statistics")
            if rc.status_code == 200:
                crm_stats = rc.json()
                connected.append("05-crm")
    except Exception:
        pass
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            rl = await client.get(f"{config.legal_service_url}/api/v1/legal/statistics")
            if rl.status_code == 200:
                legal_stats = rl.json()
                connected.append("06-legal")
    except Exception:
        pass
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            ra = await client.get(f"{config.analytics_service_url}/api/v1/analytics/statistics")
            if ra.status_code == 200:
                analytics_stats = ra.json()
                connected.append("07-analytics")
    except Exception:
        pass

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            r = await client.get(f"{config.logistics_service_url}/api/v1/logistics/statistics")
            if r.status_code == 200:
                data = r.json()
                connected.insert(0, "01-logistics")
                data["aggregated_by"] = "00-admin"
                data["connected_services"] = connected
                if tasks_stats:
                    data["tasks_statistics"] = tasks_stats
                if finance_stats:
                    data["finance_statistics"] = finance_stats
                if hr_stats:
                    data["hr_statistics"] = hr_stats
                if crm_stats:
                    data["crm_statistics"] = crm_stats
                if legal_stats:
                    data["legal_statistics"] = legal_stats
                if analytics_stats:
                    data["analytics_statistics"] = analytics_stats
                return data
    except Exception:
        pass

    return {
        "aggregated_by": "00-admin",
        "connected_services": connected,
        "tasks_statistics": tasks_stats,
        "finance_statistics": finance_stats,
        "hr_statistics": hr_stats,
        "crm_statistics": crm_stats,
        "legal_statistics": legal_stats,
        "analytics_statistics": analytics_stats,
        "base_currency": cfg.base_currency,
        "summary": {
            "total_shipments": 0,
            "delivered_shipments": 0,
            "on_time_deadline_pct": 100.0,
            "overdue_shipments": 0,
            "total_delay_days": 0,
            "total_freight_base": 0.0,
            "total_delay_fee_base": 0.0,
            "total_expenses_base": 0.0,
            "billable_expenses_base": 0.0,
            "internal_expenses_base": 0.0,
            "total_volume_cbm": 0.0,
            "total_weight_tons": 0.0,
            "total_vehicles": 0,
            "fleet_utilization_pct": 0.0,
            "wms_items_count": 0,
            "wms_used_cbm": 0.0,
            "wms_storage_revenue_base": 0.0,
            "carrier_rates_count": 0,
        },
        "by_mode": [],
        "by_customer": [],
        "by_expense_category": [],
        "by_vehicle": [],
    }


@app.get("/api/v1/admin/statistics/export", tags=["Admin: Statistika"])
async def export_admin_statistics(format: str = "xlsx", db: AsyncSession = Depends(get_db)):
    fmt = format.lower()
    await _record_admin_log(
        db,
        action="EXPORT",
        entity_type="Statistika",
        summary=f"Admin Statistika hesabatı {fmt.upper()} formatında ixrac edildi",
        http_method="GET",
        path="/api/v1/admin/statistics/export",
    )
    await db.commit()

    # Delegate rich 5-sheet Excel/CSV/JSON generation from Logistics stats if live
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            r = await client.get(f"{config.logistics_service_url}/api/v1/logistics/statistics/export?format={fmt}")
            if r.status_code == 200:
                media = r.headers.get("content-type", "application/octet-stream")
                ext = "xlsx" if fmt == "xlsx" else "csv" if fmt == "csv" else "json"
                return StreamingResponse(
                    io.BytesIO(r.content),
                    media_type=media,
                    headers={"Content-Disposition": f'attachment; filename="uyol_admin_statistics.{ext}"'},
                )
    except Exception:
        pass

    stats = await get_admin_statistics(db)
    if fmt == "json":
        return StreamingResponse(
            io.BytesIO(json.dumps(stats, ensure_ascii=False, indent=2).encode("utf-8")),
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="uyol_admin_statistics.json"'},
        )
    cols = [{"key": "metric", "label": "Göstərici"}, {"key": "value", "label": "Dəyər"}]
    rows = [{"metric": k, "value": v} for k, v in stats["summary"].items()]
    if fmt == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["Göstərici", "Dəyər"])
        for row in rows:
            w.writerow([row["metric"], row["value"]])
        return StreamingResponse(
            io.BytesIO(buf.getvalue().encode("utf-8-sig")),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="uyol_admin_statistics.csv"'},
        )
    return xlsx_response(export_rows_to_xlsx("Admin Statistika", cols, rows), "uyol_admin_statistics.xlsx")
