"""FastAPI application entrypoint for CampusTrace AI."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.config import get_settings
from app.database import AsyncSessionLocal, init_db
from app.routers import resolve_upload_dir
from app.routers.health import router as health_router
from app.routers.items import router as items_router
from app.routers.matches import router as matches_router
from app.routers.recoveries import router as recoveries_router
from app.seed import seed_demo_data


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize SQLite tables, ensure upload directory exists, and auto-seed demo data."""
    settings = get_settings()
    resolve_upload_dir(settings)
    await init_db()
    if settings.auto_seed:
        async with AsyncSessionLocal() as db:
            await seed_demo_data(db)
    yield


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application."""
    settings = get_settings()
    application = FastAPI(
        title="CampusTrace AI — The Lost & Found Detective",
        version="1.0.0",
        description="Autonomous multi-agent campus lost & found triage, matching, verification, and safe handoff API.",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(health_router, prefix="/api")
    application.include_router(items_router, prefix="/api")
    application.include_router(matches_router, prefix="/api")
    application.include_router(recoveries_router, prefix="/api")

    @application.get("/api/uploads/{filename}", tags=["uploads"])
    async def fetch_uploaded_image(filename: str) -> FileResponse:
        """Safely serve uploaded item photos without path traversal."""
        safe_name = Path(filename).name
        if safe_name != filename or ".." in filename or "/" in filename or "\\" in filename:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid filename.",
            )
        upload_dir = resolve_upload_dir(get_settings()).resolve()
        candidate = (upload_dir / safe_name).resolve()
        if candidate.parent != upload_dir or not candidate.is_file():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Uploaded image not found.",
            )
        return FileResponse(candidate)

    return application


app = create_app()
