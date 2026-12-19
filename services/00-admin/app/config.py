from __future__ import annotations

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


SERVICE_DIR = Path(__file__).resolve().parent.parent


class AdminServiceConfig(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    service_name: str = "U YOL Servis 0: Admin (00-admin)"
    service_version: str = "2.0.0"
    port: int = 8000

    database_url: str = f"sqlite+aiosqlite:///{(SERVICE_DIR / 'admin_service.db').as_posix()}"
    default_tenant_id: str = "uyol-tenant-01"
    logistics_service_url: str = "http://127.0.0.1:8001"
    tasks_service_url: str = "http://127.0.0.1:8002"
    finance_service_url: str = "http://127.0.0.1:8003"
    hr_service_url: str = "http://127.0.0.1:8004"
    crm_service_url: str = "http://127.0.0.1:8005"
    legal_service_url: str = "http://127.0.0.1:8006"
    analytics_service_url: str = "http://127.0.0.1:8007"
    email_service_url: str = "http://127.0.0.1:8008"
    internal_sync_secret: str = "uyol-internal-sync-change-in-prod"
    bootstrap_admin_email: str = "admin@uyol.app"
    bootstrap_admin_password: str = ""
    frontend_base_url: str = "http://localhost:3000"
    base_domain: str = "uyol.app"
    url_scheme: str = "https"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "no-reply@uyol.az"
    smtp_use_tls: bool = True
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000", "*"]

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")


config = AdminServiceConfig()
