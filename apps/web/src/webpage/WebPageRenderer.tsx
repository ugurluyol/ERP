"use client";

import React, { useState } from "react";
import { CheckCircle2, ChevronDown, Globe2, Mail, MapPin, Phone, Shield, Truck, Warehouse } from "lucide-react";

export interface WebPageTheme {
  primary_color?: string;
  accent_color?: string;
  accent_text_color?: string;
  bg_color?: string;
  surface_color?: string;
  text_color?: string;
  muted_color?: string;
  button_radius?: string;
}

export interface WebPageSection {
  id: string;
  type: string;
  visible?: boolean;
  bg_mode?: string;
  data: Record<string, any>;
}

interface RendererProps {
  theme: WebPageTheme;
  sections: WebPageSection[];
  editable?: boolean;
  selectedSectionId?: string | null;
  onSelectSection?: (id: string) => void;
  onSubmitLead?: (payload: {
    full_name: string;
    company_name: string;
    phone: string;
    email: string;
    subject: string;
    message: string;
  }) => Promise<string>;
}

function ServiceIcon({ name, color }: { name: string; color: string }) {
  const props = { className: "w-6 h-6", style: { color } };
  if (name === "globe") return <Globe2 {...props} />;
  if (name === "warehouse") return <Warehouse {...props} />;
  if (name === "shield") return <Shield {...props} />;
  return <Truck {...props} />;
}

export function WebPageRenderer({
  theme,
  sections,
  editable = false,
  selectedSectionId = null,
  onSelectSection,
  onSubmitLead,
}: RendererProps) {
  const primary = theme?.primary_color || "#1E1E1E";
  const accent = theme?.accent_color || "#DDF32C";
  const accentText = theme?.accent_text_color || "#1E1E1E";
  const bg = theme?.bg_color || "#F2F2F7";
  const surface = theme?.surface_color || "#FCFCFC";
  const text = theme?.text_color || "#1E1E1E";
  const muted = theme?.muted_color || "#6B7280";
  const radius = theme?.button_radius || "12px";

  const [openFaq, setOpenFaq] = useState<string | null>(null);
  const [leadName, setLeadName] = useState("");
  const [leadCompany, setLeadCompany] = useState("");
  const [leadPhone, setLeadPhone] = useState("");
  const [leadEmail, setLeadEmail] = useState("");
  const [leadMsg, setLeadMsg] = useState("");
  const [leadStatus, setLeadStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const sectionBg = (mode?: string): React.CSSProperties => {
    if (mode === "dark") return { backgroundColor: primary, color: "#FFFFFF" };
    if (mode === "accent") return { backgroundColor: accent, color: accentText };
    if (mode === "surface") return { backgroundColor: surface, color: text };
    return { backgroundColor: bg, color: text };
  };

  const subColor = (mode?: string) => (mode === "dark" ? "rgba(255,255,255,0.78)" : mode === "accent" ? accentText : muted);

  const handleForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editable || !onSubmitLead) {
      setLeadStatus("Önizləmə rejimi: canlı dərc olunduqda müraciətlər ERP-yə düşəcək.");
      return;
    }
    setSubmitting(true);
    try {
      const msg = await onSubmitLead({
        full_name: leadName,
        company_name: leadCompany,
        phone: leadPhone,
        email: leadEmail,
        subject: "Landing Page Sorğusu",
        message: leadMsg,
      });
      setLeadStatus(msg);
      setLeadName("");
      setLeadCompany("");
      setLeadPhone("");
      setLeadEmail("");
      setLeadMsg("");
    } catch (err: any) {
      setLeadStatus(err?.message || "Göndərmək mümkün olmadı.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ backgroundColor: bg, color: text }} className="min-h-full font-sans antialiased">
      {sections
        .filter((s) => editable || s.visible !== false)
        .map((sec) => {
          const d = sec.data || {};
          const mode = sec.bg_mode || "light";
          const isSelected = editable && selectedSectionId === sec.id;
          const isHidden = sec.visible === false;

          const wrapProps = editable
            ? {
                onClick: (e: React.MouseEvent) => {
                  e.stopPropagation();
                  onSelectSection?.(sec.id);
                },
                className: `relative transition-all cursor-pointer ${
                  isSelected ? "ring-4 ring-[#DDF32C] ring-inset z-10" : "hover:ring-2 hover:ring-[#1E1E1E]/30 hover:ring-inset"
                } ${isHidden ? "opacity-40" : ""}`,
              }
            : { className: "relative" };

          return (
            <div key={sec.id} style={sectionBg(mode)} {...wrapProps}>
              {editable && (
                <div
                  className={`absolute top-2 right-2 z-20 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide ${
                    isSelected ? "bg-[#DDF32C] text-[#1E1E1E]" : "bg-black/60 text-white"
                  }`}
                >
                  {sec.type} {isHidden ? "(Gizli)" : ""}
                </div>
              )}

              {/* NAVBAR */}
              {sec.type === "navbar" && (
                <header className="max-w-6xl mx-auto px-5 py-4 flex items-center justify-between gap-4 flex-wrap">
                  <div className="font-extrabold text-lg tracking-tight">{d.brand || "Şirkətiniz"}</div>
                  <nav className="flex items-center gap-5 flex-wrap text-sm font-semibold opacity-90">
                    {(d.links || []).map((l: any, idx: number) => (
                      <a key={idx} href={editable ? undefined : l.href || "#"} className="hover:opacity-70">
                        {l.label}
                      </a>
                    ))}
                  </nav>
                  <a
                    href={editable ? undefined : d.cta_href || "#contact"}
                    style={{ backgroundColor: accent, color: accentText, borderRadius: radius }}
                    className="px-4 py-2 text-xs font-extrabold"
                  >
                    {d.cta_label || "Qiymət al"}
                  </a>
                </header>
              )}

              {/* HERO */}
              {sec.type === "hero" && (
                <section className="max-w-6xl mx-auto px-5 py-16 sm:py-24">
                  <div className={`grid gap-10 items-center ${d.image_url ? "lg:grid-cols-2" : "max-w-3xl"}`}>
                    <div className="space-y-5">
                      {d.badge && (
                        <span
                          style={{ backgroundColor: accent, color: accentText }}
                          className="inline-block px-3.5 py-1 rounded-full text-xs font-extrabold"
                        >
                          {d.badge}
                        </span>
                      )}
                      <h1 className="text-3xl sm:text-5xl font-extrabold leading-tight tracking-tight">
                        {d.headline || "Başlığınızı buraya yazın"}
                      </h1>
                      <p style={{ color: subColor(mode) }} className="text-base sm:text-lg leading-relaxed">
                        {d.subheadline || ""}
                      </p>
                      <div className="flex flex-wrap gap-3 pt-2">
                        {d.primary_cta && (
                          <a
                            href={editable ? undefined : d.primary_href || "#contact"}
                            style={{ backgroundColor: accent, color: accentText, borderRadius: radius }}
                            className="px-6 py-3.5 text-sm font-extrabold shadow-sm"
                          >
                            {d.primary_cta}
                          </a>
                        )}
                        {d.secondary_cta && (
                          <a
                            href={editable ? undefined : d.secondary_href || "#services"}
                            style={{ borderRadius: radius }}
                            className="px-6 py-3.5 text-sm font-bold border border-current opacity-90"
                          >
                            {d.secondary_cta}
                          </a>
                        )}
                      </div>
                      {(d.highlights || []).length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-2">
                          {d.highlights.map((h: string, i: number) => (
                            <span
                              key={i}
                              className="px-3 py-1 rounded-full text-xs font-semibold bg-white/10 border border-current/15"
                            >
                              ✓ {h}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    {d.image_url && (
                      <div className="rounded-2xl overflow-hidden shadow-2xl border border-white/15">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={d.image_url} alt={d.headline || "Hero"} className="w-full h-80 object-cover" />
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* STATS */}
              {sec.type === "stats" && (
                <section className="max-w-6xl mx-auto px-5 py-12">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
                    {(d.items || []).map((it: any, i: number) => (
                      <div key={i}>
                        <div className="text-3xl sm:text-4xl font-extrabold">{it.value}</div>
                        <div className="text-xs sm:text-sm font-semibold opacity-80 mt-1">{it.label}</div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* SERVICES */}
              {sec.type === "services" && (
                <section id="services" className="max-w-6xl mx-auto px-5 py-16 space-y-8">
                  <div className="max-w-2xl">
                    <h2 className="text-2xl sm:text-3xl font-extrabold">{d.title || "Xidmətlərimiz"}</h2>
                    {d.subtitle && <p style={{ color: subColor(mode) }} className="mt-2 text-sm sm:text-base">{d.subtitle}</p>}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {(d.items || []).map((it: any, i: number) => (
                      <div
                        key={i}
                        style={{ backgroundColor: surface, color: text }}
                        className="p-6 rounded-2xl border border-black/10 space-y-2.5 shadow-sm"
                      >
                        <div
                          style={{ backgroundColor: primary }}
                          className="w-11 h-11 rounded-xl grid place-items-center"
                        >
                          <ServiceIcon name={it.icon || "truck"} color={accent} />
                        </div>
                        <h3 className="text-lg font-extrabold">{it.title}</h3>
                        <p style={{ color: muted }} className="text-sm leading-relaxed">{it.desc}</p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* ABOUT */}
              {sec.type === "about" && (
                <section id="about" className="max-w-6xl mx-auto px-5 py-16">
                  <div className={`grid gap-8 items-center ${d.image_url ? "lg:grid-cols-2" : "max-w-3xl"}`}>
                    <div className="space-y-4">
                      <h2 className="text-2xl sm:text-3xl font-extrabold">{d.title || "Haqqımızda"}</h2>
                      <p style={{ color: subColor(mode) }} className="text-sm sm:text-base leading-relaxed">{d.body}</p>
                      <ul className="space-y-2 pt-2">
                        {(d.bullets || []).map((b: string, i: number) => (
                          <li key={i} className="flex items-start gap-2 text-sm font-semibold">
                            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" style={{ color: mode === "dark" ? accent : primary }} />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    {d.image_url && (
                      <div className="rounded-2xl overflow-hidden border border-black/10">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={d.image_url} alt={d.title || "About"} className="w-full h-72 object-cover" />
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* PRICING */}
              {sec.type === "pricing" && (
                <section id="pricing" className="max-w-6xl mx-auto px-5 py-16 space-y-8">
                  <div className="text-center max-w-2xl mx-auto">
                    <h2 className="text-2xl sm:text-3xl font-extrabold">{d.title || "Tariflər"}</h2>
                    {d.subtitle && <p style={{ color: subColor(mode) }} className="mt-2 text-sm">{d.subtitle}</p>}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {(d.plans || []).map((p: any, i: number) => (
                      <div
                        key={i}
                        style={{
                          backgroundColor: p.featured ? primary : surface,
                          color: p.featured ? "#FFFFFF" : text,
                        }}
                        className={`p-6 rounded-2xl border flex flex-col justify-between gap-5 ${
                          p.featured ? "border-transparent shadow-xl" : "border-black/10"
                        }`}
                      >
                        <div className="space-y-3">
                          <div className="font-extrabold text-lg">{p.name}</div>
                          <div className="text-3xl font-extrabold" style={{ color: p.featured ? accent : text }}>
                            {p.price}
                          </div>
                          <div className="text-xs opacity-75">{p.period}</div>
                          <ul className="space-y-2 pt-2 text-sm">
                            {(p.features || []).map((f: string, fi: number) => (
                              <li key={fi}>✓ {f}</li>
                            ))}
                          </ul>
                        </div>
                        <a
                          href={editable ? undefined : "#contact"}
                          style={{
                            backgroundColor: p.featured ? accent : primary,
                            color: p.featured ? accentText : "#FFFFFF",
                            borderRadius: radius,
                          }}
                          className="w-full py-3 text-center text-sm font-extrabold block"
                        >
                          {p.cta || "Seç"}
                        </a>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* TESTIMONIALS */}
              {sec.type === "testimonials" && (
                <section className="max-w-6xl mx-auto px-5 py-16 space-y-8">
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-center">{d.title || "Müştəri Rəyləri"}</h2>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {(d.items || []).map((it: any, i: number) => (
                      <div
                        key={i}
                        style={{ backgroundColor: bg, color: text }}
                        className="p-5 rounded-2xl border border-black/10 space-y-3"
                      >
                        <p className="text-sm italic leading-relaxed">“{it.quote}”</p>
                        <div>
                          <div className="font-extrabold text-sm">{it.name}</div>
                          <div style={{ color: muted }} className="text-xs">{it.company}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* FAQ */}
              {sec.type === "faq" && (
                <section className="max-w-4xl mx-auto px-5 py-16 space-y-6">
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-center">{d.title || "Tez-tez verilən suallar"}</h2>
                  <div className="space-y-3">
                    {(d.items || []).map((it: any, i: number) => {
                      const k = `${sec.id}-${i}`;
                      const isOpen = openFaq === k;
                      return (
                        <div
                          key={k}
                          style={{ backgroundColor: surface, color: text }}
                          className="rounded-2xl border border-black/10 overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              if (editable) return;
                              e.stopPropagation();
                              setOpenFaq(isOpen ? null : k);
                            }}
                            className="w-full px-5 py-4 flex items-center justify-between text-left font-bold text-sm"
                          >
                            <span>{it.q}</span>
                            <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                          </button>
                          {(isOpen || editable) && (
                            <div style={{ color: muted }} className="px-5 pb-4 text-sm leading-relaxed">
                              {it.a}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* CTA BANNER */}
              {sec.type === "cta_banner" && (
                <section className="max-w-5xl mx-auto px-5 py-16 text-center space-y-4">
                  <h2 className="text-2xl sm:text-4xl font-extrabold">{d.title}</h2>
                  <p style={{ color: subColor(mode) }} className="text-sm sm:text-base max-w-xl mx-auto">{d.subtitle}</p>
                  <div className="pt-2">
                    <a
                      href={editable ? undefined : d.button_href || "#contact"}
                      style={{ backgroundColor: accent, color: accentText, borderRadius: radius }}
                      className="inline-block px-7 py-3.5 text-sm font-extrabold"
                    >
                      {d.button_label || "Əlaqə"}
                    </a>
                  </div>
                </section>
              )}

              {/* CONTACT FORM */}
              {sec.type === "contact_form" && (
                <section id="contact" className="max-w-6xl mx-auto px-5 py-16">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                    <div className="space-y-4">
                      <h2 className="text-2xl sm:text-3xl font-extrabold">{d.title || "Bizimlə Əlaqə"}</h2>
                      <p style={{ color: subColor(mode) }} className="text-sm leading-relaxed">{d.subtitle}</p>
                      <div className="space-y-2.5 pt-2 text-sm font-semibold">
                        {d.phone && <div className="flex items-center gap-2"><Phone className="w-4 h-4" /> {d.phone}</div>}
                        {d.email && <div className="flex items-center gap-2"><Mail className="w-4 h-4" /> {d.email}</div>}
                        {d.address && <div className="flex items-center gap-2"><MapPin className="w-4 h-4" /> {d.address}</div>}
                      </div>
                    </div>

                    <form
                      onSubmit={handleForm}
                      onClick={(e) => editable && e.stopPropagation()}
                      style={{ backgroundColor: bg, color: text }}
                      className="p-6 rounded-2xl border border-black/10 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          value={leadName}
                          onChange={(e) => setLeadName(e.target.value)}
                          placeholder="Ad Soyad *"
                          required
                          className="h-11 px-3.5 rounded-xl border border-black/15 bg-white text-sm text-[#1E1E1E]"
                        />
                        <input
                          value={leadCompany}
                          onChange={(e) => setLeadCompany(e.target.value)}
                          placeholder="Şirkət"
                          className="h-11 px-3.5 rounded-xl border border-black/15 bg-white text-sm text-[#1E1E1E]"
                        />
                        <input
                          value={leadPhone}
                          onChange={(e) => setLeadPhone(e.target.value)}
                          placeholder="Telefon"
                          className="h-11 px-3.5 rounded-xl border border-black/15 bg-white text-sm text-[#1E1E1E]"
                        />
                        <input
                          type="email"
                          value={leadEmail}
                          onChange={(e) => setLeadEmail(e.target.value)}
                          placeholder="E-poçt"
                          className="h-11 px-3.5 rounded-xl border border-black/15 bg-white text-sm text-[#1E1E1E]"
                        />
                      </div>
                      <textarea
                        value={leadMsg}
                        onChange={(e) => setLeadMsg(e.target.value)}
                        rows={3}
                        placeholder="Marşrut, yük çəkisi və ya sualınız..."
                        className="w-full p-3.5 rounded-xl border border-black/15 bg-white text-sm text-[#1E1E1E]"
                      />
                      <button
                        type="submit"
                        disabled={submitting}
                        style={{ backgroundColor: accent, color: accentText, borderRadius: radius }}
                        className="w-full py-3.5 text-sm font-extrabold cursor-pointer"
                      >
                        {submitting ? "Göndərilir..." : d.submit_label || "Sorğunu Göndər"}
                      </button>
                      {leadStatus && <div className="text-xs font-bold text-emerald-700">{leadStatus}</div>}
                    </form>
                  </div>
                </section>
              )}

              {/* FOOTER */}
              {sec.type === "footer" && (
                <footer className="max-w-6xl mx-auto px-5 py-10 flex flex-wrap items-center justify-between gap-4 border-t border-white/10">
                  <div>
                    <div className="font-extrabold text-base">{d.brand}</div>
                    <div style={{ color: subColor(mode) }} className="text-xs mt-1">{d.description}</div>
                  </div>
                  <div style={{ color: subColor(mode) }} className="text-xs">{d.copyright}</div>
                </footer>
              )}
            </div>
          );
        })}
    </div>
  );
}
