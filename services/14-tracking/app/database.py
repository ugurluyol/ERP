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


async def _ensure_extra_columns(conn) -> None:
    """Idempotently adds new email-tracking columns on existing PostgreSQL or SQLite tables."""
    if config.is_postgres:
        stmts = [
            "ALTER TABLE tracked_cargos ADD COLUMN IF NOT EXISTS customer_email VARCHAR(180) DEFAULT ''",
            "ALTER TABLE tracked_cargos ADD COLUMN IF NOT EXISTS email_sent_count INTEGER DEFAULT 0",
            "ALTER TABLE tracked_cargos ADD COLUMN IF NOT EXISTS last_emailed_at TIMESTAMPTZ",
        ]
        for s in stmts:
            await conn.execute(text(s))
    else:
        res = await conn.execute(text("PRAGMA table_info(tracked_cargos)"))
        cols = {row[1] for row in res.fetchall()}
        if "customer_email" not in cols:
            await conn.execute(text("ALTER TABLE tracked_cargos ADD COLUMN customer_email VARCHAR(180) DEFAULT ''"))
        if "email_sent_count" not in cols:
            await conn.execute(text("ALTER TABLE tracked_cargos ADD COLUMN email_sent_count INTEGER DEFAULT 0"))
        if "last_emailed_at" not in cols:
            await conn.execute(text("ALTER TABLE tracked_cargos ADD COLUMN last_emailed_at DATETIME"))


async def init_db() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await _ensure_extra_columns(conn)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
