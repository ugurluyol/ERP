"use client";

import React, { useEffect, useRef, useState } from "react";
import { ROAD_API_BASE, getAuthToken } from "@/lib/api";

interface RoadWorkspaceProps {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  allowedErpTargets?: string[];
  onErpNavigate?: (area: string, tab: string, slide?: string) => void;
  userName: string;
  userEmail?: string;
  userRole?: string;
  tenantId?: string;
  readOnly?: boolean;
  /** Granular Road permissions forwarded to the 6-section Road engine */
  roadPerms?: string[];
  onNotify: (msg: string) => void;
}

const VALID_ROAD_TABS = new Set(["home", "yeni", "reysler", "tir", "avtopark", "soraqca"]);

export function RoadWorkspace({
  activeTab,
  onSelectTab,
  allowedErpTargets,
  onErpNavigate,
  userName,
  userEmail = "",
  userRole = "owner",
  tenantId = "uyol-tenant-01",
  readOnly = false,
  roadPerms,
}: RoadWorkspaceProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const loadedRef = useRef(false);
  const initialTabRef = useRef(VALID_ROAD_TABS.has(activeTab) ? activeTab : "home");
  const [syncBadge, setSyncBadge] = useState<{ text: string; status: string } | null>(null);

  const effectivePerms =
    Array.isArray(roadPerms) && roadPerms.length > 0
      ? roadPerms
      : ["trips_all", "trip_new", "tir", "avtopark", "soraqca"];

  // Build src ONLY from identity/tenant/readOnly (NOT activeTab!) so switching sidebar tasks
  // NEVER reloads the iframe — navigation happens instantaneously via postMessage.
  const params = new URLSearchParams({
    embed: "1",
    user: userName || "UYOL İstifadəçisi",
    email: userEmail,
    role: userRole,
    tenant: tenantId,
    apiBase: ROAD_API_BASE,
    ro: readOnly ? "1" : "0",
    perms: effectivePerms.join(","),
  });
  const iframeSrc = `/road/index.html?${params.toString()}#${initialTabRef.current}`;

  const postToRoad = (payload: Record<string, any>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(payload, window.location.origin);
  };

  const sendContextAndTab = () => {
    loadedRef.current = true;
    postToRoad({
      type: "ROAD_ERP_CTX",
      name: userName || "UYOL İstifadəçisi",
      email: userEmail,
      role: userRole,
      tenant: tenantId,
      apiBase: ROAD_API_BASE,
      authToken: getAuthToken(),
      ro: readOnly,
      perms: effectivePerms,
      erpTargets: allowedErpTargets || [],
    });
    if (activeTab && VALID_ROAD_TABS.has(activeTab)) {
      postToRoad({ type: "ROAD_NAVIGATE", hash: activeTab });
    }
  };

  useEffect(() => {
    if (!loadedRef.current) return;
    postToRoad({
      type: "ROAD_ERP_CTX",
      name: userName || "UYOL İstifadəçisi",
      email: userEmail,
      role: userRole,
      tenant: tenantId,
      apiBase: ROAD_API_BASE,
      authToken: getAuthToken(),
      ro: readOnly,
      perms: effectivePerms,
      erpTargets: allowedErpTargets || [],
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userName, userEmail, userRole, tenantId, readOnly, effectivePerms.join(","), (allowedErpTargets || []).join(",")]);

  useEffect(() => {
    if (!loadedRef.current || !activeTab || !VALID_ROAD_TABS.has(activeTab)) return;
    postToRoad({ type: "ROAD_NAVIGATE", hash: activeTab });
  }, [activeTab]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin || !ev.data) return;
      if (ev.data.type === "ROAD_ROUTE_CHANGED") {
        if (typeof ev.data.navTab === "string" && VALID_ROAD_TABS.has(ev.data.navTab)) {
          onSelectTab(ev.data.navTab);
        }
      } else if (ev.data.type === "ROAD_ERP_NAVIGATE" && onErpNavigate) {
        if (typeof ev.data.area === "string" && typeof ev.data.tab === "string") {
          onErpNavigate(ev.data.area, ev.data.tab, typeof ev.data.slide === "string" ? ev.data.slide : undefined);
        }
      } else if (ev.data.type === "ROAD_SYNC_STATUS") {
        setSyncBadge({ text: String(ev.data.text || ""), status: String(ev.data.status || "mut") });
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onSelectTab, onErpNavigate]);

  return (
    <div className="relative w-full h-[calc(100vh-66px)] bg-[#F2F2F7]">
      <iframe
        ref={iframeRef}
        src={iframeSrc}
        title="Road — UYOL Lojistika"
        onLoad={sendContextAndTab}
        className="w-full h-full border-0 block bg-[#F2F2F7]"
      />
      {syncBadge?.text && (
        <div
          className={`fixed bottom-3 left-3 lg:left-[300px] z-20 px-2.5 py-1 rounded-full text-[11px] font-medium border shadow-xs pointer-events-none ${
            syncBadge.status === "ok"
              ? "bg-emerald-50/95 text-emerald-800 border-emerald-200"
              : syncBadge.status === "warn"
                ? "bg-amber-50/95 text-amber-900 border-amber-200"
                : "bg-[#FCFCFC]/95 text-[#555555] border-[#E6E6E6]"
          }`}
        >
          {syncBadge.text}
        </div>
      )}
    </div>
  );
}
