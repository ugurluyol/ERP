from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


SERVICE_ROOT = Path(__file__).resolve().parents[1]


@dataclass(frozen=True)
class AnalyticsServiceConfig:
    service_name: str = "07-analytics"
    service_version: str = "1.0.0"
    default_tenant_id: str = os.getenv("UYOL_DEFAULT_TENANT", "uyol-default")
    database_url: str = os.getenv(
        "ANALYTICS_DATABASE_URL",
        f"sqlite+aiosqlite:///{(SERVICE_ROOT / 'analytics_service.db').as_posix()}",
    )
    admin_service_url: str = os.getenv("ADMIN_SERVICE_URL", "http://127.0.0.1:8000")
    logistics_service_url: str = os.getenv("LOGISTICS_SERVICE_URL", "http://127.0.0.1:8001")
    tasks_service_url: str = os.getenv("TASKS_SERVICE_URL", "http://127.0.0.1:8002")
    finance_service_url: str = os.getenv("FINANCE_SERVICE_URL", "http://127.0.0.1:8003")
    hr_service_url: str = os.getenv("HR_SERVICE_URL", "http://127.0.0.1:8004")
    crm_service_url: str = os.getenv("CRM_SERVICE_URL", "http://127.0.0.1:8005")
    legal_service_url: str = os.getenv("LEGAL_SERVICE_URL", "http://127.0.0.1:8006")


config = AnalyticsServiceConfig()
