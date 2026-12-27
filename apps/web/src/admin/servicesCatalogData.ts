export type ServiceCategory =
  | "İdarəetmə & Təhlükəsizlik"
  | "Kommunikasiya"
  | "Əməliyyat"
  | "Əməkdaşlıq"
  | "Maliyyə"
  | "İnsan Resursları"
  | "Satış & Marketinq"
  | "Hüquq & Uyğunluq"
  | "Analitika";

export interface ServiceModuleDetail {
  title: string;
  tabId?: string;
  description: string;
  badge?: string;
}

export interface ErpServiceCatalogItem {
  id: string;
  code: string;
  name: string;
  shortName: string;
  tagline: string;
  category: ServiceCategory;
  defaultTab: string;
  summary: string;
  fullDescription: string;
  highlights: string[];
  modules: ServiceModuleDetail[];
  benefits: string[];
  integrations: string[];
  targetRoles: string[];
  sellable?: boolean;
  mandatoryForOwner?: boolean;
  specs: {
    dynamicColumns: boolean;
    exportFormats: string[];
    multiCurrency?: boolean;
    realtimeAlerts?: boolean;
    externalSync?: string;
  };
}

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  "Əməliyyat",
  "Maliyyə",
  "İnsan Resursları",
  "Satış & Marketinq",
  "Hüquq & Uyğunluq",
  "Əməkdaşlıq",
  "Kommunikasiya",
  "Analitika",
  "İdarəetmə & Təhlükəsizlik",
];

export const ERP_SERVICES_CATALOG: ErpServiceCatalogItem[] = [
  {
    id: "admin",
    code: "00-admin",
    name: "Admin & İdarəetmə",
    shortName: "Admin",
    sellable: false,
    mandatoryForOwner: true,
    tagline: "Hesablar, rollar, bildirişlər, valyuta və silinməz audit nəzarəti",
    category: "İdarəetmə & Təhlükəsizlik",
    defaultTab: "accounts",
    summary:
      "Şirkətin bütün əməkdaş hesablarını, rol əsaslı giriş icazələrini (RBAC), 2FA təhlükəsizliyini, real vaxt bildirişlərini və silinməz əməliyyat loqlarını vahid mərkəzdən idarə edin.",
    fullDescription:
      "Admin servisi UYOL ERP platformasının idarəetmə və təhlükəsizlik özəyidir. Şirkət sahibi və səlahiyyətli idarəçilər burada əməkdaşlar üçün hesab yarada, vəzifəyə uyğun servis icazələri təyin edə, iki mərhələli doğrulamanı (2FA/MFA) aktivləşdirə, şifrə yeniləmə müraciətlərini təsdiqləyə və bütün ERP servislərində baş verən dəyişiklikləri silinməz audit loqları vasitəsilə izləyə bilərlər.",
    highlights: [
      "Mərkəzi Hesab & Rol idarəetməsi (RBAC + 2FA/MFA)",
      "Bütün servislər üzrə silinməz Audit Logları",
      "Real vaxt Bildiriş Mərkəzi və təsdiq axınları",
      "Mərkəzi Bank məzənnələri ilə vahid Valyuta idarəetməsi",
    ],
    modules: [
      {
        title: "Bildirişlər Mərkəzi",
        tabId: "notifications",
        badge: "Real vaxt",
        description:
          "Şifrə yeniləmə sorğuları, kritik deadline xəbərdarlıqları, lisenziya bildirişləri və sahibkar təsdiqi tələb edən əməliyyatlar üçün vahid bildiriş paneli.",
      },
      {
        title: "Hesablar & Rollar (RBAC)",
        tabId: "accounts",
        badge: "2FA / MFA",
        description:
          "Əməkdaş hesablarının yaradılması, e-poçt dəvəti ilə şifrə təyini, rol və servis icazələrinin tənzimlənməsi, aktiv sessiyaların idarəedilməsi və iki faktorlu təhlükəsizlik (8 ehtiyat kodu ilə).",
      },
      {
        title: "Biznes Balansı",
        tabId: "balance",
        badge: "Biznes Admin",
        description:
          "Şirkətin cari balansının izlənməsi, topbar üzərindən sürətli artırım (+), bank köçürməsi / kart artırım sorğuları və tam ödəniş tarixçəsi (yalnız biznes adminlər üçün).",
      },
      {
        title: "Servislər Kataloqu (Marketplace)",
        tabId: "services",
        badge: "Kataloq",
        description:
          "UYOL ERP ekosistemindəki bütün 11 servisin imkanları, alt modulları, inteqrasiyaları və şirkətin aktiv 1 aylıq lisenziya statusları haqqında ətraflı məlumat mərkəzi.",
      },
      {
        title: "İdarəetmə Statistikası",
        tabId: "statistics",
        description:
          "Sistem üzrə aktiv əməliyyatların, istifadəçi fəallığının və əsas göstəricilərin ümumi icmalı və Excel/CSV/JSON formatlarında ixracı.",
      },
      {
        title: "Mərkəzləşdirilmiş Valyuta",
        tabId: "valyuta",
        description:
          "Əsas uçot valyutasının (AZN) seçilməsi, canlı məzənnə yenilənməsi və digər servislər üçün vahid valyuta soraqçası (Maliyyə servisi deaktiv olduqda Admin daxilində görünür).",
      },
      {
        title: "Silinməz Audit Logları (Sahibkar)",
        tabId: "logs",
        badge: "Təhlükəsizlik",
        description:
          "Bütün servislərdə edilən yaratma, redaktə və silmə əməliyyatlarının kim tərəfindən, nə vaxt və hansı sahələr üzrə dəyişdirildiyini (field diffs) saxlayan dəyişdirilməz jurnal.",
      },
    ],
    benefits: [
      "Hər əməkdaş yalnız öz vəzifəsinə uyğun servis və məlumatları görür — daxili məlumat təhlükəsizliyi tam qorunur.",
      "Şifrə sıfırlama və kritik dəyişikliklər sahibkarın nəzarətindən keçir.",
      "Silinməz audit loqları sayəsində istənilən mübahisəli əməliyyatın tarixçəsi saniyələr içində tapılır.",
      "Mərkəzi accounts.uyol.app inteqrasiyası ilə vahid giriş (SSO) və anlıq sessiya ləğvi təmin edilir.",
    ],
    integrations: ["email", "hr", "finance", "logistics", "analytics"],
    targetRoles: ["Şirkət Sahibi", "Sistem İdarəçisi", "Əməliyyat Direktoru"],
    specs: {
      dynamicColumns: true,
      exportFormats: ["Excel (.xlsx)", "CSV", "JSON"],
      multiCurrency: true,
      realtimeAlerts: true,
      externalSync: "accounts.uyol.app (SSO & Webhook)",
    },
  },
  {
    id: "email",
    code: "08-email",
    name: "Korporativ E-mail",
    shortName: "E-mail",
    sellable: false,
    tagline: "mail.uyol.app üzərindən birbaşa ERP daxilində peşəkar vebmail",
    category: "Kommunikasiya",
    defaultTab: "inbox",
    summary:
      "Başqa proqrama keçmədən ERP daxilində korporativ poçt qutunuzu idarə edin, canlı oxunmamış mesaj sayğacını izləyin, hazır şablonlarla məktub göndərin və şirkət domenlərini tənzimləyin.",
    fullDescription:
      "Korporativ E-mail servisi mail.uyol.app serveri ilə birbaşa IMAP (993 SSL) və SMTP (587 STARTTLS) üzərindən işləyir. Əməkdaşlar müştərilər, daşıyıcılar və gömrük brokerləri ilə yazışmalarını ERP-dən çıxmadan apara, korporativ imza və standart cavab şablonlarından istifadə edə, həmçinin başlıq panelindəki canlı bildiriş vasitəsilə yeni məktublardan dərhal xəbərdar ola bilərlər.",
    highlights: [
      "Canlı IMAP/SMTP sinxronizasiyası (mail.uyol.app)",
      "Başlıq panelində real vaxt oxunmamış məktub sayğacı",
      "Hazır e-poçt şablonları və avtomatik korporativ imza",
      "Şirkət domenləri və əməkdaş poçt qutularının idarəetməsi",
    ],
    modules: [
      {
        title: "Poçt Qutusu (Webmail)",
        tabId: "inbox",
        badge: "IMAP / SMTP",
        description:
          "Gələnlər, Göndərilənlər, Qaralamalar, Spam və Zibil qutusu qovluqları, sürətli axtarış, fayl əlavələri (attachments) ilə məktub yazma, cavablama və yönləndirmə.",
      },
      {
        title: "Şablonlar & Korporativ İmza",
        tabId: "templates",
        description:
          "Qiymət təklifi, yükləmə təsdiqi, gömrük sənəd sorğusu kimi tez-tez göndərilən məktublar üçün hazır şablonlar və şirkət üslubunda avtomatik e-poçt imzası.",
      },
      {
        title: "Domenlər & Poçt Qutuları",
        tabId: "domains",
        description:
          "Şirkətə bağlı e-poçt domenlərinin, MX/SPF/DKIM qeydlərinin yoxlanılması və əməkdaşlar üçün korporativ poçt qutularının idarəedilməsi.",
      },
    ],
    benefits: [
      "Bütün iş yazışmaları şirkətin öz korporativ ünvanı üzərindən və mərkəzləşdirilmiş şəkildə aparılır.",
      "Lojistika, Maliyyə və CRM işlərini görərkən ayrı e-poçt müştərisinə keçməyə ehtiyac qalmır.",
      "Hazır şablonlar müştərilərə cavab müddətini kəskin azaldır.",
    ],
    integrations: ["admin", "crm", "logistics", "finance"],
    targetRoles: ["Bütün Əməkdaşlar", "Dispetçer", "Satış Meneceri", "Mühasib"],
    specs: {
      dynamicColumns: false,
      exportFormats: ["EML / Qoşma yükləmə"],
      realtimeAlerts: true,
      externalSync: "mail.uyol.app (IMAP 993 / SMTP 587)",
    },
  },
  {
    id: "logistics",
    code: "01-logistics",
    name: "Logistika",
    shortName: "Logistika",
    tagline: "Vahid Logistika sistemi: Reyslər, Yeni Reys, TIR Carnet, Avtopark, WMS və Tariflər",
    category: "Əməliyyat",
    defaultTab: "home",
    summary:
      "Situasiya əsaslı operativ reys planlaması, 2 dəqiqəlik Yeni Reys ustası, TIR Carnet, Avtopark & Sürücülər, Soraqçalar, Yük Birləşdirmə, Anbar (WMS) və Tariflər & Əlavə Xərclər — hamısı tək PostgreSQL bazalı vahid Logistika servisində.",
    fullDescription:
      "Vahid Logistika servisi daşıma şirkətlərinin bütün əməliyyatlarını bir sistemdə birləşdirir. Əməliyyat Ana Səhifəsi, Yeni Reys Ustası, 9 mərhələli Reyslər, TIR Carnet & DOZVOL, Avtopark & Sürücülər, Soraqçalar, Yük Birləşdirmə (Konsolidasiya), Anbar (WMS) və Tariflər & Əlavə Xərclər tam PostgreSQL cədvəllərinə bağlı şəkildə işləyir və Maliyyə (Reys P&L), Hüquq (Gömrük/CMR) və Müştəri Yük İzləmə (track.uyol.app) servisləri ilə canlı sinxronlaşır.",
    highlights: [
      "Situasiya əsaslı Ana Səhifə, Yeni Reys ustası və 9 mərhələli Reyslər",
      "TIR Carnet, DOZVOL blankları, Avtopark & Sürücü sənəd nəzarəti",
      "Yük Birləşdirmə (LTL), Anbar (WMS) və Tariflər & Əlavə Xərclər",
      "Tam PostgreSQL cədvəlləri (Məlumat Bazası) və dinamik sütun dəstəyi",
    ],
    modules: [
      {
        title: "Əməliyyat Ana Səhifəsi",
        tabId: "home",
        badge: "Situasiya",
        description:
          "Aktiv reyslər, təcili bildirişlər, gecikən sənədlər və 1 kliklik sürətli əməliyyatlar.",
      },
      {
        title: "Yeni Reys Açmaq (Wizard)",
        tabId: "yeni",
        badge: "2 dəqiqə",
        description:
          "Addım-addım reys ustası: müştəri, marşrut, qoşqu/dartıcı, sürücü, avtomatik qiymət/marja hesablama və çox-maşınlı sifarişlər.",
      },
      {
        title: "Reysləri İdarə Etmək (9 Mərhələ)",
        tabId: "reysler",
        badge: "TMS",
        description:
          "Sifarişdən bağlanışa qədər 9 mərhələ, yol nöqtələri, CMR/sənəd yoxlaması, yanacaq/xərc və ödəniş nəzarəti.",
      },
      {
        title: "TIR Carnet & DOZVOL",
        tabId: "tir",
        badge: "Beynəlxalq",
        description:
          "TIR kitabçalarının anbar → sürücü → reys → ABADA dövriyyəsi və ölkələr üzrə DOZVOL blank qalıqları.",
      },
      {
        title: "Avtopark & Sürücülər",
        tabId: "avtopark",
        description:
          "Öz, partnyor və kənar dartıcılar, qoşqular, sürücü kartları, sığorta/texniki baxış/viza tarixləri və avtomatik xəbərdarlıqlar.",
      },
      {
        title: "Logistika Soraqçaları",
        tabId: "soraqca",
        description:
          "Marşrut məsafələri, sərhəd keçid rüsumları, normativlər, müştəri və daşıyıcı rekvizit bazası.",
      },
      {
        title: "Yük Birləşdirmə & Dispetçer",
        tabId: "consolidation",
        description:
          "Qrupaj yüklərin (LTL) optimal birləşdirilməsi, boş nəqliyyatların və aktiv dispetçer axınının izlənməsi.",
      },
      {
        title: "Anbar İdarəetməsi (WMS)",
        tabId: "wms",
        badge: "WMS",
        description:
          "Anbara qəbul, zona/rəf doluluğu, palet/çəki uçotu, FEFO və saxlama haqqı hesablanması.",
      },
      {
        title: "Tariflər & Əlavə Xərclər",
        tabId: "expenses",
        description:
          "Daşıyıcı alış tarifləri və boşdayanma, sərhəd, gömrük, təmir kimi əlavə yol xərclərinin çoxvalyutalı uçotu.",
      },
    ],
    benefits: [
      "Bütün logistika əməliyyatları iki ayrı servis əvəzinə tək vahid sistemdə və tək PostgreSQL bazasında işləyir.",
      "Hər reys, maşın, TIR, DOZVOL, marşrut və xərc avtomatik Məlumat Bazası cədvəllərinə düşür.",
      "Maliyyə (Reys P&L), Hüquq (Gömrük/CMR) və Müştəri Yük İzləmə ilə canlı inteqrasiya olunur.",
      "İstənilən cədvələ əlavə dinamik sütunlar artırmaq mümkündür.",
    ],
    integrations: ["finance", "hr", "legal", "crm", "tracking", "documents", "analytics"],
    targetRoles: ["Dispetçer", "Logistika Meneceri", "Əməliyyat Direktoru", "Avtopark Meneceri", "Anbar Müdiri"],
    specs: {
      dynamicColumns: true,
      exportFormats: ["Excel (.xlsx)", "CSV", "PDF"],
      multiCurrency: true,
      realtimeAlerts: true,
    },
  },
  {
    id: "tasks",
    code: "02-tasks",
    name: "Tapşırıqlar & Komanda Çatı",
    shortName: "Tapşırıqlar",
    tagline: "Lojistikaya uyğunlaşdırılmış Kanban, Qrup Çatı, Təqvim və KPI hesabatları",
    category: "Əməkdaşlıq",
    defaultTab: "kanban",
    summary:
      "Komanda tapşırıqlarını Kanban lövhəsində planlayın, əməkdaşlar arası fərdi və qrup çatlarında yazışın, təqvimdə son tarixləri izləyin və komandanın məhsuldarlıq hesabatlarını alın.",
    fullDescription:
      "Tapşırıqlar servisi lojistika komandalarının gündəlik koordinasiyası üçün hazırlanıb. Kanban lövhəsində gömrük hazırlığı, sənəd toplama, ödəniş təqibi və digər tapşırıqlar məsul şəxslərə və prioritetlərə bölünür. Daxili Komanda Çatı əməkdaşların 1-ə-1 və ya şöbə/layihə qruplarında yazışmasına imkan verir və HR servisindən gələn ad günü təbriklərini avtomatik çatda paylaşır.",
    highlights: [
      "Sürükle-burax (Drag & Drop) Kanban Tapşırıq Lövhəsi",
      "Fərdi və Qrup yazışmalı daxili Komanda Çatı",
      "HR Ad Günləri ilə avtomatik çat bildiriş inteqrasiyası",
      "Təqvim görünüşü, Komanda KPI hesabatları və Parametrlər",
    ],
    modules: [
      {
        title: "Kanban & Tapşırıqlar",
        tabId: "kanban",
        badge: "Kanban",
        description:
          "Gözləmədə, İcrada, Yoxlanılır və Tamamlandı sütunları, prioritetlər, alt tapşırıqlar, son icra tarixləri və lojistika reyslərinə bağlama.",
      },
      {
        title: "Komanda Çatı & Qruplar",
        tabId: "chat",
        badge: "Mesajlaşma",
        description:
          "Əməkdaşlar arasında sürətli fərdi yazışma, şöbə və ya konkret layihə üçün qrup çatlarının yaradılması və ad günü bildirişləri.",
      },
      {
        title: "Təqvim Görünüşü",
        tabId: "calendar",
        description:
          "Bütün tapşırıqların, görüşlərin və icra deadline-larının aylıq/həftəlik təqvim üzərində planlanması.",
      },
      {
        title: "Hesabatlar & Məhsuldarlıq",
        tabId: "reports",
        description:
          "Əməkdaş və şöbə üzrə vaxtında tamamlanan tapşırıq faizi, gecikmə analizi və iş yükü balansı.",
      },
      {
        title: "Komanda Parametrləri",
        tabId: "settings",
        description:
          "Lövhə mərhələlərinin, etiketlərin, iş axını qaydalarının və bildiriş seçimlərinin tənzimlənməsi.",
      },
    ],
    benefits: [
      "Şöbələr arası tapşırıqlar WhatsApp və ya qeydlərdə itmir — hamısı izlənilən sistemdə qalır.",
      "Daxili korporativ çat kənar messencerlərdən asılılığı aradan qaldırır.",
      "Rəhbərlik hər əməkdaşın cari yüklənməsini və gecikən işləri anında görür.",
    ],
    integrations: ["hr", "logistics", "crm", "legal", "admin"],
    targetRoles: ["Bütün Əməkdaşlar", "Layihə / Şöbə Rəhbəri", "Direktor"],
    specs: {
      dynamicColumns: true,
      exportFormats: ["Excel (.xlsx)", "CSV"],
      realtimeAlerts: true,
    },
  },
  {
    id: "finance",
    code: "03-finance",
    name: "Maliyyə & Mühasibatlıq",
    shortName: "Maliyyə",
    tagline: "1C standartlı Job Costing (Reys P&L), e-Qaimə, ƏDV, AR/AP və Xəzinə",
    category: "Maliyyə",
    defaultTab: "dashboard",
    summary:
      "Lojistika əməliyyatlarını birbaşa maliyyə uçotuna bağlayın: hər reysin real vaxt mənfəəti (P&L), Azərbaycan e-Qaimə və ƏDV (0%/18%), Debitor/Kreditor, Üzləşdirmə Aktı, Bank/Kassa və 1C ixracı.",
    fullDescription:
      "Maliyyə servisi 1C:Mühasibatlıq və 1C:ТЛЭ təcrübəsinə əsaslanaraq lojistika şirkətləri üçün xüsusi dizayn edilib. Hər daşıma sifarişinin gəliri, subpodratçı alışı, liman/gömrük və avtopark xərcləri avtomatik hesablanaraq xalis marja çıxarılır; zərər və ya aşağı marja halında xəbərdarlıq (low_margin_alert) verilir. Azərbaycan vergi standartlarına uyğun e-Qaimə iş axını, multi-valyuta məzənnə fərqləri (FX Gain/Loss), Aging Report və ödəniş təqvimi tam dəstəklənir.",
    highlights: [
      "Hər reys üzrə real vaxt Rentabellik (Job Costing & Trip P&L)",
      "Azərbaycan e-Qaimə iş axını & ƏDV (0% beynəlxalq, 18% daxili, ƏDV-siz)",
      "Debitor/Kreditor (AR/AP), Aging Report və Üzləşdirmə Aktı",
      "Multi-valyuta FX fərqləri, Bank/Kassa, Ödəniş Təqvimi və 1C Jurnal",
    ],
    modules: [
      {
        title: "Maliyyə Paneli",
        tabId: "dashboard",
        badge: "İcmal",
        description:
          "Ümumi gəlir, xərc, xalis mənfəət, debitor/kreditor qalıqları, bank/kassa balansı və aşağı marjalı reys xəbərdarlıqları.",
      },
      {
        title: "Şirkət P&L & Paylar",
        tabId: "company_pnl",
        description:
          "Şirkətin ümumi mənfəət-zərər hesabatı, istiqamət/xidmət növü üzrə gəlir payları, inzibati xərclər və mənfəət bölgüsü.",
      },
      {
        title: "Reys Rentabelliyi (Trip P&L)",
        tabId: "trips",
        badge: "Job Costing",
        description:
          "Hər sifariş üzrə gəlir (daşıma, brokerlik, demurrage) və maya dəyəri (daşıyıcı, agent, yanacaq, sürücü bonusu) müqayisəsi, AZN və orijinal valyutada xalis marja.",
      },
      {
        title: "Fakturalar & e-Qaimə",
        tabId: "invoices",
        badge: "Vergi / ƏDV",
        description:
          "Müştəri fakturaları (Sales Invoice), təhvil-təslim aktları və daşıyıcı alış fakturaları (Vendor Bill), VÖEN, e-Qaimə seriya/status axını, 0%/18%/ƏDV-siz və POD nəzarəti.",
      },
      {
        title: "Debitor / Kreditor & Üzləşdirmə Aktı",
        tabId: "arap",
        badge: "Aging Report",
        description:
          "Kontragent balans kartı, 0–30 / 31–60 / 61–90 / 90+ gün gecikmə analizi, PDF/Excel Üzləşdirmə Aktı (Акт сверки) və Credit/Debit Note düzəlişləri.",
      },
      {
        title: "Bank, Kassa & Ödəniş Təqvimi",
        tabId: "treasury",
        description:
          "Çoxvalyutalı bank hesabları və nağd kassa qalıqları, bir ödənişin bir neçə fakturaya hissə-hissə uzlaşdırılması və qarşıdan gələn ödənişlər təqvimi.",
      },
      {
        title: "Avtopark & Sürücü Maliyyəsi",
        tabId: "fleet",
        description:
          "Yanacaq kartları, yol xərcləri, təmir xərcləri, sürücü avans hesabatları və km başına maya dəyəri uçotu.",
      },
      {
        title: "Məzənnə (FX), 1C & Jurnal",
        tabId: "fx1c",
        badge: "1C İxrac",
        description:
          "Sənəd tarixi məzənnə fiksasiyası, ödəniş zamanı reallaşmış məzənnə fərqinin (FX Gain/Loss) avtomatik jurnala yazılması və 1C uyğun ixrac.",
      },
    ],
    benefits: [
      "Hər reysin qazancı və ya zərəri reys bağlanmadan real vaxtda görünür.",
      "Gecikmiş debitor borcları Aging Report ilə nəzarətdə qalır, pul axını (Cash Flow) proqnozlaşdırılır.",
      "Azərbaycan vergi və e-Qaimə tələblərinə uyğun sənəd axını mühasibatlıq səhvlərini minimuma endirir.",
      "Maliyyə servisi aktiv olduqda valyuta idarəetməsi avtomatik burada mərkəzləşir.",
    ],
    integrations: ["logistics", "road", "hr", "crm", "legal", "analytics"],
    targetRoles: ["Baş Mühasib", "Maliyyə Direktoru (CFO)", "Şirkət Sahibi", "Əməliyyat Meneceri"],
    specs: {
      dynamicColumns: true,
      exportFormats: ["Excel (.xlsx)", "PDF (Faktura / Üzləşdirmə Aktı)", "1C Jurnal / CSV"],
      multiCurrency: true,
      realtimeAlerts: true,
      externalSync: "e-taxes.gov.az / 1C standartlarına hazır struktur",
    },
  },
  {
    id: "hr",
    code: "04-hr",
    name: "İnsan Resursları (HR)",
    shortName: "İnsan Resursları",
    tagline: "Əməkdaşlar, Sürücü sənəd arxivi, Müqavilələr, AETR, Əməkhaqqı və Ad günləri",
    category: "İnsan Resursları",
    defaultTab: "dashboard",
    summary:
      "Lojistika şirkətinin ofis əməkdaşlarını və beynəlxalq sürücülərini vahid sistemdə idarə edin: sənəd arxivi və müddət bildirişləri, əmək müqavilələri, AETR rejimi, əməkhaqqı və ad günləri təqvimi.",
    fullDescription:
      "İnsan Resursları servisi lojistika sektorunun spesifik tələblərinə uyğun qurulmuşdur. Ofis işçiləri ilə yanaşı sürücülərin vəsiqə, taxoqraf, ADR, viza, tibbi arayış kimi sənədlərinin həm bitmə müddətlərini izləyir, həm də sənəd fayllarının özünü etibarlı arxivdə saxlayır. Əmək müqavilələri, davamiyyət, AETR sürüş/istirahət normaları, məzuniyyət, ezamiyyət, əməkhaqqı hesablamaları və çatla inteqrasiyalı Ad Günləri bölməsini əhatə edir.",
    highlights: [
      "Sürücü sənədləri arxivi (fayl saxlama + müddət xəbərdarlığı)",
      "Əmək müqavilələri reyestri və avtomatik sistem hesabı yaratma",
      "AETR sürücü iş/istirahət rejimi, Davamiyyət və Məzuniyyət",
      "Əməkhaqqı, Vergi/DSMF hesablamaları və Ad Günləri (Çat inteqrasiyalı)",
    ],
    modules: [
      {
        title: "HR İcmal",
        tabId: "dashboard",
        description:
          "Ümumi işçi və sürücü sayı, sənəd müddəti yaxınlaşan sürücülər, cari məzuniyyətlər, açıq vakansiyalar və aylıq əməkhaqqı fondu.",
      },
      {
        title: "Əməkdaşlar & Hesablar",
        tabId: "employees",
        badge: "Onboarding",
        description:
          "Şəxsi iş qovluğu, şöbə/vəzifə strukturu, işə qəbul və sistemə birbaşa istifadəçi hesabı əlavə etmə axını.",
      },
      {
        title: "Ad Günləri Təqvimi",
        tabId: "birthdays",
        badge: "Çat İnteqrasiyası",
        description:
          "Əməkdaşların doğum günlərinin təqvimi və ad günü çatdıqda Tapşırıqlar servisinin Komanda Çatında avtomatik təbrik bildirişi.",
      },
      {
        title: "Sürücü Sənədləri & Arxiv",
        tabId: "drivers",
        badge: "Fayl Arxivi",
        description:
          "Sürücülük vəsiqəsi, pasport, Şengen/ölkə vizaları, ADR, taxoqraf kartı və tibbi arayışların fayl şəklində yüklənməsi, saxlanması və bitmə vaxtından öncə xəbərdarlıq.",
      },
      {
        title: "Əmək Müqavilələri",
        tabId: "contracts",
        description:
          "Müddətli və müddətsiz əmək müqavilələri, əlavə razılaşmalar, sınaq müddətləri və müqavilə fayllarının mərkəzi arxivi.",
      },
      {
        title: "Davamiyyət & AETR",
        tabId: "attendance",
        description:
          "Gündəlik işə davamiyyət tabeli, növbə qrafikləri və beynəlxalq sürücülər üçün AETR sürüş/istirahət saatlarının nəzarəti.",
      },
      {
        title: "Məzuniyyət & Ezamiyyət",
        tabId: "leaves",
        description:
          "Məzuniyyət müraciətləri, qalıq günlər, xəstəlik vərəqələri və beynəlxalq reys ezamiyyətlərinin qeydiyyatı.",
      },
      {
        title: "Maaş (Tam Əməkhaqqı Mərkəzi)",
        tabId: "payroll",
        badge: "Maaş & Vergi",
        description:
          "Aylıq maaş cədvəli, bonus/overtime/ezamiyyət/cərimə redaktəsi, sürücü reys haqqı (−avans), menecer payı, hissə-hissə ödəniş, ştat maaşı & IBAN idarəetməsi, çap olunan hesab-vərəqəsi (Payslip) və AR vergi/DSMF/İTS kalkulyatoru.",
      },
      {
        title: "İşə Qəbul & SƏTƏM",
        tabId: "recruitment",
        description:
          "Vakansiyalar, namizəd izləmə (ATS) və sürücü/anbar heyəti üçün əməyin mühafizəsi (SƏTƏM) təlimat qeydləri.",
      },
    ],
    benefits: [
      "Vaxtı bitmiş viza, vəsiqə və ya ADR səbəbindən sürücünün sərhəddə qalmasının qarşısı öncədən alınır.",
      "Sürücü sənədlərinin orijinal surətləri istənilən an 1 kliklə tapılır və paylaşılır.",
      "Əməkhaqqı və sürücü bonusları şəffaf hesablanır, HR aktiv olduqda sürücü idarəetməsi vahid mərkəzə toplanır.",
    ],
    integrations: ["logistics", "road", "finance", "tasks", "admin"],
    targetRoles: ["HR Meneceri", "Əməliyyat Müdiri", "Mühasib", "Şirkət Sahibi"],
    specs: {
      dynamicColumns: true,
      exportFormats: ["Excel (.xlsx)", "PDF (Cədvəl / Müqavilə)", "Fayl Arxivi"],
      multiCurrency: true,
      realtimeAlerts: true,
    },
  },
  {
    id: "crm",
    code: "05-crm",
    name: "CRM & Sosial Media",
    shortName: "CRM",
    tagline: "VÖEN müştəri bazası, Satış Qıfı, Qiymət Təklifləri və Omnichannel Inbox",
    category: "Satış & Marketinq",
    defaultTab: "dashboard",
    summary:
      "Potensial və daimi yük sahiblərini idarə edin: VÖEN əsaslı korporativ kartlar, Kanban satış qıfı, sürətli daşıma qiymət təklifləri (Quotes), sosial media mesajları və SLA nəzarəti.",
    fullDescription:
      "CRM & Sosial Media servisi lojistika satış komandası üçün xüsusi hazırlanıb. Müştərilərin VÖEN, əlaqə şəxsləri, marşrut tarixçəsi və dövriyyəsi tək bazada saxlanır. Satış fürsətləri Kanban qıfında (Lead → Təklif → Danışıqlar → Bağlandı) izlənilir, 1 kliklə peşəkar daşıma qiymət təklifi hazırlanır və sosial kanallardan (Instagram, WhatsApp, Facebook, veb formalar) gələn bütün sorğular vahid Inbox-da cavablanır.",
    highlights: [
      "VÖEN və korporativ profil əsaslı Müştəri Bazası",
      "Kanban Satış Qıfı (Deals Pipeline) və konversiya analitikası",
      "Sürətli Daşıma Qiymət Təklifləri (Freight Quotes)",
      "Omnichannel Sosial Media Inbox, Kampaniyalar və SLA nəzarəti",
    ],
    modules: [
      {
        title: "CRM İcmal",
        tabId: "dashboard",
        description:
          "Aktiv fürsətlər, aylıq satış həcmi, konversiya faizi, menecer performansı və cavab gözləyən müraciətlər.",
      },
      {
        title: "Müştəri Bazası (VÖEN)",
        tabId: "accounts",
        badge: "B2B",
        description:
          "Şirkət rekvizitləri, VÖEN, kredit limiti, əsas əlaqə şəxsləri, üstünlük verilən marşrutlar və daşıma tarixçəsi.",
      },
      {
        title: "Satış Qıfı (Kanban)",
        tabId: "deals",
        badge: "Pipeline",
        description:
          "Potensial yük sifarişlərinin mərhələlər üzrə izlənməsi, proqnozlaşdırılan gəlir və qazanma ehtimalı.",
      },
      {
        title: "Qiymət Təklifləri (Quotes)",
        tabId: "quotes",
        description:
          "İstiqamət, yük növü, Incoterms və əlavə xidmətlər daxil olmaqla müştəriyə rəsmi qiymət təkliflərinin hazırlanması və təsdiq izlənməsi.",
      },
      {
        title: "Sosial Media Inbox",
        tabId: "inbox",
        badge: "Omnichannel",
        description:
          "Sosial şəbəkələrdən və veb səhifədən gələn müştəri mesajlarının vahid pəncərədə qəbulu, təyin edilməsi və cavablandırılması.",
      },
      {
        title: "Sosial Kampaniyalar",
        tabId: "campaigns",
        description:
          "Reklam kampaniyalarının büdcəsi, gələn müraciət (lead) sayı və satışa çevrilmə effektivliyinin ölçülməsi.",
      },
      {
        title: "Aktivliklər & SLA",
        tabId: "activities",
        description:
          "Zənglər, görüşlər, təqib tapşırıqları və müştəriyə ilk cavab müddəti (SLA) standartlarına nəzarət.",
      },
    ],
    benefits: [
      "Heç bir potensial müştəri sorğusu cavabsız qalmır — SLA xəbərdarlıqları satış sürətini artırır.",
      "Təsdiqlənən qiymət təklifləri sürətlə Lojistika sifarişinə və Maliyyə fakturasına çevrilir.",
      "Web Page servisindən gələn bütün landing page müraciətləri birbaşa satış axınına daxil olur.",
    ],
    integrations: ["webpage", "logistics", "finance", "email", "analytics"],
    targetRoles: ["Satış Meneceri", "Biznes İnkişaf Meneceri", "Marketinq / SMM", "Direktor"],
    specs: {
      dynamicColumns: true,
      exportFormats: ["Excel (.xlsx)", "PDF (Qiymət Təklifi)", "CSV"],
      multiCurrency: true,
      realtimeAlerts: true,
    },
  },
  {
    id: "legal",
    code: "06-legal",
    name: "Hüquq & Gömrük (DGK)",
    shortName: "Hüquq",
    tagline: "Müqavilələr, Sənəd Arxivi, Şablon Studiyası, Gömrük, CMR İddiaları və DOZVOL",
    category: "Hüquq & Uyğunluq",
    defaultTab: "dashboard",
    summary:
      "Lojistika hüququ və gömrük uyğunluğunu tək mərkəzdə toplayın: sənəd arxivi və elektron imza, müqavilə şablon studiyası, DGK gömrük əməliyyatları, CMR yük iddiaları, zərər aktları və DOZVOL icazələri.",
    fullDescription:
      "Hüquq & Gömrük servisi beynəlxalq yükdaşıma şirkətlərinin hüquqi risklərini minimuma endirmək üçün hazırlanıb. Kommersiya və daşıma müqavilələrinin yaradılması, şablon studiyasında saniyələr içində yeni sənədlərin generasiyası, elektron imza axını, Dövlət Gömrük Komitəsi (DGK) bəyannamələrinin izlənməsi, yük zədələnməsi zamanı Zərər Aktı və CMR iddia (claim) işlərinin aparılması, həmçinin ölkələr üzrə DOZVOL icazə blanklarının uçotu tam əhatə olunur.",
    highlights: [
      "Sənəd Arxivi, Elektron İmza və Şablon Studiyası",
      "Gömrük (DGK) bəyannamələri və sərhəd sənəd izləmə",
      "CMR Yük İddiaları (Claims) və Zərər Aktı & İmzalama",
      "Beynəlxalq DOZVOL / CEMT icazə blanklarının uçotu",
    ],
    modules: [
      {
        title: "Hüquq İcmal",
        tabId: "dashboard",
        description:
          "Aktiv müqavilələr, müddəti bitən icazələr (DOZVOL), açıq CMR iddiaları, gömrükdə olan yüklər və imza gözləyən sənədlər.",
      },
      {
        title: "Sənəd Arxivi & E-İmza",
        tabId: "documents",
        badge: "Arxiv",
        description:
          "Bütün hüquqi sənədlərin versiya nəzarəti ilə saxlanması, status izlənməsi və elektron imza prosesinin idarəedilməsi.",
      },
      {
        title: "Şablon Studiyası",
        tabId: "templates",
        badge: "Avtomatik",
        description:
          "Daşıma müqaviləsi, ekspeditor razılaşması, etibarnamə və akt şablonları üzrə dəyişənlərlə avtomatik sənəd hazırlanması.",
      },
      {
        title: "Gömrük (DGK)",
        tabId: "customs",
        badge: "DGK",
        description:
          "İdxal, ixrac və tranzit bəyannamələri, HS kodlar, broker təyinatı, gömrük rüsumları və rəsmiləşdirmə statusları.",
      },
      {
        title: "Müqavilələr (Şablon Studiyası ilə)",
        tabId: "contracts",
        badge: "Bütün Müqavilələr",
        description:
          "Şirkətin bütün kommersiya, daşıyıcı, əmək (HR) və şablondan yaradılan müqavilələrinin vahid reyestri, müddət xəbərdarlıqları və inteqrasiya olunmuş Şablon Studiyası.",
      },
      {
        title: "Yük İddiaları (CMR / Claims)",
        tabId: "claims",
        description:
          "Gecikmə, çatışmazlıq və ya zədələnmə hallarında CMR konvensiyasına uyğun iddia işləri, sığorta müraciətləri və məbləğ təqibi.",
      },
      {
        title: "Zərər Aktı & İmza",
        tabId: "damage_signing",
        description:
          "Yükün zədələnməsi zamanı foto/sənəd sübutları ilə rəsmi Zərər Aktının tərtibi və tərəflərin imzalanma axını.",
      },
      {
        title: "DOZVOL & Beynəlxalq İcazələr",
        tabId: "permits",
        badge: "İcazələr",
        description:
          "Ölkələr üzrə ikitərəfli, tranzit və üçüncü ölkə DOZVOL blanklarının qalığı, reysə verilməsi və istifadə hesabatı.",
      },
    ],
    benefits: [
      "Müqavilə və aktların hazırlanma müddəti saatlardan dəqiqələrə enir.",
      "DOZVOL və icazə çatışmazlığı səbəbindən reyslərin dayanması riski aradan qalxır.",
      "CMR iddiaları və zərər aktları sistemli sübut bazası ilə aparıldığından şirkətin hüquqi mövqeyi güclənir.",
    ],
    integrations: ["logistics", "road", "finance", "crm", "admin"],
    targetRoles: ["Hüquqşünas", "Gömrük Brokeri", "Komplayens Meneceri", "Direktor"],
    specs: {
      dynamicColumns: true,
      exportFormats: ["PDF (Müqavilə / Akt)", "DOCX / Şablon", "Excel (.xlsx)"],
      realtimeAlerts: true,
    },
  },
  {
    id: "analytics",
    code: "07-analytics",
    name: "Statistika & Analitika (BI)",
    shortName: "Statistika",
    sellable: true,
    mandatoryForOwner: true,
    tagline: "Fərdiləşdirilən BI paneli, interaktiv qrafiklər və seçimli Excel/PDF ixracı",
    category: "Analitika",
    defaultTab: "dashboard",
    summary:
      "Bütün ERP servislərindən gələn dataları vahid BI ekranında analiz edin, hansı qrafik və cədvəllərin görünəcəyini özünüz seçin və istədiyiniz sütunları seçərək Excel/PDF hesabatlar çıxarın.",
    fullDescription:
      "Statistika & Analitika servisi rəhbərlik üçün biznes zəkası (Business Intelligence) mərkəzidir. Lojistika, Maliyyə, HR, CRM, Hüquq və Tapşırıqlar servislərinin bütün göstəriciləri bir ekranda vizuallaşdırılır. İstifadəçi əsas ekranın quruluşunu fərdiləşdirə (hansı kartların, qrafiklərin və cədvəllərin görünməsini dəyişə), Bütün Datalar bölməsində dərin filtrasiya apara və İxrac Studiyasında yalnız lazım olan məlumat bloklarını seçərək peşəkar Excel və PDF hesabatlar yarada bilər.",
    highlights: [
      "İstifadəçinin fərdiləşdirə bildiyi Əsas Ekran (Widget & Cədvəl seçimi)",
      "Bütün servisləri birləşdirən interaktiv qrafiklər və KPI-lar",
      "Seçimli Excel (.xlsx) və PDF İxrac Studiyası",
      "Bütün Datalar üzrə vahid Data Explorer və filtrasiya",
    ],
    modules: [
      {
        title: "Əsas Ekran (Fərdiləşdirilən BI)",
        tabId: "dashboard",
        badge: "Özəlləşdirilən",
        description:
          "Hazır şablonla başlayan, lakin istifadəçinin istədiyi qrafik, KPI kartı və cədvəlləri açıb-bağlayaraq özünə uyğunlaşdıra bildiyi analitika paneli.",
      },
      {
        title: "Excel & PDF İxrac Studiyası",
        tabId: "export",
        badge: "Excel / PDF",
        description:
          "İxrac ediləcək servisləri, tarix aralığını və konkret məlumat sahələrini seçərək tək kliklə formatlanmış Excel və ya PDF hesabat generasiyası.",
      },
      {
        title: "Bütün Datalar (Data Explorer)",
        tabId: "explorer",
        description:
          "Bütün əməliyyat cədvəllərində axtarış, çoxparametrli filtrasiya, müqayisəli baxış və dinamik sütun dəstəyi.",
      },
    ],
    benefits: [
      "Rəhbərlik həftəlik/aylıq hesabatların əllə yığılmasını gözləmədən real vaxt qərarları verir.",
      "Hər istifadəçi yalnız özünə vacib olan qrafik və cədvəlləri əsas ekranda saxlaya bilir.",
      "İdarə heyəti və ya investorlar üçün seçimli PDF/Excel təqdimat hesabatları saniyələr içində hazır olur.",
    ],
    integrations: ["logistics", "finance", "hr", "crm", "legal", "tasks", "road"],
    targetRoles: ["Şirkət Sahibi", "Direktor (CEO)", "Maliyyə Direktoru", "Analitik"],
    specs: {
      dynamicColumns: true,
      exportFormats: ["Excel (.xlsx)", "PDF", "CSV", "JSON"],
      multiCurrency: true,
    },
  },
  {
    id: "webpage",
    code: "10-webpage",
    name: "Web Page (Landing Studio)",
    shortName: "Web Page",
    tagline: "Dashboard, vizual şablonlar, özəl blok studiyası və Şəkil/Figma-dan avtomatik sayt",
    category: "Satış & Marketinq",
    defaultTab: "dashboard",
    summary:
      "Hazır vizual şablonlarla, sıfırdan özəl blok dizayn studiyası ilə və ya sadəcə dizayn şəkli / Figma linki yükləyərək dəqiqələr içində Landing Page yaradın və vahid Dashboard-dan idarə edin.",
    fullDescription:
      "Web Page servisi proqramçıya ehtiyac olmadan şirkətlərin öz korporativ Landing Page-lərini hazırlaması və idarə etməsi üçün qurulub. Dashboard bölməsi hazır saytın canlı admin paneli kimi (baxışlar, konversiya, SEO, bölmə görünüşü və son müraciətlər) işləyir. Vizual şablon qalereyasında bütün şablonların real görünüşü əvvəlcədən göstərilir; Dizayn Studiyasında sıfırdan boş kətanla işləmək və özəl bloklar yaratmaq mümkündür; Şəkil / Figma bölməsi isə yüklənən maket və ya Figma linkindən saytı avtomatik hazırlayır.",
    highlights: [
      "Landing Page Admin Paneli (Dashboard: baxış, konversiya, SEO, canlı idarəetmə)",
      "Real canlı vizual önizləməli Şablon Qalereyası + Tam Boş Kətan",
      "Özəl Blok Studiyası (layout, rəng, şəkil yükləmə, kartlar, HTML/CSS)",
      "Şəkil və ya Figma linkindən avtomatik Landing Page generasiyası",
    ],
    modules: [
      {
        title: "Dashboard (Landing Page Admin Paneli)",
        tabId: "dashboard",
        badge: "Admin Panel",
        description:
          "Canlı baxışlar, müraciət konversiyası, SEO/slug ayarları, bölmələrin 1 kliklə gizlədib-göstərilməsi; sayt yoxdursa sürətli yaratma yönləndirməsi.",
      },
      {
        title: "Şablonlar & Səhifələrim (Vizual Önizləmə)",
        tabId: "sites",
        badge: "Vizual Qalereya",
        description:
          "Bütün şablonların canlı vizual miniatür və tam ekran önizləməsi, rəng palitrası göstəricisi və sıfırdan boş kətan seçimi.",
      },
      {
        title: "Dizayn Studiyası (Hazır + Özəl Bloklar)",
        tabId: "builder",
        badge: "WYSIWYG",
        description:
          "3 sütunlu vizual redaktor: Qatlar, Tema/Font, canlı kətan üzərindən idarəetmə, kompüterdən şəkil yükləmə və sıfırdan Özəl Blok (HTML/CSS daxil) dizayneri.",
      },
      {
        title: "Şəkil / Figma → Avtomatik Sayt",
        tabId: "ai_import",
        badge: "Avtomatik",
        description:
          "Dizayn şəkli (PNG/JPG/WEBP) və ya Figma linki əsasında rəng palitrası və bölmələri avtomatik çıxarıb redaktəyə hazır Landing Page yaradır.",
      },
      {
        title: "Gələn Müraciətlər (Leads)",
        tabId: "leads",
        badge: "CRM Hazır",
        description:
          "Dərc olunmuş landing page-lərdən gələn bütün yük sorğularının və əlaqə müraciətlərinin siyahısı və status idarəetməsi.",
      },
    ],
    benefits: [
      "Xarici sayt hazırlanmasına vaxt və büdcə sərf etmədən dəqiqələr içində onlayn mövcudluq qazanırsınız.",
      "Yeni marşrut və ya kampaniyalar üçün istənilən sayda ayrıca landing page yaradıb paylaşmaq olur.",
      "Veb səhifədən gələn hər müraciət itmədən birbaşa ERP daxilində qeydə alınır.",
    ],
    integrations: ["crm", "email", "logistics", "analytics"],
    targetRoles: ["Marketinq Meneceri", "Satış Meneceri", "Şirkət Sahibi"],
    specs: {
      dynamicColumns: false,
      exportFormats: ["Canlı Veb Link (/sites/[slug])", "Lead CSV/Excel"],
      realtimeAlerts: true,
    },
  },
  {
    id: "documents",
    code: "12-documents",
    name: "UYOL Drive (Sənədlər & Fayllar)",
    shortName: "UYOL Drive",
    sellable: false,
    tagline: "Google Drive üslublu mərkəzi sənəd saxlancı: qovluqlar, daxildə oxuma/redaktə və zibil qutusu",
    category: "Əməliyyat",
    defaultTab: "vault",
    summary:
      "Hüquqdan ayrı müstəqil sənəd servisi: şirkətdə icazəsi olan hər əməkdaş qovluqlar yarada, PDF/Word/Excel/şəkil/mətn fayllarını endirmədən daxildə açıb oxuya və redaktə edə bilər.",
    fullDescription:
      "UYOL Drive (12-documents) şirkətin bütün sənədləri, şəkilləri, PDF-ləri, Word/Excel faylları və Telegram sürücü faylları üçün Google Drive üslubunda ayrıca mikroservisdir. 10 incə RBAC icazəsi (görmək, oxumaq, yükləmək, dəyişmək, kompüterə endirmək, silmək, qovluq idarəsi, cədvələ bağlamaq, paylaşmaq, zibil qutusundan bərpa) ilə tam təhlükəsizdir.",
    highlights: [
      "Faylları endirmədən birbaşa daxildə açmaq (PDF, Şəkil, Word .docx, Excel .xlsx, CSV, Mətn, Səs, Video)",
      "Qovluqlar, Ulduzlu sənədlər, Daxildə yeni sənəd yazma, Versiyalama (v1→v2) və Zibil Qutusu",
      "10 incə icazə: məsələn, əməkdaş sənədi daxildə oxuya bilsin, amma kompüterə endirə bilməsin",
      "Telegram Sürücü Çatı və bütün 13 ERP cədvəli ilə daimi link inteqrasiyası",
    ],
    modules: [
      {
        title: "Mərkəzi Sənədlər Bazası",
        tabId: "vault",
        badge: "Məcburi",
        description:
          "Şirkətə aid bütün sənədlərin yüklənməsi, önizlənməsi, daimi linkinin kopyalanması və kateqoriyalar üzrə filtrasiyası.",
      },
      {
        title: "Cədvəl Link Bağlantıları",
        tabId: "links",
        badge: "DB Link",
        description:
          "Hər hansı sənədi Reyslər, Avtopark, TIR Carnet, Xərclər, Fakturalar, Gömrük və digər DB cədvəl sətirlərinə daimi link kimi bağlamaq.",
      },
    ],
    benefits: [
      "Verilənlər bazası böyük binar fayllarla ağırlaşmır — cədvəllərdə yalnız sürətli və təhlükəsiz linklər saxlanır.",
      "Sürücülərin göndərdiyi heç bir CMR və ya qəbz çat içində itmir.",
      "Hər yükləmə, baxış və silmə əməliyyatı silinməz audit jurnalına yazılır.",
    ],
    integrations: ["telegram", "road", "logistics", "finance", "legal", "hr"],
    targetRoles: ["Bütün Əməkdaşlar", "Dispetçer", "Mühasib", "Hüquqşünas"],
    specs: {
      dynamicColumns: false,
      exportFormats: ["Orijinal Fayl (PDF/JPG/PNG/OGG/DOCX)", "Daimi Secure Link"],
      realtimeAlerts: false,
    },
  },
  {
    id: "telegram",
    code: "13-telegram",
    name: "Telegram Sürücü Çatı",
    shortName: "Telegram Çat",
    sellable: true,
    tagline: "Ortaq UYOL Telegram botu ilə sürücülərlə canlı yazışma, səsli mesaj və sənəd axını",
    category: "Kommunikasiya",
    defaultTab: "drivers",
    summary:
      "Sürücülərə 7 günlük bir dəfəlik dəvət linki göndərərək telefon təsdiqi ilə ERP çatına qoşun; mətn, səsli mesaj, foto və sənəd mübadiləsi aparın, istənilən mesajı əməkdaşlara yönləndirin.",
    fullDescription:
      "Telegram Sürücü Çatı (13-telegram) ümumi UYOL Telegram botunu çoxşirkətli (multi-tenant) şəkildə ERP-nin daxili Komanda Çatı ilə birləşdirir. Dispetçer sürücü üçün 1 kliklə 7 günlük dəvət linki yaradır, sürücü telefonunu təsdiqləyib bağlandıqdan sonra bütün yazışmalar və səsli mesajlar birbaşa ERP-dən aparılır. Sürücünün atdığı sənədlər avtomatik Sənədlər Bazasına (12-documents) düşür və 1 kliklə istənilən ERP cədvəlinə link kimi bağlanır və ya lazımi əməkdaşa yönləndirilir.",
    highlights: [
      "Ortaq UYOL Telegram Botu — hər şirkət üçün tam təcrid olunmuş sürücü bazası",
      "İkitərəfli mətn, fayl, foto və canlı Səsli Mesaj (mikrofon → Telegram Voice)",
      "İstənilən sürücü mesajını 1 kliklə ERP əməkdaşına və ya Komanda qrupuna yönləndirmək",
      "Gələn sənədlərin avtomatik Sənədlər Bazasına yazılması və DB cədvəlinə linklənməsi",
    ],
    modules: [
      {
        title: "Sürücü Qoşma & Dəvət Linki",
        tabId: "drivers",
        badge: "Təhlükəsiz",
        description:
          "Hər sürücü üçün 7 günlük kriptoqrafik dəvət linki, telefon nömrəsi təsdiqi və işdən çıxdıqda 1 kliklə bot əlaqəsini kəsmək.",
      },
      {
        title: "Canlı Çat & Səsli Mesajlar",
        tabId: "chat",
        badge: "Voice + Media",
        description:
          "Komanda Çatı daxilində ayrı «Sürücülər (Telegram)» pəncərəsi, brauzerdən birbaşa səs yazma, inline audio pleyer və sənəd paylaşımı.",
      },
      {
        title: "Yönləndirmə & Cədvələ Bağlama",
        tabId: "forward",
        badge: "ERP İnteqrasiya",
        description:
          "Sürücüdən gələn qəbz/CMR/mesajı mühasibə, hüquqşünasa və ya qrupa yönləndirmək, eyni zamanda Reyslər/Xərclər/TIR cədvəlinə link kimi əlavə etmək.",
      },
    ],
    benefits: [
      "Sürücülər əlavə tətbiq yükləmədən gündəlik istifadə etdikləri Telegram üzərindən şirkətlə əlaqə saxlayır.",
      "Dispetçer telefon dəyişdikdə belə bütün sürücü yazışma tarixçəsi və sənədlər şirkətin ERP bazasında qalır.",
      "Səsli mesaj dəstəyi yolda olan sürücülərlə sürətli və təhlükəsiz ünsiyyət yaradır.",
    ],
    integrations: ["documents", "tasks", "road", "logistics", "finance"],
    targetRoles: ["Dispetçer", "Lojistika Meneceri", "Əməliyyat Direktoru", "Mühasib"],
    specs: {
      dynamicColumns: false,
      exportFormats: ["Sənədlər Bazası Linki", "ERP Çat Yönləndirməsi"],
      realtimeAlerts: true,
      externalSync: "Telegram Bot API (Webhook)",
    },
  },
  {
    id: "tracking",
    code: "14-tracking",
    name: "Müştəri Yük İzləmə (track.uyol.app)",
    shortName: "Yük İzləmə",
    sellable: true,
    tagline: "Yük sahibləri üçün şifrəsiz, maksimum sadə canlı yük izləmə saytı",
    category: "Əməliyyat",
    defaultTab: "cargos",
    summary:
      "Müştərilərinizə 1 kliklə qısa izləmə linki (track.uyol.app/UY-...) göndərin: qeydiyyatsız, 5 addımlı aydın vizual xətt üzərində yükün harada olduğunu, çatma tarixini və dəstək əlaqəsini görsünlər.",
    fullDescription:
      "Müştəri Yük İzləmə (14-tracking) lojistika şirkətlərinin müştərilərinin (yük sahiblərinin) telefon açmadan yükün vəziyyətini anında görməsi üçün hazırlanmış müstəqil mikroservisdir. Road reyslərindən 1 kliklə izləmə kodu yaradılır; daxili qiymətlər, xərclər və mənfəət heç vaxt müştəriyə göstərilmir.",
    highlights: [
      "Ayrıca ictimai yük izləmə saytı: https://track.uyol.app (AZ / EN / RU)",
      "İlk dəfə girən hər kəsin 3 saniyədə başa düşəcəyi 5 mərhələli vizual gedişat",
      "Road reyslərindən 1 kliklə sinxronizasiya + WhatsApp paylaşım linki",
      "Şirkətin öz WhatsApp, Telefon və E-poçt dəstək kartı",
    ],
    modules: [
      {
        title: "İzləmə Kodları & Road Sinxronu",
        tabId: "cargos",
        badge: "track.uyol.app",
        description:
          "Road reyslərindən avtomatik və ya əllə qısa izləmə kodları yaratmaq, cari yeri/mərhələni yeniləmək və WhatsApp-la müştəriyə göndərmək.",
      },
      {
        title: "Müştəri Dəstək Kartı",
        tabId: "settings",
        description:
          "İzləmə səhifəsində müştərinin 1 kliklə əlaqə saxlaması üçün şirkətin WhatsApp, telefon və iş saatlarının tənzimlənməsi.",
      },
    ],
    benefits: [
      "«Yüküm haradadır?» zənglərini kəskin azaldır və müştəri etibarını artırır.",
      "Müştəri heç bir qeydiyyat və ya proqram yükləmədən birbaşa WhatsApp linkindən baxır.",
      "Daxili kommersiya və maliyyə məlumatları 100% gizli qalır.",
    ],
    integrations: ["road", "logistics", "crm"],
    targetRoles: ["Dispetçer", "Lojistika Meneceri", "Müştəri Xidmətləri", "Şirkət Sahibi"],
    specs: {
      dynamicColumns: false,
      exportFormats: ["Canlı İzləmə Linki (track.uyol.app/KOD)", "WhatsApp Paylaşımı"],
      realtimeAlerts: true,
    },
  },
  {
    id: "studio",
    code: "15-studio",
    name: "Modul Studiyası (No-Code Builder)",
    shortName: "Modul Studiyası",
    sellable: true,
    tagline: "Kod yazmadan 5 addımda şirkətinizə özəl ERP bölmələri, cədvəllər və iş axınları qurun",
    category: "İdarəetmə & Təhlükəsizlik",
    defaultTab: "modules",
    summary:
      "Öz biznes proseslərinizə uyğun yeni ERP bölmələri yaradın: sıfırdan və ya Excel yükləyərək cədvəl qurun, iş tapşırıqları və qrafiklər əlavə edin, hansı rolların görəcəyini təyin edin — yaratdığınız bölmə dərhal sol menyuda açılsın.",
    fullDescription:
      "Modul Studiyası (15-studio) proqramçıya ehtiyac olmadan şirkətlərin öz ehtiyaclarına uyğun yeni ERP bölmələri və cədvəllər yaratması üçün 5 mərhələli sihirbaz (wizard) təqdim edir. Hazır biznes şablonlarından başlamaq, Excel (.xlsx/.csv) faylı yükləyib saniyələr içində işlək cədvəl və bölmə yaratmaq, status əsaslı İş Tapşırıqları və canlı statistika qrafikləri qurmaq, rol icazələrini (Sahibkar & Admin məcburi açıq qalmaqla) tənzimləmək mümkündür.",
    highlights: [
      "5 mərhələli sadə sihirbaz: Ad/İkon → Cədvəl & Excel → İş Tapşırıqları & Qrafik → Rollar → Dərc Et",
      "Excel (.xlsx / .csv) faylından canlı önizləmə ilə yeni bölmə və ya cədvəl yaratmaq",
      "Yaradılan hər bölmə avtomatik sol Naviqasiya Menuda görünür və 2-hissəli ERP kimi işləyir",
      "Rol əsaslı incə icazələr (Baxış / Yaratma / Redaktə / Silmə / İxrac) — Sahibkar & Admin məcburi",
    ],
    modules: [
      {
        title: "5 Mərhələli Bölmə Sihirbazı",
        tabId: "modules",
        badge: "No-Code",
        description:
          "İkon, rəng, sol menyu qrupu, 1..N cədvəl, iş tapşırıqları və statistika qrafiklərini addım-addım qurub dərhal dərc etmək.",
      },
      {
        title: "Excel → Yeni Cədvəl & Kütləvi İdxal",
        tabId: "modules",
        badge: "Excel / CSV",
        description:
          "Mövcud Excel fayllarınızı avtomatik sütun tipləri (mətn, rəqəm, tarix, seçim) ilə canlı cədvələ və ya tam bölməyə çevirmək.",
      },
      {
        title: "Hazır Biznes Şablonları",
        tabId: "templates",
        badge: "5 Şablon",
        description:
          "Avto Təmir, Ofis/Anbar İnventarı, Satınalma, Yanacaq Kartları və Partnyor Tarifləri üçün 1 kliklik hazır şablonlar.",
      },
      {
        title: "Rol İcazə Matrisi & İxrac Mərkəzi",
        tabId: "modules",
        badge: "RBAC + Export",
        description:
          "Yaradılan bölmələri yalnız seçilmiş rollara açmaq (Sahibkar & Admin həmişə açıq) və Excel/CSV/PDF/Word/JSON ixracı.",
      },
    ],
    benefits: [
      "Şirkətə xüsusi proseslər (təmir, inventar, satınalma, yanacaq kartları və s.) üçün əlavə proqram yazdırmağa ehtiyac qalmır.",
      "Excel cədvəllərində pərakəndə saxlanan datalar saniyələr içində təhlükəsiz, audit loqlu ERP bölməsinə köçürülür.",
      "Hər yaradılan bölmə avtomatik axtarış, sütun filtrləri, detal/redaktə pop-up-ları və qrafiklər qazanır.",
    ],
    integrations: ["admin", "logistics", "finance", "hr", "crm", "legal", "analytics"],
    targetRoles: ["Şirkət Sahibi", "Şirkət Admini", "Əməliyyat Direktoru", "Şöbə Rəhbəri"],
    specs: {
      dynamicColumns: true,
      exportFormats: ["Excel (.xlsx)", "CSV", "PDF", "Word (.doc)", "JSON"],
      realtimeAlerts: false,
    },
  },
];

export const MARKETPLACE_SERVICES_CATALOG: ErpServiceCatalogItem[] = ERP_SERVICES_CATALOG.filter(
  (s) => s.sellable !== false
);

export const MARKETPLACE_CATEGORIES: ServiceCategory[] = SERVICE_CATEGORIES.filter((cat) =>
  MARKETPLACE_SERVICES_CATALOG.some((s) => s.category === cat)
);

export function getServiceCatalogItem(serviceId: string | null | undefined): ErpServiceCatalogItem | undefined {
  if (!serviceId) return undefined;
  return ERP_SERVICES_CATALOG.find((s) => s.id === serviceId);
}
