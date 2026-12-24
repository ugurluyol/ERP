from __future__ import annotations

from copy import deepcopy
from typing import Any
from uuid import uuid4


THEME_PRESETS: list[dict[str, Any]] = [
    {
        "key": "uyol_lime",
        "name": "U YOL Elektrik Laym",
        "primary_color": "#1E1E1E",
        "accent_color": "#DDF32C",
        "accent_text_color": "#1E1E1E",
        "bg_color": "#F2F2F7",
        "surface_color": "#FCFCFC",
        "text_color": "#1E1E1E",
        "muted_color": "#52525B",
        "heading_font": "Poppins",
        "body_font": "Poppins",
        "button_radius": "12px",
    },
    {
        "key": "corporate_navy",
        "name": "Korporativ Göy",
        "primary_color": "#0F172A",
        "accent_color": "#2563EB",
        "accent_text_color": "#FFFFFF",
        "bg_color": "#F8FAFC",
        "surface_color": "#FFFFFF",
        "text_color": "#0F172A",
        "muted_color": "#64748B",
        "heading_font": "Poppins",
        "body_font": "Poppins",
        "button_radius": "10px",
    },
    {
        "key": "emerald_freight",
        "name": "Zümrüd Yaşıl",
        "primary_color": "#064E3B",
        "accent_color": "#10B981",
        "accent_text_color": "#FFFFFF",
        "bg_color": "#F0FDF4",
        "surface_color": "#FFFFFF",
        "text_color": "#064E3B",
        "muted_color": "#4B5563",
        "heading_font": "Poppins",
        "body_font": "Poppins",
        "button_radius": "14px",
    },
    {
        "key": "sunset_express",
        "name": "Dinamik Narıncı",
        "primary_color": "#18181B",
        "accent_color": "#F97316",
        "accent_text_color": "#FFFFFF",
        "bg_color": "#FFF7ED",
        "surface_color": "#FFFFFF",
        "text_color": "#18181B",
        "muted_color": "#52525B",
        "heading_font": "Poppins",
        "body_font": "Poppins",
        "button_radius": "999px",
    },
    {
        "key": "luxury_gold",
        "name": "Premium Qızılı Dark",
        "primary_color": "#09090B",
        "accent_color": "#EAB308",
        "accent_text_color": "#09090B",
        "bg_color": "#18181B",
        "surface_color": "#27272A",
        "text_color": "#FAFAFA",
        "muted_color": "#A1A1AA",
        "heading_font": "Poppins",
        "body_font": "Poppins",
        "button_radius": "8px",
    },
    {
        "key": "monochrome_studio",
        "name": "Minimal Monoxrom",
        "primary_color": "#111111",
        "accent_color": "#111111",
        "accent_text_color": "#FFFFFF",
        "bg_color": "#FAFAFA",
        "surface_color": "#FFFFFF",
        "text_color": "#111111",
        "muted_color": "#71717A",
        "heading_font": "Poppins",
        "body_font": "Poppins",
        "button_radius": "6px",
    },
]


def _blk(block_type: str, bg_mode: str, data: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": f"sec-{uuid4().hex[:8]}",
        "type": block_type,
        "visible": True,
        "bg_mode": bg_mode,  # light | dark | surface | accent
        "data": data,
    }


BLOCK_BLUEPRINTS: dict[str, dict[str, Any]] = {
    "custom_block": {
        "label": "Özəl Blok (Sıfırdan Dizayn)",
        "category": "Özəl",
        "bg_mode": "surface",
        "data": {
            "name": "Özəl Bölmə",
            "layout": "split_right",  # centered | split_left | split_right | cards_2 | cards_3 | banner | html_css
            "badge": "Xüsusi Bölmə",
            "title": "İstədiyiniz Bloku Özünüz Dizayn Edin",
            "subtitle": "Layout, rənglər, başlıqlar, kartlar, şəkil və düymələri tam sərbəst qurun.",
            "body": "Hazır şablonlarda olmayan istənilən biznes bölməsini — marşrut xəritəsi, tərəfdaşlar, komanda, sertifikatlar və ya xüsusi kampaniya — buradan yarada bilərsiniz.",
            "image_url": "",
            "bg_color": "",
            "text_color": "",
            "accent_color": "",
            "padding_y": "md",
            "align": "left",
            "buttons": [
                {"label": "Ətraflı Məlumat", "href": "#contact", "style": "primary"},
            ],
            "items": [
                {"tag": "01", "title": "Çevik Quruluş", "desc": "2 və ya 3 sütunlu kartlar, şəkilli bölmə və ya tam genişlikli banner."},
                {"tag": "02", "title": "Özəl Rəng & Məsafə", "desc": "Hər blok üçün fərdi fon rəngi, yazı rəngi və boşluq seçimi."},
                {"tag": "03", "title": "HTML / CSS Dəstəyi", "desc": "İstəsəniz tam sərbəst öz HTML/CSS blokunuzu əlavə edə bilərsiniz."},
            ],
            "custom_html": "",
        },
    },
    "navbar": {
        "label": "Üst Menyu (Navbar)",
        "category": "Naviqasiya",
        "bg_mode": "dark",
        "data": {
            "brand": "Şirkətiniz",
            "links": [
                {"label": "Xidmətlər", "href": "#services"},
                {"label": "Marşrutlar", "href": "#routes"},
                {"label": "Tariflər", "href": "#pricing"},
                {"label": "Əlaqə", "href": "#contact"},
            ],
            "cta_label": "Qiymət al",
            "cta_href": "#contact",
        },
    },
    "hero": {
        "label": "Əsas Başlıq (Hero)",
        "category": "Əsas",
        "bg_mode": "dark",
        "data": {
            "badge": "Beynəlxalq Yükdaşıma & Lojistika",
            "headline": "Yükləriniz Avropa, Türkiyə və MDB ölkələrinə vaxtında çatır",
            "subheadline": "FTL/LTL TIR daşımaları, gömrük rəsmiləşdirməsi və 24/7 GPS nəzarət — şəffaf qiymət və müqavilə zəmanəti ilə.",
            "primary_cta": "Pulsuz Qiymət Təklifi Al",
            "primary_href": "#contact",
            "secondary_cta": "Xidmətlərimiz",
            "secondary_href": "#services",
            "image_url": "",
            "highlights": ["24/7 Canlı GPS", "CMR Sığorta", "TIR Carnet"],
        },
    },
    "stats": {
        "label": "Rəqəmlər & Göstəricilər",
        "category": "Güvən",
        "bg_mode": "accent",
        "data": {
            "items": [
                {"value": "1,850+", "label": "Uğurlu beynəlxalq reys"},
                {"value": "18", "label": "Xidmət göstərilən ölkə"},
                {"value": "99.4%", "label": "Vaxtında çatdırılma"},
                {"value": "24/7", "label": "Dispetçer dəstəyi"},
            ]
        },
    },
    "services": {
        "label": "Xidmətlər Şəbəkəsi",
        "category": "Məzmun",
        "bg_mode": "light",
        "data": {
            "title": "Xidmətlərimiz",
            "subtitle": "Yükləmədən gömrük təhvilinə qədər tam lojistika zənciri",
            "items": [
                {"icon": "truck", "title": "Avtomobil Daşımaları (FTL / LTL)", "desc": "Avropa, Türkiyə, Rusiya, Gürcüstan və Mərkəzi Asiya üzrə tam və qruppaj TIR daşımaları."},
                {"icon": "globe", "title": "Gömrük Brokerliyi", "desc": "İdxal, ixrac və tranzit bəyannamələrinin sürətli rəsmiləşdirilməsi və sənəd hazırlığı."},
                {"icon": "warehouse", "title": "Anbar & Konsolidasiya", "desc": "Müasir anbar saxlama, qablaşdırma, paletləmə və cross-docking xidmətləri."},
                {"icon": "shield", "title": "Yük Sığortası & GPS", "desc": "Bütün daşımalarda CMR məsuliyyət sığortası və real vaxt marşrut izləmə."},
            ],
        },
    },
    "routes": {
        "label": "Marşrutlar & İstiqamətlər",
        "category": "Lojistika",
        "bg_mode": "surface",
        "data": {
            "title": "Əsas Beynəlxalq Marşrutlarımız",
            "subtitle": "Həftəlik sabit çıxışlar və zəmanətli tranzit müddətləri",
            "items": [
                {"from": "İstanbul", "to": "Bakı", "days": "4–5 gün", "price": "1,650 $-dan", "mode": "FTL / LTL"},
                {"from": "Frankfurt", "to": "Bakı", "days": "9–11 gün", "price": "3,900 €-dan", "mode": "Avro-TIR"},
                {"from": "Moskva", "to": "Bakı", "days": "5–6 gün", "price": "2,100 $-dan", "mode": "Ref / Tent"},
                {"from": "Tbilisi", "to": "Bakı", "days": "1–2 gün", "price": "750 $-dan", "mode": "Ekspress"},
            ],
        },
    },
    "about": {
        "label": "Haqqımızda & Üstünlüklər",
        "category": "Məzmun",
        "bg_mode": "surface",
        "data": {
            "title": "Niyə bizi seçirlər?",
            "body": "Müasir avtoparkımız, təcrübəli dispetçer komandamız və şəffaf maliyyə hesabatlılığımızla tərəfdaşlarımızın təchizat zəncirini fasiləsiz idarə edirik.",
            "bullets": [
                "Şəxsi menecer və marşrut boyu WhatsApp/E-mail status bildirişləri",
                "Rəsmi müqavilə, e-Qaimə və şəffaf tarif cədvəli",
                "Refrijerator (+2°C / −18°C) və ADR təhlükəli yük dəstəyi",
            ],
            "image_url": "",
        },
    },
    "gallery": {
        "label": "Şəkil Qalereyası / Avtopark",
        "category": "Media",
        "bg_mode": "light",
        "data": {
            "title": "Avtoparkımız və İcra Olunan Layihələr",
            "subtitle": "Müasir Euro-6 dartıcılar, refrijerator qoşqular və terminal əməliyyatları",
            "items": [
                {"title": "Euro-6 Tentli TIR", "caption": "86 m³ / 22 ton beynəlxalq reyslər", "image_url": ""},
                {"title": "Refrijerator (-18°C)", "caption": "Qida və dərman daşımaları", "image_url": ""},
                {"title": "Bakı Terminal & Anbar", "caption": "Cross-docking və konsolidasiya", "image_url": ""},
            ],
        },
    },
    "pricing": {
        "label": "Tariflər & Paketlər",
        "category": "Satış",
        "bg_mode": "light",
        "data": {
            "title": "Populyar İstiqamətlər & Paketlər",
            "subtitle": "Şəffaf başlanğıc qiymətləri — fərdi marşrut üçün təklif sorğusu göndərin",
            "plans": [
                {
                    "name": "Qruppaj (LTL)",
                    "price": "280 $-dan",
                    "period": "1 palet / m³",
                    "featured": False,
                    "features": ["Həftəlik konsolidasiya", "Anbar yığımı", "Gömrük məsləhəti", "GPS izləmə"],
                    "cta": "Sifariş et",
                },
                {
                    "name": "Tam TIR (FTL)",
                    "price": "1,650 $-dan",
                    "period": "86 m³ / 22 ton",
                    "featured": True,
                    "features": ["Birbaşa qapıdan-qapıya", "TIR Carnet & CMR", "Şəxsi dispetçer 24/7", "Prioritet sərhəd keçidi"],
                    "cta": "Təklif al",
                },
                {
                    "name": "Korporativ Müqavilə",
                    "price": "Fərdi",
                    "period": "aylıq daşıma",
                    "featured": False,
                    "features": ["Sabit illik tariflər", "30 günədək ödəmə möhləti", "Aylıq P&L & KPI hesabatı", "Xüsusi avtopark ayrılması"],
                    "cta": "Əlaqə saxla",
                },
            ],
        },
    },
    "testimonials": {
        "label": "Müştəri Rəyləri",
        "category": "Güvən",
        "bg_mode": "surface",
        "data": {
            "title": "Müştərilərimiz nə deyir?",
            "items": [
                {"name": "Rəşad Məmmədov", "company": "AzərMetal MMC", "quote": "Son 2 ildə 60-dan çox TIR reysimiz tam vaxtında və zədəsiz çatdırılıb."},
                {"name": "Leyla Qasımova", "company": "Caspian Trade", "quote": "Gömrük sənədləşməsi və daşıma bir əldən idarə olunduğu üçün vaxt itkimiz sıfıra düşdü."},
                {"name": "Tural Əliyev", "company": "Baku Foods", "quote": "Refrijerator yüklərimizdə temperatur nəzarəti və canlı status hesabatları əladır."},
            ],
        },
    },
    "faq": {
        "label": "Tez-tez Verilən Suallar (FAQ)",
        "category": "Məzmun",
        "bg_mode": "light",
        "data": {
            "title": "Tez-tez verilən suallar",
            "items": [
                {"q": "Qiymət təklifi nə qədər müddətdə hazırlanır?", "a": "Sorğunuz daxil olduqdan sonra iş saatları ərzində 30 dəqiqə içində dəqiq marşrut və qiymət təklifi göndəririk."},
                {"q": "Yükümün harada olduğunu izləyə bilərəmmi?", "a": "Bəli, hər reys üzrə unikal izləmə kodu və müntəzəm status yeniləmələri təqdim olunur."},
                {"q": "Hansı ölkələrə daşıma edirsiniz?", "a": "Azərbaycan daxili, Türkiyə, Gürcüstan, Rusiya, Qazaxıstan, Özbəkistan və bütün Avropa İttifaqı ölkələrinə."},
            ],
        },
    },
    "cta_banner": {
        "label": "Çağırış Zolağı (CTA Banner)",
        "category": "Satış",
        "bg_mode": "dark",
        "data": {
            "title": "Növbəti yükünüzü bu gün planlaşdıraq",
            "subtitle": "Marşrutu və çəkini yazın — komandamız ən sərfəli variantı dərhal hesablasın.",
            "button_label": "İndi Sorğu Göndər",
            "button_href": "#contact",
        },
    },
    "contact_form": {
        "label": "Əlaqə & Qiymət Sorğusu Formu",
        "category": "Satış",
        "bg_mode": "surface",
        "data": {
            "title": "Bizimlə Əlaqə / Qiymət Sorğusu",
            "subtitle": "Formu doldurun — müraciətiniz dərhal sistemimizə düşəcək və menecerimiz sizinlə əlaqə saxlayacaq.",
            "phone": "+994 50 000 00 00",
            "email": "info@sirketiniz.az",
            "address": "Bakı şəhəri, Heydər Əliyev prospekti",
            "whatsapp": "+994500000000",
            "submit_label": "Sorğunu Göndər",
        },
    },
    "footer": {
        "label": "Alt Hissə (Footer)",
        "category": "Naviqasiya",
        "bg_mode": "dark",
        "data": {
            "brand": "Şirkətiniz MMC",
            "description": "Beynəlxalq və yerli yükdaşıma, gömrük brokerliyi və anbar lojistikası.",
            "copyright": "© 2026 Bütün hüquqlar qorunur.",
        },
    },
}


TEMPLATES: list[dict[str, Any]] = [
    {
        "key": "logistics_pro",
        "name": "Lojistika Pro (U YOL Üslubu)",
        "category": "Lojistika & TIR",
        "description": "Tünd + laym aksentli güclü beynəlxalq yükdaşıma landing page-i (Hero, Rəqəmlər, Marşrutlar, Xidmətlər, Tariflər, FAQ, Canlı Sorğu Formu).",
        "theme_key": "uyol_lime",
        "blocks": ["navbar", "hero", "stats", "services", "routes", "pricing", "faq", "cta_banner", "contact_form", "footer"],
    },
    {
        "key": "corporate_clean",
        "name": "Korporativ & Gömrük",
        "category": "Korporativ",
        "description": "B2B müştərilər üçün səliqəli göy-ağ korporativ dizayn (Hero, Xidmətlər, Haqqımızda, Müştəri Rəyləri, Əlaqə Formu).",
        "theme_key": "corporate_navy",
        "blocks": ["navbar", "hero", "services", "about", "testimonials", "contact_form", "footer"],
    },
    {
        "key": "express_cargo",
        "name": "Ekspress Kargo & Anbar",
        "category": "Kargo & E-ticarət",
        "description": "Sürətli kargo, qruppaj və anbar xidmətləri üçün dinamik narıncı-ağ satış səhifəsi.",
        "theme_key": "sunset_express",
        "blocks": ["navbar", "hero", "stats", "routes", "pricing", "testimonials", "cta_banner", "contact_form", "footer"],
    },
    {
        "key": "emerald_supply",
        "name": "Yaşıl Təchizat & Refrijerator",
        "category": "Lojistika & TIR",
        "description": "Qida, aqro və soyuq zəncir daşımaları üçün zümrüd yaşıl müasir təqdimat səhifəsi.",
        "theme_key": "emerald_freight",
        "blocks": ["navbar", "hero", "stats", "services", "about", "gallery", "contact_form", "footer"],
    },
    {
        "key": "luxury_dark",
        "name": "Premium Dark Studio",
        "category": "Korporativ",
        "description": "VIP ekspeditor və holdinq şirkətləri üçün tünd-qızılı yüksək kontrastlı premium dizayn.",
        "theme_key": "luxury_gold",
        "blocks": ["navbar", "hero", "stats", "custom_block", "pricing", "cta_banner", "contact_form", "footer"],
    },
    {
        "key": "blank_canvas",
        "name": "Boş Kətan (Sıfırdan Özün Qur)",
        "category": "Sıfırdan / Minimal",
        "description": "Tam boş səhifə — istədiyiniz hazır blokları və ya öz sıfırdan dizayn etdiyiniz özəl blokları azad şəkildə əlavə edin.",
        "theme_key": "uyol_lime",
        "blocks": [],
    },
]


def get_theme_by_key(key: str) -> dict[str, Any]:
    for t in THEME_PRESETS:
        if t["key"] == key:
            return deepcopy(t)
    return deepcopy(THEME_PRESETS[0])


def build_site_from_template(template_key: str, brand_title: str) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    tpl = next((t for t in TEMPLATES if t["key"] == template_key), TEMPLATES[0])
    theme = get_theme_by_key(tpl["theme_key"])
    sections: list[dict[str, Any]] = []
    for bk in tpl["blocks"]:
        bp = BLOCK_BLUEPRINTS.get(bk)
        if not bp:
            continue
        data = deepcopy(bp["data"])
        if bk in ("navbar", "footer"):
            data["brand"] = brand_title or data.get("brand", "Şirkətiniz")
        if bk == "hero" and brand_title:
            data["badge"] = f"{brand_title} · {data.get('badge', '')}".strip(" ·")
        sections.append(_blk(bk, bp["bg_mode"], data))
    return theme, sections


def build_templates_with_previews() -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for tpl in TEMPLATES:
        p_theme, p_sections = build_site_from_template(tpl["key"], tpl["name"].split("(")[0].strip())
        out.append(
            {
                **tpl,
                "preview_theme": p_theme,
                "preview_sections": p_sections[:4],  # fast visual miniature preview (Navbar + Hero + Stats/Services)
                "full_preview_sections": p_sections,
            }
        )
    return out
