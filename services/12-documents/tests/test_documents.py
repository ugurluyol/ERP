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

from app.config import config  # noqa: E402
from app.database import init_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.mark.asyncio
async def test_documents_upload_table_link_and_tenant_isolation():
    await init_db()
    transport = ASGITransport(app=app)
    hdr_a = {"X-Internal-Sync-Secret": config.internal_sync_secret, "X-Tenant-Id": "tenant-doc-a"}
    hdr_b = {"X-Internal-Sync-Secret": config.internal_sync_secret, "X-Tenant-Id": "tenant-doc-b"}

    async with AsyncClient(transport=transport, base_url="http://testserver") as client:
        # 1. Health
        r_h = await client.get("/health")
        assert r_h.status_code == 200
        assert r_h.json()["service"] == "12-documents"

        # 2. Upload document for Tenant A
        r_up = await client.post(
            "/api/v1/documents/upload",
            headers=hdr_a,
            files={"file": ("cmr_test_01.pdf", b"%PDF-1.4 sample cmr content", "application/pdf")},
            data={
                "category": "cmr",
                "source": "telegram",
                "source_ref": "Sürücü Rəşad",
                "description": "Moskva-Bakı imzalı CMR",
            },
        )
        assert r_up.status_code == 201, r_up.text
        doc = r_up.json()
        doc_id = doc["id"]
        assert doc["category"] == "cmr"
        assert doc["download_url"] == f"/svc/documents/api/v1/documents/{doc_id}/download"

        # 3. Tenant A downloads it; Tenant B CANNOT see or download it (404)
        r_dl_a = await client.get(f"/api/v1/documents/{doc_id}/download", headers=hdr_a)
        assert r_dl_a.status_code == 200
        assert b"%PDF-1.4" in r_dl_a.content

        assert (await client.get(f"/api/v1/documents/{doc_id}/download", headers=hdr_b)).status_code == 404
        assert (await client.get(f"/api/v1/documents/{doc_id}", headers=hdr_b)).status_code == 404

        # 4. Link document to "trips" table row "R-101"
        r_lk = await client.post(
            f"/api/v1/documents/{doc_id}/links",
            headers=hdr_a,
            json={"table_id": "trips", "row_id": "R-101", "label": "İmzalı CMR (24-cü xana)"},
        )
        assert r_lk.status_code == 201, r_lk.text
        link_id = r_lk.json()["id"]

        # 5. Fetch links for "trips" table -> Tenant A sees link on R-101, Tenant B sees none
        r_tbl_a = await client.get("/api/v1/documents/table-links/trips", headers=hdr_a)
        assert r_tbl_a.status_code == 200
        assert any(x["document_id"] == doc_id for x in r_tbl_a.json()["links_by_row"].get("R-101", []))

        r_tbl_b = await client.get("/api/v1/documents/table-links/trips", headers=hdr_b)
        assert r_tbl_b.status_code == 200
        assert "R-101" not in r_tbl_b.json()["links_by_row"]

        # 6. Delete link & soft-delete document
        assert (await client.delete(f"/api/v1/documents/links/{link_id}", headers=hdr_a)).status_code == 200
        assert (await client.delete(f"/api/v1/documents/{doc_id}", headers=hdr_a)).status_code == 200
        assert (await client.get(f"/api/v1/documents/{doc_id}", headers=hdr_a)).status_code == 404
