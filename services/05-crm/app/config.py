from __future__ import annotations

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


SERVICE_DIR = Path(__file__).resolve().parent.parent


class CrmServiceConfig(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    service_name: str = "U YOL Servis 5: CRM & Sosial Media (05-crm)"
    service_version: str = "1.0.0"
    port: int = 8005

    database_url: str = f"sqlite+aiosqlite:///{(SERVICE_DIR / 'crm_service.db').as_posix()}"
    default_tenant_id: str = "uyol-tenant-01"
    admin_service_url: str = "http://127.0.0.1:8000"
    logistics_service_url: str = "http://127.0.0.1:8001"
    tasks_service_url: str = "http://127.0.0.1:8002"
    finance_service_url: str = "http://127.0.0.1:8003"
    hr_service_url: str = "http://127.0.0.1:8004"
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000", "*"]

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")


config = CrmServiceConfig()
