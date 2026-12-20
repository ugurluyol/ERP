"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CreditCard, Percent, Truck, Wallet } from "lucide-react";
import { apiFetch } from "@/lib/api";

interface Props {
  onNotify: (msg: string) => void;
}

export function HrPayrollExtendedPanel({ onNotify }: Props) {
  const [records, setRecords] = useState<any[]>([]);
  const [payTargetId, setPayTargetId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("Köçürmə");
  const [payNote, setPayNote] = useState("");

  const [adjTarget, setAdjTarget] = useState<any | null>(null);
  const [adjModel, setAdjModel] = useState("monthly_salary");
  const [adjMgrShare, setAdjMgrShare] = useState("0");
  const [adjTripFees, setAdjTripFees] = useState("0");
  const [adjTripAdv, setAdjTripAdv] = useState("0");

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<any>("/api/v1/hr/payroll-settlements");
      setRecords(res.records || []);
    } catch (e: any) {
      onNotify(e.message || "Hesablaşma cədvəli yüklənmədi");
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const submitPartialPay = async (id: string) => {
    if (!(Number(payAmount) > 0)) {
      onNotify("Ödəniş məbləğini yazın.");
      return;
    }
    try {
      await apiFetch(`/api/v1/hr/payroll-settlements/${id}/partial-pay`, {
        method: "POST",
        body: JSON.stringify({ amount_azn: Number(payAmount), method: payMethod, note: payNote }),
      });
      setPayTargetId(null);
      setPayAmount("");
      setPayNote("");
      onNotify("Hissə-hissə ödəniş qeydə alındı.");
      load();
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const submitAdjustment = async () => {
    if (!adjTarget) return;
    try {
      await apiFetch(`/api/v1/hr/payroll-settlements/${adjTarget.id}/adjustments`, {
        method: "PATCH",
        body: JSON.stringify({
          pay_model: adjModel,
          manager_profit_share_azn: Number(adjMgrShare) || 0,
          trip_fees_total_azn: Number(adjTripFees) || 0,
          trip_advances_paid_azn: Number(adjTripAdv) || 0,
        }),
      });
      setAdjTarget(null);
      onNotify("Menecer payı / sürücü reys haqqı yeniləndi.");
      load();
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  return (
    <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
      <div>
        <h3 className="text-base font-extrabold text-[#1E1E1E] flex items-center gap-2">
          <Wallet className="w-4 h-4" /> Menecer Mənfəət Payı, Sürücü Reys Haqqı (−Avans) &amp; Hissə-Hissə Ödənişlər
        </h3>
        <p className="text-xs text-[#6B7280] mt-0.5">
          Sürücülər üçün «Reys haqqı cəmi − Reysdə verilmiş avanslar = Qalıq», menecerlər üçün isə aylıq maaşa əlavə olunan bağlanmış reys mənfəət payı və hissə-hissə ödəniş tarixçəsi.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[#E5E7EB] text-[#6B7280]">
              <th className="text-left p-2">Əməkdaş / Model</th>
              <th className="text-left p-2">Ay</th>
              <th className="text-right p-2">Maaş / Reys Haqqı</th>
              <th className="text-right p-2">Menecer Payı</th>
              <th className="text-right p-2">Reysdə Avans</th>
              <th className="text-right p-2">Ödənilib</th>
              <th className="text-right p-2">Qalıq Ödəniş</th>
              <th className="text-right p-2">Əməliyyat</th>
            </tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.id} className="border-b border-[#E5E7EB] last:border-0">
                <td className="p-2">
                  <b className="text-[#1E1E1E]">{r.employee_name}</b>
                  <div className="text-[11px] text-[#6B7280] flex items-center gap-1">
                    {r.pay_model === "trip_based" ? (
                      <><Truck className="w-3 h-3" /> Sürücü (Reys haqqı)</>
                    ) : (
                      <><Percent className="w-3 h-3" /> Aylıq maaş + Pay</>
                    )}
                  </div>
                </td>
                <td className="p-2 font-semibold">{r.period_month}</td>
                <td className="p-2 text-right font-bold">
                  {r.pay_model === "trip_based" ? `${r.trip_fees_total_azn} AZN` : `${r.base_net_azn} AZN`}
                </td>
                <td className="p-2 text-right text-emerald-700 font-bold">+{r.manager_profit_share_azn} AZN</td>
                <td className="p-2 text-right text-amber-700 font-bold">−{r.trip_advances_paid_azn} AZN</td>
                <td className="p-2 text-right font-semibold">{r.paid_total_azn} AZN ({(r.partial_payments || []).length} dəfə)</td>
                <td className={`p-2 text-right font-extrabold ${r.remaining_payable_azn > 0 ? "text-[#1E1E1E]" : "text-emerald-700"}`}>
                  {r.remaining_payable_azn} AZN
                </td>
                <td className="p-2 text-right">
                  <div className="flex justify-end gap-1.5">
                    <button
                      onClick={() => {
                        setAdjTarget(r);
                        setAdjModel(r.pay_model || "monthly_salary");
                        setAdjMgrShare(String(r.manager_profit_share_azn || 0));
                        setAdjTripFees(String(r.trip_fees_total_azn || 0));
                        setAdjTripAdv(String(r.trip_advances_paid_azn || 0));
                      }}
                      className="px-2.5 py-1 rounded-lg border border-[#D1D5DB] bg-white font-bold"
                    >
                      Pay / Avans
                    </button>
                    <button
                      onClick={() => {
                        setPayTargetId(r.id);
                        setPayAmount(String(Math.max(0, r.remaining_payable_azn)));
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#DDF32C] text-[#1E1E1E] font-extrabold inline-flex items-center gap-1"
                    >
                      <CreditCard className="w-3 h-3" /> Ödə
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {adjTarget && (
        <div className="p-4 rounded-xl bg-[#F2F2F7] grid grid-cols-2 md:grid-cols-5 gap-2.5 items-end">
          <div>
            <label className="block text-[11px] font-bold text-[#6B7280]">Ödəniş modeli</label>
            <select value={adjModel} onChange={(e) => setAdjModel(e.target.value)} className="w-full h-9 px-2 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold">
              <option value="monthly_salary">Aylıq maaş + Menecer payı</option>
              <option value="trip_based">Sürücü (Reys haqqı − Avans)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#6B7280]">Menecer mənfəət payı (AZN)</label>
            <input type="number" value={adjMgrShare} onChange={(e) => setAdjMgrShare(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#6B7280]">Sürücü reys haqqı cəmi (AZN)</label>
            <input type="number" value={adjTripFees} onChange={(e) => setAdjTripFees(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#6B7280]">Reysdə verilən avans (AZN)</label>
            <input type="number" value={adjTripAdv} onChange={(e) => setAdjTripAdv(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold" />
          </div>
          <div className="flex gap-1.5">
            <button onClick={submitAdjustment} className="flex-1 h-9 rounded-lg bg-[#DDF32C] text-[#1E1E1E] font-extrabold text-xs">Saxla</button>
            <button onClick={() => setAdjTarget(null)} className="h-9 px-2.5 rounded-lg bg-white border border-[#D1D5DB] text-xs font-bold">Ləğv</button>
          </div>
        </div>
      )}

      {payTargetId && (
        <div className="p-4 rounded-xl bg-[#F2F2F7] grid grid-cols-2 md:grid-cols-4 gap-2.5 items-end">
          <div>
            <label className="block text-[11px] font-bold text-[#6B7280]">Ödənilən məbləğ (AZN)</label>
            <input type="number" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold" />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#6B7280]">Üsul</label>
            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full h-9 px-2 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold">
              <option value="Köçürmə">Köçürmə</option>
              <option value="Nağd">Nağd</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#6B7280]">Qeyd</label>
            <input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="1-ci hissə / avans qalığı" className="w-full h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs" />
          </div>
          <div className="flex gap-1.5">
            <button onClick={() => submitPartialPay(payTargetId)} className="flex-1 h-9 rounded-lg bg-[#1E1E1E] text-[#DDF32C] font-extrabold text-xs">Ödənişi yaz</button>
            <button onClick={() => setPayTargetId(null)} className="h-9 px-2.5 rounded-lg bg-white border border-[#D1D5DB] text-xs font-bold">Ləğv</button>
          </div>
        </div>
      )}
    </div>
  );
}
