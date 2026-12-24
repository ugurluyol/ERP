"use client";

import React, { useEffect, useRef, useState } from "react";
import { MARU_API_BASE } from "@/lib/api";

interface MaruWorkspaceProps {
  activeTab: string;
  currentUser: any;
  readOnly?: boolean;
  onRouteSync?: (navTab: string) => void;
  onMsgCountChange?: (count: number) => void;
}

export function MaruWorkspace({
  activeTab,
  currentUser,
  readOnly = false,
  onRouteSync,
  onMsgCountChange,
}: MaruWorkspaceProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const loadedRef = useRef(false);
  const initialTabRef = useRef(activeTab || "home");
  const [syncBadge, setSyncBadge] = useState<{ text: string; status: string } | null>(null);

  // Build src ONLY from identity/tenant/readOnly (NOT activeTab!) so switching sidebar tabs
  // NEVER reloads the iframe — navigation happens instantaneously via postMessage.
  const params = new URLSearchParams({
    embed: "1",
    user: currentUser?.full_name || "U YOL İstifadəçisi",
    email: currentUser?.email || "",
    role: currentUser?.role_code || "owner",
    tenant: currentUser?.tenant_id || "uyol-tenant-01",
    apiBase: MARU_API_BASE,
    ro: readOnly ? "1" : "0",
  });
  const iframeSrc = `/maru/index.html?${params.toString()}#${initialTabRef.current}`;

  const postToMaru = (payload: Record<string, any>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(payload, window.location.origin);
  };

  const sendContextAndTab = () => {
    loadedRef.current = true;
    postToMaru({
      type: "MARU_ERP_CTX",
      name: currentUser?.full_name || "U YOL İstifadəçisi",
      email: currentUser?.email || "",
      role: currentUser?.role_code || "owner",
      tenant: currentUser?.tenant_id || "uyol-tenant-01",
      apiBase: MARU_API_BASE,
      ro: readOnly,
    });
    if (activeTab) {
      postToMaru({ type: "MARU_NAVIGATE", hash: activeTab });
    }
  };

  // Instant zero-reload navigation when user clicks any Maru item in the ERP sidebar
  useEffect(() => {
    if (!loadedRef.current || !activeTab) return;
    postToMaru({ type: "MARU_NAVIGATE", hash: activeTab });
  }, [activeTab]);

  // Listen to route changes, unread message count, and DB sync status from Maru
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin || !ev.data) return;
      if (ev.data.type === "MARU_ROUTE_CHANGED") {
        if (typeof ev.data.navTab === "string" && onRouteSync) {
          onRouteSync(ev.data.navTab);
        }
        if (typeof ev.data.msgCount === "number" && onMsgCountChange) {
          onMsgCountChange(ev.data.msgCount);
        }
      } else if (ev.data.type === "MARU_SYNC_STATUS") {
        setSyncBadge({ text: String(ev.data.text || ""), status: String(ev.data.status || "mut") });
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onRouteSync, onMsgCountChange]);

  return (
    <div className="relative w-full h-[calc(100vh-66px)] bg-[#F2F2F7]">
      <iframe
        ref={iframeRef}
        src={iframeSrc}
        title="Maru — U YOL ERP"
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
