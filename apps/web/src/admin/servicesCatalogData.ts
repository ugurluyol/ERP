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
      "Admin servisi U YOL ERP platformasının idarəetmə və təhlükəsizlik özəyidir. Şirkət sahibi və səlahiyyətli idarəçilər burada əməkdaşlar üçün hesab yarada, vəzifəyə uyğun servis icazələri təyin edə, iki mərhələli doğrulamanı (2FA/MFA) aktivləşdirə, şifrə yeniləmə müraciətlərini təsdiqləyə və bütün ERP servislərində baş verən dəyişiklikləri silinməz audit loqları vasitəsilə izləyə bilərlər.",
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
          "U YOL ERP ekosistemindəki bütün 11 servisin imkanları, alt modulları, inteqrasiyaları və şirkətin aktiv 1 aylıq lisenziya statusları haqqında ətraflı məlumat mərkəzi.",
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
    name: "Lojistika & Daşımalar",
    shortName: "Lojistika",
    tagline: "Ucdan-uca TMS, Anbar (WMS), TIR Carnet və Deadline idarəetməsi",
    category: "Əməliyyat",
    defaultTab: "overview",
    summary:
      "Beynəlxalq və daxili yükdaşımaları, avtoparkı, TIR Carnet sənədlərini, anbar əməliyyatlarını, yük birləşdirməni (FTL/LTL) və gecikmə cərimələrini (deadline) canlı xəritə üzərində idarə edin.",
    fullDescription:
      "Lojistika servisi daşıma şirkətlərinin gündəlik əməliyyatlarını tam əhatə edən əsas TMS və WMS sistemidir. Hər sifariş üçün marşrut, yükləmə/boşaltma deadline-ları, günlük gecikmə tarifi, müştəri üçün canlı izləmə linki (/track/[code]) və müştəri portalı (/portal) avtomatik formalaşır. Yük birləşdirmə (consolidation), anbar qalıqları, daşıyıcı tarifləri və TIR Carnet uçotu vahid axında işləyir.",
    highlights: [
      "Canlı xəritə, Deadline monitorinqi və gecikmə tarifi",
      "Müştəri üçün birbaşa izləmə linki (/track) və Portal",
      "TIR Carnet, Avtopark (TIR), Yük Birləşdirmə və Anbar (WMS)",
      "Daşıyıcı tarif bazası və əlavə xərclərin uçotu",
    ],
    modules: [
      {
        title: "İcmal & Deadline Monitorinqi",
        tabId: "overview",
        badge: "Canlı Xəritə",
        description:
          "Aktiv daşımaların interaktiv dünya xəritəsində izlənməsi, yaxınlaşan və gecikən deadline xəbərdarlıqları, gündəlik əməliyyat KPI-ları və canlı məzənnə paneli.",
      },
      {
        title: "Daşımalar & Sifarişlər",
        tabId: "shipments",
        badge: "TMS",
        description:
          "FTL/LTL sifarişlərinin yaradılması, mərhələ statusları, yükləmə/boşaltma tarixləri, gecikmə ödənişinin avtomatik hesablanması və müştəri izləmə kodu.",
      },
      {
        title: "Əlavə Xərclər",
        tabId: "expenses",
        description:
          "Boşdayanma (demurrage/detention), sərhəd keçid, eskort, terminal və digər gözlənilməz daşıma xərclərinin çoxvalyutalı qeydiyyatı.",
      },
      {
        title: "Nəqliyyat Vasitələri (TIR)",
        tabId: "vehicles",
        description:
          "Şəxsi və muzdlu qoşqu/dartıcıların texniki göstəriciləri, dövlət qeydiyyat nişanları, yükgötürmə tutumu, cari statusu və texniki baxış nəzarəti.",
      },
      {
        title: "TIR Carnet Uçotu",
        tabId: "tir",
        badge: "Beynəlxalq",
        description:
          "Beynəlxalq gömrük tranzit kitabçalarının (TIR Carnet) seriya nömrələri, vərəq sayı, verilmə/bitmə tarixləri, reysə təhkim olunması və qaytarılma nəzarəti.",
      },
      {
        title: "Yük Birləşdirmə & Dispetçer",
        tabId: "consolidation",
        description:
          "Qismən yüklərin (LTL/groupage) eyni istiqamət üzrə bir nəqliyyat vasitəsində optimal birləşdirilməsi və dispetçer bölgüsü.",
      },
      {
        title: "Anbar İdarəetməsi (WMS)",
        tabId: "wms",
        badge: "WMS",
        description:
          "Anbara qəbul, saxlama zonaları, palet/çəki uçotu, yükləmə hazırlığı və terminal saxlama müddətlərinin izlənməsi.",
      },
      {
        title: "Daşıyıcı Tarifləri",
        tabId: "rates",
        description:
          "İstiqamətlər və nəqliyyat növləri üzrə tərəfdaş daşıyıcıların müqayisəli qiymət cədvəli və sürətli qiymət seçimi.",
      },
    ],
    benefits: [
      "Deadline və boşdayanma nəzarəti sayəsində gecikmələrdən yaranan maliyyə itkiləri vaxtında kompensasiya edilir.",
      "Müştərilər zəng etmədən izləmə linki ilə yükün statusunu real vaxtda görə bilirlər.",
      "Daşıma məlumatları birbaşa Maliyyə (Reys P&L) və Hüquq (Gömrük/CMR) servislərinə ötürülür.",
      "Hər cədvələ şirkətin öz işinə uyğun dinamik sütunlar (fayl daxil olmaqla) əlavə etmək mümkündür.",
    ],
    integrations: ["road", "finance", "hr", "legal", "crm", "analytics"],
    targetRoles: ["Dispetçer", "Lojistika Meneceri", "Əməliyyat Direktoru", "Anbar Müdiri"],
    specs: {
      dynamicColumns: true,
      exportFormats: ["Excel (.xlsx)", "PDF", "Müştəri İzləmə Linki"],
      multiCurrency: true,
      realtimeAlerts: true,
    },
  },
  {
    id: "road",
    code: "09-road",
    name: "Road (Situasiya Əsaslı Reys)",
    shortName: "Road",
    tagline: "Situasiya yönümlü sürətli reys planlaması, TIR və avtopark nəzarəti",
    category: "Əməliyyat",
    defaultTab: "home",
    summary:
      "Klassik cədvəllərdən fərqli olaraq cari vəziyyətə (situasiyaya) fokuslanan operativ reys idarəetməsi: addım-addım yeni reys ustası, aktiv reyslər, TIR Carnet, avtopark və soraqçalar.",
    fullDescription:
      "Road servisi dispetçerlərin sürətli qərar qəbul etməsi üçün situasiya əsaslı məntiqlə qurulmuşdur. Ana ekranda dərhal diqqət tələb edən reyslər və vəziyyətlər önə çıxarılır, Yeni Reys Ustası (Wizard) ilə marşrut, nəqliyyat, sürücü və sənədlər bir neçə addımda tam yığılır. Avtopark, TIR Carnet və soraqçalar tək axında idarə olunur.",
    highlights: [
      "Situasiya əsaslı operativ Ana Səhifə",
      "Addım-addım Yeni Reys yaratma ustası (Wizard)",
      "Reyslər, TIR Carnet və Avtoparkın vahid izlənməsi",
      "Çevik marşrut, gömrük və avtopark soraqçaları",
    ],
    modules: [
      {
        title: "Situasiya Ana Səhifəsi",
        tabId: "home",
        badge: "Situasiya",
        description:
          "Cari anda yolda olan, gecikmə riski daşıyan, yükləmə/boşaltma gözləyən və sənəd çatışmazlığı olan reyslərin prioritetli görünüşü.",
      },
      {
        title: "Yeni Reys Ustası (Wizard)",
        tabId: "yeni",
        badge: "Sürətli",
        description:
          "Sifarişçi, marşrut nöqtələri, dartıcı/qoşqu, sürücü, yük parametrləri və daşıma şərtlərini mərhələli yoxlama ilə yaratmaq.",
      },
      {
        title: "Reyslər Reyestri",
        tabId: "reysler",
        description:
          "Bütün aktiv, planlanan və tamamlanmış reyslərin status filtrləri, yol mərhələləri və ətraflı reys kartı.",
      },
      {
        title: "TIR Carnet İzləmə",
        tabId: "tir",
        description:
          "Reysə bağlanan TIR Carnet kitabçalarının statusu, sərhəd keçid qeydləri və etibarlılıq nəzarəti.",
      },
      {
        title: "Avtopark Vəziyyəti",
        tabId: "avtopark",
        description:
          "Boş, reysdə və təmirdə olan nəqliyyat vasitələrinin anlıq görünüşü və sürətli təyinatı.",
      },
      {
        title: "Soraqçalar",
        tabId: "soraqca",
        description:
          "Marşrut, ölkə, gömrük məntəqəsi, yük növləri və nəqliyyat soraqçalarının mərkəzi idarəetməsi.",
      },
    ],
    benefits: [
      "Dispetçer kritik situasiyaları uzun cədvəllərdə axtarmadan bir baxışda görür.",
      "Addım-addım reys ustası məlumat buraxılmasının və səhv təyinatların qarşısını alır.",
      "Yalnız oxuma (read-only) icazəsi olan əməkdaşlar reysləri təhlükəsiz şəkildə izləyə bilir.",
    ],
    integrations: ["logistics", "finance", "hr", "legal"],
    targetRoles: ["Dispetçer", "Reys Koordinatoru", "Avtopark Meneceri"],
    specs: {
      dynamicColumns: true,
      exportFormats: ["Excel (.xlsx)", "PDF"],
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
    id: "maru",
    code: "11-maru",
    name: "Maru (Tam Reys Platforması)",
    shortName: "Maru",
    tagline: "Sifarişdən reysin bağlanmasına qədər 9 mərhələli vahid daşıma və uçot platforması",
    category: "Əməliyyat",
    defaultTab: "home",
    summary:
      "Bütün daşıma əməliyyatlarını vahid 9 mərhələli timeline üzrə idarə edən tam reys platforması: çox maşınlı/çox müştərili reyslər, sənədlər, xərclər, invoice reyestri, bəyannamələr, müqavilələr, TIR Carnet, maaş, avtopark, mesajlar və audit.",
    fullDescription:
      "Maru servisi beynəlxalq və daxili yükdaşıma şirkətlərinin bütün reys dövriyyəsini 9 ardıcıl mərhələ (Sifariş → Maşın → Qiymət → Sənədləşmə → Yükləndi → Yolda → Boşaldı → Ödəniş → Bağlandı) boyunca ucdan-uca idarə edir. Çox maşınlı sifarişlər, qruppaj nöqtələri, odometr və boş gediş hesabı, bank CSV çıxarışının avtomatik uzlaşdırılması, CMR nöqtə şəkilləri, TIR Carnet, sürücü avansları və aylıq maaş cədvəli tək pəncərədə və PostgreSQL ortaq bazasında işləyir.",
    highlights: [
      "9 mərhələli interaktiv Reys Timeline & Sual-Cavab Yeni Reys Ustası",
      "Çox maşınlı (multi-truck), qruppaj və çox müştərili daşımalar",
      "Xərclər, Nəticələr, Invoice Reyestri, Bank CSV çıxarışı və Maaş",
      "Bəyannamələr, Müqavilələr, TIR Carnet, Avtopark, Mesajlar və Audit",
    ],
    modules: [
      {
        title: "Ana Səhifə & Yeni Reys Sihirbazı",
        tabId: "home",
        badge: "9 Mərhələ",
        description:
          "Sürətli sual-cavab ustası ilə yeni reys yaratma, aktiv reys xəbərdarlıqları, sənəd və ödəniş prioritetləri.",
      },
      {
        title: "Reyslər, Nəticələr & Xərclər",
        tabId: "reysler",
        description:
          "Bütün aktiv və bağlanmış reyslərin xətti izlənməsi, gündəlik xərc planı, faktiki mənfəət-zərər və Excel/CSV ixracı.",
      },
      {
        title: "Invoice Reyestri, Bəyannamələr & Müqavilələr",
        tabId: "reyestr",
        description:
          "Avtomatik invoice və akt generasiyası, bank çıxarışı (CSV) uzlaşdırılması, gömrük bəyannamələri və müqavilə reyestri.",
      },
      {
        title: "TIR Carnet, Maaş, Avtopark & Soraqçalar",
        tabId: "avtopark",
        description:
          "TIR kitabçaları, aylıq əməkhaqqı və sürücü reys haqqı, öz/ortaq/kənar maşın sənədləri, odometr yürüşü və audit jurnalı.",
      },
    ],
    benefits: [
      "Məlumatlar PostgreSQL ortaq bazasında saxlandığından bütün komanda eyni canlı reys vəziyyətini görür.",
      "Geri al (Ctrl+Z, 30 addım) və tam audit tarixçəsi əməliyyat səhvlərinin qarşısını alır.",
      "U YOL ERP hesabı ilə avtomatik daxil olur — ayrıca qeydiyyat və ya şifrə tələb etmir.",
    ],
    integrations: ["logistics", "road", "finance", "legal", "hr"],
    targetRoles: ["Dispetçer", "Lojistika Meneceri", "Mühasib", "Şirkət Sahibi"],
    specs: {
      dynamicColumns: false,
      exportFormats: ["CSV / Excel", "JSON Ehtiyat Nüsxə", "Çap / PDF Sənədlər"],
      multiCurrency: true,
      realtimeAlerts: true,
    },
  },
  {
    id: "documents",
    code: "12-documents",
    name: "Sənədlər Bazası (File Vault)",
    shortName: "Sənədlər",
    sellable: false,
    tagline: "Bütün fayllar, CMR, TIR, qəbzlər və səsli mesajlar üçün mərkəzi sənəd saxlancı",
    category: "Əməliyyat",
    defaultTab: "vault",
    summary:
      "ERP-dəki bütün sənədləri, şəkilləri, PDF-ləri və Telegram-dan gələn sürücü fayllarını ayrıca təhlükəsiz servisdə saxlayın; verilənlər bazası cədvəllərində isə yalnız daimi yükləmə linkləri qeyd olunur.",
    fullDescription:
      "Sənədlər Bazası (12-documents) ERP platformasının mərkəzi fayl saxlanc mikroservisidir. Telegram-dan sürücülərin göndərdiyi CMR, TIR Carnet, yanacaq qəbzi, səsli mesaj və fotoşəkillər avtomatik olaraq burada toplanır. Bütün 13 ERP cədvəlinə (Reyslər, Avtopark, TIR, Fakturalar, Gömrük və s.) bir kliklə daimi link bağlamaq mümkündür — beləliklə verilənlər bazası yüklənmir və bütün fayllar tenant izolyasiyası ilə qorunur.",
    highlights: [
      "Mərkəzi File Vault — foto, PDF, CMR, TIR, qəbz və səsli mesajlar",
      "Database cədvəllərində yalnız təhlükəsiz daimi linklərin saxlanması",
      "Telegram Sürücü Çatından gələn media və sənədlərin avtomatik arxivlənməsi",
      "Kateqoriya, mənbə və tam mətn üzrə sürətli axtarış + SHA-256 bütövlük",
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
    tagline: "Ortaq U YOL Telegram botu ilə sürücülərlə canlı yazışma, səsli mesaj və sənəd axını",
    category: "Kommunikasiya",
    defaultTab: "drivers",
    summary:
      "Sürücülərə 7 günlük bir dəfəlik dəvət linki göndərərək telefon təsdiqi ilə ERP çatına qoşun; mətn, səsli mesaj, foto və sənəd mübadiləsi aparın, istənilən mesajı əməkdaşlara yönləndirin.",
    fullDescription:
      "Telegram Sürücü Çatı (13-telegram) ümumi U YOL Telegram botunu çoxşirkətli (multi-tenant) şəkildə ERP-nin daxili Komanda Çatı ilə birləşdirir. Dispetçer sürücü üçün 1 kliklə 7 günlük dəvət linki yaradır, sürücü telefonunu təsdiqləyib bağlandıqdan sonra bütün yazışmalar və səsli mesajlar birbaşa ERP-dən aparılır. Sürücünün atdığı sənədlər avtomatik Sənədlər Bazasına (12-documents) düşür və 1 kliklə istənilən ERP cədvəlinə link kimi bağlanır və ya lazımi əməkdaşa yönləndirilir.",
    highlights: [
      "Ortaq U YOL Telegram Botu — hər şirkət üçün tam təcrid olunmuş sürücü bazası",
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
