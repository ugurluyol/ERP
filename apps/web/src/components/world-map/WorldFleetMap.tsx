"use client";

import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import {
  Navigation,
  Phone,
  Play,
  Pause,
  RefreshCw,
  Truck,
  Ship,
  Plane,
  TrainFront,
  Package,
  MapPin,
  Gauge,
  Clock,
} from "lucide-react";
import { StatusBadge } from "@/design-system/StatusBadge";
import { apiFetch, API_BASE } from "@/lib/api";

export interface MapMarker {
  id: string;
  unit_code: string;
  driver_name: string;
  driver_phone: string;
  vehicle_plate: string;
  vehicle_type: string;
  status: string;
  active_trip_code: string;
  active_shipment_code: string;
  origin_name: string;
  destination_name: string;
  eta: string;
  lat: number;
  lng: number;
  speed_kmh: number;
  route_points: [number, number][];
  route_progress: number;
  last_ping_at: string;
}

const MODE_LABELS: Record<string, string> = {
  all: "Hamısı",
  tir: "TIR",
  truck: "Yük maşını",
  van: "U-Send Van",
  vessel: "Dəniz gəmisi",
  aircraft: "Hava kargo",
  rail: "Dəmir yolu",
};

function markerColor(status: string): { bg: string; fg: string; ring: string } {
  if (status === "en_route") return { bg: "#DDF32C", fg: "#1E1E1E", ring: "#1E1E1E" };
  if (status === "delayed") return { bg: "#DC2626", fg: "#FFFFFF", ring: "#991B1B" };
  if (status === "customs_hold") return { bg: "#F59E0B", fg: "#1E1E1E", ring: "#92400E" };
  return { bg: "#1E1E1E", fg: "#F2F2F2", ring: "#333333" };
}

function vehicleSymbol(type: string): string {
  if (type === "vessel") return "🚢";
  if (type === "aircraft") return "✈";
  if (type === "rail") return "🚆";
  if (type === "van") return "🚐";
  return "🚛";
}

export default function WorldFleetMap() {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [markers, setMarkers] = useState<MapMarker[]>([]);
  const [stats, setStats] = useState({ total: 0, en_route: 0, delayed: 0, customs_hold: 0, idle: 0 });
  const [selected, setSelected] = useState<MapMarker | null>(null);
  const [modeFilter, setModeFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [autoLive, setAutoLive] = useState(false);
  const [simulating, setSimulating] = useState(false);

  const loadMarkers = async () => {
    try {
      const res = await apiFetch<{ markers: MapMarker[]; stats: any }>("/api/v1/visibility/map-markers");
      setMarkers(res.markers || []);
      setStats(res.stats || { total: 0, en_route: 0, delayed: 0, customs_hold: 0, idle: 0 });
      if (selected) {
        const updated = (res.markers || []).find((m) => m.unit_code === selected.unit_code);
        if (updated) setSelected(updated);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadMarkers();
    // Subscribe to live WebSocket telemetry updates
    const wsUrl = API_BASE.replace(/^http/, "ws") + "/api/v1/platform/ws/live";
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.event_name === "fleet.telemetry.updated" && msg.payload?.unit_code) {
            setMarkers((prev) =>
              prev.map((m) =>
                m.unit_code === msg.payload.unit_code
                  ? {
                      ...m,
                      lat: msg.payload.current_lat ?? m.lat,
                      lng: msg.payload.current_lng ?? m.lng,
                      speed_kmh: msg.payload.speed_kmh ?? m.speed_kmh,
                      route_progress: msg.payload.route_progress ?? m.route_progress,
                      last_ping_at: msg.payload.last_ping_at ?? m.last_ping_at,
                      status: msg.payload.status ?? m.status,
                    }
                  : m
              )
            );
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // ignore
    }
    return () => {
      ws?.close();
    };
  }, []);

  // Auto-simulate live movement when user toggles Canlı Rejim
  useEffect(() => {
    if (!autoLive) return;
    const id = setInterval(async () => {
      try {
        await apiFetch("/api/v1/fleet/simulate-step", { method: "POST" });
        await loadMarkers();
      } catch {
        // ignore
      }
    }, 3500);
    return () => clearInterval(id);
  }, [autoLive]);

  const handleSimulateOnce = async () => {
    setSimulating(true);
    try {
      await apiFetch("/api/v1/fleet/simulate-step", { method: "POST" });
      await loadMarkers();
    } finally {
      setSimulating(false);
    }
  };

  // Initialize Leaflet World Map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [39.5, 45.0],
      zoom: 4,
      minZoom: 2,
      maxZoom: 18,
      worldCopyJump: true,
    });

    L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
      attribution: "&copy; OpenStreetMap &copy; CARTO",
      subdomains: "abcd",
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  const filteredMarkers = markers.filter((m) => {
    if (modeFilter !== "all" && m.vehicle_type !== modeFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        m.driver_name.toLowerCase().includes(q) ||
        m.vehicle_plate.toLowerCase().includes(q) ||
        m.active_shipment_code.toLowerCase().includes(q) ||
        m.destination_name.toLowerCase().includes(q) ||
        m.origin_name.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Render markers & route polylines on Leaflet
  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    filteredMarkers.forEach((m) => {
      const isSelected = selected?.unit_code === m.unit_code;
      const c = markerColor(m.status);

      // Draw route polyline
      if (m.route_points && m.route_points.length >= 2) {
        L.polyline(m.route_points, {
          color: isSelected ? "#1E1E1E" : "#64748B",
          weight: isSelected ? 3.5 : 1.8,
          opacity: isSelected ? 0.9 : 0.45,
          dashArray: isSelected ? undefined : "6 6",
        }).addTo(group);
      }

      const icon = L.divIcon({
        className: "uyol-map-pin",
        html: `
          <div style="
            display:flex;align-items:center;gap:5px;
            background:${c.bg};color:${c.fg};
            border:2px solid ${isSelected ? "#DDF32C" : c.ring};
            padding:4px 9px;border-radius:999px;
            font-family:Poppins,sans-serif;font-size:11px;font-weight:600;
            white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.22);
            transform:${isSelected ? "scale(1.1)" : "scale(1)"};
          ">
            <span>${vehicleSymbol(m.vehicle_type)}</span>
            <span>${m.driver_name.split(" ")[0]}</span>
          </div>
        `,
        iconSize: [110, 28],
        iconAnchor: [55, 14],
      });

      const mk = L.marker([m.lat, m.lng], { icon }).addTo(group);
      mk.on("click", () => {
        setSelected(m);
        mapRef.current?.flyTo([m.lat, m.lng], Math.max(mapRef.current.getZoom(), 5), { duration: 0.7 });
      });
    });
  }, [filteredMarkers, selected]);

  const focusUnit = (m: MapMarker) => {
    setSelected(m);
    mapRef.current?.flyTo([m.lat, m.lng], 6, { duration: 0.8 });
  };

  const resetWorldView = () => {
    setSelected(null);
    mapRef.current?.flyTo([38.0, 46.0], 3, { duration: 0.8 });
  };

  return (
    <div className="space-y-4">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="uyol-card p-3.5">
          <div className="text-[11px] text-[#3A3A3A]">Qlobal Aktiv Vahidlər</div>
          <div className="text-[22px] font-semibold text-[#1E1E1E] mt-0.5">{stats.total}</div>
        </div>
        <div className="uyol-card p-3.5 border-l-4 border-l-[#DDF32C]">
          <div className="text-[11px] text-[#3A3A3A]">Gedişdədir (On-Route)</div>
          <div className="text-[22px] font-semibold text-[#1E1E1E] mt-0.5">{stats.en_route}</div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] text-[#3A3A3A]">Gecikən Yüklər</div>
          <div className="text-[22px] font-semibold text-red-600 mt-0.5">{stats.delayed}</div>
        </div>
        <div className="uyol-card p-3.5">
          <div className="text-[11px] text-[#3A3A3A]">Gömrük Gözləməsi</div>
          <div className="text-[22px] font-semibold text-amber-600 mt-0.5">{stats.customs_hold}</div>
        </div>
        <div className="uyol-card p-3.5 bg-[#1E1E1E] text-[#F2F2F2] flex flex-col justify-between">
          <div className="text-[11px] text-[#B8B8B8]">Mobil GPS API</div>
          <div className="text-[12px] font-medium text-[#DDF32C] mt-1">POST /api/v1/mobile/telemetry/ping</div>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="uyol-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {Object.entries(MODE_LABELS).map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => setModeFilter(k)}
              className={`px-3 py-1.5 text-[12px] cursor-pointer transition-colors ${
                modeFilter === k ? "uyol-chip-active" : "uyol-chip"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={resetWorldView}
            className="uyol-btn-secondary px-3 py-1.5 text-[12px] cursor-pointer"
          >
            Tam Dünya Görünüşü
          </button>
          <button
            onClick={handleSimulateOnce}
            disabled={simulating}
            className="uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${simulating ? "animate-spin" : ""}`} />
            <span>1 Addım GPS Yenilə</span>
          </button>
          <button
            onClick={() => setAutoLive((v) => !v)}
            className={`${autoLive ? "uyol-btn-dark" : "uyol-btn-primary"} px-3.5 py-1.5 text-[12px] inline-flex items-center gap-1.5 cursor-pointer`}
          >
            {autoLive ? <Pause className="w-3.5 h-3.5 text-[#DDF32C]" /> : <Play className="w-3.5 h-3.5" />}
            <span>{autoLive ? "Canlı İzləmə: AKTİV" : "Canlı İzləməni Başladın"}</span>
          </button>
        </div>
      </div>

      {/* Split Layout: Global World Map + Live Driver Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 uyol-card p-2 relative">
          <div ref={mapContainerRef} className="w-full h-[540px] rounded-[10px] z-0" />
        </div>

        <div className="xl:col-span-4 space-y-3">
          {/* Selected Driver / Vehicle Card */}
          {selected && (
            <div className="rounded-[12px] bg-[#1E1E1E] text-[#F2F2F2] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] text-[#DDF32C] font-medium">
                    {selected.unit_code} · {selected.active_trip_code || "Gediş"}
                  </div>
                  <h4 className="text-[16px] font-semibold text-white">{selected.driver_name}</h4>
                  <div className="text-[12px] text-[#B8B8B8]">{selected.vehicle_plate}</div>
                </div>
                <StatusBadge value={selected.status} />
              </div>

              <div className="p-3 rounded-[10px] bg-white/5 border border-white/10 text-[12.5px] space-y-1.5">
                <div className="flex items-center gap-2 font-medium text-white">
                  <MapPin className="w-4 h-4 text-[#DDF32C]" />
                  <span>
                    {selected.origin_name} → {selected.destination_name}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 text-[11.5px] text-[#D4D4D8]">
                  <span className="inline-flex items-center gap-1">
                    <Gauge className="w-3.5 h-3.5 text-[#DDF32C]" /> {selected.speed_kmh} km/s
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#DDF32C]" /> ETA: {selected.eta}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Package className="w-3.5 h-3.5 text-[#DDF32C]" /> {selected.active_shipment_code || "—"}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-[#DDF32C]" /> {selected.driver_phone || "—"}
                  </span>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-[#B8B8B8] mb-1">
                  <span>Marşrut irəliləyişi</span>
                  <span className="text-[#DDF32C] font-semibold">{Math.round(selected.route_progress * 100)}%</span>
                </div>
                <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#DDF32C] rounded-full transition-all"
                    style={{ width: `${Math.round(selected.route_progress * 100)}%` }}
                  />
                </div>
                <div className="text-[10.5px] text-[#999999] mt-1.5">
                  Koordinat: {selected.lat.toFixed(4)}, {selected.lng.toFixed(4)} · Son ping: {selected.last_ping_at}
                </div>
              </div>
            </div>
          )}

          {/* Drivers List */}
          <div className="uyol-card p-3.5">
            <div className="flex items-center justify-between mb-2.5">
              <h4 className="text-[14px] font-semibold text-[#333333]">
                Sürücülər və Nəqliyyat ({filteredMarkers.length})
              </h4>
            </div>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Sürücü, nömrə və ya şəhər axtarın..."
              className="uyol-input w-full px-3 py-2 text-[12px] mb-3"
            />
            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
              {filteredMarkers.map((m) => (
                <button
                  key={m.unit_code}
                  type="button"
                  onClick={() => focusUnit(m)}
                  className={`w-full text-left p-3 rounded-[10px] border transition-colors cursor-pointer ${
                    selected?.unit_code === m.unit_code
                      ? "bg-[#1E1E1E] text-white border-[#1E1E1E]"
                      : "bg-[#FCFCFC] hover:bg-[#F2F2F7] text-[#333333] border-[#E6E6E6]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium inline-flex items-center gap-1.5">
                      <span>{vehicleSymbol(m.vehicle_type)}</span>
                      <span>{m.driver_name}</span>
                    </span>
                    <StatusBadge value={m.status} />
                  </div>
                  <div
                    className={`text-[11.5px] mt-1 ${
                      selected?.unit_code === m.unit_code ? "text-[#D4D4D8]" : "text-[#3A3A3A]"
                    }`}
                  >
                    {m.origin_name} → {m.destination_name}
                  </div>
                  <div
                    className={`text-[10.5px] mt-1 flex items-center justify-between ${
                      selected?.unit_code === m.unit_code ? "text-[#DDF32C]" : "text-[#666666]"
                    }`}
                  >
                    <span>{m.vehicle_plate}</span>
                    <span>{m.speed_kmh} km/s</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
