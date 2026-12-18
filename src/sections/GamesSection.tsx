import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Brain,
  Clock,
  Crown,
  Gamepad2,
  Gift,
  Grid3X3,
  Layers,
  Puzzle,
  RefreshCw,
  Shield,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  fetchTournamentsFromFirestore,
  hasVerifiedFirebaseAuth,
  syncTournamentToFirestore,
} from '../lib/firestoreSync';
import { AnimatedProgressRing } from '../components/DynamicBackdrop';
import type { UserProfile } from '../types';

interface GamesSectionProps {
  user: UserProfile | null;
  onRequireAuth: () => void;
  onUserStatsUpdate: (patch: Partial<UserProfile>) => void;
}

type GamesTab = 'arena' | 'puzzles' | 'tournaments' | 'shop_board';

// Synthesized Web Audio FX (gentle chimes without external audio failures)
function playTone(freq: number, durationMs = 140) {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
  } catch {
    // ignore audio context block
  }
}

interface QuizQuestion {
  category: string;
  mode: 'mcq' | 'tf' | 'owner' | 'ayah' | 'image' | 'sound' | 'spot_error';
  prompt: string;
  visualHint?: string;
  choices: string[];
  answer: string;
}

const QUIZ_BANK: QuizQuestion[] = [
  { category: 'القرآن الكريم', mode: 'ayah', prompt: 'أكمل الآية: ﴿وَقُل رَّبِّ زِدْنِي ______﴾', choices: ['عِلْمًا', 'رِزْقًا', 'هُدًى', 'صَبْرًا'], answer: 'عِلْمًا' },
  { category: 'من صاحب المعلومة؟', mode: 'owner', prompt: 'من العالم المسلم مؤسس علم الجبر ومؤلف كتاب «الجبر والمقابلة»؟', choices: ['الخوارزمي', 'ابن الهيثم', 'ابن سينا', 'البيروني'], answer: 'الخوارزمي' },
  { category: 'الرياضيات', mode: 'mcq', prompt: 'ما ناتج: 12 × 15 + 20 = ؟', choices: ['200', '180', '220', '160'], answer: '200' },
  { category: 'العلوم', mode: 'tf', prompt: 'صح أم خطأ: سرعة الصوت في الهواء أكبر من سرعة الضوء.', choices: ['خطأ', 'صح'], answer: 'خطأ' },
  { category: 'اللغة العربية', mode: 'spot_error', prompt: 'اكتشف الكلمة الخاطئة إملائياً: «قرأ الطالبُ الدرسَ باجتهاداً كبيرٍ»', choices: ['باجتهاداً', 'قرأ', 'الطالبُ', 'كبيرٍ'], answer: 'باجتهاداً' },
  { category: 'اللغة الإنجليزية', mode: 'mcq', prompt: 'ما معنى كلمة "Resilience" بالعربية؟', choices: ['المرونة والقدرة على الصمود', 'التسرع', 'الجمود', 'الغموض'], answer: 'المرونة والقدرة على الصمود' },
  { category: 'التاريخ', mode: 'mcq', prompt: 'في أي عام هجري فُتحت مكة المكرمة؟', choices: ['8 هـ', '6 هـ', '10 هـ', '5 هـ'], answer: '8 هـ' },
  { category: 'الجغرافيا', mode: 'mcq', prompt: 'ما أطول نهر في العالم؟', choices: ['نهر النيل', 'نهر الأمازون', 'نهر الفرات', 'نهر الدانوب'], answer: 'نهر النيل' },
  { category: 'الذكاء', mode: 'mcq', prompt: 'إذا كان 3 عمال يبنون جداراً في 6 ساعات، فكم ساعة يحتاج 6 عمال لبناء نفس الجدار؟', choices: ['3 ساعات', '12 ساعة', '6 ساعات', '4 ساعات'], answer: '3 ساعات' },
  { category: 'تحدي الصورة', mode: 'image', prompt: 'تحدي الصورة الهندسية: شكل مضلع منتظم له 6 أضلاع متساوية، ما مجموع زواياه الداخلية؟', visualHint: 'hexagon', choices: ['720 درجة', '540 درجة', '360 درجة', '900 درجة'], answer: '720 درجة' },
  { category: 'تحدي الصوت', mode: 'sound', prompt: 'استمع للنغمتين وحدد أيهما أعلى تردداً (النغمة الثانية 660Hz مقابل الأولى 330Hz):', choices: ['النغمة الثانية أعلى', 'النغمة الأولى أعلى', 'متساويتان', 'لا فرق'], answer: 'النغمة الثانية أعلى' },
];

const MEMORY_SYMBOLS = ['أ', 'ب', 'ت', 'ج', 'ح', 'د', 'ر', 'س'];

export default function GamesSection({ user, onRequireAuth, onUserStatsUpdate }: GamesSectionProps) {
  const [activeTab, setActiveTab] = useState<GamesTab>('arena');
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [tournaments, setTournaments] = useState<any[]>([]);
  const [matches, setMatches] = useState<any[]>([]);
  const [rewardShop, setRewardShop] = useState<any[]>([]);

  // Quiz & 10-Second Blitz & Progressive Stage Game
  const [selectedCategory, setSelectedCategory] = useState('الكل');
  const [blitzMode, setBlitzMode] = useState(false);
  const [quizState, setQuizState] = useState<'MENU' | 'PLAYING' | 'SUMMARY'>('MENU');
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizScore, setQuizScore] = useState(0);
  const [stageLevel, setStageLevel] = useState(1);
  const [blitzSeconds, setBlitzSeconds] = useState(10);
  const [quizFeedback, setQuizFeedback] = useState('');

  // Memory Game
  const [memoryCards, setMemoryCards] = useState<Array<{ id: number; sym: string; flipped: boolean; matched: boolean }>>([]);
  const [flippedIndices, setFlippedIndices] = useState<number[]>([]);
  const [memoryMoves, setMemoryMoves] = useState(0);

  // Word Scramble / Hidden Word & Number Puzzle & Historical Timeline & Matching
  const [wordGuess, setWordGuess] = useState('');
  const [wordFeedback, setWordFeedback] = useState('');
  const [numGuess, setNumGuess] = useState('');
  const [numFeedback, setNumFeedback] = useState('');
  const [timelineOrder, setTimelineOrder] = useState<string[]>([]);
  const [timelineFeedback, setTimelineFeedback] = useState('');
  const [matchLeft, setMatchLeft] = useState<string | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<string[]>([]);

  // 2D Educational Maze Game
  const [mazePlayer, setMazePlayer] = useState({ r: 0, c: 0 });
  const [mazeCleared, setMazeCleared] = useState(false);
  const MAZE_GRID = [
    [0, 0, 1, 0, 0],
    [1, 0, 1, 0, 1],
    [0, 0, 0, 0, 0],
    [0, 1, 1, 1, 0],
    [0, 0, 0, 1, 2], // 2 = goal
  ];

  // Create Tournament & Friend Challenge
  const [newTournTitle, setNewTournTitle] = useState('');
  const [newTournMode, setNewTournMode] = useState<'1v1' | 'teams'>('teams');
  const [friendChallengeCode, setFriendChallengeCode] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const loadGamesData = () => {
    Promise.all([
      apiFetch('/api/platform/games/overview').catch(() => ({})),
      hasVerifiedFirebaseAuth() ? fetchTournamentsFromFirestore().catch(() => []) : Promise.resolve([]),
    ])
      .then(([res, fsTournaments]: any) => {
        setLeaderboard(res.leaderboard || []);
        const map = new Map<string, any>();
        for (const t of [...(res.tournaments || []), ...(fsTournaments || [])]) {
          if (t?.id) map.set(t.id, t);
        }
        setTournaments(Array.from(map.values()));
        setMatches(res.matches || []);
        setRewardShop(res.rewardShop || []);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadGamesData();
    initMemoryGame();
  }, [user?.uid]);

  const activeQuestions = useMemo(() => {
    const filtered = selectedCategory === 'الكل' ? QUIZ_BANK : QUIZ_BANK.filter((q) => q.category === selectedCategory);
    return filtered.length ? filtered : QUIZ_BANK;
  }, [selectedCategory]);

  // 10-Second Challenge Timer
  useEffect(() => {
    if (quizState !== 'PLAYING' || !blitzMode) return;
    const id = setInterval(() => {
      setBlitzSeconds((s) => {
        if (s <= 1) {
          handleQuizAnswer('__TIMEOUT__');
          return 10;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [quizState, blitzMode, quizIndex]);

  const recordScoreToServer = async (gameType: string, scoreEarned: number, won: boolean) => {
    if (!user) return;
    try {
      const res = await apiFetch('/api/platform/games/score', {
        method: 'POST',
        body: JSON.stringify({ gameType, scoreEarned, won }),
      });
      onUserStatsUpdate({ points: res.points, level: res.level, badges: res.badges });
      loadGamesData();
    } catch {
      // ignore if offline
    }
  };

  const handleQuizAnswer = (choice: string) => {
    const current = activeQuestions[quizIndex];
    if (!current) return;
    const isCorrect = choice === current.answer;
    const earned = isCorrect ? (blitzMode ? 20 : 10) : 0;
    const nextScore = quizScore + earned;
    if (isCorrect) {
      playTone(660, 120);
      setQuizScore(nextScore);
      setQuizFeedback('إجابة صحيحة! أحسنت');
    } else {
      playTone(220, 160);
      setQuizFeedback(choice === '__TIMEOUT__' ? `انتهى الوقت! الإجابة: ${current.answer}` : `الإجابة الصحيحة: ${current.answer}`);
    }

    setTimeout(() => {
      setQuizFeedback('');
      setBlitzSeconds(10);
      if (quizIndex + 1 < activeQuestions.length) {
        setQuizIndex((i) => i + 1);
      } else {
        setQuizState('SUMMARY');
        if (nextScore >= 30) setStageLevel((lv) => lv + 1);
        recordScoreToServer(selectedCategory, nextScore, nextScore >= 20);
      }
    }, 650);
  };

  const initMemoryGame = () => {
    const deck = [...MEMORY_SYMBOLS, ...MEMORY_SYMBOLS]
      .sort(() => Math.random() - 0.5)
      .map((sym, idx) => ({ id: idx, sym, flipped: false, matched: false }));
    setMemoryCards(deck);
    setFlippedIndices([]);
    setMemoryMoves(0);
  };

  const flipMemoryCard = (idx: number) => {
    if (flippedIndices.length >= 2) return;
    const card = memoryCards[idx];
    if (!card || card.flipped || card.matched) return;
    const nextCards = memoryCards.map((c, i) => (i === idx ? { ...c, flipped: true } : c));
    const nextFlipped = [...flippedIndices, idx];
    setMemoryCards(nextCards);
    setFlippedIndices(nextFlipped);

    if (nextFlipped.length === 2) {
      setMemoryMoves((m) => m + 1);
      const [a, b] = nextFlipped;
      if (nextCards[a].sym === nextCards[b].sym) {
        playTone(720, 140);
        setTimeout(() => {
          setMemoryCards((prev) => {
            const updated = prev.map((c, i) => (i === a || i === b ? { ...c, matched: true } : c));
            if (updated.every((c) => c.matched)) {
              recordScoreToServer('لعبة الذاكرة', 25, true);
            }
            return updated;
          });
          setFlippedIndices([]);
        }, 350);
      } else {
        setTimeout(() => {
          setMemoryCards((prev) => prev.map((c, i) => (i === a || i === b ? { ...c, flipped: false } : c)));
          setFlippedIndices([]);
        }, 650);
      }
    }
  };

  const moveMaze = (dr: number, dc: number) => {
    if (mazeCleared) return;
    const nr = mazePlayer.r + dr;
    const nc = mazePlayer.c + dc;
    if (nr < 0 || nr >= 5 || nc < 0 || nc >= 5) return;
    if (MAZE_GRID[nr][nc] === 1) {
      playTone(180, 100);
      return;
    }
    playTone(520, 80);
    setMazePlayer({ r: nr, c: nc });
    if (MAZE_GRID[nr][nc] === 2) {
      setMazeCleared(true);
      playTone(880, 220);
      recordScoreToServer('المتاهة التعليمية', 30, true);
    }
  };

  const historicalEvents = [
    { id: 'hijra', label: 'الهجرة النبوية الشريفة' },
    { id: 'badr', label: 'غزوة بدر الكبرى' },
    { id: 'fath', label: 'فتح مكة المكرمة' },
  ];

  const matchingData = [
    { left: 'ابن سينا', right: 'القانون في الطب' },
    { left: 'ابن خلدون', right: 'المقدمة وعلم الاجتماع' },
    { left: 'الإدريسي', right: 'رسم خريطة العالم' },
  ];

  return (
    <div className="min-h-screen bg-[#F3F4FE] dark:bg-[#131130] text-[#1E1B4B] dark:text-white pb-12 transition-colors duration-300">
      {/* Compact Workspace Header & Sub-navigation */}
      <div className="bg-white/95 dark:bg-[#17153B]/95 backdrop-blur-xl border-b border-indigo-200 dark:border-white/10">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#1E1B4B] dark:text-white">
              ساحة الألعاب التعليمية والبطولات
            </h1>
            <p className="text-xs text-slate-500 dark:text-indigo-200/75">
              تحديات المعرفة السريعة، الألغاز الذهنية، ولوحة المتصدرين
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <div className="font-extrabold font-mono-num text-[#1E1B4B] dark:text-amber-300">
              نقاطك: {user?.points || 0} · المرحلة {stageLevel}
            </div>
            <button
              onClick={() => {
                const code = `CHL-${Math.floor(1000 + Math.random() * 9000)}`;
                setFriendChallengeCode(code);
                navigator.clipboard?.writeText(`انضم لتحدي المنارة برمز: ${code}`);
              }}
              className="px-3.5 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-extrabold whitespace-nowrap shrink-0 transition"
            >
              تحدي صديق
            </button>
          </div>
        </div>

        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1 overflow-x-auto">
          {[
            { id: 'arena', label: 'المسابقات وتحدي الـ10 ثوانٍ', icon: Zap },
            { id: 'puzzles', label: 'الذاكرة والألغاز والمتاهة', icon: Puzzle },
            { id: 'tournaments', label: 'البطولات والفرق وسجل المباريات', icon: Trophy },
            { id: 'shop_board', label: 'متجر المكافآت ولوحة المتصدرين', icon: Gift },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as GamesTab)}
                className={`px-3.5 py-3 border-b-2 text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'border-amber-500 text-indigo-950 dark:text-amber-300'
                    : 'border-transparent text-indigo-900/75 dark:text-indigo-200 hover:text-indigo-950 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {(statusMsg || friendChallengeCode) && (
          <div className="bg-teal-50 dark:bg-teal-900/60 border border-teal-400/50 text-teal-950 dark:text-white rounded-xl px-4 py-2.5 text-sm flex items-center justify-between">
            <span>
              {friendChallengeCode ? `تم إنشاء تحدي أصدقاء! شارك الرمز (${friendChallengeCode}) للتنافس المباشر.` : statusMsg}
            </span>
            <button onClick={() => { setStatusMsg(''); setFriendChallengeCode(''); }} className="text-xs text-teal-700 dark:text-amber-300 underline font-bold">
              إغلاق
            </button>
          </div>
        )}

        {/* TAB 1: QUIZ ARENA (ALL CATEGORIES + 10-SECOND BLITZ + IMAGE & SOUND CHALLENGES) */}
        {activeTab === 'arena' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 bg-white dark:bg-[#2A266A] border border-indigo-200/80 dark:border-white/10 rounded-2xl p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-lg text-indigo-950 dark:text-amber-300">تخصصات المسابقات والألعاب</h2>
                <AnimatedProgressRing
                  percent={quizState === 'PLAYING' ? ((quizIndex + 1) / Math.max(1, activeQuestions.length)) * 100 : quizState === 'SUMMARY' ? 100 : 0}
                  size={44}
                  colorClass="text-amber-500"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['الكل', 'القرآن الكريم', 'الرياضيات', 'اللغة العربية', 'اللغة الإنجليزية', 'العلوم', 'التاريخ', 'الجغرافيا', 'الذكاء', 'من صاحب المعلومة؟', 'تحدي الصورة', 'تحدي الصوت'].map((cat) => (
                  <button
                    key={cat}
                    onClick={() => {
                      setSelectedCategory(cat);
                      setQuizState('MENU');
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                      selectedCategory === cat ? 'bg-amber-400 text-slate-950' : 'bg-indigo-50 dark:bg-[#1E1B4B] text-indigo-900 dark:text-indigo-100 border border-indigo-200/60 dark:border-white/10'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <label className="flex items-center justify-between p-3 rounded-xl bg-indigo-50 dark:bg-[#1E1B4B] border border-indigo-200/70 dark:border-white/10 cursor-pointer text-xs font-semibold">
                <span>تفعيل تحدي الـ 10 ثوانٍ (مضاعفة النقاط)</span>
                <input
                  type="checkbox"
                  checked={blitzMode}
                  onChange={(e) => setBlitzMode(e.target.checked)}
                  className="accent-amber-500"
                />
              </label>

              <button
                onClick={() => {
                  setQuizIndex(0);
                  setQuizScore(0);
                  setBlitzSeconds(10);
                  setQuizState('PLAYING');
                }}
                className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm shadow-sm"
              >
                بدء التحدي الآن
              </button>
            </div>

            <div className="lg:col-span-8 bg-white dark:bg-[#2A266A] border border-indigo-200/80 dark:border-white/10 rounded-2xl p-6 flex flex-col justify-center min-h-[340px] shadow-sm">
              {quizState === 'MENU' && (
                <div className="text-center space-y-3">
                  <Gamepad2 className="w-12 h-12 text-amber-500 dark:text-amber-300 mx-auto" />
                  <h3 className="text-xl font-bold">اختر التخصص واضغط «بدء التحدي الآن»</h3>
                  <p className="text-sm text-slate-600 dark:text-indigo-200 max-w-lg mx-auto">
                    تشمل المسابقات: إكمال الآيات، صح أم خطأ، اكتشف الخطأ، من صاحب المعلومة، تحدي الصورة وتحدي الصوت، مع احتساب النقاط والمستويات تلقائياً.
                  </p>
                </div>
              )}

              {quizState === 'PLAYING' && activeQuestions[quizIndex] && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between text-xs text-indigo-700 dark:text-indigo-200">
                    <span>{activeQuestions[quizIndex].category} · سؤال {quizIndex + 1} من {activeQuestions.length}</span>
                    <div className="flex items-center gap-3 font-mono-num">
                      {blitzMode && <span className="text-rose-600 dark:text-rose-300 font-bold">⏱ {blitzSeconds}ث</span>}
                      <span className="text-amber-700 dark:text-amber-300 font-bold">النقاط: {quizScore}</span>
                    </div>
                  </div>

                  {activeQuestions[quizIndex].mode === 'image' && (
                    <div className="flex justify-center py-2">
                      <svg width="110" height="100" viewBox="0 0 100 90" className="text-amber-500 dark:text-amber-300">
                        <polygon points="50,5 90,27 90,63 50,85 10,63 10,27" fill="none" stroke="currentColor" strokeWidth="3" />
                      </svg>
                    </div>
                  )}

                  {activeQuestions[quizIndex].mode === 'sound' && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => playTone(330, 300)}
                        className="px-3.5 py-2 rounded-xl bg-teal-500 text-slate-950 text-xs font-bold flex items-center gap-1.5"
                      >
                        <Volume2 className="w-4 h-4" />
                        تشغيل النغمة الأولى
                      </button>
                      <button
                        onClick={() => playTone(660, 300)}
                        className="px-3.5 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5"
                      >
                        <Volume2 className="w-4 h-4" />
                        تشغيل النغمة الثانية
                      </button>
                    </div>
                  )}

                  <h3 className="text-xl font-bold leading-relaxed">{activeQuestions[quizIndex].prompt}</h3>

                  <div className="grid sm:grid-cols-2 gap-3">
                    {activeQuestions[quizIndex].choices.map((ch) => (
                      <button
                        key={ch}
                        onClick={() => handleQuizAnswer(ch)}
                        className="p-3.5 rounded-xl bg-indigo-50 dark:bg-[#1E1B4B] border border-indigo-200 dark:border-white/15 hover:border-amber-500 dark:hover:border-amber-400 text-right font-semibold text-sm transition-colors"
                      >
                        {ch}
                      </button>
                    ))}
                  </div>
                  {quizFeedback && <div className="text-sm font-bold text-amber-700 dark:text-amber-300">{quizFeedback}</div>}
                </div>
              )}

              {quizState === 'SUMMARY' && (
                <div className="text-center space-y-4">
                  <Trophy className="w-12 h-12 text-amber-500 dark:text-amber-400 mx-auto" />
                  <h3 className="text-2xl font-bold">انتهى التحدي!</h3>
                  <div className="text-lg font-mono-num text-amber-700 dark:text-amber-300 font-bold">مجموع نقاط الجولة: {quizScore} نقطة</div>
                  <button
                    onClick={() => {
                      setQuizIndex(0);
                      setQuizScore(0);
                      setQuizState('PLAYING');
                    }}
                    className="px-6 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-sm"
                  >
                    العب مجدداً
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: MEMORY, WORD SCRAMBLE, NUMBER PUZZLE, TIMELINE, MATCHING, 2D MAZE */}
        {activeTab === 'puzzles' && (
          <div className="grid md:grid-cols-2 gap-6">
            {/* Memory Game */}
            <div className="bg-white dark:bg-[#2A266A] border border-indigo-200/80 dark:border-white/10 rounded-2xl p-5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-indigo-950 dark:text-amber-300">لعبة الذاكرة العربية</h3>
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono-num">الحركات: {memoryMoves}</span>
                  <button onClick={initMemoryGame} className="p-1.5 rounded-lg bg-indigo-50 dark:bg-[#1E1B4B]">
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {memoryCards.map((c, idx) => (
                  <button
                    key={c.id}
                    onClick={() => flipMemoryCard(idx)}
                    className={`h-14 rounded-xl font-bold text-xl transition-transform active:scale-95 ${
                      c.matched
                        ? 'bg-teal-500 text-slate-950'
                        : c.flipped
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-indigo-50 dark:bg-[#1E1B4B] border border-indigo-200 dark:border-white/15 text-indigo-800 dark:text-indigo-300'
                    }`}
                  >
                    {c.flipped || c.matched ? c.sym : '؟'}
                  </button>
                ))}
              </div>
            </div>

            {/* 2D Educational Maze */}
            <div className="bg-white dark:bg-[#2A266A] border border-indigo-200/80 dark:border-white/10 rounded-2xl p-5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-indigo-950 dark:text-amber-300">المتاهة التعليمية (وصّل النجمة للهدف)</h3>
                <button
                  onClick={() => {
                    setMazePlayer({ r: 0, c: 0 });
                    setMazeCleared(false);
                  }}
                  className="text-xs text-teal-700 dark:text-teal-300 underline font-bold"
                >
                  إعادة اللعب
                </button>
              </div>
              <div className="grid grid-cols-5 gap-1.5 max-w-[230px] mx-auto">
                {MAZE_GRID.map((row, r) =>
                  row.map((cell, c) => {
                    const isPlayer = mazePlayer.r === r && mazePlayer.c === c;
                    return (
                      <div
                        key={`${r}-${c}`}
                        className={`h-10 rounded-lg flex items-center justify-center text-sm font-bold ${
                          isPlayer
                            ? 'bg-amber-400 text-slate-950'
                            : cell === 1
                            ? 'bg-slate-800 dark:bg-slate-950 border border-white/10'
                            : cell === 2
                            ? 'bg-teal-500 text-slate-950'
                            : 'bg-indigo-100 dark:bg-[#1E1B4B]'
                        }`}
                      >
                        {isPlayer ? '★' : cell === 2 ? '⚑' : ''}
                      </div>
                    );
                  })
                )}
              </div>
              <div className="flex justify-center gap-2 pt-1 text-xs">
                <button onClick={() => moveMaze(-1, 0)} className="px-3 py-1.5 rounded-lg bg-indigo-100 dark:bg-[#1E1B4B] font-semibold">أعلى</button>
                <button onClick={() => moveMaze(1, 0)} className="px-3 py-1.5 rounded-lg bg-indigo-100 dark:bg-[#1E1B4B] font-semibold">أسفل</button>
                <button onClick={() => moveMaze(0, 1)} className="px-3 py-1.5 rounded-lg bg-indigo-100 dark:bg-[#1E1B4B] font-semibold">يسار</button>
                <button onClick={() => moveMaze(0, -1)} className="px-3 py-1.5 rounded-lg bg-indigo-100 dark:bg-[#1E1B4B] font-semibold">يمين</button>
              </div>
              {mazeCleared && <div className="text-center text-xs font-bold text-teal-700 dark:text-teal-300">أحسنت! اجتزت المتاهة وحصلت على +30 نقطة!</div>}
            </div>

            {/* Word Puzzle & Number Puzzle */}
            <div className="bg-white dark:bg-[#2A266A] border border-indigo-200/80 dark:border-white/10 rounded-2xl p-5 space-y-4 shadow-sm">
              <h3 className="font-bold text-indigo-950 dark:text-amber-300">ألغاز الكلمات والأرقام</h3>
              <div className="p-3 rounded-xl bg-indigo-50 dark:bg-[#1E1B4B] space-y-2">
                <div className="text-xs text-slate-700 dark:text-indigo-200">رتّب الحروف لاكتشاف الكلمة المخفية: (م - ل - ع - ال)</div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={wordGuess}
                    onChange={(e) => setWordGuess(e.target.value)}
                    placeholder="اكتب الكلمة..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#2A266A] border border-indigo-200 dark:border-white/10 text-xs"
                  />
                  <button
                    onClick={() => {
                      if (wordGuess.trim() === 'العلم' || wordGuess.trim() === 'المعلم') {
                        setWordFeedback('إجابة صحيحة! +15 نقطة');
                        recordScoreToServer('لغز الكلمات', 15, true);
                      } else {
                        setWordFeedback('تلميح: يبدأ بحرف الألف واللام (العلم).');
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold"
                  >
                    تحقق
                  </button>
                </div>
                {wordFeedback && <div className="text-xs text-teal-700 dark:text-teal-300 font-semibold">{wordFeedback}</div>}
              </div>

              <div className="p-3 rounded-xl bg-indigo-50 dark:bg-[#1E1B4B] space-y-2">
                <div className="text-xs text-slate-700 dark:text-indigo-200">لغز الأرقام: 2، 6، 12، 20، 30، ______</div>
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={numGuess}
                    onChange={(e) => setNumGuess(e.target.value)}
                    placeholder="الرقم التالي..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-[#2A266A] border border-indigo-200 dark:border-white/10 text-xs font-mono-num"
                  />
                  <button
                    onClick={() => {
                      if (Number(numGuess) === 42) {
                        setNumFeedback('ممتاز! الفارق يزيد بمقدار 2 كل مرة (42). +15 نقطة');
                        recordScoreToServer('لغز الأرقام', 15, true);
                      } else {
                        setNumFeedback('حاول مجدداً: لاحظ الفرق (+4، +6، +8، +10...).');
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-teal-400 text-slate-950 text-xs font-bold"
                  >
                    تحقق
                  </button>
                </div>
                {numFeedback && <div className="text-xs text-amber-700 dark:text-amber-300 font-semibold">{numFeedback}</div>}
              </div>
            </div>

            {/* Historical Ordering & Matching Game */}
            <div className="bg-white dark:bg-[#2A266A] border border-indigo-200/80 dark:border-white/10 rounded-2xl p-5 space-y-4 shadow-sm">
              <h3 className="font-bold text-indigo-950 dark:text-amber-300">ترتيب الأحداث التاريخية واربط المعلومات</h3>
              <div className="p-3 rounded-xl bg-indigo-50 dark:bg-[#1E1B4B] space-y-2">
                <div className="text-xs text-slate-700 dark:text-indigo-200">اضغط لترتيب الأحداث من الأقدم إلى الأحدث:</div>
                <div className="flex flex-wrap gap-2">
                  {historicalEvents.map((ev) => (
                    <button
                      key={ev.id}
                      onClick={() => {
                        if (timelineOrder.includes(ev.id)) return;
                        const next = [...timelineOrder, ev.id];
                        setTimelineOrder(next);
                        if (next.length === 3) {
                          const ok = next[0] === 'hijra' && next[1] === 'badr' && next[2] === 'fath';
                          setTimelineFeedback(ok ? 'ترتيب تاريخي صحيح 100%!' : 'الترتيب الصحيح: الهجرة ← بدر ← فتح مكة.');
                        }
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        timelineOrder.includes(ev.id) ? 'bg-amber-400 text-slate-950' : 'bg-white dark:bg-[#2A266A] border border-indigo-200 dark:border-white/10'
                      }`}
                    >
                      {ev.label}
                    </button>
                  ))}
                  <button
                    onClick={() => {
                      setTimelineOrder([]);
                      setTimelineFeedback('');
                    }}
                    className="text-xs text-indigo-700 dark:text-indigo-300 underline"
                  >
                    إعادة
                  </button>
                </div>
                {timelineFeedback && <div className="text-xs text-teal-700 dark:text-teal-300 font-semibold">{timelineFeedback}</div>}
              </div>

              <div className="p-3 rounded-xl bg-indigo-50 dark:bg-[#1E1B4B] space-y-2">
                <div className="text-xs text-slate-700 dark:text-indigo-200">لعبة المطابقة (اختر العالِم ثم مؤلفه):</div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="space-y-1.5">
                    {matchingData.map((m) => (
                      <button
                        key={m.left}
                        onClick={() => setMatchLeft(m.left)}
                        disabled={matchedPairs.includes(m.left)}
                        className={`w-full p-2 rounded-lg text-right ${
                          matchedPairs.includes(m.left)
                            ? 'bg-teal-500 text-slate-950 font-bold'
                            : matchLeft === m.left
                            ? 'bg-amber-400 text-slate-950 font-bold'
                            : 'bg-white dark:bg-[#2A266A] border border-indigo-200 dark:border-white/10'
                        }`}
                      >
                        {m.left}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-1.5">
                    {matchingData.map((m) => (
                      <button
                        key={m.right}
                        onClick={() => {
                          if (!matchLeft) return;
                          const expected = matchingData.find((x) => x.left === matchLeft);
                          if (expected?.right === m.right) {
                            playTone(700, 120);
                            setMatchedPairs((p) => [...p, matchLeft]);
                            setMatchLeft(null);
                          } else {
                            playTone(200, 120);
                          }
                        }}
                        className="w-full p-2 rounded-lg bg-white dark:bg-[#2A266A] border border-indigo-200 dark:border-white/10 hover:bg-indigo-100 dark:hover:bg-indigo-700 text-right"
                      >
                        {m.right}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: TOURNAMENTS, TEAMS, BRACKETS & MATCH ARCHIVE */}
        {activeTab === 'tournaments' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white dark:bg-[#2A266A] border border-indigo-200/80 dark:border-white/10 rounded-2xl p-5 space-y-4 shadow-sm">
                <h2 className="font-bold text-lg text-indigo-950 dark:text-amber-300">البطولات والمسابقات الجماعية</h2>
                <div className="space-y-3">
                  {tournaments.map((t) => (
                    <div key={t.id} className="p-4 rounded-xl bg-indigo-50 dark:bg-[#1E1B4B] border border-indigo-200 dark:border-white/10 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-indigo-950 dark:text-white">{t.title}</div>
                          <div className="text-xs text-slate-600 dark:text-indigo-200 mt-0.5">
                            النمط: {t.mode === 'teams' ? 'فرق تلقائية' : 'مواجهات فردية'} · المشاركون: {t.participants?.length || 0}
                          </div>
                        </div>
                        <button
                          onClick={async () => {
                            if (!user) return onRequireAuth();
                            const res: any = await apiFetch(`/api/platform/games/tournaments/${t.id}/join`, { method: 'POST' });
                            if (res?.tournament && hasVerifiedFirebaseAuth()) {
                              syncTournamentToFirestore(res.tournament).catch(() => {});
                            }
                            setStatusMsg(`تم تسجيلك وتوزيعك تلقائياً في بطولة: ${t.title}`);
                            loadGamesData();
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold"
                        >
                          انضمام وتوزيع تلقائي
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        {(t.teams || []).map((tm: any, idx: number) => (
                          <div key={idx} className="p-2.5 rounded-lg bg-white dark:bg-[#2A266A] border border-indigo-200/60 dark:border-white/10">
                            <div className="font-bold text-teal-700 dark:text-teal-300">{tm.name} ({tm.members?.length || 0})</div>
                            <div className="text-slate-600 dark:text-indigo-200 mt-1">{tm.members?.join('، ') || 'بانتظار اللاعبين'}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white dark:bg-[#2A266A] border border-indigo-200/80 dark:border-white/10 rounded-2xl p-5 space-y-3 shadow-sm">
                <h3 className="font-bold text-sm text-indigo-950 dark:text-amber-300">إنشاء بطولة جديدة</h3>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newTournTitle}
                    onChange={(e) => setNewTournTitle(e.target.value)}
                    placeholder="عنوان البطولة..."
                    className="flex-1 px-3 py-2 rounded-xl bg-indigo-50 dark:bg-[#1E1B4B] border border-indigo-200 dark:border-white/10 text-xs"
                  />
                  <select
                    value={newTournMode}
                    onChange={(e) => setNewTournMode(e.target.value as any)}
                    className="px-3 py-2 rounded-xl bg-indigo-50 dark:bg-[#1E1B4B] border border-indigo-200 dark:border-white/10 text-xs"
                  >
                    <option value="teams">نظام الفرق</option>
                    <option value="1v1">فردي</option>
                  </select>
                  <button
                    onClick={async () => {
                      if (!user) return onRequireAuth();
                      if (!newTournTitle.trim()) return;
                      const res: any = await apiFetch('/api/platform/games/tournaments', {
                        method: 'POST',
                        body: JSON.stringify({ title: newTournTitle, mode: newTournMode }),
                      });
                      if (res?.tournament && hasVerifiedFirebaseAuth()) {
                        syncTournamentToFirestore(res.tournament).catch(() => {});
                      }
                      setNewTournTitle('');
                      loadGamesData();
                    }}
                    className="px-4 py-2 rounded-xl bg-teal-400 text-slate-950 text-xs font-bold"
                  >
                    إطلاق البطولة
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-[#2A266A] border border-indigo-200/80 dark:border-white/10 rounded-2xl p-5 space-y-3 shadow-sm">
              <h3 className="font-bold text-indigo-950 dark:text-amber-300">سجل المباريات وأرشيف النتائج</h3>
              {matches.length === 0 ? (
                <p className="text-xs text-slate-600 dark:text-indigo-200">العب أي مسابقة لتسجيل نتائجك في الأرشيف.</p>
              ) : (
                <div className="space-y-2 max-h-96 overflow-y-auto">
                  {matches.map((m) => (
                    <div key={m.id} className="p-3 rounded-xl bg-indigo-50 dark:bg-[#1E1B4B] text-xs flex items-center justify-between">
                      <div>
                        <div className="font-bold text-indigo-950 dark:text-white">{m.playerName} · {m.gameType}</div>
                        <div className="text-slate-500 dark:text-indigo-300">{m.createdAt.slice(0, 10)}</div>
                      </div>
                      <span className="font-mono-num text-amber-700 dark:text-amber-300 font-bold">+{m.scoreEarned}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: VIRTUAL REWARD SHOP & LEADERBOARD */}
        {activeTab === 'shop_board' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-white dark:bg-[#2A266A] border border-indigo-200/80 dark:border-white/10 rounded-2xl p-5 space-y-4 shadow-sm">
              <h2 className="font-bold text-lg text-indigo-950 dark:text-amber-300">متجر المكافآت الافتراضي</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                {rewardShop.map((rw) => {
                  const owned = (user?.ownedRewards || []).includes(rw.id);
                  return (
                    <div key={rw.id} className="p-4 rounded-xl bg-indigo-50 dark:bg-[#1E1B4B] border border-indigo-200 dark:border-white/10 flex flex-col justify-between gap-3">
                      <div>
                        <div className="font-bold text-indigo-950 dark:text-white">{rw.name}</div>
                        <div className="text-xs text-teal-700 dark:text-teal-300 mt-0.5 font-semibold">{rw.category} · {rw.cost} نقطة</div>
                        <p className="text-xs text-slate-600 dark:text-indigo-200 mt-2">{rw.description}</p>
                      </div>
                      <button
                        disabled={owned}
                        onClick={async () => {
                          if (!user) return onRequireAuth();
                          try {
                            const res = await apiFetch('/api/platform/games/shop/buy', {
                              method: 'POST',
                              body: JSON.stringify({ rewardId: rw.id }),
                            });
                            onUserStatsUpdate({ points: res.points, ownedRewards: res.ownedRewards, badges: res.badges });
                            setStatusMsg(`مبروك! حصلت على: ${rw.name}`);
                          } catch (err: any) {
                            setStatusMsg(err.message);
                          }
                        }}
                        className={`py-2 rounded-lg text-xs font-bold ${
                          owned ? 'bg-teal-600 text-white' : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                        }`}
                      >
                        {owned ? 'مملوكة' : 'استبدال النقاط'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-6 bg-white dark:bg-[#2A266A] border border-indigo-200/80 dark:border-white/10 rounded-2xl p-5 space-y-4 shadow-sm">
              <h2 className="font-bold text-lg text-indigo-950 dark:text-amber-300">لوحة المتصدرين</h2>
              <div className="space-y-2">
                {leaderboard.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-indigo-300/80 py-4 text-center">لا توجد نتائج متصدرين مسجلة بعد.</p>
                ) : (
                  leaderboard.map((u, idx) => (
                    <div key={u.uid} className="p-3 rounded-xl bg-indigo-50 dark:bg-[#1E1B4B] flex items-center justify-between text-sm">
                      <div className="flex items-center gap-3">
                        <span className="w-7 h-7 rounded-lg bg-amber-400 text-slate-950 font-mono-num font-bold flex items-center justify-center text-xs">
                          {idx + 1}
                        </span>
                        <div>
                          <div dir="auto" className="font-bold bidi-safe text-indigo-950 dark:text-white">{u.displayName}</div>
                          <div className="text-xs text-slate-500 dark:text-indigo-300 font-mono-num">{u.aiId} · مستوى {u.level}</div>
                        </div>
                      </div>
                      <span className="font-mono-num font-bold text-amber-700 dark:text-amber-300">{u.points} نقطة</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
