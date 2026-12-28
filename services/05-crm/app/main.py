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
from app.routers.sales import router as sales_router
from app.routers.social_and_dashboard import router as social_dashboard_router
from app.seed import seed_crm_data
from uyol_sdk.company_context import ensure_columns_exist
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.service_licenses import attach_service_license_guard

CRM_ENTITY_TABLES = {
    "crm_accounts": "crm_accounts",
    "crm_deals": "crm_deals",
    "crm_quotes": "crm_quotes",
    "crm_campaigns": "crm_social_campaigns",
    "crm_activities": "crm_activities",
}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await ensure_columns_exist(
        engine,
        {
            "crm_accounts": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "crm_deals": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "crm_quotes": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "crm_social_threads": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "crm_social_campaigns": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "crm_activities": [("company_id", "VARCHAR(64) DEFAULT ''")],
        },
    )
    await init_dynamic_columns_schema(engine)
    async with AsyncSessionLocal() as db:
        await seed_crm_data(db)
    yield


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description=(
        "UYOL Platforması — Servis 5: CRM & Sosial Media (Müstəqil Mikroservis). "
        "Müştəri bazası (VÖEN/Kredit limiti/Marşrutlar), Lojistika Satış Qıfı (Kanban → Lojistika Sifarişinə Çevirmə), "
        "Kommersiya Qiymət Təklifləri (Alış/Satış Marja, Incoterms), WhatsApp/Instagram/Facebook/LinkedIn Omnichannel Inbox, "
        "Sosial Media Kampaniyaları (CPL/ROI) və Aktivlik/Şikayət İdarəetməsi."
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
attach_service_license_guard(app, "crm")


@app.get("/health", tags=["Health"])
async def health():
    return {
        "status": "ok",
        "service": "05-crm",
        "version": config.service_version,
        "port": config.port,
    }


app.include_router(sales_router)
app.include_router(social_dashboard_router)
app.include_router(
    create_dynamic_columns_router(
        service_name="05-crm",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map=CRM_ENTITY_TABLES,
    )
)
