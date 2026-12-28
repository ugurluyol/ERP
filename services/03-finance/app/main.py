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
from app.routers.company_pnl import router as company_pnl_router
from app.routers.counterparties import router as counterparties_router
from app.routers.dashboard import router as dashboard_router
from app.routers.fleet_finance import router as fleet_router
from app.routers.fx_and_sync import router as fx_sync_router
from app.routers.invoices import router as invoices_router
from app.routers.treasury import router as treasury_router
from app.routers.trip_pnl import router as trip_pnl_router
from app.seed import seed_finance_data
from uyol_sdk.company_context import ensure_columns_exist
from uyol_sdk.dynamic_columns import create_dynamic_columns_router, init_dynamic_columns_schema
from uyol_sdk.service_licenses import attach_service_license_guard

FINANCE_ENTITY_TABLES = {
    "finance_trips": "finance_trip_cards",
    "finance_trip_items": "finance_trip_items",
    "finance_invoices": "finance_invoices",
    "finance_counterparties": "finance_counterparties",
    "finance_adjustments": "finance_adjustment_notes",
    "finance_treasury_accounts": "finance_treasury_accounts",
    "finance_payments": "finance_payments",
    "finance_payment_calendar": "finance_payment_calendar",
    "finance_fleet_expenses": "finance_fleet_expenses",
    "finance_driver_settlements": "finance_driver_settlements",
    "finance_exchange_rates": "finance_exchange_rates",
    "finance_1c_logs": "finance_1c_sync_logs",
    "finance_ledger": "finance_ledger_entries",
    "finance_audit_logs": "finance_audit_logs",
}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    await ensure_columns_exist(
        engine,
        {
            "finance_trip_cards": [
                ("company_id", "VARCHAR(64) DEFAULT ''"),
                ("is_intercompany", "BOOLEAN DEFAULT FALSE"),
                ("counter_company_id", "VARCHAR(64) DEFAULT ''"),
            ],
            "finance_invoices": [
                ("company_id", "VARCHAR(64) DEFAULT ''"),
                ("is_intercompany", "BOOLEAN DEFAULT FALSE"),
                ("counter_company_id", "VARCHAR(64) DEFAULT ''"),
            ],
            "finance_treasury_accounts": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "finance_payments": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "finance_ledger_entries": [("company_id", "VARCHAR(64) DEFAULT ''")],
            "finance_fleet_expenses": [("company_id", "VARCHAR(64) DEFAULT ''")],
        },
    )
    await init_dynamic_columns_schema(engine)
    async with AsyncSessionLocal() as db:
        await seed_finance_data(db)
    yield


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description=(
        "UYOL Platforması — Servis 3: Maliyyə (Müstəqil Mikroservis). "
        "1C:Mühasibatlıq / 1C:ТЛЭ / 1C:УАТ uyğun Reys P&L, Debitor/Kreditor & Üzləşdirmə Aktı, "
        "e-Qaimə & ƏDV (0%/18%/ƏDV-siz), Multi-Valyuta FX fərqləri, Bank/Kassa & Ödəniş Təqvimi, "
        "Avtopark & Sürücü Hesablaşmaları, Dəyişməz Jurnal və 1C Sinxronizasiya Qatı."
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
    "finance",
    exempt_prefixes=("/api/v1/finance/company-ytd-revenue",),
)


@app.get("/health", tags=["Health"])
async def health():
    return {
        "status": "ok",
        "service": "03-finance",
        "version": config.service_version,
        "port": config.port,
        "base_currency": "AZN",
        "decimal_precision": "DECIMAL(18,4) / DECIMAL(18,6)",
    }


app.include_router(dashboard_router)
app.include_router(company_pnl_router)
app.include_router(trip_pnl_router)
app.include_router(counterparties_router)
app.include_router(invoices_router)
app.include_router(treasury_router)
app.include_router(fleet_router)
app.include_router(fx_sync_router)
app.include_router(
    create_dynamic_columns_router(
        service_name="03-finance",
        get_db=get_db,
        tenant_id=config.default_tenant_id,
        storage_dir=Path(__file__).resolve().parent.parent / "storage" / "column_files",
        entity_table_map=FINANCE_ENTITY_TABLES,
    )
)

from app.models import FinanceIntercompanyEntry, FinanceInvoice, FinanceInvoiceLine, FinanceTripItem
from uyol_sdk.recycle_bin import attach_recycle_bin_routes

attach_recycle_bin_routes(
    app,
    get_db,
    {
        "finance_invoice": (FinanceInvoice, {"lines": FinanceInvoiceLine}),
        "finance_trip_item": FinanceTripItem,
        "finance_intercompany": FinanceIntercompanyEntry,
    },
)
