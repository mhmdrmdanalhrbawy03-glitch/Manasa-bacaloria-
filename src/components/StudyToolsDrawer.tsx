import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Download,
  FileText,
  Pause,
  Pin,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  StickyNote,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

interface StudyToolsDrawerProps {
  open: boolean;
  onClose: () => void;
  darkMode: boolean;
  onOpenCommunityPosts?: () => void;
  onOpenLibrary?: () => void;
}

type ToolTab = 'focus' | 'notes' | 'saved';
type FocusPreset = 'focus25' | 'break5' | 'break15' | 'custom';

interface StudyNote {
  id: string;
  title: string;
  body: string;
  pinned?: boolean;
  updatedAt: string;
}

interface FocusStats {
  date: string;
  sessions: number;
  minutes: number;
}

const NOTES_KEY = 'manara_quick_notes_v1';
const FOCUS_STATS_KEY = 'manara_focus_stats_v1';
const SAVED_POSTS_KEY = 'manara_saved_post_ids_v1';
const RECENT_FILES_KEY = 'manara_recent_files';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function readNotes(): StudyNote[] {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeNotes(notes: StudyNote[]): void {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  } catch {
    // ignore quota issues
  }
}

function readFocusStats(): FocusStats {
  try {
    const raw = localStorage.getItem(FOCUS_STATS_KEY);
    if (!raw) return { date: todayIso(), sessions: 0, minutes: 0 };
    const parsed = JSON.parse(raw) as FocusStats;
    if (parsed.date !== todayIso()) return { date: todayIso(), sessions: 0, minutes: 0 };
    return {
      date: parsed.date,
      sessions: Math.max(0, Number(parsed.sessions) || 0),
      minutes: Math.max(0, Number(parsed.minutes) || 0),
    };
  } catch {
    return { date: todayIso(), sessions: 0, minutes: 0 };
  }
}

function writeFocusStats(stats: FocusStats): void {
  try {
    localStorage.setItem(FOCUS_STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore
  }
}

function readStringArray(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function playSoftChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.65);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.7);
    window.setTimeout(() => ctx.close().catch(() => {}), 900);
  } catch {
    // ignore audio failures
  }
}

export default function StudyToolsDrawer({
  open,
  onClose,
  darkMode,
  onOpenCommunityPosts,
  onOpenLibrary,
}: StudyToolsDrawerProps) {
  const [tab, setTab] = useState<ToolTab>('focus');

  // Focus Timer State
  const [preset, setPreset] = useState<FocusPreset>('focus25');
  const [customMinutes, setCustomMinutes] = useState<number>(40);
  const [totalSeconds, setTotalSeconds] = useState<number>(25 * 60);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(25 * 60);
  const [running, setRunning] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [focusStats, setFocusStats] = useState<FocusStats>(() => readFocusStats());
  const [timerNotice, setTimerNotice] = useState<string>('');
  const presetRef = useRef<FocusPreset>(preset);
  presetRef.current = preset;

  // Quick Notes State
  const [notes, setNotes] = useState<StudyNote[]>(() => readNotes());
  const [notesSearch, setNotesSearch] = useState<string>('');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState<string>('');
  const [draftBody, setDraftBody] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Saved Items State
  const [savedPostIds, setSavedPostIds] = useState<string[]>(() => readStringArray(SAVED_POSTS_KEY));
  const [recentFileIds, setRecentFileIds] = useState<string[]>(() => readStringArray(RECENT_FILES_KEY));

  useEffect(() => {
    if (open) {
      setSavedPostIds(readStringArray(SAVED_POSTS_KEY));
      setRecentFileIds(readStringArray(RECENT_FILES_KEY));
      setFocusStats(readFocusStats());
    }
  }, [open]);

  // Countdown tick — runs even when drawer is temporarily hidden while app stays open
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setRunning(false);
          if (soundEnabled) playSoftChime();
          const completedMin = Math.max(1, Math.round(totalSeconds / 60));
          if (presetRef.current === 'focus25' || presetRef.current === 'custom') {
            const nextStats: FocusStats = {
              date: todayIso(),
              sessions: readFocusStats().sessions + 1,
              minutes: readFocusStats().minutes + completedMin,
            };
            writeFocusStats(nextStats);
            setFocusStats(nextStats);
            setTimerNotice(`أحسنت! أتممت جلسة تركيز مدتها ${completedMin} دقيقة.`);
          } else {
            setTimerNotice('انتهت الاستراحة — جاهز لجلسة تركيز جديدة!');
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, soundEnabled, totalSeconds]);

  const applyPreset = (next: FocusPreset, customMin = customMinutes) => {
    setRunning(false);
    setTimerNotice('');
    setPreset(next);
    const mins = next === 'focus25' ? 25 : next === 'break5' ? 5 : next === 'break15' ? 15 : Math.min(120, Math.max(5, customMin));
    setTotalSeconds(mins * 60);
    setRemainingSeconds(mins * 60);
  };

  const resetTimer = () => {
    setRunning(false);
    setTimerNotice('');
    setRemainingSeconds(totalSeconds);
  };

  const filteredNotes = useMemo(() => {
    const q = notesSearch.trim().toLowerCase();
    const list = notes.filter((n) => {
      if (!q) return true;
      return n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [notes, notesSearch]);

  const handleSaveNote = (nextTitle = draftTitle, nextBody = draftBody, id = selectedNoteId) => {
    const titleClean = nextTitle.trim() || 'ملاحظة دراسية جديدة';
    if (!titleClean && !nextBody.trim()) return;
    const now = new Date().toISOString();
    let updated: StudyNote[];
    if (id && notes.some((n) => n.id === id)) {
      updated = notes.map((n) => (n.id === id ? { ...n, title: titleClean, body: nextBody, updatedAt: now } : n));
    } else {
      const created: StudyNote = {
        id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: titleClean,
        body: nextBody,
        pinned: false,
        updatedAt: now,
      };
      updated = [created, ...notes];
      setSelectedNoteId(created.id);
    }
    setNotes(updated);
    writeNotes(updated);
  };

  const handleNewNote = () => {
    setSelectedNoteId(null);
    setDraftTitle('');
    setDraftBody('');
  };

  const handleDeleteNote = (id: string) => {
    const updated = notes.filter((n) => n.id !== id);
    setNotes(updated);
    writeNotes(updated);
    if (selectedNoteId === id) {
      setSelectedNoteId(null);
      setDraftTitle('');
      setDraftBody('');
    }
  };

  const handleTogglePin = (id: string) => {
    const updated = notes.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n));
    setNotes(updated);
    writeNotes(updated);
  };

  const handleExportNote = (note: StudyNote) => {
    const content = `${note.title}\n${'─'.repeat(24)}\n${note.body}\n\n— محفوظة من منصة المنارة (${new Date(note.updatedAt).toLocaleString('ar-EG')})`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${note.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 48) || 'note'}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRemoveSavedPost = (id: string) => {
    const next = savedPostIds.filter((x) => x !== id);
    setSavedPostIds(next);
    try {
      localStorage.setItem(SAVED_POSTS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const mm = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
  const ss = String(remainingSeconds % 60).padStart(2, '0');
  const progress = totalSeconds > 0 ? Math.max(0, Math.min(1, 1 - remainingSeconds / totalSeconds)) : 0;
  const ringRadius = 76;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progress);

  if (!open) return null;

  const surface = darkMode
    ? 'bg-[#0D1016] text-slate-100 border-white/10'
    : 'bg-white text-slate-900 border-slate-200';
  const card = darkMode
    ? 'bg-[#0F203D] border-white/10'
    : 'bg-slate-50/90 border-slate-200/80';
  const muted = darkMode ? 'text-slate-400' : 'text-slate-500';
  const inputCls = darkMode
    ? 'bg-[#081326] border-slate-700 text-slate-100 placeholder:text-slate-500'
    : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400';

  return (
    <div className="fixed inset-0 z-50 flex justify-start" dir="rtl" role="dialog" aria-modal="true" aria-label="حقيبة المذاكرة السريعة">
      <div className="fixed inset-0 bg-slate-950/45" onClick={onClose} />

      <aside className={`relative z-10 flex h-full w-full max-w-md flex-col border-l shadow-2xl ${surface}`}>
        {/* Drawer Header */}
        <div className={`flex items-center justify-between border-b px-5 py-4 ${darkMode ? 'border-white/10' : 'border-slate-200'}`}>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-manara-accent text-white shadow-sm">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold">حقيبة المذاكرة السريعة</h2>
              <p className={`text-[11px] ${muted}`}>مؤقت التركيز · دفتر الملاحظات · محفوظاتك</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-slate-100 text-slate-600'}`}
            aria-label="إغلاق حقيبة المذاكرة"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Underline Tabs */}
        <div className={`grid grid-cols-3 border-b px-3 ${darkMode ? 'border-white/10' : 'border-slate-200'}`}>
          {[
            { id: 'focus' as const, label: 'مؤقت التركيز', icon: Timer },
            { id: 'notes' as const, label: `ملاحظاتي (${notes.length})`, icon: StickyNote },
            { id: 'saved' as const, label: 'محفوظاتي', icon: Bookmark },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center justify-center gap-1.5 border-b-2 py-3 text-xs font-bold transition-colors ${
                  active
                    ? 'border-manara-accent text-manara-accent'
                    : `border-transparent ${muted} hover:text-slate-900 dark:hover:text-white`
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {tab === 'focus' && (
            <div className="space-y-5">
              {/* Preset switcher */}
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { id: 'focus25' as const, label: 'تركيز 25د' },
                  { id: 'break5' as const, label: 'راحة 5د' },
                  { id: 'break15' as const, label: 'طويلة 15د' },
                  { id: 'custom' as const, label: 'مخصص' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className={`rounded-xl py-2 text-[11px] font-bold transition-colors border ${
                      preset === p.id
                        ? 'bg-manara-accent text-white border-manara-accent'
                        : `${card} ${muted} hover:text-slate-900 dark:hover:text-white`
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {preset === 'custom' && (
                <div className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${card}`}>
                  <span className="text-xs font-bold">مدة الجلسة (دقيقة):</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={5}
                      max={120}
                      value={customMinutes}
                      onChange={(e) => {
                        const val = Math.min(120, Math.max(5, Number(e.target.value) || 25));
                        setCustomMinutes(val);
                        if (!running) {
                          setTotalSeconds(val * 60);
                          setRemainingSeconds(val * 60);
                        }
                      }}
                      className={`w-16 rounded-lg border px-2 py-1 text-center text-xs font-bold tabular-nums ${inputCls}`}
                    />
                  </div>
                </div>
              )}

              {/* Circular Timer */}
              <div className={`rounded-3xl border p-6 flex flex-col items-center justify-center gap-4 ${card}`}>
                <div className="relative h-44 w-44">
                  <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90">
                    <circle
                      cx="90"
                      cy="90"
                      r={ringRadius}
                      fill="none"
                      stroke={darkMode ? 'rgba(255,255,255,0.09)' : 'rgba(15,23,42,0.08)'}
                      strokeWidth="10"
                    />
                    <circle
                      cx="90"
                      cy="90"
                      r={ringRadius}
                      fill="none"
                      stroke="var(--manara-accent, #0F766E)"
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      className="transition-[stroke-dashoffset] duration-500 ease-linear"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-4xl font-extrabold tabular-nums tracking-tight" dir="ltr">
                      {mm}:{ss}
                    </span>
                    <span className={`mt-1 text-[11px] font-bold ${muted}`}>
                      {running ? 'جلسة نشطة الآن' : preset === 'break5' || preset === 'break15' ? 'وقت استراحة' : 'جاهز للبدء'}
                    </span>
                  </div>
                </div>

                {timerNotice && (
                  <div className="w-full rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-center text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    {timerNotice}
                  </div>
                )}

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTimerNotice('');
                      if (remainingSeconds === 0) setRemainingSeconds(totalSeconds);
                      setRunning((v) => !v);
                    }}
                    className="flex items-center gap-2 rounded-xl bg-manara-accent px-6 py-2.5 text-xs font-extrabold text-white shadow-sm hover:opacity-95 transition-opacity"
                  >
                    {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    {running ? 'إيقاف مؤقت' : 'ابدأ الآن'}
                  </button>
                  <button
                    type="button"
                    onClick={resetTimer}
                    className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${card} hover:opacity-80`}
                    title="إعادة ضبط"
                    aria-label="إعادة ضبط"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((v) => !v)}
                    className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${card} hover:opacity-80`}
                    title={soundEnabled ? 'كتم التنبيه الصوتي' : 'تفعيل التنبيه الصوتي'}
                    aria-label="تبديل الصوت"
                  >
                    {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Today's Stats */}
              <div className="grid grid-cols-2 gap-3">
                <div className={`rounded-2xl border p-4 text-center ${card}`}>
                  <div className="text-2xl font-extrabold tabular-nums text-manara-accent">{focusStats.sessions}</div>
                  <div className={`mt-0.5 text-[11px] font-bold ${muted}`}>جلسات اليوم المكتملة</div>
                </div>
                <div className={`rounded-2xl border p-4 text-center ${card}`}>
                  <div className="text-2xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">{focusStats.minutes}</div>
                  <div className={`mt-0.5 text-[11px] font-bold ${muted}`}>دقيقة تركيز اليوم</div>
                </div>
              </div>

              <p className={`text-[11px] leading-relaxed ${muted}`}>
                يستمر المؤقت بالعمل حتى عند إغلاق اللوحة الجانبية وأنت تتصفح الدروس والملفات. تُحفظ إحصاءاتك تلقائياً على جهازك.
              </p>
            </div>
          )}

          {tab === 'notes' && (
            <div className="space-y-4">
              {/* Editor */}
              <div className={`rounded-2xl border p-3.5 space-y-2.5 ${card}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold">{selectedNoteId ? 'تعديل الملاحظة' : 'ملاحظة جديدة'}</span>
                  <button
                    type="button"
                    onClick={handleNewNote}
                    className="inline-flex items-center gap-1 rounded-lg bg-manara-accent/15 px-2.5 py-1 text-[11px] font-bold text-manara-accent hover:bg-manara-accent/25"
                  >
                    <Plus className="h-3 w-3" />
                    جديدة
                  </button>
                </div>
                <input
                  type="text"
                  dir="auto"
                  value={draftTitle}
                  onChange={(e) => {
                    setDraftTitle(e.target.value);
                    if (selectedNoteId) handleSaveNote(e.target.value, draftBody, selectedNoteId);
                  }}
                  placeholder="عنوان الملاحظة (مثلاً: قوانين التفاضل)..."
                  className={`w-full rounded-xl border px-3 py-2 text-xs font-bold outline-none focus:border-manara-accent bidi-safe ${inputCls}`}
                />
                <textarea
                  rows={4}
                  dir="auto"
                  value={draftBody}
                  onChange={(e) => {
                    setDraftBody(e.target.value);
                    if (selectedNoteId) handleSaveNote(draftTitle, e.target.value, selectedNoteId);
                  }}
                  placeholder="اكتب ملخصك أو أفكارك السريعة هنا — يتم الحفظ تلقائياً على جهازك..."
                  className={`w-full resize-none rounded-xl border px-3 py-2 text-xs outline-none focus:border-manara-accent bidi-safe ${inputCls}`}
                />
                {!selectedNoteId && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!draftTitle.trim() && !draftBody.trim()) return;
                      handleSaveNote(draftTitle, draftBody, null);
                    }}
                    className="w-full rounded-xl bg-manara-accent py-2 text-xs font-extrabold text-white hover:opacity-95"
                  >
                    حفظ الملاحظة
                  </button>
                )}
              </div>

              {/* Search */}
              <div className="relative">
                <Search className={`h-3.5 w-3.5 absolute right-3 top-1/2 -translate-y-1/2 ${muted}`} />
                <input
                  type="text"
                  dir="auto"
                  value={notesSearch}
                  onChange={(e) => setNotesSearch(e.target.value)}
                  placeholder="ابحث داخل ملاحظاتك..."
                  className={`w-full rounded-xl border pr-9 pl-3 py-2 text-xs outline-none focus:border-manara-accent bidi-safe ${inputCls}`}
                />
              </div>

              {/* Notes List */}
              {filteredNotes.length === 0 ? (
                <div className={`rounded-2xl border border-dashed p-6 text-center text-xs ${muted}`}>
                  لا توجد ملاحظات محفوظة بعد. دوّن أول فكرة أو قاعدة مهمة في الأعلى.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredNotes.map((note) => {
                    const isSelected = selectedNoteId === note.id;
                    return (
                      <div
                        key={note.id}
                        className={`rounded-2xl border p-3.5 space-y-2 transition-colors ${
                          isSelected ? 'border-manara-accent bg-manara-accent/5' : card
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedNoteId(note.id);
                            setDraftTitle(note.title);
                            setDraftBody(note.body);
                          }}
                          className="w-full text-right"
                        >
                          <div className="flex items-center gap-1.5">
                            {note.pinned && <Pin className="h-3 w-3 text-manara-accent shrink-0" />}
                            <span dir="auto" className="text-xs font-extrabold truncate bidi-safe">{note.title}</span>
                          </div>
                          {note.body && (
                            <p dir="auto" className={`mt-1 text-[11px] line-clamp-2 bidi-safe ${muted}`}>{note.body}</p>
                          )}
                        </button>
                        <div className="flex items-center justify-between pt-1.5 border-t border-slate-200/60 dark:border-white/10">
                          <span className={`text-[10px] ${muted}`}>
                            {new Date(note.updatedAt).toLocaleDateString('ar-EG')}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleTogglePin(note.id)}
                              className={`p-1.5 rounded-lg transition-colors ${note.pinned ? 'text-manara-accent bg-manara-accent/10' : `${muted} hover:bg-slate-200/60 dark:hover:bg-white/10`}`}
                              title="تثبيت"
                            >
                              <Pin className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyText(note.id, `${note.title}\n${note.body}`)}
                              className={`p-1.5 rounded-lg transition-colors ${muted} hover:bg-slate-200/60 dark:hover:bg-white/10`}
                              title="نسخ"
                            >
                              {copiedId === note.id ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleExportNote(note)}
                              className={`p-1.5 rounded-lg transition-colors ${muted} hover:bg-slate-200/60 dark:hover:bg-white/10`}
                              title="تنزيل كملف نصي"
                            >
                              <Download className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteNote(note.id)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                              title="حذف"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'saved' && (
            <div className="space-y-4">
              <div className={`rounded-2xl border p-4 space-y-3 ${card}`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-extrabold">
                    <Bookmark className="h-4 w-4 text-manara-accent" />
                    <span>المنشورات المحفوظة</span>
                  </div>
                  <span className={`text-[11px] font-bold tabular-nums ${muted}`}>{savedPostIds.length}</span>
                </div>
                {savedPostIds.length === 0 ? (
                  <p className={`text-[11px] ${muted}`}>
                    لم تحفظ أي منشورات من ساحة المجتمع بعد. اضغط أيقونة الحفظ على أي منشور للرجوع إليه هنا.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenCommunityPosts?.();
                      }}
                      className="w-full rounded-xl bg-manara-accent py-2 text-xs font-extrabold text-white hover:opacity-95"
                    >
                      عرض المحفوظات داخل ساحة المنشورات
                    </button>
                    <div className="flex flex-wrap gap-1.5">
                      {savedPostIds.slice(0, 6).map((pid, idx) => (
                        <div key={pid} className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${inputCls}`}>
                          <span>منشور #{idx + 1}</span>
                          <button type="button" onClick={() => handleRemoveSavedPost(pid)} className="text-rose-500 hover:opacity-80" title="إزالة">
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className={`rounded-2xl border p-4 space-y-3 ${card}`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-extrabold">
                    <FileText className="h-4 w-4 text-emerald-500" />
                    <span>آخر الملفات التي فتحتها</span>
                  </div>
                  <span className={`text-[11px] font-bold tabular-nums ${muted}`}>{recentFileIds.length}</span>
                </div>
                <p className={`text-[11px] leading-relaxed ${muted}`}>
                  تُحفظ الملفات والمجلدات والامتحانات التي تُنشر أو تُرفع تلقائياً على الخادم والسحابة ونسخة محلية سريعة لضمان عدم فقدانها.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLibrary?.();
                  }}
                  className="w-full rounded-xl border border-emerald-500/40 bg-emerald-500/10 py-2 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15"
                >
                  فتح مكتبة الملفات والامتحانات
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
