"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ErpLinkButton } from "@/erp/ErpNavigationContext";

const STAGES = [
  { index: 0, label: "1. Sifariş qəbul edildi" },
  { index: 1, label: "2. Yükləndi" },
  { index: 2, label: "3. Yoldadır" },
  { index: 3, label: "4. Gömrük / Təhvil hazırlığı" },
  { index: 4, label: "5. Təhvil verildi ✓" },
];

export function TrackingAdminWorkspace({ onNotify }: { onNotify: (msg: string) => void }) {
  const [cargos, setCargos] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [selectedDetail, setSelectedDetail] = useState<any>(null);
  const [trackBaseUrl, setTrackBaseUrl] = useState("https://track.uyol.app");
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create cargo modal
  const [showCreate, setShowCreate] = useState(false);
  const [cCode, setCCode] = useState("");
  const [cCustomer, setCCustomer] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cCargo, setCCargo] = useState("Kommersiya yükü");
  const [cWeight, setCWeight] = useState("");
  const [cPackages, setCPackages] = useState("");
  const [cOrigin, setCOrigin] = useState("");
  const [cDest, setCDest] = useState("");
  const [cLocation, setCLocation] = useState("");
  const [cStage, setCStage] = useState(0);
  const [cEtaDate, setCEtaDate] = useState("");
  const [cEtaWindow, setCEtaWindow] = useState("");
  const [cPlate, setCPlate] = useState("");
  const [cNote, setCNote] = useState("");

  // Add live status / location event form
  const [evStage, setEvStage] = useState(2);
  const [evTitle, setEvTitle] = useState("");
  const [evLocation, setEvLocation] = useState("");
  const [evNote, setEvNote] = useState("");
  const [evEta, setEvEta] = useState("");
  const [evDelayed, setEvDelayed] = useState(false);
  const [evDelayNote, setEvDelayNote] = useState("");

  // Company support card modal
  const [showProfile, setShowProfile] = useState(false);
  const [profName, setProfName] = useState("UYOL Logistics");
  const [profPhone, setProfPhone] = useState("");
  const [profWa, setProfWa] = useState("");
  const [profEmail, setProfEmail] = useState("");
  const [profHours, setProfHours] = useState("B.e. – Şənbə, 09:00 – 19:00");
  const [profNote, setProfNote] = useState("");

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>("/api/v1/tracking/cargos");
      const list = res.cargos || [];
      setCargos(list);
      if (res.public_track_base_url) setTrackBaseUrl(res.public_track_base_url);
      setSelectedId((prev) => (prev && list.some((x: any) => x.id === prev) ? prev : list[0]?.id || ""));
    } catch (e: any) {
      onNotify(`Yük izləmə siyahısı yüklənmədi: ${e?.message}`);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  const loadDetail = useCallback(async (id: string) => {
    if (!id) {
      setSelectedDetail(null);
      return;
    }
    try {
      const d = await apiFetch<any>(`/api/v1/tracking/cargos/${id}`);
      setSelectedDetail(d);
      setEvStage(Number(d.stage_index || 0));
      setEvLocation(d.current_location || "");
      setEvEta(d.eta_date || "");
      setEvDelayed(Boolean(d.is_delayed));
      setEvDelayNote(d.delay_note || "");
    } catch {
      setSelectedDetail(null);
    }
  }, []);

  const loadProfile = useCallback(async () => {
    try {
      const p = await apiFetch<any>("/api/v1/tracking/profile");
      setProfName(p.company_name || "UYOL Logistics");
      setProfPhone(p.support_phone || "");
      setProfWa(p.whatsapp_number || "");
      setProfEmail(p.support_email || "");
      setProfHours(p.support_hours || "B.e. – Şənbə, 09:00 – 19:00");
      setProfNote(p.welcome_note || "");
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadList();
    loadProfile();
  }, [loadList, loadProfile]);

  useEffect(() => {
    loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return cargos;
    return cargos.filter(
      (c) =>
        (c.tracking_code || "").toLowerCase().includes(q) ||
        (c.customer_name || "").toLowerCase().includes(q) ||
        (c.origin_city || "").toLowerCase().includes(q) ||
        (c.destination_city || "").toLowerCase().includes(q) ||
        (c.vehicle_plate || "").toLowerCase().includes(q)
    );
  }, [cargos, search]);

  const handleImportRoad = async () => {
    setImporting(true);
    try {
      const res = await apiFetch<any>("/api/v1/tracking/cargos/import-road", { method: "POST" });
      await loadList();
      onNotify(`Road reyslərindən sinxronlandı: ${res.created} yeni, ${res.updated} yeniləndi ✓`);
    } catch (e: any) {
      onNotify(`Sinxronizasiya xətası: ${e?.message}`);
    } finally {
      setImporting(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiFetch<any>("/api/v1/tracking/cargos", {
        method: "POST",
        body: JSON.stringify({
          tracking_code: cCode.trim(),
          customer_name: cCustomer.trim(),
          customer_phone: cPhone.trim(),
          cargo_name: cCargo.trim() || "Kommersiya yükü",
          weight_kg: Number(cWeight || 0),
          packages_count: Number(cPackages || 0),
          origin_city: cOrigin.trim(),
          destination_city: cDest.trim(),
          current_location: cLocation.trim() || cOrigin.trim(),
          stage_index: cStage,
          eta_date: cEtaDate.trim(),
          eta_window: cEtaWindow.trim(),
          vehicle_plate: cPlate.trim(),
          status_note: cNote.trim(),
        }),
      });
      setShowCreate(false);
      setCCode("");
      setCCustomer("");
      setCPhone("");
      setCCargo("Kommersiya yükü");
      setCWeight("");
      setCPackages("");
      setCOrigin("");
      setCDest("");
      setCLocation("");
      setCStage(0);
      setCEtaDate("");
      setCEtaWindow("");
      setCPlate("");
      setCNote("");
      await loadList();
      if (created?.id) setSelectedId(created.id);
      onNotify(`Yeni izləmə kodu yaradıldı: ${created.tracking_code} ✓`);
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    const titleToSend = evTitle.trim() || STAGES[evStage]?.label.replace(/^\d+\.\s*/, "") || "Status yeniləndi";
    try {
      const updated = await apiFetch<any>(`/api/v1/tracking/cargos/${selectedDetail.id}/events`, {
        method: "POST",
        body: JSON.stringify({
          stage_index: evStage,
          title: titleToSend,
          location: evLocation.trim(),
          note: evNote.trim(),
          eta_date: evEta.trim(),
          is_delayed: evDelayed,
          delay_note: evDelayNote.trim(),
        }),
      });
      setSelectedDetail(updated);
      setEvTitle("");
      setEvNote("");
      await loadList();
      onNotify(`«${selectedDetail.tracking_code}» statusu yeniləndi — müştəri artıq canlı görür ✓`);
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/tracking/profile", {
        method: "PUT",
        body: JSON.stringify({
          company_name: profName.trim(),
          support_phone: profPhone.trim(),
          whatsapp_number: profWa.trim(),
          support_email: profEmail.trim(),
          support_hours: profHours.trim(),
          welcome_note: profNote.trim(),
        }),
      });
      setShowProfile(false);
      onNotify("Müştəri dəstək kartı yadda saxlanıldı ✓");
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  const handleDelete = async (c: any) => {
    if (!window.confirm(`«${c.tracking_code}» (${c.customer_name}) izləmə kartını silmək istəyirsiniz?`)) return;
    try {
      await apiFetch(`/api/v1/tracking/cargos/${c.id}`, { method: "DELETE" });
      await loadList();
      onNotify("İzləmə kartı silindi.");
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  const copyShareUrl = async (c: any) => {
    const url = c.share_url || `${trackBaseUrl}/${c.tracking_code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(c.id);
      setTimeout(() => setCopiedId(null), 2500);
      onNotify(`Müştəri linki kopyalandı: ${url}`);
    } catch {
      onNotify(url);
    }
  };

  const buildWhatsappShareHref = (c: any) => {
    const url = c.share_url || `${trackBaseUrl}/${c.tracking_code}`;
    const msg = `Salam, ${c.customer_name || "hörmətli müştəri"}! ${c.origin_city} → ${c.destination_city} yükünüzü canlı izləmək üçün link:\n${url}\nİzləmə kodu: ${c.tracking_code}`;
    const phoneDigits = String(c.customer_phone || "").replace(/\D+/g, "");
    return phoneDigits
      ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="space-y-4">
      {/* Top Control Strip */}
      <div className="rounded-[14px] bg-[#1E1E1E] text-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#DDF32C] uppercase">
            <Truck className="w-3.5 h-3.5" /> Müştəri Yük İzləmə Portalı ({trackBaseUrl.replace(/^https?:\/\//, "")})
          </div>
          <div className="text-[15px] font-bold mt-0.5">
            Cəmi {cargos.length} izləmə kodu ·{" "}
            <span className="text-[#DDF32C]">
              {cargos.filter((c) => c.stage_index < 4).length} aktiv yolda
            </span>
          </div>
          <p className="text-[11.5px] text-[#C5C5D0] mt-0.5">
            Müştəriyə qısa link göndərin — qeydiyyatsız, bir kliklə yükün harada olduğunu və çatma tarixini görsün. Daxili qiymətlər heç vaxt göstərilmir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ErpLinkButton
            target={{ area: "work", tab: "road_trips" }}
            className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            Reyslər
          </ErpLinkButton>
          <ErpLinkButton
            target={{ area: "work", tab: "telegram_drivers_chat" }}
            className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            Telegram Çatı
          </ErpLinkButton>
          <button
            type="button"
            disabled={importing}
            onClick={handleImportRoad}
            className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className={`w-3.5 h-3.5 ${importing ? "animate-bounce" : ""}`} />
            <span>{importing ? "Gətirilir..." : "Road Reyslərindən Gətir"}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowProfile(true)}
            className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-[10px] text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" /> Dəstək Kartı
          </button>
          <a
            href="/track"
            target="_blank"
            rel="noreferrer"
            className="bg-white/10 hover:bg-white/20 text-[#DDF32C] px-3 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1"
          >
            İzləmə Saytı <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="uyol-btn-primary px-3.5 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Yeni İzləmə Kodu
          </button>
        </div>
      </div>

      {/* Main Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Cargo Cards List */}
        <div className="lg:col-span-5 uyol-card p-3.5 space-y-2.5 max-h-[680px] flex flex-col">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Kod, müştəri, şəhər, maşın axtar..."
                className="uyol-input w-full pl-8 pr-3 py-1.5 text-[12px]"
              />
            </div>
            <button type="button" onClick={loadList} className="uyol-btn-secondary p-2 cursor-pointer" title="Yenilə">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-[12.5px] text-[#666666] space-y-2">
                <div>Hələ müştəri izləmə kodu yaradılmayıb.</div>
                <div className="text-[11.5px]">
                  Yuxarıdan <b>«Road Reyslərindən Gətir»</b> və ya <b>«Yeni İzləmə Kodu»</b> düyməsinə basın.
                </div>
              </div>
            ) : (
              filtered.map((c) => {
                const active = c.id === selectedId;
                return (
                  <div
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    className={`p-3 rounded-[11px] border cursor-pointer transition-colors space-y-1.5 ${
                      active
                        ? "bg-[#1E1E1E] border-[#1E1E1E] text-white"
                        : "bg-[#FCFCFC] border-[#E6E6EE] hover:bg-[#F5F5FA] text-[#1E1E1E]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-mono text-[12px] font-bold px-2 py-0.5 rounded ${
                          active ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-[#1E1E1E] text-[#DDF32C]"
                        }`}
                      >
                        {c.tracking_code}
                      </span>
                      <span className={`text-[10.5px] font-semibold ${active ? "text-[#DDF32C]" : "text-[#555555]"}`}>
                        {c.stage_label} ({c.progress_percent}%)
                      </span>
                    </div>
                    <div className="text-[13px] font-bold truncate">
                      {c.origin_city} → {c.destination_city}
                    </div>
                    <div className={`text-[11.5px] flex items-center justify-between gap-2 ${active ? "text-[#CFCFD8]" : "text-[#555555]"}`}>
                      <span className="truncate">{c.customer_name}</span>
                      <span className="inline-flex items-center gap-1 shrink-0 text-[10.5px]">
                        <Eye className="w-3 h-3" /> {c.view_count || 0}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Active Cargo Live Updater & Share Panel */}
        <div className="lg:col-span-7 uyol-card p-5 space-y-4">
          {!selectedDetail ? (
            <div className="py-16 text-center text-[13px] text-[#666666]">
              Soldan bir yük izləmə kodu seçin və ya yenisini yaradın.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#ECECF2]">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] font-mono text-[12.5px] font-bold">
                      {selectedDetail.tracking_code}
                    </span>
                    <span className="text-[12px] font-semibold text-[#555555]">
                      {selectedDetail.customer_name}
                    </span>
                  </div>
                  <h3 className="text-[17px] font-bold text-[#1E1E1E] mt-1">
                    {selectedDetail.origin_city} → {selectedDetail.destination_city}
                  </h3>
                  <div className="text-[11.5px] text-[#555555] flex flex-wrap items-center gap-3 mt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" /> {selectedDetail.current_location || "—"}
                    </span>
                    <span>ETA: <b>{selectedDetail.eta_date || "Dəqiqləşdirilir"}</b></span>
                    <span>Baxış: <b>{selectedDetail.view_count || 0}</b></span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyShareUrl(selectedDetail)}
                    className="uyol-btn-primary px-3 py-1.5 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedId === selectedDetail.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId === selectedDetail.id ? "Kopyalandı" : "Linki Kopyala"}</span>
                  </button>
                  <a
                    href={buildWhatsappShareHref(selectedDetail)}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-[9px] bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-semibold inline-flex items-center gap-1"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                  </a>
                  <a
                    href={`/track/${selectedDetail.tracking_code}`}
                    target="_blank"
                    rel="noreferrer"
                    className="uyol-btn-secondary px-2.5 py-1.5 text-[11.5px] inline-flex items-center gap-1"
                    title="Müştəri gözü ilə bax"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Önizlə
                  </a>
                  <button
                    type="button"
                    onClick={() => handleDelete(selectedDetail)}
                    className="p-1.5 rounded-[8px] bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer"
                    title="Sil"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Quick Live Status Update Form */}
              <form onSubmit={handleAddEvent} className="rounded-[12px] bg-[#F7F7FB] border border-[#E4E4EE] p-4 space-y-3 text-[12.5px]">
                <div className="font-bold text-[#1E1E1E]">Müştəriyə Canlı Status Yeniləməsi Göndər</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#555555] mb-1">Mərhələ (1–5)</label>
                    <select
                      value={evStage}
                      onChange={(e) => setEvStage(Number(e.target.value))}
                      className="uyol-input w-full px-3 py-2 bg-white"
                    >
                      {STAGES.map((s) => (
                        <option key={s.index} value={s.index}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#555555] mb-1">Cari Yer (Şəhər / Sərhəd)</label>
                    <input
                      value={evLocation}
                      onChange={(e) => setEvLocation(e.target.value)}
                      placeholder="Məs: Gürcüstan · Qırmızı Körpü gömrüyü"
                      className="uyol-input w-full px-3 py-2 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#555555] mb-1">Hadisə Başlığı</label>
                    <input
                      value={evTitle}
                      onChange={(e) => setEvTitle(e.target.value)}
                      placeholder="Məs: Sərhəd keçildi, Bakıya doğru yoldadır"
                      className="uyol-input w-full px-3 py-2 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#555555] mb-1">Təxmini Çatma Tarixi (ETA)</label>
                    <input
                      type="date"
                      value={evEta}
                      onChange={(e) => setEvEta(e.target.value)}
                      className="uyol-input w-full px-3 py-2 bg-white"
                    />
                  </div>
                </div>
                <input
                  value={evNote}
                  onChange={(e) => setEvNote(e.target.value)}
                  placeholder="Müştəriyə aydın qısa izah (məs: Hər şey plan üzrə gedir, sabah günorta çatacaq)"
                  className="uyol-input w-full px-3 py-2 bg-white"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-[11.5px] font-medium text-[#333333] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={evDelayed}
                      onChange={(e) => setEvDelayed(e.target.checked)}
                    />
                    <span>Gecikmə xəbərdarlığı göstər</span>
                  </label>
                  <button type="submit" className="uyol-btn-primary px-4 py-2 text-[12px] font-semibold cursor-pointer">
                    Statusu Yenilə &amp; Müştəriyə Göstər
                  </button>
                </div>
                {evDelayed && (
                  <input
                    value={evDelayNote}
                    onChange={(e) => setEvDelayNote(e.target.value)}
                    placeholder="Gecikmə səbəbi (məs: Sərhəddə sıxlıq səbəbindən +1 gün)"
                    className="uyol-input w-full px-3 py-1.5 bg-amber-50 border-amber-300 text-[12px]"
                  />
                )}
              </form>

              {/* Event History */}
              <div className="space-y-2">
                <div className="text-[12px] font-bold text-[#333333]">
                  Müştərinin Gördüyü Tarixçə ({(selectedDetail.events || []).length})
                </div>
                <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-1">
                  {(selectedDetail.events || []).map((ev: any) => (
                    <div key={ev.id} className="p-2.5 rounded-[9px] bg-[#FAFAFD] border border-[#ECECF2] text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1E1E1E]">{ev.title}</span>
                        <span className="text-[10.5px] font-mono text-[#666666]">
                          {String(ev.event_time || "").slice(0, 16).replace("T", " ")}
                        </span>
                      </div>
                      {ev.location && <div className="text-[11px] text-[#555555]">📍 {ev.location}</div>}
                      {ev.note && <div className="text-[11px] text-[#666666] mt-0.5">{ev.note}</div>}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* CREATE NEW TRACKED CARGO MODAL */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreate}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-xl overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 bg-[#1E1E1E] text-white flex items-center justify-between">
              <div className="text-[14.5px] font-semibold">Yeni Müştəri Yük İzləmə Kodu</div>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px] max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  value={cCustomer}
                  onChange={(e) => setCCustomer(e.target.value)}
                  placeholder="Müştərinin / Şirkətin adı *"
                  required
                  className="uyol-input px-3 py-2"
                />
                <input
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                  placeholder="Müştəri WhatsApp / Telefonu"
                  className="uyol-input px-3 py-2"
                />
                <input
                  value={cOrigin}
                  onChange={(e) => setCOrigin(e.target.value)}
                  placeholder="Haradan (məs: İstanbul, Türkiyə) *"
                  required
                  className="uyol-input px-3 py-2"
                />
                <input
                  value={cDest}
                  onChange={(e) => setCDest(e.target.value)}
                  placeholder="Haraya (məs: Bakı, Azərbaycan) *"
                  required
                  className="uyol-input px-3 py-2"
                />
                <input
                  value={cCargo}
                  onChange={(e) => setCCargo(e.target.value)}
                  placeholder="Yükün adı (məs: Tekstil, 12 palet)"
                  className="uyol-input px-3 py-2"
                />
                <input
                  value={cCode}
                  onChange={(e) => setCCode(e.target.value.toUpperCase())}
                  placeholder="Xüsusi kod (boş qalsa avtomatik: UY-...)"
                  className="uyol-input px-3 py-2 font-mono"
                />
                <input
                  type="number"
                  step="any"
                  value={cWeight}
                  onChange={(e) => setCWeight(e.target.value)}
                  placeholder="Çəki (kq)"
                  className="uyol-input px-3 py-2"
                />
                <input
                  type="number"
                  value={cPackages}
                  onChange={(e) => setCPackages(e.target.value)}
                  placeholder="Palet / Yer sayı"
                  className="uyol-input px-3 py-2"
                />
                <select
                  value={cStage}
                  onChange={(e) => setCStage(Number(e.target.value))}
                  className="uyol-input px-3 py-2 bg-white"
                >
                  {STAGES.map((s) => (
                    <option key={s.index} value={s.index}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <input
                  value={cPlate}
                  onChange={(e) => setCPlate(e.target.value.toUpperCase())}
                  placeholder="Maşın № (opsional)"
                  className="uyol-input px-3 py-2 font-mono"
                />
                <input
                  type="date"
                  value={cEtaDate}
                  onChange={(e) => setCEtaDate(e.target.value)}
                  className="uyol-input px-3 py-2"
                  title="Təxmini çatma tarixi"
                />
                <input
                  value={cEtaWindow}
                  onChange={(e) => setCEtaWindow(e.target.value)}
                  placeholder="Saat aralığı (məs: 14:00 – 18:00)"
                  className="uyol-input px-3 py-2"
                />
              </div>
              <input
                value={cLocation}
                onChange={(e) => setCLocation(e.target.value)}
                placeholder="Cari yer (məs: İstanbul yükləmə terminalı)"
                className="uyol-input w-full px-3 py-2"
              />
              <input
                value={cNote}
                onChange={(e) => setCNote(e.target.value)}
                placeholder="Müştəriyə qısa qeyd (opsional)"
                className="uyol-input w-full px-3 py-2"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="uyol-btn-secondary px-4 py-2 cursor-pointer">
                  Ləğv et
                </button>
                <button type="submit" className="uyol-btn-primary px-5 py-2 font-semibold cursor-pointer">
                  İzləmə Kodu Yarat
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* COMPANY SUPPORT CONTACT CARD MODAL */}
      {showProfile && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProfile}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 bg-[#1E1E1E] text-white flex items-center justify-between">
              <div className="text-[14.5px] font-semibold">Müştəri Dəstək Kartı (track.uyol.app)</div>
              <button type="button" onClick={() => setShowProfile(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <p className="text-[11.5px] text-[#555555]">
                Bu məlumatlar yükünüzü izləyən müştərinin səhifəsində <b>«Sualınız var?»</b> bölməsində görünür.
              </p>
              <input
                value={profName}
                onChange={(e) => setProfName(e.target.value)}
                placeholder="Şirkətin görünən adı *"
                required
                className="uyol-input w-full px-3 py-2"
              />
              <input
                value={profWa}
                onChange={(e) => setProfWa(e.target.value)}
                placeholder="WhatsApp nömrəsi (məs: +994501234567)"
                className="uyol-input w-full px-3 py-2 font-mono"
              />
              <input
                value={profPhone}
                onChange={(e) => setProfPhone(e.target.value)}
                placeholder="Əlaqə telefonu (məs: +994 12 555 00 00)"
                className="uyol-input w-full px-3 py-2 font-mono"
              />
              <input
                type="email"
                value={profEmail}
                onChange={(e) => setProfEmail(e.target.value)}
                placeholder="Dəstək e-poçtu (məs: info@sirket.az)"
                className="uyol-input w-full px-3 py-2 font-mono"
              />
              <input
                value={profHours}
                onChange={(e) => setProfHours(e.target.value)}
                placeholder="İş saatları (məs: B.e. – Şənbə, 09:00 – 19:00)"
                className="uyol-input w-full px-3 py-2"
              />
              <textarea
                value={profNote}
                onChange={(e) => setProfNote(e.target.value)}
                rows={2}
                placeholder="Qısa qarşılama mesajı"
                className="uyol-input w-full px-3 py-2"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowProfile(false)} className="uyol-btn-secondary px-4 py-2 cursor-pointer">
                  Ləğv et
                </button>
                <button type="submit" className="uyol-btn-primary px-5 py-2 font-semibold cursor-pointer">
                  Yadda Saxla
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
