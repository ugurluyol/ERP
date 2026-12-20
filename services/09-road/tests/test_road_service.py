from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

TEST_DB = SERVICE_ROOT / "test_road.db"
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{TEST_DB.as_posix()}"

from app.database import AsyncSessionLocal, engine, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.seed import ensure_reference_defaults  # noqa: E402


@pytest.fixture(autouse=True)
async def setup_db():
    if TEST_DB.exists():
        TEST_DB.unlink()
    await init_db()
    async with AsyncSessionLocal() as db:
        await ensure_reference_defaults(db)
    yield
    await engine.dispose()
    if TEST_DB.exists():
        try:
            TEST_DB.unlink()
        except OSError:
            pass


@pytest.mark.asyncio
async def test_road_end_to_end_situational_workflow():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Health & reference defaults
        h = await client.get("/health")
        assert h.status_code == 200
        assert h.json()["service"] == "09-road"

        refs = await client.get("/api/v1/road/references")
        assert refs.status_code == 200
        assert len(refs.json()["routes"]) >= 6
        assert len(refs.json()["cargo_presets"]) >= 6

        # 2. Fleet setup: 1 valid truck + 1 expired insurance truck + trailer + driver with RU/EU visa
        r_tr = await client.post(
            "/api/v1/road/fleet/trailers",
            json={
                "plate_number": "99YE643",
                "trailer_type": "Tent",
                "capacity_tons": 22,
                "tech_inspection_expiry": "2028-06-01",
            },
        )
        assert r_tr.status_code == 200

        r_drv = await client.post(
            "/api/v1/road/fleet/drivers",
            json={
                "full_name": "Rauf Məmmədov",
                "phone": "+994501112233",
                "preferred_channel": "wa",
                "license_expiry": "2028-06-01",
                "passport_expiry": "2028-06-01",
                "tachograph_card_expiry": "2028-06-01",
                "visas": [{"country": "EU", "expiry": "2028-06-01"}],
            },
        )
        assert r_drv.status_code == 200

        r_v1 = await client.post(
            "/api/v1/road/fleet/vehicles",
            json={
                "plate_number": "77JX643",
                "ownership_kind": "oz",
                "brand": "Mercedes-Benz",
                "model": "Actros 1845",
                "attached_trailer_plate": "99YE643",
                "default_driver_name": "Rauf Məmmədov",
                "insurance_expiry": "2028-06-01",
                "tech_inspection_expiry": "2028-06-01",
                "green_card_expiry": "2028-06-01",
                "tachograph_calib_expiry": "2028-06-01",
                "cmr_insurance_expiry": "2028-06-01",
                "platon_active": True,
                "current_odometer_km": 120000,
            },
        )
        assert r_v1.status_code == 200

        r_v2 = await client.post(
            "/api/v1/road/fleet/vehicles",
            json={
                "plate_number": "77EX999",
                "ownership_kind": "oz",
                "brand": "Volvo",
                "model": "FH",
                "insurance_expiry": "2020-01-01",
                "tech_inspection_expiry": "2028-06-01",
            },
        )
        assert r_v2.status_code == 200

        # 3. TIR Carnet lifecycle
        r_tir = await client.post(
            "/api/v1/road/tir-carnets",
            json={"carnet_no": "XC-88442211", "pages_count": 14, "valid_until": "2027-06-01"},
        )
        assert r_tir.status_code == 200
        tir_id = r_tir.json()["carnet"]["id"]
        assert r_tir.json()["carnet"]["status"] == "anbar"

        r_give = await client.post(
            f"/api/v1/road/tir-carnets/{tir_id}/action",
            json={"action": "give", "driver_name": "Rauf Məmmədov", "truck_plate": "77JX643"},
        )
        assert r_give.status_code == 200
        assert r_give.json()["carnet"]["status"] == "sur"

        # 4. Eligibility check: 77JX643 eligible with TIR, 77EX999 blocked due to expired insurance
        elig = await client.get(
            "/api/v1/road/fleet/eligibility",
            params={"scope": "int", "est_days": 5, "requires_platon": "true"},
        )
        assert elig.status_code == 200
        e_data = elig.json()
        assert any(v["plate_number"] == "77JX643" and v["has_tir_carnet"] for v in e_data["eligible"])
        assert any(v["plate_number"] == "77EX999" and len(v["blockers"]) > 0 for v in e_data["blocked"])

        # 5. Create multi-truck order (2 units) with groupage stop
        r_trip = await client.post(
            "/api/v1/road/trips",
            json={
                "scope": "int",
                "client_name": "AFEZCO MMC",
                "origin": "Bakı (AZ)",
                "destination": "Moskva (RU)",
                "cargo_name": "Metal / Polad rulon",
                "cargo_kg": 40000,
                "stops": [{"type": "ld", "place": "Sumqayıt anbarı", "who": "AFEZCO", "kg": 8000}],
                "units": [
                    {
                        "truck_plate": "77JX643",
                        "trailer_plate": "99YE643",
                        "driver_name": "Rauf Məmmədov",
                        "ownership_kind": "oz",
                        "tir_carnet_no": "XC-88442211",
                    },
                    {
                        "truck_plate": "90AB123",
                        "driver_name": "Kənan Rzayev",
                        "ownership_kind": "kenar",
                        "carrier_name": "Heritus Group",
                    },
                ],
            },
        )
        assert r_trip.status_code == 200
        created = r_trip.json()
        assert created["created_count"] == 2
        assert created["order_group_code"].startswith("R-")
        trip1 = created["trips"][0]
        assert trip1["trip_code"].endswith("-1")
        assert trip1["current_stage"] == 2  # Stages 0 & 1 auto-completed

        # 6. Odometer + stage advance + Undo (Ctrl+Z)
        r_odo = await client.post(
            f"/api/v1/road/trips/{trip1['id']}/odometer",
            json={"side": "loading", "km": 120150, "photo_name": "odo_load.jpg"},
        )
        assert r_odo.status_code == 200
        assert r_odo.json()["trip"]["odometer_metrics"]["deadhead_km"] == 150.0

        r_st = await client.post(
            f"/api/v1/road/trips/{trip1['id']}/stage",
            json={"stage_index": 4, "done": True},
        )
        assert r_st.status_code == 200
        assert r_st.json()["trip"]["current_stage"] == 5

        # Undo should roll stage back to 2
        r_undo = await client.post("/api/v1/road/undo")
        assert r_undo.status_code == 200
        t_after = await client.get(f"/api/v1/road/trips/{trip1['id']}")
        assert t_after.json()["trip"]["current_stage"] == 2

        # 7. Dashboard & Messages Queue
        dash = await client.get("/api/v1/road/dashboard")
        assert dash.status_code == 200
        assert dash.json()["kpis"]["active_trips"] == 2

        msgs = await client.get("/api/v1/road/messages")
        assert msgs.status_code == 200
        assert isinstance(msgs.json()["queue"], list)
