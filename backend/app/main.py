"""FastAPI application entrypoint for CampusTrace AI."""

from __future__ import annotations

from collections.abc import Callable, Coroutine
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.config import get_settings
from app.database import ensure_app_initialized
from app.routers import resolve_upload_dir
from app.routers.health import router as health_router
from app.routers.items import router as items_router
from app.routers.matches import router as matches_router
from app.routers.recoveries import router as recoveries_router

_SECURITY_HEADERS: tuple[tuple[bytes, bytes], ...] = (
    (b"x-content-type-options", b"nosniff"),
    (b"x-frame-options", b"DENY"),
    (b"referrer-policy", b"strict-origin-when-cross-origin"),
    (b"permissions-policy", b"geolocation=(), microphone=(), camera=()"),
    (b"content-security-policy", b"default-src 'none'; frame-ancestors 'none'"),
)


class SecurityHeadersMiddleware:
    """Pure ASGI middleware appending OWASP security headers without buffering request bodies."""

    def __init__(self, app: Any) -> None:
        self.app = app

    async def __call__(
        self,
        scope: dict[str, Any],
        receive: Callable[[], Coroutine[Any, Any, dict[str, Any]]],
        send: Callable[[dict[str, Any]], Coroutine[Any, Any, None]],
    ) -> None:
        if scope.get("type") != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_security_headers(message: dict[str, Any]) -> None:
            if message.get("type") == "http.response.start":
                headers = list(message.get("headers") or [])
                existing_keys = {k.lower() for k, _ in headers}
                for key, val in _SECURITY_HEADERS:
                    if key not in existing_keys:
                        headers.append((key, val))
                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_with_security_headers)


def set_no_store_headers(response: Response) -> None:
    """Prevent browsers and edge CDNs from caching dynamic API responses."""
    response.headers["Cache-Control"] = "no-store, max-age=0"
    response.headers["Pragma"] = "no-cache"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize SQLite tables, ensure upload directory exists, and auto-seed demo data."""
    await ensure_app_initialized()
    yield


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application."""
    settings = get_settings()
    application = FastAPI(
        title="CampusTrace AI — The Lost & Found Detective",
        version="1.0.0",
        description=(
            "Autonomous multi-agent campus lost & found triage, matching, "
            "verification, and safe handoff API."
        ),
        lifespan=lifespan,
        dependencies=[Depends(set_no_store_headers)],
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_origin_regex=settings.cors_origin_regex or None,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    application.add_middleware(SecurityHeadersMiddleware)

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
