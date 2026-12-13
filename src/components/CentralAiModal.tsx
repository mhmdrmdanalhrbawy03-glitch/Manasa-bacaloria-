import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  FileText,
  GraduationCap,
  Headphones,
  Image as ImageIcon,
  Languages,
  Layers,
  Mic,
  Paperclip,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types';

export type AiModalMode = 'central' | 'support' | 'quran' | 'lesson' | 'exam';

interface AttachedFileItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  base64Data: string;
}

interface ChatMessage {
  role: 'user' | 'ai';
  text: string;
  attachments?: AttachedFileItem[];
}

interface CentralAiModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onRequireAuth: () => void;
  initialMode: AiModalMode;
  initialContext: string;
}

const MODE_PROMPTS: Record<AiModalMode, string[]> = {
  central: [
    'نظم لي خطة مذاكرة يومية متوازنة بين القرآن والمواد العلمية',
    'حلل الصورة أو الملف المرفق واستخرج أهم الأفكار والشرح',
    'لخص أهم قواعد التركيز والمراجعة قبل الامتحانات',
  ],
  support: [
    'أرفقت لقطة شاشة لمشكلة أواجهها — ما السبب وكيف أحلها؟',
    'كيف أرفع ملفات الكورسات وأنشئ مواد دراسية جديدة؟',
    'لا تظهر نتائج الامتحان أو أحتاج تعديل بيانات حسابي',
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
    'اشرح لي الفكرة العلمية وراء هذا السؤال الخطوة تلو الأخرى',
    'رتب لي استراتيجية إدارة الوقت داخل قاعة الاختبار',
  ],
};

function readFileAsAttachment(file: File): Promise<AttachedFileItem | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const commaIdx = dataUrl.indexOf(',');
      const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : '';
      resolve({
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: file.name || 'ملف_مرفق',
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        dataUrl,
        base64Data,
      });
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export default function CentralAiModal({
  isOpen,
  onClose,
  user,
  onRequireAuth,
  initialMode,
  initialContext,
}: CentralAiModalProps) {
  const [mode, setMode] = useState<AiModalMode | 'tools'>(initialMode);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AttachedFileItem[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [ticketSubmitting, setTicketSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Tools tab: TTS, STT, Translate, Summarize/Flashcards (+ file/image support)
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

  if (!isOpen) return null;

  const addFilesToTarget = async (filesList: FileList | File[] | null, target: 'chat' | 'tools') => {
    if (!filesList || filesList.length === 0) return;
    const filesArr = Array.from(filesList);
    const currentCount = target === 'chat' ? attachments.length : toolAttachments.length;
    const availableSlots = Math.max(0, 4 - currentCount);
    if (availableSlots === 0) {
      setStatusBanner('الحد الأقصى 4 مرفقات في الرسالة الواحدة.');
      return;
    }

    const accepted: AttachedFileItem[] = [];
    for (const file of filesArr.slice(0, availableSlots)) {
      if (file.size > 5 * 1024 * 1024) {
        setStatusBanner(`الملف «${file.name}» يتجاوز الحد المسموح (5 ميجابايت).`);
        continue;
      }
      const item = await readFileAsAttachment(file);
      if (item) accepted.push(item);
    }

    if (accepted.length > 0) {
      setStatusBanner('');
      if (target === 'chat') {
        setAttachments((prev) => [...prev, ...accepted].slice(0, 4));
      } else {
        setToolAttachments((prev) => [...prev, ...accepted].slice(0, 4));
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

  const submitQuestion = async (questionText: string) => {
    const text = questionText.trim();
    const pendingAttachments = [...attachments];
    if ((!text && pendingAttachments.length === 0) || loading) return;

    setInput('');
    setAttachments([]);
    setStatusBanner('');

    const displayUserText = text || 'يرجى فحص الملفات والصور المرفقة ومساعدتي.';
    setMessages((m) => [...m, { role: 'user', text: displayUserText, attachments: pendingAttachments }]);
    setLoading(true);

    try {
      const res = await apiFetch('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: displayUserText,
          mode: mode === 'tools' ? 'central' : mode,
          contextText: initialContext,
          attachments: pendingAttachments.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            base64Data: a.base64Data,
          })),
        }),
      });
      setMessages((m) => [...m, { role: 'ai', text: res.reply || 'تمت المعالجة.' }]);
    } catch (err: any) {
      setMessages((m) => [
        ...m,
        { role: 'ai', text: `تنبيه: ${err.message || 'تعذر الاتصال بالمساعد الذكي.'}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const submitOfficialSupportTicket = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
    const summaryText = input.trim() || lastUserMessage?.text || '';
    const ticketFiles = (attachments.length > 0 ? attachments : lastUserMessage?.attachments || []).slice(0, 4);

    if (!summaryText && ticketFiles.length === 0) {
      setStatusBanner('اكتب وصف المشكلة أو أرفق صورة/ملفاً قبل رفع البلاغ الرسمي لإدارة المنصة.');
      return;
    }

    setTicketSubmitting(true);
    try {
      await apiFetch('/api/platform/reports', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'report',
          reason: `[دعم فني مرفق] ${summaryText}`.slice(0, 1000),
          attachments: ticketFiles.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            size: a.size,
            dataUrl: a.dataUrl,
          })),
        }),
      });
      setInput('');
      setAttachments([]);
      setStatusBanner('تم إرسال تذكرة الدعم الفني مع المرفقات إلى إدارة المنصة بنجاح.');
    } catch (err: any) {
      setStatusBanner(err.message || 'تعذر إرسال التذكرة للإدارة.');
    } finally {
      setTicketSubmitting(false);
    }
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
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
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
        className={`relative bg-white dark:bg-[#0D131F] border rounded-t-3xl sm:rounded-3xl max-w-3xl w-full h-[90vh] flex flex-col text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden transition-colors ${
          dragActive ? 'border-amber-400 ring-2 ring-amber-400/50' : 'border-slate-200 dark:border-amber-500/30'
        }`}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-l from-slate-900 to-[#0F1E36] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-amber-400/50 bg-amber-400/15 text-amber-300">
              {mode === 'support' ? <Headphones className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-sm sm:text-base truncate">
                {mode === 'support' ? 'الدعم الفني والمساعد الذكي (يدعم الصور والملفات)' : 'المساعد الذكي المركزي لمنصة المنارة'}
              </h2>
              <p dir="auto" className="text-[11px] text-slate-300 truncate bidi-safe">
                {user
                  ? `متصل كـ ${user.displayName} · إرسال صور، PDF، ومستندات للتحليل الفوري`
                  : 'وضع التجربة المباشر · يدعم تحليل الصور والملفات والأسئلة الدراسية'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!user && (
              <button
                onClick={onRequireAuth}
                className="hidden sm:inline-flex rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300 whitespace-nowrap"
              >
                تسجيل الدخول
              </button>
            )}
            {messages.length > 0 && mode !== 'tools' && (
              <button
                onClick={() => setMessages([])}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200"
                title="محادثة جديدة"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button onClick={onClose} className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white" aria-label="إغلاق">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/90 border-b border-slate-200 dark:border-slate-800 flex gap-1.5 overflow-x-auto text-xs font-bold">
          {[
            { id: 'central', label: 'المساعد العام', icon: Sparkles },
            { id: 'support', label: 'الدعم الفني الذكي', icon: Headphones },
            { id: 'quran', label: 'القرآن والتفسير', icon: BookOpen },
            { id: 'lesson', label: 'المعلم الذكي للدروس', icon: GraduationCap },
            { id: 'exam', label: 'مدرب الامتحانات', icon: FileText },
            { id: 'tools', label: 'التلخيص والملفات والصوت', icon: Layers },
          ].map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => setMode(m.id as any)}
                className={`px-3.5 py-2 rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                  active
                    ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {statusBanner && (
          <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 text-xs font-semibold text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
            <span>{statusBanner}</span>
            <button onClick={() => setStatusBanner('')} className="underline shrink-0">إغلاق</button>
          </div>
        )}

        {mode === 'tools' ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                ألصق نصاً أو أرفق ملفاً / صورة (PDF, TXT, CSV, PNG, JPG) لتحويلها لملخص أو بطاقات أو خريطة ذهنية
              </span>
              <label className="cursor-pointer px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap">
                <Paperclip className="w-3.5 h-3.5 text-amber-400" />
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
                  <div key={att.id} className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs">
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
              rows={4}
              value={toolText}
              onChange={(e) => setToolText(e.target.value)}
              placeholder="ألصق نص الدرس أو الفقرة أو الآية أو اكتب ملاحظة مع الملف المرفق..."
              className="w-full p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:border-amber-500 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => runSummarize('summary')}
                disabled={loading}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold whitespace-nowrap"
              >
                تلخيص ذكي
              </button>
              <button
                onClick={() => runSummarize('flashcards')}
                disabled={loading}
                className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-600 text-white text-xs font-bold whitespace-nowrap"
              >
                بطاقات سؤال وجواب
              </button>
              <button
                onClick={() => runSummarize('mindmap')}
                disabled={loading}
                className="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold whitespace-nowrap"
              >
                خريطة ذهنية
              </button>
              <button
                onClick={() => speakText(toolText)}
                disabled={loading}
                className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Volume2 className="w-4 h-4" />
                نطق صوتي
              </button>
              <button
                onClick={toggleStt}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap ${
                  recording ? 'bg-rose-600 text-white' : 'bg-emerald-700 hover:bg-emerald-600 text-white'
                }`}
              >
                <Mic className="w-4 h-4" />
                {recording ? 'إيقاف وتفريغ الصوت' : 'إملاء صوتي'}
              </button>
              <select
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-slate-900"
              >
                <option value="الإنجليزية">الإنجليزية</option>
                <option value="الفرنسية">الفرنسية</option>
                <option value="التركية">التركية</option>
                <option value="العربية">العربية</option>
              </select>
              <button
                onClick={runTranslate}
                disabled={loading}
                className="px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Languages className="w-4 h-4" />
                ترجمة
              </button>
            </div>

            {loading && <div className="text-xs font-semibold text-amber-500">جاري معالجة الطلب والملفات بالذكاء الاصطناعي...</div>}

            {ttsAudioSrc && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-3">
                <audio controls autoPlay src={ttsAudioSrc} className="w-full" />
              </div>
            )}

            {toolOutput && (
              <div dir="auto" className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/80 text-sm leading-relaxed whitespace-pre-wrap bidi-safe">
                {toolOutput}
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {initialContext && (
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs leading-relaxed">
                  <span className="font-bold text-amber-700 dark:text-amber-300">السياق النشط: </span>
                  <span dir="auto" className="bidi-safe">{initialContext.slice(0, 260)}{initialContext.length > 260 ? '...' : ''}</span>
                </div>
              )}

              {mode === 'support' && (
                <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 text-xs flex flex-wrap items-center justify-between gap-2.5">
                  <div className="space-y-0.5">
                    <div className="font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      مركز الدعم الفني الذكي والمرفقات
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">
                      أرفق أو الصق (Ctrl+V) لقطة شاشة أو ملفاً لتحليله فوراً، أو أرسله كتذكرة رسمية لإدارة المنصة.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={ticketSubmitting}
                    onClick={submitOfficialSupportTicket}
                    className="px-3 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-bold whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    {ticketSubmitting ? 'جاري الرفع...' : 'رفع كبلاغ رسمي للإدارة'}
                  </button>
                </div>
              )}

              {messages.length === 0 && (
                <div className="py-6 space-y-5">
                  <div className="text-center space-y-1.5">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
                      {mode === 'support' ? <Headphones className="h-6 w-6" /> : <Sparkles className="h-6 w-6" />}
                    </div>
                    <h3 className="font-bold text-base">
                      {mode === 'support' ? 'أهلاً بك في الدعم الفني الذكي' : 'كيف يمكنني مساعدتك الآن؟'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      يمكنك سحب وإفلات الصور وملفات PDF هنا أو اختيار سؤال سريع أدناه
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {MODE_PROMPTS[activeModeForPrompts].map((q) => (
                      <button
                        key={q}
                        onClick={() => submitQuestion(q)}
                        className="text-right p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 hover:border-amber-400 dark:hover:border-amber-500/60 text-xs leading-relaxed transition"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m, i) => (
                <div
                  key={i}
                  className={`flex flex-col gap-1.5 max-w-[88%] ${
                    m.role === 'user' ? 'mr-auto items-end' : 'ml-auto items-start'
                  }`}
                >
                  <div
                    className={`p-3.5 sm:p-4 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap space-y-2.5 ${
                      m.role === 'user'
                        ? 'bg-[#0B1F3A] text-white rounded-tl-sm'
                        : 'bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700/70 rounded-tr-sm'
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
                              <FileText className="w-3.5 h-3.5 text-amber-300" />
                              <span dir="auto" className="max-w-[180px] truncate bidi-safe">{att.name}</span>
                            </div>
                          )
                        )}
                      </div>
                    )}
                    <div dir="auto" className="bidi-safe">{m.text}</div>
                  </div>
                  {m.role === 'ai' && (
                    <div className="flex items-center gap-2 px-1 text-[11px] text-slate-500">
                      <button
                        onClick={() => copyMessage(m.text, i)}
                        className="flex items-center gap-1 hover:text-amber-500 transition"
                      >
                        {copiedIdx === i ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedIdx === i ? 'تم النسخ' : 'نسخ'}</span>
                      </button>
                      <button
                        onClick={() => speakText(m.text)}
                        className="flex items-center gap-1 hover:text-amber-500 transition"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>استماع</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}

              {ttsAudioSrc && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-2.5">
                  <audio controls autoPlay src={ttsAudioSrc} className="w-full" />
                </div>
              )}

              {loading && (
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-500">
                  <Sparkles className="w-4 h-4 animate-spin" />
                  <span>جاري فحص المرفقات وصياغة الإجابة الدقيقة...</span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Composer with Pending Attachment Previews */}
            <form
              onSubmit={sendChat}
              className="p-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 space-y-2.5"
            >
              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs shadow-sm"
                    >
                      {att.mimeType.startsWith('image/') ? (
                        <img src={att.dataUrl} alt={att.name} className="h-8 w-8 rounded-lg object-cover" />
                      ) : (
                        <FileText className="w-4 h-4 text-amber-500 shrink-0" />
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
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-amber-500 transition shrink-0 flex items-center gap-1"
                >
                  <Paperclip className="w-4 h-4 text-amber-500" />
                  <ImageIcon className="w-4 h-4 hidden sm:block text-blue-500" />
                </button>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onPaste={handlePasteInComposer}
                  placeholder={
                    mode === 'support'
                      ? 'صف مشكلتك أو أرفق/الصق لقطة شاشة هنا...'
                      : 'اكتب سؤالك أو أرفق صورة/ملفاً للتحليل الفوري...'
                  }
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading || (!input.trim() && attachments.length === 0)}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-l from-[#0B1F3A] to-[#173A6B] dark:from-amber-400 dark:to-amber-500 text-white dark:text-slate-950 font-bold text-xs flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>إرسال</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
