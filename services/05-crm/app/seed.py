from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.decimal_utils import q_money, to_azn
from app.models import (
    CrmAccount,
    CrmActivity,
    CrmAuditLog,
    CrmDeal,
    CrmQuote,
    CrmSocialCampaign,
    CrmSocialThread,
)


async def seed_crm_data(db: AsyncSession) -> None:
    tid = config.default_tenant_id
    existing = (await db.execute(select(CrmAccount).where(CrmAccount.tenant_id == tid).limit(1))).scalar_one_or_none()
    if existing:
        return

    today = date.today()
    now_iso = datetime.now(timezone.utc).isoformat()

    # 1. Realistic Logistics B2B Accounts
    a1 = CrmAccount(
        tenant_id=tid, account_code="ACC-1001", company_name="SOCAR Polymer MMC", voen="2902935611",
        industry="Neft-Kimya / Polimer", tier="VIP", status="active", country="Azərbaycan", city="Sumqayıt",
        primary_lanes="Sumqayıt → İstanbul · Sumqayıt → Polşa", preferred_mode="road",
        credit_limit_azn=Decimal("85000.0000"), payment_term_days=20,
        contact_name="Murad Əlizadə", contact_title="İxrac Logistika Rəhbəri",
        contact_phone="+994 50 212 88 10", contact_whatsapp="+994 50 212 88 10",
        contact_email="m.alizade@socarpolymer.az", owner_name="Kamran Vəliyev",
        source_channel="direct", nps_score=10, finance_synced=True,
    )
    a2 = CrmAccount(
        tenant_id=tid, account_code="ACC-1002", company_name="Azərsun Holding MMC", voen="1400038141",
        industry="Qida & FMCG", tier="VIP", status="active", country="Azərbaycan", city="Bakı",
        primary_lanes="Tbilisi → Bakı · Bakı → Gəncə · Mersin → Bakı", preferred_mode="road",
        credit_limit_azn=Decimal("60000.0000"), payment_term_days=15,
        contact_name="Səbinə Quliyeva", contact_title="Təchizat Zənciri Meneceri",
        contact_phone="+994 55 304 19 19", contact_whatsapp="+994 55 304 19 19",
        contact_email="s.guliyeva@azersun.com", owner_name="Kamran Vəliyev",
        source_channel="referral", nps_score=9, finance_synced=True,
    )
    a3 = CrmAccount(
        tenant_id=tid, account_code="ACC-1003", company_name="Baku Steel Company QSC", voen="1500062191",
        industry="Metallurgiya & Tikinti", tier="A-Korporativ", status="active", country="Azərbaycan", city="Bakı",
        primary_lanes="Bakı → Poti → Hamburg (FCL)", preferred_mode="sea_fcl",
        credit_limit_azn=Decimal("50000.0000"), payment_term_days=30,
        contact_name="Teymur Həsənov", contact_title="Dəniz Daşımaları Koordinatoru",
        contact_phone="+994 50 490 08 12", contact_email="t.hasanov@bakusteel.com",
        owner_name="Leyla Həsənli", source_channel="linkedin", nps_score=8, finance_synced=True,
    )
    a4 = CrmAccount(
        tenant_id=tid, account_code="ACC-1004", company_name="Gəncə Agro-Fresh MMC", voen="2301849201",
        industry="Kənd Təsərrüfatı (Refrijerator)", tier="B-Orta", status="lead", country="Azərbaycan", city="Gəncə",
        primary_lanes="Gəncə → Moskva · Gəncə → İstanbul", preferred_mode="road",
        credit_limit_azn=Decimal("20000.0000"), payment_term_days=10,
        contact_name="Faiq Məmmədov", contact_title="Direktor",
        contact_phone="+994 70 611 45 90", contact_whatsapp="+994 70 611 45 90",
        instagram_handle="@gence_agrofresh", owner_name="Leyla Həsənli",
        source_channel="instagram", nps_score=9, finance_synced=False,
    )
    a5 = CrmAccount(
        tenant_id=tid, account_code="ACC-1005", company_name="Kontakt Home / ABC-Telecom", voen="1401005061",
        industry="Elektronika & Pərakəndə", tier="A-Korporativ", status="churn_risk", country="Azərbaycan", city="Bakı",
        primary_lanes="Shenzhen → Bakı (Hava / Dəniz LCL)", preferred_mode="air",
        credit_limit_azn=Decimal("45000.0000"), payment_term_days=15,
        contact_name="Ramin Cəfərov", contact_title="İdxal Meneceri",
        contact_phone="+994 51 205 60 60", contact_email="r.cafarov@abc-telecom.az",
        owner_name="Kamran Vəliyev", source_channel="whatsapp", nps_score=7, finance_synced=False,
    )
    db.add_all([a1, a2, a3, a4, a5])
    await db.flush()

    # 2. Deals across Kanban Stages
    def _mk_deal(code, title, acc, stage, ch, orig, dest, mode, inco, cargo, wt, cbm, curr, sell, buy, prob, days_out, conv=""):
        s_o, b_o = q_money(sell), q_money(buy)
        s_azn = to_azn(s_o, curr)
        p_azn = q_money(s_azn - to_azn(b_o, curr))
        m_pct = q_money((p_azn / s_azn) * Decimal("100"))
        return CrmDeal(
            tenant_id=tid, deal_code=code, title=title, account_id=acc.id, customer_name=acc.company_name,
            stage=stage, source_channel=ch, owner_name=acc.owner_name, origin=orig, destination=dest,
            transport_mode=mode, incoterms=inco, cargo_description=cargo,
            weight_kg=q_money(wt), volume_cbm=q_money(cbm), currency=curr,
            sell_price_orig=s_o, est_buy_cost_orig=b_o, sell_price_azn=s_azn,
            est_profit_azn=p_azn, margin_pct=m_pct, probability_pct=prob,
            expected_close_date=today + timedelta(days=days_out), converted_shipment_code=conv,
        )

    d1 = _mk_deal("DL-5001", "Aylıq 6 TIR Polimer İxracı", a1, "won", "direct", "Sumqayıt", "İstanbul", "road", "DAP", "Polipropilen qranulları", "22000", "86", "EUR", "5100", "3850", 100, -2, "UY-2026-001")
    d2 = _mk_deal("DL-5002", "Refrijerator Təzə Meyvə İxracı (3 TIR)", a4, "negotiation", "instagram", "Gəncə", "Moskva", "road", "FCA", "Soyuduculu meyvə (+4°C)", "19500", "82", "USD", "4900", "3750", 80, 4)
    d3 = _mk_deal("DL-5003", "2×40HC Dəniz Konteyneri (Çin → Bakı)", a5, "quote_sent", "whatsapp", "Shenzhen, Çin", "Bakı Limanı", "sea_fcl", "FOB", "Məişət elektronikası", "24000", "130", "USD", "8400", "6700", 60, 7)
    d4 = _mk_deal("DL-5004", "Mersin → Bakı Qida Konsolidasiya (LCL)", a2, "qualified", "facebook", "Mersin, Türkiyə", "Bakı", "sea_lcl", "EXW", "Qida qablaşdırma materialları", "6800", "28", "EUR", "2350", "1780", 40, 11)
    d5 = _mk_deal("DL-5005", "Hamburg → Bakı Metalurji Avadanlıq", a3, "lead", "linkedin", "Hamburg, Almaniya", "Bakı", "sea_fcl", "CIF", "Sənaye əritmə hissələri", "16500", "58", "EUR", "6800", "5400", 20, 15)
    db.add_all([d1, d2, d3, d4, d5])
    await db.flush()

    # 3. Commercial Quotes
    db.add_all([
        CrmQuote(
            tenant_id=tid, quote_number="QT-202612-001", deal_id=d3.id, account_id=a5.id,
            customer_name=a5.company_name, route_label="Shenzhen → Bakı Limanı (2×40HC FCL)",
            transport_mode="sea_fcl", incoterms="FOB", transit_days=28, currency="USD",
            lines=[
                {"description": "40HC Dəniz fraxtı (Shenzhen → Poti)", "buy_price": "5600.0000", "sell_price": "6900.0000"},
                {"description": "Poti → Bakı Dəmiryol/TIR tranziti", "buy_price": "850.0000", "sell_price": "1150.0000"},
                {"description": "Gömrük brokerliyi və terminal rəsmiləşdirilməsi", "buy_price": "250.0000", "sell_price": "350.0000"},
            ],
            total_buy_orig=Decimal("6700.0000"), total_sell_orig=Decimal("8400.0000"),
            total_sell_azn=to_azn("8400", "USD"), margin_pct=Decimal("20.2381"),
            valid_until=today + timedelta(days=10), status="sent", prepared_by="Kamran Vəliyev",
        ),
        CrmQuote(
            tenant_id=tid, quote_number="QT-202612-002", deal_id=d2.id, account_id=a4.id,
            customer_name=a4.company_name, route_label="Gəncə → Moskva (Refrijerator +4°C)",
            transport_mode="road", incoterms="FCA", transit_days=5, currency="USD",
            lines=[
                {"description": "Refrijerator TIR daşıma haqqı", "buy_price": "3500.0000", "sell_price": "4550.0000"},
                {"description": "Fitosanitar və ixrac gömrük dəstəyi", "buy_price": "250.0000", "sell_price": "350.0000"},
            ],
            total_buy_orig=Decimal("3750.0000"), total_sell_orig=Decimal("4900.0000"),
            total_sell_azn=to_azn("4900", "USD"), margin_pct=Decimal("23.4694"),
            valid_until=today + timedelta(days=7), status="accepted", prepared_by="Leyla Həsənli",
        ),
    ])

    # 4. Social Media Omnichannel Inbox Threads (WhatsApp, Instagram, Facebook, Telegram, LinkedIn)
    db.add_all([
        CrmSocialThread(
            tenant_id=tid, channel="instagram", sender_name="Faiq Məmmədov", sender_handle="@gence_agrofresh",
            company_hint="Gəncə Agro-Fresh MMC", route_interest="Gəncə → Moskva (Refrijerator)",
            status="in_progress", assigned_to="Leyla Həsənli", unread_count=1,
            messages=[
                {"sender": "@gence_agrofresh", "direction": "in", "text": "Salam! Gəncədən Moskvaya +4°C soyuduculu TIR qiymətiniz nə qədərdir? 20 ton yükümüz var.", "sent_at": now_iso},
                {"sender": "Leyla Həsənli", "direction": "out", "text": "Salam Faiq bəy! 4,900 USD (5 gün tranzit, fitosanitar dəstək daxil). Rəsmi təklifi WhatsApp-a göndərdik.", "sent_at": now_iso},
                {"sender": "@gence_agrofresh", "direction": "in", "text": "Əla, sabah saat 10:00-da yükləmə edə bilərikmi?", "sent_at": now_iso},
            ],
        ),
        CrmSocialThread(
            tenant_id=tid, channel="whatsapp", sender_name="Ramin Cəfərov", sender_handle="+994 51 205 60 60",
            company_hint="Kontakt Home / ABC-Telecom", route_interest="Shenzhen → Bakı (40HC FCL)",
            status="new", assigned_to="Kamran Vəliyev", unread_count=2,
            messages=[
                {"sender": "Ramin Cəfərov", "direction": "in", "text": "Salam, QT-202612-001 təklifini aldıq. 2 konteynerdə endirim mümkündürmü?", "sent_at": now_iso},
            ],
        ),
        CrmSocialThread(
            tenant_id=tid, channel="facebook", sender_name="Emil Qasımov", sender_handle="fb.com/emil.tikinti",
            company_hint="Qarabağ Tikinti Materialları MMC", route_interest="İstanbul → Bakı (12 palet LCL)",
            status="new", assigned_to="Leyla Həsənli", unread_count=1,
            messages=[
                {"sender": "Emil Qasımov", "direction": "in", "text": "Reklamınızı gördük. İstanbuldan həftəlik konsolidasiya maşınınız nə vaxt çıxır? 12 palet keramoqranit var.", "sent_at": now_iso},
            ],
        ),
        CrmSocialThread(
            tenant_id=tid, channel="linkedin", sender_name="Lukas Weber", sender_handle="in/lukas-weber-de",
            company_hint="RheinTech Machinery GmbH", route_interest="Düsseldorf → Bakı (Oversized TIR)",
            status="new", assigned_to="Kamran Vəliyev", unread_count=1,
            messages=[
                {"sender": "Lukas Weber", "direction": "in", "text": "Hello U YOL team, we need a reliable partner for Germany to Azerbaijan project cargo (28 tons). Can you quote DAP Baku?", "sent_at": now_iso},
            ],
        ),
    ])

    # 5. Social Media Campaigns & ROI
    db.add_all([
        CrmSocialCampaign(
            tenant_id=tid, name="Türkiyədən Həftəlik LCL Konsolidasiya — Bakıya 4 Günə!",
            platform="instagram", target_corridor="İstanbul / Mersin → Bakı",
            start_date=today - timedelta(days=25), end_date=today + timedelta(days=15),
            budget_azn=Decimal("2200.0000"), spent_azn=Decimal("1650.0000"),
            leads_generated=64, deals_won=11, revenue_azn=Decimal("28400.0000"),
            status="active", post_caption="İstanbul anbarımızdan hər Cümə günü Bakıya birbaşa konsolidasiya reysi! #UYOL #Lojistika",
        ),
        CrmSocialCampaign(
            tenant_id=tid, name="B2B Korporativ Avropa ↔ Azərbaycan TIR Xətti",
            platform="linkedin", target_corridor="Almaniya / Polşa → Bakı",
            start_date=today - timedelta(days=40), end_date=today + timedelta(days=20),
            budget_azn=Decimal("3000.0000"), spent_azn=Decimal("2100.0000"),
            leads_generated=28, deals_won=6, revenue_azn=Decimal("46200.0000"),
            status="active", post_caption="U YOL Logistics — ISO & ADR sertifikatlı beynəlxalq avtoparkla Avropadan Bakıya təhlükəsiz daşıma.",
        ),
        CrmSocialCampaign(
            tenant_id=tid, name="WhatsApp VIP Müştəri — Çin FCL Yeni İl Tarifləri",
            platform="whatsapp", target_corridor="Shenzhen / Ningbo → Bakı",
            start_date=today - timedelta(days=10), end_date=today + timedelta(days=20),
            budget_azn=Decimal("600.0000"), spent_azn=Decimal("420.0000"),
            leads_generated=35, deals_won=5, revenue_azn=Decimal("31500.0000"),
            status="active", post_caption="40HC konteynerlər üçün xüsusi dekabr tarifləri aktivdir. Qiymət üçün cavab yazın!",
        ),
    ])

    # 6. Sales Activities & Support Tickets
    db.add_all([
        CrmActivity(
            tenant_id=tid, record_kind="activity", activity_type="call",
            subject="Gəncə Agro-Fresh — 3 TIR müqavilə qiymətinin təsdiqi zəngi",
            customer_name=a4.company_name, deal_code=d2.deal_code, owner_name="Leyla Həsənli",
            due_date=today, priority="high", status="open",
        ),
        CrmActivity(
            tenant_id=tid, record_kind="activity", activity_type="meeting",
            subject="SOCAR Polymer 2027 illik fraxt tenderi görüşü",
            customer_name=a1.company_name, deal_code=d1.deal_code, owner_name="Kamran Vəliyev",
            due_date=today + timedelta(days=2), priority="urgent", status="open",
        ),
        CrmActivity(
            tenant_id=tid, record_kind="ticket", activity_type="complaint",
            subject="Kontakt Home — Çin konteynerində sənəd gecikməsi sorğusu (SLA 4 saat)",
            customer_name=a5.company_name, deal_code=d3.deal_code, owner_name="Kamran Vəliyev",
            due_date=today, priority="high", status="open",
            outcome_notes="Gömrük brokeri ilə koordinasiya edilir.",
        ),
    ])

    db.add(
        CrmAuditLog(
            tenant_id=tid, actor_name="Sistem", actor_role="sales_manager", action="SYSTEM_INIT",
            entity_type="CRM & Sosial Media Servisi", entity_ref="05-crm",
            summary="Servis 5: CRM & Sosial Media (Müştərilər, Satış Qıfı, Təkliflər, Sosial Inbox, Kampaniyalar) işə salındı.",
        )
    )
    await db.commit()
