from __future__ import annotations

import math
from datetime import date, datetime, timezone
from typing import Any

from uyol_sdk.currency import currency_service


def _parse_date(val: str | None) -> date | None:
    if not val or not str(val).strip():
        return None
    raw = str(val).strip()[:10]
    try:
        return datetime.strptime(raw, "%Y-%m-%d").date()
    except ValueError:
        return None


def compute_delay_days(deadline_str: str | None, completed_str: str | None, ref_today: date | None = None) -> int:
    """
    Calculates exact overdue days past a loading/unloading deadline.
    - If completed_str is provided: compares completed_date - deadline_date.
    - If not yet completed: compares today - deadline_date.
    - Returns 0 if on time or no deadline set.
    """
    deadline = _parse_date(deadline_str)
    if not deadline:
        return 0
    end_date = _parse_date(completed_str) or ref_today or datetime.now(timezone.utc).date()
    diff = (end_date - deadline).days
    return max(0, diff)


def compute_shipment_financials(
    shipment: Any,
    expenses: list[Any],
    base_currency: str = "AZN",
    ref_today: date | None = None,
) -> dict[str, Any]:
    """
    Computes:
    1. Loading & Unloading deadline overdue days & automatic daily penalty fee
    2. Multi-currency sum of all extra expenses (converted via live FX API to base_currency & shipment currency)
    3. Billable vs Internal extra expense breakdown
    """
    loading_delay_days = compute_delay_days(shipment.loading_deadline, shipment.loading_completed_at, ref_today)
    unloading_delay_days = compute_delay_days(shipment.unloading_deadline, shipment.unloading_completed_at, ref_today)
    total_delay_days = loading_delay_days + unloading_delay_days

    delay_fee_curr = (shipment.delay_fee_currency or "USD").upper()
    loading_delay_fee = round(loading_delay_days * float(shipment.daily_delay_fee or 0), 2)
    unloading_delay_fee = round(unloading_delay_days * float(shipment.daily_delay_fee or 0), 2)
    total_delay_fee = round(loading_delay_fee + unloading_delay_fee, 2)
    total_delay_fee_base = currency_service.convert(total_delay_fee, delay_fee_curr, base_currency)

    # Extra expenses rollup (multi-currency!)
    total_exp_base = 0.0
    billable_exp_base = 0.0
    internal_exp_base = 0.0
    serialized_expenses = []
    for ex in expenses:
        amt_base = currency_service.convert(ex.amount, ex.currency, base_currency)
        total_exp_base += amt_base
        if ex.billable_to_customer:
            billable_exp_base += amt_base
        else:
            internal_exp_base += amt_base
        serialized_expenses.append(
            {
                "id": ex.id,
                "shipment_id": ex.shipment_id,
                "shipment_code": ex.shipment_code,
                "vehicle_plate": ex.vehicle_plate,
                "category": ex.category,
                "reason": ex.reason,
                "amount": round(float(ex.amount), 2),
                "currency": ex.currency,
                "amount_base": amt_base,
                "base_currency": base_currency,
                "billable_to_customer": bool(ex.billable_to_customer),
                "expense_date": ex.expense_date,
                "custom_fields": ex.custom_fields or {},
            }
        )

    total_exp_base = round(total_exp_base, 2)
    billable_exp_base = round(billable_exp_base, 2)
    internal_exp_base = round(internal_exp_base, 2)

    freight_curr = (shipment.freight_currency or "USD").upper()
    total_exp_in_freight_curr = currency_service.convert(total_exp_base, base_currency, freight_curr)
    freight_price_base = currency_service.convert(shipment.freight_price, freight_curr, base_currency)

    deadline_status = "on_time"
    if total_delay_days > 0:
        deadline_status = "overdue"
    else:
        today = ref_today or datetime.now(timezone.utc).date()
        for dl in (shipment.loading_deadline, shipment.unloading_deadline):
            d = _parse_date(dl)
            if d and 0 <= (d - today).days <= 1:
                deadline_status = "warning"

    return {
        "loading_delay_days": loading_delay_days,
        "unloading_delay_days": unloading_delay_days,
        "total_delay_days": total_delay_days,
        "loading_delay_fee": loading_delay_fee,
        "unloading_delay_fee": unloading_delay_fee,
        "total_delay_fee": total_delay_fee,
        "delay_fee_currency": delay_fee_curr,
        "total_delay_fee_base": total_delay_fee_base,
        "deadline_status": deadline_status,
        "expenses": serialized_expenses,
        "expenses_count": len(serialized_expenses),
        "total_expenses_base": total_exp_base,
        "total_expenses_freight_currency": total_exp_in_freight_curr,
        "billable_expenses_base": billable_exp_base,
        "internal_expenses_base": internal_exp_base,
        "freight_price_base": freight_price_base,
        "base_currency": base_currency,
    }
