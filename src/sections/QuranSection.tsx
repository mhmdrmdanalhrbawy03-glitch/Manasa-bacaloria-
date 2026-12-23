import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Heart,
  History,
  ListMusic,
  Mic,
  Pause,
  Play,
  Repeat,
  ScrollText,
  Search,
  Share2,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  fetchQuranProgressFromFirestore,
  hasVerifiedFirebaseAuth,
  syncQuranProgressToFirestore,
} from '../lib/firestoreSync';
import { AnimatedProgressRing } from '../components/DynamicBackdrop';
import IslamicCompanionSuite, { type IslamicSuiteTab } from '../components/IslamicCompanionSuite';
import atelierQuranSanctuaryImg from '../assets/images/atelier_quran_sanctuary_1798053154996.jpg';
import type { UserProfile } from '../types';

const JUZ_START_MAP: Array<{ juz: number; surah: number; ayah: number; name: string }> = [
  { juz: 1, surah: 1, ayah: 1, name: 'الفاتحة' },
  { juz: 2, surah: 2, ayah: 142, name: 'البقرة' },
  { juz: 3, surah: 2, ayah: 253, name: 'البقرة' },
  { juz: 4, surah: 3, ayah: 93, name: 'آل عمران' },
  { juz: 5, surah: 4, ayah: 24, name: 'النساء' },
  { juz: 6, surah: 4, ayah: 148, name: 'النساء' },
  { juz: 7, surah: 5, ayah: 82, name: 'المائدة' },
  { juz: 8, surah: 6, ayah: 111, name: 'الأنعام' },
  { juz: 9, surah: 7, ayah: 88, name: 'الأعراف' },
  { juz: 10, surah: 8, ayah: 41, name: 'الأنفال' },
  { juz: 11, surah: 9, ayah: 93, name: 'التوبة' },
  { juz: 12, surah: 11, ayah: 6, name: 'هود' },
  { juz: 13, surah: 12, ayah: 53, name: 'يوسف' },
  { juz: 14, surah: 15, ayah: 1, name: 'الحجر' },
  { juz: 15, surah: 17, ayah: 1, name: 'الإسراء' },
  { juz: 16, surah: 18, ayah: 75, name: 'الكهف' },
  { juz: 17, surah: 21, ayah: 1, name: 'الأنبياء' },
  { juz: 18, surah: 23, ayah: 1, name: 'المؤمنون' },
  { juz: 19, surah: 25, ayah: 21, name: 'الفرقان' },
  { juz: 20, surah: 27, ayah: 56, name: 'النمل' },
  { juz: 21, surah: 29, ayah: 46, name: 'العنكبوت' },
  { juz: 22, surah: 33, ayah: 31, name: 'الأحزاب' },
  { juz: 23, surah: 36, ayah: 28, name: 'يس' },
  { juz: 24, surah: 39, ayah: 32, name: 'الزمر' },
  { juz: 25, surah: 41, ayah: 47, name: 'فصلت' },
  { juz: 26, surah: 46, ayah: 1, name: 'الأحقاف' },
  { juz: 27, surah: 51, ayah: 31, name: 'الذاريات' },
  { juz: 28, surah: 58, ayah: 1, name: 'المجادلة' },
  { juz: 29, surah: 67, ayah: 1, name: 'الملك' },
  { juz: 30, surah: 78, ayah: 1, name: 'النبأ' },
];

interface QuranSectionProps {
  user: UserProfile | null;
  onRequireAuth: () => void;
  onShareToCommunity: (text: string) => void;
  onOpenAiWithContext: (mode: 'quran', contextText: string) => void;
}

type QuranTab = 'mushaf' | 'reciters' | 'tafsir' | 'sciences' | 'hifz' | 'calendar' | 'adhkar' | 'hadith' | 'seerah';

export default function QuranSection({
  user,
  onRequireAuth,
  onShareToCommunity,
  onOpenAiWithContext,
}: QuranSectionProps) {
  const [activeTab, setActiveTab] = useState<QuranTab>('mushaf');
  const [surahs, setSurahs] = useState<any[]>([]);
  const [selectedSurahNum, setSelectedSurahNum] = useState<number>(() => {
    const saved = localStorage.getItem('manara_last_surah');
    return saved ? Number(saved) || 1 : 1;
  });
  const [surahDetail, setSurahDetail] = useState<any>(null);
  const [loadingSurah, setLoadingSurah] = useState(false);

  // Reciters & Audio state
  const [reciters, setReciters] = useState<any[]>([]);
  const [riwayat, setRiwayat] = useState<string[]>([]);
  const [selectedRiwayah, setSelectedRiwayah] = useState('الكل');
  const [reciterSearch, setReciterSearch] = useState('');
  const [selectedReciterId, setSelectedReciterId] = useState<string>(
    () => localStorage.getItem('manara_last_reciter') || 'ar.alafasy'
  );
  const [favoriteReciters, setFavoriteReciters] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('manara_fav_reciters') || '["ar.alafasy"]');
    } catch {
      return ['ar.alafasy'];
    }
  });
  const [playlists, setPlaylists] = useState<Array<{ id: string; name: string; surahs: number[] }>>(() => {
    try {
      return JSON.parse(localStorage.getItem('manara_quran_playlists') || '[{"id":"pl_1","name":"سور الصباح والمساء","surahs":[1,36,67,112,113,114]}]');
    } catch {
      return [];
    }
  });

  // Playback Controls
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playMode, setPlayMode] = useState<'ayah' | 'surah'>('ayah');
  const [activeAyahIndex, setActiveAyahIndex] = useState<number>(() => {
    const saved = localStorage.getItem('manara_last_ayah_idx');
    return saved ? Number(saved) || 0 : 0;
  });
  const [repeatSingleAyah, setRepeatSingleAyah] = useState(false);
  const [rangeStart, setRangeStart] = useState<number>(1);
  const [rangeEnd, setRangeEnd] = useState<number>(7);
  const [rangeRepeatActive, setRangeRepeatActive] = useState(false);
  const [rangeRepeatCount, setRangeRepeatCount] = useState(3);
  const [rangeLoopCounter, setRangeLoopCounter] = useState(0);
  const [autoAdvanceSurah, setAutoAdvanceSurah] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);

  // Search & Index state
  const [indexMode, setIndexMode] = useState<'surah' | 'juz' | 'hizb'>('surah');
  const [surahFilter, setSurahFilter] = useState('');
  const [quranSearchQuery, setQuranSearchQuery] = useState('');
  const [quranSearchResults, setQuranSearchResults] = useState<any[]>([]);
  const [searchingQuran, setSearchingQuran] = useState(false);

  // Tafsir & Sciences state
  const [selectedAyahForStudy, setSelectedAyahForStudy] = useState<any>(null);
  const [tafsirs, setTafsirs] = useState<any[]>([]);
  const [loadingTafsir, setLoadingTafsir] = useState(false);
  const [ayahAnalysisMode, setAyahAnalysisMode] = useState<'meanings' | 'asbab' | 'irab' | 'tadabbur'>('meanings');
  const [ayahAnalysisText, setAyahAnalysisText] = useState('');
  const [loadingAnalysis, setLoadingAnalysis] = useState(false);
  const [sciences, setSciences] = useState<any>(null);

  // Hifz & Wird & Audio Recognition
  const [dailyTargetAyahs, setDailyTargetAyahs] = useState<number>(() => Number(localStorage.getItem('manara_wird_target')) || 20);
  const [completedTodayAyahs, setCompletedTodayAyahs] = useState<number>(() => Number(localStorage.getItem('manara_wird_done')) || 0);
  const [wirdReminderTime, setWirdReminderTime] = useState<string>(() => localStorage.getItem('manara_wird_time') || '06:00');
  const [memorizedSurahs, setMemorizedSurahs] = useState<number[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('manara_memorized_surahs') || '[1, 112, 113, 114]');
    } catch {
      return [1];
    }
  });
  const [bookmarks, setBookmarks] = useState<Array<{ surah: number; ayah: number; text: string }>>(() => {
    try {
      return JSON.parse(localStorage.getItem('manara_quran_bookmarks') || '[]');
    } catch {
      return [];
    }
  });

  // Hifz interactive tests (Complete Ayah + Order Ayahs)
  const [hifzQuizMode, setHifzQuizMode] = useState<'complete' | 'order'>('complete');
  const [completeBlankWord, setCompleteBlankWord] = useState('');
  const [completePromptText, setCompletePromptText] = useState('');
  const [completeGuess, setCompleteGuess] = useState('');
  const [completeFeedback, setCompleteFeedback] = useState('');
  const [orderShuffledAyahs, setOrderShuffledAyahs] = useState<any[]>([]);
  const [orderSelectedIds, setOrderSelectedIds] = useState<number[]>([]);
  const [orderFeedback, setOrderFeedback] = useState('');

  // Audio Recognition (Feature #47)
  const [isRecording, setIsRecording] = useState(false);
  const [recognitionResult, setRecognitionResult] = useState<{ transcript: string; matches: any[] } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const [statusMessage, setStatusMessage] = useState('');

  // Load initial catalogs
  useEffect(() => {
    apiFetch('/api/quran/surahs', { cacheTtlMs: 3600000 })
      .then((res) => setSurahs(res.surahs || []))
      .catch(() => {});
    apiFetch('/api/quran/reciters', { cacheTtlMs: 3600000 })
      .then((res) => {
        setReciters(res.reciters || []);
        setRiwayat(['الكل', ...(res.riwayat || [])]);
      })
      .catch(() => {});
    apiFetch('/api/quran/sciences', { cacheTtlMs: 3600000 })
      .then((res) => setSciences(res))
      .catch(() => {});
  }, []);

  // Load Firestore Quran Progress when signed in
  useEffect(() => {
    if (!user?.uid || !hasVerifiedFirebaseAuth()) return;
    fetchQuranProgressFromFirestore(user.uid)
      .then((d) => {
        if (!d) return;
        if (d.lastSurah) setSelectedSurahNum(d.lastSurah);
        if (d.lastAyah) setActiveAyahIndex(Math.max(0, Number(d.lastAyah) - 1));
        if (d.lastReciterId) setSelectedReciterId(d.lastReciterId);
        if (Array.isArray(d.favoriteReciters)) setFavoriteReciters(d.favoriteReciters);
        if (Array.isArray(d.memorizedSurahs)) setMemorizedSurahs(d.memorizedSurahs);
        if (Array.isArray(d.playlists) && d.playlists.length > 0) setPlaylists(d.playlists);
        if (Array.isArray(d.bookmarks) && d.bookmarks.length > 0) setBookmarks(d.bookmarks);
        if (d.dailyTargetAyahs) setDailyTargetAyahs(d.dailyTargetAyahs);
        if (typeof d.completedTodayAyahs === 'number') setCompletedTodayAyahs(d.completedTodayAyahs);
      })
      .catch(() => {});
  }, [user?.uid]);

  const syncQuranProgress = useCallback(
    async (
      patch: Partial<{
        lastSurah: number;
        lastAyah: number;
        lastReciterId: string;
        dailyTargetAyahs: number;
        completedTodayAyahs: number;
        memorizedSurahs: number[];
        favoriteReciters: string[];
        playlists: any[];
        bookmarks: any[];
      }>
    ) => {
      localStorage.setItem('manara_last_surah', String(patch.lastSurah ?? selectedSurahNum));
      localStorage.setItem('manara_last_reciter', patch.lastReciterId ?? selectedReciterId);
      if (!user?.uid || user.uid.startsWith('usr_') || !hasVerifiedFirebaseAuth()) return;
      try {
        await syncQuranProgressToFirestore(user.uid, {
          lastSurah: patch.lastSurah ?? selectedSurahNum,
          lastAyah: patch.lastAyah ?? activeAyahIndex + 1,
          lastReciterId: patch.lastReciterId ?? selectedReciterId,
          favoriteReciters: patch.favoriteReciters ?? favoriteReciters,
          playlists: patch.playlists ?? playlists,
          dailyTargetAyahs: patch.dailyTargetAyahs ?? dailyTargetAyahs,
          completedTodayAyahs: patch.completedTodayAyahs ?? completedTodayAyahs,
          memorizedSurahs: patch.memorizedSurahs ?? memorizedSurahs,
          bookmarks: patch.bookmarks ?? bookmarks,
        });
      } catch {
        // Non-blocking sync
      }
    },
    [
      user?.uid,
      selectedSurahNum,
      activeAyahIndex,
      selectedReciterId,
      favoriteReciters,
      playlists,
      dailyTargetAyahs,
      completedTodayAyahs,
      memorizedSurahs,
      bookmarks,
    ]
  );

  // Load selected Surah
  useEffect(() => {
    let active = true;
    setLoadingSurah(true);
    apiFetch(`/api/quran/surah/${selectedSurahNum}?reciter=${encodeURIComponent(selectedReciterId)}`, {
      cacheTtlMs: 600000,
    })
      .then((res) => {
        if (!active) return;
        setSurahDetail(res.surah);
        setRangeStart(1);
        setRangeEnd(Math.min(7, res.surah?.numberOfAyahs || 7));
        if (res.surah?.ayahs?.length) {
          setSelectedAyahForStudy(res.surah.ayahs[0]);
        }
      })
      .catch((err) => {
        if (active) setStatusMessage(err.message);
      })
      .finally(() => {
        if (active) setLoadingSurah(false);
      });
    return () => {
      active = false;
    };
  }, [selectedSurahNum, selectedReciterId]);

  // Keep playback rate synced
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Background MediaSession API support
  useEffect(() => {
    if ('mediaSession' in navigator && surahDetail) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${surahDetail.name} - آية ${activeAyahIndex + 1}`,
        artist: surahDetail.reciter?.name || 'القرآن الكريم',
        album: 'مصحف منصة المنارة',
      });
    }
  }, [surahDetail, activeAyahIndex]);

  const playAyahAt = useCallback(
    (index: number) => {
      if (!surahDetail?.ayahs?.[index]) return;
      setPlayMode('ayah');
      setActiveAyahIndex(index);
      localStorage.setItem('manara_last_ayah_idx', String(index));
      const ayah = surahDetail.ayahs[index];
      setSelectedAyahForStudy(ayah);
      if (audioRef.current && ayah.audioUrl) {
        audioRef.current.src = ayah.audioUrl;
        audioRef.current.playbackRate = playbackRate;
        audioRef.current.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
      }
      syncQuranProgress({ lastSurah: surahDetail.number, lastAyah: ayah.numberInSurah });
    },
    [surahDetail, playbackRate, syncQuranProgress]
  );

  const playFullSurah = () => {
    if (!surahDetail?.fullSurahAudioUrl || !audioRef.current) return;
    setPlayMode('surah');
    audioRef.current.src = surahDetail.fullSurahAudioUrl;
    audioRef.current.playbackRate = playbackRate;
    audioRef.current.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    syncQuranProgress({ lastSurah: surahDetail.number, lastAyah: 1 });
  };

  const togglePlayPause = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else if (audioRef.current.src) {
      audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      playAyahAt(activeAyahIndex);
    }
  };

  const handleAudioEnded = () => {
    if (playMode === 'surah') {
      if (autoAdvanceSurah && selectedSurahNum < 114) {
        setSelectedSurahNum((s) => s + 1);
      } else {
        setIsPlaying(false);
      }
      return;
    }

    if (repeatSingleAyah) {
      playAyahAt(activeAyahIndex);
      return;
    }

    const ayahs = surahDetail?.ayahs || [];
    const currentNum = activeAyahIndex + 1;

    if (rangeRepeatActive) {
      if (currentNum < rangeEnd && activeAyahIndex + 1 < ayahs.length) {
        playAyahAt(activeAyahIndex + 1);
        return;
      }
      if (rangeLoopCounter + 1 < rangeRepeatCount) {
        setRangeLoopCounter((c) => c + 1);
        playAyahAt(Math.max(0, rangeStart - 1));
        return;
      }
      setRangeLoopCounter(0);
    }

    if (activeAyahIndex + 1 < ayahs.length) {
      playAyahAt(activeAyahIndex + 1);
    } else if (autoAdvanceSurah && selectedSurahNum < 114) {
      setActiveAyahIndex(0);
      setSelectedSurahNum((s) => s + 1);
    } else {
      setIsPlaying(false);
    }
  };

  // Load Tafsir Comparison for selected ayah
  const loadTafsirs = async (surah: number, ayah: number) => {
    setLoadingTafsir(true);
    try {
      const res = await apiFetch(`/api/quran/tafsir/${surah}/${ayah}`, { cacheTtlMs: 3600000 });
      setTafsirs(res.tafsirs || []);
    } catch (err: any) {
      setStatusMessage(err.message);
    } finally {
      setLoadingTafsir(false);
    }
  };

  const runAyahAnalysis = async (mode: 'meanings' | 'asbab' | 'irab' | 'tadabbur') => {
    if (!selectedAyahForStudy || !surahDetail) return;
    setAyahAnalysisMode(mode);
    setLoadingAnalysis(true);
    try {
      const res = await apiFetch('/api/quran/ayah-analysis', {
        method: 'POST',
        body: JSON.stringify({
          surahName: surahDetail.name,
          surahNumber: surahDetail.number,
          ayahNumber: selectedAyahForStudy.numberInSurah,
          ayahText: selectedAyahForStudy.text,
          mode,
        }),
      });
      setAyahAnalysisText(res.analysis || '');
    } catch (err: any) {
      setAyahAnalysisText(err.message);
    } finally {
      setLoadingAnalysis(false);
    }
  };

  const handleQuranSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (quranSearchQuery.trim().length < 2) return;
    setSearchingQuran(true);
    try {
      const res = await apiFetch(`/api/quran/search?q=${encodeURIComponent(quranSearchQuery.trim())}`);
      setQuranSearchResults(res.matches || []);
    } catch (err: any) {
      setStatusMessage(err.message);
    } finally {
      setSearchingQuran(false);
    }
  };

  // Setup Hifz Interactive Quizzes from actual Surah Ayahs
  const generateHifzTest = () => {
    const ayahs = surahDetail?.ayahs || [];
    if (ayahs.length < 3) return;
    const pick = ayahs[Math.floor(Math.random() * ayahs.length)];
    const words = pick.text.split(/\s+/).filter((w: string) => w.length > 2);
    if (words.length >= 3) {
      const idx = Math.floor(words.length / 2);
      const hidden = words[idx];
      const prompt = words.map((w: string, i: number) => (i === idx ? '______' : w)).join(' ');
      setCompleteBlankWord(hidden);
      setCompletePromptText(`${prompt} (${surahDetail.name}: ${pick.numberInSurah})`);
      setCompleteGuess('');
      setCompleteFeedback('');
    }
    const maxStart = Math.max(0, ayahs.length - 4);
    const sliceStart = Math.floor(Math.random() * (maxStart + 1));
    const subset = ayahs.slice(sliceStart, sliceStart + Math.min(4, ayahs.length));
    const shuffled = [...subset].sort(() => Math.random() - 0.5);
    setOrderShuffledAyahs(shuffled);
    setOrderSelectedIds([]);
    setOrderFeedback('');
  };

  useEffect(() => {
    if (activeTab === 'hifz' && surahDetail?.ayahs?.length) {
      generateHifzTest();
    }
  }, [activeTab, surahDetail?.number]);

  const toggleFavoriteReciter = (id: string) => {
    const next = favoriteReciters.includes(id)
      ? favoriteReciters.filter((x) => x !== id)
      : [...favoriteReciters, id];
    setFavoriteReciters(next);
    localStorage.setItem('manara_fav_reciters', JSON.stringify(next));
    syncQuranProgress({ favoriteReciters: next });
  };

  const toggleMemorizedSurah = (num: number) => {
    const next = memorizedSurahs.includes(num)
      ? memorizedSurahs.filter((x) => x !== num)
      : [...memorizedSurahs, num];
    setMemorizedSurahs(next);
    localStorage.setItem('manara_memorized_surahs', JSON.stringify(next));
    syncQuranProgress({ memorizedSurahs: next });
  };

  const addBookmark = (ayah: any) => {
    if (!surahDetail) return;
    const next = [{ surah: surahDetail.number, ayah: ayah.numberInSurah, text: `${surahDetail.name} (${ayah.numberInSurah})` }, ...bookmarks.slice(0, 29)];
    setBookmarks(next);
    localStorage.setItem('manara_quran_bookmarks', JSON.stringify(next));
    setStatusMessage('تم حفظ موضع التلاوة في المفضلة.');
  };

  // Audio Recognition recording
  const toggleAudioRecognition = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const recordedMime = String(mr.mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: recordedMime });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64 = String(reader.result || '').split(',')[1] || '';
          try {
            const res = await apiFetch('/api/quran/recognize', {
              method: 'POST',
              body: JSON.stringify({ audioBase64: base64, mimeType: recordedMime }),
            });
            setRecognitionResult(res);
          } catch (err: any) {
            setStatusMessage(err.message);
          }
        };
        reader.readAsDataURL(blob);
      };
      mr.start();
      mediaRecorderRef.current = mr;
      setIsRecording(true);
    } catch {
      setStatusMessage('يرجى السماح بالوصول إلى الميكروفون للتعرف على التلاوة.');
    }
  };

  const filteredSurahs = useMemo(() => {
    const q = surahFilter.trim();
    if (!q) return surahs;
    return surahs.filter((s) => s.name.includes(q) || s.englishName.toLowerCase().includes(q.toLowerCase()) || String(s.number) === q);
  }, [surahs, surahFilter]);

  const filteredReciters = useMemo(() => {
    return reciters.filter((r) => {
      const okRiw = selectedRiwayah === 'الكل' || r.riwayah === selectedRiwayah;
      const okQ = !reciterSearch.trim() || r.name.includes(reciterSearch.trim()) || r.riwayah.includes(reciterSearch.trim());
      return okRiw && okQ;
    });
  }, [reciters, selectedRiwayah, reciterSearch]);

  return (
    <div className="min-h-screen bg-[#F5F5F2] dark:bg-[#090B0E] text-[#11151B] dark:text-[#F2F2ED] pb-14 transition-colors">
      <audio ref={audioRef} onEnded={handleAudioEnded} onPause={() => setIsPlaying(false)} onPlay={() => setIsPlaying(true)} />

      {/* Architectural Sanctuary Editorial Header */}
      <div className="border-b border-[#E2E2DC] dark:border-white/[0.08] bg-[#FAFAF8] dark:bg-[#0D1016]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-4">
          <div className="relative overflow-hidden rounded-[22px] border border-[#DCDCD5] dark:border-white/10 bg-[#090B0E] min-h-[190px] sm:min-h-[215px] flex items-end">
            <img
              src={atelierQuranSanctuaryImg}
              alt="رواق القرآن الكريم والعلوم الإسلامية"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover object-center opacity-75"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090B0E]/95 via-[#090B0E]/55 to-[#090B0E]/20" />
            <div className="absolute inset-0 bg-gradient-to-l from-[#090B0E]/85 via-[#090B0E]/35 to-transparent" />

            <div className="relative z-10 w-full p-5 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
              <div className="space-y-2 max-w-2xl">
                <div className="text-[11px] font-semibold tracking-wide text-[#E7C677]">
                  رواق التلاوة والتدبر · المصحف العثماني الكامل
                </div>
                <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-[#F7F7F4] font-quran [text-wrap:balance] leading-snug">
                  القرآن الكريم والعلوم الإسلامية
                </h1>
                <p className="text-xs sm:text-sm text-[#D6DBD9] leading-relaxed max-w-xl">
                  قراءة هادئة بخط المصحف، تلاوات خاشعة لأبرز القراء، تفاسير موثوقة، أذكار يومية، وخطط حفظ متدرجة.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  onClick={toggleAudioRecognition}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                    isRecording
                      ? 'bg-rose-600 text-white'
                      : 'bg-[#C89B3C] text-[#141006] hover:bg-[#D8AD50]'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  {isRecording ? 'إيقاف والتعرّف على الآية' : 'تعرّف على الآية بالصوت'}
                </button>
                <button
                  onClick={() => onOpenAiWithContext('quran', selectedAyahForStudy ? `${surahDetail?.name} (${selectedAyahForStudy.numberInSurah}): ${selectedAyahForStudy.text}` : '')}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold bg-[#0F766E] text-white hover:bg-[#14B8A6] hover:text-[#04211D] flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  مساعد التفسير
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1 overflow-x-auto">
          {[
            { id: 'mushaf', label: 'المصحف العثماني', icon: BookOpen },
            { id: 'reciters', label: 'القراء والروايات', icon: ListMusic },
            { id: 'tafsir', label: 'التفاسير والإعراب', icon: Search },
            { id: 'sciences', label: 'التدبر والموضوعي', icon: Bookmark },
            { id: 'hifz', label: 'خطة الحفظ والورد', icon: CheckCircle2 },
            { id: 'calendar', label: 'التقويم الهجري', icon: Calendar },
            { id: 'adhkar', label: 'الأذكار والمسبحة', icon: Heart },
            { id: 'hadith', label: 'الأحاديث النبوية', icon: ScrollText },
            { id: 'seerah', label: 'السيرة النبوية', icon: History },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as QuranTab)}
                className={`px-3.5 py-3 border-b-2 text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#0F766E] dark:border-[#C89B3C] text-[#0F766E] dark:text-[#E7C677]'
                    : 'border-transparent text-[#5A626E] dark:text-[#9CA3AF] hover:text-[#11151B] dark:hover:text-white'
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
        {statusMessage && (
          <div className="bg-emerald-50 dark:bg-[#0B4F37] border border-[#C89B3C]/40 rounded-xl px-4 py-2.5 text-sm flex items-center justify-between">
            <span>{statusMessage}</span>
            <button onClick={() => setStatusMessage('')} className="text-xs text-[#8A6708] dark:text-[#C89B3C] underline">إغلاق</button>
          </div>
        )}

        {recognitionResult && (
          <div className="bg-white dark:bg-[#083D2A] border border-[#C89B3C]/40 rounded-2xl p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-[#8A6708] dark:text-[#E7C677]">نتيجة التعرف الصوتي على التلاوة</h3>
              <button onClick={() => setRecognitionResult(null)} className="text-xs text-[#0B4F37] dark:text-emerald-200">إغلاق</button>
            </div>
            <p className="text-sm text-slate-700 dark:text-emerald-100">النص الملتقط: «{recognitionResult.transcript}»</p>
            <div className="grid sm:grid-cols-2 gap-2">
              {recognitionResult.matches.map((m, i) => (
                <button
                  key={i}
                  onClick={() => {
                    setSelectedSurahNum(m.surahNumber);
                    setActiveAyahIndex(m.numberInSurah - 1);
                    setActiveTab('mushaf');
                  }}
                  className="text-right p-3 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/25 hover:border-[#C89B3C]"
                >
                  <div className="text-xs text-[#8A6708] dark:text-[#C89B3C] font-semibold">{m.surahName} · الآية {m.numberInSurah}</div>
                  <div className="text-sm font-quran text-[#0F766E] dark:text-white mt-1 line-clamp-2">{m.text}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Persistent Audio Player Bar */}
        <div className="bg-white dark:bg-[#073726] border border-[#C89B3C]/35 dark:border-[#C89B3C]/30 rounded-2xl p-4 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                onClick={togglePlayPause}
                className="w-11 h-11 rounded-full bg-[#C89B3C] text-[#090B0E] flex items-center justify-center hover:bg-[#e5c14f] shrink-0"
                aria-label="تشغيل أو إيقاف"
              >
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              </button>
              <div>
                <div className="font-bold text-[#0F766E] dark:text-white text-sm sm:text-base">
                  {surahDetail?.name || 'سورة الفاتحة'}
                  <span className="text-[#C89B3C] mx-2">·</span>
                  <span className="text-xs text-[#0B4F37] dark:text-emerald-200">
                    {playMode === 'surah' ? 'تشغيل السورة كاملة' : `الآية ${activeAyahIndex + 1}`}
                  </span>
                </div>
                <div className="text-xs text-slate-600 dark:text-emerald-200/80">
                  القارئ: {surahDetail?.reciter?.name || 'مشاري العفاسي'} · {surahDetail?.reciter?.riwayah || 'حفص عن عاصم'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => playAyahAt(Math.max(0, activeAyahIndex - 1))}
                className="p-2 rounded-lg bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 hover:border-[#C89B3C]"
                title="الآية السابقة"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <button
                onClick={() => playAyahAt(Math.min((surahDetail?.ayahs?.length || 1) - 1, activeAyahIndex + 1))}
                className="p-2 rounded-lg bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 hover:border-[#C89B3C]"
                title="الآية التالية"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                onClick={playFullSurah}
                className="px-3 py-2 rounded-lg bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/40 text-xs font-semibold text-[#8A6708] dark:text-[#E7C677] hover:bg-[#EFE4C4] dark:hover:bg-[#0A4630] whitespace-nowrap"
              >
                تشغيل السورة كاملة
              </button>
              <button
                onClick={() => setRepeatSingleAyah((v) => !v)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border ${
                  repeatSingleAyah ? 'bg-[#C89B3C] text-[#090B0E] border-[#C89B3C]' : 'bg-[#FAF6EC] dark:bg-[#090B0E] text-[#0F766E] dark:text-emerald-100 border-[#C89B3C]/35 dark:border-[#C89B3C]/25'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
                تكرار الآية
              </button>
              <select
                value={playbackRate}
                onChange={(e) => setPlaybackRate(Number(e.target.value))}
                className="px-2.5 py-2 rounded-lg bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 text-xs text-[#0F766E] dark:text-white font-mono-num"
                aria-label="سرعة التلاوة"
              >
                <option value={0.75}>0.75x</option>
                <option value={1}>1.0x</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.5x</option>
                <option value={2}>2.0x</option>
              </select>
              {surahDetail?.fullSurahAudioUrl && (
                <a
                  href={surahDetail.fullSurahAudioUrl}
                  target="_blank"
                  rel="noreferrer"
                  download
                  className="px-3 py-2 rounded-lg bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 text-xs text-[#0F766E] dark:text-emerald-100 hover:border-[#C89B3C] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  تحميل التلاوة
                </a>
              )}
            </div>
          </div>

          {/* Range Repeat & Auto Advance Controls */}
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#C89B3C]/20 text-xs text-[#0B4F37] dark:text-emerald-100">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={rangeRepeatActive}
                onChange={(e) => setRangeRepeatActive(e.target.checked)}
                className="accent-[#C89B3C]"
              />
              تكرار نطاق آيات:
            </label>
            <div className="flex items-center gap-1.5">
              <span>من</span>
              <input
                type="number"
                min={1}
                max={surahDetail?.numberOfAyahs || 286}
                value={rangeStart}
                onChange={(e) => setRangeStart(Number(e.target.value))}
                className="w-14 px-2 py-1 rounded bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 font-mono-num"
              />
              <span>إلى</span>
              <input
                type="number"
                min={rangeStart}
                max={surahDetail?.numberOfAyahs || 286}
                value={rangeEnd}
                onChange={(e) => setRangeEnd(Number(e.target.value))}
                className="w-14 px-2 py-1 rounded bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 font-mono-num"
              />
              <span>عدد التكرار</span>
              <input
                type="number"
                min={1}
                max={50}
                value={rangeRepeatCount}
                onChange={(e) => setRangeRepeatCount(Number(e.target.value))}
                className="w-14 px-2 py-1 rounded bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 font-mono-num"
              />
            </div>
            <label className="flex items-center gap-1.5 cursor-pointer mr-auto">
              <input
                type="checkbox"
                checked={autoAdvanceSurah}
                onChange={(e) => setAutoAdvanceSurah(e.target.checked)}
                className="accent-[#C89B3C]"
              />
              انتقال تلقائي للسورة التالية
            </label>
          </div>
        </div>

        {/* TAB 1: MUSHAF & INDEXES & SEARCH */}
        {activeTab === 'mushaf' && (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Sidebar: Surahs / Juz / Hizb Index & Quran Search */}
            <div className="lg:col-span-4 space-y-4">
              {/* Search inside Quran */}
              <form onSubmit={handleQuranSearch} className="bg-white dark:bg-[#073726] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 rounded-2xl p-4 space-y-3 shadow-sm">
                <div className="text-sm font-bold text-[#8A6708] dark:text-[#E7C677]">البحث داخل المصحف (بآية أو جزء منها)</div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={quranSearchQuery}
                    onChange={(e) => setQuranSearchQuery(e.target.value)}
                    placeholder="اكتب كلمة أو جزءاً من آية..."
                    className="flex-1 px-3 py-2 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 text-sm text-[#0F766E] dark:text-white placeholder-slate-400 dark:placeholder-emerald-200/50"
                  />
                  <button
                    type="submit"
                    disabled={searchingQuran}
                    className="px-4 py-2 rounded-xl bg-[#C89B3C] text-[#090B0E] text-xs font-bold whitespace-nowrap"
                  >
                    {searchingQuran ? 'بحث...' : 'بحث'}
                  </button>
                </div>
                {quranSearchResults.length > 0 && (
                  <div className="max-h-52 overflow-y-auto space-y-2 pt-2 border-t border-[#C89B3C]/20">
                    {quranSearchResults.map((m, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setSelectedSurahNum(m.surahNumber);
                          setActiveAyahIndex(m.numberInSurah - 1);
                        }}
                        className="w-full text-right p-2.5 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] hover:bg-[#EFE4C4] dark:hover:bg-[#0B4F37] text-xs space-y-1"
                      >
                        <div className="text-[#8A6708] dark:text-[#C89B3C] font-semibold">{m.surahName} · آية {m.numberInSurah}</div>
                        <div className="font-quran text-sm text-[#0F766E] dark:text-white">{m.text}</div>
                      </button>
                    ))}
                  </div>
                )}
              </form>

              {/* Index Switcher: Surahs / Juz / Hizb */}
              <div className="bg-white dark:bg-[#073726] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 rounded-2xl p-4 space-y-3 shadow-sm">
                <div className="flex items-center gap-1 p-1 bg-[#FAF6EC] dark:bg-[#090B0E] rounded-xl">
                  {[
                    { id: 'surah', label: 'فهرس السور (114)' },
                    { id: 'juz', label: 'الأجزاء (30)' },
                    { id: 'hizb', label: 'الأحزاب (60)' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      onClick={() => setIndexMode(m.id as any)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        indexMode === m.id ? 'bg-[#C89B3C] text-[#090B0E]' : 'text-[#0B4F37] dark:text-emerald-100 hover:text-[#0F766E] dark:hover:text-white'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {indexMode === 'surah' && (
                  <>
                    <input
                      type="text"
                      value={surahFilter}
                      onChange={(e) => setSurahFilter(e.target.value)}
                      placeholder="تصفية السور بالاسم أو الرقم..."
                      className="w-full px-3 py-2 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 text-xs text-[#0F766E] dark:text-white"
                    />
                    <div className="max-h-[420px] overflow-y-auto space-y-1.5 pr-1">
                      {filteredSurahs.map((s) => (
                        <button
                          key={s.number}
                          onClick={() => {
                            setSelectedSurahNum(s.number);
                            setActiveAyahIndex(0);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-right transition-colors ${
                            selectedSurahNum === s.number
                              ? 'bg-[#C89B3C] text-[#090B0E] font-bold'
                              : 'bg-[#FAF6EC] dark:bg-[#090B0E]/60 hover:bg-[#EFE4C4] dark:hover:bg-[#0B4F37] text-[#0F766E] dark:text-white'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono-num text-xs w-7 h-7 rounded-lg bg-black/10 dark:bg-black/20 flex items-center justify-center">
                              {s.number}
                            </span>
                            <span className="font-quran text-base">{s.name}</span>
                          </div>
                          <span className="text-[11px] opacity-80">
                            {s.revelationType === 'Meccan' ? 'مكية' : 'مدنية'} · {s.numberOfAyahs} آية
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {indexMode === 'juz' && (
                  <div className="grid grid-cols-3 gap-2 max-h-[420px] overflow-y-auto">
                    {JUZ_START_MAP.map((item) => (
                      <button
                        key={item.juz}
                        onClick={() => {
                          setSelectedSurahNum(item.surah);
                          setActiveAyahIndex(Math.max(0, item.ayah - 1));
                        }}
                        className="p-2.5 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 hover:border-[#C89B3C] text-xs font-semibold text-center"
                      >
                        <div>الجزء {item.juz}</div>
                        <div className="text-[10px] text-[#8A6708] dark:text-[#C89B3C] truncate">{item.name}</div>
                      </button>
                    ))}
                  </div>
                )}

                {indexMode === 'hizb' && (
                  <div className="grid grid-cols-4 gap-2 max-h-[420px] overflow-y-auto">
                    {Array.from({ length: 60 }, (_, i) => i + 1).map((hizb) => {
                      const juzIdx = Math.floor((hizb - 1) / 2);
                      const mapped = JUZ_START_MAP[juzIdx] || JUZ_START_MAP[0];
                      return (
                        <button
                          key={hizb}
                          onClick={() => {
                            setSelectedSurahNum(mapped.surah);
                            setActiveAyahIndex(hizb % 2 === 1 ? Math.max(0, mapped.ayah - 1) : Math.max(0, mapped.ayah + 15));
                          }}
                          className="p-2 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 hover:border-[#C89B3C] text-xs font-semibold text-center"
                        >
                          حزب {hizb}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Main Mushaf Page (Uthmani Script + Sync Highlight + Actions) */}
            <div className="lg:col-span-8 bg-[#FAF6EC] text-[#1A1610] rounded-3xl border-2 border-[#C89B3C]/60 p-5 sm:p-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#C89B3C]/30">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-bold font-quran text-[#0F766E]">
                    {surahDetail?.name || 'سورة الفاتحة'}
                  </h2>
                  <div className="text-xs text-[#6B5B3E] mt-1">
                    {surahDetail?.revelationType === 'Meccan' ? 'مكية' : 'مدنية'} · عدد الآيات {surahDetail?.numberOfAyahs || 7} · الجزء {surahDetail?.ayahs?.[0]?.juz || 1}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setSelectedSurahNum((s) => Math.max(1, s - 1))}
                    disabled={selectedSurahNum <= 1}
                    className="px-3 py-1.5 rounded-lg border border-[#C89B3C]/40 text-xs font-semibold text-[#0F766E] disabled:opacity-40 flex items-center gap-1"
                  >
                    <ChevronRight className="w-4 h-4" />
                    السابقة
                  </button>
                  <button
                    onClick={() => setSelectedSurahNum((s) => Math.min(114, s + 1))}
                    disabled={selectedSurahNum >= 114}
                    className="px-3 py-1.5 rounded-lg border border-[#C89B3C]/40 text-xs font-semibold text-[#0F766E] disabled:opacity-40 flex items-center gap-1"
                  >
                    التالية
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {loadingSurah ? (
                <div className="py-16 text-center text-sm text-[#6B5B3E]">جاري تحميل الآيات بالرسم العثماني...</div>
              ) : (
                <div className="space-y-4">
                  {selectedSurahNum !== 1 && selectedSurahNum !== 9 && (
                    <div className="text-center font-quran text-2xl text-[#0F766E] py-2">
                      بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ
                    </div>
                  )}

                  <div className="space-y-3">
                    {(surahDetail?.ayahs || []).map((ayah: any, idx: number) => {
                      const isCurrent = idx === activeAyahIndex;
                      return (
                        <div
                          key={ayah.number}
                          className={`p-3.5 rounded-2xl transition-colors border ${
                            isCurrent
                              ? 'bg-[#EFE4C4] border-[#B68D2C]'
                              : 'bg-white/70 border-[#E8DFC8] hover:border-[#C89B3C]/60'
                          }`}
                        >
                          <div className="font-quran text-xl sm:text-2xl text-[#14291E] leading-[2.3]">
                            {ayah.text}{' '}
                            <span className="inline-flex items-center justify-center px-2 py-0.5 text-sm font-mono-num text-[#0F766E] bg-[#C89B3C]/25 rounded-full">
                              ﴿{ayah.numberInSurah}﴾
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-2 border-t border-[#E8DFC8] text-xs text-[#6B5B3E]">
                            <span>صفحة {ayah.page} · جزء {ayah.juz}</span>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                onClick={() => playAyahAt(idx)}
                                className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white hover:bg-[#0A5038] flex items-center gap-1"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                                استماع
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedAyahForStudy(ayah);
                                  loadTafsirs(surahDetail.number, ayah.numberInSurah);
                                  setActiveTab('tafsir');
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#EFE4C4] text-[#0F766E] font-semibold hover:bg-[#e5d4a3]"
                              >
                                التفسير والإعراب
                              </button>
                              <button
                                onClick={() => addBookmark(ayah)}
                                className="px-2 py-1 rounded-lg hover:bg-[#EFE4C4]"
                                title="حفظ في المفضلة"
                              >
                                <Bookmark className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => {
                                  const txt = `﴿${ayah.text}﴾ [${surahDetail.name}: ${ayah.numberInSurah}]`;
                                  navigator.clipboard?.writeText(txt);
                                  onShareToCommunity(txt);
                                  setStatusMessage('تم نسخ الآية ومشاركتها.');
                                }}
                                className="px-2 py-1 rounded-lg hover:bg-[#EFE4C4]"
                                title="مشاركة الآية"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: RECITERS, RIWAYAT & PLAYLISTS */}
        {activeTab === 'reciters' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-white dark:bg-[#073726] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 rounded-2xl p-5 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-[#0F766E] dark:text-white">مكتبة القراء والروايات</h2>
                <input
                  type="text"
                  value={reciterSearch}
                  onChange={(e) => setReciterSearch(e.target.value)}
                  placeholder="ابحث عن قارئ بالاسم..."
                  className="px-3 py-2 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 text-xs text-[#0F766E] dark:text-white w-60"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {riwayat.map((r) => (
                  <button
                    key={r}
                    onClick={() => setSelectedRiwayah(r)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      selectedRiwayah === r ? 'bg-[#C89B3C] text-[#090B0E]' : 'bg-[#FAF6EC] dark:bg-[#090B0E] text-[#0B4F37] dark:text-emerald-100 border border-[#C89B3C]/25'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                {filteredReciters.map((rec) => {
                  const isSel = selectedReciterId === rec.id;
                  const isFav = favoriteReciters.includes(rec.id);
                  return (
                    <div
                      key={rec.id}
                      className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${
                        isSel ? 'bg-emerald-50 dark:bg-[#0B4F37] border-[#C89B3C]' : 'bg-[#FAF6EC] dark:bg-[#090B0E] border-[#C89B3C]/25 dark:border-[#C89B3C]/20'
                      }`}
                    >
                      <div>
                        <div className="font-bold text-[#0F766E] dark:text-white text-sm">{rec.name}</div>
                        <div className="text-xs text-slate-600 dark:text-emerald-200/80 mt-0.5">{rec.riwayah} · {rec.style}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => toggleFavoriteReciter(rec.id)}
                          className={`p-2 rounded-lg ${isFav ? 'text-rose-500 dark:text-rose-400 bg-rose-100 dark:bg-rose-950/50' : 'text-slate-400 dark:text-emerald-200/60 hover:text-rose-500 dark:hover:text-white'}`}
                          title="قارئ مفضل"
                        >
                          <Heart className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          onClick={() => {
                            setSelectedReciterId(rec.id);
                            syncQuranProgress({ lastReciterId: rec.id });
                            setActiveTab('mushaf');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#C89B3C] text-[#090B0E] text-xs font-bold whitespace-nowrap"
                        >
                          {isSel ? 'مختار' : 'استماع'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-4 space-y-4">
              <div className="bg-white dark:bg-[#073726] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 rounded-2xl p-5 space-y-3 shadow-sm">
                <h3 className="font-bold text-[#8A6708] dark:text-[#E7C677]">قوائم التشغيل القرآنية</h3>
                <button
                  onClick={() => {
                    const name = `قائمة تلاوة (${surahDetail?.name || 'مختارة'})`;
                    const next = [{ id: `pl_${Date.now()}`, name, surahs: [selectedSurahNum, 1, 112] }, ...playlists];
                    setPlaylists(next);
                    localStorage.setItem('manara_quran_playlists', JSON.stringify(next));
                  }}
                  className="w-full py-2 rounded-xl bg-[#C89B3C] text-[#090B0E] text-xs font-bold"
                >
                  + إنشاء قائمة تشغيل من السورة الحالية
                </button>
                <div className="space-y-2">
                  {playlists.map((pl) => (
                    <div key={pl.id} className="p-3 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/25 space-y-2">
                      <div className="font-semibold text-sm text-[#0F766E] dark:text-white">{pl.name}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {pl.surahs.map((sNum) => (
                          <button
                            key={sNum}
                            onClick={() => {
                              setSelectedSurahNum(sNum);
                              setActiveTab('mushaf');
                            }}
                            className="px-2 py-1 rounded bg-emerald-100 dark:bg-[#0B4F37] text-xs text-[#0F766E] dark:text-[#E7C677] font-semibold"
                          >
                            سورة {sNum}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white dark:bg-[#073726] border border-[#C89B3C]/35 dark:border-[#C89B3C]/25 rounded-2xl p-5 space-y-3 shadow-sm">
                <h3 className="font-bold text-[#8A6708] dark:text-[#E7C677]">مواضع الحفظ المفضلة (Bookmarks)</h3>
                {bookmarks.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-emerald-200/70">لم تحفظ مواضع بعد. اضغط على أيقونة العلامة بجانب أي آية.</p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {bookmarks.map((b, i) => (
                      <button
                        key={i}
                        onClick={() => {
                          setSelectedSurahNum(b.surah);
                          setActiveAyahIndex(b.ayah - 1);
                          setActiveTab('mushaf');
                        }}
                        className="w-full text-right p-2.5 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] hover:bg-[#EFE4C4] dark:hover:bg-[#0B4F37] text-xs text-[#0F766E] dark:text-white"
                      >
                        {b.text}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: TAFSIR COMPARISON, MEANINGS, ASBAB AL-NUZUL, I'RAB */}
        {activeTab === 'tafsir' && (
          <div className="space-y-6">
            <div className="bg-white dark:bg-[#073726] border border-[#C89B3C]/35 dark:border-[#C89B3C]/30 rounded-2xl p-5 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-[#8A6708] dark:text-[#C89B3C] font-bold">الآية المختارة للدراسة</div>
                  <div className="font-quran text-2xl text-[#0F766E] dark:text-white mt-1">
                    {selectedAyahForStudy?.text || 'اختر آية من المصحف'}
                  </div>
                </div>
                {selectedAyahForStudy && surahDetail && (
                  <button
                    onClick={() => loadTafsirs(surahDetail.number, selectedAyahForStudy.numberInSurah)}
                    className="px-4 py-2 rounded-xl bg-[#C89B3C] text-[#090B0E] text-xs font-bold"
                  >
                    تحديث مقارنة التفاسير
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-[#C89B3C]/20">
                {[
                  { id: 'meanings', label: 'معاني الكلمات القرآنية' },
                  { id: 'asbab', label: 'أسباب النزول مع المصادر' },
                  { id: 'irab', label: 'إعراب الآية المفصل' },
                  { id: 'tadabbur', label: 'الوقفات التدبرية' },
                ].map((m) => (
                  <button
                    key={m.id}
                    onClick={() => runAyahAnalysis(m.id as any)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
                      ayahAnalysisMode === m.id && ayahAnalysisText
                        ? 'bg-[#C89B3C] text-[#090B0E]'
                        : 'bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/30 text-[#0F766E] dark:text-emerald-100 hover:border-[#C89B3C]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {(loadingAnalysis || ayahAnalysisText) && (
                <div className="p-4 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/25 text-sm leading-relaxed text-[#0B2E1E] dark:text-emerald-50 whitespace-pre-wrap">
                  {loadingAnalysis ? 'جاري استخراج التحليل العلمي من المصادر المعتبرة...' : ayahAnalysisText}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="text-lg font-bold text-[#8A6708] dark:text-[#E7C677]">مقارنة التفاسير المعتمدة (ابن كثير · الطبري · السعدي · القرطبي · الميسر)</h3>
              {loadingTafsir ? (
                <div className="p-8 text-center text-sm bg-white dark:bg-[#073726] rounded-2xl border border-[#C89B3C]/25">جاري جلب التفاسير الخمسة...</div>
              ) : tafsirs.length === 0 ? (
                <div className="p-6 bg-white dark:bg-[#073726] rounded-2xl border border-[#C89B3C]/30 text-sm text-[#0B2E1E] dark:text-emerald-100 flex items-center justify-between">
                  <span>اضغط «عرض التفاسير» لجلب أقوال المفسرين الخمسة للآية الحالية.</span>
                  <button
                    onClick={() => surahDetail && selectedAyahForStudy && loadTafsirs(surahDetail.number, selectedAyahForStudy.numberInSurah)}
                    className="px-4 py-2 rounded-xl bg-[#C89B3C] text-[#090B0E] text-xs font-bold"
                  >
                    عرض التفاسير الآن
                  </button>
                </div>
              ) : (
                <div className="grid md:grid-cols-2 gap-4">
                  {tafsirs.map((tf) => (
                    <div key={tf.id} className="bg-white dark:bg-[#073726] border border-[#C89B3C]/30 dark:border-[#C89B3C]/25 rounded-2xl p-5 space-y-2 shadow-sm">
                      <div className="flex items-center justify-between border-b border-[#C89B3C]/20 pb-2">
                        <span className="font-bold text-[#8A6708] dark:text-[#E7C677]">{tf.name}</span>
                        <span className="text-xs text-slate-500 dark:text-emerald-200/80">{tf.author}</span>
                      </div>
                      <p className="text-sm leading-relaxed text-slate-700 dark:text-emerald-50">{tf.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: ISLAMIC SCIENCES (WAQF, THEMATIC, AHKAM, PROPHETS, MUTASHABIHAT, QIRAAT) */}
        {activeTab === 'sciences' && sciences && (
          <div className="space-y-6">
            {/* Waqf Signs */}
            <div className="bg-white dark:bg-[#073726] border border-[#C89B3C]/30 dark:border-[#C89B3C]/25 rounded-2xl p-5 space-y-4 shadow-sm">
              <h2 className="text-lg font-bold text-[#8A6708] dark:text-[#E7C677]">علامات الوقف والابتداء في المصحف</h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {sciences.waqfSigns.map((w: any, i: number) => (
                  <div key={i} className="p-4 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/25 dark:border-[#C89B3C]/20 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#0F766E] dark:text-white">{w.name}</span>
                      <span className="text-xl font-quran text-[#8A6708] dark:text-[#C89B3C] px-2 bg-amber-100 dark:bg-[#0B4F37] rounded">{w.symbol}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-emerald-100/90 leading-relaxed">{w.meaning}</p>
                    <p className="text-xs font-quran text-[#8A6708] dark:text-[#E7C677] pt-1">{w.example}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Thematic Classification & Ayat Al-Ahkam */}
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-[#073726] border border-[#C89B3C]/30 dark:border-[#C89B3C]/25 rounded-2xl p-5 space-y-4 shadow-sm">
                <h2 className="text-lg font-bold text-[#8A6708] dark:text-[#E7C677]">التدبر والتصنيف الموضوعي للقرآن</h2>
                <div className="space-y-3">
                  {sciences.thematicTopics.map((tp: any, i: number) => (
                    <div key={i} className="p-4 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/25 dark:border-[#C89B3C]/20 space-y-2">
                      <div className="font-bold text-[#0F766E] dark:text-white">{tp.topic}</div>
                      <p className="text-xs text-slate-600 dark:text-emerald-200/80">{tp.description}</p>
                      <div className="space-y-1.5 pt-1">
                        {tp.verses.map((v: any, idx: number) => (
                          <button
                            key={idx}
                            onClick={() => {
                              setSelectedSurahNum(v.surah);
                              setActiveAyahIndex(v.ayah - 1);
                              setActiveTab('mushaf');
                            }}
                            className="w-full text-right p-2 rounded-lg bg-white dark:bg-[#073726] hover:bg-[#EFE4C4] dark:hover:bg-[#0B4F37] text-xs"
                          >
                            <span className="text-[#8A6708] dark:text-[#C89B3C] font-semibold">{v.ref}: </span>
                            <span className="font-quran text-sm text-[#0F766E] dark:text-white">{v.text}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white dark:bg-[#073726] border border-[#C89B3C]/30 dark:border-[#C89B3C]/25 rounded-2xl p-5 space-y-4 shadow-sm">
                <h2 className="text-lg font-bold text-[#8A6708] dark:text-[#E7C677]">آيات الأحكام وقصص الأنبياء</h2>
                <div className="space-y-2">
                  {sciences.ahkamVerses.map((a: any, i: number) => (
                    <button
                      key={i}
                      onClick={() => {
                        setSelectedSurahNum(a.surah);
                        setActiveAyahIndex(a.ayah - 1);
                        setActiveTab('mushaf');
                      }}
                      className="w-full text-right p-3 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/25 dark:border-[#C89B3C]/20 hover:border-[#C89B3C]"
                    >
                      <div className="text-xs text-[#8A6708] dark:text-[#C89B3C] font-semibold">{a.category} · {a.ref}</div>
                      <div className="text-sm text-[#0F766E] dark:text-white mt-0.5">{a.ruling}</div>
                    </button>
                  ))}
                </div>

                <h3 className="font-bold text-[#0F766E] dark:text-white pt-3 border-t border-[#C89B3C]/20">قصص الأنبياء في القرآن</h3>
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {sciences.prophetStories.map((p: any, i: number) => (
                    <div key={i} className="p-3 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/20">
                      <div className="font-bold text-[#8A6708] dark:text-[#E7C677] text-sm">{p.prophet}</div>
                      <div className="text-xs text-slate-600 dark:text-emerald-200/80">السور: {p.surahs}</div>
                      <p className="text-xs text-slate-700 dark:text-emerald-50 mt-1">{p.lesson}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Mutashabihat & Qiraat Library */}
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-[#073726] border border-[#C89B3C]/30 dark:border-[#C89B3C]/25 rounded-2xl p-5 space-y-3 shadow-sm">
                <h2 className="text-lg font-bold text-[#8A6708] dark:text-[#E7C677]">المتشابهات القرآنية وضوابطها</h2>
                {sciences.mutashabihat.map((m: any, i: number) => (
                  <div key={i} className="p-4 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/25 dark:border-[#C89B3C]/20 space-y-1.5">
                    <div className="font-bold text-[#0F766E] dark:text-white text-sm">{m.title}</div>
                    <div className="text-xs font-quran text-[#8A6708] dark:text-[#E7C677]">{m.verseA}</div>
                    <div className="text-xs font-quran text-[#0B4F37] dark:text-emerald-100">{m.verseB}</div>
                    <div className="text-xs text-slate-600 dark:text-emerald-200/90 pt-1">الضابط: {m.tip}</div>
                  </div>
                ))}
              </div>

              <div className="bg-white dark:bg-[#073726] border border-[#C89B3C]/30 dark:border-[#C89B3C]/25 rounded-2xl p-5 space-y-3 shadow-sm">
                <h2 className="text-lg font-bold text-[#8A6708] dark:text-[#E7C677]">مكتبة القراءات السبع والعشر والروايات</h2>
                {sciences.qiraatLibrary.map((q: any, i: number) => (
                  <div key={i} className="p-3.5 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/25 dark:border-[#C89B3C]/20 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-[#0F766E] dark:text-white text-sm">{q.imam}</div>
                      <div className="text-xs text-slate-600 dark:text-emerald-200/75">{q.city}</div>
                    </div>
                    <div className="text-xs text-[#8A6708] dark:text-[#E7C677] text-left">{q.rawis.join(' · ')}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: HIFZ PLANNER, WEEKLY REVIEW, WIRD & MEMORIZATION TESTS */}
        {activeTab === 'hifz' && (
          <div className="grid lg:grid-cols-12 gap-6">
            {/* Wird & Daily/Weekly Hifz Planner */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white dark:bg-[#073726] border border-[#C89B3C]/35 dark:border-[#C89B3C]/30 rounded-2xl p-5 space-y-4 shadow-sm">
                <h2 className="text-lg font-bold text-[#8A6708] dark:text-[#E7C677]">الورد الشخصي وخطة الحفظ والمراجعة</h2>
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/25 flex items-center gap-3">
                    <AnimatedProgressRing
                      percent={(memorizedSurahs.length / 114) * 100}
                      size={52}
                      colorClass="text-[#C89B3C]"
                      label={`${memorizedSurahs.length}`}
                    />
                    <div>
                      <div className="text-sm font-bold font-mono-num text-[#0F766E] dark:text-[#C89B3C]">{memorizedSurahs.length}/114</div>
                      <div className="text-[11px] text-slate-600 dark:text-emerald-200">السور المحفوظة</div>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/25 flex items-center gap-3">
                    <AnimatedProgressRing
                      percent={dailyTargetAyahs > 0 ? Math.min(100, (completedTodayAyahs / dailyTargetAyahs) * 100) : 0}
                      size={52}
                      colorClass="text-emerald-500"
                    />
                    <div>
                      <div className="text-sm font-bold font-mono-num text-[#0F766E] dark:text-white">{completedTodayAyahs}/{dailyTargetAyahs}</div>
                      <div className="text-[11px] text-slate-600 dark:text-emerald-200">إنجاز الورد اليومي</div>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 pt-2">
                  <div>
                    <label className="text-xs text-[#0B4F37] dark:text-emerald-100 block mb-1">تحديد مقدار الحفظ / الورد اليومي (عدد الآيات)</label>
                    <input
                      type="number"
                      min={1}
                      max={300}
                      value={dailyTargetAyahs}
                      onChange={(e) => {
                        const v = Math.max(1, Number(e.target.value));
                        setDailyTargetAyahs(v);
                        localStorage.setItem('manara_wird_target', String(v));
                        syncQuranProgress({ dailyTargetAyahs: v });
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/30 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#0B4F37] dark:text-emerald-100 flex items-center gap-1.5 mb-1">
                      <Clock className="w-3.5 h-3.5 text-[#C89B3C]" />
                      موعد التذكير اليومي بالورد
                    </label>
                    <input
                      type="time"
                      value={wirdReminderTime}
                      onChange={(e) => {
                        setWirdReminderTime(e.target.value);
                        localStorage.setItem('manara_wird_time', e.target.value);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/30 text-sm font-mono-num"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        const next = completedTodayAyahs + 5;
                        setCompletedTodayAyahs(next);
                        localStorage.setItem('manara_wird_done', String(next));
                        syncQuranProgress({ completedTodayAyahs: next });
                      }}
                      className="flex-1 py-2.5 rounded-xl bg-[#C89B3C] text-[#090B0E] text-xs font-bold"
                    >
                      + تسجيل 5 آيات من الورد
                    </button>
                    <button
                      onClick={() => toggleMemorizedSurah(selectedSurahNum)}
                      className="px-4 py-2.5 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/40 text-xs font-semibold text-[#8A6708] dark:text-[#E7C677]"
                    >
                      {memorizedSurahs.includes(selectedSurahNum) ? 'إلغاء حفظ السورة' : 'اعتماد حفظ السورة'}
                    </button>
                  </div>
                </div>

                {/* Weekly Review Schedule */}
                <div className="pt-3 border-t border-[#C89B3C]/20 space-y-2">
                  <div className="text-xs font-bold text-[#8A6708] dark:text-[#E7C677]">خطة المراجعة الأسبوعية</div>
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    {['السبت: البقرة وآل عمران', 'الأحد: النساء والمائدة', 'الإثنين: الأنعام والأعراف', 'الثلاثاء: جزء عمّ وتبارك', 'الأربعاء: السور المكية', 'الخميس: المتشابهات', 'الجمعة: سورة الكهف وتثبيت'].map((d, i) => (
                      <div key={i} className="p-2 rounded-lg bg-[#FAF6EC] dark:bg-[#090B0E] text-[#0B4F37] dark:text-emerald-100">{d}</div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive Memorization Tests */}
            <div className="lg:col-span-7 bg-white dark:bg-[#073726] border border-[#C89B3C]/35 dark:border-[#C89B3C]/30 rounded-2xl p-5 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-[#8A6708] dark:text-[#E7C677]">اختبارات الحفظ (إكمال الآيات وترتيبها)</h2>
                <div className="flex items-center gap-1 p-1 bg-[#FAF6EC] dark:bg-[#090B0E] rounded-xl">
                  <button
                    onClick={() => setHifzQuizMode('complete')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${hifzQuizMode === 'complete' ? 'bg-[#C89B3C] text-[#090B0E]' : 'text-[#0B4F37] dark:text-emerald-100'}`}
                  >
                    اختبار إكمال الآية
                  </button>
                  <button
                    onClick={() => setHifzQuizMode('order')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${hifzQuizMode === 'order' ? 'bg-[#C89B3C] text-[#090B0E]' : 'text-[#0B4F37] dark:text-emerald-100'}`}
                  >
                    اختبار ترتيب الآيات
                  </button>
                </div>
              </div>

              {hifzQuizMode === 'complete' ? (
                <div className="space-y-4 p-4 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/25 dark:border-[#C89B3C]/20">
                  <div className="text-xs text-[#8A6708] dark:text-[#C89B3C] font-bold">أكمل الكلمة الناقصة من {surahDetail?.name}</div>
                  <div className="font-quran text-2xl text-[#0F766E] dark:text-white leading-loose">{completePromptText}</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={completeGuess}
                      onChange={(e) => setCompleteGuess(e.target.value)}
                      placeholder="اكتب الكلمة المفقودة..."
                      className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#073726] border border-[#C89B3C]/30 text-sm text-[#0F766E] dark:text-white"
                    />
                    <button
                      onClick={() => {
                        const norm = (s: string) => s.replace(/[\u064B-\u065F\u0670]/g, '').trim();
                        if (norm(completeGuess) === norm(completeBlankWord)) {
                          setCompleteFeedback(`أحسنت! الإجابة صحيحة: «${completeBlankWord}».`);
                        } else {
                          setCompleteFeedback(`حاول مجدداً. الإجابة الصحيحة هي: «${completeBlankWord}».`);
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-[#C89B3C] text-[#090B0E] text-xs font-bold"
                    >
                      تحقق
                    </button>
                    <button
                      onClick={generateHifzTest}
                      className="px-3 py-2 rounded-xl bg-[#0F766E] dark:bg-[#0B4F37] text-xs text-white"
                    >
                      سؤال جديد
                    </button>
                  </div>
                  {completeFeedback && <div className="text-sm font-semibold text-[#8A6708] dark:text-[#E7C677]">{completeFeedback}</div>}
                </div>
              ) : (
                <div className="space-y-3 p-4 rounded-xl bg-[#FAF6EC] dark:bg-[#090B0E] border border-[#C89B3C]/25 dark:border-[#C89B3C]/20">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#8A6708] dark:text-[#C89B3C] font-bold">اضغط على الآيات بالترتيب التصاعدي الصحيح كما وردت في المصحف:</span>
                    <button onClick={generateHifzTest} className="text-xs text-[#0B4F37] dark:text-emerald-200 underline">توليد آيات أخرى</button>
                  </div>
                  <div className="space-y-2">
                    {orderShuffledAyahs.map((a) => {
                      const pos = orderSelectedIds.indexOf(a.numberInSurah);
                      return (
                        <button
                          key={a.numberInSurah}
                          onClick={() => {
                            if (pos >= 0) return;
                            const next = [...orderSelectedIds, a.numberInSurah];
                            setOrderSelectedIds(next);
                            if (next.length === orderShuffledAyahs.length) {
                              const sorted = [...orderShuffledAyahs].map((x) => x.numberInSurah).sort((x, y) => x - y);
                              const correct = next.every((v, i) => v === sorted[i]);
                              setOrderFeedback(correct ? 'ممتاز! ترتيب الآيات صحيح 100%.' : `الترتيب الصحيح للأرقام هو: ${sorted.join(' ← ')}`);
                            }
                          }}
                          className={`w-full text-right p-3 rounded-xl border font-quran text-lg flex items-center justify-between ${
                            pos >= 0 ? 'bg-emerald-50 dark:bg-[#0B4F37] border-[#C89B3C]' : 'bg-white dark:bg-[#073726] border-[#C89B3C]/25'
                          }`}
                        >
                          <span className="text-[#0F766E] dark:text-white">{a.text}</span>
                          {pos >= 0 && <span className="text-xs font-mono-num bg-[#C89B3C] text-[#090B0E] px-2 py-0.5 rounded-full">#{pos + 1}</span>}
                        </button>
                      );
                    })}
                  </div>
                  {orderFeedback && <div className="text-sm font-bold text-[#8A6708] dark:text-[#E7C677]">{orderFeedback}</div>}
                </div>
              )}
            </div>
          </div>
        )}

        {(activeTab === 'calendar' || activeTab === 'adhkar' || activeTab === 'hadith' || activeTab === 'seerah') && (
          <IslamicCompanionSuite mode={activeTab as IslamicSuiteTab} />
        )}
      </div>
    </div>
  );
}
