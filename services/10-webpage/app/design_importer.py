from __future__ import annotations

import base64
import json
import os
import re
import struct
import zlib
from copy import deepcopy
from typing import Any, Optional
from urllib.parse import unquote, urlparse
from uuid import uuid4

import httpx

from app.templates_catalog import BLOCK_BLUEPRINTS, _blk, get_theme_by_key


def _hex(r: int, g: int, b: int) -> str:
    return f"#{max(0, min(255, int(r))):02X}{max(0, min(255, int(g))):02X}{max(0, min(255, int(b))):02X}"


def _luminance(r: int, g: int, b: int) -> float:
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def _saturation(r: int, g: int, b: int) -> float:
    mx = max(r, g, b)
    mn = min(r, g, b)
    return 0.0 if mx == 0 else (mx - mn) / float(mx)


def _contrast_text(hex_color: str) -> str:
    h = hex_color.lstrip("#")
    if len(h) != 6:
        return "#1E1E1E"
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    return "#1E1E1E" if _luminance(r, g, b) > 145 else "#FFFFFF"


def _sample_rgb_from_image(raw: bytes) -> list[tuple[int, int, int]]:
    """
    Lightweight palette sampler: uses Pillow if installed, otherwise samples
    PNG IDAT scanlines or raw bytes heuristically without crashing on any format.
    """
    try:
        from io import BytesIO
        from PIL import Image  # type: ignore

        im = Image.open(BytesIO(raw)).convert("RGB")
        im.thumbnail((64, 64))
        return list(im.getdata())
    except Exception:
        pass

    # Pure-Python PNG fallback (8-bit RGB/RGBA)
    if raw[:8] == b"\x89PNG\r\n\x1a\n":
        try:
            pos = 8
            w = h = 0
            color_type = 2
            idat = bytearray()
            while pos + 8 <= len(raw):
                length = struct.unpack(">I", raw[pos : pos + 4])[0]
                ctype = raw[pos + 4 : pos + 8]
                chunk = raw[pos + 8 : pos + 8 + length]
                pos += 12 + length
                if ctype == b"IHDR" and len(chunk) >= 10:
                    w, h = struct.unpack(">II", chunk[:8])
                    color_type = chunk[9]
                elif ctype == b"IDAT":
                    idat.extend(chunk)
                elif ctype == b"IEND":
                    break
            if w > 0 and h > 0 and color_type in (2, 6):
                bpp = 3 if color_type == 2 else 4
                decompressed = zlib.decompress(bytes(idat))
                stride = w * bpp + 1
                step_y = max(1, h // 24)
                step_x = max(1, w // 24)
                pts: list[tuple[int, int, int]] = []
                for y in range(0, h, step_y):
                    row_start = y * stride
                    if row_start + stride > len(decompressed):
                        break
                    for x in range(0, w, step_x):
                        px = row_start + 1 + x * bpp
                        if px + 2 < len(decompressed):
                            pts.append((decompressed[px], decompressed[px + 1], decompressed[px + 2]))
                if pts:
                    return pts
        except Exception:
            pass
    return []


def extract_theme_from_image(raw: bytes) -> tuple[dict[str, Any], list[str]]:
    """Extracts a clean theme token dictionary + hex swatches from uploaded design image bytes."""
    pts = _sample_rgb_from_image(raw)
    if not pts:
        theme = get_theme_by_key("uyol_lime")
        return theme, [theme["primary_color"], theme["accent_color"], theme["bg_color"], theme["surface_color"]]

    # Quantize pixels into 32-step buckets
    buckets: dict[tuple[int, int, int], int] = {}
    for r, g, b in pts:
        key = ((r // 24) * 24, (g // 24) * 24, (b // 24) * 24)
        buckets[key] = buckets.get(key, 0) + 1

    ranked = sorted(buckets.items(), key=lambda kv: -kv[1])
    top_colors = [c for c, _ in ranked[:12]]

    avg_lum = sum(_luminance(r, g, b) for r, g, b in pts) / max(1, len(pts))
    is_dark_design = avg_lum < 110

    # Pick most vibrant color for accent
    vibrant = sorted(top_colors, key=lambda c: -(_saturation(*c) * (1.0 - abs(_luminance(*c) - 145) / 255.0)))
    accent_rgb = vibrant[0] if vibrant and _saturation(*vibrant[0]) > 0.25 else (221, 243, 44)
    accent_hex = _hex(*accent_rgb)

    # Pick darkest color for primary
    darkest = sorted(top_colors, key=lambda c: _luminance(*c))[0]
    primary_hex = _hex(*darkest) if _luminance(*darkest) < 90 else "#1E1E1E"

    # Pick lightest color for bg/surface if light design
    lightest = sorted(top_colors, key=lambda c: -_luminance(*c))[0]
    bg_hex = "#111318" if is_dark_design else (_hex(*lightest) if _luminance(*lightest) > 220 else "#F2F2F7")
    surface_hex = "#1B1F27" if is_dark_design else "#FCFCFC"
    text_hex = "#F8FAFC" if is_dark_design else "#1E1E1E"
    muted_hex = "#9CA3AF" if is_dark_design else "#52525B"

    theme = {
        "key": "imported_design",
        "name": "Dizayndan Avtomatik Tema",
        "primary_color": primary_hex,
        "accent_color": accent_hex,
        "accent_text_color": _contrast_text(accent_hex),
        "bg_color": bg_hex,
        "surface_color": surface_hex,
        "text_color": text_hex,
        "muted_color": muted_hex,
        "heading_font": "Poppins",
        "body_font": "Poppins",
        "button_radius": "12px",
    }
    swatches = list(dict.fromkeys([primary_hex, accent_hex, bg_hex, surface_hex] + [_hex(*c) for c in top_colors[:4]]))[:6]
    return theme, swatches


def parse_figma_url(url: str) -> dict[str, str]:
    """Extracts file_key, node_id, and human-readable design title from any Figma URL."""
    u = (url or "").strip()
    if not u:
        raise ValueError("Figma linki boş ola bilməz.")
    parsed = urlparse(u)
    if "figma.com" not in (parsed.netloc or "").lower():
        raise ValueError("Düzgün Figma linki daxil edin (məs: https://www.figma.com/design/...).")

    m = re.search(r"/(?:file|design|proto|board)/([A-Za-z0-9]+)(?:/([^/?#]+))?", parsed.path)
    if not m:
        raise ValueError("Figma linkindən fayl açarı (file_key) tapılmadı.")
    file_key = m.group(1)
    raw_name = unquote(m.group(2) or "").replace("-", " ").replace("_", " ").strip()
    node_m = re.search(r"node-id=([^&]+)", parsed.query or "")
    node_id = unquote(node_m.group(1)).replace("-", ":") if node_m else ""
    return {
        "file_key": file_key,
        "title_hint": raw_name or f"Figma Dizayn ({file_key[:6]})",
        "node_id": node_id,
    }


def _collect_figma_nodes(node: dict[str, Any], texts: list[str], colors: list[str], frames: list[str], depth: int = 0) -> None:
    if not isinstance(node, dict) or depth > 7:
        return
    ntype = node.get("type", "")
    name = str(node.get("name") or "").strip()
    if depth in (1, 2) and ntype in ("FRAME", "SECTION", "COMPONENT", "INSTANCE") and name:
        if len(frames) < 12 and name not in frames:
            frames.append(name)
    if ntype == "TEXT":
        chars = str(node.get("characters") or "").strip()
        if chars and len(chars) >= 2 and len(texts) < 60:
            texts.append(chars)
    for fill in node.get("fills") or []:
        if isinstance(fill, dict) and fill.get("type") == "SOLID" and fill.get("visible", True) is not False:
            col = fill.get("color") or {}
            if isinstance(col, dict) and "r" in col:
                hx = _hex(round(col.get("r", 0) * 255), round(col.get("g", 0) * 255), round(col.get("b", 0) * 255))
                if hx not in colors and len(colors) < 12:
                    colors.append(hx)
    for ch in node.get("children") or []:
        _collect_figma_nodes(ch, texts, colors, frames, depth + 1)


async def fetch_figma_structure(file_key: str, figma_token: str) -> Optional[dict[str, Any]]:
    if not figma_token.strip():
        return None
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            r = await client.get(
                f"https://api.figma.com/v1/files/{file_key}",
                headers={"X-Figma-Token": figma_token.strip()},
                params={"depth": 4},
            )
            if r.status_code != 200:
                return None
            data = r.json()
            texts: list[str] = []
            colors: list[str] = []
            frames: list[str] = []
            doc = data.get("document") or {}
            pages = doc.get("children") or []
            if pages:
                _collect_figma_nodes(pages[0], texts, colors, frames, depth=0)
            return {
                "file_name": data.get("name") or "",
                "frames": frames,
                "texts": texts,
                "colors": colors,
            }
    except Exception:
        return None


async def try_gemini_vision_generate(
    *,
    image_bytes: Optional[bytes],
    image_mime: str,
    site_title: str,
    prompt_notes: str,
    figma_context: Optional[dict[str, Any]] = None,
) -> Optional[tuple[dict[str, Any], list[dict[str, Any]]]]:
    """
    Optional Gemini Vision/Text REST integration (activates automatically when GEMINI_API_KEY is set).
    Never fails the request if key is missing or quota is unavailable — caller falls back cleanly.
    """
    api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
    if not api_key:
        return None

    sys_prompt = (
        "You are a senior web designer converting a visual landing page design (screenshot or Figma structure) "
        "into clean JSON for the U YOL Web Page Builder. Output ONLY valid JSON with keys `theme` and `sections`.\n"
        "`theme`: {primary_color, accent_color, accent_text_color, bg_color, surface_color, text_color, muted_color, heading_font, body_font, button_radius}.\n"
        "`sections`: ordered array of objects {id, type, visible: true, bg_mode: 'dark'|'light'|'surface'|'accent', data: {...}}.\n"
        "Allowed section types: navbar, hero, stats, services, about, routes, pricing, testimonials, faq, cta_banner, contact_form, footer, custom_block.\n"
        "Write all user-facing copy in Azerbaijani unless the design text is in another language. Keep brand name consistent."
    )
    user_text = f"Sayt / Şirkət adı: {site_title}\nƏlavə qeydlər: {prompt_notes or 'Lojistika və biznes landing page'}\n"
    if figma_context:
        user_text += f"Figma məlumatı: {json.dumps(figma_context, ensure_ascii=False)[:4000]}\n"

    parts: list[dict[str, Any]] = [{"text": sys_prompt + "\n\n" + user_text}]
    if image_bytes:
        parts.append(
            {
                "inline_data": {
                    "mime_type": image_mime or "image/png",
                    "data": base64.b64encode(image_bytes).decode("ascii"),
                }
            }
        )

    try:
        async with httpx.AsyncClient(timeout=35.0) as client:
            resp = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}",
                json={
                    "contents": [{"parts": parts}],
                    "generationConfig": {"responseMimeType": "application/json", "temperature": 0.3},
                },
            )
            if resp.status_code != 200:
                return None
            payload = resp.json()
            raw_txt = (
                payload.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
            )
            parsed = json.loads(raw_txt)
            theme = parsed.get("theme")
            sections = parsed.get("sections")
            if isinstance(theme, dict) and isinstance(sections, list) and len(sections) >= 2:
                for sec in sections:
                    if not sec.get("id"):
                        sec["id"] = f"sec-{uuid4().hex[:8]}"
                    sec.setdefault("visible", True)
                    sec.setdefault("bg_mode", "light")
                    sec.setdefault("data", {})
                return theme, sections
    except Exception:
        return None
    return None


async def build_site_from_design_input(
    *,
    mode: str,
    site_title: str,
    prompt_notes: str = "",
    image_bytes: Optional[bytes] = None,
    image_mime: str = "image/png",
    uploaded_image_url: str = "",
    figma_url: str = "",
    figma_token: str = "",
) -> dict[str, Any]:
    """
    Unified design-to-landing-page synthesizer supporting:
      - Image screenshot/mockup upload (Gemini Vision if GEMINI_API_KEY is set, else smart visual palette + layout builder)
      - Figma link import (live Figma REST API if token present + smart URL/frame scaffold fallback)
    """
    figma_meta: Optional[dict[str, str]] = None
    figma_api_data: Optional[dict[str, Any]] = None
    notes: list[str] = []

    if mode == "figma":
        figma_meta = parse_figma_url(figma_url)
        effective_token = figma_token.strip() or (os.getenv("FIGMA_ACCESS_TOKEN") or "").strip()
        if effective_token:
            figma_api_data = await fetch_figma_structure(figma_meta["file_key"], effective_token)
            if figma_api_data:
                notes.append(
                    f"Figma faylı oxundu: «{figma_api_data.get('file_name') or figma_meta['title_hint']}» "
                    f"({len(figma_api_data.get('frames') or [])} frame, {len(figma_api_data.get('texts') or [])} mətn qatı)."
                )
            else:
                notes.append("Figma API tokeni ilə fayla giriş alınmadı — link strukturuna əsasən səhifə quruldu.")
        else:
            notes.append(
                f"Figma linki («{figma_meta['title_hint']}») analiz edildi. Şəxsi Figma tokeni daxil etsəniz dəqiq qatlar və rənglər birbaşa oxunur."
            )

    resolved_title = (site_title or "").strip() or (
        (figma_api_data or {}).get("file_name")
        or (figma_meta or {}).get("title_hint")
        or "Yeni Landing Page"
    )

    # 1. Try Gemini Vision/AI first if GEMINI_API_KEY is configured
    ai_res = await try_gemini_vision_generate(
        image_bytes=image_bytes,
        image_mime=image_mime,
        site_title=resolved_title,
        prompt_notes=prompt_notes,
        figma_context=figma_api_data or figma_meta,
    )
    if ai_res is not None:
        theme, sections = ai_res
        if uploaded_image_url:
            for s in sections:
                if s.get("type") == "hero" and not (s.get("data") or {}).get("image_url"):
                    s.setdefault("data", {})["image_url"] = uploaded_image_url
                    break
        swatches = [
            theme.get("primary_color", "#1E1E1E"),
            theme.get("accent_color", "#DDF32C"),
            theme.get("bg_color", "#F2F2F7"),
            theme.get("surface_color", "#FCFCFC"),
        ]
        notes.append("Gemini AI Vision ilə dizayn strukturu, rəng palitrası və bölmələr avtomatik quruldu.")
        return {
            "title": resolved_title,
            "theme": theme,
            "sections": sections,
            "engine": "gemini_vision",
            "swatches": swatches,
            "notes": notes,
        }

    # 2. Deterministic Built-In Engine (works 100% offline / without external API keys!)
    if image_bytes:
        theme, swatches = extract_theme_from_image(image_bytes)
        notes.append("Yüklənmiş dizayn şəklindən əsas rəng palitrası və kontrast avtomatik çıxarıldı.")
    elif figma_api_data and figma_api_data.get("colors"):
        fcols = figma_api_data["colors"]
        primary_hex = fcols[0] if len(fcols) > 0 else "#1E1E1E"
        accent_hex = fcols[1] if len(fcols) > 1 else "#DDF32C"
        theme = {
            "key": "figma_imported",
            "name": "Figma Rəng Palitrası",
            "primary_color": primary_hex,
            "accent_color": accent_hex,
            "accent_text_color": _contrast_text(accent_hex),
            "bg_color": "#F2F2F7",
            "surface_color": "#FCFCFC",
            "text_color": "#1E1E1E",
            "muted_color": "#52525B",
            "heading_font": "Poppins",
            "body_font": "Poppins",
            "button_radius": "12px",
        }
        swatches = fcols[:6]
    else:
        theme = get_theme_by_key("uyol_lime")
        swatches = [theme["primary_color"], theme["accent_color"], theme["bg_color"], theme["surface_color"]]

    # Extract headline/copy from Figma texts or user notes
    ftexts = (figma_api_data or {}).get("texts") or []
    fframes = (figma_api_data or {}).get("frames") or []

    hero_headline = (
        next((t for t in ftexts if 10 <= len(t) <= 90), None)
        or (prompt_notes.strip().split("\n")[0][:90] if prompt_notes.strip() else None)
        or f"{resolved_title} — Müasir və Sürətli Həllər"
    )
    hero_sub = (
        next((t for t in ftexts if len(t) > 40 and t != hero_headline), None)
        or (prompt_notes.strip()[:220] if prompt_notes.strip() else None)
        or "Dizaynınız əsasında avtomatik yaradılmış landing page — bütün bölmələri, mətnləri və rəngləri Dizayn Studiyasında sərbəst dəyişə bilərsiniz."
    )

    sections: list[dict[str, Any]] = []

    nav_d = deepcopy(BLOCK_BLUEPRINTS["navbar"]["data"])
    nav_d["brand"] = resolved_title
    sections.append(_blk("navbar", "dark", nav_d))

    hero_d = deepcopy(BLOCK_BLUEPRINTS["hero"]["data"])
    hero_d["badge"] = "Figma Dizaynı" if mode == "figma" else "Şəkildən Yaradıldı"
    hero_d["headline"] = hero_headline
    hero_d["subheadline"] = hero_sub
    if uploaded_image_url:
        hero_d["image_url"] = uploaded_image_url
    sections.append(_blk("hero", "dark", hero_d))

    sections.append(_blk("stats", "accent", deepcopy(BLOCK_BLUEPRINTS["stats"]["data"])))

    # If Figma frames were detected, build custom/structured sections matching them!
    svc_d = deepcopy(BLOCK_BLUEPRINTS["services"]["data"])
    if len(ftexts) >= 4:
        svc_d["items"] = [
            {
                "icon": ["truck", "globe", "warehouse", "shield"][idx % 4],
                "title": t[:55],
                "desc": ftexts[idx + 4][:140] if idx + 4 < len(ftexts) else "Dizayn qatından çıxarılan xidmət/bölmə məzmunu.",
            }
            for idx, t in enumerate(ftexts[1:5])
        ]
    sections.append(_blk("services", "light", svc_d))

    # Add an editable Custom Block showcasing extracted layout / visual showcase
    custom_d = deepcopy(BLOCK_BLUEPRINTS["custom_block"]["data"])
    custom_d["name"] = fframes[0] if fframes else "Dizayn Bölməsi"
    custom_d["layout"] = "split_right" if uploaded_image_url else "cards_3"
    custom_d["badge"] = "Avtomatik Bölmə"
    custom_d["title"] = f"{resolved_title} — Fərqli Üstünlüklərimiz"
    custom_d["subtitle"] = "Bu özəl bloku Dizayn Studiyasında istədiyiniz layout, rəng, kart və düymələrlə dəyişdirə bilərsiniz."
    if uploaded_image_url:
        custom_d["image_url"] = uploaded_image_url
    sections.append(_blk("custom_block", "surface", custom_d))

    sections.append(_blk("pricing", "light", deepcopy(BLOCK_BLUEPRINTS["pricing"]["data"])))
    sections.append(_blk("cta_banner", "dark", deepcopy(BLOCK_BLUEPRINTS["cta_banner"]["data"])))
    sections.append(_blk("contact_form", "surface", deepcopy(BLOCK_BLUEPRINTS["contact_form"]["data"])))

    foot_d = deepcopy(BLOCK_BLUEPRINTS["footer"]["data"])
    foot_d["brand"] = resolved_title
    sections.append(_blk("footer", "dark", foot_d))

    return {
        "title": resolved_title,
        "theme": theme,
        "sections": sections,
        "engine": "figma_api" if figma_api_data else ("visual_palette_analyzer" if image_bytes else "figma_url_builder"),
        "swatches": swatches,
        "notes": notes,
    }
