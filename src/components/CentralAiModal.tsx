import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  FileText,
  GraduationCap,
  Headphones,
  Image as ImageIcon,
  Languages,
  Layers,
  Loader2,
  Mic,
  Paperclip,
  RotateCcw,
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

const MODE_PROMPTS: Record<AiModalMode, string[]> = {
  central: [
    'نظم لي خطة مذاكرة يومية متوازنة بين القرآن ومواد الباكالوريا',
    'حلل الصورة أو الملف المرفق واستخرج أهم الأفكار والشرح',
    'لخص أهم قواعد التركيز والمراجعة قبل الامتحان الوطني',
  ],
  quran: [
    'ما سبب نزول هذه الآية وما أبرز لطائفها التدبرية؟',
    'أعرب هذه الآية إعراباً واضحاً ميسراً للطلاب',
    'اشرح معاني المفردات الصعبة في سورة الملك',
  ],
  lesson: [
    'اشرح هذا الدرس أو الملف المرفق بأسلوب مبسط مع مثال تطبيقي',
    'حوّل هذا المفهوم إلى 5 نقاط رئيسية للحفظ السريع',
    'ضع لي 3 أسئلة تدريبية لاختبار فهمي للدرس',
  ],
  exam: [
    'أعطني تلميحاً ذكياً لحل السؤال في الصورة/النص دون إفساد التدريب',
    'اشرح لي الفكرة العلمية وراء هذا السؤال خطوة بخطوة',
    'رتب لي استراتيجية إدارة الوقت داخل قاعة الاختبار',
  ],
};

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
        <strong key={`${keyPrefix}_b_${i}`} className="font-extrabold text-[#0B1F3A] dark:text-sky-200">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={`${keyPrefix}_c_${i}`}
          dir="ltr"
          className="inline-block rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[12px] text-[#0B1F3A] dark:bg-[#081428] dark:text-sky-300"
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
        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563EB] dark:text-sky-400" />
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
              const line = rawLine.trimEnd();
              const trimmed = line.trim();
              if (!trimmed) return <div key={`sp_${lIdx}`} className="h-1" />;
              if (trimmed === '---' || trimmed === '***') {
                return <hr key={`hr_${lIdx}`} className="my-2 border-slate-200 dark:border-slate-700" />;
              }
              if (trimmed.startsWith('### ')) {
                return (
                  <h4 key={`h4_${lIdx}`} className="pt-1 text-sm font-extrabold text-[#2563EB] dark:text-sky-300">
                    {renderInlineSpans(trimmed.slice(4), `h4_${sIdx}_${lIdx}`)}
                  </h4>
                );
              }
              if (trimmed.startsWith('## ') || trimmed.startsWith('# ')) {
                const body = trimmed.replace(/^#+\s+/, '');
                return (
                  <h3
                    key={`h3_${lIdx}`}
                    className="pt-1.5 text-sm sm:text-[15px] font-extrabold text-[#0B1F3A] dark:text-white"
                  >
                    {renderInlineSpans(body, `h3_${sIdx}_${lIdx}`)}
                  </h3>
                );
              }
              const bulletMatch = trimmed.match(/^[-•*]\s+(.*)$/);
              if (bulletMatch) {
                return (
                  <div key={`ul_${lIdx}`} className="flex items-start gap-2 pr-1">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2563EB] dark:bg-sky-400" />
                    <span className="flex-1">{renderInlineSpans(bulletMatch[1], `ul_${sIdx}_${lIdx}`)}</span>
                  </div>
                );
              }
              const numMatch = trimmed.match(/^(\d+[.)])\s+(.*)$/);
              if (numMatch) {
                return (
                  <div key={`ol_${lIdx}`} className="flex items-start gap-2 pr-1">
                    <span className="font-mono-num shrink-0 font-extrabold text-[#2563EB] dark:text-sky-300">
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
      {streaming && <span className="inline-block h-3.5 w-1.5 rounded-sm bg-[#2563EB] dark:bg-sky-400 align-middle" />}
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
  const [mode, setMode] = useState<AiModalMode | 'tools'>(initialMode);
  const [subjectHint, setSubjectHint] = useState<string>('كل المواد');
  const [depth, setDepth] = useState<StudyDepth>('balanced');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AttachedFileItem[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusBanner, setStatusBanner] = useState('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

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
  }, [initialMode, initialContext, isOpen]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  if (!isOpen) return null;

  const stopStreaming = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setLoading(false);
    setMessages((prev) => prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)));
  };

  const addFilesToTarget = async (filesList: FileList | File[] | null, target: 'chat' | 'tools') => {
    if (!filesList || filesList.length === 0) return;
    const filesArr = Array.from(filesList);
    const accepted: AttachedFileItem[] = [];
    for (const file of filesArr) {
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

    const displayUserText = text || 'يرجى فحص الملفات والصور المرفقة ومساعدتي.';
    setMessages((prev) => [
      ...prev,
      { role: 'user', text: displayUserText, attachments: pendingAttachments },
      { role: 'ai', text: '', streaming: true },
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
          copy[copy.length - 1] = { role: 'ai', text: res.reply || 'تمت المعالجة.', streaming: false };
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

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const evChunk of events) {
          const dataLines = evChunk
            .split('\n')
            .filter((ln) => ln.startsWith('data:'))
            .map((ln) => ln.slice(5).trim());
          for (const rawJson of dataLines) {
            if (!rawJson) continue;
            try {
              const parsed = JSON.parse(rawJson);
              if (parsed.error) {
                throw new Error(parsed.error);
              }
              if (typeof parsed.delta === 'string' && parsed.delta) {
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
              if (parsed.done) {
                const finalReply = parsed.reply || accumulated || 'تمت المعالجة.';
                accumulated = finalReply;
                setMessages((prev) => {
                  const copy = [...prev];
                  const lastIdx = copy.length - 1;
                  if (lastIdx >= 0 && copy[lastIdx].role === 'ai') {
                    copy[lastIdx] = { ...copy[lastIdx], text: finalReply, streaming: false };
                  }
                  return copy;
                });
              }
            } catch (parseErr: any) {
              if (parseErr?.message && !parseErr.message.includes('JSON')) {
                throw parseErr;
              }
            }
          }
        }
      }

      setMessages((prev) =>
        prev.map((m, idx) =>
          idx === prev.length - 1 && m.role === 'ai'
            ? { ...m, text: m.text || accumulated || 'تمت المعالجة.', streaming: false }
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

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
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
      setToolOutput(err.message);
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
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64 = String(reader.result || '').split(',')[1] || '';
          setLoading(true);
          try {
            const res = await apiFetch('/api/ai/transcribe', {
              method: 'POST',
              body: JSON.stringify({ audioBase64: base64, mimeType: 'audio/webm' }),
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
    navigator.clipboard?.writeText(text);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1500);
  };

  const activeModeForPrompts: AiModalMode = mode === 'tools' ? 'central' : mode;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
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
        className={`animate-modal-pop relative bg-[#F4F7FB] dark:bg-[#071225] border rounded-t-3xl sm:rounded-3xl max-w-4xl w-full h-[92vh] flex flex-col text-[#0B1F3A] dark:text-slate-100 shadow-2xl overflow-hidden transition-colors ${
          dragActive ? 'border-[#2563EB] ring-2 ring-[#2563EB]/40' : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {/* Cohesive Royal Cobalt Study Studio Header */}
        <div className="px-5 py-4 border-b border-white/10 bg-gradient-to-l from-[#082659] via-[#103D8B] to-[#0A2658] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src={aiStudyCompanionImg}
              alt="المساعد الذكي"
              className="h-11 w-11 shrink-0 rounded-2xl object-cover border border-white/25 shadow-sm"
            />
            <div className="min-w-0">
              <h2 className="font-extrabold text-sm sm:text-base truncate">
                المساعد الذكي للدراسة والباكالوريا
              </h2>
              <p dir="auto" className="text-[11px] text-blue-100/80 truncate bidi-safe mt-0.5">
                {user
                  ? `${user.displayName} · تحليل الصور والملفات وشرح المنهج خطوة بخطوة`
                  : 'سجل الدخول للاستفادة الكاملة من تحليل الصور والشرح التفاعلي'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenSupport && (
              <button
                type="button"
                onClick={onOpenSupport}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20 whitespace-nowrap transition"
              >
                <Headphones className="w-3.5 h-3.5 text-sky-300" />
                <span>الدعم الفني</span>
              </button>
            )}
            {!user && (
              <button
                onClick={onRequireAuth}
                className="hidden sm:inline-flex rounded-xl bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#0B1F3A] hover:bg-blue-50 whitespace-nowrap transition"
              >
                تسجيل الدخول
              </button>
            )}
            {messages.length > 0 && mode !== 'tools' && (
              <button
                onClick={() => setMessages([])}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
                title="بدء محادثة جديدة"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button onClick={onClose} className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition" aria-label="إغلاق">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Clean Underline Mode Navigation */}
        <div className="px-5 bg-white dark:bg-[#0B1A34] border-b border-slate-200/90 dark:border-slate-800 flex gap-1 overflow-x-auto text-xs font-bold">
          {[
            { id: 'central', label: 'المساعد الشامل', icon: Sparkles },
            { id: 'quran', label: 'القرآن والتفسير', icon: BookOpen },
            { id: 'lesson', label: 'المعلم الذكي', icon: GraduationCap },
            { id: 'exam', label: 'مدرب الامتحانات', icon: FileText },
            { id: 'tools', label: 'أدوات التلخيص والصوت', icon: Layers },
          ].map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => setMode(m.id as any)}
                className={`px-3.5 py-3 border-b-2 flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'border-[#2563EB] dark:border-sky-400 text-[#2563EB] dark:text-sky-300'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {/* Segmented Explanation Style & Subject Controls */}
        {mode !== 'tools' && (
          <div className="px-5 py-2.5 bg-white/80 dark:bg-[#09162D] border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 text-[11px]">
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-[#061022] p-1 overflow-x-auto">
              {DEPTH_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDepth(opt.id)}
                  className={`rounded-lg px-2.5 py-1 font-bold whitespace-nowrap shrink-0 transition ${
                    depth === opt.id
                      ? 'bg-white text-[#2563EB] shadow-xs dark:bg-[#13294D] dark:text-sky-300'
                      : 'text-slate-600 hover:text-[#0B1F3A] dark:text-slate-400 dark:hover:text-white'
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
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#0B1F3A] focus:border-[#2563EB] focus:outline-none dark:border-slate-700 dark:bg-[#0D1E3A] dark:text-slate-100"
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

        {mode === 'tools' ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                ألصق نصاً أو أرفق ملفاً / صورة (PDF, TXT, CSV, PNG, JPG) للمعالجة الفورية
              </span>
              <label className="cursor-pointer px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] hover:border-[#2563EB] text-[#0B1F3A] dark:text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shadow-xs transition">
                <Paperclip className="w-3.5 h-3.5 text-[#2563EB] dark:text-sky-400" />
                إرفاق ملف أو صورة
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
                  <div key={att.id} className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] px-2.5 py-1.5 text-xs">
                    {att.mimeType.startsWith('image/') && (
                      <img src={att.dataUrl} alt={att.name} className="h-7 w-7 rounded object-cover" />
                    )}
                    <span dir="auto" className="max-w-[160px] truncate font-medium bidi-safe">{att.name}</span>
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
              rows={5}
              value={toolText}
              onChange={(e) => setToolText(e.target.value)}
              placeholder="ألصق نص الدرس أو الفقرة أو الآية أو اكتب ملاحظة مع الملف المرفق..."
              className="w-full p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1E3A] text-sm focus:border-[#2563EB] focus:outline-none shadow-xs"
            />

            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0D1E3A] p-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => runSummarize('summary')}
                  disabled={loading}
                  className="px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-extrabold whitespace-nowrap transition"
                >
                  تلخيص ذكي
                </button>
                <button
                  onClick={() => runSummarize('flashcards')}
                  disabled={loading}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] hover:border-[#2563EB] text-[#0B1F3A] dark:text-white text-xs font-bold whitespace-nowrap transition"
                >
                  بطاقات سؤال وجواب
                </button>
                <button
                  onClick={() => runSummarize('mindmap')}
                  disabled={loading}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] hover:border-[#2563EB] text-[#0B1F3A] dark:text-white text-xs font-bold whitespace-nowrap transition"
                >
                  خريطة ذهنية
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => speakText(toolText)}
                  disabled={loading}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] hover:border-[#2563EB] text-[#0B1F3A] dark:text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                >
                  <Volume2 className="w-3.5 h-3.5 text-[#2563EB] dark:text-sky-400" />
                  نطق صوتي
                </button>
                <button
                  onClick={toggleStt}
                  className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition ${
                    recording
                      ? 'bg-rose-600 text-white'
                      : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] hover:border-[#2563EB] text-[#0B1F3A] dark:text-white'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  {recording ? 'إيقاف وتفريغ' : 'إملاء صوتي'}
                </button>
                <div className="flex items-center gap-1.5">
                  <select
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value)}
                    className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold bg-slate-50 dark:bg-[#081428]"
                  >
                    <option value="الإنجليزية">الإنجليزية</option>
                    <option value="الفرنسية">الفرنسية</option>
                    <option value="التركية">التركية</option>
                    <option value="العربية">العربية</option>
                  </select>
                  <button
                    onClick={runTranslate}
                    disabled={loading}
                    className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] dark:bg-sky-500 dark:text-slate-950 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    ترجمة
                  </button>
                </div>
              </div>
            </div>

            {loading && (
              <div className="flex items-center gap-2 text-xs font-bold text-[#2563EB] dark:text-sky-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>جاري معالجة الطلب والملفات بالذكاء الاصطناعي...</span>
              </div>
            )}

            {ttsAudioSrc && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1E3A] p-3">
                <audio controls autoPlay src={ttsAudioSrc} className="w-full" />
              </div>
            )}

            {toolOutput && (
              <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1E3A] shadow-xs">
                <FormattedAiText text={toolOutput} />
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {initialContext && (
                <div className="p-3.5 rounded-2xl bg-blue-50/80 dark:bg-[#0D2142] border border-blue-200/80 dark:border-sky-500/30 text-xs leading-relaxed">
                  <span className="font-extrabold text-[#2563EB] dark:text-sky-300">السياق النشط: </span>
                  <span dir="auto" className="bidi-safe text-[#0B1F3A] dark:text-slate-200">
                    {initialContext.slice(0, 260)}{initialContext.length > 260 ? '...' : ''}
                  </span>
                </div>
              )}

              {messages.length === 0 && (
                <div className="py-6 sm:py-8 space-y-6">
                  <div className="flex flex-col items-center text-center space-y-3">
                    <img
                      src={aiStudyCompanionImg}
                      alt="رفيق الدراسة الذكي"
                      className="h-20 w-20 rounded-2xl object-cover border border-blue-200 dark:border-slate-700 shadow-md"
                    />
                    <div className="space-y-1">
                      <h3 className="font-extrabold text-base sm:text-lg text-[#0B1F3A] dark:text-white">
                        كيف يمكنني مساعدتك في دراستك الآن؟
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                        اسأل أي سؤال، ألصق صورة تمرين، أو أرفق ملف PDF للحصول على شرح منظم وإجابات فورية.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {MODE_PROMPTS[activeModeForPrompts].map((q) => (
                      <button
                        key={q}
                        onClick={() => submitQuestion(q)}
                        className="group text-right p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0D1E3A] hover:border-[#2563EB] dark:hover:border-sky-400 shadow-xs text-xs font-semibold leading-relaxed transition flex flex-col justify-between gap-2.5"
                      >
                        <span className="text-[#0B1F3A] dark:text-slate-100">{q}</span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2563EB] dark:text-sky-400">
                          <span>ابدأ بهذا السؤال</span>
                          <ArrowLeft className="h-3 w-3 transition-transform group-hover:-translate-x-0.5" />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m, i) => (
                <div
                  key={i}
                  className={`flex flex-col gap-1.5 max-w-[90%] ${
                    m.role === 'user' ? 'mr-auto items-end' : 'ml-auto items-start'
                  }`}
                >
                  <div
                    className={`p-4 rounded-2xl text-sm leading-relaxed space-y-2.5 shadow-xs ${
                      m.role === 'user'
                        ? 'bg-gradient-to-l from-[#1D4ED8] to-[#2563EB] text-white rounded-tl-sm whitespace-pre-wrap'
                        : 'bg-white dark:bg-[#0D1E3A] text-[#0B1F3A] dark:text-slate-100 border border-slate-200/90 dark:border-slate-800 rounded-tr-sm'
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
                              className="max-h-40 rounded-xl border border-white/20 object-contain"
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
                    <div className="flex items-center gap-3.5 px-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <button
                        onClick={() => copyMessage(m.text, i)}
                        className="flex items-center gap-1 hover:text-[#2563EB] dark:hover:text-sky-400 transition"
                      >
                        {copiedIdx === i ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedIdx === i ? 'تم النسخ' : 'نسخ'}</span>
                      </button>
                      <button
                        onClick={() => speakText(m.text)}
                        className="flex items-center gap-1 hover:text-[#2563EB] dark:hover:text-sky-400 transition"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>استماع</span>
                      </button>
                      {i === messages.length - 1 && (
                        <button
                          onClick={regenerateLast}
                          className="flex items-center gap-1 hover:text-[#2563EB] dark:hover:text-sky-400 transition"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>إعادة الصياغة</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {ttsAudioSrc && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1E3A] p-3">
                  <audio controls autoPlay src={ttsAudioSrc} className="w-full" />
                </div>
              )}

              <div ref={chatEndRef} />
            </div>

            {/* Composer with Pending Attachment Previews */}
            <form
              onSubmit={sendChat}
              className="p-3.5 sm:px-5 border-t border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0B1A34] space-y-2.5"
            >
              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] px-2.5 py-1.5 text-xs"
                    >
                      {att.mimeType.startsWith('image/') ? (
                        <img src={att.dataUrl} alt={att.name} className="h-8 w-8 rounded-lg object-cover" />
                      ) : (
                        <FileText className="w-4 h-4 text-[#2563EB] dark:text-sky-400 shrink-0" />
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

              <div className="flex items-center gap-2">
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
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] text-slate-700 dark:text-slate-200 hover:border-[#2563EB] transition shrink-0 flex items-center gap-1"
                >
                  <Paperclip className="w-4 h-4 text-[#2563EB] dark:text-sky-400" />
                  <ImageIcon className="w-4 h-4 hidden sm:block text-slate-400" />
                </button>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onPaste={handlePasteInComposer}
                  placeholder="اكتب سؤالك أو تابع الشرح أو أرفق صورة/ملفاً..."
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] text-sm focus:border-[#2563EB] focus:bg-white focus:outline-none dark:focus:bg-[#081428] dark:focus:border-sky-400"
                />
                {loading ? (
                  <button
                    type="button"
                    onClick={stopStreaming}
                    className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>إيقاف</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim() && attachments.length === 0}
                    className="px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white font-extrabold text-xs flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0 transition"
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
  );
}
