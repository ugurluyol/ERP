"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { LegalEntityItem } from "@/erp/CompanyContext";
import {
  PermissionChecklistEditor,
  type AtomicPermission,
  type PermissionCategory,
} from "@/admin/RolesAndPermissionsPanel";

export interface UserCompanyMembershipItem {
  id?: string;
  company_id: string;
  is_active: boolean;
  role_code: string;
  position_title: string;
  extra_permissions: string[];
  revoked_permissions: string[];
}

export interface QuickModuleToggle {
  id: string;
  label: string;
  keys: string[];
}

export const QUICK_MODULE_TOGGLES: QuickModuleToggle[] = [
  {
    id: "payroll",
    label: "Maaşlar (Payroll)",
    keys: ["hr.payroll.view", "hr.payroll.calculate", "hr.payroll.transfer"],
  },
  {
    id: "hr_staff",
    label: "Əməkdaşlar & Kadr",
    keys: ["hr.dashboard.view", "hr.employee.view", "hr.employee.hire", "hr.employee.edit", "hr.contract.create"],
  },
  {
    id: "invoices",
    label: "Fakturalar & e-Qaimə",
    keys: ["finance.invoice.view", "finance.invoice.create", "finance.invoice.mark_paid"],
  },
  {
    id: "finance_pnl",
    label: "Maliyyə & P&L",
    keys: [
      "finance.dashboard.view",
      "finance.trip_pnl.view",
      "finance.company_pnl.view",
      "finance.arap.view",
      "finance.bank.import",
      "finance.cash.manage",
    ],
  },
  {
    id: "logistics",
    label: "Reyslər & Avtopark",
    keys: [
      "logistics.home.view",
      "logistics.trip.create",
      "logistics.trip.manage",
      "logistics.fleet.manage",
      "logistics.tir.manage",
      "logistics.refs.manage",
    ],
  },
  {
    id: "legal_contracts",
    label: "Müqavilələr & Hüquq",
    keys: ["legal.dashboard.view", "legal.contract.create", "legal.contract.manage", "legal.templates.manage"],
  },
  {
    id: "customs",
    label: "Gömrük (DGK)",
    keys: ["legal.customs.declare", "legal.permits.manage"],
  },
  {
    id: "crm",
    label: "CRM & Müştərilər",
    keys: ["crm.dashboard.view", "crm.client.create", "crm.client.manage", "crm.deals.manage", "crm.quote.create"],
  },
  {
    id: "drive",
    label: "Sənədlər (Drive)",
    keys: [
      "documents.vault.view",
      "documents.vault.read",
      "documents.vault.upload",
      "documents.vault.edit",
      "documents.vault.download",
    ],
  },
  {
    id: "balance",
    label: "Balans",
    keys: ["admin.balance.view", "admin.balance.topup"],
  },
  {
    id: "admin_users",
    label: "İstifadəçi İdarəsi",
    keys: ["admin.users.view", "admin.users.create", "admin.users.edit", "admin.roles.view"],
  },
  {
    id: "recycle_bin",
    label: "Səbət (7 gün)",
    keys: ["admin.recycle_bin.view", "admin.recycle_bin.restore"],
  },
];

interface DraftPass {
  is_active: boolean;
  role_code: string;
  position_title: string;
  effective_permissions: string[];
}

export function UserCompanyAccessStudio({
  user,
  companies,
  roles,
  permissionCategories,
  permissionsCatalog,
  canAssignAdmins = false,
  onClose,
  onSaved,
  onNotify,
}: {
  user: any;
  companies: LegalEntityItem[];
  roles: any[];
  permissionCategories: PermissionCategory[];
  permissionsCatalog: AtomicPermission[];
  canAssignAdmins?: boolean;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [passes, setPasses] = useState<Record<string, DraftPass>>({});
  const [expandedAtomicsCid, setExpandedAtomicsCid] = useState<string | null>(null);

  const selectableRoles = useMemo(
    () =>
      roles.filter((r) => {
        if (r.code === "super_admin" || r.code === "owner") return false;
        if (r.is_admin_role && !canAssignAdmins) return false;
        return true;
      }),
    [roles, canAssignAdmins]
  );

  const getRoleBasePerms = (roleCode: string): string[] => {
    const r = roles.find((x) => x.code === roleCode);
    return Array.isArray(r?.permissions_json) ? r.permissions_json : [];
  };

  useEffect(() => {
    let active = true;
    const init = async () => {
      setLoading(true);
      try {
        const res = await apiFetch<any>(`/api/v1/admin/companies/memberships?user_id=${encodeURIComponent(user.id)}`);
        const existing: UserCompanyMembershipItem[] = Array.isArray(res?.memberships) ? res.memberships : [];
        const byCid = new Map(existing.map((m) => [m.company_id, m]));

        const legacyScope: string[] = Array.isArray(user.allowed_company_ids) ? user.allowed_company_ids : [];
        const defaultRole = user.role_code && user.role_code !== "owner" && user.role_code !== "super_admin"
          ? user.role_code
          : selectableRoles[0]?.code || "dispatcher";
        const defaultUserPerms: string[] = Array.isArray(user.action_permissions)
          ? user.action_permissions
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
            // If user has NO memberships yet: pre-activate either legacyScope companies or the default company
            const preActive =
              existing.length === 0
                ? legacyScope.length > 0
                  ? legacyScope.includes(c.id)
                  : Boolean(c.is_default || companies[0]?.id === c.id)
                : false;
            nextPasses[c.id] = {
              is_active: preActive,
              role_code: defaultRole,
              position_title: user.position || "",
              effective_permissions: [...defaultUserPerms],
            };
          }
        }
        if (active) setPasses(nextPasses);
      } catch (err: any) {
        if (active) onNotify(`Şirkət üzvlükləri yüklənmədi: ${err?.message || "xəta"}`);
      } finally {
        if (active) setLoading(false);
      }
    };
    init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, companies.length]);

  const updatePass = (cid: string, patch: Partial<DraftPass>) => {
    setPasses((prev) => ({
      ...prev,
      [cid]: {
        ...(prev[cid] || {
          is_active: false,
          role_code: user.role_code || "dispatcher",
          position_title: user.position || "",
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
    const hasAll = mod.keys.some((k) => set.has(k));
    if (hasAll) {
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
    const srcName = companies.find((c) => c.id === sourceCid)?.name || "şirkət";
    onNotify(`«${srcName}» səlahiyyətləri kopyalandı — indi fərqli bölmələri aça/bağlaya bilərsiniz.`);
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    const activeEntries = companies.filter((c) => passes[c.id]?.is_active);
    if (activeEntries.length === 0) {
      onNotify("Əməkdaş üçün ən azı 1 aktiv şirkət seçilməlidir.");
      return;
    }

    setSaving(true);
    try {
      const payloadMemberships: UserCompanyMembershipItem[] = companies.map((c) => {
        const p = passes[c.id];
        if (!p || !p.is_active) {
          return {
            company_id: c.id,
            is_active: false,
            role_code: p?.role_code || "dispatcher",
            position_title: p?.position_title || "",
            extra_permissions: [],
            revoked_permissions: [],
          };
        }
        const baseSet = new Set(getRoleBasePerms(p.role_code));
        const effSet = new Set(p.effective_permissions);
        const extra = Array.from(effSet).filter((k) => !baseSet.has(k));
        const revoked = Array.from(baseSet).filter((k) => !effSet.has(k));
        return {
          company_id: c.id,
          is_active: true,
          role_code: p.role_code,
          position_title: p.position_title.trim(),
          extra_permissions: extra,
          revoked_permissions: revoked,
        };
      });

      await apiFetch(`/api/v1/admin/companies/memberships/user/${encodeURIComponent(user.id)}`, {
        method: "PUT",
        body: JSON.stringify({ memberships: payloadMemberships }),
      });
      await onSaved();
      onNotify(`${user.full_name} üçün ${activeEntries.length} şirkətin giriş və fərdi səlahiyyətləri yadda saxlanıldı ✓`);
      onClose();
    } catch (err: any) {
      onNotify(`Yadda saxlanılmadı: ${err?.message || "xəta"}`);
    } finally {
      setSaving(false);
    }
  };

  const activeCompanyCount = companies.filter((c) => passes[c.id]?.is_active).length;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <form
        onSubmit={handleSaveAll}
        className="bg-[#F6F7FB] rounded-[18px] border border-[#DCE0EC] w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Dark Studio Header */}
        <div className="px-6 py-4 bg-[#171717] text-white flex items-start justify-between gap-4 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#DDF32C]">
              <Building2 className="w-3.5 h-3.5" />
              <span>ŞİRKƏT GİRİŞ KARTLARI · ŞİRKƏTƏ GÖRƏ FƏRQLİ SƏLAHİYYƏTLƏR</span>
            </div>
            <h3 className="text-[17px] font-extrabold text-white truncate">
              {user.full_name} <span className="text-[#9CA3AF] font-normal text-[13px]">({user.email})</span>
            </h3>
            <p className="text-[11.5px] text-[#CFCFD8]">
              Bu əməkdaşa paralel işləyəcəyi şirkətləri açın. Hər şirkət üçün <b>ayrı rol</b> və <b>fərqli səhifə icazələri</b> (məs: birində Maaşlar açıq, digərində bağlı) təyin edə bilərsiniz.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[9px] bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Comparison Summary Bar */}
        <div className="px-6 py-3 bg-white border-b border-[#E4E7F0] flex flex-wrap items-center gap-2 shrink-0">
          <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider mr-1">
            Aktiv Giriş ({activeCompanyCount}/{companies.length}):
          </span>
          {companies.map((c) => {
            const p = passes[c.id];
            const isOn = Boolean(p?.is_active);
            const rLabel = roles.find((r) => r.code === p?.role_code)?.name || p?.role_code || "";
            return (
              <span
                key={c.id}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                  isOn
                    ? "bg-[#171717] text-white border-[#171717]"
                    : "bg-[#F4F5F9] text-[#94A3B8] border-[#E2E5F0] line-through"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: isOn ? c.color || "#DDF32C" : "#CBD5E1" }}
                />
                <span>{c.name}</span>
                {isOn && rLabel && <span className="text-[#DDF32C] font-semibold">· {rLabel}</span>}
              </span>
            );
          })}
        </div>

        {/* Company Workspace Pass Cards */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {loading ? (
            <div className="uyol-card p-10 text-center text-[13px] text-[#64748B]">
              Şirkət giriş kartları yüklənir...
            </div>
          ) : (
            companies.map((c) => {
              const p = passes[c.id] || {
                is_active: false,
                role_code: "dispatcher",
                position_title: "",
                effective_permissions: [],
              };
              const isOn = p.is_active;
              const effSet = new Set(p.effective_permissions);
              const baseSet = new Set(getRoleBasePerms(p.role_code));
              const extraCnt = p.effective_permissions.filter((k) => !baseSet.has(k)).length;
              const revokedCnt = Array.from(baseSet).filter((k) => !effSet.has(k)).length;
              const otherActiveCompanies = companies.filter((oc) => oc.id !== c.id && passes[oc.id]?.is_active);
              const isExpanded = expandedAtomicsCid === c.id;

              return (
                <div
                  key={c.id}
                  className={`relative rounded-[15px] border-2 overflow-hidden transition-all ${
                    isOn
                      ? "bg-white border-[#1E1E1E] shadow-sm"
                      : "bg-white/60 border-[#E2E5F0] opacity-80"
                  }`}
                >
                  {/* Colored Left Accent Strip */}
                  <div
                    className="absolute left-0 top-0 bottom-0 w-1.5"
                    style={{ backgroundColor: isOn ? c.color || "#DDF32C" : "#CBD5E1" }}
                  />

                  {/* Card Header with Visual ON/OFF Toggle */}
                  <div className="pl-5 pr-4 py-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-10 h-10 rounded-[11px] flex items-center justify-center shrink-0 font-extrabold text-[12px] border"
                        style={{
                          backgroundColor: isOn ? `${c.color || "#DDF32C"}22` : "#F1F5F9",
                          borderColor: isOn ? `${c.color || "#1E1E1E"}55` : "#E2E8F0",
                          color: "#1E1E1E",
                        }}
                      >
                        {c.code.slice(0, 4)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[15px] font-extrabold text-[#1E1E1E]">{c.name}</span>
                          {c.is_default && (
                            <span className="px-2 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[9.5px] font-bold">
                              Əsas
                            </span>
                          )}
                          {c.status === "frozen" && (
                            <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 text-[9.5px] font-bold">
                              Dondurulub
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#64748B] font-mono">
                          {c.voen ? `VÖEN: ${c.voen}` : c.code} · {c.country}
                        </div>
                      </div>
                    </div>

                    {/* Prominent Access Pass Toggle Switch */}
                    <button
                      type="button"
                      onClick={() => updatePass(c.id, { is_active: !isOn })}
                      className={`px-3.5 py-2 rounded-full text-[12px] font-bold inline-flex items-center gap-2.5 transition-all cursor-pointer ${
                        isOn
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "bg-[#E2E8F0] text-[#475569] hover:bg-[#CBD5E1]"
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full bg-white flex items-center justify-center transition-transform ${
                          isOn ? "text-emerald-700" : "text-[#94A3B8]"
                        }`}
                      >
                        {isOn ? <Check className="w-3 h-3 stroke-[3]" /> : <Lock className="w-2.5 h-2.5" />}
                      </span>
                      <span>{isOn ? "Bu şirkətdə işləyir (Açıq)" : "Giriş bağlıdır"}</span>
                    </button>
                  </div>

                  {/* Expanded Company-Specific Role & Permissions Workspace */}
                  {isOn && (
                    <div className="pl-5 pr-4 pb-4 pt-3 border-t border-[#ECECF2] bg-[#FAFBFD] space-y-3.5">
                      {/* Role + Position + Copy From */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[12px]">
                        <div>
                          <label className="block text-[11px] font-bold text-[#475569] mb-1 inline-flex items-center gap-1">
                            <KeyRound className="w-3 h-3" /> Bu şirkətdəki Rolu *
                          </label>
                          <select
                            value={p.role_code}
                            onChange={(e) => handleChangeRole(c.id, e.target.value)}
                            className="uyol-input w-full px-3 py-2 bg-white font-semibold"
                          >
                            {selectableRoles.map((r) => (
                              <option key={r.code} value={r.code}>
                                {r.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-[#475569] mb-1 inline-flex items-center gap-1">
                            <Briefcase className="w-3 h-3" /> Bu şirkətdəki Vəzifəsi
                          </label>
                          <input
                            value={p.position_title}
                            onChange={(e) => updatePass(c.id, { position_title: e.target.value })}
                            placeholder={user.position || "məs: Mühasib / Dispetçer"}
                            className="uyol-input w-full px-3 py-2 bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-[#475569] mb-1 inline-flex items-center gap-1">
                            <Copy className="w-3 h-3" /> Sürətli Kopyalama
                          </label>
                          {otherActiveCompanies.length > 0 ? (
                            <select
                              value=""
                              onChange={(e) => {
                                if (e.target.value) handleCopyFromCompany(c.id, e.target.value);
                              }}
                              className="uyol-input w-full px-3 py-2 bg-white text-[#475569]"
                            >
                              <option value="">Başqa şirkətdən icazələri kopyala...</option>
                              {otherActiveCompanies.map((oc) => (
                                <option key={oc.id} value={oc.id}>
                                  «{oc.name}» icazələrini götür
                                </option>
                              ))}
                            </select>
                          ) : (
                            <div className="px-3 py-2 rounded-[9px] bg-[#F1F5F9] text-[11px] text-[#64748B]">
                              Digər aktiv şirkət yoxdur
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Quick 1-Click Page/Module Access Chips */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[#1E1E1E] inline-flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                            Bu şirkətdə açıq / bağlı əsas bölmələr (1 kliklə dəyiş):
                          </span>
                          <div className="flex items-center gap-1.5 text-[10.5px]">
                            <span className="px-2 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] font-bold">
                              {p.effective_permissions.length} aktiv icazə
                            </span>
                            {(extraCnt > 0 || revokedCnt > 0) && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                                Fərdi (+{extraCnt} / -{revokedCnt})
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_MODULE_TOGGLES.map((mod) => {
                            const activeCount = mod.keys.filter((k) => effSet.has(k)).length;
                            const isFullyOn = activeCount === mod.keys.length;
                            const isPartial = activeCount > 0 && activeCount < mod.keys.length;
                            return (
                              <button
                                key={mod.id}
                                type="button"
                                onClick={() => handleToggleQuickModule(c.id, mod)}
                                className={`px-2.5 py-1.5 rounded-[9px] text-[11.5px] font-semibold border inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                                  isFullyOn
                                    ? "bg-emerald-50 border-emerald-400 text-emerald-950"
                                    : isPartial
                                      ? "bg-amber-50 border-amber-400 text-amber-950"
                                      : "bg-white border-[#DDE1EE] text-[#94A3B8] hover:border-[#94A3B8]"
                                }`}
                                title={
                                  isFullyOn
                                    ? `«${mod.label}» bu şirkətdə AÇIQDIR — bağlamaq üçün kliklə`
                                    : `«${mod.label}» bu şirkətdə BAĞLIDIR — açmaq üçün kliklə`
                                }
                              >
                                <span
                                  className={`w-3.5 h-3.5 rounded flex items-center justify-center text-[9px] ${
                                    isFullyOn
                                      ? "bg-emerald-600 text-white"
                                      : isPartial
                                        ? "bg-amber-500 text-white"
                                        : "bg-[#E2E8F0] text-[#64748B]"
                                  }`}
                                >
                                  {isFullyOn ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : isPartial ? "~" : "×"}
                                </span>
                                <span>{mod.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Expandable Granular Fine-Tuning */}
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => setExpandedAtomicsCid(isExpanded ? null : c.id)}
                          className="text-[11.5px] font-bold text-[#0284C7] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>
                            {isExpanded
                              ? "Dəqiq atomar icazələr siyahısını gizlət"
                              : `«${c.name}» üçün bütün atomar icazələri dəqiq tənzimlə (${p.effective_permissions.length})`}
                          </span>
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>

                        {isExpanded && (
                          <div className="mt-2.5">
                            <PermissionChecklistEditor
                              categories={permissionCategories}
                              catalog={permissionsCatalog}
                              selectedKeys={p.effective_permissions}
                              onChange={(nextKeys) => updatePass(c.id, { effective_permissions: nextKeys })}
                              hideAdminCategory={!canAssignAdmins}
                              maxHeightClass="max-h-[280px]"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Studio Footer */}
        <div className="px-6 py-4 bg-white border-t border-[#E4E7F0] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-[11.5px] text-[#64748B] flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Əməkdaş topbardan şirkəti dəyişdikdə icazələri və görünən səhifələri <b>dərhal həmin şirkətə uyğun</b> yenilənir.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="uyol-btn-secondary px-4 py-2 text-[12.5px] cursor-pointer">
              Ləğv et
            </button>
            <button
              type="submit"
              disabled={saving || loading || activeCompanyCount === 0}
              className="uyol-btn-primary px-5 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? "Yadda saxlanılır..." : `Şirkət Girişlərini Saxla (${activeCompanyCount} MMC)`}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
