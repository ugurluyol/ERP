"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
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

  // Create cargo modal (with 1-step automatic email send!)
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [cCode, setCCode] = useState("");
  const [cCustomer, setCCustomer] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cSendEmailNow, setCSendEmailNow] = useState(true);
  const [cEmailCustomNote, setCEmailCustomNote] = useState("");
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

  // Send Email Modal (for any existing cargo)
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailTo, setEmailTo] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailNote, setEmailNote] = useState("");

  // Add live status / location event form
  const [evStage, setEvStage] = useState(2);
  const [evTitle, setEvTitle] = useState("");
  const [evLocation, setEvLocation] = useState("");
  const [evNote, setEvNote] = useState("");
  const [evEta, setEvEta] = useState("");
  const [evDelayed, setEvDelayed] = useState(false);
  const [evDelayNote, setEvDelayNote] = useState("");
  const [evNotifyEmail, setEvNotifyEmail] = useState(false);
  const [evEmailAddr, setEvEmailAddr] = useState("");
  const [updatingEvent, setUpdatingEvent] = useState(false);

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
      setEvEmailAddr(d.customer_email || "");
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
        (c.customer_email || "").toLowerCase().includes(q) ||
        (c.origin_city || "").toLowerCase().includes(q) ||
        (c.destination_city || "").toLowerCase().includes(q) ||
        (c.vehicle_plate || "").toLowerCase().includes(q)
    );
  }, [cargos, search]);

  const openSendEmailModal = (cargo: any) => {
    setEmailTo(cargo.customer_email || "");
    setEmailSubject(
      `Yük İzləmə Kodunuz: ${cargo.tracking_code} (${cargo.origin_city} → ${cargo.destination_city})`
    );
    setEmailNote("");
    setShowEmailModal(true);
  };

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
    setCreating(true);
    try {
      const shouldEmail = Boolean(cSendEmailNow && cEmail.trim());
      const created = await apiFetch<any>("/api/v1/tracking/cargos", {
        method: "POST",
        body: JSON.stringify({
          tracking_code: cCode.trim(),
          customer_name: cCustomer.trim(),
          customer_phone: cPhone.trim(),
          customer_email: cEmail.trim(),
          send_email_now: shouldEmail,
          email_custom_note: cEmailCustomNote.trim(),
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
      setCEmail("");
      setCSendEmailNow(true);
      setCEmailCustomNote("");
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

      const ed = created?.email_delivery;
      if (ed) {
        if (ed.delivery_status === "sent") {
          onNotify(
            `İzləmə kodu yaradıldı (${created.tracking_code}) və ${ed.recipient_email} ünvanına e-poçt göndərildi ✓`
          );
        } else {
          onNotify(
            `İzləmə kodu yaradıldı (${created.tracking_code}), amma e-poçt göndərilmədi: ${ed.delivery_error || "SMTP konfiqurasiyasını yoxlayın"}`
          );
        }
      } else {
        onNotify(`Yeni izləmə kodu yaradıldı: ${created.tracking_code} ✓`);
      }
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    } finally {
      setCreating(false);
    }
  };

  const handleSendEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail || !emailTo.trim()) return;
    setSendingEmail(true);
    try {
      const res = await apiFetch<any>(`/api/v1/tracking/cargos/${selectedDetail.id}/send-email`, {
        method: "POST",
        body: JSON.stringify({
          recipient_email: emailTo.trim(),
          subject: emailSubject.trim(),
          custom_note: emailNote.trim(),
          save_email_to_cargo: true,
        }),
      });
      if (res?.cargo) setSelectedDetail(res.cargo);
      await loadList();
      setShowEmailModal(false);
      if (res?.ok) {
        const chLabel = res.email_delivery?.delivery_channel === "mailbox" ? "Korporativ poçtla" : "SMTP ilə";
        onNotify(
          `İzləmə kodu və link (${selectedDetail.tracking_code}) ${chLabel} ${emailTo.trim()} ünvanına göndərildi ✓`
        );
      } else {
        onNotify(
          `E-poçt göndərilərkən xəta oldu: ${res?.email_delivery?.delivery_error || "Poçt qutusu və ya SMTP parametrlərini yoxlayın."}`
        );
      }
    } catch (err: any) {
      onNotify(`E-poçt xətası: ${err?.message}`);
    } finally {
      setSendingEmail(false);
    }
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    const titleToSend = evTitle.trim() || STAGES[evStage]?.label.replace(/^\d+\.\s*/, "") || "Status yeniləndi";
    setUpdatingEvent(true);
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
          notify_customer_email: Boolean(evNotifyEmail && (evEmailAddr.trim() || selectedDetail.customer_email)),
          recipient_email: evEmailAddr.trim() || selectedDetail.customer_email || "",
        }),
      });
      setSelectedDetail(updated);
      setEvTitle("");
      setEvNote("");
      setEvNotifyEmail(false);
      await loadList();

      const ed = updated?.email_delivery;
      if (ed && ed.delivery_status === "sent") {
        onNotify(
          `«${selectedDetail.tracking_code}» statusu yeniləndi və ${ed.recipient_email} ünvanına bildiriş göndərildi ✓`
        );
      } else if (ed) {
        onNotify(
          `Status yeniləndi, amma e-poçt bildirişi göndərilmədi: ${ed.delivery_error || "SMTP yoxlayın"}`
        );
      } else {
        onNotify(`«${selectedDetail.tracking_code}» statusu yeniləndi — müştəri artıq canlı görür ✓`);
      }
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    } finally {
      setUpdatingEvent(false);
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
            İzləmə kodu və canlı link yaradaraq birbaşa müştərinin <b>e-poçt ünvanına</b> və ya <b>WhatsApp-ına</b> göndərin. Daxili qiymətlər heç vaxt göstərilmir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ErpLinkButton
            target={{ area: "work", tab: "road_trips" }}
            className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            Reyslər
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
            className="uyol-btn-primary px-3.5 py-2 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Yeni İzləmə Kodu &amp; Mail
          </button>
        </div>
      </div>

      {/* Main Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Cargo Cards List */}
        <div className="lg:col-span-5 uyol-card p-3.5 space-y-2.5 max-h-[760px] flex flex-col">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Kod, müştəri, e-poçt, şəhər, maşın..."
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
                  Yuxarıdan <b>«Road Reyslərindən Gətir»</b> və ya <b>«Yeni İzləmə Kodu &amp; Mail»</b> düyməsinə basın.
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
                      <div className="inline-flex items-center gap-2 shrink-0 text-[10.5px]">
                        {Number(c.email_sent_count || 0) > 0 && (
                          <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded ${
                              active ? "bg-emerald-500/20 text-emerald-300" : "bg-emerald-50 text-emerald-700"
                            }`}
                            title="E-poçt göndərilib"
                          >
                            <Mail className="w-2.5 h-2.5" /> {c.email_sent_count}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-0.5">
                          <Eye className="w-3 h-3" /> {c.view_count || 0}
                        </span>
                      </div>
                    </div>
                    {c.customer_email && (
                      <div className={`text-[10.5px] truncate ${active ? "text-sky-300" : "text-[#0284C7]"}`}>
                        ✉ {c.customer_email}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Active Cargo Live Updater, Email Sender & History */}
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
                    {selectedDetail.customer_email && (
                      <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200 text-[10.5px] font-semibold">
                        ✉ {selectedDetail.customer_email}
                      </span>
                    )}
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
                    <span>Göndərilən mail: <b>{selectedDetail.email_sent_count || 0}</b></span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openSendEmailModal(selectedDetail)}
                    className="px-3 py-1.5 rounded-[9px] bg-[#0284C7] hover:bg-[#0369A1] text-white text-[11.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Müştəriyə Mail Göndər</span>
                  </button>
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

              {/* Direct Share Link Box */}
              <div className="rounded-[10px] bg-[#F0F9FF] border border-[#BAE6FD] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <div className="min-w-0">
                  <span className="text-[10.5px] font-bold uppercase text-[#0369A1] block">Müştərinin Canlı İzləmə Linki</span>
                  <a
                    href={selectedDetail.share_url || `${trackBaseUrl}/${selectedDetail.tracking_code}`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono font-bold text-[#0F172A] hover:underline break-all"
                  >
                    {selectedDetail.share_url || `${trackBaseUrl}/${selectedDetail.tracking_code}`}
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => openSendEmailModal(selectedDetail)}
                  className="px-3 py-1 rounded-[8px] bg-[#0F172A] text-[#38BDF8] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Send className="w-3 h-3" /> Linki Mail-lə Göndər
                </button>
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

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-[11.5px] font-medium text-[#333333] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={evDelayed}
                        onChange={(e) => setEvDelayed(e.target.checked)}
                      />
                      <span>Gecikmə xəbərdarlığı</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-[11.5px] font-semibold text-[#0369A1] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={evNotifyEmail}
                        onChange={(e) => setEvNotifyEmail(e.target.checked)}
                      />
                      <span>Müştəriyə e-poçtla da bildir</span>
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={updatingEvent}
                    className="uyol-btn-primary px-4 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {updatingEvent && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Statusu Yenilə &amp; Göstər</span>
                  </button>
                </div>

                {evNotifyEmail && (
                  <input
                    type="email"
                    value={evEmailAddr}
                    onChange={(e) => setEvEmailAddr(e.target.value)}
                    placeholder="Müştəri e-poçt ünvanı (məs: client@company.az)"
                    required
                    className="uyol-input w-full px-3 py-1.5 bg-sky-50 border-sky-300 text-[12px]"
                  />
                )}
                {evDelayed && (
                  <input
                    value={evDelayNote}
                    onChange={(e) => setEvDelayNote(e.target.value)}
                    placeholder="Gecikmə səbəbi (məs: Sərhəddə sıxlıq səbəbindən +1 gün)"
                    className="uyol-input w-full px-3 py-1.5 bg-amber-50 border-amber-300 text-[12px]"
                  />
                )}
              </form>

              {/* Event History & Email Delivery Logs side by side */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="space-y-2">
                  <div className="text-[12px] font-bold text-[#333333]">
                    Müştərinin Gördüyü Tarixçə ({(selectedDetail.events || []).length})
                  </div>
                  <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
                    {(selectedDetail.events || []).map((ev: any) => (
                      <div key={ev.id} className="p-2.5 rounded-[9px] bg-[#FAFAFD] border border-[#ECECF2] text-[12px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#1E1E1E]">{ev.title}</span>
                          <span className="text-[10px] font-mono text-[#666666]">
                            {String(ev.event_time || "").slice(0, 16).replace("T", " ")}
                          </span>
                        </div>
                        {ev.location && <div className="text-[11px] text-[#555555]">📍 {ev.location}</div>}
                        {ev.note && <div className="text-[11px] text-[#666666] mt-0.5">{ev.note}</div>}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[12px] font-bold text-[#333333] inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-[#0284C7]" />
                    <span>E-poçt Göndəriş Tarixçəsi ({(selectedDetail.email_logs || []).length})</span>
                  </div>
                  <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
                    {(selectedDetail.email_logs || []).length === 0 ? (
                      <div className="p-4 rounded-[9px] border border-dashed border-[#DCDCE6] text-center text-[11.5px] text-[#666666]">
                        Bu yük üçün hələ e-poçt göndərilməyib.
                      </div>
                    ) : (
                      (selectedDetail.email_logs || []).map((lg: any) => (
                        <div key={lg.id} className="p-2.5 rounded-[9px] bg-[#FAFAFD] border border-[#ECECF2] text-[11.5px] space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#0F172A] truncate">{lg.recipient_email}</span>
                            {lg.delivery_status === "sent" ? (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold inline-flex items-center gap-0.5 shrink-0">
                                <CheckCircle2 className="w-2.5 h-2.5" /> Göndərildi
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold inline-flex items-center gap-0.5 shrink-0">
                                <AlertCircle className="w-2.5 h-2.5" /> {lg.delivery_status}
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] text-[#64748B] flex items-center justify-between gap-2">
                            <span>
                              {lg.delivery_channel === "mailbox" ? "Korporativ Poçt" : "SMTP"} · {lg.sent_by_name || "Sistem"}
                            </span>
                            <span className="font-mono">{String(lg.sent_at || "").slice(0, 16).replace("T", " ")}</span>
                          </div>
                          {lg.delivery_error && (
                            <div className="text-[10.5px] text-red-600 break-words">{lg.delivery_error}</div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* CREATE NEW TRACKED CARGO MODAL (WITH INSTANT EMAIL SEND) */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setShowCreate(false)}>
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-xl overflow-hidden shadow-xl"
          >
            <div className="px-5 py-3.5 bg-[#1E1E1E] text-white flex items-center justify-between">
              <div className="text-[14.5px] font-semibold">Yeni Müştəri Yük İzləmə Kodu &amp; Mail Göndərişi</div>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px] max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  value={cCustomer}
                  onChange={(e) => setCCustomer(e.target.value)}
                  placeholder="Müştərinin / Şirkətin adı *"
                  required
                  className="uyol-input px-3 py-2"
                />
                <input
                  type="email"
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  placeholder="Müştəri E-poçt ünvanı (məs: client@sirket.az)"
                  className="uyol-input px-3 py-2 border-[#0284C7]/50"
                />
                <input
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                  placeholder="Müştəri WhatsApp / Telefonu"
                  className="uyol-input px-3 py-2"
                />
                <input
                  value={cCode}
                  onChange={(e) => setCCode(e.target.value.toUpperCase())}
                  placeholder="Xüsusi kod (boş qalsa avtomatik: UY-...)"
                  className="uyol-input px-3 py-2 font-mono"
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
                  value={cPlate}
                  onChange={(e) => setCPlate(e.target.value.toUpperCase())}
                  placeholder="Maşın № (opsional)"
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
                <input
                  value={cLocation}
                  onChange={(e) => setCLocation(e.target.value)}
                  placeholder="Cari yer (məs: İstanbul terminalı)"
                  className="uyol-input px-3 py-2"
                />
              </div>
              <input
                value={cNote}
                onChange={(e) => setCNote(e.target.value)}
                placeholder="Müştərinin izləmə səhifəsində görəcəyi qeyd (opsional)"
                className="uyol-input w-full px-3 py-2"
              />

              {/* Instant Email Delivery Option */}
              <div className="rounded-[11px] bg-[#F0F9FF] border border-[#BAE6FD] p-3 space-y-2">
                <label className="flex items-center gap-2 text-[12px] font-bold text-[#0F172A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cSendEmailNow}
                    onChange={(e) => setCSendEmailNow(e.target.checked)}
                  />
                  <Mail className="w-4 h-4 text-[#0284C7]" />
                  <span>Yaradılan kimi izləmə kodunu və linkini müştərinin e-poçtuna göndər</span>
                </label>
                {cSendEmailNow && (
                  <input
                    value={cEmailCustomNote}
                    onChange={(e) => setCEmailCustomNote(e.target.value)}
                    placeholder="E-poçta əlavə mesaj (opsional, məs: Yükünüz bu gün yola çıxır)"
                    className="uyol-input w-full px-3 py-1.5 bg-white text-[12px]"
                  />
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="uyol-btn-secondary px-4 py-2 cursor-pointer">
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="uyol-btn-primary px-5 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {cSendEmailNow && cEmail.trim()
                      ? "İzləmə Kodu Yarat & E-poçt Göndər"
                      : "İzləmə Kodu Yarat"}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* SEND TRACKING EMAIL MODAL */}
      {showEmailModal && selectedDetail && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setShowEmailModal(false)}>
          <form
            onSubmit={handleSendEmailSubmit}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-lg overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-3.5 bg-[#0F172A] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mail className="w-4.5 h-4.5 text-[#38BDF8]" />
                <div className="text-[14.5px] font-bold">Müştəriyə İzləmə Linki Göndər (E-poçt)</div>
              </div>
              <button type="button" onClick={() => setShowEmailModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-[12.5px]">
              {/* Live Email Preview Box */}
              <div className="rounded-[11px] bg-[#1E1E1E] text-white p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-bold uppercase text-[#DDF32C]">E-POÇT MƏZMUNU ÖNİZLƏMƏSİ</span>
                  <span className="font-mono text-[12px] font-bold px-2 py-0.5 rounded bg-[#DDF32C] text-[#1E1E1E]">
                    {selectedDetail.tracking_code}
                  </span>
                </div>
                <div className="text-[13px] font-bold">
                  {selectedDetail.origin_city} → {selectedDetail.destination_city} · {selectedDetail.stage_label}
                </div>
                <div className="text-[11.5px] font-mono text-[#38BDF8] break-all">
                  {selectedDetail.share_url || `${trackBaseUrl}/${selectedDetail.tracking_code}`}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#444444] mb-1">
                  Müştəri E-poçt Ünvan(lar)ı * <span className="text-[#777777] font-normal">(bir neçədirsə vergüllə ayırın)</span>
                </label>
                <input
                  type="text"
                  required
                  value={emailTo}
                  onChange={(e) => setEmailTo(e.target.value)}
                  placeholder="client@company.az, logistics@company.az"
                  className="uyol-input w-full px-3 py-2"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#444444] mb-1">Mövzu (Subject)</label>
                <input
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  className="uyol-input w-full px-3 py-2"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#444444] mb-1">Əlavə Mesaj (İstəyə bağlı)</label>
                <textarea
                  rows={3}
                  value={emailNote}
                  onChange={(e) => setEmailNote(e.target.value)}
                  placeholder="Məs: Salam, yükünüz artıq yola çıxıb. Aşağıdakı linkdən real vaxtda izləyə bilərsiniz."
                  className="uyol-input w-full px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#ECECF2]">
                <button type="button" onClick={() => setShowEmailModal(false)} className="uyol-btn-secondary px-4 py-2 cursor-pointer">
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={sendingEmail || !emailTo.trim()}
                  className="uyol-btn-primary px-5 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {sendingEmail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{sendingEmail ? "Göndərilir..." : "E-poçtu Göndər"}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* COMPANY SUPPORT CONTACT CARD MODAL */}
      {showProfile && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setShowProfile(false)}>
          <form
            onSubmit={handleSaveProfile}
            onClick={(e) => e.stopPropagation()}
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
                Bu məlumatlar yükünüzü izləyən müştərinin səhifəsində və göndərilən e-poçtlarda <b>«Sualınız var?»</b> bölməsində görünür.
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
