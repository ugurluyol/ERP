"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CreditCard,
  DollarSign,
  FileCheck2,
  MapPin,
  Plus,
  PlusCircle,
  Repeat,
  RotateCcw,
  Save,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import {
  LEG_COLOR_PALETTE,
  LEG_STATUS_META,
  MODE_TRANSIT_LABEL,
  STAGE_CHECKLIST_DOCS,
  TRANSPORT_MODE_META,
  UPDATE_STAGES,
  getContrastText,
  getTripCustomStages,
  getTripDoneCount,
  getTripFinancials,
  getTripLegs,
  getTripStageLabel,
  pickNextLegColor,
  syncTripTlFromLegs,
  type CustomTripStage,
  type TransportLeg,
  type TransportMode,
  type UpdateRoadState,
} from "./useUpdateRoadState";
import {
  ColorSwatchBar,
  ModeIcon,
  UnifiedSingleRowTrack,
  buildSingleRowNodes,
  selectionToKey,
  type StageSelection,
} from "./UpdateTrackComponents";

const QUICK_CUSTOM_STAGE_PRESETS = [
  { name: "Gömrük yoxlaması", short: "Gömrük" },
  { name: "Sərhəd keçidi", short: "Sərhəd" },
  { name: "Tərəzi məntəqəsi", short: "Tərəzi" },
  { name: "Terminal gözləməsi", short: "Terminal" },
  { name: "Bərəyə yüklənmə", short: "Bərə" },
  { name: "Sığorta & Akt", short: "Akt" },
];

export function UpdateTripDetailView({
  trip,
  state,
  saving,
  initialSelection,
  onBack,
  onPersist,
  onDeleteTrip,
  onNotify,
}: {
  trip: any;
  state: UpdateRoadState;
  saving: boolean;
  initialSelection?: StageSelection | null;
  onBack: () => void;
  onPersist: (updater: (prev: UpdateRoadState) => UpdateRoadState, successMsg?: string) => Promise<boolean>;
  onDeleteTrip: (tripId: string) => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const legs = useMemo(() => getTripLegs(trip), [trip]);
  const customStages = useMemo(() => getTripCustomStages(trip), [trip]);
  const nodes = useMemo(() => buildSingleRowNodes(trip, legs), [trip, legs]);
  const fin = useMemo(() => getTripFinancials(trip), [trip]);
  const doneCount = getTripDoneCount(trip);
  const isClosed = doneCount >= 9;

  const defaultSelection = useMemo<StageSelection>(() => {
    if (initialSelection) return initialSelection;
    const cur = nodes.find((n) => n.isCurrent) || nodes.find((n) => !n.done) || nodes[nodes.length - 1];
    return cur ? cur.selection : { kind: "prep", stageIdx: 0 };
  }, [initialSelection, nodes]);

  const [selected, setSelected] = useState<StageSelection>(defaultSelection);
  useEffect(() => {
    if (initialSelection) setSelected(initialSelection);
  }, [initialSelection, trip.id]);

  // Action panels inside Details (Add Custom Stage OR Switch Vehicle)
  const [activeCreator, setActiveCreator] = useState<"none" | "custom_stage" | "new_vehicle">("none");
  const [openColorLegId, setOpenColorLegId] = useState<string | null>(null);
  const [bottomTab, setBottomTab] = useState<"order" | "vehicles" | "expenses" | "payments" | "events">("order");

  // --- Stage note / date / time / place draft (for Prep / Closure / Custom stage) ---
  const tl =
    Array.isArray(trip.tl) && trip.tl.length === 9
      ? trip.tl
      : UPDATE_STAGES.map((s) => ({ name: s.name, done: false, date: "", time: "", place: "", note: "" }));

  const [stageDate, setStageDate] = useState("");
  const [stageTime, setStageTime] = useState("");
  const [stagePlace, setStagePlace] = useState("");
  const [stageNote, setStageNote] = useState("");

  // --- Selected Leg draft fields ---
  const [legFromDraft, setLegFromDraft] = useState("");
  const [legToDraft, setLegToDraft] = useState("");
  const [legVehDraft, setLegVehDraft] = useState("");
  const [legDrvDraft, setLegDrvDraft] = useState("");
  const [legCarDraft, setLegCarDraft] = useState("");
  const [legStartDraft, setLegStartDraft] = useState("");
  const [legEndDraft, setLegEndDraft] = useState("");
  const [legHubDraft, setLegHubDraft] = useState("");
  const [legReasonDraft, setLegReasonDraft] = useState("");
  const [legNoteDraft, setLegNoteDraft] = useState("");

  // --- Custom Stage creator state ---
  const [csName, setCsName] = useState("");
  const [csShort, setCsShort] = useState("");
  const [csAnchor, setCsAnchor] = useState<string>("before_pay");
  const [csColor, setCsColor] = useState<string>("#0D9488");
  const [csPlace, setCsPlace] = useState("");
  const [csDate, setCsDate] = useState(new Date().toISOString().slice(0, 10));
  const [csNote, setCsNote] = useState("");

  // --- New Vehicle Transfer creator state ---
  const [nvMode, setNvMode] = useState<TransportMode>("avto");
  const [nvColor, setNvColor] = useState<string>(() => pickNextLegColor(legs.map((l) => l.color)));
  const [nvHub, setNvHub] = useState("");
  const [nvTo, setNvTo] = useState(trip.to || "");
  const [nvVehicle, setNvVehicle] = useState("");
  const [nvDriver, setNvDriver] = useState("");
  const [nvCarrier, setNvCarrier] = useState("");
  const [nvReason, setNvReason] = useState("Yolda nəqliyyat dəyişimi / yükötürmə");
  const [nvStart, setNvStart] = useState(new Date().toISOString().slice(0, 10));
  const [nvCost, setNvCost] = useState("");

  // --- Quick Stage Expense strip state ---
  const [showQuickExp, setShowQuickExp] = useState(false);
  const [qExpCat, setQExpCat] = useState("Yanacaq");
  const [qExpAmt, setQExpAmt] = useState("");
  const [qExpCur, setQExpCur] = useState(trip.cur || "USD");
  const [qExpNote, setQExpNote] = useState("");

  // --- Quick Payment state ---
  const [payAmt, setPayAmt] = useState("");
  const [payMethod, setPayMethod] = useState("Köçürmə");
  const [payNote, setPayNote] = useState("");

  // --- Road Event state ---
  const [evType, setEvType] = useState("Sərhəd keçidi");
  const [evPlace, setEvPlace] = useState("");
  const [evNote, setEvNote] = useState("");

  // --- Bottom Order Edit drafts ---
  const [editClient, setEditClient] = useState(trip.client || "");
  const [editFrom, setEditFrom] = useState(trip.from || "");
  const [editTo, setEditTo] = useState(trip.to || "");
  const [editVia, setEditVia] = useState(trip.via || "");
  const [editLoad, setEditLoad] = useState(trip.load || "");
  const [editPrice, setEditPrice] = useState(String(trip.price ?? 0));
  const [editCur, setEditCur] = useState(trip.cur || "USD");
  const [editTir, setEditTir] = useState(trip.tirNo || "");
  const [editCargoName, setEditCargoName] = useState(trip.cargo?.name || "");
  const [editCargoKg, setEditCargoKg] = useState(String(trip.cargo?.kg ?? 0));
  const [editCargoM3, setEditCargoM3] = useState(String(trip.cargo?.m3 ?? 0));
  const [editCargoPcs, setEditCargoPcs] = useState(String(trip.cargo?.pcs ?? 0));

  // Sync draft inputs whenever selection or trip changes
  const selectedKey = selectionToKey(selected);
  const selectedNodeIdx = nodes.findIndex((n) => n.key === selectedKey);
  const selectedNode = selectedNodeIdx >= 0 ? nodes[selectedNodeIdx] : nodes[0];

  useEffect(() => {
    setEditClient(trip.client || "");
    setEditFrom(trip.from || "");
    setEditTo(trip.to || "");
    setEditVia(trip.via || "");
    setEditLoad(trip.load || "");
    setEditPrice(String(trip.price ?? 0));
    setEditCur(trip.cur || "USD");
    setEditTir(trip.tirNo || "");
    setEditCargoName(trip.cargo?.name || "");
    setEditCargoKg(String(trip.cargo?.kg ?? 0));
    setEditCargoM3(String(trip.cargo?.m3 ?? 0));
    setEditCargoPcs(String(trip.cargo?.pcs ?? 0));
  }, [trip]);

  useEffect(() => {
    if (selected.kind === "prep" || selected.kind === "close") {
      const entry = tl[selected.stageIdx] || {};
      setStageDate(entry.date || new Date().toISOString().slice(0, 10));
      setStageTime(entry.time || "10:00");
      setStagePlace(entry.place || "");
      setStageNote(entry.note || "");
    } else if (selected.kind === "custom") {
      const cs = customStages.find((x) => x.id === selected.customId);
      if (cs) {
        setStageDate(cs.date || new Date().toISOString().slice(0, 10));
        setStageTime(cs.time || "10:00");
        setStagePlace(cs.place || "");
        setStageNote(cs.note || "");
      }
    } else if (selected.kind === "leg") {
      const lg = legs.find((x) => x.id === selected.legId);
      if (lg) {
        setLegFromDraft(lg.from);
        setLegToDraft(lg.to);
        setLegVehDraft(lg.vehicle);
        setLegDrvDraft(lg.driver);
        setLegCarDraft(lg.carrier);
        setLegStartDraft(lg.startDate || "");
        setLegEndDraft(lg.endDate || "");
        setLegHubDraft(lg.transferHub || "");
        setLegReasonDraft(lg.transferReason || "");
        setLegNoteDraft(lg.note || "");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey, trip.id]);

  // Helpers to update this trip atomically
  const updateTrip = (fn: (t: any) => any, msg?: string) =>
    onPersist(
      (prev) => ({
        ...prev,
        trips: prev.trips.map((t) => (t.id === trip.id ? fn(t) : t)),
      }),
      msg
    );

  const saveStandardStage = async (stageIdx: number, markDone?: boolean) => {
    const nowDate = stageDate || new Date().toISOString().slice(0, 10);
    await updateTrip((t) => {
      const nextTl =
        Array.isArray(t.tl) && t.tl.length === 9
          ? t.tl.map((x: any) => ({ ...x }))
          : UPDATE_STAGES.map((s) => ({ name: s.name, done: false, date: "", time: "", place: "", note: "" }));
      const nextDone = markDone !== undefined ? markDone : Boolean(nextTl[stageIdx]?.done);
      nextTl[stageIdx] = {
        ...nextTl[stageIdx],
        done: nextDone,
        date: nextDone ? nowDate : stageDate,
        time: stageTime,
        place: stagePlace.trim(),
        note: stageNote.trim(),
        at: nextDone ? `${nowDate} ${stageTime || "10:00"}` : "",
      };
      return { ...t, tl: nextTl };
    }, `${UPDATE_STAGES[stageIdx].name} yadda saxlanıldı ✓`);

    if (markDone === true && selectedNodeIdx >= 0 && selectedNodeIdx < nodes.length - 1) {
      setSelected(nodes[selectedNodeIdx + 1].selection);
    }
  };

  const toggleDoc = async (docKey: string) => {
    await updateTrip((t) => {
      const docs = { ...(t.docs || {}) };
      const cur = docs[docKey] || {};
      docs[docKey] = {
        ...cur,
        got: !cur.got,
        date: !cur.got ? new Date().toISOString().slice(0, 10) : cur.date || "",
      };
      return { ...t, docs };
    }, "Sənəd statusu yeniləndi ✓");
  };

  const setLegStatus = async (legId: string, nextStatus: TransportLeg["status"], advanceSelection = false) => {
    await updateTrip((t) => {
      const nextLegs = getTripLegs(t).map((lg) => (lg.id === legId ? { ...lg, status: nextStatus } : lg));
      return { ...t, legs: nextLegs, tl: syncTripTlFromLegs(t.tl, nextLegs) };
    }, `Etap statusu «${LEG_STATUS_META[nextStatus].label}» edildi ✓`);

    if (advanceSelection && selectedNodeIdx >= 0 && selectedNodeIdx < nodes.length - 1) {
      setSelected(nodes[selectedNodeIdx + 1].selection);
    }
  };

  const setLegColor = async (legId: string, colorHex: string) => {
    await updateTrip(
      (t) => ({
        ...t,
        legs: getTripLegs(t).map((lg) => (lg.id === legId ? { ...lg, color: colorHex } : lg)),
      }),
      "Nəqliyyat rəngi yeniləndi ✓"
    );
  };

  const saveLegDetails = async (legId: string) => {
    await updateTrip((t) => {
      const nextLegs = getTripLegs(t).map((lg) =>
        lg.id === legId
          ? {
              ...lg,
              from: legFromDraft.trim() || lg.from,
              to: legToDraft.trim() || lg.to,
              vehicle: legVehDraft.trim() || lg.vehicle,
              driver: legDrvDraft.trim(),
              carrier: legCarDraft.trim(),
              startDate: legStartDraft,
              endDate: legEndDraft,
              transferHub: legHubDraft.trim(),
              transferReason: legReasonDraft.trim(),
              note: legNoteDraft.trim(),
            }
          : lg
      );
      return {
        ...t,
        legs: nextLegs,
        veh: nextLegs.map((x) => ({ truck: x.vehicle, trailer: "", driver: x.driver, carrier: x.carrier })),
      };
    }, "Nəqliyyat etap məlumatları yadda saxlanıldı ✓");
  };

  const removeLeg = async (legId: string) => {
    if (legs.length <= 1) {
      onNotify("Reysdə ən azı 1 nəqliyyat etapı olmalıdır.");
      return;
    }
    await updateTrip((t) => {
      const remaining = getTripLegs(t)
        .filter((l) => l.id !== legId)
        .map((l, idx) => ({ ...l, seq: idx + 1 }));
      return {
        ...t,
        legs: remaining,
        tl: syncTripTlFromLegs(t.tl, remaining),
        veh: remaining.map((l) => ({ truck: l.vehicle, trailer: "", driver: l.driver, carrier: l.carrier })),
      };
    }, "Nəqliyyat etapı silindi.");
    setSelected({ kind: "prep", stageIdx: 0 });
  };

  const handleCreateCustomStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csName.trim()) {
      onNotify("Yeni etapın adını yazın.");
      return;
    }
    const newCs: CustomTripStage = {
      id: `cst-${Date.now()}`,
      name: csName.trim(),
      short: (csShort.trim() || csName.trim()).slice(0, 14),
      anchor: csAnchor,
      color: csColor,
      done: false,
      date: csDate,
      time: new Date().toTimeString().slice(0, 5),
      place: csPlace.trim(),
      note: csNote.trim(),
    };
    await updateTrip(
      (t) => ({
        ...t,
        customStages: [...getTripCustomStages(t), newCs],
      }),
      `Yeni etap «${newCs.name}» əlavə edildi ✓`
    );
    setCsName("");
    setCsShort("");
    setCsPlace("");
    setCsNote("");
    setActiveCreator("none");
    setSelected({ kind: "custom", customId: newCs.id });
  };

  const saveCustomStage = async (customId: string, markDone?: boolean, patchColor?: string) => {
    await updateTrip((t) => ({
      ...t,
      customStages: getTripCustomStages(t).map((cs) =>
        cs.id === customId
          ? {
              ...cs,
              done: markDone !== undefined ? markDone : cs.done,
              color: patchColor || cs.color,
              date: stageDate,
              time: stageTime,
              place: stagePlace.trim(),
              note: stageNote.trim(),
            }
          : cs
      ),
    }), "Özəl etap yeniləndi ✓");

    if (markDone === true && selectedNodeIdx >= 0 && selectedNodeIdx < nodes.length - 1) {
      setSelected(nodes[selectedNodeIdx + 1].selection);
    }
  };

  const deleteCustomStage = async (customId: string) => {
    await updateTrip(
      (t) => ({
        ...t,
        customStages: getTripCustomStages(t).filter((cs) => cs.id !== customId),
      }),
      "Özəl etap silindi."
    );
    setSelected({ kind: "prep", stageIdx: 0 });
  };

  const handleAddNewVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    const hub = nvHub.trim();
    const vehicle = nvVehicle.trim();
    if (!hub || !vehicle) {
      onNotify("Ötürmə məntəqəsini və yeni nəqliyyat nömrəsini yazın.");
      return;
    }
    const dest = nvTo.trim() || trip.to || hub;
    const costNum = Number(nvCost || 0);
    const newLegId = `leg-${trip.id}-${Date.now()}`;

    await updateTrip((t) => {
      const curLegs = getTripLegs(t);
      const updatedLegs = curLegs.map((lg, i) =>
        i === curLegs.length - 1
          ? {
              ...lg,
              to: hub,
              transferHub: hub,
              transferReason: nvReason.trim() || "Yolda nəqliyyat dəyişimi",
              endDate: lg.endDate || nvStart,
              status: lg.status === "planned" ? ("completed" as const) : lg.status,
            }
          : lg
      );
      const chosenColor = nvColor || pickNextLegColor(updatedLegs.map((x) => x.color));
      const appended: TransportLeg = {
        id: newLegId,
        seq: updatedLegs.length + 1,
        mode: nvMode,
        color: chosenColor,
        from: hub,
        to: dest,
        vehicle,
        driver: nvDriver.trim(),
        carrier: nvCarrier.trim() || "UYOL Partner",
        status: "loaded",
        startDate: nvStart,
        endDate: "",
        transferHub: "",
        transferReason: "",
        note: `${TRANSPORT_MODE_META[nvMode].label} ilə davam edir`,
      };
      const finalLegs = [...updatedLegs, appended];
      const nextExp = [...(t.exp || [])];
      if (costNum > 0) {
        nextExp.push({
          id: `exp-tr-${Date.now()}`,
          date: nvStart,
          cat: "Yükötürmə / Etap xərci",
          amt: costNum,
          cur: t.cur || "USD",
          stageKey: `leg-${newLegId}-loaded`,
          note: `Etap ${finalLegs.length} (${TRANSPORT_MODE_META[nvMode].short}: ${hub} → ${dest})`,
        });
      }
      const nextEv = [
        ...(t.ev || []),
        {
          date: nvStart,
          time: new Date().toTimeString().slice(0, 5),
          type: "Nəqliyyat dəyişimi",
          place: hub,
          note: `${updatedLegs[updatedLegs.length - 1].vehicle} → ${vehicle} (${TRANSPORT_MODE_META[nvMode].short})`,
        },
      ];
      return {
        ...t,
        legs: finalLegs,
        tl: syncTripTlFromLegs(t.tl, finalLegs),
        veh: finalLegs.map((x) => ({ truck: x.vehicle, trailer: "", driver: x.driver, carrier: x.carrier })),
        exp: nextExp,
        ev: nextEv,
      };
    }, `Yeni nəqliyyata keçid qeydə alındı (${hub} · ${TRANSPORT_MODE_META[nvMode].short}) ✓`);

    setNvHub("");
    setNvVehicle("");
    setNvDriver("");
    setNvCarrier("");
    setNvCost("");
    setNvColor(pickNextLegColor([...legs.map((l) => l.color), nvColor]));
    setActiveCreator("none");
    setSelected({ kind: "leg", legId: newLegId, step: "loaded" });
  };

  const handleAddQuickExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qExpAmt) return;
    const item = {
      id: `exp-${Date.now()}`,
      cat: qExpCat,
      amt: Number(qExpAmt),
      cur: qExpCur || trip.cur || "USD",
      note: qExpNote.trim(),
      stageKey: selectedKey || "",
      date: new Date().toISOString().slice(0, 10),
    };
    await updateTrip(
      (t) => ({ ...t, exp: [...(t.exp || []), item] }),
      `${qExpAmt} ${item.cur} xərc əlavə edildi ✓`
    );
    setQExpAmt("");
    setQExpNote("");
    setShowQuickExp(false);
  };

  const deleteExpense = async (expId: string) => {
    await updateTrip(
      (t) => ({ ...t, exp: (t.exp || []).filter((x: any) => x.id !== expId) }),
      "Xərc silindi."
    );
  };

  const handleAddPayment = async (e: React.FormEvent, overrideAmt?: number) => {
    e.preventDefault();
    const val = overrideAmt !== undefined ? overrideAmt : Number(payAmt);
    if (!val || val <= 0) return;
    const item = {
      id: `pay-${Date.now()}`,
      dir: "in",
      amt: val,
      cur: trip.cur || "USD",
      m: payMethod,
      note: payNote.trim() || (overrideAmt !== undefined ? "Tam ödəniş" : "Ödəniş"),
      date: new Date().toISOString().slice(0, 10),
    };
    await updateTrip(
      (t) => ({ ...t, pay: [...(t.pay || []), item] }),
      `${val} ${item.cur} müştəri ödənişi qeydə alındı ✓`
    );
    setPayAmt("");
    setPayNote("");
  };

  const deletePayment = async (payId: string) => {
    await updateTrip(
      (t) => ({ ...t, pay: (t.pay || []).filter((x: any) => x.id !== payId) }),
      "Ödəniş silindi."
    );
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evPlace.trim()) return;
    const item = {
      date: new Date().toISOString().slice(0, 10),
      time: new Date().toTimeString().slice(0, 5),
      type: evType,
      place: evPlace.trim(),
      note: evNote.trim(),
    };
    await updateTrip(
      (t) => ({ ...t, ev: [...(t.ev || []), item] }),
      "Yol hadisəsi qeydə alındı ✓"
    );
    setEvPlace("");
    setEvNote("");
  };

  const saveOrderBasic = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateTrip(
      (t) => ({
        ...t,
        client: editClient.trim(),
        from: editFrom.trim(),
        to: editTo.trim(),
        via: editVia.trim(),
        load: editLoad,
        price: Number(editPrice || 0),
        cur: editCur,
        tirNo: editTir.trim(),
        cargo: {
          ...(t.cargo || {}),
          name: editCargoName.trim(),
          kg: Number(editCargoKg || 0),
          m3: Number(editCargoM3 || 0),
          pcs: Number(editCargoPcs || 0),
        },
      }),
      `${trip.id} sifariş məlumatları yeniləndi ✓`
    );
  };

  const stageExpenses = (trip.exp || []).filter((ex: any) => !selectedKey || ex.stageKey === selectedKey);
  const selectedLeg = selected.kind === "leg" ? legs.find((l) => l.id === selected.legId) || null : null;
  const selectedCustom = selected.kind === "custom" ? customStages.find((c) => c.id === selected.customId) || null : null;
  const marginPct = fin.price > 0 ? (fin.net / fin.price) * 100 : 0;

  return (
    <div className="space-y-4" onClick={() => openColorLegId && setOpenColorLegId(null)}>
      {/* 1. BREADCRUMB & HEADER BAR (Logistika V.reys spirit) */}
      <div className="uyol-card p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-[12px] text-[#64748B]">
              <button
                type="button"
                onClick={onBack}
                className="px-2.5 py-1 rounded-[8px] bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[#1E1E1E] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Reyslərə qayıt
              </button>
              <span>/</span>
              <span className="font-mono font-bold text-[#1E1E1E]">{trip.id}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <h2 className="text-[20px] font-extrabold text-[#1E1E1E]">
                {trip.id} · {trip.from} → {trip.to}
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  isClosed ? "bg-emerald-100 text-emerald-900" : "bg-[#F5FBD1] text-[#1E1E1E] border border-[#DDF32C]"
                }`}
              >
                {getTripStageLabel(trip)}
              </span>
              {trip.tirNo && (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-mono font-bold">
                  TIR № {trip.tirNo}
                </span>
              )}
            </div>

            <div className="text-[12.5px] text-[#555555] flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <b className="text-[#1E1E1E]">{trip.client || "—"}</b>
              <span>· {trip.cargo?.name || "Yük"}</span>
              {trip.cargo?.kg ? <span>· {(Number(trip.cargo.kg) / 1000).toFixed(1)} t</span> : null}
              {trip.cargo?.m3 ? <span>· {trip.cargo.m3} m³</span> : null}
              {trip.load && <span>· Yükləmə: {trip.load}</span>}
              {trip.mgr && <span>· Menecer: {trip.mgr}</span>}
            </div>
          </div>

          {/* Primary Creation Buttons right in Details Header! */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCsColor(pickNextLegColor([...legs.map((l) => l.color), ...customStages.map((c) => c.color)]));
                setActiveCreator(activeCreator === "custom_stage" ? "none" : "custom_stage");
              }}
              className={`px-3.5 py-2 rounded-[10px] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeCreator === "custom_stage"
                  ? "bg-[#1E1E1E] text-[#DDF32C]"
                  : "bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[#1E1E1E]"
              }`}
            >
              <PlusCircle className="w-4 h-4" /> + Yeni Etap Yarat
            </button>

            <button
              type="button"
              onClick={() => {
                setNvColor(pickNextLegColor(legs.map((l) => l.color)));
                setNvTo(trip.to || "");
                setActiveCreator(activeCreator === "new_vehicle" ? "none" : "new_vehicle");
              }}
              className={`px-3.5 py-2 rounded-[10px] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeCreator === "new_vehicle"
                  ? "bg-[#1E1E1E] text-[#DDF32C]"
                  : "uyol-btn-primary"
              }`}
            >
              <Repeat className="w-4 h-4" /> Yeni Nəqliyyata Keçid
            </button>

            <button
              type="button"
              onClick={() => onDeleteTrip(trip.id)}
              className="p-2 rounded-[10px] bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer"
              title="Reysi sil"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Clickable Vehicle Color Chips Legend */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#ECECF2] text-[11px]">
          <span className="font-bold text-[#64748B] mr-1">Nəqliyyatlar ({legs.length}):</span>
          {legs.map((lg, idx) => {
            const popOpen = openColorLegId === lg.id;
            const isLime = lg.color.toUpperCase() === "#DDF32C";
            return (
              <div key={lg.id} className="relative inline-flex items-center">
                <div
                  className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full border bg-white text-[#1E1E1E] font-semibold"
                  style={{ borderColor: isLime ? "#CBD5E1" : `${lg.color}99` }}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenColorLegId(popOpen ? null : lg.id);
                    }}
                    title="Bu nəqliyyatın rəngini dəyişin"
                    className="w-4.5 h-4.5 rounded-full border border-[#1E1E1E]/25 flex items-center justify-center cursor-pointer hover:scale-110 transition-transform"
                    style={{ backgroundColor: lg.color, color: getContrastText(lg.color) }}
                  >
                    <ModeIcon mode={lg.mode} className="w-2.5 h-2.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelected({ kind: "leg", legId: lg.id, step: lg.status === "completed" ? "completed" : lg.status === "in_transit" ? "in_transit" : "loaded" })}
                    className="inline-flex items-center gap-1 cursor-pointer hover:underline"
                  >
                    <span className="font-bold">
                      {legs.length > 1 ? `${idx + 1}. ` : ""}
                      {TRANSPORT_MODE_META[lg.mode].short}
                    </span>
                    <span className="font-mono text-[#475569]">{lg.vehicle}</span>
                    <span className="text-[10px] text-[#64748B]">({lg.from} → {lg.to})</span>
                  </button>
                </div>
                {popOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute left-0 top-full mt-1.5 z-40 bg-white rounded-[11px] border border-[#1E1E1E] shadow-xl p-2.5 w-[235px] space-y-1.5"
                  >
                    <div className="text-[10.5px] font-bold text-[#1E1E1E]">Rəng seçin ({TRANSPORT_MODE_META[lg.mode].short})</div>
                    <ColorSwatchBar
                      value={lg.color}
                      compact
                      onChange={(hex) => {
                        setLegColor(lg.id, hex);
                        setOpenColorLegId(null);
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* 2. INTERACTIVE 1-ROW COLORED TRACK (Click any stage to manage it below!) */}
        <div className="pt-2 border-t border-[#ECECF2]">
          <UnifiedSingleRowTrack
            trip={trip}
            legs={legs}
            selected={selected}
            onSelectNode={(sel) => {
              setSelected(sel);
              setActiveCreator("none");
            }}
          />
        </div>
      </div>

      {/* ====================================================================
          CREATOR PANEL A: + YENİ ETAP YARAT (Custom Stage anywhere in track)
         ==================================================================== */}
      {activeCreator === "custom_stage" && (
        <form
          onSubmit={handleCreateCustomStage}
          className="uyol-card p-5 border-2 border-[#1E1E1E] bg-[#FAFBFD] space-y-3.5 text-[12.5px]"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold uppercase text-[#0284C7]">YENİ ETAP YARAT</div>
              <h3 className="text-[16px] font-extrabold text-[#1E1E1E]">Reysin xəttinə əlavə etap / məntəqə əlavə et</h3>
            </div>
            <button type="button" onClick={() => setActiveCreator("none")} className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-[#64748B]">Sürətli şablonlar:</span>
            {QUICK_CUSTOM_STAGE_PRESETS.map((pr) => (
              <button
                key={pr.name}
                type="button"
                onClick={() => {
                  setCsName(pr.name);
                  setCsShort(pr.short);
                }}
                className="px-2.5 py-1 rounded-full bg-white border border-[#DCE0EC] hover:border-[#1E1E1E] text-[11px] font-semibold cursor-pointer"
              >
                + {pr.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Etapın adı *</label>
              <input
                value={csName}
                onChange={(e) => setCsName(e.target.value)}
                placeholder="məs: Sarp gömrük yoxlaması"
                required
                className="uyol-input w-full px-3 py-2 bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Qısa ad (xəttdə görünən)</label>
              <input
                value={csShort}
                onChange={(e) => setCsShort(e.target.value)}
                placeholder="məs: Gömrük"
                className="uyol-input w-full px-3 py-2 bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Xəttdə harada yerləşsin?</label>
              <select value={csAnchor} onChange={(e) => setCsAnchor(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                <option value="after_prep">Sənədlərdən sonra (daşıma öncəsi)</option>
                {legs.map((lg, i) => (
                  <option key={lg.id} value={`leg:${lg.id}`}>
                    Etap {i + 1} ({TRANSPORT_MODE_META[lg.mode].short} · {lg.vehicle}) sonrası
                  </option>
                ))}
                <option value="before_pay">Ödənişdən əvvəl (boşaltma sonrası)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Yer / Məntəqə</label>
              <input
                value={csPlace}
                onChange={(e) => setCsPlace(e.target.value)}
                placeholder="məs: Poti / Qırmızı Körpü"
                className="uyol-input w-full px-3 py-2 bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Plan Tarixi</label>
              <input type="date" value={csDate} onChange={(e) => setCsDate(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Qeyd / İzah</label>
              <input value={csNote} onChange={(e) => setCsNote(e.target.value)} placeholder="Bu etapda nə edilməlidir..." className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Etapın Rəngi</label>
              <ColorSwatchBar value={csColor} compact onChange={setCsColor} />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setActiveCreator("none")} className="uyol-btn-secondary px-4 py-2 text-[12px] cursor-pointer">
              Ləğv et
            </button>
            <button type="submit" disabled={saving} className="uyol-btn-primary px-5 py-2 text-[12px] font-extrabold cursor-pointer">
              + Etapı Xəttə Əlavə Et
            </button>
          </div>
        </form>
      )}

      {/* ====================================================================
          CREATOR PANEL B: YENİ NƏQLİYYATA KEÇİD (Unlimited Vehicle Transfer)
         ==================================================================== */}
      {activeCreator === "new_vehicle" && (
        <form
          onSubmit={handleAddNewVehicle}
          className="uyol-card p-5 border-2 border-[#1E1E1E] bg-[#FAFBFD] space-y-3.5 text-[12.5px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold uppercase text-[#0284C7]">MULTİMODAL NƏQLİYYAT KEÇİDİ</div>
              <h3 className="text-[16px] font-extrabold text-[#1E1E1E]">
                Yeni nəqliyyat vasitəsinə keçid ({legs[legs.length - 1]?.vehicle} → Yeni nəqliyyat)
              </h3>
            </div>
            <button type="button" onClick={() => setActiveCreator("none")} className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(TRANSPORT_MODE_META) as TransportMode[]).map((mk) => (
                <button
                  key={mk}
                  type="button"
                  onClick={() => setNvMode(mk)}
                  className={`px-3 py-1.5 rounded-[9px] text-[11.5px] font-bold inline-flex items-center gap-1.5 border cursor-pointer ${
                    nvMode === mk
                      ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]"
                      : "bg-white border-[#D8DCE6] text-[#333333] hover:border-[#1E1E1E]"
                  }`}
                >
                  <ModeIcon mode={mk} className="w-3.5 h-3.5" />
                  {TRANSPORT_MODE_META[mk].label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-[#555555]">Yeni nəqliyyatın rəngi:</span>
              <ColorSwatchBar value={nvColor} compact onChange={setNvColor} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Ötürmə Məntəqəsi / Terminal *</label>
              <input
                value={nvHub}
                onChange={(e) => setNvHub(e.target.value)}
                placeholder="məs: Sarp, Poti Limanı, Bakı-Keşlə"
                required
                className="uyol-input w-full px-3 py-2 bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Yeni Etapın Təyinatı</label>
              <input value={nvTo} onChange={(e) => setNvTo(e.target.value)} placeholder={trip.to} className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Yeni Nəqliyyat / Vaqon / Gəmi № *</label>
              <input
                value={nvVehicle}
                onChange={(e) => setNvVehicle(e.target.value)}
                placeholder={TRANSPORT_MODE_META[nvMode].vehiclePlaceholder}
                list="det-fleet-plates"
                required
                className="uyol-input w-full px-3 py-2 bg-white font-mono"
              />
              <datalist id="det-fleet-plates">
                {state.trucks.map((v) => (
                  <option key={v.plate} value={`${v.plate}${v.trailer ? ` / ${v.trailer}` : ""}`} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Sürücü / Ekipaj</label>
              <input value={nvDriver} onChange={(e) => setNvDriver(e.target.value)} placeholder="Ad Soyad / Operator" className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Daşıyıcı Şirkət</label>
              <input value={nvCarrier} onChange={(e) => setNvCarrier(e.target.value)} placeholder="məs: ADY Express / Maersk" className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Keçid Səbəbi</label>
              <input value={nvReason} onChange={(e) => setNvReason(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Ötürmə Tarixi</label>
              <input type="date" value={nvStart} onChange={(e) => setNvStart(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Yükötürmə / Etap Xərci ({trip.cur || "USD"})</label>
              <input type="number" step="any" value={nvCost} onChange={(e) => setNvCost(e.target.value)} placeholder="0" className="uyol-input w-full px-3 py-2 bg-white" />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setActiveCreator("none")} className="uyol-btn-secondary px-4 py-2 text-[12px] cursor-pointer">
              Ləğv et
            </button>
            <button type="submit" disabled={saving} className="uyol-btn-primary px-5 py-2 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer">
              <Repeat className="w-4 h-4" /> Yeni Nəqliyyata Keçidi Təsdiqlə
            </button>
          </div>
        </form>
      )}

      {/* ====================================================================
          3. ACTIVE SELECTED STAGE WORKBENCH (Logistika nextCard / stagePanel!)
         ==================================================================== */}
      <div
        className="uyol-card p-5 space-y-4 border-2"
        style={{
          borderColor:
            selected.kind === "leg" && selectedLeg
              ? selectedLeg.color.toUpperCase() === "#DDF32C"
                ? "#1E1E1E"
                : selectedLeg.color
              : selected.kind === "custom" && selectedCustom
                ? selectedCustom.color
                : "#1E1E1E",
        }}
      >
        {/* Workbench Header + Prev / Next Stage Navigation */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ECECF2] pb-3.5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-bold text-[#64748B]">
              <span>
                Addım {(selectedNodeIdx >= 0 ? selectedNodeIdx : 0) + 1} / {nodes.length}
              </span>
              {selected.kind === "leg" && selectedLeg && (
                <span
                  className="px-2 py-0.5 rounded-full text-[10.5px] font-extrabold inline-flex items-center gap-1"
                  style={{ backgroundColor: selectedLeg.color, color: getContrastText(selectedLeg.color) }}
                >
                  <ModeIcon mode={selectedLeg.mode} className="w-3 h-3" />
                  {TRANSPORT_MODE_META[selectedLeg.mode].label} · {selectedLeg.vehicle}
                </span>
              )}
              {selected.kind === "custom" && selectedCustom && (
                <span
                  className="px-2 py-0.5 rounded-full text-[10.5px] font-extrabold"
                  style={{ backgroundColor: selectedCustom.color, color: getContrastText(selectedCustom.color) }}
                >
                  Özəl Etap
                </span>
              )}
            </div>

            <h3 className="text-[20px] font-extrabold text-[#1E1E1E]">
              {selected.kind === "prep" || selected.kind === "close"
                ? UPDATE_STAGES[selected.stageIdx].name
                : selected.kind === "custom" && selectedCustom
                  ? selectedCustom.name
                  : selected.kind === "leg" && selectedLeg
                    ? `${selectedNode?.label} — ${selectedLeg.from} → ${selectedLeg.to}`
                    : "Etap"}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-3 py-1 rounded-full text-[11.5px] font-bold ${
                selectedNode?.done
                  ? "bg-emerald-100 text-emerald-900"
                  : selectedNode?.isCurrent
                    ? "bg-[#DDF32C] text-[#1E1E1E]"
                    : "bg-[#F2F2F7] text-[#555555]"
              }`}
            >
              {selectedNode?.done ? "Tamamlanıb ✓" : selectedNode?.isCurrent ? "İndiki mərhələ" : "Gözləyir"}
            </span>

            {selectedNodeIdx > 0 && (
              <button
                type="button"
                onClick={() => setSelected(nodes[selectedNodeIdx - 1].selection)}
                className="uyol-btn-secondary px-2.5 py-1.5 text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Əvvəlki
              </button>
            )}
            {selectedNodeIdx >= 0 && selectedNodeIdx < nodes.length - 1 && (
              <button
                type="button"
                onClick={() => setSelected(nodes[selectedNodeIdx + 1].selection)}
                className="uyol-btn-secondary px-2.5 py-1.5 text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                Növbəti <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* STAGE EXPENSE MINI STRIP (Just like Logistika's xStrip!) */}
        <div className="rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0] px-3.5 py-2.5 space-y-2.5 text-[12px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-[#1E1E1E] inline-flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[#0284C7]" />
                Bu mərhələnin xərcləri ({stageExpenses.length}):
              </span>
              {stageExpenses.length === 0 ? (
                <span className="text-[#64748B]">Hələ xərc yazılmayıb</span>
              ) : (
                stageExpenses.map((ex: any) => (
                  <span key={ex.id} className="px-2 py-0.5 rounded-full bg-white border border-[#DCE0EC] font-semibold">
                    {ex.cat}: <b>{ex.amt} {ex.cur || fin.cur}</b>
                  </span>
                ))
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowQuickExp((v) => !v)}
              className="px-2.5 py-1 rounded-[8px] bg-white border border-[#D4DAE8] hover:border-[#1E1E1E] text-[#1E1E1E] text-[11px] font-bold cursor-pointer"
            >
              {showQuickExp ? "Bağla" : "+ Xərc yaz"}
            </button>
          </div>

          {showQuickExp && (
            <form onSubmit={handleAddQuickExpense} className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-2 border-t border-[#E4E7F0]">
              <select value={qExpCat} onChange={(e) => setQExpCat(e.target.value)} className="uyol-input px-2.5 py-1.5 bg-white">
                <option value="Yanacaq">Yanacaq</option>
                <option value="Yükötürmə / Kran">Yükötürmə / Kran</option>
                <option value="Gömrük / Sərhəd">Gömrük / Sərhəd</option>
                <option value="Yol rüsumu">Yol rüsumu</option>
                <option value="Dəniz / Bərə fraxtı">Dəniz / Bərə fraxtı</option>
                <option value="Dəmiryolu tarifi">Dəmiryolu tarifi</option>
                <option value="Daşıyıcı haqqı">Daşıyıcı haqqı</option>
                <option value="Digər">Digər</option>
              </select>
              <input
                type="number"
                step="any"
                required
                value={qExpAmt}
                onChange={(e) => setQExpAmt(e.target.value)}
                placeholder="Məbləğ"
                className="uyol-input px-2.5 py-1.5 bg-white font-bold"
              />
              <select value={qExpCur} onChange={(e) => setQExpCur(e.target.value)} className="uyol-input px-2.5 py-1.5 bg-white">
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="AZN">AZN</option>
                <option value="TRY">TRY</option>
              </select>
              <input
                value={qExpNote}
                onChange={(e) => setQExpNote(e.target.value)}
                placeholder="Qısa izah..."
                className="uyol-input px-2.5 py-1.5 bg-white"
              />
              <button type="submit" disabled={saving} className="uyol-btn-primary px-3 py-1.5 font-bold cursor-pointer">
                Yaz ✓
              </button>
            </form>
          )}
        </div>

        {/* BODY A: PREP (0..3) OR CLOSURE (7..8) STAGE */}
        {(selected.kind === "prep" || selected.kind === "close") && (
          <div className="space-y-4 text-[12.5px]">
            {/* Editable Date, Time, Place, Note */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Tarix</label>
                <input type="date" value={stageDate} onChange={(e) => setStageDate(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Saat</label>
                <input type="time" value={stageTime} onChange={(e) => setStageTime(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Yer / Məntəqə</label>
                <input
                  value={stagePlace}
                  onChange={(e) => setStagePlace(e.target.value)}
                  placeholder="Şəhər / Terminal"
                  className="uyol-input w-full px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Qeyd</label>
                <input
                  value={stageNote}
                  onChange={(e) => setStageNote(e.target.value)}
                  placeholder="Bu mərhələ üzrə qeyd..."
                  className="uyol-input w-full px-3 py-2"
                />
              </div>
            </div>

            {/* Stage-Specific Interactive Checklist Documents */}
            {STAGE_CHECKLIST_DOCS[selected.stageIdx] && (
              <div className="space-y-2">
                <div className="font-bold text-[#1E1E1E] inline-flex items-center gap-1.5">
                  <FileCheck2 className="w-4 h-4 text-[#0284C7]" />
                  <span>Bu mərhələnin sənəd &amp; yoxlama siyahısı</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {STAGE_CHECKLIST_DOCS[selected.stageIdx].map((doc) => {
                    const st = (trip.docs || {})[doc.key] || {};
                    const checked = Boolean(st.got);
                    return (
                      <label
                        key={doc.key}
                        className={`p-3 rounded-[10px] border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          checked
                            ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                            : "bg-white border-[#E4E7F0] hover:border-[#1E1E1E]"
                        }`}
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDoc(doc.key)}
                            className="w-4 h-4 accent-[#1E1E1E]"
                          />
                          <span className="font-semibold">
                            {doc.label}{" "}
                            {doc.required && <span className="text-red-600">*</span>}
                          </span>
                        </span>
                        <span className="text-[11px] font-bold text-[#64748B]">
                          {checked ? `✓ ${st.date || "Hazır"}` : "Gözləyir"}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Stage 7 (Ödəniş): Inline Payment Recorder */}
            {selected.stageIdx === 7 && (
              <div className="p-4 rounded-[12px] bg-[#F6F7FB] border border-[#DCE0EC] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-extrabold text-[#1E1E1E] inline-flex items-center gap-1.5">
                    <DollarSign className="w-4 h-4 text-emerald-600" />
                    Müştəri Ödənişi: {fin.paidIn.toLocaleString()} / {fin.price.toLocaleString()} {fin.cur}
                  </div>
                  {fin.debt > 0.5 ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-extrabold text-[11.5px]">
                      Qalıq borc: {fin.debt.toLocaleString()} {fin.cur}
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-extrabold text-[11.5px]">
                      Tam ödənilib ✓
                    </span>
                  )}
                </div>
                <div className="w-full h-2 rounded-full bg-[#E2E5EE] overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${Math.min(100, fin.price > 0 ? (fin.paidIn / fin.price) * 100 : 0)}%` }}
                  />
                </div>
                {fin.debt > 0.5 && (
                  <form onSubmit={(e) => handleAddPayment(e)} className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      step="any"
                      value={payAmt}
                      onChange={(e) => setPayAmt(e.target.value)}
                      placeholder={`Məbləğ (${fin.cur})`}
                      className="uyol-input w-40 px-3 py-1.5 bg-white font-bold"
                    />
                    <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="uyol-input px-3 py-1.5 bg-white">
                      <option value="Köçürmə">Köçürmə</option>
                      <option value="Nağd">Nağd</option>
                    </select>
                    <input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="Qeyd..." className="uyol-input flex-1 min-w-[140px] px-3 py-1.5 bg-white" />
                    <button type="submit" disabled={saving} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
                      + Ödəniş Qeyd Et
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={(e) => handleAddPayment(e, fin.debt)}
                      className="px-3.5 py-1.5 rounded-[9px] bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                    >
                      Qalığı Tam Ödə ({fin.debt} {fin.cur}) ✓
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Stage 8 (Bağlandı): Final P&L Summary */}
            {selected.stageIdx === 8 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-[12px] bg-[#1E1E1E] text-white">
                <div>
                  <div className="text-[11px] text-[#CFCFD8]">Ümumi Qiymət</div>
                  <div className="text-[18px] font-extrabold">{fin.price.toLocaleString()} {fin.cur}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#CFCFD8]">Cəmi Xərclər</div>
                  <div className="text-[18px] font-extrabold text-amber-300">−{fin.costs.toLocaleString()} {fin.cur}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#DDF32C]">Xalis Mənfəət</div>
                  <div className="text-[18px] font-extrabold text-[#DDF32C]">{fin.net.toLocaleString()} {fin.cur}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#CFCFD8]">Marja</div>
                  <div className="text-[18px] font-extrabold">{marginPct.toFixed(1)}%</div>
                </div>
              </div>
            )}

            {/* Primary Save & Complete Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECECF2]">
              <button
                type="button"
                disabled={saving}
                onClick={() => saveStandardStage(selected.stageIdx)}
                className="uyol-btn-secondary px-4 py-2 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> Məlumatı Yadda Saxla
              </button>

              <div className="flex items-center gap-2">
                {tl[selected.stageIdx]?.done ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveStandardStage(selected.stageIdx, false)}
                    className="px-4 py-2 rounded-[10px] border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Mərhələni Yenidən Aç
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveStandardStage(selected.stageIdx, true)}
                    className="uyol-btn-primary px-5 py-2 text-[12.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {selected.stageIdx === 8 ? "Reysi Bağla ✓" : "Bu Mərhələ Oldu ✓"}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* BODY B: TRANSPORT LEG STAGE (Yükləndi / Yolda / Ötürmə-Boşaltma) */}
        {selected.kind === "leg" && selectedLeg && (
          <div className="space-y-4 text-[12.5px]">
            {/* Leg Status Bar + Color Picker */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-[11px] bg-[#F6F7FB] border border-[#E4E7F0]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-[#555555] mr-1">Nəqliyyat statusu:</span>
                {(
                  [
                    ["planned", "Planlaşdırılıb"],
                    ["loaded", "1. Yükləndi"],
                    ["in_transit", `2. ${MODE_TRANSIT_LABEL[selectedLeg.mode]}`],
                    ["completed", "3. Təhvil / Boşaltma ✓"],
                  ] as const
                ).map(([stKey, stLbl]) => (
                  <button
                    key={stKey}
                    type="button"
                    disabled={saving}
                    onClick={() => setLegStatus(selectedLeg.id, stKey)}
                    className={`px-3 py-1.5 rounded-[9px] text-[11.5px] font-bold border cursor-pointer transition-all ${
                      selectedLeg.status === stKey
                        ? "bg-[#1E1E1E] border-[#1E1E1E] text-[#DDF32C]"
                        : "bg-white border-[#D8DCE6] text-[#333333] hover:border-[#1E1E1E]"
                    }`}
                  >
                    {stLbl}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-[#555555]">Rəngi:</span>
                <ColorSwatchBar value={selectedLeg.color} compact onChange={(hex) => setLegColor(selectedLeg.id, hex)} />
              </div>
            </div>

            {/* Editable Leg Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Çıxış nöqtəsi</label>
                <input value={legFromDraft} onChange={(e) => setLegFromDraft(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Təyinat nöqtəsi</label>
                <input value={legToDraft} onChange={(e) => setLegToDraft(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Nəqliyyat / Vaqon / Gəmi №</label>
                <input value={legVehDraft} onChange={(e) => setLegVehDraft(e.target.value)} className="uyol-input w-full px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Sürücü / Ekipaj</label>
                <input value={legDrvDraft} onChange={(e) => setLegDrvDraft(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Daşıyıcı Şirkət</label>
                <input value={legCarDraft} onChange={(e) => setLegCarDraft(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Başlama tarixi</label>
                <input type="date" value={legStartDraft} onChange={(e) => setLegStartDraft(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Çatma / Ötürmə tarixi</label>
                <input type="date" value={legEndDraft} onChange={(e) => setLegEndDraft(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Ötürmə Terminalı (Hub)</label>
                <input value={legHubDraft} onChange={(e) => setLegHubDraft(e.target.value)} placeholder="məs: Sarp / Poti" className="uyol-input w-full px-3 py-2" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Dəyişim səbəbi</label>
                <input value={legReasonDraft} onChange={(e) => setLegReasonDraft(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Qeyd</label>
                <input value={legNoteDraft} onChange={(e) => setLegNoteDraft(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECECF2]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveLegDetails(selectedLeg.id)}
                  className="uyol-btn-secondary px-4 py-2 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Etap Məlumatını Saxla
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCsAnchor(`leg:${selectedLeg.id}`);
                    setCsColor(pickNextLegColor([...legs.map((l) => l.color), ...customStages.map((c) => c.color)]));
                    setActiveCreator("custom_stage");
                  }}
                  className="px-3 py-2 rounded-[9px] bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Bundan sonra özəl etap yarat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNvColor(pickNextLegColor(legs.map((l) => l.color)));
                    setNvTo(trip.to || "");
                    setActiveCreator("new_vehicle");
                  }}
                  className="px-3 py-2 rounded-[9px] bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Repeat className="w-3.5 h-3.5" /> Yeni nəqliyyata keçid
                </button>
              </div>

              <div className="flex items-center gap-2">
                {legs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeLeg(selectedLeg.id)}
                    className="px-3 py-2 rounded-[9px] bg-red-50 hover:bg-red-100 text-red-700 text-[12px] font-bold cursor-pointer"
                  >
                    Etapı Sil
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setLegStatus(selectedLeg.id, selected.step, true)}
                  className="uyol-btn-primary px-5 py-2 text-[12.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>«{selectedNode?.label}» Oldu ✓</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* BODY C: CUSTOM USER-CREATED STAGE */}
        {selected.kind === "custom" && selectedCustom && (
          <div className="space-y-4 text-[12.5px]">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Tarix</label>
                <input type="date" value={stageDate} onChange={(e) => setStageDate(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Saat</label>
                <input type="time" value={stageTime} onChange={(e) => setStageTime(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Yer / Məntəqə</label>
                <input value={stagePlace} onChange={(e) => setStagePlace(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Rəng</label>
                <ColorSwatchBar
                  value={selectedCustom.color}
                  compact
                  onChange={(hex) => saveCustomStage(selectedCustom.id, undefined, hex)}
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-bold text-[#555555] mb-1">Qeyd</label>
                <input value={stageNote} onChange={(e) => setStageNote(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECECF2]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveCustomStage(selectedCustom.id)}
                  className="uyol-btn-secondary px-4 py-2 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Yadda Saxla
                </button>
                <button
                  type="button"
                  onClick={() => deleteCustomStage(selectedCustom.id)}
                  className="px-3 py-2 rounded-[9px] bg-red-50 hover:bg-red-100 text-red-700 text-[12px] font-bold cursor-pointer"
                >
                  Etapı Sil
                </button>
              </div>
              {selectedCustom.done ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveCustomStage(selectedCustom.id, false)}
                  className="px-4 py-2 rounded-[10px] border border-amber-300 bg-amber-50 text-amber-950 text-[12px] font-bold cursor-pointer"
                >
                  ↺ Yenidən aç
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveCustomStage(selectedCustom.id, true)}
                  className="uyol-btn-primary px-5 py-2 text-[12.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" /> Bu Etap Oldu ✓
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ====================================================================
          4. BOTTOM DETAILED SECTIONS + LIVE FINANCIAL SUMMARY (Logistika style)
         ==================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-8 uyol-card p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[#ECECF2] pb-2.5">
            {(
              [
                ["order", "Yük & Sifariş"],
                ["vehicles", `Nəqliyyatlar (${legs.length})`],
                ["expenses", `Xərclər (${(trip.exp || []).length})`],
                ["payments", `Ödənişlər (${(trip.pay || []).length})`],
                ["events", `Yol Hadisələri (${(trip.ev || []).length})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setBottomTab(k)}
                className={`px-3 py-1.5 rounded-[9px] text-[12px] font-bold cursor-pointer transition-colors ${
                  bottomTab === k
                    ? "bg-[#1E1E1E] text-[#DDF32C]"
                    : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E4E6EE]"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* BOTTOM TAB 1: YÜK & SİFARİŞ */}
          {bottomTab === "order" && (
            <form onSubmit={saveOrderBasic} className="space-y-3 text-[12.5px]">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Müştəri</label>
                  <input value={editClient} onChange={(e) => setEditClient(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Haradan</label>
                  <input value={editFrom} onChange={(e) => setEditFrom(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Haraya</label>
                  <input value={editTo} onChange={(e) => setEditTo(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Tranzit / Keçid</label>
                  <input value={editVia} onChange={(e) => setEditVia(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Yükləmə tarixi</label>
                  <input type="date" value={editLoad} onChange={(e) => setEditLoad(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">TIR Carnet №</label>
                  <input value={editTir} onChange={(e) => setEditTir(e.target.value)} className="uyol-input w-full px-3 py-2 font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Müştəri qiyməti</label>
                  <input type="number" step="any" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} className="uyol-input w-full px-3 py-2 font-bold" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Valyuta</label>
                  <select value={editCur} onChange={(e) => setEditCur(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="AZN">AZN</option>
                    <option value="TRY">TRY</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Yükün adı</label>
                  <input value={editCargoName} onChange={(e) => setEditCargoName(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Çəki (kq)</label>
                  <input type="number" value={editCargoKg} onChange={(e) => setEditCargoKg(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Həcm (m³)</label>
                  <input type="number" value={editCargoM3} onChange={(e) => setEditCargoM3(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Yer / Palet sayı</label>
                  <input type="number" value={editCargoPcs} onChange={(e) => setEditCargoPcs(e.target.value)} className="uyol-input w-full px-3 py-2" />
                </div>
              </div>
              <div className="flex justify-end">
                <button type="submit" disabled={saving} className="uyol-btn-primary px-5 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer">
                  <Save className="w-4 h-4" /> Dəyişiklikləri Saxla
                </button>
              </div>
            </form>
          )}

          {/* BOTTOM TAB 2: NƏQLİYYATLAR */}
          {bottomTab === "vehicles" && (
            <div className="space-y-2.5 text-[12px]">
              {legs.map((lg, idx) => (
                <div
                  key={lg.id}
                  onClick={() => setSelected({ kind: "leg", legId: lg.id, step: "loaded" })}
                  className="p-3 rounded-[10px] border bg-white hover:bg-[#FAFBFD] flex flex-wrap items-center justify-between gap-2 cursor-pointer"
                  style={{ borderLeftWidth: 5, borderLeftColor: lg.color }}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="px-2 py-0.5 rounded font-extrabold inline-flex items-center gap-1"
                      style={{ backgroundColor: lg.color, color: getContrastText(lg.color) }}
                    >
                      <ModeIcon mode={lg.mode} className="w-3 h-3" />
                      {idx + 1}. {TRANSPORT_MODE_META[lg.mode].short}
                    </span>
                    <span className="font-bold text-[#1E1E1E]">{lg.from} → {lg.to}</span>
                    <span className="font-mono bg-[#F4F5FA] px-2 py-0.5 rounded">{lg.vehicle}</span>
                    <span className="text-[#64748B]">{[lg.driver, lg.carrier].filter(Boolean).join(" · ")}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${LEG_STATUS_META[lg.status].pillCls}`}>
                      {LEG_STATUS_META[lg.status].label}
                    </span>
                    {legs.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeLeg(lg.id);
                        }}
                        className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  setNvColor(pickNextLegColor(legs.map((l) => l.color)));
                  setActiveCreator("new_vehicle");
                }}
                className="uyol-btn-primary px-4 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Repeat className="w-4 h-4" /> + Yeni Nəqliyyata Keçid
              </button>
            </div>
          )}

          {/* BOTTOM TAB 3: XƏRCLƏR */}
          {bottomTab === "expenses" && (
            <div className="space-y-3 text-[12px]">
              {(trip.exp || []).length === 0 ? (
                <div className="text-[#64748B] py-4 text-center">Hələ xərc yazılmayıb.</div>
              ) : (
                <div className="space-y-1.5">
                  {(trip.exp || []).map((ex: any) => (
                    <div key={ex.id} className="p-2.5 rounded-[9px] bg-[#F8F9FC] border border-[#E4E7F0] flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#1E1E1E]">{ex.cat}</span>
                        {ex.note && <span className="text-[#555555]"> · {ex.note}</span>}
                        <div className="text-[10.5px] text-[#64748B]">{ex.date || "—"}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-amber-800">{ex.amt} {ex.cur || fin.cur}</span>
                        <button type="button" onClick={() => deleteExpense(ex.id)} className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => setShowQuickExp(true)}
                className="uyol-btn-secondary px-4 py-2 font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Yeni Xərc Yaz
              </button>
            </div>
          )}

          {/* BOTTOM TAB 4: ÖDƏNİŞLƏR */}
          {bottomTab === "payments" && (
            <div className="space-y-3 text-[12px]">
              {(trip.pay || []).length === 0 ? (
                <div className="text-[#64748B] py-4 text-center">Hələ ödəniş qeydə alınmayıb.</div>
              ) : (
                <div className="space-y-1.5">
                  {(trip.pay || []).map((py: any) => (
                    <div key={py.id} className="p-2.5 rounded-[9px] bg-[#F8F9FC] border border-[#E4E7F0] flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#1E1E1E]">{py.note || "Müştəri ödənişi"}</span>
                        <span className="text-[#64748B]"> · {py.m || "Köçürmə"} · {py.date || "—"}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-emerald-700">+{py.amt} {py.cur || fin.cur}</span>
                        <button type="button" onClick={() => deletePayment(py.id)} className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <form onSubmit={(e) => handleAddPayment(e)} className="flex flex-wrap gap-2 pt-1">
                <input type="number" step="any" required value={payAmt} onChange={(e) => setPayAmt(e.target.value)} placeholder={`Məbləğ (${fin.cur})`} className="uyol-input w-36 px-3 py-1.5" />
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="uyol-input px-3 py-1.5 bg-white">
                  <option value="Köçürmə">Köçürmə</option>
                  <option value="Nağd">Nağd</option>
                </select>
                <input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="Qeyd..." className="uyol-input flex-1 px-3 py-1.5" />
                <button type="submit" disabled={saving} className="uyol-btn-primary px-4 py-1.5 font-bold cursor-pointer">
                  + Ödəniş
                </button>
              </form>
            </div>
          )}

          {/* BOTTOM TAB 5: YOL HADİSƏLƏRİ */}
          {bottomTab === "events" && (
            <div className="space-y-3 text-[12px]">
              {(trip.ev || []).length === 0 ? (
                <div className="text-[#64748B] py-4 text-center">Hələ hadisə yoxdur.</div>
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
                      <span className="text-[11px] text-[#64748B] tabular-nums">{ev.date} {ev.time}</span>
                    </div>
                  ))}
                </div>
              )}
              <form onSubmit={handleAddEvent} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
                <select value={evType} onChange={(e) => setEvType(e.target.value)} className="uyol-input px-2.5 py-1.5 bg-white">
                  <option value="Sərhəd keçidi">Sərhəd keçidi</option>
                  <option value="Nəqliyyat dəyişimi">Nəqliyyat dəyişimi</option>
                  <option value="Gömrük yoxlaması">Gömrük yoxlaması</option>
                  <option value="Bərə / Liman">Bərə / Liman</option>
                  <option value="Gecikmə">Gecikmə</option>
                  <option value="Yolda təmir">Yolda təmir</option>
                </select>
                <input value={evPlace} onChange={(e) => setEvPlace(e.target.value)} placeholder="Yer *" required className="uyol-input px-2.5 py-1.5" />
                <input value={evNote} onChange={(e) => setEvNote(e.target.value)} placeholder="Qeyd..." className="uyol-input px-2.5 py-1.5" />
                <button type="submit" disabled={saving} className="uyol-btn-primary px-3 py-1.5 font-bold cursor-pointer">
                  + Hadisə
                </button>
              </form>
            </div>
          )}
        </div>

        {/* RIGHT STICKY LIVE FINANCIAL SUMMARY CARD (Logistika style) */}
        <div className="lg:col-span-4 uyol-card p-5 space-y-3 text-[13px]">
          <div className="flex items-center justify-between border-b border-[#ECECF2] pb-2.5">
            <h3 className="text-[15px] font-extrabold text-[#1E1E1E]">Maliyyə Xülasəsi ({fin.cur})</h3>
            <Truck className="w-4 h-4 text-[#0284C7]" />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="text-[#555555]">Müştəri qiyməti</span>
              <b className="text-[#1E1E1E] tabular-nums">{fin.price.toLocaleString()} {fin.cur}</b>
            </div>
            <div className="flex justify-between">
              <span className="text-[#555555]">Cəmi xərclər ({(trip.exp || []).length})</span>
              <span className="font-bold text-amber-800 tabular-nums">− {fin.costs.toLocaleString()} {fin.cur}</span>
            </div>
            <div className="h-[1px] bg-[#ECECF2]" />
            <div className="flex justify-between items-baseline">
              <span className="font-bold text-[#1E1E1E]">Xalis mənfəət</span>
              <span className={`text-[20px] font-extrabold tabular-nums ${fin.net < 0 ? "text-red-700" : "text-emerald-700"}`}>
                {fin.net.toLocaleString()} {fin.cur}
              </span>
            </div>
            <div className="flex justify-between text-[12px]">
              <span className="text-[#64748B]">Marja</span>
              <b className={marginPct < 10 ? "text-red-600" : "text-emerald-700"}>{marginPct.toFixed(1)}%</b>
            </div>
          </div>

          <div className="pt-2 border-t border-[#ECECF2] space-y-1.5">
            <div className="flex justify-between text-[12px]">
              <span className="text-[#555555]">Müştəridən alınıb</span>
              <b className="tabular-nums">
                {fin.paidIn.toLocaleString()} / {fin.price.toLocaleString()} {fin.cur}
              </b>
            </div>
            <div className="w-full h-2 rounded-full bg-[#ECECF2] overflow-hidden">
              <div
                className="h-full bg-[#1E1E1E] transition-all"
                style={{ width: `${Math.min(100, fin.price > 0 ? (fin.paidIn / fin.price) * 100 : 0)}%` }}
              />
            </div>
            {fin.debt > 0.5 ? (
              <div className="text-[11.5px] font-bold text-amber-800">
                Qalıq borc: {fin.debt.toLocaleString()} {fin.cur}
              </div>
            ) : (
              <div className="text-[11.5px] font-bold text-emerald-700">✓ Tam ödənilib</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
