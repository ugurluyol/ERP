from __future__ import annotations

# ============================================================================
# 1. WIDGET CATALOG — Everything the user can toggle/reorder/resize on Main Screen
# ============================================================================
WIDGET_CATALOG: list[dict] = [
    # --- KPI Strips ---
    {
        "widget_key": "kpi_executive",
        "title": "Rəhbərlik Ümumi KPI-ları (Bütün Servislər)",
        "description": "Ümumi gəlir, xalis mənfəət, marja %, aktiv daşımalar, CRM qıfı, bank qalığı, heyət və gömrük xülasəsi.",
        "category": "kpi",
        "service": "overview",
        "default_width": "full",
    },
    {
        "widget_key": "kpi_risk_alerts",
        "title": "Risk & Xəbərdarlıq İndikatorları",
        "description": "Aşağı marjalı reyslər, vaxtı keçmiş borclar, gecikən deadline-lar, qırmızı gömrük dəhlizi, sürücü sənəd və DOZVOL riskləri.",
        "category": "kpi",
        "service": "overview",
        "default_width": "full",
    },
    # --- Interactive Charts (Recharts) ---
    {
        "widget_key": "chart_finance_monthly",
        "title": "Aylıq Maliyyə Dinamikası (Gəlir, Xərc, Mənfəət)",
        "description": "Aylar üzrə gəlir, xərc və xalis mənfəət trendinin müqayisəli qrafiki (AZN).",
        "category": "chart",
        "service": "finance",
        "default_width": "half",
    },
    {
        "widget_key": "chart_trip_profitability",
        "title": "Reys Rentabelliyi (Gəlir vs Maya Dəyəri və Marja %)",
        "description": "Hər reysin AZN gəliri, maya dəyəri və rentabellik faizi üzrə müqayisə qrafiki.",
        "category": "chart",
        "service": "finance",
        "default_width": "half",
    },
    {
        "widget_key": "chart_logistics_modes",
        "title": "Daşıma Növləri üzrə Paylanma (Avto / Dəniz / Hava / Dəmiryol)",
        "description": "Lojistika sifarişlərinin və gəlirinin daşıma növlərinə görə dairəvi qrafiki.",
        "category": "chart",
        "service": "logistics",
        "default_width": "half",
    },
    {
        "widget_key": "chart_expense_categories",
        "title": "Əlavə Xərc Kateqoriyaları Analizi",
        "description": "Yol, gömrük, terminal, boşdayanma və digər əlavə xərclərin kateqoriya bölgüsü.",
        "category": "chart",
        "service": "logistics",
        "default_width": "half",
    },
    {
        "widget_key": "chart_arap_aging",
        "title": "Debitor / Kreditor Gecikmə Yaşı (Aging 0–90+ gün)",
        "description": "0–30, 31–60, 61–90 və 90+ gün intervalları üzrə debitor və kreditor borc strukturu.",
        "category": "chart",
        "service": "finance",
        "default_width": "half",
    },
    {
        "widget_key": "chart_crm_funnel_channels",
        "title": "CRM Satış Qıfı & Sosial Media Kanalları",
        "description": "Mərhələlər üzrə satış qıfı dəyəri və sosial media kanallarından gələn müraciətlər.",
        "category": "chart",
        "service": "crm",
        "default_width": "half",
    },
    {
        "widget_key": "chart_hr_departments",
        "title": "HR · Şöbələr üzrə Heyət və Əməkhaqqı Paylanması",
        "description": "Şöbələr üzrə əməkdaş sayı və ümumi əməkhaqqı fondu (AZN).",
        "category": "chart",
        "service": "hr",
        "default_width": "half",
    },
    {
        "widget_key": "chart_legal_customs_tasks",
        "title": "Gömrük Rejimləri (DGK) & Tapşırıq İcra Statusları",
        "description": "IM-40/EX-10/TR-80 gömrük bəyannamələri və tapşırıq statuslarının paylanması.",
        "category": "chart",
        "service": "legal",
        "default_width": "half",
    },
    # --- Detailed Data Tables ---
    {
        "widget_key": "table_finance_trips",
        "title": "Cədvəl: Reys Rentabelliyi (Trip P&L)",
        "description": "Bütün reyslərin gəlir, xərc, xalis mənfəət, marja % və risk statusu.",
        "category": "table",
        "service": "finance",
        "default_width": "full",
    },
    {
        "widget_key": "table_logistics_shipments",
        "title": "Cədvəl: Lojistika Daşımaları & Deadline Cərimələri",
        "description": "Müştəri, marşrut, daşıma növü, frakt, əlavə xərclər və gecikmə ödənişləri.",
        "category": "table",
        "service": "logistics",
        "default_width": "full",
    },
    {
        "widget_key": "table_finance_invoices",
        "title": "Cədvəl: Fakturalar & e-Qaimə Statusları",
        "description": "Satış/alış fakturaları, VÖEN, ƏDV dərəcəsi, AZN yekunu və ödəniş qalığı.",
        "category": "table",
        "service": "finance",
        "default_width": "full",
    },
    {
        "widget_key": "table_crm_deals_campaigns",
        "title": "Cədvəl: CRM Satış İmkanları & Sosial Kampaniyalar",
        "description": "Aktiv satış sövdələşmələri, marja proqnozu və kampaniya ROI / CPL nəticələri.",
        "category": "table",
        "service": "crm",
        "default_width": "full",
    },
    {
        "widget_key": "table_hr_payroll",
        "title": "Cədvəl: HR Heyət & Əməkhaqqı Hesabatı",
        "description": "Əməkdaşlar, şöbələr, Gross/Net əməkhaqqı, DSMF/İTS/Gəlir vergisi tutulmaları.",
        "category": "table",
        "service": "hr",
        "default_width": "full",
    },
    {
        "widget_key": "table_legal_customs",
        "title": "Cədvəl: Gömrük Bəyannamələri (DGK), CMR İddialar & DOZVOL",
        "description": "DGK bəyannamələri, XİF MN kodu, rüsum + ƏDV (AZN), dəhliz və statuslar.",
        "category": "table",
        "service": "legal",
        "default_width": "full",
    },
    {
        "widget_key": "table_tasks_performance",
        "title": "Cədvəl: Tapşırıqlar & Komanda İcra Performansı",
        "description": "Əməkdaş və şöbə üzrə açıq, tamamlanmış və gecikmiş tapşırıqlar.",
        "category": "table",
        "service": "tasks",
        "default_width": "full",
    },
]

WIDGET_BY_KEY = {w["widget_key"]: w for w in WIDGET_CATALOG}


def _build_layout_items(visible_keys: list[str], overrides: dict[str, str] | None = None) -> list[dict]:
    """Produces a complete ordered list covering ALL catalog widgets so users can toggle any on/off."""
    overrides = overrides or {}
    items: list[dict] = []
    idx = 1
    seen: set[str] = set()
    for key in visible_keys:
        if key in WIDGET_BY_KEY and key not in seen:
            w = WIDGET_BY_KEY[key]
            items.append(
                {
                    "widget_key": key,
                    "visible": True,
                    "width": overrides.get(key, w["default_width"]),
                    "order_index": idx,
                }
            )
            seen.add(key)
            idx += 1
    for w in WIDGET_CATALOG:
        key = w["widget_key"]
        if key not in seen:
            items.append(
                {
                    "widget_key": key,
                    "visible": False,
                    "width": overrides.get(key, w["default_width"]),
                    "order_index": idx,
                }
            )
            idx += 1
    return items


DEFAULT_LAYOUT_PRESETS: list[dict] = [
    {
        "name": "Rəhbərlik Ümumi Şablonu (CEO)",
        "description": "Bütün 6 servisin əsas KPI-ları, maliyyə/lojistika/CRM/HR/gömrük qrafikləri və əsas analitik cədvəllər.",
        "is_active": True,
        "widgets_config": _build_layout_items(
            [
                "kpi_executive",
                "kpi_risk_alerts",
                "chart_finance_monthly",
                "chart_trip_profitability",
                "chart_logistics_modes",
                "chart_crm_funnel_channels",
                "chart_arap_aging",
                "chart_hr_departments",
                "chart_legal_customs_tasks",
                "chart_expense_categories",
                "table_finance_trips",
                "table_logistics_shipments",
                "table_legal_customs",
            ]
        ),
    },
    {
        "name": "Maliyyə & Rentabellik Şablonu (CFO)",
        "description": "Maliyyə direktoru üçün aylıq P&L, reys marjaları, AR/AP aging, fakturalar və əməkhaqqı fondu.",
        "is_active": False,
        "widgets_config": _build_layout_items(
            [
                "kpi_executive",
                "kpi_risk_alerts",
                "chart_finance_monthly",
                "chart_trip_profitability",
                "chart_arap_aging",
                "chart_expense_categories",
                "table_finance_trips",
                "table_finance_invoices",
                "table_hr_payroll",
            ]
        ),
    },
    {
        "name": "Lojistika, Gömrük & Əməliyyat (COO)",
        "description": "Daşıma növləri, əlavə xərclər, deadline cərimələri, DGK bəyannamələri və tapşırıq performansı.",
        "is_active": False,
        "widgets_config": _build_layout_items(
            [
                "kpi_executive",
                "kpi_risk_alerts",
                "chart_logistics_modes",
                "chart_expense_categories",
                "chart_legal_customs_tasks",
                "chart_trip_profitability",
                "table_logistics_shipments",
                "table_legal_customs",
                "table_tasks_performance",
            ]
        ),
    },
    {
        "name": "Satış, CRM & İnsan Resursları Şablonu",
        "description": "Satış qıfı, sosial media kampaniyaları, şöbələr üzrə HR heyət və əməkhaqqı analizi.",
        "is_active": False,
        "widgets_config": _build_layout_items(
            [
                "kpi_executive",
                "chart_crm_funnel_channels",
                "chart_hr_departments",
                "table_crm_deals_campaigns",
                "table_hr_payroll",
                "table_tasks_performance",
            ]
        ),
    },
]


# ============================================================================
# 2. SELECTIVE EXPORT DATASET CATALOG (Excel & PDF — pick datasets + columns!)
# ============================================================================
EXPORT_DATASET_CATALOG: list[dict] = [
    {
        "dataset_key": "executive_kpis",
        "label": "Rəhbərlik Ümumi KPI Göstəriciləri",
        "service": "overview",
        "service_label": "Ümumi",
        "sheet_name": "Umumi KPI",
        "columns": [
            {"key": "category", "label": "Bölmə"},
            {"key": "metric", "label": "Göstərici"},
            {"key": "value", "label": "Dəyər"},
            {"key": "note", "label": "Qeyd"},
        ],
    },
    {
        "dataset_key": "logistics_shipments",
        "label": "Lojistika · Daşımalar & Deadline Cərimələri",
        "service": "logistics",
        "service_label": "Lojistika",
        "sheet_name": "Dasimalar",
        "columns": [
            {"key": "reference_code", "label": "Sifariş Kodu"},
            {"key": "customer_name", "label": "Müştəri"},
            {"key": "origin", "label": "Başlanğıc"},
            {"key": "destination", "label": "Təyinat"},
            {"key": "transport_mode", "label": "Daşıma Növü"},
            {"key": "status", "label": "Status"},
            {"key": "freight_price", "label": "Frakt"},
            {"key": "currency", "label": "Valyuta"},
            {"key": "extra_expenses_total", "label": "Əlavə Xərc"},
            {"key": "delay_fee_total", "label": "Deadline Cəriməsi"},
        ],
    },
    {
        "dataset_key": "logistics_expenses",
        "label": "Lojistika · Əlavə Xərclər Reyestri",
        "service": "logistics",
        "service_label": "Lojistika",
        "sheet_name": "Elave Xercler",
        "columns": [
            {"key": "shipment_code", "label": "Sifariş"},
            {"key": "category", "label": "Kateqoriya"},
            {"key": "description", "label": "Təsvir"},
            {"key": "amount", "label": "Məbləğ"},
            {"key": "currency", "label": "Valyuta"},
            {"key": "amount_base", "label": "Əsas Valyuta (AZN)"},
        ],
    },
    {
        "dataset_key": "logistics_vehicles",
        "label": "Lojistika · Nəqliyyat Vasitələri (TIR)",
        "service": "logistics",
        "service_label": "Lojistika",
        "sheet_name": "Neqliyyat",
        "columns": [
            {"key": "plate_number", "label": "Dövlət Nömrəsi"},
            {"key": "brand", "label": "Marka"},
            {"key": "model", "label": "Model"},
            {"key": "vehicle_type", "label": "Növ"},
            {"key": "max_weight_kg", "label": "Yük Həcmi (kq)"},
            {"key": "driver_name", "label": "Sürücü"},
            {"key": "status", "label": "Status"},
        ],
    },
    {
        "dataset_key": "finance_trips",
        "label": "Maliyyə · Reys Rentabelliyi (Trip P&L)",
        "service": "finance",
        "service_label": "Maliyyə",
        "sheet_name": "Reys P&L",
        "columns": [
            {"key": "shipment_code", "label": "Reys Kodu"},
            {"key": "customer_name", "label": "Müştəri"},
            {"key": "route", "label": "Marşrut"},
            {"key": "currency", "label": "Valyuta"},
            {"key": "revenue_azn", "label": "Gəlir (AZN)"},
            {"key": "cost_azn", "label": "Maya Dəyəri (AZN)"},
            {"key": "net_profit_azn", "label": "Xalis Mənfəət (AZN)"},
            {"key": "margin_pct", "label": "Marja (%)"},
            {"key": "status", "label": "Status"},
        ],
    },
    {
        "dataset_key": "finance_invoices",
        "label": "Maliyyə · Fakturalar & e-Qaimə",
        "service": "finance",
        "service_label": "Maliyyə",
        "sheet_name": "Fakturalar",
        "columns": [
            {"key": "invoice_number", "label": "Faktura №"},
            {"key": "direction", "label": "İstiqamət"},
            {"key": "counterparty_name", "label": "Kontragent"},
            {"key": "voen", "label": "VÖEN"},
            {"key": "vat_type", "label": "ƏDV"},
            {"key": "total_azn", "label": "Cəmi (AZN)"},
            {"key": "outstanding_azn", "label": "Qalıq (AZN)"},
            {"key": "eqaime_status", "label": "e-Qaimə Status"},
            {"key": "status", "label": "Status"},
        ],
    },
    {
        "dataset_key": "finance_aging",
        "label": "Maliyyə · Debitor / Kreditor Gecikmə Yaşı (Aging)",
        "service": "finance",
        "service_label": "Maliyyə",
        "sheet_name": "AR AP Aging",
        "columns": [
            {"key": "bucket", "label": "Gecikmə Aralığı"},
            {"key": "receivables_azn", "label": "Debitor (AZN)"},
            {"key": "payables_azn", "label": "Kreditor (AZN)"},
            {"key": "net_position_azn", "label": "Xalis Fərq (AZN)"},
        ],
    },
    {
        "dataset_key": "crm_deals",
        "label": "CRM · Satış Qıfı (Deals Pipeline)",
        "service": "crm",
        "service_label": "CRM",
        "sheet_name": "CRM Satis",
        "columns": [
            {"key": "deal_code", "label": "Kod"},
            {"key": "title", "label": "Sövdələşmə"},
            {"key": "account_name", "label": "Müştəri"},
            {"key": "route", "label": "Marşrut"},
            {"key": "stage", "label": "Mərhələ"},
            {"key": "expected_revenue_azn", "label": "Gəlir Proqnozu (AZN)"},
            {"key": "expected_margin_pct", "label": "Marja (%)"},
            {"key": "source_channel", "label": "Kanal"},
        ],
    },
    {
        "dataset_key": "crm_campaigns",
        "label": "CRM · Sosial Media Kampaniyaları (ROI / CPL)",
        "service": "crm",
        "service_label": "CRM",
        "sheet_name": "Sosial Kampaniya",
        "columns": [
            {"key": "name", "label": "Kampaniya"},
            {"key": "platform", "label": "Platforma"},
            {"key": "budget_azn", "label": "Büdcə (AZN)"},
            {"key": "spent_azn", "label": "Xərclənən (AZN)"},
            {"key": "leads_count", "label": "Lead Sayı"},
            {"key": "cpl_azn", "label": "CPL (AZN)"},
            {"key": "roi_pct", "label": "ROI (%)"},
        ],
    },
    {
        "dataset_key": "hr_employees",
        "label": "HR · Əməkdaşlar & Şöbə Strukturu",
        "service": "hr",
        "service_label": "HR",
        "sheet_name": "HR Emekdaslar",
        "columns": [
            {"key": "employee_code", "label": "Kod"},
            {"key": "full_name", "label": "Ad Soyad"},
            {"key": "department", "label": "Şöbə"},
            {"key": "position", "label": "Vəzifə"},
            {"key": "employment_type", "label": "İş Rejimi"},
            {"key": "base_salary_azn", "label": "Əsas Maaş (AZN)"},
            {"key": "status", "label": "Status"},
        ],
    },
    {
        "dataset_key": "hr_payroll",
        "label": "HR · Əməkhaqqı & AR Vergi Hesabatı",
        "service": "hr",
        "service_label": "HR",
        "sheet_name": "HR Emekhaqqi",
        "columns": [
            {"key": "period", "label": "Dövr"},
            {"key": "employee_name", "label": "Əməkdaş"},
            {"key": "gross_azn", "label": "Gross (AZN)"},
            {"key": "income_tax_azn", "label": "Gəlir Vergisi"},
            {"key": "dsmf_azn", "label": "DSMF"},
            {"key": "its_azn", "label": "İTS"},
            {"key": "net_pay_azn", "label": "Xalis Ödəniş (AZN)"},
            {"key": "status", "label": "Status"},
        ],
    },
    {
        "dataset_key": "legal_customs",
        "label": "Hüquq · Gömrük Bəyannamələri (DGK)",
        "service": "legal",
        "service_label": "Hüquq",
        "sheet_name": "Gomruk DGK",
        "columns": [
            {"key": "declaration_number", "label": "Bəyannamə №"},
            {"key": "regime", "label": "Rejim"},
            {"key": "customer_name", "label": "Müştəri"},
            {"key": "hs_code", "label": "XİF MN"},
            {"key": "corridor", "label": "Dəhliz"},
            {"key": "customs_value_azn", "label": "Gömrük Dəyəri (AZN)"},
            {"key": "total_customs_payable_azn", "label": "Rüsum + ƏDV (AZN)"},
            {"key": "status", "label": "Status"},
        ],
    },
    {
        "dataset_key": "legal_claims_permits",
        "label": "Hüquq · CMR İddiaları & DOZVOL İcazələri",
        "service": "legal",
        "service_label": "Hüquq",
        "sheet_name": "Iddia ve DOZVOL",
        "columns": [
            {"key": "record_type", "label": "Növ"},
            {"key": "reference", "label": "Kod / Nömrə"},
            {"key": "title", "label": "Təsvir / Ölkə"},
            {"key": "counterparty", "label": "Tərəf / Nəqliyyat"},
            {"key": "amount_or_quota", "label": "Məbləğ / Kvota"},
            {"key": "status", "label": "Status"},
        ],
    },
    {
        "dataset_key": "tasks_items",
        "label": "Tapşırıqlar · Əməliyyat & Komanda İcrası",
        "service": "tasks",
        "service_label": "Tapşırıqlar",
        "sheet_name": "Tapsiriqlar",
        "columns": [
            {"key": "task_code", "label": "Kod"},
            {"key": "title", "label": "Tapşırıq"},
            {"key": "department", "label": "Şöbə"},
            {"key": "assignee_name", "label": "İcraçı"},
            {"key": "priority", "label": "Prioritet"},
            {"key": "status", "label": "Status"},
            {"key": "due_date", "label": "Son Tarix"},
        ],
    },
]

EXPORT_DATASET_BY_KEY = {d["dataset_key"]: d for d in EXPORT_DATASET_CATALOG}
