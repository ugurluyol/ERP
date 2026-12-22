"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  History,
  Inbox,
  LayoutTemplate,
  Monitor,
  Palette,
  Plus,
  Rocket,
  Save,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
} from "lucide-react";
import { apiFetch, downloadApiFile } from "@/lib/api";
import { WebPageRenderer, WebPageSection, WebPageTheme } from "./WebPageRenderer";

interface Props {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  onNotify: (msg: string) => void;
}

export function WebPageWorkspace({ activeTab, onSelectTab, onNotify }: Props) {
  const [catalog, setCatalog] = useState<{ templates: any[]; theme_presets: any[]; block_blueprints: any[] }>({
    templates: [],
    theme_presets: [],
    block_blueprints: [],
  });
  const [sites, setSites] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Quick Create Modal / Inline Form
  const [newTitle, setNewTitle] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newTagline, setNewTagline] = useState("");
  const [newTemplate, setNewTemplate] = useState("logistics_pro");

  // Active Site in Visual Builder
  const [activeSite, setActiveSite] = useState<any>(null);
  const [revisions, setRevisions] = useState<any[]>([]);
  const [themeDraft, setThemeDraft] = useState<WebPageTheme>({});
  const [sectionsDraft, setSectionsDraft] = useState<WebPageSection[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [leftPanel, setLeftPanel] = useState<"sections" | "theme" | "seo" | "revisions">("sections");
  const [viewport, setViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cat, sRes, lRes] = await Promise.all([
        apiFetch<any>("/api/v1/webpage/catalog"),
        apiFetch<any>("/api/v1/webpage/sites"),
        apiFetch<any>("/api/v1/webpage/leads"),
      ]);
      setCatalog(cat);
      setSites(sRes.sites || []);
      setLeads(lRes.leads || []);
    } catch (e: any) {
      onNotify(e.message || "Web Page servisi yüklənmədi");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openInBuilder = async (siteId: string) => {
    try {
      const res = await apiFetch<any>(`/api/v1/webpage/sites/${siteId}`);
      setActiveSite(res.site);
      setRevisions(res.revisions || []);
      setThemeDraft(res.site.theme || {});
      setSectionsDraft(res.site.sections || []);
      setSelectedSectionId(res.site.sections?.[1]?.id || res.site.sections?.[0]?.id || null);
      onSelectTab("builder");
    } catch (e: any) {
      onNotify(e.message);
    }
  };

  const handleCreateSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    try {
      const res = await apiFetch<any>("/api/v1/webpage/sites", {
        method: "POST",
        body: JSON.stringify({
          title: newTitle.trim(),
          slug: newSlug.trim(),
          tagline: newTagline.trim(),
          template_key: newTemplate,
        }),
      });
      setNewTitle("");
      setNewSlug("");
      setNewTagline("");
      onNotify(`«${res.site.title}» səhifəsi yaradıldı — dizayn studiyası açılır!`);
      await loadAll();
      await openInBuilder(res.site.id);
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const handleSaveDesign = async (saveRevision = false) => {
    if (!activeSite) return;
    setSaving(true);
    try {
      const res = await apiFetch<any>(`/api/v1/webpage/sites/${activeSite.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: activeSite.title,
          slug: activeSite.slug,
          seo_title: activeSite.seo_title,
          seo_description: activeSite.seo_description,
          theme: themeDraft,
          sections: sectionsDraft,
          save_revision: saveRevision,
        }),
      });
      setActiveSite(res.site);
      onNotify(saveRevision ? "Dizayn və yeni versiya yadda saxlanıldı ✓" : "Dəyişikliklər yadda saxlanıldı ✓");
      if (saveRevision) {
        const det = await apiFetch<any>(`/api/v1/webpage/sites/${activeSite.id}`);
        setRevisions(det.revisions || []);
      }
      loadAll();
    } catch (err: any) {
      onNotify(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (site: any, nextPub: boolean) => {
    try {
      if (activeSite && activeSite.id === site.id) {
        await handleSaveDesign(false);
      }
      const res = await apiFetch<any>(`/api/v1/webpage/sites/${site.id}/publish?publish=${nextPub}`, {
        method: "POST",
      });
      if (activeSite && activeSite.id === site.id) setActiveSite(res.site);
      onNotify(nextPub ? `Səhifə canlı dərc edildi: ${res.site.public_path}` : "Səhifə qaralama rejiminə qaytarıldı.");
      loadAll();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const handleDeleteSite = async (site: any) => {
    try {
      await apiFetch(`/api/v1/webpage/sites/${site.id}`, { method: "DELETE" });
      if (activeSite?.id === site.id) setActiveSite(null);
      onNotify(`«${site.title}» silindi.`);
      loadAll();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const restoreRevision = async (revId: string) => {
    if (!activeSite) return;
    try {
      const res = await apiFetch<any>(`/api/v1/webpage/sites/${activeSite.id}/revisions/${revId}/restore`, {
        method: "POST",
      });
      setActiveSite(res.site);
      setThemeDraft(res.site.theme || {});
      setSectionsDraft(res.site.sections || []);
      onNotify("Seçilmiş versiya bərpa edildi ✓");
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const addBlock = (bp: any) => {
    const newSec: WebPageSection = {
      id: `sec-${Date.now().toString(36)}`,
      type: bp.type,
      visible: true,
      bg_mode: bp.bg_mode || "light",
      data: JSON.parse(JSON.stringify(bp.data || {})),
    };
    setSectionsDraft((prev) => [...prev, newSec]);
    setSelectedSectionId(newSec.id);
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    setSectionsDraft((prev) => {
      const ni = idx + dir;
      if (ni < 0 || ni >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[ni]] = [copy[ni], copy[idx]];
      return copy;
    });
  };

  const updateSelectedSection = (patch: Partial<WebPageSection>) => {
    if (!selectedSectionId) return;
    setSectionsDraft((prev) => prev.map((s) => (s.id === selectedSectionId ? { ...s, ...patch } : s)));
  };

  const updateSelectedData = (key: string, val: any) => {
    if (!selectedSectionId) return;
    setSectionsDraft((prev) =>
      prev.map((s) => (s.id === selectedSectionId ? { ...s, data: { ...(s.data || {}), [key]: val } } : s))
    );
  };

  const selectedSec = sectionsDraft.find((s) => s.id === selectedSectionId) || null;

  /* ================= TAB 1: SITES & TEMPLATES ================= */
  if (activeTab === "sites") {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl bg-[#1E1E1E] text-white p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#DDF32C] uppercase">
              <Sparkles className="w-4 h-4" /> WEB PAGE — LANDING PAGE BUILDER
            </div>
            <h2 className="text-2xl font-extrabold mt-1">Bir neçə dəqiqədə öz Landing Page-inizi qurun</h2>
            <p className="text-xs text-white/75 mt-1">
              Hazır şablon seçin, rəngləri və blokları vizual redaktorda dəyişin, 1 kliklə canlı dərc edin və ya HTML ixrac edin.
            </p>
          </div>
          <div className="flex gap-3 text-center">
            <div className="px-4 py-2 rounded-xl bg-white/10">
              <div className="text-xl font-extrabold text-[#DDF32C]">{sites.length}</div>
              <div className="text-[11px] text-white/70">Səhifə</div>
            </div>
            <div className="px-4 py-2 rounded-xl bg-white/10">
              <div className="text-xl font-extrabold text-white">{leads.length}</div>
              <div className="text-[11px] text-white/70">Müraciət</div>
            </div>
          </div>
        </div>

        {/* Quick Launch Form + Template Picker */}
        <form onSubmit={handleCreateSite} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-extrabold text-[#1E1E1E] flex items-center gap-2">
            <LayoutTemplate className="w-4 h-4" /> 1. Şablon seçin və yeni səhifə yaradın
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {catalog.templates.map((tpl) => {
              const on = newTemplate === tpl.key;
              return (
                <button
                  key={tpl.key}
                  type="button"
                  onClick={() => setNewTemplate(tpl.key)}
                  className={`p-4 rounded-2xl border-2 text-left transition-all flex flex-col justify-between gap-2 cursor-pointer ${
                    on ? "border-[#1E1E1E] bg-[#DDF32C]/25" : "border-[#E5E7EB] bg-white hover:border-[#1E1E1E]/40"
                  }`}
                >
                  <div>
                    <span className="px-2 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[10px] font-bold">
                      {tpl.category}
                    </span>
                    <div className="font-extrabold text-sm text-[#1E1E1E] mt-2">{tpl.name}</div>
                    <p className="text-[11.5px] text-[#6B7280] mt-1 leading-relaxed">{tpl.description}</p>
                  </div>
                  <div className="text-[11px] font-bold text-[#1E1E1E]">{tpl.blocks.length} hazır blok</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2">
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Şirkət / Səhifə adı (məs: AB Logistics) *"
              className="h-11 px-3.5 rounded-xl border border-[#D1D5DB] bg-white text-sm font-semibold"
              required
            />
            <input
              value={newSlug}
              onChange={(e) => setNewSlug(e.target.value)}
              placeholder="URL ünvanı (məs: ab-logistics — boş = avtomatik)"
              className="h-11 px-3.5 rounded-xl border border-[#D1D5DB] bg-white text-sm font-mono"
            />
            <input
              value={newTagline}
              onChange={(e) => setNewTagline(e.target.value)}
              placeholder="Qısa sloqan (istəyə bağlı)"
              className="h-11 px-3.5 rounded-xl border border-[#D1D5DB] bg-white text-sm"
            />
            <button
              type="submit"
              className="h-11 rounded-xl bg-[#DDF32C] hover:bg-[#d2e820] text-[#1E1E1E] font-extrabold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Səhifəni Yarat &amp; Dizayn Et
            </button>
          </div>
        </form>

        {/* Existing Sites */}
        <div className="space-y-3">
          <h3 className="text-base font-extrabold text-[#1E1E1E]">Mənim Landing Page Səhifələrim ({sites.length})</h3>
          {loading ? (
            <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-8 text-center text-sm text-[#6B7280]">Yüklənir...</div>
          ) : sites.length === 0 ? (
            <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-8 text-center text-sm text-[#6B7280]">
              Hələ səhifə yaratmamısınız. Yuxarıdan şablon seçib 1 dəqiqəyə ilk səhifənizi qurun.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {sites.map((s) => (
                <div key={s.id} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <b className="text-lg text-[#1E1E1E] truncate">{s.title}</b>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          s.status === "published" ? "bg-emerald-100 text-emerald-800" : "bg-[#F2F2F7] text-[#6B7280]"
                        }`}
                      >
                        {s.status === "published" ? "Canlı ✓" : "Qaralama"}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-[#6B7280] flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5" /> {s.public_path}
                    </div>
                    <div className="flex gap-4 text-xs text-[#6B7280] pt-1">
                      <span>Baxış: <b className="text-[#1E1E1E]">{s.views_count}</b></span>
                      <span>Müraciət: <b className="text-[#1E1E1E]">{s.leads_count}</b></span>
                      <span>Bloklar: <b className="text-[#1E1E1E]">{(s.sections || []).length}</b></span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[#E5E7EB]">
                    <button
                      onClick={() => openInBuilder(s.id)}
                      className="flex-1 py-2 px-3 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold cursor-pointer"
                    >
                      Dizayn Studiyası
                    </button>
                    <button
                      onClick={() => handleTogglePublish(s, s.status !== "published")}
                      className="py-2 px-3 rounded-xl bg-[#1E1E1E] text-[#DDF32C] text-xs font-bold cursor-pointer"
                    >
                      {s.status === "published" ? "Gizlət" : "Dərc et"}
                    </button>
                    {s.status === "published" && (
                      <a
                        href={s.public_path}
                        target="_blank"
                        rel="noreferrer"
                        className="py-2 px-2.5 rounded-xl border border-[#D1D5DB] bg-white text-xs font-bold grid place-items-center"
                        title="Canlı səhifəni aç"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      onClick={() => downloadApiFile(`/api/v1/webpage/sites/${s.id}/export-html`)}
                      className="py-2 px-2.5 rounded-xl border border-[#D1D5DB] bg-white text-xs font-bold"
                      title="HTML ixrac et"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteSite(s)}
                      className="py-2 px-2.5 rounded-xl text-red-600 hover:bg-red-50 text-xs"
                      title="Sil"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ================= TAB 3: LEADS (MÜRACİƏTLƏR) ================= */
  if (activeTab === "leads") {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-[#1E1E1E] flex items-center gap-2">
              <Inbox className="w-5 h-5" /> Landing Page-dən Gələn Müraciətlər ({leads.length})
            </h2>
            <p className="text-xs text-[#6B7280]">Canlı səhifələrinizdəki əlaqə/qiymət formalarından gələn bütün sorğular.</p>
          </div>
        </div>
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#1E1E1E] text-white">
              <tr>
                <th className="p-3">Tarix</th>
                <th className="p-3">Səhifə</th>
                <th className="p-3">Müştəri / Şirkət</th>
                <th className="p-3">Əlaqə</th>
                <th className="p-3">Mesaj</th>
                <th className="p-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {leads.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[#6B7280]">Hələ müraciət daxil olmayıb.</td>
                </tr>
              ) : (
                leads.map((l) => (
                  <tr key={l.id}>
                    <td className="p-3 font-mono text-[11px] text-[#6B7280]">{(l.created_at || "").slice(0, 16).replace("T", " ")}</td>
                    <td className="p-3 font-bold">/{l.site_slug}</td>
                    <td className="p-3">
                      <b className="text-[#1E1E1E]">{l.full_name}</b>
                      {l.company_name && <div className="text-[#6B7280]">{l.company_name}</div>}
                    </td>
                    <td className="p-3">
                      <div>{l.phone || "—"}</div>
                      <div className="text-[#6B7280]">{l.email || ""}</div>
                    </td>
                    <td className="p-3 max-w-xs">{l.message || "—"}</td>
                    <td className="p-3 text-right">
                      <select
                        value={l.status}
                        onChange={async (e) => {
                          await apiFetch(`/api/v1/webpage/leads/${l.id}`, {
                            method: "PATCH",
                            body: JSON.stringify({ status: e.target.value }),
                          });
                          onNotify("Müraciət statusu yeniləndi.");
                          loadAll();
                        }}
                        className="h-8 px-2 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold"
                      >
                        <option value="new">Yeni</option>
                        <option value="contacted">Əlaqə saxlanıldı</option>
                        <option value="converted">Müştəriyə çevrildi</option>
                        <option value="archived">Arxiv</option>
                      </select>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  /* ================= TAB 2: VISUAL BUILDER STUDIO ================= */
  if (!activeSite) {
    return (
      <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-10 text-center space-y-3">
        <LayoutTemplate className="w-10 h-10 mx-auto text-[#1E1E1E]" />
        <h3 className="text-lg font-extrabold text-[#1E1E1E]">Dizayn Studiyası üçün səhifə seçin</h3>
        <p className="text-sm text-[#6B7280]">Əvvəlcə «Səhifələrim &amp; Şablonlar» bölməsindən yeni səhifə yaradın və ya mövcud səhifəni açın.</p>
        <button
          onClick={() => onSelectTab("sites")}
          className="px-5 py-2.5 rounded-xl bg-[#DDF32C] text-[#1E1E1E] font-extrabold text-sm cursor-pointer"
        >
          Səhifələrimə Keç
        </button>
      </div>
    );
  }

  const canvasMaxW = viewport === "mobile" ? "max-w-[390px]" : viewport === "tablet" ? "max-w-[780px]" : "max-w-full";

  return (
    <div className="space-y-3">
      {/* Studio Top Toolbar */}
      <div className="bg-[#1E1E1E] text-white rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <b className="text-sm text-[#DDF32C]">{activeSite.title}</b>
          <span className="text-xs font-mono text-white/70">{activeSite.public_path}</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${activeSite.status === "published" ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-white/75"}`}>
            {activeSite.status === "published" ? "CANLI" : "QARALAMA"}
          </span>
        </div>

        {/* Responsive Viewport Switcher */}
        <div className="flex items-center gap-1 bg-white/10 p-1 rounded-xl">
          {[
            { id: "desktop", icon: Monitor, title: "Masaüstü" },
            { id: "tablet", icon: Tablet, title: "Planşet" },
            { id: "mobile", icon: Smartphone, title: "Mobil" },
          ].map((vp) => {
            const Icon = vp.icon;
            return (
              <button
                key={vp.id}
                type="button"
                title={vp.title}
                onClick={() => setViewport(vp.id as any)}
                className={`p-1.5 rounded-lg cursor-pointer ${viewport === vp.id ? "bg-[#DDF32C] text-[#1E1E1E]" : "text-white/75 hover:text-white"}`}
              >
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleSaveDesign(true)}
            disabled={saving}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? "Saxlanılır..." : "Yadda saxla"}
          </button>
          <button
            onClick={() => handleTogglePublish(activeSite, activeSite.status !== "published")}
            className="px-3.5 py-2 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Rocket className="w-3.5 h-3.5" /> {activeSite.status === "published" ? "Canlıdır ✓" : "Dərc et"}
          </button>
          {activeSite.status === "published" && (
            <a
              href={activeSite.public_path}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Aç
            </a>
          )}
          <button
            onClick={() => downloadApiFile(`/api/v1/webpage/sites/${activeSite.id}/export-html`)}
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> HTML
          </button>
        </div>
      </div>

      {/* 3-Pane Studio Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
        {/* LEFT PANE: Sections / Theme / SEO / Versions */}
        <div className="xl:col-span-3 bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-3 space-y-3">
          <div className="grid grid-cols-4 gap-1 bg-[#F2F2F7] p-1 rounded-xl text-[11px] font-bold">
            {[
              { id: "sections", label: "Bloklar" },
              { id: "theme", label: "Tema" },
              { id: "seo", label: "SEO" },
              { id: "revisions", label: "Tarix" },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setLeftPanel(t.id as any)}
                className={`py-1.5 rounded-lg cursor-pointer ${leftPanel === t.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#555]"}`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {leftPanel === "sections" && (
            <div className="space-y-3">
              <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
                {sectionsDraft.map((sec, idx) => (
                  <div
                    key={sec.id}
                    onClick={() => setSelectedSectionId(sec.id)}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-1.5 cursor-pointer text-xs ${
                      selectedSectionId === sec.id
                        ? "border-[#1E1E1E] bg-[#DDF32C]/25 font-extrabold"
                        : "border-[#E5E7EB] bg-white hover:bg-[#F2F2F7]"
                    }`}
                  >
                    <span className="truncate">
                      {idx + 1}. {sec.type}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button type="button" onClick={(e) => { e.stopPropagation(); moveSection(idx, -1); }} className="p-1 hover:bg-black/10 rounded"><ArrowUp className="w-3 h-3" /></button>
                      <button type="button" onClick={(e) => { e.stopPropagation(); moveSection(idx, 1); }} className="p-1 hover:bg-black/10 rounded"><ArrowDown className="w-3 h-3" /></button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSectionsDraft((p) => p.map((x) => (x.id === sec.id ? { ...x, visible: x.visible === false } : x)));
                        }}
                        className="p-1 hover:bg-black/10 rounded"
                      >
                        {sec.visible === false ? <EyeOff className="w-3 h-3 text-red-500" /> : <Eye className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSectionsDraft((p) => p.filter((x) => x.id !== sec.id));
                        }}
                        className="p-1 hover:bg-red-50 text-red-600 rounded"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-[#E5E7EB] space-y-1.5">
                <div className="text-[11px] font-extrabold text-[#6B7280] uppercase">+ Yeni blok əlavə et</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {catalog.block_blueprints.map((bp) => (
                    <button
                      key={bp.type}
                      type="button"
                      onClick={() => addBlock(bp)}
                      className="px-2 py-1.5 rounded-lg border border-[#E5E7EB] bg-white hover:border-[#1E1E1E] text-[11px] font-semibold text-left truncate cursor-pointer"
                    >
                      + {bp.label.split(" ")[0]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {leftPanel === "theme" && (
            <div className="space-y-3 text-xs">
              <div>
                <div className="font-bold text-[#6B7280] mb-1.5 flex items-center gap-1"><Palette className="w-3.5 h-3.5" /> Hazır Rəng Palitraları</div>
                <div className="space-y-1.5">
                  {catalog.theme_presets.map((pr) => (
                    <button
                      key={pr.key}
                      type="button"
                      onClick={() => setThemeDraft({ ...pr })}
                      className="w-full p-2 rounded-xl border border-[#E5E7EB] bg-white hover:border-[#1E1E1E] flex items-center justify-between cursor-pointer"
                    >
                      <span className="font-bold text-[#1E1E1E]">{pr.name}</span>
                      <span className="flex gap-1">
                        <span className="w-4 h-4 rounded-full border" style={{ backgroundColor: pr.primary_color }} />
                        <span className="w-4 h-4 rounded-full border" style={{ backgroundColor: pr.accent_color }} />
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E5E7EB]">
                {[
                  { k: "primary_color", label: "Əsas (Tünd)" },
                  { k: "accent_color", label: "Aksent" },
                  { k: "accent_text_color", label: "Aksent mətn" },
                  { k: "bg_color", label: "Arxa fon" },
                  { k: "surface_color", label: "Kart fonu" },
                  { k: "text_color", label: "Əsas mətn" },
                ].map((c) => (
                  <label key={c.k} className="block">
                    <span className="text-[10.5px] font-bold text-[#6B7280]">{c.label}</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <input
                        type="color"
                        value={(themeDraft as any)[c.k] || "#1E1E1E"}
                        onChange={(e) => setThemeDraft((p) => ({ ...p, [c.k]: e.target.value }))}
                        className="w-7 h-7 rounded cursor-pointer border-0"
                      />
                      <span className="font-mono text-[10px]">{(themeDraft as any)[c.k]}</span>
                    </div>
                  </label>
                ))}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#6B7280] mb-1">Düymə küncləri</label>
                <select
                  value={themeDraft.button_radius || "12px"}
                  onChange={(e) => setThemeDraft((p) => ({ ...p, button_radius: e.target.value }))}
                  className="w-full h-9 px-2 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold"
                >
                  <option value="4px">Kəskin (4px)</option>
                  <option value="12px">Yumru (12px)</option>
                  <option value="999px">Tam oval (Pill)</option>
                </select>
              </div>
            </div>
          )}

          {leftPanel === "seo" && (
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block font-bold text-[#6B7280] mb-1">Səhifə Adı</label>
                <input value={activeSite.title || ""} onChange={(e) => setActiveSite({ ...activeSite, title: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white" />
              </div>
              <div>
                <label className="block font-bold text-[#6B7280] mb-1">URL Slug (/sites/...)</label>
                <input value={activeSite.slug || ""} onChange={(e) => setActiveSite({ ...activeSite, slug: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white font-mono" />
              </div>
              <div>
                <label className="block font-bold text-[#6B7280] mb-1">SEO Başlıq (Title)</label>
                <input value={activeSite.seo_title || ""} onChange={(e) => setActiveSite({ ...activeSite, seo_title: e.target.value })} className="w-full h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white" />
              </div>
              <div>
                <label className="block font-bold text-[#6B7280] mb-1">SEO Təsvir (Meta Description)</label>
                <textarea rows={3} value={activeSite.seo_description || ""} onChange={(e) => setActiveSite({ ...activeSite, seo_description: e.target.value })} className="w-full p-2.5 rounded-lg border border-[#D1D5DB] bg-white" />
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(activeSite.public_url || "");
                  onNotify("Canlı link kopyalandı!");
                }}
                className="w-full py-2 rounded-xl bg-[#F2F2F7] text-[#1E1E1E] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Canlı Linki Kopyala
              </button>
            </div>
          )}

          {leftPanel === "revisions" && (
            <div className="space-y-2 text-xs">
              <div className="font-bold text-[#6B7280] flex items-center gap-1"><History className="w-3.5 h-3.5" /> Saxlanılmış Versiyalar</div>
              {revisions.length === 0 ? (
                <div className="text-[#6B7280]">Hələ versiya yoxdur.</div>
              ) : (
                revisions.map((r) => (
                  <div key={r.id} className="p-2.5 rounded-xl bg-[#F2F2F7] flex items-center justify-between gap-2">
                    <div>
                      <b className="text-[#1E1E1E] block">{r.label}</b>
                      <span className="text-[10px] text-[#6B7280]">{(r.created_at || "").slice(0, 16).replace("T", " ")}</span>
                    </div>
                    <button onClick={() => restoreRevision(r.id)} className="px-2.5 py-1 rounded-lg bg-[#1E1E1E] text-[#DDF32C] text-[10.5px] font-bold cursor-pointer">
                      Bərpa et
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* CENTER STAGE: LIVE WYSIWYG PREVIEW */}
        <div className="xl:col-span-6 bg-[#E5E7EB]/60 border border-[#D1D5DB] rounded-2xl p-3 min-h-[640px] max-h-[78vh] overflow-y-auto flex justify-center">
          <div className={`w-full ${canvasMaxW} rounded-xl overflow-hidden shadow-lg border border-black/10 transition-all bg-white`}>
            <WebPageRenderer
              theme={themeDraft}
              sections={sectionsDraft}
              editable
              selectedSectionId={selectedSectionId}
              onSelectSection={setSelectedSectionId}
            />
          </div>
        </div>

        {/* RIGHT PANE: SELECTED BLOCK INSPECTOR */}
        <div className="xl:col-span-3 bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 space-y-3 text-xs max-h-[78vh] overflow-y-auto">
          {!selectedSec ? (
            <div className="text-center text-[#6B7280] py-10">Redaktə etmək üçün önizləmədən istənilən bloka klikləyin.</div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-2">
                <b className="text-sm text-[#1E1E1E] uppercase">{selectedSec.type} Redaktoru</b>
                <span className="text-[10px] text-emerald-700 font-bold inline-flex items-center gap-0.5"><CheckCircle2 className="w-3 h-3" /> Canlı</span>
              </div>

              <div>
                <label className="block font-bold text-[#6B7280] mb-1">Fon üslubu</label>
                <div className="grid grid-cols-4 gap-1">
                  {[
                    { id: "light", l: "Açıq" },
                    { id: "surface", l: "Ağ" },
                    { id: "dark", l: "Tünd" },
                    { id: "accent", l: "Aksent" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => updateSelectedSection({ bg_mode: m.id })}
                      className={`py-1.5 rounded-lg font-bold cursor-pointer ${
                        selectedSec.bg_mode === m.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#F2F2F7] text-[#333]"
                      }`}
                    >
                      {m.l}
                    </button>
                  ))}
                </div>
              </div>

              {/* Generic String / Textarea Fields of selected block */}
              {Object.entries(selectedSec.data || {}).map(([k, v]) => {
                if (typeof v === "string") {
                  const isLong = v.length > 55 || ["subheadline", "body", "subtitle", "description"].includes(k);
                  return (
                    <div key={k}>
                      <label className="block font-bold text-[#6B7280] mb-1 capitalize">{k.replace(/_/g, " ")}</label>
                      {isLong ? (
                        <textarea
                          rows={3}
                          value={v}
                          onChange={(e) => updateSelectedData(k, e.target.value)}
                          className="w-full p-2 rounded-lg border border-[#D1D5DB] bg-white text-xs"
                        />
                      ) : (
                        <input
                          value={v}
                          onChange={(e) => updateSelectedData(k, e.target.value)}
                          className="w-full h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs font-medium"
                        />
                      )}
                    </div>
                  );
                }

                // String Array (highlights, bullets)
                if (Array.isArray(v) && (v.length === 0 || typeof v[0] === "string")) {
                  return (
                    <div key={k} className="space-y-1.5 pt-2 border-t border-[#E5E7EB]">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#6B7280] capitalize">{k}</span>
                        <button
                          type="button"
                          onClick={() => updateSelectedData(k, [...v, "Yeni bənd"])}
                          className="text-[11px] font-bold text-[#1E1E1E] bg-[#DDF32C] px-2 py-0.5 rounded"
                        >
                          + Əlavə et
                        </button>
                      </div>
                      {v.map((strVal: string, idx: number) => (
                        <div key={idx} className="flex gap-1">
                          <input
                            value={strVal}
                            onChange={(e) => {
                              const next = [...v];
                              next[idx] = e.target.value;
                              updateSelectedData(k, next);
                            }}
                            className="flex-1 h-8 px-2 rounded-lg border border-[#D1D5DB] bg-white text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => updateSelectedData(k, v.filter((_: any, i: number) => i !== idx))}
                            className="text-red-600 px-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  );
                }

                // Array of Objects (items, plans, links)
                if (Array.isArray(v) && typeof v[0] === "object") {
                  return (
                    <div key={k} className="space-y-2 pt-2 border-t border-[#E5E7EB]">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#6B7280] capitalize">{k} ({v.length})</span>
                        <button
                          type="button"
                          onClick={() => updateSelectedData(k, [...v, JSON.parse(JSON.stringify(v[v.length - 1]))])}
                          className="text-[11px] font-bold text-[#1E1E1E] bg-[#DDF32C] px-2 py-0.5 rounded"
                        >
                          + Kart
                        </button>
                      </div>
                      {v.map((obj: any, idx: number) => (
                        <div key={idx} className="p-2.5 rounded-xl bg-[#F2F2F7] space-y-1.5">
                          <div className="flex justify-between items-center text-[10px] font-bold text-[#6B7280]">
                            <span>#{idx + 1}</span>
                            <button
                              type="button"
                              onClick={() => updateSelectedData(k, v.filter((_: any, i: number) => i !== idx))}
                              className="text-red-600"
                            >
                              Sil
                            </button>
                          </div>
                          {Object.entries(obj).map(([ok, ov]) =>
                            typeof ov === "string" ? (
                              <input
                                key={ok}
                                value={ov}
                                placeholder={ok}
                                onChange={(e) => {
                                  const next = v.map((x: any, i: number) => (i === idx ? { ...x, [ok]: e.target.value } : x));
                                  updateSelectedData(k, next);
                                }}
                                className="w-full h-8 px-2 rounded-lg border border-[#D1D5DB] bg-white text-[11px]"
                              />
                            ) : null
                          )}
                        </div>
                      ))}
                    </div>
                  );
                }
                return null;
              })}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
