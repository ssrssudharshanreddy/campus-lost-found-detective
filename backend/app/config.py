"""Application configuration powered by Pydantic BaseSettings."""

import os
from functools import lru_cache
from pathlib import Path

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def is_vercel_runtime() -> bool:
    """Return True when running inside Vercel's serverless environment."""
    return os.getenv("VERCEL") == "1" or bool(os.getenv("VERCEL_ENV"))


def _is_relative_sqlite_url(database_url: str) -> bool:
    """Return True for relative file-backed SQLite URLs that would hit EROFS on Vercel."""
    if not database_url.startswith("sqlite"):
        return False
    if ":memory:" in database_url or "/tmp/" in database_url:
        return False
    if ":///./" in database_url:
        return True
    tail = database_url.split(":///", 1)[-1]
    return (
        database_url.endswith("campustrace.db")
        and ":////" not in database_url
        and ":\\" not in database_url
        and ":/" not in tail
    )


def _default_database_url() -> str:
    if is_vercel_runtime():
        return "sqlite+aiosqlite:////tmp/campustrace.db"
    return "sqlite+aiosqlite:///./campustrace.db"


def _default_upload_dir() -> str:
    if is_vercel_runtime():
        return "/tmp/campustrace_uploads"
    return "uploads"


class Settings(BaseSettings):
    """Runtime settings for CampusTrace AI."""

    gemini_api_key: str = ""
    gemini_model: str = "gemini-4-hydrogen"
    database_url: str = Field(default_factory=_default_database_url)
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    cors_origin_regex: str = r"https://.*\.vercel\.app"
    match_threshold: float = 70.0
    auto_seed: bool = True
    upload_dir: str = Field(default_factory=_default_upload_dir)
    max_upload_bytes: int = 4 * 1024 * 1024

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @model_validator(mode="after")
    def _enforce_vercel_writable_paths(self) -> "Settings":
        """Route relative SQLite/upload paths to /tmp when running on Vercel's read-only FS."""
        if not is_vercel_runtime():
            return self

        if _is_relative_sqlite_url(self.database_url):
            self.database_url = "sqlite+aiosqlite:////tmp/campustrace.db"

        raw_upload = Path(self.upload_dir)
        is_rooted = raw_upload.is_absolute() or str(self.upload_dir).startswith("/")
        if not is_rooted or str(self.upload_dir).startswith("/var/task"):
            self.upload_dir = "/tmp/campustrace_uploads"
        return self

    @property
    def is_vercel(self) -> bool:
        """Whether the current process is executing in Vercel serverless runtime."""
        return is_vercel_runtime()

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse comma-separated CORS origins into a list."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
