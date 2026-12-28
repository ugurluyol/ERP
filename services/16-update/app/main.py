from __future__ import annotations

import sys
from contextlib import asynccontextmanager
from pathlib import Path

# Ensure shared/uyol_sdk is importable whether running locally or in Docker
REPO_ROOT = Path(__file__).resolve().parents[3]
SHARED_DIR = REPO_ROOT / "shared"
if str(SHARED_DIR) not in sys.path:
    sys.path.insert(0, str(SHARED_DIR))

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.audit import ImmutableAuditMiddleware
from app.config import config
from app.database import AsyncSessionLocal, engine, get_db, init_db
from app.routers.core import router as core_router
from app.routers.governance import router as governance_router
from app.routers.operations import router as ops_router
from app.routers.road_state import router as road_state_router
from app.routers.shipments import router as shipments_router
from app.routers.tir_carnets import router as tir_router
from app.routers.vehicles import router as vehicles_router
from app.seed import seed_logistics_data
from uyol_sdk.audit_middleware import attach_universal_audit_middleware
from uyol_sdk.company_context import ensure_columns_exist
from uyol_sdk.currency import currency_service
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.service_licenses import attach_service_license_guard

LOGISTICS_ENTITY_TABLES = {
    "road_trips": "logistics_road_trips",
    "road_fleet": "logistics_road_vehicles",
    "road_tir": "logistics_road_tir_carnets",
    "road_permits": "logistics_road_permits",
    "road_routes": "logistics_road_routes",
    "update_trips": "logistics_road_trips",
    "update_fleet": "logistics_road_vehicles",
    "update_tir": "logistics_road_tir_carnets",
    "update_permits": "logistics_road_permits",
    "update_routes": "logistics_road_routes",
    "update_wms": "logistics_wms_items",
    "update_expenses": "logistics_shipment_expenses",
    "shipments": "logistics_shipments",
    "vehicles": "logistics_vehicles",
    "expenses": "logistics_shipment_expenses",
    "wms_items": "logistics_wms_items",
    "carrier_rates": "logistics_carrier_rates",
    "drivers": "logistics_drivers",
    "tir_carnets": "logistics_tir_carnets",
    "exceptions": "logistics_exceptions",
    "audit_logs": "logistics_audit_logs",
}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await ensure_columns_exist(
        engine,
        {
            "logistics_road_trips": [
                ("company_id", "VARCHAR(64) DEFAULT ''"),
                ("is_intercompany", "BOOLEAN DEFAULT FALSE"),
            ],
            "logistics_road_vehicles": [("owner_company_id", "VARCHAR(64) DEFAULT ''")],
            "logistics_road_tir_carnets": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "logistics_road_permits": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "logistics_road_expenses": [("company_id", "VARCHAR(64) DEFAULT ''")],
        },
    )
    await init_dynamic_columns_schema(engine)
    await currency_service.refresh(force=False)
    async with AsyncSessionLocal() as db:
        await seed_logistics_data(db)
    yield


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description=(
        "UYOL 7-Servisli Platforma — Servis 1: Lojistika (Müstəqil Mikroservis). "
        "Daşımalar, Yükləmə/Boşaltma Deadline + Günlük Gecikmə Ödənişi, Çoxsaylı Əlavə Xərclər, "
        "Canlı Valyuta API, Marka/Model/Həcm-li Nəqliyyat Vasitələri (HR-sız sürücü dəstəyi), "
        "Konsolidasiya, Dispetçer, Anbar (WMS), Dinamik Sütunlar və Excel Import/Export."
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

app.add_middleware(ImmutableAuditMiddleware)
attach_universal_audit_middleware(app, "update")
attach_service_license_guard(
    app,
    "logistics",
    exempt_prefixes=(
        "/api/v1/platform/",
        "/api/v1/shipments/public/",
        "/api/v1/portal/",
        "/api/v1/track/",
        "/api/v1/road/company-ytd-revenue",
    ),
)
app.include_router(core_router)
app.include_router(governance_router)
app.include_router(vehicles_router)
app.include_router(shipments_router)
app.include_router(ops_router)
app.include_router(tir_router)
app.include_router(road_state_router)
app.include_router(
    create_dynamic_columns_router(
        service_name="16-update",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map=LOGISTICS_ENTITY_TABLES,
    )
)


@app.get("/health", tags=["Health"])
async def health():
    return {
        "status": "ok",
        "service": "16-update",
        "version": config.service_version,
        "port": config.port,
        "currency_live": currency_service.snapshot()["is_live"],
        "currency_source": currency_service.snapshot()["source"],
    }


import json as _json
from sqlalchemy import select as _select
from app.models import EnabledCurrency, LogisticsDriver, LogisticsRoadTenantState, ShipmentExpense, Vehicle
from app.routers.road_state import _sync_normalized_tables, _utcnow as _road_utcnow
from uyol_sdk.recycle_bin import attach_recycle_bin_routes


async def _restore_road_collection_item(db, body):
    col_key = (body.payload or {}).get("collection")
    item_data = (body.payload or {}).get("item")
    if not col_key or not isinstance(item_data, dict):
        raise ValueError("Road bərpa snapshotı natamamdır.")
    row = (
        await db.execute(
            _select(LogisticsRoadTenantState).where(LogisticsRoadTenantState.tenant_id == body.tenant_id)
        )
    ).scalar_one_or_none()
    state = _json.loads(row.state_json) if row and row.state_json else {}
    col_list = state.get(col_key)
    if not isinstance(col_list, list):
        col_list = []
    if not any(isinstance(x, dict) and str(x.get("id")) == str(item_data.get("id")) for x in col_list):
        col_list.insert(0, item_data)
    state[col_key] = col_list
    serialized = _json.dumps(state, ensure_ascii=False)
    if row is None:
        row = LogisticsRoadTenantState(
            tenant_id=body.tenant_id,
            state_json=serialized,
            version=1,
            updated_by="Səbət (Bərpa)",
            updated_at=_road_utcnow(),
        )
        db.add(row)
    else:
        row.state_json = serialized
        row.version = int(row.version or 0) + 1
        row.updated_by = "Səbət (Bərpa)"
        row.updated_at = _road_utcnow()
    await _sync_normalized_tables(db, body.tenant_id, state)
    await db.commit()
    return {"restored": True, "entity_id": body.entity_id, "collection": col_key}


_ROAD_RESTORE_HANDLERS = {
    f"road_{k}": _restore_road_collection_item
    for k in ("orders", "vehicles", "trailers", "drivers", "tir", "permits", "clients", "carriers", "routes")
}

attach_recycle_bin_routes(
    app,
    get_db,
    {
        "update_currency": EnabledCurrency,
        "update_driver": LogisticsDriver,
        "update_expense": ShipmentExpense,
        "update_vehicle": Vehicle,
    },
    custom_restore_handlers=_ROAD_RESTORE_HANDLERS,
)
