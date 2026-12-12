import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Megaphone, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { PlatformConfig, UserProfile } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  announcements: PlatformConfig['announcements'];
  onUnreadCountChange: (count: number) => void;
}

export default function NotificationsModal({
  open,
  onClose,
  user,
  announcements,
  onUnreadCountChange,
}: Props) {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<any>('/api/platform/community/overview');
      const list = data.notifications || [];
      setNotifications(list);
      onUnreadCountChange(list.filter((n: any) => !n.isRead).length);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) load();
  }, [open, user?.uid]);

  if (!open) return null;

  const markAllRead = async () => {
    try {
      await apiFetch('/api/platform/community/notifications/read-all', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      onUnreadCountChange(0);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Bell className="h-5 w-5 text-amber-600" />
            <h2 className="text-lg font-bold">مركز الإشعارات والتنبيهات</h2>
          </div>
          <div className="flex items-center gap-2">
            {user && notifications.some((n) => !n.isRead) && (
              <button
                onClick={markAllRead}
                className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>تحديد الكل كمقروء</span>
              </button>
            )}
            <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {announcements.length > 0 && (
            <div className="space-y-2">
              <h3 className="flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-400">
                <Megaphone className="h-4 w-4" />
                <span>الإعلانات الرسمية للمنصة</span>
              </h3>
              {announcements.map((ann) => (
                <div key={ann.id} className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 dark:border-amber-800/60 dark:bg-amber-950/30">
                  <div className="font-bold text-sm">{ann.title}</div>
                  <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">{ann.body}</p>
                  <div className="mt-1.5 text-[11px] text-slate-500">
                    {ann.authorName} · {new Date(ann.createdAt).toLocaleDateString('ar-EG')}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div>
            <h3 className="mb-2 text-xs font-bold text-slate-500">إشعارات الحساب الشخصية</h3>
            {loading ? (
              <div className="py-6 text-center text-xs text-slate-500">جاري التحميل...</div>
            ) : !user ? (
              <div className="py-6 text-center text-xs text-slate-500">سجّل الدخول لعرض تنبيهات الواجبات والأصدقاء والتظلمات الخاصة بك.</div>
            ) : notifications.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">لا توجد إشعارات شخصية حالياً.</div>
            ) : (
              <div className="space-y-2">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-xl border p-3.5 ${
                      n.isRead
                        ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
                        : 'border-emerald-400 bg-emerald-50/70 dark:border-emerald-700 dark:bg-emerald-950/40'
                    }`}
                  >
                    <div className="text-sm font-bold">{n.title}</div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{n.body}</p>
                    <div className="mt-1 text-[11px] text-slate-400">
                      {new Date(n.createdAt).toLocaleString('ar-EG')}
                    </div>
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
