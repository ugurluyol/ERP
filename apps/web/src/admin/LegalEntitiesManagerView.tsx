"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Check,
  Edit3,
  Hash,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Snowflake,
  Star,
  Trash2,
  Users,
  X,
  Zap,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import {
  DEFAULT_DOC_PREFIXES,
  TAX_REGIME_LABELS,
  formatDocNumberPreview,
  useCompanyContext,
  type CompanyBankAccount,
  type DocPrefixesConfig,
  type LegalEntityItem,
} from "@/erp/CompanyContext";
import type { AtomicPermission, PermissionCategory } from "@/admin/RolesAndPermissionsPanel";
import { UserCompanyAccessStudio } from "@/admin/UserCompanyAccessStudio";

const COLOR_SWATCHES = ["#DDF32C", "#0284C7", "#10B981", "#8B5CF6", "#F59E0B", "#EC4899", "#0D9488", "#EF4444"];

const STATUS_META: Record<string, { label: string; cls: string }> = {
  active: { label: "Aktiv", cls: "bg-emerald-100 text-emerald-900 border-emerald-200" },
  standby: { label: "Ehtiyatda", cls: "bg-sky-100 text-sky-900 border-sky-200" },
  frozen: { label: "Dondurulub", cls: "bg-red-100 text-red-900 border-red-200" },
};

const DOC_PREFIX_FIELDS: { key: keyof Omit<DocPrefixesConfig, "separator" | "include_year">; label: string; hint: string }[] = [
  { key: "invoice", label: "Faktura / e-Qaimə", hint: "Satış fakturaları və e-Qaimə" },
  { key: "credit_note", label: "Kredit / Debet Notası", hint: "Düzəliş və storno notaları" },
  { key: "legal_contract", label: "Kommersiya Müqaviləsi", hint: "Müştəri və daşıyıcı müqavilələri" },
  { key: "hr_contract", label: "Əmək Müqaviləsi (HR)", hint: "İşçilərlə bağlanan müqavilələr" },
  { key: "customs", label: "Gömrük Bəyannaməsi", hint: "DGK idxal / ixrac / tranzit" },
  { key: "trip", label: "Reys / Daşıma №", hint: "Yeni açılan reys nömrələri" },
  { key: "tracking", label: "Yük İzləmə Kodu", hint: "track.uyol.app müştəri kodu" },
  { key: "act", label: "Təhvil / Zərər Aktı", hint: "Xidmət və CMR zərər aktları" },
];

export function LegalEntitiesManagerView({ onNotify }: { onNotify: (msg: string) => void }) {
  const { companies, loading, reloadCompanies, setActiveCompanyId } = useCompanyContext();

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Create/Edit form fields
  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [code, setCode] = useState("");
  const [color, setColor] = useState("#0284C7");
  const [voen, setVoen] = useState("");
  const [directorName, setDirectorName] = useState("");
  const [legalAddress, setLegalAddress] = useState("");
  const [country, setCountry] = useState("Azərbaycan");
  const [taxRegime, setTaxRegime] = useState<"vat_18" | "simplified" | "foreign_0" | "exempt">("vat_18");
  const [annualLimit, setAnnualLimit] = useState("200000");
  const [thresholdPct, setThresholdPct] = useState("85");
  const [docPrefix, setDocPrefix] = useState("");
  const [statusVal, setStatusVal] = useState<"active" | "standby" | "frozen">("active");
  const [isDefault, setIsDefault] = useState(false);
  const [notes, setNotes] = useState("");
  const [banks, setBanks] = useState<CompanyBankAccount[]>([
    { bank_name: "", currency: "AZN", iban: "", swift: "", account_no: "" },
  ]);

  // Emergency Failover Modal state
  const [showFailover, setShowFailover] = useState(false);
  const [failFromId, setFailFromId] = useState("");
  const [failToId, setFailToId] = useState("");
  const [failReason, setFailReason] = useState("Hüquqi / bank təhlükəsizliyi üçün təcili ehtiyat şirkətə keçid");

  // Dedicated Document Numbering Prefix Editor state
  const [showPrefixEditor, setShowPrefixEditor] = useState(false);
  const [prefixCompanyId, setPrefixCompanyId] = useState<string>("");
  const [prefixMaster, setPrefixMaster] = useState<string>("");
  const [prefixMap, setPrefixMap] = useState<DocPrefixesConfig>({ ...DEFAULT_DOC_PREFIXES });
  const [prefixSaving, setPrefixSaving] = useState(false);

  const openPrefixEditorFor = (c?: LegalEntityItem) => {
    const target = c || companies.find((x) => x.is_default) || companies[0];
    if (!target) return;
    setPrefixCompanyId(target.id);
    setPrefixMaster(target.doc_prefix || target.code || "UY");
    setPrefixMap({ ...DEFAULT_DOC_PREFIXES, ...(target.doc_prefixes || {}) });
    setShowPrefixEditor(true);
  };

  const handleSaveDocPrefixes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prefixCompanyId) return;
    setPrefixSaving(true);
    try {
      await apiFetch(`/api/v1/admin/companies/${encodeURIComponent(prefixCompanyId)}/doc-prefixes`, {
        method: "PATCH",
        body: JSON.stringify({
          doc_prefix: prefixMaster.trim().toUpperCase(),
          doc_prefixes: prefixMap,
        }),
      });
      await reloadCompanies();
      const cname = companies.find((c) => c.id === prefixCompanyId)?.name || "Şirkət";
      onNotify(`«${cname}» sənəd nömrələmə prefiksləri yadda saxlanıldı ✓`);
    } catch (err: any) {
      onNotify(`Prefikslər saxlanılmadı: ${err?.message || "xəta"}`);
    } finally {
      setPrefixSaving(false);
    }
  };

  // User Company Access Studio (Per-Company Roles & Permissions per Employee)
  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [permissionCategories, setPermissionCategories] = useState<PermissionCategory[]>([]);
  const [permissionsCatalog, setPermissionsCatalog] = useState<AtomicPermission[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [showScopes, setShowScopes] = useState(false);
  const [studioUser, setStudioUser] = useState<any | null>(null);

  const loadUsers = async () => {
    setUsersLoading(true);
    try {
      const [res, roleRes] = await Promise.all([
        apiFetch<any>("/api/v1/auth/accounts"),
        apiFetch<any>("/api/v1/auth/roles").catch(() => ({})),
      ]);
      const list = Array.isArray(res?.accounts) ? res.accounts : Array.isArray(res?.users) ? res.users : [];
      setUsers(list.filter((u: any) => u.status !== "deleted"));
      setRoles(Array.isArray(roleRes?.roles) ? roleRes.roles : []);
      setPermissionCategories(Array.isArray(roleRes?.permission_categories) ? roleRes.permission_categories : []);
      setPermissionsCatalog(Array.isArray(roleRes?.permissions_catalog) ? roleRes.permissions_catalog : []);
    } catch (err: any) {
      setUsers([]);
      onNotify(`İstifadəçilər yüklənmədi: ${err?.message || "xəta"}`);
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    if (showScopes) loadUsers();
  }, [showScopes]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setShortName("");
    setCode("");
    setColor(COLOR_SWATCHES[companies.length % COLOR_SWATCHES.length]);
    setVoen("");
    setDirectorName("");
    setLegalAddress("");
    setCountry("Azərbaycan");
    setTaxRegime("vat_18");
    setAnnualLimit("200000");
    setThresholdPct("85");
    setDocPrefix("");
    setStatusVal("active");
    setIsDefault(false);
    setNotes("");
    setBanks([{ bank_name: "", currency: "AZN", iban: "", swift: "", account_no: "" }]);
  };

  const openEdit = (c: LegalEntityItem) => {
    setEditingId(c.id);
    setName(c.name);
    setShortName(c.short_name);
    setCode(c.code);
    setColor(c.color || "#0284C7");
    setVoen(c.voen || "");
    setDirectorName(c.director_name || "");
    setLegalAddress(c.legal_address || "");
    setCountry(c.country || "Azərbaycan");
    setTaxRegime(c.tax_regime || "vat_18");
    setAnnualLimit(String(c.annual_tax_limit_azn ?? 200000));
    setThresholdPct(String(c.tax_alert_threshold_pct ?? 85));
    setDocPrefix(c.doc_prefix || "");
    setStatusVal(c.status || "active");
    setIsDefault(Boolean(c.is_default));
    setNotes(c.notes || "");
    setBanks(
      c.bank_accounts && c.bank_accounts.length > 0
        ? c.bank_accounts
        : [{ bank_name: "", currency: "AZN", iban: "", swift: "", account_no: "" }]
    );
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        short_name: name.trim(),
        code: code.trim().toUpperCase(),
        color,
        voen: voen.trim(),
        director_name: directorName.trim(),
        legal_address: legalAddress.trim(),
        country: country.trim() || "Azərbaycan",
        tax_regime: taxRegime,
        annual_tax_limit_azn: Math.max(0, Number(annualLimit || 0)),
        tax_alert_threshold_pct: Math.min(100, Math.max(10, Number(thresholdPct || 85))),
        doc_prefix: docPrefix.trim().toUpperCase(),
        status: statusVal,
        is_default: isDefault,
        notes: notes.trim(),
        bank_accounts: banks.filter((b) => b.bank_name.trim() || b.iban.trim()),
      };
      if (editingId) {
        await apiFetch(`/api/v1/admin/companies/${encodeURIComponent(editingId)}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        onNotify(`«${payload.name}» yeniləndi ✓`);
      } else {
        await apiFetch("/api/v1/admin/companies", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        onNotify(`Yeni hüquqi şəxs «${payload.name}» əlavə edildi ✓`);
      }
      setShowForm(false);
      resetForm();
      await reloadCompanies();
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message || "yadda saxlanılmadı"}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (c: LegalEntityItem) => {
    try {
      await apiFetch(`/api/v1/admin/companies/${encodeURIComponent(c.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ is_default: true, status: "active" }),
      });
      await reloadCompanies();
      onNotify(`«${c.name}» əsas (default) şirkət təyin edildi ✓`);
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message || "yenilənmədi"}`);
    }
  };

  const handleDelete = async (c: LegalEntityItem) => {
    if (!window.confirm(`«${c.name}» şirkətini silmək istəyirsiniz?`)) return;
    try {
      await apiFetch(`/api/v1/admin/companies/${encodeURIComponent(c.id)}`, { method: "DELETE" });
      await reloadCompanies();
      onNotify(`«${c.name}» silindi.`);
    } catch (err: any) {
      onNotify(`Silinmədi: ${err?.message || "xəta"}`);
    }
  };

  const handleFailoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!failFromId || !failToId || failFromId === failToId) {
      onNotify("Dondurulacaq və keçiləcək fərqli şirkətləri seçin.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/api/v1/admin/companies/failover", {
        method: "POST",
        body: JSON.stringify({
          from_company_id: failFromId,
          to_company_id: failToId,
          reason: failReason.trim(),
        }),
      });
      await reloadCompanies();
      setActiveCompanyId(failToId);
      setShowFailover(false);
      onNotify("⚡ TƏCİLİ KEÇİD TAMAMLANDI! Yeni əməliyyatlar artıq ehtiyat şirkət üzərindən gedir ✓");
    } catch (err: any) {
      onNotify(`Failover xətası: ${err?.message || "icra olunmadı"}`);
    } finally {
      setSaving(false);
    }
  };

  const activeCount = companies.filter((c) => c.status === "active").length;
  const standbyCount = companies.filter((c) => c.status === "standby").length;
  const frozenCount = companies.filter((c) => c.status === "frozen").length;
  const alertCount = companies.filter((c) => c.tax_alert_level === "warning" || c.tax_alert_level === "critical").length;

  return (
    <div className="space-y-4 text-[12.5px]">
      {/* HERO & ACTION BAR */}
      <div className="rounded-[16px] bg-[#1E1E1E] text-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#DDF32C] inline-flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5" /> HOLDİNQ &amp; ÇOXLU HÜQUQİ ŞƏXS (EYNİ BAZA · `company_id`)
          </div>
          <h2 className="text-[20px] font-extrabold">Şirkətlərim (Hüquqi Şəxslər)</h2>
          <p className="text-[12px] text-[#CFCFD8]">
            Eyni komanda və eyni məlumat bazası ilə birdən çox MMC / xarici şirkət idarə edin. Hüquqi/vergi riskində 1 kliklə ehtiyat şirkətə keçin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {companies.length > 0 && (
            <button
              type="button"
              onClick={() => (showPrefixEditor ? setShowPrefixEditor(false) : openPrefixEditorFor())}
              className={`px-3.5 py-2 rounded-[10px] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                showPrefixEditor
                  ? "bg-[#DDF32C] text-[#1E1E1E]"
                  : "bg-white/10 hover:bg-white/20 text-white"
              }`}
            >
              <Hash className="w-4 h-4 text-[#DDF32C]" />
              <span>Sənəd Prefiksləri</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowScopes((v) => !v)}
            className="px-3.5 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <KeyRound className="w-4 h-4 text-[#DDF32C]" />
            <span>Əməkdaşların Şirkət Girişləri</span>
          </button>

          {companies.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                const def = companies.find((c) => c.is_default) || companies[0];
                const alt = companies.find((c) => c.id !== def?.id && c.status !== "frozen") || companies.find((c) => c.id !== def?.id);
                setFailFromId(def?.id || "");
                setFailToId(alt?.id || "");
                setShowFailover(true);
              }}
              className="px-3.5 py-2 rounded-[10px] bg-red-600 hover:bg-red-700 text-white text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Zap className="w-4 h-4" /> Təcili Keçid (Failover)
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm((v) => !v);
            }}
            className="uyol-btn-primary px-4 py-2 text-[12px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Yeni Şirkət Əlavə Et
          </button>

          <button
            type="button"
            onClick={reloadCompanies}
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
          <div className="text-[11px] font-semibold text-[#64748B]">Cəmi Hüquqi Şəxs</div>
          <div className="text-[22px] font-extrabold text-[#1E1E1E]">{companies.length}</div>
          <div className="text-[11px] text-[#64748B]">Aktiv: {activeCount} · Ehtiyatda: {standbyCount}</div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] font-semibold text-[#64748B]">Dondurulmuş (Frozen)</div>
          <div className={`text-[22px] font-extrabold ${frozenCount > 0 ? "text-red-600" : "text-[#1E1E1E]"}`}>
            {frozenCount}
          </div>
          <div className="text-[11px] text-[#64748B]">Hüquqi/bank izolyasiyasında</div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] font-semibold text-[#64748B]">Vergi Limiti Xəbərdarlığı</div>
          <div className={`text-[22px] font-extrabold ${alertCount > 0 ? "text-amber-600" : "text-emerald-700"}`}>
            {alertCount}
          </div>
          <div className="text-[11px] text-[#64748B]">{alertCount > 0 ? "Həddə yaxınlaşan şirkət var" : "Bütün limitlər normaldır ✓"}</div>
        </div>
        <div className="uyol-card p-3.5 bg-[#FAFDF0] border-[#DDF32C]">
          <div className="text-[11px] font-semibold text-[#64748B]">Əsas (Default) Şirkət</div>
          <div className="text-[15px] font-extrabold text-[#1E1E1E] truncate mt-1">
            {companies.find((c) => c.is_default)?.name || companies[0]?.name || "—"}
          </div>
          <div className="text-[11px] text-[#555555]">Yeni sənədlər avtomatik bu adla çıxır</div>
        </div>
      </div>

      {/* DEDICATED DOCUMENT NUMBERING PREFIX EDITOR */}
      {showPrefixEditor && companies.length > 0 && (
        <form
          onSubmit={handleSaveDocPrefixes}
          className="uyol-card p-5 border-2 border-[#1E1E1E] space-y-4 bg-[#FCFCFE]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[16px] font-extrabold text-[#1E1E1E] inline-flex items-center gap-1.5">
                <Hash className="w-4 h-4 text-[#0284C7]" /> Sənəd Nömrələmə Prefiksləri Redaktoru
              </h3>
              <p className="text-[11.5px] text-[#64748B]">
                Hər hüquqi şəxs (MMC) üçün sənədlərin avtomatik nömrələnmə formatını və prefiksini təyin edin.
              </p>
            </div>
            <button type="button" onClick={() => setShowPrefixEditor(false)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* COMPANY SELECTOR PILLS */}
          <div className="flex flex-wrap items-center gap-1.5">
            {companies.map((c) => {
              const active = c.id === prefixCompanyId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => openPrefixEditorFor(c)}
                  className={`px-3 py-1.5 rounded-full text-[11.5px] font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
                    active
                      ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E]"
                      : "bg-white text-[#334155] border-[#DDE1EE] hover:border-[#1E1E1E]"
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.color || "#0284C7" }} />
                  <span>{c.name}</span>
                  <span className="font-mono opacity-75">({c.doc_prefix})</span>
                </button>
              );
            })}
          </div>

          {/* MASTER PREFIX + FORMAT CONTROLS */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3.5 rounded-[12px] bg-[#F2F4FA] border border-[#E2E6F0]">
            <div>
              <label className="block text-[11px] font-extrabold text-[#1E1E1E] mb-1">
                Şirkət Ana Prefiksi (Bütün sənədlərin başlığı)
              </label>
              <input
                value={prefixMaster}
                onChange={(e) => setPrefixMaster(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "").slice(0, 16))}
                placeholder="məs: AZL"
                required
                className="uyol-input w-full px-3 py-2 font-mono font-extrabold uppercase bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-[#1E1E1E] mb-1">Ayırıcı Simvol</label>
              <select
                value={prefixMap.separator}
                onChange={(e) => setPrefixMap((p) => ({ ...p, separator: e.target.value as any }))}
                className="uyol-input w-full px-3 py-2 bg-white font-bold cursor-pointer"
              >
                <option value="-">Tire (-) — məs: {prefixMaster || "UY"}-INV-2026-0001</option>
                <option value="/">Çəp xətt (/) — məs: {prefixMaster || "UY"}/INV/2026/0001</option>
                <option value=".">Nöqtə (.) — məs: {prefixMaster || "UY"}.INV.2026.0001</option>
              </select>
            </div>
            <div className="flex items-end">
              <label className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-[9px] bg-white border border-[#DDE1EE] cursor-pointer">
                <div>
                  <div className="text-[11.5px] font-extrabold text-[#1E1E1E]">İli nömrəyə daxil et</div>
                  <div className="text-[10.5px] text-[#64748B]">Cari il ({new Date().getFullYear()}) avtomatik əlavə olunur</div>
                </div>
                <input
                  type="checkbox"
                  checked={prefixMap.include_year}
                  onChange={(e) => setPrefixMap((p) => ({ ...p, include_year: e.target.checked }))}
                  className="w-4 h-4 accent-[#1E1E1E]"
                />
              </label>
            </div>
          </div>

          {/* PER-DOCUMENT-TYPE PREFIXES GRID */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {DOC_PREFIX_FIELDS.map((f) => {
              const val = String(prefixMap[f.key] || "");
              const preview = formatDocNumberPreview(prefixMaster, val, prefixMap.separator, prefixMap.include_year);
              return (
                <div key={f.key} className="p-3 rounded-[12px] bg-white border border-[#E2E6F0] space-y-1.5">
                  <div className="font-extrabold text-[12px] text-[#1E1E1E]">{f.label}</div>
                  <div className="text-[10.5px] text-[#64748B]">{f.hint}</div>
                  <input
                    value={val}
                    onChange={(e) =>
                      setPrefixMap((p) => ({
                        ...p,
                        [f.key]: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "").slice(0, 12),
                      }))
                    }
                    className="uyol-input w-full px-2.5 py-1.5 font-mono font-bold uppercase text-[12px]"
                  />
                  <div className="pt-0.5 flex items-center justify-between text-[10.5px]">
                    <span className="text-[#64748B]">Nümunə:</span>
                    <span className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] font-mono font-bold">
                      {preview}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECECF2]">
            <button
              type="button"
              onClick={() => setPrefixMap({ ...DEFAULT_DOC_PREFIXES })}
              className="uyol-btn-secondary px-3.5 py-2 text-[11.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Standart Prefikslərə Qaytar
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPrefixEditor(false)}
                className="uyol-btn-secondary px-4 py-2 cursor-pointer"
              >
                Bağla
              </button>
              <button
                type="submit"
                disabled={prefixSaving}
                className="uyol-btn-primary px-6 py-2 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {prefixSaving ? "Saxlanılır..." : "Prefiksləri Yadda Saxla ✓"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* EMERGENCY FAILOVER MODAL */}
      {showFailover && (
        <form
          onSubmit={handleFailoverSubmit}
          className="uyol-card p-5 border-2 border-red-600 bg-red-50/40 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-red-900">
              <ShieldAlert className="w-5 h-5 text-red-600" />
              <div>
                <h3 className="text-[16px] font-extrabold">⚡ Təcili Şirkət Keçidi (Emergency Failover)</h3>
                <p className="text-[11.5px] text-red-800">
                  Problemli şirkət dərhal «Dondurulub» statusuna keçir, seçilmiş ehtiyat şirkət isə bütün sistemdə yeni «Əsas Şirkət» olur.
                </p>
              </div>
            </div>
            <button type="button" onClick={() => setShowFailover(false)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-red-900 mb-1">1. Dondurulacaq Şirkət</label>
              <select
                value={failFromId}
                onChange={(e) => setFailFromId(e.target.value)}
                required
                className="uyol-input w-full px-3 py-2 bg-white font-bold"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.voen || c.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-emerald-900 mb-1">2. Yeni Əsas (Ehtiyat) Şirkət</label>
              <select
                value={failToId}
                onChange={(e) => setFailToId(e.target.value)}
                required
                className="uyol-input w-full px-3 py-2 bg-white font-bold"
              >
                {companies
                  .filter((c) => c.id !== failFromId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({STATUS_META[c.status]?.label || c.status})
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#1E1E1E] mb-1">3. Keçid Səbəbi (Audit Loga düşür)</label>
              <input
                value={failReason}
                onChange={(e) => setFailReason(e.target.value)}
                required
                className="uyol-input w-full px-3 py-2 bg-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowFailover(false)} className="uyol-btn-secondary px-4 py-2 cursor-pointer">
              Ləğv et
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-[10px] bg-red-600 hover:bg-red-700 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Zap className="w-4 h-4" /> Təcili Keçidi Təsdiqlə
            </button>
          </div>
        </form>
      )}

      {/* PER-COMPANY EMPLOYEE ACCESS PASSES PANEL */}
      {showScopes && (
        <div className="uyol-card p-5 border-2 border-[#1E1E1E] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-extrabold text-[#1E1E1E] inline-flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-[#0284C7]" /> Əməkdaşların Şirkət Giriş Kartları &amp; Şirkətə Özəl Səlahiyyətlər
              </h3>
              <p className="text-[11.5px] text-[#64748B]">
                Hər əməkdaş üçün hansı şirkətlərdə işləyəcəyini və <b>hər şirkət daxilində ayrıca rol və modul icazələrini</b> (məs. A şirkətində Maaşlar açıq, B şirkətində bağlı) təyin edin.
              </p>
            </div>
            <button type="button" onClick={() => setShowScopes(false)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2 max-h-[380px] overflow-y-auto">
            {usersLoading ? (
              <div className="p-4 text-center text-[12px] text-[#64748B]">İstifadəçilər yüklənir...</div>
            ) : users.length === 0 ? (
              <div className="p-4 text-center text-[12px] text-[#64748B]">Aktiv istifadəçi tapılmadı.</div>
            ) : (
              users.map((u) => {
                const isPriv = u.role_code === "super_admin" || u.role_code === "owner";
                const memberships: any[] = Array.isArray(u.company_memberships)
                  ? u.company_memberships.filter((m: any) => m.is_active)
                  : [];
                return (
                  <div
                    key={u.id}
                    className="p-3 rounded-[12px] bg-[#F8F9FC] border border-[#E4E7F0] flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#1E1E1E] flex items-center gap-1.5 flex-wrap">
                        <span>{u.full_name}</span>
                        <span className="text-[11px] font-normal text-[#64748B]">({u.email})</span>
                      </div>
                      <div className="text-[11px] text-[#64748B]">Əsas rol: {u.role_name || u.role_code}</div>
                    </div>

                    {isPriv ? (
                      <span className="px-3 py-1 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-bold">
                        Sahibkar · Bütün şirkətlərə tam giriş
                      </span>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {memberships.length > 0 ? (
                          memberships.map((m) => {
                            const co = companies.find((c) => c.id === m.company_id);
                            const rLabel = roles.find((r) => r.code === m.role_code)?.name || m.role_code;
                            const hasDiff =
                              (m.extra_permissions?.length || 0) > 0 || (m.revoked_permissions?.length || 0) > 0;
                            return (
                              <span
                                key={m.company_id}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-[#D8DCE6] text-[11px] font-semibold text-[#1E1E1E]"
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: co?.color || "#0284C7" }}
                                />
                                <span>{co?.name || m.company_id.slice(0, 6)}</span>
                                <span className="text-[#64748B]">· {rLabel}</span>
                                {hasDiff && (
                                  <span className="px-1 rounded bg-amber-100 text-amber-900 text-[9.5px] font-bold">
                                    Fərdi
                                  </span>
                                )}
                              </span>
                            );
                          })
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-white border border-[#E4E7F0] text-[11px] text-[#64748B]">
                            Hələ fərdi şirkət kartı təyin edilməyib
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => setStudioUser(u)}
                          className="px-3 py-1.5 rounded-[9px] bg-[#1E1E1E] text-[#DDF32C] hover:opacity-90 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Giriş Kartlarını Tənzimlə</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {studioUser && (
        <UserCompanyAccessStudio
          user={studioUser}
          companies={companies}
          roles={roles}
          permissionCategories={permissionCategories}
          permissionsCatalog={permissionsCatalog}
          canAssignAdmins
          onClose={() => setStudioUser(null)}
          onSaved={async () => {
            await loadUsers();
            await reloadCompanies();
          }}
          onNotify={onNotify}
        />
      )}

      {/* CREATE / EDIT FORM */}
      {showForm && (
        <form onSubmit={handleSave} className="uyol-card p-5 border-2 border-[#1E1E1E] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[16px] font-extrabold text-[#1E1E1E]">
              {editingId ? "Hüquqi Şəxsi Redaktə Et" : "Yeni Hüquqi Şəxs (MMC / Xarici Şirkət)"}
            </h3>
            <button type="button" onClick={() => setShowForm(false)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Tam Hüquqi Ad (Topbarda görünəcək) *</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="məs: AzLogistika Trans MMC" required className="uyol-input w-full px-3 py-2 font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Şirkət Kodu</label>
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="AZL" className="uyol-input w-full px-3 py-2 font-mono uppercase" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1 flex items-center justify-between">
                <span>Sənəd Nömrələmə Prefiksi</span>
                <span className="font-mono text-[10px] text-[#0284C7]">
                  {(docPrefix || code || "UY").toUpperCase()}-INV-{new Date().getFullYear()}-0001
                </span>
              </label>
              <input value={docPrefix} onChange={(e) => setDocPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ""))} placeholder="məs: AZL" className="uyol-input w-full px-3 py-2 font-mono font-bold uppercase" />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">VÖEN</label>
              <input value={voen} onChange={(e) => setVoen(e.target.value)} placeholder="1405123451" className="uyol-input w-full px-3 py-2 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Direktor (Ad Soyad)</label>
              <input value={directorName} onChange={(e) => setDirectorName(e.target.value)} placeholder="Direktorun adı" className="uyol-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Ölkə</label>
              <input value={country} onChange={(e) => setCountry(e.target.value)} className="uyol-input w-full px-3 py-2" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Vergi Rejimi</label>
              <select value={taxRegime} onChange={(e) => setTaxRegime(e.target.value as any)} className="uyol-input w-full px-3 py-2 bg-white">
                <option value="vat_18">ƏDV Ödəyicisi (18%)</option>
                <option value="simplified">Sadələşdirilmiş Vergi</option>
                <option value="foreign_0">Xarici / Beynəlxalq (0%)</option>
                <option value="exempt">ƏDV-dən Azad</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Hüquqi Ünvan</label>
              <input value={legalAddress} onChange={(e) => setLegalAddress(e.target.value)} placeholder="Bakı ş., Nizami r..." className="uyol-input w-full px-3 py-2" />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">İllik Vergi Limiti (AZN · 0 = limitsiz)</label>
              <input type="number" min="0" step="1000" value={annualLimit} onChange={(e) => setAnnualLimit(e.target.value)} className="uyol-input w-full px-3 py-2 font-bold" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#555555] mb-1">Xəbərdarlıq Həddi (%) &amp; Status</label>
              <div className="grid grid-cols-2 gap-1.5">
                <input type="number" min="10" max="100" value={thresholdPct} onChange={(e) => setThresholdPct(e.target.value)} className="uyol-input px-2.5 py-2 font-bold" />
                <select value={statusVal} onChange={(e) => setStatusVal(e.target.value as any)} className="uyol-input px-2 py-2 bg-white">
                  <option value="active">Aktiv</option>
                  <option value="standby">Ehtiyatda</option>
                  <option value="frozen">Dondurulub</option>
                </select>
              </div>
            </div>
          </div>

          {/* Color & Bank Accounts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-[#ECECF2]">
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-[#555555]">Rəng Nişanı (Reyslərdə və Cədvəllərdə)</div>
              <div className="flex items-center gap-2 flex-wrap">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColor(hex)}
                    className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                      color === hex ? "border-[#1E1E1E] scale-110" : "border-white shadow-xs"
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="w-7 h-7 rounded border cursor-pointer" />
              </div>
              <label className="inline-flex items-center gap-2 pt-2 font-bold cursor-pointer">
                <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="w-4 h-4 accent-[#1E1E1E]" />
                <span>Əsas (Default) şirkət təyin et</span>
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#555555]">Bank Hesabları (IBAN)</span>
                <button
                  type="button"
                  onClick={() => setBanks((p) => [...p, { bank_name: "", currency: "USD", iban: "", swift: "", account_no: "" }])}
                  className="text-[11px] font-bold text-[#0284C7] hover:underline cursor-pointer"
                >
                  + Bank əlavə et
                </button>
              </div>
              {banks.map((b, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1.5">
                  <input
                    value={b.bank_name}
                    onChange={(e) => setBanks((p) => p.map((x, i) => (i === idx ? { ...x, bank_name: e.target.value } : x)))}
                    placeholder="Bank adı (ABB / Kapital)"
                    className="uyol-input col-span-4 px-2 py-1.5"
                  />
                  <select
                    value={b.currency}
                    onChange={(e) => setBanks((p) => p.map((x, i) => (i === idx ? { ...x, currency: e.target.value } : x)))}
                    className="uyol-input col-span-2 px-1.5 py-1.5 bg-white"
                  >
                    <option value="AZN">AZN</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                  </select>
                  <input
                    value={b.iban}
                    onChange={(e) => setBanks((p) => p.map((x, i) => (i === idx ? { ...x, iban: e.target.value } : x)))}
                    placeholder="AZ21NABZ..."
                    className="uyol-input col-span-5 px-2 py-1.5 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setBanks((p) => p.filter((_, i) => i !== idx))}
                    className="col-span-1 text-red-600 hover:bg-red-50 rounded flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#ECECF2]">
            <button type="button" onClick={() => setShowForm(false)} className="uyol-btn-secondary px-4 py-2 cursor-pointer">
              Ləğv et
            </button>
            <button type="submit" disabled={saving} className="uyol-btn-primary px-6 py-2 font-extrabold cursor-pointer">
              {saving ? "Yadda saxlanılır..." : editingId ? "Yadda Saxla ✓" : "Şirkəti Yarat ✓"}
            </button>
          </div>
        </form>
      )}

      {/* LEGAL ENTITIES GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {companies.map((c) => {
          const stMeta = STATUS_META[c.status] || STATUS_META.active;
          const pct = Math.min(100, c.tax_limit_utilization_pct || 0);
          return (
            <div
              key={c.id}
              className="uyol-card p-5 space-y-3 border-2"
              style={{ borderLeftWidth: 6, borderLeftColor: c.color || "#DDF32C", borderColor: c.is_default ? "#1E1E1E" : "#E4E7F0" }}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] font-mono text-[11px] font-bold">
                      {c.code}
                    </span>
                    <h3 className="text-[16px] font-extrabold text-[#1E1E1E]">{c.name}</h3>
                    {c.is_default && (
                      <span className="px-2 py-0.5 rounded-full bg-[#F5FBD1] border border-[#1E1E1E] text-[#1E1E1E] text-[10px] font-extrabold inline-flex items-center gap-1">
                        <Star className="w-3 h-3 fill-current" /> Əsas
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${stMeta.cls}`}>
                      {c.status === "frozen" && <Snowflake className="w-3 h-3 inline mr-1" />}
                      {stMeta.label}
                    </span>
                  </div>
                  <div className="text-[11.5px] text-[#64748B] flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>VÖEN: <b className="font-mono text-[#1E1E1E]">{c.voen || "—"}</b></span>
                    <span>Direktor: <b>{c.director_name || "—"}</b></span>
                    <span>{TAX_REGIME_LABELS[c.tax_regime] || c.tax_regime}</span>
                    <button
                      type="button"
                      onClick={() => openPrefixEditorFor(c)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F2F4FA] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-bold transition-colors cursor-pointer"
                      title="Bu şirkətin sənəd nömrələmə prefikslərini redaktə et"
                    >
                      <Hash className="w-3 h-3" />
                      <span>Prefiks: <b className="font-mono">{c.doc_prefix}</b> · Redaktə et</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  {!c.is_default && c.status !== "frozen" && (
                    <button
                      type="button"
                      onClick={() => handleSetDefault(c)}
                      title="Əsas şirkət et"
                      className="px-2.5 py-1 rounded-lg bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[11px] font-bold cursor-pointer"
                    >
                      Əsas et
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(c)}
                    className="p-1.5 rounded-lg bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] cursor-pointer"
                    title="Redaktə et"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  {!c.is_default && companies.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDelete(c)}
                      className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer"
                      title="Sil"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {c.status === "frozen" && c.frozen_reason && (
                <div className="p-2.5 rounded-[9px] bg-red-50 border border-red-200 text-red-900 text-[11.5px] font-semibold">
                  ❄ Dondurulma səbəbi: {c.frozen_reason}
                </div>
              )}

              {/* SMART TAX / REVENUE LIMIT PROGRESS BAR */}
              <div className="p-3 rounded-[10px] bg-[#F8F9FC] border border-[#E4E7F0] space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="font-bold text-[#334155]">İllik Vergi / Dövriyyə Limiti</span>
                  {c.annual_tax_limit_azn > 0 ? (
                    <span
                      className={`font-extrabold ${
                        c.tax_alert_level === "critical"
                          ? "text-red-700"
                          : c.tax_alert_level === "warning"
                            ? "text-amber-700"
                            : "text-emerald-700"
                      }`}
                    >
                      {c.ytd_revenue_azn.toLocaleString("az-AZ")} / {c.annual_tax_limit_azn.toLocaleString("az-AZ")} AZN ({c.tax_limit_utilization_pct}%)
                    </span>
                  ) : (
                    <span className="font-bold text-[#64748B]">
                      Dövriyyə: {c.ytd_revenue_azn.toLocaleString("az-AZ")} AZN (Limitsiz)
                    </span>
                  )}
                </div>
                {c.annual_tax_limit_azn > 0 && (
                  <div className="h-2 rounded-full bg-[#E2E5EE] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        c.tax_alert_level === "critical"
                          ? "bg-red-600"
                          : c.tax_alert_level === "warning"
                            ? "bg-amber-500"
                            : "bg-emerald-600"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
                {(c.tax_alert_level === "warning" || c.tax_alert_level === "critical") && (
                  <div className="text-[11px] font-bold text-amber-900 inline-flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span>
                      {c.tax_alert_level === "critical"
                        ? "Vergi limiti keçilib! Yeni sifarişləri digər aktiv şirkətə yönəldin."
                        : `Limitin ${c.tax_alert_threshold_pct}% həddinə çatılıb — növbəti reysləri digər şirkətə yönəltmək tövsiyə olunur.`}
                    </span>
                  </div>
                )}
              </div>

              {c.bank_accounts && c.bank_accounts.length > 0 && (
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {c.bank_accounts.map((b, i) => (
                    <span key={i} className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[#334155] font-mono">
                      {b.bank_name} ({b.currency}): {b.iban || b.account_no}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
