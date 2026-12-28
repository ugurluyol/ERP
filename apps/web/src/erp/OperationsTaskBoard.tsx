"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  Zap,
} from "lucide-react";
import { apiFetch, financeFetch } from "@/lib/api";
import { READ_ONLY_TABLES } from "./ReadOnlyTablesWorkspace";
import { RecordEditModal, hasRecordEditorForTable } from "./OperationsRecordEditor";

export interface CustomStudioTableSummary {
  id: string;
  name: string;
  description?: string;
  columns: Array<{ key: string; label: string; type?: string; options?: string[]; required?: boolean }>;
  status_column_key?: string;
  row_count?: number;
}

export interface StudioStatusOption {
  key: string;
  label: string;
  color?: string;
  show_as_task?: boolean;
  next_key?: string;
  next_label?: string;
}

interface ActionButtonSpec {
  id: string;
  label: string;
  variant: "primary" | "dark" | "secondary" | "danger";
  run: () => Promise<string>;
}

interface WorkTaskCard {
  id: string;
  tableId: string;
  tableLabel: string;
  category: string;
  priority: "urgent" | "high" | "normal";
  title: string;
  subtitle: string;
  statusLabel: string;
  statusTone: "amber" | "blue" | "red" | "purple" | "emerald";
  meta: Array<{ label: string; value: string }>;
  record: any;
  isCustomTable?: boolean;
  actions: ActionButtonSpec[];
}

function buildSystemTasksForTable(
  tableId: string,
  tableLabel: string,
  rows: any[],
  financeRole: string
): WorkTaskCard[] {
  const tasks: WorkTaskCard[] = [];

  for (const r of rows || []) {
    if (tableId === "invoices") {
      if (r.status === "draft") {
        tasks.push({
          id: `inv-draft-${r.id}`,
          tableId,
          tableLabel,
          category: "Faktura Təsdiqi (Qaralama)",
          priority: "high",
          title: `${r.invoice_number || "Faktura"} · ${r.counterparty_name || "—"}`,
          subtitle: `${r.doc_type || "Faktura"} · ${r.total_orig ?? 0} ${r.currency || "AZN"}`,
          statusLabel: "Qaralama (Draft)",
          statusTone: "amber",
          meta: [
            { label: "Məbləğ", value: `${r.total_orig ?? 0} ${r.currency || "AZN"}` },
            { label: "ƏDV", value: String(r.vat_mode || "—") },
            { label: "Ödəniş tarixi", value: String(r.due_date || "—") },
          ],
          record: r,
          actions: [
            {
              id: "post",
              label: "Təsdiqlə (Post)",
              variant: "primary",
              run: async () => {
                await financeFetch(`/api/v1/finance/invoices/${r.id}/post`, financeRole, { method: "POST" });
                return `${r.invoice_number} təsdiqləndi və jurnala işləndi.`;
              },
            },
            {
              id: "del",
              label: "Sil",
              variant: "danger",
              run: async () => {
                await financeFetch(`/api/v1/finance/invoices/${r.id}`, financeRole, { method: "DELETE" });
                return `${r.invoice_number} qaralaması silindi.`;
              },
            },
          ],
        });
      } else if (r.status === "posted" && r.eqaime_status === "approved") {
        tasks.push({
          id: `inv-eq-send-${r.id}`,
          tableId,
          tableLabel,
          category: "e-Qaimə Göndərilməsi",
          priority: "high",
          title: `${r.invoice_number} · ${r.counterparty_name}`,
          subtitle: `Təsdiqlənib, e-Qaimə sisteminə göndərilməyi gözləyir`,
          statusLabel: "e-Qaimə Gözləyir",
          statusTone: "blue",
          meta: [
            { label: "Məbləğ", value: `${r.total_orig ?? 0} ${r.currency || "AZN"}` },
            { label: "Ödəniş", value: String(r.payment_status || "unpaid") },
          ],
          record: r,
          actions: [
            {
              id: "send_eq",
              label: "e-Qaimə Göndər",
              variant: "dark",
              run: async () => {
                await financeFetch(`/api/v1/finance/invoices/${r.id}/eqaime`, financeRole, {
                  method: "PATCH",
                  body: JSON.stringify({ eqaime_status: "sent_to_eqaime" }),
                });
                return `${r.invoice_number} e-Qaiməyə göndərildi.`;
              },
            },
          ],
        });
      } else if (r.status === "posted" && r.eqaime_status === "sent_to_eqaime") {
        tasks.push({
          id: `inv-eq-sign-${r.id}`,
          tableId,
          tableLabel,
          category: "e-Qaimə İmzalanması",
          priority: "normal",
          title: `${r.invoice_number} · ${r.counterparty_name}`,
          subtitle: "Göndərilmiş e-Qaimənin imzalanmasını təsdiqləyin",
          statusLabel: "İmza Gözləyir",
          statusTone: "purple",
          meta: [{ label: "Məbləğ", value: `${r.total_orig ?? 0} ${r.currency || "AZN"}` }],
          record: r,
          actions: [
            {
              id: "sign_eq",
              label: "e-Qaimə İmzalandı ✓",
              variant: "primary",
              run: async () => {
                await financeFetch(`/api/v1/finance/invoices/${r.id}/eqaime`, financeRole, {
                  method: "PATCH",
                  body: JSON.stringify({ eqaime_status: "signed" }),
                });
                return `${r.invoice_number} e-Qaimə imzalandı.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "fin_trips_tbl") {
      if (r.status !== "closed") {
        const margin = Number(r.margin_pct || 0);
        tasks.push({
          id: `trip-pnl-${r.id}`,
          tableId,
          tableLabel,
          category: !r.pod_uploaded ? "POD Sənədi Gözləyən Reyslər" : "Bağlanmalı Açıq Reyslər (P&L)",
          priority: margin < 10 ? "urgent" : "normal",
          title: `${r.shipment_code} · ${r.customer_name || "—"}`,
          subtitle: `${r.route_label || "Marşrut"} · Xalis mənfəət: ${Number(r.net_profit_azn || 0).toFixed(0)} AZN (${margin.toFixed(1)}%)`,
          statusLabel: !r.pod_uploaded ? "POD Yoxdur" : "Açıq Reys",
          statusTone: margin < 10 ? "red" : "blue",
          meta: [
            { label: "Gəlir", value: `${Number(r.total_revenue_azn || 0).toFixed(0)} AZN` },
            { label: "Xərc", value: `${Number(r.total_cost_azn || 0).toFixed(0)} AZN` },
            { label: "Marja", value: `${margin.toFixed(1)}%` },
          ],
          record: r,
          actions: [
            ...(!r.pod_uploaded
              ? [
                  {
                    id: "mark_pod",
                    label: "POD Təsdiqlə ✓",
                    variant: "secondary" as const,
                    run: async () => {
                      await financeFetch(`/api/v1/finance/trips/${r.id}/pod`, financeRole, {
                        method: "PATCH",
                        body: JSON.stringify({ pod_uploaded: true, pod_document_ref: r.pod_document_ref || "POD-OK" }),
                      });
                      return `${r.shipment_code} POD sənədi təsdiqləndi.`;
                    },
                  },
                ]
              : []),
            {
              id: "close_trip",
              label: "Reysi Bağla",
              variant: "primary",
              run: async () => {
                await financeFetch(`/api/v1/finance/trips/${r.id}/status`, financeRole, {
                  method: "PATCH",
                  body: JSON.stringify({ status: "closed" }),
                });
                return `${r.shipment_code} reys P&L bağlandı.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "fin_driver_settlements") {
      if (r.status === "calculated" || r.status === "approved") {
        tasks.push({
          id: `drv-set-${r.id}`,
          tableId,
          tableLabel,
          category: r.status === "calculated" ? "Sürücü Hesablaşması Təsdiqi" : "Sürücü Ödənişləri",
          priority: "high",
          title: `${r.driver_name} (${r.vehicle_plate || "—"})`,
          subtitle: `${r.period_label || "Dövr"} · Xalis ödəniləcək: ${r.net_payable_azn ?? 0} AZN`,
          statusLabel: r.status === "calculated" ? "Təsdiq Gözləyir" : "Ödəniş Gözləyir",
          statusTone: r.status === "calculated" ? "amber" : "blue",
          meta: [{ label: "Xalis Məbləğ", value: `${r.net_payable_azn ?? 0} AZN` }],
          record: r,
          actions: [
            {
              id: "next_st",
              label: r.status === "calculated" ? "Təsdiqlə" : "Ödənildi Et ✓",
              variant: "primary",
              run: async () => {
                const next = r.status === "calculated" ? "approved" : "paid";
                await financeFetch(`/api/v1/finance/drivers/settlements/${r.id}`, financeRole, {
                  method: "PATCH",
                  body: JSON.stringify({ status: next }),
                });
                return `${r.driver_name} hesablaşması «${next === "approved" ? "Təsdiqlənib" : "Ödənilib"}» oldu.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "payroll") {
      if (r.status === "draft" || r.status === "approved") {
        tasks.push({
          id: `pay-${r.id}`,
          tableId,
          tableLabel,
          category: r.status === "draft" ? "Maaş Cədvəli Təsdiqi" : "Bank / Kart Maaş Köçürməsi",
          priority: "high",
          title: `${r.employee_name} · ${r.period_month}`,
          subtitle: `${r.department || "Şöbə"} · Net Maaş: ${r.net_payable_azn ?? 0} AZN`,
          statusLabel: r.status === "draft" ? "Qaralama" : "Köçürülməlidir",
          statusTone: r.status === "draft" ? "amber" : "blue",
          meta: [
            { label: "Gross", value: `${r.gross_taxable_azn ?? 0} AZN` },
            { label: "Net", value: `${r.net_payable_azn ?? 0} AZN` },
          ],
          record: r,
          actions: [
            {
              id: "advance_pay",
              label: r.status === "draft" ? "Maaşı Təsdiqlə" : "Ödənildi Et (Köçürüldü) ✓",
              variant: "primary",
              run: async () => {
                const next = r.status === "draft" ? "approved" : "paid";
                await apiFetch(`/api/v1/hr/payroll/${r.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ status: next }),
                });
                return `${r.employee_name} maaşı ${next === "approved" ? "təsdiqləndi" : "ödənilmiş kimi qeyd edildi"}.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "hr_leaves") {
      if (r.status === "pending") {
        tasks.push({
          id: `leave-${r.id}`,
          tableId,
          tableLabel,
          category: "Məzuniyyət & Ezamiyyət Təsdiqi",
          priority: "high",
          title: `${r.employee_name} · ${r.leave_type || "Müraciət"}`,
          subtitle: `${r.start_date} → ${r.end_date} (${r.days_count || 1} gün) · ${r.destination_or_reason || ""}`,
          statusLabel: "Təsdiq Gözləyir",
          statusTone: "amber",
          meta: [
            { label: "Tarix", value: `${r.start_date} → ${r.end_date}` },
            { label: "Gün", value: String(r.days_count || "—") },
          ],
          record: r,
          actions: [
            {
              id: "approve",
              label: "Təsdiqlə ✓",
              variant: "primary",
              run: async () => {
                await apiFetch(`/api/v1/hr/leaves/${r.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ status: "approved" }),
                });
                return `${r.employee_name} müraciəti təsdiqləndi.`;
              },
            },
            {
              id: "reject",
              label: "İmtina et",
              variant: "danger",
              run: async () => {
                await apiFetch(`/api/v1/hr/leaves/${r.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ status: "rejected" }),
                });
                return `${r.employee_name} müraciətinə imtina edildi.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "hr_candidates") {
      if (!r.hired_employee_id && r.stage !== "hired" && r.stage !== "rejected") {
        tasks.push({
          id: `cand-${r.id}`,
          tableId,
          tableLabel,
          category: "İşə Qəbul & Namizəd Dəyərləndirməsi",
          priority: r.stage === "offer" ? "high" : "normal",
          title: `${r.full_name} — ${r.vacancy_title || "Vakansiya"}`,
          subtitle: `Təcrübə: ${r.experience_years || 0} il · Gözlənilən maaş: ${r.expected_salary_azn || "—"} AZN`,
          statusLabel: String(r.stage || "Yeni"),
          statusTone: "purple",
          meta: [
            { label: "Telefon", value: String(r.phone || "—") },
            { label: "Mərhələ", value: String(r.stage || "new") },
          ],
          record: r,
          actions: [
            {
              id: "hire",
              label: "İşə Qəbul Et → Əməkdaş",
              variant: "primary",
              run: async () => {
                const res = await apiFetch<any>(`/api/v1/hr/candidates/${r.id}/hire`, { method: "POST" });
                return `${res.full_name || r.full_name} işə qəbul edildi!`;
              },
            },
            {
              id: "reject",
              label: "İmtina",
              variant: "secondary",
              run: async () => {
                await apiFetch(`/api/v1/hr/candidates/${r.id}/stage`, {
                  method: "PATCH",
                  body: JSON.stringify({ stage: "rejected" }),
                });
                return `${r.full_name} imtina mərhələsinə keçirildi.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "customs") {
      if (r.status !== "released") {
        tasks.push({
          id: `cust-${r.id}`,
          tableId,
          tableLabel,
          category: "Gömrük (DGK) Rəsmiləşdirməsi",
          priority: r.corridor_lane === "red" ? "urgent" : "high",
          title: `${r.declaration_number} (${r.regime || "DGK"}) · ${r.customer_name || "—"}`,
          subtitle: `Reys: ${r.shipment_code || "—"} · Post: ${r.customs_post || "—"} · Rüsum: ${r.total_payable_azn ?? 0} AZN`,
          statusLabel: String(r.status || "preparing"),
          statusTone: r.corridor_lane === "red" ? "red" : "amber",
          meta: [
            { label: "Dəhliz", value: String(r.corridor_lane || "—") },
            { label: "Rüsum", value: `${r.total_payable_azn ?? 0} AZN` },
          ],
          record: r,
          actions: [
            {
              id: "release",
              label: "Buraxıldı Et (Released) ✓",
              variant: "primary",
              run: async () => {
                await apiFetch(`/api/v1/legal/customs/${r.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ status: "released", corridor_lane: r.corridor_lane || "green" }),
                });
                return `${r.declaration_number} buraxıldı kimi yeniləndi.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "contracts") {
      if (r.status === "draft" || r.esign_status === "pending_signature") {
        tasks.push({
          id: `cnt-${r.id}`,
          tableId,
          tableLabel,
          category: "Müqavilə Təsdiqi & İmzalama",
          priority: "high",
          title: `${r.contract_number} · ${r.counterparty_name}`,
          subtitle: `${r.contract_type || "Müqavilə"} · Dəyər: ${r.contract_value_azn ?? 0} AZN`,
          statusLabel: r.status === "draft" ? "Qaralama" : "İmza Gözləyir",
          statusTone: "amber",
          meta: [
            { label: "Bitmə", value: String(r.end_date || "—") },
            { label: "İmza", value: String(r.esign_status || "—") },
          ],
          record: r,
          actions: [
            {
              id: "activate",
              label: "Aktivləşdir & İmzalandı Et ✓",
              variant: "primary",
              run: async () => {
                await apiFetch(`/api/v1/legal/contracts/${r.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ status: "active", esign_status: "signed_manual" }),
                });
                return `${r.contract_number} aktivləşdirildi.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "legal_claims") {
      if (r.stage !== "closed") {
        tasks.push({
          id: `clm-${r.id}`,
          tableId,
          tableLabel,
          category: "Açıq CMR İddiaları",
          priority: r.stage === "court" ? "urgent" : "high",
          title: `${r.case_number} · ${r.counterparty_name}`,
          subtitle: `Reys: ${r.shipment_code || "—"} · Məbləğ: ${r.claim_amount_azn ?? 0} AZN`,
          statusLabel: String(r.stage || "open"),
          statusTone: r.stage === "court" ? "red" : "amber",
          meta: [
            { label: "İddia", value: `${r.claim_amount_azn ?? 0} AZN` },
            { label: "Sığorta", value: `${r.insured_recovery_azn ?? 0} AZN` },
          ],
          record: r,
          actions: [
            {
              id: "close_claim",
              label: "İddianı Bağla ✓",
              variant: "primary",
              run: async () => {
                await apiFetch(`/api/v1/legal/claims/${r.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ stage: "closed" }),
                });
                return `${r.case_number} iddia işi bağlandı.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "clients") {
      if (!r.finance_synced) {
        tasks.push({
          id: `cli-sync-${r.id}`,
          tableId,
          tableLabel,
          category: "Maliyyəyə Sinxron Edilməli Müştərilər",
          priority: "normal",
          title: `${r.company_name} (VÖEN: ${r.voen || "—"})`,
          subtitle: `${r.contact_name || "—"} · ${r.contact_phone || r.contact_email || ""}`,
          statusLabel: "Sinxron Gözləyir",
          statusTone: "blue",
          meta: [{ label: "Seqment", value: String(r.tier || "—") }],
          record: r,
          actions: [
            {
              id: "sync_fin",
              label: "Maliyyəyə Göndər →",
              variant: "dark",
              run: async () => {
                await apiFetch(`/api/v1/crm/accounts/${r.id}/sync-finance`, { method: "POST" });
                return `${r.company_name} Maliyyə servisinə sinxron edildi.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "deals") {
      if (r.stage !== "won" && r.stage !== "lost") {
        tasks.push({
          id: `deal-${r.id}`,
          tableId,
          tableLabel,
          category: "Aktiv Satış Əqdləri (Bağlanmalı)",
          priority: r.stage === "negotiation" ? "high" : "normal",
          title: `${r.deal_code || ""} · ${r.title}`,
          subtitle: `${r.customer_name || "—"} · ${r.sell_price_orig ?? 0} ${r.currency || "USD"}`,
          statusLabel: String(r.stage || "lead"),
          statusTone: "blue",
          meta: [{ label: "Menecer", value: String(r.owner_name || "—") }],
          record: r,
          actions: [
            {
              id: "win_deal",
              label: "Qazanıldı Et (Won) ✓",
              variant: "primary",
              run: async () => {
                await apiFetch(`/api/v1/crm/deals/${r.id}/stage`, {
                  method: "PATCH",
                  body: JSON.stringify({ stage: "won" }),
                });
                return `${r.title} qazanıldı kimi bağlandı!`;
              },
            },
          ],
        });
      } else if (r.stage === "won" && !r.converted_shipment_code) {
        tasks.push({
          id: `deal-conv-${r.id}`,
          tableId,
          tableLabel,
          category: "Lojistikaya Ötürülməli Qazanılmış Əqdlər",
          priority: "high",
          title: `${r.deal_code || ""} · ${r.title}`,
          subtitle: `${r.customer_name || "—"} · Daşımaya çevrilməyi gözləyir`,
          statusLabel: "Qazanıldı · Gözləyir",
          statusTone: "emerald",
          meta: [{ label: "Məbləğ", value: `${r.sell_price_orig ?? 0} ${r.currency || "USD"}` }],
          record: r,
          actions: [
            {
              id: "conv_ship",
              label: "Lojistikada Daşıma Yarat →",
              variant: "dark",
              run: async () => {
                const res = await apiFetch<any>(`/api/v1/crm/deals/${r.id}/convert-to-shipment`, { method: "POST" });
                return `Daşıma yaradıldı: ${res.shipment_code}!`;
              },
            },
          ],
        });
      }
    } else if (tableId === "crm_quotes") {
      if (r.status === "draft" || r.status === "sent") {
        tasks.push({
          id: `qt-${r.id}`,
          tableId,
          tableLabel,
          category: "Qiymət Təklifləri Təqibi",
          priority: "normal",
          title: `${r.quote_number} · ${r.customer_name}`,
          subtitle: `${r.route_label || "—"} · ${r.total_sell_orig ?? 0} ${r.currency || "USD"}`,
          statusLabel: r.status === "draft" ? "Qaralama" : "Müştəridədir",
          statusTone: "blue",
          meta: [{ label: "Etibarlıdır", value: String(r.valid_until || "—") }],
          record: r,
          actions: [
            {
              id: "next_qt",
              label: r.status === "draft" ? "Müştəriyə Göndər" : "Qəbul Edildi ✓",
              variant: "primary",
              run: async () => {
                const next = r.status === "draft" ? "sent" : "accepted";
                await apiFetch(`/api/v1/crm/quotes/${r.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ status: next }),
                });
                return `${r.quote_number} statusu yeniləndi.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "crm_activities") {
      if (r.status !== "done") {
        tasks.push({
          id: `act-${r.id}`,
          tableId,
          tableLabel,
          category: "Açıq Satış Aktivlikləri & SLA",
          priority: r.priority === "high" || r.priority === "urgent" ? "high" : "normal",
          title: `${r.subject} · ${r.customer_name || "—"}`,
          subtitle: `${r.activity_type || "Zəng/Görüş"} · Menecer: ${r.owner_name || "—"} · Tarix: ${r.due_date || "—"}`,
          statusLabel: String(r.status || "open"),
          statusTone: "amber",
          meta: [{ label: "Son tarix", value: String(r.due_date || "—") }],
          record: r,
          actions: [
            {
              id: "done_act",
              label: "Tamamlandı Et ✓",
              variant: "primary",
              run: async () => {
                await apiFetch(`/api/v1/crm/activities/${r.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ status: "done" }),
                });
                return `«${r.subject}» tamamlandı.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "tasks_items") {
      if (r.status !== "done") {
        tasks.push({
          id: `tsk-${r.id}`,
          tableId,
          tableLabel,
          category: r.priority === "urgent" || r.priority === "high" ? "Təcili Tapşırıqlar" : "Açıq Komanda Tapşırıqları",
          priority: r.priority === "urgent" ? "urgent" : r.priority === "high" ? "high" : "normal",
          title: `${r.task_code ? `${r.task_code} · ` : ""}${r.title}`,
          subtitle: `Məsul: ${r.assignee_name || "Təyin edilməyib"} · Son tarix: ${r.due_date || "—"}`,
          statusLabel: String(r.status || "todo"),
          statusTone: r.priority === "urgent" ? "red" : "blue",
          meta: [{ label: "Prioritet", value: String(r.priority || "medium") }],
          record: r,
          actions: [
            {
              id: "done_tsk",
              label: "Tamamla ✓",
              variant: "primary",
              run: async () => {
                await apiFetch(`/api/v1/tasks/items/${r.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ status: "done" }),
                });
                return `«${r.title}» tamamlandı.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "admin_accounts") {
      if (r.status === "pending_otp" || !r.email_verified || r.status === "invited" || r.status === "locked") {
        tasks.push({
          id: `acc-${r.id}`,
          tableId,
          tableLabel,
          category: "Hesab Aktivləşdirmə & Şifrə Təqibi",
          priority: "high",
          title: `${r.full_name || r.email} (${r.email})`,
          subtitle: `Şəxsi e-poçt: ${r.personal_email || "—"} · Rol: ${r.role_name || r.role_code}`,
          statusLabel: String(r.status || "pending"),
          statusTone: "amber",
          meta: [{ label: "Rol", value: String(r.role_name || r.role_code || "—") }],
          record: r,
          actions: [
            ...(r.status === "pending_otp"
              ? [
                  {
                    id: "resend_otp",
                    label: "OTP Yenidən Göndər",
                    variant: "secondary" as const,
                    run: async () => {
                      await apiFetch(`/api/v1/auth/accounts/${r.id}/resend-otp`, { method: "POST" });
                      return `OTP yenidən göndərildi.`;
                    },
                  },
                ]
              : []),
            {
              id: "send_pw",
              label: "Şifrə Linki Göndər",
              variant: "dark",
              run: async () => {
                await apiFetch(`/api/v1/auth/accounts/${r.id}/reset-password`, { method: "POST" });
                return `Şifrə təyin etmə linki göndərildi.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "admin_balance") {
      if (r.status === "pending") {
        tasks.push({
          id: `bal-${r.id}`,
          tableId,
          tableLabel,
          category: "Gözləyən Balans Sorğuları",
          priority: "normal",
          title: `${r.reference_code} · ${r.amount} ${r.currency || "AZN"}`,
          subtitle: `Üsul: ${r.payment_method || "—"} · Tarix: ${String(r.created_at || "").slice(0, 16)}`,
          statusLabel: "Təsdiq Gözləyir",
          statusTone: "amber",
          meta: [{ label: "Məbləğ", value: `${r.amount} ${r.currency || "AZN"}` }],
          record: r,
          actions: [
            {
              id: "cancel_bal",
              label: "Sorğunu Ləğv Et",
              variant: "danger",
              run: async () => {
                await apiFetch(`/api/v1/admin/balance/transactions/${r.id}/cancel`, { method: "POST" });
                return `${r.reference_code} ləğv edildi.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "leads") {
      if (r.status === "new" || r.status === "contacted") {
        tasks.push({
          id: `lead-${r.id}`,
          tableId,
          tableLabel,
          category: "Cavablandırılmalı Sayt Müraciətləri",
          priority: r.status === "new" ? "high" : "normal",
          title: `${r.full_name} · ${r.company_name || "Fərdi"}`,
          subtitle: `${r.subject || "Müraciət"} · ${r.phone || r.email || ""}`,
          statusLabel: r.status === "new" ? "Yeni Müraciət" : "Əlaqə Saxlanılıb",
          statusTone: r.status === "new" ? "amber" : "blue",
          meta: [{ label: "Əlaqə", value: String(r.phone || r.email || "—") }],
          record: r,
          actions: [
            {
              id: "adv_lead",
              label: r.status === "new" ? "Əlaqə Saxlanıldı Et" : "Müştəriyə Çevrildi ✓",
              variant: "primary",
              run: async () => {
                const next = r.status === "new" ? "contacted" : "converted";
                await apiFetch(`/api/v1/webpage/leads/${r.id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ status: next }),
                });
                return `${r.full_name} statusu yeniləndi.`;
              },
            },
          ],
        });
      }
    } else if (tableId === "tracking_cargos") {
      if (r.stage_key !== "delivered") {
        tasks.push({
          id: `trk-${r.id}`,
          tableId,
          tableLabel,
          category: r.is_delayed ? "Gecikən Yüklər (Müştəri İzləmə)" : "Yolda Olan Yüklər",
          priority: r.is_delayed ? "urgent" : "normal",
          title: `${r.tracking_code} · ${r.customer_name}`,
          subtitle: `${r.origin_city} → ${r.destination_city} · Cari yer: ${r.current_location || "—"}`,
          statusLabel: String(r.stage_label || "Yoldadır"),
          statusTone: r.is_delayed ? "red" : "blue",
          meta: [{ label: "ETA", value: String(r.eta_date || "—") }],
          record: r,
          actions: [],
        });
      }
    } else if (tableId === "upd_trips") {
      const stageStr = String(r.stage || "1. Sifariş");
      if (!stageStr.startsWith("9.")) {
        tasks.push({
          id: `upd-trip-${r.id}`,
          tableId,
          tableLabel,
          category: "Aktiv Reyslər (Mərhələ İrəlilətmə)",
          priority: stageStr.startsWith("1.") || stageStr.startsWith("8.") ? "high" : "normal",
          title: `${r.id} · ${r.client || "Müştəri"}`,
          subtitle: `${r.route || "—"} · Maşın: ${r.truck || "—"} · Sürücü: ${r.driver || "—"}`,
          statusLabel: stageStr,
          statusTone: stageStr.startsWith("8.") ? "amber" : "blue",
          meta: [
            { label: "Qiymət", value: `${r.price ?? 0} ${r.currency || "USD"}` },
            { label: "Xalis mənfəət", value: `${r.net_profit ?? 0} ${r.currency || "USD"}` },
            { label: "Yükləmə", value: String(r.load_date || "—") },
          ],
          record: r,
          actions: [
            {
              id: "advance_stage",
              label: "Növbəti Mərhələyə Keçir ✓",
              variant: "primary",
              run: async () => {
                const res = await apiFetch<any>("/api/v1/update/road/state");
                const st = res?.state || {};
                const trips = Array.isArray(st.trips) ? st.trips : [];
                const nextTrips = trips.map((t: any) => {
                  if (String(t.id) !== String(r.id)) return t;
                  const tl = Array.isArray(t.tl) ? [...t.tl] : [];
                  const idx = tl.findIndex((x: any) => !x?.done);
                  if (idx >= 0) {
                    tl[idx] = { ...tl[idx], done: true, date: new Date().toISOString().slice(0, 10) };
                  }
                  return { ...t, tl };
                });
                await apiFetch("/api/v1/update/road/state", {
                  method: "PUT",
                  body: JSON.stringify({ state: { ...st, trips: nextTrips } }),
                });
                return `${r.id} reysi növbəti mərhələyə keçirildi ✓`;
              },
            },
          ],
        });
      }
    } else if (tableId === "upd_tir") {
      if (r.status === "Reysdə" || r.status === "Sürücüdə") {
        tasks.push({
          id: `upd-tir-${r.number || r.id}`,
          tableId,
          tableLabel,
          category: "Dövriyyədəki TIR Carnet-lər",
          priority: "high",
          title: `TIR ${r.number} · ${r.driver || "Sürücü"}`,
          subtitle: `Reys: ${r.trip_id || "—"} · Maşın: ${r.truck || "—"} · Etibarlılıq: ${r.valid_until || "—"}`,
          statusLabel: String(r.status),
          statusTone: "amber",
          meta: [{ label: "Vərəqlər", value: String(r.sheets || "—") }],
          record: r,
          actions: [
            {
              id: "tir_tehvil",
              label: "ABADA-ya Təhvil Verildi ✓",
              variant: "primary",
              run: async () => {
                const res = await apiFetch<any>("/api/v1/update/road/state");
                const st = res?.state || {};
                const tirs = (Array.isArray(st.tirs) ? st.tirs : []).map((x: any) =>
                  x.no === r.number ? { ...x, status: "tehvil" } : x
                );
                await apiFetch("/api/v1/update/road/state", {
                  method: "PUT",
                  body: JSON.stringify({ state: { ...st, tirs } }),
                });
                return `TIR ${r.number} ABADA-ya təhvil verildi ✓`;
              },
            },
          ],
        });
      }
    } else if (tableId === "upd_permits") {
      if (r.status === "Reysdə") {
        tasks.push({
          id: `upd-prm-${r.id}`,
          tableId,
          tableLabel,
          category: "Aktiv DOZVOL Blankları",
          priority: "normal",
          title: `${r.country_code} · ${r.permit_no} (${r.permit_type})`,
          subtitle: `Reys: ${r.trip_code || "—"} · Maşın: ${r.truck_plate || "—"}`,
          statusLabel: String(r.status),
          statusTone: "blue",
          meta: [{ label: "Etibarlıdır", value: String(r.valid_until || "—") }],
          record: r,
          actions: [
            {
              id: "prm_used",
              label: "İstifadə Olundu ✓",
              variant: "primary",
              run: async () => {
                const res = await apiFetch<any>("/api/v1/update/road/state");
                const st = res?.state || {};
                const permits = (Array.isArray(st.permits) ? st.permits : []).map((x: any) =>
                  x.id === r.id || x.no === r.permit_no ? { ...x, status: "istifadə" } : x
                );
                await apiFetch("/api/v1/update/road/state", {
                  method: "PUT",
                  body: JSON.stringify({ state: { ...st, permits } }),
                });
                return `DOZVOL ${r.permit_no} «İstifadə olunub» edildi ✓`;
              },
            },
          ],
        });
      }
    }
  }

  return tasks;
}

const TONE_BADGE: Record<WorkTaskCard["statusTone"], string> = {
  amber: "bg-amber-100 text-amber-900 border-amber-200",
  blue: "bg-sky-100 text-sky-900 border-sky-200",
  red: "bg-red-100 text-red-900 border-red-200",
  purple: "bg-purple-100 text-purple-900 border-purple-200",
  emerald: "bg-emerald-100 text-emerald-900 border-emerald-200",
};

const PRIORITY_STRIPE: Record<WorkTaskCard["priority"], string> = {
  urgent: "bg-red-500",
  high: "bg-amber-500",
  normal: "bg-[#0284C7]",
};

export function OperationsTaskBoard({
  tableIds,
  customTables = [],
  customStatusOptions = [],
  financeRole = "finance_admin",
  compactWhenEmpty = false,
  onOpenTable,
  onNotify,
  onCountChange,
  onDataMutated,
}: {
  tableIds: string[];
  customTables?: CustomStudioTableSummary[];
  customStatusOptions?: StudioStatusOption[];
  financeRole?: string;
  compactWhenEmpty?: boolean;
  onOpenTable: (tableId: string) => void;
  onNotify: (msg: string) => void;
  onCountChange?: (count: number) => void;
  onDataMutated?: () => void;
}) {
  const [tasks, setTasks] = useState<WorkTaskCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedCat, setSelectedCat] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [editModal, setEditModal] = useState<{ tableId: string; record: any } | null>(null);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const collected: WorkTaskCard[] = [];

      // 1. Fetch built-in system tables in parallel
      const sysDefs = tableIds
        .map((id) => READ_ONLY_TABLES.find((t) => t.id === id))
        .filter((t): t is NonNullable<typeof t> => Boolean(t));

      await Promise.all(
        sysDefs.map(async (def) => {
          try {
            const data =
              def.service === "finance"
                ? await financeFetch<any>(def.endpoint, financeRole)
                : await apiFetch<any>(def.endpoint);
            const rows = def.extractRows(data) || [];
            collected.push(...buildSystemTasksForTable(def.id, def.label, rows, financeRole));
          } catch {
            // Skip unavailable table silently
          }
        })
      );

      // 2. Fetch custom Studio tables (if any have status workflow!)
      const activeStatuses = customStatusOptions.filter((s) => s.show_as_task !== false);
      await Promise.all(
        customTables.map(async (ct) => {
          try {
            const res = await apiFetch<any>(`/api/v1/studio/page-tables/${ct.id}/rows`);
            const rows: any[] = res?.rows || [];
            const firstCol = ct.columns?.[0]?.key;
            const secondCol = ct.columns?.[1]?.key;
            for (const row of rows) {
              const stVal = String(
                row.status || (ct.status_column_key ? row.data?.[ct.status_column_key] : "") || ""
              ).trim();
              const matchedOpt = customStatusOptions.find(
                (o) =>
                  o.key.toLowerCase() === stVal.toLowerCase() ||
                  o.label.toLowerCase() === stVal.toLowerCase()
              );
              // Show as task if status matches a task-enabled stage OR if no status options configured and status != Tamamlandı
              const isCompleted =
                (matchedOpt && matchedOpt.show_as_task === false) ||
                ["done", "tamamlandı", "tamamlandi", "closed", "bağlandı", "arxiv"].includes(stVal.toLowerCase());
              if (isCompleted) continue;
              if (customStatusOptions.length > 0 && activeStatuses.length > 0 && matchedOpt && matchedOpt.show_as_task === false) {
                continue;
              }

              const nextStatus = matchedOpt?.next_key || "done";
              const nextLabel =
                matchedOpt?.next_label ||
                customStatusOptions.find((o) => o.key === nextStatus)?.label ||
                "Tamamlandı Et ✓";
              const titleText = firstCol ? String(row.data?.[firstCol] || row.id) : row.id;
              const subText = secondCol ? String(row.data?.[secondCol] || "") : ct.name;

              collected.push({
                id: `custom-${ct.id}-${row.id}`,
                tableId: `custom:${ct.id}`,
                tableLabel: ct.name,
                category: `${ct.name} · ${matchedOpt?.label || stVal || "İcra Gözləyən"}`,
                priority: "normal",
                title: titleText,
                subtitle: subText || `${ct.name} qeydi`,
                statusLabel: matchedOpt?.label || stVal || "Açıq",
                statusTone: "blue",
                meta: (ct.columns || []).slice(0, 3).map((c) => ({
                  label: c.label,
                  value: String(row.data?.[c.key] ?? "—"),
                })),
                record: row,
                isCustomTable: true,
                actions: [
                  {
                    id: "advance_custom",
                    label: nextLabel,
                    variant: "primary",
                    run: async () => {
                      await apiFetch(`/api/v1/studio/page-tables/${ct.id}/rows/${row.id}`, {
                        method: "PATCH",
                        body: JSON.stringify({ status: nextStatus }),
                      });
                      return `«${titleText}» yeni mərhələyə keçirildi.`;
                    },
                  },
                ],
              });
            }
          } catch {
            // ignore
          }
        })
      );

      // Sort urgent first, then high, then normal
      const rank = { urgent: 0, high: 1, normal: 2 };
      collected.sort((a, b) => rank[a.priority] - rank[b.priority]);
      setTasks(collected);
      onCountChange?.(collected.length);
    } finally {
      setLoading(false);
    }
  }, [tableIds, customTables, customStatusOptions, financeRole, onCountChange]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const categories = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) {
      map.set(t.category, (map.get(t.category) || 0) + 1);
    }
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (selectedCat !== "ALL" && t.category !== selectedCat) return false;
      if (!q) return true;
      return `${t.title} ${t.subtitle} ${t.category} ${t.statusLabel} ${t.tableLabel}`
        .toLowerCase()
        .includes(q);
    });
  }, [tasks, selectedCat, search]);

  const groupedByCategory = useMemo(() => {
    const groups = new Map<string, WorkTaskCard[]>();
    for (const t of filteredTasks) {
      const list = groups.get(t.category) || [];
      list.push(t);
      groups.set(t.category, list);
    }
    return Array.from(groups.entries());
  }, [filteredTasks]);

  const executeAction = async (taskId: string, action: ActionButtonSpec) => {
    setBusyId(`${taskId}:${action.id}`);
    try {
      const msg = await action.run();
      onNotify(msg);
      onDataMutated?.();
      await loadTasks();
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message || "Əməliyyat icra edilə bilmədi"}`);
    } finally {
      setBusyId(null);
    }
  };

  if (compactWhenEmpty && !loading && tasks.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[11px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-[15px] font-bold text-[#1E1E1E]">İcra Gözləyən Əməliyyatlar (Kateqoriyalar üzrə)</h3>
              <span className="px-2.5 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[11px] font-extrabold">
                {tasks.length} gözləyən iş
              </span>
            </div>
            <p className="text-[11.5px] text-[#555555]">
              Cədvəllərdən ayrılmış bütün təsdiq, göndərmə, ödəniş və icra əməliyyatları burada kateqoriya kartları kimi toplanır.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tapşırıqlarda axtar..."
              className="uyol-input pl-8 pr-3 py-1.5 text-[12px] w-56"
            />
          </div>
          <button
            type="button"
            onClick={loadTasks}
            className="uyol-btn-secondary p-2 cursor-pointer"
            title="Yenilə"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Category Filter Pills */}
      {categories.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCat("ALL")}
            className={`px-3 py-1.5 rounded-full text-[11.5px] font-semibold transition-colors cursor-pointer ${
              selectedCat === "ALL"
                ? "bg-[#1E1E1E] text-[#DDF32C]"
                : "bg-white border border-[#E2E4EC] text-[#444444] hover:border-[#1E1E1E]"
            }`}
          >
            Bütün Kateqoriyalar ({tasks.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.name}
              type="button"
              onClick={() => setSelectedCat(cat.name)}
              className={`px-3 py-1.5 rounded-full text-[11.5px] font-semibold transition-colors cursor-pointer ${
                selectedCat === cat.name
                  ? "bg-[#1E1E1E] text-[#DDF32C]"
                  : "bg-white border border-[#E2E4EC] text-[#444444] hover:border-[#1E1E1E]"
              }`}
            >
              {cat.name} ({cat.count})
            </button>
          ))}
        </div>
      )}

      {/* Body */}
      {loading ? (
        <div className="uyol-card p-10 text-center text-[12.5px] text-[#555555] flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>İcra olunmalı iş tapşırıqları yoxlanılır...</span>
        </div>
      ) : groupedByCategory.length === 0 ? (
        <div className="uyol-card p-10 text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="text-[15px] font-bold text-[#1E1E1E]">Gözləyən təcili əməliyyat yoxdur!</div>
          <p className="text-[12px] text-[#555555] max-w-md mx-auto">
            Bütün cari əməliyyatlar tamamlanıb. Statistika qrafikləri üçün «Statistika» tabına, yeni cədvəl və Excel idxalı üçün isə «Cədvəllər &amp; Excel İdxal» tabına keçə bilərsiniz.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {groupedByCategory.map(([catName, catTasks]) => (
            <div key={catName} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#1E1E1E]" />
                  <h4 className="text-[13.5px] font-bold text-[#1E1E1E]">{catName}</h4>
                  <span className="px-2 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[10.5px] font-bold">
                    {catTasks.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenTable(catTasks[0].tableId)}
                  className="text-[11.5px] font-semibold text-[#0284C7] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Cədvəldə göstər</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {catTasks.map((t) => (
                  <div
                    key={t.id}
                    className="relative rounded-[14px] border border-[#E4E6EE] bg-white p-4 pl-5 flex flex-col justify-between gap-3 hover:shadow-sm transition-shadow overflow-hidden"
                  >
                    <span className={`absolute left-0 top-0 bottom-0 w-1.5 ${PRIORITY_STRIPE[t.priority]}`} />

                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {t.priority === "urgent" && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-bold">
                                <AlertTriangle className="w-3 h-3" /> Təcili
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${TONE_BADGE[t.statusTone]}`}
                            >
                              {t.statusLabel}
                            </span>
                          </div>
                          <h5 className="text-[13.5px] font-bold text-[#1E1E1E] mt-1 leading-snug break-words">
                            {t.title}
                          </h5>
                        </div>
                        <Clock className="w-4 h-4 text-[#94A3B8] shrink-0 mt-0.5" />
                      </div>

                      <p className="text-[12px] text-[#555555] leading-relaxed">{t.subtitle}</p>

                      {t.meta.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {t.meta.map((m) => (
                            <span
                              key={m.label}
                              className="px-2 py-0.5 rounded-[6px] bg-[#F4F6FA] text-[10.5px] text-[#334155]"
                            >
                              <span className="text-[#64748B]">{m.label}:</span> <b>{m.value}</b>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="pt-2.5 border-t border-[#F0F1F5] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {t.actions.map((act) => {
                          const isBusy = busyId === `${t.id}:${act.id}`;
                          const btnCls =
                            act.variant === "primary"
                              ? "uyol-btn-primary px-3 py-1.5 text-[11.5px] font-bold"
                              : act.variant === "dark"
                                ? "bg-[#1E1E1E] hover:bg-[#333333] text-[#DDF32C] px-3 py-1.5 rounded-[9px] text-[11.5px] font-bold"
                                : act.variant === "danger"
                                  ? "bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 px-2.5 py-1.5 rounded-[9px] text-[11.5px] font-semibold"
                                  : "uyol-btn-secondary px-2.5 py-1.5 text-[11.5px] font-semibold";
                          return (
                            <button
                              key={act.id}
                              type="button"
                              disabled={Boolean(busyId)}
                              onClick={() => executeAction(t.id, act)}
                              className={`${btnCls} inline-flex items-center gap-1 cursor-pointer disabled:opacity-50`}
                            >
                              {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
                              <span>{act.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {!t.isCustomTable && hasRecordEditorForTable(t.tableId) && (
                        <button
                          type="button"
                          onClick={() => setEditModal({ tableId: t.tableId, record: t.record })}
                          className="px-2 py-1.5 rounded-[8px] text-[11px] font-semibold text-[#475569] hover:text-[#1E1E1E] hover:bg-[#F2F2F7] inline-flex items-center gap-1 cursor-pointer"
                          title="Ətraflı redaktə"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Redaktə</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick Edit Modal from Task Card */}
      {editModal && (
        <RecordEditModal
          open={Boolean(editModal)}
          onClose={() => setEditModal(null)}
          tableId={editModal.tableId}
          initialRecord={editModal.record}
          financeRole={financeRole}
          onNotify={onNotify}
          onSaved={() => {
            onDataMutated?.();
            loadTasks();
          }}
        />
      )}
    </div>
  );
}
