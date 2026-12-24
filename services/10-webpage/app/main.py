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
from app.database import init_db
from app.routers import public, sites
from uyol_sdk.service_licenses import attach_service_license_guard


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    yield


app = FastAPI(
    title=config.service_name,
    version=config.service_version,
    description="U YOL ERP — Servis 10: Web Page (Landing Page Visual Builder, Live Hosting, HTML Export & Lead Capture).",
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


@app.get("/health")
async def health():
    return {
        "service": "10-webpage",
        "status": "ok",
        "port": config.port,
        "db_engine": "postgresql" if config.is_postgres else "sqlite",
    }
