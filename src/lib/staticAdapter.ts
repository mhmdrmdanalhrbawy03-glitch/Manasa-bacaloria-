// Browser-side fallback adapter so the entire platform also works on static hosting (e.g. GitHub Pages)
// when no Express backend is attached. Full-stack Express (/api/*) is always preferred when reachable.
import { decodeJwtPayloadUtf8, isLikelyMojibake, repairArabicMojibake, sanitizeUserNamesOnClient } from './textSanitize';
import { inferExternalMediaMeta, sanitizeHttpUrl, sanitizeMediaSrc } from './urlSafety';

const STATIC_DB_KEY = 'almanara_static_db_v2';
const LEGACY_STATIC_DB_KEY = 'almanara_static_db_v1';
const OWNER_EMAIL = 'alherbawy550@gmail.com';

function normalizeUsernameStatic(raw: string): string {
  const repaired = repairArabicMojibake(String(raw || ''), '');
  return repaired
    .trim()
    .normalize('NFC')
    .replace(/\s+/g, '_')
    .replace(/[^\u0600-\u06FFa-zA-Z0-9_.-]/g, '')
    .replace(/^[._-]+|[._-]+$/g, '')
    .replace(/_{2,}/g, '_')
    .slice(0, 32);
}

function generateUniqueUsernameStatic(preferredRaw: string, db: any): string {
  const base = normalizeUsernameStatic(preferredRaw) || 'عضو_المنارة';
  const taken = (cand: string) =>
    Object.values(db.users || {}).some((u: any) => (u.username || '').toLowerCase() === cand.toLowerCase());
  if (!taken(base)) return base;
  for (let i = 2; i <= 999; i++) {
    const candidate = `${base.slice(0, 26)}_${i}`;
    if (!taken(candidate)) return candidate;
  }
  return `${base.slice(0, 22)}_${Math.floor(1000 + Math.random() * 8999)}`;
}

const RECITERS_CATALOG = [
  { id: 'ar.alafasy', name: 'مشاري بن راشد العفاسي', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.alafasy', everyAyahFolder: 'Alafasy_128kbps', surahServerBase: 'https://server8.mp3quran.net/afs' },
  { id: 'ar.abdulbasitmurattal', name: 'عبد الباسط عبد الصمد', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.abdulbasitmurattal', everyAyahFolder: 'Abdul_Basit_Murattal_192kbps', surahServerBase: 'https://server7.mp3quran.net/basit' },
  { id: 'ar.abdulsamad', name: 'عبد الباسط عبد الصمد (مجود)', riwayah: 'حفص عن عاصم', style: 'مجود', alquranCloudEdition: 'ar.abdulsamad', everyAyahFolder: 'Abdul_Basit_Mujawwad_128kbps', surahServerBase: 'https://server7.mp3quran.net/basit/Almusshaf-Al-Mojawwad' },
  { id: 'ar.husary', name: 'محمود خليل الحصري', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.husary', everyAyahFolder: 'Husary_128kbps', surahServerBase: 'https://server13.mp3quran.net/husr' },
  { id: 'ar.minshawi', name: 'محمد صديق المنشاوي', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.minshawi', everyAyahFolder: 'Minshawy_Murattal_128kbps', surahServerBase: 'https://server10.mp3quran.net/minsh' },
  { id: 'ar.mahermuaiqly', name: 'ماهر المعيقلي', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.mahermuaiqly', everyAyahFolder: 'MaherAlMuaiqly128kbps', surahServerBase: 'https://server12.mp3quran.net/maher' },
  { id: 'ar.saoodshuraym', name: 'سعود الشريم', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.saoodshuraym', everyAyahFolder: 'Saood_ash-Shuraym_128kbps', surahServerBase: 'https://server7.mp3quran.net/shur' },
  { id: 'ar.abdurrahmaansudais', name: 'عبد الرحمن السديس', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.abdurrahmaansudais', everyAyahFolder: 'Abdurrahmaan_As-Sudais_192kbps', surahServerBase: 'https://server11.mp3quran.net/sds' },
  { id: 'ar.hudhaify', name: 'علي بن عبد الرحمن الحذيفي', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.hudhaify', everyAyahFolder: 'Hudhaify_128kbps', surahServerBase: 'https://server9.mp3quran.net/hthfi' },
  { id: 'ar.shaatree', name: 'أبو بكر الشاطري', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.shaatree', everyAyahFolder: 'Abu_Bakr_Ash-Shaatree_128kbps', surahServerBase: 'https://server11.mp3quran.net/shatri' },
  { id: 'ar.ahmedajamy', name: 'أحمد بن علي العجمي', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.ahmedajamy', everyAyahFolder: 'Ahmed_ibn_Ali_al-Ajamy_128kbps_ketaballah.net', surahServerBase: 'https://server10.mp3quran.net/ajm' },
  { id: 'ar.muhammadayyoub', name: 'محمد أيوب', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.muhammadayyoub', everyAyahFolder: 'Muhammad_Ayyoub_128kbps', surahServerBase: 'https://server8.mp3quran.net/ayyub' },
  { id: 'ar.muhammadjibreel', name: 'محمد جبريل', riwayah: 'حفص عن عاصم', style: 'مرتل', alquranCloudEdition: 'ar.muhammadjibreel', everyAyahFolder: 'Muhammad_Jibreel_128kbps', surahServerBase: 'https://server8.mp3quran.net/jbrl' },
  { id: 'ar.yasserdosari', name: 'ياسر الدوسري', riwayah: 'حفص عن عاصم', style: 'مرتل', everyAyahFolder: 'Yasser_Ad-Dussary_128kbps', surahServerBase: 'https://server11.mp3quran.net/yasser' },
  { id: 'ar.nasserqatami', name: 'ناصر القطامي', riwayah: 'حفص عن عاصم', style: 'مرتل', everyAyahFolder: 'Nasser_Alqatami_128kbps', surahServerBase: 'https://server6.mp3quran.net/qtm' },
  { id: 'warsh.ibrahimaldosari', name: 'إبراهيم الدوسري', riwayah: 'ورش عن نافع', style: 'مرتل', everyAyahFolder: 'warsh/warsh_ibrahim_aldosary_128kbps', surahServerBase: 'https://server10.mp3quran.net/ibrahim_dosri_warsh' },
  { id: 'warsh.yassinaljazaery', name: 'ياسين الجزائري', riwayah: 'ورش عن نافع', style: 'مرتل', everyAyahFolder: 'warsh/warsh_yassin_al_jazaery_64kbps', surahServerBase: 'https://server11.mp3quran.net/warsh' },
  { id: 'qalun.hussary', name: 'محمود خليل الحصري (قالون)', riwayah: 'قالون عن نافع', style: 'مرتل', surahServerBase: 'https://server13.mp3quran.net/husr/Rewayat-Qalon-A-n-Nafi' },
  { id: 'duri.alzaab', name: 'مفتاح السلطني (الدوري)', riwayah: 'الدوري عن أبي عمرو', style: 'مرتل', surahServerBase: 'https://server14.mp3quran.net/muftah_sultany/Rewayat-Aldori-A-n-Abi-Amr' },
  { id: 'shubah.sufi', name: 'عبد الرشيد صوفي (شعبة)', riwayah: 'شعبة عن عاصم', style: 'مرتل', surahServerBase: 'https://server16.mp3quran.net/soufi/Rewayat-Sho-bah-A-n-Asim' },
  { id: 'susi.sufi', name: 'عبد الرشيد صوفي (السوسي)', riwayah: 'السوسي عن أبي عمرو', style: 'مرتل', surahServerBase: 'https://server16.mp3quran.net/soufi/Rewayat-Assosi-A-n-Abi-Amr' },
];

const QURAN_SCIENCES_DATA = {
  waqfSigns: [
    { symbol: 'مـ', name: 'الوقف اللازم', meaning: 'يلزم الوقف عنده لأن وصله بما بعده يُغيّر المعنى المراد.', example: '﴿إِنَّمَا يَسْتَجِيبُ الَّذِينَ يَسْمَعُونَ ۘ وَالْمَوْتَىٰ يَبْعَثُهُمُ اللَّهُ﴾' },
    { symbol: 'لا', name: 'الوقف الممنوع', meaning: 'ينهى عن الوقف عنده لشدة تعلّق الكلام بما بعده لفظاً ومعنى.', example: '﴿الَّذِينَ تَتَوَفَّاهُمُ الْمَلَائِكَةُ طَيِّبِينَ ۙ يَقُولُونَ سَلَامٌ عَلَيْكُمُ﴾' },
    { symbol: 'ج', name: 'الوقف الجائز المستوي', meaning: 'يجوز الوقف ويجوز الوصل على حد سواء.', example: '﴿نَحْنُ نَقُصُّ عَلَيْكَ نَبَأَهُم بِالْحَقِّ ۚ إِنَّهُمْ فِتْيَةٌ آمَنُوا بِرَبِّهِمْ﴾' },
    { symbol: 'قلى', name: 'الوقف أولى', meaning: 'يجوز الوصل ولكن الوقف أولى لتمام المعنى غالباً.', example: '﴿قُل رَّبِّي أَعْلَمُ بِعِدَّتِهِم مَّا يَعْلَمُهُمْ إِلَّا قَلِيلٌ ۗ فَلَا تُمَارِ فِيهِمْ﴾' },
    { symbol: 'صلى', name: 'الوصل أولى', meaning: 'يجوز الوقف ولكن الوصل أولى لتعلّق المعنى.', example: '﴿وَإِن يَمْسَسْكَ اللَّهُ بِضُرٍّ فَلَا كَاشِفَ لَهُ إِلَّا هُوَ ۖ وَإِن يَمْسَسْكَ بِخَيْرٍ﴾' },
    { symbol: '∴ ∴', name: 'وقف المعانقة', meaning: 'إذا وقفت على أحد الموضعين لا تقف على الآخر.', example: '﴿ذَٰلِكَ الْكِتَابُ لَا رَيْبَ ۛ فِيهِ ۛ هُدًى لِّلْمُتَّقِينَ﴾' },
  ],
  thematicTopics: [
    {
      topic: 'العقيدة والتوحيد',
      description: 'الآيات المؤسِّسة لأركان الإيمان وتوحيد الله وأسمائه الحسنى.',
      verses: [
        { surah: 112, ayah: 1, ref: 'الإخلاص: 1-4', text: 'قُلْ هُوَ اللَّهُ أَحَدٌ ۝ اللَّهُ الصَّمَدُ' },
        { surah: 2, ayah: 255, ref: 'البقرة: 255 (آية الكرسي)', text: 'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ' },
      ],
    },
    {
      topic: 'الأخلاق والآداب',
      description: 'بناء الشخصية المسلمة في الصدق والأمانة وبر الوالدين والرفق.',
      verses: [
        { surah: 17, ayah: 23, ref: 'الإسراء: 23', text: 'وَقَضَىٰ رَبُّكَ أَلَّا تَعْبُدُوا إِلَّا إِيَّاهُ وَبِالْوَالِدَيْنِ إِحْسَانًا' },
        { surah: 31, ayah: 18, ref: 'لقمان: 18-19', text: 'وَلَا تُصَعِّرْ خَدَّكَ لِلنَّاسِ وَلَا تَمْشِ فِي الْأَرْضِ مَرَحًا' },
      ],
    },
    {
      topic: 'طلب العلم والتفكر',
      description: 'الدعوة للتدبر في الكون والأنفس وطلب العلم النافع.',
      verses: [
        { surah: 96, ayah: 1, ref: 'العلق: 1-5', text: 'اقْرَأْ بِاسْمِ رَبِّكَ الَّذِي خَلَقَ' },
        { surah: 39, ayah: 9, ref: 'الزمر: 9', text: 'قُلْ هَلْ يَسْتَوِي الَّذِينَ يَعْلَمُونَ وَالَّذِينَ لَا يَعْلَمُونَ' },
      ],
    },
  ],
  ahkamVerses: [
    { category: 'الصلاة', surah: 2, ayah: 238, ref: 'البقرة: 238', ruling: 'المحافظة على الصلوات المفروضة والخشوع فيها.' },
    { category: 'الصيام', surah: 2, ayah: 183, ref: 'البقرة: 183-185', ruling: 'فرضية صيام شهر رمضان وأحكام المسافر والمريض.' },
    { category: 'الزكاة والصدقات', surah: 9, ayah: 60, ref: 'التوبة: 60', ruling: 'مصارف الزكاة الثمانية الشرعية.' },
    { category: 'البيوع والمداينات', surah: 2, ayah: 275, ref: 'البقرة: 275 و 282', ruling: 'إحلال البيع وتحريم الربا ووجوب توثيق الديون بالكتابة.' },
  ],
  prophetStories: [
    { prophet: 'آدم عليه السلام', surahs: 'البقرة، الأعراف، طه', lesson: 'أصل الخلق، خطورة الكبر، وباب التوبة المفتوح بالاستغفار.' },
    { prophet: 'نوح عليه السلام', surahs: 'هود، نوح، القمر', lesson: 'الصبر الطويل في الدعوة إلى الله واليقين بنصر الله.' },
    { prophet: 'إبراهيم عليه السلام', surahs: 'البقرة، الأنعام، الصافات', lesson: 'الحجة العقلية في التوحيد والتوكل الكامل.' },
    { prophet: 'يوسف عليه السلام', surahs: 'سورة يوسف كاملة', lesson: 'العفة، حسن التدبير، الصبر على البلاء، والعفو عند المقدرة.' },
    { prophet: 'موسى عليه السلام', surahs: 'الأعراف، طه، القصص', lesson: 'الثبات أمام الطغيان، التوكل عند الشدائد، وطلب العلم بتواضع.' },
    { prophet: 'محمد ﷺ', surahs: 'آل عمران، الأحزاب، الفتح', lesson: 'الرحمة المهداة للعالمين، الأسوة الحسنة، والثبات على الحق.' },
  ],
  mutashabihat: [
    {
      title: 'أولئك هم المفلحون vs أولئك هم المهتدون',
      verseA: '﴿أُولَٰئِكَ عَلَىٰ هُدًى مِّن رَّبِّهِمْ ۖ وَأُولَٰئِكَ هُمُ الْمُفْلِحُونَ﴾ — البقرة: 5',
      verseB: '﴿أُولَٰئِكَ عَلَيْهِمْ صَلَوَاتٌ مِّن رَّبِّهِمْ وَرَحْمَةٌ ۖ وَأُولَٰئِكَ هُمُ الْمُهْتَدُونَ﴾ — البقرة: 157',
      tip: 'اقترن الهدى في أول البقرة بالفلاح، بينما اقترنت الصلوات والرحمة بالاهتداء عند الصابرين.',
    },
    {
      title: 'بما كانوا يكسبون vs بما كانوا يعملون',
      verseA: '﴿فَوَيْلٌ لَّهُم مِّمَّا كَتَبَتْ أَيْدِيهِمْ وَوَيْلٌ لَّهُم مِّمَّا يَكْسِبُونَ﴾ — البقرة: 79',
      verseB: '﴿ذَٰلِكَ جَزَاؤُهُم بِمَا كَانُوا يَعْمَلُونَ﴾ — مواضع متعددة',
      tip: 'في البقرة: 79 جاءت "يكسبون" لمناسبة سياق البيع والشراء بالثمن القليل.',
    },
  ],
  qiraatLibrary: [
    { imam: 'نافع المدني', city: 'المدينة المنورة', rawis: ['قالون (عيسى بن مينا)', 'ورش (عثمان بن سعيد)'] },
    { imam: 'ابن كثير المكي', city: 'مكة المكرمة', rawis: ['البزي', 'قنبل'] },
    { imam: 'أبو عمرو البصري', city: 'البصرة', rawis: ['الدوري عن أبي عمرو', 'السوسي'] },
    { imam: 'ابن عامر الشامي', city: 'دمشق', rawis: ['هشام', 'ابن ذكوان'] },
    { imam: 'عاصم الكوفي', city: 'الكوفة', rawis: ['شعبة', 'حفص (الأشهر في العالم الإسلامي)'] },
  ],
};

function createSeededState() {
  const fullPerms = {
    canManageSections: true, canEditUI: true, canAddSurahs: true, canAddReciters: true,
    canManageCourses: true, canManageTeachers: true, canManageUsers: true, canAddModerators: true,
    canDeleteContent: true, canEditFiles: true, canManageExams: true, canGradeAppeals: true,
    canManageGames: true, canManageAI: true, canSendGlobalNotifications: true, canReviewReports: true,
    canViewAuditLogs: true, canManageBackups: true,
  };
  return {
    users: {},
    roles: {
      tier_1_owner: { id: 'tier_1_owner', tier: 1, name: 'المالك الرئيسي (OWNER)', description: 'السلطة المطلقة', isCustom: false, permissions: fullPerms },
    },
    platformConfig: {
      sections: [
        { id: 'sec_quran', key: 'quran', title: 'القرآن الكريم', subtitle: 'المصحف الشريف، التلاوات، التفاسير، الحفظ والتدبر', enabled: true, order: 1, primaryColor: '#0F766E', accentColor: '#C89B3C' },
        { id: 'sec_education', key: 'education', title: 'التعليم والأكاديمية', subtitle: 'المناهج، الكورسات، الواجبات، والأكاديمية الذكية', enabled: true, order: 2, primaryColor: '#11151B', accentColor: '#0F766E' },
        { id: 'sec_games', key: 'games', title: 'الألعاب والمسابقات', subtitle: 'تحديات المعرفة، الألغاز، البطولات ولوحة المتصدرين', enabled: true, order: 3, primaryColor: '#312E81', accentColor: '#F59E0B' },
        { id: 'sec_files', key: 'files', title: 'الملفات والامتحانات', subtitle: 'المكتبة الرقمية، رفع ومعاينة الملفات، وبوابة الاختبارات', enabled: true, order: 4, primaryColor: '#0F1115', accentColor: '#C89B3C' },
      ],
      customPages: [],
      externalLinks: [],
      theme: { platformName: 'منصة المنارة الشاملة', fontFamily: 'Cairo', quranBg: '#0F766E', quranGold: '#C89B3C', eduBlue: '#11151B', eduBg: '#FFFFFF', gamesAccent: '#F59E0B', filesDark: '#0F1115' },
      aiSettings: { enabled: true, dailyLimitPerUser: 50, allowInExams: true, allowVoiceTTS: true, allowTranscription: true, systemDirective: 'أنت المساعد العلمي لمنصة المنارة.' },
      announcements: [],
      events: [],
      maintenanceMode: false,
      registrationOpen: true,
    },
    subjects: [],
    courses: [],
    assignments: [],
    submissions: [],
    questionBank: [],
    exams: [],
    examAttempts: [],
    examAppeals: [],
    files: [],
    folders: [{ id: 'folder_root', name: 'المكتبة الرئيسية', ownerUid: 'SYSTEM' }],
    tournaments: [],
    gameMatches: [],
    rewardShop: [],
    posts: [],
    conversations: [
      {
        id: 'conv_public_study',
        type: 'group',
        name: 'الساحة الطلابية للثانية باكالوريا',
        subject: 'جميع الشعب',
        participants: [],
        createdBy: 'SYSTEM',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'conv_math_physics',
        type: 'group',
        name: 'غرفة الرياضيات والفيزياء والكيمياء',
        subject: 'العلوم الرياضية والفيزيائية',
        participants: [],
        createdBy: 'SYSTEM',
        createdAt: '2026-01-01T00:01:00.000Z',
      },
      {
        id: 'conv_svt_philo',
        type: 'group',
        name: 'غرفة علوم الحياة والأرض والفلسفة',
        subject: 'المراجعات والمنهجيات',
        participants: [],
        createdBy: 'SYSTEM',
        createdAt: '2026-01-01T00:02:00.000Z',
      },
      {
        id: 'conv_official_news',
        type: 'channel',
        name: 'قناة إعلانات المنارة الرسمية',
        subject: 'تحديثات وتوجيهات الإدارة',
        participants: [],
        createdBy: 'SYSTEM',
        createdAt: '2026-01-01T00:03:00.000Z',
      },
    ],
    messages: {
      conv_public_study: [
        {
          id: 'msg_welcome_public',
          senderUid: 'SYSTEM',
          senderName: 'إدارة أكاديمية المنارة',
          senderAiId: 'MANARA-TEAM',
          senderTier: 1,
          senderRoleName: 'إدارة المنصة',
          text: 'مرحباً بكم طلاب الثانية باكالوريا في الساحة الطلابية! شاركوا استفساراتكم، التمارين، والملخصات مع زملائكم.',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      conv_math_physics: [],
      conv_svt_philo: [],
      conv_official_news: [
        {
          id: 'msg_welcome_news',
          senderUid: 'SYSTEM',
          senderName: 'إدارة أكاديمية المنارة',
          senderAiId: 'MANARA-TEAM',
          senderTier: 1,
          senderRoleName: 'إدارة المنصة',
          text: 'هنا تُنشر التنبيهات الرسمية ومواعيد الاختبارات الشاملة والملفات المعتمدة.',
          createdAt: '2026-01-01T00:03:00.000Z',
        },
      ],
    },
    supportThreads: {},
    friendships: [],
    notifications: [],
    reports: [],
    suggestions: [],
    calendarEvents: [],
    studySessions: [],
    dailyChallenges: [],
    certificates: [],
    auditLogs: [],
    quranCustomContent: { customReciters: [], customSurahNotes: [] },
  };
}

function loadStaticDB(): any {
  try {
    localStorage.removeItem(LEGACY_STATIC_DB_KEY);
    const raw = localStorage.getItem(STATIC_DB_KEY);
    if (raw) {
      const seeded = createSeededState();
      const db = { ...seeded, ...JSON.parse(raw) };
      let repaired = false;
      if (!Array.isArray(db.conversations) || db.conversations.length === 0) {
        db.conversations = seeded.conversations;
        db.messages = { ...seeded.messages, ...(db.messages || {}) };
        repaired = true;
      }
      for (const uid of Object.keys(db.users || {})) {
        const u = db.users[uid];
        if (!u) continue;
        if (isLikelyMojibake(u.displayName || '') || isLikelyMojibake(u.username || '')) {
          db.users[uid] = sanitizeUserNamesOnClient(u);
          repaired = true;
        }
      }
      if (repaired) saveStaticDB(db);
      return db;
    }
  } catch {
    // ignore corrupted storage
  }
  const initial = createSeededState();
  saveStaticDB(initial);
  return initial;
}

function saveStaticDB(db: any) {
  try {
    localStorage.setItem(STATIC_DB_KEY, JSON.stringify(db));
  } catch {
    // ignore storage quota overflow
  }
}

function pad3(n: number) {
  return String(n).padStart(3, '0');
}

function getCurrentUid(token: string): string {
  return token ? token.replace(/^static:/, '') : '';
}

export async function handleStaticFallback(url: string, options: RequestInit = {}, token = ''): Promise<any> {
  const method = (options.method || 'GET').toUpperCase();
  const parsed = new URL(url, window.location.origin);
  const path = parsed.pathname.replace(/^\/api/, '');
  const body = options.body && typeof options.body === 'string' ? JSON.parse(options.body) : {};
  const db = loadStaticDB();
  const currentUid = getCurrentUid(token);
  const currentUser = currentUid ? db.users[currentUid] : null;

  const isPublicEndpoint =
    path === '/platform/config' ||
    path.startsWith('/platform/auth/');
  if (!isPublicEndpoint && !currentUser) {
    throw new Error('يرجى تسجيل الدخول للمتابعة.');
  }
  const isStaff = Boolean(
    currentUser &&
      !currentUser.isSuspended &&
      ((currentUser.tier >= 1 && currentUser.tier <= 10) ||
        String(currentUser.email || '').toLowerCase() === OWNER_EMAIL)
  );
  const requireStaffStatic = () => {
    if (!isStaff) {
      throw new Error('عذراً، إضافة أو إنشاء أو تعديل المحتوى مخصص للمالك والمشرفين فقط.');
    }
  };

  // ==================== QURAN APIS ====================
  if (path === '/quran/surahs') {
    const r = await fetch('https://api.alquran.cloud/v1/surah');
    const j = await r.json();
    return { surahs: j.data || [] };
  }

  if (path === '/quran/reciters') {
    const all = [...RECITERS_CATALOG, ...(db.quranCustomContent?.customReciters || [])];
    const riwayat = Array.from(new Set(all.map((r: any) => r.riwayah)));
    return { reciters: all, riwayat };
  }

  if (path === '/quran/sciences') {
    return QURAN_SCIENCES_DATA;
  }

  if (path.startsWith('/quran/surah/')) {
    const surahNum = Number(path.split('/').pop());
    const reciterId = parsed.searchParams.get('reciter') || 'ar.alafasy';
    const reciter = RECITERS_CATALOG.find((r) => r.id === reciterId) || RECITERS_CATALOG[0];
    const textResp = await fetch(`https://api.alquran.cloud/v1/surah/${surahNum}/quran-uthmani`);
    const textJson = await textResp.json();
    const sData = textJson.data;
    const ayahs = (sData.ayahs || []).map((a: any) => ({
      number: a.number,
      numberInSurah: a.numberInSurah,
      text: a.text,
      juz: a.juz,
      page: a.page,
      hizbQuarter: a.hizbQuarter,
      sajda: Boolean(a.sajda),
      audioUrl: reciter.everyAyahFolder
        ? `https://everyayah.com/data/${reciter.everyAyahFolder}/${pad3(surahNum)}${pad3(a.numberInSurah)}.mp3`
        : '',
    }));
    return {
      surah: {
        number: sData.number,
        name: sData.name,
        englishName: sData.englishName,
        revelationType: sData.revelationType,
        numberOfAyahs: sData.numberOfAyahs,
        fullSurahAudioUrl: reciter.surahServerBase ? `${reciter.surahServerBase}/${pad3(surahNum)}.mp3` : '',
        reciter,
        customNotes: (db.quranCustomContent?.customSurahNotes || []).filter((n: any) => n.surah === surahNum),
        ayahs,
      },
    };
  }

  if (path.startsWith('/quran/tafsir/')) {
    const parts = path.split('/');
    const surah = parts[3];
    const ayah = parts[4];
    const sources = [
      { id: 'ibn_kathir', quranComId: 14, name: 'تفسير ابن كثير', author: 'الحافظ ابن كثير الدمشقي' },
      { id: 'tabari', quranComId: 15, name: 'تفسير الطبري', author: 'الإمام الطبري' },
      { id: 'saadi', quranComId: 91, name: 'تفسير السعدي', author: 'الشيخ السعدي' },
      { id: 'qurtubi', quranComId: 90, name: 'تفسير القرطبي', author: 'الإمام القرطبي' },
      { id: 'muyassar', quranComId: 16, name: 'التفسير الميسر', author: 'نخبة من العلماء' },
    ];
    const tafsirs = await Promise.all(
      sources.map(async (s) => {
        try {
          const r = await fetch(`https://api.quran.com/api/v4/tafsirs/${s.quranComId}/by_ayah/${surah}:${ayah}`);
          const d = await r.json();
          const clean = String(d?.tafsir?.text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          return { id: s.id, name: s.name, author: s.author, text: clean || 'لا يتوفر نص لهذا التفسير.' };
        } catch {
          return { id: s.id, name: s.name, author: s.author, text: 'تعذر جلب التفسير حالياً.' };
        }
      })
    );
    return { verseKey: `${surah}:${ayah}`, tafsirs };
  }

  if (path === '/quran/search') {
    const q = parsed.searchParams.get('q') || '';
    const r = await fetch(`https://api.alquran.cloud/v1/search/${encodeURIComponent(q)}/all/quran-simple-clean`);
    if (!r.ok) return { matches: [], count: 0 };
    const j = await r.json();
    const matches = (j?.data?.matches || []).slice(0, 50).map((m: any) => ({
      number: m.number,
      numberInSurah: m.numberInSurah,
      text: m.text,
      surahNumber: m.surah?.number,
      surahName: m.surah?.name,
    }));
    return { matches, count: matches.length };
  }

  if (path === '/quran/ayah-analysis') {
    return {
      analysis: `تحليل (${body.mode}) للآية الكريمة في ${body.surahName} (${body.ayahNumber}):\nراجع كتب التفسير المعتمدة أعلى النافذة للمقارنة التفصيلية بين ابن كثير والسعدي والطبري والقرطبي. (التحليل الذكي الكامل يعمل عبر الخادم الحي للمنصة).`,
    };
  }

  // ==================== PLATFORM CONFIG & AUTH ====================
  if (path === '/platform/config') {
    return { config: db.platformConfig, roles: Object.values(db.roles) };
  }

  if (path === '/platform/auth/firebase-sync') {
    const idToken = String(body.idToken || body.credential || '');
    let fbUid = `fb_${Date.now()}`;
    let email = '';
    let displayName = 'عضو المنارة';
    const payload = decodeJwtPayloadUtf8(idToken);
    if (payload) {
      if (payload.user_id || payload.sub) fbUid = String(payload.user_id || payload.sub);
      if (payload.email) email = String(payload.email);
      if (payload.name) {
        displayName = repairArabicMojibake(String(payload.name), email.split('@')[0] || 'عضو المنارة')
          .trim()
          .replace(/\s+/g, ' ')
          .normalize('NFC');
      }
    }
    const isOwner = email.toLowerCase() === OWNER_EMAIL;
    let user = db.users[fbUid] || Object.values(db.users).find((u: any) => email && u.email?.toLowerCase() === email.toLowerCase());
    if (user && (isLikelyMojibake(user.displayName || '') || isLikelyMojibake(user.username || ''))) {
      if (displayName && !isLikelyMojibake(displayName)) user.displayName = displayName;
      Object.assign(user, sanitizeUserNamesOnClient(user));
      saveStaticDB(db);
    }
    if (!user) {
      const aiId = `MNR-${Math.floor(100000 + Math.random() * 899999)}`;
      const fallbackHandle = (email.split('@')[0] || 'member').trim();
      const safeDisplay = displayName || fallbackHandle || 'عضو المنارة';
      user = {
        uid: fbUid,
        email,
        aiId,
        username: generateUniqueUsernameStatic(safeDisplay, db),
        displayName: safeDisplay,
        bacTrack: 'العلوم الفيزيائية',
        avatarUrl: '',
        coverUrl: '/src/assets/images/digital_city_cover_1797110255819.jpg',
        bio: isOwner ? 'المالك الرئيسي لمنصة المنارة' : 'طالب الثانية باكالوريا في منصة المنارة الشاملة',
        tier: isOwner ? 1 : 0,
        isTeacher: isOwner,
        roleName: isOwner ? 'المالك الرئيسي (OWNER)' : 'طالب / عضو',
        isVerified: isOwner,
        isSuspended: false,
        points: isOwner ? 1000 : 50,
        level: isOwner ? 8 : 1,
        studyMinutes: 0,
        quranHifzCount: 0,
        privacyLevel: 'public',
        badges: isOwner ? ['المالك الرئيسي'] : ['عضو جديد'],
        ownedRewards: [],
        storageUsedBytes: 0,
        storageQuotaBytes: 10 * 1024 * 1024 * 1024,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.users[user.uid] = user;
      saveStaticDB(db);
    }
    const perms = user.tier === 1 ? db.roles.tier_1_owner.permissions : {};
    return { user, permissions: perms, sessionToken: `static:${user.uid}`, ownerPinConfigured: false };
  }

  if (path === '/platform/auth/email-register') {
    const email = String(body.email || '').trim().toLowerCase();
    const displayName = String(body.displayName || '').trim().replace(/\s+/g, ' ').normalize('NFC').slice(0, 80);
    const password = String(body.password || '');
    const bacTrack = String(body.bacTrack || 'العلوم الفيزيائية').trim().slice(0, 64);
    if (!email.includes('@') || displayName.length < 2 || password.length < 6) {
      throw new Error('يرجى إدخال الاسم الكامل (حرفين فأكثر)، بريد إلكتروني صحيح، وكلمة مرور لا تقل عن 6 أحرف.');
    }
    if (email === OWNER_EMAIL) {
      throw new Error('حساب المالك الرئيسي يُسجل عبر مصادقة Google الرسمية لضمان الأمان الكامل.');
    }
    if (Object.values(db.users).some((u: any) => (u.email || '').toLowerCase() === email)) {
      throw new Error('هذا البريد الإلكتروني مسجل مسبقاً.');
    }
    const uid = `usr_${Date.now()}`;
    const aiId = `MNR-${Math.floor(100000 + Math.random() * 899999)}`;
    const requestedUser = normalizeUsernameStatic(String(body.username || ''));
    if (requestedUser && Object.values(db.users).some((u: any) => (u.username || '').toLowerCase() === requestedUser.toLowerCase())) {
      throw new Error('اسم المستخدم محجوز بالفعل، اختر اسماً آخر.');
    }
    const username = requestedUser || generateUniqueUsernameStatic(displayName, db);
    const user = {
      uid,
      email,
      aiId,
      username,
      displayName,
      bacTrack,
      avatarUrl: '',
      coverUrl: '/src/assets/images/digital_city_cover_1797110255819.jpg',
      bio: 'طالب الثانية باكالوريا في منصة المنارة الشاملة',
      tier: 0,
      isTeacher: false,
      roleName: 'طالب / عضو',
      isVerified: false,
      isSuspended: false,
      points: 50,
      level: 1,
      studyMinutes: 0,
      quranHifzCount: 0,
      privacyLevel: 'public',
      badges: ['عضو جديد'],
      ownedRewards: [],
      password,
      storageUsedBytes: 0,
      storageQuotaBytes: 50 * 1024 * 1024,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.users[uid] = user;
    saveStaticDB(db);
    return { user, permissions: {}, sessionToken: `static:${uid}`, ownerPinConfigured: false };
  }

  if (path === '/platform/auth/email-login') {
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const found = Object.values(db.users).find(
      (u: any) => (u.email || '').toLowerCase() === email || u.username?.toLowerCase() === email
    ) as any;
    if (!found || (found.password !== password && found.pin !== password)) {
      throw new Error('البريد الإلكتروني أو كلمة المرور غير صحيحة.');
    }
    const perms = found.tier === 1 ? db.roles.tier_1_owner.permissions : {};
    return { user: found, permissions: perms, sessionToken: `static:${found.uid}`, ownerPinConfigured: false };
  }

  if (path === '/platform/auth/set-owner-password' && method === 'POST') {
    if (!currentUser || currentUser.tier !== 1) throw new Error('هذه العملية للمالك الرئيسي فقط.');
    currentUser.password = String(body.password || '');
    saveStaticDB(db);
    return { ok: true };
  }

  if (path === '/platform/auth/me') {
    if (!currentUser) throw new Error('الجلسة منتهية.');
    const perms = currentUser.tier === 1 ? db.roles.tier_1_owner.permissions : {};
    return { user: currentUser, permissions: perms, sessionToken: `static:${currentUser.uid}`, ownerPinConfigured: false };
  }

  if (path === '/platform/auth/logout') {
    return { ok: true };
  }

  if (path === '/platform/auth/ai-id-register') {
    const displayName = String(body.displayName || '').trim().replace(/\s+/g, ' ').normalize('NFC').slice(0, 80);
    const rawUser = normalizeUsernameStatic(String(body.username || ''));
    const pin = String(body.pin || '').trim();
    if (displayName.length < 2 || pin.length < 4) {
      throw new Error('يرجى إدخال الاسم الكامل (حرفين فأكثر) ورمز PIN لا يقل عن 4 خانات.');
    }
    if (rawUser && rawUser.length >= 2 && Object.values(db.users).some((u: any) => u.username?.toLowerCase() === rawUser.toLowerCase())) {
      throw new Error('اسم المستخدم محجوز بالفعل، اختر اسماً آخر.');
    }
    const cleanUser = rawUser.length >= 2 ? rawUser : generateUniqueUsernameStatic(displayName, db);
    const aiId = `MNR-${Math.floor(100000 + Math.random() * 899999)}`;
    const uid = `usr_${Date.now()}`;
    const user = {
      uid,
      email: `${aiId.toLowerCase()}@aiid.almanara.local`,
      aiId,
      username: cleanUser,
      displayName,
      avatarUrl: '',
      coverUrl: '/src/assets/images/digital_city_cover_1797110255819.jpg',
      bio: 'عضو مسجل عبر نظام AI ID المستقل',
      tier: 0,
      isTeacher: false,
      roleName: 'طالب / عضو',
      isVerified: false,
      isSuspended: false,
      points: 50,
      level: 1,
      studyMinutes: 0,
      quranHifzCount: 0,
      privacyLevel: 'public',
      badges: ['عضو AI ID'],
      ownedRewards: [],
      pin,
      storageUsedBytes: 0,
      storageQuotaBytes: 50 * 1024 * 1024,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.users[uid] = user;
    saveStaticDB(db);
    return { user, permissions: {}, sessionToken: `static:${uid}` };
  }

  if (path === '/platform/auth/ai-id-login') {
    const found = Object.values(db.users).find(
      (u: any) => u.aiId.toUpperCase() === String(body.aiId || '').trim().toUpperCase()
    ) as any;
    if (!found || found.pin !== String(body.pin || '').trim()) {
      throw new Error('معرّف AI ID أو رمز PIN غير صحيح.');
    }
    const perms = found.tier === 1 ? db.roles.tier_1_owner.permissions : {};
    return { user: found, permissions: perms, sessionToken: `static:${found.uid}`, ownerPinConfigured: false };
  }

  if (path === '/platform/auth/set-pin' && currentUser) {
    currentUser.pin = body.pin;
    saveStaticDB(db);
    return { ok: true };
  }

  if (path === '/platform/users/me' && method === 'PATCH' && currentUser) {
    const patch = { ...body };
    if (typeof patch.displayName === 'string') {
      patch.displayName = patch.displayName.trim().replace(/\s+/g, ' ').normalize('NFC').slice(0, 80);
    }
    if (typeof patch.username === 'string' && patch.username.trim()) {
      const normalized = normalizeUsernameStatic(patch.username);
      if (normalized.length < 2) throw new Error('اسم المستخدم قصير جداً (حرفان فأكثر).');
      if (Object.values(db.users).some((u: any) => u.uid !== currentUser.uid && (u.username || '').toLowerCase() === normalized.toLowerCase())) {
        throw new Error('اسم المستخدم مستخدم من قبل عضو آخر.');
      }
      patch.username = normalized;
    }
    Object.assign(currentUser, patch, { updatedAt: new Date().toISOString() });
    saveStaticDB(db);
    return { user: currentUser };
  }

  if (path === '/platform/users/search') {
    const q = (parsed.searchParams.get('q') || '').toLowerCase();
    const list = Object.values(db.users).filter((u: any) =>
      !q || `${u.displayName} ${u.aiId} ${u.username}`.toLowerCase().includes(q)
    );
    return { users: list };
  }

  if (path.startsWith('/platform/digital-city/')) {
    const id = decodeURIComponent(path.split('/').pop() || '');
    const target = Object.values(db.users).find((u: any) => u.uid === id || u.aiId === id.toUpperCase()) as any;
    if (!target) {
      throw new Error('المستخدم غير موجود في المدينة الرقمية.');
    }
    return {
      profile: target,
      files: db.files.filter((f: any) => f.ownerUid === target.uid),
      posts: db.posts.filter((p: any) => p.authorUid === target.uid),
      certificates: db.certificates.filter((c: any) => c.userId === target.uid),
    };
  }

  if (path === '/platform/search') {
    const q = (parsed.searchParams.get('q') || '').toLowerCase();
    return {
      courses: db.courses.filter((c: any) => `${c.title} ${c.subject}`.toLowerCase().includes(q)),
      exams: db.exams.filter((e: any) => `${e.title} ${e.subject}`.toLowerCase().includes(q)),
      files: db.files.filter((f: any) => `${f.title} ${f.textPreview || ''}`.toLowerCase().includes(q)),
      users: Object.values(db.users).filter((u: any) => `${u.displayName} ${u.aiId}`.toLowerCase().includes(q)),
      tournaments: db.tournaments.filter((t: any) => t.title.toLowerCase().includes(q)),
    };
  }

  // ==================== EDUCATION ====================
  if (path === '/platform/education/overview') {
    return {
      subjects: db.subjects || [],
      courses: db.courses,
      assignments: db.assignments,
      exams: (db.exams || []).map((e: any) => ({
        id: e.id,
        title: e.title,
        subject: e.subject,
        stage: e.stage,
        category: e.category,
        durationMinutes: e.durationMinutes,
        createdAt: e.createdAt,
      })),
      submissions: db.submissions,
      dailyChallenges: db.dailyChallenges,
      studySessions: db.studySessions,
      certificates: db.certificates,
    };
  }
  if (path === '/platform/education/subjects' && method === 'POST') {
    requireStaffStatic();
    const name = String(body.name || '').trim().normalize('NFC').slice(0, 80);
    if (name.length < 2) throw new Error('اسم المادة الدراسية مطلوب (حرفان فأكثر).');
    db.subjects = Array.isArray(db.subjects) ? db.subjects : [];
    if (db.subjects.some((s: any) => String(s.name || '').toLowerCase() === name.toLowerCase())) {
      throw new Error('هذه المادة مضافة بالفعل.');
    }
    const safeCover = body.coverImageUrl ? sanitizeMediaSrc(body.coverImageUrl) : '';
    const subject = {
      id: `sub_${Date.now()}`,
      name,
      stage: String(body.stage || 'الكل'),
      grade: String(body.grade || 'جميع الصفوف'),
      bacTrack: String(body.bacTrack || 'جميع المسالك'),
      description: String(body.description || ''),
      accentColor: String(body.accentColor || '#0F766E'),
      coverImageUrl: safeCover,
      authorUid: currentUid,
      authorName: currentUser?.displayName || 'المعلم',
      createdAt: new Date().toISOString(),
    };
    db.subjects.push(subject);
    saveStaticDB(db);
    return { subject, subjects: db.subjects };
  }
  if (path.startsWith('/platform/education/subjects/') && method === 'DELETE') {
    requireStaffStatic();
    const sid = path.split('/').pop();
    db.subjects = (db.subjects || []).filter((s: any) => s.id !== sid);
    saveStaticDB(db);
    return { deleted: true, subjects: db.subjects };
  }
  if (path === '/platform/education/courses' && method === 'POST') {
    requireStaffStatic();
    const safeThumb = body.thumbnailUrl ? sanitizeMediaSrc(body.thumbnailUrl) : '';
    const safeVideo = body.videoUrl ? sanitizeHttpUrl(body.videoUrl, true) : '';
    const safeImages = Array.isArray(body.lessonImages)
      ? body.lessonImages.slice(0, 12).map((u: string) => sanitizeMediaSrc(u)).filter(Boolean)
      : [];
    const course = {
      id: `course_${Date.now()}`,
      title: String(body.title || '').trim(),
      stage: String(body.stage || 'الثانية باكالوريا'),
      grade: String(body.grade || 'الثانية باكالوريا'),
      bacTrack: String(body.bacTrack || body.grade || 'جميع المسالك'),
      subject: String(body.subject || body.title || 'عام'),
      level: body.level || 'متوسط',
      description: String(body.description || ''),
      thumbnailUrl: safeThumb,
      authorUid: currentUid,
      authorName: currentUser?.displayName || 'الإدارة',
      enrolledUids: currentUid ? [currentUid] : [],
      ratingAvg: 5,
      ratingCount: 0,
      units: [
        {
          id: `unit_${Date.now()}`,
          title: body.unitTitle || 'الوحدة الأولى: المدخل التأسيسي',
          lessons: body.lessonTitle
            ? [
                {
                  id: `les_${Date.now()}`,
                  title: body.lessonTitle,
                  durationMin: Number(body.durationMin) || 15,
                  videoUrl: safeVideo,
                  thumbnailUrl: safeThumb,
                  images: safeImages,
                  summary: body.lessonSummary || 'ملخص وشرح الدرس.',
                  mindMap: { root: body.lessonTitle, branches: [{ label: 'الأفكار الرئيسية', children: ['المفهوم الأساسي', 'التطبيق العملي'] }] },
                  flashcards: [{ front: `ما محور درس ${body.lessonTitle}؟`, back: body.lessonSummary || 'فهم القاعدة الأساسية.' }],
                  attachments: [],
                  archived: false,
                },
              ]
            : [],
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.courses.unshift(course);
    saveStaticDB(db);
    return { course };
  }
  if (path.startsWith('/platform/education/courses/') && path.split('/').length === 5 && method === 'PATCH') {
    requireStaffStatic();
    const cid = path.split('/')[4];
    const course = db.courses.find((c: any) => c.id === cid);
    if (!course) throw new Error('الكورس غير موجود.');
    if (typeof body.title === 'string' && body.title.trim()) course.title = body.title.trim();
    if (typeof body.stage === 'string' && body.stage.trim()) course.stage = body.stage.trim();
    if (typeof body.grade === 'string' && body.grade.trim()) course.grade = body.grade.trim();
    if (typeof body.bacTrack === 'string' && body.bacTrack.trim()) course.bacTrack = body.bacTrack.trim();
    if (typeof body.subject === 'string' && body.subject.trim()) course.subject = body.subject.trim();
    if (typeof body.level === 'string' && body.level.trim()) course.level = body.level.trim();
    if (typeof body.description === 'string') course.description = body.description.trim();
    if (body.thumbnailUrl !== undefined) course.thumbnailUrl = body.thumbnailUrl ? sanitizeMediaSrc(body.thumbnailUrl) : '';
    course.updatedAt = new Date().toISOString();
    saveStaticDB(db);
    return { course };
  }
  if (path.startsWith('/platform/education/courses/') && path.endsWith('/units/reorder') && method === 'PATCH') {
    requireStaffStatic();
    const cid = path.split('/')[4];
    const course = db.courses.find((c: any) => c.id === cid);
    if (!course) throw new Error('الكورس غير موجود.');
    const unitIds: string[] = Array.isArray(body.unitIds) ? body.unitIds.map(String) : [];
    const byId = new Map((course.units || []).map((u: any) => [u.id, u]));
    const reordered: any[] = [];
    for (const uid of unitIds) {
      const found = byId.get(uid);
      if (found) {
        reordered.push(found);
        byId.delete(uid);
      }
    }
    for (const leftover of byId.values()) reordered.push(leftover);
    course.units = reordered;
    course.updatedAt = new Date().toISOString();
    saveStaticDB(db);
    return { course };
  }
  if (path.startsWith('/platform/education/courses/') && path.endsWith('/units') && method === 'POST') {
    requireStaffStatic();
    const cid = path.split('/')[4];
    const course = db.courses.find((c: any) => c.id === cid);
    if (!course) throw new Error('الكورس غير موجود.');
    const unit = { id: `unit_${Date.now()}`, title: String(body.title || 'وحدة جديدة').trim(), lessons: [] };
    course.units = course.units || [];
    course.units.push(unit);
    course.updatedAt = new Date().toISOString();
    saveStaticDB(db);
    return { course, unit };
  }
  if (path.startsWith('/platform/education/courses/') && path.includes('/units/') && method === 'PATCH') {
    requireStaffStatic();
    const parts = path.split('/');
    const cid = parts[4];
    const unitId = parts[6];
    const course = db.courses.find((c: any) => c.id === cid);
    const unit = course?.units?.find((u: any) => u.id === unitId);
    if (!unit) throw new Error('الوحدة غير موجودة.');
    if (body.title) unit.title = String(body.title).trim();
    saveStaticDB(db);
    return { course, unit };
  }
  if (path.startsWith('/platform/education/courses/') && path.includes('/units/') && method === 'DELETE') {
    requireStaffStatic();
    const parts = path.split('/');
    const cid = parts[4];
    const unitId = parts[6];
    const course = db.courses.find((c: any) => c.id === cid);
    if (course) {
      course.units = (course.units || []).filter((u: any) => u.id !== unitId);
      saveStaticDB(db);
    }
    return { course, deleted: true };
  }
  if (path.startsWith('/platform/education/courses/') && path.endsWith('/enroll') && method === 'POST') {
    const cid = path.split('/')[4];
    const course = db.courses.find((c: any) => c.id === cid);
    if (course && currentUid) {
      course.enrolledUids = course.enrolledUids || [];
      if (!course.enrolledUids.includes(currentUid)) course.enrolledUids.push(currentUid);
      saveStaticDB(db);
    }
    return { course };
  }
  if (path.startsWith('/platform/education/courses/') && path.endsWith('/lessons') && method === 'POST') {
    requireStaffStatic();
    const cid = path.split('/')[4];
    const course = db.courses.find((c: any) => c.id === cid);
    if (!course) throw new Error('الكورس غير موجود.');
    course.units = course.units || [];
    let unit = body.unitId ? course.units.find((u: any) => u.id === body.unitId) : course.units[0];
    if (body.newUnitTitle) {
      unit = { id: `unit_${Date.now()}`, title: body.newUnitTitle, lessons: [] };
      course.units.push(unit);
    }
    if (!unit) {
      unit = { id: `unit_${Date.now()}`, title: 'الوحدة الأولى', lessons: [] };
      course.units.push(unit);
    }
    const safeVideo = body.videoUrl ? sanitizeHttpUrl(body.videoUrl, true) : '';
    const safeThumb = body.thumbnailUrl ? sanitizeMediaSrc(body.thumbnailUrl) : (course.thumbnailUrl || '');
    const safeImages = Array.isArray(body.images)
      ? body.images.slice(0, 12).map((u: string) => sanitizeMediaSrc(u)).filter(Boolean)
      : [];
    const lesson = {
      id: `les_${Date.now()}`,
      title: body.title,
      durationMin: Number(body.durationMin) || 15,
      videoUrl: safeVideo,
      thumbnailUrl: safeThumb,
      images: safeImages,
      summary: body.summary || 'شرح الدرس.',
      mindMap: { root: body.title, branches: [{ label: 'محاور الدرس', children: ['الفكرة الأساسية', 'أمثلة'] }] },
      flashcards: [{ front: `ما أهم نقطة في ${body.title}؟`, back: body.summary || 'تطبيق القاعدة.' }],
      attachments: [],
      archived: false,
    };
    unit.lessons.push(lesson);
    saveStaticDB(db);
    return { course, lesson };
  }
  if (path.startsWith('/platform/education/courses/') && path.endsWith('/lessons/reorder') && method === 'PATCH') {
    requireStaffStatic();
    const cid = path.split('/')[4];
    const course = db.courses.find((c: any) => c.id === cid);
    if (!course) throw new Error('الكورس غير موجود.');
    const unit = (course.units || []).find((u: any) => u.id === body.unitId);
    if (!unit) throw new Error('الوحدة غير موجودة.');
    const byId = new Map((unit.lessons || []).map((l: any) => [l.id, l]));
    const reordered: any[] = [];
    for (const lid of Array.isArray(body.lessonIds) ? body.lessonIds.map(String) : []) {
      const found = byId.get(lid);
      if (found) {
        reordered.push(found);
        byId.delete(lid);
      }
    }
    for (const leftover of byId.values()) reordered.push(leftover);
    unit.lessons = reordered;
    course.updatedAt = new Date().toISOString();
    saveStaticDB(db);
    return { course, unit };
  }
  if (path.startsWith('/platform/education/courses/') && path.includes('/lessons/') && method === 'PATCH') {
    requireStaffStatic();
    const parts = path.split('/');
    const cid = parts[4];
    const lid = parts[6];
    const course = db.courses.find((c: any) => c.id === cid);
    let targetLesson: any = null;
    let currentUnit: any = null;
    for (const u of course?.units || []) {
      const f = (u.lessons || []).find((l: any) => l.id === lid);
      if (f) {
        targetLesson = f;
        currentUnit = u;
        break;
      }
    }
    if (!targetLesson) throw new Error('الدرس غير موجود.');
    if (typeof body.title === 'string' && body.title.trim()) targetLesson.title = body.title.trim();
    if (typeof body.summary === 'string') targetLesson.summary = body.summary.trim();
    if (body.durationMin !== undefined) targetLesson.durationMin = Math.max(1, Number(body.durationMin) || 15);
    if (typeof body.archived === 'boolean') targetLesson.archived = body.archived;
    if (Array.isArray(body.flashcards)) targetLesson.flashcards = body.flashcards;
    if (body.videoUrl !== undefined) targetLesson.videoUrl = body.videoUrl ? sanitizeHttpUrl(body.videoUrl, true) : '';
    if (body.thumbnailUrl !== undefined) targetLesson.thumbnailUrl = body.thumbnailUrl ? sanitizeMediaSrc(body.thumbnailUrl) : '';
    if (Array.isArray(body.images)) {
      targetLesson.images = body.images.slice(0, 12).map((u: string) => sanitizeMediaSrc(u)).filter(Boolean);
    }
    if (body.unitId && currentUnit && body.unitId !== currentUnit.id) {
      const dst = (course?.units || []).find((u: any) => u.id === body.unitId);
      if (dst) {
        currentUnit.lessons = (currentUnit.lessons || []).filter((l: any) => l.id !== targetLesson.id);
        dst.lessons = dst.lessons || [];
        dst.lessons.push(targetLesson);
      }
    }
    if (course) course.updatedAt = new Date().toISOString();
    saveStaticDB(db);
    return { course, lesson: targetLesson };
  }
  if (path.startsWith('/platform/education/courses/') && path.includes('/lessons/') && method === 'DELETE') {
    requireStaffStatic();
    const parts = path.split('/');
    const cid = parts[4];
    const lid = parts[6];
    const course = db.courses.find((c: any) => c.id === cid);
    if (course) {
      for (const u of course.units || []) {
        u.lessons = (u.lessons || []).filter((l: any) => l.id !== lid);
      }
      saveStaticDB(db);
    }
    return { course, deleted: true };
  }
  if (path.startsWith('/platform/education/courses/') && method === 'DELETE') {
    requireStaffStatic();
    const cid = path.split('/')[4];
    db.courses = db.courses.filter((c: any) => c.id !== cid);
    saveStaticDB(db);
    return { deleted: true };
  }
  if (path === '/platform/education/certificates/claim' && method === 'POST') {
    const already = db.certificates.find((c: any) => c.userId === currentUid && c.courseId === body.courseId);
    if (already) return { certificate: already };
    const cert = {
      id: `cert_${Date.now()}`,
      userId: currentUid,
      userName: currentUser?.displayName || 'طالب',
      courseId: body.courseId,
      title: `شهادة إتمام كورس: ${body.courseTitle || 'كورس أكاديمي'}`,
      scoreText: '100% مكتمل',
      issuedAt: new Date().toISOString(),
    };
    db.certificates.unshift(cert);
    if (currentUser) currentUser.points += 100;
    saveStaticDB(db);
    return { certificate: cert, points: currentUser?.points || 100 };
  }
  if (path === '/platform/education/assignments' && method === 'POST') {
    requireStaffStatic();
    const assignment = { id: `assign_${Date.now()}`, ...body, dueAt: new Date(Date.now() + 7 * 86400000).toISOString() };
    db.assignments.unshift(assignment);
    saveStaticDB(db);
    return { assignment };
  }
  if (path === '/platform/education/submissions' && method === 'POST') {
    const sub = { id: `sub_${Date.now()}`, ...body, studentUid: currentUid, studentName: currentUser?.displayName || 'طالب', status: 'submitted', createdAt: new Date().toISOString() };
    db.submissions.unshift(sub);
    saveStaticDB(db);
    return { submission: sub };
  }
  if (path === '/platform/education/study-sessions' && method === 'POST' && currentUser) {
    currentUser.studyMinutes += Number(body.minutes) || 25;
    currentUser.points += 15;
    currentUser.level = Math.max(1, Math.floor(currentUser.points / 150) + 1);
    db.studySessions.unshift({ id: `sess_${Date.now()}`, userId: currentUid, ...body, createdAt: new Date().toISOString() });
    saveStaticDB(db);
    return { studyMinutes: currentUser.studyMinutes, points: currentUser.points, level: currentUser.level };
  }

  // ==================== EXAMS & FILES ====================
  if (path === '/platform/exams' && method === 'GET') {
    return { exams: db.exams, questionBank: db.questionBank, attempts: db.examAttempts, appeals: db.examAppeals };
  }
  if (path === '/platform/exams' && method === 'POST') {
    requireStaffStatic();
    const now = new Date().toISOString();
    const exam = { id: `exam_${Date.now()}`, ...body, authorUid: currentUid, authorName: currentUser?.displayName || 'الإدارة', createdAt: now, updatedAt: now };
    db.exams.unshift(exam);
    saveStaticDB(db);
    return { exam };
  }
  if (path.startsWith('/platform/exams/attempts/') && path.endsWith('/grade') && method === 'POST') {
    requireStaffStatic();
    const attemptId = path.split('/')[4];
    const attempt = db.examAttempts.find((a: any) => a.id === attemptId);
    if (!attempt) throw new Error('محاولة الامتحان غير موجودة.');
    const questionScores = body.questionScores || {};
    let total = 0;
    attempt.breakdown = (attempt.breakdown || []).map((item: any) => {
      const qEntry = questionScores[item.questionId];
      if (item.type === 'essay' || item.pendingManual || qEntry) {
        const maxPts = Math.max(1, Number(item.max) || 1);
        const earned = Math.min(maxPts, Math.max(0, Number(qEntry?.score ?? item.earned ?? 0) || 0));
        total += earned;
        return {
          ...item,
          earned,
          pendingManual: false,
          teacherFeedback: String(qEntry?.feedback ?? item.teacherFeedback ?? ''),
          isCorrect: earned >= maxPts * 0.5,
        };
      }
      total += Number(item.earned) || 0;
      return item;
    });
    attempt.score = total;
    attempt.status = 'graded';
    attempt.gradedBy = currentUser?.displayName || 'الإدارة';
    attempt.generalNote = String(body.generalNote || '');
    attempt.updatedAt = new Date().toISOString();
    saveStaticDB(db);
    return { attempt };
  }
  if (path.startsWith('/platform/exams/') && path.split('/').length === 4 && method === 'PATCH') {
    requireStaffStatic();
    const examId = path.split('/')[3];
    const exam = db.exams.find((e: any) => e.id === examId);
    if (!exam) throw new Error('الامتحان غير موجود.');
    Object.assign(exam, body, { id: exam.id, updatedAt: new Date().toISOString() });
    saveStaticDB(db);
    return { exam };
  }
  if (path.startsWith('/platform/exams/') && path.split('/').length === 4 && method === 'DELETE') {
    requireStaffStatic();
    const examId = path.split('/')[3];
    db.exams = db.exams.filter((e: any) => e.id !== examId);
    saveStaticDB(db);
    return { deleted: true, id: examId };
  }
  if (path.startsWith('/platform/exams/') && path.endsWith('/submit')) {
    const examId = path.split('/')[3];
    const exam = db.exams.find((e: any) => e.id === examId);
    const answerImages = body.answerImages || {};
    let score = 0;
    let maxScore = 0;
    let hasEssay = false;
    const breakdown: any[] = [];
    for (const sec of exam?.sections || []) {
      for (const q of sec.questions || []) {
        const pts = Number(q.points) || 1;
        maxScore += pts;
        const userAns = String(body.answers?.[q.id] || '').trim();
        const userImageAns = answerImages[q.id] ? sanitizeMediaSrc(answerImages[q.id]) : '';
        if (q.type === 'essay') {
          hasEssay = true;
          breakdown.push({
            questionId: q.id,
            prompt: q.prompt,
            questionImageUrl: q.questionImageUrl || '',
            type: q.type,
            userAns,
            userImageAns,
            correctAnswer: q.correctAnswer || '',
            modelAnswerImageUrl: q.modelAnswerImageUrl || '',
            earned: 0,
            max: pts,
            pendingManual: true,
          });
        } else {
          const isCorrect = userAns.toLowerCase() === String(q.correctAnswer || '').trim().toLowerCase();
          if (isCorrect) score += pts;
          breakdown.push({
            questionId: q.id,
            prompt: q.prompt,
            questionImageUrl: q.questionImageUrl || '',
            type: q.type,
            userAns,
            userImageAns,
            correctAnswer: q.correctAnswer,
            modelAnswerImageUrl: q.modelAnswerImageUrl || '',
            earned: isCorrect ? pts : 0,
            max: pts,
            isCorrect,
          });
        }
      }
    }
    const attempt = {
      id: `att_${Date.now()}`,
      examId,
      examTitle: exam?.title || 'امتحان',
      subject: exam?.subject || 'عام',
      userId: currentUid,
      userName: currentUser?.displayName || 'طالب',
      userAiId: currentUser?.aiId || '',
      answers: body.answers || {},
      answerImages,
      score,
      maxScore,
      breakdown,
      status: hasEssay ? 'pending_grading' : 'graded',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.examAttempts.unshift(attempt);
    saveStaticDB(db);
    return { attempt };
  }

  if (path === '/files' && method === 'GET') {
    const bacTrack = parsed.searchParams.get('bacTrack') || '';
    const filtered = (db.files || []).filter((f: any) => {
      if (bacTrack && bacTrack !== 'الكل' && (f.bacTrack || 'جميع المسالك') !== bacTrack) return false;
      return true;
    });
    return { files: filtered, folders: db.folders, total: filtered.length };
  }
  if (path === '/files/folders' && method === 'POST') {
    requireStaffStatic();
    const folder = { id: `fld_${Date.now()}`, name: body.name, ownerUid: currentUid };
    db.folders.push(folder);
    saveStaticDB(db);
    return { folder };
  }
  if (path === '/files/upload' && method === 'POST') {
    requireStaffStatic();
    const id = `file_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const isUrl = Boolean(body.externalUrl || body.sourceType === 'url');
    const safeUrl = isUrl ? sanitizeHttpUrl(body.externalUrl, false) : '';
    if (isUrl && !safeUrl) {
      throw new Error('الرابط المباشر غير صالح. يجب أن يبدأ بـ https:// أو http://.');
    }
    const safeThumb = body.thumbnailUrl ? sanitizeMediaSrc(body.thumbnailUrl) : '';
    const inferred = isUrl ? inferExternalMediaMeta(safeUrl) : { mimeType: body.mimeType, category: body.category };
    const downloadUrl = isUrl ? safeUrl : (body.externalLocalUrl || `data:${body.mimeType};base64,${body.base64Data || ''}`);
    const sizeBytes = isUrl ? 0 : (Number(body.sizeBytes) || Math.round((String(body.base64Data || '').length * 3) / 4));
    const record = {
      id,
      title: body.title,
      fileName: body.fileName || body.title,
      sourceType: isUrl ? 'url' : 'upload',
      category: body.category || inferred.category,
      stage: body.stage || 'الثانية باكالوريا',
      bacTrack: body.bacTrack || 'جميع المسالك',
      folderId: body.folderId || 'folder_root',
      mimeType: body.mimeType || inferred.mimeType,
      sizeBytes,
      textPreview: body.textContent || '',
      thumbnailUrl: safeThumb,
      ownerUid: currentUid,
      ownerName: currentUser?.displayName || 'مستخدم',
      visibility: body.visibility || 'public',
      favoritedBy: [],
      downloadsCount: 0,
      downloadUrl,
      createdAt: new Date().toISOString(),
    };
    db.files.unshift(record);
    saveStaticDB(db);
    return { file: record };
  }
  if (path.startsWith('/files/') && path.endsWith('/favorite')) {
    const fileId = path.split('/')[2];
    const f = db.files.find((x: any) => x.id === fileId);
    if (f) {
      f.favoritedBy = f.favoritedBy || [];
      const idx = f.favoritedBy.indexOf(currentUid);
      if (idx >= 0) f.favoritedBy.splice(idx, 1);
      else f.favoritedBy.push(currentUid);
      saveStaticDB(db);
    }
    return { ok: true };
  }
  if (path.startsWith('/files/') && method === 'PATCH') {
    requireStaffStatic();
    const fileId = path.split('/')[2];
    const f = db.files.find((x: any) => x.id === fileId);
    if (f) {
      if (typeof body.title === 'string' && body.title.trim()) f.title = body.title.trim();
      if (body.visibility === 'public' || body.visibility === 'private') f.visibility = body.visibility;
      if (typeof body.category === 'string' && body.category.trim()) f.category = body.category.trim();
      if (typeof body.bacTrack === 'string' && body.bacTrack.trim()) f.bacTrack = body.bacTrack.trim();
      if (typeof body.thumbnailUrl === 'string') f.thumbnailUrl = sanitizeMediaSrc(body.thumbnailUrl);
      saveStaticDB(db);
    }
    return { file: f };
  }
  if (path.startsWith('/files/') && method === 'DELETE') {
    requireStaffStatic();
    const fileId = path.split('/')[2];
    db.files = db.files.filter((x: any) => x.id !== fileId);
    saveStaticDB(db);
    return { deleted: true };
  }

  // ==================== GAMES ====================
  if (path === '/platform/games/overview') {
    const leaderboard = Object.values(db.users).sort((a: any, b: any) => b.points - a.points).slice(0, 15);
    return { leaderboard, tournaments: db.tournaments, matches: db.gameMatches, rewardShop: db.rewardShop };
  }
  if (path === '/platform/games/score' && method === 'POST' && currentUser) {
    currentUser.points += Number(body.scoreEarned) || 10;
    currentUser.level = Math.max(1, Math.floor(currentUser.points / 150) + 1);
    db.gameMatches.unshift({ id: `m_${Date.now()}`, gameType: body.gameType, playerName: currentUser.displayName, scoreEarned: body.scoreEarned });
    saveStaticDB(db);
    return { points: currentUser.points, level: currentUser.level, badges: currentUser.badges };
  }
  if (path === '/platform/games/tournaments' && method === 'POST') {
    const t = { id: `t_${Date.now()}`, title: body.title, mode: body.mode || 'teams', status: 'open', participants: [currentUser?.displayName || 'مشارك'], teams: [{ name: 'الفريق الأول', members: [currentUser?.displayName || 'مشارك'] }, { name: 'الفريق الثاني', members: [] }] };
    db.tournaments.unshift(t);
    saveStaticDB(db);
    return { tournament: t };
  }
  if (path.startsWith('/platform/games/tournaments/') && path.endsWith('/join')) {
    const tid = path.split('/')[4];
    const t = db.tournaments.find((x: any) => x.id === tid);
    if (t && currentUser && !t.participants.includes(currentUser.displayName)) {
      t.participants.push(currentUser.displayName);
      saveStaticDB(db);
    }
    return { tournament: t };
  }
  if (path === '/platform/games/shop/buy' && method === 'POST' && currentUser) {
    const rw = db.rewardShop.find((r: any) => r.id === body.rewardId);
    if (!rw || currentUser.points < rw.cost) throw new Error('نقاطك غير كافية.');
    currentUser.points -= rw.cost;
    currentUser.ownedRewards.push(rw.id);
    currentUser.badges.push(rw.name);
    saveStaticDB(db);
    return { points: currentUser.points, ownedRewards: currentUser.ownedRewards, badges: currentUser.badges };
  }

  // ==================== COMMUNITY & ADMIN ====================
  if (path === '/platform/community/overview') {
    const sortedPosts = [...(db.posts || [])].sort((a: any, b: any) => {
      if (Boolean(b.isPinned) !== Boolean(a.isPinned)) return b.isPinned ? 1 : -1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return { posts: sortedPosts, conversations: db.conversations, messages: db.messages, friendships: db.friendships, notifications: db.notifications, calendarEvents: db.calendarEvents };
  }
  if (path === '/platform/community/posts' && method === 'POST') {
    const safeImage = body.imageUrl ? sanitizeMediaSrc(body.imageUrl) : '';
    const post = {
      id: `post_${Date.now()}`,
      authorUid: currentUid,
      authorName: currentUser?.displayName || 'عضو',
      authorAiId: currentUser?.aiId || '',
      authorTier: currentUser?.tier ?? 0,
      authorRoleName: currentUser?.roleName || 'طالب / عضو',
      category: body.category || 'نقاش عام',
      imageUrl: safeImage,
      isPinned: false,
      content: body.content || 'مشاركة صورة',
      likes: [],
      comments: [],
      createdAt: new Date().toISOString(),
    };
    db.posts.unshift(post);
    saveStaticDB(db);
    return { post };
  }
  if (path.startsWith('/platform/community/posts/') && path.endsWith('/pin') && method === 'POST') {
    requireStaffStatic();
    const pid = path.split('/')[4];
    const post = db.posts.find((p: any) => p.id === pid);
    if (post) {
      post.isPinned = !post.isPinned;
      saveStaticDB(db);
    }
    return { post };
  }
  if (path.startsWith('/platform/community/posts/') && method === 'DELETE') {
    const pid = path.split('/')[4];
    const target = db.posts.find((p: any) => p.id === pid);
    if (target && target.authorUid !== currentUid && !isStaff) {
      throw new Error('يمكن لصاحب المنشور أو الإدارة فقط حذفه.');
    }
    db.posts = db.posts.filter((p: any) => p.id !== pid);
    saveStaticDB(db);
    return { deleted: true };
  }
  if (path === '/platform/community/conversations' && method === 'POST') {
    if (!body.name || !String(body.name).trim()) {
      throw new Error('اسم المحادثة أو القناة مطلوب.');
    }
    if (body.type === 'channel' && !isStaff) {
      throw new Error('إنشاء القنوات الإعلانية يتطلب صلاحية المالك أو مشرف.');
    }
    const conv = {
      id: `conv_${Date.now()}`,
      type: body.type === 'channel' ? 'channel' : 'group',
      name: String(body.name).trim(),
      subject: String(body.subject || 'عام').trim(),
      participants: [currentUid],
      createdBy: currentUid,
      createdAt: new Date().toISOString(),
    };
    db.conversations.push(conv);
    db.messages[conv.id] = [];
    saveStaticDB(db);
    return { conversation: conv };
  }
  if (path.startsWith('/platform/community/rooms/') && path.endsWith('/messages') && method === 'GET') {
    const roomId = path.split('/')[4];
    const room = (db.conversations || []).find((c: any) => c.id === roomId);
    if (!room) throw new Error('غرفة المحادثة غير موجودة.');
    return { room, messages: (db.messages?.[roomId] || []).slice(-100) };
  }
  if (path.startsWith('/platform/community/rooms/') && path.endsWith('/messages') && method === 'POST') {
    const roomId = path.split('/')[4];
    const room = (db.conversations || []).find((c: any) => c.id === roomId);
    if (!room) throw new Error('غرفة المحادثة غير موجودة.');
    if (room.type === 'channel' && !isStaff) {
      throw new Error('النشر في القنوات الرسمية مخصص للمالك والمشرفين فقط.');
    }
    const text = String(body.text || '').trim();
    const imageUrl = body.imageUrl ? sanitizeMediaSrc(body.imageUrl) : '';
    const fileRecord = body.attachmentFileId ? (db.files || []).find((f: any) => f.id === body.attachmentFileId) : null;
    if (!text && !imageUrl && !fileRecord) {
      throw new Error('يرجى كتابة رسالة أو إرفاق صورة أو ملف قبل الإرسال.');
    }
    const msg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderUid: currentUid,
      senderName: currentUser?.displayName || 'عضو',
      senderAiId: currentUser?.aiId || '',
      senderTier: currentUser?.tier ?? 0,
      senderRoleName: currentUser?.roleName || 'طالب / عضو',
      text,
      imageUrl: imageUrl || null,
      attachmentFileId: fileRecord?.id || null,
      attachmentTitle: fileRecord?.title || body.attachmentTitle || null,
      createdAt: new Date().toISOString(),
    };
    db.messages = db.messages || {};
    db.messages[roomId] = db.messages[roomId] || [];
    db.messages[roomId].push(msg);
    saveStaticDB(db);
    return { message: msg, messages: db.messages[roomId].slice(-100) };
  }
  if (path.startsWith('/platform/community/rooms/') && path.includes('/messages/') && method === 'DELETE') {
    const parts = path.split('/');
    const roomId = parts[4];
    const msgId = parts[6];
    const list = db.messages?.[roomId] || [];
    const target = list.find((m: any) => m.id === msgId);
    if (target && target.senderUid !== currentUid && !isStaff) {
      throw new Error('يمكن لصاحب الرسالة أو المشرفين فقط حذفها.');
    }
    db.messages[roomId] = list.filter((m: any) => m.id !== msgId);
    saveStaticDB(db);
    return { deleted: true, messages: db.messages[roomId].slice(-100) };
  }
  if (path.startsWith('/platform/community/notifications/') && path.endsWith('/read') && method === 'PATCH') {
    const notifId = path.split('/')[4];
    const target = (db.notifications || []).find((n: any) => n.id === notifId && (n.recipientUid === currentUid || n.userId === currentUid));
    if (target) {
      target.isRead = true;
      saveStaticDB(db);
    }
    return { ok: true, notification: target || null };
  }
  if (path === '/platform/community/notifications/read-all' && method === 'POST') {
    for (const n of db.notifications || []) {
      if (n.recipientUid === currentUid || n.userId === currentUid) n.isRead = true;
    }
    saveStaticDB(db);
    return { ok: true };
  }
  if (path === '/platform/community/calendar' && method === 'POST') {
    const ev = { id: `cal_${Date.now()}`, ...body };
    db.calendarEvents.unshift(ev);
    saveStaticDB(db);
    return { event: ev };
  }
  if (path === '/platform/support/live' && method === 'GET') {
    db.supportThreads = db.supportThreads || {};
    if (isStaff) {
      const reqUid = parsed.searchParams.get('uid') || '';
      const threads = Object.values(db.supportThreads).sort(
        (a: any, b: any) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
      const active: any = reqUid ? db.supportThreads[reqUid] || null : threads[0] || null;
      if (active && active.unreadForStaff > 0) {
        active.unreadForStaff = 0;
        saveStaticDB(db);
      }
      return { isStaff: true, threads, thread: active };
    }
    let thread = db.supportThreads[currentUid];
    if (!thread) {
      const now = new Date().toISOString();
      thread = {
        uid: currentUid,
        userName: currentUser?.displayName || 'طالب',
        userAiId: currentUser?.aiId || '',
        bacTrack: currentUser?.bacTrack || 'الثانية باكالوريا',
        topic: 'استفسار ودعم مباشر',
        status: 'open',
        unreadForStaff: 0,
        unreadForUser: 0,
        createdAt: now,
        updatedAt: now,
        messages: [],
      };
      db.supportThreads[currentUid] = thread;
      saveStaticDB(db);
    } else if (thread.unreadForUser > 0) {
      thread.unreadForUser = 0;
      saveStaticDB(db);
    }
    return { isStaff: false, thread, threads: [thread] };
  }
  if (path === '/platform/support/live/message' && method === 'POST') {
    db.supportThreads = db.supportThreads || {};
    const now = new Date().toISOString();
    const resolvedUid = isStaff && body.targetUid ? String(body.targetUid) : currentUid;
    let thread = db.supportThreads[resolvedUid];
    if (!thread) {
      const tu = db.users[resolvedUid] || currentUser;
      thread = {
        uid: resolvedUid,
        userName: tu?.displayName || 'طالب',
        userAiId: tu?.aiId || '',
        bacTrack: tu?.bacTrack || 'الثانية باكالوريا',
        topic: body.topic || 'استفسار ودعم مباشر',
        status: 'open',
        unreadForStaff: 0,
        unreadForUser: 0,
        createdAt: now,
        updatedAt: now,
        messages: [],
      };
      db.supportThreads[resolvedUid] = thread;
    }
    const isStaffReply = isStaff && resolvedUid !== currentUid;
    const msg = {
      id: `sup_${Date.now()}`,
      senderUid: currentUid,
      senderName: currentUser?.displayName || 'عضو',
      senderAiId: currentUser?.aiId || '',
      senderTier: currentUser?.tier ?? 0,
      isStaffReply,
      text: String(body.text || '').trim() || 'مرفق توضيحي',
      attachments: Array.isArray(body.attachments) ? body.attachments : [],
      createdAt: now,
    };
    thread.messages.push(msg);
    thread.updatedAt = now;
    if (isStaffReply) {
      thread.unreadForUser = (thread.unreadForUser || 0) + 1;
      thread.unreadForStaff = 0;
      db.notifications.unshift({
        id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        recipientUid: resolvedUid,
        title: 'رد جديد من الدعم الفني',
        body: msg.text.slice(0, 240),
        category: 'support',
        priority: 'important',
        linkSection: 'support',
        senderName: currentUser?.displayName || 'الدعم الفني',
        isRead: false,
        createdAt: now,
      });
    } else {
      thread.status = 'open';
      thread.unreadForStaff = (thread.unreadForStaff || 0) + 1;
      thread.unreadForUser = 0;
    }
    saveStaticDB(db);
    return { thread, message: msg };
  }
  if (path.startsWith('/platform/support/live/') && path.endsWith('/status') && method === 'PATCH') {
    db.supportThreads = db.supportThreads || {};
    const targetUid = path.split('/')[4];
    const thread = db.supportThreads[targetUid];
    if (thread) {
      thread.status = body.status === 'resolved' ? 'resolved' : 'open';
      thread.updatedAt = new Date().toISOString();
      saveStaticDB(db);
    }
    return { thread };
  }
  if (path === '/platform/my-reports') {
    const items = [...db.reports, ...db.suggestions]
      .filter((r: any) => !currentUid || r.reporterUid === currentUid)
      .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return { tickets: items };
  }
  if (path === '/platform/reports' && method === 'POST') {
    const item = {
      id: `rep_${Date.now()}`,
      reporterUid: currentUid,
      reporterName: currentUser?.displayName || 'عضو',
      reporterAiId: currentUser?.aiId || '',
      category: body.category || 'مشكلة تقنية',
      priority: body.priority || 'normal',
      ...body,
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    if (body.kind === 'suggestion') db.suggestions.unshift(item);
    else db.reports.unshift(item);
    saveStaticDB(db);
    return { item };
  }
  if (path === '/platform/admin/dashboard') {
    requireStaffStatic();
    const usersArr = Object.values(db.users) as any[];
    const threadsList = Object.values(db.supportThreads || {}) as any[];
    const arabicMonths = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    const nowDate = new Date();
    const monthlySeries = Array.from({ length: 5 }, (_, idx) => {
      const d = new Date(nowDate.getFullYear(), nowDate.getMonth() - (4 - idx), 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const usersCount = usersArr.filter((u) => String(u.createdAt || '').startsWith(key)).length;
      const coursesAdded = (db.courses || []).filter((c: any) => String(c.createdAt || '').startsWith(key)).length;
      const attemptsCount = (db.examAttempts || []).filter((a: any) => String(a.createdAt || '').startsWith(key)).length;
      return { monthKey: key, label: arabicMonths[d.getMonth()], usersCount, coursesAdded, attemptsCount, activityTotal: usersCount + coursesAdded + attemptsCount };
    });
    const coursePerformance = (db.courses || []).slice(0, 6).map((c: any) => ({
      id: c.id,
      title: c.title,
      subject: c.subject || c.stage || 'عام',
      enrolledCount: Array.isArray(c.enrolledUids) ? c.enrolledUids.length : 0,
      lessonsCount: (c.units || []).reduce((acc: number, u: any) => acc + (u.lessons?.length || 0), 0),
      ratingAvg: Number(c.ratingAvg || 5),
    }));
    const recentUsers = [...usersArr]
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
      .slice(0, 6);
    return {
      metrics: {
        totalUsers: usersArr.length,
        activeUsers: usersArr.filter((u) => !u.isSuspended).length,
        teachersCount: usersArr.filter((u) => u.isTeacher).length,
        moderatorsCount: usersArr.filter((u) => u.tier >= 1 && u.tier <= 10).length,
        coursesCount: (db.courses || []).length,
        assignmentsCount: (db.assignments || []).length,
        certificatesCount: (db.certificates || []).length,
        filesCount: db.files.length,
        totalStorageBytes: usersArr.reduce((acc, u) => acc + (u.storageUsedBytes || 0), 0),
        examsCount: db.exams.length,
        todayAiCalls: 0,
        openSupportCount: threadsList.filter((t) => t.status === 'open').length,
        resolvedSupportCount: threadsList.filter((t) => t.status === 'resolved').length,
        supportThreadsCount: threadsList.length,
        monthlySeries,
        coursePerformance,
        recentUsers,
      },
      users: usersArr,
      roles: Object.values(db.roles),
      reports: db.reports,
      suggestions: db.suggestions,
      banners: Array.isArray(db.banners) ? db.banners : [],
      auditLogs: db.auditLogs,
      ownerPinConfigured: false,
    };
  }
  if (path === '/platform/admin/users/promote' && method === 'POST') {
    const callerIsOwner =
      currentUser?.tier === 1 || String(currentUser?.email || '').toLowerCase() === OWNER_EMAIL;
    if (!callerIsOwner && !isStaff) {
      throw new Error('حماية إدارية: ترقية المشرفين مخصصة للمالك أو من لديه صلاحية تعيين المشرفين.');
    }
    const rawIdent = String(body.identifier || '').trim();
    if (rawIdent.length < 2) {
      throw new Error('يرجى إدخال البريد الإلكتروني أو معرّف AI ID للمستخدم المراد ترقيته.');
    }
    const normLower = rawIdent.toLowerCase();
    const normUpper = rawIdent.toUpperCase();
    let target = (db.users[rawIdent] ||
      Object.values(db.users).find(
        (u: any) =>
          (u.email || '').toLowerCase() === normLower ||
          (u.aiId || '').toUpperCase() === normUpper ||
          (u.username || '').toLowerCase() === normLower
      )) as any;

    if (target && (target.tier === 1 || String(target.email || '').toLowerCase() === OWNER_EMAIL)) {
      throw new Error('حماية إدارية: لا يمكن تعديل صلاحيات المالك الرئيسي.');
    }
    let createdPreProvisioned = false;
    if (!target) {
      const looksLikeEmail = normLower.includes('@') && normLower.includes('.');
      const looksLikeAiId = /^MNR-\d{4,10}$/i.test(rawIdent);
      if (!looksLikeEmail && !looksLikeAiId) {
        throw new Error('لم يتم العثور على هذا المستخدم. أدخل بريداً إلكترونياً صحيحاً أو معرّف AI ID.');
      }
      const uid = `usr_${Date.now()}`;
      const aiId = looksLikeAiId ? normUpper : `MNR-${Math.floor(100000 + Math.random() * 899999)}`;
      const email = looksLikeEmail ? normLower : `${aiId.toLowerCase()}@aiid.almanara.local`;
      const fallbackName = String(body.displayName || '').trim() || (looksLikeEmail ? email.split('@')[0] : aiId);
      target = {
        uid,
        email,
        aiId,
        username: generateUniqueUsernameStatic(fallbackName, db),
        displayName: fallbackName,
        bacTrack: 'جميع المسالك',
        avatarUrl: '',
        coverUrl: '/src/assets/images/digital_city_cover_1797110255819.jpg',
        bio: 'مشرف في منصة المنارة الشاملة',
        tier: 0,
        isTeacher: false,
        roleName: 'طالب / عضو',
        isVerified: true,
        isSuspended: false,
        points: 100,
        level: 2,
        studyMinutes: 0,
        quranHifzCount: 0,
        privacyLevel: 'public',
        badges: ['كادر الإشراف'],
        ownedRewards: [],
        storageUsedBytes: 0,
        storageQuotaBytes: 500 * 1024 * 1024,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.users[uid] = target;
      createdPreProvisioned = true;
    }

    const customRole = body.customRoleId ? db.roles[body.customRoleId] : null;
    const nextTier = customRole ? Math.min(10, Math.max(2, customRole.tier)) : Math.min(10, Math.max(2, Number(body.tier) || 4));
    if (!callerIsOwner && currentUser && nextTier <= currentUser.tier) {
      throw new Error('يمكنك تعيين مشرفين في درجات أقل من درجتك الإدارية فقط.');
    }
    target.tier = nextTier;
    target.customRoleId = customRole ? customRole.id : undefined;
    target.roleName = customRole
      ? customRole.name
      : (Object.values(db.roles).find((r: any) => !r.isCustom && r.tier === nextTier) as any)?.name || `مشرف درجة ${nextTier}`;
    if (typeof body.isTeacher === 'boolean') target.isTeacher = body.isTeacher;
    if (typeof body.isVerified === 'boolean') target.isVerified = body.isVerified;
    target.updatedAt = new Date().toISOString();
    db.auditLogs.unshift({
      id: `aud_${Date.now()}`,
      actorName: currentUser?.displayName || 'الإدارة',
      actorAiId: currentUser?.aiId || 'OWNER',
      action: 'PROMOTE_MODERATOR',
      details: `ترقية ${target.displayName} إلى ${target.roleName}`,
      createdAt: new Date().toISOString(),
    });
    saveStaticDB(db);
    return { user: target, createdPreProvisioned };
  }
  if (path.startsWith('/platform/admin/users/') && path.endsWith('/manage') && method === 'POST') {
    const callerIsOwner =
      currentUser?.tier === 1 || String(currentUser?.email || '').toLowerCase() === OWNER_EMAIL;
    const targetUid = path.split('/')[4];
    const target = db.users[targetUid];
    if (!target) throw new Error('المستخدم غير موجود.');
    if ((target.tier === 1 || String(target.email || '').toLowerCase() === OWNER_EMAIL) && currentUser?.uid !== target.uid) {
      throw new Error('حماية إدارية: لا يمكن المساس بحساب المالك الرئيسي.');
    }
    if (typeof body.isTeacher === 'boolean') target.isTeacher = body.isTeacher;
    if (typeof body.isVerified === 'boolean') target.isVerified = body.isVerified;
    if (typeof body.isSuspended === 'boolean') target.isSuspended = body.isSuspended;
    if (body.action === 'revoke_mod' || body.tier === 0) {
      target.tier = 0;
      target.customRoleId = undefined;
      target.roleName = 'طالب / عضو';
    } else if (body.customRoleId) {
      const role = db.roles[body.customRoleId];
      if (role) {
        if (!callerIsOwner && currentUser && role.tier <= currentUser.tier) {
          throw new Error('يمكنك تعيين مشرفين في درجات أقل من درجتك الإدارية فقط.');
        }
        target.tier = Math.min(10, Math.max(2, role.tier));
        target.customRoleId = role.id;
        target.roleName = role.name;
      }
    } else if (typeof body.tier === 'number') {
      const nextTier = Math.min(10, Math.max(2, Math.trunc(body.tier)));
      if (!callerIsOwner && currentUser && nextTier <= currentUser.tier) {
        throw new Error('يمكنك تعيين مشرفين في درجات أقل من درجتك الإدارية فقط.');
      }
      target.tier = nextTier;
      target.customRoleId = undefined;
      const role = Object.values(db.roles).find((r: any) => r.tier === nextTier && !r.isCustom) as any;
      target.roleName = role?.name || `مشرف درجة ${nextTier}`;
    }
    target.updatedAt = new Date().toISOString();
    db.auditLogs.unshift({ id: `aud_${Date.now()}`, actorName: currentUser?.displayName || 'الإدارة', actorAiId: currentUser?.aiId || 'OWNER', action: 'USER_MANAGEMENT', details: `تحديث حساب ${target.displayName}`, createdAt: new Date().toISOString() });
    saveStaticDB(db);
    return { user: target };
  }
  if (path === '/platform/admin/roles' && method === 'POST') {
    const id = `custom_${Date.now()}`;
    const role = { id, tier: Number(body.tier) || 5, name: body.name, description: body.description || '', isCustom: true, permissions: body.permissions || {} };
    db.roles[id] = role;
    saveStaticDB(db);
    return { role };
  }
  if (path === '/platform/admin/config' && method === 'POST') {
    db.platformConfig = { ...db.platformConfig, ...body.platformConfig };
    saveStaticDB(db);
    return { config: db.platformConfig };
  }
  if (path === '/platform/banners' && method === 'GET') {
    const nowMs = Date.now();
    const active = (Array.isArray(db.banners) ? db.banners : []).filter((b: any) => {
      if (b.isActive === false) return false;
      if (b.expiresAt) {
        const exp = new Date(b.expiresAt).getTime();
        if (Number.isFinite(exp) && exp < nowMs) return false;
      }
      return true;
    });
    return { banners: active };
  }
  if (path === '/platform/admin/banners' && method === 'GET') {
    requireStaffStatic();
    return { banners: Array.isArray(db.banners) ? db.banners : [] };
  }
  if (path === '/platform/admin/banners' && method === 'POST') {
    requireStaffStatic();
    db.banners = Array.isArray(db.banners) ? db.banners : [];
    const now = new Date().toISOString();
    const existing = body.id ? db.banners.find((b: any) => b.id === body.id) : null;
    if (existing) {
      Object.assign(existing, {
        title: String(body.title || existing.title).trim(),
        body: String(body.body || existing.body).trim(),
        variant: body.variant || existing.variant || 'info',
        targetSection: body.targetSection || 'all',
        audience: body.audience || 'all',
        ctaLabel: String(body.ctaLabel || '').trim(),
        ctaUrl: body.ctaUrl ? sanitizeHttpUrl(body.ctaUrl, false) : '',
        linkSection: body.linkSection || '',
        isPinned: Boolean(body.isPinned),
        isActive: body.isActive !== false,
        dismissible: body.dismissible !== false,
        expiresAt: body.expiresAt || '',
        updatedAt: now,
      });
      saveStaticDB(db);
      return { banner: existing };
    }
    const created = {
      id: body.id || `ban_${Date.now()}`,
      title: String(body.title || 'إعلان إداري').trim(),
      body: String(body.body || '').trim(),
      variant: body.variant || 'info',
      targetSection: body.targetSection || 'all',
      audience: body.audience || 'all',
      ctaLabel: String(body.ctaLabel || '').trim(),
      ctaUrl: body.ctaUrl ? sanitizeHttpUrl(body.ctaUrl, false) : '',
      linkSection: body.linkSection || '',
      isPinned: Boolean(body.isPinned),
      isActive: body.isActive !== false,
      dismissible: body.dismissible !== false,
      expiresAt: body.expiresAt || '',
      authorUid: currentUid,
      authorName: currentUser?.displayName || 'الإدارة',
      createdAt: now,
      updatedAt: now,
    };
    db.banners.unshift(created);
    saveStaticDB(db);
    return { banner: created };
  }
  if (path.startsWith('/platform/admin/banners/') && method === 'DELETE') {
    requireStaffStatic();
    const id = path.split('/')[4];
    db.banners = (Array.isArray(db.banners) ? db.banners : []).filter((b: any) => b.id !== id);
    saveStaticDB(db);
    return { deleted: true };
  }
  if (path === '/platform/admin/notifications/broadcast' && method === 'POST') {
    requireStaffStatic();
    const usersArr = Object.values(db.users) as any[];
    let count = 0;
    const filterMode = body.targetTier || body.audience || 'all';
    const now = new Date().toISOString();
    usersArr.forEach((u) => {
      if ((filterMode === 'mods' || filterMode === 'moderators') && u.tier < 1) return;
      if (filterMode === 'teachers' && !u.isTeacher) return;
      if (filterMode === 'students' && (u.tier >= 1 || u.isTeacher)) return;
      db.notifications.unshift({
        id: `notif_${Date.now()}_${u.uid}`,
        recipientUid: u.uid,
        userId: u.uid,
        title: body.title,
        body: body.body,
        category: body.category || 'broadcast',
        priority: body.priority || 'normal',
        linkSection: body.linkSection || undefined,
        linkTargetId: body.linkTargetId || undefined,
        senderName: currentUser?.displayName || 'الإدارة',
        isRead: false,
        createdAt: now,
      });
      count++;
    });
    saveStaticDB(db);
    return { sentCount: count, deliveredCount: count };
  }
  if (path === '/platform/admin/moderation-queue') {
    return {
      posts: db.posts.slice(0, 30),
      courses: db.courses.slice(0, 30),
      exams: db.exams.slice(0, 30),
      files: db.files.slice(0, 30),
    };
  }
  if (path.startsWith('/platform/admin/content/') && method === 'DELETE') {
    requireStaffStatic();
    const parts = path.split('/');
    const kind = parts[4];
    const id = parts[5];
    if (kind === 'post') db.posts = db.posts.filter((x: any) => x.id !== id);
    if (kind === 'course') db.courses = db.courses.filter((x: any) => x.id !== id);
    if (kind === 'exam') db.exams = db.exams.filter((x: any) => x.id !== id);
    if (kind === 'file') db.files = db.files.filter((x: any) => x.id !== id);
    saveStaticDB(db);
    return { deleted: true };
  }
  if (path.startsWith('/platform/admin/reports/') && path.endsWith('/resolve') && method === 'POST') {
    const id = path.split('/')[4];
    const item = [...db.reports, ...db.suggestions].find((x: any) => x.id === id);
    if (item) {
      item.status = 'resolved';
      item.resolutionNote = body.note || 'تمت المراجعة والمعالجة من الإدارة';
      saveStaticDB(db);
    }
    return { item };
  }
  if (path === '/platform/admin/quran-content' && method === 'POST') {
    if (body.kind === 'reciter') {
      db.quranCustomContent.customReciters.push({ id: `custom_${Date.now()}`, style: 'مرتل', ...body.payload });
    } else if (body.kind === 'surah_note') {
      db.quranCustomContent.customSurahNotes.push({ id: `sn_${Date.now()}`, ...body.payload });
    }
    saveStaticDB(db);
    return { ok: true };
  }
  if (path === '/platform/admin/backup') {
    return { exportedAt: new Date().toISOString(), backup: db };
  }
  if (path === '/platform/admin/backup/restore' && method === 'POST') {
    if (body.backup) {
      saveStaticDB(body.backup);
    }
    return { restored: true };
  }

  // When running purely as static files without an attached backend API URL, explain clearly instead of simulating AI responses.
  if (path.startsWith('/ai/')) {
    throw new Error(
      'يتطلب المساعد الذكي الاتصال بالخادم الآمن للمنصة (لضمان بقاء مفاتيح الـ API على الخادم وعدم كشفها في المتصفح). يرجى تشغيل الخادم أو ضبط متغير VITE_API_BASE_URL في مستودع GitHub.'
    );
  }

  return { ok: true };
}
