import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Info,
  Megaphone,
  Pin,
  X,
} from 'lucide-react';
import { sanitizeHttpUrl } from '../lib/urlSafety';
import type { MainSectionKey, PlatformBanner, UserProfile } from '../types';

const DISMISSED_STORAGE_KEY = 'manara_dismissed_banners_v1';

interface PlatformBannerBarProps {
  banners: PlatformBanner[];
  activeSection: MainSectionKey;
  user: UserProfile | null;
  onNavigateTarget: (target: MainSectionKey | 'support' | 'community') => void;
}

function readDismissedMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(DISMISSED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export default function PlatformBannerBar({
  banners,
  activeSection,
  user,
  onNavigateTarget,
}: PlatformBannerBarProps) {
  const [dismissed, setDismissed] = useState<Record<string, string>>(() => readDismissedMap());
  const [activeIdx, setActiveIdx] = useState(0);

  const visibleBanners = useMemo(() => {
    const nowMs = Date.now();
    return (banners || [])
      .filter((b) => {
        if (!b || b.isActive === false) return false;
        if (b.expiresAt) {
          const exp = new Date(b.expiresAt).getTime();
          if (Number.isFinite(exp) && exp < nowMs) return false;
        }
        if (b.targetSection !== 'all' && b.targetSection !== activeSection) return false;
        if (b.audience === 'teachers' && !user?.isTeacher && (user?.tier || 0) !== 1) return false;
        if (b.audience === 'moderators' && (user?.tier || 0) < 1) return false;
        if (b.audience === 'students' && (user?.isTeacher || (user?.tier || 0) >= 1)) return false;
        const stamp = String(b.updatedAt || b.createdAt || '1');
        if (b.dismissible !== false && dismissed[b.id] === stamp) return false;
        return true;
      })
      .sort((a, b) => {
        if (Boolean(b.isPinned) !== Boolean(a.isPinned)) return b.isPinned ? 1 : -1;
        const weight = { urgent: 3, warning: 2, success: 1, info: 0 };
        const diff = (weight[b.variant] || 0) - (weight[a.variant] || 0);
        if (diff !== 0) return diff;
        return new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime();
      });
  }, [banners, activeSection, user?.uid, user?.tier, user?.isTeacher, dismissed]);

  useEffect(() => {
    if (activeIdx >= visibleBanners.length) {
      setActiveIdx(0);
    }
  }, [visibleBanners.length, activeIdx]);

  if (visibleBanners.length === 0) return null;

  const current = visibleBanners[Math.min(activeIdx, visibleBanners.length - 1)];
  const safeExternalUrl = current.ctaUrl ? sanitizeHttpUrl(current.ctaUrl, false) : '';

  const dismissCurrent = () => {
    if (current.dismissible === false) return;
    const stamp = String(current.updatedAt || current.createdAt || '1');
    const next = { ...dismissed, [current.id]: stamp };
    setDismissed(next);
    try {
      localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const styleMap = {
    info: {
      wrap: 'border-blue-200/80 bg-[#EFF6FF] text-[#11151B] dark:border-[#0F766E]/25 dark:bg-[#0F1319] dark:text-slate-100',
      iconBox: 'bg-[#0F766E]/12 text-[#0A534D] dark:bg-blue-500/20 dark:text-[#5EEAD4]',
      btn: 'bg-[#0F766E] hover:bg-[#0D655E] text-white',
      Icon: Info,
    },
    success: {
      wrap: 'border-emerald-200/90 bg-emerald-50 text-emerald-950 dark:border-emerald-500/25 dark:bg-emerald-950/50 dark:text-emerald-50',
      iconBox: 'bg-emerald-600/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
      btn: 'bg-emerald-600 hover:bg-emerald-700 text-white',
      Icon: CheckCircle2,
    },
    warning: {
      wrap: 'border-amber-200/90 bg-amber-50 text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-50',
      iconBox: 'bg-amber-500/20 text-amber-800 dark:bg-amber-400/20 dark:text-amber-300',
      btn: 'bg-amber-600 hover:bg-amber-700 text-white',
      Icon: Megaphone,
    },
    urgent: {
      wrap: 'border-rose-200 bg-rose-50 text-rose-950 dark:border-rose-500/35 dark:bg-rose-950/55 dark:text-rose-50',
      iconBox: 'bg-rose-600/15 text-rose-700 dark:bg-rose-500/25 dark:text-rose-300',
      btn: 'bg-rose-600 hover:bg-rose-700 text-white',
      Icon: AlertTriangle,
    },
  } as const;

  const theme = styleMap[current.variant] || styleMap.info;
  const VariantIcon = theme.Icon;

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 pt-3 sm:px-6 lg:px-8">
      <div className={`rounded-2xl border px-3.5 py-2.5 transition-colors ${theme.wrap}`}>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${theme.iconBox}`}>
            <VariantIcon className="h-4 w-4" />
          </span>

          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
            {current.isPinned && (
              <Pin className="inline h-3 w-3 shrink-0 opacity-75 self-center" aria-hidden="true" />
            )}
            <span dir="auto" className="font-extrabold bidi-safe shrink-0">
              {current.title}:
            </span>
            <span dir="auto" className="opacity-85 bidi-safe truncate sm:whitespace-normal">
              {current.body}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {current.ctaLabel && current.linkSection && (
            <button
              type="button"
              onClick={() => onNavigateTarget(current.linkSection as MainSectionKey | 'support' | 'community')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${theme.btn}`}
            >
              <span>{current.ctaLabel}</span>
              <ArrowLeft className="h-3 w-3" />
            </button>
          )}

          {current.ctaLabel && !current.linkSection && safeExternalUrl && (
            <a
              href={safeExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${theme.btn}`}
            >
              <span>{current.ctaLabel}</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}

          {visibleBanners.length > 1 && (
            <div className="flex items-center gap-0.5 rounded-lg border border-current/15 px-1 py-0.5 text-[11px] font-mono-num">
              <button
                type="button"
                onClick={() => setActiveIdx((i) => (i - 1 + visibleBanners.length) % visibleBanners.length)}
                className="rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
                aria-label="البانر السابق"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <span className="px-1">
                {activeIdx + 1}/{visibleBanners.length}
              </span>
              <button
                type="button"
                onClick={() => setActiveIdx((i) => (i + 1) % visibleBanners.length)}
                className="rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
                aria-label="البانر التالي"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {current.dismissible !== false && (
            <button
              type="button"
              onClick={dismissCurrent}
              className="rounded-lg p-1 opacity-65 transition hover:bg-black/5 hover:opacity-100 dark:hover:bg-white/10"
              title="إخفاء البانر"
              aria-label="إخفاء البانر"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
