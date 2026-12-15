from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.mark.asyncio
async def test_tasks_health_and_seeded_kanban():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            h = await client.get("/health")
            assert h.status_code == 200
            assert h.json()["service"] == "02-tasks"

            items = (await client.get("/api/v1/tasks/items")).json()
            assert len(items) >= 6


@pytest.mark.asyncio
async def test_kanban_create_move_checklist_and_comments():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            created = await client.post(
                "/api/v1/tasks/items",
                json={
                    "title": "CMR sənədini təsdiqlə",
                    "status": "todo",
                    "priority": "urgent",
                    "category": "Gömrük / Sənəd",
                    "assignee_name": "Aysel Rəhimova",
                    "linked_shipment_code": "UY-LOG-1001",
                    "checklist": [{"text": "Çəkini yoxla", "done": False}, {"text": "İmzalat", "done": False}],
                },
            )
            assert created.status_code == 200
            tid = created.json()["id"]
            assert created.json()["checklist_progress"] == "0/2"

            # Move Kanban column todo -> in_progress
            mv = await client.post(f"/api/v1/tasks/items/{tid}/move", json={"status": "in_progress", "position": 0})
            assert mv.status_code == 200
            assert mv.json()["status"] == "in_progress"

            # Add comment
            cm = await client.post(f"/api/v1/tasks/items/{tid}/comments", json={"author_name": "Orxan", "body": "Sənəd hazırdır"})
            assert cm.status_code == 200
            assert cm.json()["comments_count"] == 1

            # Update checklist item
            chk = cm.json()["checklist"]
            chk[0]["done"] = True
            up = await client.patch(f"/api/v1/tasks/items/{tid}", json={"checklist": chk})
            assert up.status_code == 200
            assert up.json()["checklist_progress"] == "1/2"


@pytest.mark.asyncio
async def test_tasks_custom_columns_excel_and_statistics():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            c = await client.post("/api/v1/tasks/columns/tasks_items", json={"label": "Müştəri Kodu", "data_type": "text"})
            assert c.status_code == 200
            cid = c.json()["id"]

            exp = await client.get("/api/v1/tasks/items/export")
            assert exp.status_code == 200
            assert len(exp.content) > 1000

            imp = await client.post(
                "/api/v1/tasks/items/import",
                files={"file": ("tasks.xlsx", exp.content, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
            )
            assert imp.status_code == 200
            assert imp.json()["imported"] >= 1

            st = (await client.get("/api/v1/tasks/statistics")).json()
            assert st["total_tasks"] >= 6

            await client.delete(f"/api/v1/tasks/columns/tasks_items/{cid}")


@pytest.mark.asyncio
async def test_calendar_and_ics_export():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            cal = await client.get("/api/v1/tasks/calendar", params={"year": 2026, "month": 12})
            assert cal.status_code == 200
            assert len(cal.json()["events"]) >= 5

            ics = await client.get("/api/v1/tasks/calendar/export.ics")
            assert ics.status_code == 200
            assert b"BEGIN:VCALENDAR" in ics.content


@pytest.mark.asyncio
async def test_reports_and_multi_format_exports():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            rep = await client.get("/api/v1/tasks/reports")
            assert rep.status_code == 200
            body = rep.json()
            assert body["summary"]["total_tasks"] >= 6
            assert len(body["by_member"]) >= 4

            for fmt in ("xlsx", "csv", "json"):
                exp = await client.get(f"/api/v1/tasks/reports/export?format={fmt}")
                assert exp.status_code == 200
                assert len(exp.content) > 60


@pytest.mark.asyncio
async def test_team_members_roles_and_workspace_settings():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # Create employee account
            m = await client.post(
                "/api/v1/tasks/members",
                json={
                    "full_name": "Leyla Məmmədova",
                    "email": "leyla@uyol.az",
                    "phone": "+994503334455",
                    "department": "Satış",
                    "role_code": "dispatcher",
                },
            )
            assert m.status_code == 200
            mid = m.json()["id"]

            # Update employee role & deactivate
            up = await client.patch(f"/api/v1/tasks/members/{mid}", json={"role_code": "manager", "is_active": False})
            assert up.status_code == 200
            assert up.json()["role_code"] == "manager"

            # Delete employee account
            dl = await client.delete(f"/api/v1/tasks/members/{mid}")
            assert dl.status_code == 200

            # Owner account cannot be deleted
            members = (await client.get("/api/v1/tasks/members")).json()
            owner = next(x for x in members if x["role_code"] == "owner")
            owner_del = await client.delete(f"/api/v1/tasks/members/{owner['id']}")
            assert owner_del.status_code == 400

            # Roles & Workspace settings update
            roles = (await client.get("/api/v1/tasks/roles")).json()
            assert len(roles) >= 5
            st = await client.patch("/api/v1/tasks/settings", json={"overdue_reminder_hours": 12})
            assert st.status_code == 200
            assert st.json()["overdue_reminder_hours"] == 12
