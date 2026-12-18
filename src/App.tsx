import React, { Suspense, lazy, startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Award,
  Bell,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  ClipboardCheck,
  Compass,
  Copy,
  Crown,
  ExternalLink,
  FilePlus2,
  FileText,
  FolderOpen,
  Gamepad2,
  Globe,
  GraduationCap,
  Headphones,
  Home,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Star,
  Sun,
  Trophy,
  Upload,
  User,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import BacAuthLandingGate from './components/BacAuthLandingGate';
import type { AiModalMode } from './components/CentralAiModal';
import type { CommunityTab } from './components/CommunityModal';
import { auth, signOutFirebase } from './firebase';
import { apiFetch, getSessionToken, setSessionToken } from './lib/api';
import PlatformBannerBar from './components/PlatformBannerBar';
import {
  fetchAssignmentsFromFirestore,
  fetchBannersFromFirestore,
  fetchCoursesFromFirestore,
  fetchExamAttemptsFromFirestore,
  fetchExamsFromFirestore,
  fetchFilesFromFirestore,
  fetchMyRoleGrantFromFirestore,
  fetchNotificationsFromFirestore,
  fetchPlatformConfigFromFirestore,
  fetchPostsFromFirestore,
  fetchSubmissionsFromFirestore,
  fetchSupportThreadsFromFirestore,
  hasVerifiedFirebaseAuth,
  isFirebasePrimaryOwner,
  mergeCourseRecord,
  PRIMARY_OWNER_EMAIL,
  readConfigSnapshot,
  readFullAssignmentsSnapshot,
  readFullCommunitySnapshot,
  readFullEduSnapshot,
  readFullExamsSnapshot,
  readFullFilesSnapshot,
  readSupportSnapshot,
  subscribeBannersFromFirestore,
  subscribeMyUserDoc,
  subscribeNotificationsFromFirestore,
  syncCourseToFirestore,
  syncExamToFirestore,
  syncFileToFirestore,
  syncSubjectsToFirestore,
  syncUserProfileToFirestore,
  writeConfigSnapshot,
} from './lib/firestoreSync';
import { sanitizeUserNamesOnClient } from './lib/textSanitize';
import { sanitizeHttpUrl, sanitizeMediaSrc } from './lib/urlSafety';
import type { MainSectionKey, PlatformBanner, PlatformConfig, RolePermissions, UserProfile } from './types';

// Code-split 4 core sections and all shell modals with preloader helpers for instant clicks
const loadQuranSection = () => import('./sections/QuranSection');
const loadEducationSection = () => import('./sections/EducationSection');
const loadGamesSection = () => import('./sections/GamesSection');
const loadFilesExamsSection = () => import('./sections/FilesExamsSection');

const loadAuthModal = () => import('./components/AuthModal');
const loadCentralAiModal = () => import('./components/CentralAiModal');
const loadTechnicalSupportModal = () => import('./components/TechnicalSupportModal');
const loadDigitalCityModal = () => import('./components/DigitalCityModal');
const loadCommunityModal = () => import('./components/CommunityModal');
const loadOwnerAdminConsole = () => import('./components/OwnerAdminConsole');
const loadGlobalSearchModal = () => import('./components/GlobalSearchModal');
const loadNotificationsModal = () => import('./components/NotificationsModal');
const loadSettingsModal = () => import('./components/SettingsModal');
const loadManara3DIntro = () => import('./components/Manara3DIntro');

const QuranSection = lazy(loadQuranSection);
const EducationSection = lazy(loadEducationSection);
const GamesSection = lazy(loadGamesSection);
const FilesExamsSection = lazy(loadFilesExamsSection);

const AuthModal = lazy(loadAuthModal);
const CentralAiModal = lazy(loadCentralAiModal);
const TechnicalSupportModal = lazy(loadTechnicalSupportModal);
const DigitalCityModal = lazy(loadDigitalCityModal);
const CommunityModal = lazy(loadCommunityModal);
const OwnerAdminConsole = lazy(loadOwnerAdminConsole);
const GlobalSearchModal = lazy(loadGlobalSearchModal);
const NotificationsModal = lazy(loadNotificationsModal);
const SettingsModal = lazy(loadSettingsModal);
const Manara3DIntro = lazy(loadManara3DIntro);

function prefetchSectionChunk(key: string) {
  if (key === 'quran') loadQuranSection().catch(() => {});
  else if (key === 'games') loadGamesSection().catch(() => {});
  else if (key === 'exams' || key === 'files' || key === 'favorites') loadFilesExamsSection().catch(() => {});
  else loadEducationSection().catch(() => {});
}

const DEFAULT_PERMISSIONS: RolePermissions = {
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

const DEFAULT_CONFIG: PlatformConfig = {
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
      title: 'التعليم والمواد',
      subtitle: 'المواد الدراسية، الكورسات، الواجبات، والأكاديمية الذكية',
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
    systemDirective: '',
  },
  announcements: [],
  events: [],
  maintenanceMode: false,
  registrationOpen: true,
};

function SectionLoader() {
  return (
    <div className="flex min-h-[55vh] flex-col items-center justify-center gap-3 p-8 text-sm font-semibold opacity-80">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#2563EB] border-t-transparent" />
      <span>جاري تجهيز القسم...</span>
    </div>
  );
}

export default function App() {
  const [activeSection, setActiveSection] = useState<MainSectionKey>('education');
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_CONFIG);
  const [user, setUser] = useState<UserProfile | null>(null);
  const userRef = useRef<UserProfile | null>(null);
  userRef.current = user;
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [introDismissed, setIntroDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('manara_3d_intro_seen') === '1';
    } catch {
      return false;
    }
  });
  const [permissions, setPermissions] = useState<RolePermissions>(DEFAULT_PERMISSIONS);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('manara_dark_mode');
      return saved === '1';
    } catch {
      return false;
    }
  });
  const [accentTheme, setAccentTheme] = useState<'royal' | 'emerald' | 'gold' | 'violet'>(() => {
    try {
      const saved = localStorage.getItem('manara_accent_theme');
      if (saved === 'emerald' || saved === 'gold' || saved === 'violet' || saved === 'royal') return saved;
      return 'royal';
    } catch {
      return 'royal';
    }
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('manara_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);
  const [banners, setBanners] = useState<PlatformBanner[]>([]);

  // Modals state
  const [authOpen, setAuthOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMode, setAiMode] = useState<AiModalMode>('central');
  const [aiContext, setAiContext] = useState('');
  const [supportOpen, setSupportOpen] = useState(false);
  const [cityOpen, setCityOpen] = useState(false);
  const [cityTargetId, setCityTargetId] = useState<string>('');
  const [communityOpen, setCommunityOpen] = useState(false);
  const [communityTab, setCommunityTab] = useState<CommunityTab>('posts');
  const [communityRoomId, setCommunityRoomId] = useState<string>('conv_public_study');
  const [adminOpen, setAdminOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customPagesModalOpen, setCustomPagesModalOpen] = useState(false);
  const [publishMenuOpen, setPublishMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [aiIdCopied, setAiIdCopied] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const [activeNavKey, setActiveNavKey] = useState<string>('dashboard');
  const [eduQuickAction, setEduQuickAction] = useState<{
    target:
      | 'create_course'
      | 'add_subject'
      | 'tab_dashboard'
      | 'tab_courses'
      | 'tab_assignments'
      | 'tab_academy'
      | 'tab_libraries';
    nonce: number;
  } | null>(null);
  const [filesQuickAction, setFilesQuickAction] = useState<{
    target: 'files_upload' | 'exam_builder' | 'tab_exams' | 'tab_favorites' | 'tab_files';
    nonce: number;
  } | null>(null);
  const [dailyStreak, setDailyStreak] = useState<number>(1);
  const [lastLessonTitle, setLastLessonTitle] = useState<string>('');
  const [pendingDeepLinkCourseId, setPendingDeepLinkCourseId] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('course')?.trim() || '';
      if (fromUrl) {
        sessionStorage.setItem('manara_pending_course_id', fromUrl);
        return fromUrl;
      }
      return sessionStorage.getItem('manara_pending_course_id') || '';
    } catch {
      return '';
    }
  });
  const [pendingDeepLinkLessonId, setPendingDeepLinkLessonId] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('lesson')?.trim() || '';
      if (fromUrl) {
        sessionStorage.setItem('manara_pending_lesson_id', fromUrl);
        return fromUrl;
      }
      return sessionStorage.getItem('manara_pending_lesson_id') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    if (!userMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [userMenuOpen]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const sec = params.get('section')?.trim() as MainSectionKey | null;
      const cid = params.get('course')?.trim() || pendingDeepLinkCourseId;
      if (cid) {
        setActiveSection('education');
        setActiveNavKey('courses');
      } else if (sec && ['quran', 'education', 'games', 'files'].includes(sec)) {
        setActiveSection(sec);
      }
    } catch {
      // ignore URL parse error
    }
  }, []);

  const setCleanUser = (next: UserProfile | null) => {
    setUser(sanitizeUserNamesOnClient(next));
  };

  // Dark class sync & persistence
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('manara_dark_mode', darkMode ? '1' : '0');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Accent theme sync & persistence
  useEffect(() => {
    document.documentElement.setAttribute('data-accent', accentTheme);
    try {
      localStorage.setItem('manara_accent_theme', accentTheme);
    } catch {
      // ignore
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const map = { royal: '#040C1E', emerald: '#031510', gold: '#0C0D14', violet: '#0A081E' };
      metaTheme.setAttribute('content', map[accentTheme]);
    }
  }, [accentTheme]);

  useEffect(() => {
    try {
      localStorage.setItem('manara_sidebar_collapsed', sidebarCollapsed ? '1' : '0');
    } catch {
      // ignore
    }
  }, [sidebarCollapsed]);

  // Font sync from OWNER config
  useEffect(() => {
    const family = platformConfig.theme.fontFamily === 'Amiri' ? "'Amiri', serif" : "'Cairo', sans-serif";
    document.body.style.fontFamily = family;
  }, [platformConfig.theme.fontFamily]);

  // Online / Offline listeners
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Keyboard shortcut Ctrl+K / Cmd+K for Unified Search (authenticated users only)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!user) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [user]);

  // Load dynamic platform config on boot (with cached snapshot + Firestore fallback)
  useEffect(() => {
    const cachedCfg = readConfigSnapshot();
    if (cachedCfg) setPlatformConfig((prev) => ({ ...prev, ...cachedCfg }));

    apiFetch<{ config: PlatformConfig }>('/api/platform/config', { cacheTtlMs: 15000 })
      .then((res) => {
        if (res?.config) {
          setPlatformConfig(res.config);
          writeConfigSnapshot(res.config);
        }
      })
      .catch(async () => {
        const cloud = await fetchPlatformConfigFromFirestore().catch(() => null);
        if (cloud?.config) {
          setPlatformConfig((prev) => ({ ...prev, ...cloud.config }));
        }
      });
  }, []);

  // Daily streak & Quick-Resume sync
  useEffect(() => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const raw = JSON.parse(localStorage.getItem('manara_daily_streak_v1') || '{}');
      let count = Number(raw.count) || 0;
      if (raw.lastDate !== today) {
        const yest = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        count = raw.lastDate === yest ? count + 1 : 1;
        localStorage.setItem('manara_daily_streak_v1', JSON.stringify({ lastDate: today, count }));
      }
      setDailyStreak(Math.max(1, count));
      const lessonSaved = localStorage.getItem('manara_last_lesson_title') || '';
      if (lessonSaved) setLastLessonTitle(lessonSaved);
    } catch {
      // ignore storage errors
    }
  }, []);

  // Warm lazy section & modal chunks when browser is idle so clicks open immediately
  useEffect(() => {
    if (!user) return;
    const warmAll = () => {
      loadQuranSection().catch(() => {});
      loadGamesSection().catch(() => {});
      loadFilesExamsSection().catch(() => {});
      loadCentralAiModal().catch(() => {});
      loadNotificationsModal().catch(() => {});
      loadGlobalSearchModal().catch(() => {});
      loadSettingsModal().catch(() => {});
      loadDigitalCityModal().catch(() => {});
    };
    const ric = (window as any).requestIdleCallback;
    if (typeof ric === 'function') {
      const id = ric(warmAll, { timeout: 1800 });
      return () => (window as any).cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warmAll, 900);
    return () => window.clearTimeout(timer);
  }, [Boolean(user)]);

  const applyAuthenticatedState = (nextUser: UserProfile, nextPerms?: RolePermissions) => {
    setCleanUser(nextUser);
    if (nextPerms) setPermissions(nextPerms);
    if (auth.currentUser && (auth.currentUser.uid === nextUser.uid || isFirebasePrimaryOwner())) {
      syncUserProfileToFirestore(nextUser, nextUser.email).catch(() => {});
    }
  };

  // Restore persisted server cookie or localStorage session token immediately on boot
  useEffect(() => {
    apiFetch<any>('/api/platform/auth/me')
      .then((res) => {
        if (res?.user) {
          if (res.sessionToken) setSessionToken(res.sessionToken);
          applyAuthenticatedState(res.user, res.permissions || DEFAULT_PERMISSIONS);
        }
      })
      .catch(() => {
        if (getSessionToken()) setSessionToken('');
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, []);

  // Auto-sync Firebase Auth session, Firestore profile & pre-provisioned moderator grants
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) return;
      const fbEmail = String(fbUser.email || '').toLowerCase();
      // Prevent a stale non-owner Firebase session in browser storage from overwriting an active Primary Owner session
      if (userRef.current?.tier === 1 && fbEmail !== PRIMARY_OWNER_EMAIL) {
        return;
      }
      try {
        const idToken = await fbUser.getIdToken();
        const res = await apiFetch<any>('/api/platform/auth/firebase-sync', {
          method: 'POST',
          body: JSON.stringify({ idToken }),
        });
        if (res?.sessionToken) setSessionToken(res.sessionToken);
        let syncedUser: UserProfile = res.user;
        const myGrant = await fetchMyRoleGrantFromFirestore().catch(() => null);
        if (
          myGrant &&
          syncedUser.tier !== 1 &&
          String(syncedUser.email || '').toLowerCase() !== PRIMARY_OWNER_EMAIL &&
          myGrant.tier >= 2 &&
          myGrant.tier <= 10 &&
          (syncedUser.tier === 0 || syncedUser.tier > myGrant.tier)
        ) {
          syncedUser = {
            ...syncedUser,
            tier: myGrant.tier,
            roleName: myGrant.roleName || syncedUser.roleName,
            customRoleId: myGrant.customRoleId || syncedUser.customRoleId,
            isTeacher: Boolean(myGrant.isTeacher ?? syncedUser.isTeacher),
            isVerified: Boolean(myGrant.isVerified ?? syncedUser.isVerified),
          };
        }
        setCleanUser(syncedUser);
        if (res?.permissions) setPermissions(res.permissions);
        syncUserProfileToFirestore(syncedUser, fbUser.email || syncedUser.email, myGrant).catch(() => {});
      } catch {
        // ignore silent restore error
      }
    });
    return () => unsub();
  }, []);

  // Live single-doc listener so Owner moderator promotions/suspensions apply instantly without logging out
  useEffect(() => {
    if (!user?.uid || !hasVerifiedFirebaseAuth()) return;
    if (auth.currentUser?.uid !== user.uid) return;
    let disposed = false;
    const unsub = subscribeMyUserDoc(user.uid, async (patch) => {
      if (disposed) return;
      const roleChanged =
        (typeof patch.tier === 'number' && patch.tier !== user.tier) ||
        (patch.customRoleId !== undefined && patch.customRoleId !== user.customRoleId) ||
        (typeof patch.isSuspended === 'boolean' && patch.isSuspended !== user.isSuspended) ||
        (typeof patch.isTeacher === 'boolean' && patch.isTeacher !== user.isTeacher);
      setCleanUser({ ...user, ...patch });
      if (roleChanged && auth.currentUser) {
        try {
          const freshIdToken = await auth.currentUser.getIdToken(true);
          const refreshed = await apiFetch<any>('/api/platform/auth/firebase-sync', {
            method: 'POST',
            body: JSON.stringify({ idToken: freshIdToken }),
          });
          if (!disposed && refreshed?.user) {
            if (refreshed.sessionToken) setSessionToken(refreshed.sessionToken);
            setCleanUser(refreshed.user);
            setPermissions(refreshed.permissions || DEFAULT_PERMISSIONS);
          }
        } catch {
          // ignore live token refresh error
        }
      }
    });
    return () => {
      disposed = true;
      unsub();
    };
  }, [user?.uid, user?.tier, user?.customRoleId, user?.isSuspended, user?.isTeacher]);

  // Background cold-server rehydration for Staff/Owner (courses, subjects, files, assignments, exams, attempts, posts, support, cloud config)
  useEffect(() => {
    if (!user || user.isSuspended) return;
    const isStaffMember = user.tier >= 1 && user.tier <= 10;
    const canHydrateEdu =
      user.tier === 1 ||
      permissions.canManageCourses ||
      permissions.canManageExams ||
      permissions.canEditFiles ||
      isStaffMember;
    if (!canHydrateEdu) return;
    const timer = window.setTimeout(async () => {
      try {
        const [cachedEdu, cachedExams, cachedFiles, cachedAssigns, cachedCommunity, cachedSupport] = await Promise.all([
          readFullEduSnapshot(),
          readFullExamsSnapshot(),
          readFullFilesSnapshot(),
          readFullAssignmentsSnapshot(),
          readFullCommunitySnapshot(),
          Promise.resolve(readSupportSnapshot()),
        ]);
        const [
          cloudCourses,
          cloudExams,
          cloudAttempts,
          cloudFiles,
          cloudAssigns,
          cloudSubs,
          cloudPosts,
          cloudSupport,
          cloudCfg,
        ] = hasVerifiedFirebaseAuth()
          ? await Promise.all([
              fetchCoursesFromFirestore(isStaffMember).catch(() => []),
              fetchExamsFromFirestore(isStaffMember).catch(() => []),
              fetchExamAttemptsFromFirestore(isStaffMember).catch(() => []),
              fetchFilesFromFirestore(isStaffMember).catch(() => []),
              fetchAssignmentsFromFirestore().catch(() => []),
              fetchSubmissionsFromFirestore(isStaffMember).catch(() => []),
              fetchPostsFromFirestore(isStaffMember).catch(() => []),
              fetchSupportThreadsFromFirestore(isStaffMember).catch(() => []),
              fetchPlatformConfigFromFirestore().catch(() => null),
            ])
          : [[], [], [], [], [], [], [], [], null];

        const mergedSubjects = cloudCfg?.subjects?.length ? cloudCfg.subjects : cachedEdu.subjects;
        const mergeById = (lists: any[][]) => {
          const map = new Map<string, any>();
          for (const list of lists) {
            for (const item of list || []) {
              const key = item?.id || item?.uid;
              if (!key) continue;
              const prev = map.get(key);
              const prevTime = prev ? new Date(prev.updatedAt || prev.createdAt || 0).getTime() : -1;
              const nextTime = new Date(item.updatedAt || item.createdAt || 0).getTime();
              if (!prev || nextTime >= prevTime) map.set(key, item);
            }
          }
          return Array.from(map.values());
        };

        const mergeCoursesSafe = (lists: any[][]) => {
          const map = new Map<string, any>();
          for (const list of lists) {
            for (const item of list || []) {
              const key = item?.id;
              if (!key) continue;
              const prev = map.get(key);
              map.set(key, prev ? mergeCourseRecord(prev, item) : item);
            }
          }
          return Array.from(map.values());
        };

        const mergedCourses = mergeCoursesSafe([cachedEdu.courses, cloudCourses]);
        const mergedExams = mergeById([cachedExams.exams, cloudExams]);
        const mergedAttempts = mergeById([cachedExams.attempts, cloudAttempts]);
        const mergedFiles = mergeById([cachedFiles.files, cloudFiles]);
        const mergedAssignments = mergeById([cachedAssigns.assignments, cloudAssigns]);
        const mergedSubmissions = mergeById([cachedAssigns.submissions, cloudSubs]);
        const mergedPosts = mergeById([cachedCommunity.posts, cloudPosts]);
        const mergedSupport = mergeById([cachedSupport.threads, cloudSupport]);

        if (
          mergedSubjects.length > 0 ||
          mergedCourses.length > 0 ||
          mergedExams.length > 0 ||
          mergedAttempts.length > 0 ||
          mergedFiles.length > 0 ||
          mergedAssignments.length > 0 ||
          mergedPosts.length > 0 ||
          mergedSupport.length > 0 ||
          isFirebasePrimaryOwner()
        ) {
          await apiFetch('/api/platform/admin/bootstrap-sync', {
            method: 'POST',
            body: JSON.stringify({
              subjects: mergedSubjects,
              courses: mergedCourses,
              exams: mergedExams,
              examAttempts: mergedAttempts,
              files: mergedFiles,
              folders: cachedFiles.folders,
              assignments: mergedAssignments,
              submissions: mergedSubmissions,
              posts: mergedPosts,
              supportThreads: mergedSupport,
              platformConfig: cloudCfg?.config,
            }),
          }).catch(() => {});
        }

        if (isStaffMember && hasVerifiedFirebaseAuth()) {
          if (!cloudCfg?.subjects?.length && cachedEdu.subjects.length > 0) {
            syncSubjectsToFirestore(cachedEdu.subjects, user.uid).catch(() => {});
          }
          const cloudCourseIds = new Set(cloudCourses.map((c: any) => c.id));
          for (const c of cachedEdu.courses.filter((c: any) => c?.id && !cloudCourseIds.has(c.id)).slice(0, 10)) {
            syncCourseToFirestore(c).catch(() => {});
          }
          const cloudExamIds = new Set(cloudExams.map((ex: any) => ex.id));
          for (const ex of cachedExams.exams.filter((ex: any) => ex?.id && !cloudExamIds.has(ex.id)).slice(0, 10)) {
            syncExamToFirestore(ex).catch(() => {});
          }
          const cloudFileIds = new Set(cloudFiles.map((f: any) => f.id));
          for (const f of cachedFiles.files.filter((f: any) => f?.id && !cloudFileIds.has(f.id)).slice(0, 10)) {
            syncFileToFirestore(f).catch(() => {});
          }
        }
      } catch {
        // silent background rehydration
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [user?.uid, user?.tier, permissions.canManageCourses, permissions.canManageExams, permissions.canEditFiles]);

  // Live notifications & banners synchronization
  const loadBannersAndNotifications = () => {
    if (!user?.uid) {
      setUnreadNotifications(0);
      setBanners([]);
      return;
    }
    const staffUser = !user.isSuspended && user.tier >= 1 && user.tier <= 10;
    Promise.all([
      apiFetch<any>('/api/platform/community/overview').catch(() => ({ notifications: [] })),
      hasVerifiedFirebaseAuth() ? fetchNotificationsFromFirestore(user.uid).catch(() => []) : Promise.resolve([]),
    ])
      .then(([res, fsNotifs]) => {
        const map = new Map<string, any>();
        for (const n of [...fsNotifs, ...(res.notifications || [])]) {
          if (n?.id) map.set(n.id, n);
        }
        const count = Array.from(map.values()).filter((n: any) => !n.isRead).length;
        setUnreadNotifications(count);
      })
      .catch(() => {});

    Promise.all([
      apiFetch<{ banners?: PlatformBanner[] }>('/api/platform/banners').catch(() => ({ banners: [] })),
      hasVerifiedFirebaseAuth() ? fetchBannersFromFirestore(staffUser).catch(() => []) : Promise.resolve([]),
    ])
      .then(([res, fsBanners]) => {
        const map = new Map<string, PlatformBanner>();
        for (const b of [...(res?.banners || []), ...(fsBanners || [])]) {
          if (b?.id) map.set(b.id, b);
        }
        setBanners(Array.from(map.values()));
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (!user?.uid) {
      setUnreadNotifications(0);
      setBanners([]);
      return;
    }
    loadBannersAndNotifications();
    if (!hasVerifiedFirebaseAuth()) return;
    const staffUser = !user.isSuspended && user.tier >= 1 && user.tier <= 10;
    const unsubNotifs = subscribeNotificationsFromFirestore(user.uid, (fsNotifs) => {
      apiFetch<any>('/api/platform/community/overview')
        .then((res) => {
          const map = new Map<string, any>();
          for (const n of [...fsNotifs, ...(res?.notifications || [])]) {
            if (n?.id) map.set(n.id, n);
          }
          setUnreadNotifications(Array.from(map.values()).filter((n: any) => !n.isRead).length);
        })
        .catch(() => {
          setUnreadNotifications(fsNotifs.filter((n) => !n.isRead).length);
        });
    });
    const unsubBanners = subscribeBannersFromFirestore(staffUser, (fsBanners) => {
      setBanners((prev) => {
        const map = new Map<string, PlatformBanner>();
        for (const b of prev) if (b?.id) map.set(b.id, b);
        for (const b of fsBanners) if (b?.id) map.set(b.id, b);
        return Array.from(map.values());
      });
    });
    return () => {
      unsubNotifs();
      unsubBanners();
    };
  }, [user?.uid, user?.tier, user?.isSuspended]);

  const orderedSections = useMemo(() => {
    const list = [...(platformConfig.sections || DEFAULT_CONFIG.sections)]
      .filter((s) => s.enabled)
      .sort((a, b) => a.order - b.order);
    return list.length > 0 ? list : DEFAULT_CONFIG.sections;
  }, [platformConfig.sections]);

  useEffect(() => {
    if (!orderedSections.some((s) => s.key === activeSection) && orderedSections[0]) {
      setActiveSection(orderedSections[0].key as MainSectionKey);
    }
  }, [orderedSections, activeSection]);

  const handleOpenAi = (mode: AiModalMode, contextText = '') => {
    setAiMode(mode);
    setAiContext(contextText);
    setAiOpen(true);
    setMobileDrawerOpen(false);
  };

  const handleOpenSupport = () => {
    setSupportOpen(true);
    setMobileDrawerOpen(false);
  };

  const handleOpenDigitalCity = (identifier?: string) => {
    setMobileDrawerOpen(false);
    if (!identifier && !user) {
      setAuthOpen(true);
      return;
    }
    setCityTargetId(identifier || user?.aiId || user?.uid || '');
    setCityOpen(true);
  };

  const handleShareToCommunity = (text: string) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setCommunityTab('posts');
    setCommunityOpen(true);
    apiFetch('/api/platform/community/posts', {
      method: 'POST',
      body: JSON.stringify({ content: text }),
    }).catch(() => {});
  };

  const handleLogout = () => {
    setSessionToken('');
    setUser(null);
    setPermissions(DEFAULT_PERMISSIONS);
    setMobileDrawerOpen(false);
    setUserMenuOpen(false);
    apiFetch('/api/platform/auth/logout', { method: 'POST' }).catch(() => {});
    signOutFirebase().catch(() => {});
  };

  const isStaff = Boolean(user && !user.isSuspended && user.tier >= 1 && user.tier <= 10);
  const isPrivilegedAdmin = isStaff;
  const isMaintenanceBlocked = Boolean(platformConfig.maintenanceMode && user?.tier !== 1);

  const sectionShellClass: Record<MainSectionKey, string> = darkMode
    ? {
        quran: 'bg-[#042419] text-[#FAF6EC]',
        education: 'bg-[var(--manara-surface-dark)] text-slate-100',
        games: 'bg-[var(--manara-surface-dark)] text-slate-100',
        files: 'bg-[var(--manara-surface-dark)] text-slate-100',
      }
    : {
        quran: 'bg-[#F7F3E9] text-[#0B2E1E]',
        education: 'bg-[var(--manara-surface-light)] text-[#0B1F3A]',
        games: 'bg-[var(--manara-surface-light)] text-[#0B1F3A]',
        files: 'bg-[var(--manara-surface-light)] text-[#0B1F3A]',
      };

  const sectionHeaderAccent: Record<MainSectionKey, string> = darkMode
    ? {
        quran: 'border-[#D4AF37]/20 bg-[#052B1E]/95 text-[#FAF6EC]',
        education: 'border-slate-800/90 bg-[#0A172D]/95 text-slate-100',
        games: 'border-slate-800/90 bg-[#0A172D]/95 text-slate-100',
        files: 'border-slate-800/90 bg-[#0A172D]/95 text-slate-100',
      }
    : {
        quran: 'border-[#D4AF37]/25 bg-white/95 text-[#0B2E1E]',
        education: 'border-slate-200/80 bg-white/95 text-[#0B1F3A]',
        games: 'border-slate-200/80 bg-white/95 text-[#0B1F3A]',
        files: 'border-slate-200/80 bg-white/95 text-[#0B1F3A]',
      };

  const sidebarSurfaceAccent: Record<MainSectionKey, string> = {
    quran: 'border-[#D4AF37]/15 bg-[#052218] text-slate-100',
    education: 'border-white/10 bg-[var(--manara-sidebar)] text-slate-100',
    games: 'border-white/10 bg-[var(--manara-sidebar)] text-slate-100',
    files: 'border-white/10 bg-[var(--manara-sidebar)] text-slate-100',
  };

  const isLightEdu = !darkMode;

  const iconForSection = (key: string) => {
    if (key === 'quran') return BookOpen;
    if (key === 'education') return GraduationCap;
    if (key === 'games') return Gamepad2;
    return FileText;
  };

  const activeSectionMeta = orderedSections.find((s) => s.key === activeSection) || orderedSections[0];

  const navigateQuickHub = (
    navKey:
      | 'dashboard'
      | 'courses'
      | 'exams'
      | 'assignments'
      | 'certificates'
      | 'favorites'
      | 'quran'
      | 'games'
      | 'files'
  ) => {
    setActiveNavKey(navKey);
    setMobileDrawerOpen(false);
    const nonce = Date.now();
    startTransition(() => {
      if (navKey === 'dashboard') {
        setActiveSection('education');
        setEduQuickAction({ target: 'tab_dashboard', nonce });
      } else if (navKey === 'courses') {
        setActiveSection('education');
        setEduQuickAction({ target: 'tab_courses', nonce });
      } else if (navKey === 'assignments') {
        setActiveSection('education');
        setEduQuickAction({ target: 'tab_assignments', nonce });
      } else if (navKey === 'certificates') {
        setActiveSection('education');
        setEduQuickAction({ target: 'tab_academy', nonce });
      } else if (navKey === 'exams') {
        setActiveSection('files');
        setFilesQuickAction({ target: 'tab_exams', nonce });
      } else if (navKey === 'favorites') {
        setActiveSection('files');
        setFilesQuickAction({ target: 'tab_favorites', nonce });
      } else if (navKey === 'files') {
        setActiveSection('files');
        setFilesQuickAction({ target: 'tab_files', nonce });
      } else if (navKey === 'quran') {
        setActiveSection('quran');
      } else if (navKey === 'games') {
        setActiveSection('games');
      }
    });
  };

  const launchPublishAction = (kind: 'course' | 'file' | 'exam' | 'admin') => {
    setPublishMenuOpen(false);
    setMobileDrawerOpen(false);
    startTransition(() => {
      if (kind === 'course') {
        setActiveSection('education');
        setActiveNavKey('courses');
        setEduQuickAction({ target: 'create_course', nonce: Date.now() });
      } else if (kind === 'file') {
        setActiveSection('files');
        setActiveNavKey('files');
        setFilesQuickAction({ target: 'files_upload', nonce: Date.now() });
      } else if (kind === 'exam') {
        setActiveSection('files');
        setActiveNavKey('exams');
        setFilesQuickAction({ target: 'exam_builder', nonce: Date.now() });
      } else {
        setAdminOpen(true);
      }
    });
  };

  const renderSidebarBody = (compact: boolean) => {
    const mutedText = 'text-slate-400';
    const borderCol = 'border-white/10';
    const hoverItem = 'text-slate-300 hover:bg-white/8 hover:text-white';
    const userPoints = Number(user?.points || 0);
    const rankLabel =
      userPoints >= 1000
        ? 'متفوق ذهبي'
        : userPoints >= 350
          ? 'ممتاز'
          : userPoints >= 100
            ? 'متقدم'
            : 'طالب نشط';
    const rankProgress = Math.min(100, Math.max(18, (userPoints % 500) / 5 || 65));

    return (
      <div className="flex h-full flex-col justify-between overflow-hidden text-slate-100">
        {/* Top Masthead & Quick Publish */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          <div
            className={`flex items-center ${
              compact ? 'justify-center px-2' : 'justify-between px-4'
            } h-16 border-b ${borderCol}`}
          >
            {!compact && (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white shadow-md shadow-blue-600/30">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="truncate text-sm font-extrabold text-white tracking-tight">
                    {platformConfig.theme.platformName}
                  </div>
                  <div className="truncate text-[10px] font-medium text-sky-300/80">
                    Manara Academy
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden lg:flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 text-slate-300 hover:bg-white/10 hover:text-white transition"
              title={compact ? 'توسيع القائمة الجانبية' : 'تصغير القائمة الجانبية'}
            >
              {compact ? <PanelRightOpen className="h-4 w-4" /> : <PanelRightClose className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              className="lg:hidden flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 text-white"
              aria-label="إغلاق القائمة"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Staff Publishing Studio Launcher */}
          {isStaff && (
            <div className={`p-3 border-b ${borderCol}`}>
              <button
                type="button"
                onClick={() => {
                  if (compact) {
                    launchPublishAction(activeSection === 'files' ? 'file' : 'course');
                  } else {
                    setPublishMenuOpen((v) => !v);
                  }
                }}
                title="نشر محتوى جديد (كورسات، فيديوهات، ملفات، امتحانات)"
                className={`w-full flex items-center ${
                  compact ? 'justify-center p-2.5' : 'justify-between px-3.5 py-2.5'
                } rounded-xl bg-gradient-to-l from-[#2563EB] to-[#1D4ED8] hover:from-[#3B82F6] hover:to-[#2563EB] text-white text-xs font-extrabold shadow-md shadow-blue-600/20 transition whitespace-nowrap`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Plus className="h-4 w-4 shrink-0" />
                  {!compact && <span className="truncate">نشر محتوى جديد</span>}
                </span>
                {!compact && (
                  <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${publishMenuOpen ? 'rotate-180' : ''}`} />
                )}
              </button>

              {!compact && publishMenuOpen && (
                <div className="mt-2 rounded-xl border border-white/10 bg-white/5 p-1.5 space-y-1 text-xs">
                  <button
                    type="button"
                    onClick={() => launchPublishAction('course')}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg font-bold text-right transition ${hoverItem}`}
                  >
                    <GraduationCap className="h-4 w-4 text-sky-400 shrink-0" />
                    <span className="truncate">إنشاء كورس أو درس مرئي</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => launchPublishAction('file')}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg font-bold text-right transition ${hoverItem}`}
                  >
                    <Upload className="h-4 w-4 text-amber-400 shrink-0" />
                    <span className="truncate">رفع فيديو أو ملف أو صور</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => launchPublishAction('exam')}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg font-bold text-right transition ${hoverItem}`}
                  >
                    <FilePlus2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span className="truncate">بناء اختبار وتدريب</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Group 1: Core Academic Navigation matching Reference Mockup */}
          <div className="px-3 py-4 space-y-1">
            {[
              { id: 'dashboard', label: 'الرئيسية', icon: Home, show: true },
              { id: 'courses', label: 'الكورسات والمناهج', icon: BookOpen, show: orderedSections.some((s) => s.key === 'education') },
              { id: 'favorites', label: 'مكتبتي والملفات', icon: FolderOpen, show: orderedSections.some((s) => s.key === 'files') },
              { id: 'assignments', label: 'الواجبات والتكليفات', icon: FileText, show: orderedSections.some((s) => s.key === 'education') },
              { id: 'exams', label: 'الامتحانات', icon: ClipboardCheck, show: orderedSections.some((s) => s.key === 'files') },
              { id: 'certificates', label: 'الأكاديمية والتركيز', icon: Trophy, show: orderedSections.some((s) => s.key === 'education') },
              { id: 'quran', label: 'القرآن الكريم', icon: Award, show: orderedSections.some((s) => s.key === 'quran') },
              { id: 'games', label: 'الألعاب والمسابقات', icon: Gamepad2, show: orderedSections.some((s) => s.key === 'games') },
            ]
              .filter((item) => item.show)
              .map((item) => {
                const Icon = item.icon;
                const active = activeNavKey === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onPointerEnter={() => prefetchSectionChunk(item.id)}
                    onClick={() => navigateQuickHub(item.id as any)}
                    title={item.label}
                    className={`w-full flex items-center whitespace-nowrap ${
                      compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3.5 py-2.5 text-right'
                    } rounded-xl text-[13px] font-bold transition-colors ${
                      active
                        ? 'bg-manara-accent text-white shadow-md shadow-black/20'
                        : hoverItem
                    }`}
                  >
                    <Icon className="h-[17px] w-[17px] shrink-0" />
                    {!compact && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
          </div>

          {/* Group 2: Groups, AI & Community */}
          <div className={`px-3 py-3 border-t ${borderCol} space-y-1`}>
            {!compact && (
              <div className={`px-2.5 pb-1 text-[10px] font-bold tracking-wide ${mutedText}`}>
                التفاعل والدعم الذكي
              </div>
            )}

            <button
              type="button"
              onPointerEnter={() => loadCommunityModal().catch(() => {})}
              onClick={() => {
                setCommunityTab('chats');
                setCommunityRoomId('conv_public_study');
                setCommunityOpen(true);
                setMobileDrawerOpen(false);
              }}
              title="المجموعات الدراسية والدردشة"
              className={`w-full flex items-center whitespace-nowrap ${
                compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3.5 py-2.5 text-right'
              } rounded-xl text-[13px] font-bold transition ${hoverItem}`}
            >
              <Users className="h-[17px] w-[17px] shrink-0 text-sky-400" />
              {!compact && <span className="truncate">المجموعات الدراسية</span>}
            </button>

            {platformConfig.aiSettings.enabled && (
              <button
                type="button"
                onClick={() => handleOpenAi('central', '')}
                title="المساعد الذكي"
                className={`w-full flex items-center whitespace-nowrap ${
                  compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3.5 py-2.5 text-right'
                } rounded-xl text-[13px] font-bold text-sky-300 hover:bg-sky-500/12 transition`}
              >
                <Sparkles className="h-[17px] w-[17px] shrink-0" />
                {!compact && <span className="truncate">المساعد الذكي</span>}
              </button>
            )}

            <button
              type="button"
              onPointerEnter={() => loadTechnicalSupportModal().catch(() => {})}
              onClick={handleOpenSupport}
              title="الدعم الفني المباشر"
              className={`w-full flex items-center whitespace-nowrap ${
                compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3.5 py-2.5 text-right'
              } rounded-xl text-[13px] font-semibold transition ${hoverItem}`}
            >
              <Headphones className="h-[17px] w-[17px] shrink-0 text-emerald-400" />
              {!compact && <span className="truncate">الدعم المباشر</span>}
            </button>

            <button
              type="button"
              onClick={() => {
                setCommunityTab('posts');
                setCommunityOpen(true);
                setMobileDrawerOpen(false);
              }}
              title="ساحة المجتمع والمنشورات"
              className={`w-full flex items-center whitespace-nowrap ${
                compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3.5 py-2.5 text-right'
              } rounded-xl text-[13px] font-semibold transition ${hoverItem}`}
            >
              <MessageSquare className="h-[17px] w-[17px] shrink-0 text-violet-400" />
              {!compact && <span className="truncate">ساحة المجتمع</span>}
            </button>

            <button
              type="button"
              onClick={() => handleOpenDigitalCity(user?.aiId)}
              title="المدينة الرقمية وملفي"
              className={`w-full flex items-center whitespace-nowrap ${
                compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3.5 py-2.5 text-right'
              } rounded-xl text-[13px] font-semibold transition ${hoverItem}`}
            >
              <Compass className="h-[17px] w-[17px] shrink-0 text-amber-400" />
              {!compact && <span className="truncate">المدينة الرقمية</span>}
            </button>
          </div>

          {/* Group 3: Settings & Admin */}
          <div className={`px-3 py-3 border-t ${borderCol} space-y-1`}>
            {isPrivilegedAdmin && (
              <button
                type="button"
                onPointerEnter={() => loadOwnerAdminConsole().catch(() => {})}
                onClick={() => {
                  setAdminOpen(true);
                  setMobileDrawerOpen(false);
                }}
                title="لوحة التحكم والإدارة"
                className={`w-full flex items-center whitespace-nowrap ${
                  compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3.5 py-2.5 text-right'
                } rounded-xl text-[13px] font-bold text-amber-300 bg-amber-500/12 hover:bg-amber-500/20 transition`}
              >
                <Crown className="h-[17px] w-[17px] shrink-0 text-amber-400" />
                {!compact && <span className="truncate">لوحة التحكم</span>}
              </button>
            )}

            {(platformConfig.customPages.length > 0 || platformConfig.externalLinks.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setCustomPagesModalOpen(true);
                  setMobileDrawerOpen(false);
                }}
                title="صفحات وروابط إضافية"
                className={`w-full flex items-center whitespace-nowrap ${
                  compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3.5 py-2.5 text-right'
                } rounded-xl text-[13px] font-semibold transition ${hoverItem}`}
              >
                <Globe className="h-[17px] w-[17px] shrink-0" />
                {!compact && <span className="truncate">صفحات وروابط</span>}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setSettingsOpen(true);
                setMobileDrawerOpen(false);
              }}
              title="الإعدادات والمظهر"
              className={`w-full flex items-center whitespace-nowrap ${
                compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3.5 py-2.5 text-right'
              } rounded-xl text-[13px] font-semibold transition ${hoverItem}`}
            >
              <Settings className="h-[17px] w-[17px] shrink-0" />
              {!compact && <span className="truncate">الإعدادات</span>}
            </button>
          </div>
        </div>

        {/* Bottom Current Level & Member Card */}
        <div className={`p-3 border-t ${borderCol} shrink-0`}>
          {user ? (
            <div className="space-y-1.5">
              {!compact ? (
                <button
                  type="button"
                  onClick={() => handleOpenDigitalCity(user.aiId)}
                  className="w-full rounded-2xl bg-[#0E203E] hover:bg-[#13294E] p-3.5 text-right transition-colors border border-white/[0.08] space-y-2.5"
                  title="ملفي الشخصي وإحصائيات المستوى"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                        <Crown className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                        <span>مستواك الحالي</span>
                      </div>
                      <div className="text-sm font-extrabold text-white mt-0.5 truncate">{rankLabel}</div>
                    </div>
                    <Star className="h-5 w-5 text-amber-400 fill-amber-400 shrink-0" />
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-l from-[#3B82F6] to-[#60A5FA] transition-all duration-300"
                      style={{ width: `${rankProgress}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-300/90 tabular-nums">
                    <span className="truncate">{user.points || 0} نقطة</span>
                    <span className="font-code-ltr text-[10px] text-slate-400">{user.aiId}</span>
                  </div>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleOpenDigitalCity(user.aiId)}
                  className="w-full flex justify-center p-2.5 rounded-xl bg-[#0E203E] hover:bg-[#13294E] border border-white/[0.08] transition-colors"
                  title={`${user.displayName} · ${rankLabel}`}
                >
                  <Crown className="h-4 w-4 text-amber-400" />
                </button>
              )}

              <button
                type="button"
                onClick={handleLogout}
                title="تسجيل الخروج"
                className="w-full flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                {!compact && <span>تسجيل الخروج</span>}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAuthOpen(true);
                setMobileDrawerOpen(false);
              }}
              title="تسجيل الدخول"
              className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] hover:bg-blue-600 px-3 py-2.5 text-xs font-extrabold text-white transition"
            >
              <LogIn className="h-4 w-4 shrink-0" />
              {!compact && <span>تسجيل الدخول</span>}
            </button>
          )}
        </div>
      </div>
    );
  };

  if (!authChecked || !introDismissed) {
    return (
      <ErrorBoundary>
        <Suspense
          fallback={
            <div className="flex min-h-screen flex-col items-center justify-center bg-[#040C1E] text-white">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-sky-400 border-t-transparent" />
            </div>
          }
        >
          <Manara3DIntro
            platformName={platformConfig.theme.platformName}
            ready={authChecked}
            initialTheme={accentTheme}
            onThemeChange={(t) => setAccentTheme(t)}
            onEnter={() => {
              try {
                sessionStorage.setItem('manara_3d_intro_seen', '1');
              } catch {
                // ignore storage errors
              }
              setIntroDismissed(true);
            }}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (!user) {
    return (
      <ErrorBoundary>
        <BacAuthLandingGate
          platformName={platformConfig.theme.platformName}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onAuthenticated={(u, perms) => {
            setCleanUser(u);
            setPermissions(perms);
          }}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className={`min-h-screen flex ${sectionShellClass[activeSection]}`}>
        {/* Persistent Collapsible Desktop Sidebar (Right-anchored RTL) */}
        <aside
          aria-label="الشريط الجانبي للمنصة"
          className={`hidden lg:flex shrink-0 flex-col sticky top-0 h-screen border-l transition-[width] duration-150 z-30 ${
            sidebarCollapsed ? 'w-[76px]' : 'w-64'
          } ${sidebarSurfaceAccent[activeSection]}`}
        >
          {renderSidebarBody(sidebarCollapsed)}
        </aside>

        {/* Mobile Slide-Over Sidebar Drawer */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/65"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <aside
              aria-label="قائمة التنقل الجانبية"
              className={`relative z-10 w-64 max-w-[85vw] h-full border-l shadow-2xl ${sidebarSurfaceAccent[activeSection]}`}
            >
              {renderSidebarBody(false)}
            </aside>
          </div>
        )}

        {/* Main Workspace Area (Topbar + Active Section) */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Offline indicator banner */}
          {!isOnline && (
            <div className="flex items-center justify-center gap-2 bg-rose-700 px-4 py-1.5 text-xs font-semibold text-white">
              <WifiOff className="h-3.5 w-3.5" />
              <span>أنت غير متصل بالإنترنت حالياً — يرجى التحقق من اتصال الشبكة.</span>
            </div>
          )}

          {/* Clean Reference-Matched Top Header Bar (solid surface for zero GPU blur lag) */}
          <header className={`sticky top-0 z-30 h-[72px] border-b transition-colors ${sectionHeaderAccent[activeSection]}`}>
            <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6 lg:px-8">
              {/* Right Zone (Start in RTL): Mobile Menu + Wide Pill Search Bar */}
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  className={`lg:hidden flex h-10 w-10 items-center justify-center rounded-full transition shrink-0 ${
                    isLightEdu ? 'text-slate-700 hover:bg-slate-100' : 'text-slate-200 hover:bg-white/10'
                  }`}
                  aria-label="فتح القائمة الجانبية"
                >
                  <Menu className="h-5 w-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className={`hidden sm:flex items-center gap-3 w-full max-w-lg h-11 rounded-full px-5 text-sm transition-colors ${
                    isLightEdu
                      ? 'bg-[#F0F4F9] text-slate-500 hover:bg-[#E6EDF5] hover:text-slate-700'
                      : 'bg-white/[0.07] text-slate-300 hover:bg-white/[0.11] hover:text-white'
                  }`}
                  title="البحث الشامل (Ctrl+K)"
                >
                  <Search className="h-4 w-4 shrink-0 opacity-70" />
                  <span className="truncate font-medium">ابحث عن كورس أو درس...</span>
                </button>

                <span className="sm:hidden truncate text-sm font-extrabold">
                  {activeSectionMeta?.title || platformConfig.theme.platformName}
                </span>
              </div>

              {/* Left Zone (End in RTL): Utility Circles + Refined Account Dropdown */}
              <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className={`sm:hidden flex h-10 w-10 items-center justify-center rounded-full transition shrink-0 ${
                    isLightEdu ? 'bg-[#F0F4F9] text-slate-700 hover:bg-slate-200/80' : 'bg-white/8 text-slate-200 hover:bg-white/12'
                  }`}
                  title="البحث الشامل"
                  aria-label="البحث الشامل"
                >
                  <Search className="h-[18px] w-[18px]" />
                </button>

                {platformConfig.aiSettings.enabled && (
                  <button
                    type="button"
                    onClick={() => handleOpenAi('central', '')}
                    className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors shrink-0 ${
                      isLightEdu
                        ? 'bg-[#EAF2FF] text-[#2563EB] hover:bg-[#DCE9FF]'
                        : 'bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                    }`}
                    title="المساعد الذكي"
                    aria-label="المساعد الذكي"
                  >
                    <Bot className="h-5 w-5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setNotificationsOpen(true)}
                  className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors shrink-0 ${
                    isLightEdu
                      ? 'bg-[#F4F7FB] text-slate-700 hover:bg-[#E7EEF7]'
                      : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.12]'
                  }`}
                  title="الإشعارات والتنبيهات"
                  aria-label="الإشعارات والتنبيهات"
                >
                  <Bell className="h-[19px] w-[19px]" />
                  {unreadNotifications > 0 && (
                    <span className="tabular-nums absolute -top-0.5 -left-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white shadow-sm ring-2 ring-white dark:ring-[#0A172D]">
                      {unreadNotifications > 99 ? '99+' : unreadNotifications}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setDarkMode((d) => !d)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors shrink-0 ${
                    isLightEdu
                      ? 'bg-[#F4F7FB] text-slate-600 hover:bg-[#E7EEF7] hover:text-slate-900'
                      : 'bg-white/[0.06] text-amber-300 hover:bg-white/[0.12]'
                  }`}
                  title={darkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
                  aria-label={darkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
                >
                  {darkMode ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
                </button>

                <div className={`hidden sm:block h-7 w-px mx-1 ${isLightEdu ? 'bg-slate-200/90' : 'bg-white/10'}`} />

                {user ? (
                  <div ref={userMenuRef} className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setUserMenuOpen((v) => !v)}
                      aria-expanded={userMenuOpen}
                      aria-haspopup="menu"
                      className={`flex items-center gap-2.5 rounded-full py-1 pl-2.5 pr-1 transition-colors ${
                        userMenuOpen
                          ? isLightEdu
                            ? 'bg-slate-100'
                            : 'bg-white/10'
                          : isLightEdu
                            ? 'hover:bg-slate-100/90'
                            : 'hover:bg-white/[0.07]'
                      }`}
                    >
                      {sanitizeMediaSrc(user.avatarUrl) ? (
                        <img
                          src={sanitizeMediaSrc(user.avatarUrl)}
                          alt={user.displayName}
                          referrerPolicy="no-referrer"
                          className="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-slate-200/80 dark:ring-white/15"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2563EB] to-[#1E40AF] text-sm font-extrabold text-white shadow-sm">
                          {Array.from(user.displayName || 'م')[0] || 'م'}
                        </div>
                      )}
                      <div className="hidden sm:block text-right leading-tight max-w-[140px]">
                        <div dir="auto" className="truncate text-[13px] font-extrabold bidi-safe">
                          {user.displayName}
                        </div>
                        <div className={`truncate text-[11px] font-medium mt-0.5 ${isLightEdu ? 'text-slate-500' : 'text-slate-400'}`}>
                          {user.roleName || 'طالب متميز'}
                        </div>
                      </div>
                      <ChevronDown
                        className={`hidden sm:block h-4 w-4 shrink-0 opacity-60 transition-transform duration-150 ${
                          userMenuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {userMenuOpen && (
                      <div
                        role="menu"
                        className={`absolute left-0 top-full mt-2.5 w-72 overflow-hidden rounded-2xl border shadow-xl shadow-slate-900/12 dark:shadow-black/40 z-50 ${
                          isLightEdu
                            ? 'border-slate-200/90 bg-white text-[#0B1F3A]'
                            : 'border-slate-700/80 bg-[#0D1B34] text-slate-100'
                        }`}
                      >
                        {/* Account Identity Summary */}
                        <div className={`p-4 border-b ${isLightEdu ? 'border-slate-100 bg-[#F8FAFC]' : 'border-white/8 bg-[#091529]'}`}>
                          <div className="flex items-center gap-3">
                            {sanitizeMediaSrc(user.avatarUrl) ? (
                              <img
                                src={sanitizeMediaSrc(user.avatarUrl)}
                                alt={user.displayName}
                                referrerPolicy="no-referrer"
                                className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-[#2563EB]/25"
                              />
                            ) : (
                              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2563EB] to-[#1E40AF] text-base font-extrabold text-white">
                                {Array.from(user.displayName || 'م')[0] || 'م'}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div dir="auto" className="truncate text-sm font-extrabold bidi-safe">
                                {user.displayName}
                              </div>
                              <div className={`truncate text-xs mt-0.5 ${isLightEdu ? 'text-slate-500' : 'text-slate-400'}`}>
                                {user.roleName || 'طالب متميز'}
                                {user.bacTrack ? ` · ${user.bacTrack}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2 text-[11px]">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(user.aiId).catch(() => {});
                                setAiIdCopied(true);
                                setTimeout(() => setAiIdCopied(false), 1800);
                              }}
                              className={`inline-flex items-center gap-1.5 font-code-ltr transition ${
                                isLightEdu ? 'text-slate-600 hover:text-[#2563EB]' : 'text-slate-300 hover:text-sky-300'
                              }`}
                              title="نسخ المعرف الدائم"
                            >
                              {aiIdCopied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                              <span>{aiIdCopied ? 'تم النسخ' : user.aiId}</span>
                            </button>
                            <span className="tabular-nums font-bold text-[#2563EB] dark:text-sky-400">
                              {user.points || 0} نقطة
                            </span>
                          </div>
                        </div>

                        {/* Quick Account Actions */}
                        <div className="p-1.5 space-y-0.5 text-[13px]">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setUserMenuOpen(false);
                              handleOpenDigitalCity(user.aiId);
                            }}
                            className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 font-semibold text-right transition-colors ${
                              isLightEdu ? 'hover:bg-slate-100' : 'hover:bg-white/[0.07]'
                            }`}
                          >
                            <User className="h-4 w-4 text-[#2563EB] dark:text-sky-400 shrink-0" />
                            <span>ملفي الشخصي والمدينة الرقمية</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setUserMenuOpen(false);
                              setSettingsOpen(true);
                            }}
                            className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 font-semibold text-right transition-colors ${
                              isLightEdu ? 'hover:bg-slate-100' : 'hover:bg-white/[0.07]'
                            }`}
                          >
                            <Settings className="h-4 w-4 text-slate-500 dark:text-slate-400 shrink-0" />
                            <span>إعدادات الحساب والخصوصية</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setUserMenuOpen(false);
                              setIntroDismissed(false);
                            }}
                            className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 font-semibold text-right transition-colors ${
                              isLightEdu ? 'hover:bg-slate-100' : 'hover:bg-white/[0.07]'
                            }`}
                          >
                            <Compass className="h-4 w-4 text-sky-500 shrink-0" />
                            <span>استعراض الواجهة ثلاثية الأبعاد (3D)</span>
                          </button>

                          {/* Quick Platform Theme Swatches */}
                          <div className="flex items-center justify-between px-3 py-2">
                            <span className={`text-xs font-semibold ${isLightEdu ? 'text-slate-500' : 'text-slate-400'}`}>
                              لون المنصة
                            </span>
                            <div className="flex items-center gap-1.5">
                              {([
                                { id: 'royal', label: 'كحلي ملكي', color: '#2563EB' },
                                { id: 'emerald', label: 'زمردي', color: '#059669' },
                                { id: 'gold', label: 'ذهبي', color: '#D4AF37' },
                                { id: 'violet', label: 'كوني', color: '#7C3AED' },
                              ] as const).map((th) => (
                                <button
                                  key={th.id}
                                  type="button"
                                  title={th.label}
                                  aria-label={th.label}
                                  onClick={() => setAccentTheme(th.id)}
                                  className={`h-5 w-5 rounded-full transition-transform ${
                                    accentTheme === th.id
                                      ? 'scale-115 ring-2 ring-offset-2 ring-slate-400 dark:ring-white dark:ring-offset-[#0D1B34]'
                                      : 'opacity-75 hover:opacity-100'
                                  }`}
                                  style={{ backgroundColor: th.color }}
                                />
                              ))}
                            </div>
                          </div>

                          {isPrivilegedAdmin && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setUserMenuOpen(false);
                                setAdminOpen(true);
                              }}
                              className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 font-semibold text-right transition-colors ${
                                isLightEdu ? 'text-amber-800 hover:bg-amber-50' : 'text-amber-300 hover:bg-amber-500/10'
                              }`}
                            >
                              <Crown className="h-4 w-4 text-amber-500 shrink-0" />
                              <span>لوحة التحكم والإدارة</span>
                            </button>
                          )}
                        </div>

                        <div className={`p-1.5 border-t ${isLightEdu ? 'border-slate-100' : 'border-white/8'}`}>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setUserMenuOpen(false);
                              handleLogout();
                            }}
                            className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-semibold text-right transition-colors ${
                              isLightEdu ? 'text-rose-600 hover:bg-rose-50' : 'text-rose-300 hover:bg-rose-500/12'
                            }`}
                          >
                            <LogOut className="h-4 w-4 shrink-0" />
                            <span>تسجيل الخروج</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAuthOpen(true)}
                    className="flex items-center gap-1.5 rounded-full bg-[#2563EB] hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white shrink-0 transition"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    <span>دخول</span>
                  </button>
                )}
              </div>
            </div>
          </header>

          {/* Interactive Banners Bar */}
          <PlatformBannerBar
            banners={banners}
            activeSection={activeSection}
            user={user}
            onNavigateTarget={(target) => {
              if (target === 'support') {
                setSupportOpen(true);
              } else if (target === 'community') {
                setCommunityTab('posts');
                setCommunityOpen(true);
              } else {
                navigateQuickHub(target === 'education' ? 'courses' : target);
              }
            }}
          />

          {/* Legacy Announcement Strip fallback when no active custom banner is displayed */}
          {banners.filter((b) => b.isActive !== false).length === 0 && platformConfig.announcements.length > 0 && (
            <div className="border-b border-amber-500/20 bg-amber-500/8 px-4 py-1.5 text-center text-xs font-medium">
              <span className="font-extrabold text-amber-600 dark:text-amber-400">إعلان: </span>
              <span dir="auto" className="bidi-safe">{platformConfig.announcements[0].title} — {platformConfig.announcements[0].body}</span>
            </div>
          )}

          {/* Maintenance Mode Banner for OWNER */}
          {platformConfig.maintenanceMode && user?.tier === 1 && (
            <div className="bg-rose-900/80 border-b border-rose-500/40 px-4 py-1.5 text-center text-xs font-bold text-rose-100">
              تنبيه المالك: وضع الصيانة مفعّل حالياً (المستخدمون العاديون يرون شاشة الصيانة وأنت تدخل بصلاحياتك الكاملة).
            </div>
          )}

          {isMaintenanceBlocked ? (
            <main className="flex flex-1 flex-col items-center justify-center p-6 text-center">
              <div className="max-w-md rounded-3xl border border-amber-500/30 bg-slate-900/90 p-8 text-white shadow-2xl space-y-4">
                <ShieldAlert className="mx-auto h-12 w-12 text-amber-400" />
                <h2 className="text-xl font-bold">المنصة في وضع الصيانة والتحديث</h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  تقوم الإدارة بتحديثات تقنية لتحسين الأداء. يرجى المحاولة بعد قليل، أو تسجيل الدخول بحساب المالك للمتابعة.
                </p>
                {!user && (
                  <button
                    onClick={() => setAuthOpen(true)}
                    className="rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-bold text-slate-950"
                  >
                    دخول الإدارة
                  </button>
                )}
              </div>
            </main>
          ) : (
            <main className="w-full flex-1">
              <div key={activeSection} className="animate-section-enter">
                <Suspense fallback={<SectionLoader />}>
                  {activeSection === 'quran' && (
                    <QuranSection
                      user={user}
                      onRequireAuth={() => setAuthOpen(true)}
                      onShareToCommunity={handleShareToCommunity}
                      onOpenAiWithContext={(mode, text) => handleOpenAi(mode, text)}
                    />
                  )}

                  {activeSection === 'education' && (
                    <EducationSection
                      user={user}
                      permissions={permissions}
                      dailyStreak={dailyStreak}
                      lastLessonTitle={lastLessonTitle}
                      onRequireAuth={() => setAuthOpen(true)}
                      onOpenAiWithContext={(mode, text) => handleOpenAi(mode, text)}
                      onOpenExamSection={() => navigateQuickHub('exams')}
                      onOpenCommunityChat={(roomId) => {
                        setCommunityTab('chats');
                        setCommunityRoomId(roomId || 'conv_public_study');
                        setCommunityOpen(true);
                      }}
                      onShareToCommunity={handleShareToCommunity}
                      onUserStatsUpdate={(patch) =>
                        setUser((prev) => (prev ? sanitizeUserNamesOnClient({ ...prev, ...patch }) : prev))
                      }
                      quickAction={eduQuickAction}
                      initialCourseId={pendingDeepLinkCourseId}
                      initialLessonId={pendingDeepLinkLessonId}
                      onConsumeDeepLink={() => {
                        setPendingDeepLinkCourseId('');
                        setPendingDeepLinkLessonId('');
                        try {
                          sessionStorage.removeItem('manara_pending_course_id');
                          sessionStorage.removeItem('manara_pending_lesson_id');
                        } catch {
                          // ignore
                        }
                      }}
                    />
                  )}

                  {activeSection === 'games' && (
                    <GamesSection
                      user={user}
                      onRequireAuth={() => setAuthOpen(true)}
                      onUserStatsUpdate={(patch) =>
                        setUser((prev) => (prev ? sanitizeUserNamesOnClient({ ...prev, ...patch }) : prev))
                      }
                    />
                  )}

                  {activeSection === 'files' && (
                    <FilesExamsSection
                      user={user}
                      permissions={permissions}
                      onRequireAuth={() => setAuthOpen(true)}
                      onOpenAiWithContext={(mode, text) => handleOpenAi(mode, text)}
                      onShareToCommunity={handleShareToCommunity}
                      quickAction={filesQuickAction}
                    />
                  )}
                </Suspense>
              </div>
            </main>
          )}

          {/* Platform Copyright & Developer Attribution Footer */}
          <footer
            className={`border-t px-4 sm:px-6 lg:px-8 py-4 transition-colors ${
              darkMode
                ? 'border-slate-800/90 bg-[#081224] text-slate-300'
                : 'border-slate-200/80 bg-white/90 text-slate-700'
            }`}
          >
            <div className="mx-auto flex max-w-[1440px] flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <div className="font-bold text-center sm:text-right">
                جميع الحقوق محفوظة لـ <span className="text-[#2563EB] dark:text-sky-400 font-extrabold">عمرو محمد عطيه</span> © {new Date().getFullYear()}
              </div>

              <a
                href="https://wa.me/201500492203"
                target="_blank"
                rel="noopener noreferrer"
                dir="ltr"
                title="تواصل مع المطور عبر واتساب: 01500492203"
                className="group inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#081427] px-3.5 py-1.5 font-extrabold shadow-sm shadow-amber-500/10 transition hover:-translate-y-0.5 hover:border-[#F7DF8E] hover:shadow-md hover:shadow-amber-500/20"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#F5D061] transition-transform group-hover:scale-110" />
                <span className="bg-gradient-to-r from-[#D4AF37] via-[#FCE588] to-[#D4AF37] bg-clip-text text-transparent">
                  Powered by Mohamed Ramadan Alherbawy
                </span>
              </a>
            </div>
          </footer>
        </div>

        {/* Custom Pages & External Links Modal */}
        {customPagesModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl">
              <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
                <h2 className="text-lg font-bold">الصفحات المخصصة والروابط المعتمدة</h2>
                <button onClick={() => setCustomPagesModalOpen(false)} className="rounded-xl p-1.5 hover:bg-slate-800">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="space-y-4">
                {platformConfig.customPages.filter((p) => p.enabled).map((page) => (
                  <div key={page.id} className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
                    <h3 dir="auto" className="font-bold text-amber-300 bidi-safe">{page.title}</h3>
                    <p dir="auto" className="mt-2 whitespace-pre-wrap text-sm text-slate-300 bidi-safe">{page.content}</p>
                  </div>
                ))}
                {platformConfig.externalLinks.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-sm font-bold text-slate-400">روابط خارجية</h3>
                    {platformConfig.externalLinks
                      .filter((lnk) => Boolean(sanitizeHttpUrl(lnk.url, false)))
                      .map((lnk) => {
                        const safeHref = sanitizeHttpUrl(lnk.url, false);
                        return (
                          <a
                            key={lnk.id}
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-950 p-3.5 text-sm hover:border-amber-400"
                          >
                            <span dir="auto" className="bidi-safe">{lnk.title}</span>
                            <ExternalLink className="h-4 w-4 text-amber-400" />
                          </a>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Lazy-loaded Modals */}
        <Suspense fallback={null}>
          {authOpen && (
            <AuthModal
              isOpen={authOpen}
              onClose={() => setAuthOpen(false)}
              onAuthenticated={(u, perms) => {
                applyAuthenticatedState(u, perms);
              }}
            />
          )}

          {aiOpen && (
            <CentralAiModal
              isOpen={aiOpen}
              onClose={() => setAiOpen(false)}
              user={user}
              onRequireAuth={() => {
                setAiOpen(false);
                setAuthOpen(true);
              }}
              onOpenSupport={() => {
                setAiOpen(false);
                setSupportOpen(true);
              }}
              initialMode={aiMode}
              initialContext={aiContext}
            />
          )}

          {supportOpen && (
            <TechnicalSupportModal
              isOpen={supportOpen}
              onClose={() => setSupportOpen(false)}
              user={user}
              onRequireAuth={() => {
                setSupportOpen(false);
                setAuthOpen(true);
              }}
            />
          )}

          {cityOpen && (
            <DigitalCityModal
              isOpen={cityOpen}
              onClose={() => setCityOpen(false)}
              currentUser={user}
              initialTargetId={cityTargetId}
              onUserUpdated={(patch) =>
                setUser((prev) => (prev ? sanitizeUserNamesOnClient({ ...prev, ...patch }) : prev))
              }
            />
          )}

          {communityOpen && (
            <CommunityModal
              open={communityOpen}
              onClose={() => setCommunityOpen(false)}
              user={user}
              initialTab={communityTab}
              initialRoomId={communityRoomId}
              onRequireAuth={() => {
                setCommunityOpen(false);
                setAuthOpen(true);
              }}
              onOpenDigitalCity={(identifier) => {
                setCommunityOpen(false);
                handleOpenDigitalCity(identifier);
              }}
              onOpenSupport={() => setSupportOpen(true)}
            />
          )}

          {adminOpen && isPrivilegedAdmin && (
            <OwnerAdminConsole
              open={adminOpen}
              onClose={() => {
                setAdminOpen(false);
                loadBannersAndNotifications();
              }}
              user={user}
              permissions={permissions}
              config={platformConfig}
              onConfigUpdated={(cfg) => setPlatformConfig(cfg)}
              onBannersUpdated={() => loadBannersAndNotifications()}
              onOpenSupport={() => setSupportOpen(true)}
            />
          )}

          {searchOpen && (
            <GlobalSearchModal
              open={searchOpen}
              onClose={() => setSearchOpen(false)}
              onNavigateSection={(sec) => setActiveSection(sec)}
              onOpenDigitalCity={(id) => handleOpenDigitalCity(id)}
            />
          )}

          {notificationsOpen && (
            <NotificationsModal
              open={notificationsOpen}
              onClose={() => setNotificationsOpen(false)}
              user={user}
              announcements={platformConfig.announcements}
              banners={banners}
              onUnreadCountChange={(cnt) => setUnreadNotifications(cnt)}
              onNavigate={(target) => {
                if (target === 'support') {
                  setSupportOpen(true);
                } else if (target === 'community') {
                  setCommunityTab('posts');
                  setCommunityOpen(true);
                } else {
                  navigateQuickHub(target === 'education' ? 'courses' : target);
                }
              }}
            />
          )}

          {settingsOpen && (
            <SettingsModal
              open={settingsOpen}
              onClose={() => setSettingsOpen(false)}
              user={user}
              darkMode={darkMode}
              onToggleDarkMode={() => setDarkMode((d) => !d)}
              accentTheme={accentTheme}
              onAccentThemeChange={(t) => setAccentTheme(t)}
              onUserUpdated={(u, perms) => {
                setCleanUser(u);
                if (perms) setPermissions(perms);
              }}
              onOpenCommunityHelp={() => {
                setSettingsOpen(false);
                setSupportOpen(true);
              }}
            />
          )}
        </Suspense>
      </div>
    </ErrorBoundary>
  );
}
