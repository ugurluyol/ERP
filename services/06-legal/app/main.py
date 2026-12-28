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
from app.routers.customs_and_cases import router as customs_cases_router
from app.routers.damage_and_signing import router as damage_signing_router
from app.routers.documents_and_templates import router as docs_templates_router
from app.seed import seed_legal_data
from uyol_sdk.company_context import ensure_columns_exist
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.service_licenses import attach_service_license_guard

LEGAL_ENTITY_TABLES = {
    "legal_documents": "legal_documents",
    "legal_templates": "legal_templates",
    "legal_customs": "legal_customs_declarations",
    "legal_contracts": "legal_commercial_contracts",
    "legal_claims": "legal_claims",
    "legal_damage_protocols": "legal_damage_protocols",
    "legal_permits": "legal_permits",
}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await ensure_columns_exist(
        engine,
        {
            "legal_documents": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "legal_customs_declarations": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "legal_commercial_contracts": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "legal_claims": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "legal_permits": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "legal_damage_protocols": [("company_id", "VARCHAR(64) DEFAULT ''")],
        },
    )
    await init_dynamic_columns_schema(engine)
    async with AsyncSessionLocal() as db:
        await seed_legal_data(db)
    yield


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description=(
        "UYOL Platforması — Servis 6: Hüquq, Gömrük & Sənədlər (Müstəqil Mikroservis). "
        "Sənəd Arxivi (fayl saxlama), Hazır + İstifadəçi Şablon Yaradıcısı ({{placeholder}}), "
        "ASAN İmza / SİMA İmza E-İmza hazırlığı, AR DGK Gömrük Bəyannamələri (IM-40/EX-10/TR-80, XİF MN), "
        "Kommersiya Müqavilələri, CMR Yük İddiaları və DOZVOL/TIR Carnet İcazələri."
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
attach_service_license_guard(app, "legal")


@app.get("/health", tags=["Health"])
async def health():
    return {
        "status": "ok",
        "service": "06-legal",
        "version": config.service_version,
        "port": config.port,
        "esign_ready": True,
    }


app.include_router(docs_templates_router)
app.include_router(customs_cases_router)
app.include_router(damage_signing_router)
app.include_router(
    create_dynamic_columns_router(
        service_name="06-legal",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map=LEGAL_ENTITY_TABLES,
    )
)

from app.models import CommercialContract, LegalDocumentTemplate
from uyol_sdk.recycle_bin import attach_recycle_bin_routes

attach_recycle_bin_routes(
    app,
    get_db,
    {
        "legal_contract": CommercialContract,
        "legal_template": LegalDocumentTemplate,
    },
)
