"use client";

import React, { useState } from "react";
import { Blocks, Plus, Save } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { PageOperationsTablesSplit } from "@/erp/PageOperationsTablesSplit";
import type { DrivePermissions } from "@/documents/DocumentsVaultView";
import { getStudioIcon, type StudioModuleItem } from "./studioTypes";

export function DynamicCustomModulePage({
  moduleItem,
  canOpenStudio = false,
  onOpenStudio,
  canViewDocumentsTab = true,
  drivePermissions,
  onOpenGlobalDrive,
  canOpenTaskPage,
  onOpenTaskPage,
  onNotify,
}: {
  moduleItem: StudioModuleItem;
  canOpenStudio?: boolean;
  onOpenStudio?: () => void;
  canViewDocumentsTab?: boolean;
  drivePermissions?: DrivePermissions;
  onOpenGlobalDrive?: () => void;
  canOpenTaskPage: (taskPageId: string) => boolean;
  onOpenTaskPage: (taskPageId: string) => void;
  onNotify: (msg: string) => void;
}) {
  const Icon = getStudioIcon(moduleItem.icon);
  const primaryTable = moduleItem.tables?.[0] || null;
  const [draft, setDraft] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!primaryTable) return;
    setSaving(true);
    try {
      const st = primaryTable.status_column_key
        ? String(draft[primaryTable.status_column_key] || moduleItem.status_options?.[0]?.key || "")
        : moduleItem.status_options?.[0]?.key || "";
      await apiFetch(`/api/v1/studio/page-tables/${primaryTable.id}/rows`, {
        method: "POST",
        body: JSON.stringify({ data: draft, status: st }),
      });
      setDraft({});
      onNotify(`«${primaryTable.name}» cədvəlinə yeni qeyd əlavə edildi!`);
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message || "Əlavə edilmədi"}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Custom Module Identity Strip */}
      <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-[11px] bg-[#1E1E1E] flex items-center justify-center shrink-0"
            style={{ color: moduleItem.color || "#DDF32C" }}
          >
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[16px] font-bold text-[#1E1E1E]">{moduleItem.name}</h2>
              <span className="px-2 py-0.5 rounded-full bg-[#F2F2F7] text-[#475569] text-[10.5px] font-semibold">
                Özəl ERP Bölməsi
              </span>
            </div>
            {moduleItem.description && (
              <p className="text-[12px] text-[#555555] mt-0.5">{moduleItem.description}</p>
            )}
          </div>
        </div>

        {canOpenStudio && onOpenStudio && (
          <button
            type="button"
            onClick={onOpenStudio}
            className="uyol-btn-secondary px-3 py-1.5 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Blocks className="w-3.5 h-3.5" />
            <span>Modul Studiyasında İdarə Et</span>
          </button>
        )}
      </div>

      {/* Full 2-Part ERP Page Layout */}
      <PageOperationsTablesSplit
        pageKey={`studio:${moduleItem.id}`}
        pageLabel={moduleItem.name}
        studioModuleId={moduleItem.id}
        customStatusOptions={moduleItem.status_options || []}
        tableIds={[]}
        canViewOperations={moduleItem.my_permissions.can_view}
        canViewTable={() => true}
        canOpenTaskPage={canOpenTaskPage}
        onOpenTaskPage={onOpenTaskPage}
        onNotify={onNotify}
        canAddColumns={false}
        canDeleteColumns={false}
        canBindColumnInputs={false}
        canEditColumnPlacement={false}
        canCreateCustomTable={moduleItem.my_permissions.can_create}
        canImportExcel={moduleItem.my_permissions.can_create}
        canDeleteCustomTable={moduleItem.my_permissions.can_delete}
        canExportTables={moduleItem.my_permissions.can_export}
        canOpenStudio={canOpenStudio}
        onOpenStudio={onOpenStudio}
        canViewDocumentsTab={canViewDocumentsTab}
        drivePermissions={drivePermissions}
        onOpenGlobalDrive={onOpenGlobalDrive}
        operationsContent={
          primaryTable && moduleItem.my_permissions.can_create ? (
            <form onSubmit={handleQuickAdd} className="uyol-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Plus className="w-4 h-4 text-[#1E1E1E]" />
                  <h4 className="text-[14px] font-bold text-[#1E1E1E]">
                    Yeni Qeyd Əlavə Et — {primaryTable.name}
                  </h4>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-[12px]">
                {primaryTable.columns.map((c) => (
                  <div key={c.key}>
                    <label className="block text-[11px] font-semibold text-[#555555] mb-1">
                      {c.label} {c.required ? "*" : ""}
                    </label>
                    {c.type === "select" && c.options && c.options.length > 0 ? (
                      <select
                        required={c.required}
                        value={draft[c.key] ?? ""}
                        onChange={(e) => setDraft((p) => ({ ...p, [c.key]: e.target.value }))}
                        className="uyol-input w-full px-3 py-2 bg-white"
                      >
                        <option value="">Seçin...</option>
                        {c.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : c.type === "boolean" ? (
                      <select
                        value={draft[c.key] ?? ""}
                        onChange={(e) => setDraft((p) => ({ ...p, [c.key]: e.target.value }))}
                        className="uyol-input w-full px-3 py-2 bg-white"
                      >
                        <option value="">Seçin...</option>
                        <option value="Bəli">Bəli</option>
                        <option value="Xeyr">Xeyr</option>
                      </select>
                    ) : (
                      <input
                        type={c.type === "number" ? "number" : c.type === "date" ? "date" : "text"}
                        step="any"
                        required={c.required}
                        value={draft[c.key] ?? ""}
                        onChange={(e) => setDraft((p) => ({ ...p, [c.key]: e.target.value }))}
                        className="uyol-input w-full px-3 py-2"
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="uyol-btn-primary px-5 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? "Saxlanılır..." : "Qeydi Yadda Saxla"}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="uyol-card p-6 text-center text-[12.5px] text-[#555555]">
              Məlumatlara baxmaq üçün «Cədvəl hissəsi»nə keçin və ya yuxarıdakı tablardan istifadə edin.
            </div>
          )
        }
      />
    </div>
  );
}
