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
