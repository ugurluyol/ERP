"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Forward,
  Globe2,
  Inbox,
  KeyRound,
  Mail,
  MailOpen,
  Paperclip,
  PenSquare,
  Plus,
  RefreshCw,
  Reply,
  Search,
  Send,
  Settings,
  ShieldAlert,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { EMAIL_API_BASE, apiFetch, getAuthToken } from "@/lib/api";
import { EmailScheduledPanel } from "@/email/EmailScheduledPanel";

function fmtDate(iso?: string | null) {
  if (!iso) return "";
  return String(iso).slice(0, 16).replace("T", " ");
}

function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// ============================================================================
// 1. HEADER ENVELOPE BADGE (Live Unread Email Count)
// ============================================================================
export function EmailHeaderShortcut({ onOpenEmail }: { onOpenEmail: () => void }) {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await apiFetch<any>("/api/v1/email/unread-count");
        if (active) setUnread(res.unread || 0);
      } catch {
        // ignore if 08-email offline
      }
    };
    load();
    const timer = setInterval(load, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <button
      type="button"
      onClick={onOpenEmail}
      className="relative p-2 rounded-[10px] bg-[#F2F2F7] hover:bg-[#E6E6EE] border border-[#E2E2EA] text-[#1E1E1E] transition-colors cursor-pointer"
      title={unread > 0 ? `${unread} oxunmamış e-poçt` : "Korporativ E-mail (mail.uyol.app)"}
    >
      <Mail className="w-4 h-4" />
      {unread > 0 && (
        <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DDF32C] text-[#1E1E1E] border border-[#1E1E1E] text-[10px] font-bold flex items-center justify-center">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </button>
  );
}

// ============================================================================
// 2. MAIN NATIVE UYOL WEBMAIL & ADMIN WORKSPACE
// ============================================================================
export function EmailWorkspaceView({
  activeTab,
  currentUser,
  onNotify,
}: {
  activeTab: string;
  currentUser: any;
  onNotify: (msg: string) => void;
}) {
  const isOwnerOrSuper = Boolean(
    currentUser?.role_code === "super_admin" ||
      currentUser?.role_code === "owner" ||
      currentUser?.permissions?.can_manage_employees
  );

  // Mailbox profile & connection
  const [mailbox, setMailbox] = useState<any>(null);
  const [mailServer, setMailServer] = useState<any>(null);
  const [connected, setConnected] = useState<boolean>(false);
  const [needsCreds, setNeedsCreds] = useState<boolean>(false);
  const [connError, setConnError] = useState<string>("");

  // Connect form
  const [connectPass, setConnectPass] = useState("");
  const [connectBusy, setConnectBusy] = useState(false);

  // Folders & Messages
  const [folders, setFolders] = useState<any[]>([]);
  const [activeFolder, setActiveFolder] = useState<string>("INBOX");
  const [messages, setMessages] = useState<any[]>([]);
  const [totalMsgs, setTotalMsgs] = useState(0);
  const [page, setPage] = useState(1);
  const [searchQ, setSearchQ] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  // Reading pane
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Compose Modal
  const [showCompose, setShowCompose] = useState(false);
  const [compTo, setCompTo] = useState("");
  const [compCc, setCompCc] = useState("");
  const [compBcc, setCompBcc] = useState("");
  const [compSubject, setCompSubject] = useState("");
  const [compBody, setCompBody] = useState("");
  const [compReplyTo, setCompReplyTo] = useState("");
  const [compFiles, setCompFiles] = useState<File[]>([]);
  const [compScheduleEnabled, setCompScheduleEnabled] = useState(false);
  const [compScheduleDate, setCompScheduleDate] = useState("");
  const [compScheduleTime, setCompScheduleTime] = useState("09:00");
  const [sending, setSending] = useState(false);

  // Drafts, Templates & Signature
  const [drafts, setDrafts] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [newTplName, setNewTplName] = useState("");
  const [newTplCat, setNewTplCat] = useState("Lojistika");
  const [newTplSubj, setNewTplSubj] = useState("");
  const [newTplBody, setNewTplBody] = useState("");
  const [sigDraft, setSigDraft] = useState("");
  const [displayNameDraft, setDisplayNameDraft] = useState("");

  // Domains & Company Mailboxes (Admin/Owner)
  const [domains, setDomains] = useState<any[]>([]);
  const [newDomain, setNewDomain] = useState("");
  const [companyMailboxes, setCompanyMailboxes] = useState<any[]>([]);
  const [provisionLogs, setProvisionLogs] = useState<any[]>([]);
  const [provisionerType, setProvisionerType] = useState("manual");

  const loadMailboxMeta = useCallback(async () => {
    try {
      const [meRes, tplRes, drRes] = await Promise.all([
        apiFetch<any>("/api/v1/email/me"),
        apiFetch<any>("/api/v1/email/templates"),
        apiFetch<any>("/api/v1/email/drafts"),
      ]);
      setMailbox(meRes.mailbox);
      setMailServer(meRes.mail_server);
      setSigDraft(meRes.mailbox?.signature_html || "");
      setDisplayNameDraft(meRes.mailbox?.display_name || "");
      setTemplates(tplRes.templates || []);
      setDrafts(drRes.drafts || []);
    } catch (e: any) {
      setConnError(e?.message || "E-mail servisi cavab vermir.");
    }
  }, []);

  const loadFoldersAndMessages = useCallback(
    async (folderToLoad?: string, pageToLoad?: number) => {
      const targetFolder = folderToLoad ?? activeFolder;
      const targetPage = pageToLoad ?? page;
      setLoadingMsgs(true);
      try {
        const fRes = await apiFetch<any>("/api/v1/email/folders");
        setConnected(Boolean(fRes.connected));
        setNeedsCreds(Boolean(fRes.needs_credentials));
        setConnError(fRes.error || "");
        setFolders(fRes.folders || []);

        if (fRes.connected) {
          const qs = new URLSearchParams({
            folder: targetFolder,
            page: String(targetPage),
            page_size: "25",
            unread_only: String(unreadOnly),
          });
          if (searchQ.trim()) qs.set("q", searchQ.trim());
          const mRes = await apiFetch<any>(`/api/v1/email/messages?${qs.toString()}`);
          setMessages(mRes.messages || []);
          setTotalMsgs(mRes.total || 0);
        } else {
          setMessages([]);
          setTotalMsgs(0);
        }
      } catch (e: any) {
        setConnected(false);
        setConnError(e?.message || "Qoşulma xətası");
      } finally {
        setLoadingMsgs(false);
      }
    },
    [activeFolder, page, searchQ, unreadOnly]
  );

  const loadDomainsAndAdmin = useCallback(async () => {
    try {
      const domRes = await apiFetch<any>("/api/v1/email/domains");
      setDomains(domRes.domains || []);
      if (isOwnerOrSuper) {
        const mbRes = await apiFetch<any>("/api/v1/email/mailboxes");
        setCompanyMailboxes(mbRes.mailboxes || []);
        setProvisionLogs(mbRes.logs || []);
        setProvisionerType(mbRes.provisioner_type || "manual");
      }
    } catch (e: any) {
      onNotify(`Yükləmə xətası: ${e?.message}`);
    }
  }, [isOwnerOrSuper, onNotify]);

  useEffect(() => {
    loadMailboxMeta();
  }, [loadMailboxMeta]);

  useEffect(() => {
    if (activeTab === "inbox") {
      loadFoldersAndMessages();
    } else if (activeTab === "domains") {
      loadDomainsAndAdmin();
    }
  }, [activeTab, loadFoldersAndMessages, loadDomainsAndAdmin]);

  const openMessage = async (uid: string) => {
    setSelectedUid(uid);
    setLoadingDetail(true);
    try {
      const d = await apiFetch<any>(
        `/api/v1/email/messages/${encodeURIComponent(uid)}?folder=${encodeURIComponent(activeFolder)}`
      );
      setDetail(d);
      setMessages((prev) => prev.map((m) => (m.uid === uid ? { ...m, is_read: true } : m)));
    } catch (e: any) {
      onNotify(`Məktub açılmadı: ${e?.message}`);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnectBusy(true);
    setConnError("");
    try {
      await apiFetch("/api/v1/email/me/connect", {
        method: "POST",
        body: JSON.stringify({ password: connectPass, verify: true }),
      });
      setConnectPass("");
      onNotify(`${mailbox?.email_address} mail.uyol.app-ə uğurla qoşuldu!`);
      await loadMailboxMeta();
      await loadFoldersAndMessages("INBOX", 1);
    } catch (e: any) {
      setConnError(e?.message || "Qoşulma uğursuz oldu.");
    } finally {
      setConnectBusy(false);
    }
  };

  const handleAction = async (uid: string, action: string) => {
    try {
      await apiFetch(`/api/v1/email/messages/${encodeURIComponent(uid)}/action`, {
        method: "POST",
        body: JSON.stringify({ folder: activeFolder, action }),
      });
      if (action === "delete") {
        setMessages((p) => p.filter((m) => m.uid !== uid));
        if (selectedUid === uid) {
          setSelectedUid(null);
          setDetail(null);
        }
        onNotify("Məktub zibil qutusuna köçürüldü.");
      } else if (action === "star" || action === "unstar") {
        const nextStar = action === "star";
        setMessages((p) => p.map((m) => (m.uid === uid ? { ...m, is_starred: nextStar } : m)));
        if (detail?.uid === uid) setDetail((d: any) => ({ ...d, is_starred: nextStar }));
      } else if (action === "mark_unread") {
        setMessages((p) => p.map((m) => (m.uid === uid ? { ...m, is_read: false } : m)));
      }
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleDownloadAttachment = async (uid: string, partIndex: number, filename: string) => {
    try {
      const token = getAuthToken();
      const resp = await fetch(
        `${EMAIL_API_BASE}/api/v1/email/messages/${encodeURIComponent(uid)}/attachments/${partIndex}?folder=${encodeURIComponent(activeFolder)}`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      onNotify(`Fayl endirilmədi: ${e?.message}`);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      if (compScheduleEnabled) {
        if (!compScheduleDate) {
          onNotify("Göndərmə tarixini kalendardan seçin.");
          setSending(false);
          return;
        }
        await apiFetch("/api/v1/email/schedules", {
          method: "POST",
          body: JSON.stringify({
            schedule_type: "once",
            to_list: compTo,
            cc_list: compCc,
            bcc_list: compBcc,
            subject: compSubject,
            body_text: compBody,
            scheduled_date: compScheduleDate,
            send_time: compScheduleTime || "09:00",
            timezone_name: "Asia/Baku",
          }),
        });
        setShowCompose(false);
        setCompTo("");
        setCompCc("");
        setCompBcc("");
        setCompSubject("");
        setCompBody("");
        setCompReplyTo("");
        setCompFiles([]);
        setCompScheduleEnabled(false);
        setCompScheduleDate("");
        onNotify(`Məktub ${compScheduleDate} ${compScheduleTime} tarixinə planlaşdırıldı ✓`);
        return;
      }

      const fd = new FormData();
      fd.append("to", compTo);
      fd.append("cc", compCc);
      fd.append("bcc", compBcc);
      fd.append("subject", compSubject);
      fd.append("body_text", compBody);
      fd.append("in_reply_to", compReplyTo);
      compFiles.forEach((f) => fd.append("files", f));
      await apiFetch("/api/v1/email/send", { method: "POST", body: fd });
      setShowCompose(false);
      setCompTo("");
      setCompCc("");
      setCompBcc("");
      setCompSubject("");
      setCompBody("");
      setCompReplyTo("");
      setCompFiles([]);
      onNotify("Məktub mail.uyol.app vasitəsilə uğurla göndərildi!");
      loadFoldersAndMessages();
    } catch (e: any) {
      onNotify(`Göndərmə xətası: ${e?.message}`);
    } finally {
      setSending(false);
    }
  };

  const handleSaveDraft = async () => {
    try {
      await apiFetch("/api/v1/email/drafts", {
        method: "POST",
        body: JSON.stringify({
          to_list: compTo,
          cc_list: compCc,
          bcc_list: compBcc,
          subject: compSubject,
          body_text: compBody,
        }),
      });
      onNotify("Qaralama yadda saxlanıldı.");
      loadMailboxMeta();
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const openReply = (mode: "reply" | "forward") => {
    if (!detail) return;
    if (mode === "reply") {
      setCompTo(detail.reply_to || detail.from_email || "");
      setCompSubject(detail.subject?.startsWith("Re:") ? detail.subject : `Re: ${detail.subject}`);
      setCompReplyTo(detail.message_id || "");
      setCompBody(`\n\n--- ${detail.from_name} (${fmtDate(detail.date)}) yazdı ---\n${detail.body_text || ""}`);
    } else {
      setCompTo("");
      setCompSubject(detail.subject?.startsWith("Fwd:") ? detail.subject : `Fwd: ${detail.subject}`);
      setCompReplyTo("");
      setCompBody(
        `\n\n--- Yönləndirilmiş məktub ---\nKimdən: ${detail.from_name} <${detail.from_email}>\nTarix: ${fmtDate(detail.date)}\nMövzu: ${detail.subject}\n\n${detail.body_text || ""}`
      );
    }
    setShowCompose(true);
  };

  const handleSaveSignature = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/v1/email/me/settings", {
      method: "PATCH",
      body: JSON.stringify({ display_name: displayNameDraft, signature_html: sigDraft }),
    });
    onNotify("E-mail imza və profil tənzimləmələri yadda saxlanıldı.");
    loadMailboxMeta();
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/v1/email/templates", {
      method: "POST",
      body: JSON.stringify({
        name: newTplName,
        category: newTplCat,
        subject: newTplSubj,
        body_text: newTplBody,
      }),
    });
    setNewTplName("");
    setNewTplSubj("");
    setNewTplBody("");
    onNotify("Yeni e-mail şablonu yaradıldı.");
    loadMailboxMeta();
  };

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/email/domains", {
        method: "POST",
        body: JSON.stringify({ domain: newDomain }),
      });
      setNewDomain("");
      onNotify("Şirkət mail domeni əlavə edildi! DNS qeydlərini aşağıda görə bilərsiniz.");
      loadDomainsAndAdmin();
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleRetryProvision = async (mbId: string) => {
    try {
      const res = await apiFetch<any>(`/api/v1/email/mailboxes/${mbId}/provision`, { method: "POST" });
      onNotify(res.result?.message || "Sinxronizasiya yeniləndi.");
      loadDomainsAndAdmin();
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const copyText = async (txt: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      onNotify("Kopyalandı!");
    } catch {
      onNotify(txt);
    }
  };

  // ==========================================================================
  // TAB 1: INBOX / WEBMAIL
  // ==========================================================================
  if (activeTab === "inbox") {
    return (
      <div className="space-y-4">
        {/* Top Bar */}
        <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#DDF32C] uppercase">
              <Mail className="w-3.5 h-3.5" /> UYOL KORPORATİV E-MAİL ({mailServer?.imap_host || "mail.uyol.app"})
            </div>
            <div className="text-[16px] font-bold text-white mt-0.5 flex flex-wrap items-center gap-2">
              <span className="font-mono">{mailbox?.email_address || currentUser?.email}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                  connected ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-amber-400/20 text-amber-200"
                }`}
              >
                {connected ? "IMAP/SMTP Canlı Qoşulu ✓" : "Qoşulma Gözləyir"}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                setCompTo("");
                setCompCc("");
                setCompBcc("");
                setCompSubject("");
                setCompBody("");
                setCompReplyTo("");
                setCompFiles([]);
                setShowCompose(true);
              }}
              disabled={!connected}
              className="uyol-btn-primary px-4 py-2 text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <PenSquare className="w-4 h-4" /> Yeni Məktub
            </button>
            <button
              onClick={() => loadFoldersAndMessages()}
              className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-[10px] text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingMsgs ? "animate-spin" : ""}`} /> Yenilə
            </button>
            <a
              href={mailServer?.webmail_url || "https://mail.uyol.app"}
              target="_blank"
              rel="noreferrer"
              className="bg-white/10 hover:bg-white/20 text-[#DDF32C] px-3 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1"
            >
              Roundcube <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Connect Mailbox Card (shown when password is not yet synced/verified on mail.uyol.app) */}
        {needsCreds && (
          <form onSubmit={handleConnect} className="uyol-card border-2 border-[#1E1E1E] p-5 space-y-3 max-w-2xl">
            <div className="flex items-start gap-2.5">
              <KeyRound className="w-5 h-5 text-[#1E1E1E] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-[15px] font-bold text-[#1E1E1E]">
                  mail.uyol.app Poçt Qutunuzu Qoşun ({mailbox?.email_address})
                </h3>
                <p className="text-[12px] text-[#555555] mt-0.5">
                  IMAP ({mailbox?.imap_host || "mail.uyol.app"}:{mailbox?.imap_port || 993} SSL) və SMTP (
                  {mailbox?.smtp_host || "mail.uyol.app"}:{mailbox?.smtp_port || 587} STARTTLS) qoşulması üçün poçt
                  şifrənizi bir dəfə təsdiqləyin — şifrə şifrələnmiş şəkildə saxlanılacaq və növbəti girişlərdə avtomatik açılacaq.
                </p>
              </div>
            </div>

            {connError && (
              <div className="p-3 rounded-[10px] bg-red-50 border border-red-200 text-red-800 text-[12px] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{connError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                value={connectPass}
                onChange={(e) => setConnectPass(e.target.value)}
                placeholder={`${mailbox?.email_address} şifrəsi...`}
                className="uyol-input flex-1 min-w-[240px] px-3 py-2 text-[12.5px]"
                required
              />
              <button
                type="submit"
                disabled={connectBusy}
                className="uyol-btn-primary px-4 py-2 text-[12.5px] cursor-pointer disabled:opacity-50"
              >
                {connectBusy ? "Yoxlanılır..." : "Qoş & Yoxla (IMAP/SMTP)"}
              </button>
            </div>
          </form>
        )}

        {/* 3-Pane Webmail Layout */}
        {connected && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-[620px]">
            {/* Left: Folders & Drafts */}
            <div className="lg:col-span-2 uyol-card p-3 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#555555] px-2">Qovluqlar</div>
              <div className="space-y-1">
                {folders.map((f) => {
                  const active = activeFolder === f.name;
                  return (
                    <button
                      key={f.name}
                      onClick={() => {
                        setActiveFolder(f.name);
                        setPage(1);
                        setSelectedUid(null);
                        setDetail(null);
                        loadFoldersAndMessages(f.name, 1);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-[9px] text-[12px] cursor-pointer ${
                        active ? "bg-[#1E1E1E] text-[#DDF32C] font-semibold" : "text-[#333333] hover:bg-[#F2F2F7]"
                      }`}
                    >
                      <span className="truncate flex items-center gap-1.5">
                        <Inbox className="w-3.5 h-3.5 shrink-0" /> {f.label}
                      </span>
                      {f.unread > 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                            active ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-[#1E1E1E] text-[#DDF32C]"
                          }`}
                        >
                          {f.unread}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {drafts.length > 0 && (
                <div className="pt-3 border-t border-[#ECECF2] space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#555555] px-2">
                    ERP Qaralamalar ({drafts.length})
                  </div>
                  {drafts.slice(0, 5).map((d) => (
                    <button
                      key={d.id}
                      onClick={() => {
                        setCompTo(d.to_list || "");
                        setCompCc(d.cc_list || "");
                        setCompBcc(d.bcc_list || "");
                        setCompSubject(d.subject || "");
                        setCompBody(d.body_text || "");
                        setShowCompose(true);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-[8px] bg-[#F7F7FB] hover:bg-[#ECECF2] text-[11.5px] truncate cursor-pointer"
                    >
                      {d.subject || "(Mövzusuz qaralama)"}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Middle: Message List */}
            <div className="lg:col-span-4 uyol-card flex flex-col overflow-hidden">
              <div className="p-3 border-b border-[#ECECF2] space-y-2">
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-[#666666] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      value={searchQ}
                      onChange={(e) => setSearchQ(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && loadFoldersAndMessages(activeFolder, 1)}
                      placeholder="Məktub axtar..."
                      className="uyol-input w-full pl-8 pr-2.5 py-1.5 text-[12px]"
                    />
                  </div>
                  <button
                    onClick={() => setUnreadOnly((v) => !v)}
                    className={`px-2.5 py-1.5 rounded-[8px] text-[11px] font-semibold cursor-pointer ${
                      unreadOnly ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333333]"
                    }`}
                  >
                    Oxunmamış
                  </button>
                </div>
                <div className="text-[11px] text-[#666666] flex items-center justify-between">
                  <span>Cəmi: {totalMsgs} məktub</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      disabled={page <= 1}
                      onClick={() => {
                        const np = Math.max(1, page - 1);
                        setPage(np);
                        loadFoldersAndMessages(activeFolder, np);
                      }}
                      className="px-2 py-0.5 rounded bg-[#F2F2F7] disabled:opacity-40 cursor-pointer"
                    >
                      ←
                    </button>
                    <span>Səh. {page}</span>
                    <button
                      disabled={page * 25 >= totalMsgs}
                      onClick={() => {
                        const np = page + 1;
                        setPage(np);
                        loadFoldersAndMessages(activeFolder, np);
                      }}
                      className="px-2 py-0.5 rounded bg-[#F2F2F7] disabled:opacity-40 cursor-pointer"
                    >
                      →
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#ECECF2] max-h-[540px]">
                {messages.length === 0 ? (
                  <div className="p-8 text-center text-[12.5px] text-[#666666]">
                    {loadingMsgs ? "Məktublar yüklənir..." : "Bu qovluqda məktub yoxdur."}
                  </div>
                ) : (
                  messages.map((m) => {
                    const active = selectedUid === m.uid;
                    return (
                      <div
                        key={m.uid}
                        onClick={() => openMessage(m.uid)}
                        className={`p-3 cursor-pointer transition-colors ${
                          active
                            ? "bg-[#DDF32C]/25 border-l-4 border-[#1E1E1E]"
                            : !m.is_read
                              ? "bg-[#F9FAEF] hover:bg-[#F2F2F7]"
                              : "bg-[#FCFCFC] hover:bg-[#F2F2F7]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[12px] truncate ${
                              !m.is_read ? "font-bold text-[#1E1E1E]" : "font-medium text-[#333333]"
                            }`}
                          >
                            {!m.is_read && <span className="inline-block w-2 h-2 rounded-full bg-[#1E1E1E] mr-1.5" />}
                            {m.from_name || m.from_email}
                          </span>
                          <span className="text-[10px] font-mono text-[#666666] shrink-0">{fmtDate(m.date)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1">
                          <span className={`text-[12px] truncate ${!m.is_read ? "font-semibold text-[#1E1E1E]" : "text-[#444444]"}`}>
                            {m.subject}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {m.has_attachments && <Paperclip className="w-3 h-3 text-[#666666]" />}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAction(m.uid, m.is_starred ? "unstar" : "star");
                              }}
                              className="cursor-pointer"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  m.is_starred ? "fill-amber-400 text-amber-500" : "text-[#CCCCCC]"
                                }`}
                              />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Reading Pane */}
            <div className="lg:col-span-6 uyol-card flex flex-col overflow-hidden">
              {loadingDetail ? (
                <div className="p-10 text-center text-[13px] text-[#666666]">Məktub açılır...</div>
              ) : !detail ? (
                <div className="p-10 flex flex-col items-center justify-center text-center text-[#666666] flex-1 gap-2">
                  <MailOpen className="w-10 h-10 text-[#CCCCCC]" />
                  <div className="text-[13px] font-semibold text-[#333333]">Oxumaq üçün soldan bir məktub seçin</div>
                  <div className="text-[11.5px]">və ya yuxarıdan «Yeni Məktub» düyməsi ilə məktub yazın.</div>
                </div>
              ) : (
                <div className="flex flex-col h-full">
                  <div className="p-4 border-b border-[#ECECF2] space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="text-[16px] font-bold text-[#1E1E1E]">{detail.subject}</h3>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => openReply("reply")}
                          className="uyol-btn-primary px-2.5 py-1 text-[11.5px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Reply className="w-3.5 h-3.5" /> Cavabla
                        </button>
                        <button
                          onClick={() => openReply("forward")}
                          className="uyol-btn-secondary px-2.5 py-1 text-[11.5px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Forward className="w-3.5 h-3.5" /> Yönləndir
                        </button>
                        <button
                          onClick={() => handleAction(detail.uid, "mark_unread")}
                          className="uyol-btn-secondary px-2 py-1 text-[11px] cursor-pointer"
                          title="Oxunmamış kimi işarələ"
                        >
                          <Mail className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleAction(detail.uid, "delete")}
                          className="p-1.5 rounded-[8px] bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer"
                          title="Sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="text-[12px] text-[#444444] space-y-0.5">
                      <div>
                        <b>Kimdən:</b> {detail.from_name}{" "}
                        <span className="font-mono text-[11px] text-[#666666]">&lt;{detail.from_email}&gt;</span>
                      </div>
                      <div>
                        <b>Kimə:</b> <span className="font-mono text-[11px]">{detail.to}</span>
                      </div>
                      {detail.cc && (
                        <div>
                          <b>Surət (CC):</b> <span className="font-mono text-[11px]">{detail.cc}</span>
                        </div>
                      )}
                      <div className="text-[11px] font-mono text-[#666666]">{fmtDate(detail.date)}</div>
                    </div>

                    {detail.attachments && detail.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {detail.attachments.map((att: any) => (
                          <button
                            key={att.part_index}
                            onClick={() => handleDownloadAttachment(detail.uid, att.part_index, att.filename)}
                            className="px-2.5 py-1 rounded-[8px] bg-[#F2F2F7] hover:bg-[#E6E6EE] text-[#1E1E1E] text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Download className="w-3 h-3" /> {att.filename} ({fmtBytes(att.size_bytes)})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex-1 p-4 overflow-auto">
                    {detail.body_html ? (
                      <iframe
                        title="Email content"
                        sandbox="allow-same-origin"
                        srcDoc={detail.body_html}
                        className="w-full min-h-[380px] border-0 bg-white rounded-[8px]"
                      />
                    ) : (
                      <pre className="whitespace-pre-wrap font-sans text-[13px] text-[#222222] leading-relaxed">
                        {detail.body_text || "(Məzmun boşdur)"}
                      </pre>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Compose Modal */}
        {showCompose && (
          <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
            <form
              onSubmit={handleSend}
              className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-2xl overflow-hidden shadow-xl"
            >
              <div className="px-5 py-3.5 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
                <div className="text-[14px] font-semibold flex items-center gap-2">
                  <PenSquare className="w-4 h-4 text-[#DDF32C]" /> Yeni E-poçt ({mailbox?.email_address})
                </div>
                <button type="button" onClick={() => setShowCompose(false)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3 text-[12.5px]">
                {templates.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-[#555555] shrink-0">Hazır Şablon:</span>
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const t = templates.find((x) => x.id === e.target.value);
                        if (t) {
                          setCompSubject(t.subject);
                          setCompBody(t.body_text);
                        }
                      }}
                      className="uyol-input flex-1 px-2.5 py-1.5 text-[12px]"
                    >
                      <option value="">— Lojistika şablonu seç (istəyə bağlı) —</option>
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          [{t.category}] {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <input
                  value={compTo}
                  onChange={(e) => setCompTo(e.target.value)}
                  placeholder="Kimə (vergüllə bir neçə ünvan) *"
                  className="uyol-input w-full px-3 py-2 font-mono"
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={compCc}
                    onChange={(e) => setCompCc(e.target.value)}
                    placeholder="Surət (CC)"
                    className="uyol-input px-3 py-1.5 font-mono text-[12px]"
                  />
                  <input
                    value={compBcc}
                    onChange={(e) => setCompBcc(e.target.value)}
                    placeholder="Gizli surət (BCC)"
                    className="uyol-input px-3 py-1.5 font-mono text-[12px]"
                  />
                </div>
                <input
                  value={compSubject}
                  onChange={(e) => setCompSubject(e.target.value)}
                  placeholder="Mövzu *"
                  className="uyol-input w-full px-3 py-2 font-semibold"
                  required
                />
                <textarea
                  value={compBody}
                  onChange={(e) => setCompBody(e.target.value)}
                  rows={8}
                  placeholder="Məktubunuzu yazın..."
                  className="uyol-input w-full px-3 py-2"
                  required
                />
                {/* Schedule Date & Time Toggle */}
                <div className="rounded-[10px] border border-[#E2E2EC] bg-[#F7F7FB] p-3 space-y-2">
                  <label className="inline-flex items-center gap-2 text-[12px] font-semibold text-[#1E1E1E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={compScheduleEnabled}
                      onChange={(e) => setCompScheduleEnabled(e.target.checked)}
                    />
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>İndi yox, qoyulmuş tarixdə və saatda göndər (Kalendar)</span>
                  </label>
                  {compScheduleEnabled && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="block text-[10.5px] font-semibold text-[#555555] mb-1">Tarix *</label>
                        <input
                          type="date"
                          value={compScheduleDate}
                          onChange={(e) => setCompScheduleDate(e.target.value)}
                          required={compScheduleEnabled}
                          className="uyol-input w-full px-2.5 py-1.5 text-[12px] bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-semibold text-[#555555] mb-1">
                          Saat (Bakı · UTC+4) *
                        </label>
                        <input
                          type="time"
                          value={compScheduleTime}
                          onChange={(e) => setCompScheduleTime(e.target.value)}
                          required={compScheduleEnabled}
                          className="uyol-input w-full px-2.5 py-1.5 text-[12px] font-mono bg-white"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {!compScheduleEnabled ? (
                    <label className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] inline-flex items-center gap-1.5 cursor-pointer">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>
                        {compFiles.length > 0 ? `${compFiles.length} fayl əlavə edildi` : "Fayl əlavə et (CMR, PDF...)"}
                      </span>
                      <input
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(e) => setCompFiles(Array.from(e.target.files || []))}
                      />
                    </label>
                  ) : (
                    <span className="text-[11px] text-[#555555]">
                      Məktub seçilmiş tarixdə avtomatik göndəriləcək.
                    </span>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveDraft}
                      className="uyol-btn-secondary px-3.5 py-2 text-[12px] cursor-pointer"
                    >
                      Qaralama Saxla
                    </button>
                    <button
                      type="submit"
                      disabled={sending}
                      className="uyol-btn-primary px-5 py-2 text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {compScheduleEnabled ? (
                        <>
                          <CalendarClock className="w-3.5 h-3.5" /> {sending ? "Planlanır..." : "Tarixə Planla"}
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" /> {sending ? "Göndərilir..." : "Göndər"}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ==========================================================================
  // TAB 1B: SCHEDULED & AUTOMATED CALENDAR EMAILS
  // ==========================================================================
  if (activeTab === "scheduled") {
    return (
      <EmailScheduledPanel
        templates={templates}
        mailboxEmail={mailbox?.email_address || currentUser?.email || ""}
        connected={connected}
        onNotify={onNotify}
      />
    );
  }

  // ==========================================================================
  // TAB 2: TEMPLATES & SIGNATURE SETTINGS
  // ==========================================================================
  if (activeTab === "templates") {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={handleSaveSignature} className="uyol-card p-5 space-y-3 text-[12.5px]">
          <h3 className="text-[15px] font-bold text-[#1E1E1E] flex items-center gap-1.5">
            <Settings className="w-4 h-4" /> Şəxsi E-mail İmza &amp; Görünən Ad
          </h3>
          <div>
            <label className="block text-[11.5px] font-semibold mb-1">Göndərən Adı (Display Name)</label>
            <input
              value={displayNameDraft}
              onChange={(e) => setDisplayNameDraft(e.target.value)}
              className="uyol-input w-full px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-[11.5px] font-semibold mb-1">E-mail İmzası (HTML / Mətn)</label>
            <textarea
              value={sigDraft}
              onChange={(e) => setSigDraft(e.target.value)}
              rows={5}
              placeholder="Hörmətlə, Kamran Vəliyev — UYOL Logistics | +994 50 ..."
              className="uyol-input w-full px-3 py-2"
            />
          </div>
          <button type="submit" className="uyol-btn-primary px-4 py-2 text-[12.5px] cursor-pointer">
            İmzanı Yadda Saxla
          </button>
        </form>

        <form onSubmit={handleCreateTemplate} className="uyol-card p-5 space-y-3 text-[12.5px]">
          <h3 className="text-[15px] font-bold text-[#1E1E1E] flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> Yeni Lojistika E-mail Şablonu
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={newTplName}
              onChange={(e) => setNewTplName(e.target.value)}
              placeholder="Şablon adı *"
              className="uyol-input px-3 py-2"
              required
            />
            <input
              value={newTplCat}
              onChange={(e) => setNewTplCat(e.target.value)}
              placeholder="Kateqoriya"
              className="uyol-input px-3 py-2"
            />
          </div>
          <input
            value={newTplSubj}
            onChange={(e) => setNewTplSubj(e.target.value)}
            placeholder="Mövzu *"
            className="uyol-input w-full px-3 py-2"
            required
          />
          <textarea
            value={newTplBody}
            onChange={(e) => setNewTplBody(e.target.value)}
            rows={4}
            placeholder="Şablon mətni..."
            className="uyol-input w-full px-3 py-2"
          />
          <button type="submit" className="uyol-btn-primary px-4 py-2 text-[12.5px] cursor-pointer">
            Şablonu Əlavə Et
          </button>
        </form>

        <div className="lg:col-span-2 uyol-card overflow-hidden">
          <div className="px-4 py-3 bg-[#1E1E1E] text-[#F2F2F2] text-[13px] font-semibold flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#DDF32C]" /> Mövcud E-mail Şablonları ({templates.length})
          </div>
          <div className="divide-y divide-[#ECECF2]">
            {templates.map((t) => (
              <div key={t.id} className="p-4 flex items-start justify-between gap-3 text-[12px]">
                <div>
                  <div className="font-bold text-[#1E1E1E]">
                    <span className="px-2 py-0.5 rounded bg-[#DDF32C] text-[#1E1E1E] text-[10px] font-bold mr-2">
                      {t.category}
                    </span>
                    {t.name}
                  </div>
                  <div className="text-[#555555] mt-1">
                    <b>Mövzu:</b> {t.subject}
                  </div>
                  <pre className="mt-1 whitespace-pre-wrap font-sans text-[11.5px] text-[#666666]">{t.body_text}</pre>
                </div>
                <button
                  onClick={async () => {
                    await apiFetch(`/api/v1/email/templates/${t.id}`, { method: "DELETE" });
                    loadMailboxMeta();
                    onNotify("Şablon silindi.");
                  }}
                  className="p-1.5 rounded bg-red-50 text-red-700 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // TAB 3: DOMAINS (@uyol.app + @sirket.az) & ADMIN MAILBOX PROVISIONING
  // ==========================================================================
  return (
    <div className="space-y-4">
      <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold text-[#DDF32C] uppercase flex items-center gap-1.5">
            <Globe2 className="w-4 h-4" /> MAİL DOMENLƏRİ &amp; POÇT QUTUSU SİNXRONİZASİYASI
          </div>
          <h2 className="text-[19px] font-bold text-white mt-0.5">
            @uyol.app + Şirkət Domenləri (@sirket.az) və Poçt Qutuları
          </h2>
          <p className="text-[12px] text-[#CCCCCC] mt-0.5">
            Aktiv provisioner rejimi: <b className="text-[#DDF32C]">{provisionerType}</b> · Server:{" "}
            <b className="font-mono">mail.uyol.app</b> (IMAP 993 / SMTP 587).
          </p>
        </div>
        {isOwnerOrSuper && (
          <form onSubmit={handleAddDomain} className="flex items-center gap-2">
            <input
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              placeholder="sirket.az (xüsusi domen)"
              className="px-3 py-2 rounded-[10px] bg-white text-[#1E1E1E] text-[12.5px] font-mono w-[220px]"
              required
            />
            <button type="submit" className="uyol-btn-primary px-4 py-2 text-[12.5px] cursor-pointer">
              + Domen Əlavə Et
            </button>
          </form>
        )}
      </div>

      {/* Domains & DNS Records */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {domains.map((d) => (
          <div key={d.id} className="uyol-card p-4 space-y-3 text-[12px]">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[15px] font-bold text-[#1E1E1E] font-mono">@{d.domain}</div>
                <div className="text-[11px] text-[#555555]">{d.company_name}</div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                  d.status === "active" ? "bg-emerald-100 text-emerald-900" : "bg-[#DDF32C] text-[#1E1E1E]"
                }`}
              >
                {d.is_platform_default ? "Əsas Platforma Domeni ✓" : d.status === "active" ? "Aktiv ✓" : "DNS Gözləyir"}
              </span>
            </div>
            <div className="space-y-1.5 bg-[#F7F7FB] p-3 rounded-[10px] border border-[#ECECF2]">
              <div className="text-[11px] font-bold text-[#333333]">Tələb olunan DNS Qeydləri ({d.domain}):</div>
              {(d.dns_records || []).map((rec: any, i: number) => (
                <div key={i} className="flex items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="truncate">
                    <b>{rec.type}</b> ({rec.name}): {rec.value}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(rec.value)}
                    className="p-1 rounded bg-white border border-[#E2E2EA] cursor-pointer shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Company Mailboxes Table (Owner / Super Admin) */}
      {isOwnerOrSuper && (
        <div className="uyol-card overflow-x-auto">
          <div className="px-4 py-3 border-b border-[#ECECF2] font-semibold text-[13px] text-[#1E1E1E]">
            ERP Hesablarına Bağlı Poçt Qutuları ({companyMailboxes.length})
          </div>
          <table className="w-full text-left text-[12px]">
            <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
              <tr>
                <th className="px-4 py-2.5">İstifadəçi / E-poçt</th>
                <th className="px-4 py-2.5">Rol / Şirkət</th>
                <th className="px-4 py-2.5">Şifrə Sinxronu</th>
                <th className="px-4 py-2.5">Provision Statusu</th>
                <th className="px-4 py-2.5 text-right">Əməliyyat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECECF2]">
              {companyMailboxes.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-2.5">
                    <div className="font-semibold text-[#1E1E1E]">{b.display_name}</div>
                    <div className="text-[11px] font-mono text-[#555555]">{b.email_address}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div>{b.company_name}</div>
                    <div className="text-[11px] text-[#555555]">{b.role_code}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    {b.has_credentials ? (
                      <span className="inline-flex items-center gap-1 text-emerald-800 font-semibold text-[11px]">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Sinxron ✓
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-amber-800 font-semibold text-[11px]">
                        <ShieldAlert className="w-3.5 h-3.5" /> Şifrə gözləyir
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="text-[11px] font-semibold text-[#1E1E1E]">{b.provision_status}</div>
                    <div className="text-[10.5px] text-[#666666] max-w-xs truncate">{b.provision_message}</div>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      onClick={() => handleRetryProvision(b.id)}
                      className="uyol-btn-secondary px-2.5 py-1 text-[11px] cursor-pointer"
                    >
                      Sinxron Et
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Provision & Send Logs */}
      {isOwnerOrSuper && provisionLogs.length > 0 && (
        <div className="uyol-card overflow-x-auto">
          <div className="px-4 py-3 border-b border-[#ECECF2] font-semibold text-[13px] text-[#1E1E1E]">
            Son E-mail &amp; Sinxronizasiya Jurnalı ({provisionLogs.length})
          </div>
          <table className="w-full text-left text-[11.5px]">
            <thead className="bg-[#F2F2F7] text-[#333333]">
              <tr>
                <th className="px-4 py-2">Tarix</th>
                <th className="px-4 py-2">Əməliyyat</th>
                <th className="px-4 py-2">Hədəf</th>
                <th className="px-4 py-2">Detal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECECF2]">
              {provisionLogs.slice(0, 15).map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2 font-mono text-[#555555]">{fmtDate(l.created_at)}</td>
                  <td className="px-4 py-2 font-semibold">{l.action}</td>
                  <td className="px-4 py-2 font-mono">{l.target_email}</td>
                  <td className="px-4 py-2 text-[#555555]">{l.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
