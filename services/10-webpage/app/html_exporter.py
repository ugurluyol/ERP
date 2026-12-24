from __future__ import annotations

import html
from typing import Any


def _e(val: Any) -> str:
    return html.escape(str(val or ""), quote=True)


def render_standalone_html(site: dict[str, Any], lead_endpoint_url: str = "") -> str:
    """Export a published or draft landing page as a clean, self-contained responsive HTML5 file."""
    theme = site.get("theme") or {}
    primary = _e(theme.get("primary_color", "#1E1E1E"))
    accent = _e(theme.get("accent_color", "#DDF32C"))
    accent_txt = _e(theme.get("accent_text_color", "#1E1E1E"))
    bg = _e(theme.get("bg_color", "#F2F2F7"))
    surface = _e(theme.get("surface_color", "#FCFCFC"))
    text = _e(theme.get("text_color", "#1E1E1E"))
    muted = _e(theme.get("muted_color", "#6B7280"))
    radius = _e(theme.get("button_radius", "12px"))

    title = _e(site.get("seo_title") or site.get("title") or "Landing Page")
    desc = _e(site.get("seo_description") or site.get("tagline") or "")

    blocks_html: list[str] = []
    for sec in site.get("sections") or []:
        if not sec.get("visible", True):
            continue
        t = sec.get("type")
        d = sec.get("data") or {}
        mode = sec.get("bg_mode", "light")
        cls = f"sec sec-{mode}"

        if t == "navbar":
            links = "".join(
                f'<a href="{_e(l.get("href", "#"))}">{_e(l.get("label"))}</a>'
                for l in (d.get("links") or [])
            )
            blocks_html.append(
                f'<header class="{cls} nav"><div class="wrap nav-in">'
                f'<strong class="brand">{_e(d.get("brand"))}</strong>'
                f'<nav>{links}</nav>'
                f'<a class="btn" href="{_e(d.get("cta_href", "#contact"))}">{_e(d.get("cta_label", "Əlaqə"))}</a>'
                f'</div></header>'
            )
        elif t == "hero":
            hl = "".join(f'<span class="chip">{_e(x)}</span>' for x in (d.get("highlights") or []))
            blocks_html.append(
                f'<section class="{cls} hero"><div class="wrap">'
                f'<div class="badge">{_e(d.get("badge"))}</div>'
                f'<h1>{_e(d.get("headline"))}</h1>'
                f'<p class="sub">{_e(d.get("subheadline"))}</p>'
                f'<div class="actions">'
                f'<a class="btn" href="{_e(d.get("primary_href", "#contact"))}">{_e(d.get("primary_cta", "Başla"))}</a>'
                f'<a class="btn ghost" href="{_e(d.get("secondary_href", "#services"))}">{_e(d.get("secondary_cta", "Ətraflı"))}</a>'
                f'</div><div class="chips">{hl}</div></div></section>'
            )
        elif t == "stats":
            items = "".join(
                f'<div class="stat"><b>{_e(i.get("value"))}</b><span>{_e(i.get("label"))}</span></div>'
                for i in (d.get("items") or [])
            )
            blocks_html.append(f'<section class="{cls}"><div class="wrap grid4">{items}</div></section>')
        elif t == "services":
            cards = "".join(
                f'<div class="card"><h3>{_e(i.get("title"))}</h3><p>{_e(i.get("desc"))}</p></div>'
                for i in (d.get("items") or [])
            )
            blocks_html.append(
                f'<section id="services" class="{cls}"><div class="wrap">'
                f'<h2>{_e(d.get("title"))}</h2><p class="sub">{_e(d.get("subtitle"))}</p>'
                f'<div class="grid2">{cards}</div></div></section>'
            )
        elif t == "about":
            buls = "".join(f"<li>✓ {_e(b)}</li>" for b in (d.get("bullets") or []))
            blocks_html.append(
                f'<section id="about" class="{cls}"><div class="wrap">'
                f'<h2>{_e(d.get("title"))}</h2><p class="sub">{_e(d.get("body"))}</p>'
                f'<ul class="buls">{buls}</ul></div></section>'
            )
        elif t == "routes":
            cards = "".join(
                f'<div class="card"><h3>{_e(i.get("from"))} → {_e(i.get("to"))}</h3>'
                f'<div class="price">{_e(i.get("price"))}</div><div class="per">{_e(i.get("days"))} · {_e(i.get("mode"))}</div></div>'
                for i in (d.get("items") or [])
            )
            blocks_html.append(
                f'<section id="routes" class="{cls}"><div class="wrap">'
                f'<h2>{_e(d.get("title"))}</h2><p class="sub">{_e(d.get("subtitle"))}</p>'
                f'<div class="grid2">{cards}</div></div></section>'
            )
        elif t == "gallery":
            gal_cards = []
            for i in (d.get("items") or []):
                img_u = i.get("image_url")
                img_tag = (
                    f'<img src="{_e(img_u)}" style="width:100%;height:180px;object-fit:cover;border-radius:10px;margin-bottom:10px">'
                    if img_u
                    else ""
                )
                gal_cards.append(f'<div class="card">{img_tag}<h3>{_e(i.get("title"))}</h3><p>{_e(i.get("caption"))}</p></div>')
            blocks_html.append(
                f'<section class="{cls}"><div class="wrap"><h2>{_e(d.get("title"))}</h2>'
                f'<p class="sub">{_e(d.get("subtitle"))}</p><div class="grid3">{"".join(gal_cards)}</div></div></section>'
            )
        elif t == "custom_block":
            style_parts = []
            if d.get("bg_color"):
                style_parts.append(f"background:{_e(d.get('bg_color'))}")
            if d.get("text_color"):
                style_parts.append(f"color:{_e(d.get('text_color'))}")
            st_attr = f' style="{";".join(style_parts)}"' if style_parts else ""
            if d.get("layout") == "html_css" and d.get("custom_html"):
                blocks_html.append(f'<section class="{cls}"{st_attr}><div class="wrap">{d.get("custom_html")}</div></section>')
            else:
                btns = "".join(
                    f'<a class="btn {"ghost" if b.get("style") == "outline" else ""}" href="{_e(b.get("href", "#contact"))}">{_e(b.get("label"))}</a>'
                    for b in (d.get("buttons") or [])
                )
                items_html = ""
                if d.get("layout") in ("cards_2", "cards_3") and d.get("items"):
                    grid_cls = "grid2" if d.get("layout") == "cards_2" else "grid3"
                    items_html = f'<div class="{grid_cls}">' + "".join(
                        f'<div class="card"><div class="per">{_e(it.get("tag"))}</div><h3>{_e(it.get("title"))}</h3><p>{_e(it.get("desc"))}</p></div>'
                        for it in (d.get("items") or [])
                    ) + "</div>"
                img_html = (
                    f'<img src="{_e(d.get("image_url"))}" style="width:100%;max-height:360px;object-fit:cover;border-radius:14px;margin-top:16px">'
                    if d.get("image_url")
                    else ""
                )
                badge_html = f'<div class="badge">{_e(d.get("badge"))}</div>' if d.get("badge") else ""
                body_html = f'<p>{_e(d.get("body"))}</p>' if d.get("body") else ""
                actions_html = f'<div class="actions">{btns}</div>' if btns else ""
                blocks_html.append(
                    f'<section class="{cls}"{st_attr}><div class="wrap">'
                    f'{badge_html}<h2>{_e(d.get("title"))}</h2><p class="sub">{_e(d.get("subtitle"))}</p>'
                    f'{body_html}{img_html}{items_html}{actions_html}</div></section>'
                )
        elif t == "pricing":
            plans = "".join(
                f'<div class="card {"feat" if p.get("featured") else ""}">'
                f'<h3>{_e(p.get("name"))}</h3><div class="price">{_e(p.get("price"))}</div>'
                f'<div class="per">{_e(p.get("period"))}</div>'
                f'<ul>{"".join(f"<li>✓ {_e(f)}</li>" for f in (p.get("features") or []))}</ul>'
                f'<a class="btn" href="#contact">{_e(p.get("cta", "Seç"))}</a></div>'
                for p in (d.get("plans") or [])
            )
            blocks_html.append(
                f'<section id="pricing" class="{cls}"><div class="wrap">'
                f'<h2>{_e(d.get("title"))}</h2><p class="sub">{_e(d.get("subtitle"))}</p>'
                f'<div class="grid3">{plans}</div></div></section>'
            )
        elif t == "testimonials":
            items = "".join(
                f'<div class="card"><p>“{_e(i.get("quote"))}”</p><strong>{_e(i.get("name"))}</strong>'
                f'<div class="per">{_e(i.get("company"))}</div></div>'
                for i in (d.get("items") or [])
            )
            blocks_html.append(
                f'<section class="{cls}"><div class="wrap"><h2>{_e(d.get("title"))}</h2>'
                f'<div class="grid3">{items}</div></div></section>'
            )
        elif t == "faq":
            items = "".join(
                f'<details class="card"><summary><strong>{_e(i.get("q"))}</strong></summary><p>{_e(i.get("a"))}</p></details>'
                for i in (d.get("items") or [])
            )
            blocks_html.append(
                f'<section class="{cls}"><div class="wrap"><h2>{_e(d.get("title"))}</h2>'
                f'<div class="stack">{items}</div></div></section>'
            )
        elif t == "cta_banner":
            blocks_html.append(
                f'<section class="{cls} cta"><div class="wrap">'
                f'<h2>{_e(d.get("title"))}</h2><p class="sub">{_e(d.get("subtitle"))}</p>'
                f'<a class="btn" href="{_e(d.get("button_href", "#contact"))}">{_e(d.get("button_label", "Əlaqə"))}</a>'
                f'</div></section>'
            )
        elif t == "contact_form":
            blocks_html.append(
                f'<section id="contact" class="{cls}"><div class="wrap grid2">'
                f'<div><h2>{_e(d.get("title"))}</h2><p class="sub">{_e(d.get("subtitle"))}</p>'
                f'<p><strong>Tel:</strong> {_e(d.get("phone"))}<br><strong>E-poçt:</strong> {_e(d.get("email"))}<br>'
                f'<strong>Ünvan:</strong> {_e(d.get("address"))}</p></div>'
                f'<form class="card" id="leadForm"><input name="full_name" placeholder="Ad Soyad *" required>'
                f'<input name="company_name" placeholder="Şirkət"><input name="phone" placeholder="Telefon">'
                f'<input name="email" type="email" placeholder="E-poçt"><textarea name="message" rows="3" placeholder="Mesaj / Marşrut"></textarea>'
                f'<button class="btn" type="submit">{_e(d.get("submit_label", "Göndər"))}</button>'
                f'<div id="leadMsg" style="font-size:13px;font-weight:700"></div></form></div></section>'
            )
        elif t == "footer":
            blocks_html.append(
                f'<footer class="{cls}"><div class="wrap">'
                f'<strong>{_e(d.get("brand"))}</strong><p class="sub">{_e(d.get("description"))}</p>'
                f'<small>{_e(d.get("copyright"))}</small></div></footer>'
            )

    script = ""
    if lead_endpoint_url:
        script = f"""<script>
const f=document.getElementById('leadForm');
if(f)f.addEventListener('submit',async e=>{{e.preventDefault();const fd=Object.fromEntries(new FormData(f).entries());
try{{const r=await fetch('{_e(lead_endpoint_url)}',{{method:'POST',headers:{{'Content-Type':'application/json'}},body:JSON.stringify(fd)}});
document.getElementById('leadMsg').textContent=r.ok?'Müraciətiniz qəbul edildi! Tezliklə əlaqə saxlayacağıq.':'Göndərmək olmadı.';if(r.ok)f.reset();
}}catch(_){{document.getElementById('leadMsg').textContent='Şəbəkə xətası.';}}}});
</script>"""

    return f"""<!DOCTYPE html>
<html lang="az">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title><meta name="description" content="{desc}">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap">
<style>
:root{{--p:{primary};--a:{accent};--at:{accent_txt};--bg:{bg};--sf:{surface};--tx:{text};--mu:{muted};--rad:{radius}}}
*{{box-sizing:border-box}}body{{margin:0;font-family:Inter,system-ui,sans-serif;background:var(--bg);color:var(--tx);line-height:1.55}}
.wrap{{max-width:1120px;margin:0 auto;padding:0 20px}}.sec{{padding:64px 0}}.sec-dark{{background:var(--p);color:#fff}}.sec-dark .sub{{color:rgba(255,255,255,.78)}}
.sec-surface{{background:var(--sf)}}.sec-accent{{background:var(--a);color:var(--at)}}
.nav{{padding:16px 0;position:sticky;top:0;z-index:20}}.nav-in{{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}}
.nav nav{{display:flex;gap:18px;flex-wrap:wrap}}.nav a{{color:inherit;text-decoration:none;font-weight:600;font-size:14px}}
.hero h1{{font-size:clamp(30px,5vw,52px);line-height:1.1;margin:14px 0}}.sub{{color:var(--mu);max-width:62ch}}
.badge{{display:inline-block;padding:6px 14px;border-radius:999px;background:var(--a);color:var(--at);font-weight:800;font-size:12px}}
.btn{{display:inline-block;padding:12px 22px;border-radius:var(--rad);background:var(--a);color:var(--at);font-weight:800;text-decoration:none;border:0;cursor:pointer;font-size:14px}}
.btn.ghost{{background:transparent;border:1px solid currentColor;color:inherit}}.actions{{display:flex;gap:12px;flex-wrap:wrap;margin-top:22px}}
.chips{{display:flex;gap:10px;flex-wrap:wrap;margin-top:22px}}.chip{{padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.12);font-size:12px;font-weight:600}}
.grid2{{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:18px;margin-top:24px}}
.grid3{{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:18px;margin-top:24px}}
.grid4{{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:18px;text-align:center}}
.stat b{{display:block;font-size:34px;font-weight:800}}.card{{background:var(--sf);color:var(--tx);border:1px solid rgba(0,0,0,.08);border-radius:16px;padding:22px;display:flex;flex-direction:column;gap:10px}}
.card.feat{{border:2px solid var(--p)}}.price{{font-size:28px;font-weight:800}}.per{{font-size:12px;color:var(--mu)}}
.buls{{list-style:none;padding:0;display:grid;gap:8px;font-weight:600}}.stack{{display:grid;gap:12px;margin-top:20px}}
input,textarea{{width:100%;padding:11px 12px;border-radius:10px;border:1px solid #d1d5db;font:inherit}}.cta{{text-align:center}}
</style></head><body>{"".join(blocks_html)}{script}</body></html>"""
