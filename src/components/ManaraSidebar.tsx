import React, { useMemo, useState } from 'react';
import {
  BookMarked,
  ChevronDown,
  ClipboardList,
  Compass,
  Crown,
  FileCheck2,
  FilePlus2,
  FolderOpen,
  Gamepad2,
  Globe,
  GraduationCap,
  Headphones,
  Home,
  Layers,
  LogIn,
  LogOut,
  MessageCircle,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import type { CommunityTab } from './CommunityModal';
import { sanitizeMediaSrc } from '../lib/urlSafety';
import type { MainSectionKey, UserProfile } from '../types';

export type SidebarNavKey =
  | 'dashboard'
  | 'courses'
  | 'exams'
  | 'assignments'
  | 'certificates'
  | 'favorites'
  | 'quran'
  | 'games'
  | 'files';

interface SectionOption {
  key: string;
  title?: string;
}

interface ManaraSidebarProps {
  user: UserProfile | null;
  isStaff: boolean;
  isPrivilegedAdmin: boolean;
  platformName: string;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  activeSection: MainSectionKey;
  activeNavKey: SidebarNavKey;
  orderedSections: SectionOption[];
  aiEnabled: boolean;
  hasCustomPages: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigate: (key: SidebarNavKey) => void;
  onLaunchPublish: (kind: 'course' | 'file' | 'exam' | 'admin') => void;
  onOpenSearch: () => void;
  onOpenCommunity: (tab: CommunityTab, roomId?: string) => void;
  onOpenAi: () => void;
  onOpenSupport: () => void;
  onOpenDigitalCity: (identifier?: string) => void;
  onOpenAdmin: () => void;
  onOpenCustomPages: () => void;
  onOpenSettings: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onPrefetchSection?: (key: string) => void;
  onPrefetchCommunity?: () => void;
  onPrefetchSupport?: () => void;
  onPrefetchAdmin?: () => void;
}

/** Custom minimalist architectural Manara beacon emblem */
function ManaraCrest({ isQuran }: { isQuran: boolean }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      className="h-9 w-9 shrink-0"
      aria-hidden="true"
    >
      <rect
        width="36"
        height="36"
        rx="11"
        fill={isQuran ? '#0F5132' : 'var(--manara-accent)'}
      />
      <path
        d="M18 7.5L23.5 14H12.5L18 7.5Z"
        fill={isQuran ? '#E6C25C' : '#FFFFFF'}
        fillOpacity={isQuran ? '1' : '0.96'}
      />
      <path
        d="M14.5 14H21.5L23 26.5H13L14.5 14Z"
        fill="#FFFFFF"
        fillOpacity="0.22"
      />
      <path
        d="M10.5 27.5C13 25.8 15.5 25.4 18 26.5C20.5 25.4 23 25.8 25.5 27.5"
        stroke={isQuran ? '#E6C25C' : '#FFFFFF'}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle
        cx="18"
        cy="17.5"
        r="1.9"
        fill={isQuran ? '#E6C25C' : '#FFFFFF'}
      />
    </svg>
  );
}

export default function ManaraSidebar({
  user,
  isStaff,
  isPrivilegedAdmin,
  platformName,
  darkMode,
  onToggleDarkMode,
  activeSection,
  activeNavKey,
  orderedSections,
  aiEnabled,
  hasCustomPages,
  collapsed,
  onToggleCollapsed,
  mobileOpen,
  onCloseMobile,
  onNavigate,
  onLaunchPublish,
  onOpenSearch,
  onOpenCommunity,
  onOpenAi,
  onOpenSupport,
  onOpenDigitalCity,
  onOpenAdmin,
  onOpenCustomPages,
  onOpenSettings,
  onOpenAuth,
  onLogout,
  onPrefetchSection,
  onPrefetchCommunity,
  onPrefetchSupport,
  onPrefetchAdmin,
}: ManaraSidebarProps) {
  const [studyGroupOpen, setStudyGroupOpen] = useState(true);
  const [communityGroupOpen, setCommunityGroupOpen] = useState(true);
  const [publishOpen, setPublishOpen] = useState(false);

  const isQuran = activeSection === 'quran';
  const sectionKeys = useMemo(
    () => new Set(orderedSections.map((s) => s.key)),
    [orderedSections]
  );

  // Adaptive dual-theme surface tokens aligned with the active world
  const shellSurface = isQuran
    ? darkMode
      ? 'bg-[#062B1E] border-[#D4AF37]/20 text-[#FAF6EC]'
      : 'bg-[#FFFCF5] border-[#D4AF37]/30 text-[#123324]'
    : darkMode
      ? 'bg-[#0B1426] border-white/[0.08] text-slate-100'
      : 'bg-white border-slate-200/90 text-slate-800';

  const dividerClass = isQuran
    ? darkMode
      ? 'border-[#D4AF37]/15'
      : 'border-[#D4AF37]/20'
    : darkMode
      ? 'border-white/[0.07]'
      : 'border-slate-200/80';

  const mutedText = isQuran
    ? darkMode
      ? 'text-[#E6C25C]/70'
      : 'text-[#4F6B5D]'
    : darkMode
      ? 'text-slate-400'
      : 'text-slate-500';

  const subtleSurface = isQuran
    ? darkMode
      ? 'bg-white/[0.05] hover:bg-white/[0.09] border-[#D4AF37]/15 text-[#FAF6EC]'
      : 'bg-[#F4EEE0] hover:bg-[#ECE3CE] border-[#D4AF37]/25 text-[#123324]'
    : darkMode
      ? 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.07] text-slate-200'
      : 'bg-slate-50 hover:bg-slate-100 border-slate-200/80 text-slate-700';

  const activeAccentBg = isQuran
    ? darkMode
      ? 'bg-[#D4AF37] text-[#062B1E]'
      : 'bg-[#0F5132] text-[#FFFCF5]'
    : 'bg-[var(--manara-accent)] text-white';

  const activeSoftRow = isQuran
    ? darkMode
      ? 'bg-[#D4AF37]/15 text-[#F2D57E] font-bold'
      : 'bg-[#0F5132]/10 text-[#0F5132] font-bold'
    : darkMode
      ? 'bg-white/[0.09] text-white font-bold'
      : 'bg-[var(--manara-accent-soft)] text-[var(--manara-accent)] font-bold';

  const idleRow = isQuran
    ? darkMode
      ? 'text-[#FAF6EC]/78 hover:bg-white/[0.06] hover:text-white font-semibold'
      : 'text-[#284738] hover:bg-[#F3ECE0] hover:text-[#0B2E1E] font-semibold'
    : darkMode
      ? 'text-slate-300 hover:bg-white/[0.06] hover:text-white font-semibold'
      : 'text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 font-semibold';

  const userPoints = Number(user?.points || 0);
  const rankLabel =
    userPoints >= 1000
      ? 'متفوق ذهبي'
      : userPoints >= 350
        ? 'ممتاز'
        : userPoints >= 100
          ? 'متقدم'
          : 'طالب نشط';
  const avatarSrc = sanitizeMediaSrc(user?.avatarUrl);
  const userInitial = Array.from(String(user?.displayName || 'ط'))[0] || 'ط';

  const pillarDefs: Array<{
    key: MainSectionKey;
    nav: SidebarNavKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'education', nav: 'dashboard', label: 'الدراسة', icon: GraduationCap },
    { key: 'quran', nav: 'quran', label: 'القرآن', icon: BookMarked },
    { key: 'files', nav: 'files', label: 'المكتبة', icon: FolderOpen },
    { key: 'games', nav: 'games', label: 'الألعاب', icon: Gamepad2 },
  ];
  const pillarItems = pillarDefs.filter((p) => sectionKeys.has(p.key));

  const studyDefs: Array<{
    id: SidebarNavKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    show: boolean;
  }> = [
    { id: 'dashboard', label: 'الرئيسية', icon: Home, show: true },
    { id: 'courses', label: 'الكورسات والمناهج', icon: Layers, show: sectionKeys.has('education') },
    { id: 'assignments', label: 'الواجبات', icon: ClipboardList, show: sectionKeys.has('education') },
    { id: 'exams', label: 'الامتحانات', icon: FileCheck2, show: sectionKeys.has('files') },
    { id: 'certificates', label: 'الأكاديمية والتركيز', icon: Trophy, show: sectionKeys.has('education') },
  ];
  const studyItems = studyDefs.filter((item) => item.show);

  const communityItems: Array<{
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    show: boolean;
    onClick: () => void;
    onPrefetch?: () => void;
  }> = [
    {
      id: 'chat',
      label: 'غرف الدردشة',
      icon: MessageCircle,
      show: true,
      onClick: () => {
        onOpenCommunity('chats', 'conv_public_study');
        onCloseMobile();
      },
      onPrefetch: onPrefetchCommunity,
    },
    {
      id: 'posts',
      label: 'ساحة المنشورات',
      icon: Globe,
      show: true,
      onClick: () => {
        onOpenCommunity('posts');
        onCloseMobile();
      },
      onPrefetch: onPrefetchCommunity,
    },
    {
      id: 'support',
      label: 'الدعم المباشر',
      icon: Headphones,
      show: true,
      onClick: () => {
        onOpenSupport();
        onCloseMobile();
      },
      onPrefetch: onPrefetchSupport,
    },
    {
      id: 'city',
      label: 'المدينة الرقمية',
      icon: Compass,
      show: true,
      onClick: () => {
        onOpenDigitalCity(user?.aiId);
        onCloseMobile();
      },
    },
    {
      id: 'ai',
      label: 'المساعد الذكي',
      icon: Sparkles,
      show: aiEnabled,
      onClick: () => {
        onOpenAi();
        onCloseMobile();
      },
    },
  ].filter((item) => item.show);

  const renderPanelContent = (compact: boolean, isMobile: boolean) => (
    <div
      className={`flex h-full flex-col overflow-hidden rounded-2xl border shadow-[0_1px_3px_rgba(15,23,42,0.05)] ${
        isMobile ? 'rounded-none rounded-l-2xl border-y-0 border-r-0 shadow-2xl' : ''
      } ${shellSurface}`}
    >
      {/* 1. Brand Header + Rail Collapse */}
      <div
        className={`flex h-[68px] shrink-0 items-center border-b ${dividerClass} ${
          compact ? 'justify-center px-2' : 'justify-between gap-2 px-4'
        }`}
      >
        {!compact && (
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex min-w-0 items-center gap-3 text-right transition-opacity hover:opacity-90"
          >
            <ManaraCrest isQuran={isQuran} />
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[15px] font-extrabold">{platformName}</div>
              <div className={`truncate text-[11px] font-medium ${mutedText}`}>
                الثانية باكالوريا
              </div>
            </div>
          </button>
        )}

        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${subtleSurface}`}
            aria-label="إغلاق القائمة"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapsed}
            className={`hidden lg:flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${subtleSurface}`}
            title={compact ? 'توسيع الشريط الجانبي' : 'طيّ الشريط الجانبي'}
            aria-label={compact ? 'توسيع الشريط الجانبي' : 'طيّ الشريط الجانبي'}
          >
            {compact ? (
              <PanelRightOpen className="h-4 w-4" />
            ) : (
              <PanelRightClose className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {/* 2. Quick Command Search Trigger */}
      <div className={`shrink-0 px-3 pt-3 ${compact ? 'pb-2' : 'pb-1'}`}>
        {compact ? (
          <button
            type="button"
            onClick={onOpenSearch}
            title="البحث الشامل (Ctrl+K)"
            aria-label="البحث الشامل"
            className={`mx-auto flex h-10 w-10 items-center justify-center rounded-xl border transition ${subtleSurface}`}
          >
            <Search className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onOpenSearch();
              if (isMobile) onCloseMobile();
            }}
            className={`flex h-10 w-full items-center justify-between gap-2 rounded-xl border px-3 text-xs font-medium transition ${subtleSurface}`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <Search className="h-3.5 w-3.5 shrink-0 opacity-70" />
              <span className="truncate opacity-80">ابحث في المنصة...</span>
            </span>
            <kbd
              className={`font-code-ltr hidden sm:inline-block shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium opacity-70 ${
                darkMode ? 'bg-white/10' : 'bg-white border border-slate-200'
              }`}
            >
              ⌘K
            </kbd>
          </button>
        )}
      </div>

      {/* Scrollable Navigation Body */}
      <nav
        aria-label="أقسام المنصة"
        className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-3 space-y-5"
      >
        {/* 3. Spatial 2x2 Core Pillars Hub */}
        <div>
          {!compact && (
            <div className={`mb-2 px-1 text-[11px] font-bold ${mutedText}`}>
              الأقسام الرئيسية
            </div>
          )}
          <div className={compact ? 'flex flex-col items-center gap-2' : 'grid grid-cols-2 gap-2'}>
            {pillarItems.map((pillar) => {
              const Icon = pillar.icon;
              const active = activeSection === pillar.key;
              return (
                <button
                  key={pillar.key}
                  type="button"
                  onPointerEnter={() => onPrefetchSection?.(pillar.nav)}
                  onClick={() => onNavigate(pillar.nav)}
                  title={pillar.label}
                  className={
                    compact
                      ? `flex h-11 w-11 items-center justify-center rounded-xl border transition ${
                          active
                            ? `${activeAccentBg} border-transparent shadow-sm`
                            : `${subtleSurface}`
                        }`
                      : `flex min-h-[66px] flex-col items-start justify-between rounded-xl border p-3 text-right transition ${
                          active
                            ? `${activeAccentBg} border-transparent shadow-sm`
                            : subtleSurface
                        }`
                  }
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  {!compact && (
                    <span className="mt-2 truncate w-full text-xs font-extrabold leading-none">
                      {pillar.label}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Academic Path Group */}
        <div>
          {!compact && (
            <button
              type="button"
              onClick={() => setStudyGroupOpen((v) => !v)}
              className={`mb-1.5 flex w-full items-center justify-between px-1.5 py-1 text-[11px] font-bold transition hover:opacity-100 ${mutedText}`}
            >
              <span>المسار الدراسي</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-150 ${
                  studyGroupOpen ? 'rotate-0' : 'rotate-90'
                }`}
              />
            </button>
          )}
          {(compact || studyGroupOpen) && (
            <div className="space-y-0.5">
              {studyItems.map((item) => {
                const Icon = item.icon;
                const active = activeNavKey === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onPointerEnter={() => onPrefetchSection?.(item.id)}
                    onClick={() => onNavigate(item.id)}
                    title={item.label}
                    className={`group flex w-full items-center rounded-xl text-[13px] transition min-h-[40px] whitespace-nowrap ${
                      compact ? 'justify-center px-0' : 'justify-between gap-2.5 px-3 text-right'
                    } ${active ? activeSoftRow : idleRow}`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={`h-[17px] w-[17px] shrink-0 transition-opacity ${
                          active ? 'opacity-100' : 'opacity-70 group-hover:opacity-100'
                        }`}
                      />
                      {!compact && <span className="truncate">{item.label}</span>}
                    </span>
                    {!compact && active && (
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          isQuran && !darkMode
                            ? 'bg-[#0F5132]'
                            : isQuran && darkMode
                              ? 'bg-[#D4AF37]'
                              : 'bg-[var(--manara-accent)]'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 5. Community & Support Group */}
        <div className={`border-t pt-4 ${dividerClass}`}>
          {!compact && (
            <button
              type="button"
              onClick={() => setCommunityGroupOpen((v) => !v)}
              className={`mb-1.5 flex w-full items-center justify-between px-1.5 py-1 text-[11px] font-bold transition hover:opacity-100 ${mutedText}`}
            >
              <span>المجتمع والتواصل</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-150 ${
                  communityGroupOpen ? 'rotate-0' : 'rotate-90'
                }`}
              />
            </button>
          )}
          {(compact || communityGroupOpen) && (
            <div className="space-y-0.5">
              {communityItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onPointerEnter={item.onPrefetch}
                    onClick={item.onClick}
                    title={item.label}
                    className={`group flex w-full items-center rounded-xl text-[13px] transition min-h-[40px] whitespace-nowrap ${
                      compact ? 'justify-center px-0' : 'gap-2.5 px-3 text-right'
                    } ${idleRow}`}
                  >
                    <Icon className="h-[17px] w-[17px] shrink-0 opacity-70 transition-opacity group-hover:opacity-100" />
                    {!compact && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}

              {hasCustomPages && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenCustomPages();
                    onCloseMobile();
                  }}
                  title="صفحات وروابط"
                  className={`group flex w-full items-center rounded-xl text-[13px] transition min-h-[40px] whitespace-nowrap ${
                    compact ? 'justify-center px-0' : 'gap-2.5 px-3 text-right'
                  } ${idleRow}`}
                >
                  <Globe className="h-[17px] w-[17px] shrink-0 opacity-70 transition-opacity group-hover:opacity-100" />
                  {!compact && <span className="truncate">صفحات وروابط</span>}
                </button>
              )}
            </div>
          )}
        </div>

        {/* 6. Staff Studio Dock (Only for Staff & Admins) */}
        {(isStaff || isPrivilegedAdmin) && (
          <div className={`border-t pt-4 space-y-2 ${dividerClass}`}>
            {!compact && (
              <div className={`px-1.5 text-[11px] font-bold ${mutedText}`}>
                أدوات الإدارة
              </div>
            )}

            {isStaff && (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    if (compact) {
                      onLaunchPublish(activeSection === 'files' ? 'file' : 'course');
                    } else {
                      setPublishOpen((v) => !v);
                    }
                  }}
                  title="إضافة محتوى جديد"
                  className={`flex w-full items-center rounded-xl border text-xs font-extrabold transition min-h-[40px] whitespace-nowrap ${
                    compact ? 'justify-center px-0' : 'justify-between px-3'
                  } ${subtleSurface}`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Plus className="h-4 w-4 shrink-0" />
                    {!compact && <span className="truncate">إضافة محتوى</span>}
                  </span>
                  {!compact && (
                    <ChevronDown
                      className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                        publishOpen ? 'rotate-180' : ''
                      }`}
                    />
                  )}
                </button>

                {!compact && publishOpen && (
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    {[
                      { kind: 'course' as const, label: 'كورس', icon: GraduationCap },
                      { kind: 'file' as const, label: 'ملف', icon: Upload },
                      { kind: 'exam' as const, label: 'امتحان', icon: FilePlus2 },
                    ].map((act) => {
                      const ActIcon = act.icon;
                      return (
                        <button
                          key={act.kind}
                          type="button"
                          onClick={() => {
                            setPublishOpen(false);
                            onLaunchPublish(act.kind);
                          }}
                          className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2.5 text-[11px] font-bold transition ${subtleSurface}`}
                        >
                          <ActIcon className="h-4 w-4 shrink-0" />
                          <span>{act.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {isPrivilegedAdmin && (
              <button
                type="button"
                onPointerEnter={onPrefetchAdmin}
                onClick={() => {
                  onOpenAdmin();
                  onCloseMobile();
                }}
                title="لوحة التحكم"
                className={`flex w-full items-center rounded-xl text-[13px] font-bold transition min-h-[40px] whitespace-nowrap ${
                  compact ? 'justify-center px-0' : 'gap-2.5 px-3 text-right'
                } ${
                  darkMode
                    ? 'bg-amber-500/12 text-amber-300 hover:bg-amber-500/20'
                    : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                }`}
              >
                <Crown className="h-[17px] w-[17px] shrink-0" />
                {!compact && <span className="truncate">لوحة التحكم</span>}
              </button>
            )}
          </div>
        )}
      </nav>

      {/* 7. Grounded User Identity & Utility Dock */}
      <div className={`shrink-0 border-t p-3 ${dividerClass}`}>
        {user ? (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => {
                onOpenDigitalCity(user.aiId);
                onCloseMobile();
              }}
              title={`${user.displayName} · ${rankLabel}`}
              className={`flex w-full items-center rounded-xl p-2 text-right transition ${
                compact ? 'justify-center' : 'gap-2.5'
              } ${
                darkMode
                  ? 'hover:bg-white/[0.06]'
                  : 'hover:bg-slate-100'
              }`}
            >
              <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-xl bg-[var(--manara-accent)] text-white flex items-center justify-center text-sm font-extrabold">
                {avatarSrc ? (
                  <img
                    src={avatarSrc}
                    alt={user.displayName}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  userInitial
                )}
              </div>
              {!compact && (
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="truncate text-[13px] font-extrabold">
                    {user.displayName}
                  </div>
                  <div className={`mt-0.5 truncate text-[11px] tabular-nums ${mutedText}`}>
                    {rankLabel} · {userPoints} نقطة
                  </div>
                </div>
              )}
            </button>

            <div
              className={
                compact
                  ? 'flex flex-col items-center gap-1'
                  : 'grid grid-cols-3 gap-1.5'
              }
            >
              <button
                type="button"
                onClick={onToggleDarkMode}
                title={darkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
                aria-label={darkMode ? 'تبديل للوضع النهاري' : 'تبديل للوضع الليلي'}
                className={`flex items-center justify-center gap-1 rounded-xl border h-9 text-[11px] font-bold transition ${
                  compact ? 'w-10' : ''
                } ${subtleSurface}`}
              >
                {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                {!compact && <span>{darkMode ? 'نهاري' : 'ليلي'}</span>}
              </button>

              <button
                type="button"
                onClick={() => {
                  onOpenSettings();
                  onCloseMobile();
                }}
                title="الإعدادات"
                aria-label="الإعدادات"
                className={`flex items-center justify-center gap-1 rounded-xl border h-9 text-[11px] font-bold transition ${
                  compact ? 'w-10' : ''
                } ${subtleSurface}`}
              >
                <Settings className="h-3.5 w-3.5" />
                {!compact && <span>إعدادات</span>}
              </button>

              <button
                type="button"
                onClick={onLogout}
                title="تسجيل الخروج"
                aria-label="تسجيل الخروج"
                className={`flex items-center justify-center gap-1 rounded-xl border h-9 text-[11px] font-bold transition ${
                  compact ? 'w-10' : ''
                } ${
                  darkMode
                    ? 'border-rose-500/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                    : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                }`}
              >
                <LogOut className="h-3.5 w-3.5" />
                {!compact && <span>خروج</span>}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              onOpenAuth();
              onCloseMobile();
            }}
            className={`flex w-full items-center justify-center gap-2 rounded-xl h-10 text-xs font-extrabold transition ${activeAccentBg}`}
          >
            <LogIn className="h-4 w-4 shrink-0" />
            {!compact && <span>تسجيل الدخول</span>}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Persistent Floating Inset Desktop Sidebar (Right-anchored RTL) */}
      <aside
        aria-label="الشريط الجانبي للمنصة"
        className={`hidden lg:flex shrink-0 flex-col sticky top-0 h-screen ps-3 pe-0 py-3 z-30 transition-[width] duration-150 ${
          collapsed ? 'w-[86px]' : 'w-[272px]'
        }`}
      >
        {renderPanelContent(collapsed, false)}
      </aside>

      {/* Mobile Slide-Over Sheet */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/65"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            aria-label="قائمة التنقل الجانبية"
            className="relative z-10 h-full w-[280px] max-w-[86vw]"
          >
            {renderPanelContent(false, true)}
          </aside>
        </div>
      )}
    </>
  );
}
