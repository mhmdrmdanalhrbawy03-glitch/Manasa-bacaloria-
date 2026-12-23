import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BellRing,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  CloudUpload,
  Crown,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Film,
  Flag,
  FolderKanban,
  GraduationCap,
  Info,
  KeyRound,
  Layers,
  LayoutGrid,
  Lock,
  Megaphone,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  Sliders,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, translateNetworkError } from '../lib/api';
import {
  batchSendNotificationsToFirestore,
  deleteBannerFromFirestore,
  deleteCourseFromFirestore,
  deleteExamFromFirestore,
  deleteFileFromFirestore,
  deletePostFromFirestore,
  fetchAllRoleGrantsFromFirestore,
  fetchAllUsersFromFirestore,
  fetchAuditLogsFromFirestore,
  fetchBannersFromFirestore,
  fetchCoursesFromFirestore,
  fetchExamsFromFirestore,
  fetchFilesFromFirestore,
  fetchPlatformConfigFromFirestore,
  fetchPostsFromFirestore,
  fetchReportsFromFirestore,
  fetchRolesFromFirestore,
  fetchSupportThreadsFromFirestore,
  hasVerifiedFirebaseAuth,
  isFirebasePrimaryOwner,
  PRIMARY_OWNER_EMAIL,
  readAdminUsersSnapshot,
  syncBannerToFirestore,
  syncCourseToFirestore,
  syncExamToFirestore,
  syncFileToFirestore,
  syncPlatformConfigToFirestore,
  syncRoleToFirestore,
  syncSubjectsToFirestore,
  syncUserProfileToFirestore,
  updateUserRoleInFirestore,
  upsertRoleGrantToFirestore,
  writeAdminUsersSnapshot,
  writeConfigSnapshot,
  writeEduSnapshot,
} from '../lib/firestoreSync';
import {
  CourseCurriculumStudioDrawer,
  CreateCourseStudioModal,
} from './TeacherCourseStudio';
import { BAC2_HARD_EXAMS } from '../data/bac2Exams';
import {
  BAC_TRACKS,
  type BannerAudience,
  type BannerTargetSection,
  type BannerVariant,
  type MainSectionKey,
  type NotificationPriority,
  type PlatformBanner,
  type PlatformConfig,
  type RolePermissions,
  type UserProfile,
} from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  permissions: RolePermissions;
  config: PlatformConfig;
  onConfigUpdated: (cfg: PlatformConfig) => void;
  onBannersUpdated?: () => void;
  onOpenSupport?: () => void;
}

type AdminTab =
  | 'kpis'
  | 'courses'
  | 'users'
  | 'roles'
  | 'banners'
  | 'moderation'
  | 'sections'
  | 'ai'
  | 'quran_admin'
  | 'reports'
  | 'security';

const PERMISSION_LABELS: Array<{ key: keyof RolePermissions; label: string }> = [
  { key: 'canManageSections', label: 'إدارة الأقسام الرئيسية والصفحات' },
  { key: 'canEditUI', label: 'تعديل التصميم والألوان والهوية' },
  { key: 'canAddSurahs', label: 'إضافة ملاحظات ومحتوى السور' },
  { key: 'canAddReciters', label: 'إضافة قراء وتلاوات مخصصة' },
  { key: 'canManageCourses', label: 'إدارة المواد والواجبات وتصحيحها' },
  { key: 'canManageTeachers', label: 'إدارة المعلمين' },
  { key: 'canManageUsers', label: 'إدارة الحسابات والتوثيق والإيقاف' },
  { key: 'canAddModerators', label: 'تعيين مشرفين' },
  { key: 'canDeleteContent', label: 'حذف المحتوى المخالف' },
  { key: 'canEditFiles', label: 'تعديل وإدارة المكتبة والملفات' },
  { key: 'canManageExams', label: 'إنشاء وإدارة الامتحانات وبنك الأسئلة' },
  { key: 'canGradeAppeals', label: 'مراجعة التظلمات وإعادة التصحيح' },
  { key: 'canManageGames', label: 'إدارة الألعاب والبطولات' },
  { key: 'canManageAI', label: 'التحكم في حدود وميزات الذكاء الاصطناعي' },
  { key: 'canSendGlobalNotifications', label: 'نشر البانرات والتنبيهات العامة' },
  { key: 'canReviewReports', label: 'مراجعة البلاغات والاقتراحات' },
  { key: 'canViewAuditLogs', label: 'الاطلاع على سجل العمليات الكامل' },
  { key: 'canManageBackups', label: 'النسخ الاحتياطي والاستعادة' },
];

const SECTION_LABELS: Record<string, string> = {
  all: 'كافة المنصة',
  quran: 'القرآن الكريم',
  education: 'التعليم والمناهج',
  games: 'الألعاب الذكية',
  files: 'المكتبة والامتحانات',
  support: 'الدعم الفني',
  community: 'المجتمع الدراسي',
};

const AUDIENCE_LABELS: Record<BannerAudience, string> = {
  all: 'جميع الأعضاء',
  students: 'الطلاب فقط',
  teachers: 'المعلمون فقط',
  moderators: 'المشرفون والإدارة',
};

const VARIANT_META: Record<
  BannerVariant,
  { label: string; toneClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  info: {
    label: 'إخباري',
    toneClass: 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/60',
    Icon: Info,
  },
  success: {
    label: 'تحديث / إنجاز',
    toneClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60',
    Icon: CheckCircle2,
  },
  warning: {
    label: 'تنبيه هام',
    toneClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60',
    Icon: AlertTriangle,
  },
  urgent: {
    label: 'عاجل',
    toneClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60',
    Icon: Megaphone,
  },
};

export default function OwnerAdminConsole({
  open,
  onClose,
  user,
  permissions,
  config,
  onConfigUpdated,
  onBannersUpdated,
  onOpenSupport,
}: Props) {
  const [tab, setTab] = useState<AdminTab>('kpis');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [metrics, setMetrics] = useState<any>({});
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [rolesList, setRolesList] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [ticketNoteMap, setTicketNoteMap] = useState<Record<string, string>>({});
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [ownerPinConfigured, setOwnerPinConfigured] = useState(false);

  // Live Banners Studio
  const [bannersList, setBannersList] = useState<PlatformBanner[]>([]);
  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerBody, setBannerBody] = useState('');
  const [bannerVariant, setBannerVariant] = useState<BannerVariant>('info');
  const [bannerSection, setBannerSection] = useState<BannerTargetSection>('all');
  const [bannerAudience, setBannerAudience] = useState<BannerAudience>('all');
  const [bannerCtaLabel, setBannerCtaLabel] = useState('');
  const [bannerLinkSection, setBannerLinkSection] = useState<'' | MainSectionKey | 'support' | 'community'>('');
  const [bannerCtaUrl, setBannerCtaUrl] = useState('');
  const [bannerPinned, setBannerPinned] = useState(true);
  const [bannerActive, setBannerActive] = useState(true);
  const [bannerDismissible, setBannerDismissible] = useState(true);
  const [bannerExpiresAt, setBannerExpiresAt] = useState('');
  const [savingBanner, setSavingBanner] = useState(false);

  // Global notification broadcaster
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [notifAudience, setNotifAudience] = useState<BannerAudience>('all');
  const [notifPriority, setNotifPriority] = useState<NotificationPriority>('normal');
  const [notifCategory, setNotifCategory] = useState('broadcast');
  const [notifLinkSection, setNotifLinkSection] = useState<'all' | MainSectionKey | 'support' | 'community'>('all');
  const [sendingNotif, setSendingNotif] = useState(false);

  // Moderation queue
  const [modQueue, setModQueue] = useState<{ posts: any[]; courses: any[]; exams: any[]; files: any[] }>({
    posts: [],
    courses: [],
    exams: [],
    files: [],
  });
  const [modFilter, setModFilter] = useState<'all' | 'posts' | 'courses' | 'exams' | 'files'>('all');
  const [modSearch, setModSearch] = useState('');

  // Courses, Lessons & Subject Types Studio (Control Panel)
  const [eduCourses, setEduCourses] = useState<any[]>([]);
  const [eduSubjects, setEduSubjects] = useState<any[]>([]);
  const [eduExams, setEduExams] = useState<any[]>([]);
  const [fsCoursesMap, setFsCoursesMap] = useState<Map<string, any>>(new Map());
  const [fsExamsMap, setFsExamsMap] = useState<Map<string, any>>(new Map());
  const [syncingExamsCloud, setSyncingExamsCloud] = useState(false);
  const [coursesSubTab, setCoursesSubTab] = useState<'courses' | 'subjects'>('courses');
  const [courseSearch, setCourseSearch] = useState('');
  const [courseSubjectFilter, setCourseSubjectFilter] = useState('all');
  const [coursePricingFilter, setCoursePricingFilter] = useState<'all' | 'free' | 'paid'>('all');
  const [courseVisibilityFilter, setCourseVisibilityFilter] = useState<'all' | 'public' | 'private'>('all');
  const [showCreateCourseModal, setShowCreateCourseModal] = useState(false);
  const [studioCourse, setStudioCourse] = useState<any | null>(null);
  const [syncingCoursesCloud, setSyncingCoursesCloud] = useState(false);
  const [busyCourseId, setBusyCourseId] = useState<string | null>(null);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectTrack, setNewSubjectTrack] = useState('جميع المسالك');
  const [newSubjectDesc, setNewSubjectDesc] = useState('');
  const [newSubjectColor, setNewSubjectColor] = useState('#0F766E');
  const [savingSubject, setSavingSubject] = useState(false);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [editingSubjectDraft, setEditingSubjectDraft] = useState({ name: '', bacTrack: 'جميع المسالك', description: '', accentColor: '#0F766E' });

  // Secondary PIN & Email Password for sensitive OWNER actions
  const [ownerPinInput, setOwnerPinInput] = useState('');
  const [newOwnerPin, setNewOwnerPin] = useState('');
  const [currentOwnerPin, setCurrentOwnerPin] = useState('');
  const [newOwnerEmailPass, setNewOwnerEmailPass] = useState('');

  // Users filter & Moderator promotion form
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'moderators' | 'teachers' | 'students' | 'suspended'>('all');
  const [managingUid, setManagingUid] = useState<string | null>(null);
  const [promoteIdent, setPromoteIdent] = useState('');
  const [promoteName, setPromoteName] = useState('');
  const [promoteRoleKey, setPromoteRoleKey] = useState('4');
  const [promoteTeacher, setPromoteTeacher] = useState(false);
  const [promoteVerify, setPromoteVerify] = useState(true);
  const [promoting, setPromoting] = useState(false);

  // Custom role builder
  const [roleName, setRoleName] = useState('');
  const [roleTier, setRoleTier] = useState(5);
  const [roleDesc, setRoleDesc] = useState('');
  const [rolePerms, setRolePerms] = useState<RolePermissions>({
    canManageSections: false,
    canEditUI: false,
    canAddSurahs: true,
    canAddReciters: true,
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
  });

  // Config local draft
  const [draftConfig, setDraftConfig] = useState<PlatformConfig>(config);
  const [newPageTitle, setNewPageTitle] = useState('');
  const [newPageSlug, setNewPageSlug] = useState('');
  const [newPageContent, setNewPageContent] = useState('');
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventDate, setNewEventDate] = useState('');
  const [newLinkTitle, setNewLinkTitle] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');

  // Custom Quran content
  const [reciterName, setReciterName] = useState('');
  const [reciterRiwayah, setReciterRiwayah] = useState('حفص عن عاصم');
  const [reciterUrl, setReciterUrl] = useState('');
  const [surahNoteNum, setSurahNoteNum] = useState(1);
  const [surahNoteText, setSurahNoteText] = useState('');

  const isOwner = Boolean(
    user && (user.tier === 1 || String(user.email || '').toLowerCase() === PRIMARY_OWNER_EMAIL)
  );
  const canPromoteModerators = isOwner || Boolean(permissions.canAddModerators);
  const assignableRoles = rolesList.filter((r) => {
    if (Number(r.tier) <= 1) return false;
    if (isOwner) return true;
    return Number(r.tier) > Number(user?.tier || 10);
  });
  const defaultPromoteTier = isOwner ? 4 : Math.min(10, Math.max(2, Number(user?.tier || 4) + 1));

  useEffect(() => {
    setDraftConfig(config);
  }, [config]);

  const mergeUserDirectory = (lists: UserProfile[][]): UserProfile[] => {
    const byUid = new Map<string, UserProfile>();
    const emailToUid = new Map<string, string>();
    const isSyntheticEmail = (em?: string) =>
      !em ||
      em.endsWith('@session.almanara.local') ||
      em.endsWith('@synced.almanara.local') ||
      em.endsWith('@pending.almanara.local');

    for (const list of lists) {
      for (const u of list || []) {
        if (!u || !u.uid) continue;
        const em = String(u.email || '').trim().toLowerCase();
        const existingKey = (em && !isSyntheticEmail(em) && emailToUid.get(em)) || u.uid;
        const prev = byUid.get(existingKey);
        if (!prev) {
          byUid.set(u.uid, u);
          if (em && !isSyntheticEmail(em)) emailToUid.set(em, u.uid);
        } else {
          const isPrimary = em === PRIMARY_OWNER_EMAIL || prev.tier === 1 || u.tier === 1;
          const keepHigherTier = isPrimary
            ? 1
            : u.tier >= 2 && prev.tier === 0
              ? u.tier
              : prev.tier >= 2 && u.tier === 0
                ? prev.tier
                : new Date(u.createdAt || 0).getTime() >= new Date(prev.createdAt || 0).getTime()
                  ? u.tier
                  : prev.tier;
          const merged: UserProfile = {
            ...prev,
            ...u,
            uid: prev.uid,
            email: !isSyntheticEmail(prev.email)
              ? prev.email
              : !isSyntheticEmail(u.email)
                ? u.email
                : prev.email || u.email,
            tier: keepHigherTier,
            roleName:
              keepHigherTier === 1
                ? 'المالك الرئيسي (OWNER)'
                : u.tier === keepHigherTier && u.roleName
                  ? u.roleName
                  : prev.roleName || u.roleName,
            customRoleId: u.customRoleId || prev.customRoleId,
            isTeacher: Boolean(prev.isTeacher || u.isTeacher),
            isVerified: Boolean(prev.isVerified || u.isVerified || isPrimary),
            points: Math.max(Number(prev.points || 0), Number(u.points || 0)),
          };
          byUid.set(prev.uid, merged);
          if (em && !isSyntheticEmail(em)) emailToUid.set(em, prev.uid);
        }
      }
    }
    return Array.from(byUid.values()).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
  };

  const mergeBannersList = (a: PlatformBanner[] = [], b: PlatformBanner[] = []): PlatformBanner[] => {
    const map = new Map<string, PlatformBanner>();
    for (const item of [...a, ...b]) {
      if (!item?.id) continue;
      const prev = map.get(item.id);
      const prevTs = prev ? new Date(prev.updatedAt || prev.createdAt || 0).getTime() : -1;
      const nextTs = new Date(item.updatedAt || item.createdAt || 0).getTime();
      if (!prev || nextTs >= prevTs) {
        map.set(item.id, item);
      }
    }
    return Array.from(map.values()).sort((x, y) => {
      if (Boolean(y.isPinned) !== Boolean(x.isPinned)) return y.isPinned ? 1 : -1;
      return new Date(y.updatedAt || y.createdAt || 0).getTime() - new Date(x.updatedAt || x.createdAt || 0).getTime();
    });
  };

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    const cachedSnap = readAdminUsersSnapshot();
    if (usersList.length === 0 && cachedSnap.users.length > 0) {
      setUsersList(cachedSnap.users);
      if (cachedSnap.roles.length > 0) setRolesList(cachedSnap.roles);
    }

    try {
      const canUseFs = hasVerifiedFirebaseAuth();
      const [
        data,
        queue,
        apiBanners,
        eduOverview,
        fsCfg,
        fsUsers,
        fsRoles,
        fsGrants,
        fsCourses,
        fsExams,
        fsFiles,
        fsPosts,
        fsReports,
        fsSupport,
        fsLogs,
        fsBanners,
      ] = await Promise.all([
        apiFetch<any>('/api/platform/admin/dashboard'),
        apiFetch<any>('/api/platform/admin/moderation-queue').catch(() => ({
          posts: [],
          courses: [],
          exams: [],
          files: [],
        })),
        apiFetch<{ banners: PlatformBanner[] }>('/api/platform/admin/banners').catch(() => ({ banners: [] })),
        apiFetch<any>('/api/platform/education/overview').catch(() => ({ courses: [], subjects: [] })),
        fetchPlatformConfigFromFirestore().catch(() => null),
        canUseFs ? fetchAllUsersFromFirestore().catch(() => []) : Promise.resolve([]),
        canUseFs ? fetchRolesFromFirestore().catch(() => []) : Promise.resolve([]),
        canUseFs ? fetchAllRoleGrantsFromFirestore().catch(() => []) : Promise.resolve([]),
        canUseFs ? fetchCoursesFromFirestore(true).catch(() => []) : Promise.resolve([]),
        canUseFs ? fetchExamsFromFirestore(true).catch(() => []) : Promise.resolve([]),
        canUseFs ? fetchFilesFromFirestore(true).catch(() => []) : Promise.resolve([]),
        canUseFs ? fetchPostsFromFirestore(true).catch(() => []) : Promise.resolve([]),
        canUseFs ? fetchReportsFromFirestore(true).catch(() => []) : Promise.resolve([]),
        canUseFs ? fetchSupportThreadsFromFirestore(true).catch(() => []) : Promise.resolve([]),
        canUseFs ? fetchAuditLogsFromFirestore().catch(() => []) : Promise.resolve([]),
        canUseFs ? fetchBannersFromFirestore(true).catch(() => []) : Promise.resolve([]),
      ]);

      // Track live Firestore course & exam copies so the owner can see exact server vs cloud counts
      const nextFsMap = new Map<string, any>();
      for (const fc of fsCourses || []) {
        if (fc?.id) nextFsMap.set(fc.id, fc);
      }
      setFsCoursesMap(nextFsMap);

      const nextFsExamsMap = new Map<string, any>();
      for (const fe of fsExams || []) {
        if (fe?.id) nextFsExamsMap.set(fe.id, fe);
      }
      setFsExamsMap(nextFsExamsMap);

      const apiCoursesList = Array.isArray(eduOverview?.courses) ? eduOverview.courses : [];
      const apiSubjectsList = Array.isArray(eduOverview?.subjects) ? eduOverview.subjects : [];
      const fsSubjectsList = Array.isArray(fsCfg?.subjects) ? fsCfg!.subjects : [];
      const subjectMap = new Map<string, any>();
      for (const s of [...fsSubjectsList, ...apiSubjectsList]) {
        if (!s?.name) continue;
        const key = String(s.name).trim().toLowerCase();
        if (!subjectMap.has(key)) subjectMap.set(key, s);
      }
      const mergedSubjectsList = Array.from(subjectMap.values());
      setEduSubjects(mergedSubjectsList);

      const apiExamsRes = await apiFetch<{ exams: any[] }>('/api/platform/exams').catch(() => ({ exams: [] }));
      const apiExamsList = Array.isArray(apiExamsRes?.exams) ? apiExamsRes.exams : [];
      const serverExamMap = new Map<string, any>();
      for (const ex of BAC2_HARD_EXAMS) {
        if (ex?.id) serverExamMap.set(ex.id, ex);
      }
      for (const ex of [...(fsExams || []), ...apiExamsList]) {
        if (!ex?.id) continue;
        const prev = serverExamMap.get(ex.id);
        const prevTs = prev ? new Date(prev.updatedAt || prev.createdAt || 0).getTime() : -1;
        const nextTs = new Date(ex.updatedAt || ex.createdAt || 0).getTime();
        const prevQ = (prev?.sections || []).reduce((s: number, sec: any) => s + (sec?.questions?.length || 0), 0);
        const nextQ = (ex?.sections || []).reduce((s: number, sec: any) => s + (sec?.questions?.length || 0), 0);
        if (!prev || nextTs > prevTs || (nextTs === prevTs && nextQ >= prevQ)) {
          serverExamMap.set(ex.id, ex);
        }
      }
      const authoritativeExams = Array.from(serverExamMap.values());
      setEduExams(authoritativeExams.length > 0 ? authoritativeExams : queue.exams || []);

      // Merge clean bundled 2nd Baccalaureate courses with live server & Firestore courses (never depends on local server-db.json after Push!)
      const cleanMod = await import('../data/bac2CleanCourses').catch(() => ({ BAC2_CLEAN_COURSES: [] }));
      const bundledCourses = Array.isArray(cleanMod?.BAC2_CLEAN_COURSES) ? cleanMod.BAC2_CLEAN_COURSES : [];
      const serverCourseMap = new Map<string, any>();
      for (const c of bundledCourses) {
        if (c?.id) serverCourseMap.set(c.id, c);
      }
      for (const c of apiCoursesList) {
        if (!c?.id) continue;
        const prev = serverCourseMap.get(c.id);
        const prevTs = prev ? new Date(prev.updatedAt || prev.createdAt || 0).getTime() : -1;
        const nextTs = new Date(c.updatedAt || c.createdAt || 0).getTime();
        if (!prev || nextTs >= prevTs) {
          serverCourseMap.set(c.id, c);
        }
      }
      for (const fc of fsCourses || []) {
        if (fc?.id && !serverCourseMap.has(fc.id)) serverCourseMap.set(fc.id, fc);
      }
      setEduCourses(Array.from(serverCourseMap.values()));

      const mergedUsers = mergeUserDirectory([data.users || [], fsUsers, cachedSnap.users]);
      const roleMap = new Map<string, any>();
      for (const r of [...(data.roles || []), ...fsRoles, ...cachedSnap.roles]) {
        if (r?.id) roleMap.set(r.id, r);
      }
      const mergedRoles = Array.from(roleMap.values()).sort((a, b) => Number(a.tier || 0) - Number(b.tier || 0));

      setUsersList(mergedUsers);
      setRolesList(mergedRoles);
      writeAdminUsersSnapshot(mergedUsers, mergedRoles);

      setBannersList(mergeBannersList(data.banners || apiBanners.banners || [], fsBanners || []));

      setMetrics({
        ...(data.metrics || {}),
        totalUsers: Math.max(Number(data.metrics?.totalUsers || 0), mergedUsers.length),
        activeUsers: mergedUsers.filter((x) => !x.isSuspended).length,
        teachersCount: mergedUsers.filter((x) => x.isTeacher).length,
        moderatorsCount: mergedUsers.filter((x) => x.tier >= 1 && x.tier <= 10).length,
        coursesCount: Math.max(Number(data.metrics?.coursesCount || 0), fsCourses.length),
        examsCount: Math.max(Number(data.metrics?.examsCount || 0), fsExams.length),
        filesCount: Math.max(Number(data.metrics?.filesCount || 0), fsFiles.length),
        supportThreadsCount: Math.max(Number(data.metrics?.supportThreadsCount || 0), fsSupport.length),
        recentUsers: mergedUsers.slice(0, 6),
      });
      setReports(data.reports?.length ? data.reports : fsReports);
      setSuggestions(data.suggestions || []);

      const logMap = new Map<string, any>();
      for (const l of [...(data.auditLogs || []), ...(fsLogs || [])]) {
        if (l?.id) logMap.set(l.id, l);
      }
      setAuditLogs(
        Array.from(logMap.values()).sort(
          (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        )
      );
      setOwnerPinConfigured(Boolean(data.ownerPinConfigured));

      const mergeModItems = (arrA: any[] = [], arrB: any[] = []) => {
        const map = new Map<string, any>();
        for (const item of [...arrA, ...arrB]) {
          if (!item?.id) continue;
          const prev = map.get(item.id);
          const prevTime = prev ? new Date(prev.updatedAt || prev.createdAt || 0).getTime() : -1;
          const nextTime = new Date(item.updatedAt || item.createdAt || 0).getTime();
          if (!prev || nextTime >= prevTime) {
            map.set(item.id, item);
          }
        }
        return Array.from(map.values())
          .sort(
            (a, b) =>
              new Date(b.updatedAt || b.createdAt || 0).getTime() -
              new Date(a.updatedAt || a.createdAt || 0).getTime()
          )
          .slice(0, 50);
      };

      setModQueue({
        posts: mergeModItems(queue.posts || [], fsPosts),
        courses: mergeModItems(queue.courses || [], fsCourses),
        exams: mergeModItems(queue.exams || [], fsExams),
        files: mergeModItems(queue.files || [], fsFiles),
      });

      if (isOwner) {
        apiFetch('/api/platform/admin/bootstrap-sync', {
          method: 'POST',
          body: JSON.stringify({
            users: mergedUsers,
            roles: mergedRoles,
            roleGrants: fsGrants,
            courses: fsCourses,
            exams: fsExams,
            files: fsFiles,
            posts: fsPosts,
            supportThreads: fsSupport,
          }),
        }).catch(() => {});

        if (isFirebasePrimaryOwner()) {
          const fsUsersByUid = new Map(fsUsers.map((u) => [u.uid, u]));
          const usersNeedingSync = mergedUsers.filter((u) => {
            if (!u?.uid) return false;
            const existingFs = fsUsersByUid.get(u.uid);
            return !existingFs || (u.tier >= 2 && existingFs.tier === 0);
          });
          for (const targetUser of usersNeedingSync.slice(0, 25)) {
            syncUserProfileToFirestore(targetUser, targetUser.email).catch(() => {});
            if (targetUser.tier >= 2 && targetUser.tier <= 10) {
              upsertRoleGrantToFirestore({
                uid: targetUser.uid,
                email: targetUser.email,
                aiId: targetUser.aiId,
                tier: targetUser.tier,
                roleName: targetUser.roleName,
                customRoleId: targetUser.customRoleId,
                isTeacher: targetUser.isTeacher,
                isVerified: targetUser.isVerified,
                assignedBy: user?.aiId || user?.uid || 'OWNER',
              }).catch(() => {});
            }
          }
          const fsRoleIds = new Set(fsRoles.map((r) => r.id));
          for (const r of (data.roles || []).filter((r: any) => r?.id && r.tier >= 2 && !fsRoleIds.has(r.id))) {
            syncRoleToFirestore(r).catch(() => {});
          }
          const countCourseLessonsLocal = (c: any) =>
            (Array.isArray(c?.units) ? c.units : []).reduce(
              (acc: number, u: any) => acc + (Array.isArray(u?.lessons) ? u.lessons.length : 0),
              0
            );
          const fsCoursesById = new Map(fsCourses.map((c) => [c.id, c]));
          for (const c of apiCoursesList
            .filter((c: any) => {
              if (!c?.id) return false;
              const cloudCopy = fsCoursesById.get(c.id);
              return !cloudCopy || countCourseLessonsLocal(c) > countCourseLessonsLocal(cloudCopy);
            })
            .slice(0, 20)) {
            syncCourseToFirestore(c).catch(() => {});
          }
          const fsExamIds = new Set(fsExams.map((ex) => ex.id));
          for (const ex of (queue.exams || []).filter((ex: any) => ex?.id && !fsExamIds.has(ex.id)).slice(0, 15)) {
            syncExamToFirestore(ex).catch(() => {});
          }
          const fsFileIds = new Set(fsFiles.map((f) => f.id));
          for (const f of (queue.files || []).filter((f: any) => f?.id && !fsFileIds.has(f.id)).slice(0, 15)) {
            syncFileToFirestore(f).catch(() => {});
          }
          const fsBannerIds = new Set((fsBanners || []).map((b) => b.id));
          for (const b of (data.banners || apiBanners.banners || []).filter((x: any) => x?.id && !fsBannerIds.has(x.id)).slice(0, 15)) {
            syncBannerToFirestore(b).catch(() => {});
          }
        }
      }
    } catch (e: any) {
      setError(translateNetworkError(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) loadDashboard();
  }, [open]);

  if (!open) return null;

  const syncUserMetrics = (nextList: UserProfile[]) => {
    setMetrics((prev: any) => ({
      ...prev,
      totalUsers: nextList.length,
      activeUsers: nextList.filter((x) => !x.isSuspended).length,
      teachersCount: nextList.filter((x) => x.isTeacher).length,
      moderatorsCount: nextList.filter((x) => x.tier >= 1 && x.tier <= 10).length,
    }));
  };

  const upsertUserInList = (updatedUser: UserProfile) => {
    setUsersList((prev) => {
      const exists = prev.some((u) => u.uid === updatedUser.uid);
      const next = exists ? prev.map((u) => (u.uid === updatedUser.uid ? updatedUser : u)) : [updatedUser, ...prev];
      syncUserMetrics(next);
      writeAdminUsersSnapshot(next, rolesList);
      return next;
    });
  };

  const manageUser = async (targetUid: string, body: Record<string, any>) => {
    setError('');
    setNotice('');
    setManagingUid(targetUid);
    try {
      const res = await apiFetch<{ user: UserProfile }>(`/api/platform/admin/users/${targetUid}/manage`, {
        method: 'POST',
        body: JSON.stringify({ ...body, ownerPin: ownerPinInput }),
      });
      upsertUserInList(res.user);
      if (hasVerifiedFirebaseAuth()) {
        try {
          if (isFirebasePrimaryOwner()) {
            await syncUserProfileToFirestore(res.user, res.user.email);
          } else {
            await updateUserRoleInFirestore({
              uid: res.user.uid,
              tier: res.user.tier,
              roleName: res.user.roleName,
              customRoleId: res.user.customRoleId,
              isTeacher: res.user.isTeacher,
              isVerified: res.user.isVerified,
              isSuspended: res.user.isSuspended,
            });
          }
          if (typeof body.tier === 'number' || body.customRoleId !== undefined || body.action === 'revoke_mod') {
            await upsertRoleGrantToFirestore({
              uid: res.user.uid,
              email: res.user.email,
              aiId: res.user.aiId,
              tier: res.user.tier,
              roleName: res.user.roleName,
              customRoleId: res.user.customRoleId,
              isTeacher: res.user.isTeacher,
              isVerified: res.user.isVerified,
              assignedBy: user?.aiId || user?.uid || 'OWNER',
            });
          }
        } catch {
          // silent fallback
        }
      }
      setNotice(`تم تحديث صلاحيات ${res.user.displayName} (${res.user.roleName})`);
    } catch (e: any) {
      setError(translateNetworkError(e));
    } finally {
      setManagingUid(null);
    }
  };

  const promoteUserByIdentifier = async (e: React.FormEvent) => {
    e.preventDefault();
    const ident = promoteIdent.trim();
    if (!ident || promoting) return;
    setError('');
    setNotice('');
    setPromoting(true);
    try {
      const isCustom = promoteRoleKey.startsWith('custom_');
      const payload: Record<string, any> = {
        identifier: ident,
        displayName: promoteName.trim() || undefined,
        isTeacher: promoteTeacher,
        isVerified: promoteVerify,
        ownerPin: ownerPinInput,
      };
      if (isCustom) {
        payload.customRoleId = promoteRoleKey;
      } else {
        payload.tier = Number(promoteRoleKey) || defaultPromoteTier;
      }
      const res = await apiFetch<{ user: UserProfile; createdPreProvisioned?: boolean }>(
        '/api/platform/admin/users/promote',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      upsertUserInList(res.user);
      if (hasVerifiedFirebaseAuth()) {
        try {
          if (isFirebasePrimaryOwner()) {
            await syncUserProfileToFirestore(res.user, res.user.email);
          }
          await upsertRoleGrantToFirestore({
            uid: res.user.uid,
            email: res.user.email || (ident.includes('@') ? ident.toLowerCase() : undefined),
            aiId: res.user.aiId || (/^MNR-/i.test(ident) ? ident.toUpperCase() : undefined),
            tier: res.user.tier,
            roleName: res.user.roleName,
            customRoleId: res.user.customRoleId,
            isTeacher: res.user.isTeacher,
            isVerified: res.user.isVerified,
            assignedBy: user?.aiId || user?.uid || 'OWNER',
          });
        } catch {
          // silent fallback
        }
      }
      setPromoteIdent('');
      setPromoteName('');
      setNotice(
        res.createdPreProvisioned
          ? `تمت ترقية "${res.user.displayName}" وتجهيز صلاحياته (${res.user.roleName}) — ستتفعّل تلقائياً بمجرد تسجيل دخوله.`
          : `تمت ترقية "${res.user.displayName}" إلى "${res.user.roleName}" بنجاح.`
      );
    } catch (err: any) {
      setError(translateNetworkError(err));
    } finally {
      setPromoting(false);
    }
  };

  const createCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleName.trim()) return;
    setError('');
    try {
      const res = await apiFetch<any>('/api/platform/admin/roles', {
        method: 'POST',
        body: JSON.stringify({
          name: roleName.trim(),
          tier: roleTier,
          description: roleDesc.trim() || 'درجة إشراف مخصصة',
          permissions: rolePerms,
        }),
      });
      const nextRoles = [...rolesList.filter((r) => r.id !== res.role.id), res.role].sort(
        (a, b) => Number(a.tier || 0) - Number(b.tier || 0)
      );
      setRolesList(nextRoles);
      writeAdminUsersSnapshot(usersList, nextRoles);
      if (isFirebasePrimaryOwner()) {
        syncRoleToFirestore(res.role).catch(() => {});
      }
      setRoleName('');
      setRoleDesc('');
      setNotice(`تم إنشاء الدرجة المخصصة وحفظها سحابياً: ${res.role.name}`);
    } catch (e: any) {
      setError(translateNetworkError(e));
    }
  };

  const saveConfig = async (updated: PlatformConfig, dangerousOperation = false) => {
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ config: PlatformConfig }>('/api/platform/admin/config', {
        method: 'POST',
        body: JSON.stringify({
          platformConfig: updated,
          ownerPin: ownerPinInput,
          dangerousOperation,
        }),
      });
      setDraftConfig(res.config);
      onConfigUpdated(res.config);
      writeConfigSnapshot(res.config);
      if (isFirebasePrimaryOwner()) {
        syncPlatformConfigToFirestore(res.config, user?.uid).catch(() => {});
      }
      setNotice('تم حفظ وتطبيق إعدادات المنصة الفورية وسحابياً.');
    } catch (e: any) {
      setError(translateNetworkError(e));
    }
  };

  // ==================== BANNERS HANDLERS ====================

  const resetBannerForm = () => {
    setEditingBannerId(null);
    setBannerTitle('');
    setBannerBody('');
    setBannerVariant('info');
    setBannerSection('all');
    setBannerAudience('all');
    setBannerCtaLabel('');
    setBannerLinkSection('');
    setBannerCtaUrl('');
    setBannerPinned(true);
    setBannerActive(true);
    setBannerDismissible(true);
    setBannerExpiresAt('');
  };

  const startEditBanner = (b: PlatformBanner) => {
    setEditingBannerId(b.id);
    setBannerTitle(b.title);
    setBannerBody(b.body);
    setBannerVariant(b.variant || 'info');
    setBannerSection(b.targetSection || 'all');
    setBannerAudience(b.audience || 'all');
    setBannerCtaLabel(b.ctaLabel || '');
    setBannerLinkSection(b.linkSection || '');
    setBannerCtaUrl(b.ctaUrl || '');
    setBannerPinned(Boolean(b.isPinned));
    setBannerActive(b.isActive !== false);
    setBannerDismissible(b.dismissible !== false);
    setBannerExpiresAt(b.expiresAt ? String(b.expiresAt).slice(0, 10) : '');
  };

  const saveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bannerTitle.trim() || !bannerBody.trim() || savingBanner) return;
    setError('');
    setNotice('');
    setSavingBanner(true);
    try {
      const payload = {
        id: editingBannerId || `ban_${Date.now()}`,
        title: bannerTitle.trim(),
        body: bannerBody.trim(),
        variant: bannerVariant,
        targetSection: bannerSection,
        audience: bannerAudience,
        ctaLabel: bannerCtaLabel.trim(),
        linkSection: bannerLinkSection,
        ctaUrl: bannerLinkSection ? '' : bannerCtaUrl.trim(),
        isPinned: bannerPinned,
        isActive: bannerActive,
        dismissible: bannerDismissible,
        expiresAt: bannerExpiresAt ? new Date(`${bannerExpiresAt}T23:59:59`).toISOString() : '',
      };

      const res = await apiFetch<{ banner: PlatformBanner }>('/api/platform/admin/banners', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const savedBanner = res.banner;
      setBannersList((prev) => mergeBannersList([savedBanner], prev));
      if (hasVerifiedFirebaseAuth()) {
        await syncBannerToFirestore(savedBanner).catch(() => {});
      }
      onBannersUpdated?.();
      resetBannerForm();
      setNotice(editingBannerId ? 'تم تحديث البانر ونشره فوراً على المنصة.' : 'تم إنشاء البانر التفاعلي ونشره للجميع.');
    } catch (err: any) {
      setError(translateNetworkError(err));
    } finally {
      setSavingBanner(false);
    }
  };

  const toggleBannerStatus = async (b: PlatformBanner) => {
    setError('');
    try {
      const nextActive = !b.isActive;
      const res = await apiFetch<{ banner: PlatformBanner }>('/api/platform/admin/banners', {
        method: 'POST',
        body: JSON.stringify({ ...b, isActive: nextActive }),
      });
      const updated = res.banner;
      setBannersList((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      if (hasVerifiedFirebaseAuth()) {
        await syncBannerToFirestore(updated).catch(() => {});
      }
      onBannersUpdated?.();
      setNotice(nextActive ? `تم تفعيل البانر "${updated.title}"` : `تم إيقاف البانر "${updated.title}" مؤقتاً.`);
    } catch (err: any) {
      setError(translateNetworkError(err));
    }
  };

  const removeBanner = async (bannerId: string) => {
    setError('');
    try {
      await apiFetch(`/api/platform/admin/banners/${bannerId}`, { method: 'DELETE' }).catch(() => {});
      if (hasVerifiedFirebaseAuth()) {
        await deleteBannerFromFirestore(bannerId).catch(() => {});
      }
      setBannersList((prev) => prev.filter((x) => x.id !== bannerId));
      if (editingBannerId === bannerId) resetBannerForm();
      onBannersUpdated?.();
      setNotice('تم حذف البانر نهائياً.');
    } catch (err: any) {
      setError(translateNetworkError(err));
    }
  };

  // ==================== NOTIFICATIONS BROADCASTER ====================

  const sendBroadcastNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifBody.trim() || sendingNotif) return;
    setError('');
    setNotice('');
    setSendingNotif(true);
    try {
      const title = notifTitle.trim();
      const body = notifBody.trim();
      const res = await apiFetch<{ deliveredCount: number }>('/api/platform/admin/notifications/broadcast', {
        method: 'POST',
        body: JSON.stringify({
          title,
          body,
          audience: notifAudience,
          category: notifCategory,
          priority: notifPriority,
          linkSection: notifLinkSection,
        }),
      });

      let cloudSent = 0;
      if (hasVerifiedFirebaseAuth()) {
        const recipients = usersList.filter((u) => {
          if (notifAudience === 'teachers') return Boolean(u.isTeacher);
          if (notifAudience === 'moderators') return u.tier >= 1 && u.tier <= 10;
          if (notifAudience === 'students') return u.tier === 0 && !u.isTeacher;
          return true;
        });
        cloudSent = await batchSendNotificationsToFirestore(
          recipients.map((r) => r.uid),
          {
            title,
            body,
            category: notifCategory,
            priority: notifPriority,
            linkSection: notifLinkSection,
            senderName: user?.displayName || 'إدارة المنصة',
          }
        ).catch(() => 0);
      }
      setNotifTitle('');
      setNotifBody('');
      onBannersUpdated?.();
      setNotice(
        `تم بث الإشعار بنجاح إلى ${Math.max(res.deliveredCount || 0, cloudSent || 0, 1)} حساب عبر النظام الفوري والسحابة.`
      );
    } catch (e: any) {
      setError(translateNetworkError(e));
    } finally {
      setSendingNotif(false);
    }
  };

  const deleteModeratedContent = async (kind: 'post' | 'course' | 'exam' | 'file', id: string) => {
    setError('');
    try {
      await apiFetch(`/api/platform/admin/content/${kind}/${id}`, { method: 'DELETE' }).catch(() => {});
      if (hasVerifiedFirebaseAuth()) {
        if (kind === 'post') await deletePostFromFirestore(id).catch(() => {});
        if (kind === 'course') await deleteCourseFromFirestore(id).catch(() => {});
        if (kind === 'exam') await deleteExamFromFirestore(id).catch(() => {});
        if (kind === 'file') await deleteFileFromFirestore(id).catch(() => {});
      }
      setModQueue((prev) => ({
        posts: kind === 'post' ? prev.posts.filter((p) => p.id !== id) : prev.posts,
        courses: kind === 'course' ? prev.courses.filter((c) => c.id !== id) : prev.courses,
        exams: kind === 'exam' ? prev.exams.filter((e) => e.id !== id) : prev.exams,
        files: kind === 'file' ? prev.files.filter((f) => f.id !== id) : prev.files,
      }));
      setNotice('تم حذف العنصر من المنصة وتسجيل الإجراء في سجل التدقيق.');
    } catch (e: any) {
      setError(translateNetworkError(e));
    }
  };

  const setupOwnerPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/platform/admin/owner-pin/setup', {
        method: 'POST',
        body: JSON.stringify({ pin: newOwnerPin, currentPin: currentOwnerPin }),
      });
      setOwnerPinConfigured(true);
      setOwnerPinInput(newOwnerPin);
      setNewOwnerPin('');
      setCurrentOwnerPin('');
      setNotice('تم تفعيل وتحديث رمز المصادقة الإضافية للمالك الرئيسي.');
    } catch (e: any) {
      setError(translateNetworkError(e));
    }
  };

  const setupOwnerEmailPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/platform/auth/set-owner-password', {
        method: 'POST',
        body: JSON.stringify({ password: newOwnerEmailPass }),
      });
      setNewOwnerEmailPass('');
      setNotice('تم حفظ كلمة مرور دخول المالك بالبريد الإلكتروني بنجاح — يمكنك الآن الدخول مباشرة ببريدك من أي نطاق.');
    } catch (e: any) {
      setError(translateNetworkError(e));
    }
  };

  const addQuranContent = async (kind: 'reciter' | 'surah_note') => {
    setError('');
    try {
      await apiFetch('/api/platform/admin/quran-content', {
        method: 'POST',
        body: JSON.stringify(
          kind === 'reciter'
            ? { kind, payload: { name: reciterName, riwayah: reciterRiwayah, surahServerBase: reciterUrl } }
            : { kind, payload: { surah: surahNoteNum, note: surahNoteText } }
        ),
      });
      setReciterName('');
      setReciterUrl('');
      setSurahNoteText('');
      setNotice(kind === 'reciter' ? 'تمت إضافة القارئ إلى مكتبة القرآن.' : 'تمت إضافة الملاحظة العلمية للسورة.');
    } catch (e: any) {
      setError(translateNetworkError(e));
    }
  };

  const resolveReport = async (id: string) => {
    try {
      const customNote = (ticketNoteMap[id] || '').trim() || 'تمت المراجعة والاعتماد من الإدارة';
      const res = await apiFetch<any>(`/api/platform/admin/reports/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ note: customNote }),
      });
      setReports((prev) => prev.map((r) => (r.id === id ? res.item : r)));
      setSuggestions((prev) => prev.map((s) => (s.id === id ? res.item : s)));
      setTicketNoteMap((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setNotice('تم تحديث حالة التذكرة وإرسال الرد.');
    } catch (e: any) {
      setError(translateNetworkError(e));
    }
  };

  const exportUsersCsv = () => {
    const header = ['AI_ID', 'DisplayName', 'Email', 'Role', 'Tier', 'Points', 'Status'];
    const rows = usersList.map((u) => [
      u.aiId,
      `"${String(u.displayName).replace(/"/g, '""')}"`,
      u.email || '',
      `"${String(u.roleName).replace(/"/g, '""')}"`,
      String(u.tier),
      String(u.points),
      u.isSuspended ? 'Suspended' : 'Active',
    ]);
    const csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `manara-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice('تم تصدير تقرير المستخدمين بصيغة CSV.');
  };

  const downloadBackup = async () => {
    try {
      const data = await apiFetch<any>('/api/platform/admin/backup');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `manara-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice('تم تنزيل النسخة الاحتياطية الكاملة للمنصة.');
    } catch (e: any) {
      setError(translateNetworkError(e));
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const backupObj = parsed.backup || parsed;
      await apiFetch('/api/platform/admin/backup/restore', {
        method: 'POST',
        body: JSON.stringify({ ownerPin: ownerPinInput, backup: backupObj }),
      });
      setNotice('تمت استعادة النسخة الاحتياطية بنجاح.');
      loadDashboard();
    } catch (err: any) {
      setError(err.message || 'ملف النسخة الاحتياطية غير صالح.');
    }
  };

  const filteredUsers = usersList.filter((u) => {
    if (userFilter === 'moderators' && !(u.tier >= 1 && u.tier <= 10)) return false;
    if (userFilter === 'teachers' && !u.isTeacher) return false;
    if (userFilter === 'students' && (u.tier >= 1 || u.isTeacher || u.isSuspended)) return false;
    if (userFilter === 'suspended' && !u.isSuspended) return false;
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return `${u.displayName} ${u.aiId} ${u.email || ''} ${u.roleName}`.toLowerCase().includes(q);
  });

  const rawNavItems: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    show: boolean;
    badge?: number;
  }> = [
    { id: 'kpis', label: 'المؤشرات والتقارير', icon: Activity, show: true },
    {
      id: 'courses',
      label: 'الكورسات والأنواع',
      icon: GraduationCap,
      show: permissions.canManageCourses || isOwner,
      badge: eduCourses.length,
    },
    { id: 'users', label: 'المستخدمون والمشرفون', icon: Users, show: permissions.canManageUsers || permissions.canAddModerators || isOwner },
    { id: 'roles', label: 'الدرجات الـ10 والأدوار', icon: Shield, show: true },
    {
      id: 'banners',
      label: 'البانرات والإشعارات',
      icon: Megaphone,
      show: permissions.canSendGlobalNotifications || isOwner,
      badge: bannersList.filter((b) => b.isActive).length,
    },
    { id: 'moderation', label: 'رقابة المحتوى', icon: BellRing, show: permissions.canDeleteContent || isOwner },
    { id: 'sections', label: 'الأقسام والصفحات', icon: LayoutGrid, show: permissions.canManageSections || permissions.canEditUI || isOwner },
    { id: 'ai', label: 'الذكاء الاصطناعي', icon: Bot, show: permissions.canManageAI || isOwner },
    { id: 'quran_admin', label: 'إضافات القرآن', icon: BookOpen, show: permissions.canAddReciters || permissions.canAddSurahs || isOwner },
    { id: 'reports', label: 'البلاغات والدعم', icon: Flag, show: permissions.canReviewReports || isOwner },
    { id: 'security', label: 'الأمان والنسخ', icon: KeyRound, show: permissions.canViewAuditLogs || permissions.canManageBackups || isOwner },
  ];
  const navItems = rawNavItems.filter((t) => t.show);

  const activeNavMeta = navItems.find((n) => n.id === tab) || navItems[0];
  const totalUsersSafe = Math.max(1, metrics.totalUsers || usersList.length || 1);

  const modQueryLower = modSearch.trim().toLowerCase();
  const visibleModPosts = (modFilter === 'all' || modFilter === 'posts' ? modQueue.posts : []).filter(
    (p) => !modQueryLower || `${p.authorName || ''} ${p.content || ''}`.toLowerCase().includes(modQueryLower)
  );
  const visibleModCourses = (modFilter === 'all' || modFilter === 'courses' ? modQueue.courses : []).filter(
    (c) => !modQueryLower || `${c.title || ''} ${c.authorName || ''} ${c.stage || ''}`.toLowerCase().includes(modQueryLower)
  );
  const visibleModExams = (modFilter === 'all' || modFilter === 'exams' ? modQueue.exams : []).filter(
    (e) => !modQueryLower || `${e.title || ''} ${e.subject || ''} ${e.stage || ''}`.toLowerCase().includes(modQueryLower)
  );
  const visibleModFiles = (modFilter === 'all' || modFilter === 'files' ? modQueue.files : []).filter(
    (f) => !modQueryLower || `${f.title || ''} ${f.category || ''} ${f.authorName || ''}`.toLowerCase().includes(modQueryLower)
  );

  // Course & Subject helper functions
  const countLessonsOf = (course: any): number =>
    (Array.isArray(course?.units) ? course.units : []).reduce(
      (sum: number, u: any) => sum + (Array.isArray(u?.lessons) ? u.lessons.length : 0),
      0
    );

  const allSubjectNames = Array.from(
    new Set([
      ...eduSubjects.map((s) => String(s?.name || '').trim()).filter(Boolean),
      ...eduCourses.map((c) => String(c?.subject || '').trim()).filter(Boolean),
    ])
  );

  const countQuestionsOf = (exam: any): number =>
    (Array.isArray(exam?.sections) ? exam.sections : []).reduce(
      (sum: number, sec: any) => sum + (Array.isArray(sec?.questions) ? sec.questions.length : 0),
      0
    );

  const totalServerLessons = eduCourses.reduce((sum, c) => sum + countLessonsOf(c), 0);
  const totalCloudLessons = Array.from(fsCoursesMap.values()).reduce((sum, c) => sum + countLessonsOf(c), 0);
  const coursesOutOfSync = eduCourses.filter((c) => {
    const cloud = fsCoursesMap.get(c.id);
    if (!cloud) return true;
    const cloudHasLegacyUnit = (Array.isArray(cloud?.units) ? cloud.units : []).some((u: any) =>
      String(u?.id || '').startsWith('unit_reviews_')
    );
    return countLessonsOf(c) !== countLessonsOf(cloud) || cloudHasLegacyUnit;
  });

  const totalServerExams = eduExams.length;
  const totalCloudExams = fsExamsMap.size;
  const examsOutOfSync = eduExams.filter((ex) => {
    const cloud = fsExamsMap.get(ex.id);
    if (!cloud) return true;
    const localQ = countQuestionsOf(ex);
    const cloudQ = countQuestionsOf(cloud);
    const localTs = new Date(ex.updatedAt || ex.createdAt || 0).getTime();
    const cloudTs = new Date(cloud.updatedAt || cloud.createdAt || 0).getTime();
    return localQ !== cloudQ || localTs > cloudTs;
  });

  const formatSyncError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err || 'خطأ غير معروف');
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.error) {
        const pathLabel = parsed.path ? ` (${parsed.path})` : '';
        if (String(parsed.error).toLowerCase().includes('permission')) {
          return `صلاحية مرفوضة${pathLabel} — تأكد من تسجيل الدخول بحساب المالك المعتمد وتفعيل البريد.`;
        }
        return `${parsed.error}${pathLabel}`;
      }
    } catch {
      // plain error message
    }
    return raw.slice(0, 180);
  };

  const filteredAdminCourses = eduCourses.filter((c) => {
    const q = courseSearch.trim().toLowerCase();
    if (q) {
      const hay = `${c.title || ''} ${c.subject || ''} ${c.bacTrack || ''} ${c.stage || ''} ${c.authorName || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (courseSubjectFilter !== 'all' && String(c.subject || c.stage || '').trim() !== courseSubjectFilter) return false;
    if (coursePricingFilter === 'free' && c.isPaid) return false;
    if (coursePricingFilter === 'paid' && !c.isPaid) return false;
    if (courseVisibilityFilter === 'public' && c.visibility === 'private') return false;
    if (courseVisibilityFilter === 'private' && c.visibility !== 'private') return false;
    return true;
  });

  const syncSingleCourseCloud = async (course: any) => {
    if (!hasVerifiedFirebaseAuth()) {
      setError('يجب تسجيل الدخول بحساب Firebase للمالك أو المشرف أولاً لمزامنة السحابة.');
      return;
    }
    setBusyCourseId(course.id);
    setError('');
    try {
      await syncCourseToFirestore(course);
      setFsCoursesMap((prev) => {
        const next = new Map(prev);
        next.set(course.id, course);
        return next;
      });
      setNotice(`تمت مزامنة «${course.title}» (${countLessonsOf(course)} درس) إلى Firestore بنجاح.`);
    } catch (e: any) {
      setError(e?.message || 'تعذر رفع الكورس إلى Firestore.');
    } finally {
      setBusyCourseId(null);
    }
  };

  const syncAllExamsToCloud = async () => {
    if (!hasVerifiedFirebaseAuth()) {
      setError('يجب تسجيل الدخول بحساب Firebase المعتمد أولاً لمزامنة الامتحانات للسحابة.');
      return;
    }
    setSyncingExamsCloud(true);
    setError('');
    setNotice('');
    try {
      const examsRes = await apiFetch<{ exams: any[] }>('/api/platform/exams').catch(() => ({ exams: [] }));
      const mergeMap = new Map<string, any>();
      for (const ex of BAC2_HARD_EXAMS) {
        if (ex?.id) mergeMap.set(ex.id, ex);
      }
      for (const ex of [...eduExams, ...(Array.isArray(examsRes?.exams) ? examsRes.exams : [])]) {
        if (!ex?.id) continue;
        const prev = mergeMap.get(ex.id);
        const prevTs = prev ? new Date(prev.updatedAt || prev.createdAt || 0).getTime() : -1;
        const nextTs = new Date(ex.updatedAt || ex.createdAt || 0).getTime();
        if (!prev || nextTs >= prevTs) mergeMap.set(ex.id, ex);
      }
      const allServerExams = Array.from(mergeMap.values());
      if (allServerExams.length === 0) {
        setError('لا توجد امتحانات حالياً لمزامنتها.');
        return;
      }
      let syncedExams = 0;
      const failed: string[] = [];
      const nextExamsMap = new Map(fsExamsMap);
      for (const ex of allServerExams) {
        if (!ex?.id) continue;
        try {
          await syncExamToFirestore(ex);
          nextExamsMap.set(ex.id, ex);
          syncedExams += 1;
        } catch (err) {
          failed.push(`${ex.title || ex.id}: ${formatSyncError(err)}`);
        }
      }
      setFsExamsMap(nextExamsMap);
      setEduExams(allServerExams);
      apiFetch('/api/platform/admin/bootstrap-sync', {
        method: 'POST',
        body: JSON.stringify({ exams: allServerExams }),
      }).catch(() => {});
      if (failed.length > 0) {
        setError(`تم رفع ${syncedExams} امتحانات، وفشل رفع ${failed.length}: ${failed[0]}`);
      } else {
        setNotice(`تمت مزامنة ${syncedExams} امتحانات بكالوريا متقدمة (120 سؤالاً) بنجاح إلى Firestore.`);
      }
    } catch (e: any) {
      setError(`تعذر جلب أو رفع الامتحانات: ${formatSyncError(e)}`);
    } finally {
      setSyncingExamsCloud(false);
    }
  };

  const syncAllCoursesToCloud = async () => {
    if (!hasVerifiedFirebaseAuth()) {
      setError('يجب تسجيل الدخول بحساب Firebase المعتمد أولاً لمزامنة جميع الكورسات والامتحانات للسحابة.');
      return;
    }
    setSyncingCoursesCloud(true);
    setError('');
    setNotice('');
    try {
      const cleanMod = await import('../data/bac2CleanCourses').catch(() => ({ BAC2_CLEAN_COURSES: [] }));
      const bundledCourses = Array.isArray(cleanMod?.BAC2_CLEAN_COURSES) ? cleanMod.BAC2_CLEAN_COURSES : [];
      const courseMergeMap = new Map<string, any>();
      for (const c of bundledCourses) {
        if (c?.id) courseMergeMap.set(c.id, c);
      }
      for (const c of eduCourses) {
        if (!c?.id) continue;
        const prev = courseMergeMap.get(c.id);
        const prevTs = prev ? new Date(prev.updatedAt || prev.createdAt || 0).getTime() : -1;
        const nextTs = new Date(c.updatedAt || c.createdAt || 0).getTime();
        if (!prev || nextTs >= prevTs) courseMergeMap.set(c.id, c);
      }
      const coursesToPush = Array.from(courseMergeMap.values());

      let syncedCourses = 0;
      let syncedLessons = 0;
      const failures: string[] = [];
      const nextMap = new Map(fsCoursesMap);
      for (const c of coursesToPush) {
        try {
          await syncCourseToFirestore(c);
          nextMap.set(c.id, c);
          syncedCourses += 1;
          syncedLessons += countLessonsOf(c);
        } catch (err) {
          failures.push(`كورس «${c.title}»: ${formatSyncError(err)}`);
        }
      }
      if (eduSubjects.length > 0 && user?.uid) {
        try {
          await syncSubjectsToFirestore(eduSubjects, user.uid);
        } catch (err) {
          failures.push(`المواد والأنواع: ${formatSyncError(err)}`);
        }
      }
      let syncedExams = 0;
      const nextExamsMap = new Map(fsExamsMap);
      const examMergeMap = new Map<string, any>();
      for (const ex of BAC2_HARD_EXAMS) {
        if (ex?.id) examMergeMap.set(ex.id, ex);
      }
      try {
        const examsRes = await apiFetch<{ exams: any[] }>('/api/platform/exams').catch(() => ({ exams: [] }));
        for (const ex of [...eduExams, ...(Array.isArray(examsRes?.exams) ? examsRes.exams : [])]) {
          if (!ex?.id) continue;
          const prev = examMergeMap.get(ex.id);
          const prevTs = prev ? new Date(prev.updatedAt || prev.createdAt || 0).getTime() : -1;
          const nextTs = new Date(ex.updatedAt || ex.createdAt || 0).getTime();
          if (!prev || nextTs >= prevTs) examMergeMap.set(ex.id, ex);
        }
      } catch {
        // use bundled exams
      }
      const allServerExams = Array.from(examMergeMap.values());
      for (const ex of allServerExams) {
        if (!ex?.id) continue;
        try {
          await syncExamToFirestore(ex);
          nextExamsMap.set(ex.id, ex);
          syncedExams += 1;
        } catch (err) {
          failures.push(`امتحان «${ex.title || ex.id}»: ${formatSyncError(err)}`);
        }
      }
      setEduCourses(coursesToPush);
      setEduExams(allServerExams);
      setFsCoursesMap(nextMap);
      setFsExamsMap(nextExamsMap);
      writeEduSnapshot(eduSubjects, coursesToPush);
      apiFetch('/api/platform/admin/bootstrap-sync', {
        method: 'POST',
        body: JSON.stringify({ courses: coursesToPush, exams: allServerExams }),
      }).catch(() => {});
      if (failures.length > 0) {
        setError(`اكتملت المزامنة مع ${failures.length} أخطاء — أول خطأ: ${failures[0]}`);
        setNotice(`تم رفع ${syncedCourses} كورسات (${syncedLessons} درس) و ${syncedExams} امتحانات.`);
      } else {
        setNotice(`تمت مزامنة ${syncedCourses} كورسات (${syncedLessons} درس تانية بكالوريا بدون أي دروس قديمة) + ${syncedExams} امتحانات بكالوريا متقدمة (120 سؤالاً) إلى Firestore بنجاح.`);
      }
    } catch (e: any) {
      setError(formatSyncError(e) || 'حدث خطأ أثناء مزامنة الكورسات إلى Firestore.');
    } finally {
      setSyncingCoursesCloud(false);
    }
  };

  const toggleCourseVisibility = async (course: any) => {
    setBusyCourseId(course.id);
    setError('');
    const nextVis = course.visibility === 'private' ? 'public' : 'private';
    try {
      const res = await apiFetch<{ course: any }>(`/api/platform/education/courses/${course.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ visibility: nextVis }),
      });
      const updated = res.course || { ...course, visibility: nextVis };
      setEduCourses((prev) => {
        const next = prev.map((x) => (x.id === course.id ? updated : x));
        writeEduSnapshot(eduSubjects, next);
        return next;
      });
      if (hasVerifiedFirebaseAuth()) {
        await syncCourseToFirestore(updated).catch(() => {});
        setFsCoursesMap((prev) => {
          const m = new Map(prev);
          m.set(updated.id, updated);
          return m;
        });
      }
      setNotice(nextVis === 'public' ? `تم إظهار «${course.title}» للطلاب.` : `تم إخفاء «${course.title}» (مسودة خاصة).`);
    } catch (e: any) {
      setError(translateNetworkError(e));
    } finally {
      setBusyCourseId(null);
    }
  };

  const toggleCoursePricing = async (course: any) => {
    setBusyCourseId(course.id);
    setError('');
    const nextPaid = !course.isPaid;
    const nextPrice = nextPaid ? Math.max(50, Number(course.price || 150)) : 0;
    try {
      const res = await apiFetch<{ course: any }>(`/api/platform/education/courses/${course.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPaid: nextPaid, price: nextPrice }),
      });
      const updated = res.course || { ...course, isPaid: nextPaid, price: nextPrice };
      setEduCourses((prev) => {
        const next = prev.map((x) => (x.id === course.id ? updated : x));
        writeEduSnapshot(eduSubjects, next);
        return next;
      });
      if (hasVerifiedFirebaseAuth()) {
        await syncCourseToFirestore(updated).catch(() => {});
      }
      setNotice(nextPaid ? `تحوّل «${course.title}» إلى كورس مدفوع (${nextPrice} ${updated.currency || 'ج.م'}).` : `تحوّل «${course.title}» إلى كورس مجاني للجميع.`);
    } catch (e: any) {
      setError(translateNetworkError(e));
    } finally {
      setBusyCourseId(null);
    }
  };

  const handleDeleteAdminCourse = async (course: any) => {
    setBusyCourseId(course.id);
    setError('');
    try {
      await apiFetch(`/api/platform/education/courses/${course.id}`, { method: 'DELETE' });
      if (hasVerifiedFirebaseAuth()) {
        await deleteCourseFromFirestore(course.id).catch(() => {});
      }
      setEduCourses((prev) => {
        const next = prev.filter((x) => x.id !== course.id);
        writeEduSnapshot(eduSubjects, next);
        return next;
      });
      setFsCoursesMap((prev) => {
        const m = new Map(prev);
        m.delete(course.id);
        return m;
      });
      setNotice(`تم حذف الكورس «${course.title}» بنجاح.`);
    } catch (e: any) {
      setError(translateNetworkError(e));
    } finally {
      setBusyCourseId(null);
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newSubjectName.trim().length < 2) {
      setError('أدخل اسم النوع/المادة (حرفان على الأقل).');
      return;
    }
    setSavingSubject(true);
    setError('');
    try {
      const res = await apiFetch<{ subject: any; subjects: any[] }>('/api/platform/education/subjects', {
        method: 'POST',
        body: JSON.stringify({
          name: newSubjectName.trim(),
          bacTrack: newSubjectTrack,
          description: newSubjectDesc.trim(),
          accentColor: newSubjectColor,
        }),
      });
      const nextSubjects = Array.isArray(res.subjects) ? res.subjects : [...eduSubjects, res.subject];
      setEduSubjects(nextSubjects);
      writeEduSnapshot(nextSubjects, eduCourses);
      if (hasVerifiedFirebaseAuth() && user?.uid) {
        await syncSubjectsToFirestore(nextSubjects, user.uid).catch(() => {});
      }
      setNewSubjectName('');
      setNewSubjectDesc('');
      setNotice(`تمت إضافة النوع/المادة «${res.subject?.name || newSubjectName}» ومزامنتها.`);
    } catch (err: any) {
      setError(translateNetworkError(err));
    } finally {
      setSavingSubject(false);
    }
  };

  const handleSaveSubjectEdit = async (subjectId: string) => {
    if (editingSubjectDraft.name.trim().length < 2) {
      setError('اسم النوع/المادة مطلوب.');
      return;
    }
    setSavingSubject(true);
    setError('');
    try {
      const res = await apiFetch<{ subject: any; subjects: any[] }>(`/api/platform/education/subjects/${subjectId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editingSubjectDraft.name.trim(),
          bacTrack: editingSubjectDraft.bacTrack,
          description: editingSubjectDraft.description.trim(),
          accentColor: editingSubjectDraft.accentColor,
        }),
      });
      const nextSubjects = Array.isArray(res.subjects)
        ? res.subjects
        : eduSubjects.map((s) => (s.id === subjectId ? res.subject : s));
      setEduSubjects(nextSubjects);
      writeEduSnapshot(nextSubjects, eduCourses);
      if (hasVerifiedFirebaseAuth() && user?.uid) {
        await syncSubjectsToFirestore(nextSubjects, user.uid).catch(() => {});
      }
      setEditingSubjectId(null);
      setNotice('تم تحديث النوع/المادة بنجاح.');
    } catch (err: any) {
      setError(translateNetworkError(err));
    } finally {
      setSavingSubject(false);
    }
  };

  const handleDeleteSubject = async (subject: any) => {
    setError('');
    try {
      const res = await apiFetch<{ subjects: any[] }>(`/api/platform/education/subjects/${subject.id}`, {
        method: 'DELETE',
      });
      const nextSubjects = Array.isArray(res.subjects)
        ? res.subjects
        : eduSubjects.filter((s) => s.id !== subject.id);
      setEduSubjects(nextSubjects);
      writeEduSnapshot(nextSubjects, eduCourses);
      if (hasVerifiedFirebaseAuth() && user?.uid) {
        await syncSubjectsToFirestore(nextSubjects, user.uid).catch(() => {});
      }
      setNotice(`تم حذف النوع/المادة «${subject.name}».`);
    } catch (err: any) {
      setError(translateNetworkError(err));
    }
  };

  const exportCoursesJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      subjects: eduSubjects,
      courses: eduCourses,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `manara-courses-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(`تم تصدير ${eduCourses.length} كورسات (${totalServerLessons} درس) كملف JSON.`);
  };

  const importCoursesJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSyncingCoursesCloud(true);
    setError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const incomingCourses = Array.isArray(parsed?.courses) ? parsed.courses : Array.isArray(parsed) ? parsed : [];
      const incomingSubjects = Array.isArray(parsed?.subjects) ? parsed.subjects : [];
      if (incomingCourses.length === 0 && incomingSubjects.length === 0) {
        throw new Error('ملف JSON لا يحتوي على كورسات أو أنواع صالحة.');
      }
      await apiFetch('/api/platform/admin/bootstrap-sync', {
        method: 'POST',
        body: JSON.stringify({ subjects: incomingSubjects, courses: incomingCourses }),
      });
      if (hasVerifiedFirebaseAuth()) {
        for (const c of incomingCourses) {
          if (c?.id) await syncCourseToFirestore(c).catch(() => {});
        }
        if (incomingSubjects.length > 0 && user?.uid) {
          await syncSubjectsToFirestore(incomingSubjects, user.uid).catch(() => {});
        }
      }
      await loadDashboard();
      setNotice(`تم استيراد ومزامنة ${incomingCourses.length} كورس و${incomingSubjects.length} نوع/مادة بنجاح.`);
    } catch (err: any) {
      setError(err?.message || 'تعذر قراءة ملف JSON.');
    } finally {
      setSyncingCoursesCloud(false);
    }
  };

  // Architectural Atelier design classes (Gallery Bone / Obsidian Cinema / Deep Teal / Champagne Brass)
  const cardSurface =
    'rounded-2xl border border-[#E2E2DC] dark:border-white/[0.08] bg-[#FAFAF8] dark:bg-[#0F1319]';
  const inputSurface =
    'rounded-xl border border-[#DCDCD5] dark:border-white/10 bg-white dark:bg-[#090B0E] px-3.5 py-2.5 text-sm text-[#0D1117] dark:text-[#F2F2ED] placeholder:text-[#7C828C] dark:placeholder:text-[#5F6672] focus:outline-none focus:border-[#0F766E] dark:focus:border-[#14B8A6] transition-colors';
  const primaryBtn =
    'inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] dark:bg-[#14B8A6] dark:hover:bg-[#0D9488] px-4 py-2.5 text-xs font-bold text-white dark:text-[#04211D] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0';
  const secondaryBtn =
    'inline-flex items-center justify-center gap-2 rounded-xl border border-[#DCDCD5] dark:border-white/10 bg-white dark:bg-[#131820] hover:bg-[#EFEFEA] dark:hover:bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-[#1E242B] dark:text-[#E5E5DF] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0';
  const brassBtn =
    'inline-flex items-center justify-center gap-2 rounded-xl bg-[#C89B3C] hover:bg-[#B28832] px-4 py-2.5 text-xs font-bold text-[#141006] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06080B]/75 p-0 sm:p-4 lg:p-6 backdrop-blur-sm">
      <div className="flex h-full sm:h-[94vh] w-full max-w-[1400px] overflow-hidden sm:rounded-[24px] border border-[#D8D8D0] dark:border-white/10 bg-[#F5F5F2] dark:bg-[#090B0E] text-[#11151B] dark:text-[#F2F2ED] shadow-2xl">
        {/* Obsidian Cinema Executive Sidebar */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#090B0E] text-[#E5E5DF] border-l border-white/[0.08]">
          <div className="flex items-center gap-3 px-5 py-5 border-b border-white/[0.08]">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F766E]/20 text-[#14B8A6] border border-[#14B8A6]/30">
              <Crown className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[#F5F5F2] truncate">مركز التحكم</div>
              <div className="text-[11px] text-[#8E96A3] truncate">{user?.roleName || 'إدارة المنارة'}</div>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors text-right ${
                    active
                      ? 'bg-[#0F766E] text-white border border-[#14B8A6]/35'
                      : 'text-[#B5BCC7] hover:bg-white/[0.05] hover:text-white border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'text-[#CCFBF1]' : 'text-[#8E96A3]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-white/[0.08] space-y-2">
            {coursesOutOfSync.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setTab('courses');
                  void syncAllCoursesToCloud();
                }}
                disabled={syncingCoursesCloud}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#C89B3C]/15 border border-[#C89B3C]/40 px-3 py-2 text-[11px] font-bold text-[#E7C677] hover:bg-[#C89B3C]/25 transition-colors disabled:opacity-50"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                <span>مزامنة {coursesOutOfSync.length} كورسات للسحابة</span>
              </button>
            )}
            <div className="text-[11px] text-[#8E96A3] space-y-0.5 pt-1">
              <div className="font-semibold text-[#E5E5DF] truncate">{user?.displayName}</div>
              <div className="font-code-ltr truncate text-[#7A828F]">{user?.aiId}</div>
            </div>
          </div>
        </aside>

        {/* Main Column */}
        <div className="flex flex-1 flex-col min-w-0 min-h-0">
          {/* Architectural Top Header */}
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E2DC] dark:border-white/[0.08] bg-[#FAFAF8] dark:bg-[#0D1016] px-5 py-3.5 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 lg:hidden items-center justify-center rounded-xl bg-[#090B0E] text-[#14B8A6]">
                <Crown className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-[#6B7280] dark:text-[#8E96A3]">
                  <span>أكاديمية المنارة</span>
                  <span aria-hidden="true">/</span>
                  <span className="font-semibold text-[#0F766E] dark:text-[#14B8A6] truncate">
                    {activeNavMeta?.label}
                  </span>
                </div>
                <h2 className="font-display text-base sm:text-lg font-bold text-[#11151B] dark:text-[#F5F5F2] truncate">
                  {activeNavMeta?.label}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {isOwner && ownerPinConfigured && (
                <input
                  type="password"
                  value={ownerPinInput}
                  onChange={(e) => setOwnerPinInput(e.target.value)}
                  placeholder="PIN المالك"
                  className="w-32 sm:w-40 rounded-xl border border-[#DCDCD5] dark:border-white/10 bg-white dark:bg-[#090B0E] px-3 py-2 text-xs text-[#11151B] dark:text-[#F5F5F2]"
                />
              )}
              <button type="button" onClick={loadDashboard} disabled={loading} className={secondaryBtn}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">تحديث</span>
              </button>
              <button type="button" onClick={exportUsersCsv} className={`${secondaryBtn} hidden sm:inline-flex`}>
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#0F766E] dark:text-[#14B8A6]" />
                <span>تصدير CSV</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#DCDCD5] dark:border-white/10 text-[#3B424D] dark:text-[#C4CBD6] hover:bg-[#EFEFEA] dark:hover:bg-white/[0.08] transition-colors"
                aria-label="إغلاق لوحة الإدارة"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Mobile/Tablet Tab Rail */}
          <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto border-b border-[#E2E2DC] dark:border-white/[0.08] bg-[#FAFAF8] dark:bg-[#0D1016] px-4 py-2.5 shrink-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#0F766E] text-white'
                      : 'text-[#3B424D] dark:text-[#B5BCC7] bg-[#EFEFEA] dark:bg-white/[0.05] hover:bg-[#E5E5DD] dark:hover:bg-white/10'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Workspace Scroll Area */}
          <main className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
            {error && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 text-xs sm:text-sm text-rose-800 dark:text-rose-200">
                <span>{error}</span>
                <button type="button" onClick={() => setError('')} className="text-xs font-semibold underline shrink-0">
                  إغلاق
                </button>
              </div>
            )}

            {notice && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#0F766E]/30 dark:border-[#14B8A6]/35 bg-[#0F766E]/8 dark:bg-[#14B8A6]/12 px-4 py-3 text-xs sm:text-sm text-[#0A534D] dark:text-[#99F6E4]">
                <span>{notice}</span>
                <button type="button" onClick={() => setNotice('')} className="text-xs font-semibold underline shrink-0">
                  إخفاء
                </button>
              </div>
            )}

            {loading && (
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-24 animate-pulse rounded-2xl border border-[#E2E2DC] dark:border-white/[0.08] bg-[#FAFAF8] dark:bg-[#0F1319]"
                  />
                ))}
              </div>
            )}

            {/* ==================== TAB 1: KPIs ==================== */}
            {tab === 'kpis' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                  {[
                    { label: 'إجمالي المستخدمين', value: metrics.totalUsers ?? 0, icon: Users, color: 'text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/40' },
                    { label: 'الكورسات المنشورة', value: metrics.coursesCount ?? 0, icon: BookOpen, color: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50' },
                    { label: 'الامتحانات المتاحة', value: metrics.examsCount ?? 0, icon: CheckCircle2, color: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50' },
                    { label: 'محادثات الدعم المفتوحة', value: metrics.openSupportCount ?? 0, icon: Megaphone, color: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50' },
                    { label: 'الحسابات النشطة', value: metrics.activeUsers ?? 0, icon: Activity, color: 'text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50' },
                    { label: 'المعلمون المعتمدون', value: metrics.teachersCount ?? 0, icon: Shield, color: 'text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/50' },
                    { label: 'الملفات المرفوعة', value: metrics.filesCount ?? 0, icon: Database, color: 'text-cyan-600 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-950/50' },
                    { label: 'البانرات النشطة الآن', value: bannersList.filter((b) => b.isActive).length, icon: Sparkles, color: 'text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/40' },
                  ].map((kpi) => {
                    const KIcon = kpi.icon;
                    return (
                      <div key={kpi.label} className={`${cardSurface} p-4 flex items-center justify-between gap-3`}>
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                            {kpi.label}
                          </div>
                          <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                            {kpi.value}
                          </div>
                        </div>
                        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${kpi.color}`}>
                          <KIcon className="h-5 w-5" />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Monthly Activity Chart & Quick Shortcuts */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className={`lg:col-span-7 ${cardSurface} p-5 space-y-4`}>
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">النشاط الشهري للمنصة</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          معدل التسجيلات والمحتوى الجديد خلال آخر 5 أشهر
                        </p>
                      </div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">إحصاء فعلي</span>
                    </div>
                    {(() => {
                      const series: Array<any> = Array.isArray(metrics.monthlySeries) ? metrics.monthlySeries : [];
                      const maxVal = Math.max(4, ...series.map((m) => Number(m.activityTotal || 0)));
                      const chartH = 150;
                      const barW = 34;
                      const gap = 36;
                      const padX = 28;
                      const svgW = Math.max(360, padX * 2 + series.length * (barW + gap));
                      return series.length === 0 ? (
                        <div className="py-12 text-center text-xs text-slate-400">لا توجد بيانات شهرية متاحة حالياً.</div>
                      ) : (
                        <div className="w-full overflow-x-auto">
                          <svg viewBox={`0 0 ${svgW} ${chartH + 34}`} className="w-full min-w-[320px] h-48">
                            {[0.25, 0.5, 0.75, 1].map((r) => {
                              const gy = chartH - r * (chartH - 22);
                              return (
                                <line
                                  key={r}
                                  x1={12}
                                  y1={gy}
                                  x2={svgW - 12}
                                  y2={gy}
                                  className="stroke-slate-200 dark:stroke-slate-800"
                                  strokeDasharray="3 3"
                                />
                              );
                            })}
                            {series.map((m, idx) => {
                              const val = Number(m.activityTotal || 0);
                              const bh = Math.max(val > 0 ? 10 : 3, Math.round((val / maxVal) * (chartH - 28)));
                              const x = padX + idx * (barW + gap);
                              const y = chartH - bh;
                              return (
                                <g key={m.monthKey || idx}>
                                  <rect
                                    x={x}
                                    y={y}
                                    width={barW}
                                    height={bh}
                                    rx={6}
                                    fill={val > 0 ? '#0F766E' : '#CBD5E1'}
                                    className={val > 0 ? '' : 'dark:fill-slate-700'}
                                  />
                                  <text
                                    x={x + barW / 2}
                                    y={Math.max(12, y - 6)}
                                    textAnchor="middle"
                                    className="fill-slate-700 dark:fill-slate-200 text-[10px] font-mono tabular-nums"
                                  >
                                    {val}
                                  </text>
                                  <text
                                    x={x + barW / 2}
                                    y={chartH + 18}
                                    textAnchor="middle"
                                    className="fill-slate-500 dark:fill-slate-400 text-[11px]"
                                  >
                                    {m.label}
                                  </text>
                                </g>
                              );
                            })}
                          </svg>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Quick Actions */}
                  <div className={`lg:col-span-5 ${cardSurface} p-5 space-y-4`}>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">اختصارات الإدارة السريعة</h3>
                    <div className="divide-y divide-slate-100 dark:divide-white/10">
                      {(permissions.canManageCourses || isOwner) && (
                        <button
                          type="button"
                          onClick={() => setTab('courses')}
                          className="w-full flex items-center justify-between py-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-teal-700 dark:hover:text-teal-400 transition-colors"
                        >
                          <span className="flex items-center gap-2.5">
                            <GraduationCap className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                            <span>إدارة الكورسات والأنواع ومزامنة الفيديوهات</span>
                          </span>
                          <span className="font-mono tabular-nums text-[#0F766E] dark:text-[#14B8A6]">
                            {eduCourses.length} • {totalServerLessons} درس
                          </span>
                        </button>
                      )}
                      {(permissions.canManageUsers || isOwner) && (
                        <button
                          type="button"
                          onClick={() => setTab('users')}
                          className="w-full flex items-center justify-between py-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-teal-700 dark:hover:text-teal-400 transition-colors"
                        >
                          <span className="flex items-center gap-2.5">
                            <Users className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                            <span>إدارة المستخدمين والمشرفين</span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {metrics.totalUsers ?? 0}
                          </span>
                        </button>
                      )}
                      {(permissions.canSendGlobalNotifications || isOwner) && (
                        <button
                          type="button"
                          onClick={() => setTab('banners')}
                          className="w-full flex items-center justify-between py-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-teal-700 dark:hover:text-teal-400 transition-colors"
                        >
                          <span className="flex items-center gap-2.5">
                            <Megaphone className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                            <span>نشر بانر حي أو إشعار عام</span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {bannersList.filter((b) => b.isActive).length} نشط
                          </span>
                        </button>
                      )}
                      {(permissions.canManageSections || permissions.canEditUI || isOwner) && (
                        <button
                          type="button"
                          onClick={() => setTab('sections')}
                          className="w-full flex items-center justify-between py-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-teal-700 dark:hover:text-teal-400 transition-colors"
                        >
                          <span className="flex items-center gap-2.5">
                            <LayoutGrid className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                            <span>تخصيص الأقسام والنظام</span>
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {metrics.coursesCount ?? 0} كورس
                          </span>
                        </button>
                      )}
                      {onOpenSupport && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenSupport();
                          }}
                          className="w-full flex items-center justify-between py-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                        >
                          <span className="flex items-center gap-2.5">
                            <Flag className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                            <span>فتح صندوق الدعم الفني المباشر</span>
                          </span>
                          <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                            {metrics.openSupportCount ?? 0} مفتوحة
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Row 3: Course Engagement + Recent Users Table */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className={`lg:col-span-6 ${cardSurface} p-5 space-y-4`}>
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">مؤشرات التوزيع والصلاحيات</h3>
                      <span className="text-xs text-slate-500 dark:text-slate-400">تحديث مباشر</span>
                    </div>
                    <div className="space-y-4 text-xs">
                      {[
                        { label: 'الحسابات النشطة', pct: Math.round(((metrics.activeUsers || 0) / totalUsersSafe) * 100), color: 'bg-emerald-600' },
                        { label: 'الكادر التعليمي (المعلمون)', pct: Math.round(((metrics.teachersCount || 0) / totalUsersSafe) * 100), color: 'bg-teal-700' },
                        { label: 'الهيئة الإشرافية والإدارية', pct: Math.round(((metrics.moderatorsCount || 0) / totalUsersSafe) * 100), color: 'bg-indigo-600' },
                      ].map((bar) => (
                        <div key={bar.label} className="space-y-1.5">
                          <div className="flex justify-between font-medium">
                            <span className="text-slate-700 dark:text-slate-300">{bar.label}</span>
                            <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                              {Math.min(100, bar.pct)}%
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                            <div className={`h-full rounded-full ${bar.color}`} style={{ width: `${Math.min(100, bar.pct)}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-white/10 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                      <div className="font-bold text-slate-900 dark:text-slate-200">ضمانات أمان المالك</div>
                      <p>
                        حساب المالك الرئيسي (<span className="font-code-ltr text-teal-700 dark:text-teal-400">{PRIMARY_OWNER_EMAIL}</span>) محصّن على الخادم وقاعدة البيانات، مع توثيق كافة الإجراءات الإدارية في سجل التدقيق.
                      </p>
                    </div>
                  </div>

                  <div className={`lg:col-span-6 ${cardSurface} overflow-hidden`}>
                    <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-white/10">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">أحدث الأعضاء المسجلين</h3>
                      <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {(metrics.recentUsers || []).length}
                      </span>
                    </div>
                    {!metrics.recentUsers || metrics.recentUsers.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">لا توجد تسجيلات حديثة بعد.</div>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-white/10">
                        {(metrics.recentUsers as UserProfile[]).map((ru) => (
                          <div key={ru.uid} className="flex items-center justify-between gap-3 px-5 py-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-950/50 text-xs font-bold text-teal-800 dark:text-teal-300">
                                {Array.from(ru.displayName || 'ط')[0] || 'ط'}
                              </div>
                              <div className="min-w-0">
                                <div dir="auto" className="truncate text-xs font-bold text-slate-900 dark:text-white bidi-safe">
                                  {ru.displayName}
                                </div>
                                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                  {ru.bacTrack || ru.roleName} · <span className="font-code-ltr">{ru.aiId}</span>
                                </div>
                              </div>
                            </div>
                            <span className="font-mono text-xs font-semibold tabular-nums text-teal-700 dark:text-teal-400 shrink-0">
                              {ru.points || 0} نقطة
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ==================== TAB 2: USERS & MODERATORS ==================== */}
            {tab === 'users' && (
              <div className="space-y-6">
                {canPromoteModerators && (
                  <form onSubmit={promoteUserByIdentifier} className={`${cardSurface} p-5 space-y-4`}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400">
                          <UserPlus className="h-4 w-4" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">ترقية عضو إلى مشرف في المنصة</h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            أدخل البريد الإلكتروني أو معرّف AI ID لترقية الحساب فوراً أو تجهيز صلاحياته المسبقة.
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                      <input
                        dir="auto"
                        value={promoteIdent}
                        onChange={(e) => setPromoteIdent(e.target.value)}
                        placeholder="البريد الإلكتروني أو AI ID (مثال: MNR-123456)"
                        className={`md:col-span-5 ${inputSurface}`}
                        required
                      />
                      <input
                        dir="auto"
                        value={promoteName}
                        onChange={(e) => setPromoteName(e.target.value)}
                        placeholder="الاسم الكامل (اختياري)"
                        className={`md:col-span-3 ${inputSurface}`}
                      />
                      <select
                        value={promoteRoleKey}
                        onChange={(e) => setPromoteRoleKey(e.target.value)}
                        className={`md:col-span-4 ${inputSurface}`}
                      >
                        {assignableRoles.length > 0 ? (
                          assignableRoles.map((r) => (
                            <option key={r.id} value={r.isCustom ? r.id : String(r.tier)}>
                              الدرجة {r.tier}: {r.name}
                            </option>
                          ))
                        ) : (
                          <option value={String(defaultPromoteTier)}>
                            مشرف منصة (الدرجة {defaultPromoteTier})
                          </option>
                        )}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={promoteVerify}
                            onChange={(e) => setPromoteVerify(e.target.checked)}
                          />
                          <span>توثيق الحساب تلقائياً</span>
                        </label>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={promoteTeacher}
                            onChange={(e) => setPromoteTeacher(e.target.checked)}
                          />
                          <span>تفعيل صلاحية المعلم أيضاً</span>
                        </label>
                      </div>
                      <button type="submit" disabled={promoting || !promoteIdent.trim()} className={primaryBtn}>
                        <Shield className="h-3.5 w-3.5" />
                        <span>{promoting ? 'جاري الترقية...' : 'تعيين كمشرف الآن'}</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Filter + Search Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-white/5">
                    {[
                      { id: 'all', label: `الكل (${usersList.length})` },
                      { id: 'moderators', label: `المشرفون (${usersList.filter((u) => u.tier >= 1 && u.tier <= 10).length})` },
                      { id: 'teachers', label: `المعلمون (${usersList.filter((u) => u.isTeacher).length})` },
                      { id: 'students', label: `الطلاب (${usersList.filter((u) => u.tier === 0 && !u.isTeacher && !u.isSuspended).length})` },
                      { id: 'suspended', label: `الموقوفون (${usersList.filter((u) => u.isSuspended).length})` },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setUserFilter(f.id as any)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          userFilter === f.id
                            ? 'bg-white dark:bg-[#0F1319] text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full sm:w-72">
                    <Search className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="بحث بالاسم، البريد، AI ID..."
                      className={`w-full pr-9 ${inputSurface}`}
                    />
                  </div>
                </div>

                {/* Users Table */}
                <div className={`${cardSurface} overflow-x-auto`}>
                  <table className="w-full text-right text-xs">
                    <thead className="border-b border-[#E2E2DC] dark:border-white/[0.08] bg-[#EFEFEA]/70 dark:bg-[#090B0E] text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-4 py-3 font-semibold">المستخدم</th>
                        <th className="px-4 py-3 font-semibold">المعرّف والبريد</th>
                        <th className="px-4 py-3 font-semibold">الدور والحالة</th>
                        <th className="px-4 py-3 font-semibold text-center">النقاط</th>
                        <th className="px-4 py-3 font-semibold">التحكم بالصلاحيات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                      {filteredUsers.map((u) => {
                        const isTargetOwner =
                          u.tier === 1 || String(u.email || '').toLowerCase() === PRIMARY_OWNER_EMAIL;
                        const isMod = u.tier >= 2 && u.tier <= 10;
                        const busy = managingUid === u.uid;
                        const canAssignThisTarget =
                          canPromoteModerators &&
                          !isTargetOwner &&
                          (isOwner || !isMod || Number(u.tier) > Number(user?.tier || 10));
                        const normalizedRoleValue =
                          u.customRoleId && rolesList.some((r) => r.id === u.customRoleId)
                            ? u.customRoleId
                            : isMod
                              ? String(u.tier)
                              : '0';

                        return (
                          <tr key={u.uid} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors">
                            <td className="px-4 py-3.5 align-middle">
                              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                                <span dir="auto" className="bidi-safe">{u.displayName}</span>
                                {isTargetOwner && <Crown className="h-3.5 w-3.5 text-amber-500 shrink-0" />}
                                {u.isVerified && <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                @{u.username}
                                {u.bacTrack ? ` · ${u.bacTrack}` : ''}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 align-middle">
                              <div className="font-code-ltr text-slate-800 dark:text-slate-200">{u.aiId}</div>
                              <div className="font-code-ltr text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                                {u.email || '—'}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 align-middle">
                              <div className="font-semibold text-slate-800 dark:text-slate-200">{u.roleName}</div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                {u.isSuspended ? 'موقوف' : u.isTeacher ? 'معلم معتمد' : isMod ? `درجة ${u.tier}` : 'نشط'}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 align-middle text-center font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                              {u.points || 0}
                            </td>
                            <td className="px-4 py-3.5 align-middle">
                              {!isTargetOwner ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {canAssignThisTarget && (
                                    <select
                                      disabled={busy}
                                      value={normalizedRoleValue}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        if (val === '0') {
                                          manageUser(u.uid, { action: 'revoke_mod', tier: 0 });
                                        } else if (val.startsWith('custom_')) {
                                          manageUser(u.uid, { customRoleId: val, isVerified: true });
                                        } else {
                                          manageUser(u.uid, { tier: Number(val), isVerified: true });
                                        }
                                      }}
                                      className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#090B0E] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
                                    >
                                      <option value="0">طالب / عضو</option>
                                      {assignableRoles.map((r) => (
                                        <option key={r.id} value={r.isCustom ? r.id : String(r.tier)}>
                                          الدرجة {r.tier}: {r.name}
                                        </option>
                                      ))}
                                    </select>
                                  )}

                                  {(permissions.canManageUsers || permissions.canManageTeachers || isOwner) && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => manageUser(u.uid, { isTeacher: !u.isTeacher })}
                                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                                        u.isTeacher
                                          ? 'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300'
                                          : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                                      }`}
                                    >
                                      {u.isTeacher ? 'معلم ✓' : 'تعيين معلم'}
                                    </button>
                                  )}

                                  {(permissions.canManageUsers || isOwner) && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => manageUser(u.uid, { isVerified: !u.isVerified })}
                                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                                          u.isVerified
                                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                            : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                                        }`}
                                      >
                                        {u.isVerified ? 'موثق ✓' : 'توثيق'}
                                      </button>

                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => manageUser(u.uid, { isSuspended: !u.isSuspended })}
                                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                                          u.isSuspended
                                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                            : 'border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                        }`}
                                      >
                                        {u.isSuspended ? 'تفعيل' : 'إيقاف'}
                                      </button>
                                    </>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                  حساب المالك المحمي
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {filteredUsers.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-xs text-slate-400">
                            لا توجد حسابات مطابقة لنتيجة البحث.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* ==================== TAB 3: ROLES ==================== */}
            {tab === 'roles' && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className={`lg:col-span-6 ${cardSurface} overflow-hidden`}>
                  <div className="px-5 py-4 border-b border-slate-100 dark:border-white/10">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      سلم الدرجات الـ10 والأدوار المخصصة
                    </h3>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-white/10">
                    {rolesList.map((role) => (
                      <div key={role.id} className="px-5 py-3.5 flex items-start justify-between gap-3">
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            الدرجة {role.tier}: {role.name}
                          </div>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{role.description}</p>
                        </div>
                        <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 shrink-0">
                          {role.isCustom ? 'مخصصة' : 'أساسية'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {isOwner && (
                  <form onSubmit={createCustomRole} className={`lg:col-span-6 ${cardSurface} p-5 space-y-4`}>
                    <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                      <Plus className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                      <span>إنشاء درجة إشراف مخصصة</span>
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <input
                        value={roleName}
                        onChange={(e) => setRoleName(e.target.value)}
                        placeholder="اسم الدرجة (مثال: مشرف القرآن)"
                        className={`sm:col-span-2 ${inputSurface}`}
                      />
                      <input
                        type="number"
                        min={2}
                        max={10}
                        value={roleTier}
                        onChange={(e) => setRoleTier(Number(e.target.value))}
                        className={inputSurface}
                      />
                    </div>
                    <input
                      value={roleDesc}
                      onChange={(e) => setRoleDesc(e.target.value)}
                      placeholder="وصف الدور..."
                      className={`w-full ${inputSurface}`}
                    />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-80 overflow-y-auto pr-1">
                      {PERMISSION_LABELS.map((perm) => (
                        <label
                          key={perm.key}
                          className="flex items-center gap-2.5 rounded-xl border border-[#E2E2DC] dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090B0E] px-3 py-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={rolePerms[perm.key]}
                            onChange={(e) =>
                              setRolePerms((prev) => ({ ...prev, [perm.key]: e.target.checked }))
                            }
                          />
                          <span>{perm.label}</span>
                        </label>
                      ))}
                    </div>
                    <button type="submit" className={`w-full ${primaryBtn}`}>
                      حفظ واعتماد الدرجة المخصصة
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* ==================== TAB 4: LIVE BANNERS & GLOBAL NOTIFICATIONS ==================== */}
            {tab === 'banners' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  {/* Live Banner Composer */}
                  <form onSubmit={saveBanner} className={`lg:col-span-7 ${cardSurface} p-5 space-y-4`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400">
                          <Megaphone className="h-4 w-4" />
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {editingBannerId ? 'تعديل البانر التفاعلي' : 'إنشاء بانر تفاعلي حي'}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            يظهر أعلى المنصة أو داخل القسم المحدد مع زر انتقال مباشر للفئة المستهدفة
                          </p>
                        </div>
                      </div>
                      {editingBannerId && (
                        <button type="button" onClick={resetBannerForm} className={secondaryBtn}>
                          إلغاء التعديل
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input
                        required
                        value={bannerTitle}
                        onChange={(e) => setBannerTitle(e.target.value)}
                        placeholder="عنوان البانر (مثال: إطلاق مسابقة حفظ القرآن)"
                        className={`sm:col-span-2 ${inputSurface}`}
                      />
                      <textarea
                        required
                        rows={2}
                        value={bannerBody}
                        onChange={(e) => setBannerBody(e.target.value)}
                        placeholder="النص التوضيحي المختصر للبانر..."
                        className={`sm:col-span-2 ${inputSurface}`}
                      />
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          النمط واللون
                        </label>
                        <select
                          value={bannerVariant}
                          onChange={(e) => setBannerVariant(e.target.value as BannerVariant)}
                          className={`w-full ${inputSurface}`}
                        >
                          <option value="info">إخباري (أزرق هادئ)</option>
                          <option value="success">تحديث / إنجاز (أخضر)</option>
                          <option value="warning">تنبيه مهم (كهرماني)</option>
                          <option value="urgent">إعلان عاجل (قرمزي)</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          القسم المستهدف
                        </label>
                        <select
                          value={bannerSection}
                          onChange={(e) => setBannerSection(e.target.value as BannerTargetSection)}
                          className={`w-full ${inputSurface}`}
                        >
                          <option value="all">جميع أقسام المنصة</option>
                          <option value="quran">القرآن الكريم فقط</option>
                          <option value="education">التعليم والمناهج فقط</option>
                          <option value="games">الألعاب الذكية فقط</option>
                          <option value="files">المكتبة والامتحانات فقط</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          الفئة المستهدفة
                        </label>
                        <select
                          value={bannerAudience}
                          onChange={(e) => setBannerAudience(e.target.value as BannerAudience)}
                          className={`w-full ${inputSurface}`}
                        >
                          <option value="all">جميع الأعضاء</option>
                          <option value="students">الطلاب فقط</option>
                          <option value="teachers">المعلمون فقط</option>
                          <option value="moderators">المشرفون والإدارة</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          تاريخ الانتهاء (اختياري)
                        </label>
                        <input
                          type="date"
                          value={bannerExpiresAt}
                          onChange={(e) => setBannerExpiresAt(e.target.value)}
                          className={`w-full ${inputSurface}`}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          نص زر الإجراء (اختياري)
                        </label>
                        <input
                          value={bannerCtaLabel}
                          onChange={(e) => setBannerCtaLabel(e.target.value)}
                          placeholder="مثال: الانتقال للمناهج"
                          className={`w-full ${inputSurface}`}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          وجهة الزر (قسم داخلي)
                        </label>
                        <select
                          value={bannerLinkSection}
                          onChange={(e) => setBannerLinkSection(e.target.value as any)}
                          className={`w-full ${inputSurface}`}
                        >
                          <option value="">بدون توجيه داخلي</option>
                          <option value="education">قسم التعليم والمناهج</option>
                          <option value="quran">قسم القرآن الكريم</option>
                          <option value="files">المكتبة والامتحانات</option>
                          <option value="games">قسم الألعاب</option>
                          <option value="community">المجتمع الدراسي</option>
                          <option value="support">الدعم الفني المباشر</option>
                        </select>
                      </div>
                      {!bannerLinkSection && (
                        <div className="sm:col-span-2">
                          <input
                            value={bannerCtaUrl}
                            onChange={(e) => setBannerCtaUrl(e.target.value)}
                            placeholder="أو رابط خارجي آمن يبدأ بـ https:// (اختياري)"
                            className={`w-full ${inputSurface}`}
                            dir="ltr"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={bannerActive}
                            onChange={(e) => setBannerActive(e.target.checked)}
                          />
                          <span>نشط حالياً</span>
                        </label>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={bannerPinned}
                            onChange={(e) => setBannerPinned(e.target.checked)}
                          />
                          <span>تثبيت في الصدارة</span>
                        </label>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={bannerDismissible}
                            onChange={(e) => setBannerDismissible(e.target.checked)}
                          />
                          <span>قابل للإغلاق من المستخدم</span>
                        </label>
                      </div>
                      <button type="submit" disabled={savingBanner} className={primaryBtn}>
                        <Check className="h-3.5 w-3.5" />
                        <span>{savingBanner ? 'جاري النشر...' : editingBannerId ? 'حفظ التعديلات' : 'نشر البانر الآن'}</span>
                      </button>
                    </div>
                  </form>

                  {/* Global Notification Broadcaster */}
                  <form onSubmit={sendBroadcastNotification} className={`lg:col-span-5 ${cardSurface} p-5 space-y-4`}>
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                        <BellRing className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">بث إشعار فوري للمستخدمين</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          يصل إلى جرس الإشعارات لجميع الحسابات المستهدفة لحظياً
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          الجمهور
                        </label>
                        <select
                          value={notifAudience}
                          onChange={(e) => setNotifAudience(e.target.value as BannerAudience)}
                          className={`w-full ${inputSurface}`}
                        >
                          <option value="all">جميع أعضاء المنصة</option>
                          <option value="students">الطلاب فقط</option>
                          <option value="teachers">المعلمون فقط</option>
                          <option value="moderators">المشرفون والإدارة</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          الأولوية
                        </label>
                        <select
                          value={notifPriority}
                          onChange={(e) => setNotifPriority(e.target.value as NotificationPriority)}
                          className={`w-full ${inputSurface}`}
                        >
                          <option value="normal">عادي</option>
                          <option value="important">مهم</option>
                          <option value="urgent">عاجل</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          التصنيف
                        </label>
                        <select
                          value={notifCategory}
                          onChange={(e) => setNotifCategory(e.target.value)}
                          className={`w-full ${inputSurface}`}
                        >
                          <option value="broadcast">إعلان إداري</option>
                          <option value="academic">أكاديمي / دروس</option>
                          <option value="announcement">تحديث نظام</option>
                          <option value="support">الدعم الفني</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          فتح عند النقر
                        </label>
                        <select
                          value={notifLinkSection}
                          onChange={(e) => setNotifLinkSection(e.target.value as any)}
                          className={`w-full ${inputSurface}`}
                        >
                          <option value="all">الصفحة الحالية</option>
                          <option value="education">التعليم والمناهج</option>
                          <option value="quran">القرآن الكريم</option>
                          <option value="files">المكتبة والامتحانات</option>
                          <option value="games">الألعاب</option>
                          <option value="community">المجتمع</option>
                          <option value="support">الدعم الفني</option>
                        </select>
                      </div>
                    </div>

                    <input
                      required
                      value={notifTitle}
                      onChange={(e) => setNotifTitle(e.target.value)}
                      placeholder="عنوان الإشعار..."
                      className={`w-full ${inputSurface}`}
                    />
                    <textarea
                      required
                      rows={3}
                      value={notifBody}
                      onChange={(e) => setNotifBody(e.target.value)}
                      placeholder="نص التنبيه المرسل..."
                      className={`w-full ${inputSurface}`}
                    />
                    <button type="submit" disabled={sendingNotif} className={`w-full ${primaryBtn}`}>
                      <Send className="h-3.5 w-3.5" />
                      <span>{sendingNotif ? 'جاري البث...' : 'إرسال الإشعار الآن'}</span>
                    </button>
                  </form>
                </div>

                {/* Managed Banners List */}
                <div className={`${cardSurface} overflow-hidden`}>
                  <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-white/10">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      البانرات المنشورة ({bannersList.length})
                    </h3>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      مرتبة حسب التثبيت وآخر تحديث
                    </span>
                  </div>
                  {bannersList.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      لا توجد بانرات منشورة حالياً. استخدم النموذج أعلاه لإنشاء أول بانر حي.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-white/10">
                      {bannersList.map((b) => {
                        const meta = VARIANT_META[b.variant || 'info'];
                        const VIcon = meta.Icon;
                        return (
                          <div key={b.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${meta.toneClass}`}
                                >
                                  <VIcon className="h-3 w-3" />
                                  <span>{meta.label}</span>
                                </span>
                                {b.isPinned && <Pin className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />}
                                <span className="text-xs font-bold text-slate-900 dark:text-white">{b.title}</span>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{b.body}</p>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                                <span>{SECTION_LABELS[b.targetSection] || 'كافة المنصة'}</span>
                                <span aria-hidden="true">·</span>
                                <span>{AUDIENCE_LABELS[b.audience] || 'الجميع'}</span>
                                {b.ctaLabel && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>زر: {b.ctaLabel}</span>
                                  </>
                                )}
                                <span aria-hidden="true">·</span>
                                <span className={b.isActive ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-400'}>
                                  {b.isActive ? 'نشط' : 'متوقف'}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => toggleBannerStatus(b)}
                                className={secondaryBtn}
                              >
                                {b.isActive ? 'إيقاف' : 'تفعيل'}
                              </button>
                              <button
                                type="button"
                                onClick={() => startEditBanner(b)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                                title="تعديل البانر"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeBanner(b.id)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                title="حذف البانر"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== TAB 5: CONTENT MODERATION ==================== */}
            {tab === 'moderation' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-white/5">
                    {[
                      { id: 'all', label: `الكل (${modQueue.posts.length + modQueue.courses.length + modQueue.exams.length + modQueue.files.length})` },
                      { id: 'courses', label: `الكورسات (${modQueue.courses.length})` },
                      { id: 'exams', label: `الامتحانات (${modQueue.exams.length})` },
                      { id: 'files', label: `الملفات (${modQueue.files.length})` },
                      { id: 'posts', label: `المنشورات (${modQueue.posts.length})` },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setModFilter(f.id as any)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          modFilter === f.id
                            ? 'bg-white dark:bg-[#0F1319] text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      value={modSearch}
                      onChange={(e) => setModSearch(e.target.value)}
                      placeholder="تصفية المحتوى..."
                      className={`w-full pr-9 ${inputSurface}`}
                    />
                  </div>
                </div>

                <div className={`${cardSurface} divide-y divide-slate-100 dark:divide-white/10 overflow-hidden`}>
                  {visibleModCourses.map((c) => (
                    <div key={`c_${c.id}`} className="flex items-center justify-between gap-3 px-5 py-3.5 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">{c.title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          كورس تعليمي · {c.stage} · {c.authorName || 'أكاديمية المنارة'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteModeratedContent('course', c.id)}
                        className="shrink-0 rounded-lg border border-rose-200 dark:border-rose-800/60 p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="حذف الكورس"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                  {visibleModExams.map((ex) => (
                    <div key={`e_${ex.id}`} className="flex items-center justify-between gap-3 px-5 py-3.5 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">{ex.title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          اختبار · {ex.subject} · {ex.stage}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteModeratedContent('exam', ex.id)}
                        className="shrink-0 rounded-lg border border-rose-200 dark:border-rose-800/60 p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="حذف الاختبار"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                  {visibleModFiles.map((f) => (
                    <div key={`f_${f.id}`} className="flex items-center justify-between gap-3 px-5 py-3.5 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">{f.title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          ملف مكتبي · {f.category || 'ملف'} · {f.authorName || f.ownerName || 'مشرف'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteModeratedContent('file', f.id)}
                        className="shrink-0 rounded-lg border border-rose-200 dark:border-rose-800/60 p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="حذف الملف"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                  {visibleModPosts.map((p) => (
                    <div key={`p_${p.id}`} className="flex items-center justify-between gap-3 px-5 py-3.5 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">منشور · {p.authorName}</div>
                        <div className="truncate text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{p.content}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteModeratedContent('post', p.id)}
                        className="shrink-0 rounded-lg border border-rose-200 dark:border-rose-800/60 p-2 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="حذف المنشور"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                  {visibleModPosts.length === 0 &&
                    visibleModCourses.length === 0 &&
                    visibleModExams.length === 0 &&
                    visibleModFiles.length === 0 && (
                      <div className="py-12 text-center text-xs text-slate-400">
                        لا توجد عناصر مطابقة في قائمة الرقابة حالياً.
                      </div>
                    )}
                </div>
              </div>
            )}

            {/* ==================== TAB 6: SECTIONS & SYSTEM ==================== */}
            {tab === 'sections' && (
              <div className="space-y-6">
                <div className={`${cardSurface} p-5 space-y-4`}>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <ShieldAlert className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                    <span>مفاتيح التشغيل المركزية للمنصة</span>
                  </h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="flex items-center justify-between rounded-xl border border-[#E2E2DC] dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090B0E] p-4 text-xs cursor-pointer">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">وضع الصيانة الشامل</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          إغلاق التصفح مؤقتاً على غير المالك لإجراء التحديثات
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(draftConfig.maintenanceMode)}
                        onChange={(e) => setDraftConfig({ ...draftConfig, maintenanceMode: e.target.checked })}
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-xl border border-[#E2E2DC] dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090B0E] p-4 text-xs cursor-pointer">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">السماح بالتسجيل الجديد</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          تفعيل أو إيقاف إنشاء حسابات جديدة مؤقتاً
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draftConfig.registrationOpen !== false}
                        onChange={(e) => setDraftConfig({ ...draftConfig, registrationOpen: e.target.checked })}
                      />
                    </label>
                  </div>
                </div>

                <div className={`${cardSurface} p-5 space-y-4`}>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    الأقسام الأربعة الرئيسية والهوية
                  </h3>
                  <div className="space-y-3">
                    {draftConfig.sections.map((sec, idx) => (
                      <div
                        key={sec.id}
                        className="grid grid-cols-1 items-center gap-3 rounded-xl border border-[#E2E2DC] dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090B0E] p-3 sm:grid-cols-6"
                      >
                        <input
                          value={sec.title}
                          onChange={(e) => {
                            const next = [...draftConfig.sections];
                            next[idx] = { ...sec, title: e.target.value };
                            setDraftConfig({ ...draftConfig, sections: next });
                          }}
                          className={`sm:col-span-2 ${inputSurface}`}
                        />
                        <input
                          type="number"
                          min={1}
                          max={4}
                          value={sec.order}
                          onChange={(e) => {
                            const next = [...draftConfig.sections];
                            next[idx] = { ...sec, order: Number(e.target.value) };
                            setDraftConfig({ ...draftConfig, sections: next });
                          }}
                          className={inputSurface}
                        />
                        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                          <input
                            type="checkbox"
                            checked={sec.enabled}
                            onChange={(e) => {
                              const next = [...draftConfig.sections];
                              next[idx] = { ...sec, enabled: e.target.checked };
                              setDraftConfig({ ...draftConfig, sections: next });
                            }}
                          />
                          <span>مفعّل</span>
                        </label>
                        <input
                          type="color"
                          value={sec.primaryColor}
                          onChange={(e) => {
                            const next = [...draftConfig.sections];
                            next[idx] = { ...sec, primaryColor: e.target.value };
                            setDraftConfig({ ...draftConfig, sections: next });
                          }}
                          title="اللون الأساسي"
                          className="h-9 w-12 cursor-pointer rounded-lg border border-slate-200 dark:border-white/10"
                        />
                        <input
                          type="color"
                          value={sec.accentColor}
                          onChange={(e) => {
                            const next = [...draftConfig.sections];
                            next[idx] = { ...sec, accentColor: e.target.value };
                            setDraftConfig({ ...draftConfig, sections: next });
                          }}
                          title="اللون المكمل"
                          className="h-9 w-12 cursor-pointer rounded-lg border border-slate-200 dark:border-white/10"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">اسم المنصة</label>
                      <input
                        value={draftConfig.theme.platformName}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            theme: { ...draftConfig.theme, platformName: e.target.value },
                          })
                        }
                        className={`w-full ${inputSurface}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">الخط الافتراضي</label>
                      <select
                        value={draftConfig.theme.fontFamily}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            theme: { ...draftConfig.theme, fontFamily: e.target.value as 'Cairo' | 'Amiri' },
                          })
                        }
                        className={`w-full ${inputSurface}`}
                      >
                        <option value="Cairo">Cairo (حديث وواضح)</option>
                        <option value="Amiri">Amiri (كلاسيكي أصيل)</option>
                      </select>
                    </div>
                  </div>
                  <button type="button" onClick={() => saveConfig(draftConfig, true)} className={primaryBtn}>
                    حفظ ونشر تغييرات النظام والأقسام
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className={`${cardSurface} p-5 space-y-3`}>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">إنشاء صفحة مخصصة</h3>
                    <input
                      value={newPageTitle}
                      onChange={(e) => setNewPageTitle(e.target.value)}
                      placeholder="عنوان الصفحة..."
                      className={`w-full ${inputSurface}`}
                    />
                    <input
                      value={newPageSlug}
                      onChange={(e) => setNewPageSlug(e.target.value)}
                      placeholder="المسار (slug مثل: rules)"
                      className={`w-full ${inputSurface}`}
                    />
                    <textarea
                      value={newPageContent}
                      onChange={(e) => setNewPageContent(e.target.value)}
                      rows={3}
                      placeholder="محتوى الصفحة..."
                      className={`w-full ${inputSurface}`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newPageTitle.trim()) return;
                        const updated: PlatformConfig = {
                          ...draftConfig,
                          customPages: [
                            {
                              id: `page_${Date.now()}`,
                              slug: newPageSlug || `page-${Date.now()}`,
                              title: newPageTitle.trim(),
                              content: newPageContent.trim(),
                              sectionKey: 'all',
                              enabled: true,
                              createdAt: new Date().toISOString(),
                            },
                            ...draftConfig.customPages,
                          ],
                        };
                        setNewPageTitle('');
                        setNewPageSlug('');
                        setNewPageContent('');
                        saveConfig(updated, false);
                      }}
                      className={primaryBtn}
                    >
                      إضافة الصفحة
                    </button>
                  </div>

                  <div className={`${cardSurface} p-5 space-y-4`}>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">الفعاليات والروابط الرسمية</h3>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={newEventTitle}
                        onChange={(e) => setNewEventTitle(e.target.value)}
                        placeholder="عنوان الفعالية..."
                        className={inputSurface}
                      />
                      <input
                        type="date"
                        value={newEventDate}
                        onChange={(e) => setNewEventDate(e.target.value)}
                        className={inputSurface}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!newEventTitle.trim()) return;
                        const updated: PlatformConfig = {
                          ...draftConfig,
                          events: [
                            {
                              id: `evt_${Date.now()}`,
                              title: newEventTitle.trim(),
                              date: newEventDate || new Date().toISOString().slice(0, 10),
                              category: 'عام',
                              description: 'فعالية رسمية على منصة المنارة',
                            },
                            ...draftConfig.events,
                          ],
                        };
                        setNewEventTitle('');
                        saveConfig(updated, false);
                      }}
                      className={secondaryBtn}
                    >
                      إضافة فعالية
                    </button>

                    <div className="grid grid-cols-2 gap-2 border-t border-slate-100 dark:border-white/10 pt-3">
                      <input
                        value={newLinkTitle}
                        onChange={(e) => setNewLinkTitle(e.target.value)}
                        placeholder="اسم رابط خارجي..."
                        className={inputSurface}
                      />
                      <input
                        value={newLinkUrl}
                        onChange={(e) => setNewLinkUrl(e.target.value)}
                        placeholder="https://..."
                        className={inputSurface}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!newLinkTitle.trim() || !newLinkUrl.trim()) return;
                        const updated: PlatformConfig = {
                          ...draftConfig,
                          externalLinks: [
                            ...draftConfig.externalLinks,
                            { id: `lnk_${Date.now()}`, title: newLinkTitle.trim(), url: newLinkUrl.trim(), category: 'عام' },
                          ],
                        };
                        setNewLinkTitle('');
                        setNewLinkUrl('');
                        saveConfig(updated, false);
                      }}
                      className={secondaryBtn}
                    >
                      إضافة رابط خارجي
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== TAB 7: AI CONTROLS ==================== */}
            {tab === 'ai' && (
              <div className={`mx-auto max-w-2xl ${cardSurface} p-6 space-y-4`}>
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <Sliders className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>التحكم المركزي في الذكاء الاصطناعي</span>
                </h3>
                <label className="flex items-center justify-between rounded-xl border border-[#E2E2DC] dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090B0E] p-3.5 text-xs sm:text-sm cursor-pointer">
                  <span>تفعيل المساعد الذكي على مستوى المنصة</span>
                  <input
                    type="checkbox"
                    checked={draftConfig.aiSettings.enabled}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        aiSettings: { ...draftConfig.aiSettings, enabled: e.target.checked },
                      })
                    }
                  />
                </label>
                <label className="flex items-center justify-between rounded-xl border border-[#E2E2DC] dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090B0E] p-3.5 text-xs sm:text-sm cursor-pointer">
                  <span>السماح بالمساعدة داخل الامتحانات التدريبية</span>
                  <input
                    type="checkbox"
                    checked={draftConfig.aiSettings.allowInExams}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        aiSettings: { ...draftConfig.aiSettings, allowInExams: e.target.checked },
                      })
                    }
                  />
                </label>
                <label className="flex items-center justify-between rounded-xl border border-[#E2E2DC] dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#090B0E] p-3.5 text-xs sm:text-sm cursor-pointer">
                  <span>تفعيل النطق الصوتي (TTS) والتعرف الصوتي (STT)</span>
                  <input
                    type="checkbox"
                    checked={draftConfig.aiSettings.allowVoiceTTS && draftConfig.aiSettings.allowTranscription}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        aiSettings: {
                          ...draftConfig.aiSettings,
                          allowVoiceTTS: e.target.checked,
                          allowTranscription: e.target.checked,
                        },
                      })
                    }
                  />
                </label>
                <div>
                  <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                    الحد اليومي للطلبات لكل مستخدم
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={draftConfig.aiSettings.dailyLimitPerUser}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        aiSettings: { ...draftConfig.aiSettings, dailyLimitPerUser: Number(e.target.value) },
                      })
                    }
                    className={`w-full ${inputSurface}`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                    التوجيه العام للمساعد (System Directive)
                  </label>
                  <textarea
                    rows={3}
                    value={draftConfig.aiSettings.systemDirective}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        aiSettings: { ...draftConfig.aiSettings, systemDirective: e.target.value },
                      })
                    }
                    className={`w-full ${inputSurface}`}
                  />
                </div>
                <button type="button" onClick={() => saveConfig(draftConfig, false)} className={primaryBtn}>
                  حفظ إعدادات الذكاء الاصطناعي
                </button>
              </div>
            )}

            {/* ==================== TAB 8: QURAN ADMIN ADDITIONS ==================== */}
            {tab === 'quran_admin' && (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className={`${cardSurface} p-5 space-y-3`}>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">إضافة قارئ جديد لمكتبة القرآن</h3>
                  <input
                    value={reciterName}
                    onChange={(e) => setReciterName(e.target.value)}
                    placeholder="اسم القارئ..."
                    className={`w-full ${inputSurface}`}
                  />
                  <input
                    value={reciterRiwayah}
                    onChange={(e) => setReciterRiwayah(e.target.value)}
                    placeholder="الرواية (مثال: ورش عن نافع)"
                    className={`w-full ${inputSurface}`}
                  />
                  <input
                    value={reciterUrl}
                    onChange={(e) => setReciterUrl(e.target.value)}
                    placeholder="رابط خادم السور الصوتي (اختياري)"
                    className={`w-full ${inputSurface}`}
                  />
                  <button type="button" onClick={() => addQuranContent('reciter')} className={primaryBtn}>
                    إضافة القارئ
                  </button>
                </div>

                <div className={`${cardSurface} p-5 space-y-3`}>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">إضافة ملاحظة علمية لسورة</h3>
                  <input
                    type="number"
                    min={1}
                    max={114}
                    value={surahNoteNum}
                    onChange={(e) => setSurahNoteNum(Number(e.target.value))}
                    placeholder="رقم السورة (1 - 114)"
                    className={`w-full ${inputSurface}`}
                  />
                  <textarea
                    rows={3}
                    value={surahNoteText}
                    onChange={(e) => setSurahNoteText(e.target.value)}
                    placeholder="ملاحظة أو لطيفة علمية عن السورة..."
                    className={`w-full ${inputSurface}`}
                  />
                  <button type="button" onClick={() => addQuranContent('surah_note')} className={primaryBtn}>
                    نشر الملاحظة
                  </button>
                </div>
              </div>
            )}

            {/* ==================== TAB 9: REPORTS & LIVE SUPPORT ==================== */}
            {tab === 'reports' && (
              <div className="space-y-6">
                <div className={`${cardSurface} p-5 flex flex-wrap items-center justify-between gap-4`}>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      صندوق الدعم الفني المباشر ({metrics.openSupportCount ?? 0} محادثة مفتوحة)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      تواصل مباشر وفوري مع الطلاب عبر المحادثة المباشرة مع استقبال الصور والملفات وإشعار تلقائي عند الرد.
                    </p>
                  </div>
                  {onOpenSupport && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSupport();
                      }}
                      className={primaryBtn}
                    >
                      فتح صندوق الدعم المباشر
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div className={`${cardSurface} overflow-hidden`}>
                    <div className="px-5 py-4 border-b border-slate-100 dark:border-white/10">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        البلاغات والطلبات المؤرشفة ({reports.length})
                      </h3>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-white/10">
                      {reports.map((r) => (
                        <div key={r.id} className="p-4 text-xs space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">
                              <span dir="auto" className="bidi-safe">{r.reporterName}</span>{' '}
                              <span className="font-code-ltr text-slate-400">({r.reporterAiId})</span>
                            </span>
                            <span className={r.status === 'resolved' ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-600 dark:text-amber-400 font-semibold'}>
                              {r.status === 'resolved' ? 'تمت المعالجة ✓' : 'مفتوح'}
                            </span>
                          </div>
                          <p dir="auto" className="text-slate-600 dark:text-slate-300 bidi-safe whitespace-pre-wrap">
                            {r.reason}
                          </p>
                          {r.resolutionNote && (
                            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 px-3 py-2 text-emerald-800 dark:text-emerald-200">
                              الرد المرسل: {r.resolutionNote}
                            </div>
                          )}
                          {r.status !== 'resolved' && (
                            <div className="flex gap-2 pt-1">
                              <input
                                type="text"
                                value={ticketNoteMap[r.id] || ''}
                                onChange={(e) => setTicketNoteMap((prev) => ({ ...prev, [r.id]: e.target.value }))}
                                placeholder="اكتب رد الإدارة..."
                                className={`flex-1 ${inputSurface}`}
                              />
                              <button type="button" onClick={() => resolveReport(r.id)} className={primaryBtn}>
                                إرسال
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                      {reports.length === 0 && (
                        <div className="py-10 text-center text-xs text-slate-400">لا توجد تذاكر أو بلاغات مسجلة.</div>
                      )}
                    </div>
                  </div>

                  <div className={`${cardSurface} overflow-hidden`}>
                    <div className="px-5 py-4 border-b border-slate-100 dark:border-white/10">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        اقتراحات التطوير ({suggestions.length})
                      </h3>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-white/10">
                      {suggestions.map((s) => (
                        <div key={s.id} className="p-4 text-xs space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span dir="auto" className="font-bold text-slate-900 dark:text-white bidi-safe">
                              {s.reporterName}
                            </span>
                            <span className={s.status === 'resolved' ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-teal-700 dark:text-teal-400 font-semibold'}>
                              {s.status === 'resolved' ? 'تم الاعتماد ✓' : 'قيد المراجعة'}
                            </span>
                          </div>
                          <p dir="auto" className="text-slate-600 dark:text-slate-300 bidi-safe whitespace-pre-wrap">
                            {s.reason}
                          </p>
                          {s.resolutionNote && (
                            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 px-3 py-2 text-emerald-800 dark:text-emerald-200">
                              الرد المرسل: {s.resolutionNote}
                            </div>
                          )}
                          {s.status !== 'resolved' && (
                            <div className="flex gap-2 pt-1">
                              <input
                                type="text"
                                value={ticketNoteMap[s.id] || ''}
                                onChange={(e) => setTicketNoteMap((prev) => ({ ...prev, [s.id]: e.target.value }))}
                                placeholder="ملاحظة لصاحب الاقتراح..."
                                className={`flex-1 ${inputSurface}`}
                              />
                              <button type="button" onClick={() => resolveReport(s.id)} className={primaryBtn}>
                                اعتماد
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                      {suggestions.length === 0 && (
                        <div className="py-10 text-center text-xs text-slate-400">لا توجد اقتراحات حالياً.</div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== TAB 10: SECURITY, AUDIT LOGS & BACKUPS ==================== */}
            {tab === 'security' && (
              <div className="space-y-6">
                {isOwner && (
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                    <form onSubmit={setupOwnerPin} className={`${cardSurface} p-5 space-y-3`}>
                      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                        <KeyRound className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                        <span>رمز المصادقة الإضافية (PIN)</span>
                      </h3>
                      {ownerPinConfigured && (
                        <input
                          type="password"
                          value={currentOwnerPin}
                          onChange={(e) => setCurrentOwnerPin(e.target.value)}
                          placeholder="الرمز الحالي..."
                          className={`w-full ${inputSurface}`}
                        />
                      )}
                      <input
                        type="password"
                        value={newOwnerPin}
                        onChange={(e) => setNewOwnerPin(e.target.value)}
                        placeholder="الرمز الجديد (4 خانات فأكثر)..."
                        className={`w-full ${inputSurface}`}
                      />
                      <button type="submit" className={primaryBtn}>
                        {ownerPinConfigured ? 'تحديث رمز المالك' : 'تفعيل رمز المالك'}
                      </button>
                    </form>

                    <form onSubmit={setupOwnerEmailPassword} className={`${cardSurface} p-5 space-y-3`}>
                      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                        <Shield className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        <span>كلمة مرور دخول المالك</span>
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        تتيح لك الدخول الفوري بحساب المالك (<span className="font-code-ltr">{PRIMARY_OWNER_EMAIL}</span>).
                      </p>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={newOwnerEmailPass}
                        onChange={(e) => setNewOwnerEmailPass(e.target.value)}
                        placeholder="كلمة المرور (6 أحرف فأكثر)..."
                        className={`w-full ${inputSurface}`}
                      />
                      <button type="submit" className={primaryBtn}>
                        حفظ كلمة مرور المالك
                      </button>
                    </form>

                    <div className={`${cardSurface} p-5 space-y-3`}>
                      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                        <Database className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                        <span>النسخ الاحتياطي والاستعادة</span>
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        صدّر نسخة JSON كاملة من قاعدة البيانات أو استعدها مباشرة.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={downloadBackup} className={primaryBtn}>
                          <Download className="h-3.5 w-3.5" />
                          <span>تحميل نسخة</span>
                        </button>
                        <label className={`${secondaryBtn} cursor-pointer`}>
                          <Upload className="h-3.5 w-3.5" />
                          <span>استعادة JSON</span>
                          <input type="file" accept=".json,application/json" onChange={handleRestoreFile} className="hidden" />
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                <div className={`${cardSurface} overflow-hidden`}>
                  <div className="px-5 py-4 border-b border-slate-100 dark:border-white/10">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">سجل التدقيق غير القابل للتعديل</h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-right text-xs">
                      <thead className="border-b border-[#E2E2DC] dark:border-white/[0.08] bg-[#EFEFEA]/70 dark:bg-[#090B0E] text-slate-600 dark:text-slate-300">
                        <tr>
                          <th className="p-3.5 font-semibold">المنفذ</th>
                          <th className="p-3.5 font-semibold">الإجراء</th>
                          <th className="p-3.5 font-semibold">التفاصيل</th>
                          <th className="p-3.5 font-semibold">التوقيت</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                        {auditLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                            <td className="p-3.5 font-semibold text-slate-900 dark:text-white">
                              {log.actorName}{' '}
                              <span className="font-code-ltr text-slate-400">({log.actorAiId})</span>
                            </td>
                            <td className="p-3.5 font-semibold text-teal-700 dark:text-teal-400">{log.action}</td>
                            <td className="p-3.5 text-slate-600 dark:text-slate-300">{log.details}</td>
                            <td className="p-3.5 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {new Date(log.createdAt).toLocaleString('ar-EG')}
                            </td>
                          </tr>
                        ))}
                        {auditLogs.length === 0 && (
                          <tr>
                            <td colSpan={4} className="p-8 text-center text-slate-400">
                              لا توجد عمليات مسجلة بعد.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
            {/* ==================== TAB: COURSES, LESSONS & TYPES STUDIO ==================== */}
            {tab === 'courses' && (
              <div className="space-y-6">
                {/* Summary KPI Strip */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
                  {[
                    { label: 'إجمالي الكورسات', value: eduCourses.length, sub: `${eduCourses.filter((c) => c.visibility !== 'private').length} ظاهر للطلاب`, icon: GraduationCap, tone: 'text-[#0F766E] dark:text-[#14B8A6] bg-[#0F766E]/10 dark:bg-[#14B8A6]/15' },
                    { label: 'الفيديوهات على الخادم', value: totalServerLessons, sub: 'جاهزة للإدارة والمزامنة', icon: Film, tone: 'text-[#0F766E] dark:text-[#14B8A6] bg-[#0F766E]/10 dark:bg-[#14B8A6]/15' },
                    { label: 'الفيديوهات في السحابة', value: totalCloudLessons, sub: coursesOutOfSync.length > 0 ? `${coursesOutOfSync.length} كورسات تحتاج مزامنة` : 'متطابقة مع الخادم', icon: CloudUpload, tone: coursesOutOfSync.length > 0 ? 'text-[#9A6F19] dark:text-[#E7C677] bg-[#C89B3C]/15' : 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10' },
                    { label: 'الامتحانات (الخادم / السحابة)', value: `${totalCloudExams}/${totalServerExams}`, sub: examsOutOfSync.length > 0 ? `${examsOutOfSync.length} امتحانات بانتظار الرفع` : 'جميع الامتحانات مرفوعة', icon: CheckCircle2, tone: examsOutOfSync.length > 0 ? 'text-[#9A6F19] dark:text-[#E7C677] bg-[#C89B3C]/15' : 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10' },
                    { label: 'الأنواع والمواد الدراسية', value: eduSubjects.length, sub: 'تصنيفات الكورسات', icon: Layers, tone: 'text-[#3B424D] dark:text-[#C4CBD6] bg-[#EFEFEA] dark:bg-white/[0.06]' },
                  ].map((item) => {
                    const Ico = item.icon;
                    return (
                      <div key={item.label} className={`${cardSurface} p-4 flex items-center justify-between gap-3`}>
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-[#6B7280] dark:text-[#8E96A3] truncate">{item.label}</div>
                          <div className="mt-1 font-display text-2xl font-bold tabular-nums text-[#11151B] dark:text-[#F5F5F2]">{item.value}</div>
                          <div className="mt-0.5 text-[11px] text-[#6B7280] dark:text-[#8E96A3] truncate">{item.sub}</div>
                        </div>
                        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${item.tone}`}>
                          <Ico className="h-5 w-5" />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Action Notice if Cloud Out of Sync */}
                {(coursesOutOfSync.length > 0 || examsOutOfSync.length > 0) && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-[#C89B3C]/45 bg-[#C89B3C]/10 dark:bg-[#C89B3C]/[0.08] p-4">
                    <div className="space-y-1 min-w-0">
                      <div className="font-display text-sm font-bold text-[#7A550E] dark:text-[#E7C677]">
                        يوجد {coursesOutOfSync.length} كورسات و {examsOutOfSync.length} امتحانات تحتاج مزامنة إلى Firestore
                      </div>
                      <p className="text-xs text-[#6B5019] dark:text-[#D1C099]">
                        اضغط زر المزامنة لرفع جميع الدروس النظيفة ({totalServerLessons} درس تانية بكالوريا فقط) وجميع الامتحانات الشاملة ({totalServerExams} امتحانات) إلى السحابة مع إظهار أي خطأ بوضوح.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={syncAllExamsToCloud}
                        disabled={syncingExamsCloud || syncingCoursesCloud}
                        className={secondaryBtn}
                      >
                        <CloudUpload className={`h-4 w-4 text-[#0F766E] dark:text-[#14B8A6] ${syncingExamsCloud ? 'animate-pulse' : ''}`} />
                        <span>{syncingExamsCloud ? 'جاري رفع الامتحانات...' : 'رفع الامتحانات فقط'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={syncAllCoursesToCloud}
                        disabled={syncingCoursesCloud || syncingExamsCloud}
                        className={brassBtn}
                      >
                        <CloudUpload className={`h-4 w-4 ${syncingCoursesCloud ? 'animate-pulse' : ''}`} />
                        <span>{syncingCoursesCloud ? 'جاري المزامنة...' : 'مزامنة الكل إلى Firestore الآن'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Toolbar: Sub-tabs + Primary Actions */}
                <div className={`${cardSurface} p-4 flex flex-wrap items-center justify-between gap-3`}>
                  <div className="flex items-center gap-1.5 rounded-xl bg-[#EFEFEA] dark:bg-white/[0.05] p-1">
                    <button
                      type="button"
                      onClick={() => setCoursesSubTab('courses')}
                      className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                        coursesSubTab === 'courses'
                          ? 'bg-white dark:bg-[#131820] text-[#0F766E] dark:text-[#14B8A6] shadow-sm'
                          : 'text-[#5A626E] dark:text-[#8E96A3] hover:text-[#11151B] dark:hover:text-white'
                      }`}
                    >
                      <GraduationCap className="h-3.5 w-3.5" />
                      <span>الكورسات والدروس ({eduCourses.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCoursesSubTab('subjects')}
                      className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                        coursesSubTab === 'subjects'
                          ? 'bg-white dark:bg-[#131820] text-[#0F766E] dark:text-[#14B8A6] shadow-sm'
                          : 'text-[#5A626E] dark:text-[#8E96A3] hover:text-[#11151B] dark:hover:text-white'
                      }`}
                    >
                      <FolderKanban className="h-3.5 w-3.5" />
                      <span>الأنواع والمواد ({eduSubjects.length})</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCreateCourseModal(true)}
                      className={primaryBtn}
                    >
                      <Plus className="h-4 w-4" />
                      <span>كورس جديد</span>
                    </button>
                    <button
                      type="button"
                      onClick={syncAllCoursesToCloud}
                      disabled={syncingCoursesCloud}
                      className={secondaryBtn}
                    >
                      <CloudUpload className="h-3.5 w-3.5 text-[#0F766E] dark:text-[#14B8A6]" />
                      <span>{syncingCoursesCloud ? 'جاري الرفع...' : 'مزامنة للسحابة'}</span>
                    </button>
                    <button type="button" onClick={exportCoursesJson} className={secondaryBtn}>
                      <Download className="h-3.5 w-3.5" />
                      <span>تصدير JSON</span>
                    </button>
                    <label className={`${secondaryBtn} cursor-pointer`}>
                      <Upload className="h-3.5 w-3.5" />
                      <span>استيراد JSON</span>
                      <input type="file" accept=".json,application/json" onChange={importCoursesJson} className="hidden" />
                    </label>
                  </div>
                </div>

                {coursesSubTab === 'courses' ? (
                  <div className="space-y-4">
                    {/* Filters */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="relative">
                        <Search className="h-4 w-4 text-[#7C828C] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          value={courseSearch}
                          onChange={(e) => setCourseSearch(e.target.value)}
                          placeholder="ابحث باسم الكورس أو المادة..."
                          className={`w-full pr-10 ${inputSurface}`}
                        />
                      </div>
                      <select
                        value={courseSubjectFilter}
                        onChange={(e) => setCourseSubjectFilter(e.target.value)}
                        className={inputSurface}
                      >
                        <option value="all">جميع الأنواع والمواد</option>
                        {allSubjectNames.map((sub) => (
                          <option key={sub} value={sub}>{sub}</option>
                        ))}
                      </select>
                      <select
                        value={coursePricingFilter}
                        onChange={(e) => setCoursePricingFilter(e.target.value as any)}
                        className={inputSurface}
                      >
                        <option value="all">التسعير: الكل</option>
                        <option value="free">مجاني فقط</option>
                        <option value="paid">مدفوع فقط</option>
                      </select>
                      <select
                        value={courseVisibilityFilter}
                        onChange={(e) => setCourseVisibilityFilter(e.target.value as any)}
                        className={inputSurface}
                      >
                        <option value="all">الحالة: الكل</option>
                        <option value="public">ظاهر للطلاب</option>
                        <option value="private">مخفي (مسودة)</option>
                      </select>
                    </div>

                    {/* Courses Table */}
                    <div className={`${cardSurface} overflow-hidden`}>
                      <div className="overflow-x-auto">
                        <table className="w-full text-right text-xs">
                          <thead className="border-b border-[#E2E2DC] dark:border-white/[0.08] bg-[#EFEFEA]/70 dark:bg-[#090B0E] text-[#5A626E] dark:text-[#8E96A3]">
                            <tr>
                              <th className="p-3.5 font-semibold">الكورس</th>
                              <th className="p-3.5 font-semibold">النوع / المسلك</th>
                              <th className="p-3.5 font-semibold text-center">الدروس (خادم / سحابة)</th>
                              <th className="p-3.5 font-semibold text-center">التسعير</th>
                              <th className="p-3.5 font-semibold text-center">الظهور</th>
                              <th className="p-3.5 font-semibold text-left">إجراءات التحكم</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E9E9E3] dark:divide-white/[0.06]">
                            {filteredAdminCourses.map((course) => {
                              const serverCount = countLessonsOf(course);
                              const cloudCopy = fsCoursesMap.get(course.id);
                              const cloudCount = cloudCopy ? countLessonsOf(cloudCopy) : 0;
                              const isSynced = Boolean(cloudCopy) && cloudCount === serverCount;
                              const unitsCount = Array.isArray(course.units) ? course.units.length : 0;
                              const busy = busyCourseId === course.id;
                              return (
                                <tr key={course.id} className="hover:bg-[#F5F5F2]/80 dark:hover:bg-white/[0.02] transition-colors">
                                  <td className="p-3.5">
                                    <div className="flex items-center gap-3 min-w-[210px]">
                                      {course.thumbnailUrl ? (
                                        <img
                                          src={course.thumbnailUrl}
                                          alt={course.title}
                                          className="h-11 w-16 shrink-0 rounded-lg object-cover border border-[#E2E2DC] dark:border-white/10"
                                        />
                                      ) : (
                                        <div className="flex h-11 w-16 shrink-0 items-center justify-center rounded-lg bg-[#090B0E] text-[#14B8A6] border border-white/10">
                                          <GraduationCap className="h-4 w-4" />
                                        </div>
                                      )}
                                      <div className="min-w-0">
                                        <div className="font-display text-sm font-bold text-[#11151B] dark:text-[#F5F5F2] truncate max-w-[240px]">
                                          {course.title}
                                        </div>
                                        <div className="text-[11px] text-[#6B7280] dark:text-[#8E96A3] truncate">
                                          {unitsCount} وحدات • {course.level || 'متوسط'}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="p-3.5 whitespace-nowrap">
                                    <div className="font-semibold text-[#1E242B] dark:text-[#E5E5DF]">
                                      {course.subject || course.stage || 'عام'}
                                    </div>
                                    <div className="text-[11px] text-[#6B7280] dark:text-[#8E96A3]">
                                      {course.bacTrack || 'جميع المسالك'}
                                    </div>
                                  </td>
                                  <td className="p-3.5 text-center whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums">
                                      <span className="font-bold text-[#11151B] dark:text-[#F5F5F2]">{serverCount}</span>
                                      <span className="text-[#8E96A3]">/</span>
                                      <span className={isSynced ? 'font-bold text-[#0F766E] dark:text-[#14B8A6]' : 'font-bold text-[#9A6F19] dark:text-[#E7C677]'}>
                                        {cloudCount}
                                      </span>
                                    </div>
                                    <div className={`text-[10px] font-semibold mt-0.5 ${isSynced ? 'text-[#0F766E] dark:text-[#14B8A6]' : 'text-[#9A6F19] dark:text-[#E7C677]'}`}>
                                      {isSynced ? 'متزامن' : 'يحتاج مزامنة'}
                                    </div>
                                  </td>
                                  <td className="p-3.5 text-center whitespace-nowrap">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => toggleCoursePricing(course)}
                                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-50 ${
                                        course.isPaid
                                          ? 'border-[#C89B3C]/45 bg-[#C89B3C]/12 text-[#7A550E] dark:text-[#E7C677]'
                                          : 'border-[#0F766E]/30 bg-[#0F766E]/10 text-[#0F766E] dark:text-[#14B8A6]'
                                      }`}
                                    >
                                      {course.isPaid ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                                      <span>{course.isPaid ? `${course.price} ${course.currency || 'ج.م'}` : 'مجاني'}</span>
                                    </button>
                                  </td>
                                  <td className="p-3.5 text-center whitespace-nowrap">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => toggleCourseVisibility(course)}
                                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-50 ${
                                        course.visibility === 'private'
                                          ? 'border-[#DCDCD5] dark:border-white/15 bg-[#EFEFEA] dark:bg-white/[0.06] text-[#5A626E] dark:text-[#A1A9B8]'
                                          : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                      }`}
                                    >
                                      {course.visibility === 'private' ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                                      <span>{course.visibility === 'private' ? 'مخفي' : 'ظاهر'}</span>
                                    </button>
                                  </td>
                                  <td className="p-3.5 whitespace-nowrap">
                                    <div className="flex items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => setStudioCourse(course)}
                                        className={primaryBtn}
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                        <span>إدارة الدروس</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => syncSingleCourseCloud(course)}
                                        title="مزامنة هذا الكورس إلى Firestore"
                                        className={secondaryBtn}
                                      >
                                        <CloudUpload className="h-3.5 w-3.5 text-[#0F766E] dark:text-[#14B8A6]" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => handleDeleteAdminCourse(course)}
                                        title="حذف الكورس"
                                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70 transition-colors disabled:opacity-50"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                            {filteredAdminCourses.length === 0 && (
                              <tr>
                                <td colSpan={6} className="p-10 text-center text-xs text-[#6B7280] dark:text-[#8E96A3]">
                                  لا توجد كورسات مطابقة للفلاتر الحالية. اضغط «كورس جديد» أو «استيراد JSON» لإضافة كورسات.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Subject / Course Types Manager */
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <form onSubmit={handleCreateSubject} className={`${cardSurface} p-5 space-y-4 lg:col-span-4 h-fit`}>
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F766E]/10 dark:bg-[#14B8A6]/15 text-[#0F766E] dark:text-[#14B8A6]">
                          <Plus className="h-4 w-4" />
                        </div>
                        <div>
                          <h3 className="font-display text-sm font-bold text-[#11151B] dark:text-[#F5F5F2]">إضافة نوع / مادة جديدة</h3>
                          <p className="text-[11px] text-[#6B7280] dark:text-[#8E96A3]">تظهر في تصنيفات الكورسات وفلاتر البحث</p>
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-[#3B424D] dark:text-[#C4CBD6]">اسم النوع أو المادة</label>
                        <input
                          required
                          value={newSubjectName}
                          onChange={(e) => setNewSubjectName(e.target.value)}
                          placeholder="مثال: الفيزياء والكيمياء، اللغة العربية..."
                          className={`w-full ${inputSurface}`}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-[#3B424D] dark:text-[#C4CBD6]">المسلك الدراسي</label>
                        <select
                          value={newSubjectTrack}
                          onChange={(e) => setNewSubjectTrack(e.target.value)}
                          className={`w-full ${inputSurface}`}
                        >
                          <option value="جميع المسالك">جميع المسالك</option>
                          {BAC_TRACKS.map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-[#3B424D] dark:text-[#C4CBD6]">وصف مختصر</label>
                        <textarea
                          rows={2}
                          value={newSubjectDesc}
                          onChange={(e) => setNewSubjectDesc(e.target.value)}
                          placeholder="نبذة سريعة عن محتوى هذا النوع..."
                          className={`w-full ${inputSurface}`}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <label className="text-xs font-semibold text-[#3B424D] dark:text-[#C4CBD6]">اللون المميز</label>
                        <input
                          type="color"
                          value={newSubjectColor}
                          onChange={(e) => setNewSubjectColor(e.target.value)}
                          className="h-9 w-16 rounded-lg border border-[#DCDCD5] dark:border-white/10 bg-transparent cursor-pointer"
                        />
                      </div>
                      <button type="submit" disabled={savingSubject} className={`w-full ${primaryBtn}`}>
                        <Plus className="h-4 w-4" />
                        <span>{savingSubject ? 'جاري الحفظ...' : 'إضافة ومزامنة النوع'}</span>
                      </button>
                    </form>

                    <div className={`${cardSurface} overflow-hidden lg:col-span-8`}>
                      <div className="px-5 py-4 border-b border-[#E2E2DC] dark:border-white/[0.08] flex items-center justify-between">
                        <h3 className="font-display text-sm font-bold text-[#11151B] dark:text-[#F5F5F2]">
                          الأنواع والمواد المسجلة ({eduSubjects.length})
                        </h3>
                        <span className="text-[11px] text-[#6B7280] dark:text-[#8E96A3]">
                          مزامنة تلقائية مع Firestore عند الحفظ
                        </span>
                      </div>
                      <div className="divide-y divide-[#E9E9E3] dark:divide-white/[0.06]">
                        {eduSubjects.map((sub) => {
                          const linkedCount = eduCourses.filter(
                            (c) => String(c.subject || c.stage || '').trim().toLowerCase() === String(sub.name || '').trim().toLowerCase()
                          ).length;
                          const isEditing = editingSubjectId === sub.id;
                          return (
                            <div key={sub.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              {isEditing ? (
                                <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
                                  <input
                                    value={editingSubjectDraft.name}
                                    onChange={(e) => setEditingSubjectDraft((d) => ({ ...d, name: e.target.value }))}
                                    className={inputSurface}
                                  />
                                  <select
                                    value={editingSubjectDraft.bacTrack}
                                    onChange={(e) => setEditingSubjectDraft((d) => ({ ...d, bacTrack: e.target.value }))}
                                    className={inputSurface}
                                  >
                                    <option value="جميع المسالك">جميع المسالك</option>
                                    {BAC_TRACKS.map((t) => (
                                      <option key={t} value={t}>{t}</option>
                                    ))}
                                  </select>
                                  <div className="flex items-center gap-2">
                                    <button type="button" onClick={() => handleSaveSubjectEdit(sub.id)} disabled={savingSubject} className={primaryBtn}>
                                      <Check className="h-3.5 w-3.5" />
                                      <span>حفظ</span>
                                    </button>
                                    <button type="button" onClick={() => setEditingSubjectId(null)} className={secondaryBtn}>
                                      إلغاء
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <div className="flex items-center gap-3 min-w-0">
                                    <span
                                      className="h-3 w-3 rounded-full shrink-0"
                                      style={{ backgroundColor: sub.accentColor || '#0F766E' }}
                                    />
                                    <div className="min-w-0">
                                      <div className="font-display text-sm font-bold text-[#11151B] dark:text-[#F5F5F2] truncate">
                                        {sub.name}
                                      </div>
                                      <div className="text-[11px] text-[#6B7280] dark:text-[#8E96A3] truncate">
                                        {sub.bacTrack || 'جميع المسالك'} • {linkedCount} كورسات مرتبطة
                                        {sub.description ? ` — ${sub.description}` : ''}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingSubjectId(sub.id);
                                        setEditingSubjectDraft({
                                          name: String(sub.name || ''),
                                          bacTrack: String(sub.bacTrack || 'جميع المسالك'),
                                          description: String(sub.description || ''),
                                          accentColor: String(sub.accentColor || '#0F766E'),
                                        });
                                      }}
                                      className={secondaryBtn}
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                      <span>تعديل</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteSubject(sub)}
                                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 transition-colors"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })}
                        {eduSubjects.length === 0 && (
                          <div className="p-10 text-center text-xs text-[#6B7280] dark:text-[#8E96A3]">
                            لا توجد أنواع أو مواد مخصصة بعد. استخدم النموذج لإضافة أول نوع/مادة، وسيظهر تلقائياً في فلاتر الكورسات.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Embedded Course Creation & Full Curriculum Studio Drawers inside Control Panel */}
      <CreateCourseStudioModal
        open={showCreateCourseModal}
        onClose={() => setShowCreateCourseModal(false)}
        user={user}
        allSubjectNames={allSubjectNames}
        canSyncFirestore={hasVerifiedFirebaseAuth()}
        onCourseCreated={(createdCourse, openStudioAfter) => {
          setEduCourses((prev) => {
            const exists = prev.some((c) => c.id === createdCourse.id);
            const next = exists ? prev.map((c) => (c.id === createdCourse.id ? createdCourse : c)) : [createdCourse, ...prev];
            writeEduSnapshot(eduSubjects, next);
            return next;
          });
          if (hasVerifiedFirebaseAuth()) {
            setFsCoursesMap((prev) => {
              const m = new Map(prev);
              m.set(createdCourse.id, createdCourse);
              return m;
            });
          }
          if (openStudioAfter) setStudioCourse(createdCourse);
        }}
        onNotify={(msg) => setNotice(msg)}
      />

      <CourseCurriculumStudioDrawer
        course={studioCourse}
        allSubjectNames={allSubjectNames}
        availableExams={eduExams}
        canSyncFirestore={hasVerifiedFirebaseAuth()}
        onClose={() => setStudioCourse(null)}
        onCourseUpdated={(updatedCourse) => {
          setStudioCourse(updatedCourse);
          setEduCourses((prev) => {
            const next = prev.map((c) => (c.id === updatedCourse.id ? updatedCourse : c));
            writeEduSnapshot(eduSubjects, next);
            return next;
          });
          if (hasVerifiedFirebaseAuth()) {
            setFsCoursesMap((prev) => {
              const m = new Map(prev);
              m.set(updatedCourse.id, updatedCourse);
              return m;
            });
          }
        }}
        onPreviewCourse={(c) => {
          setStudioCourse(null);
          setNotice(`تم تحديث الكورس «${c.title}» (${countLessonsOf(c)} درس).`);
        }}
        onNotify={(msg) => setNotice(msg)}
      />
    </div>
  );
}
