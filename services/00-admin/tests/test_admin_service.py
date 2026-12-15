from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.mark.asyncio
async def test_admin_health_and_valyuta_crud_with_finance_guard():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            h = await client.get("/health")
            assert h.status_code == 200
            assert h.json()["service"] == "00-admin"

            # Ensure Finance disabled to test standalone Admin Valyuta CRUD
            await client.patch("/api/v1/admin/config", json={"finance_service_enabled": False})
            # Add currency GBP, switch base, switch back, delete GBP
            add = await client.post("/api/v1/admin/currencies", json={"code": "GBP"})
            assert add.status_code == 200
            cid = add.json()["id"]

            sb = await client.patch("/api/v1/admin/currencies/base", json={"base_currency": "EUR"})
            assert sb.status_code == 200
            assert sb.json()["base_currency"] == "EUR"

            await client.patch("/api/v1/admin/currencies/base", json={"base_currency": "AZN"})
            dl = await client.delete(f"/api/v1/admin/currencies/{cid}")
            assert dl.status_code == 200

            # When Finance service is purchased -> Admin Valyuta writes are blocked (403)
            await client.patch("/api/v1/admin/config", json={"finance_service_enabled": True})
            blocked = await client.post("/api/v1/admin/currencies", json={"code": "AED"})
            assert blocked.status_code == 403
            await client.patch("/api/v1/admin/config", json={"finance_service_enabled": False})


@pytest.mark.asyncio
async def test_admin_immutable_logs_and_cross_service_ingest():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            ing = await client.post(
                "/api/v1/admin/logs/ingest",
                json={
                    "source_service": "01-logistics",
                    "action": "CREATE",
                    "entity_type": "Daşıma",
                    "entity_ref": "UY-LOG-9999",
                    "summary": "Yeni daşıma yaradıldı",
                },
            )
            assert ing.status_code == 200
            log_id = ing.json()["id"]

            logs = (await client.get("/api/v1/admin/logs?source_service=01-logistics")).json()
            assert logs["deletion_allowed"] is False
            assert any(x["id"] == log_id for x in logs["logs"])

            # Deletion MUST be forbidden (403)
            dl = await client.delete(f"/api/v1/admin/logs/{log_id}")
            assert dl.status_code == 403
            assert dl.json()["detail"]["code"] == "AUDIT_LOG_IMMUTABLE"


@pytest.mark.asyncio
async def test_admin_statistics_and_exports():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            st = await client.get("/api/v1/admin/statistics")
            assert st.status_code == 200
            assert st.json()["aggregated_by"] == "00-admin"

            for fmt in ("xlsx", "csv", "json"):
                exp = await client.get(f"/api/v1/admin/statistics/export?format={fmt}")
                assert exp.status_code == 200
                assert len(exp.content) > 40
