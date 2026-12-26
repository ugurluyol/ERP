"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Database,
  Download,
  ExternalLink,
  Forward,
  Link2,
  Mic,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Square,
  Truck,
  Unlink,
  X,
} from "lucide-react";
import { apiFetch, resolveDocumentMediaUrl } from "@/lib/api";
import { ErpLinkButton } from "@/erp/ErpNavigationContext";

const LINKABLE_TABLES = [
  { id: "trips", label: "Reyslər Cədvəli" },
  { id: "fleet", label: "Avtopark & Sürücülər" },
  { id: "tir", label: "TIR Carnet Cədvəli" },
  { id: "expenses", label: "Əlavə Xərclər Cədvəli" },
  { id: "wms", label: "Anbar (WMS) Cədvəli" },
  { id: "invoices", label: "Fakturalar & e-Qaimələr" },
  { id: "employees", label: "Əməkdaşlar Cədvəli" },
  { id: "payroll", label: "Maaşlar Cədvəli" },
  { id: "clients", label: "Müştərilər Cədvəli" },
  { id: "deals", label: "Satış Əqdləri" },
  { id: "contracts", label: "Müqavilələr Cədvəli" },
  { id: "customs", label: "Gömrük (DGK) Cədvəli" },
  { id: "leads", label: "Sayt Müraciətləri" },
];

export function TelegramDriverChatPanel({
  onNotify,
  onUnreadChange,
}: {
  onNotify: (msg: string) => void;
  onUnreadChange?: (count: number) => void;
}) {
  const [statusInfo, setStatusInfo] = useState<any>(null);
  const [loadError, setLoadError] = useState<string>("");
  const [syncing, setSyncing] = useState(false);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [activeDriverId, setActiveDriverId] = useState<string>("");
  const [messages, setMessages] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [draftText, setDraftText] = useState("");
  const [sending, setSending] = useState(false);

  // Voice recording state (browser MediaRecorder -> Telegram sendVoice)
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // Add driver / Invite link modal
  const [showAddDriver, setShowAddDriver] = useState(false);
  const [drvName, setDrvName] = useState("");
  const [drvPhone, setDrvPhone] = useState("");
  const [drvPlate, setDrvPlate] = useState("");
  const [drvLang, setDrvLang] = useState("az");
  const [inviteModal, setInviteModal] = useState<{ driverName: string; inviteUrl: string; expiresAt: string } | null>(
    null
  );
  const [copiedLink, setCopiedLink] = useState(false);

  // Forward to ERP Team Chat modal
  const [forwardMsg, setForwardMsg] = useState<any | null>(null);
  const [erpDirectory, setErpDirectory] = useState<any[]>([]);
  const [erpRooms, setErpRooms] = useState<any[]>([]);
  const [fwdMode, setFwdMode] = useState<"employee" | "room">("employee");
  const [fwdEmployee, setFwdEmployee] = useState("");
  const [fwdRoomId, setFwdRoomId] = useState("");
  const [fwdNote, setFwdNote] = useState("");

  // Link document to Database Table modal
  const [linkMsg, setLinkMsg] = useState<any | null>(null);
  const [linkTableId, setLinkTableId] = useState("trips");
  const [linkRowId, setLinkRowId] = useState("");
  const [linkLabel, setLinkLabel] = useState("");

  const loadStatusAndDrivers = useCallback(async () => {
    try {
      const [st, dr] = await Promise.all([
        apiFetch<any>("/api/v1/telegram/status"),
        apiFetch<any>("/api/v1/telegram/drivers"),
      ]);
      setLoadError("");
      setStatusInfo(st);
      const list = dr.drivers || [];
      setDrivers(list);
      onUnreadChange?.(Number(st?.unread_total || 0));
      setActiveDriverId((prev) => (prev && list.some((d: any) => d.id === prev) ? prev : list[0]?.id || ""));
    } catch (err: any) {
      setLoadError(err?.message || "Telegram servisi ilə əlaqə qurula bilmədi.");
    }
  }, [onUnreadChange]);

  const loadMessages = useCallback(async (driverId: string) => {
    if (!driverId) return;
    try {
      const res = await apiFetch<any>(`/api/v1/telegram/drivers/${driverId}/messages`);
      setMessages(res.messages || []);
    } catch {
      // ignore transient
    }
  }, []);

  useEffect(() => {
    loadStatusAndDrivers();
    const t = setInterval(loadStatusAndDrivers, 4000);
    return () => clearInterval(t);
  }, [loadStatusAndDrivers]);

  useEffect(() => {
    if (!activeDriverId) return;
    loadMessages(activeDriverId);
    const t = setInterval(() => loadMessages(activeDriverId), 4000);
    return () => clearInterval(t);
  }, [activeDriverId, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeDriverId]);

  const activeDriver = useMemo(
    () => drivers.find((d) => d.id === activeDriverId) || null,
    [drivers, activeDriverId]
  );

  const filteredDrivers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return drivers;
    return drivers.filter(
      (d) =>
        (d.full_name || "").toLowerCase().includes(q) ||
        (d.phone || "").toLowerCase().includes(q) ||
        (d.truck_plate || "").toLowerCase().includes(q)
    );
  }, [drivers, search]);

  const handleCreateDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<any>("/api/v1/telegram/drivers", {
        method: "POST",
        body: JSON.stringify({
          full_name: drvName.trim(),
          phone: drvPhone.trim(),
          truck_plate: drvPlate.trim(),
          language: drvLang,
        }),
      });
      setShowAddDriver(false);
      setDrvName("");
      setDrvPhone("");
      setDrvPlate("");
      await loadStatusAndDrivers();
      if (res.driver?.id) setActiveDriverId(res.driver.id);
      if (res.invite?.invite_url) {
        setInviteModal({
          driverName: res.driver.full_name,
          inviteUrl: res.invite.invite_url,
          expiresAt: res.invite.expires_at,
        });
      }
      onNotify(`Sürücü yaradıldı və 7 günlük Telegram qoşulma linki hazırdır.`);
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  const handleNewInviteLink = async (d: any) => {
    try {
      const res = await apiFetch<any>(`/api/v1/telegram/drivers/${d.id}/invite-link`, { method: "POST" });
      setInviteModal({
        driverName: d.full_name,
        inviteUrl: res.invite?.invite_url || "",
        expiresAt: res.invite?.expires_at || "",
      });
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  const handleDisconnectDriver = async (d: any) => {
    if (!window.confirm(`${d.full_name} sürücüsünün Telegram bağlantısını kəsmək istəyirsiniz?`)) return;
    try {
      await apiFetch(`/api/v1/telegram/drivers/${d.id}/disconnect`, { method: "POST" });
      await loadStatusAndDrivers();
      onNotify(`${d.full_name} Telegram botundan ayrıldı.`);
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDriverId || !draftText.trim() || sending) return;
    setSending(true);
    try {
      await apiFetch(`/api/v1/telegram/drivers/${activeDriverId}/messages/text`, {
        method: "POST",
        body: JSON.stringify({ body: draftText.trim() }),
      });
      setDraftText("");
      await loadMessages(activeDriverId);
      await loadStatusAndDrivers();
    } catch (err: any) {
      onNotify(`Göndərilmədi: ${err?.message}`);
    } finally {
      setSending(false);
    }
  };

  const handleUploadFile = async (file: File) => {
    if (!activeDriverId) return;
    setSending(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("caption", draftText.trim());
      await apiFetch(`/api/v1/telegram/drivers/${activeDriverId}/messages/file`, {
        method: "POST",
        body: fd,
      });
      setDraftText("");
      await loadMessages(activeDriverId);
      await loadStatusAndDrivers();
      onNotify(`Fayl Sənədlər Bazasına saxlanıldı və sürücüyə göndərildi.`);
    } catch (err: any) {
      onNotify(`Fayl göndərilmədi: ${err?.message}`);
    } finally {
      setSending(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const startVoiceRecording = async () => {
    if (!activeDriverId || recording) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      onNotify("Brauzeriniz mikrofon qeydini dəstəkləmir.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported("audio/ogg;codecs=opus")
        ? "audio/ogg;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "";
      const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
      recChunksRef.current = [];
      let elapsed = 0;
      setRecSeconds(0);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (recTimerRef.current) clearInterval(recTimerRef.current);
        const mime = recorder.mimeType || "audio/ogg";
        const ext = mime.includes("ogg") ? "ogg" : mime.includes("webm") ? "webm" : "mp4";
        const blob = new Blob(recChunksRef.current, { type: mime });
        if (blob.size === 0) return;
        setSending(true);
        try {
          const fd = new FormData();
          fd.append("file", blob, `uyol_voice_${Date.now()}.${ext}`);
          fd.append("duration_sec", String(Math.max(1, elapsed)));
          await apiFetch(`/api/v1/telegram/drivers/${activeDriverId}/messages/voice`, {
            method: "POST",
            body: fd,
          });
          await loadMessages(activeDriverId);
          await loadStatusAndDrivers();
          onNotify("Səsli mesaj Telegram-a göndərildi və Sənədlər Bazasında saxlanıldı.");
        } catch (err: any) {
          onNotify(`Səs göndərilmədi: ${err?.message}`);
        } finally {
          setSending(false);
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      recTimerRef.current = setInterval(() => {
        elapsed += 1;
        setRecSeconds(elapsed);
      }, 1000);
    } catch {
      onNotify("Mikrofona icazə verilmədi.");
    }
  };

  const stopVoiceRecording = () => {
    if (recorderRef.current && recording) {
      recorderRef.current.stop();
      setRecording(false);
    }
  };

  const openForwardModal = async (msg: any) => {
    setForwardMsg(msg);
    setFwdNote("");
    try {
      const [dirRes, roomRes] = await Promise.all([
        apiFetch<any>("/api/v1/tasks/chat/directory"),
        apiFetch<any>("/api/v1/tasks/chat/rooms?auto_sync_birthdays=false"),
      ]);
      const mems = dirRes.members || [];
      const rms = roomRes.rooms || [];
      setErpDirectory(mems);
      setErpRooms(rms);
      if (mems.length > 0) setFwdEmployee(mems[0].full_name);
      if (rms.length > 0) setFwdRoomId(rms[0].id);
    } catch {
      // allow manual entry
    }
  };

  const submitForward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forwardMsg) return;
    try {
      await apiFetch(`/api/v1/telegram/messages/${forwardMsg.id}/forward`, {
        method: "POST",
        body: JSON.stringify({
          room_id: fwdMode === "room" ? fwdRoomId : "",
          target_employee_name: fwdMode === "employee" ? fwdEmployee : "",
          note: fwdNote.trim(),
        }),
      });
      setForwardMsg(null);
      if (activeDriverId) await loadMessages(activeDriverId);
      onNotify("Mesaj ERP Komanda Çatına yönləndirildi ✓");
    } catch (err: any) {
      onNotify(`Yönləndirmə xətası: ${err?.message}`);
    }
  };

  const openLinkTableModal = (msg: any) => {
    setLinkMsg(msg);
    setLinkTableId("trips");
    setLinkRowId("");
    setLinkLabel(msg.document_name || "Telegram Sənədi");
  };

  const submitLinkTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkMsg || !linkRowId.trim()) return;
    try {
      await apiFetch(`/api/v1/telegram/messages/${linkMsg.id}/link-table`, {
        method: "POST",
        body: JSON.stringify({
          table_id: linkTableId,
          row_id: linkRowId.trim(),
          label: linkLabel.trim() || linkMsg.document_name,
        }),
      });
      setLinkMsg(null);
      if (activeDriverId) await loadMessages(activeDriverId);
      onNotify(`Sənəd linki «${LINKABLE_TABLES.find((t) => t.id === linkTableId)?.label}» (#${linkRowId.trim()}) cədvəlinə bağlandı ✓`);
    } catch (err: any) {
      onNotify(`Bağlama xətası: ${err?.message}`);
    }
  };

  const syncBotNow = async () => {
    setSyncing(true);
    try {
      const res = await apiFetch<any>("/api/v1/telegram/sync", { method: "POST" });
      await loadStatusAndDrivers();
      if (activeDriverId) await loadMessages(activeDriverId);
      if (res.ok) {
        const extra = res.imported_updates ? ` · ${res.imported_updates} yeni yenilənmə çəkildi` : "";
        onNotify(`Telegram Bot (@${res.bot_username}) canlı sinxronlaşdı ✓${extra}`);
      } else {
        onNotify(`Telegram xətası: ${res.error || res.telegram_response?.description || "Yoxlayın"}`);
      }
    } catch (err: any) {
      onNotify(`Sinxronizasiya xətası: ${err?.message}`);
    } finally {
      setSyncing(false);
    }
  };

  const statusPill = (st: string) => {
    if (st === "linked") return "bg-emerald-100 text-emerald-800";
    if (st === "pending_phone") return "bg-amber-100 text-amber-800";
    if (st === "blocked") return "bg-red-100 text-red-700";
    return "bg-[#ECECF2] text-[#555555]";
  };

  const statusText = (st: string) => {
    if (st === "linked") return "Qoşulub";
    if (st === "pending_phone") return "Nömrə gözləyir";
    if (st === "blocked") return "Bloklayıb";
    if (st === "disconnected") return "Ayrılıb";
    return "Qoşulmayıb";
  };

  return (
    <div className="space-y-3">
      {/* Top Status & Bot Control Strip */}
      <div className="uyol-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="px-2.5 py-1 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-bold">
            @{statusInfo?.bot_username || "UYolLogisticsBot"}
          </span>
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
              statusInfo?.bot_configured ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"
            }`}
          >
            {statusInfo?.bot_configured
              ? `Canlı Telegram Bot · ${statusInfo.linked_drivers}/${statusInfo.total_drivers} sürücü qoşulu`
              : "Bot Tokeni (.env.prod TELEGRAM_BOT_TOKEN) hələ əlavə edilməyib"}
          </span>
          {statusInfo?.bot_configured && (
            <span
              title={statusInfo?.webhook_last_error || statusInfo?.last_poll_error || ""}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                statusInfo?.connection_active || statusInfo?.webhook_active
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-red-50 text-red-700 border border-red-200"
              }`}
            >
              {statusInfo?.connection_active || statusInfo?.webhook_active
                ? statusInfo?.mode === "polling"
                  ? "Canlı Bağlantı Aktiv ✓"
                  : "Webhook Aktiv ✓"
                : "Bağlantı Xətası — «Sinxronla» basın"}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ErpLinkButton target={{ area: "work", tab: "road_trips" }}>Reyslər</ErpLinkButton>
          <ErpLinkButton target={{ area: "work", tab: "road_fleet" }}>Avtopark</ErpLinkButton>
          <ErpLinkButton target={{ area: "tables", tab: "documents_vault" }}>Sənədlər (Drive)</ErpLinkButton>
          {statusInfo?.bot_configured && (
            <button
              type="button"
              disabled={syncing}
              onClick={syncBotNow}
              className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              title="Telegram bot əlaqəsini yoxla və gözləyən mesajları dərhal çək"
            >
              <Settings className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />{" "}
              {syncing ? "Sinxronlanır..." : "Sinxronla"}
            </button>
          )}
          <button
            type="button"
            onClick={loadStatusAndDrivers}
            className="uyol-btn-secondary p-1.5 cursor-pointer"
            title="Yenilə"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowAddDriver(true)}
            className="uyol-btn-primary px-3.5 py-1.5 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Sürücü Qoş (Telegram Linki)
          </button>
        </div>
      </div>

      {/* Live Diagnostic Error Banner (never hide errors silently!) */}
      {(loadError || statusInfo?.last_poll_error || statusInfo?.webhook_last_error) && (
        <div className="rounded-[12px] border border-red-200 bg-red-50 px-4 py-2.5 text-[12px] text-red-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <b>Telegram Diaqnostika:</b>{" "}
            {loadError || statusInfo?.last_poll_error || statusInfo?.webhook_last_error}
          </div>
          <button
            type="button"
            onClick={syncBotNow}
            className="px-2.5 py-1 rounded-[8px] bg-red-700 text-white text-[11px] font-semibold cursor-pointer"
          >
            Yenidən Yoxla
          </button>
        </div>
      )}

      {/* Main Split Chat */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Drivers List */}
        <div className="lg:col-span-4 uyol-card p-3 space-y-2.5 h-[620px] flex flex-col">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Sürücü, telefon, maşın № axtar..."
              className="uyol-input w-full pl-8 pr-3 py-1.5 text-[12px]"
            />
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5">
            {filteredDrivers.length === 0 ? (
              <div className="p-6 text-center text-[12px] text-[#666666] space-y-2">
                <div>Hələ sürücü əlavə olunmayıb.</div>
                <button
                  type="button"
                  onClick={() => setShowAddDriver(true)}
                  className="uyol-btn-primary px-3 py-1.5 text-[11.5px] cursor-pointer"
                >
                  + İlk Sürücünü Qoş
                </button>
              </div>
            ) : (
              filteredDrivers.map((d) => {
                const active = d.id === activeDriverId;
                return (
                  <div
                    key={d.id}
                    onClick={() => setActiveDriverId(d.id)}
                    className={`p-3 rounded-[10px] border cursor-pointer transition-colors ${
                      active
                        ? "bg-[#1E1E1E] border-[#1E1E1E] text-white"
                        : "bg-[#FCFCFC] border-[#E6E6EE] hover:bg-[#F5F5FA] text-[#1E1E1E]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-[12.5px] flex items-center gap-1.5 truncate">
                        <Truck className={`w-3.5 h-3.5 shrink-0 ${active ? "text-[#DDF32C]" : "text-[#555555]"}`} />
                        <span className="truncate">{d.full_name}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {Number(d.unread_count || 0) > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10px] font-bold">
                            {d.unread_count}
                          </span>
                        )}
                        <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${statusPill(d.status)}`}>
                          {statusText(d.status)}
                        </span>
                      </div>
                    </div>
                    <div className={`text-[10.5px] mt-0.5 ${active ? "text-[#CFCFD8]" : "text-[#666666]"}`}>
                      {d.truck_plate ? `${d.truck_plate} · ` : ""}
                      {d.phone || "Nömrə yoxdur"}
                    </div>
                    {d.last_message_preview && (
                      <div className={`text-[11px] mt-1 truncate ${active ? "text-[#E4E4EE]" : "text-[#444444]"}`}>
                        {d.last_message_preview}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Active Driver Chat Stream */}
        <div className="lg:col-span-8 uyol-card h-[620px] flex flex-col overflow-hidden">
          {activeDriver ? (
            <>
              {/* Chat Header */}
              <div className="px-4 py-3 bg-[#1E1E1E] text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[14px]">{activeDriver.full_name}</span>
                    {activeDriver.truck_plate && (
                      <span className="px-2 py-0.5 rounded bg-white/15 text-[#DDF32C] text-[10.5px] font-mono">
                        {activeDriver.truck_plate}
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusPill(activeDriver.status)}`}>
                      {statusText(activeDriver.status)}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#CFCFD8]">
                    {activeDriver.phone || "—"} {activeDriver.telegram_username ? `· @${activeDriver.telegram_username}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleNewInviteLink(activeDriver)}
                    className="px-2.5 py-1.5 rounded-[8px] bg-[#DDF32C] text-[#1E1E1E] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" /> Telegram Linki
                  </button>
                  {activeDriver.status === "linked" && (
                    <button
                      type="button"
                      onClick={() => handleDisconnectDriver(activeDriver)}
                      className="px-2.5 py-1.5 rounded-[8px] bg-white/10 hover:bg-red-600 text-white text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      title="Sürücünü Telegram botundan ayır"
                    >
                      <Unlink className="w-3.5 h-3.5" /> Ayır
                    </button>
                  )}
                </div>
              </div>

              {/* Messages List */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F4F4F9]">
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-[12.5px] text-[#666666] gap-2">
                    <div>Bu sürücü ilə hələ yazışma yoxdur.</div>
                    {activeDriver.status !== "linked" && (
                      <div className="text-[11.5px] text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-[10px]">
                        Sürücü hələ bota qoşulmayıb — yuxarıdakı <b>«Telegram Linki»</b> düyməsindən linki WhatsApp/SMS-lə göndərin.
                      </div>
                    )}
                  </div>
                ) : (
                  messages.map((m) => {
                    const isOut = m.direction === "out";
                    const mediaUrl = m.document_url ? resolveDocumentMediaUrl(m.document_url) : "";
                    const prevUrl = m.document_preview_url ? resolveDocumentMediaUrl(m.document_preview_url) : mediaUrl;
                    return (
                      <div key={m.id} className={`flex flex-col ${isOut ? "items-end" : "items-start"}`}>
                        <div
                          className={`max-w-[82%] rounded-[13px] px-3.5 py-2.5 text-[12.5px] space-y-2 shadow-xs ${
                            isOut
                              ? "bg-[#1E1E1E] text-white"
                              : "bg-white border border-[#E2E2EC] text-[#1E1E1E]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 text-[10px] opacity-75">
                            <span className="font-semibold">{m.sender_name}</span>
                            <span>
                              {m.created_at
                                ? new Date(m.created_at).toLocaleTimeString("az-AZ", { hour: "2-digit", minute: "2-digit" })
                                : ""}
                            </span>
                          </div>

                          {/* Voice Player */}
                          {(m.message_type === "voice" || m.message_type === "audio") && mediaUrl && (
                            <div className="space-y-1">
                              <audio controls src={prevUrl} className="h-9 max-w-[260px]" />
                              {m.voice_duration_sec > 0 && (
                                <div className="text-[10px] opacity-75">🎤 Səsli mesaj · {m.voice_duration_sec} san</div>
                              )}
                            </div>
                          )}

                          {/* Photo Preview */}
                          {m.message_type === "photo" && mediaUrl && (
                            <a href={prevUrl} target="_blank" rel="noreferrer" className="block">
                              <img
                                src={prevUrl}
                                alt={m.document_name || "Foto"}
                                className="max-h-52 rounded-[9px] border border-black/10 object-cover"
                              />
                            </a>
                          )}

                          {/* Document File Card */}
                          {m.document_id && m.message_type !== "voice" && m.message_type !== "audio" && (
                            <a
                              href={mediaUrl}
                              target="_blank"
                              rel="noreferrer"
                              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[8px] text-[11.5px] font-medium ${
                                isOut
                                  ? "bg-white/10 text-[#DDF32C] hover:bg-white/20"
                                  : "bg-[#F2F2F7] text-[#1E1E1E] hover:bg-[#DDF32C]"
                              }`}
                            >
                              <span className="inline-flex items-center gap-1.5 truncate">
                                <Paperclip className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{m.document_name || "Sənəd"}</span>
                              </span>
                              <Download className="w-3.5 h-3.5 shrink-0" />
                            </a>
                          )}

                          {/* Location Link */}
                          {m.message_type === "location" && m.location_lat != null && m.location_lng != null && (
                            <a
                              href={`https://maps.google.com/?q=${m.location_lat},${m.location_lng}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11.5px] underline text-[#DDF32C]"
                            >
                              <ExternalLink className="w-3.5 h-3.5" /> Xəritədə aç ({m.location_lat.toFixed(4)}, {m.location_lng.toFixed(4)})
                            </a>
                          )}

                          {m.body && <div className="whitespace-pre-wrap leading-relaxed">{m.body}</div>}

                          {/* Linked Tables & Forwarded Badges */}
                          {((m.linked_tables && m.linked_tables.length > 0) || (m.forwarded_to && m.forwarded_to.length > 0)) && (
                            <div className="flex flex-wrap gap-1 pt-1 border-t border-current/10">
                              {(m.linked_tables || []).map((lt: any, i: number) => (
                                <span
                                  key={i}
                                  className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[9.5px] font-semibold"
                                >
                                  DB: {lt.table_id} #{lt.row_id}
                                </span>
                              ))}
                              {(m.forwarded_to || []).map((fw: any, i: number) => (
                                <span
                                  key={i}
                                  className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 text-[9.5px] font-semibold"
                                >
                                  ↪ {fw.target}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Quick Action Buttons: Forward & Link to DB Table */}
                          <div className="flex flex-wrap items-center gap-2 pt-1 text-[10.5px]">
                            <button
                              type="button"
                              onClick={() => openForwardModal(m)}
                              className={`inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer ${
                                isOut ? "text-[#DDF32C]" : "text-[#1E1E1E]"
                              }`}
                            >
                              <Forward className="w-3 h-3" /> Yönləndir
                            </button>
                            {m.document_id && (
                              <button
                                type="button"
                                onClick={() => openLinkTableModal(m)}
                                className={`inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer ${
                                  isOut ? "text-emerald-300" : "text-emerald-700"
                                }`}
                              >
                                <Database className="w-3 h-3" /> Cədvələ Bağla
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {/* Composer: Text + File + Live Voice Recorder */}
              <form
                onSubmit={handleSendText}
                className="p-3 bg-white border-t border-[#E6E6EE] flex items-center gap-2 shrink-0"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadFile(f);
                  }}
                />
                <button
                  type="button"
                  disabled={activeDriver.status !== "linked" || sending}
                  onClick={() => fileInputRef.current?.click()}
                  className="uyol-btn-secondary p-2 cursor-pointer disabled:opacity-40"
                  title="Sənəd və ya şəkil göndər (12-documents bazasında da saxlanır)"
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                {!recording ? (
                  <button
                    type="button"
                    disabled={activeDriver.status !== "linked" || sending}
                    onClick={startVoiceRecording}
                    className="uyol-btn-secondary p-2 cursor-pointer disabled:opacity-40 hover:bg-[#DDF32C]"
                    title="Mikrofonla səsli mesaj yaz və Telegram-a göndər"
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopVoiceRecording}
                    className="px-2.5 py-2 rounded-[9px] bg-red-600 text-white text-[11.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer animate-pulse"
                    title="Səs yazmağı bitir və göndər"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>{String(Math.floor(recSeconds / 60)).padStart(2, "0")}:{String(recSeconds % 60).padStart(2, "0")} Göndər</span>
                  </button>
                )}

                <input
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  disabled={activeDriver.status !== "linked"}
                  placeholder={
                    activeDriver.status === "linked"
                      ? `${activeDriver.full_name} üçün Telegram mesajı yazın...`
                      : "Sürücü bota qoşulduqdan sonra yaza bilərsiniz..."
                  }
                  className="uyol-input flex-1 px-3 py-2 text-[12.5px]"
                />
                <button
                  type="submit"
                  disabled={activeDriver.status !== "linked" || !draftText.trim() || sending}
                  className="uyol-btn-primary px-4 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" /> Göndər
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-[13px] text-[#666666]">
              Sol tərəfdən sürücü seçin və ya yeni sürücü qoşun.
            </div>
          )}
        </div>
      </div>

      {/* Modal 1: Add Driver */}
      {showAddDriver && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateDriver}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Sürücünü Telegram Botuna Qoş</h4>
              <button type="button" onClick={() => setShowAddDriver(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <input
                value={drvName}
                onChange={(e) => setDrvName(e.target.value)}
                placeholder="Sürücünün Adı Soyadı *"
                className="uyol-input w-full px-3 py-2"
                required
              />
              <input
                value={drvPhone}
                onChange={(e) => setDrvPhone(e.target.value)}
                placeholder="Telefon nömrəsi (təsdiq üçün, məs: +994501234567)"
                className="uyol-input w-full px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  value={drvPlate}
                  onChange={(e) => setDrvPlate(e.target.value)}
                  placeholder="Maşın № (məs: 99-AA-101)"
                  className="uyol-input px-3 py-2 uppercase"
                />
                <select value={drvLang} onChange={(e) => setDrvLang(e.target.value)} className="uyol-input px-3 py-2">
                  <option value="az">Azərbaycan (AZ)</option>
                  <option value="ru">Русский (RU)</option>
                </select>
              </div>
              <p className="text-[11px] text-[#555555]">
                Yaratdıqdan sonra sürücüyə göndərmək üçün 7 gün etibarlı birdəfəlik Telegram qoşulma linki veriləcək.
              </p>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 font-semibold cursor-pointer">
                Sürücünü Yarat &amp; Link Al
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: One-Time Invite Link */}
      {inviteModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Telegram Qoşulma Linki — {inviteModal.driverName}</h4>
              <button type="button" onClick={() => setInviteModal(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <p className="text-[#444444]">
                Bu birdəfəlik linki sürücüyə WhatsApp və ya SMS ilə göndərin. Sürücü linki açıb <b>Start</b> basaraq nömrəsini təsdiqləyən kimi bu çatda aktiv olacaq:
              </p>
              <div className="p-3 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] font-mono text-[12px] break-all">
                {inviteModal.inviteUrl}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(inviteModal.inviteUrl);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  }}
                  className="uyol-btn-primary flex-1 py-2 text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedLink ? "Kopyalandı ✓" : "Linki Kopyala"}
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`Salam! UYOL ERP Telegram çatına qoşulmaq üçün bu linkə klikləyin: ${inviteModal.inviteUrl}`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="uyol-btn-secondary px-4 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5"
                >
                  WhatsApp-la Göndər
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Forward to ERP Employee / Team Chat Room */}
      {forwardMsg && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={submitForward}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Mesajı ERP Çatına Yönləndir</h4>
              <button type="button" onClick={() => setForwardMsg(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setFwdMode("employee")}
                  className={`flex-1 py-1.5 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
                    fwdMode === "employee" ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#444444]"
                  }`}
                >
                  Əməkdaşa (Şəxsi Çat)
                </button>
                <button
                  type="button"
                  onClick={() => setFwdMode("room")}
                  className={`flex-1 py-1.5 rounded-[8px] text-[12px] font-semibold cursor-pointer ${
                    fwdMode === "room" ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#444444]"
                  }`}
                >
                  Komanda Qrupuna
                </button>
              </div>

              {fwdMode === "employee" ? (
                erpDirectory.length > 0 ? (
                  <select
                    value={fwdEmployee}
                    onChange={(e) => setFwdEmployee(e.target.value)}
                    className="uyol-input w-full px-3 py-2"
                    required
                  >
                    {erpDirectory.map((m) => (
                      <option key={m.full_name} value={m.full_name}>
                        {m.full_name} {m.position ? `(${m.position})` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={fwdEmployee}
                    onChange={(e) => setFwdEmployee(e.target.value)}
                    placeholder="Əməkdaşın adı soyadı *"
                    className="uyol-input w-full px-3 py-2"
                    required
                  />
                )
              ) : (
                <select
                  value={fwdRoomId}
                  onChange={(e) => setFwdRoomId(e.target.value)}
                  className="uyol-input w-full px-3 py-2"
                  required
                >
                  {erpRooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.display_name || r.name}
                    </option>
                  ))}
                </select>
              )}

              <textarea
                rows={2}
                value={fwdNote}
                onChange={(e) => setFwdNote(e.target.value)}
                placeholder="Əlavə qeydiniz (məs: Zəhmət olmasa bu çeki fakturaya əlavə edin)..."
                className="uyol-input w-full px-3 py-2"
              />
              <button type="submit" className="uyol-btn-primary w-full py-2.5 font-semibold cursor-pointer">
                ↪ Yönləndir
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 4: Link Document to Database Table */}
      {linkMsg && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={submitLinkTable}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Sənədi Database Cədvəlinə Bağla</h4>
              <button type="button" onClick={() => setLinkMsg(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <div className="p-2.5 rounded-[9px] bg-[#F2F2F7] text-[11.5px]">
                Sənəd: <b>{linkMsg.document_name}</b>
                <div className="text-[10.5px] text-[#555555] mt-0.5">
                  Fayl 12-documents bazasında qalır, seçdiyiniz cədvəl sətrində yalnız ona gedən link saxlanılır.
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Database Cədvəli *</label>
                <select
                  value={linkTableId}
                  onChange={(e) => setLinkTableId(e.target.value)}
                  className="uyol-input w-full px-3 py-2"
                >
                  {LINKABLE_TABLES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Sətir ID / Reys № / Faktura № *</label>
                <input
                  value={linkRowId}
                  onChange={(e) => setLinkRowId(e.target.value)}
                  placeholder="Məs: R-101, INV-2026-01 və ya sətir ID"
                  className="uyol-input w-full px-3 py-2 font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">Link Adı</label>
                <input
                  value={linkLabel}
                  onChange={(e) => setLinkLabel(e.target.value)}
                  placeholder="Məs: İmzalı CMR (24-cü xana)"
                  className="uyol-input w-full px-3 py-2"
                />
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 font-semibold cursor-pointer">
                Linki Cədvələ Bağla
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
