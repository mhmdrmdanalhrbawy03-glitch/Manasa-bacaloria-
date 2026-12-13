import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  Headphones,
  HelpCircle,
  Image as ImageIcon,
  Paperclip,
  RefreshCw,
  Send,
  ShieldCheck,
  Ticket,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, clearClientCache } from '../lib/api';
import { prepareAttachmentForWire, resolveMediaPlayableUrl } from '../lib/mediaStorage';
import { isLikelyMojibake } from '../lib/textSanitize';
import type { UserProfile } from '../types';

interface TechnicalSupportModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onRequireAuth: () => void;
  initialTab?: 'new_ticket' | 'my_tickets' | 'diagnostics' | 'faq';
}

interface WireAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  storedLocally?: boolean;
}

const CATEGORIES = [
  'مشكلة تقنية أو خطأ في العرض',
  'تصحيح اسم الحساب أو البيانات',
  'الكورسات والملفات والفيديو',
  'الامتحانات والنتائج والتظلمات',
  'بلاغ عن محتوى مخالف',
  'اقتراح تطوير وميزة جديدة',
];

const FAQS = [
  {
    q: 'كيف أرفع ملفات أو فيديوهات كبيرة بدون قيود؟',
    a: 'يدعم مركز الرفع في المكتبة والأكاديمية جميع الأحجام: تُرفع الملفات القياسية مباشرة للخادم، بينما تُحفظ الفيديوهات والملفات الضخمة محلياً بصورة فائقة السرعة وتُربط بحسابك للتشغيل الفوري داخل المشغل المحمي.',
  },
  {
    q: 'ماذا أفعل إذا ظهر اسمي برموز غير واضحة سابقاً؟',
    a: 'تم تحديث نظام الترميز بالكامل لإصلاح الأسماء العربية تلقائياً. يمكنك أيضاً تحديث اسم العرض من نافذة المدينة الرقمية أو فتح تذكرة هنا.',
  },
  {
    q: 'ما هو معرّف AI ID الخاص بي وكيف أستخدمه؟',
    a: 'معرّف رقمي موحد (مثل MNR-XXXXXX) يتيح لك الدخول السريع برمز PIN من إعدادات الحساب، كما يُعرض على العلامة المائية لحماية دروسك.',
  },
  {
    q: 'كم يستغرق الرد على تذاكر الدعم الفني؟',
    a: 'تصل التذاكر فوراً إلى مركز السيطرة الإداري وتظهر حالة معالجتها ورد الإدارة مباشرة داخل تبويب "تذاكري وردود الإدارة".',
  },
];

export default function TechnicalSupportModal({
  isOpen,
  onClose,
  user,
  onRequireAuth,
  initialTab = 'new_ticket',
}: TechnicalSupportModalProps) {
  const [tab, setTab] = useState<'new_ticket' | 'my_tickets' | 'diagnostics' | 'faq'>(initialTab);
  const [kind, setKind] = useState<'report' | 'suggestion'>('report');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [priority, setPriority] = useState<'normal' | 'high' | 'urgent'>('normal');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState<WireAttachment[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [myTickets, setMyTickets] = useState<any[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [resolvedAttachmentUrls, setResolvedAttachmentUrls] = useState<Record<string, string>>({});

  const [diagRunning, setDiagRunning] = useState(false);
  const [diagReport, setDiagReport] = useState<{
    healthOk: boolean;
    aiConfigured: boolean;
    authValid: boolean;
    nameHealthy: boolean;
    checkedAt: string;
  } | null>(null);

  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setStatusMsg('');
    setErrorMsg('');
  }, [isOpen, initialTab]);

  const loadMyTickets = async () => {
    if (!user) return;
    setLoadingTickets(true);
    try {
      const res = await apiFetch<{ reports: any[] }>('/api/platform/my-reports');
      const items = res.reports || [];
      setMyTickets(items);
      // Resolve any idb:// attachment links cleanly
      const map: Record<string, string> = {};
      for (const item of items) {
        for (const att of item.attachments || []) {
          if (typeof att.dataUrl === 'string' && att.dataUrl.startsWith('idb://')) {
            const resolved = await resolveMediaPlayableUrl(att.dataUrl).catch(() => '');
            if (resolved) map[att.dataUrl] = resolved;
          }
        }
      }
      setResolvedAttachmentUrls(map);
    } catch {
      setMyTickets([]);
    } finally {
      setLoadingTickets(false);
    }
  };

  useEffect(() => {
    if (isOpen && tab === 'my_tickets' && user) {
      loadMyTickets();
    }
  }, [isOpen, tab, user?.uid]);

  const runDiagnostics = async () => {
    setDiagRunning(true);
    try {
      const health = await apiFetch<any>('/api/health').catch(() => null);
      const authMe = user ? await apiFetch<any>('/api/platform/auth/me').catch(() => null) : null;
      const nameHealthy = user ? !isLikelyMojibake(user.displayName || '') && !isLikelyMojibake(user.username || '') : true;
      setDiagReport({
        healthOk: Boolean(health?.status === 'ok'),
        aiConfigured: Boolean(health?.aiConfigured),
        authValid: user ? Boolean(authMe?.user?.uid) : false,
        nameHealthy,
        checkedAt: new Date().toLocaleTimeString('ar-EG'),
      });
    } finally {
      setDiagRunning(false);
    }
  };

  useEffect(() => {
    if (isOpen && tab === 'diagnostics') {
      runDiagnostics();
    }
  }, [isOpen, tab]);

  if (!isOpen) return null;

  const handlePickFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg('');
    const prepared: WireAttachment[] = [];
    for (const file of Array.from(fileList)) {
      const item = await prepareAttachmentForWire(file);
      prepared.push(item);
    }
    if (prepared.length > 0) {
      setAttachments((prev) => [...prev, ...prepared].slice(0, 12));
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].kind === 'file') {
        const f = items[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      await handlePickFiles(files);
    }
  };

  const submitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!description.trim() && attachments.length === 0) {
      setErrorMsg('يرجى كتابة تفاصيل المشكلة أو إرفاق لقطة شاشة/ملف قبل الإرسال.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await apiFetch('/api/platform/reports', {
        method: 'POST',
        body: JSON.stringify({
          kind: category.includes('اقتراح') ? 'suggestion' : kind,
          category,
          priority,
          reason: description.trim() || `مرفق دعم فني (${category})`,
          attachments: attachments.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            size: a.size,
            dataUrl: a.dataUrl,
          })),
        }),
      });
      setDescription('');
      setAttachments([]);
      setStatusMsg('تم إرسال تذكرة الدعم الفني بنجاح! يمكنك متابعة الرد في تبويب «تذاكري وردود الإدارة».');
      loadMyTickets();
    } catch (err: any) {
      setErrorMsg(err.message || 'تعذر إرسال التذكرة حالياً.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-md">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          handlePickFiles(e.dataTransfer.files);
        }}
        className={`animate-modal-pop flex h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border bg-white text-slate-900 shadow-2xl dark:bg-[#0B141A] dark:text-slate-100 ${
          dragActive ? 'border-emerald-400 ring-2 ring-emerald-400/50' : 'border-slate-200 dark:border-emerald-500/30'
        }`}
      >
        {/* Standalone Support Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-gradient-to-l from-emerald-950 via-[#063B28] to-teal-950 px-5 py-4 text-white dark:border-emerald-900/50">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/50 bg-emerald-400/15 text-emerald-300">
              <Headphones className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm sm:text-base font-extrabold">مركز الدعم الفني والتذاكر الرسمي</h2>
              <p className="truncate text-[11px] text-emerald-200/80">
                قسم مستقل عن المساعد الذكي · رفع ملفات وصور بلا قيود · متابعة مباشرة مع الإدارة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white/10 p-2 text-white hover:bg-white/20"
            aria-label="إغلاق مركز الدعم الفني"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold dark:border-slate-800 dark:bg-slate-950/80">
          {[
            { id: 'new_ticket', label: 'فتح تذكرة دعم جديدة', icon: Ticket },
            { id: 'my_tickets', label: 'تذاكري وردود الإدارة', icon: Clock },
            { id: 'diagnostics', label: 'فحص الحساب والاتصال', icon: Activity },
            { id: 'faq', label: 'الأسئلة الشائعة', icon: HelpCircle },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as any)}
                className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 whitespace-nowrap shrink-0 transition ${
                  active
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {statusMsg && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
              <span>{statusMsg}</span>
              <button type="button" onClick={() => setStatusMsg('')} className="underline shrink-0">إخفاء</button>
            </div>
          )}
          {errorMsg && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg('')} className="underline shrink-0">إغلاق</button>
            </div>
          )}

          {/* TAB 1: NEW TICKET */}
          {tab === 'new_ticket' && (
            <form onSubmit={submitTicket} onPaste={handlePaste} className="space-y-4">
              {!user && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs dark:border-amber-700/60 dark:bg-amber-950/40">
                  <span className="font-semibold text-amber-900 dark:text-amber-200">
                    سجّل الدخول بحسابك لربط تذكرة الدعم الفني بمعرّفك ومتابعة رد الإدارة.
                  </span>
                  <button
                    type="button"
                    onClick={onRequireAuth}
                    className="rounded-xl bg-amber-500 px-3.5 py-1.5 font-extrabold text-slate-950 hover:bg-amber-400"
                  >
                    تسجيل الدخول
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">تصنيف الطلب</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">درجة الأهمية</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as any)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="normal">عادي</option>
                    <option value="high">مهم</option>
                    <option value="urgent">طارئ</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setKind('report')}
                  className={`rounded-xl px-3.5 py-2 font-bold border transition ${
                    kind === 'report'
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  تذكرة دعم فني / مشكلة
                </button>
                <button
                  type="button"
                  onClick={() => setKind('suggestion')}
                  className={`rounded-xl px-3.5 py-2 font-bold border transition ${
                    kind === 'suggestion'
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  اقتراح ميزة أو تحسين
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">تفاصيل المشكلة أو الطلب</label>
                <textarea
                  rows={4}
                  dir="auto"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="اشرح ما حدث بوضوح... كما يمكنك لصق لقطة شاشة مباشرة (Ctrl+V) أو سحب أي صورة/ملف/فيديو لإرفاقه."
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-sm focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 bidi-safe"
                />
              </div>

              {/* Unlimited Drag & Drop Attachment Zone */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    المرفقات (صور، فيديوهات، مستندات — بدون حد للحجم)
                  </span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600/40 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-200"
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                    <span>اختيار صور أو ملفات</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="*/*"
                    className="hidden"
                    onChange={(e) => {
                      handlePickFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </div>

                {attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                      >
                        {att.mimeType.startsWith('image/') && att.dataUrl.startsWith('data:') ? (
                          <img src={att.dataUrl} alt={att.name} className="h-8 w-8 rounded-lg object-cover" />
                        ) : (
                          <FileText className="h-4 w-4 text-emerald-600 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div dir="auto" className="max-w-[140px] truncate font-semibold bidi-safe">{att.name}</div>
                          <div className="font-mono-num text-[10px] text-slate-500">
                            {att.size >= 1024 * 1024 ? `${(att.size / (1024 * 1024)).toFixed(1)} MB` : `${Math.round(att.size / 1024)} KB`}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                          className="text-rose-500 hover:text-rose-400"
                          aria-label="حذف المرفق"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-700 py-3 text-sm font-extrabold text-white hover:bg-emerald-600 disabled:opacity-50 transition"
              >
                <Send className="h-4 w-4" />
                <span>{submitting ? 'جاري إرسال التذكرة للإدارة...' : 'إرسال التذكرة إلى فريق الدعم الفني'}</span>
              </button>
            </form>
          )}

          {/* TAB 2: MY TICKETS */}
          {tab === 'my_tickets' && (
            <div className="space-y-3">
              {!user ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center space-y-3 dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-sm font-semibold">سجّل الدخول للاطلاع على تذاكر الدعم الفني السابقة وردود الإدارة.</p>
                  <button
                    type="button"
                    onClick={onRequireAuth}
                    className="rounded-xl bg-emerald-700 px-5 py-2 text-xs font-bold text-white"
                  >
                    تسجيل الدخول
                  </button>
                </div>
              ) : loadingTickets ? (
                <div className="py-10 text-center text-xs text-slate-500">جاري تحميل تذاكرك...</div>
              ) : myTickets.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  لم ترسل أي تذاكر دعم فني بعد.
                </div>
              ) : (
                myTickets.map((t) => {
                  const resolved = t.status === 'resolved';
                  return (
                    <div
                      key={t.id}
                      className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/90"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <span>{t.category || (t.kind === 'suggestion' ? 'اقتراح تطوير' : 'تذكرة دعم فني')}</span>
                          {t.priority === 'urgent' && (
                            <span className="rounded-md bg-rose-100 px-2 py-0.5 text-[10px] text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                              طارئ
                            </span>
                          )}
                        </div>
                        <span
                          className={`font-bold ${
                            resolved ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {resolved ? 'تمت المعالجة ✓' : 'قيد المراجعة'} · {new Date(t.createdAt).toLocaleDateString('ar-EG')}
                        </span>
                      </div>

                      <p dir="auto" className="text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap bidi-safe">
                        {t.reason}
                      </p>

                      {Array.isArray(t.attachments) && t.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {t.attachments.map((att: any, idx: number) => {
                            const href = resolvedAttachmentUrls[att.dataUrl] || att.dataUrl || '';
                            if (!href) return null;
                            return String(att.mimeType || '').startsWith('image/') ? (
                              <a key={idx} href={href} download={att.name} className="block overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700">
                                <img src={href} alt={att.name} className="h-14 w-20 object-cover" />
                              </a>
                            ) : (
                              <a
                                key={idx}
                                href={href}
                                download={att.name}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                              >
                                <ImageIcon className="h-3 w-3 text-emerald-500" />
                                <span dir="auto" className="bidi-safe">{att.name}</span>
                              </a>
                            );
                          })}
                        </div>
                      )}

                      {t.resolutionNote && (
                        <div className="rounded-xl border border-emerald-300/60 bg-emerald-50 p-3 text-emerald-950 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                          <span className="font-bold">رد الإدارة: </span>
                          <span dir="auto" className="bidi-safe">{t.resolutionNote}</span>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: DIAGNOSTICS */}
          {tab === 'diagnostics' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">التشخيص الذاتي السريع للمنصة</h3>
                <button
                  type="button"
                  onClick={runDiagnostics}
                  disabled={diagRunning}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white dark:bg-emerald-700"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${diagRunning ? 'animate-spin' : ''}`} />
                  <span>إعادة الفحص</span>
                </button>
              </div>

              {diagReport && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  {[
                    { label: 'اتصال خادم المنصة', ok: diagReport.healthOk, okText: 'متصل ومستقر', failText: 'تعذر الوصول للخادم' },
                    { label: 'خدمة المساعد الذكي', ok: diagReport.aiConfigured, okText: 'مفعّلة وجاهزة', failText: 'تعمل بالوضع الاحتياطي' },
                    { label: 'حالة الجلسة والحساب', ok: !user || diagReport.authValid, okText: user ? 'جلسة موثقة' : 'تصفح كزائر', failText: 'يرجى إعادة تسجيل الدخول' },
                    { label: 'سلامة ترميز الاسم العربي', ok: diagReport.nameHealthy, okText: 'سليم (UTF-8 / NFC)', failText: 'بحاجة لتحديث الاسم' },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900"
                    >
                      <span className="font-semibold">{item.label}</span>
                      <span className={`inline-flex items-center gap-1 font-bold ${item.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}`}>
                        {item.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                        <span>{item.ok ? item.okText : item.failText}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <span>إصلاح فوري للبيانات المؤقتة إذا واجهت بطئاً أو عدم تحديث في القائمة</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    clearClientCache();
                    setStatusMsg('تم تحديث الذاكرة المؤقتة للمتصفح بنجاح.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-bold hover:border-emerald-500 dark:border-slate-700 dark:bg-slate-800"
                >
                  <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                  <span>تحديث الكاش</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: FAQ */}
          {tab === 'faq' && (
            <div className="space-y-2.5">
              {FAQS.map((item, idx) => {
                const open = openFaqIdx === idx;
                return (
                  <div
                    key={item.q}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(open ? null : idx)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-right text-xs sm:text-sm font-bold"
                    >
                      <span>{item.q}</span>
                      <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                    {open && (
                      <div className="border-t border-slate-200 px-4 py-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
