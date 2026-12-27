"use client";

import React, { useMemo, useState } from "react";
import {
  Anchor,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  DollarSign,
  Flag,
  GitBranch,
  LayoutGrid,
  List,
  Loader2,
  MapPin,
  Plane,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Ship,
  Sparkles,
  TrainFront,
  Trash2,
  Truck,
} from "lucide-react";
import {
  LEG_STATUS_META,
  TRANSPORT_MODE_META,
  UPDATE_STAGES,
  getTripDoneCount,
  getTripFinancials,
  getTripLegs,
  getTripStageLabel,
  type TransportLeg,
  type TransportMode,
  useUpdateRoadState,
} from "./useUpdateRoadState";

function ModeIcon({ mode, className = "w-3.5 h-3.5" }: { mode: TransportMode; className?: string }) {
  if (mode === "demiryol") return <TrainFront className={className} />;
  if (mode === "deniz") return <Ship className={className} />;
  if (mode === "bere") return <Anchor className={className} />;
  if (mode === "hava") return <Plane className={className} />;
  return <Truck className={className} />;
}

function fmtShortDate(d?: string): string {
  if (!d) return "—";
  const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}.${m[2]}`;
  return String(d).slice(0, 5);
}

const NEXT_LEG_STATUS: Record<TransportLeg["status"], TransportLeg["status"]> = {
  planned: "loaded",
  loaded: "in_transit",
  in_transit: "completed",
  completed: "completed",
};

/**
 * Unified Full-Width 9-Stage Horizontal Progress Spine
 * Identical rhythm & alignment on EVERY trip card (0, 1, 2, 3+ vehicle changes).
 */
function StageTrackBar({
  trip,
  legs,
  compact = false,
  selectedStageIdx,
  onSelectStage,
}: {
  trip: any;
  legs: TransportLeg[];
  compact?: boolean;
  selectedStageIdx?: number | null;
  onSelectStage: (stageIdx: number) => void;
}) {
  const tl =
    Array.isArray(trip?.tl) && trip.tl.length === 9
      ? trip.tl
      : UPDATE_STAGES.map((s) => ({ name: s.name, done: false, date: "", at: "" }));
  const doneCount = getTripDoneCount(trip);
  const isClosed = doneCount >= 9;
  const fin = getTripFinancials(trip);
  const completedLegs = legs.filter((l) => l.status === "completed").length;
  const isMulti = legs.length > 1;

  return (
    <div
      className="grid items-start w-full"
      style={{
        gridTemplateColumns: `repeat(9, minmax(${compact ? 46 : 64}px, 1fr))`,
      }}
    >
      {UPDATE_STAGES.map((meta, pos) => {
        const entry = tl[meta.idx] || {};
        const done = Boolean(entry.done);
        const isCurrent = !isClosed && meta.idx === doneCount;
        const isSelected = selectedStageIdx === meta.idx;
        const hasPendingAlert =
          (isCurrent && meta.idx === 7 && fin.debt > 0.5) ||
          (isCurrent && meta.idx === 5 && legs.some((l) => l.status === "in_transit"));

        const prevDone = pos > 0 ? Boolean((tl[pos - 1] || {}).done) : false;
        const nextDone = pos < 8 ? Boolean((tl[pos + 1] || {}).done) : false;

        const leftLineCls = isClosed
          ? "bg-emerald-600"
          : prevDone && (done || isCurrent)
            ? "bg-[#1E1E1E]"
            : "bg-[#E2E4EC]";
        const rightLineCls = isClosed
          ? "bg-emerald-600"
          : done && (nextDone || pos + 1 === doneCount)
            ? "bg-[#1E1E1E]"
            : "bg-[#E2E4EC]";

        const subLabel =
          meta.idx === 5 && isMulti && !compact
            ? `${completedLegs}/${legs.length} etap`
            : fmtShortDate(entry.date || entry.at);

        return (
          <button
            key={meta.idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectStage(meta.idx);
            }}
            title={`${meta.name} — ${meta.desc}`}
            className={`group relative flex flex-col items-center text-center cursor-pointer rounded-[8px] transition-colors ${
              compact ? "py-0.5 px-0.5" : "py-1 px-1"
            } ${isSelected ? "bg-[#F5FBD1]/85" : "hover:bg-[#F4F5FA]"}`}
          >
            {pos > 0 && (
              <span
                className={`absolute left-0 right-1/2 ${
                  compact ? "top-[13px] h-[2px]" : "top-[18px] h-[2.5px]"
                } ${leftLineCls}`}
              />
            )}
            {pos < 8 && (
              <span
                className={`absolute left-1/2 right-0 ${
                  compact ? "top-[13px] h-[2px]" : "top-[18px] h-[2.5px]"
                } ${rightLineCls}`}
              />
            )}

            {hasPendingAlert && (
              <span
                className={`absolute z-20 rounded-full bg-amber-500 text-white font-black flex items-center justify-center shadow ${
                  compact
                    ? "w-3.5 h-3.5 text-[9px] -top-0.5 right-[18%]"
                    : "w-4 h-4 text-[10px] top-0 right-[18%]"
                }`}
              >
                !
              </span>
            )}

            <span
              className={`relative z-10 rounded-full flex items-center justify-center font-extrabold border-2 transition-all ${
                compact ? "w-[22px] h-[22px] text-[10.5px]" : "w-[28px] h-[28px] text-[11.5px]"
              } ${
                isClosed
                  ? "bg-emerald-600 border-emerald-600 text-white"
                  : done
                    ? "bg-[#DDF32C] border-[#1E1E1E] text-[#1E1E1E]"
                    : isCurrent
                      ? "bg-[#DDF32C] border-[#1E1E1E] text-[#1E1E1E] ring-4 ring-[#DDF32C]/45"
                      : "bg-white border-[#D4D7E2] text-[#7A8194] group-hover:border-[#1E1E1E]"
              }`}
            >
              {done ? (
                <Check className={compact ? "w-3 h-3 stroke-[3]" : "w-3.5 h-3.5 stroke-[3]"} />
              ) : (
                meta.idx + 1
              )}
            </span>

            <span
              className={`mt-1 leading-tight truncate max-w-full ${
                compact ? "text-[10px] font-semibold" : "text-[11px] font-bold"
              } ${done || isCurrent ? "text-[#1E1E1E]" : "text-[#6B7280]"}`}
            >
              {meta.short}
            </span>

            <span
              className={`tabular-nums leading-none mt-0.5 ${
                compact ? "text-[9px]" : "text-[10px]"
              } ${meta.idx === 5 && isMulti && !compact ? "text-[#0284C7] font-bold" : "text-[#8A90A0]"}`}
            >
              {subLabel}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Horizontal Multimodal Journey Ribbon
 * Renders direct (1-leg) and multi-transfer (2, 3, 4+ legs) routes in ONE unified,
 * balanced horizontal flow:
 *   [Origin] ── [Leg 1 Card] ── (🔄 Hub #1) ── [Leg 2 Card] ── (🔄 Hub #2) ── [Leg 3 Card] ── [Destination]
 */
function HorizontalJourneyRibbon({
  trip,
  legs,
  isClosed,
  saving,
  onQuickAdvanceLeg,
  onOpenLegsTab,
}: {
  trip: any;
  legs: TransportLeg[];
  isClosed: boolean;
  saving: boolean;
  onQuickAdvanceLeg: (leg: TransportLeg) => void;
  onOpenLegsTab: () => void;
}) {
  const isMulti = legs.length > 1;

  if (!isMulti) {
    // Sleek single-line Direct Route Strip
    const lg = legs[0];
    const m = TRANSPORT_MODE_META[lg.mode];
    const stMeta = LEG_STATUS_META[lg.status];
    return (
      <div className="rounded-[12px] bg-[#F6F7FB] border border-[#E5E8F0] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
          {/* Origin */}
          <div className="inline-flex items-center gap-1.5 text-[12.5px] font-extrabold text-[#1E1E1E] shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#1E1E1E] ring-3 ring-[#DDF32C]" />
            <span>{lg.from}</span>
          </div>

          {/* Connecting line + vehicle pill */}
          <div className="flex items-center gap-2 flex-1 min-w-[220px]">
            <div className="h-[2px] flex-1 bg-gradient-to-r from-[#1E1E1E] to-[#CBD5E1] min-w-[18px]" />
            <div className="px-2.5 py-1 rounded-[9px] bg-white border border-[#DDE2EE] shadow-2xs inline-flex items-center gap-2 text-[11.5px] max-w-full">
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold inline-flex items-center gap-1 shrink-0 ${m.badgeCls}`}>
                <ModeIcon mode={lg.mode} className="w-3 h-3" />
                {m.short}
              </span>
              <span className="font-mono font-bold text-[#1E1E1E] truncate">{lg.vehicle}</span>
              {lg.driver && <span className="text-[#64748B] truncate hidden sm:inline">· {lg.driver}</span>}
              <span className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold border shrink-0 ${stMeta.pillCls}`}>
                {stMeta.label}
              </span>
            </div>
            <div className="h-[2px] flex-1 bg-gradient-to-r from-[#CBD5E1] to-[#1E1E1E] min-w-[18px]" />
          </div>

          {/* Destination */}
          <div className="inline-flex items-center gap-1.5 text-[12.5px] font-extrabold text-[#1E1E1E] shrink-0">
            <span>{lg.to}</span>
            <span className="w-5 h-5 rounded-full bg-[#1E1E1E] text-[#DDF32C] inline-flex items-center justify-center">
              <Flag className="w-2.5 h-2.5" />
            </span>
          </div>
        </div>

        {!isClosed && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenLegsTab();
            }}
            className="px-2.5 py-1 rounded-[8px] border border-dashed border-[#94A3B8] hover:border-[#1E1E1E] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[#475569] text-[10.5px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
            title="Yolda TIR dəyiş, qatara/gəmiyə/bərəyə/təyyarəyə ötür"
          >
            <Repeat className="w-3 h-3" /> Nəqliyyat dəyiş
          </button>
        )}
      </div>
    );
  }

  // MULTIMODAL HORIZONTAL JOURNEY RIBBON (1, 2, 3, 4+ Transfers — Clean, Balanced, Scannable!)
  return (
    <div className="rounded-[13px] bg-[#F6F7FB] border border-[#E2E6F0] p-3 space-y-2.5">
      {/* Subtle Top Meta Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-bold text-[#334155]">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[10.5px] font-extrabold">
            <GitBranch className="w-3 h-3" />
            {legs.length - 1} nəqliyyat dəyişimi · {legs.length} etap
          </span>
          <span className="text-[#64748B] hidden sm:inline">
            {trip.from} → {trip.to}
          </span>
        </div>

        {!isClosed && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenLegsTab();
            }}
            className="px-2.5 py-1 rounded-[8px] bg-white hover:bg-[#1E1E1E] hover:text-[#DDF32C] border border-[#D4DAE8] text-[#1E1E1E] text-[10.5px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3" /> Nəqliyyat dəyişimi əlavə et
          </button>
        )}
      </div>

      {/* Horizontal Scrollable Connected Chain of Legs + Transfer Hub Nodes */}
      <div className="overflow-x-auto pb-1">
        <div className="flex items-stretch gap-0 min-w-max">
          {/* Origin Anchor */}
          <div className="flex flex-col items-center justify-center pr-2.5 shrink-0">
            <span className="w-3 h-3 rounded-full bg-[#1E1E1E] ring-4 ring-[#DDF32C]" />
            <span className="text-[10.5px] font-extrabold text-[#1E1E1E] mt-1.5 max-w-[92px] truncate text-center" title={legs[0]?.from}>
              {legs[0]?.from}
            </span>
            <span className="text-[9px] text-[#64748B] font-semibold">Çıxış</span>
          </div>

          {legs.map((lg, idx) => {
            const m = TRANSPORT_MODE_META[lg.mode];
            const isDone = lg.status === "completed";
            const isActive = lg.status === "in_transit" || lg.status === "loaded";
            const isLast = idx === legs.length - 1;
            const nextLeg = !isLast ? legs[idx + 1] : null;
            const hubName = lg.transferHub || lg.to;

            const topBarCls = isDone
              ? "bg-emerald-600"
              : isActive
                ? "bg-[#DDF32C]"
                : "bg-[#CBD5E1]";

            const cardBorderCls = isDone
              ? "border-emerald-200 bg-white"
              : isActive
                ? "border-[#1E1E1E] bg-white shadow-sm"
                : "border-dashed border-[#CBD5E1] bg-white/75";

            return (
              <React.Fragment key={lg.id}>
                {/* Leg Segment Card */}
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenLegsTab();
                  }}
                  className={`relative rounded-[11px] border overflow-hidden w-[215px] shrink-0 flex flex-col justify-between transition-all cursor-pointer hover:border-[#1E1E1E] ${cardBorderCls}`}
                >
                  {/* Top status bar */}
                  <div className={`h-[3.5px] w-full ${topBarCls}`} />

                  <div className="p-2.5 space-y-1.5 flex-1 flex flex-col justify-between">
                    {/* Header: Mode + Status */}
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-[6px] text-[10px] font-extrabold inline-flex items-center gap-1 ${m.badgeCls}`}
                      >
                        <ModeIcon mode={lg.mode} className="w-3 h-3" />
                        <span>
                          {idx + 1}. {m.short}
                        </span>
                      </span>

                      <button
                        type="button"
                        disabled={saving || isDone}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!isDone) onQuickAdvanceLeg(lg);
                        }}
                        title={
                          isDone
                            ? "Bu etap tamamlanıb"
                            : `Klikləyin → «${LEG_STATUS_META[NEXT_LEG_STATUS[lg.status]].label}»`
                        }
                        className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold border inline-flex items-center gap-1 transition-all ${
                          isDone
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200 cursor-default"
                            : isActive
                              ? "bg-[#F5FBD1] text-[#1E1E1E] border-[#1E1E1E]/30 hover:bg-[#DDF32C] cursor-pointer"
                              : "bg-slate-50 text-slate-600 border-slate-200 hover:border-[#1E1E1E] cursor-pointer"
                        }`}
                      >
                        {isActive && <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />}
                        <span>{LEG_STATUS_META[lg.status].label}</span>
                      </button>
                    </div>

                    {/* Vehicle ID */}
                    <div className="text-[12px] font-mono font-extrabold text-[#1E1E1E] truncate" title={lg.vehicle}>
                      {lg.vehicle}
                    </div>

                    {/* Segment Route & Carrier/Dates */}
                    <div className="space-y-0.5 pt-0.5 border-t border-[#F1F3F8]">
                      <div className="text-[10.5px] font-semibold text-[#334155] truncate" title={`${lg.from} → ${lg.to}`}>
                        {lg.from} → {lg.to}
                      </div>
                      <div className="flex items-center justify-between gap-1 text-[10px] text-[#64748B]">
                        <span className="truncate">{lg.carrier || lg.driver || "—"}</span>
                        <span className="tabular-nums shrink-0 font-medium">
                          {fmtShortDate(lg.startDate)}
                          {lg.endDate ? `→${fmtShortDate(lg.endDate)}` : ""}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Transfer Hub Node between Leg idx and Leg idx+1 */}
                {!isLast && nextLeg && (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenLegsTab();
                    }}
                    title={`Yükötürmə #${idx + 1}: ${hubName} (${m.short} → ${TRANSPORT_MODE_META[nextLeg.mode].short})${
                      lg.transferReason ? ` — ${lg.transferReason}` : ""
                    }`}
                    className="flex flex-col items-center justify-center px-1.5 shrink-0 cursor-pointer group"
                  >
                    <div className="flex items-center">
                      <span
                        className={`w-3 h-[2px] ${
                          isDone ? "bg-emerald-600" : "bg-[#CBD5E1]"
                        }`}
                      />
                      <span
                        className={`w-7 h-7 rounded-full border-2 flex items-center justify-center transition-transform group-hover:scale-110 ${
                          isDone
                            ? "bg-amber-100 border-amber-500 text-amber-900"
                            : "bg-white border-[#1E1E1E] text-[#1E1E1E]"
                        }`}
                      >
                        <Repeat className="w-3.5 h-3.5" />
                      </span>
                      <span
                        className={`w-3 h-[2px] ${
                          nextLeg.status !== "planned" ? "bg-[#1E1E1E]" : "bg-[#CBD5E1]"
                        }`}
                      />
                    </div>
                    <span
                      className="text-[9.5px] font-extrabold text-[#1E1E1E] mt-1 max-w-[96px] truncate text-center"
                      title={hubName}
                    >
                      {hubName}
                    </span>
                    <span className="text-[8.5px] font-bold text-amber-800 bg-amber-50 px-1.5 rounded-full border border-amber-200 mt-0.5">
                      {m.short}→{TRANSPORT_MODE_META[nextLeg.mode].short}
                    </span>
                  </div>
                )}
              </React.Fragment>
            );
          })}

          {/* Destination Anchor */}
          <div className="flex flex-col items-center justify-center pl-2.5 shrink-0">
            <span
              className={`w-6 h-6 rounded-full inline-flex items-center justify-center ${
                isClosed ? "bg-emerald-600 text-white" : "bg-[#1E1E1E] text-[#DDF32C]"
              }`}
            >
              <Flag className="w-3 h-3" />
            </span>
            <span
              className="text-[10.5px] font-extrabold text-[#1E1E1E] mt-1 max-w-[92px] truncate text-center"
              title={legs[legs.length - 1]?.to}
            >
              {legs[legs.length - 1]?.to}
            </span>
            <span className="text-[9px] text-[#64748B] font-semibold">Təyinat</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   MAIN COMPONENT: UPDATE — REYSLƏRİ İDARƏ ETMƏK (Unified Journey + 9-Stage Spine)
   ============================================================================ */
export function UpdateMultimodalTripsView({
  onOpenNewTrip,
  onNotify,
}: {
  onOpenNewTrip: () => void;
  onNotify: (msg: string) => void;
}) {
  const { state, loading, saving, reload, persist, loadDemoTestData } = useUpdateRoadState(onNotify);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "pend" | "act" | "multi" | "debt" | "done">("all");
  const [viewMode, setViewMode] = useState<"genis" | "sixt">("genis");

  const [expandedTripId, setExpandedTripId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<"stages" | "legs" | "finance" | "events">("stages");
  const [focusedStageIdx, setFocusedStageIdx] = useState<number | null>(null);

  // Add Transfer / New Leg form state
  const [newLegMode, setNewLegMode] = useState<TransportMode>("avto");
  const [newLegHub, setNewLegHub] = useState("");
  const [newLegTo, setNewLegTo] = useState("");
  const [newLegVehicle, setNewLegVehicle] = useState("");
  const [newLegDriver, setNewLegDriver] = useState("");
  const [newLegCarrier, setNewLegCarrier] = useState("");
  const [newLegReason, setNewLegReason] = useState("Yolda nəqliyyat dəyişimi / yükötürmə");
  const [newLegStart, setNewLegStart] = useState(new Date().toISOString().slice(0, 10));
  const [newLegCost, setNewLegCost] = useState("");

  // Expense / Payment / Event form state
  const [expCat, setExpCat] = useState("Yükötürmə / Kran");
  const [expAmt, setExpAmt] = useState("");
  const [expNote, setExpNote] = useState("");
  const [payAmt, setPayAmt] = useState("");
  const [evType, setEvType] = useState("Sərhəd keçidi");
  const [evPlace, setEvPlace] = useState("");
  const [evNote, setEvNote] = useState("");

  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.trips.filter((t) => {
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
  }, [state.trips, search, statusFilter]);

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

  const openDrawer = (tripId: string, tab: "stages" | "legs" | "finance" | "events", stageIdx?: number) => {
    setExpandedTripId(tripId);
    setDrawerTab(tab);
    if (stageIdx !== undefined) setFocusedStageIdx(stageIdx);
    const t = state.trips.find((x) => x.id === tripId);
    if (t && tab === "legs") {
      setNewLegTo(t.to || "");
    }
  };

  const toggleStage = async (tripId: string, stageIdx: number) => {
    await persist(
      (prev) => ({
        ...prev,
        trips: prev.trips.map((t) => {
          if (t.id !== tripId) return t;
          const tl =
            Array.isArray(t.tl) && t.tl.length === 9
              ? t.tl.map((x: any) => ({ ...x }))
              : UPDATE_STAGES.map((s) => ({ name: s.name, done: false, date: "", at: "" }));
          const nextDone = !tl[stageIdx]?.done;
          const nowDate = new Date().toISOString().slice(0, 10);
          tl[stageIdx] = {
            ...tl[stageIdx],
            done: nextDone,
            date: nextDone ? tl[stageIdx]?.date || nowDate : "",
            at: nextDone ? `${nowDate} ${new Date().toTimeString().slice(0, 5)}` : "",
          };
          return { ...t, tl };
        }),
      }),
      `${tripId} — «${UPDATE_STAGES[stageIdx].name}» yeniləndi ✓`
    );
  };

  const advanceNextStage = async (tripId: string) => {
    const t = state.trips.find((x) => x.id === tripId);
    if (!t) return;
    const nextIdx = getTripDoneCount(t);
    if (nextIdx >= 9) return;
    await toggleStage(tripId, nextIdx);
  };

  const setLegStatus = async (tripId: string, legId: string, nextStatus: TransportLeg["status"]) => {
    await persist(
      (prev) => ({
        ...prev,
        trips: prev.trips.map((t) => {
          if (t.id !== tripId) return t;
          const legs = getTripLegs(t).map((lg) => (lg.id === legId ? { ...lg, status: nextStatus } : lg));
          return { ...t, legs };
        }),
      }),
      `${tripId} etap statusu «${LEG_STATUS_META[nextStatus].label}» edildi ✓`
    );
  };

  const handleAddTransferLeg = async (e: React.FormEvent, trip: any) => {
    e.preventDefault();
    const hub = newLegHub.trim();
    const vehicle = newLegVehicle.trim();
    if (!hub || !vehicle) {
      onNotify("Ötürmə məntəqəsini və yeni nəqliyyat nömrəsini yazın.");
      return;
    }

    const dest = newLegTo.trim() || trip.to || hub;
    const costNum = Number(newLegCost || 0);

    await persist(
      (prev) => ({
        ...prev,
        trips: prev.trips.map((t) => {
          if (t.id !== trip.id) return t;
          const curLegs = getTripLegs(t);
          const updatedLegs = curLegs.map((lg, i) => {
            if (i === curLegs.length - 1) {
              return {
                ...lg,
                to: hub,
                transferHub: hub,
                transferReason: newLegReason.trim() || "Yolda nəqliyyat dəyişimi",
                endDate: lg.endDate || newLegStart,
                status: lg.status === "planned" ? ("completed" as const) : lg.status,
              };
            }
            return lg;
          });

          const appended: TransportLeg = {
            id: `leg-${trip.id}-${Date.now()}`,
            seq: updatedLegs.length + 1,
            mode: newLegMode,
            from: hub,
            to: dest,
            vehicle,
            driver: newLegDriver.trim(),
            carrier: newLegCarrier.trim() || "UYOL Partner",
            status: "in_transit",
            startDate: newLegStart,
            endDate: "",
            transferHub: "",
            transferReason: "",
            note: `${TRANSPORT_MODE_META[newLegMode].label} ilə davam edir`,
          };
          const finalLegs = [...updatedLegs, appended];

          const nextVeh = finalLegs.map((lg) => ({
            truck: lg.vehicle,
            trailer: "",
            driver: lg.driver,
            carrier: lg.carrier,
          }));

          const nextExp = [...(t.exp || [])];
          if (costNum > 0) {
            nextExp.push({
              id: `exp-tr-${Date.now()}`,
              date: newLegStart,
              cat: "Yükötürmə / Etap xərci",
              amt: costNum,
              cur: t.cur || "USD",
              note: `Etap ${finalLegs.length} (${TRANSPORT_MODE_META[newLegMode].short}: ${hub} → ${dest})`,
            });
          }

          const nextEv = [
            ...(t.ev || []),
            {
              date: newLegStart,
              time: new Date().toTimeString().slice(0, 5),
              type: "Nəqliyyat dəyişimi",
              place: hub,
              note: `${updatedLegs[updatedLegs.length - 1].vehicle} → ${vehicle} (${TRANSPORT_MODE_META[newLegMode].short})`,
            },
          ];

          return {
            ...t,
            legs: finalLegs,
            veh: nextVeh,
            exp: nextExp,
            ev: nextEv,
          };
        }),
      }),
      `${trip.id} reysinə yeni nəqliyyat dəyişimi əlavə edildi (${hub} · ${TRANSPORT_MODE_META[newLegMode].short}) ✓`
    );

    setNewLegHub("");
    setNewLegVehicle("");
    setNewLegDriver("");
    setNewLegCarrier("");
    setNewLegCost("");
  };

  const removeLeg = async (trip: any, legId: string) => {
    const legs = getTripLegs(trip);
    if (legs.length <= 1) {
      onNotify("Reysdə ən azı 1 nəqliyyat etapı olmalıdır.");
      return;
    }
    await persist(
      (prev) => ({
        ...prev,
        trips: prev.trips.map((t) => {
          if (t.id !== trip.id) return t;
          const remaining = getTripLegs(t)
            .filter((l) => l.id !== legId)
            .map((l, idx) => ({ ...l, seq: idx + 1 }));
          return {
            ...t,
            legs: remaining,
            veh: remaining.map((l) => ({ truck: l.vehicle, trailer: "", driver: l.driver, carrier: l.carrier })),
          };
        }),
      }),
      "Nəqliyyat etapı silindi."
    );
  };

  const addTripExpense = async (e: React.FormEvent, trip: any) => {
    e.preventDefault();
    if (!expAmt) return;
    const item = {
      id: `exp-${Date.now()}`,
      cat: expCat,
      amt: Number(expAmt),
      cur: trip.cur || "USD",
      note: expNote.trim(),
      date: new Date().toISOString().slice(0, 10),
    };
    await persist(
      (prev) => ({
        ...prev,
        trips: prev.trips.map((t) => (t.id === trip.id ? { ...t, exp: [...(t.exp || []), item] } : t)),
      }),
      `${trip.id} reysinə ${expAmt} ${item.cur} xərc əlavə edildi ✓`
    );
    setExpAmt("");
    setExpNote("");
  };

  const addTripPayment = async (e: React.FormEvent, trip: any) => {
    e.preventDefault();
    if (!payAmt) return;
    const item = {
      id: `pay-${Date.now()}`,
      dir: "in",
      amt: Number(payAmt),
      cur: trip.cur || "USD",
      date: new Date().toISOString().slice(0, 10),
    };
    await persist(
      (prev) => ({
        ...prev,
        trips: prev.trips.map((t) => (t.id === trip.id ? { ...t, pay: [...(t.pay || []), item] } : t)),
      }),
      `${trip.id} üzrə ${payAmt} ${item.cur} ödəniş qeydə alındı ✓`
    );
    setPayAmt("");
  };

  const addTripEvent = async (e: React.FormEvent, trip: any) => {
    e.preventDefault();
    if (!evPlace.trim()) return;
    const item = {
      date: new Date().toISOString().slice(0, 10),
      time: new Date().toTimeString().slice(0, 5),
      type: evType,
      place: evPlace.trim(),
      note: evNote.trim(),
    };
    await persist(
      (prev) => ({
        ...prev,
        trips: prev.trips.map((t) => (t.id === trip.id ? { ...t, ev: [...(t.ev || []), item] } : t)),
      }),
      `${trip.id} yol hadisəsi qeydə alındı ✓`
    );
    setEvPlace("");
    setEvNote("");
  };

  const deleteTrip = async (tripId: string) => {
    if (!window.confirm(`«${tripId}» reysini silmək istəyirsiniz?`)) return;
    await persist(
      (prev) => ({ ...prev, trips: prev.trips.filter((t) => t.id !== tripId) }),
      `${tripId} silindi.`
    );
    if (expandedTripId === tripId) setExpandedTripId(null);
  };

  return (
    <div className="space-y-4">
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
              Vahid marşrut zənciri + 9-mərhələli xətt · İstənilən reysdə limitsiz nəqliyyat dəyişimi (TIR · Qatar · Gəmi · Bərə · Hava)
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

      {/* Trip Cards */}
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
        <div className={viewMode === "sixt" ? "uyol-card divide-y divide-[#E8EAF2] overflow-hidden" : "space-y-3.5"}>
          {filteredTrips.map((trip) => {
            const done = getTripDoneCount(trip);
            const isClosed = done >= 9;
            const fin = getTripFinancials(trip);
            const legs = getTripLegs(trip);
            const isMultimodal = legs.length > 1;
            const isExpanded = expandedTripId === trip.id;
            const tl =
              Array.isArray(trip.tl) && trip.tl.length === 9
                ? trip.tl
                : UPDATE_STAGES.map((s) => ({ name: s.name, done: false, date: "", at: "" }));

            return (
              <div
                key={trip.id}
                className={
                  viewMode === "sixt"
                    ? `px-3.5 py-2.5 hover:bg-[#FAFBFD] transition-colors ${isExpanded ? "bg-[#FAFBFD]" : ""}`
                    : `uyol-card p-4 space-y-3 transition-all ${
                        isClosed ? "border-emerald-200 bg-emerald-50/15" : ""
                      } ${isExpanded ? "ring-2 ring-[#1E1E1E]" : ""}`
                }
              >
                {viewMode === "sixt" ? (
                  /* COMPACT ROW — Identical 3-Column Rhythm for BOTH Direct & Multimodal */
                  <div className="grid grid-cols-1 xl:grid-cols-[290px_1fr_135px] gap-3 items-center">
                    <div
                      onClick={() => setExpandedTripId(isExpanded ? null : trip.id)}
                      className="min-w-0 cursor-pointer space-y-1"
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] font-mono text-[11px] font-extrabold">
                          {trip.id}
                        </span>
                        <span className="font-bold text-[12.5px] text-[#1E1E1E] truncate">{trip.client}</span>
                      </div>
                      <div className="text-[12px] font-semibold text-[#333333] truncate">
                        {trip.from} → {trip.to}
                      </div>
                      <div className="flex items-center gap-1 flex-wrap">
                        {legs.map((lg, i) => (
                          <React.Fragment key={lg.id}>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold inline-flex items-center gap-0.5 ${
                                lg.status === "completed"
                                  ? "bg-emerald-100 text-emerald-900"
                                  : lg.status === "in_transit"
                                    ? TRANSPORT_MODE_META[lg.mode].badgeCls
                                    : "bg-[#EEF0F6] text-[#475569]"
                              }`}
                            >
                              <ModeIcon mode={lg.mode} className="w-2.5 h-2.5" />
                              {TRANSPORT_MODE_META[lg.mode].short}
                            </span>
                            {i < legs.length - 1 && <ArrowRight className="w-2.5 h-2.5 text-[#94A3B8]" />}
                          </React.Fragment>
                        ))}
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <StageTrackBar
                        trip={trip}
                        legs={legs}
                        compact
                        selectedStageIdx={isExpanded ? focusedStageIdx : null}
                        onSelectStage={(sIdx) => openDrawer(trip.id, "stages", sIdx)}
                      />
                    </div>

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
                  /* WIDE CARD — Clean 3-Layer Unified Design: Header -> Horizontal Journey Ribbon -> Unified 9-Stage Spine */
                  <>
                    {/* Layer 1: Clean Card Header */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedTripId(isExpanded ? null : trip.id)}
                            className="px-2.5 py-0.5 rounded-[8px] bg-[#1E1E1E] text-[#DDF32C] font-mono text-[13px] font-extrabold cursor-pointer"
                          >
                            {trip.id}
                          </button>
                          <span className="text-[15px] font-extrabold text-[#1E1E1E]">{trip.client || "—"}</span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              isClosed
                                ? "bg-emerald-100 text-emerald-900"
                                : "bg-[#F5FBD1] text-[#1E1E1E] border border-[#DDF32C]"
                            }`}
                          >
                            {getTripStageLabel(trip)} ({done}/9)
                          </span>
                          {trip.tirNo && (
                            <span className="px-2 py-0.5 rounded-full bg-[#F2F2F7] text-[#333333] text-[10.5px] font-mono font-bold">
                              TIR: {trip.tirNo}
                            </span>
                          )}
                        </div>

                        <div className="text-[12px] text-[#555555] flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                          <span className="font-semibold text-[#1E1E1E]">{trip.cargo?.name || "Yük"}</span>
                          {trip.cargo?.kg ? <span>· {(Number(trip.cargo.kg) / 1000).toFixed(1)} t</span> : null}
                          {trip.cargo?.m3 ? <span>· {trip.cargo.m3} m³</span> : null}
                          {trip.mgr && <span className="text-[#64748B]">· Menecer: {trip.mgr}</span>}
                          {isMultimodal && (
                            <span className="text-[#0284C7] font-semibold">
                              · {legs.map((l) => TRANSPORT_MODE_META[l.mode].short).join(" → ")}
                            </span>
                          )}
                        </div>
                      </div>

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
                          onClick={() => setExpandedTripId(isExpanded ? null : trip.id)}
                          className="px-3 py-1.5 rounded-[9px] border border-[#E2E5EE] bg-white hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[#1E1E1E] text-[11.5px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <span>{isExpanded ? "Bağla" : "İdarə et"}</span>
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    {/* Layer 2: Unified Horizontal Journey Ribbon (Direct OR 1, 2, 3+ Vehicle Changes!) */}
                    <HorizontalJourneyRibbon
                      trip={trip}
                      legs={legs}
                      isClosed={isClosed}
                      saving={saving}
                      onQuickAdvanceLeg={(lg) => setLegStatus(trip.id, lg.id, NEXT_LEG_STATUS[lg.status])}
                      onOpenLegsTab={() => openDrawer(trip.id, "legs")}
                    />

                    {/* Layer 3: Unified Full-Width 9-Stage Progress Spine (Consistent on ALL cards!) */}
                    <div className="pt-2 border-t border-[#ECECF2] overflow-x-auto">
                      <StageTrackBar
                        trip={trip}
                        legs={legs}
                        selectedStageIdx={isExpanded ? focusedStageIdx : null}
                        onSelectStage={(sIdx) => openDrawer(trip.id, "stages", sIdx)}
                      />
                    </div>
                  </>
                )}

                {/* ==============================================================
                    EXPANDED INLINE WORKBENCH (Stages | Multimodal Chain | Finance | Events)
                   ============================================================== */}
                {isExpanded && (
                  <div className="mt-3 pt-3 border-t-2 border-[#1E1E1E] space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ["stages", "1. Mərhələlər (9 Addım)"],
                            ["legs", `2. Nəqliyyat Zənciri (${legs.length} etap)`],
                            ["finance", `3. Xərclər & Ödənişlər (${(trip.exp || []).length})`],
                            ["events", `4. Yol Hadisələri (${(trip.ev || []).length})`],
                          ] as const
                        ).map(([tid, tlbl]) => (
                          <button
                            key={tid}
                            type="button"
                            onClick={() => setDrawerTab(tid)}
                            className={`px-3 py-1.5 rounded-[9px] text-[12px] font-bold cursor-pointer transition-colors ${
                              drawerTab === tid
                                ? "bg-[#1E1E1E] text-[#DDF32C]"
                                : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E4E6EE]"
                            }`}
                          >
                            {tlbl}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        {!isClosed && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => advanceNextStage(trip.id)}
                            className="uyol-btn-primary px-3.5 py-1.5 text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>«{UPDATE_STAGES[done]?.short}» Oldu ✓</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteTrip(trip.id)}
                          className="p-1.5 rounded-[8px] bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer"
                          title="Reysi sil"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* TAB 1: 9 STAGES */}
                    {drawerTab === "stages" && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {UPDATE_STAGES.map((st) => {
                          const entry = tl[st.idx] || {};
                          const isD = Boolean(entry.done);
                          const isFoc = focusedStageIdx === st.idx;
                          return (
                            <button
                              key={st.idx}
                              type="button"
                              disabled={saving}
                              onClick={() => toggleStage(trip.id, st.idx)}
                              className={`p-3 rounded-[10px] border text-left transition-all cursor-pointer ${
                                isD
                                  ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                                  : isFoc
                                    ? "bg-[#F5FBD1] border-[#1E1E1E] text-[#1E1E1E]"
                                    : "bg-white border-[#E4E6EE] hover:border-[#1E1E1E]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[12.5px] font-bold">{st.name}</span>
                                {isD && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                              </div>
                              <div className="text-[11px] opacity-75 mt-0.5">{entry.date || st.desc}</div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* TAB 2: MULTIMODAL LEGS & ADD NEW VEHICLE TRANSFER */}
                    {drawerTab === "legs" && (
                      <div className="space-y-4">
                        <div className="space-y-2">
                          {legs.map((lg, i) => (
                            <div
                              key={lg.id}
                              className="p-3 rounded-[10px] border border-[#E2E5EE] bg-white flex flex-wrap items-center justify-between gap-2 text-[12px]"
                            >
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span
                                  className={`px-2 py-0.5 rounded font-bold inline-flex items-center gap-1 ${TRANSPORT_MODE_META[lg.mode].badgeCls}`}
                                >
                                  <ModeIcon mode={lg.mode} className="w-3 h-3" />
                                  Etap {i + 1} · {TRANSPORT_MODE_META[lg.mode].label}
                                </span>
                                <span className="font-bold text-[#1E1E1E]">
                                  {lg.from} → {lg.to}
                                </span>
                                <span className="font-mono text-[#334155] bg-[#F4F5FA] px-2 py-0.5 rounded">
                                  {lg.vehicle}
                                </span>
                                <span className="text-[#64748B]">
                                  {[lg.driver, lg.carrier].filter(Boolean).join(" · ")}
                                </span>
                                {lg.transferHub && i < legs.length - 1 && (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 text-[10.5px] font-semibold">
                                    🔄 {lg.transferHub}
                                    {lg.transferReason ? ` · ${lg.transferReason}` : ""}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                {(
                                  [
                                    ["planned", "Plan"],
                                    ["loaded", "Yükləndi"],
                                    ["in_transit", "Yolda"],
                                    ["completed", "Təhvil ✓"],
                                  ] as const
                                ).map(([sk, slbl]) => (
                                  <button
                                    key={sk}
                                    type="button"
                                    disabled={saving}
                                    onClick={() => setLegStatus(trip.id, lg.id, sk)}
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer ${
                                      lg.status === sk
                                        ? sk === "completed"
                                          ? "bg-emerald-600 border-emerald-600 text-white"
                                          : "bg-[#1E1E1E] border-[#1E1E1E] text-[#DDF32C]"
                                        : "bg-white border-[#D8DCE6] text-[#64748B] hover:border-[#1E1E1E]"
                                    }`}
                                  >
                                    {slbl}
                                  </button>
                                ))}
                                {legs.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeLeg(trip, lg.id)}
                                    className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer ml-1"
                                    title="Etapı sil"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        <form
                          onSubmit={(e) => handleAddTransferLeg(e, trip)}
                          className="p-4 rounded-[12px] bg-[#F6F7FB] border border-[#DDE1EE] space-y-3 text-[12px]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="font-extrabold text-[13.5px] text-[#1E1E1E] inline-flex items-center gap-1.5">
                              <Repeat className="w-4 h-4 text-[#0284C7]" />
                              <span>+ Yeni Nəqliyyat Dəyişimi / Etap Əlavə Et</span>
                            </div>
                            <span className="text-[11px] text-[#64748B]">
                              Son etap ({legs[legs.length - 1]?.vehicle}) ötürmə məntəqəsində bağlanıb yeni nəqliyyata ötürüləcək
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {(Object.keys(TRANSPORT_MODE_META) as TransportMode[]).map((mk) => (
                              <button
                                key={mk}
                                type="button"
                                onClick={() => setNewLegMode(mk)}
                                className={`px-3 py-1.5 rounded-[9px] text-[11.5px] font-bold inline-flex items-center gap-1.5 border cursor-pointer transition-all ${
                                  newLegMode === mk
                                    ? `${TRANSPORT_MODE_META[mk].badgeCls} border-transparent shadow-xs`
                                    : "bg-white border-[#D8DCE6] text-[#333333] hover:border-[#1E1E1E]"
                                }`}
                              >
                                <ModeIcon mode={mk} className="w-3.5 h-3.5" />
                                {TRANSPORT_MODE_META[mk].label}
                              </button>
                            ))}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                            <div>
                              <label className="block text-[10.5px] font-bold text-[#555555] mb-1">
                                Ötürmə Məntəqəsi / Terminal *
                              </label>
                              <input
                                value={newLegHub}
                                onChange={(e) => setNewLegHub(e.target.value)}
                                placeholder="məs: Poti Limanı, Sarp, Bakı-Keşlə"
                                required
                                className="uyol-input w-full px-2.5 py-1.5 bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-bold text-[#555555] mb-1">
                                Yeni Etapın Təyinatı
                              </label>
                              <input
                                value={newLegTo}
                                onChange={(e) => setNewLegTo(e.target.value)}
                                placeholder={trip.to || "Son ünvan"}
                                className="uyol-input w-full px-2.5 py-1.5 bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-bold text-[#555555] mb-1">
                                Yeni Nəqliyyat / Vaqon / Gəmi № *
                              </label>
                              <input
                                value={newLegVehicle}
                                onChange={(e) => setNewLegVehicle(e.target.value)}
                                placeholder={TRANSPORT_MODE_META[newLegMode].vehiclePlaceholder}
                                list="upd-fleet-plates"
                                required
                                className="uyol-input w-full px-2.5 py-1.5 bg-white font-mono"
                              />
                              <datalist id="upd-fleet-plates">
                                {state.trucks.map((v) => (
                                  <option key={v.plate} value={`${v.plate}${v.trailer ? ` / ${v.trailer}` : ""}`} />
                                ))}
                              </datalist>
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-bold text-[#555555] mb-1">
                                Sürücü / Daşıyıcı
                              </label>
                              <input
                                value={newLegDriver}
                                onChange={(e) => setNewLegDriver(e.target.value)}
                                placeholder="məs: ADY Express / Murat Kaya"
                                className="uyol-input w-full px-2.5 py-1.5 bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-bold text-[#555555] mb-1">
                                Daşıyıcı Şirkət
                              </label>
                              <input
                                value={newLegCarrier}
                                onChange={(e) => setNewLegCarrier(e.target.value)}
                                placeholder="məs: Maersk / ADY / Anadolu Trans"
                                className="uyol-input w-full px-2.5 py-1.5 bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-bold text-[#555555] mb-1">
                                Dəyişim Səbəbi
                              </label>
                              <input
                                value={newLegReason}
                                onChange={(e) => setNewLegReason(e.target.value)}
                                placeholder="Gəmidən qatara yüklənmə, təmir..."
                                className="uyol-input w-full px-2.5 py-1.5 bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-bold text-[#555555] mb-1">
                                Ötürmə Tarixi
                              </label>
                              <input
                                type="date"
                                value={newLegStart}
                                onChange={(e) => setNewLegStart(e.target.value)}
                                className="uyol-input w-full px-2.5 py-1.5 bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-bold text-[#555555] mb-1">
                                Etap / Kran Xərci ({trip.cur || "USD"}, opsional)
                              </label>
                              <input
                                type="number"
                                step="any"
                                value={newLegCost}
                                onChange={(e) => setNewLegCost(e.target.value)}
                                placeholder="0"
                                className="uyol-input w-full px-2.5 py-1.5 bg-white"
                              />
                            </div>
                          </div>

                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={saving}
                              className="uyol-btn-primary px-5 py-2 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Repeat className="w-4 h-4" /> Nəqliyyat Dəyişimini Qeydə Al
                            </button>
                          </div>
                        </form>
                      </div>
                    )}

                    {/* TAB 3: EXPENSES & PAYMENTS */}
                    {drawerTab === "finance" && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
                        <div className="p-3.5 rounded-[11px] bg-[#F6F7FB] space-y-2.5">
                          <div className="font-bold text-[#1E1E1E]">Reys Xərcləri ({(trip.exp || []).length})</div>
                          {(trip.exp || []).length > 0 && (
                            <div className="space-y-1 max-h-[160px] overflow-y-auto">
                              {(trip.exp || []).map((ex: any) => (
                                <div
                                  key={ex.id}
                                  className="px-2.5 py-1.5 rounded bg-white border border-[#E4E7F0] flex items-center justify-between gap-2"
                                >
                                  <span className="truncate">
                                    <b>{ex.cat}</b> {ex.note ? `· ${ex.note}` : ""}
                                  </span>
                                  <span className="font-bold text-amber-800 shrink-0">
                                    {ex.amt} {ex.cur || fin.cur}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                          <form onSubmit={(e) => addTripExpense(e, trip)} className="space-y-2 pt-1">
                            <div className="grid grid-cols-2 gap-2">
                              <select value={expCat} onChange={(e) => setExpCat(e.target.value)} className="uyol-input px-2.5 py-1.5 bg-white">
                                <option value="Yükötürmə / Kran">Yükötürmə / Kran</option>
                                <option value="Yanacaq">Yanacaq</option>
                                <option value="Dəniz fraxtı">Dəniz fraxtı</option>
                                <option value="Dəmiryolu tarifi">Dəmiryolu tarifi</option>
                                <option value="Bərə keçidi">Bərə keçidi</option>
                                <option value="Yol rüsumu">Yol rüsumu</option>
                                <option value="Gömrük / Sərhəd">Gömrük / Sərhəd</option>
                                <option value="Daşıyıcı haqqı">Daşıyıcı haqqı</option>
                              </select>
                              <input
                                type="number"
                                step="any"
                                required
                                value={expAmt}
                                onChange={(e) => setExpAmt(e.target.value)}
                                placeholder={`Məbləğ (${fin.cur})`}
                                className="uyol-input px-2.5 py-1.5 bg-white"
                              />
                            </div>
                            <div className="flex gap-2">
                              <input
                                value={expNote}
                                onChange={(e) => setExpNote(e.target.value)}
                                placeholder="Qeyd..."
                                className="uyol-input flex-1 px-2.5 py-1.5 bg-white"
                              />
                              <button type="submit" className="uyol-btn-primary px-3.5 py-1.5 font-bold cursor-pointer">
                                + Xərc
                              </button>
                            </div>
                          </form>
                        </div>

                        <div className="p-3.5 rounded-[11px] bg-[#F6F7FB] space-y-2.5">
                          <div className="font-bold text-[#1E1E1E] inline-flex items-center gap-1">
                            <DollarSign className="w-3.5 h-3.5 text-emerald-600" /> Müştəri Ödənişləri ({fin.paidIn} / {fin.price} {fin.cur})
                          </div>
                          {(trip.pay || []).length > 0 && (
                            <div className="space-y-1 max-h-[160px] overflow-y-auto">
                              {(trip.pay || []).map((py: any) => (
                                <div
                                  key={py.id}
                                  className="px-2.5 py-1.5 rounded bg-white border border-[#E4E7F0] flex items-center justify-between gap-2"
                                >
                                  <span>
                                    {py.date || "—"} · {py.note || "Ödəniş"}
                                  </span>
                                  <span className="font-bold text-emerald-700">
                                    +{py.amt} {py.cur || fin.cur}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                          <form onSubmit={(e) => addTripPayment(e, trip)} className="flex gap-2 pt-1">
                            <input
                              type="number"
                              step="any"
                              required
                              value={payAmt}
                              onChange={(e) => setPayAmt(e.target.value)}
                              placeholder={`Ödənilən məbləğ (${fin.cur})`}
                              className="uyol-input flex-1 px-2.5 py-1.5 bg-white"
                            />
                            <button type="submit" className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
                              + Ödəniş
                            </button>
                          </form>
                        </div>
                      </div>
                    )}

                    {/* TAB 4: ROAD EVENTS */}
                    {drawerTab === "events" && (
                      <div className="space-y-3 text-[12px]">
                        {(trip.ev || []).length === 0 ? (
                          <div className="text-[#64748B]">Hələ yol hadisəsi qeydə alınmayıb.</div>
                        ) : (
                          <div className="space-y-1.5">
                            {(trip.ev || []).map((ev: any, idx: number) => (
                              <div
                                key={idx}
                                className="p-2.5 rounded-[9px] bg-[#F8F9FC] border border-[#E4E7F0] flex items-center justify-between gap-2"
                              >
                                <div>
                                  <span className="font-bold text-[#1E1E1E]">{ev.type}</span> ·{" "}
                                  <span className="inline-flex items-center gap-0.5 font-semibold">
                                    <MapPin className="w-3 h-3 text-[#0284C7]" /> {ev.place}
                                  </span>
                                  {ev.note && <div className="text-[11px] text-[#555555]">{ev.note}</div>}
                                </div>
                                <span className="text-[11px] text-[#64748B] tabular-nums shrink-0">
                                  {ev.date} {ev.time}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        <form
                          onSubmit={(e) => addTripEvent(e, trip)}
                          className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded-[10px] bg-[#F6F7FB]"
                        >
                          <select value={evType} onChange={(e) => setEvType(e.target.value)} className="uyol-input px-2.5 py-1.5 bg-white">
                            <option value="Sərhəd keçidi">Sərhəd keçidi</option>
                            <option value="Nəqliyyat dəyişimi">Nəqliyyat dəyişimi</option>
                            <option value="Gömrük yoxlaması">Gömrük yoxlaması</option>
                            <option value="Bərə / Liman">Bərə / Liman</option>
                            <option value="Gecikmə">Gecikmə</option>
                            <option value="Yolda təmir">Yolda təmir</option>
                          </select>
                          <input value={evPlace} onChange={(e) => setEvPlace(e.target.value)} placeholder="Yer *" required className="uyol-input px-2.5 py-1.5 bg-white" />
                          <input value={evNote} onChange={(e) => setEvNote(e.target.value)} placeholder="Qeyd..." className="uyol-input px-2.5 py-1.5 bg-white" />
                          <button type="submit" className="uyol-btn-primary px-3 py-1.5 font-bold cursor-pointer">
                            + Hadisə Əlavə Et
                          </button>
                        </form>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
