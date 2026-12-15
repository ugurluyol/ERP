from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.decimal_utils import to_azn
from app.esign_adapter import compute_sha256, extract_placeholders
from app.models import (
    CommercialContract,
    CustomsDeclaration,
    LegalAuditLog,
    LegalClaimCase,
    LegalDocument,
    LegalDocumentTemplate,
    LegalPermitLicense,
)
from app.routers.customs_and_cases import _calc_customs_taxes
from app.routers.documents_and_templates import LEGAL_STORAGE_DIR


async def seed_legal_data(db: AsyncSession) -> None:
    tid = config.default_tenant_id
    existing = (await db.execute(select(LegalDocumentTemplate).where(LegalDocumentTemplate.tenant_id == tid).limit(1))).scalar_one_or_none()
    if existing:
        return

    today = date.today()

    # 1. 6 Ready-to-Use Logistics Document Templates (Users can ALSO create their own!)
    raw_templates = [
        (
            "TPL-CMR-01",
            "Beynəlxalq Avtomobil Yükdaşıma Qaiməsi (CMR)",
            "cmr",
            "1956-cı il Cenevrə Konvensiyasına uyğun beynəlxalq CMR şablonu",
            (
                "BEYNƏLXALQ AVTOMOBİL YÜKDAŞIMA QAİMƏSİ (CMR)\n"
                "Sənəd №: {{cmr_nomresi}} · Tarix: {{tarix}}\n\n"
                "1. Göndərən (Sender): {{gonderen_sirket}} (Ünvan: {{yukleme_unvani}})\n"
                "2. Alan (Consignee): {{alan_sirket}} (Ünvan: {{bosaltma_unvani}})\n"
                "3. Daşıyıcı (Carrier): U YOL Logistics MMC (VÖEN: 1405982311)\n"
                "4. Nəqliyyat Vasitəsi: {{tir_nomresi}} · Sürücü: {{surucu_adi}}\n"
                "5. Yükün Təsviri: {{yuk_tesviri}}\n"
                "6. Çəki / Həcm / Yer sayı: {{ceki_kq}} kq · {{hecm_cbm}} m³ · {{palet_sayi}} palet\n"
                "7. Gömrük və Əlavə Sənədlər: Commercial Invoice № {{invoice_nomresi}}, Packing List\n"
                "8. Boşdayanma Şərti: 24 saat pulsuz, sonrakı hər gün {{gecikme_tarifi}}\n\n"
                "Göndərənin imzası: ____________   Daşıyıcı: ____________   Qəbul edən (POD): ____________"
            ),
        ),
        (
            "TPL-EXP-02",
            "Nəqliyyat-Ekspedisiya Müqaviləsi (Müştəri)",
            "contract",
            "Yük sahibi şirkətlə beynəlxalq və daxili daşıma xidməti müqaviləsi",
            (
                "NƏQLİYYAT-EKSPEDİSİYA MÜQAVİLƏSİ № {{muqavile_nomresi}}\n"
                "Bakı şəhəri · {{tarix}}\n\n"
                "Bir tərəfdən «U YOL Logistics MMC» (VÖEN: 1405982311, Ekspeditor) və digər tərəfdən "
                "«{{musteri_adi}}» (VÖEN: {{musteri_voen}}, Sifarişçi) aşağıdakılar barədə razılaşdılar:\n\n"
                "1. PREDMET: Ekspeditor Sifarişçinin sifarişi əsasında {{marsrut}} marşrutu üzrə yükün daşınmasını və gömrük müşayiətini təşkil edir.\n"
                "2. QİYMƏT VƏ ÖDƏNİŞ: Xidmət haqqı {{mebleg}} {{valyuta}} təşkil edir. Ödəniş faktura təqdim edildikdən {{odenis_gunu}} gün ərzində aparılır.\n"
                "3. DEADLINE VƏ BOŞDAYANMA: Yükləmə və boşaltma üçün 24 saat pulsuz vaxt verilir. Gecikmə halında hər gün üçün {{bosdayanma_tarifi}} ödənilir.\n"
                "4. MƏSULİYYƏT: Beynəlxalq avtomobil daşımalarında tərəflərin məsuliyyəti CMR Konvensiyası (8.33 SDR/kq) ilə tənzimlənir.\n\n"
                "Ekspeditor: U YOL Logistics MMC             Sifarişçi: {{musteri_adi}}"
            ),
        ),
        (
            "TPL-SUB-03",
            "Subpodrat Daşıyıcı Müqaviləsi (Muzdlu TIR)",
            "contract",
            "Muzdlu daşıyıcı şirkətlərlə reys sifarişi və məsuliyyət müqaviləsi",
            (
                "DAŞIYICI (SUBPODRAT) MÜQAVİLƏSİ № {{muqavile_nomresi}}\n"
                "Tarix: {{tarix}}\n\n"
                "Sifarişçi: U YOL Logistics MMC ↔ Daşıyıcı: {{dasiyici_adi}} (VÖEN: {{dasiyici_voen}})\n"
                "Marşrut: {{marsrut}} · TIR №: {{tir_nomresi}} · Alış Fraxtı: {{alis_qiymeti}} {{valyuta}}\n\n"
                "ÖHDƏLİKLƏR:\n"
                "- Daşıyıcı aktiv CMR sığortasına, DOZVOL icazələrinə və texniki saz TIR-a malik olmalıdır;\n"
                "- İmzalı CMR/POD sənədləri çatdırılmadan 48 saat ərzində təqdim edilmədikdə ödəniş dayandırılır;\n"
                "- Səbəbsiz gecikməyə görə gündəlik {{cerime_tarifi}} cərimə tətbiq edilir."
            ),
        ),
        (
            "TPL-CLM-04",
            "Rəsmi Yük Reklamasiya Aktı (CMR Claim)",
            "claim",
            "Yükün zədələnməsi, əskik gəlməsi və ya gecikməsi zamanı rəsmi iddia məktubu",
            (
                "RƏSMİ REKLAMASİYA VƏ ZƏRƏR İDDİASI AKTI\n"
                "Tarix: {{tarix}} · Daşıma №: {{dasima_kodu}} · CMR №: {{cmr_nomresi}}\n\n"
                "Kimə: {{cavabdeh_sirket}}\n"
                "Kimdən: U YOL Logistics MMC (Hüquq Departamenti)\n\n"
                "MƏZMUN: {{marsrut}} marşrutu üzrə daşınan «{{yuk_tesviri}}» yükündə {{hadise_tesviri}} aşkar edilmişdir.\n"
                "Tələb olunan zərər məbləği: {{teleb_meblegi}} AZN.\n"
                "CMR Konvensiyasının 30-cu maddəsinə əsasən 14 təqvim günü ərzində rəsmi cavab və kompensasiya tələb edirik."
            ),
        ),
        (
            "TPL-POA-05",
            "Gömrük Brokeri / Sürücü Vəkalətnaməsi (PoA)",
            "poa",
            "Dövlət Gömrük Komitəsində və terminallarda təmsilçilik üçün etibarnamə",
            (
                "VƏKALƏTNAMƏ № {{vekalet_nomresi}}\n"
                "Bakı şəhəri · Verilmə: {{tarix}} · Etibarlıdır: {{bitme_tarixi}}\n\n"
                "«U YOL Logistics MMC» (VÖEN: 1405982311) əməkdaşı {{emekdas_adi}} (FİN: {{fin_kod}}) şəxsinə "
                "AR Dövlət Gömrük Komitəsi postlarında {{dasima_kodu}} saylı yük üzrə gömrük bəyannamələrinin "
                "təqdim edilməsi, imzalanması və yükün terminaldan təhvil alınması səlahiyyətini verir.\n\n"
                "Baş Direktor: Elşən Məmmədov (M.Y.)"
            ),
        ),
        (
            "TPL-POD-06",
            "Yükün Təhvil-Təslim Aktı (POD)",
            "act",
            "Yükün müştəriyə salamat çatdırılmasını təsdiq edən rəsmi təhvil aktı",
            (
                "YÜKÜN TƏHVİL-TƏSLİM AKTI (POD)\n"
                "Tarix: {{tarix}} · Sifariş №: {{dasima_kodu}}\n\n"
                "Təhvil verən: U YOL Logistics MMC (Sürücü: {{surucu_adi}}, TIR: {{tir_nomresi}})\n"
                "Təhvil alan: {{musteri_adi}} (Nümayəndə: {{qebul_eden}})\n"
                "Yük: {{yuk_tesviri}} · Yer sayı: {{palet_sayi}} · Plomb №: {{plomb_nomresi}}\n\n"
                "Yük tam, zədəsiz və plomblu halda təhvil alındı. Tərəflərin bir-birinə iradı yoxdur."
            ),
        ),
    ]
    for code, name, cat, desc_t, body_t in raw_templates:
        db.add(
            LegalDocumentTemplate(
                tenant_id=tid,
                code=code,
                name=name,
                category=cat,
                description=desc_t,
                body_template=body_t,
                placeholders=extract_placeholders(body_t),
                is_system=True,
                created_by="U YOL Hüquq Sistemi",
            )
        )

    # 2. Seed Real Stored Legal/Customs Documents on disk
    seed_docs = [
        ("DOC-202612-001", "CMR № 88210 — Sumqayıt → İstanbul (SOCAR Polymer)", "cmr", "UY-2026-001", "SOCAR Polymer MMC", "ready_for_provider", "asan_imza", "ESIGN-ASAN-88210A"),
        ("DOC-202612-002", "Bill of Lading — Bakı → Hamburg 40HC (Baku Steel)", "bol", "UY-2026-003", "Baku Steel Company QSC", "not_required", "none", ""),
        ("DOC-202612-003", "Mənşə Sertifikatı EUR.1 — Polipropilen İxracı", "origin_cert", "UY-2026-001", "SOCAR Polymer MMC", "signed_verified", "sima_imza", "ESIGN-SIMA-44120B"),
        ("DOC-202612-004", "Reklamasiya Aktı — Soyuducu Temperatur Sapması", "claim", "UY-2026-004", "Xəzər Karqo Daşıyıcı MMC", "pending_signature", "asan_imza", ""),
    ]
    for dno, title_d, cat_d, scode, cp_d, es_st, es_pr, tx in seed_docs:
        txt = (
            f"U YOL LOGISTICS MMC — HÜQUQ VƏ SƏNƏD ARXİVİ\n"
            f"Sənəd №: {dno} | Kateqoriya: {cat_d.upper()}\n"
            f"Başlıq: {title_d}\n"
            f"Bağlı Daşıma: {scode} | Kontragent: {cp_d}\n"
            f"E-İmza Provayder: {es_pr} | Status: {es_st}\n"
        )
        raw = txt.encode("utf-8-sig")
        fname = f"seed_{dno}.txt"
        (LEGAL_STORAGE_DIR / fname).write_bytes(raw)
        db.add(
            LegalDocument(
                tenant_id=tid, doc_number=dno, title=title_d, category=cat_d, shipment_code=scode,
                counterparty_name=cp_d, content_text=txt, original_filename=f"{dno}.txt",
                stored_filename=fname, content_type="text/plain; charset=utf-8",
                file_size_bytes=len(raw), sha256_hash=compute_sha256(raw),
                esign_provider=es_pr, esign_status=es_st, esign_transaction_id=tx,
                signer_name="Elşən Məmmədov" if es_pr != "none" else "",
            )
        )

    # 3. Seed DGK Customs Declarations (IM-40, EX-10, TR-80)
    customs_specs = [
        ("GB-IM-2612-00412", "IM-40", "UY-2026-004", "Azərsun Holding MMC", "1400038141", "0808.10.8000", "Soyudulmuş kənd təsərrüfatı məhsulu", "Qırmızı Körpü Gömrük Postu", "USD", "32000", "5.0", "yellow", "inspection"),
        ("GB-EX-2612-00891", "EX-10", "UY-2026-001", "SOCAR Polymer MMC", "2902935611", "3902.10.0000", "Polipropilen qranulları (İxrac)", "Sumqayıt Gömrük İdarəsi", "EUR", "68000", "0.0", "green", "released"),
        ("GB-TR-2612-00115", "TR-80", "UY-2026-003", "Baku Steel Company QSC", "1500062191", "7214.20.0000", "Polad armatur tranzit partiyası", "Bakı Beynəlxalq Dəniz Limanı", "USD", "94000", "0.0", "green", "submitted"),
        ("GB-IM-2612-00904", "IM-40", "UY-2026-005", "Kontakt Home / ABC-Telecom", "1401005061", "8517.13.0000", "Məişət elektronikası partiyası", "Bakı Baş Gömrük İdarəsi", "USD", "55000", "15.0", "red", "held"),
    ]
    for dno, reg, scode, cname, voen, hs, desc_c, post, curr, val, dpct, lane, st in customs_specs:
        v_azn = to_azn(val, curr)
        duty, vat, tot = _calc_customs_taxes(v_azn, Decimal(dpct), Decimal("60.0000"), reg)
        db.add(
            CustomsDeclaration(
                tenant_id=tid, declaration_number=dno, regime=reg, shipment_code=scode,
                customer_name=cname, customer_voen=voen, hs_code=hs, cargo_description=desc_c,
                customs_post=post, currency=curr, customs_value_orig=Decimal(val),
                customs_value_azn=v_azn, duty_rate_pct=Decimal(dpct), duty_amount_azn=duty,
                vat_amount_azn=vat, customs_fee_azn=Decimal("60.0000"), total_payable_azn=tot,
                corridor_lane=lane, status=st, submitted_date=today - timedelta(days=3),
                released_date=today - timedelta(days=1) if st == "released" else None,
            )
        )

    # 4. Commercial Legal Contracts
    db.add_all([
        CommercialContract(
            tenant_id=tid, contract_number="LG-FWD-2026-01", contract_type="forwarding",
            counterparty_name="SOCAR Polymer MMC", counterparty_voen="2902935611",
            contract_value_azn=Decimal("420000.0000"), start_date=today - timedelta(days=200),
            end_date=today + timedelta(days=165), status="active", esign_status="signed_verified",
        ),
        CommercialContract(
            tenant_id=tid, contract_number="LG-CAR-2026-09", contract_type="carrier",
            counterparty_name="Anadolu Trans Lojistik A.Ş.", counterparty_voen="TR-340981223",
            contract_value_azn=Decimal("185000.0000"), start_date=today - timedelta(days=340),
            end_date=today + timedelta(days=24), status="active", esign_status="ready_for_provider",
            notes="24 gün sonra bitir — yeniləmə protokolunu hazırlayın.",
        ),
        CommercialContract(
            tenant_id=tid, contract_number="LG-INS-2026-03", contract_type="insurance",
            counterparty_name="PASHA Sığorta ASC (CMR Liability)", counterparty_voen="1401198211",
            liability_limit="250,000 EUR / hadisə", contract_value_azn=Decimal("18500.0000"),
            start_date=today - timedelta(days=150), end_date=today + timedelta(days=215),
            status="active", esign_status="signed_verified",
        ),
    ])

    # 5. Cargo Claims & Legal Disputes
    db.add_all([
        LegalClaimCase(
            tenant_id=tid, case_number="CLM-2026-001", claim_type="reefer_temp", shipment_code="UY-2026-004",
            counterparty_name="Xəzər Karqo Daşıyıcı MMC", direction="against_carrier",
            claim_amount_azn=Decimal("4200.0000"), insured_recovery_azn=Decimal("3000.0000"),
            stage="negotiation", incident_date=today - timedelta(days=6), deadline_date=today + timedelta(days=8),
            summary="Tbilisi–Bakı reysində soyuducu +4°C əvəzinə +11°C-ə qalxıb; rəsmi CMR reklamasiya aktı göndərilib.",
        ),
        LegalClaimCase(
            tenant_id=tid, case_number="CLM-2026-002", claim_type="delay_demurrage", shipment_code="UY-2026-001",
            counterparty_name="SOCAR Polymer MMC", direction="from_customer",
            claim_amount_azn=Decimal("1850.0000"), insured_recovery_azn=Decimal("0.0000"),
            stage="survey", incident_date=today - timedelta(days=12), deadline_date=today + timedelta(days=10),
            summary="Yükləmə rampasında 2 günlük boşdayanma haqqının razılaşdırılması.",
        ),
    ])

    # 6. International Logistics Permits (DOZVOL, TIR Carnet, CEMT, CMR Insurance)
    db.add_all([
        LegalPermitLicense(
            tenant_id=tid, permit_type="dozvol", title="Türkiyə İkitərəfli DOZVOL Blankları (2026 Kvota)",
            permit_number="AYNA-TR-2026-88", country_or_authority="AYNA / Türkiyə Nəqliyyat Nazirliyi",
            vehicle_plate="Ümumi Park", quota_total=25, quota_used=23,  # Only 2 left -> alert!
            issue_date=today - timedelta(days=180), expiry_date=today + timedelta(days=16),
            notes="Cəmi 2 blank qalıb — yeni AYNA kvotası sifariş edilməlidir!",
        ),
        LegalPermitLicense(
            tenant_id=tid, permit_type="tir_carnet", title="ABADA — TIR Carnet (14-vərəqli Beynəlxalq Kitabçalar)",
            permit_number="ABADA-TIR-4410", country_or_authority="ABADA / IRU",
            vehicle_plate="Ümumi Park", quota_total=15, quota_used=9,
            issue_date=today - timedelta(days=40), expiry_date=today + timedelta(days=50),
        ),
        LegalPermitLicense(
            tenant_id=tid, permit_type="cemt", title="CEMT / ECMT Avropa Çoxtərəfli İcazə Sertifikatı (Euro-6)",
            permit_number="ECMT-AZ-2026-019", country_or_authority="ITF / AYNA",
            vehicle_plate="90-UY-101", quota_total=1, quota_used=1,
            issue_date=today - timedelta(days=345), expiry_date=today + timedelta(days=20),
        ),
        LegalPermitLicense(
            tenant_id=tid, permit_type="cmr_insurance", title="Beynəlxalq CMR Daşıyıcı Məsuliyyət Sığortası",
            permit_number="PS-CMR-2026-9901", country_or_authority="PASHA Sığorta ASC",
            vehicle_plate="Bütün Avtopark", quota_total=1, quota_used=1,
            issue_date=today - timedelta(days=150), expiry_date=today + timedelta(days=215),
        ),
    ])

    db.add(
        LegalAuditLog(
            tenant_id=tid, actor_name="Sistem", actor_role="legal_counsel", action="SYSTEM_INIT",
            entity_type="Hüquq & Gömrük Servisi", entity_ref="06-legal",
            summary="Servis 6: Hüquq (Gömrük DGK, Sənəd Arxivi, İstifadəçi Şablon Studiyası, E-İmza Hazırlığı, DOZVOL) işə salındı.",
        )
    )
    await db.commit()
