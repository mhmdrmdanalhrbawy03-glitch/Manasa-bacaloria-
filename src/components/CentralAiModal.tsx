import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  Download,
  FileText,
  GraduationCap,
  Headphones,
  History,
  Image as ImageIcon,
  Languages,
  Layers,
  Loader2,
  MessageSquarePlus,
  Mic,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  Pin,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { apiFetch, getApiBaseUrl, getSessionToken, isStaticHostMode } from '../lib/api';
import { prepareAttachmentForWire } from '../lib/mediaStorage';
import aiStudyCompanionImg from '../assets/images/ai_study_companion_1797500168903.jpg';
import type { UserProfile } from '../types';

export type AiModalMode = 'central' | 'quran' | 'lesson' | 'exam';
type ActiveWorkspaceMode = AiModalMode | 'tools';
type StudyDepth = 'balanced' | 'simple' | 'step_by_step' | 'exam_prep' | 'practice';

interface AttachedFileItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  base64Data: string;
  storedLocally?: boolean;
}

interface ChatMessage {
  role: 'user' | 'ai';
  text: string;
  attachments?: AttachedFileItem[];
  streaming?: boolean;
  createdAt?: string;
}

interface SavedAiSession {
  id: string;
  title: string;
  mode: AiModalMode;
  subjectHint: string;
  pinned?: boolean;
  updatedAt: string;
  messages: Array<{ role: 'user' | 'ai'; text: string; createdAt?: string }>;
}

interface CentralAiModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onRequireAuth: () => void;
  onOpenSupport?: () => void;
  initialMode: AiModalMode;
  initialContext: string;
}

const AI_SESSIONS_KEY = 'manara_ai_sessions_v1';
const MAX_SAVED_SESSIONS = 30;

function readSavedSessions(): SavedAiSession[] {
  try {
    const raw = localStorage.getItem(AI_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSavedSessions(sessions: SavedAiSession[]): void {
  try {
    localStorage.setItem(AI_SESSIONS_KEY, JSON.stringify(sessions.slice(0, MAX_SAVED_SESSIONS)));
  } catch {
    // ignore storage quota errors
  }
}

const MODE_META: Record<
  ActiveWorkspaceMode,
  { label: string; shortDesc: string; icon: React.ComponentType<{ className?: string }> }
> = {
  central: {
    label: 'المساعد الشامل',
    shortDesc: 'تخطيط المذاكرة، تحليل الصور والملفات، وشرح كل المواد',
    icon: Sparkles,
  },
  quran: {
    label: 'القرآن والتفسير',
    shortDesc: 'تفسير موثوق، لطائف تدبرية، معاني مفردات وإعراب ميسر',
    icon: BookOpen,
  },
  lesson: {
    label: 'المعلم الذكي',
    shortDesc: 'تبسيط الدروس، استخراج القوانين، وأمثلة تطبيقية واضحة',
    icon: GraduationCap,
  },
  exam: {
    label: 'مدرب الامتحانات',
    shortDesc: 'تلميحات ذكية ومنهجية حل أسئلة الباكالوريا خطوة بخطوة',
    icon: FileText,
  },
  tools: {
    label: 'أدوات التلخيص والصوت',
    shortDesc: 'تلخيص، بطاقات سؤال وجواب، خريطة ذهنية، نطق وترجمة',
    icon: Layers,
  },
};

const MODE_PROMPTS: Record<AiModalMode, Array<{ title: string; prompt: string }>> = {
  central: [
    {
      title: 'خطة مذاكرة يومية',
      prompt: 'نظم لي خطة مذاكرة يومية متوازنة بين القرآن ومواد الباكالوريا مع فترات راحة ذكية',
    },
    {
      title: 'تحليل ملف أو صورة',
      prompt: 'حلل الصورة أو الملف المرفق واستخرج أهم الأفكار والشرح المنظم في نقاط واضحة',
    },
    {
      title: 'استعداد للامتحان الوطني',
      prompt: 'لخص أهم قواعد التركيز والمراجعة الفعالة قبل الامتحان الوطني للثانية باكالوريا',
    },
  ],
  quran: [
    {
      title: 'تفسير وتدبر آية',
      prompt: 'ما سبب نزول هذه الآية وما أبرز لطائفها التدبرية وفق كتب التفسير الموثوقة؟',
    },
    {
      title: 'إعراب واضح للطلاب',
      prompt: 'أعرب هذه الآية إعراباً واضحاً ميسراً للطلاب مع بيان الدلالة اللغوية',
    },
    {
      title: 'معاني مفردات سورة الملك',
      prompt: 'اشرح معاني المفردات الصعبة في سورة الملك في جدول نقاط مبسط وسهل الحفظ',
    },
  ],
  lesson: [
    {
      title: 'شرح بمثال تطبيقي',
      prompt: 'اشرح هذا الدرس أو الملف المرفق بأسلوب مبسط مع مثال تطبيقي محلول خطوة بخطوة',
    },
    {
      title: '5 نقاط للحفظ السريع',
      prompt: 'حوّل هذا المفهوم إلى 5 نقاط رئيسية مركزة للحفظ السريع قبل الفرض',
    },
    {
      title: 'اختبر فهمي',
      prompt: 'ضع لي 3 أسئلة تدريبية متدرجة الصعوبة لاختبار فهمي للدرس مع عناصر الإجابة',
    },
  ],
  exam: [
    {
      title: 'تلميح ذكي بدون حل جاهز',
      prompt: 'أعطني تلميحاً ذكياً لحل السؤال في الصورة أو النص دون إفساد التدريب',
    },
    {
      title: 'منهجية الحل خطوة بخطوة',
      prompt: 'اشرح لي الفكرة العلمية ومنهجية حل هذا السؤال خطوة بخطوة مع التنبيه للأخطاء الشائعة',
    },
    {
      title: 'إدارة الوقت داخل القاعة',
      prompt: 'رتب لي استراتيجية عملية لإدارة الوقت وتوزيع الدرجات داخل قاعة الامتحان',
    },
  ],
};

const QUICK_FOLLOW_UPS = [
  'بسّط الشرح أكثر بأسلوب سهل',
  'أعطني مثالاً تطبيقياً محلولاً',
  'اختبرني بسؤال قصير على هذا الموضوع',
  'لخّص الإجابة في 5 نقاط سريعة',
] as const;

const SUBJECT_FOCUS_OPTIONS = [
  'كل المواد',
  'الرياضيات',
  'الفيزياء والكيمياء',
  'علوم الحياة والأرض',
  'الفلسفة',
  'اللغة العربية',
  'التربية الإسلامية',
  'اللغة الإنجليزية',
] as const;

const DEPTH_OPTIONS: Array<{ id: StudyDepth; label: string }> = [
  { id: 'balanced', label: 'متوازن' },
  { id: 'simple', label: 'مبسط' },
  { id: 'step_by_step', label: 'خطوة بخطوة' },
  { id: 'exam_prep', label: 'للامتحان' },
  { id: 'practice', label: 'تمارين' },
];

function renderInlineSpans(line: string, keyPrefix: string): React.ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={`${keyPrefix}_b_${i}`} className="font-extrabold text-[#11151B] dark:text-sky-200">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={`${keyPrefix}_c_${i}`}
          dir="ltr"
          className="inline-block rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[12px] text-[#11151B] dark:bg-[#081428] dark:text-[#5EEAD4]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={`${keyPrefix}_t_${i}`}>{tok}</React.Fragment>;
  });
}

function FormattedAiText({ text, streaming }: { text: string; streaming?: boolean }) {
  if (!text) {
    return (
      <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-300">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F766E] dark:text-[#14B8A6]" />
        <span>يكتب الإجابة الآن...</span>
      </span>
    );
  }

  const segments = text.split(/(```[\s\S]*?```)/g);
  return (
    <div dir="auto" className="space-y-2 text-sm leading-relaxed bidi-safe">
      {segments.map((seg, sIdx) => {
        if (seg.startsWith('```') && seg.endsWith('```') && seg.length >= 6) {
          const inner = seg.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, '').trim();
          return (
            <pre
              key={`code_${sIdx}`}
              dir="ltr"
              className="overflow-x-auto rounded-xl border border-slate-200/80 bg-[#081428] p-3.5 font-mono text-xs leading-relaxed text-sky-200 dark:border-slate-700"
            >
              <code>{inner}</code>
            </pre>
          );
        }

        const lines = seg.split('\n');
        return (
          <div key={`blk_${sIdx}`} className="space-y-1.5">
            {lines.map((rawLine, lIdx) => {
              const trimmed = rawLine.trimEnd().trim();
              if (!trimmed) return <div key={`sp_${lIdx}`} className="h-1" />;
              if (trimmed === '---' || trimmed === '***') {
                return <hr key={`hr_${lIdx}`} className="my-2 border-slate-200 dark:border-slate-700" />;
              }
              if (trimmed.startsWith('### ')) {
                return (
                  <h4 key={`h4_${lIdx}`} className="pt-1.5 text-sm font-extrabold text-[#0F766E] dark:text-[#5EEAD4]">
                    {renderInlineSpans(trimmed.slice(4), `h4_${sIdx}_${lIdx}`)}
                  </h4>
                );
              }
              if (trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
                const body = trimmed.replace(/^#+\s+/, '');
                return (
                  <h3
                    key={`h3_${lIdx}`}
                    className="pt-2 text-sm sm:text-[15px] font-extrabold text-[#11151B] dark:text-white border-b border-slate-200/70 dark:border-slate-800 pb-1"
                  >
                    {renderInlineSpans(body, `h3_${sIdx}_${lIdx}`)}
                  </h3>
                );
              }
              const bulletMatch = trimmed.match(/^[-•*]\s+(.*)$/);
              if (bulletMatch) {
                return (
                  <div key={`ul_${lIdx}`} className="flex items-start gap-2.5 pr-1">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0F766E] dark:bg-sky-400" />
                    <span className="flex-1">{renderInlineSpans(bulletMatch[1], `ul_${sIdx}_${lIdx}`)}</span>
                  </div>
                );
              }
              const numMatch = trimmed.match(/^(\d+[.)])\s+(.*)$/);
              if (numMatch) {
                return (
                  <div key={`ol_${lIdx}`} className="flex items-start gap-2 pr-1">
                    <span className="tabular-nums shrink-0 font-extrabold text-[#0F766E] dark:text-[#5EEAD4]">
                      {numMatch[1]}
                    </span>
                    <span className="flex-1">{renderInlineSpans(numMatch[2], `ol_${sIdx}_${lIdx}`)}</span>
                  </div>
                );
              }
              return <p key={`p_${lIdx}`}>{renderInlineSpans(trimmed, `p_${sIdx}_${lIdx}`)}</p>;
            })}
          </div>
        );
      })}
      {streaming && <span className="inline-block h-3.5 w-1.5 rounded-sm bg-[#0F766E] dark:bg-sky-400 align-middle" />}
    </div>
  );
}

export default function CentralAiModal({
  isOpen,
  onClose,
  user,
  onRequireAuth,
  onOpenSupport,
  initialMode,
  initialContext,
}: CentralAiModalProps) {
  const [mode, setMode] = useState<ActiveWorkspaceMode>(initialMode);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const [subjectHint, setSubjectHint] = useState<string>('كل المواد');
  const [depth, setDepth] = useState<StudyDepth>('balanced');

  // Saved conversation history state
  const [sessions, setSessions] = useState<SavedAiSession[]>(() => readSavedSessions());
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState<string>('');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AttachedFileItem[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusBanner, setStatusBanner] = useState('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [copiedTool, setCopiedTool] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  // Study Tools tab state
  const [toolText, setToolText] = useState(initialContext || '');
  const [toolAttachments, setToolAttachments] = useState<AttachedFileItem[]>([]);
  const [targetLang, setTargetLang] = useState('الإنجليزية');
  const [toolOutput, setToolOutput] = useState('');
  const [ttsAudioSrc, setTtsAudioSrc] = useState('');
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    setMode(initialMode);
    if (initialContext) setToolText(initialContext);
    setStatusBanner('');
    setSessions(readSavedSessions());
  }, [initialMode, initialContext, isOpen]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = 'auto';
    textareaRef.current.style.height = `${Math.min(140, textareaRef.current.scrollHeight)}px`;
  }, [input]);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  // Persist completed conversation messages into saved sessions automatically
  useEffect(() => {
    if (mode === 'tools') return;
    const finalized = messages.filter((m) => !m.streaming && m.text.trim().length > 0 && !m.text.startsWith('تنبيه:'));
    if (finalized.length === 0) return;
    const firstUser = finalized.find((m) => m.role === 'user');
    if (!firstUser) return;

    const sessionId = activeSessionId || `ai_s_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (!activeSessionId) {
      setActiveSessionId(sessionId);
    }

    const title = firstUser.text.replace(/\s+/g, ' ').trim().slice(0, 48) || 'محادثة جديدة';
    const compactMsgs = finalized.slice(-40).map((m) => ({
      role: m.role,
      text: m.text.slice(0, 6000),
      createdAt: m.createdAt || new Date().toISOString(),
    }));
    const chatMode: AiModalMode = mode;

    setSessions((prev) => {
      const existing = prev.find((s) => s.id === sessionId);
      const nextItem: SavedAiSession = {
        id: sessionId,
        title: existing?.title || title,
        mode: existing?.mode || chatMode,
        subjectHint,
        pinned: existing?.pinned || false,
        updatedAt: new Date().toISOString(),
        messages: compactMsgs,
      };
      const rest = prev.filter((s) => s.id !== sessionId);
      const updated = [nextItem, ...rest].slice(0, MAX_SAVED_SESSIONS);
      writeSavedSessions(updated);
      return updated;
    });
  }, [messages, activeSessionId, mode, subjectHint]);

  const filteredSessions = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = sessions.filter((s) => {
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.subjectHint.toLowerCase().includes(q) ||
        s.messages.some((m) => m.text.toLowerCase().includes(q))
      );
    });
    return [...list].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [sessions, historySearch]);

  if (!isOpen) return null;

  const startNewChat = (nextMode?: AiModalMode) => {
    streamAbortRef.current?.abort();
    setLoading(false);
    setActiveSessionId(null);
    setMessages([]);
    setAttachments([]);
    setInput('');
    setStatusBanner('');
    if (nextMode) setMode(nextMode);
    setMobileSidebarOpen(false);
  };

  const openSavedSession = (s: SavedAiSession) => {
    streamAbortRef.current?.abort();
    setLoading(false);
    setActiveSessionId(s.id);
    setMode(s.mode);
    setSubjectHint(s.subjectHint || 'كل المواد');
    setMessages(s.messages.map((m) => ({ role: m.role, text: m.text, createdAt: m.createdAt })));
    setAttachments([]);
    setStatusBanner('');
    setMobileSidebarOpen(false);
  };

  const togglePinSession = (id: string) => {
    setSessions((prev) => {
      const updated = prev.map((s) => (s.id === id ? { ...s, pinned: !s.pinned } : s));
      writeSavedSessions(updated);
      return updated;
    });
  };

  const deleteSavedSession = (id: string) => {
    setSessions((prev) => {
      const updated = prev.filter((s) => s.id !== id);
      writeSavedSessions(updated);
      return updated;
    });
    if (activeSessionId === id) {
      setActiveSessionId(null);
      setMessages([]);
    }
  };

  const exportConversation = (titleText: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${titleText.replace(/[\\/:*?"<>|]/g, '_').slice(0, 48) || 'manara-ai'}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportCurrentChat = () => {
    if (messages.length === 0) return;
    const text = messages
      .filter((m) => m.text.trim())
      .map((m) => `${m.role === 'user' ? 'الطالب' : 'المساعد الذكي'}:\n${m.text}`)
      .join('\n\n' + '─'.repeat(28) + '\n\n');
    const activeTitle = sessions.find((s) => s.id === activeSessionId)?.title || 'محادثة-المساعد-الذكي';
    exportConversation(activeTitle, `${activeTitle}\n\n${text}`);
  };

  const stopStreaming = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setLoading(false);
    setMessages((prev) => prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)));
  };

  const addFilesToTarget = async (filesList: FileList | File[] | null, target: 'chat' | 'tools') => {
    if (!filesList || filesList.length === 0) return;
    const accepted: AttachedFileItem[] = [];
    for (const file of Array.from(filesList)) {
      const item = await prepareAttachmentForWire(file);
      accepted.push(item);
    }
    if (accepted.length > 0) {
      setStatusBanner('');
      if (target === 'chat') {
        setAttachments((prev) => [...prev, ...accepted].slice(0, 10));
      } else {
        setToolAttachments((prev) => [...prev, ...accepted].slice(0, 10));
      }
    }
  };

  const handlePasteInComposer = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].kind === 'file') {
        const f = items[i].getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      await addFilesToTarget(pastedFiles, 'chat');
    }
  };

  const submitQuestion = async (questionText: string, overrideAttachments?: AttachedFileItem[]) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const text = questionText.trim();
    const pendingAttachments = overrideAttachments ?? [...attachments];
    if ((!text && pendingAttachments.length === 0) || loading) return;

    const historySnapshot = messages
      .filter((m) => !m.streaming && m.text && !m.text.startsWith('تنبيه:'))
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text }));

    setInput('');
    if (!overrideAttachments) setAttachments([]);
    setStatusBanner('');

    const nowIso = new Date().toISOString();
    const displayUserText = text || 'يرجى فحص الملفات والصور المرفقة ومساعدتي.';
    setMessages((prev) => [
      ...prev,
      { role: 'user', text: displayUserText, attachments: pendingAttachments, createdAt: nowIso },
      { role: 'ai', text: '', streaming: true, createdAt: nowIso },
    ]);
    setLoading(true);

    const payload = {
      message: displayUserText,
      mode: mode === 'tools' ? 'central' : mode,
      contextText: initialContext,
      subjectHint,
      depth,
      history: historySnapshot,
      attachments: pendingAttachments
        .filter((a) => Boolean(a.base64Data))
        .map((a) => ({
          name: a.name,
          mimeType: a.mimeType,
          base64Data: a.base64Data,
        })),
    };

    if (isStaticHostMode()) {
      try {
        const res = await apiFetch('/api/ai/chat', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setMessages((prev) => {
          const copy = [...prev];
          copy[copy.length - 1] = {
            role: 'ai',
            text: res.reply || 'تمت المعالجة.',
            streaming: false,
            createdAt: new Date().toISOString(),
          };
          return copy;
        });
      } catch (err: any) {
        setMessages((prev) => {
          const copy = [...prev];
          copy[copy.length - 1] = {
            role: 'ai',
            text: `تنبيه: ${err.message || 'تعذر الاتصال بالمساعد الذكي.'}`,
            streaming: false,
          };
          return copy;
        });
      } finally {
        setLoading(false);
      }
      return;
    }

    const controller = new AbortController();
    streamAbortRef.current = controller;

    try {
      const base = getApiBaseUrl();
      const streamUrl = base ? `${base}/api/ai/chat/stream` : '/api/ai/chat/stream';
      const token = getSessionToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const resp = await fetch(streamUrl, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const contentType = resp.headers.get('content-type') || '';

      if (!resp.ok || !resp.body || !contentType.includes('text/event-stream')) {
        if (contentType.includes('application/json')) {
          const json = await resp.json();
          if (!resp.ok) throw new Error(json.error || `تعذر إتمام الطلب (${resp.status})`);
          setMessages((prev) => {
            const copy = [...prev];
            copy[copy.length - 1] = { role: 'ai', text: json.reply || 'تمت المعالجة.', streaming: false };
            return copy;
          });
          return;
        }
        const res = await apiFetch('/api/ai/chat', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setMessages((prev) => {
          const copy = [...prev];
          copy[copy.length - 1] = { role: 'ai', text: res.reply || 'تمت المعالجة.', streaming: false };
          return copy;
        });
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let accumulated = '';
      let streamServerError = '';

      const processSseChunk = (evChunk: string) => {
        const dataLines = evChunk
          .split('\n')
          .filter((ln) => ln.startsWith('data:'))
          .map((ln) => ln.slice(5).trim());
        for (const rawJson of dataLines) {
          if (!rawJson) continue;
          let parsed: any = null;
          try {
            parsed = JSON.parse(rawJson);
          } catch {
            continue;
          }
          if (parsed?.error) {
            streamServerError = String(parsed.error);
            return;
          }
          if (typeof parsed?.delta === 'string' && parsed.delta) {
            accumulated += parsed.delta;
            setMessages((prev) => {
              const copy = [...prev];
              const lastIdx = copy.length - 1;
              if (lastIdx >= 0 && copy[lastIdx].role === 'ai') {
                copy[lastIdx] = { ...copy[lastIdx], text: accumulated, streaming: true };
              }
              return copy;
            });
          }
          if (parsed?.done) {
            const finalReply = String(parsed.reply || accumulated || '').trim();
            if (finalReply) {
              accumulated = finalReply;
              setMessages((prev) => {
                const copy = [...prev];
                const lastIdx = copy.length - 1;
                if (lastIdx >= 0 && copy[lastIdx].role === 'ai') {
                  copy[lastIdx] = {
                    ...copy[lastIdx],
                    text: finalReply,
                    streaming: false,
                    createdAt: new Date().toISOString(),
                  };
                }
                return copy;
              });
            }
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const evChunk of events) {
          processSseChunk(evChunk);
          if (streamServerError) break;
        }
        if (streamServerError) break;
      }

      if (!streamServerError && buffer.trim()) {
        processSseChunk(buffer);
      }

      if (streamServerError) {
        throw new Error(streamServerError);
      }

      // If the SSE stream closed without returning any content, fall back to unary /api/ai/chat once
      if (!accumulated.trim()) {
        const fallbackRes = await apiFetch('/api/ai/chat', {
          method: 'POST',
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        accumulated = String(fallbackRes?.reply || '').trim();
      }

      if (!accumulated.trim()) {
        throw new Error('لم يصل رد من المساعد الذكي، يرجى إعادة المحاولة.');
      }

      setMessages((prev) =>
        prev.map((m, idx) =>
          idx === prev.length - 1 && m.role === 'ai'
            ? { ...m, text: accumulated, streaming: false, createdAt: new Date().toISOString() }
            : m
        )
      );
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setMessages((prev) => prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)));
        return;
      }
      setMessages((prev) => {
        const copy = [...prev];
        const lastIdx = copy.length - 1;
        if (lastIdx >= 0 && copy[lastIdx].role === 'ai') {
          copy[lastIdx] = {
            role: 'ai',
            text: `تنبيه: ${err.message || 'تعذر الاتصال بالمساعد الذكي.'}`,
            streaming: false,
          };
        }
        return copy;
      });
    } finally {
      streamAbortRef.current = null;
      setLoading(false);
    }
  };

  const regenerateLast = () => {
    if (loading) return;
    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUserMsg) return;
    submitQuestion(lastUserMsg.text, lastUserMsg.attachments || []);
  };

  const sendChat = (e?: React.FormEvent) => {
    e?.preventDefault();
    submitQuestion(input);
  };

  const speakText = async (txt: string) => {
    if (!txt.trim() || loading) return;
    setLoading(true);
    try {
      const res = await apiFetch('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify({ text: txt.slice(0, 1200) }),
      });
      if (res?.audioBase64) {
        setTtsAudioSrc(`data:${res.mimeType};base64,${res.audioBase64}`);
      }
    } catch (err: any) {
      setStatusBanner(err.message);
    } finally {
      setLoading(false);
    }
  };

  const runSummarize = async (style: 'summary' | 'flashcards' | 'mindmap') => {
    if ((!toolText.trim() && toolAttachments.length === 0) || loading) return;
    setLoading(true);
    try {
      const res = await apiFetch('/api/ai/summarize', {
        method: 'POST',
        body: JSON.stringify({
          text: toolText,
          style,
          attachments: toolAttachments.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            base64Data: a.base64Data,
          })),
        }),
      });
      setToolOutput(res.result || '');
    } catch (err: any) {
      setToolOutput(err.message);
    } finally {
      setLoading(false);
    }
  };

  const runTranslate = async () => {
    if (!toolText.trim() || loading) return;
    setLoading(true);
    try {
      const res = await apiFetch('/api/ai/translate', {
        method: 'POST',
        body: JSON.stringify({ text: toolText, targetLanguage: targetLang }),
      });
      setToolOutput(res.translatedText || '');
    } catch (err: any) {
      setToolOutput(err.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleStt = async () => {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const recordedMime = String(mr.mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: recordedMime });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64 = String(reader.result || '').split(',')[1] || '';
          setLoading(true);
          try {
            const res = await apiFetch('/api/ai/transcribe', {
              method: 'POST',
              body: JSON.stringify({ audioBase64: base64, mimeType: recordedMime }),
            });
            setToolText(res.text || '');
            setToolOutput(`تم تفريغ الصوت:\n${res.text}`);
          } catch (err: any) {
            setToolOutput(err.message);
          } finally {
            setLoading(false);
          }
        };
        reader.readAsDataURL(blob);
      };
      mr.start();
      recorderRef.current = mr;
      setRecording(true);
    } catch {
      setToolOutput('تعذر الوصول إلى الميكروفون.');
    }
  };

  const copyMessage = (text: string, idx: number) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedIdx(idx);
    window.setTimeout(() => setCopiedIdx(null), 1500);
  };

  const activeModeForPrompts: AiModalMode = mode === 'tools' ? 'central' : mode;
  const activeModeInfo = MODE_META[mode];
  const ActiveModeIcon = activeModeInfo.icon;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-[#081326] text-[#11151B] dark:text-slate-100">
      {/* Brand Header */}
      <div className="flex items-center justify-between gap-2 px-4 py-4 border-b border-slate-200/80 dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={aiStudyCompanionImg}
            alt="المساعد الذكي"
            className="h-9 w-9 shrink-0 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
          />
          <div className="min-w-0">
            <div className="text-sm font-extrabold truncate">المساعد الذكي</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">استوديو المنارة الدراسي</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="إغلاق القائمة"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* New Chat Primary Button */}
      <div className="p-3">
        <button
          type="button"
          onClick={() => startNewChat(mode === 'tools' ? 'central' : mode)}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-manara-accent hover:opacity-95 text-white py-2.5 px-3 text-xs font-extrabold shadow-xs transition"
        >
          <MessageSquarePlus className="h-4 w-4" />
          <span>محادثة جديدة</span>
        </button>
      </div>

      {/* Organized Modes Navigation */}
      <div className="px-3 pb-3 space-y-1 border-b border-slate-200/80 dark:border-slate-800">
        <div className="px-2 pb-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
          الأوضاع التعليمية
        </div>
        {(['central', 'quran', 'lesson', 'exam', 'tools'] as const).map((key) => {
          const item = MODE_META[key];
          const Icon = item.icon;
          const active = mode === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                setMode(key);
                setMobileSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-blue-50 text-[#0F766E] dark:bg-[#11264A] dark:text-[#5EEAD4]'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.05]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Saved Conversations History */}
      <div className="flex-1 flex flex-col min-h-0 p-3 space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
            <History className="h-3.5 w-3.5" />
            <span>السجل المحفوظ ({sessions.length})</span>
          </span>
        </div>

        <div className="relative">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            dir="auto"
            value={historySearch}
            onChange={(e) => setHistorySearch(e.target.value)}
            placeholder="بحث في محادثاتك..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F1319] pr-8 pl-2.5 py-1.5 text-[11px] outline-none focus:border-[#0F766E] bidi-safe"
          />
        </div>

        <div className="flex-1 overflow-y-auto space-y-1 pl-0.5">
          {filteredSessions.length === 0 ? (
            <div className="px-2 py-6 text-center text-[11px] text-slate-400">
              {sessions.length === 0
                ? 'ستُحفظ محادثاتك هنا تلقائياً للرجوع إليها لاحقاً.'
                : 'لا توجد نتائج مطابقة للبحث.'}
            </div>
          ) : (
            filteredSessions.map((s) => {
              const isActive = activeSessionId === s.id && mode !== 'tools';
              return (
                <div
                  key={s.id}
                  className={`group flex items-center gap-1 rounded-xl px-2 py-1.5 transition ${
                    isActive
                      ? 'bg-slate-100 dark:bg-[#13284A]'
                      : 'hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openSavedSession(s)}
                    className="flex-1 min-w-0 text-right py-0.5"
                  >
                    <div className="flex items-center gap-1">
                      {s.pinned && <Pin className="h-3 w-3 text-manara-accent shrink-0" />}
                      <span dir="auto" className="text-[11px] font-bold truncate bidi-safe">
                        {s.title}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">
                      {MODE_META[s.mode]?.label || 'شامل'} · {s.messages.length} رسالة
                    </div>
                  </button>
                  <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
                    <button
                      type="button"
                      onClick={() => togglePinSession(s.id)}
                      className={`p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-white/10 ${s.pinned ? 'text-manara-accent' : 'text-slate-400'}`}
                      title="تثبيت"
                    >
                      <Pin className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSavedSession(s.id)}
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
                      title="حذف المحادثة"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Footer Quick Link */}
      {onOpenSupport && (
        <div className="p-3 border-t border-slate-200/80 dark:border-slate-800">
          <button
            type="button"
            onClick={onOpenSupport}
            className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05] transition"
          >
            <Headphones className="h-3.5 w-3.5 text-manara-accent" />
            <span>التواصل مع الدعم الفني</span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4" dir="rtl">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          addFilesToTarget(e.dataTransfer.files, mode === 'tools' ? 'tools' : 'chat');
        }}
        className={`relative flex bg-[#F5F5F2] dark:bg-[#090B0E] border rounded-t-3xl sm:rounded-3xl max-w-6xl w-full h-[94vh] sm:h-[90vh] text-[#11151B] dark:text-slate-100 shadow-2xl overflow-hidden transition-colors ${
          dragActive ? 'border-[#0F766E] ring-2 ring-[#0F766E]/40' : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {/* Desktop Collapsible Right Sidebar */}
        {sidebarOpen && (
          <aside className="hidden lg:block w-72 shrink-0 border-l border-slate-200/90 dark:border-slate-800">
            {sidebarContent}
          </aside>
        )}

        {/* Mobile Drawer Sidebar */}
        {mobileSidebarOpen && (
          <div className="fixed inset-0 z-30 flex lg:hidden">
            <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileSidebarOpen(false)} />
            <aside className="relative z-10 w-72 max-w-[85vw] h-full border-l border-slate-200 dark:border-slate-800 shadow-2xl">
              {sidebarContent}
            </aside>
          </div>
        )}

        {/* Main Workspace Column */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Streamlined Single Header */}
          <header className="px-4 sm:px-6 py-3.5 bg-white dark:bg-[#0D1016] border-b border-slate-200/90 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="فتح السجل والأوضاع"
              >
                <PanelRightOpen className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                className="hidden lg:inline-flex p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                title={sidebarOpen ? 'إخفاء القائمة الجانبية' : 'إظهار القائمة الجانبية'}
              >
                {sidebarOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
              </button>

              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 dark:bg-[#11264A] text-[#0F766E] dark:text-[#5EEAD4]">
                <ActiveModeIcon className="h-4.5 w-4.5" />
              </div>

              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold truncate">{activeModeInfo.label}</h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden sm:block">
                  {activeModeInfo.shortDesc}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!user && (
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="hidden sm:inline-flex rounded-xl bg-manara-accent px-3.5 py-2 text-xs font-extrabold text-white hover:opacity-95 whitespace-nowrap"
                >
                  تسجيل الدخول
                </button>
              )}
              {mode !== 'tools' && messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportCurrentChat}
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                  title="تصدير المحادثة كملف نصي"
                >
                  <Download className="h-4 w-4" />
                </button>
              )}
              {mode !== 'tools' && messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => startNewChat()}
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                  title="محادثة جديدة"
                >
                  <MessageSquarePlus className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Compact Explanation Depth & Subject Bar */}
          {mode !== 'tools' && (
            <div className="px-4 sm:px-6 py-2.5 bg-white/80 dark:bg-[#081326] border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 text-[11px]">
              <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-[#0F1319] p-1 overflow-x-auto">
                {DEPTH_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDepth(opt.id)}
                    className={`rounded-lg px-2.5 py-1 font-bold whitespace-nowrap shrink-0 transition ${
                      depth === opt.id
                        ? 'bg-white text-[#0F766E] shadow-xs dark:bg-[#1A355E] dark:text-[#5EEAD4]'
                        : 'text-slate-600 hover:text-[#11151B] dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="font-bold text-slate-500 dark:text-slate-400">المادة:</span>
                <select
                  value={subjectHint}
                  onChange={(e) => setSubjectHint(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#11151B] focus:border-[#0F766E] focus:outline-none dark:border-slate-700 dark:bg-[#0F1319] dark:text-slate-100"
                >
                  {SUBJECT_FOCUS_OPTIONS.map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {statusBanner && (
            <div className="px-5 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
              <span>{statusBanner}</span>
              <button onClick={() => setStatusBanner('')} className="underline shrink-0">إغلاق</button>
            </div>
          )}

          {/* TOOLS TAB: Clean 2-Column Split on Desktop */}
          {mode === 'tools' ? (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Input Pane */}
                <div className="lg:col-span-6 space-y-4 bg-white dark:bg-[#0F1319] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold">المحتوى المصدر</h3>
                    <label className="cursor-pointer px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081326] hover:border-manara-accent text-xs font-bold flex items-center gap-1.5 transition">
                      <Paperclip className="w-3.5 h-3.5 text-manara-accent" />
                      إرفاق ملف / صورة
                      <input
                        type="file"
                        multiple
                        accept="image/*,.pdf,.txt,.md,.csv,.json"
                        className="hidden"
                        onChange={(e) => {
                          addFilesToTarget(e.target.files, 'tools');
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  {toolAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {toolAttachments.map((att) => (
                        <div key={att.id} className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081326] px-2.5 py-1.5 text-xs">
                          {att.mimeType.startsWith('image/') && (
                            <img src={att.dataUrl} alt={att.name} className="h-7 w-7 rounded object-cover" />
                          )}
                          <span dir="auto" className="max-w-[140px] truncate font-medium bidi-safe">{att.name}</span>
                          <button
                            type="button"
                            onClick={() => setToolAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                            className="text-rose-500"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <textarea
                    rows={7}
                    dir="auto"
                    value={toolText}
                    onChange={(e) => setToolText(e.target.value)}
                    placeholder="ألصق نص الدرس أو الفقرة أو الآية أو اكتب ملاحظتك مع الملف المرفق..."
                    className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081326] text-sm focus:border-manara-accent focus:outline-none bidi-safe"
                  />

                  <div className="space-y-2.5">
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => runSummarize('summary')}
                        disabled={loading}
                        className="py-2.5 px-2 rounded-xl bg-manara-accent hover:opacity-95 text-white text-xs font-extrabold transition disabled:opacity-50"
                      >
                        تلخيص ذكي
                      </button>
                      <button
                        type="button"
                        onClick={() => runSummarize('flashcards')}
                        disabled={loading}
                        className="py-2.5 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081326] hover:border-manara-accent text-xs font-bold transition disabled:opacity-50"
                      >
                        بطاقات مراجعة
                      </button>
                      <button
                        type="button"
                        onClick={() => runSummarize('mindmap')}
                        disabled={loading}
                        className="py-2.5 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081326] hover:border-manara-accent text-xs font-bold transition disabled:opacity-50"
                      >
                        خريطة ذهنية
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => speakText(toolText)}
                        disabled={loading}
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081326] hover:border-manara-accent text-xs font-bold flex items-center gap-1.5 transition"
                      >
                        <Volume2 className="w-3.5 h-3.5 text-manara-accent" />
                        نطق صوتي
                      </button>
                      <button
                        type="button"
                        onClick={toggleStt}
                        className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                          recording
                            ? 'bg-rose-600 text-white'
                            : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081326] hover:border-manara-accent'
                        }`}
                      >
                        <Mic className="w-3.5 h-3.5" />
                        {recording ? 'إيقاف وتفريغ' : 'إملاء صوتي'}
                      </button>
                      <div className="flex items-center gap-1.5 mr-auto">
                        <select
                          value={targetLang}
                          onChange={(e) => setTargetLang(e.target.value)}
                          className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold bg-slate-50 dark:bg-[#081326]"
                        >
                          <option value="الإنجليزية">الإنجليزية</option>
                          <option value="الفرنسية">الفرنسية</option>
                          <option value="التركية">التركية</option>
                          <option value="العربية">العربية</option>
                        </select>
                        <button
                          type="button"
                          onClick={runTranslate}
                          disabled={loading}
                          className="px-3.5 py-2 rounded-xl bg-[#11151B] dark:bg-sky-500 dark:text-slate-950 text-white text-xs font-bold flex items-center gap-1.5 transition"
                        >
                          <Languages className="w-3.5 h-3.5" />
                          ترجمة
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Output Pane */}
                <div className="lg:col-span-6 space-y-4">
                  {ttsAudioSrc && (
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1319] p-3">
                      <audio controls autoPlay src={ttsAudioSrc} className="w-full" />
                    </div>
                  )}

                  <div className="bg-white dark:bg-[#0F1319] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 min-h-[280px] flex flex-col shadow-xs">
                    <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100 dark:border-slate-800">
                      <h3 className="text-sm font-extrabold">النتيجة المنظمة</h3>
                      {toolOutput && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(toolOutput).catch(() => {});
                              setCopiedTool(true);
                              window.setTimeout(() => setCopiedTool(false), 1500);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold hover:border-manara-accent"
                          >
                            {copiedTool ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                            {copiedTool ? 'تم النسخ' : 'نسخ'}
                          </button>
                          <button
                            type="button"
                            onClick={() => exportConversation('ملخص-المنارة-الذكي', toolOutput)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold hover:border-manara-accent"
                          >
                            <Download className="w-3.5 h-3.5" />
                            حفظ
                          </button>
                        </div>
                      )}
                    </div>

                    {loading ? (
                      <div className="flex-1 flex flex-col items-center justify-center gap-2 text-xs font-bold text-manara-accent">
                        <Loader2 className="h-6 w-6 animate-spin" />
                        <span>جاري معالجة الطلب والملفات...</span>
                      </div>
                    ) : toolOutput ? (
                      <div className="flex-1 overflow-y-auto">
                        <FormattedAiText text={toolOutput} />
                      </div>
                    ) : (
                      <div className="flex-1 flex flex-col items-center justify-center text-center gap-2 text-xs text-slate-400 py-8">
                        <Layers className="h-8 w-8 opacity-40" />
                        <span>اختر إحدى الأدوات الجانبية لعرض الملخص أو البطاقات أو الخريطة الذهنية هنا.</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Chat Thread */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
                {initialContext && (
                  <div className="p-3.5 rounded-2xl bg-blue-50/80 dark:bg-[#0D2142] border border-blue-200/80 dark:border-sky-500/30 text-xs leading-relaxed">
                    <span className="font-extrabold text-[#0F766E] dark:text-[#5EEAD4]">السياق النشط: </span>
                    <span dir="auto" className="bidi-safe text-[#11151B] dark:text-slate-200">
                      {initialContext.slice(0, 260)}{initialContext.length > 260 ? '...' : ''}
                    </span>
                  </div>
                )}

                {messages.length === 0 && (
                  <div className="max-w-3xl mx-auto py-4 sm:py-8 space-y-6">
                    <div className="flex flex-col items-center text-center space-y-3">
                      <img
                        src={aiStudyCompanionImg}
                        alt="رفيق الدراسة الذكي"
                        className="h-16 w-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shadow-sm"
                      />
                      <div className="space-y-1">
                        <h3 className="font-extrabold text-lg sm:text-xl text-[#11151B] dark:text-white">
                          {user ? `مرحباً ${user.displayName.split(' ')[0]}، بمَ أساعدك اليوم؟` : 'كيف يمكنني مساعدتك في دراستك الآن؟'}
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
                          اكتب سؤالك، الصق صورة تمرين، أو أرفق ملف PDF للحصول على شرح منظم. تُحفظ محادثاتك تلقائياً في القائمة الجانبية.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      {MODE_PROMPTS[activeModeForPrompts].map((item) => (
                        <button
                          key={item.title}
                          type="button"
                          onClick={() => submitQuestion(item.prompt)}
                          className="group text-right p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0F1319] hover:border-manara-accent shadow-xs transition flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <div className="text-xs font-extrabold text-[#11151B] dark:text-white">{item.title}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed line-clamp-2">
                              {item.prompt}
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-manara-accent">
                            <span>ابدأ الآن</span>
                            <ArrowLeft className="h-3 w-3 transition-transform group-hover:-translate-x-0.5" />
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((m, i) => {
                  const isLastAi = m.role === 'ai' && !m.streaming && i === messages.length - 1;
                  return (
                    <div
                      key={i}
                      className={`max-w-4xl mx-auto flex flex-col gap-1.5 ${
                        m.role === 'user' ? 'items-start' : 'items-end'
                      }`}
                    >
                      <div className="text-[11px] font-bold text-slate-400 px-1">
                        {m.role === 'user' ? 'أنت' : 'المساعد الذكي'}
                      </div>
                      <div
                        className={`max-w-[92%] sm:max-w-[85%] p-4 rounded-2xl text-sm leading-relaxed space-y-2.5 shadow-xs ${
                          m.role === 'user'
                            ? 'bg-manara-accent text-white rounded-tr-sm whitespace-pre-wrap'
                            : 'bg-white dark:bg-[#0F1319] text-[#11151B] dark:text-slate-100 border border-slate-200/90 dark:border-slate-800 rounded-tl-sm'
                        }`}
                      >
                        {m.attachments && m.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {m.attachments.map((att) =>
                              att.mimeType.startsWith('image/') ? (
                                <img
                                  key={att.id}
                                  src={att.dataUrl}
                                  alt={att.name}
                                  className="max-h-44 rounded-xl border border-white/20 object-contain"
                                />
                              ) : (
                                <div
                                  key={att.id}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs"
                                >
                                  <FileText className="w-3.5 h-3.5 text-sky-200" />
                                  <span dir="auto" className="max-w-[180px] truncate bidi-safe">{att.name}</span>
                                </div>
                              )
                            )}
                          </div>
                        )}

                        {m.role === 'ai' ? (
                          <FormattedAiText text={m.text} streaming={m.streaming} />
                        ) : (
                          <div dir="auto" className="bidi-safe">{m.text}</div>
                        )}
                      </div>

                      {m.role === 'ai' && !m.streaming && m.text && (
                        <div className="space-y-2 max-w-[92%] sm:max-w-[85%] w-full flex flex-col items-end">
                          <div className="flex items-center gap-3.5 px-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            <button
                              type="button"
                              onClick={() => copyMessage(m.text, i)}
                              className="flex items-center gap-1 hover:text-manara-accent transition"
                            >
                              {copiedIdx === i ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{copiedIdx === i ? 'تم النسخ' : 'نسخ'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => speakText(m.text)}
                              className="flex items-center gap-1 hover:text-manara-accent transition"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                              <span>استماع</span>
                            </button>
                            {isLastAi && (
                              <button
                                type="button"
                                onClick={regenerateLast}
                                className="flex items-center gap-1 hover:text-manara-accent transition"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>إعادة الصياغة</span>
                              </button>
                            )}
                          </div>

                          {isLastAi && !loading && (
                            <div className="flex flex-wrap justify-end gap-1.5 pt-0.5">
                              {QUICK_FOLLOW_UPS.map((fu) => (
                                <button
                                  key={fu}
                                  type="button"
                                  onClick={() => submitQuestion(fu)}
                                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] hover:border-manara-accent px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-manara-accent transition"
                                >
                                  {fu}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {ttsAudioSrc && (
                  <div className="max-w-4xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1319] p-3">
                    <audio controls autoPlay src={ttsAudioSrc} className="w-full" />
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>

              {/* Auto-growing Composer */}
              <form
                onSubmit={sendChat}
                className="p-3.5 sm:px-6 border-t border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0D1016] space-y-2.5"
              >
                {attachments.length > 0 && (
                  <div className="max-w-4xl mx-auto flex flex-wrap gap-2">
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081326] px-2.5 py-1.5 text-xs"
                      >
                        {att.mimeType.startsWith('image/') ? (
                          <img src={att.dataUrl} alt={att.name} className="h-8 w-8 rounded-lg object-cover" />
                        ) : (
                          <FileText className="w-4 h-4 text-manara-accent shrink-0" />
                        )}
                        <span dir="auto" className="max-w-[140px] truncate font-medium bidi-safe">{att.name}</span>
                        <button
                          type="button"
                          onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                          className="text-rose-500 hover:text-rose-400"
                          aria-label="حذف المرفق"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="max-w-4xl mx-auto flex items-end gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*,.pdf,.txt,.md,.csv,.json"
                    className="hidden"
                    onChange={(e) => {
                      addFilesToTarget(e.target.files, 'chat');
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title="إرفاق ملف أو لقطة شاشة (صور، PDF، نصوص)"
                    className="h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081326] text-slate-700 dark:text-slate-200 hover:border-manara-accent transition shrink-0 flex items-center gap-1"
                  >
                    <Paperclip className="w-4 h-4 text-manara-accent" />
                    <ImageIcon className="w-4 h-4 hidden sm:block text-slate-400" />
                  </button>
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onPaste={handlePasteInComposer}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        sendChat();
                      }
                    }}
                    placeholder="اكتب سؤالك هنا... (Enter للإرسال، Shift+Enter لسطر جديد)"
                    className="flex-1 min-w-0 min-h-[44px] max-h-[140px] resize-none px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081326] text-sm leading-relaxed focus:border-manara-accent focus:bg-white dark:focus:bg-[#081326] focus:outline-none"
                  />
                  {loading ? (
                    <button
                      type="button"
                      onClick={stopStreaming}
                      className="h-11 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>إيقاف</span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!input.trim() && attachments.length === 0}
                      className="h-11 px-5 rounded-xl bg-manara-accent hover:opacity-95 text-white font-extrabold text-xs flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0 transition"
                    >
                      <Send className="w-4 h-4" />
                      <span>إرسال</span>
                    </button>
                  )}
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
