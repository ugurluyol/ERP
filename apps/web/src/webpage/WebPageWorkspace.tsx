"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Inbox } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { WebPageSection, WebPageTheme } from "./WebPageRenderer";
import { WebPageDashboardView } from "./WebPageDashboardView";
import { WebPageTemplatesView } from "./WebPageTemplatesView";
import { WebPageDesignStudio } from "./WebPageDesignStudio";
import { WebPageAiImportView } from "./WebPageAiImportView";

interface Props {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  onNotify: (msg: string) => void;
}

const LEAD_STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  new: { label: "Yeni", cls: "bg-[#DDF32C] text-[#1E1E1E]" },
  contacted: { label: "Əlaqə saxlanılıb", cls: "bg-blue-100 text-blue-900" },
  converted: { label: "Müştəriyə çevrilib ✓", cls: "bg-emerald-100 text-emerald-800" },
  archived: { label: "Arxiv", cls: "bg-gray-100 text-gray-600" },
};

export function WebPageWorkspace({ activeTab, onSelectTab, onNotify }: Props) {
  const [catalog, setCatalog] = useState<{ templates: any[]; theme_presets: any[]; block_blueprints: any[] }>({
    templates: [],
    theme_presets: [],
    block_blueprints: [],
  });
  const [sites, setSites] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeSite, setActiveSite] = useState<any>(null);
  const [revisions, setRevisions] = useState<any[]>([]);
  const [themeDraft, setThemeDraft] = useState<WebPageTheme>({});
  const [sectionsDraft, setSectionsDraft] = useState<WebPageSection[]>([]);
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
      onNotify(e?.message || "Web Page servisi yüklənmədi");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openInBuilder = useCallback(
    async (siteId: string) => {
      try {
        const res = await apiFetch<any>(`/api/v1/webpage/sites/${siteId}`);
        setActiveSite(res.site);
        setRevisions(res.revisions || []);
        setThemeDraft(res.site.theme || {});
        setSectionsDraft(res.site.sections || []);
        onSelectTab("builder");
      } catch (e: any) {
        onNotify(e?.message || "Səhifə açılmadı");
      }
    },
    [onSelectTab, onNotify]
  );

  // Auto-load first site when entering builder tab directly
  useEffect(() => {
    if (activeTab === "builder" && !activeSite && sites.length > 0) {
      openInBuilder(sites[0].id);
    }
  }, [activeTab, activeSite, sites, openInBuilder]);

  const handleCreateFromTemplate = async (templateKey: string, title: string, slug: string) => {
    const res = await apiFetch<any>("/api/v1/webpage/sites", {
      method: "POST",
      body: JSON.stringify({
        title,
        slug,
        tagline: "",
        template_key: templateKey,
      }),
    });
    onNotify(`«${res.site.title}» yaradıldı — Dizayn Studiyası açılır!`);
    await loadAll();
    await openInBuilder(res.site.id);
  };

  const handleCreateBlankAndOpen = async () => {
    const name = `Yeni Landing Page ${sites.length + 1}`;
    await handleCreateFromTemplate("blank_canvas", name, "");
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
      onNotify(saveRevision ? "Dizayn və versiya yadda saxlanıldı ✓" : "Dəyişikliklər yadda saxlanıldı ✓");
      if (saveRevision) {
        const det = await apiFetch<any>(`/api/v1/webpage/sites/${activeSite.id}`);
        setRevisions(det.revisions || []);
      }
      await loadAll();
    } catch (err: any) {
      onNotify(err?.message || "Saxlama zamanı xəta");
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
      await loadAll();
    } catch (err: any) {
      onNotify(err?.message || "Status yenilənmədi");
    }
  };

  const handleDeleteSite = async (site: any) => {
    try {
      await apiFetch(`/api/v1/webpage/sites/${site.id}`, { method: "DELETE" });
      if (activeSite?.id === site.id) setActiveSite(null);
      onNotify(`«${site.title}» silindi.`);
      await loadAll();
    } catch (err: any) {
      onNotify(err?.message || "Silmək alınmadı");
    }
  };

  const handleRestoreRevision = async (revId: string) => {
    if (!activeSite) return;
    try {
      const res = await apiFetch<any>(`/api/v1/webpage/sites/${activeSite.id}/revisions/${revId}/restore`, {
        method: "POST",
      });
      setActiveSite(res.site);
      setThemeDraft(res.site.theme || {});
      setSectionsDraft(res.site.sections || []);
      onNotify("Seçilmiş versiya bərpa edildi ✓");
      await loadAll();
    } catch (err: any) {
      onNotify(err?.message || "Versiya bərpa edilmədi");
    }
  };

  const handleLeadStatus = async (leadId: string, status: string) => {
    await apiFetch(`/api/v1/webpage/leads/${leadId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await loadAll();
    onNotify("Müraciət statusu yeniləndi.");
  };

  // TAB 1: DASHBOARD (Landing Page Admin Panel / Empty Onboarding)
  if (activeTab === "dashboard") {
    return (
      <WebPageDashboardView
        sites={sites}
        leads={leads}
        loading={loading}
        onOpenBuilder={openInBuilder}
        onCreateBlankAndOpen={handleCreateBlankAndOpen}
        onSelectTab={onSelectTab}
        onRefresh={loadAll}
        onNotify={onNotify}
      />
    );
  }

  // TAB 2: VISUAL TEMPLATES GALLERY & MY SITES
  if (activeTab === "sites") {
    return (
      <WebPageTemplatesView
        templates={catalog.templates}
        sites={sites}
        onCreateFromTemplate={handleCreateFromTemplate}
        onOpenBuilder={openInBuilder}
        onOpenDashboard={() => onSelectTab("dashboard")}
        onOpenAiImport={() => onSelectTab("ai_import")}
        onTogglePublish={handleTogglePublish}
        onDeleteSite={handleDeleteSite}
      />
    );
  }

  // TAB 3: OVERHAULED VISUAL DESIGN STUDIO
  if (activeTab === "builder") {
    return (
      <WebPageDesignStudio
        sites={sites}
        activeSite={activeSite}
        revisions={revisions}
        themePresets={catalog.theme_presets}
        blockBlueprints={catalog.block_blueprints}
        themeDraft={themeDraft}
        sectionsDraft={sectionsDraft}
        onThemeChange={setThemeDraft}
        onSectionsChange={setSectionsDraft}
        onSelectSite={openInBuilder}
        onCreateBlankSite={handleCreateBlankAndOpen}
        onSaveDesign={handleSaveDesign}
        onTogglePublish={handleTogglePublish}
        onRestoreRevision={handleRestoreRevision}
        onSelectTab={onSelectTab}
        onNotify={onNotify}
        saving={saving}
      />
    );
  }

  // TAB 4: IMAGE / FIGMA -> AUTOMATIC LANDING PAGE GENERATOR
  if (activeTab === "ai_import") {
    return (
      <WebPageAiImportView
        onGenerated={async () => {
          await loadAll();
        }}
        onOpenBuilder={openInBuilder}
        onOpenDashboard={() => onSelectTab("dashboard")}
        onNotify={onNotify}
      />
    );
  }

  // TAB 5: INCOMING LEADS
  return (
    <div className="space-y-4">
      <div className="uyol-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[16px] font-bold text-[#1E1E1E] inline-flex items-center gap-2">
            <Inbox className="w-4.5 h-4.5" /> Gələn Müraciətlər ({leads.length})
          </h3>
          <p className="text-[12px] text-[#555555]">
            Dərc etdiyiniz Landing Page-lərdən gələn bütün qiymət və əlaqə sorğuları burada toplanır.
          </p>
        </div>
      </div>

      <div className="uyol-card overflow-x-auto">
        {leads.length === 0 ? (
          <div className="p-10 text-center text-[13px] text-[#666666]">
            Hələlik heç bir müraciət daxil olmayıb.
          </div>
        ) : (
          <table className="w-full text-left text-[12.5px]">
            <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
              <tr>
                <th className="px-4 py-3">Tarix</th>
                <th className="px-4 py-3">Səhifə</th>
                <th className="px-4 py-3">Ad Soyad / Şirkət</th>
                <th className="px-4 py-3">Əlaqə</th>
                <th className="px-4 py-3">Mesaj</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E6]">
              {leads.map((l) => {
                const st = LEAD_STATUS_LABELS[l.status] || LEAD_STATUS_LABELS.new;
                return (
                  <tr key={l.id} className="hover:bg-[#FAFAFC]">
                    <td className="px-4 py-3 font-mono text-[11.5px] whitespace-nowrap">
                      {String(l.created_at || "").slice(0, 16).replace("T", " ")}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11.5px]">/sites/{l.site_slug}</td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#1E1E1E]">{l.full_name}</div>
                      <div className="text-[11px] text-[#555555]">{l.company_name || "—"}</div>
                    </td>
                    <td className="px-4 py-3 text-[11.5px]">
                      <div>{l.phone || "—"}</div>
                      <div className="text-[#555555]">{l.email || ""}</div>
                    </td>
                    <td className="px-4 py-3 max-w-xs truncate" title={l.message}>
                      {l.message || "—"}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <select
                        value={l.status}
                        onChange={(e) => handleLeadStatus(l.id, e.target.value)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer border-0 ${st.cls}`}
                      >
                        <option value="new">Yeni</option>
                        <option value="contacted">Əlaqə saxlanılıb</option>
                        <option value="converted">Müştəriyə çevrilib</option>
                        <option value="archived">Arxiv</option>
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
