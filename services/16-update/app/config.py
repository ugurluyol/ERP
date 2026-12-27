from __future__ import annotations

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


SERVICE_DIR = Path(__file__).resolve().parent.parent


class LogisticsServiceConfig(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    service_name: str = "UYOL Servis 16: Update — Yeni Logistika UI (16-update)"
    service_version: str = "2.0.0"
    port: int = 8016

    # Production uses PostgreSQL (uyol_update); local dev runs zero-setup SQLite
    database_url: str = f"sqlite+aiosqlite:///{(SERVICE_DIR / 'update_service.db').as_posix()}"
    default_tenant_id: str = "uyol-tenant-01"
    hr_service_url: str = "http://127.0.0.1:8004"
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000", "*"]

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")


config = LogisticsServiceConfig()
