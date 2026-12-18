import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Brain,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Compass,
  Crown,
  Flame,
  Gamepad2,
  Gift,
  Heart,
  HelpCircle,
  Lock,
  Play,
  Puzzle,
  RefreshCw,
  Shield,
  Sparkles,
  Star,
  Target,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  fetchTournamentsFromFirestore,
  hasVerifiedFirebaseAuth,
  syncTournamentToFirestore,
} from '../lib/firestoreSync';
import type { UserProfile } from '../types';

interface GamesSectionProps {
  user: UserProfile | null;
  onRequireAuth: () => void;
  onUserStatsUpdate: (patch: Partial<UserProfile>) => void;
}

type GamesTab = 'campaign' | 'arena' | 'puzzles' | 'tournaments' | 'shop_board';

const PROGRESS_STORAGE_KEY = 'manara_games_progress_v2';

interface LocalGameProgress {
  xp: number;
  wins: number;
  streak: number;
  bestStreak: number;
  stageStars: Record<number, number>;
  mathBest: number;
  mazeUnlocked: number;
  soundEnabled: boolean;
}

const DEFAULT_PROGRESS: LocalGameProgress = {
  xp: 0,
  wins: 0,
  streak: 0,
  bestStreak: 0,
  stageStars: {},
  mathBest: 0,
  mazeUnlocked: 1,
  soundEnabled: true,
};

function loadLocalProgress(): LocalGameProgress {
  try {
    const raw = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return DEFAULT_PROGRESS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PROGRESS,
      ...parsed,
      stageStars: parsed?.stageStars && typeof parsed.stageStars === 'object' ? parsed.stageStars : {},
    };
  } catch {
    return DEFAULT_PROGRESS;
  }
}

function saveLocalProgress(p: LocalGameProgress) {
  try {
    localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(p));
  } catch {
    // ignore storage errors
  }
}

function getRankTitle(level: number): string {
  if (level >= 15) return 'أسطورة المنارة';
  if (level >= 11) return 'حكيم المنارة';
  if (level >= 8) return 'نجم الباكالوريا';
  if (level >= 5) return 'فارس الذكاء';
  if (level >= 3) return 'متحدي المعرفة';
  return 'مستكشف جديد';
}

function playTone(freq: number, durationMs = 140, enabled = true, type: OscillatorType = 'sine') {
  if (!enabled) return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.075, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
    window.setTimeout(() => ctx.close().catch(() => {}), durationMs + 120);
  } catch {
    // ignore audio block
  }
}

interface QuizQuestion {
  id: string;
  category: string;
  difficulty: 1 | 2 | 3;
  mode: 'mcq' | 'tf' | 'owner' | 'ayah' | 'image' | 'sound' | 'spot_error';
  prompt: string;
  visualHint?: 'hexagon' | 'triangle' | 'circle';
  choices: string[];
  answer: string;
}

const QUIZ_BANK: QuizQuestion[] = [
  // Level 1 — Easy Foundations
  { id: 'q1', category: 'القرآن الكريم', difficulty: 1, mode: 'ayah', prompt: 'أكمل الآية: ﴿وَقُل رَّبِّ زِدْنِي ______﴾', choices: ['عِلْمًا', 'رِزْقًا', 'هُدًى', 'صَبْرًا'], answer: 'عِلْمًا' },
  { id: 'q2', category: 'الرياضيات', difficulty: 1, mode: 'mcq', prompt: 'ما ناتج: 12 × 15 + 20 = ؟', choices: ['200', '180', '220', '160'], answer: '200' },
  { id: 'q3', category: 'العلوم', difficulty: 1, mode: 'tf', prompt: 'صح أم خطأ: سرعة الصوت في الهواء أكبر من سرعة الضوء.', choices: ['خطأ', 'صح'], answer: 'خطأ' },
  { id: 'q4', category: 'الجغرافيا', difficulty: 1, mode: 'mcq', prompt: 'ما أطول نهر في العالم؟', choices: ['نهر النيل', 'نهر الأمازون', 'نهر الفرات', 'نهر الدانوب'], answer: 'نهر النيل' },
  { id: 'q5', category: 'اللغة الإنجليزية', difficulty: 1, mode: 'mcq', prompt: 'ما معنى كلمة "Resilience" بالعربية؟', choices: ['المرونة والقدرة على الصمود', 'التسرع', 'الجمود', 'الغموض'], answer: 'المرونة والقدرة على الصمود' },
  { id: 'q6', category: 'التاريخ', difficulty: 1, mode: 'mcq', prompt: 'في أي عام هجري فُتحت مكة المكرمة؟', choices: ['8 هـ', '6 هـ', '10 هـ', '5 هـ'], answer: '8 هـ' },
  { id: 'q7', category: 'القرآن الكريم', difficulty: 1, mode: 'mcq', prompt: 'كم عدد سور القرآن الكريم؟', choices: ['114 سورة', '110 سورة', '120 سورة', '112 سورة'], answer: '114 سورة' },
  { id: 'q8', category: 'العلوم', difficulty: 1, mode: 'mcq', prompt: 'ما الرمز الكيميائي لعنصر الذهب؟', choices: ['Au', 'Ag', 'Fe', 'Cu'], answer: 'Au' },
  { id: 'q9', category: 'اللغة العربية', difficulty: 1, mode: 'spot_error', prompt: 'اكتشف الكلمة الخاطئة إملائياً: «قرأ الطالبُ الدرسَ باجتهاداً كبيرٍ»', choices: ['باجتهاداً', 'قرأ', 'الطالبُ', 'كبيرٍ'], answer: 'باجتهاداً' },
  { id: 'q10', category: 'تحدي الصوت', difficulty: 1, mode: 'sound', prompt: 'استمع للنغمتين وحدد أيهما أعلى تردداً (الثانية 660Hz مقابل الأولى 330Hz):', choices: ['النغمة الثانية أعلى', 'النغمة الأولى أعلى', 'متساويتان', 'لا فرق'], answer: 'النغمة الثانية أعلى' },

  // Level 2 — Intermediate Challenge
  { id: 'q11', category: 'من صاحب المعلومة؟', difficulty: 2, mode: 'owner', prompt: 'من العالم المسلم مؤسس علم الجبر ومؤلف كتاب «الجبر والمقابلة»؟', choices: ['الخوارزمي', 'ابن الهيثم', 'ابن سينا', 'البيروني'], answer: 'الخوارزمي' },
  { id: 'q12', category: 'الذكاء', difficulty: 2, mode: 'mcq', prompt: 'إذا كان 3 عمال يبنون جداراً في 6 ساعات، فكم ساعة يحتاج 6 عمال؟', choices: ['3 ساعات', '12 ساعة', '6 ساعات', '4 ساعات'], answer: '3 ساعات' },
  { id: 'q13', category: 'تحدي الصورة', difficulty: 2, mode: 'image', prompt: 'مضلع منتظم له 6 أضلاع متساوية، ما مجموع زواياه الداخلية؟', visualHint: 'hexagon', choices: ['720 درجة', '540 درجة', '360 درجة', '900 درجة'], answer: '720 درجة' },
  { id: 'q14', category: 'الرياضيات', difficulty: 2, mode: 'mcq', prompt: 'ما قيمة مشتقة الدالة f(x) = 3x² + 5x عند x = 2؟', choices: ['17', '12', '22', '15'], answer: '17' },
  { id: 'q15', category: 'العلوم', difficulty: 2, mode: 'mcq', prompt: 'ما الوحدة الدولية لقياس شدة التيار الكهربائي؟', choices: ['الأمبير (A)', 'الفولت (V)', 'الأوم (Ω)', 'الواط (W)'], answer: 'الأمبير (A)' },
  { id: 'q16', category: 'القرآن الكريم', difficulty: 2, mode: 'ayah', prompt: 'أكمل الآية: ﴿إِنَّ مَعَ الْعُسْرِ ______﴾', choices: ['يُسْرًا', 'فَرَجًا', 'صَبْرًا', 'نَصْرًا'], answer: 'يُسْرًا' },
  { id: 'q17', category: 'اللغة العربية', difficulty: 2, mode: 'mcq', prompt: 'ما جمع كلمة «عالم»؟', choices: ['علماء', 'علوم', 'معالم', 'أعلام'], answer: 'علماء' },
  { id: 'q18', category: 'اللغة الإنجليزية', difficulty: 2, mode: 'mcq', prompt: 'Choose the correct synonym of "Persevere":', choices: ['Persist', 'Quit', 'Delay', 'Ignore'], answer: 'Persist' },
  { id: 'q19', category: 'من صاحب المعلومة؟', difficulty: 2, mode: 'owner', prompt: 'من العالم المسلم الذي وضع أسس علم البصريات ومؤلف كتاب «المناظر»؟', choices: ['ابن الهيثم', 'الرازي', 'جابر بن حيان', 'الإدريسي'], answer: 'ابن الهيثم' },
  { id: 'q20', category: 'تحدي الصورة', difficulty: 2, mode: 'image', prompt: 'مثلث متساوي الأضلاع، ما قياس كل زاوية داخلية فيه؟', visualHint: 'triangle', choices: ['60 درجة', '45 درجة', '90 درجة', '120 درجة'], answer: '60 درجة' },

  // Level 3 — Advanced Baccalaureate Masters
  { id: 'q21', category: 'الرياضيات', difficulty: 3, mode: 'mcq', prompt: 'ما قيمة النهاية lim(x→0) [sin(x) / x] ؟', choices: ['1', '0', '∞', 'غير معرفة'], answer: '1' },
  { id: 'q22', category: 'العلوم', difficulty: 3, mode: 'mcq', prompt: 'ما قانون أوم الذي يربط بين التوتر (U) والمقاومة (R) والتيار (I)؟', choices: ['U = R × I', 'U = R / I', 'I = U × R', 'R = U × I'], answer: 'U = R × I' },
  { id: 'q23', category: 'الرياضيات', difficulty: 3, mode: 'mcq', prompt: 'ما قيمة ln(e³) ؟', choices: ['3', 'e', '1', '0'], answer: '3' },
  { id: 'q24', category: 'الذكاء', difficulty: 3, mode: 'mcq', prompt: 'متتالية: 1، 1، 2، 3، 5، 8، 13، ما الرقم التالي؟', choices: ['21', '19', '20', '24'], answer: '21' },
  { id: 'q25', category: 'العلوم', difficulty: 3, mode: 'mcq', prompt: 'في التفاعل الكيميائي الطارد للحرارة، إشارة ΔH تكون:', choices: ['سالبة (-)', 'موجبة (+)', 'صفراً دائماً', 'متغيرة'], answer: 'سالبة (-)' },
  { id: 'q26', category: 'التاريخ', difficulty: 3, mode: 'mcq', prompt: 'أي معركة تُعد نقطة التحول الأولى في تاريخ صدر الإسلام عام 2 هـ؟', choices: ['غزوة بدر الكبرى', 'غزوة أحد', 'فتح مكة', 'غزوة الخندق'], answer: 'غزوة بدر الكبرى' },
  { id: 'q27', category: 'اللغة الإنجليزية', difficulty: 3, mode: 'mcq', prompt: 'If she ______ harder, she would pass the national exam.', choices: ['studied', 'studies', 'will study', 'studying'], answer: 'studied' },
  { id: 'q28', category: 'الذكاء', difficulty: 3, mode: 'mcq', prompt: 'كم عدد المربعات في شبكة 2×2 (باحتساب المربع الكبير)؟', choices: ['5 مربعات', '4 مربعات', '6 مربعات', '3 مربعات'], answer: '5 مربعات' },
  { id: 'q29', category: 'القرآن الكريم', difficulty: 3, mode: 'mcq', prompt: 'ما السورة التي تسمى «عروس القرآن»؟', choices: ['سورة الرحمن', 'سورة يس', 'سورة الملك', 'سورة الكهف'], answer: 'سورة الرحمن' },
  { id: 'q30', category: 'العلوم', difficulty: 3, mode: 'tf', prompt: 'صح أم خطأ: تزداد سرعة التفاعل الكيميائي عادةً بزيادة درجة الحرارة.', choices: ['صح', 'خطأ'], answer: 'صح' },
];

interface CampaignStage {
  id: number;
  title: string;
  subtitle: string;
  difficulty: 1 | 2 | 3;
  questionCount: number;
  timePerQuestion: number;
  xpReward: number;
  accent: string;
}

const CAMPAIGN_STAGES: CampaignStage[] = [
  { id: 1, title: 'المستوى 1 · بداية الرحلة', subtitle: 'أساسيات معرفية سريعة ومتنوعة', difficulty: 1, questionCount: 5, timePerQuestion: 20, xpReward: 80, accent: 'from-emerald-500 to-teal-600' },
  { id: 2, title: 'المستوى 2 · بوابة العلوم', subtitle: 'تحديات الرياضيات والعلوم واللغة', difficulty: 1, questionCount: 6, timePerQuestion: 18, xpReward: 110, accent: 'from-sky-500 to-blue-600' },
  { id: 3, title: 'المستوى 3 · ساحة الذكاء', subtitle: 'ألغاز منطقية وتحدي الصورة والصوت', difficulty: 2, questionCount: 6, timePerQuestion: 15, xpReward: 140, accent: 'from-blue-600 to-indigo-600' },
  { id: 4, title: 'المستوى 4 · اختبار التركيز', subtitle: 'أسئلة متوسطة بإيقاع أسرع', difficulty: 2, questionCount: 7, timePerQuestion: 13, xpReward: 180, accent: 'from-indigo-500 to-violet-600' },
  { id: 5, title: 'المستوى 5 · تحدي الباكالوريا', subtitle: 'مسائل متقدمة في الفيزياء والرياضيات', difficulty: 3, questionCount: 7, timePerQuestion: 12, xpReward: 220, accent: 'from-amber-500 to-orange-600' },
  { id: 6, title: 'المستوى 6 · قمة الأبطال', subtitle: 'الاختبار الأسطوري الشامل للنخبة', difficulty: 3, questionCount: 8, timePerQuestion: 10, xpReward: 300, accent: 'from-rose-500 to-amber-500' },
];

const MEMORY_DECKS = [
  { level: 1, label: 'سهل (4×2)', pairs: 4, symbols: ['أ', 'ب', 'ت', 'ج'], xp: 35 },
  { level: 2, label: 'متوسط (4×3)', pairs: 6, symbols: ['أ', 'ب', 'ت', 'ج', 'ح', 'د'], xp: 55 },
  { level: 3, label: 'متقدم (4×4)', pairs: 8, symbols: ['أ', 'ب', 'ت', 'ج', 'ح', 'د', 'ر', 'س'], xp: 85 },
];

// 0=path, 1=wall, 2=goal, 3=bonus star
const MAZE_LEVELS: Array<{ level: number; name: string; grid: number[][]; xp: number }> = [
  {
    level: 1,
    name: 'متاهة البداية (5×5)',
    xp: 35,
    grid: [
      [0, 0, 1, 0, 3],
      [1, 0, 1, 0, 1],
      [0, 0, 0, 0, 0],
      [0, 1, 1, 1, 0],
      [0, 3, 0, 1, 2],
    ],
  },
  {
    level: 2,
    name: 'ممر المعرفة (6×6)',
    xp: 55,
    grid: [
      [0, 0, 0, 1, 0, 3],
      [1, 1, 0, 1, 0, 1],
      [3, 0, 0, 0, 0, 0],
      [0, 1, 1, 1, 1, 0],
      [0, 0, 3, 0, 1, 0],
      [1, 1, 0, 0, 0, 2],
    ],
  },
  {
    level: 3,
    name: 'برج الذكاء (7×7)',
    xp: 85,
    grid: [
      [0, 0, 1, 0, 0, 0, 3],
      [1, 0, 1, 0, 1, 1, 0],
      [0, 0, 0, 0, 3, 0, 0],
      [0, 1, 1, 1, 1, 0, 1],
      [0, 3, 0, 0, 0, 0, 0],
      [1, 1, 0, 1, 1, 1, 0],
      [0, 0, 0, 3, 0, 0, 2],
    ],
  },
];

const WORD_PUZZLES = [
  { scrambled: 'م - ل - ع - ال', answers: ['العلم', 'المعلم'], hint: 'أساس تقدم الأمم، يبدأ بـ «ال»' },
  { scrambled: 'ة - ر - ا - ن - م - ال', answers: ['المنارة'], hint: 'اسم منصتنا التعليمية' },
  { scrambled: 'ح - ا - ج - ن - ال', answers: ['النجاح'], hint: 'ثمرة الاجتهاد والمثابرة' },
  { scrambled: 'ي - ر - ا - ك - ب - ال - و - ا - ا', answers: ['الباكالوريا'], hint: 'الشهادة التي نستعد لها' },
];

const NUMBER_PUZZLES = [
  { seq: '2، 6، 12، 20، 30، ______', answer: 42, hint: 'الفارق يزيد بمقدار 2 كل مرة (+4، +6، +8، +10، +12)' },
  { seq: '3، 6، 12، 24، 48، ______', answer: 96, hint: 'كل رقم ضعف الرقم السابق' },
  { seq: '1، 4، 9، 16، 25، ______', answer: 36, hint: 'مربعات الأعداد الصحيحة المتتالية' },
  { seq: '1، 1، 2، 3، 5، 8، ______', answer: 13, hint: 'متتالية فيبوناتشي (مجموع آخر رقمين)' },
];

function generateMathProblem(level: number) {
  const max = level === 1 ? 12 : level === 2 ? 25 : 40;
  const a = 2 + Math.floor(Math.random() * max);
  const b = 2 + Math.floor(Math.random() * Math.min(max, 15));
  const ops = level === 1 ? ['+', '-'] : level === 2 ? ['+', '-', '×'] : ['×', '+', '-'];
  const op = ops[Math.floor(Math.random() * ops.length)];
  const answer = op === '+' ? a + b : op === '-' ? Math.max(a, b) - Math.min(a, b) : a * b;
  const text =
    op === '-' ? `${Math.max(a, b)} − ${Math.min(a, b)} = ؟` : `${a} ${op} ${b} = ؟`;
  const choices = new Set<number>([answer]);
  while (choices.size < 4) {
    const offset = (Math.floor(Math.random() * 11) - 5) * (op === '×' ? 2 : 1);
    const candidate = answer + (offset === 0 ? 3 : offset);
    if (candidate >= 0) choices.add(candidate);
  }
  return {
    text,
    answer,
    choices: Array.from(choices).sort(() => Math.random() - 0.5),
  };
}

export default function GamesSection({ user, onRequireAuth, onUserStatsUpdate }: GamesSectionProps) {
  const [activeTab, setActiveTab] = useState<GamesTab>('campaign');
  const [progress, setProgress] = useState<LocalGameProgress>(() => loadLocalProgress());
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [tournaments, setTournaments] = useState<any[]>([]);
  const [matches, setMatches] = useState<any[]>([]);
  const [rewardShop, setRewardShop] = useState<any[]>([]);
  const [statusMsg, setStatusMsg] = useState('');

  // Shared active quiz / campaign engine
  const [activeStage, setActiveStage] = useState<CampaignStage | null>(null);
  const [selectedCategory, setSelectedCategory] = useState('الكل');
  const [blitzMode, setBlitzMode] = useState(false);
  const [quizState, setQuizState] = useState<'MENU' | 'PLAYING' | 'SUMMARY'>('MENU');
  const [runQuestions, setRunQuestions] = useState<QuizQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizScore, setQuizScore] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [hearts, setHearts] = useState(3);
  const [combo, setCombo] = useState(0);
  const [timeLeft, setTimeLeft] = useState(15);
  const [hiddenChoices, setHiddenChoices] = useState<string[]>([]);
  const [fiftyUsed, setFiftyUsed] = useState(false);
  const [quizFeedback, setQuizFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const timerRef = useRef<number | null>(null);

  // Memory Game with 3 difficulty levels
  const [memLevelIdx, setMemLevelIdx] = useState(0);
  const [memoryCards, setMemoryCards] = useState<Array<{ id: number; sym: string; flipped: boolean; matched: boolean }>>([]);
  const [flippedIndices, setFlippedIndices] = useState<number[]>([]);
  const [memoryMoves, setMemoryMoves] = useState(0);
  const [memoryWon, setMemoryWon] = useState(false);

  // Multi-Level Maze with Stars & Keyboard controls
  const [mazeIdx, setMazeIdx] = useState(0);
  const [mazePlayer, setMazePlayer] = useState({ r: 0, c: 0 });
  const [collectedStars, setCollectedStars] = useState<string[]>([]);
  const [mazeSteps, setMazeSteps] = useState(0);
  const [mazeCleared, setMazeCleared] = useState(false);

  // Speed Math Sprint Game
  const [mathLevel, setMathLevel] = useState<1 | 2 | 3>(1);
  const [mathActive, setMathActive] = useState(false);
  const [mathTime, setMathTime] = useState(30);
  const [mathScore, setMathScore] = useState(0);
  const [mathCombo, setMathCombo] = useState(0);
  const [mathProblem, setMathProblem] = useState(() => generateMathProblem(1));

  // Word & Number multi-round puzzles
  const [wordIdx, setWordIdx] = useState(0);
  const [wordGuess, setWordGuess] = useState('');
  const [wordFeedback, setWordFeedback] = useState('');
  const [numIdx, setNumIdx] = useState(0);
  const [numGuess, setNumGuess] = useState('');
  const [numFeedback, setNumFeedback] = useState('');

  // Timeline & Matching
  const [timelineOrder, setTimelineOrder] = useState<string[]>([]);
  const [timelineFeedback, setTimelineFeedback] = useState('');
  const [matchLeft, setMatchLeft] = useState<string | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<string[]>([]);

  // Tournaments & friend challenge
  const [newTournTitle, setNewTournTitle] = useState('');
  const [newTournMode, setNewTournMode] = useState<'1v1' | 'teams'>('teams');
  const [friendChallengeCode, setFriendChallengeCode] = useState('');

  const gameLevel = Math.max(1, Math.floor(progress.xp / 200) + 1);
  const xpInCurrentLevel = progress.xp % 200;
  const xpPct = Math.round((xpInCurrentLevel / 200) * 100);
  const rankTitle = getRankTitle(gameLevel);
  const totalStarsEarned = Object.values(progress.stageStars).reduce((a, b) => a + b, 0);

  const updateProgress = (updater: (prev: LocalGameProgress) => LocalGameProgress) => {
    setProgress((prev) => {
      const next = updater(prev);
      saveLocalProgress(next);
      return next;
    });
  };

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

  const initMemoryGame = (levelIndex = memLevelIdx) => {
    const cfg = MEMORY_DECKS[levelIndex] || MEMORY_DECKS[0];
    const deck = [...cfg.symbols, ...cfg.symbols]
      .sort(() => Math.random() - 0.5)
      .map((sym, idx) => ({ id: idx, sym, flipped: false, matched: false }));
    setMemoryCards(deck);
    setFlippedIndices([]);
    setMemoryMoves(0);
    setMemoryWon(false);
  };

  const resetMaze = (index = mazeIdx) => {
    setMazeIdx(index);
    setMazePlayer({ r: 0, c: 0 });
    setCollectedStars([]);
    setMazeSteps(0);
    setMazeCleared(false);
  };

  useEffect(() => {
    loadGamesData();
    initMemoryGame(0);
  }, [user?.uid]);

  const recordScoreToServer = async (gameType: string, scoreEarned: number, won: boolean) => {
    updateProgress((prev) => ({
      ...prev,
      xp: prev.xp + scoreEarned,
      wins: prev.wins + (won ? 1 : 0),
    }));
    if (!user) return;
    try {
      const res = await apiFetch('/api/platform/games/score', {
        method: 'POST',
        body: JSON.stringify({ gameType, scoreEarned, won }),
      });
      onUserStatsUpdate({ points: res.points, level: res.level, badges: res.badges });
      loadGamesData();
    } catch {
      // keep local progress even if offline
    }
  };

  const startStageRun = (stage: CampaignStage) => {
    const matching = QUIZ_BANK.filter((q) => q.difficulty <= stage.difficulty);
    const pool = [...matching].sort(() => Math.random() - 0.5);
    const selected = pool.slice(0, Math.min(stage.questionCount, pool.length));
    setActiveStage(stage);
    setRunQuestions(selected);
    setQuizIndex(0);
    setQuizScore(0);
    setCorrectCount(0);
    setHearts(3);
    setCombo(0);
    setFiftyUsed(false);
    setHiddenChoices([]);
    setQuizFeedback(null);
    setTimeLeft(stage.timePerQuestion);
    setQuizState('PLAYING');
    setActiveTab('arena');
  };

  const startFreeArenaRun = () => {
    const pool =
      selectedCategory === 'الكل'
        ? QUIZ_BANK
        : QUIZ_BANK.filter((q) => q.category === selectedCategory);
    const selected = [...(pool.length ? pool : QUIZ_BANK)].sort(() => Math.random() - 0.5).slice(0, 8);
    setActiveStage(null);
    setRunQuestions(selected);
    setQuizIndex(0);
    setQuizScore(0);
    setCorrectCount(0);
    setHearts(3);
    setCombo(0);
    setFiftyUsed(false);
    setHiddenChoices([]);
    setQuizFeedback(null);
    setTimeLeft(blitzMode ? 10 : 25);
    setQuizState('PLAYING');
  };

  const finishQuizRun = (finalScore: number, finalCorrect: number, totalQ: number, stage: CampaignStage | null) => {
    setQuizState('SUMMARY');
    const ratio = totalQ > 0 ? finalCorrect / totalQ : 0;
    const stars = ratio >= 0.85 ? 3 : ratio >= 0.6 ? 2 : ratio >= 0.35 ? 1 : 0;
    const won = stars >= 1;
    if (stage && stars > 0) {
      updateProgress((prev) => ({
        ...prev,
        stageStars: {
          ...prev.stageStars,
          [stage.id]: Math.max(prev.stageStars[stage.id] || 0, stars),
        },
      }));
    }
    const rewardXp = stage && stars > 0 ? Math.round(stage.xpReward * (0.5 + stars * 0.2)) : finalScore;
    recordScoreToServer(stage ? stage.title : selectedCategory, Math.max(10, rewardXp), won);
    playTone(won ? 880 : 260, 260, progress.soundEnabled, won ? 'triangle' : 'sine');
  };

  const handleQuizAnswer = (choice: string) => {
    if (quizFeedback) return;
    const current = runQuestions[quizIndex];
    if (!current) return;
    const isCorrect = choice === current.answer;
    const nextCombo = isCorrect ? combo + 1 : 0;
    const multiplier = nextCombo >= 3 ? 2 : 1;
    const basePts = blitzMode || activeStage ? 20 : 12;
    const earned = isCorrect ? basePts * multiplier : 0;
    const nextScore = quizScore + earned;
    const nextCorrect = correctCount + (isCorrect ? 1 : 0);
    const nextHearts = isCorrect ? hearts : Math.max(0, hearts - 1);

    if (isCorrect) {
      playTone(660 + Math.min(200, nextCombo * 30), 120, progress.soundEnabled);
      setQuizScore(nextScore);
      setCorrectCount(nextCorrect);
      setCombo(nextCombo);
      updateProgress((p) => ({
        ...p,
        streak: p.streak + 1,
        bestStreak: Math.max(p.bestStreak, p.streak + 1),
      }));
      setQuizFeedback({
        text: multiplier > 1 ? `ممتاز! سلسلة انتصارات ×${multiplier} (+${earned})` : `إجابة صحيحة! (+${earned})`,
        ok: true,
      });
    } else {
      playTone(210, 180, progress.soundEnabled, 'sawtooth');
      setCombo(0);
      setHearts(nextHearts);
      updateProgress((p) => ({ ...p, streak: 0 }));
      setQuizFeedback({
        text: choice === '__TIMEOUT__' ? `انتهى الوقت! الصواب: ${current.answer}` : `الصواب: ${current.answer}`,
        ok: false,
      });
    }

    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setQuizFeedback(null);
      setHiddenChoices([]);
      const nextTime = activeStage ? activeStage.timePerQuestion : blitzMode ? 10 : 25;
      setTimeLeft(nextTime);
      if (nextHearts <= 0 && activeStage) {
        finishQuizRun(nextScore, nextCorrect, runQuestions.length, activeStage);
      } else if (quizIndex + 1 < runQuestions.length) {
        setQuizIndex((i) => i + 1);
      } else {
        finishQuizRun(nextScore, nextCorrect, runQuestions.length, activeStage);
      }
    }, 700);
  };

  // Quiz countdown timer
  useEffect(() => {
    if (quizState !== 'PLAYING' || quizFeedback) return;
    if (!activeStage && !blitzMode) return;
    const id = window.setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          handleQuizAnswer('__TIMEOUT__');
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [quizState, activeStage, blitzMode, quizIndex, quizFeedback]);

  // Math Sprint timer
  useEffect(() => {
    if (!mathActive) return;
    const id = window.setInterval(() => {
      setMathTime((t) => {
        if (t <= 1) {
          setMathActive(false);
          if (mathScore > progress.mathBest) {
            updateProgress((p) => ({ ...p, mathBest: mathScore }));
          }
          if (mathScore > 0) recordScoreToServer('سباق الحساب السريع', mathScore, mathScore >= 30);
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [mathActive, mathScore]);

  // Maze keyboard arrow support
  useEffect(() => {
    if (activeTab !== 'puzzles') return;
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
        e.preventDefault();
        if (e.key === 'ArrowUp') moveMaze(-1, 0);
        if (e.key === 'ArrowDown') moveMaze(1, 0);
        if (e.key === 'ArrowRight') moveMaze(0, -1); // RTL grid visually reversed
        if (e.key === 'ArrowLeft') moveMaze(0, 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab, mazePlayer, mazeCleared, mazeIdx, collectedStars]);

  const flipMemoryCard = (idx: number) => {
    if (flippedIndices.length >= 2 || memoryWon) return;
    const card = memoryCards[idx];
    if (!card || card.flipped || card.matched) return;
    playTone(460, 70, progress.soundEnabled);
    const nextCards = memoryCards.map((c, i) => (i === idx ? { ...c, flipped: true } : c));
    const nextFlipped = [...flippedIndices, idx];
    setMemoryCards(nextCards);
    setFlippedIndices(nextFlipped);

    if (nextFlipped.length === 2) {
      setMemoryMoves((m) => m + 1);
      const [a, b] = nextFlipped;
      if (nextCards[a].sym === nextCards[b].sym) {
        playTone(740, 140, progress.soundEnabled);
        window.setTimeout(() => {
          setMemoryCards((prev) => {
            const updated = prev.map((c, i) => (i === a || i === b ? { ...c, matched: true } : c));
            if (updated.every((c) => c.matched)) {
              setMemoryWon(true);
              const cfg = MEMORY_DECKS[memLevelIdx] || MEMORY_DECKS[0];
              recordScoreToServer(`لعبة الذاكرة (${cfg.label})`, cfg.xp, true);
            }
            return updated;
          });
          setFlippedIndices([]);
        }, 320);
      } else {
        window.setTimeout(() => {
          setMemoryCards((prev) => prev.map((c, i) => (i === a || i === b ? { ...c, flipped: false } : c)));
          setFlippedIndices([]);
        }, 620);
      }
    }
  };

  const currentMaze = MAZE_LEVELS[mazeIdx] || MAZE_LEVELS[0];

  const moveMaze = (dr: number, dc: number) => {
    if (mazeCleared) return;
    const grid = currentMaze.grid;
    const nr = mazePlayer.r + dr;
    const nc = mazePlayer.c + dc;
    if (nr < 0 || nr >= grid.length || nc < 0 || nc >= grid[0].length) return;
    if (grid[nr][nc] === 1) {
      playTone(170, 90, progress.soundEnabled);
      return;
    }
    playTone(510, 65, progress.soundEnabled);
    setMazePlayer({ r: nr, c: nc });
    setMazeSteps((s) => s + 1);
    const key = `${nr}-${nc}`;
    let nextStars = collectedStars;
    if (grid[nr][nc] === 3 && !collectedStars.includes(key)) {
      nextStars = [...collectedStars, key];
      setCollectedStars(nextStars);
      playTone(840, 120, progress.soundEnabled);
    }
    if (grid[nr][nc] === 2) {
      setMazeCleared(true);
      playTone(940, 260, progress.soundEnabled, 'triangle');
      const bonus = nextStars.length * 10;
      updateProgress((p) => ({ ...p, mazeUnlocked: Math.max(p.mazeUnlocked, Math.min(MAZE_LEVELS.length, currentMaze.level + 1)) }));
      recordScoreToServer(currentMaze.name, currentMaze.xp + bonus, true);
    }
  };

  const useFiftyFifty = () => {
    if (fiftyUsed || quizFeedback) return;
    const current = runQuestions[quizIndex];
    if (!current || current.choices.length <= 2) return;
    const wrong = current.choices.filter((c) => c !== current.answer).sort(() => Math.random() - 0.5);
    setHiddenChoices(wrong.slice(0, Math.max(1, current.choices.length - 2)));
    setFiftyUsed(true);
    playTone(580, 100, progress.soundEnabled);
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

  const categories = useMemo(
    () => ['الكل', 'القرآن الكريم', 'الرياضيات', 'العلوم', 'اللغة العربية', 'اللغة الإنجليزية', 'التاريخ', 'الجغرافيا', 'الذكاء', 'من صاحب المعلومة؟', 'تحدي الصورة', 'تحدي الصوت'],
    []
  );

  return (
    <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#060E1E] text-[#0B1F3A] dark:text-slate-100 pb-14 transition-colors">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* Hero Level & XP Command Banner */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-[#08152B] via-[#0F2C63] to-[#1D4ED8] text-white p-6 sm:p-7 shadow-lg shadow-blue-950/15">
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-semibold text-sky-200">
                <Gamepad2 className="h-4 w-4" />
                <span>ساحة الألعاب التعليمية</span>
                <span aria-hidden="true">·</span>
                <span>نظام المستويات والتحديات</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight [text-wrap:balance]">
                نافس، ارتقِ بمستواك، واجمع النجوم
              </h1>
              <p className="text-xs sm:text-sm text-sky-100/85 leading-relaxed">
                6 مستويات تصاعدية، سباق الحساب السريع، متاهات متعددة المراحل، وتحديات الذاكرة والمنطق مع حفظ تقدمك تلقائياً.
              </p>

              {/* Level XP Progress Bar */}
              <div className="pt-2 max-w-md space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-amber-300">المستوى {gameLevel} · {rankTitle}</span>
                  <span className="tabular-nums text-sky-100">{xpInCurrentLevel} / 200 XP</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-amber-300 via-sky-300 to-[#60A5FA] transition-all duration-300"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-3 text-center min-w-[92px]">
                <div className="text-xl font-extrabold tabular-nums text-amber-300">{totalStarsEarned}/18</div>
                <div className="text-[11px] text-sky-100/85 flex items-center justify-center gap-1 mt-0.5">
                  <Star className="h-3 w-3 fill-amber-300 text-amber-300" />
                  النجوم
                </div>
              </div>
              <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-3 text-center min-w-[92px]">
                <div className="text-xl font-extrabold tabular-nums">{progress.bestStreak}</div>
                <div className="text-[11px] text-sky-100/85 flex items-center justify-center gap-1 mt-0.5">
                  <Flame className="h-3 w-3 text-orange-300" />
                  أطول سلسلة
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const code = `CHL-${Math.floor(1000 + Math.random() * 9000)}`;
                    setFriendChallengeCode(code);
                    navigator.clipboard?.writeText(`انضم لتحدي المنارة برمز: ${code}`).catch(() => {});
                  }}
                  className="rounded-xl bg-white text-[#0B1F3A] hover:bg-sky-50 px-4 py-2 text-xs font-extrabold whitespace-nowrap transition"
                >
                  تحدي صديق
                </button>
                <button
                  type="button"
                  onClick={() => updateProgress((p) => ({ ...p, soundEnabled: !p.soundEnabled }))}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/12 hover:bg-white/20 px-3 py-1.5 text-[11px] font-semibold text-white transition"
                >
                  {progress.soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  <span>{progress.soundEnabled ? 'الصوت مفعّل' : 'الصوت مكتوم'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Clean Segmented Tabs Bar */}
        <div className="flex items-center gap-1 overflow-x-auto rounded-2xl bg-white dark:bg-[#0D1B34] border border-slate-200/80 dark:border-slate-800 p-1.5">
          {[
            { id: 'campaign', label: 'المستويات والتحديات', icon: Compass },
            { id: 'arena', label: 'المسابقات الحرة', icon: Zap },
            { id: 'puzzles', label: 'الألغاز والمهارات', icon: Puzzle },
            { id: 'tournaments', label: 'البطولات والمباريات', icon: Trophy },
            { id: 'shop_board', label: 'المتجر والمتصدرين', icon: Gift },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as GamesTab)}
                className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-[13px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-manara-accent text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {(statusMsg || friendChallengeCode) && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-3 text-xs sm:text-sm font-semibold text-emerald-900 dark:text-emerald-100">
            <span>
              {friendChallengeCode
                ? `تم إنشاء رمز تحدي الأصدقاء (${friendChallengeCode}) ونسخه للمشاركة المباشرة.`
                : statusMsg}
            </span>
            <button
              type="button"
              onClick={() => {
                setStatusMsg('');
                setFriendChallengeCode('');
              }}
              className="text-xs underline shrink-0"
            >
              إغلاق
            </button>
          </div>
        )}

        {/* TAB 1: PROGRESSIVE CAMPAIGN LEVELS */}
        {activeTab === 'campaign' && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {CAMPAIGN_STAGES.map((stage) => {
              const stars = progress.stageStars[stage.id] || 0;
              const prevCleared = stage.id === 1 || (progress.stageStars[stage.id - 1] || 0) >= 1;
              const unlocked = prevCleared;
              return (
                <div
                  key={stage.id}
                  className={`group rounded-3xl border overflow-hidden flex flex-col justify-between transition-all ${
                    unlocked
                      ? 'bg-white dark:bg-[#0D1B34] border-slate-200/80 dark:border-slate-800 card-interactive shadow-sm'
                      : 'bg-slate-100/80 dark:bg-[#091224] border-slate-200/60 dark:border-slate-800/60 opacity-80'
                  }`}
                >
                  <div>
                    <div className={`h-24 bg-gradient-to-l ${stage.accent} p-5 flex items-center justify-between text-white`}>
                      <div>
                        <div className="text-[11px] font-semibold opacity-90">
                          {stage.difficulty === 1 ? 'مبتدئ' : stage.difficulty === 2 ? 'متوسط' : 'متقدم'}
                          <span aria-hidden="true"> · </span>
                          {stage.questionCount} أسئلة
                        </div>
                        <h3 className="text-base font-extrabold mt-0.5">{stage.title}</h3>
                      </div>
                      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/20 shrink-0">
                        {unlocked ? <Crown className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
                      </div>
                    </div>

                    <div className="p-5 space-y-4">
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {stage.subtitle}
                      </p>

                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1" aria-label={`${stars} من 3 نجوم`}>
                          {[1, 2, 3].map((n) => (
                            <Star
                              key={n}
                              className={`h-4 w-4 ${
                                n <= stars
                                  ? 'text-amber-400 fill-amber-400'
                                  : 'text-slate-300 dark:text-slate-600'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="tabular-nums font-bold text-manara-accent dark:text-sky-400">
                          +{stage.xpReward} XP · {stage.timePerQuestion}ث/سؤال
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="px-5 pb-5">
                    <button
                      type="button"
                      disabled={!unlocked}
                      onClick={() => startStageRun(stage)}
                      className={`w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold transition ${
                        unlocked
                          ? 'bg-manara-accent text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {unlocked ? (
                        <>
                          <Play className="h-3.5 w-3.5 fill-current" />
                          <span>{stars > 0 ? 'إعادة المستوى لتحسين النجوم' : 'ابدأ المستوى'}</span>
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          <span>أكمل المستوى {stage.id - 1} للفتح</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 2: ACTIVE QUIZ / FREE ARENA */}
        {activeTab === 'arena' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 rounded-3xl bg-white dark:bg-[#0D1B34] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 h-fit">
              <h2 className="text-base font-extrabold">اختيار التخصص الحر</h2>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat);
                      setActiveStage(null);
                      setQuizState('MENU');
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      selectedCategory === cat
                        ? 'bg-manara-accent text-white'
                        : 'bg-slate-100 dark:bg-[#081326] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <label className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-[#081326] border border-slate-200/80 dark:border-slate-700/70 px-3.5 py-3 text-xs font-bold cursor-pointer">
                <span>وضع السرعة (10 ثوانٍ / مضاعفة النقاط)</span>
                <input
                  type="checkbox"
                  checked={blitzMode}
                  onChange={(e) => setBlitzMode(e.target.checked)}
                  className="accent-blue-600 h-4 w-4"
                />
              </label>

              <button
                type="button"
                onClick={startFreeArenaRun}
                className="w-full rounded-xl bg-manara-accent py-3 text-xs font-extrabold text-white transition"
              >
                بدء جولة حرة الآن
              </button>
            </div>

            <div className="lg:col-span-8 rounded-3xl bg-white dark:bg-[#0D1B34] border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col justify-center min-h-[380px]">
              {quizState === 'MENU' && (
                <div className="text-center space-y-3 py-8">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAF2FF] dark:bg-blue-500/15 text-[#2563EB] dark:text-sky-400">
                    <Target className="h-7 w-7" />
                  </div>
                  <h3 className="text-xl font-extrabold">جاهز للتحدي المعرفي؟</h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    اختر تخصصاً من القائمة واضغط «بدء جولة حرة الآن»، أو افتح تبويب «المستويات والتحديات» لخوض المغامرة المتدرجة.
                  </p>
                </div>
              )}

              {quizState === 'PLAYING' && runQuestions[quizIndex] && (
                <div className="space-y-5">
                  {/* HUD Strip */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4 text-xs">
                    <div className="font-bold text-slate-600 dark:text-slate-300">
                      {activeStage ? activeStage.title : runQuestions[quizIndex].category}
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">سؤال {quizIndex + 1} / {runQuestions.length}</span>
                    </div>

                    <div className="flex items-center gap-4 tabular-nums font-bold">
                      {activeStage && (
                        <span className="inline-flex items-center gap-0.5" aria-label={`${hearts} قلوب متبقية`}>
                          {[1, 2, 3].map((h) => (
                            <Heart
                              key={h}
                              className={`h-4 w-4 ${h <= hearts ? 'text-rose-500 fill-rose-500' : 'text-slate-300 dark:text-slate-700'}`}
                            />
                          ))}
                        </span>
                      )}
                      {(activeStage || blitzMode) && (
                        <span className={`inline-flex items-center gap-1 ${timeLeft <= 4 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-200'}`}>
                          <Clock className="h-3.5 w-3.5" />
                          {timeLeft}ث
                        </span>
                      )}
                      <span className="text-manara-accent dark:text-sky-400">النقاط: {quizScore}</span>
                      {combo >= 2 && <span className="text-amber-600 dark:text-amber-400">سلسلة {combo}×</span>}
                    </div>
                  </div>

                  {/* Optional Visual or Sound Challenge */}
                  {runQuestions[quizIndex].mode === 'image' && (
                    <div className="flex justify-center py-2">
                      {runQuestions[quizIndex].visualHint === 'triangle' ? (
                        <svg width="110" height="96" viewBox="0 0 100 90" className="text-[#2563EB] dark:text-sky-400">
                          <polygon points="50,8 92,82 8,82" fill="none" stroke="currentColor" strokeWidth="3.5" />
                        </svg>
                      ) : (
                        <svg width="110" height="96" viewBox="0 0 100 90" className="text-[#2563EB] dark:text-sky-400">
                          <polygon points="50,5 90,27 90,63 50,85 10,63 10,27" fill="none" stroke="currentColor" strokeWidth="3.5" />
                        </svg>
                      )}
                    </div>
                  )}

                  {runQuestions[quizIndex].mode === 'sound' && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => playTone(330, 320, true)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-700 px-3.5 py-2 text-xs font-bold text-white"
                      >
                        <Volume2 className="h-4 w-4" />
                        النغمة الأولى
                      </button>
                      <button
                        type="button"
                        onClick={() => playTone(660, 320, true)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-manara-accent px-3.5 py-2 text-xs font-bold text-white"
                      >
                        <Volume2 className="h-4 w-4" />
                        النغمة الثانية
                      </button>
                    </div>
                  )}

                  <h3 dir="auto" className="text-lg sm:text-xl font-extrabold leading-relaxed bidi-safe">
                    {runQuestions[quizIndex].prompt}
                  </h3>

                  <div className="grid sm:grid-cols-2 gap-3">
                    {runQuestions[quizIndex].choices.map((ch) => {
                      const hidden = hiddenChoices.includes(ch);
                      return (
                        <button
                          key={ch}
                          type="button"
                          disabled={hidden || Boolean(quizFeedback)}
                          onClick={() => handleQuizAnswer(ch)}
                          className={`rounded-2xl border p-4 text-right text-sm font-bold transition-all ${
                            hidden
                              ? 'opacity-25 border-dashed cursor-not-allowed'
                              : 'border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#081326] hover:border-[#2563EB] dark:hover:border-sky-400 active:scale-[0.99]'
                          }`}
                        >
                          {ch}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      disabled={fiftyUsed || runQuestions[quizIndex].choices.length <= 2}
                      onClick={useFiftyFifty}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-white/5"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      حذف إجابتين (50/50)
                    </button>

                    {quizFeedback && (
                      <div
                        className={`text-sm font-extrabold ${
                          quizFeedback.ok
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {quizFeedback.text}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {quizState === 'SUMMARY' && (
                <div className="text-center space-y-5 py-6">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-amber-50 dark:bg-amber-500/15 text-amber-500">
                    <Trophy className="h-8 w-8" />
                  </div>
                  <div>
                    <h3 className="text-2xl font-extrabold">اكتملت الجولة!</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      أجبت بشكل صحيح عن {correctCount} من {runQuestions.length} أسئلة
                    </p>
                  </div>
                  <div className="flex justify-center gap-1.5">
                    {[1, 2, 3].map((n) => {
                      const r = runQuestions.length ? correctCount / runQuestions.length : 0;
                      const earnedStars = r >= 0.85 ? 3 : r >= 0.6 ? 2 : r >= 0.35 ? 1 : 0;
                      return (
                        <Star
                          key={n}
                          className={`h-8 w-8 ${n <= earnedStars ? 'text-amber-400 fill-amber-400' : 'text-slate-300 dark:text-slate-700'}`}
                        />
                      );
                    })}
                  </div>
                  <div className="text-lg font-extrabold tabular-nums text-manara-accent dark:text-sky-400">
                    +{quizScore} نقطة
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => (activeStage ? startStageRun(activeStage) : startFreeArenaRun())}
                      className="rounded-xl bg-manara-accent px-6 py-2.5 text-xs font-extrabold text-white"
                    >
                      إعادة اللعب
                    </button>
                    {activeStage && activeStage.id < CAMPAIGN_STAGES.length && (
                      <button
                        type="button"
                        onClick={() => startStageRun(CAMPAIGN_STAGES[activeStage.id])}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 px-5 py-2.5 text-xs font-bold hover:bg-slate-100 dark:hover:bg-white/5"
                      >
                        المستوى التالي
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('campaign')}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 px-5 py-2.5 text-xs font-bold hover:bg-slate-100 dark:hover:bg-white/5"
                    >
                      خريطة المستويات
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: MULTI-LEVEL PUZZLES, MATH SPRINT & MAZE */}
        {activeTab === 'puzzles' && (
          <div className="grid md:grid-cols-2 gap-6">
            {/* SPEED MATH SPRINT */}
            <div className="rounded-3xl bg-white dark:bg-[#0D1B34] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calculator className="h-5 w-5 text-[#2563EB] dark:text-sky-400" />
                  <h3 className="text-base font-extrabold">سباق الحساب السريع (30ث)</h3>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums font-bold">
                  أفضل نتيجة: {progress.mathBest}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {([1, 2, 3] as const).map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => {
                      setMathLevel(lv);
                      setMathActive(false);
                      setMathProblem(generateMathProblem(lv));
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      mathLevel === lv
                        ? 'bg-manara-accent text-white'
                        : 'bg-slate-100 dark:bg-[#081326] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    مستوى {lv}
                  </button>
                ))}
              </div>

              {!mathActive ? (
                <div className="rounded-2xl bg-[#F4F7FB] dark:bg-[#081326] p-6 text-center space-y-3">
                  <div className="text-sm font-bold">
                    {mathScore > 0 ? `أحسنت! نتيجتك الأخيرة: ${mathScore} نقطة` : 'أجب عن أكبر عدد من العمليات قبل انتهاء الوقت'}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMathScore(0);
                      setMathCombo(0);
                      setMathTime(30);
                      setMathProblem(generateMathProblem(mathLevel));
                      setMathActive(true);
                    }}
                    className="rounded-xl bg-manara-accent px-6 py-2.5 text-xs font-extrabold text-white"
                  >
                    بدء السباق الآن
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                    <span className={mathTime <= 7 ? 'text-rose-500' : 'text-slate-600 dark:text-slate-300'}>
                      الوقت المتبقي: {mathTime}ث
                    </span>
                    <span className="text-manara-accent dark:text-sky-400">
                      النقاط: {mathScore} {mathCombo >= 2 ? `· سلسلة ${mathCombo}×` : ''}
                    </span>
                  </div>
                  <div className="rounded-2xl bg-[#F4F7FB] dark:bg-[#081326] py-5 text-center text-2xl font-extrabold font-code-ltr">
                    {mathProblem.text}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {mathProblem.choices.map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          if (val === mathProblem.answer) {
                            const nextCombo = mathCombo + 1;
                            const pts = 5 * mathLevel * (nextCombo >= 3 ? 2 : 1);
                            playTone(700 + Math.min(200, nextCombo * 25), 90, progress.soundEnabled);
                            setMathScore((s) => s + pts);
                            setMathCombo(nextCombo);
                          } else {
                            playTone(190, 120, progress.soundEnabled);
                            setMathCombo(0);
                          }
                          setMathProblem(generateMathProblem(mathLevel));
                        }}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#081326] hover:border-[#2563EB] py-3 text-base font-extrabold tabular-nums transition active:scale-95"
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* MULTI-LEVEL MEMORY MATCH */}
            <div className="rounded-3xl bg-white dark:bg-[#0D1B34] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Brain className="h-5 w-5 text-emerald-500" />
                  <h3 className="text-base font-extrabold">لعبة الذاكرة العربية</h3>
                </div>
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span>الحركات: {memoryMoves}</span>
                  <button
                    type="button"
                    onClick={() => initMemoryGame(memLevelIdx)}
                    className="rounded-lg bg-slate-100 dark:bg-[#081326] p-1.5"
                    aria-label="إعادة ترتيب"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {MEMORY_DECKS.map((d, i) => (
                  <button
                    key={d.level}
                    type="button"
                    onClick={() => {
                      setMemLevelIdx(i);
                      initMemoryGame(i);
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                      memLevelIdx === i
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-[#081326] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-4 gap-2">
                {memoryCards.map((c, idx) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => flipMemoryCard(idx)}
                    className={`h-14 rounded-xl text-xl font-extrabold transition-all active:scale-95 ${
                      c.matched
                        ? 'bg-emerald-500 text-white'
                        : c.flipped
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-[#F4F7FB] dark:bg-[#081326] border border-slate-200 dark:border-slate-700 text-slate-400 hover:border-[#2563EB]'
                    }`}
                  >
                    {c.flipped || c.matched ? c.sym : '؟'}
                  </button>
                ))}
              </div>

              {memoryWon && (
                <div className="text-center text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                  رائع! أكملت المستوى في {memoryMoves} حركة وحصلت على +{MEMORY_DECKS[memLevelIdx].xp} XP
                </div>
              )}
            </div>

            {/* MULTI-LEVEL INTERACTIVE MAZE */}
            <div className="rounded-3xl bg-white dark:bg-[#0D1B34] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-extrabold">{currentMaze.name}</h3>
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span>الخطوات: {mazeSteps}</span>
                  <span>· النجوم: {collectedStars.length}</span>
                  <button
                    type="button"
                    onClick={() => resetMaze(mazeIdx)}
                    className="text-[#2563EB] dark:text-sky-400 font-bold underline"
                  >
                    إعادة
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {MAZE_LEVELS.map((mz, idx) => (
                  <button
                    key={mz.level}
                    type="button"
                    onClick={() => resetMaze(idx)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                      mazeIdx === idx
                        ? 'bg-manara-accent text-white'
                        : 'bg-slate-100 dark:bg-[#081326] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    متاهة {mz.level}
                  </button>
                ))}
              </div>

              <div
                className="grid gap-1 mx-auto w-fit"
                style={{ gridTemplateColumns: `repeat(${currentMaze.grid[0].length}, minmax(0, 1fr))` }}
              >
                {currentMaze.grid.map((row, r) =>
                  row.map((cell, c) => {
                    const isPlayer = mazePlayer.r === r && mazePlayer.c === c;
                    const starPicked = collectedStars.includes(`${r}-${c}`);
                    return (
                      <div
                        key={`${r}-${c}`}
                        className={`h-9 w-9 sm:h-10 sm:w-10 rounded-lg flex items-center justify-center text-sm font-bold transition-colors ${
                          isPlayer
                            ? 'bg-[#2563EB] text-white shadow-sm'
                            : cell === 1
                              ? 'bg-slate-800 dark:bg-slate-950'
                              : cell === 2
                                ? 'bg-emerald-500 text-white'
                                : 'bg-[#F4F7FB] dark:bg-[#10203E]'
                        }`}
                      >
                        {isPlayer ? '●' : cell === 2 ? '⚑' : cell === 3 && !starPicked ? '★' : ''}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Clean Directional Pad + Arrow Keys Hint */}
              <div className="flex flex-col items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => moveMaze(-1, 0)}
                  className="flex h-9 w-12 items-center justify-center rounded-lg bg-slate-100 dark:bg-[#081326] hover:bg-slate-200 dark:hover:bg-slate-800"
                  aria-label="أعلى"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => moveMaze(0, -1)}
                    className="flex h-9 w-12 items-center justify-center rounded-lg bg-slate-100 dark:bg-[#081326] hover:bg-slate-200 dark:hover:bg-slate-800"
                    aria-label="يمين"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveMaze(1, 0)}
                    className="flex h-9 w-12 items-center justify-center rounded-lg bg-slate-100 dark:bg-[#081326] hover:bg-slate-200 dark:hover:bg-slate-800"
                    aria-label="أسفل"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveMaze(0, 1)}
                    className="flex h-9 w-12 items-center justify-center rounded-lg bg-slate-100 dark:bg-[#081326] hover:bg-slate-200 dark:hover:bg-slate-800"
                    aria-label="يسار"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                </div>
                <span className="text-[11px] text-slate-400">يمكنك أيضاً استخدام أسهم لوحة المفاتيح</span>
              </div>

              {mazeCleared && (
                <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                  <span>اجتزت المتاهة (+{currentMaze.xp + collectedStars.length * 10} XP)!</span>
                  {mazeIdx + 1 < MAZE_LEVELS.length && (
                    <button type="button" onClick={() => resetMaze(mazeIdx + 1)} className="underline">
                      المتاهة التالية
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* WORD & NUMBER MULTI-LEVEL PUZZLES + TIMELINE & MATCHING */}
            <div className="space-y-5">
              <div className="rounded-3xl bg-white dark:bg-[#0D1B34] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-extrabold">ألغاز الكلمات والأرقام</h3>
                  <span className="text-xs text-slate-500 tabular-nums">
                    كلمة {wordIdx + 1}/{WORD_PUZZLES.length} · رقم {numIdx + 1}/{NUMBER_PUZZLES.length}
                  </span>
                </div>

                <div className="rounded-2xl bg-[#F4F7FB] dark:bg-[#081326] p-3.5 space-y-2">
                  <div className="text-xs font-bold">رتّب الحروف: ({WORD_PUZZLES[wordIdx].scrambled})</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={wordGuess}
                      onChange={(e) => setWordGuess(e.target.value)}
                      placeholder="اكتب الكلمة..."
                      className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1B34] px-3 py-2 text-xs outline-none focus:border-[#2563EB]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const pz = WORD_PUZZLES[wordIdx];
                        if (pz.answers.includes(wordGuess.trim())) {
                          setWordFeedback('إجابة صحيحة! +15 XP');
                          recordScoreToServer('لغز الكلمات', 15, true);
                          setWordGuess('');
                          setWordIdx((i) => (i + 1) % WORD_PUZZLES.length);
                        } else {
                          setWordFeedback(`تلميح: ${pz.hint}`);
                        }
                      }}
                      className="rounded-xl bg-manara-accent px-3.5 py-2 text-xs font-bold text-white"
                    >
                      تحقق
                    </button>
                  </div>
                  {wordFeedback && <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{wordFeedback}</div>}
                </div>

                <div className="rounded-2xl bg-[#F4F7FB] dark:bg-[#081326] p-3.5 space-y-2">
                  <div className="text-xs font-bold tabular-nums">لغز الأرقام: {NUMBER_PUZZLES[numIdx].seq}</div>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={numGuess}
                      onChange={(e) => setNumGuess(e.target.value)}
                      placeholder="الرقم التالي..."
                      className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1B34] px-3 py-2 text-xs tabular-nums outline-none focus:border-[#2563EB]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const pz = NUMBER_PUZZLES[numIdx];
                        if (Number(numGuess) === pz.answer) {
                          setNumFeedback(`ممتاز! (${pz.answer}) +20 XP`);
                          recordScoreToServer('لغز الأرقام', 20, true);
                          setNumGuess('');
                          setNumIdx((i) => (i + 1) % NUMBER_PUZZLES.length);
                        } else {
                          setNumFeedback(`تلميح: ${pz.hint}`);
                        }
                      }}
                      className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white"
                    >
                      تحقق
                    </button>
                  </div>
                  {numFeedback && <div className="text-xs font-semibold text-[#2563EB] dark:text-sky-400">{numFeedback}</div>}
                </div>
              </div>

              <div className="rounded-3xl bg-white dark:bg-[#0D1B34] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                <h3 className="text-sm font-extrabold">ترتيب التاريخ والمطابقة</h3>
                <div className="flex flex-wrap gap-1.5">
                  {historicalEvents.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        if (timelineOrder.includes(ev.id)) return;
                        const next = [...timelineOrder, ev.id];
                        setTimelineOrder(next);
                        if (next.length === 3) {
                          const ok = next[0] === 'hijra' && next[1] === 'badr' && next[2] === 'fath';
                          setTimelineFeedback(ok ? 'ترتيب صحيح 100% (+20 XP)!' : 'الترتيب: الهجرة ← بدر ← فتح مكة.');
                          if (ok) recordScoreToServer('ترتيب التاريخ', 20, true);
                        }
                      }}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                        timelineOrder.includes(ev.id)
                          ? 'bg-manara-accent text-white'
                          : 'bg-[#F4F7FB] dark:bg-[#081326] border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {ev.label}
                    </button>
                  ))}
                  <button type="button" onClick={() => { setTimelineOrder([]); setTimelineFeedback(''); }} className="text-xs underline text-slate-500">
                    إعادة
                  </button>
                </div>
                {timelineFeedback && <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{timelineFeedback}</div>}

                <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                  <div className="space-y-1.5">
                    {matchingData.map((m) => (
                      <button
                        key={m.left}
                        type="button"
                        onClick={() => setMatchLeft(m.left)}
                        disabled={matchedPairs.includes(m.left)}
                        className={`w-full rounded-lg px-2.5 py-2 text-right font-semibold ${
                          matchedPairs.includes(m.left)
                            ? 'bg-emerald-500 text-white'
                            : matchLeft === m.left
                              ? 'bg-manara-accent text-white'
                              : 'bg-[#F4F7FB] dark:bg-[#081326]'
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
                        type="button"
                        onClick={() => {
                          if (!matchLeft) return;
                          const exp = matchingData.find((x) => x.left === matchLeft);
                          if (exp?.right === m.right) {
                            playTone(720, 110, progress.soundEnabled);
                            const next = [...matchedPairs, matchLeft];
                            setMatchedPairs(next);
                            setMatchLeft(null);
                            if (next.length === matchingData.length) recordScoreToServer('المطابقة الذكية', 20, true);
                          } else {
                            playTone(200, 110, progress.soundEnabled);
                          }
                        }}
                        className="w-full rounded-lg bg-[#F4F7FB] dark:bg-[#081326] border border-slate-200 dark:border-slate-700 hover:border-[#2563EB] px-2.5 py-2 text-right"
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

        {/* TAB 4: TOURNAMENTS & MATCH ARCHIVE */}
        {activeTab === 'tournaments' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-5">
              <div className="rounded-3xl bg-white dark:bg-[#0D1B34] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
                <h2 className="text-base font-extrabold">البطولات والمسابقات الجماعية</h2>
                {tournaments.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    لا توجد بطولات نشطة حالياً — أطلق أول بطولة أدناه.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {tournaments.map((t) => (
                      <div key={t.id} className="rounded-2xl bg-[#F4F7FB] dark:bg-[#081326] border border-slate-200/70 dark:border-slate-800 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-extrabold text-sm">{t.title}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                              {t.mode === 'teams' ? 'فرق تلقائية' : 'مواجهات فردية'} · {t.participants?.length || 0} مشارك
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!user) return onRequireAuth();
                              const res: any = await apiFetch(`/api/platform/games/tournaments/${t.id}/join`, { method: 'POST' });
                              if (res?.tournament && hasVerifiedFirebaseAuth()) {
                                syncTournamentToFirestore(res.tournament).catch(() => {});
                              }
                              setStatusMsg(`تم تسجيلك وتوزيعك في بطولة: ${t.title}`);
                              loadGamesData();
                            }}
                            className="rounded-xl bg-manara-accent px-3.5 py-2 text-xs font-bold text-white"
                          >
                            انضمام الآن
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          {(t.teams || []).map((tm: any, idx: number) => (
                            <div key={idx} className="rounded-xl bg-white dark:bg-[#0D1B34] p-2.5 border border-slate-200/60 dark:border-slate-800">
                              <div className="font-bold text-[#2563EB] dark:text-sky-400 tabular-nums">
                                {tm.name} ({tm.members?.length || 0})
                              </div>
                              <div className="text-slate-500 dark:text-slate-400 mt-1 truncate">
                                {tm.members?.join('، ') || 'بانتظار اللاعبين'}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-3xl bg-white dark:bg-[#0D1B34] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                <h3 className="text-sm font-extrabold">إنشاء بطولة جديدة</h3>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newTournTitle}
                    onChange={(e) => setNewTournTitle(e.target.value)}
                    placeholder="عنوان البطولة..."
                    className="flex-1 min-w-[180px] rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#081326] px-3.5 py-2 text-xs outline-none focus:border-[#2563EB]"
                  />
                  <select
                    value={newTournMode}
                    onChange={(e) => setNewTournMode(e.target.value as any)}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#081326] px-3 py-2 text-xs"
                  >
                    <option value="teams">نظام الفرق</option>
                    <option value="1v1">فردي</option>
                  </select>
                  <button
                    type="button"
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
                    className="rounded-xl bg-manara-accent px-4 py-2 text-xs font-bold text-white"
                  >
                    إطلاق البطولة
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-[#0D1B34] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3 h-fit">
              <h3 className="text-base font-extrabold">سجل المباريات</h3>
              {matches.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  العب أي مستوى أو مسابقة لتسجيل نتائجك هنا.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
                  {matches.map((m) => (
                    <div key={m.id} className="flex items-center justify-between py-3 text-xs">
                      <div>
                        <div className="font-bold">{m.playerName} · {m.gameType}</div>
                        <div className="text-slate-500 dark:text-slate-400 tabular-nums">{String(m.createdAt || '').slice(0, 10)}</div>
                      </div>
                      <span className="tabular-nums font-extrabold text-emerald-600 dark:text-emerald-400">
                        +{m.scoreEarned}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: REWARD SHOP & LEADERBOARD */}
        {activeTab === 'shop_board' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 rounded-3xl bg-white dark:bg-[#0D1B34] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <h2 className="text-base font-extrabold">متجر المكافآت الافتراضي</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                {rewardShop.map((rw) => {
                  const owned = (user?.ownedRewards || []).includes(rw.id);
                  return (
                    <div key={rw.id} className="rounded-2xl bg-[#F4F7FB] dark:bg-[#081326] border border-slate-200/70 dark:border-slate-800 p-4 flex flex-col justify-between gap-3">
                      <div>
                        <div className="font-extrabold text-sm">{rw.name}</div>
                        <div className="text-xs text-[#2563EB] dark:text-sky-400 mt-0.5 font-semibold tabular-nums">
                          {rw.category} · {rw.cost} نقطة
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">{rw.description}</p>
                      </div>
                      <button
                        type="button"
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
                        className={`rounded-xl py-2 text-xs font-bold transition ${
                          owned ? 'bg-emerald-600 text-white' : 'bg-manara-accent text-white'
                        }`}
                      >
                        {owned ? 'مملوكة' : 'استبدال النقاط'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-6 rounded-3xl bg-white dark:bg-[#0D1B34] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <h2 className="text-base font-extrabold">لوحة المتصدرين</h2>
              {leaderboard.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد نتائج متصدرين مسجلة بعد.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {leaderboard.map((u, idx) => (
                    <div key={u.uid} className="flex items-center justify-between py-3 text-sm">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold tabular-nums ${
                            idx === 0
                              ? 'bg-amber-400 text-slate-950'
                              : idx === 1
                                ? 'bg-slate-200 text-slate-900'
                                : idx === 2
                                  ? 'bg-amber-700/20 text-amber-800 dark:text-amber-300'
                                  : 'bg-slate-100 dark:bg-[#081326] text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div dir="auto" className="truncate font-extrabold bidi-safe">{u.displayName}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {u.aiId} · مستوى {u.level}
                          </div>
                        </div>
                      </div>
                      <span className="tabular-nums font-extrabold text-manara-accent dark:text-sky-400 shrink-0">
                        {u.points} نقطة
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
