"use client";

import React, { useEffect } from "react";
import { RotateCcw } from "lucide-react";

export interface RoadStageDef {
  index: number;
  name: string;
  short: string;
  hint: string;
}

export const ROAD_STAGES: RoadStageDef[] = [
  { index: 0, name: "Sifariş qəbul edildi", short: "Sifariş", hint: "Müştəri sorğusu, marşrut və yük təsdiqləndi" },
  { index: 1, name: "Maşın təyin edildi", short: "Maşın", hint: "Dartıcı, qoşqu və sürücü sənəd yoxlaması ilə seçildi" },
  { index: 2, name: "Şərtlər razılaşdırıldı", short: "Şərtlər", hint: "Yükləmə tarixi, vaxt pəncərəsi və təhvil şərtləri" },
  { index: 3, name: "Reys sənədləşməsi", short: "Sənədlər", hint: "CMR, icazə blankı (Dozvol), TIR Carnet, Platon" },
  { index: 4, name: "Yükləndi, yola çıxdı", short: "Yükləndi", hint: "Yükləmə odometri + foto, CMR 1–23, plomb" },
  { index: 5, name: "Marşrut boyu", short: "Yolda", hint: "Sərhədlər, gömrük möhürləri, aralıq dayanacaqlar" },
  { index: 6, name: "Boşaldı, təhvil verildi", short: "Boşaldı", hint: "Boşaltma odometri + foto, CMR 24-cü xana (POD)" },
  { index: 7, name: "Sənəd təhvil-təslimi", short: "Təhvil", hint: "Orijinal CMR və TIR Carnet ofisə təhvil verildi" },
  { index: 8, name: "Reys bağlandı", short: "Bağlandı", hint: "Yekun yoxlama tamamlandı, reys arxivləndi" },
];

export function formatCargoSummary(t: any): string {
  const parts: string[] = [];
  const kg = Number(t?.cargo_kg || 0);
  if (kg > 0) parts.push(kg >= 1000 ? `${(kg / 1000).toFixed(kg % 1000 === 0 ? 0 : 1)} t` : `${kg} kq`);
  if (Number(t?.cargo_m3 || 0) > 0) parts.push(`${t.cargo_m3} m³`);
  if (Number(t?.cargo_pcs || 0) > 0) parts.push(`${t.cargo_pcs} ${(t.cargo_pack || "yer").toLowerCase()}`);
  if (Number(t?.cargo_ldm || 0) > 0) parts.push(`${t.cargo_ldm} LDM`);
  return parts.length ? parts.join(" · ") : t?.cargo_name || "—";
}

export function ownershipLabel(kind: string): string {
  if (kind === "oz") return "Öz maşın";
  if (kind === "ortaq") return "Partnyor maşın";
  if (kind === "kenar") return "Kənar daşıyıcı";
  return kind || "—";
}

export function cleanCity(place: string): string {
  return (place || "").replace(/\s*\(.*?\)/g, "").trim();
}

export function RoadStageBars({ currentStage }: { currentStage: number }) {
  return (
    <div className="flex gap-1" aria-label={`Mərhələ ${currentStage}/9`}>
      {ROAD_STAGES.map((st) => (
        <span
          key={st.index}
          className={`flex-1 h-1.5 rounded-full transition-colors ${
            st.index < currentStage
              ? "bg-[#1E1E1E]"
              : st.index === currentStage
                ? "bg-[#DDF32C] ring-1 ring-[#1E1E1E]/30"
                : "bg-[#E5E7EB]"
          }`}
        />
      ))}
    </div>
  );
}

interface TrackProps {
  trip: any;
  compact?: boolean;
  selectedStage?: number | null;
  onSelectStage?: (idx: number) => void;
}

/**
 * 9-stage horizontal clickable tracker (exact situational UX from road prototype,
 * adapted to U YOL Brand Book v1.0: #1E1E1E completed, #DDF32C + #1E1E1E active, amber pending dot).
 */
export function RoadTripTrack({ trip, compact = false, selectedStage = null, onSelectStage }: TrackProps) {
  const stages: any[] = trip?.stages || [];
  const curIdx: number = typeof trip?.current_stage === "number" ? trip.current_stage : 0;
  const stageTasks: Record<string, any[]> = trip?.stage_tasks || {};

  return (
    <div className={`grid grid-cols-9 overflow-x-auto ${compact ? "gap-0.5 py-0.5" : "gap-1 pt-2 pb-1"}`}>
      {ROAD_STAGES.map((st) => {
        const sObj = stages[st.index] || {};
        const isDone = Boolean(sObj.done);
        const isCur = st.index === curIdx && curIdx < 9;
        const isSel = selectedStage === st.index;
        const tasksForStage = stageTasks[String(st.index)] || [];
        const hasPending = isCur && tasksForStage.some((x) => x.required && !x.done);

        return (
          <button
            key={st.index}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectStage?.(st.index);
            }}
            title={`${st.index + 1}. ${st.name}${sObj.date ? ` (${sObj.date})` : ""}`}
            className={`relative flex flex-col items-center text-center rounded-xl transition-colors ${
              compact ? "px-0.5 py-1 gap-0.5" : "px-1 py-1.5 gap-1.5"
            } ${isSel ? "bg-[#DDF32C]/25 ring-1 ring-[#1E1E1E]/25" : "hover:bg-black/[0.03]"}`}
          >
            {/* Connector Line */}
            {st.index > 0 && (
              <span
                className={`absolute left-[-50%] w-full z-0 ${
                  compact ? "top-[14px] h-[2px]" : "top-[22px] h-[3px]"
                } ${isDone || isCur ? "bg-[#1E1E1E]" : "bg-[#E5E7EB]"}`}
              />
            )}

            {/* Dot */}
            <span
              className={`relative z-10 rounded-full grid place-items-center font-extrabold border-2 transition-all ${
                compact ? "w-6 h-6 text-[10px]" : "w-9 h-9 text-xs"
              } ${
                isDone
                  ? "bg-[#1E1E1E] border-[#1E1E1E] text-[#DDF32C]"
                  : isCur
                    ? `bg-[#DDF32C] border-[#1E1E1E] text-[#1E1E1E] ${hasPending ? "animate-pulse ring-4 ring-amber-400/40" : "ring-4 ring-[#DDF32C]/40"}`
                    : "bg-[#FCFCFC] border-[#D1D5DB] text-[#6B7280]"
              }`}
            >
              {isDone ? "✓" : st.index + 1}
              {hasPending && (
                <span
                  className={`absolute -top-1 -right-1 rounded-full bg-amber-500 text-white font-extrabold grid place-items-center ${
                    compact ? "w-3.5 h-3.5 text-[9px]" : "w-4 h-4 text-[10px]"
                  }`}
                >
                  !
                </span>
              )}
            </span>

            <span className={`font-bold text-[#1E1E1E] leading-tight truncate max-w-full ${compact ? "text-[10px]" : "text-xs"}`}>
              {st.short}
            </span>
            {!compact && (
              <span className="text-[10px] text-[#6B7280] whitespace-nowrap">
                {sObj.date ? sObj.date.slice(5) : isCur ? "İndi" : "—"}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function RoadUndoFab({
  lastUndo,
  onUndo,
}: {
  lastUndo: { id: string; action_label: string } | null;
  onUndo: () => void;
}) {
  useEffect(() => {
    if (!lastUndo) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        onUndo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lastUndo, onUndo]);

  if (!lastUndo) return null;
  return (
    <button
      type="button"
      onClick={onUndo}
      className="fixed right-5 bottom-5 z-40 flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-[#1E1E1E] text-white shadow-xl border border-white/15 hover:bg-black transition-all max-w-md"
      title="Geri al (Ctrl+Z)"
    >
      <span className="w-7 h-7 rounded-xl bg-[#DDF32C] text-[#1E1E1E] grid place-items-center shrink-0">
        <RotateCcw className="w-4 h-4" />
      </span>
      <span className="text-xs font-bold truncate">
        Geri al: <span className="text-[#DDF32C]">{lastUndo.action_label}</span>
      </span>
      <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-white/15 text-white/80 font-mono shrink-0">Ctrl+Z</kbd>
    </button>
  );
}
