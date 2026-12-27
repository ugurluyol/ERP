"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Database,
  Download,
  Fuel,
  Landmark,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import { downloadApiFile, financeFetch } from "@/lib/api";
import { SchemaManageButton, SchemaTdCells, SchemaThCells, useDynamicColumns } from "@/components/data-grid/UniversalDynamicColumns";
import { SplitTableRedirectCard, usePageSplitMode } from "@/erp/PageOperationsTablesSplit";
import { fmtMoney } from "./FinanceDashboardAndTrips";

// ============================================================================
// SCREEN 5: Bank, Kassa, Çoxlu Faktura Ödənişi & Ödəniş Təqvimi
// ============================================================================
export function FinanceTreasuryView({
  role,
  onNotify,
  sectionMode,
}: {
  role: string;
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
}) {
  const split = usePageSplitMode();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const isTableOnly = effectiveSection === "table";
  const paySchema = useDynamicColumns("finance", "finance_payments");
  const [subTab, setSubTab] = useState<"accounts" | "payments" | "calendar" | "import">(
    isTableOnly ? "payments" : "accounts"
  );
  const [accountsData, setAccountsData] = useState<any>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [calendar, setCalendar] = useState<any>(null);
  const [counterparties, setCounterparties] = useState<any[]>([]);
  const [openInvoices, setOpenInvoices] = useState<any[]>([]);
  const [forbidden, setForbidden] = useState<string | null>(null);

  // Payment creation modal with multi-invoice allocation!
  const [showPayModal, setShowPayModal] = useState(false);
  const [showAccModal, setShowAccModal] = useState(false);
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState<"bank" | "cash">("bank");
  const [accBank, setAccBank] = useState("");
  const [accIban, setAccIban] = useState("");
  const [accCurr, setAccCurr] = useState("AZN");
  const [accOpenBal, setAccOpenBal] = useState("0");

  const [payDir, setPayDir] = useState<"inflow" | "outflow">("inflow");
  const [payAccountId, setPayAccountId] = useState("");
  const [payCpId, setPayCpId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payRate, setPayRate] = useState("");
  const [payRef, setPayRef] = useState("");
  const [allocMap, setAllocMap] = useState<Record<string, string>>({});

  // Bank statement import
  const [stmtRows, setStmtRows] = useState<any[]>([]);

  // Add calendar item
  const [calDate, setCalDate] = useState(new Date().toISOString().slice(0, 10));
  const [calDir, setCalDir] = useState<"inflow" | "outflow">("outflow");
  const [calCat, setCalCat] = useState("carrier");
  const [calTitle, setCalTitle] = useState("");
  const [calAmt, setCalAmt] = useState("");

  const load = useCallback(async () => {
    setForbidden(null);
    try {
      const [accRes, payRes, calRes, cpRes, invRes] = await Promise.all([
        financeFetch<any>("/api/v1/finance/treasury/accounts", role),
        financeFetch<any>("/api/v1/finance/payments", role),
        financeFetch<any>("/api/v1/finance/payment-calendar?days_ahead=30", role),
        financeFetch<any>("/api/v1/finance/counterparties", role),
        financeFetch<any>("/api/v1/finance/invoices?unpaid_only=true", role),
      ]);
      setAccountsData(accRes);
      setPayments(payRes.payments || []);
      setCalendar(calRes);
      setCounterparties(cpRes.counterparties || []);
      setOpenInvoices(invRes.invoices || []);
      if (!payAccountId && accRes.accounts?.length) setPayAccountId(accRes.accounts[0].id);
      if (!payCpId && cpRes.counterparties?.length) setPayCpId(cpRes.counterparties[0].id);
    } catch (e: any) {
      if (String(e.message).includes("icazə yoxdur") || String(e.message).includes("403")) {
        setForbidden(e.message);
      } else {
        onNotify(`Xəta: ${e.message}`);
      }
    }
  }, [role]);

  useEffect(() => {
    load();
  }, [load]);

  if (forbidden) {
    return (
      <div className="uyol-card p-10 text-center space-y-3 max-w-xl mx-auto">
        <Lock className="w-10 h-10 mx-auto text-[#1E1E1E]" />
        <h3 className="text-[16px] font-semibold text-[#1E1E1E]">Bank və Kassa Bölməsi Qorunur (RBAC)</h3>
        <p className="text-[12.5px] text-[#3A3A3A]">{forbidden}</p>
        <p className="text-[11.5px] text-[#3A3A3A]">
          Bu bölməyə daxil olmaq üçün yuxarıdakı RBAC panelindən <b>Maliyyə Direktoru</b> və ya <b>Baş Mühasib</b> rolunu seçin.
        </p>
      </div>
    );
  }

  const selectedAcc = (accountsData?.accounts || []).find((a: any) => a.id === payAccountId);
  const matchingInvoices = openInvoices.filter((inv) => {
    const dirOk = payDir === "inflow" ? inv.doc_type !== "vendor_bill" : inv.doc_type === "vendor_bill";
    const cpOk = !payCpId || inv.counterparty_id === payCpId;
    const currOk = !selectedAcc || inv.currency === selectedAcc.currency;
    return dirOk && cpOk && currOk;
  });

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const allocations = Object.entries(allocMap)
      .filter(([, v]) => Number(v) > 0)
      .map(([invoice_id, allocated_orig]) => ({ invoice_id, allocated_orig }));
    try {
      const res = await financeFetch<any>("/api/v1/finance/payments", role, {
        method: "POST",
        body: JSON.stringify({
          direction: payDir,
          account_id: payAccountId,
          counterparty_id: payCpId,
          amount_orig: payAmount,
          currency: selectedAcc?.currency || "AZN",
          exchange_rate: payRate ? payRate : null,
          bank_reference: payRef,
          allocations,
        }),
      });
      setShowPayModal(false);
      setPayAmount("");
      setPayRate("");
      setPayRef("");
      setAllocMap({});
      await load();
      onNotify(
        `Ödəniş qeydə alındı (${res.payment_number}): ${res.allocations_count} faktura bağlandı, FX fərqi: ${res.realized_fx_diff_azn} AZN.`
      );
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleStornoPayment = async (p: any) => {
    try {
      await financeFetch(`/api/v1/finance/payments/${p.id}/storno`, role, {
        method: "POST",
        body: JSON.stringify({ reason: "Ödəniş geri qaytarıldı (Storno)" }),
      });
      await load();
      onNotify(`${p.payment_number} storno edildi; hesab və faktura qalıqları bərpa olundu.`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleUploadStatement = async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await financeFetch<any>("/api/v1/finance/bank-statements/import", role, {
        method: "POST",
        body: fd,
      });
      setStmtRows(res.rows || []);
      onNotify(`Bank çıxarışı yükləndi: ${res.total_rows} sətir avtomatik eşləşdirildi.`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleAddCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await financeFetch("/api/v1/finance/payment-calendar", role, {
        method: "POST",
        body: JSON.stringify({
          planned_date: calDate,
          direction: calDir,
          category: calCat,
          title: calTitle,
          amount_orig: calAmt,
          currency: "AZN",
        }),
      });
      setCalTitle("");
      setCalAmt("");
      await load();
      onNotify("Ödəniş təqviminə yeni plan əlavə edildi.");
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await financeFetch("/api/v1/finance/treasury/accounts", role, {
        method: "POST",
        body: JSON.stringify({
          name: accName,
          account_type: accType,
          bank_name: accBank,
          iban: accIban,
          currency: accCurr,
          opening_balance: accOpenBal,
        }),
      });
      setShowAccModal(false);
      setAccName("");
      setAccBank("");
      setAccIban("");
      setAccOpenBal("0");
      await load();
      onNotify("Yeni bank / kassa hesabı əlavə edildi.");
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  return (
    <div className="space-y-4">
      {!isTableOnly && (
      <div className="uyol-card p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(isOpsOnly
            ? [
                { id: "accounts", label: "Bank & Kassa Hesabları" },
                { id: "calendar", label: "Ödəniş Təqvimi (Cash Gap)" },
                { id: "import", label: "Bank Çıxarışı (CSV/Excel)" },
              ]
            : [
                { id: "accounts", label: "Bank & Kassa Hesabları" },
                { id: "payments", label: "Ödənişlər & Bağlanma" },
                { id: "calendar", label: "Ödəniş Təqvimi (Cash Gap)" },
                { id: "import", label: "Bank Çıxarışı (CSV/Excel)" },
              ]
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id as any)}
              className={`px-3.5 py-2 rounded-[10px] text-[12px] cursor-pointer ${
                subTab === t.id ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold" : "bg-[#F2F2F7] text-[#333333]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setShowAccModal(true)} className="uyol-btn-secondary px-3 py-2 text-[12px] inline-flex items-center gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Yeni Hesab
          </button>
          <button onClick={() => setShowPayModal(true)} className="uyol-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Yeni Ödəniş (Çoxlu Faktura)
          </button>
        </div>
      </div>
      )}

      {isOpsOnly && (
        <SplitTableRedirectCard
          title="Bank & Kassa Hərəkətləri Cədvəli"
          count={payments.length}
          tableId="fin_payments"
          description="Bütün daxilolma, məxaric, FX fərqi və Storno əməliyyatları «Cədvəllər hissəsi»-ndə yerləşir."
        />
      )}

      {subTab === "accounts" && accountsData && (
        <div className="space-y-4">
          <div className="p-4 rounded-[12px] bg-[#1E1E1E] text-[#F2F2F2] flex flex-wrap items-center justify-between">
            <div>
              <div className="text-[12px] text-[#CCCCCC]">Bütün Bank və Kassa Hesabları üzrə Ümumi Qalıq (AZN)</div>
              <div className="text-[24px] font-bold text-[#DDF32C]">{fmtMoney(accountsData.total_balance_azn)}</div>
            </div>
            <Landmark className="w-8 h-8 text-[#DDF32C]" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {(accountsData.accounts || []).map((a: any) => (
              <div key={a.id} className="uyol-card p-4 flex items-center justify-between gap-3">
                <div>
                  <span className="px-2 py-0.5 rounded-full bg-[#F2F2F7] text-[10.5px] font-semibold text-[#1E1E1E]">
                    {a.account_type === "cash" ? "Nağd Kassa" : a.bank_name || "Bank"}
                  </span>
                  <div className="text-[14px] font-semibold text-[#1E1E1E] mt-1">{a.name}</div>
                  <div className="text-[11px] font-mono text-[#3A3A3A]">{a.iban || "Daxili kassa uçotu"}</div>
                </div>
                <div className="text-right">
                  <div className="text-[18px] font-bold text-[#1E1E1E]">{fmtMoney(a.current_balance, a.currency)}</div>
                  {a.currency !== "AZN" && (
                    <div className="text-[11px] text-[#3A3A3A]">≈ {fmtMoney(a.current_balance_azn)} (@ {a.rate_to_azn})</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!isOpsOnly && subTab === "payments" && (
        <div className="uyol-card overflow-x-auto">
          <div className="px-4 py-2.5 border-b border-[#E6E6E6] flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[#1E1E1E]">Ödənişlər &amp; Faktura Bağlanması ({payments.length})</span>
            <SchemaManageButton schema={paySchema} tableTitle="Maliyyə Ödənişləri" />
          </div>
          <table className="w-full text-left text-[12px]">
            <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
              <tr>
                <th className="px-3.5 py-3">Ödəniş № / Tarix</th>
                <th className="px-3.5 py-3">İstiqamət &amp; Hesab</th>
                <th className="px-3.5 py-3">Kontragent</th>
                <th className="px-3.5 py-3 text-right">Məbləğ</th>
                <th className="px-3.5 py-3 text-right">FX Fərqi (AZN)</th>
                <th className="px-3.5 py-3">Bağlanan Fakturalar</th>
                <SchemaThCells schema={paySchema} className="px-3.5 py-3" />
                <th className="px-3.5 py-3 text-right">Əməliyyat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6]">
              {payments.map((p) => (
                <tr key={p.id} className={p.status === "cancelled" ? "opacity-55 bg-red-50/40" : ""}>
                  <td className="px-3.5 py-3">
                    <div className="font-mono font-semibold">{p.payment_number}</div>
                    <div className="text-[10.5px] text-[#3A3A3A]">{p.payment_date} · {p.bank_reference || "—"}</div>
                  </td>
                  <td className="px-3.5 py-3">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${p.direction === "inflow" ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800"}`}>
                      {p.direction === "inflow" ? <ArrowDownLeft className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                      {p.direction === "inflow" ? "Daxilolma" : "Məxaric"}
                    </span>
                    <div className="text-[10.5px] text-[#3A3A3A] mt-0.5">{p.account_name}</div>
                  </td>
                  <td className="px-3.5 py-3 font-medium">{p.counterparty_name}</td>
                  <td className="px-3.5 py-3 text-right">
                    <div className="font-semibold">{fmtMoney(p.amount_orig, p.currency)}</div>
                    {p.currency !== "AZN" && <div className="text-[10.5px] text-[#3A3A3A]">≈ {fmtMoney(p.amount_azn)}</div>}
                  </td>
                  <td className={`px-3.5 py-3 text-right font-semibold ${Number(p.realized_fx_diff_azn) > 0 ? "text-emerald-700" : Number(p.realized_fx_diff_azn) < 0 ? "text-red-700" : "text-[#3A3A3A]"}`}>
                    {Number(p.realized_fx_diff_azn) > 0 ? "+" : ""}
                    {fmtMoney(p.realized_fx_diff_azn)}
                  </td>
                  <td className="px-3.5 py-3">
                    <div className="flex flex-wrap gap-1">
                      {(p.allocations || []).map((a: any) => (
                        <span key={a.id} className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[10.5px] font-mono">
                          {a.invoice_number}: {fmtMoney(a.allocated_orig, p.currency)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <SchemaTdCells schema={paySchema} rowId={p.id} className="px-3.5 py-3" />
                  <td className="px-3.5 py-3 text-right">
                    {p.status === "posted" ? (
                      <button onClick={() => handleStornoPayment(p)} className="uyol-btn-secondary px-2 py-1 text-[11px] text-red-700 inline-flex items-center gap-1 cursor-pointer">
                        <RotateCcw className="w-3 h-3" /> Storno
                      </button>
                    ) : (
                      <span className="text-[11px] text-red-700 font-semibold">Storno edilib</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === "calendar" && calendar && (
        <div className="space-y-4">
          {calendar.has_cash_gap && (
            <div className="p-4 rounded-[12px] bg-red-50 border border-red-300 text-red-900 text-[12.5px] flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Kassa Kəsiri (Cash Gap) Aşkarlandı!</div>
                <div>
                  Başlanğıc kassa: <b>{fmtMoney(calendar.starting_cash_azn)}</b> → Minimum proqnoz qalıq:{" "}
                  <b>{fmtMoney(calendar.min_projected_azn)}</b>. İlk kəsir:{" "}
                  <b>{calendar.cash_gaps[0]?.date}</b> ({calendar.cash_gaps[0]?.title} — çatışmazlıq{" "}
                  <b>{fmtMoney(calendar.cash_gaps[0]?.deficit_azn)}</b>).
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleAddCalendar} className="uyol-card p-3.5 grid grid-cols-1 sm:grid-cols-6 gap-2 text-[12px]">
            <input type="date" value={calDate} onChange={(e) => setCalDate(e.target.value)} className="uyol-input px-2.5 py-2" required />
            <select value={calDir} onChange={(e) => setCalDir(e.target.value as any)} className="uyol-input px-2.5 py-2">
              <option value="outflow">Məxaric (−)</option>
              <option value="inflow">Daxilolma (+)</option>
            </select>
            <select value={calCat} onChange={(e) => setCalCat(e.target.value)} className="uyol-input px-2.5 py-2">
              <option value="carrier">Daşıyıcı</option>
              <option value="fuel">Yanacaq</option>
              <option value="rent">İcarə</option>
              <option value="tax">Vergi</option>
              <option value="salary">Əməkhaqqı</option>
              <option value="customer_receipt">Müştəri daxilolması</option>
            </select>
            <input value={calTitle} onChange={(e) => setCalTitle(e.target.value)} placeholder="Planlaşdırılan ödəniş adı" className="uyol-input px-2.5 py-2" required />
            <input type="number" step="0.01" value={calAmt} onChange={(e) => setCalAmt(e.target.value)} placeholder="Məbləğ (AZN)" className="uyol-input px-2.5 py-2" required />
            <button type="submit" className="uyol-btn-primary py-2 cursor-pointer">Təqvimə Əlavə Et</button>
          </form>

          {!isOpsOnly && (
          <div className="uyol-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
                <tr>
                  <th className="px-3.5 py-2.5">Tarix</th>
                  <th className="px-3.5 py-2.5">Maddə &amp; Kateqoriya</th>
                  <th className="px-3.5 py-2.5">İstiqamət</th>
                  <th className="px-3.5 py-2.5 text-right">Məbləğ (AZN)</th>
                  <th className="px-3.5 py-2.5 text-right">Proqnoz Kassa Qalığı</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6E6]">
                {(calendar.items || []).map((it: any) => (
                  <tr key={it.id} className={it.is_cash_gap ? "bg-red-50" : ""}>
                    <td className="px-3.5 py-2.5 font-mono">
                      <div>{it.planned_date}</div>
                      {it.status === "overdue" && <span className="text-[10px] text-red-700 font-semibold">Vaxtı keçib</span>}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium text-[#1E1E1E]">{it.title}</div>
                      <div className="text-[10.5px] text-[#3A3A3A]">{it.category} · {it.source === "invoice" ? "Faktura" : "Plan"}</div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${it.direction === "inflow" ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800"}`}>
                        {it.direction === "inflow" ? "+ Daxilolma" : "− Məxaric"}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-semibold">{fmtMoney(it.amount_azn)}</td>
                    <td className={`px-3.5 py-2.5 text-right font-bold ${it.is_cash_gap ? "text-red-700" : "text-[#1E1E1E]"}`}>
                      {fmtMoney(it.projected_balance_azn)} {it.is_cash_gap && "⚠ KƏSİR"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </div>
      )}

      {subTab === "import" && (
        <div className="uyol-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-[14px] font-semibold text-[#1E1E1E]">Bank Çıxarışı İdxalı (CSV / Excel) və Avto-Eşləşdirmə</h4>
              <p className="text-[11.5px] text-[#3A3A3A]">
                Sütunlar: <code>date, direction, amount, currency, voen, counterparty, reference, description</code>. Sistem VÖEN və faktura № üzrə avtomatik eşləşdirir.
              </p>
            </div>
            <label className="uyol-btn-primary px-4 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-4 h-4" /> Fayl Seçin (.csv / .xlsx)
              <input
                type="file"
                accept=".csv,.xlsx"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadStatement(f);
                }}
              />
            </label>
          </div>

          {stmtRows.length > 0 && (
            <div className="space-y-2">
              {stmtRows.map((r) => (
                <div key={r.row_no} className="p-3 rounded-[10px] border border-[#E6E6E6] bg-[#FAFAFC] flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <div className="min-w-0">
                    <span className="font-mono text-[#555555]">{r.date}</span>
                    <span className="mx-1.5 text-[#999999]">·</span>
                    <span className="font-semibold text-[#1E1E1E]">{fmtMoney(r.amount, r.currency)}</span>
                    <span className="mx-1.5 text-[#999999]">·</span>
                    <span className="text-[#333333]">{r.description}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-[#555555]">{r.matched_counterparty_name || "Kontragent tapılmadı"}</span>
                    {r.suggested_invoice_number && (
                      <span className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] font-semibold text-[11px]">
                        {r.suggested_invoice_number}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Multi-Invoice Payment Allocation Modal */}
      {showPayModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmitPayment} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Ödəniş Qeydiyyatı &amp; Çoxlu Faktura Bağlanması (Cash Application)</h4>
              <button type="button" onClick={() => setShowPayModal(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-[12px]">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium mb-1">İstiqamət</label>
                  <select value={payDir} onChange={(e) => { setPayDir(e.target.value as any); setAllocMap({}); }} className="uyol-input w-full px-3 py-2">
                    <option value="inflow">Daxilolma (Müştəridən AR)</option>
                    <option value="outflow">Məxaric (Daşıyıcıya AP)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">Bank / Kassa Hesabı</label>
                  <select value={payAccountId} onChange={(e) => { setPayAccountId(e.target.value); setAllocMap({}); }} className="uyol-input w-full px-3 py-2" required>
                    {(accountsData?.accounts || []).map((a: any) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.currency} · Qalıq: {a.current_balance})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium mb-1">Kontragent</label>
                <select value={payCpId} onChange={(e) => { setPayCpId(e.target.value); setAllocMap({}); }} className="uyol-input w-full px-3 py-2" required>
                  {counterparties.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <input type="number" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder={`Məbləğ (${selectedAcc?.currency || "AZN"})`} className="uyol-input px-3 py-2" required />
                <input type="number" step="0.000001" value={payRate} onChange={(e) => setPayRate(e.target.value)} placeholder="Məzənnə (boş=avto)" className="uyol-input px-3 py-2" />
                <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Bank sənəd №" className="uyol-input px-3 py-2" />
              </div>

              <div className="p-3 rounded-[10px] bg-[#F2F2F7] space-y-2">
                <div className="font-semibold text-[#1E1E1E]">
                  Açıq Fakturalar ({selectedAcc?.currency}) — Hissə-hissə və ya tam bağlama məbləğini yazın:
                </div>
                {matchingInvoices.length === 0 ? (
                  <div className="text-[11.5px] text-[#3A3A3A]">Bu kontragent və valyutada açıq faktura yoxdur (ödəniş avans kimi qeydə alınacaq).</div>
                ) : (
                  matchingInvoices.map((inv) => (
                    <div key={inv.id} className="flex items-center justify-between gap-2 bg-white p-2 rounded-[8px] border border-[#E6E6E6]">
                      <div>
                        <div className="font-mono font-semibold">{inv.invoice_number}</div>
                        <div className="text-[10.5px] text-[#3A3A3A]">
                          Qalıq: <b>{fmtMoney(inv.remaining_orig, inv.currency)}</b> · Faktura məzənnəsi: {inv.exchange_rate_snapshot}
                        </div>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Bağlanan məbləğ"
                        value={allocMap[inv.id] || ""}
                        onChange={(e) => setAllocMap({ ...allocMap, [inv.id]: e.target.value })}
                        className="uyol-input w-36 px-2.5 py-1.5 text-right"
                      />
                    </div>
                  ))
                )}
              </div>

              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Ödənişi Təsdiqləyin və FX Fərqini Hesablayın
              </button>
            </div>
          </form>
        </div>
      )}

      {showAccModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateAccount} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Yeni Bank Hesabı və ya Kassa</h4>
              <button type="button" onClick={() => setShowAccModal(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <input value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="Hesab adı (məs: Unibank USD)" className="uyol-input w-full px-3 py-2" required />
              <div className="grid grid-cols-2 gap-2.5">
                <select value={accType} onChange={(e) => setAccType(e.target.value as any)} className="uyol-input px-3 py-2">
                  <option value="bank">Bank Hesabı</option>
                  <option value="cash">Nağd Kassa</option>
                </select>
                <select value={accCurr} onChange={(e) => setAccCurr(e.target.value)} className="uyol-input px-3 py-2">
                  {["AZN", "USD", "EUR", "GBP", "TRY", "RUB"].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <input value={accBank} onChange={(e) => setAccBank(e.target.value)} placeholder="Bank adı" className="uyol-input w-full px-3 py-2" />
              <input value={accIban} onChange={(e) => setAccIban(e.target.value)} placeholder="IBAN" className="uyol-input w-full px-3 py-2 font-mono" />
              <input type="number" step="0.01" value={accOpenBal} onChange={(e) => setAccOpenBal(e.target.value)} placeholder="İlkin qalıq" className="uyol-input w-full px-3 py-2" />
              <button type="submit" className="uyol-btn-primary w-full py-2.5 cursor-pointer">Hesabı Yaradın</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// SCREEN 6: Avtopark Xərcləri və Sürücü Hesablaşmaları (Fleet Finance)
// ============================================================================
export function FinanceFleetFinanceView({
  role,
  onNotify,
  sectionMode,
  tableKind,
}: {
  role: string;
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
  tableKind?: "expenses" | "settlements";
}) {
  const split = usePageSplitMode();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const isTableOnly = effectiveSection === "table";
  const fleetExpSchema = useDynamicColumns("finance", "finance_fleet_expenses");
  const drvSetSchema = useDynamicColumns("finance", "finance_driver_settlements");
  const [analytics, setAnalytics] = useState<any>(null);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [err, setErr] = useState<string | null>(null);

  // New fleet expense
  const [plate, setPlate] = useState("90-UY-101");
  const [cat, setCat] = useState("fuel");
  const [desc, setDesc] = useState("");
  const [km, setKm] = useState("1000");
  const [fuelActual, setFuelActual] = useState("330");
  const [amt, setAmt] = useState("");

  // New driver settlement
  const [drvName, setDrvName] = useState("");
  const [drvBasis, setDrvBasis] = useState("per_trip");
  const [drvMetric, setDrvMetric] = useState("4");
  const [drvRate, setDrvRate] = useState("400");
  const [drvAdv, setDrvAdv] = useState("200");
  const [drvFine, setDrvFine] = useState("0");

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [an, ex, st] = await Promise.all([
        financeFetch<any>("/api/v1/finance/fleet/analytics", role),
        financeFetch<any>("/api/v1/finance/fleet/expenses", role),
        financeFetch<any>("/api/v1/finance/drivers/settlements", role),
      ]);
      setAnalytics(an);
      setExpenses(ex.expenses || []);
      setSettlements(st.settlements || []);
    } catch (e: any) {
      setErr(e.message || "Avtopark məlumatları yüklənə bilmədi.");
    }
  }, [role]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddFleet = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await financeFetch("/api/v1/finance/fleet/expenses", role, {
        method: "POST",
        body: JSON.stringify({
          vehicle_plate: plate,
          category: cat,
          description: desc,
          km_driven: cat === "fuel" ? km : "0",
          fuel_liters_actual: cat === "fuel" ? fuelActual : "0",
          amount_orig: amt,
          currency: "AZN",
        }),
      });
      setDesc("");
      setAmt("");
      await load();
      onNotify("Avtopark xərci qeydə alındı (yanacaq normativ sapması hesablandı).");
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleAddDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await financeFetch("/api/v1/finance/drivers/settlements", role, {
        method: "POST",
        body: JSON.stringify({
          driver_name: drvName,
          vehicle_plate: plate,
          period_label: new Date().toISOString().slice(0, 7),
          calc_basis: drvBasis,
          trips_count: drvBasis === "per_trip" ? Number(drvMetric) : 1,
          total_km: drvBasis === "per_km" ? drvMetric : "0",
          total_tons: drvBasis === "per_ton" ? drvMetric : "0",
          freight_base_azn: drvBasis === "percent_freight" ? drvMetric : "0",
          rate_value: drvRate,
          per_diem_advance_azn: drvAdv,
          fine_deductions_azn: drvFine,
        }),
      });
      setDrvName("");
      await load();
      onNotify("Sürücü hesablaşma cədvəli yaradıldı.");
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleDriverStatus = async (id: string, status: string) => {
    await financeFetch(`/api/v1/finance/drivers/settlements/${id}`, role, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await load();
    onNotify("Sürücü hesablaşma statusu yeniləndi.");
  };

  return (
    <div className="space-y-5">
      {err && (
        <div className="p-3.5 rounded-[10px] bg-red-50 border border-red-300 text-red-900 text-[12.5px] flex items-center justify-between">
          <span>Xəta: {err}</span>
          <button onClick={load} className="uyol-btn-secondary px-3 py-1 text-[11.5px] cursor-pointer">Yenidən cəhd edin</button>
        </div>
      )}
      {/* Fleet Analytics Summary */}
      {!isTableOnly && analytics && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="uyol-card p-4">
            <div className="text-[11.5px] text-[#3A3A3A]">Ümumi Avtopark Xərcləri</div>
            <div className="text-[22px] font-bold text-[#1E1E1E]">{fmtMoney(analytics.total_fleet_expenses_azn)}</div>
          </div>
          <div className="uyol-card p-4 bg-amber-50 border-amber-300">
            <div className="text-[11.5px] text-amber-900 flex items-center gap-1.5">
              <Fuel className="w-4 h-4" /> Normativdən Artıq Yanacaq Sərfiyyatı
            </div>
            <div className="text-[22px] font-bold text-amber-950">+{Number(analytics.total_fuel_overrun_liters).toFixed(1)} Litr</div>
          </div>
          <div className="uyol-card p-4 bg-[#1E1E1E] text-[#F2F2F2]">
            <div className="text-[11.5px] text-[#CCCCCC]">Aktiv Avtopark Nəqliyyatı</div>
            <div className="text-[22px] font-bold text-[#DDF32C]">{analytics.by_vehicle?.length || 0} maşın</div>
          </div>
        </div>
      )}

      {/* Vehicle Analytics Table */}
      {effectiveSection === "all" && (
      <div className="uyol-card overflow-x-auto">
        <div className="px-4 py-3 border-b border-[#E6E6E6] font-semibold text-[13.5px]">Nəqliyyat Vasitəsi üzrə Xərc və Yanacaq Normativ Analizi</div>
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#F2F2F7]">
            <tr>
              <th className="px-3.5 py-2.5">Maşın</th>
              <th className="px-3.5 py-2.5 text-right">Yanacaq (AZN)</th>
              <th className="px-3.5 py-2.5 text-right">Təmir / Ehtiyat</th>
              <th className="px-3.5 py-2.5 text-right">Cərimə</th>
              <th className="px-3.5 py-2.5 text-right">Normativ vs Faktiki (L)</th>
              <th className="px-3.5 py-2.5 text-right">AZN / km</th>
              <th className="px-3.5 py-2.5 text-right">Cəmi (AZN)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {(analytics?.by_vehicle || []).map((v: any) => (
              <tr key={v.vehicle_plate}>
                <td className="px-3.5 py-2.5">
                  <div className="font-semibold">{v.vehicle_plate}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">{v.vehicle_label}</div>
                </td>
                <td className="px-3.5 py-2.5 text-right">{fmtMoney(v.fuel_azn)}</td>
                <td className="px-3.5 py-2.5 text-right">{fmtMoney(v.repair_azn)}</td>
                <td className="px-3.5 py-2.5 text-right text-red-700">{fmtMoney(v.fines_azn)}</td>
                <td className="px-3.5 py-2.5 text-right">
                  <span>{Number(v.fuel_norm_l).toFixed(0)}L / {Number(v.fuel_actual_l).toFixed(0)}L </span>
                  {Number(v.fuel_variance_l) > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 text-[10.5px] font-semibold">
                      +{Number(v.fuel_variance_l).toFixed(1)}L
                    </span>
                  )}
                </td>
                <td className="px-3.5 py-2.5 text-right font-mono">{Number(v.cost_per_km_azn).toFixed(2)} ₼</td>
                <td className="px-3.5 py-2.5 text-right font-bold">{fmtMoney(v.total_azn)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {/* Add Fleet Expense Form */}
      {!isTableOnly && (
      <form onSubmit={handleAddFleet} className="uyol-card p-4 grid grid-cols-1 sm:grid-cols-7 gap-2 text-[12px]">
        <input value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="Qeydiyyat №" className="uyol-input px-2.5 py-2" required />
        <select value={cat} onChange={(e) => setCat(e.target.value)} className="uyol-input px-2.5 py-2">
          <option value="fuel">Yanacaq</option>
          <option value="repair">Təmir</option>
          <option value="parts">Ehtiyat hissə</option>
          <option value="inspection">Texniki baxış</option>
          <option value="insurance">Sığorta</option>
          <option value="fine">Yol cəriməsi</option>
        </select>
        <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Xərc təsviri" className="uyol-input px-2.5 py-2 sm:col-span-2" required />
        {cat === "fuel" ? (
          <>
            <input type="number" value={km} onChange={(e) => setKm(e.target.value)} placeholder="Yürüş (km)" className="uyol-input px-2.5 py-2" />
            <input type="number" value={fuelActual} onChange={(e) => setFuelActual(e.target.value)} placeholder="Faktiki Litr" className="uyol-input px-2.5 py-2" />
          </>
        ) : (
          <div className="sm:col-span-2 text-[11px] text-[#3A3A3A] flex items-center">Yanacaq seçildikdə km/L sapması hesablanır</div>
        )}
        <div className="flex gap-1.5">
          <input type="number" step="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="AZN" className="uyol-input w-full px-2.5 py-2" required />
          <button type="submit" className="uyol-btn-primary px-3 py-2 cursor-pointer shrink-0">+ Yaz</button>
        </div>
      </form>
      )}

      {/* Detailed Fleet Expenses Log */}
      {!isOpsOnly && (!isTableOnly || !tableKind || tableKind === "expenses") && (
      <div className="uyol-card overflow-x-auto">
        <div className="px-4 py-3 border-b border-[#E6E6E6] flex items-center justify-between gap-2">
          <span className="font-semibold text-[13px]">Avtopark Xərc Qeydləri ({expenses.length})</span>
          <SchemaManageButton schema={fleetExpSchema} tableTitle="Avtopark Xərcləri" />
        </div>
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#F2F2F7]">
            <tr>
              <th className="px-3.5 py-2">Tarix</th>
              <th className="px-3.5 py-2">Maşın</th>
              <th className="px-3.5 py-2">Kateqoriya &amp; Təsvir</th>
              <th className="px-3.5 py-2 text-right">Yanacaq Sapması</th>
              <th className="px-3.5 py-2 text-right">Məbləğ (AZN)</th>
              <SchemaThCells schema={fleetExpSchema} className="px-3.5 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {expenses.map((ex) => (
              <tr key={ex.id}>
                <td className="px-3.5 py-2">{ex.expense_date}</td>
                <td className="px-3.5 py-2 font-semibold">{ex.vehicle_plate}</td>
                <td className="px-3.5 py-2">
                  <span className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[10.5px] font-semibold mr-1.5 uppercase">{ex.category}</span>
                  <span>{ex.description}</span>
                </td>
                <td className="px-3.5 py-2 text-right">
                  {ex.category === "fuel" ? (
                    <span className={ex.is_fuel_overrun ? "text-red-700 font-semibold" : "text-emerald-700"}>
                      {Number(ex.fuel_variance_liters) > 0 ? "+" : ""}{Number(ex.fuel_variance_liters).toFixed(1)} L
                    </span>
                  ) : "—"}
                </td>
                <td className="px-3.5 py-2 text-right font-semibold">{fmtMoney(ex.amount_azn)}</td>
                <SchemaTdCells schema={fleetExpSchema} rowId={ex.id} className="px-3.5 py-2" />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {/* Driver Settlements Table */}
      {!isOpsOnly && (!isTableOnly || tableKind === "settlements") && (
      <div className="uyol-card overflow-x-auto">
        <div className="px-4 py-3 border-b border-[#E6E6E6] flex flex-wrap justify-between items-center gap-2">
          <span className="font-semibold text-[13.5px]">Sürücü Hesablaşma Cədvəli (Reys / km / Ton / % + Ezamiyyət − Cərimə)</span>
          <SchemaManageButton schema={drvSetSchema} tableTitle="Sürücü Hesablaşmaları" />
        </div>
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-2.5">Sürücü &amp; Maşın</th>
              <th className="px-3.5 py-2.5">Hesablama Əsası</th>
              <th className="px-3.5 py-2.5 text-right">Əsas Haqq</th>
              <th className="px-3.5 py-2.5 text-right">Ezamiyyət (+)</th>
              <th className="px-3.5 py-2.5 text-right">Cərimə (−)</th>
              <th className="px-3.5 py-2.5 text-right">Xalis Ödəniləcək</th>
              <SchemaThCells schema={drvSetSchema} className="px-3.5 py-2.5" />
              <th className="px-3.5 py-2.5 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {settlements.map((s) => (
              <tr key={s.id}>
                <td className="px-3.5 py-2.5">
                  <div className="font-semibold">{s.driver_name}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">{s.vehicle_plate} · {s.period_label}</div>
                </td>
                <td className="px-3.5 py-2.5 text-[11px]">
                  {s.calc_basis === "per_trip" ? `${s.trips_count} reys × ${Number(s.rate_value)} ₼` : s.calc_basis === "per_km" ? `${Number(s.total_km)} km × ${Number(s.rate_value)} ₼` : `Fraxtın ${Number(s.rate_value)}%-i`}
                </td>
                <td className="px-3.5 py-2.5 text-right">{fmtMoney(s.base_earnings_azn)}</td>
                <td className="px-3.5 py-2.5 text-right text-emerald-700">+{fmtMoney(s.per_diem_advance_azn)}</td>
                <td className="px-3.5 py-2.5 text-right text-red-700">−{fmtMoney(s.fine_deductions_azn)}</td>
                <td className="px-3.5 py-2.5 text-right font-bold text-[#1E1E1E]">{fmtMoney(s.net_payable_azn)}</td>
                <SchemaTdCells schema={drvSetSchema} rowId={s.id} className="px-3.5 py-2.5" />
                <td className="px-3.5 py-2.5 text-right">
                  {s.status === "paid" ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-semibold">Ödənilib</span>
                  ) : (
                    <button
                      onClick={() => handleDriverStatus(s.id, s.status === "calculated" ? "approved" : "paid")}
                      className="uyol-btn-primary px-2.5 py-1 text-[11px] cursor-pointer"
                    >
                      {s.status === "calculated" ? "Təsdiqlə" : "Ödənildi Et"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {/* Add Driver Settlement */}
      {!isTableOnly && (
      <form onSubmit={handleAddDriver} className="uyol-card p-3.5 grid grid-cols-1 sm:grid-cols-8 gap-2 text-[12px]">
        <input value={drvName} onChange={(e) => setDrvName(e.target.value)} placeholder="Sürücü Ad Soyad" className="uyol-input px-2.5 py-2 sm:col-span-2" required />
        <select value={drvBasis} onChange={(e) => setDrvBasis(e.target.value)} className="uyol-input px-2.5 py-2">
          <option value="per_trip">Reys başına</option>
          <option value="per_km">Km başına</option>
          <option value="per_ton">Ton başına</option>
          <option value="percent_freight">Fraxt %</option>
        </select>
        <input
          type="number"
          step="0.01"
          value={drvMetric}
          onChange={(e) => setDrvMetric(e.target.value)}
          placeholder={drvBasis === "per_trip" ? "Reys sayı" : drvBasis === "per_km" ? "Yürüş (km)" : drvBasis === "per_ton" ? "Ton" : "Fraxt (AZN)"}
          className="uyol-input px-2.5 py-2"
        />
        <input type="number" step="0.01" value={drvRate} onChange={(e) => setDrvRate(e.target.value)} placeholder={drvBasis === "percent_freight" ? "Faiz (%)" : "Tarif (AZN)"} className="uyol-input px-2.5 py-2" />
        <input type="number" step="0.01" value={drvAdv} onChange={(e) => setDrvAdv(e.target.value)} placeholder="Ezamiyyət (+)" className="uyol-input px-2.5 py-2" />
        <input type="number" step="0.01" value={drvFine} onChange={(e) => setDrvFine(e.target.value)} placeholder="Cərimə (−)" className="uyol-input px-2.5 py-2" />
        <button type="submit" className="uyol-btn-dark py-2 cursor-pointer">Hesabla</button>
      </form>
      )}

      {isOpsOnly && (
        <SplitTableRedirectCard
          title="Avtopark Xərcləri & Sürücü Hesablaşmaları Cədvəlləri"
          count={expenses.length + settlements.length}
          tableId="fin_fleet_expenses"
          description="Avtopark xərc qeydləri və sürücü hesablaşma təsdiqləri «Cədvəllər hissəsi»-ndə yerləşir."
        />
      )}
    </div>
  );
}

// ============================================================================
// SCREEN 7: Məzənnələr, 1C Sinxronizasiya, Dəyişməz Jurnal & Parametrlər
// ============================================================================
export function FinanceFxAnd1cView({
  role,
  onNotify,
  sectionMode,
}: {
  role: string;
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
}) {
  const split = usePageSplitMode();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const isTableOnly = effectiveSection === "table";
  const fxSchema = useDynamicColumns("finance", "finance_exchange_rates");
  const onecSchema = useDynamicColumns("finance", "finance_1c_logs");
  const [subTab, setSubTab] = useState<"fx" | "onec" | "ledger" | "audit" | "settings">("fx");
  const [fxData, setFxData] = useState<any>(null);
  const [onecData, setOnecData] = useState<any>(null);
  const [ledgerData, setLedgerData] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [forbidden, setForbidden] = useState<string | null>(null);
  const [exportPreview, setExportPreview] = useState<string>("");

  // Manual FX form
  const [fxCurr, setFxCurr] = useState("EUR");
  const [fxDate, setFxDate] = useState(new Date().toISOString().slice(0, 10));
  const [fxVal, setFxVal] = useState("1.865000");

  const load = useCallback(async () => {
    setForbidden(null);
    try {
      const [fxRes, oneRes, ledRes, audRes, stRes] = await Promise.all([
        financeFetch<any>("/api/v1/finance/exchange-rates", role),
        financeFetch<any>("/api/v1/finance/1c/status", role),
        financeFetch<any>("/api/v1/finance/ledger?limit=50", role),
        financeFetch<any>("/api/v1/finance/audit-logs?limit=100", role),
        financeFetch<any>("/api/v1/finance/settings", role),
      ]);
      setFxData(fxRes);
      setOnecData(oneRes);
      setLedgerData(ledRes);
      setAuditLogs(audRes.logs || []);
      setSettings(stRes);
    } catch (e: any) {
      if (String(e.message).includes("icazə yoxdur") || String(e.message).includes("403")) {
        setForbidden(e.message);
      } else {
        onNotify(`Xəta: ${e.message}`);
      }
    }
  }, [role]);

  useEffect(() => {
    load();
  }, [load]);

  if (forbidden) {
    return (
      <div className="uyol-card p-10 text-center space-y-3 max-w-xl mx-auto">
        <Lock className="w-10 h-10 mx-auto text-[#1E1E1E]" />
        <h3 className="text-[16px] font-semibold text-[#1E1E1E]">Məzənnə və 1C Bölməsi Qorunur (RBAC)</h3>
        <p className="text-[12.5px] text-[#3A3A3A]">{forbidden}</p>
      </div>
    );
  }

  const handleSaveFx = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await financeFetch("/api/v1/finance/exchange-rates", role, {
        method: "POST",
        body: JSON.stringify({ rate_date: fxDate, currency_code: fxCurr, rate_to_azn: fxVal, source: "manual" }),
      });
      await load();
      onNotify(`${fxDate} tarixi üçün 1 ${fxCurr} = ${fxVal} AZN yadda saxlanıldı.`);
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  const handleFetchLiveFx = async () => {
    const res = await financeFetch<any>("/api/v1/finance/exchange-rates/fetch-live", role, { method: "POST" });
    await load();
    onNotify(`Canlı məzənnələr yeniləndi (${res.source}).`);
  };

  const handle1cExport = async (fmt: "odata_json" | "enterprisedata_xml") => {
    const res = await financeFetch<any>(`/api/v1/finance/1c/export?entity=all&payload_format=${fmt}`, role, {
      method: "POST",
    });
    setExportPreview(res.payload);
    await load();
    onNotify(`1C sinxronizasiya paketi hazırlandı: ${res.exported_count} qeyd (${fmt}).`);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await financeFetch("/api/v1/finance/settings", role, {
        method: "PATCH",
        body: JSON.stringify({
          low_margin_threshold_pct: settings.low_margin_threshold_pct,
          pod_invoice_policy: settings.pod_invoice_policy,
          default_fuel_norm_l_100km: settings.default_fuel_norm_l_100km,
        }),
      });
      onNotify("Maliyyə parametrləri yeniləndi.");
    } catch (e: any) {
      onNotify(`Xəta: ${e.message}`);
    }
  };

  return (
    <div className="space-y-4">
      {!isTableOnly && (
      <div className="uyol-card p-3 flex flex-wrap gap-2">
        {[
          { id: "fx", label: "Məzənnələr (AZN Əsas)" },
          { id: "onec", label: "1C:Enterprise Sinxronizasiya" },
          { id: "ledger", label: "Dəyişməz Mühasibat Jurnalı" },
          { id: "audit", label: `Audit Logları (${auditLogs.length})` },
          { id: "settings", label: "Maliyyə Siyasəti & POD" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id as any)}
            className={`px-3.5 py-2 rounded-[10px] text-[12px] cursor-pointer ${
              subTab === t.id ? "bg-[#DDF32C] text-[#1E1E1E] font-semibold" : "bg-[#F2F2F7] text-[#333333]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      )}

      {subTab === "fx" && fxData && (
        <div className="space-y-4">
          {!isTableOnly && (
          <>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
            {["AZN", "USD", "EUR", "GBP", "TRY", "RUB"].map((code) => {
              const info = fxData.latest?.[code];
              return (
                <div key={code} className={`p-3 rounded-[10px] border ${code === "AZN" ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]" : "uyol-card"}`}>
                  <div className="text-[11px] font-semibold">{code} → AZN</div>
                  <div className="text-[16px] font-bold font-mono mt-0.5">{info?.rate_to_azn || "1.000000"}</div>
                  <div className="text-[10px] opacity-75">{info?.rate_date || "—"}</div>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleSaveFx} className="uyol-card p-4 flex flex-wrap items-center gap-2.5 text-[12px]">
            <input type="date" value={fxDate} onChange={(e) => setFxDate(e.target.value)} className="uyol-input px-3 py-2" />
            <select value={fxCurr} onChange={(e) => setFxCurr(e.target.value)} className="uyol-input px-3 py-2">
              {["USD", "EUR", "GBP", "TRY", "RUB"].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input type="number" step="0.000001" value={fxVal} onChange={(e) => setFxVal(e.target.value)} placeholder="1 vahid = ? AZN" className="uyol-input px-3 py-2 w-40 font-mono" required />
            <button type="submit" className="uyol-btn-primary px-4 py-2 cursor-pointer">Məzənnə Əlavə Et</button>
            <button type="button" onClick={handleFetchLiveFx} className="uyol-btn-dark px-4 py-2 inline-flex items-center gap-1.5 cursor-pointer ml-auto">
              <RefreshCw className="w-3.5 h-3.5" /> Canlı API-dən Yenilə
            </button>
          </form>
          </>
          )}

          {!isOpsOnly && (
          <div className="uyol-card overflow-x-auto">
            <div className="px-4 py-2.5 border-b border-[#E6E6E6] flex items-center justify-between">
              <span className="text-[13px] font-semibold">Məzənnə Tarixçəsi</span>
              <SchemaManageButton schema={fxSchema} tableTitle="Valyuta Məzənnələri" />
            </div>
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#F2F2F7]">
                <tr>
                  <th className="px-3.5 py-2.5">Tarix</th>
                  <th className="px-3.5 py-2.5">Valyuta</th>
                  <th className="px-3.5 py-2.5 text-right">Məzənnə (AZN, DECIMAL 18,6)</th>
                  <th className="px-3.5 py-2.5">Mənbə</th>
                  <SchemaThCells schema={fxSchema} className="px-3.5 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6E6]">
                {(fxData.history || []).slice(0, 20).map((r: any) => (
                  <tr key={r.id}>
                    <td className="px-3.5 py-2">{r.rate_date}</td>
                    <td className="px-3.5 py-2 font-semibold">{r.currency_code}</td>
                    <td className="px-3.5 py-2 text-right font-mono">{r.rate_to_azn}</td>
                    <td className="px-3.5 py-2 text-[11px]">{r.source} {r.notes ? `· ${r.notes}` : ""}</td>
                    <SchemaTdCells schema={fxSchema} rowId={r.id} className="px-3.5 py-2" />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
          {isOpsOnly && (
            <SplitTableRedirectCard
              title="Valyuta Məzənnələri & Mühasibat Jurnalı Cədvəlləri"
              count={(fxData.history || []).length}
              tableId="fin_fx_rates"
              description="Tarixi məzənnə cədvəli və 1C Mühasibat Jurnalı «Cədvəllər hissəsi»-ndə yerləşir."
            />
          )}
        </div>
      )}

      {subTab === "onec" && onecData && (
        <div className="space-y-4">
          <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-[14px] font-semibold text-[#1E1E1E] flex items-center gap-1.5">
                <Database className="w-4 h-4" /> 1C:Mühasibatlıq / 1C:ТЛЭ / 1C:УАТ İnteqrasiya Qatı
              </h4>
              <p className="text-[11.5px] text-[#3A3A3A]">{onecData.adapter}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => handle1cExport("odata_json")} className="uyol-btn-primary px-3.5 py-2 text-[12px] cursor-pointer">
                1C OData JSON Eksport
              </button>
              <button onClick={() => handle1cExport("enterprisedata_xml")} className="uyol-btn-dark px-3.5 py-2 text-[12px] cursor-pointer">
                1C EnterpriseData XML Eksport
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Object.entries(onecData.entities || {}).map(([k, v]: [string, any]) => (
              <div key={k} className="uyol-card p-3.5">
                <div className="text-[11px] uppercase font-semibold text-[#3A3A3A]">{k}</div>
                <div className="text-[20px] font-bold text-[#1E1E1E] mt-1">{v.total} qeyd</div>
                <div className="text-[11px] mt-1 flex gap-2">
                  <span className="text-emerald-700">Sinxron: <b>{v.synced}</b></span>
                  <span className="text-amber-700">Gözləyir: <b>{v.pending}</b></span>
                </div>
              </div>
            ))}
          </div>

          {exportPreview && (
            <div className="uyol-card p-4 space-y-2">
              <div className="text-[12px] font-semibold">Son 1C Eksport Paketi Önizləməsi:</div>
              <pre className="p-3 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] text-[11px] overflow-x-auto max-h-64">
                {exportPreview.slice(0, 3500)}
              </pre>
            </div>
          )}

          {!isOpsOnly && (
          <div className="uyol-card overflow-x-auto">
            <div className="px-4 py-2.5 border-b border-[#E6E6E6] flex items-center justify-between">
              <span className="font-semibold text-[13px]">1C Sinxronizasiya Logları</span>
              <SchemaManageButton schema={onecSchema} tableTitle="1C Sinxronizasiya Logları" />
            </div>
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#F2F2F7]">
                <tr>
                  <th className="px-3.5 py-2">Tarix</th>
                  <th className="px-3.5 py-2">İstiqamət</th>
                  <th className="px-3.5 py-2">Format</th>
                  <th className="px-3.5 py-2">Qeyd Sayı</th>
                  <th className="px-3.5 py-2">Mesaj</th>
                  <SchemaThCells schema={onecSchema} className="px-3.5 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6E6]">
                {(onecData.logs || []).map((l: any) => (
                  <tr key={l.id}>
                    <td className="px-3.5 py-2 text-[11px]">{l.synced_at?.slice(0, 19).replace("T", " ")}</td>
                    <td className="px-3.5 py-2 uppercase text-[11px] font-semibold">{l.direction}</td>
                    <td className="px-3.5 py-2 font-mono text-[11px]">{l.payload_format}</td>
                    <td className="px-3.5 py-2 font-bold">{l.entity_count}</td>
                    <td className="px-3.5 py-2">{l.message}</td>
                    <SchemaTdCells schema={onecSchema} rowId={l.id} className="px-3.5 py-2" />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </div>
      )}

      {subTab === "ledger" && ledgerData && (
        <div className="space-y-3">
          <div className="uyol-card p-4 flex items-center justify-between">
            <div className="text-[12.5px]">
              <b className="text-[#1E1E1E]">Dəyişməz İkitərəfli Mühasibat Jurnalı (Immutable Ledger)</b> — Silinmə qadağandır (`403`), bütün düzəlişlər yalnız Storno ilə aparılır.
            </div>
            <button onClick={() => downloadApiFile("/api/v1/finance/ledger/export")} className="uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1 cursor-pointer">
              <Download className="w-3.5 h-3.5" /> Excel İxrac
            </button>
          </div>
          {(ledgerData.entries || []).map((e: any) => (
            <div key={e.id} className="uyol-card p-3.5 space-y-2 text-[12px]">
              <div className="flex flex-wrap justify-between items-center">
                <div>
                  <span className="font-mono font-bold text-[#1E1E1E]">{e.entry_number}</span>{" "}
                  <span className="text-[#3A3A3A]">· {e.entry_date} · {e.description}</span>
                </div>
                <span className="text-[11px] font-semibold text-emerald-800">
                  Debet = Kredit = {fmtMoney(e.total_debit_azn)}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11.5px]">
                {(e.lines || []).map((l: any, idx: number) => (
                  <div key={idx} className="px-2.5 py-1.5 rounded bg-[#F2F2F7] flex justify-between">
                    <span><b>{l.account_code}</b> {l.account_name}</span>
                    <span className="font-mono">
                      {Number(l.debit_azn) > 0 ? `Dt ${fmtMoney(l.debit_azn)}` : `Kt ${fmtMoney(l.credit_azn)}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === "audit" && (
        <div className="uyol-card p-4 space-y-2.5">
          <div className="font-semibold text-[13px] text-[#1E1E1E]">
            Maliyyə Audit Logları (Dəyişməz · Silinmə qadağandır)
          </div>
          <div className="divide-y divide-[#ECECF2]">
            {auditLogs.map((l) => (
              <div key={l.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <div className="min-w-0">
                  <span className="px-2 py-0.5 rounded bg-[#F2F2F7] font-mono text-[10.5px] mr-2">{l.action}</span>
                  <span className="text-[#1E1E1E]">{l.summary}</span>
                </div>
                <div className="text-[11px] text-[#555555] font-mono shrink-0">
                  <b>{l.actor_name}</b> ({l.actor_role}) · {l.created_at?.slice(0, 19).replace("T", " ")}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "settings" && settings && (
        <form onSubmit={handleSaveSettings} className="uyol-card p-5 max-w-xl space-y-3.5 text-[12.5px]">
          <h4 className="text-[14px] font-semibold text-[#1E1E1E]">Maliyyə Nəzarəti və POD Siyasəti</h4>
          <div>
            <label className="block text-[11.5px] font-medium mb-1">Aşağı Marja Xəbərdarlıq Həddi (%)</label>
            <input
              type="number"
              step="0.5"
              value={settings.low_margin_threshold_pct}
              onChange={(e) => setSettings({ ...settings, low_margin_threshold_pct: e.target.value })}
              className="uyol-input w-full px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-medium mb-1">POD Yüklənməmiş Sifarişdə Faktura Siyasəti</label>
            <select
              value={settings.pod_invoice_policy}
              onChange={(e) => setSettings({ ...settings, pod_invoice_policy: e.target.value })}
              className="uyol-input w-full px-3 py-2"
            >
              <option value="warn">Xəbərdarlıq göstər (Warn)</option>
              <option value="block">Faktura kəsilməsini blokla (Block)</option>
              <option value="none">Yoxlama deaktiv</option>
            </select>
          </div>
          <div>
            <label className="block text-[11.5px] font-medium mb-1">Standart TIR Yanacaq Normativi (Litr / 100 km)</label>
            <input
              type="number"
              step="0.5"
              value={settings.default_fuel_norm_l_100km}
              onChange={(e) => setSettings({ ...settings, default_fuel_norm_l_100km: e.target.value })}
              className="uyol-input w-full px-3 py-2"
            />
          </div>
          <button type="submit" className="uyol-btn-primary px-5 py-2.5 cursor-pointer">
            Parametrləri Yadda Saxlayın
          </button>
        </form>
      )}
    </div>
  );
}
