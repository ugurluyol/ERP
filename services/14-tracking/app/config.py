from __future__ import annotations

import os
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = SERVICE_ROOT / "data" / "tracking.db"
DEFAULT_DB_PATH.parent.mkdir(parents=True, exist_ok=True)


class TrackingSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    service_name: str = "UYOL ERP — Müştəri Yük İzləmə Servisi (14-tracking)"
    service_version: str = "1.0.0"
    port: int = int(os.getenv("PORT", "8014"))
    app_env: str = os.getenv("APP_ENV", "dev")
    default_tenant_id: str = os.getenv("DEFAULT_TENANT_ID", "uyol-tenant-01")
    database_url: str = os.getenv("DATABASE_URL", f"sqlite+aiosqlite:///{DEFAULT_DB_PATH.as_posix()}")
    cors_origins: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://logistics.uyol.app",
        "https://track.uyol.app",
    ]

    admin_service_url: str = os.getenv("ADMIN_SERVICE_URL", "http://127.0.0.1:8000")
    logistics_service_url: str = os.getenv("LOGISTICS_SERVICE_URL", "http://127.0.0.1:8001")
    email_service_url: str = os.getenv("EMAIL_SERVICE_URL", "http://127.0.0.1:8008")
    public_base_url: str = os.getenv("PUBLIC_BASE_URL", "https://logistics.uyol.app")
    public_track_base_url: str = os.getenv("PUBLIC_TRACK_BASE_URL", "https://track.uyol.app")
    internal_sync_secret: str = os.getenv("INTERNAL_SYNC_SECRET", "uyol-internal-sync-dev")

    # Fallback platform SMTP (used if user's personal mailbox in 08-email is not connected)
    smtp_host: str = os.getenv("SMTP_HOST", "")
    smtp_port: int = int(os.getenv("SMTP_PORT", "587"))
    smtp_user: str = os.getenv("SMTP_USER", "")
    smtp_password: str = os.getenv("SMTP_PASSWORD", "")
    smtp_from: str = os.getenv("SMTP_FROM", "no-reply@uyol.app")
    smtp_use_tls: bool = os.getenv("SMTP_USE_TLS", "true").lower() in ("1", "true", "yes")

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")


config = TrackingSettings()
