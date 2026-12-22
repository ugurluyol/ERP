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
        "muted_color": "#6B7280",
        "heading_font": "Inter",
        "body_font": "Inter",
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
        "heading_font": "Inter",
        "body_font": "Inter",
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
        "heading_font": "Inter",
        "body_font": "Inter",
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
        "heading_font": "Inter",
        "body_font": "Inter",
        "button_radius": "999px",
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
        "heading_font": "Inter",
        "body_font": "Inter",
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
    "navbar": {
        "label": "Üst Menyu (Navbar)",
        "bg_mode": "dark",
        "data": {
            "brand": "Şirkətiniz",
            "links": [
                {"label": "Xidmətlər", "href": "#services"},
                {"label": "Haqqımızda", "href": "#about"},
                {"label": "Tariflər", "href": "#pricing"},
                {"label": "Əlaqə", "href": "#contact"},
            ],
            "cta_label": "Qiymət al",
            "cta_href": "#contact",
        },
    },
    "hero": {
        "label": "Əsas Başlıq (Hero)",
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
    "about": {
        "label": "Haqqımızda & Üstünlüklər",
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
    "pricing": {
        "label": "Tariflər & Paketlər",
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
        "description": "Tünd + laym aksentli güclü beynəlxalq yükdaşıma landing page-i (Hero, Rəqəmlər, Xidmətlər, Haqqımızda, Tariflər, FAQ, Canlı Sorğu Formu).",
        "theme_key": "uyol_lime",
        "blocks": ["navbar", "hero", "stats", "services", "about", "pricing", "faq", "cta_banner", "contact_form", "footer"],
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
        "blocks": ["navbar", "hero", "stats", "services", "pricing", "testimonials", "cta_banner", "contact_form", "footer"],
    },
    {
        "key": "blank_canvas",
        "name": "Boş Şablon (Sıfırdan Qur)",
        "category": "Minimal",
        "description": "Yalnız Navbar, Hero, Əlaqə Formu və Footer — istədiyiniz blokları özünüz əlavə edin.",
        "theme_key": "monochrome_studio",
        "blocks": ["navbar", "hero", "contact_form", "footer"],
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
    for btype in tpl["blocks"]:
        bp = BLOCK_BLUEPRINTS[btype]
        data = deepcopy(bp["data"])
        if btype in ("navbar", "footer"):
            data["brand"] = brand_title
        sections.append(_blk(btype, bp["bg_mode"], data))
    return theme, sections
