"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Columns3,
  Database,
  Download,
  Eye,
  EyeOff,
  FileUp,
  Paperclip,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  ADMIN_API_BASE,
  ANALYTICS_API_BASE,
  API_BASE,
  CRM_API_BASE,
  FINANCE_API_BASE,
  HR_API_BASE,
  LEGAL_API_BASE,
  TASKS_API_BASE,
} from "@/lib/api";

export type ServiceId =
  | "admin"
  | "logistics"
  | "tasks"
  | "finance"
  | "hr"
  | "crm"
  | "legal"
  | "analytics";

export type DynamicDataType = "text" | "number" | "currency" | "date" | "boolean" | "select" | "file";

export interface DynamicColumnDef {
  id: string;
  column_key: string;
  physical_column: string;
  label: string;
  data_type: DynamicDataType;
  options: string[];
  is_required: boolean;
  default_value: string | null;
  default_file_id: string;
  default_file_name: string;
  visible: boolean;
  order_index: number;
}

export interface DynamicCellData {
  value: string | null;
  file_id: string;
  file_name: string;
}

export const SERVICE_BASE_URL: Record<ServiceId, string> = {
  admin: ADMIN_API_BASE,
  logistics: API_BASE,
  tasks: TASKS_API_BASE,
  finance: FINANCE_API_BASE,
  hr: HR_API_BASE,
  crm: CRM_API_BASE,
  legal: LEGAL_API_BASE,
  analytics: ANALYTICS_API_BASE,
};

export const DATA_TYPE_LABELS: Record<DynamicDataType, string> = {
  text: "Mətn (Text)",
  number: "Rəqəm (Number)",
  currency: "Valyuta (₼)",
  date: "Tarix (Date)",
  boolean: "Bəli / Xeyr",
  select: "Seçim siyahısı",
  file: "Fayl əlavəsi (PDF/Şəkil/Excel)",
};

export function useDynamicColumns(service: ServiceId, entityType: string) {
  const baseUrl = SERVICE_BASE_URL[service];
  const [columns, setColumns] = useState<DynamicColumnDef[]>([]);
  const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);
  const [columnOrder, setColumnOrder] = useState<string[]>([]);
  const [values, setValues] = useState<Record<string, Record<string, DynamicCellData>>>({});
  const [physicalTable, setPhysicalTable] = useState<string>("");
  const [lastDdl, setLastDdl] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);

  const load = useCallback(async () => {
    if (!entityType) return;
    setLoading(true);
    try {
      const resp = await fetch(`${baseUrl}/api/v1/schema/${encodeURIComponent(entityType)}`, {
        cache: "no-store",
      });
      if (!resp.ok) return;
      const data = await resp.json();
      setColumns(data.columns || []);
      setHiddenColumns(data.hidden_columns || []);
      setColumnOrder(data.column_order || []);
      setValues(data.values || {});
      setPhysicalTable(data.physical_table || "");
    } catch {
      // ignore if service offline
    } finally {
      setLoading(false);
    }
  }, [baseUrl, entityType]);

  useEffect(() => {
    load();
  }, [load]);

  const addColumn = async (params: {
    label: string;
    data_type: DynamicDataType;
    options?: string[];
    is_required: boolean;
    default_value?: string;
    default_file?: File | null;
  }) => {
    let resp: Response;
    if (params.default_file) {
      const fd = new FormData();
      fd.append("label", params.label);
      fd.append("data_type", params.data_type);
      fd.append("options", (params.options || []).join(","));
      fd.append("is_required", params.is_required ? "true" : "false");
      if (params.default_value) fd.append("default_value", params.default_value);
      fd.append("default_file", params.default_file);
      resp = await fetch(`${baseUrl}/api/v1/schema/${encodeURIComponent(entityType)}/columns`, {
        method: "POST",
        body: fd,
      });
    } else {
      resp = await fetch(`${baseUrl}/api/v1/schema/${encodeURIComponent(entityType)}/columns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: params.label,
          data_type: params.data_type,
          options: params.options || [],
          is_required: params.is_required,
          default_value: params.default_value || null,
        }),
      });
    }
    const json = await resp.json();
    if (!resp.ok) {
      throw new Error(json?.detail || `HTTP ${resp.status}`);
    }
    if (json.ddl_executed) {
      setLastDdl(
        `${json.ddl_executed}${json.backfilled_rows ? ` (${json.backfilled_rows} mövcud sətir yeniləndi)` : ""}`
      );
    }
    await load();
    return json;
  };

  const deleteColumn = async (columnId: string) => {
    const resp = await fetch(
      `${baseUrl}/api/v1/schema/${encodeURIComponent(entityType)}/columns/${encodeURIComponent(columnId)}`,
      { method: "DELETE" }
    );
    const json = await resp.json();
    if (!resp.ok) {
      throw new Error(json?.detail || `HTTP ${resp.status}`);
    }
    if (json.ddl_executed) {
      setLastDdl(json.ddl_executed);
    }
    await load();
    return json;
  };

  const updateCell = async (rowId: string, columnKey: string, value: string | null) => {
    const resp = await fetch(
      `${baseUrl}/api/v1/schema/${encodeURIComponent(entityType)}/rows/${encodeURIComponent(rowId)}/cells/${encodeURIComponent(columnKey)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value }),
      }
    );
    const json = await resp.json();
    if (!resp.ok) {
      throw new Error(json?.detail || `HTTP ${resp.status}`);
    }
    setValues((prev) => ({
      ...prev,
      [rowId]: {
        ...(prev[rowId] || {}),
        [columnKey]: {
          value: json.value ?? null,
          file_id: prev[rowId]?.[columnKey]?.file_id || "",
          file_name: prev[rowId]?.[columnKey]?.file_name || "",
        },
      },
    }));
    return json;
  };

  const uploadCellFile = async (rowId: string, columnKey: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const resp = await fetch(
      `${baseUrl}/api/v1/schema/${encodeURIComponent(entityType)}/rows/${encodeURIComponent(rowId)}/cells/${encodeURIComponent(columnKey)}/upload`,
      {
        method: "POST",
        body: fd,
      }
    );
    const json = await resp.json();
    if (!resp.ok) {
      throw new Error(json?.detail || `HTTP ${resp.status}`);
    }
    setValues((prev) => ({
      ...prev,
      [rowId]: {
        ...(prev[rowId] || {}),
        [columnKey]: {
          value: json.file_name,
          file_id: json.file_id,
          file_name: json.file_name,
        },
      },
    }));
    return json;
  };

  const savePreferences = async (nextHidden: string[], nextOrder?: string[]) => {
    const ord = nextOrder ?? columnOrder;
    setHiddenColumns(nextHidden);
    setColumnOrder(ord);
    await fetch(`${baseUrl}/api/v1/schema/${encodeURIComponent(entityType)}/preferences`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hidden_columns: nextHidden, column_order: ord }),
    });
  };

  const getFileDownloadUrl = (fileId: string) => `${baseUrl}/api/v1/schema/files/${encodeURIComponent(fileId)}/download`;

  return {
    service,
    entityType,
    baseUrl,
    columns,
    hiddenColumns,
    columnOrder,
    values,
    physicalTable,
    lastDdl,
    loading,
    reload: load,
    addColumn,
    deleteColumn,
    updateCell,
    uploadCellFile,
    savePreferences,
    getFileDownloadUrl,
  };
}

export type DynamicSchemaHandle = ReturnType<typeof useDynamicColumns>;

// ============================================================================
// MODAL: Add / Delete Columns with Data Type (incl. File), Required + Default & DB DDL
// ============================================================================
export function SchemaColumnManagerModal({
  schema,
  tableTitle,
  builtinColumns,
  onClose,
}: {
  schema: DynamicSchemaHandle;
  tableTitle: string;
  builtinColumns?: { key: string; label: string }[];
  onClose: () => void;
}) {
  const [label, setLabel] = useState("");
  const [dataType, setDataType] = useState<DynamicDataType>("text");
  const [optionsText, setOptionsText] = useState("");
  const [isRequired, setIsRequired] = useState(false);
  const [defaultValue, setDefaultValue] = useState("");
  const [defaultFile, setDefaultFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const missingRequiredDefault =
    isRequired &&
    (dataType === "file" ? !defaultFile && !defaultValue.trim() : !defaultValue.trim());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setSuccessMsg(null);
    if (!label.trim()) {
      setErr("Sütun adı daxil edilməlidir.");
      return;
    }
    if (missingRequiredDefault) {
      setErr(
        dataType === "file"
          ? "Məcburi fayl sütunu üçün mütləq default fayl yükləyin və ya default dəyər yazın!"
          : "Məcburi doldurulma seçildikdə mütləq Default dəyər qeyd olunmalıdır!"
      );
      return;
    }
    setSaving(true);
    try {
      const opts =
        dataType === "select"
          ? optionsText
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
      const res = await schema.addColumn({
        label: label.trim(),
        data_type: dataType,
        options: opts,
        is_required: isRequired,
        default_value: defaultValue.trim() || undefined,
        default_file: dataType === "file" ? defaultFile : null,
      });
      setLabel("");
      setOptionsText("");
      setIsRequired(false);
      setDefaultValue("");
      setDefaultFile(null);
      setDataType("text");
      setSuccessMsg(
        res.db_updated
          ? `DB yeniləndi: ${res.ddl_executed}${res.backfilled_rows ? ` · ${res.backfilled_rows} sətir default dəyərlə dolduruldu` : ""}`
          : `«${res.label}» sütunu bazada yadda saxlanıldı.`
      );
    } catch (e: any) {
      setErr(e?.message || "Sütun əlavə edilə bilmədi.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (col: DynamicColumnDef) => {
    setErr(null);
    setSuccessMsg(null);
    try {
      const res = await schema.deleteColumn(col.id);
      setSuccessMsg(
        res.db_updated
          ? `DB yeniləndi: ${res.ddl_executed}`
          : `«${col.label}» sütunu silindi.`
      );
    } catch (e: any) {
      setErr(e?.message || "Sütun silinə bilmədi.");
    }
  };

  const toggleBuiltin = (key: string) => {
    const next = schema.hiddenColumns.includes(key)
      ? schema.hiddenColumns.filter((k) => k !== key)
      : [...schema.hiddenColumns, key];
    schema.savePreferences(next);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
          <div>
            <h4 className="text-[15px] font-semibold">Cədvəl Sütunları &amp; DB Schema — {tableTitle}</h4>
            <div className="text-[11px] text-[#CCCCCC] flex items-center gap-2 mt-0.5">
              <Database className="w-3.5 h-3.5 text-[#DDF32C]" />
              <span>
                Servis: <b>{schema.service}</b>
                {schema.physicalTable ? (
                  <>
                    {" "}
                    · DB Cədvəli: <code className="text-[#DDF32C]">{schema.physicalTable}</code>
                  </>
                ) : null}
              </span>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-white hover:text-[#DDF32C] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {err && (
            <div className="p-3 rounded-[10px] bg-red-50 border border-red-300 text-red-900 text-[12px] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{err}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-[10px] bg-emerald-50 border border-emerald-300 text-emerald-900 text-[11.5px] font-mono">
              ✓ {successMsg}
            </div>
          )}

          {/* Add Column Form */}
          <form onSubmit={handleSubmit} className="p-4 rounded-[12px] bg-[#F2F2F7] border border-[#E2E2EA] space-y-3">
            <div className="text-[13px] font-semibold text-[#1E1E1E]">+ Yeni Sütun Əlavə Et (Avtomatik DB Update)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#333333] mb-1">Sütun Adı *</label>
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Məs: Gömrük aktı, Müqavilə faylı..."
                  className="uyol-input w-full px-3 py-2 text-[12px] bg-white"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#333333] mb-1">Məlumat Növü (Data Type) *</label>
                <select
                  value={dataType}
                  onChange={(e) => {
                    setDataType(e.target.value as DynamicDataType);
                    setDefaultValue("");
                    setDefaultFile(null);
                  }}
                  className="uyol-input w-full px-3 py-2 text-[12px] bg-white"
                >
                  {(Object.keys(DATA_TYPE_LABELS) as DynamicDataType[]).map((dt) => (
                    <option key={dt} value={dt}>
                      {DATA_TYPE_LABELS[dt]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {dataType === "select" && (
              <div>
                <label className="block text-[11px] font-semibold text-[#333333] mb-1">
                  Seçim Variantları (vergüllə ayırın)
                </label>
                <input
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  placeholder="Məs: Standart, VIP, Təcili"
                  className="uyol-input w-full px-3 py-2 text-[12px] bg-white"
                />
              </div>
            )}

            {/* Required Toggle + Default Value */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start pt-1">
              <div className="p-2.5 rounded-[9px] bg-white border border-[#E2E2EA]">
                <label className="flex items-center gap-2 text-[12px] font-semibold text-[#1E1E1E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isRequired}
                    onChange={(e) => setIsRequired(e.target.checked)}
                    className="w-4 h-4 accent-[#1E1E1E]"
                  />
                  <span>Məcburi doldurulma (NOT NULL)</span>
                </label>
                <p className="text-[10.5px] text-[#555555] mt-1">
                  Məcburi seçildikdə <b>Default dəyər</b> mütləq doldurulmalıdır — bütün mövcud DB sətirlərinə yazılacaq.
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#333333] mb-1">
                  Default Dəyər {isRequired ? <span className="text-red-600">* (Məcburi)</span> : "(İstəyə bağlı)"}
                </label>
                {dataType === "boolean" ? (
                  <select
                    value={defaultValue}
                    onChange={(e) => setDefaultValue(e.target.value)}
                    className="uyol-input w-full px-3 py-2 text-[12px] bg-white"
                    required={isRequired}
                  >
                    <option value="">Seçin...</option>
                    <option value="true">Bəli (true)</option>
                    <option value="false">Xeyr (false)</option>
                  </select>
                ) : dataType === "select" && optionsText.trim() ? (
                  <select
                    value={defaultValue}
                    onChange={(e) => setDefaultValue(e.target.value)}
                    className="uyol-input w-full px-3 py-2 text-[12px] bg-white"
                    required={isRequired}
                  >
                    <option value="">Default variant seçin...</option>
                    {optionsText
                      .split(",")
                      .map((s) => s.trim())
                      .filter(Boolean)
                      .map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                  </select>
                ) : dataType === "file" ? (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full px-3 py-2 rounded-[8px] border border-dashed border-[#1E1E1E] bg-white text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 hover:bg-[#F7F7FB] cursor-pointer"
                    >
                      <FileUp className="w-3.5 h-3.5" />
                      {defaultFile ? defaultFile.name : "Default fayl seçin (PDF, JPG, XLSX...)"}
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={(e) => setDefaultFile(e.target.files?.[0] || null)}
                    />
                    {!defaultFile && (
                      <input
                        value={defaultValue}
                        onChange={(e) => setDefaultValue(e.target.value)}
                        placeholder="və ya default fayl adı/qeydi..."
                        className="uyol-input w-full px-2.5 py-1.5 text-[11.5px] bg-white"
                      />
                    )}
                  </div>
                ) : (
                  <input
                    type={dataType === "date" ? "date" : dataType === "number" || dataType === "currency" ? "number" : "text"}
                    step="any"
                    value={defaultValue}
                    onChange={(e) => setDefaultValue(e.target.value)}
                    placeholder={
                      dataType === "number" || dataType === "currency"
                        ? "Məs: 0"
                        : dataType === "date"
                          ? "YYYY-AA-GG"
                          : "Default dəyər daxil edin..."
                    }
                    className="uyol-input w-full px-3 py-2 text-[12px] bg-white"
                    required={isRequired}
                  />
                )}
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              {missingRequiredDefault ? (
                <span className="text-[11px] text-red-700 font-medium">
                  ⚠ Məcburi sütun üçün Default dəyər daxil edin!
                </span>
              ) : (
                <span className="text-[11px] text-[#555555]">
                  Sütun əlavə edildikdə DB-də <code>ALTER TABLE ADD COLUMN</code> icra olunur.
                </span>
              )}
              <button
                type="submit"
                disabled={saving || missingRequiredDefault}
                className="uyol-btn-primary px-4 py-2 text-[12px] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {saving ? "DB Yenilənir..." : "Sütunu Əlavə Et"}
              </button>
            </div>
          </form>

          {/* Existing Custom Columns */}
          <div className="space-y-2">
            <div className="text-[12.5px] font-semibold text-[#1E1E1E]">
              Əlavə Edilmiş Xüsusi Sütunlar ({schema.columns.length})
            </div>
            {schema.columns.length === 0 ? (
              <div className="p-4 rounded-[10px] border border-dashed border-[#D6D6E0] text-center text-[12px] text-[#666666]">
                Bu cədvəldə hələ xüsusi sütun yoxdur. Yuxarıdakı formadan əlavə edə bilərsiniz.
              </div>
            ) : (
              schema.columns.map((col) => (
                <div
                  key={col.id}
                  className="p-3 rounded-[10px] border border-[#E6E6E6] bg-white flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[13px] font-semibold text-[#1E1E1E]">{col.label}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#DDF32C] text-[#1E1E1E]">
                        {DATA_TYPE_LABELS[col.data_type] || col.data_type}
                      </span>
                      {col.is_required && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-100 text-red-800">
                          Məcburi *
                        </span>
                      )}
                      {col.physical_column && (
                        <code className="text-[10px] px-1.5 py-0.5 rounded bg-[#F2F2F7] text-[#555555]">
                          DB: {col.physical_column}
                        </code>
                      )}
                    </div>
                    <div className="text-[11px] text-[#555555]">
                      Default: <b>{col.default_file_name || col.default_value || "—"}</b>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(col)}
                    className="px-2.5 py-1.5 rounded-[8px] bg-red-50 hover:bg-red-100 text-red-700 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    title="Sütunu cədvəldən və DB-dən sil"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Sil
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Optional Built-in Column Visibility */}
          {builtinColumns && builtinColumns.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[#ECECF2]">
              <div className="text-[12px] font-semibold text-[#333333]">Şablon Sütunların Görünürlüyü</div>
              <div className="flex flex-wrap gap-1.5">
                {builtinColumns.map((bc) => {
                  const hidden = schema.hiddenColumns.includes(bc.key);
                  return (
                    <button
                      type="button"
                      key={bc.key}
                      onClick={() => toggleBuiltin(bc.key)}
                      className={`px-2.5 py-1 rounded-[8px] text-[11px] inline-flex items-center gap-1 border cursor-pointer ${
                        hidden
                          ? "bg-[#F6F6FA] text-[#888888] border-[#E6E6E6] line-through"
                          : "bg-white text-[#1E1E1E] border-[#1E1E1E]/30 font-medium"
                      }`}
                    >
                      {hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      {bc.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// DROP-IN BUTTON + HEADER CELLS + BODY CELLS FOR ANY STANDARD <table>
// ============================================================================
export function SchemaManageButton({
  schema,
  tableTitle,
  builtinColumns,
}: {
  schema: DynamicSchemaHandle;
  tableTitle: string;
  builtinColumns?: { key: string; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="uyol-btn-secondary px-2.5 py-1.5 text-[11.5px] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        title="Bu cədvələ sütun əlavə et və ya sil (DB Update)"
      >
        <Columns3 className="w-3.5 h-3.5" />
        <span>Sütunlar {schema.columns.length > 0 ? `(+${schema.columns.length})` : "(+/-)"}</span>
      </button>
      {open && (
        <SchemaColumnManagerModal
          schema={schema}
          tableTitle={tableTitle}
          builtinColumns={builtinColumns}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function SchemaThCells({
  schema,
  className = "px-3.5 py-2.5 font-medium whitespace-nowrap",
}: {
  schema: DynamicSchemaHandle;
  className?: string;
}) {
  return (
    <>
      {schema.columns.map((col) => (
        <th key={col.id} className={className}>
          <span className="inline-flex items-center gap-1">
            <span>{col.label}</span>
            {col.is_required && <span className="text-red-400 font-bold">*</span>}
            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-[#DDF32C] text-[#1E1E1E]">
              {col.data_type === "file" ? "Fayl" : "DB"}
            </span>
          </span>
        </th>
      ))}
    </>
  );
}

export function DynamicCellEditor({
  schema,
  col,
  rowId,
}: {
  schema: DynamicSchemaHandle;
  col: DynamicColumnDef;
  rowId: string;
}) {
  const cell = schema.values[rowId]?.[col.column_key];
  const effectiveVal = cell?.value ?? col.default_value ?? "";
  const effectiveFileId = cell?.file_id || col.default_file_id || "";
  const effectiveFileName = cell?.file_name || col.default_file_name || cell?.value || "";

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(effectiveVal);
  const [cellErr, setCellErr] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  if (col.data_type === "file") {
    return (
      <div className="inline-flex items-center gap-1.5">
        {effectiveFileId ? (
          <a
            href={schema.getFileDownloadUrl(effectiveFileId)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F2F2F7] hover:bg-[#DDF32C] text-[#1E1E1E] text-[11px] font-medium max-w-[140px] truncate"
            title={`Endir: ${effectiveFileName}`}
          >
            <Paperclip className="w-3 h-3 shrink-0" />
            <span className="truncate">{effectiveFileName || "Fayl"}</span>
            <Download className="w-3 h-3 shrink-0" />
          </a>
        ) : effectiveFileName ? (
          <span className="text-[11px] text-[#555555]">{effectiveFileName}</span>
        ) : null}
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="px-2 py-0.5 rounded bg-[#1E1E1E] text-[#DDF32C] hover:bg-[#333333] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          title="Fayl yüklə / dəyiş"
        >
          <FileUp className="w-3 h-3" />
          {uploading ? "..." : effectiveFileId ? "Dəyiş" : "Yüklə"}
        </button>
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setUploading(true);
            setCellErr(null);
            try {
              await schema.uploadCellFile(rowId, col.column_key, f);
            } catch (err: any) {
              setCellErr(err?.message || "Yüklənmədi");
            } finally {
              setUploading(false);
              if (fileRef.current) fileRef.current.value = "";
            }
          }}
        />
        {cellErr && <span className="text-[10px] text-red-600">{cellErr}</span>}
      </div>
    );
  }

  if (col.data_type === "boolean") {
    const isTrue = String(effectiveVal).toLowerCase() === "true" || effectiveVal === "1";
    return (
      <button
        type="button"
        onClick={() => schema.updateCell(rowId, col.column_key, isTrue ? "false" : "true").catch(() => {})}
        className={`px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer ${
          isTrue ? "bg-[#DDF32C] text-[#1E1E1E] border-[#1E1E1E]/20" : "bg-[#F2F2F7] text-[#333333] border-[#E6E6E6]"
        }`}
      >
        {isTrue ? "Bəli" : "Xeyr"}
      </button>
    );
  }

  const commit = async (val: string) => {
    setCellErr(null);
    try {
      await schema.updateCell(rowId, col.column_key, val);
      setEditing(false);
    } catch (err: any) {
      setCellErr(err?.message || "Xəta");
    }
  };

  if (editing) {
    return (
      <div className="space-y-1">
        <div className="inline-flex items-center gap-1">
          {col.data_type === "select" && col.options.length > 0 ? (
            <select
              autoFocus
              value={draft}
              onChange={(e) => commit(e.target.value)}
              onBlur={() => setEditing(false)}
              className="px-2 py-0.5 text-[11.5px] rounded border border-[#1E1E1E] bg-white"
            >
              {!col.is_required && <option value="">—</option>}
              {col.options.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          ) : (
            <>
              <input
                autoFocus
                type={col.data_type === "date" ? "date" : col.data_type === "number" || col.data_type === "currency" ? "number" : "text"}
                step="any"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commit(draft);
                  if (e.key === "Escape") setEditing(false);
                }}
                className="w-28 px-2 py-0.5 text-[11.5px] rounded border border-[#1E1E1E] bg-white"
              />
              <button
                type="button"
                onClick={() => commit(draft)}
                className="p-1 rounded bg-[#DDF32C] text-[#1E1E1E] cursor-pointer"
              >
                <Check className="w-3 h-3" />
              </button>
            </>
          )}
        </div>
        {cellErr && <div className="text-[10px] text-red-600">{cellErr}</div>}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        setDraft(effectiveVal);
        setCellErr(null);
        setEditing(true);
      }}
      className="text-left px-2 py-0.5 rounded hover:bg-[#F2F2F7] text-[12px] min-w-[56px] cursor-pointer"
      title="Redaktə etmək üçün klikləyin"
    >
      {effectiveVal ? (
        col.data_type === "currency" ? `${effectiveVal} ₼` : effectiveVal
      ) : (
        <span className="text-[#999999] text-[11px]">+ Daxil et</span>
      )}
    </button>
  );
}

export function SchemaTdCells({
  schema,
  rowId,
  className = "px-3.5 py-2.5 whitespace-nowrap",
}: {
  schema: DynamicSchemaHandle;
  rowId: string;
  className?: string;
}) {
  return (
    <>
      {schema.columns.map((col) => (
        <td key={col.id} className={className}>
          <DynamicCellEditor schema={schema} col={col} rowId={rowId} />
        </td>
      ))}
    </>
  );
}
