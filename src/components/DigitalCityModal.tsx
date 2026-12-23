import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  FileText,
  KeyRound,
  Lock,
  MessageSquare,
  QrCode,
  Search,
  Shield,
  Star,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { resolveAssetUrl } from '../lib/assets';
import { sanitizeHttpUrl, sanitizeMediaSrc } from '../lib/urlSafety';
import type { UserProfile } from '../types';

interface DigitalCityModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile | null;
  initialTargetId?: string;
  onUserUpdated: (patch: Partial<UserProfile>) => void;
}

type AccountTab = 'overview' | 'edit' | 'library' | 'explore';

export default function DigitalCityModal({
  isOpen,
  onClose,
  currentUser,
  initialTargetId,
  onUserUpdated,
}: DigitalCityModalProps) {
  const [cityData, setCityData] = useState<any>(null);
  const [qrSvgUrl, setQrSvgUrl] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [directoryUsers, setDirectoryUsers] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<AccountTab>('overview');
  const [editForm, setEditForm] = useState({ displayName: '', username: '', bio: '', privacyLevel: 'public' });
  const [pinInput, setPinInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ text: string; tone: 'info' | 'success' | 'error' } | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [saving, setSaving] = useState(false);

  const targetId = initialTargetId || currentUser?.uid || '';

  const loadCity = (id: string) => {
    if (!id) return;
    apiFetch(`/api/platform/digital-city/${encodeURIComponent(id)}`)
      .then((res) => {
        setCityData(res);
        setEditForm({
          displayName: res.profile.displayName || '',
          username: res.profile.username || '',
          bio: res.profile.bio || '',
          privacyLevel: res.profile.privacyLevel || 'public',
        });
        QRCode.toDataURL(`ALMANARA-AIID:${res.profile.aiId}`, { width: 200, margin: 1 })
          .then(setQrSvgUrl)
          .catch(() => {});
      })
      .catch((err) => setStatusMsg({ text: err.message || 'تعذر تحميل بيانات الحساب.', tone: 'error' }));
  };

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab('overview');
    setStatusMsg(null);
    if (targetId) loadCity(targetId);
    apiFetch('/api/platform/users/search?q=')
      .then((res) => setDirectoryUsers(res.users || []))
      .catch(() => {});
  }, [isOpen, targetId]);

  if (!isOpen) return null;

  const profile = cityData?.profile;
  const isSelf = Boolean(currentUser && profile?.uid === currentUser.uid);
  const avatarSrc = sanitizeMediaSrc(profile?.avatarUrl);

  const handleCopyAiId = () => {
    if (!profile?.aiId) return;
    navigator.clipboard?.writeText(profile.aiId).catch(() => {});
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch('/api/platform/users/me', {
        method: 'PATCH',
        body: JSON.stringify(editForm),
      });
      onUserUpdated(res.user);
      loadCity(currentUser.uid);
      setStatusMsg({ text: 'تم حفظ بيانات الحساب والخصوصية بنجاح.', tone: 'success' });
    } catch (err: any) {
      setStatusMsg({ text: err.message || 'تعذر حفظ التعديلات.', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim().length < 4) {
      setStatusMsg({ text: 'يرجى إدخال رمز PIN من 4 خانات على الأقل.', tone: 'error' });
      return;
    }
    setSaving(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/platform/auth/set-pin', {
        method: 'POST',
        body: JSON.stringify({ pin: pinInput }),
      });
      setPinInput('');
      setStatusMsg({ text: 'تم تحديث رمز الدخول السريع (PIN) بنجاح.', tone: 'success' });
    } catch (err: any) {
      setStatusMsg({ text: err.message || 'تعذر حفظ رمز PIN.', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const tabs: Array<{ id: AccountTab; label: string; icon: typeof Shield; show: boolean }> = [
    { id: 'overview', label: 'نظرة عامة', icon: QrCode, show: true },
    { id: 'library', label: 'الشهادات والملفات', icon: Award, show: true },
    { id: 'edit', label: 'تعديل الحساب والأمان', icon: Edit3, show: isSelf },
    { id: 'explore', label: 'استكشاف الأعضاء', icon: Users, show: true },
  ];

  const privacyLabel =
    profile?.privacyLevel === 'private'
      ? 'خاص'
      : profile?.privacyLevel === 'friends'
        ? 'الأصدقاء فقط'
        : 'عام للجميع';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90vh] overflow-hidden rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#081326] text-[#11151B] dark:text-slate-100 shadow-2xl flex flex-col"
      >
        {/* Hero Cover Header */}
        <div className="relative h-40 sm:h-48 shrink-0 bg-[#090B0E] overflow-hidden">
          <img
            src={resolveAssetUrl(profile?.coverUrl || '/src/assets/images/digital_city_cover_1797110255819.jpg')}
            alt="غلاف الحساب"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090B0E] via-[#090B0E]/60 to-[#0D2B63]/40" />

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="absolute top-4 left-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="absolute inset-x-0 bottom-0 px-5 sm:px-7 pb-5 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-4 min-w-0">
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={profile?.displayName || 'المستخدم'}
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 sm:h-20 sm:w-20 shrink-0 rounded-2xl object-cover ring-4 ring-white/20 shadow-lg bg-[#0E203E]"
                />
              ) : (
                <div className="flex h-16 w-16 sm:h-20 sm:w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0F766E] to-[#0D655E] text-2xl sm:text-3xl font-extrabold text-white ring-4 ring-white/20 shadow-lg">
                  {Array.from(String(profile?.displayName || 'م'))[0] || 'م'}
                </div>
              )}

              <div className="min-w-0 pb-0.5 text-white">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 dir="auto" className="truncate text-lg sm:text-2xl font-extrabold bidi-safe">
                    {profile?.displayName || 'حسابي في المنارة'}
                  </h2>
                  {profile?.isVerified && (
                    <CheckCircle2 className="h-5 w-5 text-sky-400 shrink-0" />
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-200/90">
                  <span dir="auto" className="bidi-safe font-medium">@{profile?.username || 'member'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{profile?.roleName || 'طالب متميز'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Lock className="h-3 w-3 opacity-80" />
                    {privacyLabel}
                  </span>
                </div>
              </div>
            </div>

            {profile && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyAiId}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-2 text-xs font-code-ltr text-white transition"
                  title="نسخ المعرف الدائم"
                >
                  {copiedId ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedId ? 'تم النسخ' : profile.aiId}</span>
                </button>

                {!isSelf && currentUser && (
                  <>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch('/api/platform/community/friends/request', {
                          method: 'POST',
                          body: JSON.stringify({ targetUid: profile.uid }),
                        });
                        setStatusMsg({ text: 'تم إرسال طلب الصداقة / المتابعة.', tone: 'success' });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] hover:bg-[#0F766E] px-3.5 py-2 text-xs font-bold text-white transition"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>متابعة</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch('/api/platform/community/friends/request', {
                          method: 'POST',
                          body: JSON.stringify({ targetUid: profile.uid, action: 'block' }),
                        });
                        setStatusMsg({ text: 'تم حظر هذا الحساب.', tone: 'info' });
                      }}
                      className="rounded-xl bg-rose-600/80 hover:bg-rose-600 px-3 py-2 text-xs font-bold text-white transition"
                    >
                      حظر
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Clean Underline Tab Bar */}
        <div className="shrink-0 bg-white dark:bg-[#0B1830] border-b border-slate-200/80 dark:border-slate-800 px-5 sm:px-7 overflow-x-auto">
          <div className="flex items-center gap-1 sm:gap-2">
            {tabs
              .filter((t) => t.show)
              .map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`flex items-center gap-2 border-b-2 px-3 py-3 text-xs sm:text-[13px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'border-[#0F766E] text-[#0F766E] dark:border-sky-400 dark:text-[#5EEAD4]'
                        : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-[#11151B] dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-6">
          {statusMsg && (
            <div
              className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-xs font-semibold ${
                statusMsg.tone === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200'
                  : statusMsg.tone === 'error'
                    ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200'
                    : 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-blue-200'
              }`}
            >
              <span>{statusMsg.text}</span>
              <button type="button" onClick={() => setStatusMsg(null)} className="underline opacity-80 hover:opacity-100">
                إغلاق
              </button>
            </div>
          )}

          {!profile ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
              <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#0F766E] border-t-transparent" />
              <span className="text-xs font-semibold">جاري تحميل بيانات الحساب...</span>
            </div>
          ) : (
            <>
              {/* OVERVIEW TAB */}
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* KPI Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="rounded-2xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-4 flex items-center gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400">
                        <Star className="h-5 w-5 fill-current" />
                      </div>
                      <div>
                        <div className="text-2xl font-extrabold tabular-nums">{profile.points || 0}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">إجمالي النقاط</div>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-4 flex items-center gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EAF2FF] dark:bg-blue-500/15 text-[#0F766E] dark:text-[#14B8A6]">
                        <Award className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="text-2xl font-extrabold tabular-nums">{profile.level || 1}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">المستوى العام</div>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-4 flex items-center gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                        <Clock className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="text-2xl font-extrabold tabular-nums">{profile.studyMinutes || 0}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">دقيقة مذاكرة</div>
                      </div>
                    </div>
                  </div>

                  {/* Digital Pass + Bio */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                    <div className="md:col-span-5 rounded-2xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 flex flex-col items-center text-center gap-3">
                      <div className="text-xs font-bold text-slate-500 dark:text-slate-400">البطاقة الرقمية للعضو</div>
                      {qrSvgUrl ? (
                        <img
                          src={qrSvgUrl}
                          alt="رمز QR للحساب"
                          className="h-36 w-36 rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white p-2 shadow-sm"
                        />
                      ) : (
                        <div className="h-36 w-36 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                          <QrCode className="h-10 w-10" />
                        </div>
                      )}
                      <div className="font-code-ltr text-base font-extrabold text-[#0F766E] dark:text-[#14B8A6] tracking-wide">
                        {profile.aiId}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-[240px]">
                        استخدم هذا المعرف للتسجيل السريع أو لمشاركة ملفك الدراسي مع زملائك.
                      </p>
                    </div>

                    <div className="md:col-span-7 space-y-5">
                      <div className="rounded-2xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-2.5">
                        <h3 className="text-sm font-extrabold">النبذة التعريفية</h3>
                        <p dir="auto" className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed bidi-safe">
                          {profile.bio || 'لم تُضف نبذة تعريفية بعد. يمكنك تحديثها من تبويب تعديل الحساب والأمان.'}
                        </p>
                      </div>

                      <div className="rounded-2xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-extrabold flex items-center gap-2">
                            <MessageSquare className="h-4 w-4 text-[#0F766E] dark:text-[#14B8A6]" />
                            <span>أحدث المشاركات</span>
                          </h3>
                          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {(cityData?.posts || []).length} مشاركة
                          </span>
                        </div>
                        {(cityData?.posts || []).length === 0 ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                            لا توجد مشاركات عامة بعد.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {(cityData.posts || []).slice(0, 4).map((p: any) => (
                              <div
                                key={p.id}
                                dir="auto"
                                className="rounded-xl bg-[#F5F5F2] dark:bg-[#081326] px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed bidi-safe"
                              >
                                {p.content}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* CERTIFICATES & FILES TAB */}
              {activeTab === 'library' && (
                <div className="space-y-5">
                  <div className="rounded-2xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                    <h3 className="text-sm font-extrabold flex items-center gap-2">
                      <Award className="h-4 w-4 text-amber-500" />
                      <span>الشارات والشهادات المحققة</span>
                    </h3>
                    {(profile.badges || []).length === 0 && (cityData?.certificates || []).length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                        أكمل الدروس والامتحانات للحصول على شارات التفوق والشهادات المعتمدة.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {(profile.badges || []).map((b: string, i: number) => (
                          <div key={`b-${i}`} className="flex items-center justify-between py-2.5 text-xs">
                            <span className="font-bold">{b}</span>
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">شارة إنجاز</span>
                          </div>
                        ))}
                        {(cityData?.certificates || []).map((c: any) => (
                          <div key={c.id} className="flex items-center justify-between py-2.5 text-xs gap-3">
                            <span className="font-bold truncate">{c.title}</span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums shrink-0">
                              شهادة · {c.scoreText}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                    <h3 className="text-sm font-extrabold flex items-center gap-2">
                      <FileText className="h-4 w-4 text-[#0F766E] dark:text-[#14B8A6]" />
                      <span>الملفات العامة ({(cityData?.files || []).length})</span>
                    </h3>
                    {(cityData?.files || []).length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                        لا توجد ملفات منشورة في هذا الحساب حالياً.
                      </p>
                    ) : (
                      <div className="grid sm:grid-cols-2 gap-3 text-xs">
                        {(cityData.files || []).map((f: any) => {
                          const safeHref = String(f.downloadUrl || '').startsWith('data:')
                            ? sanitizeMediaSrc(f.downloadUrl)
                            : (() => {
                                const cleaned = sanitizeHttpUrl(f.downloadUrl, true);
                                if (!cleaned) return '';
                                return cleaned.includes('?') ? `${cleaned}&download=1` : `${cleaned}?download=1`;
                              })();
                          return (
                            <a
                              key={f.id}
                              href={safeHref || '#'}
                              download={f.fileName || f.title}
                              onClick={(e) => {
                                if (!safeHref) e.preventDefault();
                              }}
                              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-[#F8FAFC] dark:bg-[#081326] px-4 py-3 hover:border-[#0F766E] dark:hover:border-sky-400 transition-colors"
                            >
                              <span className="font-bold truncate">{f.title}</span>
                              <span className="text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                                {Math.max(1, Math.round((f.sizeBytes || 1024) / 1024))} KB
                              </span>
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* EDIT ACCOUNT & SECURITY TAB */}
              {activeTab === 'edit' && isSelf && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                  <form
                    onSubmit={handleSaveProfile}
                    className="md:col-span-7 rounded-2xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4"
                  >
                    <h3 className="text-sm font-extrabold">البيانات الأساسية والخصوصية</h3>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">الاسم الظاهر</label>
                      <input
                        type="text"
                        dir="auto"
                        value={editForm.displayName}
                        onChange={(e) => setEditForm({ ...editForm, displayName: e.target.value })}
                        placeholder="الاسم الكامل"
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#081326] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E] dark:focus:border-sky-400 bidi-safe"
                      />
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3.5">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">اسم المستخدم</label>
                        <input
                          type="text"
                          dir="auto"
                          value={editForm.username}
                          onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                          placeholder="username"
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#081326] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E] dark:focus:border-sky-400 bidi-safe"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">مستوى الخصوصية</label>
                        <select
                          value={editForm.privacyLevel}
                          onChange={(e) => setEditForm({ ...editForm, privacyLevel: e.target.value })}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#081326] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E] dark:focus:border-sky-400"
                        >
                          <option value="public">عام للجميع</option>
                          <option value="friends">الأصدقاء فقط</option>
                          <option value="private">خاص</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">النبذة التعريفية</label>
                      <textarea
                        rows={3}
                        dir="auto"
                        value={editForm.bio}
                        onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })}
                        placeholder="اكتب نبذة قصيرة عن مسارك الدراسي وأهدافك..."
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#081326] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E] dark:focus:border-sky-400 bidi-safe"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 px-5 py-2.5 text-xs font-bold text-white transition"
                    >
                      {saving ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                    </button>
                  </form>

                  <form
                    onSubmit={handleSavePin}
                    className="md:col-span-5 rounded-2xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 h-fit"
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF2FF] dark:bg-blue-500/15 text-[#0F766E] dark:text-[#14B8A6]">
                        <KeyRound className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="text-sm font-extrabold">رمز الدخول السريع (PIN)</h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          للدخول عبر المعرف {profile.aiId}
                        </p>
                      </div>
                    </div>

                    <input
                      type="password"
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      placeholder="أدخل رمزاً جديداً (4 خانات فأكثر)"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#081326] px-3.5 py-2.5 text-sm outline-none focus:border-[#0F766E] dark:focus:border-sky-400"
                    />

                    <button
                      type="submit"
                      disabled={saving}
                      className="w-full rounded-xl bg-[#090B0E] hover:bg-[#10264A] dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 disabled:opacity-60 py-2.5 text-xs font-bold text-white transition"
                    >
                      تحديث رمز PIN
                    </button>
                  </form>
                </div>
              )}

              {/* EXPLORE MEMBERS TAB */}
              {activeTab === 'explore' && (
                <div className="space-y-4">
                  <div className="relative">
                    <Search className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        apiFetch(`/api/platform/users/search?q=${encodeURIComponent(e.target.value)}`)
                          .then((r) => setDirectoryUsers(r.users || []))
                          .catch(() => {});
                      }}
                      placeholder="ابحث عن عضو بالاسم أو المعرف AI ID..."
                      className="w-full rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] pr-11 pl-4 py-2.5 text-sm outline-none focus:border-[#0F766E] dark:focus:border-sky-400"
                    />
                  </div>

                  {directoryUsers.length === 0 ? (
                    <p className="text-center py-8 text-xs text-slate-500 dark:text-slate-400">
                      لا يوجد أعضاء مطابقون لبحثك.
                    </p>
                  ) : (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {directoryUsers.slice(0, 12).map((u) => {
                        const isSelected = u.uid === profile?.uid;
                        return (
                          <button
                            key={u.uid}
                            type="button"
                            onClick={() => {
                              loadCity(u.uid);
                              setActiveTab('overview');
                            }}
                            className={`flex items-center gap-3 rounded-2xl border p-3.5 text-right transition-colors ${
                              isSelected
                                ? 'border-[#0F766E] bg-[#EAF2FF]/70 dark:border-sky-400 dark:bg-sky-500/10'
                                : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0F1319] hover:border-[#0F766E]/50'
                            }`}
                          >
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0F766E] to-[#0D655E] text-xs font-extrabold text-white">
                              {Array.from(String(u.displayName || 'م'))[0] || 'م'}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div dir="auto" className="truncate text-xs font-extrabold bidi-safe">
                                {u.displayName}
                              </div>
                              <div className="font-code-ltr text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                                {u.aiId}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
