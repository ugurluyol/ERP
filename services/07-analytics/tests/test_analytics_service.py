from __future__ import annotations

import io
import os
import sys
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from openpyxl import load_workbook

SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(SERVICE_DIR))

os.environ["ANALYTICS_DATABASE_URL"] = f"sqlite+aiosqlite:///{(SERVICE_DIR / 'test_analytics.db').as_posix()}"

from app.database import AsyncSessionLocal, init_db
from app.main import app
from app.seed import seed_analytics_data


@pytest.mark.asyncio
async def test_analytics_full_workflow():
    db_file = SERVICE_DIR / "test_analytics.db"
    if db_file.exists():
        db_file.unlink()

    await init_db()
    async with AsyncSessionLocal() as db:
        await seed_analytics_data(db)

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Health & Catalog
        r = await client.get("/health")
        assert r.status_code == 200
        assert r.json()["service"] == "07-analytics"

        cat = (await client.get("/api/v1/analytics/catalog")).json()
        assert len(cat["widgets"]) >= 15
        assert len(cat["export_datasets"]) >= 12

        # 2. Pre-filled System Dashboard Layouts + Customization
        layouts_res = (await client.get("/api/v1/analytics/layouts")).json()
        assert layouts_res["total"] == 4
        active_layout = next(l for l in layouts_res["layouts"] if l["is_active"])
        assert "Rəhbərlik" in active_layout["name"]

        # Create a custom user main screen layout
        custom_create = await client.post(
            "/api/v1/analytics/layouts",
            json={
                "name": "Mənim Xüsusi Ekranım",
                "description": "Yalnız KPI, Maliyyə qrafiki və Gömrük cədvəli",
                "activate": True,
                "widgets_config": [
                    {"widget_key": "kpi_executive", "visible": True, "width": "full", "order_index": 1},
                    {"widget_key": "chart_finance_monthly", "visible": True, "width": "half", "order_index": 2},
                    {"widget_key": "table_legal_customs", "visible": True, "width": "full", "order_index": 3},
                ],
            },
        )
        assert custom_create.status_code == 200
        custom_id = custom_create.json()["id"]
        assert custom_create.json()["is_active"] is True
        assert custom_create.json()["visible_count"] == 3

        # Update layout
        upd = await client.put(
            f"/api/v1/analytics/layouts/{custom_id}",
            json={
                "widgets_config": [
                    {"widget_key": "kpi_executive", "visible": True, "width": "full", "order_index": 1},
                    {"widget_key": "table_finance_trips", "visible": True, "width": "full", "order_index": 2},
                ]
            },
        )
        assert upd.status_code == 200
        assert upd.json()["visible_count"] == 2

        # System template cannot be deleted -> 400
        del_sys = await client.delete(f"/api/v1/analytics/layouts/{active_layout['id']}")
        assert del_sys.status_code == 400

        # Custom layout can be deleted cleanly (auto-reactivates fallback)
        del_custom = await client.delete(f"/api/v1/analytics/layouts/{custom_id}")
        assert del_custom.status_code == 200

        # 3. Selective Excel Export (verify ONLY selected sheets & columns!)
        xlsx_resp = await client.post(
            "/api/v1/analytics/export",
            json={
                "report_title": "Xüsusi Seçilmiş Excel Hesabatı",
                "export_format": "xlsx",
                "selections": [
                    {"dataset_key": "executive_kpis", "columns": ["category", "metric", "value"]},
                    {"dataset_key": "finance_trips", "columns": ["shipment_code", "revenue_azn", "margin_pct"]},
                ],
            },
        )
        assert xlsx_resp.status_code == 200
        assert xlsx_resp.content[:2] == b"PK"
        wb = load_workbook(io.BytesIO(xlsx_resp.content))
        assert len(wb.sheetnames) == 3  # Mundericat + 2 selected sheets
        trips_ws = wb["Reys P&L"]
        headers = [trips_ws.cell(row=4, column=i).value for i in range(1, 4)]
        assert headers == ["Reys Kodu", "Gəlir (AZN)", "Marja (%)"]
        assert trips_ws.cell(row=4, column=4).value is None

        # 4. Selective PDF Export (verify valid binary PDF with Azerbaijani title)
        pdf_resp = await client.post(
            "/api/v1/analytics/export",
            json={
                "report_title": "Azərbaycan Lojistika Analitik Hesabatı (ƏDV & Gömrük)",
                "export_format": "pdf",
                "selections": [
                    {"dataset_key": "executive_kpis", "columns": ["category", "metric", "value"]},
                    {"dataset_key": "legal_customs", "columns": ["declaration_number", "regime", "status"]},
                ],
            },
        )
        assert pdf_resp.status_code == 200
        assert pdf_resp.content[:5] == b"%PDF-"
        assert len(pdf_resp.content) > 2000

        # 5. Export History & Presets
        hist = (await client.get("/api/v1/analytics/export-history")).json()
        assert hist["total"] == 2
        presets = (await client.get("/api/v1/analytics/export-presets")).json()
        assert presets["total"] == 3

        new_preset = await client.post(
            "/api/v1/analytics/export-presets",
            json={
                "name": "Həftəlik Gömrük Paketi",
                "report_title": "Həftəlik DGK Hesabatı",
                "default_format": "pdf",
                "selections": [{"dataset_key": "legal_customs", "columns": ["declaration_number", "regime"]}],
            },
        )
        assert new_preset.status_code == 200

        # 6. Immutable Audit Logs (DELETE forbidden -> 403)
        logs = (await client.get("/api/v1/analytics/audit-logs")).json()
        assert logs["total"] >= 3
        del_log = await client.delete("/api/v1/analytics/audit-logs/any-id")
        assert del_log.status_code == 403

    if db_file.exists():
        try:
            db_file.unlink()
        except OSError:
            pass
