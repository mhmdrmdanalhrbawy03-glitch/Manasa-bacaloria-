import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookMarked,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  GraduationCap,
  Layers,
  MessageSquare,
  Play,
  Plus,
  Sparkles,
  Star,
  Timer,
  TrendingUp,
  Users,
  Video,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { resolveAssetUrl } from '../lib/assets';
import ProtectedVideoPlayer from '../components/ProtectedVideoPlayer';
import type { RolePermissions, UserProfile } from '../types';

interface EducationSectionProps {
  user: UserProfile | null;
  permissions: RolePermissions | null;
  onRequireAuth: () => void;
  onOpenAiWithContext: (mode: 'lesson', contextText: string) => void;
  onOpenExamSection: () => void;
  onOpenCommunityChat: (roomId?: string) => void;
  onUserStatsUpdate: (patch: Partial<UserProfile>) => void;
}

type EduTab = 'courses' | 'libraries' | 'assignments' | 'academy' | 'live_archive';

export default function EducationSection({
  user,
  permissions,
  onRequireAuth,
  onOpenAiWithContext,
  onOpenExamSection,
  onOpenCommunityChat,
  onUserStatsUpdate,
}: EducationSectionProps) {
  const [activeTab, setActiveTab] = useState<EduTab>('courses');
  const [courses, setCourses] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [liveClasses, setLiveClasses] = useState<any[]>([]);
  const [dailyChallenges, setDailyChallenges] = useState<any[]>([]);
  const [studySessions, setStudySessions] = useState<any[]>([]);
  const [certificates, setCertificates] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);

  // Course / Stage / Grade / Lesson Navigation
  const [stageFilter, setStageFilter] = useState('الكل');
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [selectedLesson, setSelectedLesson] = useState<any>(null);
  const [showArchived, setShowArchived] = useState(false);

  // Video Player & Timestamped Notes
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoSpeed, setVideoSpeed] = useState(1);
  const [lessonNotes, setLessonNotes] = useState<Record<string, Array<{ time: string; seconds?: number; text: string }>>>(() => {
    try {
      return JSON.parse(localStorage.getItem('manara_lesson_notes') || '{}');
    } catch {
      return {};
    }
  });
  const [noteInput, setNoteInput] = useState('');
  const [flippedCardIdx, setFlippedCardIdx] = useState<number | null>(null);
  const [ratingScore, setRatingScore] = useState(5);
  const [ratingComment, setRatingComment] = useState('');

  // Libraries (Terms, Laws, Grammar, Vocabulary)
  const [libraryKind, setLibraryKind] = useState<'terms' | 'laws' | 'grammar' | 'vocab'>('terms');
  const [librarySearch, setLibrarySearch] = useState('');

  // Assignments Submission & Teacher Grading
  const [submissionText, setSubmissionText] = useState('');
  const [activeAssignmentId, setActiveAssignmentId] = useState('');
  const [gradeInputs, setGradeInputs] = useState<Record<string, { score: string; feedback: string }>>({});

  // Create Course / Assignment (Teacher / Mod)
  const [newCourseForm, setNewCourseForm] = useState({
    title: '',
    stage: 'المرحلة الثانوية',
    grade: 'الصف الثالث الثانوي',
    description: '',
    lessonTitle: '',
    lessonSummary: '',
  });
  const [newAssignForm, setNewAssignForm] = useState({ title: '', description: '', maxScore: 20 });

  // Focus Timer (Pomodoro) & Smart Academy Plan
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [focusSubject, setFocusSubject] = useState('اللغة العربية');
  const [studyGoal, setStudyGoal] = useState('رفع المعدل في الفيزياء والنحو هذا الأسبوع');
  const [smartPlan, setSmartPlan] = useState<any>(null);
  const [loadingPlan, setLoadingPlan] = useState(false);

  const [statusMsg, setStatusMsg] = useState('');
  const [completedLessons, setCompletedLessons] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('manara_completed_lessons') || '[]');
    } catch {
      return [];
    }
  });
  const [lessonAiOutput, setLessonAiOutput] = useState('');
  const [lessonAiLoading, setLessonAiLoading] = useState(false);

  const toggleLessonComplete = (lessonId: string) => {
    setCompletedLessons((prev) => {
      const exists = prev.includes(lessonId);
      const next = exists ? prev.filter((id) => id !== lessonId) : [...prev, lessonId];
      localStorage.setItem('manara_completed_lessons', JSON.stringify(next));
      return next;
    });
  };

  const runLessonAiTool = async (outputType: 'summary' | 'flashcards' | 'mindmap') => {
    if (!selectedLesson || lessonAiLoading) return;
    setLessonAiLoading(true);
    setLessonAiOutput('');
    try {
      const content = `المادة: ${selectedCourse?.title || ''}\nالدرس: ${selectedLesson.title}\nالملخص: ${selectedLesson.summary || ''}`;
      const res = await apiFetch('/api/ai/summarize', {
        method: 'POST',
        body: JSON.stringify({ content, outputType }),
      });
      setLessonAiOutput(res.result || 'تعذر توليد النتيجة.');
    } catch (err: any) {
      setLessonAiOutput(`تنبيه: ${err.message || 'تعذر الاتصال بالمساعد الذكي.'}`);
    } finally {
      setLessonAiLoading(false);
    }
  };

  const loadOverview = () => {
    apiFetch('/api/platform/education/overview')
      .then((res) => {
        setCourses(res.courses || []);
        setAssignments(res.assignments || []);
        setSubmissions(res.submissions || []);
        setLiveClasses(res.liveClasses || []);
        setDailyChallenges(res.dailyChallenges || []);
        setStudySessions(res.studySessions || []);
        setCertificates(res.certificates || []);
        setAttendance(res.attendance || []);
        if (!selectedCourse && res.courses?.length) {
          setSelectedCourse(res.courses[0]);
          const firstLesson = res.courses[0]?.units?.[0]?.lessons?.[0];
          if (firstLesson) setSelectedLesson(firstLesson);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadOverview();
  }, [user?.uid]);

  // Video resume from last timestamp
  useEffect(() => {
    if (!selectedLesson || !videoRef.current) return;
    const savedPos = Number(localStorage.getItem(`manara_video_pos_${selectedLesson.id}`) || '0');
    if (savedPos > 1) {
      videoRef.current.currentTime = savedPos;
    }
    videoRef.current.playbackRate = videoSpeed;
  }, [selectedLesson?.id]);

  // Keep video playback speed synced live
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = videoSpeed;
    }
  }, [videoSpeed]);

  // Focus Timer loop
  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          setTimerRunning(false);
          if (user) {
            apiFetch('/api/platform/education/study-sessions', {
              method: 'POST',
              body: JSON.stringify({ subject: focusSubject, minutes: focusMinutes, mode: 'focus' }),
            })
              .then((res) => {
                onUserStatsUpdate({ studyMinutes: res.studyMinutes, points: res.points, level: res.level });
                setStatusMsg(`أحسنت! تم تسجيل جلسة تركيز (${focusMinutes} دقيقة) وإضافة نقاط تعليمية.`);
                loadOverview();
              })
              .catch(() => {});
          }
          return focusMinutes * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning, focusMinutes, focusSubject, user]);

  const canTeachOrManage = Boolean(user && (user.tier === 1 || user.isTeacher || permissions?.canManageCourses));

  const stages = useMemo(() => ['الكل', ...Array.from(new Set(courses.map((c) => c.stage)))], [courses]);
  const visibleCourses = useMemo(
    () => courses.filter((c) => stageFilter === 'الكل' || c.stage === stageFilter),
    [courses, stageFilter]
  );

  const referenceLibraries = {
    terms: [
      { title: 'التمثيل الضوئي', field: 'الأحياء', desc: 'عملية حيوية تحوّل فيها النباتات الطاقة الضوئية إلى طاقة كيميائية.' },
      { title: 'القصور الذاتي', field: 'الفيزياء', desc: 'ميل الجسم إلى البقاء على حالته من السكون أو الحركة المنتظمة ما لم تؤثر عليه قوة.' },
      { title: 'المبتدأ والخبر', field: 'النحو', desc: 'ركنا الجملة الاسمية الأساسية في اللغة العربية.' },
      { title: 'المتغير العشوائي', field: 'الرياضيات', desc: 'دالة تربط كل نتيجة في فضاء العينة بقيمة عددية حقيقية.' },
    ],
    laws: [
      { title: 'قانون نيوتن الثاني', field: 'الفيزياء', desc: 'F = m × a — القوة المحصلة تساوي الكتلة مضروبة في التسارع.' },
      { title: 'قانون أوم', field: 'الكهرباء', desc: 'V = I × R — فرق الجهد يساوي شدة التيار في المقاومة.' },
      { title: 'نظرية فيثاغورس', field: 'الهندسة', desc: 'a² + b² = c² — في المثلث القائم مربع الوتر يساوي مجموع مربعي الضلعين.' },
      { title: 'قانون حفظ الطاقة', field: 'الديناميكا', desc: 'الطاقة لا تفنى ولا تستحدث من عدم ولكن تتحول من صورة لأخرى.' },
    ],
    grammar: [
      { title: 'إنّ وأخواتها', field: 'النحو', desc: 'حروف ناسخة تدخل على الجملة الاسمية فتنصب المبتدأ وترفع الخبر.' },
      { title: 'كان وأخواتها', field: 'النحو', desc: 'أفعال ناسخة ترفع المبتدأ وتنصب الخبر.' },
      { title: 'الحال والتمييز', field: 'النحو', desc: 'اسمان منصوبان؛ الحال يبين هيئة صاحبه والتمييز يزيل إبهام اسم أو جملة.' },
      { title: 'الممنوع من الصرف', field: 'الصرف والنحو', desc: 'اسم معرب لا يدخله التنوين ويجر بالفتحة نيابة عن الكسرة ما لم يُعرّف أو يُضف.' },
    ],
    vocab: [
      { title: 'Algorithm · خوارزمية', field: 'الحاسوب', desc: 'مجموعة خطوات منطقية متسلسلة لحل مسألة محددة.' },
      { title: 'Equilibrium · اتزان', field: 'العلوم', desc: 'حالة تتعادل فيها القوى أو المعدلات المتعاكسة.' },
      { title: 'Synthesis · تركيب / توليف', field: 'اللغة والعلوم', desc: 'دمج عناصر متعددة لتكوين بناء جديد متكامل.' },
      { title: 'Hypothesis · فرضية', field: 'البحث العلمي', desc: 'تفسير مبدئي قابل للاختبار والتجربة.' },
    ],
  };

  const filteredLibItems = useMemo(() => {
    const list = referenceLibraries[libraryKind];
    const q = librarySearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((i) => `${i.title} ${i.field} ${i.desc}`.toLowerCase().includes(q));
  }, [libraryKind, librarySearch]);

  const addTimestampNote = () => {
    if (!selectedLesson || !noteInput.trim()) return;
    const sec = videoRef.current ? Math.floor(videoRef.current.currentTime) : 0;
    const t = `${sec}ث`;
    const next = {
      ...lessonNotes,
      [selectedLesson.id]: [...(lessonNotes[selectedLesson.id] || []), { time: t, seconds: sec, text: noteInput.trim() }],
    };
    setLessonNotes(next);
    localStorage.setItem('manara_lesson_notes', JSON.stringify(next));
    setNoteInput('');
  };

  const handleGenerateSmartPlan = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setLoadingPlan(true);
    try {
      const res = await apiFetch('/api/ai/study-plan', {
        method: 'POST',
        body: JSON.stringify({ goal: studyGoal }),
      });
      setSmartPlan(res.plan);
    } catch (err: any) {
      setStatusMsg(err.message);
    } finally {
      setLoadingPlan(false);
    }
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/platform/education/courses', {
        method: 'POST',
        body: JSON.stringify(newCourseForm),
      });
      setNewCourseForm({ title: '', stage: 'المرحلة الثانوية', grade: 'الصف الثالث الثانوي', description: '', lessonTitle: '', lessonSummary: '' });
      setStatusMsg('تمت إضافة المادة والدرس بنجاح.');
      loadOverview();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/platform/education/assignments', {
        method: 'POST',
        body: JSON.stringify({ ...newAssignForm, courseId: selectedCourse?.id || 'general' }),
      });
      setNewAssignForm({ title: '', description: '', maxScore: 20 });
      setStatusMsg('تم نشر الواجب بنجاح.');
      loadOverview();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0B1F3A] pb-24">
      {/* Navy & Crisp White Hero Banner */}
      <div className="relative bg-[#08172E] text-white overflow-hidden border-b border-slate-200">
        <img
          src={resolveAssetUrl('/src/assets/images/education_section_banner_1797110256589.jpg')}
          alt="التعليم والأكاديمية الذكية"
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-48 sm:h-60 object-cover opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F3A] via-[#0B1F3A]/70 to-[#0B1F3A]/20" />
        <div className="absolute inset-0 max-w-7xl mx-auto px-4 sm:px-6 flex flex-col justify-end pb-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 rounded-lg border border-sky-400/35 bg-[#0B1F3A]/80 px-2.5 py-1 text-[11px] font-bold text-sky-300 backdrop-blur-sm">
                <span>القسم الثاني</span>
                <span>·</span>
                <span>المناهج، الخرائط الذهنية، والأكاديمية الذكية</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
                الأكاديمية التعليمية والمناهج الدراسية
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onOpenCommunityChat('conv_public_study')}
                className="px-4 py-2.5 rounded-xl bg-white/12 border border-white/20 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-2 whitespace-nowrap backdrop-blur-sm shadow-lg"
              >
                <MessageSquare className="w-4 h-4" />
                المجموعات والمحادثات الدراسية
              </button>
              <button
                onClick={onOpenExamSection}
                className="px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-2 whitespace-nowrap shadow-lg"
              >
                <GraduationCap className="w-4 h-4" />
                بنك الأسئلة والاختبارات
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="sticky top-14 z-20 bg-white/95 backdrop-blur-xl border-b border-slate-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-2 overflow-x-auto py-2.5">
          {[
            { id: 'courses', label: 'المواد والفيديوهات والخرائط', icon: Video },
            { id: 'libraries', label: 'المصطلحات والقوانين والنحو', icon: BookMarked },
            { id: 'assignments', label: 'الواجبات والتصحيح والتقييم', icon: FileText },
            { id: 'academy', label: 'الأكاديمية الذكية ومؤقت التركيز', icon: TrendingUp },
            { id: 'live_archive', label: 'الحصص المباشرة والحضور والأرشيف', icon: Calendar },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as EduTab)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-all ${
                  active ? 'bg-[#0B1F3A] text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {statusMsg && (
          <div className="bg-blue-50 border border-blue-200 text-[#0B1F3A] rounded-xl px-4 py-2.5 text-sm flex items-center justify-between">
            <span>{statusMsg}</span>
            <button onClick={() => setStatusMsg('')} className="text-xs text-blue-700 underline">إغلاق</button>
          </div>
        )}

        {/* TAB 1: COURSES, STAGES, LESSONS, VIDEO PLAYER, MINDMAPS, FLASHCARDS */}
        {activeTab === 'courses' && (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Courses & Units Sidebar */}
            <div className="lg:col-span-4 space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-[#0B1F3A]">المراحل والمواد الدراسية</h2>
                  <button
                    onClick={() => setShowArchived((v) => !v)}
                    className="text-xs text-blue-700 underline"
                  >
                    {showArchived ? 'الدروس الحالية' : 'أرشيف الدروس'}
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {stages.map((st) => (
                    <button
                      key={st}
                      onClick={() => setStageFilter(st)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        stageFilter === st ? 'bg-[#0B1F3A] text-white' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  {visibleCourses.map((c) => (
                    <div
                      key={c.id}
                      onClick={() => {
                        setSelectedCourse(c);
                        const first = c.units?.[0]?.lessons?.[0];
                        if (first) setSelectedLesson(first);
                      }}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-colors ${
                        selectedCourse?.id === c.id
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          : 'bg-slate-50 border-slate-200 hover:border-blue-400'
                      }`}
                    >
                      <div className="font-bold text-sm">{c.title}</div>
                      <div className={`text-xs mt-1 ${selectedCourse?.id === c.id ? 'text-blue-200' : 'text-slate-500'}`}>
                        {c.stage} · {c.grade} · تقييم {c.ratingAvg || 5}/5
                      </div>
                    </div>
                  ))}
                </div>

                {selectedCourse && (
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <div className="text-xs font-bold text-slate-500">الوحدات والدروس</div>
                    {(selectedCourse.units || []).map((u: any) => (
                      <div key={u.id} className="space-y-1">
                        <div className="text-xs font-bold text-[#0B1F3A]">{u.title}</div>
                        {(u.lessons || []).map((ls: any) => {
                          const isDone = completedLessons.includes(ls.id);
                          return (
                            <button
                              key={ls.id}
                              onClick={() => {
                                setSelectedLesson(ls);
                                setFlippedCardIdx(null);
                                setLessonAiOutput('');
                              }}
                              className={`w-full text-right px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 ${
                                selectedLesson?.id === ls.id
                                  ? 'bg-blue-600 text-white font-semibold'
                                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 truncate">
                                {isDone && <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />}
                                <span className="truncate">{ls.title}</span>
                              </span>
                              <span className="font-mono-num shrink-0">{ls.durationMin}د</span>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {canTeachOrManage && (
                <form onSubmit={handleCreateCourse} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
                  <div className="font-bold text-sm text-[#0B1F3A] flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-blue-600" />
                    إضافة مادة أو درس (للمعلمين والإدارة)
                  </div>
                  <input
                    type="text"
                    required
                    value={newCourseForm.title}
                    onChange={(e) => setNewCourseForm({ ...newCourseForm, title: e.target.value })}
                    placeholder="اسم المادة الدراسية"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newCourseForm.stage}
                      onChange={(e) => setNewCourseForm({ ...newCourseForm, stage: e.target.value })}
                      placeholder="المرحلة"
                      className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                    <input
                      type="text"
                      value={newCourseForm.grade}
                      onChange={(e) => setNewCourseForm({ ...newCourseForm, grade: e.target.value })}
                      placeholder="الصف"
                      className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    value={newCourseForm.lessonTitle}
                    onChange={(e) => setNewCourseForm({ ...newCourseForm, lessonTitle: e.target.value })}
                    placeholder="عنوان الدرس الأول"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                  <textarea
                    rows={2}
                    value={newCourseForm.lessonSummary}
                    onChange={(e) => setNewCourseForm({ ...newCourseForm, lessonSummary: e.target.value })}
                    placeholder="ملخص الدرس"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                  <button type="submit" className="w-full py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold">
                    نشر المادة
                  </button>
                </form>
              )}
            </div>

            {/* Lesson Video Player, Notes, Summary, MindMap, Flashcards, Rating */}
            <div className="lg:col-span-8 space-y-5">
              {selectedLesson ? (
                <>
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-xs text-blue-700 font-semibold">{selectedCourse?.title} · {selectedCourse?.grade}</div>
                        <h2 className="text-xl font-bold text-[#0B1F3A] mt-0.5">{selectedLesson.title}</h2>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleLessonComplete(selectedLesson.id)}
                          className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition ${
                            completedLessons.includes(selectedLesson.id)
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-emerald-500'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {completedLessons.includes(selectedLesson.id) ? 'مكتمل' : 'تحديد كمكتمل'}
                        </button>
                        <button
                          onClick={() => onOpenAiWithContext('lesson', `${selectedLesson.title}: ${selectedLesson.summary}`)}
                          className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Sparkles className="w-4 h-4 text-sky-300" />
                          اسأل المعلم الذكي عن الدرس
                        </button>
                      </div>
                    </div>

                    {/* Quick AI Lesson Study Tools */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={lessonAiLoading}
                        onClick={() => runLessonAiTool('summary')}
                        className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#0B1F3A] border border-blue-200 text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                        ملخص ذكي AI
                      </button>
                      <button
                        type="button"
                        disabled={lessonAiLoading}
                        onClick={() => runLessonAiTool('flashcards')}
                        className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#0B1F3A] border border-blue-200 text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        <Layers className="w-3.5 h-3.5 text-blue-600" />
                        بطاقات مراجعة AI
                      </button>
                      <button
                        type="button"
                        disabled={lessonAiLoading}
                        onClick={() => runLessonAiTool('mindmap')}
                        className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#0B1F3A] border border-blue-200 text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
                        خريطة ذهنية AI
                      </button>
                      {lessonAiLoading && (
                        <span className="text-xs text-blue-700 font-semibold">جاري التوليد بالذكاء الاصطناعي...</span>
                      )}
                    </div>

                    {lessonAiOutput && (
                      <div className="p-4 rounded-xl bg-slate-900 text-slate-100 border border-blue-500/40 text-xs leading-relaxed whitespace-pre-wrap space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-sky-300 flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5" />
                            مخرجات المساعد الذكي للدرس
                          </span>
                          <button
                            type="button"
                            onClick={() => setLessonAiOutput('')}
                            className="text-[11px] text-slate-400 hover:text-white underline"
                          >
                            إخفاء
                          </button>
                        </div>
                        <div>{lessonAiOutput}</div>
                      </div>
                    )}

                    {/* Protected Watermarked Video Player */}
                    <ProtectedVideoPlayer
                      src={selectedLesson.videoUrl}
                      title={`${selectedCourse?.title} — ${selectedLesson.title}`}
                      storageKey={`manara_video_pos_${selectedLesson.id}`}
                      viewerName={user?.displayName || 'طالب / زائر المنارة'}
                      viewerAiId={user?.aiId || 'MNR-GUEST'}
                      notes={lessonNotes[selectedLesson.id] || []}
                      videoRefExternal={videoRef}
                      onSpeedChange={(sp) => setVideoSpeed(sp)}
                      onQuickAddNote={(sec, clock) => {
                        setNoteInput((prev) => (prev ? prev : `ملاحظة عند ${clock}: `));
                        setStatusMsg(`تم تحديد الدقيقة ${clock} (${Math.floor(sec)} ثانية) — اكتب ملاحظتك واضغط حفظ.`);
                      }}
                    />

                    {/* Timestamped Notes while watching */}
                    <div className="space-y-2 pt-2">
                      <div className="text-xs font-bold text-[#0B1F3A]">ملاحظاتك المرتبطة بالوقت أثناء المشاهدة</div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={noteInput}
                          onChange={(e) => setNoteInput(e.target.value)}
                          placeholder="دوّن ملاحظة عند هذه اللحظة..."
                          className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs"
                        />
                        <button onClick={addTimestampNote} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">
                          حفظ الملاحظة
                        </button>
                      </div>
                      {(lessonNotes[selectedLesson.id] || []).length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          {(lessonNotes[selectedLesson.id] || []).map((n, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => {
                                const sec = typeof n.seconds === 'number' ? n.seconds : parseInt(n.time, 10) || 0;
                                if (videoRef.current) videoRef.current.currentTime = sec;
                              }}
                              className="w-full p-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 text-xs flex items-center justify-between text-right transition"
                            >
                              <span>{n.text}</span>
                              <span className="font-mono-num text-blue-700 font-bold">{n.time}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Summary + Mindmap + Flashcards */}
                  <div className="grid md:grid-cols-2 gap-5">
                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                      <h3 className="font-bold text-[#0B1F3A]">ملخص الدرس والخريطة الذهنية</h3>
                      <p className="text-sm text-slate-700 leading-relaxed">{selectedLesson.summary}</p>
                      {selectedLesson.mindMap && (
                        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                          <div className="text-center font-bold text-sm text-white bg-[#0B1F3A] py-1.5 rounded-lg">
                            {selectedLesson.mindMap.root}
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {(selectedLesson.mindMap.branches || []).map((b: any, i: number) => (
                              <div key={i} className="p-2.5 rounded-lg bg-white border border-slate-200">
                                <div className="font-bold text-xs text-blue-700">{b.label}</div>
                                <ul className="mt-1 space-y-0.5 text-[11px] text-slate-600">
                                  {(b.children || []).map((ch: string, j: number) => (
                                    <li key={j}>• {ch}</li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                      <h3 className="font-bold text-[#0B1F3A]">البطاقات التعليمية التفاعلية (اضغط للقلب)</h3>
                      <div className="space-y-2.5">
                        {(selectedLesson.flashcards || []).map((fc: any, idx: number) => {
                          const flipped = flippedCardIdx === idx;
                          return (
                            <button
                              key={idx}
                              onClick={() => setFlippedCardIdx(flipped ? null : idx)}
                              className={`w-full text-right p-4 rounded-xl border transition-colors ${
                                flipped ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]' : 'bg-blue-50/60 border-blue-200 text-[#0B1F3A]'
                              }`}
                            >
                              <div className="text-[11px] opacity-75 mb-1">{flipped ? 'الإجابة:' : 'السؤال (اضغط لكشف الإجابة):'}</div>
                              <div className="font-semibold text-sm">{flipped ? fc.back : fc.front}</div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Lesson Quality & Teacher Rating */}
                      <div className="pt-3 border-t border-slate-200 space-y-2">
                        <div className="text-xs font-bold text-[#0B1F3A]">تقييم جودة الدرس والمعلم</div>
                        <div className="flex items-center gap-2">
                          <select
                            value={ratingScore}
                            onChange={(e) => setRatingScore(Number(e.target.value))}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                          >
                            {[5, 4, 3, 2, 1].map((n) => (
                              <option key={n} value={n}>{n} نجوم</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={ratingComment}
                            onChange={(e) => setRatingComment(e.target.value)}
                            placeholder="رأيك في شرح الدرس..."
                            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                          <button
                            onClick={async () => {
                              if (!user) return onRequireAuth();
                              try {
                                await apiFetch('/api/platform/education/rate-lesson', {
                                  method: 'POST',
                                  body: JSON.stringify({ courseId: selectedCourse.id, rating: ratingScore, comment: ratingComment }),
                                });
                                setRatingComment('');
                                setStatusMsg('شكراً لتقييمك! تم تحديث جودة المحتوى.');
                                loadOverview();
                              } catch (err: any) {
                                setStatusMsg(err.message);
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold flex items-center gap-1"
                          >
                            <Star className="w-3.5 h-3.5 text-amber-400" />
                            إرسال
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500">
                  اختر مادة ودرساً من القائمة لعرض الفيديو والملخص والخرائط الذهنية.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: LIBRARIES (TERMS, SCIENTIFIC LAWS, GRAMMAR, VOCABULARY) */}
        {activeTab === 'libraries' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'terms', label: 'قاموس المصطلحات' },
                  { id: 'laws', label: 'مكتبة القوانين العلمية' },
                  { id: 'grammar', label: 'مكتبة القواعد النحوية' },
                  { id: 'vocab', label: 'مكتبة المفردات اللغوية' },
                ].map((k) => (
                  <button
                    key={k.id}
                    onClick={() => setLibraryKind(k.id as any)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold ${
                      libraryKind === k.id ? 'bg-[#0B1F3A] text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={librarySearch}
                onChange={(e) => setLibrarySearch(e.target.value)}
                placeholder="بحث داخل المكتبة..."
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs w-60"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              {filteredLibItems.map((item, idx) => (
                <div key={idx} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#0B1F3A]">{item.title}</span>
                    <span className="text-xs text-blue-700 font-semibold">{item.field}</span>
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: ASSIGNMENTS, SUBMISSIONS & TEACHER GRADING */}
        {activeTab === 'assignments' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <h2 className="font-bold text-lg text-[#0B1F3A]">الواجبات والمهام الدراسية</h2>
                <div className="space-y-3">
                  {assignments.map((a) => (
                    <div key={a.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#0B1F3A]">{a.title}</span>
                        <span className="text-xs font-mono-num text-rose-700">الموعد النهائي: {a.dueAt.slice(0, 10)} · {a.maxScore} درجة</span>
                      </div>
                      <p className="text-sm text-slate-600">{a.description}</p>
                      <button
                        onClick={() => setActiveAssignmentId(a.id)}
                        className="px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold"
                      >
                        تسليم الواجب إلكترونياً
                      </button>
                    </div>
                  ))}
                </div>

                {activeAssignmentId && (
                  <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-3">
                    <div className="text-xs font-bold text-[#0B1F3A]">تسليم إجابة الواجب</div>
                    <textarea
                      rows={3}
                      value={submissionText}
                      onChange={(e) => setSubmissionText(e.target.value)}
                      placeholder="اكتب حل الواجب هنا..."
                      className="w-full p-3 rounded-xl border border-blue-200 text-sm bg-white"
                    />
                    <button
                      onClick={async () => {
                        if (!user) return onRequireAuth();
                        try {
                          await apiFetch('/api/platform/education/submissions', {
                            method: 'POST',
                            body: JSON.stringify({ assignmentId: activeAssignmentId, answerText: submissionText }),
                          });
                          setSubmissionText('');
                          setActiveAssignmentId('');
                          setStatusMsg('تم تسليم الواجب بنجاح وإضافة نقاط النشاط.');
                          loadOverview();
                        } catch (err: any) {
                          setStatusMsg(err.message);
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold"
                    >
                      إرسال التسليم
                    </button>
                  </div>
                )}
              </div>

              {canTeachOrManage && (
                <form onSubmit={handleCreateAssignment} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <h3 className="font-bold text-sm text-[#0B1F3A]">إنشاء واجب جديد (للمعلمين)</h3>
                  <input
                    type="text"
                    required
                    value={newAssignForm.title}
                    onChange={(e) => setNewAssignForm({ ...newAssignForm, title: e.target.value })}
                    placeholder="عنوان الواجب"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                  <textarea
                    rows={2}
                    value={newAssignForm.description}
                    onChange={(e) => setNewAssignForm({ ...newAssignForm, description: e.target.value })}
                    placeholder="تفاصيل الواجب"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                  />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold">
                    نشر الواجب
                  </button>
                </form>
              )}
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <h3 className="font-bold text-[#0B1F3A]">التسليمات والتصحيح اليدوي</h3>
              {submissions.length === 0 ? (
                <p className="text-xs text-slate-500">لا توجد تسليمات حتى الآن.</p>
              ) : (
                <div className="space-y-3">
                  {submissions.map((s) => (
                    <div key={s.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                      <div className="flex items-center justify-between font-bold">
                        <span>{s.studentName} ({s.studentAiId})</span>
                        <span className={s.status === 'graded' ? 'text-emerald-700' : 'text-amber-700'}>
                          {s.status === 'graded' ? `مصحح: ${s.score}` : 'بانتظار التصحيح'}
                        </span>
                      </div>
                      <p className="text-slate-700">{s.answerText}</p>
                      {s.feedback && <div className="text-blue-700">ملاحظة المعلم: {s.feedback}</div>}
                      {canTeachOrManage && s.status !== 'graded' && (
                        <div className="flex gap-2 pt-1">
                          <input
                            type="number"
                            placeholder="الدرجة"
                            value={gradeInputs[s.id]?.score || ''}
                            onChange={(e) =>
                              setGradeInputs({ ...gradeInputs, [s.id]: { score: e.target.value, feedback: gradeInputs[s.id]?.feedback || '' } })
                            }
                            className="w-20 px-2 py-1 rounded border border-slate-300"
                          />
                          <input
                            type="text"
                            placeholder="ملاحظة التصحيح"
                            value={gradeInputs[s.id]?.feedback || ''}
                            onChange={(e) =>
                              setGradeInputs({ ...gradeInputs, [s.id]: { score: gradeInputs[s.id]?.score || '', feedback: e.target.value } })
                            }
                            className="flex-1 px-2 py-1 rounded border border-slate-300"
                          />
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/platform/education/submissions/${s.id}/grade`, {
                                method: 'POST',
                                body: JSON.stringify(gradeInputs[s.id] || { score: 20, feedback: 'ممتاز' }),
                              });
                              loadOverview();
                            }}
                            className="px-3 py-1 rounded bg-emerald-700 text-white font-semibold"
                          >
                            اعتماد
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: SMART ACADEMY, FOCUS TIMER, WEAKNESS/STRENGTH ANALYSIS & CERTIFICATES */}
        {activeTab === 'academy' && (
          <div className="grid lg:grid-cols-12 gap-6">
            {/* Focus Timer & Study Stats */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-[#0B1F3A] text-white rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-lg flex items-center gap-2">
                    <Timer className="w-5 h-5 text-sky-300" />
                    مؤقت المذاكرة وجلسات التركيز
                  </h2>
                  <span className="text-xs text-sky-300 font-mono-num">إجمالي: {user?.studyMinutes || 0} دقيقة</span>
                </div>

                <div className="text-center py-4">
                  <div className="text-5xl font-bold font-mono-num tracking-wider">
                    {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:{String(secondsLeft % 60).padStart(2, '0')}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <select
                    value={focusSubject}
                    onChange={(e) => setFocusSubject(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-white"
                  >
                    <option value="اللغة العربية" className="text-slate-900">اللغة العربية</option>
                    <option value="العلوم والفيزياء" className="text-slate-900">العلوم والفيزياء</option>
                    <option value="الرياضيات" className="text-slate-900">الرياضيات</option>
                    <option value="القرآن الكريم" className="text-slate-900">القرآن الكريم</option>
                  </select>
                  <select
                    value={focusMinutes}
                    onChange={(e) => {
                      const m = Number(e.target.value);
                      setFocusMinutes(m);
                      setSecondsLeft(m * 60);
                    }}
                    className="px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-white font-mono-num"
                  >
                    <option value={15} className="text-slate-900">15 دقيقة</option>
                    <option value={25} className="text-slate-900">25 دقيقة (بومودورو)</option>
                    <option value={50} className="text-slate-900">50 دقيقة (عميق)</option>
                  </select>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => setTimerRunning((r) => !r)}
                    className="flex-1 py-2.5 rounded-xl bg-blue-500 hover:bg-blue-400 font-bold text-xs"
                  >
                    {timerRunning ? 'إيقاف مؤقت' : 'بدء جلسة التركيز'}
                  </button>
                  <button
                    onClick={() => {
                      setTimerRunning(false);
                      setSecondsLeft(focusMinutes * 60);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-white/10 text-xs"
                  >
                    إعادة ضبط
                  </button>
                </div>
              </div>

              {/* Daily & Weekly Challenges + Certificates */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h3 className="font-bold text-[#0B1F3A]">التحديات اليومية والأسبوعية والشهادات</h3>
                {dailyChallenges.map((ch) => (
                  <div key={ch.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
                    <span className="font-semibold text-[#0B1F3A]">{ch.title}</span>
                    <span className="font-mono-num text-blue-700 font-bold">+{ch.rewardPoints} نقطة</span>
                  </div>
                ))}

                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-amber-600" />
                    ملف الإنجازات والشهادات ({certificates.length})
                  </div>
                  {certificates.length === 0 ? (
                    <p className="text-xs text-slate-500">اجتز أي اختبار بنسبة 80% فأعلى لإصدار شهادتك الفورية.</p>
                  ) : (
                    certificates.map((cert) => (
                      <div key={cert.id} className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs flex items-center justify-between">
                        <span className="font-bold text-amber-950">{cert.title}</span>
                        <span className="font-mono-num text-amber-800">{cert.scoreText}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Smart Academy Report & Personalized AI Plan */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-lg text-[#0B1F3A]">نظام الأكاديمية الذكية والتقرير الأسبوعي</h2>
                  <p className="text-xs text-slate-500">تحليل نقاط القوة والضعف واقتراح خطة مذاكرة ومراجعة مخصصة</p>
                </div>
                <button
                  onClick={handleGenerateSmartPlan}
                  disabled={loadingPlan}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  {loadingPlan ? 'جاري التحليل...' : 'توليد التقرير والخطة الذكية'}
                </button>
              </div>

              <input
                type="text"
                value={studyGoal}
                onChange={(e) => setStudyGoal(e.target.value)}
                placeholder="حدد هدفك الدراسي لهذا الأسبوع..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
              />

              {smartPlan ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-sm text-[#0B1F3A] leading-relaxed">
                    {smartPlan.weeklyReportSummary}
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1.5">
                      <div className="text-xs font-bold text-emerald-900">نقاط القوة</div>
                      {(smartPlan.strengths || []).map((s: string, i: number) => (
                        <div key={i} className="text-xs text-emerald-800">• {s}</div>
                      ))}
                    </div>
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
                      <div className="text-xs font-bold text-amber-900">نقاط تحتاج لتقوية</div>
                      {(smartPlan.weaknesses || []).map((w: string, i: number) => (
                        <div key={i} className="text-xs text-amber-800">• {w}</div>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-[#0B1F3A]">جدول المذاكرة الأسبوعي المقترح</div>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {(smartPlan.days || []).map((d: any, i: number) => (
                        <div key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                          <div className="font-bold text-[#0B1F3A]">{d.day} · {d.durationMinutes} دقيقة</div>
                          <div className="text-blue-700 mt-0.5">{d.focusTopic}</div>
                          <div className="text-slate-600 mt-0.5">{d.actionItem}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
                  <div className="font-bold text-[#0B1F3A]">سجل جلسات المذاكرة الأخيرة ({studySessions.length})</div>
                  {studySessions.slice(0, 5).map((s) => (
                    <div key={s.id} className="flex items-center justify-between py-1 border-b border-slate-200 last:border-0">
                      <span>{s.subject}</span>
                      <span className="font-mono-num">{s.minutes} دقيقة</span>
                    </div>
                  ))}
                  {studySessions.length === 0 && <p>ابدأ جلسة تركيز أو اضغط على زر التحليل لإنشاء خطتك الذكية.</p>}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: LIVE CLASSES, SCHEDULE, ATTENDANCE & LESSON ARCHIVE */}
        {activeTab === 'live_archive' && (
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <h2 className="font-bold text-lg text-[#0B1F3A]">جدول الحصص المباشرة والحضور والغياب</h2>
              <div className="space-y-3">
                {liveClasses.map((cls) => (
                  <div key={cls.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#0B1F3A] text-sm">{cls.title}</span>
                      <span className="text-xs font-mono-num text-blue-700">{cls.scheduledAt.slice(0, 10)}</span>
                    </div>
                    <div className="text-xs text-slate-600">المحاضر: {cls.instructorName} · {cls.subject}</div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={async () => {
                          if (!user) return onRequireAuth();
                          await apiFetch('/api/platform/education/attendance', {
                            method: 'POST',
                            body: JSON.stringify({ liveClassId: cls.id }),
                          });
                          setStatusMsg(`تم تسجيل حضورك في: ${cls.title}`);
                          loadOverview();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold"
                      >
                        تسجيل الحضور والانضمام
                      </button>
                      <button
                        onClick={() => onOpenCommunityChat('conv_public_study')}
                        className="px-3 py-1.5 rounded-lg bg-blue-100 text-blue-900 text-xs font-semibold"
                      >
                        فتح غرفة النقاش
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <h3 className="font-bold text-lg text-[#0B1F3A]">سجل الحضور وأرشيف الدروس</h3>
              <div className="space-y-2">
                {attendance.length === 0 ? (
                  <p className="text-xs text-slate-500">لم تسجل حضوراً في الحصص المباشرة بعد.</p>
                ) : (
                  attendance.map((a) => (
                    <div key={a.id} className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs flex items-center justify-between">
                      <span className="font-semibold text-emerald-950">{a.classTitle}</span>
                      <span className="font-bold text-emerald-700">{a.status}</span>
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
