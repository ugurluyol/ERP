"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Blocks,
  Code2,
  Copy,
  Eye,
  EyeOff,
  History,
  Image as ImageIcon,
  Layers,
  Monitor,
  Palette,
  Plus,
  Rocket,
  Save,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { WebPageRenderer, WebPageSection, WebPageTheme } from "./WebPageRenderer";

interface WebPageDesignStudioProps {
  sites: any[];
  activeSite: any;
  revisions: any[];
  themePresets: any[];
  blockBlueprints: any[];
  themeDraft: WebPageTheme;
  sectionsDraft: WebPageSection[];
  onThemeChange: (next: WebPageTheme) => void;
  onSectionsChange: (next: WebPageSection[]) => void;
  onSelectSite: (siteId: string) => void;
  onCreateBlankSite: () => void;
  onSaveDesign: (saveRevision?: boolean) => Promise<void>;
  onTogglePublish: (site: any, nextPub: boolean) => Promise<void>;
  onRestoreRevision: (revId: string) => Promise<void>;
  onSelectTab: (tab: string) => void;
  onNotify: (msg: string) => void;
  saving: boolean;
}

const CUSTOM_LAYOUTS = [
  { id: "split_right", label: "Şəkil Sağda" },
  { id: "split_left", label: "Şəkil Solda" },
  { id: "centered", label: "Mərkəzlənmiş" },
  { id: "cards_2", label: "2 Sütun Kart" },
  { id: "cards_3", label: "3 Sütun Kart" },
  { id: "banner", label: "Çağırış Zolağı" },
  { id: "html_css", label: "Özəl HTML / CSS" },
];

const FONTS = ["Poppins", "Inter", "Montserrat", "Plus Jakarta Sans", "Roboto"];

export function WebPageDesignStudio({
  sites,
  activeSite,
  revisions,
  themePresets,
  blockBlueprints,
  themeDraft,
  sectionsDraft,
  onThemeChange,
  onSectionsChange,
  onSelectSite,
  onCreateBlankSite,
  onSaveDesign,
  onTogglePublish,
  onRestoreRevision,
  onSelectTab,
  onNotify,
  saving,
}: WebPageDesignStudioProps) {
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [leftTab, setLeftTab] = useState<"layers" | "theme" | "revisions">("layers");
  const [viewport, setViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [showAddBlockModal, setShowAddBlockModal] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [undoStack, setUndoStack] = useState<WebPageSection[][]>([]);

  useEffect(() => {
    if (sectionsDraft.length > 0 && !sectionsDraft.some((s) => s.id === selectedSectionId)) {
      setSelectedSectionId(sectionsDraft[0].id);
    } else if (sectionsDraft.length === 0) {
      setSelectedSectionId(null);
    }
  }, [sectionsDraft, selectedSectionId]);

  const commitSections = useCallback(
    (next: WebPageSection[]) => {
      setUndoStack((prev) => [...prev.slice(-19), sectionsDraft]);
      onSectionsChange(next);
    },
    [sectionsDraft, onSectionsChange]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      onSectionsChange(last);
      return prev.slice(0, -1);
    });
  }, [onSectionsChange]);

  const addBlockByBlueprint = (bp: any) => {
    const newSec: WebPageSection = {
      id: `sec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      type: bp.type,
      visible: true,
      bg_mode: bp.bg_mode || "light",
      data: JSON.parse(JSON.stringify(bp.data || {})),
    };
    commitSections([...sectionsDraft, newSec]);
    setSelectedSectionId(newSec.id);
    setShowAddBlockModal(false);
    onNotify(`«${bp.label}» bloku əlavə edildi.`);
  };

  const addCustomBlockNow = () => {
    const bp = blockBlueprints.find((b) => b.type === "custom_block") || {
      type: "custom_block",
      label: "Özəl Blok",
      bg_mode: "surface",
      data: {
        name: "Özəl Bölmə",
        layout: "split_right",
        badge: "Yeni Bölmə",
        title: "Öz Başlığınızı Yazın",
        subtitle: "İstədiyiniz dizaynı sağ paneldən qurun.",
        body: "",
        image_url: "",
        bg_color: "",
        text_color: "",
        accent_color: "",
        padding_y: "md",
        align: "left",
        buttons: [{ label: "Ətraflı", href: "#contact", style: "primary" }],
        items: [
          { tag: "01", title: "Kart 1", desc: "Açıqlama" },
          { tag: "02", title: "Kart 2", desc: "Açıqlama" },
        ],
        custom_html: "",
      },
    };
    addBlockByBlueprint(bp);
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    const ni = idx + dir;
    if (ni < 0 || ni >= sectionsDraft.length) return;
    const copy = [...sectionsDraft];
    [copy[idx], copy[ni]] = [copy[ni], copy[idx]];
    commitSections(copy);
  };

  const duplicateSection = (id: string) => {
    const idx = sectionsDraft.findIndex((s) => s.id === id);
    if (idx < 0) return;
    const src = sectionsDraft[idx];
    const clone: WebPageSection = {
      ...JSON.parse(JSON.stringify(src)),
      id: `sec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    };
    const copy = [...sectionsDraft];
    copy.splice(idx + 1, 0, clone);
    commitSections(copy);
    setSelectedSectionId(clone.id);
    onNotify("Blok kopyalandı.");
  };

  const toggleSectionVisibility = (id: string) => {
    commitSections(sectionsDraft.map((s) => (s.id === id ? { ...s, visible: s.visible === false } : s)));
  };

  const deleteSection = (id: string) => {
    commitSections(sectionsDraft.filter((s) => s.id !== id));
    if (selectedSectionId === id) setSelectedSectionId(null);
  };

  const selectedSec = sectionsDraft.find((s) => s.id === selectedSectionId) || null;

  const updateSelectedSection = (patch: Partial<WebPageSection>) => {
    if (!selectedSectionId) return;
    onSectionsChange(sectionsDraft.map((s) => (s.id === selectedSectionId ? { ...s, ...patch } : s)));
  };

  const updateSelectedData = (key: string, val: any) => {
    if (!selectedSectionId) return;
    onSectionsChange(
      sectionsDraft.map((s) =>
        s.id === selectedSectionId ? { ...s, data: { ...(s.data || {}), [key]: val } } : s
      )
    );
  };

  const uploadImageForField = async (file: File, onUrl: (url: string) => void) => {
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch<any>("/api/v1/webpage/media/upload", { method: "POST", body: fd });
      onUrl(res.url);
      onNotify("Şəkil yükləndi ✓");
    } catch (err: any) {
      onNotify(err?.message || "Şəkil yüklənmədi");
    } finally {
      setUploadingImg(false);
    }
  };

  // No active site yet
  if (!activeSite) {
    return (
      <div className="uyol-card p-10 max-w-xl mx-auto text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
          <Sparkles className="w-7 h-7" />
        </div>
        <h3 className="text-[19px] font-bold text-[#1E1E1E]">Dizayn Studiyası üçün səhifə seçin</h3>
        <p className="text-[13px] text-[#555555]">
          Mövcud səhifənizi açın, hazır şablondan başlayın və ya sıfırdan tam boş kətan yaradın.
        </p>
        <div className="flex flex-wrap justify-center gap-2.5 pt-2">
          {sites.length > 0 && (
            <button
              type="button"
              onClick={() => onSelectSite(sites[0].id)}
              className="uyol-btn-primary px-4 py-2.5 text-[13px] font-bold cursor-pointer"
            >
              Son Səhifəni Aç ({sites[0].title})
            </button>
          )}
          <button
            type="button"
            onClick={onCreateBlankSite}
            className="uyol-btn-dark px-4 py-2.5 text-[13px] font-semibold cursor-pointer"
          >
            + Sıfırdan Boş Səhifə Yarat
          </button>
          <button
            type="button"
            onClick={() => onSelectTab("sites")}
            className="uyol-btn-secondary px-4 py-2.5 text-[13px] font-semibold cursor-pointer"
          >
            Şablonlara Bax
          </button>
        </div>
      </div>
    );
  }

  const sd = selectedSec?.data || {};

  return (
    <div className="space-y-3">
      {/* Top Visual Studio Toolbar */}
      <div className="uyol-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeSite.id}
            onChange={(e) => onSelectSite(e.target.value)}
            className="uyol-input px-3 py-1.5 text-[12.5px] font-bold"
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} ({s.status === "published" ? "Canlı" : "Qaralama"})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className="uyol-btn-secondary px-2.5 py-1.5 text-[12px] inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
            title="Son dəyişikliyi geri al"
          >
            <Undo2 className="w-3.5 h-3.5" /> Geri al
          </button>

          <div className="flex items-center bg-[#F2F2F7] p-0.5 rounded-[9px] border border-[#E6E6E6]">
            {(
              [
                { id: "desktop", icon: Monitor, title: "Masaüstü" },
                { id: "tablet", icon: Tablet, title: "Planşet" },
                { id: "mobile", icon: Smartphone, title: "Mobil" },
              ] as const
            ).map((v) => {
              const Icon = v.icon;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewport(v.id)}
                  title={v.title}
                  className={`p-1.5 rounded-[7px] cursor-pointer ${
                    viewport === v.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#555555] hover:text-[#1E1E1E]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowAddBlockModal(true)}
            className="uyol-btn-secondary px-3 py-1.5 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[#1E1E1E] hover:text-white"
          >
            <Plus className="w-3.5 h-3.5" /> Blok Əlavə Et
          </button>
          <button
            type="button"
            onClick={addCustomBlockNow}
            className="px-3 py-1.5 rounded-[10px] bg-[#1E1E1E] text-[#DDF32C] text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer hover:opacity-90"
          >
            <Sparkles className="w-3.5 h-3.5" /> + Özəl Blok
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => onSaveDesign(true)}
            className="uyol-btn-secondary px-3 py-1.5 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            title="Tarixçədə bərpa oluna bilən versiya saxla"
          >
            <History className="w-3.5 h-3.5" /> Versiya
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => onSaveDesign(false)}
            className="uyol-btn-primary px-3.5 py-1.5 text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? "Saxlanılır..." : "Yadda Saxla"}
          </button>
          <button
            type="button"
            onClick={() => onTogglePublish(activeSite, activeSite.status !== "published")}
            className="px-3.5 py-1.5 rounded-[10px] bg-emerald-600 hover:bg-emerald-500 text-white text-[12px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Rocket className="w-3.5 h-3.5" /> {activeSite.status === "published" ? "Canlıdır ✓" : "Dərc Et"}
          </button>
        </div>
      </div>

      {/* 3-Column Studio Body */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
        {/* LEFT PANEL (2 cols on xl): Layers, Theme, Revisions */}
        <aside className="xl:col-span-3 uyol-card overflow-hidden flex flex-col max-h-[calc(100vh-165px)]">
          <div className="grid grid-cols-3 border-b border-[#E6E6E6] bg-[#F7F7FA] p-1 gap-1 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setLeftTab("layers")}
              className={`py-1.5 rounded-[8px] inline-flex items-center justify-center gap-1 cursor-pointer ${
                leftTab === "layers" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#444444]"
              }`}
            >
              <Layers className="w-3.5 h-3.5" /> Qatlar ({sectionsDraft.length})
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("theme")}
              className={`py-1.5 rounded-[8px] inline-flex items-center justify-center gap-1 cursor-pointer ${
                leftTab === "theme" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#444444]"
              }`}
            >
              <Palette className="w-3.5 h-3.5" /> Tema
            </button>
            <button
              type="button"
              onClick={() => setLeftTab("revisions")}
              className={`py-1.5 rounded-[8px] inline-flex items-center justify-center gap-1 cursor-pointer ${
                leftTab === "revisions" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#444444]"
              }`}
            >
              <History className="w-3.5 h-3.5" /> Tarixçə
            </button>
          </div>

          <div className="p-3 overflow-y-auto space-y-2 flex-1">
            {leftTab === "layers" && (
              <>
                <div className="grid grid-cols-2 gap-1.5 pb-1">
                  <button
                    type="button"
                    onClick={() => setShowAddBlockModal(true)}
                    className="uyol-btn-primary py-2 text-[11.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Hazır Blok
                  </button>
                  <button
                    type="button"
                    onClick={addCustomBlockNow}
                    className="uyol-btn-dark py-2 text-[11.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#DDF32C]" /> Özəl Blok
                  </button>
                </div>

                {sectionsDraft.length === 0 ? (
                  <div className="p-5 text-center text-[12px] text-[#666666] bg-[#FAFAFC] rounded-[10px] border border-dashed border-[#D8D8E0]">
                    Kətan boşdur. Yuxarıdan blok əlavə edərək sıfırdan qurun!
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {sectionsDraft.map((s, idx) => {
                      const active = selectedSectionId === s.id;
                      const label =
                        s.type === "custom_block"
                          ? s.data?.name || "Özəl Blok"
                          : blockBlueprints.find((b) => b.type === s.type)?.label || s.type;
                      return (
                        <div
                          key={s.id}
                          onClick={() => setSelectedSectionId(s.id)}
                          className={`p-2.5 rounded-[10px] border transition-colors cursor-pointer flex items-center justify-between gap-1.5 ${
                            active
                              ? "bg-[#1E1E1E] text-white border-[#1E1E1E]"
                              : "bg-[#FCFCFC] text-[#1E1E1E] border-[#E6E6E6] hover:border-[#1E1E1E]/40"
                          } ${s.visible === false ? "opacity-50" : ""}`}
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span
                              className={`w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center shrink-0 ${
                                active ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-[#F2F2F7] text-[#333333]"
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="text-[12px] font-semibold truncate">{label}</div>
                              <div className={`text-[10px] truncate ${active ? "text-white/65" : "text-[#666666]"}`}>
                                {s.data?.title || s.data?.headline || s.data?.brand || s.type}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                            <button type="button" onClick={() => moveSection(idx, -1)} disabled={idx === 0} className="p-1 hover:opacity-70 disabled:opacity-25 cursor-pointer">
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button type="button" onClick={() => moveSection(idx, 1)} disabled={idx === sectionsDraft.length - 1} className="p-1 hover:opacity-70 disabled:opacity-25 cursor-pointer">
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button type="button" onClick={() => toggleSectionVisibility(s.id)} className="p-1 hover:opacity-70 cursor-pointer">
                              {s.visible === false ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            </button>
                            <button type="button" onClick={() => deleteSection(s.id)} className="p-1 text-red-400 hover:text-red-300 cursor-pointer">
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {leftTab === "theme" && (
              <div className="space-y-4 text-[12px]">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase text-[#555555]">Hazır Rəng Temaları</div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {themePresets.map((p) => (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => onThemeChange({ ...p })}
                        className="p-2 rounded-[9px] border border-[#E6E6E6] hover:border-[#1E1E1E] flex items-center justify-between text-left cursor-pointer bg-white"
                      >
                        <span className="font-semibold text-[12px]">{p.name}</span>
                        <div className="flex gap-1">
                          {[p.primary_color, p.accent_color, p.bg_color].map((hex, i) => (
                            <span key={i} className="w-4 h-4 rounded-full border border-black/15" style={{ backgroundColor: hex }} />
                          ))}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#E6E6E6]">
                  <div className="text-[11px] font-bold uppercase text-[#555555]">Fərdi Rənglər</div>
                  {(
                    [
                      ["primary_color", "Əsas (Dark)"],
                      ["accent_color", "Aksent (Düymə)"],
                      ["accent_text_color", "Aksent Yazı"],
                      ["bg_color", "Səhifə Fonu"],
                      ["surface_color", "Kart Fonu"],
                      ["text_color", "Əsas Yazı"],
                    ] as const
                  ).map(([k, lbl]) => (
                    <div key={k} className="flex items-center justify-between gap-2">
                      <span className="text-[11.5px] font-medium">{lbl}</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={(themeDraft as any)[k] || "#1E1E1E"}
                          onChange={(e) => onThemeChange({ ...themeDraft, [k]: e.target.value })}
                          className="w-7 h-7 rounded cursor-pointer border-0"
                        />
                        <input
                          value={(themeDraft as any)[k] || ""}
                          onChange={(e) => onThemeChange({ ...themeDraft, [k]: e.target.value })}
                          className="uyol-input w-20 px-2 py-1 font-mono text-[11px]"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-2 pt-2 border-t border-[#E6E6E6]">
                  <label className="block text-[11px] font-bold uppercase text-[#555555]">Şrift (Font)</label>
                  <select
                    value={themeDraft.body_font || "Poppins"}
                    onChange={(e) => onThemeChange({ ...themeDraft, body_font: e.target.value, heading_font: e.target.value })}
                    className="uyol-input w-full px-3 py-1.5 text-[12px]"
                  >
                    {FONTS.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>

                  <label className="block text-[11px] font-bold uppercase text-[#555555] pt-1">Düymə Yumruluğu</label>
                  <div className="grid grid-cols-4 gap-1">
                    {["0px", "8px", "14px", "999px"].map((rad) => (
                      <button
                        key={rad}
                        type="button"
                        onClick={() => onThemeChange({ ...themeDraft, button_radius: rad })}
                        className={`py-1.5 rounded-[8px] text-[11px] font-semibold cursor-pointer ${
                          themeDraft.button_radius === rad ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7]"
                        }`}
                      >
                        {rad === "999px" ? "Pill" : rad}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {leftTab === "revisions" && (
              <div className="space-y-2">
                {revisions.length === 0 ? (
                  <div className="p-4 text-center text-[12px] text-[#666666]">Hələ versiya saxlanılmayıb.</div>
                ) : (
                  revisions.map((r) => (
                    <div key={r.id} className="p-2.5 rounded-[10px] border border-[#E6E6E6] bg-white space-y-1.5 text-[11.5px]">
                      <div className="font-bold text-[#1E1E1E]">{r.label}</div>
                      <div className="text-[10.5px] text-[#666666]">
                        {r.created_by} · {String(r.created_at || "").slice(0, 16).replace("T", " ")}
                      </div>
                      <button
                        type="button"
                        onClick={() => onRestoreRevision(r.id)}
                        className="uyol-btn-secondary w-full py-1 text-[11px] font-semibold cursor-pointer"
                      >
                        Bu versiyanı bərpa et
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER LIVE CANVAS (6 cols on xl) */}
        <section className="xl:col-span-6 bg-[#E5E5EC] rounded-[14px] border border-[#D8D8E0] p-3 overflow-y-auto max-h-[calc(100vh-165px)] min-h-[600px]">
          <div
            className={`mx-auto bg-white rounded-[12px] shadow-md overflow-hidden transition-all ${
              viewport === "mobile" ? "max-w-[390px]" : viewport === "tablet" ? "max-w-[768px]" : "w-full"
            }`}
          >
            {sectionsDraft.length === 0 ? (
              <div className="py-24 px-8 text-center space-y-4 bg-[#FCFCFC]">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
                  <Blocks className="w-8 h-8" />
                </div>
                <h3 className="text-[20px] font-bold text-[#1E1E1E]">Boş Kətan — İstədiyiniz Kimi Dizayn Edin</h3>
                <p className="text-[13px] text-[#555555] max-w-md mx-auto">
                  Hazır şablon bloklarını əlavə edin və ya olmayan istənilən bölməni «Özəl Blok» ilə sıfırdan yaradın.
                </p>
                <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddBlockModal(true)}
                    className="uyol-btn-primary px-5 py-2.5 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Hazır Blok Əlavə Et
                  </button>
                  <button
                    type="button"
                    onClick={addCustomBlockNow}
                    className="uyol-btn-dark px-5 py-2.5 text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-[#DDF32C]" /> Sıfırdan Özəl Blok Yarat
                  </button>
                </div>
              </div>
            ) : (
              <WebPageRenderer
                theme={themeDraft}
                sections={sectionsDraft}
                editable
                selectedSectionId={selectedSectionId}
                onSelectSection={setSelectedSectionId}
                onMoveSection={moveSection}
                onDuplicateSection={duplicateSection}
                onToggleSectionVisibility={toggleSectionVisibility}
                onDeleteSection={deleteSection}
              />
            )}
          </div>
        </section>

        {/* RIGHT INSPECTOR PANEL (3 cols on xl): Context-Aware Visual Editor */}
        <aside className="xl:col-span-3 uyol-card overflow-hidden flex flex-col max-h-[calc(100vh-165px)]">
          <div className="px-4 py-3 bg-[#1E1E1E] text-white flex items-center justify-between">
            <div className="min-w-0">
              <div className="text-[10.5px] uppercase tracking-wider text-[#DDF32C] font-bold">Blok Redaktoru</div>
              <div className="text-[13px] font-bold truncate">
                {selectedSec
                  ? selectedSec.type === "custom_block"
                    ? sd.name || "Özəl Blok"
                    : blockBlueprints.find((b) => b.type === selectedSec.type)?.label || selectedSec.type
                  : "Blok seçilməyib"}
              </div>
            </div>
            {selectedSec && (
              <button
                type="button"
                onClick={() => duplicateSection(selectedSec.id)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                title="Bloku kopyala"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="p-4 overflow-y-auto space-y-3.5 text-[12px] flex-1">
            {!selectedSec ? (
              <div className="py-10 text-center text-[#666666] space-y-2">
                <p>Redaktə etmək üçün mərkəzdəki səhifədə istənilən blokun üzərinə klikləyin.</p>
              </div>
            ) : (
              <>
                {/* Background Mode Picker (all blocks) */}
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">Fon Rejimi</label>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        ["dark", "Tünd"],
                        ["light", "Açıq"],
                        ["surface", "Ağ"],
                        ["accent", "Aksent"],
                      ] as const
                    ).map(([m, lbl]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => updateSelectedSection({ bg_mode: m })}
                        className={`py-1.5 rounded-[8px] text-[11px] font-semibold cursor-pointer ${
                          selectedSec.bg_mode === m ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333333]"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {/* ===== CUSTOM BLOCK DESIGNER (FULL FREEDOM) ===== */}
                {selectedSec.type === "custom_block" && (
                  <div className="space-y-3 pt-2 border-t border-[#E6E6E6]">
                    <div>
                      <label className="block text-[11px] font-bold text-[#555555] mb-1">Blokun Adı</label>
                      <input
                        value={sd.name || ""}
                        onChange={(e) => updateSelectedData("name", e.target.value)}
                        className="uyol-input w-full px-3 py-1.5"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#555555] mb-1">Layout Quruluşu</label>
                      <div className="grid grid-cols-2 gap-1.5">
                        {CUSTOM_LAYOUTS.map((l) => (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => updateSelectedData("layout", l.id)}
                            className={`py-1.5 px-2 rounded-[8px] text-[11px] font-semibold cursor-pointer text-left ${
                              (sd.layout || "split_right") === l.id
                                ? "bg-[#1E1E1E] text-[#DDF32C]"
                                : "bg-[#F2F2F7] text-[#333333]"
                            }`}
                          >
                            {l.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <div>
                        <label className="block text-[10px] font-bold text-[#555555] mb-1">Özəl Fon</label>
                        <input
                          type="color"
                          value={sd.bg_color || "#FCFCFC"}
                          onChange={(e) => updateSelectedData("bg_color", e.target.value)}
                          className="w-full h-8 rounded cursor-pointer"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#555555] mb-1">Yazı Rəngi</label>
                        <input
                          type="color"
                          value={sd.text_color || "#1E1E1E"}
                          onChange={(e) => updateSelectedData("text_color", e.target.value)}
                          className="w-full h-8 rounded cursor-pointer"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-[#555555] mb-1">Aksent</label>
                        <input
                          type="color"
                          value={sd.accent_color || themeDraft.accent_color || "#DDF32C"}
                          onChange={(e) => updateSelectedData("accent_color", e.target.value)}
                          className="w-full h-8 rounded cursor-pointer"
                        />
                      </div>
                    </div>
                    {(sd.bg_color || sd.text_color || sd.accent_color) && (
                      <button
                        type="button"
                        onClick={() => {
                          onSectionsChange(
                            sectionsDraft.map((s) =>
                              s.id === selectedSec.id
                                ? { ...s, data: { ...s.data, bg_color: "", text_color: "", accent_color: "" } }
                                : s
                            )
                          );
                        }}
                        className="text-[11px] text-[#555555] underline cursor-pointer"
                      >
                        Tema rənglərinə qaytar
                      </button>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Boşluq (Padding)</label>
                        <select
                          value={sd.padding_y || "md"}
                          onChange={(e) => updateSelectedData("padding_y", e.target.value)}
                          className="uyol-input w-full px-2.5 py-1.5"
                        >
                          <option value="sm">Kiçik</option>
                          <option value="md">Orta</option>
                          <option value="lg">Geniş</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Düzləndirmə</label>
                        <select
                          value={sd.align || "left"}
                          onChange={(e) => updateSelectedData("align", e.target.value)}
                          className="uyol-input w-full px-2.5 py-1.5"
                        >
                          <option value="left">Sol</option>
                          <option value="center">Mərkəz</option>
                          <option value="right">Sağ</option>
                        </select>
                      </div>
                    </div>

                    {sd.layout === "html_css" ? (
                      <div>
                        <label className="block text-[11px] font-bold text-[#555555] mb-1 inline-flex items-center gap-1">
                          <Code2 className="w-3.5 h-3.5" /> Özəl HTML / CSS Kodu
                        </label>
                        <textarea
                          rows={8}
                          value={sd.custom_html || ""}
                          onChange={(e) => updateSelectedData("custom_html", e.target.value)}
                          placeholder="<div style='padding:24px;border-radius:16px;background:#1E1E1E;color:#fff'>...</div>"
                          className="uyol-input w-full p-2.5 font-mono text-[11px]"
                        />
                      </div>
                    ) : (
                      <>
                        <input
                          value={sd.badge || ""}
                          onChange={(e) => updateSelectedData("badge", e.target.value)}
                          placeholder="Etiket (Badge)"
                          className="uyol-input w-full px-3 py-1.5"
                        />
                        <input
                          value={sd.title || ""}
                          onChange={(e) => updateSelectedData("title", e.target.value)}
                          placeholder="Başlıq"
                          className="uyol-input w-full px-3 py-1.5 font-semibold"
                        />
                        <textarea
                          rows={2}
                          value={sd.subtitle || ""}
                          onChange={(e) => updateSelectedData("subtitle", e.target.value)}
                          placeholder="Alt başlıq"
                          className="uyol-input w-full px-3 py-1.5"
                        />
                        <textarea
                          rows={3}
                          value={sd.body || ""}
                          onChange={(e) => updateSelectedData("body", e.target.value)}
                          placeholder="Ətraflı mətn"
                          className="uyol-input w-full px-3 py-1.5"
                        />

                        {/* Image Upload + URL */}
                        {(sd.layout === "split_right" || sd.layout === "split_left") && (
                          <div className="space-y-1.5 p-2.5 rounded-[10px] bg-[#F5F5F9]">
                            <label className="block text-[11px] font-bold text-[#333333]">Blok Şəkli</label>
                            <input
                              value={sd.image_url || ""}
                              onChange={(e) => updateSelectedData("image_url", e.target.value)}
                              placeholder="Şəkil URL və ya aşağıdan yükləyin"
                              className="uyol-input w-full px-2.5 py-1.5 text-[11px] bg-white"
                            />
                            <label className="uyol-btn-secondary w-full py-1.5 text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                              <Upload className="w-3.5 h-3.5" />
                              <span>{uploadingImg ? "Yüklənir..." : "Kompüterdən Şəkil Yüklə"}</span>
                              <input
                                type="file"
                                accept="image/*"
                                hidden
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) uploadImageForField(f, (u) => updateSelectedData("image_url", u));
                                }}
                              />
                            </label>
                          </div>
                        )}

                        {/* Buttons Editor */}
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-[#555555]">Düymələr</span>
                            <button
                              type="button"
                              onClick={() =>
                                updateSelectedData("buttons", [
                                  ...(sd.buttons || []),
                                  { label: "Yeni Düymə", href: "#contact", style: "primary" },
                                ])
                              }
                              className="text-[11px] font-bold text-[#1E1E1E] hover:underline cursor-pointer"
                            >
                              + Düymə
                            </button>
                          </div>
                          {(sd.buttons || []).map((btn: any, bi: number) => (
                            <div key={bi} className="p-2 rounded-[8px] bg-[#F5F5F9] space-y-1.5">
                              <div className="flex gap-1">
                                <input
                                  value={btn.label || ""}
                                  onChange={(e) => {
                                    const next = [...(sd.buttons || [])];
                                    next[bi] = { ...next[bi], label: e.target.value };
                                    updateSelectedData("buttons", next);
                                  }}
                                  placeholder="Mətn"
                                  className="uyol-input flex-1 px-2 py-1 bg-white text-[11.5px]"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSelectedData(
                                      "buttons",
                                      (sd.buttons || []).filter((_: any, i: number) => i !== bi)
                                    )
                                  }
                                  className="text-red-600 px-1.5 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div className="flex gap-1">
                                <input
                                  value={btn.href || ""}
                                  onChange={(e) => {
                                    const next = [...(sd.buttons || [])];
                                    next[bi] = { ...next[bi], href: e.target.value };
                                    updateSelectedData("buttons", next);
                                  }}
                                  placeholder="#contact"
                                  className="uyol-input flex-1 px-2 py-1 bg-white font-mono text-[11px]"
                                />
                                <select
                                  value={btn.style || "primary"}
                                  onChange={(e) => {
                                    const next = [...(sd.buttons || [])];
                                    next[bi] = { ...next[bi], style: e.target.value };
                                    updateSelectedData("buttons", next);
                                  }}
                                  className="uyol-input px-2 py-1 bg-white text-[11px]"
                                >
                                  <option value="primary">Dolu</option>
                                  <option value="outline">Çərçivə</option>
                                </select>
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Cards Editor for cards_2 / cards_3 */}
                        {(sd.layout === "cards_2" || sd.layout === "cards_3") && (
                          <div className="space-y-1.5 pt-1">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold text-[#555555]">Kartlar</span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedData("items", [
                                    ...(sd.items || []),
                                    { tag: `0${(sd.items || []).length + 1}`, title: "Yeni Kart", desc: "Qısa izah" },
                                  ])
                                }
                                className="text-[11px] font-bold text-[#1E1E1E] hover:underline cursor-pointer"
                              >
                                + Kart
                              </button>
                            </div>
                            {(sd.items || []).map((it: any, ii: number) => (
                              <div key={ii} className="p-2 rounded-[8px] bg-[#F5F5F9] space-y-1">
                                <div className="flex gap-1">
                                  <input
                                    value={it.tag || ""}
                                    onChange={(e) => {
                                      const next = [...(sd.items || [])];
                                      next[ii] = { ...next[ii], tag: e.target.value };
                                      updateSelectedData("items", next);
                                    }}
                                    placeholder="Tag"
                                    className="uyol-input w-14 px-2 py-1 bg-white text-[11px]"
                                  />
                                  <input
                                    value={it.title || ""}
                                    onChange={(e) => {
                                      const next = [...(sd.items || [])];
                                      next[ii] = { ...next[ii], title: e.target.value };
                                      updateSelectedData("items", next);
                                    }}
                                    placeholder="Başlıq"
                                    className="uyol-input flex-1 px-2 py-1 bg-white text-[11.5px] font-semibold"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateSelectedData(
                                        "items",
                                        (sd.items || []).filter((_: any, i: number) => i !== ii)
                                      )
                                    }
                                    className="text-red-600 px-1 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <textarea
                                  rows={2}
                                  value={it.desc || ""}
                                  onChange={(e) => {
                                    const next = [...(sd.items || [])];
                                    next[ii] = { ...next[ii], desc: e.target.value };
                                    updateSelectedData("items", next);
                                  }}
                                  placeholder="Təsvir"
                                  className="uyol-input w-full px-2 py-1 bg-white text-[11px]"
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* ===== STANDARD BLOCK EDITORS (Clean Visual Inputs) ===== */}
                {selectedSec.type !== "custom_block" && (
                  <div className="space-y-2.5 pt-2 border-t border-[#E6E6E6]">
                    {"brand" in sd && (
                      <div>
                        <label className="block text-[11px] font-bold text-[#555555] mb-1">Brend / Şirkət Adı</label>
                        <input value={sd.brand || ""} onChange={(e) => updateSelectedData("brand", e.target.value)} className="uyol-input w-full px-3 py-1.5 font-semibold" />
                      </div>
                    )}
                    {"badge" in sd && (
                      <div>
                        <label className="block text-[11px] font-bold text-[#555555] mb-1">Üst Etiket</label>
                        <input value={sd.badge || ""} onChange={(e) => updateSelectedData("badge", e.target.value)} className="uyol-input w-full px-3 py-1.5" />
                      </div>
                    )}
                    {"headline" in sd && (
                      <div>
                        <label className="block text-[11px] font-bold text-[#555555] mb-1">Əsas Başlıq</label>
                        <textarea rows={2} value={sd.headline || ""} onChange={(e) => updateSelectedData("headline", e.target.value)} className="uyol-input w-full px-3 py-1.5 font-semibold" />
                      </div>
                    )}
                    {"subheadline" in sd && (
                      <div>
                        <label className="block text-[11px] font-bold text-[#555555] mb-1">Alt Mətn</label>
                        <textarea rows={3} value={sd.subheadline || ""} onChange={(e) => updateSelectedData("subheadline", e.target.value)} className="uyol-input w-full px-3 py-1.5" />
                      </div>
                    )}
                    {"title" in sd && (
                      <div>
                        <label className="block text-[11px] font-bold text-[#555555] mb-1">Bölmə Başlığı</label>
                        <input value={sd.title || ""} onChange={(e) => updateSelectedData("title", e.target.value)} className="uyol-input w-full px-3 py-1.5 font-semibold" />
                      </div>
                    )}
                    {"subtitle" in sd && (
                      <div>
                        <label className="block text-[11px] font-bold text-[#555555] mb-1">Alt Açıqlama</label>
                        <textarea rows={2} value={sd.subtitle || ""} onChange={(e) => updateSelectedData("subtitle", e.target.value)} className="uyol-input w-full px-3 py-1.5" />
                      </div>
                    )}
                    {"body" in sd && (
                      <div>
                        <label className="block text-[11px] font-bold text-[#555555] mb-1">Əsas Mətn</label>
                        <textarea rows={3} value={sd.body || ""} onChange={(e) => updateSelectedData("body", e.target.value)} className="uyol-input w-full px-3 py-1.5" />
                      </div>
                    )}
                    {"description" in sd && (
                      <div>
                        <label className="block text-[11px] font-bold text-[#555555] mb-1">Təsvir</label>
                        <textarea rows={2} value={sd.description || ""} onChange={(e) => updateSelectedData("description", e.target.value)} className="uyol-input w-full px-3 py-1.5" />
                      </div>
                    )}
                    {"primary_cta" in sd && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label className="block text-[10.5px] font-bold text-[#555555] mb-1">Əsas Düymə</label>
                          <input value={sd.primary_cta || ""} onChange={(e) => updateSelectedData("primary_cta", e.target.value)} className="uyol-input w-full px-2.5 py-1.5" />
                        </div>
                        <div>
                          <label className="block text-[10.5px] font-bold text-[#555555] mb-1">İkinci Düymə</label>
                          <input value={sd.secondary_cta || ""} onChange={(e) => updateSelectedData("secondary_cta", e.target.value)} className="uyol-input w-full px-2.5 py-1.5" />
                        </div>
                      </div>
                    )}
                    {"cta_label" in sd && (
                      <div>
                        <label className="block text-[11px] font-bold text-[#555555] mb-1">Düymə Mətni</label>
                        <input value={sd.cta_label || ""} onChange={(e) => updateSelectedData("cta_label", e.target.value)} className="uyol-input w-full px-3 py-1.5" />
                      </div>
                    )}
                    {"button_label" in sd && (
                      <div>
                        <label className="block text-[11px] font-bold text-[#555555] mb-1">Düymə Mətni</label>
                        <input value={sd.button_label || ""} onChange={(e) => updateSelectedData("button_label", e.target.value)} className="uyol-input w-full px-3 py-1.5" />
                      </div>
                    )}
                    {"image_url" in sd && (
                      <div className="space-y-1.5 p-2.5 rounded-[10px] bg-[#F5F5F9]">
                        <label className="block text-[11px] font-bold text-[#333333] inline-flex items-center gap-1">
                          <ImageIcon className="w-3.5 h-3.5" /> Şəkil
                        </label>
                        <input
                          value={sd.image_url || ""}
                          onChange={(e) => updateSelectedData("image_url", e.target.value)}
                          placeholder="https://... və ya fayl yükləyin"
                          className="uyol-input w-full px-2.5 py-1.5 text-[11px] bg-white"
                        />
                        <label className="uyol-btn-secondary w-full py-1.5 text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer">
                          <Upload className="w-3.5 h-3.5" /> {uploadingImg ? "Yüklənir..." : "Şəkil Yüklə"}
                          <input
                            type="file"
                            accept="image/*"
                            hidden
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) uploadImageForField(f, (u) => updateSelectedData("image_url", u));
                            }}
                          />
                        </label>
                      </div>
                    )}
                    {"phone" in sd && (
                      <div className="space-y-1.5">
                        <input value={sd.phone || ""} onChange={(e) => updateSelectedData("phone", e.target.value)} placeholder="Telefon" className="uyol-input w-full px-3 py-1.5" />
                        <input value={sd.email || ""} onChange={(e) => updateSelectedData("email", e.target.value)} placeholder="E-poçt" className="uyol-input w-full px-3 py-1.5" />
                        <input value={sd.address || ""} onChange={(e) => updateSelectedData("address", e.target.value)} placeholder="Ünvan" className="uyol-input w-full px-3 py-1.5" />
                      </div>
                    )}
                    {"copyright" in sd && (
                      <input value={sd.copyright || ""} onChange={(e) => updateSelectedData("copyright", e.target.value)} placeholder="Müəllif hüququ" className="uyol-input w-full px-3 py-1.5" />
                    )}

                    {/* Generic List Items Editor (stats, services, routes, gallery, testimonials, faq) */}
                    {Array.isArray(sd.items) && (
                      <div className="space-y-2 pt-2 border-t border-[#E6E6E6]">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-[#555555]">Elementlər ({sd.items.length})</span>
                          <button
                            type="button"
                            onClick={() => {
                              const sample = sd.items[0] ? Object.fromEntries(Object.keys(sd.items[0]).map((k) => [k, "Yeni"])) : { title: "Yeni", desc: "" };
                              updateSelectedData("items", [...sd.items, sample]);
                            }}
                            className="text-[11px] font-bold text-[#1E1E1E] hover:underline cursor-pointer"
                          >
                            + Əlavə et
                          </button>
                        </div>
                        {sd.items.map((it: any, ii: number) => (
                          <div key={ii} className="p-2.5 rounded-[9px] bg-[#F5F5F9] space-y-1.5">
                            <div className="flex items-center justify-between text-[10.5px] font-bold text-[#555555]">
                              <span>#{ii + 1}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedData(
                                    "items",
                                    sd.items.filter((_: any, x: number) => x !== ii)
                                  )
                                }
                                className="text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            {Object.keys(it).map((k) => (
                              <input
                                key={k}
                                value={String(it[k] ?? "")}
                                onChange={(e) => {
                                  const next = [...sd.items];
                                  next[ii] = { ...next[ii], [k]: e.target.value };
                                  updateSelectedData("items", next);
                                }}
                                placeholder={k}
                                className="uyol-input w-full px-2 py-1 bg-white text-[11px]"
                              />
                            ))}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Pricing Plans Editor */}
                    {Array.isArray(sd.plans) && (
                      <div className="space-y-2 pt-2 border-t border-[#E6E6E6]">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-[#555555]">Tarif Paketləri</span>
                          <button
                            type="button"
                            onClick={() =>
                              updateSelectedData("plans", [
                                ...sd.plans,
                                { name: "Yeni Paket", price: "500 AZN", period: "aylıq", featured: false, features: ["Xüsusiyyət 1"], cta: "Seç" },
                              ])
                            }
                            className="text-[11px] font-bold text-[#1E1E1E] hover:underline cursor-pointer"
                          >
                            + Paket
                          </button>
                        </div>
                        {sd.plans.map((p: any, pi: number) => (
                          <div key={pi} className="p-2.5 rounded-[9px] bg-[#F5F5F9] space-y-1.5">
                            <div className="flex gap-1">
                              <input
                                value={p.name || ""}
                                onChange={(e) => {
                                  const next = [...sd.plans];
                                  next[pi] = { ...next[pi], name: e.target.value };
                                  updateSelectedData("plans", next);
                                }}
                                placeholder="Ad"
                                className="uyol-input flex-1 px-2 py-1 bg-white text-[11.5px] font-bold"
                              />
                              <input
                                value={p.price || ""}
                                onChange={(e) => {
                                  const next = [...sd.plans];
                                  next[pi] = { ...next[pi], price: e.target.value };
                                  updateSelectedData("plans", next);
                                }}
                                placeholder="Qiymət"
                                className="uyol-input w-24 px-2 py-1 bg-white text-[11px]"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedData(
                                    "plans",
                                    sd.plans.filter((_: any, x: number) => x !== pi)
                                  )
                                }
                                className="text-red-600 px-1 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            <textarea
                              rows={2}
                              value={(p.features || []).join("\n")}
                              onChange={(e) => {
                                const next = [...sd.plans];
                                next[pi] = { ...next[pi], features: e.target.value.split("\n").filter(Boolean) };
                                updateSelectedData("plans", next);
                              }}
                              placeholder="Hər sətirdə 1 xüsusiyyət"
                              className="uyol-input w-full px-2 py-1 bg-white text-[11px]"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Add Block Library Modal */}
      {showAddBlockModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[16px] border border-[#E6E6E6] w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-white flex items-center justify-between">
              <div>
                <h4 className="text-[15px] font-bold">Blok Kitabxanası</h4>
                <div className="text-[11.5px] text-[#CFCFD8]">Hazır blok seçin və ya tam sıfırdan Özəl Blok yaradın</div>
              </div>
              <button type="button" onClick={() => setShowAddBlockModal(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {blockBlueprints.map((bp) => {
                const isCustom = bp.type === "custom_block";
                return (
                  <button
                    key={bp.type}
                    type="button"
                    onClick={() => addBlockByBlueprint(bp)}
                    className={`p-4 rounded-[12px] border text-left transition-all cursor-pointer space-y-1.5 ${
                      isCustom
                        ? "bg-[#1E1E1E] text-white border-[#1E1E1E] hover:opacity-95"
                        : "bg-white text-[#1E1E1E] border-[#E6E6E6] hover:border-[#1E1E1E]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isCustom ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-[#F2F2F7] text-[#444444]"
                        }`}
                      >
                        {bp.category || "Blok"}
                      </span>
                      <Plus className="w-4 h-4 opacity-70" />
                    </div>
                    <div className="text-[13.5px] font-bold">{bp.label}</div>
                    <div className={`text-[11px] ${isCustom ? "text-[#CFCFD8]" : "text-[#666666]"}`}>
                      {isCustom
                        ? "Olmayan istənilən bloku (layout, rəng, kart, HTML/CSS) özünüz dizayn edin"
                        : "1 kliklə kətana əlavə et və vizual redaktə et"}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
