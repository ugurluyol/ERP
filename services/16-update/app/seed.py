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
            company_name="UYOL Logistics MMC",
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
        carrier_name="UYOL Parkı", freight_price=3350, freight_currency="USD",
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
        carrier_name="UYOL Parkı", freight_price=5400, freight_currency="EUR",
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
        carrier_name="UYOL Parkı", freight_price=2950, freight_currency="USD",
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
        carrier_name="UYOL Parkı", freight_price=420, freight_currency="AZN",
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
            CarrierRate(tenant_id=tid, rate_code="CR-101", carrier_name="UYOL Parkı (Öz TIR)", mode="road", origin="İstanbul, TR", destination="Bakı, AZ", equipment="TIR 90m³ (FTL)", buy_rate=2450, surcharges=180, currency="USD", transit_days=4, reliability_score=4.9),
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


def build_update_test_state() -> dict:
    """
    Rich Azerbaijani test dataset for `16-update` showcasing:
      - 3 Direct single-vehicle trips (0 transfers)
      - 1 Single-transfer trip (TIR -> TIR at Sarp border)
      - 1 Two-transfer multimodal trip (Ship -> Rail -> TIR)
      - 1 Three-transfer multimodal trip (Air -> TIR -> Ferry -> TIR)
      - 1 Fresh booking in stage 3 (Qiymət)
      - 1 Closed multimodal trip (9/9 completed, Rail -> TIR)
    Plus realistic fleet, trailers, drivers, TIR carnets, DOZVOL permits, clients, carriers, and routes.
    """
    from datetime import date, timedelta

    today = date.today()

    def d_off(days: int) -> str:
        return (today + timedelta(days=days)).isoformat()

    stage_names = [
        "1. Sifariş",
        "2. Maşın",
        "3. Qiymət",
        "4. Sənədlər",
        "5. Yükləndi",
        "6. Yolda",
        "7. Boşaldı",
        "8. Ödəniş",
        "9. Bağlandı",
    ]

    def make_tl(done_count: int, start_offset: int) -> list[dict]:
        items = []
        for idx, nm in enumerate(stage_names):
            done = idx < done_count
            dt = d_off(start_offset + idx) if done else ""
            items.append({"name": nm, "done": done, "date": dt, "at": f"{dt} 10:00" if dt else "", "note": ""})
        return items

    trucks = [
        {
            "plate": "99-UY-101", "own": "oz", "brand": "Mercedes-Benz", "model": "Actros 1848 LS", "year": 2024,
            "driver": "Rəşad Məmmədov", "trailer": "99-ZP-401", "active": True,
            "docs": {"tex": d_off(120), "sig": d_off(22), "adr": d_off(190)},
        },
        {
            "plate": "77-UY-205", "own": "ortaq", "brand": "Volvo", "model": "FH 500", "year": 2023,
            "driver": "Elvin Quliyev", "trailer": "77-ZP-502", "active": True,
            "docs": {"tex": d_off(85), "sig": d_off(14), "adr": d_off(240)},
        },
        {
            "plate": "77-UY-508", "own": "oz", "brand": "MAN", "model": "TGX 18.510", "year": 2024,
            "driver": "Fərid Məmmədli", "trailer": "77-ZP-508", "active": True,
            "docs": {"tex": d_off(160), "sig": d_off(180), "adr": d_off(110)},
        },
        {
            "plate": "90-UY-701", "own": "oz", "brand": "Scania", "model": "R500 Highline", "year": 2023,
            "driver": "Kamran Həsənov", "trailer": "90-ZP-701", "active": True,
            "docs": {"tex": d_off(6), "sig": d_off(140), "adr": d_off(210)},
        },
        {
            "plate": "90-UY-445", "own": "oz", "brand": "DAF", "model": "XF 480 FT", "year": 2022,
            "driver": "Teymur Vəliyev", "trailer": "90-ZP-445", "active": True,
            "docs": {"tex": d_off(200), "sig": d_off(95), "adr": d_off(180)},
        },
        {
            "plate": "34-TR-812", "own": "kenar", "brand": "Ford F-MAX", "model": "500", "year": 2023,
            "driver": "Murat Kaya", "trailer": "34-DT-812", "active": True,
            "docs": {"tex": d_off(150), "sig": d_off(150)},
        },
    ]

    trailers = [
        {"plate": "99-ZP-401", "type": "Tent 92m³", "ton": 22, "m3": 92, "truck": "99-UY-101", "active": True},
        {"plate": "77-ZP-502", "type": "Tent 90m³", "ton": 22, "m3": 90, "truck": "77-UY-205", "active": True},
        {"plate": "77-ZP-508", "type": "Refrijerator (-20°C)", "ton": 20, "m3": 86, "truck": "77-UY-508", "active": True},
        {"plate": "90-ZP-701", "type": "Konteyner platforması", "ton": 26, "m3": 68, "truck": "90-UY-701", "active": True},
        {"plate": "90-ZP-445", "type": "Mega Tent 100m³", "ton": 24, "m3": 100, "truck": "90-UY-445", "active": True},
    ]

    drivers = [
        {"id": "drv-1", "name": "Rəşad Məmmədov", "pos": "Beynəlxalq Sürücü", "emp": "Öz əməkdaşımız", "phone": "+994 50 321 45 67", "cat": "CE", "active": True, "docs": {"ves": d_off(300), "tax": d_off(120), "pas": d_off(500), "viz": d_off(19)}},
        {"id": "drv-2", "name": "Elvin Quliyev", "pos": "Beynəlxalq Sürücü", "emp": "Partnyor", "phone": "+994 55 412 88 90", "cat": "CE", "active": True, "docs": {"ves": d_off(240), "tax": d_off(95), "pas": d_off(410), "viz": d_off(60)}},
        {"id": "drv-3", "name": "Fərid Məmmədli", "pos": "Beynəlxalq Sürücü", "emp": "Öz əməkdaşımız", "phone": "+994 70 212 99 04", "cat": "CE", "active": True, "docs": {"ves": d_off(360), "tax": d_off(180), "pas": d_off(480), "viz": d_off(90)}},
        {"id": "drv-4", "name": "Kamran Həsənov", "pos": "Beynəlxalq Sürücü", "emp": "Öz əməkdaşımız", "phone": "+994 50 311 45 20", "cat": "CE", "active": True, "docs": {"ves": d_off(180), "tax": d_off(12), "pas": d_off(380), "viz": d_off(110)}},
        {"id": "drv-5", "name": "Teymur Vəliyev", "pos": "Beynəlxalq Sürücü", "emp": "Öz əməkdaşımız", "phone": "+994 50 908 11 42", "cat": "CE", "active": True, "docs": {"ves": d_off(400), "tax": d_off(200), "pas": d_off(600), "viz": d_off(130)}},
        {"id": "drv-6", "name": "Murat Kaya", "pos": "Kənar Sürücü", "emp": "Anadolu Trans", "phone": "+90 532 411 22 33", "cat": "CE", "active": True, "docs": {"ves": d_off(320), "tax": d_off(160), "pas": d_off(450)}},
    ]

    tirs = [
        {"no": "XZ-8841201", "sheets": 14, "used": 4, "valid": d_off(45), "status": "reys", "trip": "U-501", "truck": "99-UY-101", "driver": "Rəşad Məmmədov"},
        {"no": "XZ-8841202", "sheets": 14, "used": 2, "valid": d_off(16), "status": "reys", "trip": "U-502", "truck": "77-UY-205", "driver": "Elvin Quliyev"},
        {"no": "XZ-8841203", "sheets": 6, "used": 4, "valid": d_off(90), "status": "sur", "trip": "U-504", "truck": "99-UY-101", "driver": "Rəşad Məmmədov"},
        {"no": "XZ-8841204", "sheets": 14, "used": 0, "valid": d_off(120), "status": "anbar", "trip": "", "truck": "", "driver": ""},
        {"no": "XZ-8841190", "sheets": 14, "used": 14, "valid": d_off(30), "status": "tehvil", "trip": "U-508", "truck": "90-UY-445", "driver": "Teymur Vəliyev"},
    ]

    permits = [
        {"id": "prm-1", "country": "RU", "type": "İkitərəfli", "no": "RU-2026-0412", "valid": d_off(150), "status": "reys", "trip": "U-501", "truck": "99-UY-101"},
        {"id": "prm-2", "country": "TR", "type": "İkitərəfli", "no": "TR-2026-0891", "valid": d_off(180), "status": "reys", "trip": "U-502", "truck": "77-UY-205"},
        {"id": "prm-3", "country": "GE", "type": "Tranzit", "no": "GE-2026-0215", "valid": d_off(120), "status": "reys", "trip": "U-504", "truck": "99-UY-101"},
        {"id": "prm-4", "country": "KZ", "type": "Üçüncü ölkə", "no": "KZ-2026-0094", "valid": d_off(200), "status": "reys", "trip": "U-506", "truck": "KZ-412-AA"},
        {"id": "prm-5", "country": "TR", "type": "Tranzit", "no": "TR-2026-0910", "valid": d_off(240), "status": "anbar", "trip": "", "truck": ""},
        {"id": "prm-6", "country": "GE", "type": "İkitərəfli", "no": "GE-2026-0301", "valid": d_off(240), "status": "anbar", "trip": "", "truck": ""},
    ]

    clients = [
        {"name": "AFEZCO", "voen": "9000000161", "phone": "+994 12 404 10 20", "email": "logistics@afezco.az"},
        {"name": "AzərSənaye Holdinq MMC", "voen": "1401234561", "phone": "+994 12 490 22 11", "email": "ops@azersanaye.az"},
        {"name": "Qafqaz Qida İxrac MMC", "voen": "1700987651", "phone": "+994 50 220 30 40", "email": "export@qafqazqida.az"},
        {"name": "Med al Metal MMC", "voen": "1905837331", "phone": "+994 55 310 55 12", "email": "supply@medalmetal.az"},
        {"name": "Baku Electro Tech ASC", "voen": "1500443321", "phone": "+994 12 511 90 00", "email": "cargo@bakuelectro.az"},
        {"name": "Caspian Pharma MMC", "voen": "1300778891", "phone": "+994 12 566 44 10", "email": "coldchain@caspianpharma.az"},
        {"name": "Xəzər Tekstil Qrup MMC", "voen": "1600221141", "phone": "+994 50 441 77 88", "email": "import@xezertekstil.az"},
        {"name": "Metkons Səkinə MMC", "voen": "1800991121", "phone": "+994 50 612 33 44", "email": "logistics@metkons.az"},
    ]

    carriers = [
        {"name": "UYOL Parkı", "phone": "+994 12 555 00 00", "country": "AZ"},
        {"name": "Anadolu Trans", "phone": "+90 212 555 44 33", "country": "TR"},
        {"name": "Maersk Line", "phone": "+995 32 220 11 00", "country": "DK"},
        {"name": "ADY Express", "phone": "+994 12 599 10 00", "country": "AZ"},
        {"name": "ASCO Ro-Ro Bərə", "phone": "+994 12 404 37 00", "country": "AZ"},
        {"name": "Lufthansa Cargo", "phone": "+49 69 696 0", "country": "DE"},
    ]

    routes = [
        {"id": "rt-1", "from": "Ələt (AZ)", "to": "Moskva (RU)", "via": "Samur · Mahaçqala · Volqoqrad", "km": 2180, "days": 6, "cross": 1, "tolls": 160, "ferry": 0, "pay": 420},
        {"id": "rt-2", "from": "Bakı (AZ)", "to": "İstanbul (TR)", "via": "Tbilisi · Sarp · Trabzon", "km": 2210, "days": 4, "cross": 2, "tolls": 180, "ferry": 0, "pay": 450},
        {"id": "rt-3", "from": "İstanbul (TR)", "to": "Bakı (AZ)", "via": "Sarp · Tbilisi · Qırmızı Körpü", "km": 2210, "days": 4, "cross": 2, "tolls": 180, "ferry": 0, "pay": 450},
        {"id": "rt-4", "from": "Bakı (AZ)", "to": "Ankara (TR)", "via": "Qırmızı Körpü · Sarp (Yükötürmə)", "km": 1760, "days": 4, "cross": 2, "tolls": 140, "ferry": 0, "pay": 390},
        {"id": "rt-5", "from": "Şanxay (CN)", "to": "Gəncə (AZ)", "via": "Poti Limanı · Bakı-Keşlə (Multimodal)", "km": 9400, "days": 28, "cross": 3, "tolls": 220, "ferry": 0, "pay": 650},
        {"id": "rt-6", "from": "Frankfurt (DE)", "to": "Almatı (KZ)", "via": "Bakı GYD · Ələt Bərə · Aktau", "km": 5850, "days": 9, "cross": 3, "tolls": 190, "ferry": 950, "pay": 720},
        {"id": "rt-7", "from": "Bakı (AZ)", "to": "Tbilisi (GE)", "via": "Qırmızı Körpü", "km": 560, "days": 1.5, "cross": 1, "tolls": 45, "ferry": 0, "pay": 150},
        {"id": "rt-8", "from": "Çerepovets (RU)", "to": "Ağdam (AZ)", "via": "Yalama · Yevlax D/Y Terminal", "km": 2480, "days": 8, "cross": 1, "tolls": 110, "ferry": 0, "pay": 380},
    ]

    trips = [
        # 1) Direct TIR (0 transfers) — Yolda
        {
            "id": "U-501", "co": "E", "mgr": "Simran İbrahimzadə", "client": "AFEZCO",
            "from": "Ələt (AZ)", "to": "Moskva (RU)", "via": "Yalama – Samur · Mahaçqala",
            "load": d_off(-4), "mode": "avto", "price": 3400, "cur": "USD", "tirNo": "XZ-8841201",
            "cargo": {"name": "Alüminium profillər", "type": "FTL", "kg": 20500, "m3": 84, "pcs": 32},
            "veh": [{"truck": "99-UY-101", "trailer": "99-ZP-401", "driver": "Rəşad Məmmədov", "carrier": "UYOL Parkı"}],
            "legs": [
                {
                    "id": "leg-501-1", "seq": 1, "mode": "avto", "color": "#DDF32C",
                    "from": "Ələt (AZ)", "to": "Moskva (RU)",
                    "vehicle": "99-UY-101 / 99-ZP-401", "driver": "Rəşad Məmmədov", "carrier": "UYOL Parkı",
                    "status": "in_transit", "startDate": d_off(-4), "endDate": d_off(2),
                    "transferHub": "", "transferReason": "", "note": "Birbaşa TIR daşıması · Samur sərhədini keçdi",
                }
            ],
            "tl": make_tl(5, -7),
            "exp": [
                {"id": "e501-1", "date": d_off(-3), "cat": "Yanacaq", "amt": 420, "cur": "USD", "note": "Bakı → Mahaçqala dizel"},
                {"id": "e501-2", "date": d_off(-2), "cat": "Yol rüsumu", "amt": 95, "cur": "USD", "note": "Platon yol kartı"},
            ],
            "pay": [{"id": "p501-1", "date": d_off(-5), "dir": "in", "amt": 1700, "cur": "USD", "note": "50% avans"}],
            "ev": [{"date": d_off(-2), "time": "14:20", "type": "Sərhəd keçidi", "place": "Yalama – Samur", "note": "Problemsiz keçdi"}],
            "notes": "Birbaşa FTL reys · nəqliyyat dəyişimi yoxdur",
        },
        # 2) Direct TIR (0 transfers) — Yükləndi
        {
            "id": "U-502", "co": "E", "mgr": "Tələt Zülfüqarov", "client": "AzərSənaye Holdinq MMC",
            "from": "Bakı (AZ)", "to": "İstanbul (TR)", "via": "Qırmızı Körpü · Sarp",
            "load": d_off(-2), "mode": "avto", "price": 3150, "cur": "USD", "tirNo": "XZ-8841202",
            "cargo": {"name": "Sənaye kompressorları", "type": "FTL", "kg": 18400, "m3": 76, "pcs": 24},
            "veh": [{"truck": "77-UY-205", "trailer": "77-ZP-502", "driver": "Elvin Quliyev", "carrier": "UYOL Parkı"}],
            "legs": [
                {
                    "id": "leg-502-1", "seq": 1, "mode": "avto", "color": "#DDF32C",
                    "from": "Bakı (AZ)", "to": "İstanbul (TR)",
                    "vehicle": "77-UY-205 / 77-ZP-502", "driver": "Elvin Quliyev", "carrier": "UYOL Parkı",
                    "status": "loaded", "startDate": d_off(-2), "endDate": d_off(3),
                    "transferHub": "", "transferReason": "", "note": "CMR və TIR Carnet təsdiqləndi",
                }
            ],
            "tl": make_tl(4, -5),
            "exp": [{"id": "e502-1", "date": d_off(-2), "cat": "Yanacaq", "amt": 360, "cur": "USD", "note": "İlkin yanacaq"}],
            "pay": [{"id": "p502-1", "date": d_off(-3), "dir": "in", "amt": 1500, "cur": "USD", "note": "Avans"}],
            "ev": [],
            "notes": "Birbaşa Bakı → İstanbul TIR reysi",
        },
        # 3) Direct Refrijerator TIR (0 transfers) — Boşaldı (Ödəniş gözləyir)
        {
            "id": "U-503", "co": "S", "mgr": "Simran İbrahimzadə", "client": "Qafqaz Qida İxrac MMC",
            "from": "İstanbul (TR)", "to": "Bakı (AZ)", "via": "Sarp · Tbilisi",
            "load": d_off(-9), "mode": "avto", "price": 2950, "cur": "USD", "tirNo": "",
            "cargo": {"name": "Soyudulmuş qida (+4°C)", "type": "REF", "kg": 15200, "m3": 68, "pcs": 22},
            "veh": [{"truck": "77-UY-508", "trailer": "77-ZP-508", "driver": "Fərid Məmmədli", "carrier": "UYOL Parkı"}],
            "legs": [
                {
                    "id": "leg-503-1", "seq": 1, "mode": "avto", "color": "#DDF32C",
                    "from": "İstanbul (TR)", "to": "Bakı (AZ)",
                    "vehicle": "77-UY-508 / 77-ZP-508 (Ref)", "driver": "Fərid Məmmədli", "carrier": "UYOL Parkı",
                    "status": "completed", "startDate": d_off(-9), "endDate": d_off(-2),
                    "transferHub": "", "transferReason": "", "note": "+4°C temperatur qorundu · POD imzalandı",
                }
            ],
            "tl": make_tl(7, -11),
            "exp": [
                {"id": "e503-1", "date": d_off(-8), "cat": "Yanacaq", "amt": 480, "cur": "USD", "note": "Ref dizel daxil"},
                {"id": "e503-2", "date": d_off(-6), "cat": "Gömrük / Sərhəd", "amt": 140, "cur": "USD", "note": "Sarp keçid"},
            ],
            "pay": [{"id": "p503-1", "date": d_off(-9), "dir": "in", "amt": 1000, "cur": "USD", "note": "Avans · qalıq 1950 USD"}],
            "ev": [{"date": d_off(-2), "time": "16:40", "type": "Boşaltma", "place": "Bakı Abşeron Anbarı", "note": "POD imzalandı"}],
            "notes": "Ödəniş gözləyir (qalıq borc $1,950)",
        },
        # 4) 1 Transfer (TIR -> TIR at Sarp border)
        {
            "id": "U-504", "co": "E", "mgr": "Tələt Zülfüqarov", "client": "Med al Metal MMC",
            "from": "Bakı (AZ)", "to": "Ankara (TR)", "via": "Tbilisi · Sarp (TIR Dəyişimi)",
            "load": d_off(-5), "mode": "avto", "price": 4200, "cur": "USD", "tirNo": "XZ-8841203",
            "cargo": {"name": "Polad rulonlar", "type": "FTL", "kg": 21200, "m3": 64, "pcs": 6},
            "veh": [
                {"truck": "99-UY-101", "trailer": "99-ZP-401", "driver": "Rəşad Məmmədov", "carrier": "UYOL Parkı"},
                {"truck": "34-TR-812", "trailer": "34-DT-812", "driver": "Murat Kaya", "carrier": "Anadolu Trans"},
            ],
            "legs": [
                {
                    "id": "leg-504-1", "seq": 1, "mode": "avto", "color": "#DDF32C",
                    "from": "Bakı (AZ)", "to": "Sarp Gömrük Terminalı (GE/TR)",
                    "vehicle": "99-UY-101 / 99-ZP-401", "driver": "Rəşad Məmmədov", "carrier": "UYOL Parkı",
                    "status": "completed", "startDate": d_off(-5), "endDate": d_off(-2),
                    "transferHub": "Sarp Terminalı", "transferReason": "Türkiyə daxili DOZVOL məhdudiyyəti — TR dartıcısına ötürmə",
                    "note": "Sarp terminalında təhlükəsiz ötürüldü",
                },
                {
                    "id": "leg-504-2", "seq": 2, "mode": "avto", "color": "#0284C7",
                    "from": "Sarp Gömrük Terminalı (TR)", "to": "Ankara (TR)",
                    "vehicle": "34-TR-812 / 34-DT-812", "driver": "Murat Kaya", "carrier": "Anadolu Trans",
                    "status": "in_transit", "startDate": d_off(-2), "endDate": d_off(1),
                    "transferHub": "", "transferReason": "",
                    "note": "Trabzon → Samsun magistralında hərəkətdədir",
                },
            ],
            "tl": make_tl(5, -8),
            "exp": [
                {"id": "e504-1", "date": d_off(-4), "cat": "Yanacaq", "amt": 260, "cur": "USD", "note": "Etap 1: Bakı→Sarp"},
                {"id": "e504-2", "date": d_off(-2), "cat": "Yükötürmə / Kran", "amt": 180, "cur": "USD", "note": "Sarp terminalında rulon yüklənməsi"},
                {"id": "e504-3", "date": d_off(-2), "cat": "Daşıyıcı haqqı", "amt": 1450, "cur": "USD", "note": "Etap 2: Anadolu Trans (Sarp→Ankara)"},
            ],
            "pay": [{"id": "p504-1", "date": d_off(-5), "dir": "in", "amt": 2100, "cur": "USD", "note": "50% avans"}],
            "ev": [{"date": d_off(-2), "time": "11:15", "type": "Nəqliyyat dəyişimi", "place": "Sarp Terminalı", "note": "99-UY-101 → 34-TR-812 (Anadolu Trans)"}],
            "notes": "1 dəfə nəqliyyat dəyişimi (TIR → TIR)",
        },
        # 5) 2 Transfers — Multimodal (Gəmi -> Qatar -> TIR)
        {
            "id": "U-505", "co": "S", "mgr": "Tələt Zülfüqarov", "client": "Baku Electro Tech ASC",
            "from": "Şanxay (CN)", "to": "Gəncə (AZ)", "via": "Poti Limanı (Gəmi→Qatar) · Bakı-Keşlə (Qatar→TIR)",
            "load": d_off(-21), "mode": "deniz", "price": 7850, "cur": "USD", "tirNo": "",
            "cargo": {"name": "Günəş panelləri & İnverterlər (40'HC)", "type": "FTL", "kg": 22800, "m3": 66, "pcs": 36},
            "veh": [
                {"truck": "MSC Isabella (40'HC)", "trailer": "MSKU-904122", "driver": "Kapitan Heyəti", "carrier": "Maersk Line"},
                {"truck": "ADY Vaqon #62019487", "trailer": "MSKU-904122", "driver": "ADY Express", "carrier": "ADY Express"},
                {"truck": "90-UY-445", "trailer": "90-ZP-445", "driver": "Teymur Vəliyev", "carrier": "UYOL Parkı"},
            ],
            "legs": [
                {
                    "id": "leg-505-1", "seq": 1, "mode": "deniz", "color": "#0284C7",
                    "from": "Şanxay Limanı (CN)", "to": "Poti Limanı (GE)",
                    "vehicle": "MSC Isabella · Konteyner MSKU-904122", "driver": "Maersk Line", "carrier": "Maersk Line",
                    "status": "completed", "startDate": d_off(-21), "endDate": d_off(-4),
                    "transferHub": "Poti Dəniz Limanı (GE)", "transferReason": "Gəmidən dəmiryol platformasına konteyner ötürməsi",
                    "note": "Konteyner Poti limanında boşaldıldı və gömrük tranziti açıldı",
                },
                {
                    "id": "leg-505-2", "seq": 2, "mode": "demiryol", "color": "#7C3AED",
                    "from": "Poti Stansiyası (GE)", "to": "Bakı-Keşlə Terminalı (AZ)",
                    "vehicle": "ADY Vaqon #62019487", "driver": "ADY Express Blok Qatarı", "carrier": "ADY Express",
                    "status": "in_transit", "startDate": d_off(-3), "endDate": d_off(1),
                    "transferHub": "Bakı-Keşlə D/Y Terminalı", "transferReason": "Son mil çatdırılması — qatardan TIR-a yükləmə",
                    "note": "Tbilisi → Böyük Kəsik sərhəd stansiyasında yoxlamadadır",
                },
                {
                    "id": "leg-505-3", "seq": 3, "mode": "avto", "color": "#DDF32C",
                    "from": "Bakı-Keşlə Terminalı (AZ)", "to": "Gəncə Sənaye Parkı (AZ)",
                    "vehicle": "90-UY-445 / 90-ZP-445", "driver": "Teymur Vəliyev", "carrier": "UYOL Parkı",
                    "status": "planned", "startDate": d_off(1), "endDate": d_off(2),
                    "transferHub": "", "transferReason": "",
                    "note": "Vaqon çatan kimi kranla TIR-a yüklənib Gəncəyə yola çıxacaq",
                },
            ],
            "tl": make_tl(5, -24),
            "exp": [
                {"id": "e505-1", "date": d_off(-20), "cat": "Dəniz fraxtı", "amt": 3350, "cur": "USD", "note": "Etap 1: Maersk 40'HC"},
                {"id": "e505-2", "date": d_off(-4), "cat": "Liman / Terminal", "amt": 420, "cur": "USD", "note": "Poti THC + vaqona yükləmə"},
                {"id": "e505-3", "date": d_off(-3), "cat": "Dəmiryolu tarifi", "amt": 1480, "cur": "USD", "note": "Etap 2: ADY Express"},
            ],
            "pay": [{"id": "p505-1", "date": d_off(-21), "dir": "in", "amt": 4000, "cur": "USD", "note": "İlkin ödəniş"}],
            "ev": [
                {"date": d_off(-4), "time": "09:30", "type": "Nəqliyyat dəyişimi", "place": "Poti Limanı", "note": "Gəmi → ADY Qatar (#62019487)"},
            ],
            "notes": "2 dəfə nəqliyyat dəyişimi · Gəmi → Qatar → TIR",
        },
        # 6) 3 Transfers — Multimodal (Hava -> TIR -> Bərə -> TIR)
        {
            "id": "U-506", "co": "S", "mgr": "Simran İbrahimzadə", "client": "Caspian Pharma MMC",
            "from": "Frankfurt (DE)", "to": "Almatı (KZ)", "via": "Bakı GYD · Ələt Bərə · Aktau",
            "load": d_off(-6), "mode": "hava", "price": 11400, "cur": "USD", "tirNo": "",
            "cargo": {"name": "Tibbi diaqnostika cihazları", "type": "REF", "kg": 6500, "m3": 28, "pcs": 14},
            "veh": [
                {"truck": "LH-8412 Cargo", "trailer": "AWB 020-8841209", "driver": "Lufthansa Cargo", "carrier": "Lufthansa Cargo"},
                {"truck": "90-UY-701", "trailer": "90-ZP-701", "driver": "Kamran Həsənov", "carrier": "UYOL Parkı"},
                {"truck": "Bərə Merkuri-2", "trailer": "Ro-Ro Deck B", "driver": "ASCO", "carrier": "ASCO Ro-Ro Bərə"},
                {"truck": "KZ-412-AA", "trailer": "KZ-TR-88", "driver": "Serik Nurlybek", "carrier": "KazTrans Partner"},
            ],
            "legs": [
                {
                    "id": "leg-506-1", "seq": 1, "mode": "hava", "color": "#7C3AED",
                    "from": "Frankfurt FRA (DE)", "to": "Bakı GYD Kargo (AZ)",
                    "vehicle": "LH-8412 · AWB 020-8841209", "driver": "Lufthansa Cargo", "carrier": "Lufthansa Cargo",
                    "status": "completed", "startDate": d_off(-6), "endDate": d_off(-5),
                    "transferHub": "Bakı GYD Kargo Terminalı", "transferReason": "Hava kargosundan yerüstü TIR-a ötürmə",
                    "note": "Təyyarə vaxtında endi, tranzit gömrüyü bitdi",
                },
                {
                    "id": "leg-506-2", "seq": 2, "mode": "avto", "color": "#EA580C",
                    "from": "Bakı GYD (AZ)", "to": "Ələt Beynəlxalq Limanı (AZ)",
                    "vehicle": "90-UY-701 / 90-ZP-701", "driver": "Kamran Həsənov", "carrier": "UYOL Parkı",
                    "status": "completed", "startDate": d_off(-5), "endDate": d_off(-4),
                    "transferHub": "Ələt Ro-Ro Limanı", "transferReason": "Xəzər dənizi keçidi — Ro-Ro bərəyə yüklənmə",
                    "note": "Limana çatdırıldı və bərəyə yerləşdirildi",
                },
                {
                    "id": "leg-506-3", "seq": 3, "mode": "bere", "color": "#0D9488",
                    "from": "Ələt Limanı (AZ)", "to": "Aktau Limanı (KZ)",
                    "vehicle": "Bərə «Merkuri-2» (Ro-Ro)", "driver": "ASCO Ekipajı", "carrier": "ASCO Ro-Ro Bərə",
                    "status": "in_transit", "startDate": d_off(-3), "endDate": d_off(0),
                    "transferHub": "Aktau Limanı (KZ)", "transferReason": "Qazaxıstan daxili daşıması — KZ TIR-ına ötürmə",
                    "note": "Xəzər dənizində · Aktau limanına yanaşır",
                },
                {
                    "id": "leg-506-4", "seq": 4, "mode": "avto", "color": "#DB2777",
                    "from": "Aktau (KZ)", "to": "Almatı (KZ)",
                    "vehicle": "KZ-412-AA / KZ-TR-88", "driver": "Serik Nurlybek", "carrier": "KazTrans Partner",
                    "status": "planned", "startDate": d_off(1), "endDate": d_off(4),
                    "transferHub": "", "transferReason": "",
                    "note": "Aktau limanında qarşılanmağa hazırdır",
                },
            ],
            "tl": make_tl(5, -8),
            "exp": [
                {"id": "e506-1", "date": d_off(-6), "cat": "Hava fraxtı", "amt": 3800, "cur": "USD", "note": "Etap 1: Lufthansa Cargo"},
                {"id": "e506-2", "date": d_off(-3), "cat": "Bərə keçidi", "amt": 1150, "cur": "USD", "note": "Etap 3: ASCO Ələt→Aktau"},
                {"id": "e506-3", "date": d_off(-2), "cat": "Daşıyıcı haqqı", "amt": 2400, "cur": "USD", "note": "Etap 4: KazTrans Aktau→Almatı"},
            ],
            "pay": [{"id": "p506-1", "date": d_off(-6), "dir": "in", "amt": 6000, "cur": "USD", "note": "Avans"}],
            "ev": [
                {"date": d_off(-5), "time": "18:00", "type": "Nəqliyyat dəyişimi", "place": "Bakı GYD", "note": "Təyyarə → 90-UY-701"},
                {"date": d_off(-3), "time": "22:10", "type": "Nəqliyyat dəyişimi", "place": "Ələt Limanı", "note": "90-UY-701 → Bərə Merkuri-2"},
            ],
            "notes": "3 dəfə nəqliyyat dəyişimi · Hava → TIR → Bərə → TIR",
        },
        # 7) New order in stage 3 (Qiymət)
        {
            "id": "U-507", "co": "E", "mgr": "Simran İbrahimzadə", "client": "Xəzər Tekstil Qrup MMC",
            "from": "Bakı (AZ)", "to": "Tbilisi (GE)", "via": "Qırmızı Körpü",
            "load": d_off(2), "mode": "avto", "price": 1250, "cur": "USD", "tirNo": "",
            "cargo": {"name": "Tekstil xammalı", "type": "LTL", "kg": 14000, "m3": 48, "pcs": 18},
            "veh": [{"truck": "77-UY-205", "trailer": "77-ZP-502", "driver": "Elvin Quliyev", "carrier": "UYOL Parkı"}],
            "legs": [
                {
                    "id": "leg-507-1", "seq": 1, "mode": "avto", "color": "#DDF32C",
                    "from": "Bakı (AZ)", "to": "Tbilisi (GE)",
                    "vehicle": "77-UY-205 / 77-ZP-502", "driver": "Elvin Quliyev", "carrier": "UYOL Parkı",
                    "status": "planned", "startDate": d_off(2), "endDate": d_off(4),
                    "transferHub": "", "transferReason": "", "note": "Qiymət təsdiqi və sənədlər hazırlanır",
                }
            ],
            "tl": make_tl(2, -1),
            "exp": [],
            "pay": [],
            "ev": [],
            "notes": "Yükləmə 2 gün sonra planlaşdırılıb",
        },
        # 8) Closed Multimodal (9/9 — Qatar -> TIR)
        {
            "id": "U-508", "co": "E", "mgr": "Tələt Zülfüqarov", "client": "Metkons Səkinə MMC",
            "from": "Çerepovets (RU)", "to": "Ağdam (AZ)", "via": "Yalama · Yevlax D/Y Terminalı",
            "load": d_off(-25), "mode": "demiryol", "price": 5600, "cur": "USD", "tirNo": "XZ-8841190",
            "cargo": {"name": "Polad məftil (bunt)", "type": "FTL", "kg": 58000, "m3": 72, "pcs": 30},
            "veh": [
                {"truck": "Vaqon #54109822", "trailer": "", "driver": "ADY Express", "carrier": "ADY Express"},
                {"truck": "90-UY-445", "trailer": "90-ZP-445", "driver": "Teymur Vəliyev", "carrier": "UYOL Parkı"},
            ],
            "legs": [
                {
                    "id": "leg-508-1", "seq": 1, "mode": "demiryol", "color": "#7C3AED",
                    "from": "Çerepovets (RU)", "to": "Yevlax D/Y Stansiyası (AZ)",
                    "vehicle": "RJD/ADY Vaqon #54109822", "driver": "ADY Express", "carrier": "ADY Express",
                    "status": "completed", "startDate": d_off(-25), "endDate": d_off(-14),
                    "transferHub": "Yevlax D/Y Terminalı", "transferReason": "Dəmiryolundan tikinti sahəsinə TIR çatdırılması",
                    "note": "Vaqon Yevlaxda boşaldıldı",
                },
                {
                    "id": "leg-508-2", "seq": 2, "mode": "avto", "color": "#059669",
                    "from": "Yevlax D/Y Terminalı (AZ)", "to": "Ağdam Sənaye Zonası (AZ)",
                    "vehicle": "90-UY-445 / 90-ZP-445", "driver": "Teymur Vəliyev", "carrier": "UYOL Parkı",
                    "status": "completed", "startDate": d_off(-14), "endDate": d_off(-13),
                    "transferHub": "", "transferReason": "",
                    "note": "Tam təhvil verildi · akt imzalandı",
                },
            ],
            "tl": make_tl(9, -28),
            "exp": [
                {"id": "e508-1", "date": d_off(-24), "cat": "Dəmiryolu tarifi", "amt": 3600, "cur": "USD", "note": "ADY Express"},
                {"id": "e508-2", "date": d_off(-14), "cat": "Yükötürmə / Kran", "amt": 280, "cur": "USD", "note": "Yevlax terminalı"},
                {"id": "e508-3", "date": d_off(-13), "cat": "Yanacaq", "amt": 140, "cur": "USD", "note": "Yevlax → Ağdam"},
            ],
            "pay": [{"id": "p508-1", "date": d_off(-10), "dir": "in", "amt": 5600, "cur": "USD", "note": "Tam ödənilib ✓"}],
            "ev": [{"date": d_off(-14), "time": "10:00", "type": "Nəqliyyat dəyişimi", "place": "Yevlax D/Y", "note": "Vaqon #54109822 → 90-UY-445"}],
            "notes": "Tamamlanmış multimodal reys",
        },
    ]

    return {
        "trips": trips,
        "trucks": trucks,
        "trailers": trailers,
        "drivers": drivers,
        "tirs": tirs,
        "permits": permits,
        "clients": clients,
        "carriers": carriers,
        "routes": routes,
        "staff": [
            {"id": "simran", "name": "Simran İbrahimzadə"},
            {"id": "telet", "name": "Tələt Zülfüqarov"},
        ],
        "carrInfo": {},
        "carrOff": [],
    }
