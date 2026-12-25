from __future__ import annotations

import os
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = SERVICE_ROOT / "data" / "documents.db"
DEFAULT_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
STORAGE_ROOT = SERVICE_ROOT / "storage" / "files"
STORAGE_ROOT.mkdir(parents=True, exist_ok=True)


class DocumentsSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    service_name: str = "U YOL ERP — Sənədlər Bazası Servisi (12-documents)"
    service_version: str = "1.0.0"
    port: int = int(os.getenv("PORT", "8012"))
    app_env: str = os.getenv("APP_ENV", "dev")
    default_tenant_id: str = os.getenv("DEFAULT_TENANT_ID", "uyol-tenant-01")
    database_url: str = os.getenv("DATABASE_URL", f"sqlite+aiosqlite:///{DEFAULT_DB_PATH.as_posix()}")
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000", "https://logistics.uyol.app"]
    admin_service_url: str = os.getenv("ADMIN_SERVICE_URL", "http://127.0.0.1:8000")
    public_base_url: str = os.getenv("PUBLIC_BASE_URL", "https://logistics.uyol.app")
    internal_sync_secret: str = os.getenv("INTERNAL_SYNC_SECRET", "uyol-internal-sync-dev")
    max_upload_bytes: int = int(os.getenv("MAX_DOCUMENT_BYTES", str(50 * 1024 * 1024)))  # 50 MB

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")


config = DocumentsSettings()
