from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.payroll_engine import calculate_az_payroll


def test_azerbaijan_payroll_calculator_exact_decimal():
    # Gross 2000 AZN (private non-oil):
    # DSMF = 6 + (1800 * 0.10) = 186.0000
    # ITS  = 2000 * 0.02 = 40.0000
    # Unemp = 2000 * 0.005 = 10.0000
    # Income tax = 0 (<= 8000)
    # Per diem = +300 (tax-free), Fines = -50
    # Net = 2000 - 236 + 300 - 50 = 2014.0000
    res = calculate_az_payroll(
        base_salary_azn=Decimal("1500"),
        trip_bonus_azn=Decimal("500"),
        per_diem_azn=Decimal("300"),
        deductions_fines_azn=Decimal("50"),
    )
    assert res["gross_taxable_azn"] == Decimal("2000.0000")
    assert res["dsmf_employee_azn"] == Decimal("186.0000")
    assert res["its_employee_azn"] == Decimal("40.0000")
    assert res["unemployment_employee_azn"] == Decimal("10.0000")
    assert res["income_tax_azn"] == Decimal("0.0000")
    assert res["net_payable_azn"] == Decimal("2014.0000")

    # High salary > 8000 triggers 14% income tax on excess
    res_high = calculate_az_payroll(base_salary_azn=Decimal("10000"))
    assert res_high["income_tax_azn"] == Decimal("280.0000")  # (10000 - 8000) * 14%


@pytest.mark.asyncio
async def test_hr_employees_drivers_and_system_account_creation():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            h = await client.get("/health")
            assert h.status_code == 200
            assert h.json()["service"] == "04-hr"

            dash = (await client.get("/api/v1/hr/dashboard")).json()
            assert dash["kpis"]["total_active_employees"] >= 9
            assert dash["kpis"]["expired_driver_docs_count"] >= 1
            assert dash["kpis"]["blocked_drivers_count"] >= 1

            # Create a new employee with system account + TIR driver profile
            created = await client.post(
                "/api/v1/hr/employees",
                json={
                    "first_name": "Samir",
                    "last_name": "Rəhimov",
                    "fin_code": "7K1L9PQ",
                    "phone": "+994 50 999 88 77",
                    "department": "Avtopark / Sürücülər",
                    "position": "TIR Sürücüsü (CE)",
                    "is_driver": True,
                    "base_salary_azn": "1750",
                    "has_system_account": True,
                    "system_role": "driver",
                    "sync_to_tasks": False,
                    "driver_profile": {
                        "license_number": "AZ-CE-991100",
                        "license_categories": "B, C, CE",
                        "license_expiry": (date.today() + timedelta(days=365)).isoformat(),
                        "has_adr": True,
                        "adr_expiry": (date.today() + timedelta(days=200)).isoformat(),
                        "tachograph_expiry": (date.today() + timedelta(days=300)).isoformat(),
                        "medical_expiry": (date.today() + timedelta(days=180)).isoformat(),
                        "assigned_vehicle_plate": "90-UY-555",
                    },
                },
            )
            assert created.status_code == 200
            emp = created.json()
            assert emp["has_system_account"] is True
            assert emp["driver_profile"]["compliance"]["can_dispatch"] is True

            # Export employees Excel
            exp = await client.get("/api/v1/hr/employees/export")
            assert exp.status_code == 200
            assert len(exp.content) > 1000

            # Drivers compliance endpoint
            drvs = (await client.get("/api/v1/hr/drivers")).json()
            assert drvs["total"] >= 5
            assert drvs["alerts_count"] >= 2


@pytest.mark.asyncio
async def test_hr_attendance_leaves_payroll_recruitment_and_audit_immutability():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            emps = (await client.get("/api/v1/hr/employees")).json()["employees"]
            emp = next(e for e in emps if e["system_role"] != "owner")

            # AETR violation detection (> 9h driving)
            att = await client.post(
                "/api/v1/hr/attendance",
                json={
                    "employee_id": emp["id"],
                    "status": "on_trip",
                    "worked_hours": "11",
                    "driving_hours": "10.2",
                    "rest_hours": "8.5",
                },
            )
            assert att.status_code == 200
            assert att.json()["aetr_violation"] is True

            # Leave request + approval deducts annual leave balance
            initial_bal = emp["annual_leave_balance_days"]
            lv = await client.post(
                "/api/v1/hr/leaves",
                json={
                    "employee_id": emp["id"],
                    "leave_type": "annual",
                    "start_date": (date.today() + timedelta(days=20)).isoformat(),
                    "end_date": (date.today() + timedelta(days=22)).isoformat(),
                    "destination_or_reason": "Test məzuniyyət",
                },
            )
            assert lv.status_code == 200
            assert lv.json()["days_count"] == 3
            dec = await client.patch(f"/api/v1/hr/leaves/{lv.json()['id']}", json={"status": "approved"})
            assert dec.status_code == 200

            emps_after = (await client.get("/api/v1/hr/employees")).json()["employees"]
            emp_after = next(e for e in emps_after if e["id"] == emp["id"])
            assert emp_after["annual_leave_balance_days"] == initial_bal - 3

            # Payroll generation & Excel export
            gen = await client.post("/api/v1/hr/payroll/generate", json={"period_month": "2027-01"})
            assert gen.status_code == 200
            assert gen.json()["created_count"] >= 9
            pay_exp = await client.get("/api/v1/hr/payroll/export?period_month=2027-01")
            assert pay_exp.status_code == 200
            assert len(pay_exp.content) > 1000

            # Recruitment: one-click Hire candidate -> converts to Employee
            rec = (await client.get("/api/v1/hr/recruitment")).json()
            cand = next(c for c in rec["candidates"] if not c["hired_employee_id"])
            hired = await client.post(f"/api/v1/hr/candidates/{cand['id']}/hire")
            assert hired.status_code == 200
            assert hired.json()["employee_code"].startswith("EMP-")

            # Audit log DELETE forbidden (403)
            del_audit = await client.delete("/api/v1/hr/audit-logs/any-id")
            assert del_audit.status_code == 403
            assert del_audit.json()["detail"]["code"] == "AUDIT_LOG_IMMUTABLE"


@pytest.mark.asyncio
async def test_driver_document_vault_and_contracts_lifecycle():
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # 1. Seeded driver documents exist and are downloadable
            docs_res = (await client.get("/api/v1/hr/documents")).json()
            assert docs_res["total"] >= 6
            dl0 = await client.get(f"/api/v1/hr/documents/{docs_res['documents'][0]['id']}/download")
            assert dl0.status_code == 200
            assert len(dl0.content) > 50

            # 2. Upload a real medical certificate scan for blocked driver -> auto-updates expiry & unblocks driver!
            drvs = (await client.get("/api/v1/hr/drivers")).json()["drivers"]
            blocked_drv = next(d for d in drvs if not d["compliance"]["can_dispatch"])
            new_exp = (date.today() + timedelta(days=300)).isoformat()

            up = await client.post(
                "/api/v1/hr/documents",
                data={
                    "employee_id": blocked_drv["id"],
                    "doc_category": "medical_certificate",
                    "title": "Yeni Tibbi Arayış (2027)",
                    "document_number": "MED-2027-001",
                    "expiry_date": new_exp,
                    "sync_driver_expiry": "true",
                },
                files={"file": ("tibbi_yeni.pdf", b"%PDF-1.4 sample medical scan bytes", "application/pdf")},
            )
            assert up.status_code == 200
            up_doc = up.json()
            assert up_doc["original_filename"] == "tibbi_yeni.pdf"

            dl_new = await client.get(f"/api/v1/hr/documents/{up_doc['id']}/download")
            assert dl_new.status_code == 200
            assert b"%PDF-1.4" in dl_new.content

            drvs_after = (await client.get("/api/v1/hr/drivers")).json()["drivers"]
            unblocked = next(d for d in drvs_after if d["id"] == blocked_drv["id"])
            assert unblocked["compliance"]["can_dispatch"] is True

            # 3. Contracts module: list, create with auto-template, upload scan, download, Excel export, delete guard
            c_list = (await client.get("/api/v1/hr/contracts")).json()
            assert c_list["total"] >= 8
            assert c_list["material_liability_count"] >= 2

            c_new = await client.post(
                "/api/v1/hr/contracts",
                json={
                    "employee_id": blocked_drv["id"],
                    "contract_type": "material_liability",
                    "duration_type": "indefinite",
                    "status": "active",
                    "esign_status": "pending",
                },
            )
            assert c_new.status_code == 200
            contract = c_new.json()
            assert "TAM MADDİ MƏSULİYYƏT MÜQAVİLƏSİ" in contract["content_text"]

            # Upload signed scan to contract
            c_up = await client.post(
                f"/api/v1/hr/contracts/{contract['id']}/upload",
                files={"file": ("signed_mm.pdf", b"%PDF-1.4 signed contract scan", "application/pdf")},
            )
            assert c_up.status_code == 200
            assert c_up.json()["has_attachment"] is True
            assert c_up.json()["esign_status"] == "signed_manual"

            # Active contract cannot be deleted (403)
            c_del_blocked = await client.delete(f"/api/v1/hr/contracts/{contract['id']}")
            assert c_del_blocked.status_code == 403

            # Export contracts Excel
            c_xlsx = await client.get("/api/v1/hr/contracts/export")
            assert c_xlsx.status_code == 200
            assert len(c_xlsx.content) > 1000

