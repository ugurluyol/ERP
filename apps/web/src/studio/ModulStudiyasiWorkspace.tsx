"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Blocks,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  FileSpreadsheet,
  Layers,
  Loader2,
  Lock,
  Plus,
  Rocket,
  ShieldCheck,
  Sparkles,
  Table2,
  Trash2,
  Upload,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { StudioStatusOption } from "@/erp/OperationsTaskBoard";
import {
  STUDIO_COLOR_OPTIONS,
  STUDIO_ICON_OPTIONS,
  STUDIO_NAV_GROUPS,
  getStudioIcon,
  getStudioNavGroupInfo,
  type StudioModuleItem,
  type StudioRolePermission,
} from "./studioTypes";

interface WizardColDraft {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "select" | "boolean";
  optionsText: string;
  required: boolean;
}

interface WizardTableDraft {
  name: string;
  description: string;
  columns: WizardColDraft[];
  initial_rows: any[];
  sourceLabel?: string;
}

interface CompanyRoleItem {
  id: string;
  code: string;
  name: string;
  description?: string;
}

const MANDATORY_ROLES = new Set(["super_admin", "owner", "company_admin"]);

const DEFAULT_WIZARD_STATUSES: StudioStatusOption[] = [
  { key: "Gözləyir", label: "Gözləyir", color: "#F59E0B", show_as_task: true, next_key: "İcradadır", next_label: "İcraya götür" },
  { key: "İcradadır", label: "İcradadır", color: "#0284C7", show_as_task: true, next_key: "Tamamlandı", next_label: "Tamamla ✓" },
  { key: "Tamamlandı", label: "Tamamlandı", color: "#10B981", show_as_task: false, next_key: "", next_label: "" },
];

const WIZARD_STEPS = [
  { num: 1, title: "Ad, İkon & Menyu", desc: "Bölmənin adı, rəngi və sol menyudakı yeri" },
  { num: 2, title: "Cədvəl(lər) & Excel", desc: "Sütunlar və ya Excel faylından avtomatik idxal" },
  { num: 3, title: "Əməliyyat Mərhələləri & Statistika", desc: "Status mərhələləri və statistika ayarları" },
  { num: 4, title: "Rollar & İcazələr", desc: "Kimlər baxa və dəyişə bilər (Sahibkar & Admin məcburi)" },
  { num: 5, title: "Önizləmə & Dərc Et", desc: "Son yoxlama və sol menyuya əlavə etmə" },
];

export function ModulStudiyasiWorkspace({
  canCreate = true,
  canEdit = true,
  canEditPermissions = true,
  canDelete = true,
  onOpenModule,
  onModulesChanged,
  onNotify,
}: {
  canCreate?: boolean;
  canEdit?: boolean;
  canEditPermissions?: boolean;
  canDelete?: boolean;
  onOpenModule: (moduleId: string) => void;
  onModulesChanged: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}) {
  const [modules, setModules] = useState<StudioModuleItem[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [companyRoles, setCompanyRoles] = useState<CompanyRoleItem[]>([]);
  const [loading, setLoading] = useState(true);

  // View mode: list vs 5-step wizard
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null);
  const [step, setStep] = useState<number>(1);
  const [saving, setSaving] = useState(false);

  // Step 1: Identity
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("Layers");
  const [color, setColor] = useState("#0284C7");
  const [navGroup, setNavGroup] = useState("custom");

  // Step 2: Tables
  const [tablesDraft, setTablesDraft] = useState<WizardTableDraft[]>([
    {
      name: "Əsas Cədvəl",
      description: "",
      columns: [
        { key: "title", label: "Ad / Başlıq", type: "text", optionsText: "", required: true },
        { key: "amount", label: "Məbləğ (AZN)", type: "number", optionsText: "", required: false },
        { key: "date", label: "Tarix", type: "date", optionsText: "", required: false },
        { key: "status", label: "Status", type: "select", optionsText: "Gözləyir, İcradadır, Tamamlandı", required: false },
      ],
      initial_rows: [],
    },
  ]);
  const [excelUploadingIdx, setExcelUploadingIdx] = useState<number | null>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);
  const [excelTargetIdx, setExcelTargetIdx] = useState<number>(0);

  // Step 3: Workflow & Analytics
  const [statusOptions, setStatusOptions] = useState<StudioStatusOption[]>(DEFAULT_WIZARD_STATUSES);
  const [sumColumn, setSumColumn] = useState("");
  const [groupColumn, setGroupColumn] = useState("status");

  // Step 4: Role Permissions
  const [rolePermsMap, setRolePermsMap] = useState<Record<string, StudioRolePermission>>({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, tRes, rRes] = await Promise.all([
        apiFetch<any>("/api/v1/studio/modules").catch(() => ({ modules: [] })),
        apiFetch<any>("/api/v1/studio/templates").catch(() => ({ templates: [] })),
        apiFetch<any>("/api/v1/auth/roles").catch(() => ({ roles: [] })),
      ]);
      setModules(mRes?.modules || []);
      setTemplates(tRes?.templates || []);
      setCompanyRoles(rRes?.roles || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const initRoleMatrix = useCallback(
    (existing?: StudioRolePermission[]) => {
      const next: Record<string, StudioRolePermission> = {
        owner: { role_code: "owner", can_view: true, can_create: true, can_edit: true, can_delete: true, can_export: true, mandatory: true },
        company_admin: { role_code: "company_admin", can_view: true, can_create: true, can_edit: true, can_delete: true, can_export: true, mandatory: true },
        super_admin: { role_code: "super_admin", can_view: true, can_create: true, can_edit: true, can_delete: true, can_export: true, mandatory: true },
      };
      for (const r of companyRoles) {
        const code = (r.code || "").toLowerCase();
        if (!code || MANDATORY_ROLES.has(code)) continue;
        const found = existing?.find((e) => e.role_code.toLowerCase() === code);
        next[code] = found
          ? { ...found, role_code: code }
          : { role_code: code, can_view: false, can_create: false, can_edit: false, can_delete: false, can_export: false };
      }
      if (existing) {
        for (const e of existing) {
          const code = e.role_code.toLowerCase();
          if (!next[code]) next[code] = { ...e, role_code: code };
        }
      }
      setRolePermsMap(next);
    },
    [companyRoles]
  );

  const openNewWizard = (tpl?: any) => {
    setEditingModuleId(null);
    setStep(1);
    if (tpl) {
      setName(tpl.name || "");
      setDescription(tpl.description || "");
      setIcon(tpl.icon || "Layers");
      setColor(tpl.color || "#0284C7");
      setNavGroup(tpl.nav_group || "custom");
      setTablesDraft([
        {
          name: tpl.table_name || `${tpl.name} Cədvəli`,
          description: tpl.description || "",
          columns: (tpl.columns || []).map((c: any) => ({
            key: c.key || "",
            label: c.label || "",
            type: c.type || "text",
            optionsText: (c.options || []).join(", "),
            required: Boolean(c.required),
          })),
          initial_rows: [],
        },
      ]);
      setSumColumn(tpl.analytics_config?.sum_column || "");
      setGroupColumn(tpl.analytics_config?.group_column || "status");
    } else {
      setName("");
      setDescription("");
      setIcon("Layers");
      setColor("#0284C7");
      setNavGroup("custom");
      setTablesDraft([
        {
          name: "Əsas Cədvəl",
          description: "",
          columns: [
            { key: "title", label: "Ad / Başlıq", type: "text", optionsText: "", required: true },
            { key: "amount", label: "Məbləğ (AZN)", type: "number", optionsText: "", required: false },
            { key: "date", label: "Tarix", type: "date", optionsText: "", required: false },
            { key: "status", label: "Status", type: "select", optionsText: "Gözləyir, İcradadır, Tamamlandı", required: false },
          ],
          initial_rows: [],
        },
      ]);
      setSumColumn("amount");
      setGroupColumn("status");
    }
    setStatusOptions(DEFAULT_WIZARD_STATUSES);
    initRoleMatrix();
    setWizardOpen(true);
  };

  const openEditWizard = (mod: StudioModuleItem) => {
    setEditingModuleId(mod.id);
    setStep(1);
    setName(mod.name);
    setDescription(mod.description || "");
    setIcon(mod.icon || "Layers");
    setColor(mod.color || "#0284C7");
    setNavGroup(mod.nav_group || "custom");
    setTablesDraft(
      (mod.tables || []).map((t) => ({
        name: t.name,
        description: t.description || "",
        columns: (t.columns || []).map((c) => ({
          key: c.key,
          label: c.label,
          type: (c.type as any) || "text",
          optionsText: (c.options || []).join(", "),
          required: Boolean(c.required),
        })),
        initial_rows: [],
      }))
    );
    setStatusOptions(mod.status_options?.length ? mod.status_options : DEFAULT_WIZARD_STATUSES);
    setSumColumn(mod.analytics_config?.sum_column || "");
    setGroupColumn(mod.analytics_config?.group_column || "status");
    initRoleMatrix(mod.role_permissions);
    setWizardOpen(true);
  };

  const handleExcelUploadForTable = async (file: File, tblIdx: number) => {
    setExcelUploadingIdx(tblIdx);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch<any>("/api/v1/studio/page-tables/preview-excel", {
        method: "POST",
        body: fd,
      });
      setTablesDraft((prev) =>
        prev.map((tb, idx) =>
          idx !== tblIdx
            ? tb
            : {
                ...tb,
                name: tb.name === "Əsas Cədvəl" || !tb.name.trim() ? res.suggested_table_name || file.name : tb.name,
                columns: (res.columns || []).map((c: any) => ({
                  key: c.key,
                  label: c.label,
                  type: c.type || "text",
                  optionsText: (c.options || []).join(", "),
                  required: false,
                })),
                initial_rows: res.rows || [],
                sourceLabel: `${file.name} (${res.total_rows} sətir hazır)`,
              }
        )
      );
      if (!name.trim() && res.suggested_table_name) {
        setName(res.suggested_table_name);
      }
      onNotify(`Excel oxundu: ${res.columns?.length || 0} sütun, ${res.total_rows || 0} sətir hazır!`);
    } catch (e: any) {
      onNotify(`Excel oxunma xətası: ${e?.message || ""}`);
    } finally {
      setExcelUploadingIdx(null);
    }
  };

  const handlePublish = async () => {
    if (!name.trim()) {
      onNotify("Bölmə adını daxil edin.");
      setStep(1);
      return;
    }
    setSaving(true);
    try {
      const roleList = Object.values(rolePermsMap).map((rp) => ({
        role_code: rp.role_code,
        can_view: MANDATORY_ROLES.has(rp.role_code) ? true : Boolean(rp.can_view),
        can_create: MANDATORY_ROLES.has(rp.role_code) ? true : Boolean(rp.can_create),
        can_edit: MANDATORY_ROLES.has(rp.role_code) ? true : Boolean(rp.can_edit),
        can_delete: MANDATORY_ROLES.has(rp.role_code) ? true : Boolean(rp.can_delete),
        can_export: MANDATORY_ROLES.has(rp.role_code) ? true : Boolean(rp.can_export),
      }));

      if (editingModuleId) {
        await apiFetch(`/api/v1/studio/modules/${editingModuleId}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim(),
            icon,
            color,
            nav_group: navGroup,
            status_options: statusOptions,
            analytics_config: { sum_column: sumColumn, group_column: groupColumn },
            ...(canEditPermissions ? { role_permissions: roleList } : {}),
          }),
        });
        onNotify(`«${name.trim()}» bölməsi yeniləndi!`);
      } else {
        const preparedTables = tablesDraft.map((tb) => ({
          name: tb.name.trim() || `${name.trim()} Cədvəli`,
          description: tb.description.trim(),
          columns: tb.columns
            .filter((c) => c.label.trim())
            .map((c) => ({
              key: c.key || undefined,
              label: c.label.trim(),
              type: c.type,
              required: c.required,
              options:
                c.type === "select"
                  ? c.optionsText
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean)
                  : [],
            })),
          initial_rows: tb.initial_rows || [],
        }));

        const res = await apiFetch<any>("/api/v1/studio/modules", {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim(),
            icon,
            color,
            nav_group: navGroup,
            status_options: statusOptions,
            analytics_config: { sum_column: sumColumn, group_column: groupColumn },
            tables: preparedTables,
            role_permissions: roleList,
          }),
        });
        onNotify(`«${res.module?.name || name}» yaradıldı və sol menyuya əlavə edildi!`);
      }

      setWizardOpen(false);
      await loadAll();
      await onModulesChanged();
    } catch (e: any) {
      onNotify(`Xəta: ${e?.message || "Yadda saxlanılmadı"}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteModule = async (mod: StudioModuleItem) => {
    if (!window.confirm(`«${mod.name}» bölməsini və bütün cədvəllərini silmək istəyirsiniz?`)) return;
    try {
      await apiFetch(`/api/v1/studio/modules/${mod.id}`, { method: "DELETE" });
      onNotify(`«${mod.name}» bölməsi silindi.`);
      await loadAll();
      await onModulesChanged();
    } catch (e: any) {
      onNotify(`Silinmə xətası: ${e?.message || ""}`);
    }
  };

  // =========================================================================
  // 5-STEP GUIDED WIZARD VIEW
  // =========================================================================
  if (wizardOpen) {
    const PreviewIcon = getStudioIcon(icon);
    const navGroupInfo = getStudioNavGroupInfo(navGroup);
    const firstTblCols = tablesDraft[0]?.columns || [];

    return (
      <div className="space-y-5">
        {/* Hidden Excel File Input */}
        <input
          ref={excelInputRef}
          type="file"
          accept=".xlsx,.xlsm,.csv,.tsv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleExcelUploadForTable(f, excelTargetIdx);
            e.target.value = "";
          }}
        />

        {/* Wizard Header */}
        <div className="rounded-[16px] bg-[#1E1E1E] text-white p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setWizardOpen(false)}
              className="p-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#DDF32C]">
                MODUL STUDİYASI · 5 MƏRHƏLƏLİ SİHİRBAZ
              </div>
              <h2 className="text-[18px] font-bold">
                {editingModuleId ? `Bölməni Redaktə Et: ${name}` : "Yeni Özəl ERP Bölməsi Yarat"}
              </h2>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-white/10 text-[#DDF32C] text-[12px] font-bold">
            Addım {step} / 5
          </span>
        </div>

        {/* Stepper Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
          {WIZARD_STEPS.map((st) => {
            const active = st.num === step;
            const done = st.num < step;
            return (
              <button
                key={st.num}
                type="button"
                onClick={() => setStep(st.num)}
                className={`p-3 rounded-[12px] border text-left transition-all cursor-pointer ${
                  active
                    ? "bg-[#1E1E1E] border-[#DDF32C] text-white"
                    : done
                      ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                      : "bg-white border-[#E4E6EE] text-[#475569] hover:border-[#1E1E1E]/35"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`w-6 h-6 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 ${
                      active
                        ? "bg-[#DDF32C] text-[#1E1E1E]"
                        : done
                          ? "bg-emerald-600 text-white"
                          : "bg-[#F2F2F7] text-[#333333]"
                    }`}
                  >
                    {done ? <Check className="w-3.5 h-3.5" /> : st.num}
                  </span>
                  <span className="text-[12px] font-bold truncate">{st.title}</span>
                </div>
                <div className={`text-[10.5px] mt-1 line-clamp-1 ${active ? "text-neutral-300" : "opacity-75"}`}>
                  {st.desc}
                </div>
              </button>
            );
          })}
        </div>

        {/* STEP CONTENT CARD */}
        <div className="uyol-card p-6 space-y-5">
          {/* STEP 1: AD, İKON, RƏNG & SOL MENYUDAGI YER */}
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h3 className="text-[16px] font-bold text-[#1E1E1E]">1. Bölmənin Adı, İkonu və Menyudakı Yeri</h3>
                <p className="text-[12px] text-[#555555]">
                  Bu bölmə yaradıldıqdan sonra seçdiyiniz ad, ikon və rənglə sol Naviqasiya Menuda dərhal görünəcək.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#333333] mb-1">Bölmənin Adı *</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Məs: Avto Təmir, Satınalma, İnventar..."
                    className="uyol-input w-full px-3.5 py-2.5 text-[13px]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#333333] mb-1">
                    Sol Naviqasiyada Hansı Qrupda Görüntülənsin?
                  </label>
                  <select
                    value={navGroup}
                    onChange={(e) => setNavGroup(e.target.value)}
                    className="uyol-input w-full px-3.5 py-2.5 text-[13px] bg-white"
                  >
                    {STUDIO_NAV_GROUPS.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11.5px] font-semibold text-[#333333] mb-1">Qısa Təsvir</label>
                  <input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Bu bölmədə hansı işlər görüləcək?"
                    className="uyol-input w-full px-3.5 py-2.5 text-[13px]"
                  />
                </div>
              </div>

              {/* Icon Picker */}
              <div className="space-y-2">
                <label className="block text-[11.5px] font-semibold text-[#333333]">İkon Seçin</label>
                <div className="flex flex-wrap gap-2">
                  {STUDIO_ICON_OPTIONS.map((icName) => {
                    const Ic = getStudioIcon(icName);
                    const sel = icon === icName;
                    return (
                      <button
                        key={icName}
                        type="button"
                        onClick={() => setIcon(icName)}
                        className={`w-11 h-11 rounded-[11px] border flex items-center justify-center cursor-pointer transition-all ${
                          sel ? "bg-[#1E1E1E] text-[#DDF32C] border-[#1E1E1E] scale-105" : "bg-white text-[#444444] border-[#E2E4EC] hover:border-[#1E1E1E]"
                        }`}
                        title={icName}
                      >
                        <Ic className="w-5 h-5" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Color Picker */}
              <div className="space-y-2">
                <label className="block text-[11.5px] font-semibold text-[#333333]">İkon &amp; Vurğu Rəngi</label>
                <div className="flex flex-wrap gap-2">
                  {STUDIO_COLOR_OPTIONS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => setColor(c.hex)}
                      className={`px-3 py-1.5 rounded-full border text-[11.5px] font-semibold inline-flex items-center gap-2 cursor-pointer ${
                        color === c.hex ? "border-[#1E1E1E] bg-[#1E1E1E] text-white" : "border-[#E2E4EC] bg-white text-[#333333]"
                      }`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full border border-black/15" style={{ backgroundColor: c.hex }} />
                      <span>{c.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: CƏDVƏL(LƏR) & EXCEL YÜKLƏMƏ */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[16px] font-bold text-[#1E1E1E]">2. Cədvəl(lər) və Məlumat Strukturu</h3>
                  <p className="text-[12px] text-[#555555]">
                    Bu bölmə üçün 1 və ya bir neçə cədvəl qurun — sütunları özünüz yazın və ya hazır Excel (.xlsx / .csv) faylını yükləyin.
                  </p>
                </div>
                {!editingModuleId && (
                  <button
                    type="button"
                    onClick={() =>
                      setTablesDraft((p) => [
                        ...p,
                        {
                          name: `Cədvəl ${p.length + 1}`,
                          description: "",
                          columns: [
                            { key: "title", label: "Ad", type: "text", optionsText: "", required: true },
                            { key: "status", label: "Status", type: "select", optionsText: "Gözləyir, Tamamlandı", required: false },
                          ],
                          initial_rows: [],
                        },
                      ])
                    }
                    className="uyol-btn-secondary px-3 py-1.5 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> + Əlavə Cədvəl
                  </button>
                )}
              </div>

              {editingModuleId && (
                <div className="p-3 rounded-[10px] bg-sky-50 border border-sky-200 text-[12px] text-sky-900">
                  Mövcud bölmənin cədvəllərinə yeni cədvəl əlavə etmək və ya Excel yükləmək üçün bölmənin öz daxilindəki «Cədvəllər &amp; Excel İdxal» tabından istifadə edə bilərsiniz.
                </div>
              )}

              <div className="space-y-4">
                {tablesDraft.map((tb, tIdx) => (
                  <div key={tIdx} className="rounded-[13px] border border-[#DCE2EC] bg-[#F8FAFC] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                        <span className="w-6 h-6 rounded-md bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-bold flex items-center justify-center shrink-0">
                          {tIdx + 1}
                        </span>
                        <input
                          value={tb.name}
                          disabled={Boolean(editingModuleId)}
                          onChange={(e) =>
                            setTablesDraft((p) => p.map((x, i) => (i === tIdx ? { ...x, name: e.target.value } : x)))
                          }
                          placeholder="Cədvəlin adı"
                          className="uyol-input flex-1 px-3 py-1.5 text-[13px] font-bold bg-white"
                        />
                      </div>

                      {!editingModuleId && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setExcelTargetIdx(tIdx);
                              excelInputRef.current?.click();
                            }}
                            className="uyol-btn-primary px-3 py-1.5 text-[11.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {excelUploadingIdx === tIdx ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>Excel / CSV-dən Doldur</span>
                          </button>
                          {tablesDraft.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setTablesDraft((p) => p.filter((_, i) => i !== tIdx))}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {tb.sourceLabel && (
                      <div className="px-3 py-1.5 rounded-[8px] bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11.5px] font-semibold inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Excel faylı yükləndi: {tb.sourceLabel}</span>
                      </div>
                    )}

                    {/* Columns Editor */}
                    <div className="space-y-1.5">
                      {tb.columns.map((col, cIdx) => (
                        <div key={cIdx} className="grid grid-cols-12 gap-2 items-center">
                          <input
                            value={col.label}
                            disabled={Boolean(editingModuleId)}
                            onChange={(e) =>
                              setTablesDraft((p) =>
                                p.map((x, i) =>
                                  i !== tIdx
                                    ? x
                                    : {
                                        ...x,
                                        columns: x.columns.map((cc, ci) =>
                                          ci === cIdx ? { ...cc, label: e.target.value } : cc
                                        ),
                                      }
                                )
                              )
                            }
                            placeholder="Sütun adı"
                            className="uyol-input col-span-4 px-2.5 py-1.5 text-[12px] bg-white"
                          />
                          <select
                            value={col.type}
                            disabled={Boolean(editingModuleId)}
                            onChange={(e) =>
                              setTablesDraft((p) =>
                                p.map((x, i) =>
                                  i !== tIdx
                                    ? x
                                    : {
                                        ...x,
                                        columns: x.columns.map((cc, ci) =>
                                          ci === cIdx ? { ...cc, type: e.target.value as any } : cc
                                        ),
                                      }
                                )
                              )
                            }
                            className="uyol-input col-span-3 px-2 py-1.5 text-[11.5px] bg-white"
                          >
                            <option value="text">Mətn</option>
                            <option value="number">Rəqəm</option>
                            <option value="date">Tarix</option>
                            <option value="select">Seçim siyahısı</option>
                            <option value="boolean">Bəli / Xeyr</option>
                          </select>
                          <input
                            value={col.optionsText}
                            disabled={Boolean(editingModuleId) || col.type !== "select"}
                            onChange={(e) =>
                              setTablesDraft((p) =>
                                p.map((x, i) =>
                                  i !== tIdx
                                    ? x
                                    : {
                                        ...x,
                                        columns: x.columns.map((cc, ci) =>
                                          ci === cIdx ? { ...cc, optionsText: e.target.value } : cc
                                        ),
                                      }
                                )
                              )
                            }
                            placeholder={col.type === "select" ? "Variantlar (vergüllə)" : "—"}
                            className="uyol-input col-span-4 px-2.5 py-1.5 text-[11px] bg-white disabled:opacity-45"
                          />
                          {!editingModuleId && (
                            <button
                              type="button"
                              onClick={() =>
                                setTablesDraft((p) =>
                                  p.map((x, i) =>
                                    i !== tIdx ? x : { ...x, columns: x.columns.filter((_, ci) => ci !== cIdx) }
                                  )
                                )
                              }
                              className="col-span-1 p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer flex justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}

                      {!editingModuleId && (
                        <button
                          type="button"
                          onClick={() =>
                            setTablesDraft((p) =>
                              p.map((x, i) =>
                                i !== tIdx
                                  ? x
                                  : {
                                      ...x,
                                      columns: [
                                        ...x.columns,
                                        { key: "", label: "", type: "text", optionsText: "", required: false },
                                      ],
                                    }
                              )
                            )
                          }
                          className="text-[11.5px] font-bold text-[#0284C7] hover:underline inline-flex items-center gap-1 pt-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" /> Sütun əlavə et
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* STEP 3: İŞ TAPŞIRIQLARI (WORKFLOW) & QRAFİKLƏR */}
          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h3 className="text-[16px] font-bold text-[#1E1E1E]">3. Əməliyyat Mərhələləri &amp; Statistika Qrafikləri</h3>
                <p className="text-[12px] text-[#555555]">
                  «Əməliyyatlar &amp; İdarəetmə» bölməsində görünəcək status mərhələlərini və 1 kliklik keçid düymələrini tənzimləyin.
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-bold text-[#1E1E1E]">Workflow Status Mərhələləri</span>
                  <button
                    type="button"
                    onClick={() =>
                      setStatusOptions((p) => [
                        ...p,
                        { key: `merhele_${p.length + 1}`, label: "Yeni Mərhələ", color: "#0284C7", show_as_task: true, next_key: "", next_label: "İrəlilət" },
                      ])
                    }
                    className="uyol-btn-secondary px-2.5 py-1 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Mərhələ əlavə et
                  </button>
                </div>

                {statusOptions.map((st, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-[#F6F7FB] p-2.5 rounded-[10px] border border-[#E4E6EE] text-[12px]">
                    <input
                      value={st.label}
                      onChange={(e) =>
                        setStatusOptions((p) =>
                          p.map((x, i) => (i === idx ? { ...x, label: e.target.value, key: e.target.value } : x))
                        )
                      }
                      placeholder="Mərhələ adı"
                      className="uyol-input col-span-3 px-2.5 py-1.5 bg-white"
                    />
                    <input
                      value={st.next_label || ""}
                      onChange={(e) =>
                        setStatusOptions((p) => p.map((x, i) => (i === idx ? { ...x, next_label: e.target.value } : x)))
                      }
                      placeholder="Düymə yazısı (məs: Təsdiqlə)"
                      className="uyol-input col-span-3 px-2.5 py-1.5 bg-white"
                    />
                    <input
                      value={st.next_key || ""}
                      onChange={(e) =>
                        setStatusOptions((p) => p.map((x, i) => (i === idx ? { ...x, next_key: e.target.value } : x)))
                      }
                      placeholder="Növbəti mərhələ"
                      className="uyol-input col-span-3 px-2.5 py-1.5 bg-white"
                    />
                    <label className="col-span-2 inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={st.show_as_task !== false}
                        onChange={(e) =>
                          setStatusOptions((p) =>
                            p.map((x, i) => (i === idx ? { ...x, show_as_task: e.target.checked } : x))
                          )
                        }
                      />
                      <span>Tapşırıqdır</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setStatusOptions((p) => p.filter((_, i) => i !== idx))}
                      className="col-span-1 text-red-600 hover:bg-red-50 p-1 rounded flex justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#ECECF2]">
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#333333] mb-1">
                    Statistika Qrafiki: Qruplaşdırma Sütunu
                  </label>
                  <select
                    value={groupColumn}
                    onChange={(e) => setGroupColumn(e.target.value)}
                    className="uyol-input w-full px-3 py-2 text-[12.5px] bg-white"
                  >
                    <option value="status">Avtomatik (Status)</option>
                    {firstTblCols.map((c, i) => (
                      <option key={i} value={c.key || c.label}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#333333] mb-1">
                    Statistika Qrafiki: Cəmlənən Rəqəm Sütunu
                  </label>
                  <select
                    value={sumColumn}
                    onChange={(e) => setSumColumn(e.target.value)}
                    className="uyol-input w-full px-3 py-2 text-[12.5px] bg-white"
                  >
                    <option value="">Avtomatik (Say və ya Məbləğ)</option>
                    {firstTblCols
                      .filter((c) => c.type === "number")
                      .map((c, i) => (
                        <option key={i} value={c.key || c.label}>
                          {c.label}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: ROLLAR & İCAZƏLƏR MATRİSİ (SAHİBKAR & ADMİN MƏCBURİDİR!) */}
          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-[16px] font-bold text-[#1E1E1E]">4. Rollar &amp; İcazələr Matrisi</h3>
                <p className="text-[12px] text-[#555555]">
                  Bu yeni bölməni hansı rolların sol menyuda görəcəyini və hansı əməliyyatları edə biləcəyini seçin.
                  <b> Sahibkar və Admin rolları məcburi olaraq həmişə tam icazəlidir.</b>
                </p>
              </div>

              <div className="overflow-x-auto rounded-[12px] border border-[#E2E4EC]">
                <table className="w-full text-left border-collapse text-[12px]">
                  <thead className="bg-[#1E1E1E] text-[#F2F2F2]">
                    <tr>
                      <th className="px-4 py-2.5">Rol</th>
                      <th className="px-3 py-2.5 text-center">Baxış (Menyuda Görsün)</th>
                      <th className="px-3 py-2.5 text-center">Yaratma</th>
                      <th className="px-3 py-2.5 text-center">Redaktə</th>
                      <th className="px-3 py-2.5 text-center">Silmə</th>
                      <th className="px-3 py-2.5 text-center">İxrac</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECECF2] bg-white">
                    {/* Mandatory Locked Roles */}
                    {[
                      { code: "owner", label: "Sahibkar (Owner)" },
                      { code: "company_admin", label: "Şirkət Admini (Admin)" },
                    ].map((mr) => (
                      <tr key={mr.code} className="bg-[#F8FAFC]">
                        <td className="px-4 py-2.5 font-bold text-[#1E1E1E]">
                          <div className="flex items-center gap-2">
                            <Lock className="w-3.5 h-3.5 text-amber-600" />
                            <span>{mr.label}</span>
                            <span className="px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[10px] font-extrabold">
                              Məcburi
                            </span>
                          </div>
                        </td>
                        {["can_view", "can_create", "can_edit", "can_delete", "can_export"].map((k) => (
                          <td key={k} className="px-3 py-2.5 text-center">
                            <input type="checkbox" checked disabled className="w-4 h-4 accent-[#1E1E1E] opacity-70" />
                          </td>
                        ))}
                      </tr>
                    ))}

                    {/* Other Company Roles */}
                    {companyRoles
                      .filter((r) => !MANDATORY_ROLES.has((r.code || "").toLowerCase()))
                      .map((r) => {
                        const code = r.code.toLowerCase();
                        const rp = rolePermsMap[code] || {
                          role_code: code,
                          can_view: false,
                          can_create: false,
                          can_edit: false,
                          can_delete: false,
                          can_export: false,
                        };
                        const toggle = (field: keyof StudioRolePermission) => {
                          setRolePermsMap((prev) => {
                            const cur = prev[code] || rp;
                            const nextVal = !cur[field];
                            const updated = { ...cur, [field]: nextVal };
                            // Enabling any action auto-enables view; disabling view disables all
                            if (field !== "can_view" && nextVal) updated.can_view = true;
                            if (field === "can_view" && !nextVal) {
                              updated.can_create = false;
                              updated.can_edit = false;
                              updated.can_delete = false;
                              updated.can_export = false;
                            }
                            return { ...prev, [code]: updated };
                          });
                        };
                        return (
                          <tr key={r.id} className="hover:bg-[#F9FAFC]">
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-[#1E1E1E]">{r.name}</div>
                              <div className="text-[10.5px] text-[#64748B] font-mono">{r.code}</div>
                            </td>
                            {(["can_view", "can_create", "can_edit", "can_delete", "can_export"] as const).map((k) => (
                              <td key={k} className="px-3 py-2.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={Boolean(rp[k])}
                                  onChange={() => toggle(k)}
                                  className="w-4 h-4 accent-[#1E1E1E] cursor-pointer"
                                />
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 5: ÖNİZLƏMƏ & DƏRC ET */}
          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h3 className="text-[16px] font-bold text-[#1E1E1E]">5. Son Önizləmə &amp; Dərc Et</h3>
                <p className="text-[12px] text-[#555555]">
                  «Dərc Et» düyməsini basdıqdan sonra bölmə dərhal sol Naviqasiya Menuda görünəcək və tam 2-hissəli ERP səhifəsi kimi işləyəcək.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                {/* Simulated Dark Sidebar Preview */}
                <div className="md:col-span-5 rounded-[14px] bg-[#1E1E1E] text-white p-4 space-y-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                    SOL NAVİQASİYA MENUSU ÖNİZLƏMƏSİ
                  </div>
                  <div className="pl-2 border-l-2 space-y-2" style={{ borderColor: navGroupInfo.color }}>
                    <div className="text-[11px] font-bold text-neutral-300">{navGroupInfo.label}</div>
                    <div className="px-3 py-2.5 rounded-[10px] bg-[#DDF32C] text-[#1E1E1E] font-bold text-[12.5px] flex items-center gap-2.5">
                      <span
                        className="w-6 h-6 rounded-[7px] bg-[#1E1E1E] flex items-center justify-center shrink-0"
                        style={{ color }}
                      >
                        <PreviewIcon className="w-3.5 h-3.5" />
                      </span>
                      <span className="truncate">{name || "Adsız Bölmə"}</span>
                    </div>
                  </div>
                </div>

                {/* Summary Box */}
                <div className="md:col-span-7 rounded-[14px] border border-[#E2E4EC] bg-[#F8FAFC] p-4 space-y-3 text-[12.5px]">
                  <div className="flex items-center justify-between border-b border-[#E6E8F0] pb-2">
                    <span className="text-[#555555]">Cədvəllər:</span>
                    <b className="text-[#1E1E1E]">
                      {tablesDraft.length} cədvəl ({tablesDraft.reduce((a, t) => a + t.initial_rows.length, 0)} ilkin Excel sətri)
                    </b>
                  </div>
                  <div className="flex items-center justify-between border-b border-[#E6E8F0] pb-2">
                    <span className="text-[#555555]">İş Tapşırığı Mərhələləri:</span>
                    <b className="text-[#1E1E1E]">{statusOptions.map((s) => s.label).join(" → ")}</b>
                  </div>
                  <div className="flex items-center justify-between border-b border-[#E6E8F0] pb-2">
                    <span className="text-[#555555]">Giriş icazəli rollar:</span>
                    <b className="text-[#1E1E1E]">
                      Sahibkar, Admin
                      {Object.values(rolePermsMap).filter((r) => !MANDATORY_ROLES.has(r.role_code) && r.can_view).length > 0
                        ? ` + ${Object.values(rolePermsMap).filter((r) => !MANDATORY_ROLES.has(r.role_code) && r.can_view).length} əlavə rol`
                        : ""}
                    </b>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#555555]">İxrac formatları:</span>
                    <b className="text-[#1E1E1E]">Excel (.xlsx), CSV, PDF, Word, JSON</b>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Wizard Footer Controls */}
          <div className="pt-4 border-t border-[#ECECF2] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => (step === 1 ? setWizardOpen(false) : setStep((s) => s - 1))}
              className="uyol-btn-secondary px-4 py-2 text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{step === 1 ? "Ləğv et" : "Geri"}</span>
            </button>

            {step < 5 ? (
              <button
                type="button"
                onClick={() => {
                  if (step === 1 && !name.trim()) {
                    onNotify("Davam etmək üçün bölmə adını yazın.");
                    return;
                  }
                  setStep((s) => s + 1);
                }}
                className="uyol-btn-primary px-5 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Növbəti Mərhələ</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={handlePublish}
                className="uyol-btn-primary px-6 py-2.5 text-[13px] font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />}
                <span>{editingModuleId ? "Dəyişiklikləri Yadda Saxla" : "Bölməni Dərc Et & Menyuya Əlavə Et"}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MODUL STUDİYASI DASHBOARD VIEW
  // =========================================================================
  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="rounded-[16px] bg-[#1E1E1E] text-white p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#DDF32C]/15 border border-[#DDF32C]/35 text-[#DDF32C] text-[11px] font-bold">
            <Blocks className="w-3.5 h-3.5" />
            <span>UYOL MODUL STUDİYASI · NO-CODE ERP BUILDER</span>
          </div>
          <h2 className="text-[22px] font-extrabold leading-tight">
            Şirkətinizə Özəl ERP Bölmələri &amp; Funksionallıqlar Yaradın
          </h2>
          <p className="text-[12.5px] text-[#CFCFD8] leading-relaxed">
            5 sadə mərhələdə yeni bölmə yaradın, Excel faylınızdan avtomatik cədvəl qurun, İş Tapşırıqları və Qrafiklər əlavə edin, hansı rolların görəcəyini təyin edin — yaratdığınız bölmə dərhal sol Naviqasiya Menuda açılsın.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => openNewWizard()}
            className="uyol-btn-primary px-5 py-3 text-[13px] font-extrabold inline-flex items-center gap-2 cursor-pointer shrink-0"
          >
            <Plus className="w-4.5 h-4.5" />
            <span>+ Yeni Bölmə Yarat (5 Mərhələ)</span>
          </button>
        )}
      </div>

      {/* Created Custom Modules Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-bold text-[#1E1E1E] inline-flex items-center gap-2">
            <Layers className="w-4.5 h-4.5" />
            <span>Yaradılmış Özəl Bölmələr ({modules.length})</span>
          </h3>
        </div>

        {loading ? (
          <div className="uyol-card p-10 text-center text-[12.5px] text-[#555555]">Bölmələr yüklənir...</div>
        ) : modules.length === 0 ? (
          <div className="uyol-card p-10 text-center space-y-2.5">
            <div className="w-12 h-12 rounded-2xl bg-[#1E1E1E] text-[#DDF32C] mx-auto flex items-center justify-center">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="text-[15px] font-bold text-[#1E1E1E]">Hələ özəl bölmə yaradılmayıb</div>
            <p className="text-[12px] text-[#555555] max-w-md mx-auto">
              Aşağıdakı hazır şablonlardan birini seçin və ya «+ Yeni Bölmə Yarat» düyməsi ilə sıfırdan / Excel-dən öz bölmənizi yaradın.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {modules.map((mod) => {
              const Icon = getStudioIcon(mod.icon);
              const navInfo = getStudioNavGroupInfo(mod.nav_group);
              const permittedRolesCnt = (mod.role_permissions || []).filter((r) => r.can_view).length;
              return (
                <div key={mod.id} className="uyol-card p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-11 h-11 rounded-[12px] bg-[#1E1E1E] flex items-center justify-center shrink-0"
                          style={{ color: mod.color || "#DDF32C" }}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10.5px] font-semibold text-[#64748B] block">
                            Menyu: {navInfo.label}
                          </span>
                          <h4 className="text-[15px] font-bold text-[#1E1E1E] truncate">{mod.name}</h4>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10.5px] font-bold shrink-0">
                        Aktiv
                      </span>
                    </div>

                    {mod.description && <p className="text-[12px] text-[#555555] line-clamp-2">{mod.description}</p>}

                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <span className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[#334155] inline-flex items-center gap-1">
                        <Table2 className="w-3 h-3 text-[#0284C7]" />
                        {mod.tables.length} cədvəl
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[#334155] inline-flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-emerald-600" />
                        {permittedRolesCnt} rol
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[#334155] inline-flex items-center gap-1">
                        <ClipboardCheck className="w-3 h-3 text-amber-600" />
                        {(mod.status_options || []).length} mərhələ
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#ECECF2] flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenModule(mod.id)}
                      className="flex-1 uyol-btn-primary py-2 px-3 text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>Bölməni Aç</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditWizard(mod)}
                        className="uyol-btn-secondary p-2 cursor-pointer"
                        title="Redaktə et & Rol icazələri"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteModule(mod)}
                        className="p-2 rounded-[9px] text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Bölməni sil"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Ready Business Templates */}
      {canCreate && templates.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-[15px] font-bold text-[#1E1E1E] inline-flex items-center gap-2">
            <FileSpreadsheet className="w-4.5 h-4.5 text-[#0284C7]" />
            <span>Hazır Biznes Şablonları (1 Kliklə Başla)</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {templates.map((tpl) => {
              const TIcon = getStudioIcon(tpl.icon);
              return (
                <div
                  key={tpl.id}
                  className="uyol-card p-4 flex flex-col justify-between gap-3 hover:border-[#1E1E1E]/40 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-9 h-9 rounded-[10px] bg-[#1E1E1E] flex items-center justify-center shrink-0"
                        style={{ color: tpl.color || "#DDF32C" }}
                      >
                        <TIcon className="w-4.5 h-4.5" />
                      </div>
                      <h4 className="text-[13.5px] font-bold text-[#1E1E1E]">{tpl.name}</h4>
                    </div>
                    <p className="text-[11.5px] text-[#555555] leading-relaxed">{tpl.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openNewWizard(tpl)}
                    className="uyol-btn-secondary w-full py-1.5 text-[11.5px] font-bold inline-flex items-center justify-center gap-1 hover:bg-[#1E1E1E] hover:text-[#DDF32C] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Bu Şablonla Yarat</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
