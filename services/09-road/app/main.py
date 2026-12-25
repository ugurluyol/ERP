from __future__ import annotations

import sys
from contextlib import asynccontextmanager
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
SHARED_DIR = REPO_ROOT / "shared"
if str(SHARED_DIR) not in sys.path:
    sys.path.insert(0, str(SHARED_DIR))

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import config
from app.database import AsyncSessionLocal, engine, get_db, init_db
from app.routers import dashboard, fleet, messages, references, state, tir, trips
from app.seed import ensure_reference_defaults
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.service_licenses import attach_service_license_guard

ROAD_ENTITY_TABLES = {
    "road_trips": "road_trips",
    "road_fleet": "road_fleet",
    "road_tir": "road_tir_carnets",
}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await init_dynamic_columns_schema(engine)
    async with AsyncSessionLocal() as db:
        await ensure_reference_defaults(db)
    yield


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description="U YOL ERP — Situasiya Əsaslı Reys, Avtopark, TIR Carnet və Operativ Bildiriş Mikroservisi (09-road).",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
attach_service_license_guard(app, "road")

app.include_router(dashboard.router)
app.include_router(state.router)
app.include_router(trips.router)
app.include_router(fleet.router)
app.include_router(tir.router)
app.include_router(references.router)
app.include_router(messages.router)
app.include_router(
    create_dynamic_columns_router(
        service_name="09-road",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map=ROAD_ENTITY_TABLES,
    )
)


@app.get("/health")
async def health():
    return {
        "service": "09-road",
        "status": "ok",
        "port": config.port,
        "db_engine": "postgresql" if config.is_postgres else "sqlite",
    }
