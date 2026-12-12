// Browser-side fallback adapter so the entire platform also works on static hosting (e.g. GitHub Pages)
// when no Express backend is attached. Full-stack Express (/api/*) is always preferred when reachable.

const STATIC_DB_KEY = 'almanara_static_db_v1';
const OWNER_EMAIL = 'alherbawy550@gmail.com';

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
    users: {
      owner_static: {
        uid: 'owner_static',
        email: OWNER_EMAIL,
        aiId: 'MNR-OWNER1',
        username: 'alherbawy',
        displayName: 'المالك الرئيسي',
        avatarUrl: '',
        coverUrl: '/src/assets/images/digital_city_cover_1797110255819.jpg',
        bio: 'المالك الرئيسي والمشرف الأعلى لمنصة المنارة الشاملة',
        tier: 1,
        isTeacher: true,
        roleName: 'المالك الرئيسي (OWNER)',
        isVerified: true,
        isSuspended: false,
        points: 1000,
        level: 8,
        studyMinutes: 120,
        quranHifzCount: 15,
        privacyLevel: 'public',
        badges: ['المالك الرئيسي', 'عضو مؤسس'],
        ownedRewards: ['rew_gold_frame'],
        pin: '1234',
        storageUsedBytes: 0,
        storageQuotaBytes: 500 * 1024 * 1024,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    },
    roles: {
      tier_1_owner: { id: 'tier_1_owner', tier: 1, name: 'المالك الرئيسي (OWNER)', description: 'السلطة المطلقة', isCustom: false, permissions: fullPerms },
    },
    platformConfig: {
      sections: [
        { id: 'sec_quran', key: 'quran', title: 'القرآن الكريم', subtitle: 'المصحف الشريف، التلاوات، التفاسير، الحفظ والتدبر', enabled: true, order: 1, primaryColor: '#063B28', accentColor: '#D4AF37' },
        { id: 'sec_education', key: 'education', title: 'التعليم والأكاديمية', subtitle: 'المناهج، الدروس، الواجبات، المجموعات والأكاديمية الذكية', enabled: true, order: 2, primaryColor: '#0B1F3A', accentColor: '#2563EB' },
        { id: 'sec_games', key: 'games', title: 'الألعاب والمسابقات', subtitle: 'تحديات المعرفة، الألغاز، البطولات ولوحة المتصدرين', enabled: true, order: 3, primaryColor: '#312E81', accentColor: '#F59E0B' },
        { id: 'sec_files', key: 'files', title: 'الملفات والامتحانات', subtitle: 'المكتبة الرقمية، رفع ومعاينة الملفات، وبوابة الاختبارات', enabled: true, order: 4, primaryColor: '#0F1115', accentColor: '#D4AF37' },
      ],
      customPages: [],
      externalLinks: [{ id: 'link_mushaf', title: 'مجمع الملك فهد لطباعة المصحف', url: 'https://qurancomplex.gov.sa', category: 'قرآن' }],
      theme: { platformName: 'منصة المنارة الشاملة', fontFamily: 'Cairo', quranBg: '#063B28', quranGold: '#D4AF37', eduBlue: '#0B1F3A', eduBg: '#FFFFFF', gamesAccent: '#F59E0B', filesDark: '#0F1115' },
      aiSettings: { enabled: true, dailyLimitPerUser: 50, allowInExams: true, allowVoiceTTS: true, allowTranscription: true, systemDirective: 'أنت المساعد العلمي لمنصة المنارة.' },
      announcements: [
        { id: 'ann_1', title: 'أهلاً بكم في منصة المنارة الشاملة', body: 'استكشف المصحف الشريف كاملًا، والأكاديمية التعليمية، وساحة الألعاب، وبوابة الامتحانات.', targetSection: 'all', authorName: 'إدارة المنصة', createdAt: '2026-12-01T08:00:00.000Z' },
      ],
      events: [],
    },
    courses: [
      {
        id: 'course_arabic_grammar',
        title: 'النحو العربي التطبيقي',
        stage: 'المرحلة الثانوية',
        grade: 'الصف الثالث الثانوي',
        subject: 'اللغة العربية',
        description: 'دراسة شاملة للإعراب والجملة الاسمية والفعلية والممنوع من الصرف.',
        authorName: 'هيئة التدريس',
        ratingAvg: 4.9,
        ratingCount: 24,
        units: [
          {
            id: 'unit_1',
            title: 'الوحدة الأولى: بناء الجملة والإعراب',
            lessons: [
              {
                id: 'lesson_1_1',
                title: 'المبتدأ والخبر وأحوالهما',
                durationMin: 18,
                videoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
                summary: 'المبتدأ اسم مرفوع يبدأ به الكلام غالباً، والخبر هو الجزء المتمم للفائدة ويأتي مفرداً أو جملة أو شبه جملة.',
                mindMap: { root: 'الجملة الاسمية', branches: [{ label: 'المبتدأ', children: ['صريح', 'مؤوّل'] }, { label: 'الخبر', children: ['مفرد', 'جملة', 'شبه جملة'] }] },
                flashcards: [
                  { front: 'ما أنواع الخبر في اللغة العربية؟', back: 'مفرد، وجملة (اسمية أو فعلية)، وشبه جملة (جار ومجرور أو ظرف).' },
                  { front: 'متى يتقدم الخبر وجوباً؟', back: 'إذا كان المبتدأ نكرة والخبر شبه جملة.' },
                ],
                attachments: [],
                archived: false,
              },
            ],
          },
        ],
      },
      {
        id: 'course_physics_mechanics',
        title: 'الفيزياء: الميكانيكا والحركة',
        stage: 'المرحلة الثانوية',
        grade: 'الصف الثاني الثانوي',
        subject: 'العلوم والفيزياء',
        description: 'قوانين نيوتن للحركة، الشغل والطاقة، وحفظ الزخم الخطي.',
        authorName: 'قسم العلوم',
        ratingAvg: 4.8,
        ratingCount: 19,
        units: [
          {
            id: 'unit_phys_1',
            title: 'الوحدة الأولى: قوانين نيوتن',
            lessons: [
              {
                id: 'lesson_phys_1_1',
                title: 'القانون الأول والثاني لنيوتن',
                durationMin: 22,
                videoUrl: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
                summary: 'القانون الأول يصف القصور الذاتي، والقانون الثاني يربط القوة المحصلة بالكتلة والتسارع: F = m × a.',
                mindMap: { root: 'قوانين نيوتن', branches: [{ label: 'الأول: القصور الذاتي', children: ['ΣF = 0'] }, { label: 'الثاني: الديناميكا', children: ['F = m·a'] }] },
                flashcards: [{ front: 'ما وحدة قياس القوة في النظام الدولي؟', back: 'النيوتن (N) = كجم · م / ث²' }],
                attachments: [],
                archived: false,
              },
            ],
          },
        ],
      },
    ],
    assignments: [
      { id: 'assign_1', courseId: 'course_arabic_grammar', title: 'تدريب عملي: تحديد نوع الخبر وإعرابه', description: 'أعرب الجمل الآتية وحدد نوع الخبر: (العلم نور)، (القرآن يهدي للتي هي أقوم).', dueAt: '2026-12-30T23:59:00.000Z', maxScore: 20 },
    ],
    submissions: [],
    questionBank: [
      { id: 'qb_1', subject: 'اللغة العربية', difficulty: 'سهل', type: 'mcq', prompt: 'في جملة "السماءُ صافيةٌ"، ما نوع الخبر؟', choices: ['خبر مفرد', 'خبر جملة فعلية', 'خبر شبه جملة'], correctAnswer: 'خبر مفرد', points: 2 },
      { id: 'qb_2', subject: 'العلوم والفيزياء', difficulty: 'متوسط', type: 'mcq', prompt: 'إذا أثرت قوة 20 نيوتن على جسم كتلته 4 كجم، فما تسارعه؟', choices: ['5 م/ث²', '80 م/ث²', '16 م/ث²'], correctAnswer: '5 م/ث²', points: 3 },
    ],
    exams: [
      {
        id: 'exam_placement_general',
        title: 'اختبار تحديد المستوى الشامل — اللغة والعلوم والقرآن',
        subject: 'عام',
        stage: 'جميع المراحل',
        category: 'تحديد مستوى',
        durationMinutes: 15,
        randomizeQuestions: true,
        randomizeChoices: true,
        showCorrectAnswers: true,
        sections: [
          {
            id: 'sec_1',
            title: 'القسم الأول: الاختيار من متعدد والصح والخطأ',
            questions: [
              { id: 'q1', type: 'mcq', prompt: 'في جملة "العلمُ في الصدور"، ما نوع الخبر؟', choices: ['شبه جملة', 'مفرد', 'جملة فعلية', 'جملة اسمية'], correctAnswer: 'شبه جملة', points: 5 },
              { id: 'q2', type: 'tf', prompt: 'مجموع قياسات زوايا المثلث الداخلية يساوي 180 درجة.', choices: ['صح', 'خطأ'], correctAnswer: 'صح', points: 5 },
              { id: 'q3', type: 'fill', prompt: 'أول سورة نزلت على النبي ﷺ هي سورة ______.', correctAnswer: 'العلق', points: 5 },
            ],
          },
        ],
      },
    ],
    examAttempts: [],
    examAppeals: [],
    files: [],
    folders: [{ id: 'folder_root', name: 'المكتبة الرئيسية', ownerUid: 'SYSTEM' }],
    tournaments: [
      {
        id: 'tourn_1',
        title: 'بطولة النخبة في المعلومات العامة والقرآن',
        gameType: 'quiz_blitz',
        mode: 'teams',
        status: 'open',
        participants: [],
        teams: [{ name: 'فريق الفرسان', members: [], score: 0 }, { name: 'فريق الرواد', members: [], score: 0 }],
      },
    ],
    gameMatches: [],
    rewardShop: [
      { id: 'rew_gold_frame', name: 'إطار المنارة الذهبي', cost: 150, category: 'أوسمة', description: 'إطار مميز يظهر حول صورتك في المدينة الرقمية.' },
      { id: 'rew_scholar_badge', name: 'وسام الباحث المتفوق', cost: 300, category: 'شارات', description: 'شارة شرفية للمتفوقين.' },
      { id: 'rew_quran_crown', name: 'تاج أهل القرآن', cost: 500, category: 'شارات', description: 'وسام خاص لحفاظ ومراجعي كتاب الله.' },
    ],
    posts: [],
    conversations: [
      { id: 'conv_public_study', type: 'group', name: 'مجموعة المذاكرة الجماعية العامة', subject: 'عام' },
      { id: 'chan_announcements', type: 'channel', name: 'قناة الإعلانات الرسمية', subject: 'إعلانات' },
    ],
    messages: {
      conv_public_study: [{ id: 'm1', senderUid: 'SYSTEM', senderName: 'منصة المنارة', senderAiId: 'SYSTEM', text: 'مرحباً بكم في غرفة المذاكرة الجماعية.', createdAt: '2026-12-01T08:00:00.000Z' }],
    },
    friendships: [],
    notifications: [],
    reports: [],
    suggestions: [],
    calendarEvents: [],
    liveClasses: [
      { id: 'live_1', title: 'جلسة مباشرة: مراجعة أحكام التجويد', subject: 'القرآن الكريم', instructorName: 'الشيخ عبد الرحمن المنصوري', scheduledAt: '2026-12-15T18:00:00.000Z', status: 'scheduled', attendees: [] },
    ],
    attendance: [],
    studySessions: [],
    dailyChallenges: [
      { id: 'ch_daily_1', title: 'تحدي اليوم: أتمم 25 دقيقة تركيز + 10 آيات تلاوة', type: 'daily', rewardPoints: 50 },
    ],
    certificates: [],
    auditLogs: [],
    quranCustomContent: { customReciters: [], customSurahNotes: [] },
  };
}

function loadStaticDB(): any {
  try {
    const raw = localStorage.getItem(STATIC_DB_KEY);
    if (raw) {
      return { ...createSeededState(), ...JSON.parse(raw) };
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

  // ==================== QURAN PUBLIC APIS ====================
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
    const idToken = String(body.idToken || '');
    let fbUid = `fb_${Date.now()}`;
    let email = '';
    let displayName = 'عضو المنارة';
    try {
      const payload = JSON.parse(atob(idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.user_id || payload.sub) fbUid = String(payload.user_id || payload.sub);
      if (payload.email) email = String(payload.email);
      if (payload.name) displayName = String(payload.name);
    } catch {
      // ignore non-JWT
    }
    const isOwner = email.toLowerCase() === OWNER_EMAIL;
    let user = db.users[fbUid] || (isOwner ? db.users.owner_static : null);
    if (!user) {
      const aiId = `MNR-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      user = {
        uid: fbUid,
        email,
        aiId,
        username: (email.split('@')[0] || 'member').slice(0, 16),
        displayName,
        avatarUrl: '',
        coverUrl: '/src/assets/images/digital_city_cover_1797110255819.jpg',
        bio: isOwner ? 'المالك الرئيسي لمنصة المنارة' : 'عضو في منصة المنارة الشاملة',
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
        storageQuotaBytes: 50 * 1024 * 1024,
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
    const displayName = String(body.displayName || '').trim();
    const password = String(body.password || '');
    if (!email.includes('@') || displayName.length < 2 || password.length < 6) {
      throw new Error('يرجى إدخال الاسم، بريد صحيح، وكلمة مرور لا تقل عن 6 أحرف.');
    }
    if (Object.values(db.users).some((u: any) => (u.email || '').toLowerCase() === email)) {
      throw new Error('هذا البريد الإلكتروني مسجل مسبقاً.');
    }
    const uid = `usr_${Date.now()}`;
    const aiId = `MNR-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const user = {
      uid,
      email,
      aiId,
      username: email.split('@')[0],
      displayName,
      avatarUrl: '',
      coverUrl: '/src/assets/images/digital_city_cover_1797110255819.jpg',
      bio: 'عضو في منصة المنارة الشاملة',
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

  if (path === '/platform/auth/me') {
    if (!currentUser) throw new Error('الجلسة منتهية.');
    const perms = currentUser.tier === 1 ? db.roles.tier_1_owner.permissions : {};
    return { user: currentUser, permissions: perms, sessionToken: `static:${currentUser.uid}`, ownerPinConfigured: false };
  }

  if (path === '/platform/auth/logout') {
    return { ok: true };
  }

  if (path === '/platform/auth/ai-id-register') {
    const aiId = `MNR-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const uid = `usr_${Date.now()}`;
    const user = {
      uid,
      email: `${body.username}@aiid.almanara.local`,
      aiId,
      username: body.username,
      displayName: body.displayName,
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
      pin: body.pin,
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
    Object.assign(currentUser, body, { updatedAt: new Date().toISOString() });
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
    const target = Object.values(db.users).find((u: any) => u.uid === id || u.aiId === id.toUpperCase()) || db.users.owner_static;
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
      courses: db.courses,
      assignments: db.assignments,
      submissions: db.submissions,
      liveClasses: db.liveClasses,
      dailyChallenges: db.dailyChallenges,
      studySessions: db.studySessions,
      certificates: db.certificates,
      attendance: db.attendance,
    };
  }
  if (path === '/platform/education/courses' && method === 'POST') {
    const course = {
      id: `course_${Date.now()}`,
      ...body,
      authorName: currentUser?.displayName || 'معلم',
      ratingAvg: 5,
      ratingCount: 1,
      units: [{ id: `unit_${Date.now()}`, title: 'الوحدة الأولى', lessons: body.lessonTitle ? [{ id: `les_${Date.now()}`, title: body.lessonTitle, durationMin: 15, summary: body.lessonSummary || '', mindMap: { root: body.lessonTitle, branches: [] }, flashcards: [], attachments: [] }] : [] }],
    };
    db.courses.unshift(course);
    saveStaticDB(db);
    return { course };
  }
  if (path === '/platform/education/assignments' && method === 'POST') {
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
    const exam = { id: `exam_${Date.now()}`, ...body };
    db.exams.unshift(exam);
    saveStaticDB(db);
    return { exam };
  }
  if (path.startsWith('/platform/exams/') && path.endsWith('/submit')) {
    const examId = path.split('/')[3];
    const exam = db.exams.find((e: any) => e.id === examId);
    let score = 0;
    let maxScore = 0;
    const breakdown: any[] = [];
    for (const sec of exam?.sections || []) {
      for (const q of sec.questions || []) {
        const pts = Number(q.points) || 1;
        maxScore += pts;
        const userAns = String(body.answers?.[q.id] || '').trim();
        const isCorrect = userAns.toLowerCase() === String(q.correctAnswer || '').trim().toLowerCase();
        if (isCorrect) score += pts;
        breakdown.push({ questionId: q.id, prompt: q.prompt, userAns, correctAnswer: q.correctAnswer, earned: isCorrect ? pts : 0, max: pts, isCorrect });
      }
    }
    const attempt = { id: `att_${Date.now()}`, examId, examTitle: exam?.title || 'امتحان', score, maxScore, breakdown, status: 'graded', createdAt: new Date().toISOString() };
    db.examAttempts.unshift(attempt);
    saveStaticDB(db);
    return { attempt };
  }

  if (path === '/files' && method === 'GET') {
    return { files: db.files, folders: db.folders, total: db.files.length };
  }
  if (path === '/files/folders' && method === 'POST') {
    const folder = { id: `fld_${Date.now()}`, name: body.name, ownerUid: currentUid };
    db.folders.push(folder);
    saveStaticDB(db);
    return { folder };
  }
  if (path === '/files/upload' && method === 'POST') {
    const id = `file_${Date.now()}`;
    const dataUrl = `data:${body.mimeType};base64,${body.base64Data}`;
    const record = {
      id,
      title: body.title,
      fileName: body.fileName,
      category: body.category,
      stage: body.stage,
      folderId: body.folderId || 'folder_root',
      mimeType: body.mimeType,
      sizeBytes: Math.round((String(body.base64Data || '').length * 3) / 4),
      textPreview: body.textContent || '',
      ownerUid: currentUid,
      ownerName: currentUser?.displayName || 'مستخدم',
      visibility: body.visibility || 'public',
      favoritedBy: [],
      downloadUrl: dataUrl,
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
  if (path.startsWith('/files/') && method === 'DELETE') {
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
    return { posts: db.posts, conversations: db.conversations, messages: db.messages, friendships: db.friendships, notifications: db.notifications, calendarEvents: db.calendarEvents };
  }
  if (path === '/platform/community/posts' && method === 'POST') {
    const post = { id: `post_${Date.now()}`, authorUid: currentUid, authorName: currentUser?.displayName || 'عضو', authorAiId: currentUser?.aiId || '', content: body.content, likes: [], comments: [], createdAt: new Date().toISOString() };
    db.posts.unshift(post);
    saveStaticDB(db);
    return { post };
  }
  if (path === '/platform/community/calendar' && method === 'POST') {
    const ev = { id: `cal_${Date.now()}`, ...body };
    db.calendarEvents.unshift(ev);
    saveStaticDB(db);
    return { event: ev };
  }
  if (path === '/platform/reports' && method === 'POST') {
    const item = { id: `rep_${Date.now()}`, reporterName: currentUser?.displayName || 'عضو', reporterAiId: currentUser?.aiId || '', ...body, status: 'open', createdAt: new Date().toISOString() };
    if (body.kind === 'suggestion') db.suggestions.unshift(item);
    else db.reports.unshift(item);
    saveStaticDB(db);
    return { item };
  }
  if (path === '/platform/admin/dashboard') {
    const usersArr = Object.values(db.users) as any[];
    return {
      metrics: {
        totalUsers: usersArr.length,
        activeUsers: usersArr.filter((u) => !u.isSuspended).length,
        teachersCount: usersArr.filter((u) => u.isTeacher).length,
        moderatorsCount: usersArr.filter((u) => u.tier >= 2).length,
        filesCount: db.files.length,
        totalStorageBytes: usersArr.reduce((acc, u) => acc + (u.storageUsedBytes || 0), 0),
        examsCount: db.exams.length,
        todayAiCalls: 0,
      },
      users: usersArr,
      roles: Object.values(db.roles),
      reports: db.reports,
      suggestions: db.suggestions,
      auditLogs: db.auditLogs,
      ownerPinConfigured: false,
    };
  }
  if (path.startsWith('/platform/admin/users/') && path.endsWith('/manage') && method === 'POST') {
    const targetUid = path.split('/')[4];
    const target = db.users[targetUid];
    if (!target) throw new Error('المستخدم غير موجود.');
    if (typeof body.isTeacher === 'boolean') target.isTeacher = body.isTeacher;
    if (typeof body.isVerified === 'boolean') target.isVerified = body.isVerified;
    if (typeof body.isSuspended === 'boolean') target.isSuspended = body.isSuspended;
    if (typeof body.tier === 'number') {
      target.tier = body.tier;
      target.customRoleId = undefined;
      const role = Object.values(db.roles).find((r: any) => r.tier === body.tier && !r.isCustom) as any;
      target.roleName = role?.name || (body.tier === 0 ? 'طالب / عضو' : `مشرف درجة ${body.tier}`);
    }
    if (body.customRoleId) {
      const role = db.roles[body.customRoleId];
      if (role) {
        target.tier = role.tier;
        target.customRoleId = role.id;
        target.roleName = role.name;
      }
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
  if (path === '/platform/admin/notifications/broadcast' && method === 'POST') {
    const usersArr = Object.values(db.users) as any[];
    let count = 0;
    usersArr.forEach((u) => {
      if (body.audience === 'teachers' && !u.isTeacher) return;
      if (body.audience === 'moderators' && u.tier < 1) return;
      db.notifications.unshift({ id: `notif_${Date.now()}_${u.uid}`, userId: u.uid, title: body.title, body: body.body, isRead: false, createdAt: new Date().toISOString() });
      count++;
    });
    saveStaticDB(db);
    return { deliveredCount: count };
  }
  if (path === '/platform/admin/moderation-queue') {
    return {
      posts: db.posts.slice(0, 30),
      courses: db.courses.slice(0, 30),
      exams: db.exams.slice(0, 30),
    };
  }
  if (path.startsWith('/platform/admin/content/') && method === 'DELETE') {
    const parts = path.split('/');
    const kind = parts[4];
    const id = parts[5];
    if (kind === 'post') db.posts = db.posts.filter((x: any) => x.id !== id);
    if (kind === 'course') db.courses = db.courses.filter((x: any) => x.id !== id);
    if (kind === 'exam') db.exams = db.exams.filter((x: any) => x.id !== id);
    saveStaticDB(db);
    return { deleted: true };
  }
  if (path.startsWith('/platform/admin/reports/') && path.endsWith('/resolve') && method === 'POST') {
    const id = path.split('/')[4];
    const item = [...db.reports, ...db.suggestions].find((x: any) => x.id === id);
    if (item) {
      item.status = 'resolved';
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

  // Fallback AI message when running without backend server
  if (path.startsWith('/ai/')) {
    if (path === '/ai/study-plan') {
      return {
        plan: {
          weeklyReportSummary: 'خطة مذاكرة متوازنة مصممة محلياً لرفع التحصيل الدراسي والمحافظة على الورد القرآني.',
          strengths: ['الاستمرارية في المذاكرة اليومية', 'الموازنة بين المواد والقرآن'],
          weaknesses: ['الحاجة إلى حل اختبارات زمنية إضافية'],
          recommendedLessons: ['المبتدأ والخبر وأحوالهما', 'القانون الأول والثاني لنيوتن'],
          days: [
            { day: 'السبت', focusTopic: 'مراجعة القرآن والنحو', durationMinutes: 45, actionItem: 'حل 10 أسئلة تدريبية' },
            { day: 'الأحد', focusTopic: 'مسائل الفيزياء والعلوم', durationMinutes: 45, actionItem: 'تلخيص القوانين الأساسية' },
          ],
        },
      };
    }
    return {
      reply: 'تعمل هذه النسخة الآن بدون اتصال بالخادم الحي للمنصة. للحصول على إجابات الذكاء الاصطناعي التفاعلية الكاملة والصوتيات، يُرجى استخدام رابط الخادم الرئيسي للمنصة.',
      result: 'تعمل خدمة التلخيص الذكي عند الاتصال بالخادم الرئيسي للمنصة.',
      translatedText: 'تعمل الترجمة الفورية عند الاتصال بالخادم الرئيسي للمنصة.',
      questions: [],
    };
  }

  return { ok: true };
}
