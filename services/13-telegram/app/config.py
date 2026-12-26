from __future__ import annotations

import os
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = SERVICE_ROOT / "data" / "telegram.db"
DEFAULT_DB_PATH.parent.mkdir(parents=True, exist_ok=True)


class TelegramSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    service_name: str = "UYOL ERP — Telegram Sürücü Çatı Servisi (13-telegram)"
    service_version: str = "1.0.0"
    port: int = int(os.getenv("PORT", "8013"))
    app_env: str = os.getenv("APP_ENV", "dev")
    default_tenant_id: str = os.getenv("DEFAULT_TENANT_ID", "uyol-tenant-01")
    database_url: str = os.getenv("DATABASE_URL", f"sqlite+aiosqlite:///{DEFAULT_DB_PATH.as_posix()}")
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000", "https://logistics.uyol.app"]

    admin_service_url: str = os.getenv("ADMIN_SERVICE_URL", "http://127.0.0.1:8000")
    tasks_service_url: str = os.getenv("TASKS_SERVICE_URL", "http://127.0.0.1:8002")
    documents_service_url: str = os.getenv("DOCUMENTS_SERVICE_URL", "http://127.0.0.1:8012")
    public_base_url: str = os.getenv("PUBLIC_BASE_URL", "https://logistics.uyol.app")
    internal_sync_secret: str = os.getenv("INTERNAL_SYNC_SECRET", "uyol-internal-sync-dev")

    # Shared UYOL Bot credentials (stored ONLY in server .env.prod — NEVER in git!)
    telegram_bot_token: str = os.getenv("TELEGRAM_BOT_TOKEN", "")
    telegram_bot_username: str = os.getenv("TELEGRAM_BOT_USERNAME", "")
    telegram_webhook_secret: str = os.getenv("TELEGRAM_WEBHOOK_SECRET", "")
    # "polling" (default: outbound long-polling, immune to Cloudflare/WAF/firewall/webhook-secret drift)
    # or "webhook" (inbound HTTPS webhook)
    telegram_mode: str = os.getenv("TELEGRAM_MODE", "polling").strip().lower()
    max_telegram_file_bytes: int = 20 * 1024 * 1024  # Telegram Bot API hard limit: 20 MB

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")


config = TelegramSettings()
