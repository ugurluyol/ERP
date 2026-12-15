from __future__ import annotations

from decimal import Decimal
import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.mark.asyncio
async def test_crm_dashboard_accounts_deals_quotes_and_social_conversion():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            h = await client.get("/health")
            assert h.status_code == 200
            assert h.json()["service"] == "05-crm"

            dash = (await client.get("/api/v1/crm/dashboard")).json()
            assert dash["kpis"]["total_accounts"] >= 5
            assert Decimal(dash["kpis"]["open_pipeline_azn"]) > Decimal("0")
            assert Decimal(dash["kpis"]["social_roi_pct"]) > Decimal("0")

            # Export accounts Excel
            exp = await client.get("/api/v1/crm/accounts/export")
            assert exp.status_code == 200
            assert len(exp.content) > 1000

            # Create Quote with multi-line buy/sell margin calculation
            q_res = await client.post(
                "/api/v1/crm/quotes",
                json={
                    "customer_name": "Test İdxal MMC",
                    "route_label": "İstanbul → Bakı (TIR)",
                    "currency": "EUR",
                    "incoterms": "DAP",
                    "transit_days": 4,
                    "lines": [
                        {"description": "FTL TIR daşıma", "buy_price": "3200", "sell_price": "4000"},
                        {"description": "Gömrük brokerliyi", "buy_price": "200", "sell_price": "300"},
                    ],
                },
            )
            assert q_res.status_code == 200
            q = q_res.json()
            assert q["total_buy_orig"] == "3400.0000"
            assert q["total_sell_orig"] == "4300.0000"
            assert Decimal(q["margin_pct"]) > Decimal("20")

            # Social Media Inbox: reply + one-click Convert to Deal!
            inbox = (await client.get("/api/v1/crm/social/inbox")).json()
            assert inbox["total"] >= 4
            th = next(t for t in inbox["threads"] if not t["converted_deal_id"])

            rep = await client.post(f"/api/v1/crm/social/inbox/{th['id']}/reply", json={"text": "Qiymət təklifimizi göndərdik!"})
            assert rep.status_code == 200
            assert len(rep.json()["messages"]) >= 2

            conv = await client.post(f"/api/v1/crm/social/inbox/{th['id']}/convert-to-deal")
            assert conv.status_code == 200
            assert conv.json()["converted"] is True
            deal_id = conv.json()["deal_id"]

            # Move deal stage & convert Won Deal to Logistics Shipment
            mv = await client.patch(f"/api/v1/crm/deals/{deal_id}/stage", json={"stage": "won"})
            assert mv.status_code == 200
            assert mv.json()["probability_pct"] == 100

            ship = await client.post(f"/api/v1/crm/deals/{deal_id}/convert-to-shipment")
            assert ship.status_code == 200
            assert ship.json()["shipment_code"] != ""

            # Social Campaigns CPL & ROI
            camps = (await client.get("/api/v1/crm/social/campaigns")).json()
            assert camps["total"] >= 3
            assert Decimal(camps["campaigns"][0]["roi_pct"]) > Decimal("0")

            # Audit log DELETE strictly forbidden (403)
            del_a = await client.delete("/api/v1/crm/audit-logs/any-id")
            assert del_a.status_code == 403
