"""Async SQLAlchemy 2.0 database engine, session factory, and initialization."""

from collections.abc import AsyncGenerator
from pathlib import Path

from sqlalchemy import event
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.config import get_settings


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
    if url.startswith("sqlite"):
        connect_args["check_same_thread"] = False

    async_engine = create_async_engine(
        url,
        echo=False,
        future=True,
        connect_args=connect_args,
    )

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


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency yielding an async database session."""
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
