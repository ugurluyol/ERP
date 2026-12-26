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

from app.database import init_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.mark.asyncio
async def test_unified_logistics_persists_normalized_sql_tables():
    await init_db()
    transport = ASGITransport(app=app)
    hdr = {"X-Tenant-Id": "tenant-unified-log"}

    sample_state = {
        "trips": [
            {
                "id": "R-2026-01",
                "co": "E",
                "client": "AzLogistika MMC",
                "from": "Bakı (AZ)",
                "to": "İstanbul (TR)",
                "load": "2026-12-26",
                "mode": "avto",
                "price": 3400,
                "cur": "USD",
                "cargo": {"name": "Palet yük", "kg": 18500, "m3": 76},
                "veh": [{"truck": "99-AA-777", "trailer": "99-ZA-111", "driver": "Rəşad Əliyev", "kind": "oz"}],
                "tl": [{"done": True}, {"done": True}, {"done": True}, {"done": True}, {"done": False}],
                "exp": [{"date": "2026-12-26", "cat": "Yanacaq", "note": "Gəncə YDM", "amt": 420, "cur": "USD"}],
                "pay": [{"dir": "in", "amt": 1500}],
                "tirNo": "XA-998877",
            }
        ],
        "trucks": [{"plate": "99-AA-777", "kind": "oz", "brand": "Volvo", "model": "FH16", "drv": "Rəşad Əliyev", "trailer": "99-ZA-111"}],
        "trailers": [{"plate": "99-ZA-111", "type": "Tent", "cap": 22, "vol": 86, "truck": "99-AA-777"}],
        "staff": [{"id": "m1", "name": "Rəşad Əliyev", "pos": "Sürücü", "phone": "+994501112233", "licCat": "CE"}],
        "tir": [{"no": "XA-998877", "pages": 14, "valid": "2027-06-01", "status": "reys", "driver": "Rəşad Əliyev", "truck": "99-AA-777", "trip": "R-2026-01"}],
        "perm": [{"c": "TR", "type": "İkitərəfli", "no": "TR-004411", "valid": "2027-05-01", "status": "reys", "trip": "R-2026-01", "truck": "99-AA-777"}],
        "clients": [{"name": "AzLogistika MMC", "type": "sirket", "days": 15, "cur": "USD"}],
        "carriers": ["BakuTrans MMC"],
        "routes": [{"from": "Bakı (AZ)", "to": "İstanbul (TR)", "km": 2150, "days": 4, "cross": 2, "ferry": 0, "tolls": 140, "pay": 450}],
    }

    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        r_put = await client.put("/api/v1/road/state", headers=hdr, json={"state": sample_state, "updated_by": "test@uyol.app"})
        assert r_put.status_code == 200, r_put.text
        synced = r_put.json()["synced_tables"]
        assert synced["trips"] == 1
        assert synced["vehicles"] == 1
        assert synced["trailers"] == 1
        assert synced["drivers"] == 1
        assert synced["tir_carnets"] == 1
        assert synced["permits"] == 1
        assert synced["routes"] == 1
        assert synced["trip_expenses"] == 1

        # Verify SQL-backed read-only tables return exact rows
        r_trips = await client.get("/api/v1/road/tables/trips", headers=hdr)
        assert r_trips.status_code == 200
        assert r_trips.json()["total"] == 1
        assert r_trips.json()["rows"][0]["id"] == "R-2026-01"
        assert r_trips.json()["rows"][0]["net_profit"] == 2980.0

        r_fleet = await client.get("/api/v1/road/tables/fleet", headers=hdr)
        assert r_fleet.status_code == 200
        assert r_fleet.json()["total"] == 3  # 1 truck + 1 trailer + 1 driver

        r_tir = await client.get("/api/v1/road/tables/tir", headers=hdr)
        assert r_tir.status_code == 200
        assert r_tir.json()["rows"][0]["number"] == "XA-998877"

        r_perm = await client.get("/api/v1/road/tables/permits", headers=hdr)
        assert r_perm.status_code == 200
        assert r_perm.json()["rows"][0]["permit_no"] == "TR-004411"

        r_rt = await client.get("/api/v1/road/tables/routes", headers=hdr)
        assert r_rt.status_code == 200
        assert any("Bakı" in row["route"] for row in r_rt.json()["rows"])

        r_exp = await client.get("/api/v1/road/tables/expenses", headers=hdr)
        assert r_exp.status_code == 200
        assert any(row["shipment_code"] == "R-2026-01" and row["amount"] == 420.0 for row in r_exp.json()["rows"])

        r_sum = await client.get("/api/v1/road/db-summary", headers=hdr)
        assert r_sum.status_code == 200
        assert r_sum.json()["tables"]["logistics_road_trips"] == 1
        assert r_sum.json()["tables"]["logistics_shipments"] >= 1
