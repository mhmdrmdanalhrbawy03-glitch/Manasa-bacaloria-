import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Eye,
  FileSpreadsheet,
  KeyRound,
  LockOpen,
  PauseCircle,
  PlayCircle,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
  Ticket,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';

function csvCell(val: unknown): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      reject(new Error('يرجى اختيار صورة بصيغة JPG أو PNG أو WEBP فقط.'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      reject(new Error('حجم الصورة كبير جداً. يرجى اختيار صورة أصغر من 12MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ملف الصورة تالف أو غير مدعوم.'));
      img.onload = () => {
        const maxSide = 1280;
        let w = img.width;
        let h = img.height;
        if (w > maxSide || h > maxSide) {
          const ratio = Math.min(maxSide / w, maxSide / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر تجهيز الصورة.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        let quality = 0.78;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 700_000 && quality > 0.35) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > 760_000) {
          reject(new Error('تعذر ضغط الصورة بما يكفي. اختر لقطة شاشة أو صورة أصغر.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function formatDurationLabel(days?: number): string {
  const d = Number(days) || 0;
  if (d <= 0) return 'وصول دائم مدى الحياة';
  if (d === 30) return 'صلاحية 30 يوماً (شهر)';
  if (d === 90) return 'صلاحية 90 يوماً (3 أشهر)';
  if (d === 180) return 'صلاحية 180 يوماً (6 أشهر)';
  if (d === 365) return 'صلاحية سنة كاملة';
  return `صلاحية ${d} يوماً`;
}

function formatRevenueSummary(map?: Record<string, number>): string {
  if (!map) return '0';
  const entries = Object.entries(map).filter(([, v]) => Number(v) > 0);
  if (!entries.length) return '0';
  return entries.map(([cur, val]) => `${val.toLocaleString('ar-EG')} ${cur}`).join(' + ');
}

interface RedeemCodeModalProps {
  open: boolean;
  onClose: () => void;
  targetCourse?: any | null;
  initialTab?: 'code' | 'transfer' | 'orders';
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
  initialTab,
  onUnlocked,
}: RedeemCodeModalProps) {
  const [activeTab, setActiveTab] = useState<'code' | 'transfer' | 'orders'>('code');
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Manual transfer state
  const [settings, setSettings] = useState<any | null>(null);
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [selectedMethodId, setSelectedMethodId] = useState('');
  const [senderInfo, setSenderInfo] = useState('');
  const [studentNote, setStudentNote] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // My orders state
  const [myRequests, setMyRequests] = useState<any[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const loadPaymentSettings = useCallback(async () => {
    setLoadingSettings(true);
    try {
      const res = await apiFetch('/api/platform/education/payment-settings');
      const s = res?.settings || null;
      setSettings(s);
      const firstEnabled = (s?.methods || []).find((m: any) => m.enabled);
      setSelectedMethodId((prev) =>
        prev && (s?.methods || []).some((m: any) => m.id === prev && m.enabled)
          ? prev
          : firstEnabled?.id || ''
      );
    } catch {
      setSettings(null);
    } finally {
      setLoadingSettings(false);
    }
  }, []);

  const loadMyRequests = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const res = await apiFetch('/api/platform/education/payment-requests/mine');
      setMyRequests(Array.isArray(res?.requests) ? res.requests : []);
    } catch {
      setMyRequests([]);
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setCode('');
    setError('');
    setSuccess('');
    setSenderInfo('');
    setStudentNote('');
    setReceiptDataUrl('');
    setActiveTab(initialTab || 'code');
    loadPaymentSettings();
    loadMyRequests();
  }, [open, targetCourse?.id, initialTab, loadPaymentSettings, loadMyRequests]);

  if (!open) return null;

  const enabledMethods = (settings?.methods || []).filter((m: any) => m.enabled);
  const selectedMethod = enabledMethods.find((m: any) => m.id === selectedMethodId) || enabledMethods[0];
  const discountPct =
    targetCourse && Number(targetCourse.originalPrice) > Number(targetCourse.price) && Number(targetCourse.price) >= 0
      ? Math.round(((Number(targetCourse.originalPrice) - Number(targetCourse.price)) / Number(targetCourse.originalPrice)) * 100)
      : 0;
  const hasPendingForThisCourse = Boolean(
    targetCourse?.id && myRequests.some((r) => r.courseId === targetCourse.id && r.status === 'pending')
  );

  const copyVal = async (val: string, key: string) => {
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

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
      window.setTimeout(() => onClose(), 1100);
    } catch (err: any) {
      setError(err?.message || 'تعذر تفعيل الكود. تحقق من صحته وحاول مجدداً.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReceiptPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressing(true);
    setError('');
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptDataUrl(compressed);
    } catch (err: any) {
      setError(err?.message || 'تعذر تجهيز صورة الإيصال.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCourse?.id) {
      setError('يرجى فتح هذا النموذج من صفحة الكورس المطلوب لإرسال طلب دفع.');
      return;
    }
    if (!selectedMethod?.id) {
      setError('لا توجد طريقة دفع مفعّلة حالياً. تواصل مع إدارة المنصة.');
      return;
    }
    if (senderInfo.trim().length < 3) {
      setError('يرجى إدخال رقم المحفظة أو اسم الحساب أو رقم المرجع الذي حوّلت منه.');
      return;
    }
    if (settings?.requireReceiptImage && !receiptDataUrl) {
      setError('إرفاق صورة إيصال التحويل مطلوب لإرسال الطلب.');
      return;
    }
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      await apiFetch('/api/platform/education/payment-requests', {
        method: 'POST',
        body: JSON.stringify({
          courseId: targetCourse.id,
          methodId: selectedMethod.id,
          senderInfo: senderInfo.trim(),
          receiptImageUrl: receiptDataUrl,
          studentNote: studentNote.trim(),
        }),
      });
      setSuccess('تم إرسال طلب الدفع بنجاح! سيتم مراجعته وتفعيل الكورس في حسابك مع إرسال إشعار فوري.');
      setSenderInfo('');
      setStudentNote('');
      setReceiptDataUrl('');
      await loadMyRequests();
      setActiveTab('orders');
    } catch (err: any) {
      setError(err?.message || 'تعذر إرسال طلب الدفع.');
    } finally {
      setSubmitting(false);
    }
  };

  const pendingOrdersCount = myRequests.filter((r) => r.status === 'pending').length;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-3 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1930] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-4 bg-gradient-to-l from-amber-50/80 to-transparent dark:from-amber-500/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-slate-950 shadow-sm shrink-0">
              <CreditCard className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-[#11151B] dark:text-white truncate">
                {targetCourse ? 'الاشتراك وتفعيل الكورس' : 'تفعيل كود أو متابعة الطلبات'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {targetCourse
                  ? 'فعّل الكورس بكود جاهز أو أرسل طلب دفع وتحويل يدوي'
                  : 'أدخل كود التفعيل أو تابع حالة طلبات اشتراكك'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-white shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Target Course Summary */}
        {targetCourse && (
          <div className="px-5 pt-4">
            <div className="rounded-xl border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-500/10 p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#11151B] dark:text-white truncate">
                  {targetCourse.title}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  {discountPct > 0 && (
                    <>
                      <span className="text-[11px] line-through text-slate-400 tabular-nums">
                        {targetCourse.originalPrice}
                      </span>
                      <span className="rounded bg-rose-600 text-white px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums">
                        -{discountPct}%
                      </span>
                    </>
                  )}
                  <span className="rounded-md bg-amber-500 text-slate-950 px-2 py-0.5 text-[11px] font-extrabold tabular-nums">
                    {Number(targetCourse.price) > 0
                      ? `${targetCourse.price} ${targetCourse.currency || 'ج.م'}`
                      : 'مدفوع'}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                <span>{formatDurationLabel(targetCourse.accessDurationDays)}</span>
                {targetCourse.paymentHint && (
                  <>
                    <span className="opacity-40">·</span>
                    <span>{targetCourse.paymentHint}</span>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex items-center gap-1.5 px-5 pt-3 border-b border-slate-100 dark:border-slate-800">
          {[
            { id: 'code' as const, label: 'كود التفعيل', icon: KeyRound },
            ...(targetCourse && targetCourse.isPaid
              ? [{ id: 'transfer' as const, label: 'تحويل ودفع يدوي', icon: Wallet }]
              : []),
            {
              id: 'orders' as const,
              label: pendingOrdersCount > 0 ? `طلباتي (${pendingOrdersCount})` : 'طلباتي',
              icon: Receipt,
            },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTab(t.id);
                  setError('');
                  setSuccess('');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 border-b-2 text-xs font-extrabold whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'border-amber-500 text-[#11151B] dark:text-amber-300'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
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

          {/* TAB 1: Redeem Code */}
          {activeTab === 'code' && (
            <form onSubmit={handleRedeem} className="space-y-4">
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
                  className="w-full rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071326] px-4 py-3 text-center font-code-ltr text-base font-extrabold tracking-widest text-[#11151B] dark:text-white focus:border-amber-500 focus:outline-none"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  الكود لا يُستهلك إذا كنت تمتلك الكورس بالفعل أو كان الكود لكورس آخر.
                </p>
              </div>
              <div className="flex items-center gap-2">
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
                  إغلاق
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: Manual Transfer */}
          {activeTab === 'transfer' && targetCourse && (
            <form onSubmit={handleSubmitTransfer} className="space-y-4">
              {loadingSettings ? (
                <div className="py-8 text-center text-xs text-slate-500">جاري تحميل طرق الدفع المتاحة...</div>
              ) : !settings?.allowManualRequests ? (
                <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
                  طلبات التحويل اليدوي مغلقة حالياً. يمكنك استخدام كود التفعيل أو التواصل مع الإدارة.
                </div>
              ) : hasPendingForThisCourse ? (
                <div className="rounded-xl border border-blue-200 dark:border-sky-500/30 bg-blue-50 dark:bg-sky-500/10 p-4 text-xs text-blue-800 dark:text-sky-200 space-y-2">
                  <div className="font-extrabold flex items-center gap-1.5">
                    <Clock className="w-4 h-4" />
                    لديك طلب دفع قيد المراجعة لهذا الكورس بالفعل
                  </div>
                  <p className="leading-relaxed">
                    يمكنك متابعة حالة الطلب من تبويب «طلباتي»، وسيصلك إشعار فوري بمجرد التفعيل.
                  </p>
                </div>
              ) : enabledMethods.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 text-xs text-slate-600 dark:text-slate-300">
                  لم تُفعّل طرق دفع إلكترونية بعد. تواصل مع إدارة المنصة للحصول على كود تفعيل.
                </div>
              ) : (
                <>
                  {settings?.generalNote && (
                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {settings.generalNote}
                    </p>
                  )}

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      1. اختر طريقة الدفع
                    </label>
                    <div className="grid gap-2">
                      {enabledMethods.map((m: any) => {
                        const active = selectedMethod?.id === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setSelectedMethodId(m.id)}
                            className={`text-right rounded-xl border p-3 transition cursor-pointer ${
                              active
                                ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-500/10'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-[#071326] hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-[#11151B] dark:text-white">
                                {m.label}
                              </span>
                              <span
                                className={`h-4 w-4 rounded-full border-2 flex items-center justify-center ${
                                  active ? 'border-amber-500 bg-amber-500' : 'border-slate-300 dark:border-slate-600'
                                }`}
                              >
                                {active && <Check className="w-2.5 h-2.5 text-slate-950 stroke-[3.5]" />}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {selectedMethod && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071326] p-3.5 space-y-2">
                      {selectedMethod.accountValue ? (
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                              بيانات التحويل ({selectedMethod.accountHolder || selectedMethod.label})
                            </div>
                            <div dir="ltr" className="text-sm font-extrabold font-code-ltr text-[#11151B] dark:text-amber-300 truncate">
                              {selectedMethod.accountValue}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyVal(selectedMethod.accountValue, selectedMethod.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
                          >
                            {copiedKey === selectedMethod.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {copiedKey === selectedMethod.id ? 'تم النسخ' : 'نسخ'}
                          </button>
                        </div>
                      ) : (
                        <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                          تواصل مع الدعم الفني لإتمام بيانات التحويل لهذه الطريقة
                          {settings?.supportContact ? `: ${settings.supportContact}` : '.'}
                        </div>
                      )}
                      {selectedMethod.instructions && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          {selectedMethod.instructions}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      2. رقم المحفظة المُحوَّل منها / اسم الحساب / رقم العملية
                    </label>
                    <input
                      type="text"
                      value={senderInfo}
                      onChange={(e) => setSenderInfo(e.target.value)}
                      maxLength={120}
                      placeholder="مثال: 010xxxxxxxx أو رقم المرجع..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071326] px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        3. صورة إيصال التحويل {settings?.requireReceiptImage ? '(مطلوبة)' : '(اختيارية)'}
                      </label>
                      {receiptDataUrl && (
                        <button
                          type="button"
                          onClick={() => setReceiptDataUrl('')}
                          className="text-[11px] font-bold text-rose-500 hover:underline cursor-pointer"
                        >
                          حذف الصورة
                        </button>
                      )}
                    </div>
                    {receiptDataUrl ? (
                      <div className="relative rounded-xl overflow-hidden border border-emerald-300 dark:border-emerald-500/40 bg-slate-900">
                        <img src={receiptDataUrl} alt="إيصال التحويل" className="max-h-44 w-full object-contain bg-slate-950" />
                        <span className="absolute top-2 right-2 rounded-md bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-extrabold">
                          تم إرفاق الإيصال
                        </span>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-amber-500 px-4 py-4 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer transition">
                        <Upload className="w-4 h-4 text-amber-500" />
                        <span>{compressing ? 'جاري ضغط الصورة...' : 'اضغط لرفع صورة الإيصال (JPG / PNG / WEBP)'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handleReceiptPick}
                          disabled={compressing}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      ملاحظة إضافية للإدارة (اختياري)
                    </label>
                    <input
                      type="text"
                      value={studentNote}
                      onChange={(e) => setStudentNote(e.target.value)}
                      maxLength={300}
                      placeholder="أي تفاصيل تساعد في سرعة مراجعة الطلب..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071326] px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || compressing}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-sm cursor-pointer transition"
                  >
                    <Receipt className="w-4 h-4" />
                    {submitting
                      ? 'جاري إرسال الطلب...'
                      : `إرسال طلب الدفع (${targetCourse.price || 0} ${targetCourse.currency || 'ج.م'})`}
                  </button>
                </>
              )}
            </form>
          )}

          {/* TAB 3: My Orders */}
          {activeTab === 'orders' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  سجل طلبات الاشتراك ({myRequests.length})
                </span>
                <button
                  type="button"
                  onClick={loadMyRequests}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F766E] dark:text-[#14B8A6] hover:underline cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingOrders ? 'animate-spin' : ''}`} />
                  تحديث
                </button>
              </div>
              {myRequests.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد طلبات دفع مسجلة على حسابك بعد.
                </div>
              ) : (
                myRequests.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#071326] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-[#11151B] dark:text-white truncate">
                          {r.courseTitle}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {r.amount} {r.currency} · {r.methodLabel}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                          r.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : r.status === 'rejected'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                        }`}
                      >
                        {r.status === 'approved' ? 'تم القبول' : r.status === 'rejected' ? 'مرفوض' : 'قيد المراجعة'}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                      <span>المرجع: {r.senderInfo}</span>
                      <span>·</span>
                      <span>{new Date(r.createdAt).toLocaleString('ar-EG')}</span>
                    </div>
                    {r.reviewNote && (
                      <div className="rounded-lg bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-slate-200">
                        رد الإدارة: {r.reviewNote}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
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
  initialTab?: StudioTab;
}

type StudioTab = 'requests' | 'generate' | 'manage' | 'access' | 'settings';

export function CourseCodesStudioModal({
  open,
  onClose,
  courses,
  onNotify,
  initialCourseId,
  initialTab,
}: CourseCodesStudioModalProps) {
  const [tab, setTab] = useState<StudioTab>('requests');
  const [codes, setCodes] = useState<any[]>([]);
  const [stats, setStats] = useState({ total: 0, active: 0, used: 0, expired: 0, revoked: 0, totalRedemptions: 0 });
  const [analytics, setAnalytics] = useState<any>({
    revenueByCurrency: {},
    pendingRequestsCount: 0,
    approvedRequestsCount: 0,
    rejectedRequestsCount: 0,
    totalRequestsCount: 0,
    paidCodeRedemptions: 0,
  });
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Payment requests tab
  const [requests, setRequests] = useState<any[]>([]);
  const [reqFilter, setReqFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [rejectDraftId, setRejectDraftId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [previewReceiptUrl, setPreviewReceiptUrl] = useState<string | null>(null);

  // Generator form
  const [scope, setScope] = useState<'course' | 'all'>('course');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [mode, setMode] = useState<'batch' | 'custom'>('batch');
  const [prefix, setPrefix] = useState('MNR');
  const [customCode, setCustomCode] = useState('');
  const [count, setCount] = useState(10);
  const [maxUses, setMaxUses] = useState(1);
  const [durationDays, setDurationDays] = useState(0);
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
  const [grantDurationDays, setGrantDurationDays] = useState(0);
  const [granting, setGranting] = useState(false);

  // Payment Settings tab
  const [settingsForm, setSettingsForm] = useState<any>({
    methods: [],
    generalNote: '',
    supportContact: '',
    requireReceiptImage: false,
    allowManualRequests: true,
    defaultCurrency: 'ج.م',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const paidCourses = useMemo(() => courses.filter((c) => c.isPaid), [courses]);
  const coursesRef = useRef(courses);
  coursesRef.current = courses;
  const paidCoursesRef = useRef(paidCourses);
  paidCoursesRef.current = paidCourses;

  const loadCodes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/platform/education/codes');
      setCodes(Array.isArray(res.codes) ? res.codes : []);
      if (res.stats) setStats(res.stats);
      if (res.analytics) setAnalytics(res.analytics);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر تحميل أكواد التفعيل.' });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRequests = useCallback(async () => {
    try {
      const res = await apiFetch('/api/platform/education/payment-requests');
      setRequests(Array.isArray(res.requests) ? res.requests : []);
      if (res.analytics) setAnalytics(res.analytics);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر تحميل طلبات الدفع.' });
    }
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const res = await apiFetch('/api/platform/education/payment-settings');
      if (res?.settings) setSettingsForm(res.settings);
    } catch {
      // keep existing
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

  // Fixed: depend only on modal open / initialCourseId / initialTab so courses array identity changes do NOT reset dropdowns or trigger refetch loops
  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    setRejectDraftId(null);
    setRejectReason('');
    if (initialTab) setTab(initialTab);
    const defaultCid =
      initialCourseId || paidCoursesRef.current[0]?.id || coursesRef.current[0]?.id || '';
    setSelectedCourseId((prev) =>
      initialCourseId
        ? initialCourseId
        : prev && coursesRef.current.some((c) => c.id === prev)
          ? prev
          : defaultCid
    );
    setAccessCourseId((prev) =>
      initialCourseId
        ? initialCourseId
        : prev === 'all' || (prev && coursesRef.current.some((c) => c.id === prev))
          ? prev
          : defaultCid || 'all'
    );
    loadCodes();
    loadRequests();
    loadSettings();
  }, [open, initialCourseId, initialTab, loadCodes, loadRequests, loadSettings]);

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
      const dur = c.durationDays > 0 ? ` | مدة: ${c.durationDays} يوم` : ' | مدى الحياة';
      return `${c.code}  |  ${scopeLabel}${dur}  |  الاستخدامات: ${c.usesCount || 0}/${c.maxUses}${exp}${c.note ? `  |  ${c.note}` : ''}`;
    });
    downloadBlob(lines.join('\n'), `manara-codes-${new Date().toISOString().slice(0, 10)}.txt`, 'text/plain;charset=utf-8');
  };

  const exportCodesCsv = (items: any[]) => {
    if (!items.length) return;
    const header = ['الكود', 'النطاق', 'الكورس', 'الحالة', 'الاستخدامات', 'الحد الأقصى', 'مدة الصلاحية (أيام)', 'تاريخ الانتهاء', 'ملاحظة', 'تاريخ الإنشاء'];
    const rows = items.map((c) => [
      c.code,
      c.scope === 'all' ? 'باقة شاملة' : 'كورس محدد',
      c.courseTitle || '',
      c.status || (c.isActive ? 'نشط' : 'موقوف'),
      c.usesCount || 0,
      c.maxUses || 1,
      c.durationDays || 0,
      c.expiresAt ? new Date(c.expiresAt).toLocaleDateString('ar-EG') : 'بلا انتهاء',
      c.note || '',
      c.createdAt ? new Date(c.createdAt).toLocaleDateString('ar-EG') : '',
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
    downloadBlob(csv, `manara-codes-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
  };

  const exportRequestsCsv = (items: any[]) => {
    if (!items.length) return;
    const header = ['التاريخ', 'الطالب', 'AI ID', 'البريد', 'الكورس', 'المبلغ', 'العملة', 'طريقة الدفع', 'بيانات التحويل', 'الحالة', 'ملاحظة الطالب', 'رد الإدارة'];
    const rows = items.map((r) => [
      r.createdAt ? new Date(r.createdAt).toLocaleString('ar-EG') : '',
      r.studentName,
      r.studentAiId,
      r.studentEmail,
      r.courseTitle,
      r.amount,
      r.currency,
      r.methodLabel,
      r.senderInfo,
      r.status === 'approved' ? 'مقبول' : r.status === 'rejected' ? 'مرفوض' : 'قيد المراجعة',
      r.studentNote || '',
      r.reviewNote || '',
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
    downloadBlob(csv, `manara-payments-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (scope === 'course' && !selectedCourseId) {
      setFeedback({ type: 'err', text: 'يرجى اختيار الكورس أولاً أو اختيار باقة شاملة.' });
      return;
    }
    const targetCourse = courses.find((c) => c.id === selectedCourseId);
    setGenerating(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/platform/education/codes', {
        method: 'POST',
        body: JSON.stringify({
          scope,
          courseId: scope === 'course' ? selectedCourseId : undefined,
          courseTitle: scope === 'course' ? targetCourse?.title || '' : undefined,
          prefix,
          customCode: mode === 'custom' ? customCode : '',
          count: mode === 'batch' ? count : 1,
          maxUses,
          durationDays,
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

  const handleReviewRequest = async (reqId: string, action: 'approve' | 'reject', reviewNote = '') => {
    setReviewingId(reqId);
    setFeedback(null);
    try {
      await apiFetch(`/api/platform/education/payment-requests/${encodeURIComponent(reqId)}/review`, {
        method: 'POST',
        body: JSON.stringify({ action, reviewNote }),
      });
      setRejectDraftId(null);
      setRejectReason('');
      setFeedback({
        type: 'ok',
        text:
          action === 'approve'
            ? 'تمت الموافقة على الطلب وفتح الكورس للطالب وإرسال إشعار فوري!'
            : 'تم رفض الطلب وإشعار الطالب بالسبب.',
      });
      onNotify(action === 'approve' ? 'تم تفعيل اشتراك الطالب بنجاح.' : 'تم رفض طلب الدفع.');
      await loadRequests();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر تنفيذ المراجعة.' });
    } finally {
      setReviewingId(null);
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
        body: JSON.stringify({
          identifier: grantIdentifier.trim(),
          scope: accessCourseId === 'all' ? 'all' : 'course',
          durationDays: grantDurationDays,
        }),
      });
      setGrantIdentifier('');
      setFeedback({
        type: 'ok',
        text:
          accessCourseId === 'all'
            ? `تم منح الباقة الشاملة للطالب "${res.member?.displayName || ''}" وإرسال إشعار له.`
            : `تم تفعيل الكورس للطالب "${res.member?.displayName || ''}" وإرسال إشعار له.`,
      });
      loadAccessMembers(accessCourseId);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر تفعيل الصلاحية لهذا الطالب.' });
    } finally {
      setGranting(false);
    }
  };

  const handleRevokeAccess = async (uid: string, revokeAll = false) => {
    if (!accessCourseId) return;
    const targetPath = revokeAll ? 'all' : accessCourseId;
    try {
      await apiFetch(`/api/platform/education/courses/${encodeURIComponent(targetPath)}/access/revoke`, {
        method: 'POST',
        body: JSON.stringify({ uid, revokeAll }),
      });
      setFeedback({ type: 'ok', text: revokeAll ? 'تم إيقاف الباقة الشاملة عن الطالب.' : 'تم سحب الاشتراك وإزالة الطالب من الكورس.' });
      loadAccessMembers(accessCourseId);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر سحب الصلاحية.' });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setFeedback(null);
    try {
      const res = await apiFetch('/api/platform/education/payment-settings', {
        method: 'PUT',
        body: JSON.stringify(settingsForm),
      });
      if (res?.settings) setSettingsForm(res.settings);
      setFeedback({ type: 'ok', text: 'تم حفظ إعدادات وطرق الدفع بنجاح!' });
      onNotify('تم تحديث طرق الدفع.');
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر حفظ إعدادات الدفع.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const filteredRequests = requests.filter((r) => (reqFilter === 'all' ? true : r.status === reqFilter));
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
    if (status === 'used') return 'bg-blue-100 text-[#0A534D] dark:bg-blue-500/15 dark:text-[#5EEAD4]';
    if (status === 'expired') return 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300';
    return 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300';
  };
  const statusLabel = (status: string) => {
    if (status === 'active') return 'نشط';
    if (status === 'used') return 'مستخدم بالكامل';
    if (status === 'expired') return 'منتهي';
    return 'موقوف';
  };

  const pendingBadge = analytics.pendingRequestsCount || 0;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-2.5 sm:p-5 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0A182E] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4 bg-gradient-to-l from-[#11151B] to-[#12305A] text-white">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-slate-950 shrink-0 shadow">
              <Ticket className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                مركز الدفع والاشتراكات والأكواد
              </h3>
              <p className="text-[11px] text-sky-200/90 truncate">
                مراجعة التحويلات، توليد الأكواد، إدارة الاشتراكات، وإحصائيات الإيرادات
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:block text-left bg-white/10 rounded-xl px-3 py-1.5 border border-white/15">
              <div className="text-[10px] text-sky-200">إجمالي الإيرادات</div>
              <div className="text-xs font-extrabold text-amber-300 tabular-nums">
                {formatRevenueSummary(analytics.revenueByCurrency)}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-white/75 hover:bg-white/10 hover:text-white"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#071326] px-4 py-2.5 overflow-x-auto">
          {[
            {
              id: 'requests' as const,
              label: pendingBadge > 0 ? `طلبات الدفع (${pendingBadge})` : 'طلبات الدفع',
              icon: Receipt,
              highlight: pendingBadge > 0,
            },
            { id: 'generate' as const, label: 'إنشاء أكواد', icon: Plus },
            { id: 'manage' as const, label: `إدارة الأكواد (${stats.total})`, icon: KeyRound },
            { id: 'access' as const, label: 'الطلاب والصلاحيات', icon: Users },
            { id: 'settings' as const, label: 'طرق الدفع', icon: Settings2 },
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
                    ? 'bg-[#11151B] dark:bg-sky-500 text-white dark:text-slate-950 shadow-sm'
                    : item.highlight
                      ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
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

          {/* TAB 1: Payment Requests */}
          {tab === 'requests' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { label: 'بانتظار المراجعة', val: analytics.pendingRequestsCount || 0, cls: 'text-amber-600 dark:text-amber-400' },
                  { label: 'طلبات مقبولة', val: analytics.approvedRequestsCount || 0, cls: 'text-emerald-600 dark:text-emerald-400' },
                  { label: 'تفعيلات بأكواد مدفوعة', val: analytics.paidCodeRedemptions || 0, cls: 'text-[#0F766E] dark:text-[#14B8A6]' },
                  { label: 'إجمالي الإيرادات', val: formatRevenueSummary(analytics.revenueByCurrency), cls: 'text-[#11151B] dark:text-amber-300' },
                ].map((k) => (
                  <div
                    key={k.label}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F1319] p-3"
                  >
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{k.label}</div>
                    <div className={`text-base sm:text-lg font-extrabold tabular-nums mt-0.5 truncate ${k.cls}`}>{k.val}</div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    { id: 'pending' as const, label: 'قيد المراجعة' },
                    { id: 'approved' as const, label: 'مقبولة' },
                    { id: 'rejected' as const, label: 'مرفوضة' },
                    { id: 'all' as const, label: 'الكل' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setReqFilter(f.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                        reqFilter === f.id
                          ? 'bg-[#11151B] dark:bg-sky-500 text-white dark:text-slate-950'
                          : 'bg-slate-100 dark:bg-[#0F1319] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => exportRequestsCsv(filteredRequests)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    تصدير CSV
                  </button>
                  <button
                    type="button"
                    onClick={loadRequests}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 cursor-pointer"
                    title="تحديث الطلبات"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {filteredRequests.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد طلبات دفع ضمن هذا الفلتر حالياً.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredRequests.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1319] p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-extrabold text-[#11151B] dark:text-white">
                              {r.studentName}
                            </span>
                            <span className="font-code-ltr text-[10px] text-slate-400">({r.studentAiId})</span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                                r.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                  : r.status === 'rejected'
                                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                              }`}
                            >
                              {r.status === 'approved' ? 'مقبول' : r.status === 'rejected' ? 'مرفوض' : 'بانتظار المراجعة'}
                            </span>
                          </div>
                          <div className="text-[11px] font-bold text-[#0A534D] dark:text-[#5EEAD4] mt-0.5">
                            {r.courseTitle} — {r.amount} {r.currency} · {formatDurationLabel(r.durationDays)}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap gap-2">
                            <span>الطريقة: {r.methodLabel}</span>
                            <span>·</span>
                            <span className="font-bold text-slate-700 dark:text-slate-200">المرجع: {r.senderInfo}</span>
                            <span>·</span>
                            <span>{new Date(r.createdAt).toLocaleString('ar-EG')}</span>
                          </div>
                          {r.studentNote && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                              ملاحظة الطالب: {r.studentNote}
                            </p>
                          )}
                          {r.reviewNote && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">
                              رد الإدارة ({r.reviewedByName}): {r.reviewNote}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {r.receiptImageUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewReceiptUrl(r.receiptImageUrl)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-blue-500" />
                              الإيصال
                            </button>
                          )}
                          {r.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                disabled={reviewingId === r.id}
                                onClick={() => handleReviewRequest(r.id, 'approve')}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-3 py-1.5 text-[11px] font-extrabold text-white cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                موافقة وتفعيل
                              </button>
                              <button
                                type="button"
                                disabled={reviewingId === r.id}
                                onClick={() => {
                                  setRejectDraftId(rejectDraftId === r.id ? null : r.id);
                                  setRejectReason('');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 px-3 py-1.5 text-[11px] font-extrabold text-white cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                رفض
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {rejectDraftId === r.id && (
                        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <input
                            type="text"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder="اكتب سبب الرفض (سيظهر للطالب في الإشعارات وسجل الطلبات)..."
                            className="flex-1 min-w-[200px] rounded-lg border border-rose-300 dark:border-rose-500/40 bg-slate-50 dark:bg-[#071326] px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={reviewingId === r.id}
                            onClick={() => handleReviewRequest(r.id, 'reject', rejectReason.trim())}
                            className="rounded-lg bg-rose-600 hover:bg-rose-500 px-3.5 py-1.5 text-xs font-extrabold text-white cursor-pointer"
                          >
                            تأكيد الرفض
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Generate Codes */}
          {tab === 'generate' && (
            <div className="space-y-4">
              <form onSubmit={handleGenerate} className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0F1319] p-4 sm:p-5 space-y-4">
                <div className="grid sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">نطاق الكود</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setScope('course')}
                        className={`rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                          scope === 'course'
                            ? 'border-[#0F766E] bg-[#0F766E] text-white'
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
                            ? 'border-[#11151B] bg-[#11151B] text-white dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950'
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
                            ? 'border-[#11151B] bg-[#11151B] text-white dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950'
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

                <div className="grid sm:grid-cols-4 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">مرات الاستخدام</label>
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
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">مدة الاشتراك للطالب</label>
                    <select
                      value={durationDays}
                      onChange={(e) => setDurationDays(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-white"
                    >
                      <option value={0}>مدى الحياة (حسب الكورس)</option>
                      <option value={30}>30 يوماً (شهر)</option>
                      <option value={90}>90 يوماً (3 أشهر)</option>
                      <option value={180}>180 يوماً (6 أشهر)</option>
                      <option value={365}>365 يوماً (سنة)</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">انتهاء الكود (اختياري)</label>
                    <input
                      type="date"
                      value={expiresAt}
                      onChange={(e) => setExpiresAt(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-200">ملاحظة / اسم الدفعة</label>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="مثال: سنتر القاهرة"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    الكود ينتهي في نهاية اليوم المحدد (23:59) ومحمي ضد التخمين والاستخدام المكرر.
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
                        TXT
                      </button>
                      <button
                        type="button"
                        onClick={() => exportCodesCsv(lastCreated)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E] hover:bg-blue-500 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        CSV
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 max-h-48 overflow-y-auto">
                    {lastCreated.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => copyText(c.code, c.id)}
                        className="flex items-center justify-between gap-1 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-white dark:bg-[#0B1930] px-2.5 py-1.5 font-code-ltr text-[11px] font-extrabold text-[#11151B] dark:text-white hover:border-emerald-500 transition cursor-pointer"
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

          {/* TAB 3: Manage Codes */}
          {tab === 'manage' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { label: 'الأكواد النشطة', val: stats.active, cls: 'text-emerald-600 dark:text-emerald-400' },
                  { label: 'إجمالي التفعيلات', val: stats.totalRedemptions, cls: 'text-[#0F766E] dark:text-[#14B8A6]' },
                  { label: 'مستخدم بالكامل', val: stats.used, cls: 'text-indigo-600 dark:text-indigo-400' },
                  { label: 'موقوف / منتهي', val: stats.revoked + stats.expired, cls: 'text-rose-600 dark:text-rose-400' },
                ].map((k) => (
                  <div
                    key={k.label}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F1319] p-3"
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
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  TXT
                </button>
                <button
                  type="button"
                  onClick={() => exportCodesCsv(filteredCodes)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={loadCodes}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 cursor-pointer"
                  title="تحديث"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {filteredCodes.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد أكواد مطابقة حالياً. ابدأ بإنشاء أكواد جديدة من تبويب «إنشاء أكواد».
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredCodes.map((c) => {
                    const isExp = expandedCodeId === c.id;
                    return (
                      <div
                        key={c.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1319] p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => copyText(c.code, c.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-[#071326] border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-code-ltr text-xs font-extrabold text-[#11151B] dark:text-white hover:border-sky-400 cursor-pointer"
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
                            {Number(c.durationDays) > 0 && (
                              <span className="rounded bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5 text-[10px] font-bold">
                                {c.durationDays} يوم
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums ml-1">
                              {c.usesCount}/{c.maxUses} استخدام
                            </span>
                            {Array.isArray(c.redemptions) && c.redemptions.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setExpandedCodeId(isExp ? null : c.id)}
                                className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[10px] font-bold text-[#0F766E] dark:text-[#14B8A6] cursor-pointer"
                              >
                                {isExp ? 'إخفاء' : `عرض (${c.redemptions.length})`}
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
                            {c.expiresAt && <span>ينتهي في: {new Date(c.expiresAt).toLocaleDateString('ar-EG')}</span>}
                          </div>
                        )}

                        {isExp && Array.isArray(c.redemptions) && c.redemptions.length > 0 && (
                          <div className="rounded-lg bg-slate-50 dark:bg-[#071326] border border-slate-100 dark:border-slate-800 p-2.5 space-y-1.5">
                            {c.redemptions.map((r: any, idx: number) => (
                              <div key={idx} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <span className="font-bold text-slate-800 dark:text-slate-100">
                                  {r.userName} <span className="font-code-ltr text-slate-400">({r.userAiId})</span>
                                  {Number(r.amountSnapshot) > 0 && (
                                    <span className="mr-2 text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">
                                      +{r.amountSnapshot} {r.currencySnapshot || 'ج.م'}
                                    </span>
                                  )}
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

          {/* TAB 4: Manual Student Access */}
          {tab === 'access' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  اختر النطاق أو الكورس لإدارة اشتراكات الطلاب
                </label>
                <select
                  value={accessCourseId}
                  onChange={(e) => setAccessCourseId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2.5 text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value="all">⭐ الباقة الشاملة (جميع الكورسات المدفوعة)</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} {c.isPaid ? `— مدفوع (${c.price || 0} ${c.currency || 'ج.م'})` : '— مجاني'}
                    </option>
                  ))}
                </select>
              </div>

              <form onSubmit={handleGrantAccess} className="grid sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={grantIdentifier}
                  onChange={(e) => setGrantIdentifier(e.target.value)}
                  placeholder="البريد الإلكتروني أو معرّف AI ID للطالب"
                  className="sm:col-span-6 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
                />
                <select
                  value={grantDurationDays}
                  onChange={(e) => setGrantDurationDays(Number(e.target.value))}
                  className="sm:col-span-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-2.5 py-2.5 text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value={0}>وصول دائم (مدى الحياة)</option>
                  <option value={30}>30 يوماً (شهر)</option>
                  <option value={90}>90 يوماً (3 أشهر)</option>
                  <option value={180}>180 يوماً (6 أشهر)</option>
                  <option value={365}>سنة كاملة</option>
                </select>
                <button
                  type="submit"
                  disabled={granting || !grantIdentifier.trim()}
                  className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-2.5 text-xs font-extrabold text-white cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" />
                  {granting ? 'جاري التفعيل...' : accessCourseId === 'all' ? 'منح باقة شاملة' : 'تفعيل للطالب'}
                </button>
              </form>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    الطلاب المفعّلون ({members.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => loadAccessMembers(accessCourseId)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F766E] dark:text-[#14B8A6] cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingMembers ? 'animate-spin' : ''}`} />
                    تحديث
                  </button>
                </div>

                {members.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    لا يوجد طلاب مفعّلون يدوياً أو بأكواد ضمن هذا النطاق حالياً.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {members.map((m) => (
                      <div
                        key={m.uid}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1319] px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-extrabold text-[#11151B] dark:text-white">{m.displayName}</span>
                            <span className="font-code-ltr text-[10px] text-slate-400">({m.aiId})</span>
                            {m.allAccess && (
                              <span className="rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 text-[10px] font-extrabold">
                                باقة شاملة
                              </span>
                            )}
                            {m.expiresAt ? (
                              <span className="rounded bg-blue-50 dark:bg-sky-500/15 text-[#0A534D] dark:text-[#5EEAD4] px-1.5 py-0.5 text-[10px] font-bold">
                                حتى {new Date(m.expiresAt).toLocaleDateString('ar-EG')}
                              </span>
                            ) : (
                              <span className="rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 text-[10px] font-bold">
                                مدى الحياة
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{m.email}</div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {accessCourseId === 'all' ? (
                            <button
                              type="button"
                              onClick={() => handleRevokeAccess(m.uid, true)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-500/30 px-2.5 py-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                              إيقاف الباقة
                            </button>
                          ) : m.allAccess ? (
                            <button
                              type="button"
                              onClick={() => handleRevokeAccess(m.uid, true)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 dark:border-amber-500/30 px-2.5 py-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/10 cursor-pointer"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                              سحب الباقة الشاملة
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleRevokeAccess(m.uid, false)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-500/30 px-2.5 py-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                              سحب الاشتراك
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: Payment Methods & Settings */}
          {tab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0F1319] p-4">
                <label className="flex items-center gap-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(settingsForm.allowManualRequests)}
                    onChange={(e) => setSettingsForm({ ...settingsForm, allowManualRequests: e.target.checked })}
                    className="h-4 w-4 rounded accent-amber-500"
                  />
                  السماح للطلاب بإرسال طلبات دفع وتحويل يدوي
                </label>
                <label className="flex items-center gap-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(settingsForm.requireReceiptImage)}
                    onChange={(e) => setSettingsForm({ ...settingsForm, requireReceiptImage: e.target.checked })}
                    className="h-4 w-4 rounded accent-amber-500"
                  />
                  جعل صورة إيصال التحويل إلزامية
                </label>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    وسيلة تواصل الدعم (واتساب / تيليجرام / هاتف)
                  </label>
                  <input
                    type="text"
                    value={settingsForm.supportContact || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, supportContact: e.target.value })}
                    placeholder="مثال: رقم أو رابط تواصل للدعم"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">العملة الافتراضية</label>
                  <select
                    value={settingsForm.defaultCurrency || 'ج.م'}
                    onChange={(e) => setSettingsForm({ ...settingsForm, defaultCurrency: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    <option value="ج.م">ج.م</option>
                    <option value="درهم">درهم</option>
                    <option value="ر.س">ر.س</option>
                    <option value="د.ت">د.ت</option>
                    <option value="$">$</option>
                  </select>
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    ملاحظة عامة تظهر للطلاب في شاشة الدفع
                  </label>
                  <textarea
                    rows={2}
                    value={settingsForm.generalNote || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, generalNote: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#071326] px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-extrabold text-[#11151B] dark:text-white">
                    طرق الدفع المتاحة ({(settingsForm.methods || []).length})
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      setSettingsForm({
                        ...settingsForm,
                        methods: [
                          ...(settingsForm.methods || []),
                          {
                            id: `method_${Date.now()}`,
                            label: 'طريقة دفع جديدة',
                            type: 'wallet',
                            accountValue: '',
                            accountHolder: '',
                            instructions: '',
                            enabled: true,
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0F766E] hover:bg-blue-500 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    إضافة طريقة
                  </button>
                </div>

                {(settingsForm.methods || []).map((m: any, idx: number) => {
                  const updateMethod = (patch: Record<string, any>) => {
                    const next = [...(settingsForm.methods || [])];
                    next[idx] = { ...next[idx], ...patch };
                    setSettingsForm({ ...settingsForm, methods: next });
                  };
                  return (
                    <div
                      key={m.id || idx}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(m.enabled)}
                            onChange={(e) => updateMethod({ enabled: e.target.checked })}
                            className="h-4 w-4 accent-emerald-600"
                          />
                          مفعّلة للطلاب
                        </label>
                        {(settingsForm.methods || []).length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = (settingsForm.methods || []).filter((_: any, i: number) => i !== idx);
                              setSettingsForm({ ...settingsForm, methods: next });
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-500 hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            حذف
                          </button>
                        )}
                      </div>
                      <div className="grid sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={m.label || ''}
                          onChange={(e) => updateMethod({ label: e.target.value })}
                          placeholder="اسم الطريقة (مثال: فودافون كاش)"
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071326] px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-white"
                        />
                        <input
                          type="text"
                          dir="ltr"
                          value={m.accountValue || ''}
                          onChange={(e) => updateMethod({ accountValue: e.target.value })}
                          placeholder="رقم المحفظة / IBAN / InstaPay"
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071326] px-2.5 py-2 text-xs font-code-ltr text-slate-900 dark:text-white"
                        />
                        <input
                          type="text"
                          value={m.accountHolder || ''}
                          onChange={(e) => updateMethod({ accountHolder: e.target.value })}
                          placeholder="اسم صاحب الحساب (اختياري)"
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071326] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <input
                        type="text"
                        value={m.instructions || ''}
                        onChange={(e) => updateMethod({ instructions: e.target.value })}
                        placeholder="تعليمات التحويل للطلاب..."
                        className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#071326] px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 px-6 py-2.5 text-xs font-extrabold text-slate-950 shadow-sm cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  {savingSettings ? 'جاري الحفظ...' : 'حفظ إعدادات الدفع'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Receipt Lightbox */}
      {previewReceiptUrl && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/90 p-4"
          onClick={(e) => {
            e.stopPropagation();
            setPreviewReceiptUrl(null);
          }}
        >
          <div className="relative max-w-3xl w-full flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewReceiptUrl(null)}
              className="self-end rounded-xl bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
            >
              إغلاق المعاينة
            </button>
            <img
              src={previewReceiptUrl}
              alt="معاينة إيصال التحويل"
              className="max-h-[80vh] w-auto rounded-2xl border border-white/15 bg-slate-900 object-contain shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
