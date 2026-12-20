"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BookOpen, CheckCircle2, Plus, RefreshCw, Truck, User } from "lucide-react";
import { apiFetch } from "@/lib/api";

interface Props {
  onNotify: (msg: string) => void;
}

const STATUS_FILTERS = [
  { id: "all", label: "Hamısı" },
  { id: "anbar", label: "Anbarda" },
  { id: "sur", label: "Sürücüdə" },
  { id: "reys", label: "Reysdə" },
  { id: "qay", label: "Qaytarılıb" },
  { id: "done", label: "ABADA-ya təhvil" },
  { id: "itib", label: "İtib!" },
];

export function LogisticsTirCarnetWorkspace({ onNotify }: Props) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [carnets, setCarnets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [carnetNo, setCarnetNo] = useState("");
  const [pagesCount, setPagesCount] = useState("14");
  const [validUntil, setValidUntil] = useState("");
  const [driverName, setDriverName] = useState("");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [notes, setNotes] = useState("");

  const [activeAction, setActiveAction] = useState<{ id: string; action: string } | null>(null);
  const [actDriver, setActDriver] = useState("");
  const [actVehicle, setActVehicle] = useState("");
  const [actShipment, setActShipment] = useState("");
  const [actNote, setActNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>(`/api/v1/logistics/tir-carnets?status=${statusFilter}`);
      setCarnets(res.carnets || []);
      setCounts(res.counts || {});
    } catch (e: any) {
      onNotify(e.message || "TIR Carnet siyahısı yüklənmədi");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!carnetNo.trim() || !validUntil) {
      onNotify("Carnet nömrəsi və etibarlılıq tarixi məcburidir.");
      return;
    }
    try {
      await apiFetch("/api/v1/logistics/tir-carnets", {
        method: "POST",
        body: JSON.stringify({
          carnet_no: carnetNo.trim(),
          pages_count: Number(pagesCount) || 14,
          valid_until: validUntil,
          driver_name: driverName.trim(),
          vehicle_plate: vehiclePlate.trim(),
          notes: notes.trim(),
        }),
      });
      setCarnetNo("");
      setDriverName("");
      setVehiclePlate("");
      setNotes("");
      onNotify("TIR Carnet qeydiyyata alındı.");
      load();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const runAction = async (id: string, action: string, direct = false) => {
    if (!direct) {
      setActiveAction({ id, action });
      setActDriver("");
      setActVehicle("");
      setActShipment("");
      setActNote("");
      return;
    }
    try {
      await apiFetch(`/api/v1/logistics/tir-carnets/${id}/action`, {
        method: "POST",
        body: JSON.stringify({
          action,
          driver_name: actDriver,
          vehicle_plate: actVehicle,
          shipment_code: actShipment,
          note: actNote,
        }),
      });
      setActiveAction(null);
      onNotify("TIR Carnet statusu yeniləndi.");
      load();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const pillTone = (tone: string) => {
    if (tone === "danger") return "bg-red-100 text-red-800 border-red-200";
    if (tone === "warn") return "bg-amber-100 text-amber-800 border-amber-200";
    if (tone === "ok") return "bg-emerald-100 text-emerald-800 border-emerald-200";
    if (tone === "accent") return "bg-[#DDF32C] text-[#1E1E1E] border-[#C8DD1A]";
    return "bg-neutral-100 text-neutral-700 border-neutral-200";
  };

  return (
    <div className="space-y-5">
      <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-[#1E1E1E] flex items-center gap-2">
            <BookOpen className="w-5 h-5" /> TIR Carnet Dövriyyəsi (Beynəlxalq Tranzit)
          </h2>
          <p className="text-sm text-[#6B7280] mt-1">
            ABADA-dan alınan TIR Carnet kitabçalarının tam uçotu: Anbar → Sürücü → Reys → Ofisə qayıdış → ABADA təhvili.
          </p>
        </div>
        <button
          onClick={load}
          className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white hover:bg-neutral-50 text-sm font-semibold text-[#1E1E1E] flex items-center gap-2"
        >
          <RefreshCw className="w-4 h-4" /> Yenilə
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { k: "anbar", label: "Anbarda", cls: "text-[#1E1E1E]" },
          { k: "sur", label: "Sürücüdə", cls: "text-[#1E1E1E]" },
          { k: "reys", label: "Reysdə", cls: "text-emerald-700" },
          { k: "qay", label: "Qaytarılıb", cls: "text-amber-700" },
          { k: "done", label: "ABADA-ya təhvil", cls: "text-emerald-700" },
          { k: "itib", label: "İtib!", cls: "text-red-700" },
        ].map((item) => (
          <div key={item.k} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4">
            <div className="text-xs font-semibold text-[#6B7280]">{item.label}</div>
            <div className={`text-2xl font-extrabold mt-1 ${item.cls}`}>{counts[item.k] || 0}</div>
          </div>
        ))}
      </div>

      {/* Add new TIR Carnet */}
      <form onSubmit={handleCreate} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-5 space-y-3">
        <div className="text-sm font-bold text-[#1E1E1E] flex items-center gap-1.5">
          <Plus className="w-4 h-4" /> Yeni TIR Carnet əlavə et
        </div>
        <div className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <input
            value={carnetNo}
            onChange={(e) => setCarnetNo(e.target.value)}
            placeholder="Carnet № (məs. XC-88442211)"
            className="px-3 py-2.5 rounded-xl border border-[#D1D5DB] bg-white text-sm font-medium"
            required
          />
          <select
            value={pagesCount}
            onChange={(e) => setPagesCount(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-[#D1D5DB] bg-white text-sm font-medium"
          >
            <option value="6">6 vərəqli</option>
            <option value="14">14 vərəqli</option>
            <option value="20">20 vərəqli</option>
          </select>
          <input
            type="date"
            value={validUntil}
            onChange={(e) => setValidUntil(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-[#D1D5DB] bg-white text-sm font-medium"
            required
          />
          <input
            value={driverName}
            onChange={(e) => setDriverName(e.target.value)}
            placeholder="Sürücü (istəyə bağlı)"
            className="px-3 py-2.5 rounded-xl border border-[#D1D5DB] bg-white text-sm"
          />
          <input
            value={vehiclePlate}
            onChange={(e) => setVehiclePlate(e.target.value)}
            placeholder="Maşın № (istəyə bağlı)"
            className="px-3 py-2.5 rounded-xl border border-[#D1D5DB] bg-white text-sm"
          />
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-[#DDF32C] hover:bg-[#d2e820] text-[#1E1E1E] font-extrabold text-sm transition-colors"
          >
            + Qeydiyyata al
          </button>
        </div>
      </form>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setStatusFilter(f.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
              statusFilter === f.id
                ? "bg-[#1E1E1E] text-[#DDF32C]"
                : "bg-[#FCFCFC] text-[#333333] border border-[#E5E7EB] hover:bg-neutral-100"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* List */}
      {loading ? (
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-8 text-center text-sm text-[#6B7280]">
          Yüklənir...
        </div>
      ) : carnets.length === 0 ? (
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-8 text-center text-sm text-[#6B7280]">
          Bu filtr üzrə TIR Carnet yoxdur.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {carnets.map((c) => (
            <div
              key={c.id}
              className={`bg-[#FCFCFC] rounded-2xl p-5 space-y-3 border ${
                c.status === "itib" ? "border-2 border-red-500" : "border-[#E5E7EB]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-lg font-extrabold text-[#1E1E1E]">№ {c.carnet_no}</span>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${pillTone(c.status_tone)}`}>
                      {c.status_label}
                    </span>
                    <span className="text-xs font-semibold text-[#6B7280] bg-neutral-100 px-2 py-0.5 rounded-full">
                      {c.pages_count} vərəq
                    </span>
                  </div>
                  <div className="text-xs text-[#6B7280] mt-1">
                    Etibarlıdır: <b className="text-[#1E1E1E]">{c.valid_until}</b>
                    {c.days_left !== null && c.status !== "done" && (
                      <span className={`ml-2 font-bold ${c.days_left < 0 ? "text-red-600" : c.days_left <= 15 ? "text-amber-600" : "text-emerald-700"}`}>
                        ({c.days_left < 0 ? `${Math.abs(c.days_left)} gün gecikib!` : `${c.days_left} gün qalıb`})
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 text-sm text-[#333333]">
                <span className="flex items-center gap-1.5">
                  <User className="w-4 h-4 text-[#6B7280]" /> <b>{c.driver_name || "—"}</b>
                </span>
                <span className="flex items-center gap-1.5">
                  <Truck className="w-4 h-4 text-[#6B7280]" /> {c.vehicle_plate || "—"}
                </span>
                {c.shipment_code && (
                  <span className="px-2 py-0.5 rounded-md bg-neutral-100 text-xs font-bold">
                    Daşıma: {c.shipment_code}
                  </span>
                )}
              </div>

              {c.status === "itib" && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <b>Dərhal ABADA-ya və gömrüyə yazılı məlumat verin!</b>
                    {c.lost_note && <p className="mt-0.5">{c.lost_note}</p>}
                  </div>
                </div>
              )}

              {/* Inline Action Drawer */}
              {activeAction && activeAction.id === c.id ? (
                <div className="bg-[#F2F2F7] rounded-xl p-3 space-y-2.5">
                  {activeAction.action === "lost" ? (
                    <>
                      <p className="text-xs font-bold text-red-700">
                        Carnet itibsə, ABADA və gömrük rüsumları şirkətdən tələb oluna bilər. Harada və necə itdiyini yazın:
                      </p>
                      <input
                        value={actNote}
                        onChange={(e) => setActNote(e.target.value)}
                        placeholder="Məs: Sərhəd keçidində itdi..."
                        className="w-full px-3 py-2 rounded-lg border border-[#D1D5DB] bg-white text-sm"
                      />
                    </>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(activeAction.action === "give" || activeAction.action === "move") && (
                        <>
                          <input
                            value={actDriver}
                            onChange={(e) => setActDriver(e.target.value)}
                            placeholder={activeAction.action === "move" ? "Yeni sürücü adı" : "Sürücü adı"}
                            className="px-3 py-2 rounded-lg border border-[#D1D5DB] bg-white text-sm"
                          />
                          <input
                            value={actVehicle}
                            onChange={(e) => setActVehicle(e.target.value)}
                            placeholder="Maşın nömrəsi"
                            className="px-3 py-2 rounded-lg border border-[#D1D5DB] bg-white text-sm"
                          />
                        </>
                      )}
                      {activeAction.action === "attach_shipment" && (
                        <input
                          value={actShipment}
                          onChange={(e) => setActShipment(e.target.value)}
                          placeholder="Daşıma kodu (məs. UYL-2026-001)"
                          className="px-3 py-2 rounded-lg border border-[#D1D5DB] bg-white text-sm sm:col-span-2"
                        />
                      )}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      onClick={() => runAction(c.id, activeAction.action, true)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
                        activeAction.action === "lost"
                          ? "bg-red-600 text-white"
                          : "bg-[#DDF32C] text-[#1E1E1E]"
                      }`}
                    >
                      Təsdiqlə
                    </button>
                    <button
                      onClick={() => setActiveAction(null)}
                      className="px-3.5 py-1.5 rounded-lg bg-white border border-[#D1D5DB] text-xs font-semibold"
                    >
                      Ləğv et
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2 pt-1">
                  {c.status === "anbar" && (
                    <button
                      onClick={() => runAction(c.id, "give")}
                      className="px-3 py-1.5 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold"
                    >
                      Sürücüyə ver
                    </button>
                  )}
                  {c.status === "sur" && (
                    <>
                      <button
                        onClick={() => runAction(c.id, "attach_shipment")}
                        className="px-3 py-1.5 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold"
                      >
                        Daşımaya bağla
                      </button>
                      <button
                        onClick={() => runAction(c.id, "move")}
                        className="px-3 py-1.5 rounded-xl bg-[#1E1E1E] text-white text-xs font-bold"
                      >
                        Başqa sürücüyə keçir
                      </button>
                      <button
                        onClick={() => runAction(c.id, "office", true)}
                        className="px-3 py-1.5 rounded-xl border border-[#D1D5DB] text-xs font-semibold"
                      >
                        Ofisə qaytarıldı
                      </button>
                    </>
                  )}
                  {c.status === "reys" && (
                    <button
                      onClick={() => runAction(c.id, "back", true)}
                      className="px-3 py-1.5 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold"
                    >
                      Sürücüdən geri alındı
                    </button>
                  )}
                  {c.status === "qay" && (
                    <button
                      onClick={() => runAction(c.id, "done", true)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> ABADA-ya təhvil verildi
                    </button>
                  )}
                  {c.status !== "done" && c.status !== "itib" && (
                    <button
                      onClick={() => runAction(c.id, "lost")}
                      className="px-3 py-1.5 rounded-xl text-red-700 hover:bg-red-50 text-xs font-bold ml-auto"
                    >
                      İtib!
                    </button>
                  )}
                </div>
              )}

              {Array.isArray(c.history) && c.history.length > 0 && (
                <details className="text-xs text-[#6B7280] pt-1 border-t border-[#E5E7EB]">
                  <summary className="cursor-pointer font-semibold py-1">
                    Hərəkət tarixçəsi ({c.history.length})
                  </summary>
                  <div className="space-y-1 mt-1.5">
                    {c.history.map((h: any, idx: number) => (
                      <div key={idx} className="flex justify-between gap-2">
                        <span>
                          <b>{h.date}</b> · {h.action}
                        </span>
                        <span>{h.driver || ""}</span>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
