"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Layers, Plus, Receipt, RefreshCw, Warehouse } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { CurrencyMeta, CurrencySelect, currencySymbol } from "@/components/CurrencySelect";

/* ============================================================================
   7. UPDATE: YÜK BİRLƏŞDİRMƏ (LTL) & DİSPETÇER
   ============================================================================ */
export function UpdateConsolidationView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [consolidations, setConsolidations] = useState<any[]>([]);
  const [availableVehicles, setAvailableVehicles] = useState<any[]>([]);
  const [activeDispatches, setActiveDispatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [c, d] = await Promise.all([
        apiFetch<any>("/api/v1/update/logistics/consolidations").catch(() => ({ consolidations: [] })),
        apiFetch<any>("/api/v1/update/logistics/dispatch-board").catch(() => ({ available_vehicles: [], active_dispatches: [] })),
      ]);
      setConsolidations(Array.isArray(c) ? c : c?.consolidations || c?.groups || []);
      setAvailableVehicles(d?.available_vehicles || []);
      setActiveDispatches(d?.active_dispatches || []);
    } catch (e: any) {
      onNotify(e?.message || "Yük birləşdirmə yüklənmədi");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="uyol-card p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
            <Layers className="w-4.5 h-4.5" />
          </div>
          <div>
            <h3 className="text-[15px] font-bold text-[#1E1E1E]">Yük Birləşdirmə (LTL) &amp; Dispetçer Lövhəsi</h3>
            <p className="text-[11.5px] text-[#555555]">
              Eyni istiqamətli qrupaj yüklərin optimal birləşdirilməsi və dispetçer mərhələ axını
            </p>
          </div>
        </div>
        <button type="button" onClick={load} className="uyol-btn-secondary p-2 cursor-pointer">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {consolidations.length === 0 ? (
        <div className="uyol-card p-8 text-center text-[12.5px] text-[#666666]">
          Birləşdiriləcək qrupaj (LTL) yük qrupu hələ yoxdur. Reyslər əlavə olunduqca avtomatik burada qruplaşacaq.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {consolidations.map((g, idx) => (
            <div key={idx} className="uyol-card p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[13.5px] text-[#1E1E1E]">
                  {g.group_code || g.corridor || `Qrup #${idx + 1}`}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-bold">
                  {(g.shipments || []).length} yük · {g.occupancy_pct ?? 0}%
                </span>
              </div>
              <div className="text-[12px] text-[#555555]">
                Maşın: <b>{g.vehicle_plate || "—"}</b> · Həcm: <b>{g.used_cbm ?? 0}/{g.capacity_cbm ?? 90} m³</b> · Çəki: <b>{g.total_weight_kg ?? 0} kq</b>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[#ECECF2] overflow-hidden">
                <div
                  className="h-full bg-[#1E1E1E]"
                  style={{ width: `${Math.min(100, Number(g.occupancy_pct || 0))}%` }}
                />
              </div>
              {(g.shipments || []).length > 0 && (
                <div className="space-y-1 pt-1">
                  {g.shipments.slice(0, 4).map((sh: any, si: number) => (
                    <div key={si} className="text-[11px] px-2 py-1 rounded bg-[#F7F8FC] flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#1E1E1E] truncate">{sh.shipment_code} · {sh.customer_name}</span>
                      <span className="text-[#64748B] shrink-0">{sh.route}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 uyol-card p-4 space-y-2.5">
          <div className="flex items-center justify-between border-b border-[#ECECF2] pb-2">
            <span className="text-[13px] font-bold text-[#1E1E1E]">Sərbəst Avtopark ({availableVehicles.length})</span>
          </div>
          {availableVehicles.length === 0 ? (
            <div className="text-[12px] text-[#64748B] py-4 text-center">Sərbəst maşın qeydi yoxdur.</div>
          ) : (
            <div className="space-y-1.5 max-h-[260px] overflow-y-auto">
              {availableVehicles.map((v: any) => (
                <div key={v.id} className="p-2.5 rounded-[9px] bg-[#F7F8FC] border border-[#E6E8F0] text-[12px] flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-[#1E1E1E]">{v.plate_number} · {v.brand_model}</div>
                    <div className="text-[11px] text-[#64748B]">{v.driver || "Sürücüsüz"} · {v.location || "—"}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10.5px] font-bold">
                    {v.max_volume_cbm ?? 90} m³
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 uyol-card p-4 space-y-2.5">
          <div className="flex items-center justify-between border-b border-[#ECECF2] pb-2">
            <span className="text-[13px] font-bold text-[#1E1E1E]">Aktiv Dispetçer Axını ({activeDispatches.length})</span>
          </div>
          {activeDispatches.length === 0 ? (
            <div className="text-[12px] text-[#64748B] py-4 text-center">Aktiv dispetçer daşıması yoxdur.</div>
          ) : (
            <div className="space-y-1.5 max-h-[260px] overflow-y-auto">
              {activeDispatches.map((it: any) => (
                <div key={it.id} className="p-2.5 rounded-[9px] bg-[#F7F8FC] border border-[#E6E8F0] text-[12px] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-[#1E1E1E]">{it.shipment_code} · {it.customer_name}</div>
                    <div className="text-[11px] text-[#555555]">
                      {it.route} · Maşın: <b>{it.vehicle_plate || "—"}</b> · Sürücü: {it.driver_display || "—"}
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[10.5px] font-bold">
                    {it.dispatch_stage || it.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   8. UPDATE: ANBAR (WMS)
   ============================================================================ */
export function UpdateWmsView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [zones, setZones] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [customer, setCustomer] = useState("");
  const [cargo, setCargo] = useState("");
  const [zone, setZone] = useState("ZONA-A");
  const [weight, setWeight] = useState("500");
  const [cbm, setCbm] = useState("4");

  const loadZones = useCallback(async () => {
    try {
      const z = await apiFetch<any>("/api/v1/update/logistics/wms/zones");
      setZones(Array.isArray(z) ? z : z?.zones || []);
    } catch {
      setZones([]);
    }
  }, []);

  useEffect(() => {
    loadZones();
  }, [loadZones]);

  const receiveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer.trim() || !cargo.trim()) return;
    setSaving(true);
    try {
      await apiFetch("/api/v1/update/logistics/wms/items", {
        method: "POST",
        body: JSON.stringify({
          sku_code: `SKU-${String(Date.now()).slice(-5)}`,
          item_name: cargo.trim(),
          customer_name: customer.trim(),
          zone,
          weight_kg: Number(weight || 0),
          volume_cbm: Number(cbm || 0),
          quantity: 1,
        }),
      });
      setCustomer("");
      setCargo("");
      await loadZones();
      onNotify("Yük anbara (WMS) qəbul edildi ✓");
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message || ""}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {zones.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {zones.map((z: any, i: number) => (
            <div key={i} className="uyol-card p-3.5">
              <div className="text-[11px] font-bold text-[#64748B]">{z.zone || z.name}</div>
              <div className="text-[20px] font-extrabold text-[#1E1E1E] mt-0.5">
                {z.used_cbm ?? z.items_count ?? 0} m³
              </div>
              <div className="text-[11px] text-[#555555]">Tutum: {z.capacity_cbm ?? 200} m³</div>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={receiveItem} className="uyol-card p-5 space-y-3.5 text-[12.5px]">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
            <Warehouse className="w-4.5 h-4.5" />
          </div>
          <div>
            <h3 className="text-[15px] font-bold text-[#1E1E1E]">Anbara (WMS) Yeni Yük Qəbulu</h3>
            <p className="text-[11px] text-[#64748B]">Qəbul olunan yüklər avtomatik «Cədvəl hissəsi → Anbar (WMS)» cədvəlinə düşür</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Müştəri *" required className="uyol-input px-3 py-2" />
          <input value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Yükün adı *" required className="uyol-input px-3 py-2" />
          <input value={zone} onChange={(e) => setZone(e.target.value)} placeholder="Zona (ZONA-A)" className="uyol-input px-3 py-2" />
          <input type="number" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="Çəki (kq)" className="uyol-input px-3 py-2" />
          <input type="number" step="any" value={cbm} onChange={(e) => setCbm(e.target.value)} placeholder="Həcm (m³)" className="uyol-input px-3 py-2" />
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="uyol-btn-primary px-5 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            <Plus className="w-4 h-4" /> Anbara Qəbul Et
          </button>
        </div>
      </form>
    </div>
  );
}

/* ============================================================================
   9. UPDATE: TARİFLƏR & ƏLAVƏ XƏRCLƏR
   ============================================================================ */
export function UpdateExpensesRatesView({
  currencies,
  baseCurrency,
  onNotify,
}: {
  currencies: CurrencyMeta[];
  baseCurrency: string;
  onNotify: (msg: string) => void;
}) {
  const [shipments, setShipments] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);

  // Add Expense form
  const [shipId, setShipId] = useState("");
  const [cat, setCat] = useState("Yol rüsumu (Toll)");
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(baseCurrency || "AZN");
  const [billable, setBillable] = useState(false);

  // Add Carrier Rate form
  const [carrier, setCarrier] = useState("");
  const [origin, setOrigin] = useState("Bakı");
  const [dest, setDest] = useState("İstanbul");
  const [buyRate, setBuyRate] = useState("");
  const [rateCur, setRateCur] = useState("USD");

  useEffect(() => {
    apiFetch<any[]>("/api/v1/update/logistics/shipments")
      .then((list) => {
        setShipments(list || []);
        if (list?.[0]?.id) setShipId(list[0].id);
      })
      .catch(() => setShipments([]));
  }, []);

  const addExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shipId || !amount) {
      onNotify("Daşıma seçin və məbləği yazın.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/api/v1/update/logistics/shipments/${shipId}/expenses`, {
        method: "POST",
        body: JSON.stringify({
          category: cat,
          reason: reason.trim() || cat,
          amount: Number(amount),
          currency,
          billable_to_customer: billable,
          expense_date: new Date().toISOString().slice(0, 10),
        }),
      });
      setAmount("");
      setReason("");
      onNotify(`Əlavə xərc qeydə alındı (${amount} ${currencySymbol(currency)}) ✓`);
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message || ""}`);
    } finally {
      setSaving(false);
    }
  };

  const addRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!carrier.trim() || !buyRate) return;
    setSaving(true);
    try {
      await apiFetch("/api/v1/update/logistics/rates", {
        method: "POST",
        body: JSON.stringify({
          carrier_name: carrier.trim(),
          origin: origin.trim(),
          destination: dest.trim(),
          mode: "road",
          buy_rate: Number(buyRate),
          currency: rateCur,
          transit_days: 4,
        }),
      });
      setCarrier("");
      setBuyRate("");
      onNotify("Yeni daşıyıcı tarifi əlavə edildi ✓");
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message || ""}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-[12.5px]">
      <form onSubmit={addExpense} className="uyol-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
            <Receipt className="w-4.5 h-4.5" />
          </div>
          <div>
            <h3 className="text-[15px] font-bold text-[#1E1E1E]">Yeni Əlavə Daşıma Xərci</h3>
            <p className="text-[11px] text-[#64748B]">Boşdayanma, gömrük, sərhəd, yol təmiri və s.</p>
          </div>
        </div>
        <select value={shipId} onChange={(e) => setShipId(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
          <option value="">Daşıma / Reys seçin...</option>
          {shipments.map((s) => (
            <option key={s.id} value={s.id}>
              {s.shipment_code} · {s.origin} → {s.destination}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-2.5">
          <select value={cat} onChange={(e) => setCat(e.target.value)} className="uyol-input px-3 py-2 bg-white">
            <option value="Yol rüsumu (Toll)">Yol rüsumu (Toll)</option>
            <option value="Sərhəd / DOZVOL">Sərhəd / DOZVOL</option>
            <option value="Əlavə yanacaq">Əlavə yanacaq</option>
            <option value="Boşdayanma / Deadline">Boşdayanma / Deadline</option>
            <option value="Yol təmiri">Yol təmiri</option>
            <option value="Digər">Digər</option>
          </select>
          <div className="flex gap-1.5">
            <input type="number" step="any" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Məbləğ" className="uyol-input flex-1 px-2.5 py-2" />
            <CurrencySelect value={currency} onChange={setCurrency} currencies={currencies} className="w-24" />
          </div>
        </div>
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Nə üçün ödənilib?" className="uyol-input w-full px-3 py-2" />
        <div className="flex items-center justify-between pt-1">
          <label className="inline-flex items-center gap-2 text-[12px] cursor-pointer">
            <input type="checkbox" checked={billable} onChange={(e) => setBillable(e.target.checked)} />
            <span>Müştəriyə əks olunsun (Billable)</span>
          </label>
          <button type="submit" disabled={saving} className="uyol-btn-primary px-4 py-2 font-bold cursor-pointer">
            + Xərc Əlavə Et
          </button>
        </div>
      </form>

      <form onSubmit={addRate} className="uyol-card p-5 space-y-3">
        <h3 className="text-[15px] font-bold text-[#1E1E1E]">Yeni Daşıyıcı Alış Tarifi</h3>
        <input value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="Daşıyıcı şirkət adı *" required className="uyol-input w-full px-3 py-2" />
        <div className="grid grid-cols-2 gap-2.5">
          <input value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="Çıxış" className="uyol-input px-3 py-2" />
          <input value={dest} onChange={(e) => setDest(e.target.value)} placeholder="Təyinat" className="uyol-input px-3 py-2" />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <input type="number" step="any" required value={buyRate} onChange={(e) => setBuyRate(e.target.value)} placeholder="Alış qiyməti" className="uyol-input px-3 py-2" />
          <CurrencySelect value={rateCur} onChange={setRateCur} currencies={currencies} className="w-full" />
        </div>
        <div className="flex justify-end pt-1">
          <button type="submit" disabled={saving} className="uyol-btn-primary px-4 py-2 font-bold cursor-pointer">
            + Tarif Əlavə Et
          </button>
        </div>
      </form>
    </div>
  );
}
