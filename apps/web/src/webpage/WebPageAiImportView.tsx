"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Figma,
  Image as ImageIcon,
  LayoutDashboard,
  Pencil,
  Rocket,
  Sparkles,
  Upload,
  Wand2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { WebPageRenderer } from "./WebPageRenderer";

interface WebPageAiImportViewProps {
  onGenerated: (site: any) => Promise<void>;
  onOpenBuilder: (siteId: string) => void;
  onOpenDashboard: () => void;
  onNotify: (msg: string) => void;
}

export function WebPageAiImportView({
  onGenerated,
  onOpenBuilder,
  onOpenDashboard,
  onNotify,
}: WebPageAiImportViewProps) {
  const [mode, setMode] = useState<"image" | "figma">("image");
  const [siteTitle, setSiteTitle] = useState("");
  const [promptNotes, setPromptNotes] = useState("");
  const [figmaUrl, setFigmaUrl] = useState("");
  const [figmaToken, setFigmaToken] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>("");

  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<{ site: any; analysis: any } | null>(null);

  const handleFilePicked = (file: File | null) => {
    setImageFile(file);
    if (file) {
      const reader = new FileReader();
      reader.onload = () => setImagePreviewUrl(String(reader.result || ""));
      reader.readAsDataURL(file);
    } else {
      setImagePreviewUrl("");
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "image" && !imageFile) {
      onNotify("Zəhmət olmasa dizayn şəklini (PNG/JPG/WEBP) yükləyin.");
      return;
    }
    if (mode === "figma" && !figmaUrl.trim()) {
      onNotify("Zəhmət olmasa Figma linkini yapışdırın.");
      return;
    }

    setGenerating(true);
    try {
      const fd = new FormData();
      fd.append("mode", mode);
      fd.append("site_title", siteTitle.trim());
      fd.append("prompt_notes", promptNotes.trim());
      if (mode === "figma") {
        fd.append("figma_url", figmaUrl.trim());
        if (figmaToken.trim()) fd.append("figma_token", figmaToken.trim());
      }
      if (imageFile) {
        fd.append("image_file", imageFile);
      }

      const res = await apiFetch<any>("/api/v1/webpage/generate-from-design", {
        method: "POST",
        body: fd,
      });
      setResult({ site: res.site, analysis: res.analysis });
      await onGenerated(res.site);
      onNotify(`«${res.site.title}» dizaynınız əsasında avtomatik hazırlandı ✓`);
    } catch (err: any) {
      onNotify(err?.message || "Dizayndan səhifə yaradıla bilmədi.");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Dark Brand Hero */}
      <div className="rounded-[16px] bg-[#1E1E1E] text-[#F2F2F2] p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#DDF32C]/15 text-[#DDF32C] text-[11px] font-bold uppercase">
            <Wand2 className="w-3.5 h-3.5" /> ŞƏKİL &amp; FİGMA → AVTOMATİK SAYT
          </div>
          <h2 className="text-[22px] font-bold text-white">
            İstədiyiniz dizaynı şəkil və ya Figma linki ilə verin — sistem hər şeyi hazırlasın
          </h2>
          <p className="text-[12.5px] text-[#CFCFD8] leading-relaxed">
            Dizayn maketinizi (screenshot/mockup) yükləyin və ya Figma fayl linkini yapışdırın. Sistem rəng palitrasını, bölmə quruluşunu və məzmunu analiz edib redaktəyə tam hazır Landing Page yaradır.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Form */}
        <form onSubmit={handleGenerate} className="lg:col-span-5 uyol-card p-5 space-y-4 text-[12.5px]">
          {/* Mode Switcher */}
          <div className="grid grid-cols-2 gap-2 bg-[#F2F2F7] p-1 rounded-[11px]">
            <button
              type="button"
              onClick={() => setMode("image")}
              className={`py-2.5 rounded-[9px] text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                mode === "image" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#444444]"
              }`}
            >
              <ImageIcon className="w-4 h-4" /> Şəkildən Yarat
            </button>
            <button
              type="button"
              onClick={() => setMode("figma")}
              className={`py-2.5 rounded-[9px] text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                mode === "figma" ? "bg-[#1E1E1E] text-[#DDF32C]" : "text-[#444444]"
              }`}
            >
              <Figma className="w-4 h-4" /> Figma Linki
            </button>
          </div>

          <div>
            <label className="block text-[11.5px] font-bold text-[#333333] mb-1">Şirkət / Landing Page Adı</label>
            <input
              value={siteTitle}
              onChange={(e) => setSiteTitle(e.target.value)}
              placeholder="Məs: SilkRoute Logistics MMC"
              className="uyol-input w-full px-3.5 py-2"
            />
          </div>

          {mode === "image" ? (
            <div className="space-y-2">
              <label className="block text-[11.5px] font-bold text-[#333333]">Dizayn Şəkli (PNG / JPG / WEBP) *</label>
              <label className="block border-2 border-dashed border-[#CCCCCC] hover:border-[#1E1E1E] rounded-[12px] p-5 text-center cursor-pointer bg-[#FAFAFC] transition-colors">
                {imagePreviewUrl ? (
                  <div className="space-y-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imagePreviewUrl} alt="Design preview" className="max-h-48 mx-auto rounded-[8px] object-contain shadow-sm" />
                    <div className="text-[11.5px] font-semibold text-emerald-700">{imageFile?.name} (dəyişmək üçün klikləyin)</div>
                  </div>
                ) : (
                  <div className="space-y-2 py-3">
                    <Upload className="w-7 h-7 mx-auto text-[#555555]" />
                    <div className="text-[13px] font-bold text-[#1E1E1E]">Dizayn şəklini seçin və ya buraya sürüşdürün</div>
                    <div className="text-[11px] text-[#666666]">Maksimum 12 MB · PNG, JPG, WEBP</div>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-[11.5px] font-bold text-[#333333] mb-1">Figma Linki *</label>
                <input
                  type="url"
                  value={figmaUrl}
                  onChange={(e) => setFigmaUrl(e.target.value)}
                  placeholder="https://www.figma.com/design/abc123/My-Landing-Page..."
                  className="uyol-input w-full px-3.5 py-2 font-mono text-[11.5px]"
                  required
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-bold text-[#333333] mb-1">
                  Figma Access Token <span className="font-normal text-[#666666]">(istəyə bağlı — dəqiq qat və rəngləri oxumaq üçün)</span>
                </label>
                <input
                  type="password"
                  value={figmaToken}
                  onChange={(e) => setFigmaToken(e.target.value)}
                  placeholder="figd_... (yalnız bu sorğuda istifadə olunur, saxlanılmır)"
                  className="uyol-input w-full px-3.5 py-2 font-mono text-[11.5px]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-bold text-[#333333] mb-1">
                  Əlavə Ekran Görüntüsü (istəyə bağlı)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
                  className="text-[11.5px]"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11.5px] font-bold text-[#333333] mb-1">
              Əlavə Qeydlər / İstəkləriniz (istəyə bağlı)
            </label>
            <textarea
              rows={3}
              value={promptNotes}
              onChange={(e) => setPromptNotes(e.target.value)}
              placeholder="Məs: Türkiyə-Bakı TIR daşımaları üçün tünd fonlu, qiymət cədvəli və WhatsApp müraciət formalı səhifə olsun..."
              className="uyol-input w-full px-3.5 py-2"
            />
          </div>

          <button
            type="submit"
            disabled={generating}
            className="uyol-btn-primary w-full py-3 text-[13.5px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            <span>{generating ? "Dizayn analiz olunur və sayt hazırlanır..." : "Avtomatik Sayt Hazırla"}</span>
          </button>
        </form>

        {/* Right Result Preview */}
        <div className="lg:col-span-7 space-y-4">
          {!result ? (
            <div className="uyol-card p-10 text-center space-y-3 min-h-[420px] flex flex-col items-center justify-center">
              <div className="w-14 h-14 rounded-2xl bg-[#F2F2F7] text-[#1E1E1E] flex items-center justify-center">
                <Wand2 className="w-7 h-7" />
              </div>
              <h3 className="text-[16px] font-bold text-[#1E1E1E]">Avtomatik Hazırlanan Sayt Burada Görünəcək</h3>
              <p className="text-[12.5px] text-[#555555] max-w-md">
                Sol tərəfdən dizayn şəklini yükləyin və ya Figma linkini əlavə edin. Sistem rəngləri, bölmələri və məzmunu hazırlayaraq canlı önizləmə göstərəcək.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Analysis Summary Bar */}
              <div className="uyol-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-[13.5px] font-bold text-emerald-800">
                    <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600" />
                    <span>«{result.site.title}» hazırdır ({result.analysis?.sections_count} bölmə)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(result.analysis?.swatches || []).map((hex: string, i: number) => (
                      <span
                        key={i}
                        className="w-5 h-5 rounded-full border border-black/20"
                        style={{ backgroundColor: hex }}
                        title={hex}
                      />
                    ))}
                  </div>
                </div>

                {(result.analysis?.notes || []).map((n: string, i: number) => (
                  <p key={i} className="text-[12px] text-[#444444]">{n}</p>
                ))}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenBuilder(result.site.id)}
                    className="uyol-btn-primary px-4 py-2 text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Dizayn Studiyasında Aç &amp; Redaktə Et
                  </button>
                  <button
                    type="button"
                    onClick={onOpenDashboard}
                    className="uyol-btn-dark px-4 py-2 text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LayoutDashboard className="w-3.5 h-3.5 text-[#DDF32C]" /> Dashboard-a Keç
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/v1/webpage/sites/${result.site.id}/publish?publish=true`, { method: "POST" });
                      await onGenerated(result.site);
                      onNotify(`Sayt canlı dərc edildi: ${result.site.public_path}`);
                    }}
                    className="px-4 py-2 rounded-[10px] bg-emerald-600 hover:bg-emerald-500 text-white text-[12.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Rocket className="w-3.5 h-3.5" /> Dərhal Canlı Dərc Et
                  </button>
                </div>
              </div>

              {/* Live Visual Preview of Generated Page */}
              <div className="uyol-card overflow-hidden">
                <div className="px-4 py-2.5 bg-[#1E1E1E] text-white text-[12px] font-semibold flex items-center justify-between">
                  <span>Avtomatik Yaradılmış Canlı Önizləmə</span>
                  <span className="font-mono text-[11px] text-[#DDF32C]">{result.site.public_path}</span>
                </div>
                <div className="max-h-[540px] overflow-y-auto">
                  <WebPageRenderer theme={result.site.theme || {}} sections={result.site.sections || []} />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
