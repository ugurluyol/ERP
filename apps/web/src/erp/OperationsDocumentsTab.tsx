"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Link2,
  Loader2,
  Lock,
  Search,
  Unlink,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { DocumentsVaultView, type DrivePermissions } from "@/documents/DocumentsVaultView";

const FOLDER_COLORS = ["#DDF32C", "#38BDF8", "#34D399", "#FBBF24", "#FB7185", "#A78BFA", "#FB923C"];

interface PageBindingState {
  bound: boolean;
  stale: boolean;
  page_key: string;
  page_label: string;
  folder: {
    id: string;
    name: string;
    parent_id: string;
    color: string;
    created_by_name: string;
  } | null;
  total_documents: number;
  total_subfolders: number;
}

export function OperationsDocumentsTab({
  pageKey,
  pageLabel,
  systemTableIds,
  permissions,
  onOpenGlobalDrive,
  onCountChange,
  onNotify,
}: {
  pageKey: string;
  pageLabel: string;
  systemTableIds: string[];
  permissions?: DrivePermissions;
  onOpenGlobalDrive?: () => void;
  onCountChange?: (count: number) => void;
  onNotify: (msg: string) => void;
}) {
  const canManageFolders = permissions?.canManageFolders ?? true;

  const [binding, setBinding] = useState<PageBindingState | null>(null);
  const [allFolders, setAllFolders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Setup / Change binding form state
  const [setupMode, setSetupMode] = useState<"create" | "existing">("create");
  const [folderName, setFolderName] = useState(pageLabel || "Bölmə Sənədləri");
  const [folderColor, setFolderColor] = useState(FOLDER_COLORS[0]);
  const [parentFolderId, setParentFolderId] = useState("");
  const [selectedExistingId, setSelectedExistingId] = useState("");
  const [folderSearch, setFolderSearch] = useState("");
  const [changeModalOpen, setChangeModalOpen] = useState(false);

  const loadBinding = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, fRes] = await Promise.all([
        apiFetch<PageBindingState>(
          `/api/v1/documents/page-binding?page_key=${encodeURIComponent(pageKey)}`
        ),
        apiFetch<any>("/api/v1/documents/folders").catch(() => ({ folders: [] })),
      ]);
      setBinding(bRes);
      setAllFolders(fRes?.folders || []);
      onCountChange?.(bRes?.bound ? Number(bRes.total_documents || 0) : 0);
    } catch (err: any) {
      setBinding({
        bound: false,
        stale: false,
        page_key: pageKey,
        page_label: pageLabel,
        folder: null,
        total_documents: 0,
        total_subfolders: 0,
      });
      onNotify(`Sənədlər qovluğu yoxlanılmadı: ${err?.message || ""}`);
    } finally {
      setLoading(false);
    }
  }, [pageKey, pageLabel, onCountChange, onNotify]);

  useEffect(() => {
    setFolderName(pageLabel || "Bölmə Sənədləri");
    setSelectedExistingId("");
    setParentFolderId("");
    setChangeModalOpen(false);
    loadBinding();
  }, [loadBinding, pageLabel]);

  const filteredFolders = useMemo(() => {
    const q = folderSearch.trim().toLowerCase();
    if (!q) return allFolders;
    return allFolders.filter((f) => String(f.name || "").toLowerCase().includes(q));
  }, [allFolders, folderSearch]);

  const handleSaveBinding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageFolders) return;
    setSaving(true);
    try {
      const payload =
        setupMode === "create"
          ? {
              page_key: pageKey,
              page_label: pageLabel,
              mode: "create",
              folder_name: folderName.trim() || pageLabel,
              parent_id: parentFolderId,
              color: folderColor,
            }
          : {
              page_key: pageKey,
              page_label: pageLabel,
              mode: "existing",
              folder_id: selectedExistingId,
            };

      const res = await apiFetch<PageBindingState>("/api/v1/documents/page-binding", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setBinding(res);
      setChangeModalOpen(false);
      onCountChange?.(Number(res.total_documents || 0));
      onNotify(
        setupMode === "create"
          ? `«${res.folder?.name}» qovluğu UYOL Drive-da yaradıldı və bu bölməyə bağlandı ✓`
          : `«${res.folder?.name}» qovluğu bu bölməyə bağlandı ✓`
      );
    } catch (err: any) {
      onNotify(`Qovluq bağlanmadı: ${err?.message || ""}`);
    } finally {
      setSaving(false);
    }
  };

  const handleUnbind = async () => {
    if (
      !window.confirm(
        "Bu bölmənin qovluq bağlantısını ayırmaq istəyirsiniz? Qovluq və içindəki bütün fayllar «Sənədlər & Fayllar» (UYOL Drive) bölməsində toxunulmaz qalacaq."
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/api/v1/documents/page-binding?page_key=${encodeURIComponent(pageKey)}`, {
        method: "DELETE",
      });
      setChangeModalOpen(false);
      await loadBinding();
      onNotify("Qovluq bağlantısı ayrıldı (fayllar UYOL Drive-da qorunur).");
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message || ""}`);
    } finally {
      setSaving(false);
    }
  };

  const renderSetupForm = (inModal: boolean) => (
    <form onSubmit={handleSaveBinding} className="space-y-4">
      {/* Mode Switch */}
      <div className="grid grid-cols-2 gap-2 bg-[#F2F2F7] p-1 rounded-[11px]">
        <button
          type="button"
          onClick={() => setSetupMode("create")}
          className={`py-2 px-3 rounded-[9px] text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            setupMode === "create" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#444444]"
          }`}
        >
          <FolderPlus className="w-4 h-4" />
          <span>Yeni Qovluq Yarat</span>
        </button>
        <button
          type="button"
          onClick={() => setSetupMode("existing")}
          className={`py-2 px-3 rounded-[9px] text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            setupMode === "existing" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#444444]"
          }`}
        >
          <Link2 className="w-4 h-4" />
          <span>Mövcud Drive Qovluğunu Bağla</span>
        </button>
      </div>

      {setupMode === "create" ? (
        <div className="space-y-3">
          <div>
            <label className="block text-[11.5px] font-semibold text-[#333333] mb-1">
              Yeni Qovluğun Adı * <span className="font-normal text-[#666666]">(«Sənədlər &amp; Fayllar»da yaranacaq)</span>
            </label>
            <input
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder={`Məs: ${pageLabel || "Maliyyə Sənədləri"}`}
              required
              className="uyol-input w-full px-3.5 py-2.5 text-[13px]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11.5px] font-semibold text-[#333333] mb-1">
                UYOL Drive-da Yerləşməsi (Opsional)
              </label>
              <select
                value={parentFolderId}
                onChange={(e) => setParentFolderId(e.target.value)}
                className="uyol-input w-full px-3 py-2 text-[12px] bg-white"
              >
                <option value="">Ana Qovluq (Mənim Drive-ım)</option>
                {allFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    📁 {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11.5px] font-semibold text-[#333333] mb-1">Qovluq Rəngi</label>
              <div className="flex items-center gap-2 pt-1.5">
                {FOLDER_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setFolderColor(hex)}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                      folderColor === hex ? "border-[#1E1E1E] scale-110" : "border-transparent"
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-[10px] bg-[#F0F9FF] border border-[#BAE6FD] p-3 text-[11.5px] text-[#0C4A6E]">
            Bu qovluq avtomatik olaraq <b>«Sənədlər &amp; Fayllar» (UYOL Drive)</b> bölməsində yaradılacaq və şirkətdə bu səhifəyə girişi olan bütün icazəli əməkdaşlar eyni qovluğu görəcək. İçində limitsiz alt-qovluq yarada bilərsiniz.
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={folderSearch}
              onChange={(e) => setFolderSearch(e.target.value)}
              placeholder="UYOL Drive qovluqlarında axtar..."
              className="uyol-input w-full pl-8 pr-3 py-2 text-[12px]"
            />
          </div>

          {filteredFolders.length === 0 ? (
            <div className="p-6 text-center rounded-[10px] border border-dashed border-[#CBD5E1] text-[12px] text-[#64748B]">
              UYOL Drive-da hələ qovluq yoxdur. «Yeni Qovluq Yarat» sekmesindən yenisini yaradın.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
              {filteredFolders.map((f) => {
                const selected = selectedExistingId === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSelectedExistingId(f.id)}
                    className={`p-3 rounded-[10px] border text-left flex items-center gap-2.5 cursor-pointer transition-colors ${
                      selected
                        ? "bg-[#1E1E1E] border-[#DDF32C] text-white"
                        : "bg-white border-[#E2E4EC] hover:border-[#1E1E1E]/40 text-[#1E1E1E]"
                    }`}
                  >
                    <Folder
                      className="w-4.5 h-4.5 shrink-0"
                      style={{ color: selected ? "#DDF32C" : f.color || "#0284C7" }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] font-bold truncate">{f.name}</div>
                      <div className={`text-[10.5px] truncate ${selected ? "text-neutral-300" : "text-[#64748B]"}`}>
                        {f.created_by_name}
                      </div>
                    </div>
                    {selected && <CheckCircle2 className="w-4 h-4 text-[#DDF32C] shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="pt-3 border-t border-[#ECECF2] flex flex-wrap items-center justify-between gap-2">
        {inModal && binding?.bound ? (
          <button
            type="button"
            disabled={saving}
            onClick={handleUnbind}
            className="px-3 py-2 rounded-[9px] bg-red-50 hover:bg-red-100 text-red-700 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Unlink className="w-3.5 h-3.5" /> Bağlantını Ayır
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          {inModal && (
            <button
              type="button"
              onClick={() => setChangeModalOpen(false)}
              className="uyol-btn-secondary px-4 py-2 text-[12px] font-semibold cursor-pointer"
            >
              Ləğv et
            </button>
          )}
          <button
            type="submit"
            disabled={
              saving ||
              (setupMode === "create" && !folderName.trim()) ||
              (setupMode === "existing" && !selectedExistingId)
            }
            className="uyol-btn-primary px-5 py-2.5 text-[12.5px] font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderOpen className="w-4 h-4" />}
            <span>
              {setupMode === "create"
                ? "Qovluğu Yarat & Burada Aç"
                : "Seçilmiş Qovluğu Bağla & Aç"}
            </span>
          </button>
        </div>
      </div>
    </form>
  );

  if (loading) {
    return (
      <div className="uyol-card p-12 text-center text-[13px] text-[#555555] flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Bölmənin sənəd qovluğu yoxlanılır...</span>
      </div>
    );
  }

  // NOT YET BOUND -> Guided Folder Creation / Linking Screen
  if (!binding?.bound || !binding.folder) {
    return (
      <div className="uyol-card p-6 max-w-2xl mx-auto space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-[14px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center shrink-0">
            <FolderPlus className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#0284C7]">
              BÖLMƏ SƏNƏDLƏRİ · İLK QURAŞDIRMA
            </div>
            <h3 className="text-[18px] font-extrabold text-[#1E1E1E] mt-0.5">
              «{pageLabel}» üçün Sənəd Qovluğu Yaradın
            </h3>
            <p className="text-[12.5px] text-[#555555] mt-1 leading-relaxed">
              Yaradacağınız qovluq əslində <b>«Sənədlər &amp; Fayllar» (UYOL Drive)</b> daxilində saxlanılacaq, amma burada yalnız bu qovluğun (və onun alt-qovluqlarının) içi görünəcək — işlədiyiniz səhifədən çıxmadan bütün sənədlərinizi idarə edə biləcəksiniz.
            </p>
          </div>
        </div>

        {binding?.stale && (
          <div className="p-3.5 rounded-[11px] bg-amber-50 border border-amber-300 text-amber-950 text-[12px] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Bu bölməyə əvvəlcə bağlı olan qovluq UYOL Drive-dan silinib. Aşağıdan yeni qovluq yarada və ya başqa mövcud qovluq seçə bilərsiniz.
            </span>
          </div>
        )}

        {canManageFolders ? (
          renderSetupForm(false)
        ) : (
          <div className="rounded-[12px] bg-[#F8FAFC] border border-[#E2E4EC] p-5 text-center space-y-2">
            <Lock className="w-6 h-6 text-[#64748B] mx-auto" />
            <div className="text-[13.5px] font-bold text-[#1E1E1E]">
              Bu bölmə üçün sənəd qovluğu hələ yaradılmayıb
            </div>
            <p className="text-[12px] text-[#555555] max-w-md mx-auto">
              Sahibkar, Admin və ya «Qovluq yaratmaq» icazəsi olan əməkdaş qovluğu yaratdıqdan sonra bütün sənədlər burada avtomatik görünəcək.
            </p>
            {onOpenGlobalDrive && (
              <button
                type="button"
                onClick={onOpenGlobalDrive}
                className="uyol-btn-secondary px-4 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5 mt-2 cursor-pointer"
              >
                <HardDrive className="w-3.5 h-3.5" /> Sənədlər &amp; Fayllar-a keç
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // BOUND -> Full Scoped UYOL Drive View inside THIS folder (+ unlimited subfolders)
  return (
    <div className="space-y-4">
      <DocumentsVaultView
        key={`scoped-drive-${pageKey}-${binding.folder.id}`}
        scopedRootFolderId={binding.folder.id}
        scopedRootFolderName={binding.folder.name}
        scopedPageLabel={pageLabel}
        scopedTableIds={systemTableIds}
        permissions={permissions}
        onChangeBinding={canManageFolders ? () => setChangeModalOpen(true) : undefined}
        onOpenGlobalDrive={onOpenGlobalDrive}
        onDocumentCountChange={onCountChange}
        onNotify={onNotify}
      />

      {/* Change Bound Folder Modal */}
      {changeModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          onClick={() => setChangeModalOpen(false)}
        >
          <div
            className="bg-[#FCFCFC] rounded-[16px] border border-[#E2E4EC] w-full max-w-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between">
              <div>
                <h4 className="text-[15px] font-bold">Bağlı Sənəd Qovluğunu Dəyiş — {pageLabel}</h4>
                <p className="text-[11.5px] text-neutral-300">
                  Hazırda bağlıdır: <b className="text-[#DDF32C]">{binding.folder.name}</b>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChangeModalOpen(false)}
                className="p-1 text-white hover:text-[#DDF32C] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5">{renderSetupForm(true)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
