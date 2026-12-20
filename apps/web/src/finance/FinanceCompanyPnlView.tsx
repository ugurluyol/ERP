"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Building2, Calculator, Layers, Percent, Plus, Save, Trash2, Users } from "lucide-react";
import { financeFetch } from "@/lib/api";

interface Props {
  role: string;
  onNotify: (msg: string) => void;
}

export function FinanceCompanyPnlView({ role, onNotify }: Props) {
  const [period, setPeriod] = useState<"month" | "3m" | "all">("all");
  const [data, setData] = useState<any>(null);
  const [counterparties, setCounterparties] = useState<any[]>([]);
  const [overheadDraft, setOverheadDraft] = useState("8500");
  const [customsRevDraft, setCustomsRevDraft] = useState("0");

  // Trip Rule inline edit
  const [editTripId, setEditTripId] = useState<string | null>(null);
  const [trEntity, setTrEntity] = useState("U YOL Logistics MMC");
  const [trOwn, setTrOwn] = useState("oz");
  const [trPartnerPct, setTrPartnerPct] = useState("0");
  const [trMgrName, setTrMgrName] = useState("");
  const [trMgrPct, setTrMgrPct] = useState("0");

  // Groupage Multi-Customer Invoice Generator
  const [grpTripId, setGrpTripId] = useState("");
  const [splits, setSplits] = useState<
    Array<{ counterparty_id: string; amount_orig: string; currency: string; cmr_submitted_date: string; payment_term_days_after_cmr: string; split_label: string }>
  >([{ counterparty_id: "", amount_orig: "", currency: "USD", cmr_submitted_date: "", payment_term_days_after_cmr: "15", split_label: "Müştəri #1" }]);

  const load = useCallback(async () => {
    try {
      const [pnl, cps] = await Promise.all([
        financeFetch<any>(`/api/v1/finance/company-pnl?period=${period}`, role),
        financeFetch<any>("/api/v1/finance/counterparties", role),
      ]);
      setData(pnl);
      setOverheadDraft(String(pnl.summary?.monthly_fixed_overhead_azn ?? 8500));
      setCustomsRevDraft(String(pnl.summary?.customs_brokerage_revenue_azn ?? 0));
      setCounterparties(cps.counterparties || cps || []);
      if (!grpTripId && pnl.trips?.length) {
        setGrpTripId(pnl.trips[0].id);
      }
    } catch (e: any) {
      onNotify(e.message || "Şirkət P&L yüklənmədi");
    }
  }, [period, role, onNotify, grpTripId]);

  useEffect(() => {
    load();
  }, [load]);

  const saveSettings = async () => {
    try {
      await financeFetch("/api/v1/finance/company-pnl/settings", role, {
        method: "PATCH",
        body: JSON.stringify({
          monthly_fixed_overhead_azn: Number(overheadDraft) || 0,
          customs_brokerage_revenue_azn: Number(customsRevDraft) || 0,
        }),
      });
      onNotify("Sabit xərc və bəyannamə gəliri yeniləndi.");
      load();
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const openTripRule = (t: any) => {
    setEditTripId(t.id);
    setTrEntity(t.company_entity || "U YOL Logistics MMC");
    setTrOwn(t.ownership_kind || "oz");
    setTrPartnerPct(String(t.partner_share_pct ?? 0));
    setTrMgrName(t.manager_name || "");
    setTrMgrPct(String(t.manager_commission_pct ?? 0));
  };

  const saveTripRule = async () => {
    if (!editTripId) return;
    try {
      await financeFetch(`/api/v1/finance/company-pnl/trip-rules/${editTripId}`, role, {
        method: "PATCH",
        body: JSON.stringify({
          company_entity: trEntity,
          ownership_kind: trOwn,
          partner_share_pct: Number(trPartnerPct) || 0,
          manager_name: trMgrName,
          manager_commission_pct: Number(trMgrPct) || 0,
        }),
      });
      setEditTripId(null);
      onNotify("Reys pay/menecer qaydası yadda saxlanıldı.");
      load();
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const createGroupageInvoices = async (e: React.FormEvent) => {
    e.preventDefault();
    const valid = splits.filter((s) => s.counterparty_id && Number(s.amount_orig) > 0);
    if (!grpTripId || valid.length === 0) {
      onNotify("Reys və ən azı 1 müştəri məbləği seçin.");
      return;
    }
    try {
      const res = await financeFetch<any>("/api/v1/finance/company-pnl/groupage-invoices", role, {
        method: "POST",
        body: JSON.stringify({
          trip_card_id: grpTripId,
          splits: valid.map((s) => ({
            counterparty_id: s.counterparty_id,
            amount_orig: Number(s.amount_orig),
            currency: s.currency,
            vat_mode: "vat_0",
            cmr_submitted_date: s.cmr_submitted_date,
            payment_term_days_after_cmr: Number(s.payment_term_days_after_cmr) || 15,
            split_label: s.split_label,
          })),
        }),
      });
      onNotify(`${res.created_count} müştəri fakturası (CMR ödəmə müddəti ilə) yaradıldı!`);
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const s = data?.summary || {};
  const fmt = (n: number) => `${(Number(n) || 0).toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} AZN`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#1E1E1E] flex items-center gap-2">
            <Calculator className="w-5 h-5" /> Şirkət Səviyyəli P&amp;L, Menecer &amp; Partnyor Payları
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Multi-şirkət (Holding / Nağd Kassa), menecer mənfəət faizi, partnyor maşın payı, sabit xərclər və qruppaj çox-müştərili fakturalama.
          </p>
        </div>
        <div className="flex gap-1.5">
          {[
            { id: "month", label: "Bu ay" },
            { id: "3m", label: "Son 3 ay" },
            { id: "all", label: "Hamısı" },
          ].map((p) => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id as any)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold ${
                period === p.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#FCFCFC] border border-[#E5E7EB]"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Company P&L KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4">
          <div className="text-xs text-[#6B7280] font-semibold">Ümumi Gəlir</div>
          <div className="text-lg font-extrabold text-[#1E1E1E] mt-1">{fmt(s.total_revenue_azn)}</div>
        </div>
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4">
          <div className="text-xs text-[#6B7280] font-semibold">Menecer &amp; Partnyor Payları</div>
          <div className="text-lg font-extrabold text-amber-700 mt-1">
            − {fmt((s.manager_commissions_azn || 0) + (s.partner_vehicle_shares_azn || 0))}
          </div>
          <div className="text-[11px] text-[#6B7280]">
            Menecer: {fmt(s.manager_commissions_azn)} · Partnyor: {fmt(s.partner_vehicle_shares_azn)}
          </div>
        </div>
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4">
          <div className="text-xs text-[#6B7280] font-semibold">Sabit Xərclər ({data?.months_count || 1} ay)</div>
          <div className="text-lg font-extrabold text-red-700 mt-1">− {fmt(s.fixed_overhead_total_azn)}</div>
          <div className="text-[11px] text-emerald-700">+ Bəyannamə gəliri: {fmt(s.customs_brokerage_revenue_azn)}</div>
        </div>
        <div className="bg-[#1E1E1E] text-white rounded-2xl p-4">
          <div className="text-xs text-white/70 font-semibold">Şirkətin Xalis Nəticəsi</div>
          <div className={`text-xl font-extrabold mt-1 ${(s.company_net_result_azn || 0) >= 0 ? "text-[#DDF32C]" : "text-red-400"}`}>
            {fmt(s.company_net_result_azn)}
          </div>
        </div>
      </div>

      {/* Overhead & Brokerage Revenue Settings */}
      <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-bold text-[#6B7280] mb-1">Aylıq sabit şirkət xərci (Overhead / AZN)</label>
          <input type="number" value={overheadDraft} onChange={(e) => setOverheadDraft(e.target.value)} className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm font-bold w-48" />
        </div>
        <div>
          <label className="block text-xs font-bold text-[#6B7280] mb-1">Kommersiya Bəyannamə Xidməti Gəliri (AZN)</label>
          <input type="number" value={customsRevDraft} onChange={(e) => setCustomsRevDraft(e.target.value)} className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm font-bold w-56" />
        </div>
        <button onClick={saveSettings} className="h-10 px-4 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold flex items-center gap-1.5">
          <Save className="w-4 h-4" /> Hesabla &amp; Saxla
        </button>
      </div>

      {/* Breakdown Tables: By Manager, By Company Entity (Holding/Cash), By Ownership Kind */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {[
          { title: "Menecerlər üzrə (Pay %)", icon: Users, rows: data?.by_manager || [], extraLabel: "Menecer payı" },
          { title: "Şirkət / Kassa (Holding)", icon: Building2, rows: data?.by_company_entity || [], extraLabel: null },
          { title: "Maşın növü (Öz / Partnyor)", icon: Percent, rows: data?.by_ownership_kind || [], extraLabel: "Partnyor payı" },
        ].map((grp) => {
          const Icon = grp.icon;
          return (
            <div key={grp.title} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 space-y-2.5">
              <h3 className="font-extrabold text-sm text-[#1E1E1E] flex items-center gap-1.5">
                <Icon className="w-4 h-4" /> {grp.title}
              </h3>
              <div className="space-y-1.5">
                {grp.rows.length === 0 ? (
                  <div className="text-xs text-[#6B7280]">Məlumat yoxdur.</div>
                ) : (
                  grp.rows.map((r: any) => (
                    <div key={r.key} className="p-2.5 rounded-xl bg-[#F2F2F7] text-xs flex justify-between items-center gap-2">
                      <div>
                        <b className="text-[#1E1E1E]">{r.key}</b>
                        <div className="text-[#6B7280]">{r.trips} reys · Gəlir: {fmt(r.revenue_azn)}</div>
                      </div>
                      <div className="text-right">
                        <div className={`font-extrabold ${r.net_azn >= 0 ? "text-emerald-700" : "text-red-700"}`}>{fmt(r.net_azn)}</div>
                        {grp.extraLabel && r.commission_azn > 0 && (
                          <div className="text-amber-700 font-semibold">{grp.extraLabel}: {fmt(r.commission_azn)}</div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Per-Trip Commission / Partner Share / Multi-Entity Rules */}
      <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 space-y-3">
        <h3 className="font-extrabold text-sm text-[#1E1E1E]">Reyslər üzrə Şirkət / Menecer Payı / Partnyor Maşın Qaydaları</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E7EB] text-[#6B7280]">
                <th className="text-left p-2">Reys</th>
                <th className="text-left p-2">Şirkət / Kassa</th>
                <th className="text-left p-2">Maşın növü</th>
                <th className="text-left p-2">Menecer (%)</th>
                <th className="text-right p-2">Xalis Nəticə</th>
                <th className="text-right p-2">Əməliyyat</th>
              </tr>
            </thead>
            <tbody>
              {(data?.trips || []).slice(0, 12).map((t: any) => (
                <tr key={t.id} className="border-b border-[#E5E7EB] last:border-0">
                  <td className="p-2 font-bold text-[#1E1E1E]">{t.shipment_code} · {t.route_label}</td>
                  <td className="p-2">{t.company_entity}</td>
                  <td className="p-2">{t.ownership_kind} {t.partner_share_pct > 0 ? `(${t.partner_share_pct}%)` : ""}</td>
                  <td className="p-2">{t.manager_name || "—"} {t.manager_commission_pct > 0 ? `(${t.manager_commission_pct}%)` : ""}</td>
                  <td className="p-2 text-right font-extrabold text-emerald-700">{fmt(t.net_profit_azn)}</td>
                  <td className="p-2 text-right">
                    <button onClick={() => openTripRule(t)} className="px-2.5 py-1 rounded-lg bg-[#1E1E1E] text-[#DDF32C] font-bold">
                      Tənzimlə
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {editTripId && (
          <div className="p-4 rounded-xl bg-[#F2F2F7] grid grid-cols-2 md:grid-cols-6 gap-2.5 items-end">
            <div>
              <label className="block text-[11px] font-bold text-[#6B7280]">Şirkət / Kassa</label>
              <input value={trEntity} onChange={(e) => setTrEntity(e.target.value)} placeholder="U YOL MMC / Nağd Kassa" className="w-full h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B7280]">Maşın növü</label>
              <select value={trOwn} onChange={(e) => setTrOwn(e.target.value)} className="w-full h-9 px-2 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold">
                <option value="oz">Öz maşın</option>
                <option value="ortaq">Partnyor (şərikli)</option>
                <option value="kenar">Kənar</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B7280]">Partnyor payı (%)</label>
              <input type="number" step="0.5" value={trPartnerPct} onChange={(e) => setTrPartnerPct(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B7280]">Menecer adı</label>
              <input value={trMgrName} onChange={(e) => setTrMgrName(e.target.value)} placeholder="Ad Soyad" className="w-full h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#6B7280]">Menecer payı (%)</label>
              <input type="number" step="0.5" value={trMgrPct} onChange={(e) => setTrMgrPct(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs" />
            </div>
            <div className="flex gap-1.5">
              <button onClick={saveTripRule} className="flex-1 h-9 rounded-lg bg-[#DDF32C] text-[#1E1E1E] font-extrabold text-xs">Saxla</button>
              <button onClick={() => setEditTripId(null)} className="h-9 px-2.5 rounded-lg bg-white border border-[#D1D5DB] text-xs font-bold">Ləğv</button>
            </div>
          </div>
        )}
      </div>

      {/* Groupage Multi-Customer Invoicing + CMR-based Due Date */}
      <form onSubmit={createGroupageInvoices} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-extrabold text-sm text-[#1E1E1E] flex items-center gap-1.5">
            <Layers className="w-4 h-4" /> Qruppaj: 1 Reysdən Çox-Müştərili Fakturalama &amp; CMR-dən Sonra Ödəmə Müddəti
          </h3>
          <select value={grpTripId} onChange={(e) => setGrpTripId(e.target.value)} className="h-9 px-3 rounded-xl border border-[#D1D5DB] bg-white text-xs font-bold">
            {(data?.trips || []).map((t: any) => (
              <option key={t.id} value={t.id}>{t.shipment_code} · {t.route_label}</option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          {splits.map((sp, idx) => (
            <div key={idx} className="grid grid-cols-2 md:grid-cols-12 gap-2 items-center bg-[#F2F2F7] p-2.5 rounded-xl">
              <select
                value={sp.counterparty_id}
                onChange={(e) => setSplits((p) => p.map((x, i) => (i === idx ? { ...x, counterparty_id: e.target.value } : x)))}
                className="md:col-span-3 h-9 px-2 rounded-lg border border-[#D1D5DB] bg-white text-xs font-semibold"
              >
                <option value="">— Müştəri seçin —</option>
                {counterparties.map((c: any) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <input
                type="number"
                value={sp.amount_orig}
                onChange={(e) => setSplits((p) => p.map((x, i) => (i === idx ? { ...x, amount_orig: e.target.value } : x)))}
                placeholder="Məbləğ"
                className="md:col-span-2 h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold"
              />
              <select
                value={sp.currency}
                onChange={(e) => setSplits((p) => p.map((x, i) => (i === idx ? { ...x, currency: e.target.value } : x)))}
                className="md:col-span-1 h-9 px-1.5 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold"
              >
                {["USD", "EUR", "AZN", "RUB"].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input
                type="date"
                title="CMR təqdim tarixi"
                value={sp.cmr_submitted_date}
                onChange={(e) => setSplits((p) => p.map((x, i) => (i === idx ? { ...x, cmr_submitted_date: e.target.value } : x)))}
                className="md:col-span-2 h-9 px-2 rounded-lg border border-[#D1D5DB] bg-white text-xs"
              />
              <input
                type="number"
                value={sp.payment_term_days_after_cmr}
                onChange={(e) => setSplits((p) => p.map((x, i) => (i === idx ? { ...x, payment_term_days_after_cmr: e.target.value } : x)))}
                placeholder="CMR + gün"
                className="md:col-span-2 h-9 px-2 rounded-lg border border-[#D1D5DB] bg-white text-xs"
              />
              <input
                value={sp.split_label}
                onChange={(e) => setSplits((p) => p.map((x, i) => (i === idx ? { ...x, split_label: e.target.value } : x)))}
                placeholder="Pay qeydi"
                className="md:col-span-1 h-9 px-2 rounded-lg border border-[#D1D5DB] bg-white text-xs"
              />
              <button type="button" onClick={() => setSplits((p) => p.filter((_, i) => i !== idx))} className="md:col-span-1 h-9 grid place-items-center text-red-600">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSplits((p) => [...p, { counterparty_id: "", amount_orig: "", currency: "USD", cmr_submitted_date: "", payment_term_days_after_cmr: "15", split_label: `Müştəri #${p.length + 1}` }])}
            className="px-3.5 py-2 rounded-xl border border-[#D1D5DB] bg-white text-xs font-bold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Müştəri payı əlavə et
          </button>
          <button type="submit" className="px-4 py-2 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold">
            Ayrı Fakturaları Yarat (CMR Müddəti ilə)
          </button>
        </div>
      </form>
    </div>
  );
}
