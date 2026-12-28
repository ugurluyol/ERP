"use client";

import React from "react";
import { Anchor, Check, Palette, Plane, Ship, TrainFront, Truck } from "lucide-react";
import {
  LEG_COLOR_PALETTE,
  LEG_STATUS_META,
  MODE_TRANSIT_LABEL,
  TRANSPORT_MODE_META,
  UPDATE_STAGES,
  getContrastText,
  getTripCustomStages,
  getTripDoneCount,
  getTripFinancials,
  type CustomTripStage,
  type TransportLeg,
  type TransportMode,
} from "./useUpdateRoadState";

export type StageSelection =
  | { kind: "prep"; stageIdx: number }
  | { kind: "leg"; legId: string; step: "loaded" | "in_transit" | "completed" }
  | { kind: "custom"; customId: string }
  | { kind: "close"; stageIdx: number };

export function selectionToKey(sel: StageSelection | null | undefined): string | null {
  if (!sel) return null;
  if (sel.kind === "prep") return `prep-${sel.stageIdx}`;
  if (sel.kind === "close") return `close-${sel.stageIdx}`;
  if (sel.kind === "custom") return `custom-${sel.customId}`;
  return `leg-${sel.legId}-${sel.step}`;
}

export function ModeIcon({ mode, className = "w-3.5 h-3.5" }: { mode: TransportMode; className?: string }) {
  if (mode === "demiryol") return <TrainFront className={className} />;
  if (mode === "deniz") return <Ship className={className} />;
  if (mode === "bere") return <Anchor className={className} />;
  if (mode === "hava") return <Plane className={className} />;
  return <Truck className={className} />;
}

export function fmtShortDate(d?: string): string {
  if (!d) return "—";
  const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}.${m[2]}`;
  return String(d).slice(0, 5);
}

export function shortCity(str?: string): string {
  if (!str) return "—";
  return str.replace(/\s*\([^)]*\)\s*/g, "").split(" ")[0].slice(0, 12);
}

export function ColorSwatchBar({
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

export interface BuiltTrackNode {
  key: string;
  selection: StageSelection;
  num: number;
  label: string;
  sub: string;
  tooltip: string;
  done: boolean;
  isCurrent: boolean;
  hasAlert?: boolean;
  legColor?: string;
  isFirstOfLeg?: boolean;
  isLastOfLeg?: boolean;
  isCustom?: boolean;
}

export function buildSingleRowNodes(trip: any, legs: TransportLeg[]): BuiltTrackNode[] {
  const tl =
    Array.isArray(trip?.tl) && trip.tl.length === 9
      ? trip.tl
      : UPDATE_STAGES.map((s) => ({ name: s.name, done: false, date: "", at: "" }));
  const customStages: CustomTripStage[] = getTripCustomStages(trip);
  const doneCount = getTripDoneCount(trip);
  const isClosed = doneCount >= 9;
  const fin = getTripFinancials(trip);
  const isMulti = legs.length > 1;

  const nodes: BuiltTrackNode[] = [];
  let seq = 1;

  const pushCustomFor = (anchorKey: string) => {
    for (const cs of customStages) {
      if (cs.anchor !== anchorKey) continue;
      nodes.push({
        key: `custom-${cs.id}`,
        selection: { kind: "custom", customId: cs.id },
        num: seq++,
        label: cs.short || cs.name,
        sub: fmtShortDate(cs.date) !== "—" ? fmtShortDate(cs.date) : shortCity(cs.place),
        tooltip: `Özəl etap: ${cs.name}${cs.place ? ` · ${cs.place}` : ""}${cs.note ? ` — ${cs.note}` : ""}`,
        done: cs.done,
        isCurrent: !isClosed && !cs.done,
        legColor: cs.color,
        isFirstOfLeg: true,
        isLastOfLeg: true,
        isCustom: true,
      });
    }
  };

  // 1. Prep stages (0..3)
  for (let i = 0; i < 4; i++) {
    const meta = UPDATE_STAGES[i];
    const entry = tl[i] || {};
    const done = Boolean(entry.done);
    nodes.push({
      key: `prep-${i}`,
      selection: { kind: "prep", stageIdx: i },
      num: seq++,
      label: meta.short,
      sub: fmtShortDate(entry.date || entry.at),
      tooltip: `${meta.name} — ${meta.desc}`,
      done,
      isCurrent: !isClosed && doneCount === i,
    });
  }

  pushCustomFor("after_prep");

  // 2. Transport Legs (Variant A: 3 colored nodes per vehicle)
  const prepAllDone = [0, 1, 2, 3].every((i) => Boolean(tl[i]?.done));
  legs.forEach((lg, legIdx) => {
    const isLastLeg = legIdx === legs.length - 1;
    const stepIdx = LEG_STATUS_META[lg.status]?.stepIndex ?? 0;
    const prevLegDone = legIdx === 0 ? prepAllDone : legs[legIdx - 1]?.status === "completed";
    const mShort = TRANSPORT_MODE_META[lg.mode].short;
    const transitLbl = isMulti ? MODE_TRANSIT_LABEL[lg.mode] : "Yolda";
    const endLbl = isLastLeg ? "Boşaltma" : "Ötürmə";
    const endSub = isLastLeg ? fmtShortDate(lg.endDate || tl[6]?.date) : shortCity(lg.transferHub || lg.to);
    const loadSub = fmtShortDate(lg.startDate) !== "—" ? fmtShortDate(lg.startDate) : shortCity(lg.from);

    nodes.push({
      key: `leg-${lg.id}-loaded`,
      selection: { kind: "leg", legId: lg.id, step: "loaded" },
      num: seq++,
      label: "Yükləndi",
      sub: loadSub,
      tooltip: `Etap ${legIdx + 1} (${mShort} · ${lg.vehicle}): Yükləndi — ${lg.from}`,
      done: stepIdx >= 1,
      isCurrent: !isClosed && prevLegDone && stepIdx === 0,
      legColor: lg.color,
      isFirstOfLeg: true,
    });

    nodes.push({
      key: `leg-${lg.id}-in_transit`,
      selection: { kind: "leg", legId: lg.id, step: "in_transit" },
      num: seq++,
      label: transitLbl,
      sub: isMulti ? mShort : fmtShortDate(tl[5]?.date),
      tooltip: `Etap ${legIdx + 1} (${mShort} · ${lg.vehicle}): ${lg.from} → ${lg.to}`,
      done: stepIdx >= 2,
      isCurrent: !isClosed && stepIdx === 1,
      hasAlert: !isClosed && stepIdx === 2 && !isLastLeg,
      legColor: lg.color,
    });

    nodes.push({
      key: `leg-${lg.id}-completed`,
      selection: { kind: "leg", legId: lg.id, step: "completed" },
      num: seq++,
      label: endLbl,
      sub: endSub,
      tooltip: isLastLeg
        ? `Etap ${legIdx + 1} (${mShort} · ${lg.vehicle}): Yekun boşaltma — ${lg.to}`
        : `Yükötürmə #${legIdx + 1} (${lg.transferHub || lg.to}): ${mShort} → ${TRANSPORT_MODE_META[legs[legIdx + 1].mode].short}`,
      done: stepIdx >= 3,
      isCurrent: !isClosed && stepIdx === 2,
      legColor: lg.color,
      isLastOfLeg: true,
    });

    pushCustomFor(`leg:${lg.id}`);
  });

  // Any custom stages anchored before_pay or with unknown anchor
  pushCustomFor("before_pay");
  const knownAnchors = new Set(["after_prep", "before_pay", ...legs.map((l) => `leg:${l.id}`)]);
  for (const cs of customStages) {
    if (!knownAnchors.has(cs.anchor)) {
      nodes.push({
        key: `custom-${cs.id}`,
        selection: { kind: "custom", customId: cs.id },
        num: seq++,
        label: cs.short || cs.name,
        sub: fmtShortDate(cs.date) !== "—" ? fmtShortDate(cs.date) : shortCity(cs.place),
        tooltip: `Özəl etap: ${cs.name}`,
        done: cs.done,
        isCurrent: !isClosed && !cs.done,
        legColor: cs.color,
        isFirstOfLeg: true,
        isLastOfLeg: true,
        isCustom: true,
      });
    }
  }

  // 3. Closure stages (7: Ödəniş, 8: Bağlandı)
  const allLegsDone = legs.every((l) => l.status === "completed");
  for (const i of [7, 8]) {
    const meta = UPDATE_STAGES[i];
    const entry = tl[i] || {};
    const done = Boolean(entry.done);
    const isCurrent =
      !isClosed && ((i === 7 && allLegsDone && !done) || (i === 8 && Boolean(tl[7]?.done) && !done));
    nodes.push({
      key: `close-${i}`,
      selection: { kind: "close", stageIdx: i },
      num: seq++,
      label: meta.short,
      sub: fmtShortDate(entry.date || entry.at),
      tooltip: `${meta.name} — ${meta.desc}`,
      done,
      isCurrent,
      hasAlert: i === 7 && isCurrent && fin.debt > 0.5,
    });
  }

  return nodes;
}

export function UnifiedSingleRowTrack({
  trip,
  legs,
  compact = false,
  selected,
  onSelectNode,
}: {
  trip: any;
  legs: TransportLeg[];
  compact?: boolean;
  selected?: StageSelection | null;
  onSelectNode: (sel: StageSelection) => void;
}) {
  const nodes = buildSingleRowNodes(trip, legs);
  const doneCount = getTripDoneCount(trip);
  const isClosed = doneCount >= 9;
  const selectedKey = selectionToKey(selected);

  return (
    <div className="overflow-x-auto pb-0.5">
      <div
        className="grid items-start w-full"
        style={{
          gridTemplateColumns: `repeat(${nodes.length}, minmax(${compact ? 48 : 68}px, 1fr))`,
        }}
      >
        {nodes.map((nd, pos) => {
          const prevNd = pos > 0 ? nodes[pos - 1] : null;
          const nextNd = pos < nodes.length - 1 ? nodes[pos + 1] : null;
          const hasLegColor = Boolean(nd.legColor);
          const legHex = nd.legColor || "#DDF32C";
          const isLightLime = legHex.toUpperCase() === "#DDF32C";
          const contrastInk = getContrastText(legHex);
          const isSelected = selectedKey === nd.key;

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
                onSelectNode(nd.selection);
              }}
              title={nd.tooltip}
              className={`group relative flex flex-col items-center text-center cursor-pointer transition-all rounded-[9px] ${
                compact ? "pt-1.5 pb-0.5 px-0.5" : "pt-2 pb-1.5 px-0.5"
              } ${isSelected ? "bg-[#1E1E1E]/8 ring-2 ring-[#1E1E1E]" : "hover:bg-[#F4F5FA]/90"}`}
            >
              {/* Colored top grouping bar per transport vehicle / custom stage */}
              {hasLegColor && (
                <span
                  className={`absolute top-0 h-[3px] ${
                    nd.isFirstOfLeg ? "left-1 rounded-l-full" : "left-0"
                  } ${nd.isLastOfLeg ? "right-1 rounded-r-full" : "right-0"}`}
                  style={{ backgroundColor: legHex }}
                />
              )}

              {pos > 0 && (
                <span
                  className={`absolute left-0 right-1/2 ${
                    compact ? "top-[17px] h-[2px]" : "top-[22px] h-[2.5px]"
                  }`}
                  style={{ backgroundColor: leftLineColor }}
                />
              )}

              {pos < nodes.length - 1 && (
                <span
                  className={`absolute left-1/2 right-0 ${
                    compact ? "top-[17px] h-[2px]" : "top-[22px] h-[2.5px]"
                  }`}
                  style={{ backgroundColor: rightLineColor }}
                />
              )}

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

              <span
                className={`relative z-10 rounded-full flex items-center justify-center font-extrabold border-2 transition-transform group-hover:scale-105 ${
                  compact ? "w-[22px] h-[22px] text-[10px]" : "w-[28px] h-[28px] text-[11.5px]"
                } ${nd.isCustom ? "border-dashed" : ""}`}
                style={circleStyle}
              >
                {nd.done ? (
                  <Check className={compact ? "w-3 h-3 stroke-[3]" : "w-3.5 h-3.5 stroke-[3]"} />
                ) : (
                  nd.num
                )}
              </span>

              <span
                className={`mt-1 leading-tight truncate max-w-full ${
                  compact ? "text-[9.5px] font-semibold" : "text-[11px] font-bold"
                } ${nd.done || nd.isCurrent || isSelected ? "text-[#1E1E1E]" : "text-[#64748B]"}`}
              >
                {nd.label}
              </span>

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
