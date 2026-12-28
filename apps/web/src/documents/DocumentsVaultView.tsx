"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  Check,
  ChevronRight,
  Copy,
  Database,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  Lock,
  Music,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Star,
  Trash2,
  Upload,
  Video,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { apiFetch, resolveDocumentMediaUrl } from "@/lib/api";
import { ErpLinkButton, useErpNav } from "@/erp/ErpNavigationContext";
import { useCompanyContext } from "@/erp/CompanyContext";

const CATEGORIES = [
  { id: "all", label: "Hamısı" },
  { id: "cmr", label: "CMR" },
  { id: "tir", label: "TIR Carnet" },
  { id: "receipt", label: "Çek / Qəbz" },
  { id: "invoice", label: "Faktura" },
  { id: "contract", label: "Müqavilə" },
  { id: "customs", label: "Gömrük" },
  { id: "photo", label: "Foto" },
  { id: "voice", label: "Səsli Mesaj" },
  { id: "driver_doc", label: "Sürücü Sənədi" },
  { id: "general", label: "Digər" },
];

const TABLE_OPTIONS = [
  { id: "trips", label: "Reyslər Cədvəli" },
  { id: "fleet", label: "Avtopark & Sürücülər" },
  { id: "tir", label: "TIR Carnet Cədvəli" },
  { id: "expenses", label: "Əlavə Xərclər" },
  { id: "wms", label: "Anbar (WMS)" },
  { id: "invoices", label: "Fakturalar" },
  { id: "employees", label: "Əməkdaşlar" },
  { id: "payroll", label: "Maaşlar" },
  { id: "clients", label: "Müştərilər" },
  { id: "deals", label: "Satış Əqdləri" },
  { id: "contracts", label: "Müqavilələr" },
  { id: "customs", label: "Gömrük (DGK)" },
  { id: "leads", label: "Sayt Müraciətləri" },
];

const FOLDER_COLORS = ["#DDF32C", "#38BDF8", "#34D399", "#FBBF24", "#FB7185", "#A78BFA", "#FB923C"];

function fmtBytes(n: number) {
  if (!n) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function fileIcon(filename: string, contentType: string) {
  const ct = (contentType || "").toLowerCase();
  const ext = (filename || "").split(".").pop()?.toLowerCase() || "";
  if (ct.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "gif", "svg"].includes(ext)) return ImageIcon;
  if (ct.startsWith("audio/") || ["ogg", "mp3", "wav", "m4a"].includes(ext)) return Music;
  if (ct.startsWith("video/") || ["mp4", "webm", "mov"].includes(ext)) return Video;
  if (["xlsx", "xls", "csv"].includes(ext)) return FileSpreadsheet;
  if (["json", "xml", "md", "txt", "log", "html"].includes(ext)) return FileCode2;
  return FileText;
}

export interface DrivePermissions {
  canRead?: boolean;
  canUpload?: boolean;
  canEdit?: boolean;
  canDownload?: boolean;
  canDelete?: boolean;
  canManageFolders?: boolean;
  canLinkTables?: boolean;
  canShare?: boolean;
  canRestore?: boolean;
}

export function DocumentsVaultView({
  onNotify,
  permissions,
  scopedRootFolderId,
  scopedRootFolderName,
  scopedPageLabel,
  scopedTableIds,
  onChangeBinding,
  onOpenGlobalDrive,
  onDocumentCountChange,
}: {
  onNotify: (msg: string) => void;
  permissions?: DrivePermissions;
  /** When set, locks the entire Drive view strictly inside this folder & its nested subfolders */
  scopedRootFolderId?: string;
  scopedRootFolderName?: string;
  scopedPageLabel?: string;
  scopedTableIds?: string[];
  onChangeBinding?: () => void;
  onOpenGlobalDrive?: () => void;
  onDocumentCountChange?: (count: number) => void;
}) {
  const isScoped = Boolean(scopedRootFolderId);
  const rootId = scopedRootFolderId || "";
  const { navigateTo, canNavigateTo } = useErpNav();
  const { companies, activeCompany, getCompanyById } = useCompanyContext();
  const canRead = permissions?.canRead ?? true;
  const canUpload = permissions?.canUpload ?? true;
  const canEdit = permissions?.canEdit ?? true;
  const canDownload = permissions?.canDownload ?? true;
  const canDelete = permissions?.canDelete ?? true;
  const canManageFolders = permissions?.canManageFolders ?? true;
  const canLinkTables = permissions?.canLinkTables ?? true;
  const canShare = permissions?.canShare ?? true;
  const canRestore = permissions?.canRestore ?? true;

  // Navigation scope: "drive" | "starred" | "trash"
  const [viewMode, setViewMode] = useState<"drive" | "starred" | "trash">("drive");
  const [folders, setFolders] = useState<any[]>([]);
  const [currentFolderId, setCurrentFolderId] = useState<string>(rootId);
  const [docs, setDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [catFilter, setCatFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create Folder modal
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderColor, setNewFolderColor] = useState(FOLDER_COLORS[0]);

  // Upload File modal
  const [showUpload, setShowUpload] = useState(false);
  const [upFile, setUpFile] = useState<File | null>(null);
  const [upCat, setUpCat] = useState("general");
  const [upDesc, setUpDesc] = useState("");
  const [upTableId, setUpTableId] = useState("");
  const [upRowId, setUpRowId] = useState("");
  const [uploading, setUploading] = useState(false);

  // Create New Text Document directly inside Drive modal
  const [showCreateText, setShowCreateText] = useState(false);
  const [txtFilename, setTxtFilename] = useState("");
  const [txtCat, setTxtCat] = useState("general");
  const [txtContent, setTxtContent] = useState("");

  // Google Drive In-Browser Viewer & Editor modal
  const [viewerDoc, setViewerDoc] = useState<any | null>(null);
  const [viewerPayload, setViewerPayload] = useState<any | null>(null);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [viewerEditing, setViewerEditing] = useState(false);
  const [editFilename, setEditFilename] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editCat, setEditCat] = useState("general");
  const [editFolderId, setEditFolderId] = useState("");
  const [editTextContent, setEditTextContent] = useState("");
  const [imgZoom, setImgZoom] = useState(1);
  const [savingEdit, setSavingEdit] = useState(false);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);

  // Link to DB Table modal
  const [linkDoc, setLinkDoc] = useState<any | null>(null);
  const defaultPreferredTable = useMemo(() => {
    const firstValid = (scopedTableIds || []).find((tid) => TABLE_OPTIONS.some((t) => t.id === tid));
    return firstValid || "trips";
  }, [scopedTableIds]);
  const [lkTableId, setLkTableId] = useState(defaultPreferredTable);
  const [lkRowId, setLkRowId] = useState("");
  const [lkLabel, setLkLabel] = useState("");

  useEffect(() => {
    setCurrentFolderId(rootId);
    setViewMode("drive");
  }, [rootId]);

  useEffect(() => {
    setLkTableId(defaultPreferredTable);
  }, [defaultPreferredTable]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (isScoped && rootId) {
        qs.set("root_folder_id", rootId);
      }
      if (viewMode === "trash") {
        qs.set("trash", "true");
      } else if (viewMode === "starred") {
        qs.set("starred", "true");
      } else if (!search.trim()) {
        qs.set("folder_id", currentFolderId || rootId);
      }
      if (catFilter !== "all") qs.set("category", catFilter);
      if (sourceFilter !== "all") qs.set("source", sourceFilter);
      if (search.trim()) qs.set("search", search.trim());

      const [fRes, dRes] = await Promise.all([
        apiFetch<any>("/api/v1/documents/folders"),
        apiFetch<any>(`/api/v1/documents?${qs.toString()}`),
      ]);
      setFolders(fRes.folders || []);
      const fetchedDocs = dRes.documents || [];
      setDocs(fetchedDocs);
      if (viewMode === "drive" && !search.trim() && (currentFolderId || rootId) === rootId) {
        onDocumentCountChange?.(fetchedDocs.length);
      }
    } catch (err: any) {
      onNotify(`UYOL Drive yüklənmədi: ${err?.message}`);
    } finally {
      setLoading(false);
    }
  }, [isScoped, rootId, viewMode, currentFolderId, catFilter, sourceFilter, search, onNotify, onDocumentCountChange]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const folderMap = useMemo(() => {
    const m = new Map<string, any>();
    for (const f of folders) m.set(f.id, f);
    return m;
  }, [folders]);

  // In scoped mode, restrict visible sidebar/move folders to the bound root folder + its descendants
  const scopedDescendantIds = useMemo(() => {
    if (!isScoped || !rootId) return null;
    const allowed = new Set<string>([rootId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const f of folders) {
        if (f.parent_id && allowed.has(f.parent_id) && !allowed.has(f.id)) {
          allowed.add(f.id);
          grew = true;
        }
      }
    }
    return allowed;
  }, [isScoped, rootId, folders]);

  const visibleSidebarFolders = useMemo(() => {
    if (!scopedDescendantIds) return folders;
    return folders.filter((f) => scopedDescendantIds.has(f.id) && f.id !== rootId);
  }, [folders, scopedDescendantIds, rootId]);

  const breadcrumbs = useMemo(() => {
    const trail: any[] = [];
    let cur = currentFolderId;
    const guard = new Set<string>();
    while (cur && folderMap.has(cur) && !guard.has(cur)) {
      if (isScoped && cur === rootId) break;
      guard.add(cur);
      const f = folderMap.get(cur);
      trail.unshift(f);
      cur = f.parent_id || "";
    }
    return trail;
  }, [currentFolderId, folderMap, isScoped, rootId]);

  const childFolders = useMemo(
    () =>
      viewMode === "drive" && !search.trim()
        ? folders.filter((f) => (f.parent_id || "") === (currentFolderId || rootId))
        : [],
    [folders, viewMode, currentFolderId, rootId, search]
  );

  // --- Open Document IN-BROWSER (Google Drive Viewer, NO download needed!) ---
  const openInBrowser = async (doc: any, startEditing = false) => {
    if (!canRead) {
      onNotify("Sənədi daxildə oxumaq üçün «documents.vault.read» icazəsi tələb olunur.");
      return;
    }
    setViewerDoc(doc);
    setViewerPayload(null);
    setViewerLoading(true);
    setViewerEditing(startEditing && canEdit);
    setEditFilename(doc.filename || "");
    setEditDesc(doc.description || "");
    setEditCat(doc.category || "general");
    setEditFolderId(doc.folder_id || "");
    setImgZoom(1);
    try {
      const res = await apiFetch<any>(`/api/v1/documents/${doc.id}/render-content`);
      setViewerDoc(res.document || doc);
      setViewerPayload(res.viewer || null);
      if (typeof res.viewer?.text === "string") {
        setEditTextContent(res.viewer.text);
      } else {
        setEditTextContent("");
      }
    } catch (err: any) {
      onNotify(`Sənəd açılmadı: ${err?.message}`);
      setViewerDoc(null);
    } finally {
      setViewerLoading(false);
    }
  };

  const handleSaveViewerEdits = async () => {
    if (!viewerDoc || !canEdit) return;
    setSavingEdit(true);
    try {
      const body: Record<string, any> = {
        filename: editFilename.trim() || viewerDoc.filename,
        description: editDesc.trim(),
        category: editCat,
        folder_id: editFolderId,
      };
      if (viewerPayload?.editable) {
        body.content_text = editTextContent;
      }
      const updated = await apiFetch<any>(`/api/v1/documents/${viewerDoc.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      onNotify(`Sənəd yeniləndi (v${updated.version}) ✓`);
      setViewerEditing(false);
      await loadAll();
      await openInBrowser(updated, false);
    } catch (err: any) {
      onNotify(`Yadda saxlanmadı: ${err?.message}`);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleReplaceFileVersion = async (file: File) => {
    if (!viewerDoc || !canEdit) return;
    setSavingEdit(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const updated = await apiFetch<any>(`/api/v1/documents/${viewerDoc.id}/replace`, {
        method: "POST",
        body: fd,
      });
      onNotify(`Yeni fayl versiyası yükləndi (v${updated.version}) ✓`);
      await loadAll();
      await openInBrowser(updated, false);
    } catch (err: any) {
      onNotify(`Yenilənmədi: ${err?.message}`);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      await apiFetch("/api/v1/documents/folders", {
        method: "POST",
        body: JSON.stringify({
          name: newFolderName.trim(),
          parent_id: currentFolderId,
          color: newFolderColor,
        }),
      });
      setShowNewFolder(false);
      setNewFolderName("");
      await loadAll();
      onNotify("Yeni qovluq yaradıldı ✓");
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  const handleDeleteFolder = async (f: any) => {
    if (!window.confirm(`«${f.name}» qovluğunu silmək istəyirsiniz? İçindəki fayllar üst qovluğa köçürüləcək.`)) return;
    try {
      await apiFetch(`/api/v1/documents/folders/${f.id}`, { method: "DELETE" });
      if (currentFolderId === f.id) setCurrentFolderId(f.parent_id || "");
      await loadAll();
      onNotify("Qovluq silindi (fayllar qorundu).");
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upFile) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", upFile);
      fd.append("folder_id", viewMode === "drive" ? (currentFolderId || rootId) : rootId);
      fd.append("category", upCat);
      fd.append("source", "drive");
      fd.append("description", upDesc.trim());
      if (upTableId && upRowId.trim()) {
        fd.append("table_id", upTableId);
        fd.append("row_id", upRowId.trim());
      }
      await apiFetch("/api/v1/documents/upload", { method: "POST", body: fd });
      setShowUpload(false);
      setUpFile(null);
      setUpDesc("");
      setUpTableId("");
      setUpRowId("");
      await loadAll();
      onNotify("Sənəd UYOL Drive-a yükləndi ✓");
    } catch (err: any) {
      onNotify(`Yükləmə xətası: ${err?.message}`);
    } finally {
      setUploading(false);
    }
  };

  const handleCreateTextDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txtFilename.trim()) return;
    try {
      const created = await apiFetch<any>("/api/v1/documents/create-text", {
        method: "POST",
        body: JSON.stringify({
          filename: txtFilename.trim(),
          content: txtContent,
          folder_id: viewMode === "drive" ? (currentFolderId || rootId) : rootId,
          category: txtCat,
        }),
      });
      setShowCreateText(false);
      setTxtFilename("");
      setTxtContent("");
      await loadAll();
      onNotify(`«${created.filename}» yaradıldı ✓`);
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  const handleToggleStar = async (doc: any) => {
    if (!canEdit) return;
    try {
      await apiFetch(`/api/v1/documents/${doc.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_starred: !doc.is_starred }),
      });
      await loadAll();
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  const handleDelete = async (doc: any, permanent = false) => {
    const msg = permanent
      ? `«${doc.filename}» faylını BİRDƏFƏLİK silmək istəyirsiniz? Bərpa etmək olmayacaq.`
      : `«${doc.filename}» faylını zibil qutusuna atmaq istəyirsiniz?`;
    if (!window.confirm(msg)) return;
    try {
      await apiFetch(`/api/v1/documents/${doc.id}${permanent ? "?permanent=true" : ""}`, { method: "DELETE" });
      if (viewerDoc?.id === doc.id) setViewerDoc(null);
      await loadAll();
      onNotify(permanent ? "Fayl birdəfəlik silindi." : "Zibil qutusuna köçürüldü.");
    } catch (err: any) {
      onNotify(`Silinmədi: ${err?.message}`);
    }
  };

  const handleRestore = async (doc: any) => {
    try {
      await apiFetch(`/api/v1/documents/${doc.id}/restore`, { method: "POST" });
      await loadAll();
      onNotify(`«${doc.filename}» bərpa olundu ✓`);
    } catch (err: any) {
      onNotify(`Bərpa olunmadı: ${err?.message}`);
    }
  };

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkDoc || !lkRowId.trim()) return;
    try {
      await apiFetch(`/api/v1/documents/${linkDoc.id}/links`, {
        method: "POST",
        body: JSON.stringify({
          table_id: lkTableId,
          row_id: lkRowId.trim(),
          label: lkLabel.trim() || linkDoc.filename,
        }),
      });
      setLinkDoc(null);
      setLkRowId("");
      setLkLabel("");
      await loadAll();
      onNotify("Sənəd linki cədvələ bağlandı ✓");
    } catch (err: any) {
      onNotify(`Bağlama xətası: ${err?.message}`);
    }
  };

  const copyLink = async (doc: any) => {
    try {
      await navigator.clipboard.writeText(doc.public_link || doc.download_url);
      setCopiedId(doc.id);
      setTimeout(() => setCopiedId(null), 2000);
      onNotify("Sənədin daimi linki kopyalandı.");
    } catch {
      onNotify(doc.public_link || doc.download_url);
    }
  };

  const totalBytes = useMemo(() => docs.reduce((s, d) => s + Number(d.size_bytes || 0), 0), [docs]);

  return (
    <div className="space-y-4">
      {/* Top UYOL Drive Header */}
      <div className="rounded-[14px] bg-[#1E1E1E] text-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-[12px] bg-[#DDF32C] text-[#1E1E1E] flex items-center justify-center shrink-0">
            {isScoped ? <FolderOpen className="w-6 h-6" /> : <HardDrive className="w-6 h-6" />}
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#DDF32C]">
              {isScoped
                ? `BÖLMƏ SƏNƏDLƏRİ · UYOL DRIVE QOVLUĞU${scopedPageLabel ? ` (${scopedPageLabel})` : ""}`
                : "UYOL DRIVE · MÜSTƏQİL SƏNƏD & FAYL SERVİSİ"}
            </div>
            <h2 className="text-[17px] font-bold text-white">
              {isScoped
                ? `${folderMap.get(rootId)?.name || scopedRootFolderName || "Bölmə Qovluğu"} (${docs.length} fayl · ${fmtBytes(totalBytes)})`
                : `Şirkətin Vahid Sənəd Saxlancı (${docs.length} fayl · ${fmtBytes(totalBytes)})`}
            </h2>
            <p className="text-[11.5px] text-[#CFCFD8] mt-0.5">
              {isScoped
                ? "Bu qovluq «Sənədlər & Fayllar» (UYOL Drive) daxilində saxlanılır — burada yüklədiyiniz fayllar və alt-qovluqlar həm burada, həm də UYOL Drive-da görünür."
                : "PDF, şəkil, Word, Excel, CSV, mətn və səsli faylları endirmədən birbaşa burada açıb oxuyun və icazəniz varsa redaktə edin."}
            </p>
            {companies.length > 0 && (
              <div className="pt-1.5 flex flex-wrap items-center gap-2 text-[10.5px]">
                {activeCompany ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 font-semibold">
                    <Lock className="w-3 h-3" />
                    Yalnız «{activeCompany.name}» ({activeCompany.code}) sənədləri — İzolyasiya aktivdir
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-[#E5E7EB] font-semibold">
                    <Building2 className="w-3 h-3 text-[#DDF32C]" />
                    Holdinq Rejimi · Bütün Şirkətlərin Sənədləri ({companies.length})
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isScoped ? (
            <>
              {canManageFolders && onChangeBinding && (
                <button
                  type="button"
                  onClick={onChangeBinding}
                  className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Folder className="w-3.5 h-3.5 text-[#38BDF8]" /> Qovluğu Dəyiş
                </button>
              )}
              {onOpenGlobalDrive && (
                <button
                  type="button"
                  onClick={onOpenGlobalDrive}
                  className="bg-white/10 hover:bg-white/20 text-[#DDF32C] px-3 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <HardDrive className="w-3.5 h-3.5" /> UYOL Drive-da Aç
                </button>
              )}
            </>
          ) : (
            <>
              <ErpLinkButton
                target={{ area: "work", tab: "legal_contracts" }}
                className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                Müqavilələr
              </ErpLinkButton>
              <ErpLinkButton
                target={{ area: "work", tab: "telegram_drivers_chat" }}
                className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                Telegram Çatı
              </ErpLinkButton>
            </>
          )}
          {canManageFolders && viewMode === "drive" && (
            <button
              type="button"
              onClick={() => setShowNewFolder(true)}
              className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[#DDF32C]" /> {isScoped ? "Alt-Qovluq" : "Yeni Qovluq"}
            </button>
          )}
          {canUpload && viewMode !== "trash" && (
            <>
              <button
                type="button"
                onClick={() => setShowCreateText(true)}
                className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5 text-[#DDF32C]" /> Yeni Sənəd Yaz
              </button>
              <button
                type="button"
                onClick={() => setShowUpload(true)}
                className="uyol-btn-primary px-4 py-2 text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-4 h-4" /> Fayl Yüklə
              </button>
            </>
          )}
          <button
            type="button"
            onClick={loadAll}
            className="bg-white/10 hover:bg-white/20 text-white p-2 rounded-[10px] cursor-pointer"
            title="Yenilə"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Main Drive Grid: Left Mini-Nav + Right Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Drive Sidebar */}
        <div className="lg:col-span-3 uyol-card p-3 space-y-3 h-fit">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setViewMode("drive");
                setCurrentFolderId(rootId);
              }}
              className={`w-full px-3 py-2 rounded-[9px] text-[12.5px] font-semibold flex items-center gap-2 cursor-pointer ${
                viewMode === "drive" && (currentFolderId || rootId) === rootId
                  ? "bg-[#1E1E1E] text-[#DDF32C]"
                  : "text-[#333333] hover:bg-[#F2F2F7]"
              }`}
            >
              {isScoped ? (
                <>
                  <FolderOpen className="w-4 h-4 shrink-0" />
                  <span className="truncate">{folderMap.get(rootId)?.name || scopedRootFolderName || "Əsas Qovluq"}</span>
                </>
              ) : (
                <>
                  <HardDrive className="w-4 h-4 shrink-0" /> Mənim Drive-ım
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("starred")}
              className={`w-full px-3 py-2 rounded-[9px] text-[12.5px] font-semibold flex items-center gap-2 cursor-pointer ${
                viewMode === "starred" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#333333] hover:bg-[#F2F2F7]"
              }`}
            >
              <Star className="w-4 h-4 shrink-0" /> Ulduzlu Sənədlər
            </button>
            <button
              type="button"
              onClick={() => setViewMode("trash")}
              className={`w-full px-3 py-2 rounded-[9px] text-[12.5px] font-semibold flex items-center gap-2 cursor-pointer ${
                viewMode === "trash" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#333333] hover:bg-[#F2F2F7]"
              }`}
            >
              <Trash2 className="w-4 h-4 shrink-0" /> Zibil Qutusu
            </button>
          </div>

          {visibleSidebarFolders.length > 0 && (
            <div className="pt-2 border-t border-[#ECECF2] space-y-1">
              <div className="px-2 text-[10.5px] font-bold uppercase tracking-wider text-[#666666]">
                {isScoped ? `Alt-Qovluqlar (${visibleSidebarFolders.length})` : `Qovluqlar (${visibleSidebarFolders.length})`}
              </div>
              <div className="space-y-0.5 max-h-[280px] overflow-y-auto">
                {visibleSidebarFolders.map((f) => {
                  const active = viewMode === "drive" && currentFolderId === f.id;
                  const boundList: Array<{ page_key: string; page_label: string }> = f.bound_pages || [];
                  return (
                    <div
                      key={f.id}
                      className={`group flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-[8px] text-[12px] cursor-pointer ${
                        active ? "bg-[#1E1E1E] text-[#DDF32C] font-semibold" : "hover:bg-[#F2F2F7] text-[#333333]"
                      }`}
                      onClick={() => {
                        setViewMode("drive");
                        setCurrentFolderId(f.id);
                      }}
                    >
                      <span className="inline-flex items-center gap-2 truncate min-w-0">
                        <Folder className="w-3.5 h-3.5 shrink-0" style={{ color: active ? "#DDF32C" : f.color || "#555555" }} />
                        <span className="truncate">{f.name}</span>
                        {!isScoped && boundList.length > 0 && (
                          <span
                            title={`Bağlı bölmə: ${boundList.map((b) => b.page_label).join(", ")}`}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-sky-100 text-sky-800 text-[9.5px] font-bold shrink-0"
                          >
                            <Pin className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </span>
                      {canManageFolders && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteFolder(f);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-red-100 text-red-600 cursor-pointer"
                          title="Qovluğu sil"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Main Drive Area */}
        <div className="lg:col-span-9 space-y-3">
          {/* Breadcrumbs + Filters */}
          <div className="uyol-card p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1 text-[12.5px]">
              <button
                type="button"
                onClick={() => {
                  setViewMode("drive");
                  setCurrentFolderId(rootId);
                }}
                className="font-bold text-[#1E1E1E] hover:underline cursor-pointer"
              >
                {viewMode === "trash"
                  ? "Zibil Qutusu"
                  : viewMode === "starred"
                    ? "Ulduzlu Sənədlər"
                    : isScoped
                      ? folderMap.get(rootId)?.name || scopedRootFolderName || "Əsas Qovluq"
                      : "Mənim Drive-ım"}
              </button>
              {viewMode === "drive" &&
                breadcrumbs.map((bf) => (
                  <React.Fragment key={bf.id}>
                    <ChevronRight className="w-3.5 h-3.5 text-[#888888]" />
                    <button
                      type="button"
                      onClick={() => setCurrentFolderId(bf.id)}
                      className="font-semibold text-[#333333] hover:text-[#1E1E1E] hover:underline cursor-pointer"
                    >
                      {bf.name}
                    </button>
                  </React.Fragment>
                ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#777777] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Drive-da axtar..."
                  className="uyol-input pl-8 pr-3 py-1.5 text-[12px] w-48"
                />
              </div>
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="uyol-input px-2.5 py-1.5 text-[12px] bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="uyol-input px-2.5 py-1.5 text-[12px] bg-white"
              >
                <option value="all">Bütün mənbələr</option>
                <option value="drive">UYOL Drive</option>
                <option value="upload">Yüklənmiş</option>
                <option value="telegram">Telegram Çatı</option>
              </select>
            </div>
          </div>

          {/* Subfolders Grid */}
          {childFolders.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {childFolders.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCurrentFolderId(f.id)}
                  className="uyol-card p-3 flex items-center gap-2.5 hover:border-[#1E1E1E] transition-colors text-left cursor-pointer"
                >
                  <div
                    className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${f.color || "#DDF32C"}28` }}
                  >
                    <Folder className="w-5 h-5" style={{ color: f.color === "#DDF32C" ? "#1E1E1E" : f.color }} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-bold text-[#1E1E1E] truncate">{f.name}</div>
                    {!isScoped && Array.isArray(f.bound_pages) && f.bound_pages.length > 0 ? (
                      <div className="text-[10px] font-semibold text-[#0284C7] truncate inline-flex items-center gap-0.5">
                        <Pin className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">{f.bound_pages.map((b: any) => b.page_label).join(", ")}</span>
                      </div>
                    ) : (
                      <div className="text-[10.5px] text-[#666666] truncate">{f.created_by_name}</div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Documents List */}
          <div className="uyol-card overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="bg-[#1E1E1E] text-[#F2F2F2]">
                <tr>
                  <th className="px-3.5 py-2.5">Sənəd (Açmaq üçün klikləyin)</th>
                  <th className="px-3.5 py-2.5">Kateqoriya</th>
                  <th className="px-3.5 py-2.5">Cədvəl Linkləri</th>
                  <th className="px-3.5 py-2.5">Həcm / Ver.</th>
                  <th className="px-3.5 py-2.5 text-right">Əməliyyatlar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECECF2]">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-[#666666]">
                      UYOL Drive yüklənir...
                    </td>
                  </tr>
                ) : docs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-[#666666]">
                      {viewMode === "trash"
                        ? "Zibil qutusu boşdur."
                        : "Bu qovluqda hələ sənəd yoxdur. Yuxarıdan «Fayl Yüklə» və ya «Yeni Sənəd Yaz» basın."}
                    </td>
                  </tr>
                ) : (
                  docs.map((doc) => {
                    const FIcon = fileIcon(doc.filename, doc.content_type);
                    const dlUrl = resolveDocumentMediaUrl(doc.download_url);
                    return (
                      <tr key={doc.id} className="hover:bg-[#F7F7FB]">
                        <td className="px-3.5 py-2.5">
                          <div className="flex items-start gap-2">
                            {viewMode !== "trash" && canEdit && (
                              <button
                                type="button"
                                onClick={() => handleToggleStar(doc)}
                                className="mt-0.5 cursor-pointer"
                                title={doc.is_starred ? "Ulduzu çıxar" : "Ulduzla"}
                              >
                                <Star
                                  className={`w-3.5 h-3.5 ${
                                    doc.is_starred ? "fill-amber-400 text-amber-500" : "text-[#CCCCCC] hover:text-amber-400"
                                  }`}
                                />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={!canRead}
                              onClick={() => openInBrowser(doc, false)}
                              className="flex items-start gap-2 text-left min-w-0 cursor-pointer disabled:cursor-default group"
                              title={canRead ? "Endirmədən birbaşa Drive içində aç" : "Oxuma icazəsi yoxdur"}
                            >
                              <FIcon className="w-4 h-4 text-[#1E1E1E] shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <div className="font-semibold text-[#1E1E1E] group-hover:underline truncate max-w-[260px] flex items-center gap-1.5">
                                  <span className="truncate">{doc.filename}</span>
                                  {companies.length > 1 && !activeCompany && doc.company_id && (() => {
                                    const ent = getCompanyById(doc.company_id);
                                    if (!ent) return null;
                                    return (
                                      <span
                                        className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[9px] font-bold border shrink-0"
                                        style={{
                                          borderColor: `${ent.color}55`,
                                          backgroundColor: `${ent.color}18`,
                                          color: "#1E1E1E",
                                        }}
                                        title={ent.name}
                                      >
                                        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: ent.color }} />
                                        {ent.code}
                                      </span>
                                    );
                                  })()}
                                </div>
                                {doc.description && (
                                  <div className="text-[11px] text-[#666666] truncate max-w-[260px]">
                                    {doc.description}
                                  </div>
                                )}
                                <div className="text-[10px] text-[#888888]">
                                  {doc.uploaded_by_name} · {String(doc.created_at || "").slice(0, 16).replace("T", " ")}
                                </div>
                              </div>
                            </button>
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span className="px-2 py-0.5 rounded bg-[#EFEFF6] text-[#333333] text-[10.5px] font-semibold">
                            {CATEGORIES.find((c) => c.id === doc.category)?.label || doc.category}
                          </span>
                          {doc.source === "telegram" && (
                            <span className="ml-1 px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-bold">
                              TG
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5">
                          {(doc.links || []).length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {doc.links.map((lk: any) =>
                                canNavigateTo({ area: "tables", tab: lk.table_id }) ? (
                                  <button
                                    key={lk.id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      navigateTo({ area: "tables", tab: lk.table_id });
                                    }}
                                    className="px-2 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[10px] font-semibold cursor-pointer"
                                    title={`«${lk.table_id}» cədvəlinə keç`}
                                  >
                                    {lk.table_id} #{lk.row_id}
                                  </button>
                                ) : (
                                  <span
                                    key={lk.id}
                                    className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-semibold"
                                  >
                                    {lk.table_id} #{lk.row_id}
                                  </span>
                                )
                              )}
                            </div>
                          ) : (
                            <span className="text-[#999999]">—</span>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-[11px] whitespace-nowrap">
                          {fmtBytes(doc.size_bytes)} · <span className="font-bold">v{doc.version || 1}</span>
                        </td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {viewMode === "trash" ? (
                              <>
                                {canRestore && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleRestore(doc)}
                                      className="uyol-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <RotateCcw className="w-3 h-3" /> Bərpa Et
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDelete(doc, true)}
                                      className="px-2 py-1 rounded bg-red-600 text-white text-[11px] cursor-pointer"
                                      title="Birdəfəlik sil"
                                    >
                                      Birdəfəlik Sil
                                    </button>
                                  </>
                                )}
                              </>
                            ) : (
                              <>
                                {canRead && (
                                  <button
                                    type="button"
                                    onClick={() => openInBrowser(doc, false)}
                                    className="uyol-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                    title="Endirmədən daxildə aç və oxu"
                                  >
                                    <Eye className="w-3 h-3" /> Aç
                                  </button>
                                )}
                                {canEdit && canRead && (
                                  <button
                                    type="button"
                                    onClick={() => openInBrowser(doc, true)}
                                    className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                    title="Adını, mətnini, qovluğunu və ya versiyasını dəyiş"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                  </button>
                                )}
                                {canDownload && (
                                  <a
                                    href={dlUrl}
                                    download={doc.filename}
                                    className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1"
                                    title="Kompüterə endir"
                                  >
                                    <Download className="w-3 h-3" />
                                  </a>
                                )}
                                {canShare && (
                                  <button
                                    type="button"
                                    onClick={() => copyLink(doc)}
                                    className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                    title="Daimi linki kopyala"
                                  >
                                    {copiedId === doc.id ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
                                  </button>
                                )}
                                {canLinkTables && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLinkDoc(doc);
                                      setLkLabel(doc.filename);
                                    }}
                                    className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                    title="ERP cədvəlinə link kimi bağla"
                                  >
                                    <Database className="w-3 h-3" />
                                  </button>
                                )}
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(doc, false)}
                                    className="p-1.5 rounded bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer"
                                    title="Zibil qutusuna at"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* FULL GOOGLE DRIVE-STYLE IN-BROWSER VIEWER & EDITOR MODAL */}
      {viewerDoc && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-5">
          <div className="bg-[#FCFCFC] rounded-[16px] border border-[#2C2C34] w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            {/* Viewer Header */}
            <div className="px-5 py-3.5 bg-[#1E1E1E] text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="text-[14.5px] font-bold truncate flex items-center gap-2">
                  <Eye className="w-4 h-4 text-[#DDF32C] shrink-0" />
                  <span className="truncate">{viewerDoc.filename}</span>
                  <span className="px-2 py-0.5 rounded bg-white/10 text-[#DDF32C] text-[10.5px] font-mono">
                    v{viewerDoc.version || 1}
                  </span>
                </div>
                <div className="text-[11px] text-[#B8B8C4]">
                  {fmtBytes(viewerDoc.size_bytes)} · {viewerDoc.content_type} · {viewerDoc.uploaded_by_name}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => setViewerEditing((v) => !v)}
                      className={`px-3 py-1.5 rounded-[9px] text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                        viewerEditing ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-white/10 hover:bg-white/20 text-white"
                      }`}
                    >
                      <Edit3 className="w-3.5 h-3.5" /> {viewerEditing ? "Oxuma Rejimi" : "Dəyiş / Redaktə"}
                    </button>
                    <input
                      ref={replaceFileInputRef}
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleReplaceFileVersion(f);
                        e.target.value = "";
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => replaceFileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-[9px] bg-white/10 hover:bg-white/20 text-white text-[11.5px] inline-flex items-center gap-1 cursor-pointer"
                      title="Bu sənədin yerinə yeni fayl versiyası yüklə (linklər qorunur)"
                    >
                      <Upload className="w-3.5 h-3.5" /> Yeni Versiya
                    </button>
                  </>
                )}
                {canDownload && (
                  <a
                    href={resolveDocumentMediaUrl(viewerDoc.download_url)}
                    download={viewerDoc.filename}
                    className="px-3 py-1.5 rounded-[9px] bg-[#DDF32C] text-[#1E1E1E] text-[11.5px] font-bold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> Endir
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setViewerDoc(null)}
                  className="p-1.5 rounded-[9px] bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Edit Metadata / Inline Content Bar */}
            {viewerEditing && canEdit && (
              <div className="px-5 py-3 bg-[#F4F4FA] border-b border-[#E2E2EC] space-y-2.5 text-[12px] shrink-0">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    value={editFilename}
                    onChange={(e) => setEditFilename(e.target.value)}
                    placeholder="Fayl adı"
                    className="uyol-input px-2.5 py-1.5 bg-white font-semibold"
                  />
                  <select
                    value={editFolderId}
                    onChange={(e) => setEditFolderId(e.target.value)}
                    className="uyol-input px-2.5 py-1.5 bg-white"
                  >
                    <option value={isScoped ? rootId : ""}>
                      {isScoped
                        ? `${folderMap.get(rootId)?.name || scopedRootFolderName || "Əsas Qovluq"} (Ana)`
                        : "Mənim Drive-ım (Ana qovluq)"}
                    </option>
                    {visibleSidebarFolders.map((f) => (
                      <option key={f.id} value={f.id}>
                        📁 {f.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={editCat}
                    onChange={(e) => setEditCat(e.target.value)}
                    className="uyol-input px-2.5 py-1.5 bg-white"
                  >
                    {CATEGORIES.filter((c) => c.id !== "all").map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Açıqlama / qeyd"
                    className="uyol-input px-2.5 py-1.5 bg-white"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setViewerEditing(false)}
                    className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] cursor-pointer"
                  >
                    Ləğv et
                  </button>
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={handleSaveViewerEdits}
                    className="uyol-btn-primary px-4 py-1.5 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" /> {savingEdit ? "Saxlanır..." : "Dəyişiklikləri Saxla"}
                  </button>
                </div>
              </div>
            )}

            {/* Viewer Content Canvas */}
            <div className="flex-1 overflow-auto bg-[#F0F0F5] p-4">
              {viewerLoading ? (
                <div className="h-[55vh] flex items-center justify-center text-[13.5px] text-[#555555]">
                  Sənəd açılır...
                </div>
              ) : !viewerPayload ? (
                <div className="h-[40vh] flex items-center justify-center text-[13px] text-[#666666]">
                  Önizləmə əlçatan deyil.
                </div>
              ) : viewerPayload.mode === "pdf" ? (
                <iframe
                  title={viewerDoc.filename}
                  src={resolveDocumentMediaUrl(viewerPayload.preview_url)}
                  className="w-full h-[72vh] rounded-[10px] border border-[#DCDCE6] bg-white"
                />
              ) : viewerPayload.mode === "image" ? (
                <div className="space-y-3 flex flex-col items-center">
                  <div className="inline-flex items-center gap-1.5 bg-[#1E1E1E] text-white px-3 py-1.5 rounded-full text-[11.5px]">
                    <button
                      type="button"
                      onClick={() => setImgZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
                      className="p-1 hover:text-[#DDF32C] cursor-pointer"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono">{Math.round(imgZoom * 100)}%</span>
                    <button
                      type="button"
                      onClick={() => setImgZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}
                      className="p-1 hover:text-[#DDF32C] cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="overflow-auto max-h-[66vh] w-full flex justify-center">
                    <img
                      src={resolveDocumentMediaUrl(viewerPayload.preview_url)}
                      alt={viewerDoc.filename}
                      style={{ transform: `scale(${imgZoom})`, transformOrigin: "top center" }}
                      className="rounded-[10px] shadow-md max-w-full transition-transform"
                    />
                  </div>
                </div>
              ) : viewerPayload.mode === "audio" ? (
                <div className="h-[35vh] flex flex-col items-center justify-center gap-3">
                  <Music className="w-12 h-12 text-[#1E1E1E]" />
                  <audio
                    controls
                    src={resolveDocumentMediaUrl(viewerPayload.preview_url)}
                    className="w-full max-w-md"
                  />
                </div>
              ) : viewerPayload.mode === "video" ? (
                <div className="flex justify-center">
                  <video
                    controls
                    src={resolveDocumentMediaUrl(viewerPayload.preview_url)}
                    className="max-h-[70vh] rounded-[10px] bg-black"
                  />
                </div>
              ) : viewerPayload.mode === "text" || (viewerPayload.mode === "csv" && viewerEditing) ? (
                viewerEditing && canEdit ? (
                  <textarea
                    value={editTextContent}
                    onChange={(e) => setEditTextContent(e.target.value)}
                    rows={22}
                    className="w-full p-4 rounded-[10px] border border-[#D4D4E0] bg-white font-mono text-[12.5px] text-[#1E1E1E] focus:outline-none focus:border-[#1E1E1E]"
                  />
                ) : (
                  <pre className="p-5 rounded-[10px] border border-[#E2E2EC] bg-white whitespace-pre-wrap font-mono text-[12.5px] text-[#1E1E1E] leading-relaxed min-h-[45vh]">
                    {viewerPayload.text || "(Boş sənəd)"}
                  </pre>
                )
              ) : viewerPayload.mode === "csv" ? (
                <div className="bg-white rounded-[10px] border border-[#E2E2EC] overflow-auto max-h-[68vh]">
                  <table className="w-full text-left border-collapse text-[12px]">
                    <thead className="bg-[#1E1E1E] text-[#DDF32C]">
                      <tr>
                        {(viewerPayload.headers || []).map((h: string, i: number) => (
                          <th key={i} className="px-3 py-2 font-semibold whitespace-nowrap">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECECF2]">
                      {(viewerPayload.rows || []).map((r: string[], rIdx: number) => (
                        <tr key={rIdx} className="hover:bg-[#F7F7FB]">
                          {r.map((cell, cIdx) => (
                            <td key={cIdx} className="px-3 py-2 whitespace-nowrap">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : viewerPayload.mode === "docx" ? (
                <div className="bg-white rounded-[10px] border border-[#E2E2EC] p-6 max-w-3xl mx-auto space-y-3 text-[13.5px] leading-relaxed text-[#222222]">
                  {(viewerPayload.paragraphs || []).map((p: string, i: number) => (
                    <p key={i}>{p}</p>
                  ))}
                  {(viewerPayload.tables || []).map((tbl: string[][], tIdx: number) => (
                    <div key={tIdx} className="overflow-x-auto pt-2">
                      <table className="w-full border border-[#DCDCE6] text-[12px]">
                        <tbody>
                          {tbl.map((row, rIdx) => (
                            <tr key={rIdx} className="border-b border-[#E6E6EF]">
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="px-2.5 py-1.5 border-r border-[#E6E6EF]">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                  {(viewerPayload.paragraphs || []).length === 0 && (viewerPayload.tables || []).length === 0 && (
                    <div className="text-[#777777] text-center py-8">Word sənədində mətn tapılmadı.</div>
                  )}
                </div>
              ) : viewerPayload.mode === "xlsx" ? (
                <div className="space-y-4">
                  {(viewerPayload.sheets || []).map((sh: any, sIdx: number) => (
                    <div key={sIdx} className="bg-white rounded-[10px] border border-[#E2E2EC] overflow-auto">
                      <div className="px-3.5 py-2 bg-[#1E1E1E] text-[#DDF32C] text-[12px] font-bold">
                        {sh.name}
                      </div>
                      <table className="w-full text-left border-collapse text-[12px]">
                        <tbody className="divide-y divide-[#ECECF2]">
                          {(sh.rows || []).map((r: string[], rIdx: number) => (
                            <tr key={rIdx} className={rIdx === 0 ? "bg-[#F5F5FA] font-semibold" : ""}>
                              {r.map((cell, cIdx) => (
                                <td key={cIdx} className="px-3 py-1.5 border-r border-[#F0F0F5] whitespace-nowrap">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="h-[40vh] flex flex-col items-center justify-center gap-3 text-center text-[#555555]">
                  <FileText className="w-12 h-12 text-[#999999]" />
                  <div className="text-[13.5px] font-semibold">
                    Bu fayl növü ({viewerDoc.content_type}) üçün birbaşa brauzer oxuyucusu yoxdur.
                  </div>
                  {canDownload ? (
                    <a
                      href={resolveDocumentMediaUrl(viewerDoc.download_url)}
                      download={viewerDoc.filename}
                      className="uyol-btn-primary px-4 py-2 text-[12.5px] font-semibold inline-flex items-center gap-1.5"
                    >
                      <Download className="w-4 h-4" /> Kompüterə Endir
                    </a>
                  ) : (
                    <div className="text-[12px] text-amber-800">
                      Endirmə icazəniz («documents.vault.download») bağlıdır.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* NEW FOLDER MODAL */}
      {showNewFolder && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreateFolder} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-sm overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1E1E1E] text-white flex items-center justify-between">
              <div className="text-[14px] font-semibold">Yeni Qovluq Yarat</div>
              <button type="button" onClick={() => setShowNewFolder(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <input
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Qovluq adı (məs: 2026 Müqavilələr) *"
                required
                className="uyol-input w-full px-3 py-2"
              />
              <div className="flex items-center gap-2">
                <span className="text-[11.5px] text-[#555555]">Rəng:</span>
                {FOLDER_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewFolderColor(c)}
                    style={{ backgroundColor: c }}
                    className={`w-5 h-5 rounded-full cursor-pointer ${
                      newFolderColor === c ? "ring-2 ring-[#1E1E1E] scale-110" : ""
                    }`}
                  />
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowNewFolder(false)} className="uyol-btn-secondary px-3 py-1.5 cursor-pointer">
                  Ləğv et
                </button>
                <button type="submit" className="uyol-btn-primary px-4 py-1.5 font-semibold cursor-pointer">
                  Yarat
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* CREATE NEW TEXT/CSV DOCUMENT DIRECTLY INSIDE DRIVE */}
      {showCreateText && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreateTextDoc} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1E1E1E] text-white flex items-center justify-between">
              <div className="text-[14px] font-semibold">UYOL Drive İçində Yeni Sənəd Yaz</div>
              <button type="button" onClick={() => setShowCreateText(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  value={txtFilename}
                  onChange={(e) => setTxtFilename(e.target.value)}
                  placeholder="Fayl adı (məs: protokol.txt, siyahı.csv) *"
                  required
                  className="uyol-input px-3 py-2 font-mono"
                />
                <select value={txtCat} onChange={(e) => setTxtCat(e.target.value)} className="uyol-input px-3 py-2 bg-white">
                  {CATEGORIES.filter((c) => c.id !== "all").map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                value={txtContent}
                onChange={(e) => setTxtContent(e.target.value)}
                rows={12}
                placeholder="Sənədin mətnini bura yazın..."
                className="uyol-input w-full p-3 font-mono text-[12.5px]"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowCreateText(false)} className="uyol-btn-secondary px-4 py-2 cursor-pointer">
                  Ləğv et
                </button>
                <button type="submit" className="uyol-btn-primary px-5 py-2 font-semibold cursor-pointer">
                  Drive-da Saxla
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* UPLOAD FILE MODAL */}
      {showUpload && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleUpload} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1E1E1E] text-white flex items-center justify-between">
              <div className="text-[14px] font-semibold">UYOL Drive-a Fayl Yüklə</div>
              <button type="button" onClick={() => setShowUpload(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <input
                type="file"
                required
                onChange={(e) => setUpFile(e.target.files?.[0] || null)}
                className="uyol-input w-full px-3 py-2 bg-white"
              />
              <select value={upCat} onChange={(e) => setUpCat(e.target.value)} className="uyol-input w-full px-3 py-2 bg-white">
                {CATEGORIES.filter((c) => c.id !== "all").map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                value={upDesc}
                onChange={(e) => setUpDesc(e.target.value)}
                placeholder="Təsvir / Qeyd"
                className="uyol-input w-full px-3 py-2"
              />
              {canLinkTables && (
                <div className="p-3 rounded-[10px] bg-[#F4F4F9] space-y-2">
                  <div className="text-[11px] font-semibold text-[#555555]">
                    Opsional: Eyni anda DB cədvəlinə link kimi bağla
                  </div>
                  <select
                    value={upTableId}
                    onChange={(e) => setUpTableId(e.target.value)}
                    className="uyol-input w-full px-2.5 py-1.5 bg-white text-[12px]"
                  >
                    <option value="">— Bağlama —</option>
                    {TABLE_OPTIONS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  {upTableId && (
                    <input
                      value={upRowId}
                      onChange={(e) => setUpRowId(e.target.value)}
                      placeholder="Sətir ID / № (məs: R-104)"
                      className="uyol-input w-full px-2.5 py-1.5 bg-white text-[12px]"
                    />
                  )}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowUpload(false)} className="uyol-btn-secondary px-4 py-2 cursor-pointer">
                  Ləğv et
                </button>
                <button
                  type="submit"
                  disabled={uploading || !upFile}
                  className="uyol-btn-primary px-4 py-2 font-semibold cursor-pointer disabled:opacity-50"
                >
                  {uploading ? "Yüklənir..." : "Yüklə"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* LINK TO TABLE MODAL */}
      {linkDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleCreateLink} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1E1E1E] text-white flex items-center justify-between">
              <div className="text-[14px] font-semibold">Sənədi DB Cədvəlinə Link Kimi Bağla</div>
              <button type="button" onClick={() => setLinkDoc(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <div className="p-2.5 rounded-[8px] bg-[#F2F2F7] text-[12px] font-semibold">{linkDoc.filename}</div>
              <select
                value={lkTableId}
                onChange={(e) => setLkTableId(e.target.value)}
                className="uyol-input w-full px-3 py-2 bg-white"
              >
                {TABLE_OPTIONS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <input
                value={lkRowId}
                onChange={(e) => setLkRowId(e.target.value)}
                placeholder="Sətir ID / № (məs: T-101) *"
                required
                className="uyol-input w-full px-3 py-2"
              />
              <input
                value={lkLabel}
                onChange={(e) => setLkLabel(e.target.value)}
                placeholder="Link adı"
                className="uyol-input w-full px-3 py-2"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setLinkDoc(null)} className="uyol-btn-secondary px-4 py-2 cursor-pointer">
                  Ləğv et
                </button>
                <button type="submit" className="uyol-btn-primary px-4 py-2 font-semibold inline-flex items-center gap-1 cursor-pointer">
                  <Plus className="w-3.5 h-3.5" /> Bağla
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
