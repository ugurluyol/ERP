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


def schema_args() -> dict:
    return {}


async def init_db() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        # Safe idempotent column upgrades for existing production uyol_documents tables
        if config.is_postgres:
            stmts = [
                "ALTER TABLE stored_documents ADD COLUMN IF NOT EXISTS folder_id VARCHAR(64) DEFAULT ''",
                "ALTER TABLE stored_documents ADD COLUMN IF NOT EXISTS is_starred BOOLEAN DEFAULT FALSE",
                "ALTER TABLE stored_documents ADD COLUMN IF NOT EXISTS version INTEGER DEFAULT 1",
                "ALTER TABLE stored_documents ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW()",
            ]
            for s in stmts:
                try:
                    await conn.execute(text(s))
                except Exception:
                    pass
        else:
            existing = {
                row[1]
                for row in (await conn.execute(text("PRAGMA table_info(stored_documents)"))).fetchall()
            }
            adds = [
                ("folder_id", "VARCHAR(64) DEFAULT ''"),
                ("is_starred", "BOOLEAN DEFAULT 0"),
                ("version", "INTEGER DEFAULT 1"),
                ("updated_at", "DATETIME"),
            ]
            for col, col_def in adds:
                if col not in existing:
                    await conn.execute(text(f"ALTER TABLE stored_documents ADD COLUMN {col} {col_def}"))


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
