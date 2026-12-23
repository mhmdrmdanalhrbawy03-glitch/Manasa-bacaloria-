import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isLikelyMojibake, repairArabicMojibake } from './textSanitize.ts';
import { STARTER_SUBJECTS, STARTER_TEACHER_COURSES } from './starterCatalog.ts';

const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
export const DATA_DIR = IS_SERVERLESS
  ? path.resolve(os.tmpdir(), 'manara-data')
  : path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
export const QURAN_CACHE_DIR = path.resolve(DATA_DIR, 'quran-cache');
const DB_FILE = path.resolve(DATA_DIR, 'server-db.json');
const DB_BACKUP_FILE = path.resolve(DATA_DIR, 'server-db.backup.json');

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
  bacTrack?: string;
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
  completedLessons?: string[];
  unlockedCourseIds?: string[];
  unlockedAllCourses?: boolean;
  unlockedCourseExpiries?: Record<string, string>;
  unlockedAllExpiresAt?: string;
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

export interface SupportAttachment {
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}

export interface SupportMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderAiId: string;
  senderTier: number;
  isStaffReply: boolean;
  text: string;
  attachments: SupportAttachment[];
  createdAt: string;
}

export interface SupportThread {
  uid: string;
  userName: string;
  userAiId: string;
  bacTrack: string;
  topic: string;
  status: 'open' | 'resolved';
  unreadForStaff: number;
  unreadForUser: number;
  updatedAt: string;
  createdAt: string;
  messages: SupportMessage[];
}

export interface PendingRoleAssignment {
  tier: number;
  customRoleId?: string;
  roleName: string;
  isTeacher?: boolean;
  isVerified?: boolean;
  assignedBy: string;
  updatedAt: string;
}

export interface ServerDB {
  sessionSecret?: string;
  ownerPinHash?: string;
  ownerPinSalt?: string;
  users: Record<string, ServerUser>;
  aiIdToUid: Record<string, string>;
  pendingRoleAssignments?: Record<string, PendingRoleAssignment>;
  roles: Record<string, RoleDefinition>;
  platformConfig: PlatformConfigState;
  auditLogs: AuditLogEntry[];
  aiUsageDaily: Record<string, Record<string, number>>; // date -> uid -> count
  subjects: any[];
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
  supportThreads: Record<string, SupportThread>;
  friendships: any[];
  notifications: any[];
  banners: any[];
  reports: any[];
  suggestions: any[];
  calendarEvents: any[];
  liveClasses: any[];
  attendance: any[];
  lessonRatings: any[];
  lessonQuestions?: LessonQuestionItem[];
  studySessions: any[];
  dailyChallenges: any[];
  certificates: any[];
  courseCodes?: CourseAccessCode[];
  paymentSettings?: PaymentSettings;
  paymentRequests?: PaymentRequest[];
  catalogSeededV1?: boolean;
  quranCustomContent: {
    customReciters: any[];
    customSurahNotes: any[];
  };
}

export interface LessonQuestionReply {
  id: string;
  authorUid: string;
  authorName: string;
  authorAiId: string;
  authorRoleName?: string;
  isTeacherReply: boolean;
  text: string;
  createdAt: string;
}

export interface LessonQuestionItem {
  id: string;
  courseId: string;
  lessonId: string;
  lessonTitle: string;
  authorUid: string;
  authorName: string;
  authorAiId: string;
  text: string;
  timestampSec?: number;
  upvotes: string[];
  isResolved: boolean;
  replies: LessonQuestionReply[];
  createdAt: string;
  updatedAt: string;
}

export interface CourseAccessCodeRedemption {
  uid: string;
  userName: string;
  userAiId: string;
  redeemedAt: string;
  durationDays?: number;
  amountSnapshot?: number;
  currencySnapshot?: string;
}

export interface CourseAccessCode {
  id: string;
  code: string;
  scope: 'course' | 'all';
  courseId?: string;
  courseTitle?: string;
  maxUses: number;
  usesCount: number;
  isActive: boolean;
  note?: string;
  expiresAt?: string;
  durationDays?: number; // 0 or undefined = lifetime access
  createdByUid: string;
  createdByName: string;
  createdAt: string;
  redemptions: CourseAccessCodeRedemption[];
}

export interface PaymentMethodItem {
  id: string;
  label: string;
  type: 'wallet' | 'instapay' | 'bank' | 'cash' | 'other';
  accountValue: string;
  accountHolder?: string;
  instructions?: string;
  enabled: boolean;
}

export interface PaymentSettings {
  methods: PaymentMethodItem[];
  generalNote: string;
  supportContact: string;
  requireReceiptImage: boolean;
  allowManualRequests: boolean;
  defaultCurrency: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface PaymentRequest {
  id: string;
  studentUid: string;
  studentName: string;
  studentAiId: string;
  studentEmail: string;
  courseId: string;
  courseTitle: string;
  amount: number; // Server-computed authoritative price
  currency: string;
  durationDays: number; // 0 = lifetime
  methodId: string;
  methodLabel: string;
  senderInfo: string; // phone / handle / transfer reference
  receiptImageUrl?: string; // validated base64 data:image/(jpeg|png|webp)
  studentNote?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewNote?: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export function createDefaultPaymentSettings(): PaymentSettings {
  return {
    methods: [
      {
        id: 'method_wallet',
        label: 'محفظة إلكترونية (فودافون كاش / أورنج / اتصالات)',
        type: 'wallet',
        accountValue: '',
        accountHolder: '',
        instructions: 'حوّل المبلغ المطلوب ثم اكتب رقم المحفظة المُرسِل وأرفق صورة إيصال التحويل.',
        enabled: true,
      },
      {
        id: 'method_instapay',
        label: 'إنستا باي (InstaPay)',
        type: 'instapay',
        accountValue: '',
        accountHolder: '',
        instructions: 'قم بالتحويل إلى عنوان InstaPay ثم أدخل اسم الحساب أو رقم المرجع مع صورة الإيصال.',
        enabled: true,
      },
      {
        id: 'method_bank',
        label: 'تحويل بنكي / فوري',
        type: 'bank',
        accountValue: '',
        accountHolder: '',
        instructions: 'أرسل التحويل وأرفق رقم العملية وصورة الإيصال ليتم تفعيل اشتراكك فور المراجعة.',
        enabled: false,
      },
    ],
    generalNote: 'يتم مراجعة طلبات الدفع وتفعيل الكورسات في أسرع وقت وإرسال إشعار فوري لحسابك عند الموافقة.',
    supportContact: '',
    requireReceiptImage: false,
    allowManualRequests: true,
    defaultCurrency: 'ج.م',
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
    pendingRoleAssignments: {},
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
      externalLinks: [],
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
      announcements: [],
      events: [],
      maintenanceMode: false,
      registrationOpen: true,
    },
    auditLogs: [],
    aiUsageDaily: {},
    subjects: [],
    courses: [],
    assignments: [],
    submissions: [],
    questionBank: [],
    exams: [],
    examAttempts: [],
    examAppeals: [],
    files: [],
    folders: [
      { id: 'folder_root', name: 'المكتبة الرئيسية', ownerUid: 'SYSTEM', parentId: null, createdAt: '2026-12-01T00:00:00.000Z' },
    ],
    tournaments: [],
    gameMatches: [],
    rewardShop: [],
    posts: [],
    conversations: [
      {
        id: 'conv_public_study',
        type: 'group',
        name: 'غرفة المذاكرة العامة — الثانية باكالوريا',
        subject: 'جميع المسالك',
        participants: [],
        createdBy: 'SYSTEM',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'conv_math_physics',
        type: 'group',
        name: 'نقاش الرياضيات والفيزياء والكيمياء',
        subject: 'المسالك العلمية',
        participants: [],
        createdBy: 'SYSTEM',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'conv_svt_philo',
        type: 'group',
        name: 'علوم الحياة والأرض والفلسفة واللغات',
        subject: 'SVT والآداب',
        participants: [],
        createdBy: 'SYSTEM',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'conv_official_news',
        type: 'channel',
        name: 'إعلانات وتوجيهات أكاديمية المنارة',
        subject: 'الإدارة',
        participants: [],
        createdBy: 'SYSTEM',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    messages: {
      conv_public_study: [
        {
          id: 'msg_welcome_public',
          senderUid: 'SYSTEM',
          senderName: 'إدارة أكاديمية المنارة',
          senderAiId: 'MNR-ADMIN',
          text: 'مرحباً بكم في غرفة المذاكرة الفورية لطلبة الثانية باكالوريا! شاركوا أسئلتكم، ملخصاتكم، وصور التمارين هنا.',
          createdAt: '2026-12-01T08:00:00.000Z',
        },
      ],
      conv_math_physics: [],
      conv_svt_philo: [],
      conv_official_news: [
        {
          id: 'msg_welcome_news',
          senderUid: 'SYSTEM',
          senderName: 'إدارة أكاديمية المنارة',
          senderAiId: 'MNR-ADMIN',
          text: 'قناة الإعلانات الرسمية لمستجدات الدروس، الفروض، والاختبارات التجريبية.',
          createdAt: '2026-12-01T08:00:00.000Z',
        },
      ],
    },
    supportThreads: {},
    friendships: [],
    notifications: [],
    banners: [],
    reports: [],
    suggestions: [],
    calendarEvents: [],
    liveClasses: [],
    attendance: [],
    lessonRatings: [],
    lessonQuestions: [],
    studySessions: [],
    dailyChallenges: [],
    certificates: [],
    courseCodes: [],
    paymentSettings: createDefaultPaymentSettings(),
    paymentRequests: [],
    quranCustomContent: {
      customReciters: [],
      customSurahNotes: [],
    },
  };
}

let cachedDB: ServerDB | null = null;

function repairLoadedDbNames(db: ServerDB): boolean {
  let modified = false;
  for (const user of Object.values(db.users || {})) {
    const emailHandle = (user.email || '').split('@')[0] || 'عضو المنارة';
    const fixedDisplay = repairArabicMojibake(user.displayName || '', emailHandle);
    if (fixedDisplay && fixedDisplay !== user.displayName) {
      user.displayName = fixedDisplay;
      modified = true;
    }
    const fixedUser = repairArabicMojibake(user.username || '', '');
    if (user.username && isLikelyMojibake(user.username)) {
      user.username =
        (fixedUser && !isLikelyMojibake(fixedUser) ? fixedUser : fixedDisplay)
          .trim()
          .replace(/\s+/g, '_')
          .replace(/[^\u0600-\u06FFa-zA-Z0-9_.-]/g, '')
          .slice(0, 32) || 'عضو_المنارة';
      modified = true;
    }
  }
  return modified;
}

function ensureDefaultConversations(db: ServerDB): boolean {
  let modified = false;
  const seeded = createInitialDB();
  if (!Array.isArray(db.conversations)) {
    db.conversations = [];
    modified = true;
  }
  if (!db.messages || typeof db.messages !== 'object') {
    db.messages = {};
    modified = true;
  }
  if (!db.pendingRoleAssignments || typeof db.pendingRoleAssignments !== 'object') {
    db.pendingRoleAssignments = {};
    modified = true;
  }
  if (!Array.isArray(db.banners)) {
    db.banners = [];
    modified = true;
  }
  for (const defConv of seeded.conversations) {
    if (!db.conversations.some((c) => c && c.id === defConv.id)) {
      db.conversations.push(defConv);
      modified = true;
    }
    if (!Array.isArray(db.messages[defConv.id])) {
      db.messages[defConv.id] = seeded.messages[defConv.id] ? [...seeded.messages[defConv.id]] : [];
      modified = true;
    }
  }
  return modified;
}

function ensureStarterAcademyCatalog(db: ServerDB): boolean {
  if (db.catalogSeededV1) return false;
  let modified = false;
  if (!Array.isArray(db.subjects)) {
    db.subjects = [];
    modified = true;
  }
  if (!Array.isArray(db.courses)) {
    db.courses = [];
    modified = true;
  }

  const existingSubjectNames = new Set(
    db.subjects.map((s: any) => String(s?.name || '').trim().toLowerCase()).filter(Boolean)
  );
  for (const subj of STARTER_SUBJECTS) {
    const key = subj.name.trim().toLowerCase();
    if (!db.subjects.some((s: any) => s?.id === subj.id) && !existingSubjectNames.has(key)) {
      db.subjects.push({ ...subj });
      existingSubjectNames.add(key);
      modified = true;
    }
  }

  const existingCourseIds = new Set(db.courses.map((c: any) => String(c?.id || '')).filter(Boolean));
  for (const course of STARTER_TEACHER_COURSES) {
    if (!existingCourseIds.has(course.id)) {
      db.courses.push(JSON.parse(JSON.stringify(course)));
      existingCourseIds.add(course.id);
      modified = true;
    }
  }

  db.catalogSeededV1 = true;
  return modified || true;
}

function loadDbFileSafe(filePath: string): ServerDB | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw || raw.trim().length < 2) return null;
    const parsed = JSON.parse(raw) as ServerDB;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch (err) {
    console.error(`Failed reading ${path.basename(filePath)}:`, err);
    return null;
  }
}

export function getDB(): ServerDB {
  if (cachedDB) return cachedDB;
  const parsed = loadDbFileSafe(DB_FILE) || loadDbFileSafe(DB_BACKUP_FILE);
  if (parsed) {
    cachedDB = {
      ...createInitialDB(),
      ...parsed,
      pendingRoleAssignments: parsed.pendingRoleAssignments || {},
      courseCodes: Array.isArray(parsed.courseCodes) ? parsed.courseCodes : [],
      paymentSettings:
        parsed.paymentSettings && typeof parsed.paymentSettings === 'object'
          ? {
              ...createDefaultPaymentSettings(),
              ...parsed.paymentSettings,
              methods: Array.isArray(parsed.paymentSettings.methods)
                ? parsed.paymentSettings.methods
                : createDefaultPaymentSettings().methods,
            }
          : createDefaultPaymentSettings(),
      paymentRequests: Array.isArray(parsed.paymentRequests) ? parsed.paymentRequests : [],
      liveClasses: Array.isArray(parsed.liveClasses) ? parsed.liveClasses : [],
      attendance: Array.isArray(parsed.attendance) ? parsed.attendance : [],
      lessonQuestions: Array.isArray(parsed.lessonQuestions) ? parsed.lessonQuestions : [],
      roles: { ...DEFAULT_ROLES, ...(parsed.roles || {}) },
    };
    const repaired = repairLoadedDbNames(cachedDB);
    const seededRooms = ensureDefaultConversations(cachedDB);
    const seededCatalog = ensureStarterAcademyCatalog(cachedDB);
    if (repaired || seededRooms || seededCatalog || !fs.existsSync(DB_FILE)) {
      saveDB(cachedDB);
    }
    return cachedDB;
  }
  cachedDB = createInitialDB();
  ensureStarterAcademyCatalog(cachedDB);
  saveDB(cachedDB);
  return cachedDB;
}

let diskWriteInFlight: Promise<void> | null = null;
let diskWritePending = false;
let shutdownHooksInstalled = false;

function writeDbSyncSnapshot(db: ServerDB): void {
  const tmpFile = path.resolve(DATA_DIR, `server-db.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`);
  if (fs.existsSync(DB_FILE)) {
    try {
      const stat = fs.statSync(DB_FILE);
      if (stat.size > 20) fs.copyFileSync(DB_FILE, DB_BACKUP_FILE);
    } catch {
      // non-fatal backup copy
    }
  }
  fs.writeFileSync(tmpFile, JSON.stringify(db), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

async function flushDbAsync(): Promise<void> {
  if (!cachedDB) return;
  const payload = JSON.stringify(cachedDB);
  const tmpFile = path.resolve(DATA_DIR, `server-db.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`);
  try {
    const stat = await fs.promises.stat(DB_FILE);
    if (stat.size > 20) {
      await fs.promises.copyFile(DB_FILE, DB_BACKUP_FILE);
    }
  } catch {
    // non-fatal backup copy
  }
  await fs.promises.writeFile(tmpFile, payload, 'utf8');
  await fs.promises.rename(tmpFile, DB_FILE);
}

function scheduleDiskWrite(): void {
  if (!shutdownHooksInstalled) {
    shutdownHooksInstalled = true;
    const flushNow = () => {
      try {
        if (cachedDB && diskWritePending) {
          writeDbSyncSnapshot(cachedDB);
          diskWritePending = false;
        }
      } catch {
        // ignore shutdown flush error
      }
    };
    process.once('beforeExit', flushNow);
    process.once('SIGINT', () => {
      flushNow();
      process.exit(0);
    });
    process.once('SIGTERM', () => {
      flushNow();
      process.exit(0);
    });
  }

  diskWritePending = true;
  if (diskWriteInFlight) return;

  diskWriteInFlight = (async () => {
    while (diskWritePending) {
      diskWritePending = false;
      try {
        await flushDbAsync();
      } catch (err) {
        console.error('Async saveDB flush failed, retrying sync fallback:', err);
        try {
          if (cachedDB) writeDbSyncSnapshot(cachedDB);
        } catch {
          // ignore
        }
      }
    }
  })().finally(() => {
    diskWriteInFlight = null;
    if (diskWritePending) {
      scheduleDiskWrite();
    }
  });
}

export function saveDB(db: ServerDB): void {
  cachedDB = db;
  scheduleDiskWrite();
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
