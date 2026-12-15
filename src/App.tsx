import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Bell,
  BookOpen,
  ChevronDown,
  Compass,
  Crown,
  ExternalLink,
  FilePlus2,
  FileText,
  Flame,
  Gamepad2,
  Globe,
  GraduationCap,
  Headphones,
  LogIn,
  LogOut,
  Menu,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Sun,
  Upload,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import BacAuthLandingGate from './components/BacAuthLandingGate';
import type { AiModalMode } from './components/CentralAiModal';
import { auth, signOutFirebase } from './firebase';
import { apiFetch, getSessionToken, setSessionToken } from './lib/api';
import { sanitizeUserNamesOnClient } from './lib/textSanitize';
import { sanitizeHttpUrl } from './lib/urlSafety';
import type { MainSectionKey, PlatformConfig, RolePermissions, UserProfile } from './types';

// Code-split 4 core sections and all shell modals
const QuranSection = lazy(() => import('./sections/QuranSection'));
const EducationSection = lazy(() => import('./sections/EducationSection'));
const GamesSection = lazy(() => import('./sections/GamesSection'));
const FilesExamsSection = lazy(() => import('./sections/FilesExamsSection'));

const AuthModal = lazy(() => import('./components/AuthModal'));
const CentralAiModal = lazy(() => import('./components/CentralAiModal'));
const TechnicalSupportModal = lazy(() => import('./components/TechnicalSupportModal'));
const DigitalCityModal = lazy(() => import('./components/DigitalCityModal'));
const CommunityModal = lazy(() => import('./components/CommunityModal'));
const OwnerAdminConsole = lazy(() => import('./components/OwnerAdminConsole'));
const GlobalSearchModal = lazy(() => import('./components/GlobalSearchModal'));
const NotificationsModal = lazy(() => import('./components/NotificationsModal'));
const SettingsModal = lazy(() => import('./components/SettingsModal'));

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
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
      <span>جاري تجهيز القسم...</span>
    </div>
  );
}

export default function App() {
  const [activeSection, setActiveSection] = useState<MainSectionKey>('education');
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_CONFIG);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [permissions, setPermissions] = useState<RolePermissions>(DEFAULT_PERMISSIONS);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('manara_dark_mode');
      return saved === '1';
    } catch {
      return false;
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

  // Modals state
  const [authOpen, setAuthOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMode, setAiMode] = useState<AiModalMode>('central');
  const [aiContext, setAiContext] = useState('');
  const [supportOpen, setSupportOpen] = useState(false);
  const [cityOpen, setCityOpen] = useState(false);
  const [cityTargetId, setCityTargetId] = useState<string>('');
  const [communityOpen, setCommunityOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customPagesModalOpen, setCustomPagesModalOpen] = useState(false);
  const [publishMenuOpen, setPublishMenuOpen] = useState(false);
  const [eduQuickAction, setEduQuickAction] = useState<{ target: 'create_course' | 'add_subject'; nonce: number } | null>(null);
  const [filesQuickAction, setFilesQuickAction] = useState<{ target: 'files_upload' | 'exam_builder'; nonce: number } | null>(null);
  const [dailyStreak, setDailyStreak] = useState<number>(1);
  const [lastSurahNum, setLastSurahNum] = useState<number | null>(null);
  const [lastLessonTitle, setLastLessonTitle] = useState<string>('');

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

  // Load dynamic platform config on boot
  useEffect(() => {
    apiFetch<{ config: PlatformConfig }>('/api/platform/config', { cacheTtlMs: 15000 })
      .then((res) => {
        if (res?.config) setPlatformConfig(res.config);
      })
      .catch(() => {
        // Fallback to DEFAULT_CONFIG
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
      const surahSaved = Number(localStorage.getItem('manara_last_surah') || '0');
      if (surahSaved >= 1 && surahSaved <= 114) setLastSurahNum(surahSaved);
      const lessonSaved = localStorage.getItem('manara_last_lesson_title') || '';
      if (lessonSaved) setLastLessonTitle(lessonSaved);
    } catch {
      // ignore storage errors
    }
  }, [activeSection]);

  // Restore persisted server cookie or localStorage session token immediately on boot
  useEffect(() => {
    apiFetch<any>('/api/platform/auth/me')
      .then((res) => {
        if (res?.user) {
          if (res.sessionToken) setSessionToken(res.sessionToken);
          setCleanUser(res.user);
          setPermissions(res.permissions || DEFAULT_PERMISSIONS);
        }
      })
      .catch(() => {
        if (getSessionToken()) setSessionToken('');
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, []);

  // Auto-sync Firebase Auth session when Google user signs in or refreshes
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) return;
      if (getSessionToken() && user?.uid === fbUser.uid) return;
      try {
        const idToken = await fbUser.getIdToken();
        const res = await apiFetch<any>('/api/platform/auth/firebase-sync', {
          method: 'POST',
          body: JSON.stringify({ idToken }),
        });
        if (res?.sessionToken) setSessionToken(res.sessionToken);
        setCleanUser(res.user);
        setPermissions(res.permissions || DEFAULT_PERMISSIONS);
      } catch {
        // ignore silent restore error
      }
    });
    return () => unsub();
  }, [user?.uid]);

  // Refresh unread notification count when authenticated
  useEffect(() => {
    if (!user) {
      setUnreadNotifications(0);
      return;
    }
    apiFetch<any>('/api/platform/community/overview')
      .then((res) => {
        const count = (res.notifications || []).filter((n: any) => !n.isRead).length;
        setUnreadNotifications(count);
      })
      .catch(() => {});
  }, [user?.uid]);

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

  const handleShareToCommunity = async (text: string) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    try {
      await apiFetch('/api/platform/community/posts', {
        method: 'POST',
        body: JSON.stringify({ content: text }),
      });
      setCommunityOpen(true);
    } catch {
      setCommunityOpen(true);
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/platform/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error on logout
    }
    setSessionToken('');
    setUser(null);
    setPermissions(DEFAULT_PERMISSIONS);
    setMobileDrawerOpen(false);
    try {
      await signOutFirebase();
    } catch {
      // ignore
    }
  };

  const isStaff = Boolean(user && !user.isSuspended && user.tier >= 1 && user.tier <= 10);
  const isPrivilegedAdmin = isStaff;
  const isMaintenanceBlocked = Boolean(platformConfig.maintenanceMode && user?.tier !== 1);

  const sectionShellClass: Record<MainSectionKey, string> = darkMode
    ? {
        quran: 'bg-[#042419] text-[#FAF6EC]',
        education: 'bg-[#071224] text-slate-100',
        games: 'bg-[#17153B] text-white',
        files: 'bg-[#0F1115] text-zinc-100',
      }
    : {
        quran: 'bg-[#F7F3E9] text-[#0B2E1E]',
        education: 'bg-[#F8FAFC] text-[#0B1F3A]',
        games: 'bg-[#F3F4FE] text-[#1E1B4B]',
        files: 'bg-[#F4F5F7] text-slate-900',
      };

  const sectionHeaderAccent: Record<MainSectionKey, string> = darkMode
    ? {
        quran: 'border-[#D4AF37]/25 bg-[#042419]/92 text-[#FAF6EC]',
        education: 'border-slate-800 bg-[#071224]/95 text-slate-100',
        games: 'border-amber-400/25 bg-[#17153B]/92 text-white',
        files: 'border-amber-500/20 bg-[#0F1115]/95 text-zinc-100',
      }
    : {
        quran: 'border-[#D4AF37]/30 bg-white/95 text-[#0B2E1E]',
        education: 'border-slate-200 bg-white/95 text-[#0B1F3A]',
        games: 'border-indigo-200 bg-white/95 text-[#1E1B4B]',
        files: 'border-slate-200 bg-white/95 text-slate-900',
      };

  const sidebarSurfaceAccent: Record<MainSectionKey, string> = darkMode
    ? {
        quran: 'border-[#D4AF37]/20 bg-[#031B12] text-[#FAF6EC]',
        education: 'border-slate-800 bg-[#050E1C] text-slate-100',
        games: 'border-amber-400/20 bg-[#121030] text-white',
        files: 'border-white/10 bg-[#0B0D11] text-zinc-100',
      }
    : {
        quran: 'border-[#D4AF37]/30 bg-[#FBF8EF] text-[#0B2E1E]',
        education: 'border-slate-200 bg-white text-[#0B1F3A]',
        games: 'border-indigo-200 bg-white text-[#1E1B4B]',
        files: 'border-slate-200 bg-white text-slate-900',
      };

  const isLightEdu = !darkMode;

  const iconForSection = (key: string) => {
    if (key === 'quran') return BookOpen;
    if (key === 'education') return GraduationCap;
    if (key === 'games') return Gamepad2;
    return FileText;
  };

  const activeSectionMeta = orderedSections.find((s) => s.key === activeSection) || orderedSections[0];

  const launchPublishAction = (kind: 'course' | 'file' | 'exam' | 'admin') => {
    setPublishMenuOpen(false);
    setMobileDrawerOpen(false);
    if (kind === 'course') {
      setActiveSection('education');
      setEduQuickAction({ target: 'create_course', nonce: Date.now() });
    } else if (kind === 'file') {
      setActiveSection('files');
      setFilesQuickAction({ target: 'files_upload', nonce: Date.now() });
    } else if (kind === 'exam') {
      setActiveSection('files');
      setFilesQuickAction({ target: 'exam_builder', nonce: Date.now() });
    } else {
      setAdminOpen(true);
    }
  };

  const renderSidebarBody = (compact: boolean) => {
    const mutedText = isLightEdu ? 'text-slate-500' : 'text-slate-400';
    const borderCol = isLightEdu ? 'border-slate-200/90' : 'border-white/10';
    const hoverItem = isLightEdu
      ? 'text-slate-700 hover:bg-slate-100 hover:text-[#0B1F3A]'
      : 'text-slate-200 hover:bg-white/8 hover:text-white';

    return (
      <div className="flex h-full flex-col justify-between overflow-hidden">
        {/* Top Masthead & Quick Publish */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          <div
            className={`flex items-center ${
              compact ? 'justify-center px-2' : 'justify-between px-4'
            } h-16 border-b ${borderCol}`}
          >
            {!compact && (
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B1F3A] text-amber-400 dark:bg-amber-400 dark:text-slate-950 font-quran text-xl font-bold shadow-sm">
                  م
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-extrabold tracking-tight">{platformConfig.theme.platformName}</div>
                  <div className={`truncate text-[11px] font-medium ${mutedText}`}>
                    أكاديمية الثانية باكالوريا
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className={`hidden lg:flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition ${
                isLightEdu
                  ? 'border-slate-200 text-slate-600 hover:bg-slate-100'
                  : 'border-white/15 text-slate-300 hover:bg-white/10'
              }`}
              title={compact ? 'توسيع القائمة الجانبية' : 'تصغير القائمة الجانبية'}
            >
              {compact ? <PanelRightOpen className="h-4 w-4" /> : <PanelRightClose className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              className={`lg:hidden flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                isLightEdu ? 'border-slate-200 text-slate-700' : 'border-white/15 text-white'
              }`}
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
                } rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm transition whitespace-nowrap`}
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
                <div
                  className={`mt-2 rounded-xl border p-1.5 space-y-1 text-xs ${
                    isLightEdu ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/5'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => launchPublishAction('course')}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg font-bold text-right transition ${hoverItem}`}
                  >
                    <GraduationCap className="h-4 w-4 text-blue-500 shrink-0" />
                    <span className="truncate">إنشاء كورس أو درس مرئي</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => launchPublishAction('file')}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg font-bold text-right transition ${hoverItem}`}
                  >
                    <Upload className="h-4 w-4 text-amber-500 shrink-0" />
                    <span className="truncate">رفع فيديو أو ملف أو صور</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => launchPublishAction('exam')}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg font-bold text-right transition ${hoverItem}`}
                  >
                    <FilePlus2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    <span className="truncate">بناء اختبار وتدريب</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Group 1: Core Sections */}
          <div className="px-3 py-4 space-y-1">
            {!compact && (
              <div className={`px-2.5 pb-1.5 text-[11px] font-bold tracking-wide ${mutedText}`}>
                الأقسام التعليمية
              </div>
            )}

            {orderedSections.map((sec) => {
              const key = sec.key as MainSectionKey;
              const Icon = iconForSection(key);
              const active = activeSection === key;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(key);
                    setMobileDrawerOpen(false);
                  }}
                  title={sec.title}
                  className={`relative w-full flex items-center ${
                    compact ? 'justify-center px-0 py-3' : 'gap-3 px-3 py-2.5 text-right'
                  } rounded-xl text-xs font-bold transition-all ${
                    active
                      ? isLightEdu
                        ? 'bg-[#0B1F3A] text-white shadow-sm'
                        : 'bg-amber-400 text-slate-950 shadow-sm'
                      : hoverItem
                  }`}
                >
                  {active && !compact && (
                    <span
                      className={`absolute right-0 top-2 bottom-2 w-1 rounded-l-full ${
                        isLightEdu ? 'bg-amber-400' : 'bg-slate-950'
                      }`}
                    />
                  )}
                  <Icon className="h-4 w-4 shrink-0" />
                  {!compact && <span className="truncate">{sec.title}</span>}
                </button>
              );
            })}
          </div>

          {/* Group 2: Smart Tools, Direct Support & Community */}
          <div className={`px-3 py-3.5 border-t ${borderCol} space-y-1`}>
            {!compact && (
              <div className={`px-2.5 pb-1.5 text-[11px] font-bold tracking-wide ${mutedText}`}>
                الدعم والتفاعل
              </div>
            )}

            {platformConfig.aiSettings.enabled && (
              <button
                type="button"
                onClick={() => handleOpenAi('central', '')}
                title="المساعد الذكي المركزي"
                className={`w-full flex items-center ${
                  compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5 text-right'
                } rounded-xl text-xs font-bold transition ${
                  isLightEdu
                    ? 'text-blue-700 hover:bg-blue-50'
                    : 'text-sky-300 hover:bg-sky-500/10'
                }`}
              >
                <Sparkles className="h-4 w-4 shrink-0" />
                {!compact && <span className="truncate">المساعد الذكي</span>}
              </button>
            )}

            <button
              type="button"
              onClick={handleOpenSupport}
              title="الدعم الفني المباشر"
              className={`w-full flex items-center ${
                compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5 text-right'
              } rounded-xl text-xs font-bold transition ${
                isLightEdu
                  ? 'text-emerald-700 hover:bg-emerald-50'
                  : 'text-emerald-300 hover:bg-emerald-500/10'
              }`}
            >
              <Headphones className="h-4 w-4 shrink-0" />
              {!compact && <span className="truncate">الدعم المباشر</span>}
            </button>

            <button
              type="button"
              onClick={() => {
                setCommunityOpen(true);
                setMobileDrawerOpen(false);
              }}
              title="المجتمع والغرف"
              className={`w-full flex items-center ${
                compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5 text-right'
              } rounded-xl text-xs font-semibold transition ${hoverItem}`}
            >
              <Users className="h-4 w-4 shrink-0" />
              {!compact && <span className="truncate">المجتمع والغرف</span>}
            </button>

            <button
              type="button"
              onClick={() => handleOpenDigitalCity(user?.aiId)}
              title="المدينة الرقمية وملفي"
              className={`w-full flex items-center ${
                compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5 text-right'
              } rounded-xl text-xs font-semibold transition ${hoverItem}`}
            >
              <Compass className="h-4 w-4 shrink-0" />
              {!compact && <span className="truncate">المدينة الرقمية</span>}
            </button>
          </div>

          {/* Group 3: Admin & Preferences */}
          <div className={`px-3 py-3.5 border-t ${borderCol} space-y-1`}>
            {!compact && (
              <div className={`px-2.5 pb-1.5 text-[11px] font-bold tracking-wide ${mutedText}`}>
                الإدارة والإعدادات
              </div>
            )}

            {isPrivilegedAdmin && (
              <button
                type="button"
                onClick={() => {
                  setAdminOpen(true);
                  setMobileDrawerOpen(false);
                }}
                title="لوحة التحكم والإدارة"
                className={`w-full flex items-center ${
                  compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5 text-right'
                } rounded-xl text-xs font-bold transition ${
                  isLightEdu
                    ? 'text-amber-700 bg-amber-50 hover:bg-amber-100'
                    : 'text-amber-300 bg-amber-500/12 hover:bg-amber-500/20'
                }`}
              >
                <Crown className="h-4 w-4 shrink-0 text-amber-500" />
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
                className={`w-full flex items-center ${
                  compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5 text-right'
                } rounded-xl text-xs font-semibold transition ${hoverItem}`}
              >
                <Globe className="h-4 w-4 shrink-0" />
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
              className={`w-full flex items-center ${
                compact ? 'justify-center px-0 py-2.5' : 'gap-3 px-3 py-2.5 text-right'
              } rounded-xl text-xs font-semibold transition ${hoverItem}`}
            >
              <Settings className="h-4 w-4 shrink-0" />
              {!compact && <span className="truncate">الإعدادات والمظهر</span>}
            </button>
          </div>
        </div>

        {/* Bottom Member Card */}
        <div className={`p-3 border-t ${borderCol} shrink-0`}>
          {user ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleOpenDigitalCity(user.aiId)}
                className={`w-full flex items-center ${
                  compact ? 'justify-center p-1.5' : 'gap-3 p-2.5 text-right'
                } rounded-xl border transition ${
                  isLightEdu
                    ? 'border-slate-200 bg-slate-50/90 hover:border-blue-400'
                    : 'border-white/10 bg-white/5 hover:border-amber-400/50'
                }`}
                title="ملفي الشخصي والمدينة الرقمية"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 to-amber-500 text-xs font-extrabold text-slate-950 shadow-sm">
                  {Array.from(user.displayName || 'م')[0] || 'م'}
                </div>
                {!compact && (
                  <div className="min-w-0 flex-1 leading-tight space-y-0.5">
                    <div dir="auto" className="truncate text-xs font-extrabold bidi-safe">
                      {user.displayName}
                    </div>
                    <div className={`truncate text-[10px] ${mutedText}`}>
                      <span>{user.roleName}</span>
                      {' · '}
                      <span className="font-code-ltr">{user.aiId}</span>
                    </div>
                    <div className={`truncate text-[10px] font-mono-num ${isLightEdu ? 'text-blue-700' : 'text-amber-300'}`}>
                      {user.points || 0} نقطة
                      {user.bacTrack ? ` · ${user.bacTrack}` : ''}
                    </div>
                  </div>
                )}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="تسجيل الخروج"
                className={`w-full flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition ${
                  isLightEdu
                    ? 'border-slate-200 text-rose-700 hover:bg-rose-50'
                    : 'border-white/10 text-rose-300 hover:bg-rose-600/20'
                }`}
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
              className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 px-3 py-2.5 text-xs font-extrabold text-slate-950 transition"
            >
              <LogIn className="h-4 w-4 shrink-0" />
              {!compact && <span>تسجيل الدخول</span>}
            </button>
          )}
        </div>
      </div>
    );
  };

  if (!authChecked) {
    return (
      <ErrorBoundary>
        <div
          className={`flex min-h-screen flex-col items-center justify-center gap-4 p-6 transition-colors ${
            darkMode ? 'bg-[#071224] text-slate-100' : 'bg-[#F8FAFC] text-[#0B1F3A]'
          }`}
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/50 bg-amber-500/15 font-quran text-2xl font-bold text-amber-500">
            م
          </div>
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />
          <div className="text-center">
            <div className="text-sm font-extrabold">{platformConfig.theme.platformName}</div>
            <div className="mt-1 text-xs opacity-70">منصة تعليمية فائقة الجودة للثانية باكالوريا · جاري التحقق من الجلسة...</div>
          </div>
        </div>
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
      <div className={`min-h-screen flex transition-colors duration-300 ${sectionShellClass[activeSection]}`}>
        {/* Persistent Collapsible Desktop Sidebar (Right-anchored RTL) */}
        <aside
          aria-label="الشريط الجانبي للمنصة"
          className={`hidden lg:flex shrink-0 flex-col sticky top-0 h-screen border-l transition-all duration-200 z-30 ${
            sidebarCollapsed ? 'w-[78px]' : 'w-72'
          } ${sidebarSurfaceAccent[activeSection]}`}
        >
          {renderSidebarBody(sidebarCollapsed)}
        </aside>

        {/* Mobile Slide-Over Sidebar Drawer */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <aside
              aria-label="قائمة التنقل الجانبية"
              className={`relative z-10 w-72 max-w-[85vw] h-full border-l shadow-2xl ${sidebarSurfaceAccent[activeSection]}`}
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
              <span>أنت غير متصل بالإنترنت حالياً — بعض التلاوات والمزامنة السحابية تتطلب اتصالاً.</span>
            </div>
          )}

          {/* Compact 3-Zone Top Bar */}
          <header className={`sticky top-0 z-30 h-14 border-b backdrop-blur-xl transition-colors ${sectionHeaderAccent[activeSection]}`}>
            <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
              {/* Zone 1: Mobile Drawer Toggle & Current Section Title */}
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  className={`lg:hidden rounded-xl border p-2 shrink-0 ${
                    isLightEdu ? 'border-slate-200 hover:bg-slate-100' : 'border-white/15 bg-white/10 hover:bg-white/20'
                  }`}
                  aria-label="فتح القائمة الجانبية"
                >
                  <Menu className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <h1 className="truncate text-sm font-extrabold sm:text-base">
                    {activeSectionMeta?.title || platformConfig.theme.platformName}
                  </h1>
                  <div className={`hidden text-[11px] md:block truncate ${isLightEdu ? 'text-slate-500' : 'opacity-75'}`}>
                    {activeSectionMeta?.subtitle}
                  </div>
                </div>
              </div>

              {/* Zone 2: Unified Global Search Bar Trigger */}
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className={`hidden md:flex items-center justify-between gap-3 w-72 rounded-xl border px-3 py-1.5 text-xs transition-all ${
                  isLightEdu
                    ? 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-400'
                    : 'border-white/15 bg-white/8 text-white/80 hover:bg-white/15 hover:border-amber-400/40'
                }`}
                title="البحث الشامل (Ctrl+K)"
              >
                <span className="flex items-center gap-2 truncate">
                  <Search className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                  <span className="truncate">ابحث في المصحف، المواد، الأعضاء...</span>
                </span>
                <kbd
                  className={`font-code-ltr rounded border px-1.5 py-0.5 text-[10px] shrink-0 ${
                    isLightEdu
                      ? 'border-slate-200 bg-white text-slate-500'
                      : 'border-white/20 bg-black/25 text-white/70'
                  }`}
                >
                  Ctrl+K
                </kbd>
              </button>

              {/* Zone 3: Quick Actions */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className={`md:hidden rounded-xl border p-2 shrink-0 ${
                    isLightEdu ? 'border-slate-200 hover:bg-slate-100' : 'border-white/15 bg-white/10 hover:bg-white/20'
                  }`}
                  title="البحث الشامل"
                >
                  <Search className="h-4 w-4" />
                </button>

                {isStaff && (
                  <button
                    type="button"
                    onClick={() => launchPublishAction(activeSection === 'files' ? 'file' : 'course')}
                    className="hidden sm:flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white whitespace-nowrap shrink-0 transition"
                    title="رفع أو إنشاء محتوى تعليمي جديد"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>نشر محتوى</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleOpenSupport}
                  className={`hidden sm:flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 transition ${
                    isLightEdu
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  }`}
                  title="مركز الدعم الفني المباشر"
                >
                  <Headphones className="h-3.5 w-3.5" />
                  <span>الدعم المباشر</span>
                </button>

                {platformConfig.aiSettings.enabled && (
                  <button
                    type="button"
                    onClick={() => handleOpenAi('central', '')}
                    className="flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 px-2.5 py-1.5 text-xs font-extrabold text-slate-950 whitespace-nowrap shrink-0 shadow-sm transition"
                    title="المساعد الذكي المركزي"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">المساعد الذكي</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setDarkMode((d) => !d)}
                  className={`rounded-xl border p-2 shrink-0 transition ${
                    isLightEdu ? 'border-slate-200 hover:bg-slate-100' : 'border-white/15 bg-white/10 hover:bg-white/20'
                  }`}
                  title={darkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
                >
                  {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
                </button>

                <button
                  type="button"
                  onClick={() => setNotificationsOpen(true)}
                  className={`relative rounded-xl border p-2 shrink-0 transition ${
                    isLightEdu ? 'border-slate-200 hover:bg-slate-100' : 'border-white/15 bg-white/10 hover:bg-white/20'
                  }`}
                  title="الإشعارات"
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotifications > 0 && (
                    <span className="font-code-ltr absolute -top-1 -left-1 flex h-4 min-w-[16px] items-center justify-center rounded-md bg-rose-600 px-1 text-[10px] font-bold text-white shadow">
                      {unreadNotifications}
                    </span>
                  )}
                </button>

                {!user && (
                  <button
                    type="button"
                    onClick={() => setAuthOpen(true)}
                    className={`sm:hidden flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold shrink-0 ${
                      isLightEdu ? 'border-slate-200 bg-[#0B1F3A] text-white' : 'border-amber-400/50 bg-amber-400 text-slate-950'
                    }`}
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    <span>دخول</span>
                  </button>
                )}
              </div>
            </div>
          </header>

          {/* Latest Official Announcement Ticker */}
          {platformConfig.announcements.length > 0 && (
            <div className="border-b border-amber-500/20 bg-gradient-to-l from-amber-500/12 via-amber-500/5 to-transparent px-4 py-1.5 text-center text-xs font-medium">
              <span className="font-extrabold text-amber-500">إعلان إداري: </span>
              <span dir="auto" className="bidi-safe">{platformConfig.announcements[0].title} — {platformConfig.announcements[0].body}</span>
            </div>
          )}

          {/* Quick-Resume & Daily Streak Bar */}
          <div
            className={`border-b px-3 sm:px-6 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2 ${
              isLightEdu
                ? 'border-slate-200/80 bg-white/75 text-slate-700'
                : 'border-white/10 bg-black/25 text-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-300">
                <Flame className="h-3.5 w-3.5" />
                <span className="font-mono-num">سلسلة حضور {dailyStreak} {dailyStreak === 1 ? 'يوم' : 'أيام'}</span>
              </span>
              {user && (
                <>
                  <span className="opacity-40">·</span>
                  <span dir="auto" className="font-semibold bidi-safe">أهلاً {user.displayName}</span>
                  {user.bacTrack && (
                    <>
                      <span className="opacity-40">·</span>
                      <span className="font-semibold text-blue-700 dark:text-amber-300">{user.bacTrack}</span>
                    </>
                  )}
                  <span className="opacity-40">·</span>
                  <span className="font-mono-num font-bold">{user.points || 0} نقطة</span>
                </>
              )}
              {lastSurahNum && (
                <>
                  <span className="opacity-40">·</span>
                  <button
                    type="button"
                    onClick={() => setActiveSection('quran')}
                    className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-300 hover:underline"
                  >
                    <Play className="h-3 w-3" />
                    <span>متابعة سورة رقم {lastSurahNum}</span>
                  </button>
                </>
              )}
              {lastLessonTitle && (
                <>
                  <span className="opacity-40">·</span>
                  <button
                    type="button"
                    onClick={() => setActiveSection('education')}
                    className="inline-flex items-center gap-1 font-bold text-blue-700 dark:text-sky-300 hover:underline max-w-[200px] truncate"
                  >
                    <GraduationCap className="h-3 w-3 shrink-0" />
                    <span dir="auto" className="truncate bidi-safe">متابعة: {lastLessonTitle}</span>
                  </button>
                </>
              )}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleOpenSupport}
                className="sm:hidden inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-300"
              >
                <Headphones className="h-3 w-3" />
                <span>الدعم المباشر</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('files')}
                className="font-semibold hover:text-amber-500 transition"
              >
                {isStaff ? 'استوديو الرفع ↑' : 'المكتبة والامتحانات'}
              </button>
            </div>
          </div>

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
                      onRequireAuth={() => setAuthOpen(true)}
                      onOpenAiWithContext={(mode, text) => handleOpenAi(mode, text)}
                      onOpenExamSection={() => setActiveSection('files')}
                      onOpenCommunityChat={() => setCommunityOpen(true)}
                      onUserStatsUpdate={(patch) =>
                        setUser((prev) => (prev ? sanitizeUserNamesOnClient({ ...prev, ...patch }) : prev))
                      }
                      quickAction={eduQuickAction}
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
                setCleanUser(u);
                setPermissions(perms);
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
              onClose={() => setAdminOpen(false)}
              user={user}
              permissions={permissions}
              config={platformConfig}
              onConfigUpdated={(cfg) => setPlatformConfig(cfg)}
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
              onUnreadCountChange={(cnt) => setUnreadNotifications(cnt)}
            />
          )}

          {settingsOpen && (
            <SettingsModal
              open={settingsOpen}
              onClose={() => setSettingsOpen(false)}
              user={user}
              darkMode={darkMode}
              onToggleDarkMode={() => setDarkMode((d) => !d)}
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
