"""Shared pytest fixtures for isolated async SQLite DB and FastAPI AsyncClient tests."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from pathlib import Path

from httpx import ASGITransport, AsyncClient
import pytest
from sqlalchemy import event
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app import config as app_config
from app import database as app_database
from app import main as app_main
from app.agents import detective_matcher as app_detective_matcher
from app.config import Settings
from app.database import get_db, init_db
from app.main import create_app
from app.routers import health as app_health_router
from app.routers import items as app_items_router
from app.routers import matches as app_matches_router
from app.services import ai_client as app_ai_client


@pytest.fixture
def test_settings(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Settings:
    """Provide deterministic, offline test Settings with isolated upload dir and SQLite URL."""
    monkeypatch.setenv("GEMINI_API_KEY", "")
    app_config.get_settings.cache_clear()

    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    db_file = tmp_path / "test_campustrace.db"

    settings = Settings(
        gemini_api_key="",
        gemini_model="gemini-4-hydrogen",
        database_url=f"sqlite+aiosqlite:///{db_file.as_posix()}",
        cors_origins="http://localhost:5173",
        match_threshold=70.0,
        auto_seed=False,
        upload_dir=str(upload_dir),
    )

    def _override_get_settings() -> Settings:
        return settings

    for mod in (
        app_config,
        app_database,
        app_main,
        app_health_router,
        app_items_router,
        app_matches_router,
        app_ai_client,
        app_detective_matcher,
    ):
        monkeypatch.setattr(mod, "get_settings", _override_get_settings)

    return settings


@pytest.fixture
async def test_engine(test_settings: Settings) -> AsyncGenerator[AsyncEngine, None]:
    """Create and initialize an isolated async SQLite engine per test."""
    engine = create_async_engine(
        test_settings.database_url,
        echo=False,
        future=True,
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(engine.sync_engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    await init_db(target_engine=engine)
    try:
        yield engine
    finally:
        await engine.dispose()


@pytest.fixture
async def db_session(test_engine: AsyncEngine) -> AsyncGenerator[AsyncSession, None]:
    """Yield an isolated AsyncSession bound to the per-test SQLite database."""
    session_factory = async_sessionmaker(
        bind=test_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    async with session_factory() as session:
        try:
            yield session
        finally:
            await session.close()


@pytest.fixture
async def async_client(
    test_engine: AsyncEngine,
    test_settings: Settings,
) -> AsyncGenerator[AsyncClient, None]:
    """Provide an httpx.AsyncClient wired to FastAPI with get_db and get_settings overridden."""
    session_factory = async_sessionmaker(
        bind=test_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )

    async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            try:
                yield session
            finally:
                await session.close()

    test_app = create_app()
    test_app.dependency_overrides[get_db] = _override_get_db
    test_app.dependency_overrides[app_config.get_settings] = lambda: test_settings

    transport = ASGITransport(app=test_app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        yield client

    test_app.dependency_overrides.clear()
