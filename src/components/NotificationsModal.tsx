import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  BookOpen,
  Check,
  CheckCheck,
  Headphones,
  Megaphone,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  fetchNotificationsFromFirestore,
  hasVerifiedFirebaseAuth,
  markAllNotificationsReadInFirestore,
  markNotificationReadInFirestore,
  subscribeNotificationsFromFirestore,
} from '../lib/firestoreSync';
import type { MainSectionKey, NotificationItem, PlatformBanner, PlatformConfig, UserProfile } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  announcements: PlatformConfig['announcements'];
  banners?: PlatformBanner[];
  onUnreadCountChange: (count: number) => void;
  onNavigate?: (target: MainSectionKey | 'support' | 'community') => void;
}

type FilterKey = 'all' | 'unread' | 'academic' | 'admin' | 'support';

export default function NotificationsModal({
  open,
  onClose,
  user,
  announcements,
  banners = [],
  onUnreadCountChange,
  onNavigate,
}: Props) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<FilterKey>('all');

  const mergeAndSet = (fsItems: NotificationItem[], apiItems: NotificationItem[]) => {
    const map = new Map<string, NotificationItem>();
    for (const n of [...fsItems, ...apiItems]) {
      if (n?.id) map.set(n.id, n);
    }
    const sorted = Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    setNotifications(sorted);
    onUnreadCountChange(sorted.filter((n) => !n.isRead).length);
  };

  useEffect(() => {
    if (!open || !user?.uid) return;
    let active = true;
    setLoading(true);
    let latestApi: NotificationItem[] = [];
    let latestFs: NotificationItem[] = [];

    Promise.all([
      apiFetch<any>('/api/platform/community/overview').catch(() => ({ notifications: [] })),
      hasVerifiedFirebaseAuth() ? fetchNotificationsFromFirestore(user.uid).catch(() => []) : Promise.resolve([]),
    ])
      .then(([res, fs]) => {
        if (!active) return;
        latestApi = Array.isArray(res?.notifications) ? res.notifications : [];
        latestFs = Array.isArray(fs) ? fs : [];
        mergeAndSet(latestFs, latestApi);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsub = hasVerifiedFirebaseAuth()
      ? subscribeNotificationsFromFirestore(user.uid, (fsItems) => {
          if (!active) return;
          latestFs = fsItems;
          mergeAndSet(latestFs, latestApi);
        })
      : () => {};

    return () => {
      active = false;
      unsub();
    };
  }, [open, user?.uid]);

  const unreadCount = useMemo(() => notifications.filter((n) => !n.isRead).length, [notifications]);

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === 'unread') return !n.isRead;
      if (filter === 'academic') return ['exam', 'assignment', 'course', 'education'].includes(String(n.category || ''));
      if (filter === 'admin') return ['broadcast', 'admin', 'system', 'general'].includes(String(n.category || 'general'));
      if (filter === 'support') return ['support', 'report', 'social'].includes(String(n.category || ''));
      return true;
    });
  }, [notifications, filter]);

  const activeBanners = useMemo(() => banners.filter((b) => b.isActive !== false), [banners]);

  if (!open) return null;

  const markSingleRead = async (notif: NotificationItem) => {
    if (!notif.isRead) {
      setNotifications((prev) => {
        const next = prev.map((x) => (x.id === notif.id ? { ...x, isRead: true } : x));
        onUnreadCountChange(next.filter((x) => !x.isRead).length);
        return next;
      });
      await apiFetch(`/api/platform/community/notifications/${notif.id}/read`, { method: 'PATCH' }).catch(() => {});
      if (hasVerifiedFirebaseAuth()) {
        markNotificationReadInFirestore(notif.id).catch(() => {});
      }
    }
  };

  const handleNotificationClick = async (notif: NotificationItem) => {
    await markSingleRead(notif);
    if (notif.linkSection && notif.linkSection !== 'all' && onNavigate) {
      onNavigate(notif.linkSection as MainSectionKey | 'support' | 'community');
      onClose();
    }
  };

  const markAllRead = async () => {
    const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.id);
    if (unreadIds.length === 0) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    onUnreadCountChange(0);
    await apiFetch('/api/platform/community/notifications/read-all', { method: 'POST' }).catch(() => {});
    if (hasVerifiedFirebaseAuth()) {
      markAllNotificationsReadInFirestore(unreadIds).catch(() => {});
    }
  };

  const categoryIcon = (cat?: string, priority?: string) => {
    if (priority === 'urgent') return <AlertCircle className="h-4 w-4 text-rose-500" />;
    if (cat === 'support' || cat === 'report') return <Headphones className="h-4 w-4 text-sky-500" />;
    if (cat === 'exam' || cat === 'assignment' || cat === 'course') return <BookOpen className="h-4 w-4 text-[#0F766E] dark:text-[#14B8A6]" />;
    if (cat === 'broadcast' || cat === 'admin') return <ShieldCheck className="h-4 w-4 text-amber-500" />;
    return <Bell className="h-4 w-4 text-slate-500 dark:text-slate-400" />;
  };

  const filterTabs: Array<{ id: FilterKey; label: string }> = [
    { id: 'all', label: 'الكل' },
    { id: 'unread', label: `غير مقروء (${unreadCount})` },
    { id: 'academic', label: 'أكاديمي' },
    { id: 'support', label: 'الدعم والمجتمع' },
    { id: 'admin', label: 'إداري' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060E1F]/70 p-4 backdrop-blur-sm">
      <div className="animate-modal-pop flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-[#11151B] shadow-2xl dark:border-white/10 dark:bg-[#0D1016] dark:text-slate-100">
        {/* Clean Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-white/10">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#0F766E] dark:bg-blue-500/15 dark:text-[#5EEAD4]">
              <Bell className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-extrabold">مركز الإشعارات والتنبيهات</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                {unreadCount > 0 ? `${unreadCount} إشعار غير مقروء` : 'جميع الإشعارات مقروءة'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {user && unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="flex items-center gap-1.5 rounded-xl bg-[#EFF6FF] hover:bg-blue-100 px-3 py-1.5 text-xs font-bold text-[#0F766E] dark:bg-blue-500/15 dark:text-[#5EEAD4] dark:hover:bg-blue-500/25 transition"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>تحديد الكل كمقروء</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10 transition"
              aria-label="إغلاق"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter Segmented Strip */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50/70 px-5 py-2 dark:border-white/10 dark:bg-[#081224]">
          {filterTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition ${
                filter === t.id
                  ? 'bg-[#0F766E] text-white'
                  : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-white/10'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {(activeBanners.length > 0 || announcements.length > 0) && filter === 'all' && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-extrabold text-amber-700 dark:text-amber-400">
                <Megaphone className="h-3.5 w-3.5" />
                <span>البانرات والإعلانات الرسمية</span>
              </div>
              {activeBanners.slice(0, 3).map((b) => (
                <div
                  key={b.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-blue-200/80 bg-[#EFF6FF]/60 p-3.5 dark:border-[#0F766E]/25 dark:bg-blue-950/30"
                >
                  <div className="min-w-0">
                    <div dir="auto" className="text-xs font-extrabold bidi-safe">
                      {b.title}
                    </div>
                    <p dir="auto" className="mt-1 text-xs text-slate-600 dark:text-slate-300 bidi-safe">
                      {b.body}
                    </p>
                  </div>
                  {b.ctaLabel && b.linkSection && onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(b.linkSection as MainSectionKey | 'support' | 'community');
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E] px-2.5 py-1 text-[11px] font-bold text-white shrink-0"
                    >
                      <span>{b.ctaLabel}</span>
                      <ArrowLeft className="h-3 w-3" />
                    </button>
                  )}
                </div>
              ))}
              {announcements.slice(0, 2).map((ann) => (
                <div
                  key={ann.id}
                  className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 dark:border-amber-700/40 dark:bg-amber-950/30"
                >
                  <div dir="auto" className="text-xs font-extrabold bidi-safe">{ann.title}</div>
                  <p dir="auto" className="mt-1 text-xs text-slate-700 dark:text-slate-300 bidi-safe">{ann.body}</p>
                  <div className="mt-1.5 text-[11px] text-slate-500">
                    {ann.authorName} · {new Date(ann.createdAt).toLocaleDateString('ar-EG')}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div>
            <h3 className="mb-2.5 text-xs font-bold text-slate-500 dark:text-slate-400">
              سجل التنبيهات ({filteredNotifications.length})
            </h3>
            {loading ? (
              <div className="py-10 text-center text-xs text-slate-500">جاري تحميل التنبيهات...</div>
            ) : !user ? (
              <div className="rounded-xl border border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-white/10">
                سجّل الدخول لعرض تنبيهات الدروس والاختبارات والدعم الفني.
              </div>
            ) : filteredNotifications.length === 0 ? (
              <div className="rounded-xl border border-slate-200 py-10 text-center text-xs text-slate-500 dark:border-white/10">
                لا توجد إشعارات ضمن هذا التصنيف حالياً.
              </div>
            ) : (
              <div className="space-y-2">
                {filteredNotifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => handleNotificationClick(n)}
                    className={`group flex items-start justify-between gap-3 rounded-xl border p-3.5 transition ${
                      n.linkSection && n.linkSection !== 'all' ? 'cursor-pointer' : ''
                    } ${
                      n.isRead
                        ? 'border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-[#081224] dark:hover:border-white/20'
                        : 'border-blue-300 bg-[#EFF6FF]/75 hover:border-blue-400 dark:border-sky-500/40 dark:bg-blue-950/35'
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-white/8">
                        {categoryIcon(n.category, n.priority)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {!n.isRead && <span className="h-2 w-2 rounded-full bg-[#0F766E] shrink-0" />}
                          <span dir="auto" className="text-xs font-extrabold bidi-safe truncate">
                            {n.title}
                          </span>
                          {n.priority === 'urgent' && (
                            <span className="rounded bg-rose-600/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-300">
                              عاجل
                            </span>
                          )}
                        </div>
                        {n.body && (
                          <p dir="auto" className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300 bidi-safe">
                            {n.body}
                          </p>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                          {n.senderName && <span>{n.senderName} ·</span>}
                          <span>{new Date(n.createdAt).toLocaleString('ar-EG')}</span>
                          {n.linkSection && n.linkSection !== 'all' && onNavigate && (
                            <span className="inline-flex items-center gap-0.5 font-bold text-[#0F766E] dark:text-[#14B8A6]">
                              <span>فتح القسم</span>
                              <ArrowLeft className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          markSingleRead(n);
                        }}
                        title="تحديد كمقروء"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-blue-100 hover:text-[#0F766E] dark:hover:bg-white/10 dark:hover:text-sky-300 shrink-0"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
