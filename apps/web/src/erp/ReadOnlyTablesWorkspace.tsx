"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, Database, Download, Edit3, Eye, Filter, Link2, Paperclip, RefreshCw, RotateCcw, Search, Table2, X } from "lucide-react";
import { apiFetch, financeFetch, resolveDocumentMediaUrl, trackAuditEvent } from "@/lib/api";
import { matchesCellFilter } from "@/components/data-grid/UniversalTableFilters";
import {
  RecordDetailsModal,
  RecordEditModal,
  hasRecordEditorForTable,
  type DetailFieldItem,
} from "@/erp/OperationsRecordEditor";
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
  /** Optional alternative permissions that also allow viewing this embedded table */
  anyPermissions?: string[];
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
  // ====== UPDATE SERVİSİ (16-update — Yeni Logistika UI Cədvəlləri) ======
  {
    id: "upd_trips",
    label: "Reyslər Cədvəli (Update)",
    permission: "tables.trips.view",
    anyPermissions: ["tables.trips.view", "logistics.home.view", "logistics.trip.manage", "logistics.trip.create", "logistics.trip.view_readonly"],
    service: "update",
    entityType: "update_trips",
    endpoint: "/api/v1/update/road/tables/trips",
    extractRows: (d) => d?.rows || [],
    columns: [
      { key: "id", label: "Reys №" },
      { key: "client", label: "Müştəri" },
      { key: "route", label: "Marşrut" },
      { key: "transport_chain", label: "Nəqliyyat Zənciri" },
      { key: "stage", label: "Mərhələ" },
      { key: "truck", label: "Nəqliyyat №" },
      { key: "driver", label: "Sürücü / Daşıyıcı" },
      { key: "load_date", label: "Yükləmə tarixi" },
      { key: "price", label: "Qiymət" },
      { key: "costs", label: "Xərc" },
      { key: "net_profit", label: "Xalis mənfəət" },
      { key: "currency", label: "Valyuta" },
    ],
    taskPageId: "upd_trips",
    taskPageLabel: "Reysləri İdarə Etmək (Update)",
    writePermissions: ["logistics.trip.manage", "logistics.trip.create"],
  },
  {
    id: "upd_fleet",
    label: "Avtopark & Sürücülər (Update)",
    permission: "tables.fleet.view",
    anyPermissions: ["tables.fleet.view", "logistics.fleet.manage", "logistics.home.view"],
    service: "update",
    entityType: "update_fleet",
    endpoint: "/api/v1/update/road/tables/fleet",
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
    taskPageId: "upd_fleet",
    taskPageLabel: "Avtopark & Sürücülər (Update)",
    writePermissions: ["logistics.fleet.manage"],
  },
  {
    id: "upd_tir",
    label: "TIR Carnet Cədvəli (Update)",
    permission: "tables.tir.view",
    anyPermissions: ["tables.tir.view", "logistics.tir.manage", "logistics.home.view"],
    service: "update",
    entityType: "update_tir",
    endpoint: "/api/v1/update/road/tables/tir",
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
    taskPageId: "upd_tir",
    taskPageLabel: "TIR Carnet & DOZVOL (Update)",
    writePermissions: ["logistics.tir.manage"],
  },
  {
    id: "upd_permits",
    label: "DOZVOL & İcazə Blankları (Update)",
    permission: "tables.permits.view",
    anyPermissions: ["tables.permits.view", "logistics.tir.manage", "logistics.home.view"],
    service: "update",
    entityType: "update_permits",
    endpoint: "/api/v1/update/road/tables/permits",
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
    taskPageId: "upd_tir",
    taskPageLabel: "TIR Carnet & DOZVOL (Update)",
    writePermissions: ["logistics.tir.manage"],
  },
  {
    id: "upd_routes",
    label: "Marşrutlar & Tariflər (Update)",
    permission: "tables.routes.view",
    anyPermissions: ["tables.routes.view", "logistics.refs.manage", "logistics.rates.manage"],
    service: "update",
    entityType: "update_routes",
    endpoint: "/api/v1/update/road/tables/routes",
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
    taskPageId: "upd_refs",
    taskPageLabel: "Marşrutlar & Müştərilər (Update)",
    writePermissions: ["logistics.refs.manage", "logistics.rates.manage"],
  },
  {
    id: "upd_wms",
    label: "Anbar (WMS) Cədvəli (Update)",
    permission: "tables.wms.view",
    anyPermissions: ["tables.wms.view", "logistics.wms.receive", "logistics.wms.dispatch"],
    service: "update",
    entityType: "update_wms",
    endpoint: "/api/v1/update/logistics/wms/items",
    extractRows: (d) => d?.items || d?.rows || (Array.isArray(d) ? d : []),
    columns: [
      { key: "sku_code", label: "SKU / Kod" },
      { key: "item_name", label: "Məhsul" },
      { key: "customer_name", label: "Müştəri" },
      { key: "zone", label: "Zona" },
      { key: "bin_location", label: "Rəf" },
      { key: "quantity", label: "Say" },
      { key: "volume_cbm", label: "Həcm (m³)" },
      { key: "weight_kg", label: "Çəki (kq)" },
      { key: "total_storage_fee", label: "Saxlama haqqı" },
      { key: "status", label: "Status" },
    ],
    taskPageId: "upd_wms",
    taskPageLabel: "Anbar (WMS) (Update)",
    writePermissions: ["logistics.wms.receive", "logistics.wms.dispatch"],
  },
  {
    id: "upd_expenses",
    label: "Əlavə Xərclər Cədvəli (Update)",
    permission: "tables.expenses.view",
    anyPermissions: ["tables.expenses.view", "logistics.expenses.manage", "logistics.trip.manage"],
    service: "update",
    entityType: "update_expenses",
    endpoint: "/api/v1/update/road/tables/expenses",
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
    taskPageId: "upd_expenses",
    taskPageLabel: "Tariflər & Əlavə Xərclər (Update)",
    writePermissions: ["logistics.expenses.manage"],
  },
  {
    id: "invoices",
    label: "Fakturalar & e-Qaimələr",
    permission: "tables.invoices.view",
    anyPermissions: ["tables.invoices.view", "finance.invoice.create", "finance.invoice.mark_paid"],
    service: "finance",
    entityType: "finance_invoices",
    endpoint: "/api/v1/finance/invoices",
    extractRows: (d) => d?.invoices || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "invoice_number", label: "Faktura №" },
      { key: "counterparty_name", label: "Kontragent" },
      { key: "doc_type", label: "Növ" },
      { key: "total_orig", label: "Məbləğ" },
      { key: "currency", label: "Valyuta" },
      { key: "vat_mode", label: "ƏDV rejimi" },
      { key: "status", label: "Status" },
      { key: "payment_status", label: "Ödəniş" },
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
    anyPermissions: ["tables.employees.view", "hr.employee.view", "hr.employee.hire", "hr.employee.edit"],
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
      { key: "contract_type", label: "Müqavilə növü" },
      { key: "base_salary_azn", label: "Əsas Maaş (AZN)" },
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
    anyPermissions: ["tables.payroll.view", "hr.payroll.calculate", "hr.payroll.transfer"],
    service: "hr",
    entityType: "hr_payroll",
    endpoint: "/api/v1/hr/payroll",
    extractRows: (d) => d?.records || d?.runs || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "period_month", label: "Dövr" },
      { key: "employee_name", label: "Əməkdaş" },
      { key: "department", label: "Şöbə" },
      { key: "base_salary_azn", label: "Əsas Maaş (AZN)" },
      { key: "gross_taxable_azn", label: "Gross (AZN)" },
      { key: "trip_bonus_azn", label: "Bonus (AZN)" },
      { key: "deductions_fines_azn", label: "Tutulma (AZN)" },
      { key: "net_payable_azn", label: "Net Maaş (AZN)" },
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
    anyPermissions: ["tables.clients.view", "crm.client.create", "crm.client.manage"],
    service: "crm",
    entityType: "crm_accounts",
    endpoint: "/api/v1/crm/accounts",
    extractRows: (d) => d?.accounts || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "company_name", label: "Şirkət" },
      { key: "voen", label: "VÖEN" },
      { key: "contact_name", label: "Əlaqə şəxsi" },
      { key: "contact_phone", label: "Telefon" },
      { key: "contact_email", label: "E-poçt" },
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
    anyPermissions: ["tables.deals.view", "crm.deals.manage"],
    service: "crm",
    entityType: "crm_deals",
    endpoint: "/api/v1/crm/deals",
    extractRows: (d) => d?.deals || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "deal_code", label: "Kod" },
      { key: "title", label: "Əqd" },
      { key: "customer_name", label: "Müştəri" },
      { key: "stage", label: "Mərhələ" },
      { key: "sell_price_orig", label: "Məbləğ" },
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
    anyPermissions: ["tables.contracts.view", "legal.contract.create", "legal.contract.manage"],
    service: "legal",
    entityType: "legal_contracts",
    endpoint: "/api/v1/legal/contracts",
    extractRows: (d) => d?.contracts || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "contract_number", label: "Müqavilə №" },
      { key: "counterparty_name", label: "Tərəfdaş" },
      { key: "counterparty_voen", label: "VÖEN" },
      { key: "contract_type", label: "Növ" },
      { key: "contract_value_azn", label: "Məbləğ (AZN)" },
      { key: "start_date", label: "Başlanğıc" },
      { key: "end_date", label: "Bitmə tarixi" },
      { key: "status", label: "Status" },
      { key: "esign_status", label: "İmza statusu" },
    ],
    taskPageId: "legal_contracts",
    taskPageLabel: "Müqavilə Hazırlamaq",
    writePermissions: ["legal.contract.create", "legal.contract.manage"],
  },
  {
    id: "customs",
    label: "Gömrük (DGK) Cədvəli",
    permission: "tables.customs.view",
    anyPermissions: ["tables.customs.view", "legal.customs.declare"],
    service: "legal",
    entityType: "legal_customs",
    endpoint: "/api/v1/legal/customs",
    extractRows: (d) => d?.declarations || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "declaration_number", label: "Bəyannamə №" },
      { key: "regime", label: "Rejim" },
      { key: "shipment_code", label: "Reys №" },
      { key: "customer_name", label: "İdxalçı / İxracatçı" },
      { key: "customs_post", label: "Gömrük postu" },
      { key: "total_payable_azn", label: "Cəmi Rüsum/ƏDV (AZN)" },
      { key: "corridor_lane", label: "Dəhliz" },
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
    anyPermissions: ["tables.leads.view", "webpage.leads.manage"],
    service: "webpage",
    entityType: "webpage_leads",
    endpoint: "/api/v1/webpage/leads",
    extractRows: (d) => d?.leads || d?.items || (Array.isArray(d) ? d : []),
    columns: [
      { key: "full_name", label: "Ad Soyad" },
      { key: "company_name", label: "Şirkət" },
      { key: "email", label: "E-poçt" },
      { key: "phone", label: "Telefon" },
      { key: "subject", label: "Mövzu" },
      { key: "status", label: "Status" },
      { key: "created_at", label: "Tarix" },
    ],
    taskPageId: "web_leads",
    taskPageLabel: "Sayt Müraciətləri",
    writePermissions: ["webpage.leads.manage"],
  },

  // --- Embedded Tables for 2-Part Split Pages (Operations | Tables) ---
  // Admin
  {
    id: "admin_accounts",
    label: "İstifadəçi Hesabları Cədvəli",
    permission: "admin.users.view",
    anyPermissions: ["admin.users.view", "admin.users.create", "admin.users.edit"],
    service: "admin",
    entityType: "admin_accounts",
    endpoint: "/api/v1/auth/accounts",
    extractRows: (d) => d?.accounts || [],
    columns: [
      { key: "full_name", label: "Ad Soyad" },
      { key: "email", label: "Korporativ E-poçt" },
      { key: "personal_email", label: "Şəxsi E-poçt" },
      { key: "role_name", label: "Rol" },
      { key: "position", label: "Vəzifə" },
      { key: "status", label: "Status" },
    ],
  },
  {
    id: "admin_roles",
    label: "Rollar & İcazələr Cədvəli",
    permission: "admin.roles.view",
    anyPermissions: ["admin.roles.view", "admin.roles.edit", "admin.users.view"],
    service: "admin",
    entityType: "admin_roles",
    endpoint: "/api/v1/auth/roles",
    extractRows: (d) => d?.roles || [],
    columns: [
      { key: "name", label: "Rolun Adı" },
      { key: "code", label: "Kod" },
      { key: "scope", label: "Səviyyə" },
      { key: "description", label: "Təsvir" },
    ],
  },
  {
    id: "admin_balance",
    label: "Balans Əməliyyatları Cədvəli",
    permission: "admin.balance.view",
    anyPermissions: ["admin.balance.view", "admin.balance.topup"],
    service: "admin",
    entityType: "admin_balance_tx",
    endpoint: "/api/v1/admin/balance",
    extractRows: (d) => d?.transactions || [],
    columns: [
      { key: "reference_code", label: "Referans №" },
      { key: "tx_type", label: "Əməliyyat" },
      { key: "direction", label: "İstiqamət" },
      { key: "amount", label: "Məbləğ" },
      { key: "currency", label: "Valyuta" },
      { key: "balance_after", label: "Sonra Balans" },
      { key: "payment_method", label: "Üsul" },
      { key: "status", label: "Status" },
      { key: "created_at", label: "Tarix" },
    ],
  },

  // Finance
  {
    id: "fin_trips_tbl",
    label: "Reys Rentabelliyi (P&L) Cədvəli",
    permission: "finance.trip_pnl.view",
    anyPermissions: ["finance.trip_pnl.view", "finance.trip_pnl.edit"],
    service: "finance",
    entityType: "finance_trips",
    endpoint: "/api/v1/finance/trips",
    extractRows: (d) => d?.trips || [],
    columns: [
      { key: "shipment_code", label: "Reys / Sifariş №" },
      { key: "customer_name", label: "Müştəri" },
      { key: "route_label", label: "Marşrut" },
      { key: "total_revenue_azn", label: "Gəlir (AZN)" },
      { key: "total_cost_azn", label: "Maya Dəyəri (AZN)" },
      { key: "net_profit_azn", label: "Xalis Mənfəət (AZN)" },
      { key: "margin_pct", label: "Marja %" },
      { key: "status", label: "Status" },
    ],
  },
  {
    id: "fin_counterparties",
    label: "Kontragent Balansları (AR / AP)",
    permission: "finance.arap.view",
    anyPermissions: ["finance.arap.view", "finance.arap.reconcile"],
    service: "finance",
    entityType: "finance_counterparties",
    endpoint: "/api/v1/finance/counterparties",
    extractRows: (d) => d?.counterparties || [],
    columns: [
      { key: "name", label: "Kontragent" },
      { key: "counterparty_type", label: "Növ" },
      { key: "voen", label: "VÖEN" },
      { key: "receivable_azn", label: "Debitor (AR, AZN)" },
      { key: "payable_azn", label: "Kreditor (AP, AZN)" },
      { key: "net_balance_azn", label: "Xalis Balans (AZN)" },
    ],
  },
  {
    id: "fin_notes",
    label: "Credit / Debit Notes Cədvəli",
    permission: "finance.arap.view",
    anyPermissions: ["finance.arap.view", "finance.arap.reconcile"],
    service: "finance",
    entityType: "finance_notes",
    endpoint: "/api/v1/finance/adjustment-notes",
    extractRows: (d) => d?.notes || [],
    columns: [
      { key: "note_number", label: "Akt №" },
      { key: "note_type", label: "Növ" },
      { key: "counterparty_name", label: "Kontragent" },
      { key: "reason_text", label: "Səbəb" },
      { key: "amount_orig", label: "Məbləğ" },
      { key: "currency", label: "Valyuta" },
      { key: "status", label: "Status" },
    ],
  },
  {
    id: "fin_payments",
    label: "Bank & Kassa Hərəkətləri Cədvəli",
    permission: "finance.bank.import",
    anyPermissions: ["finance.bank.import", "finance.cash.manage"],
    service: "finance",
    entityType: "finance_payments",
    endpoint: "/api/v1/finance/payments",
    extractRows: (d) => d?.payments || [],
    columns: [
      { key: "payment_number", label: "Ödəniş №" },
      { key: "payment_date", label: "Tarix" },
      { key: "direction", label: "İstiqamət" },
      { key: "account_name", label: "Hesab / Kassa" },
      { key: "counterparty_name", label: "Kontragent" },
      { key: "amount_orig", label: "Məbləğ" },
      { key: "currency", label: "Valyuta" },
      { key: "status", label: "Status" },
    ],
  },
  {
    id: "fin_fleet_expenses",
    label: "Avtopark Maliyyə Xərcləri Cədvəli",
    permission: "finance.fleet_costs.manage",
    anyPermissions: ["finance.fleet_costs.manage"],
    service: "finance",
    entityType: "finance_fleet_expenses",
    endpoint: "/api/v1/finance/fleet/expenses",
    extractRows: (d) => d?.expenses || [],
    columns: [
      { key: "expense_date", label: "Tarix" },
      { key: "vehicle_plate", label: "Maşın №" },
      { key: "category", label: "Kateqoriya" },
      { key: "description", label: "Təsvir" },
      { key: "amount_azn", label: "Məbləğ (AZN)" },
    ],
  },
  {
    id: "fin_driver_settlements",
    label: "Sürücü Hesablaşmaları Cədvəli",
    permission: "finance.fleet_costs.manage",
    anyPermissions: ["finance.fleet_costs.manage"],
    service: "finance",
    entityType: "finance_driver_settlements",
    endpoint: "/api/v1/finance/drivers/settlements",
    extractRows: (d) => d?.settlements || [],
    columns: [
      { key: "driver_name", label: "Sürücü" },
      { key: "vehicle_plate", label: "Maşın №" },
      { key: "period_label", label: "Dövr" },
      { key: "base_earnings_azn", label: "Əsas Haqq (AZN)" },
      { key: "per_diem_advance_azn", label: "Ezamiyyət (AZN)" },
      { key: "fine_deductions_azn", label: "Cərimə (AZN)" },
      { key: "net_payable_azn", label: "Xalis Ödəniləcək (AZN)" },
      { key: "status", label: "Status" },
    ],
  },
  {
    id: "fin_fx_rates",
    label: "Valyuta Məzənnələri Cədvəli",
    permission: "finance.fx.manage",
    anyPermissions: ["finance.fx.manage", "finance.export_1c"],
    service: "finance",
    entityType: "finance_exchange_rates",
    endpoint: "/api/v1/finance/exchange-rates",
    extractRows: (d) => d?.history || d?.rates || [],
    columns: [
      { key: "rate_date", label: "Tarix" },
      { key: "currency_code", label: "Valyuta" },
      { key: "rate_to_azn", label: "Məzənnə (AZN)" },
      { key: "source", label: "Mənbə" },
      { key: "notes", label: "Qeyd" },
    ],
  },
  {
    id: "fin_ledger",
    label: "Mühasibat Jurnalı (1C) Cədvəli",
    permission: "finance.export_1c",
    anyPermissions: ["finance.export_1c", "finance.fx.manage"],
    service: "finance",
    entityType: "finance_ledger",
    endpoint: "/api/v1/finance/ledger?limit=100",
    extractRows: (d) => d?.entries || d?.ledger || d?.items || [],
    columns: [
      { key: "entry_date", label: "Tarix" },
      { key: "entry_number", label: "Jurnal №" },
      { key: "source_type", label: "Mənbə" },
      { key: "total_debit_azn", label: "Debet (AZN)" },
      { key: "total_credit_azn", label: "Kredit (AZN)" },
      { key: "description", label: "Təsvir" },
      { key: "created_by", label: "İcraçı" },
    ],
  },

  // HR
  {
    id: "hr_vacancies",
    label: "Vakansiyalar Cədvəli",
    permission: "hr.vacancy.create",
    anyPermissions: ["hr.vacancy.create", "hr.safety.manage", "hr.dashboard.view"],
    service: "hr",
    entityType: "hr_vacancies",
    endpoint: "/api/v1/hr/recruitment",
    extractRows: (d) => d?.vacancies || [],
    columns: [
      { key: "title", label: "Vakansiya" },
      { key: "department", label: "Şöbə" },
      { key: "salary_range", label: "Maaş aralığı" },
      { key: "open_positions", label: "Açıq yer" },
      { key: "is_driver_role", label: "Sürücü vakansiyası" },
      { key: "status", label: "Status" },
    ],
  },
  {
    id: "hr_candidates",
    label: "Namizədlər Cədvəli",
    permission: "hr.vacancy.create",
    anyPermissions: ["hr.vacancy.create", "hr.safety.manage", "hr.dashboard.view"],
    service: "hr",
    entityType: "hr_candidates",
    endpoint: "/api/v1/hr/recruitment",
    extractRows: (d) => d?.candidates || [],
    columns: [
      { key: "full_name", label: "Namizəd" },
      { key: "vacancy_title", label: "Vakansiya" },
      { key: "phone", label: "Telefon" },
      { key: "experience_years", label: "Təcrübə (il)" },
      { key: "expected_salary_azn", label: "Gözlənilən Maaş (AZN)" },
      { key: "stage", label: "Mərhələ" },
    ],
  },
  {
    id: "hr_trainings",
    label: "SƏTƏM Təlimləri Cədvəli",
    permission: "hr.safety.manage",
    anyPermissions: ["hr.safety.manage", "hr.vacancy.create"],
    service: "hr",
    entityType: "hr_trainings",
    endpoint: "/api/v1/hr/trainings",
    extractRows: (d) => d?.trainings || [],
    columns: [
      { key: "employee_name", label: "Əməkdaş" },
      { key: "training_type", label: "Növ" },
      { key: "title", label: "Təlim" },
      { key: "completed_date", label: "Keçilmə tarixi" },
      { key: "valid_until", label: "Etibarlıdır" },
      { key: "score_pct", label: "Nəticə %" },
      { key: "certificate_no", label: "Sertifikat №" },
    ],
  },
  {
    id: "hr_attendance",
    label: "Davamiyyət & AETR Cədvəli",
    permission: "hr.attendance.manage",
    anyPermissions: ["hr.attendance.manage"],
    service: "hr",
    entityType: "hr_attendance",
    endpoint: "/api/v1/hr/attendance",
    extractRows: (d) => d?.records || d?.attendance || d?.items || [],
    columns: [
      { key: "work_date", label: "Tarix" },
      { key: "employee_name", label: "Əməkdaş" },
      { key: "shift_label", label: "Növbə" },
      { key: "status", label: "Status" },
      { key: "worked_hours", label: "İş saatı" },
      { key: "driving_hours", label: "AETR Sürmə" },
      { key: "aetr_violation", label: "AETR Pozuntu" },
      { key: "notes", label: "Qeyd" },
    ],
  },
  {
    id: "hr_leaves",
    label: "Məzuniyyət & Ezamiyyət Cədvəli",
    permission: "hr.leaves.manage",
    anyPermissions: ["hr.leaves.manage"],
    service: "hr",
    entityType: "hr_leaves",
    endpoint: "/api/v1/hr/leaves",
    extractRows: (d) => d?.leaves || d?.requests || d?.items || [],
    columns: [
      { key: "employee_name", label: "Əməkdaş" },
      { key: "leave_type", label: "Növ" },
      { key: "start_date", label: "Başlanğıc" },
      { key: "end_date", label: "Bitmə" },
      { key: "days_count", label: "Gün" },
      { key: "destination_or_reason", label: "Səbəb / Məkan" },
      { key: "status", label: "Status" },
    ],
  },
  {
    id: "hr_birthdays",
    label: "Ad Günləri Cədvəli",
    permission: "hr.birthdays.view",
    anyPermissions: ["hr.birthdays.view", "hr.attendance.manage"],
    service: "hr",
    entityType: "hr_birthdays",
    endpoint: "/api/v1/hr/birthdays",
    extractRows: (d) => d?.all_employees || [],
    columns: [
      { key: "employee_code", label: "Kod" },
      { key: "full_name", label: "Əməkdaş" },
      { key: "department", label: "Şöbə" },
      { key: "position", label: "Vəzifə" },
      { key: "birth_date", label: "Doğum Tarixi" },
      { key: "days_until_birthday", label: "Qalan Gün" },
      { key: "age_turning", label: "Yaş" },
    ],
  },
  {
    id: "hr_driver_docs",
    label: "Sürücü Sənədləri & Viza Cədvəli",
    permission: "hr.driver_docs.manage",
    anyPermissions: ["hr.driver_docs.manage"],
    service: "hr",
    entityType: "hr_drivers",
    endpoint: "/api/v1/hr/drivers",
    extractRows: (d) => d?.drivers || [],
    columns: [
      { key: "full_name", label: "Sürücü" },
      { key: "assigned_vehicle_plate", label: "Maşın №" },
      { key: "license_categories", label: "Kateqoriya" },
      { key: "license_expiry", label: "Vəsiqə bitmə" },
      { key: "tachograph_expiry", label: "Taxoqraf bitmə" },
      { key: "medical_expiry", label: "Tibbi arayış" },
      { key: "status", label: "Status" },
    ],
  },
  {
    id: "hr_contracts",
    label: "Əmək Müqavilələri Cədvəli",
    permission: "hr.contract.create",
    anyPermissions: ["hr.contract.create"],
    service: "hr",
    entityType: "hr_contracts",
    endpoint: "/api/v1/hr/contracts",
    extractRows: (d) => d?.contracts || [],
    columns: [
      { key: "contract_number", label: "Müqavilə №" },
      { key: "employee_name", label: "Əməkdaş" },
      { key: "contract_type_label", label: "Növ" },
      { key: "start_date", label: "Başlanğıc" },
      { key: "end_date", label: "Bitmə" },
      { key: "status", label: "Status" },
    ],
  },

  // Legal
  {
    id: "legal_permits",
    label: "DOZVOL & Beynəlxalq İcazələr Cədvəli",
    permission: "legal.permits.manage",
    anyPermissions: ["legal.permits.manage", "tables.permits.view"],
    service: "legal",
    entityType: "legal_permits",
    endpoint: "/api/v1/legal/permits",
    extractRows: (d) => d?.permits || [],
    columns: [
      { key: "permit_number", label: "İcazə №" },
      { key: "title", label: "Başlıq" },
      { key: "country_or_authority", label: "Ölkə / Qurum" },
      { key: "permit_type", label: "Növ" },
      { key: "vehicle_plate", label: "Maşın" },
      { key: "quota_remaining", label: "Qalıq Kvota" },
      { key: "expiry_date", label: "Etibarlıdır" },
      { key: "days_left", label: "Qalan gün" },
    ],
  },
  {
    id: "legal_claims",
    label: "CMR İddialar Cədvəli",
    permission: "legal.claims.manage",
    anyPermissions: ["legal.claims.manage"],
    service: "legal",
    entityType: "legal_claims",
    endpoint: "/api/v1/legal/claims",
    extractRows: (d) => d?.claims || [],
    columns: [
      { key: "case_number", label: "İddia №" },
      { key: "shipment_code", label: "Reys №" },
      { key: "counterparty_name", label: "Tərəfdaş" },
      { key: "claim_type", label: "Növ" },
      { key: "claim_amount_azn", label: "Məbləğ (AZN)" },
      { key: "insured_recovery_azn", label: "Sığorta Ödənişi (AZN)" },
      { key: "stage", label: "Mərhələ" },
      { key: "incident_date", label: "Hadisə tarixi" },
    ],
  },
  {
    id: "legal_damage",
    label: "Zərər Aktları Cədvəli",
    permission: "legal.damage_act.create",
    anyPermissions: ["legal.damage_act.create", "legal.claims.manage"],
    service: "legal",
    entityType: "legal_damage_protocols",
    endpoint: "/api/v1/legal/damage-protocols",
    extractRows: (d) => d?.protocols || d?.items || [],
    columns: [
      { key: "protocol_number", label: "Akt №" },
      { key: "shipment_code", label: "Reys №" },
      { key: "receiver_company", label: "Qəbul edən" },
      { key: "incident_date", label: "Hadisə tarixi" },
      { key: "location", label: "Məkan" },
      { key: "damage_type_labels", label: "Zərər növləri" },
      { key: "total_damaged_kg", label: "Zərər çəki (kq)" },
      { key: "seal_status", label: "Plomb statusu" },
    ],
  },
  {
    id: "legal_esign",
    label: "Müqavilə İmza İzləmə Cədvəli",
    permission: "legal.damage_act.create",
    anyPermissions: ["legal.damage_act.create", "legal.contract.manage"],
    service: "legal",
    entityType: "legal_contracts_signing",
    endpoint: "/api/v1/legal/contracts-signing",
    extractRows: (d) => d?.contracts || [],
    columns: [
      { key: "contract_number", label: "Müqavilə №" },
      { key: "counterparty_name", label: "Tərəfdaş" },
      { key: "our_role", label: "Rolumuz" },
      { key: "sign_prepared_at", label: "Hazırlandı" },
      { key: "sign_downloaded_at", label: "Endirildi" },
      { key: "sign_uploaded_at", label: "İmzalı Yükləndi" },
      { key: "esign_status", label: "İmza statusu" },
    ],
  },

  // CRM
  {
    id: "crm_quotes",
    label: "Qiymət Təklifləri Cədvəli",
    permission: "crm.quote.create",
    anyPermissions: ["crm.quote.create", "crm.deals.manage"],
    service: "crm",
    entityType: "crm_quotes",
    endpoint: "/api/v1/crm/quotes",
    extractRows: (d) => d?.quotes || [],
    columns: [
      { key: "quote_number", label: "Təklif №" },
      { key: "customer_name", label: "Müştəri" },
      { key: "route_label", label: "Marşrut" },
      { key: "total_sell_orig", label: "Məbləğ" },
      { key: "currency", label: "Valyuta" },
      { key: "status", label: "Status" },
      { key: "valid_until", label: "Etibarlıdır" },
    ],
  },
  {
    id: "crm_activities",
    label: "Satış Aktivlikləri & SLA Cədvəli",
    permission: "crm.activities.manage",
    anyPermissions: ["crm.activities.manage"],
    service: "crm",
    entityType: "crm_activities",
    endpoint: "/api/v1/crm/activities",
    extractRows: (d) => d?.activities || [],
    columns: [
      { key: "activity_type", label: "Növ" },
      { key: "subject", label: "Mövzu" },
      { key: "customer_name", label: "Müştəri" },
      { key: "owner_name", label: "Menecer" },
      { key: "priority", label: "Prioritet" },
      { key: "due_date", label: "Tarix" },
      { key: "status", label: "Status" },
    ],
  },
  {
    id: "crm_campaigns",
    label: "Sosial Kampaniyalar Cədvəli",
    permission: "crm.social.campaigns",
    anyPermissions: ["crm.social.campaigns"],
    service: "crm",
    entityType: "crm_campaigns",
    endpoint: "/api/v1/crm/social/campaigns",
    extractRows: (d) => d?.campaigns || [],
    columns: [
      { key: "name", label: "Kampaniya" },
      { key: "platform", label: "Platforma" },
      { key: "budget_azn", label: "Büdcə (AZN)" },
      { key: "spent_azn", label: "Xərclənən (AZN)" },
      { key: "leads_generated", label: "Müraciət" },
      { key: "deals_won", label: "Qazanılan" },
      { key: "status", label: "Status" },
    ],
  },

  // Tasks, Telegram, Tracking
  {
    id: "tasks_items",
    label: "Tapşırıqlar Reyestri Cədvəli",
    permission: "tasks.kanban.manage",
    anyPermissions: ["tasks.kanban.manage", "tasks.calendar.view", "tasks.reports.view"],
    service: "tasks",
    entityType: "tasks_items",
    endpoint: "/api/v1/tasks/items",
    extractRows: (d) => (Array.isArray(d) ? d : d?.items || d?.tasks || []),
    columns: [
      { key: "task_code", label: "Kod" },
      { key: "title", label: "Tapşırıq" },
      { key: "category", label: "Kateqoriya" },
      { key: "assignee_name", label: "Məsul şəxs" },
      { key: "priority", label: "Prioritet" },
      { key: "status", label: "Status" },
      { key: "due_date", label: "Son tarix" },
    ],
  },
  {
    id: "telegram_drivers",
    label: "Telegram Sürücüləri Cədvəli",
    permission: "telegram.chat.view",
    anyPermissions: ["telegram.chat.view", "telegram.drivers.link"],
    service: "telegram",
    entityType: "telegram_drivers",
    endpoint: "/api/v1/telegram/drivers",
    extractRows: (d) => d?.drivers || [],
    columns: [
      { key: "full_name", label: "Sürücü" },
      { key: "phone", label: "Telefon" },
      { key: "truck_plate", label: "Maşın №" },
      { key: "telegram_username", label: "Telegram" },
      { key: "status", label: "Status" },
      { key: "unread_count", label: "Oxunmamış" },
    ],
  },
  {
    id: "tracking_cargos",
    label: "İzlənən Yüklər Cədvəli (track.uyol.app)",
    permission: "tracking.cargos.view",
    anyPermissions: ["tracking.cargos.view", "tracking.cargos.manage"],
    service: "tracking",
    entityType: "tracked_cargos",
    endpoint: "/api/v1/tracking/cargos",
    extractRows: (d) => d?.cargos || d?.items || [],
    columns: [
      { key: "tracking_code", label: "İzləmə Kodu" },
      { key: "customer_name", label: "Müştəri" },
      { key: "customer_email", label: "Müştəri E-poçtu" },
      { key: "origin_city", label: "Çıxış" },
      { key: "destination_city", label: "Təyinat" },
      { key: "current_location", label: "Cari Məkan" },
      { key: "stage_label", label: "Mərhələ" },
      { key: "eta_date", label: "ETA" },
      { key: "email_sent_count", label: "Mail sayı" },
    ],
  },
];

export function ReadOnlyTablesWorkspace({
  tableId,
  embedded = false,
  onSwitchToOperations,
  canOpenTaskPage,
  onOpenTaskPage,
  onNotify,
  canAddColumns = false,
  canDeleteColumns = false,
  canBindColumnInputs = false,
  canEditColumnPlacement = false,
  financeRole = "finance_admin",
}: {
  tableId: string;
  embedded?: boolean;
  onSwitchToOperations?: () => void;
  canOpenTaskPage: (taskPageId: string) => boolean;
  onOpenTaskPage: (taskPageId: string) => void;
  onNotify: (msg: string) => void;
  canAddColumns?: boolean;
  canDeleteColumns?: boolean;
  canBindColumnInputs?: boolean;
  canEditColumnPlacement?: boolean;
  financeRole?: string;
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
  const [colFilters, setColFilters] = useState<Record<string, string>>({});
  const [showColFilters, setShowColFilters] = useState(true);
  const [sortCol, setSortCol] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [detailsTarget, setDetailsTarget] = useState<{
    row: any;
    rid: string;
    title: string;
    fields: DetailFieldItem[];
    linkedDocs: any[];
  } | null>(null);
  const [editTarget, setEditTarget] = useState<any | null>(null);
  const canEditRows = hasRecordEditorForTable(tableDef.id);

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
      const fetchPromise =
        tableDef.service === "finance"
          ? financeFetch<any>(tableDef.endpoint, financeRole)
          : apiFetch<any>(tableDef.endpoint);
      const [data] = await Promise.all([fetchPromise, loadDocLinks()]);
      setRows(tableDef.extractRows(data) || []);
    } catch (e: any) {
      setRows([]);
      setErr(e?.message || "Məlumatlar yüklənə bilmədi.");
    } finally {
      setLoading(false);
    }
  }, [tableDef, loadDocLinks, financeRole]);

  useEffect(() => {
    setSearch("");
    setColFilters({});
    setSortCol(null);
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

  const formatRawCell = useCallback((val: any): string => {
    if (val === null || val === undefined || val === "") return "";
    if (typeof val === "boolean") return val ? "Bəli" : "Xeyr";
    if (typeof val === "number") return String(val);
    if (Array.isArray(val)) return val.map((x) => String(x ?? "")).filter(Boolean).join(", ");
    if (typeof val === "object") return JSON.stringify(val);
    const s = String(val);
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return s.slice(0, 16).replace("T", " ");
    return s;
  }, []);

  const visibleBuiltinCols = useMemo(
    () => tableDef.columns.filter((c) => !schema.hiddenColumns.includes(c.key)),
    [tableDef.columns, schema.hiddenColumns]
  );

  // Distinct value catalog per column (built-in + custom DB+) for smart dropdown filters
  const columnMetaMap = useMemo(() => {
    const meta: Record<string, { distinct: Array<{ value: string; count: number }>; useDropdown: boolean }> = {};
    for (const c of visibleBuiltinCols) {
      const freq = new Map<string, number>();
      rows.forEach((r) => {
        const txt = formatRawCell(r?.[c.key]).trim();
        if (txt && txt !== "—") freq.set(txt, (freq.get(txt) || 0) + 1);
      });
      const distinct = Array.from(freq.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => a.value.localeCompare(b.value, "az"));
      meta[c.key] = {
        distinct,
        useDropdown: distinct.length >= 2 && distinct.length <= 14 && distinct.every((d) => d.value.length <= 42),
      };
    }
    for (const col of schema.columns) {
      const freq = new Map<string, number>();
      rows.forEach((row, idx) => {
        const rid = String(row?.id ?? row?.employee_id ?? row?.plate ?? row?.number ?? idx);
        const cell = schema.values[rid]?.[col.column_key];
        const txt = String(cell?.file_name || cell?.value || col.default_value || "").trim();
        if (txt && txt !== "—") freq.set(txt, (freq.get(txt) || 0) + 1);
      });
      const distinct = Array.from(freq.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => a.value.localeCompare(b.value, "az"));
      meta[`__custom__:${col.column_key}`] = {
        distinct,
        useDropdown: distinct.length >= 2 && distinct.length <= 14 && distinct.every((d) => d.value.length <= 42),
      };
    }
    return meta;
  }, [rows, visibleBuiltinCols, schema.columns, schema.values, formatRawCell]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const activeEntries = Object.entries(colFilters).filter(([, v]) => v.trim() !== "");

    let out = rows.filter((row, idx) => {
      const rid = String(row?.id ?? row?.employee_id ?? row?.plate ?? row?.number ?? idx);

      if (q) {
        const builtinHit = Object.values(row || {}).some((v) => formatRawCell(v).toLowerCase().includes(q));
        const customHit = schema.columns.some((col) => {
          const cell = schema.values[rid]?.[col.column_key];
          const val = String(cell?.file_name || cell?.value || col.default_value || "").toLowerCase();
          return val.includes(q);
        });
        if (!builtinHit && !customHit) return false;
      }

      for (const [k, filterVal] of activeEntries) {
        if (k.startsWith("__custom__:")) {
          const cKey = k.slice(11);
          const col = schema.columns.find((x) => x.column_key === cKey);
          const cell = schema.values[rid]?.[cKey];
          const cellText = String(cell?.file_name || cell?.value || col?.default_value || "");
          if (!matchesCellFilter(cellText, filterVal)) return false;
        } else {
          const cellText = formatRawCell(row?.[k]);
          if (!matchesCellFilter(cellText, filterVal)) return false;
        }
      }
      return true;
    });

    if (sortCol) {
      const { key, dir } = sortCol;
      out = [...out].sort((a, b) => {
        const va = a?.[key];
        const vb = b?.[key];
        const na = typeof va === "number" ? va : Number(String(va ?? "").replace(",", "."));
        const nb = typeof vb === "number" ? vb : Number(String(vb ?? "").replace(",", "."));
        if (Number.isFinite(na) && Number.isFinite(nb) && va !== "" && vb !== "" && va !== null && vb !== null) {
          return dir === "asc" ? na - nb : nb - na;
        }
        const sa = formatRawCell(va);
        const sb = formatRawCell(vb);
        return dir === "asc" ? sa.localeCompare(sb, "az") : sb.localeCompare(sa, "az");
      });
    }
    return out;
  }, [rows, search, colFilters, sortCol, schema.columns, schema.values, formatRawCell]);

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; value: string; onClear: () => void }> = [];
    if (search.trim()) {
      chips.push({ key: "__q__", label: "Axtarış", value: search.trim(), onClear: () => setSearch("") });
    }
    for (const [k, v] of Object.entries(colFilters)) {
      if (!v.trim()) continue;
      const lbl = k.startsWith("__custom__:")
        ? schema.columns.find((x) => x.column_key === k.slice(11))?.label || k.slice(11)
        : visibleBuiltinCols.find((x) => x.key === k)?.label || k;
      chips.push({
        key: k,
        label: lbl,
        value: v.startsWith("__eq__:") ? v.slice(7) : v,
        onClear: () =>
          setColFilters((prev) => {
            const next = { ...prev };
            delete next[k];
            return next;
          }),
      });
    }
    return chips;
  }, [search, colFilters, schema.columns, visibleBuiltinCols]);

  const toggleSort = (colKey: string) => {
    setSortCol((prev) => {
      if (!prev || prev.key !== colKey) return { key: colKey, dir: "asc" };
      if (prev.dir === "asc") return { key: colKey, dir: "desc" };
      return null;
    });
  };

  const handleExportCsv = () => {
    const customCols = schema.columns || [];
    const header = [
      ...tableDef.columns.map((c) => `"${c.label.replace(/"/g, '""')}"`),
      ...customCols.map((c) => `"${c.label.replace(/"/g, '""')}"`),
    ].join(",");
    const body = filtered
      .map((row, idx) => {
        const rid = String(row?.id ?? row?.employee_id ?? row?.plate ?? row?.number ?? idx);
        const builtinVals = tableDef.columns.map((c) => {
          const v = row?.[c.key];
          const text = Array.isArray(v) ? v.join(", ") : String(v ?? "");
          return `"${text.replace(/"/g, '""')}"`;
        });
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
                <Eye className="w-3 h-3" /> {canEditRows ? "Sətirə klik → Detallar · Redaktə et" : "Sətirə klik → Detallar"}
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
          {embedded && onSwitchToOperations ? (
            <button
              type="button"
              onClick={onSwitchToOperations}
              className="uyol-btn-primary px-3.5 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Əməliyyat hissəsinə qayıt</span>
            </button>
          ) : (
            showEditJump &&
            tableDef.taskPageId && (
              <button
                type="button"
                onClick={() => onOpenTaskPage(tableDef.taskPageId!)}
                className="uyol-btn-primary px-3.5 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>{tableDef.taskPageLabel || "Tapşırıq səhifəsinə keç"}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )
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
        <div className="p-3.5 border-b border-[#ECECF2] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Bütün sütunlarda axtar..."
                  className="uyol-input pl-8 pr-7 py-1.5 text-[12px] w-64"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#777777] hover:text-[#1E1E1E] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowColFilters((v) => !v)}
                className={`px-3 py-1.5 rounded-[9px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  showColFilters || activeFilterChips.length > 0
                    ? "bg-[#0F172A] text-[#38BDF8]"
                    : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E6E6EE]"
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>Sütun Filtrləri ({visibleBuiltinCols.length + schema.columns.length})</span>
                {activeFilterChips.length > 0 && (
                  <span className="px-1.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-bold">
                    {activeFilterChips.length}
                  </span>
                )}
              </button>
              {activeFilterChips.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setColFilters({});
                  }}
                  className="px-2.5 py-1.5 rounded-[9px] bg-red-50 hover:bg-red-100 text-red-700 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Sıfırla
                </button>
              )}
            </div>
            <div className="text-[12px] text-[#555555]">
              Göstərilir: <b className="text-[#1E1E1E]">{filtered.length}</b> / {rows.length} sətir
              {schema.columns.length > 0 && (
                <span className="ml-2 px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-bold">
                  +{schema.columns.length} xüsusi sütun
                </span>
              )}
            </div>
          </div>

          {activeFilterChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeFilterChips.map((ch) => (
                <span
                  key={ch.key}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0F172A] text-[#38BDF8] text-[11px] font-semibold"
                >
                  <span className="text-white/75">{ch.label}:</span>
                  <span>{ch.value}</span>
                  <button type="button" onClick={ch.onClear} className="ml-0.5 hover:text-white cursor-pointer">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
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
                  {visibleBuiltinCols.map((c) => (
                    <th key={c.key} className="px-4 py-2.5 font-medium whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleSort(c.key)}
                        className="inline-flex items-center gap-1 hover:text-[#DDF32C] cursor-pointer"
                        title="Sıralamaq üçün klikləyin"
                      >
                        <span>{c.label}</span>
                        {sortCol?.key === c.key ? (
                          sortCol.dir === "asc" ? (
                            <ArrowUp className="w-3 h-3 text-[#DDF32C]" />
                          ) : (
                            <ArrowDown className="w-3 h-3 text-[#DDF32C]" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-40" />
                        )}
                      </button>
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
                  {canEditRows && (
                    <th className="px-4 py-2.5 font-medium whitespace-nowrap text-right">
                      Redaktə
                    </th>
                  )}
                </tr>

                {/* Per-Column Filter Row inside <thead> */}
                {showColFilters && (
                  <tr className="bg-[#F4F6FA] border-b border-[#DCE2EC]">
                    {visibleBuiltinCols.map((c) => {
                      const cm = columnMetaMap[c.key];
                      const fv = colFilters[c.key] || "";
                      const active = fv.trim() !== "";
                      return (
                        <th key={`flt-${c.key}`} className="px-2.5 py-2 font-normal">
                          {cm?.useDropdown ? (
                            <select
                              value={fv}
                              onChange={(e) =>
                                setColFilters((prev) => ({ ...prev, [c.key]: e.target.value }))
                              }
                              className={`w-full min-w-[115px] rounded-[7px] border px-2 py-1 text-[11px] text-[#1E1E1E] ${
                                active
                                  ? "border-[#0284C7] bg-[#E0F2FE] font-semibold"
                                  : "border-[#D5DBE6] bg-white"
                              }`}
                            >
                              <option value="">Hamısı</option>
                              {cm.distinct.map((d) => (
                                <option key={d.value} value={`__eq__:${d.value}`}>
                                  {d.value} ({d.count})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              value={fv}
                              onChange={(e) =>
                                setColFilters((prev) => ({ ...prev, [c.key]: e.target.value }))
                              }
                              placeholder="Filtr..."
                              className={`w-full min-w-[100px] rounded-[7px] border px-2 py-1 text-[11px] text-[#1E1E1E] placeholder:text-[#8A94A6] ${
                                active
                                  ? "border-[#0284C7] bg-[#E0F2FE] font-semibold"
                                  : "border-[#D5DBE6] bg-white"
                              }`}
                            />
                          )}
                        </th>
                      );
                    })}
                    {schema.columns.map((col) => {
                      const fKey = `__custom__:${col.column_key}`;
                      const cm = columnMetaMap[fKey];
                      const fv = colFilters[fKey] || "";
                      const active = fv.trim() !== "";
                      return (
                        <th key={`flt-c-${col.id}`} className="px-2.5 py-2 font-normal">
                          {cm?.useDropdown ? (
                            <select
                              value={fv}
                              onChange={(e) =>
                                setColFilters((prev) => ({ ...prev, [fKey]: e.target.value }))
                              }
                              className={`w-full min-w-[110px] rounded-[7px] border px-2 py-1 text-[11px] text-[#1E1E1E] ${
                                active
                                  ? "border-[#0284C7] bg-[#E0F2FE] font-semibold"
                                  : "border-[#D5DBE6] bg-white"
                              }`}
                            >
                              <option value="">Hamısı</option>
                              {cm.distinct.map((d) => (
                                <option key={d.value} value={`__eq__:${d.value}`}>
                                  {d.value} ({d.count})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              value={fv}
                              onChange={(e) =>
                                setColFilters((prev) => ({ ...prev, [fKey]: e.target.value }))
                              }
                              placeholder="Filtr..."
                              className={`w-full min-w-[95px] rounded-[7px] border px-2 py-1 text-[11px] text-[#1E1E1E] placeholder:text-[#8A94A6] ${
                                active
                                  ? "border-[#0284C7] bg-[#E0F2FE] font-semibold"
                                  : "border-[#D5DBE6] bg-white"
                              }`}
                            />
                          )}
                        </th>
                      );
                    })}
                    <th className="px-2.5 py-2 text-[10.5px] font-medium text-[#64748B]">—</th>
                    {canEditRows && (
                      <th className="px-2.5 py-2 text-[10.5px] font-medium text-[#64748B] text-right">—</th>
                    )}
                  </tr>
                )}
              </thead>
              <tbody className="divide-y divide-[#ECECF2]">
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={
                        tableDef.columns.filter((c) => !schema.hiddenColumns.includes(c.key)).length +
                        schema.columns.length +
                        1 +
                        (canEditRows ? 1 : 0)
                      }
                      className="px-4 py-10 text-center text-[#666666]"
                    >
                      Bu cədvəldə hələ məlumat yoxdur.
                    </td>
                  </tr>
                ) : (
                  filtered.map((row, idx) => {
                    const rid = String(row?.id ?? row?.employee_id ?? row?.plate ?? row?.number ?? idx);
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

                    const openRowDetails = () => {
                      const detailFields: DetailFieldItem[] = [
                        ...tableDef.columns.map((c) => ({
                          label: c.label,
                          value: formatRawCell(row?.[c.key]) || "—",
                        })),
                        ...schema.columns.map((col) => {
                          const cell = schema.values[rid]?.[col.column_key];
                          const eff = cell?.file_name || cell?.value || col.default_value || "—";
                          return { label: col.label, value: String(eff), isCustom: true };
                        }),
                      ];
                      const firstVal = detailFields[0]?.value;
                      setDetailsTarget({
                        row,
                        rid,
                        title: firstVal && firstVal !== "—" ? firstVal : tableDef.label,
                        fields: detailFields,
                        linkedDocs: uniqueLinks,
                      });
                    };

                    return (
                      <tr
                        key={rid}
                        onClick={(e) => {
                          const t = e.target as HTMLElement | null;
                          if (t?.closest("button, a, input, select, textarea")) return;
                          openRowDetails();
                        }}
                        title="Detallara baxmaq üçün sətrin üzərinə klikləyin"
                        className="hover:bg-[#F0F9FF]/60 cursor-pointer transition-colors"
                      >
                        {tableDef.columns
                          .filter((c) => !schema.hiddenColumns.includes(c.key))
                          .map((c) => {
                            const raw = row?.[c.key];
                            const formatCell = (val: any): string => {
                              if (val === null || val === undefined || val === "") return "—";
                              if (typeof val === "boolean") return val ? "Bəli" : "Xeyr";
                              if (typeof val === "number") {
                                return val.toLocaleString("az-AZ", { maximumFractionDigits: 2 });
                              }
                              if (Array.isArray(val)) {
                                return val.length ? val.map((x) => formatCell(x)).join(", ") : "—";
                              }
                              if (typeof val === "object") {
                                return JSON.stringify(val);
                              }
                              const s = String(val);
                              if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) {
                                return s.slice(0, 16).replace("T", " ");
                              }
                              return s;
                            };
                            const display = formatCell(raw);
                            const isBadgeCol =
                              c.key === "status" ||
                              c.key === "stage" ||
                              c.key === "payment_status" ||
                              c.key === "esign_status" ||
                              c.key === "corridor_lane" ||
                              c.key === "priority" ||
                              c.key === "aetr_violation";
                            if (isBadgeCol && display !== "—") {
                              const dl = display.toLowerCase();
                              let badgeCls = "bg-slate-100 text-slate-800 border-slate-200";
                              if (
                                [
                                  "active",
                                  "aktiv",
                                  "paid",
                                  "ödənilib",
                                  "signed",
                                  "approved",
                                  "released",
                                  "won",
                                  "done",
                                  "closed",
                                  "green",
                                  "posted",
                                  "converted",
                                  "accepted",
                                  "completed",
                                ].some((k) => dl.includes(k))
                              ) {
                                badgeCls = "bg-emerald-50 text-emerald-800 border-emerald-200";
                              } else if (
                                [
                                  "draft",
                                  "pending",
                                  "preparing",
                                  "yellow",
                                  "probation",
                                  "invited",
                                  "new",
                                  "gözləyir",
                                  "calculated",
                                  "medium",
                                ].some((k) => dl.includes(k))
                              ) {
                                badgeCls = "bg-amber-50 text-amber-900 border-amber-200";
                              } else if (
                                ["sent", "open", "in_progress", "negotiation", "contacted", "submitted", "review"].some(
                                  (k) => dl.includes(k)
                                )
                              ) {
                                badgeCls = "bg-sky-50 text-sky-900 border-sky-200";
                              } else if (
                                [
                                  "red",
                                  "rejected",
                                  "terminated",
                                  "suspended",
                                  "expired",
                                  "lost",
                                  "urgent",
                                  "high",
                                  "storno",
                                  "cancelled",
                                  "unpaid",
                                  "bəli",
                                ].some((k) => dl.includes(k))
                              ) {
                                badgeCls = "bg-red-50 text-red-800 border-red-200";
                              }
                              return (
                                <td key={c.key} className="px-4 py-2.5 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold ${badgeCls}`}
                                  >
                                    {display}
                                  </span>
                                </td>
                              );
                            }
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
                          {uniqueLinks.length === 0 ? (
                            <span className="text-[#999999]">—</span>
                          ) : (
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
                          )}
                        </td>
                        {canEditRows && (
                          <td className="px-4 py-2.5 whitespace-nowrap text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditTarget(row);
                              }}
                              className="px-2.5 py-1 rounded-[8px] bg-[#1E1E1E] hover:bg-[#333333] text-[#DDF32C] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Redaktə et</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Row Details Pop-up */}
      <RecordDetailsModal
        open={Boolean(detailsTarget)}
        onClose={() => setDetailsTarget(null)}
        title={detailsTarget?.title || tableDef.label}
        subtitle={tableDef.label}
        fields={detailsTarget?.fields || []}
        linkedDocs={detailsTarget?.linkedDocs}
        canEdit={canEditRows}
        onOpenEdit={() => {
          if (!detailsTarget) return;
          const targetRow = detailsTarget.row;
          setDetailsTarget(null);
          setEditTarget(targetRow);
        }}
      />

      {/* Row Edit (Update) Pop-up */}
      {canEditRows && (
        <RecordEditModal
          open={Boolean(editTarget)}
          onClose={() => setEditTarget(null)}
          tableId={tableDef.id}
          initialRecord={editTarget}
          financeRole={financeRole}
          onNotify={onNotify}
          onSaved={() => {
            loadRows();
          }}
        />
      )}
    </div>
  );
}
