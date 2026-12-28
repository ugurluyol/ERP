from __future__ import annotations

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


SERVICE_DIR = Path(__file__).resolve().parent.parent


class AdminServiceConfig(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    service_name: str = "UYOL Servis 0: Admin (00-admin)"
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
    webpage_service_url: str = "http://127.0.0.1:8010"
    documents_service_url: str = "http://127.0.0.1:8012"
    telegram_service_url: str = "http://127.0.0.1:8013"
    tracking_service_url: str = "http://127.0.0.1:8014"
    studio_service_url: str = "http://127.0.0.1:8015"
    update_service_url: str = "http://127.0.0.1:8016"
    internal_sync_secret: str = "uyol-internal-sync-change-in-prod"
    bootstrap_admin_email: str = "admin@uyol.app"
    bootstrap_admin_password: str = ""
    # Central Account & Identity API v2.0.0 (https://accounts.uyol.app) — Primary Source of Truth
    central_account_enabled: bool = True
    central_account_api_url: str = "https://accounts.uyol.app"
    central_account_service_key: str = ""
    central_account_system_code: str = "ERP"
    central_account_webhook_secret: str = ""
    central_account_allow_local_fallback: bool = True
    # Legacy/Optional mail.uyol.app IMAP Authentication (disabled by default once Central Account is active)
    mail_auth_enabled: bool = False
    mail_imap_host: str = "mail.uyol.app"
    mail_imap_port: int = 993
    mail_imap_ssl: bool = True
    mail_auth_allow_local_fallback: bool = True
    # Comma-separated fallback emails (only needed if legacy IMAP auth is enabled)
    super_admin_emails: str = ""
    business_admin_emails: str = ""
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
