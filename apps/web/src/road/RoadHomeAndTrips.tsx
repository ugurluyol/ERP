"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  FileCheck2,
  Gauge,
  MapPin,
  Plus,
  PlusCircle,
  RefreshCw,
  Repeat,
  RotateCcw,
  Search,
  Settings2,
  Truck,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import {
  ROAD_STAGES,
  RoadStageBars,
  RoadTripTrack,
  cleanCity,
  formatCargoSummary,
  ownershipLabel,
} from "./RoadShared";

interface HomeProps {
  userName: string;
  onNavigateTab: (tab: string) => void;
  onOpenTrip: (tripId: string) => void;
  onNotify: (msg: string) => void;
  onUndoChanged: (u: any) => void;
}

export function RoadHomeView({ userName, onNavigateTab, onOpenTrip, onNotify, onUndoChanged }: HomeProps) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>("/api/v1/road/dashboard");
      setData(res);
      onUndoChanged(res.last_undo || null);
    } catch (e: any) {
      onNotify(e.message || "Road icmalı yüklənmədi");
    } finally {
      setLoading(false);
    }
  }, [onNotify, onUndoChanged]);

  useEffect(() => {
    load();
  }, [load]);

  const advanceNext = async (trip: any) => {
    const idx = trip.current_stage;
    if (idx >= ROAD_STAGES.length) return;
    try {
      await apiFetch(`/api/v1/road/trips/${trip.id}/stage`, {
        method: "POST",
        body: JSON.stringify({ stage_index: idx, done: true }),
      });
      onNotify(`${trip.trip_code}: «${ROAD_STAGES[idx].name}» tamamlandı!`);
      load();
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const kpis = data?.kpis || {};
  const alerts: any[] = data?.alerts || [];
  const activeTrips: any[] = data?.active_trips || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1E1E1E]">
          Salam, {userName || "Dispetçer"}! Nə etmək istəyirsiniz?
        </h1>
        <p className="text-sm text-[#6B7280] mt-1">Situasiya əsaslı idarəetmə — böyük düymələrdən birini seçin.</p>
      </div>

      {/* 4 Big Situational Action Tiles (.tiles — Brand Book v1.0: #DDF32C Lime with #1E1E1E Dark Text) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigateTab("yeni")}
          className="min-h-[146px] rounded-2xl p-5 flex flex-col justify-between text-left bg-[#DDF32C] border-2 border-[#1E1E1E]/15 text-[#1E1E1E] hover:brightness-95 transition-all shadow-sm"
        >
          <PlusCircle className="w-10 h-10 text-[#1E1E1E]" />
          <div>
            <b className="text-xl font-extrabold block">Yeni reys</b>
            <span className="text-xs font-semibold text-[#1E1E1E]/75">Addım-addım sual-cavab sehrbazı</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("reysler")}
          className="min-h-[146px] rounded-2xl p-5 flex flex-col justify-between text-left bg-[#FCFCFC] border-2 border-[#E5E7EB] text-[#1E1E1E] hover:border-[#1E1E1E] transition-all"
        >
          <CheckCircle2 className="w-10 h-10 text-emerald-700" />
          <div>
            <b className="text-xl font-extrabold block">Status dəyiş</b>
            <span className="text-xs text-[#6B7280]">Reysi aç, mərhələni və sənədləri işarələ</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("tir")}
          className="min-h-[146px] rounded-2xl p-5 flex flex-col justify-between text-left bg-[#FCFCFC] border-2 border-[#E5E7EB] text-[#1E1E1E] hover:border-[#1E1E1E] transition-all"
        >
          <BookOpen className="w-10 h-10 text-amber-700" />
          <div>
            <b className="text-xl font-extrabold block">TIR Carnet</b>
            <span className="text-xs text-[#6B7280]">Kitabça dövriyyəsi, sürücü və ABADA</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab("soraqca")}
          className="min-h-[146px] rounded-2xl p-5 flex flex-col justify-between text-left bg-[#FCFCFC] border-2 border-[#E5E7EB] text-[#1E1E1E] hover:border-[#1E1E1E] transition-all"
        >
          <Settings2 className="w-10 h-10 text-[#1E1E1E]" />
          <div>
            <b className="text-xl font-extrabold block">Soraqçalar</b>
            <span className="text-xs text-[#6B7280]">Marşrutlar, müştərilər, daşıyıcılar və normativlər</span>
          </div>
        </button>
      </div>

      {/* Operational KPI Strip (strictly operational — zero finance/kassa bloat) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4">
          <div className="text-xs font-semibold text-[#6B7280]">Yolda olan reyslər</div>
          <div className="text-2xl font-extrabold text-[#1E1E1E] mt-1">{kpis.active_trips ?? 0}</div>
        </div>
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4">
          <div className="text-xs font-semibold text-[#6B7280]">İş gözləyən mərhələ</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-1">{kpis.pending_attention ?? 0}</div>
        </div>
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4">
          <div className="text-xs font-semibold text-[#6B7280]">Boş maşınlar</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">
            {kpis.free_vehicles ?? 0} / {kpis.total_vehicles ?? 0}
          </div>
        </div>
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4">
          <div className="text-xs font-semibold text-[#6B7280]">Aktiv TIR Carnet</div>
          <div className="text-2xl font-extrabold text-[#1E1E1E] mt-1">{kpis.active_tir_carnets ?? 0}</div>
        </div>
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4">
          <div className="text-xs font-semibold text-[#6B7280]">Gözləyən bildirişlər</div>
          <div className="text-2xl font-extrabold text-[#1E1E1E] mt-1">{kpis.messages_pending ?? 0}</div>
        </div>
      </div>

      {/* Situational Alerts Box (.alert) */}
      {alerts.length > 0 && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 space-y-2">
          <div className="font-extrabold text-sm text-amber-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" /> Diqqət tələb edən situasiyalar ({alerts.length})
          </div>
          <div className="space-y-1.5">
            {alerts.slice(0, 8).map((a, idx) => (
              <div key={idx} className="flex items-center justify-between gap-2 text-sm text-[#1E1E1E]">
                <span>{a.message}</span>
                {a.trip_code && (
                  <button
                    type="button"
                    onClick={() => onOpenTrip(a.trip_code)}
                    className="px-2.5 py-1 rounded-lg bg-[#1E1E1E] text-[#DDF32C] text-xs font-bold shrink-0"
                  >
                    Aç
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Trips Grid (.trips / .trip) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-[#1E1E1E]">Yolda olan reyslər</h2>
          <button
            type="button"
            onClick={() => onNavigateTab("reysler")}
            className="text-sm font-bold text-[#1E1E1E] underline hover:opacity-75"
          >
            Hamısı
          </button>
        </div>

        {loading ? (
          <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-8 text-center text-sm text-[#6B7280]">
            Yüklənir...
          </div>
        ) : activeTrips.length === 0 ? (
          <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-8 text-center text-sm text-[#6B7280]">
            Hazırda aktiv reys yoxdur. «Yeni reys» düyməsini basaraq ilk reysi yaradın.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {activeTrips.map((t) => {
              const s = t.current_stage;
              const lastEv = t.events?.length ? t.events[t.events.length - 1] : null;
              const nextSt = ROAD_STAGES[s];
              return (
                <div key={t.id} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#6B7280]">
                      {t.trip_code} · {t.client_name}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#DDF32C] text-[#1E1E1E]">
                      {nextSt ? nextSt.short : "Bağlandı"}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenTrip(t.id)}
                    className="text-left text-lg font-extrabold text-[#1E1E1E] hover:underline"
                  >
                    {cleanCity(t.origin)} → {cleanCity(t.destination)}
                  </button>

                  <div className="text-xs text-[#6B7280]">
                    {t.truck_plate || "Maşın təyin edilməyib"}
                    {t.driver_name ? ` · ${t.driver_name}` : ""} · {formatCargoSummary(t)}
                  </div>

                  <RoadStageBars currentStage={s} />

                  {t.gps_last_location && (
                    <div className="text-xs text-[#1E1E1E] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>Son yer: <b>{t.gps_last_location}</b></span>
                    </div>
                  )}

                  {lastEv && (
                    <div className="text-xs text-[#6B7280]">
                      <b className="text-[#1E1E1E]">Son hadisə:</b> {lastEv.type} · {lastEv.place} · {lastEv.date}
                    </div>
                  )}

                  <div className="mt-auto pt-1 flex gap-2">
                    {nextSt && (
                      <button
                        type="button"
                        onClick={() => advanceNext(t)}
                        className="flex-1 py-2.5 px-3 rounded-xl bg-[#1E1E1E] hover:bg-black text-[#DDF32C] text-xs font-extrabold transition-colors"
                      >
                        Oldu: {nextSt.short}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenTrip(t.id)}
                      className="py-2.5 px-3 rounded-xl border border-[#D1D5DB] bg-white hover:bg-neutral-50 text-xs font-bold text-[#1E1E1E]"
                    >
                      Aç
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

interface TripsListProps {
  onOpenTrip: (tripId: string, stageIdx?: number) => void;
  onStartReturnTrip: (trip: any) => void;
  onNewTrip: () => void;
  onNotify: (msg: string) => void;
}

export function RoadTripsView({ onOpenTrip, onStartReturnTrip, onNewTrip, onNotify }: TripsListProps) {
  const [trips, setTrips] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [scopeFilter, setScopeFilter] = useState("all");
  const [viewMode, setViewMode] = useState<"compact" | "wide">("compact");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ status: statusFilter, scope: scopeFilter, q });
      const res = await apiFetch<any>(`/api/v1/road/trips?${params.toString()}`);
      setTrips(res.trips || []);
    } catch (e: any) {
      onNotify(e.message || "Reyslər yüklənmədi");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, scopeFilter, q, onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const returnNeeded = trips.filter(
    (t) => t.ownership_kind !== "kenar" && (t.current_stage === 5 || t.current_stage === 6) && !t.return_trip_code
  );

  // Group multi-truck orders cleanly
  const renderedGroups = new Set<string>();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#1E1E1E]">Reyslər</h1>
          <p className="text-sm text-[#6B7280]">9 mərhələli situasiya xətti · çox-maşınlı sifarişlər qruplaşdırılır</p>
        </div>
        <button
          type="button"
          onClick={onNewTrip}
          className="px-4 py-2.5 rounded-xl bg-[#DDF32C] hover:bg-[#d2e820] text-[#1E1E1E] font-extrabold text-sm flex items-center gap-2"
        >
          <Plus className="w-4 h-4" /> Yeni reys
        </button>
      </div>

      {/* Return Load Alert Banner */}
      {returnNeeded.length > 0 && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 space-y-2">
          <div className="font-extrabold text-sm text-amber-900 flex items-center gap-2">
            <Repeat className="w-4 h-4" /> Qayıdış yükü tapın ({returnNeeded.length})
          </div>
          {returnNeeded.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                <b>{t.trip_code}</b> ({t.truck_plate || "—"}) · {cleanCity(t.destination)} şəhərində boşalır
              </span>
              <button
                type="button"
                onClick={() => onStartReturnTrip(t)}
                className="px-3 py-1.5 rounded-xl bg-[#1E1E1E] text-[#DDF32C] text-xs font-extrabold"
              >
                + Qayıdış reysi aç
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Reys №, müştəri, şəhər, maşın, sürücü..."
              className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#D1D5DB] bg-white text-sm"
            />
          </div>

          <div className="flex gap-1.5">
            {[
              { id: "compact", label: "☰ Sıx" },
              { id: "wide", label: "▭ Geniş" },
            ].map((vm) => (
              <button
                key={vm.id}
                type="button"
                onClick={() => setViewMode(vm.id as "compact" | "wide")}
                className={`px-3 py-2 rounded-xl text-xs font-bold ${
                  viewMode === vm.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-white border border-[#E5E7EB] text-[#333]"
                }`}
              >
                {vm.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "all", label: "Hamısı" },
              { id: "pending", label: "İş gözləyən" },
              { id: "active", label: "Yolda" },
              { id: "return_needed", label: "Qayıdış yükü" },
              { id: "closed", label: "Bağlanıb" },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                  statusFilter === st.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333]"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            {[
              { id: "all", label: "Bütün marşrutlar" },
              { id: "int", label: "🌍 Beynəlxalq" },
              { id: "dom", label: "🇦🇿 Ölkədaxili" },
            ].map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setScopeFilter(sc.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                  scopeFilter === sc.id ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-[#F2F2F7] text-[#333]"
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Trips List */}
      {loading ? (
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-8 text-center text-sm text-[#6B7280]">
          Yüklənir...
        </div>
      ) : trips.length === 0 ? (
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-8 text-center text-sm text-[#6B7280]">
          Heç bir reys tapılmadı.
        </div>
      ) : (
        <div className={viewMode === "compact" ? "bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl divide-y divide-[#E5E7EB] px-4" : "space-y-3"}>
          {trips.map((t) => {
            if (t.order_group_code) {
              if (renderedGroups.has(t.order_group_code)) return null;
              renderedGroups.add(t.order_group_code);
              const groupUnits = trips.filter((u) => u.order_group_code === t.order_group_code);
              return (
                <div
                  key={`grp-${t.order_group_code}`}
                  className={viewMode === "compact" ? "py-3 space-y-2" : "bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 space-y-3"}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold text-[#1E1E1E]">
                      📦 Sifariş {t.order_group_code} · {t.client_name} · {cleanCity(t.origin)} → {cleanCity(t.destination)}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] font-bold">
                      {groupUnits.length} maşın
                    </span>
                  </div>
                  <div className="pl-3 border-l-[3px] border-[#1E1E1E] space-y-2">
                    {groupUnits.map((u) => (
                      <div
                        key={u.id}
                        className="grid grid-cols-1 lg:grid-cols-[230px_1fr] gap-2 items-center py-1 hover:bg-[#F2F2F7]/60 rounded-xl px-2 cursor-pointer"
                        onClick={() => onOpenTrip(u.id)}
                      >
                        <div className="min-w-0">
                          <div className="font-extrabold text-sm text-[#1E1E1E] truncate">
                            {u.trip_code} · 🚛 {u.truck_plate || "—"}
                          </div>
                          <div className="text-xs text-[#6B7280] truncate">
                            {u.driver_name || "Sürücü yoxdur"} · {formatCargoSummary(u)}
                          </div>
                        </div>
                        <RoadTripTrack
                          trip={u}
                          compact={viewMode === "compact"}
                          onSelectStage={(sIdx) => onOpenTrip(u.id, sIdx)}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            if (viewMode === "compact") {
              return (
                <div
                  key={t.id}
                  onClick={() => onOpenTrip(t.id)}
                  className="grid grid-cols-1 lg:grid-cols-[240px_1fr_110px] gap-3 items-center py-2.5 hover:bg-[#F2F2F7]/60 cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-extrabold text-sm text-[#1E1E1E]">{t.trip_code}</span>
                      <span className="text-xs text-[#6B7280] truncate">{t.client_name}</span>
                    </div>
                    <div className="text-xs font-bold text-[#1E1E1E] truncate">
                      {cleanCity(t.origin)} → {cleanCity(t.destination)}
                    </div>
                    <div className="text-[11px] text-[#6B7280] truncate">
                      {t.truck_plate || "Maşın yoxdur"} · {t.driver_name || "—"}
                    </div>
                  </div>
                  <RoadTripTrack trip={t} compact onSelectStage={(sIdx) => onOpenTrip(t.id, sIdx)} />
                  <div className="text-right text-xs">
                    <div className="font-bold text-[#1E1E1E]">{t.load_date || "—"}</div>
                    <div className="text-[#6B7280]">{formatCargoSummary(t)}</div>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={t.id}
                onClick={() => onOpenTrip(t.id)}
                className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 space-y-2.5 hover:border-[#1E1E1E]/40 cursor-pointer transition-all"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-lg font-extrabold text-[#1E1E1E]">{t.trip_code}</span>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#F2F2F7] text-[#1E1E1E]">
                        {t.scope === "int" ? "🌍 Beynəlxalq" : "🇦🇿 Ölkədaxili"}
                      </span>
                      {t.tir_carnet_no && (
                        <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#1E1E1E] text-[#DDF32C]">
                          TIR {t.tir_carnet_no}
                        </span>
                      )}
                    </div>
                    <div className="text-base font-bold text-[#1E1E1E] mt-0.5">
                      {t.origin} → {t.destination}
                    </div>
                    <div className="text-xs text-[#6B7280]">
                      {t.client_name} · 🚛 {t.truck_plate || "—"} ({ownershipLabel(t.ownership_kind)}) · 👤 {t.driver_name || "—"} · {formatCargoSummary(t)}
                    </div>
                  </div>
                  <div className="text-right text-xs">
                    <div className="text-[#6B7280]">Yükləmə</div>
                    <div className="font-extrabold text-sm text-[#1E1E1E]">{t.load_date || "—"}</div>
                  </div>
                </div>
                <RoadTripTrack trip={t} onSelectStage={(sIdx) => onOpenTrip(t.id, sIdx)} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface DetailProps {
  tripId: string;
  initialStage?: number | null;
  readOnly?: boolean;
  onBack: () => void;
  onOpenTrip: (tripId: string) => void;
  onStartReturnTrip: (trip: any) => void;
  onNotify: (msg: string) => void;
  onUndoChanged: (u: any) => void;
}

export function RoadTripDetailView({
  tripId,
  initialStage = null,
  readOnly = false,
  onBack,
  onOpenTrip,
  onStartReturnTrip,
  onNotify,
  onUndoChanged,
}: DetailProps) {
  const [trip, setTrip] = useState<any>(null);
  const [siblings, setSiblings] = useState<any[]>([]);
  const [selectedStage, setSelectedStage] = useState<number>(initialStage ?? 0);
  const [detailTab, setDetailTab] = useState<"main" | "fleet" | "route" | "events">("main");
  const [loading, setLoading] = useState(true);

  // Inline inputs
  const [odoVal, setOdoVal] = useState("");
  const [odoPhoto, setOdoPhoto] = useState("");
  const [newCpName, setNewCpName] = useState("");
  const [evType, setEvType] = useState("Sərhəd keçidi");
  const [evPlace, setEvPlace] = useState("");
  const [evNote, setEvNote] = useState("");
  const [swapType, setSwapType] = useState<"trailer" | "truck" | "driver">("trailer");
  const [swapNewVal, setSwapNewVal] = useState("");
  const [swapReason, setSwapReason] = useState("");
  const [gpsDraft, setGpsDraft] = useState("");

  const load = useCallback(
    async (keepStage = false) => {
      setLoading(true);
      try {
        const [res, undoRes] = await Promise.all([
          apiFetch<any>(`/api/v1/road/trips/${tripId}`),
          apiFetch<any>("/api/v1/road/undo/latest"),
        ]);
        setTrip(res.trip);
        setSiblings(res.order_siblings || []);
        setGpsDraft(res.trip?.gps_last_location || "");
        if (!keepStage) {
          setSelectedStage(initialStage !== null ? initialStage : Math.min(res.trip.current_stage, 8));
        }
        onUndoChanged(undoRes.last_undo || null);
      } catch (e: any) {
        onNotify(e.message || "Reys tapılmadı");
      } finally {
        setLoading(false);
      }
    },
    [tripId, initialStage, onNotify, onUndoChanged]
  );

  useEffect(() => {
    load(false);
  }, [load]);

  if (loading && !trip) {
    return <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-8 text-center text-sm text-[#6B7280]">Yüklənir...</div>;
  }
  if (!trip) return null;

  const stDef = ROAD_STAGES[selectedStage] || ROAD_STAGES[0];
  const stObj = trip.stages?.[selectedStage] || { done: false };
  const tasks: any[] = trip.stage_tasks?.[String(selectedStage)] || [];
  const odoMetrics = trip.odometer_metrics || {};

  const toggleStageDone = async (done: boolean) => {
    try {
      const res = await apiFetch<any>(`/api/v1/road/trips/${trip.id}/stage`, {
        method: "POST",
        body: JSON.stringify({ stage_index: selectedStage, done }),
      });
      setTrip(res.trip);
      if (done && selectedStage < 8) setSelectedStage(selectedStage + 1);
      onNotify(done ? `«${stDef.name}» tamamlandı!` : `«${stDef.name}» yenidən açıldı`);
      const u = await apiFetch<any>("/api/v1/road/undo/latest");
      onUndoChanged(u.last_undo || null);
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const toggleDoc = async (docKey: string, got: boolean) => {
    try {
      const res = await apiFetch<any>(`/api/v1/road/trips/${trip.id}/docs`, {
        method: "POST",
        body: JSON.stringify({ doc_key: docKey, got }),
      });
      setTrip(res.trip);
      const u = await apiFetch<any>("/api/v1/road/undo/latest");
      onUndoChanged(u.last_undo || null);
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const saveOdometer = async (side: "loading" | "unloading") => {
    if (!Number(odoVal)) {
      onNotify("Odometr göstəricisini (km) yazın.");
      return;
    }
    try {
      const res = await apiFetch<any>(`/api/v1/road/trips/${trip.id}/odometer`, {
        method: "POST",
        body: JSON.stringify({ side, km: Number(odoVal), photo_name: odoPhoto }),
      });
      setTrip(res.trip);
      setOdoVal("");
      setOdoPhoto("");
      onNotify("Odometr qeydə alındı.");
      const u = await apiFetch<any>("/api/v1/road/undo/latest");
      onUndoChanged(u.last_undo || null);
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const updateCheckpoint = async (cpIndex: number, patch: any) => {
    try {
      const res = await apiFetch<any>(`/api/v1/road/trips/${trip.id}/checkpoints`, {
        method: "PATCH",
        body: JSON.stringify({ cp_index: cpIndex, ...patch }),
      });
      setTrip(res.trip);
      const u = await apiFetch<any>("/api/v1/road/undo/latest");
      onUndoChanged(u.last_undo || null);
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const addCheckpoint = async () => {
    if (!newCpName.trim()) return;
    try {
      const res = await apiFetch<any>(`/api/v1/road/trips/${trip.id}/checkpoints`, {
        method: "POST",
        body: JSON.stringify({ name: newCpName.trim(), kind: "border" }),
      });
      setTrip(res.trip);
      setNewCpName("");
      onNotify("Yol nöqtəsi əlavə edildi.");
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const toggleStop = async (stopId: string, done: boolean) => {
    try {
      const res = await apiFetch<any>(`/api/v1/road/trips/${trip.id}/stops`, {
        method: "POST",
        body: JSON.stringify({ stop_id: stopId, done, arrived: true }),
      });
      setTrip(res.trip);
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const saveGpsLocation = async () => {
    try {
      const res = await apiFetch<any>(`/api/v1/road/trips/${trip.id}`, {
        method: "PATCH",
        body: JSON.stringify({ gps_last_location: gpsDraft }),
      });
      setTrip(res.trip);
      onNotify("Son yerləşmə yeniləndi.");
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const addRoadEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evPlace.trim() && !evNote.trim()) return;
    try {
      const res = await apiFetch<any>(`/api/v1/road/trips/${trip.id}/events`, {
        method: "POST",
        body: JSON.stringify({ type: evType, place: evPlace, note: evNote }),
      });
      setTrip(res.trip);
      setEvPlace("");
      setEvNote("");
      onNotify("Hadisə əlavə edildi.");
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const doSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!swapNewVal.trim()) return;
    try {
      const res = await apiFetch<any>(`/api/v1/road/trips/${trip.id}/swap`, {
        method: "POST",
        body: JSON.stringify({ change_type: swapType, new_value: swapNewVal.trim(), reason: swapReason }),
      });
      setTrip(res.trip);
      setSwapNewVal("");
      setSwapReason("");
      onNotify("Dəyişiklik tarixçəyə yazıldı.");
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-xl border border-[#D1D5DB] bg-white hover:bg-neutral-50 grid place-items-center"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-extrabold text-[#1E1E1E]">{trip.trip_code}</h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#DDF32C] text-[#1E1E1E]">
                {trip.current_stage_label}
              </span>
              {trip.order_group_code && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#1E1E1E] text-white">
                  Sifariş {trip.order_group_code}
                </span>
              )}
            </div>
            <p className="text-sm text-[#6B7280]">
              {trip.origin} → {trip.destination} · {trip.client_name} · 🚛 {trip.truck_plate || "—"} · 👤 {trip.driver_name || "—"}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          {trip.ownership_kind !== "kenar" && trip.current_stage >= 5 && !trip.return_trip_code && (
            <button
              type="button"
              onClick={() => onStartReturnTrip(trip)}
              className="px-3.5 py-2 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold flex items-center gap-1.5"
            >
              <Repeat className="w-4 h-4" /> Qayıdış yükü əlavə et
            </button>
          )}
          <button
            type="button"
            onClick={() => load(true)}
            className="px-3 py-2 rounded-xl border border-[#D1D5DB] bg-white text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Yenilə
          </button>
        </div>
      </div>

      {/* Multi-truck order switcher */}
      {siblings.length > 1 && (
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-[#6B7280]">Sifarişin digər maşınları ({trip.order_group_code}):</span>
          {siblings.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onOpenTrip(s.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                s.id === trip.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#1E1E1E] hover:bg-neutral-200"
              }`}
            >
              {s.trip_code} ({s.truck_plate || "—"})
            </button>
          ))}
        </div>
      )}

      {/* 9-Stage Horizontal Clickable Tracker (.trk) */}
      <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4">
        <RoadTripTrack trip={trip} selectedStage={selectedStage} onSelectStage={setSelectedStage} />
      </div>

      {/* Situational "Növbəti addım" Card (.next — bordered with Brand Book dark/lime accent) */}
      <div className="bg-[#FCFCFC] border-2 border-[#1E1E1E] rounded-2xl p-5 space-y-4">
        {readOnly && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
            👁 Yalnız baxış: bu hesab reysi dəyişə bilmir
          </div>
        )}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-[#6B7280] uppercase">
              Mərhələ {selectedStage + 1} / 9 · {stObj.done ? "Tamamlanıb" : selectedStage === trip.current_stage ? "İndiki mərhələ" : "Gözləyir"}
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#1E1E1E] mt-0.5">{stDef.name}</h2>
            <p className="text-sm text-[#6B7280]">{stDef.hint}</p>
          </div>

          {!readOnly && (
            <div className="flex gap-2">
              {!stObj.done ? (
                <button
                  type="button"
                  onClick={() => toggleStageDone(true)}
                  className="px-5 py-3 rounded-xl bg-[#DDF32C] hover:bg-[#d2e820] text-[#1E1E1E] font-extrabold text-sm shadow-sm transition-colors"
                >
                  ✓ Oldu: {stDef.short}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => toggleStageDone(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#D1D5DB] bg-white hover:bg-neutral-50 text-xs font-bold text-[#1E1E1E] flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Mərhələni yenidən aç
                </button>
              )}
            </div>
          )}
        </div>

        {/* Situational Tasks List (.tasks / .task) */}
        <div className="space-y-2">
          {tasks.map((tk) => (
            <div
              key={tk.id}
              className={`rounded-xl p-3.5 border flex flex-wrap items-center justify-between gap-3 ${
                tk.done ? "bg-emerald-50 border-emerald-200" : "bg-[#F2F2F7] border-[#E5E7EB]"
              }`}
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <span
                  className={`w-7 h-7 rounded-full grid place-items-center font-extrabold text-xs shrink-0 mt-0.5 ${
                    tk.done ? "bg-emerald-600 text-white" : "bg-white border-2 border-[#D1D5DB] text-[#6B7280]"
                  }`}
                >
                  {tk.done ? "✓" : "•"}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#1E1E1E]">
                    {tk.title} {tk.required && !tk.done && <span className="text-red-600">*</span>}
                  </div>
                  <div className="text-xs text-[#6B7280] mt-0.5">{tk.hint}</div>
                </div>
              </div>

              {/* Inline contextual actions per task kind */}
              <div className="flex flex-wrap items-center gap-2">
                {tk.kind === "doc" && (
                  <button
                    type="button"
                    onClick={() => toggleDoc(tk.doc_key, !tk.done)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      tk.done ? "bg-white border border-emerald-300 text-emerald-800" : "bg-[#1E1E1E] text-[#DDF32C]"
                    }`}
                  >
                    {tk.done ? "Var ✓ (Dəyiş)" : "Var / Yükləndi"}
                  </button>
                )}

                {tk.kind === "odometer" && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      value={odoVal}
                      onChange={(e) => setOdoVal(e.target.value)}
                      placeholder="km (məs. 124500)"
                      className="w-32 h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold"
                    />
                    <input
                      value={odoPhoto}
                      onChange={(e) => setOdoPhoto(e.target.value)}
                      placeholder="Foto adı"
                      className="w-28 h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => saveOdometer(tk.side)}
                      className="h-9 px-3 rounded-lg bg-[#1E1E1E] text-[#DDF32C] text-xs font-bold"
                    >
                      Yaz
                    </button>
                  </div>
                )}

                {tk.kind === "checkpoint" && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateCheckpoint(tk.cp_index, { done: !tk.done })}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                        tk.done ? "bg-white border border-emerald-300 text-emerald-800" : "bg-[#1E1E1E] text-[#DDF32C]"
                      }`}
                    >
                      {tk.done ? "Keçildi ✓" : "Keçildi"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateCheckpoint(tk.cp_index, { cmr_stamp: !(trip.checkpoints?.[tk.cp_index]?.cmr_stamp) })
                      }
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${
                        trip.checkpoints?.[tk.cp_index]?.cmr_stamp
                          ? "bg-[#DDF32C] border-[#1E1E1E] text-[#1E1E1E]"
                          : "bg-white border-[#D1D5DB] text-[#333]"
                      }`}
                    >
                      CMR möhür şəkli
                    </button>
                  </div>
                )}

                {tk.kind === "stop" && (
                  <button
                    type="button"
                    onClick={() => toggleStop(tk.stop_id, !tk.done)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      tk.done ? "bg-white border border-emerald-300 text-emerald-800" : "bg-[#1E1E1E] text-[#DDF32C]"
                    }`}
                  >
                    {tk.done ? "Tamamlandı ✓" : "Tamamla"}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Collapsible Detail Section (.more — matches original road layout) */}
      <details className="space-y-4" open>
        <summary className="cursor-pointer font-bold text-base px-4 py-3.5 border border-[#E5E7EB] rounded-2xl bg-[#FCFCFC] text-[#1E1E1E] select-none">
          Ətraflı: əsas məlumat, nəqliyyat & odometr, nöqtələr, hadisələr
        </summary>
        <div className="pt-3 space-y-4">
          <div className="flex gap-2 border-b border-[#E5E7EB] overflow-x-auto">
            {[
              { id: "main", label: "Əsas & Yük" },
              { id: "fleet", label: "Nəqliyyat & Odometr" },
              { id: "route", label: "Marşrut & Nöqtələr" },
              { id: "events", label: "Hadisələr" },
            ].map((tb) => (
              <button
                key={tb.id}
                type="button"
                onClick={() => setDetailTab(tb.id as any)}
                className={`px-4 py-3 text-sm font-bold border-b-2 whitespace-nowrap transition-colors ${
                  detailTab === tb.id ? "border-[#1E1E1E] text-[#1E1E1E]" : "border-transparent text-[#6B7280] hover:text-[#1E1E1E]"
                }`}
              >
                {tb.label}
              </button>
            ))}
          </div>

      {/* TAB: Main & Cargo */}
      {detailTab === "main" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-5 space-y-2.5 text-sm">
            <h3 className="font-extrabold text-[#1E1E1E]">Sifariş və Marşrut</h3>
            <div className="flex justify-between"><span className="text-[#6B7280]">Müştəri</span><b>{trip.client_name}</b></div>
            <div className="flex justify-between"><span className="text-[#6B7280]">Göndərən / Alan</span><b>{trip.sender_name || "—"} / {trip.receiver_name || "—"}</b></div>
            <div className="flex justify-between"><span className="text-[#6B7280]">Marşrut</span><b>{trip.origin} → {trip.destination}</b></div>
            <div className="flex justify-between"><span className="text-[#6B7280]">Alternativ yol (via)</span><b>{trip.via_route || "Əsas yol"}</b></div>
            <div className="flex justify-between"><span className="text-[#6B7280]">Plan məsafə / gün</span><b>{trip.distance_km || 0} km · ~{trip.est_days} gün</b></div>
            <div className="flex justify-between"><span className="text-[#6B7280]">Yükləmə tarixi</span><b>{trip.load_date || "—"}</b></div>
            <div className="pt-2 border-t border-[#E5E7EB] flex gap-2">
              <input
                value={gpsDraft}
                onChange={(e) => setGpsDraft(e.target.value)}
                placeholder="Son yerləşmə (məs: Yalama sərhəd)"
                className="flex-1 h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-xs"
              />
              <button
                type="button"
                onClick={saveGpsLocation}
                className="px-3.5 rounded-xl bg-[#1E1E1E] text-[#DDF32C] text-xs font-bold"
              >
                Yer yenilə
              </button>
            </div>
          </div>

          <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-5 space-y-2.5 text-sm">
            <h3 className="font-extrabold text-[#1E1E1E]">Yük parametrləri</h3>
            <div className="flex justify-between"><span className="text-[#6B7280]">Yükün adı</span><b>{trip.cargo_name}</b></div>
            <div className="flex justify-between"><span className="text-[#6B7280]">Ümumi göstərici</span><b>{formatCargoSummary(trip)}</b></div>
            <div className="flex justify-between"><span className="text-[#6B7280]">Daşıma tipi</span><b>{trip.cargo_type}</b></div>
            <div className="flex justify-between"><span className="text-[#6B7280]">Temperatur / ADR</span><b>{trip.cargo_temp} · {trip.cargo_adr ? "ADR (Təhlükəli)" : "Adi"}</b></div>
            <div className="flex justify-between"><span className="text-[#6B7280]">CMR № / TIR Carnet</span><b>{trip.cmr_number || "—"} / {trip.tir_carnet_no || "—"}</b></div>
            {trip.notes && <div className="pt-2 border-t border-[#E5E7EB] text-xs text-[#6B7280]">Qeyd: {trip.notes}</div>}
          </div>
        </div>
      )}

      {/* TAB: Fleet & Odometer */}
      {detailTab === "fleet" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-5 space-y-3">
            <h3 className="font-extrabold text-[#1E1E1E] flex items-center gap-2">
              <Gauge className="w-4 h-4" /> Odometr və Real Yürüş (km)
            </h3>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="bg-[#F2F2F7] rounded-xl p-3">
                <div className="text-xs text-[#6B7280]">Yükləmə odometri</div>
                <div className="text-lg font-extrabold text-[#1E1E1E]">{odoMetrics.loading_km ?? "—"} km</div>
              </div>
              <div className="bg-[#F2F2F7] rounded-xl p-3">
                <div className="text-xs text-[#6B7280]">Boşaltma odometri</div>
                <div className="text-lg font-extrabold text-[#1E1E1E]">{odoMetrics.unloading_km ?? "—"} km</div>
              </div>
              <div className="bg-[#F2F2F7] rounded-xl p-3">
                <div className="text-xs text-[#6B7280]">Real yürüş (Fakt)</div>
                <div className="text-lg font-extrabold text-emerald-700">{odoMetrics.actual_km ?? "—"} km</div>
              </div>
              <div className="bg-[#F2F2F7] rounded-xl p-3">
                <div className="text-xs text-[#6B7280]">Boş gediş (əvvəlki reysdən)</div>
                <div className="text-lg font-extrabold text-amber-700">{odoMetrics.deadhead_km ?? "—"} km</div>
              </div>
            </div>
          </div>

          <form onSubmit={doSwap} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-5 space-y-3">
            <h3 className="font-extrabold text-[#1E1E1E]">Yolda Dartıcı / Qoşqu / Sürücü Dəyişmə</h3>
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={swapType}
                onChange={(e) => setSwapType(e.target.value as any)}
                className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm font-bold"
              >
                <option value="trailer">Qoşqu dəyişdi</option>
                <option value="truck">Dartıcı dəyişdi</option>
                <option value="driver">Sürücü dəyişdi</option>
              </select>
              <input
                value={swapNewVal}
                onChange={(e) => setSwapNewVal(e.target.value)}
                placeholder="Yeni nömrə / ad"
                className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm"
                required
              />
              <input
                value={swapReason}
                onChange={(e) => setSwapReason(e.target.value)}
                placeholder="Səbəb (məs: təkər / təmir)"
                className="col-span-2 h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#1E1E1E] text-[#DDF32C] text-xs font-extrabold">
              Dəyişikliyi qeydə al
            </button>
            {(trip.changes || []).length > 0 && (
              <div className="pt-2 border-t border-[#E5E7EB] space-y-1 text-xs">
                {trip.changes.map((c: any, idx: number) => (
                  <div key={idx} className="text-[#333]">
                    <b>{c.date}</b> · {c.change_type}: {c.from_val || "—"} → <b>{c.to_val}</b> ({c.reason || "—"})
                  </div>
                ))}
              </div>
            )}
          </form>
        </div>
      )}

      {/* TAB: Route & Checkpoints */}
      {detailTab === "route" && (
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-extrabold text-[#1E1E1E] flex items-center gap-2">
              <FileCheck2 className="w-4 h-4" /> Sərhəd, Gömrük və CMR Möhür Nöqtələri
            </h3>
            <div className="flex gap-2">
              <input
                value={newCpName}
                onChange={(e) => setNewCpName(e.target.value)}
                placeholder="Yeni nöqtə (məs: Sarpi gömrüyü)"
                className="h-9 px-3 rounded-xl border border-[#D1D5DB] bg-white text-xs"
              />
              <button
                type="button"
                onClick={addCheckpoint}
                className="h-9 px-3 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold"
              >
                + Əlavə et
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {(trip.checkpoints || []).map((cp: any, idx: number) => (
              <div key={cp.id || idx} className="p-3.5 rounded-xl bg-[#F2F2F7] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm text-[#1E1E1E]">
                    {idx + 1}. {cp.name}
                  </div>
                  <div className="text-xs text-[#6B7280]">
                    {cp.done ? `Keçildi: ${cp.date} ${cp.time}` : "Gözləyir"} ·{" "}
                    {cp.cmr_stamp ? "CMR möhür şəkli var ✓" : cp.cmr_no_stamp ? "Möhür vurulmadı" : "Möhür şəkli qeyd edilməyib"}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => updateCheckpoint(idx, { done: !cp.done })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      cp.done ? "bg-emerald-600 text-white" : "bg-[#1E1E1E] text-[#DDF32C]"
                    }`}
                  >
                    {cp.done ? "Keçildi ✓" : "Keçildi qeyd et"}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCheckpoint(idx, { cmr_stamp: !cp.cmr_stamp })}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${
                      cp.cmr_stamp ? "bg-[#DDF32C] border-[#1E1E1E] text-[#1E1E1E]" : "bg-white border-[#D1D5DB]"
                    }`}
                  >
                    CMR Möhür
                  </button>
                  <button
                    type="button"
                    onClick={() => updateCheckpoint(idx, { cmr_no_stamp: !cp.cmr_no_stamp })}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-[#D1D5DB] text-[#6B7280]"
                  >
                    Möhür vurulmadı
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: Events (Purely Operational — Legal Damage Protocol lives in 06-legal!) */}
      {detailTab === "events" && (
        <form onSubmit={addRoadEvent} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-5 space-y-3">
          <h3 className="font-extrabold text-[#1E1E1E]">Yolda Hadisə Qeydiyyatı</h3>
          {!readOnly && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={evType}
                  onChange={(e) => setEvType(e.target.value)}
                  className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm font-bold"
                >
                  {["Sərhəd keçidi", "Gömrük yoxlaması", "Yolda təmir", "Gecikmə / növbə", "Boşaltma gözləməsi", "Digər"].map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
                <input
                  value={evPlace}
                  onChange={(e) => setEvPlace(e.target.value)}
                  placeholder="Yer (məs: Mahaçqala)"
                  className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm"
                />
                <input
                  value={evNote}
                  onChange={(e) => setEvNote(e.target.value)}
                  placeholder="Qısa təsvir"
                  className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-sm"
                />
              </div>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold">
                + Hadisə yaz
              </button>
            </>
          )}
          <div className="space-y-1.5 pt-2 border-t border-[#E5E7EB]">
            {(trip.events || []).length === 0 ? (
              <div className="text-xs text-[#6B7280]">Hələ hadisə qeyd edilməyib.</div>
            ) : (
              trip.events.map((ev: any, idx: number) => (
                <div key={idx} className="text-xs bg-[#F2F2F7] rounded-lg px-3 py-2">
                  <b>{ev.date} {ev.time}</b> · <span className="font-bold">{ev.type}</span> ({ev.place}) — {ev.note}
                </div>
              ))
            )}
          </div>
          <p className="text-xs text-[#6B7280]">
            Yük zədələnməsi / plomb pozulması varsa, rəsmi ikidilli Zərər Aktını <b>Hüquq &amp; Gömrük → Yük İddiaları &amp; Zərər Aktı</b> bölməsindən tərtib edin.
          </p>
        </form>
      )}
        </div>
      </details>
    </div>
  );
}
