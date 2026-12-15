from __future__ import annotations

from typing import Any

import httpx

from app.config import config


class LogisticsServiceClient:
    """
    Service-isolation adapter for Servis 1 (01-logistics, Port 8001).
    Finance NEVER queries 01-logistics database tables directly; all reads go through this HTTP interface.
    """

    def __init__(self, base_url: str | None = None) -> None:
        self.base_url = (base_url or config.logistics_service_url).rstrip("/")

    async def fetch_shipments(self) -> list[dict[str, Any]]:
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                r = await client.get(f"{self.base_url}/api/v1/logistics/shipments")
                if r.status_code == 200:
                    data = r.json()
                    return data if isinstance(data, list) else data.get("items", [])
        except Exception:
            pass
        return []

    async def fetch_vehicles(self) -> list[dict[str, Any]]:
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                r = await client.get(f"{self.base_url}/api/v1/logistics/vehicles")
                if r.status_code == 200:
                    data = r.json()
                    return data if isinstance(data, list) else data.get("items", [])
        except Exception:
            pass
        return []

    async def fetch_drivers(self) -> list[dict[str, Any]]:
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                r = await client.get(f"{self.base_url}/api/v1/logistics/drivers")
                if r.status_code == 200:
                    data = r.json()
                    return data if isinstance(data, list) else data.get("drivers", [])
        except Exception:
            pass
        return []


logistics_client = LogisticsServiceClient()
