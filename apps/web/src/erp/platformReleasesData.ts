export const UYOL_ERP_VERSION = "v2.8.0";
export const UYOL_ERP_RELEASE_DATE = "2026-12-28";

export interface PlatformReleaseItem {
  id: string;
  version: string;
  title: string;
  summary: string;
  category: "feature" | "improvement" | "fix" | "announcement";
  highlights: string[];
  is_pinned?: boolean;
  published_by: string;
  published_at: string;
  source: "builtin" | "live";
}

export const BUILTIN_PLATFORM_RELEASES: PlatformReleaseItem[] = [
  {
    id: "builtin-v2.8.0",
    version: "v2.8.0",
    title: "Universal Ana Səhifə, Etap-Əsaslı Reys Detalları & HR Sürücü Sinxronu",
    summary:
      "Bütün istifadəçilər üçün vahid Ana Səhifə (təqvim, deadlinelar, bələdçi və canlı yeniliklər), Update servisində 7-addımlı Yeni Reys ustası və hər etapda fərdi əməliyyat panelləri istifadəyə verildi.",
    category: "feature",
    highlights: [
      "Hər rol üçün ümumi Ana Səhifə: canlı təqvim, yaxınlaşan deadlinelar, aktiv servislər və istifadə bələdçisi",
      "Update → Reysləri İdarə Etmək: hər etapda (Sifariş, Maşın, Qiymət, Sənədlər, Yükləndi, Yolda, Boşaltma, Ödəniş, Bağlandı) ixtisaslaşmış alt-addımlar",
      "7-addımlı Yeni Reys sihirbazı — canlı 1-sətirli rəngli multimodal etap önizləməsi ilə",
      "Avtopark & Sürücülər bölməsi birbaşa İnsan Resursları (HR) sürücü bazasına bağlandı",
    ],
    published_by: "UYOL Məhsul Komandası",
    published_at: "2026-12-28T10:00:00Z",
    source: "builtin",
  },
  {
    id: "builtin-v2.7.0",
    version: "v2.7.0",
    title: "1-Sətirli Rəngli Multimodal Xətt, Özəl Etaplar & Sənədlər Tabı",
    summary:
      "Limitsiz nəqliyyat dəyişimi (TIR, Qatar, Gəmi, Bərə, Hava) üçün vahid 1-sətirli rəngli xətt və hər bölmənin öz Drive qovluğu əlavə olundu.",
    category: "feature",
    highlights: [
      "Hər nəqliyyat vasitəsi üçün istifadəçinin seçdiyi xüsusi rəng və limitsiz yükötürmə (Yeni Nəqliyyata Keçid)",
      "İstənilən nöqtəyə «+ Yeni Etap Yarat» (Gömrük, Tərəzi, Bərə, Terminal) əlavə etmək imkanı",
      "Hər səhifənin Əməliyyat hissəsinə 5-ci tab — «Sənədlər» (UYOL Drive qovluq bağlantısı)",
    ],
    published_by: "UYOL Məhsul Komandası",
    published_at: "2026-12-27T14:00:00Z",
    source: "builtin",
  },
  {
    id: "builtin-v2.6.0",
    version: "v2.6.0",
    title: "Modul Studiyası, Müştəri Yük İzləmə & Telegram Sürücü Çatı",
    summary:
      "Şirkətlərin öz ehtiyacına görə yeni modullar yaratması, track.uyol.app müştəri izləməsi və Telegram bot inteqrasiyası.",
    category: "improvement",
    highlights: [
      "Modul Studiyası: mərhələli şəkildə öz cədvəl, forma, workflow və rol icazələrinizi yaradın",
      "Müştəri Yük İzləmə: unikal izləmə kodu/linki yaradıb birbaşa müştərinin e-poçtuna göndərin",
      "Naviqasiya redaktəsi: keçidləri sıralama, qruplaşdırma, rəngli ayırıcı xəttlər və gizlətmə",
    ],
    published_by: "UYOL Məhsul Komandası",
    published_at: "2026-12-25T16:00:00Z",
    source: "builtin",
  },
];

export interface ErpGuideTopic {
  id: string;
  badge: string;
  title: string;
  summary: string;
  steps: string[];
}

export const UYOL_ERP_USAGE_GUIDE: ErpGuideTopic[] = [
  {
    id: "split_layout",
    badge: "01 · ƏSAS QURULUŞ",
    title: "2-Hissəli Səhifə Məntiqi: «Əməliyyat» və «Cədvəl»",
    summary:
      "UYOL ERP-də hər iş səhifəsi iki böyük bölməyə ayrılır ki, gündəlik əməliyyatlar cədvəl qarışıqlığından azad olsun.",
    steps: [
      "«Əməliyyat hissəsi»: İş Tapşırıqları (gündəlik görüləcək işlər), Ümumi & Statistika (KPI və qrafiklər), Cədvəllər & Excel İdxal, Məlumat İxracı (Excel/CSV/PDF) və Sənədlər (bölmənin Drive qovluğu).",
      "«Cədvəl hissəsi»: Səhifənin vahid məlumat bazası — hər sütun üzrə axtarış/filtr, yeni sütun əlavə etmə, sətirə klikləyərək Detallar pop-up-ı və «Redaktə et» düyməsi ilə anında yeniləmə.",
    ],
  },
  {
    id: "multimodal_trips",
    badge: "02 · LOGİSTİKA & REYSLƏR",
    title: "Multimodal Reys Açmaq və Etaplarla İdarəetmə",
    summary:
      "Bir yük yolda TIR, Qatar, Gəmi, Bərə və ya Hava nəqliyyatına dəfələrlə ötürülə bilər — hamısı 1 sətirdə rənglərlə izlənir.",
    steps: [
      "«Yeni Reys Açmaq» bölməsində 7 addımlı sihirbazla müştəri, marşrut, yük, tarix, nəqliyyat/rəng, HR sürücü və qiymət/ƏDV şərtlərini doldurun.",
      "«Reysləri İdarə Etmək» səhifəsində istənilən reysə klikləyib Detallar səhifəsinə keçin: hər etapın (Sifariş → Maşın → Qiymət → Sənədlər → Yükləndi → Yolda → Boşaltma → Ödəniş → Bağlandı) özünəməxsus redaktə paneli var.",
      "Yolda nəqliyyat dəyişəndə «Yeni Nəqliyyata Keçid», əlavə yoxlama məntəqəsi lazım olanda «+ Yeni Etap Yarat» düyməsini sıxın.",
    ],
  },
  {
    id: "navigation_custom",
    badge: "03 · FƏRDİLƏŞDİRMƏ",
    title: "Sol Naviqasiya Menyusunu Özünüzə Uyğunlaşdırın",
    summary:
      "Hər istifadəçi sol menyudakı keçidlərin sırasını, qruplarını və görünməsini şəxsən tənzimləyə bilər.",
    steps: [
      "Sol yuxarıda loqonun yanındakı qələm (Edit) düyməsinə basın.",
      "Keçidlərin yerini sürüşdürüb dəyişin, istifadə etmədiyiniz səhifələri gizlədin, aralarına ayırıcı xətt və ya rəngli açılıb-bağlanan qruplar əlavə edin.",
      "Dəyişikliklər yalnız sizin hesabınızda yadda saxlanılır — istənilən vaxt «Sıfırla» ilə ilkin hala qaytara bilərsiniz.",
    ],
  },
  {
    id: "documents_and_hr",
    badge: "04 · İNTEQRASİYA",
    title: "Sənədlər & Drive, HR Sürücülər və Avtomatik İcazələr",
    summary:
      "Bütün servislər vahid UYOL ekosistemi daxilində bir-biri ilə canlı işləyir.",
    steps: [
      "Hər bölmənin «Sənədlər» tabında qovluq yaratdıqda, o qovluq avtomatik «Sənədlər & Fayllar» (UYOL Drive) servisində yaranır və sənədlər yüklənmədən birbaşa brauzerdə açılır.",
      "Sürücülər «İnsan Resursları (HR)» servisində saxlanılır; vəsiqə, ADR və viza müddətləri Avtopark və Yeni Reys bölmələrində avtomatik yoxlanılır.",
      "Hər əməliyyat tarix, saat və icraçı adı ilə silinməz Audit Loguna yazılır.",
    ],
  },
];
