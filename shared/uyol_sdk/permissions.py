"""
UYOL ERP — Ultra-Granular Task/Action Permission Catalog & RBAC v3 Resolver.

Every real-world business action across the platform is broken down into its lowest-level
atomic permission (`<domain>.<entity>.<action>`).
Roles (Admin, Baş Mühasib, Hüquqşünas, HR Menecer, Dispetçer, Satış, Anbar, Marketinq, Müşahidəçi,
and custom company roles) bundle these atomic permissions, and each user inherits their role's
permissions with optional `+extra_permissions` and `-revoked_permissions`.
"""
from __future__ import annotations

from typing import Any, Optional

# ============================================================================
# 1. PERMISSION CATEGORIES (Display order in Admin Role Builder)
# ============================================================================
PERMISSION_CATEGORIES: list[dict[str, str]] = [
    {"id": "admin", "label": "Admin, Hesablar & Balans"},
    {"id": "logistics", "label": "Lojistika, Reyslər & Anbar"},
    {"id": "finance", "label": "Maliyyə & Mühasibatlıq"},
    {"id": "hr", "label": "İnsan Resursları (HR) & Maaşlar"},
    {"id": "legal", "label": "Hüquq & Gömrük (DGK)"},
    {"id": "crm", "label": "CRM, Satış & Sosial Media"},
    {"id": "webpage", "label": "Web Page (Landing Studio)"},
    {"id": "tasks", "label": "Tapşırıqlar & Komanda Çatı"},
    {"id": "email", "label": "Korporativ E-poçt"},
    {"id": "analytics", "label": "Statistika & Hesabatlar"},
    {"id": "tables", "label": "Cədvəllər (Yalnız Baxış)"},
    {"id": "documents", "label": "UYOL Drive (Sənədlər & Fayllar)"},
    {"id": "telegram", "label": "Telegram Sürücü Çatı"},
    {"id": "tracking", "label": "Müştəri Yük İzləmə (track.uyol.app)"},
    {"id": "studio", "label": "Modul Studiyası (Özəl Bölmə Qurucusu)"},
]

# ============================================================================
# 2. ULTRA-GRANULAR ATOMIC PERMISSIONS CATALOG (100+ permissions)
#    Each entry:
#      key: unique atomic permission ID
#      category: category ID from PERMISSION_CATEGORIES
#      service: backend microservice ID required to satisfy license checks
#      label: short Azerbaijani action title
#      description: concrete situation explanation
# ============================================================================
PERMISSIONS_CATALOG: list[dict[str, str]] = [
    # --- 1. ADMIN, HESABLAR, ROLLAR & BALANS (22) ---
    {"key": "admin.users.view", "category": "admin", "service": "admin", "label": "Əməkdaş hesablarına baxmaq", "description": "Şirkət əməkdaşlarının siyahısını və statuslarını görmək"},
    {"key": "admin.users.create", "category": "admin", "service": "admin", "label": "Yeni istifadəçi yaratmaq", "description": "Yeni əməkdaş hesabı və paralel korporativ e-poçt açmaq"},
    {"key": "admin.users.edit", "category": "admin", "service": "admin", "label": "İstifadəçi məlumatlarını redaktə etmək", "description": "Əməkdaşın adı, vəzifəsi, şöbəsi və əlaqə məlumatlarını dəyişmək"},
    {"key": "admin.users.verify_otp", "category": "admin", "service": "admin", "label": "Yeni istifadəçi OTP-sini təsdiqləmək", "description": "6 rəqəmli qeydiyyat OTP kodunu daxil edib hesabı aktivləşdirmək"},
    {"key": "admin.users.send_password_link", "category": "admin", "service": "admin", "label": "Şifrə linki göndərmək", "description": "Əməkdaşın şəxsi e-poçtuna şifrə təyin/yeniləmə linki göndərmək"},
    {"key": "admin.users.approve_password_reset", "category": "admin", "service": "admin", "label": "Şifrə yeniləmə sorğusuna icazə vermək", "description": "Əməkdaşın şifrə yeniləmə bildirişini təsdiqləmək və ya rədd etmək"},
    {"key": "admin.users.unlock", "category": "admin", "service": "admin", "label": "Bloklanmış hesabın kilidini açmaq", "description": "Yanlış şifrə blokunu (HTTP 423) aradan qaldırmaq"},
    {"key": "admin.users.suspend", "category": "admin", "service": "admin", "label": "İstifadəçini deaktiv/aktiv etmək", "description": "Əməkdaşın platformaya girişini müvəqqəti dayandırmaq və ya bərpa etmək"},
    {"key": "admin.users.delete", "category": "admin", "service": "admin", "label": "İstifadəçi hesabını silmək", "description": "Əməkdaş hesabını soft-delete etmək və aktiv sessiyalarını bağlamaq"},
    {"key": "admin.users.restore", "category": "admin", "service": "admin", "label": "Silinmiş hesabı bərpa etmək", "description": "Soft-delete olunmuş əməkdaş hesabını yenidən aktiv etmək"},
    {"key": "admin.users.revoke_sessions", "category": "admin", "service": "admin", "label": "İstifadəçi sessiyalarını bağlamaq", "description": "Əməkdaşı bütün cihazlardan məcburi çıxış etdirmək"},
    {"key": "admin.admins.assign", "category": "admin", "service": "admin", "label": "Admin səlahiyyəti təyin etmək", "description": "Birdən çox əməkdaşa Şirkət Admini rolu vermək və ya geri almaq"},
    {"key": "admin.roles.view", "category": "admin", "service": "admin", "label": "Rollara və icazələrə baxmaq", "description": "Şirkət rollarının icazə matrisinə baxmaq"},
    {"key": "admin.roles.create", "category": "admin", "service": "admin", "label": "Yeni rol yaratmaq", "description": "Atomar icazələrdən ibarət yeni xüsusi rol qurmaq"},
    {"key": "admin.roles.edit", "category": "admin", "service": "admin", "label": "Rolların icazələrini dəyişmək", "description": "Mövcud rollara icazə əlavə etmək və ya çıxarmaq"},
    {"key": "admin.roles.assign", "category": "admin", "service": "admin", "label": "İstifadəçiyə rol təyin etmək", "description": "Əməkdaşın rolunu və fərdi icazələrini dəyişmək"},
    {"key": "admin.roles.delete", "category": "admin", "service": "admin", "label": "Xüsusi rolu silmək", "description": "Yaradılmış xüsusi rolları silmək"},
    {"key": "admin.balance.view", "category": "admin", "service": "admin", "label": "Şirkət balansına baxmaq", "description": "Topbar balans göstəricisini və balans əməliyyat tarixçəsini görmək"},
    {"key": "admin.balance.topup", "category": "admin", "service": "admin", "label": "Balansı artırmaq (ödəniş sorğusu)", "description": "Bank köçürməsi və ya kartla şirkət balansını artırmaq"},
    {"key": "admin.services.view", "category": "admin", "service": "admin", "label": "Servislər kataloquna baxmaq", "description": "Aktiv/bitmiş servis lisenziyalarını və funksionallıq detallarını görmək"},
    {"key": "admin.currencies.manage", "category": "admin", "service": "admin", "label": "Valyutaları idarə etmək", "description": "Əsas hesabat valyutasını və məzənnə siyahısını dəyişmək"},
    {"key": "admin.audit_logs.view", "category": "admin", "service": "admin", "label": "Audit loglarına baxmaq", "description": "Bütün servislər üzrə silinməz əməliyyat jurnalını izləmək"},
    {"key": "admin.audit_logs.export", "category": "admin", "service": "admin", "label": "Audit loglarını ixrac etmək", "description": "Audit jurnalını Excel / CSV / JSON formatında yükləmək"},
    {"key": "admin.notifications.view", "category": "admin", "service": "admin", "label": "Admin bildiriş mərkəzini görmək", "description": "Platforma bildirişlərini və təsdiq tələblərini izləmək"},
    {"key": "admin.companies.view", "category": "admin", "service": "admin", "label": "Şirkətlərim (MMC) siyahısına baxmaq", "description": "Holdinq daxilindəki hüquqi şəxsləri, rekvizitləri və vergi limitlərini görmək"},
    {"key": "admin.companies.manage", "category": "admin", "service": "admin", "label": "Hüquqi şəxs (MMC) yaratmaq və redaktə etmək", "description": "Yeni MMC əlavə etmək, VÖEN, bank IBAN, möhür/imza və vergi limitini dəyişmək"},
    {"key": "admin.companies.failover", "category": "admin", "service": "admin", "label": "Təcili şirkət keçidi (Failover) etmək", "description": "Problemli şirkəti dondurub bütün yeni əməliyyatları 1 kliklə ehtiyat şirkətə yönləndirmək"},
    {"key": "admin.companies.user_scope", "category": "admin", "service": "admin", "label": "İstifadəçilərin şirkət icazəsini (Scope) təyin etmək", "description": "Əməkdaşları və ya auditorları konkret 1 şirkətlə məhdudlaşdırmaq (tək-şirkət izolyasiyası)"},
    {"key": "admin.recycle_bin.view", "category": "admin", "service": "admin", "label": "Səbətə (7 günlük zibil qutusuna) baxmaq", "description": "Bütün ERP servislərindən silinmiş və 7 gün saxlanılan məlumatların siyahısını görmək"},
    {"key": "admin.recycle_bin.restore", "category": "admin", "service": "admin", "label": "Səbətdən silinmiş məlumatları geri qaytarmaq", "description": "7 gün ərzində silinmiş faktura, reys, əməkdaş, müqavilə, sənəd və digər qeydləri bərpa etmək"},
    {"key": "admin.recycle_bin.purge", "category": "admin", "service": "admin", "label": "Səbətdəki məlumatı vaxtından əvvəl birdəfəlik silmək", "description": "7 gün gözləmədən silinmiş qeydi bazadan və ya diskdən geri qaytarılmaz şəkildə təmizləmək"},

    # --- 2. LOGİSTİKA — VAHİD SİSTEM (13) ---
    {"key": "logistics.home.view", "category": "logistics", "service": "logistics", "label": "Logistika əməliyyat ana səhifəsi", "description": "Günlük prioritet reyslər, təcili bildirişlər və sürətli əməliyyatlar"},
    {"key": "logistics.trip.create", "category": "logistics", "service": "logistics", "label": "Yeni reys açmaq", "description": "Yeni tək və ya çox-maşınlı reys sifarişi yaratmaq"},
    {"key": "logistics.trip.manage", "category": "logistics", "service": "logistics", "label": "Reysləri idarə etmək (9 mərhələ)", "description": "Reys mərhələlərini irəlilətmək, sənəd, sərhəd, xərc və sürücü yeniləmək"},
    {"key": "logistics.trip.view_readonly", "category": "logistics", "service": "logistics", "label": "Reyslərə yalnız baxış", "description": "Reysləri və detallarını redaktə etmədən izləmək"},
    {"key": "logistics.tir.manage", "category": "logistics", "service": "logistics", "label": "TIR Carnet rəsmiləşdirmə və izləmə", "description": "TIR kitabçalarının anbar, sürücü, reys və ABADA təhvil dövriyyəsi"},
    {"key": "logistics.fleet.manage", "category": "logistics", "service": "logistics", "label": "Avtoparkı idarə etmək", "description": "Dartıcı, qoşqu və sürücü kartlarını, texniki/sığorta tarixlərini idarə etmək"},
    {"key": "logistics.refs.manage", "category": "logistics", "service": "logistics", "label": "Logistika soraqçalarını idarə etmək", "description": "Marşrutlar, sərhəd keçidləri, müştəri/daşıyıcı və yük şablonları"},
    {"key": "logistics.consolidation.manage", "category": "logistics", "service": "logistics", "label": "Yük birləşdirmə & Dispetçer (LTL)", "description": "Qrupaj yükləri birləşdirmək və dispetçer yükləmə planı qurmaq"},
    {"key": "logistics.wms.receive", "category": "logistics", "service": "logistics", "label": "Anbara (WMS) yük qəbul etmək", "description": "Anbara daxil olan yükləri qeydiyyata almaq və yerləşdirmək"},
    {"key": "logistics.wms.dispatch", "category": "logistics", "service": "logistics", "label": "Anbardan (WMS) yük çıxarmaq & stok", "description": "Anbar qalığını, saxlama haqqını və çıxış əməliyyatlarını idarə etmək"},
    {"key": "logistics.rates.manage", "category": "logistics", "service": "logistics", "label": "Daşıyıcı tariflərini idarə etmək", "description": "İstiqamətlər üzrə daşıyıcı qiymət cədvəllərini yeniləmək"},
    {"key": "logistics.expenses.manage", "category": "logistics", "service": "logistics", "label": "Əlavə daşıma xərclərini idarə etmək", "description": "Gözləmə, cərimə, gömrük və əlavə yol xərclərini qeyd etmək"},
    {"key": "logistics.deadline.manage", "category": "logistics", "service": "logistics", "label": "Deadline və gecikmə cəriməsi tənzimləmək", "description": "Standart günlük deadline gecikmə tarifini və daşıma deadline-larını izləmək"},

    # --- 3. MALİYYƏ & MÜHASİBATLIQ (14) ---
    {"key": "finance.dashboard.view", "category": "finance", "service": "finance", "label": "Maliyyə icmal panelinə baxmaq", "description": "Ümumi gəlir, xərc, xalis mənfəət və pul axını göstəricilərini görmək"},
    {"key": "finance.trip_pnl.view", "category": "finance", "service": "finance", "label": "Reys rentabelliyinə (P&L) baxmaq", "description": "Hər reysin gəlir, xərc və xalis marja hesablamasına baxmaq"},
    {"key": "finance.trip_pnl.edit", "category": "finance", "service": "finance", "label": "Reys P&L və marja düzəlişi etmək", "description": "Reys maliyyə rəqəmlərini və menecer bonus payını tənzimləmək"},
    {"key": "finance.invoice.view", "category": "finance", "service": "finance", "label": "Fakturalara & e-Qaimələrə baxmaq", "description": "Bütün çıxış və giriş fakturalarını izləmək"},
    {"key": "finance.invoice.create", "category": "finance", "service": "finance", "label": "Faktura / e-Qaimə yazmaq", "description": "Müştərilər üçün ƏDV (0%/18%) hesablanmış yeni faktura yaratmaq"},
    {"key": "finance.invoice.mark_paid", "category": "finance", "service": "finance", "label": "Faktura ödənişini təsdiqləmək", "description": "Fakturaları ödənilmiş və ya qismən ödənilmiş kimi bağlamaq"},
    {"key": "finance.company_pnl.view", "category": "finance", "service": "finance", "label": "Şirkət P&L və təsisçi paylarına baxmaq", "description": "Aylıq şirkət mənfəət hesabatı və dividend/pay bölgüsü"},
    {"key": "finance.arap.view", "category": "finance", "service": "finance", "label": "Debitor / Kreditor borclarına baxmaq", "description": "Müştəri və daşıyıcı borc qalıqlarını (AR/AP) izləmək"},
    {"key": "finance.arap.reconcile", "category": "finance", "service": "finance", "label": "Üzləşdirmə aktı hazırlamaq", "description": "Kontragentlərlə qarşılıqlı borc üzləşdirmə aktı çıxarmaq"},
    {"key": "finance.bank.import", "category": "finance", "service": "finance", "label": "Bank çıxarışı yükləmək və uyğunlaşdırmaq", "description": "Bank əməliyyatlarını yükləyib faktura/reyslərə bağlamaq"},
    {"key": "finance.cash.manage", "category": "finance", "service": "finance", "label": "Kassa mədaxil / məxaric əməliyyatları", "description": "Nağd kassa hərəkətlərini və ödəniş təqvimini idarə etmək"},
    {"key": "finance.fleet_costs.manage", "category": "finance", "service": "finance", "label": "Avtopark & yanacaq xərclərini uçota almaq", "description": "Yanacaq, ehtiyat hissə, servis və sürücü avans uçotu"},
    {"key": "finance.fx.manage", "category": "finance", "service": "finance", "label": "Valyuta məzənnələrini idarə etmək", "description": "Maliyyə məzənnə fərqlərini və valyuta əməliyyatlarını izləmək"},
    {"key": "finance.export_1c", "category": "finance", "service": "finance", "label": "1C ixracı və mühasibat jurnalı", "description": "1C formatında ixrac və mühasibat yazılışlarına baxmaq"},

    # --- 4. İNSAN RESURSLARI (HR) & MAAŞLAR (15) ---
    {"key": "hr.dashboard.view", "category": "hr", "service": "hr", "label": "HR icmalına baxmaq", "description": "Ştat sayı, aktiv sürücülər, sənəd xəbərdarlıqları və HR KPI-lar"},
    {"key": "hr.employee.view", "category": "hr", "service": "hr", "label": "Əməkdaş kartlarına baxmaq", "description": "Bütün işçilərin kadr kartlarını görmək"},
    {"key": "hr.employee.hire", "category": "hr", "service": "hr", "label": "Yeni işçi işə qəbul etmək", "description": "Yeni əməkdaş kadr kartı açmaq və ştat əmri yaratmaq"},
    {"key": "hr.employee.edit", "category": "hr", "service": "hr", "label": "İşçi məlumatlarını redaktə etmək", "description": "Əməkdaşın əməkhaqqı, şöbə, vəzifə və şəxsi məlumatlarını dəyişmək"},
    {"key": "hr.employee.terminate", "category": "hr", "service": "hr", "label": "İşçini işdən çıxarmaq", "description": "Əmək müqaviləsinə xitam vermək və işdən azad etmə əmri yazmaq"},
    {"key": "hr.payroll.view", "category": "hr", "service": "hr", "label": "Maaş cədvəlinə baxmaq", "description": "Aylıq əməkhaqqı, bonus və tutulma hesablamalarını görmək"},
    {"key": "hr.payroll.calculate", "category": "hr", "service": "hr", "label": "Maaş hesablamaq (vergi/DSMF/İTS)", "description": "AR qanunvericiliyinə uyğun gross/net maaş, bonus və cərimə hesablamaq"},
    {"key": "hr.payroll.transfer", "category": "hr", "service": "hr", "label": "Maaşları köçürmək / ödənişi təsdiqləmək", "description": "Aylıq maaş ödənişini təsdiqləmək, bank/kart köçürməsi və qaimə çıxarmaq"},
    {"key": "hr.birthdays.view", "category": "hr", "service": "hr", "label": "Ad günləri təqvimini görmək", "description": "Yaxınlaşan işçi ad günlərini izləmək və təbrik planlamaq"},
    {"key": "hr.driver_docs.manage", "category": "hr", "service": "hr", "label": "Sürücü sənədlərini idarə etmək", "description": "Sürücülük vəsiqəsi, pasport, viza, taxoqraf və sığorta müddətlərini izləmək"},
    {"key": "hr.contract.create", "category": "hr", "service": "hr", "label": "Əmək müqaviləsi hazırlamaq", "description": "Yeni işçi əmək müqaviləsi və əlavə razılaşma yaratmaq"},
    {"key": "hr.attendance.manage", "category": "hr", "service": "hr", "label": "Davamiyyət & AETR saatlarını qeyd etmək", "description": "İşə gəlmə tabeli və sürücü AETR sürmə/istirahət saatları"},
    {"key": "hr.leaves.manage", "category": "hr", "service": "hr", "label": "Məzuniyyət & ezamiyyət rəsmiləşdirmək", "description": "Məzuniyyət, xəstəlik vərəqi və ezamiyyət əmrlərini idarə etmək"},
    {"key": "hr.vacancy.create", "category": "hr", "service": "hr", "label": "Vakansiya açmaq & namizədləri idarə etmək", "description": "Yeni vakansiya elanı açmaq, müsahibə və işə qəbul mərhələlərini aparmaq"},
    {"key": "hr.safety.manage", "category": "hr", "service": "hr", "label": "SƏTƏM təlimatlarını idarə etmək", "description": "Əməyin mühafizəsi və təhlükəsizlik təlimatlarını qeyd etmək"},

    # --- 5. HÜQUQ & GÖMRÜK (DGK) (10) ---
    {"key": "legal.dashboard.view", "category": "legal", "service": "legal", "label": "Hüquq & gömrük icmalına baxmaq", "description": "Aktiv bəyannamələr, müqavilələr, iddialar və icazə qalıqları"},
    {"key": "legal.customs.declare", "category": "legal", "service": "legal", "label": "Gömrük (DGK) bəyannaməsi hazırlamaq", "description": "DGK idxal/ixrac/tranzit bəyannamələri yaratmaq və status yeniləmək"},
    {"key": "legal.contract.create", "category": "legal", "service": "legal", "label": "Müqavilə hazırlamaq", "description": "Müştəri, daşıyıcı və tərəfdaşlar üçün yeni müqavilə tərtib etmək"},
    {"key": "legal.contract.manage", "category": "legal", "service": "legal", "label": "Bütün müqavilələri idarə etmək", "description": "Müqavilə müddətləri, uzadılma, status və imza izləməsi"},
    {"key": "legal.templates.manage", "category": "legal", "service": "legal", "label": "Şablon Studiyasında şablon yaratmaq", "description": "Avtomatik doldurulan müqavilə və akt şablonlarını redaktə etmək"},
    {"key": "legal.documents.vault", "category": "legal", "service": "legal", "label": "Sənəd arxivi & E-İmza əməliyyatları", "description": "Hüquqi sənədləri yükləmək, arxivləmək və elektron imzalamaq"},
    {"key": "legal.claims.manage", "category": "legal", "service": "legal", "label": "Yük iddialarını (CMR) idarə etmək", "description": "Zədələnmə, gecikmə və çatışmazlıq üzrə CMR iddia işlərini aparmaq"},
    {"key": "legal.damage_act.create", "category": "legal", "service": "legal", "label": "Zərər aktı hazırlamaq & imzalatmaq", "description": "Yük zərər aktı tərtib etmək və tərəflərin imzasını toplamaq"},
    {"key": "legal.permits.manage", "category": "legal", "service": "legal", "label": "DOZVOL & beynəlxalq icazələri idarə etmək", "description": "Ölkələr üzrə DOZVOL blanklarının təyini və bitmə nəzarəti"},

    # --- 6. CRM, SATIŞ & SOSİAL MEDİA (8) ---
    {"key": "crm.dashboard.view", "category": "crm", "service": "crm", "label": "CRM satış icmalına baxmaq", "description": "Satış qıfı, konversiya və gəlir proqnozlarını görmək"},
    {"key": "crm.client.create", "category": "crm", "service": "crm", "label": "Yeni müştəri (VÖEN) əlavə etmək", "description": "Yeni korporativ müştəri kartı və rekvizitləri yaratmaq"},
    {"key": "crm.client.manage", "category": "crm", "service": "crm", "label": "Müştəri bazasını idarə etmək", "description": "Mövcud müştəriləri redaktə etmək, kredit limiti və əlaqə şəxsləri"},
    {"key": "crm.deals.manage", "category": "crm", "service": "crm", "label": "Satış qıfını (Kanban) idarə etmək", "description": "Potensial əqdləri mərhələlərdən keçirmək və bağlamaq"},
    {"key": "crm.quote.create", "category": "crm", "service": "crm", "label": "Qiymət təklifi hazırlamaq", "description": "Müştərilər üçün kommersiya qiymət təklifi yaratmaq və göndərmək"},
    {"key": "crm.social.inbox", "category": "crm", "service": "crm", "label": "Sosial media mesajlarını cavablamaq", "description": "Instagram, WhatsApp, Facebook və Telegram inbox mesajları"},
    {"key": "crm.social.campaigns", "category": "crm", "service": "crm", "label": "Sosial media kampaniyası yaratmaq", "description": "Reklam və tanıtım kampaniyalarını planlamaq və izləmək"},
    {"key": "crm.activities.manage", "category": "crm", "service": "crm", "label": "Satış aktivlikləri & SLA izləmək", "description": "Zənglər, görüşlər, geri dönüş vaxtları və SLA nəzarəti"},

    # --- 7. WEB PAGE (LANDİNG STUDİO) (5) ---
    {"key": "webpage.dashboard.view", "category": "webpage", "service": "webpage", "label": "Sayt admin panelinə (Dashboard) baxmaq", "description": "Hazırlanmış landing page-lərin statusu və statistikası"},
    {"key": "webpage.site.create", "category": "webpage", "service": "webpage", "label": "Şablonlarla yeni sayt yaratmaq", "description": "Hazır vizual şablon seçib şirkət landing page-i açmaq"},
    {"key": "webpage.site.design", "category": "webpage", "service": "webpage", "label": "Dizayn Studiyasında saytı redaktə etmək", "description": "Blok əlavə etmək, sıfırdan blok qurmaq və canlı dərc etmək"},
    {"key": "webpage.site.ai_import", "category": "webpage", "service": "webpage", "label": "Şəkil / Figma linkindən sayt yaratmaq", "description": "Dizayn şəkli və ya Figma linkindən avtomatik landing page qurmaq"},
    {"key": "webpage.leads.manage", "category": "webpage", "service": "webpage", "label": "Saytdan gələn müraciətləri idarə etmək", "description": "Şirkət saytından daxil olan müştəri müraciətlərinə baxmaq"},

    # --- 8. TAPŞIRIQLAR & KOMANDA ÇATI (5) ---
    {"key": "tasks.kanban.manage", "category": "tasks", "service": "tasks", "label": "Kanban tapşırıqlarını idarə etmək", "description": "Tapşırıq yaratmaq, təyin etmək və statusunu dəyişmək"},
    {"key": "tasks.chat.use", "category": "tasks", "service": "tasks", "label": "Komanda çatı & qruplardan istifadə", "description": "Daxili komanda yazışmaları və şöbə qrupları"},
    {"key": "tasks.calendar.view", "category": "tasks", "service": "tasks", "label": "Tapşırıq təqvimini görmək", "description": "Son tarixlər və planlaşdırılmış işlər təqvimi"},
    {"key": "tasks.reports.view", "category": "tasks", "service": "tasks", "label": "Tapşırıq hesabatlarına baxmaq", "description": "Komanda icra sürəti və gecikmə göstəriciləri"},
    {"key": "tasks.settings.manage", "category": "tasks", "service": "tasks", "label": "Tapşırıq parametrlərini tənzimləmək", "description": "Lövhə sütunları və avtomatik bildiriş qaydaları"},

    # --- 9. KORPORATİV E-POÇT (3) ---
    {"key": "email.inbox.use", "category": "email", "service": "email", "label": "Poçt qutusundan istifadə (Webmail)", "description": "Korporativ e-poçt oxumaq, göndərmək və cavablamaq"},
    {"key": "email.templates.manage", "category": "email", "service": "email", "label": "E-poçt şablonları & imza", "description": "Hazır məktub şablonları və korporativ imza yaratmaq"},
    {"key": "email.domains.manage", "category": "email", "service": "email", "label": "E-poçt domenləri & poçt qutuları", "description": "Şirkət e-poçt domenini və poçt qutularını idarə etmək"},

    # --- 10. STATİSTİKA & HESABATLAR (3) ---
    {"key": "analytics.dashboard.view", "category": "analytics", "service": "analytics", "label": "Fərdiləşdirilən BI panelinə baxmaq", "description": "Şirkət üzrə əsas qrafiklər və analitik göstəricilər"},
    {"key": "analytics.export.use", "category": "analytics", "service": "analytics", "label": "Excel & PDF ixrac studiyası", "description": "Seçilmiş sütunlarla xüsusi Excel və PDF hesabatlar yükləmək"},
    {"key": "analytics.explorer.view", "category": "analytics", "service": "analytics", "label": "Analitik məlumat araşdırıcısı", "description": "Bütün modulların birləşdirilmiş analitik datalarına baxmaq"},

    # --- 11. MƏLUMAT BAZASI — CƏDVƏLLƏR (YALNIZ BAXIŞ / READ-ONLY) (19) ---
    {"key": "tables.trips.view", "category": "tables", "service": "logistics", "label": "Reyslər cədvəli (Yalnız baxış)", "description": "Bütün reyslərin oxuma/axtarış/ixrac cədvəli"},
    {"key": "tables.fleet.view", "category": "tables", "service": "logistics", "label": "Avtopark & sürücülər cədvəli (Yalnız baxış)", "description": "Dartıcı, qoşqu və sürücülərin ümumi cədvəli"},
    {"key": "tables.tir.view", "category": "tables", "service": "logistics", "label": "TIR Carnet cədvəli (Yalnız baxış)", "description": "TIR kitabçalarının status və tarixçə cədvəli"},
    {"key": "tables.permits.view", "category": "tables", "service": "logistics", "label": "DOZVOL & İcazə blankları cədvəli (Yalnız baxış)", "description": "Ölkələr üzrə DOZVOL / icazə blanklarının bazası"},
    {"key": "tables.routes.view", "category": "tables", "service": "logistics", "label": "Marşrutlar & Tariflər cədvəli (Yalnız baxış)", "description": "Marşrut məsafələri, günləri və daşıyıcı tarifləri bazası"},
    {"key": "tables.wms.view", "category": "tables", "service": "logistics", "label": "Anbar (WMS) cədvəli (Yalnız baxış)", "description": "Anbardakı yüklərin və saxlama qalıqlarının cədvəli"},
    {"key": "tables.expenses.view", "category": "tables", "service": "logistics", "label": "Əlavə xərclər cədvəli (Yalnız baxış)", "description": "Daşıma üzrə əlavə xərclərin cədvəli"},
    {"key": "tables.invoices.view", "category": "tables", "service": "finance", "label": "Fakturalar cədvəli (Yalnız baxış)", "description": "Bütün faktura və e-Qaimələrin cədvəli"},
    {"key": "tables.employees.view", "category": "tables", "service": "hr", "label": "Əməkdaşlar cədvəli (Yalnız baxış)", "description": "Şirkət əməkdaşlarının kadr siyahısı cədvəli"},
    {"key": "tables.payroll.view", "category": "tables", "service": "hr", "label": "Maaşlar cədvəli (Yalnız baxış)", "description": "Aylıq maaş ödənişlərinin xülasə cədvəli"},
    {"key": "tables.clients.view", "category": "tables", "service": "crm", "label": "Müştərilər cədvəli (Yalnız baxış)", "description": "Müştəri bazası və VÖEN siyahısı cədvəli"},
    {"key": "tables.deals.view", "category": "tables", "service": "crm", "label": "Satış əqdləri cədvəli (Yalnız baxış)", "description": "Satış qıfındakı əqdlərin cədvəli"},
    {"key": "tables.contracts.view", "category": "tables", "service": "legal", "label": "Müqavilələr cədvəli (Yalnız baxış)", "description": "Şirkətin bütün müqavilələrinin cədvəli"},
    {"key": "tables.customs.view", "category": "tables", "service": "legal", "label": "Gömrük bəyannamələri cədvəli (Yalnız baxış)", "description": "DGK bəyannamələrinin status cədvəli"},
    {"key": "tables.leads.view", "category": "tables", "service": "webpage", "label": "Sayt müraciətləri cədvəli (Yalnız baxış)", "description": "Landing page-lərdən gələn müraciətlər cədvəli"},
    {"key": "tables.columns.add", "category": "tables", "service": "admin", "label": "Cədvələ yeni sütun əlavə etmək (DB)", "description": "İcazəli cədvəl səhifələrində yeni verilənlər bazası sütunu yaratmaq"},
    {"key": "tables.columns.delete", "category": "tables", "service": "admin", "label": "Əlavə olunmuş sütunu silmək (DB)", "description": "Sonradan əlavə edilmiş xüsusi cədvəl sütunlarını və bağlı inputları silmək"},
    {"key": "tables.columns.bind_inputs", "category": "tables", "service": "admin", "label": "Yeni sütunun input yerini (formunu) seçmək", "description": "Əlavə olunan sütun üçün məlumatın hansı tapşırıq formlarında daxil ediləcəyini seçmək"},
    {"key": "tables.columns.edit_placement", "category": "tables", "service": "admin", "label": "Xüsusi sütun parametrlərini və input yerlərini dəyişmək", "description": "Mövcud xüsusi sütunun adını, məcburiliyini və bağlı formlarını yeniləmək"},
    {"key": "tables.custom.create", "category": "tables", "service": "admin", "label": "Səhifədə yeni özəl cədvəl yaratmaq", "description": "Mövcud səhifələrin Əməliyyat hissəsində sıfırdan və ya Excel faylından yeni cədvəl yaratmaq"},
    {"key": "tables.custom.import", "category": "tables", "service": "admin", "label": "Excel / CSV ilə cədvələ məlumat idxal etmək", "description": "Mövcud və ya özəl cədvəllərə Excel (.xlsx) və ya CSV faylından kütləvi məlumat yükləmək"},
    {"key": "tables.custom.delete", "category": "tables", "service": "admin", "label": "Yaradılmış özəl cədvəli silmək", "description": "Əlavə olunmuş özəl cədvəli və onun daxilindəki sətirləri silmək"},
    {"key": "tables.export", "category": "tables", "service": "email", "label": "Cədvəlləri ixrac etmək (Excel, CSV, PDF, Word, JSON)", "description": "İcazəli səhifələrdəki cədvəl məlumatlarını Excel, CSV, PDF, Word və JSON formatında yükləmək"},

    # --- 12. UYOL DRIVE — SƏNƏDLƏR & FAYLLAR (10) ---
    {"key": "documents.vault.view", "category": "documents", "service": "documents", "label": "Sənədləri görmək (UYOL Drive siyahısı)", "description": "UYOL Drive qovluqlarını və fayl siyahısını görmək"},
    {"key": "documents.vault.read", "category": "documents", "service": "documents", "label": "Sənədi daxildə açıb oxumaq (endirmədən)", "description": "PDF, şəkil, Word, Excel, mətn və səsli faylları endirmədən birbaşa Drive içində oxumaq"},
    {"key": "documents.vault.upload", "category": "documents", "service": "documents", "label": "Yeni sənəd əlavə etmək / yükləmək", "description": "UYOL Drive-a yeni fayl yükləmək və ya daxildə yeni sənəd yazmaq"},
    {"key": "documents.vault.edit", "category": "documents", "service": "documents", "label": "Sənədi dəyişmək / redaktə etmək", "description": "Sənədin adını, qovluğunu, təsvirini, məzmununu dəyişmək və ya yeni versiyasını yükləmək"},
    {"key": "documents.vault.download", "category": "documents", "service": "documents", "label": "Sənədi kompüterə endirmək (Download)", "description": "Sənəd faylının orijinalını kompüterə/telefona endirmək"},
    {"key": "documents.vault.delete", "category": "documents", "service": "documents", "label": "Sənədi silmək (Zibil qutusuna atmaq)", "description": "UYOL Drive-dakı faylları silmək"},
    {"key": "documents.folders.manage", "category": "documents", "service": "documents", "label": "Qovluq yaratmaq, adını dəyişmək və silmək", "description": "UYOL Drive daxilində qovluq strukturu qurmaq və idarə etmək"},
    {"key": "documents.vault.link_tables", "category": "documents", "service": "documents", "label": "Sənədi ERP cədvəlinə (link olaraq) bağlamaq", "description": "Sənədin linkini Reyslər, Fakturalar, Müqavilələr və s. cədvəllərə əlavə etmək"},
    {"key": "documents.vault.share", "category": "documents", "service": "documents", "label": "Sənəd linkini paylaşmaq / kopyalamaq", "description": "Sənədin daxili keçid linkini əməkdaşlarla paylaşmaq"},
    {"key": "documents.vault.restore", "category": "documents", "service": "documents", "label": "Silinmiş sənədləri bərpa etmək (Zibil qutusu)", "description": "Zibil qutusuna atılmış sənədləri geri bərpa etmək və ya birdəfəlik silmək"},

    # --- 13. TELEGRAM SÜRÜCÜ ÇATI (6) ---
    {"key": "telegram.chat.view", "category": "telegram", "service": "telegram", "label": "Telegram sürücü çatına baxmaq", "description": "Sürücülərlə Telegram yazışmalarını və gələn faylları izləmək"},
    {"key": "telegram.chat.reply", "category": "telegram", "service": "telegram", "label": "Sürücülərə Telegram cavabı (mətn/fayl) yazmaq", "description": "ERP çatından sürücülərin Telegram-ına mesaj və sənəd göndərmək"},
    {"key": "telegram.chat.voice", "category": "telegram", "service": "telegram", "label": "Sürücülərə səsli mesaj göndərmək", "description": "ERP çatından mikrofonla səs yazıb sürücünün Telegram-ına göndərmək"},
    {"key": "telegram.chat.forward", "category": "telegram", "service": "telegram", "label": "Sürücü mesajlarını əməkdaşlara / qruplara yönləndirmək", "description": "Telegram-dan gələn mesaj, səs və sənədləri lazımi şəxsə yönləndirmək"},
    {"key": "telegram.drivers.link", "category": "telegram", "service": "telegram", "label": "Sürücülər üçün Telegram qoşulma linki yaratmaq / ayırmaq", "description": "Yeni sürücünü UYOL Telegram botuna qoşmaq və ya əlaqəsini kəsmək"},
    {"key": "telegram.bot.settings", "category": "telegram", "service": "telegram", "label": "Telegram bot ayarlarını idarə etmək", "description": "Bot webhook vəziyyətini və şirkət ayarlarını tənzimləmək"},

    # --- 14. MÜŞTƏRİ YÜK İZLƏMƏ (TRACK.UYOL.APP) (4) ---
    {"key": "tracking.cargos.view", "category": "tracking", "service": "tracking", "label": "Müştəri izləmə kodlarına baxmaq", "description": "Yaradılmış yük izləmə kartlarını və baxış sayını görmək"},
    {"key": "tracking.cargos.manage", "category": "tracking", "service": "tracking", "label": "Yeni yük izləmə kodu yaratmaq / Road-dan gətirmək", "description": "Müştərilər üçün izləmə linki yaratmaq, Road reyslərindən sinxronlamaq və silmək"},
    {"key": "tracking.events.update", "category": "tracking", "service": "tracking", "label": "Yükün statusunu, yerini və ETA-nı yeniləmək", "description": "Müştərinin gördüyü 5 mərhələli statusu, cari yeri və təxmini çatma vaxtını yeniləmək"},
    {"key": "tracking.settings.manage", "category": "tracking", "service": "tracking", "label": "İzləmə saytındakı şirkət əlaqə kartını dəyişmək", "description": "Müştəri səhifəsində görünən WhatsApp, telefon və e-poçt məlumatlarını tənzimləmək"},

    # --- 15. MODUL STUDİYASI (NO-CODE ERP BUILDER) (5) ---
    {"key": "studio.modules.view", "category": "studio", "service": "studio", "label": "Modul Studiyasına baxmaq", "description": "Şirkətin yaratdığı özəl ERP bölmələrini və şablonlarını görmək"},
    {"key": "studio.modules.create", "category": "studio", "service": "studio", "label": "Yeni özəl ERP bölməsi yaratmaq", "description": "5 mərhələli sihirbazla yeni bölmə, cədvəl(lər), Excel idxalı, iş tapşırığı və qrafik yaratmaq"},
    {"key": "studio.modules.edit", "category": "studio", "service": "studio", "label": "Özəl bölməni redaktə etmək", "description": "Yaradılmış bölmənin adını, ikonunu, cədvəllərini, status axınını və qrafiklərini dəyişmək"},
    {"key": "studio.modules.permissions", "category": "studio", "service": "studio", "label": "Özəl bölmənin rol icazələrini idarə etmək", "description": "Hansı rolların yaradılan bölməni görəcəyini və redaktə edəcəyini təyin etmək (Sahibkar & Admin məcburidir)"},
    {"key": "studio.modules.delete", "category": "studio", "service": "studio", "label": "Özəl bölməni silmək", "description": "Modul Studiyasında yaradılmış özəl bölməni silmək"},
]

ALL_PERMISSION_KEYS: list[str] = [p["key"] for p in PERMISSIONS_CATALOG]
PERMISSION_BY_KEY: dict[str, dict[str, str]] = {p["key"]: p for p in PERMISSIONS_CATALOG}


def _keys_by_category(*cats: str) -> list[str]:
    cset = set(cats)
    return [p["key"] for p in PERMISSIONS_CATALOG if p["category"] in cset]


# ============================================================================
# 3. PRE-BUILT SYSTEM ROLE PERMISSION SETS
# ============================================================================
DEFAULT_ROLE_PERMISSIONS: dict[str, list[str]] = {
    "super_admin": list(ALL_PERMISSION_KEYS),
    "owner": list(ALL_PERMISSION_KEYS),
    # Company Admin (Multi-Admin!): can manage users, roles, audit logs & all operations.
    # Balance permissions & destructive column deletion are NOT auto-enabled by default — Owner decides!
    "company_admin": [
        k
        for k in ALL_PERMISSION_KEYS
        if k not in ("admin.balance.view", "admin.balance.topup", "tables.columns.delete", "admin.recycle_bin.purge")
    ],
    "manager": [
        *_keys_by_category("logistics", "tasks", "crm", "analytics"),
        "email.inbox.use",
        "email.templates.manage",
        "tables.trips.view",
        "tables.fleet.view",
        "tables.tir.view",
        "tables.wms.view",
        "tables.expenses.view",
        "tables.clients.view",
        "tables.deals.view",
        "tables.contracts.view",
        "tables.export",
        "tables.custom.import",
    ],
    "dispatcher": [
        "logistics.home.view",
        "logistics.trip.create",
        "logistics.trip.manage",
        "logistics.tir.manage",
        "logistics.fleet.manage",
        "logistics.refs.manage",
        "logistics.consolidation.manage",
        "logistics.expenses.manage",
        "tasks.kanban.manage",
        "tasks.chat.use",
        "tasks.calendar.view",
        "email.inbox.use",
        "email.templates.manage",
        "documents.vault.view",
        "documents.vault.read",
        "documents.vault.upload",
        "documents.vault.edit",
        "documents.vault.download",
        "documents.vault.link_tables",
        "documents.vault.share",
        "documents.folders.manage",
        "telegram.chat.view",
        "telegram.chat.reply",
        "telegram.chat.voice",
        "telegram.chat.forward",
        "telegram.drivers.link",
        "tracking.cargos.view",
        "tracking.cargos.manage",
        "tracking.events.update",
        "tables.trips.view",
        "tables.fleet.view",
        "tables.tir.view",
        "tables.expenses.view",
    ],
    "accountant": [
        *_keys_by_category("finance"),
        "hr.payroll.view",
        "hr.payroll.calculate",
        "hr.payroll.transfer",
        "logistics.trip.view_readonly",
        "logistics.expenses.manage",
        "tasks.kanban.manage",
        "tasks.chat.use",
        "email.inbox.use",
        "email.templates.manage",
        "analytics.dashboard.view",
        "analytics.export.use",
        "tables.invoices.view",
        "tables.payroll.view",
        "tables.trips.view",
        "tables.expenses.view",
        "tables.clients.view",
        "tables.export",
    ],
    "hr_manager": [
        *_keys_by_category("hr"),
        "tasks.kanban.manage",
        "tasks.chat.use",
        "tasks.calendar.view",
        "email.inbox.use",
        "email.templates.manage",
        "analytics.dashboard.view",
        "tables.employees.view",
        "tables.payroll.view",
        "tables.export",
    ],
    "legal_broker": [
        *_keys_by_category("legal"),
        "hr.contract.create",
        "logistics.trip.view_readonly",
        "logistics.tir.manage",
        "tasks.kanban.manage",
        "tasks.chat.use",
        "email.inbox.use",
        "email.templates.manage",
        "tables.contracts.view",
        "tables.customs.view",
        "tables.trips.view",
        "tables.tir.view",
    ],
    "sales_crm": [
        *_keys_by_category("crm"),
        "tasks.kanban.manage",
        "tasks.chat.use",
        "tasks.calendar.view",
        "email.inbox.use",
        "email.templates.manage",
        "analytics.dashboard.view",
        "tables.clients.view",
        "tables.deals.view",
        "tables.leads.view",
    ],
    "warehouse": [
        "logistics.wms.receive",
        "logistics.wms.dispatch",
        "logistics.consolidation.manage",
        "logistics.trip.view_readonly",
        "tasks.kanban.manage",
        "tasks.chat.use",
        "email.inbox.use",
        "tables.wms.view",
        "tables.trips.view",
    ],
    "marketing_web": [
        *_keys_by_category("webpage"),
        "crm.social.inbox",
        "crm.social.campaigns",
        "tasks.kanban.manage",
        "tasks.chat.use",
        "email.inbox.use",
        "email.templates.manage",
        "tables.leads.view",
    ],
    "viewer": [
        "logistics.trip.view_readonly",
        "email.inbox.use",
        "analytics.dashboard.view",
        *[k for k in _keys_by_category("tables") if k.endswith(".view")],
    ],
}


def sanitize_permission_keys(raw_keys: Optional[list[Any]]) -> list[str]:
    """Keeps only valid canonical permission keys, preserving catalog order."""
    if not isinstance(raw_keys, list):
        return []
    req = {str(k).strip() for k in raw_keys if str(k).strip()}
    return [k for k in ALL_PERMISSION_KEYS if k in req]


def derive_services_from_permissions(perm_keys: list[str]) -> list[str]:
    """Derives the required backend microservice IDs from a set of atomic permissions."""
    svcs: set[str] = {"email"}
    for key in perm_keys:
        meta = PERMISSION_BY_KEY.get(key)
        if meta and meta.get("service"):
            svcs.add(meta["service"])
    return sorted(svcs)


def has_any_admin_permission(perm_keys: list[str]) -> bool:
    return any(k.startswith("admin.") for k in perm_keys)


def _derive_permissions_from_legacy_services(
    allowed_services: list[str],
    allowed_sections: Optional[dict[str, list[str]]] = None,
) -> list[str]:
    """Backward-compatibility fallback for legacy accounts/roles that have no explicit `permissions_json`."""
    svc_set = set(allowed_services or [])
    out: list[str] = []
    for item in PERMISSIONS_CATALOG:
        svc = item["service"]
        if svc == "admin":
            continue
        if svc in svc_set:
            out.append(item["key"])
    if "email.inbox.use" not in out:
        out.append("email.inbox.use")
    return sanitize_permission_keys(out)


def resolve_user_action_permissions(
    *,
    role_code: str,
    allowed_services: list[str],
    role_permissions: Optional[list[str]] = None,
    extra_permissions: Optional[list[str]] = None,
    revoked_permissions: Optional[list[str]] = None,
    allowed_sections: Optional[dict[str, list[str]]] = None,
) -> list[str]:
    """
    Computes a user's final effective list of atomic action permissions:
      1. `super_admin` -> ALL permissions unconditionally.
      2. `owner` -> ALL permissions belonging to active tenant services (plus all `admin.*` & `email.*`).
      3. Employees (including `company_admin` & custom roles):
         - Base = `role_permissions` (or `DEFAULT_ROLE_PERMISSIONS[role_code]`, or legacy service fallback)
         - Effective = (Base ∪ extra_permissions) - revoked_permissions
         - Filtered so every permission's required `service` is in `allowed_services`
           (with `email` always allowed, and `admin` allowed whenever the user holds any `admin.*` permission).
    """
    rc = (role_code or "").strip().lower()
    svc_set = set(allowed_services or []) | {"email"}

    if rc == "super_admin":
        return list(ALL_PERMISSION_KEYS)

    if rc == "owner":
        svc_set.add("admin")
        return [
            p["key"]
            for p in PERMISSIONS_CATALOG
            if p["service"] in svc_set
        ]

    # Employee / Company Admin / Custom Role
    if isinstance(role_permissions, list) and len(role_permissions) > 0:
        base = set(sanitize_permission_keys(role_permissions))
    elif rc in DEFAULT_ROLE_PERMISSIONS:
        base = set(DEFAULT_ROLE_PERMISSIONS[rc])
    else:
        base = set(_derive_permissions_from_legacy_services(allowed_services, allowed_sections))

    extras = set(sanitize_permission_keys(extra_permissions))
    revoked = set(sanitize_permission_keys(revoked_permissions))
    combined = (base | extras) - revoked

    # Always ensure mandatory email webmail access
    combined.add("email.inbox.use")

    # If user holds any `admin.*` permission (Multi-Admin!), allow `admin` service permissions through
    if any(k.startswith("admin.") for k in combined):
        svc_set.add("admin")

    return [
        p["key"]
        for p in PERMISSIONS_CATALOG
        if p["key"] in combined and p["service"] in svc_set
    ]
