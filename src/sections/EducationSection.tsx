import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Clock,
  Edit3,
  FileText,
  Film,
  GraduationCap,
  Image as ImageIcon,
  Layers,
  MessageSquare,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Timer,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import { apiFetch, withSessionQueryToken } from '../lib/api';
import { resolveAssetUrl } from '../lib/assets';
import { prepareCoverImageDataUrl, resolveMediaPlayableUrl, uploadMediaSmart } from '../lib/mediaStorage';
import { sanitizeHttpUrl, sanitizeMediaSrc } from '../lib/urlSafety';
import sciencesCoverImg from '../assets/images/cover_bac_sciences_1797254821952.jpg';
import svtEconCoverImg from '../assets/images/cover_bac_svt_econ_1797254823906.jpg';
import ProtectedVideoPlayer from '../components/ProtectedVideoPlayer';
import { AnimatedProgressRing, DynamicBackdrop } from '../components/DynamicBackdrop';
import { BAC_TRACKS, type RolePermissions, type UserProfile } from '../types';

interface EducationSectionProps {
  user: UserProfile | null;
  permissions: RolePermissions | null;
  onRequireAuth: () => void;
  onOpenAiWithContext: (mode: 'lesson', contextText: string) => void;
  onOpenExamSection: () => void;
  onOpenCommunityChat: (roomId?: string) => void;
  onUserStatsUpdate: (patch: Partial<UserProfile>) => void;
  quickAction?: { target: 'create_course' | 'add_subject'; nonce: number } | null;
}

type EduTab = 'courses' | 'libraries' | 'assignments' | 'academy';
type CourseViewMode = 'catalog' | 'player';
type LessonDetailTab = 'summary' | 'notes' | 'flashcards' | 'rate';

function resolveMediaUrl(raw?: string): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (val.startsWith('/api/')) {
    return withSessionQueryToken(val);
  }
  return sanitizeMediaSrc(val) || sanitizeHttpUrl(val, true);
}

export default function EducationSection({
  user,
  permissions,
  onRequireAuth,
  onOpenAiWithContext,
  onOpenExamSection,
  onOpenCommunityChat,
  onUserStatsUpdate,
  quickAction,
}: EducationSectionProps) {
  const [activeTab, setActiveTab] = useState<EduTab>('courses');
  const [subjects, setSubjects] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [dailyChallenges, setDailyChallenges] = useState<any[]>([]);
  const [studySessions, setStudySessions] = useState<any[]>([]);
  const [certificates, setCertificates] = useState<any[]>([]);
  const [collapsedUnits, setCollapsedUnits] = useState<Record<string, boolean>>({});

  // Course Catalog & Player Navigation
  const [courseViewMode, setCourseViewMode] = useState<CourseViewMode>('catalog');
  const [courseSearch, setCourseSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('الكل');
  const [stageFilter, setStageFilter] = useState('الكل');
  const [bacTrackFilter, setBacTrackFilter] = useState('الكل');
  const [levelFilter, setLevelFilter] = useState('الكل');
  const [onlyMyCourses, setOnlyMyCourses] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [selectedLesson, setSelectedLesson] = useState<any>(null);
  const [resolvedLessonVideoSrc, setResolvedLessonVideoSrc] = useState<string>('');
  const [lessonDetailTab, setLessonDetailTab] = useState<LessonDetailTab>('summary');
  const [showCreateCoursePanel, setShowCreateCoursePanel] = useState(false);
  const [showAddSubjectForm, setShowAddSubjectForm] = useState(false);
  const [newSubjectForm, setNewSubjectForm] = useState({
    name: '',
    stage: 'الثانية باكالوريا',
    grade: 'جميع المسالك',
    bacTrack: 'جميع المسالك',
    description: '',
    accentColor: '#2563EB',
    coverImageUrl: '',
  });
  const [showAddLessonForm, setShowAddLessonForm] = useState(false);
  const [editingCourse, setEditingCourse] = useState(false);
  const [editCourseForm, setEditCourseForm] = useState({
    title: '',
    subject: '',
    stage: 'الثانية باكالوريا',
    grade: 'الثانية باكالوريا',
    bacTrack: 'جميع المسالك',
    level: 'متوسط',
    description: '',
    thumbnailUrl: '',
  });
  const [showAddUnitBox, setShowAddUnitBox] = useState(false);
  const [newUnitTitleInput, setNewUnitTitleInput] = useState('');
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [editingUnitTitle, setEditingUnitTitle] = useState('');
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [editLessonForm, setEditLessonForm] = useState({
    title: '',
    durationMin: 15,
    videoUrl: '',
    thumbnailUrl: '',
    images: [] as string[],
    summary: '',
  });
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string>('');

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

  // Libraries (Terms, Laws, Grammar, Vocabulary) + User Custom Additions
  const [libraryKind, setLibraryKind] = useState<'terms' | 'laws' | 'grammar' | 'vocab'>('terms');
  const [librarySearch, setLibrarySearch] = useState('');
  const [customLibItems, setCustomLibItems] = useState<Record<'terms' | 'laws' | 'grammar' | 'vocab', Array<{ id: string; title: string; field: string; desc: string }>>>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('manara_custom_edu_lib_v1') || '{}');
      return {
        terms: Array.isArray(parsed.terms) ? parsed.terms : [],
        laws: Array.isArray(parsed.laws) ? parsed.laws : [],
        grammar: Array.isArray(parsed.grammar) ? parsed.grammar : [],
        vocab: Array.isArray(parsed.vocab) ? parsed.vocab : [],
      };
    } catch {
      return { terms: [], laws: [], grammar: [], vocab: [] };
    }
  });
  const [showAddLibForm, setShowAddLibForm] = useState(false);
  const [newLibEntry, setNewLibEntry] = useState({ title: '', field: '', desc: '' });

  // Assignments Submission & Teacher Grading
  const [submissionText, setSubmissionText] = useState('');
  const [activeAssignmentId, setActiveAssignmentId] = useState('');
  const [gradeInputs, setGradeInputs] = useState<Record<string, { score: string; feedback: string }>>({});

  // Create Course / Lesson / Assignment / Live Class (Owner & Moderators Only)
  const [newCourseForm, setNewCourseForm] = useState({
    title: '',
    subject: '',
    stage: 'الثانية باكالوريا',
    grade: 'الثانية باكالوريا',
    bacTrack: user?.bacTrack || 'العلوم الفيزيائية',
    level: 'متوسط',
    thumbnailUrl: '',
    unitTitle: 'الوحدة الأولى: الأساسيات',
    description: '',
    lessonTitle: '',
    lessonSummary: '',
    durationMin: 20,
    videoUrl: '',
    lessonThumbnailUrl: '',
    lessonImages: [] as string[],
  });
  const [courseVideoUploading, setCourseVideoUploading] = useState(false);

  const [newLessonForm, setNewLessonForm] = useState({
    unitId: '',
    newUnitTitle: '',
    title: '',
    durationMin: 15,
    videoUrl: '',
    thumbnailUrl: '',
    images: [] as string[],
    summary: '',
  });
  const [lessonVideoUploading, setLessonVideoUploading] = useState(false);

  const [newAssignForm, setNewAssignForm] = useState({ title: '', description: '', maxScore: 20 });

  // Focus Timer (Pomodoro) & Smart Academy Plan
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [focusSubject, setFocusSubject] = useState('اللغة العربية');
  const [studyGoal, setStudyGoal] = useState('تنظيم جدول المذاكرة ورفع التحصيل العلمي');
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
  const [claimingCert, setClaimingCert] = useState(false);

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) || null,
    [courses, selectedCourseId]
  );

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
        const loadedCourses = res.courses || [];
        setSubjects(res.subjects || []);
        setCourses(loadedCourses);
        setAssignments(res.assignments || []);
        setSubmissions(res.submissions || []);
        setDailyChallenges(res.dailyChallenges || []);
        setStudySessions(res.studySessions || []);
        setCertificates(res.certificates || []);

        if (selectedCourseId) {
          const updated = loadedCourses.find((c: any) => c.id === selectedCourseId);
          if (!updated) {
            setSelectedCourseId('');
            setSelectedLesson(null);
            setCourseViewMode('catalog');
          } else if (selectedLesson) {
            const allLessons = (updated.units || []).flatMap((u: any) => u.lessons || []);
            const foundLesson = allLessons.find((l: any) => l.id === selectedLesson.id);
            if (foundLesson) setSelectedLesson(foundLesson);
          }
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadOverview();
  }, [user?.uid]);

  useEffect(() => {
    if (!quickAction) return;
    setActiveTab('courses');
    setCourseViewMode('catalog');
    if (quickAction.target === 'create_course') {
      setShowCreateCoursePanel(true);
    } else if (quickAction.target === 'add_subject') {
      setShowAddSubjectForm(true);
    }
  }, [quickAction?.nonce]);

  // Video resume from last timestamp + idb:// media resolution + quick-resume save
  useEffect(() => {
    let active = true;
    const rawUrl = selectedLesson?.videoUrl || '';
    if (!rawUrl) {
      setResolvedLessonVideoSrc('');
    } else if (rawUrl.startsWith('idb://')) {
      resolveMediaPlayableUrl(rawUrl)
        .then((u) => {
          if (active) setResolvedLessonVideoSrc(u || '');
        })
        .catch(() => {
          if (active) setResolvedLessonVideoSrc('');
        });
    } else {
      setResolvedLessonVideoSrc(resolveMediaUrl(rawUrl));
    }

    if (selectedLesson?.title) {
      try {
        localStorage.setItem('manara_last_lesson_title', selectedLesson.title);
      } catch {
        // ignore
      }
    }

    if (selectedLesson && videoRef.current) {
      const savedPos = Number(localStorage.getItem(`manara_video_pos_${selectedLesson.id}`) || '0');
      if (savedPos > 1) {
        videoRef.current.currentTime = savedPos;
      }
      videoRef.current.playbackRate = videoSpeed;
    }

    return () => {
      active = false;
    };
  }, [selectedLesson?.id, selectedLesson?.videoUrl]);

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

  const canManageContent = Boolean(user && !user.isSuspended && user.tier >= 1 && user.tier <= 10);

  const stages = useMemo(
    () => ['الكل', ...Array.from(new Set([...subjects.map((s) => s.stage), ...courses.map((c) => c.stage)].filter(Boolean)))],
    [subjects, courses]
  );

  const allSubjectNames = useMemo(() => {
    const names = new Set<string>();
    subjects.forEach((s) => {
      if (s?.name) names.add(String(s.name).trim());
    });
    courses.forEach((c) => {
      if (c?.subject) names.add(String(c.subject).trim());
    });
    return Array.from(names);
  }, [subjects, courses]);

  const visibleCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return courses.filter((c) => {
      if (subjectFilter !== 'الكل' && String(c.subject || '').trim() !== subjectFilter) return false;
      if (stageFilter !== 'الكل' && c.stage !== stageFilter) return false;
      if (bacTrackFilter !== 'الكل' && (c.bacTrack || 'جميع المسالك') !== bacTrackFilter) return false;
      if (levelFilter !== 'الكل' && (c.level || 'متوسط') !== levelFilter) return false;
      if (onlyMyCourses && user) {
        const isEnrolled = Array.isArray(c.enrolledUids) && c.enrolledUids.includes(user.uid);
        const isAuthor = c.authorUid === user.uid;
        if (!isEnrolled && !isAuthor) return false;
      }
      if (!q) return true;
      return `${c.title} ${c.subject || ''} ${c.stage || ''} ${c.bacTrack || ''} ${c.grade || ''} ${c.authorName || ''} ${c.description || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [courses, courseSearch, subjectFilter, stageFilter, bacTrackFilter, levelFilter, onlyMyCourses, user]);

  const getCourseStats = (course: any) => {
    const units = Array.isArray(course?.units) ? course.units : [];
    const lessons = units.flatMap((u: any) => u.lessons || []);
    const totalMinutes = lessons.reduce((acc: number, l: any) => acc + (Number(l.durationMin) || 0), 0);
    const doneCount = lessons.filter((l: any) => completedLessons.includes(l.id)).length;
    const progressPct = lessons.length > 0 ? Math.round((doneCount / lessons.length) * 100) : 0;
    return {
      unitsCount: units.length,
      lessons,
      lessonsCount: lessons.length,
      totalMinutes,
      doneCount,
      progressPct,
    };
  };

  const academyKpis = useMemo(() => {
    const allLessons = courses.flatMap((c) => (c.units || []).flatMap((u: any) => u.lessons || []));
    const enrolledCount = user
      ? courses.filter((c) => (c.enrolledUids || []).includes(user.uid) || c.authorUid === user.uid).length
      : 0;
    const doneLessonsCount = allLessons.filter((l: any) => completedLessons.includes(l.id)).length;
    const overallPct = allLessons.length > 0 ? Math.round((doneLessonsCount / allLessons.length) * 100) : 0;
    return {
      totalCourses: courses.length,
      enrolledCount,
      doneLessonsCount,
      totalLessonsCount: allLessons.length,
      overallPct,
    };
  }, [courses, completedLessons, user]);

  const activeCourseStats = useMemo(() => getCourseStats(selectedCourse), [selectedCourse, completedLessons]);
  const activeLessonIdx = useMemo(
    () => activeCourseStats.lessons.findIndex((l: any) => l.id === selectedLesson?.id),
    [activeCourseStats.lessons, selectedLesson?.id]
  );

  const handleOpenCourse = async (course: any) => {
    if (user && !(course.enrolledUids || []).includes(user.uid)) {
      try {
        await apiFetch(`/api/platform/education/courses/${course.id}/enroll`, { method: 'POST' });
        loadOverview();
      } catch {
        // non-blocking enroll
      }
    }
    setSelectedCourseId(course.id);
    const first = course.units?.[0]?.lessons?.[0] || null;
    setSelectedLesson(first);
    setFlippedCardIdx(null);
    setLessonAiOutput('');
    setCourseViewMode('player');
  };

  const handleUploadCourseVideo = async (file: File, target: 'newCourse' | 'newLesson' | 'editLesson') => {
    if (!user) return onRequireAuth();
    if (target === 'newCourse') setCourseVideoUploading(true);
    else setLessonVideoUploading(true);
    try {
      const res = await uploadMediaSmart({
        file,
        title: file.name.replace(/\.[^.]+$/, ''),
        category: 'فيديوهات تعليمية',
        stage: newCourseForm.stage || 'الثانية باكالوريا',
        bacTrack: newCourseForm.bacTrack || user.bacTrack || 'جميع المسالك',
        thumbnailUrl:
          target === 'newCourse'
            ? newCourseForm.thumbnailUrl
            : target === 'editLesson'
            ? editLessonForm.thumbnailUrl
            : newLessonForm.thumbnailUrl,
        folderId: 'folder_root',
        visibility: 'public',
      });
      const url = res.file?.downloadUrl || `/api/files/${res.file?.id}/content`;
      if (target === 'newCourse') {
        setNewCourseForm((prev) => ({ ...prev, videoUrl: url }));
      } else if (target === 'editLesson') {
        setEditLessonForm((prev) => ({ ...prev, videoUrl: url }));
      } else {
        setNewLessonForm((prev) => ({ ...prev, videoUrl: url }));
      }
      setStatusMsg('تم رفع ملف الفيديو المحمي وربطه بالدرس بنجاح.');
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر رفع ملف الفيديو.');
    } finally {
      if (target === 'newCourse') setCourseVideoUploading(false);
      else setLessonVideoUploading(false);
    }
  };

  const handleUploadThumbnailImage = async (file: File, target: 'newCourse' | 'newLesson' | 'subject' | 'editCourse' | 'editLesson') => {
    try {
      const dataUrl = await prepareCoverImageDataUrl(file);
      if (target === 'newCourse') {
        setNewCourseForm((prev) => ({ ...prev, thumbnailUrl: dataUrl, lessonThumbnailUrl: dataUrl }));
      } else if (target === 'subject') {
        setNewSubjectForm((prev) => ({ ...prev, coverImageUrl: dataUrl }));
      } else if (target === 'editCourse') {
        setEditCourseForm((prev) => ({ ...prev, thumbnailUrl: dataUrl }));
      } else if (target === 'editLesson') {
        setEditLessonForm((prev) => ({ ...prev, thumbnailUrl: dataUrl }));
      } else {
        setNewLessonForm((prev) => ({ ...prev, thumbnailUrl: dataUrl }));
      }
      setStatusMsg('تم تجهيز الصورة وحفظها بنجاح.');
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر قراءة الصورة.');
    }
  };

  const handleUploadLessonImages = async (fileList: FileList | null, target: 'newCourse' | 'newLesson' | 'editLesson') => {
    if (!fileList || fileList.length === 0) return;
    try {
      const prepared: string[] = [];
      for (const file of Array.from(fileList).slice(0, 12)) {
        if (!file.type.startsWith('image/')) continue;
        const dataUrl = await prepareCoverImageDataUrl(file);
        prepared.push(dataUrl);
      }
      if (prepared.length === 0) return;
      if (target === 'newCourse') {
        setNewCourseForm((prev) => ({ ...prev, lessonImages: [...prev.lessonImages, ...prepared].slice(0, 12) }));
      } else if (target === 'editLesson') {
        setEditLessonForm((prev) => ({ ...prev, images: [...prev.images, ...prepared].slice(0, 12) }));
      } else {
        setNewLessonForm((prev) => ({ ...prev, images: [...prev.images, ...prepared].slice(0, 12) }));
      }
      setStatusMsg(`تم إرفاق ${prepared.length} صورة تعليمية للدرس.`);
    } catch (err: any) {
      setStatusMsg(err?.message || 'تعذر تجهيز الصور.');
    }
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newCourseForm.videoUrl.trim() && !sanitizeHttpUrl(newCourseForm.videoUrl, true)) {
      setStatusMsg('يرجى إدخال رابط فيديو صحيح يبدأ بـ https:// أو http://.');
      return;
    }
    if (newCourseForm.thumbnailUrl.trim() && !sanitizeMediaSrc(newCourseForm.thumbnailUrl)) {
      setStatusMsg('يرجى إدخال رابط صورة غلاف صحيح يبدأ بـ https:// أو رفع صورة.');
      return;
    }
    try {
      const res = await apiFetch('/api/platform/education/courses', {
        method: 'POST',
        body: JSON.stringify(newCourseForm),
      });
      setNewCourseForm({
        title: '',
        subject: '',
        stage: 'الثانية باكالوريا',
        grade: 'الثانية باكالوريا',
        bacTrack: user?.bacTrack || 'العلوم الفيزيائية',
        level: 'متوسط',
        thumbnailUrl: '',
        unitTitle: 'الوحدة الأولى: الأساسيات',
        description: '',
        lessonTitle: '',
        lessonSummary: '',
        durationMin: 20,
        videoUrl: '',
        lessonThumbnailUrl: '',
        lessonImages: [],
      });
      setShowCreateCoursePanel(false);
      setStatusMsg('تم نشر الكورس الأكاديمي بنجاح.');
      loadOverview();
      if (res.course) {
        setSelectedCourseId(res.course.id);
        const firstLesson = res.course.units?.[0]?.lessons?.[0] || null;
        setSelectedLesson(firstLesson);
      }
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const handleSaveCourseEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    try {
      await apiFetch(`/api/platform/education/courses/${selectedCourse.id}`, {
        method: 'PATCH',
        body: JSON.stringify(editCourseForm),
      });
      setEditingCourse(false);
      setStatusMsg('تم تحديث بيانات الكورس بنجاح.');
      loadOverview();
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر تحديث الكورس.');
    }
  };

  const handleAddUnit = async () => {
    if (!selectedCourse || newUnitTitleInput.trim().length < 2) return;
    try {
      await apiFetch(`/api/platform/education/courses/${selectedCourse.id}/units`, {
        method: 'POST',
        body: JSON.stringify({ title: newUnitTitleInput.trim() }),
      });
      setNewUnitTitleInput('');
      setShowAddUnitBox(false);
      setStatusMsg('تمت إضافة الوحدة الدراسية.');
      loadOverview();
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر إضافة الوحدة.');
    }
  };

  const handleRenameUnit = async (unitId: string) => {
    if (!selectedCourse || editingUnitTitle.trim().length < 2) return;
    try {
      await apiFetch(`/api/platform/education/courses/${selectedCourse.id}/units/${unitId}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: editingUnitTitle.trim() }),
      });
      setEditingUnitId(null);
      setEditingUnitTitle('');
      loadOverview();
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر تعديل اسم الوحدة.');
    }
  };

  const handleDeleteUnit = async (unitId: string) => {
    if (!selectedCourse) return;
    try {
      await apiFetch(`/api/platform/education/courses/${selectedCourse.id}/units/${unitId}`, {
        method: 'DELETE',
      });
      setStatusMsg('تم حذف الوحدة.');
      loadOverview();
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر حذف الوحدة.');
    }
  };

  const handleAddLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) return;
    if (newLessonForm.videoUrl.trim() && !sanitizeHttpUrl(newLessonForm.videoUrl, true)) {
      setStatusMsg('يرجى إدخال رابط فيديو صحيح يبدأ بـ https:// أو http://.');
      return;
    }
    if (newLessonForm.thumbnailUrl.trim() && !sanitizeMediaSrc(newLessonForm.thumbnailUrl)) {
      setStatusMsg('يرجى إدخال رابط صورة غلاف صحيح.');
      return;
    }
    try {
      const res = await apiFetch(`/api/platform/education/courses/${selectedCourse.id}/lessons`, {
        method: 'POST',
        body: JSON.stringify(newLessonForm),
      });
      setNewLessonForm({
        unitId: '',
        newUnitTitle: '',
        title: '',
        durationMin: 15,
        videoUrl: '',
        thumbnailUrl: '',
        images: [],
        summary: '',
      });
      setShowAddLessonForm(false);
      setStatusMsg('تمت إضافة الدرس إلى منهج الكورس بنجاح.');
      loadOverview();
      if (res.lesson) setSelectedLesson(res.lesson);
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const handleSaveLessonEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !editingLessonId) return;
    try {
      const res = await apiFetch(`/api/platform/education/courses/${selectedCourse.id}/lessons/${editingLessonId}`, {
        method: 'PATCH',
        body: JSON.stringify(editLessonForm),
      });
      setEditingLessonId(null);
      setStatusMsg('تم تحديث محتوى الدرس بنجاح.');
      loadOverview();
      if (res.lesson) setSelectedLesson(res.lesson);
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر تحديث الدرس.');
    }
  };

  const handleDeleteLesson = async (lessonId: string) => {
    if (!selectedCourse) return;
    try {
      await apiFetch(`/api/platform/education/courses/${selectedCourse.id}/lessons/${lessonId}`, {
        method: 'DELETE',
      });
      if (selectedLesson?.id === lessonId) setSelectedLesson(null);
      setStatusMsg('تم حذف الدرس.');
      loadOverview();
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر حذف الدرس.');
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireAuth();
    const cleanName = newSubjectForm.name.trim();
    if (!cleanName) return;
    try {
      await apiFetch('/api/platform/education/subjects', {
        method: 'POST',
        body: JSON.stringify({ ...newSubjectForm, name: cleanName }),
      });
      setNewSubjectForm({
        name: '',
        stage: 'المرحلة الثانوية',
        grade: 'عام',
        bacTrack: 'جميع المسالك',
        description: '',
        accentColor: '#2563EB',
        coverImageUrl: '',
      });
      setShowAddSubjectForm(false);
      setSubjectFilter(cleanName);
      setStatusMsg(`تمت إضافة مادة «${cleanName}» إلى قائمة المواد الدراسية بنجاح.`);
      loadOverview();
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر إضافة المادة الدراسية.');
    }
  };

  const handleDeleteSubject = async (subjectId: string, subjectName: string) => {
    try {
      await apiFetch(`/api/platform/education/subjects/${subjectId}`, { method: 'DELETE' });
      if (subjectFilter === subjectName) setSubjectFilter('الكل');
      setStatusMsg(`تم حذف مادة «${subjectName}».`);
      loadOverview();
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر حذف المادة.');
    }
  };

  const handleCreateStarterSubjects = async () => {
    if (!user) return onRequireAuth();
    const starter = [
      { name: 'الرياضيات', stage: 'الثانية باكالوريا', grade: 'العلوم الرياضية والفيزيائية', accentColor: '#2563EB' },
      { name: 'الفيزياء والكيمياء', stage: 'الثانية باكالوريا', grade: 'المسالك العلمية', accentColor: '#7C3AED' },
      { name: 'علوم الحياة والأرض', stage: 'الثانية باكالوريا', grade: 'SVT / العلوم الفيزيائية', accentColor: '#16A34A' },
      { name: 'الفلسفة', stage: 'الثانية باكالوريا', grade: 'جميع المسالك', accentColor: '#D97706' },
      { name: 'اللغة العربية', stage: 'الثانية باكالوريا', grade: 'الآداب والعلوم', accentColor: '#059669' },
      { name: 'التربية الإسلامية', stage: 'الثانية باكالوريا', grade: 'جميع المسالك', accentColor: '#0F766E' },
      { name: 'اللغة الإنجليزية', stage: 'الثانية باكالوريا', grade: 'جميع المسالك', accentColor: '#0284C7' },
    ];
    try {
      for (const item of starter) {
        await apiFetch('/api/platform/education/subjects', {
          method: 'POST',
          body: JSON.stringify(item),
        });
      }
      setStatusMsg('تمت إضافة حزمة مواد الثانية باكالوريا بنجاح، ويمكنك تخصيصها بحرية.');
      loadOverview();
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر إضافة مواد الباكالوريا.');
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    try {
      await apiFetch(`/api/platform/education/courses/${courseId}`, { method: 'DELETE' });
      setStatusMsg('تم حذف الكورس.');
      if (selectedCourseId === courseId) {
        setSelectedCourseId('');
        setSelectedLesson(null);
        setCourseViewMode('catalog');
      }
      loadOverview();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const handleClaimCourseCertificate = async () => {
    if (!user) return onRequireAuth();
    if (!selectedCourse || claimingCert) return;
    setClaimingCert(true);
    try {
      await apiFetch('/api/platform/education/certificates/claim', {
        method: 'POST',
        body: JSON.stringify({ courseId: selectedCourse.id, courseTitle: selectedCourse.title }),
      });
      setStatusMsg(`مبارك! تم إصدار شهادة إتمام كورس "${selectedCourse.title}" وإضافتها لملف إنجازاتك (+100 نقطة).`);
      loadOverview();
    } catch (err: any) {
      setStatusMsg(err.message);
    } finally {
      setClaimingCert(false);
    }
  };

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
    const builtIn = referenceLibraries[libraryKind].map((item) => ({ ...item, id: undefined as string | undefined, isCustom: false }));
    const custom = (customLibItems[libraryKind] || []).map((item) => ({ ...item, isCustom: true }));
    const list = [...custom, ...builtIn];
    const q = librarySearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((i) => `${i.title} ${i.field} ${i.desc}`.toLowerCase().includes(q));
  }, [libraryKind, librarySearch, customLibItems]);

  const handleAddCustomLibEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLibEntry.title.trim() || !newLibEntry.desc.trim()) return;
    const entry = {
      id: `lib_${Date.now()}`,
      title: newLibEntry.title.trim(),
      field: newLibEntry.field.trim() || 'مخصص',
      desc: newLibEntry.desc.trim(),
    };
    setCustomLibItems((prev) => {
      const next = { ...prev, [libraryKind]: [entry, ...(prev[libraryKind] || [])] };
      localStorage.setItem('manara_custom_edu_lib_v1', JSON.stringify(next));
      return next;
    });
    setNewLibEntry({ title: '', field: '', desc: '' });
    setShowAddLibForm(false);
    setStatusMsg('تمت إضافة المرجع العلمي إلى مكتبتك الشخصية بنجاح.');
  };

  const handleDeleteCustomLibEntry = (entryId: string) => {
    setCustomLibItems((prev) => {
      const next = { ...prev, [libraryKind]: (prev[libraryKind] || []).filter((item) => item.id !== entryId) };
      localStorage.setItem('manara_custom_edu_lib_v1', JSON.stringify(next));
      return next;
    });
  };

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

  const alreadyHasCert = Boolean(selectedCourse && certificates.some((c) => c.courseId === selectedCourse.id));

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#071224] text-[#0B1F3A] dark:text-slate-100 pb-12 transition-colors">
      {/* Navy & Dynamic Geometric Hero Banner */}
      <div className="relative bg-[#08172E] text-white overflow-hidden border-b border-slate-200 dark:border-slate-800">
        <img
          src={resolveAssetUrl('/src/assets/images/education_section_banner_1797110256589.jpg')}
          alt="التعليم والأكاديمية الذكية"
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-44 sm:h-56 object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08172E] via-[#0B1F3A]/80 to-[#0B1F3A]/30" />
        <DynamicBackdrop variant="education" />
        <div className="absolute inset-0 max-w-7xl mx-auto px-4 sm:px-6 flex flex-col justify-end pb-6 z-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 rounded-lg border border-sky-400/35 bg-[#0B1F3A]/85 px-2.5 py-1 text-[11px] font-bold text-sky-300 backdrop-blur-sm">
                <span>منصة تعليمية فائقة الجودة</span>
                <span>·</span>
                <span>أكاديمية الثانية باكالوريا والكورسات الذكية</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold text-white">
                أكاديمية المنارة للثانية باكالوريا
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onOpenCommunityChat('conv_public_study')}
                className="px-4 py-2.5 rounded-xl bg-white/12 border border-white/20 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 backdrop-blur-sm shadow-lg"
              >
                <MessageSquare className="w-4 h-4" />
                المجموعات الدراسية
              </button>
              <button
                onClick={onOpenExamSection}
                className="px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 shadow-lg"
              >
                <GraduationCap className="w-4 h-4" />
                بنك الأسئلة والاختبارات
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="sticky top-14 z-20 bg-white/95 dark:bg-[#0A1930]/95 backdrop-blur-xl border-b border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-2 overflow-x-auto py-2.5">
          <div className="flex items-center gap-2">
            {[
              { id: 'courses', label: 'الكورسات والمناهج الدراسية', icon: BookOpen },
              { id: 'libraries', label: 'المصطلحات والقوانين والنحو', icon: BookMarked },
              { id: 'assignments', label: 'الواجبات والتصحيح والتقييم', icon: FileText },
              { id: 'academy', label: 'الأكاديمية الذكية ومؤقت التركيز', icon: TrendingUp },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id as EduTab)}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-all ${
                    active
                      ? 'bg-[#0B1F3A] dark:bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {t.label}
                </button>
              );
            })}
          </div>
          {canManageContent && activeTab === 'courses' && (
            <button
              type="button"
              onClick={() => {
                setCourseViewMode('catalog');
                setShowCreateCoursePanel(true);
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold whitespace-nowrap shrink-0 shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              إنشاء كورس جديد
            </button>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {statusMsg && (
          <div className="bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/70 text-[#0B1F3A] dark:text-blue-100 rounded-xl px-4 py-2.5 text-sm flex items-center justify-between gap-3">
            <span>{statusMsg}</span>
            <button onClick={() => setStatusMsg('')} className="text-xs text-blue-700 dark:text-sky-300 underline whitespace-nowrap shrink-0">إغلاق</button>
          </div>
        )}

        {/* TAB 1: FULL LMS COURSES SYSTEM (CATALOG & INTERACTIVE COURSE PLAYER) */}
        {activeTab === 'courses' && (
          <div className="space-y-6">
            {/* Academy Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-700/70 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">الكورسات المتاحة</div>
                  <div className="text-2xl font-extrabold text-[#0B1F3A] dark:text-white font-mono-num mt-1">{academyKpis.totalCourses}</div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800/80 text-[#0B1F3A] dark:text-sky-400 flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
              </div>

              <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-700/70 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">مساراتي المسجلة</div>
                  <div className="text-2xl font-extrabold text-blue-700 dark:text-sky-400 font-mono-num mt-1">{academyKpis.enrolledCount}</div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
              </div>

              <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-700/70 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">الدروس المنجزة</div>
                  <div className="flex items-baseline gap-1.5 mt-1">
                    <span className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 font-mono-num">{academyKpis.doneLessonsCount}</span>
                    <span className="text-xs text-slate-400 font-mono-num">/ {academyKpis.totalLessonsCount}</span>
                  </div>
                </div>
                <AnimatedProgressRing
                  percent={academyKpis.overallPct}
                  size={48}
                  strokeWidth={5}
                  colorClass="text-emerald-600 dark:text-emerald-400"
                  trackClass="text-emerald-500/20"
                />
              </div>

              <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-700/70 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">الشهادات المحققة</div>
                  <div className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 font-mono-num mt-1">{certificates.length}</div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
              </div>
            </div>

            {courseViewMode === 'catalog' || !selectedCourse ? (
              <div className="space-y-6">
                {/* Streamlined Subjects & Catalog Controls Bar */}
                <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-700/70 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-extrabold text-sm sm:text-base text-[#0B1F3A] dark:text-white flex items-center gap-2">
                        <BookMarked className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                        المواد والمسارات التعليمية ({allSubjectNames.length})
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        تصفح الكورسات حسب المادة والشعبة والمستوى الدراسي
                      </p>
                    </div>
                    {canManageContent && (
                      <div className="flex flex-wrap items-center gap-2">
                        {subjects.length === 0 && (
                          <button
                            type="button"
                            onClick={handleCreateStarterSubjects}
                            className="px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/70 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-sky-300 text-xs font-bold whitespace-nowrap shrink-0 transition"
                          >
                            + حزمة مواد الباكالوريا
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (!user) return onRequireAuth();
                            setShowAddSubjectForm((v) => !v);
                          }}
                          className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#081428] hover:bg-slate-200 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-100 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                        >
                          {showAddSubjectForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                          {showAddSubjectForm ? 'إغلاق' : 'مادة جديدة'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowCreateCoursePanel(true)}
                          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm transition"
                        >
                          <Plus className="w-4 h-4" />
                          إنشاء كورس جديد
                        </button>
                      </div>
                    )}
                  </div>

                  {canManageContent && showAddSubjectForm && (
                    <form onSubmit={handleAddSubject} className="p-4 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700/70 space-y-3 text-xs">
                      <div className="grid sm:grid-cols-12 gap-2.5">
                        <input
                          type="text"
                          required
                          value={newSubjectForm.name}
                          onChange={(e) => setNewSubjectForm({ ...newSubjectForm, name: e.target.value })}
                          placeholder="اسم المادة (مثلاً: الرياضيات، الفيزياء...)"
                          className="sm:col-span-4 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100 font-semibold"
                        />
                        <select
                          value={newSubjectForm.bacTrack}
                          onChange={(e) => setNewSubjectForm({ ...newSubjectForm, bacTrack: e.target.value })}
                          className="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100"
                        >
                          {BAC_TRACKS.map((tr) => (
                            <option key={tr} value={tr}>{tr}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={newSubjectForm.description}
                          onChange={(e) => setNewSubjectForm({ ...newSubjectForm, description: e.target.value })}
                          placeholder="وصف مختصر للمادة (اختياري)"
                          className="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100"
                        />
                        <button
                          type="submit"
                          className="sm:col-span-2 py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold whitespace-nowrap"
                        >
                          حفظ المادة
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold cursor-pointer flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5" />
                          رفع صورة للمادة (اختياري)
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleUploadThumbnailImage(file, 'subject');
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {sanitizeMediaSrc(newSubjectForm.coverImageUrl) && (
                          <div className="flex items-center gap-2">
                            <img
                              src={sanitizeMediaSrc(newSubjectForm.coverImageUrl)}
                              alt="معاينة"
                              referrerPolicy="no-referrer"
                              className="h-9 w-14 rounded-lg object-cover border border-slate-300 dark:border-slate-700"
                            />
                            <button
                              type="button"
                              onClick={() => setNewSubjectForm({ ...newSubjectForm, coverImageUrl: '' })}
                              className="text-rose-600 dark:text-rose-400 underline"
                            >
                              إزالة
                            </button>
                          </div>
                        )}
                      </div>
                    </form>
                  )}

                  {/* Scrollable Subjects Tabs */}
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    <button
                      type="button"
                      onClick={() => setSubjectFilter('الكل')}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition ${
                        subjectFilter === 'الكل'
                          ? 'bg-[#0B1F3A] dark:bg-blue-600 text-white border-[#0B1F3A] dark:border-blue-600 shadow-sm'
                          : 'bg-slate-50 dark:bg-[#081428] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                      }`}
                    >
                      كل المواد ({courses.length})
                    </button>

                    {allSubjectNames.map((subName) => {
                      const subObj = subjects.find((s) => String(s.name).trim() === subName);
                      const count = courses.filter((c) => String(c.subject || '').trim() === subName).length;
                      const active = subjectFilter === subName;
                      const canDel = Boolean(subObj && canManageContent);
                      return (
                        <div
                          key={subName}
                          className={`inline-flex items-center rounded-xl border text-xs font-bold shrink-0 transition ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                              : 'bg-slate-50 dark:bg-[#081428] text-[#0B1F3A] dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSubjectFilter(subName)}
                            className="px-3 py-2 flex items-center gap-2 whitespace-nowrap"
                          >
                            {subObj?.coverImageUrl && sanitizeMediaSrc(subObj.coverImageUrl) ? (
                              <img
                                src={sanitizeMediaSrc(subObj.coverImageUrl)}
                                alt={subName}
                                referrerPolicy="no-referrer"
                                className="w-5 h-5 rounded-md object-cover shrink-0"
                              />
                            ) : subObj?.accentColor ? (
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: active ? '#FFFFFF' : subObj.accentColor }}
                              />
                            ) : null}
                            <span dir="auto" className="bidi-safe">{subName}</span>
                            <span className={`font-mono-num text-[11px] ${active ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'}`}>
                              ({count})
                            </span>
                          </button>
                          {canDel && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSubject(subObj.id, subName)}
                              title={`حذف مادة ${subName}`}
                              className={`pl-2.5 pr-1 py-2 opacity-75 hover:opacity-100 ${
                                active ? 'text-white' : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Unified Search & Filter Row */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[220px]">
                      <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={courseSearch}
                        onChange={(e) => setCourseSearch(e.target.value)}
                        placeholder="ابحث باسم الكورس أو المادة أو المحاضر..."
                        className="w-full pr-9 pl-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700 text-xs dark:text-slate-100 focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={bacTrackFilter}
                        onChange={(e) => setBacTrackFilter(e.target.value)}
                        aria-label="تصفية حسب مسلك الباكالوريا"
                        className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
                      >
                        <option value="الكل">المسلك: الكل</option>
                        {BAC_TRACKS.map((tr) => (
                          <option key={tr} value={tr}>{tr}</option>
                        ))}
                      </select>

                      <select
                        value={stageFilter}
                        onChange={(e) => setStageFilter(e.target.value)}
                        aria-label="تصفية حسب المرحلة"
                        className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
                      >
                        {stages.map((st) => (
                          <option key={st} value={st}>المرحلة: {st}</option>
                        ))}
                      </select>

                      <div className="inline-flex rounded-xl bg-slate-100 dark:bg-[#081428] p-1 border border-slate-200/80 dark:border-slate-700">
                        {['الكل', 'مبتدئ', 'متوسط', 'متقدم'].map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setLevelFilter(lvl)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition ${
                              levelFilter === lvl
                                ? 'bg-[#0B1F3A] dark:bg-blue-600 text-white shadow-sm'
                                : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                            }`}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>

                      {user && (
                        <button
                          type="button"
                          onClick={() => setOnlyMyCourses((v) => !v)}
                          className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition ${
                            onlyMyCourses
                              ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                              : 'bg-white dark:bg-[#081428] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                          }`}
                        >
                          مساراتي فقط
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Courses Catalog Grid */}
                {visibleCourses.length === 0 ? (
                  <div className="bg-white dark:bg-[#0D1E3A] border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-12 text-center space-y-3">
                    <BookOpen className="w-10 h-10 text-blue-600 dark:text-sky-400 mx-auto" />
                    <h3 className="font-bold text-lg text-[#0B1F3A] dark:text-white">
                      {courses.length === 0 ? 'لا توجد كورسات أكاديمية منشورة بعد' : 'لا توجد كورسات مطابقة لمعايير البحث'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                      {courses.length === 0
                        ? 'ابدأ ببناء مكتبة الكورسات الحقيقية للأكاديمية مع دعم الفيديو والصور والملخصات الذكية.'
                        : 'جرّب تغيير كلمات البحث أو إعادة ضبط المسلك والمستوى لعرض كافة الكورسات.'}
                    </p>
                    {canManageContent && courses.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setShowCreateCoursePanel(true)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm"
                      >
                        <Plus className="w-4 h-4" />
                        إنشاء أول كورس الآن
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {visibleCourses.map((c) => {
                      const stats = getCourseStats(c);
                      const isEnrolled = Boolean(user && ((c.enrolledUids || []).includes(user.uid) || c.authorUid === user.uid));
                      const fallbackCover =
                        String(c.bacTrack || c.subject || '').includes('الحياة') ||
                        String(c.bacTrack || c.subject || '').includes('اقتصاد') ||
                        String(c.bacTrack || c.subject || '').includes('آداب')
                          ? svtEconCoverImg
                          : sciencesCoverImg;
                      const cardCover = resolveMediaUrl(c.thumbnailUrl) || fallbackCover;
                      return (
                        <article
                          key={c.id}
                          className="group bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-700/70 hover:border-blue-500 dark:hover:border-sky-400 rounded-2xl overflow-hidden flex flex-col justify-between transition-all shadow-sm hover:shadow-xl"
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenCourse(c)}
                            className="relative aspect-video w-full overflow-hidden bg-slate-900 text-right block focus:outline-none"
                          >
                            <img
                              src={cardCover}
                              alt={c.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                e.currentTarget.src = fallbackCover;
                              }}
                              className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-transparent" />
                            <div className="absolute bottom-3 inset-x-3.5 flex items-end justify-between gap-2 text-white">
                              <div className="min-w-0">
                                <div className="text-[11px] font-bold text-sky-300 truncate">
                                  {c.subject || c.stage} · {c.level || 'متوسط'}
                                </div>
                                <div dir="auto" className="text-[11px] text-slate-200 truncate bidi-safe mt-0.5">
                                  الأستاذ: {c.authorName || 'أكاديمية المنارة'}
                                </div>
                              </div>
                              <span className="w-9 h-9 rounded-xl bg-blue-600/95 text-white flex items-center justify-center shrink-0 shadow-md group-hover:bg-blue-500 transition">
                                <Play className="w-4 h-4 fill-current" />
                              </span>
                            </div>
                          </button>

                          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                            <div className="space-y-2.5">
                              <div>
                                <button
                                  type="button"
                                  onClick={() => handleOpenCourse(c)}
                                  className="text-right w-full focus:outline-none"
                                >
                                  <h3 dir="auto" className="font-extrabold text-base text-[#0B1F3A] dark:text-white leading-snug group-hover:text-blue-700 dark:group-hover:text-sky-300 transition-colors line-clamp-2 bidi-safe">
                                    {c.title}
                                  </h3>
                                </button>
                                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1">
                                  {c.bacTrack || c.stage} · {stats.unitsCount} وحدة · {stats.lessonsCount} درس
                                </p>
                              </div>

                              {c.description && (
                                <p dir="auto" className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed bidi-safe">
                                  {c.description}
                                </p>
                              )}
                            </div>

                            <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-700/60">
                              <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                                <span className="flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                                  <span className="font-mono-num">{stats.totalMinutes} دقيقة</span>
                                </span>
                                <span className="flex items-center gap-1">
                                  <Users className="w-3.5 h-3.5 text-slate-400" />
                                  <span className="font-mono-num">{(c.enrolledUids || []).length} متعلم</span>
                                </span>
                                <span className="flex items-center gap-1">
                                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                                  <span className="font-mono-num font-bold">{c.ratingAvg || 5}/5</span>
                                </span>
                              </div>

                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-slate-500 dark:text-slate-400">نسبة الإنجاز</span>
                                  <span className="font-mono-num font-extrabold text-blue-700 dark:text-sky-400">{stats.progressPct}%</span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className="h-full bg-blue-600 dark:bg-sky-500 transition-all duration-300"
                                    style={{ width: `${stats.progressPct}%` }}
                                  />
                                </div>
                              </div>

                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => handleOpenCourse(c)}
                                  className="flex-1 py-2.5 px-3.5 rounded-xl bg-[#0B1F3A] dark:bg-blue-600 hover:bg-blue-700 dark:hover:bg-blue-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors shadow-sm"
                                >
                                  <Play className="w-3.5 h-3.5" />
                                  {isEnrolled ? 'متابعة التعلم' : 'الالتحاق بالكورس'}
                                </button>
                                {canManageContent && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCourse(c.id)}
                                    title="حذف الكورس"
                                    className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 shrink-0 transition"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                {/* Modal Course Creation Studio (Owner & Moderators Only) */}
                {canManageContent && showCreateCoursePanel && (
                  <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
                    <form
                      onSubmit={handleCreateCourse}
                      className="w-full max-w-3xl bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
                    >
                      <div className="px-5 py-4 bg-[#0B1F3A] text-white flex items-center justify-between gap-3 shrink-0">
                        <div>
                          <h3 className="font-extrabold text-base flex items-center gap-2">
                            <GraduationCap className="w-5 h-5 text-sky-400" />
                            استوديو إنشاء كورس أكاديمي
                          </h3>
                          <p className="text-[11px] text-slate-300 mt-0.5 flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                            حماية تلقائية للفيديو بالعلامة المائية + دعم الصور والشرائح
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowCreateCoursePanel(false)}
                          className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
                          aria-label="إغلاق النافذة"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="p-5 space-y-5 overflow-y-auto text-xs">
                        {/* Step 1: Course Info & Cover */}
                        <div className="space-y-3">
                          <div className="font-extrabold text-sm text-[#0B1F3A] dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
                            1. البيانات الأساسية والغلاف
                          </div>
                          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                            <input
                              type="text"
                              required
                              value={newCourseForm.title}
                              onChange={(e) => setNewCourseForm({ ...newCourseForm, title: e.target.value })}
                              placeholder="عنوان الكورس (مثلاً: النهايات والاتصال)"
                              className="sm:col-span-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                            />
                            <input
                              type="text"
                              list="education-subjects-list"
                              value={newCourseForm.subject}
                              onChange={(e) => setNewCourseForm({ ...newCourseForm, subject: e.target.value })}
                              placeholder="اختر المادة أو اكتبها"
                              className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                            />
                            <datalist id="education-subjects-list">
                              {allSubjectNames.map((subName) => (
                                <option key={subName} value={subName} />
                              ))}
                            </datalist>
                            <select
                              value={newCourseForm.level}
                              onChange={(e) => setNewCourseForm({ ...newCourseForm, level: e.target.value })}
                              className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 font-semibold"
                            >
                              <option value="مبتدئ">المستوى: مبتدئ</option>
                              <option value="متوسط">المستوى: متوسط</option>
                              <option value="متقدم">المستوى: متقدم</option>
                            </select>
                          </div>

                          <div className="grid sm:grid-cols-2 gap-2.5">
                            <select
                              value={newCourseForm.bacTrack}
                              onChange={(e) => setNewCourseForm({ ...newCourseForm, bacTrack: e.target.value })}
                              className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 font-semibold"
                            >
                              {BAC_TRACKS.map((tr) => (
                                <option key={tr} value={tr}>الشعبة: {tr}</option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={newCourseForm.stage}
                              onChange={(e) => setNewCourseForm({ ...newCourseForm, stage: e.target.value })}
                              placeholder="المرحلة (مثلاً: الثانية باكالوريا)"
                              className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                            />
                          </div>

                          <textarea
                            rows={2}
                            value={newCourseForm.description}
                            onChange={(e) => setNewCourseForm({ ...newCourseForm, description: e.target.value })}
                            placeholder="وصف الكورس وأهدافه التعليمية..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                          />

                          <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-[#081428]/80 p-3 space-y-2">
                            <div className="font-bold text-slate-700 dark:text-slate-200">
                              صورة غلاف الكورس (اختياري — رابط مباشر أو رفع صورة)
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="url"
                                dir="ltr"
                                value={newCourseForm.thumbnailUrl.startsWith('data:') ? '' : newCourseForm.thumbnailUrl}
                                onChange={(e) =>
                                  setNewCourseForm({
                                    ...newCourseForm,
                                    thumbnailUrl: e.target.value,
                                    lessonThumbnailUrl: e.target.value,
                                  })
                                }
                                placeholder="https://example.com/course-cover.jpg"
                                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100 text-left"
                              />
                              <label className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer whitespace-nowrap shrink-0">
                                رفع صورة غلاف
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp,image/gif"
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) handleUploadThumbnailImage(file, 'newCourse');
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              {newCourseForm.thumbnailUrl && (
                                <button
                                  type="button"
                                  onClick={() => setNewCourseForm({ ...newCourseForm, thumbnailUrl: '', lessonThumbnailUrl: '' })}
                                  className="px-2.5 py-2 rounded-xl border border-rose-300 text-rose-600 dark:text-rose-300 font-semibold"
                                >
                                  إزالة
                                </button>
                              )}
                            </div>
                            {sanitizeMediaSrc(newCourseForm.thumbnailUrl) && (
                              <img
                                src={sanitizeMediaSrc(newCourseForm.thumbnailUrl)}
                                alt="معاينة الغلاف"
                                referrerPolicy="no-referrer"
                                className="h-24 w-44 rounded-xl object-cover border border-slate-300 dark:border-slate-700"
                              />
                            )}
                          </div>
                        </div>

                        {/* Step 2: Unit 1 & Opening Lesson */}
                        <div className="space-y-3">
                          <div className="font-extrabold text-sm text-[#0B1F3A] dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
                            2. الوحدة الأولى والدرس الافتتاحي
                          </div>

                          <div className="grid sm:grid-cols-4 gap-2.5">
                            <input
                              type="text"
                              value={newCourseForm.unitTitle}
                              onChange={(e) => setNewCourseForm({ ...newCourseForm, unitTitle: e.target.value })}
                              placeholder="عنوان الوحدة الأولى"
                              className="sm:col-span-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                            />
                            <input
                              type="text"
                              required
                              value={newCourseForm.lessonTitle}
                              onChange={(e) => setNewCourseForm({ ...newCourseForm, lessonTitle: e.target.value })}
                              placeholder="عنوان الدرس الأول"
                              className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                            />
                            <input
                              type="number"
                              min={1}
                              max={240}
                              value={newCourseForm.durationMin}
                              onChange={(e) => setNewCourseForm({ ...newCourseForm, durationMin: Number(e.target.value) || 15 })}
                              placeholder="المدة (د)"
                              className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 font-mono-num"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={newCourseForm.videoUrl}
                              onChange={(e) => setNewCourseForm({ ...newCourseForm, videoUrl: e.target.value })}
                              placeholder="رابط فيديو مباشر (MP4 / YouTube / Vimeo / Drive) أو ارفع من جهازك..."
                              dir="ltr"
                              className="flex-1 min-w-[220px] px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 text-left"
                            />
                            <label className="px-3.5 py-2.5 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0">
                              <Upload className="w-3.5 h-3.5" />
                              {courseVideoUploading ? 'جاري الرفع...' : 'رفع فيديو محمي'}
                              <input
                                type="file"
                                accept="video/*"
                                className="hidden"
                                disabled={courseVideoUploading}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) handleUploadCourseVideo(file, 'newCourse');
                                }}
                              />
                            </label>
                          </div>

                          <textarea
                            rows={2}
                            value={newCourseForm.lessonSummary}
                            onChange={(e) => setNewCourseForm({ ...newCourseForm, lessonSummary: e.target.value })}
                            placeholder="ملخص الدرس ونقاط المراجعة الأساسية..."
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                          />

                          <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-[#081428]/80 p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                                <ImageIcon className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                                صور السبورة والشرائح التوضيحية ({newCourseForm.lessonImages.length}/12)
                              </span>
                              <label className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer whitespace-nowrap">
                                + رفع صور للدرس
                                <input
                                  type="file"
                                  multiple
                                  accept="image/png,image/jpeg,image/webp,image/gif"
                                  className="hidden"
                                  onChange={(e) => {
                                    handleUploadLessonImages(e.target.files, 'newCourse');
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            </div>
                            {newCourseForm.lessonImages.length > 0 && (
                              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
                                {newCourseForm.lessonImages.map((imgUrl, idx) => (
                                  <div key={idx} className="relative group rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 aspect-video bg-slate-900">
                                    <img src={imgUrl} alt={`شريحة ${idx + 1}`} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setNewCourseForm((prev) => ({
                                          ...prev,
                                          lessonImages: prev.lessonImages.filter((_, i) => i !== idx),
                                        }))
                                      }
                                      className="absolute top-1 left-1 p-1 rounded-md bg-rose-600 text-white"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#081428] border-t border-slate-200 dark:border-slate-700 flex items-center justify-end gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setShowCreateCoursePanel(false)}
                          className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold"
                        >
                          إلغاء
                        </button>
                        <button
                          type="submit"
                          disabled={courseVideoUploading}
                          className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold whitespace-nowrap shadow-sm disabled:opacity-50"
                        >
                          اعتماد ونشر الكورس
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            ) : (
              /* INTERACTIVE 2-COLUMN LMS COURSE THEATER */
              <div className="space-y-5">
                {/* Course Theater Breadcrumb & Progress Header */}
                <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-700/70 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setCourseViewMode('catalog')}
                      className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#081428] hover:bg-slate-200 dark:hover:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                    >
                      <ArrowRight className="w-4 h-4" />
                      دليل الكورسات
                    </button>
                    <div className="min-w-0">
                      <div className="text-[11px] text-blue-700 dark:text-sky-400 font-bold truncate">
                        {selectedCourse.subject || selectedCourse.stage} · {selectedCourse.bacTrack || 'جميع المسالك'} · {selectedCourse.level || 'متوسط'}
                      </div>
                      <h2 dir="auto" className="font-extrabold text-base sm:text-xl text-[#0B1F3A] dark:text-white truncate bidi-safe">
                        {selectedCourse.title}
                      </h2>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="hidden sm:flex items-center gap-2.5 bg-slate-50 dark:bg-[#081428] border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-2">
                      <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300 font-mono-num">
                        {activeCourseStats.doneCount}/{activeCourseStats.lessonsCount} درس
                      </div>
                      <div className="w-24 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div className="h-full bg-emerald-600 dark:bg-emerald-400 transition-all" style={{ width: `${activeCourseStats.progressPct}%` }} />
                      </div>
                      <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 font-mono-num">
                        {activeCourseStats.progressPct}%
                      </span>
                    </div>

                    {canManageContent && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditCourseForm({
                            title: selectedCourse.title || '',
                            subject: selectedCourse.subject || '',
                            stage: selectedCourse.stage || 'الثانية باكالوريا',
                            grade: selectedCourse.grade || 'الثانية باكالوريا',
                            bacTrack: selectedCourse.bacTrack || 'جميع المسالك',
                            level: selectedCourse.level || 'متوسط',
                            description: selectedCourse.description || '',
                            thumbnailUrl: selectedCourse.thumbnailUrl || '',
                          });
                          setEditingCourse((v) => !v);
                        }}
                        className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#081428] hover:bg-slate-200 dark:hover:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        {editingCourse ? 'إلغاء التعديل' : 'تعديل الكورس'}
                      </button>
                    )}

                    {activeCourseStats.lessonsCount > 0 && activeCourseStats.progressPct === 100 && (
                      <button
                        type="button"
                        disabled={claimingCert || alreadyHasCert}
                        onClick={handleClaimCourseCertificate}
                        className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                          alreadyHasCert
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700'
                            : 'bg-amber-500 hover:bg-amber-400 text-[#0B1F3A] shadow-sm'
                        }`}
                      >
                        <Award className="w-4 h-4" />
                        {alreadyHasCert ? 'تم إصدار الشهادة' : claimingCert ? 'جاري الإصدار...' : 'إصدار شهادة إتمام الكورس'}
                      </button>
                    )}
                  </div>
                </div>

                {canManageContent && editingCourse && (
                  <form onSubmit={handleSaveCourseEdit} className="bg-white dark:bg-[#0D1E3A] border border-blue-300 dark:border-blue-800 rounded-2xl p-4 space-y-3 text-xs">
                    <div className="font-bold text-sm text-[#0B1F3A] dark:text-white">تعديل معلومات وغلاف الكورس</div>
                    <div className="grid sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        required
                        value={editCourseForm.title}
                        onChange={(e) => setEditCourseForm({ ...editCourseForm, title: e.target.value })}
                        placeholder="عنوان الكورس"
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={editCourseForm.subject}
                        onChange={(e) => setEditCourseForm({ ...editCourseForm, subject: e.target.value })}
                        placeholder="المادة"
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                      />
                      <select
                        value={editCourseForm.bacTrack}
                        onChange={(e) => setEditCourseForm({ ...editCourseForm, bacTrack: e.target.value })}
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                      >
                        {BAC_TRACKS.map((tr) => (
                          <option key={tr} value={tr}>{tr}</option>
                        ))}
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      value={editCourseForm.description}
                      onChange={(e) => setEditCourseForm({ ...editCourseForm, description: e.target.value })}
                      placeholder="وصف الكورس..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="url"
                        dir="ltr"
                        value={editCourseForm.thumbnailUrl.startsWith('data:') ? '' : editCourseForm.thumbnailUrl}
                        onChange={(e) => setEditCourseForm({ ...editCourseForm, thumbnailUrl: e.target.value })}
                        placeholder="رابط صورة غلاف الكورس..."
                        className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 text-left"
                      />
                      <label className="px-3 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold cursor-pointer">
                        تغيير صورة الغلاف
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadThumbnailImage(f, 'editCourse');
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button type="submit" className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold">
                        حفظ تعديلات الكورس
                      </button>
                    </div>
                  </form>
                )}

                <div className="grid lg:grid-cols-12 gap-6 items-start">
                  {/* Primary Lesson Stage & Protected Video Player */}
                  <div className="lg:col-span-8 space-y-5">
                    {selectedLesson ? (
                      <>
                        <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-700/70 rounded-2xl p-5 space-y-4 shadow-sm">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="text-xs text-blue-700 dark:text-sky-400 font-bold">
                                الدرس {activeLessonIdx >= 0 ? activeLessonIdx + 1 : 1} من {activeCourseStats.lessonsCount || 1}
                              </div>
                              <h3 dir="auto" className="text-xl font-extrabold text-[#0B1F3A] dark:text-white mt-0.5 bidi-safe">
                                {selectedLesson.title}
                              </h3>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {canManageContent && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (editingLessonId === selectedLesson.id) {
                                      setEditingLessonId(null);
                                    } else {
                                      setEditingLessonId(selectedLesson.id);
                                      setEditLessonForm({
                                        title: selectedLesson.title || '',
                                        durationMin: selectedLesson.durationMin || 15,
                                        videoUrl: selectedLesson.videoUrl || '',
                                        thumbnailUrl: selectedLesson.thumbnailUrl || '',
                                        images: Array.isArray(selectedLesson.images) ? selectedLesson.images : [],
                                        summary: selectedLesson.summary || '',
                                      });
                                    }
                                  }}
                                  className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  {editingLessonId === selectedLesson.id ? 'إغلاق التعديل' : 'تعديل الدرس والصور'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => toggleLessonComplete(selectedLesson.id)}
                                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition ${
                                  completedLessons.includes(selectedLesson.id)
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-slate-50 dark:bg-[#081428] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-500'
                                }`}
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                {completedLessons.includes(selectedLesson.id) ? 'تم الإكمال' : 'تحديد كمكتمل'}
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenAiWithContext('lesson', `${selectedLesson.title}: ${selectedLesson.summary}`)}
                                className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] dark:bg-blue-600 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                              >
                                <Sparkles className="w-4 h-4 text-sky-300" />
                                اسأل المعلم الذكي
                              </button>
                            </div>
                          </div>

                          {canManageContent && editingLessonId === selectedLesson.id && (
                            <form onSubmit={handleSaveLessonEdit} className="p-4 rounded-xl bg-slate-50 dark:bg-[#081428] border border-blue-300 dark:border-blue-800 space-y-2.5 text-xs">
                              <div className="font-bold text-[#0B1F3A] dark:text-white">تعديل محتوى الدرس والفيديو والصور</div>
                              <div className="grid sm:grid-cols-3 gap-2">
                                <input
                                  type="text"
                                  required
                                  value={editLessonForm.title}
                                  onChange={(e) => setEditLessonForm({ ...editLessonForm, title: e.target.value })}
                                  placeholder="عنوان الدرس"
                                  className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A]"
                                />
                                <input
                                  type="number"
                                  min={1}
                                  value={editLessonForm.durationMin}
                                  onChange={(e) => setEditLessonForm({ ...editLessonForm, durationMin: Number(e.target.value) || 15 })}
                                  placeholder="المدة"
                                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] font-mono-num"
                                />
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={editLessonForm.videoUrl}
                                  onChange={(e) => setEditLessonForm({ ...editLessonForm, videoUrl: e.target.value })}
                                  placeholder="رابط الفيديو..."
                                  className="flex-1 min-w-[180px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] text-left"
                                />
                                <label className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-bold cursor-pointer">
                                  رفع فيديو
                                  <input
                                    type="file"
                                    accept="video/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) handleUploadCourseVideo(f, 'editLesson');
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                                <label className="px-3 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold cursor-pointer">
                                  + رفع صور للدرس ({editLessonForm.images.length})
                                  <input
                                    type="file"
                                    multiple
                                    accept="image/png,image/jpeg,image/webp,image/gif"
                                    className="hidden"
                                    onChange={(e) => {
                                      handleUploadLessonImages(e.target.files, 'editLesson');
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              </div>
                              {editLessonForm.images.length > 0 && (
                                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                                  {editLessonForm.images.map((im, idx) => (
                                    <div key={idx} className="relative rounded-lg overflow-hidden aspect-video bg-slate-900 border border-slate-300 dark:border-slate-700">
                                      <img src={im} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditLessonForm((prev) => ({
                                            ...prev,
                                            images: prev.images.filter((_, i) => i !== idx),
                                          }))
                                        }
                                        className="absolute top-1 left-1 p-0.5 rounded bg-rose-600 text-white"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                              <textarea
                                rows={2}
                                value={editLessonForm.summary}
                                onChange={(e) => setEditLessonForm({ ...editLessonForm, summary: e.target.value })}
                                placeholder="ملخص الدرس"
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A]"
                              />
                              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-bold">
                                حفظ تعديلات الدرس
                              </button>
                            </form>
                          )}

                          {/* Protected Video Player OR Rich Lesson Text Stage */}
                          {selectedLesson.videoUrl ? (
                            <ProtectedVideoPlayer
                              src={resolvedLessonVideoSrc || resolveMediaUrl(selectedLesson.videoUrl)}
                              poster={resolveMediaUrl(selectedLesson.thumbnailUrl || selectedCourse.thumbnailUrl)}
                              title={`${selectedCourse.title} — ${selectedLesson.title}`}
                              storageKey={`manara_video_pos_${selectedLesson.id}`}
                              viewerName={user?.displayName || 'طالب / زائر المنارة'}
                              viewerAiId={user?.aiId || 'MNR-GUEST'}
                              notes={lessonNotes[selectedLesson.id] || []}
                              videoRefExternal={videoRef}
                              onSpeedChange={(sp) => setVideoSpeed(sp)}
                              onQuickAddNote={(sec, clock) => {
                                setNoteInput((prev) => (prev ? prev : `ملاحظة عند ${clock}: `));
                                setLessonDetailTab('notes');
                                setStatusMsg(`تم تحديد الدقيقة ${clock} (${Math.floor(sec)} ثانية) — اكتب ملاحظتك واضغط حفظ.`);
                              }}
                            />
                          ) : (
                            <div className="rounded-2xl bg-slate-900 dark:bg-[#081428] text-white p-6 border border-slate-800 dark:border-slate-700 space-y-2">
                              <div className="flex items-center gap-2 text-sky-300 text-xs font-bold">
                                <Film className="w-4 h-4" />
                                درس نصي وتفاعلي (بدون فيديو مرفق)
                              </div>
                              <p dir="auto" className="text-sm text-slate-200 leading-relaxed bidi-safe">
                                {selectedLesson.summary || 'استخدم أدوات الذكاء الاصطناعي أدناه لإنشاء ملخص ذكي وبطاقات مراجعة فورية لهذا الدرس.'}
                              </p>
                            </div>
                          )}

                          {/* Lesson Slides & Board Photos Gallery */}
                          {Array.isArray(selectedLesson.images) && selectedLesson.images.length > 0 && (
                            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-700/60">
                              <div className="text-xs font-bold text-[#0B1F3A] dark:text-sky-300 flex items-center gap-1.5">
                                <ImageIcon className="w-4 h-4" />
                                صور وشرائح الدرس التوضيحية ({selectedLesson.images.length}) — اضغط للتكبير
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                {selectedLesson.images.map((imgUrl: string, idx: number) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => setLightboxImageUrl(resolveMediaUrl(imgUrl) || imgUrl)}
                                    className="group relative aspect-video rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900"
                                  >
                                    <img
                                      src={resolveMediaUrl(imgUrl) || imgUrl}
                                      alt={`صورة الدرس ${idx + 1}`}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                    />
                                    <span className="absolute bottom-1.5 left-1.5 p-1 rounded-lg bg-slate-950/75 text-white opacity-90">
                                      <ZoomIn className="w-3.5 h-3.5" />
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Prev / Complete & Continue Bar */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-700/60">
                            <button
                              type="button"
                              disabled={activeLessonIdx <= 0}
                              onClick={() => {
                                const prev = activeCourseStats.lessons[activeLessonIdx - 1];
                                if (prev) setSelectedLesson(prev);
                              }}
                              className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#081428] hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1 disabled:opacity-40 whitespace-nowrap"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                              الدرس السابق
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (!completedLessons.includes(selectedLesson.id)) {
                                  toggleLessonComplete(selectedLesson.id);
                                }
                                const next = activeCourseStats.lessons[activeLessonIdx + 1];
                                if (next) setSelectedLesson(next);
                                else setStatusMsg('أنهيت جميع دروس هذا الكورس! يمكنك الآن إصدار شهادة الإتمام.');
                              }}
                              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                            >
                              {activeLessonIdx + 1 < activeCourseStats.lessonsCount ? 'إكمال والانتقال للدرس التالي' : 'إتمام الدرس الأخير'}
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Tabbed Lesson Workspace */}
                        <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-700/70 rounded-2xl p-5 space-y-4 shadow-sm">
                          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-700/70 pb-3">
                            {[
                              { id: 'summary', label: 'الملخص وأدوات AI' },
                              { id: 'notes', label: `الملاحظات الزمنية (${(lessonNotes[selectedLesson.id] || []).length})` },
                              { id: 'flashcards', label: 'بطاقات المراجعة' },
                              { id: 'rate', label: 'تقييم الكورس' },
                            ].map((tab) => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setLessonDetailTab(tab.id as LessonDetailTab)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition ${
                                  lessonDetailTab === tab.id
                                    ? 'bg-[#0B1F3A] dark:bg-blue-600 text-white'
                                    : 'bg-slate-100 dark:bg-[#081428] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                                }`}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>

                          {lessonDetailTab === 'summary' && (
                            <div className="space-y-4">
                              <p dir="auto" className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed bidi-safe">
                                {selectedLesson.summary}
                              </p>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={lessonAiLoading}
                                  onClick={() => runLessonAiTool('summary')}
                                  className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/70 text-[#0B1F3A] dark:text-sky-300 border border-blue-200 dark:border-blue-800 text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
                                >
                                  <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                                  تلخيص ذكي AI
                                </button>
                                <button
                                  type="button"
                                  disabled={lessonAiLoading}
                                  onClick={() => runLessonAiTool('flashcards')}
                                  className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/70 text-[#0B1F3A] dark:text-sky-300 border border-blue-200 dark:border-blue-800 text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
                                >
                                  <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                                  بطاقات مراجعة AI
                                </button>
                                <button
                                  type="button"
                                  disabled={lessonAiLoading}
                                  onClick={() => runLessonAiTool('mindmap')}
                                  className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/70 text-[#0B1F3A] dark:text-sky-300 border border-blue-200 dark:border-blue-800 text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
                                >
                                  <TrendingUp className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                                  خريطة ذهنية AI
                                </button>
                                {lessonAiLoading && (
                                  <span className="text-xs text-blue-700 dark:text-sky-300 font-semibold">جاري التوليد بالذكاء الاصطناعي...</span>
                                )}
                              </div>

                              {lessonAiOutput && (
                                <div className="p-4 rounded-xl bg-slate-900 dark:bg-[#081428] text-slate-100 border border-blue-500/40 text-xs leading-relaxed whitespace-pre-wrap space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="font-bold text-sky-300 flex items-center gap-1.5">
                                      <Sparkles className="w-3.5 h-3.5" />
                                      مخرجات المساعد الذكي للدرس
                                    </span>
                                    <button type="button" onClick={() => setLessonAiOutput('')} className="text-[11px] text-slate-400 hover:text-white underline">
                                      إخفاء
                                    </button>
                                  </div>
                                  <div dir="auto" className="bidi-safe">{lessonAiOutput}</div>
                                </div>
                              )}

                              {selectedLesson.mindMap && (
                                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700/70 space-y-2">
                                  <div className="text-center font-bold text-sm text-white bg-[#0B1F3A] dark:bg-blue-600 py-1.5 rounded-lg">
                                    {selectedLesson.mindMap.root}
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {(selectedLesson.mindMap.branches || []).map((b: any, i: number) => (
                                      <div key={i} className="p-2.5 rounded-lg bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-700">
                                        <div className="font-bold text-xs text-blue-700 dark:text-sky-400">{b.label}</div>
                                        <ul className="mt-1 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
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
                          )}

                          {lessonDetailTab === 'notes' && (
                            <div className="space-y-3">
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  value={noteInput}
                                  onChange={(e) => setNoteInput(e.target.value)}
                                  placeholder="دوّن ملاحظة مرتبطة بلحظة الفيديو الحالية..."
                                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-slate-100 text-xs"
                                />
                                <button onClick={addTimestampNote} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold whitespace-nowrap">
                                  حفظ الملاحظة
                                </button>
                              </div>
                              {(lessonNotes[selectedLesson.id] || []).length === 0 ? (
                                <p className="text-xs text-slate-500 dark:text-slate-400">لا توجد ملاحظات مسجلة لهذا الدرس بعد.</p>
                              ) : (
                                <div className="space-y-1.5">
                                  {(lessonNotes[selectedLesson.id] || []).map((n, i) => (
                                    <button
                                      key={i}
                                      type="button"
                                      onClick={() => {
                                        const sec = typeof n.seconds === 'number' ? n.seconds : parseInt(n.time, 10) || 0;
                                        if (videoRef.current) videoRef.current.currentTime = sec;
                                      }}
                                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#081428] hover:bg-blue-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs flex items-center justify-between text-right transition"
                                    >
                                      <span dir="auto" className="bidi-safe">{n.text}</span>
                                      <span className="font-mono-num text-blue-700 dark:text-sky-400 font-bold">{n.time}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {lessonDetailTab === 'flashcards' && (
                            <div className="space-y-2.5">
                              {(selectedLesson.flashcards || []).length === 0 ? (
                                <p className="text-xs text-slate-500 dark:text-slate-400">لا توجد بطاقات مراجعة يدوية — يمكنك توليدها عبر زر "بطاقات مراجعة AI".</p>
                              ) : (
                                (selectedLesson.flashcards || []).map((fc: any, idx: number) => {
                                  const flipped = flippedCardIdx === idx;
                                  return (
                                    <button
                                      key={idx}
                                      onClick={() => setFlippedCardIdx(flipped ? null : idx)}
                                      className={`w-full text-right p-4 rounded-xl border transition-colors ${
                                        flipped
                                          ? 'bg-[#0B1F3A] dark:bg-blue-600 text-white border-[#0B1F3A] dark:border-blue-600'
                                          : 'bg-blue-50/60 dark:bg-[#081428] border-blue-200 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-100'
                                      }`}
                                    >
                                      <div className="text-[11px] opacity-75 mb-1">{flipped ? 'الإجابة:' : 'السؤال (اضغط لكشف الإجابة):'}</div>
                                      <div className="font-semibold text-sm">{flipped ? fc.back : fc.front}</div>
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          )}

                          {lessonDetailTab === 'rate' && (
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                value={ratingScore}
                                onChange={(e) => setRatingScore(Number(e.target.value))}
                                className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-slate-100 text-xs"
                              >
                                {[5, 4, 3, 2, 1].map((n) => (
                                  <option key={n} value={n}>{n} نجوم</option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={ratingComment}
                                onChange={(e) => setRatingComment(e.target.value)}
                                placeholder="رأيك في شرح الدرس والكورس..."
                                className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-slate-100 text-xs"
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
                                    setStatusMsg('شكراً لتقييمك! تم تحديث تقييم الكورس.');
                                    loadOverview();
                                  } catch (err: any) {
                                    setStatusMsg(err.message);
                                  }
                                }}
                                className="px-4 py-2 rounded-lg bg-[#0B1F3A] dark:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                              >
                                <Star className="w-3.5 h-3.5 text-amber-400" />
                                إرسال التقييم
                              </button>
                            </div>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-700/70 rounded-2xl p-10 text-center text-slate-500 dark:text-slate-400 text-sm">
                        لا توجد دروس داخل هذا الكورس بعد. استخدم زر "إضافة درس" في منهج الكورس لإضافة أول درس.
                      </div>
                    )}
                  </div>

                  {/* Sticky Accordion Curriculum Sidebar */}
                  <div className="lg:col-span-4 lg:sticky lg:top-28 space-y-4">
                    <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-700/70 rounded-2xl p-4 space-y-4 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-extrabold text-sm text-[#0B1F3A] dark:text-white flex items-center gap-1.5">
                            <Layers className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                            منهج الكورس
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num mt-0.5">
                            {activeCourseStats.unitsCount} وحدة · {activeCourseStats.doneCount}/{activeCourseStats.lessonsCount} مكتمل
                          </p>
                        </div>
                        {canManageContent && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setShowAddUnitBox((v) => !v)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#081428] text-[#0B1F3A] dark:text-slate-200 text-xs font-bold whitespace-nowrap"
                            >
                              + وحدة
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowAddLessonForm((v) => !v)}
                              className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              إضافة درس
                            </button>
                          </div>
                        )}
                      </div>

                      {canManageContent && showAddUnitBox && (
                        <div className="flex items-center gap-2 text-xs">
                          <input
                            type="text"
                            value={newUnitTitleInput}
                            onChange={(e) => setNewUnitTitleInput(e.target.value)}
                            placeholder="اسم الوحدة الجديدة..."
                            className="flex-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                          />
                          <button type="button" onClick={handleAddUnit} className="px-3 py-2 rounded-lg bg-blue-600 text-white font-bold">
                            إضافة
                          </button>
                        </div>
                      )}

                      {canManageContent && showAddLessonForm && (
                        <form onSubmit={handleAddLesson} className="p-3 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700/70 space-y-2 text-xs">
                          <select
                            value={newLessonForm.unitId}
                            onChange={(e) => setNewLessonForm({ ...newLessonForm, unitId: e.target.value })}
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100"
                          >
                            <option value="">إضافة داخل الوحدة الحالية أو وحدة جديدة</option>
                            {(selectedCourse.units || []).map((u: any) => (
                              <option key={u.id} value={u.id}>{u.title}</option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={newLessonForm.newUnitTitle}
                            onChange={(e) => setNewLessonForm({ ...newLessonForm, newUnitTitle: e.target.value })}
                            placeholder="أو اكتب اسم وحدة جديدة (اختياري)..."
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100"
                          />
                          <input
                            type="text"
                            required
                            value={newLessonForm.title}
                            onChange={(e) => setNewLessonForm({ ...newLessonForm, title: e.target.value })}
                            placeholder="عنوان الدرس الجديد"
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100"
                          />
                          <div className="flex gap-2">
                            <input
                              type="number"
                              min={1}
                              value={newLessonForm.durationMin}
                              onChange={(e) => setNewLessonForm({ ...newLessonForm, durationMin: Number(e.target.value) || 15 })}
                              placeholder="المدة (د)"
                              className="w-24 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100 font-mono-num"
                            />
                            <input
                              type="text"
                              value={newLessonForm.videoUrl}
                              onChange={(e) => setNewLessonForm({ ...newLessonForm, videoUrl: e.target.value })}
                              placeholder="رابط الفيديو (YouTube/MP4/Drive)..."
                              dir="ltr"
                              className="flex-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100 text-left"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="url"
                              dir="ltr"
                              value={newLessonForm.thumbnailUrl.startsWith('data:') ? '' : newLessonForm.thumbnailUrl}
                              onChange={(e) => setNewLessonForm({ ...newLessonForm, thumbnailUrl: e.target.value })}
                              placeholder="رابط صورة غلاف الدرس (اختياري)..."
                              className="flex-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100 text-left"
                            />
                            <label className="px-2.5 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold cursor-pointer whitespace-nowrap shrink-0">
                              غلاف
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/gif"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) handleUploadThumbnailImage(file, 'newLesson');
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          </div>
                          <label className="w-full px-3 py-2 rounded-lg bg-slate-800 dark:bg-blue-600 text-white font-semibold cursor-pointer flex items-center justify-center gap-1.5">
                            <Upload className="w-3.5 h-3.5" />
                            {lessonVideoUploading ? 'جاري رفع الفيديو...' : 'أو رفع فيديو محمي للدرس'}
                            <input
                              type="file"
                              accept="video/*"
                              className="hidden"
                              disabled={lessonVideoUploading}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleUploadCourseVideo(file, 'newLesson');
                              }}
                            />
                          </label>
                          <label className="w-full px-3 py-2 rounded-lg bg-amber-500/90 text-slate-950 font-bold cursor-pointer flex items-center justify-center gap-1.5">
                            <ImageIcon className="w-3.5 h-3.5" />
                            رفع صور / شرائح للدرس ({newLessonForm.images.length})
                            <input
                              type="file"
                              multiple
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              className="hidden"
                              onChange={(e) => {
                                handleUploadLessonImages(e.target.files, 'newLesson');
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {newLessonForm.images.length > 0 && (
                            <div className="grid grid-cols-4 gap-1.5">
                              {newLessonForm.images.map((im, idx) => (
                                <div key={idx} className="relative rounded overflow-hidden aspect-video bg-slate-900">
                                  <img src={im} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setNewLessonForm((prev) => ({
                                        ...prev,
                                        images: prev.images.filter((_, i) => i !== idx),
                                      }))
                                    }
                                    className="absolute top-0.5 left-0.5 p-0.5 rounded bg-rose-600 text-white"
                                  >
                                    <X className="w-2.5 h-2.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                          <textarea
                            rows={2}
                            value={newLessonForm.summary}
                            onChange={(e) => setNewLessonForm({ ...newLessonForm, summary: e.target.value })}
                            placeholder="ملخص وملاحظات الدرس..."
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100"
                          />
                          <button
                            type="submit"
                            disabled={lessonVideoUploading}
                            className="w-full py-2 rounded-lg bg-[#0B1F3A] dark:bg-blue-600 text-white font-bold"
                          >
                            حفظ الدرس في المنهج
                          </button>
                        </form>
                      )}

                      <div className="space-y-2.5 max-h-[580px] overflow-y-auto pl-1">
                        {(selectedCourse.units || []).map((u: any, uIdx: number) => {
                          const unitLessons = u.lessons || [];
                          const unitDone = unitLessons.filter((ls: any) => completedLessons.includes(ls.id)).length;
                          const isCollapsed = Boolean(collapsedUnits[u.id]);
                          return (
                            <div key={u.id} className="border border-slate-200/80 dark:border-slate-700/70 rounded-xl overflow-hidden bg-slate-50/60 dark:bg-[#081428]/70">
                              <div className="px-3 py-2.5 bg-slate-100/90 dark:bg-[#081428] flex items-center justify-between gap-2 text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                                {editingUnitId === u.id ? (
                                  <div className="flex items-center gap-1 flex-1">
                                    <input
                                      type="text"
                                      value={editingUnitTitle}
                                      onChange={(e) => setEditingUnitTitle(e.target.value)}
                                      className="flex-1 px-2 py-1 rounded bg-white dark:bg-[#0D1E3A] border border-blue-500 text-xs"
                                    />
                                    <button type="button" onClick={() => handleRenameUnit(u.id)} className="px-2 py-1 rounded bg-blue-600 text-white">حفظ</button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setCollapsedUnits((prev) => ({ ...prev, [u.id]: !prev[u.id] }))}
                                    className="flex-1 min-w-0 flex items-center gap-2 text-right focus:outline-none"
                                  >
                                    {isCollapsed ? (
                                      <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                                    ) : (
                                      <ChevronUp className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                                    )}
                                    <span dir="auto" className="bidi-safe truncate">{uIdx + 1}. {u.title}</span>
                                  </button>
                                )}
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                                    {unitDone}/{unitLessons.length}
                                  </span>
                                  {canManageContent && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingUnitId(u.id);
                                          setEditingUnitTitle(u.title);
                                        }}
                                        title="تعديل الوحدة"
                                        className="text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-sky-400"
                                      >
                                        <Edit3 className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteUnit(u.id)}
                                        title="حذف الوحدة"
                                        className="text-slate-400 hover:text-rose-600"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>

                              {!isCollapsed && (
                                <div className="p-2 space-y-1">
                                  {unitLessons.map((ls: any) => {
                                    const isDone = completedLessons.includes(ls.id);
                                    const isActive = selectedLesson?.id === ls.id;
                                    return (
                                      <div key={ls.id} className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedLesson(ls);
                                            setFlippedCardIdx(null);
                                            setLessonAiOutput('');
                                            setEditingLessonId(null);
                                          }}
                                          className={`flex-1 min-w-0 text-right px-3 py-2.5 rounded-xl text-xs flex items-center justify-between gap-2 transition ${
                                            isActive
                                              ? 'bg-[#0B1F3A] dark:bg-blue-600 text-white font-bold shadow-sm'
                                              : 'bg-white dark:bg-[#0D1E3A] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70'
                                          }`}
                                        >
                                          <span className="flex items-center gap-2 min-w-0">
                                            <CheckCircle2
                                              className={`w-4 h-4 shrink-0 ${
                                                isDone ? 'text-emerald-400' : isActive ? 'text-white/50' : 'text-slate-300 dark:text-slate-600'
                                              }`}
                                            />
                                            <span dir="auto" className="truncate bidi-safe">{ls.title}</span>
                                          </span>
                                          <span className="font-mono-num shrink-0 opacity-80">{ls.durationMin}د</span>
                                        </button>
                                        {canManageContent && (
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteLesson(ls.id)}
                                            title="حذف الدرس"
                                            className="p-2 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 shrink-0"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: LIBRARIES (TERMS, SCIENTIFIC LAWS, GRAMMAR, VOCABULARY) */}
        {activeTab === 'libraries' && (
          <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-700/70 rounded-2xl p-6 space-y-5">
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
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition ${
                      libraryKind === k.id
                        ? 'bg-[#0B1F3A] dark:bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-[#081428] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={librarySearch}
                  onChange={(e) => setLibrarySearch(e.target.value)}
                  placeholder="بحث داخل المكتبة..."
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-slate-100 text-xs w-56"
                />
                {canManageContent && (
                  <button
                    type="button"
                    onClick={() => setShowAddLibForm((v) => !v)}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    {showAddLibForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    {showAddLibForm ? 'إغلاق' : 'إضافة مرجع مخصص'}
                  </button>
                )}
              </div>
            </div>

            {canManageContent && showAddLibForm && (
              <form onSubmit={handleAddCustomLibEntry} className="p-4 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700/70 grid sm:grid-cols-12 gap-2.5 text-xs">
                <input
                  type="text"
                  required
                  value={newLibEntry.title}
                  onChange={(e) => setNewLibEntry({ ...newLibEntry, title: e.target.value })}
                  placeholder="العنوان (مصطلح / قانون / قاعدة / مفردة)"
                  className="sm:col-span-4 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100 font-semibold"
                />
                <input
                  type="text"
                  value={newLibEntry.field}
                  onChange={(e) => setNewLibEntry({ ...newLibEntry, field: e.target.value })}
                  placeholder="المجال (مثلاً: الفيزياء، النحو...)"
                  className="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100"
                />
                <input
                  type="text"
                  required
                  value={newLibEntry.desc}
                  onChange={(e) => setNewLibEntry({ ...newLibEntry, desc: e.target.value })}
                  placeholder="الشرح المختصر أو الصيغة..."
                  className="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 py-2 px-3 rounded-xl bg-[#0B1F3A] dark:bg-blue-600 text-white font-bold whitespace-nowrap"
                >
                  حفظ في المكتبة
                </button>
              </form>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              {filteredLibItems.map((item, idx) => (
                <div key={item.id || idx} className="p-4 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700/70 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#0B1F3A] dark:text-white">{item.title}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-blue-700 dark:text-sky-400 font-semibold">{item.field}</span>
                      {canManageContent && item.isCustom && item.id && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomLibEntry(item.id!)}
                          title="حذف المرجع المخصص"
                          className="text-rose-600 dark:text-rose-400 hover:opacity-80"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: ASSIGNMENTS, SUBMISSIONS & TEACHER GRADING */}
        {activeTab === 'assignments' && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-700/70 rounded-2xl p-5 space-y-4">
                <h2 className="font-bold text-lg text-[#0B1F3A] dark:text-white">الواجبات والمهام الدراسية</h2>
                {assignments.length === 0 ? (
                  <div className="p-6 rounded-xl bg-slate-50 dark:bg-[#081428] border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                    لا توجد واجبات دراسية منشورة حالياً.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {assignments.map((a) => (
                      <div key={a.id} className="p-4 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700/70 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#0B1F3A] dark:text-white">{a.title}</span>
                          <span className="text-xs font-mono-num text-rose-700 dark:text-rose-400">الموعد: {String(a.dueAt || '').slice(0, 10)} · {a.maxScore} درجة</span>
                        </div>
                        <p className="text-sm text-slate-600 dark:text-slate-300">{a.description}</p>
                        <button
                          onClick={() => setActiveAssignmentId(a.id)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] dark:bg-blue-600 text-white text-xs font-semibold"
                        >
                          تسليم الواجب إلكترونياً
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {activeAssignmentId && (
                  <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 space-y-3">
                    <div className="text-xs font-bold text-[#0B1F3A] dark:text-white">تسليم إجابة الواجب</div>
                    <textarea
                      rows={3}
                      value={submissionText}
                      onChange={(e) => setSubmissionText(e.target.value)}
                      placeholder="اكتب حل الواجب هنا..."
                      className="w-full p-3 rounded-xl border border-blue-200 dark:border-slate-700 text-sm bg-white dark:bg-[#081428] dark:text-slate-100"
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

              {canManageContent && (
                <form onSubmit={handleCreateAssignment} className="bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-700/70 rounded-2xl p-5 space-y-3">
                  <h3 className="font-bold text-sm text-[#0B1F3A] dark:text-white">إنشاء واجب جديد (للمالك والمشرفين)</h3>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      required
                      value={newAssignForm.title}
                      onChange={(e) => setNewAssignForm({ ...newAssignForm, title: e.target.value })}
                      placeholder="عنوان الواجب"
                      className="col-span-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-slate-100 text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      value={newAssignForm.maxScore}
                      onChange={(e) => setNewAssignForm({ ...newAssignForm, maxScore: Number(e.target.value) || 20 })}
                      placeholder="الدرجة"
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-slate-100 text-xs font-mono-num"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={newAssignForm.description}
                    onChange={(e) => setNewAssignForm({ ...newAssignForm, description: e.target.value })}
                    placeholder="تفاصيل وتعليمات الواجب"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-slate-100 text-xs"
                  />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-[#0B1F3A] dark:bg-blue-600 text-white text-xs font-bold">
                    نشر الواجب
                  </button>
                </form>
              )}
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-700/70 rounded-2xl p-5 space-y-4">
              <h3 className="font-bold text-[#0B1F3A] dark:text-white">التسليمات والتصحيح اليدوي</h3>
              {submissions.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">لا توجد تسليمات حتى الآن.</p>
              ) : (
                <div className="space-y-3">
                  {submissions.map((s) => (
                    <div key={s.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700/70 space-y-2 text-xs">
                      <div className="flex items-center justify-between font-bold">
                        <span dir="auto" className="bidi-safe text-[#0B1F3A] dark:text-white">{s.studentName} ({s.studentAiId})</span>
                        <span className={s.status === 'graded' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                          {s.status === 'graded' ? `مصحح: ${s.score}` : 'بانتظار التصحيح'}
                        </span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300">{s.answerText}</p>
                      {s.feedback && <div className="text-blue-700 dark:text-sky-400">ملاحظة المعلم: {s.feedback}</div>}
                      {canManageContent && s.status !== 'graded' && (
                        <div className="flex gap-2 pt-1">
                          <input
                            type="number"
                            placeholder="الدرجة"
                            value={gradeInputs[s.id]?.score || ''}
                            onChange={(e) =>
                              setGradeInputs({ ...gradeInputs, [s.id]: { score: e.target.value, feedback: gradeInputs[s.id]?.feedback || '' } })
                            }
                            className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100"
                          />
                          <input
                            type="text"
                            placeholder="ملاحظة التصحيح"
                            value={gradeInputs[s.id]?.feedback || ''}
                            onChange={(e) =>
                              setGradeInputs({ ...gradeInputs, [s.id]: { score: gradeInputs[s.id]?.score || '', feedback: e.target.value } })
                            }
                            className="flex-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] dark:text-slate-100"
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
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-[#0B1F3A] dark:bg-[#0D1E3A] border border-blue-900/50 dark:border-slate-700/70 text-white rounded-2xl p-6 space-y-4 shadow-md">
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
                    {Array.from(new Set(['اللغة العربية', 'العلوم والفيزياء', 'الرياضيات', 'القرآن الكريم', ...allSubjectNames])).map((subName) => (
                      <option key={subName} value={subName} className="text-slate-900">{subName}</option>
                    ))}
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

              <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-700/70 rounded-2xl p-5 space-y-3">
                <h3 className="font-bold text-[#0B1F3A] dark:text-white">التحديات الدراسية والشهادات</h3>
                {dailyChallenges.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">لا توجد تحديات يومية مضافة حالياً.</p>
                ) : (
                  dailyChallenges.map((ch) => (
                    <div key={ch.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700/70 text-xs flex items-center justify-between">
                      <span className="font-semibold text-[#0B1F3A] dark:text-white">{ch.title}</span>
                      <span className="font-mono-num text-blue-700 dark:text-sky-400 font-bold">+{ch.rewardPoints} نقطة</span>
                    </div>
                  ))
                )}

                <div className="pt-2 border-t border-slate-200 dark:border-slate-700/70 space-y-2">
                  <div className="text-xs font-bold text-[#0B1F3A] dark:text-white flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    ملف الإنجازات والشهادات ({certificates.length})
                  </div>
                  {certificates.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">أتمم أي كورس 100% أو اجتز اختباراً بنسبة 80% فأعلى لإصدار شهادتك الفورية.</p>
                  ) : (
                    certificates.map((cert) => (
                      <div key={cert.id} className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs flex items-center justify-between">
                        <span className="font-bold text-amber-950 dark:text-amber-200">{cert.title}</span>
                        <span className="font-mono-num text-amber-800 dark:text-amber-300">{cert.scoreText}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-700/70 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-lg text-[#0B1F3A] dark:text-white">نظام الأكاديمية الذكية والتقرير الأسبوعي</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">تحليل نقاط القوة والضعف واقتراح خطة مذاكرة ومراجعة مخصصة بالذكاء الاصطناعي</p>
                </div>
                <button
                  onClick={handleGenerateSmartPlan}
                  disabled={loadingPlan}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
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
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-slate-100 text-xs"
              />

              {smartPlan ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-sm text-[#0B1F3A] dark:text-blue-100 leading-relaxed">
                    {smartPlan.weeklyReportSummary}
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 space-y-1.5">
                      <div className="text-xs font-bold text-emerald-900 dark:text-emerald-300">نقاط القوة</div>
                      {(smartPlan.strengths || []).map((s: string, i: number) => (
                        <div key={i} className="text-xs text-emerald-800 dark:text-emerald-200">• {s}</div>
                      ))}
                    </div>
                    <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-1.5">
                      <div className="text-xs font-bold text-amber-900 dark:text-amber-300">نقاط تحتاج لتقوية</div>
                      {(smartPlan.weaknesses || []).map((w: string, i: number) => (
                        <div key={i} className="text-xs text-amber-800 dark:text-amber-200">• {w}</div>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-[#0B1F3A] dark:text-white">جدول المذاكرة الأسبوعي المقترح</div>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {(smartPlan.days || []).map((d: any, i: number) => (
                        <div key={i} className="p-3 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700/70 text-xs">
                          <div className="font-bold text-[#0B1F3A] dark:text-white">{d.day} · {d.durationMinutes} دقيقة</div>
                          <div className="text-blue-700 dark:text-sky-400 mt-0.5">{d.focusTopic}</div>
                          <div className="text-slate-600 dark:text-slate-300 mt-0.5">{d.actionItem}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-6 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700/70 text-xs text-slate-600 dark:text-slate-300 space-y-2">
                  <div className="font-bold text-[#0B1F3A] dark:text-white">سجل جلسات المذاكرة الأخيرة ({studySessions.length})</div>
                  {studySessions.slice(0, 5).map((s) => (
                    <div key={s.id} className="flex items-center justify-between py-1 border-b border-slate-200 dark:border-slate-700/60 last:border-0">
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

      </div>

      {/* Image Lightbox Modal */}
      {lightboxImageUrl && (
        <div
          onClick={() => setLightboxImageUrl('')}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="relative max-w-4xl w-full flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxImageUrl('')}
              className="self-end px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1"
            >
              <X className="w-4 h-4" />
              إغلاق
            </button>
            <img
              src={lightboxImageUrl}
              alt="معاينة الصورة"
              referrerPolicy="no-referrer"
              className="max-h-[82vh] w-auto rounded-2xl object-contain border border-white/15 shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
