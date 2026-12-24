from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

os.environ["APP_ENV"] = "dev"
os.environ["CENTRAL_ACCOUNT_ENABLED"] = "false"
os.environ["INTERNAL_SYNC_SECRET"] = "test-landing-sync-secret"

SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.config import config  # noqa: E402
from app.database import init_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.mark.asyncio
async def test_public_landing_events_leads_and_admin_endpoints():
    config.internal_sync_secret = "test-landing-sync-secret"
    await init_db()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Public telemetry events require NO auth
        r_ev1 = await client.post(
            "/api/v1/public/landing/events",
            json={
                "event_type": "page_view",
                "visitor_id": "vis-test-001",
                "session_id": "sess-001",
                "lang": "AZ",
                "referrer": "https://www.google.com/search?q=uyol",
                "utm_source": "google",
                "utm_medium": "cpc",
            },
            headers={"User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile"},
        )
        assert r_ev1.status_code == 201, r_ev1.text
        assert r_ev1.json()["recorded"] is True

        r_ev2 = await client.post(
            "/api/v1/public/landing/events",
            json={
                "event_type": "login_click",
                "visitor_id": "vis-test-001",
                "lang": "AZ",
                "section": "header",
                "label": "Daxil ol",
            },
        )
        assert r_ev2.status_code == 201

        r_ev3 = await client.post(
            "/api/v1/public/landing/events",
            json={
                "event_type": "cta_click",
                "visitor_id": "vis-test-001",
                "lang": "AZ",
                "section": "hero",
                "label": "Müraciət edin",
            },
        )
        assert r_ev3.status_code == 201

        # 2. Validation rejects bad lead payloads
        r_bad = await client.post(
            "/api/v1/public/landing/leads",
            json={"company": "Test MMC", "email": "not-an-email", "phone": "+994501234567", "trips": 10},
        )
        assert r_bad.status_code == 422

        # 3. Public lead submission succeeds without auth
        r_lead = await client.post(
            "/api/v1/public/landing/leads",
            json={
                "company": "AzLogistika Trans MMC",
                "email": "info@azlogistika.az",
                "phone": "+994 50 555 44 33",
                "trips": 45,
                "lang": "AZ",
                "utm_source": "google",
                "visitor_id": "vis-test-001",
            },
        )
        assert r_lead.status_code == 201, r_lead.text
        lead_id = r_lead.json()["id"]
        assert r_lead.json()["received"] is True
        assert r_lead.json()["status"] == "new"

        # 4. Admin endpoints reject unauthenticated requests
        r_unauth = await client.get("/api/v1/admin/landing/stats")
        assert r_unauth.status_code == 401
        r_unauth_leads = await client.get("/api/v1/admin/landing/leads")
        assert r_unauth_leads.status_code == 401

        admin_headers = {"X-Internal-Sync-Secret": "test-landing-sync-secret"}

        # 5. Admin stats endpoint aggregates views, clicks, leads & conversion rate
        r_stats = await client.get("/api/v1/admin/landing/stats?days=14", headers=admin_headers)
        assert r_stats.status_code == 200, r_stats.text
        stats = r_stats.json()
        assert stats["period_days"] == 14
        assert stats["summary"]["total_views"] >= 1
        assert stats["summary"]["login_clicks"] >= 1
        assert stats["summary"]["cta_clicks"] >= 1
        assert stats["summary"]["total_leads"] >= 1
        assert stats["summary"]["new_leads"] >= 1
        assert len(stats["daily_series"]) == 14
        assert any(l["id"] == lead_id for l in stats["recent_leads"])

        # 6. Admin leads list + search + PATCH status + CSV export + DELETE
        r_list = await client.get("/api/v1/admin/landing/leads?search=AzLogistika", headers=admin_headers)
        assert r_list.status_code == 200
        list_data = r_list.json()
        assert list_data["total"] >= 1
        assert any(l["id"] == lead_id for l in list_data["leads"])

        r_patch = await client.patch(
            f"/api/v1/admin/landing/leads/{lead_id}",
            headers=admin_headers,
            json={"status": "contacted", "admin_notes": "Zəng edildi, təklif göndərildi", "assigned_to": "Elşən"},
        )
        assert r_patch.status_code == 200
        patched = r_patch.json()
        assert patched["status"] == "contacted"
        assert patched["assigned_to"] == "Elşən"

        r_csv = await client.get("/api/v1/admin/landing/leads/export", headers=admin_headers)
        assert r_csv.status_code == 200
        assert "AzLogistika Trans MMC" in r_csv.text

        r_del = await client.delete(f"/api/v1/admin/landing/leads/{lead_id}", headers=admin_headers)
        assert r_del.status_code == 200
        assert r_del.json()["deleted"] is True
