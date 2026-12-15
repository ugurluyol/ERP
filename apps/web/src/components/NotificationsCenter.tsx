"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Info,
  KeyRound,
  Mail,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { apiFetch } from "@/lib/api";

export function triggerNotificationsRefresh() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("uyol:notifications-refresh"));
  }
}

function formatDateTime(iso?: string | null) {
  if (!iso) return "";
  return String(iso).slice(0, 16).replace("T", " ");
}

function severityBadge(sev: string, actionStatus?: string) {
  if (actionStatus === "pending" || sev === "action_required") {
    return {
      bg: "bg-[#DDF32C] text-[#1E1E1E]",
      icon: KeyRound,
      label: "Təsdiq gözləyir",
    };
  }
  if (actionStatus === "approved" || sev === "success") {
    return {
      bg: "bg-emerald-100 text-emerald-900",
      icon: CheckCircle2,
      label: actionStatus === "approved" ? "Təsdiqləndi" : "Uğurlu",
    };
  }
  if (actionStatus === "rejected" || sev === "danger") {
    return {
      bg: "bg-red-100 text-red-900",
      icon: XCircle,
      label: actionStatus === "rejected" ? "Rədd edildi" : "Xəbərdarlıq",
    };
  }
  if (sev === "warning") {
    return {
      bg: "bg-amber-100 text-amber-900",
      icon: AlertTriangle,
      label: "Diqqət",
    };
  }
  return {
    bg: "bg-[#EFEFF5] text-[#1E1E1E]",
    icon: Info,
    label: "Məlumat",
  };
}

// ============================================================================
// 1. HEADER BELL DROPDOWN (Always visible in top bar across all 8 services)
// ============================================================================
export function NotificationsBell({
  onOpenAll,
  onNotify,
}: {
  onOpenAll: () => void;
  onNotify: (msg: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const loadCounts = useCallback(async () => {
    try {
      const res = await apiFetch<any>("/api/v1/notifications/unread-count");
      setUnreadCount(res.unread_count || 0);
      setPendingApprovals(res.pending_approvals_count || 0);
    } catch {
      // ignore if offline
    }
  }, []);

  const loadDropdown = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>("/api/v1/notifications?limit=12");
      setItems(res.notifications || []);
      setUnreadCount(res.unread_count || 0);
      setPendingApprovals(res.pending_approvals_count || 0);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCounts();
    const timer = setInterval(loadCounts, 12000);
    const onRefresh = () => {
      loadCounts();
      if (open) loadDropdown();
    };
    window.addEventListener("uyol:notifications-refresh", onRefresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("uyol:notifications-refresh", onRefresh);
    };
  }, [loadCounts, loadDropdown, open]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [open]);

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (next) loadDropdown();
  };

  const handleMarkRead = async (id: string) => {
    try {
      await apiFetch(`/api/v1/notifications/${id}/read`, { method: "POST" });
      await loadDropdown();
      triggerNotificationsRefresh();
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiFetch("/api/v1/notifications/read-all", { method: "POST" });
      await loadDropdown();
      triggerNotificationsRefresh();
    } catch {
      // ignore
    }
  };

  const handleApproveReset = async (n: any) => {
    setBusyId(n.id);
    try {
      const res = await apiFetch<any>(`/api/v1/auth/password-reset-requests/${n.action_entity_id}/approve`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      onNotify(`İcazə verildi! Şifrə yeniləmə linki əməkdaşın şəxsi e-poçtuna (${res.email_sent_to}) göndərildi.`);
      await loadDropdown();
      triggerNotificationsRefresh();
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectReset = async (n: any) => {
    setBusyId(n.id);
    try {
      await apiFetch(`/api/v1/auth/password-reset-requests/${n.action_entity_id}/reject`, {
        method: "POST",
        body: JSON.stringify({ decision_note: "Sahibkar tərəfindən rədd edildi." }),
      });
      onNotify("Şifrə yeniləmə tələbi rədd edildi.");
      await loadDropdown();
      triggerNotificationsRefresh();
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={toggleOpen}
        className={`relative p-2 rounded-[10px] border transition-colors cursor-pointer ${
          pendingApprovals > 0
            ? "bg-[#DDF32C] border-[#1E1E1E] text-[#1E1E1E]"
            : "bg-[#F2F2F7] hover:bg-[#E6E6EE] border-[#E2E2EA] text-[#1E1E1E]"
        }`}
        title={pendingApprovals > 0 ? `${pendingApprovals} təsdiq gözləyən bildiriş var` : "Bildirişlər"}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[380px] sm:w-[430px] max-w-[92vw] bg-[#FCFCFC] rounded-[14px] border border-[#DFDFE8] shadow-xl z-50 overflow-hidden">
          <div className="px-4 py-3 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#DDF32C]" />
              <span className="text-[13px] font-semibold">Bildirişlər</span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10px] font-bold">
                  {unreadCount} yeni
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-[11px] text-[#DDF32C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" /> Hamısını oxu
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} className="text-[#CCCCCC] hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="max-h-[420px] overflow-y-auto divide-y divide-[#ECECF2]">
            {loading && items.length === 0 ? (
              <div className="p-6 text-center text-[12px] text-[#666666]">Yüklənir...</div>
            ) : items.length === 0 ? (
              <div className="p-6 text-center text-[12px] text-[#666666]">Hazırda bildiriş yoxdur.</div>
            ) : (
              items.map((n) => {
                const badge = severityBadge(n.severity, n.action_status);
                const BadgeIcon = badge.icon;
                const isPendingApproval = n.action_type === "approve_password_reset" && n.action_status === "pending";
                return (
                  <div
                    key={n.id}
                    className={`p-3.5 text-[12px] transition-colors ${
                      !n.is_read ? "bg-[#F8FAF0]" : "bg-[#FCFCFC]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 shrink-0 ${badge.bg}`}>
                          <BadgeIcon className="w-3 h-3" /> {badge.label}
                        </span>
                        {!n.is_read && <span className="w-2 h-2 rounded-full bg-[#1E1E1E] shrink-0" />}
                      </div>
                      <span className="text-[10px] font-mono text-[#777777] shrink-0">{formatDateTime(n.created_at)}</span>
                    </div>

                    <div className="font-semibold text-[#1E1E1E] mt-1.5">{n.title}</div>
                    <p className="text-[11.5px] text-[#4A4A4A] mt-0.5 leading-relaxed">{n.message}</p>

                    {isPendingApproval && (
                      <div className="mt-2.5 p-2.5 rounded-[10px] bg-white border border-[#E2E2EA] space-y-2">
                        <div className="text-[11px] text-[#333333]">
                          Şəxsi e-poçt ünvanı:{" "}
                          <b className="font-mono text-[#1E1E1E]">{n.metadata?.target_personal_email || n.actor_email}</b>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyId === n.id}
                            onClick={() => handleApproveReset(n)}
                            className="uyol-btn-primary px-3 py-1.5 text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" /> İcazə ver &amp; Mail Göndər
                          </button>
                          <button
                            type="button"
                            disabled={busyId === n.id}
                            onClick={() => handleRejectReset(n)}
                            className="px-2.5 py-1.5 rounded-[8px] bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Rədd et
                          </button>
                        </div>
                      </div>
                    )}

                    {n.action_type === "link" && n.action_url && (
                      <a
                        href={n.action_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-[7px] bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-semibold"
                      >
                        <ExternalLink className="w-3 h-3" /> Şifrə Yeniləmə Linkini Aç
                      </a>
                    )}

                    {!n.is_read && !isPendingApproval && (
                      <button
                        type="button"
                        onClick={() => handleMarkRead(n.id)}
                        className="mt-1.5 text-[10.5px] font-semibold text-[#555555] hover:text-[#1E1E1E] cursor-pointer"
                      >
                        Oxunmuş kimi işarələ ✓
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="px-4 py-2.5 bg-[#F2F2F7] border-t border-[#E6E6E6] flex items-center justify-between">
            <span className="text-[11px] text-[#555555]">
              {pendingApprovals > 0 ? `${pendingApprovals} təsdiq gözləyir` : "Canlı sinxronizasiya"}
            </span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenAll();
              }}
              className="text-[11.5px] font-bold text-[#1E1E1E] hover:underline cursor-pointer"
            >
              Bütün Bildirişlərə Bax →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 2. FULL NOTIFICATIONS & PASSWORD APPROVAL WORKSPACE
// ============================================================================
export function NotificationsPageView({
  currentUser,
  onNotify,
}: {
  currentUser: any;
  onNotify: (msg: string) => void;
}) {
  const isOwnerOrAdmin = Boolean(
    currentUser?.role_code === "super_admin" ||
      currentUser?.role_code === "owner" ||
      currentUser?.permissions?.can_manage_employees
  );

  const [filter, setFilter] = useState<"all" | "unread" | "pending" | "password_reset" | "system">("all");
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [resetRequests, setResetRequests] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [emailOverrides, setEmailOverrides] = useState<Record<string, string>>({});
  const [latestResetSent, setLatestResetSent] = useState<{ name: string; email: string; url: string } | null>(null);
  const [busyReqId, setBusyReqId] = useState<string | null>(null);

  // Broadcast form (Owner / Super Admin)
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [bTitle, setBTitle] = useState("");
  const [bMsg, setBMsg] = useState("");
  const [bSeverity, setBSeverity] = useState("info");
  const [bRecipient, setBRecipient] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ limit: "100" });
      if (filter === "unread") qs.set("unread_only", "true");
      if (filter === "pending") qs.set("action_only", "true");
      if (filter === "password_reset" || filter === "system") qs.set("category", filter);

      const [notifRes, reqRes] = await Promise.all([
        apiFetch<any>(`/api/v1/notifications?${qs.toString()}`),
        apiFetch<any>("/api/v1/auth/password-reset-requests"),
      ]);
      setNotifications(notifRes.notifications || []);
      setUnreadCount(notifRes.unread_count || 0);
      setPendingCount(notifRes.pending_approvals_count || 0);
      setResetRequests(reqRes.requests || []);

      if (isOwnerOrAdmin) {
        const accRes = await apiFetch<any>("/api/v1/auth/accounts");
        setAccounts(accRes.accounts || []);
      }
    } catch (e: any) {
      onNotify(`Bildirişlər yüklənmədi: ${e?.message}`);
    }
  }, [filter, isOwnerOrAdmin, onNotify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      onNotify("Link kopyalandı!");
    } catch {
      onNotify(url);
    }
  };

  const handleApprove = async (reqId: string, requesterName: string, defaultEmail: string) => {
    setBusyReqId(reqId);
    try {
      const targetEmail = (emailOverrides[reqId] ?? defaultEmail).trim();
      const res = await apiFetch<any>(`/api/v1/auth/password-reset-requests/${reqId}/approve`, {
        method: "POST",
        body: JSON.stringify({ target_email: targetEmail }),
      });
      setLatestResetSent({
        name: requesterName,
        email: res.email_sent_to,
        url: res.reset_url,
      });
      onNotify(`İcazə verildi! Şifrə yeniləmə linki ${res.email_sent_to} ünvanına göndərildi.`);
      await loadAll();
      triggerNotificationsRefresh();
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    } finally {
      setBusyReqId(null);
    }
  };

  const handleReject = async (reqId: string) => {
    setBusyReqId(reqId);
    try {
      await apiFetch(`/api/v1/auth/password-reset-requests/${reqId}/reject`, {
        method: "POST",
        body: JSON.stringify({ decision_note: "Sahibkar tərəfindən rədd edildi." }),
      });
      onNotify("Şifrə yeniləmə sorğusu rədd edildi.");
      await loadAll();
      triggerNotificationsRefresh();
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    } finally {
      setBusyReqId(null);
    }
  };

  const handleMarkRead = async (id: string) => {
    await apiFetch(`/api/v1/notifications/${id}/read`, { method: "POST" });
    await loadAll();
    triggerNotificationsRefresh();
  };

  const handleMarkAllRead = async () => {
    await apiFetch("/api/v1/notifications/read-all", { method: "POST" });
    await loadAll();
    triggerNotificationsRefresh();
    onNotify("Bütün bildirişlər oxunmuş kimi işarələndi.");
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/v1/notifications/${id}`, { method: "DELETE" });
      await loadAll();
      triggerNotificationsRefresh();
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<any>("/api/v1/notifications/broadcast", {
        method: "POST",
        body: JSON.stringify({
          title: bTitle,
          message: bMsg,
          severity: bSeverity,
          category: "system",
          recipient_user_id: bRecipient || null,
        }),
      });
      setBTitle("");
      setBMsg("");
      setBRecipient("");
      setShowBroadcast(false);
      onNotify(`Bildiriş ${res.sent_count} istifadəçiyə göndərildi!`);
      await loadAll();
      triggerNotificationsRefresh();
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const pendingRequests = resetRequests.filter((r) => r.status === "pending");

  return (
    <div className="space-y-4">
      {/* Banner */}
      <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#DDF32C] uppercase">
            <Bell className="w-4 h-4" /> PLATFORMA BİLDİRİŞ MƏRKƏZİ &amp; TƏSDİQ AXINI
          </div>
          <h2 className="text-[20px] font-bold text-white mt-0.5">Bildirişlər və Şifrə Yeniləmə Təsdiqləri</h2>
          <p className="text-[12px] text-[#CCCCCC] mt-0.5">
            Əməkdaş şifrə yeniləməyə basdıqda burada Sahibkara təsdiq bildirişi gəlir; icazə verildikdən sonra link əməkdaşın şəxsi e-poçtuna göndərilir.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOwnerOrAdmin && (
            <button
              onClick={() => setShowBroadcast((v) => !v)}
              className="uyol-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" /> + Yeni Bildiriş / Elan Göndər
            </button>
          )}
          {unreadCount > 0 && (
            <button
              onClick={handleMarkAllRead}
              className="bg-white/10 hover:bg-white/20 text-white px-3.5 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5 text-[#DDF32C]" /> Hamısını Oxu
            </button>
          )}
          <button
            onClick={loadAll}
            className="bg-white/10 hover:bg-white/20 text-white p-2 rounded-[10px] cursor-pointer"
            title="Yenilə"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="uyol-card p-4">
          <div className="text-[11px] text-[#555555]">Ümumi Bildirişlər</div>
          <div className="text-[22px] font-bold text-[#1E1E1E] mt-1">{notifications.length}</div>
        </div>
        <div className="uyol-card p-4">
          <div className="text-[11px] text-[#555555]">Oxunmamış</div>
          <div className="text-[22px] font-bold text-[#1E1E1E] mt-1">{unreadCount}</div>
        </div>
        <div className={`uyol-card p-4 ${pendingCount > 0 ? "border-2 border-[#1E1E1E] bg-[#DDF32C]/20" : ""}`}>
          <div className="text-[11px] font-semibold text-[#1E1E1E]">Təsdiq Gözləyən Şifrə Sorğusu</div>
          <div className="text-[22px] font-bold text-[#1E1E1E] mt-1">{pendingCount}</div>
        </div>
        <div className="uyol-card p-4">
          <div className="text-[11px] text-[#555555]">Cəmi Şifrə Sorğuları</div>
          <div className="text-[22px] font-bold text-[#1E1E1E] mt-1">{resetRequests.length}</div>
        </div>
      </div>

      {/* Latest Approved Reset Link Banner (for instant local test) */}
      {latestResetSent && (
        <div className="p-4 rounded-[12px] bg-[#DDF32C]/25 border-2 border-[#1E1E1E] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="text-[12.5px] font-bold text-[#1E1E1E] flex items-center gap-1.5">
              <Mail className="w-4 h-4" /> Təsdiqləndi — Şifrə Yeniləmə Linki Şəxsi Mailə Göndərildi: {latestResetSent.name} ({latestResetSent.email})
            </div>
            <div className="text-[11.5px] font-mono text-[#333333] truncate max-w-2xl">{latestResetSent.url}</div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button onClick={() => copyLink(latestResetSent.url)} className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] inline-flex items-center gap-1 cursor-pointer">
              <Copy className="w-3.5 h-3.5" /> Kopyala
            </button>
            <a
              href={latestResetSent.url}
              target="_blank"
              rel="noreferrer"
              className="bg-[#1E1E1E] text-[#DDF32C] px-3 py-1.5 rounded-[8px] text-[11.5px] font-semibold inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Linki Aç
            </a>
            <button onClick={() => setLatestResetSent(null)} className="p-1 text-[#1E1E1E] cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Broadcast Form */}
      {showBroadcast && isOwnerOrAdmin && (
        <form onSubmit={handleBroadcast} className="uyol-card p-4 space-y-3 text-[12.5px]">
          <div className="font-semibold text-[#1E1E1E] flex items-center justify-between">
            <span>Komandaya Bildiriş / Elan Göndər</span>
            <button type="button" onClick={() => setShowBroadcast(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <input value={bTitle} onChange={(e) => setBTitle(e.target.value)} placeholder="Başlıq *" className="uyol-input px-3 py-2" required />
            <select value={bRecipient} onChange={(e) => setBRecipient(e.target.value)} className="uyol-input px-3 py-2">
              <option value="">Bütün Şirkət Əməkdaşlarına</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.full_name} ({a.email})
                </option>
              ))}
            </select>
            <select value={bSeverity} onChange={(e) => setBSeverity(e.target.value)} className="uyol-input px-3 py-2">
              <option value="info">Məlumat (Info)</option>
              <option value="warning">Diqqət (Warning)</option>
              <option value="success">Uğurlu (Success)</option>
              <option value="danger">Təcili (Urgent)</option>
            </select>
          </div>
          <textarea
            value={bMsg}
            onChange={(e) => setBMsg(e.target.value)}
            placeholder="Bildiriş mətni..."
            rows={2}
            className="uyol-input w-full px-3 py-2"
            required
          />
          <button type="submit" className="uyol-btn-primary px-4 py-2 text-[12px] cursor-pointer">
            Bildirişi Göndər
          </button>
        </form>
      )}

      {/* Owner Approval Queue for Pending Password Resets */}
      {isOwnerOrAdmin && pendingRequests.length > 0 && (
        <div className="uyol-card border-2 border-[#1E1E1E] overflow-hidden">
          <div className="px-4 py-3 bg-[#DDF32C] text-[#1E1E1E] flex items-center justify-between">
            <div className="font-bold text-[13px] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4" /> Sahibkar Təsdiqi Gözləyən Şifrə Yeniləmə Sorğuları ({pendingRequests.length})
            </div>
            <span className="text-[11px] font-semibold">İcazə verdikdə link əməkdaşın şəxsi mailinə gedəcək</span>
          </div>
          <div className="divide-y divide-[#ECECF2]">
            {pendingRequests.map((req) => (
              <div key={req.id} className="p-4 flex flex-wrap items-center justify-between gap-4 text-[12.5px]">
                <div className="space-y-1 min-w-[240px]">
                  <div className="font-bold text-[#1E1E1E]">
                    {req.requester_name}{" "}
                    <span className="text-[11px] font-normal text-[#555555]">({req.requester_email} · {req.requester_role})</span>
                  </div>
                  <div className="text-[11.5px] text-[#555555] flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5" /> {formatDateTime(req.created_at)} · Mənbə:{" "}
                    <b>{req.source === "login_page" ? "Giriş Səhifəsi" : "Mənim Hesabım"}</b>
                  </div>
                  {req.reason && <div className="text-[11.5px] text-[#333333] italic">Qeyd: «{req.reason}»</div>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-col">
                    <label className="text-[10px] font-semibold text-[#555555] mb-0.5">Göndəriləcək Şəxsi E-poçt:</label>
                    <input
                      type="email"
                      value={emailOverrides[req.id] ?? req.target_personal_email}
                      onChange={(e) => setEmailOverrides((p) => ({ ...p, [req.id]: e.target.value }))}
                      className="uyol-input px-2.5 py-1.5 text-[12px] font-mono w-[250px]"
                    />
                  </div>
                  <button
                    disabled={busyReqId === req.id}
                    onClick={() => handleApprove(req.id, req.requester_name, req.target_personal_email)}
                    className="uyol-btn-primary px-3.5 py-2 text-[12px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 mt-3.5"
                  >
                    <Check className="w-4 h-4" /> İcazə ver &amp; Mail Göndər
                  </button>
                  <button
                    disabled={busyReqId === req.id}
                    onClick={() => handleReject(req.id)}
                    className="px-3 py-2 rounded-[10px] bg-red-50 hover:bg-red-100 text-red-700 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 mt-3.5"
                  >
                    <XCircle className="w-4 h-4" /> Rədd et
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: "all", label: "Hamısı" },
          { id: "unread", label: `Oxunmamış (${unreadCount})` },
          { id: "pending", label: `Təsdiq Gözləyən (${pendingCount})` },
          { id: "password_reset", label: "Şifrə & Təhlükəsizlik" },
          { id: "system", label: "Sistem & Elanlar" },
        ].map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id as any)}
            className={`px-3.5 py-1.5 rounded-full text-[12px] font-semibold cursor-pointer ${
              filter === f.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#FCFCFC] border border-[#E2E2EA] text-[#333333]"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Notifications List */}
      <div className="uyol-card divide-y divide-[#ECECF2]">
        {notifications.length === 0 ? (
          <div className="p-8 text-center text-[13px] text-[#666666]">Seçilmiş filtr üzrə bildiriş tapılmadı.</div>
        ) : (
          notifications.map((n) => {
            const badge = severityBadge(n.severity, n.action_status);
            const BadgeIcon = badge.icon;
            const isPendingApproval = n.action_type === "approve_password_reset" && n.action_status === "pending";
            return (
              <div
                key={n.id}
                className={`p-4 flex flex-wrap items-start justify-between gap-3 ${
                  !n.is_read ? "bg-[#F8FAF0]" : "bg-[#FCFCFC]"
                }`}
              >
                <div className="space-y-1 flex-1 min-w-[260px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1 ${badge.bg}`}>
                      <BadgeIcon className="w-3 h-3" /> {badge.label}
                    </span>
                    <span className="text-[11px] font-mono text-[#666666]">{formatDateTime(n.created_at)}</span>
                    <span className="text-[11px] text-[#555555]">· {n.actor_name}</span>
                    {!n.is_read && (
                      <span className="px-1.5 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] text-[9.5px] font-bold">YENİ</span>
                    )}
                  </div>
                  <div className="text-[13.5px] font-bold text-[#1E1E1E]">{n.title}</div>
                  <p className="text-[12.5px] text-[#444444] leading-relaxed">{n.message}</p>

                  {isPendingApproval && (
                    <div className="pt-2 flex flex-wrap items-center gap-2">
                      <button
                        disabled={busyReqId === n.action_entity_id}
                        onClick={() =>
                          handleApprove(
                            n.action_entity_id,
                            n.metadata?.requester_name || n.actor_name,
                            n.metadata?.target_personal_email || n.actor_email
                          )
                        }
                        className="uyol-btn-primary px-3.5 py-1.5 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" /> İcazə ver &amp; Şəxsi Mailə Göndər ({n.metadata?.target_personal_email})
                      </button>
                      <button
                        disabled={busyReqId === n.action_entity_id}
                        onClick={() => handleReject(n.action_entity_id)}
                        className="px-3 py-1.5 rounded-[8px] bg-red-50 hover:bg-red-100 text-red-700 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Rədd et
                      </button>
                    </div>
                  )}

                  {n.action_type === "link" && n.action_url && (
                    <div className="pt-1.5 flex items-center gap-2">
                      <a
                        href={n.action_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[8px] bg-[#1E1E1E] text-[#DDF32C] text-[11.5px] font-semibold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Şifrə Yeniləmə Linkini Aç
                      </a>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!n.is_read && (
                    <button
                      onClick={() => handleMarkRead(n.id)}
                      className="uyol-btn-secondary px-2.5 py-1.5 text-[11px] cursor-pointer"
                    >
                      Oxundu ✓
                    </button>
                  )}
                  {!isPendingApproval && (
                    <button
                      onClick={() => handleDelete(n.id)}
                      className="p-1.5 rounded-[8px] bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer"
                      title="Bildirişi sil"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Password Reset Requests History Table */}
      {resetRequests.length > 0 && (
        <div className="uyol-card overflow-x-auto">
          <div className="px-4 py-3 border-b border-[#ECECF2] font-semibold text-[13px] text-[#1E1E1E]">
            Şifrə Yeniləmə Sorğuları Tarixçəsi ({resetRequests.length})
          </div>
          <table className="w-full text-left text-[12px]">
            <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
              <tr>
                <th className="px-4 py-2.5">Əməkdaş</th>
                <th className="px-4 py-2.5">Şəxsi E-poçt (Hədəf)</th>
                <th className="px-4 py-2.5">Mənbə</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Təsdiq / Qərar</th>
                <th className="px-4 py-2.5">Tarix</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECECF2]">
              {resetRequests.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5">
                    <div className="font-semibold text-[#1E1E1E]">{r.requester_name}</div>
                    <div className="text-[11px] font-mono text-[#555555]">{r.requester_email}</div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[#1E1E1E]">{r.email_sent_to || r.target_personal_email}</td>
                  <td className="px-4 py-2.5">{r.source === "login_page" ? "Giriş Səhifəsi" : "Mənim Hesabım"}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                        r.status === "pending"
                          ? "bg-[#DDF32C] text-[#1E1E1E]"
                          : r.status === "approved" || r.status === "completed"
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-red-100 text-red-800"
                      }`}
                    >
                      {r.status === "pending"
                        ? "Sahibkar təsdiqi gözləyir"
                        : r.status === "approved"
                          ? "Təsdiqləndi (Mail göndərildi)"
                          : r.status === "completed"
                            ? "Şifrə yeniləndi ✓"
                            : "Rədd edildi"}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-[11.5px] text-[#555555]">
                    {r.approver_name ? `${r.approver_name}${r.decision_note ? ` — ${r.decision_note}` : ""}` : "—"}
                  </td>
                  <td className="px-4 py-2.5 text-[11px] font-mono text-[#555555]">{formatDateTime(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
