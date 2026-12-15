"use client";

import React from "react";
import { Blocks, Check, Layers, Lock, Server } from "lucide-react";
import { apiFetch } from "@/lib/api";

interface ModuleItem {
  key: string;
  name: string;
  short_name: string;
  category: string;
  monthly_price_usd: number;
  description: string;
  microservice_ready: boolean;
  schema_name: string;
  mounted: boolean;
  enabled: boolean;
}

interface BundleItem {
  code: string;
  name: string;
  description: string;
  modules: string[];
  price_usd: number;
}

export function ModulesMarketplaceView({
  modules,
  bundles,
  deploymentMode,
  onReloadModules,
}: {
  modules: ModuleItem[];
  bundles: BundleItem[];
  deploymentMode: string;
  onReloadModules: () => Promise<void>;
}) {
  const toggle = async (key: string, enabled: boolean) => {
    await apiFetch(`/api/v1/platform/modules/${key}`, {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    });
    await onReloadModules();
  };

  const applyBundle = async (bundleCode: string) => {
    await apiFetch("/api/v1/platform/modules/apply-bundle", {
      method: "POST",
      body: JSON.stringify({ bundle_code: bundleCode }),
    });
    await onReloadModules();
  };

  const activeTotal = modules.filter((m) => m.enabled).reduce((s, m) => s + m.monthly_price_usd, 0);

  return (
    <div className="space-y-6">
      {/* Architecture Banner */}
      <div className="rounded-[14px] bg-[#1E1E1E] text-[#F2F2F2] p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-[11px] font-medium text-[#DDF32C]">
            <Server className="w-4 h-4" />
            <span>MİKROSERVİSƏ HAZIR MODULYAR LİSENZİYALAMA · {deploymentMode.toUpperCase()}</span>
          </div>
          <h3 className="text-[20px] font-semibold text-white">
            Modulları Ayrı-Ayrı Satın və İstənilən Zaman Mikroservisə Çıxarın
          </h3>
          <p className="text-[12.5px] text-[#B8B8B8]">
            Hər modul öz PostgreSQL sxeminə (schema-per-module) və sıfır kəsişən kod asılılığına malikdir.
            Aşağıda hər hansı modulu söndürdükdə həm yan menyudan gizlənir, həm də FastAPI endpoint-i <code className="text-[#DDF32C]">403 MODULE_NOT_LICENSED</code> ilə qorunur.
          </p>
        </div>
        <div className="p-4 rounded-[12px] bg-white/5 border border-white/10 text-right min-w-[200px]">
          <div className="text-[11px] text-[#B8B8B8]">Aktiv Paket Dəyəri</div>
          <div className="text-[26px] font-semibold text-[#DDF32C]">{activeTotal} USD<span className="text-[12px] text-[#B8B8B8]">/ay</span></div>
          <div className="text-[11px] text-[#D4D4D8]">{modules.filter((m) => m.enabled).length} / {modules.length} modul aktivdir</div>
        </div>
      </div>

      {/* Ready Commercial Bundles */}
      <div>
        <h4 className="text-[15px] font-semibold text-[#333333] mb-3 inline-flex items-center gap-2">
          <Layers className="w-4 h-4" /> Hazır Satış Paketləri (1 kliklə sınaqdan keçirin)
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {bundles.map((b) => (
            <div key={b.code} className="uyol-card p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-semibold text-[#333333]">{b.name}</span>
                  <span className="text-[13px] font-semibold text-[#1E1E1E]">{b.price_usd} USD</span>
                </div>
                <p className="text-[11.5px] text-[#3A3A3A] mt-1">{b.description}</p>
                <div className="flex flex-wrap gap-1 mt-2.5">
                  {b.modules.map((mk) => (
                    <span key={mk} className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[10px] font-medium text-[#333333]">
                      {mk}
                    </span>
                  ))}
                </div>
              </div>
              <button
                onClick={() => applyBundle(b.code)}
                className="uyol-btn-secondary w-full py-2 text-[12px] hover:bg-[#DDF32C] hover:text-[#1E1E1E] cursor-pointer transition-colors"
              >
                Bu paketi tətbiq edin
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Individual Sellable Modules */}
      <div>
        <h4 className="text-[15px] font-semibold text-[#333333] mb-3 inline-flex items-center gap-2">
          <Blocks className="w-4 h-4" /> 9 Müstəqil Kommersiya Modulu
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {modules.map((m) => (
            <div
              key={m.key}
              className={`uyol-card p-5 flex flex-col justify-between gap-4 transition-all ${
                m.enabled ? "border-[#1E1E1E]/25" : "opacity-75 bg-[#F2F2F7]"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-medium bg-[#F2F2F7] text-[#333333]">
                    {m.category}
                  </span>
                  <span className="text-[13px] font-semibold text-[#1E1E1E]">
                    {m.monthly_price_usd} USD/ay
                  </span>
                </div>
                <h5 className="text-[15px] font-semibold text-[#333333]">{m.name}</h5>
                <p className="text-[12px] text-[#3A3A3A] mt-1.5 leading-relaxed">{m.description}</p>
                <div className="mt-3 text-[11px] text-[#666666] flex items-center gap-3">
                  <span>DB Sxem: <b className="text-[#333333]">{m.schema_name}</b></span>
                  <span>·</span>
                  <span>Mikroservis: <b className="text-[#14532D]">Hazır</b></span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#E6E6E6]">
                <span className="text-[12px] font-medium inline-flex items-center gap-1.5">
                  {m.enabled ? (
                    <>
                      <Check className="w-4 h-4 text-[#14532D]" /> Aktivdir
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4 text-[#666666]" /> Deaktivdir
                    </>
                  )}
                </span>
                <button
                  onClick={() => toggle(m.key, !m.enabled)}
                  className={`px-4 py-1.5 text-[12px] cursor-pointer ${
                    m.enabled ? "uyol-btn-secondary" : "uyol-btn-primary"
                  }`}
                >
                  {m.enabled ? "Söndürün" : "Aktivləşdirin"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
