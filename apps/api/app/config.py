from __future__ import annotations

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "U YOL Logistics ERP API"
    app_version: str = "1.0.0"
    environment: str = "development"

    # Local dev uses SQLite out-of-the-box; production switches to PostgreSQL via DATABASE_URL
    database_url: str = f"sqlite+aiosqlite:///{(BASE_DIR / 'uyol_erp.db').as_posix()}"

    # Microservice extraction switch: "all" or comma-separated list e.g. "tms,documents"
    enabled_modules: str = "all"

    # Event bus driver: "memory" (local monolith) or "nats" (microservices)
    event_bus_driver: str = "memory"
    nats_url: str = "nats://localhost:4222"

    # Auth & Security
    jwt_secret: str = "uyol-erp-dev-secret-change-in-production-2026"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 720
    default_tenant_id: str = "uyol-demo-tenant"

    # File storage for uploaded/generated documents
    storage_dir: str = str(BASE_DIR / "storage")

    # CORS
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000", "*"]

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")

    @property
    def enabled_module_set(self) -> set[str]:
        raw = self.enabled_modules.strip().lower()
        if not raw or raw == "all":
            return {
                "commercial",
                "tms",
                "wms",
                "customs",
                "finance",
                "documents",
                "visibility",
                "fleet",
                "analytics",
            }
        return {m.strip() for m in raw.split(",") if m.strip()}


settings = Settings()
