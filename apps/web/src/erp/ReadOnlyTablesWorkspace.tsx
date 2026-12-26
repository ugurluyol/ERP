"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Database, Download, Eye, Link2, Paperclip, RefreshCw, Search, Table2 } from "lucide-react";
import { apiFetch, resolveDocumentMediaUrl, trackAuditEvent } from "@/lib/api";
import {
  SchemaManageButton,
  type ServiceId,
  useDynamicColumns,
} from "@/components/data-grid/UniversalDynamicColumns";
import { getTargetLabelById } from "@/components/data-grid/DynamicFormTargets";
import { ErpLinkButton, type ErpNavTarget } from "@/erp/ErpNavigationContext";

export interface ReadOnlyTableDef {
  id: string;
  label: string;
  permission: string;
  service: ServiceId;
  entityType: string;
  endpoint: string;
  extractRows: (data: any) => any[];
  columns: Array<{ key: string; label: string }>;
  /** Related task page ID so user can jump there for editing (if permitted) */
  taskPageId?: string;
  taskPageLabel?: string;
  writePermissions?: string[];
  extraLinks?: Array<{ label: string; target: ErpNavTarget }>;
}

export const READ_ONLY_TABLES: ReadOnlyTableDef[] = [
  {
    id: "trips",
    label: "Reyslər Cədvəli",
    permission: "tables.trips.view",
    service: "logistics",
    entityType: "road_trips",
    endpoint: "/api/v1/road/tables/trips",
    extractRows: (d) => d?.rows || [],
    columns: [
      { key: "id", label: "Reys №" },
      { key: "client", label: "Müştəri" },
      { key: "route", label: "Marşrut" },
      { key: "stage", label: "Mərhələ" },
      { key: "truck", label: "Maşın" },
      { key: "driver", label: "Sürücü" },
      { key: "load_date", label: "Yükləmə tarixi" },
      { key: "price", label: "Qiymət" },
      { key: "costs", label: "Xərc" },
      { key: "net_profit", label: "Xalis mənfəət" },
      { key: "currency", label: "Valyuta" },
    ],
    taskPageId: "road_trips",
    taskPageLabel: "Reysləri İdarə Etmək",
    writePermissions: ["logistics.trip.manage", "logistics.trip.create"],
    extraLinks: [
      { label: "+ Yeni Reys", target: { area: "work", tab: "road_new" } },
      { label: "Reys P&L", target: { area: "work", tab: "fin_trips" } },
      { label: "Əlavə Xərclər", target: { area: "work", tab: "log_expenses" } },
      { label: "Sənədlər", target: { area: "tables", tab: "documents_vault" } },
    ],
  },
  {
    id: "fleet",
    label: "Avtopark & Sürücülər",
    permission: "tables.fleet.view",
    service: "logistics",
    entityType: "road_fleet",
    endpoint: "/api/v1/road/tables/fleet",
    extractRows: (d) => d?.rows || [],
    columns: [
      { key: "type", label: "Növ" },
      { key: "plate", label: "Qeydiyyat №" },
      { key: "brand_model", label: "Marka / Əlaqə" },
      { key: "ownership", label: "Mülkiyyət / Daşıyıcı" },
      { key: "driver", label: "Sürücü" },
      { key: "trailer", label: "Qoşqu / Dartıcı" },
      { key: "status", label: "Status" },
    ],
    taskPageId: "road_fleet",
    taskPageLabel: "Avtoparkı İdarə Etmək",
    writePermissions: ["logistics.fleet.manage"],
    extraLinks: [
      { label: "Sürücü Sənədləri (HR)", target: { area: "work", tab: "hr_docs", slide: "driver_docs" } },
      { label: "Telegram Çatı", target: { area: "work", tab: "telegram_drivers_chat" } },
    ],
  },
  {
    id: "tir",
    label: "TIR Carnet Cədvəli",
    permission: "tables.tir.view",
    service: "logistics",
    entityType: "road_tir",
    endpoint: "/api/v1/road/tables/tir",
    extractRows: (d) => d?.rows || [],
    columns: [
      { key: "number", label: "TIR №" },
      { key: "sheets", label: "Vərəq" },
      { key: "trip_id", label: "Reys" },
      { key: "truck", label: "Maşın" },
      { key: "driver", label: "Sürücü" },
      { key: "valid_until", label: "Etibarlılıq" },
      { key: "status", label: "Status" },
    ],
    taskPageId: "road_tir",
    taskPageLabel: "TIR Carnet İdarəetməsi",
    writePermissions: ["logistics.tir.manage"],
    extraLinks: [
      { label: "DOZVOL & İcazələr", target: { area: "work", tab: "legal_docs" } },
      { label: "Gömrük (DGK)", target: { area: "work", tab: "legal_customs" } },
    ],
  },
  {
    id: "permits",
    label: "DOZVOL & İcazə Blankları",
    permission: "tables.permits.view",
    service: "logistics",
    entityType: "road_permits",
    endpoint: "/api/v1/road/tables/permits",
    extractRows: (d) => d?.rows || [],
    columns: [
      { key: "country_code", label: "Ölkə" },
      { key: "permit_type", label: "Növ" },
      { key: "permit_no", label: "Blank №" },
      { key: "valid_until", label: "Etibarlıdır" },
      { key: "status", label: "Status" },
      { key: "trip_code", label: "Reys" },
      { key: "truck_plate", label: "Maşın" },
    ],
    taskPageId: "road_tir",
    taskPageLabel: "TIR & DOZVOL İdarəetməsi",
    writePermissions: ["logistics.tir.manage"],
    extraLinks: [
      { label: "Hüquq DOZVOL", target: { area: "work", tab: "legal_docs" } },
    ],
  },
  {
    id: "routes",
    label: "Marşrutlar & Tariflər",
    permission: "tables.routes.view",
    service: "logistics",
    entityType: "road_routes",
    endpoint: "/api/v1/road/tables/routes",
    extractRows: (d) => d?.rows || [],
    columns: [
      { key: "source", label: "Mənbə" },
      { key: "route", label: "Marşrut" },
      { key: "distance_km", label: "Məsafə (km)" },
      { key: "est_days", label: "Gün" },
      { key: "border_crossings", label: "Sərhəd" },
      { key: "tolls_ferry_usd", label: "Yol/Bərə (USD)" },
      { key: "driver_pay_usd", label: "Sürücü haqqı (USD)" },
      { key: "carrier_rate", label: "Daşıyıcı tarifi" },
    ],
    taskPageId: "road_refs",
    taskPageLabel: "Logistika Soraqçaları",
    writePermissions: ["logistics.refs.manage", "logistics.rates.manage"],
    extraLinks: [
      { label: "Tariflər & Xərclər", target: { area: "work", tab: "log_expenses" } },
    ],
  },
  {
    id: "wms",
    label: "Anbar (WMS) Cədvəli",
    permission: "tables.wms.view",
    service: "logistics",
    entityType: "wms_items",
    endpoint: "/api/v1/logistics/wms",
    extractRows: (d) => d?.items || d?.rows || (Array.isArray(d) ? d : []),
    columns: [
      { key: "receipt_code", label: "Qəbul №" },
      { key: "customer_name", label: "Müştəri" },
      { key: "cargo_description", label: "Yük" },
      { key: "warehouse_zone", label: "Zona" },
      { key: "volume_cbm", label: "Həcm (m³)" },
      { key: "weight_kg", label: "Çəki (kq)" },
      { key: "status", label: "Status" },
    ],
    taskPageId: "log_wms",
    taskPageLabel: "Anbar (WMS) İdarəetməsi",
    writePermissions: ["logistics.wms.receive", "logistics.wms.dispatch"],
  },
  {
    id: "expenses",
    label: "Əlavə Xərclər Cədvəli",
    permission: "tables.expenses.view",
    service: "logistics",
    entityType: "expenses",
    endpoint: "/api/v1/road/tables/expenses",
    extractRows: (d) => d?.rows || d?.expenses || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "shipment_code", label: "Daşıma №" },
      { key: "category", label: "Kateqoriya" },
      { key: "description", label: "Təsvir" },
      { key: "amount", label: "Məbləğ" },
      { key: "currency", label: "Valyuta" },
      { key: "billable_to_customer", label: "Müştəriyə yazılır" },
      { key: "expense_date", label: "Tarix" },
    ],
    taskPageId: "log_expenses",
    taskPageLabel: "Əlavə Xərclər",
    writePermissions: ["logistics.expenses.manage"],
  },
  {
    id: "invoices",
    label: "Fakturalar & e-Qaimələr",
    permission: "tables.invoices.view",
    service: "finance",
    entityType: "finance_invoices",
    endpoint: "/api/v1/finance/invoices",
    extractRows: (d) => d?.invoices || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "invoice_number", label: "Faktura №" },
      { key: "counterparty_name", label: "Kontragent" },
      { key: "direction", label: "İstiqamət" },
      { key: "total_amount", label: "Məbləğ" },
      { key: "currency", label: "Valyuta" },
      { key: "vat_rate", label: "ƏDV %" },
      { key: "status", label: "Status" },
      { key: "due_date", label: "Ödəniş tarixi" },
    ],
    taskPageId: "fin_invoices",
    taskPageLabel: "Faktura & e-Qaimə Yazmaq",
    writePermissions: ["finance.invoice.create", "finance.invoice.mark_paid"],
    extraLinks: [
      { label: "Debitor / Kreditor", target: { area: "work", tab: "fin_arap" } },
      { label: "Reys P&L", target: { area: "work", tab: "fin_trips" } },
    ],
  },
  {
    id: "employees",
    label: "Əməkdaşlar Cədvəli",
    permission: "tables.employees.view",
    service: "hr",
    entityType: "hr_employees",
    endpoint: "/api/v1/hr/employees",
    extractRows: (d) => d?.employees || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "employee_code", label: "Kod" },
      { key: "full_name", label: "Ad Soyad" },
      { key: "department", label: "Şöbə" },
      { key: "position", label: "Vəzifə" },
      { key: "phone", label: "Telefon" },
      { key: "employment_type", label: "Növ" },
      { key: "status", label: "Status" },
    ],
    taskPageId: "hr_hiring",
    taskPageLabel: "İşə Qəbul & Kadr İdarəetməsi",
    writePermissions: ["hr.employee.hire", "hr.employee.edit", "hr.employee.terminate"],
    extraLinks: [
      { label: "Maaş Hesablama", target: { area: "work", tab: "hr_payroll" } },
      { label: "Sistem Hesabları", target: { area: "admin", tab: "accounts" } },
    ],
  },
  {
    id: "payroll",
    label: "Maaşlar Cədvəli",
    permission: "tables.payroll.view",
    service: "hr",
    entityType: "hr_payroll",
    endpoint: "/api/v1/hr/payroll",
    extractRows: (d) => d?.records || d?.runs || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "period", label: "Dövr" },
      { key: "employee_name", label: "Əməkdaş" },
      { key: "gross_salary", label: "Gross" },
      { key: "bonuses", label: "Bonus" },
      { key: "deductions", label: "Tutulma" },
      { key: "net_salary", label: "Net Maaş" },
      { key: "currency", label: "Valyuta" },
      { key: "status", label: "Status" },
    ],
    taskPageId: "hr_payroll",
    taskPageLabel: "Maaş Hesablama & Köçürmə",
    writePermissions: ["hr.payroll.calculate", "hr.payroll.transfer"],
    extraLinks: [
      { label: "Bank & Kassa", target: { area: "work", tab: "fin_treasury", slide: "treasury" } },
    ],
  },
  {
    id: "clients",
    label: "Müştərilər Cədvəli (VÖEN)",
    permission: "tables.clients.view",
    service: "crm",
    entityType: "crm_accounts",
    endpoint: "/api/v1/crm/accounts",
    extractRows: (d) => d?.accounts || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "company_name", label: "Şirkət" },
      { key: "voen", label: "VÖEN" },
      { key: "contact_name", label: "Əlaqə şəxsi" },
      { key: "phone", label: "Telefon" },
      { key: "email", label: "E-poçt" },
      { key: "tier", label: "Seqment" },
      { key: "status", label: "Status" },
    ],
    taskPageId: "crm_sales",
    taskPageLabel: "Müştərilər & Satış",
    writePermissions: ["crm.client.create", "crm.client.manage"],
    extraLinks: [
      { label: "Müqavilələr", target: { area: "work", tab: "legal_contracts" } },
      { label: "Fakturalar", target: { area: "work", tab: "fin_invoices" } },
    ],
  },
  {
    id: "deals",
    label: "Satış Əqdləri Cədvəli",
    permission: "tables.deals.view",
    service: "crm",
    entityType: "crm_deals",
    endpoint: "/api/v1/crm/deals",
    extractRows: (d) => d?.deals || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "title", label: "Əqd" },
      { key: "company_name", label: "Müştəri" },
      { key: "stage", label: "Mərhələ" },
      { key: "value", label: "Məbləğ" },
      { key: "currency", label: "Valyuta" },
      { key: "owner_name", label: "Menecer" },
    ],
    taskPageId: "crm_sales",
    taskPageLabel: "Müştərilər & Satış",
    writePermissions: ["crm.deals.manage"],
  },
  {
    id: "contracts",
    label: "Müqavilələr Cədvəli",
    permission: "tables.contracts.view",
    service: "legal",
    entityType: "legal_contracts",
    endpoint: "/api/v1/legal/contracts",
    extractRows: (d) => d?.contracts || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "contract_number", label: "Müqavilə №" },
      { key: "title", label: "Başlıq" },
      { key: "counterparty_name", label: "Tərəfdaş" },
      { key: "contract_type", label: "Növ" },
      { key: "status", label: "Status" },
      { key: "end_date", label: "Bitmə tarixi" },
    ],
    taskPageId: "legal_contracts",
    taskPageLabel: "Müqavilə Hazırlamaq",
    writePermissions: ["legal.contract.create", "legal.contract.manage"],
  },
  {
    id: "customs",
    label: "Gömrük (DGK) Cədvəli",
    permission: "tables.customs.view",
    service: "legal",
    entityType: "legal_customs",
    endpoint: "/api/v1/legal/customs",
    extractRows: (d) => d?.declarations || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "declaration_number", label: "Bəyannamə №" },
      { key: "regime", label: "Rejim" },
      { key: "importer_exporter", label: "İdxalçı / İxracatçı" },
      { key: "customs_post", label: "Gömrük postu" },
      { key: "duty_amount", label: "Rüsum" },
      { key: "status", label: "Status" },
    ],
    taskPageId: "legal_customs",
    taskPageLabel: "Gömrük (DGK) Bəyannamələri",
    writePermissions: ["legal.customs.declare"],
  },
  {
    id: "leads",
    label: "Sayt Müraciətləri Cədvəli",
    permission: "tables.leads.view",
    service: "webpage",
    entityType: "webpage_leads",
    endpoint: "/api/v1/webpage/leads",
    extractRows: (d) => d?.leads || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "full_name", label: "Ad Soyad" },
      { key: "company_name", label: "Şirkət" },
      { key: "email", label: "E-poçt" },
      { key: "phone", label: "Telefon" },
      { key: "status", label: "Status" },
      { key: "created_at", label: "Tarix" },
    ],
    taskPageId: "web_leads",
    taskPageLabel: "Sayt Müraciətləri",
    writePermissions: ["webpage.leads.manage"],
  },
];

export function ReadOnlyTablesWorkspace({
  tableId,
  canOpenTaskPage,
  onOpenTaskPage,
  onNotify,
  canAddColumns = false,
  canDeleteColumns = false,
  canBindColumnInputs = false,
  canEditColumnPlacement = false,
}: {
  tableId: string;
  canOpenTaskPage: (taskPageId: string) => boolean;
  onOpenTaskPage: (taskPageId: string) => void;
  onNotify: (msg: string) => void;
  canAddColumns?: boolean;
  canDeleteColumns?: boolean;
  canBindColumnInputs?: boolean;
  canEditColumnPlacement?: boolean;
}) {
  const tableDef = useMemo(
    () => READ_ONLY_TABLES.find((t) => t.id === tableId) || READ_ONLY_TABLES[0],
    [tableId]
  );

  const schema = useDynamicColumns(tableDef.service, tableDef.entityType);
  const [rows, setRows] = useState<any[]>([]);
  const [docLinksByRow, setDocLinksByRow] = useState<Record<string, any[]>>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const loadDocLinks = useCallback(async () => {
    try {
      const res = await apiFetch<any>(`/api/v1/documents/table-links/${tableDef.id}`);
      setDocLinksByRow(res?.links_by_row || {});
    } catch {
      setDocLinksByRow({});
    }
  }, [tableDef.id]);

  const loadRows = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const [data] = await Promise.all([apiFetch<any>(tableDef.endpoint), loadDocLinks()]);
      setRows(tableDef.extractRows(data) || []);
    } catch (e: any) {
      setRows([]);
      setErr(e?.message || "Məlumatlar yüklənə bilmədi.");
    } finally {
      setLoading(false);
    }
  }, [tableDef, loadDocLinks]);

  useEffect(() => {
    setSearch("");
    loadRows();
    const svcMap: Record<string, string> = {
      road: "09-road",
      logistics: "01-logistics",
      finance: "03-finance",
      hr: "04-hr",
      crm: "05-crm",
      legal: "06-legal",
      tasks: "02-tasks",
      admin: "00-admin",
    };
    trackAuditEvent({
      action: "TABLE_VIEW",
      source_service: svcMap[tableDef.service] || tableDef.service,
      entity_type: tableDef.label,
      entity_ref: tableDef.id,
      path: `/tables/${tableDef.id}`,
      summary: `«${tableDef.label}» cədvəlinə baxış edildi`,
    });
  }, [loadRows, tableDef]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      Object.values(r || {}).some((v) => String(v ?? "").toLowerCase().includes(q))
    );
  }, [rows, search]);

  const handleExportCsv = () => {
    const customCols = schema.columns || [];
    const header = [
      ...tableDef.columns.map((c) => `"${c.label.replace(/"/g, '""')}"`),
      ...customCols.map((c) => `"${c.label.replace(/"/g, '""')}"`),
    ].join(",");
    const body = filtered
      .map((row, idx) => {
        const rid = String(row?.id ?? row?.plate ?? row?.number ?? idx);
        const builtinVals = tableDef.columns.map(
          (c) => `"${String(row?.[c.key] ?? "").replace(/"/g, '""')}"`
        );
        const customVals = customCols.map((c) => {
          const cell = schema.values[rid]?.[c.column_key];
          const val = cell?.file_name || cell?.value || c.default_value || "";
          return `"${String(val).replace(/"/g, '""')}"`;
        });
        return [...builtinVals, ...customVals].join(",");
      })
      .join("\n");
    const blob = new Blob(["\uFEFF" + header + "\n" + body], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `uyol_cedvel_${tableDef.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    trackAuditEvent({
      action: "EXPORT",
      source_service: tableDef.service,
      entity_type: tableDef.label,
      entity_ref: tableDef.id,
      path: `/tables/${tableDef.id}/export`,
      summary: `«${tableDef.label}» cədvəli CSV formatında ixrac edildi (${filtered.length} sətir)`,
      details: { rows_exported: filtered.length, format: "csv" },
    });
    onNotify(`«${tableDef.label}» CSV formatında endirildi.`);
  };

  const showEditJump = Boolean(tableDef.taskPageId && canOpenTaskPage(tableDef.taskPageId));

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[11px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
            <Table2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[16px] font-bold text-[#1E1E1E]">{tableDef.label}</h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[10.5px] font-semibold">
                <Database className="w-3 h-3" /> DB Cədvəli
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F2F2F7] border border-[#DCDCE6] text-[10.5px] font-semibold text-[#444444]">
                <Eye className="w-3 h-3" /> Sətirlər: Yalnız Baxış
              </span>
            </div>
            <p className="text-[11.5px] text-[#555555] mt-0.5">
              İcazəniz varsa bu cədvələ yeni DB sütunu əlavə edib onun hansı tapşırıq formunda input kimi çıxacağını seçə və əlavə etdiyiniz sütunları silə bilərsiniz. Sətir dəyişiklikləri müvafiq tapşırıq səhifəsində edilir.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SchemaManageButton
            schema={schema}
            tableTitle={tableDef.label}
            builtinColumns={tableDef.columns}
            canAdd={canAddColumns}
            canDelete={canDeleteColumns}
            canBindInputs={canBindColumnInputs}
            canEditPlacement={canEditColumnPlacement}
          />
          {showEditJump && tableDef.taskPageId && (
            <button
              type="button"
              onClick={() => onOpenTaskPage(tableDef.taskPageId!)}
              className="uyol-btn-primary px-3.5 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>{tableDef.taskPageLabel || "Tapşırıq səhifəsinə keç"}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {(tableDef.extraLinks || []).map((lk) => (
            <ErpLinkButton
              key={lk.label}
              target={lk.target}
              className="uyol-btn-secondary px-3 py-2 text-[12px] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{lk.label}</span>
            </ErpLinkButton>
          ))}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="uyol-btn-secondary px-3 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" /> CSV Yüklə
          </button>
          <button
            type="button"
            onClick={() => {
              loadRows();
              schema.reload();
            }}
            className="uyol-btn-secondary p-2 cursor-pointer"
            title="Yenilə"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Table Container */}
      <div className="uyol-card overflow-hidden">
        <div className="p-3.5 border-b border-[#ECECF2] flex flex-wrap items-center justify-between gap-2">
          <div className="text-[12px] text-[#555555]">
            Cəmi: <b className="text-[#1E1E1E]">{filtered.length}</b> / {rows.length} sətir
            {schema.columns.length > 0 && (
              <span className="ml-2 px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-bold">
                +{schema.columns.length} xüsusi sütun
              </span>
            )}
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cədvəldə axtar..."
              className="uyol-input pl-8 pr-3 py-1.5 text-[12px] w-60"
            />
          </div>
        </div>

        {err ? (
          <div className="p-8 text-center text-[12.5px] text-amber-900 bg-amber-50/60">
            {err}
          </div>
        ) : loading ? (
          <div className="p-10 text-center text-[12.5px] text-[#555555]">Cədvəl yüklənir...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="bg-[#1E1E1E] text-[#F2F2F2]">
                <tr>
                  {tableDef.columns
                    .filter((c) => !schema.hiddenColumns.includes(c.key))
                    .map((c) => (
                      <th key={c.key} className="px-4 py-2.5 font-medium whitespace-nowrap">
                        {c.label}
                      </th>
                    ))}
                  {schema.columns.map((col) => {
                    const boundLabels = (col.target_forms || []).map(getTargetLabelById).join(", ");
                    return (
                      <th
                        key={col.id}
                        className="px-4 py-2.5 font-medium whitespace-nowrap"
                        title={
                          boundLabels
                            ? `İnput yerləri: ${boundLabels}`
                            : "Xüsusi DB sütunu (input formu hələ seçilməyib)"
                        }
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <span>{col.label}</span>
                          {col.is_required && <span className="text-red-400 font-bold">*</span>}
                          <span className="px-1.5 py-0.5 rounded bg-[#DDF32C] text-[#1E1E1E] text-[9.5px] font-bold">
                            DB+
                          </span>
                        </span>
                      </th>
                    );
                  })}
                  <th
                    className="px-4 py-2.5 font-medium whitespace-nowrap"
                    title="Sənədlər Bazasında (12-documents) saxlanılan və bu sətrə bağlanan fayl linkləri"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-[#DDF32C]" />
                      <span>Sənədlər (Link)</span>
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECECF2]">
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={
                        tableDef.columns.filter((c) => !schema.hiddenColumns.includes(c.key)).length +
                        schema.columns.length +
                        1
                      }
                      className="px-4 py-10 text-center text-[#666666]"
                    >
                      Bu cədvəldə hələ məlumat yoxdur.
                    </td>
                  </tr>
                ) : (
                  filtered.map((row, idx) => {
                    const rid = String(row?.id ?? row?.plate ?? row?.number ?? idx);
                    return (
                      <tr key={rid} className="hover:bg-[#F7F7FB]">
                        {tableDef.columns
                          .filter((c) => !schema.hiddenColumns.includes(c.key))
                          .map((c) => {
                            const raw = row?.[c.key];
                            const display =
                              typeof raw === "boolean"
                                ? raw
                                  ? "Bəli"
                                  : "Xeyr"
                                : typeof raw === "number"
                                  ? raw.toLocaleString("az-AZ", { maximumFractionDigits: 2 })
                                  : raw === null || raw === undefined || raw === ""
                                    ? "—"
                                    : String(raw);
                            return (
                              <td key={c.key} className="px-4 py-2.5 whitespace-nowrap">
                                {display}
                              </td>
                            );
                          })}
                        {schema.columns.map((col) => {
                          const cell = schema.values[rid]?.[col.column_key];
                          const effVal = cell?.value ?? col.default_value ?? "";
                          const effFileId = cell?.file_id || col.default_file_id || "";
                          const effFileName = cell?.file_name || col.default_file_name || cell?.value || "";
                          return (
                            <td key={col.id} className="px-4 py-2.5 whitespace-nowrap">
                              {col.data_type === "file" ? (
                                effFileId ? (
                                  <a
                                    href={schema.getFileDownloadUrl(effFileId)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F2F2F7] hover:bg-[#DDF32C] text-[#1E1E1E] text-[11px] font-medium"
                                  >
                                    <Paperclip className="w-3 h-3" />
                                    <span>{effFileName || "Fayl"}</span>
                                  </a>
                                ) : (
                                  <span className="text-[#888888]">{effFileName || "—"}</span>
                                )
                              ) : col.data_type === "boolean" ? (
                                effVal ? (
                                  String(effVal).toLowerCase() === "true" || effVal === "1" ? (
                                    <span className="px-2 py-0.5 rounded bg-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-bold">
                                      Bəli
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[#555555] text-[10.5px] font-semibold">
                                      Xeyr
                                    </span>
                                  )
                                ) : (
                                  "—"
                                )
                              ) : effVal ? (
                                col.data_type === "currency" ? (
                                  `${effVal} ₼`
                                ) : (
                                  String(effVal)
                                )
                              ) : (
                                <span className="text-[#999999]">—</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {(() => {
                            const rowKeys = Array.from(
                              new Set(
                                [
                                  rid,
                                  row?.id,
                                  row?.number,
                                  row?.plate,
                                  row?.invoice_number,
                                  row?.contract_number,
                                  row?.declaration_number,
                                  row?.employee_code,
                                  row?.receipt_code,
                                ]
                                  .filter((v) => v !== undefined && v !== null && String(v).trim() !== "")
                                  .map((v) => String(v))
                              )
                            );
                            const linkedDocs = rowKeys.flatMap((k) => docLinksByRow[k] || []);
                            const uniqueLinks = linkedDocs.filter(
                              (item, index, arr) =>
                                arr.findIndex((x) => (x.id || x.document_id) === (item.id || item.document_id)) === index
                            );
                            if (uniqueLinks.length === 0) {
                              return <span className="text-[#999999]">—</span>;
                            }
                            return (
                              <div className="flex flex-wrap items-center gap-1">
                                {uniqueLinks.map((lk: any) => (
                                  <a
                                    key={lk.id || lk.document_id}
                                    href={resolveDocumentMediaUrl(lk.preview_url || lk.download_url)}
                                    target="_blank"
                                    rel="noreferrer"
                                    title={`${lk.filename || lk.label} (${lk.source === "telegram" ? "Telegram" : "Sənəd Bazası"})`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] hover:opacity-90 text-[10.5px] font-semibold"
                                  >
                                    <Paperclip className="w-3 h-3 shrink-0" />
                                    <span className="max-w-[140px] truncate">{lk.label || lk.filename || "Sənəd"}</span>
                                  </a>
                                ))}
                              </div>
                            );
                          })()}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
