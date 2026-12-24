"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Inbox,
  LayoutDashboard,
  LayoutTemplate,
  Pencil,
  Plus,
  Rocket,
  Save,
  Sparkles,
  TrendingUp,
  Wand2,
} from "lucide-react";
import { apiFetch, downloadApiFile } from "@/lib/api";
import { WebPageRenderer } from "./WebPageRenderer";

interface WebPageDashboardViewProps {
  sites: any[];
  leads: any[];
  loading: boolean;
  onOpenBuilder: (siteId: string) => void;
  onCreateBlankAndOpen: () => void;
  onSelectTab: (tab: string) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function WebPageDashboardView({
  sites,
  leads,
  loading,
  onOpenBuilder,
  onCreateBlankAndOpen,
  onSelectTab,
  onRefresh,
  onNotify,
}: WebPageDashboardViewProps) {
  const [selectedSiteId, setSelectedSiteId] = useState<string>("");
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDesc, setSeoDesc] = useState("");
  const [slugDraft, setSlugDraft] = useState("");
  const [customDomain, setCustomDomain] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);

  const activeSite = useMemo(() => {
    if (!sites.length) return null;
    return sites.find((s) => s.id === selectedSiteId) || sites[0];
  }, [sites, selectedSiteId]);

  useEffect(() => {
    if (activeSite) {
      setSelectedSiteId(activeSite.id);
      setSeoTitle(activeSite.seo_title || activeSite.title || "");
      setSeoDesc(activeSite.seo_description || "");
      setSlugDraft(activeSite.slug || "");
      setCustomDomain(activeSite.custom_domain || "");
    }
  }, [activeSite?.id, activeSite?.updated_at]);

  // =========================================================================
  // EMPTY STATE: NO LANDING PAGE YET -> REDIRECT / ONBOARDING
  // =========================================================================
  if (!loading && sites.length === 0) {
    return (
      <div className="space-y-6">
        <div className="rounded-[18px] bg-[#1E1E1E] text-[#F2F2F2] p-8 md:p-10 text-center space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#DDF32C]/15 border border-[#DDF32C]/35 text-[#DDF32C] text-[11.5px] font-semibold">
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>WEB PAGE · DASHBOARD</span>
          </div>
          <h2 className="text-[26px] md:text-[30px] font-bold text-white leading-tight">
            Hələ hazırlanmış Landing Page yoxdur
          </h2>
          <p className="text-[13.5px] text-[#CFCFD8] max-w-2xl mx-auto leading-relaxed">
            Şirkətiniz üçün peşəkar veb səhifə yaratdıqdan sonra bu Dashboard həmin Landing Page-in tam admin paneli kimi
            (canlı baxış statistikası, SEO, bölmə görünüşü, dərc statusu və gələn müraciətlər) işləyəcək.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => onSelectTab("sites")}
            className="uyol-card p-6 text-left hover:border-[#1E1E1E] transition-all space-y-3 cursor-pointer group"
          >
            <div className="w-12 h-12 rounded-[12px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
              <LayoutTemplate className="w-6 h-6" />
            </div>
            <h3 className="text-[16px] font-bold text-[#1E1E1E]">1. Hazır Şablonlardan Seç</h3>
            <p className="text-[12.5px] text-[#555555] leading-relaxed">
              Canlı vizual önizləmə ilə 6 peşəkar şablondan birini seçin və bir neçə dəqiqədə özünüzə uyğunlaşdırın.
            </p>
            <div className="text-[12.5px] font-bold text-[#1E1E1E] inline-flex items-center gap-1 pt-1 group-hover:translate-x-0.5 transition-transform">
              <span>Şablonlara bax</span> <ArrowRight className="w-4 h-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={onCreateBlankAndOpen}
            className="uyol-card p-6 text-left hover:border-[#1E1E1E] transition-all space-y-3 cursor-pointer group"
          >
            <div className="w-12 h-12 rounded-[12px] bg-[#DDF32C] text-[#1E1E1E] flex items-center justify-center">
              <Sparkles className="w-6 h-6" />
            </div>
            <h3 className="text-[16px] font-bold text-[#1E1E1E]">2. Sıfırdan Özün Dizayn Et</h3>
            <p className="text-[12.5px] text-[#555555] leading-relaxed">
              Boş kətanla başlayın, hazır bloklar və ya tam sıfırdan özəl bloklar yaradaraq istədiyiniz dizaynı qurun.
            </p>
            <div className="text-[12.5px] font-bold text-[#1E1E1E] inline-flex items-center gap-1 pt-1 group-hover:translate-x-0.5 transition-transform">
              <span>Dizayn Studiyasını aç</span> <ArrowRight className="w-4 h-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab("ai_import")}
            className="uyol-card p-6 text-left hover:border-[#1E1E1E] transition-all space-y-3 cursor-pointer group"
          >
            <div className="w-12 h-12 rounded-[12px] bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center">
              <Wand2 className="w-6 h-6" />
            </div>
            <h3 className="text-[16px] font-bold text-[#1E1E1E]">3. Şəkil / Figma Linkindən Yarat</h3>
            <p className="text-[12.5px] text-[#555555] leading-relaxed">
              İstədiyiniz dizaynın şəklini yükləyin və ya Figma linkini yapışdırın — sistem saytı avtomatik hazırlasın.
            </p>
            <div className="text-[12.5px] font-bold text-[#1E1E1E] inline-flex items-center gap-1 pt-1 group-hover:translate-x-0.5 transition-transform">
              <span>Avtomatik yarat</span> <ArrowRight className="w-4 h-4" />
            </div>
          </button>
        </div>
      </div>
    );
  }

  if (!activeSite) {
    return <div className="uyol-card p-8 text-center text-[13px]">Dashboard yüklənir...</div>;
  }

  const siteLeads = leads.filter((l) => l.site_id === activeSite.id);
  const newLeadsCount = siteLeads.filter((l) => l.status === "new").length;
  const views = Number(activeSite.views_count || 0);
  const convRate = views > 0 ? ((siteLeads.length / views) * 100).toFixed(1) : "0.0";
  const sections: any[] = activeSite.sections || [];
  const visibleSections = sections.filter((s) => s.visible !== false).length;

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMeta(true);
    try {
      await apiFetch(`/api/v1/webpage/sites/${activeSite.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          slug: slugDraft.trim(),
          custom_domain: customDomain.trim(),
          seo_title: seoTitle.trim(),
          seo_description: seoDesc.trim(),
        }),
      });
      await onRefresh();
      onNotify("Landing Page ayarları və SEO məlumatları yeniləndi ✓");
    } catch (err: any) {
      onNotify(err?.message || "Ayarlar saxlanılmadı");
    } finally {
      setSavingMeta(false);
    }
  };

  const handleTogglePublish = async () => {
    const nextPub = activeSite.status !== "published";
    await apiFetch(`/api/v1/webpage/sites/${activeSite.id}/publish?publish=${nextPub}`, { method: "POST" });
    await onRefresh();
    onNotify(nextPub ? `Sayt canlı yayıma çıxdı: ${activeSite.public_path}` : "Sayt qaralama rejiminə keçirildi.");
  };

  const handleToggleSectionLive = async (secId: string) => {
    const nextSections = sections.map((s) => (s.id === secId ? { ...s, visible: s.visible === false } : s));
    await apiFetch(`/api/v1/webpage/sites/${activeSite.id}`, {
      method: "PATCH",
      body: JSON.stringify({ sections: nextSections }),
    });
    await onRefresh();
    onNotify("Bölmənin canlı görünüşü yeniləndi.");
  };

  const copyLiveLink = async () => {
    const full = `${window.location.origin}${activeSite.public_path}`;
    try {
      await navigator.clipboard.writeText(full);
      onNotify(`Link kopyalandı: ${full}`);
    } catch {
      onNotify(full);
    }
  };

  return (
    <div className="space-y-5">
      {/* Admin Panel Hero Bar */}
      <div className="rounded-[16px] bg-[#1E1E1E] text-[#F2F2F2] p-5 md:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#DDF32C]/15 text-[#DDF32C] text-[10.5px] font-bold uppercase">
              <LayoutDashboard className="w-3.5 h-3.5" /> Landing Page Admin Paneli
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                activeSite.status === "published" ? "bg-emerald-500/25 text-emerald-300" : "bg-amber-400/25 text-amber-200"
              }`}
            >
              {activeSite.status === "published" ? "● Canlı (Dərc edilib)" : "○ Qaralama"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {sites.length > 1 ? (
              <select
                value={activeSite.id}
                onChange={(e) => setSelectedSiteId(e.target.value)}
                className="bg-white/10 border border-white/20 text-white rounded-[10px] px-3 py-1.5 text-[16px] font-bold cursor-pointer"
              >
                {sites.map((s) => (
                  <option key={s.id} value={s.id} className="text-[#1E1E1E]">
                    {s.title} (/sites/{s.slug})
                  </option>
                ))}
              </select>
            ) : (
              <h2 className="text-[22px] font-bold text-white">{activeSite.title}</h2>
            )}
            <button
              type="button"
              onClick={copyLiveLink}
              className="px-2.5 py-1 rounded-[8px] bg-white/10 hover:bg-white/20 text-[11.5px] font-mono text-[#DDF32C] inline-flex items-center gap-1 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" /> {activeSite.public_path} <Copy className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenBuilder(activeSite.id)}
            className="uyol-btn-primary px-4 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" /> Dizayn Studiyasında Redaktə
          </button>
          <button
            type="button"
            onClick={handleTogglePublish}
            className="px-3.5 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Rocket className="w-3.5 h-3.5 text-[#DDF32C]" />
            {activeSite.status === "published" ? "Yayımı Dayandır" : "Canlı Dərc Et"}
          </button>
          {activeSite.status === "published" && (
            <a
              href={activeSite.public_path}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-2 rounded-[10px] bg-emerald-600 hover:bg-emerald-500 text-white text-[12px] font-semibold inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Canlı Aç
            </a>
          )}
          <button
            type="button"
            onClick={() => downloadApiFile(`/api/v1/webpage/sites/${activeSite.id}/export-html`)}
            className="px-3 py-2 rounded-[10px] bg-white/10 hover:bg-white/20 text-white text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            title="Standalone HTML endir"
          >
            <Download className="w-3.5 h-3.5" /> HTML
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="uyol-card p-4">
          <div className="text-[11px] text-[#555555] font-semibold inline-flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5" /> Ümumi Baxışlar
          </div>
          <div className="text-[24px] font-bold text-[#1E1E1E] mt-1 tabular-nums">{views}</div>
          <div className="text-[11px] text-[#666666] mt-0.5">Canlı səhifə ziyarəti</div>
        </div>
        <div className="uyol-card p-4 cursor-pointer hover:border-[#1E1E1E]" onClick={() => onSelectTab("leads")}>
          <div className="text-[11px] text-[#555555] font-semibold inline-flex items-center gap-1.5">
            <Inbox className="w-3.5 h-3.5" /> Gələn Müraciətlər
          </div>
          <div className="text-[24px] font-bold text-[#1E1E1E] mt-1 tabular-nums">{siteLeads.length}</div>
          <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">{newLeadsCount} yeni cavab gözləyir</div>
        </div>
        <div className="uyol-card p-4">
          <div className="text-[11px] text-[#555555] font-semibold inline-flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5" /> Konversiya Faizi
          </div>
          <div className="text-[24px] font-bold text-[#1E1E1E] mt-1 tabular-nums">{convRate}%</div>
          <div className="text-[11px] text-[#666666] mt-0.5">Müraciət / Baxış nisbəti</div>
        </div>
        <div className="uyol-card p-4">
          <div className="text-[11px] text-[#555555] font-semibold inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" /> Aktiv Bölmələr
          </div>
          <div className="text-[24px] font-bold text-[#1E1E1E] mt-1 tabular-nums">
            {visibleSections} / {sections.length}
          </div>
          <div className="text-[11px] text-[#666666] mt-0.5">Görünən blok sayı</div>
        </div>
      </div>

      {/* Main 2-Column Admin Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 7 cols: Quick SEO/URL Settings + Live Section Visibility */}
        <div className="lg:col-span-7 space-y-5">
          <form onSubmit={handleSaveMeta} className="uyol-card p-5 space-y-3.5 text-[12.5px]">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-[#1E1E1E]">Sayt Ünvanı &amp; SEO Ayarları</h3>
              <button
                type="submit"
                disabled={savingMeta}
                className="uyol-btn-primary px-3.5 py-1.5 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> {savingMeta ? "Saxlanılır..." : "Yadda Saxla"}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#555555] mb-1">URL Slug (/sites/...)</label>
                <input value={slugDraft} onChange={(e) => setSlugDraft(e.target.value)} className="uyol-input w-full px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#555555] mb-1">Xüsusi Domen (istəyə bağlı)</label>
                <input value={customDomain} onChange={(e) => setCustomDomain(e.target.value)} placeholder="məs: azlogistika.az" className="uyol-input w-full px-3 py-2" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#555555] mb-1">SEO Başlıq (Google / Brauzer Tabı)</label>
                <input value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#555555] mb-1">SEO Təsvir (Meta Description)</label>
                <textarea rows={2} value={seoDesc} onChange={(e) => setSeoDesc(e.target.value)} className="uyol-input w-full px-3 py-2" />
              </div>
            </div>
          </form>

          {/* Quick Section Toggles */}
          <div className="uyol-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-[15px] font-bold text-[#1E1E1E]">Bölmələrin Canlı İdarəedilməsi</h3>
                <p className="text-[11.5px] text-[#555555]">İstənilən bölməni 1 kliklə saytda gizlədib-göstərə bilərsiniz.</p>
              </div>
              <button
                type="button"
                onClick={() => onOpenBuilder(activeSite.id)}
                className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] font-semibold cursor-pointer"
              >
                Tam Redaktor →
              </button>
            </div>
            <div className="divide-y divide-[#EFEFEF]">
              {sections.map((s, idx) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-2 text-[12.5px]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-[7px] bg-[#1E1E1E] text-[#DDF32C] text-[11px] font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-semibold text-[#1E1E1E] truncate">
                        {s.type === "custom_block" ? s.data?.name || "Özəl Blok" : s.data?.title || s.data?.headline || s.data?.brand || s.type}
                      </div>
                      <div className="text-[10.5px] text-[#666666] uppercase">{s.type}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleSectionLive(s.id)}
                    className={`px-2.5 py-1 rounded-[8px] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      s.visible !== false
                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                        : "bg-[#F2F2F7] text-[#666666]"
                    }`}
                  >
                    {s.visible !== false ? <><Eye className="w-3 h-3" /> Görünür</> : <><EyeOff className="w-3 h-3" /> Gizlidir</>}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right 5 cols: Live Visual Mini-Preview + Latest Leads */}
        <div className="lg:col-span-5 space-y-5">
          <div className="uyol-card overflow-hidden">
            <div className="px-4 py-2.5 bg-[#1E1E1E] text-white flex items-center justify-between text-[12px]">
              <span className="font-semibold">Canlı Mini Önizləmə</span>
              <button
                type="button"
                onClick={() => onOpenBuilder(activeSite.id)}
                className="text-[#DDF32C] font-semibold hover:underline cursor-pointer"
              >
                Dizaynı dəyiş →
              </button>
            </div>
            <div className="relative h-[260px] overflow-hidden bg-[#F2F2F7]">
              <div className="origin-top-left scale-[0.38] w-[263%] pointer-events-none">
                <WebPageRenderer theme={activeSite.theme || {}} sections={(activeSite.sections || []).slice(0, 4)} />
              </div>
            </div>
          </div>

          <div className="uyol-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[14.5px] font-bold text-[#1E1E1E]">Son Müraciətlər ({siteLeads.length})</h3>
              <button
                type="button"
                onClick={() => onSelectTab("leads")}
                className="text-[12px] font-semibold text-[#1E1E1E] hover:underline cursor-pointer"
              >
                Hamısına bax →
              </button>
            </div>
            {siteLeads.length === 0 ? (
              <div className="text-[12px] text-[#666666] py-4 text-center bg-[#FAFAFC] rounded-[10px]">
                Hələ bu səhifədən müraciət daxil olmayıb.
              </div>
            ) : (
              <div className="space-y-2">
                {siteLeads.slice(0, 4).map((l) => (
                  <div key={l.id} className="p-3 rounded-[10px] bg-[#F6F6FA] text-[12px] flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[#1E1E1E] truncate">{l.full_name}</div>
                      <div className="text-[11px] text-[#555555] truncate">{l.phone || l.email || l.company_name}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[10px] font-semibold shrink-0">
                      {l.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onSelectTab("sites")}
            className="uyol-btn-secondary w-full py-2.5 text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Yeni Landing Page Yarat
          </button>
        </div>
      </div>
    </div>
  );
}
