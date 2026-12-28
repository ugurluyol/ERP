"use client";

import React, { createContext, useContext } from "react";

export type ErpNavArea = "home" | "admin" | "email" | "tasks" | "work" | "tables" | "analytics";

export interface ErpNavTarget {
  area: ErpNavArea;
  tab: string;
  /** Optional carousel slide id inside a multi-slide task page (e.g. "deals", "builder", "templates") */
  slide?: string;
}

export interface ErpNavHistoryEntry {
  area: ErpNavArea;
  tab: string;
  slide?: string;
  title: string;
}

export interface ErpNavigationContextValue {
  navigateTo: (target: ErpNavTarget) => void;
  canNavigateTo: (target: ErpNavTarget) => boolean;
  goBack: () => void;
  previousEntry: ErpNavHistoryEntry | null;
}

const defaultCtx: ErpNavigationContextValue = {
  navigateTo: () => {},
  canNavigateTo: () => false,
  goBack: () => {},
  previousEntry: null,
};

export const ErpNavigationContext = createContext<ErpNavigationContextValue>(defaultCtx);

export function useErpNav(): ErpNavigationContextValue {
  return useContext(ErpNavigationContext);
}

/**
 * Permission-aware contextual in-page link button.
 * Renders ONLY when the active user has access to the target service & permission.
 */
export function ErpLinkButton({
  target,
  className = "uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5 cursor-pointer",
  title,
  children,
}: {
  target: ErpNavTarget;
  className?: string;
  title?: string;
  children: React.ReactNode;
}) {
  const { navigateTo, canNavigateTo } = useErpNav();
  if (!canNavigateTo(target)) return null;
  return (
    <button
      type="button"
      onClick={() => navigateTo(target)}
      className={className}
      title={title}
    >
      {children}
    </button>
  );
}
