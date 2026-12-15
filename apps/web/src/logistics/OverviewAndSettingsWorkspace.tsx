"use client";

import React, { useEffect, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coins,
  RefreshCw,
  Settings2,
  Truck,
  Users,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { StatusBadge } from "@/design-system/StatusBadge";
import { CurrencyMeta, CurrencySelect, currencySymbol } from "@/components/CurrencySelect";

export function LogisticsOverviewWorkspace({
  fx,
  onRefreshFx,
  onNavigate,
  onNotify,
}: {
  fx: any;
  onRefreshFx: () => Promise<void>;
  onNavigate: (tab: string) => void;
  onNotify: (msg: string) => void;
}) {
  const [shipments, setShipments] = useState<any[]>([]);
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [exceptions, setExceptions] = useState<any[]>([]);
  const [refreshingFx, setRefreshingFx] = useState(false);

  const load = async () => {
    const [sh, vh, ex] = await Promise.all([
      apiFetch<any[]>("/api/v1/logistics/shipments"),
      apiFetch<any[]>("/api/v1/logistics/vehicles"),
      apiFetch<any[]>("/api/v1/logistics/exceptions"),
    ]);
    setShipments(sh);
    setVehicles(vh);
    setExceptions(ex);
  };

  useEffect(() => {
    load();
  }, [fx?.base_currency]);

  const baseCurr = fx?.base_currency || "AZN";
  const overdueShipments = shipments.filter((s) => s.total_delay_days > 0);
  const totalDelayPenaltyBase = overdueShipments.reduce((acc, s) => acc + Number(s.total_delay_fee_base || 0), 0);
  const totalExtraExpensesBase = shipments.reduce((acc, s) => acc + Number(s.total_expenses_base || 0), 0);
  const availableVehicles = vehicles.filter((v) => v.status === "available").length;

  return (
    <div className="space-y-5">
      {/* Dark Brand Book Hero Header */}
      <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-medium text-[#DDF32C] tracking-wide">
            SERVİS 1: LOJİSTİKA (01-LOGISTICS · PORT 8001)
          </div>
          <h2 className="text-[24px] font-semibold text-white mt-1">
            Xoş gəldiniz! Bütün daşımalar, deadline-lar və xərclər nəzarətinizdədir.
          </h2>
          <p className="text-[12.5px] text-[#B8B8B8] mt-1">
            7 müstəqil mikroservisdən 1-cisi tam aktivdir — canlı valyuta məzənnələri, çoxsaylı əlavə xərclər, yükləmə/boşaltma deadline cərimələri və HR-sız işləyən TIR parkı.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => onNavigate("shipments")} className="uyol-btn-primary px-4 py-2.5 text-[12.5px] cursor-pointer">
            Daşımalara Baxın
          </button>
          <button onClick={() => onNavigate("vehicles")} className="px-4 py-2.5 rounded-[10px] border border-white/20 text-white text-[12.5px] hover:bg-white/10 cursor-pointer">
            TIR Parkı ({vehicles.length})
          </button>
        </div>
      </div>

      {/* Live FX Currency Bar */}
      {fx && (
        <div className="uyol-card p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-semibold">
              <Coins className="w-3.5 h-3.5" /> Canlı Valyuta ({fx.is_live ? "API AKTİV" : "Keş"})
            </span>
            {["USD", "EUR", "TRY", "GEL", "RUB"].map((code) => (
              <span key={code} className="px-2.5 py-1 rounded-[8px] bg-[#F2F2F7] text-[#1E1E1E] font-medium">
                1 {code} = <b>{fx.rates_to_base?.[code]} {currencySymbol(baseCurr)}</b>
              </span>
            ))}
          </div>
          <button
            onClick={async () => {
              setRefreshingFx(true);
              await onRefreshFx();
              setRefreshingFx(false);
              onNotify("Canlı valyuta məzənnələri API-dən yeniləndi.");
            }}
            className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingFx ? "animate-spin" : ""}`} />
            <span>Məzənnələri Yenilə</span>
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="uyol-card p-4">
          <div className="text-[11.5px] text-[#3A3A3A]">Ümumi Daşımalar</div>
          <div className="text-[24px] font-semibold text-[#1E1E1E] mt-1">{shipments.length}</div>
          <div className="text-[11px] text-[#666666] mt-0.5">Quru, Dəniz, Hava, Bağlama</div>
        </div>
        <div className="uyol-card p-4 border-l-4 border-l-red-600">
          <div className="text-[11.5px] text-[#3A3A3A]">Deadline Gecikmə Cəriməsi</div>
          <div className="text-[24px] font-semibold text-red-600 mt-1">
            {totalDelayPenaltyBase.toLocaleString(undefined, { maximumFractionDigits: 2 })} {currencySymbol(baseCurr)}
          </div>
          <div className="text-[11px] text-red-700 mt-0.5">{overdueShipments.length} gecikən yükləmə/boşaltma</div>
        </div>
        <div className="uyol-card p-4 border-l-4 border-l-[#DDF32C]">
          <div className="text-[11.5px] text-[#3A3A3A]">Cəmi Əlavə Xərclər</div>
          <div className="text-[24px] font-semibold text-[#1E1E1E] mt-1">
            {totalExtraExpensesBase.toLocaleString(undefined, { maximumFractionDigits: 2 })} {currencySymbol(baseCurr)}
          </div>
          <div className="text-[11px] text-[#3A3A3A] mt-0.5">Bütün valyutalar canlı məzənnə ilə</div>
        </div>
        <div className="uyol-card p-4">
          <div className="text-[11.5px] text-[#3A3A3A]">Nəqliyyat Vasitələri (TIR)</div>
          <div className="text-[24px] font-semibold text-[#1E1E1E] mt-1">{vehicles.length}</div>
          <div className="text-[11px] text-[#14532D] mt-0.5">{availableVehicles} maşın boş və hazırdır</div>
        </div>
      </div>

      {/* Overdue Deadlines + Open Exceptions */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-5 uyol-card p-5 space-y-3">
          <h3 className="text-[15px] font-semibold text-[#1E1E1E] inline-flex items-center gap-2">
            <Clock className="w-4 h-4 text-red-600" /> Yükləmə / Boşaltma Deadline Xəbərdarlıqları
          </h3>
          {overdueShipments.length === 0 ? (
            <div className="p-4 rounded-[10px] bg-[#F2F2F7] text-[12px] text-[#14532D]">
              Hal-hazırda gecikən yükləmə və ya boşaltma deadline-ı yoxdur.
            </div>
          ) : (
            overdueShipments.map((s) => (
              <div key={s.id} className="p-3.5 rounded-[10px] bg-red-50/70 border border-red-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-red-900">{s.shipment_code} · {s.vehicle_plate}</span>
                  <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[11px] font-semibold">
                    +{s.total_delay_days} gün
                  </span>
                </div>
                <div className="text-[12px] text-red-950">{s.customer_name} ({s.origin} → {s.destination})</div>
                <div className="text-[11.5px] font-semibold text-red-800 flex justify-between pt-1">
                  <span>Tarif: {s.daily_delay_fee} {currencySymbol(s.delay_fee_currency)}/gün</span>
                  <span>Cəmi: {s.total_delay_fee} {currencySymbol(s.delay_fee_currency)} (≈ {s.total_delay_fee_base} {currencySymbol(baseCurr)})</span>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="xl:col-span-7 uyol-card p-5 space-y-3">
          <h3 className="text-[15px] font-semibold text-[#1E1E1E] inline-flex items-center gap-2">
            <AlertOctagon className="w-4 h-4 text-red-600" /> Problem və İstisna Mərkəzi
          </h3>
          <div className="space-y-2.5">
            {exceptions.map((ex) => (
              <div key={ex.id} className={`p-3.5 rounded-[10px] border border-[#E6E6E6] flex flex-wrap justify-between gap-2 ${ex.status === "resolved" ? "bg-[#F2F2F7] opacity-60" : "bg-white"}`}>
                <div className="space-y-1 max-w-xl">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-[#666666]">{ex.code}</span>
                    <StatusBadge value={ex.severity} />
                    <StatusBadge value={ex.status} />
                  </div>
                  <div className="text-[13px] font-semibold text-[#1E1E1E]">{ex.title}</div>
                  <div className="text-[11.5px] text-[#3A3A3A]">{ex.description}</div>
                </div>
                {ex.status !== "resolved" && (
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/v1/logistics/exceptions/${ex.id}`, { method: "PATCH", body: JSON.stringify({ status: "resolved" }) });
                      onNotify(`${ex.code} həll edildi.`);
                      load();
                    }}
                    className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] h-fit inline-flex items-center gap-1 cursor-pointer hover:bg-[#DDF32C]"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Həll edildi
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function LogisticsSettingsWorkspace({
  settings,
  fx,
  currencies,
  onSaveSettings,
  onRefreshFx,
}: {
  settings: any;
  fx: any;
  currencies: CurrencyMeta[];
  onSaveSettings: (patch: any) => Promise<void>;
  onRefreshFx: () => Promise<void>;
}) {
  const [form, setForm] = useState<any>(settings || {});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Settings Form */}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          await onSaveSettings({
            company_name: form.company_name,
            base_currency: form.base_currency,
            default_daily_delay_fee: Number(form.default_daily_delay_fee),
            default_delay_fee_currency: form.default_delay_fee_currency,
            hr_service_enabled: Boolean(form.hr_service_enabled),
          });
          setSaving(false);
        }}
        className="xl:col-span-6 uyol-card p-6 space-y-4 text-[13px]"
      >
        <div className="flex items-center gap-2">
          <Settings2 className="w-5 h-5 text-[#1E1E1E]" />
          <h3 className="text-[16px] font-semibold text-[#1E1E1E]">Şirkət Lojistika Tənzimləmələri</h3>
        </div>

        <div>
          <label className="block text-[11.5px] text-[#3A3A3A] mb-1">Şirkət adı</label>
          <input value={form.company_name || ""} onChange={(e) => setForm({ ...form, company_name: e.target.value })} className="uyol-input w-full px-3 py-2.5" />
        </div>

        <div>
          <label className="block text-[11.5px] text-[#3A3A3A] mb-1 font-semibold">Ümumi Sistem Əsas Hesabat Valyutası</label>
          <CurrencySelect value={form.base_currency || "AZN"} onChange={(c) => setForm({ ...form, base_currency: c })} currencies={currencies} className="w-full" />
        </div>

        <div className="p-4 rounded-[10px] bg-[#F2F2F7] space-y-2.5">
          <div className="font-semibold text-[12.5px]">Yükləmə / Boşaltma Deadline Gecikmə Tarifi (Standart)</div>
          <p className="text-[11.5px] text-[#3A3A3A]">
            Yük sahibi verilən deadline-ı keçdikdə hər gecikən gün üçün hesablanacaq standart ödəniş:
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              value={form.default_daily_delay_fee ?? 150}
              onChange={(e) => setForm({ ...form, default_daily_delay_fee: e.target.value })}
              className="uyol-input px-3 py-2 bg-white border border-[#E6E6E6]"
            />
            <CurrencySelect
              value={form.default_delay_fee_currency || "USD"}
              onChange={(c) => setForm({ ...form, default_delay_fee_currency: c })}
              currencies={currencies}
              className="w-full bg-white border border-[#E6E6E6]"
            />
          </div>
        </div>

        <div className="p-4 rounded-[10px] bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between gap-4">
          <div>
            <div className="text-[13px] font-semibold inline-flex items-center gap-1.5 text-[#DDF32C]">
              <Users className="w-4 h-4" /> HR Servisi İnteqrasiya Rejimi
            </div>
            <p className="text-[11.5px] text-[#B8B8B8] mt-0.5">
              Deaktiv olduqda (şirkət HR almayıbsa), sürücünün Ad, Soyad və Mobil nömrəsi birbaşa TIR kartında daxil edilir.
            </p>
          </div>
          <input
            type="checkbox"
            checked={Boolean(form.hr_service_enabled)}
            onChange={(e) => setForm({ ...form, hr_service_enabled: e.target.checked })}
            className="w-5 h-5 accent-[#DDF32C] cursor-pointer shrink-0"
          />
        </div>

        <button type="submit" disabled={saving} className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
          {saving ? "Yadda saxlanılır..." : "Tənzimləmələri yadda saxlayın"}
        </button>
      </form>

      {/* Live Currency API Board */}
      <div className="xl:col-span-6 uyol-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-[16px] font-semibold text-[#1E1E1E]">Canlı Valyuta Məzənnələri (API)</h3>
            <p className="text-[11.5px] text-[#3A3A3A]">
              Mənbə: <b>{fx?.source || "—"}</b> · Əsas valyuta: <b>{fx?.base_currency || "AZN"}</b>
            </p>
          </div>
          <button onClick={onRefreshFx} className="uyol-btn-secondary px-3 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Yenilə
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {(fx?.currencies || currencies).map((c: CurrencyMeta) => (
            <div key={c.code} className="p-3 rounded-[10px] bg-[#F2F2F7] flex items-center justify-between text-[12px]">
              <div>
                <div className="font-semibold text-[#1E1E1E]">{c.code} ({c.symbol})</div>
                <div className="text-[10.5px] text-[#666666]">{c.name}</div>
              </div>
              <div className="font-semibold text-[#1E1E1E]">
                {fx?.rates_to_base?.[c.code] ?? "—"} {currencySymbol(fx?.base_currency || "AZN")}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
