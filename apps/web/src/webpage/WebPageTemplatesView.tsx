"use client";

import React, { useMemo, useState } from "react";
import {
  Download,
  ExternalLink,
  Eye,
  LayoutDashboard,
  LayoutTemplate,
  Pencil,
  Plus,
  Rocket,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { downloadApiFile } from "@/lib/api";
import { WebPageRenderer } from "./WebPageRenderer";

interface WebPageTemplatesViewProps {
  templates: any[];
  sites: any[];
  onCreateFromTemplate: (templateKey: string, title: string, slug: string) => Promise<void>;
  onOpenBuilder: (siteId: string) => void;
  onOpenDashboard: () => void;
  onOpenAiImport: () => void;
  onTogglePublish: (site: any, nextPub: boolean) => Promise<void>;
  onDeleteSite: (site: any) => Promise<void>;
}

export function WebPageTemplatesView({
  templates,
  sites,
  onCreateFromTemplate,
  onOpenBuilder,
  onOpenDashboard,
  onOpenAiImport,
  onTogglePublish,
  onDeleteSite,
}: WebPageTemplatesViewProps) {
  const [catFilter, setCatFilter] = useState("Hamısı");
  const [previewTpl, setPreviewTpl] = useState<any | null>(null);
  const [createModalTpl, setCreateModalTpl] = useState<any | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [slugDraft, setSlugDraft] = useState("");
  const [creating, setCreating] = useState(false);

  const categories = useMemo(() => {
    const s = new Set<string>(["Hamısı"]);
    for (const t of templates) {
      if (t.category) s.add(t.category);
    }
    return Array.from(s);
  }, [templates]);

  const filteredTemplates = useMemo(
    () => (catFilter === "Hamısı" ? templates : templates.filter((t) => t.category === catFilter)),
    [templates, catFilter]
  );

  const handleConfirmCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createModalTpl || !titleDraft.trim()) return;
    setCreating(true);
    try {
      await onCreateFromTemplate(createModalTpl.key, titleDraft.trim(), slugDraft.trim());
      setCreateModalTpl(null);
      setTitleDraft("");
      setSlugDraft("");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-7">
      {/* Top Action Header */}
      <div className="rounded-[16px] bg-[#1E1E1E] text-[#F2F2F2] p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#DDF32C] uppercase">
            <LayoutTemplate className="w-3.5 h-3.5" /> VİZUAL ŞABLON QALEREYASI
          </div>
          <h2 className="text-[22px] font-bold text-white">Şablon seçin, sıfırdan qurun və ya dizayn yükləyin</h2>
          <p className="text-[12.5px] text-[#CFCFD8]">
            Hər şablonun real canlı görünüşünü əvvəlcədən incələyin, tam ekran önizləyin və 1 kliklə Dizayn Studiyasında açın.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenAiImport}
            className="px-4 py-2.5 rounded-[10px] bg-white/10 hover:bg-white/20 text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Wand2 className="w-4 h-4 text-[#DDF32C]" /> Şəkil / Figma-dan Yarat
          </button>
          <button
            type="button"
            onClick={() => {
              const blank = templates.find((t) => t.key === "blank_canvas") || { key: "blank_canvas", name: "Boş Kətan" };
              setCreateModalTpl(blank);
              setTitleDraft("");
              setSlugDraft("");
            }}
            className="uyol-btn-primary px-4 py-2.5 text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Sıfırdan Boş Sayt Yarat
          </button>
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-1.5">
        {categories.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCatFilter(c)}
            className={`px-3.5 py-1.5 text-[12px] cursor-pointer transition-colors ${
              catFilter === c ? "uyol-chip-active font-semibold" : "uyol-chip hover:bg-[#F2F2F7]"
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {/* Visual Template Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filteredTemplates.map((tpl) => {
          const isBlank = tpl.key === "blank_canvas" || (tpl.preview_sections || []).length === 0;
          return (
            <div
              key={tpl.key}
              className="uyol-card overflow-hidden flex flex-col justify-between group hover:border-[#1E1E1E]/45 transition-all"
            >
              {/* Real Visual Browser Frame Preview */}
              <div className="relative h-[220px] bg-[#E8E8EE] border-b border-[#E6E6E6] overflow-hidden">
                {/* Browser Top Dots */}
                <div className="h-6 bg-[#1E1E1E] px-3 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-red-400/80" />
                    <span className="w-2 h-2 rounded-full bg-amber-300/80" />
                    <span className="w-2 h-2 rounded-full bg-emerald-400/80" />
                  </div>
                  <span className="text-[9.5px] font-mono text-white/60">{tpl.category}</span>
                </div>

                {isBlank ? (
                  <div className="h-[196px] bg-[#FCFCFC] flex flex-col items-center justify-center gap-2.5 p-6 text-center">
                    <div className="w-12 h-12 rounded-2xl border-2 border-dashed border-[#1E1E1E]/35 flex items-center justify-center text-[#1E1E1E]">
                      <Sparkles className="w-6 h-6" />
                    </div>
                    <div className="text-[13px] font-bold text-[#1E1E1E]">100% Boş Kətan (Sıfırdan Dizayn)</div>
                    <div className="text-[11px] text-[#666666]">
                      Öz bloklarınızı və ya hazır blokları sıfırdan sərbəst şəkildə yerləşdirin
                    </div>
                  </div>
                ) : (
                  <div className="relative h-[196px] overflow-hidden pointer-events-none select-none">
                    <div className="origin-top-left scale-[0.34] w-[294%]">
                      <WebPageRenderer
                        theme={tpl.preview_theme || {}}
                        sections={tpl.preview_sections || []}
                      />
                    </div>
                  </div>
                )}

                {/* Hover Overlay Actions */}
                <div className="absolute inset-x-0 bottom-0 top-6 bg-[#1E1E1E]/65 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2.5 p-4">
                  {!isBlank && (
                    <button
                      type="button"
                      onClick={() => setPreviewTpl(tpl)}
                      className="px-3.5 py-2 rounded-[10px] bg-white text-[#1E1E1E] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#F2F2F7]"
                    >
                      <Eye className="w-3.5 h-3.5" /> Tam Önizləmə
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setCreateModalTpl(tpl);
                      setTitleDraft("");
                      setSlugDraft("");
                    }}
                    className="uyol-btn-primary px-4 py-2 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Bu Şablonla Başla
                  </button>
                </div>
              </div>

              {/* Template Meta & Footer */}
              <div className="p-4 space-y-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[15px] font-bold text-[#1E1E1E]">{tpl.name}</h3>
                    <span className="px-2 py-0.5 rounded-full bg-[#F2F2F7] text-[#333333] text-[10.5px] font-semibold shrink-0">
                      {(tpl.blocks || []).length} blok
                    </span>
                  </div>
                  <p className="text-[12px] text-[#555555] mt-1 leading-relaxed">{tpl.description}</p>
                </div>

                {/* Color Palette Preview Swatches */}
                {tpl.preview_theme && (
                  <div className="flex items-center justify-between pt-2 border-t border-[#EFEFEF]">
                    <div className="flex items-center gap-1.5">
                      {[
                        tpl.preview_theme.primary_color,
                        tpl.preview_theme.accent_color,
                        tpl.preview_theme.bg_color,
                        tpl.preview_theme.surface_color,
                      ]
                        .filter(Boolean)
                        .map((hex, i) => (
                          <span
                            key={i}
                            className="w-4 h-4 rounded-full border border-black/15"
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCreateModalTpl(tpl);
                        setTitleDraft("");
                        setSlugDraft("");
                      }}
                      className="text-[12px] font-bold text-[#1E1E1E] hover:underline cursor-pointer"
                    >
                      Seç və başla →
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Existing Created Pages Section */}
      {sites.length > 0 && (
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[16px] font-bold text-[#1E1E1E]">Hazırladığım Səhifələr ({sites.length})</h3>
            <button
              type="button"
              onClick={onOpenDashboard}
              className="uyol-btn-secondary px-3 py-1.5 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LayoutDashboard className="w-3.5 h-3.5" /> Dashboard-a bax
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {sites.map((site) => (
              <div key={site.id} className="uyol-card overflow-hidden flex flex-col justify-between">
                <div className="relative h-[160px] bg-[#F2F2F7] border-b border-[#E6E6E6] overflow-hidden pointer-events-none">
                  <div className="origin-top-left scale-[0.32] w-[312%]">
                    <WebPageRenderer theme={site.theme || {}} sections={(site.sections || []).slice(0, 3)} />
                  </div>
                  <span
                    className={`absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                      site.status === "published" ? "bg-emerald-600 text-white" : "bg-[#1E1E1E] text-[#DDF32C]"
                    }`}
                  >
                    {site.status === "published" ? "Canlı" : "Qaralama"}
                  </span>
                </div>

                <div className="p-4 space-y-3">
                  <div>
                    <div className="font-bold text-[15px] text-[#1E1E1E]">{site.title}</div>
                    <div className="text-[11.5px] font-mono text-[#555555]">{site.public_path}</div>
                    <div className="text-[11px] text-[#666666] mt-1">
                      Baxış: <b>{site.views_count || 0}</b> · Müraciət: <b>{site.leads_count || 0}</b> · Blok:{" "}
                      <b>{(site.sections || []).length}</b>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#EFEFEF]">
                    <button
                      type="button"
                      onClick={() => onOpenBuilder(site.id)}
                      className="uyol-btn-primary flex-1 py-1.5 px-2.5 text-[11.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" /> Redaktə
                    </button>
                    <button
                      type="button"
                      onClick={() => onTogglePublish(site, site.status !== "published")}
                      className="uyol-btn-dark py-1.5 px-2.5 text-[11.5px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Rocket className="w-3 h-3 text-[#DDF32C]" /> {site.status === "published" ? "Dayandır" : "Dərc et"}
                    </button>
                    {site.status === "published" && (
                      <a
                        href={site.public_path}
                        target="_blank"
                        rel="noreferrer"
                        className="uyol-btn-secondary py-1.5 px-2.5 text-[11.5px] inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => downloadApiFile(`/api/v1/webpage/sites/${site.id}/export-html`)}
                      className="uyol-btn-secondary py-1.5 px-2.5 text-[11.5px] cursor-pointer"
                      title="HTML endir"
                    >
                      <Download className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSite(site)}
                      className="uyol-btn-secondary py-1.5 px-2 text-red-700 text-[11.5px] cursor-pointer"
                      title="Sil"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Fullscreen Visual Template Preview Modal */}
      {previewTpl && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[16px] w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden border border-white/15">
            <div className="px-5 py-3.5 bg-[#1E1E1E] text-white flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[15px]">{previewTpl.name}</div>
                <div className="text-[11px] text-[#CFCFD8]">{previewTpl.description}</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const t = previewTpl;
                    setPreviewTpl(null);
                    setCreateModalTpl(t);
                    setTitleDraft("");
                    setSlugDraft("");
                  }}
                  className="uyol-btn-primary px-4 py-2 text-[12px] font-bold cursor-pointer"
                >
                  Bu Şablonla Başla
                </button>
                <button type="button" onClick={() => setPreviewTpl(null)} className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">
              <WebPageRenderer
                theme={previewTpl.preview_theme || {}}
                sections={previewTpl.full_preview_sections || previewTpl.preview_sections || []}
              />
            </div>
          </div>
        </div>
      )}

      {/* Quick Create Site Modal */}
      {createModalTpl && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmCreate}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between">
              <div>
                <h4 className="text-[14.5px] font-bold">Yeni Landing Page Yaradın</h4>
                <div className="text-[11px] text-[#DDF32C]">Şablon: {createModalTpl.name}</div>
              </div>
              <button type="button" onClick={() => setCreateModalTpl(null)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-[12.5px]">
              <div>
                <label className="block text-[11.5px] font-semibold mb-1">Şirkət / Səhifə Adı *</label>
                <input
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  placeholder="Məs: AzLogistika MMC"
                  className="uyol-input w-full px-3.5 py-2.5"
                  required
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-semibold mb-1">URL Slug (istəyə bağlı)</label>
                <input
                  value={slugDraft}
                  onChange={(e) => setSlugDraft(e.target.value)}
                  placeholder="məs: azlogistika"
                  className="uyol-input w-full px-3.5 py-2 font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={creating}
                className="uyol-btn-primary w-full py-2.5 text-[13px] font-bold cursor-pointer"
              >
                {creating ? "Hazırlanır..." : "Yarat və Dizayn Studiyasını Aç"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
