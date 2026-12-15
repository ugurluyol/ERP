"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, MapPin } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { UYolLogo } from "@/design-system/UYolLogo";
import { StatusBadge } from "@/design-system/StatusBadge";

export default function PublicTrackPage() {
  const params = useParams<{ code: string }>();
  const [record, setRecord] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!params?.code) return;
    apiFetch(`/api/v1/public/track/${params.code}`)
      .then(setRecord)
      .catch((e) => setError(e.message));
  }, [params?.code]);

  return (
    <div className="min-h-screen bg-[#F2F2F7]">
      <header className="bg-[#1E1E1E] text-white px-6 py-5">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <UYolLogo variant="dark" size="md" subtitle="Canlı Yük İzləmə" />
          <Link href="/portal" className="text-[12px] text-[#DDF32C] hover:underline">
            Müştəri Portalı →
          </Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-6">
        {error && (
          <div className="uyol-card p-6 text-center text-red-600 text-[14px]">
            İzləmə kodu tapılmadı: {params?.code}
          </div>
        )}
        {record && (
          <div className="uyol-card p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-[11.5px] text-[#666666]">{record.tracking_code} · {record.shipment_code}</div>
                <h1 className="text-[24px] font-semibold text-[#1E1E1E] mt-1">
                  {record.origin} → {record.destination}
                </h1>
                <div className="text-[13px] text-[#3A3A3A] mt-0.5">{record.customer_name}</div>
              </div>
              <StatusBadge value={record.status} />
            </div>

            <div className="p-4 rounded-[12px] bg-[#1E1E1E] text-[#F2F2F2] flex flex-wrap justify-between gap-3">
              <div>
                <div className="text-[11px] text-[#B8B8B8]">Təxmini Çatma (ETA)</div>
                <div className="text-[16px] font-semibold text-[#DDF32C]">{record.eta}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#B8B8B8]">İrəliləyiş</div>
                <div className="text-[16px] font-semibold">{record.progress_percent}%</div>
              </div>
              <div>
                <div className="text-[11px] text-[#B8B8B8]">Last Free Day</div>
                <div className="text-[16px] font-semibold">{record.last_free_day || "—"}</div>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-[14px] font-semibold text-[#333333]">Marşrut Mərhələləri</h3>
              {(record.milestones || []).map((m: any, idx: number) => (
                <div key={idx} className="flex items-start gap-3 p-3 rounded-[10px] bg-[#F2F2F7]">
                  <CheckCircle2 className="w-4 h-4 text-[#1E1E1E] mt-0.5 shrink-0" />
                  <div>
                    <div className="text-[13px] font-semibold text-[#1E1E1E]">{m.stage}</div>
                    <div className="text-[11.5px] text-[#3A3A3A] inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3" /> {m.location} · {m.timestamp}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
