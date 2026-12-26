"use client";

import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export interface CarouselSlide {
  id: string;
  label: string;
  description?: string;
  render: () => React.ReactNode;
}

/**
 * In-page horizontal Carousel Switcher for "1 Tapşırıq = 1 Səhifə" workflows.
 * - When a task page has 2+ related sub-screens (e.g. Müqavilələr ↔ Şablon Studiyası),
 *   users switch smoothly using arrows or pill tabs WITHOUT leaving the task page.
 * - If the user only has permission for 1 slide, the carousel header hides automatically.
 */
export function TaskPageCarousel({
  slides,
  initialSlideId,
  requestedSlide,
}: {
  slides: CarouselSlide[];
  initialSlideId?: string;
  requestedSlide?: { id: string; tick: number } | null;
}) {
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (requestedSlide?.id) {
      const idx = slides.findIndex((s) => s.id === requestedSlide.id);
      if (idx >= 0) {
        setActiveIdx(idx);
        return;
      }
    }
    if (initialSlideId) {
      const idx = slides.findIndex((s) => s.id === initialSlideId);
      if (idx >= 0) {
        setActiveIdx(idx);
        return;
      }
    }
    setActiveIdx((prev) => (prev < slides.length ? prev : 0));
  }, [initialSlideId, requestedSlide?.id, requestedSlide?.tick, slides.length]);

  if (slides.length === 0) return null;
  const safeIdx = activeIdx < slides.length ? activeIdx : 0;
  const current = slides[safeIdx];

  if (slides.length === 1) {
    return <>{current.render()}</>;
  }

  const goPrev = () => setActiveIdx((i) => (i <= 0 ? slides.length - 1 : i - 1));
  const goNext = () => setActiveIdx((i) => (i >= slides.length - 1 ? 0 : i + 1));

  return (
    <div className="space-y-4">
      {/* Carousel Switcher Bar */}
      <div className="uyol-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={goPrev}
            className="w-8 h-8 rounded-[9px] bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[#1E1E1E] inline-flex items-center justify-center transition-colors cursor-pointer"
            title="Əvvəlki bölmə"
            aria-label="Əvvəlki bölmə"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5 flex-wrap">
            {slides.map((s, idx) => {
              const isAct = idx === safeIdx;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`px-3.5 py-1.5 rounded-[9px] text-[12px] font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                    isAct
                      ? "bg-[#1E1E1E] text-[#DDF32C] shadow-xs"
                      : "bg-[#F2F2F7] text-[#333333] hover:bg-[#E6E6EE]"
                  }`}
                >
                  <span
                    className={`w-4.5 h-4.5 rounded-full text-[10px] font-bold inline-flex items-center justify-center ${
                      isAct ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-white text-[#555555]"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={goNext}
            className="w-8 h-8 rounded-[9px] bg-[#F2F2F7] hover:bg-[#1E1E1E] hover:text-[#DDF32C] text-[#1E1E1E] inline-flex items-center justify-center transition-colors cursor-pointer"
            title="Növbəti bölmə"
            aria-label="Növbəti bölmə"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11.5px] text-[#555555]">
          {current.description && <span className="hidden sm:inline">{current.description}</span>}
          <span className="px-2 py-0.5 rounded-full bg-[#F2F2F7] font-mono font-semibold text-[#1E1E1E]">
            {safeIdx + 1} / {slides.length}
          </span>
        </div>
      </div>

      {/* Active Slide Content */}
      <div key={current.id}>{current.render()}</div>
    </div>
  );
}
