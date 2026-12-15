from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.kernel.database import AsyncSessionLocal, init_db
from app.kernel.router import router as platform_router
from app.modules.analytics.router import router as analytics_router
from app.modules.commercial.router import router as commercial_router
from app.modules.customs.router import router as customs_router
from app.modules.documents.router import router as documents_router
from app.modules.finance.router import register_finance_events, router as finance_router
from app.modules.fleet.router import mobile_router, router as fleet_router
from app.modules.tms.router import register_tms_events, router as tms_router
from app.modules.visibility.router import (
    public_router as public_tracking_router,
    register_visibility_events,
    router as visibility_router,
)
from app.modules.wms.router import router as wms_router
from app.seed import seed_demo_data


def _register_event_handlers() -> None:
    enabled = settings.enabled_module_set
    if "tms" in enabled:
        register_tms_events()
    if "finance" in enabled:
        register_finance_events()
    if "visibility" in enabled:
        register_visibility_events()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    _register_event_handlers()
    async with AsyncSessionLocal() as db:
        await seed_demo_data(db)
    yield


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "U YOL Logistics ERP — Mikroservisə hazır, 9 müstəqil satıla bilən modullu, "
            "Excel Import/Export, Dinamik Sütunlar, Dünya Xəritəsi, Sənəd Şablon Builder (E-İmza hazır) "
            "və Mobil Tətbiq API-li lojistika platforması."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Always mount Platform Kernel & Public Tracking
    app.include_router(platform_router)
    app.include_router(public_tracking_router)

    # Mount only ENABLED_MODULES (enables zero-code microservice extraction!)
    enabled = settings.enabled_module_set
    module_routers = {
        "commercial": [commercial_router],
        "tms": [tms_router],
        "wms": [wms_router],
        "customs": [customs_router],
        "finance": [finance_router],
        "documents": [documents_router],
        "visibility": [visibility_router],
        "fleet": [fleet_router, mobile_router],
        "analytics": [analytics_router],
    }

    for mod_key, routers in module_routers.items():
        if mod_key in enabled:
            for r in routers:
                app.include_router(r)

    @app.get("/health", tags=["Health"])
    async def health():
        return {
            "status": "ok",
            "app": settings.app_name,
            "version": settings.app_version,
            "enabled_modules": sorted(list(settings.enabled_module_set)),
            "database_driver": "postgresql" if settings.is_postgres else "sqlite_local",
        }

    return app


app = create_app()
