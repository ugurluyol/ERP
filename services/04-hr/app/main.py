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
from app.routers.documents_and_contracts import router as docs_contracts_router
from app.routers.employees import router as employees_router
from app.routers.operations import router as operations_router
from app.routers.payroll_extended import router as payroll_extended_router
from app.seed import seed_hr_data
from uyol_sdk.company_context import ensure_columns_exist
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.service_licenses import attach_service_license_guard

HR_ENTITY_TABLES = {
    "hr_employees": "hr_employees",
    "hr_birthdays": "hr_employees",
    "hr_driver_profiles": "hr_driver_profiles",
    "hr_documents": "hr_stored_documents",
    "hr_contracts": "hr_contracts",
    "hr_attendance": "hr_attendance",
    "hr_leaves": "hr_leave_requests",
    "hr_payroll": "hr_payroll_records",
    "hr_vacancies": "hr_vacancies",
    "hr_candidates": "hr_candidates",
    "hr_trainings": "hr_trainings",
}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await ensure_columns_exist(
        engine,
        {
            "hr_employees": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "hr_payroll_records": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "hr_stored_documents": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "hr_contracts": [("company_id", "VARCHAR(64) DEFAULT ''")],
        },
    )
    await init_dynamic_columns_schema(engine)
    async with AsyncSessionLocal() as db:
        await seed_hr_data(db)
    yield


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description=(
        "UYOL Platforması — Servis 4: İnsan Resursları (Müstəqil Mikroservis). "
        "Əməkdaş bazası və sistem hesabı yaratma, TIR sürücüləri & sənəd uyğunluğu (CE, ADR, Taxoqraf, Tibbi, Viza), "
        "Davamiyyət & AETR nəzarəti, Məzuniyyət & Ezamiyyət, AR Əməkhaqqı (DSMF/İTS/İşsizlik/Gəlir Vergisi), "
        "İşə Qəbul (Namizəd → Əməkdaş) və SƏTƏM təlimləri."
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
attach_service_license_guard(app, "hr")


@app.get("/health", tags=["Health"])
async def health():
    return {
        "status": "ok",
        "service": "04-hr",
        "version": config.service_version,
        "port": config.port,
    }


app.include_router(employees_router)
app.include_router(operations_router)
app.include_router(docs_contracts_router)
app.include_router(payroll_extended_router)
app.include_router(
    create_dynamic_columns_router(
        service_name="04-hr",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map=HR_ENTITY_TABLES,
    )
)

from app.models import HrContract, HrDriverProfile, HrEmployee, HrStoredDocument
from app.routers.documents_and_contracts import DOCS_STORAGE_DIR as HR_DOCS_STORAGE_DIR
from uyol_sdk.recycle_bin import attach_recycle_bin_routes


async def _purge_hr_document_file(_db, body):
    fname = ((body.payload or {}).get("row") or {}).get("stored_filename")
    if fname:
        fp = HR_DOCS_STORAGE_DIR / str(fname)
        if fp.exists():
            try:
                fp.unlink()
            except Exception:
                pass
    return {"purged": True, "entity_id": body.entity_id}


attach_recycle_bin_routes(
    app,
    get_db,
    {
        "hr_employee": (HrEmployee, {"driver_profile": HrDriverProfile}),
        "hr_document": HrStoredDocument,
        "hr_contract": HrContract,
    },
    custom_purge_handlers={"hr_document": _purge_hr_document_file},
)
