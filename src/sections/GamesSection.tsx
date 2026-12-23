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
import atelierLogicArcadeImg from '../assets/images/atelier_logic_arcade_1798053154615.jpg';
import type { UserProfile } from '../types';
import {
  CAMPAIGN_STAGES,
  MAZE_LEVELS,
  MEMORY_LEVELS,
  NUMBER_PUZZLES,
  QUIZ_BANK,
  WORD_PUZZLES,
  generateMathProblemForLevel,
  type CampaignStage,
  type QuizQuestion,
} from '../data/gamesLevels';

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
  mathBestByLevel: Record<number, number>;
  memorySolved: number[];
  mazeSolved: number[];
  wordSolved: number[];
  numSolved: number[];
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
  mathBestByLevel: {},
  memorySolved: [],
  mazeSolved: [],
  wordSolved: [],
  numSolved: [],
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
      mathBestByLevel: parsed?.mathBestByLevel && typeof parsed.mathBestByLevel === 'object' ? parsed.mathBestByLevel : {},
      memorySolved: Array.isArray(parsed?.memorySolved) ? parsed.memorySolved : [],
      mazeSolved: Array.isArray(parsed?.mazeSolved) ? parsed.mazeSolved : [],
      wordSolved: Array.isArray(parsed?.wordSolved) ? parsed.wordSolved : [],
      numSolved: Array.isArray(parsed?.numSolved) ? parsed.numSolved : [],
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

let sharedAudioCtx: AudioContext | null = null;
function playTone(freq: number, durationMs = 140, enabled = true, type: OscillatorType = 'sine') {
  if (!enabled) return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    const ctx = sharedAudioCtx;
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
  } catch {
    // ignore audio block
  }
}

interface LevelNavigatorProps {
  total: number;
  current: number; // 1-indexed
  completed: number[];
  onSelect: (level: number) => void;
  accent?: 'blue' | 'emerald';
}

function LevelNavigator({ total, current, completed, onSelect, accent = 'blue' }: LevelNavigatorProps) {
  const [expanded, setExpanded] = useState(false);
  const activeBg = accent === 'emerald' ? 'bg-emerald-600 text-white' : 'bg-manara-accent text-white';
  const doneBg =
    accent === 'emerald'
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
      : 'bg-sky-500/15 text-[#0A534D] dark:text-[#5EEAD4] border-sky-500/35';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={current <= 1}
            onClick={() => onSelect(Math.max(1, current - 1))}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081326] disabled:opacity-40 hover:border-[#0F766E]"
            aria-label="المرحلة السابقة"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="text-xs font-extrabold tabular-nums px-2">
            مرحلة {current} / {total}
          </span>
          <button
            type="button"
            disabled={current >= total}
            onClick={() => onSelect(Math.min(total, current + 1))}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081326] disabled:opacity-40 hover:border-[#0F766E]"
            aria-label="المرحلة التالية"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081326] px-2.5 py-1.5 text-[11px] font-bold hover:border-[#0F766E]"
        >
          <span className="tabular-nums">مكتمل {completed.length}/{total}</span>
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {expanded && (
        <div className="grid grid-cols-8 gap-1.5 rounded-2xl bg-[#F5F5F2] dark:bg-[#081326] border border-slate-200/70 dark:border-slate-800 p-2.5 max-h-44 overflow-y-auto">
          {Array.from({ length: total }, (_, i) => i + 1).map((lv) => {
            const isActive = lv === current;
            const isDone = completed.includes(lv);
            return (
              <button
                key={lv}
                type="button"
                onClick={() => {
                  onSelect(lv);
                  setExpanded(false);
                }}
                className={`h-8 rounded-lg border text-[11px] font-extrabold tabular-nums transition ${
                  isActive
                    ? `${activeBg} border-transparent shadow-sm`
                    : isDone
                      ? doneBg
                      : 'bg-white dark:bg-[#0F1319] border-slate-200/80 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 hover:border-[#0F766E]'
                }`}
              >
                {lv}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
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

  // Campaign World Filter
  const [selectedWorld, setSelectedWorld] = useState('الكل');

  // Speed Math Sprint Game (32 Levels)
  const [mathLevel, setMathLevel] = useState<number>(1);
  const [mathActive, setMathActive] = useState(false);
  const [mathTime, setMathTime] = useState(30);
  const [mathScore, setMathScore] = useState(0);
  const [mathCombo, setMathCombo] = useState(0);
  const [mathProblem, setMathProblem] = useState(() => generateMathProblemForLevel(1));

  // Word & Number multi-round puzzles (32 each)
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
    const cfg = MEMORY_LEVELS[levelIndex] || MEMORY_LEVELS[0];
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
    }, 400);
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
          if (mathScore > 0) {
            updateProgress((p) => ({
              ...p,
              mathBest: Math.max(p.mathBest, mathScore),
              mathBestByLevel: {
                ...p.mathBestByLevel,
                [mathLevel]: Math.max(p.mathBestByLevel[mathLevel] || 0, mathScore),
              },
            }));
            recordScoreToServer(`سباق الحساب (م${mathLevel})`, mathScore, mathScore >= 20);
          }
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [mathActive, mathScore, mathLevel]);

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
              const cfg = MEMORY_LEVELS[memLevelIdx] || MEMORY_LEVELS[0];
              updateProgress((p) => ({
                ...p,
                memorySolved: p.memorySolved.includes(cfg.level)
                  ? p.memorySolved
                  : [...p.memorySolved, cfg.level],
              }));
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
      updateProgress((p) => ({
        ...p,
        mazeUnlocked: Math.max(p.mazeUnlocked, Math.min(MAZE_LEVELS.length, currentMaze.level + 1)),
        mazeSolved: p.mazeSolved.includes(currentMaze.level)
          ? p.mazeSolved
          : [...p.mazeSolved, currentMaze.level],
      }));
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
    <div className="min-h-screen bg-[#F5F5F2] dark:bg-[#090B0E] text-[#11151B] dark:text-[#F2F2ED] pb-14 transition-colors">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* Obsidian Cinema Editorial Strategy Arcade Banner */}
        <section className="relative overflow-hidden rounded-[22px] border border-[#DCDCD5] dark:border-white/10 bg-[#090B0E] text-white min-h-[220px] flex items-end">
          <img
            src={atelierLogicArcadeImg}
            alt="ساحة الألعاب والتحديات الذهنية"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover object-center opacity-70"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090B0E]/95 via-[#090B0E]/60 to-[#090B0E]/20" />
          <div className="absolute inset-0 bg-gradient-to-l from-[#090B0E]/90 via-[#090B0E]/45 to-transparent" />

          <div className="relative z-10 w-full p-6 sm:p-8 flex flex-wrap items-end justify-between gap-6">
            <div className="space-y-2.5 max-w-2xl">
              <div className="text-[11px] font-semibold text-[#E7C677]">
                ساحة المنطق والتحديات الذهنية · نظام المستويات
              </div>
              <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-[#F7F7F4] [text-wrap:balance]">
                نافس، ارتقِ بمستواك، واجمع النجوم
              </h1>
              <p className="text-xs sm:text-sm text-[#D6DBD9] leading-relaxed max-w-xl">
                أكثر من 32 مرحلة متدرجة: مسار التحديات، سباق الحساب السريع، الذاكرة، المتاهات، وألغاز الكلمات والأرقام مع حفظ تلقائي.
              </p>

              {/* Level XP Progress Bar */}
              <div className="pt-2 max-w-md space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-[#E7C677]">المستوى {gameLevel} · {rankTitle}</span>
                  <span className="font-mono tabular-nums text-[#CCFBF1]">{xpInCurrentLevel} / 200 XP</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-[#C89B3C] to-[#14B8A6] transition-all duration-300"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <div className="border-r border-white/15 pr-4 text-right min-w-[92px]">
                <div className="font-display text-2xl font-extrabold tabular-nums text-[#E7C677]">
                  {totalStarsEarned}/{CAMPAIGN_STAGES.length * 3}
                </div>
                <div className="text-[11px] text-[#B8C0CC] flex items-center gap-1 mt-0.5">
                  <Star className="h-3 w-3 fill-[#C89B3C] text-[#C89B3C]" />
                  <span>النجوم</span>
                </div>
              </div>
              <div className="border-r border-white/15 pr-4 text-right min-w-[84px]">
                <div className="font-display text-2xl font-extrabold tabular-nums text-[#F5F5F2]">
                  {progress.bestStreak}
                </div>
                <div className="text-[11px] text-[#B8C0CC] flex items-center gap-1 mt-0.5">
                  <Flame className="h-3 w-3 text-[#14B8A6]" />
                  <span>أطول سلسلة</span>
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
                  className="rounded-xl bg-[#C89B3C] text-[#141006] hover:bg-[#D8AD50] px-4 py-2 text-xs font-extrabold whitespace-nowrap transition-colors"
                >
                  تحدي صديق
                </button>
                <button
                  type="button"
                  onClick={() => updateProgress((p) => ({ ...p, soundEnabled: !p.soundEnabled }))}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-3 py-1.5 text-[11px] font-semibold text-[#E5E5DF] transition-colors"
                >
                  {progress.soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  <span>{progress.soundEnabled ? 'الصوت مفعّل' : 'الصوت مكتوم'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Clean Hairline Segmented Tabs Bar */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E2E2DC] dark:border-white/[0.08]">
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
                className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs sm:text-[13px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'border-[#0F766E] dark:border-[#14B8A6] text-[#0F766E] dark:text-[#14B8A6]'
                    : 'border-transparent text-[#5A626E] dark:text-[#9CA3AF] hover:text-[#11151B] dark:hover:text-white'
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

        {/* TAB 1: PROGRESSIVE CAMPAIGN LEVELS (32 STAGES ACROSS 5 WORLDS) */}
        {activeTab === 'campaign' && (() => {
          const worlds = ['الكل', ...Array.from(new Set(CAMPAIGN_STAGES.map((s) => s.world)))];
          const clearedCount = Object.values(progress.stageStars).filter((st) => st >= 1).length;
          const visibleStages =
            selectedWorld === 'الكل'
              ? CAMPAIGN_STAGES
              : CAMPAIGN_STAGES.filter((s) => s.world === selectedWorld);
          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {worlds.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setSelectedWorld(w)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                        selectedWorld === w
                          ? 'bg-manara-accent text-white shadow-sm'
                          : 'bg-slate-100 dark:bg-[#081326] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
                <div className="text-xs font-extrabold tabular-nums text-slate-600 dark:text-slate-300 px-2">
                  تقدمك: {clearedCount} / {CAMPAIGN_STAGES.length} مرحلة
                </div>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {visibleStages.map((stage) => {
                  const stars = progress.stageStars[stage.id] || 0;
                  const unlocked = stage.id === 1 || (progress.stageStars[stage.id - 1] || 0) >= 1;
                  return (
                    <div
                      key={stage.id}
                      className={`group rounded-3xl border overflow-hidden flex flex-col justify-between transition-all ${
                        unlocked
                          ? 'bg-white dark:bg-[#0F1319] border-slate-200/80 dark:border-slate-800 card-interactive shadow-sm'
                          : 'bg-slate-100/80 dark:bg-[#091224] border-slate-200/60 dark:border-slate-800/60 opacity-85'
                      }`}
                    >
                      <div>
                        <div className={`h-20 bg-gradient-to-l ${stage.accent} p-4 flex items-center justify-between text-white`}>
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold opacity-90">
                              {stage.difficulty === 1 ? 'مبتدئ' : stage.difficulty === 2 ? 'متوسط' : 'متقدم'} · {stage.questionCount} أسئلة
                            </div>
                            <h3 className="text-sm font-extrabold mt-0.5 truncate">{stage.title}</h3>
                          </div>
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 shrink-0 font-extrabold text-xs tabular-nums">
                            {unlocked ? (stars > 0 ? <Crown className="h-4 w-4" /> : stage.id) : <Lock className="h-4 w-4" />}
                          </div>
                        </div>

                        <div className="p-4 space-y-3">
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                            {stage.subtitle}
                          </p>

                          <div className="flex items-center justify-between text-[11px]">
                            <div className="flex items-center gap-0.5" aria-label={`${stars} من 3 نجوم`}>
                              {[1, 2, 3].map((n) => (
                                <Star
                                  key={n}
                                  className={`h-3.5 w-3.5 ${
                                    n <= stars
                                      ? 'text-amber-400 fill-amber-400'
                                      : 'text-slate-300 dark:text-slate-600'
                                  }`}
                                />
                              ))}
                            </div>
                            <span className="tabular-nums font-bold text-manara-accent dark:text-[#14B8A6]">
                              +{stage.xpReward} XP · {stage.timePerQuestion}ث
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="px-4 pb-4">
                        <button
                          type="button"
                          disabled={!unlocked}
                          onClick={() => startStageRun(stage)}
                          className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition ${
                            unlocked
                              ? 'bg-manara-accent text-white'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {unlocked ? (
                            <>
                              <Play className="h-3 w-3 fill-current" />
                              <span>{stars > 0 ? 'إعادة المرحلة' : 'ابدأ الآن'}</span>
                            </>
                          ) : (
                            <>
                              <Lock className="h-3 w-3" />
                              <span>أكمل {stage.id - 1}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* TAB 2: ACTIVE QUIZ / FREE ARENA */}
        {activeTab === 'arena' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 rounded-3xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4 h-fit">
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

            <div className="lg:col-span-8 rounded-3xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-6 flex flex-col justify-center min-h-[380px]">
              {quizState === 'MENU' && (
                <div className="text-center space-y-3 py-8">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAF2FF] dark:bg-blue-500/15 text-[#0F766E] dark:text-[#14B8A6]">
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
                      <span className="text-manara-accent dark:text-[#14B8A6]">النقاط: {quizScore}</span>
                      {combo >= 2 && <span className="text-amber-600 dark:text-amber-400">سلسلة {combo}×</span>}
                    </div>
                  </div>

                  {/* Optional Visual or Sound Challenge */}
                  {runQuestions[quizIndex].mode === 'image' && (
                    <div className="flex justify-center py-2">
                      {runQuestions[quizIndex].visualHint === 'triangle' ? (
                        <svg width="110" height="96" viewBox="0 0 100 90" className="text-[#0F766E] dark:text-[#14B8A6]">
                          <polygon points="50,8 92,82 8,82" fill="none" stroke="currentColor" strokeWidth="3.5" />
                        </svg>
                      ) : runQuestions[quizIndex].visualHint === 'square' ? (
                        <svg width="104" height="96" viewBox="0 0 100 96" className="text-[#0F766E] dark:text-[#14B8A6]">
                          <rect x="18" y="16" width="64" height="64" fill="none" stroke="currentColor" strokeWidth="3.5" />
                        </svg>
                      ) : (
                        <svg width="110" height="96" viewBox="0 0 100 90" className="text-[#0F766E] dark:text-[#14B8A6]">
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
                              : 'border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#081326] hover:border-[#0F766E] dark:hover:border-sky-400 active:scale-[0.99]'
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
                  <div className="text-lg font-extrabold tabular-nums text-manara-accent dark:text-[#14B8A6]">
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
            {/* SPEED MATH SPRINT (32 LEVELS) */}
            <div className="rounded-3xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calculator className="h-5 w-5 text-[#0F766E] dark:text-[#14B8A6]" />
                  <h3 className="text-base font-extrabold">سباق الحساب السريع (32 مرحلة)</h3>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums font-bold">
                  الأفضل: {progress.mathBestByLevel[mathLevel] || 0} (عام: {progress.mathBest})
                </span>
              </div>

              <LevelNavigator
                total={32}
                current={mathLevel}
                completed={Object.keys(progress.mathBestByLevel).map(Number).filter((k) => (progress.mathBestByLevel[k] || 0) >= 15)}
                onSelect={(lv) => {
                  setMathLevel(lv);
                  setMathActive(false);
                  setMathProblem(generateMathProblemForLevel(lv));
                }}
              />

              {!mathActive ? (
                <div className="rounded-2xl bg-[#F5F5F2] dark:bg-[#081326] p-6 text-center space-y-3">
                  <div className="text-sm font-bold">
                    {mathScore > 0 ? `أحسنت! نتيجتك الأخيرة: ${mathScore} نقطة` : `المرحلة ${mathLevel}: أجب عن أكبر عدد من العمليات خلال 30 ثانية`}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {mathLevel <= 8 ? 'العمليات: جمع وطرح' : mathLevel <= 20 ? 'العمليات: جمع وطرح وضرب' : 'العمليات: جمع وطرح وضرب وقسمة'}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMathScore(0);
                      setMathCombo(0);
                      setMathTime(30);
                      setMathProblem(generateMathProblemForLevel(mathLevel));
                      setMathActive(true);
                    }}
                    className="rounded-xl bg-manara-accent px-6 py-2.5 text-xs font-extrabold text-white"
                  >
                    بدء المرحلة {mathLevel}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                    <span className={mathTime <= 7 ? 'text-rose-500' : 'text-slate-600 dark:text-slate-300'}>
                      الوقت المتبقي: {mathTime}ث
                    </span>
                    <span className="text-manara-accent dark:text-[#14B8A6]">
                      النقاط: {mathScore} {mathCombo >= 2 ? `· سلسلة ${mathCombo}×` : ''}
                    </span>
                  </div>
                  <div className="rounded-2xl bg-[#F5F5F2] dark:bg-[#081326] py-5 text-center text-2xl font-extrabold font-code-ltr">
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
                            const pts = (5 + Math.floor(mathLevel / 2)) * (nextCombo >= 3 ? 2 : 1);
                            playTone(700 + Math.min(200, nextCombo * 25), 90, progress.soundEnabled);
                            setMathScore((s) => s + pts);
                            setMathCombo(nextCombo);
                          } else {
                            playTone(190, 120, progress.soundEnabled);
                            setMathCombo(0);
                          }
                          setMathProblem(generateMathProblemForLevel(mathLevel));
                        }}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#081326] hover:border-[#0F766E] py-3 text-base font-extrabold tabular-nums transition active:scale-95"
                      >
                        {val}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* MULTI-LEVEL MEMORY MATCH (32 LEVELS) */}
            <div className="rounded-3xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Brain className="h-5 w-5 text-emerald-500" />
                  <h3 className="text-base font-extrabold">لعبة الذاكرة (32 مرحلة)</h3>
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

              <LevelNavigator
                total={MEMORY_LEVELS.length}
                current={memLevelIdx + 1}
                completed={progress.memorySolved}
                accent="emerald"
                onSelect={(lv) => {
                  const idx = lv - 1;
                  setMemLevelIdx(idx);
                  initMemoryGame(idx);
                }}
              />

              <div className={`grid gap-2 ${MEMORY_LEVELS[memLevelIdx]?.cols === 5 ? 'grid-cols-5' : 'grid-cols-4'}`}>
                {memoryCards.map((c, idx) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => flipMemoryCard(idx)}
                    className={`h-12 sm:h-14 rounded-xl text-lg sm:text-xl font-extrabold transition-all active:scale-95 ${
                      c.matched
                        ? 'bg-emerald-500 text-white'
                        : c.flipped
                          ? 'bg-[#0F766E] text-white'
                          : 'bg-[#F5F5F2] dark:bg-[#081326] border border-slate-200 dark:border-slate-700 text-slate-400 hover:border-[#0F766E]'
                    }`}
                  >
                    {c.flipped || c.matched ? c.sym : '؟'}
                  </button>
                ))}
              </div>

              {memoryWon && (
                <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                  <span>رائع! أكملت المرحلة في {memoryMoves} حركة (+{MEMORY_LEVELS[memLevelIdx].xp} XP)</span>
                  {memLevelIdx + 1 < MEMORY_LEVELS.length && (
                    <button
                      type="button"
                      onClick={() => {
                        setMemLevelIdx(memLevelIdx + 1);
                        initMemoryGame(memLevelIdx + 1);
                      }}
                      className="underline"
                    >
                      المرحلة التالية
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* MULTI-LEVEL INTERACTIVE MAZE (32 GUARANTEED-SOLVABLE MAZES) */}
            <div className="rounded-3xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-extrabold">{currentMaze.name}</h3>
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span>الخطوات: {mazeSteps}</span>
                  <span>· النجوم: {collectedStars.length}</span>
                  <button
                    type="button"
                    onClick={() => resetMaze(mazeIdx)}
                    className="text-[#0F766E] dark:text-[#14B8A6] font-bold underline"
                  >
                    إعادة
                  </button>
                </div>
              </div>

              <LevelNavigator
                total={MAZE_LEVELS.length}
                current={mazeIdx + 1}
                completed={progress.mazeSolved}
                onSelect={(lv) => resetMaze(lv - 1)}
              />

              <div
                className="grid gap-1 mx-auto w-fit"
                style={{ gridTemplateColumns: `repeat(${currentMaze.grid[0].length}, minmax(0, 1fr))` }}
              >
                {currentMaze.grid.map((row, r) =>
                  row.map((cell, c) => {
                    const isPlayer = mazePlayer.r === r && mazePlayer.c === c;
                    const starPicked = collectedStars.includes(`${r}-${c}`);
                    const cellSize =
                      currentMaze.size >= 9
                        ? 'h-7 w-7 sm:h-8 sm:w-8 text-xs'
                        : currentMaze.size >= 7
                          ? 'h-8 w-8 sm:h-9 sm:w-9 text-sm'
                          : 'h-9 w-9 sm:h-10 sm:w-10 text-sm';
                    return (
                      <div
                        key={`${r}-${c}`}
                        className={`${cellSize} rounded-lg flex items-center justify-center font-bold transition-colors ${
                          isPlayer
                            ? 'bg-[#0F766E] text-white shadow-sm'
                            : cell === 1
                              ? 'bg-slate-800 dark:bg-slate-950'
                              : cell === 2
                                ? 'bg-emerald-500 text-white'
                                : 'bg-[#F5F5F2] dark:bg-[#10203E]'
                        }`}
                      >
                        {isPlayer ? '●' : cell === 2 ? '⚑' : cell === 3 && !starPicked ? '★' : ''}
                      </div>
                    );
                  })
                )}
              </div>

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

            {/* WORD & NUMBER MULTI-LEVEL PUZZLES (32 EACH) + TIMELINE & MATCHING */}
            <div className="space-y-5">
              <div className="rounded-3xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
                <h3 className="text-base font-extrabold">ألغاز الكلمات والأرقام (32 مرحلة لكل لعبة)</h3>

                <div className="rounded-2xl bg-[#F5F5F2] dark:bg-[#081326] p-3.5 space-y-2.5">
                  <LevelNavigator
                    total={WORD_PUZZLES.length}
                    current={wordIdx + 1}
                    completed={progress.wordSolved}
                    onSelect={(lv) => {
                      setWordIdx(lv - 1);
                      setWordGuess('');
                      setWordFeedback('');
                    }}
                  />
                  <div className="text-xs font-bold">رتّب الحروف: ({WORD_PUZZLES[wordIdx].scrambled})</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={wordGuess}
                      onChange={(e) => setWordGuess(e.target.value)}
                      placeholder="اكتب الكلمة..."
                      className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] px-3 py-2 text-xs outline-none focus:border-[#0F766E]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const pz = WORD_PUZZLES[wordIdx];
                        if (pz.answers.includes(wordGuess.trim())) {
                          setWordFeedback(`إجابة صحيحة! +${pz.xp} XP`);
                          updateProgress((p) => ({
                            ...p,
                            wordSolved: p.wordSolved.includes(pz.level)
                              ? p.wordSolved
                              : [...p.wordSolved, pz.level],
                          }));
                          recordScoreToServer('لغز الكلمات', pz.xp, true);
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

                <div className="rounded-2xl bg-[#F5F5F2] dark:bg-[#081326] p-3.5 space-y-2.5">
                  <LevelNavigator
                    total={NUMBER_PUZZLES.length}
                    current={numIdx + 1}
                    completed={progress.numSolved}
                    accent="emerald"
                    onSelect={(lv) => {
                      setNumIdx(lv - 1);
                      setNumGuess('');
                      setNumFeedback('');
                    }}
                  />
                  <div className="text-xs font-bold tabular-nums">لغز الأرقام: {NUMBER_PUZZLES[numIdx].seq}</div>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={numGuess}
                      onChange={(e) => setNumGuess(e.target.value)}
                      placeholder="الرقم التالي..."
                      className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] px-3 py-2 text-xs tabular-nums outline-none focus:border-[#0F766E]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const pz = NUMBER_PUZZLES[numIdx];
                        if (Number(numGuess) === pz.answer) {
                          setNumFeedback(`ممتاز! (${pz.answer}) +${pz.xp} XP`);
                          updateProgress((p) => ({
                            ...p,
                            numSolved: p.numSolved.includes(pz.level)
                              ? p.numSolved
                              : [...p.numSolved, pz.level],
                          }));
                          recordScoreToServer('لغز الأرقام', pz.xp, true);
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
                  {numFeedback && <div className="text-xs font-semibold text-[#0F766E] dark:text-[#14B8A6]">{numFeedback}</div>}
                </div>
              </div>

              <div className="rounded-3xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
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
                          : 'bg-[#F5F5F2] dark:bg-[#081326] border border-slate-200 dark:border-slate-700'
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
                              : 'bg-[#F5F5F2] dark:bg-[#081326]'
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
                        className="w-full rounded-lg bg-[#F5F5F2] dark:bg-[#081326] border border-slate-200 dark:border-slate-700 hover:border-[#0F766E] px-2.5 py-2 text-right"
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
              <div className="rounded-3xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
                <h2 className="text-base font-extrabold">البطولات والمسابقات الجماعية</h2>
                {tournaments.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    لا توجد بطولات نشطة حالياً — أطلق أول بطولة أدناه.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {tournaments.map((t) => (
                      <div key={t.id} className="rounded-2xl bg-[#F5F5F2] dark:bg-[#081326] border border-slate-200/70 dark:border-slate-800 p-4 space-y-3">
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
                            <div key={idx} className="rounded-xl bg-white dark:bg-[#0F1319] p-2.5 border border-slate-200/60 dark:border-slate-800">
                              <div className="font-bold text-[#0F766E] dark:text-[#14B8A6] tabular-nums">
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

              <div className="rounded-3xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3">
                <h3 className="text-sm font-extrabold">إنشاء بطولة جديدة</h3>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newTournTitle}
                    onChange={(e) => setNewTournTitle(e.target.value)}
                    placeholder="عنوان البطولة..."
                    className="flex-1 min-w-[180px] rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#081326] px-3.5 py-2 text-xs outline-none focus:border-[#0F766E]"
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

            <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-3 h-fit">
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
            <div className="lg:col-span-6 rounded-3xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
              <h2 className="text-base font-extrabold">متجر المكافآت الافتراضي</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                {rewardShop.map((rw) => {
                  const owned = (user?.ownedRewards || []).includes(rw.id);
                  return (
                    <div key={rw.id} className="rounded-2xl bg-[#F5F5F2] dark:bg-[#081326] border border-slate-200/70 dark:border-slate-800 p-4 flex flex-col justify-between gap-3">
                      <div>
                        <div className="font-extrabold text-sm">{rw.name}</div>
                        <div className="text-xs text-[#0F766E] dark:text-[#14B8A6] mt-0.5 font-semibold tabular-nums">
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

            <div className="lg:col-span-6 rounded-3xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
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
                      <span className="tabular-nums font-extrabold text-manara-accent dark:text-[#14B8A6] shrink-0">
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
