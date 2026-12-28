from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import Any

import httpx

from app.config import config


def _num(v: Any) -> float:
    try:
        if v is None or v == "":
            return 0.0
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def _as_dict(val: Any) -> dict[str, Any]:
    return val if isinstance(val, dict) else {}


def _as_list(val: Any, *keys: str) -> list[dict[str, Any]]:
    if isinstance(val, list):
        return [x for x in val if isinstance(x, dict)]
    if isinstance(val, dict):
        for k in (*keys, "rows", "items", "records"):
            sub = val.get(k)
            if isinstance(sub, list):
                return [x for x in sub if isinstance(x, dict)]
    return []


async def _safe_get(client: httpx.AsyncClient, url: str, headers: dict[str, str] | None = None) -> tuple[bool, Any]:
    try:
        resp = await client.get(url, headers=headers or {})
        if resp.status_code == 200:
            return True, resp.json()
        return False, {}
    except Exception:
        return False, {}


async def fetch_live_analytics_snapshot(company_id: str | None = None) -> dict[str, Any]:
    """
    Concurrently fetches live operational, financial, CRM, HR, Legal, and Task data
    across all 6 domain microservices over HTTP (strict microservice isolation).
    Forwards `X-Company-Id` when a specific legal entity is selected (Variant 3 Multi-Company).
    """
    fwd_headers = {"X-Company-Id": company_id} if company_id else {}
    async with httpx.AsyncClient(timeout=4.0) as client:
        endpoints = {
            # 01-logistics
            "log_stats": f"{config.logistics_service_url}/api/v1/logistics/statistics",
            "log_shipments": f"{config.logistics_service_url}/api/v1/logistics/shipments",
            "log_expenses": f"{config.logistics_service_url}/api/v1/logistics/expenses",
            "log_vehicles": f"{config.logistics_service_url}/api/v1/logistics/vehicles",
            # 02-tasks
            "tasks_reports": f"{config.tasks_service_url}/api/v1/tasks/reports",
            "tasks_items": f"{config.tasks_service_url}/api/v1/tasks/items",
            # 03-finance
            "fin_dashboard": f"{config.finance_service_url}/api/v1/finance/dashboard",
            "fin_trips": f"{config.finance_service_url}/api/v1/finance/trips",
            "fin_invoices": f"{config.finance_service_url}/api/v1/finance/invoices",
            "fin_aging_ar": f"{config.finance_service_url}/api/v1/finance/ar-ap/aging?side=ar",
            "fin_aging_ap": f"{config.finance_service_url}/api/v1/finance/ar-ap/aging?side=ap",
            # 04-hr
            "hr_dashboard": f"{config.hr_service_url}/api/v1/hr/dashboard",
            "hr_employees": f"{config.hr_service_url}/api/v1/hr/employees",
            "hr_payroll": f"{config.hr_service_url}/api/v1/hr/payroll",
            # 05-crm
            "crm_dashboard": f"{config.crm_service_url}/api/v1/crm/dashboard",
            "crm_deals": f"{config.crm_service_url}/api/v1/crm/deals",
            "crm_campaigns": f"{config.crm_service_url}/api/v1/crm/social/campaigns",
            # 06-legal
            "legal_dashboard": f"{config.legal_service_url}/api/v1/legal/dashboard",
            "legal_customs": f"{config.legal_service_url}/api/v1/legal/customs",
            "legal_claims": f"{config.legal_service_url}/api/v1/legal/claims",
            "legal_permits": f"{config.legal_service_url}/api/v1/legal/permits",
        }
        keys = list(endpoints.keys())
        results = await asyncio.gather(*(_safe_get(client, endpoints[k], fwd_headers) for k in keys))
        ok_map = {k: results[i][0] for i, k in enumerate(keys)}
        raw = {k: results[i][1] if results[i][0] else {} for i, k in enumerate(keys)}

    service_status = {
        "01-logistics": ok_map["log_stats"],
        "02-tasks": ok_map["tasks_reports"],
        "03-finance": ok_map["fin_dashboard"],
        "04-hr": ok_map["hr_dashboard"],
        "05-crm": ok_map["crm_dashboard"],
        "06-legal": ok_map["legal_dashboard"],
    }
    connected_services = [svc for svc, online in service_status.items() if online]

    # --- Extract & Normalize Raw Lists ---
    log_stats_d = _as_dict(raw["log_stats"])
    log_summary = _as_dict(log_stats_d.get("summary"))
    shipments_raw = _as_list(raw["log_shipments"], "shipments")
    expenses_raw = _as_list(raw["log_expenses"], "expenses")
    vehicles_raw = _as_list(raw["log_vehicles"], "vehicles")

    tasks_rep_d = _as_dict(raw["tasks_reports"])
    tasks_summary = _as_dict(tasks_rep_d.get("summary"))
    tasks_raw = _as_list(raw["tasks_items"], "tasks")

    fin_dash_d = _as_dict(raw["fin_dashboard"])
    fin_kpis = _as_dict(fin_dash_d.get("kpis"))
    fin_treasury = _as_dict(fin_dash_d.get("treasury"))
    fin_monthly = _as_list(fin_dash_d.get("monthly_chart"))
    fin_low_margins = _as_list(fin_dash_d.get("low_margin_alerts"))
    trips_raw = _as_list(raw["fin_trips"], "trips")
    invoices_raw = _as_list(raw["fin_invoices"], "invoices")
    aging_ar_raw = _as_dict(raw["fin_aging_ar"])
    aging_ap_raw = _as_dict(raw["fin_aging_ap"])

    hr_dash_d = _as_dict(raw["hr_dashboard"])
    hr_kpis = _as_dict(hr_dash_d.get("kpis"))
    hr_by_dept = _as_list(hr_dash_d.get("by_department"))
    hr_doc_alerts = _as_list(hr_dash_d.get("document_alerts"))
    employees_raw = _as_list(raw["hr_employees"], "employees")
    payroll_d = _as_dict(raw["hr_payroll"])
    payroll_raw = _as_list(raw["hr_payroll"], "records", "payroll")

    crm_dash_d = _as_dict(raw["crm_dashboard"])
    crm_kpis = _as_dict(crm_dash_d.get("kpis"))
    crm_funnel = _as_list(crm_dash_d.get("funnel"))
    crm_channels = _as_list(crm_dash_d.get("by_channel"))
    deals_raw = _as_list(raw["crm_deals"], "deals")
    campaigns_raw = _as_list(raw["crm_campaigns"], "campaigns")

    legal_dash_d = _as_dict(raw["legal_dashboard"])
    legal_kpis = _as_dict(legal_dash_d.get("kpis"))
    customs_raw = _as_list(raw["legal_customs"], "declarations")
    claims_raw = _as_list(raw["legal_claims"], "claims")
    permits_raw = _as_list(raw["legal_permits"], "permits")

    # --- Normalized Datasets (used by UI tables AND selective Excel/PDF export) ---
    ds_shipments = [
        {
            "reference_code": s.get("reference_code") or s.get("shipment_code") or "",
            "customer_name": s.get("customer_name") or "",
            "origin": s.get("origin") or s.get("origin_city") or "",
            "destination": s.get("destination") or s.get("destination_city") or "",
            "transport_mode": s.get("mode") or s.get("transport_mode") or "road",
            "status": s.get("status") or "",
            "freight_price": round(_num(s.get("freight_price") or s.get("price")), 2),
            "currency": s.get("freight_currency") or s.get("currency") or "USD",
            "extra_expenses_total": round(_num(s.get("extra_expenses_total_base") or s.get("extra_expenses_total") or s.get("total_extra_expenses")), 2),
            "delay_fee_total": round(_num(s.get("total_delay_fee") or s.get("delay_fee_total")), 2),
        }
        for s in shipments_raw
    ]

    ds_expenses = [
        {
            "shipment_code": e.get("shipment_code") or e.get("shipment_reference") or "-",
            "category": e.get("category") or e.get("category_name") or "Digər",
            "description": e.get("description") or e.get("title") or "",
            "amount": round(_num(e.get("amount")), 2),
            "currency": e.get("currency") or "AZN",
            "amount_base": round(_num(e.get("amount_in_base") or e.get("amount_base") or e.get("amount")), 2),
        }
        for e in expenses_raw
    ]

    ds_vehicles = [
        {
            "plate_number": v.get("plate_number") or "",
            "brand": v.get("brand") or "",
            "model": v.get("model") or "",
            "vehicle_type": v.get("vehicle_type") or "TIR",
            "max_weight_kg": round(_num(v.get("max_weight_kg") or v.get("capacity_kg")), 1),
            "driver_name": v.get("driver_name") or "-",
            "status": v.get("status") or "active",
        }
        for v in vehicles_raw
    ]

    ds_trips = [
        {
            "shipment_code": t.get("shipment_code") or "",
            "customer_name": t.get("customer_name") or "",
            "route": t.get("route") or "",
            "currency": t.get("currency") or "AZN",
            "revenue_azn": round(_num(t.get("total_revenue_azn")), 2),
            "cost_azn": round(_num(t.get("total_cost_azn")), 2),
            "net_profit_azn": round(_num(t.get("net_profit_azn")), 2),
            "margin_pct": round(_num(t.get("margin_pct")), 2),
            "status": "Zərər / Aşağı Marja" if t.get("low_margin_alert") else (t.get("status") or "normal"),
        }
        for t in trips_raw
    ]

    ds_invoices = [
        {
            "invoice_number": inv.get("invoice_number") or "",
            "direction": "Satış (AR)" if inv.get("direction") == "sales" else "Alış (AP)",
            "counterparty_name": inv.get("counterparty_name") or "",
            "voen": inv.get("voen") or "-",
            "vat_type": inv.get("vat_type") or "0%",
            "total_azn": round(_num(inv.get("total_azn")), 2),
            "outstanding_azn": round(_num(inv.get("outstanding_azn")), 2),
            "eqaime_status": inv.get("eqaime_status") or "-",
            "status": inv.get("status") or "",
        }
        for inv in invoices_raw
    ]

    ar_totals = _as_dict(aging_ar_raw.get("totals"))
    ap_totals = _as_dict(aging_ap_raw.get("totals"))
    bucket_pairs = [("0_30", "0–30 gün"), ("31_60", "31–60 gün"), ("61_90", "61–90 gün"), ("90_plus", "90+ gün")]
    ds_aging = []
    for bk, lbl in bucket_pairs:
        ar_val = round(_num(ar_totals.get(bk)), 2)
        ap_val = round(_num(ap_totals.get(bk)), 2)
        ds_aging.append(
            {
                "bucket": lbl,
                "receivables_azn": ar_val,
                "payables_azn": ap_val,
                "net_position_azn": round(ar_val - ap_val, 2),
            }
        )

    ds_deals = [
        {
            "deal_code": d.get("deal_code") or "",
            "title": d.get("title") or "",
            "account_name": d.get("customer_name") or d.get("account_name") or "",
            "route": f"{d.get('origin', '')} → {d.get('destination', '')}".strip(" →"),
            "stage": d.get("stage") or "",
            "expected_revenue_azn": round(_num(d.get("sell_price_azn") or d.get("expected_revenue_azn")), 2),
            "expected_margin_pct": round(_num(d.get("margin_pct") or d.get("expected_margin_pct")), 2),
            "source_channel": d.get("source_channel") or "direct",
        }
        for d in deals_raw
    ]

    ds_campaigns = [
        {
            "name": c.get("name") or "",
            "platform": c.get("platform") or "",
            "budget_azn": round(_num(c.get("budget_azn")), 2),
            "spent_azn": round(_num(c.get("spent_azn")), 2),
            "leads_count": int(_num(c.get("leads_generated") or c.get("leads_count"))),
            "cpl_azn": round(_num(c.get("cpl_azn")), 2),
            "roi_pct": round(_num(c.get("roi_pct")), 1),
        }
        for c in campaigns_raw
    ]

    ds_employees = [
        {
            "employee_code": e.get("employee_code") or "",
            "full_name": e.get("full_name") or "",
            "department": e.get("department") or "",
            "position": e.get("position") or "",
            "employment_type": e.get("employment_type") or "full_time",
            "base_salary_azn": round(_num(e.get("base_salary_azn")), 2),
            "status": e.get("status") or "active",
        }
        for e in employees_raw
    ]

    ds_payroll = [
        {
            "period": p.get("period_month") or p.get("period") or "",
            "employee_name": p.get("employee_name") or "",
            "gross_azn": round(_num(p.get("gross_taxable_azn") or p.get("gross_salary_azn") or p.get("gross_azn")), 2),
            "income_tax_azn": round(_num(p.get("income_tax_azn")), 2),
            "dsmf_azn": round(_num(p.get("dsmf_employee_azn") or p.get("dsmf_azn")), 2),
            "its_azn": round(_num(p.get("its_employee_azn") or p.get("its_azn")), 2),
            "net_pay_azn": round(_num(p.get("net_payable_azn") or p.get("net_salary_azn") or p.get("net_pay_azn")), 2),
            "status": p.get("status") or "",
        }
        for p in payroll_raw
    ]

    ds_customs = [
        {
            "declaration_number": d.get("declaration_number") or "",
            "regime": d.get("regime") or "",
            "customer_name": d.get("customer_name") or "",
            "hs_code": d.get("hs_code") or "",
            "corridor": d.get("corridor") or "green",
            "customs_value_azn": round(_num(d.get("customs_value_azn")), 2),
            "total_customs_payable_azn": round(_num(d.get("total_customs_payable_azn")), 2),
            "status": d.get("status") or "",
        }
        for d in customs_raw
    ]

    ds_claims_permits = [
        {
            "record_type": "CMR İddia",
            "reference": c.get("claim_number") or "",
            "title": c.get("claim_type") or "",
            "counterparty": c.get("counterparty_name") or "",
            "amount_or_quota": f"{round(_num(c.get('claimed_amount_azn')), 2)} AZN",
            "status": c.get("status") or "",
        }
        for c in claims_raw
    ] + [
        {
            "record_type": p.get("permit_type") or "İcazə",
            "reference": p.get("permit_number") or "",
            "title": p.get("country") or "",
            "counterparty": p.get("assigned_vehicle_plate") or "Ümumi kvota",
            "amount_or_quota": f"{p.get('quota_used', 0)}/{p.get('quota_total', 0)} · {p.get('expiry_date', '-')}",
            "status": p.get("status") or "",
        }
        for p in permits_raw
    ]

    ds_tasks = [
        {
            "task_code": t.get("task_code") or t.get("code") or "",
            "title": t.get("title") or "",
            "department": t.get("category") or t.get("department") or "",
            "assignee_name": t.get("assignee_name") or "-",
            "priority": t.get("priority") or "medium",
            "status": t.get("status") or "",
            "due_date": str(t.get("due_date") or "-")[:10],
        }
        for t in tasks_raw
    ]

    # --- Executive KPIs Summary ---
    total_revenue_azn = round(_num(fin_kpis.get("total_revenue_azn")), 2)
    total_cost_azn = round(_num(fin_kpis.get("total_cost_azn")), 2)
    net_profit_azn = round(_num(fin_kpis.get("net_profit_azn")), 2)
    avg_margin_pct = round((net_profit_azn / total_revenue_azn * 100.0), 2) if total_revenue_azn > 0 else 0.0
    total_bank_cash_azn = round(
        _num(
            fin_treasury.get("total_cash_azn")
            or fin_treasury.get("total_balance_azn")
            or fin_treasury.get("total_cash_and_bank_azn")
            or fin_treasury.get("total_azn")
            or fin_kpis.get("bank_cash_total_azn")
        ),
        2,
    )
    total_ar_azn = round(_num(fin_kpis.get("total_ar_azn") or fin_kpis.get("total_receivables_azn")), 2)
    total_ap_azn = round(_num(fin_kpis.get("total_ap_azn") or fin_kpis.get("total_payables_azn")), 2)
    overdue_ar_azn = round(_num(fin_kpis.get("overdue_ar_azn") or fin_kpis.get("overdue_receivables_azn")), 2)

    total_shipments = int(_num(log_summary.get("total_shipments")) or len(ds_shipments))
    delayed_shipments = sum(1 for s in ds_shipments if _num(s["delay_fee_total"]) > 0)
    total_delay_fees = round(sum(_num(s["delay_fee_total"]) for s in ds_shipments), 2)
    total_extra_expenses_azn = round(sum(_num(e["amount_base"]) for e in ds_expenses), 2)

    crm_pipeline_azn = round(
        _num(
            crm_kpis.get("open_pipeline_azn")
            or crm_kpis.get("pipeline_value_azn")
            or sum(_num(d["expected_revenue_azn"]) for d in ds_deals)
        ),
        2,
    )
    crm_conversion_pct = round(_num(crm_kpis.get("win_rate_pct") or crm_kpis.get("conversion_rate_pct")), 1)
    crm_open_inbox = int(_num(crm_kpis.get("open_social_threads") or crm_kpis.get("open_conversations")))

    hr_headcount = int(_num(hr_kpis.get("active_employees")) or len(ds_employees))
    hr_payroll_gross_azn = round(_num(payroll_d.get("total_gross_azn")), 2)
    hr_payroll_net_azn = round(_num(payroll_d.get("total_net_azn")), 2)

    customs_total = int(_num(legal_kpis.get("customs_declarations_total")) or len(ds_customs))
    customs_red = int(_num(legal_kpis.get("customs_red_corridor")))
    open_claims_azn = round(_num(legal_kpis.get("open_claims_azn")), 2)
    permit_alerts = int(_num(legal_kpis.get("permit_alerts_count")))

    tasks_total = int(_num(tasks_summary.get("total_tasks")) or len(ds_tasks))
    tasks_done = int(_num(tasks_summary.get("completed_tasks")) or sum(1 for t in ds_tasks if t["status"] == "done"))
    tasks_overdue = int(_num(tasks_summary.get("overdue_tasks")))
    tasks_completion_pct = round((tasks_done / tasks_total * 100.0), 1) if tasks_total > 0 else 0.0

    executive_kpis = {
        "total_revenue_azn": total_revenue_azn,
        "total_cost_azn": total_cost_azn,
        "net_profit_azn": net_profit_azn,
        "avg_margin_pct": avg_margin_pct,
        "total_bank_cash_azn": total_bank_cash_azn,
        "total_ar_azn": total_ar_azn,
        "total_ap_azn": total_ap_azn,
        "overdue_ar_azn": overdue_ar_azn,
        "total_shipments": total_shipments,
        "delayed_shipments": delayed_shipments,
        "total_delay_fees": total_delay_fees,
        "total_extra_expenses_azn": total_extra_expenses_azn,
        "total_vehicles": len(ds_vehicles),
        "crm_pipeline_azn": crm_pipeline_azn,
        "crm_conversion_pct": crm_conversion_pct,
        "crm_open_inbox": crm_open_inbox,
        "hr_headcount": hr_headcount,
        "hr_payroll_gross_azn": hr_payroll_gross_azn,
        "hr_payroll_net_azn": hr_payroll_net_azn,
        "hr_doc_alerts": len(hr_doc_alerts),
        "customs_total": customs_total,
        "customs_red_corridor": customs_red,
        "open_claims_azn": open_claims_azn,
        "permit_alerts": permit_alerts,
        "tasks_total": tasks_total,
        "tasks_done": tasks_done,
        "tasks_overdue": tasks_overdue,
        "tasks_completion_pct": tasks_completion_pct,
        "low_margin_trips_count": len(fin_low_margins),
    }

    ds_executive_kpis = [
        {"category": "Maliyyə", "metric": "Ümumi Gəlir (AZN)", "value": f"{total_revenue_azn:,.2f} ₼", "note": f"{len(ds_trips)} reys"},
        {"category": "Maliyyə", "metric": "Ümumi Maya Dəyəri (AZN)", "value": f"{total_cost_azn:,.2f} ₼", "note": "Birbaşa + daşıyıcı"},
        {"category": "Maliyyə", "metric": "Xalis Mənfəət / Marja", "value": f"{net_profit_azn:,.2f} ₼ ({avg_margin_pct}%)", "note": f"{len(fin_low_margins)} aşağı marja xəbərdarlığı"},
        {"category": "Maliyyə", "metric": "Bank & Kassa Qalığı", "value": f"{total_bank_cash_azn:,.2f} ₼", "note": f"AR: {total_ar_azn:,.0f} ₼ / AP: {total_ap_azn:,.0f} ₼"},
        {"category": "Lojistika", "metric": "Cəmi Daşımalar", "value": str(total_shipments), "note": f"{delayed_shipments} gecikmə · {len(ds_vehicles)} TIR"},
        {"category": "Lojistika", "metric": "Əlavə Xərclər Cəmi", "value": f"{total_extra_expenses_azn:,.2f} ₼", "note": f"Deadline cəriməsi: {total_delay_fees:,.2f}"},
        {"category": "CRM", "metric": "Satış Qıfı (Pipeline)", "value": f"{crm_pipeline_azn:,.2f} ₼", "note": f"Konversiya: {crm_conversion_pct}% · {crm_open_inbox} açıq inbox"},
        {"category": "HR", "metric": "Aktiv Heyət & Əməkhaqqı", "value": f"{hr_headcount} nəfər · {hr_payroll_gross_azn:,.2f} ₼", "note": f"Xalis: {hr_payroll_net_azn:,.2f} ₼ · {len(hr_doc_alerts)} sənəd riski"},
        {"category": "Hüquq & Gömrük", "metric": "DGK Bəyannamələr & İddialar", "value": f"{customs_total} bəyannamə · {open_claims_azn:,.2f} ₼ iddia", "note": f"{customs_red} qırmızı dəhliz · {permit_alerts} DOZVOL xəbərdarlığı"},
        {"category": "Tapşırıqlar", "metric": "İcra Faizi", "value": f"{tasks_completion_pct}% ({tasks_done}/{tasks_total})", "note": f"{tasks_overdue} gecikmiş tapşırıq"},
    ]

    # --- Chart Data Series (Recharts-ready) ---
    # 1. Finance Monthly Chart
    chart_finance_monthly = [
        {
            "month": m.get("month") or m.get("label") or "",
            "revenue": round(_num(m.get("revenue_azn") or m.get("revenue")), 2),
            "cost": round(_num(m.get("cost_azn") or m.get("cost")), 2),
            "profit": round(_num(m.get("profit_azn") or m.get("profit")), 2),
        }
        for m in fin_monthly
    ]

    # 2. Trip Profitability Chart
    chart_trip_profitability = [
        {
            "name": t["shipment_code"],
            "revenue": t["revenue_azn"],
            "cost": t["cost_azn"],
            "profit": t["net_profit_azn"],
            "margin_pct": t["margin_pct"],
        }
        for t in ds_trips[:10]
    ]

    # 3. Logistics Transport Modes
    mode_labels = {"road": "Avto (TIR)", "sea": "Dəniz", "air": "Hava", "rail": "Dəmiryol", "multimodal": "Multimodal"}
    by_mode_raw = log_stats_d.get("by_mode") or []
    if isinstance(by_mode_raw, dict):
        chart_logistics_modes = [
            {"name": mode_labels.get(k, k), "count": int(_num(v.get("count") if isinstance(v, dict) else v)), "value": round(_num(v.get("revenue_base") if isinstance(v, dict) else v), 2)}
            for k, v in by_mode_raw.items()
        ]
    elif isinstance(by_mode_raw, list) and by_mode_raw:
        chart_logistics_modes = [
            {
                "name": mode_labels.get(str(m.get("mode") or m.get("transport_mode") or ""), str(m.get("mode") or m.get("label") or "Digər")),
                "count": int(_num(m.get("count") or m.get("shipments_count"))),
                "value": round(_num(m.get("total_freight_base") or m.get("revenue_base") or m.get("count")), 2),
            }
            for m in by_mode_raw
        ]
    else:
        mode_acc: dict[str, int] = {}
        for s in ds_shipments:
            lbl = mode_labels.get(s["transport_mode"], s["transport_mode"])
            mode_acc[lbl] = mode_acc.get(lbl, 0) + 1
        chart_logistics_modes = [{"name": k, "count": v, "value": v} for k, v in mode_acc.items()]

    # 4. Expense Categories Chart
    by_exp_raw = log_stats_d.get("by_expense_category") or []
    if isinstance(by_exp_raw, list) and by_exp_raw:
        chart_expense_categories = [
            {
                "name": e.get("category") or e.get("name") or "Digər",
                "amount": round(_num(e.get("total_base") or e.get("total_azn") or e.get("amount")), 2),
                "count": int(_num(e.get("count"))),
            }
            for e in by_exp_raw
        ]
    else:
        exp_acc: dict[str, float] = {}
        for e in ds_expenses:
            exp_acc[e["category"]] = exp_acc.get(e["category"], 0.0) + _num(e["amount_base"])
        chart_expense_categories = [{"name": k, "amount": round(v, 2), "count": 1} for k, v in exp_acc.items()]

    # 5. CRM Funnel & Channels
    stage_labels = {
        "new_lead": "Yeni Lead",
        "qualified": "Kvalifikasiya",
        "quoted": "Təklif",
        "negotiation": "Danışıqlar",
        "won": "Qazanıldı",
        "lost": "İtirildi",
    }
    chart_crm_funnel = [
        {
            "name": f.get("label") or stage_labels.get(str(f.get("stage")), str(f.get("stage"))),
            "count": int(_num(f.get("count"))),
            "value": round(_num(f.get("value_azn") or f.get("total_azn")), 2),
        }
        for f in crm_funnel
    ]
    chart_crm_channels = [
        {
            "name": str(c.get("channel") or c.get("platform") or "Digər").capitalize(),
            "count": int(_num(c.get("count") or c.get("conversations"))),
        }
        for c in crm_channels
    ]

    # 6. HR Departments Chart
    dept_payroll: dict[str, float] = {}
    for emp in ds_employees:
        dept_payroll[emp["department"]] = dept_payroll.get(emp["department"], 0.0) + _num(emp["base_salary_azn"])
    if hr_by_dept:
        chart_hr_departments = [
            {
                "name": d.get("department") or "Digər",
                "headcount": int(_num(d.get("count"))),
                "salary_azn": round(dept_payroll.get(d.get("department") or "", 0.0), 2),
            }
            for d in hr_by_dept
        ]
    else:
        dept_counts: dict[str, int] = {}
        for emp in ds_employees:
            dept_counts[emp["department"]] = dept_counts.get(emp["department"], 0) + 1
        chart_hr_departments = [
            {"name": k, "headcount": v, "salary_azn": round(dept_payroll.get(k, 0.0), 2)}
            for k, v in dept_counts.items()
        ]

    # 7. Legal Customs Regimes & Tasks Statuses
    regime_counts: dict[str, dict[str, float]] = {}
    for d in ds_customs:
        r = d["regime"] or "Digər"
        entry = regime_counts.setdefault(r, {"count": 0, "payable_azn": 0.0})
        entry["count"] += 1
        entry["payable_azn"] += _num(d["total_customs_payable_azn"])
    chart_customs_regimes = [
        {"name": k, "count": int(v["count"]), "payable_azn": round(v["payable_azn"], 2)}
        for k, v in regime_counts.items()
    ]

    task_status_labels = {
        "backlog": "Gözləyir",
        "todo": "Ediləcək",
        "in_progress": "İcrada",
        "review": "Yoxlamada",
        "done": "Tamamlandı",
    }
    task_status_acc: dict[str, int] = {}
    for t in ds_tasks:
        lbl = task_status_labels.get(t["status"], t["status"] or "Digər")
        task_status_acc[lbl] = task_status_acc.get(lbl, 0) + 1
    chart_tasks_status = [{"name": k, "count": v} for k, v in task_status_acc.items()]

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "service_status": service_status,
        "connected_services": connected_services,
        "executive_kpis": executive_kpis,
        "charts": {
            "finance_monthly": chart_finance_monthly,
            "trip_profitability": chart_trip_profitability,
            "logistics_modes": chart_logistics_modes,
            "expense_categories": chart_expense_categories,
            "arap_aging": ds_aging,
            "crm_funnel": chart_crm_funnel,
            "crm_channels": chart_crm_channels,
            "hr_departments": chart_hr_departments,
            "customs_regimes": chart_customs_regimes,
            "tasks_status": chart_tasks_status,
        },
        "datasets": {
            "executive_kpis": ds_executive_kpis,
            "logistics_shipments": ds_shipments,
            "logistics_expenses": ds_expenses,
            "logistics_vehicles": ds_vehicles,
            "finance_trips": ds_trips,
            "finance_invoices": ds_invoices,
            "finance_aging": ds_aging,
            "crm_deals": ds_deals,
            "crm_campaigns": ds_campaigns,
            "hr_employees": ds_employees,
            "hr_payroll": ds_payroll,
            "legal_customs": ds_customs,
            "legal_claims_permits": ds_claims_permits,
            "tasks_items": ds_tasks,
        },
    }
