import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
export const QURAN_CACHE_DIR = path.resolve(DATA_DIR, 'quran-cache');
const DB_FILE = path.resolve(DATA_DIR, 'server-db.json');

for (const dir of [DATA_DIR, UPLOADS_DIR, QURAN_CACHE_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export interface RolePermissions {
  canManageSections: boolean;
  canEditUI: boolean;
  canAddSurahs: boolean;
  canAddReciters: boolean;
  canManageCourses: boolean;
  canManageTeachers: boolean;
  canManageUsers: boolean;
  canAddModerators: boolean;
  canDeleteContent: boolean;
  canEditFiles: boolean;
  canManageExams: boolean;
  canGradeAppeals: boolean;
  canManageGames: boolean;
  canManageAI: boolean;
  canSendGlobalNotifications: boolean;
  canReviewReports: boolean;
  canViewAuditLogs: boolean;
  canManageBackups: boolean;
}

export interface RoleDefinition {
  id: string;
  tier: number;
  name: string;
  description: string;
  isCustom: boolean;
  permissions: RolePermissions;
  createdBy: string;
  createdAt: string;
}

export interface ServerUser {
  uid: string;
  email: string;
  aiId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  coverUrl: string;
  bio: string;
  tier: number; // 1=OWNER, 2..10=Moderators, 0=Member/Student, -1=Teacher
  isTeacher?: boolean;
  roleName: string;
  customRoleId?: string;
  isVerified: boolean;
  isSuspended: boolean;
  points: number;
  level: number;
  studyMinutes: number;
  quranHifzCount: number;
  privacyLevel: 'public' | 'friends' | 'private';
  badges: string[];
  ownedRewards: string[];
  pinHash?: string;
  pinSalt?: string;
  passwordHash?: string;
  passwordSalt?: string;
  wirdReminderTime?: string;
  storageUsedBytes: number;
  storageQuotaBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorAiId: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId?: string;
  details: string;
  createdAt: string;
}

export interface PlatformConfigState {
  sections: Array<{
    id: string;
    key: 'quran' | 'education' | 'games' | 'files' | string;
    title: string;
    subtitle: string;
    enabled: boolean;
    order: number;
    primaryColor: string;
    accentColor: string;
  }>;
  customPages: Array<{
    id: string;
    slug: string;
    title: string;
    content: string;
    sectionKey: string;
    enabled: boolean;
    createdAt: string;
  }>;
  externalLinks: Array<{
    id: string;
    title: string;
    url: string;
    category: string;
  }>;
  theme: {
    platformName: string;
    fontFamily: 'Cairo' | 'Amiri';
    quranBg: string;
    quranGold: string;
    eduBlue: string;
    eduBg: string;
    gamesAccent: string;
    filesDark: string;
  };
  aiSettings: {
    enabled: boolean;
    dailyLimitPerUser: number;
    allowInExams: boolean;
    allowVoiceTTS: boolean;
    allowTranscription: boolean;
    systemDirective: string;
  };
  announcements: Array<{
    id: string;
    title: string;
    body: string;
    targetSection: string;
    authorName: string;
    createdAt: string;
  }>;
  events: Array<{
    id: string;
    title: string;
    date: string;
    category: string;
    description: string;
  }>;
  maintenanceMode?: boolean;
  registrationOpen?: boolean;
}

export interface ServerDB {
  sessionSecret?: string;
  ownerPinHash?: string;
  ownerPinSalt?: string;
  users: Record<string, ServerUser>;
  aiIdToUid: Record<string, string>;
  roles: Record<string, RoleDefinition>;
  platformConfig: PlatformConfigState;
  auditLogs: AuditLogEntry[];
  aiUsageDaily: Record<string, Record<string, number>>; // date -> uid -> count
  courses: any[];
  assignments: any[];
  submissions: any[];
  questionBank: any[];
  exams: any[];
  examAttempts: any[];
  examAppeals: any[];
  files: any[];
  folders: any[];
  tournaments: any[];
  gameMatches: any[];
  rewardShop: any[];
  posts: any[];
  conversations: any[];
  messages: Record<string, any[]>;
  friendships: any[];
  notifications: any[];
  reports: any[];
  suggestions: any[];
  calendarEvents: any[];
  liveClasses: any[];
  attendance: any[];
  lessonRatings: any[];
  studySessions: any[];
  dailyChallenges: any[];
  certificates: any[];
  quranCustomContent: {
    customReciters: any[];
    customSurahNotes: any[];
  };
}

export const FULL_PERMISSIONS: RolePermissions = {
  canManageSections: true,
  canEditUI: true,
  canAddSurahs: true,
  canAddReciters: true,
  canManageCourses: true,
  canManageTeachers: true,
  canManageUsers: true,
  canAddModerators: true,
  canDeleteContent: true,
  canEditFiles: true,
  canManageExams: true,
  canGradeAppeals: true,
  canManageGames: true,
  canManageAI: true,
  canSendGlobalNotifications: true,
  canReviewReports: true,
  canViewAuditLogs: true,
  canManageBackups: true,
};

export const EMPTY_PERMISSIONS: RolePermissions = {
  canManageSections: false,
  canEditUI: false,
  canAddSurahs: false,
  canAddReciters: false,
  canManageCourses: false,
  canManageTeachers: false,
  canManageUsers: false,
  canAddModerators: false,
  canDeleteContent: false,
  canEditFiles: false,
  canManageExams: false,
  canGradeAppeals: false,
  canManageGames: false,
  canManageAI: false,
  canSendGlobalNotifications: false,
  canReviewReports: false,
  canViewAuditLogs: false,
  canManageBackups: false,
};

export const DEFAULT_ROLES: Record<string, RoleDefinition> = {
  tier_1_owner: {
    id: 'tier_1_owner',
    tier: 1,
    name: 'المالك الرئيسي (OWNER)',
    description: 'السلطة المطلقة على كافة أنظمة المنصة وإعداداتها وحساباتها',
    isCustom: false,
    permissions: { ...FULL_PERMISSIONS },
    createdBy: 'SYSTEM',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tier_2_general_manager: {
    id: 'tier_2_general_manager',
    tier: 2,
    name: 'المدير العام',
    description: 'إدارة معظم أقسام المنصة والمستخدمين والمحتوى',
    isCustom: false,
    permissions: {
      ...FULL_PERMISSIONS,
      canManageSections: false,
      canEditUI: false,
      canManageBackups: false,
      canAddModerators: false,
    },
    createdBy: 'SYSTEM',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tier_3_deputy_manager: {
    id: 'tier_3_deputy_manager',
    tier: 3,
    name: 'نائب المدير',
    description: 'إدارة الأقسام التعليمية والملفات والامتحانات المسموح بها',
    isCustom: false,
    permissions: {
      ...EMPTY_PERMISSIONS,
      canManageCourses: true,
      canManageTeachers: true,
      canManageUsers: true,
      canEditFiles: true,
      canManageExams: true,
      canGradeAppeals: true,
      canReviewReports: true,
      canViewAuditLogs: true,
    },
    createdBy: 'SYSTEM',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tier_4_general_supervisor: {
    id: 'tier_4_general_supervisor',
    tier: 4,
    name: 'المشرف العام',
    description: 'الإشراف على عدة أقسام ومراجعة البلاغات',
    isCustom: false,
    permissions: {
      ...EMPTY_PERMISSIONS,
      canManageCourses: true,
      canManageExams: true,
      canManageGames: true,
      canReviewReports: true,
      canSendGlobalNotifications: true,
      canViewAuditLogs: true,
    },
    createdBy: 'SYSTEM',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tier_5_section_supervisor: {
    id: 'tier_5_section_supervisor',
    tier: 5,
    name: 'مشرف قسم',
    description: 'إدارة قسم محدد ومحتواه',
    isCustom: false,
    permissions: {
      ...EMPTY_PERMISSIONS,
      canManageCourses: true,
      canEditFiles: true,
      canManageExams: true,
    },
    createdBy: 'SYSTEM',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tier_6_content_supervisor: {
    id: 'tier_6_content_supervisor',
    tier: 6,
    name: 'مشرف محتوى',
    description: 'مراجعة وإضافة المحتوى التعليمي والقرآني والملفات',
    isCustom: false,
    permissions: {
      ...EMPTY_PERMISSIONS,
      canAddReciters: true,
      canManageCourses: true,
      canEditFiles: true,
    },
    createdBy: 'SYSTEM',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tier_7_students_supervisor: {
    id: 'tier_7_students_supervisor',
    tier: 7,
    name: 'مشرف طلاب',
    description: 'متابعة الطلاب والحضور والواجبات والتظلمات',
    isCustom: false,
    permissions: {
      ...EMPTY_PERMISSIONS,
      canGradeAppeals: true,
      canReviewReports: true,
    },
    createdBy: 'SYSTEM',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tier_8_competitions_supervisor: {
    id: 'tier_8_competitions_supervisor',
    tier: 8,
    name: 'مشرف مسابقات',
    description: 'إدارة الألعاب والبطولات والتحديات والجوائز',
    isCustom: false,
    permissions: {
      ...EMPTY_PERMISSIONS,
      canManageGames: true,
    },
    createdBy: 'SYSTEM',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tier_9_assistant_supervisor: {
    id: 'tier_9_assistant_supervisor',
    tier: 9,
    name: 'مشرف مساعد',
    description: 'صلاحيات مساعدة محدودة لمراجعة المشاركات',
    isCustom: false,
    permissions: {
      ...EMPTY_PERMISSIONS,
      canReviewReports: true,
    },
    createdBy: 'SYSTEM',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  tier_10_observer: {
    id: 'tier_10_observer',
    tier: 10,
    name: 'مراقب',
    description: 'المشاهدة والمراجعة وإرسال التقارير فقط',
    isCustom: false,
    permissions: { ...EMPTY_PERMISSIONS },
    createdBy: 'SYSTEM',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
};

function createInitialDB(): ServerDB {
  return {
    users: {},
    aiIdToUid: {},
    roles: { ...DEFAULT_ROLES },
    platformConfig: {
      sections: [
        {
          id: 'sec_quran',
          key: 'quran',
          title: 'القرآن الكريم',
          subtitle: 'المصحف الشريف، التلاوات، التفاسير، الحفظ والتدبر',
          enabled: true,
          order: 1,
          primaryColor: '#063B28',
          accentColor: '#D4AF37',
        },
        {
          id: 'sec_education',
          key: 'education',
          title: 'التعليم والأكاديمية',
          subtitle: 'المناهج، الدروس، الواجبات، المجموعات والأكاديمية الذكية',
          enabled: true,
          order: 2,
          primaryColor: '#0B1F3A',
          accentColor: '#2563EB',
        },
        {
          id: 'sec_games',
          key: 'games',
          title: 'الألعاب والمسابقات',
          subtitle: 'تحديات المعرفة، الألغاز، البطولات ولوحة المتصدرين',
          enabled: true,
          order: 3,
          primaryColor: '#312E81',
          accentColor: '#F59E0B',
        },
        {
          id: 'sec_files',
          key: 'files',
          title: 'الملفات والامتحانات',
          subtitle: 'المكتبة الرقمية، رفع ومعاينة الملفات، وبوابة الاختبارات',
          enabled: true,
          order: 4,
          primaryColor: '#0F1115',
          accentColor: '#D4AF37',
        },
      ],
      customPages: [],
      externalLinks: [
        { id: 'link_mushaf', title: 'مجمع الملك فهد لطباعة المصحف', url: 'https://qurancomplex.gov.sa', category: 'قرآن' },
      ],
      theme: {
        platformName: 'منصة المنارة الشاملة',
        fontFamily: 'Cairo',
        quranBg: '#063B28',
        quranGold: '#D4AF37',
        eduBlue: '#0B1F3A',
        eduBg: '#FFFFFF',
        gamesAccent: '#F59E0B',
        filesDark: '#0F1115',
      },
      aiSettings: {
        enabled: true,
        dailyLimitPerUser: 50,
        allowInExams: true,
        allowVoiceTTS: true,
        allowTranscription: true,
        systemDirective: 'أنت المساعد العلمي الذكي لمنصة المنارة. التزم بالدقة العلمية والأسلوب العربي الفصيح الميسر.',
      },
      announcements: [
        {
          id: 'ann_welcome',
          title: 'مرحباً بكم في منصة المنارة الشاملة',
          body: 'يمكنكم الآن استكشاف المصحف العثماني الكامل، والأكاديمية الذكية، وساحة البطولات، وبوابة الامتحانات.',
          targetSection: 'all',
          authorName: 'إدارة المنصة',
          createdAt: '2026-12-01T08:00:00.000Z',
        },
      ],
      events: [
        {
          id: 'evt_ramadan_hifz',
          title: 'مسابقة المراجعة الكبرى في القرآن الكريم',
          date: '2026-12-20',
          category: 'القرآن الكريم',
          description: 'تحدي أسبوعي في المتشابهات وإكمال الآيات بمشاركة كافة المراحل.',
        },
      ],
      maintenanceMode: false,
      registrationOpen: true,
    },
    auditLogs: [],
    aiUsageDaily: {},
    courses: [
      {
        id: 'course_arabic_grammar',
        title: 'النحو العربي التطبيقي',
        stage: 'المرحلة الثانوية',
        grade: 'الصف الثالث الثانوي',
        subject: 'اللغة العربية',
        description: 'دراسة شاملة للإعراب والجملة الاسمية والفعلية والممنوع من الصرف.',
        authorUid: 'SYSTEM',
        authorName: 'هيئة التدريس',
        visibility: 'public',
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
                mindMap: {
                  root: 'الجملة الاسمية',
                  branches: [
                    { label: 'المبتدأ', children: ['صريح', 'مؤوّل'] },
                    { label: 'الخبر', children: ['مفرد', 'جملة اسمية/فعلية', 'شبه جملة'] },
                  ],
                },
                flashcards: [
                  { front: 'ما أنواع الخبر في اللغة العربية؟', back: 'مفرد، وجملة (اسمية أو فعلية)، وشبه جملة (جار ومجرور أو ظرف).' },
                  { front: 'متى يتقدم الخبر وجوباً؟', back: 'إذا كان المبتدأ نكرة والخبر شبه جملة، أو إذا اتصل بالمبتدأ ضمير يعود على بعض الخبر.' },
                ],
                attachments: [],
                archived: false,
              },
            ],
          },
        ],
        createdAt: '2026-12-01T09:00:00.000Z',
        updatedAt: '2026-12-01T09:00:00.000Z',
      },
      {
        id: 'course_physics_mechanics',
        title: 'الفيزياء: الميكانيكا والحركة',
        stage: 'المرحلة الثانوية',
        grade: 'الصف الثاني الثانوي',
        subject: 'العلوم والفيزياء',
        description: 'قوانين نيوتن للحركة، الشغل والطاقة، وحفظ الزخم الخطي.',
        authorUid: 'SYSTEM',
        authorName: 'قسم العلوم',
        visibility: 'public',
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
                mindMap: {
                  root: 'قوانين نيوتن',
                  branches: [
                    { label: 'الأول: القصور الذاتي', children: ['ΣF = 0', 'ثبات السرعة'] },
                    { label: 'الثاني: الديناميكا', children: ['F = m·a', 'وحدة النيوتن'] },
                    { label: 'الثالث: الفعل ورد الفعل', children: ['متساويان مقداراً', 'متعاكسان اتجاهاً'] },
                  ],
                },
                flashcards: [
                  { front: 'ما وحدة قياس القوة في النظام الدولي؟', back: 'النيوتن (N) = كجم · م / ث²' },
                ],
                attachments: [],
                archived: false,
              },
            ],
          },
        ],
        createdAt: '2026-12-01T09:00:00.000Z',
        updatedAt: '2026-12-01T09:00:00.000Z',
      },
    ],
    assignments: [
      {
        id: 'assign_1',
        courseId: 'course_arabic_grammar',
        title: 'تدريب عملي: تحديد نوع الخبر وإعرابه',
        description: 'أعرب الجمل الآتية وحدد نوع الخبر في كل منها: (العلم نور)، (القرآن يهدي للتي هي أقوم)، (الكتاب فوق الطاولة).',
        authorUid: 'SYSTEM',
        dueAt: '2026-12-30T23:59:00.000Z',
        maxScore: 20,
        createdAt: '2026-12-01T10:00:00.000Z',
      },
    ],
    submissions: [],
    questionBank: [
      {
        id: 'qb_1',
        subject: 'اللغة العربية',
        lessonId: 'lesson_1_1',
        difficulty: 'سهل',
        type: 'mcq',
        prompt: 'في جملة "السماءُ صافيةٌ"، ما نوع الخبر؟',
        choices: ['خبر مفرد', 'خبر جملة فعلية', 'خبر شبه جملة', 'خبر جملة اسمية'],
        correctAnswer: 'خبر مفرد',
        points: 2,
      },
      {
        id: 'qb_2',
        subject: 'العلوم والفيزياء',
        lessonId: 'lesson_phys_1_1',
        difficulty: 'متوسط',
        type: 'mcq',
        prompt: 'إذا أثرت قوة مقدارها 20 نيوتن على جسم كتلته 4 كجم، فما تسارعه؟',
        choices: ['5 م/ث²', '80 م/ث²', '16 م/ث²', '0.2 م/ث²'],
        correctAnswer: '5 م/ث²',
        points: 3,
      },
      {
        id: 'qb_3',
        subject: 'القرآن الكريم',
        lessonId: 'quran_general',
        difficulty: 'سهل',
        type: 'tf',
        prompt: 'سورة البقرة هي أطول سورة في القرآن الكريم وعدد آياتها 286 آية.',
        choices: ['صح', 'خطأ'],
        correctAnswer: 'صح',
        points: 2,
      },
      {
        id: 'qb_4',
        subject: 'العلوم والفيزياء',
        lessonId: 'lesson_phys_1_1',
        difficulty: 'صعب',
        type: 'fill',
        prompt: 'ينص القانون الثاني لنيوتن على أن القوة المحصلة تساوي حاصل ضرب الكتلة في ______.',
        correctAnswer: 'التسارع',
        points: 3,
      },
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
        visibility: 'public',
        authorUid: 'SYSTEM',
        sections: [
          {
            id: 'sec_1',
            title: 'القسم الأول: الاختيار من متعدد والصح والخطأ',
            questions: [
              {
                id: 'q1',
                type: 'mcq',
                prompt: 'في جملة "العلمُ في الصدور"، ما نوع الخبر؟',
                choices: ['شبه جملة', 'مفرد', 'جملة فعلية', 'جملة اسمية'],
                correctAnswer: 'شبه جملة',
                points: 5,
              },
              {
                id: 'q2',
                type: 'tf',
                prompt: 'مجموع قياسات زوايا المثلث الداخلية يساوي 180 درجة.',
                choices: ['صح', 'خطأ'],
                correctAnswer: 'صح',
                points: 5,
              },
              {
                id: 'q3',
                type: 'fill',
                prompt: 'أول سورة نزلت على النبي ﷺ هي سورة ______.',
                correctAnswer: 'العلق',
                points: 5,
              },
              {
                id: 'q4',
                type: 'matching',
                prompt: 'صل كل مصطلح بتعريفه الصحيح:',
                pairs: [
                  { left: 'النيوتن', right: 'وحدة قياس القوة' },
                  { left: 'الجول', right: 'وحدة قياس الطاقة والشغل' },
                ],
                correctAnswer: 'النيوتن:وحدة قياس القوة|الجول:وحدة قياس الطاقة والشغل',
                points: 5,
              },
            ],
          },
          {
            id: 'sec_2',
            title: 'القسم الثاني: الأسئلة المقالية',
            questions: [
              {
                id: 'q5',
                type: 'essay',
                prompt: 'اشرح باختصار أهمية التدبر في فهم معاني القرآن الكريم وتطبيقها عملياً.',
                correctAnswer: '',
                points: 10,
              },
            ],
          },
        ],
        createdAt: '2026-12-01T10:00:00.000Z',
      },
    ],
    examAttempts: [],
    examAppeals: [],
    files: [],
    folders: [
      { id: 'folder_root', name: 'المكتبة الرئيسية', ownerUid: 'SYSTEM', parentId: null, createdAt: '2026-12-01T00:00:00.000Z' },
    ],
    tournaments: [
      {
        id: 'tourn_1',
        title: 'بطولة النخبة في المعلومات العامة والقرآن',
        gameType: 'quiz_blitz',
        mode: 'teams',
        status: 'open',
        participants: [],
        teams: [
          { name: 'فريق الفرسان', members: [], score: 0 },
          { name: 'فريق الرواد', members: [], score: 0 },
        ],
        bracket: [],
        creatorUid: 'SYSTEM',
        createdAt: '2026-12-01T12:00:00.000Z',
      },
    ],
    gameMatches: [],
    rewardShop: [
      { id: 'rew_gold_frame', name: 'إطار المنارة الذهبي', cost: 150, category: 'أوسمة', description: 'إطار مميز يظهر حول صورتك في المدينة الرقمية.' },
      { id: 'rew_scholar_badge', name: 'وسام الباحث المتفوق', cost: 300, category: 'شارات', description: 'شارة شرفية للمتفوقين في التحديات العلمية.' },
      { id: 'rew_quran_crown', name: 'تاج أهل القرآن', cost: 500, category: 'شارات', description: 'وسام خاص لحفاظ ومراجعي كتاب الله.' },
      { id: 'rew_streak_shield', name: 'درع الحماية اليومي', cost: 100, category: 'تعزيزات', description: 'يحفظ سلسلتك اليومية عند التغيب ليوم واحد.' },
    ],
    posts: [],
    conversations: [
      {
        id: 'conv_public_study',
        type: 'group',
        name: 'مجموعة المذاكرة الجماعية العامة',
        subject: 'عام',
        participants: [],
        createdBy: 'SYSTEM',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'chan_announcements',
        type: 'channel',
        name: 'قناة الإعلانات الرسمية',
        subject: 'إعلانات',
        participants: [],
        createdBy: 'SYSTEM',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    messages: {
      conv_public_study: [
        {
          id: 'msg_init_1',
          senderUid: 'SYSTEM',
          senderName: 'منصة المنارة',
          senderAiId: 'SYSTEM',
          text: 'مرحباً بكم في غرفة المذاكرة الجماعية. يمكنكم طرح الأسئلة ومشاركة الملفات هنا.',
          createdAt: '2026-12-01T08:00:00.000Z',
        },
      ],
      chan_announcements: [
        {
          id: 'msg_ann_1',
          senderUid: 'SYSTEM',
          senderName: 'الإدارة العليا',
          senderAiId: 'OWNER',
          text: 'تم تفعيل بوابة الاختبارات الذكية والمكتبة الرقمية الكاملة.',
          createdAt: '2026-12-01T08:00:00.000Z',
        },
      ],
    },
    friendships: [],
    notifications: [],
    reports: [],
    suggestions: [],
    calendarEvents: [],
    liveClasses: [
      {
        id: 'live_1',
        title: 'جلسة مباشرة: مراجعة أحكام التجويد ومخارج الحروف',
        subject: 'القرآن الكريم',
        instructorName: 'الشيخ عبد الرحمن المنصوري',
        scheduledAt: '2026-12-15T18:00:00.000Z',
        status: 'scheduled',
        attendees: [],
      },
      {
        id: 'live_2',
        title: 'بث مباشر: حل مسائل شاملة في الميكانيكا',
        subject: 'العلوم والفيزياء',
        instructorName: 'د. طارق السالم',
        scheduledAt: '2026-12-16T19:00:00.000Z',
        status: 'scheduled',
        attendees: [],
      },
    ],
    attendance: [],
    lessonRatings: [],
    studySessions: [],
    dailyChallenges: [
      { id: 'ch_daily_1', title: 'تحدي اليوم: أتمم 25 دقيقة تركيز + 10 آيات تلاوة', type: 'daily', rewardPoints: 50, targetMinutes: 25 },
      { id: 'ch_weekly_1', title: 'تحدي الأسبوع: اجتز اختبارين بنسبة أعلى من 85%', type: 'weekly', rewardPoints: 200, targetExams: 2 },
    ],
    certificates: [],
    quranCustomContent: {
      customReciters: [],
      customSurahNotes: [],
    },
  };
}

let cachedDB: ServerDB | null = null;

export function getDB(): ServerDB {
  if (cachedDB) return cachedDB;
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as ServerDB;
      cachedDB = {
        ...createInitialDB(),
        ...parsed,
        roles: { ...DEFAULT_ROLES, ...(parsed.roles || {}) },
      };
      return cachedDB;
    } catch (err) {
      console.error('Failed reading server-db.json, initializing fresh DB:', err);
    }
  }
  cachedDB = createInitialDB();
  saveDB(cachedDB);
  return cachedDB;
}

export function saveDB(db: ServerDB): void {
  cachedDB = db;
  const tmpFile = path.resolve(DATA_DIR, `server-db.${Date.now()}.tmp`);
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function appendAuditLog(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): AuditLogEntry {
  const db = getDB();
  const item: AuditLogEntry = {
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ...entry,
    createdAt: new Date().toISOString(),
  };
  db.auditLogs.unshift(item);
  if (db.auditLogs.length > 2000) {
    db.auditLogs = db.auditLogs.slice(0, 2000);
  }
  saveDB(db);
  return item;
}

export function safeResolveInDir(baseDir: string, unsafeRelPath: string): string {
  const cleaned = path.basename(unsafeRelPath);
  const resolved = path.resolve(baseDir, cleaned);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid file path');
  }
  return resolved;
}

export function getOrCreateSessionSecret(): string {
  const db = getDB();
  if (db.sessionSecret && db.sessionSecret.length >= 32) {
    return db.sessionSecret;
  }
  // Generate deterministic-length random secret once and persist across restarts
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  db.sessionSecret = hex;
  saveDB(db);
  return hex;
}
