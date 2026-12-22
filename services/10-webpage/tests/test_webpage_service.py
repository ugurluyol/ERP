from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

TEST_DB = SERVICE_ROOT / "test_webpage.db"
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{TEST_DB.as_posix()}"

from app.database import engine, init_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
async def setup_db():
    if TEST_DB.exists():
        TEST_DB.unlink()
    await init_db()
    yield
    await engine.dispose()
    if TEST_DB.exists():
        try:
            TEST_DB.unlink()
        except OSError:
            pass


@pytest.mark.asyncio
async def test_webpage_builder_publish_export_and_leads():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        # 1. Catalog
        cat = await client.get("/api/v1/webpage/catalog")
        assert cat.status_code == 200
        assert len(cat.json()["templates"]) == 4
        assert len(cat.json()["block_blueprints"]) == 11

        # 2. Create site from template
        cr = await client.post(
            "/api/v1/webpage/sites",
            json={"title": "AB Logistics MMC", "template_key": "logistics_pro", "tagline": "Beynəlxalq TIR"},
        )
        assert cr.status_code == 200
        site = cr.json()["site"]
        assert site["slug"] == "ab-logistics-mmc"
        assert site["status"] == "draft"
        site_id = site["id"]

        # Draft is not publicly visible yet
        pub0 = await client.get(f"/api/v1/webpage/public/{site['slug']}")
        assert pub0.status_code == 404

        # 3. Edit theme & save revision
        upd = await client.patch(
            f"/api/v1/webpage/sites/{site_id}",
            json={
                "theme": {**site["theme"], "accent_color": "#2563EB"},
                "save_revision": True,
                "revision_label": "Göy tema v1",
            },
        )
        assert upd.status_code == 200
        assert upd.json()["site"]["theme"]["accent_color"] == "#2563EB"

        # 4. Publish live
        pub = await client.post(f"/api/v1/webpage/sites/{site_id}/publish?publish=true")
        assert pub.status_code == 200
        assert pub.json()["site"]["status"] == "published"

        # 5. Public visitor opens page & submits lead
        view = await client.get(f"/api/v1/webpage/public/{site['slug']}")
        assert view.status_code == 200
        assert view.json()["site"]["views_count"] == 1

        lead = await client.post(
            f"/api/v1/webpage/public/{site['slug']}/leads",
            json={"full_name": "Murad Həsənov", "phone": "+994501112233", "message": "Bakı - İstanbul 20 ton"},
        )
        assert lead.status_code == 200
        lead_id = lead.json()["lead_id"]

        # 6. ERP sees lead & updates status
        leads = await client.get("/api/v1/webpage/leads")
        assert leads.status_code == 200 and leads.json()["total"] == 1
        st = await client.patch(f"/api/v1/webpage/leads/{lead_id}", json={"status": "contacted"})
        assert st.status_code == 200

        # 7. Standalone HTML export
        exp = await client.get(f"/api/v1/webpage/sites/{site_id}/export-html")
        assert exp.status_code == 200
        assert "<!DOCTYPE html>" in exp.text
        assert "AB Logistics MMC" in exp.text
