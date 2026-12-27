"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Edit3,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Zap,
} from "lucide-react";
import { apiFetch, financeFetch } from "@/lib/api";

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
  /** Only render this quick action when predicate returns true for the selected record */
  visibleWhen?: (rec: any) => boolean;
  /** Runs the backend call and returns a user-friendly toast message */
  run: (rec: any, ctx: { financeRole: string }) => Promise<string>;
}

interface EntityEditorSpec {
  id: string;
  label: string;
  service: "admin" | "finance" | "hr" | "legal" | "crm" | "webpage";
  listEndpoint: string;
  extractItems: (data: any) => any[];
  getRowId: (rec: any) => string;
  getRowLabel: (rec: any) => string;
  getRowBadge?: (rec: any) => string;
  fields: FieldDef[];
  /** Builds the PATCH/PUT request for saving edited fields. Omit if record only has quick actions. */
  save?: (
    rec: any,
    draft: Record<string, any>,
    ctx: { financeRole: string }
  ) => Promise<string>;
  quickActions?: QuickActionDef[];
  /** Optional extra sub-action (e.g. adding a Revenue/Cost item to a Trip P&L card) */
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

const PAGE_ENTITY_EDITORS: Record<string, EntityEditorSpec[]> = {
  "admin:accounts": [
    {
      id: "accounts",
      label: "İstifadəçi Hesabı Redaktəsi",
      service: "admin",
      listEndpoint: "/api/v1/auth/accounts",
      extractItems: (d) => d?.accounts || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.full_name || r.email} (${r.email})`,
      getRowBadge: (r) => `${r.role_name || r.role_code} · ${r.status}`,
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
        const body = cleanPatch(draft, PAGE_ENTITY_EDITORS["admin:accounts"][0].fields);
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
  ],

  "admin:balance": [
    {
      id: "balance_tx",
      label: "Gözləyən Balans Sorğusunu İdarə Et",
      service: "admin",
      listEndpoint: "/api/v1/admin/balance",
      extractItems: (d) => d?.transactions || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.reference_code} · ${r.amount} ${r.currency} (${r.tx_type})`,
      getRowBadge: (r) => String(r.status || ""),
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
  ],

  "work:fin_trips": [
    {
      id: "fin_trips",
      label: "Reys P&L Kartını Yenilə (Status, POD, Gəlir/Xərc)",
      service: "finance",
      listEndpoint: "/api/v1/finance/trips",
      extractItems: (d) => d?.trips || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.shipment_code} · ${r.customer_name} (${r.route_label})`,
      getRowBadge: (r) => `Marja: ${Number(r.margin_pct || 0).toFixed(1)}% · ${r.status}`,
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
        return `${rec.shipment_code} reys kartı (status və POD) yeniləndi.`;
      },
      supportsTripItemAdd: true,
    },
  ],

  "work:fin_invoices": [
    {
      id: "fin_invoices",
      label: "Mövcud Fakturanı İdarə Et (Təsdiq · e-Qaimə · Storno)",
      service: "finance",
      listEndpoint: "/api/v1/finance/invoices",
      extractItems: (d) => d?.invoices || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.invoice_number} · ${r.counterparty_name} (${r.total_orig} ${r.currency})`,
      getRowBadge: (r) => `${r.status} · e-Qaimə: ${r.eqaime_status}`,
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
              body: JSON.stringify({ reason: "Əməliyyat hissəsindən Storno edildi" }),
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
  ],

  "work:fin_arap": [
    {
      id: "fin_counterparties",
      label: "Kontragent Məlumatlarını Redaktə Et",
      service: "finance",
      listEndpoint: "/api/v1/finance/counterparties",
      extractItems: (d) => d?.counterparties || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.name} (VÖEN: ${r.voen || "—"})`,
      getRowBadge: (r) => `${r.counterparty_type} · Xalis: ${r.net_balance_azn} AZN`,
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
        const body = cleanPatch(draft, PAGE_ENTITY_EDITORS["work:fin_arap"][0].fields);
        await financeFetch(`/api/v1/finance/counterparties/${rec.id}`, financeRole, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        return `${draft.name || rec.name} kontragenti yeniləndi.`;
      },
    },
  ],

  "work:fin_treasury": [
    {
      id: "fin_payments",
      label: "Ödəniş Storno",
      service: "finance",
      listEndpoint: "/api/v1/finance/payments",
      extractItems: (d) => d?.payments || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.payment_number} · ${r.counterparty_name} (${r.amount_orig} ${r.currency})`,
      getRowBadge: (r) => `${r.direction} · ${r.status}`,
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
              body: JSON.stringify({ reason: "Əməliyyat hissəsindən Storno edildi" }),
            });
            return `${rec.payment_number} ödənişi Storno edildi.`;
          },
        },
      ],
    },
    {
      id: "fin_driver_settlements",
      label: "Sürücü Hesablaşması Statusu",
      service: "finance",
      listEndpoint: "/api/v1/finance/drivers/settlements",
      extractItems: (d) => d?.settlements || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.driver_name} (${r.vehicle_plate}) · ${r.net_payable_azn} AZN`,
      getRowBadge: (r) => String(r.status || ""),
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
        return `${rec.driver_name} hesablaşma statusu yeniləndi: ${draft.status}`;
      },
    },
  ],

  "work:hr_hiring": [
    {
      id: "hr_employees",
      label: "Əməkdaşı Redaktə Et",
      service: "hr",
      listEndpoint: "/api/v1/hr/employees",
      extractItems: (d) => d?.employees || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.full_name} (${r.employee_code} · ${r.position})`,
      getRowBadge: (r) => `${r.department} · ${r.status}`,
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
        const body = cleanPatch(draft, PAGE_ENTITY_EDITORS["work:hr_hiring"][0].fields);
        await apiFetch(`/api/v1/hr/employees/${rec.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        return `${rec.full_name} əməkdaş kartı yeniləndi.`;
      },
    },
    {
      id: "hr_candidates",
      label: "Namizəd Mərhələsi & İşə Qəbul",
      service: "hr",
      listEndpoint: "/api/v1/hr/recruitment",
      extractItems: (d) => d?.candidates || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.full_name} — ${r.vacancy_title}`,
      getRowBadge: (r) => (r.hired_employee_id ? "İşə qəbul edilib" : String(r.stage || "")),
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
        return `${rec.full_name} namizəd mərhələsi yeniləndi: ${draft.stage}`;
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
  ],

  "work:hr_payroll": [
    {
      id: "hr_payroll",
      label: "Maaş Qeydini Redaktə & Təsdiqlə",
      service: "hr",
      listEndpoint: "/api/v1/hr/payroll",
      extractItems: (d) => d?.records || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.period_month} · ${r.employee_name} (Netto: ${r.net_payable_azn} AZN)`,
      getRowBadge: (r) => String(r.status || ""),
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
        const body = cleanPatch(draft, PAGE_ENTITY_EDITORS["work:hr_payroll"][0].fields);
        await apiFetch(`/api/v1/hr/payroll/${rec.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        return `${rec.employee_name} (${rec.period_month}) maaş qeydi yeniləndi.`;
      },
    },
  ],

  "work:hr_attendance": [
    {
      id: "hr_leaves",
      label: "Məzuniyyət & Ezamiyyət Qərarı",
      service: "hr",
      listEndpoint: "/api/v1/hr/leaves",
      extractItems: (d) => d?.leaves || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.employee_name} · ${r.leave_type} (${r.start_date} → ${r.end_date})`,
      getRowBadge: (r) => String(r.status || ""),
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
        return `${rec.employee_name} müraciəti yeniləndi: ${draft.status}`;
      },
    },
    {
      id: "hr_birthdays",
      label: "Doğum Tarixini Yenilə",
      service: "hr",
      listEndpoint: "/api/v1/hr/birthdays",
      extractItems: (d) => d?.all_employees || [],
      getRowId: (r) => String(r.employee_id),
      getRowLabel: (r) => `${r.full_name} (${r.employee_code} · ${r.birth_date || "tarix yoxdur"})`,
      getRowBadge: (r) => (r.days_until_birthday !== null ? `${r.days_until_birthday} gün` : "—"),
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
  ],

  "work:hr_docs": [
    {
      id: "hr_drivers",
      label: "Sürücü Sənəd & Viza Tarixlərini Yenilə",
      service: "hr",
      listEndpoint: "/api/v1/hr/drivers",
      extractItems: (d) => d?.drivers || [],
      getRowId: (r) => String(r.employee_id || r.id),
      getRowLabel: (r) => `${r.full_name} (${r.assigned_vehicle_plate || "maşın yoxdur"})`,
      getRowBadge: (r) => String(r.status || ""),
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
        const body = cleanPatch(draft, PAGE_ENTITY_EDITORS["work:hr_docs"][0].fields);
        await apiFetch(`/api/v1/hr/drivers/${rec.employee_id || rec.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        return `${rec.full_name} sürücü sənəd tarixləri yeniləndi.`;
      },
    },
    {
      id: "hr_contracts",
      label: "Əmək Müqaviləsini Redaktə Et",
      service: "hr",
      listEndpoint: "/api/v1/hr/contracts",
      extractItems: (d) => d?.contracts || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.contract_number} · ${r.employee_name}`,
      getRowBadge: (r) => String(r.status || ""),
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
        const body = cleanPatch(draft, PAGE_ENTITY_EDITORS["work:hr_docs"][1].fields);
        await apiFetch(`/api/v1/hr/contracts/${rec.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        return `${rec.contract_number} əmək müqaviləsi yeniləndi.`;
      },
    },
  ],

  "work:legal_contracts": [
    {
      id: "legal_contracts",
      label: "Kommersiya Müqaviləsini Redaktə Et",
      service: "legal",
      listEndpoint: "/api/v1/legal/contracts",
      extractItems: (d) => d?.contracts || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.contract_number} · ${r.counterparty_name}`,
      getRowBadge: (r) => `${r.status} · ${r.contract_value_azn} AZN`,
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
        const body = cleanPatch(draft, PAGE_ENTITY_EDITORS["work:legal_contracts"][0].fields);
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
  ],

  "work:legal_customs": [
    {
      id: "legal_customs",
      label: "Gömrük Bəyannaməsi Status & Dəhliz Yeniləməsi",
      service: "legal",
      listEndpoint: "/api/v1/legal/customs",
      extractItems: (d) => d?.declarations || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.declaration_number} (${r.regime}) · ${r.customer_name}`,
      getRowBadge: (r) => `${r.corridor_lane} · ${r.status}`,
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
  ],

  "work:legal_claims": [
    {
      id: "legal_claims",
      label: "CMR İddia İşini Yenilə",
      service: "legal",
      listEndpoint: "/api/v1/legal/claims",
      extractItems: (d) => d?.claims || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.case_number} · ${r.counterparty_name} (${r.claim_amount_azn} AZN)`,
      getRowBadge: (r) => String(r.stage || ""),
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
        const body = cleanPatch(draft, PAGE_ENTITY_EDITORS["work:legal_claims"][0].fields);
        await apiFetch(`/api/v1/legal/claims/${rec.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        return `${rec.case_number} iddia işi yeniləndi.`;
      },
    },
  ],

  "work:crm_sales": [
    {
      id: "crm_accounts",
      label: "Müştərini Redaktə Et",
      service: "crm",
      listEndpoint: "/api/v1/crm/accounts",
      extractItems: (d) => d?.accounts || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.company_name} (VÖEN: ${r.voen || "—"})`,
      getRowBadge: (r) => `${r.tier} · ${r.status}`,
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
        const body = cleanPatch(draft, PAGE_ENTITY_EDITORS["work:crm_sales"][0].fields);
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
    {
      id: "crm_quotes",
      label: "Qiymət Təklifi Statusu",
      service: "crm",
      listEndpoint: "/api/v1/crm/quotes",
      extractItems: (d) => d?.quotes || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.quote_number} · ${r.customer_name} (${r.total_sell_orig} ${r.currency})`,
      getRowBadge: (r) => String(r.status || ""),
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
  ],

  "work:crm_social": [
    {
      id: "crm_activities",
      label: "Aktivlik & SLA Statusunu Yenilə",
      service: "crm",
      listEndpoint: "/api/v1/crm/activities",
      extractItems: (d) => d?.activities || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.subject} · ${r.customer_name || "—"} (${r.due_date || ""})`,
      getRowBadge: (r) => String(r.status || ""),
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
  ],

  "work:web_leads": [
    {
      id: "webpage_leads",
      label: "Sayt Müraciəti Statusunu Yenilə",
      service: "webpage",
      listEndpoint: "/api/v1/webpage/leads",
      extractItems: (d) => d?.leads || [],
      getRowId: (r) => String(r.id),
      getRowLabel: (r) => `${r.full_name} · ${r.company_name || r.phone || r.email || ""}`,
      getRowBadge: (r) => String(r.status || ""),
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
  ],
};

/**
 * Renders directly inside `Əməliyyat hissəsi` so users can select ANY existing record
 * (via searchable dropdown — ZERO tables!) and perform full Update / Edit / Status / Operational actions.
 */
export function OperationsRecordEditor({
  pageKey,
  financeRole = "finance_admin",
  onNotify,
}: {
  pageKey: string;
  financeRole?: string;
  onNotify: (msg: string) => void;
}) {
  const specs = PAGE_ENTITY_EDITORS[pageKey];
  const [activeSpecId, setActiveSpecId] = useState<string>(specs?.[0]?.id || "");
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [pickerSearch, setPickerSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [draft, setDraft] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);

  // Extra state for Finance Trip P&L item addition
  const [tripItemSide, setTripItemSide] = useState<"revenue" | "cost">("cost");
  const [tripItemCat, setTripItemCat] = useState("Daşıma xərci");
  const [tripItemDesc, setTripItemDesc] = useState("");
  const [tripItemAmt, setTripItemAmt] = useState("");
  const [tripItemCurr, setTripItemCurr] = useState("AZN");

  useEffect(() => {
    setActiveSpecId(specs?.[0]?.id || "");
    setPickerSearch("");
    setSelectedId("");
  }, [pageKey, specs]);

  const activeSpec = useMemo(
    () => specs?.find((s) => s.id === activeSpecId) || specs?.[0] || null,
    [specs, activeSpecId]
  );

  const loadRecords = useCallback(async () => {
    if (!activeSpec) return;
    setLoading(true);
    try {
      const res =
        activeSpec.service === "finance"
          ? await financeFetch<any>(activeSpec.listEndpoint, financeRole)
          : await apiFetch<any>(activeSpec.listEndpoint);
      const list = activeSpec.extractItems(res) || [];
      setRecords(list);
      setSelectedId((prev) => {
        if (prev && list.some((r) => activeSpec.getRowId(r) === prev)) return prev;
        return list[0] ? activeSpec.getRowId(list[0]) : "";
      });
    } catch {
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [activeSpec, financeRole]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  const filteredRecords = useMemo(() => {
    if (!activeSpec) return [];
    const q = pickerSearch.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) =>
      `${activeSpec.getRowLabel(r)} ${activeSpec.getRowBadge?.(r) || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [records, pickerSearch, activeSpec]);

  const selectedRecord = useMemo(() => {
    if (!activeSpec) return null;
    return (
      filteredRecords.find((r) => activeSpec.getRowId(r) === selectedId) ||
      filteredRecords[0] ||
      null
    );
  }, [filteredRecords, selectedId, activeSpec]);

  // Populate draft whenever selectedRecord changes
  useEffect(() => {
    if (!activeSpec || !selectedRecord) {
      setDraft({});
      return;
    }
    const next: Record<string, any> = {};
    for (const f of activeSpec.fields) {
      const raw = selectedRecord?.[f.key];
      if (f.kind === "checkbox") {
        next[f.key] = Boolean(raw);
      } else {
        next[f.key] = raw === null || raw === undefined ? "" : String(raw);
      }
    }
    setDraft(next);
  }, [selectedRecord, activeSpec]);

  if (!specs || specs.length === 0 || !activeSpec) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecord || !activeSpec.save) return;
    setSaving(true);
    try {
      const msg = await activeSpec.save(selectedRecord, draft, { financeRole });
      onNotify(msg);
      await loadRecords();
    } catch (err: any) {
      onNotify(`Yenilənmə xətası: ${err?.message || "Bilinməyən xəta"}`);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickAction = async (act: QuickActionDef) => {
    if (!selectedRecord) return;
    setSaving(true);
    try {
      const msg = await act.run(selectedRecord, { financeRole });
      onNotify(msg);
      await loadRecords();
    } catch (err: any) {
      onNotify(`Əməliyyat xətası: ${err?.message || "Bilinməyən xəta"}`);
    } finally {
      setSaving(false);
    }
  };

  const handleAddTripItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecord || !tripItemDesc.trim() || !tripItemAmt) return;
    setSaving(true);
    try {
      await financeFetch(`/api/v1/finance/trips/${selectedRecord.id}/items`, financeRole, {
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
      onNotify(`${selectedRecord.shipment_code} reysinə yeni ${tripItemSide === "revenue" ? "gəlir" : "xərc"} maddəsi əlavə edildi.`);
      await loadRecords();
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message || "Əlavə edilmədi"}`);
    } finally {
      setSaving(false);
    }
  };

  const visibleQuickActions = (activeSpec.quickActions || []).filter(
    (a) => !a.visibleWhen || (selectedRecord && a.visibleWhen(selectedRecord))
  );

  return (
    <div className="uyol-card p-5 space-y-4 border-2 border-[#1E1E1E]/12 bg-gradient-to-b from-white to-[#FAFAFC]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECECF2] pb-3.5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[11px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
            <Edit3 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-[15px] font-bold text-[#1E1E1E]">
              Mövcud Qeydi Redaktə &amp; İdarə Et (Update)
            </h3>
            <p className="text-[11.5px] text-[#555555]">
              Cədvələ keçmədən istənilən mövcud qeydi seçib məlumatlarını yeniləyin, statusunu dəyişin və ya əməliyyat icra edin.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {specs.length > 1 &&
            specs.map((sp) => (
              <button
                key={sp.id}
                type="button"
                onClick={() => {
                  setActiveSpecId(sp.id);
                  setPickerSearch("");
                }}
                className={`px-3 py-1.5 rounded-[9px] text-[12px] font-semibold transition-colors cursor-pointer ${
                  activeSpec.id === sp.id
                    ? "bg-[#1E1E1E] text-[#DDF32C]"
                    : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E6E6EE]"
                }`}
              >
                {sp.label}
              </button>
            ))}
          <button
            type="button"
            onClick={loadRecords}
            className="uyol-btn-secondary p-2 cursor-pointer"
            title="Siyahını yenilə"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Record Picker (Search + Select Dropdown — NO table!) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
        <div className="md:col-span-4">
          <label className="block text-[11px] font-semibold text-[#555555] mb-1">
            Qeyd axtar ({records.length})
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              placeholder="Ad, kod, nömrə ilə axtar..."
              className="uyol-input w-full pl-8 pr-3 py-2 text-[12px]"
            />
          </div>
        </div>

        <div className="md:col-span-8">
          <label className="block text-[11px] font-semibold text-[#555555] mb-1">
            Redaktə ediləcək qeydi seçin — {activeSpec.label}
          </label>
          <select
            value={selectedRecord ? activeSpec.getRowId(selectedRecord) : ""}
            onChange={(e) => setSelectedId(e.target.value)}
            disabled={filteredRecords.length === 0}
            className="uyol-input w-full px-3 py-2 text-[12.5px] font-semibold bg-white"
          >
            {filteredRecords.length === 0 ? (
              <option value="">Redaktə üçün qeyd tapılmadı</option>
            ) : (
              filteredRecords.map((r) => {
                const rid = activeSpec.getRowId(r);
                const badge = activeSpec.getRowBadge?.(r);
                return (
                  <option key={rid} value={rid}>
                    {activeSpec.getRowLabel(r)}
                    {badge ? ` [${badge}]` : ""}
                  </option>
                );
              })
            )}
          </select>
        </div>
      </div>

      {/* Editable Form Fields */}
      {selectedRecord && activeSpec.fields.length > 0 && activeSpec.save && (
        <form onSubmit={handleSave} className="space-y-3.5 pt-2 border-t border-[#ECECF2]">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[12px]">
            {activeSpec.fields.map((f) => {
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
                <div key={f.key}>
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
                      rows={2}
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

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="text-[11.5px] text-[#555555] inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Dəyişikliklər dərhal verilənlər bazasında və Cədvəl hissəsində yenilənir.</span>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="uyol-btn-primary px-5 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? "Yadda saxlanılır..." : "Dəyişiklikləri Yadda Saxla (Update)"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Extra Sub-Operation: Add Revenue / Cost Item to Selected Trip P&L */}
      {selectedRecord && activeSpec.supportsTripItemAdd && (
        <form
          onSubmit={handleAddTripItem}
          className="pt-3 border-t border-[#ECECF2] space-y-2.5"
        >
          <div className="text-[12px] font-bold text-[#1E1E1E] inline-flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5" />
            <span>Seçilmiş Reysə Gəlir / Xərc Maddəsi Əlavə Et ({selectedRecord.shipment_code})</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-[12px]">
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

      {/* Quick Operational Action Buttons */}
      {selectedRecord && visibleQuickActions.length > 0 && (
        <div className="pt-3 border-t border-[#ECECF2] flex flex-wrap items-center gap-2">
          <span className="text-[11.5px] font-semibold text-[#555555] inline-flex items-center gap-1 mr-1">
            <Zap className="w-3.5 h-3.5 text-amber-600" /> Sürətli əməliyyatlar:
          </span>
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
      )}

      {selectedRecord && activeSpec.fields.length === 0 && visibleQuickActions.length === 0 && (
        <div className="text-[12px] text-[#555555] bg-[#F2F2F7] px-3.5 py-2.5 rounded-[10px]">
          Bu qeydin cari statusu ({activeSpec.getRowBadge?.(selectedRecord) || "—"}) üçün əlavə sürətli əməliyyat tələb olunmur. Başqa qeyd seçə bilərsiniz.
        </div>
      )}
    </div>
  );
}
