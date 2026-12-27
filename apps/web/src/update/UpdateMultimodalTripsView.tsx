"use client";

import React, { useMemo, useState } from "react";
import {
  Anchor,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  DollarSign,
  GitBranch,
  LayoutGrid,
  List,
  Loader2,
  MapPin,
  Palette,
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
  LEG_COLOR_PALETTE,
  LEG_STATUS_META,
  MODE_TRANSIT_LABEL,
  TRANSPORT_MODE_META,
  UPDATE_STAGES,
  getContrastText,
  getTripDoneCount,
  getTripFinancials,
  getTripLegs,
  getTripStageLabel,
  pickNextLegColor,
  syncTripTlFromLegs,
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

function shortCity(str?: string): string {
  if (!str) return "—";
  return str.replace(/\s*\([^)]*\)\s*/g, "").split(" ")[0].slice(0, 12);
}

/**
 * Reusable Inline Color Picker Swatches (8 curated high-contrast colors + custom HTML color input)
 */
function ColorSwatchBar({
  value,
  onChange,
  compact = false,
}: {
  value: string;
  onChange: (hex: string) => void;
  compact?: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {LEG_COLOR_PALETTE.map((c) => {
        const active = value.toUpperCase() === c.hex.toUpperCase();
        return (
          <button
            key={c.hex}
            type="button"
            title={c.name}
            onClick={(e) => {
              e.stopPropagation();
              onChange(c.hex);
            }}
            className={`rounded-full border-2 transition-transform cursor-pointer flex items-center justify-center ${
              compact ? "w-5 h-5" : "w-6 h-6"
            } ${active ? "scale-110 border-[#1E1E1E] ring-2 ring-[#1E1E1E]/25" : "border-white shadow-xs hover:scale-110"}`}
            style={{ backgroundColor: c.hex }}
          >
            {active && <Check className="w-3 h-3 stroke-[3]" style={{ color: getContrastText(c.hex) }} />}
          </button>
        );
      })}
      <label
        title="İstədiyiniz xüsusi rəngi seçin"
        onClick={(e) => e.stopPropagation()}
        className={`rounded-full border border-dashed border-[#94A3B8] hover:border-[#1E1E1E] flex items-center justify-center cursor-pointer bg-white overflow-hidden relative ${
          compact ? "w-5 h-5" : "w-6 h-6"
        }`}
      >
        <Palette className="w-3 h-3 text-[#475569]" />
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="opacity-0 absolute inset-0 cursor-pointer w-full h-full"
        />
      </label>
    </div>
  );
}

interface SingleRowNode {
  key: string;
  num: number;
  label: string;
  sub: string;
  tooltip: string;
  done: boolean;
  isCurrent: boolean;
  hasAlert?: boolean;
  /** Distinct hex color for transport leg nodes; undefined for shared prep/closure nodes */
  legColor?: string;
  legIdx?: number;
  isFirstOfLeg?: boolean;
  isLastOfLeg?: boolean;
  onClick: () => void;
}

/**
 * UNIFIED 1-ROW HORIZONTAL TRACK (Variant A: 3 colored nodes per vehicle)
 * - 0 transfers (1 vehicle): 4 prep + 3 leg + 2 closure = 9 nodes on 1 line
 * - 1 transfer (2 vehicles): 4 prep + 3 (color 1) + 3 (color 2) + 2 closure = 12 nodes on 1 line
 * - 2 transfers (3 vehicles): 4 prep + 3 + 3 + 3 + 2 = 15 nodes on 1 line
 * - N transfers: always ONE clean horizontal row with distinct user-chosen colors per vehicle!
 */
function UnifiedSingleRowTrack({
  trip,
  legs,
  compact = false,
  onSelectStage,
  onClickLegStep,
}: {
  trip: any;
  legs: TransportLeg[];
  compact?: boolean;
  onSelectStage: (stageIdx: number) => void;
  onClickLegStep: (leg: TransportLeg, targetStatus: TransportLeg["status"]) => void;
}) {
  const tl =
    Array.isArray(trip?.tl) && trip.tl.length === 9
      ? trip.tl
      : UPDATE_STAGES.map((s) => ({ name: s.name, done: false, date: "", at: "" }));
  const doneCount = getTripDoneCount(trip);
  const isClosed = doneCount >= 9;
  const fin = getTripFinancials(trip);
  const isMulti = legs.length > 1;

  const nodes: SingleRowNode[] = [];
  let seq = 1;

  // 1. Shared Prep Stages (0..3: Sifariş, Maşın, Qiymət, Sənədlər)
  for (let i = 0; i < 4; i++) {
    const meta = UPDATE_STAGES[i];
    const entry = tl[i] || {};
    const done = Boolean(entry.done);
    nodes.push({
      key: `prep-${i}`,
      num: seq++,
      label: meta.short,
      sub: fmtShortDate(entry.date || entry.at),
      tooltip: `${meta.name} — ${meta.desc}`,
      done,
      isCurrent: !isClosed && doneCount === i,
      onClick: () => onSelectStage(i),
    });
  }

  // 2. Dynamic Transport Legs (3 nodes per vehicle: Yükləndi -> Yolda/Dənizdə/Qatarda -> Ötürmə/Boşaltma)
  const prepAllDone = [0, 1, 2, 3].every((i) => Boolean(tl[i]?.done));
  legs.forEach((lg, legIdx) => {
    const isLastLeg = legIdx === legs.length - 1;
    const stepIdx = LEG_STATUS_META[lg.status]?.stepIndex ?? 0;
    const prevLegDone = legIdx === 0 ? prepAllDone : legs[legIdx - 1]?.status === "completed";
    const mShort = TRANSPORT_MODE_META[lg.mode].short;
    const transitLbl = isMulti ? MODE_TRANSIT_LABEL[lg.mode] : "Yolda";
    const endLbl = isLastLeg ? "Boşaltma" : "Ötürmə";
    const endSub = isLastLeg
      ? fmtShortDate(lg.endDate || tl[6]?.date)
      : shortCity(lg.transferHub || lg.to);
    const loadSub = fmtShortDate(lg.startDate) !== "—" ? fmtShortDate(lg.startDate) : shortCity(lg.from);

    // Node A: Yükləndi
    nodes.push({
      key: `${lg.id}-load`,
      num: seq++,
      label: "Yükləndi",
      sub: loadSub,
      tooltip: `Etap ${legIdx + 1} (${mShort} · ${lg.vehicle}): Yükləndi — ${lg.from} (klikləyib işarələyin)`,
      done: stepIdx >= 1,
      isCurrent: !isClosed && prevLegDone && stepIdx === 0,
      legColor: lg.color,
      legIdx,
      isFirstOfLeg: true,
      onClick: () => onClickLegStep(lg, stepIdx === 1 ? "planned" : "loaded"),
    });

    // Node B: Yolda / Qatarda / Dənizdə / Bərədə / Uçuşda
    nodes.push({
      key: `${lg.id}-transit`,
      num: seq++,
      label: transitLbl,
      sub: isMulti ? mShort : fmtShortDate(tl[5]?.date),
      tooltip: `Etap ${legIdx + 1} (${mShort} · ${lg.vehicle}): ${lg.from} → ${lg.to} (klikləyib «Yoldadır» edin)`,
      done: stepIdx >= 2,
      isCurrent: !isClosed && stepIdx === 1,
      hasAlert: !isClosed && stepIdx === 2 && !isLastLeg,
      legColor: lg.color,
      legIdx,
      onClick: () => onClickLegStep(lg, stepIdx === 2 ? "loaded" : "in_transit"),
    });

    // Node C: Ötürmə (hub) or Boşaltma (final)
    nodes.push({
      key: `${lg.id}-end`,
      num: seq++,
      label: endLbl,
      sub: endSub,
      tooltip: isLastLeg
        ? `Etap ${legIdx + 1} (${mShort} · ${lg.vehicle}): Yekun boşaltma — ${lg.to}`
        : `Yükötürmə #${legIdx + 1} (${lg.transferHub || lg.to}): ${mShort} → ${TRANSPORT_MODE_META[legs[legIdx + 1].mode].short}${
            lg.transferReason ? ` · ${lg.transferReason}` : ""
          }`,
      done: stepIdx >= 3,
      isCurrent: !isClosed && stepIdx === 2,
      legColor: lg.color,
      legIdx,
      isLastOfLeg: true,
      onClick: () => onClickLegStep(lg, stepIdx === 3 ? "in_transit" : "completed"),
    });
  });

  // 3. Shared Financial Closure Stages (7: Ödəniş, 8: Bağlandı)
  const allLegsDone = legs.every((l) => l.status === "completed");
  for (const i of [7, 8]) {
    const meta = UPDATE_STAGES[i];
    const entry = tl[i] || {};
    const done = Boolean(entry.done);
    const isCurrent =
      !isClosed && ((i === 7 && allLegsDone && !done) || (i === 8 && Boolean(tl[7]?.done) && !done));
    nodes.push({
      key: `close-${i}`,
      num: seq++,
      label: meta.short,
      sub: fmtShortDate(entry.date || entry.at),
      tooltip: `${meta.name} — ${meta.desc}`,
      done,
      isCurrent,
      hasAlert: i === 7 && isCurrent && fin.debt > 0.5,
      onClick: () => onSelectStage(i),
    });
  }

  return (
    <div className="overflow-x-auto pb-0.5">
      <div
        className="grid items-start w-full"
        style={{
          gridTemplateColumns: `repeat(${nodes.length}, minmax(${compact ? 48 : 66}px, 1fr))`,
        }}
      >
        {nodes.map((nd, pos) => {
          const prevNd = pos > 0 ? nodes[pos - 1] : null;
          const nextNd = pos < nodes.length - 1 ? nodes[pos + 1] : null;
          const hasLegColor = Boolean(nd.legColor);
          const legHex = nd.legColor || "#DDF32C";
          const isLightLime = legHex.toUpperCase() === "#DDF32C";
          const contrastInk = getContrastText(legHex);

          // Connector line colors
          const leftActive = prevNd ? prevNd.done && (nd.done || nd.isCurrent) : false;
          const rightActive = nextNd ? nd.done && (nextNd.done || nextNd.isCurrent) : false;

          const leftLineColor = isClosed
            ? "#059669"
            : leftActive
              ? nd.legColor && prevNd?.legColor === nd.legColor
                ? isLightLime
                  ? "#1E1E1E"
                  : legHex
                : "#1E1E1E"
              : nd.legColor && prevNd?.legColor === nd.legColor
                ? `${legHex}55`
                : "#E2E4EC";

          const rightLineColor = isClosed
            ? "#059669"
            : rightActive
              ? nd.legColor && nextNd?.legColor === nd.legColor
                ? isLightLime
                  ? "#1E1E1E"
                  : legHex
                : "#1E1E1E"
              : nd.legColor && nextNd?.legColor === nd.legColor
                ? `${legHex}55`
                : "#E2E4EC";

          // Circle styles
          let circleStyle: React.CSSProperties = {};
          if (isClosed) {
            circleStyle = {
              backgroundColor: hasLegColor ? legHex : "#059669",
              borderColor: hasLegColor ? (isLightLime ? "#1E1E1E" : legHex) : "#059669",
              color: hasLegColor ? contrastInk : "#FFFFFF",
            };
          } else if (nd.done) {
            circleStyle = {
              backgroundColor: hasLegColor ? legHex : "#DDF32C",
              borderColor: hasLegColor ? (isLightLime ? "#1E1E1E" : legHex) : "#1E1E1E",
              color: hasLegColor ? contrastInk : "#1E1E1E",
            };
          } else if (nd.isCurrent) {
            circleStyle = {
              backgroundColor: hasLegColor ? legHex : "#DDF32C",
              borderColor: "#1E1E1E",
              color: hasLegColor ? contrastInk : "#1E1E1E",
              boxShadow: `0 0 0 4px ${hasLegColor ? `${legHex}55` : "rgba(221,243,44,0.45)"}`,
            };
          } else if (hasLegColor) {
            circleStyle = {
              backgroundColor: "#FFFFFF",
              borderColor: isLightLime ? "#9CA3AF" : legHex,
              color: isLightLime ? "#4B5563" : legHex,
            };
          } else {
            circleStyle = {
              backgroundColor: "#FFFFFF",
              borderColor: "#D4D7E2",
              color: "#7A8194",
            };
          }

          return (
            <button
              key={nd.key}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                nd.onClick();
              }}
              title={nd.tooltip}
              className={`group relative flex flex-col items-center text-center cursor-pointer transition-colors hover:bg-[#F4F5FA]/80 ${
                compact ? "pt-1.5 pb-0.5 px-0.5" : "pt-2 pb-1 px-0.5"
              }`}
            >
              {/* Subtle colored top accent bar grouping the 3 nodes of each transport leg */}
              {hasLegColor && (
                <span
                  className={`absolute top-0 h-[3px] ${
                    nd.isFirstOfLeg ? "left-1 rounded-l-full" : "left-0"
                  } ${nd.isLastOfLeg ? "right-1 rounded-r-full" : "right-0"}`}
                  style={{ backgroundColor: legHex }}
                />
              )}

              {/* Left horizontal connector */}
              {pos > 0 && (
                <span
                  className={`absolute left-0 right-1/2 ${
                    compact ? "top-[17px] h-[2px]" : "top-[22px] h-[2.5px]"
                  }`}
                  style={{ backgroundColor: leftLineColor }}
                />
              )}

              {/* Right horizontal connector */}
              {pos < nodes.length - 1 && (
                <span
                  className={`absolute left-1/2 right-0 ${
                    compact ? "top-[17px] h-[2px]" : "top-[22px] h-[2.5px]"
                  }`}
                  style={{ backgroundColor: rightLineColor }}
                />
              )}

              {/* Pending alert badge */}
              {nd.hasAlert && (
                <span
                  className={`absolute z-20 rounded-full bg-amber-500 text-white font-black flex items-center justify-center shadow ${
                    compact
                      ? "w-3.5 h-3.5 text-[9px] top-0.5 right-[14%]"
                      : "w-4 h-4 text-[10px] top-1 right-[16%]"
                  }`}
                >
                  !
                </span>
              )}

              {/* Step Node Circle */}
              <span
                className={`relative z-10 rounded-full flex items-center justify-center font-extrabold border-2 transition-transform group-hover:scale-105 ${
                  compact ? "w-[22px] h-[22px] text-[10px]" : "w-[28px] h-[28px] text-[11.5px]"
                }`}
                style={circleStyle}
              >
                {nd.done ? (
                  <Check className={compact ? "w-3 h-3 stroke-[3]" : "w-3.5 h-3.5 stroke-[3]"} />
                ) : (
                  nd.num
                )}
              </span>

              {/* Label */}
              <span
                className={`mt-1 leading-tight truncate max-w-full ${
                  compact ? "text-[9.5px] font-semibold" : "text-[11px] font-bold"
                } ${nd.done || nd.isCurrent ? "text-[#1E1E1E]" : "text-[#64748B]"}`}
              >
                {nd.label}
              </span>

              {/* Sublabel (Date / Mode / Transfer Hub) */}
              <span
                className={`tabular-nums leading-none mt-0.5 truncate max-w-full ${
                  compact ? "text-[8.5px]" : "text-[9.5px]"
                } text-[#8A90A0]`}
              >
                {nd.sub}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
   MAIN COMPONENT: UPDATE — REYSLƏRİ İDARƏ ETMƏK (1-Row Colored Multimodal Track)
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

  // Inline Color Picker Popover state: `${tripId}:${legId}`
  const [openColorKey, setOpenColorKey] = useState<string | null>(null);

  // Expanded Workbench state
  const [expandedTripId, setExpandedTripId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<"stages" | "legs" | "finance" | "events">("stages");
  const [focusedStageIdx, setFocusedStageIdx] = useState<number | null>(null);

  // Add Transfer / New Leg form state
  const [newLegMode, setNewLegMode] = useState<TransportMode>("avto");
  const [newLegColor, setNewLegColor] = useState<string>(LEG_COLOR_PALETTE[1].hex);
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
    setOpenColorKey(null);
    if (stageIdx !== undefined) setFocusedStageIdx(stageIdx);
    const t = state.trips.find((x) => x.id === tripId);
    if (t && tab === "legs") {
      setNewLegTo(t.to || "");
      const used = getTripLegs(t).map((l) => l.color);
      setNewLegColor(pickNextLegColor(used));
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
          // If single-leg trip and stage is 4, 5, or 6, keep leg[0].status synchronized!
          let nextLegs = t.legs;
          if (stageIdx >= 4 && stageIdx <= 6 && getTripLegs(t).length === 1) {
            const single = getTripLegs(t)[0];
            const derivedStatus: TransportLeg["status"] = tl[6]?.done
              ? "completed"
              : tl[5]?.done
                ? "in_transit"
                : tl[4]?.done
                  ? "loaded"
                  : "planned";
            nextLegs = [{ ...single, status: derivedStatus }];
          }
          return { ...t, tl, legs: nextLegs };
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
          const tl = syncTripTlFromLegs(t.tl, legs);
          return { ...t, legs, tl };
        }),
      }),
      `${tripId} etap statusu «${LEG_STATUS_META[nextStatus].label}» edildi ✓`
    );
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

          const chosenColor = newLegColor || pickNextLegColor(updatedLegs.map((l) => l.color));

          const appended: TransportLeg = {
            id: `leg-${trip.id}-${Date.now()}`,
            seq: updatedLegs.length + 1,
            mode: newLegMode,
            color: chosenColor,
            from: hub,
            to: dest,
            vehicle,
            driver: newLegDriver.trim(),
            carrier: newLegCarrier.trim() || "UYOL Partner",
            status: "loaded",
            startDate: newLegStart,
            endDate: "",
            transferHub: "",
            transferReason: "",
            note: `${TRANSPORT_MODE_META[newLegMode].label} ilə davam edir`,
          };
          const finalLegs = [...updatedLegs, appended];
          const tl = syncTripTlFromLegs(t.tl, finalLegs);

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
            tl,
            veh: nextVeh,
            exp: nextExp,
            ev: nextEv,
          };
        }),
      }),
      `${trip.id} reysinə yeni nəqliyyat əlavə edildi (${hub} · ${TRANSPORT_MODE_META[newLegMode].short}) ✓`
    );

    const nextUsed = [...getTripLegs(trip).map((l) => l.color), newLegColor];
    setNewLegColor(pickNextLegColor(nextUsed));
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
            tl: syncTripTlFromLegs(t.tl, remaining),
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
              Bütün reyslər 1 düz sətrdə · Hər nəqliyyat vasitəsi öz seçilmiş rəngi ilə fərqlənir (rəng dairəsinə klikləyib dəyişə bilərsiniz)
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
        <div className={viewMode === "sixt" ? "uyol-card divide-y divide-[#E8EAF2] overflow-hidden" : "space-y-3"}>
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
                    : `uyol-card p-4 space-y-2.5 transition-all ${
                        isClosed ? "border-emerald-200 bg-emerald-50/15" : ""
                      } ${isExpanded ? "ring-2 ring-[#1E1E1E]" : ""}`
                }
              >
                {viewMode === "sixt" ? (
                  /* COMPACT ROW: Identical 1-line flow with colored vehicle segments */
                  <div className="grid grid-cols-1 xl:grid-cols-[265px_1fr_130px] gap-3 items-center">
                    <div
                      onClick={() => setExpandedTripId(isExpanded ? null : trip.id)}
                      className="min-w-0 cursor-pointer space-y-0.5"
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
                      <div className="flex items-center gap-1 flex-wrap pt-0.5">
                        {legs.map((lg, i) => (
                          <span
                            key={lg.id}
                            className="px-1.5 py-0.5 rounded text-[9.5px] font-extrabold inline-flex items-center gap-1"
                            style={{
                              backgroundColor: lg.color,
                              color: getContrastText(lg.color),
                            }}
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
                      onSelectStage={(sIdx) => openDrawer(trip.id, "stages", sIdx)}
                      onClickLegStep={(lg, nextSt) => setLegStatus(trip.id, lg.id, nextSt)}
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
                  /* WIDE CARD: Clean Header + Clickable Colored Vehicle Chips + 1 SINGLE HORIZONTAL ROW */
                  <>
                    {/* Top Row: ID, Client, Route, Financials */}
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

                        {/* Interactive Colored Vehicle Legend Chips (1 click on color dot to change color!) */}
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
                                    <ModeIcon
                                      mode={lg.mode}
                                      className="w-2.5 h-2.5"
                                    />
                                  </button>
                                  <span className="font-bold">
                                    {isMultimodal ? `${idx + 1}. ` : ""}
                                    {TRANSPORT_MODE_META[lg.mode].short}
                                  </span>
                                  <span className="font-mono text-[10.5px] text-[#475569]">{lg.vehicle}</span>
                                </div>

                                {/* Inline Color Picker Popover */}
                                {popOpen && (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="absolute left-0 top-full mt-1.5 z-40 bg-white rounded-[11px] border border-[#1E1E1E] shadow-xl p-2.5 w-[235px] space-y-1.5"
                                  >
                                    <div className="text-[10.5px] font-bold text-[#1E1E1E] flex items-center justify-between">
                                      <span>Rəng seçin ({TRANSPORT_MODE_META[lg.mode].short})</span>
                                      <span className="font-mono text-[9.5px] text-[#64748B]">{lg.color}</span>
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

                          {!isClosed && (
                            <button
                              type="button"
                              onClick={() => openDrawer(trip.id, "legs")}
                              className="px-2 py-0.5 rounded-full border border-dashed border-[#94A3B8] hover:border-[#1E1E1E] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[#475569] text-[10.5px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Repeat className="w-2.5 h-2.5" /> + Nəqliyyat dəyiş
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Financials + Manage Toggle */}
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

                    {/* SINGLE CONTINUOUS HORIZONTAL TRACK (Always 1 Row — 9, 12, 15, 18+ Colored Nodes!) */}
                    <div className="pt-2 border-t border-[#ECECF2]">
                      <UnifiedSingleRowTrack
                        trip={trip}
                        legs={legs}
                        onSelectStage={(sIdx) => openDrawer(trip.id, "stages", sIdx)}
                        onClickLegStep={(lg, nextSt) => setLegStatus(trip.id, lg.id, nextSt)}
                      />
                    </div>
                  </>
                )}

                {/* ==============================================================
                    EXPANDED INLINE WORKBENCH (Stages | Vehicles & Colors | Finance | Events)
                   ============================================================== */}
                {isExpanded && (
                  <div className="mt-3 pt-3 border-t-2 border-[#1E1E1E] space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ["stages", "1. Mərhələlər"],
                            ["legs", `2. Nəqliyyatlar & Rənglər (${legs.length})`],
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

                    {/* TAB 1: STAGES */}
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

                    {/* TAB 2: VEHICLES, COLORS & ADD TRANSFER */}
                    {drawerTab === "legs" && (
                      <div className="space-y-4">
                        <div className="space-y-2">
                          {legs.map((lg, i) => (
                            <div
                              key={lg.id}
                              className="p-3 rounded-[10px] border bg-white flex flex-wrap items-center justify-between gap-3 text-[12px]"
                              style={{ borderLeftWidth: 5, borderLeftColor: lg.color }}
                            >
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span
                                  className="px-2 py-0.5 rounded font-extrabold inline-flex items-center gap-1"
                                  style={{ backgroundColor: lg.color, color: getContrastText(lg.color) }}
                                >
                                  <ModeIcon mode={lg.mode} className="w-3 h-3" />
                                  Etap {i + 1} · {TRANSPORT_MODE_META[lg.mode].short}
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
                              </div>

                              <div className="flex flex-wrap items-center gap-2.5">
                                <ColorSwatchBar
                                  value={lg.color}
                                  compact
                                  onChange={(hex) => setLegColor(trip.id, lg.id, hex)}
                                />
                                <div className="flex items-center gap-1">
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
                                          ? "bg-[#1E1E1E] border-[#1E1E1E] text-[#DDF32C]"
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
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-bold text-[#555555]">Etapın rəngi:</span>
                              <ColorSwatchBar value={newLegColor} compact onChange={setNewLegColor} />
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {(Object.keys(TRANSPORT_MODE_META) as TransportMode[]).map((mk) => (
                              <button
                                key={mk}
                                type="button"
                                onClick={() => setNewLegMode(mk)}
                                className={`px-3 py-1.5 rounded-[9px] text-[11.5px] font-bold inline-flex items-center gap-1.5 border cursor-pointer transition-all ${
                                  newLegMode === mk
                                    ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]"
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
