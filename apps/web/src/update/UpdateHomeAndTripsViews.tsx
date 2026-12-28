"use client";

import React, { useMemo } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Loader2,
  Plus,
  PlusCircle,
  RefreshCw,
  Repeat,
  Route,
  Sparkles,
  Truck,
} from "lucide-react";
import {
  TRANSPORT_MODE_META,
  UPDATE_STAGES,
  getTripDoneCount,
  getTripFinancials,
  getTripLegs,
  getTripStageLabel,
  type TransportMode,
  useUpdateRoadState,
} from "./useUpdateRoadState";
import { UpdateMultimodalTripsView } from "./UpdateMultimodalTripsView";
import { useHrDrivers } from "./useHrDrivers";
export { UpdateNewTripWizardView } from "./UpdateNewTripWizardView";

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
  const { drivers: hrDrivers } = useHrDrivers();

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
    for (const dr of hrDrivers) {
      for (const [val, lbl] of [
        [dr.license_expiry, "Sürücülük vəsiqəsi (HR)"],
        [dr.tachograph_expiry, "Taxoqraf (HR)"],
        [dr.visa_expiry, "Viza (HR)"],
      ] as const) {
        const d = daysUntil(val);
        if (d !== null && d <= 30) {
          alerts.push({
            level: d <= 7 ? "red" : "amber",
            title: `${dr.full_name} — ${lbl}`,
            detail: d <= 0 ? `Vaxtı bitib!` : `${d} gün qalıb (${val})`,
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
  }, [state, hrDrivers]);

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
            {state.trailers.length} qoşqu · {hrDrivers.length} HR sürücü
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
   2. UPDATE: REYSLƏR STATİSTİKA XÜLASƏSİ (Yalnız "Ümumi & Statistika" üçün)
   ============================================================================ */
export function UpdateTripsStatsOverview({
  onNotify,
}: {
  onNotify: (msg: string) => void;
}) {
  const { state, loading } = useUpdateRoadState(onNotify);

  const stats = useMemo(() => {
    const total = state.trips.length;
    let active = 0;
    let inTransit = 0;
    let closed = 0;
    let multi = 0;
    let rev = 0;
    let costs = 0;
    let debt = 0;

    const stageCounts = UPDATE_STAGES.map((s) => ({ idx: s.idx, label: s.name, count: 0 }));
    const modeCounts: Record<TransportMode, number> = {
      avto: 0,
      demiryol: 0,
      deniz: 0,
      bere: 0,
      hava: 0,
    };

    for (const t of state.trips) {
      const done = getTripDoneCount(t);
      const legs = getTripLegs(t);
      const fin = getTripFinancials(t);
      rev += fin.price;
      costs += fin.costs;
      debt += fin.debt;
      if (legs.length > 1) multi += 1;
      for (const lg of legs) {
        modeCounts[lg.mode] = (modeCounts[lg.mode] || 0) + 1;
      }
      if (done >= 9) {
        closed += 1;
        stageCounts[8].count += 1;
      } else {
        active += 1;
        if (done >= 4 && done < 7) inTransit += 1;
        const curIdx = Math.min(8, Math.max(0, done));
        stageCounts[curIdx].count += 1;
      }
    }

    const net = rev - costs;
    const margin = rev > 0 ? (net / rev) * 100 : 0;
    return { total, active, inTransit, closed, multi, rev, costs, net, debt, margin, stageCounts, modeCounts };
  }, [state.trips]);

  if (loading && state.trips.length === 0) {
    return (
      <div className="uyol-card p-6 text-center text-[12.5px] text-[#64748B]">
        Reyslər statistikası hesablanır...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="uyol-card p-3.5">
          <div className="text-[11px] font-semibold text-[#64748B]">Cəmi Reys</div>
          <div className="text-[22px] font-extrabold text-[#1E1E1E]">{stats.total}</div>
          <div className="text-[10.5px] text-[#64748B]">Multimodal: {stats.multi}</div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] font-semibold text-[#64748B]">Aktiv / Yolda</div>
          <div className="text-[22px] font-extrabold text-[#0284C7]">{stats.active}</div>
          <div className="text-[10.5px] text-[#64748B]">Hazırda yolda: {stats.inTransit}</div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] font-semibold text-[#64748B]">Bağlanmış</div>
          <div className="text-[22px] font-extrabold text-emerald-700">{stats.closed}</div>
          <div className="text-[10.5px] text-[#64748B]">
            {stats.total > 0 ? `${Math.round((stats.closed / stats.total) * 100)}% tamamlanma` : "—"}
          </div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] font-semibold text-[#64748B]">Ümumi Gəlir</div>
          <div className="text-[20px] font-extrabold text-[#1E1E1E]">{stats.rev.toLocaleString("az-AZ", { maximumFractionDigits: 0 })} $</div>
          <div className="text-[10.5px] text-amber-800">Xərc: {stats.costs.toLocaleString("az-AZ", { maximumFractionDigits: 0 })} $</div>
        </div>
        <div className="uyol-card p-3.5 bg-[#1E1E1E] text-white">
          <div className="text-[11px] font-semibold text-[#DDF32C]">Xalis Mənfəət</div>
          <div className="text-[20px] font-extrabold">{stats.net.toLocaleString("az-AZ", { maximumFractionDigits: 0 })} $</div>
          <div className="text-[10.5px] text-[#CFCFD8]">Orta marja: {stats.margin.toFixed(1)}%</div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] font-semibold text-[#64748B]">Müştəri Borcu</div>
          <div className={`text-[20px] font-extrabold ${stats.debt > 0 ? "text-amber-700" : "text-emerald-700"}`}>
            {stats.debt.toLocaleString("az-AZ", { maximumFractionDigits: 0 })} $
          </div>
          <div className="text-[10.5px] text-[#64748B]">{stats.debt > 0 ? "Gözlənilən ödəniş" : "Borc yoxdur ✓"}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Stage Breakdown */}
        <div className="uyol-card p-4 space-y-2.5">
          <div className="text-[13.5px] font-extrabold text-[#1E1E1E]">Mərhələlər üzrə Reys Paylanması</div>
          <div className="space-y-2 text-[12px]">
            {stats.stageCounts.map((s) => {
              const pct = stats.total > 0 ? Math.round((s.count / stats.total) * 100) : 0;
              return (
                <div key={s.idx} className="space-y-1">
                  <div className="flex justify-between">
                    <span className="font-semibold text-[#334155]">{s.label}</span>
                    <span className="font-bold text-[#1E1E1E]">{s.count} ({pct}%)</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#ECEEF4] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${s.idx === 8 ? "bg-emerald-600" : "bg-[#1E1E1E]"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Transport Mode Breakdown */}
        <div className="uyol-card p-4 space-y-3">
          <div className="text-[13.5px] font-extrabold text-[#1E1E1E]">Nəqliyyat Növləri üzrə Etap Statistikası</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px]">
            {(Object.keys(TRANSPORT_MODE_META) as TransportMode[]).map((mk) => (
              <div key={mk} className="p-3 rounded-[10px] bg-[#F6F7FB] border border-[#E4E7F0] flex items-center justify-between">
                <span className="font-bold text-[#1E1E1E]">{TRANSPORT_MODE_META[mk].label}</span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] font-extrabold text-[11.5px]">
                  {stats.modeCounts[mk] || 0} etap
                </span>
              </div>
            ))}
          </div>
        </div>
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
