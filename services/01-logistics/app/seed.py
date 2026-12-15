from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.models import (
    AuditLog,
    CarrierRate,
    CustomColumnDefinition,
    EnabledCurrency,
    LogisticsDriver,
    LogisticsException,
    LogisticsSettings,
    Shipment,
    ShipmentExpense,
    Vehicle,
    WarehouseItem,
)


async def seed_logistics_data(db: AsyncSession) -> None:
    tid = config.default_tenant_id
    existing = (await db.execute(select(LogisticsSettings).where(LogisticsSettings.tenant_id == tid))).scalar_one_or_none()
    if existing:
        return

    # 1. Company Settings (Base currency AZN, Default daily delay fee 150 USD, HR disabled by default)
    db.add(
        LogisticsSettings(
            tenant_id=tid,
            company_name="U YOL Logistics MMC",
            base_currency="AZN",
            default_daily_delay_fee=150.0,
            default_delay_fee_currency="USD",
            default_loading_free_hours=24,
            default_unloading_free_hours=24,
            finance_service_enabled=False,
            hr_service_enabled=False,
        )
    )

    # 1b. Initial Enabled Currencies (Managed in Valyuta section when Finance is OFF)
    db.add_all(
        [
            EnabledCurrency(tenant_id=tid, code="AZN", symbol="₼", name="Azərbaycan Manatı"),
            EnabledCurrency(tenant_id=tid, code="USD", symbol="$", name="ABŞ Dolları"),
            EnabledCurrency(tenant_id=tid, code="EUR", symbol="€", name="Avro"),
            EnabledCurrency(tenant_id=tid, code="TRY", symbol="₺", name="Türkiyə Lirəsi"),
            EnabledCurrency(tenant_id=tid, code="GEL", symbol="₾", name="Gürcüstan Larisi"),
            EnabledCurrency(tenant_id=tid, code="RUB", symbol="₽", name="Rusiya Rublu"),
        ]
    )

    # 1c. Initial Local Drivers (Managed in Sürücülər section when HR is OFF)
    seed_drivers = [
        LogisticsDriver(tenant_id=tid, first_name="Kamran", last_name="Həsənov", phone="+994 50 311 45 20", license_number="AZ-CE-48210", status="on_trip"),
        LogisticsDriver(tenant_id=tid, first_name="Rəvan", last_name="Quliyev", phone="+994 55 480 12 90", license_number="AZ-CE-51092", status="on_trip"),
        LogisticsDriver(tenant_id=tid, first_name="Fərid", last_name="Məmmədli", phone="+994 70 212 99 04", license_number="AZ-CE-62319", status="on_trip"),
        LogisticsDriver(tenant_id=tid, first_name="Elvin", last_name="Sadıqov", phone="+994 51 605 22 11", license_number="AZ-CE-39104", status="active"),
        LogisticsDriver(tenant_id=tid, first_name="Teymur", last_name="Vəliyev", phone="+994 50 908 11 42", license_number="AZ-CE-77412", status="on_trip"),
        LogisticsDriver(tenant_id=tid, first_name="Vüsal", last_name="Babayev", phone="+994 55 612 34 78", license_number="AZ-BC-88915", status="active"),
    ]
    db.add_all(seed_drivers)
    await db.flush()

    # 1d. Initial Immutable Audit Log Entry
    db.add(
        AuditLog(
            tenant_id=tid,
            actor_name="Sistem",
            actor_role="system",
            action="SYSTEM_INIT",
            entity_type="Lojistika Servisi",
            entity_ref="01-logistics",
            summary="Lojistika servisi ilkin konfiqurasiya və demo məlumatları ilə işə salındı.",
            http_method="INIT",
            path="/system/init",
            details={"version": "2.0.0"},
        )
    )

    # 2. Sample Custom Columns
    db.add_all(
        [
            CustomColumnDefinition(tenant_id=tid, entity_type="logistics_shipments", column_key="sigorta_no", label="Sığorta №", data_type="text", order_index=101),
            CustomColumnDefinition(tenant_id=tid, entity_type="logistics_shipments", column_key="oncelik", label="Öncəlik", data_type="select", options=["Standart", "Yüksək", "VIP"], order_index=102),
        ]
    )

    # 3. Vehicles (Marka, Model, Yük Həcmi CBM/kg + HR-sız Sürücü Adı, Soyadı, Mobil Nömrəsi)
    vehicles = [
        Vehicle(
            tenant_id=tid, plate_number="90-UY-701", vehicle_type="TIR",
            brand="Mercedes-Benz", model="Actros 1845 LS", year=2024,
            max_volume_cbm=90.0, max_weight_kg=22000.0,
            driver_first_name="Kamran", driver_last_name="Həsənov", driver_phone="+994 50 311 45 20",
            status="on_trip", current_location="Tbilisi → Bakı",
            next_service_date="2027-01-25", insurance_expiry="2027-08-10", permit_expiry="2027-04-30", fuel_l_per_100km=28.5,
        ),
        Vehicle(
            tenant_id=tid, plate_number="99-UY-312", vehicle_type="TIR",
            brand="Volvo", model="FH16 540", year=2023,
            max_volume_cbm=92.0, max_weight_kg=24000.0,
            driver_first_name="Rəvan", driver_last_name="Quliyev", driver_phone="+994 55 480 12 90",
            status="unloading", current_location="Bakı Terminal (Boşaltma gözləyir)",
            next_service_date="2027-02-12", insurance_expiry="2027-06-01", permit_expiry="2027-03-15", fuel_l_per_100km=30.2,
        ),
        Vehicle(
            tenant_id=tid, plate_number="77-UY-508", vehicle_type="Refrijerator",
            brand="MAN", model="TGX 18.510", year=2024,
            max_volume_cbm=86.0, max_weight_kg=21000.0,
            driver_first_name="Fərid", driver_last_name="Məmmədli", driver_phone="+994 70 212 99 04",
            status="loading", current_location="İstanbul — Yükləmə növbəsi",
            next_service_date="2027-03-10", insurance_expiry="2027-09-20", permit_expiry="2027-05-01", fuel_l_per_100km=31.0,
        ),
        Vehicle(
            tenant_id=tid, plate_number="90-UY-445", vehicle_type="TIR",
            brand="Scania", model="R450 Highline", year=2022,
            max_volume_cbm=90.0, max_weight_kg=22500.0,
            driver_first_name="Elvin", driver_last_name="Sadıqov", driver_phone="+994 51 605 22 11",
            status="available", current_location="Bakı Əsas Park",
            next_service_date="2026-12-22", insurance_expiry="2027-05-14", permit_expiry="2027-02-28", fuel_l_per_100km=29.0,
        ),
        Vehicle(
            tenant_id=tid, plate_number="99-UY-884", vehicle_type="Konteyner daşıyan",
            brand="DAF", model="XF 480 FT", year=2023,
            max_volume_cbm=68.0, max_weight_kg=26000.0,
            driver_first_name="Teymur", driver_last_name="Vəliyev", driver_phone="+994 50 908 11 42",
            status="on_trip", current_location="Poti Limanı → Bakı",
            next_service_date="2027-04-05", insurance_expiry="2027-11-01", permit_expiry="2027-06-30", fuel_l_per_100km=30.5,
        ),
        Vehicle(
            tenant_id=tid, plate_number="90-UY-119", vehicle_type="Furqon / Van",
            brand="Ford Trucks", model="Transit 350L Cargo", year=2025,
            max_volume_cbm=15.0, max_weight_kg=1800.0,
            driver_first_name="Vüsal", driver_last_name="Babayev", driver_phone="+994 55 612 34 78",
            status="available", current_location="Bakı ↔ Qəbələ xətti",
            next_service_date="2027-05-01", insurance_expiry="2027-12-01", permit_expiry="2027-12-01", fuel_l_per_100km=10.5,
        ),
    ]
    db.add_all(vehicles)
    await db.flush()

    # 4. Shipments (with realistic Loading/Unloading Deadlines & Overdue Penalties!)
    s1 = Shipment(
        tenant_id=tid, shipment_code="UY-LOG-1001", tracking_code="UYOL-8841AZ",
        customer_name="AzərSənaye Holdinq MMC", mode="road", hierarchy_type="direct",
        origin="İstanbul, TR", destination="Bakı, AZ", cargo_description="Sənaye kompressor avadanlıqları",
        weight_kg=18400, volume_cbm=68, capacity_cbm=90, packages=24,
        vehicle_id=vehicles[0].id, vehicle_plate="90-UY-701", driver_display="Kamran Həsənov (+994 50 311 45 20)",
        carrier_name="U YOL Parkı", freight_price=3350, freight_currency="USD",
        daily_delay_fee=150, delay_fee_currency="USD",
        loading_arrived_at="2026-12-09", loading_deadline="2026-12-10", loading_completed_at="2026-12-12",  # 2 days overdue!
        unloading_arrived_at="", unloading_deadline="2026-12-17", unloading_completed_at="",
        status="in_transit", dispatch_stage="Yoldadır (Tbilisi)", etd="2026-12-12", eta="2026-12-16",
        custom_fields={"sigorta_no": "PAS-2026-881", "oncelik": "VIP"},
    )
    s2 = Shipment(
        tenant_id=tid, shipment_code="UY-LOG-1002", tracking_code="UYOL-5512NL",
        customer_name="Xəzər Tekstil Qrup MMC", mode="road", hierarchy_type="master", master_ref="CONS-TIR-901",
        origin="Rotterdam, NL", destination="Bakı, AZ", cargo_description="Avropa tekstil xammalı (Yığma TIR)",
        weight_kg=19200, volume_cbm=84, capacity_cbm=92, packages=32,
        vehicle_id=vehicles[1].id, vehicle_plate="99-UY-312", driver_display="Rəvan Quliyev (+994 55 480 12 90)",
        carrier_name="U YOL Parkı", freight_price=5400, freight_currency="EUR",
        daily_delay_fee=180, delay_fee_currency="EUR",
        loading_arrived_at="2026-12-03", loading_deadline="2026-12-04", loading_completed_at="2026-12-04",  # On time
        unloading_arrived_at="2026-12-10", unloading_deadline="2026-12-11", unloading_completed_at="",        # Still waiting -> 3 days overdue on Dec 14!
        status="delayed", dispatch_stage="Boşaltmada gecikmə", etd="2026-12-04", eta="2026-12-10",
        custom_fields={"sigorta_no": "EUR-2026-119", "oncelik": "Yüksək"},
    )
    s3 = Shipment(
        tenant_id=tid, shipment_code="UY-LOG-1003", tracking_code="UYOL-7102TR",
        customer_name="Qafqaz Qida İxrac MMC", mode="road", hierarchy_type="house", master_ref="CONS-TIR-901",
        origin="İstanbul, TR", destination="Bakı, AZ", cargo_description="Soyudulmuş qida məhsulları (+4°C)",
        weight_kg=14800, volume_cbm=62, capacity_cbm=86, packages=20,
        vehicle_id=vehicles[2].id, vehicle_plate="77-UY-508", driver_display="Fərid Məmmədli (+994 70 212 99 04)",
        carrier_name="U YOL Parkı", freight_price=2950, freight_currency="USD",
        daily_delay_fee=200, delay_fee_currency="USD",
        loading_arrived_at="2026-12-13", loading_deadline="2026-12-14", loading_completed_at="",
        unloading_arrived_at="", unloading_deadline="2026-12-19", unloading_completed_at="",
        status="loading", dispatch_stage="Yükləmədə (İstanbul)", etd="2026-12-14", eta="2026-12-18",
        custom_fields={"sigorta_no": "QFD-2026-044", "oncelik": "VIP"},
    )
    s4 = Shipment(
        tenant_id=tid, shipment_code="UY-LOG-1004", tracking_code="UYOL-9920CN",
        customer_name="Baku Electro Tech ASC", mode="sea_fcl", hierarchy_type="master", master_ref="MBL-MSK-77821",
        origin="Şanxay, CN", destination="Poti / Bakı, AZ", cargo_description="Günəş panelləri və inverterlər (40'HC)",
        weight_kg=22800, volume_cbm=64, capacity_cbm=68, packages=36,
        vehicle_id=vehicles[4].id, vehicle_plate="99-UY-884", driver_display="Teymur Vəliyev (+994 50 908 11 42)",
        carrier_name="Maersk Line", freight_price=4680, freight_currency="USD",
        daily_delay_fee=160, delay_fee_currency="USD",
        loading_arrived_at="2026-11-16", loading_deadline="2026-11-18", loading_completed_at="2026-11-18",
        unloading_arrived_at="", unloading_deadline="2026-12-16", unloading_completed_at="",
        port_lfd_date="2026-12-16",
        status="in_transit", dispatch_stage="Poti Limanından Bakıya çıxış", etd="2026-11-18", eta="2026-12-16",
        custom_fields={"sigorta_no": "AZS-2026-441", "oncelik": "Yüksək"},
    )
    s5 = Shipment(
        tenant_id=tid, shipment_code="UY-LOG-1005", tracking_code="UYOL-2204AZ",
        customer_name="Qəbələ Agro MMC", mode="parcel", hierarchy_type="direct",
        origin="Bakı, AZ", destination="Qəbələ, AZ", cargo_description="U-Send Şəhərlərarası bağlama və ehtiyat hissələri",
        weight_kg=850, volume_cbm=7.5, capacity_cbm=15, packages=18,
        vehicle_id=vehicles[5].id, vehicle_plate="90-UY-119", driver_display="Vüsal Babayev (+994 55 612 34 78)",
        carrier_name="U YOL Parkı", freight_price=420, freight_currency="AZN",
        daily_delay_fee=100, delay_fee_currency="AZN",
        loading_arrived_at="2026-12-14", loading_deadline="2026-12-14", loading_completed_at="2026-12-14",
        unloading_arrived_at="2026-12-14", unloading_deadline="2026-12-15", unloading_completed_at="2026-12-14",
        status="delivered", dispatch_stage="Təhvil verilib (Qayıdış yükü gözləyir)", etd="2026-12-14", eta="2026-12-14",
        custom_fields={"sigorta_no": "USND-102", "oncelik": "Standart"},
    )
    db.add_all([s1, s2, s3, s4, s5])
    await db.flush()

    # 5. Multi-item Additional Expenses (different currencies on the SAME shipment!)
    db.add_all(
        [
            ShipmentExpense(tenant_id=tid, shipment_id=s1.id, shipment_code=s1.shipment_code, vehicle_plate="90-UY-701", category="Sərhəd / DOZVOL", reason="Sarp sərhəd keçidi və tranzit icazə rüsumu", amount=3200, currency="TRY", billable_to_customer=False, expense_date="2026-12-13"),
            ShipmentExpense(tenant_id=tid, shipment_id=s1.id, shipment_code=s1.shipment_code, vehicle_plate="90-UY-701", category="Yol rüsumu (Toll)", reason="Gürcüstan magistral yol kartı", amount=145, currency="GEL", billable_to_customer=False, expense_date="2026-12-14"),
            ShipmentExpense(tenant_id=tid, shipment_id=s1.id, shipment_code=s1.shipment_code, vehicle_plate="90-UY-701", category="Yükləmə-boşaltma / Forklift", reason="İstanbul anbarında əlavə forklift xidməti", amount=120, currency="USD", billable_to_customer=True, expense_date="2026-12-12"),

            ShipmentExpense(tenant_id=tid, shipment_id=s2.id, shipment_code=s2.shipment_code, vehicle_plate="99-UY-312", category="Yol təmiri", reason="Bolqarıstanda sağ arxa təkər dəyişimi", amount=290, currency="EUR", billable_to_customer=False, expense_date="2026-12-07"),
            ShipmentExpense(tenant_id=tid, shipment_id=s2.id, shipment_code=s2.shipment_code, vehicle_plate="99-UY-312", category="Parkinq / Eskort", reason="Bakı terminalında əlavə 3 günlük mühafizəli dayanacaq", amount=150, currency="AZN", billable_to_customer=True, expense_date="2026-12-13"),

            ShipmentExpense(tenant_id=tid, shipment_id=s4.id, shipment_code=s4.shipment_code, vehicle_plate="99-UY-884", category="Liman / Terminal", reason="Poti konteyner kran və terminal xidməti", amount=240, currency="USD", billable_to_customer=True, expense_date="2026-12-13"),
        ]
    )

    # 6. Warehouse Items (WMS)
    db.add_all(
        [
            WarehouseItem(tenant_id=tid, sku_code="SKU-1041", barcode="4760098123401", item_name="Sənaye kompressor hissələri", customer_name="AzərSənaye Holdinq MMC", shipment_code="UY-LOG-1001", zone="ZONA-A", bin_location="A-02-04", quantity=14, unit="palet", weight_kg=8400, volume_cbm=26.5, lot_number="LOT-26-A1", expiry_date="2028-12-01", daily_storage_fee=15, storage_currency="AZN", days_stored=6, status="in_stock"),
            WarehouseItem(tenant_id=tid, sku_code="SKU-2088", barcode="4760098123402", item_name="Günəş inverter blokları", customer_name="Baku Electro Tech ASC", shipment_code="UY-LOG-1004", zone="ZONA-B", bin_location="B-01-09", quantity=18, unit="palet", weight_kg=6200, volume_cbm=31.0, lot_number="LOT-26-B4", expiry_date="2029-06-01", daily_storage_fee=10, storage_currency="USD", days_stored=4, status="in_stock"),
            WarehouseItem(tenant_id=tid, sku_code="SKU-3015", barcode="4760098123403", item_name="Soyudulmuş qida partiyası (+4°C)", customer_name="Qafqaz Qida İxrac MMC", shipment_code="UY-LOG-1003", zone="SOYUQ", bin_location="S-01-02", quantity=10, unit="palet", weight_kg=4200, volume_cbm=14.0, lot_number="FEFO-1226", expiry_date="2027-01-20", daily_storage_fee=25, storage_currency="AZN", days_stored=3, status="in_stock"),
            WarehouseItem(tenant_id=tid, sku_code="SKU-4090", barcode="4760098123404", item_name="Yığma tekstil bağlamaları (Cross-Dock)", customer_name="Xəzər Tekstil Qrup MMC", shipment_code="UY-LOG-1002", zone="CROSS-DOCK", bin_location="CD-03", quantity=22, unit="bağlama", weight_kg=3100, volume_cbm=14.8, lot_number="CD-1412", expiry_date="", is_cross_dock=True, daily_storage_fee=12, storage_currency="AZN", days_stored=1, status="cross_dock"),
        ]
    )

    # 7. Carrier Rates
    db.add_all(
        [
            CarrierRate(tenant_id=tid, rate_code="CR-101", carrier_name="U YOL Parkı (Öz TIR)", mode="road", origin="İstanbul, TR", destination="Bakı, AZ", equipment="TIR 90m³ (FTL)", buy_rate=2450, surcharges=180, currency="USD", transit_days=4, reliability_score=4.9),
            CarrierRate(tenant_id=tid, rate_code="CR-102", carrier_name="Maersk Line", mode="sea_fcl", origin="Şanxay, CN", destination="Poti / Bakı, AZ", equipment="40'HC Konteyner", buy_rate=3350, surcharges=420, currency="USD", transit_days=29, reliability_score=4.6),
            CarrierRate(tenant_id=tid, rate_code="CR-103", carrier_name="Turkish Cargo", mode="air", origin="Frankfurt, DE", destination="Bakı (GYD), AZ", equipment="Hava Kargo (+500 kq)", buy_rate=2850, surcharges=240, currency="USD", transit_days=2, reliability_score=4.8),
            CarrierRate(tenant_id=tid, rate_code="CR-104", carrier_name="Anadolu Trans TIR", mode="road", origin="Rotterdam, NL", destination="Bakı, AZ", equipment="TIR 92m³", buy_rate=4600, surcharges=310, currency="EUR", transit_days=9, reliability_score=4.5),
            CarrierRate(tenant_id=tid, rate_code="CR-105", carrier_name="ADY Express", mode="rail", origin="Bakı, AZ", destination="Almatı, KZ", equipment="40' Vaqon", buy_rate=2150, surcharges=190, currency="USD", transit_days=8, reliability_score=4.7),
        ]
    )

    # 8. Logistics Exceptions
    db.add_all(
        [
            LogisticsException(tenant_id=tid, code="LOG-EX-101", category="deadline_overdue", severity="critical", title="Boşaltma Deadline 3 gün gecikib — UY-LOG-1002 (99-UY-312)", description="Yük sahibi (Xəzər Tekstil Qrup MMC) 11 Dekabr boşaltma deadline-ını keçib. Avtomatik 3 gün × 180 EUR = 540 EUR boşdayanma ödənişi hesablanıb.", reference_code="UY-LOG-1002", owner_name="Dispetçer Növbəsi", sla_due="2 saat"),
            LogisticsException(tenant_id=tid, code="LOG-EX-102", category="deadline_overdue", severity="high", title="Yükləmə Deadline 2 gün gecikmişdi — UY-LOG-1001 (90-UY-701)", description="İstanbul yükləməsi 10 Dekabr əvəzinə 12 Dekabrda tamamlandı. 2 gün × 150 USD = 300 USD gecikmə ödənişi qeydə alınıb.", reference_code="UY-LOG-1001", owner_name="Əməliyyat Meneceri", sla_due="6 saat"),
            LogisticsException(tenant_id=tid, code="LOG-EX-103", category="lfd_risk", severity="high", title="Poti Limanı Last Free Day 48 saat qalıb — UY-LOG-1004", description="40'HC konteynerin ödənişsiz liman müddəti 16 Dekabrda bitir.", reference_code="UY-LOG-1004", owner_name="Liman Koordinatoru", sla_due="4 saat"),
            LogisticsException(tenant_id=tid, code="LOG-EX-104", category="maintenance", severity="medium", title="Texniki baxış yaxınlaşır — Scania R450 (90-UY-445)", description="Planlı texniki baxış tarixi 22 Dekabr 2026. Uzun reysdən əvvəl servisə salınmalıdır.", reference_code="90-UY-445", owner_name="Avtopark Mexaniki", sla_due="3 gün"),
        ]
    )

    await db.commit()
