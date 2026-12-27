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

/**
 * Road-style Horizontal Connected Stage Track (UYOL Brand Book Edition)
 * Supports rendering either all 9 stages (direct trips) or a slice (shared stages 1-4 / 7-9 for multimodal trips).
 */
function StageTrackBar({
  trip,
  indices,
  compact = false,
  selectedStageIdx,
  onSelectStage,
}: {
  trip: any;
  indices?: number[];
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
  const stageList = indices ? indices : [0, 1, 2, 3, 4, 5, 6, 7, 8];

  return (
    <div
      className="grid items-start w-full"
      style={{
        gridTemplateColumns: `repeat(${stageList.length}, minmax(${compact ? 44 : 62}px, 1fr))`,
      }}
    >
      {stageList.map((stageIdx, pos) => {
        const meta = UPDATE_STAGES[stageIdx];
        const entry = tl[stageIdx] || {};
        const done = Boolean(entry.done);
        const isCurrent = !isClosed && stageIdx === doneCount;
        const isSelected = selectedStageIdx === stageIdx;
        const hasPendingAlert =
          (isCurrent && stageIdx === 7 && fin.debt > 0.5) ||
          (isCurrent && stageIdx === 5 && getTripLegs(trip).some((l) => l.status === "in_transit"));

        const prevDone = pos > 0 ? Boolean((tl[stageList[pos - 1]] || {}).done) : false;
        const nextDone = pos < stageList.length - 1 ? Boolean((tl[stageList[pos + 1]] || {}).done) : false;

        const leftLineCls = isClosed
          ? "bg-emerald-600"
          : prevDone && (done || isCurrent)
            ? "bg-[#1E1E1E]"
            : "bg-[#E2E4EC]";
        const rightLineCls = isClosed
          ? "bg-emerald-600"
          : done && (nextDone || stageList[pos + 1] === doneCount)
            ? "bg-[#1E1E1E]"
            : "bg-[#E2E4EC]";

        return (
          <button
            key={stageIdx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectStage(stageIdx);
            }}
            title={`${meta.name} — ${meta.desc}`}
            className={`group relative flex flex-col items-center text-center cursor-pointer rounded-[8px] transition-colors ${
              compact ? "py-0.5 px-0.5" : "py-1 px-1"
            } ${isSelected ? "bg-[#F5FBD1]/80" : "hover:bg-[#F4F5FA]"}`}
          >
            {/* Left connector line */}
            {pos > 0 && (
              <span
                className={`absolute left-0 right-1/2 ${compact ? "top-[13px] h-[2px]" : "top-[19px] h-[2.5px]"} ${leftLineCls}`}
              />
            )}
            {/* Right connector line */}
            {pos < stageList.length - 1 && (
              <span
                className={`absolute left-1/2 right-0 ${compact ? "top-[13px] h-[2px]" : "top-[19px] h-[2.5px]"} ${rightLineCls}`}
              />
            )}

            {/* Pending alert pulse badge */}
            {hasPendingAlert && (
              <span
                className={`absolute z-20 rounded-full bg-amber-500 text-white font-black flex items-center justify-center shadow animate-bounce ${
                  compact ? "w-3.5 h-3.5 text-[9px] -top-0.5 right-[18%]" : "w-4 h-4 text-[10px] top-0 right-[18%]"
                }`}
              >
                !
              </span>
            )}

            {/* Node circle */}
            <span
              className={`relative z-10 rounded-full flex items-center justify-center font-extrabold border-2 transition-all ${
                compact ? "w-[22px] h-[22px] text-[10.5px]" : "w-[30px] h-[30px] text-[12px]"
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
              {done ? <Check className={compact ? "w-3 h-3 stroke-[3]" : "w-3.5 h-3.5 stroke-[3]"} /> : stageIdx + 1}
            </span>

            {/* Stage short label */}
            <span
              className={`mt-1 leading-tight truncate max-w-full ${
                compact ? "text-[10px] font-semibold" : "text-[11px] font-bold"
              } ${done || isCurrent ? "text-[#1E1E1E]" : "text-[#6B7280]"}`}
            >
              {meta.short}
            </span>

            {/* Date */}
            <span className={`tabular-nums leading-none mt-0.5 ${compact ? "text-[9px]" : "text-[10px]"} text-[#8A90A0]`}>
              {fmtShortDate(entry.date || entry.at)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Mini 4-step interactive progress bar for a single multimodal transport leg
 * (Planlaşdırılıb -> Yükləndi -> Yoldadır -> Təhvil verildi ✓)
 */
function LegMiniProgress({
  status,
  onSetStatus,
  disabled,
}: {
  status: TransportLeg["status"];
  onSetStatus: (next: TransportLeg["status"]) => void;
  disabled?: boolean;
}) {
  const steps: Array<{ key: TransportLeg["status"]; label: string }> = [
    { key: "planned", label: "Plan" },
    { key: "loaded", label: "Yükləndi" },
    { key: "in_transit", label: "Yolda" },
    { key: "completed", label: "Təhvil ✓" },
  ];
  const curIdx = LEG_STATUS_META[status]?.stepIndex ?? 0;

  return (
    <div className="inline-flex items-center gap-1 flex-wrap">
      {steps.map((st, idx) => {
        const done = idx < curIdx || status === "completed";
        const cur = idx === curIdx && status !== "completed";
        return (
          <button
            key={st.key}
            type="button"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              onSetStatus(st.key);
            }}
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${
              done
                ? "bg-emerald-600 border-emerald-600 text-white"
                : cur
                  ? "bg-[#DDF32C] border-[#1E1E1E] text-[#1E1E1E]"
                  : "bg-white border-[#D8DCE6] text-[#64748B] hover:border-[#1E1E1E]"
            }`}
            title={`Etap statusunu «${st.label}» et`}
          >
            {st.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Visual Multimodal Transport Chain (handles 1, 2, 3, 4+ vehicle/mode transfers cleanly!)
 */
function MultimodalLegsRail({
  trip,
  legs,
  isClosed,
  saving,
  onSetLegStatus,
  onOpenTransferForm,
}: {
  trip: any;
  legs: TransportLeg[];
  isClosed: boolean;
  saving: boolean;
  onSetLegStatus: (legId: string, nextStatus: TransportLeg["status"]) => void;
  onOpenTransferForm: () => void;
}) {
  return (
    <div
      className={`ml-2 pl-3.5 border-l-[3px] space-y-2 py-1 ${
        isClosed ? "border-emerald-600" : "border-[#1E1E1E]"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#333333]">
          <GitBranch className="w-3.5 h-3.5 text-[#0284C7]" />
          <span>
            Multimodal Nəqliyyat Zənciri ({legs.length} etap · {legs.length - 1} nəqliyyat dəyişimi):
          </span>
          <span className="inline-flex items-center gap-1 ml-1">
            {legs.map((lg, i) => (
              <React.Fragment key={lg.id}>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 ${TRANSPORT_MODE_META[lg.mode].badgeCls}`}
                >
                  <ModeIcon mode={lg.mode} className="w-2.5 h-2.5" />
                  {TRANSPORT_MODE_META[lg.mode].short}
                </span>
                {i < legs.length - 1 && <ArrowRight className="w-3 h-3 text-[#94A3B8]" />}
              </React.Fragment>
            ))}
          </span>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenTransferForm();
          }}
          className="px-2.5 py-1 rounded-[8px] bg-[#1E1E1E] hover:bg-[#333333] text-[#DDF32C] text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
        >
          <Repeat className="w-3 h-3" /> + Nəqliyyat Dəyiş
        </button>
      </div>

      <div className="space-y-1.5">
        {legs.map((lg, idx) => {
          const m = TRANSPORT_MODE_META[lg.mode];
          const isLast = idx === legs.length - 1;
          const isActiveLeg = lg.status === "in_transit" || lg.status === "loaded";
          const isDoneLeg = lg.status === "completed";

          return (
            <div key={lg.id} className="space-y-1.5">
              {/* Individual Leg Row */}
              <div
                className={`rounded-[11px] border p-2.5 transition-all ${
                  isDoneLeg
                    ? "bg-emerald-50/60 border-emerald-200"
                    : isActiveLeg
                      ? "bg-[#FCFCFC] border-[#1E1E1E] shadow-xs"
                      : "bg-[#F8F9FC] border-[#E4E7F0]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded-[7px] text-[10.5px] font-extrabold inline-flex items-center gap-1 shrink-0 ${m.badgeCls}`}
                    >
                      <ModeIcon mode={lg.mode} className="w-3 h-3" />
                      <span>
                        Etap {idx + 1} · {m.short}
                      </span>
                    </span>
                    <span className="text-[12.5px] font-extrabold text-[#1E1E1E]">
                      {lg.from} → {lg.to}
                    </span>
                    <span className="text-[11.5px] font-mono font-bold text-[#334155] bg-white px-2 py-0.5 rounded border border-[#E2E6F0]">
                      {lg.vehicle}
                    </span>
                    {(lg.driver || lg.carrier) && (
                      <span className="text-[11px] text-[#64748B]">
                        {[lg.driver, lg.carrier].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {(lg.startDate || lg.endDate) && (
                      <span className="text-[10.5px] text-[#64748B] tabular-nums">
                        {fmtShortDate(lg.startDate)} → {fmtShortDate(lg.endDate)}
                      </span>
                    )}
                    <LegMiniProgress
                      status={lg.status}
                      disabled={saving}
                      onSetStatus={(nextSt) => onSetLegStatus(lg.id, nextSt)}
                    />
                  </div>
                </div>
                {lg.note && (
                  <div className="text-[11px] text-[#555555] mt-1 pl-1">{lg.note}</div>
                )}
              </div>

              {/* Transfer / Transshipment Connector Badge between Leg idx and Leg idx+1 */}
              {!isLast && (
                <div className="flex items-center gap-2 pl-4 py-0.5">
                  <div className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-300 text-amber-950 text-[10.5px] font-semibold">
                    <Repeat className="w-3 h-3 text-amber-700 shrink-0" />
                    <span className="font-extrabold">Yükötürmə #{idx + 1}:</span>
                    <span>{lg.transferHub || lg.to}</span>
                    <span className="text-amber-700">·</span>
                    <span className="font-bold">
                      {TRANSPORT_MODE_META[lg.mode].short} → {TRANSPORT_MODE_META[legs[idx + 1].mode].short}
                    </span>
                    {lg.transferReason && (
                      <>
                        <span className="text-amber-700">·</span>
                        <span className="font-normal opacity-90">{lg.transferReason}</span>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
   MAIN COMPONENT: UPDATE — REYSLƏRİ İDARƏ ETMƏK (Road Track + Multimodal)
   ============================================================================ */
export function UpdateMultimodalTripsView({
  onOpenNewTrip,
  onNotify,
}: {
  onOpenNewTrip: () => void;
  onNotify: (msg: string) => void;
}) {
  const { state, loading, saving, reload, persist, loadDemoTestData } = useUpdateRoadState(onNotify);

  // Filters & view toggle (matching Road's exact UX)
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "pend" | "act" | "multi" | "debt" | "done">("all");
  const [viewMode, setViewMode] = useState<"genis" | "sixt">("genis");

  // Expanded trip drawer state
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
        const legBlob = legs.map((l) => `${l.from} ${l.to} ${l.vehicle} ${l.driver} ${l.carrier} ${l.transferHub || ""}`).join(" ");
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
      {/* Header & Filter Bar (Road-inspired, UYOL Brand Book) */}
      <div className="uyol-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[19px] font-extrabold text-[#1E1E1E]">Reysləri İdarə Etmək</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-bold">
                {filteredTrips.length} reys
              </span>
              {summary.multiCount > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-900 border border-sky-200 text-[11px] font-bold inline-flex items-center gap-1">
                  <GitBranch className="w-3 h-3" /> {summary.multiCount} multimodal
                </span>
              )}
            </div>
            <p className="text-[12px] text-[#555555] mt-0.5">
              Hər reysin 9-mərhələli xətti və limitsiz multimodal nəqliyyat dəyişimi (TIR · Qatar · Gəmi · Bərə · Hava)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={loadDemoTestData}
              className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              title="8 nümunə reys (birbaşa + 1/2/3 dəyişimli multimodal), avtopark, TIR və DOZVOL yüklə"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-amber-600" />}
              <span>Test Məlumatları Yüklə</span>
            </button>
            <button
              type="button"
              onClick={reload}
              className="uyol-btn-secondary p-2 cursor-pointer"
              title="Yenilə"
            >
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

        {/* Search + Status Chips + Geniş/Sıx Toggle */}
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
                ["multi", "🔀 Multimodal"],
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
            Qalıq borc: <b className={summary.totalDebt > 0 ? "text-amber-700" : "text-[#1E1E1E]"}>${summary.totalDebt.toLocaleString()}</b>
          </span>
        </div>
      </div>

      {/* Trip Cards List */}
      {filteredTrips.length === 0 ? (
        <div className="uyol-card p-12 text-center space-y-3">
          <div className="text-[14px] font-bold text-[#1E1E1E]">Uyğun reys tapılmadı</div>
          <p className="text-[12px] text-[#666666]">
            Filtrləri sıfırlayın, yeni reys açın və ya 8 multimodal test reysini yükləyin.
          </p>
          <div className="flex justify-center gap-2">
            <button type="button" onClick={loadDemoTestData} className="uyol-btn-primary px-4 py-2 text-[12px] font-bold cursor-pointer">
              Test Məlumatları Yüklə
            </button>
          </div>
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
                    ? `p-3 hover:bg-[#FAFBFD] transition-colors ${isExpanded ? "bg-[#FAFBFD]" : ""}`
                    : `uyol-card p-4 space-y-3 transition-all ${
                        isClosed ? "border-emerald-200 bg-emerald-50/15" : ""
                      } ${isExpanded ? "ring-2 ring-[#1E1E1E]" : ""}`
                }
              >
                {/* COMPACT (SIXT) ROW */}
                {viewMode === "sixt" ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 xl:grid-cols-[270px_1fr_140px] gap-3 items-center">
                      {/* Left Info */}
                      <div
                        onClick={() => setExpandedTripId(isExpanded ? null : trip.id)}
                        className="min-w-0 cursor-pointer space-y-0.5"
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] font-mono text-[11px] font-bold">
                            {trip.id}
                          </span>
                          <span className="font-bold text-[12.5px] text-[#1E1E1E] truncate">{trip.client}</span>
                          {isMultimodal && (
                            <span className="px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-900 text-[10px] font-bold">
                              🔀 {legs.length - 1} dəyişmə
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] font-semibold text-[#333333] truncate">
                          {trip.from} → {trip.to}
                        </div>
                        <div className="flex items-center gap-1 flex-wrap text-[10.5px] text-[#64748B]">
                          {legs.map((lg, idx) => (
                            <React.Fragment key={lg.id}>
                              <span className={`px-1 py-0.2 rounded font-bold ${TRANSPORT_MODE_META[lg.mode].badgeCls}`}>
                                {TRANSPORT_MODE_META[lg.mode].short}
                              </span>
                              {idx < legs.length - 1 && <span>→</span>}
                            </React.Fragment>
                          ))}
                          <span className="truncate ml-1">{legs[0]?.vehicle}</span>
                        </div>
                      </div>

                      {/* Middle 9-stage compact track */}
                      <div className="overflow-x-auto">
                        <StageTrackBar
                          trip={trip}
                          compact
                          selectedStageIdx={isExpanded ? focusedStageIdx : null}
                          onSelectStage={(sIdx) => openDrawer(trip.id, "stages", sIdx)}
                        />
                      </div>

                      {/* Right Money + Expand */}
                      <div className="flex xl:flex-col items-end justify-between gap-1 text-right text-[12px]">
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

                    {/* Show multimodal transfer pills even in compact mode when >1 leg */}
                    {isMultimodal && (
                      <div className="flex flex-wrap items-center gap-1.5 pl-2 border-l-2 border-[#1E1E1E] text-[10.5px]">
                        {legs.map((lg, i) => (
                          <React.Fragment key={lg.id}>
                            <span className="px-2 py-0.5 rounded bg-[#F3F4F8] border border-[#E2E5EE] text-[#1E1E1E] font-semibold inline-flex items-center gap-1">
                              <ModeIcon mode={lg.mode} className="w-3 h-3" />
                              {lg.from}→{lg.to} ({lg.vehicle})
                            </span>
                            {i < legs.length - 1 && (
                              <span className="text-amber-700 font-bold inline-flex items-center gap-0.5">
                                <Repeat className="w-3 h-3" /> {lg.transferHub || lg.to}
                              </span>
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  /* WIDE (GENİŞ) CARD — EXACT ROAD TRACK SPIRIT + PERFECTED MULTIMODAL BRANCHING */
                  <>
                    {/* Top Row: ID, Badges, Route, Financials */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedTripId(isExpanded ? null : trip.id)}
                            className="px-2.5 py-0.5 rounded-[8px] bg-[#1E1E1E] text-[#DDF32C] font-mono text-[13px] font-extrabold cursor-pointer hover:brightness-110"
                          >
                            {trip.id}
                          </button>

                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              isClosed
                                ? "bg-emerald-100 text-emerald-900"
                                : "bg-[#F5FBD1] text-[#1E1E1E] border border-[#DDF32C]"
                            }`}
                          >
                            {getTripStageLabel(trip)} ({done}/9)
                          </span>

                          {isMultimodal ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-900 border border-sky-200 text-[11px] font-bold inline-flex items-center gap-1">
                              <Repeat className="w-3 h-3" /> {legs.length - 1} nəqliyyat dəyişimi · {legs.length} etap
                            </span>
                          ) : (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1 ${TRANSPORT_MODE_META[legs[0].mode].badgeCls}`}
                            >
                              <ModeIcon mode={legs[0].mode} className="w-3 h-3" />
                              Birbaşa · {TRANSPORT_MODE_META[legs[0].mode].short}
                            </span>
                          )}

                          {trip.tirNo && (
                            <span className="px-2 py-0.5 rounded-full bg-[#F2F2F7] text-[#333333] text-[10.5px] font-mono font-bold">
                              TIR: {trip.tirNo}
                            </span>
                          )}
                        </div>

                        <div className="text-[15.5px] font-extrabold text-[#1E1E1E]">
                          {trip.client || "—"} <span className="text-[#94A3B8] font-normal mx-1">·</span> {trip.from} → {trip.to}
                        </div>

                        <div className="text-[12px] text-[#555555] flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                          <span>{trip.cargo?.name || "Yük"}</span>
                          {trip.cargo?.kg ? <span>· {(Number(trip.cargo.kg) / 1000).toFixed(1)} t</span> : null}
                          {trip.cargo?.m3 ? <span>· {trip.cargo.m3} m³</span> : null}
                          {!isMultimodal && (
                            <span className="font-semibold text-[#1E1E1E]">
                              · {legs[0].vehicle} {legs[0].driver ? `(${legs[0].driver})` : ""}
                            </span>
                          )}
                          {trip.mgr && <span className="text-[#64748B]">· Menecer: {trip.mgr}</span>}
                        </div>
                      </div>

                      {/* Financials & Quick Controls */}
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

                        <div className="flex items-center gap-1.5">
                          {!isMultimodal && !isClosed && (
                            <button
                              type="button"
                              onClick={() => openDrawer(trip.id, "legs")}
                              className="px-2.5 py-1.5 rounded-[9px] bg-[#F4F5FA] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[#1E1E1E] text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                              title="Yolda TIR dəyiş, qatara/gəmiyə/bərəyə yüklə"
                            >
                              <Repeat className="w-3.5 h-3.5" /> Nəqliyyat Dəyiş
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setExpandedTripId(isExpanded ? null : trip.id)}
                            className="px-2.5 py-1.5 rounded-[9px] border border-[#E2E5EE] bg-white hover:bg-[#F4F5FA] text-[#1E1E1E] text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>{isExpanded ? "Bağla" : "İdarə et"}</span>
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* TRACK AREA: Direct (1 straight 9-node bar) vs Multimodal (Shared 1-4 -> Branching Legs Rail -> Shared 7-9) */}
                    {!isMultimodal ? (
                      <div className="pt-2.5 border-t border-[#ECECF2] overflow-x-auto">
                        <StageTrackBar
                          trip={trip}
                          selectedStageIdx={isExpanded ? focusedStageIdx : null}
                          onSelectStage={(sIdx) => openDrawer(trip.id, "stages", sIdx)}
                        />
                      </div>
                    ) : (
                      <div className="pt-2.5 border-t border-[#ECECF2] space-y-2.5">
                        {/* 1. Shared Pre-Transit Stages (1..4) */}
                        <div className="space-y-1">
                          <div className="text-[11px] font-bold text-[#64748B]">
                            Ortaq hazırlıq mərhələləri (1–4 · müqavilə, qiymət, sənədlər):
                          </div>
                          <div className="max-w-[560px] overflow-x-auto">
                            <StageTrackBar
                              trip={trip}
                              indices={[0, 1, 2, 3]}
                              compact
                              selectedStageIdx={isExpanded ? focusedStageIdx : null}
                              onSelectStage={(sIdx) => openDrawer(trip.id, "stages", sIdx)}
                            />
                          </div>
                        </div>

                        {/* 2. Unlimited Multimodal Transport Legs Rail (TIR -> Qatar -> Gəmi -> Bərə -> Hava...) */}
                        <MultimodalLegsRail
                          trip={trip}
                          legs={legs}
                          isClosed={isClosed}
                          saving={saving}
                          onSetLegStatus={(legId, nextSt) => setLegStatus(trip.id, legId, nextSt)}
                          onOpenTransferForm={() => openDrawer(trip.id, "legs")}
                        />

                        {/* 3. Shared Final Closure Stages (7..9) */}
                        <div className="space-y-1">
                          <div className="text-[11px] font-bold text-[#64748B]">
                            Yekun çatdırılma &amp; maliyyə bağlanışı (7–9 · son ünvanda boşaltma, ödəniş):
                          </div>
                          <div className="max-w-[440px] overflow-x-auto">
                            <StageTrackBar
                              trip={trip}
                              indices={[6, 7, 8]}
                              compact
                              selectedStageIdx={isExpanded ? focusedStageIdx : null}
                              onSelectStage={(sIdx) => openDrawer(trip.id, "stages", sIdx)}
                            />
                          </div>
                        </div>
                      </div>
                    )}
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
                              <div className="flex flex-wrap items-center gap-2">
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
                              </div>
                              <div className="flex items-center gap-2">
                                <LegMiniProgress
                                  status={lg.status}
                                  disabled={saving}
                                  onSetStatus={(st) => setLegStatus(trip.id, lg.id, st)}
                                />
                                {legs.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeLeg(trip, lg.id)}
                                    className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                                    title="Etapı sil"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Add New Transfer / Next Leg Form */}
                        <form
                          onSubmit={(e) => handleAddTransferLeg(e, trip)}
                          className="p-4 rounded-[12px] bg-[#F6F7FB] border border-[#DDE1EE] space-y-3 text-[12px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="font-extrabold text-[13.5px] text-[#1E1E1E] inline-flex items-center gap-1.5">
                              <Repeat className="w-4 h-4 text-[#0284C7]" />
                              <span>+ Yeni Nəqliyyat Dəyişimi / Etap Əlavə Et (Limitsiz)</span>
                            </div>
                            <span className="text-[11px] text-[#64748B]">
                              Əvvəlki etap ({legs[legs.length - 1]?.vehicle}) ötürmə məntəqəsində bağlanıb yeni nəqliyyata ötürüləcək
                            </span>
                          </div>

                          {/* Mode selector pills */}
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
                                <div key={ex.id} className="px-2.5 py-1.5 rounded bg-white border border-[#E4E7F0] flex items-center justify-between gap-2">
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
                                <div key={py.id} className="px-2.5 py-1.5 rounded bg-white border border-[#E4E7F0] flex items-center justify-between gap-2">
                                  <span>{py.date || "—"} · {py.note || "Ödəniş"}</span>
                                  <span className="font-bold text-emerald-700">+{py.amt} {py.cur || fin.cur}</span>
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
                              <div key={idx} className="p-2.5 rounded-[9px] bg-[#F8F9FC] border border-[#E4E7F0] flex items-center justify-between gap-2">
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

                        <form onSubmit={(e) => addTripEvent(e, trip)} className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded-[10px] bg-[#F6F7FB]">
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
