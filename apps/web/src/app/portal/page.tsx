"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bell, ExternalLink, Package } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { UYolLogo } from "@/design-system/UYolLogo";
import { StatusBadge } from "@/design-system/StatusBadge";

export default function CustomerPortalPage() {
  const [data, setData] = useState<{ shipments: any[]; notifications: any[] }>({
    shipments: [],
    notifications: [],
  });
  const [search, setSearch] = useState("");

  useEffect(() => {
    apiFetch<any>("/api/v1/visibility/portal").then(setData).catch(() => {});
  }, []);

  const filtered = data.shipments.filter(
    (s) =>
      !search.trim() ||
      s.shipment_code.toLowerCase().includes(search.toLowerCase()) ||
      s.tracking_code.toLowerCase().includes(search.toLowerCase()) ||
      s.customer_name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[#F2F2F7]">
      <header className="bg-[#1E1E1E] text-[#F2F2F2] px-6 py-5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <UYolLogo variant="dark" size="md" subtitle="Müştəri Özünəxidmət Portalı" />
          <Link href="/" className="uyol-btn-primary px-4 py-2 text-[12.5px] inline-flex items-center gap-1.5">
            <ArrowLeft className="w-4 h-4" /> ERP İdarəetməsinə Qayıdın
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-6 space-y-6">
        <div className="uyol-card p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-semibold text-[#333333]">Yüklərinizin Canlı Vəziyyəti</h1>
            <p className="text-[12.5px] text-[#3A3A3A]">
              Zəng etmədən bütün aktiv daşımalarınızı, mərhələləri və gömrük statuslarını izləyin.
            </p>
          </div>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="İzləmə kodu və ya şirkət axtarın..."
            className="uyol-input px-4 py-2.5 text-[12.5px] w-72"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-3">
            {filtered.map((s) => (
              <div key={s.tracking_code} className="uyol-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] text-[#666666]">{s.tracking_code} · {s.shipment_code}</div>
                    <h3 className="text-[16px] font-semibold text-[#1E1E1E]">
                      {s.origin} → {s.destination}
                    </h3>
                    <div className="text-[12px] text-[#3A3A3A]">{s.customer_name}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge value={s.status} />
                    <Link
                      href={`/track/${s.tracking_code}`}
                      className="uyol-btn-secondary px-3 py-1.5 text-[11.5px] inline-flex items-center gap-1"
                    >
                      Detal <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11.5px] mb-1">
                    <span>İrəliləyiş</span>
                    <b>{s.progress_percent}% · ETA: {s.eta}</b>
                  </div>
                  <div className="h-2 bg-[#E6E6E6] rounded-full overflow-hidden">
                    <div className="h-full bg-[#1E1E1E]" style={{ width: `${s.progress_percent}%` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-4 uyol-card p-5 h-fit space-y-3">
            <h3 className="text-[15px] font-semibold text-[#333333] inline-flex items-center gap-2">
              <Bell className="w-4 h-4" /> Proaktiv Bildirişlər (WhatsApp / Email)
            </h3>
            <div className="space-y-2.5">
              {data.notifications.map((n) => (
                <div key={n.id} className="p-3 rounded-[10px] bg-[#F2F2F7] text-[12px] space-y-1">
                  <div className="flex justify-between font-semibold text-[#1E1E1E]">
                    <span>{n.channel}</span>
                    <span className="text-[11px] text-[#666666]">{n.reference_code}</span>
                  </div>
                  <div className="text-[#3A3A3A]">{n.message}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
