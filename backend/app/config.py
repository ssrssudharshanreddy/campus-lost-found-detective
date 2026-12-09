"""Application configuration powered by Pydantic BaseSettings."""

from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings for CampusTrace AI."""

    gemini_api_key: str = ""
    gemini_model: str = "gemini-4-hydrogen"
    database_url: str = "sqlite+aiosqlite:///./campustrace.db"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    match_threshold: float = 70.0
    auto_seed: bool = True
    upload_dir: str = "uploads"
    max_upload_bytes: int = 5 * 1024 * 1024

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse comma-separated CORS origins into a list."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
