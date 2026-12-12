import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Bell,
  BookOpen,
  Crown,
  ExternalLink,
  FileText,
  Gamepad2,
  Globe,
  GraduationCap,
  LogIn,
  LogOut,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { auth, signOutFirebase } from './firebase';
import { apiFetch, getSessionToken, setSessionToken } from './lib/api';
import type { MainSectionKey, PlatformConfig, RolePermissions, UserProfile } from './types';

// Code-split 4 core sections and all shell modals
const QuranSection = lazy(() => import('./sections/QuranSection'));
const EducationSection = lazy(() => import('./sections/EducationSection'));
const GamesSection = lazy(() => import('./sections/GamesSection'));
const FilesExamsSection = lazy(() => import('./sections/FilesExamsSection'));

const AuthModal = lazy(() => import('./components/AuthModal'));
const CentralAiModal = lazy(() => import('./components/CentralAiModal'));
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
  const [activeSection, setActiveSection] = useState<MainSectionKey>('quran');
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_CONFIG);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [permissions, setPermissions] = useState<RolePermissions>(DEFAULT_PERMISSIONS);
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);

  // Modals state
  const [authOpen, setAuthOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMode, setAiMode] = useState<'central' | 'lesson' | 'exam' | 'quran'>('central');
  const [aiContext, setAiContext] = useState('');
  const [cityOpen, setCityOpen] = useState(false);
  const [cityTargetId, setCityTargetId] = useState<string>('');
  const [communityOpen, setCommunityOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customPagesModalOpen, setCustomPagesModalOpen] = useState(false);

  // Dark class sync
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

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

  // Keyboard shortcut Ctrl+K / Cmd+K for Unified Search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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

  // Restore persisted server cookie or localStorage session token immediately on boot
  useEffect(() => {
    apiFetch<any>('/api/platform/auth/me')
      .then((res) => {
        if (res?.user) {
          if (res.sessionToken) setSessionToken(res.sessionToken);
          setUser(res.user);
          setPermissions(res.permissions || DEFAULT_PERMISSIONS);
        }
      })
      .catch(() => {
        // If stored token was invalid/expired, clear stale token silently
        if (getSessionToken()) setSessionToken('');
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
        setUser(res.user);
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
      .catch(() => {
        // ignore
      });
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

  const handleOpenAi = (mode: 'central' | 'lesson' | 'exam' | 'quran', contextText = '') => {
    setAiMode(mode);
    setAiContext(contextText);
    setAiOpen(true);
  };

  const handleOpenDigitalCity = (identifier?: string) => {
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
    try {
      await signOutFirebase();
    } catch {
      // ignore if Email/AI ID session only
    }
  };

  const isPrivilegedAdmin = Boolean(user && (user.tier >= 1 || user.isTeacher));
  const isMaintenanceBlocked = Boolean(platformConfig.maintenanceMode && user?.tier !== 1);

  const sectionShellClass: Record<MainSectionKey, string> = {
    quran: 'bg-[#042419] text-[#FAF6EC]',
    education: 'bg-[#F8FAFC] text-[#0B1F3A]',
    games: 'bg-[#17153B] text-white',
    files: 'bg-[#0F1115] text-zinc-100',
  };

  const sectionHeaderAccent: Record<MainSectionKey, string> = {
    quran: 'border-[#D4AF37]/25 bg-[#042419]/92 text-[#FAF6EC]',
    education: 'border-slate-800/40 bg-[#0B1F3A]/95 text-white',
    games: 'border-amber-400/25 bg-[#17153B]/92 text-white',
    files: 'border-amber-500/20 bg-[#0F1115]/95 text-zinc-100',
  };

  const iconForSection = (key: string) => {
    if (key === 'quran') return BookOpen;
    if (key === 'education') return GraduationCap;
    if (key === 'games') return Gamepad2;
    return FileText;
  };

  return (
    <ErrorBoundary>
      <div className={`min-h-screen flex flex-col transition-colors duration-300 ${sectionShellClass[activeSection]}`}>
        {/* Offline indicator banner */}
        {!isOnline && (
          <div className="flex items-center justify-center gap-2 bg-rose-700 px-4 py-1.5 text-xs font-semibold text-white">
            <WifiOff className="h-3.5 w-3.5" />
            <span>أنت غير متصل بالإنترنت حالياً — بعض التلاوات والمزامنة السحابية تتطلب اتصالاً.</span>
          </div>
        )}

        {/* Executive Top Navigation Shell */}
        <header className={`sticky top-0 z-30 h-14 border-b backdrop-blur-xl transition-colors ${sectionHeaderAccent[activeSection]}`}>
          <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
            {/* Brand Identity */}
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/50 bg-gradient-to-br from-amber-400/25 to-amber-600/10 font-quran text-lg font-bold text-amber-300 shadow-sm">
                م
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-sm font-extrabold tracking-tight sm:text-base">
                  {platformConfig.theme.platformName}
                </h1>
                <div className="hidden text-[11px] opacity-75 md:block truncate">
                  {orderedSections.find((s) => s.key === activeSection)?.subtitle}
                </div>
              </div>
            </div>

            {/* Unified Global Search Bar Trigger */}
            <button
              onClick={() => setSearchOpen(true)}
              className="hidden lg:flex items-center justify-between gap-3 w-72 rounded-xl border border-white/15 bg-white/8 px-3 py-1.5 text-xs text-white/80 hover:bg-white/15 hover:border-amber-400/40 transition-all"
              title="البحث الشامل (Ctrl+K)"
            >
              <span className="flex items-center gap-2">
                <Search className="h-3.5 w-3.5 text-amber-300" />
                <span>ابحث في المصحف، الدروس، الأعضاء...</span>
              </span>
              <kbd className="rounded border border-white/20 bg-black/25 px-1.5 py-0.5 font-mono text-[10px] text-white/70">
                Ctrl+K
              </kbd>
            </button>

            {/* Global Quick Controls */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                onClick={() => setSearchOpen(true)}
                className="lg:hidden flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 p-2 text-xs font-semibold hover:bg-white/20 shrink-0"
                title="البحث الشامل"
              >
                <Search className="h-4 w-4" />
              </button>

              <button
                onClick={() => setCommunityOpen(true)}
                className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/20 whitespace-nowrap shrink-0 transition"
                title="المجتمع والدردشة والتقويم"
              >
                <Users className="h-4 w-4" />
                <span className="hidden xl:inline">المجتمع</span>
              </button>

              <button
                onClick={() => setNotificationsOpen(true)}
                className="relative rounded-xl border border-white/15 bg-white/10 p-2 hover:bg-white/20 shrink-0 transition"
                title="الإشعارات"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-1 -left-1 flex h-4 min-w-[16px] items-center justify-center rounded-md bg-rose-600 px-1 font-mono text-[10px] font-bold text-white shadow">
                    {unreadNotifications}
                  </span>
                )}
              </button>

              {(platformConfig.customPages.length > 0 || platformConfig.externalLinks.length > 0) && (
                <button
                  onClick={() => setCustomPagesModalOpen(true)}
                  className="rounded-xl border border-white/15 bg-white/10 p-2 hover:bg-white/20 shrink-0 transition"
                  title="صفحات وروابط إضافية"
                >
                  <Globe className="h-4 w-4" />
                </button>
              )}

              {isPrivilegedAdmin && (
                <button
                  onClick={() => setAdminOpen(true)}
                  className="flex items-center gap-1.5 rounded-xl border border-amber-400/60 bg-amber-500/20 px-2.5 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30 whitespace-nowrap shrink-0 transition shadow-sm"
                >
                  <Crown className="h-4 w-4 text-amber-300" />
                  <span className="hidden sm:inline">لوحة التحكم</span>
                </button>
              )}

              <button
                onClick={() => setSettingsOpen(true)}
                className="rounded-xl border border-white/15 bg-white/10 p-2 hover:bg-white/20 shrink-0 transition"
                title="الإعدادات"
              >
                <Settings className="h-4 w-4" />
              </button>

              {user ? (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleOpenDigitalCity(user.aiId)}
                    className="flex items-center gap-2 rounded-xl border border-amber-400/40 bg-white/10 px-2.5 py-1 text-right hover:bg-white/20 whitespace-nowrap shrink-0 transition"
                    title="المدينة الرقمية وملفي الشخصي"
                  >
                    <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-amber-300 to-amber-500 text-xs font-extrabold text-slate-950">
                      {Array.from(user.displayName || 'م')[0] || 'م'}
                    </div>
                    <div className="hidden sm:block leading-tight">
                      <div dir="auto" className="text-xs font-bold bidi-safe">{user.displayName}</div>
                      <div className="font-mono text-[10px] text-amber-200/90">{user.aiId}</div>
                    </div>
                  </button>
                  <button
                    onClick={handleLogout}
                    className="rounded-xl border border-white/15 bg-white/10 p-2 hover:bg-rose-600/80 shrink-0 transition"
                    title="تسجيل الخروج"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setAuthOpen(true)}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-l from-amber-400 to-amber-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 hover:opacity-95 whitespace-nowrap shrink-0 shadow-sm transition"
                >
                  <LogIn className="h-4 w-4" />
                  <span>تسجيل الدخول</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Latest Official Announcement Ticker */}
        {platformConfig.announcements.length > 0 && (
          <div className="border-b border-amber-500/20 bg-gradient-to-l from-amber-500/12 via-amber-500/5 to-transparent px-4 py-1.5 text-center text-xs font-medium">
            <span className="font-extrabold text-amber-400">إعلان إداري: </span>
            <span>{platformConfig.announcements[0].title} — {platformConfig.announcements[0].body}</span>
          </div>
        )}

        {/* Maintenance Mode Banner for OWNER or Full Lock for Non-Owners */}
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
          /* Full-bleed Section Content (sections render edge-to-edge hero banners and internal max-w-7xl containers) */
          <main className="w-full flex-1">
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
                    setUser((prev) => (prev ? { ...prev, ...patch } : prev))
                  }
                />
              )}

              {activeSection === 'games' && (
                <GamesSection
                  user={user}
                  onRequireAuth={() => setAuthOpen(true)}
                  onUserStatsUpdate={(patch) =>
                    setUser((prev) => (prev ? { ...prev, ...patch } : prev))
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
                />
              )}
            </Suspense>
          </main>
        )}

        {/* Floating Central AI Assistant Trigger */}
        {platformConfig.aiSettings.enabled && (
          <button
            onClick={() => handleOpenAi('central', '')}
            className="fixed bottom-20 left-4 z-30 flex items-center gap-2 rounded-2xl border border-amber-400/60 bg-gradient-to-l from-slate-950 to-slate-900 px-4 py-2.5 text-xs font-extrabold text-amber-300 shadow-2xl transition hover:scale-105 hover:border-amber-300 sm:left-6"
            title="المساعد الذكي المركزي"
          >
            <Sparkles className="h-4 w-4 text-amber-400" />
            <span>المساعد الذكي</span>
          </button>
        )}

        {/* Executive Compact Bottom Navigation Bar (4 Main Sections) */}
        <nav
          aria-label="التنقل الرئيسي بين الأقسام الأربعة"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-white/15 bg-slate-950/95 text-white backdrop-blur-xl shadow-2xl"
        >
          <div className="mx-auto grid max-w-4xl grid-cols-4 gap-1.5 px-2.5 py-2">
            {orderedSections.map((sec) => {
              const key = sec.key as MainSectionKey;
              const Icon = iconForSection(key);
              const isActive = activeSection === key;
              return (
                <button
                  key={sec.id}
                  onClick={() => setActiveSection(key)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-center transition-all ${
                    isActive
                      ? 'bg-gradient-to-t from-amber-500 to-amber-300 text-slate-950 font-extrabold shadow-md'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate text-[11px] sm:text-xs">{sec.title}</span>
                </button>
              );
            })}
          </div>
        </nav>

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
                    <h3 className="font-bold text-amber-300">{page.title}</h3>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">{page.content}</p>
                  </div>
                ))}
                {platformConfig.externalLinks.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-sm font-bold text-slate-400">روابط خارجية</h3>
                    {platformConfig.externalLinks.map((lnk) => (
                      <a
                        key={lnk.id}
                        href={lnk.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-950 p-3.5 text-sm hover:border-amber-400"
                      >
                        <span>{lnk.title}</span>
                        <ExternalLink className="h-4 w-4 text-amber-400" />
                      </a>
                    ))}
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
                setUser(u);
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
              initialMode={aiMode}
              initialContext={aiContext}
            />
          )}

          {cityOpen && (
            <DigitalCityModal
              isOpen={cityOpen}
              onClose={() => setCityOpen(false)}
              currentUser={user}
              initialTargetId={cityTargetId}
              onUserUpdated={(patch) =>
                setUser((prev) => (prev ? { ...prev, ...patch } : prev))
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
              onUserUpdated={(u) => setUser(u)}
              onOpenCommunityHelp={() => setCommunityOpen(true)}
            />
          )}
        </Suspense>
      </div>
    </ErrorBoundary>
  );
}
