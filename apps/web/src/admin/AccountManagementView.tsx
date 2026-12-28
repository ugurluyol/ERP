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
import {
  PermissionChecklistEditor,
  RolesAndPermissionsPanel,
  type AtomicPermission,
  type PermissionCategory,
} from "@/admin/RolesAndPermissionsPanel";
import {
  ServiceSectionPermissionsEditor,
  getSectionsForService,
} from "@/admin/ServiceSectionPermissionsEditor";
import { SplitTableRedirectCard, usePageSplitMode } from "@/erp/PageOperationsTablesSplit";
import { useCompanyContext } from "@/erp/CompanyContext";

export function AccountManagementView({
  currentUser,
  onUserUpdated,
  onLogout,
  onNotify,
  sectionMode,
  initialTab,
  profileOnly,
}: {
  currentUser: any;
  onUserUpdated: () => void;
  onLogout: () => void;
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
  initialTab?: "accounts" | "roles" | "outbox" | "profile";
  profileOnly?: boolean;
}) {
  const split = usePageSplitMode();
  const { companies, reloadCompanies } = useCompanyContext();
  const effectiveSection = profileOnly
    ? "all"
    : sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const isTableOnly = effectiveSection === "table";

  const canManageOwners = Boolean(currentUser?.permissions?.can_manage_owners || currentUser?.role_code === "super_admin");
  const canManageEmployees = Boolean(
    currentUser?.permissions?.can_manage_employees ||
      currentUser?.role_code === "super_admin" ||
      currentUser?.role_code === "owner"
  );

  const [tab, setTab] = useState<"accounts" | "roles" | "outbox" | "profile">(
    profileOnly
      ? "profile"
      : initialTab
        ? initialTab
        : isTableOnly
          ? "accounts"
          : canManageEmployees
            ? isOpsOnly
              ? "roles"
              : "accounts"
            : "profile"
  );
  const [accounts, setAccounts] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [permissionCategories, setPermissionCategories] = useState<PermissionCategory[]>([]);
  const [permissionsCatalog, setPermissionsCatalog] = useState<AtomicPermission[]>([]);
  const [allServices, setAllServices] = useState<any[]>([]);
  const [assignableServices, setAssignableServices] = useState<any[]>([]);
  const [outbox, setOutbox] = useState<any[]>([]);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [sessions, setSessions] = useState<any[]>([]);
  const [onlyMyCreated, setOnlyMyCreated] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);
  const [latestInvite, setLatestInvite] = useState<{
    name: string;
    email: string;
    role: string;
    deliveryStatus?: string;
  } | null>(null);

  // Create Owner Modal (Super Admin ONLY)
  const [showCreateOwner, setShowCreateOwner] = useState(false);
  const [ownerCompany, setOwnerCompany] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPersonalEmail, setOwnerPersonalEmail] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("+994 ");

  // Create Employee Modal (Owner & Super Admin) — single Vəzifə input, owner-scoped services, OTP -> password link flow
  const [showCreateEmp, setShowCreateEmp] = useState(false);
  const [empName, setEmpName] = useState("");
  const [empEmail, setEmpEmail] = useState("");
  const [empPersonalEmail, setEmpPersonalEmail] = useState("");
  const [empPhone, setEmpPhone] = useState("+994 ");
  const [empDept, setEmpDept] = useState("Əməliyyat");
  const [empPos, setEmpPos] = useState("");
  const [empRoleCode, setEmpRoleCode] = useState("dispatcher");
  const [empServices, setEmpServices] = useState<string[]>(["email"]);
  const [empSectionOverrides, setEmpSectionOverrides] = useState<Record<string, string[]>>({});
  const [creatingEmp, setCreatingEmp] = useState(false);

  // Step 2: Owner OTP Verification Modal (after verifying OTP, password-setup link is sent to employee's personal email)
  const [otpTarget, setOtpTarget] = useState<{
    id: string;
    full_name: string;
    email: string;
    personal_email: string;
    position?: string;
  } | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [otpSubmitting, setOtpSubmitting] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);

  // Edit Employee Role & Granular Permissions Modal
  const [editSvcTarget, setEditSvcTarget] = useState<any | null>(null);
  const [editRoleCode, setEditRoleCode] = useState<string>("dispatcher");
  const [editEffectivePerms, setEditEffectivePerms] = useState<string[]>([]);
  const [editSvcSelection, setEditSvcSelection] = useState<string[]>(["email"]);
  const [editSvcSections, setEditSvcSections] = useState<Record<string, string[]>>({});

  // Variant 3: User Company Scope Modal (İcazəli Şirkətlər / Tək-Şirkət İzolyasiyası)
  const [scopeTarget, setScopeTarget] = useState<any | null>(null);
  const [scopeSelectedIds, setScopeSelectedIds] = useState<string[]>([]);
  const [scopeSaving, setScopeSaving] = useState(false);

  // New Role form
  const [newRoleCode, setNewRoleCode] = useState("");
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [newRoleServices, setNewRoleServices] = useState<string[]>(["email"]);

  // Profile & Password Renewal
  const [profName, setProfName] = useState(currentUser?.full_name || "");
  const [profPersonalEmail, setProfPersonalEmail] = useState(currentUser?.personal_email || "");
  const [profPhone, setProfPhone] = useState(currentUser?.phone || "");
  const [profPos, setProfPos] = useState(currentUser?.position || "");
  const [profAvatar, setProfAvatar] = useState<string>(currentUser?.avatar_url || "");
  const [avatarBusy, setAvatarBusy] = useState(false);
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
        const allSvcs = accRes.all_services || roleRes.all_services || [];
        setAllServices(allSvcs);
        const rawAssignable = accRes.assignable_services || roleRes.assignable_services;
        if (Array.isArray(rawAssignable) && rawAssignable.length > 0) {
          setAssignableServices(rawAssignable.filter((s: any) => s.id !== "admin"));
        } else {
          const ownerAllowed: string[] = currentUser?.allowed_services || [];
          setAssignableServices(
            allSvcs.filter(
              (s: any) =>
                s.id !== "admin" &&
                (currentUser?.role_code === "super_admin" || s.id === "email" || ownerAllowed.includes(s.id))
            )
          );
        }
        setRoles(roleRes.roles || []);
        setPermissionCategories(roleRes.permission_categories || []);
        setPermissionsCatalog(roleRes.permissions_catalog || []);
        setOutbox(outRes.emails || []);
        setSmtpConfigured(Boolean(outRes.smtp_configured));
      }
    } catch (e: any) {
      onNotify(`Yüklənmə xətası: ${e?.message}`);
    }
  }, [canManageEmployees, onlyMyCreated, showDeleted, currentUser, onNotify]);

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
        email: res.email_sent_to || res.account.primary_email || res.account.email,
        role: "Şirkət Sahibkarı (Owner)",
        deliveryStatus: res.email_delivery_status,
      });
      setOwnerCompany("");
      setOwnerName("");
      setOwnerEmail("");
      setOwnerPersonalEmail("");
      setOwnerPhone("+994 ");
      await loadAll();
      onNotify(
        `Sahibkar hesabı yaradıldı və şifrə təyin etmə linki əsas e-poçta (${res.email_sent_to || res.account.email}) göndərildi.`
      );
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingEmp(true);
    try {
      const selectedWithEmail = Array.from(new Set(["email", ...empServices.filter((s) => s !== "admin")]));
      const res = await apiFetch<any>("/api/v1/auth/accounts/employee", {
        method: "POST",
        body: JSON.stringify({
          full_name: empName,
          email: empEmail,
          personal_email: empPersonalEmail,
          phone: empPhone,
          department: empDept,
          position: empPos,
          role_code: empRoleCode || "dispatcher",
          custom_allowed_services: selectedWithEmail.length > 1 ? selectedWithEmail : [],
          custom_allowed_sections: empSectionOverrides,
        }),
      });
      setShowCreateEmp(false);
      setEmpName("");
      setEmpEmail("");
      setEmpPersonalEmail("");
      setEmpPhone("+994 ");
      setEmpPos("");
      setEmpRoleCode("dispatcher");
      setEmpServices(["email"]);
      setEmpSectionOverrides({});
      await loadAll();

      if (res.otp_required || res.account?.status === "pending_otp" || !res.account?.email_verified) {
        setOtpError(null);
        setOtpCode("");
        setOtpTarget({
          id: res.account.id,
          full_name: res.account.full_name,
          email: res.account.email,
          personal_email: res.primary_email || res.account.personal_email || res.account.email,
          position: res.account.position,
        });
        onNotify(
          `6 rəqəmli OTP kodu göndərildi (${res.primary_email || res.account.personal_email}). Kodu daxil edib təsdiqlədikdən sonra şifrə linki əməkdaşın şəxsi mailinə göndəriləcək.`
        );
      } else if (res.invite_sent) {
        const dest = res.primary_email || res.account.primary_email || res.account.personal_email || res.account.email;
        setLatestInvite({
          name: res.account.full_name,
          email: dest,
          role: res.account.position || res.account.role_name,
          deliveryStatus: res.email_delivery_status,
        });
        onNotify(`Əməkdaş hesabı yaradıldı və şifrə təyin etmə linki əsas e-poçta (${dest}) göndərildi.`);
      }
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    } finally {
      setCreatingEmp(false);
    }
  };

  const handleVerifyEmployeeOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpTarget) return;
    setOtpSubmitting(true);
    setOtpError(null);
    try {
      const res = await apiFetch<any>(`/api/v1/auth/accounts/${otpTarget.id}/verify-otp`, {
        method: "POST",
        body: JSON.stringify({ code: otpCode.trim() }),
      });
      const doneTarget = otpTarget;
      setOtpTarget(null);
      setOtpCode("");
      const sentEmail = res.personal_email || doneTarget.personal_email;
      setLatestInvite({
        name: doneTarget.full_name,
        email: sentEmail,
        role: doneTarget.position || "Əməkdaş",
        deliveryStatus: res.email_delivery_status,
      });
      await loadAll();
      onNotify(
        res.message ||
          `OTP təsdiqləndi! Şifrə təyin etmə linki istifadəçinin əsas e-poçt ünvanına (${sentEmail}) göndərildi.`
      );
    } catch (e: any) {
      setOtpError(e?.message || "OTP kodu yanlışdır və ya müddəti bitib.");
    } finally {
      setOtpSubmitting(false);
    }
  };

  const handleAssignUserRole = async (acc: any, nextRoleCode: string) => {
    try {
      await apiFetch(`/api/v1/auth/accounts/${acc.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          role_code: nextRoleCode,
          extra_permissions: [],
          revoked_permissions: [],
        }),
      });
      await loadAll();
      const rName = roles.find((r) => r.code === nextRoleCode)?.name || nextRoleCode;
      onNotify(`${acc.full_name} üçün rol yeniləndi: ${rName}`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleSaveCompanyScope = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scopeTarget) return;
    setScopeSaving(true);
    try {
      await apiFetch(`/api/v1/admin/companies/user-scope/${scopeTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({ allowed_company_ids: scopeSelectedIds }),
      });
      const label =
        scopeSelectedIds.length === 0
          ? "Holdinq (Bütün şirkətlər)"
          : scopeSelectedIds
              .map((cid) => companies.find((c) => c.id === cid)?.short_name || companies.find((c) => c.id === cid)?.code || cid)
              .join(", ");
      setScopeTarget(null);
      await loadAll();
      await reloadCompanies();
      onNotify(`${scopeTarget.full_name} üçün şirkət giriş icazəsi yeniləndi: ${label} ✓`);
    } catch (err: any) {
      onNotify(`Şirkət icazəsi yenilənmədi: ${err?.message || "Naməlum xəta"}`);
    } finally {
      setScopeSaving(false);
    }
  };

  const handleSaveEmployeeServices = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSvcTarget) return;
    try {
      const selectedRoleObj = roles.find((r) => r.code === editRoleCode);
      const roleBaseSet = new Set<string>(selectedRoleObj?.permissions_json || []);
      const desiredSet = new Set<string>(editEffectivePerms);
      const extra_permissions = editEffectivePerms.filter((k) => !roleBaseSet.has(k));
      const revoked_permissions = Array.from(roleBaseSet).filter((k) => !desiredSet.has(k));

      await apiFetch(`/api/v1/auth/accounts/${editSvcTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          role_code: editRoleCode,
          extra_permissions,
          revoked_permissions,
          custom_allowed_sections: editSvcSections,
        }),
      });
      setEditSvcTarget(null);
      setEditSvcSections({});
      await loadAll();
      onNotify(`${editSvcTarget.full_name} üçün rol və ${editEffectivePerms.length} atomar icazə yadda saxlanıldı.`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  const handleResendLink = async (acc: any, purpose: "invite" | "reset") => {
    try {
      const res = await apiFetch<any>(`/api/v1/auth/accounts/${acc.id}/resend-invite?purpose=${purpose}`, {
        method: "POST",
      });
      const dest = res.email || acc.primary_email || acc.personal_email || acc.email;
      setLatestInvite({
        name: acc.full_name,
        email: dest,
        role: acc.position || acc.role_name,
        deliveryStatus: res.email_delivery_status,
      });
      await loadAll();
      onNotify(res.message || `Şifrə linki istifadəçinin əsas e-poçt ünvanına (${dest}) göndərildi.`);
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
        avatar_url: profAvatar,
      }),
    });
    onUserUpdated();
    onNotify("Profil məlumatlarınız (şəkil və şəxsi e-poçt daxil) yeniləndi ✓");
  };

  const handleAvatarFileSelected = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      onNotify("Zəhmət olmasa şəkil faylı (JPG, PNG, WebP) seçin.");
      return;
    }
    setAvatarBusy(true);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        try {
          const size = 200;
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            const minDim = Math.min(img.width, img.height);
            const sx = (img.width - minDim) / 2;
            const sy = (img.height - minDim) / 2;
            ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
            const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
            setProfAvatar(dataUrl);
            await apiFetch("/api/v1/auth/me", {
              method: "PATCH",
              body: JSON.stringify({ avatar_url: dataUrl }),
            });
            onUserUpdated();
            onNotify("Profil şəkliniz yeniləndi ✓");
          }
        } catch (err: any) {
          onNotify(`Şəkil yadda saxlanılmadı: ${err?.message || "xəta"}`);
        } finally {
          setAvatarBusy(false);
        }
      };
      img.onerror = () => {
        setAvatarBusy(false);
        onNotify("Şəkil oxuna bilmədi.");
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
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
      const res = await apiFetch<any>(`/api/v1/auth/accounts/${acc.id}/resend-otp`, {
        method: "POST",
      });
      setOtpError(null);
      setOtpCode("");
      setOtpTarget({
        id: acc.id,
        full_name: acc.full_name || acc.email,
        email: acc.email,
        personal_email: acc.primary_email || acc.personal_email || acc.email,
        position: acc.position,
      });
      onNotify(
        res?.message ||
          `Yeni 6 rəqəmli qeydiyyat OTP kodu ${acc.primary_email || acc.personal_email || acc.email} ünvanına göndərildi — kodu açılan pəncərədə daxil edin.`
      );
    } catch (e: any) {
      onNotify(`OTP xətası: ${e?.message}`);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      {!isTableOnly && !profileOnly && (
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
      )}

      {/* Latest Password Link Dispatched Confirmation (NO secret link exposed to owner!) */}
      {latestInvite && (
        <div className="p-4 rounded-[12px] bg-[#DDF32C]/25 border-2 border-[#1E1E1E] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="text-[12.5px] font-bold text-[#1E1E1E] flex items-center gap-1.5">
              <Mail className="w-4 h-4 shrink-0" />
              <span>
                Şifrə Linki Göndərildi: {latestInvite.name} ({latestInvite.role})
              </span>
            </div>
            <div className="text-[11.5px] text-[#333333]">
              Birdəfəlik şifrə təyin etmə linki təhlükəsizlik səbəbilə burada göstərilmir — birbaşa istifadəçinin əsas e-poçt ünvanına (
              <b className="font-mono">{latestInvite.email}</b>) göndərildi.
              {latestInvite.deliveryStatus === "smtp_failed" && (
                <span className="ml-2 text-red-700 font-semibold">(SMTP xətası — server SMTP ayarlarını yoxlayın)</span>
              )}
            </div>
          </div>
          <button onClick={() => setLatestInvite(null)} className="p-1 cursor-pointer shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* PENDING OTP VERIFICATION BANNER — ALWAYS VISIBLE IN BOTH OPERATIONS & TABLE MODES */}
      {!profileOnly && canManageEmployees && (() => {
        const pendingOtpUsers = accounts.filter(
          (a) => a.status === "pending_otp" || (a.status === "pending_password" && !a.email_verified)
        );
        if (pendingOtpUsers.length === 0) return null;
        return (
          <div className="p-4 rounded-[14px] bg-[#1E1E1E] text-white border-2 border-[#DDF32C] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-bold text-[#DDF32C]">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>OTP Təsdiqi Gözləyən Hesablar ({pendingOtpUsers.length})</span>
              </div>
              <span className="text-[11px] text-[#CFCFD8]">
                6 rəqəmli OTP kodunu daxil edib təsdiqlədikdən sonra şifrə təyin etmə linki göndərilir.
              </span>
            </div>
            <div className="space-y-2">
              {pendingOtpUsers.map((u) => (
                <div
                  key={u.id}
                  className="p-3 rounded-[10px] bg-white/10 flex flex-wrap items-center justify-between gap-2.5 text-[12px]"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white">{u.full_name}</div>
                    <div className="text-[11px] text-[#CFCFD8] font-mono truncate">
                      {u.email} · Şəxsi e-poçt: {u.primary_email || u.personal_email || u.email}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setOtpError(null);
                        setOtpCode("");
                        setOtpTarget({
                          id: u.id,
                          full_name: u.full_name,
                          email: u.email,
                          personal_email: u.primary_email || u.personal_email || u.email,
                          position: u.position,
                        });
                      }}
                      className="uyol-btn-primary px-3.5 py-1.5 text-[11.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" /> OTP Kodunu Daxil Et &amp; Təsdiqlə
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResendOtp(u)}
                      className="px-3 py-1.5 rounded-[9px] bg-white/15 hover:bg-white/25 text-white text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Send className="w-3 h-3" /> Yenidən OTP Göndər
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Sub-Tabs */}
      {!isTableOnly && !profileOnly && (
      <div className="uyol-card p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {canManageEmployees && (
            <>
              {!isOpsOnly && (
                <button
                  onClick={() => setTab("accounts")}
                  className={`px-3.5 py-2 rounded-[9px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    tab === "accounts" ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333333]"
                  }`}
                >
                  <Users className="w-3.5 h-3.5" /> İstifadəçi Hesabları ({accounts.length})
                </button>
              )}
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
      )}

      {isOpsOnly && canManageEmployees && (
        <SplitTableRedirectCard
          title="İstifadəçi Hesabları Cədvəli"
          count={accounts.length}
          tableId="admin_accounts"
          description="Bütün istifadəçi hesabları, rol dəyişikliyi, şifrə sıfırlama və silmə/bərpa əməliyyatları «Cədvəllər hissəsi»-ndə yerləşir."
        />
      )}

      {/* TAB 1: ACCOUNTS TABLE */}
      {(isTableOnly || (!isOpsOnly && tab === "accounts")) && canManageEmployees && (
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
                  <th className="px-4 py-3">Vəzifə &amp; Servislər</th>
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
                      {companies.length > 0 && acc.role_code !== "super_admin" && acc.role_code !== "owner" && acc.status !== "deleted" && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          {Array.isArray(acc.allowed_company_ids) && acc.allowed_company_ids.length > 0 ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                              <Lock className="w-2.5 h-2.5" />
                              {acc.allowed_company_ids
                                .map((cid: string) => companies.find((c) => c.id === cid)?.code || cid.slice(0, 6))
                                .join(", ")}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EFEFF5] text-[#555555] text-[10px] font-semibold">
                              <Building2 className="w-2.5 h-2.5" /> Holdinq (Hamısı)
                            </span>
                          )}
                          {(isOwnerOrSuper || canManageEmployees) && (
                            <button
                              type="button"
                              onClick={() => {
                                setScopeTarget(acc);
                                setScopeSelectedIds(Array.isArray(acc.allowed_company_ids) ? acc.allowed_company_ids : []);
                              }}
                              className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] text-[10px] font-bold hover:opacity-90 cursor-pointer"
                            >
                              + MMC təyin et
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {acc.role_code === "super_admin" || acc.role_code === "owner" ? (
                        <span className="px-2.5 py-1 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[10.5px] font-bold">
                          {acc.role_name}
                        </span>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <select
                              value={acc.role_code || "dispatcher"}
                              disabled={acc.status === "deleted"}
                              onChange={(e) => handleAssignUserRole(acc, e.target.value)}
                              className="uyol-input px-2 py-1 text-[11.5px] font-semibold max-w-[210px] cursor-pointer"
                              title="İstifadəçiyə rol təyin et (Admin, Mühasib, Hüquqşünas və s.)"
                            >
                              {roles
                                .filter((r) => {
                                  if (r.code === "super_admin" || r.code === "owner") return false;
                                  if (r.is_admin_role && !currentUser?.permissions?.can_assign_admins && !isOwnerOrSuper) {
                                    return r.code === acc.role_code;
                                  }
                                  return true;
                                })
                                .map((r) => (
                                  <option key={r.code} value={r.code}>
                                    {r.name}
                                  </option>
                                ))}
                            </select>
                            {acc.is_admin && (
                              <span className="px-1.5 py-0.5 rounded bg-[#DDF32C] text-[#1E1E1E] text-[9.5px] font-bold">
                                Admin
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded bg-[#EFEFF5] text-[#333333] text-[10.5px] font-semibold">
                              {(acc.action_permissions || []).length} atomar icazə
                            </span>
                            {(acc.extra_permissions?.length > 0 || acc.revoked_permissions?.length > 0) && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                                Fərdi (+{acc.extra_permissions?.length || 0} / -{acc.revoked_permissions?.length || 0})
                              </span>
                            )}
                            {acc.status !== "deleted" && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditSvcTarget(acc);
                                  setEditRoleCode(acc.role_code || "dispatcher");
                                  setEditEffectivePerms(Array.isArray(acc.action_permissions) ? acc.action_permissions : []);
                                  const existing = (acc.custom_allowed_services?.length
                                    ? acc.custom_allowed_services
                                    : acc.allowed_services || []
                                  ).filter((x: string) => x !== "admin");
                                  setEditSvcSelection(Array.from(new Set(["email", ...existing])));
                                  setEditSvcSections({ ...(acc.custom_allowed_sections || {}) });
                                }}
                                className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] text-[10.5px] font-semibold cursor-pointer hover:opacity-90"
                                title="Əməkdaşın rol və fərdi icazələrini tənzimlə"
                              >
                                İcazələri Tənzimlə
                              </button>
                            )}
                          </div>
                        </div>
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
                            {(acc.status === "pending_otp" || (acc.status === "pending_password" && !acc.email_verified)) && (
                              <>
                                <button
                                  onClick={() => {
                                    setOtpError(null);
                                    setOtpCode("");
                                    setOtpTarget({
                                      id: acc.id,
                                      full_name: acc.full_name,
                                      email: acc.email,
                                      personal_email: acc.primary_email || acc.personal_email || acc.email,
                                      position: acc.position,
                                    });
                                  }}
                                  className="uyol-btn-primary px-2.5 py-1 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  title="6 rəqəmli OTP kodunu daxil edib təsdiqlə və şifrə linki göndər"
                                >
                                  <ShieldCheck className="w-3 h-3" /> OTP Təsdiqlə
                                </button>
                                <button
                                  onClick={() => handleResendOtp(acc)}
                                  className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                  title="primaryEmail-ə yeni 6 rəqəmli OTP göndər"
                                >
                                  <Send className="w-3 h-3" /> OTP Göndər
                                </button>
                              </>
                            )}
                            {acc.status !== "pending_otp" && (
                              <button
                                onClick={() =>
                                  handleResendLink(acc, acc.status === "pending_password" ? "invite" : "reset")
                                }
                                className="uyol-btn-secondary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                title={`Şifrə linkini istifadəçinin əsas e-poçtuna (${acc.primary_email || acc.personal_email || acc.email}) göndər`}
                              >
                                <Send className="w-3 h-3" /> Şifrə Linki Göndər
                              </button>
                            )}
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

      {/* TAB 2: GRANULAR ROLES & ATOMIC PERMISSIONS STUDIO */}
      {!isTableOnly && tab === "roles" && canManageEmployees && (
        <RolesAndPermissionsPanel
          roles={roles}
          categories={permissionCategories}
          catalog={permissionsCatalog}
          canAssignAdmins={Boolean(isOwnerOrSuper || currentUser?.permissions?.can_assign_admins)}
          isSuperAdmin={currentUser?.role_code === "super_admin"}
          onReload={loadAll}
          onNotify={onNotify}
        />
      )}

      {/* TAB 3: EMAIL OUTBOX (Audit Log Cards — NO raw table in Operations, NO secret password links shown!) */}
      {!isTableOnly && tab === "outbox" && canManageEmployees && (
        <div className="space-y-3">
          <div className="uyol-card p-3.5 text-[12px] flex flex-wrap items-center justify-between gap-2">
            <span>
              E-poçt Göndəriş Rejimi:{" "}
              <b>{smtpConfigured ? "SMTP Serveri Aktivdir ✓" : "SMTP konfiqurasiya edilməyib (.env.prod SMTP_HOST təyin edin)"}</b>
            </span>
            <span className="text-[11px] text-[#555555]">
              Təhlükəsizlik səbəbilə şifrə linkləri gizlidir və yalnız istifadəçinin əsas e-poçt ünvanına göndərilir.
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {outbox.length === 0 ? (
              <div className="uyol-card p-8 text-center text-[12.5px] text-[#666666] md:col-span-2">
                Hələ dəvət e-poçtu göndərilməyib.
              </div>
            ) : (
              outbox.map((em) => (
                <div key={em.id} className="uyol-card p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="font-semibold text-[13px] text-[#1E1E1E]">{em.recipient_name}</div>
                    <div className="text-[11.5px] font-mono text-[#555555] truncate">
                      {em.recipient_email} · {em.recipient_role}
                    </div>
                    <div className="text-[12px] text-[#333333]">{em.subject}</div>
                  </div>
                  <div className="text-right shrink-0 space-y-1.5">
                    <div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                          em.delivery_status === "smtp_sent"
                            ? "bg-emerald-100 text-emerald-800"
                            : em.delivery_status === "smtp_failed"
                              ? "bg-red-100 text-red-800"
                              : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {em.delivery_status === "smtp_sent"
                          ? "E-poçta Göndərildi ✓"
                          : em.delivery_status === "smtp_failed"
                            ? "Göndəriş Xətası"
                            : "SMTP Gözləyir"}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-[#666666]">
                      {String(em.created_at || "").slice(0, 16).replace("T", " ")}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: MY ACCOUNT & SECURITY (Every Logged-In User!) */}
      {!isTableOnly && tab === "profile" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form onSubmit={handleSaveProfile} className="uyol-card p-5 space-y-3.5 text-[12.5px]">
            <h3 className="text-[15px] font-semibold text-[#1E1E1E]">Şəxsi Profil Məlumatları</h3>
            {/* Profile Photo Uploader */}
            <div className="flex flex-wrap items-center gap-3.5 p-3 rounded-[12px] bg-[#F8F9FC] border border-[#E6E8F0]">
              {profAvatar ? (
                <img
                  src={profAvatar}
                  alt={profName || "Profil"}
                  className="w-14 h-14 rounded-full object-cover border-2 border-[#1E1E1E]"
                />
              ) : (
                <div className="w-14 h-14 rounded-full bg-[#1E1E1E] text-[#DDF32C] font-extrabold text-[18px] flex items-center justify-center shrink-0">
                  {(profName || currentUser?.email || "U")
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w: string) => w[0])
                    .join("")
                    .toUpperCase()}
                </div>
              )}
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="text-[12px] font-bold text-[#1E1E1E]">Profil Şəkli</div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] font-semibold cursor-pointer">
                    {avatarBusy ? "Yüklənir..." : profAvatar ? "Şəkli Dəyiş" : "Şəkil Yüklə"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      disabled={avatarBusy}
                      onChange={(e) => handleAvatarFileSelected(e.target.files?.[0] || null)}
                    />
                  </label>
                  {profAvatar && (
                    <button
                      type="button"
                      onClick={async () => {
                        setProfAvatar("");
                        await apiFetch("/api/v1/auth/me", {
                          method: "PATCH",
                          body: JSON.stringify({ avatar_url: "" }),
                        });
                        onUserUpdated();
                        onNotify("Profil şəkli silindi.");
                      }}
                      className="px-2.5 py-1.5 rounded-[8px] text-[11.5px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      Şəkli Sil
                    </button>
                  )}
                </div>
              </div>
            </div>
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

      {/* MODAL: OWNER CREATES EMPLOYEE ACCOUNT (Step 1: Info + Owner-Scoped Services & Sections -> OTP) */}
      {showCreateEmp && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form onSubmit={handleCreateEmployee} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between shrink-0">
              <h4 className="text-[14.5px] font-semibold">Yeni Əməkdaş Hesabı &amp; Paralel E-poçt Yarat</h4>
              <button type="button" onClick={() => setShowCreateEmp(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3.5 text-[12.5px] overflow-y-auto">
              <div className="p-3 rounded-[10px] bg-[#F2F2F7] text-[11.5px] text-[#333333] leading-relaxed">
                <b>Addım 1/2:</b> Hesab yaradıldıqda 6 rəqəmli <b>OTP kodu</b> göndərilir. Sahibkar OTP-ni təsdiqlədikdən sonra əməkdaşın <b>şəxsi e-poçtuna</b> şifrə təyin etmə linki göndəriləcək.
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input value={empName} onChange={(e) => setEmpName(e.target.value)} placeholder="Ad Soyad *" className="uyol-input px-3 py-2" required />
                <input type="email" value={empEmail} onChange={(e) => setEmpEmail(e.target.value)} placeholder="Korporativ E-poçt (ad@uyol.app) *" className="uyol-input px-3 py-2" required />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="email"
                  value={empPersonalEmail}
                  onChange={(e) => setEmpPersonalEmail(e.target.value)}
                  placeholder="Şəxsi E-poçt (OTP və şifrə linki üçün) *"
                  className="uyol-input px-3 py-2"
                  required
                />
                <input value={empPhone} onChange={(e) => setEmpPhone(e.target.value)} placeholder="Telefon" className="uyol-input px-3 py-2" />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input value={empDept} onChange={(e) => setEmpDept(e.target.value)} placeholder="Şöbə (məs: Əməliyyat)" className="uyol-input px-3 py-2" />
                <input value={empPos} onChange={(e) => setEmpPos(e.target.value)} placeholder="Vəzifə (məs: Dispetçer, Mühasib) *" className="uyol-input px-3 py-2" required />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#555555] mb-1">
                  Təyin ediləcək Rol (icazələr avtomatik bu roldan gəlir):
                </label>
                <select
                  value={empRoleCode}
                  onChange={(e) => setEmpRoleCode(e.target.value)}
                  className="uyol-input w-full px-3 py-2 text-[12.5px] font-semibold"
                >
                  {roles
                    .filter((r) => {
                      if (r.code === "super_admin" || r.code === "owner") return false;
                      if (r.is_admin_role && !currentUser?.permissions?.can_assign_admins && !isOwnerOrSuper) {
                        return false;
                      }
                      return true;
                    })
                    .map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.name} ({r.permission_count || r.permissions_json?.length || 0} icazə)
                      </option>
                    ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={creatingEmp}
                className="uyol-btn-primary w-full py-2.5 text-[13px] font-semibold cursor-pointer disabled:opacity-60"
              >
                {creatingEmp ? "Yaradılır..." : "Əməkdaşı Yarat & OTP Göndər"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: STEP 2 — OWNER ENTERS & VERIFIES 6-DIGIT OTP -> SENDS PASSWORD LINK TO PERSONAL EMAIL */}
      {otpTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleVerifyEmployeeOtp} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14.5px] font-semibold inline-flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#DDF32C]" />
                <span>Addım 2/2: OTP Təsdiqi</span>
              </h4>
              <button type="button" onClick={() => setOtpTarget(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4 text-[12.5px]">
              <div className="p-3.5 rounded-[10px] bg-[#F2F2F7] space-y-1">
                <div className="font-bold text-[#1E1E1E]">{otpTarget.full_name}</div>
                <div className="text-[11.5px] text-[#555555]">
                  Korporativ: <span className="font-mono text-[#1E1E1E]">{otpTarget.email}</span>
                </div>
                <div className="text-[11.5px] text-[#555555]">
                  Şəxsi e-poçt: <span className="font-mono font-semibold text-emerald-800">{otpTarget.personal_email}</span>
                </div>
              </div>

              <p className="text-[12px] text-[#444444] leading-relaxed">
                Göndərilən <b>6 rəqəmli OTP kodunu</b> aşağıya daxil edib təsdiqləyin. Təsdiqləndikdən dərhal sonra əməkdaşın şəxsi e-poçt ünvanına (
                <b className="font-mono">{otpTarget.personal_email}</b>) şifrə təyin etmə linki göndəriləcək.
              </p>

              {otpError && (
                <div className="p-3 rounded-[9px] bg-red-50 border border-red-300 text-red-900 text-[12px]">
                  {otpError}
                </div>
              )}

              <div>
                <label className="block text-[11.5px] font-semibold text-[#1E1E1E] mb-1">6 Rəqəmli OTP Kodu *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="Məs: 482910"
                  className="uyol-input w-full px-4 py-3 text-center text-[20px] font-mono tracking-[0.35em] font-bold"
                  required
                  autoFocus
                />
              </div>

              <div className="space-y-2">
                <button
                  type="submit"
                  disabled={otpSubmitting || otpCode.trim().length < 4}
                  className="uyol-btn-primary w-full py-2.5 text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {otpSubmitting ? "Təsdiqlənir..." : "OTP-ni Təsdiqlə & Şifrə Linki Göndər"}
                </button>
                <button
                  type="button"
                  onClick={() => handleResendOtp({ id: otpTarget.id, primary_email: otpTarget.personal_email, email: otpTarget.email })}
                  className="uyol-btn-secondary w-full py-2 text-[12px] cursor-pointer"
                >
                  OTP Kodunu Yenidən Göndər
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: EDIT EXISTING EMPLOYEE ROLE & GRANULAR PERMISSIONS */}
      {editSvcTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEmployeeServices} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between shrink-0">
              <h4 className="text-[14.5px] font-semibold">Rol &amp; Fərdi İcazələr: {editSvcTarget.full_name}</h4>
              <button type="button" onClick={() => setEditSvcTarget(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-4 text-[12.5px] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-[#555555] mb-1">Əsas Rol</label>
                  <select
                    value={editRoleCode}
                    onChange={(e) => {
                      const nextCode = e.target.value;
                      setEditRoleCode(nextCode);
                      const roleObj = roles.find((r) => r.code === nextCode);
                      if (roleObj && Array.isArray(roleObj.permissions_json)) {
                        setEditEffectivePerms(roleObj.permissions_json);
                      }
                    }}
                    className="uyol-input w-full px-3 py-2 font-semibold"
                  >
                    {roles
                      .filter((r) => {
                        if (r.code === "super_admin" || r.code === "owner") return false;
                        if (r.is_admin_role && !currentUser?.permissions?.can_assign_admins && !isOwnerOrSuper) {
                          return r.code === editRoleCode;
                        }
                        return true;
                      })
                      .map((r) => (
                        <option key={r.code} value={r.code}>
                          {r.name}
                        </option>
                      ))}
                  </select>
                </div>
                <p className="text-[11px] text-[#555555]">
                  Rol seçdikdə onun bütün icazələri yüklənir. Aşağıdan istənilən konkret icazəni (məs: <b>Balans</b>, <b>Maaş köçürmə</b>, <b>Müqavilə</b>) fərdi əlavə edib-çıxara bilərsiniz.
                </p>
              </div>

              <PermissionChecklistEditor
                categories={permissionCategories}
                catalog={permissionsCatalog}
                selectedKeys={editEffectivePerms}
                onChange={setEditEffectivePerms}
                hideAdminCategory={!(isOwnerOrSuper || currentUser?.permissions?.can_assign_admins)}
                maxHeightClass="max-h-[400px]"
              />

              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] font-semibold cursor-pointer">
                Rol &amp; İcazələri Yadda Saxla ({editEffectivePerms.length} icazə)
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: VARIANT 3 USER COMPANY SCOPE (Single-Company Isolation / Holding Access) */}
      {scopeTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form onSubmit={handleSaveCompanyScope} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold inline-flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#DDF32C]" />
                <span>İcazəli Şirkətlər (Company Scope)</span>
              </h4>
              <button type="button" onClick={() => setScopeTarget(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-[12px]">
              <div className="p-3 rounded-[10px] bg-[#F2F2F7]">
                <div className="font-bold text-[#1E1E1E]">{scopeTarget.full_name}</div>
                <div className="text-[11px] text-[#555555]">
                  {scopeTarget.email} · {scopeTarget.role_name}
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex items-start gap-2.5 p-2.5 rounded-[10px] border border-[#E6E6E6] bg-white cursor-pointer">
                  <input
                    type="radio"
                    name="companyScopeMode"
                    checked={scopeSelectedIds.length === 0}
                    onChange={() => setScopeSelectedIds([])}
                    className="mt-0.5"
                  />
                  <div>
                    <div className="font-bold text-[#1E1E1E]">Holdinq Rejimi (Bütün Şirkətlər)</div>
                    <div className="text-[11px] text-[#555555]">
                      İstifadəçi bütün hüquqi şəxslər arasında keçid edə və vahid holdinq cədvəllərini görə bilər.
                    </div>
                  </div>
                </label>

                <div className="p-3 rounded-[10px] border border-amber-300 bg-amber-50/50 space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-[#1E1E1E]">
                    <Lock className="w-3.5 h-3.5 text-amber-700" />
                    <span>Konkret Şirkətlərlə Məhdudlaşdır (Yoxlama / İzolyasiya)</span>
                  </div>
                  <p className="text-[11px] text-[#555555]">
                    Yalnız aşağıda seçilən şirkətlərin məlumatları bu istifadəçiyə görünəcək. Digər şirkətlər tam gizlənəcək!
                  </p>
                  <div className="space-y-1.5 max-h-[200px] overflow-y-auto pt-1">
                    {companies.map((c) => {
                      const checked = scopeSelectedIds.includes(c.id);
                      return (
                        <label
                          key={c.id}
                          className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-[8px] border cursor-pointer ${
                            checked ? "bg-white border-[#1E1E1E]" : "bg-white/60 border-[#E6E6E6]"
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setScopeSelectedIds((prev) => Array.from(new Set([...prev, c.id])));
                                } else {
                                  setScopeSelectedIds((prev) => prev.filter((id) => id !== c.id));
                                }
                              }}
                            />
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                            <span className="font-semibold text-[#1E1E1E] truncate">{c.name}</span>
                          </span>
                          <span className="font-mono text-[10.5px] text-[#555555] shrink-0">
                            {c.code}{c.voen ? ` · ${c.voen}` : ""}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setScopeTarget(null)} className="uyol-btn-secondary px-3.5 py-2 cursor-pointer">
                  Ləğv et
                </button>
                <button type="submit" disabled={scopeSaving} className="uyol-btn-primary px-4 py-2 font-bold cursor-pointer">
                  {scopeSaving ? "Saxlanılır..." : "Şirkət İcazəsini Saxla"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
