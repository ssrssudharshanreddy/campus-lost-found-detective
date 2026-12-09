"""Async SQLAlchemy 2.0 database engine, session factory, and serverless-safe initialization."""

import asyncio
from collections.abc import AsyncGenerator
import logging
from pathlib import Path
import time

from sqlalchemy import event
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool

from app.config import get_settings, is_vercel_runtime

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    """Base declarative class for all ORM models."""


def _ensure_sqlite_parent(database_url: str) -> None:
    """Ensure parent directory exists for file-backed SQLite URLs (e.g. /tmp on serverless)."""
    if not database_url.startswith("sqlite"):
        return
    try:
        db_name = make_url(database_url).database
    except Exception:
        return
    if not db_name or db_name == ":memory:":
        return
    Path(db_name).parent.mkdir(parents=True, exist_ok=True)


def _build_engine(database_url: str | None = None) -> AsyncEngine:
    url = database_url or get_settings().database_url
    _ensure_sqlite_parent(url)

    connect_args: dict[str, object] = {}
    engine_kwargs: dict[str, object] = {
        "echo": False,
        "future": True,
    }
    if url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
        # Close SQLite/aiosqlite connections after every request to avoid serverless thread hangs.
        engine_kwargs["poolclass"] = NullPool
    elif is_vercel_runtime():
        engine_kwargs["poolclass"] = NullPool

    engine_kwargs["connect_args"] = connect_args

    async_engine = create_async_engine(url, **engine_kwargs)

    if url.startswith("sqlite"):
        @event.listens_for(async_engine.sync_engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return async_engine


engine: AsyncEngine = _build_engine()

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)

_init_lock = asyncio.Lock()
_initialized = False


async def ensure_app_initialized() -> None:
    """Idempotently initialize upload storage, SQLite tables, and deterministic demo seed."""
    global _initialized
    if _initialized:
        return
    async with _init_lock:
        if _initialized:
            return
        t0 = time.perf_counter()
        from app.routers import resolve_upload_dir
        from app.seed import seed_demo_data

        settings = get_settings()
        resolve_upload_dir(settings)
        await init_db()
        if settings.auto_seed:
            async with AsyncSessionLocal() as db:
                await seed_demo_data(db)
        _initialized = True
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        logger.info("ensure_app_initialized completed in %sms (vercel=%s)", elapsed_ms, is_vercel_runtime())


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency yielding an async database session with lazy serverless init."""
    if not _initialized:
        await ensure_app_initialized()
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


async def init_db(target_engine: AsyncEngine | None = None) -> None:
    """Create all database tables via Base.metadata.create_all."""
    import app.models  # noqa: F401  Ensure ORM models are registered on Base.metadata

    active_engine = target_engine or engine
    _ensure_sqlite_parent(str(active_engine.url))
    async with active_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
