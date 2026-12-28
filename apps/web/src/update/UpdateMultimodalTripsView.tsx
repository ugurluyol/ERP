"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Copy,
  GitBranch,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import {
  TRANSPORT_MODE_META,
  getContrastText,
  getTripDoneCount,
  getTripFinancials,
  getTripLegs,
  getTripStageLabel,
  useUpdateRoadState,
} from "./useUpdateRoadState";
import {
  ColorSwatchBar,
  ModeIcon,
  UnifiedSingleRowTrack,
  type StageSelection,
} from "./UpdateTrackComponents";
import { UpdateTripDetailView } from "./UpdateTripDetailView";
import { useCompanyContext } from "@/erp/CompanyContext";

/* ============================================================================
   UPDATE: REYSLƏRİ İDARƏ ETMƏK (1-Row Colored List -> Dedicated Details Page)
   ============================================================================ */
export function UpdateMultimodalTripsView({
  onOpenNewTrip,
  onNotify,
}: {
  onOpenNewTrip: () => void;
  onNotify: (msg: string) => void;
}) {
  const { state, loading, saving, reload, persist, copyFromLiveLogistics, loadDemoTestData } = useUpdateRoadState(onNotify);
  const { companies, activeCompanyId, defaultCompany, getCompanyById } = useCompanyContext();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "pend" | "act" | "multi" | "debt" | "done">("all");
  const [viewMode, setViewMode] = useState<"genis" | "sixt">("genis");

  // Active Trip Detail view state (clicking any trip or stage opens its full Details page!)
  const [detailTripId, setDetailTripId] = useState<string | null>(null);
  const [detailInitialSelection, setDetailInitialSelection] = useState<StageSelection | null>(null);

  // Quick inline color picker on list chips: `${tripId}:${legId}`
  const [openColorKey, setOpenColorKey] = useState<string | null>(null);

  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.trips.filter((t) => {
      // Multi-company filter (Holding "ALL" shows all; specific company shows its trips + legacy unassigned for default)
      if (activeCompanyId && activeCompanyId !== "ALL") {
        const tCid = t.companyId || defaultCompany?.id || "";
        if (tCid && tCid !== activeCompanyId) return false;
      }

      const done = getTripDoneCount(t);
      const fin = getTripFinancials(t);
      const legs = getTripLegs(t);
      const isMulti = legs.length > 1;

      if (statusFilter === "act" && done >= 9) return false;
      if (statusFilter === "done" && done < 9) return false;
      if (statusFilter === "debt" && fin.debt <= 0.5) return false;
      if (statusFilter === "multi" && !isMulti) return false;
      if (statusFilter === "pend" && (done >= 9 || (fin.debt <= 0.5 && done < 4))) return false;

      if (q) {
        const legBlob = legs
          .map((l) => `${l.from} ${l.to} ${l.vehicle} ${l.driver} ${l.carrier} ${l.transferHub || ""}`)
          .join(" ");
        const hay = `${t.id} ${t.client} ${t.from} ${t.to} ${t.cargo?.name || ""} ${t.tirNo || ""} ${legBlob}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.trips, search, statusFilter, activeCompanyId, defaultCompany?.id]);

  const summary = useMemo(() => {
    let totalRev = 0;
    let totalNet = 0;
    let totalDebt = 0;
    let multiCount = 0;
    for (const t of filteredTrips) {
      const f = getTripFinancials(t);
      totalRev += f.price;
      totalNet += f.net;
      totalDebt += f.debt;
      if (getTripLegs(t).length > 1) multiCount += 1;
    }
    return { totalRev, totalNet, totalDebt, multiCount };
  }, [filteredTrips]);

  const openTripDetails = (tripId: string, sel?: StageSelection) => {
    setOpenColorKey(null);
    setDetailInitialSelection(sel || null);
    setDetailTripId(tripId);
  };

  const setLegColor = async (tripId: string, legId: string, colorHex: string) => {
    await persist(
      (prev) => ({
        ...prev,
        trips: prev.trips.map((t) => {
          if (t.id !== tripId) return t;
          const legs = getTripLegs(t).map((lg) => (lg.id === legId ? { ...lg, color: colorHex } : lg));
          return { ...t, legs };
        }),
      }),
      "Nəqliyyat rəngi yeniləndi ✓"
    );
  };

  const deleteTrip = async (tripId: string) => {
    if (!window.confirm(`«${tripId}» reysini silmək istəyirsiniz?`)) return;
    await persist(
      (prev) => ({ ...prev, trips: prev.trips.filter((t) => t.id !== tripId) }),
      `${tripId} silindi.`
    );
    if (detailTripId === tripId) {
      setDetailTripId(null);
      setDetailInitialSelection(null);
    }
  };

  // DEDICATED FULL-PAGE TRIP DETAILS VIEW (Logistika #reys-... equivalent!)
  const activeDetailTrip = detailTripId ? state.trips.find((t) => t.id === detailTripId) || null : null;
  if (activeDetailTrip) {
    return (
      <UpdateTripDetailView
        trip={activeDetailTrip}
        state={state}
        saving={saving}
        initialSelection={detailInitialSelection}
        onBack={() => {
          setDetailTripId(null);
          setDetailInitialSelection(null);
        }}
        onPersist={persist}
        onDeleteTrip={deleteTrip}
        onNotify={onNotify}
      />
    );
  }

  return (
    <div className="space-y-4" onClick={() => openColorKey && setOpenColorKey(null)}>
      {/* Header & Filter Bar */}
      <div className="uyol-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[19px] font-extrabold text-[#1E1E1E]">Reysləri İdarə Etmək</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-bold">
                {filteredTrips.length} reys
              </span>
              {summary.multiCount > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-900 border border-sky-200 text-[11px] font-bold inline-flex items-center gap-1">
                  <GitBranch className="w-3 h-3" /> {summary.multiCount} multimodal
                </span>
              )}
            </div>
            <p className="text-[12px] text-[#555555] mt-0.5">
              İstənilən reysə və ya etap nöqtəsinə klikləyərək detallı idarəetmə, yeni etap yaratma və nəqliyyat dəyişimi səhifəsini açın
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={loadDemoTestData}
              className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-amber-600" />}
              <span>Test Məlumatları Yüklə</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={copyFromLiveLogistics}
              className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              title="Canlı Logistika bazasından məlumatları Update bazasına təhlükəsiz kopyala"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5 text-[#0284C7]" />}
              <span>Logistikadan Kopyala</span>
            </button>
            <button type="button" onClick={reload} className="uyol-btn-secondary p-2 cursor-pointer" title="Yenilə">
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onOpenNewTrip}
              className="uyol-btn-primary px-4 py-1.5 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Yeni Reys
            </button>
          </div>
        </div>

        {/* Search + Filter Chips + View Switch */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[230px]">
            <Search className="w-4 h-4 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Axtar: reys №, müştəri, şəhər, TIR, vaqon, gəmi, sürücü..."
              className="uyol-input w-full pl-9 pr-3 py-2 text-[12.5px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["all", "Hamısı"],
                ["act", "Yolda"],
                ["multi", "Multimodal"],
                ["pend", "İş gözləyən"],
                ["debt", "Borclu"],
                ["done", "Bağlanıb"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStatusFilter(k)}
                className={`px-3 py-1.5 rounded-[9px] text-[11.5px] font-bold border transition-all cursor-pointer ${
                  statusFilter === k
                    ? "bg-[#1E1E1E] border-[#1E1E1E] text-[#DDF32C]"
                    : "bg-white border-[#E2E5EE] text-[#333333] hover:bg-[#F4F5FA]"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-[9px] border border-[#E2E5EE] bg-[#F6F7FB] p-0.5 ml-auto">
            <button
              type="button"
              onClick={() => setViewMode("genis")}
              className={`px-2.5 py-1 rounded-[7px] text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                viewMode === "genis" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#555555]"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Geniş
            </button>
            <button
              type="button"
              onClick={() => setViewMode("sixt")}
              className={`px-2.5 py-1 rounded-[7px] text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                viewMode === "sixt" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#555555]"
              }`}
            >
              <List className="w-3.5 h-3.5" /> Sıx
            </button>
          </div>
        </div>

        {/* Totals Strip */}
        <div className="flex flex-wrap items-center gap-5 pt-2 border-t border-[#ECECF2] text-[12.5px] text-[#555555]">
          <span>
            Cəmi qiymət: <b className="text-[#1E1E1E]">${summary.totalRev.toLocaleString()}</b>
          </span>
          <span>
            Xalis mənfəət:{" "}
            <b className={summary.totalNet < 0 ? "text-red-700" : "text-emerald-700"}>
              ${summary.totalNet.toLocaleString()}
            </b>
          </span>
          <span>
            Qalıq borc:{" "}
            <b className={summary.totalDebt > 0 ? "text-amber-700" : "text-[#1E1E1E]"}>
              ${summary.totalDebt.toLocaleString()}
            </b>
          </span>
        </div>
      </div>

      {/* Trip Cards List */}
      {filteredTrips.length === 0 ? (
        <div className="uyol-card p-12 text-center space-y-3">
          <div className="text-[14px] font-bold text-[#1E1E1E]">Uyğun reys tapılmadı</div>
          <button
            type="button"
            onClick={loadDemoTestData}
            className="uyol-btn-primary px-4 py-2 text-[12px] font-bold cursor-pointer"
          >
            Test Məlumatları Yüklə
          </button>
        </div>
      ) : (
        <div className={viewMode === "sixt" ? "uyol-card divide-y divide-[#E8EAF2] overflow-hidden" : "space-y-3"}>
          {filteredTrips.map((trip) => {
            const done = getTripDoneCount(trip);
            const isClosed = done >= 9;
            const fin = getTripFinancials(trip);
            const legs = getTripLegs(trip);
            const isMultimodal = legs.length > 1;
            const tripComp = getCompanyById(trip.companyId);

            return (
              <div
                key={trip.id}
                onClick={() => openTripDetails(trip.id)}
                className={
                  viewMode === "sixt"
                    ? "px-3.5 py-2.5 hover:bg-[#FAFBFD] transition-colors cursor-pointer"
                    : `uyol-card p-4 space-y-2.5 transition-all cursor-pointer hover:border-[#1E1E1E] ${
                        isClosed ? "border-emerald-200 bg-emerald-50/15" : ""
                      }`
                }
              >
                {viewMode === "sixt" ? (
                  /* COMPACT ROW */
                  <div className="grid grid-cols-1 xl:grid-cols-[265px_1fr_130px] gap-3 items-center">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] font-mono text-[11px] font-extrabold">
                          {trip.id}
                        </span>
                        <span className="font-bold text-[12.5px] text-[#1E1E1E] truncate">{trip.client}</span>
                      </div>
                      <div className="text-[12px] font-semibold text-[#333333] truncate">
                        {trip.from} → {trip.to}
                      </div>
                      <div className="flex items-center gap-1 flex-wrap pt-0.5">
                        {legs.map((lg, i) => (
                          <span
                            key={lg.id}
                            className="px-1.5 py-0.5 rounded text-[9.5px] font-extrabold inline-flex items-center gap-1"
                            style={{ backgroundColor: lg.color, color: getContrastText(lg.color) }}
                            title={`${i + 1}. ${TRANSPORT_MODE_META[lg.mode].label} · ${lg.vehicle}`}
                          >
                            <ModeIcon mode={lg.mode} className="w-2.5 h-2.5" />
                            {TRANSPORT_MODE_META[lg.mode].short}
                          </span>
                        ))}
                      </div>
                    </div>

                    <UnifiedSingleRowTrack
                      trip={trip}
                      legs={legs}
                      compact
                      onSelectNode={(sel) => openTripDetails(trip.id, sel)}
                    />

                    <div className="flex xl:flex-col items-end justify-between gap-0.5 text-right text-[12px]">
                      <div className="font-extrabold text-[#1E1E1E] tabular-nums">
                        {fin.price.toLocaleString()} {fin.cur}
                      </div>
                      <div className={`font-bold tabular-nums ${fin.net < 0 ? "text-red-700" : "text-emerald-700"}`}>
                        +{fin.net.toLocaleString()} {fin.cur}
                      </div>
                      {fin.debt > 0.5 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                          Borc {fin.debt.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  /* WIDE CARD — Clean Header + Colored Vehicle Chips + 1-Row Track (Clicking anywhere opens Details!) */
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-[8px] bg-[#1E1E1E] text-[#DDF32C] font-mono text-[13px] font-extrabold">
                            {trip.id}
                          </span>
                          {companies.length > 1 && tripComp && (
                            <span
                              className="px-2 py-0.5 rounded-full text-[10.5px] font-extrabold bg-white border"
                              style={{ borderColor: tripComp.color, color: "#1E1E1E" }}
                              title={`Hüquqi şəxs: ${tripComp.name}`}
                            >
                              ● {tripComp.short_name || tripComp.code}
                            </span>
                          )}
                          {trip.isIntercompany && (
                            <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 border border-sky-200 text-[10px] font-extrabold">
                              Inter-company
                            </span>
                          )}
                          <span className="text-[15px] font-extrabold text-[#1E1E1E]">
                            {trip.client || "—"} <span className="text-[#94A3B8] font-normal mx-1">·</span> {trip.from} → {trip.to}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              isClosed
                                ? "bg-emerald-100 text-emerald-900"
                                : "bg-[#F5FBD1] text-[#1E1E1E] border border-[#DDF32C]"
                            }`}
                          >
                            {getTripStageLabel(trip)}
                          </span>
                          {trip.tirNo && (
                            <span className="px-2 py-0.5 rounded-full bg-[#F2F2F7] text-[#333333] text-[10.5px] font-mono font-bold">
                              TIR: {trip.tirNo}
                            </span>
                          )}
                        </div>

                        {/* Colored Vehicle Chips (1-click color dot to change color directly from list) */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                          <span className="text-[#64748B] mr-1">
                            {trip.cargo?.name || "Yük"}
                            {trip.cargo?.kg ? ` · ${(Number(trip.cargo.kg) / 1000).toFixed(1)}t` : ""}
                          </span>

                          {legs.map((lg, idx) => {
                            const popKey = `${trip.id}:${lg.id}`;
                            const popOpen = openColorKey === popKey;
                            const isLime = lg.color.toUpperCase() === "#DDF32C";
                            return (
                              <div key={lg.id} className="relative inline-flex items-center">
                                <div
                                  className="inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-full border bg-white text-[#1E1E1E] font-semibold"
                                  style={{ borderColor: isLime ? "#CBD5E1" : `${lg.color}99` }}
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenColorKey(popOpen ? null : popKey);
                                    }}
                                    title="Bu nəqliyyatın rəngini dəyişin"
                                    className="w-4 h-4 rounded-full border border-[#1E1E1E]/25 flex items-center justify-center cursor-pointer hover:scale-110 transition-transform shrink-0"
                                    style={{ backgroundColor: lg.color, color: getContrastText(lg.color) }}
                                  >
                                    <ModeIcon mode={lg.mode} className="w-2.5 h-2.5" />
                                  </button>
                                  <span className="font-bold">
                                    {isMultimodal ? `${idx + 1}. ` : ""}
                                    {TRANSPORT_MODE_META[lg.mode].short}
                                  </span>
                                  <span className="font-mono text-[10.5px] text-[#475569]">{lg.vehicle}</span>
                                </div>

                                {popOpen && (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="absolute left-0 top-full mt-1.5 z-40 bg-white rounded-[11px] border border-[#1E1E1E] shadow-xl p-2.5 w-[235px] space-y-1.5"
                                  >
                                    <div className="text-[10.5px] font-bold text-[#1E1E1E]">
                                      Rəng seçin ({TRANSPORT_MODE_META[lg.mode].short})
                                    </div>
                                    <ColorSwatchBar
                                      value={lg.color}
                                      compact
                                      onChange={(hex) => {
                                        setLegColor(trip.id, lg.id, hex);
                                        setOpenColorKey(null);
                                      }}
                                    />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Financials + Open Details Button */}
                      <div className="flex flex-wrap items-center gap-4">
                        <div className="flex items-center gap-4 text-right text-[12.5px]">
                          <div>
                            <div className="text-[10.5px] text-[#64748B]">Qiymət</div>
                            <div className="font-extrabold text-[#1E1E1E] tabular-nums">
                              {fin.price.toLocaleString()} {fin.cur}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10.5px] text-[#64748B]">Xalis</div>
                            <div
                              className={`font-extrabold tabular-nums ${
                                fin.net < 0 ? "text-red-700" : "text-emerald-700"
                              }`}
                            >
                              {fin.net.toLocaleString()} {fin.cur}
                            </div>
                          </div>
                          {fin.debt > 0.5 && (
                            <div>
                              <div className="text-[10.5px] text-[#64748B]">Borc</div>
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-extrabold text-[11px] tabular-nums">
                                {fin.debt.toLocaleString()} {fin.cur}
                              </span>
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openTripDetails(trip.id);
                          }}
                          className="px-3 py-1.5 rounded-[9px] bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[#1E1E1E] text-[11.5px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <span>Detallar</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* 1-ROW CONTINUOUS COLORED TRACK (Click any stage circle to jump straight to that stage in Details!) */}
                    <div className="pt-2 border-t border-[#ECECF2]">
                      <UnifiedSingleRowTrack
                        trip={trip}
                        legs={legs}
                        onSelectNode={(sel) => openTripDetails(trip.id, sel)}
                      />
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
