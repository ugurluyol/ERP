"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ADMIN_API_BASE } from "@/lib/api";
import {
  LANDING_COPY,
  LANDING_LANGS,
  type LandingLang,
} from "@/landing/landingTranslations";

const LANG_STORAGE_KEY = "uyol-landing-lang";
const VISITOR_STORAGE_KEY = "uyol-landing-vid";
const SESSION_STORAGE_KEY = "uyol-landing-sid";

function randomId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function getOrCreateVisitorId(): string {
  if (typeof window === "undefined") return "";
  try {
    let vid = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    if (!vid) {
      vid = randomId("v");
      window.localStorage.setItem(VISITOR_STORAGE_KEY, vid);
    }
    return vid;
  } catch {
    return "";
  }
}

function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return "";
  try {
    let sid = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!sid) {
      sid = randomId("s");
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, sid);
    }
    return sid;
  } catch {
    return "";
  }
}

function readUtmParams(): { utm_source: string; utm_medium: string; utm_campaign: string } {
  if (typeof window === "undefined") {
    return { utm_source: "", utm_medium: "", utm_campaign: "" };
  }
  try {
    const sp = new URLSearchParams(window.location.search);
    return {
      utm_source: (sp.get("utm_source") || "").slice(0, 120),
      utm_medium: (sp.get("utm_medium") || "").slice(0, 120),
      utm_campaign: (sp.get("utm_campaign") || "").slice(0, 120),
    };
  } catch {
    return { utm_source: "", utm_medium: "", utm_campaign: "" };
  }
}

function detectDeviceClient(): "mobile" | "tablet" | "desktop" {
  if (typeof window === "undefined") return "desktop";
  const w = window.innerWidth;
  if (w <= 640) return "mobile";
  if (w <= 1024) return "tablet";
  return "desktop";
}

export function UYolLandingPage() {
  const [lang, setLang] = useState<LandingLang>("az");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [trips, setTrips] = useState("");
  const [errKey, setErrKey] = useState<
    "" | "eReq" | "eMail" | "ePhone" | "eTrips" | "eSend"
  >("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const formStartedRef = useRef(false);
  const viewedSectionsRef = useRef<Set<string>>(new Set());
  const pageViewSentRef = useRef(false);

  const t = LANDING_COPY[lang];
  const isRtl = lang === "ar";
  const stNow = `6 / 9 · ${t.stages[5]}`;
  const stNext = `→ ${t.stages[6]}`;

  const sendEvent = useCallback(
    (
      eventType:
        | "page_view"
        | "cta_click"
        | "login_click"
        | "section_view"
        | "lang_switch"
        | "form_start",
      opts?: { section?: string; label?: string; langOverride?: LandingLang; useBeacon?: boolean }
    ) => {
      if (typeof window === "undefined") return;
      const utm = readUtmParams();
      const payload = JSON.stringify({
        event_type: eventType,
        visitor_id: getOrCreateVisitorId(),
        session_id: getOrCreateSessionId(),
        path: window.location.pathname || "/",
        lang: (opts?.langOverride || lang).toUpperCase(),
        section: opts?.section || "",
        label: opts?.label || "",
        referrer: (document.referrer || "").slice(0, 400),
        utm_source: utm.utm_source,
        utm_medium: utm.utm_medium,
        utm_campaign: utm.utm_campaign,
        device_type: detectDeviceClient(),
      });
      const url = `${ADMIN_API_BASE}/api/v1/public/landing/events`;
      try {
        if (opts?.useBeacon && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
          const blob = new Blob([payload], { type: "application/json" });
          navigator.sendBeacon(url, blob);
          return;
        }
        fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      } catch {
        // telemetry must never break UX
      }
    },
    [lang]
  );

  // Restore saved language & fire initial page_view once
  useEffect(() => {
    let initial: LandingLang = "az";
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY) as LandingLang | null;
      if (saved && LANDING_COPY[saved]) {
        initial = saved;
        setLang(saved);
      }
    } catch {
      // ignore
    }
    if (!pageViewSentRef.current) {
      pageViewSentRef.current = true;
      sendEvent("page_view", { section: "top", langOverride: initial });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync html lang/dir & document title
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl ? "rtl" : "ltr";
    document.title = `U YOL Logistics — ${t.badge}`;
    return () => {
      document.documentElement.dir = "ltr";
    };
  }, [lang, isRtl, t.badge]);

  // Track section visibility once per session
  useEffect(() => {
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") return;
    const ids = ["funksiyalar", "surucu", "nece", "muraciet"];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            if (id && !viewedSectionsRef.current.has(id)) {
              viewedSectionsRef.current.add(id);
              sendEvent("section_view", { section: id });
            }
          }
        }
      },
      { threshold: 0.25 }
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [sendEvent]);

  const handlePickLang = (nextLang: LandingLang) => {
    if (nextLang === lang) return;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    } catch {
      // ignore
    }
    setLang(nextLang);
    setErrKey("");
    sendEvent("lang_switch", { label: nextLang.toUpperCase(), langOverride: nextLang });
  };

  const handleFormFocus = () => {
    if (!formStartedRef.current) {
      formStartedRef.current = true;
      sendEvent("form_start", { section: "muraciet" });
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (busy) return;
    const co = company.replace(/\s+/g, " ").trim();
    const em = email.trim();
    const ph = phone.trim();
    const tr = String(trips).trim();
    const dg = ph.replace(/\D/g, "");

    if (!co || !em || !ph || !tr) {
      setErrKey("eReq");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) {
      setErrKey("eMail");
      return;
    }
    if (!/^\+?[\d\s().-]+$/.test(ph) || dg.length < 9 || dg.length > 15) {
      setErrKey("ePhone");
      return;
    }
    if (!/^\d{1,6}$/.test(tr) || Number(tr) < 1) {
      setErrKey("eTrips");
      return;
    }

    setBusy(true);
    setErrKey("");
    try {
      const utm = readUtmParams();
      const res = await fetch(`${ADMIN_API_BASE}/api/v1/public/landing/leads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company: co,
          email: em,
          phone: ph,
          trips: Number(tr),
          lang: lang.toUpperCase(),
          source: "logistics.uyol.app",
          utm_source: utm.utm_source,
          utm_medium: utm.utm_medium,
          utm_campaign: utm.utm_campaign,
          referrer: (document.referrer || "").slice(0, 400),
          visitor_id: getOrCreateVisitorId(),
          session_id: getOrCreateSessionId(),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSent(true);
    } catch {
      setErrKey("eSend");
    } finally {
      setBusy(false);
    }
  };

  const handleReset = () => {
    setSent(false);
    setCompany("");
    setEmail("");
    setPhone("");
    setTrips("");
    setErrKey("");
  };

  const stageColor = (index: number) => {
    if (index < 5) return "#1E1E1E";
    if (index === 5) return "#DDF32C";
    return "#E2E2E8";
  };

  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      lang={lang}
      className="uyol-landing-root"
      style={{
        color: "#1E1E1E",
        background: "#F2F2F7",
        lineHeight: 1.55,
        minHeight: "100vh",
      }}
    >
      {/* Scoped layout & responsive rules faithfully preserving the reference structure with U YOL Brand Book v1.0 */}
      <style>{`
        .uyol-landing-root {
          scroll-behavior: smooth;
          font-family: var(--font-poppins), 'Poppins', system-ui, -apple-system, sans-serif;
        }
        .uyol-landing-root a {
          color: #1E1E1E;
        }
        .uyol-landing-root h1,
        .uyol-landing-root h2,
        .uyol-landing-root h3 {
          font-family: var(--font-poppins), 'Poppins', system-ui, -apple-system, sans-serif;
          margin: 0;
          color: #1E1E1E;
        }
        .uyol-landing-root p {
          margin: 0;
        }
        .uyol-landing-root section[id] {
          scroll-margin-top: 12px;
        }
        .uyol-landing-root .uy-lg button {
          min-height: 40px;
          min-width: 44px;
        }
        .uyol-landing-root .uy-hn a {
          display: inline-flex;
          align-items: center;
          min-height: 44px;
          box-sizing: border-box;
        }
        .uyol-landing-root .uy-st1 {
          display: none;
        }
        .uyol-landing-root[lang="ru"] .uy-stl {
          display: none !important;
        }
        .uyol-landing-root[lang="ru"] .uy-st1 {
          display: flex;
        }
        .uyol-landing-root[dir="rtl"] h1,
        .uyol-landing-root[dir="rtl"] h2,
        .uyol-landing-root[dir="rtl"] h3 {
          line-height: 1.35 !important;
          letter-spacing: 0 !important;
        }
        .uyol-landing-root input:focus-visible,
        .uyol-landing-root button:focus-visible,
        .uyol-landing-root a:focus-visible {
          outline: 3px solid #1E1E1E;
          outline-offset: 2px;
        }
        .uyol-landing-root .uy-nav-link:hover {
          color: #000000;
          text-decoration: underline;
          text-underline-offset: 4px;
        }
        .uyol-landing-root .uy-btn-lime {
          background: #DDF32C;
          color: #1E1E1E !important;
          transition: filter 0.15s ease, transform 0.1s ease;
        }
        .uyol-landing-root .uy-btn-lime:hover {
          filter: brightness(0.94);
        }
        .uyol-landing-root .uy-btn-dark {
          background: #1E1E1E;
          color: #F2F2F2 !important;
          transition: opacity 0.15s ease;
        }
        .uyol-landing-root .uy-btn-dark:hover {
          opacity: 0.9;
        }
        .uyol-landing-root .uy-btn-outline {
          border: 1.5px solid #1E1E1E;
          color: #1E1E1E !important;
          background: transparent;
          transition: background-color 0.15s ease;
        }
        .uyol-landing-root .uy-btn-outline:hover {
          background: #E6E6EE;
        }
        @media (max-width: 640px) {
          .uyol-landing-root .uy-hd {
            padding: 12px 16px !important;
            gap: 10px !important;
          }
          .uyol-landing-root .uy-hn {
            gap: 8px !important;
          }
          .uyol-landing-root .uy-hn .uy-nav-link {
            display: none !important;
          }
          .uyol-landing-root .uy-hn .uy-cta,
          .uyol-landing-root .uy-hn .uy-login {
            padding: 8px 13px !important;
            font-size: 13.5px !important;
            min-height: 40px !important;
          }
          .uyol-landing-root .uy-lg {
            justify-content: space-between !important;
            gap: 4px !important;
          }
          .uyol-landing-root .uy-lg button {
            padding: 6px 9px !important;
          }
          .uyol-landing-root .uy-sec {
            padding: 48px 16px !important;
            gap: 28px !important;
          }
          .uyol-landing-root .uy-hero {
            padding: 20px 16px 48px !important;
            gap: 32px !important;
          }
          .uyol-landing-root .uy-hero > div {
            flex-basis: 100% !important;
          }
          .uyol-landing-root .uy-card1 {
            padding: 20px !important;
          }
          .uyol-landing-root .uy-hb {
            flex-direction: column;
          }
          .uyol-landing-root .uy-hb a {
            text-align: center;
            justify-content: center;
          }
          .uyol-landing-root .uy-stl {
            display: none !important;
          }
          .uyol-landing-root .uy-st1 {
            display: flex;
          }
          .uyol-landing-root .uy-mny {
            gap: 8px !important;
          }
          .uyol-landing-root .uy-mny > div {
            flex: 1 1 0 !important;
            min-width: 0;
            padding: 10px !important;
          }
          .uyol-landing-root .uy-mny p + p {
            font-size: 15px !important;
            white-space: nowrap;
          }
          .uyol-landing-root .uy-fc {
            display: grid !important;
            grid-template-columns: 1fr 1fr;
            gap: 24px 16px !important;
          }
          .uyol-landing-root .uy-fc > div > p:first-child {
            font-size: 30px !important;
          }
          .uyol-landing-root .uy-fc > div > p + p {
            font-size: 14px !important;
          }
          .uyol-landing-root .uy-ft {
            gap: 12px !important;
          }
          .uyol-landing-root .uy-ft > div {
            padding: 18px !important;
            display: grid !important;
            grid-template-columns: 28px 1fr;
            gap: 4px 12px !important;
          }
          .uyol-landing-root .uy-ft > div > p {
            grid-column: 2;
          }
          .uyol-landing-root .uy-frm {
            padding: 20px !important;
            flex-basis: 100% !important;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .uyol-landing-root {
            scroll-behavior: auto;
          }
        }
      `}</style>

      {/* HEADER */}
      <header
        className="uy-hd"
        style={{
          maxWidth: 1200,
          margin: "0 auto",
          padding: "20px 24px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        }}
      >
        <a
          href="#top"
          dir="ltr"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            textDecoration: "none",
            fontWeight: 700,
            fontSize: 21,
            letterSpacing: "-0.02em",
            color: "#1E1E1E",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 34,
              height: 34,
              borderRadius: 9,
              background: "#1E1E1E",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <svg width="20" height="20" viewBox="0 0 32 32" aria-hidden="true">
              <path
                d="M5 20h12l3.5-7H25v7"
                stroke="#DDF32C"
                strokeWidth="2.6"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="11" cy="23" r="2.3" fill="#F2F2F2" />
              <circle cx="22" cy="23" r="2.3" fill="#F2F2F2" />
            </svg>
          </span>
          <span>
            U YOL <span style={{ fontWeight: 500, color: "#4A4A55" }}>Logistics</span>
          </span>
        </a>

        <nav
          className="uy-hn"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 16,
            fontSize: 15,
            fontWeight: 500,
          }}
        >
          <a href="#funksiyalar" className="uy-nav-link" style={{ textDecoration: "none" }}>
            {t.nav1}
          </a>
          <a href="#surucu" className="uy-nav-link" style={{ textDecoration: "none" }}>
            {t.nav2}
          </a>
          <a href="#nece" className="uy-nav-link" style={{ textDecoration: "none" }}>
            {t.nav3}
          </a>
          <Link
            href="/login"
            onClick={() =>
              sendEvent("login_click", { section: "header", label: t.login, useBeacon: true })
            }
            className="uy-login uy-btn-outline"
            style={{
              textDecoration: "none",
              padding: "10px 18px",
              borderRadius: 10,
              fontWeight: 600,
            }}
          >
            {t.login}
          </Link>
          <a
            href="#muraciet"
            onClick={() => sendEvent("cta_click", { section: "header", label: t.cta })}
            className="uy-cta uy-btn-dark"
            style={{
              textDecoration: "none",
              padding: "10px 20px",
              borderRadius: 10,
              fontWeight: 600,
            }}
          >
            {t.cta}
          </a>
        </nav>

        {/* 6-language switcher */}
        <div
          role="group"
          aria-label="Language"
          className="uy-lg"
          style={{
            flexBasis: "100%",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "flex-end",
            gap: 6,
          }}
        >
          {LANDING_LANGS.map((L) => {
            const active = L.code === lang;
            return (
              <button
                key={L.code}
                type="button"
                aria-pressed={active}
                onClick={() => handlePickLang(L.code)}
                style={{
                  font: "inherit",
                  fontSize: 13.5,
                  fontWeight: active ? 700 : 600,
                  padding: "6px 12px",
                  borderRadius: 8,
                  border: active ? "1.5px solid #1E1E1E" : "1.5px solid #D2D2DA",
                  background: active ? "#1E1E1E" : "transparent",
                  color: active ? "#DDF32C" : "#1E1E1E",
                  cursor: "pointer",
                }}
              >
                {L.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* HERO SECTION */}
      <section
        id="top"
        className="uy-hero"
        style={{
          maxWidth: 1200,
          margin: "0 auto",
          padding: "36px 24px 80px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 56,
        }}
      >
        <div
          style={{
            flex: "1 1 460px",
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            gap: 24,
          }}
        >
          <div>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13.5,
                fontWeight: 600,
                background: "#DDF32C",
                color: "#1E1E1E",
                padding: "6px 14px",
                borderRadius: 999,
              }}
            >
              {t.badge}
            </span>
          </div>

          <h1
            style={{
              fontSize: "clamp(34px, 7.5vw, 52px)",
              lineHeight: 1.1,
              letterSpacing: "-0.02em",
              fontWeight: 700,
            }}
          >
            {t.h1}
          </h1>

          <p style={{ fontSize: 18, color: "#3A3A44", maxWidth: 560 }}>{t.sub}</p>

          <div
            className="uy-hb"
            style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}
          >
            <a
              href="#muraciet"
              onClick={() => sendEvent("cta_click", { section: "hero", label: t.cta })}
              className="uy-btn-lime"
              style={{
                display: "inline-flex",
                alignItems: "center",
                textDecoration: "none",
                padding: "15px 26px",
                borderRadius: 12,
                fontWeight: 600,
                fontSize: 16,
              }}
            >
              {t.cta}
            </a>
            <Link
              href="/login"
              onClick={() =>
                sendEvent("login_click", { section: "hero", label: t.login, useBeacon: true })
              }
              className="uy-btn-dark"
              style={{
                display: "inline-flex",
                alignItems: "center",
                textDecoration: "none",
                padding: "15px 24px",
                borderRadius: 12,
                fontWeight: 600,
                fontSize: 16,
              }}
            >
              {t.login}
            </Link>
            <a
              href="#nece"
              className="uy-btn-outline"
              style={{
                display: "inline-flex",
                alignItems: "center",
                textDecoration: "none",
                padding: "14px 22px",
                borderRadius: 12,
                fontWeight: 600,
                fontSize: 15.5,
              }}
            >
              {t.nav3}
            </a>
          </div>

          <p style={{ fontSize: 14, color: "#555562" }}>{t.note}</p>
        </div>

        {/* SAMPLE TRIP CARD */}
        <div
          className="uy-card1"
          style={{
            flex: "1 1 480px",
            minWidth: 0,
            boxSizing: "border-box",
            background: "#FCFCFC",
            border: "1px solid #E6E6E6",
            borderRadius: 20,
            padding: 28,
            boxShadow: "0 24px 60px rgba(30, 30, 30, 0.10)",
            display: "flex",
            flexDirection: "column",
            gap: 20,
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
            }}
          >
            <div>
              <p style={{ fontSize: 13, color: "#555562" }}>{t.trip}</p>
              <p style={{ fontSize: 23, fontWeight: 700, color: "#1E1E1E" }}>{t.route}</p>
            </div>
            <span
              style={{
                background: "#1E1E1E",
                color: "#DDF32C",
                fontSize: 13,
                fontWeight: 600,
                padding: "6px 14px",
                borderRadius: 999,
              }}
            >
              {t.onroad}
            </span>
          </div>

          {/* 9-stage progress bar */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(9, minmax(0, 1fr))",
              gap: 6,
            }}
            aria-hidden="true"
          >
            {t.stages.map((_, i) => (
              <div
                key={i}
                style={{
                  height: 8,
                  borderRadius: 4,
                  background: stageColor(i),
                  border: i === 5 ? "1px solid #1E1E1E" : "none",
                }}
              />
            ))}
          </div>

          <div
            className="uy-stl"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(9, minmax(0, 1fr))",
              gap: 4,
              fontSize: 11.5,
              color: "#555562",
              textAlign: "center",
              lineHeight: 1.25,
            }}
          >
            {t.stages.map((label, i) => (
              <span
                key={i}
                style={{
                  fontWeight: i === 5 ? 700 : 400,
                  color: i === 5 ? "#1E1E1E" : "#555562",
                }}
              >
                {label}
              </span>
            ))}
          </div>

          <p
            className="uy-st1"
            style={{ justifyContent: "space-between", gap: 8, fontSize: 14 }}
          >
            <b>{stNow}</b>
            <span style={{ color: "#555562" }}>{stNext}</span>
          </p>

          {/* Driver location box */}
          <div
            style={{
              background: "#F2F2F7",
              borderRadius: 12,
              padding: "14px 16px",
              display: "flex",
              alignItems: "center",
              gap: 12,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: "#1E1E1E",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#DDF32C"
                strokeWidth="2.2"
                aria-hidden="true"
              >
                <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" />
                <circle cx="12" cy="10" r="2.5" />
              </svg>
            </span>
            <div style={{ fontSize: 14 }}>
              <b style={{ color: "#1E1E1E" }}>{t.loc}</b>
              <br />
              <span style={{ color: "#555562" }}>{t.locSub}</span>
            </div>
          </div>

          {/* 3 KPI boxes */}
          <div className="uy-mny" style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            <div
              style={{
                flex: "1 1 120px",
                border: "1px solid #E6E6E6",
                borderRadius: 12,
                padding: "12px 14px",
                background: "#FFFFFF",
              }}
            >
              <p style={{ fontSize: 12, color: "#555562" }}>{t.kp}</p>
              <p style={{ fontSize: 18, fontWeight: 600, color: "#1E1E1E" }}>
                <bdi dir="ltr">2 700 USD</bdi>
              </p>
            </div>
            <div
              style={{
                flex: "1 1 120px",
                border: "1px solid #E6E6E6",
                borderRadius: 12,
                padding: "12px 14px",
                background: "#FFFFFF",
              }}
            >
              <p style={{ fontSize: 12, color: "#555562" }}>{t.ke}</p>
              <p style={{ fontSize: 18, fontWeight: 600, color: "#1E1E1E" }}>
                <bdi dir="ltr">2 069 USD</bdi>
              </p>
            </div>
            <div
              style={{
                flex: "1 1 120px",
                border: "1px solid #E6E6E6",
                borderRadius: 12,
                padding: "12px 14px",
                background: "#FFFFFF",
              }}
            >
              <p style={{ fontSize: 12, color: "#555562" }}>{t.kn}</p>
              <p style={{ fontSize: 18, fontWeight: 700, color: "#1C7A4A" }}>
                <bdi dir="ltr">631 USD</bdi>
              </p>
            </div>
          </div>

          {/* 3 document status rows */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span>{t.d1}</span>
              <span style={{ color: "#1C7A4A", fontWeight: 600 }}>{t.d1v}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span>{t.d2}</span>
              <span style={{ color: "#1C7A4A", fontWeight: 600 }}>{t.d2v}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span>{t.d3}</span>
              <span style={{ color: "#1E1E1E", fontWeight: 600 }}>{t.d3v}</span>
            </div>
          </div>

          <p style={{ fontSize: 12, color: "#555562" }}>{t.sample}</p>
        </div>
      </section>

      {/* DARK FACTS BAND (#1E1E1E + #DDF32C Lime accents) */}
      <section style={{ background: "#1E1E1E", color: "#F2F2F2" }}>
        <div
          className="uy-fc"
          style={{
            maxWidth: 1200,
            margin: "0 auto",
            padding: "48px 24px",
            display: "flex",
            flexWrap: "wrap",
            gap: 32,
          }}
        >
          {t.facts.map(([num, desc], idx) => (
            <div key={idx} style={{ flex: "1 1 220px" }}>
              <p
                style={{
                  fontSize: 38,
                  fontWeight: 700,
                  color: "#DDF32C",
                  lineHeight: 1.15,
                }}
              >
                {num}
              </p>
              <p style={{ fontSize: 15, color: "#D4D4DC", marginTop: 6 }}>{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FEATURES GRID */}
      <section
        id="funksiyalar"
        className="uy-sec"
        style={{
          maxWidth: 1200,
          margin: "0 auto",
          padding: "96px 24px",
          display: "flex",
          flexDirection: "column",
          gap: 44,
        }}
      >
        <div style={{ maxWidth: 700, display: "flex", flexDirection: "column", gap: 14 }}>
          <h2 style={{ fontSize: "clamp(28px, 6.5vw, 40px)", lineHeight: 1.14, fontWeight: 700 }}>
            {t.featH}
          </h2>
          <p style={{ fontSize: 18, color: "#3A3A44" }}>{t.featSub}</p>
        </div>

        <div
          className="uy-ft"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))",
            gap: 20,
          }}
        >
          {t.feats.map(([heading, desc], idx) => (
            <div
              key={idx}
              style={{
                background: "#FCFCFC",
                border: "1px solid #E6E6E6",
                borderRadius: 16,
                padding: 26,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  background: "#1E1E1E",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#DDF32C"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12.5l4.2 4.2L19 7.5" />
                </svg>
              </span>
              <h3 style={{ fontSize: 18.5, lineHeight: 1.3, fontWeight: 600 }}>{heading}</h3>
              <p style={{ color: "#3A3A44", fontSize: 14.5 }}>{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* DRIVER MOBILE APP SECTION */}
      <section id="surucu" style={{ background: "#E8E8F0" }}>
        <div
          className="uy-sec"
          style={{
            maxWidth: 1200,
            margin: "0 auto",
            padding: "96px 24px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 56,
          }}
        >
          {/* Phone Mockup */}
          <div
            style={{
              flex: "0 1 320px",
              margin: "0 auto",
              background: "#1E1E1E",
              borderRadius: 40,
              padding: 14,
              boxShadow: "0 24px 60px rgba(30, 30, 30, 0.22)",
            }}
          >
            <div
              style={{
                background: "#FFFFFF",
                borderRadius: 28,
                padding: "22px 18px",
                display: "flex",
                flexDirection: "column",
                gap: 14,
              }}
            >
              <p style={{ fontSize: 12, color: "#555562" }}>{t.pTask}</p>
              <p style={{ fontSize: 20, fontWeight: 700, color: "#1E1E1E" }}>{t.route}</p>
              <p style={{ fontSize: 13, color: "#3A3A44" }}>{t.pMeta}</p>
              <div
                style={{
                  background: "#DDF32C",
                  color: "#1E1E1E",
                  borderRadius: 14,
                  padding: 15,
                  textAlign: "center",
                  fontWeight: 700,
                  fontSize: 15,
                }}
              >
                {t.pBtn}
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <div
                  style={{
                    flex: 1,
                    border: "1.5px solid #1E1E1E",
                    borderRadius: 12,
                    padding: "11px 6px",
                    textAlign: "center",
                    fontSize: 13,
                    fontWeight: 600,
                    color: "#1E1E1E",
                  }}
                >
                  {t.pCmr}
                </div>
                <div
                  style={{
                    flex: 1,
                    border: "1.5px solid #1E1E1E",
                    borderRadius: 12,
                    padding: "11px 6px",
                    textAlign: "center",
                    fontSize: 13,
                    fontWeight: 600,
                    color: "#1E1E1E",
                  }}
                >
                  {t.pExp}
                </div>
              </div>
              <div
                style={{
                  background: "#F2F2F7",
                  borderRadius: 12,
                  padding: 12,
                  fontSize: 13,
                  color: "#1E1E1E",
                }}
              >
                {t.pRem}
              </div>
              <div
                style={{
                  background: "#F2F2F7",
                  borderRadius: 12,
                  padding: 12,
                  fontSize: 13,
                  color: "#3A3A44",
                }}
              >
                {t.pOff}
              </div>
            </div>
          </div>

          {/* Driver Benefits */}
          <div
            style={{
              flex: "1 1 460px",
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              gap: 20,
            }}
          >
            <h2 style={{ fontSize: "clamp(28px, 6.5vw, 40px)", lineHeight: 1.14, fontWeight: 700 }}>
              {t.drvH}
            </h2>
            <p style={{ fontSize: 18, color: "#3A3A44" }}>{t.drvSub}</p>
            <ul
              style={{
                margin: 0,
                padding: 0,
                listStyle: "none",
                display: "flex",
                flexDirection: "column",
                gap: 14,
                fontSize: 16,
              }}
            >
              {t.drv.map(([bold, rest], idx) => (
                <li
                  key={idx}
                  style={{ display: "flex", gap: 12, alignItems: "baseline" }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      flex: "none",
                      width: 11,
                      height: 11,
                      borderRadius: 3,
                      background: "#1E1E1E",
                      boxShadow: "inset 0 0 0 2.5px #DDF32C",
                    }}
                  />
                  <span>
                    <b>{bold}</b> {rest}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* HOW TO JOIN (3 STEPS) */}
      <section
        id="nece"
        className="uy-sec"
        style={{
          maxWidth: 1200,
          margin: "0 auto",
          padding: "96px 24px 48px",
          display: "flex",
          flexDirection: "column",
          gap: 40,
        }}
      >
        <h2 style={{ fontSize: "clamp(28px, 6.5vw, 40px)", lineHeight: 1.14, fontWeight: 700 }}>
          {t.howH}
        </h2>
        <ol
          style={{
            margin: 0,
            padding: 0,
            listStyle: "none",
            display: "flex",
            flexWrap: "wrap",
            gap: 20,
          }}
        >
          {t.steps.map(([heading, desc], idx) => (
            <li
              key={idx}
              style={{
                flex: "1 1 280px",
                borderTop: "3px solid #1E1E1E",
                paddingTop: 20,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: "#1E1E1E",
                  color: "#DDF32C",
                  fontSize: 20,
                  fontWeight: 700,
                }}
              >
                {idx + 1}
              </span>
              <h3 style={{ fontSize: 20, fontWeight: 600 }}>{heading}</h3>
              <p style={{ color: "#3A3A44", fontSize: 15 }}>{desc}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* APPLICATION FORM (#muraciet) */}
      <section
        id="muraciet"
        className="uy-sec"
        style={{
          maxWidth: 1200,
          margin: "0 auto",
          padding: "48px 24px 96px",
          display: "flex",
          flexWrap: "wrap",
          gap: 48,
          alignItems: "flex-start",
        }}
      >
        <div
          style={{
            flex: "1 1 380px",
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          <h2 style={{ fontSize: "clamp(28px, 6.5vw, 40px)", lineHeight: 1.14, fontWeight: 700 }}>
            {t.formH}
          </h2>
          <p style={{ fontSize: 18, color: "#3A3A44" }}>{t.formSub}</p>

          <div
            style={{
              marginTop: 12,
              padding: "16px 18px",
              borderRadius: 14,
              background: "#FCFCFC",
              border: "1px solid #E6E6E6",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <span style={{ fontSize: 14.5, color: "#3A3A44", fontWeight: 500 }}>
              {t.alreadyHaveAccount}
            </span>
            <Link
              href="/login"
              onClick={() =>
                sendEvent("login_click", {
                  section: "muraciet",
                  label: t.login,
                  useBeacon: true,
                })
              }
              className="uy-btn-dark"
              style={{
                textDecoration: "none",
                padding: "9px 18px",
                borderRadius: 10,
                fontSize: 14,
                fontWeight: 600,
              }}
            >
              {t.login} →
            </Link>
          </div>
        </div>

        <div
          className="uy-frm"
          style={{
            flex: "1 1 460px",
            minWidth: 0,
            boxSizing: "border-box",
            background: "#FCFCFC",
            border: "1px solid #E6E6E6",
            borderRadius: 20,
            padding: 32,
            boxShadow: "0 14px 40px rgba(30, 30, 30, 0.06)",
            display: "flex",
            flexDirection: "column",
            gap: 18,
          }}
        >
          {!sent ? (
            <form
              onSubmit={handleSubmit}
              noValidate
              style={{ display: "flex", flexDirection: "column", gap: 18 }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label htmlFor="f-co" style={{ fontSize: 14, fontWeight: 600 }}>
                  {t.fCo}
                </label>
                <input
                  id="f-co"
                  type="text"
                  autoComplete="organization"
                  dir="auto"
                  maxLength={120}
                  value={company}
                  onFocus={handleFormFocus}
                  onChange={(e) => {
                    setCompany(e.target.value);
                    setErrKey("");
                  }}
                  style={{
                    font: "inherit",
                    fontSize: 16,
                    minHeight: 48,
                    padding: "12px 14px",
                    border: "1px solid #D2D2DA",
                    borderRadius: 10,
                    background: "#FFFFFF",
                    color: "#1E1E1E",
                    width: "100%",
                  }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label htmlFor="f-email" style={{ fontSize: 14, fontWeight: 600 }}>
                  {t.fEmail}
                </label>
                <input
                  id="f-email"
                  type="email"
                  autoComplete="email"
                  dir="ltr"
                  value={email}
                  onFocus={handleFormFocus}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setErrKey("");
                  }}
                  placeholder="name@company.com"
                  style={{
                    font: "inherit",
                    fontSize: 16,
                    minHeight: 48,
                    padding: "12px 14px",
                    border: "1px solid #D2D2DA",
                    borderRadius: 10,
                    background: "#FFFFFF",
                    color: "#1E1E1E",
                    width: "100%",
                  }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label htmlFor="f-tel" style={{ fontSize: 14, fontWeight: 600 }}>
                  {t.fPhone}
                </label>
                <input
                  id="f-tel"
                  type="tel"
                  autoComplete="tel"
                  dir="ltr"
                  value={phone}
                  onFocus={handleFormFocus}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setErrKey("");
                  }}
                  placeholder="+994 50 000 00 00"
                  style={{
                    font: "inherit",
                    fontSize: 16,
                    minHeight: 48,
                    padding: "12px 14px",
                    border: "1px solid #D2D2DA",
                    borderRadius: 10,
                    background: "#FFFFFF",
                    color: "#1E1E1E",
                    width: "100%",
                  }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label htmlFor="f-trips" style={{ fontSize: 14, fontWeight: 600 }}>
                  {t.fTrips}
                </label>
                <input
                  id="f-trips"
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={trips}
                  onFocus={handleFormFocus}
                  onChange={(e) => {
                    setTrips(e.target.value);
                    setErrKey("");
                  }}
                  placeholder="25"
                  aria-describedby="f-trips-h"
                  style={{
                    font: "inherit",
                    fontSize: 16,
                    minHeight: 48,
                    padding: "12px 14px",
                    border: "1px solid #D2D2DA",
                    borderRadius: 10,
                    background: "#FFFFFF",
                    color: "#1E1E1E",
                    width: "100%",
                  }}
                />
                <small id="f-trips-h" style={{ fontSize: 13, color: "#555562" }}>
                  {t.fTripsH}
                </small>
              </div>

              {errKey && (
                <p role="alert" style={{ fontSize: 14, fontWeight: 600, color: "#B3261E" }}>
                  {t[errKey]}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="uy-btn-lime"
                style={{
                  font: "inherit",
                  fontWeight: 700,
                  fontSize: 16,
                  border: 0,
                  minHeight: 52,
                  padding: 16,
                  borderRadius: 12,
                  cursor: busy ? "wait" : "pointer",
                  opacity: busy ? 0.7 : 1,
                }}
              >
                {busy ? t.fBusy : t.fBtn}
              </button>

              <p style={{ fontSize: 13, color: "#555562" }}>{t.fNote}</p>

              <details style={{ fontSize: 13, color: "#555562" }}>
                <summary style={{ cursor: "pointer", fontWeight: 600 }}>{t.privH}</summary>
                <p style={{ paddingTop: 8 }}>{t.privT}</p>
              </details>
            </form>
          ) : (
            <div
              role="status"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 14,
                padding: "8px 0",
              }}
            >
              <svg
                width="44"
                height="44"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#1C7A4A"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M7.5 12.5l3 3 6-6.5" />
              </svg>
              <h3 style={{ fontSize: 24, fontWeight: 700 }}>{t.okH}</h3>
              <p style={{ fontSize: 17, color: "#3A3A44" }}>{t.okT}</p>
              <button
                type="button"
                onClick={handleReset}
                className="uy-btn-outline"
                style={{
                  alignSelf: "flex-start",
                  font: "inherit",
                  fontWeight: 600,
                  fontSize: 15,
                  minHeight: 44,
                  padding: "10px 18px",
                  borderRadius: 10,
                  cursor: "pointer",
                }}
              >
                {t.okAgain}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* FOOTER */}
      <footer style={{ borderTop: "1px solid #DCDCE4" }}>
        <div
          style={{
            maxWidth: 1200,
            margin: "0 auto",
            padding: "32px 24px",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            fontSize: 14,
            color: "#555562",
          }}
        >
          <span dir="ltr">© 2026 U YOL Logistics</span>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <span dir="ltr">logistics.uyol.app</span>
            <Link
              href="/login"
              onClick={() =>
                sendEvent("login_click", {
                  section: "footer",
                  label: t.login,
                  useBeacon: true,
                })
              }
              style={{
                fontWeight: 600,
                color: "#1E1E1E",
                textDecoration: "none",
              }}
            >
              {t.login} →
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
