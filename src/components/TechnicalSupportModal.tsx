import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FileText,
  Headphones,
  HelpCircle,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import { apiFetch, clearClientCache } from '../lib/api';
import {
  fetchSupportThreadsFromFirestore,
  hasVerifiedFirebaseAuth,
  readSupportSnapshot,
  syncSupportThreadToFirestore,
  writeSupportSnapshot,
} from '../lib/firestoreSync';
import { prepareAttachmentForWire, resolveMediaPlayableUrl } from '../lib/mediaStorage';
import { isLikelyMojibake } from '../lib/textSanitize';
import supportSpecialistAvatar from '../assets/images/support_specialist_avatar_1797333155255.jpg';
import type { UserProfile } from '../types';

interface TechnicalSupportModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onRequireAuth: () => void;
  initialTab?: 'live_chat' | 'diagnostics' | 'faq';
}

interface WireAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  storedLocally?: boolean;
}

interface SupportAttachmentItem {
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}

interface SupportMessageItem {
  id: string;
  senderUid: string;
  senderName: string;
  senderAiId: string;
  senderTier: number;
  isStaffReply: boolean;
  text: string;
  attachments?: SupportAttachmentItem[];
  createdAt: string;
}

interface SupportThreadItem {
  uid: string;
  userName: string;
  userAiId: string;
  bacTrack: string;
  topic: string;
  status: 'open' | 'resolved';
  unreadForStaff: number;
  unreadForUser: number;
  createdAt: string;
  updatedAt: string;
  messages: SupportMessageItem[];
}

const STARTER_TOPICS = [
  'استفسار عن درس أو كورس',
  'مشكلة تقنية أو تسجيل الدخول',
  'تصحيح الاسم أو الشعبة',
  'استفسار عن الامتحانات والملفات',
];

const FAQS = [
  {
    q: 'كيف يعمل الدعم الفني المباشر بدلاً من التذاكر؟',
    a: 'تتواصل هنا في محادثة فورية واحدة مع فريق الإدارة والمالك. يمكنك إرسال رسائلك أو لصق لقطات الشاشة (Ctrl+V) ومتابعة الردود مباشرة دون انتظار أرقام تذاكر.',
  },
  {
    q: 'من يمكنه رفع الملفات وإنشاء الكورسات في المنصة؟',
    a: 'إنشاء المواد والكورسات ورفع الملفات والامتحانات متاح للمالك والمشرفين المعتمدين لضمان جودة المنهج ومصداقية المحتوى.',
  },
  {
    q: 'ما هو معرّف AI ID الخاص بي وكيف أستخدمه؟',
    a: 'معرّف رقمي فريد (مثل MNR-XXXXXX) يتيح لك الدخول السريع برمز PIN من إعدادات الحساب، كما يُعرض على العلامة المائية لحماية دروسك.',
  },
  {
    q: 'ماذا أفعل إذا واجهت مشكلة في تحميل درس أو عرض ملف؟',
    a: 'أرسل لقطة شاشة هنا في الدعم المباشر، كما يمكنك فحص حالة الخادم وتحديث الكاش من تبويب «فحص الحساب والاتصال».',
  },
];

export default function TechnicalSupportModal({
  isOpen,
  onClose,
  user,
  onRequireAuth,
  initialTab = 'live_chat',
}: TechnicalSupportModalProps) {
  const isStaff = Boolean(user && !user.isSuspended && user.tier >= 1 && user.tier <= 10);

  const [tab, setTab] = useState<'live_chat' | 'diagnostics' | 'faq'>(initialTab);
  const [threads, setThreads] = useState<SupportThreadItem[]>([]);
  const [activeThread, setActiveThread] = useState<SupportThreadItem | null>(null);
  const [selectedUid, setSelectedUid] = useState<string>('');
  const [threadFilter, setThreadFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [threadSearch, setThreadSearch] = useState('');
  const [loadingChat, setLoadingChat] = useState(false);

  const [topic, setTopic] = useState(STARTER_TOPICS[0]);
  const [messageText, setMessageText] = useState('');
  const [attachments, setAttachments] = useState<WireAttachment[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [sending, setSending] = useState(false);
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);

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
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const lastMsgCountRef = useRef<number>(0);

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setStatusMsg('');
    setErrorMsg('');
  }, [isOpen, initialTab]);

  const resolveAttachmentLinks = async (thread: SupportThreadItem | null) => {
    if (!thread) return;
    const entries: Array<[string, string]> = [];
    for (const m of thread.messages || []) {
      for (const att of m.attachments || []) {
        if (typeof att.dataUrl === 'string' && att.dataUrl.startsWith('idb://') && !resolvedUrls[att.dataUrl]) {
          const url = await resolveMediaPlayableUrl(att.dataUrl).catch(() => '');
          if (url) entries.push([att.dataUrl, url]);
        }
      }
    }
    if (entries.length > 0) {
      setResolvedUrls((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
    }
  };

  const loadLiveSupport = async (uidOverride?: string, silent = false) => {
    if (!user) return;
    const cached = readSupportSnapshot();
    if (!silent && threads.length === 0 && cached.threads.length > 0) {
      setThreads(cached.threads);
      if (!activeThread) setActiveThread(cached.threads[0] || null);
    }
    if (!silent) setLoadingChat(true);
    try {
      const target = uidOverride ?? selectedUid;
      const query = isStaff && target ? `?uid=${encodeURIComponent(target)}` : '';
      const [res, cloudThreads] = await Promise.all([
        apiFetch<{
          isStaff: boolean;
          threads: SupportThreadItem[];
          thread: SupportThreadItem | null;
        }>(`/api/platform/support/live${query}`),
        hasVerifiedFirebaseAuth() ? fetchSupportThreadsFromFirestore(isStaff).catch(() => []) : Promise.resolve([]),
      ]);

      const serverThreads: SupportThreadItem[] = Array.isArray(res.threads) ? res.threads : [];
      const threadMap = new Map<string, SupportThreadItem>();
      for (const t of [...(cached.threads || []), ...cloudThreads, ...serverThreads]) {
        if (!t?.uid) continue;
        if (!isStaff && t.uid !== user.uid) continue;
        const prev = threadMap.get(t.uid);
        if (!prev) {
          threadMap.set(t.uid, t);
        } else {
          const msgMap = new Map<string, SupportMessageItem>();
          for (const m of prev.messages || []) msgMap.set(m.id, m);
          for (const m of t.messages || []) msgMap.set(m.id, m);
          const mergedMsgs = Array.from(msgMap.values()).sort(
            (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
          );
          const prevTs = new Date(prev.updatedAt || prev.createdAt || 0).getTime();
          const nextTs = new Date(t.updatedAt || t.createdAt || 0).getTime();
          const winner = nextTs >= prevTs ? t : prev;
          threadMap.set(t.uid, { ...winner, messages: mergedMsgs });
        }
      }
      const mergedThreads = Array.from(threadMap.values()).sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
      const resolvedActive =
        (target && threadMap.get(target)) ||
        (res.thread?.uid && threadMap.get(res.thread.uid)) ||
        mergedThreads[0] ||
        null;

      setThreads(mergedThreads);
      setActiveThread(resolvedActive);
      writeSupportSnapshot(mergedThreads);
      if (isStaff && resolvedActive && !selectedUid) {
        setSelectedUid(resolvedActive.uid);
      }
      if (isStaff) {
        const serverMap = new Map(serverThreads.map((t) => [t.uid, (t.messages || []).length]));
        const missingOnServer = mergedThreads.filter(
          (t) => !serverMap.has(t.uid) || (t.messages?.length || 0) > (serverMap.get(t.uid) || 0)
        );
        if (missingOnServer.length > 0) {
          apiFetch('/api/platform/admin/bootstrap-sync', {
            method: 'POST',
            body: JSON.stringify({ supportThreads: missingOnServer }),
          }).catch(() => {});
        }
      }
      await resolveAttachmentLinks(resolvedActive);
    } catch (err: any) {
      if (!silent) setErrorMsg(err.message || 'تعذر تحميل محادثة الدعم المباشر.');
    } finally {
      if (!silent) setLoadingChat(false);
    }
  };

  useEffect(() => {
    if (!isOpen || tab !== 'live_chat' || !user) return;
    loadLiveSupport(selectedUid || undefined, false);
    const timer = window.setInterval(() => {
      loadLiveSupport(selectedUid || undefined, true);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [isOpen, tab, user?.uid, selectedUid, isStaff]);

  useEffect(() => {
    const count = activeThread?.messages?.length || 0;
    if (count !== lastMsgCountRef.current) {
      lastMsgCountRef.current = count;
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeThread?.uid, activeThread?.messages?.length]);

  const runDiagnostics = async () => {
    setDiagRunning(true);
    try {
      const health = await apiFetch<any>('/api/health').catch(() => null);
      const authMe = user ? await apiFetch<any>('/api/platform/auth/me').catch(() => null) : null;
      const nameHealthy = user
        ? !isLikelyMojibake(user.displayName || '') && !isLikelyMojibake(user.username || '')
        : true;
      setDiagReport({
        healthOk: Boolean(health?.ok === true || health?.status === 'ok'),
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

  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!messageText.trim() && attachments.length === 0) return;
    if (isStaff && !activeThread && !selectedUid) {
      setErrorMsg('اختر محادثة من القائمة للرد عليها.');
      return;
    }

    setSending(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ thread: SupportThreadItem; message?: SupportMessageItem }>(
        '/api/platform/support/live/message',
        {
          method: 'POST',
          body: JSON.stringify({
            targetUid: isStaff ? activeThread?.uid || selectedUid : undefined,
            topic: !isStaff ? topic : undefined,
            text: messageText.trim(),
            attachments: attachments.map((a) => ({
              name: a.name,
              mimeType: a.mimeType,
              size: a.size,
              dataUrl: a.dataUrl,
            })),
          }),
        }
      );
      setMessageText('');
      setAttachments([]);
      if (res.thread) {
        setActiveThread(res.thread);
        setThreads((prev) => {
          const exists = prev.some((t) => t.uid === res.thread.uid);
          const updated = exists
            ? prev.map((t) => (t.uid === res.thread.uid ? res.thread : t))
            : [res.thread, ...prev];
          const sorted = [...updated].sort(
            (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          );
          writeSupportSnapshot(sorted);
          return sorted;
        });
        if (hasVerifiedFirebaseAuth()) {
          const latestMsg =
            res.message || res.thread.messages?.[Math.max(0, (res.thread.messages?.length || 1) - 1)];
          syncSupportThreadToFirestore(res.thread, latestMsg).catch(() => {});
        }
        await resolveAttachmentLinks(res.thread);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'تعذر إرسال الرسالة.');
    } finally {
      setSending(false);
    }
  };

  const toggleThreadStatus = async () => {
    if (!isStaff || !activeThread) return;
    const nextStatus = activeThread.status === 'resolved' ? 'open' : 'resolved';
    setTogglingStatus(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<{ thread: SupportThreadItem }>(
        `/api/platform/support/live/${activeThread.uid}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      if (res.thread) {
        setActiveThread(res.thread);
        setThreads((prev) => {
          const updated = prev.map((t) => (t.uid === res.thread.uid ? res.thread : t));
          writeSupportSnapshot(updated);
          return updated;
        });
        if (hasVerifiedFirebaseAuth()) {
          syncSupportThreadToFirestore(res.thread).catch(() => {});
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'تعذر تحديث حالة المحادثة.');
    } finally {
      setTogglingStatus(false);
    }
  };

  const filteredThreads = threads.filter((t) => {
    if (threadFilter !== 'all' && t.status !== threadFilter) return false;
    const q = threadSearch.trim().toLowerCase();
    if (!q) return true;
    return `${t.userName} ${t.userAiId} ${t.topic} ${t.bacTrack}`.toLowerCase().includes(q);
  });

  const renderMessageBubble = (m: SupportMessageItem) => {
    const isMine = Boolean(user && m.senderUid === user.uid);
    return (
      <div key={m.id} className={`flex flex-col ${isMine ? 'items-start' : 'items-end'}`}>
        <div
          className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs sm:text-sm space-y-2 shadow-xs ${
            isMine
              ? 'bg-gradient-to-l from-[#0D655E] to-[#0F766E] text-white rounded-tr-sm'
              : m.isStaffReply
              ? 'border border-blue-200/80 bg-white text-[#11151B] dark:border-sky-500/30 dark:bg-[#112446] dark:text-slate-100 rounded-tl-sm'
              : 'border border-slate-200 bg-white text-[#11151B] dark:border-slate-700/80 dark:bg-[#0F1319] dark:text-slate-100 rounded-tl-sm'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] opacity-80">
            <span dir="auto" className="font-extrabold bidi-safe">
              {m.isStaffReply ? `${m.senderName} · إدارة المنصة` : m.senderName}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              {new Date(m.createdAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
          {m.text && (
            <p dir="auto" className="whitespace-pre-wrap leading-relaxed bidi-safe">
              {m.text}
            </p>
          )}
          {Array.isArray(m.attachments) && m.attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {m.attachments.map((att, idx) => {
                const href = resolvedUrls[att.dataUrl] || att.dataUrl || '';
                if (!href) return null;
                if (String(att.mimeType || '').startsWith('image/')) {
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setLightboxImg(href)}
                      className="group relative overflow-hidden rounded-xl border border-white/25 bg-black/20"
                    >
                      <img src={href} alt={att.name} className="h-24 w-32 object-cover" />
                      <span className="absolute bottom-1 left-1 rounded bg-slate-950/75 p-1 text-white opacity-0 transition group-hover:opacity-100">
                        <ZoomIn className="h-3 w-3" />
                      </span>
                    </button>
                  );
                }
                return (
                  <a
                    key={idx}
                    href={href}
                    download={att.name}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-black/15 px-2.5 py-1 text-[11px] underline"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span dir="auto" className="bidi-safe">{att.name}</span>
                  </a>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  const openCount = threads.filter((t) => t.status === 'open').length;
  const resolvedCount = threads.filter((t) => t.status === 'resolved').length;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 p-0 sm:p-4 backdrop-blur-md">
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
        className={`animate-modal-pop flex h-[92vh] w-full ${
          isStaff ? 'max-w-5xl' : 'max-w-3xl'
        } flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border bg-[#F5F5F2] text-[#11151B] shadow-2xl dark:bg-[#071225] dark:text-slate-100 transition-colors ${
          dragActive ? 'border-[#0F766E] ring-2 ring-[#0F766E]/40' : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {/* Architectural Royal Navy Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-gradient-to-l from-[#08224C] via-[#0D2E66] to-[#11151B] px-5 py-4 text-white">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-2xl border border-white/20 bg-white/10 shadow-sm">
              <img
                src={supportSpecialistAvatar}
                alt="مركز الدعم المباشر"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm sm:text-base font-extrabold">
                  {isStaff ? 'صندوق الدعم الفني المباشر' : 'مركز الدعم الفني المباشر'}
                </h2>
              </div>
              <p className="truncate text-[11px] text-blue-100/80 mt-0.5">
                تواصل مباشر وفوري مع فريق المنصة · يدعم الصور والملفات ولصق لقطات الشاشة (Ctrl+V)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white/10 p-2 text-white hover:bg-white/20 transition shrink-0"
            aria-label="إغلاق الدعم المباشر"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Clean Underline Navigation Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200/90 bg-white px-5 text-xs font-bold dark:border-slate-800 dark:bg-[#0D1016]">
          {[
            { id: 'live_chat', label: isStaff ? 'المحادثات المباشرة' : 'المحادثة المباشرة', icon: MessageSquare },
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
                className={`flex items-center gap-2 border-b-2 px-3.5 py-3 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'border-[#0F766E] dark:border-sky-400 text-[#0F766E] dark:text-[#5EEAD4]'
                    : 'border-transparent text-slate-500 hover:text-[#11151B] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Status / Error Banners */}
        {statusMsg && (
          <div className="mx-5 mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200">
            <span>{statusMsg}</span>
            <button type="button" onClick={() => setStatusMsg('')} className="underline shrink-0">
              إخفاء
            </button>
          </div>
        )}
        {errorMsg && (
          <div className="mx-5 mt-3 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')} className="underline shrink-0">
              إغلاق
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-hidden p-4 sm:p-5 flex flex-col">
          {/* TAB 1: DIRECT LIVE SUPPORT CHAT */}
          {tab === 'live_chat' && (
            !user ? (
              <div className="m-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0F1319]">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#0F766E] dark:bg-blue-950/60 dark:text-[#14B8A6]">
                  <Headphones className="h-6 w-6" />
                </div>
                <h3 className="text-base font-extrabold">سجّل الدخول لبدء المحادثة المباشرة</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  تحتاج لتسجيل الدخول لحفظ محادثة الدعم المباشر في حسابك ومتابعة ردود فريق الأكاديمية.
                </p>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="rounded-xl bg-[#0F766E] hover:bg-[#0D655E] px-5 py-2.5 text-xs font-extrabold text-white transition"
                >
                  تسجيل الدخول
                </button>
              </div>
            ) : isStaff ? (
              /* STAFF 2-PANE LIVE INBOX */
              <div className="grid flex-1 min-h-0 grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Threads List */}
                <div className="flex flex-col min-h-0 rounded-2xl border border-slate-200/90 bg-white p-3.5 space-y-3 lg:col-span-4 shadow-xs dark:border-slate-800 dark:bg-[#0F1319]">
                  {/* Clean Typographic Counters Strip */}
                  <div className="grid grid-cols-3 divide-x divide-x-reverse divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081428] py-2 text-center text-[11px]">
                    <div>
                      <div className="font-mono-num text-sm font-extrabold text-[#11151B] dark:text-white">{threads.length}</div>
                      <div className="text-slate-500 dark:text-slate-400">الكل</div>
                    </div>
                    <div>
                      <div className="font-mono-num text-sm font-extrabold text-amber-600 dark:text-amber-300">{openCount}</div>
                      <div className="text-slate-500 dark:text-slate-400">مفتوحة</div>
                    </div>
                    <div>
                      <div className="font-mono-num text-sm font-extrabold text-emerald-600 dark:text-emerald-400">{resolvedCount}</div>
                      <div className="text-slate-500 dark:text-slate-400">محلولة</div>
                    </div>
                  </div>

                  {/* Clean Segmented Filter */}
                  <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#081428]">
                    {[
                      { id: 'all', label: 'الكل' },
                      { id: 'open', label: 'مفتوحة' },
                      { id: 'resolved', label: 'محلولة' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setThreadFilter(f.id as any)}
                        className={`flex-1 rounded-lg py-1.5 text-[11px] font-bold transition ${
                          threadFilter === f.id
                            ? 'bg-white text-[#0F766E] shadow-xs dark:bg-[#13294D] dark:text-[#5EEAD4]'
                            : 'text-slate-600 dark:text-slate-400 hover:text-[#11151B] dark:hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative">
                    <Search className="pointer-events-none absolute right-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      value={threadSearch}
                      onChange={(e) => setThreadSearch(e.target.value)}
                      placeholder="ابحث بالطالب أو AI ID..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 pr-8 pl-3 py-2 text-xs focus:border-[#0F766E] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#081428] dark:focus:border-sky-400"
                    />
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-2 pl-0.5">
                    {loadingChat && threads.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-500">جاري تحميل المحادثات...</div>
                    ) : filteredThreads.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-500">لا توجد محادثات مطابقة حالياً.</div>
                    ) : (
                      filteredThreads.map((t) => {
                        const selected = activeThread?.uid === t.uid;
                        const lastMsg = t.messages?.[t.messages.length - 1];
                        return (
                          <button
                            key={t.uid}
                            type="button"
                            onClick={() => {
                              setSelectedUid(t.uid);
                              setActiveThread(t);
                            }}
                            className={`w-full rounded-xl border p-3 text-right transition ${
                              selected
                                ? 'border-[#0F766E] bg-blue-50/70 dark:border-sky-400 dark:bg-blue-950/35'
                                : 'border-slate-200/80 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0A172E] dark:hover:bg-[#112344]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span dir="auto" className="truncate text-xs font-extrabold bidi-safe">
                                {t.userName}
                              </span>
                              {t.unreadForStaff > 0 && (
                                <span className="rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white font-mono-num">
                                  {t.unreadForStaff}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="font-code-ltr">{t.userAiId}</span>
                              <span aria-hidden="true">·</span>
                              <span className={t.status === 'resolved' ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-amber-600 dark:text-amber-300 font-bold'}>
                                {t.status === 'resolved' ? 'محلولة' : 'مفتوحة'}
                              </span>
                            </div>
                            {lastMsg && (
                              <p dir="auto" className="mt-1 truncate text-[11px] text-slate-600 dark:text-slate-300 bidi-safe">
                                {lastMsg.text}
                              </p>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Selected Conversation Pane */}
                <div className="flex flex-col min-h-0 rounded-2xl border border-slate-200/90 bg-white lg:col-span-8 shadow-xs dark:border-slate-800 dark:bg-[#0F1319] overflow-hidden">
                  {!activeThread ? (
                    <div className="m-auto p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      اختر محادثة من القائمة لعرض الرسائل والرد المباشر على الطالب.
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-5 py-3.5 dark:border-slate-800">
                        <div className="min-w-0">
                          <div dir="auto" className="truncate text-sm font-extrabold bidi-safe">
                            {activeThread.userName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            <span className="font-code-ltr">{activeThread.userAiId}</span> · {activeThread.bacTrack} · {activeThread.topic}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={toggleThreadStatus}
                          disabled={togglingStatus}
                          className={`rounded-xl border px-3.5 py-1.5 text-xs font-bold transition ${
                            activeThread.status === 'resolved'
                              ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200'
                              : 'border-[#0F766E] bg-[#0F766E] text-white hover:bg-[#0D655E]'
                          }`}
                        >
                          {activeThread.status === 'resolved' ? 'إعادة فتح المحادثة' : 'تعليم كمحلولة ✓'}
                        </button>
                      </div>

                      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-[#F8FAFC] dark:bg-[#081428]">
                        {activeThread.messages.length === 0 ? (
                          <div className="py-12 text-center text-xs text-slate-400">
                            لا توجد رسائل في هذه المحادثة بعد.
                          </div>
                        ) : (
                          activeThread.messages.map(renderMessageBubble)
                        )}
                        <div ref={chatEndRef} />
                      </div>

                      {/* Reply Composer */}
                      <form onSubmit={handleSendMessage} onPaste={handlePaste} className="border-t border-slate-200/80 bg-white p-3.5 space-y-2.5 dark:border-slate-800 dark:bg-[#0F1319]">
                        {attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {attachments.map((att) => (
                              <div
                                key={att.id}
                                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-[#081428]"
                              >
                                {att.mimeType.startsWith('image/') && att.dataUrl.startsWith('data:') ? (
                                  <img src={att.dataUrl} alt={att.name} className="h-7 w-7 rounded object-cover" />
                                ) : (
                                  <FileText className="h-4 w-4 text-[#0F766E] dark:text-[#14B8A6]" />
                                )}
                                <span dir="auto" className="max-w-[120px] truncate bidi-safe">{att.name}</span>
                                <button
                                  type="button"
                                  onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                                  className="text-rose-500"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="flex items-end gap-2">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="rounded-xl border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 transition"
                            title="إرفاق صور أو ملفات"
                          >
                            <Paperclip className="h-4 w-4" />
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
                          <textarea
                            rows={1}
                            dir="auto"
                            value={messageText}
                            onChange={(e) => setMessageText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                handleSendMessage();
                              }
                            }}
                            placeholder="اكتب رد الإدارة الفوري... (يمكن لصق صورة Ctrl+V)"
                            className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs sm:text-sm focus:border-[#0F766E] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#081428] dark:focus:border-sky-400 bidi-safe"
                          />
                          <button
                            type="submit"
                            disabled={sending}
                            className="flex items-center gap-1.5 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] px-4 py-2.5 text-xs font-extrabold text-white disabled:opacity-50 transition"
                          >
                            <Send className="h-4 w-4" />
                            <span>{sending ? 'إرسال...' : 'إرسال'}</span>
                          </button>
                        </div>
                      </form>
                    </>
                  )}
                </div>
              </div>
            ) : (
              /* STUDENT 1-TO-1 DIRECT LIVE CHAT */
              <div className="flex flex-1 min-h-0 flex-col rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-[#0F1319] overflow-hidden">
                {/* Clean Subheader & Topic Selector */}
                <div className="border-b border-slate-200/80 px-5 py-3.5 space-y-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={supportSpecialistAvatar}
                        alt="فريق الدعم الفني المباشر"
                        className="h-10 w-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-extrabold text-[#11151B] dark:text-white truncate">
                          فريق الدعم الفني المباشر
                        </div>
                        <div className="text-[11px] text-[#0F766E] dark:text-[#14B8A6] font-semibold">
                          تواصل فوري مع إدارة الأكاديمية
                        </div>
                      </div>
                    </div>
                    <div className="text-xs font-bold">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 ${
                          activeThread?.status === 'resolved'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'border-blue-200 bg-blue-50 text-[#0F766E] dark:border-sky-800 dark:bg-blue-950/40 dark:text-[#5EEAD4]'
                        }`}
                      >
                        {activeThread?.status === 'resolved' ? 'محلولة ✓' : 'مفتوحة للمتابعة'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                    <span className="text-[11px] font-bold text-slate-400 whitespace-nowrap shrink-0">الموضوع:</span>
                    {STARTER_TOPICS.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTopic(t)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold whitespace-nowrap shrink-0 border transition ${
                          topic === t
                            ? 'border-[#0F766E] bg-[#0F766E] text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300 dark:border-slate-700 dark:bg-[#081428] dark:text-slate-300'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Messages */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-[#F8FAFC] dark:bg-[#081428]">
                  {loadingChat && !activeThread ? (
                    <div className="py-12 text-center text-xs text-slate-500">جاري فتح المحادثة المباشرة...</div>
                  ) : !activeThread || activeThread.messages.length === 0 ? (
                    <div className="py-14 text-center space-y-2.5">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#0F766E] dark:bg-blue-950/50 dark:text-[#14B8A6]">
                        <MessageSquare className="h-6 w-6" />
                      </div>
                      <div className="text-sm font-extrabold">ابدأ محادثتك المباشرة الآن</div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                        اكتب استفسارك أو الصق لقطة شاشة (Ctrl+V) وسيرد عليك المشرفون مباشرة هنا.
                      </p>
                    </div>
                  ) : (
                    activeThread.messages.map(renderMessageBubble)
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Live Input Composer */}
                <form onSubmit={handleSendMessage} onPaste={handlePaste} className="border-t border-slate-200/80 bg-white p-3.5 space-y-2.5 dark:border-slate-800 dark:bg-[#0F1319]">
                  {attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-[#081428]"
                        >
                          {att.mimeType.startsWith('image/') && att.dataUrl.startsWith('data:') ? (
                            <img src={att.dataUrl} alt={att.name} className="h-7 w-7 rounded object-cover" />
                          ) : (
                            <FileText className="h-4 w-4 text-[#0F766E] dark:text-[#14B8A6]" />
                          )}
                          <span dir="auto" className="max-w-[120px] truncate bidi-safe">{att.name}</span>
                          <button
                            type="button"
                            onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                            className="text-rose-500"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-end gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-xl border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 transition"
                      title="إرفاق صور أو ملفات"
                    >
                      <Paperclip className="h-4 w-4" />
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
                    <textarea
                      rows={1}
                      dir="auto"
                      value={messageText}
                      onChange={(e) => setMessageText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage();
                        }
                      }}
                      placeholder={`اكتب رسالتك بخصوص (${topic})... أو الصق صورة مباشرة`}
                      className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs sm:text-sm focus:border-[#0F766E] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#081428] dark:focus:border-sky-400 bidi-safe"
                    />
                    <button
                      type="submit"
                      disabled={sending}
                      className="flex items-center gap-1.5 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] px-4 py-2.5 text-xs font-extrabold text-white disabled:opacity-50 transition"
                    >
                      <Send className="h-4 w-4" />
                      <span>{sending ? 'إرسال...' : 'إرسال'}</span>
                    </button>
                  </div>
                </form>
              </div>
            )
          )}

          {/* TAB 2: DIAGNOSTICS */}
          {tab === 'diagnostics' && (
            <div className="overflow-y-auto space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold">التشخيص الذاتي السريع للمنصة</h3>
                  {diagReport?.checkedAt && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      آخر فحص: {diagReport.checkedAt}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={runDiagnostics}
                  disabled={diagRunning}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] px-3.5 py-2 text-xs font-bold text-white transition"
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
                    { label: 'حالة الجلسة والحساب', ok: !user || diagReport.authValid, okText: user ? 'جلسة نشطة' : 'تصفح كزائر', failText: 'يرجى إعادة تسجيل الدخول' },
                    { label: 'سلامة ترميز الاسم العربي', ok: diagReport.nameHealthy, okText: 'سليم (UTF-8 / NFC)', failText: 'بحاجة لتحديث الاسم' },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0F1319]"
                    >
                      <span className="font-bold">{item.label}</span>
                      <span className={`inline-flex items-center gap-1.5 font-extrabold ${item.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-300'}`}>
                        {item.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                        <span>{item.ok ? item.okText : item.failText}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 text-xs shadow-xs dark:border-slate-800 dark:bg-[#0F1319]">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-[#0F766E] dark:text-[#14B8A6] shrink-0" />
                  <span className="font-semibold">تحديث الذاكرة المؤقتة للمتصفح إذا واجهت بطئاً أو عدم تحديث في البيانات</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    clearClientCache();
                    setStatusMsg('تم تحديث الذاكرة المؤقتة للمتصفح بنجاح.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-bold hover:border-[#0F766E] dark:border-slate-700 dark:bg-[#081428] transition"
                >
                  <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                  <span>تحديث الكاش</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: FAQ */}
          {tab === 'faq' && (
            <div className="overflow-y-auto space-y-2.5">
              {FAQS.map((item, idx) => {
                const open = openFaqIdx === idx;
                return (
                  <div
                    key={item.q}
                    className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-[#0F1319]"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(open ? null : idx)}
                      className="flex w-full items-center justify-between gap-3 px-5 py-4 text-right text-xs sm:text-sm font-extrabold"
                    >
                      <span>{item.q}</span>
                      <ChevronDown className={`h-4 w-4 shrink-0 text-[#0F766E] dark:text-[#14B8A6] transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                    {open && (
                      <div className="border-t border-slate-100 px-5 py-3.5 text-xs sm:text-[13px] leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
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

      {/* Attachment Zoom Lightbox */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
          onClick={() => setLightboxImg(null)}
        >
          <div className="relative max-h-[90vh] max-w-5xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxImg(null)}
              className="absolute -top-10 left-0 rounded-xl bg-white/15 p-2 text-white hover:bg-white/25"
              aria-label="إغلاق المعاينة"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={lightboxImg}
              alt="معاينة الصورة"
              className="max-h-[85vh] w-auto rounded-2xl border border-white/15 object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
