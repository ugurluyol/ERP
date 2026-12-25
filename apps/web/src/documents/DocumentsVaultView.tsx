"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Copy,
  Database,
  Download,
  FileText,
  FolderArchive,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { apiFetch, resolveDocumentMediaUrl } from "@/lib/api";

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

function fmtBytes(n: number) {
  if (!n) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentsVaultView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [docs, setDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [catFilter, setCatFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Upload modal
  const [showUpload, setShowUpload] = useState(false);
  const [upFile, setUpFile] = useState<File | null>(null);
  const [upCat, setUpCat] = useState("general");
  const [upDesc, setUpDesc] = useState("");
  const [upTableId, setUpTableId] = useState("");
  const [upRowId, setUpRowId] = useState("");
  const [uploading, setUploading] = useState(false);

  // Link modal
  const [linkDoc, setLinkDoc] = useState<any | null>(null);
  const [lkTableId, setLkTableId] = useState("trips");
  const [lkRowId, setLkRowId] = useState("");
  const [lkLabel, setLkLabel] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (catFilter !== "all") qs.set("category", catFilter);
      if (sourceFilter !== "all") qs.set("source", sourceFilter);
      if (search.trim()) qs.set("search", search.trim());
      const res = await apiFetch<any>(`/api/v1/documents?${qs.toString()}`);
      setDocs(res.documents || []);
    } catch (err: any) {
      onNotify(`Sənədlər yüklənmədi: ${err?.message}`);
    } finally {
      setLoading(false);
    }
  }, [catFilter, sourceFilter, search, onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upFile) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", upFile);
      fd.append("category", upCat);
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
      await load();
      onNotify("Sənəd 12-documents bazasına yükləndi ✓");
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    } finally {
      setUploading(false);
    }
  };

  const handleAddLink = async (e: React.FormEvent) => {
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
      await load();
      onNotify("Sənəd linki cədvələ əlavə edildi ✓");
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  const handleDeleteDoc = async (doc: any) => {
    if (!window.confirm(`«${doc.filename}» sənədini bazadan silmək istəyirsiniz?`)) return;
    try {
      await apiFetch(`/api/v1/documents/${doc.id}`, { method: "DELETE" });
      await load();
      onNotify("Sənəd silindi.");
    } catch (err: any) {
      onNotify(`Xəta: ${err?.message}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-[14px] bg-[#1E1E1E] text-white p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-[12px] bg-[#DDF32C] text-[#1E1E1E] flex items-center justify-center shrink-0">
            <FolderArchive className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#DDF32C]">
              SERVİS 12 · MƏRKƏZİ SƏNƏDLƏR BAZASI (FILE VAULT)
            </div>
            <h2 className="text-[19px] font-semibold">Şirkət Sənədləri &amp; Telegram Faylları ({docs.length})</h2>
            <p className="text-[12px] text-[#B8B8B8]">
              Bütün fayllar bu müstəqil bazada saxlanılır; ERP database cədvəllərində yalnız bura gedən təhlükəsiz linklər yer alır.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            className="px-3 py-2 rounded-[10px] border border-white/20 text-white text-[12px] inline-flex items-center gap-1.5 cursor-pointer hover:bg-white/10"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Yenilə
          </button>
          <button
            type="button"
            onClick={() => setShowUpload(true)}
            className="uyol-btn-primary px-4 py-2 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" /> Yeni Sənəd Yüklə
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="uyol-card p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCatFilter(c.id)}
              className={`px-2.5 py-1 text-[11.5px] cursor-pointer ${catFilter === c.id ? "uyol-chip-active" : "uyol-chip"}`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="uyol-input px-2.5 py-1.5 text-[11.5px]"
          >
            <option value="all">Bütün Mənbələr</option>
            <option value="telegram">Telegram Sürücülər</option>
            <option value="upload">Birbaşa Yükləmə</option>
          </select>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Fayl, sürücü, təsvir axtar..."
              className="uyol-input pl-8 pr-3 py-1.5 text-[12px] w-56"
            />
          </div>
        </div>
      </div>

      {/* Documents Table */}
      <div className="uyol-card overflow-x-auto">
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-4 py-2.5">Fayl / Təsvir</th>
              <th className="px-4 py-2.5">Kateqoriya &amp; Mənbə</th>
              <th className="px-4 py-2.5">Yükləyən</th>
              <th className="px-4 py-2.5">Bağlı Cədvəllər (Linklər)</th>
              <th className="px-4 py-2.5">Həcm / Tarix</th>
              <th className="px-4 py-2.5 text-right">Əməliyyat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ECECF2]">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#666666]">
                  Sənədlər yüklənir...
                </td>
              </tr>
            ) : docs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#666666]">
                  Sənəd tapılmadı.
                </td>
              </tr>
            ) : (
              docs.map((d) => {
                const dlUrl = resolveDocumentMediaUrl(d.download_url);
                const prevUrl = resolveDocumentMediaUrl(d.preview_url);
                return (
                  <tr key={d.id} className="hover:bg-[#F7F7FB]">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#1E1E1E] flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-[#555555] shrink-0" />
                        <a href={prevUrl} target="_blank" rel="noreferrer" className="hover:underline">
                          {d.filename}
                        </a>
                      </div>
                      {d.description && <div className="text-[11px] text-[#666666] mt-0.5">{d.description}</div>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-bold uppercase">
                        {d.category}
                      </span>
                      <div className="text-[10.5px] text-[#666666] mt-0.5">
                        {d.source === "telegram" ? "Telegram" : "ERP"} {d.source_ref ? `· ${d.source_ref}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium">{d.uploaded_by_name}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1">
                        {(d.links || []).map((lk: any) => (
                          <span
                            key={lk.id}
                            className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 text-[10.5px] font-semibold"
                          >
                            {lk.table_id} #{lk.row_id}
                          </span>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            setLinkDoc(d);
                            setLkTableId("trips");
                            setLkRowId("");
                            setLkLabel(d.filename);
                          }}
                          className="px-2 py-0.5 rounded-full bg-[#F2F2F7] hover:bg-[#DDF32C] text-[#1E1E1E] text-[10.5px] font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" /> Cədvələ bağla
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-[11px] text-[#555555]">
                      <div>{fmtBytes(d.size_bytes)}</div>
                      <div className="font-mono text-[10px]">
                        {d.created_at ? new Date(d.created_at).toLocaleString("az-AZ") : "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <a
                          href={dlUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 rounded bg-[#F2F2F7] hover:bg-[#DDF32C] text-[#1E1E1E]"
                          title="Yüklə"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(d.public_link || d.download_url);
                            setCopiedId(d.id);
                            setTimeout(() => setCopiedId(null), 1800);
                          }}
                          className="p-1.5 rounded bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[#1E1E1E] cursor-pointer"
                          title="Daimi sənəd linkini kopyala"
                        >
                          {copiedId === d.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDoc(d)}
                          className="p-1.5 rounded bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer"
                          title="Sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Upload Modal */}
      {showUpload && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleUpload}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Sənədlər Bazasına Fayl Yüklə</h4>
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
              <select value={upCat} onChange={(e) => setUpCat(e.target.value)} className="uyol-input w-full px-3 py-2">
                {CATEGORIES.filter((c) => c.id !== "all").map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                value={upDesc}
                onChange={(e) => setUpDesc(e.target.value)}
                placeholder="Qısa təsvir..."
                className="uyol-input w-full px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <select value={upTableId} onChange={(e) => setUpTableId(e.target.value)} className="uyol-input px-2.5 py-2">
                  <option value="">Cədvələ bağla (istəyə bağlı)</option>
                  {TABLE_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <input
                  value={upRowId}
                  onChange={(e) => setUpRowId(e.target.value)}
                  placeholder="Sətir ID (məs: R-101)"
                  className="uyol-input px-2.5 py-2 font-mono"
                  disabled={!upTableId}
                />
              </div>
              <button
                type="submit"
                disabled={uploading || !upFile}
                className="uyol-btn-primary w-full py-2.5 font-semibold cursor-pointer disabled:opacity-50"
              >
                {uploading ? "Yüklənir..." : "Yüklə"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Link Document to Table Modal */}
      {linkDoc && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddLink}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between">
              <h4 className="text-[14px] font-semibold inline-flex items-center gap-1.5">
                <Database className="w-4 h-4 text-[#DDF32C]" /> Sənədi Cədvələ Bağla
              </h4>
              <button type="button" onClick={() => setLinkDoc(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-[12.5px]">
              <div className="text-[11.5px] text-[#555555]">
                Fayl: <b>{linkDoc.filename}</b>
              </div>
              <select value={lkTableId} onChange={(e) => setLkTableId(e.target.value)} className="uyol-input w-full px-3 py-2">
                {TABLE_OPTIONS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <input
                value={lkRowId}
                onChange={(e) => setLkRowId(e.target.value)}
                placeholder="Sətir ID / Reys № *"
                className="uyol-input w-full px-3 py-2 font-mono"
                required
              />
              <input
                value={lkLabel}
                onChange={(e) => setLkLabel(e.target.value)}
                placeholder="Link etiketi"
                className="uyol-input w-full px-3 py-2"
              />
              <button type="submit" className="uyol-btn-primary w-full py-2.5 font-semibold cursor-pointer">
                Linki Bağla
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
