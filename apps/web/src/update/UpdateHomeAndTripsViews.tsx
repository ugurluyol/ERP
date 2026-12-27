"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Plus,
  PlusCircle,
  RefreshCw,
  Repeat,
  Route,
  Sparkles,
  Trash2,
  Truck,
} from "lucide-react";
import {
  LEG_COLOR_PALETTE,
  TRANSPORT_MODE_META,
  UPDATE_STAGES,
  getContrastText,
  getTripDoneCount,
  getTripFinancials,
  getTripLegs,
  getTripStageLabel,
  pickNextLegColor,
  type TransportMode,
  useUpdateRoadState,
} from "./useUpdateRoadState";
import { UpdateMultimodalTripsView } from "./UpdateMultimodalTripsView";

function daysUntil(dateStr?: string): number | null {
  if (!dateStr) return null;
  const dt = new Date(dateStr);
  if (Number.isNaN(dt.getTime())) return null;
  return Math.ceil((dt.getTime() - Date.now()) / 86400000);
}

/* ============================================================================
   1. UPDATE: ƏMƏLİYYAT ANA SƏHİFƏSİ (KPIs, Alerts, Quick Advance, Safe Clone)
   ============================================================================ */
export function UpdateHomeView({
  onOpenSection,
  onNotify,
}: {
  onOpenSection: (tabId: string) => void;
  onNotify: (msg: string) => void;
}) {
  const { state, existsInDb, loading, saving, reload, persist, copyFromLiveLogistics, loadDemoTestData } =
    useUpdateRoadState(onNotify);

  const metrics = useMemo(() => {
    const activeTrips = state.trips.filter((t) => getTripDoneCount(t) < 9);
    const closedTrips = state.trips.filter((t) => getTripDoneCount(t) >= 9);
    let totalRev = 0;
    let totalCost = 0;
    let totalDebt = 0;
    for (const t of state.trips) {
      const f = getTripFinancials(t);
      totalRev += f.price;
      totalCost += f.costs;
      totalDebt += f.debt;
    }

    const alerts: Array<{ level: "red" | "amber"; title: string; detail: string; target: string }> = [];
    for (const v of state.trucks) {
      for (const [k, lbl] of [
        ["tex", "Texniki baxış"],
        ["sig", "Sığorta"],
        ["adr", "ADR"],
      ] as const) {
        const d = daysUntil(v.docs?.[k]);
        if (d !== null && d <= 30) {
          alerts.push({
            level: d <= 7 ? "red" : "amber",
            title: `${v.plate} — ${lbl}`,
            detail: d <= 0 ? `Vaxtı ${Math.abs(d)} gün əvvəl bitib!` : `${d} gün qalıb (${v.docs[k]})`,
            target: "upd_fleet",
          });
        }
      }
    }
    for (const dr of state.drivers) {
      for (const [k, lbl] of [
        ["ves", "Sürücülük vəsiqəsi"],
        ["tax", "Taxoqraf"],
        ["viz", "Viza"],
      ] as const) {
        const d = daysUntil(dr.docs?.[k]);
        if (d !== null && d <= 30) {
          alerts.push({
            level: d <= 7 ? "red" : "amber",
            title: `${dr.name} — ${lbl}`,
            detail: d <= 0 ? `Vaxtı bitib!` : `${d} gün qalıb (${dr.docs[k]})`,
            target: "upd_fleet",
          });
        }
      }
    }
    for (const tir of state.tirs) {
      const d = daysUntil(tir.valid);
      if (d !== null && d <= 20 && tir.status !== "tehvil" && tir.status !== "done") {
        alerts.push({
          level: d <= 5 ? "red" : "amber",
          title: `TIR ${tir.no}`,
          detail: d <= 0 ? `Müddəti bitib (${tir.valid})` : `${d} gün qalıb`,
          target: "upd_tir",
        });
      }
    }

    return {
      activeTrips,
      closedTrips,
      totalRev,
      totalCost,
      totalNet: totalRev - totalCost,
      totalDebt,
      alerts,
    };
  }, [state]);

  const advanceTripOneStage = async (tripId: string) => {
    await persist((prev) => {
      const trips = prev.trips.map((t) => {
        if (t.id !== tripId) return t;
        const tl = Array.isArray(t.tl) && t.tl.length === 9
          ? t.tl.map((x: any) => ({ ...x }))
          : UPDATE_STAGES.map((s) => ({ name: s.name, done: false, at: "" }));
        const nextIdx = tl.findIndex((x: any) => !x.done);
        if (nextIdx >= 0) {
          tl[nextIdx] = { ...tl[nextIdx], done: true, at: new Date().toISOString().slice(0, 16).replace("T", " ") };
        }
        return { ...t, tl };
      });
      return { ...prev, trips };
    }, `${tripId} növbəti mərhələyə keçirildi ✓`);
  };

  return (
    <div className="space-y-4">
      {/* Hero Banner */}
      <div className="rounded-[15px] bg-[#1E1E1E] text-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#DDF32C] uppercase tracking-wider">
            <Truck className="w-3.5 h-3.5" /> UPDATE · YENİ UYOL LOGİSTİKA İNTERFEYSİ (AYRI BAZA)
          </div>
          <h3 className="text-[18px] font-extrabold">Əməliyyat İdarəetmə Mərkəzi</h3>
          <p className="text-[12px] text-[#CFCFD8]">
            Orijinal Logistika biznes məntiqi 100% qorunub, UI tam yeni UYOL 2-hissəli standartına keçirilib.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={loadDemoTestData}
            className="px-3.5 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-[#DDF32C] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="8 nümunə reys (birbaşa + 1/2/3 dəyişimli multimodal), avtopark, TIR və DOZVOL yüklə"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>Test Datası Yüklə</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={copyFromLiveLogistics}
            className="px-3.5 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-[#38BDF8] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}
            <span>Mövcud Logistikadan Kopyala</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenSection("upd_new")}
            className="uyol-btn-primary px-4 py-2 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" /> Yeni Reys Aç
          </button>
          <button
            type="button"
            onClick={reload}
            className="p-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            title="Yenilə"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {!existsInDb && !loading && (
        <div className="rounded-[12px] bg-[#F0F9FF] border border-[#BAE6FD] p-4 flex flex-wrap items-center justify-between gap-3 text-[12.5px]">
          <div className="text-[#0C4A6E]">
            <b>Update bazası (`uyol_update`) hazırda təmizdir.</b> İstersiniz «Mövcud Logistikadan Kopyala» düyməsi ilə canlı dataları bura təhlükəsiz kopyalayın, ya da birbaşa yeni reys açın.
          </div>
          <button
            type="button"
            onClick={copyFromLiveLogistics}
            className="px-3.5 py-1.5 rounded-[9px] bg-[#0F172A] text-[#38BDF8] text-[12px] font-bold cursor-pointer"
          >
            İndi Kopyala
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="uyol-card p-4">
          <div className="text-[11px] font-semibold text-[#64748B]">Aktiv Reyslər</div>
          <div className="text-[24px] font-extrabold text-[#1E1E1E] mt-0.5">{metrics.activeTrips.length}</div>
          <div className="text-[11px] text-[#555555] mt-1">Bağlanmış: {metrics.closedTrips.length}</div>
        </div>
        <div className="uyol-card p-4">
          <div className="text-[11px] font-semibold text-[#64748B]">Avtopark &amp; Sürücülər</div>
          <div className="text-[24px] font-extrabold text-[#0284C7] mt-0.5">{state.trucks.length}</div>
          <div className="text-[11px] text-[#555555] mt-1">
            {state.trailers.length} qoşqu · {state.drivers.length} sürücü
          </div>
        </div>
        <div className="uyol-card p-4">
          <div className="text-[11px] font-semibold text-[#64748B]">TIR &amp; DOZVOL</div>
          <div className="text-[24px] font-extrabold text-emerald-700 mt-0.5">
            {state.tirs.filter((x) => x.status === "anbar").length} / {state.tirs.length}
          </div>
          <div className="text-[11px] text-[#555555] mt-1">
            Anbarda TIR · {state.permits.filter((p) => p.status === "anbar").length} DOZVOL
          </div>
        </div>
        <div className="uyol-card p-4 bg-[#1E1E1E] text-white">
          <div className="text-[11px] font-semibold text-[#DDF32C]">Ümumi Xalis Marja</div>
          <div className="text-[24px] font-extrabold mt-0.5">
            {metrics.totalNet.toLocaleString("az-AZ", { maximumFractionDigits: 0 })} $
          </div>
          <div className="text-[11px] text-[#CFCFD8] mt-1">
            Gəlir: {metrics.totalRev.toLocaleString("az-AZ", { maximumFractionDigits: 0 })} · Borc:{" "}
            {metrics.totalDebt.toLocaleString("az-AZ", { maximumFractionDigits: 0 })}
          </div>
        </div>
      </div>

      {/* Quick Section Jumps */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {[
          { id: "upd_trips", label: "Reysləri İdarə Et", icon: Route, sub: `${state.trips.length} reys` },
          { id: "upd_tir", label: "TIR & DOZVOL", icon: BookOpen, sub: `${state.tirs.length} TIR · ${state.permits.length} icazə` },
          { id: "upd_fleet", label: "Avtopark & Sürücü", icon: Truck, sub: `${state.trucks.length} dartıcı` },
          { id: "upd_wms", label: "Anbar (WMS) & LTL", icon: Plus, sub: "Anbar & Birləşdirmə" },
        ].map((q) => {
          const Ic = q.icon;
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => onOpenSection(q.id)}
              className="uyol-card p-3.5 text-left hover:border-[#1E1E1E] transition-colors flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[13px] font-bold text-[#1E1E1E] truncate">{q.label}</div>
                <div className="text-[11px] text-[#64748B] truncate">{q.sub}</div>
              </div>
              <div className="w-8 h-8 rounded-[9px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
                <Ic className="w-4 h-4" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Urgent Alerts + Active Trips */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 uyol-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-[14px] font-bold text-[#1E1E1E] inline-flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Təcili Sənəd &amp; Müddət Xəbərdarlıqları ({metrics.alerts.length})</span>
            </h4>
          </div>
          {metrics.alerts.length === 0 ? (
            <div className="p-6 text-center text-[12px] text-emerald-700 bg-emerald-50 rounded-[10px]">
              ✓ Bütün nəqliyyat, sürücü və TIR sənədlərinin müddəti qaydasındadır.
            </div>
          ) : (
            <div className="space-y-2 max-h-[320px] overflow-y-auto">
              {metrics.alerts.map((al, i) => (
                <div
                  key={i}
                  onClick={() => onOpenSection(al.target)}
                  className={`p-3 rounded-[10px] border cursor-pointer flex items-center justify-between gap-2 text-[12px] ${
                    al.level === "red"
                      ? "bg-red-50 border-red-200 text-red-900"
                      : "bg-amber-50 border-amber-200 text-amber-900"
                  }`}
                >
                  <div>
                    <div className="font-bold">{al.title}</div>
                    <div className="text-[11px] opacity-85">{al.detail}</div>
                  </div>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 uyol-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-[14px] font-bold text-[#1E1E1E]">
              Prioritet Aktiv Reyslər ({metrics.activeTrips.length})
            </h4>
            <button
              type="button"
              onClick={() => onOpenSection("upd_trips")}
              className="text-[12px] font-semibold text-[#0284C7] hover:underline cursor-pointer"
            >
              Hamısına bax →
            </button>
          </div>

          {metrics.activeTrips.length === 0 ? (
            <div className="p-8 text-center text-[12.5px] text-[#666666] space-y-2">
              <div>Hazırda aktiv reys yoxdur.</div>
              <button
                type="button"
                onClick={() => onOpenSection("upd_new")}
                className="uyol-btn-primary px-4 py-2 text-[12px] font-bold cursor-pointer"
              >
                + İlk Reysi Aç
              </button>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
              {metrics.activeTrips.slice(0, 8).map((t) => {
                const doneCnt = getTripDoneCount(t);
                const fin = getTripFinancials(t);
                const legs = getTripLegs(t);
                return (
                  <div
                    key={t.id}
                    className="p-3.5 rounded-[11px] border border-[#E4E6EE] bg-[#FAFAFD] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] font-mono text-[11px] font-bold">
                          {t.id}
                        </span>
                        <span className="text-[13px] font-bold text-[#1E1E1E]">
                          {t.from} → {t.to}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 text-[10.5px] font-bold">
                          {getTripStageLabel(t)} ({doneCnt}/9)
                        </span>
                        {legs.length > 1 && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold inline-flex items-center gap-1">
                            <Repeat className="w-3 h-3" /> {legs.length - 1} dəyişmə ({legs.map((l) => TRANSPORT_MODE_META[l.mode].short).join(" → ")})
                          </span>
                        )}
                      </div>
                      <div className="text-[11.5px] text-[#555555]">
                        Müştəri: <b>{t.client || "—"}</b> · Nəqliyyat:{" "}
                        <b>{legs.map((l) => l.vehicle).join(" → ") || "Təyin edilməyib"}</b> · Marja:{" "}
                        <b className="text-emerald-700">
                          {fin.net.toFixed(0)} {fin.cur}
                        </b>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => advanceTripOneStage(t.id)}
                      className="uyol-btn-primary px-3 py-1.5 text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" /> Növbəti Mərhələ
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   2. UPDATE: YENİ REYS AÇMAQ (6-Addımlı Native UYOL Sihirbazı)
   ============================================================================ */
export function UpdateNewTripWizardView({
  onCreatedGoTrips,
  onNotify,
}: {
  onCreatedGoTrips: () => void;
  onNotify: (msg: string) => void;
}) {
  const { state, saving, persist } = useUpdateRoadState(onNotify);
  const [step, setStep] = useState(1);

  const [client, setClient] = useState("");
  const [mode, setMode] = useState<TransportMode>("avto");
  const [from, setFrom] = useState("Bakı");
  const [to, setTo] = useState("İstanbul");
  const [via, setVia] = useState("Tbilisi · Sarp");
  const [loadDate, setLoadDate] = useState(new Date().toISOString().slice(0, 10));

  const [cargoName, setCargoName] = useState("Kommersiya yükü");
  const [cargoKg, setCargoKg] = useState("20000");
  const [cargoM3, setCargoM3] = useState("82");
  const [cargoPcs, setCargoPcs] = useState("33");
  const [cargoType, setCargoType] = useState("FTL");

  const [price, setPrice] = useState("3200");
  const [cur, setCur] = useState("USD");

  const [planLegs, setPlanLegs] = useState<
    Array<{
      mode: TransportMode;
      color: string;
      from: string;
      to: string;
      vehicle: string;
      driver: string;
      carrier: string;
      transferHub: string;
      transferReason: string;
    }>
  >([
    {
      mode: "avto",
      color: LEG_COLOR_PALETTE[0].hex,
      from: "",
      to: "",
      vehicle: "",
      driver: "",
      carrier: "UYOL Parkı",
      transferHub: "",
      transferReason: "",
    },
  ]);
  const [tirNo, setTirNo] = useState("");
  const [notes, setNotes] = useState("");

  const applyPresetRoute = (rt: any) => {
    setFrom(rt.from || "");
    setTo(rt.to || "");
    setVia(rt.via || "");
  };

  const handleSubmit = async () => {
    if (!client.trim() || !from.trim() || !to.trim()) {
      onNotify("Müştəri, Çıxış və Təyinat şəhərlərini daxil edin.");
      setStep(1);
      return;
    }

    const baseNum = state.trips.length + 501;
    const code = `U-${baseNum}`;
    const nowDate = new Date().toISOString().slice(0, 10);
    const nowStr = `${nowDate} ${new Date().toTimeString().slice(0, 5)}`;

    const normalizedLegs = planLegs.map((lg, idx) => {
      const segFrom = lg.from.trim() || (idx === 0 ? from.trim() : planLegs[idx - 1]?.transferHub?.trim() || "Ötürmə məntəqəsi");
      const segTo =
        lg.to.trim() ||
        (idx === planLegs.length - 1 ? to.trim() : lg.transferHub.trim() || "Ötürmə məntəqəsi");
      return {
        id: `leg-${code}-${idx + 1}`,
        seq: idx + 1,
        mode: idx === 0 ? lg.mode || mode : lg.mode,
        color: lg.color || LEG_COLOR_PALETTE[idx % LEG_COLOR_PALETTE.length].hex,
        from: segFrom,
        to: segTo,
        vehicle: lg.vehicle.trim() || "Təyin edilməyib",
        driver: lg.driver.trim(),
        carrier: lg.carrier.trim() || "UYOL Parkı",
        status: "planned" as const,
        startDate: idx === 0 ? loadDate : "",
        endDate: "",
        transferHub: idx < planLegs.length - 1 ? lg.transferHub.trim() || segTo : "",
        transferReason: idx < planLegs.length - 1 ? lg.transferReason.trim() || "Nəqliyyat dəyişimi" : "",
        note: "",
      };
    });

    const hasVehicle = normalizedLegs.some((x) => x.vehicle && x.vehicle !== "Təyin edilməyib");
    const hasPrice = Number(price || 0) > 0;
    const tl = UPDATE_STAGES.map((s) => ({
      name: s.name,
      done: s.idx === 0 || (s.idx === 1 && hasVehicle) || (s.idx === 2 && hasPrice),
      date: s.idx === 0 ? nowDate : "",
      at: s.idx === 0 ? nowStr : "",
    }));

    const newTrip = {
      id: code,
      co: "E",
      client: client.trim(),
      from: from.trim(),
      to: to.trim(),
      via: via.trim(),
      load: loadDate,
      mode: normalizedLegs[0]?.mode || mode,
      cargo: {
        name: cargoName.trim() || "Kommersiya yükü",
        kg: Number(cargoKg || 0),
        m3: Number(cargoM3 || 0),
        pcs: Number(cargoPcs || 1),
        type: cargoType,
      },
      price: Number(price || 0),
      cur,
      veh: normalizedLegs.map((lg) => ({
        truck: lg.vehicle,
        trailer: "",
        driver: lg.driver,
        carrier: lg.carrier,
      })),
      legs: normalizedLegs,
      tirNo: tirNo.trim(),
      exp: [],
      pay: [],
      ev: [],
      tl,
      note: notes.trim(),
    };

    const ok = await persist((prev) => {
      const nextTirs = prev.tirs.map((t) =>
        tirNo.trim() && t.no === tirNo.trim()
          ? {
              ...t,
              status: "reys",
              trip: code,
              truck: normalizedLegs[0]?.vehicle || "",
              driver: normalizedLegs[0]?.driver || "",
            }
          : t
      );
      return {
        ...prev,
        trips: [newTrip, ...prev.trips],
        tirs: nextTirs,
      };
    }, `Yeni reys ${code} (${normalizedLegs.length > 1 ? `${normalizedLegs.length} etaplı multimodal` : "birbaşa"}) yaradıldı ✓`);

    if (ok) onCreatedGoTrips();
  };

  const STEPS = [
    { n: 1, t: "Müştəri & Marşrut" },
    { n: 2, t: "Yük Parametrləri" },
    { n: 3, t: "Nəqliyyat & Sürücü" },
    { n: 4, t: "Qiymət & Təsdiq" },
  ];

  return (
    <div className="uyol-card p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECECF2] pb-3.5">
        <div>
          <div className="text-[11px] font-bold uppercase text-[#0284C7]">UPDATE · YENİ REYS USTASI</div>
          <h3 className="text-[17px] font-extrabold text-[#1E1E1E]">2 Dəqiqəlik Reys Yaratma Sihirbazı</h3>
        </div>
        <div className="flex items-center gap-1.5">
          {STEPS.map((s) => (
            <button
              key={s.n}
              type="button"
              onClick={() => setStep(s.n)}
              className={`px-3 py-1.5 rounded-[9px] text-[11.5px] font-bold cursor-pointer ${
                step === s.n
                  ? "bg-[#1E1E1E] text-[#DDF32C]"
                  : s.n < step
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : "bg-[#F2F2F7] text-[#555555]"
              }`}
            >
              {s.n}. {s.t}
            </button>
          ))}
        </div>
      </div>

      {step === 1 && (
        <div className="space-y-4 text-[12.5px]">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#555555] mb-1">Müştəri (Sifarişçi) *</label>
              <input
                list="upd-clients-dl"
                value={client}
                onChange={(e) => setClient(e.target.value)}
                placeholder="Müştəri adını yazın və ya seçin"
                className="uyol-input w-full px-3 py-2"
              />
              <datalist id="upd-clients-dl">
                {state.clients.map((c, i) => (
                  <option key={i} value={c.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#555555] mb-1">Daşıma Növü</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as any)}
                className="uyol-input w-full px-3 py-2 bg-white"
              >
                <option value="avto">Avtomobil (TIR)</option>
                <option value="demiryol">Qatar (Dəmiryolu)</option>
                <option value="deniz">Gəmi (Dəniz / Konteyner)</option>
                <option value="bere">Bərə (Ro-Ro)</option>
                <option value="hava">Hava Kargo</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#555555] mb-1">Çıxış Şəhəri *</label>
              <input value={from} onChange={(e) => setFrom(e.target.value)} className="uyol-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#555555] mb-1">Təyinat Şəhəri *</label>
              <input value={to} onChange={(e) => setTo(e.target.value)} className="uyol-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#555555] mb-1">Tranzit / Sərhəd Keçidi</label>
              <input value={via} onChange={(e) => setVia(e.target.value)} className="uyol-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#555555] mb-1">Yükləmə Tarixi</label>
              <input type="date" value={loadDate} onChange={(e) => setLoadDate(e.target.value)} className="uyol-input w-full px-3 py-2" />
            </div>
          </div>

          {state.routes.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-[#64748B]">Hazır Marşrut Şablonları (1 kliklə seç):</div>
              <div className="flex flex-wrap gap-1.5">
                {state.routes.map((rt) => (
                  <button
                    key={rt.id}
                    type="button"
                    onClick={() => applyPresetRoute(rt)}
                    className="px-2.5 py-1 rounded-full bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[11.5px] font-semibold cursor-pointer transition-colors"
                  >
                    {rt.from} → {rt.to} ({rt.km} km · {rt.days}g)
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-[12.5px]">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-[#555555] mb-1">Yükün Təsviri</label>
            <input value={cargoName} onChange={(e) => setCargoName(e.target.value)} className="uyol-input w-full px-3 py-2" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#555555] mb-1">Yükləmə Tipi</label>
            <select value={cargoType} onChange={(e) => setCargoType(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
              <option value="FTL">FTL (Tam Maşın)</option>
              <option value="LTL">LTL (Qrupaj)</option>
              <option value="ADR">ADR (Təhlükəli)</option>
              <option value="REF">Refrijerator</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#555555] mb-1">Çəki (kq)</label>
            <input type="number" value={cargoKg} onChange={(e) => setCargoKg(e.target.value)} className="uyol-input w-full px-3 py-2" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#555555] mb-1">Həcm (m³)</label>
            <input type="number" value={cargoM3} onChange={(e) => setCargoM3(e.target.value)} className="uyol-input w-full px-3 py-2" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#555555] mb-1">Palet / Yer Sayı</label>
            <input type="number" value={cargoPcs} onChange={(e) => setCargoPcs(e.target.value)} className="uyol-input w-full px-3 py-2" />
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-3 text-[12.5px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-bold text-[#1E1E1E]">
                Nəqliyyat Zənciri ({planLegs.length} etap{planLegs.length > 1 ? ` · ${planLegs.length - 1} nəqliyyat dəyişimi` : " · Birbaşa"})
              </span>
              <p className="text-[11px] text-[#64748B]">
                Yük yolda TIR dəyişəcəksə və ya qatara, gəmiyə, bərəyə, təyyarəyə ötürüləcəksə ardıcıl etap əlavə edin.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setPlanLegs((p) => [
                  ...p,
                  {
                    mode: "avto",
                    color: pickNextLegColor(p.map((x) => x.color)),
                    from: p[p.length - 1]?.transferHub || "",
                    to: to,
                    vehicle: "",
                    driver: "",
                    carrier: "",
                    transferHub: "",
                    transferReason: "",
                  },
                ])
              }
              className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Repeat className="w-3.5 h-3.5" /> + Nəqliyyat Dəyişimi / Etap Əlavə Et
            </button>
          </div>

          {planLegs.map((lg, idx) => (
            <div
              key={idx}
              className="p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E6EE] space-y-2.5"
              style={{ borderLeftWidth: 5, borderLeftColor: lg.color }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className="px-2 py-0.5 rounded text-[11px] font-extrabold"
                  style={{ backgroundColor: lg.color, color: getContrastText(lg.color) }}
                >
                  Etap {idx + 1} · {TRANSPORT_MODE_META[lg.mode].label}
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {LEG_COLOR_PALETTE.map((c) => {
                    const active = lg.color.toUpperCase() === c.hex.toUpperCase();
                    return (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.name}
                        onClick={() =>
                          setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, color: c.hex } : x)))
                        }
                        className={`w-5 h-5 rounded-full border-2 cursor-pointer transition-transform ${
                          active ? "scale-110 border-[#1E1E1E]" : "border-white shadow-xs hover:scale-110"
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    );
                  })}
                  <input
                    type="color"
                    value={lg.color}
                    title="Xüsusi rəng seç"
                    onChange={(e) =>
                      setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, color: e.target.value } : x)))
                    }
                    className="w-6 h-6 rounded cursor-pointer border border-[#CBD5E1] bg-white p-0.5"
                  />
                  {planLegs.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setPlanLegs((p) => p.filter((_, i) => i !== idx))}
                      className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer ml-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                <select
                  value={lg.mode}
                  onChange={(e) =>
                    setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, mode: e.target.value as TransportMode } : x)))
                  }
                  className="uyol-input px-2.5 py-2 bg-white"
                >
                  <option value="avto">🚛 Avtomobil (TIR)</option>
                  <option value="demiryol">🚆 Qatar (Dəmiryolu)</option>
                  <option value="deniz">🚢 Gəmi (Dəniz)</option>
                  <option value="bere">⛴️ Bərə (Ro-Ro)</option>
                  <option value="hava">✈️ Hava Kargo</option>
                </select>

                <input
                  value={lg.from}
                  onChange={(e) => setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, from: e.target.value } : x)))}
                  placeholder={idx === 0 ? `Çıxış (${from || "Bakı"})` : "Ötürmə məntəqəsi"}
                  className="uyol-input px-2.5 py-2 bg-white"
                />

                <input
                  value={lg.to}
                  onChange={(e) => setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, to: e.target.value } : x)))}
                  placeholder={idx === planLegs.length - 1 ? `Təyinat (${to || "İstanbul"})` : "Növbəti ötürmə limanı"}
                  className="uyol-input px-2.5 py-2 bg-white"
                />

                <input
                  value={lg.vehicle}
                  list="upd-wiz-trucks"
                  onChange={(e) => {
                    const val = e.target.value;
                    const found = state.trucks.find((v) => v.plate === val || `${v.plate} / ${v.trailer}` === val);
                    setPlanLegs((p) =>
                      p.map((x, i) =>
                        i === idx
                          ? { ...x, vehicle: val, driver: found?.driver || x.driver }
                          : x
                      )
                    );
                  }}
                  placeholder={TRANSPORT_MODE_META[lg.mode].vehiclePlaceholder}
                  className="uyol-input px-2.5 py-2 bg-white font-mono"
                />

                <input
                  value={lg.driver}
                  onChange={(e) => setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, driver: e.target.value } : x)))}
                  placeholder="Sürücü / Daşıyıcı"
                  className="uyol-input px-2.5 py-2 bg-white"
                />
              </div>

              {idx < planLegs.length - 1 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-[#E4E6EE]">
                  <input
                    value={lg.transferHub}
                    onChange={(e) =>
                      setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, transferHub: e.target.value } : x)))
                    }
                    placeholder={`Yükötürmə #${idx + 1} məntəqəsi (məs: Poti Limanı, Sarp)`}
                    className="uyol-input px-2.5 py-1.5 bg-amber-50/70 border-amber-300"
                  />
                  <input
                    value={lg.transferReason}
                    onChange={(e) =>
                      setPlanLegs((p) => p.map((x, i) => (i === idx ? { ...x, transferReason: e.target.value } : x)))
                    }
                    placeholder="Ötürmə səbəbi (məs: Gəmidən qatara konteyner yüklənməsi)"
                    className="uyol-input px-2.5 py-1.5 bg-amber-50/70 border-amber-300"
                  />
                </div>
              )}
            </div>
          ))}

          <datalist id="upd-wiz-trucks">
            {state.trucks.map((v) => (
              <option key={v.plate} value={`${v.plate}${v.trailer ? ` / ${v.trailer}` : ""}`} />
            ))}
          </datalist>

          <div>
            <label className="block text-[11px] font-semibold text-[#555555] mb-1">TIR Carnet (Opsional — anbarda olanlar)</label>
            <select value={tirNo} onChange={(e) => setTirNo(e.target.value)} className="uyol-input w-full max-w-sm px-3 py-2 bg-white">
              <option value="">TIR seçilməyib</option>
              {state.tirs
                .filter((x) => x.status === "anbar" || x.status === "sur")
                .map((x) => (
                  <option key={x.no} value={x.no}>
                    {x.no} ({x.sheets} vərəq · {x.valid})
                  </option>
                ))}
            </select>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-4 text-[12.5px]">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#555555] mb-1">Müştəri Qiyməti (Hər Maşın)</label>
              <input type="number" step="any" value={price} onChange={(e) => setPrice(e.target.value)} className="uyol-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#555555] mb-1">Valyuta</label>
              <select value={cur} onChange={(e) => setCur(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="AZN">AZN (₼)</option>
                <option value="TRY">TRY (₺)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#555555] mb-1">Qeyd</label>
              <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Əlavə qeyd..." className="uyol-input w-full px-3 py-2" />
            </div>
          </div>

          <div className="rounded-[12px] bg-[#1E1E1E] text-white p-4 space-y-1.5">
            <div className="text-[11px] font-bold text-[#DDF32C] uppercase">REYS XÜLASƏSİ</div>
            <div className="text-[15px] font-bold">
              {client || "—"} · {from} → {to} ({planLegs.length} etap · {planLegs.map((l) => TRANSPORT_MODE_META[l.mode].short).join(" → ")})
            </div>
            <div className="text-[12px] text-[#CFCFD8]">
              Yük: {cargoName} ({cargoKg} kq · {cargoM3} m³) · Qiymət: <b>{price} {cur}</b> · Tarix: {loadDate}
            </div>
          </div>
        </div>
      )}

      <div className="pt-3 border-t border-[#ECECF2] flex items-center justify-between">
        <button
          type="button"
          disabled={step === 1}
          onClick={() => setStep((s) => Math.max(1, s - 1))}
          className="uyol-btn-secondary px-4 py-2 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
        >
          <ArrowLeft className="w-4 h-4" /> Geri
        </button>
        {step < 4 ? (
          <button
            type="button"
            onClick={() => setStep((s) => Math.min(4, s + 1))}
            className="uyol-btn-primary px-5 py-2 text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            Növbəti <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            className="uyol-btn-primary px-6 py-2.5 text-[12.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>Reys(lər)i Yarat &amp; Bazaya Yaz</span>
          </button>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   3. UPDATE: REYSLƏRİ İDARƏ ETMƏK (Road-Style Track + Unlimited Multimodal)
   ============================================================================ */
export function UpdateTripsManagerView({
  onOpenNewTrip,
  onNotify,
}: {
  onOpenNewTrip: () => void;
  onNotify: (msg: string) => void;
}) {
  return <UpdateMultimodalTripsView onOpenNewTrip={onOpenNewTrip} onNotify={onNotify} />;
}
