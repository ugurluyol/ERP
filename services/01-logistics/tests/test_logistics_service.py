from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.mark.asyncio
async def test_health_and_live_currency_api():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            h = await client.get("/health")
            assert h.status_code == 200
            assert h.json()["service"] == "01-logistics"

            fx = await client.get("/api/v1/currency/rates")
            assert fx.status_code == 200
            data = fx.json()
            assert data["base_currency"] == "AZN"
            assert "USD" in data["rates_to_base"]
            assert "EUR" in data["rates_to_base"]
            assert "TRY" in data["rates_to_base"]
            assert len(data["currencies"]) >= 6

            conv = await client.get("/api/v1/currency/convert", params={"amount": 100, "from_currency": "USD", "to_currency": "AZN"})
            assert conv.status_code == 200
            assert conv.json()["converted_amount"] > 100


@pytest.mark.asyncio
async def test_loading_unloading_deadline_penalty_calculation():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Company sets 200 EUR/day delay fee on a shipment that delayed 2 days loading + 1 day unloading = 3 days -> 600 EUR
            resp = await client.post(
                "/api/v1/logistics/shipments",
                json={
                    "customer_name": "Deadline Test MMC",
                    "mode": "road",
                    "origin": "İstanbul, TR",
                    "destination": "Bakı, AZ",
                    "freight_price": 3000,
                    "freight_currency": "EUR",
                    "daily_delay_fee": 200,
                    "delay_fee_currency": "EUR",
                    "loading_arrived_at": "2026-12-01",
                    "loading_deadline": "2026-12-02",
                    "loading_completed_at": "2026-12-04",   # 2 days overdue
                    "unloading_arrived_at": "2026-12-08",
                    "unloading_deadline": "2026-12-09",
                    "unloading_completed_at": "2026-12-10", # 1 day overdue
                },
            )
            assert resp.status_code == 200
            s = resp.json()
            assert s["loading_delay_days"] == 2
            assert s["unloading_delay_days"] == 1
            assert s["total_delay_days"] == 3
            assert s["total_delay_fee"] == 600.0
            assert s["delay_fee_currency"] == "EUR"
            assert s["deadline_status"] == "overdue"


@pytest.mark.asyncio
async def test_multi_item_editable_expenses_and_total_rollup():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            s_resp = await client.post(
                "/api/v1/logistics/shipments",
                json={
                    "customer_name": "Multi Expense MMC",
                    "origin": "Bakı, AZ",
                    "destination": "İstanbul, TR",
                    "freight_price": 2500,
                    "freight_currency": "USD",
                },
            )
            sid = s_resp.json()["id"]
            assert s_resp.json()["expenses_count"] == 0
            assert s_resp.json()["total_expenses_base"] == 0.0

            # Add 1st expense in AZN
            r1 = await client.post(
                f"/api/v1/logistics/shipments/{sid}/expenses",
                json={"category": "Yol rüsumu (Toll)", "reason": "Magistral yol haqqı", "amount": 100, "currency": "AZN", "billable_to_customer": False},
            )
            assert r1.status_code == 200
            assert r1.json()["expenses_count"] == 1
            assert r1.json()["total_expenses_base"] == 100.0

            # Add 2nd expense in USD (converted via FX and summed!)
            r2 = await client.post(
                f"/api/v1/logistics/shipments/{sid}/expenses",
                json={"category": "Yükləmə-boşaltma / Forklift", "reason": "Forklift icarəsi", "amount": 50, "currency": "USD", "billable_to_customer": True},
            )
            assert r2.status_code == 200
            assert r2.json()["expenses_count"] == 2
            assert r2.json()["total_expenses_base"] > 170.0
            assert r2.json()["billable_expenses_base"] > 70.0

            # Edit 1st expense amount and verify total updates
            exp1_id = r2.json()["expenses"][0]["id"]
            ed = await client.patch(f"/api/v1/logistics/expenses/{exp1_id}", json={"amount": 200, "reason": "Yenilənmiş yol haqqı"})
            assert ed.status_code == 200

            refetched = (await client.get(f"/api/v1/logistics/shipments/{sid}")).json()
            assert refetched["total_expenses_base"] > 270.0


@pytest.mark.asyncio
async def test_vehicles_brand_model_volume_and_hr_optional_driver():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Ensure HR is disabled -> direct driver first/last/phone saved on Vehicle
            await client.patch("/api/v1/logistics/settings", json={"hr_service_enabled": False})
            v = await client.post(
                "/api/v1/logistics/vehicles",
                json={
                    "plate_number": "90-UY-777",
                    "vehicle_type": "TIR",
                    "brand": "Volvo",
                    "model": "FH 500",
                    "max_volume_cbm": 92.0,
                    "max_weight_kg": 24000.0,
                    "driver_first_name": "Samir",
                    "driver_last_name": "Əliyev",
                    "driver_phone": "+994509998877",
                },
            )
            assert v.status_code == 200
            vj = v.json()
            assert vj["brand"] == "Volvo"
            assert vj["model"] == "FH 500"
            assert vj["max_volume_cbm"] == 92.0
            assert vj["driver_full_name"] == "Samir Əliyev"
            assert vj["driver_phone"] == "+994509998877"


@pytest.mark.asyncio
async def test_custom_columns_and_excel_export_import():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            c = await client.post("/api/v1/platform/columns/logistics_shipments", json={"label": "Müştəri Kodu Xüsusi", "data_type": "text"})
            assert c.status_code == 200
            col_id = c.json()["id"]

            exp = await client.get("/api/v1/logistics/shipments/export")
            assert exp.status_code == 200
            assert len(exp.content) > 1000

            imp = await client.post(
                "/api/v1/logistics/shipments/import",
                files={"file": ("shipments.xlsx", exp.content, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
            )
            assert imp.status_code == 200
            assert imp.json()["imported"] >= 1

            await client.delete(f"/api/v1/platform/columns/logistics_shipments/{col_id}")


@pytest.mark.asyncio
async def test_valyuta_management_and_finance_service_guard():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Finance OFF -> can add & delete currency & set base currency
            await client.patch("/api/v1/logistics/settings", json={"finance_service_enabled": False})
            add = await client.post("/api/v1/logistics/currencies", json={"code": "GBP"})
            assert add.status_code == 200
            cid = add.json()["id"]

            set_b = await client.patch("/api/v1/logistics/currencies/base", json={"base_currency": "USD"})
            assert set_b.status_code == 200
            assert set_b.json()["base_currency"] == "USD"

            # Restore AZN and delete GBP
            await client.patch("/api/v1/logistics/currencies/base", json={"base_currency": "AZN"})
            dl = await client.delete(f"/api/v1/logistics/currencies/{cid}")
            assert dl.status_code == 200

            # Finance ON -> Logistics currency management is blocked (403)
            await client.patch("/api/v1/logistics/settings", json={"finance_service_enabled": True})
            blocked = await client.post("/api/v1/logistics/currencies", json={"code": "AED"})
            assert blocked.status_code == 403
            await client.patch("/api/v1/logistics/settings", json={"finance_service_enabled": False})


@pytest.mark.asyncio
async def test_drivers_section_and_hr_service_guard():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            await client.patch("/api/v1/logistics/settings", json={"hr_service_enabled": False})
            d = await client.post(
                "/api/v1/logistics/drivers",
                json={"first_name": "Murad", "last_name": "Kərimov", "phone": "+994507771122"},
            )
            assert d.status_code == 200
            did = d.json()["id"]

            # HR ON -> Logistics drivers write is blocked (403)
            await client.patch("/api/v1/logistics/settings", json={"hr_service_enabled": True})
            blocked = await client.post(
                "/api/v1/logistics/drivers",
                json={"first_name": "Test", "last_name": "Test", "phone": "+994501112233"},
            )
            assert blocked.status_code == 403
            await client.patch("/api/v1/logistics/settings", json={"hr_service_enabled": False})
            await client.delete(f"/api/v1/logistics/drivers/{did}")


@pytest.mark.asyncio
async def test_immutable_audit_logs_cannot_be_deleted():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Perform an action -> must be auto-recorded in logs
            await client.patch("/api/v1/logistics/settings", json={"default_daily_delay_fee": 175})
            logs_res = await client.get("/api/v1/logistics/logs")
            assert logs_res.status_code == 200
            logs = logs_res.json()["logs"]
            assert len(logs) >= 1
            assert logs_res.json()["deletion_allowed"] is False

            # Attempt to delete log -> MUST return 403 AUDIT_LOG_IMMUTABLE
            del_res = await client.delete(f"/api/v1/logistics/logs/{logs[0]['id']}")
            assert del_res.status_code == 403
            assert del_res.json()["detail"]["code"] == "AUDIT_LOG_IMMUTABLE"


@pytest.mark.asyncio
async def test_statistics_and_multi_format_exports():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            st = await client.get("/api/v1/logistics/statistics")
            assert st.status_code == 200
            body = st.json()
            assert body["summary"]["total_shipments"] >= 1
            assert len(body["by_customer"]) >= 1

            for fmt in ("xlsx", "csv", "json"):
                exp = await client.get(f"/api/v1/logistics/statistics/export?format={fmt}")
                assert exp.status_code == 200
                assert len(exp.content) > 50
