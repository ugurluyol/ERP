from __future__ import annotations

from collections.abc import AsyncGenerator
from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.config import config


class Base(DeclarativeBase):
    pass


connect_args = {"check_same_thread": False} if not config.is_postgres else {}
engine = create_async_engine(config.database_url, echo=False, future=True, connect_args=connect_args)

if not config.is_postgres:
    @event.listens_for(engine.sync_engine, "connect")
    def _sqlite_pragmas(dbapi_conn, _record):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA journal_mode=WAL;")
        cur.execute("PRAGMA foreign_keys=ON;")
        cur.close()


AsyncSessionLocal = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False, autoflush=False)


def schema_args(schema_name: str = "logistics") -> dict:
    # Each microservice has its own dedicated PostgreSQL database (uyol_logistics),
    # so tables live in the default `public` schema (keeps ForeignKeys & ALTER TABLE DDL portable).
    _ = schema_name
    return {}


async def init_db() -> None:
    if config.is_postgres:
        async with engine.begin() as conn:
            await conn.execute(text('CREATE SCHEMA IF NOT EXISTS "logistics"'))
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
