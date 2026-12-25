"use client";

import React, { useMemo, useState } from "react";
import {
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Globe,
  Plus,
  Save,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";

export interface PermissionCategory {
  id: string;
  label: string;
}

export interface AtomicPermission {
  key: string;
  category: string;
  service: string;
  label: string;
  description: string;
}

export function PermissionChecklistEditor({
  categories,
  catalog,
  selectedKeys,
  onChange,
  disabled = false,
  hideAdminCategory = false,
  maxHeightClass = "max-h-[460px]",
}: {
  categories: PermissionCategory[];
  catalog: AtomicPermission[];
  selectedKeys: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  hideAdminCategory?: boolean;
  maxHeightClass?: string;
}) {
  const [search, setSearch] = useState("");
  const [openCats, setOpenCats] = useState<string[]>(["admin", "logistics", "finance", "hr", "legal"]);

  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const visibleCats = useMemo(
    () => categories.filter((c) => !(hideAdminCategory && c.id === "admin")),
    [categories, hideAdminCategory]
  );

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map: Record<string, AtomicPermission[]> = {};
    for (const c of visibleCats) map[c.id] = [];
    for (const p of catalog) {
      if (hideAdminCategory && p.category === "admin") continue;
      if (
        q &&
        !p.label.toLowerCase().includes(q) &&
        !p.description.toLowerCase().includes(q) &&
        !p.key.toLowerCase().includes(q)
      ) {
        continue;
      }
      if (!map[p.category]) map[p.category] = [];
      map[p.category].push(p);
    }
    return map;
  }, [catalog, visibleCats, search, hideAdminCategory]);

  const toggleCatOpen = (id: string) =>
    setOpenCats((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const toggleOne = (key: string) => {
    if (disabled) return;
    if (selectedSet.has(key)) {
      onChange(selectedKeys.filter((k) => k !== key));
    } else {
      onChange([...selectedKeys, key]);
    }
  };

  const toggleCategoryAll = (catId: string, enable: boolean) => {
    if (disabled) return;
    const catKeys = (grouped[catId] || []).map((p) => p.key);
    const catKeySet = new Set(catKeys);
    if (enable) {
      const merged = new Set([...selectedKeys, ...catKeys]);
      onChange(Array.from(merged));
    } else {
      onChange(selectedKeys.filter((k) => !catKeySet.has(k)));
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="İcazə axtar (məs: maaş, müqavilə, balans, vakansiya, TIR...)"
            className="uyol-input w-full pl-8 pr-3 py-2 text-[12px]"
          />
        </div>
        <div className="flex items-center gap-2 text-[11.5px]">
          <span className="px-2.5 py-1 rounded-full bg-[#1E1E1E] text-[#DDF32C] font-bold">
            {selectedKeys.length} / {catalog.filter((p) => !(hideAdminCategory && p.category === "admin")).length} seçili
          </span>
          {!disabled && (
            <>
              <button
                type="button"
                onClick={() =>
                  onChange(
                    catalog
                      .filter((p) => !(hideAdminCategory && p.category === "admin"))
                      .map((p) => p.key)
                  )
                }
                className="text-[#1E1E1E] font-semibold hover:underline cursor-pointer"
              >
                Hamısını seç
              </button>
              <span className="text-[#CCCCCC]">·</span>
              <button
                type="button"
                onClick={() => onChange(["email.inbox.use"])}
                className="text-red-700 font-semibold hover:underline cursor-pointer"
              >
                Təmizlə
              </button>
            </>
          )}
        </div>
      </div>

      <div className={`space-y-2 overflow-y-auto pr-1 ${maxHeightClass}`}>
        {visibleCats.map((cat) => {
          const items = grouped[cat.id] || [];
          if (items.length === 0) return null;
          const catSelected = items.filter((p) => selectedSet.has(p.key)).length;
          const isOpen = search.trim().length > 0 || openCats.includes(cat.id);
          return (
            <div key={cat.id} className="rounded-[11px] border border-[#E4E4EC] bg-white overflow-hidden">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-[#F8F8FC]">
                <button
                  type="button"
                  onClick={() => toggleCatOpen(cat.id)}
                  className="flex items-center gap-2 text-left text-[12.5px] font-semibold text-[#1E1E1E] cursor-pointer"
                >
                  {isOpen ? (
                    <ChevronDown className="w-4 h-4 text-[#555555]" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[#555555]" />
                  )}
                  <span>{cat.label}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                      catSelected === items.length
                        ? "bg-emerald-100 text-emerald-800"
                        : catSelected > 0
                          ? "bg-[#DDF32C] text-[#1E1E1E]"
                          : "bg-[#EAEAF0] text-[#666666]"
                    }`}
                  >
                    {catSelected}/{items.length}
                  </span>
                </button>
                {!disabled && (
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => toggleCategoryAll(cat.id, true)}
                      className="text-[#1E1E1E] font-semibold hover:underline cursor-pointer"
                    >
                      Hamısı
                    </button>
                    <span className="text-[#CCCCCC]">·</span>
                    <button
                      type="button"
                      onClick={() => toggleCategoryAll(cat.id, false)}
                      className="text-[#666666] hover:text-red-700 cursor-pointer"
                    >
                      Sıfırla
                    </button>
                  </div>
                )}
              </div>

              {isOpen && (
                <div className="p-2.5 grid grid-cols-1 md:grid-cols-2 gap-2">
                  {items.map((p) => {
                    const checked = selectedSet.has(p.key);
                    return (
                      <button
                        type="button"
                        key={p.key}
                        disabled={disabled}
                        onClick={() => toggleOne(p.key)}
                        className={`flex items-start gap-2.5 p-2.5 rounded-[9px] border text-left transition-colors cursor-pointer disabled:cursor-default ${
                          checked
                            ? "bg-[#1E1E1E] border-[#1E1E1E] text-white"
                            : "bg-[#FCFCFC] border-[#E6E6EE] text-[#222222] hover:bg-[#F3F3F9]"
                        }`}
                      >
                        <span
                          className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                            checked
                              ? "bg-[#DDF32C] text-[#1E1E1E]"
                              : "bg-white border border-[#C8C8D4]"
                          }`}
                        >
                          {checked && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <div className="min-w-0">
                          <div className={`text-[12px] font-semibold leading-snug ${checked ? "text-white" : "text-[#1E1E1E]"}`}>
                            {p.label}
                          </div>
                          <div className={`text-[10.5px] leading-snug mt-0.5 ${checked ? "text-[#CFCFD8]" : "text-[#666666]"}`}>
                            {p.description}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function RolesAndPermissionsPanel({
  roles,
  categories,
  catalog,
  canAssignAdmins,
  isSuperAdmin = false,
  onReload,
  onNotify,
}: {
  roles: any[];
  categories: PermissionCategory[];
  catalog: AtomicPermission[];
  canAssignAdmins: boolean;
  isSuperAdmin?: boolean;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [selectedRoleId, setSelectedRoleId] = useState<string>(roles[0]?.id || "");
  const [draftName, setDraftName] = useState("");
  const [draftDesc, setDraftDesc] = useState("");
  const [draftPerms, setDraftPerms] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // New Role modal
  const [showNewModal, setShowNewModal] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newPerms, setNewPerms] = useState<string[]>(["email.inbox.use"]);

  const activeRole = useMemo(() => {
    return roles.find((r) => r.id === selectedRoleId) || roles[0] || null;
  }, [roles, selectedRoleId]);

  const selectRole = (r: any) => {
    setSelectedRoleId(r.id);
    setDraftName(r.name || "");
    setDraftDesc(r.description || "");
    setDraftPerms(Array.isArray(r.permissions_json) ? r.permissions_json : []);
  };

  // Sync draft when initial roles arrive
  React.useEffect(() => {
    if (activeRole && draftName === "" && draftPerms.length === 0) {
      setSelectedRoleId(activeRole.id);
      setDraftName(activeRole.name || "");
      setDraftDesc(activeRole.description || "");
      setDraftPerms(Array.isArray(activeRole.permissions_json) ? activeRole.permissions_json : []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRole?.id]);

  const isCoreLockedRole = activeRole?.code === "super_admin" || activeRole?.code === "owner";
  const isGlobalReadOnly = Boolean(activeRole?.is_global) && !isSuperAdmin;
  const isLockedRole = isCoreLockedRole || isGlobalReadOnly;

  const openCloneAsCompanyRole = (r: any) => {
    const baseCode = `${r.code || "role"}_custom`.slice(0, 44);
    setNewCode(baseCode);
    setNewName(`${r.name || "Rol"} (Şirkət)`);
    setNewDesc(r.description || "");
    const perms = Array.isArray(r.permissions_json) ? r.permissions_json : ["email.inbox.use"];
    setNewPerms(perms.length > 0 ? perms : ["email.inbox.use"]);
    setShowNewModal(true);
  };

  const handleSaveRole = async () => {
    if (!activeRole || isLockedRole) return;
    setSaving(true);
    try {
      await apiFetch(`/api/v1/auth/roles/${activeRole.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: draftName.trim() || activeRole.name,
          description: draftDesc.trim(),
          permissions_json: draftPerms,
        }),
      });
      await onReload();
      onNotify(`«${draftName || activeRole.name}» rolunun ${draftPerms.length} icazəsi yadda saxlanıldı.`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await apiFetch<any>("/api/v1/auth/roles", {
        method: "POST",
        body: JSON.stringify({
          code: newCode.trim() || newName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_"),
          name: newName.trim(),
          description: newDesc.trim(),
          permissions_json: newPerms,
        }),
      });
      setShowNewModal(false);
      setNewCode("");
      setNewName("");
      setNewDesc("");
      setNewPerms(["email.inbox.use"]);
      await onReload();
      if (created?.id) selectRole(created);
      onNotify(`Yeni rol yaradıldı: «${created?.name || newName}» (${newPerms.length} icazə).`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRole = async (r: any) => {
    if (r.is_system) return;
    if (!confirm(`«${r.name}» rolunu silmək istəyirsiniz?`)) return;
    try {
      await apiFetch(`/api/v1/auth/roles/${r.id}`, { method: "DELETE" });
      await onReload();
      onNotify(`Rol silindi: ${r.name}`);
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message}`);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Roles list */}
      <div className="lg:col-span-4 uyol-card p-3.5 space-y-2.5 h-fit">
        <div className="flex items-center justify-between gap-2 px-1">
          <div>
            <div className="text-[13px] font-bold text-[#1E1E1E]">Şirkət Rolları ({roles.length})</div>
            <div className="text-[11px] text-[#555555]">Rol seçib atomar icazələri tənzimləyin</div>
          </div>
          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="uyol-btn-primary px-2.5 py-1.5 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> Yeni Rol
          </button>
        </div>

        <div className="space-y-1.5 max-h-[560px] overflow-y-auto pr-0.5">
          {roles.map((r) => {
            const active = activeRole?.id === r.id;
            const permCount = Array.isArray(r.permissions_json) ? r.permissions_json.length : r.permission_count || 0;
            return (
              <div
                key={r.id}
                onClick={() => selectRole(r)}
                className={`p-3 rounded-[10px] border transition-colors cursor-pointer ${
                  active
                    ? "bg-[#1E1E1E] border-[#1E1E1E] text-white"
                    : "bg-[#FCFCFC] border-[#E6E6EE] hover:bg-[#F5F5FA] text-[#1E1E1E]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-[12.5px] flex items-center gap-1.5 truncate">
                    {r.is_admin_role ? (
                      <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${active ? "text-[#DDF32C]" : "text-[#1E1E1E]"}`} />
                    ) : (
                      <Shield className={`w-3.5 h-3.5 shrink-0 ${active ? "text-[#DDF32C]" : "text-[#666666]"}`} />
                    )}
                    <span className="truncate">{r.name}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {r.is_global ? (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold inline-flex items-center gap-0.5 ${
                          active ? "bg-white/15 text-[#DDF32C]" : "bg-[#EAEAF2] text-[#333333]"
                        }`}
                        title="UYOL Əsas Admin Paneli tərəfindən idarə olunan Qlobal Rol"
                      >
                        <Globe className="w-2.5 h-2.5" /> Qlobal
                      </span>
                    ) : (
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold inline-flex items-center gap-0.5 ${
                          active ? "bg-emerald-400/20 text-emerald-200" : "bg-emerald-50 text-emerald-800"
                        }`}
                        title="Yalnız sizin şirkətə məxsus Xüsusi Rol"
                      >
                        <Building2 className="w-2.5 h-2.5" /> Şirkət
                      </span>
                    )}
                    {r.code === "company_admin" && (
                      <span className="px-1.5 py-0.5 rounded bg-[#DDF32C] text-[#1E1E1E] text-[9.5px] font-bold">
                        Çoxlu Admin
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        active ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-[#EFEFF6] text-[#444444]"
                      }`}
                    >
                      {permCount} icazə
                    </span>
                  </div>
                </div>
                {r.description && (
                  <p className={`text-[11px] mt-1 line-clamp-2 ${active ? "text-[#CFCFD8]" : "text-[#666666]"}`}>
                    {r.description}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Selected Role Granular Permission Matrix */}
      <div className="lg:col-span-8 uyol-card p-5 space-y-4">
        {activeRole ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#ECECF2]">
              <div className="space-y-1 flex-1 min-w-[220px]">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-[16px] font-bold text-[#1E1E1E]">{activeRole.name}</h3>
                  <code className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[11px] text-[#555555]">
                    {activeRole.code}
                  </code>
                  {activeRole.is_global ? (
                    <span className="px-2 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[10.5px] font-bold inline-flex items-center gap-1">
                      <Globe className="w-3 h-3" /> Qlobal Şablon
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-bold inline-flex items-center gap-1">
                      <Building2 className="w-3 h-3" /> Şirkət Rolu
                    </span>
                  )}
                  {activeRole.code === "company_admin" && (
                    <span className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-bold">
                      Birdən çox istifadəçiyə təyin edilə bilər
                    </span>
                  )}
                </div>
                {!isLockedRole ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <input
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="Rolun adı"
                      className="uyol-input px-3 py-1.5 text-[12px]"
                    />
                    <input
                      value={draftDesc}
                      onChange={(e) => setDraftDesc(e.target.value)}
                      placeholder="Qısa təsvir"
                      className="uyol-input px-3 py-1.5 text-[12px]"
                    />
                  </div>
                ) : isCoreLockedRole ? (
                  <p className="text-[12px] text-[#555555]">
                    Bu əsas sistem roludur — bütün icazələr avtomatik aktivdir və dəyişdirilə bilməz.
                  </p>
                ) : (
                  <p className="text-[12px] text-[#555555]">
                    Bu qlobal rol UYOL Əsas Admin Panelindən bütün şirkətlər üçün təqdim olunur. Öz şirkətiniz üçün fərdiləşdirmək istəyirsinizsə, sağdakı düymə ilə <b>Şirkət Kopyası</b> yaradın.
                  </p>
                )}
              </div>

              {isGlobalReadOnly && !isCoreLockedRole && (
                <button
                  type="button"
                  onClick={() => openCloneAsCompanyRole(activeRole)}
                  className="uyol-btn-primary px-3.5 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" /> Şirkət Kopyası Yarat
                </button>
              )}

              {!isLockedRole && (
                <div className="flex items-center gap-2">
                  {!activeRole.is_system && !activeRole.is_global && (
                    <button
                      type="button"
                      onClick={() => handleDeleteRole(activeRole)}
                      className="px-3 py-2 rounded-[9px] bg-red-50 hover:bg-red-100 text-red-700 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Sil
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveRole}
                    className="uyol-btn-primary px-4 py-2 text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" /> {saving ? "Saxlanır..." : "İcazələri Yadda Saxla"}
                  </button>
                </div>
              )}
            </div>

            <PermissionChecklistEditor
              categories={categories}
              catalog={catalog}
              selectedKeys={isCoreLockedRole ? catalog.map((p) => p.key) : draftPerms}
              onChange={setDraftPerms}
              disabled={isLockedRole}
              hideAdminCategory={!canAssignAdmins}
            />
          </>
        ) : (
          <div className="py-12 text-center text-[13px] text-[#555555]">Sol tərəfdən bir rol seçin.</div>
        )}
      </div>

      {/* NEW CUSTOM ROLE MODAL */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateRole}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between shrink-0">
              <h4 className="text-[15px] font-semibold">Yeni Xüsusi Rol Yarat (Atomar İcazələrlə)</h4>
              <button type="button" onClick={() => setShowNewModal(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto text-[12.5px]">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Rolun adı (məs: Baş Mühasib) *"
                  className="uyol-input px-3 py-2"
                  required
                />
                <input
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="Kod (məs: bas_muhasib) *"
                  className="uyol-input px-3 py-2 font-mono"
                  required
                />
                <input
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Qısa təsvir..."
                  className="uyol-input px-3 py-2"
                />
              </div>

              <PermissionChecklistEditor
                categories={categories}
                catalog={catalog}
                selectedKeys={newPerms}
                onChange={setNewPerms}
                hideAdminCategory={!canAssignAdmins}
                maxHeightClass="max-h-[380px]"
              />

              <button
                type="submit"
                disabled={saving}
                className="uyol-btn-primary w-full py-2.5 text-[13px] font-semibold cursor-pointer disabled:opacity-60"
              >
                {saving ? "Yaradılır..." : `Rolu Yarat (${newPerms.length} icazə)`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
