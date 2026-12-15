from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.kernel.entitlements import MODULE_CATALOG
from app.kernel.models import (
    CustomColumnDefinition,
    OperationalException,
    Tenant,
    TenantModuleEntitlement,
    User,
)
from app.modules.analytics.models import IntegrationWebhook
from app.modules.commercial.models import CommercialAccount, Quote, RateTariff
from app.modules.customs.models import CustomsDeclaration
from app.modules.documents.models import DocumentTemplate, StoredDocument
from app.modules.finance.models import Invoice, JobCosting
from app.modules.fleet.models import FleetUnit
from app.modules.tms.models import Shipment
from app.modules.visibility.models import (
    MapMarkerProjection,
    NotificationLog,
    PublicTrackingProjection,
)
from app.modules.wms.models import WarehouseItem


BUILTIN_TEMPLATES = [
    {
        "code": "CMR",
        "name": "Beynəlxalq Quru Yük Sənədi (CMR)",
        "category": "shipping",
        "description": "Beynəlxalq avtomobil daşımaları üçün standart CMR qaiməsi.",
        "body_html": """<div style="font-family:Poppins,sans-serif;color:#1E1E1E;padding:28px;border:2px solid #1E1E1E;border-radius:12px;background:#FCFCFC">
  <div style="display:flex;justify-content:space-between;align-items:center;background:#1E1E1E;color:#F2F2F2;padding:18px 22px;border-radius:10px;margin-bottom:20px">
    <div><span style="color:#DDF32C;font-weight:700;font-size:22px">U</span> <span style="font-weight:700;font-size:22px">YOL</span><div style="font-size:11px;opacity:0.8">BEYNƏLXALQ QURU YÜK QAİMƏSİ (CMR)</div></div>
    <div style="text-align:right;font-size:12px"><div><b>Sənəd №:</b> {{doc.number}}</div><div><b>Tarix:</b> {{date}}</div></div>
  </div>
  <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px">
    <tr>
      <td style="border:1px solid #E6E6E6;padding:10px;width:50%"><b>1. Göndərən / Müştəri:</b><br/>{{customer.name}}</td>
      <td style="border:1px solid #E6E6E6;padding:10px;width:50%"><b>2. Daşıma Kodu:</b><br/>{{shipment.code}}</td>
    </tr>
    <tr>
      <td style="border:1px solid #E6E6E6;padding:10px"><b>3. Yükləmə Yeri:</b><br/>{{origin}}</td>
      <td style="border:1px solid #E6E6E6;padding:10px"><b>4. Çatdırılma Yeri:</b><br/>{{destination}}</td>
    </tr>
    <tr>
      <td style="border:1px solid #E6E6E6;padding:10px"><b>5. Nəqliyyat / Sürücü:</b><br/>{{vehicle_plate}} · {{driver_name}}</td>
      <td style="border:1px solid #E6E6E6;padding:10px"><b>6. Çəki və Həcm:</b><br/>{{weight_kg}} kq · {{volume_cbm}} CBM</td>
    </tr>
  </table>
  <div style="border:1px solid #E6E6E6;padding:12px;border-radius:8px;margin-bottom:20px">
    <b>7. Yükün Təsviri:</b> {{cargo_description}}
  </div>
  <div style="display:flex;justify-content:space-between;font-size:12px;margin-top:28px">
    <div><b>Göndərən imza/möhür:</b> _________________</div>
    <div><b>Daşıyıcı imza:</b> _________________</div>
    <div><b>Alıcı təsdiqi:</b> _________________</div>
  </div>
</div>""",
    },
    {
        "code": "BoL",
        "name": "Dəniz Konosamenti (Bill of Lading — MBL/HBL)",
        "category": "shipping",
        "description": "FCL və LCL dəniz konteyner daşımaları üçün rəsmi konosament şablonu.",
        "body_html": """<div style="font-family:Poppins,sans-serif;color:#1E1E1E;padding:28px;border:2px solid #1E1E1E;border-radius:12px;background:#FCFCFC">
  <div style="display:flex;justify-content:space-between;align-items:center;background:#1E1E1E;color:#F2F2F2;padding:18px 22px;border-radius:10px;margin-bottom:20px">
    <div><span style="color:#DDF32C;font-weight:700;font-size:22px">U</span> <span style="font-weight:700;font-size:22px">YOL</span><div style="font-size:11px;opacity:0.8">BILL OF LADING (KONOSAMENT)</div></div>
    <div style="text-align:right;font-size:12px"><div><b>B/L №:</b> {{doc.number}}</div><div><b>Daşıma:</b> {{shipment.code}}</div></div>
  </div>
  <p style="font-size:13px"><b>Yükgöndərən:</b> {{customer.name}} | <b>Yükləmə limanı:</b> {{origin}} | <b>Boşaltma limanı:</b> {{destination}}</p>
  <p style="font-size:13px"><b>Konteyner №:</b> {{container_no}} | <b>Çəki:</b> {{weight_kg}} kq | <b>Həcm:</b> {{volume_cbm}} CBM</p>
  <div style="background:#F2F2F7;padding:12px;border-radius:8px;font-size:13px"><b>Yük:</b> {{cargo_description}}</div>
  <p style="font-size:11px;color:#3A3A3A;margin-top:20px">Tarix: {{date}} · U YOL Logistics ERP tərəfindən yaradılıb.</p>
</div>""",
    },
    {
        "code": "AWB",
        "name": "Hava Yük Sənədi (Air Waybill — AWB)",
        "category": "shipping",
        "description": "Təcili hava yük daşımaları üçün IATA uyğun AWB şablonu.",
        "body_html": """<div style="font-family:Poppins,sans-serif;color:#1E1E1E;padding:28px;border:2px solid #1E1E1E;border-radius:12px;background:#FCFCFC">
  <div style="background:#DDF32C;color:#1E1E1E;padding:14px 20px;border-radius:10px;margin-bottom:18px;display:flex;justify-content:space-between">
    <b>U YOL · AIR WAYBILL (AWB)</b><span>{{doc.number}} · {{date}}</span>
  </div>
  <p style="font-size:13px"><b>Müştəri:</b> {{customer.name}} | <b>Sifariş:</b> {{shipment.code}}</p>
  <p style="font-size:13px"><b>Hava limanı (Çıxış → Təyinat):</b> {{origin}} → {{destination}}</p>
  <p style="font-size:13px"><b>Çəki / Həcm:</b> {{weight_kg}} kq / {{volume_cbm}} CBM</p>
  <p style="font-size:13px"><b>Yük təsviri:</b> {{cargo_description}}</p>
</div>""",
    },
    {
        "code": "CommercialInvoice",
        "name": "Kommersiya Fakturası (Commercial Invoice)",
        "category": "finance",
        "description": "Gömrük rəsmiləşdirilməsi və beynəlxalq hesablaşma üçün faktura şablonu.",
        "body_html": """<div style="font-family:Poppins,sans-serif;color:#1E1E1E;padding:28px;border:1px solid #E6E6E6;border-radius:12px;background:#FCFCFC">
  <div style="display:flex;justify-content:space-between;border-bottom:2px solid #1E1E1E;padding-bottom:12px;margin-bottom:16px">
    <div><b style="font-size:20px">U YOL</b><div style="font-size:12px;color:#3A3A3A">Commercial Invoice</div></div>
    <div style="text-align:right;font-size:12px"><b>Faktura №:</b> {{doc.number}}<br/><b>Tarix:</b> {{date}}</div>
  </div>
  <p style="font-size:13px"><b>Müştəri:</b> {{customer.name}}</p>
  <p style="font-size:13px"><b>Daşıma:</b> {{shipment.code}} ({{origin}} → {{destination}})</p>
  <p style="font-size:13px"><b>Xidmət / Yük:</b> {{cargo_description}}</p>
  <div style="margin-top:16px;padding:12px;background:#1E1E1E;color:#F2F2F2;border-radius:8px;display:flex;justify-content:space-between">
    <span>Yekun Məbləğ:</span><b style="color:#DDF32C">{{total_amount}} {{currency}}</b>
  </div>
</div>""",
    },
    {
        "code": "PackingList",
        "name": "Qablaşdırma Siyahısı (Packing List)",
        "category": "customs",
        "description": "Palet, qutu sayı, brüt/net çəki və CBM göstəriciləri üçün Packing List.",
        "body_html": """<div style="font-family:Poppins,sans-serif;color:#1E1E1E;padding:24px;border:1px solid #E6E6E6;border-radius:12px;background:#FCFCFC">
  <h2 style="margin:0 0 8px">U YOL · PACKING LIST ({{doc.number}})</h2>
  <p style="font-size:13px"><b>Müştəri:</b> {{customer.name}} | <b>Daşıma:</b> {{shipment.code}} | <b>Tarix:</b> {{date}}</p>
  <p style="font-size:13px"><b>Marşrut:</b> {{origin}} → {{destination}}</p>
  <p style="font-size:13px"><b>Yük:</b> {{cargo_description}} | <b>Çəki:</b> {{weight_kg}} kq | <b>Həcm:</b> {{volume_cbm}} CBM</p>
</div>""",
    },
    {
        "code": "FreightContract",
        "name": "Ekspeditor Daşıma Müqaviləsi (E-İmza Hazır)",
        "category": "contract",
        "description": "Müştərilər və daşıyıcılar üçün çərçivə lojistika xidmət müqaviləsi.",
        "body_html": """<div style="font-family:Poppins,sans-serif;color:#1E1E1E;padding:28px;border:1px solid #E6E6E6;border-radius:12px;background:#FCFCFC">
  <h2 style="margin-top:0">LOJİSTİKA VƏ EKSPEDİTOR XİDMƏTİ MÜQAVİLƏSİ № {{doc.number}}</h2>
  <p style="font-size:13px"><b>Tarix:</b> {{date}} · <b>Bakı şəhəri</b></p>
  <p style="font-size:13px">Bir tərəfdən <b>U YOL Logistics MMC</b> («Daşıyıcı»), digər tərəfdən <b>{{customer.name}}</b> («Sifarişçi») aşağıdakı şərtlərlə razılığa gəlirlər:</p>
  <p style="font-size:13px">1. Marşrut: <b>{{origin}} → {{destination}}</b> ({{shipment.code}}).<br/>2. Müqavilə dəyəri: <b>{{total_amount}} {{currency}}</b>.</p>
  <div style="margin-top:20px;padding:10px;background:#F2F2F7;border-radius:8px;font-size:12px">E-İmza statusu: ASAN İmza / SİMA İmza inteqrasiyası üçün rəqəmsal imza bloku hazırdır.</div>
</div>""",
    },
]


async def seed_demo_data(db: AsyncSession) -> None:
    tid = settings.default_tenant_id
    existing = (await db.execute(select(Tenant).where(Tenant.id == tid))).scalar_one_or_none()
    if existing:
        return

    # 1. Tenant, Admin User & All 9 Module Entitlements
    db.add(
        Tenant(
            id=tid,
            name="U YOL Logistics MMC",
            slug="uyol-logistics",
            plan_code="full_enterprise",
            base_currency="AZN",
            country="Azərbaycan",
        )
    )
    db.add(
        User(
            id="user-admin",
            tenant_id=tid,
            email="admin@uyol.az",
            full_name="Elşən Məmmədov",
            role="admin",
        )
    )
    for mod in MODULE_CATALOG:
        db.add(
            TenantModuleEntitlement(
                tenant_id=tid,
                module_key=mod["key"],
                enabled=True,
                seat_limit=100,
                tier="enterprise",
            )
        )

    # 2. Sample Custom Columns (demonstrating user-added columns out-of-the-box)
    db.add_all(
        [
            CustomColumnDefinition(
                tenant_id=tid,
                entity_type="tms_shipments",
                column_key="sigorta_nomresi",
                label="Sığorta №",
                data_type="text",
                order_index=101,
            ),
            CustomColumnDefinition(
                tenant_id=tid,
                entity_type="tms_shipments",
                column_key="oncelik",
                label="Öncəlik",
                data_type="select",
                options=["Standart", "Yüksək", "VIP"],
                order_index=102,
            ),
        ]
    )

    # 3. Commercial Accounts, Rates & Quotes
    db.add_all(
        [
            CommercialAccount(tenant_id=tid, code="CRM-101", company_name="AzərSənaye Holdinq MMC", account_type="customer", country="Azərbaycan", city="Bakı", contact_name="Orxan Əliyev", contact_email="orxan@azersanaye.az", contact_phone="+994502112233", credit_limit_azn=180000, tier="VIP"),
            CommercialAccount(tenant_id=tid, code="CRM-102", company_name="Xəzər Tekstil Qrup MMC", account_type="customer", country="Azərbaycan", city="Sumqayıt", contact_name="Nigar Həsənova", contact_email="nigar@xezertekstil.az", contact_phone="+994553224455", credit_limit_azn=95000, tier="A"),
            CommercialAccount(tenant_id=tid, code="CRM-103", company_name="Baku Electro Tech ASC", account_type="customer", country="Azərbaycan", city="Bakı", contact_name="Rəşad Kərimov", contact_email="reshad@bakuelectro.az", contact_phone="+994514445566", credit_limit_azn=120000, tier="VIP"),
            CommercialAccount(tenant_id=tid, code="CRM-104", company_name="Maersk Line Eurasia", account_type="carrier", country="Danimarka", city="Kopenhagen", contact_name="Lars Jensen", contact_email="eurasia@maersk.com", contact_phone="+4533633363", credit_limit_azn=0, tier="A"),
            CommercialAccount(tenant_id=tid, code="CRM-105", company_name="Anadolu Trans Logistics", account_type="agent", country="Türkiyə", city="İstanbul", contact_name="Mert Yılmaz", contact_email="ops@anadolutrans.tr", contact_phone="+905321112233", credit_limit_azn=60000, tier="A"),
        ]
    )

    db.add_all(
        [
            RateTariff(tenant_id=tid, code="RT-201", carrier_name="U YOL Fleet", mode="road", origin="İstanbul, TR", destination="Bakı, AZ", equipment="TIR 90m³ (FTL)", buy_rate=2450, surcharges=180, currency="USD", transit_days=4, valid_until="2027-06-30"),
            RateTariff(tenant_id=tid, code="RT-202", carrier_name="Maersk Line", mode="sea_fcl", origin="Şanxay, CN", destination="Poti / Bakı, AZ", equipment="40'HC Konteyner", buy_rate=3350, surcharges=420, currency="USD", transit_days=29, valid_until="2027-04-30"),
            RateTariff(tenant_id=tid, code="RT-203", carrier_name="Turkish Cargo", mode="air", origin="Frankfurt, DE", destination="Bakı (GYD), AZ", equipment="Hava Kargo (+500 kq)", buy_rate=2850, surcharges=240, currency="USD", transit_days=2, valid_until="2027-03-31"),
            RateTariff(tenant_id=tid, code="RT-204", carrier_name="U YOL Fleet", mode="road", origin="Rotterdam, NL", destination="Bakı, AZ", equipment="TIR Tentli 92m³", buy_rate=4600, surcharges=320, currency="EUR", transit_days=9, valid_until="2027-05-31"),
            RateTariff(tenant_id=tid, code="RT-205", carrier_name="ADY Express", mode="rail", origin="Bakı, AZ", destination="Almatı, KZ", equipment="40' Dəmir yolu platforması", buy_rate=2150, surcharges=190, currency="USD", transit_days=8, valid_until="2027-08-31"),
        ]
    )

    db.add_all(
        [
            Quote(tenant_id=tid, quote_number="QT-2026-0101", customer_name="Xəzər Tekstil Qrup MMC", mode="road", origin="İstanbul, TR", destination="Bakı, AZ", cargo_description="Tekstil parçaları və aksesuarlar", weight_kg=14200, volume_cbm=48, buy_cost=2630, margin_percent=21, sell_price=3182, currency="USD", status="sent"),
            Quote(tenant_id=tid, quote_number="QT-2026-0102", customer_name="Baku Electro Tech ASC", mode="air", origin="Frankfurt, DE", destination="Bakı, AZ", cargo_description="Sənaye avtomatika sensorları", weight_kg=840, volume_cbm=3.6, buy_cost=3090, margin_percent=19, sell_price=3677, currency="USD", status="draft"),
            Quote(tenant_id=tid, quote_number="QT-2026-0103", customer_name="AzərSənaye Holdinq MMC", mode="sea_fcl", origin="Şanxay, CN", destination="Bakı, AZ", cargo_description="CNC dəzgah ehtiyat hissələri (40'HC)", weight_kg=21500, volume_cbm=62, buy_cost=3770, margin_percent=22, sell_price=4599, currency="USD", status="converted"),
        ]
    )

    # 4. TMS Shipments + Public Tracking Projections
    shipments_seed = [
        dict(
            shipment_code="UY-SHP-1001", tracking_code="UYOL-8841AZ", hierarchy_type="direct", master_ref="",
            customer_name="AzərSənaye Holdinq MMC", carrier_name="U YOL Fleet", mode="road", incoterms="DAP",
            origin="İstanbul, TR", destination="Bakı, AZ", origin_lat=41.0082, origin_lng=28.9784, dest_lat=40.4093, dest_lng=49.8671,
            cargo_description="Sənaye kompressor avadanlıqları", container_or_plate="90-UY-701",
            weight_kg=18400, volume_cbm=58, capacity_cbm=90, packages=24, status="in_transit", progress_percent=68,
            etd="2026-12-12", eta="2026-12-16", last_free_day="2026-12-19", pod_status="pending",
            assigned_driver="Kamran Həsənov", buy_cost=2630, sell_price=3350, currency="USD",
            custom_fields={"sigorta_nomresi": "PAS-2026-881", "oncelik": "VIP"},
            milestones=[
                {"stage": "Yükləmə tamamlandı", "location": "İstanbul, TR", "timestamp": "2026-12-12 09:15", "completed": True},
                {"stage": "Sarp sərhəd keçidi", "location": "Artvin / Batumi", "timestamp": "2026-12-14 07:40", "completed": True},
                {"stage": "Tbilisi tranzit — yoldadır", "location": "Tbilisi, GE", "timestamp": "2026-12-14 14:20", "completed": True},
            ],
        ),
        dict(
            shipment_code="UY-SHP-1002", tracking_code="UYOL-9920CN", hierarchy_type="master", master_ref="MBL-MSK-77821",
            customer_name="Baku Electro Tech ASC", carrier_name="Maersk Line", mode="sea_fcl", incoterms="CIF",
            origin="Şanxay, CN", destination="Poti / Bakı, AZ", origin_lat=31.2304, origin_lng=121.4737, dest_lat=40.4093, dest_lng=49.8671,
            cargo_description="Günəş panelləri və inverterlər (40'HC)", container_or_plate="MSKU-904821-4",
            weight_kg=22800, volume_cbm=64, capacity_cbm=68, packages=36, status="customs_hold", progress_percent=84,
            etd="2026-11-18", eta="2026-12-16", last_free_day="2026-12-16", pod_status="pending",
            assigned_driver="M/V Maersk Altair", buy_cost=3770, sell_price=4680, currency="USD",
            custom_fields={"sigorta_nomresi": "AZS-2026-441", "oncelik": "Yüksək"},
            milestones=[
                {"stage": "Şanxay limanından çıxış", "location": "Şanxay, CN", "timestamp": "2026-11-18 18:00", "completed": True},
                {"stage": "Poti limanına çatdı", "location": "Poti, GE", "timestamp": "2026-12-13 11:30", "completed": True},
                {"stage": "Gömrük yoxlaması (LFD 36 saat)", "location": "Poti Terminal", "timestamp": "2026-12-14 10:00", "completed": True},
            ],
        ),
        dict(
            shipment_code="UY-SHP-1003", tracking_code="UYOL-5512NL", hierarchy_type="house", master_ref="MBL-UY-440",
            customer_name="Xəzər Tekstil Qrup MMC", carrier_name="U YOL Fleet", mode="road", incoterms="EXW",
            origin="Rotterdam, NL", destination="Bakı, AZ", origin_lat=51.9244, origin_lng=4.4777, dest_lat=40.4093, dest_lng=49.8671,
            cargo_description="Avropa boya və parça xammalı (LCL yığma)", container_or_plate="99-UY-312",
            weight_kg=16100, volume_cbm=54, capacity_cbm=90, packages=18, status="delayed", progress_percent=49,
            etd="2026-12-09", eta="2026-12-19", last_free_day="2026-12-23", pod_status="pending",
            assigned_driver="Rəvan Quliyev", buy_cost=4920, sell_price=5380, currency="EUR",
            custom_fields={"sigorta_nomresi": "EUR-2026-119", "oncelik": "Yüksək"},
            milestones=[
                {"stage": "Rotterdam anbarından yükləndi", "location": "Rotterdam, NL", "timestamp": "2026-12-09 10:00", "completed": True},
                {"stage": "Bolqarıstan sərhədində növbə gecikməsi", "location": "Kapıkule, TR", "timestamp": "2026-12-14 08:30", "completed": True},
            ],
        ),
        dict(
            shipment_code="UY-SHP-1004", tracking_code="UYOL-3108DE", hierarchy_type="direct", master_ref="AWB-235-99102",
            customer_name="Baku Electro Tech ASC", carrier_name="Turkish Cargo", mode="air", incoterms="CPT",
            origin="Frankfurt, DE", destination="Bakı, AZ", origin_lat=50.1109, origin_lng=8.6821, dest_lat=40.4093, dest_lng=49.8671,
            cargo_description="Tibbi diaqnostika modulları", container_or_plate="TK-6421-CARGO",
            weight_kg=620, volume_cbm=2.8, capacity_cbm=15, packages=6, status="in_transit", progress_percent=78,
            etd="2026-12-14", eta="2026-12-15", last_free_day="2026-12-17", pod_status="pending",
            assigned_driver="Air Cargo TK-6421", buy_cost=2950, sell_price=3790, currency="USD",
            custom_fields={"sigorta_nomresi": "AIR-2026-092", "oncelik": "VIP"},
            milestones=[
                {"stage": "Frankfurt Cargo qəbulu", "location": "Frankfurt, DE", "timestamp": "2026-12-14 06:00", "completed": True},
                {"stage": "İstanbul hub tranziti", "location": "İstanbul (IST)", "timestamp": "2026-12-14 13:15", "completed": True},
            ],
        ),
        dict(
            shipment_code="UY-SHP-1005", tracking_code="UYOL-7740AE", hierarchy_type="direct", master_ref="",
            customer_name="AzərSənaye Holdinq MMC", carrier_name="U YOL Express", mode="sea_lcl", incoterms="CFR",
            origin="Dubay, AE", destination="Bakı, AZ", origin_lat=25.2048, origin_lng=55.2708, dest_lat=40.4093, dest_lng=49.8671,
            cargo_description="Neft-qaz klapanları və fitinqlər", container_or_plate="CMAU-451092-1",
            weight_kg=8900, volume_cbm=21, capacity_cbm=33, packages=12, status="delivered", progress_percent=100,
            etd="2026-12-01", eta="2026-12-13", last_free_day="2026-12-18", pod_status="missing_overdue",
            assigned_driver="Teymur Vəliyev", buy_cost=1980, sell_price=2640, currency="USD",
            custom_fields={"sigorta_nomresi": "DXB-2026-504", "oncelik": "Standart"},
            milestones=[
                {"stage": "Jebel Ali çıxış", "location": "Dubay, AE", "timestamp": "2026-12-01 12:00", "completed": True},
                {"stage": "Bakı anbarına çatdırıldı (POD gözlənilir)", "location": "Bakı, AZ", "timestamp": "2026-12-13 17:10", "completed": True},
            ],
        ),
        dict(
            shipment_code="UY-SHP-1006", tracking_code="UYOL-2091KZ", hierarchy_type="direct", master_ref="",
            customer_name="Xəzər Tekstil Qrup MMC", carrier_name="ADY Express", mode="rail", incoterms="DAP",
            origin="Bakı, AZ", destination="Almatı, KZ", origin_lat=40.4093, origin_lng=49.8671, dest_lat=43.2220, dest_lng=76.8512,
            cargo_description="İxrac hazır tekstil məhsulları", container_or_plate="RZDU-882104",
            weight_kg=19200, volume_cbm=55, capacity_cbm=68, packages=40, status="in_transit", progress_percent=52,
            etd="2026-12-11", eta="2026-12-19", last_free_day="2026-12-24", pod_status="pending",
            assigned_driver="Orxan Nəbiyev (Dəmir yolu)", buy_cost=2340, sell_price=2980, currency="USD",
            custom_fields={"sigorta_nomresi": "KAZ-2026-309", "oncelik": "Standart"},
            milestones=[
                {"stage": "Ələt Limanı bərə yükləməsi", "location": "Ələt, AZ", "timestamp": "2026-12-11 20:00", "completed": True},
                {"stage": "Aktau limanından Almatıya yola düşdü", "location": "Aktau, KZ", "timestamp": "2026-12-14 04:00", "completed": True},
            ],
        ),
    ]

    for sd in shipments_seed:
        db.add(Shipment(tenant_id=tid, **sd))
        db.add(
            PublicTrackingProjection(
                tenant_id=tid,
                tracking_code=sd["tracking_code"],
                shipment_code=sd["shipment_code"],
                customer_name=sd["customer_name"],
                mode=sd["mode"],
                origin=sd["origin"],
                destination=sd["destination"],
                status=sd["status"],
                progress_percent=sd["progress_percent"],
                eta=sd["eta"],
                last_free_day=sd["last_free_day"],
                milestones=sd["milestones"],
            )
        )
        db.add(
            JobCosting(
                tenant_id=tid,
                shipment_code=sd["shipment_code"],
                customer_name=sd["customer_name"],
                lane=f"{sd['origin']} → {sd['destination']}",
                revenue_sell=sd["sell_price"],
                cost_buy=sd["buy_cost"],
                extra_cost_demurrage=320.0 if sd["shipment_code"] == "UY-SHP-1002" else 0.0,
                storage_cost=85.0 if sd["shipment_code"] == "UY-SHP-1005" else 0.0,
                currency=sd["currency"],
                lfd_date=sd["last_free_day"],
            )
        )

    # 5. Global Fleet Units + World Map Markers (8 Live Units around the World!)
    fleet_seed = [
        dict(
            unit_code="FLT-101", driver_name="Kamran Həsənov", driver_phone="+994 50 311 45 20",
            vehicle_plate="90-UY-701", vehicle_type="tir", status="en_route",
            active_trip_code="GDS-2026-401", active_shipment_code="UY-SHP-1001",
            origin_name="İstanbul, TR", destination_name="Bakı, AZ", eta="2026-12-16 14:00",
            current_lat=41.6938, current_lng=44.8015, speed_kmh=82, heading=95, route_progress=0.68,
            route_points=[[41.0082, 28.9784], [41.2867, 36.33], [41.6168, 41.6367], [41.7151, 44.8271], [40.6828, 46.3606], [40.4093, 49.8671]],
            last_ping_at="2026-12-14 15:45:12",
        ),
        dict(
            unit_code="FLT-102", driver_name="Rəvan Quliyev", driver_phone="+994 55 480 12 90",
            vehicle_plate="99-UY-312", vehicle_type="tir", status="delayed",
            active_trip_code="GDS-2026-402", active_shipment_code="UY-SHP-1003",
            origin_name="Rotterdam, NL", destination_name="Bakı, AZ", eta="2026-12-19 18:00",
            current_lat=41.7200, current_lng=26.3550, speed_kmh=12, heading=120, route_progress=0.49,
            route_points=[[51.9244, 4.4777], [50.1109, 8.6821], [47.4979, 19.0402], [42.6977, 23.3219], [41.0082, 28.9784], [41.7151, 44.8271], [40.4093, 49.8671]],
            last_ping_at="2026-12-14 15:44:50",
        ),
        dict(
            unit_code="FLT-103", driver_name="Kapitan M. Lindqvist", driver_phone="+45 33 63 11 00",
            vehicle_plate="MSKU-904821-4", vehicle_type="vessel", status="customs_hold",
            active_trip_code="GDS-2026-403", active_shipment_code="UY-SHP-1002",
            origin_name="Şanxay, CN", destination_name="Poti / Bakı, AZ", eta="2026-12-16 09:00",
            current_lat=42.1462, current_lng=41.6719, speed_kmh=0, heading=0, route_progress=0.84,
            route_points=[[31.2304, 121.4737], [1.3521, 103.8198], [12.7855, 45.0187], [29.9668, 32.5498], [41.0082, 28.9784], [42.1462, 41.6719], [40.4093, 49.8671]],
            last_ping_at="2026-12-14 15:40:00",
        ),
        dict(
            unit_code="FLT-104", driver_name="Uçuş TK-6421 (Cargo)", driver_phone="+90 212 463 63 63",
            vehicle_plate="TC-JOO", vehicle_type="aircraft", status="en_route",
            active_trip_code="GDS-2026-404", active_shipment_code="UY-SHP-1004",
            origin_name="Frankfurt, DE", destination_name="Bakı (GYD), AZ", eta="2026-12-15 02:30",
            current_lat=41.2753, current_lng=34.5500, speed_kmh=840, heading=96, route_progress=0.72,
            route_points=[[50.1109, 8.6821], [41.2753, 28.7519], [40.4675, 50.0467]],
            last_ping_at="2026-12-14 15:45:40",
        ),
        dict(
            unit_code="FLT-105", driver_name="Orxan Nəbiyev", driver_phone="+994 50 777 81 10",
            vehicle_plate="RZDU-882104", vehicle_type="rail", status="en_route",
            active_trip_code="GDS-2026-405", active_shipment_code="UY-SHP-1006",
            origin_name="Bakı (Ələt), AZ", destination_name="Almatı, KZ", eta="2026-12-19 11:00",
            current_lat=44.8479, current_lng=65.5093, speed_kmh=64, heading=82, route_progress=0.62,
            route_points=[[40.4093, 49.8671], [43.6532, 51.1975], [44.8479, 65.5093], [43.2220, 76.8512]],
            last_ping_at="2026-12-14 15:42:18",
        ),
        dict(
            unit_code="FLT-106", driver_name="Fərid Məmmədli", driver_phone="+994 70 212 99 04",
            vehicle_plate="77-UY-508", vehicle_type="tir", status="en_route",
            active_trip_code="GDS-2026-406", active_shipment_code="UY-SHP-1007",
            origin_name="Dubay (Jebel Ali), AE", destination_name="Bakı, AZ", eta="2026-12-18 16:00",
            current_lat=32.6539, current_lng=51.6660, speed_kmh=74, heading=350, route_progress=0.55,
            route_points=[[25.2048, 55.2708], [27.1832, 56.2666], [32.6539, 51.6660], [38.0962, 46.2738], [40.4093, 49.8671]],
            last_ping_at="2026-12-14 15:43:22",
        ),
        dict(
            unit_code="FLT-107", driver_name="Vüsal Babayev", driver_phone="+994 55 612 34 78",
            vehicle_plate="90-UY-119", vehicle_type="van", status="en_route",
            active_trip_code="GDS-2026-407", active_shipment_code="UY-SND-221",
            origin_name="Bakı, AZ", destination_name="Qəbələ, AZ", eta="2026-12-14 18:30",
            current_lat=40.6314, current_lng=48.6414, speed_kmh=88, heading=295, route_progress=0.58,
            route_points=[[40.4093, 49.8671], [40.6314, 48.6414], [40.9814, 47.8458]],
            last_ping_at="2026-12-14 15:45:55",
        ),
        dict(
            unit_code="FLT-108", driver_name="Teymur Vəliyev", driver_phone="+994 51 908 11 42",
            vehicle_plate="99-UY-884", vehicle_type="truck", status="idle",
            active_trip_code="GDS-2026-408", active_shipment_code="UY-SHP-1005",
            origin_name="Bakı Terminal", destination_name="Sumqayıt Sənaye Zonası", eta="Hazırdır",
            current_lat=40.5855, current_lng=49.6317, speed_kmh=0, heading=0, route_progress=1.0,
            route_points=[[40.4093, 49.8671], [40.5855, 49.6317]],
            last_ping_at="2026-12-14 15:30:00",
        ),
    ]

    for f in fleet_seed:
        db.add(FleetUnit(tenant_id=tid, **f))
        db.add(
            MapMarkerProjection(
                tenant_id=tid,
                unit_code=f["unit_code"],
                driver_name=f["driver_name"],
                driver_phone=f["driver_phone"],
                vehicle_plate=f["vehicle_plate"],
                vehicle_type=f["vehicle_type"],
                status=f["status"],
                active_trip_code=f["active_trip_code"],
                active_shipment_code=f["active_shipment_code"],
                origin_name=f["origin_name"],
                destination_name=f["destination_name"],
                eta=f["eta"],
                lat=f["current_lat"],
                lng=f["current_lng"],
                speed_kmh=f["speed_kmh"],
                route_points=f["route_points"],
                route_progress=f["route_progress"],
                last_ping_at=f["last_ping_at"],
            )
        )

    # 6. WMS Inventory
    db.add_all(
        [
            WarehouseItem(tenant_id=tid, sku_code="SKU-1041", barcode="4760098123401", item_name="Sənaye kompressor hissələri", customer_name="AzərSənaye Holdinq MMC", shipment_code="UY-SHP-1001", zone="ZONA-A", bin_location="A-02-04", quantity=14, unit="palet", weight_kg=8400, volume_cbm=26.5, lot_number="LOT-26-A1", expiry_date="2028-12-01", daily_storage_fee_azn=15, days_stored=6, status="in_stock"),
            WarehouseItem(tenant_id=tid, sku_code="SKU-2088", barcode="4760098123402", item_name="Günəş inverter blokları", customer_name="Baku Electro Tech ASC", shipment_code="UY-SHP-1002", zone="ZONA-B", bin_location="B-01-09", quantity=18, unit="palet", weight_kg=6200, volume_cbm=31.0, lot_number="LOT-26-B4", expiry_date="2029-06-01", daily_storage_fee_azn=14, days_stored=4, status="in_stock"),
            WarehouseItem(tenant_id=tid, sku_code="SKU-3015", barcode="4760098123403", item_name="Tibbi reagentlər (2–8°C)", customer_name="Baku Electro Tech ASC", shipment_code="UY-SHP-1004", zone="SOYUQ", bin_location="S-01-02", quantity=6, unit="qutu", weight_kg=620, volume_cbm=4.2, lot_number="FEFO-1226", expiry_date="2027-02-28", daily_storage_fee_azn=28, days_stored=2, status="in_stock"),
            WarehouseItem(tenant_id=tid, sku_code="SKU-4090", barcode="4760098123404", item_name="Yığma tekstil bağlamaları (Cross-Dock)", customer_name="Xəzər Tekstil Qrup MMC", shipment_code="UY-SHP-1005", zone="CROSS-DOCK", bin_location="CD-03", quantity=22, unit="bağlama", weight_kg=3100, volume_cbm=14.8, lot_number="CD-1412", expiry_date="", is_cross_dock=True, daily_storage_fee_azn=10, days_stored=1, status="cross_dock"),
        ]
    )

    # 7. Customs Declarations
    db.add_all(
        [
            CustomsDeclaration(tenant_id=tid, declaration_number="GB-2026-4001", shipment_code="UY-SHP-1001", customer_name="AzərSənaye Holdinq MMC", direction="import", customs_post="Bakı Baş Gömrük İdarəsi", hs_code="8414.80.11", goods_description="Sənaye hava kompressorları", customs_value_usd=68000, duty_rate_pct=5.0, vat_rate_pct=18.0, sanctions_status="clear", carrier_fraud_check="verified", broker_name="Tural Qasımov", status="submitted"),
            CustomsDeclaration(tenant_id=tid, declaration_number="GB-2026-4002", shipment_code="UY-SHP-1002", customer_name="Baku Electro Tech ASC", direction="import", customs_post="Poti / Qırmızı Körpü Tranzit", hs_code="8541.43.00", goods_description="Günəş panelləri və inverterlər", customs_value_usd=94500, duty_rate_pct=0.0, vat_rate_pct=18.0, sanctions_status="clear", carrier_fraud_check="verified", broker_name="Aysel Rəhimova", status="inspection"),
            CustomsDeclaration(tenant_id=tid, declaration_number="GB-2026-4003", shipment_code="UY-SHP-1003", customer_name="Xəzər Tekstil Qrup MMC", direction="import", customs_post="Sumqayıt Gömrük Postu", hs_code="3204.19.00", goods_description="Sənaye tekstil boyaları (ADR Class 3)", customs_value_usd=41200, duty_rate_pct=5.0, vat_rate_pct=18.0, sanctions_status="clear", carrier_fraud_check="review", is_hazmat_adr=True, un_number="UN1263", broker_name="Tural Qasımov", status="held"),
            CustomsDeclaration(tenant_id=tid, declaration_number="GB-2026-4004", shipment_code="UY-SHP-1006", customer_name="Xəzər Tekstil Qrup MMC", direction="export", customs_post="Ələt Dəniz Limanı Postu", hs_code="6109.10.00", goods_description="İxrac pambıq tekstil məhsulları", customs_value_usd=52000, duty_rate_pct=0.0, vat_rate_pct=0.0, sanctions_status="clear", carrier_fraud_check="verified", broker_name="Aysel Rəhimova", status="cleared"),
        ]
    )

    # 8. Finance Invoices (including 1 AP auto-flagged overcharge!)
    db.add_all(
        [
            Invoice(tenant_id=tid, invoice_number="INV-AR-2026-0101", invoice_type="AR", shipment_code="UY-SHP-1001", counterparty_name="AzərSənaye Holdinq MMC", amount=3350, contracted_amount=3350, paid_amount=1500, currency="USD", fx_rate_to_azn=1.70, due_date="2026-12-28", status="partially_paid", audit_note="Qismən bank ödənişi daxil olub"),
            Invoice(tenant_id=tid, invoice_number="INV-AR-2026-0102", invoice_type="AR", shipment_code="UY-SHP-1002", counterparty_name="Baku Electro Tech ASC", amount=4680, contracted_amount=4680, paid_amount=0, currency="USD", fx_rate_to_azn=1.70, due_date="2026-12-30", status="sent", audit_note="Tarifə tam uyğundur"),
            Invoice(tenant_id=tid, invoice_number="INV-AR-2026-0103", invoice_type="AR", shipment_code="UY-SHP-1004", counterparty_name="Baku Electro Tech ASC", amount=3790, contracted_amount=3790, paid_amount=3790, currency="USD", fx_rate_to_azn=1.70, due_date="2026-12-20", status="paid", audit_note="Tam ödənilib"),
            Invoice(tenant_id=tid, invoice_number="INV-AP-2026-0104", invoice_type="AP", shipment_code="UY-SHP-1002", counterparty_name="Maersk Line Eurasia", amount=4180, contracted_amount=3770, paid_amount=0, currency="USD", fx_rate_to_azn=1.70, due_date="2026-12-25", status="audit_flagged", audit_note="Diqqət: Daşıyıcı fakturası müqavilə tarifindən +410 USD artıqdır!"),
            Invoice(tenant_id=tid, invoice_number="INV-AP-2026-0105", invoice_type="AP", shipment_code="UY-SHP-1003", counterparty_name="Anadolu Trans Logistics", amount=4920, contracted_amount=4920, paid_amount=0, currency="EUR", fx_rate_to_azn=1.85, due_date="2027-01-05", status="sent", audit_note="Tarifə tam uyğundur"),
        ]
    )

    # 9. Document Templates & Saved Documents
    tpl_objs = []
    for t in BUILTIN_TEMPLATES:
        obj = DocumentTemplate(
            tenant_id=tid,
            code=t["code"],
            name=t["name"],
            category=t["category"],
            description=t["description"],
            body_html=t["body_html"],
            is_system=True,
        )
        db.add(obj)
        tpl_objs.append(obj)
    await db.flush()

    db.add_all(
        [
            StoredDocument(
                tenant_id=tid,
                doc_number="DOC-2026-0101",
                title="CMR Qaiməsi — UY-SHP-1001 (İstanbul → Bakı)",
                doc_type="CMR",
                template_id=tpl_objs[0].id,
                reference_type="shipment",
                reference_code="UY-SHP-1001",
                customer_name="AzərSənaye Holdinq MMC",
                rendered_html=tpl_objs[0].body_html.replace("{{doc.number}}", "DOC-2026-0101").replace("{{date}}", "2026-12-14").replace("{{customer.name}}", "AzərSənaye Holdinq MMC").replace("{{shipment.code}}", "UY-SHP-1001").replace("{{origin}}", "İstanbul, TR").replace("{{destination}}", "Bakı, AZ").replace("{{vehicle_plate}}", "90-UY-701").replace("{{driver_name}}", "Kamran Həsənov").replace("{{weight_kg}}", "18400").replace("{{volume_cbm}}", "58").replace("{{cargo_description}}", "Sənaye kompressor avadanlıqları"),
                status="issued",
                esign_status="unsigned",
                created_by="Elşən Məmmədov",
            ),
            StoredDocument(
                tenant_id=tid,
                doc_number="DOC-2026-0102",
                title="Konosament (BoL) — UY-SHP-1002 (Şanxay → Poti)",
                doc_type="BoL",
                template_id=tpl_objs[1].id,
                reference_type="shipment",
                reference_code="UY-SHP-1002",
                customer_name="Baku Electro Tech ASC",
                rendered_html=tpl_objs[1].body_html.replace("{{doc.number}}", "DOC-2026-0102").replace("{{date}}", "2026-12-13").replace("{{customer.name}}", "Baku Electro Tech ASC").replace("{{shipment.code}}", "UY-SHP-1002").replace("{{origin}}", "Şanxay, CN").replace("{{destination}}", "Poti / Bakı, AZ").replace("{{container_no}}", "MSKU-904821-4").replace("{{weight_kg}}", "22800").replace("{{volume_cbm}}", "64").replace("{{cargo_description}}", "Günəş panelləri və inverterlər"),
                status="saved",
                esign_status="integration_ready",
                esign_provider="asan_imza",
                esign_signer="Rəşad Kərimov (ASAN İmza — İnteqrasiya hazırdır)",
                created_by="Elşən Məmmədov",
            ),
        ]
    )

    # 10. Operational Exceptions (Live Exception Command Center)
    db.add_all(
        [
            OperationalException(tenant_id=tid, code="EXC-101", category="lfd_risk", severity="critical", title="Last Free Day 36 saat qalıb — MSKU-904821-4", description="Poti limanında konteyner ödənişsiz qalma müddəti 16 Dekabrda bitir. Gecikmə halında günlük 160 USD demurrage hesablanacaq.", reference_type="shipment", reference_code="UY-SHP-1002", owner_name="Aysel Rəhimova", status="open", sla_due_at="4 saat"),
            OperationalException(tenant_id=tid, code="EXC-102", category="invoice_mismatch", severity="high", title="Daşıyıcı faktura fərqi (+410 USD) — Maersk Line", description="INV-AP-2026-0104 fakturası müqavilə tarifindən (3,770 USD) 410 USD artıq gəlib. Avtomatik audit tərəfindən dayandırıldı.", reference_type="invoice", reference_code="INV-AP-2026-0104", owner_name="Maliyyə Auditi", status="open", sla_due_at="8 saat"),
            OperationalException(tenant_id=tid, code="EXC-103", category="missing_pod", severity="high", title="İmzalı POD gecikir — UY-SHP-1005", description="Yük 13 Dekabrda təhvil verilib, lakin sürücüdən ePOD hələ gəlməyib. Müştəri fakturasının kəsilməsi bloklanıb.", reference_type="shipment", reference_code="UY-SHP-1005", owner_name="Dispetçer Növbəsi", status="in_progress", sla_due_at="2 saat"),
            OperationalException(tenant_id=tid, code="EXC-104", category="delay", severity="medium", title="Sərhəd növbəsi gecikməsi — Kapıkule (99-UY-312)", description="Rotterdam → Bakı TIR daşımasında sərhəd sıxlığına görə ETA 14 saat uzanıb. Müştəriyə proaktiv WhatsApp bildirişi təklif olunur.", reference_type="shipment", reference_code="UY-SHP-1003", owner_name="Kamran Dispetçer", status="open", sla_due_at="6 saat"),
        ]
    )

    # 11. Notifications & Webhooks
    db.add_all(
        [
            NotificationLog(tenant_id=tid, channel="WhatsApp", recipient="AzərSənaye Holdinq MMC", reference_code="UY-SHP-1001", message="Yükünüz (UY-SHP-1001) Tbilisi tranzit nöqtəsini keçdi. Təxmini çatma: 16 Dekabr."),
            NotificationLog(tenant_id=tid, channel="Email", recipient="Baku Electro Tech ASC", reference_code="UY-SHP-1002", message="Diqqət: MSKU-904821-4 konteyneri üçün Poti limanında gömrük yoxlaması davam edir."),
        ]
    )
    db.add(
        IntegrationWebhook(
            tenant_id=tid,
            name="1C Mühasibatlıq Sinxronizasiyası",
            target_url="https://erp-bridge.uyol.az/webhooks/1c",
            event_topics=["fleet.epod.captured", "tms.shipment.created"],
            active=True,
        )
    )

    await db.commit()
