import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  FileText,
  GraduationCap,
  Languages,
  Layers,
  Mic,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { UserProfile } from '../types';

interface CentralAiModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onRequireAuth: () => void;
  initialMode: 'central' | 'lesson' | 'exam' | 'quran';
  initialContext: string;
}

const MODE_PROMPTS: Record<'central' | 'lesson' | 'exam' | 'quran', string[]> = {
  central: [
    'نظم لي خطة مذاكرة يومية متوازنة بين القرآن والمواد العلمية',
    'اشرح لي الفرق بين المبتدأ والخبر مع أمثلة معربة',
    'لخص أهم قواعد النجاح والتركيز أثناء الدراسة',
  ],
  quran: [
    'ما سبب نزول هذه الآية وما أبرز لطائفها التدبرية؟',
    'أعرب هذه الآية إعراباً واضحاً ميسراً للطلاب',
    'اشرح معاني المفردات الصعبة في سورة الملك',
  ],
  lesson: [
    'اشرح هذا الدرس بأسلوب مبسط مع مثال تطبيقي',
    'حوّل هذا المفهوم إلى 5 نقاط رئيسية للحفظ السريع',
    'ضع لي 3 أسئلة تدريبية لاختبار فهمي للدرس',
  ],
  exam: [
    'أعطني تلميحاً ذكياً للوصول إلى الحل دون إفساد التدريب',
    'لماذا أخطئ في مسائل الفيزياء وما طريقة المراجعة الصحيحة؟',
    'رتب لي استراتيجية إدارة الوقت داخل قاعة الاختبار',
  ],
};

export default function CentralAiModal({
  isOpen,
  onClose,
  user,
  onRequireAuth,
  initialMode,
  initialContext,
}: CentralAiModalProps) {
  const [mode, setMode] = useState<'central' | 'lesson' | 'exam' | 'quran' | 'tools'>(initialMode);
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'ai'; text: string }>>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Tools tab: TTS, STT, Translate, Summarize/Flashcards
  const [toolText, setToolText] = useState(initialContext || '');
  const [targetLang, setTargetLang] = useState('الإنجليزية');
  const [toolOutput, setToolOutput] = useState('');
  const [ttsAudioSrc, setTtsAudioSrc] = useState('');
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    setMode(initialMode);
    if (initialContext) setToolText(initialContext);
  }, [initialMode, initialContext, isOpen]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  if (!isOpen) return null;

  const submitQuestion = async (questionText: string) => {
    const text = questionText.trim();
    if (!text || loading) return;
    setInput('');
    setMessages((m) => [...m, { role: 'user', text }]);
    setLoading(true);
    try {
      const res = await apiFetch('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: text,
          mode: mode === 'tools' ? 'central' : mode,
          contextText: initialContext,
        }),
      });
      setMessages((m) => [...m, { role: 'ai', text: res.reply || 'تمت المعالجة.' }]);
    } catch (err: any) {
      setMessages((m) => [...m, { role: 'ai', text: `تنبيه: ${err.message || 'تعذر الاتصال بالمساعد الذكي.'}` }]);
    } finally {
      setLoading(false);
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
    if (!toolText.trim() || loading) return;
    setLoading(true);
    try {
      const res = await apiFetch('/api/ai/summarize', {
        method: 'POST',
        body: JSON.stringify({ text: toolText, style }),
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

  const activeModeForPrompts = mode === 'tools' ? 'central' : mode;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-[#0D131F] border border-slate-200 dark:border-amber-500/30 rounded-t-3xl sm:rounded-3xl max-w-3xl w-full h-[88vh] flex flex-col text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden">
        {/* Luxury AI Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-l from-slate-900 to-[#0F1E36] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-amber-400/50 bg-amber-400/15 text-amber-300">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-sm sm:text-base truncate">المساعد الذكي المركزي لمنصة المنارة</h2>
              <p className="text-[11px] text-slate-300 truncate">
                {user ? `متصل كـ ${user.displayName} · التحليل والتفسير والشرح والترجمة الصوتية` : 'وضع التجربة المباشر · يمكنك السؤال فوراً أو تسجيل الدخول لرفع الحد اليومي'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!user && (
              <button
                onClick={onRequireAuth}
                className="hidden sm:inline-flex rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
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
            { id: 'quran', label: 'القرآن والتفسير', icon: BookOpen },
            { id: 'lesson', label: 'المعلم الذكي للدروس', icon: GraduationCap },
            { id: 'exam', label: 'مدرب الامتحانات', icon: FileText },
            { id: 'tools', label: 'التلخيص والصوت والترجمة', icon: Layers },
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

        {mode === 'tools' ? (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <textarea
              rows={5}
              value={toolText}
              onChange={(e) => setToolText(e.target.value)}
              placeholder="ألصق نص الدرس أو الفقرة أو الآية لتلخيصها أو تحويلها إلى بطاقات استذكار أو خريطة ذهنية أو ترجمتها أو الاستماع لها..."
              className="w-full p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm focus:border-amber-500 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => runSummarize('summary')}
                disabled={loading}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
              >
                تلخيص ذكي
              </button>
              <button
                onClick={() => runSummarize('flashcards')}
                disabled={loading}
                className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-600 text-white text-xs font-bold"
              >
                بطاقات سؤال وجواب
              </button>
              <button
                onClick={() => runSummarize('mindmap')}
                disabled={loading}
                className="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold"
              >
                خريطة ذهنية
              </button>
              <button
                onClick={() => speakText(toolText)}
                disabled={loading}
                className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Volume2 className="w-4 h-4" />
                نطق صوتي
              </button>
              <button
                onClick={toggleStt}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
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
                className="px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Languages className="w-4 h-4" />
                ترجمة
              </button>
            </div>

            {loading && <div className="text-xs font-semibold text-amber-500">جاري معالجة الطلب بالذكاء الاصطناعي...</div>}

            {ttsAudioSrc && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-3">
                <audio controls autoPlay src={ttsAudioSrc} className="w-full" />
              </div>
            )}

            {toolOutput && (
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/80 text-sm leading-relaxed whitespace-pre-wrap">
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
                  <span>{initialContext.slice(0, 260)}{initialContext.length > 260 ? '...' : ''}</span>
                </div>
              )}

              {messages.length === 0 && (
                <div className="py-6 space-y-5">
                  <div className="text-center space-y-1.5">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
                      <Sparkles className="h-6 w-6" />
                    </div>
                    <h3 className="font-bold text-base">كيف يمكنني مساعدتك الآن؟</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      اختر أحد الأسئلة السريعة أدناه أو اكتب استفسارك في أي تخصص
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
                    className={`p-3.5 sm:p-4 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-[#0B1F3A] text-white rounded-tl-sm'
                        : 'bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700/70 rounded-tr-sm'
                    }`}
                  >
                    {m.text}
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
                  <span>جاري صياغة الإجابة العلمية بدقة...</span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <form onSubmit={sendChat} className="p-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="اكتب سؤالك هنا (تفسير، نحو، فيزياء، خطة مذاكرة)..."
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-l from-[#0B1F3A] to-[#173A6B] dark:from-amber-400 dark:to-amber-500 text-white dark:text-slate-950 font-bold text-xs flex items-center gap-1.5 disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>إرسال</span>
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
