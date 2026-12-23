import { useState } from 'react';
import { Crown, Eye, KeyRound, Moon, RefreshCw, Settings, Sun, Trash2, X } from 'lucide-react';
import { apiFetch, clearClientCache, setSessionToken } from '../lib/api';
import { BAC_TRACKS, type RolePermissions, type UserProfile } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  accentTheme?: 'royal' | 'emerald' | 'gold' | 'violet';
  onAccentThemeChange?: (theme: 'royal' | 'emerald' | 'gold' | 'violet') => void;
  onUserUpdated: (u: UserProfile, permissions?: RolePermissions) => void;
  onOpenCommunityHelp: () => void;
}

export default function SettingsModal({
  open,
  onClose,
  user,
  darkMode,
  onToggleDarkMode,
  accentTheme = 'royal',
  onAccentThemeChange,
  onUserUpdated,
  onOpenCommunityHelp,
}: Props) {
  const [pin, setPin] = useState('');
  const [ownerUpgradePin, setOwnerUpgradePin] = useState('');
  const [privacy, setPrivacy] = useState<'public' | 'friends' | 'private'>(user?.privacyLevel || 'public');
  const [wirdTime, setWirdTime] = useState(user?.wirdReminderTime || '06:00');
  const [bacTrack, setBacTrack] = useState(user?.bacTrack || 'العلوم الفيزيائية');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  if (!open) return null;

  const savePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      await apiFetch('/api/platform/auth/set-pin', {
        method: 'POST',
        body: JSON.stringify({ pin }),
      });
      setPin('');
      setMsg('تم حفظ رمز الدخول (PIN) الخاص بمعرف AI ID بنجاح.');
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const handleOwnerPinUpgrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerUpgradePin.trim()) return;
    setMsg('');
    setErr('');
    try {
      const res = await apiFetch<{ user: UserProfile; permissions: RolePermissions; sessionToken?: string }>(
        '/api/platform/auth/owner-pin-upgrade',
        {
          method: 'POST',
          body: JSON.stringify({ pin: ownerUpgradePin.trim() }),
        }
      );
      if (res.sessionToken) setSessionToken(res.sessionToken);
      setOwnerUpgradePin('');
      onUserUpdated(res.user, res.permissions);
      setMsg('تم التحقق من رمز المالك وتفعيل صلاحيات النشر والإدارة الكاملة للجلسة.');
    } catch (e: any) {
      setErr(e.message || 'تعذر تفعيل جلسة المالك.');
    }
  };

  const savePreferences = async () => {
    if (!user) return;
    setMsg('');
    setErr('');
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/platform/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ privacyLevel: privacy, wirdReminderTime: wirdTime, bacTrack }),
      });
      onUserUpdated(res.user);
      setMsg('تم حفظ تفضيلات الخصوصية والتذكير اليومي.');
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const clearCache = () => {
    clearClientCache();
    setMsg('تم تنظيف الذاكرة المؤقتة للتطبيق بنجاح.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Settings className="h-5 w-5 text-slate-700 dark:text-slate-300" />
            <h2 className="text-lg font-bold">إعدادات المنصة والحساب</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[80vh] space-y-5 overflow-y-auto p-5">
          {msg && (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
              {msg}
            </div>
          )}
          {err && (
            <div className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
              {err}
            </div>
          )}

          {/* Theme Mode */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="flex items-center gap-3">
              {darkMode ? <Moon className="h-5 w-5 text-amber-400" /> : <Sun className="h-5 w-5 text-amber-600" />}
              <div>
                <div className="text-sm font-bold">الوضع الليلي / النهاري</div>
                <div className="text-xs text-slate-500">تبديل مظهر النوافذ بما يتناسب مع الإضاءة</div>
              </div>
            </div>
            <button
              onClick={onToggleDarkMode}
              className="rounded-lg bg-manara-accent px-4 py-2 text-xs font-semibold text-white"
            >
              {darkMode ? 'تفعيل النهاري' : 'تفعيل الليلي'}
            </button>
          </div>

          {/* Platform Accent Palette Switcher */}
          {onAccentThemeChange && (
            <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800 space-y-3">
              <div>
                <div className="text-sm font-bold">سمة المنصة الرئيسية</div>
                <div className="text-xs text-slate-500">اختر لوحة الألوان المفضلة لديك في كل أقسام المنصة والواجهة ثلاثية الأبعاد</div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {([
                  { id: 'royal', label: 'كحلي ملكي', color: '#0F766E' },
                  { id: 'emerald', label: 'زمردي قرآني', color: '#059669' },
                  { id: 'gold', label: 'ذهبي فاخر', color: '#C89B3C' },
                  { id: 'violet', label: 'كوني بنفسجي', color: '#7C3AED' },
                ] as const).map((th) => {
                  const active = accentTheme === th.id;
                  return (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => onAccentThemeChange(th.id)}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        active
                          ? 'border-slate-900 bg-slate-100 text-slate-900 dark:border-white dark:bg-white/10 dark:text-white'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-white/5'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full shrink-0 border border-black/10"
                        style={{ backgroundColor: th.color }}
                      />
                      <span className="truncate">{th.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Privacy & Wird Reminder */}
          {user && (
            <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Eye className="h-4 w-4 text-emerald-600" />
                <span>إعدادات الخصوصية وموعد الورد القرآني</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-slate-500">ظهور المدينة الرقمية</label>
                  <select
                    value={privacy}
                    onChange={(e) => setPrivacy(e.target.value as any)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="public">عام (للجميع)</option>
                    <option value="friends">الأصدقاء فقط</option>
                    <option value="private">خاص</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-500">تذكير الورد اليومي</label>
                  <input
                    type="time"
                    value={wirdTime}
                    onChange={(e) => setWirdTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs text-slate-500">مسلك الثانية باكالوريا</label>
                  <select
                    value={bacTrack}
                    onChange={(e) => setBacTrack(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  >
                    {BAC_TRACKS.map((tr) => (
                      <option key={tr} value={tr}>
                        {tr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                onClick={savePreferences}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                حفظ التفضيلات
              </button>
            </div>
          )}

          {/* AI ID PIN Management */}
          {user && (
            <form onSubmit={savePin} className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex items-center gap-2 text-sm font-bold">
                <KeyRound className="h-4 w-4 text-amber-600" />
                <span>رمز الدخول السريع لنظام AI ID ({user.aiId})</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="أدخل رمز PIN (4 خانات فأكثر)"
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-emerald-700"
                >
                  حفظ الرمز
                </button>
              </div>
            </form>
          )}

          {/* Owner PIN Session Switcher (if logged into another account when Google is blocked) */}
          {user && user.tier !== 1 && (
            <form onSubmit={handleOwnerPinUpgrade} className="space-y-2.5 rounded-xl border border-amber-300/70 bg-amber-50/50 p-4 dark:border-amber-700/50 dark:bg-amber-950/20">
              <div className="flex items-center gap-2 text-sm font-bold text-amber-800 dark:text-amber-300">
                <Crown className="h-4 w-4" />
                <span>ترقية الجلسة لحساب المالك (عند تعذر Google OAuth)</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                إذا كنت مالك المنصة وتستخدم جلسة مؤقتة، أدخل رمز أمان المالك لتفعيل صلاحيات رفع ونشر المحتوى.
              </p>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={ownerUpgradePin}
                  onChange={(e) => setOwnerUpgradePin(e.target.value)}
                  placeholder="رمز أمان المالك الرئيسي..."
                  className="flex-1 rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm dark:border-amber-700/60 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-amber-500 hover:bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 whitespace-nowrap"
                >
                  تفعيل المالك
                </button>
              </div>
            </form>
          )}

          {/* Cache & Help */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <button
              onClick={clearCache}
              className="flex items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Trash2 className="h-4 w-4 text-rose-500" />
              <span>تنظيف ذاكرة التخزين المؤقت</span>
            </button>
            <button
              onClick={() => {
                onClose();
                onOpenCommunityHelp();
              }}
              className="flex items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-4 w-4 text-emerald-600" />
              <span>مركز الدعم الفني المباشر</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
