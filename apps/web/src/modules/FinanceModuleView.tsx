"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Landmark, Plus, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { StatusBadge } from "@/design-system/StatusBadge";
import { DynamicDataTable } from "@/components/data-grid/DynamicDataTable";

export function FinanceModuleView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [tab, setTab] = useState<"invoices" | "jobs">("invoices");
  const [summary, setSummary] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [showCashModal, setShowCashModal] = useState(false);
  const [bankRef, setBankRef] = useState("AZ-BANK-2026-881");
  const [allocMap, setAllocMap] = useState<Record<string, number>>({});

  const load = async () => {
    const [s, inv, jb] = await Promise.all([
      apiFetch<any>("/api/v1/finance/summary"),
      apiFetch<any[]>("/api/v1/finance/invoices"),
      apiFetch<any[]>("/api/v1/finance/job-costings"),
    ]);
    setSummary(s);
    setInvoices(inv);
    setJobs(jb);
  };

  useEffect(() => {
    load();
  }, []);

  const openARInvoices = invoices.filter((i) => i.invoice_type === "AR" && i.balance_due > 0);

  const handleCashApply = async (e: React.FormEvent) => {
    e.preventDefault();
    const allocations = Object.entries(allocMap)
      .filter(([, amt]) => amt > 0)
      .map(([invoice_id, amount]) => ({ invoice_id, amount }));
    if (allocations.length === 0) return;
    await apiFetch("/api/v1/finance/cash-application", {
      method: "POST",
      body: JSON.stringify({
        bank_reference: bankRef,
        total_transfer_amount: allocations.reduce((s, a) => s + a.amount, 0),
        allocations,
      }),
    });
    setShowCashModal(false);
    setAllocMap({});
    onNotify("Konsolidə bank ödənişi seçilmiş fakturalara uğurla uzlaşdırıldı!");
    load();
  };

  return (
    <div className="space-y-4">
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="uyol-card p-4">
            <div className="text-[11px] text-[#3A3A3A]">Ümumi Debitor (AR)</div>
            <div className="text-[22px] font-semibold text-[#1E1E1E] mt-1">{summary.ar_total_azn.toLocaleString()} ₼</div>
            <div className="text-[11px] text-[#14532D] mt-0.5">Toplanıb: {summary.ar_collected_azn.toLocaleString()} ₼</div>
          </div>
          <div className="uyol-card p-4">
            <div className="text-[11px] text-[#3A3A3A]">Gözləyən Ödəniş (Cash Flow)</div>
            <div className="text-[22px] font-semibold text-[#1E1E1E] mt-1">{summary.ar_outstanding_azn.toLocaleString()} ₼</div>
            <div className="text-[11px] text-[#3A3A3A] mt-0.5">Kreditor (AP): {summary.ap_total_azn.toLocaleString()} ₼</div>
          </div>
          <div className="uyol-card p-4 border-l-4 border-l-red-600">
            <div className="text-[11px] text-[#3A3A3A]">Avto-Audit Xəbərdarlığı (AP)</div>
            <div className="text-[22px] font-semibold text-red-600 mt-1">{summary.audit_flagged_count}</div>
            <div className="text-[11px] text-[#3A3A3A] mt-0.5">Tarifdən artıq daşıyıcı fakturası</div>
          </div>
          <div className="uyol-card p-4 bg-[#1E1E1E] text-[#F2F2F2] flex flex-col justify-between">
            <div className="text-[11px] text-[#B8B8B8]">Aşağı Marja Riski (&lt;12%)</div>
            <div className="text-[22px] font-semibold text-[#DDF32C] mt-1">{summary.low_margin_jobs_count} daşıma</div>
            <div className="text-[10.5px] text-[#B8B8B8]">USD=1.70₼ · EUR=1.85₼</div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button onClick={() => setTab("invoices")} className={`px-4 py-2 text-[12.5px] cursor-pointer ${tab === "invoices" ? "uyol-chip-active" : "uyol-chip"}`}>
            AR / AP Fakturalar və Audit ({invoices.length})
          </button>
          <button onClick={() => setTab("jobs")} className={`px-4 py-2 text-[12.5px] cursor-pointer ${tab === "jobs" ? "uyol-chip-active" : "uyol-chip"}`}>
            Yük Əsaslı P&L / Job Costing ({jobs.length})
          </button>
        </div>

        <button
          onClick={() => setShowCashModal(true)}
          className="uyol-btn-dark px-4 py-2 text-[12px] inline-flex items-center gap-2 cursor-pointer"
        >
          <Landmark className="w-4 h-4 text-[#DDF32C]" />
          <span>Konsolidə Bank Uzlaşdırması (Cash App)</span>
        </button>
      </div>

      {tab === "invoices" && (
        <DynamicDataTable
          entityType="finance_invoices"
          title="Fakturalar (AR / AP) və Avtomatik Tarif Auditi"
          subtitle="Daşıyıcı fakturaları razılaşdırılmış tariflə avtomatik tutuşdurulur; multi-valyuta ₼ AZN konvertasiyası"
          data={invoices}
          exportPath="/api/v1/finance/invoices/export"
          templatePath="/api/v1/finance/invoices/template"
          importPath="/api/v1/finance/invoices/import"
          customFieldPatchPrefix="/api/v1/finance/invoices"
          onRefresh={load}
          builtinColumns={[
            { key: "invoice_number", label: "Faktura №", render: (r) => <span className="font-semibold">{r.invoice_number}</span> },
            {
              key: "invoice_type",
              label: "Tip",
              render: (r) => (
                <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${r.invoice_type === "AR" ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-[#1E1E1E] text-white"}`}>
                  {r.invoice_type}
                </span>
              ),
            },
            { key: "shipment_code", label: "Daşıma №" },
            { key: "counterparty_name", label: "Qarşı tərəf" },
            { key: "amount", label: "Məbləğ", render: (r) => <span className="font-semibold">{r.amount} {r.currency}</span> },
            { key: "amount_azn", label: "AZN (₼)", render: (r) => `${r.amount_azn.toLocaleString()} ₼` },
            { key: "balance_due", label: "Qalıq", render: (r) => `${r.balance_due} ${r.currency}` },
            { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
            { key: "audit_note", label: "Audit Qeydi" },
          ]}
        />
      )}

      {tab === "jobs" && (
        <DynamicDataTable
          entityType="finance_jobs"
          title="Yük Əsaslı Mənfəət / Zərər (Job Costing P&L)"
          subtitle="Hər daşımanın alış, satış, demurrage/detention və anbar xərcləri ilə real vaxt xalis marjası"
          data={jobs}
          exportPath="/api/v1/finance/job-costings/export"
          onRefresh={load}
          builtinColumns={[
            { key: "shipment_code", label: "Daşıma №", render: (r) => <span className="font-semibold">{r.shipment_code}</span> },
            { key: "customer_name", label: "Müştəri" },
            { key: "lane", label: "Marşrut" },
            { key: "revenue_sell", label: "Satış", render: (r) => `${r.revenue_sell} ${r.currency}` },
            { key: "cost_buy", label: "Alış", render: (r) => `${r.cost_buy} ${r.currency}` },
            { key: "extra_cost_demurrage", label: "Demurrage", render: (r) => `${r.extra_cost_demurrage} ${r.currency}` },
            { key: "storage_cost", label: "Anbar", render: (r) => `${r.storage_cost} ${r.currency}` },
            {
              key: "net_profit",
              label: "Xalis Mənfəət",
              render: (r) => (
                <span className={`font-semibold ${r.low_margin_alert ? "text-red-600" : "text-[#14532D]"}`}>
                  {r.net_profit} {r.currency} ({r.margin_percent}%)
                </span>
              ),
            },
            {
              key: "lfd_date",
              label: "LFD / Risk",
              render: (r) =>
                r.low_margin_alert ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-50 text-red-700 text-[11px] font-medium">
                    <AlertTriangle className="w-3 h-3" /> Aşağı marja
                  </span>
                ) : (
                  r.lfd_date || "Normal"
                ),
            },
          ]}
          renderRowActions={(r) => (
            <button
              onClick={async () => {
                await apiFetch(`/api/v1/finance/job-costings/${r.id}/demurrage`, {
                  method: "POST",
                  body: JSON.stringify({ amount: 160, reason: "1 günlük liman demurrage xərci" }),
                });
                onNotify(`${r.shipment_code} Job P&L-inə +160 ${r.currency} demurrage xərci əlavə edildi.`);
                load();
              }}
              className="uyol-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Demurrage
            </button>
          )}
        />
      )}

      {showCashModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form onSubmit={handleCashApply} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[15px] font-semibold">Konsolidə Bank Ödənişi Uzlaşdırması</h4>
              <button type="button" onClick={() => setShowCashModal(false)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-[12px] text-[#3A3A3A]">
                Bir bank köçürməsini bir neçə açıq müştəri fakturası arasında bölün (Cash Application).
              </p>
              <input value={bankRef} onChange={(e) => setBankRef(e.target.value)} placeholder="Bank ödəniş arayışı №" className="uyol-input w-full px-3 py-2 text-[12.5px]" required />
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {openARInvoices.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between gap-3 p-2.5 rounded-[10px] bg-[#F2F2F7] text-[12px]">
                    <div>
                      <div className="font-semibold">{inv.invoice_number} — {inv.counterparty_name}</div>
                      <div className="text-[11px] text-[#666666]">Qalıq: {inv.balance_due} {inv.currency}</div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={inv.balance_due}
                      value={allocMap[inv.id] ?? ""}
                      onChange={(e) => setAllocMap({ ...allocMap, [inv.id]: Number(e.target.value) })}
                      placeholder="Məbləğ"
                      className="w-28 px-2.5 py-1.5 rounded-[8px] bg-white border border-[#E6E6E6]"
                    />
                  </div>
                ))}
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Ödənişi tətbiq edin
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
