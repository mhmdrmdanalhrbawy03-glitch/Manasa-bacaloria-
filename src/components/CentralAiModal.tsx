import React, { useRef, useState } from 'react';
import { Languages, Mic, Send, Sparkles, Volume2, X } from 'lucide-react';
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

  // Tools tab: TTS, STT, Translate, Summarize
  const [toolText, setToolText] = useState(initialContext || '');
  const [targetLang, setTargetLang] = useState('الإنجليزية');
  const [toolOutput, setToolOutput] = useState('');
  const [ttsAudioSrc, setTtsAudioSrc] = useState('');
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  React.useEffect(() => {
    setMode(initialMode);
    if (initialContext) setToolText(initialContext);
  }, [initialMode, initialContext, isOpen]);

  if (!isOpen) return null;

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireAuth();
    if (!input.trim() || loading) return;
    const text = input.trim();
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
      setMessages((m) => [...m, { role: 'ai', text: res.reply }]);
    } catch (err: any) {
      setMessages((m) => [...m, { role: 'ai', text: `تنبيه: ${err.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  const runTts = async () => {
    if (!user) return onRequireAuth();
    if (!toolText.trim()) return;
    setLoading(true);
    try {
      const res = await apiFetch('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify({ text: toolText }),
      });
      setTtsAudioSrc(`data:${res.mimeType};base64,${res.audioBase64}`);
    } catch (err: any) {
      setToolOutput(err.message);
    } finally {
      setLoading(false);
    }
  };

  const runTranslate = async () => {
    if (!user) return onRequireAuth();
    if (!toolText.trim()) return;
    setLoading(true);
    try {
      const res = await apiFetch('/api/ai/translate', {
        method: 'POST',
        body: JSON.stringify({ text: toolText, targetLanguage: targetLang }),
      });
      setToolOutput(res.translatedText);
    } catch (err: any) {
      setToolOutput(err.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleStt = async () => {
    if (!user) return onRequireAuth();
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

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-w-2xl w-full h-[85vh] flex flex-col text-slate-900 dark:text-slate-100 overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-500" />
            <h2 className="font-bold">المساعد الذكي المركزي لمنصة المنارة</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-4 py-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex gap-1.5 overflow-x-auto text-xs font-semibold">
          {[
            { id: 'central', label: 'المساعد العام' },
            { id: 'quran', label: 'مساعد القرآن والتفسير' },
            { id: 'lesson', label: 'مساعد الدروس' },
            { id: 'exam', label: 'مساعد الامتحانات' },
            { id: 'tools', label: 'الصوت والترجمة والتلخيص' },
          ].map((m) => (
            <button
              key={m.id}
              onClick={() => setMode(m.id as any)}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0 ${
                mode === m.id ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === 'tools' ? (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <textarea
              rows={4}
              value={toolText}
              onChange={(e) => setToolText(e.target.value)}
              placeholder="اكتب النص لتحويله إلى صوت، ترجمته، أو تلخيصه..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={runTts}
                disabled={loading}
                className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Volume2 className="w-4 h-4" />
                تحويل النص إلى صوت
              </button>
              <button
                onClick={toggleStt}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
                  recording ? 'bg-rose-600 text-white' : 'bg-emerald-700 text-white'
                }`}
              >
                <Mic className="w-4 h-4" />
                {recording ? 'إيقاف وتفريغ الصوت' : 'تحويل الصوت إلى نص'}
              </button>
              <select
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs bg-transparent"
              >
                <option value="الإنجليزية">الإنجليزية</option>
                <option value="الفرنسية">الفرنسية</option>
                <option value="التركية">التركية</option>
                <option value="العربية">العربية</option>
              </select>
              <button
                onClick={runTranslate}
                disabled={loading}
                className="px-3.5 py-2 rounded-xl bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Languages className="w-4 h-4" />
                ترجمة
              </button>
            </div>
            {ttsAudioSrc && <audio controls autoPlay src={ttsAudioSrc} className="w-full" />}
            {toolOutput && (
              <div className="p-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm whitespace-pre-wrap">{toolOutput}</div>
            )}
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {initialContext && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs">
                  السياق النشط: {initialContext.slice(0, 200)}...
                </div>
              )}
              {messages.length === 0 && (
                <div className="text-center text-sm text-slate-500 py-10">
                  اطرح سؤالك وسيجيبك المساعد الذكي وفق النطاق المحدد ({mode}).
                </div>
              )}
              {messages.map((m, i) => (
                <div
                  key={i}
                  className={`p-3.5 rounded-2xl text-sm whitespace-pre-wrap max-w-[85%] ${
                    m.role === 'user'
                      ? 'bg-slate-900 text-white mr-auto'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 ml-auto'
                  }`}
                >
                  {m.text}
                </div>
              ))}
              {loading && <div className="text-xs text-slate-500">جاري صياغة الإجابة...</div>}
            </div>

            <form onSubmit={sendChat} className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="اكتب سؤالك هنا..."
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
              />
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 font-bold text-xs flex items-center gap-1.5"
              >
                <Send className="w-4 h-4" />
                إرسال
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
