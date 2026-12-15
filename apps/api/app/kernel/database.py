from __future__ import annotations

from collections.abc import AsyncGenerator
from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.config import settings


class Base(DeclarativeBase):
    pass


connect_args = {"check_same_thread": False} if not settings.is_postgres else {}

engine = create_async_engine(
    settings.database_url,
    echo=False,
    future=True,
    connect_args=connect_args,
)

if not settings.is_postgres:
    @event.listens_for(engine.sync_engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.close()


AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


def module_table_args(schema_name: str) -> dict:
    """
    Microservice-ready schema isolation:
    - On PostgreSQL: creates real isolated DB schemas per module (schema_tms, schema_wms, etc.)
    - On local SQLite: tables use clean module-prefixed names without schema syntax error.
    """
    if settings.is_postgres:
        return {"schema": schema_name}
    return {}


async def init_db() -> None:
    if settings.is_postgres:
        schemas = [
            "platform",
            "commercial",
            "tms",
            "wms",
            "customs",
            "finance",
            "documents",
            "visibility",
            "fleet",
            "analytics",
        ]
        async with engine.begin() as conn:
            for s in schemas:
                await conn.execute(text(f'CREATE SCHEMA IF NOT EXISTS "{s}"'))
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
