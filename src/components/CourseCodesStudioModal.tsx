import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  LockOpen,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Ticket,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';

interface RedeemCodeModalProps {
  open: boolean;
  onClose: () => void;
  targetCourse?: any | null;
  onUnlocked: (payload: {
    unlockedCourseIds: string[];
    unlockedAllCourses: boolean;
    course?: any;
    scope: 'course' | 'all';
    courseId: string;
    message: string;
  }) => void;
}

export function RedeemCodeModal({
  open,
  onClose,
  targetCourse,
  onUnlocked,
}: RedeemCodeModalProps) {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (open) {
      setCode('');
      setError('');
      setSuccess('');
    }
  }, [open, targetCourse?.id]);

  if (!open) return null;

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase().replace(/\s+/g, '');
    if (cleaned.length < 4) {
      setError('يرجى إدخال كود تفعيل صحيح مكون من 4 أحرف أو أرقام على الأقل.');
      return;
    }
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const res = await apiFetch('/api/platform/education/codes/redeem', {
        method: 'POST',
        body: JSON.stringify({
          code: cleaned,
          ...(targetCourse?.id ? { courseId: targetCourse.id } : {}),
        }),
      });
      setSuccess(res.message || 'تم تفعيل الكود بنجاح!');
      onUnlocked({
        unlockedCourseIds: Array.isArray(res.unlockedCourseIds) ? res.unlockedCourseIds : [],
        unlockedAllCourses: Boolean(res.unlockedAllCourses),
        course: res.course,
        scope: res.scope === 'all' ? 'all' : 'course',
        courseId: String(res.courseId || ''),
        message: res.message || 'تم تفعيل الكود بنجاح!',
      });
      window.setTimeout(() => {
        onClose();
      }, 1100);
    } catch (err: any) {
      setError(err?.message || 'تعذر تفعيل الكود. تحقق من صحته وحاول مجدداً.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1930] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-4 bg-gradient-to-l from-amber-50/70 to-transparent dark:from-amber-500/10">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-slate-950 shadow-sm">
              <KeyRound className="w-4.5 h-4.5" />
            </span>
            <div>
              <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                تفعيل كود الكورس
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {targetCourse ? 'أدخل كود الاشتراك لفتح هذا الكورس فوراً' : 'أدخل كود كورس محدد أو كود الباقة الشاملة'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-white"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleRedeem} className="p-5 space-y-4">
          {targetCourse && (
            <div className="rounded-xl border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-500/10 p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#0B1F3A] dark:text-white truncate">
                  {targetCourse.title}
                </span>
                <span className="shrink-0 rounded-md bg-amber-500 text-slate-950 px-2 py-0.5 text-[11px] font-extrabold tabular-nums">
                  {Number(targetCourse.price) > 0
                    ? `${targetCourse.price} ${targetCourse.currency || 'ج.م'}`
                    : 'مدفوع'}
                </span>
              </div>
              {targetCourse.paymentHint && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  {targetCourse.paymentHint}
                </p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
              كود الدفع / التفعيل
            </label>
            <input
              type="text"
              dir="ltr"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                if (error) setError('');
              }}
              placeholder="MNR-XXXX-XXXX"
              autoFocus
              className="w-full rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071326] px-4 py-3 text-center font-code-ltr text-base font-extrabold tracking-widest text-[#0B1F3A] dark:text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          {success && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-3.5 py-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-200">
              <LockOpen className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={submitting || Boolean(success)}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-sm transition cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {submitting ? 'جاري التحقق والتفعيل...' : 'تفعيل وفتح الكورس'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface CourseCodesStudioModalProps {
  open: boolean;
  onClose: () => void;
  courses: any[];
  onNotify: (msg: string) => void;
  initialCourseId?: string;
}

type StudioTab = 'generate' | 'manage' | 'access';

export function CourseCodesStudioModal({
  open,
  onClose,
  courses,
  onNotify,
  initialCourseId,
}: CourseCodesStudioModalProps) {
  const [tab, setTab] = useState<StudioTab>('generate');
  const [codes, setCodes] = useState<any[]>([]);
  const [stats, setStats] = useState({ total: 0, active: 0, used: 0, expired: 0, revoked: 0, totalRedemptions: 0 });
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Generator form
  const [scope, setScope] = useState<'course' | 'all'>('course');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [mode, setMode] = useState<'batch' | 'custom'>('batch');
  const [prefix, setPrefix] = useState('MNR');
  const [customCode, setCustomCode] = useState('');
  const [count, setCount] = useState(10);
  const [maxUses, setMaxUses] = useState(1);
  const [expiresAt, setExpiresAt] = useState('');
  const [note, setNote] = useState('');
  const [generating, setGenerating] = useState(false);
  const [lastCreated, setLastCreated] = useState<any[]>([]);

  // Manage tab filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'used' | 'expired' | 'revoked'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedCodeId, setExpandedCodeId] = useState<string | null>(null);

  // Manual access tab
  const [accessCourseId, setAccessCourseId] = useState('');
  const [members, setMembers] = useState<any[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [grantIdentifier, setGrantIdentifier] = useState('');
  const [granting, setGranting] = useState(false);

  const paidCourses = useMemo(() => courses.filter((c) => c.isPaid), [courses]);

  const loadCodes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/platform/education/codes');
      setCodes(Array.isArray(res.codes) ? res.codes : []);
      if (res.stats) setStats(res.stats);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر تحميل أكواد التفعيل.' });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAccessMembers = useCallback(async (cid: string) => {
    if (!cid) {
      setMembers([]);
      return;
    }
    setLoadingMembers(true);
    try {
      const res = await apiFetch(`/api/platform/education/courses/${encodeURIComponent(cid)}/access`);
      setMembers(Array.isArray(res.members) ? res.members : []);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر تحميل قائمة الطلاب المفعّلين.' });
    } finally {
      setLoadingMembers(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    const defaultCid = initialCourseId || paidCourses[0]?.id || courses[0]?.id || '';
    setSelectedCourseId(defaultCid);
    setAccessCourseId(defaultCid);
    loadCodes();
  }, [open, initialCourseId, paidCourses, courses, loadCodes]);

  useEffect(() => {
    if (open && tab === 'access' && accessCourseId) {
      loadAccessMembers(accessCourseId);
    }
  }, [open, tab, accessCourseId, loadAccessMembers]);

  if (!open) return null;

  const copyText = async (text: string, idKey: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(idKey);
      window.setTimeout(() => setCopiedId((prev) => (prev === idKey ? null : prev)), 1800);
    } catch {
      onNotify('تعذر النسخ التلقائي — حدد النص وانسخه يدوياً.');
    }
  };

  const downloadCodesTxt = (items: any[]) => {
    if (!items.length) return;
    const lines = items.map((c) => {
      const scopeLabel = c.scope === 'all' ? 'باقة شاملة' : c.courseTitle || 'كورس محدد';
      const exp = c.expiresAt ? ` | ينتهي: ${new Date(c.expiresAt).toLocaleDateString('ar-EG')}` : '';
      return `${c.code}  |  ${scopeLabel}  |  الاستخدامات: ${c.usesCount || 0}/${c.maxUses}${exp}${c.note ? `  |  ${c.note}` : ''}`;
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `manara-codes-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (scope === 'course' && !selectedCourseId) {
      setFeedback({ type: 'err', text: 'يرجى اختيار الكورس أولاً أو اختيار باقة شاملة.' });
      return;
    }
    setGenerating(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/platform/education/codes', {
        method: 'POST',
        body: JSON.stringify({
          scope,
          courseId: scope === 'course' ? selectedCourseId : undefined,
          prefix,
          customCode: mode === 'custom' ? customCode : '',
          count: mode === 'batch' ? count : 1,
          maxUses,
          expiresAt: expiresAt || '',
          note,
        }),
      });
      const created = Array.isArray(res.created) ? res.created : [];
      setLastCreated(created);
      setCustomCode('');
      setFeedback({ type: 'ok', text: `تم إنشاء ${created.length} كود بنجاح! يمكنك نسخها أو تصديرها الآن.` });
      onNotify(`تم إنشاء ${created.length} كود تفعيل بنجاح.`);
      loadCodes();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر إنشاء الأكواد.' });
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleCode = async (item: any) => {
    try {
      await apiFetch(`/api/platform/education/codes/${encodeURIComponent(item.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      loadCodes();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر تحديث حالة الكود.' });
    }
  };

  const handleDeleteCode = async (item: any) => {
    try {
      await apiFetch(`/api/platform/education/codes/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
      });
      loadCodes();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر حذف الكود.' });
    }
  };

  const handleGrantAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessCourseId || !grantIdentifier.trim()) return;
    setGranting(true);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/platform/education/courses/${encodeURIComponent(accessCourseId)}/access/grant`, {
        method: 'POST',
        body: JSON.stringify({ identifier: grantIdentifier.trim() }),
      });
      setGrantIdentifier('');
      setFeedback({ type: 'ok', text: `تم تفعيل الكورس للطالب "${res.member?.displayName || ''}" بنجاح.` });
      loadAccessMembers(accessCourseId);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر تفعيل الكورس لهذا الطالب.' });
    } finally {
      setGranting(false);
    }
  };

  const handleRevokeAccess = async (uid: string) => {
    if (!accessCourseId) return;
    try {
      await apiFetch(`/api/platform/education/courses/${encodeURIComponent(accessCourseId)}/access/revoke`, {
        method: 'POST',
        body: JSON.stringify({ uid }),
      });
      loadAccessMembers(accessCourseId);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر سحب الصلاحية.' });
    }
  };

  const filteredCodes = codes.filter((c) => {
    if (statusFilter !== 'all' && c.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        String(c.code || '').toLowerCase().includes(q) ||
        String(c.courseTitle || '').toLowerCase().includes(q) ||
        String(c.note || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const statusBadge = (status: string) => {
    if (status === 'active') return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300';
    if (status === 'used') return 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300';
    if (status === 'expired') return 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300';
    return 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300';
  };
  const statusLabel = (status: string) => {
    if (status === 'active') return 'نشط';
    if (status === 'used') return 'مستخدم بالكامل';
    if (status === 'expired') return 'منتهي';
    return 'موقوف';
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-3 sm:p-5 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0A182E] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4 bg-gradient-to-l from-[#0B1F3A] to-[#12305A] text-white">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-slate-950 shrink-0 shadow">
              <Ticket className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                إدارة أكواد الدفع واشتراكات الكورسات
              </h3>
              <p className="text-[11px] text-sky-200/90 truncate">
                أنشئ أكواد تفعيل فردية أو جماعية، راقب الاستخدامات، وفعّل الطلاب يدوياً
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-white/75 hover:bg-white/10 hover:text-white shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#071326] px-4 py-2.5 overflow-x-auto">
          {[
            { id: 'generate' as const, label: 'إنشاء أكواد جديدة', icon: Plus },
            { id: 'manage' as const, label: `إدارة الأكواد (${stats.total})`, icon: KeyRound },
            { id: 'access' as const, label: 'تفعيل يدوي للطلاب', icon: Users },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setFeedback(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-[#0B1F3A] dark:bg-sky-500 text-white dark:text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {feedback && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* TAB 1: Generate Codes */}
          {tab === 'generate' && (
            <div className="space-y-4">
              <form onSubmit={handleGenerate} className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0D1E3A] p-4 sm:p-5 space-y-4">
                <div className="grid sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">نطاق الكود</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setScope('course')}
                        className={`rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                          scope === 'course'
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        كورس محدد
                      </button>
                      <button
                        type="button"
                        onClick={() => setScope('all')}
                        className={`rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                          scope === 'all'
                            ? 'border-amber-500 bg-amber-500 text-slate-950'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        باقة شاملة (الكل)
                      </button>
                    </div>
                  </div>

                  {scope === 'course' ? (
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-200">اختر الكورس</label>
                      <select
                        value={selectedCourseId}
                        onChange={(e) => setSelectedCourseId(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100"
                      >
                        <option value="">— اختر كورساً —</option>
                        {paidCourses.length > 0 && (
                          <optgroup label="الكورسات المدفوعة">
                            {paidCourses.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.title} ({c.price || 0} {c.currency || 'ج.م'})
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {courses.filter((c) => !c.isPaid).length > 0 && (
                          <optgroup label="كورسات أخرى (مجانية حالياً)">
                            {courses
                              .filter((c) => !c.isPaid)
                              .map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.title}
                                </option>
                              ))}
                          </optgroup>
                        )}
                      </select>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 p-3 text-[11px] font-semibold text-amber-800 dark:text-amber-200 flex items-center">
                      سيفتح هذا الكود جميع الكورسات المدفوعة الحالية والمستقبلية في حساب الطالب.
                    </div>
                  )}
                </div>

                <div className="grid sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">طريقة الإنشاء</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setMode('batch')}
                        className={`rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                          mode === 'batch'
                            ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        توليد دفعة تلقائياً
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode('custom')}
                        className={`rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                          mode === 'custom'
                            ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        كود مخصص باسمك
                      </button>
                    </div>
                  </div>

                  {mode === 'batch' ? (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-200">عدد الأكواد</label>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={count}
                          onChange={(e) => setCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-200">بادئة الكود</label>
                        <input
                          type="text"
                          dir="ltr"
                          maxLength={8}
                          value={prefix}
                          onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                          placeholder="MNR"
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2 font-code-ltr text-xs font-bold text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-200">اكتب الكود المخصص</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={customCode}
                        onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
                        placeholder="BAC-2026-VIP"
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2 font-code-ltr text-xs font-extrabold tracking-wider text-slate-900 dark:text-white"
                      />
                    </div>
                  )}
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      مرات الاستخدام لكل كود
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      value={maxUses}
                      onChange={(e) => setMaxUses(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      تاريخ الانتهاء (اختياري)
                    </label>
                    <input
                      type="date"
                      value={expiresAt}
                      onChange={(e) => setExpiresAt(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      ملاحظة / اسم الدفعة
                    </label>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="مثال: سنتر القاهرة - ديسمبر"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    يتم حفظ الأكواد بشكل مشفر على الخادم ولا يمكن للطلاب استعراضها أو تخمينها.
                  </span>
                  <button
                    type="submit"
                    disabled={generating}
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 px-5 py-2.5 text-xs font-extrabold text-slate-950 shadow-sm cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    {generating ? 'جاري التوليد...' : mode === 'custom' ? 'إنشاء الكود المخصص' : `توليد ${count} كود`}
                  </button>
                </div>
              </form>

              {lastCreated.length > 0 && (
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-500/10 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-extrabold text-emerald-800 dark:text-emerald-200">
                      الأكواد التي تم إنشاؤها للتو ({lastCreated.length})
                    </h4>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyText(lastCreated.map((c) => c.code).join('\n'), 'batch_all')}
                        className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#0B1930] border border-emerald-300 dark:border-emerald-500/40 px-3 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                      >
                        {copiedId === 'batch_all' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedId === 'batch_all' ? 'تم النسخ!' : 'نسخ الكل'}
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadCodesTxt(lastCreated)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        تحميل TXT
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-48 overflow-y-auto">
                    {lastCreated.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => copyText(c.code, c.id)}
                        className="flex items-center justify-between gap-1 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-white dark:bg-[#0B1930] px-2.5 py-1.5 font-code-ltr text-[11px] font-extrabold text-[#0B1F3A] dark:text-white hover:border-emerald-500 transition cursor-pointer"
                        title="اضغط للنسخ"
                      >
                        <span className="truncate">{c.code}</span>
                        {copiedId === c.id ? (
                          <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                        ) : (
                          <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Manage Codes */}
          {tab === 'manage' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { label: 'الأكواد النشطة', val: stats.active, cls: 'text-emerald-600 dark:text-emerald-400' },
                  { label: 'إجمالي التفعيلات', val: stats.totalRedemptions, cls: 'text-blue-600 dark:text-sky-400' },
                  { label: 'مستخدم بالكامل', val: stats.used, cls: 'text-indigo-600 dark:text-indigo-400' },
                  { label: 'موقوف / منتهي', val: stats.revoked + stats.expired, cls: 'text-rose-600 dark:text-rose-400' },
                ].map((k) => (
                  <div
                    key={k.label}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D1E3A] p-3"
                  >
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{k.label}</div>
                    <div className={`text-lg font-extrabold tabular-nums mt-0.5 ${k.cls}`}>{k.val}</div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="ابحث بالكود أو اسم الكورس أو الملاحظة..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] pr-9 pl-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  <option value="all">كل الحالات</option>
                  <option value="active">نشطة</option>
                  <option value="used">مستخدمة بالكامل</option>
                  <option value="expired">منتهية</option>
                  <option value="revoked">موقوفة</option>
                </select>
                <button
                  type="button"
                  onClick={() => downloadCodesTxt(filteredCodes)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  تصدير
                </button>
                <button
                  type="button"
                  onClick={loadCodes}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  title="تحديث"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {filteredCodes.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد أكواد مطابقة حالياً. ابدأ بإنشاء أكواد جديدة من التبويب الأول.
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredCodes.map((c) => {
                    const isExp = expandedCodeId === c.id;
                    return (
                      <div
                        key={c.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1E3A] p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <button
                              type="button"
                              onClick={() => copyText(c.code, c.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-[#071326] border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-code-ltr text-xs font-extrabold text-[#0B1F3A] dark:text-white hover:border-sky-400 cursor-pointer"
                              title="نسخ الكود"
                            >
                              <span>{c.code}</span>
                              {copiedId === c.id ? (
                                <Check className="w-3 h-3 text-emerald-500" />
                              ) : (
                                <Copy className="w-3 h-3 text-slate-400" />
                              )}
                            </button>
                            <span className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${statusBadge(c.status)}`}>
                              {statusLabel(c.status)}
                            </span>
                            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                              {c.scope === 'all' ? 'باقة شاملة لجميع الكورسات' : c.courseTitle || 'كورس محدد'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums ml-1">
                              {c.usesCount}/{c.maxUses} استخدام
                            </span>
                            {Array.isArray(c.redemptions) && c.redemptions.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setExpandedCodeId(isExp ? null : c.id)}
                                className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[10px] font-bold text-blue-600 dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-sky-500/10 cursor-pointer"
                              >
                                {isExp ? 'إخفاء المستخدمين' : `عرض (${c.redemptions.length})`}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleToggleCode(c)}
                              title={c.isActive ? 'إيقاف الكود مؤقتاً' : 'إعادة تفعيل الكود'}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-amber-600 cursor-pointer"
                            >
                              {c.isActive ? <PauseCircle className="w-4 h-4" /> : <PlayCircle className="w-4 h-4 text-emerald-500" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCode(c)}
                              title="حذف الكود"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {(c.note || c.expiresAt) && (
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                            {c.note && <span>ملاحظة: {c.note}</span>}
                            {c.expiresAt && (
                              <span>ينتهي في: {new Date(c.expiresAt).toLocaleDateString('ar-EG')}</span>
                            )}
                          </div>
                        )}

                        {isExp && Array.isArray(c.redemptions) && c.redemptions.length > 0 && (
                          <div className="rounded-lg bg-slate-50 dark:bg-[#071326] border border-slate-100 dark:border-slate-800 p-2.5 space-y-1.5">
                            {c.redemptions.map((r: any, idx: number) => (
                              <div key={idx} className="flex items-center justify-between text-[11px]">
                                <span className="font-bold text-slate-800 dark:text-slate-100">
                                  {r.userName} <span className="font-code-ltr text-slate-400">({r.userAiId})</span>
                                </span>
                                <span className="text-slate-500 tabular-nums">
                                  {new Date(r.redeemedAt).toLocaleString('ar-EG')}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Manual Student Access */}
          {tab === 'access' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  اختر الكورس لإدارة اشتراكات الطلاب فيه
                </label>
                <select
                  value={accessCourseId}
                  onChange={(e) => setAccessCourseId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-white"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} {c.isPaid ? `— مدفوع (${c.price || 0} ${c.currency || 'ج.م'})` : '— مجاني'}
                    </option>
                  ))}
                </select>
              </div>

              <form onSubmit={handleGrantAccess} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={grantIdentifier}
                  onChange={(e) => setGrantIdentifier(e.target.value)}
                  placeholder="أدخل البريد الإلكتروني للطالب أو معرّف AI ID (مثال: MNR-1234)"
                  className="flex-1 min-w-[220px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={granting || !grantIdentifier.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-2.5 text-xs font-extrabold text-white cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" />
                  {granting ? 'جاري التفعيل...' : 'تفعيل الطالب يدوياً'}
                </button>
              </form>

              <div className="space-y-2">
                <h4 className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                  الطلاب المفعّل لهم هذا الكورس ({members.length})
                </h4>
                {loadingMembers ? (
                  <div className="py-6 text-center text-xs text-slate-400">جاري التحميل...</div>
                ) : members.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    لا يوجد طلاب مفعّل لهم هذا الكورس يدوياً أو بكود بعد.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {members.map((m) => (
                      <div
                        key={m.uid}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D1E3A] px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#0B1F3A] dark:text-white truncate">
                            {m.displayName}{' '}
                            {m.allAccess && (
                              <span className="mr-1 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 text-[10px] font-extrabold">
                                باقة شاملة
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-code-ltr truncate">
                            {m.aiId} {m.email ? `· ${m.email}` : ''}
                          </div>
                        </div>
                        {!m.allAccess && (
                          <button
                            type="button"
                            onClick={() => handleRevokeAccess(m.uid)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-500/30 px-2.5 py-1 text-[11px] font-bold text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer shrink-0"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                            سحب
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
