"use client";

import React from "react";

interface UYolLogoProps {
  /**
   * Brand Book v1.0 Logo Rules:
   * - dark: "U" in Lime (#DDF32C), "YOL" in White (#FFFFFF) — ONLY on dark background (#1E1E1E)
   * - lime: solid dark (#1E1E1E) on Lime background (#DDF32C)
   * - light: solid dark (#1E1E1E) on Light background (#FCFCFC / #F2F2F7)
   * Strictly NO drop shadows, NO outlines, NO stretching, NEVER lime text on light background.
   */
  variant?: "dark" | "lime" | "light";
  size?: "sm" | "md" | "lg";
  subtitle?: string;
}

export function UYolLogo({ variant = "dark", size = "md", subtitle }: UYolLogoProps) {
  const textSize =
    size === "lg" ? "text-[28px] leading-[32px]" : size === "sm" ? "text-[20px] leading-[24px]" : "text-[24px] leading-[28px]";

  return (
    <div className="inline-flex flex-col select-none">
      <div
        className={`inline-flex items-baseline gap-1.5 font-semibold tracking-[-0.03em] ${textSize}`}
        style={{ minHeight: 24 }}
      >
        <span style={{ color: variant === "dark" ? "#DDF32C" : "#1E1E1E" }}>U</span>
        <span style={{ color: variant === "dark" ? "#FFFFFF" : "#1E1E1E" }}>YOL</span>
      </div>
      {subtitle && (
        <span
          className="text-[11px] font-normal tracking-wide mt-0.5"
          style={{ color: variant === "dark" ? "#A3A3A3" : "#3A3A3A" }}
        >
          {subtitle}
        </span>
      )}
    </div>
  );
}
