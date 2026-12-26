from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

os.environ["APP_ENV"] = "dev"

SERVICE_ROOT = Path(__file__).resolve().parents[1]
SHARED_DIR = SERVICE_ROOT.parents[1] / "shared"
for p in (str(SERVICE_ROOT), str(SHARED_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from app import main as track_main  # noqa: E402
from app.config import config  # noqa: E402
from app.database import init_db  # noqa: E402


@pytest.mark.asyncio
async def test_tracking_public_portal_privacy_events_and_tenant_isolation():
    await init_db()
    transport = ASGITransport(app=track_main.app)
    hdr_a = {"X-Internal-Sync-Secret": config.internal_sync_secret, "X-Tenant-Id": "tenant-trk-a"}
    hdr_b = {"X-Internal-Sync-Secret": config.internal_sync_secret, "X-Tenant-Id": "tenant-trk-b"}

    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Save company support contact card for Tenant A
        r_prof = await client.put(
            "/api/v1/tracking/profile",
            headers=hdr_a,
            json={
                "company_name": "AzLogistika MMC",
                "support_phone": "+994 50 555 11 22",
                "whatsapp_number": "+994505551122",
                "support_email": "support@azlogistika.az",
            },
        )
        assert r_prof.status_code == 200

        # 2. Create a tracked cargo (driver hidden by default!)
        r_cr = await client.post(
            "/api/v1/tracking/cargos",
            headers=hdr_a,
            json={
                "customer_name": "Kənan Əliyev (Müştəri)",
                "cargo_name": "Tekstil məhsulları (14 palet)",
                "weight_kg": 8400,
                "packages_count": 14,
                "origin_city": "İstanbul, Türkiyə",
                "destination_city": "Bakı, Azərbaycan",
                "current_location": "İstanbul Anbarı",
                "stage_index": 1,
                "eta_date": "2026-12-30",
                "eta_window": "14:00 – 18:00",
                "vehicle_plate": "99-AA-777",
                "show_vehicle_to_customer": True,
                "driver_name": "Gizli Sürücü",
                "driver_phone": "+994559990000",
                "show_driver_to_customer": False,
            },
        )
        assert r_cr.status_code == 201, r_cr.text
        cargo = r_cr.json()
        cargo_id = cargo["id"]
        code = cargo["tracking_code"]
        assert code.startswith("UY-")
        assert code in cargo["share_url"]

        # 3. Add a live border-crossing event
        r_ev = await client.post(
            f"/api/v1/tracking/cargos/{cargo_id}/events",
            headers=hdr_a,
            json={
                "stage_index": 2,
                "title": "Gürcüstan sərhədindən keçdi",
                "location": "Tiflis yaxınlığı, Gürcüstan",
                "note": "Hər şey plan üzrə gedir.",
            },
        )
        assert r_ev.status_code == 201
        assert r_ev.json()["stage_index"] == 2
        assert len(r_ev.json()["events"]) == 2

        # 4. PUBLIC lookup (NO auth header!) — case-insensitive, sanitized, increments view_count
        r_pub = await client.get(f"/api/v1/tracking/public/{code.lower()}")
        assert r_pub.status_code == 200, r_pub.text
        pub = r_pub.json()
        assert pub["tracking_code"] == code
        assert pub["stage_index"] == 2
        assert pub["progress_percent"] == 60
        assert pub["current_location"] == "Tiflis yaxınlığı, Gürcüstan"
        assert pub["vehicle_plate"] == "99-AA-777"
        assert pub["driver_name"] == ""  # Privacy protected!
        assert pub["driver_phone"] == ""
        assert pub["company"]["company_name"] == "AzLogistika MMC"
        assert pub["company"]["whatsapp_number"] == "+994505551122"
        assert len(pub["events"]) == 2

        # 5. Tenant B CANNOT read or delete Tenant A's cargo
        assert (await client.get(f"/api/v1/tracking/cargos/{cargo_id}", headers=hdr_b)).status_code == 404
        assert (await client.delete(f"/api/v1/tracking/cargos/{cargo_id}", headers=hdr_b)).status_code == 404

        # 6. Unknown code returns clean 404
        assert (await client.get("/api/v1/tracking/public/UY-0000XX")).status_code == 404

        # 7. Tenant A deletes cargo cleanly
        assert (await client.delete(f"/api/v1/tracking/cargos/{cargo_id}", headers=hdr_a)).status_code == 200
