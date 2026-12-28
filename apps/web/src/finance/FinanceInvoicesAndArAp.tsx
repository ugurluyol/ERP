"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Plus,
  Printer,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import { downloadApiFile, financeFetch } from "@/lib/api";
import {
  DynamicTargetInputs,
  SchemaManageButton,
  SchemaTdCells,
  SchemaThCells,
  useDynamicColumns,
  useTargetFormDynamicColumns,
} from "@/components/data-grid/UniversalDynamicColumns";
import { fmtMoney } from "./FinanceDashboardAndTrips";
import { ErpLinkButton } from "@/erp/ErpNavigationContext";
import { SplitTableRedirectCard, usePageSplitMode } from "@/erp/PageOperationsTablesSplit";
import { DEFAULT_DOC_PREFIXES, useCompanyContext } from "@/erp/CompanyContext";

const EQAIME_LABELS: Record<string, string> = {
  draft: "Qaralama",
  approved: "Təsdiqlənib",
  sent_to_eqaime: "e-Qaimə göndərildi",
  signed: "İmzalandı",
  cancelled: "Ləğv edildi",
};

const VAT_LABELS: Record<string, string> = {
  vat_0: "ƏDV 0% (Beynəlxalq)",
  vat_18: "ƏDV 18% (Daxili)",
  vat_exempt: "ƏDV-siz (Sadələşdirilmiş)",
};

// ============================================================================
// SCREEN 3: Fakturalar, Aktlar və e-Qaimə
// ============================================================================
export function FinanceInvoicesView({
  role,
  onNotify,
  sectionMode,
}: {
  role: string;
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
}) {
  const split = usePageSplitMode();
  const { activeCompany } = useCompanyContext();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const isTableOnly = effectiveSection === "table";
  const invSchema = useDynamicColumns("finance", "finance_invoices");
  const invDynamic = useTargetFormDynamicColumns("finance", "finance_invoice_create");
  const [invoices, setInvoices] = useState<any[]>([]);
  const [counterparties, setCounterparties] = useState<any[]>([]);
  const [trips, setTrips] = useState<any[]>([]);
  const [docFilter, setDocFilter] = useState("");
  const [vatFilter, setVatFilter] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Create form
  const [docType, setDocType] = useState("sales_invoice");
  const [cpId, setCpId] = useState("");
  const [tripId, setTripId] = useState("");
  const [currency, setCurrency] = useState("AZN");
  const [vatMode, setVatMode] = useState("vat_0");
  const [lineDesc, setLineDesc] = useState("Beynəlxalq yükdaşıma xidməti");
  const [lineQty, setLineQty] = useState("1");
  const [linePrice, setLinePrice] = useState("3500");
  const [autoPost, setAutoPost] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const qs = new URLSearchParams();
      if (docFilter) qs.set("doc_type", docFilter);
      if (vatFilter) qs.set("vat_mode", vatFilter);
      if (overdueOnly) qs.set("overdue_only", "true");
      const [invRes, cpRes, trRes] = await Promise.all([
        financeFetch<any>(`/api/v1/finance/invoices?${qs.toString()}`, role),
        financeFetch<any>("/api/v1/finance/counterparties", role),
        financeFetch<any>("/api/v1/finance/trips", role),
      ]);
      setInvoices(invRes.invoices || []);
      setCounterparties(cpRes.counterparties || []);
      setTrips(trRes.trips || []);
      if (!cpId && cpRes.counterparties?.length) setCpId(cpRes.counterparties[0].id);
    } catch (e: any) {
      setErr(e.message || "Fakturalar yüklənə bilmədi.");
    }
  }, [docFilter, vatFilter, overdueOnly, role]);

  useEffect(() => {
    load();
  }, [load]);

  const previewSub = (Number(lineQty) || 0) * (Number(linePrice) || 0);
  const previewVat = vatMode === "vat_18" ? previewSub * 0.18 : 0;
  const previewTotal = previewSub + previewVat;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const reqErr = invDynamic.validateRequired();
    if (reqErr) {
      onNotify(`Xəta: ${reqErr}`);
      return;
    }
    try {
      const pf = { ...DEFAULT_DOC_PREFIXES, ...(activeCompany?.doc_prefixes || {}) };
      const typePrefix =
        docType === "sales_invoice" ? pf.invoice : docType === "service_act" ? pf.act : "BILL";
      const created = await financeFetch<any>("/api/v1/finance/invoices", role, {
        method: "POST",
        body: JSON.stringify({
          company_id: activeCompany?.id || "",
          doc_prefix: activeCompany?.doc_prefix || "",
          type_prefix: typePrefix,
          separator: pf.separator || "-",
          include_year: pf.include_year !== false,
          doc_type: docType,
          counterparty_id: cpId,
          trip_card_id: tripId,
          currency,
          vat_mode: vatMode,
          auto_post: autoPost,
          lines: [{ description: lineDesc, quantity: lineQty, unit_price: linePrice }],
        }),
      });
      if (created?.id) {
        await invDynamic.saveForRow(String(created.id));
        await invSchema.reload();
      }
      invDynamic.reset();
      setShowCreate(false);
      await load();
      onNotify(
        created.pod_warning
          ? `Faktura yaradıldı (${created.invoice_number}). ${created.pod_warning}`
          : `Yeni faktura yaradıldı: ${created.invoice_number}`
      );
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handlePost = async (inv: any) => {
    try {
      await financeFetch(`/api/v1/finance/invoices/${inv.id}/post`, role, { method: "POST" });
      await load();
      onNotify(`${inv.invoice_number} təsdiqləndi və dəyişməz mühasibat jurnalına işləndi.`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleEqaime = async (inv: any, nextStatus: string) => {
    try {
      await financeFetch(`/api/v1/finance/invoices/${inv.id}/eqaime`, role, {
        method: "PATCH",
        body: JSON.stringify({ eqaime_status: nextStatus }),
      });
      await load();
      onNotify(`${inv.invoice_number} e-Qaimə statusu: ${EQAIME_LABELS[nextStatus]}`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleStorno = async (inv: any) => {
    try {
      await financeFetch(`/api/v1/finance/invoices/${inv.id}/storno`, role, {
        method: "POST",
        body: JSON.stringify({ reason: "İstifadəçi tələbi ilə mühasibat stornosu" }),
      });
      await load();
      onNotify(`${inv.invoice_number} storno (əks jurnal yazısı) ilə ləğv edildi.`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleDeleteDraft = async (inv: any) => {
    try {
      await financeFetch(`/api/v1/finance/invoices/${inv.id}`, role, { method: "DELETE" });
      await load();
      onNotify(`Qaralama faktura silindi: ${inv.invoice_number}`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  return (
    <div className="space-y-4">
      {err && (
        <div className="p-3.5 rounded-[10px] bg-red-50 border border-red-300 text-red-900 text-[12.5px] flex items-center justify-between">
          <span>Xəta: {err}</span>
          <button onClick={load} className="uyol-btn-secondary px-3 py-1 text-[11.5px] cursor-pointer">Yenidən cəhd edin</button>
        </div>
      )}
      {!isTableOnly && (
        <>
          <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-[#1E1E1E]">Fakturalar, Xidmət Aktları və e-Qaimə-Faktura</h3>
              <p className="text-[11.5px] text-[#3A3A3A]">
                AR Vergi Məcəlləsi uyğun ƏDV (0% beynəlxalq, 18% daxili, ƏDV-siz), VÖEN, POD yoxlaması və dəyişməz jurnal (Storno).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!isOpsOnly && (
                <>
                  <select value={docFilter} onChange={(e) => setDocFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
                    <option value="">Bütün sənədlər</option>
                    <option value="sales_invoice">Satış Fakturası (AR)</option>
                    <option value="service_act">Təhvil-Təslim Aktı</option>
                    <option value="vendor_bill">Alış Fakturası (AP)</option>
                  </select>
                  <select value={vatFilter} onChange={(e) => setVatFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
                    <option value="">Bütün ƏDV</option>
                    <option value="vat_0">ƏDV 0%</option>
                    <option value="vat_18">ƏDV 18%</option>
                    <option value="vat_exempt">ƏDV-siz</option>
                  </select>
                  <button
                    onClick={() => setOverdueOnly(!overdueOnly)}
                    className={`px-3 py-1.5 rounded-[10px] text-[12px] cursor-pointer ${overdueOnly ? "bg-red-600 text-white" : "uyol-btn-secondary"}`}
                  >
                    Vaxtı Keçmişlər
                  </button>
                </>
              )}
              <button
                onClick={() => downloadApiFile("/api/v1/finance/invoices/export")}
                className="uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
              </button>
              <ErpLinkButton target={{ area: "work", tab: "fin_arap" }}>Debitor / Kreditor</ErpLinkButton>
              <ErpLinkButton target={{ area: "tables", tab: "documents_vault" }}>Sənədlər (Drive)</ErpLinkButton>
              {!isOpsOnly && <SchemaManageButton schema={invSchema} tableTitle="Fakturalar & e-Qaimə" />}
              {role !== "operations_manager" && (
                <button onClick={() => setShowCreate(true)} className="uyol-btn-primary px-3.5 py-1.5 text-[12px] inline-flex items-center gap-1 cursor-pointer">
                  <Plus className="w-3.5 h-3.5" /> Yeni Faktura
                </button>
              )}
            </div>
          </div>

          {isOpsOnly && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Ümumi Sənədlər</div>
                  <div className="text-[22px] font-extrabold text-[#1E1E1E] mt-1">{invoices.length}</div>
                </div>
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Təsdiqlənmiş</div>
                  <div className="text-[22px] font-extrabold text-emerald-700 mt-1">
                    {invoices.filter((i) => i.status === "posted").length}
                  </div>
                </div>
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Qaralama</div>
                  <div className="text-[22px] font-extrabold text-[#1E1E1E] mt-1">
                    {invoices.filter((i) => i.status === "draft").length}
                  </div>
                </div>
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Vaxtı Keçmiş</div>
                  <div className="text-[22px] font-extrabold text-red-600 mt-1">
                    {invoices.filter((i) => i.is_overdue).length}
                  </div>
                </div>
              </div>
              <SplitTableRedirectCard
                title="Fakturalar & e-Qaimələr Cədvəli"
                count={invoices.length}
                tableId="invoices"
                description="Fakturaların siyahısı, ƏDV/vaxtı keçmiş filtrləri, təsdiqləmə, e-Qaimə göndərişi və Storno əməliyyatları «Cədvəl hissəsi»-ndədir."
              />
            </>
          )}
        </>
      )}

      {!isOpsOnly && (
      <div className="uyol-card overflow-x-auto">
        {isTableOnly && (
          <div className="px-4 py-3 border-b border-[#E6E6E6] flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[13.5px] text-[#1E1E1E]">Fakturalar &amp; e-Qaimələr ({invoices.length})</span>
            <div className="flex flex-wrap items-center gap-2">
              <select value={docFilter} onChange={(e) => setDocFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
                <option value="">Bütün sənədlər</option>
                <option value="sales_invoice">Satış Fakturası (AR)</option>
                <option value="service_act">Təhvil-Təslim Aktı</option>
                <option value="vendor_bill">Alış Fakturası (AP)</option>
              </select>
              <select value={vatFilter} onChange={(e) => setVatFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
                <option value="">Bütün ƏDV</option>
                <option value="vat_0">ƏDV 0%</option>
                <option value="vat_18">ƏDV 18%</option>
                <option value="vat_exempt">ƏDV-siz</option>
              </select>
              <button
                onClick={() => setOverdueOnly(!overdueOnly)}
                className={`px-3 py-1.5 rounded-[10px] text-[12px] cursor-pointer ${overdueOnly ? "bg-red-600 text-white" : "uyol-btn-secondary"}`}
              >
                Vaxtı Keçmişlər
              </button>
              <SchemaManageButton schema={invSchema} tableTitle="Fakturalar & e-Qaimə" />
            </div>
          </div>
        )}
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-3">Faktura &amp; e-Qaimə</th>
              <th className="px-3.5 py-3">Kontragent / VÖEN</th>
              <th className="px-3.5 py-3">Tarix / Son Ödəniş</th>
              <th className="px-3.5 py-3">ƏDV</th>
              <th className="px-3.5 py-3 text-right">Məbləğ</th>
              <th className="px-3.5 py-3 text-right">Qalıq</th>
              <th className="px-3.5 py-3">Status / e-Qaimə</th>
              <SchemaThCells schema={invSchema} className="px-3.5 py-3" />
              <th className="px-3.5 py-3 text-right">Əməliyyatlar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {invoices.map((inv) => (
              <tr key={inv.id} className={inv.is_overdue ? "bg-red-50/50" : ""}>
                <td className="px-3.5 py-3">
                  <div className="font-semibold text-[#1E1E1E]">{inv.invoice_number}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">
                    {inv.doc_type === "vendor_bill" ? "Alış (AP)" : inv.doc_type === "service_act" ? "Akt" : "Satış (AR)"} · {inv.eqaime_series}-{inv.eqaime_number}
                  </div>
                  {!inv.pod_verified && (
                    <div className="text-[10px] text-amber-700 font-medium inline-flex items-center gap-1 mt-0.5">
                      <AlertTriangle className="w-3 h-3" /> POD yoxdur
                    </div>
                  )}
                </td>
                <td className="px-3.5 py-3">
                  <div className="font-medium text-[#1E1E1E]">{inv.counterparty_name}</div>
                  <div className="text-[10.5px] text-[#3A3A3A] font-mono">VÖEN: {inv.counterparty_voen || "—"}</div>
                </td>
                <td className="px-3.5 py-3">
                  <div>{inv.issue_date}</div>
                  <div className={`text-[10.5px] ${inv.is_overdue ? "text-red-700 font-semibold" : "text-[#3A3A3A]"}`}>
                    Son: {inv.due_date} {inv.is_overdue ? `(+${inv.days_overdue} gün)` : ""}
                  </div>
                </td>
                <td className="px-3.5 py-3">
                  <span className="px-2 py-0.5 rounded-full bg-[#F2F2F7] text-[#1E1E1E] text-[10.5px] font-medium">
                    {VAT_LABELS[inv.vat_mode] || inv.vat_mode}
                  </span>
                </td>
                <td className="px-3.5 py-3 text-right">
                  <div className="font-semibold text-[#1E1E1E]">{fmtMoney(inv.total_orig, inv.currency)}</div>
                  {inv.currency !== "AZN" && <div className="text-[10.5px] text-[#3A3A3A]">≈ {fmtMoney(inv.total_azn)}</div>}
                </td>
                <td className="px-3.5 py-3 text-right font-semibold">
                  {Number(inv.remaining_orig) === 0 ? (
                    <span className="text-emerald-700">Ödənilib</span>
                  ) : (
                    <span className="text-[#1E1E1E]">{fmtMoney(inv.remaining_orig, inv.currency)}</span>
                  )}
                </td>
                <td className="px-3.5 py-3 space-y-1">
                  <div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                        inv.status === "posted"
                          ? "bg-emerald-100 text-emerald-800"
                          : inv.status === "cancelled"
                            ? "bg-red-100 text-red-800"
                            : "bg-gray-200 text-gray-800"
                      }`}
                    >
                      {inv.status === "posted" ? "Təsdiqlənib" : inv.status === "cancelled" ? "Storno / Ləğv" : "Qaralama"}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-[#3A3A3A]">e-Qaimə: <b>{EQAIME_LABELS[inv.eqaime_status] || inv.eqaime_status}</b></div>
                </td>
                <SchemaTdCells schema={invSchema} rowId={inv.id} className="px-3.5 py-3" />
                <td className="px-3.5 py-3 text-right">
                  {role !== "operations_manager" && (
                    <div className="inline-flex flex-wrap justify-end gap-1">
                      {inv.status === "draft" && (
                        <>
                          <button onClick={() => handlePost(inv)} className="uyol-btn-primary px-2.5 py-1 text-[11px] cursor-pointer">
                            Təsdiqlə
                          </button>
                          <button onClick={() => handleDeleteDraft(inv)} className="uyol-btn-secondary px-2 py-1 text-[11px] text-red-700 cursor-pointer">
                            Sil
                          </button>
                        </>
                      )}
                      {inv.status === "posted" && inv.eqaime_status === "approved" && (
                        <button onClick={() => handleEqaime(inv, "sent_to_eqaime")} className="uyol-btn-dark px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
                          <Send className="w-3 h-3" /> e-Qaimə
                        </button>
                      )}
                      {inv.status === "posted" && inv.eqaime_status === "sent_to_eqaime" && (
                        <button onClick={() => handleEqaime(inv, "signed")} className="bg-emerald-600 text-white rounded-[8px] px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer">
                          <CheckCircle2 className="w-3 h-3" /> İmzala
                        </button>
                      )}
                      {inv.status === "posted" && Number(inv.paid_orig) === 0 && (
                        <button onClick={() => handleStorno(inv)} className="uyol-btn-secondary px-2 py-1 text-[11px] text-red-700 inline-flex items-center gap-1 cursor-pointer">
                          <RotateCcw className="w-3 h-3" /> Storno
                        </button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {/* Create Invoice Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Yeni Faktura / Xidmət Aktı / Alış Fakturası</h4>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] mb-1 font-medium">Sənəd Növü</label>
                  <select value={docType} onChange={(e) => setDocType(e.target.value)} className="uyol-input w-full px-3 py-2">
                    <option value="sales_invoice">Satış Fakturası (AR)</option>
                    <option value="service_act">Xidmət Təhvil-Təslim Aktı</option>
                    <option value="vendor_bill">Daşıyıcı Alış Fakturası (AP)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] mb-1 font-medium">ƏDV Rejimi</label>
                  <select value={vatMode} onChange={(e) => setVatMode(e.target.value)} className="uyol-input w-full px-3 py-2">
                    <option value="vat_0">0% — Beynəlxalq Yükdaşıma</option>
                    <option value="vat_18">18% — Daxili Daşıma / Anbar</option>
                    <option value="vat_exempt">ƏDV-siz (Sadələşdirilmiş)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] mb-1 font-medium">Kontragent (VÖEN ilə)</label>
                <select value={cpId} onChange={(e) => setCpId(e.target.value)} className="uyol-input w-full px-3 py-2" required>
                  {counterparties.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (VÖEN: {c.voen || "—"})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] mb-1 font-medium">Bağlı Reys (POD yoxlaması)</label>
                  <select value={tripId} onChange={(e) => setTripId(e.target.value)} className="uyol-input w-full px-3 py-2">
                    <option value="">Reysə bağlama</option>
                    {trips.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.shipment_code} {t.pod_uploaded ? "(POD ✓)" : "(POD Yoxdur!)"}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] mb-1 font-medium">Valyuta</label>
                  <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="uyol-input w-full px-3 py-2">
                    {["AZN", "USD", "EUR", "TRY", "RUB", "GBP"].map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <input value={lineDesc} onChange={(e) => setLineDesc(e.target.value)} placeholder="Xidmət təsviri" className="uyol-input w-full px-3 py-2" required />
              <div className="grid grid-cols-2 gap-2.5">
                <input type="number" step="0.01" value={lineQty} onChange={(e) => setLineQty(e.target.value)} placeholder="Miqdar" className="uyol-input px-3 py-2" required />
                <input type="number" step="0.01" value={linePrice} onChange={(e) => setLinePrice(e.target.value)} placeholder="Vahid qiymət" className="uyol-input px-3 py-2" required />
              </div>

              <div className="p-3 rounded-[10px] bg-[#F2F2F7] flex items-center justify-between text-[12px]">
                <span>Əsas: <b>{fmtMoney(previewSub, currency)}</b> · ƏDV: <b>{fmtMoney(previewVat, currency)}</b></span>
                <span className="text-[14px] font-bold text-[#1E1E1E]">Yekun: {fmtMoney(previewTotal, currency)}</span>
              </div>

              <label className="flex items-center gap-2 text-[12px] cursor-pointer">
                <input type="checkbox" checked={autoPost} onChange={(e) => setAutoPost(e.target.checked)} />
                <span>Dərhal təsdiqlə və dəyişməz mühasibat jurnalına işlə (Post)</span>
              </label>

              <DynamicTargetInputs controller={invDynamic} />

              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Fakturanı Yaradın
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// SCREEN 4: Debitor / Kreditor (AR/AP), Aging & Üzləşdirmə Aktı
// ============================================================================
export function FinanceArApView({
  role,
  onNotify,
  sectionMode,
  initialSubTab,
}: {
  role: string;
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
  initialSubTab?: "balances" | "aging" | "reconciliation" | "notes";
}) {
  const split = usePageSplitMode();
  const { activeCompany } = useCompanyContext();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const isTableOnly = effectiveSection === "table";
  const cpSchema = useDynamicColumns("finance", "finance_counterparties");
  const [subTab, setSubTab] = useState<"balances" | "aging" | "reconciliation" | "notes">(
    initialSubTab || (isOpsOnly ? "reconciliation" : "balances")
  );
  const [counterparties, setCounterparties] = useState<any[]>([]);
  const [agingSide, setAgingSide] = useState<"ar" | "ap">("ar");
  const [aging, setAging] = useState<any>(null);
  const [notes, setNotes] = useState<any[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [showNewCp, setShowNewCp] = useState(false);
  const [cpName, setCpName] = useState("");
  const [cpType, setCpType] = useState("customer");
  const [cpVoen, setCpVoen] = useState("");
  const [cpTaxRegime, setCpTaxRegime] = useState("vat_payer");
  const [cpCurr, setCpCurr] = useState("AZN");
  const [cpDays, setCpDays] = useState("15");

  // Reconciliation
  const [recCpId, setRecCpId] = useState("");
  const [recFrom, setRecFrom] = useState("2026-01-01");
  const [recTo, setRecTo] = useState(new Date().toISOString().slice(0, 10));
  const [recAct, setRecAct] = useState<any>(null);

  // Add Credit/Debit note
  const [noteType, setNoteType] = useState<"credit_note" | "debit_note">("debit_note");
  const [noteCpId, setNoteCpId] = useState("");
  const [noteReason, setNoteReason] = useState("");
  const [noteAmt, setNoteAmt] = useState("");
  const [noteCurr, setNoteCurr] = useState("AZN");

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [cpRes, agRes, ntRes] = await Promise.all([
        financeFetch<any>("/api/v1/finance/counterparties", role),
        financeFetch<any>(`/api/v1/finance/ar-ap/aging?side=${agingSide}`, role),
        financeFetch<any>("/api/v1/finance/adjustment-notes", role),
      ]);
      const cps = cpRes.counterparties || [];
      setCounterparties(cps);
      setAging(agRes);
      setNotes(ntRes.notes || []);
      if (!recCpId && cps.length) setRecCpId(cps[0].id);
      if (!noteCpId && cps.length) setNoteCpId(cps[0].id);
    } catch (e: any) {
      setErr(e.message || "Debitor/Kreditor məlumatları yüklənə bilmədi.");
    }
  }, [agingSide, role]);

  useEffect(() => {
    load();
  }, [load]);

  const loadReconciliation = useCallback(async () => {
    if (!recCpId) return;
    try {
      const res = await financeFetch<any>(
        `/api/v1/finance/reconciliation/${recCpId}?date_from=${recFrom}&date_to=${recTo}`,
        role
      );
      setRecAct(res);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  }, [recCpId, recFrom, recTo, role]);

  const handleCreateCp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await financeFetch("/api/v1/finance/counterparties", role, {
        method: "POST",
        body: JSON.stringify({
          name: cpName,
          counterparty_type: cpType,
          voen: cpVoen,
          tax_regime: cpTaxRegime,
          default_currency: cpCurr,
          payment_term_days: Number(cpDays),
        }),
      });
      setShowNewCp(false);
      setCpName("");
      setCpVoen("");
      await load();
      onNotify("Yeni kontragent uğurla əlavə edildi.");
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  useEffect(() => {
    if (subTab === "reconciliation" && recCpId) {
      loadReconciliation();
    }
  }, [subTab, recCpId, loadReconciliation]);

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await financeFetch("/api/v1/finance/adjustment-notes", role, {
        method: "POST",
        body: JSON.stringify({
          note_type: noteType,
          counterparty_id: noteCpId,
          reason_category: "delay_penalty",
          reason_text: noteReason,
          amount_orig: noteAmt,
          currency: noteCurr,
          auto_post: true,
        }),
      });
      setNoteReason("");
      setNoteAmt("");
      await load();
      onNotify("Reklamasiya / Credit-Debit Note yaradıldı və kontragent balansına işləndi.");
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  return (
    <div className="space-y-4">
      {err && (
        <div className="p-3.5 rounded-[10px] bg-red-50 border border-red-300 text-red-900 text-[12.5px] flex items-center justify-between">
          <span>Xəta: {err}</span>
          <button onClick={load} className="uyol-btn-secondary px-3 py-1 text-[11.5px] cursor-pointer">Yenidən cəhd edin</button>
        </div>
      )}
      {!isTableOnly && (
      <div className="uyol-card p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
        {(isOpsOnly
          ? [
              { id: "reconciliation", label: "Üzləşdirmə Aktı (Акт сверки)" },
              { id: "aging", label: "Gecikmə Xülasəsi (Aging 0–90+)" },
              { id: "notes", label: "Yeni Credit/Debit Note" },
            ]
          : [
              { id: "balances", label: "Kontragent Balansları (AR / AP)" },
              { id: "aging", label: "Gecikmə Hesabatı (Aging 0–90+)" },
              { id: "reconciliation", label: "Üzləşdirmə Aktı (Акт сверки)" },
              { id: "notes", label: "Reklamasiya & Credit/Debit Notes" },
            ]
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id as any)}
            className={`px-3.5 py-2 rounded-[10px] text-[12px] cursor-pointer ${
              subTab === t.id ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold" : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E6E6E6]"
            }`}
          >
            {t.label}
          </button>
        ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ErpLinkButton target={{ area: "work", tab: "fin_invoices" }}>Fakturalar</ErpLinkButton>
          <ErpLinkButton target={{ area: "work", tab: "fin_treasury", slide: "treasury" }}>Bank &amp; Kassa</ErpLinkButton>
          <ErpLinkButton target={{ area: "work", tab: "crm_sales" }}>Müştərilər (CRM)</ErpLinkButton>
          {!isOpsOnly && <SchemaManageButton schema={cpSchema} tableTitle="Kontragentlər & AR/AP" />}
          {role !== "operations_manager" && (
            <button onClick={() => setShowNewCp(true)} className="uyol-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Yeni Kontragent (VÖEN)
            </button>
          )}
        </div>
      </div>
      )}

      {isOpsOnly && (
        <SplitTableRedirectCard
          title="Kontragent Balansları (AR/AP) & Credit/Debit Notes"
          count={counterparties.length}
          tableId="fin_counterparties"
          description="Kontragentlərin balans cədvəli və Credit/Debit Note siyahısı «Cədvəllər hissəsi»-ndədir."
        />
      )}

      {!isOpsOnly && subTab === "balances" && (
        <div className="uyol-card overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
              <tr>
                <th className="px-4 py-3">Kontragent &amp; Növ</th>
                <th className="px-4 py-3">VÖEN</th>
                <th className="px-4 py-3 text-right">Debitor (AR)</th>
                <th className="px-4 py-3 text-right">Kreditor (AP)</th>
                <th className="px-4 py-3 text-right">Vaxtı Keçmiş</th>
                <th className="px-4 py-3 text-right">Xalis Balans</th>
                <SchemaThCells schema={cpSchema} className="px-4 py-3" />
                <th className="px-4 py-3 text-center">Akt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6]">
              {counterparties.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#1E1E1E]">{c.name}</div>
                    <div className="text-[10.5px] text-[#3A3A3A]">{c.code} · {c.counterparty_type} · {c.country}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11.5px]">{c.voen || "—"}</td>
                  <td className="px-4 py-3 text-right font-medium text-blue-700">{fmtMoney(c.receivable_azn)}</td>
                  <td className="px-4 py-3 text-right font-medium text-orange-700">{fmtMoney(c.payable_azn)}</td>
                  <td className="px-4 py-3 text-right font-semibold text-red-700">
                    {fmtMoney(Number(c.overdue_receivable_azn) + Number(c.overdue_payable_azn))}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-[#1E1E1E]">{fmtMoney(c.net_balance_azn)}</td>
                  <SchemaTdCells schema={cpSchema} rowId={c.id} className="px-4 py-3" />
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => {
                        setRecCpId(c.id);
                        setSubTab("reconciliation");
                      }}
                      className="uyol-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FileText className="w-3 h-3" /> Üzləşdirmə
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === "aging" && aging && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <button onClick={() => setAgingSide("ar")} className={`px-4 py-2 rounded-[10px] text-[12px] cursor-pointer ${agingSide === "ar" ? "bg-[#1E1E1E] text-[#DDF32C] font-semibold" : "uyol-btn-secondary"}`}>
              Debitor Borcları (AR — Müştərilər)
            </button>
            <button onClick={() => setAgingSide("ap")} className={`px-4 py-2 rounded-[10px] text-[12px] cursor-pointer ${agingSide === "ap" ? "bg-[#1E1E1E] text-[#DDF32C] font-semibold" : "uyol-btn-secondary"}`}>
              Kreditor Borcları (AP — Daşıyıcılar)
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-[12px]">
            {[
              { k: "current", label: "Vaxtı çatmayıb" },
              { k: "0_30", label: "0–30 gün gecikmə" },
              { k: "31_60", label: "31–60 gün" },
              { k: "61_90", label: "61–90 gün" },
              { k: "90_plus", label: "90+ gün (Kritik)", danger: true },
              { k: "total", label: "Cəmi Açıq Borc", dark: true },
            ].map((b) => (
              <div key={b.k} className={`p-3 rounded-[10px] border ${b.dark ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]" : b.danger ? "bg-red-50 border-red-300 text-red-900" : "uyol-card"}`}>
                <div className="text-[10.5px] opacity-80">{b.label}</div>
                <div className="text-[15px] font-bold mt-0.5">{fmtMoney(aging.totals?.[b.k])}</div>
              </div>
            ))}
          </div>

          {!isOpsOnly && (
          <div className="uyol-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
                <tr>
                  <th className="px-3.5 py-2.5">Kontragent</th>
                  <th className="px-3.5 py-2.5 text-right">Cari</th>
                  <th className="px-3.5 py-2.5 text-right">0–30 gün</th>
                  <th className="px-3.5 py-2.5 text-right">31–60 gün</th>
                  <th className="px-3.5 py-2.5 text-right">61–90 gün</th>
                  <th className="px-3.5 py-2.5 text-right">90+ gün</th>
                  <th className="px-3.5 py-2.5 text-right">Cəmi (AZN)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6E6]">
                {(aging.by_counterparty || []).map((r: any) => (
                  <tr key={r.counterparty_id}>
                    <td className="px-3.5 py-2.5 font-medium">{r.counterparty_name}</td>
                    <td className="px-3.5 py-2.5 text-right">{fmtMoney(r.current)}</td>
                    <td className="px-3.5 py-2.5 text-right">{fmtMoney(r["0_30"])}</td>
                    <td className="px-3.5 py-2.5 text-right">{fmtMoney(r["31_60"])}</td>
                    <td className="px-3.5 py-2.5 text-right">{fmtMoney(r["61_90"])}</td>
                    <td className="px-3.5 py-2.5 text-right font-semibold text-red-700">{fmtMoney(r["90_plus"])}</td>
                    <td className="px-3.5 py-2.5 text-right font-bold">{fmtMoney(r.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </div>
      )}

      {subTab === "reconciliation" && (
        <div className="space-y-4">
          <div className="uyol-card p-4 flex flex-wrap items-end gap-3 text-[12px]">
            <div className="flex-1 min-w-[220px]">
              <label className="block text-[11px] font-medium mb-1">Kontragent Seçin</label>
              <select value={recCpId} onChange={(e) => setRecCpId(e.target.value)} className="uyol-input w-full px-3 py-2">
                {counterparties.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} (VÖEN: {c.voen || "—"})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium mb-1">Başlanğıc Tarix</label>
              <input type="date" value={recFrom} onChange={(e) => setRecFrom(e.target.value)} className="uyol-input px-3 py-2" />
            </div>
            <div>
              <label className="block text-[11px] font-medium mb-1">Son Tarix</label>
              <input type="date" value={recTo} onChange={(e) => setRecTo(e.target.value)} className="uyol-input px-3 py-2" />
            </div>
            <button onClick={loadReconciliation} className="uyol-btn-primary px-4 py-2 cursor-pointer">Göstərin</button>
            {recCpId && (
              <>
                <button
                  onClick={() => downloadApiFile(`/api/v1/finance/reconciliation/${recCpId}/export?date_from=${recFrom}&date_to=${recTo}&format=xlsx`)}
                  className="uyol-btn-secondary px-3 py-2 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Excel
                </button>
                <button onClick={() => window.print()} className="uyol-btn-dark px-3 py-2 inline-flex items-center gap-1 cursor-pointer">
                  <Printer className="w-3.5 h-3.5" /> Çap / PDF
                </button>
              </>
            )}
          </div>

          {recAct && (
            <div className="uyol-card p-5 space-y-3">
              <div className="border-b border-[#E6E6E6] pb-3 flex flex-wrap justify-between gap-2">
                <div>
                  <h4 className="text-[15px] font-bold text-[#1E1E1E]">{recAct.title}</h4>
                  <div className="text-[12px] text-[#3A3A3A]">
                    <b>{recAct.company_name}</b> (VÖEN: {recAct.company_voen}) ↔ <b>{recAct.counterparty.name}</b> (VÖEN: {recAct.counterparty.voen || "—"})
                  </div>
                </div>
                <div className="text-right text-[12px]">
                  <div>Dövr: <b>{recAct.date_from}</b> — <b>{recAct.date_to}</b></div>
                  <div>İlkin qalıq: <b>{fmtMoney(recAct.opening_balance_azn)}</b></div>
                </div>
              </div>

              <div className="divide-y divide-[#ECECF2] rounded-[10px] border border-[#E6E6E6] overflow-hidden">
                {(recAct.rows || []).map((r: any, idx: number) => (
                  <div key={idx} className="px-3.5 py-2.5 bg-white flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-[#1E1E1E]">{r.doc_no}</span>
                      <span className="text-[#666666] mx-1.5">·</span>
                      <span className="text-[#555555]">{r.date}</span>
                      <span className="text-[#666666] mx-1.5">·</span>
                      <span className="text-[#333333]">{r.description || r.doc_type}</span>
                    </div>
                    <div className="flex items-center gap-4 text-[11.5px] font-mono shrink-0">
                      <span className="text-blue-700">Dt: {fmtMoney(r.debit_azn)}</span>
                      <span className="text-orange-700">Kt: {fmtMoney(r.credit_azn)}</span>
                      <span className="font-bold text-[#1E1E1E]">Qalıq: {fmtMoney(r.running_balance_azn)}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-3.5 rounded-[10px] bg-[#1E1E1E] text-[#F2F2F2] flex flex-wrap justify-between items-center text-[12.5px]">
                <span>Dövr üzrə dövriyyə: Debet <b>{fmtMoney(recAct.total_debit_azn)}</b> · Kredit <b>{fmtMoney(recAct.total_credit_azn)}</b></span>
                <span className="text-[#DDF32C] font-bold">{recAct.closing_summary_azn}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === "notes" && (
        <div className="space-y-4">
          {!isTableOnly && role !== "operations_manager" && (
            <form onSubmit={handleCreateNote} className="uyol-card p-4 grid grid-cols-1 sm:grid-cols-6 gap-2.5 text-[12px]">
              <select value={noteType} onChange={(e) => setNoteType(e.target.value as any)} className="uyol-input px-3 py-2">
                <option value="debit_note">Debit Note (Cərimə / Artım)</option>
                <option value="credit_note">Credit Note (Endirim / Azalma)</option>
              </select>
              <select value={noteCpId} onChange={(e) => setNoteCpId(e.target.value)} className="uyol-input px-3 py-2 sm:col-span-2">
                {counterparties.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input value={noteReason} onChange={(e) => setNoteReason(e.target.value)} placeholder="Səbəb (gecikmə, zədə və s.)" className="uyol-input px-3 py-2 sm:col-span-3" required />
              <input type="number" step="0.01" value={noteAmt} onChange={(e) => setNoteAmt(e.target.value)} placeholder="Məbləğ" className="uyol-input px-3 py-2 sm:col-span-2" required />
              <select value={noteCurr} onChange={(e) => setNoteCurr(e.target.value)} className="uyol-input px-3 py-2">
                {["AZN", "USD", "EUR"].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <button type="submit" className="uyol-btn-primary py-2 sm:col-span-3 cursor-pointer">
                Sənədi Yaradın və Balansa İşləyin
              </button>
            </form>
          )}

          {!isOpsOnly && (
          <div className="uyol-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
                <tr>
                  <th className="px-3.5 py-2.5">Sənəd №</th>
                  <th className="px-3.5 py-2.5">Növ</th>
                  <th className="px-3.5 py-2.5">Kontragent</th>
                  <th className="px-3.5 py-2.5">Səbəb / Reklamasiya</th>
                  <th className="px-3.5 py-2.5 text-right">Məbləğ (AZN)</th>
                  <th className="px-3.5 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6E6]">
                {notes.map((n) => (
                  <tr key={n.id}>
                    <td className="px-3.5 py-2.5 font-mono font-semibold">{n.note_number}</td>
                    <td className="px-3.5 py-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${n.note_type === "credit_note" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-900"}`}>
                        {n.note_type === "credit_note" ? "Credit Note" : "Debit Note"}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 font-medium">{n.counterparty_name}</td>
                    <td className="px-3.5 py-2.5">{n.reason_text}</td>
                    <td className="px-3.5 py-2.5 text-right font-semibold">{fmtMoney(n.amount_azn)}</td>
                    <td className="px-3.5 py-2.5">{n.status === "posted" ? "Təsdiqlənib" : n.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </div>
      )}
      {showNewCp && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateCp} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Yeni Kontragent (Müştəri / Daşıyıcı / Agent)</h4>
              <button type="button" onClick={() => setShowNewCp(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <input value={cpName} onChange={(e) => setCpName(e.target.value)} placeholder="Şirkət adı (məs: Azərkonteyner MMC)" className="uyol-input w-full px-3 py-2" required />
              <div className="grid grid-cols-2 gap-2.5">
                <select value={cpType} onChange={(e) => setCpType(e.target.value)} className="uyol-input px-3 py-2">
                  <option value="customer">Müştəri (Debitor)</option>
                  <option value="carrier">Daşıyıcı (Kreditor)</option>
                  <option value="foreign_agent">Xarici Agent</option>
                  <option value="supplier">Təchizatçı</option>
                </select>
                <input value={cpVoen} onChange={(e) => setCpVoen(e.target.value)} placeholder="VÖEN (10 rəqəm)" className="uyol-input px-3 py-2 font-mono" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select value={cpTaxRegime} onChange={(e) => setCpTaxRegime(e.target.value)} className="uyol-input px-2.5 py-2">
                  <option value="vat_payer">ƏDV ödəyicisi</option>
                  <option value="simplified">Sadələşdirilmiş</option>
                  <option value="non_resident">Qeyri-rezident</option>
                </select>
                <select value={cpCurr} onChange={(e) => setCpCurr(e.target.value)} className="uyol-input px-2.5 py-2">
                  {["AZN", "USD", "EUR", "TRY", "RUB", "GBP"].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input type="number" value={cpDays} onChange={(e) => setCpDays(e.target.value)} placeholder="Ödəniş günü" className="uyol-input px-2.5 py-2" />
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 cursor-pointer">Kontragenti Yaradın</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
