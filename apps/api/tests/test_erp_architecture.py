from __future__ import annotations

import ast
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.mark.asyncio
async def test_health_and_modules_loaded():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            resp = await client.get("/health")
            assert resp.status_code == 200
            data = resp.json()
            assert data["status"] == "ok"
            assert len(data["enabled_modules"]) == 9


def test_microservice_zero_cross_module_imports():
    """Enforces strict bounded-context isolation: no module may import another module."""
    modules_root = Path(__file__).resolve().parent.parent / "app" / "modules"
    violations: list[str] = []
    for mod_dir in modules_root.iterdir():
        if not mod_dir.is_dir() or mod_dir.name.startswith("__"):
            continue
        mod_name = mod_dir.name
        for py_file in mod_dir.rglob("*.py"):
            tree = ast.parse(py_file.read_text(encoding="utf-8"))
            for node in ast.walk(tree):
                if isinstance(node, ast.ImportFrom) and node.module and node.module.startswith("app.modules."):
                    target_mod = node.module.split(".")[2]
                    if target_mod != mod_name:
                        violations.append(f"{py_file.name} imports {node.module}")
    assert not violations, f"Cross-module import violations found: {violations}"


@pytest.mark.asyncio
async def test_separate_module_licensing_entitlement_guard():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Disable WMS for tenant -> API must block with 403 MODULE_NOT_LICENSED
            r_off = await client.patch("/api/v1/platform/modules/wms", json={"enabled": False})
            assert r_off.status_code == 200
            r_blocked = await client.get("/api/v1/wms/items")
            assert r_blocked.status_code == 403
            assert r_blocked.json()["detail"]["code"] == "MODULE_NOT_LICENSED"

            # Re-enable WMS -> API must allow again
            r_on = await client.patch("/api/v1/platform/modules/wms", json={"enabled": True})
            assert r_on.status_code == 200
            r_ok = await client.get("/api/v1/wms/items")
            assert r_ok.status_code == 200
            assert len(r_ok.json()) >= 1


@pytest.mark.asyncio
async def test_event_driven_quote_to_shipment_and_epod_to_invoice():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # 1. Create & accept a quote in Commercial
            q_resp = await client.post(
                "/api/v1/commercial/quotes",
                json={
                    "customer_name": "Event Test MMC",
                    "mode": "road",
                    "origin": "İstanbul, TR",
                    "destination": "Bakı, AZ",
                    "buy_cost": 2000,
                    "margin_percent": 20,
                    "currency": "USD",
                },
            )
            assert q_resp.status_code == 200
            quote_id = q_resp.json()["id"]
            quote_num = q_resp.json()["quote_number"]

            acc_resp = await client.post(f"/api/v1/commercial/quotes/{quote_id}/accept")
            assert acc_resp.status_code == 200

            # 2. Verify TMS autonomously created a shipment via EventBus
            shipments = (await client.get("/api/v1/tms/shipments")).json()
            created = next((s for s in shipments if s["quote_ref"] == quote_num), None)
            assert created is not None
            scode = created["shipment_code"]

            # 3. Submit ePOD via Mobile API -> TMS delivered + Finance auto-invoice
            epod_resp = await client.post(
                "/api/v1/mobile/epod",
                json={
                    "unit_code": "FLT-101",
                    "shipment_code": scode,
                    "recipient_name": "Əli Məmmədov",
                },
            )
            assert epod_resp.status_code == 200

            shipments_after = (await client.get("/api/v1/tms/shipments")).json()
            updated = next(s for s in shipments_after if s["shipment_code"] == scode)
            assert updated["status"] == "delivered"
            assert updated["pod_status"] == "signed"

            invoices = (await client.get("/api/v1/finance/invoices")).json()
            auto_inv = next((i for i in invoices if i["shipment_code"] == scode), None)
            assert auto_inv is not None
            assert auto_inv["invoice_type"] == "AR"


@pytest.mark.asyncio
async def test_custom_columns_and_excel_roundtrip():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Add user custom column
            col_resp = await client.post(
                "/api/v1/platform/columns/tms_shipments",
                json={"label": "Gömrük Kodu Xüsusi", "data_type": "text"},
            )
            assert col_resp.status_code == 200
            col_id = col_resp.json()["id"]

            # Export Excel (includes custom column)
            exp = await client.get("/api/v1/tms/shipments/export")
            assert exp.status_code == 200
            assert len(exp.content) > 1000

            # Import back via Excel Import
            imp = await client.post(
                "/api/v1/tms/shipments/import",
                files={"file": ("test.xlsx", exp.content, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
            )
            assert imp.status_code == 200
            assert imp.json()["imported"] >= 1

            # Clean up custom column
            del_resp = await client.delete(f"/api/v1/platform/columns/tms_shipments/{col_id}")
            assert del_resp.status_code == 200


@pytest.mark.asyncio
async def test_documents_custom_template_and_esignature_ready():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            tpl_resp = await client.post(
                "/api/v1/documents/templates",
                json={
                    "name": "Mənim Xüsusi Təhvil Aktım",
                    "category": "custom",
                    "body_html": "<h1>Akt {{doc.number}}</h1><p>Müştəri: {{customer.name}} · Daşıma: {{shipment.code}}</p>",
                },
            )
            assert tpl_resp.status_code == 200
            tpl_id = tpl_resp.json()["id"]

            gen = await client.post(
                "/api/v1/documents/generate",
                json={
                    "template_id": tpl_id,
                    "reference_code": "UY-SHP-1001",
                    "customer_name": "AzərSənaye Holdinq MMC",
                },
            )
            assert gen.status_code == 200
            doc_id = gen.json()["id"]
            assert "AzərSənaye Holdinq MMC" in gen.json()["rendered_html"]

            esign = await client.post(
                f"/api/v1/documents/records/{doc_id}/esignature",
                json={"provider": "asan_imza", "signer_name": "Orxan Əliyev", "signer_identifier": "1AB23CD"},
            )
            assert esign.status_code == 200
            assert esign.json()["document"]["esign_status"] == "integration_ready"


@pytest.mark.asyncio
async def test_world_map_live_gps_telemetry_sync():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            ping = await client.post(
                "/api/v1/mobile/telemetry/ping",
                json={"unit_code": "FLT-101", "lat": 40.9912, "lng": 47.1234, "speed_kmh": 89},
            )
            assert ping.status_code == 200

            markers = (await client.get("/api/v1/visibility/map-markers")).json()["markers"]
            m = next(x for x in markers if x["unit_code"] == "FLT-101")
            assert abs(m["lat"] - 40.9912) < 0.001
            assert abs(m["lng"] - 47.1234) < 0.001
