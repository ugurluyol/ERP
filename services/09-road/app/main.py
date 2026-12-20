from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import config
from app.database import AsyncSessionLocal, init_db
from app.routers import dashboard, fleet, messages, references, tir, trips
from app.seed import ensure_reference_defaults


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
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

app.include_router(dashboard.router)
app.include_router(trips.router)
app.include_router(fleet.router)
app.include_router(tir.router)
app.include_router(references.router)
app.include_router(messages.router)


@app.get("/health")
async def health():
    return {
        "service": "09-road",
        "status": "ok",
        "port": config.port,
        "db_engine": "postgresql" if config.is_postgres else "sqlite",
    }
