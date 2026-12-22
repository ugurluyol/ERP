"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Building2,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Shield,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { triggerNotificationsRefresh } from "@/components/NotificationsCenter";
import { SecurityMfaPanel } from "@/admin/SecurityMfaPanel";

export function AccountManagementView({
  currentUser,
  onUserUpdated,
  onLogout,
  onNotify,
}: {
  currentUser: any;
  onUserUpdated: () => void;
  onLogout: () => void;
  onNotify: (msg: string) => void;
}) {
  const canManageOwners = Boolean(currentUser?.permissions?.can_manage_owners || currentUser?.role_code === "super_admin");
  const canManageEmployees = Boolean(
    currentUser?.permissions?.can_manage_employees ||
      currentUser?.role_code === "super_admin" ||
      currentUser?.role_code === "owner"
  );

  const [tab, setTab] = useState<"accounts" | "roles" | "outbox" | "profile">(
    canManageEmployees ? "accounts" : "profile"
  );
  const [accounts, setAccounts] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [allServices, setAllServices] = useState<any[]>([]);
  const [outbox, setOutbox] = useState<any[]>([]);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [sessions, setSessions] = useState<any[]>([]);
  const [onlyMyCreated, setOnlyMyCreated] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);
  const [latestInvite, setLatestInvite] = useState<{ name: string; email: string; url: string; role: string } | null>(null);

  // Create Owner Modal (Super Admin ONLY)
  const [showCreateOwner, setShowCreateOwner] = useState(false);
  const [ownerCompany, setOwnerCompany] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPersonalEmail, setOwnerPersonalEmail] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("+994 ");

  // Create Employee Modal (Owner & Super Admin)
  const [showCreateEmp, setShowCreateEmp] = useState(false);
  const [empName, setEmpName] = useState("");
  const [empEmail, setEmpEmail] = useState("");
  const [empPersonalEmail, setEmpPersonalEmail] = useState("");
  const [empPhone, setEmpPhone] = useState("+994 ");
  const [empDept, setEmpDept] = useState("Əməliyyat");
  const [empPos, setEmpPos] = useState("");
  const [empRole, setEmpRole] = useState("dispatcher");
  const [empInitialPw, setEmpInitialPw] = useState("");
  const [empServices, setEmpServices] = useState<string[]>([]);

  // New Role form
  const [newRoleCode, setNewRoleCode] = useState("");
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [newRoleServices, setNewRoleServices] = useState<string[]>(["logistics", "tasks"]);

  // Profile & Password Renewal
  const [profName, setProfName] = useState(currentUser?.full_name || "");
  const [profPersonalEmail, setProfPersonalEmail] = useState(currentUser?.personal_email || "");
  const [profPhone, setProfPhone] = useState(currentUser?.phone || "");
  const [profPos, setProfPos] = useState(currentUser?.position || "");
  const [curPass, setCurPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [resetReason, setResetReason] = useState("");
  const [myResetRequests, setMyResetRequests] = useState<any[]>([]);
  const isOwnerOrSuper = currentUser?.role_code === "super_admin" || currentUser?.role_code === "owner";

  const loadAll = useCallback(async () => {
    try {
      const [sessRes, reqRes] = await Promise.all([
        apiFetch<any>("/api/v1/auth/sessions"),
        apiFetch<any>("/api/v1/auth/password-reset-requests"),
      ]);
      setSessions(sessRes.sessions || []);
      setMyResetRequests(reqRes.requests || []);

      if (canManageEmployees) {
        const qs = new URLSearchParams();
        if (onlyMyCreated) qs.set("created_by", "me");
        if (showDeleted) qs.set("include_deleted", "true");
        const accPath = `/api/v1/auth/accounts${qs.toString() ? `?${qs.toString()}` : ""}`;
        const [accRes, roleRes, outRes] = await Promise.all([
          apiFetch<any>(accPath),
          apiFetch<any>("/api/v1/auth/roles"),
          apiFetch<any>("/api/v1/auth/outbox"),
        ]);
        setAccounts(accRes.accounts || []);
        setAllServices(accRes.all_services || roleRes.all_services || []);
        setRoles(roleRes.roles || []);
        setOutbox(outRes.emails || []);
        setSmtpConfigured(Boolean(outRes.smtp_configured));
      }
    } catch (e: any) {
      onNotify(`Yüklənmə xətası: ${e?.message}`);
    }
  }, [canManageEmployees, onlyMyCreated, showDeleted, onNotify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      onNotify("Şifrə təyin etmə linki kopyalandı!");
    } catch {
      onNotify(url);
    }
  };

  const handleCreateOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<any>("/api/v1/auth/accounts/owner", {
        method: "POST",
        body: JSON.stringify({
          company_name: ownerCompany,
          full_name: ownerName,
          email: ownerEmail,
          personal_email: ownerPersonalEmail,
          phone: ownerPhone,
        }),
      });
      setShowCreateOwner(false);
      setLatestInvite({
        name: res.account.full_name,
        email: res.account.email,
        url: res.invite_url,
        role: "Şirkət Sahibkarı (Owner)",
      });
      setOwnerCompany("");
      setOwnerName("");
      setOwnerEmail("");
      setOwnerPersonalEmail("");
      setOwnerPhone("+994 ");
      await loadAll();
      onNotify(`Sahibkar hesabı yaradıldı və şifrə təyin etmə linki ${res.account.email} ünvanına göndərildi!`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<any>("/api/v1/auth/accounts/employee", {
        method: "POST",
        body: JSON.stringify({
          full_name: empName,
          email: empEmail,
          personal_email: empPersonalEmail,
          phone: empPhone,
          department: empDept,
          position: empPos,
          role_code: empRole,
          initial_password: empInitialPw.trim(),
          custom_allowed_services: empServices,
        }),
      });
      setShowCreateEmp(false);
      if (res.invite_url) {
        setLatestInvite({
          name: res.account.full_name,
          email: res.account.email,
          url: res.invite_url,
          role: res.account.role_name,
        });
      }
      setEmpName("");
      setEmpEmail("");
      setEmpPersonalEmail("");
      setEmpPhone("+994 ");
      setEmpPos("");
      setEmpInitialPw("");
      setEmpServices([]);
      await loadAll();
      const mbStatus = res.mailbox_sync?.provision_status || "linked";
      onNotify(
        res.invite_url
          ? `Əməkdaş (user) yaradıldı, şifrə linki göndərildi və mail.uyol.app sinxronu başladıldı (${mbStatus}).`
          : `Əməkdaş (user) və paralel mail.uyol.app e-poçtu aktivləşdirildi (${mbStatus}).`
      );
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleResendLink = async (acc: any, purpose: "invite" | "reset") => {
    try {
      const res = await apiFetch<any>(`/api/v1/auth/accounts/${acc.id}/resend-invite?purpose=${purpose}`, {
        method: "POST",
      });
      setLatestInvite({ name: acc.full_name, email: acc.email, url: res.invite_url, role: acc.role_name });
      await loadAll();
      onNotify(`Şifrə linki yenidən göndərildi: ${acc.email}`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleToggleSuspend = async (acc: any) => {
    const nextStatus = acc.status === "suspended" ? "active" : "suspended";
    try {
      await apiFetch(`/api/v1/auth/accounts/${acc.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadAll();
      onNotify(`${acc.full_name} statusu yeniləndi: ${nextStatus === "suspended" ? "Deaktiv" : "Aktiv"}`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleChangeRole = async (acc: any, roleCode: string) => {
    try {
      await apiFetch(`/api/v1/auth/accounts/${acc.id}`, {
        method: "PATCH",
        body: JSON.stringify({ role_code: roleCode }),
      });
      await loadAll();
      onNotify(`${acc.full_name} rolu dəyişdirildi.`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleDeleteAccount = async (acc: any) => {
    try {
      await apiFetch(`/api/v1/auth/accounts/${acc.id}`, { method: "DELETE" });
      await loadAll();
      onNotify(`${acc.full_name} hesabı silindi.`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const toggleRoleTripRo = async (role: any) => {
    const next = !role.can_view_trips_readonly;
    await apiFetch(`/api/v1/auth/roles/${role.id}`, {
      method: "PATCH",
      body: JSON.stringify({ can_view_trips_readonly: next }),
    });
    onNotify(`${role.name}: Reyslərə yalnız baxış (${next ? "aktiv" : "deaktiv"}) yeniləndi.`);
    loadAll();
  };

  const toggleRoleService = async (role: any, svcId: string) => {
    const cur: string[] = role.allowed_services || [];
    const next = cur.includes(svcId) ? cur.filter((x) => x !== svcId) : [...cur, svcId];
    await apiFetch(`/api/v1/auth/roles/${role.id}`, {
      method: "PATCH",
      body: JSON.stringify({ allowed_services: next }),
    });
    await loadAll();
    onNotify(`«${role.name}» rolunun servis icazələri yeniləndi.`);
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/auth/roles", {
        method: "POST",
        body: JSON.stringify({
          code: newRoleCode,
          name: newRoleName,
          description: newRoleDesc,
          allowed_services: newRoleServices,
        }),
      });
      setNewRoleCode("");
      setNewRoleName("");
      setNewRoleDesc("");
      await loadAll();
      onNotify("Yeni xüsusi rol yaradıldı.");
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/v1/auth/me", {
      method: "PATCH",
      body: JSON.stringify({
        full_name: profName,
        personal_email: profPersonalEmail,
        phone: profPhone,
        position: profPos,
      }),
    });
    onUserUpdated();
    onNotify("Profil məlumatlarınız (şəxsi e-poçt daxil) yeniləndi.");
  };

  const handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<any>("/api/v1/auth/request-password-reset", {
        method: "POST",
        body: JSON.stringify({
          personal_email: profPersonalEmail,
          reason: resetReason,
        }),
      });
      setResetReason("");
      await loadAll();
      triggerNotificationsRefresh();
      onNotify(res.message || "Şifrə yeniləmə tələbiniz Sahibkara bildiriş olaraq göndərildi!");
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ current_password: curPass, new_password: newPass }),
      });
      setCurPass("");
      setNewPass("");
      onNotify("Şifrəniz uğurla dəyişdirildi!");
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleLogoutAll = async () => {
    await apiFetch("/api/v1/auth/logout-all", { method: "POST" });
    onLogout();
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await apiFetch(`/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
      await loadAll();
      onNotify("Seçilmiş sessiya ləğv edildi.");
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleUnlockAccount = async (acc: any) => {
    try {
      await apiFetch(`/api/v1/auth/accounts/${acc.id}/unlock`, { method: "POST" });
      onNotify(`${acc.full_name} hesabının giriş kilidi (423) açıldı.`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleRestoreAccount = async (acc: any) => {
    try {
      await apiFetch(`/api/v1/auth/accounts/${acc.id}/restore`, { method: "POST" });
      await loadAll();
      onNotify(`${acc.full_name} hesabı bərpa edildi!`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleResendOtp = async (acc: any) => {
    try {
      const targetEmail = acc.primary_email || acc.personal_email || acc.email;
      await apiFetch("/api/v1/auth/registration/resend-otp", {
        method: "POST",
        body: JSON.stringify({ email: targetEmail }),
      });
      onNotify(`Yeni 6 rəqəmli qeydiyyat OTP kodu ${targetEmail} ünvanına göndərildi.`);
    } catch (e: any) {
      onNotify(`OTP xətası: ${e?.message}`);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#DDF32C] uppercase">
            <ShieldCheck className="w-4 h-4" />
            {canManageOwners
              ? "ƏSAS ADMİN PANELİ (SUPER ADMİN) — SAHİBKAR & ƏMƏKDAŞ HESABLARI"
              : canManageEmployees
                ? "SAHİBKAR PANELİ — ƏMƏKDAŞ HESABLARI & ROLLAR"
                : "MƏNİM HESABIM & TƏHLÜKƏSİZLİK"}
          </div>
          <h2 className="text-[20px] font-bold text-white mt-0.5">
            Hesab İdarəetməsi, Vəzifə Rolları və Mərkəzi Hesab (accounts.uyol.app)
          </h2>
          <p className="text-[12px] text-[#CCCCCC] mt-0.5">
            ERP-yə yalnız <b>ERP_BUSINESS_ADMIN</b> və <b>ERP_USER</b> rolları daxil ola bilər. Yeni hesablar <b>primaryEmail</b> OTP təsdiqi ilə açılır; <b>ERP_BUSINESS_ADMIN</b> yalnız öz yaratdığı <b>ERP_USER</b> hesablarını silə bilər.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 items-center">
          <span className="px-3 py-1.5 rounded-[10px] bg-white/10 text-[11px] text-[#DDF32C] font-semibold">
            {currentUser?.central_account_enabled
              ? `Auth: accounts.uyol.app v2.0${currentUser?.central_service_key_configured ? " (Sync Aktiv)" : ""}`
              : "Auth: Lokal / IMAP"}
          </span>
          {canManageEmployees && (
            <button
              onClick={() => setShowCreateEmp(true)}
              className="uyol-btn-primary px-4 py-2 rounded-[10px] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" /> + Yeni Əməkdaş (User) &amp; E-poçt
            </button>
          )}
        </div>
      </div>

      {/* Latest Invite Link Quick Action Box */}
      {latestInvite && (
        <div className="p-4 rounded-[12px] bg-[#DDF32C]/25 border-2 border-[#1E1E1E] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="text-[12px] font-bold text-[#1E1E1E] flex items-center gap-1.5">
              <Mail className="w-4 h-4" /> Şifrə Təyin Etmə Linki Göndərildi: {latestInvite.name} ({latestInvite.role})
            </div>
            <div className="text-[11.5px] font-mono text-[#333333] truncate max-w-2xl">{latestInvite.url}</div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => copyLink(latestInvite.url)}
              className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] inline-flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> Linki Kopyala
            </button>
            <a
              href={latestInvite.url}
              target="_blank"
              rel="noreferrer"
              className="bg-[#1E1E1E] text-[#DDF32C] px-3 py-1.5 rounded-[8px] text-[11.5px] font-semibold inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Şifrə Səhifəsini Aç
            </a>
            <button onClick={() => setLatestInvite(null)} className="p-1 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="uyol-card p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {canManageEmployees && (
            <>
              <button
                onClick={() => setTab("accounts")}
                className={`px-3.5 py-2 rounded-[9px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  tab === "accounts" ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333333]"
                }`}
              >
                <Users className="w-3.5 h-3.5" /> İstifadəçi Hesabları ({accounts.length})
              </button>
              <button
                onClick={() => setTab("roles")}
                className={`px-3.5 py-2 rounded-[9px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  tab === "roles" ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333333]"
                }`}
              >
                <Shield className="w-3.5 h-3.5" /> Rollar &amp; İcazələr ({roles.length})
              </button>
              <button
                onClick={() => setTab("outbox")}
                className={`px-3.5 py-2 rounded-[9px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  tab === "outbox" ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333333]"
                }`}
              >
                <Mail className="w-3.5 h-3.5" /> Dəvət E-poçtları ({outbox.length})
              </button>
            </>
          )}
          <button
            onClick={() => setTab("profile")}
            className={`px-3.5 py-2 rounded-[9px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === "profile" ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333333]"
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" /> Mənim Hesabım &amp; Şifrə
          </button>
        </div>
        <button onClick={loadAll} className="uyol-btn-secondary p-2 cursor-pointer" title="Yenilə">
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* TAB 1: ACCOUNTS TABLE */}
      {tab === "accounts" && canManageEmployees && (
        <div className="space-y-3">
          <div className="uyol-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyMyCreated}
                  onChange={(e) => setOnlyMyCreated(e.target.checked)}
                />
                <span>Yalnız mənim yaratdıqlarım (<code>createdBy</code>)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showDeleted}
                  onChange={(e) => setShowDeleted(e.target.checked)}
                />
                <span>Silinmiş hesabları göstər (Bərpa üçün)</span>
              </label>
            </div>
            <span className="text-[11px] text-[#555555]">
              <b>ERP_BUSINESS_ADMIN</b> yalnız öz yaratdığı <b>ERP_USER</b> hesablarını silə bilər.
            </span>
          </div>

          <div className="uyol-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
                <tr>
                  <th className="px-4 py-3">İstifadəçi / E-poçt</th>
                  <th className="px-4 py-3">Şirkət / Kim Yaradıb</th>
                  <th className="px-4 py-3">Rol</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Son Giriş</th>
                  <th className="px-4 py-3 text-right">Əməliyyatlar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECECF2]">
                {accounts.map((acc) => (
                  <tr key={acc.id} className={acc.status === "suspended" || acc.status === "deleted" ? "opacity-60 bg-red-50/40" : "hover:bg-[#F7F7FB]"}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#1E1E1E] flex items-center gap-1.5 flex-wrap">
                        <span>{acc.full_name}</span>
                        <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase ${
                          acc.central_erp_role === "ERP_BUSINESS_ADMIN"
                            ? "bg-[#DDF32C] text-[#1E1E1E]"
                            : "bg-[#EFEFF5] text-[#555555]"
                        }`}>
                          {acc.central_erp_role || "ERP_USER"}
                        </span>
                        {acc.mfa_enabled && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9.5px] font-bold">2FA</span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-[#555555]">{acc.email}</div>
                      {acc.personal_email && (
                        <div className="text-[10.5px] font-mono text-emerald-800">Primary: {acc.personal_email}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#1E1E1E]">{acc.company_name}</div>
                      <div className="text-[11px] text-[#555555]">
                        {acc.department} {acc.position ? `· ${acc.position}` : ""}
                      </div>
                      <div className="text-[10.5px] text-[#666666]">
                        Yaradan: <b>{acc.created_by_email || acc.created_by_name || "Sistem"}</b>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {acc.role_code === "super_admin" || (acc.role_code === "owner" && !canManageOwners) ? (
                        <span className="px-2.5 py-1 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[10.5px] font-bold">
                          {acc.role_name}
                        </span>
                      ) : (
                        <select
                          value={acc.role_code}
                          onChange={(e) => handleChangeRole(acc, e.target.value)}
                          className="uyol-input px-2 py-1 text-[11.5px] bg-white"
                          disabled={acc.status === "deleted"}
                        >
                          {roles
                            .filter((r) => canManageOwners || (r.code !== "super_admin" && r.code !== "owner"))
                            .map((r) => (
                              <option key={r.code} value={r.code}>
                                {r.name}
                              </option>
                            ))}
                        </select>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {acc.status === "active" ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-semibold">
                          Aktiv ✓
                        </span>
                      ) : acc.status === "pending_otp" ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-bold">
                          OTP Təsdiqi Gözləyir
                        </span>
                      ) : acc.status === "pending_password" ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-bold">
                          Şifrə Gözləyir
                        </span>
                      ) : acc.status === "deleted" ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-gray-200 text-gray-800 text-[10.5px] font-semibold">
                          Silinib (Soft-Delete)
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 text-[10.5px] font-semibold">
                          Deaktiv / Bloklu
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px] font-mono text-[#555555]">
                      {acc.last_login_at ? acc.last_login_at.slice(0, 16).replace("T", " ") : "Heç girməyib"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {acc.status === "deleted" ? (
                          <button
                            onClick={() => handleRestoreAccount(acc)}
                            className="uyol-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            title="Soft-delete edilmiş hesabı bərpa et"
                          >
                            <RotateCcw className="w-3 h-3" /> Bərpa Et
                          </button>
                        ) : (
                          <>
                            {acc.status === "pending_otp" && (
                              <button
                                onClick={() => handleResendOtp(acc)}
                                className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                title="primaryEmail-ə yeni 6 rəqəmli OTP göndər"
                              >
                                <Send className="w-3 h-3" /> OTP Göndər
                              </button>
                            )}
                            <button
                              onClick={() =>
                                handleResendLink(acc, acc.status === "pending_password" ? "invite" : "reset")
                              }
                              className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                              title="Şifrə linki göndər"
                            >
                              <Send className="w-3 h-3" /> Link
                            </button>
                            {acc.id !== currentUser?.id && acc.role_code !== "super_admin" && (
                              <>
                                <button
                                  onClick={() => handleUnlockAccount(acc)}
                                  className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                  title="Brute-force kilidini (423) aç"
                                >
                                  <Unlock className="w-3.5 h-3.5 text-[#1E1E1E]" />
                                </button>
                                <button
                                  onClick={() => handleToggleSuspend(acc)}
                                  className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                  title={acc.status === "suspended" ? "Aktivləşdir" : "Deaktiv et"}
                                >
                                  {acc.status === "suspended" ? (
                                    <UserCheck className="w-3.5 h-3.5 text-emerald-700" />
                                  ) : (
                                    <UserX className="w-3.5 h-3.5 text-amber-700" />
                                  )}
                                </button>
                                <button
                                  disabled={acc.can_delete === false}
                                  onClick={() => handleDeleteAccount(acc)}
                                  className="p-1.5 rounded bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                                  title={
                                    acc.can_delete === false
                                      ? "Yalnız öz yaratdığınız ERP_USER hesablarını silə bilərsiniz"
                                      : "Hesabı sil (soft-delete)"
                                  }
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: ROLES & SERVICE PERMISSIONS MATRIX */}
      {tab === "roles" && canManageEmployees && (
        <div className="space-y-4">
          <div className="uyol-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
                <tr>
                  <th className="px-4 py-3">Rol</th>
                  {allServices.map((s) => (
                    <th key={s.id} className="px-2.5 py-3 text-center whitespace-nowrap">
                      {s.label.split(".")[0]}. {s.id}
                    </th>
                  ))}
                  <th className="px-3 py-3 text-center whitespace-nowrap" title="Reyslərə yalnız baxış (redaktə qadağan)">
                    👁 Yalnız baxış
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECECF2]">
                {roles.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#1E1E1E]">{r.name}</div>
                      <div className="text-[11px] text-[#555555]">{r.description}</div>
                    </td>
                    {allServices.map((s) => {
                      const has = (r.allowed_services || []).includes(s.id);
                      const locked = r.code === "super_admin" || r.code === "owner";
                      return (
                        <td key={s.id} className="px-2.5 py-3 text-center">
                          <button
                            disabled={locked}
                            onClick={() => toggleRoleService(r, s.id)}
                            className={`w-6 h-6 rounded-[6px] inline-flex items-center justify-center cursor-pointer disabled:opacity-70 ${
                              has ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-[#EFEFF5] text-[#999999]"
                            }`}
                          >
                            {has && <Check className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                      );
                    })}
                    <td className="px-3 py-3 text-center">
                      <button
                        disabled={r.code === "super_admin" || r.code === "owner"}
                        onClick={() => toggleRoleTripRo(r)}
                        className={`px-2 py-1 rounded-[6px] text-[10.5px] font-bold cursor-pointer disabled:opacity-50 ${
                          r.can_view_trips_readonly ? "bg-amber-100 text-amber-900 border border-amber-300" : "bg-[#EFEFF5] text-[#777]"
                        }`}
                      >
                        {r.can_view_trips_readonly ? "Yalnız baxış" : "Tam"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form onSubmit={handleCreateRole} className="uyol-card p-4 space-y-3 text-[12px]">
            <div className="font-semibold text-[#1E1E1E]">+ Yeni Xüsusi Rol Yarat</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input value={newRoleCode} onChange={(e) => setNewRoleCode(e.target.value)} placeholder="Rol kodu (məs: auditor)" className="uyol-input px-3 py-2" required />
              <input value={newRoleName} onChange={(e) => setNewRoleName(e.target.value)} placeholder="Rol adı (məs: Daxili Auditor)" className="uyol-input px-3 py-2" required />
              <input value={newRoleDesc} onChange={(e) => setNewRoleDesc(e.target.value)} placeholder="Təsvir..." className="uyol-input px-3 py-2" />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {allServices.map((s) => {
                const on = newRoleServices.includes(s.id);
                return (
                  <button
                    type="button"
                    key={s.id}
                    onClick={() =>
                      setNewRoleServices((prev) => (on ? prev.filter((x) => x !== s.id) : [...prev, s.id]))
                    }
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                      on ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#555555]"
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
            <button type="submit" className="uyol-btn-primary px-4 py-2 cursor-pointer">
              Rolu Yaradın
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: EMAIL OUTBOX (SMTP + Local Preview Links) */}
      {tab === "outbox" && canManageEmployees && (
        <div className="space-y-3">
          <div className="uyol-card p-3.5 text-[12px] flex flex-wrap items-center justify-between gap-2">
            <span>
              E-poçt Göndəriş Rejimi:{" "}
              <b>{smtpConfigured ? "SMTP Serveri Aktivdir ✓" : "Outbox (SMTP_HOST təyin edildikdə avtomatik göndərilir)"}</b>
            </span>
            <span className="text-[11px] text-[#555555]">
              Sahibkar və əməkdaşlara göndərilmiş şifrə təyin linklərinin jurnalı.
            </span>
          </div>
          <div className="uyol-card overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
                <tr>
                  <th className="px-4 py-2.5">Alıcı / Rol</th>
                  <th className="px-4 py-2.5">Mövzu</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Tarix</th>
                  <th className="px-4 py-2.5 text-right">Şifrə Təyin Linki</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECECF2]">
                {outbox.map((em) => (
                  <tr key={em.id}>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-[#1E1E1E]">{em.recipient_name}</div>
                      <div className="text-[11px] font-mono text-[#555555]">{em.recipient_email} · {em.recipient_role}</div>
                    </td>
                    <td className="px-4 py-2.5">{em.subject}</td>
                    <td className="px-4 py-2.5">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-semibold">
                        {em.delivery_status === "smtp_sent" ? "SMTP Göndərildi ✓" : "Outbox Hazır"}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-[11px] font-mono text-[#555555]">
                      {String(em.created_at || "").slice(0, 16).replace("T", " ")}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          onClick={() => copyLink(em.action_url)}
                          className="uyol-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" /> Kopyala
                        </button>
                        <a
                          href={em.action_url}
                          target="_blank"
                          rel="noreferrer"
                          className="bg-[#1E1E1E] text-[#DDF32C] px-2.5 py-1 rounded-[7px] text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" /> Aç
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: MY ACCOUNT & SECURITY (Every Logged-In User!) */}
      {tab === "profile" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={handleSaveProfile} className="uyol-card p-5 space-y-3.5 text-[12.5px]">
            <h3 className="text-[15px] font-semibold text-[#1E1E1E]">Şəxsi Profil Məlumatları</h3>
            <div>
              <label className="block text-[11.5px] font-semibold mb-1">Ad Soyad</label>
              <input value={profName} onChange={(e) => setProfName(e.target.value)} className="uyol-input w-full px-3 py-2" required />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11.5px] font-semibold mb-1">Telefon</label>
                <input value={profPhone} onChange={(e) => setProfPhone(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold mb-1">Vəzifə</label>
                <input value={profPos} onChange={(e) => setProfPos(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold mb-1">Şəxsi E-poçt (Şifrə yeniləmə linki bura gedir)</label>
              <input
                type="email"
                value={profPersonalEmail}
                onChange={(e) => setProfPersonalEmail(e.target.value)}
                placeholder="ad.soyad@gmail.com"
                className="uyol-input w-full px-3 py-2 font-mono"
              />
            </div>
            <div className="p-3 rounded-[10px] bg-[#F2F2F7] text-[11.5px] space-y-0.5">
              <div>Korporativ E-poçt: <b className="font-mono">{currentUser?.email}</b></div>
              <div>Rol: <b>{currentUser?.role_name}</b> · Şirkət: <b>{currentUser?.company_name}</b></div>
            </div>
            <button type="submit" className="uyol-btn-primary px-4 py-2 text-[12.5px] cursor-pointer">
              Profili Yenilə
            </button>
          </form>

          {isOwnerOrSuper ? (
            <form onSubmit={handleChangePassword} className="uyol-card p-5 space-y-3.5 text-[12.5px]">
              <h3 className="text-[15px] font-semibold text-[#1E1E1E] flex items-center gap-1.5">
                <Lock className="w-4 h-4" /> Şifrəni Dəyişdir
              </h3>
              <div>
                <label className="block text-[11.5px] font-semibold mb-1">Cari Şifrə *</label>
                <input type="password" value={curPass} onChange={(e) => setCurPass(e.target.value)} className="uyol-input w-full px-3 py-2" required />
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold mb-1">Yeni Şifrə (min. 8 simvol) *</label>
                <input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} minLength={8} className="uyol-input w-full px-3 py-2" required />
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button type="submit" className="uyol-btn-primary px-4 py-2 text-[12.5px] cursor-pointer">
                  Şifrəni Yenilə
                </button>
                <button
                  type="button"
                  onClick={handleLogoutAll}
                  className="uyol-btn-secondary px-3.5 py-2 text-[12px] text-red-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" /> Bütün Cihazlardan Çıxış Et
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleRequestPasswordReset} className="uyol-card p-5 space-y-3.5 text-[12.5px]">
              <h3 className="text-[15px] font-semibold text-[#1E1E1E] flex items-center gap-1.5">
                <Lock className="w-4 h-4" /> Şifrə Yeniləmə (Sahibkar Təsdiqi ilə)
              </h3>
              <div className="p-3 rounded-[10px] bg-[#DDF32C]/25 border border-[#1E1E1E]/20 text-[11.5px] text-[#1E1E1E] leading-relaxed">
                «Şifrə Yeniləmə» düyməsinə basdıqda <b>Şirkət Sahibkarına bildiriş</b> göndərilir. Sahibkar icazə verdikdən sonra yeniləmə linki şəxsi e-poçtunuza (
                <b className="font-mono">{profPersonalEmail || currentUser?.personal_email || currentUser?.email}</b>) göndəriləcək.
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold mb-1">Şəxsi E-poçt Ünvanınız *</label>
                <input
                  type="email"
                  value={profPersonalEmail}
                  onChange={(e) => setProfPersonalEmail(e.target.value)}
                  placeholder="ad.soyad@gmail.com"
                  className="uyol-input w-full px-3 py-2 font-mono"
                  required
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold mb-1">Səbəb / Qeyd (istəyə bağlı)</label>
                <input
                  value={resetReason}
                  onChange={(e) => setResetReason(e.target.value)}
                  placeholder="Məs: Planlı şifrə yeniləməsi"
                  className="uyol-input w-full px-3 py-2"
                />
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button type="submit" className="uyol-btn-primary px-4 py-2 text-[12.5px] inline-flex items-center gap-1.5 cursor-pointer">
                  <Send className="w-3.5 h-3.5" /> Şifrə Yeniləmə Tələbi Göndər
                </button>
                <button
                  type="button"
                  onClick={handleLogoutAll}
                  className="uyol-btn-secondary px-3.5 py-2 text-[12px] text-red-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" /> Bütün Cihazlardan Çıxış Et
                </button>
              </div>
              {myResetRequests.length > 0 && (
                <div className="pt-2 border-t border-[#ECECF2] space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#555555]">Son Şifrə Yeniləmə Sorğularım:</div>
                  {myResetRequests.slice(0, 3).map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-2 text-[11.5px] p-2 rounded-[8px] bg-[#F7F7FB]">
                      <span className="font-mono truncate">{r.email_sent_to || r.target_personal_email}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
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
                              ? "Tamamlandı ✓"
                              : "Rədd edildi"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </form>
          )}

          {/* v2.0.0 Opt-in 2FA/MFA + Email Change & Verification */}
          <SecurityMfaPanel currentUser={currentUser} onUserUpdated={onUserUpdated} onNotify={onNotify} />

          {/* Active Sessions */}
          <div className="lg:col-span-2 uyol-card p-5 space-y-3">
            <h3 className="text-[14.5px] font-semibold text-[#1E1E1E]">Aktiv Sessiyalar ({sessions.length})</h3>
            <div className="divide-y divide-[#ECECF2] text-[12px]">
              {sessions.map((s) => (
                <div key={s.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-[#1E1E1E]">
                      {s.is_current && (
                        <span className="mr-2 px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10px] font-bold">
                          Cari Sessiya
                        </span>
                      )}
                      {s.ip_address || "IP gizli"}
                      {s.source && (
                        <span className="ml-2 text-[10px] font-mono text-[#666666]">({s.source})</span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#666666] truncate max-w-xl">{s.user_agent}</div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="text-[11px] font-mono text-[#555555]">
                      Giriş: {String(s.created_at || "").slice(0, 16).replace("T", " ")}
                    </span>
                    {!s.is_current && (
                      <button
                        type="button"
                        onClick={() => handleRevokeSession(s.id)}
                        className="px-2.5 py-1 rounded bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold cursor-pointer"
                      >
                        Bağla
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SUPER ADMIN CREATES OWNER ACCOUNT */}
      {showCreateOwner && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form onSubmit={handleCreateOwner} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14.5px] font-semibold">Yeni Sahibkar Hesabı Yarat (Əsas Admin)</h4>
              <button type="button" onClick={() => setShowCreateOwner(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <p className="text-[11.5px] text-[#555555]">
                Şifrə daxil etməyə ehtiyac yoxdur — sahibkarın e-poçtuna 48 saatlıq birdəfəlik <b>şifrə təyin etmə linki</b> göndəriləcək.
              </p>
              <input
                value={ownerCompany}
                onChange={(e) => setOwnerCompany(e.target.value)}
                placeholder="Şirkətin adı (məs: AB Logistics MMC) *"
                className="uyol-input w-full px-3 py-2"
                required
              />
              <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Sahibkarın Ad Soyadı *" className="uyol-input w-full px-3 py-2" required />
              <input type="email" value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} placeholder="Sahibkarın Korporativ E-poçtu *" className="uyol-input w-full px-3 py-2" required />
              <input type="email" value={ownerPersonalEmail} onChange={(e) => setOwnerPersonalEmail(e.target.value)} placeholder="Sahibkarın Şəxsi E-poçtu (şifrə yeniləmə üçün)" className="uyol-input w-full px-3 py-2" />
              <input value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} placeholder="Telefon" className="uyol-input w-full px-3 py-2" />
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Sahibkarı Yarat &amp; Şifrə Linki Göndər
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: OWNER CREATES EMPLOYEE ACCOUNT */}
      {showCreateEmp && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form onSubmit={handleCreateEmployee} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14.5px] font-semibold">Yeni Əməkdaş (User) Hesabı &amp; Paralel E-poçt Yarat</h4>
              <button type="button" onClick={() => setShowCreateEmp(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <p className="text-[11.5px] text-[#555555]">
                ERP üzərindən yalnız <b>user</b> səviyyəli əməkdaş yaradılır və paralel olaraq <b>mail.uyol.app</b> poçt qutusu açılır. İlkin şifrə yazsanız dərhal aktivləşir; boş saxlasanız şəxsi e-poçta şifrə təyin etmə linki gedir.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <input value={empName} onChange={(e) => setEmpName(e.target.value)} placeholder="Ad Soyad *" className="uyol-input px-3 py-2" required />
                <input type="email" value={empEmail} onChange={(e) => setEmpEmail(e.target.value)} placeholder="Korporativ E-poçt (ad@uyol.app) *" className="uyol-input px-3 py-2" required />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="email"
                  value={empPersonalEmail}
                  onChange={(e) => setEmpPersonalEmail(e.target.value)}
                  placeholder="Şəxsi E-poçt (şifrə yeniləmə üçün) *"
                  className="uyol-input px-3 py-2"
                  required
                />
                <input
                  type="password"
                  value={empInitialPw}
                  onChange={(e) => setEmpInitialPw(e.target.value)}
                  placeholder="İlkin şifrə (istəyə bağlı, min 8 simvol)"
                  className="uyol-input px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input value={empPhone} onChange={(e) => setEmpPhone(e.target.value)} placeholder="Telefon" className="uyol-input px-3 py-2" />
                <input value={empDept} onChange={(e) => setEmpDept(e.target.value)} placeholder="Şöbə" className="uyol-input px-3 py-2" />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input value={empPos} onChange={(e) => setEmpPos(e.target.value)} placeholder="Vəzifə (məs: Dispetçer)" className="uyol-input px-3 py-2" />
                <select value={empRole} onChange={(e) => setEmpRole(e.target.value)} className="uyol-input px-3 py-2">
                  {roles
                    .filter((r) => r.code !== "super_admin" && r.code !== "owner")
                    .map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#555555] mb-1">
                  İstəyə bağlı: Bu əməkdaş üçün xüsusi servis icazələri (boş = rol icazələri)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {allServices.map((s) => {
                    const on = empServices.includes(s.id);
                    return (
                      <button
                        type="button"
                        key={s.id}
                        onClick={() =>
                          setEmpServices((prev) => (on ? prev.filter((x) => x !== s.id) : [...prev, s.id]))
                        }
                        className={`px-2.5 py-1 rounded-full text-[11px] cursor-pointer ${
                          on ? "bg-[#1E1E1E] text-[#DDF32C] font-semibold" : "bg-[#F2F2F7] text-[#555555]"
                        }`}
                      >
                        {s.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer">
                Əməkdaşı Yarat &amp; E-poçta Link Göndər
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
