from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.models import (
    HrAttendanceRecord,
    HrAuditLog,
    HrCandidate,
    HrContract,
    HrDriverProfile,
    HrEmployee,
    HrJobVacancy,
    HrLeaveRequest,
    HrPayrollRecord,
    HrStoredDocument,
    HrTrainingRecord,
)
from app.payroll_engine import calculate_az_payroll
from app.routers.documents_and_contracts import DOCS_STORAGE_DIR, _build_contract_template_text


async def seed_hr_data(db: AsyncSession) -> None:
    tid = config.default_tenant_id
    existing = (await db.execute(select(HrEmployee).where(HrEmployee.tenant_id == tid).limit(1))).scalar_one_or_none()
    if existing:
        return

    today = date.today()
    period = today.strftime("%Y-%m")

    def _bday(year: int, delta_days: int) -> date:
        target = today + timedelta(days=delta_days)
        try:
            return date(year, target.month, target.day)
        except ValueError:
            return date(year, target.month, 28)

    # 1. Realistic Logistics Company Staff + 4 TIR Drivers (incl. 1 birthday TODAY for live chat celebration!)
    e_owner = HrEmployee(
        tenant_id=tid, employee_code="EMP-1001", first_name="Elşən", last_name="Məmmədov", patronymic="Rəhim",
        birth_date=date(1988, 5, 14),
        fin_code="5K9M2LP", id_card_number="AA1849201", phone="+994 50 210 10 10", email="elshan@uyol.az",
        department="Rəhbərlik", position="Təsisçi & Baş Direktor", is_driver=False,
        hire_date=date(2022, 1, 10), contract_type="indefinite", base_salary_azn=Decimal("4500.0000"),
        has_system_account=True, username="elshan", system_role="owner", tasks_account_synced=True, status="active",
    )
    e_ops = HrEmployee(
        tenant_id=tid, employee_code="EMP-1002", first_name="Kamran", last_name="Vəliyev", patronymic="Natiq",
        birth_date=_bday(1991, 18),
        fin_code="4R8T1QW", id_card_number="AA2910442", phone="+994 50 322 41 18", email="kamran@uyol.az",
        department="Əməliyyat / Dispetçer", position="Əməliyyat Meneceri", is_driver=False,
        hire_date=date(2023, 3, 15), contract_type="indefinite", base_salary_azn=Decimal("2600.0000"),
        has_system_account=True, username="kamran", system_role="manager", tasks_account_synced=True, status="active",
    )
    e_acc = HrEmployee(
        tenant_id=tid, employee_code="EMP-1003", first_name="Aynurə", last_name="Kərimova", patronymic="Fərhad",
        birth_date=_bday(1992, 0),  # TODAY'S BIRTHDAY -> Auto-announced in Team Chat!
        fin_code="6N2V8ZX", id_card_number="AA3105882", phone="+994 55 418 77 09", email="aynura@uyol.az",
        department="Maliyyə / Mühasibatlıq", position="Baş Mühasib", is_driver=False,
        hire_date=date(2023, 5, 1), contract_type="indefinite", base_salary_azn=Decimal("2800.0000"),
        has_system_account=True, username="aynura", system_role="accountant", tasks_account_synced=True, status="active",
    )
    e_broker = HrEmployee(
        tenant_id=tid, employee_code="EMP-1004", first_name="Nigar", last_name="Sultanova", patronymic="İlham",
        birth_date=_bday(1994, 3),  # Upcoming in 3 days
        fin_code="7P4C9KL", id_card_number="AA3401190", phone="+994 70 502 33 44", email="nigar@uyol.az",
        department="Gömrük / Hüquq", position="Baş Gömrük Brokeri", is_driver=False,
        hire_date=date(2024, 1, 20), contract_type="indefinite", base_salary_azn=Decimal("2100.0000"),
        has_system_account=True, username="nigar", system_role="broker", tasks_account_synced=True, status="active",
    )
    e_wms = HrEmployee(
        tenant_id=tid, employee_code="EMP-1005", first_name="Orxan", last_name="Əhmədov", patronymic="Samir",
        birth_date=date(1995, 8, 22),
        fin_code="3M6H2DF", id_card_number="AA4012908", phone="+994 50 778 90 12", email="orxan@uyol.az",
        department="Anbar (WMS)", position="Anbar Rəisi", is_driver=False,
        hire_date=date(2024, 6, 1), contract_type="indefinite", base_salary_azn=Decimal("1650.0000"),
        has_system_account=True, username="orxan", system_role="warehouse", tasks_account_synced=True, status="active",
    )

    # 4 TIR Drivers
    d1 = HrEmployee(
        tenant_id=tid, employee_code="EMP-2001", first_name="Rəşad", last_name="Əliyev", patronymic="Tofiq",
        birth_date=_bday(1986, 8),  # Upcoming in 8 days
        fin_code="2B7N5JK", id_card_number="AA5102931", phone="+994 50 611 22 33", email="reshad.driver@uyol.az",
        department="Avtopark / Sürücülər", position="Beynəlxalq TIR Sürücüsü (CE)", is_driver=True,
        hire_date=date(2023, 2, 1), contract_type="indefinite", work_schedule="AETR Reys Qrafiki",
        base_salary_azn=Decimal("1400.0000"), has_system_account=True, username="reshad", system_role="driver", status="active",
    )
    d2 = HrEmployee(
        tenant_id=tid, employee_code="EMP-2002", first_name="Elvin", last_name="Hüseynov", patronymic="Məmməd",
        birth_date=date(1989, 3, 19),
        fin_code="8G1S4TY", id_card_number="AA5201844", phone="+994 55 712 44 55", email="elvin.driver@uyol.az",
        department="Avtopark / Sürücülər", position="Beynəlxalq TIR Sürücüsü (CE + ADR)", is_driver=True,
        hire_date=date(2023, 9, 12), contract_type="indefinite", work_schedule="AETR Reys Qrafiki",
        base_salary_azn=Decimal("1500.0000"), has_system_account=True, username="elvin", system_role="driver", status="active",
    )
    d3 = HrEmployee(
        tenant_id=tid, employee_code="EMP-2003", first_name="Tural", last_name="Qasımov", patronymic="Vaqif",
        birth_date=date(1993, 7, 4),
        fin_code="9X3W6MN", id_card_number="AA5309211", phone="+994 70 813 66 77", email="tural.driver@uyol.az",
        department="Avtopark / Sürücülər", position="Refrijerator Sürücüsü (CE)", is_driver=True,
        hire_date=date(2024, 4, 5), contract_type="fixed_term", work_schedule="AETR Reys Qrafiki",
        base_salary_azn=Decimal("1350.0000"), has_system_account=True, username="tural", system_role="driver", status="active",
    )
    d4 = HrEmployee(
        tenant_id=tid, employee_code="EMP-2004", first_name="Fərid", last_name="Babayev", patronymic="Əli",
        birth_date=date(1990, 10, 29),
        fin_code="1Q5Z8CV", id_card_number="AA5401200", phone="+994 51 904 11 22", email="ferid.driver@uyol.az",
        department="Avtopark / Sürücülər", position="Daxili Yük Maşını Sürücüsü (C)", is_driver=True,
        hire_date=date(2025, 1, 15), contract_type="indefinite", work_schedule="Növbəli (6 gün)",
        base_salary_azn=Decimal("1150.0000"), has_system_account=False, username="", system_role="driver", status="on_leave",
    )

    all_emps = [e_owner, e_ops, e_acc, e_broker, e_wms, d1, d2, d3, d4]
    db.add_all(all_emps)
    await db.flush()

    # 2. Driver Compliance Profiles (incl. 1 expiring soon & 1 expired medical doc for realistic alerts!)
    db.add_all([
        HrDriverProfile(
            tenant_id=tid, employee_id=d1.id, license_number="AZ-CE-482910", license_categories="B, C, CE",
            license_expiry=today + timedelta(days=420), has_adr=True, adr_certificate_no="ADR-2025-110",
            adr_expiry=today + timedelta(days=18),  # Expiring soon (18 days)!
            tachograph_card_no="TAC-AZ-90122", tachograph_expiry=today + timedelta(days=310),
            medical_expiry=today + timedelta(days=140), passport_no="C04819201", passport_expiry=today + timedelta(days=700),
            visa_region="Şengen (Multi)", visa_expiry=today + timedelta(days=25),  # Expiring soon!
            assigned_vehicle_plate="90-UY-101", driver_status="on_trip", safety_score=97, completed_trips_count=48,
        ),
        HrDriverProfile(
            tenant_id=tid, employee_id=d2.id, license_number="AZ-CE-551029", license_categories="B, C, CE, D",
            license_expiry=today + timedelta(days=510), has_adr=True, adr_certificate_no="ADR-2024-882",
            adr_expiry=today + timedelta(days=280), tachograph_card_no="TAC-AZ-77410",
            tachograph_expiry=today + timedelta(days=190), medical_expiry=today + timedelta(days=95),
            passport_no="C05129910", passport_expiry=today + timedelta(days=610),
            visa_region="Türkiyə / Gürcüstan", visa_expiry=today + timedelta(days=365),
            assigned_vehicle_plate="77-UY-204", driver_status="available", safety_score=94, completed_trips_count=36,
        ),
        HrDriverProfile(
            tenant_id=tid, employee_id=d3.id, license_number="AZ-CE-619204", license_categories="B, C, CE",
            license_expiry=today + timedelta(days=220), has_adr=False,
            tachograph_card_no="TAC-AZ-88301", tachograph_expiry=today + timedelta(days=12),  # Expiring soon!
            medical_expiry=today - timedelta(days=5),  # EXPIRED 5 days ago -> Blocks dispatch!
            passport_no="C06120981", passport_expiry=today + timedelta(days=480),
            visa_region="Gürcüstan / Rusiya", visa_expiry=today + timedelta(days=120),
            assigned_vehicle_plate="99-UY-315", driver_status="blocked_docs", safety_score=88, completed_trips_count=22,
        ),
        HrDriverProfile(
            tenant_id=tid, employee_id=d4.id, license_number="AZ-C-773190", license_categories="B, C",
            license_expiry=today + timedelta(days=600), has_adr=False,
            tachograph_card_no="TAC-AZ-61200", tachograph_expiry=today + timedelta(days=400),
            medical_expiry=today + timedelta(days=200),
            assigned_vehicle_plate="10-UY-410", driver_status="resting", safety_score=92, completed_trips_count=19,
        ),
    ])

    # 3. Attendance & AETR Driving Hours (incl. 1 AETR > 9h violation alert)
    db.add_all([
        HrAttendanceRecord(
            tenant_id=tid, employee_id=d1.id, employee_name="Rəşad Əliyev", work_date=today - timedelta(days=1),
            shift_label="Beynəlxalq Reys (İstanbul)", status="on_trip", worked_hours=Decimal("10.5000"),
            overtime_hours=Decimal("1.5000"), driving_hours=Decimal("9.8000"), rest_hours=Decimal("10.0000"),
            aetr_violation=True, notes="Sərhəd növbəsi səbəbilə AETR 9 saatlıq sürmə limiti aşılıb!",
        ),
        HrAttendanceRecord(
            tenant_id=tid, employee_id=d2.id, employee_name="Elvin Hüseynov", work_date=today - timedelta(days=1),
            shift_label="Daxili Reys (Gəncə)", status="on_trip", worked_hours=Decimal("8.5000"),
            driving_hours=Decimal("7.5000"), rest_hours=Decimal("11.5000"), aetr_violation=False, notes="Normal AETR rejimi",
        ),
        HrAttendanceRecord(
            tenant_id=tid, employee_id=e_ops.id, employee_name="Kamran Vəliyev", work_date=today,
            shift_label="Gündüz (09:00-18:00)", status="present", worked_hours=Decimal("8.0000"), aetr_violation=False,
        ),
        HrAttendanceRecord(
            tenant_id=tid, employee_id=e_broker.id, employee_name="Nigar Sultanova", work_date=today,
            shift_label="Gündüz (09:00-18:00)", status="present", worked_hours=Decimal("9.5000"),
            overtime_hours=Decimal("1.5000"), aetr_violation=False, notes="Təcili gömrük bəyannaməsi",
        ),
    ])

    # 4. Leave & Business Trip Requests
    db.add_all([
        HrLeaveRequest(
            tenant_id=tid, employee_id=d4.id, employee_name="Fərid Babayev", leave_type="annual",
            start_date=today - timedelta(days=2), end_date=today + timedelta(days=5), days_count=8,
            destination_or_reason="İllik əmək məzuniyyəti", status="approved", approved_by="Elşən Məmmədov",
        ),
        HrLeaveRequest(
            tenant_id=tid, employee_id=d1.id, employee_name="Rəşad Əliyev", leave_type="business_trip",
            start_date=today + timedelta(days=2), end_date=today + timedelta(days=9), days_count=8,
            destination_or_reason="Bakı → İstanbul → Sofiya TIR ezamiyyəti", per_diem_azn=Decimal("420.0000"),
            status="pending",
        ),
        HrLeaveRequest(
            tenant_id=tid, employee_id=e_wms.id, employee_name="Orxan Əhmədov", leave_type="annual",
            start_date=today + timedelta(days=10), end_date=today + timedelta(days=14), days_count=5,
            destination_or_reason="Ailəvi istirahət", status="pending",
        ),
    ])

    # 5. Monthly Payroll (exact AR DSMF, İTS, İşsizlik, Gəlir Vergisi calculations)
    bonuses = {
        d1.id: (Decimal("650.0000"), Decimal("320.0000"), Decimal("0.0000")),
        d2.id: (Decimal("480.0000"), Decimal("200.0000"), Decimal("100.0000")),
        d3.id: (Decimal("350.0000"), Decimal("150.0000"), Decimal("50.0000")),
        e_ops.id: (Decimal("300.0000"), Decimal("0.0000"), Decimal("0.0000")),
    }
    for emp in all_emps:
        b_amt, pd_amt, fine_amt = bonuses.get(emp.id, (Decimal("0.0000"), Decimal("0.0000"), Decimal("0.0000")))
        calc = calculate_az_payroll(emp.base_salary_azn, b_amt, Decimal("0.0000"), pd_amt, fine_amt)
        db.add(
            HrPayrollRecord(
                tenant_id=tid,
                employee_id=emp.id,
                employee_name=f"{emp.first_name} {emp.last_name}",
                department=emp.department,
                period_month=period,
                base_salary_azn=emp.base_salary_azn,
                trip_bonus_azn=b_amt,
                per_diem_azn=pd_amt,
                deductions_fines_azn=fine_amt,
                **calc,
                status="approved" if emp.id in (e_owner.id, e_ops.id, e_acc.id) else "draft",
            )
        )

    # 6. Vacancies & Candidates
    v1 = HrJobVacancy(
        tenant_id=tid, title="Beynəlxalq TIR Sürücüsü (CE + Şengen)", department="Avtopark / Sürücülər",
        salary_range="2200 – 3200 AZN (maaş + reys bonusu)", requirements="CE kateqoriyası, min. 3 il Türkiyə/Avropa təcrübəsi, taxoqraf kartı",
        is_driver_role=True, open_positions=3, status="open",
    )
    v2 = HrJobVacancy(
        tenant_id=tid, title="Beynəlxalq Logistika Dispetçeri", department="Əməliyyat / Dispetçer",
        salary_range="1500 – 2200 AZN", requirements="İngilis və rus dili, CMR/TIR sənədləşməsi",
        is_driver_role=False, open_positions=2, status="open",
    )
    db.add_all([v1, v2])
    await db.flush()

    db.add_all([
        HrCandidate(
            tenant_id=tid, vacancy_id=v1.id, vacancy_title=v1.title, full_name="Elnur Nəsirov",
            phone="+994 50 441 88 12", email="elnur.n@mail.az", experience_years=6,
            license_categories="B, C, CE, ADR", expected_salary_azn=Decimal("1600.0000"),
            stage="driving_test", notes="Mercedes Actros təcrübəsi var, ADR sertifikatı aktivdir",
        ),
        HrCandidate(
            tenant_id=tid, vacancy_id=v2.id, vacancy_title=v2.title, full_name="Leyla Həsənli",
            phone="+994 55 882 19 40", email="leyla.h@gmail.com", experience_years=3,
            license_categories="", expected_salary_azn=Decimal("1700.0000"),
            stage="offer", notes="İngilis/Rus əla, gömrük koordinasiyası təcrübəli",
        ),
    ])

    # 7. Trainings (SƏTƏM / HSE / Eco-Driving)
    db.add_all([
        HrTrainingRecord(
            tenant_id=tid, employee_id=d1.id, employee_name="Rəşad Əliyev", training_type="Eco-Driving / Yanacaq Qənaəti",
            title="Mercedes Actros İqtisadi Sürüş və Yük Bərkitmə (EN 12195)", completed_date=today - timedelta(days=40),
            valid_until=today + timedelta(days=325), score_pct=98, certificate_no="HSE-2026-014",
        ),
        HrTrainingRecord(
            tenant_id=tid, employee_id=d2.id, employee_name="Elvin Hüseynov", training_type="ADR Təhlükəsizlik",
            title="Təhlükəli Yüklərin Beynəlxalq Daşınması (ADR Class 3-9)", completed_date=today - timedelta(days=65),
            valid_until=today + timedelta(days=300), score_pct=94, certificate_no="ADR-TR-089",
        ),
    ])

    # 8. Seed Actual Driver Stored Documents (real files on disk in storage/documents/)
    seed_docs = [
        (d1, "90-UY-101", "driver_license", "Sürücülük Vəsiqəsi (B, C, CE)", "AZ-CE-482910", today - timedelta(days=300), today + timedelta(days=420), "Reshad_Eliyev_CE_Vesiqe.txt"),
        (d1, "90-UY-101", "adr_certificate", "ADR Təhlükəli Yük Sertifikatı (Class 3-9)", "ADR-2025-110", today - timedelta(days=347), today + timedelta(days=18), "Reshad_Eliyev_ADR_2025.txt"),
        (d1, "90-UY-101", "visa", "Şengen Multi Viza (Sürücü)", "SCH-991042", today - timedelta(days=155), today + timedelta(days=25), "Reshad_Eliyev_Schengen_Visa.txt"),
        (d2, "77-UY-204", "driver_license", "Sürücülük Vəsiqəsi (B, C, CE, D)", "AZ-CE-551029", today - timedelta(days=210), today + timedelta(days=510), "Elvin_Huseynov_CE_Vesiqe.txt"),
        (d2, "77-UY-204", "tachograph_card", "Rəqəmsal Taxoqraf Kartı", "TAC-AZ-77410", today - timedelta(days=175), today + timedelta(days=190), "Elvin_Huseynov_Taxoqraf.txt"),
        (d3, "99-UY-315", "medical_certificate", "Tibbi və Narkoloji Arayış (Vaxtı keçib)", "MED-2025-812", today - timedelta(days=370), today - timedelta(days=5), "Tural_Qasimov_Tibbi_Arayis.txt"),
    ]
    for emp_d, plate_d, cat_d, title_d, doc_no_d, iss_d, exp_d, fname_d in seed_docs:
        stored_f = f"seed_{fname_d}"
        sample_body = (
            f"U YOL LOGISTICS MMC — SÜRÜCÜ SƏNƏD ARXİVİ\n"
            f"========================================\n"
            f"Əməkdaş: {emp_d.first_name} {emp_d.last_name} ({emp_d.employee_code})\n"
            f"FİN: {emp_d.fin_code} | TIR: {plate_d}\n"
            f"Sənəd: {title_d}\n"
            f"Nömrə: {doc_no_d}\n"
            f"Verilmə tarixi: {iss_d.isoformat()}\n"
            f"Bitmə tarixi: {exp_d.isoformat()}\n"
        ).encode("utf-8-sig")
        (DOCS_STORAGE_DIR / stored_f).write_bytes(sample_body)
        db.add(
            HrStoredDocument(
                tenant_id=tid,
                employee_id=emp_d.id,
                employee_name=f"{emp_d.first_name} {emp_d.last_name}",
                vehicle_plate=plate_d,
                doc_category=cat_d,
                title=title_d,
                document_number=doc_no_d,
                issue_date=iss_d,
                expiry_date=exp_d,
                original_filename=fname_d,
                stored_filename=stored_f,
                content_type="text/plain; charset=utf-8",
                file_size_bytes=len(sample_body),
            )
        )

    # 9. Seed HR Contracts (Employment, Full Material Liability for TIR drivers, NDA, Expiring Fixed-Term)
    seed_contracts = [
        ("EM-2023-001", e_ops, "employment", "indefinite", date(2023, 3, 15), None, e_ops.base_salary_azn, "active", "signed_manual"),
        ("EM-2023-002", e_acc, "employment", "indefinite", date(2023, 5, 1), None, e_acc.base_salary_azn, "active", "signed_esign"),
        ("EM-2023-010", d1, "employment", "indefinite", date(2023, 2, 1), None, d1.base_salary_azn, "active", "signed_manual"),
        ("MM-2023-010", d1, "material_liability", "indefinite", date(2023, 2, 1), None, d1.base_salary_azn, "active", "signed_manual"),
        ("MM-2023-011", d2, "material_liability", "indefinite", date(2023, 9, 12), None, d2.base_salary_azn, "active", "signed_manual"),
        ("EM-2024-019", d3, "employment", "fixed_term", today - timedelta(days=346), today + timedelta(days=19), d3.base_salary_azn, "active", "signed_manual"),
        ("NDA-2024-004", e_broker, "nda", "indefinite", date(2024, 1, 20), None, e_broker.base_salary_azn, "active", "asan_imza_ready"),
        ("AS-2026-008", e_wms, "amendment", "indefinite", today - timedelta(days=3), None, Decimal("1800.0000"), "draft", "pending"),
    ]
    for c_no, emp_c, c_type, dur_c, st_c, en_c, sal_c, stat_c, esign_c in seed_contracts:
        txt = _build_contract_template_text(
            contract_number=c_no, contract_type=c_type, emp=emp_c, start_date=st_c,
            end_date=en_c, duration_type=dur_c, salary_azn=sal_c, probation_months=3,
        )
        db.add(
            HrContract(
                tenant_id=tid,
                contract_number=c_no,
                employee_id=emp_c.id,
                employee_name=f"{emp_c.first_name} {emp_c.last_name}",
                department=emp_c.department,
                position=emp_c.position,
                contract_type=c_type,
                duration_type=dur_c,
                start_date=st_c,
                end_date=en_c,
                salary_azn=sal_c,
                status=stat_c,
                esign_status=esign_c,
                content_text=txt,
            )
        )

    db.add(
        HrAuditLog(
            tenant_id=tid, actor_name="Sistem", actor_role="hr_manager", action="SYSTEM_INIT",
            entity_type="İnsan Resursları Servisi", entity_ref="04-hr",
            summary="Servis 4: İnsan Resursları (Əməkdaşlar, Sürücü Sənədləri, AETR, Məzuniyyət, AR Əməkhaqqı, İşə Qəbul) işə salındı.",
        )
    )
    await db.commit()
