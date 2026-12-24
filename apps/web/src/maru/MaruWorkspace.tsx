"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { MARU_API_BASE } from "@/lib/api";

interface MaruWorkspaceProps {
  currentUser: any;
  readOnly?: boolean;
}

export function MaruWorkspace({ currentUser, readOnly = false }: MaruWorkspaceProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const iframeSrc = useMemo(() => {
    const params = new URLSearchParams({
      user: currentUser?.full_name || "U YOL İstifadəçisi",
      email: currentUser?.email || "",
      role: currentUser?.role_code || "owner",
      tenant: currentUser?.tenant_id || "uyol-tenant-01",
      apiBase: MARU_API_BASE,
      ro: readOnly ? "1" : "0",
    });
    return `/maru/index.html?${params.toString()}#home`;
  }, [currentUser?.full_name, currentUser?.email, currentUser?.role_code, currentUser?.tenant_id, readOnly]);

  const sendContext = () => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      {
        type: "MARU_ERP_CTX",
        name: currentUser?.full_name || "U YOL İstifadəçisi",
        email: currentUser?.email || "",
        role: currentUser?.role_code || "owner",
        tenant: currentUser?.tenant_id || "uyol-tenant-01",
        apiBase: MARU_API_BASE,
        ro: readOnly,
      },
      window.location.origin
    );
  };

  useEffect(() => {
    sendContext();
  }, [currentUser, readOnly]);

  return (
    <div className="w-full h-[calc(100vh-76px)] rounded-[14px] overflow-hidden border border-[#E6E6E6] bg-[#F2F2F7]">
      <iframe
        ref={iframeRef}
        src={iframeSrc}
        title="Maru — U YOL ERP Lojistika Sistemi"
        onLoad={sendContext}
        className="w-full h-full border-0 block bg-[#F2F2F7]"
      />
    </div>
  );
}
