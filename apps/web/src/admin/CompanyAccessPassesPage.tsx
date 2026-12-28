"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Grid2x2,
  IdCard,
  KeyRound,
  Layers,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  Users,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useCompanyContext } from "@/erp/CompanyContext";
import {
  PermissionChecklistEditor,
  type AtomicPermission,
  type PermissionCategory,
} from "@/admin/RolesAndPermissionsPanel";
import {
  QUICK_MODULE_TOGGLES,
  type QuickModuleToggle,
  type UserCompanyMembershipItem,
} from "@/admin/UserCompanyAccessStudio";

interface DraftPass {
  is_active: boolean;
  role_code: string;
  position_title: string;
  effective_permissions: string[];
}

export function CompanyAccessPassesPage({
  currentUser,
  onNotify,
  onOpenCompanies,
}: {
  currentUser: any;
  onNotify: (msg: string) => void;
  onOpenCompanies?: () => void;
}) {
  const { companies, reloadCompanies } = useCompanyContext();

  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [permissionCategories, setPermissionCategories] = useState<PermissionCategory[]>([]);
  const [permissionsCatalog, setPermissionsCatalog] = useState<AtomicPermission[]>([]);

  // View & Filter state
  const [viewMode, setViewMode] = useState<"studio" | "matrix">("studio");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCompanyId, setFilterCompanyId] = useState<string>("ALL");
  const [filterMode, setFilterMode] = useState<"all" | "multi" | "custom">("all");

  // Selected employee & inline pass drafts
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [passes, setPasses] = useState<Record<string, DraftPass>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [expandedAtomicsCid, setExpandedAtomicsCid] = useState<string | null>(null);
  const [highlightedCid, setHighlightedCid] = useState<string | null>(null);

  const isOwnerOrSuper =
    currentUser?.role_code === "super_admin" || currentUser?.role_code === "owner";
  const canAssignAdmins = Boolean(isOwnerOrSuper || currentUser?.permissions?.can_assign_admins);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [accRes, roleRes] = await Promise.all([
        apiFetch<any>("/api/v1/auth/accounts"),
        apiFetch<any>("/api/v1/auth/roles"),
      ]);
      const rawAccs: any[] = Array.isArray(accRes?.accounts) ? accRes.accounts : [];
      const activeEmployees = rawAccs.filter(
        (u) => u.status !== "deleted" && u.role_code !== "super_admin" && u.role_code !== "owner"
      );
      setAccounts(activeEmployees);
      setRoles(Array.isArray(roleRes?.roles) ? roleRes.roles : []);
      setPermissionCategories(
        Array.isArray(roleRes?.permission_categories) ? roleRes.permission_categories : []
      );
      setPermissionsCatalog(
        Array.isArray(roleRes?.permissions_catalog) ? roleRes.permissions_catalog : []
      );
      setSelectedUserId((prev) => {
        if (prev && activeEmployees.some((u) => u.id === prev)) return prev;
        return activeEmployees[0]?.id || "";
      });
    } catch (err: any) {
      onNotify(`Məlumatlar yüklənmədi: ${err?.message || "xəta"}`);
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectableRoles = useMemo(
    () =>
      roles.filter((r) => {
        if (r.code === "super_admin" || r.code === "owner") return false;
        if (r.is_admin_role && !canAssignAdmins) return false;
        return true;
      }),
    [roles, canAssignAdmins]
  );

  const getRoleBasePerms = useCallback(
    (roleCode: string): string[] => {
      const r = roles.find((x) => x.code === roleCode);
      return Array.isArray(r?.permissions_json) ? r.permissions_json : [];
    },
    [roles]
  );

  const getRoleName = useCallback(
    (roleCode: string): string => roles.find((r) => r.code === roleCode)?.name || roleCode,
    [roles]
  );

  // Resolve effective active company memberships for any employee (fallback to default/legacy)
  const getUserActiveMemberships = useCallback(
    (u: any): UserCompanyMembershipItem[] => {
      if (Array.isArray(u.company_memberships) && u.company_memberships.length > 0) {
        return u.company_memberships.filter((m: any) => m.is_active);
      }
      const legacyScope: string[] = Array.isArray(u.allowed_company_ids) ? u.allowed_company_ids : [];
      if (legacyScope.length > 0) {
        return legacyScope.map((cid) => ({
          company_id: cid,
          is_active: true,
          role_code: u.role_code || "dispatcher",
          position_title: u.position || "",
          extra_permissions: u.extra_permissions || [],
          revoked_permissions: u.revoked_permissions || [],
        }));
      }
      const defCo = companies.find((c) => c.is_default) || companies[0];
      if (!defCo) return [];
      return [
        {
          company_id: defCo.id,
          is_active: true,
          role_code: u.role_code || "dispatcher",
          position_title: u.position || "",
          extra_permissions: u.extra_permissions || [],
          revoked_permissions: u.revoked_permissions || [],
        },
      ];
    },
    [companies]
  );

  const selectedUser = useMemo(
    () => accounts.find((u) => u.id === selectedUserId) || null,
    [accounts, selectedUserId]
  );

  // Build inline pass drafts whenever selectedUser or companies change
  useEffect(() => {
    if (!selectedUser) {
      setPasses({});
      setDirty(false);
      return;
    }
    const existing: UserCompanyMembershipItem[] = Array.isArray(selectedUser.company_memberships)
      ? selectedUser.company_memberships
      : [];
    const byCid = new Map(existing.map((m) => [m.company_id, m]));
    const legacyScope: string[] = Array.isArray(selectedUser.allowed_company_ids)
      ? selectedUser.allowed_company_ids
      : [];
    const defaultRole =
      selectedUser.role_code && selectedUser.role_code !== "owner" && selectedUser.role_code !== "super_admin"
        ? selectedUser.role_code
        : selectableRoles[0]?.code || "dispatcher";
    const defaultUserPerms: string[] = Array.isArray(selectedUser.action_permissions)
      ? selectedUser.action_permissions
      : getRoleBasePerms(defaultRole);

    const nextPasses: Record<string, DraftPass> = {};
    for (const c of companies) {
      const mb = byCid.get(c.id);
      if (mb) {
        const base = new Set(getRoleBasePerms(mb.role_code || defaultRole));
        for (const p of mb.extra_permissions || []) base.add(p);
        for (const p of mb.revoked_permissions || []) base.delete(p);
        nextPasses[c.id] = {
          is_active: Boolean(mb.is_active),
          role_code: mb.role_code || defaultRole,
          position_title: mb.position_title || "",
          effective_permissions: Array.from(base),
        };
      } else {
        const preActive =
          existing.length === 0
            ? legacyScope.length > 0
              ? legacyScope.includes(c.id)
              : Boolean(c.is_default || companies[0]?.id === c.id)
            : false;
        nextPasses[c.id] = {
          is_active: preActive,
          role_code: defaultRole,
          position_title: selectedUser.position || "",
          effective_permissions: [...defaultUserPerms],
        };
      }
    }
    setPasses(nextPasses);
    setDirty(false);
    setExpandedAtomicsCid(null);
  }, [selectedUser, companies, selectableRoles, getRoleBasePerms]);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts.filter((u) => {
      if (q) {
        const hay = `${u.full_name || ""} ${u.email || ""} ${u.position || ""} ${u.role_name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const mbs = getUserActiveMemberships(u);
      if (filterCompanyId !== "ALL" && !mbs.some((m) => m.company_id === filterCompanyId)) {
        return false;
      }
      if (filterMode === "multi" && mbs.length < 2) {
        return false;
      }
      if (filterMode === "custom") {
        const hasDiff =
          mbs.some((m) => (m.extra_permissions?.length || 0) > 0 || (m.revoked_permissions?.length || 0) > 0) ||
          new Set(mbs.map((m) => m.role_code)).size > 1;
        if (!hasDiff) return false;
      }
      return true;
    });
  }, [accounts, searchQuery, filterCompanyId, filterMode, getUserActiveMemberships]);

  // Global KPI metrics
  const kpis = useMemo(() => {
    let multiCount = 0;
    let totalPasses = 0;
    let customDiffUsers = 0;
    for (const u of accounts) {
      const mbs = getUserActiveMemberships(u);
      totalPasses += mbs.length;
      if (mbs.length >= 2) multiCount += 1;
      const hasDiff =
        mbs.some((m) => (m.extra_permissions?.length || 0) > 0 || (m.revoked_permissions?.length || 0) > 0) ||
        new Set(mbs.map((m) => m.role_code)).size > 1;
      if (hasDiff) customDiffUsers += 1;
    }
    return {
      totalEmployees: accounts.length,
      multiCount,
      totalPasses,
      customDiffUsers,
    };
  }, [accounts, getUserActiveMemberships]);

  const updatePass = (cid: string, patch: Partial<DraftPass>) => {
    setDirty(true);
    setPasses((prev) => ({
      ...prev,
      [cid]: {
        ...(prev[cid] || {
          is_active: false,
          role_code: selectedUser?.role_code || "dispatcher",
          position_title: selectedUser?.position || "",
          effective_permissions: [],
        }),
        ...patch,
      },
    }));
  };

  const handleChangeRole = (cid: string, nextRoleCode: string) => {
    updatePass(cid, {
      role_code: nextRoleCode,
      effective_permissions: getRoleBasePerms(nextRoleCode),
    });
  };

  const handleToggleQuickModule = (cid: string, mod: QuickModuleToggle) => {
    const cur = passes[cid];
    if (!cur) return;
    const set = new Set(cur.effective_permissions);
    const hasAny = mod.keys.some((k) => set.has(k));
    if (hasAny) {
      for (const k of mod.keys) set.delete(k);
    } else {
      for (const k of mod.keys) set.add(k);
    }
    updatePass(cid, { effective_permissions: Array.from(set) });
  };

  const handleCopyFromCompany = (targetCid: string, sourceCid: string) => {
    const src = passes[sourceCid];
    if (!src) return;
    updatePass(targetCid, {
      is_active: true,
      role_code: src.role_code,
      position_title: src.position_title,
      effective_permissions: [...src.effective_permissions],
    });
    const srcName = companies.find((c) => c.id === sourceCid)?.name || "Şirkət";
    onNotify(`«${srcName}» səlahiyyətləri kopyalandı — indi istədiyiniz modulu açıb/bağlaya bilərsiniz.`);
  };

  const handleSaveSelectedUser = async () => {
    if (!selectedUser) return;
    const activeEntries = companies.filter((c) => passes[c.id]?.is_active);
    if (activeEntries.length === 0) {
      onNotify("Əməkdaş üçün ən azı 1 şirkət girişi açıq olmalıdır.");
      return;
    }

    setSaving(true);
    try {
      const payloadMemberships = companies.map((c) => {
        const p = passes[c.id];
        const roleCode = p?.role_code || selectedUser.role_code || "dispatcher";
        const baseSet = new Set(getRoleBasePerms(roleCode));
        const eff = p?.effective_permissions || [];
        const effSet = new Set(eff);
        const extra = eff.filter((k) => !baseSet.has(k));
        const revoked = Array.from(baseSet).filter((k) => !effSet.has(k));
        return {
          company_id: c.id,
          is_active: Boolean(p?.is_active),
          role_code: roleCode,
          position_title: (p?.position_title || "").trim(),
          extra_permissions: extra,
          revoked_permissions: revoked,
        };
      });

      await apiFetch(`/api/v1/admin/companies/memberships/user/${encodeURIComponent(selectedUser.id)}`, {
        method: "PUT",
        body: JSON.stringify({ memberships: payloadMemberships }),
      });

      setDirty(false);
      await loadData();
      await reloadCompanies();
      onNotify(
        `${selectedUser.full_name} üçün ${activeEntries.length} şirkətin giriş kartları və özəl icazələri yadda saxlanıldı ✓`
      );
    } catch (err: any) {
      onNotify(`Saxlanılmadı: ${err?.message || "xəta"}`);
    } finally {
      setSaving(false);
    }
  };

  const activePassCountForSelected = companies.filter((c) => passes[c.id]?.is_active).length;

  const getPassModuleState = (mb: UserCompanyMembershipItem, mod: QuickModuleToggle): boolean => {
    const set = new Set(getRoleBasePerms(mb.role_code));
    for (const p of mb.extra_permissions || []) set.add(p);
    for (const p of mb.revoked_permissions || []) set.delete(p);
    return mod.keys.some((k) => set.has(k));
  };

  return (
    <div className="space-y-4 text-[12.5px]">
      {/* DARK EXECUTIVE HERO */}
      <div className="rounded-[18px] bg-[#1E1E1E] text-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#DDF32C] inline-flex items-center gap-1.5">
            <IdCard className="w-3.5 h-3.5" /> ÇOX-ŞİRKƏTLİ GİRİŞ KARTLARI &amp; SƏLAHİYYƏT MƏRKƏZİ
          </div>
          <h2 className="text-[20px] font-extrabold">Şirkət Giriş Kartları</h2>
          <p className="text-[12px] text-[#CFCFD8]">
            Hər əməkdaşın hansı MMC-lərə girişi olacağını və <b>hər şirkət daxilində fərqli rol &amp; modul səlahiyyətlərini</b> idarə edin.
            Məsələn: əməkdaş <b>A şirkətində</b> Maaşlar bölməsini görə bilər, <b>B şirkətində</b> isə yalnız Fakturaları.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[10px] bg-white/10 p-1">
            <button
              type="button"
              onClick={() => setViewMode("studio")}
              className={`px-3 py-1.5 rounded-[8px] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                viewMode === "studio" ? "bg-[#DDF32C] text-[#1E1E1E]" : "text-white/80 hover:text-white"
              }`}
            >
              <IdCard className="w-3.5 h-3.5" /> Giriş Kartları Studiyası
            </button>
            <button
              type="button"
              onClick={() => setViewMode("matrix")}
              className={`px-3 py-1.5 rounded-[8px] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                viewMode === "matrix" ? "bg-[#DDF32C] text-[#1E1E1E]" : "text-white/80 hover:text-white"
              }`}
            >
              <Grid2x2 className="w-3.5 h-3.5" /> Şirkət × Əməkdaş Matrisi
            </button>
          </div>

          {onOpenCompanies && (
            <button
              type="button"
              onClick={onOpenCompanies}
              className="px-3.5 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Building2 className="w-4 h-4 text-[#38BDF8]" /> Şirkətlərim ({companies.length})
            </button>
          )}

          <button
            type="button"
            onClick={loadData}
            className="p-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            title="Yenilə"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* KPI STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="uyol-card p-3.5">
          <div className="text-[11px] font-semibold text-[#64748B] flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#1E1E1E]" /> Aktiv Əməkdaşlar
          </div>
          <div className="text-[22px] font-extrabold text-[#1E1E1E] mt-0.5">{kpis.totalEmployees}</div>
          <div className="text-[11px] text-[#64748B]">Sahibkarlar avtomatik bütün MMC-lərə girir</div>
        </div>
        <div className="uyol-card p-3.5 bg-[#FAFDF0] border-[#DDF32C]">
          <div className="text-[11px] font-semibold text-[#64748B] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#1E1E1E]" /> Çox-Şirkətli Əməkdaşlar
          </div>
          <div className="text-[22px] font-extrabold text-[#1E1E1E] mt-0.5">{kpis.multiCount}</div>
          <div className="text-[11px] text-[#555555]">2 və daha çox şirkətdə paralel işləyən</div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] font-semibold text-[#64748B] flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-[#0284C7]" /> Verilmiş Giriş Kartları
          </div>
          <div className="text-[22px] font-extrabold text-[#0284C7] mt-0.5">{kpis.totalPasses}</div>
          <div className="text-[11px] text-[#64748B]">{companies.length} hüquqi şəxs üzrə aktiv buraxılış</div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] font-semibold text-[#64748B] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" /> Şirkətə Görə Fərqlənən
          </div>
          <div className="text-[22px] font-extrabold text-amber-700 mt-0.5">{kpis.customDiffUsers}</div>
          <div className="text-[11px] text-[#64748B]">Şirkətlər arasında fərqli rol/modul icazəli</div>
        </div>
      </div>

      {/* FILTER BAR */}
      <div className="uyol-card p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px] max-w-[340px]">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Əməkdaş adı, e-poçt və ya vəzifə axtar..."
              className="uyol-input w-full pl-8 pr-3 py-1.5 text-[12px]"
            />
          </div>

          <select
            value={filterCompanyId}
            onChange={(e) => setFilterCompanyId(e.target.value)}
            className="uyol-input px-3 py-1.5 text-[12px] font-semibold bg-white cursor-pointer"
          >
            <option value="ALL">Bütün şirkətlər ({companies.length})</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "all", label: "Hamısı" },
            { id: "multi", label: "Çox-şirkətli (2+ MMC)" },
            { id: "custom", label: "Fərdi fərqlənənlər" },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id as any)}
              className={`px-3 py-1.5 rounded-full text-[11.5px] font-bold border cursor-pointer transition-colors ${
                filterMode === f.id
                  ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]"
                  : "bg-white text-[#475569] border-[#DDE1EE] hover:border-[#1E1E1E]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* EMPTY COMPANIES WARNING */}
      {companies.length === 0 ? (
        <div className="uyol-card p-8 text-center space-y-2">
          <Building2 className="w-8 h-8 text-[#94A3B8] mx-auto" />
          <div className="text-[14px] font-bold text-[#1E1E1E]">Hələ hüquqi şəxs (MMC) əlavə edilməyib</div>
          <p className="text-[12px] text-[#64748B]">
            Əməkdaşlara şirkət giriş kartları vermək üçün əvvəlcə «Şirkətlərim» bölməsindən şirkətlərinizi yaradın.
          </p>
          {onOpenCompanies && (
            <button
              type="button"
              onClick={onOpenCompanies}
              className="uyol-btn-primary px-4 py-2 font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Building2 className="w-4 h-4" /> Şirkətlərim Bölməsinə Keç
            </button>
          )}
        </div>
      ) : viewMode === "matrix" ? (
        /* ==================== VIEW 2: COMPANY x EMPLOYEE MATRIX ==================== */
        <div className="uyol-card overflow-hidden">
          <div className="px-4 py-3 bg-[#F8F9FC] border-b border-[#E4E7F0] flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[13px] font-extrabold text-[#1E1E1E]">
                Şirkət × Əməkdaş Giriş Matrisi
              </div>
              <div className="text-[11px] text-[#64748B]">
                İstənilən xanaya klikləyin — həmin əməkdaşın o şirkətdəki giriş kartı dərhal redaktə üçün açılacaq.
              </div>
            </div>
            <span className="text-[11px] font-semibold text-[#64748B]">
              {filteredAccounts.length} əməkdaş · {companies.length} şirkət
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
                <tr>
                  <th className="px-4 py-3 min-w-[220px] sticky left-0 bg-[#1E1E1E] z-10">Əməkdaş</th>
                  {companies.map((c) => (
                    <th key={c.id} className="px-3.5 py-3 min-w-[190px]">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: c.color || "#0284C7" }}
                        />
                        <span className="truncate font-bold">{c.name}</span>
                      </div>
                      <div className="text-[10px] text-white/60 font-mono font-normal">
                        {c.voen || c.code}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECECF2]">
                {filteredAccounts.length === 0 ? (
                  <tr>
                    <td colSpan={companies.length + 1} className="px-4 py-8 text-center text-[#64748B]">
                      Filtrə uyğun əməkdaş tapılmadı.
                    </td>
                  </tr>
                ) : (
                  filteredAccounts.map((u) => {
                    const mbs = getUserActiveMemberships(u);
                    const byCid = new Map(mbs.map((m) => [m.company_id, m]));
                    const payrollMod = QUICK_MODULE_TOGGLES.find((q) => q.id === "payroll");
                    const invMod = QUICK_MODULE_TOGGLES.find((q) => q.id === "invoices");
                    const logMod = QUICK_MODULE_TOGGLES.find((q) => q.id === "logistics");

                    return (
                      <tr key={u.id} className="hover:bg-[#F7F8FC]">
                        <td className="px-4 py-3 sticky left-0 bg-white z-10 border-r border-[#ECECF2]">
                          <div className="font-bold text-[#1E1E1E]">{u.full_name}</div>
                          <div className="text-[11px] font-mono text-[#64748B] truncate max-w-[200px]">
                            {u.email}
                          </div>
                          <div className="text-[10.5px] text-[#475569] mt-0.5">
                            {mbs.length} / {companies.length} şirkət aktiv
                          </div>
                        </td>
                        {companies.map((c) => {
                          const mb = byCid.get(c.id);
                          const hasCustom =
                            mb &&
                            ((mb.extra_permissions?.length || 0) > 0 ||
                              (mb.revoked_permissions?.length || 0) > 0);
                          return (
                            <td key={c.id} className="px-3.5 py-2.5 align-top">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedUserId(u.id);
                                  setHighlightedCid(c.id);
                                  setViewMode("studio");
                                }}
                                className={`w-full text-left p-2.5 rounded-[11px] border transition-all cursor-pointer ${
                                  mb
                                    ? "bg-white border-[#CBD5E1] hover:border-[#1E1E1E] shadow-xs"
                                    : "bg-[#F8F9FC] border-dashed border-[#DDE1EE] hover:border-[#94A3B8] opacity-70"
                                }`}
                              >
                                {mb ? (
                                  <div className="space-y-1.5">
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#1E1E1E] truncate">
                                        <span
                                          className="w-2 h-2 rounded-full shrink-0"
                                          style={{ backgroundColor: c.color || "#0284C7" }}
                                        />
                                        {getRoleName(mb.role_code)}
                                      </span>
                                      {hasCustom && (
                                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9.5px] font-bold shrink-0">
                                          Fərdi
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap gap-1">
                                      {payrollMod && (
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                                            getPassModuleState(mb, payrollMod)
                                              ? "bg-emerald-100 text-emerald-900"
                                              : "bg-slate-100 text-slate-400 line-through"
                                          }`}
                                        >
                                          Maaş
                                        </span>
                                      )}
                                      {invMod && (
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                                            getPassModuleState(mb, invMod)
                                              ? "bg-sky-100 text-sky-900"
                                              : "bg-slate-100 text-slate-400 line-through"
                                          }`}
                                        >
                                          Faktura
                                        </span>
                                      )}
                                      {logMod && (
                                        <span
                                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                                            getPassModuleState(mb, logMod)
                                              ? "bg-violet-100 text-violet-900"
                                              : "bg-slate-100 text-slate-400 line-through"
                                          }`}
                                        >
                                          Reyslər
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-1.5 text-[11px] text-[#94A3B8] font-semibold">
                                    <Lock className="w-3 h-3" /> Giriş bağlıdır
                                  </div>
                                )}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* ==================== VIEW 1: SPLIT MASTER-DETAIL PASS STUDIO ==================== */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LEFT: EMPLOYEE SELECTOR LIST */}
          <div className="lg:col-span-4 uyol-card overflow-hidden">
            <div className="px-4 py-3 bg-[#F8F9FC] border-b border-[#E4E7F0] flex items-center justify-between">
              <span className="text-[12px] font-extrabold text-[#1E1E1E] inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#0284C7]" /> Əməkdaşlar ({filteredAccounts.length})
              </span>
              <span className="text-[10.5px] text-[#64748B]">Seçib kartları tənzimləyin</span>
            </div>

            <div className="divide-y divide-[#ECECF2] max-h-[680px] overflow-y-auto">
              {loading ? (
                <div className="p-6 text-center text-[#64748B]">Yüklənir...</div>
              ) : filteredAccounts.length === 0 ? (
                <div className="p-6 text-center text-[#64748B]">Əməkdaş tapılmadı.</div>
              ) : (
                filteredAccounts.map((u) => {
                  const isSel = u.id === selectedUserId;
                  const mbs = getUserActiveMemberships(u);
                  const initials = (u.full_name || "U")
                    .split(" ")
                    .map((s: string) => s[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase();
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        if (dirty && u.id !== selectedUserId) {
                          if (!window.confirm("Saxlanılmamış dəyişikliklər var. Başqa əməkdaşa keçmək istəyirsiniz?")) {
                            return;
                          }
                        }
                        setSelectedUserId(u.id);
                        setHighlightedCid(null);
                      }}
                      className={`w-full text-left px-4 py-3 transition-colors cursor-pointer flex items-start gap-3 ${
                        isSel
                          ? "bg-[#1E1E1E] text-white"
                          : "bg-white hover:bg-[#F7F8FC] text-[#1E1E1E]"
                      }`}
                    >
                      {u.avatar_url ? (
                        <img
                          src={u.avatar_url}
                          alt={u.full_name}
                          className="w-9 h-9 rounded-full object-cover shrink-0 border border-white/20"
                        />
                      ) : (
                        <div
                          className={`w-9 h-9 rounded-full shrink-0 flex items-center justify-center text-[11.5px] font-extrabold ${
                            isSel ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-[#EFEFF5] text-[#1E1E1E]"
                          }`}
                        >
                          {initials}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[12.5px] truncate">{u.full_name}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                              isSel
                                ? "bg-[#DDF32C] text-[#1E1E1E]"
                                : mbs.length >= 2
                                  ? "bg-emerald-100 text-emerald-900"
                                  : "bg-[#EFEFF5] text-[#475569]"
                            }`}
                          >
                            {mbs.length}/{companies.length} MMC
                          </span>
                        </div>
                        <div
                          className={`text-[11px] font-mono truncate ${
                            isSel ? "text-white/70" : "text-[#64748B]"
                          }`}
                        >
                          {u.email}
                        </div>
                        <div className="flex flex-wrap items-center gap-1 mt-1.5">
                          {mbs.map((m) => {
                            const co = companies.find((c) => c.id === m.company_id);
                            return (
                              <span
                                key={m.company_id}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold ${
                                  isSel
                                    ? "bg-white/15 text-white"
                                    : "bg-[#F1F5F9] text-[#334155]"
                                }`}
                              >
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: co?.color || "#0284C7" }}
                                />
                                <span className="max-w-[90px] truncate">{co?.name || m.company_id.slice(0, 6)}</span>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* RIGHT: SELECTED EMPLOYEE'S COMPANY ACCESS PASSES */}
          <div className="lg:col-span-8 space-y-3.5">
            {!selectedUser ? (
              <div className="uyol-card p-10 text-center text-[#64748B]">
                Sol siyahıdan əməkdaş seçin.
              </div>
            ) : (
              <>
                {/* SELECTED USER BANNER + SAVE BAR */}
                <div className="uyol-card p-4 border-2 border-[#1E1E1E] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-[12px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
                      <UserCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-[16px] font-extrabold text-[#1E1E1E] truncate">
                          {selectedUser.full_name}
                        </h3>
                        <span className="px-2 py-0.5 rounded-full bg-[#EFEFF5] text-[#1E1E1E] text-[10.5px] font-bold">
                          {activePassCountForSelected} / {companies.length} şirkət açıq
                        </span>
                        {dirty && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10.5px] font-bold">
                            Saxlanılmamış dəyişiklik var
                          </span>
                        )}
                      </div>
                      <div className="text-[11.5px] text-[#64748B] truncate">
                        {selectedUser.email} · Əsas rol: <b>{selectedUser.role_name || selectedUser.role_code}</b>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={saving || activePassCountForSelected === 0}
                    onClick={handleSaveSelectedUser}
                    className="uyol-btn-primary px-5 py-2.5 text-[12.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {saving ? "Saxlanılır..." : `Giriş Kartlarını Yadda Saxla (${activePassCountForSelected})`}
                  </button>
                </div>

                {/* COMPANY ACCESS PASS CARDS */}
                <div className="space-y-3.5">
                  {companies.map((c) => {
                    const p = passes[c.id] || {
                      is_active: false,
                      role_code: selectedUser.role_code || "dispatcher",
                      position_title: selectedUser.position || "",
                      effective_permissions: [],
                    };
                    const baseSet = new Set(getRoleBasePerms(p.role_code));
                    const effSet = new Set(p.effective_permissions);
                    const extraCount = p.effective_permissions.filter((k) => !baseSet.has(k)).length;
                    const revokedCount = Array.from(baseSet).filter((k) => !effSet.has(k)).length;
                    const otherActiveCompanies = companies.filter((o) => o.id !== c.id && passes[o.id]?.is_active);
                    const isExpanded = expandedAtomicsCid === c.id;
                    const isHighlighted = highlightedCid === c.id;

                    return (
                      <div
                        key={c.id}
                        className={`rounded-[16px] border-2 transition-all overflow-hidden ${
                          p.is_active
                            ? isHighlighted
                              ? "bg-white border-[#0284C7] shadow-md"
                              : "bg-white border-[#1E1E1E] shadow-sm"
                            : "bg-[#F8F9FC] border-[#E2E6F0] opacity-85"
                        }`}
                      >
                        <div className="h-1.5 w-full" style={{ backgroundColor: c.color || "#0284C7" }} />

                        {/* PASS HEADER */}
                        <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className="w-10 h-10 rounded-[12px] flex items-center justify-center text-white shrink-0 font-extrabold text-[13px]"
                              style={{ backgroundColor: c.color || "#0284C7" }}
                            >
                              {(c.code || c.name || "M").slice(0, 3).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[14.5px] font-extrabold text-[#1E1E1E] truncate">
                                  {c.name}
                                </span>
                                {c.is_default && (
                                  <span className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10px] font-bold">
                                    Əsas Şirkət
                                  </span>
                                )}
                                {c.status === "frozen" && (
                                  <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 text-[10px] font-bold">
                                    Dondurulub
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#64748B] font-mono">
                                {c.voen ? `VÖEN: ${c.voen}` : c.code}
                                {c.director_name ? ` · Direktor: ${c.director_name}` : ""}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => updatePass(c.id, { is_active: !p.is_active })}
                            className={`px-3.5 py-2 rounded-full text-[12px] font-extrabold inline-flex items-center gap-2 border transition-all cursor-pointer ${
                              p.is_active
                                ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                                : "bg-white text-[#64748B] border-[#CBD5E1] hover:border-[#1E1E1E] hover:text-[#1E1E1E]"
                            }`}
                          >
                            {p.is_active ? (
                              <>
                                <Check className="w-4 h-4" /> Bu şirkətdə işləyir (Açıq)
                              </>
                            ) : (
                              <>
                                <Lock className="w-3.5 h-3.5" /> Giriş bağlıdır — Açmaq üçün kliklə
                              </>
                            )}
                          </button>
                        </div>

                        {/* PASS BODY */}
                        {p.is_active && (
                          <div className="px-4 pb-4 pt-3 border-t border-[#ECECF2] space-y-3.5 bg-[#FCFCFE]">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                              <div>
                                <label className="block text-[10.5px] font-bold uppercase tracking-wide text-[#555555] mb-1">
                                  Bu Şirkətdəki Rolu
                                </label>
                                <select
                                  value={p.role_code}
                                  onChange={(e) => handleChangeRole(c.id, e.target.value)}
                                  className="uyol-input w-full px-3 py-2 text-[12.5px] font-bold bg-white cursor-pointer"
                                >
                                  {selectableRoles.map((r) => (
                                    <option key={r.code} value={r.code}>
                                      {r.name} ({(r.permissions_json || []).length} icazə)
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="block text-[10.5px] font-bold uppercase tracking-wide text-[#555555] mb-1">
                                  Bu Şirkətdəki Vəzifəsi
                                </label>
                                <div className="relative">
                                  <Briefcase className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                                  <input
                                    value={p.position_title}
                                    onChange={(e) => updatePass(c.id, { position_title: e.target.value })}
                                    placeholder={selectedUser.position || "məs: Baş Mühasib / Dispetçer"}
                                    className="uyol-input w-full pl-8 pr-3 py-2 text-[12.5px] bg-white"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="block text-[10.5px] font-bold uppercase tracking-wide text-[#555555] mb-1">
                                  Başqa Şirkətdən Kopyala
                                </label>
                                {otherActiveCompanies.length > 0 ? (
                                  <div className="relative">
                                    <Copy className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                    <select
                                      defaultValue=""
                                      onChange={(e) => {
                                        if (e.target.value) {
                                          handleCopyFromCompany(c.id, e.target.value);
                                          e.target.value = "";
                                        }
                                      }}
                                      className="uyol-input w-full pl-8 pr-3 py-2 text-[12px] font-semibold bg-white cursor-pointer"
                                    >
                                      <option value="">Şirkət seçin...</option>
                                      {otherActiveCompanies.map((o) => (
                                        <option key={o.id} value={o.id}>
                                          «{o.name}» icazələrini kopyala
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                ) : (
                                  <div className="px-3 py-2 rounded-[9px] bg-[#F2F2F7] text-[11px] text-[#64748B]">
                                    Digər aktiv şirkət yoxdur
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* 1-CLICK QUICK MODULE ACCESS CHIPS */}
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="text-[11px] font-bold text-[#1E1E1E] inline-flex items-center gap-1.5">
                                  <Sparkles className="w-3.5 h-3.5 text-[#0284C7]" />
                                  Sürətli Modul İcazələri (1 kliklə bu şirkət üçün aç / bağla)
                                </span>
                                <span className="text-[10.5px] text-[#64748B]">
                                  Aktiv: <b>{p.effective_permissions.length}</b> atomar icazə
                                  {(extraCount > 0 || revokedCount > 0) && (
                                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                                      +{extraCount} əlavə / -{revokedCount} çıxarılan
                                    </span>
                                  )}
                                </span>
                              </div>

                              <div className="flex flex-wrap gap-1.5">
                                {QUICK_MODULE_TOGGLES.map((mod) => {
                                  const matchedCount = mod.keys.filter((k) => effSet.has(k)).length;
                                  const isOn = matchedCount > 0;
                                  const isPartial = isOn && matchedCount < mod.keys.length;
                                  return (
                                    <button
                                      key={mod.id}
                                      type="button"
                                      onClick={() => handleToggleQuickModule(c.id, mod)}
                                      className={`px-2.5 py-1.5 rounded-[9px] text-[11.5px] font-bold border inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                                        isOn
                                          ? isPartial
                                            ? "bg-amber-50 border-amber-400 text-amber-950"
                                            : "bg-[#1E1E1E] border-[#1E1E1E] text-[#DDF32C]"
                                          : "bg-white border-[#DDE1EE] text-[#64748B] hover:border-[#1E1E1E] hover:text-[#1E1E1E]"
                                      }`}
                                    >
                                      {isOn ? <Check className="w-3 h-3" /> : <Lock className="w-3 h-3 opacity-50" />}
                                      <span>{mod.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* EXPANDABLE FULL ATOMIC PERMISSION EDITOR */}
                            <div className="pt-1">
                              <button
                                type="button"
                                onClick={() => setExpandedAtomicsCid(isExpanded ? null : c.id)}
                                className="text-[11.5px] font-bold text-[#0284C7] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                                <span>
                                  {isExpanded
                                    ? "Detallı atomar icazə siyahısını gizlət"
                                    : `Bütün atomar icazələri bu şirkət üçün incə tənzimlə (${p.effective_permissions.length})`}
                                </span>
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>

                              {isExpanded && (
                                <div className="mt-2.5">
                                  <PermissionChecklistEditor
                                    categories={permissionCategories}
                                    catalog={permissionsCatalog}
                                    selectedKeys={p.effective_permissions}
                                    onChange={(nextKeys) =>
                                      updatePass(c.id, { effective_permissions: nextKeys })
                                    }
                                    hideAdminCategory={!canAssignAdmins}
                                    maxHeightClass="max-h-[340px]"
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
