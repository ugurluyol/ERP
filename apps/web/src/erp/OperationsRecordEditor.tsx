"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Edit3,
  Eye,
  Paperclip,
  Plus,
  Save,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { apiFetch, financeFetch, resolveDocumentMediaUrl } from "@/lib/api";

type FieldKind = "text" | "number" | "date" | "select" | "textarea" | "checkbox";

interface FieldDef {
  key: string;
  label: string;
  kind: FieldKind;
  options?: Array<{ value: string; label: string }>;
  placeholder?: string;
}

interface QuickActionDef {
  id: string;
  label: string;
  variant?: "primary" | "dark" | "secondary" | "danger";
  visibleWhen?: (rec: any) => boolean;
  run: (rec: any, ctx: { financeRole: string }) => Promise<string>;
}

export interface TableEditorSpec {
  tableId: string;
  label: string;
  service: "admin" | "tasks" | "finance" | "hr" | "legal" | "crm" | "webpage" | "tracking";
  listEndpoint: string;
  extractItems: (data: any) => any[];
  getRowId: (rec: any) => string;
  getRowLabel: (rec: any) => string;
  getRowBadge?: (rec: any) => string;
  /** Keys used to match a DOM table row's visible text back to this backend record */
  matchKeys: string[];
  fields: FieldDef[];
  save?: (
    rec: any,
    draft: Record<string, any>,
    ctx: { financeRole: string }
  ) => Promise<string>;
  quickActions?: QuickActionDef[];
  supportsTripItemAdd?: boolean;
}

function cleanPatch(draft: Record<string, any>, fields: FieldDef[]): Record<string, any> {
  const out: Record<string, any> = {};
  for (const f of fields) {
    const v = draft[f.key];
    if (v === undefined) continue;
    if (f.kind === "checkbox") {
      out[f.key] = Boolean(v);
    } else if (f.kind === "number") {
      if (v === "" || v === null) continue;
      const n = Number(v);
      if (Number.isFinite(n)) out[f.key] = n;
    } else if (f.kind === "date") {
      if (String(v || "").trim()) out[f.key] = String(v).trim();
    } else {
      out[f.key] = v === null ? "" : String(v);
    }
  }
  return out;
}

const TABLE_EDITOR_SPECS: Record<string, TableEditorSpec> = {
  admin_accounts: {
    tableId: "admin_accounts",
    label: "İstifadəçi Hesabı",
    service: "admin",
    listEndpoint: "/api/v1/auth/accounts",
    extractItems: (d) => d?.accounts || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.full_name || r.email} (${r.email})`,
    getRowBadge: (r) => `${r.role_name || r.role_code} · ${r.status}`,
    matchKeys: ["email", "personal_email", "full_name", "id"],
    fields: [
      { key: "full_name", label: "Ad Soyad", kind: "text" },
      { key: "personal_email", label: "Şəxsi / Əsas E-poçt", kind: "text" },
      { key: "phone", label: "Telefon", kind: "text" },
      { key: "department", label: "Şöbə", kind: "text" },
      { key: "position", label: "Vəzifə", kind: "text" },
      {
        key: "status",
        label: "Status",
        kind: "select",
        options: [
          { value: "active", label: "Aktiv" },
          { value: "suspended", label: "Dayandırılıb" },
          { value: "invited", label: "Dəvət gözləyir" },
        ],
      },
    ],
    save: async (rec, draft) => {
      const body = cleanPatch(draft, TABLE_EDITOR_SPECS.admin_accounts.fields);
      await apiFetch(`/api/v1/auth/accounts/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      return `${rec.full_name || rec.email} hesabı yeniləndi.`;
    },
    quickActions: [
      {
        id: "reset_pw",
        label: "Şifrə Linki Göndər",
        variant: "dark",
        run: async (rec) => {
          await apiFetch(`/api/v1/auth/accounts/${rec.id}/reset-password`, { method: "POST" });
          return `Şifrə təyin etmə linki ${rec.primary_email || rec.personal_email || rec.email} ünvanına göndərildi.`;
        },
      },
      {
        id: "resend_otp",
        label: "OTP Yenidən Göndər",
        variant: "secondary",
        visibleWhen: (rec) => rec.status === "pending_otp" || !rec.email_verified,
        run: async (rec) => {
          await apiFetch(`/api/v1/auth/accounts/${rec.id}/resend-otp`, { method: "POST" });
          return `Yeni OTP kodu ${rec.primary_email || rec.email} ünvanına göndərildi.`;
        },
      },
      {
        id: "revoke_sess",
        label: "Sessiyaları Bağla",
        variant: "secondary",
        run: async (rec) => {
          await apiFetch(`/api/v1/auth/accounts/${rec.id}/revoke-sessions`, { method: "POST" });
          return `${rec.full_name} hesabının bütün aktiv sessiyaları bağlandı.`;
        },
      },
      {
        id: "unlock",
        label: "Kilidi Aç",
        variant: "secondary",
        run: async (rec) => {
          await apiFetch(`/api/v1/auth/accounts/${rec.id}/unlock`, { method: "POST" });
          return `${rec.full_name} hesabının kilidi açıldı.`;
        },
      },
    ],
  },

  admin_roles: {
    tableId: "admin_roles",
    label: "Rol",
    service: "admin",
    listEndpoint: "/api/v1/auth/roles",
    extractItems: (d) => d?.roles || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.name} (${r.code})`,
    getRowBadge: (r) => String(r.scope || ""),
    matchKeys: ["code", "name", "id"],
    fields: [
      { key: "name", label: "Rolun Adı", kind: "text" },
      { key: "description", label: "Təsvir", kind: "textarea" },
    ],
    save: async (rec, draft) => {
      const body = cleanPatch(draft, TABLE_EDITOR_SPECS.admin_roles.fields);
      await apiFetch(`/api/v1/auth/roles/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      return `${draft.name || rec.name} rolu yeniləndi.`;
    },
  },

  admin_balance: {
    tableId: "admin_balance",
    label: "Balans Əməliyyatı",
    service: "admin",
    listEndpoint: "/api/v1/admin/balance",
    extractItems: (d) => d?.transactions || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.reference_code} · ${r.amount} ${r.currency}`,
    getRowBadge: (r) => String(r.status || ""),
    matchKeys: ["reference_code", "description", "id"],
    fields: [],
    quickActions: [
      {
        id: "cancel_tx",
        label: "Gözləyən Sorğunu Ləğv Et",
        variant: "danger",
        visibleWhen: (rec) => rec.status === "pending",
        run: async (rec) => {
          await apiFetch(`/api/v1/admin/balance/transactions/${rec.id}/cancel`, { method: "POST" });
          return `${rec.reference_code} sorğusu ləğv edildi.`;
        },
      },
    ],
  },

  tasks_items: {
    tableId: "tasks_items",
    label: "Tapşırıq",
    service: "tasks",
    listEndpoint: "/api/v1/tasks/items",
    extractItems: (d) => (Array.isArray(d) ? d : d?.items || d?.tasks || []),
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.task_code || ""} · ${r.title}`,
    getRowBadge: (r) => `${r.priority} · ${r.status}`,
    matchKeys: ["task_code", "title", "id"],
    fields: [
      { key: "title", label: "Başlıq", kind: "text" },
      { key: "category", label: "Kateqoriya", kind: "text" },
      { key: "assignee_name", label: "Məsul şəxs", kind: "text" },
      {
        key: "priority",
        label: "Prioritet",
        kind: "select",
        options: [
          { value: "low", label: "Aşağı" },
          { value: "medium", label: "Orta" },
          { value: "high", label: "Yüksək" },
          { value: "urgent", label: "Təcili" },
        ],
      },
      {
        key: "status",
        label: "Status",
        kind: "select",
        options: [
          { value: "backlog", label: "Gözləyir" },
          { value: "todo", label: "Ediləcək" },
          { value: "in_progress", label: "İcradadır" },
          { value: "review", label: "Yoxlanılır" },
          { value: "done", label: "Tamamlandı" },
        ],
      },
      { key: "due_date", label: "Son tarix", kind: "date" },
      { key: "description", label: "Təsvir", kind: "textarea" },
    ],
    save: async (rec, draft) => {
      const body = cleanPatch(draft, TABLE_EDITOR_SPECS.tasks_items.fields);
      await apiFetch(`/api/v1/tasks/items/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      return `${draft.title || rec.title} tapşırığı yeniləndi.`;
    },
  },

  fin_trips_tbl: {
    tableId: "fin_trips_tbl",
    label: "Reys Rentabelliyi (P&L)",
    service: "finance",
    listEndpoint: "/api/v1/finance/trips",
    extractItems: (d) => d?.trips || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.shipment_code} · ${r.customer_name}`,
    getRowBadge: (r) => `Marja: ${Number(r.margin_pct || 0).toFixed(1)}% · ${r.status}`,
    matchKeys: ["shipment_code", "route_label", "customer_name", "id"],
    fields: [
      {
        key: "status",
        label: "Reys P&L Statusu",
        kind: "select",
        options: [
          { value: "open", label: "Açıq (open)" },
          { value: "closed", label: "Bağlı (closed)" },
        ],
      },
      { key: "pod_uploaded", label: "POD sənədi yüklənib", kind: "checkbox" },
      { key: "pod_document_ref", label: "POD sənəd referansı / №", kind: "text", placeholder: "CMR-2026-..." },
    ],
    save: async (rec, draft, { financeRole }) => {
      await Promise.all([
        financeFetch(`/api/v1/finance/trips/${rec.id}/status`, financeRole, {
          method: "PATCH",
          body: JSON.stringify({ status: draft.status || "open" }),
        }),
        financeFetch(`/api/v1/finance/trips/${rec.id}/pod`, financeRole, {
          method: "PATCH",
          body: JSON.stringify({
            pod_uploaded: Boolean(draft.pod_uploaded),
            pod_document_ref: String(draft.pod_document_ref || ""),
          }),
        }),
      ]);
      return `${rec.shipment_code} reys kartı yeniləndi.`;
    },
    supportsTripItemAdd: true,
  },

  invoices: {
    tableId: "invoices",
    label: "Faktura & e-Qaimə",
    service: "finance",
    listEndpoint: "/api/v1/finance/invoices",
    extractItems: (d) => d?.invoices || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.invoice_number} · ${r.counterparty_name} (${r.total_orig} ${r.currency})`,
    getRowBadge: (r) => `${r.status} · e-Qaimə: ${r.eqaime_status}`,
    matchKeys: ["invoice_number", "eqaime_number", "counterparty_name", "id"],
    fields: [],
    quickActions: [
      {
        id: "post_inv",
        label: "Təsdiqlə (Post)",
        variant: "primary",
        visibleWhen: (rec) => rec.status === "draft",
        run: async (rec, { financeRole }) => {
          await financeFetch(`/api/v1/finance/invoices/${rec.id}/post`, financeRole, { method: "POST" });
          return `${rec.invoice_number} təsdiqləndi və mühasibat jurnalına işləndi.`;
        },
      },
      {
        id: "send_eqaime",
        label: "e-Qaimə Göndər",
        variant: "dark",
        visibleWhen: (rec) => rec.status === "posted" && rec.eqaime_status === "approved",
        run: async (rec, { financeRole }) => {
          await financeFetch(`/api/v1/finance/invoices/${rec.id}/eqaime`, financeRole, {
            method: "PATCH",
            body: JSON.stringify({ eqaime_status: "sent_to_eqaime" }),
          });
          return `${rec.invoice_number} e-Qaimə sisteminə göndərildi.`;
        },
      },
      {
        id: "sign_eqaime",
        label: "e-Qaimə İmzala",
        variant: "primary",
        visibleWhen: (rec) => rec.status === "posted" && rec.eqaime_status === "sent_to_eqaime",
        run: async (rec, { financeRole }) => {
          await financeFetch(`/api/v1/finance/invoices/${rec.id}/eqaime`, financeRole, {
            method: "PATCH",
            body: JSON.stringify({ eqaime_status: "signed" }),
          });
          return `${rec.invoice_number} e-Qaimə imzalandı.`;
        },
      },
      {
        id: "storno_inv",
        label: "Storno Et",
        variant: "danger",
        visibleWhen: (rec) => rec.status === "posted" && Number(rec.paid_orig || 0) === 0,
        run: async (rec, { financeRole }) => {
          await financeFetch(`/api/v1/finance/invoices/${rec.id}/storno`, financeRole, {
            method: "POST",
            body: JSON.stringify({ reason: "Cədvəl redaktə pəncərəsindən Storno edildi" }),
          });
          return `${rec.invoice_number} Storno edildi.`;
        },
      },
      {
        id: "del_draft",
        label: "Qaralamanı Sil",
        variant: "danger",
        visibleWhen: (rec) => rec.status === "draft",
        run: async (rec, { financeRole }) => {
          await financeFetch(`/api/v1/finance/invoices/${rec.id}`, financeRole, { method: "DELETE" });
          return `${rec.invoice_number} qaralaması silindi.`;
        },
      },
    ],
  },

  fin_counterparties: {
    tableId: "fin_counterparties",
    label: "Kontragent (AR/AP)",
    service: "finance",
    listEndpoint: "/api/v1/finance/counterparties",
    extractItems: (d) => d?.counterparties || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.name} (VÖEN: ${r.voen || "—"})`,
    getRowBadge: (r) => `${r.counterparty_type} · ${r.net_balance_azn} AZN`,
    matchKeys: ["code", "voen", "name", "id"],
    fields: [
      { key: "name", label: "Kontragent Adı", kind: "text" },
      { key: "voen", label: "VÖEN", kind: "text" },
      {
        key: "tax_regime",
        label: "Vergi Rejimi",
        kind: "select",
        options: [
          { value: "vat_payer", label: "ƏDV ödəyicisi" },
          { value: "simplified", label: "Sadələşdirilmiş" },
          { value: "non_resident", label: "Qeyri-rezident" },
        ],
      },
      {
        key: "default_currency",
        label: "Əsas Valyuta",
        kind: "select",
        options: [
          { value: "AZN", label: "AZN" },
          { value: "USD", label: "USD" },
          { value: "EUR", label: "EUR" },
          { value: "TRY", label: "TRY" },
        ],
      },
      { key: "payment_term_days", label: "Ödəniş Müddəti (gün)", kind: "number" },
      { key: "bank_iban", label: "Bank IBAN", kind: "text" },
      { key: "contact_phone", label: "Telefon", kind: "text" },
      { key: "contact_email", label: "E-poçt", kind: "text" },
    ],
    save: async (rec, draft, { financeRole }) => {
      const body = cleanPatch(draft, TABLE_EDITOR_SPECS.fin_counterparties.fields);
      await financeFetch(`/api/v1/finance/counterparties/${rec.id}`, financeRole, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      return `${draft.name || rec.name} kontragenti yeniləndi.`;
    },
  },

  fin_payments: {
    tableId: "fin_payments",
    label: "Ödəniş",
    service: "finance",
    listEndpoint: "/api/v1/finance/payments",
    extractItems: (d) => d?.payments || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.payment_number} · ${r.counterparty_name} (${r.amount_orig} ${r.currency})`,
    getRowBadge: (r) => `${r.direction} · ${r.status}`,
    matchKeys: ["payment_number", "bank_reference", "counterparty_name", "id"],
    fields: [],
    quickActions: [
      {
        id: "storno_pay",
        label: "Ödənişi Storno Et",
        variant: "danger",
        visibleWhen: (rec) => rec.status === "posted",
        run: async (rec, { financeRole }) => {
          await financeFetch(`/api/v1/finance/payments/${rec.id}/storno`, financeRole, {
            method: "POST",
            body: JSON.stringify({ reason: "Cədvəl redaktə pəncərəsindən Storno edildi" }),
          });
          return `${rec.payment_number} ödənişi Storno edildi.`;
        },
      },
    ],
  },

  fin_driver_settlements: {
    tableId: "fin_driver_settlements",
    label: "Sürücü Hesablaşması",
    service: "finance",
    listEndpoint: "/api/v1/finance/drivers/settlements",
    extractItems: (d) => d?.settlements || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.driver_name} (${r.vehicle_plate}) · ${r.net_payable_azn} AZN`,
    getRowBadge: (r) => String(r.status || ""),
    matchKeys: ["driver_name", "vehicle_plate", "period_label", "id"],
    fields: [
      {
        key: "status",
        label: "Hesablaşma Statusu",
        kind: "select",
        options: [
          { value: "calculated", label: "Hesablanıb" },
          { value: "approved", label: "Təsdiqlənib" },
          { value: "paid", label: "Ödənilib" },
        ],
      },
    ],
    save: async (rec, draft, { financeRole }) => {
      await financeFetch(`/api/v1/finance/drivers/settlements/${rec.id}`, financeRole, {
        method: "PATCH",
        body: JSON.stringify({ status: draft.status }),
      });
      return `${rec.driver_name} hesablaşma statusu yeniləndi.`;
    },
  },

  employees: {
    tableId: "employees",
    label: "Əməkdaş",
    service: "hr",
    listEndpoint: "/api/v1/hr/employees",
    extractItems: (d) => d?.employees || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.full_name} (${r.employee_code})`,
    getRowBadge: (r) => `${r.department} · ${r.status}`,
    matchKeys: ["employee_code", "fin_code", "email", "full_name", "id"],
    fields: [
      { key: "first_name", label: "Ad", kind: "text" },
      { key: "last_name", label: "Soyad", kind: "text" },
      { key: "department", label: "Şöbə", kind: "text" },
      { key: "position", label: "Vəzifə", kind: "text" },
      { key: "phone", label: "Telefon", kind: "text" },
      { key: "email", label: "E-poçt", kind: "text" },
      { key: "base_salary_azn", label: "Əsas Maaş (AZN)", kind: "number" },
      {
        key: "pay_model",
        label: "Ödəniş Modeli",
        kind: "select",
        options: [
          { value: "monthly_salary", label: "Aylıq ştat maaşı" },
          { value: "trip_based", label: "Sürücü (Reys haqqı)" },
        ],
      },
      { key: "manager_commission_pct", label: "Menecer Payı (%)", kind: "number" },
      { key: "bank_iban", label: "Bank IBAN", kind: "text" },
      {
        key: "status",
        label: "Status",
        kind: "select",
        options: [
          { value: "active", label: "Aktiv" },
          { value: "probation", label: "Sınaq" },
          { value: "on_leave", label: "Məzuniyyətdə" },
          { value: "terminated", label: "İşdən çıxarılıb" },
        ],
      },
      { key: "notes", label: "Qeyd", kind: "text" },
    ],
    save: async (rec, draft) => {
      const body = cleanPatch(draft, TABLE_EDITOR_SPECS.employees.fields);
      await apiFetch(`/api/v1/hr/employees/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      return `${rec.full_name} əməkdaş kartı yeniləndi.`;
    },
  },

  hr_candidates: {
    tableId: "hr_candidates",
    label: "Namizəd",
    service: "hr",
    listEndpoint: "/api/v1/hr/recruitment",
    extractItems: (d) => d?.candidates || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.full_name} — ${r.vacancy_title}`,
    getRowBadge: (r) => (r.hired_employee_id ? "İşə qəbul edilib" : String(r.stage || "")),
    matchKeys: ["phone", "full_name", "vacancy_title", "id"],
    fields: [
      {
        key: "stage",
        label: "İşə Qəbul Mərhələsi",
        kind: "select",
        options: [
          { value: "new", label: "Yeni" },
          { value: "interview", label: "Müsahibə" },
          { value: "driving_test", label: "Sürüş testi" },
          { value: "offer", label: "Təklif" },
          { value: "hired", label: "Qəbul edildi" },
          { value: "rejected", label: "İmtina" },
        ],
      },
    ],
    save: async (rec, draft) => {
      await apiFetch(`/api/v1/hr/candidates/${rec.id}/stage`, {
        method: "PATCH",
        body: JSON.stringify({ stage: draft.stage }),
      });
      return `${rec.full_name} namizəd mərhələsi yeniləndi.`;
    },
    quickActions: [
      {
        id: "hire_cand",
        label: "Bir Kliklə İşə Qəbul Et → Əməkdaş",
        variant: "primary",
        visibleWhen: (rec) => !rec.hired_employee_id,
        run: async (rec) => {
          const res = await apiFetch<any>(`/api/v1/hr/candidates/${rec.id}/hire`, { method: "POST" });
          return `${res.full_name || rec.full_name} işə qəbul edildi (${res.employee_code || ""})!`;
        },
      },
    ],
  },

  payroll: {
    tableId: "payroll",
    label: "Maaş Qeydi",
    service: "hr",
    listEndpoint: "/api/v1/hr/payroll",
    extractItems: (d) => d?.records || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.period_month} · ${r.employee_name} (Netto: ${r.net_payable_azn} AZN)`,
    getRowBadge: (r) => String(r.status || ""),
    matchKeys: ["employee_name", "period_month", "department", "id"],
    fields: [
      { key: "base_salary_azn", label: "Əsas Maaş (AZN)", kind: "number" },
      { key: "trip_bonus_azn", label: "Reys / KPI Bonus (AZN)", kind: "number" },
      { key: "overtime_pay_azn", label: "Overtime (AZN)", kind: "number" },
      { key: "per_diem_azn", label: "Ezamiyyət (AZN)", kind: "number" },
      { key: "deductions_fines_azn", label: "Tutulma / Cərimə (AZN)", kind: "number" },
      {
        key: "status",
        label: "Ödəniş Statusu",
        kind: "select",
        options: [
          { value: "draft", label: "Qaralama (draft)" },
          { value: "approved", label: "Təsdiqlənib (approved)" },
          { value: "paid", label: "Ödənilib (paid)" },
        ],
      },
      { key: "notes", label: "Qeyd", kind: "text" },
    ],
    save: async (rec, draft) => {
      const body = cleanPatch(draft, TABLE_EDITOR_SPECS.payroll.fields);
      await apiFetch(`/api/v1/hr/payroll/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      return `${rec.employee_name} (${rec.period_month}) maaş qeydi yeniləndi.`;
    },
  },

  hr_leaves: {
    tableId: "hr_leaves",
    label: "Məzuniyyət & Ezamiyyət",
    service: "hr",
    listEndpoint: "/api/v1/hr/leaves",
    extractItems: (d) => d?.leaves || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.employee_name} · ${r.start_date} → ${r.end_date}`,
    getRowBadge: (r) => String(r.status || ""),
    matchKeys: ["employee_name", "start_date", "destination_or_reason", "id"],
    fields: [
      {
        key: "status",
        label: "Qərar / Status",
        kind: "select",
        options: [
          { value: "approved", label: "Təsdiqlə (approved)" },
          { value: "rejected", label: "İmtina et (rejected)" },
        ],
      },
    ],
    save: async (rec, draft) => {
      await apiFetch(`/api/v1/hr/leaves/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: draft.status || "approved" }),
      });
      return `${rec.employee_name} müraciəti yeniləndi.`;
    },
  },

  hr_birthdays: {
    tableId: "hr_birthdays",
    label: "Doğum Tarixi",
    service: "hr",
    listEndpoint: "/api/v1/hr/birthdays",
    extractItems: (d) => d?.all_employees || [],
    getRowId: (r) => String(r.employee_id),
    getRowLabel: (r) => `${r.full_name} (${r.employee_code})`,
    getRowBadge: (r) => (r.birth_date ? String(r.birth_date) : "Tarix yoxdur"),
    matchKeys: ["employee_code", "full_name", "employee_id"],
    fields: [{ key: "birth_date", label: "Doğum Tarixi", kind: "date" }],
    save: async (rec, draft) => {
      if (!draft.birth_date) throw new Error("Doğum tarixini seçin.");
      await apiFetch(`/api/v1/hr/birthdays/${rec.employee_id}`, {
        method: "PATCH",
        body: JSON.stringify({ birth_date: draft.birth_date }),
      });
      return `${rec.full_name} üçün doğum tarixi yeniləndi.`;
    },
  },

  hr_driver_docs: {
    tableId: "hr_driver_docs",
    label: "Sürücü Sənədləri",
    service: "hr",
    listEndpoint: "/api/v1/hr/drivers",
    extractItems: (d) => d?.drivers || [],
    getRowId: (r) => String(r.employee_id || r.id),
    getRowLabel: (r) => `${r.full_name} (${r.assigned_vehicle_plate || "maşın yoxdur"})`,
    getRowBadge: (r) => String(r.status || ""),
    matchKeys: ["assigned_vehicle_plate", "full_name", "employee_id"],
    fields: [
      { key: "assigned_vehicle_plate", label: "Təhkim edilmiş Maşın №", kind: "text" },
      { key: "license_categories", label: "Vəsiqə Kateqoriyası", kind: "text" },
      { key: "license_expiry", label: "Sürücülük Vəsiqəsi Bitmə", kind: "date" },
      { key: "tachograph_expiry", label: "Taxoqraf Bitmə", kind: "date" },
      { key: "medical_expiry", label: "Tibbi Arayış Bitmə", kind: "date" },
      { key: "adr_expiry", label: "ADR Sertifikatı Bitmə", kind: "date" },
      { key: "passport_expiry", label: "Pasport Bitmə", kind: "date" },
      { key: "visa_expiry", label: "Viza Bitmə", kind: "date" },
      {
        key: "driver_status",
        label: "Sürücü Statusu",
        kind: "select",
        options: [
          { value: "available", label: "Hazır" },
          { value: "on_trip", label: "Reysdə" },
          { value: "resting", label: "İstirahətdə" },
          { value: "blocked_docs", label: "Sənəd bloku" },
        ],
      },
    ],
    save: async (rec, draft) => {
      const body = cleanPatch(draft, TABLE_EDITOR_SPECS.hr_driver_docs.fields);
      await apiFetch(`/api/v1/hr/drivers/${rec.employee_id || rec.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      return `${rec.full_name} sürücü sənəd tarixləri yeniləndi.`;
    },
  },

  hr_contracts: {
    tableId: "hr_contracts",
    label: "Əmək Müqaviləsi",
    service: "hr",
    listEndpoint: "/api/v1/hr/contracts",
    extractItems: (d) => d?.contracts || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.contract_number} · ${r.employee_name}`,
    getRowBadge: (r) => String(r.status || ""),
    matchKeys: ["contract_number", "employee_name", "id"],
    fields: [
      { key: "salary_azn", label: "Maaş (AZN)", kind: "number" },
      { key: "end_date", label: "Bitmə Tarixi", kind: "date" },
      {
        key: "status",
        label: "Status",
        kind: "select",
        options: [
          { value: "draft", label: "Qaralama" },
          { value: "active", label: "Aktiv" },
          { value: "terminated", label: "Xitam verilib" },
        ],
      },
      {
        key: "esign_status",
        label: "İmza Statusu",
        kind: "select",
        options: [
          { value: "pending", label: "Gözləyir" },
          { value: "signed_manual", label: "Kağız imzalı" },
          { value: "asan_imza_ready", label: "ASAN İmza hazır" },
          { value: "signed_esign", label: "E-İmzalanıb" },
        ],
      },
      { key: "notes", label: "Qeyd", kind: "text" },
    ],
    save: async (rec, draft) => {
      const body = cleanPatch(draft, TABLE_EDITOR_SPECS.hr_contracts.fields);
      await apiFetch(`/api/v1/hr/contracts/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      return `${rec.contract_number} əmək müqaviləsi yeniləndi.`;
    },
  },

  contracts: {
    tableId: "contracts",
    label: "Kommersiya Müqaviləsi",
    service: "legal",
    listEndpoint: "/api/v1/legal/contracts",
    extractItems: (d) => d?.contracts || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.contract_number} · ${r.counterparty_name}`,
    getRowBadge: (r) => `${r.status} · ${r.contract_value_azn} AZN`,
    matchKeys: ["contract_number", "counterparty_name", "counterparty_voen", "id"],
    fields: [
      { key: "contract_value_azn", label: "Müqavilə Dəyəri (AZN)", kind: "number" },
      { key: "end_date", label: "Bitmə Tarixi", kind: "date" },
      { key: "liability_limit", label: "Məsuliyyət Limiti", kind: "text" },
      {
        key: "status",
        label: "Status",
        kind: "select",
        options: [
          { value: "draft", label: "Qaralama" },
          { value: "active", label: "Aktiv" },
          { value: "expired", label: "Müddəti bitib" },
          { value: "terminated", label: "Ləğv / Xitam" },
        ],
      },
      {
        key: "esign_status",
        label: "İmza Statusu",
        kind: "select",
        options: [
          { value: "pending_signature", label: "İmza gözləyir" },
          { value: "signed_manual", label: "Kağız imzalı" },
          { value: "signed_asan", label: "ASAN İmza" },
        ],
      },
      { key: "auto_renew", label: "Avtomatik uzadılma", kind: "checkbox" },
      { key: "notes", label: "Qeyd", kind: "text" },
    ],
    save: async (rec, draft) => {
      const body = cleanPatch(draft, TABLE_EDITOR_SPECS.contracts.fields);
      await apiFetch(`/api/v1/legal/contracts/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      return `${rec.contract_number} müqaviləsi yeniləndi.`;
    },
    quickActions: [
      {
        id: "del_contract",
        label: "Müqaviləni Sil",
        variant: "danger",
        run: async (rec) => {
          await apiFetch(`/api/v1/legal/contracts/${rec.id}`, { method: "DELETE" });
          return `${rec.contract_number} müqaviləsi silindi.`;
        },
      },
    ],
  },

  customs: {
    tableId: "customs",
    label: "Gömrük Bəyannaməsi (DGK)",
    service: "legal",
    listEndpoint: "/api/v1/legal/customs",
    extractItems: (d) => d?.declarations || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.declaration_number} (${r.regime}) · ${r.customer_name}`,
    getRowBadge: (r) => `${r.corridor_lane} · ${r.status}`,
    matchKeys: ["declaration_number", "shipment_code", "customer_name", "id"],
    fields: [
      {
        key: "status",
        label: "Bəyannamə Statusu",
        kind: "select",
        options: [
          { value: "preparing", label: "Hazırlanır" },
          { value: "submitted", label: "DGK-ya təqdim edilib" },
          { value: "inspection", label: "Yoxlamadadır" },
          { value: "released", label: "Buraxılıb ✓" },
        ],
      },
      {
        key: "corridor_lane",
        label: "Gömrük Dəhlizi",
        kind: "select",
        options: [
          { value: "green", label: "Yaşıl Xətt" },
          { value: "yellow", label: "Sarı Xətt" },
          { value: "red", label: "Qırmızı Xətt" },
        ],
      },
    ],
    save: async (rec, draft) => {
      await apiFetch(`/api/v1/legal/customs/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: draft.status, corridor_lane: draft.corridor_lane }),
      });
      return `${rec.declaration_number} gömrük bəyannaməsi yeniləndi.`;
    },
  },

  legal_permits: {
    tableId: "legal_permits",
    label: "DOZVOL & İcazə",
    service: "legal",
    listEndpoint: "/api/v1/legal/permits",
    extractItems: (d) => d?.permits || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.title} (${r.permit_number || r.country_or_authority})`,
    getRowBadge: (r) => `Qalıq: ${r.quota_remaining}/${r.quota_total}`,
    matchKeys: ["permit_number", "title", "country_or_authority", "id"],
    fields: [{ key: "quota_used", label: "İstifadə olunmuş kvota", kind: "number" }],
    save: async (rec, draft) => {
      await apiFetch(`/api/v1/legal/permits/${rec.id}/quota`, {
        method: "PATCH",
        body: JSON.stringify({ quota_used: Number(draft.quota_used || 0) }),
      });
      return `${rec.title} kvotası yeniləndi.`;
    },
  },

  legal_claims: {
    tableId: "legal_claims",
    label: "CMR İddia İşi",
    service: "legal",
    listEndpoint: "/api/v1/legal/claims",
    extractItems: (d) => d?.claims || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.case_number} · ${r.counterparty_name}`,
    getRowBadge: (r) => String(r.stage || ""),
    matchKeys: ["case_number", "shipment_code", "counterparty_name", "id"],
    fields: [
      {
        key: "stage",
        label: "İddia Mərhələsi",
        kind: "select",
        options: [
          { value: "open", label: "Açıq" },
          { value: "negotiation", label: "Danışıq" },
          { value: "insurance_review", label: "Sığorta baxışı" },
          { value: "court", label: "Məhkəmə" },
          { value: "closed", label: "Bağlandı ✓" },
        ],
      },
      { key: "insured_recovery_azn", label: "Sığorta Qarşılanması (AZN)", kind: "number" },
    ],
    save: async (rec, draft) => {
      const body = cleanPatch(draft, TABLE_EDITOR_SPECS.legal_claims.fields);
      await apiFetch(`/api/v1/legal/claims/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      return `${rec.case_number} iddia işi yeniləndi.`;
    },
  },

  clients: {
    tableId: "clients",
    label: "CRM Müştəri (VÖEN)",
    service: "crm",
    listEndpoint: "/api/v1/crm/accounts",
    extractItems: (d) => d?.accounts || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.company_name} (VÖEN: ${r.voen || "—"})`,
    getRowBadge: (r) => `${r.tier} · ${r.status}`,
    matchKeys: ["account_code", "voen", "company_name", "id"],
    fields: [
      {
        key: "tier",
        label: "Dərəcə / Seqment",
        kind: "select",
        options: [
          { value: "VIP", label: "VIP" },
          { value: "A-Korporativ", label: "A-Korporativ" },
          { value: "B-Orta", label: "B-Orta" },
          { value: "Yeni", label: "Yeni" },
        ],
      },
      {
        key: "status",
        label: "Status",
        kind: "select",
        options: [
          { value: "active", label: "Aktiv" },
          { value: "churn_risk", label: "İtki riski" },
          { value: "inactive", label: "Passiv" },
        ],
      },
      { key: "credit_limit_azn", label: "Kredit Limiti (AZN)", kind: "number" },
      { key: "payment_term_days", label: "Ödəniş Müddəti (gün)", kind: "number" },
      { key: "contact_phone", label: "Telefon", kind: "text" },
      { key: "contact_email", label: "E-poçt", kind: "text" },
      { key: "nps_score", label: "NPS Balı (1-10)", kind: "number" },
      { key: "notes", label: "Qeyd", kind: "text" },
    ],
    save: async (rec, draft) => {
      const body = cleanPatch(draft, TABLE_EDITOR_SPECS.clients.fields);
      await apiFetch(`/api/v1/crm/accounts/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      return `${rec.company_name} müştəri profili yeniləndi.`;
    },
    quickActions: [
      {
        id: "sync_fin",
        label: "Maliyyəyə Sinxron Et",
        variant: "dark",
        visibleWhen: (rec) => !rec.finance_synced,
        run: async (rec) => {
          await apiFetch(`/api/v1/crm/accounts/${rec.id}/sync-finance`, { method: "POST" });
          return `${rec.company_name} Maliyyə servisinə sinxron edildi.`;
        },
      },
    ],
  },

  deals: {
    tableId: "deals",
    label: "Satış Əqdi",
    service: "crm",
    listEndpoint: "/api/v1/crm/deals",
    extractItems: (d) => d?.deals || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.deal_code || ""} · ${r.title}`,
    getRowBadge: (r) => String(r.stage || ""),
    matchKeys: ["deal_code", "title", "customer_name", "id"],
    fields: [
      {
        key: "stage",
        label: "Satış Mərhələsi",
        kind: "select",
        options: [
          { value: "lead", label: "Lead" },
          { value: "qualified", label: "Kvalifikasiya" },
          { value: "quote_sent", label: "Təklif göndərildi" },
          { value: "negotiation", label: "Danışıq" },
          { value: "won", label: "Qazanıldı ✓" },
          { value: "lost", label: "İtirildi" },
        ],
      },
    ],
    save: async (rec, draft) => {
      await apiFetch(`/api/v1/crm/deals/${rec.id}/stage`, {
        method: "PATCH",
        body: JSON.stringify({ stage: draft.stage }),
      });
      return `${rec.title} mərhələsi yeniləndi.`;
    },
    quickActions: [
      {
        id: "convert_ship",
        label: "Lojistikada Daşıma Yarat",
        variant: "primary",
        visibleWhen: (rec) => !rec.converted_shipment_code,
        run: async (rec) => {
          const res = await apiFetch<any>(`/api/v1/crm/deals/${rec.id}/convert-to-shipment`, { method: "POST" });
          return `Sövdələşmə Lojistikada canlı daşımaya çevrildi: ${res.shipment_code}!`;
        },
      },
    ],
  },

  crm_quotes: {
    tableId: "crm_quotes",
    label: "Qiymət Təklifi",
    service: "crm",
    listEndpoint: "/api/v1/crm/quotes",
    extractItems: (d) => d?.quotes || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.quote_number} · ${r.customer_name}`,
    getRowBadge: (r) => String(r.status || ""),
    matchKeys: ["quote_number", "customer_name", "route_label", "id"],
    fields: [
      {
        key: "status",
        label: "Təklif Statusu",
        kind: "select",
        options: [
          { value: "draft", label: "Qaralama" },
          { value: "sent", label: "Göndərilib" },
          { value: "accepted", label: "Qəbul edilib ✓" },
          { value: "rejected", label: "İmtina" },
        ],
      },
    ],
    save: async (rec, draft) => {
      await apiFetch(`/api/v1/crm/quotes/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: draft.status }),
      });
      return `${rec.quote_number} təklif statusu yeniləndi.`;
    },
  },

  crm_activities: {
    tableId: "crm_activities",
    label: "Satış Aktivliyi & SLA",
    service: "crm",
    listEndpoint: "/api/v1/crm/activities",
    extractItems: (d) => d?.activities || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.subject} · ${r.customer_name || "—"}`,
    getRowBadge: (r) => String(r.status || ""),
    matchKeys: ["subject", "customer_name", "due_date", "id"],
    fields: [
      {
        key: "status",
        label: "Status",
        kind: "select",
        options: [
          { value: "open", label: "Açıq" },
          { value: "in_progress", label: "İcradadır" },
          { value: "done", label: "Tamamlandı ✓" },
        ],
      },
      { key: "outcome_notes", label: "Nəticə Qeydi", kind: "text" },
    ],
    save: async (rec, draft) => {
      await apiFetch(`/api/v1/crm/activities/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: draft.status, outcome_notes: draft.outcome_notes || "" }),
      });
      return `Aktivlik yeniləndi: ${rec.subject}`;
    },
  },

  leads: {
    tableId: "leads",
    label: "Sayt Müraciəti",
    service: "webpage",
    listEndpoint: "/api/v1/webpage/leads",
    extractItems: (d) => d?.leads || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.full_name} · ${r.company_name || r.phone || r.email || ""}`,
    getRowBadge: (r) => String(r.status || ""),
    matchKeys: ["email", "phone", "full_name", "company_name", "id"],
    fields: [
      {
        key: "status",
        label: "Müraciət Statusu",
        kind: "select",
        options: [
          { value: "new", label: "Yeni" },
          { value: "contacted", label: "Əlaqə saxlanılıb" },
          { value: "converted", label: "Müştəriyə çevrilib ✓" },
          { value: "archived", label: "Arxiv" },
        ],
      },
    ],
    save: async (rec, draft) => {
      await apiFetch(`/api/v1/webpage/leads/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: draft.status }),
      });
      return `${rec.full_name} müraciət statusu yeniləndi.`;
    },
  },

  tracking_cargos: {
    tableId: "tracking_cargos",
    label: "İzlənən Yük",
    service: "tracking",
    listEndpoint: "/api/v1/tracking/cargos",
    extractItems: (d) => d?.cargos || d?.items || [],
    getRowId: (r) => String(r.id),
    getRowLabel: (r) => `${r.tracking_code} · ${r.customer_name}`,
    getRowBadge: (r) => String(r.stage_label || ""),
    matchKeys: ["tracking_code", "customer_name", "id"],
    fields: [
      { key: "customer_email", label: "Müştəri E-poçt ünvanı", kind: "text" },
      { key: "customer_phone", label: "Müştəri Telefon / WhatsApp", kind: "text" },
      { key: "current_location", label: "Cari Məkan", kind: "text" },
      { key: "status_note", label: "Status Qeydi", kind: "text" },
      { key: "eta_date", label: "Təxmini Çatdırılma (ETA)", kind: "date" },
      { key: "is_delayed", label: "Gecikmə var", kind: "checkbox" },
      { key: "delay_note", label: "Gecikmə Səbəbi", kind: "text" },
    ],
    save: async (rec, draft) => {
      const body = cleanPatch(draft, TABLE_EDITOR_SPECS.tracking_cargos.fields);
      await apiFetch(`/api/v1/tracking/cargos/${rec.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      return `${rec.tracking_code} yük izləmə məlumatı yeniləndi.`;
    },
  },
};

export function hasRecordEditorForTable(tableId: string): boolean {
  return Boolean(TABLE_EDITOR_SPECS[tableId]);
}

export function matchRecordFromRowText(
  spec: TableEditorSpec,
  list: any[],
  rowText: string,
  rowIndex: number
): any | null {
  if (!list || list.length === 0) return null;
  const hay = rowText.toLowerCase();
  let bestRec: any = null;
  let bestScore = 0;

  for (const r of list) {
    let score = 0;
    for (let i = 0; i < spec.matchKeys.length; i++) {
      const val = String(r?.[spec.matchKeys[i]] ?? "").trim().toLowerCase();
      if (val && val.length >= 2 && hay.includes(val)) {
        // Earlier matchKeys (codes/numbers/emails) carry higher priority
        score += (spec.matchKeys.length - i) * 10 + Math.min(val.length, 20);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestRec = r;
    }
  }

  if (bestRec) return bestRec;
  if (rowIndex >= 0 && rowIndex < list.length) return list[rowIndex];
  return list[0];
}

// ============================================================================
// POP-UP 1: ROW DETAILS MODAL (Opens when clicking any table row!)
// ============================================================================
export interface DetailFieldItem {
  label: string;
  value: string;
  isCustom?: boolean;
}

export function RecordDetailsModal({
  open,
  onClose,
  title,
  subtitle,
  fields,
  linkedDocs,
  canEdit,
  onOpenEdit,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  fields: DetailFieldItem[];
  linkedDocs?: any[];
  canEdit?: boolean;
  onOpenEdit?: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#FCFCFC] rounded-[16px] border border-[#E2E4EC] w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#0F172A] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[10px] bg-[#38BDF8] text-[#0F172A] flex items-center justify-center shrink-0">
              <Eye className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#38BDF8]">
                QEYD DETALLARI
              </div>
              <h4 className="text-[15px] font-bold text-white truncate">{title}</h4>
              {subtitle && <div className="text-[11.5px] text-slate-300 truncate">{subtitle}</div>}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canEdit && onOpenEdit && (
              <button
                type="button"
                onClick={onOpenEdit}
                className="px-3.5 py-1.5 rounded-[9px] bg-[#DDF32C] hover:bg-[#d2ea1e] text-[#1E1E1E] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Redaktə et</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer"
              title="Bağla"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {fields.map((f, idx) => (
              <div
                key={`${f.label}-${idx}`}
                className="rounded-[11px] border border-[#ECECF2] bg-white px-3.5 py-2.5 space-y-1"
              >
                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B]">
                  <span>{f.label}</span>
                  {f.isCustom && (
                    <span className="px-1.5 py-0.2 rounded bg-[#DDF32C] text-[#1E1E1E] text-[9px] font-bold">
                      DB+
                    </span>
                  )}
                </div>
                <div className="text-[13px] font-semibold text-[#1E1E1E] break-words whitespace-pre-wrap">
                  {f.value || "—"}
                </div>
              </div>
            ))}
          </div>

          {linkedDocs && linkedDocs.length > 0 && (
            <div className="rounded-[12px] border border-[#E2E4EC] bg-[#F8FAFC] p-3.5 space-y-2">
              <div className="text-[11.5px] font-bold text-[#0F172A] inline-flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5 text-[#0284C7]" />
                <span>Əlaqəli Sənədlər ({linkedDocs.length})</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {linkedDocs.map((lk: any) => (
                  <a
                    key={lk.id || lk.document_id}
                    href={resolveDocumentMediaUrl(lk.preview_url || lk.download_url)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] bg-[#1E1E1E] text-[#DDF32C] hover:opacity-90 text-[11.5px] font-semibold"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    <span>{lk.label || lk.filename || "Sənəd"}</span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#ECECF2] bg-[#F8FAFC] flex items-center justify-end gap-2">
          {canEdit && onOpenEdit && (
            <button
              type="button"
              onClick={onOpenEdit}
              className="uyol-btn-primary px-4 py-2 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" /> Redaktə et (Update)
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="uyol-btn-secondary px-4 py-2 text-[12px] font-semibold cursor-pointer"
          >
            Bağla
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// POP-UP 2: RECORD EDIT / UPDATE MODAL (Opens when clicking "Redaktə et" on a row!)
// ============================================================================
export function RecordEditModal({
  open,
  onClose,
  tableId,
  initialRecord,
  matchRowText,
  matchRowIndex = 0,
  financeRole = "finance_admin",
  onNotify,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  tableId: string;
  /** Exact backend record object when already known (e.g. from ReadOnlyTablesWorkspace) */
  initialRecord?: any;
  /** Fallback text from a DOM table row to resolve the exact backend record */
  matchRowText?: string;
  matchRowIndex?: number;
  financeRole?: string;
  onNotify: (msg: string) => void;
  onSaved?: () => void;
}) {
  const spec = TABLE_EDITOR_SPECS[tableId] || null;
  const [record, setRecord] = useState<any>(initialRecord || null);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);

  // Extra state for Finance Trip P&L item addition
  const [tripItemSide, setTripItemSide] = useState<"revenue" | "cost">("cost");
  const [tripItemCat, setTripItemCat] = useState("Daşıma xərci");
  const [tripItemDesc, setTripItemDesc] = useState("");
  const [tripItemAmt, setTripItemAmt] = useState("");
  const [tripItemCurr, setTripItemCurr] = useState("AZN");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const hydrateDraft = useCallback(
    (rec: any) => {
      if (!spec || !rec) {
        setDraft({});
        return;
      }
      const next: Record<string, any> = {};
      for (const f of spec.fields) {
        const raw = rec?.[f.key];
        next[f.key] = f.kind === "checkbox" ? Boolean(raw) : raw === null || raw === undefined ? "" : String(raw);
      }
      setDraft(next);
    },
    [spec]
  );

  // Resolve target record when modal opens
  useEffect(() => {
    if (!open || !spec) return;
    if (initialRecord) {
      setRecord(initialRecord);
      hydrateDraft(initialRecord);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const run = async () => {
      try {
        const res =
          spec.service === "finance"
            ? await financeFetch<any>(spec.listEndpoint, financeRole)
            : await apiFetch<any>(spec.listEndpoint);
        const list = spec.extractItems(res) || [];
        const matched = matchRecordFromRowText(spec, list, matchRowText || "", matchRowIndex);
        if (!cancelled) {
          setRecord(matched);
          hydrateDraft(matched);
        }
      } catch {
        if (!cancelled) setRecord(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [open, spec, initialRecord, matchRowText, matchRowIndex, financeRole, hydrateDraft]);

  if (!open || !spec) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!record || !spec.save) return;
    setSaving(true);
    try {
      const msg = await spec.save(record, draft, { financeRole });
      onNotify(msg);
      onSaved?.();
      onClose();
    } catch (err: any) {
      onNotify(`Yenilənmə xətası: ${err?.message || "Bilinməyən xəta"}`);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAction = async (act: QuickActionDef) => {
    if (!record) return;
    setSaving(true);
    try {
      const msg = await act.run(record, { financeRole });
      onNotify(msg);
      onSaved?.();
      onClose();
    } catch (err: any) {
      onNotify(`Əməliyyat xətası: ${err?.message || "Bilinməyən xəta"}`);
    } finally {
      setSaving(false);
    }
  };

  const handleAddTripItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!record || !tripItemDesc.trim() || !tripItemAmt) return;
    setSaving(true);
    try {
      await financeFetch(`/api/v1/finance/trips/${record.id}/items`, financeRole, {
        method: "POST",
        body: JSON.stringify({
          side: tripItemSide,
          category: tripItemCat.trim() || "Ümumi",
          description: tripItemDesc.trim(),
          amount_orig: Number(tripItemAmt),
          currency: tripItemCurr,
        }),
      });
      setTripItemDesc("");
      setTripItemAmt("");
      onNotify(
        `${record.shipment_code} reysinə yeni ${tripItemSide === "revenue" ? "gəlir" : "xərc"} maddəsi əlavə edildi.`
      );
      onSaved?.();
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message || "Əlavə edilmədi"}`);
    } finally {
      setSaving(false);
    }
  };

  const visibleQuickActions = (spec.quickActions || []).filter(
    (a) => !a.visibleWhen || (record && a.visibleWhen(record))
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#FCFCFC] rounded-[16px] border border-[#E2E4EC] w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[10px] bg-[#DDF32C] text-[#1E1E1E] flex items-center justify-center shrink-0">
              <Edit3 className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#DDF32C]">
                MÖVCUD QEYDİ REDAKTƏ &amp; İDARƏ ET (UPDATE)
              </div>
              <h4 className="text-[15px] font-bold text-white truncate">
                {record ? spec.getRowLabel(record) : spec.label}
              </h4>
              {record && spec.getRowBadge && (
                <div className="text-[11.5px] text-neutral-300 truncate">{spec.getRowBadge(record)}</div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer shrink-0"
            title="Bağla"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {loading ? (
            <div className="py-10 text-center text-[13px] text-[#555555]">Qeyd məlumatları yüklənir...</div>
          ) : !record ? (
            <div className="py-10 text-center text-[13px] text-amber-800 bg-amber-50 rounded-[12px] border border-amber-200">
              Bu sətir üçün redaktə edilə bilən qeyd tapılmadı.
            </div>
          ) : (
            <>
              {spec.fields.length > 0 && spec.save && (
                <form id="uyol-record-edit-form" onSubmit={handleSave} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
                    {spec.fields.map((f) => {
                      if (f.kind === "checkbox") {
                        return (
                          <label
                            key={f.key}
                            className="flex items-center gap-2 px-3 py-2 rounded-[10px] border border-[#E2E4EC] bg-white cursor-pointer self-end h-[38px]"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(draft[f.key])}
                              onChange={(e) => setDraft((p) => ({ ...p, [f.key]: e.target.checked }))}
                            />
                            <span className="font-semibold text-[#1E1E1E]">{f.label}</span>
                          </label>
                        );
                      }
                      return (
                        <div key={f.key} className={f.kind === "textarea" ? "sm:col-span-2" : ""}>
                          <label className="block text-[11px] font-semibold text-[#555555] mb-1">
                            {f.label}
                          </label>
                          {f.kind === "select" ? (
                            <select
                              value={draft[f.key] ?? ""}
                              onChange={(e) => setDraft((p) => ({ ...p, [f.key]: e.target.value }))}
                              className="uyol-input w-full px-3 py-2 bg-white"
                            >
                              {(f.options || []).map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          ) : f.kind === "textarea" ? (
                            <textarea
                              value={draft[f.key] ?? ""}
                              onChange={(e) => setDraft((p) => ({ ...p, [f.key]: e.target.value }))}
                              placeholder={f.placeholder}
                              rows={3}
                              className="uyol-input w-full px-3 py-2"
                            />
                          ) : (
                            <input
                              type={f.kind === "number" ? "number" : f.kind === "date" ? "date" : "text"}
                              step={f.kind === "number" ? "any" : undefined}
                              value={draft[f.key] ?? ""}
                              onChange={(e) => setDraft((p) => ({ ...p, [f.key]: e.target.value }))}
                              placeholder={f.placeholder}
                              className="uyol-input w-full px-3 py-2"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </form>
              )}

              {spec.supportsTripItemAdd && (
                <form
                  onSubmit={handleAddTripItem}
                  className="pt-3 border-t border-[#ECECF2] space-y-2.5"
                >
                  <div className="text-[12px] font-bold text-[#1E1E1E] inline-flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5" />
                    <span>Bu Reysə Gəlir / Xərc Maddəsi Əlavə Et</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px]">
                    <select
                      value={tripItemSide}
                      onChange={(e) => setTripItemSide(e.target.value as any)}
                      className="uyol-input px-2.5 py-2"
                    >
                      <option value="cost">Xərc (−)</option>
                      <option value="revenue">Gəlir (+)</option>
                    </select>
                    <input
                      value={tripItemCat}
                      onChange={(e) => setTripItemCat(e.target.value)}
                      placeholder="Kateqoriya (Yanacaq, Fraxt...)"
                      className="uyol-input px-2.5 py-2"
                      required
                    />
                    <input
                      value={tripItemDesc}
                      onChange={(e) => setTripItemDesc(e.target.value)}
                      placeholder="Təsvir *"
                      className="uyol-input px-2.5 py-2 sm:col-span-2"
                      required
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        step="0.01"
                        value={tripItemAmt}
                        onChange={(e) => setTripItemAmt(e.target.value)}
                        placeholder="Məbləğ"
                        className="uyol-input w-full px-2.5 py-2"
                        required
                      />
                      <select
                        value={tripItemCurr}
                        onChange={(e) => setTripItemCurr(e.target.value)}
                        className="uyol-input px-2 py-2"
                      >
                        {["AZN", "USD", "EUR", "TRY"].map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={saving}
                      className="uyol-btn-dark py-2 px-3 font-semibold cursor-pointer"
                    >
                      + Maddə Əlavə Et
                    </button>
                  </div>
                </form>
              )}

              {visibleQuickActions.length > 0 && (
                <div className="pt-3 border-t border-[#ECECF2] space-y-2">
                  <div className="text-[11.5px] font-semibold text-[#555555] inline-flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 text-amber-600" /> Sürətli Əməliyyatlar:
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {visibleQuickActions.map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        disabled={saving}
                        onClick={() => handleQuickAction(act)}
                        className={`px-3.5 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                          act.variant === "primary"
                            ? "uyol-btn-primary"
                            : act.variant === "dark"
                              ? "uyol-btn-dark"
                              : act.variant === "danger"
                                ? "bg-red-50 hover:bg-red-100 text-red-700 border border-red-200"
                                : "uyol-btn-secondary"
                        }`}
                      >
                        {act.variant === "danger" && <Trash2 className="w-3.5 h-3.5" />}
                        <span>{act.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {spec.fields.length === 0 && visibleQuickActions.length === 0 && (
                <div className="text-[12.5px] text-[#555555] bg-[#F2F2F7] px-4 py-3 rounded-[10px]">
                  Bu qeydin cari statusu üçün əlavə düzəliş əməliyyatı yoxdur.
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#ECECF2] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-[#555555] inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Dəyişikliklər dərhal verilənlər bazasında yenilənir</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="uyol-btn-secondary px-4 py-2 text-[12px] font-semibold cursor-pointer"
            >
              Ləğv et
            </button>
            {record && spec.fields.length > 0 && spec.save && (
              <button
                type="submit"
                form="uyol-record-edit-form"
                disabled={saving}
                className="uyol-btn-primary px-5 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? "Yadda saxlanılır..." : "Yadda Saxla (Update)"}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
