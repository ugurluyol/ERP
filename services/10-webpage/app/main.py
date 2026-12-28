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
from app.database import engine, get_db, init_db
from app.routers import public, sites
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.service_licenses import attach_service_license_guard

WEBPAGE_ENTITY_TABLES = {
    "webpage_leads": "webpage_leads",
    "webpage_sites": "webpage_sites",
}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await init_dynamic_columns_schema(engine)
    yield


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description="UYOL ERP — Servis 10: Web Page (Landing Page Visual Builder, Live Hosting, HTML Export & Lead Capture).",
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
    "webpage",
    exempt_prefixes=(
        "/api/v1/webpage/public/",
        "/api/v1/webpage/media/",
    ),
)

app.include_router(sites.router)
app.include_router(public.router)
app.include_router(
    create_dynamic_columns_router(
        service_name="10-webpage",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map=WEBPAGE_ENTITY_TABLES,
    )
)


@app.get("/health")
async def health():
    return {
        "service": "10-webpage",
        "status": "ok",
        "port": config.port,
        "db_engine": "postgresql" if config.is_postgres else "sqlite",
    }


from app.models import WebPageSite
from uyol_sdk.recycle_bin import attach_recycle_bin_routes

attach_recycle_bin_routes(app, get_db, {"webpage_site": WebPageSite})
