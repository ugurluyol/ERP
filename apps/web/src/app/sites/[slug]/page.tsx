"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { WebPageRenderer } from "@/webpage/WebPageRenderer";

export default function PublicLandingPage() {
  const params = useParams();
  const slug = String(params?.slug || "");
  const [site, setSite] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    apiFetch<any>(`/api/v1/webpage/public/${encodeURIComponent(slug)}`)
      .then((res) => setSite(res.site))
      .catch((e) => setError(e?.message || "Səhifə tapılmadı."));
  }, [slug]);

  if (error) {
    return (
      <div className="min-h-screen bg-[#F2F2F7] flex items-center justify-center p-6">
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-8 max-w-md text-center space-y-2">
          <div className="text-2xl font-extrabold text-[#1E1E1E]">404</div>
          <p className="text-sm text-[#6B7280]">{error}</p>
        </div>
      </div>
    );
  }

  if (!site) {
    return (
      <div className="min-h-screen bg-[#1E1E1E] text-[#DDF32C] flex items-center justify-center text-sm font-bold">
        Yüklənir...
      </div>
    );
  }

  return (
    <WebPageRenderer
      theme={site.theme || {}}
      sections={site.sections || []}
      onSubmitLead={async (payload) => {
        const res = await apiFetch<any>(`/api/v1/webpage/public/${encodeURIComponent(slug)}/leads`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
        return res.message || "Müraciətiniz qəbul edildi!";
      }}
    />
  );
}
