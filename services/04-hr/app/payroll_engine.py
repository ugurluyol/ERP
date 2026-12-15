from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any

from app.decimal_utils import ZERO, q_money


def calculate_az_payroll(
    base_salary_azn: Decimal | str | int,
    trip_bonus_azn: Decimal | str | int = ZERO,
    overtime_pay_azn: Decimal | str | int = ZERO,
    per_diem_azn: Decimal | str | int = ZERO,
    deductions_fines_azn: Decimal | str | int = ZERO,
) -> dict[str, Decimal]:
    """
    Azerbaijan Private Non-Oil Sector Payroll Calculator (DECIMAL 18,4):
    - Taxable gross = base_salary + trip_bonus + overtime_pay
    - Per diem (ezamiyyət norması) is added tax-free
    - DSMF (Employee): 3% up to 200 AZN (= 6 AZN) + 10% on amount above 200 AZN
    - İTS (Mandatory Health Insurance, Employee): 2% up to 8000 AZN + 0.5% above 8000 AZN
    - İşsizlikdən Sığorta (Employee): 0.5% of taxable gross
    - Income Tax (Qeyri-neft özəl sektoru): 0% up to 8000 AZN, 14% on amount exceeding 8000 AZN
    """
    base = q_money(base_salary_azn)
    bonus = q_money(trip_bonus_azn)
    overtime = q_money(overtime_pay_azn)
    per_diem = q_money(per_diem_azn)
    fines = q_money(deductions_fines_azn)

    gross = q_money(base + bonus + overtime)
    if gross <= ZERO:
        return {
            "gross_taxable_azn": ZERO,
            "dsmf_employee_azn": ZERO,
            "its_employee_azn": ZERO,
            "unemployment_employee_azn": ZERO,
            "income_tax_azn": ZERO,
            "net_payable_azn": q_money(per_diem - fines),
        }

    # DSMF (Employee): 3% up to 200 AZN + 10% over 200 AZN
    if gross <= Decimal("200.0000"):
        dsmf = q_money(gross * Decimal("0.03"))
    else:
        dsmf = q_money(Decimal("6.0000") + (gross - Decimal("200.0000")) * Decimal("0.10"))

    # İTS (Mandatory Health Insurance): 2% up to 8000 AZN + 0.5% over 8000 AZN
    if gross <= Decimal("8000.0000"):
        its = q_money(gross * Decimal("0.02"))
    else:
        its = q_money(Decimal("160.0000") + (gross - Decimal("8000.0000")) * Decimal("0.005"))

    # Unemployment Insurance: 0.5%
    unemp = q_money(gross * Decimal("0.005"))

    # Income Tax (private non-oil sector: 0% <= 8000, 14% > 8000)
    income_tax = q_money((gross - Decimal("8000.0000")) * Decimal("0.14")) if gross > Decimal("8000.0000") else ZERO

    total_stat = q_money(dsmf + its + unemp + income_tax)
    net = q_money(gross - total_stat + per_diem - fines)

    return {
        "gross_taxable_azn": gross,
        "dsmf_employee_azn": dsmf,
        "its_employee_azn": its,
        "unemployment_employee_azn": unemp,
        "income_tax_azn": income_tax,
        "net_payable_azn": net,
    }


def evaluate_driver_compliance(profile: Any, as_of: date | None = None) -> dict[str, Any]:
    """
    Evaluates all critical logistics driver documents:
    CE License, ADR, Digital Tachograph, Medical Check, Foreign Passport, Visa.
    Flags 'expired' (<0 days), 'expiring_soon' (0..30 days), or 'ok'.
    """
    today = as_of or date.today()
    checks = [
        ("license", "Sürücülük Vəsiqəsi (CE)", profile.license_expiry, True),
        ("adr", "ADR (Təhlükəli Yük)", profile.adr_expiry, bool(profile.has_adr)),
        ("tachograph", "Taxoqraf Kartı", profile.tachograph_expiry, True),
        ("medical", "Tibbi / Narkoloji Arayış", profile.medical_expiry, True),
        ("passport", "Xarici Pasport", profile.passport_expiry, False),
        ("visa", f"Viza ({profile.visa_region or 'Beynəlxalq'})", profile.visa_expiry, False),
    ]

    docs = []
    expired_count = 0
    expiring_soon_count = 0

    for key, label, exp_date, mandatory in checks:
        if exp_date is None:
            docs.append({"key": key, "label": label, "expiry_date": None, "days_left": None, "status": "missing" if mandatory else "not_set"})
            continue
        days_left = (exp_date - today).days
        if days_left < 0:
            st = "expired"
            expired_count += 1
        elif days_left <= 30:
            st = "expiring_soon"
            expiring_soon_count += 1
        else:
            st = "ok"
        docs.append({"key": key, "label": label, "expiry_date": exp_date.isoformat(), "days_left": days_left, "status": st})

    overall = "expired" if expired_count > 0 else "expiring_soon" if expiring_soon_count > 0 else "compliant"
    return {
        "overall_status": overall,
        "expired_count": expired_count,
        "expiring_soon_count": expiring_soon_count,
        "can_dispatch": expired_count == 0,
        "documents": docs,
    }
