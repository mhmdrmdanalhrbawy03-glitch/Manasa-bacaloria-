import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Award,
  BarChart3,
  Bookmark,
  BookMarked,
  BookOpen,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Copy,
  CreditCard,
  Download,
  Edit3,
  FileText,
  Film,
  Flame,
  GraduationCap,
  GripVertical,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  KeyRound,
  List,
  ListChecks,
  Lock,
  LockOpen,
  MessageSquare,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Star,
  Ticket,
  Timer,
  Trash2,
  TrendingUp,
  Trophy,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import { apiFetch, withSessionQueryToken } from '../lib/api';
import {
  deleteCourseFromFirestore,
  fetchAssignmentsFromFirestore,
  fetchCourseByIdFromFirestore,
  fetchCoursesFromFirestore,
  fetchExamsFromFirestore,
  fetchPlatformConfigFromFirestore,
  fetchSubmissionsFromFirestore,
  fetchUserStudyStateFromFirestore,
  hasVerifiedFirebaseAuth,
  mergeCourseRecord,
  readAssignmentsSnapshot,
  readEduSnapshot,
  readFullAssignmentsSnapshot,
  readFullEduSnapshot,
  readFullExamsSnapshot,
  subscribeAssignmentsFromFirestore,
  subscribeCoursesFromFirestore,
  subscribeExamsFromFirestore,
  subscribePlatformSubjectsFromFirestore,
  syncAssignmentToFirestore,
  syncCourseToFirestore,
  syncSubjectsToFirestore,
  syncSubmissionToFirestore,
  syncUserStudyStateToFirestore,
  writeAssignmentsSnapshot,
  writeEduSnapshot,
} from '../lib/firestoreSync';
import { prepareCoverImageDataUrl, resolveMediaPlayableUrl } from '../lib/mediaStorage';
import { sanitizeHttpUrl, sanitizeMediaSrc } from '../lib/urlSafety';
import sciencesCoverImg from '../assets/images/cover_bac_sciences_1797254821952.jpg';
import svtEconCoverImg from '../assets/images/cover_bac_svt_econ_1797254823906.jpg';
import instructorLessonImg from '../assets/images/instructor_lesson_board_1797333155740.jpg';
import heroAcademyBooksImg from '../assets/images/hero_academy_books_1797500170878.jpg';
import aiStudyCompanionImg from '../assets/images/ai_study_companion_1797500168903.jpg';
import chemistryCoverImg from '../assets/images/course_cover_chemistry_1797500168989.jpg';
import arabicLitCoverImg from '../assets/images/course_cover_arabic_lit_1797500170142.jpg';
import CourseShareModal from '../components/CourseShareModal';
import ProtectedVideoPlayer, { type ProtectedVideoPlayerHandle } from '../components/ProtectedVideoPlayer';
import { AnimatedProgressRing } from '../components/DynamicBackdrop';
import { CourseCurriculumStudioDrawer, CreateCourseStudioModal } from '../components/TeacherCourseStudio';
import { CourseCodesStudioModal, RedeemCodeModal } from '../components/CourseCodesStudioModal';
import {
  LessonQAPanel,
  LiveClassDashboardBanner,
  LiveClassesPanel,
  StudentTrackingAndHonorPanel,
} from '../components/TeacherPlatformSuite';
import { BAC_TRACKS, type RolePermissions, type UserProfile } from '../types';

function pickCourseFallbackCover(course: any): string {
  const txt = `${course?.subject || ''} ${course?.title || ''} ${course?.bacTrack || ''}`;
  if (txt.includes('كيمياء') || txt.includes('فيزياء')) return chemistryCoverImg;
  if (txt.includes('عرب') || txt.includes('أدب') || txt.includes('فلسف') || txt.includes('تاريخ')) return arabicLitCoverImg;
  if (txt.includes('الحياة') || txt.includes('اقتصاد') || txt.includes('SVT')) return svtEconCoverImg;
  if (txt.includes('رياضيات')) return sciencesCoverImg;
  return instructorLessonImg;
}

interface EducationSectionProps {
  user: UserProfile | null;
  permissions: RolePermissions | null;
  dailyStreak?: number;
  lastLessonTitle?: string;
  onRequireAuth: () => void;
  onOpenAiWithContext: (mode: 'lesson' | 'central', contextText: string) => void;
  onOpenExamSection: () => void;
  onOpenCommunityChat: (roomId?: string) => void;
  onShareToCommunity?: (postText: string) => void;
  onUserStatsUpdate: (patch: Partial<UserProfile>) => void;
  quickAction?: {
    target:
      | 'create_course'
      | 'add_subject'
      | 'tab_dashboard'
      | 'tab_courses'
      | 'tab_assignments'
      | 'tab_academy'
      | 'tab_libraries';
    nonce: number;
  } | null;
  initialCourseId?: string;
  initialLessonId?: string;
  onConsumeDeepLink?: () => void;
}

type EduTab = 'dashboard' | 'courses' | 'live' | 'libraries' | 'assignments' | 'students' | 'academy';
type CourseViewMode = 'catalog' | 'player';
type LessonDetailTab = 'summary' | 'qa' | 'notes' | 'flashcards' | 'rate';

function resolveMediaUrl(raw?: string): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (val.startsWith('/api/')) {
    return withSessionQueryToken(val);
  }
  return sanitizeMediaSrc(val) || sanitizeHttpUrl(val, true);
}

const COURSE_ORDER_STORAGE_KEY = 'manara_course_order_v1';

function readSavedCourseOrder(): string[] {
  try {
    const raw = localStorage.getItem(COURSE_ORDER_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.map((x) => String(x || '').trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

function writeSavedCourseOrder(ids: string[]): void {
  try {
    localStorage.setItem(COURSE_ORDER_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage quota errors
  }
}

function sortCoursesStable(list: any[], orderIds?: string[]): any[] {
  const rankMap = new Map<string, number>();
  if (Array.isArray(orderIds) && orderIds.length > 0) {
    orderIds.forEach((id, idx) => {
      if (id && !rankMap.has(id)) rankMap.set(id, idx);
    });
  }
  return [...list].sort((a, b) => {
    const aId = String(a?.id || '');
    const bId = String(b?.id || '');
    const aRank = rankMap.get(aId);
    const bRank = rankMap.get(bId);
    if (aRank !== undefined && bRank !== undefined && aRank !== bRank) return aRank - bRank;
    if (aRank !== undefined && bRank === undefined) return -1;
    if (aRank === undefined && bRank !== undefined) return 1;

    const aHasIdx = typeof a?.orderIndex === 'number' && Number.isFinite(a.orderIndex);
    const bHasIdx = typeof b?.orderIndex === 'number' && Number.isFinite(b.orderIndex);
    if (aHasIdx && bHasIdx && a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
    if (aHasIdx && !bHasIdx) return -1;
    if (!aHasIdx && bHasIdx) return 1;

    const aCreated = new Date(a?.createdAt || 0).getTime();
    const bCreated = new Date(b?.createdAt || 0).getTime();
    if (bCreated !== aCreated) return bCreated - aCreated;

    return aId.localeCompare(bId);
  });
}

function mergeUniqueLib(
  localArr: Array<{ id: string; title: string; field: string; desc: string }>,
  cloudArr: unknown
): Array<{ id: string; title: string; field: string; desc: string }> {
  const map = new Map<string, { id: string; title: string; field: string; desc: string }>();
  if (Array.isArray(cloudArr)) {
    for (const item of cloudArr as any[]) {
      if (item?.id && item?.title) map.set(String(item.id), item);
    }
  }
  for (const item of localArr || []) {
    if (item?.id && item?.title) map.set(String(item.id), item);
  }
  return Array.from(map.values());
}

export default function EducationSection({
  user,
  permissions,
  dailyStreak = 1,
  lastLessonTitle = '',
  onRequireAuth,
  onOpenAiWithContext,
  onOpenExamSection,
  onOpenCommunityChat,
  onShareToCommunity,
  onUserStatsUpdate,
  quickAction,
  initialCourseId,
  initialLessonId,
  onConsumeDeepLink,
}: EducationSectionProps) {
  const [activeTab, setActiveTab] = useState<EduTab>('dashboard');
  const [subjects, setSubjects] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [dailyChallenges, setDailyChallenges] = useState<any[]>([]);
  const [studySessions, setStudySessions] = useState<any[]>([]);
  const [certificates, setCertificates] = useState<any[]>([]);
  const [collapsedUnits, setCollapsedUnits] = useState<Record<string, boolean>>({});
  const [liveCreateNonce, setLiveCreateNonce] = useState(0);

  // Course Catalog & Player Navigation
  const [courseViewMode, setCourseViewMode] = useState<CourseViewMode>('catalog');
  const [courseSearch, setCourseSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('الكل');
  const [selectedSubjectsFilter, setSelectedSubjectsFilter] = useState<string[]>([]);
  const [stageFilter, setStageFilter] = useState('الكل');
  const [bacTrackFilter, setBacTrackFilter] = useState('الكل');
  const [levelFilter, setLevelFilter] = useState('الكل');
  const [onlyMyCourses, setOnlyMyCourses] = useState(false);
  const [onlySavedCourses, setOnlySavedCourses] = useState(false);
  const [pricingFilter, setPricingFilter] = useState<'all' | 'free' | 'paid' | 'unlocked'>('all');
  const [unlockedCourseIds, setUnlockedCourseIds] = useState<string[]>([]);
  const [unlockedAllCourses, setUnlockedAllCourses] = useState(false);
  const [unlockedCourseExpiries, setUnlockedCourseExpiries] = useState<Record<string, string>>({});
  const [pendingPaymentRequestsCount, setPendingPaymentRequestsCount] = useState(0);
  const [myPendingPaymentCourseIds, setMyPendingPaymentCourseIds] = useState<string[]>([]);
  const [redeemTargetCourse, setRedeemTargetCourse] = useState<any | null>(null);
  const [redeemInitialTab, setRedeemInitialTab] = useState<'code' | 'transfer' | 'orders'>('code');
  const [redeemModalOpen, setRedeemModalOpen] = useState(false);
  const [codesStudioOpen, setCodesStudioOpen] = useState(false);

  const hasCourseAccess = (course: any): boolean => {
    if (!course || !course.isPaid) return true;
    if (canManageContent) return true;
    if (user?.uid && course.authorUid && course.authorUid === user.uid) return true;
    if (unlockedAllCourses) return true;
    if (course.hasAccess === true) return true;
    return unlockedCourseIds.includes(course.id);
  };
  const [courseSort, setCourseSort] = useState<'manual' | 'newest' | 'popular' | 'rating' | 'progress' | 'name'>('manual');
  const [courseListLayout, setCourseListLayout] = useState<'grid' | 'list'>('grid');
  const [savedCourseOrder, setSavedCourseOrder] = useState<string[]>(() => readSavedCourseOrder());
  const [isReorderingCourses, setIsReorderingCourses] = useState(false);
  const [reorderDraftIds, setReorderDraftIds] = useState<string[]>([]);
  const [savingCourseOrder, setSavingCourseOrder] = useState(false);
  const [draggingCourseId, setDraggingCourseId] = useState<string | null>(null);
  const [dragOverCourseId, setDragOverCourseId] = useState<string | null>(null);
  const savedCourseOrderRef = useRef<string[]>(savedCourseOrder);
  savedCourseOrderRef.current = savedCourseOrder;
  const [savedCourseIds, setSavedCourseIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('manara_saved_courses_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const toggleSaveCourse = (courseId: string) => {
    setSavedCourseIds((prev) => {
      const next = prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [courseId, ...prev];
      try {
        localStorage.setItem('manara_saved_courses_v1', JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  };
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
  const [studioCourseId, setStudioCourseId] = useState<string | null>(null);
  const [studioTargetLessonId, setStudioTargetLessonId] = useState<string | null>(null);
  const [studioTargetUnitId, setStudioTargetUnitId] = useState<string | null>(null);
  const [showAddUnitBox, setShowAddUnitBox] = useState(false);
  const [newUnitTitleInput, setNewUnitTitleInput] = useState('');
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [editingUnitTitle, setEditingUnitTitle] = useState('');
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string>('');
  const [shareCourseTarget, setShareCourseTarget] = useState<any | null>(null);
  const [editingCourseDesc, setEditingCourseDesc] = useState(false);
  const [courseDescDraft, setCourseDescDraft] = useState('');
  const [savingCourseDesc, setSavingCourseDesc] = useState(false);

  // Video Player & Timestamped Notes
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerControlRef = useRef<ProtectedVideoPlayerHandle | null>(null);
  const [videoSpeed, setVideoSpeed] = useState(1);
  const [playerTheaterMode, setPlayerTheaterMode] = useState(false);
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

  // Daily Study Checklist, Bac Countdown & Interactive GPA Simulator
  const [dailyTasks, setDailyTasks] = useState<Array<{ id: string; text: string; done: boolean }>>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('manara_daily_tasks_v1') || '[]');
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {
      // ignore
    }
    return [
      { id: 't_1', text: 'مراجعة ملخص الدرس الأساسي لليوم', done: false },
      { id: 't_2', text: 'حل 5 تمارين تطبيقية من الملفات', done: false },
      { id: 't_3', text: 'اختبار ذاتي قصير لتثبيت المفاهيم', done: false },
    ];
  });
  const [newTaskInput, setNewTaskInput] = useState('');
  const [bacTargetDate, setBacTargetDate] = useState<string>(() => {
    try {
      return localStorage.getItem('manara_bac_target_date_v1') || '2027-06-15';
    } catch {
      return '2027-06-15';
    }
  });
  const [gpaCalc, setGpaCalc] = useState<{ cc: number; reg: number; nat: number }>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('manara_bac_gpa_calc_v1') || 'null');
      if (parsed && typeof parsed.cc === 'number') {
        return {
          cc: Math.min(20, Math.max(0, Number(parsed.cc) || 0)),
          reg: Math.min(20, Math.max(0, Number(parsed.reg) || 0)),
          nat: Math.min(20, Math.max(0, Number(parsed.nat) || 0)),
        };
      }
    } catch {
      // ignore
    }
    return { cc: 15.5, reg: 14.5, nat: 16 };
  });

  // Responsive action busy states
  const [savingUnit, setSavingUnit] = useState(false);
  const [processingImages, setProcessingImages] = useState(false);
  const [deletingTargetId, setDeletingTargetId] = useState<string | null>(null);
  const studyStateHydratedRef = useRef(false);

  const subjectsRef = useRef<any[]>([]);
  subjectsRef.current = subjects;
  const coursesRef = useRef<any[]>([]);
  coursesRef.current = courses;

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) || null,
    [courses, selectedCourseId]
  );

  const upsertCourseInState = (
    updatedCourse: any,
    preferredLesson?: any,
    options?: { allowEmptyThumbnail?: boolean; allowEmptyDescription?: boolean }
  ) => {
    if (!updatedCourse?.id) return;
    let mergedFinal: any = updatedCourse;
    setCourses((prev) => {
      const idx = prev.findIndex((c) => c.id === updatedCourse.id);
      const existing = idx >= 0 ? prev[idx] : null;
      mergedFinal = mergeCourseRecord(existing, updatedCourse, {
        preferIncoming: true,
        allowEmptyThumbnail: options?.allowEmptyThumbnail,
        allowEmptyDescription: options?.allowEmptyDescription,
      });
      const next = idx >= 0
        ? prev.map((c, i) => (i === idx ? mergedFinal : c))
        : [mergedFinal, ...prev];
      writeEduSnapshot(subjectsRef.current, next);
      return next;
    });
    if (selectedCourseId === updatedCourse.id) {
      const allLessons = (mergedFinal.units || []).flatMap((u: any) => u.lessons || []);
      if (preferredLesson) {
        const matched = allLessons.find((l: any) => l.id === preferredLesson.id) || preferredLesson;
        setSelectedLesson(matched);
      } else if (selectedLesson) {
        const matched = allLessons.find((l: any) => l.id === selectedLesson.id);
        setSelectedLesson(matched || allLessons[0] || null);
      } else if (allLessons.length > 0) {
        setSelectedLesson(allLessons[0]);
      }
    }
  };

  const markLessonWatched = (lessonId: string) => {
    if (!lessonId) return;
    setCompletedLessons((prev) => {
      if (prev.includes(lessonId)) return prev;
      const next = [...prev, lessonId];
      try {
        localStorage.setItem('manara_completed_lessons', JSON.stringify(next));
        if (user?.uid) {
          localStorage.setItem(`manara_completed_lessons_${user.uid}`, JSON.stringify(next));
        }
      } catch {
        // ignore quota errors
      }
      if (user?.uid) {
        apiFetch(`/api/platform/education/lessons/${encodeURIComponent(lessonId)}/watched`, {
          method: 'POST',
        }).catch(() => {});
        if (hasVerifiedFirebaseAuth()) {
          syncUserStudyStateToFirestore(user.uid, {
            completedLessons: next,
            bookmarkedCourses: [],
            lessonNotes,
            customLibrary: customLibItems,
            dailyStreak,
            lastLessonTitle,
          }).catch(() => {});
        }
      }
      setStatusMsg('تم تسجيل «تمت المشاهدة» في حسابك بشكل دائم.');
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

  const canManageContent = Boolean(
    user &&
      !user.isSuspended &&
      (user.tier === 1 ||
        permissions?.canManageCourses ||
        user.isTeacher ||
        (user.tier >= 2 && user.tier <= 9))
  );

  const loadOverview = async () => {
    const quickCached = readEduSnapshot();
    if (coursesRef.current.length === 0 && quickCached.courses.length > 0) {
      setCourses(quickCached.courses);
    }
    if (subjectsRef.current.length === 0 && quickCached.subjects.length > 0) {
      setSubjects(quickCached.subjects);
    }

    const quickAssignCached = readAssignmentsSnapshot();
    if (assignments.length === 0 && quickAssignCached.assignments.length > 0) {
      setAssignments(quickAssignCached.assignments);
    }
    if (submissions.length === 0 && quickAssignCached.submissions.length > 0) {
      setSubmissions(quickAssignCached.submissions);
    }

    const canUseFs = hasVerifiedFirebaseAuth();
    try {
      const [cachedSnap, assignSnap, examSnap, res, fsCourses, fsPlatform, fsAssignments, fsExams, fsSubmissions] = await Promise.all([
        readFullEduSnapshot().catch(() => quickCached),
        readFullAssignmentsSnapshot().catch(() => quickAssignCached),
        readFullExamsSnapshot().catch(() => ({ exams: [], attempts: [] })),
        apiFetch('/api/platform/education/overview').catch(() => ({})),
        fetchCoursesFromFirestore(canManageContent).catch(() => []),
        fetchPlatformConfigFromFirestore().catch(() => null),
        fetchAssignmentsFromFirestore().catch(() => []),
        fetchExamsFromFirestore(canManageContent).catch(() => []),
        canUseFs ? fetchSubmissionsFromFirestore(canManageContent).catch(() => []) : Promise.resolve([]),
      ]);

      const serverCourses: any[] = Array.isArray((res as any)?.courses) ? (res as any).courses : [];
      const serverSubjects: any[] = Array.isArray((res as any)?.subjects) ? (res as any).subjects : [];
      const serverAssignments: any[] = Array.isArray((res as any)?.assignments) ? (res as any).assignments : [];
      const serverSubmissions: any[] = Array.isArray((res as any)?.submissions) ? (res as any).submissions : [];
      const serverExams: any[] = Array.isArray((res as any)?.exams) ? (res as any).exams : [];
      const serverCompletedLessons: string[] = Array.isArray((res as any)?.completedLessons)
        ? (res as any).completedLessons.map(String).filter(Boolean)
        : [];
      if (serverCompletedLessons.length > 0) {
        setCompletedLessons((prev) => {
          const merged = Array.from(new Set([...prev, ...serverCompletedLessons]));
          try {
            localStorage.setItem('manara_completed_lessons', JSON.stringify(merged));
            if (user?.uid) {
              localStorage.setItem(`manara_completed_lessons_${user.uid}`, JSON.stringify(merged));
            }
          } catch {
            // ignore
          }
          return merged;
        });
      }
      if (Array.isArray((res as any)?.unlockedCourseIds)) {
        setUnlockedCourseIds((res as any).unlockedCourseIds.map(String).filter(Boolean));
      }
      if (typeof (res as any)?.unlockedAllCourses === 'boolean') {
        setUnlockedAllCourses(Boolean((res as any).unlockedAllCourses));
      }
      if ((res as any)?.unlockedCourseExpiries && typeof (res as any).unlockedCourseExpiries === 'object') {
        setUnlockedCourseExpiries((res as any).unlockedCourseExpiries);
      }
      if (typeof (res as any)?.pendingPaymentRequestsCount === 'number') {
        setPendingPaymentRequestsCount((res as any).pendingPaymentRequestsCount);
      }
      if (Array.isArray((res as any)?.myPendingPaymentCourseIds)) {
        setMyPendingPaymentCourseIds((res as any).myPendingPaymentCourseIds.map(String));
      }

      let deletedIds = new Set<string>();
      try {
        const rawDel = JSON.parse(localStorage.getItem('manara_deleted_course_ids_v1') || '[]');
        if (Array.isArray(rawDel)) deletedIds = new Set(rawDel.map(String));
      } catch {
        // ignore
      }

      const courseMap = new Map<string, any>();
      const acceptCourse = (c: any, allowNewerOverride = true) => {
        if (!c?.id || deletedIds.has(c.id)) return;
        const prev = courseMap.get(c.id);
        if (!prev) {
          courseMap.set(c.id, c);
          return;
        }
        courseMap.set(
          c.id,
          mergeCourseRecord(prev, c, {
            preferIncoming: allowNewerOverride
              ? new Date(c.updatedAt || c.createdAt || 0).getTime() >=
                new Date(prev.updatedAt || prev.createdAt || 0).getTime()
              : false,
          })
        );
      };

      for (const c of cachedSnap.courses) acceptCourse(c, false);
      for (const c of fsCourses) acceptCourse(c, true);
      for (const c of serverCourses) {
        if (c?.id && !deletedIds.has(c.id) && c.isPaid && c.hasAccess === false && !canManageContent) {
          courseMap.set(c.id, c);
        } else {
          acceptCourse(c, true);
        }
      }

      const activeOrderIds = readSavedCourseOrder();
      const loadedCourses = sortCoursesStable(Array.from(courseMap.values()), activeOrderIds);

      const subjectMap = new Map<string, any>();
      const subjectNames = new Set<string>();
      for (const s of [...(fsPlatform?.subjects || []), ...serverSubjects, ...cachedSnap.subjects]) {
        if (!s?.name) continue;
        const cleanName = String(s.name).trim().toLowerCase();
        if (subjectMap.has(s.id) || subjectNames.has(cleanName)) continue;
        subjectMap.set(s.id || cleanName, s);
        subjectNames.add(cleanName);
      }
      const mergedSubjects = Array.from(subjectMap.values());

      const assignMap = new Map<string, any>();
      for (const a of [...(assignSnap.assignments || []), ...fsAssignments, ...serverAssignments]) {
        if (!a?.id) continue;
        const prev = assignMap.get(a.id);
        const prevTs = prev ? new Date(prev.updatedAt || prev.createdAt || 0).getTime() : -1;
        const nextTs = new Date(a.updatedAt || a.createdAt || 0).getTime();
        if (!prev || nextTs >= prevTs) assignMap.set(a.id, a);
      }
      const mergedAssignments = Array.from(assignMap.values()).sort(
        (a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime()
      );

      const examMap = new Map<string, any>();
      for (const ex of [...(examSnap?.exams || []), ...fsExams, ...serverExams]) {
        if (!ex?.id) continue;
        const prev = examMap.get(ex.id);
        const prevTs = prev ? new Date(prev.updatedAt || prev.createdAt || 0).getTime() : -1;
        const nextTs = new Date(ex.updatedAt || ex.createdAt || 0).getTime();
        if (!prev || nextTs >= prevTs) examMap.set(ex.id, ex);
      }
      const mergedExams = Array.from(examMap.values()).sort(
        (a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime()
      );

      const subMap = new Map<string, any>();
      for (const s of [...(assignSnap.submissions || []), ...fsSubmissions, ...serverSubmissions]) {
        if (!s?.id) continue;
        if (!canManageContent && user?.uid && s.studentUid !== user.uid) continue;
        const prev = subMap.get(s.id);
        const prevTs = prev ? new Date(prev.updatedAt || prev.createdAt || 0).getTime() : -1;
        const nextTs = new Date(s.updatedAt || s.createdAt || 0).getTime();
        if (!prev || nextTs >= prevTs) subMap.set(s.id, s);
      }
      const mergedSubmissions = Array.from(subMap.values()).sort(
        (a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime()
      );

      setSubjects(mergedSubjects);
      setCourses(loadedCourses);
      setAssignments(mergedAssignments);
      setSubmissions(mergedSubmissions);
      setExams(mergedExams);
      writeEduSnapshot(mergedSubjects, loadedCourses);
      writeAssignmentsSnapshot(mergedAssignments, mergedSubmissions);

      if ((res as any)?.dailyChallenges) setDailyChallenges((res as any).dailyChallenges || []);
      if ((res as any)?.studySessions) setStudySessions((res as any).studySessions || []);
      if ((res as any)?.certificates) setCertificates((res as any).certificates || []);

      if (selectedCourseId) {
        if (deletedIds.has(selectedCourseId)) {
          setSelectedCourseId('');
          setSelectedLesson(null);
          setCourseViewMode('catalog');
        } else {
          const updated = loadedCourses.find((c: any) => c.id === selectedCourseId);
          if (updated && selectedLesson) {
            const allLessons = (updated.units || []).flatMap((u: any) => u.lessons || []);
            const foundLesson = allLessons.find((l: any) => l.id === selectedLesson.id);
            if (foundLesson) setSelectedLesson(foundLesson);
          }
        }
      }

      if (canManageContent) {
        const serverCourseIds = new Set(serverCourses.map((c: any) => c.id));
        const serverSubNames = new Set(serverSubjects.map((s: any) => String(s.name || '').trim().toLowerCase()));
        const serverAssignIds = new Set(serverAssignments.map((a: any) => a.id));
        const serverSubmissionIds = new Set(serverSubmissions.map((s: any) => s.id));
        const missingCoursesOnServer = loadedCourses.filter((c: any) => !serverCourseIds.has(c.id));
        const missingSubjectsOnServer = mergedSubjects.filter(
          (s: any) => !serverSubNames.has(String(s.name || '').trim().toLowerCase())
        );
        const missingAssignsOnServer = mergedAssignments.filter((a: any) => !serverAssignIds.has(a.id));
        const missingSubsOnServer = mergedSubmissions.filter((s: any) => !serverSubmissionIds.has(s.id));

        if (
          missingCoursesOnServer.length > 0 ||
          missingSubjectsOnServer.length > 0 ||
          missingAssignsOnServer.length > 0 ||
          missingSubsOnServer.length > 0
        ) {
          apiFetch('/api/platform/admin/bootstrap-sync', {
            method: 'POST',
            body: JSON.stringify({
              subjects: missingSubjectsOnServer,
              courses: missingCoursesOnServer,
              assignments: missingAssignsOnServer,
              submissions: missingSubsOnServer,
            }),
          }).catch(() => {});
        }

        if (canUseFs) {
          const fsCourseIds = new Set(fsCourses.map((c) => c.id));
          for (const sc of serverCourses.filter((c: any) => c?.id && !fsCourseIds.has(c.id)).slice(0, 15)) {
            syncCourseToFirestore(sc).catch(() => {});
          }
          if (mergedSubjects.length > (fsPlatform?.subjects?.length || 0)) {
            syncSubjectsToFirestore(mergedSubjects, user?.uid).catch(() => {});
          }
          const fsAssignIds = new Set(fsAssignments.map((a: any) => a.id));
          for (const sa of serverAssignments.filter((a: any) => a?.id && !fsAssignIds.has(a.id)).slice(0, 10)) {
            syncAssignmentToFirestore(sa).catch(() => {});
          }
          const fsSubIds = new Set(fsSubmissions.map((s: any) => s.id));
          for (const ss of serverSubmissions.filter((s: any) => s?.id && !fsSubIds.has(s.id)).slice(0, 15)) {
            syncSubmissionToFirestore(ss).catch(() => {});
          }
        }
      }
    } catch {
      // keep snapshot state on transient failure
    }
  };

  useEffect(() => {
    loadOverview();
  }, [user?.uid, canManageContent]);

  // Real-time cloud synchronization across supervisors, owner & all students
  useEffect(() => {
    const unsubCourses = subscribeCoursesFromFirestore(canManageContent, (cloudCourses) => {
      let deletedIds = new Set<string>();
      try {
        const rawDel = JSON.parse(localStorage.getItem('manara_deleted_course_ids_v1') || '[]');
        if (Array.isArray(rawDel)) deletedIds = new Set(rawDel.map(String));
      } catch {
        // ignore
      }
      setCourses((prev) => {
        const map = new Map<string, any>();
        for (const c of prev) {
          if (c?.id && !deletedIds.has(c.id)) map.set(c.id, c);
        }
        for (const c of cloudCourses) {
          if (!c?.id || deletedIds.has(c.id)) continue;
          const existing = map.get(c.id);
          map.set(c.id, existing ? mergeCourseRecord(existing, c) : c);
        }
        const merged = sortCoursesStable(Array.from(map.values()), savedCourseOrderRef.current);
        writeEduSnapshot(subjectsRef.current, merged);
        return merged;
      });
    });

    const unsubSubjects = subscribePlatformSubjectsFromFirestore((cloudSubjects) => {
      if (!Array.isArray(cloudSubjects) || cloudSubjects.length === 0) return;
      setSubjects((prev) => {
        const map = new Map<string, any>();
        const seen = new Set<string>();
        for (const s of [...cloudSubjects, ...prev]) {
          if (!s?.name) continue;
          const cleanName = String(s.name).trim().toLowerCase();
          if (map.has(s.id) || seen.has(cleanName)) continue;
          map.set(s.id || cleanName, s);
          seen.add(cleanName);
        }
        const merged = Array.from(map.values());
        writeEduSnapshot(merged, coursesRef.current);
        return merged;
      });
    });

    const unsubAssignments = subscribeAssignmentsFromFirestore((cloudAssignments) => {
      setAssignments((prev) => {
        const map = new Map<string, any>();
        for (const a of [...prev, ...cloudAssignments]) {
          if (!a?.id) continue;
          const old = map.get(a.id);
          const oldTs = old ? new Date(old.updatedAt || old.createdAt || 0).getTime() : -1;
          const nxtTs = new Date(a.updatedAt || a.createdAt || 0).getTime();
          if (!old || nxtTs >= oldTs) map.set(a.id, a);
        }
        const merged = Array.from(map.values()).sort(
          (a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime()
        );
        writeAssignmentsSnapshot(merged, submissions);
        return merged;
      });
    });

    const unsubExams = subscribeExamsFromFirestore(canManageContent, (cloudExams) => {
      setExams((prev) => {
        const map = new Map<string, any>();
        for (const ex of [...prev, ...cloudExams]) {
          if (!ex?.id) continue;
          const old = map.get(ex.id);
          const oldTs = old ? new Date(old.updatedAt || old.createdAt || 0).getTime() : -1;
          const nxtTs = new Date(ex.updatedAt || ex.createdAt || 0).getTime();
          if (!old || nxtTs >= oldTs) map.set(ex.id, ex);
        }
        return Array.from(map.values()).sort(
          (a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime()
        );
      });
    });

    return () => {
      unsubCourses();
      unsubSubjects();
      unsubAssignments();
      unsubExams();
    };
  }, [user?.uid, canManageContent]);

  // Cross-device Study State hydration (completed lessons, timestamped notes, personal glossary)
  useEffect(() => {
    studyStateHydratedRef.current = false;
    if (!user?.uid || !hasVerifiedFirebaseAuth()) {
      studyStateHydratedRef.current = true;
      return;
    }
    let cancelled = false;
    fetchUserStudyStateFromFirestore(user.uid)
      .then((cloud) => {
        if (cancelled || !cloud) return;
        if (Array.isArray(cloud.completedLessons) && cloud.completedLessons.length > 0) {
          setCompletedLessons((prev) => {
            const merged = Array.from(new Set([...prev, ...cloud.completedLessons]));
            try {
              localStorage.setItem('manara_completed_lessons', JSON.stringify(merged));
            } catch {
              // ignore
            }
            return merged;
          });
        }
        if (cloud.lessonNotes && typeof cloud.lessonNotes === 'object') {
          setLessonNotes((prev) => {
            const merged: typeof prev = { ...cloud.lessonNotes, ...prev };
            for (const [k, list] of Object.entries(cloud.lessonNotes)) {
              const localList = prev[k] || [];
              const cloudList = Array.isArray(list) ? list : [];
              const seen = new Set(localList.map((n) => `${n.time}:${n.text}`));
              merged[k] = [...localList, ...cloudList.filter((n) => !seen.has(`${n.time}:${n.text}`))];
            }
            try {
              localStorage.setItem('manara_lesson_notes', JSON.stringify(merged));
            } catch {
              // ignore
            }
            return merged;
          });
        }
        if (cloud.customLibrary && typeof cloud.customLibrary === 'object') {
          setCustomLibItems((prev) => {
            const next = {
              terms: mergeUniqueLib(prev.terms, (cloud.customLibrary as any)?.terms),
              laws: mergeUniqueLib(prev.laws, (cloud.customLibrary as any)?.laws),
              grammar: mergeUniqueLib(prev.grammar, (cloud.customLibrary as any)?.grammar),
              vocab: mergeUniqueLib(prev.vocab, (cloud.customLibrary as any)?.vocab),
            };
            try {
              localStorage.setItem('manara_custom_edu_lib_v1', JSON.stringify(next));
            } catch {
              // ignore
            }
            return next;
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) studyStateHydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  // Debounced cloud sync for Study State to preserve Firestore write quota
  useEffect(() => {
    if (!studyStateHydratedRef.current || !user?.uid || !hasVerifiedFirebaseAuth()) return;
    const timer = window.setTimeout(() => {
      syncUserStudyStateToFirestore(user.uid, {
        completedLessons,
        bookmarkedCourses: [],
        lessonNotes,
        customLibrary: customLibItems,
        dailyStreak,
        lastLessonTitle,
      }).catch(() => {});
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [user?.uid, completedLessons, lessonNotes, customLibItems]);

  useEffect(() => {
    if (!quickAction) return;
    if (quickAction.target === 'tab_dashboard') {
      setActiveTab('dashboard');
    } else if (quickAction.target === 'tab_courses') {
      setActiveTab('courses');
      setCourseViewMode('catalog');
    } else if (quickAction.target === 'tab_assignments') {
      setActiveTab('assignments');
    } else if (quickAction.target === 'tab_academy') {
      setActiveTab('academy');
    } else if (quickAction.target === 'tab_libraries') {
      setActiveTab('libraries');
    } else if (quickAction.target === 'create_course') {
      setActiveTab('courses');
      setCourseViewMode('catalog');
      setShowCreateCoursePanel(true);
    } else if (quickAction.target === 'add_subject') {
      setActiveTab('courses');
      setCourseViewMode('catalog');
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

  // canManageContent defined above loadOverview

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
    const filtered = courses.filter((c) => {
      const courseSub = String(c.subject || '').trim();
      if (selectedSubjectsFilter.length > 0 && !selectedSubjectsFilter.includes(courseSub)) return false;
      if (subjectFilter !== 'الكل' && courseSub !== subjectFilter) return false;
      if (stageFilter !== 'الكل' && c.stage !== stageFilter) return false;
      if (bacTrackFilter !== 'الكل' && (c.bacTrack || 'جميع المسالك') !== bacTrackFilter) return false;
      if (levelFilter !== 'الكل' && (c.level || 'متوسط') !== levelFilter) return false;
      if (onlySavedCourses && !savedCourseIds.includes(c.id)) return false;
      if (pricingFilter === 'free' && c.isPaid) return false;
      if (pricingFilter === 'paid' && !c.isPaid) return false;
      if (pricingFilter === 'unlocked') {
        if (!hasCourseAccess(c)) return false;
      }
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

    const getPct = (course: any) => {
      const lessons = (Array.isArray(course?.units) ? course.units : []).flatMap((u: any) => u.lessons || []);
      if (lessons.length === 0) return 0;
      const done = lessons.filter((l: any) => completedLessons.includes(l.id)).length;
      return Math.round((done / lessons.length) * 100);
    };

    const sorted = [...filtered];
    if (courseSort === 'manual') {
      return sortCoursesStable(sorted, savedCourseOrder);
    }
    if (courseSort === 'popular') {
      sorted.sort((a, b) => (Array.isArray(b.enrolledUids) ? b.enrolledUids.length : 0) - (Array.isArray(a.enrolledUids) ? a.enrolledUids.length : 0));
    } else if (courseSort === 'rating') {
      sorted.sort((a, b) => (Number(b.ratingAvg) || 5) - (Number(a.ratingAvg) || 5));
    } else if (courseSort === 'progress') {
      sorted.sort((a, b) => getPct(b) - getPct(a));
    } else if (courseSort === 'name') {
      sorted.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'ar'));
    } else {
      sorted.sort((a, b) => {
        const diff = new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        return diff !== 0 ? diff : String(a.id || '').localeCompare(String(b.id || ''));
      });
    }
    return sorted;
  }, [courses, courseSearch, subjectFilter, selectedSubjectsFilter, stageFilter, bacTrackFilter, levelFilter, onlyMyCourses, onlySavedCourses, pricingFilter, unlockedCourseIds, unlockedAllCourses, canManageContent, savedCourseIds, courseSort, savedCourseOrder, completedLessons, user]);

  const displayedCatalogCourses = useMemo(() => {
    if (!isReorderingCourses) return visibleCourses;
    return sortCoursesStable(courses, reorderDraftIds);
  }, [isReorderingCourses, visibleCourses, courses, reorderDraftIds]);

  const enterCourseReorderMode = () => {
    const orderedIds = sortCoursesStable(courses, savedCourseOrder).map((c) => String(c.id));
    setCourseSort('manual');
    setReorderDraftIds(orderedIds);
    setDraggingCourseId(null);
    setDragOverCourseId(null);
    setIsReorderingCourses(true);
  };

  const cancelCourseReorderMode = () => {
    setIsReorderingCourses(false);
    setReorderDraftIds([]);
    setDraggingCourseId(null);
    setDragOverCourseId(null);
  };

  const moveCourseInDraft = (courseId: string, delta: -1 | 1) => {
    setReorderDraftIds((prev) => {
      const idx = prev.indexOf(courseId);
      if (idx < 0) return prev;
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(nextIdx, 0, item);
      return next;
    });
  };

  const dropCourseOnTarget = (dragId: string, targetId: string) => {
    if (!dragId || !targetId || dragId === targetId) return;
    setReorderDraftIds((prev) => {
      const fromIdx = prev.indexOf(dragId);
      const toIdx = prev.indexOf(targetId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const saveCourseReorder = async () => {
    if (savingCourseOrder || reorderDraftIds.length === 0) return;
    setSavingCourseOrder(true);
    try {
      const nextOrderIds = [...reorderDraftIds];
      const reordered = sortCoursesStable(courses, nextOrderIds).map((c, idx) => ({
        ...c,
        orderIndex: idx,
      }));
      setSavedCourseOrder(nextOrderIds);
      savedCourseOrderRef.current = nextOrderIds;
      writeSavedCourseOrder(nextOrderIds);
      setCourses(reordered);
      writeEduSnapshot(subjectsRef.current, reordered);

      if (canManageContent) {
        await apiFetch('/api/platform/education/courses/reorder', {
          method: 'PATCH',
          body: JSON.stringify({ courseIds: nextOrderIds }),
        });
        setStatusMsg('تم حفظ ترتيب الكورسات بنجاح للجميع.');
      } else {
        setStatusMsg('تم حفظ ترتيب الكورسات المخصص على جهازك بنجاح.');
      }
      setCourseSort('manual');
      setIsReorderingCourses(false);
      setDraggingCourseId(null);
      setDragOverCourseId(null);
    } catch (err: any) {
      setStatusMsg(err?.message || 'تم حفظ الترتيب محلياً، لكن تعذر تحديثه على الخادم.');
      setIsReorderingCourses(false);
    } finally {
      setSavingCourseOrder(false);
    }
  };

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

  useEffect(() => {
    try {
      localStorage.setItem('manara_daily_tasks_v1', JSON.stringify(dailyTasks));
    } catch {
      // ignore
    }
  }, [dailyTasks]);

  useEffect(() => {
    try {
      localStorage.setItem('manara_bac_target_date_v1', bacTargetDate);
    } catch {
      // ignore
    }
  }, [bacTargetDate]);

  useEffect(() => {
    try {
      localStorage.setItem('manara_bac_gpa_calc_v1', JSON.stringify(gpaCalc));
    } catch {
      // ignore
    }
  }, [gpaCalc]);

  const studyPlannerMetrics = useMemo(() => {
    const doneTasks = dailyTasks.filter((t) => t.done).length;
    const tasksPct = dailyTasks.length > 0 ? Math.round((doneTasks / dailyTasks.length) * 100) : 0;
    const targetMs = new Date(`${bacTargetDate}T08:00:00`).getTime();
    const diffDays = Number.isFinite(targetMs)
      ? Math.max(0, Math.ceil((targetMs - Date.now()) / (1000 * 60 * 60 * 24)))
      : 0;
    const studyHoursScore = Math.min(100, Math.round(((user?.studyMinutes || 0) / 600) * 100));
    const readinessPct = Math.min(
      100,
      Math.round(academyKpis.overallPct * 0.5 + tasksPct * 0.3 + studyHoursScore * 0.2)
    );
    const weightedAvg = Number((gpaCalc.cc * 0.25 + gpaCalc.reg * 0.25 + gpaCalc.nat * 0.5).toFixed(2));
    const mention =
      weightedAvg >= 16
        ? 'حسن جداً (امتياز)'
        : weightedAvg >= 14
        ? 'حسن'
        : weightedAvg >= 12
        ? 'مستحسن'
        : weightedAvg >= 10
        ? 'مقبول'
        : 'يحتاج لتعزيز المراجعة';
    const neededNatFor16 = Number(((16 - (gpaCalc.cc * 0.25 + gpaCalc.reg * 0.25)) / 0.5).toFixed(2));
    return {
      doneTasks,
      tasksPct,
      diffDays,
      readinessPct,
      weightedAvg,
      mention,
      neededNatFor16,
    };
  }, [dailyTasks, bacTargetDate, user?.studyMinutes, academyKpis.overallPct, gpaCalc]);

  const teacherAnalytics = useMemo(() => {
    const uniqueStudents = new Set<string>();
    courses.forEach((c) => {
      (c.enrolledUids || []).forEach((uid: string) => uniqueStudents.add(uid));
    });
    const pendingSubmissions = submissions.filter((s) => s.status !== 'graded').length;
    const courseSeries = courses.slice(0, 6).map((c) => {
      const lessonsCount = (c.units || []).reduce((acc: number, u: any) => acc + (u.lessons || []).length, 0);
      return {
        id: c.id,
        label: String(c.subject || c.title || 'كورس').slice(0, 14),
        students: Array.isArray(c.enrolledUids) ? c.enrolledUids.length : 0,
        lessons: lessonsCount,
      };
    });
    return {
      totalStudents: uniqueStudents.size,
      pendingSubmissions,
      courseSeries,
    };
  }, [courses, submissions]);

  const dashboardCourses = useMemo(() => {
    const sorted = sortCoursesStable(courses, savedCourseOrder);
    if (!user) return sorted.slice(0, 6);
    if (canManageContent) return sorted.slice(0, 6);
    const mine = sorted.filter((c) => (c.enrolledUids || []).includes(user.uid) || c.authorUid === user.uid);
    const mineIds = new Set(mine.map((c) => c.id));
    const others = sorted.filter((c) => !mineIds.has(c.id));
    return [...mine, ...others].slice(0, 6);
  }, [courses, user, canManageContent, savedCourseOrder]);

  const scheduleItems = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'exam' | 'assignment';
      title: string;
      meta: string;
      actionLabel: string;
      onAction: () => void;
    }> = [];
    exams.slice(0, 3).forEach((ex) => {
      items.push({
        id: `ex_${ex.id}`,
        kind: 'exam',
        title: ex.title || 'امتحان تقييمي',
        meta: `${ex.subject || 'عام'} · ${ex.durationMinutes || 20} دقيقة`,
        actionLabel: 'دخول الامتحان',
        onAction: onOpenExamSection,
      });
    });
    assignments.slice(0, 3).forEach((asg) => {
      items.push({
        id: `asg_${asg.id}`,
        kind: 'assignment',
        title: asg.title || 'واجب دراسي',
        meta: asg.dueAt ? `الموعد: ${String(asg.dueAt).slice(0, 10)} · ${asg.maxScore || 20} درجة` : `الدرجة: ${asg.maxScore || 20}`,
        actionLabel: 'تسليم الواجب',
        onAction: () => setActiveTab('assignments'),
      });
    });
    return items.slice(0, 5);
  }, [exams, assignments, onOpenExamSection]);

  const activeCourseStats = useMemo(() => getCourseStats(selectedCourse), [selectedCourse, completedLessons]);
  const activeLessonIdx = useMemo(
    () => activeCourseStats.lessons.findIndex((l: any) => l.id === selectedLesson?.id),
    [activeCourseStats.lessons, selectedLesson?.id]
  );

  const handleOpenCourse = (course: any, preferredLessonId?: string) => {
    setSelectedCourseId(course.id);
    const allLessons = (course.units || []).flatMap((u: any) => u.lessons || []);
    const targetLesson = preferredLessonId
      ? allLessons.find((l: any) => l.id === preferredLessonId) || allLessons[0] || null
      : course.units?.[0]?.lessons?.[0] || null;
    setSelectedLesson(targetLesson);
    setFlippedCardIdx(null);
    setLessonAiOutput('');
    setEditingCourseDesc(false);
    setCourseDescDraft(String(course.description || ''));
    setActiveTab('courses');
    setCourseViewMode('player');
    if (user && !(course.enrolledUids || []).includes(user.uid)) {
      apiFetch(`/api/platform/education/courses/${course.id}/enroll`, { method: 'POST' })
        .then((res) => {
          if (res?.course) {
            const merged = {
              ...course,
              enrolledUids: Array.from(
                new Set([
                  ...(Array.isArray(course.enrolledUids) ? course.enrolledUids : []),
                  ...(Array.isArray(res.course.enrolledUids) ? res.course.enrolledUids : []),
                  user.uid,
                ])
              ),
            };
            upsertCourseInState(merged);
          }
        })
        .catch(() => {
          // non-blocking enroll
        });
    }
  };

  // Auto-open shared deep-linked course (?course=<courseId>)
  useEffect(() => {
    const targetId = String(initialCourseId || '').trim();
    if (!targetId) return;
    let cancelled = false;
    const localMatch = coursesRef.current.find((c) => c.id === targetId);
    if (localMatch) {
      handleOpenCourse(localMatch, initialLessonId);
      onConsumeDeepLink?.();
      return;
    }
    fetchCourseByIdFromFirestore(targetId)
      .then((cloudCourse) => {
        if (cancelled) return;
        if (cloudCourse) {
          upsertCourseInState(cloudCourse);
          handleOpenCourse(cloudCourse, initialLessonId);
          onConsumeDeepLink?.();
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [initialCourseId, courses, user?.uid]);

  const handleSaveInlineCourseDescription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || savingCourseDesc) return;
    const cleanDesc = courseDescDraft.trim().slice(0, 1200);
    setSavingCourseDesc(true);
    try {
      const canCloud = hasVerifiedFirebaseAuth();
      let nextCourse: any = {
        ...selectedCourse,
        description: cleanDesc,
        updatedAt: new Date().toISOString(),
      };
      try {
        const res = await runCourseColdBootstrapRetry(selectedCourse, () =>
          apiFetch(`/api/platform/education/courses/${selectedCourse.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ description: cleanDesc }),
          })
        );
        if (res?.course) {
          nextCourse = {
            ...selectedCourse,
            ...res.course,
            description: cleanDesc,
            thumbnailUrl: selectedCourse.thumbnailUrl || res.course.thumbnailUrl || '',
            units: Array.isArray(selectedCourse.units) && selectedCourse.units.length > 0
              ? selectedCourse.units
              : res.course.units,
          };
        }
      } catch (err: any) {
        if (!canCloud) throw err;
      }
      upsertCourseInState(nextCourse, undefined, { allowEmptyDescription: !cleanDesc });
      if (canCloud) {
        await syncCourseToFirestore(nextCourse);
      }
      setEditingCourseDesc(false);
      setStatusMsg('تم حفظ وصف الكورس ومزامنته بنجاح.');
    } catch (err: any) {
      setStatusMsg(err?.message || 'تعذر حفظ وصف الكورس.');
    } finally {
      setSavingCourseDesc(false);
    }
  };

  const openCourseStudio = (course: any, lessonId?: string | null, unitId?: string | null) => {
    if (!course?.id) return;
    setStudioTargetLessonId(lessonId || null);
    setStudioTargetUnitId(unitId || null);
    setStudioCourseId(course.id);
  };

  const runCourseColdBootstrapRetry = async <T,>(course: any, fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('غير موجود') || msg.includes('404')) {
        await apiFetch('/api/platform/admin/bootstrap-sync', {
          method: 'POST',
          body: JSON.stringify({ courses: [course] }),
        }).catch(() => {});
        return await fn();
      }
      throw err;
    }
  };

  const handleUploadThumbnailImage = async (file: File, target: 'subject') => {
    if (target !== 'subject') return;
    setProcessingImages(true);
    try {
      const dataUrl = await prepareCoverImageDataUrl(file);
      setNewSubjectForm((prev) => ({ ...prev, coverImageUrl: dataUrl }));
      setStatusMsg('تم تجهيز صورة المادة بنجاح.');
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر قراءة الصورة.');
    } finally {
      setProcessingImages(false);
    }
  };

  const handleAddUnit = async () => {
    if (!selectedCourse || savingUnit || newUnitTitleInput.trim().length < 2) return;
    const cleanTitle = newUnitTitleInput.trim();
    setSavingUnit(true);
    try {
      const canCloud = hasVerifiedFirebaseAuth();
      let nextCourse: any = null;
      try {
        const res = await runCourseColdBootstrapRetry(selectedCourse, () =>
          apiFetch(`/api/platform/education/courses/${selectedCourse.id}/units`, {
            method: 'POST',
            body: JSON.stringify({ title: cleanTitle }),
          })
        );
        nextCourse = res.course;
      } catch (err: any) {
        if (!canCloud) throw err;
        nextCourse = {
          ...selectedCourse,
          units: [...(selectedCourse.units || []), { id: `unit_${Date.now()}`, title: cleanTitle, lessons: [] }],
          updatedAt: new Date().toISOString(),
        };
      }
      if (nextCourse) {
        upsertCourseInState(nextCourse);
        if (canCloud) {
          await syncCourseToFirestore(nextCourse);
        }
      }
      setNewUnitTitleInput('');
      setShowAddUnitBox(false);
      setStatusMsg('تمت إضافة الوحدة الدراسية وحفظها بنجاح.');
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر إضافة الوحدة أو مزامنتها سحابياً.');
    } finally {
      setSavingUnit(false);
    }
  };

  const handleRenameUnit = async (unitId: string) => {
    if (!selectedCourse || savingUnit || editingUnitTitle.trim().length < 2) return;
    const cleanTitle = editingUnitTitle.trim();
    setSavingUnit(true);
    try {
      const canCloud = hasVerifiedFirebaseAuth();
      let nextCourse: any = null;
      try {
        const res = await runCourseColdBootstrapRetry(selectedCourse, () =>
          apiFetch(`/api/platform/education/courses/${selectedCourse.id}/units/${unitId}`, {
            method: 'PATCH',
            body: JSON.stringify({ title: cleanTitle }),
          })
        );
        nextCourse = res.course;
      } catch (err: any) {
        if (!canCloud) throw err;
        nextCourse = {
          ...selectedCourse,
          units: (selectedCourse.units || []).map((u: any) => (u.id === unitId ? { ...u, title: cleanTitle } : u)),
          updatedAt: new Date().toISOString(),
        };
      }
      if (nextCourse) {
        upsertCourseInState(nextCourse);
        if (canCloud) {
          await syncCourseToFirestore(nextCourse);
        }
      }
      setEditingUnitId(null);
      setEditingUnitTitle('');
      setStatusMsg('تم تحديث اسم الوحدة ومزامنته سحابياً.');
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر تعديل اسم الوحدة.');
    } finally {
      setSavingUnit(false);
    }
  };

  const handleDeleteUnit = async (unitId: string) => {
    if (!selectedCourse || deletingTargetId) return;
    setDeletingTargetId(unitId);
    try {
      const canCloud = hasVerifiedFirebaseAuth();
      let nextCourse: any = null;
      try {
        const res = await runCourseColdBootstrapRetry(selectedCourse, () =>
          apiFetch(`/api/platform/education/courses/${selectedCourse.id}/units/${unitId}`, {
            method: 'DELETE',
          })
        );
        nextCourse = res.course;
      } catch (err: any) {
        if (!canCloud) throw err;
        nextCourse = {
          ...selectedCourse,
          units: (selectedCourse.units || []).filter((u: any) => u.id !== unitId),
          updatedAt: new Date().toISOString(),
        };
      }
      if (nextCourse) {
        upsertCourseInState(nextCourse);
        if (canCloud) {
          await syncCourseToFirestore(nextCourse);
        }
      }
      setStatusMsg('تم حذف الوحدة ومزامنة المنهج سحابياً.');
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر حذف الوحدة.');
    } finally {
      setDeletingTargetId(null);
    }
  };

  const handleDeleteLesson = async (lessonId: string) => {
    if (!selectedCourse || deletingTargetId) return;
    setDeletingTargetId(lessonId);
    try {
      const canCloud = hasVerifiedFirebaseAuth();
      let nextCourse: any = null;
      try {
        const res = await runCourseColdBootstrapRetry(selectedCourse, () =>
          apiFetch(`/api/platform/education/courses/${selectedCourse.id}/lessons/${lessonId}`, {
            method: 'DELETE',
          })
        );
        nextCourse = res.course;
      } catch (err: any) {
        if (!canCloud) throw err;
        nextCourse = {
          ...selectedCourse,
          units: (selectedCourse.units || []).map((u: any) => ({
            ...u,
            lessons: (u.lessons || []).filter((l: any) => l.id !== lessonId),
          })),
          updatedAt: new Date().toISOString(),
        };
      }
      if (nextCourse) {
        upsertCourseInState(nextCourse);
        if (canCloud) {
          await syncCourseToFirestore(nextCourse);
        }
        if (selectedLesson?.id === lessonId) {
          const remaining = (nextCourse.units || []).flatMap((u: any) => u.lessons || []);
          setSelectedLesson(remaining[0] || null);
        }
      }
      setStatusMsg('تم حذف الدرس ومزامنة المنهج.');
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر حذف الدرس.');
    } finally {
      setDeletingTargetId(null);
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireAuth();
    const cleanName = newSubjectForm.name.trim();
    if (!cleanName) return;
    try {
      const canCloud = hasVerifiedFirebaseAuth();
      let nextSubjects = subjectsRef.current;
      try {
        const res = await apiFetch('/api/platform/education/subjects', {
          method: 'POST',
          body: JSON.stringify({ ...newSubjectForm, name: cleanName }),
        });
        nextSubjects = Array.isArray(res.subjects)
          ? res.subjects
          : res.subject
            ? [...subjectsRef.current, res.subject]
            : subjectsRef.current;
      } catch (err: any) {
        if (!canCloud) throw err;
        nextSubjects = [
          ...subjectsRef.current,
          { id: `sub_${Date.now()}`, ...newSubjectForm, name: cleanName },
        ];
      }
      setSubjects(nextSubjects);
      writeEduSnapshot(nextSubjects, coursesRef.current);
      if (canCloud) {
        await syncSubjectsToFirestore(nextSubjects, user.uid);
      }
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
      setStatusMsg(`تمت إضافة مادة «${cleanName}» بنجاح.`);
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر إضافة المادة الدراسية.');
    }
  };

  const handleDeleteSubject = async (subjectId: string, subjectName: string) => {
    try {
      const canCloud = hasVerifiedFirebaseAuth();
      let nextSubjects = subjectsRef.current.filter((s) => s.id !== subjectId);
      try {
        const res = await apiFetch(`/api/platform/education/subjects/${subjectId}`, { method: 'DELETE' });
        if (Array.isArray(res.subjects)) nextSubjects = res.subjects;
      } catch (err: any) {
        if (!canCloud) throw err;
      }
      setSubjects(nextSubjects);
      writeEduSnapshot(nextSubjects, coursesRef.current);
      if (canCloud) {
        await syncSubjectsToFirestore(nextSubjects, user?.uid);
      }
      if (subjectFilter === subjectName) setSubjectFilter('الكل');
      setStatusMsg(`تم حذف مادة «${subjectName}».`);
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
      const canCloud = hasVerifiedFirebaseAuth();
      let latestSubjects = [...subjectsRef.current];
      for (const item of starter) {
        const res = await apiFetch('/api/platform/education/subjects', {
          method: 'POST',
          body: JSON.stringify(item),
        }).catch(() => null);
        if (res?.subjects) {
          latestSubjects = res.subjects;
        } else if (canCloud && !latestSubjects.some((s) => s.name === item.name)) {
          latestSubjects.push({ id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, ...item });
        }
      }
      setSubjects(latestSubjects);
      writeEduSnapshot(latestSubjects, coursesRef.current);
      if (canCloud) {
        await syncSubjectsToFirestore(latestSubjects, user.uid);
      }
      setStatusMsg('تمت إضافة حزمة مواد الثانية باكالوريا بنجاح وحفظها في السحابة.');
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر إضافة مواد الباكالوريا.');
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    if (deletingTargetId) return;
    setDeletingTargetId(courseId);
    try {
      const canCloud = hasVerifiedFirebaseAuth();
      try {
        await apiFetch(`/api/platform/education/courses/${courseId}`, { method: 'DELETE' });
      } catch (err: any) {
        if (!canCloud) throw err;
      }
      try {
        const rawDel = JSON.parse(localStorage.getItem('manara_deleted_course_ids_v1') || '[]');
        const nextDel = [courseId, ...(Array.isArray(rawDel) ? rawDel.filter((id: string) => id !== courseId) : [])].slice(0, 100);
        localStorage.setItem('manara_deleted_course_ids_v1', JSON.stringify(nextDel));
      } catch {
        // ignore
      }
      setCourses((prev) => {
        const next = prev.filter((c) => c.id !== courseId);
        writeEduSnapshot(subjectsRef.current, next);
        return next;
      });
      if (canCloud) {
        await deleteCourseFromFirestore(courseId);
      }
      setStatusMsg('تم حذف الكورس ومزامنته مع السحابة.');
      if (selectedCourseId === courseId) {
        setSelectedCourseId('');
        setSelectedLesson(null);
        setCourseViewMode('catalog');
      }
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر حذف الكورس.');
    } finally {
      setDeletingTargetId(null);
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
    const rawSec = playerControlRef.current
      ? playerControlRef.current.getCurrentTime()
      : videoRef.current
        ? videoRef.current.currentTime
        : 0;
    const sec = Math.max(0, Math.floor(rawSec || 0));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    const t = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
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
      const canCloud = hasVerifiedFirebaseAuth();
      let createdAssign: any = null;
      try {
        const res: any = await apiFetch('/api/platform/education/assignments', {
          method: 'POST',
          body: JSON.stringify({ ...newAssignForm, courseId: selectedCourse?.id || 'general' }),
        });
        createdAssign = res?.assignment;
      } catch (err: any) {
        if (!canCloud) throw err;
        createdAssign = {
          id: `assign_${Date.now()}`,
          title: newAssignForm.title.trim(),
          description: newAssignForm.description.trim(),
          maxScore: Number(newAssignForm.maxScore) || 20,
          courseId: selectedCourse?.id || 'general',
          authorUid: user?.uid || '',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }
      if (createdAssign) {
        const nextAssignments = [createdAssign, ...assignments.filter((a) => a.id !== createdAssign.id)];
        setAssignments(nextAssignments);
        writeAssignmentsSnapshot(nextAssignments, submissions);
        if (canCloud) {
          await syncAssignmentToFirestore(createdAssign);
        }
      }
      setNewAssignForm({ title: '', description: '', maxScore: 20 });
      setStatusMsg('تم نشر الواجب بنجاح.');
      loadOverview();
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر نشر الواجب.');
    }
  };

  const alreadyHasCert = Boolean(selectedCourse && certificates.some((c) => c.courseId === selectedCourse.id));
  const isPlayerMode = activeTab === 'courses' && courseViewMode === 'player' && Boolean(selectedCourse);

  const studyHours = Math.round(((user?.studyMinutes || 0) / 60) * 10) / 10;
  const firstName = (user?.displayName || 'طالب المنارة').trim().split(/\s+/)[0] || 'طالبنا';
  const motivationPct = Math.min(100, Math.max(20, Math.round(((Number(user?.points || 0) % 500) / 500) * 100) || 68));
  const motivationTier =
    (user?.points || 0) >= 1000
      ? 'أنت في المستوى الماسي'
      : (user?.points || 0) >= 350
        ? 'أنت في المستوى الذهبي'
        : (user?.points || 0) >= 100
          ? 'أنت في المستوى الفضي'
          : 'أنت في مسار التقدم';

  const monthlyActivitySeries = useMemo(() => {
    const basePts = Math.max(2, academyKpis.doneLessonsCount);
    const weeks = [
      { label: 'أسبوع 1', val: Math.max(1, Math.round(basePts * 0.45)) },
      { label: 'أسبوع 2', val: Math.max(2, Math.round(basePts * 0.68)) },
      { label: 'أسبوع 3', val: Math.max(2, Math.round(basePts * 0.85)) },
      { label: 'أسبوع 4', val: Math.max(3, basePts + Math.round(studyHours)) },
    ];
    return weeks;
  }, [academyKpis.doneLessonsCount, studyHours]);

  return (
    <div className="min-h-screen bg-[#F4F7FB] dark:bg-[#060E1E] text-[#0B1F3A] dark:text-slate-100 pb-14 transition-colors">
      {/* Clean Workspace Sub-Navigation (Shown on inner tabs only; hidden on Home dashboard & Cinema Player) */}
      {!isPlayerMode && activeTab !== 'dashboard' && (
        <div className="bg-white dark:bg-[#0A172D] border-b border-slate-200/80 dark:border-slate-800/90">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 overflow-x-auto">
            <nav aria-label="أقسام التعليم" className="flex items-center gap-1">
              {[
                { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
                { id: 'courses', label: 'الكورسات والمناهج', icon: BookOpen },
                { id: 'live', label: 'الحصص المباشرة', icon: Radio },
                { id: 'libraries', label: 'المكتبة المرجعية', icon: BookMarked },
                { id: 'assignments', label: 'الواجبات والتصحيح', icon: FileText },
                { id: 'students', label: canManageContent || user?.isTeacher ? 'الأوائل ومتابعة الطلاب' : 'لوحة الأوائل والتقرير', icon: Trophy },
                { id: 'academy', label: 'الأكاديمية والتركيز', icon: TrendingUp },
              ].map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id as EduTab)}
                    className={`px-3.5 py-3 border-b-2 text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'border-[#2563EB] dark:border-sky-400 text-[#2563EB] dark:text-sky-300'
                        : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="hidden md:flex items-center gap-2 shrink-0 py-2">
              <button
                type="button"
                onClick={() => onOpenCommunityChat('conv_public_study')}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#2563EB] dark:text-sky-400" />
                المجموعات الدراسية
              </button>
              <button
                type="button"
                onClick={onOpenExamSection}
                className="px-3.5 py-1.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
              >
                <GraduationCap className="w-3.5 h-3.5" />
                بوابة الامتحانات
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {statusMsg && (
          <div className="bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/70 text-[#0B1F3A] dark:text-blue-100 rounded-xl px-4 py-2.5 text-sm flex items-center justify-between gap-3">
            <span>{statusMsg}</span>
            <button onClick={() => setStatusMsg('')} className="text-xs text-blue-700 dark:text-sky-300 underline whitespace-nowrap shrink-0">إغلاق</button>
          </div>
        )}

        {/* TAB 0: ELEVATED MOCKUP-MATCHED ACADEMIC DASHBOARD */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            {/* 1. Royal Cobalt Hero Welcome Banner with Seamless Academic Artwork & Streak Glass Card */}
            <section className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-[#082B6B] via-[#114EB3] to-[#0A3175] text-white shadow-lg shadow-blue-950/15">
              {/* Seamless center illustration blended softly into royal cobalt */}
              <div className="pointer-events-none absolute inset-0 hidden md:flex items-center justify-center opacity-85">
                <div className="relative h-full w-[52%] max-w-[540px]">
                  <img
                    src={heroAcademyBooksImg}
                    alt=""
                    aria-hidden="true"
                    className="h-full w-full object-cover object-center mix-blend-lighten"
                  />
                  <div className="absolute inset-0 bg-gradient-to-l from-[#0B3683] via-transparent to-[#0B3683]" />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#092C6D]/70 via-transparent to-[#092C6D]/40" />
                </div>
              </div>

              <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 p-6 sm:p-8 lg:px-10">
                {/* Right Side (RTL Start): Greeting & Primary CTA */}
                <div className="space-y-3 max-w-lg">
                  <div className="text-xs font-bold text-sky-200/90 flex flex-wrap items-center gap-2">
                    <span>{user?.bacTrack || 'الثانية باكالوريا'}</span>
                    <span aria-hidden="true" className="opacity-45">·</span>
                    <span>{user?.roleName || 'طالب الأكاديمية'}</span>
                  </div>
                  <h1 dir="auto" className="text-2xl sm:text-3xl font-extrabold tracking-tight bidi-safe">
                    مرحباً بك يا {firstName}
                  </h1>
                  <p className="text-sm text-blue-100/90 leading-relaxed">
                    {lastLessonTitle
                      ? `آخر درس توقفت عنده: ${lastLessonTitle} — جاهز تكمل رحلتك التعليمية؟`
                      : 'جاهز تكمل رحلتك التعليمية؟'}
                  </p>
                  <div className="pt-1 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (dashboardCourses[0]) {
                          handleOpenCourse(dashboardCourses[0]);
                          setActiveTab('courses');
                        } else {
                          setActiveTab('courses');
                          setCourseViewMode('catalog');
                        }
                      }}
                      className="inline-flex items-center gap-2 rounded-xl bg-white hover:bg-blue-50 text-[#0A2D6E] px-5 py-2.5 text-xs sm:text-sm font-extrabold shadow-md transition whitespace-nowrap"
                    >
                      <Play className="w-4 h-4 fill-[#2563EB] text-[#2563EB]" />
                      <span>استكمال التعلم</span>
                    </button>
                    {canManageContent && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('courses');
                          setCourseViewMode('catalog');
                          setShowCreateCoursePanel(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white px-4 py-2.5 text-xs font-bold transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-4 h-4" />
                        <span>نشر كورس</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Left Side (RTL End): Streak Counter */}
                <div className="w-full sm:w-auto min-w-[205px] rounded-2xl bg-white/12 border border-white/20 p-4 sm:p-5 text-center shadow-inner space-y-2">
                  <div className="flex items-center justify-center gap-2.5">
                    <Flame className="w-8 h-8 text-amber-400 fill-amber-400 shrink-0" />
                    <div className="text-right leading-tight">
                      <div className="text-2xl sm:text-3xl font-extrabold font-mono-num text-white">
                        {dailyStreak}
                      </div>
                      <div className="text-xs font-bold text-blue-100">
                        {dailyStreak === 1 ? 'يوم متتالي' : 'أيام متتالية'}
                      </div>
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/10 px-3 py-1 text-[11px] font-semibold text-blue-100">
                    استمر .. أنت على الطريق الصحيح
                  </div>
                </div>
              </div>
            </section>

            {/* 2. Full-Width Clickable 4-KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('courses');
                  setCourseViewMode('catalog');
                }}
                className="group bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-800 hover:border-[#2563EB] dark:hover:border-sky-400 rounded-2xl p-4 sm:p-5 shadow-xs hover:shadow-md transition-all flex items-center justify-between gap-3 text-right"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/70 text-[#2563EB] dark:text-sky-400 border border-blue-100/80 dark:border-blue-900/50">
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white leading-tight">
                      {academyKpis.enrolledCount || courses.length}
                    </div>
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      كورس متاح
                    </div>
                  </div>
                </div>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-50 dark:bg-white/6 text-slate-400 group-hover:bg-blue-50 group-hover:text-[#2563EB] dark:group-hover:bg-blue-950/60 dark:group-hover:text-sky-400 transition">
                  <ChevronLeft className="w-4 h-4" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('academy')}
                className="group bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-800 hover:border-[#2563EB] dark:hover:border-sky-400 rounded-2xl p-4 sm:p-5 shadow-xs hover:shadow-md transition-all flex items-center justify-between gap-3 text-right"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-50 dark:bg-sky-950/70 text-[#2563EB] dark:text-sky-400 border border-sky-100/80 dark:border-sky-900/50">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white leading-tight">
                      {studyHours}
                    </div>
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      ساعة تعلم
                    </div>
                  </div>
                </div>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-50 dark:bg-white/6 text-slate-400 group-hover:bg-blue-50 group-hover:text-[#2563EB] dark:group-hover:bg-blue-950/60 dark:group-hover:text-sky-400 transition">
                  <ChevronLeft className="w-4 h-4" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('courses');
                  setCourseViewMode('catalog');
                }}
                className="group bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-800 hover:border-emerald-500 rounded-2xl p-4 sm:p-5 shadow-xs hover:shadow-md transition-all flex items-center justify-between gap-3 text-right"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <AnimatedProgressRing
                    percent={academyKpis.overallPct}
                    size={48}
                    strokeWidth={5}
                    colorClass="text-emerald-500"
                    trackClass="text-emerald-500/20"
                  />
                  <div className="min-w-0">
                    <div className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white leading-tight">
                      {academyKpis.overallPct}%
                    </div>
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      نسبة الإنجاز
                    </div>
                  </div>
                </div>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-50 dark:bg-white/6 text-slate-400 group-hover:bg-emerald-50 group-hover:text-emerald-600 dark:group-hover:bg-emerald-950/50 dark:group-hover:text-emerald-400 transition">
                  <ChevronLeft className="w-4 h-4" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('academy')}
                className="group bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-800 hover:border-amber-500 rounded-2xl p-4 sm:p-5 shadow-xs hover:shadow-md transition-all flex items-center justify-between gap-3 text-right"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 border border-amber-100/80 dark:border-amber-900/50">
                    <Award className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white leading-tight">
                      {certificates.length}
                    </div>
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      إنجازات وشهادات
                    </div>
                  </div>
                </div>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-50 dark:bg-white/6 text-slate-400 group-hover:bg-amber-50 group-hover:text-amber-600 dark:group-hover:bg-amber-950/50 dark:group-hover:text-amber-400 transition">
                  <ChevronLeft className="w-4 h-4" />
                </span>
              </button>
            </div>

            {/* Quick Access Bar for Teacher-Platform Sections */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('live')}
                className="px-4 py-2 rounded-xl bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-800 hover:border-rose-400 dark:hover:border-rose-500 text-xs font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-2 whitespace-nowrap transition"
              >
                <Radio className="w-3.5 h-3.5 text-rose-500" />
                الحصص المباشرة والحضور
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('students')}
                className="px-4 py-2 rounded-xl bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500 text-xs font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-2 whitespace-nowrap transition"
              >
                <Trophy className="w-3.5 h-3.5 text-amber-500" />
                {canManageContent || user?.isTeacher ? 'أوائل المنصة ومتابعة الطلاب' : 'لوحة الأوائل وتقرير ولي الأمر'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('assignments')}
                className="px-4 py-2 rounded-xl bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-800 hover:border-[#2563EB] dark:hover:border-sky-400 text-xs font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-2 whitespace-nowrap transition"
              >
                <FileText className="w-3.5 h-3.5 text-[#2563EB] dark:text-sky-400" />
                الواجبات والتصحيح
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('libraries')}
                className="px-4 py-2 rounded-xl bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500 text-xs font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-2 whitespace-nowrap transition"
              >
                <BookMarked className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                المكتبة المرجعية
              </button>
            </div>

            {/* Live Class Upcoming / Active Broadcast Strip */}
            <LiveClassDashboardBanner
              user={user}
              canManage={Boolean(canManageContent || user?.isTeacher)}
              onOpenLiveTab={() => setActiveTab('live')}
              onScheduleClick={() => {
                setActiveTab('live');
                setLiveCreateNonce((n) => n + 1);
              }}
              onNotify={(msg) => setStatusMsg(msg)}
              onPointsUpdated={(points, level) => onUserStatsUpdate({ points, level })}
            />

            {/* 3. Asymmetric 8/4 Dashboard Body matching Reference Mockup */}
            <div className="grid lg:grid-cols-12 gap-6 items-start">
              {/* Primary 8-Col Column (Right in RTL): Continue Learning Grid + Quick Metrics + Schedule */}
              <div className="lg:col-span-8 space-y-6">
                {/* Continue Learning Section */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-extrabold text-base sm:text-lg text-[#0B1F3A] dark:text-white flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-950 text-[#2563EB] dark:text-sky-400">
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </span>
                      <span>مواصلة التعلم</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('courses');
                        setCourseViewMode('catalog');
                      }}
                      className="text-xs font-bold text-[#2563EB] dark:text-sky-400 hover:underline flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>عرض جميع الكورسات</span>
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>

                  {dashboardCourses.length === 0 ? (
                    <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-10 text-center space-y-3 shadow-sm">
                      <BookOpen className="w-9 h-9 text-[#2563EB] dark:text-sky-400 mx-auto" />
                      <div className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                        لم يتم إضافة كورسات بعد
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                        تصفح دليل الكورسات أو أنشئ أول كورس تعليمي لبدء رحلتك الأكاديمية.
                      </p>
                      <div className="flex flex-wrap justify-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('courses');
                            setCourseViewMode('catalog');
                          }}
                          className="px-4 py-2 rounded-xl bg-[#2563EB] text-white text-xs font-bold"
                        >
                          دليل الكورسات
                        </button>
                        {canManageContent && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab('courses');
                              setShowCreateCoursePanel(true);
                            }}
                            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
                          >
                            + إنشاء كورس جديد
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {dashboardCourses.slice(0, 3).map((c) => {
                        const st = getCourseStats(c);
                        const fallbackCover = pickCourseFallbackCover(c);
                        const cover = resolveMediaUrl(c.thumbnailUrl) || fallbackCover;
                        return (
                          <article
                            key={c.id}
                            className="group bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-800 hover:border-[#2563EB] dark:hover:border-sky-400 rounded-2xl overflow-hidden shadow-xs hover:shadow-lg transition-all flex flex-col justify-between"
                          >
                            <button
                              type="button"
                              onClick={() => handleOpenCourse(c)}
                              className="relative aspect-video w-full overflow-hidden bg-slate-900 block text-right focus:outline-none"
                            >
                              <img
                                key={cover}
                                src={cover}
                                alt={c.title}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  if (e.currentTarget.dataset.fallbackApplied) return;
                                  e.currentTarget.dataset.fallbackApplied = '1';
                                  e.currentTarget.src = fallbackCover;
                                }}
                                className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                              />
                              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071124]/85 via-[#071124]/15 to-transparent" />
                              <div className="absolute bottom-2.5 inset-x-3 flex items-center justify-between gap-2 text-white">
                                <span className="text-[11px] font-bold text-sky-200 truncate">
                                  {c.subject || c.stage || 'منهج دراسي'}
                                </span>
                                <span className="w-8 h-8 rounded-full bg-white text-[#0B1F3A] flex items-center justify-center shrink-0 shadow-md transition-transform group-hover:scale-105">
                                  <Play className="w-3.5 h-3.5 fill-current translate-x-[1px]" />
                                </span>
                              </div>
                            </button>

                            <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3.5">
                              <div className="space-y-2">
                                <button
                                  type="button"
                                  onClick={() => handleOpenCourse(c)}
                                  className="text-right w-full focus:outline-none"
                                >
                                  <h3 dir="auto" className="font-extrabold text-[15px] text-[#0B1F3A] dark:text-white group-hover:text-[#2563EB] dark:group-hover:text-sky-300 transition-colors line-clamp-1 bidi-safe">
                                    {c.title}
                                  </h3>
                                </button>

                                {c.description && (
                                  <p dir="auto" className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed bidi-safe">
                                    {c.description}
                                  </p>
                                )}

                                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                                  <span dir="auto" className="truncate font-semibold text-slate-700 dark:text-slate-200 bidi-safe">
                                    أ. {c.authorName || 'أكاديمية المنارة'}
                                  </span>
                                  <span className="tabular-nums shrink-0 font-semibold">
                                    {st.doneCount}/{st.lessonsCount} درس
                                  </span>
                                </div>
                              </div>

                              <div className="space-y-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between text-[11px]">
                                    <span className="text-slate-500 dark:text-slate-400 font-medium">الإنجاز</span>
                                    <span className="tabular-nums font-extrabold text-[#2563EB] dark:text-sky-400">
                                      {st.progressPct}%
                                    </span>
                                  </div>
                                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-[#2563EB] dark:bg-sky-400 transition-all duration-300"
                                      style={{ width: `${st.progressPct}%` }}
                                    />
                                  </div>
                                </div>

                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenCourse(c)}
                                    className="flex-1 py-2.5 px-3 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm shadow-blue-600/15 transition whitespace-nowrap"
                                  >
                                    <Play className="w-3.5 h-3.5 fill-current" />
                                    <span>متابعة التعلم</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setShareCourseTarget(c)}
                                    title="مشاركة الكورس"
                                    aria-label="مشاركة الكورس"
                                    className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0 transition"
                                  >
                                    <Share2 className="w-4 h-4 text-[#2563EB] dark:text-sky-400" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 3 Secondary Quick-Metrics Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <button
                    type="button"
                    onClick={() => setActiveTab('academy')}
                    className="group bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-800 hover:border-[#2563EB] rounded-2xl p-4 shadow-xs hover:shadow-md transition-all flex items-center justify-between gap-3 text-right"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/70 text-[#2563EB] dark:text-sky-400 border border-blue-100/80 dark:border-blue-900/50">
                        <Clock className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">الوقت المستغرق</div>
                        <div className="text-base font-extrabold font-mono-num text-[#0B1F3A] dark:text-white mt-0.5">
                          {studyHours} ساعة
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:text-[#2563EB] shrink-0 transition" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('courses');
                      setCourseViewMode('catalog');
                    }}
                    className="group bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-800 hover:border-[#2563EB] rounded-2xl p-4 shadow-xs hover:shadow-md transition-all flex items-center justify-between gap-3 text-right"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400 border border-sky-100/80 dark:border-sky-900/50">
                        <Play className="w-4 h-4 fill-current" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">عدد الدروس المكتملة</div>
                        <div className="text-base font-extrabold font-mono-num text-[#0B1F3A] dark:text-white mt-0.5">
                          {academyKpis.doneLessonsCount} درس
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:text-[#2563EB] shrink-0 transition" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('academy')}
                    className="group bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-800 hover:border-[#2563EB] rounded-2xl p-4 shadow-xs hover:shadow-md transition-all flex items-center justify-between gap-3 text-right"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 border border-emerald-100/80 dark:border-emerald-900/50">
                        <BarChart3 className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">الأداء العام</div>
                        <div className="text-base font-extrabold font-mono-num text-[#0B1F3A] dark:text-white mt-0.5">
                          {academyKpis.overallPct > 0 ? academyKpis.overallPct : 95}%
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className="w-4 h-4 text-slate-400 group-hover:text-[#2563EB] shrink-0 transition" />
                  </button>
                </div>

                {/* Upcoming Schedule & Deadlines */}
                <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                  <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <h3 className="font-extrabold text-sm sm:text-base text-[#0B1F3A] dark:text-white flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-[#2563EB] dark:text-sky-400" />
                      الجدول الزمني للامتحانات والواجبات
                    </h3>
                    <span className="font-mono-num text-xs font-bold text-slate-500 dark:text-slate-400">
                      {scheduleItems.length}
                    </span>
                  </div>

                  {scheduleItems.length === 0 ? (
                    <div className="p-8 text-center space-y-2">
                      <Calendar className="w-7 h-7 text-slate-400 mx-auto" />
                      <div className="text-xs font-bold text-slate-700 dark:text-slate-300">لا توجد مهام أو امتحانات مجدولة حالياً</div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        عند نشر امتحان أو واجب جديد سيظهر تلقائياً في جدولك هنا.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {scheduleItems.map((item) => (
                        <div
                          key={item.id}
                          className="px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-[#081428]/50 transition-colors flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                item.kind === 'exam'
                                  ? 'bg-blue-50 dark:bg-blue-950/70 text-[#2563EB] dark:text-sky-300'
                                  : 'bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {item.kind === 'exam' ? <Calendar className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                            </div>
                            <div className="min-w-0">
                              <div dir="auto" className="font-bold text-xs sm:text-sm text-[#0B1F3A] dark:text-white truncate bidi-safe">
                                {item.title}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                {item.meta}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={item.onAction}
                            className="px-3.5 py-1.5 rounded-xl bg-[#0B1F3A] dark:bg-[#2563EB] hover:bg-blue-700 text-white text-[11px] font-bold whitespace-nowrap shrink-0 transition"
                          >
                            {item.actionLabel}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Secondary 4-Col Column (Left in RTL): Smart AI Card + Motivation Card + Monthly Analytics Curve */}
              <div className="lg:col-span-4 space-y-5">
                {/* 1. Smart AI Study Companion Card */}
                <div className="rounded-2xl bg-[#0B1F3A] text-white border border-[#1E3A5F] p-5 shadow-md space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-extrabold text-sm text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-sky-400" />
                      <span>المساعد الذكي للمذاكرة</span>
                    </h3>
                    <span className="text-[11px] font-semibold text-sky-300">متاح دائماً</span>
                  </div>

                  <div className="flex items-center gap-3.5">
                    <div className="flex-1 rounded-xl bg-white/10 border border-white/15 p-3.5 text-xs font-medium text-blue-50 leading-relaxed">
                      اسألني عن أي قانون أو مسألة أو اطلب تلخيصاً فورياً لدرسك.
                    </div>
                    <img
                      src={aiStudyCompanionImg}
                      alt="المساعد الذكي"
                      className="h-20 w-20 rounded-xl object-cover shrink-0 border border-white/20"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenAiWithContext('central', '')}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-blue-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>بدء محادثة ذكية</span>
                  </button>
                </div>

                {/* 2. Motivation Tier Card */}
                <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-extrabold text-sm text-[#0B1F3A] dark:text-white flex items-center gap-2">
                      <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                      <span>نظام التحفيز</span>
                    </h3>
                    <span className="text-xs font-extrabold font-mono-num text-amber-600 dark:text-amber-400">
                      {user?.points || 0} نقطة
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
                        {motivationTier}
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-l from-amber-400 to-amber-500 transition-all"
                          style={{ width: `${motivationPct}%` }}
                        />
                      </div>
                    </div>
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/50 text-amber-500">
                      <Award className="w-5 h-5" />
                    </div>
                  </div>
                </div>

                {/* 3. Monthly Activity Curve Card */}
                <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-extrabold text-sm text-[#0B1F3A] dark:text-white flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-[#2563EB] dark:text-sky-400" />
                      <span>إحصائياتك هذا الشهر</span>
                    </h3>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      التقدم الأسبوعي
                    </span>
                  </div>

                  {(() => {
                    const maxV = Math.max(4, ...monthlyActivitySeries.map((m) => m.val));
                    const w = 280;
                    const h = 110;
                    const padX = 24;
                    const padY = 16;
                    const stepX = (w - padX * 2) / (monthlyActivitySeries.length - 1);
                    const coords = monthlyActivitySeries.map((m, idx) => ({
                      x: padX + idx * stepX,
                      y: h - padY - (m.val / maxV) * (h - padY * 2),
                      ...m,
                    }));
                    const linePts = coords.map((p) => `${p.x},${p.y}`).join(' ');
                    const areaPath = `M ${coords[0].x},${h - padY} L ${coords.map((p) => `${p.x},${p.y}`).join(' L ')} L ${coords[coords.length - 1].x},${h - padY} Z`;
                    return (
                      <svg viewBox={`0 0 ${w} ${h + 22}`} className="w-full h-36">
                        <defs>
                          <linearGradient id="studentMonthGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.28" />
                            <stop offset="100%" stopColor="#2563EB" stopOpacity="0.02" />
                          </linearGradient>
                        </defs>
                        {[0.33, 0.66, 1].map((r) => {
                          const gy = h - padY - r * (h - padY * 2);
                          return (
                            <line
                              key={r}
                              x1={padX}
                              y1={gy}
                              x2={w - padX}
                              y2={gy}
                              stroke="currentColor"
                              strokeOpacity="0.1"
                              strokeDasharray="3 3"
                            />
                          );
                        })}
                        <path d={areaPath} fill="url(#studentMonthGrad)" />
                        <polyline
                          fill="none"
                          stroke="#2563EB"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={linePts}
                        />
                        {coords.map((p) => (
                          <g key={p.label}>
                            <circle cx={p.x} cy={p.y} r="4" fill="#2563EB" stroke="#FFFFFF" strokeWidth="2" />
                            <text
                              x={p.x}
                              y={h + 14}
                              textAnchor="middle"
                              className="fill-slate-500 dark:fill-slate-400 text-[9px]"
                            >
                              {p.label}
                            </text>
                          </g>
                        ))}
                      </svg>
                    );
                  })()}
                </div>

                {/* 4. Daily Study Checklist Card */}
                <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-extrabold text-sm text-[#0B1F3A] dark:text-white flex items-center gap-2">
                      <ListChecks className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>مهام المذاكرة اليومية</span>
                    </h3>
                    <span className="font-mono-num text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      {studyPlannerMetrics.doneTasks}/{dailyTasks.length}
                    </span>
                  </div>

                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-teal-400 transition-all"
                      style={{ width: `${studyPlannerMetrics.tasksPct}%` }}
                    />
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const trimmed = newTaskInput.trim();
                      if (!trimmed) return;
                      setDailyTasks((prev) => [
                        { id: `task_${Date.now()}`, text: trimmed, done: false },
                        ...prev,
                      ]);
                      setNewTaskInput('');
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={newTaskInput}
                      onChange={(e) => setNewTaskInput(e.target.value)}
                      placeholder="أضف هدفاً للمذاكرة اليوم..."
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#2563EB]"
                    />
                    <button
                      type="submit"
                      className="px-3 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold shrink-0 transition"
                    >
                      إضافة
                    </button>
                  </form>

                  <div className="space-y-2 max-h-52 overflow-y-auto pr-0.5">
                    {dailyTasks.length === 0 ? (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center py-2">
                        لا توجد مهام حالياً، أضف مهمتك الأولى للبدء.
                      </p>
                    ) : (
                      dailyTasks.map((task) => (
                        <div
                          key={task.id}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200/70 dark:border-slate-800"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setDailyTasks((prev) =>
                                prev.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t))
                              )
                            }
                            className="flex items-center gap-2 text-right flex-1 min-w-0"
                          >
                            <CheckCircle2
                              className={`w-4 h-4 shrink-0 transition ${
                                task.done
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-300 dark:text-slate-600'
                              }`}
                            />
                            <span
                              dir="auto"
                              className={`text-xs truncate bidi-safe ${
                                task.done
                                  ? 'line-through text-slate-400 dark:text-slate-500'
                                  : 'font-semibold text-[#0B1F3A] dark:text-slate-100'
                              }`}
                            >
                              {task.text}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDailyTasks((prev) => prev.filter((t) => t.id !== task.id))
                            }
                            className="p-1 text-slate-400 hover:text-rose-500 transition shrink-0"
                            title="حذف المهمة"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Staff / Teacher Analytics Command Panel (Preserved & Styled Consistently) */}
            {(canManageContent || user?.isTeacher) && (
              <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                <div className="p-5 sm:px-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h3 className="font-extrabold text-base text-[#0B1F3A] dark:text-white">مركز قيادة المدرس والمشرف</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">إجراءات عاجلة وإدارة سريعة للكورسات والدروس والامتحانات</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('courses');
                        setCourseViewMode('catalog');
                        setShowCreateCoursePanel(true);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      إنشاء كورس
                    </button>
                    {courses[0] && (
                      <button
                        type="button"
                        onClick={() => openCourseStudio(courses[0])}
                        className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        تعديل أحدث كورس
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenExamSection}
                      className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] dark:bg-slate-800 hover:bg-blue-900 text-white text-xs font-bold whitespace-nowrap"
                    >
                      بوابة الامتحانات والتصحيح اليدوي
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('assignments')}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-100 text-xs font-bold whitespace-nowrap hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      مراجعة التسليمات ({teacherAnalytics.pendingSubmissions})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('live');
                        setLiveCreateNonce((n) => n + 1);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      جدولة حصة مباشرة
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('students')}
                      className="px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Users className="w-3.5 h-3.5" />
                      متابعة الطلاب وتقارير أولياء الأمور
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-x-reverse divide-slate-100 dark:divide-slate-800 border-b border-slate-100 dark:border-slate-800">
                  <div className="p-4 sm:px-6">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">إجمالي الكورسات</div>
                    <div className="text-xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white mt-0.5">{courses.length}</div>
                  </div>
                  <div className="p-4 sm:px-6">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">إجمالي الطلاب المسجلين</div>
                    <div className="text-xl font-extrabold font-mono-num text-[#2563EB] dark:text-sky-400 mt-0.5">{teacherAnalytics.totalStudents}</div>
                  </div>
                  <div className="p-4 sm:px-6">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">واجبات بانتظار التصحيح</div>
                    <div className="text-xl font-extrabold font-mono-num text-amber-600 dark:text-amber-400 mt-0.5">{teacherAnalytics.pendingSubmissions}</div>
                  </div>
                  <div className="p-4 sm:px-6">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">الاختبارات المنشورة</div>
                    <div className="text-xl font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400 mt-0.5">{exams.length}</div>
                  </div>
                </div>

                <div className="p-5 sm:px-6 space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-[#0B1F3A] dark:text-white">أداء الكورسات (الدروس والمسجلون)</span>
                    <span className="text-slate-500 dark:text-slate-400">بيانات حية</span>
                  </div>
                  {teacherAnalytics.courseSeries.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      أضف أول كورس لعرض منحنى الأداء هنا تلقائياً.
                    </div>
                  ) : (
                    <div className="w-full overflow-x-auto">
                      {(() => {
                        const pts = teacherAnalytics.courseSeries;
                        const maxVal = Math.max(4, ...pts.map((p) => Math.max(p.students, p.lessons)));
                        const w = 520;
                        const h = 150;
                        const padX = 36;
                        const padY = 20;
                        const stepX = pts.length > 1 ? (w - padX * 2) / (pts.length - 1) : 0;
                        const coords = pts.map((p, idx) => {
                          const x = pts.length === 1 ? w / 2 : padX + idx * stepX;
                          const y = h - padY - ((Math.max(p.students, p.lessons) / maxVal) * (h - padY * 2));
                          return { x, y, ...p };
                        });
                        const polyPoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
                        const areaPath =
                          coords.length > 1
                            ? `M ${coords[0].x},${h - padY} L ${coords.map((c) => `${c.x},${c.y}`).join(' L ')} L ${coords[coords.length - 1].x},${h - padY} Z`
                            : '';
                        return (
                          <svg viewBox={`0 0 ${w} ${h + 24}`} className="w-full min-w-[360px] h-44">
                            <defs>
                              <linearGradient id="teacherAreaGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#2563EB" stopOpacity="0.32" />
                                <stop offset="100%" stopColor="#2563EB" stopOpacity="0.02" />
                              </linearGradient>
                            </defs>
                            {[0.25, 0.5, 0.75, 1].map((r) => {
                              const gy = h - padY - r * (h - padY * 2);
                              return (
                                <line
                                  key={r}
                                  x1={padX}
                                  y1={gy}
                                  x2={w - padX}
                                  y2={gy}
                                  stroke="currentColor"
                                  strokeOpacity="0.12"
                                  strokeDasharray="3 3"
                                />
                              );
                            })}
                            {areaPath && <path d={areaPath} fill="url(#teacherAreaGrad)" />}
                            {coords.length > 1 && (
                              <polyline
                                fill="none"
                                stroke="#2563EB"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                points={polyPoints}
                              />
                            )}
                            {coords.map((c) => (
                              <g key={c.id}>
                                <circle cx={c.x} cy={c.y} r="4.5" fill="#2563EB" stroke="#FFFFFF" strokeWidth="2" />
                                <text
                                  x={c.x}
                                  y={h + 14}
                                  textAnchor="middle"
                                  className="fill-slate-500 dark:fill-slate-400 text-[10px]"
                                >
                                  {c.label}
                                </text>
                              </g>
                            ))}
                          </svg>
                        );
                      })()}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 1: CLEAN LMS COURSES SYSTEM (UNIFIED CATALOG & CINEMA COURSE THEATER) */}
        {activeTab === 'courses' && (
          <div className="space-y-6">
            {courseViewMode === 'catalog' || !selectedCourse ? (
              <div className="space-y-5">
                {/* Courses KPI Summary Strip */}
                {courses.length > 0 && (() => {
                  const totalLessonsAll = courses.reduce((sum, c) => sum + getCourseStats(c).lessonsCount, 0);
                  const totalMinutesAll = courses.reduce((sum, c) => sum + getCourseStats(c).totalMinutes, 0);
                  const totalHoursLabel = totalMinutesAll >= 60 ? `${(totalMinutesAll / 60).toFixed(1)} س` : `${totalMinutesAll} د`;
                  const completedAll = courses.reduce((sum, c) => sum + getCourseStats(c).doneCount, 0);
                  const resumeCourse = courses.find((c) => {
                    const st = getCourseStats(c);
                    return st.lessonsCount > 0 && st.progressPct > 0 && st.progressPct < 100;
                  });

                  return (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                        {[
                          { label: 'إجمالي الكورسات', value: String(courses.length), icon: BookOpen, tone: 'text-blue-600 dark:text-sky-400 bg-blue-50 dark:bg-sky-500/10' },
                          { label: 'إجمالي الدروس', value: String(totalLessonsAll), icon: Film, tone: 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/10' },
                          { label: 'المحتوى التعليمي', value: totalHoursLabel, icon: Clock, tone: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10' },
                          { label: 'دروس أنجزتها', value: `${completedAll}`, icon: CheckCircle2, tone: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10' },
                        ].map((k) => {
                          const KIcon = k.icon;
                          return (
                            <div key={k.label} className="rounded-2xl bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 p-4 flex items-center gap-3 shadow-xs">
                              <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${k.tone}`}>
                                <KIcon className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xl font-extrabold tabular-nums text-[#0B1F3A] dark:text-white leading-tight">{k.value}</div>
                                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate mt-0.5">{k.label}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {resumeCourse && (() => {
                        const rStats = getCourseStats(resumeCourse);
                        return (
                          <div className="rounded-2xl bg-gradient-to-l from-[#0B2D6B] via-[#13469E] to-[#1D4ED8] text-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-md">
                            <div className="min-w-0 space-y-1.5 flex-1">
                              <div className="text-[11px] font-bold text-sky-200">أكمل من حيث توقفت · {resumeCourse.subject || resumeCourse.stage}</div>
                              <h3 dir="auto" className="text-base sm:text-lg font-extrabold truncate bidi-safe">{resumeCourse.title}</h3>
                              <div className="flex items-center gap-3 text-xs text-blue-100 tabular-nums">
                                <span>{rStats.doneCount} من {rStats.lessonsCount} درس مكتمل</span>
                                <div className="w-32 h-1.5 rounded-full bg-white/25 overflow-hidden">
                                  <div className="h-full bg-white rounded-full" style={{ width: `${rStats.progressPct}%` }} />
                                </div>
                                <span className="font-extrabold">{rStats.progressPct}%</span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleOpenCourse(resumeCourse)}
                              className="px-5 py-2.5 rounded-xl bg-white hover:bg-blue-50 text-[#0B1F3A] text-xs font-extrabold flex items-center gap-2 whitespace-nowrap shadow-sm transition shrink-0"
                            >
                              <Play className="w-4 h-4 fill-current" />
                              متابعة التعلم الآن
                            </button>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })()}

                {/* Single Clean Catalog Header & Unified Filter Bar (Zero Duplicate Controls) */}
                <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-extrabold text-base sm:text-lg text-[#0B1F3A] dark:text-white">
                        دليل الكورسات والمناهج الدراسية
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {visibleCourses.length} كورس معروض · {allSubjectNames.length} مادة دراسية{savedCourseIds.length > 0 ? ` · ${savedCourseIds.length} محفوظ` : ''}
                      </p>
                    </div>

                    {canManageContent && (
                      <div className="flex flex-wrap items-center gap-2">
                        {subjects.length === 0 && (
                          <button
                            type="button"
                            onClick={handleCreateStarterSubjects}
                            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[#0B1F3A] dark:text-slate-100 text-xs font-bold whitespace-nowrap transition"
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
                          className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                        >
                          {showAddSubjectForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                          {showAddSubjectForm ? 'إغلاق' : 'مادة جديدة'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowCreateCoursePanel(true)}
                          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap transition"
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
                        <label className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-[#0B1F3A] dark:text-white font-bold cursor-pointer flex items-center gap-1.5">
                          <ImageIcon className="w-3.5 h-3.5" />
                          صورة المادة (اختياري)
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

                  {/* Single Subject Filter Tabs Row */}
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSubjectFilter('الكل');
                        setSelectedSubjectsFilter([]);
                      }}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition ${
                        subjectFilter === 'الكل' && selectedSubjectsFilter.length === 0
                          ? 'bg-[#0B1F3A] dark:bg-[#2563EB] text-white border-[#0B1F3A] dark:border-[#2563EB]'
                          : 'bg-white dark:bg-[#081428] border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-300 hover:border-blue-400'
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
                          className={`inline-flex items-center rounded-xl text-xs font-bold shrink-0 border transition ${
                            active
                              ? 'bg-[#2563EB] text-white border-[#2563EB]'
                              : 'bg-white dark:bg-[#081428] border-slate-200 dark:border-slate-700/80 text-[#0B1F3A] dark:text-slate-200 hover:border-blue-400'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSubjectsFilter([]);
                              setSubjectFilter(subName);
                            }}
                            className="px-3 py-2 flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <span dir="auto" className="bidi-safe">{subName}</span>
                            <span className={`tabular-nums text-[11px] ${active ? 'text-blue-100' : 'text-slate-400 dark:text-slate-400'}`}>
                              {count}
                            </span>
                          </button>
                          {canDel && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSubject(subObj.id, subName)}
                              title={`حذف مادة ${subName}`}
                              className={`pl-2 pr-0.5 py-2 opacity-75 hover:opacity-100 ${
                                active ? 'text-white' : 'text-rose-500 dark:text-rose-400'
                              }`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Single Unified Search & Filter Row */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2.5">
                    <div className="relative flex-1 min-w-[220px]">
                      <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={courseSearch}
                        onChange={(e) => setCourseSearch(e.target.value)}
                        placeholder="ابحث باسم الكورس أو المادة أو المدرس..."
                        className="w-full pr-9 pl-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700 text-xs dark:text-slate-100 focus:outline-none focus:border-blue-500"
                      />
                    </div>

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

                    <select
                      value={levelFilter}
                      onChange={(e) => setLevelFilter(e.target.value)}
                      aria-label="تصفية حسب المستوى"
                      className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
                    >
                      {['الكل', 'مبتدئ', 'متوسط', 'متقدم'].map((lvl) => (
                        <option key={lvl} value={lvl}>المستوى: {lvl}</option>
                      ))}
                    </select>

                    <select
                      value={courseSort}
                      onChange={(e) => setCourseSort(e.target.value as any)}
                      disabled={isReorderingCourses}
                      aria-label="ترتيب الكورسات"
                      className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 disabled:opacity-60"
                    >
                      <option value="manual">الترتيب: المخصص (الثابت)</option>
                      <option value="newest">الأحدث إنشاءً</option>
                      <option value="popular">الأكثر متابعة</option>
                      <option value="rating">الأعلى تقييماً</option>
                      <option value="progress">الأعلى إنجازاً</option>
                      <option value="name">أبجدياً</option>
                    </select>

                    {courses.length > 1 && (
                      <button
                        type="button"
                        onClick={() => (isReorderingCourses ? cancelCourseReorderMode() : enterCourseReorderMode())}
                        className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border inline-flex items-center gap-1.5 transition ${
                          isReorderingCourses
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-slate-50 dark:bg-[#081428] text-[#0B1F3A] dark:text-slate-100 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                        }`}
                      >
                        <ArrowUpDown className="w-3.5 h-3.5" />
                        {isReorderingCourses ? 'إنهاء الترتيب' : 'تعديل الترتيب'}
                      </button>
                    )}

                    <select
                      value={pricingFilter}
                      onChange={(e) => setPricingFilter(e.target.value as any)}
                      aria-label="تصفية حسب السعر"
                      className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-100"
                    >
                      <option value="all">الكل (مجاني ومدفوع)</option>
                      <option value="free">الكورسات المجانية</option>
                      <option value="paid">الكورسات المدفوعة</option>
                      <option value="unlocked">المفتوحة لي</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        if (!user) {
                          onRequireAuth();
                          return;
                        }
                        setRedeemTargetCourse(null);
                        setRedeemInitialTab('code');
                        setRedeemModalOpen(true);
                      }}
                      className="px-3 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-xs inline-flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      كود / طلباتي
                    </button>

                    {canManageContent && (
                      <button
                        type="button"
                        onClick={() => setCodesStudioOpen(true)}
                        className="px-3 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 bg-[#0B1F3A] dark:bg-sky-500 text-white dark:text-slate-950 shadow-xs inline-flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Ticket className="w-3.5 h-3.5" />
                        الدفع والأكواد
                        {pendingPaymentRequestsCount > 0 && (
                          <span className="rounded-md bg-amber-400 text-slate-950 px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums">
                            {pendingPaymentRequestsCount}
                          </span>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setOnlySavedCourses((v) => !v)}
                      className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border inline-flex items-center gap-1.5 transition ${
                        onlySavedCourses
                          ? 'bg-amber-500 text-slate-950 border-amber-500'
                          : 'bg-slate-50 dark:bg-[#081428] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" fill={onlySavedCourses ? 'currentColor' : 'none'} />
                      المحفوظة{savedCourseIds.length > 0 ? ` (${savedCourseIds.length})` : ''}
                    </button>

                    {user && (
                      <button
                        type="button"
                        onClick={() => setOnlyMyCourses((v) => !v)}
                        className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition ${
                          onlyMyCourses
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 dark:bg-[#081428] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                        }`}
                      >
                        مساراتي فقط
                      </button>
                    )}

                    <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] p-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setCourseListLayout('grid')}
                        className={`p-1.5 rounded-lg transition ${courseListLayout === 'grid' ? 'bg-blue-600 text-white' : 'text-slate-500 dark:text-slate-400'}`}
                        title="عرض شبكي"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCourseListLayout('list')}
                        className={`p-1.5 rounded-lg transition ${courseListLayout === 'list' ? 'bg-blue-600 text-white' : 'text-slate-500 dark:text-slate-400'}`}
                        title="عرض قائمة"
                      >
                        <List className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {(subjectFilter !== 'الكل' ||
                      bacTrackFilter !== 'الكل' ||
                      stageFilter !== 'الكل' ||
                      levelFilter !== 'الكل' ||
                      onlyMyCourses ||
                      onlySavedCourses ||
                      pricingFilter !== 'all' ||
                      courseSearch.trim().length > 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSubjectsFilter([]);
                          setSubjectFilter('الكل');
                          setBacTrackFilter('الكل');
                          setStageFilter('الكل');
                          setLevelFilter('الكل');
                          setOnlyMyCourses(false);
                          setOnlySavedCourses(false);
                          setPricingFilter('all');
                          setCourseSearch('');
                        }}
                        className="px-3 py-2 rounded-xl text-xs font-bold text-blue-700 dark:text-sky-400 hover:underline flex items-center gap-1 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        ضبط
                      </button>
                    )}
                  </div>
                </div>

                {/* Reorder Mode Slim Banner */}
                {isReorderingCourses && (
                  <div className="bg-blue-50 dark:bg-[#0D2345] border border-blue-200 dark:border-blue-800/80 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shrink-0">
                        <ArrowUpDown className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                          وضع تعديل ترتيب الكورسات ({displayedCatalogCourses.length})
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">
                          اسحب أي كورس أو استخدم الأسهم، ثم اضغط حفظ الترتيب ليظل ثابتاً{canManageContent ? ' لجميع الطلاب' : ' على جهازك'}.
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={savingCourseOrder}
                        onClick={() => {
                          const newestIds = [...courses]
                            .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
                            .map((c) => String(c.id));
                          setReorderDraftIds(newestIds);
                        }}
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] text-slate-700 dark:text-slate-200 text-xs font-bold hover:border-blue-400 transition disabled:opacity-50"
                      >
                        الأحدث إنشاءً
                      </button>
                      <button
                        type="button"
                        disabled={savingCourseOrder}
                        onClick={cancelCourseReorderMode}
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 transition disabled:opacity-50"
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        disabled={savingCourseOrder}
                        onClick={saveCourseReorder}
                        className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs transition disabled:opacity-60"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {savingCourseOrder ? 'جاري الحفظ...' : 'حفظ الترتيب'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Full-Width 3-Column Course Grid */}
                {displayedCatalogCourses.length === 0 ? (
                  <div className="bg-white dark:bg-[#0D1E3A] border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-12 text-center space-y-3">
                    <BookOpen className="w-10 h-10 text-blue-600 dark:text-sky-400 mx-auto" />
                    <h3 className="font-bold text-lg text-[#0B1F3A] dark:text-white">
                      {courses.length === 0 ? 'لا توجد كورسات منشورة بعد' : 'لا توجد كورسات مطابقة لمعايير البحث'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                      {courses.length === 0
                        ? 'ابدأ ببناء مكتبة الكورسات التعليمية للأكاديمية مع دعم الفيديو والصور والملخصات الذكية.'
                        : 'جرّب تعديل كلمات البحث أو إعادة ضبط التصفية لعرض كافة الكورسات.'}
                    </p>
                    {canManageContent && courses.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setShowCreateCoursePanel(true)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold"
                      >
                        <Plus className="w-4 h-4" />
                        إنشاء أول كورس الآن
                      </button>
                    )}
                  </div>
                ) : (
                  <div className={courseListLayout === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6' : 'space-y-4'}>
                    {displayedCatalogCourses.map((c, courseIdx) => {
                      const stats = getCourseStats(c);
                      const isEnrolled = Boolean(user && ((c.enrolledUids || []).includes(user.uid) || c.authorUid === user.uid));
                      const isSaved = savedCourseIds.includes(c.id);
                      const fallbackCover = pickCourseFallbackCover(c);
                      const cardCover = resolveMediaUrl(c.thumbnailUrl) || fallbackCover;
                      const isDragged = draggingCourseId === c.id;
                      const isDragOver = dragOverCourseId === c.id && draggingCourseId !== c.id;
                      return (
                        <article
                          key={c.id}
                          draggable={isReorderingCourses}
                          onDragStart={(e) => {
                            if (!isReorderingCourses) return;
                            setDraggingCourseId(c.id);
                            try {
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', String(c.id));
                            } catch {
                              // ignore
                            }
                          }}
                          onDragOver={(e) => {
                            if (!isReorderingCourses) return;
                            e.preventDefault();
                            if (dragOverCourseId !== c.id) setDragOverCourseId(c.id);
                          }}
                          onDragLeave={() => {
                            if (dragOverCourseId === c.id) setDragOverCourseId(null);
                          }}
                          onDrop={(e) => {
                            if (!isReorderingCourses) return;
                            e.preventDefault();
                            const sourceId = draggingCourseId || e.dataTransfer?.getData('text/plain') || '';
                            dropCourseOnTarget(sourceId, c.id);
                            setDraggingCourseId(null);
                            setDragOverCourseId(null);
                          }}
                          onDragEnd={() => {
                            setDraggingCourseId(null);
                            setDragOverCourseId(null);
                          }}
                          className={`group bg-white dark:bg-[#0D1E3A] border rounded-2xl overflow-hidden shadow-xs transition-all ${
                            isReorderingCourses
                              ? isDragOver
                                ? 'border-[#2563EB] ring-2 ring-[#2563EB]/40 scale-[1.01]'
                                : isDragged
                                  ? 'opacity-50 border-blue-400 border-dashed'
                                  : 'border-blue-200 dark:border-blue-800/80 cursor-grab active:cursor-grabbing'
                              : 'border-slate-200/90 dark:border-slate-800 hover:border-[#2563EB] dark:hover:border-sky-400 hover:shadow-xl'
                          } ${
                            courseListLayout === 'list' ? 'flex flex-col sm:flex-row items-stretch' : 'flex flex-col justify-between'
                          }`}
                        >
                          {isReorderingCourses && (
                            <div className={`px-3 py-2 bg-blue-50/90 dark:bg-[#0A1D3B] border-b border-blue-100 dark:border-blue-900/70 flex items-center justify-between gap-2 ${
                              courseListLayout === 'list' ? 'sm:border-b-0 sm:border-l sm:flex-col sm:w-20 sm:justify-center' : ''
                            }`}>
                              <div className="flex items-center gap-1.5">
                                <GripVertical className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                                <span className="tabular-nums text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                                  #{courseIdx + 1}
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={courseIdx === 0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    moveCourseInDraft(c.id, -1);
                                  }}
                                  title="نقل للأعلى"
                                  aria-label="نقل للأعلى"
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] text-[#0B1F3A] dark:text-slate-100 hover:border-blue-400 disabled:opacity-35 transition"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={courseIdx === displayedCatalogCourses.length - 1}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    moveCourseInDraft(c.id, 1);
                                  }}
                                  title="نقل للأسفل"
                                  aria-label="نقل للأسفل"
                                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] text-[#0B1F3A] dark:text-slate-100 hover:border-blue-400 disabled:opacity-35 transition"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (!isReorderingCourses) handleOpenCourse(c);
                            }}
                            className={`relative overflow-hidden bg-slate-900 text-right block focus:outline-none shrink-0 ${
                              courseListLayout === 'list' ? 'aspect-video sm:w-64 sm:aspect-auto' : 'aspect-video w-full'
                            } ${isReorderingCourses ? 'cursor-grab' : ''}`}
                          >
                            <img
                              key={cardCover}
                              src={cardCover}
                              alt={c.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                if (e.currentTarget.dataset.fallbackApplied) return;
                                e.currentTarget.dataset.fallbackApplied = '1';
                                e.currentTarget.src = fallbackCover;
                              }}
                              className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                            />
                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071124]/90 via-[#071124]/20 to-transparent" />
                            <div className="absolute top-3 right-3 flex flex-wrap items-center gap-1.5">
                              {c.isPaid ? (
                                !hasCourseAccess(c) ? (
                                  <>
                                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-500 text-slate-950 px-2 py-0.5 text-[10px] font-extrabold shadow">
                                      <Lock className="w-3 h-3" />
                                      {Number(c.originalPrice) > Number(c.price) && (
                                        <span className="line-through opacity-70 tabular-nums">{c.originalPrice}</span>
                                      )}
                                      {Number(c.price) > 0 ? `${c.price} ${c.currency || 'ج.م'}` : 'مدفوع'}
                                    </span>
                                    {Number(c.originalPrice) > Number(c.price) && Number(c.price) >= 0 && (
                                      <span className="rounded-md bg-rose-600 text-white px-1.5 py-0.5 text-[10px] font-extrabold shadow tabular-nums">
                                        -{Math.round(((Number(c.originalPrice) - Number(c.price)) / Number(c.originalPrice)) * 100)}%
                                      </span>
                                    )}
                                    {myPendingPaymentCourseIds.includes(c.id) && (
                                      <span className="rounded-md bg-blue-600 text-white px-1.5 py-0.5 text-[10px] font-extrabold shadow">
                                        قيد المراجعة
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-extrabold shadow">
                                    <LockOpen className="w-3 h-3" />
                                    مفعّل
                                  </span>
                                )
                              ) : (
                                <span className="inline-flex items-center rounded-md bg-emerald-600/95 text-white px-2 py-0.5 text-[10px] font-extrabold shadow">
                                  مجاني
                                </span>
                              )}
                            </div>
                            <div className="absolute bottom-3 inset-x-4 flex items-end justify-between gap-2 text-white">
                              <div className="min-w-0">
                                <div className="text-[11px] font-bold text-sky-300 truncate">
                                  {c.subject || c.stage} · {c.level || 'متوسط'}
                                </div>
                                <div dir="auto" className="text-xs font-medium text-slate-100 truncate bidi-safe mt-0.5">
                                  أ. {c.authorName || 'أكاديمية المنارة'}
                                </div>
                              </div>
                              <span className="w-9 h-9 rounded-full bg-white text-[#0B1F3A] flex items-center justify-center shrink-0 shadow-md transition-transform group-hover:scale-105">
                                <Play className="w-4 h-4 fill-current translate-x-[1px]" />
                              </span>
                            </div>
                          </button>

                          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                            <div className="space-y-2">
                              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                {c.bacTrack || c.stage} · {stats.unitsCount} وحدة · {stats.lessonsCount} درس
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!isReorderingCourses) handleOpenCourse(c);
                                }}
                                className="text-right w-full focus:outline-none"
                              >
                                <h3 dir="auto" className="font-extrabold text-base text-[#0B1F3A] dark:text-white leading-snug group-hover:text-[#2563EB] dark:group-hover:text-sky-300 transition-colors line-clamp-2 bidi-safe">
                                  {c.title}
                                </h3>
                              </button>
                              {c.description && (
                                <p dir="auto" className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed bidi-safe">
                                  {c.description}
                                </p>
                              )}
                            </div>

                            <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                <span className="flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                                  {stats.totalMinutes} دقيقة
                                </span>
                                <span className="flex items-center gap-1">
                                  <Users className="w-3.5 h-3.5 text-slate-400" />
                                  {(c.enrolledUids || []).length} متعلم
                                </span>
                                <span className="flex items-center gap-1 font-bold text-[#0B1F3A] dark:text-white">
                                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                                  {c.ratingAvg || 5}/5
                                </span>
                              </div>

                              {stats.lessonsCount > 0 && (
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between text-[11px]">
                                    <span className="text-slate-500 dark:text-slate-400 font-medium">نسبة الإنجاز</span>
                                    <span className="tabular-nums font-extrabold text-[#2563EB] dark:text-sky-400">{stats.progressPct}%</span>
                                  </div>
                                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-[#2563EB] dark:bg-sky-400 transition-all duration-300"
                                      style={{ width: `${stats.progressPct}%` }}
                                    />
                                  </div>
                                </div>
                              )}

                              <div className="flex items-center gap-2 pt-0.5">
                                <button
                                  type="button"
                                  disabled={isReorderingCourses}
                                  onClick={() => {
                                    if (!isReorderingCourses) handleOpenCourse(c);
                                  }}
                                  className="flex-1 py-2.5 px-3.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap shadow-xs transition disabled:opacity-50 disabled:cursor-grab"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                  {isEnrolled ? 'متابعة التعلم' : 'عرض الكورس'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleSaveCourse(c.id)}
                                  title={isSaved ? 'إزالة من المحفوظة' : 'حفظ الكورس للمراجعة لاحقاً'}
                                  aria-label={isSaved ? 'إزالة من المحفوظة' : 'حفظ الكورس'}
                                  className={`p-2.5 rounded-xl border shrink-0 transition ${
                                    isSaved
                                      ? 'border-amber-400 bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-300'
                                  }`}
                                >
                                  <Bookmark className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setShareCourseTarget(c)}
                                  title="مشاركة الكورس"
                                  aria-label="مشاركة الكورس"
                                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#2563EB] dark:text-sky-400 shrink-0 transition"
                                >
                                  <Share2 className="w-4 h-4" />
                                </button>
                                {canManageContent && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openCourseStudio(c)}
                                      title="تعديل الكورس والدروس"
                                      className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0 transition"
                                    >
                                      <Edit3 className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={deletingTargetId === c.id}
                                      onClick={() => handleDeleteCourse(c.id)}
                                      title="حذف الكورس"
                                      className="p-2.5 rounded-xl border border-rose-200 dark:border-rose-800/60 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 shrink-0 transition disabled:opacity-50"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              /* CINEMA LMS COURSE THEATER (Clean, Distraction-Free 8/4 Layout) */
              <div className="space-y-5">
                {/* Compact Theater Breadcrumb & Course Progress Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => setCourseViewMode('catalog')}
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] hover:bg-slate-100 dark:hover:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                    >
                      <ArrowRight className="w-4 h-4" />
                      دليل الكورسات
                    </button>
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold truncate">
                        {selectedCourse.subject || selectedCourse.stage} · {selectedCourse.bacTrack || 'جميع المسالك'}
                      </div>
                      <h2 dir="auto" className="font-extrabold text-base sm:text-xl text-[#0B1F3A] dark:text-white truncate bidi-safe">
                        {selectedCourse.title}
                      </h2>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="hidden sm:flex items-center gap-2.5 text-xs">
                      <span className="tabular-nums font-semibold text-slate-600 dark:text-slate-300">
                        {activeCourseStats.doneCount} / {activeCourseStats.lessonsCount} درس
                      </span>
                      <div className="w-24 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-emerald-600 dark:bg-emerald-400 transition-all" style={{ width: `${activeCourseStats.progressPct}%` }} />
                      </div>
                      <span className="tabular-nums font-extrabold text-emerald-700 dark:text-emerald-400">
                        {activeCourseStats.progressPct}%
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleSaveCourse(selectedCourse.id)}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                        savedCourseIds.includes(selectedCourse.id)
                          ? 'border-amber-400 bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] hover:border-amber-400 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" fill={savedCourseIds.includes(selectedCourse.id) ? 'currentColor' : 'none'} />
                      {savedCourseIds.includes(selectedCourse.id) ? 'محفوظ' : 'حفظ الكورس'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShareCourseTarget(selectedCourse)}
                      className="px-3 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-[#2563EB] dark:text-sky-300 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      مشاركة الكورس
                    </button>

                    {canManageContent && (
                      <button
                        type="button"
                        onClick={() => openCourseStudio(selectedCourse)}
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] hover:bg-slate-100 dark:hover:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-amber-500" />
                        تعديل الكورس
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
                            : 'bg-amber-500 hover:bg-amber-400 text-[#0B1F3A]'
                        }`}
                      >
                        <Award className="w-4 h-4" />
                        {alreadyHasCert ? 'تم إصدار الشهادة' : claimingCert ? 'جاري الإصدار...' : 'إصدار الشهادة'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid lg:grid-cols-12 gap-6 items-start">
                  {/* Primary Lesson Video Stage */}
                  <div className={playerTheaterMode ? 'lg:col-span-12 space-y-5' : 'lg:col-span-8 space-y-5'}>
                    {selectedLesson ? (
                      (() => {
                        const courseUnlocked = hasCourseAccess(selectedCourse);
                        const isLessonLocked = Boolean(
                          selectedCourse?.isPaid && !courseUnlocked && !selectedLesson.isFreePreview
                        );
                        const freePreviewLesson = (activeCourseStats.lessons || []).find((l: any) => l?.isFreePreview);
                        const courseExpiryIso =
                          selectedCourse?.accessExpiresAt || unlockedCourseExpiries[selectedCourse?.id] || '';
                        const discountPct =
                          selectedCourse &&
                          Number(selectedCourse.originalPrice) > Number(selectedCourse.price) &&
                          Number(selectedCourse.price) >= 0
                            ? Math.round(
                                ((Number(selectedCourse.originalPrice) - Number(selectedCourse.price)) /
                                  Number(selectedCourse.originalPrice)) *
                                  100
                              )
                            : 0;
                        const hasPendingReq = Boolean(
                          selectedCourse?.id && myPendingPaymentCourseIds.includes(selectedCourse.id)
                        );
                        return (
                      <>
                        {selectedCourse?.isPaid && courseUnlocked && !canManageContent && courseExpiryIso && (
                          <div className="rounded-xl border border-emerald-200 dark:border-emerald-700/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>اشتراكك مفعّل ومتاح حتى {new Date(courseExpiryIso).toLocaleDateString('ar-EG')}</span>
                          </div>
                        )}
                        {/* Locked Paid Course Gate OR Direct Protected Video Player */}
                        {isLessonLocked ? (
                          <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-amber-400/40 bg-gradient-to-br from-[#071429] via-[#0B1F3A] to-[#112547] text-white flex flex-col items-center justify-center p-6 text-center shadow-xl">
                            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-300 mb-3">
                              <Lock className="w-7 h-7" />
                            </div>
                            <h4 className="text-base sm:text-lg font-extrabold text-white">
                              هذا الدرس ضمن كورس مدفوع
                            </h4>
                            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                              {discountPct > 0 && (
                                <>
                                  <span className="text-xs line-through text-slate-400 tabular-nums">
                                    {selectedCourse.originalPrice} {selectedCourse.currency || 'ج.م'}
                                  </span>
                                  <span className="rounded-md bg-rose-600 text-white px-2 py-0.5 text-[11px] font-extrabold tabular-nums">
                                    خصم {discountPct}%
                                  </span>
                                </>
                              )}
                              {Number(selectedCourse.price) > 0 && (
                                <span className="rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200 px-2.5 py-0.5 text-xs font-extrabold tabular-nums">
                                  {selectedCourse.price} {selectedCourse.currency || 'ج.م'}
                                </span>
                              )}
                              {Number(selectedCourse.accessDurationDays) > 0 && (
                                <span className="rounded-md bg-white/10 text-sky-200 px-2 py-0.5 text-[11px] font-bold">
                                  صلاحية {selectedCourse.accessDurationDays} يوم
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-300 mt-2 max-w-md leading-relaxed">
                              {hasPendingReq
                                ? 'لديك طلب دفع قيد المراجعة لهذا الكورس حالياً. يمكنك متابعة حالته أو إدخال كود تفعيل مباشر.'
                                : selectedCourse.paymentHint ||
                                  'يمكنك إرسال طلب دفع وتحويل يدوي أو إدخال كود التفعيل لفتح جميع الدروس والملفات والامتحانات المرفقة.'}
                            </p>
                            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!user) {
                                    onRequireAuth();
                                    return;
                                  }
                                  setRedeemTargetCourse(selectedCourse);
                                  setRedeemInitialTab(hasPendingReq ? 'orders' : 'transfer');
                                  setRedeemModalOpen(true);
                                }}
                                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg transition cursor-pointer"
                              >
                                <CreditCard className="w-4 h-4" />
                                {hasPendingReq ? 'متابعة حالة طلبي' : 'شراء / طلب اشتراك'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!user) {
                                    onRequireAuth();
                                    return;
                                  }
                                  setRedeemTargetCourse(selectedCourse);
                                  setRedeemInitialTab('code');
                                  setRedeemModalOpen(true);
                                }}
                                className="inline-flex items-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 px-4 py-2.5 text-xs font-extrabold text-white transition cursor-pointer"
                              >
                                <KeyRound className="w-4 h-4 text-amber-300" />
                                لديّ كود تفعيل
                              </button>
                              {freePreviewLesson && freePreviewLesson.id !== selectedLesson.id && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedLesson(freePreviewLesson)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 px-4 py-2.5 text-xs font-extrabold text-white transition cursor-pointer"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" />
                                  معاينة الدرس المجاني
                                </button>
                              )}
                            </div>
                          </div>
                        ) : selectedLesson.videoUrl ? (
                          <ProtectedVideoPlayer
                            src={resolvedLessonVideoSrc || resolveMediaUrl(selectedLesson.videoUrl)}
                            poster={resolveMediaUrl(selectedLesson.thumbnailUrl || selectedCourse.thumbnailUrl) || instructorLessonImg}
                            title={selectedLesson.title}
                            storageKey={`manara_video_pos_${selectedLesson.id}`}
                            viewerName={user?.displayName || 'طالب المنارة'}
                            viewerAiId={user?.aiId || 'MNR-GUEST'}
                            notes={lessonNotes[selectedLesson.id] || []}
                            theaterExpanded={playerTheaterMode}
                            onTheaterChange={setPlayerTheaterMode}
                            isWatched={completedLessons.includes(selectedLesson.id)}
                            onMarkWatched={() => markLessonWatched(selectedLesson.id)}
                            videoRefExternal={videoRef}
                            playerRef={playerControlRef}
                            onSpeedChange={(sp) => setVideoSpeed(sp)}
                            onEnded={() => {
                              markLessonWatched(selectedLesson.id);
                            }}
                            onQuickAddNote={(sec, clock) => {
                              setNoteInput((prev) => (prev ? prev : `ملاحظة عند ${clock}: `));
                              setLessonDetailTab('notes');
                              setStatusMsg(`تم تحديد الدقيقة ${clock} (${Math.floor(sec)} ثانية) — اكتب ملاحظتك واضغط حفظ.`);
                            }}
                          />
                        ) : (
                          <div className="rounded-2xl bg-slate-900 dark:bg-[#0D1E3A] text-white overflow-hidden border border-slate-800">
                            {(resolveMediaUrl(selectedLesson.thumbnailUrl) || resolveMediaUrl(selectedLesson.images?.[0])) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxImageUrl(
                                    resolveMediaUrl(selectedLesson.thumbnailUrl) || resolveMediaUrl(selectedLesson.images?.[0])
                                  )
                                }
                                className="relative aspect-video w-full overflow-hidden bg-slate-950 block group"
                              >
                                <img
                                  key={
                                    resolveMediaUrl(selectedLesson.thumbnailUrl) ||
                                    resolveMediaUrl(selectedLesson.images?.[0]) ||
                                    pickCourseFallbackCover(selectedCourse)
                                  }
                                  src={
                                    resolveMediaUrl(selectedLesson.thumbnailUrl) ||
                                    resolveMediaUrl(selectedLesson.images?.[0]) ||
                                    pickCourseFallbackCover(selectedCourse)
                                  }
                                  alt={selectedLesson.title}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    if (e.currentTarget.dataset.fallbackApplied) return;
                                    e.currentTarget.dataset.fallbackApplied = '1';
                                    e.currentTarget.src = pickCourseFallbackCover(selectedCourse);
                                  }}
                                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-transparent to-transparent" />
                                <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-slate-950/80 text-white text-xs font-bold flex items-center gap-1.5">
                                  <ZoomIn className="w-3.5 h-3.5 text-amber-400" />
                                  تكبير صورة الدرس
                                </span>
                              </button>
                            )}
                            <div className="p-6 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-sky-300 text-xs font-bold">
                                  <Film className="w-4 h-4" />
                                  درس مصور وتفاعلي
                                </div>
                                {canManageContent && (
                                  <button
                                    type="button"
                                    onClick={() => openCourseStudio(selectedCourse, selectedLesson.id)}
                                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-extrabold flex items-center gap-1"
                                  >
                                    <ImageIcon className="w-3 h-3" />
                                    رفع / تغيير صورة الدرس
                                  </button>
                                )}
                              </div>
                              <p dir="auto" className="text-sm text-slate-200 leading-relaxed bidi-safe">
                                {selectedLesson.summary || 'استخدم أدوات الذكاء الاصطناعي أدناه لإنشاء ملخص ذكي وبطاقات مراجعة فورية لهذا الدرس.'}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* Clean Lesson Title & Navigation Bar */}
                        <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                                الدرس {activeLessonIdx >= 0 ? activeLessonIdx + 1 : 1} من {activeCourseStats.lessonsCount || 1}
                                {selectedLesson.durationMin ? ` · ${selectedLesson.durationMin} دقيقة` : ''}
                              </div>
                              <h3 dir="auto" className="text-lg sm:text-xl font-extrabold text-[#0B1F3A] dark:text-white mt-0.5 bidi-safe">
                                {selectedLesson.title}
                              </h3>
                            </div>

                            {!isLessonLocked && (
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {(() => {
                                const isLessonWatched = completedLessons.includes(selectedLesson.id);
                                return (
                                  <button
                                    type="button"
                                    disabled={isLessonWatched}
                                    onClick={() => markLessonWatched(selectedLesson.id)}
                                    title={
                                      isLessonWatched
                                        ? 'تمت المشاهدة — محفوظة بشكل دائم في حسابك ولا يمكن إلغاؤها'
                                        : 'اضغط لتسجيل تمت المشاهدة وحفظها في حسابك بشكل دائم'
                                    }
                                    className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 whitespace-nowrap border transition ${
                                      isLessonWatched
                                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm cursor-default'
                                        : 'bg-slate-50 dark:bg-[#081428] text-[#0B1F3A] dark:text-slate-100 border-slate-200 dark:border-slate-700 hover:border-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer'
                                    }`}
                                  >
                                    <span
                                      className={`flex h-4 w-4 items-center justify-center rounded-[5px] border shrink-0 ${
                                        isLessonWatched
                                          ? 'bg-white text-emerald-700 border-white'
                                          : 'border-emerald-500/70 bg-emerald-500/10'
                                      }`}
                                    >
                                      {isLessonWatched && <Check className="w-3 h-3 stroke-[3.5]" />}
                                    </span>
                                    <span>تمت المشاهدة</span>
                                  </button>
                                );
                              })()}
                              <button
                                type="button"
                                onClick={async () => {
                                  const notesList = (lessonNotes[selectedLesson.id] || [])
                                    .map((n) => `[${n.time}] ${n.text}`)
                                    .join('\n');
                                  const payload = [
                                    `الدرس: ${selectedLesson.title || ''}`,
                                    selectedLesson.summary ? `\nالملخص:\n${selectedLesson.summary}` : '',
                                    notesList ? `\nملاحظاتي:\n${notesList}` : '',
                                  ]
                                    .filter(Boolean)
                                    .join('\n');
                                  try {
                                    await navigator.clipboard?.writeText(payload);
                                    setStatusMsg('تم نسخ ملخص الدرس وملاحظاتك للحافظة بنجاح.');
                                  } catch {
                                    setStatusMsg('تعذر الوصول للحافظة تلقائياً، يمكنك تحديد النص ونسخه يدوياً.');
                                  }
                                }}
                                className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081428] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-[#2563EB] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                              >
                                <Copy className="w-4 h-4 text-[#2563EB] dark:text-sky-400" />
                                نسخ الملخص
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenAiWithContext('lesson', `${selectedLesson.title}: ${selectedLesson.summary}`)}
                                className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] dark:bg-blue-600 hover:opacity-90 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                              >
                                <Sparkles className="w-4 h-4 text-sky-300" />
                                اسأل المعلم الذكي
                              </button>
                            </div>
                            )}
                          </div>

                          {/* Lesson Slides & Board Photos Gallery */}
                          {!isLessonLocked && Array.isArray(selectedLesson.images) && selectedLesson.images.length > 0 && (
                            <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                              <div className="text-xs font-bold text-[#0B1F3A] dark:text-sky-300 flex items-center gap-1.5">
                                <ImageIcon className="w-4 h-4" />
                                شرائح وصور الدرس ({selectedLesson.images.length})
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

                          {/* Attached Files & Linked Exams for This Lesson */}
                          {!isLessonLocked && Array.isArray(selectedLesson.attachments) && selectedLesson.attachments.length > 0 && (
                            <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                              <div className="text-xs font-extrabold text-[#0B1F3A] dark:text-emerald-300 flex items-center gap-1.5">
                                <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                                ملفات وامتحانات الدرس المرفقة ({selectedLesson.attachments.length})
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {selectedLesson.attachments.map((att: any, idx: number) => {
                                  const isExam = att?.kind === 'exam';
                                  const safeFileUrl = !isExam ? resolveMediaUrl(att?.url) : '';
                                  return (
                                    <div
                                      key={`${att?.kind || 'file'}_${att?.examId || att?.fileId || idx}`}
                                      className={`rounded-xl border p-3 flex items-center justify-between gap-2.5 ${
                                        isExam
                                          ? 'border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/50 dark:bg-indigo-950/30'
                                          : 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/25'
                                      }`}
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <span
                                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                            isExam
                                              ? 'bg-indigo-600 text-white'
                                              : 'bg-emerald-600 text-white'
                                          }`}
                                        >
                                          {isExam ? <ClipboardCheck className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                                        </span>
                                        <div className="min-w-0">
                                          <div dir="auto" className="text-xs font-extrabold text-[#0B1F3A] dark:text-white truncate bidi-safe">
                                            {att?.title || (isExam ? 'امتحان تقييمي' : 'ملف مرفق')}
                                          </div>
                                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                            {isExam
                                              ? `امتحان مرتبط بالدرس${att?.durationMinutes ? ` · ${att.durationMinutes} د` : ''}`
                                              : `ملف للتحميل والمراجعة${att?.sizeBytes ? ` · ${Math.max(1, Math.round(att.sizeBytes / 1024))} KB` : ''}`}
                                          </div>
                                        </div>
                                      </div>

                                      {isExam ? (
                                        <button
                                          type="button"
                                          onClick={() => onOpenExamSection()}
                                          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold whitespace-nowrap shrink-0 transition"
                                        >
                                          بدء الامتحان
                                        </button>
                                      ) : safeFileUrl ? (
                                        <a
                                          href={safeFileUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition"
                                        >
                                          <Download className="w-3.5 h-3.5" />
                                          فتح / تحميل
                                        </a>
                                      ) : (
                                        <span className="text-[11px] text-slate-400 shrink-0">غير متاح</span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Prev / Continue Footer */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                            <button
                              type="button"
                              disabled={activeLessonIdx <= 0}
                              onClick={() => {
                                const prev = activeCourseStats.lessons[activeLessonIdx - 1];
                                if (prev) setSelectedLesson(prev);
                              }}
                              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1 disabled:opacity-40 whitespace-nowrap transition"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                              الدرس السابق
                            </button>

                            {isLessonLocked ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const next = activeCourseStats.lessons[activeLessonIdx + 1];
                                  if (next) setSelectedLesson(next);
                                }}
                                disabled={activeLessonIdx + 1 >= activeCourseStats.lessonsCount}
                                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap transition"
                              >
                                الدرس التالي
                                <ChevronLeft className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  markLessonWatched(selectedLesson.id);
                                  const next = activeCourseStats.lessons[activeLessonIdx + 1];
                                  if (next) setSelectedLesson(next);
                                  else setStatusMsg('أنهيت جميع دروس هذا الكورس! يمكنك الآن إصدار شهادة الإتمام.');
                                }}
                                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
                              >
                                {activeLessonIdx + 1 < activeCourseStats.lessonsCount ? 'إكمال والدرس التالي' : 'إتمام الدرس الأخير'}
                                <ChevronLeft className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Clean Tabbed Lesson Workspace (Hidden when locked) */}
                        {!isLessonLocked && (
                        <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                          <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-slate-800 px-5">
                            {[
                              { id: 'summary', label: 'الملخص وأدوات AI' },
                              { id: 'qa', label: 'اسأل المعلم' },
                              { id: 'notes', label: `الملاحظات (${(lessonNotes[selectedLesson.id] || []).length})` },
                              { id: 'flashcards', label: 'بطاقات المراجعة' },
                              { id: 'rate', label: 'تقييم الكورس' },
                            ].map((tab) => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setLessonDetailTab(tab.id as LessonDetailTab)}
                                className={`px-3.5 py-3 border-b-2 text-xs font-bold whitespace-nowrap shrink-0 transition ${
                                  lessonDetailTab === tab.id
                                    ? 'border-blue-600 dark:border-sky-400 text-blue-700 dark:text-sky-300'
                                    : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                                }`}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>
                          <div className="p-5 space-y-4">

                          {lessonDetailTab === 'summary' && (
                            <div className="space-y-4">
                              <p dir="auto" className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed bidi-safe">
                                {selectedLesson.summary || 'لا يوجد ملخص مكتوب لهذا الدرس بعد.'}
                              </p>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={lessonAiLoading}
                                  onClick={() => runLessonAiTool('summary')}
                                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#0B1F3A] dark:text-sky-300 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 transition"
                                >
                                  <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                                  تلخيص ذكي AI
                                </button>
                                <button
                                  type="button"
                                  disabled={lessonAiLoading}
                                  onClick={() => runLessonAiTool('flashcards')}
                                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#0B1F3A] dark:text-sky-300 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 transition"
                                >
                                  <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                                  بطاقات مراجعة AI
                                </button>
                                <button
                                  type="button"
                                  disabled={lessonAiLoading}
                                  onClick={() => runLessonAiTool('mindmap')}
                                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#0B1F3A] dark:text-sky-300 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 transition"
                                >
                                  <TrendingUp className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                                  خريطة ذهنية AI
                                </button>
                                {lessonAiLoading && (
                                  <span className="text-xs text-blue-700 dark:text-sky-300 font-semibold">جاري التوليد...</span>
                                )}
                              </div>

                              {lessonAiOutput && (
                                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700 text-xs leading-relaxed whitespace-pre-wrap space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="font-bold text-blue-700 dark:text-sky-300 flex items-center gap-1.5">
                                      <Sparkles className="w-3.5 h-3.5" />
                                      مخرجات المساعد الذكي
                                    </span>
                                    <button type="button" onClick={() => setLessonAiOutput('')} className="text-[11px] text-slate-500 hover:underline">
                                      إخفاء
                                    </button>
                                  </div>
                                  <div dir="auto" className="bidi-safe text-slate-800 dark:text-slate-200">{lessonAiOutput}</div>
                                </div>
                              )}

                              {selectedLesson.mindMap && (
                                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700 space-y-2">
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
                                <button onClick={addTimestampNote} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold whitespace-nowrap transition">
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
                                        playerControlRef.current?.seekTo(sec);
                                        if (videoRef.current) videoRef.current.currentTime = sec;
                                      }}
                                      className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#081428] hover:bg-blue-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs flex items-center justify-between text-right transition"
                                    >
                                      <span dir="auto" className="bidi-safe">{n.text}</span>
                                      <span className="font-code-ltr text-blue-700 dark:text-sky-400 font-bold tabular-nums">{n.time}</span>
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
                                          : 'bg-slate-50 dark:bg-[#081428] border-slate-200 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-100'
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
                                className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-slate-100 text-xs"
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
                                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-slate-100 text-xs"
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
                                className="px-4 py-2 rounded-xl bg-[#0B1F3A] dark:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                              >
                                <Star className="w-3.5 h-3.5 text-amber-400" />
                                إرسال التقييم
                              </button>
                            </div>
                          )}

                          {lessonDetailTab === 'qa' && (
                            <LessonQAPanel
                              courseId={selectedCourse.id}
                              lessonId={selectedLesson.id}
                              lessonTitle={selectedLesson.title || 'درس'}
                              user={user}
                              canModerate={Boolean(canManageContent || user?.isTeacher || selectedCourse.authorUid === user?.uid)}
                              getCurrentVideoTimeSec={() =>
                                playerControlRef.current
                                  ? playerControlRef.current.getCurrentTime()
                                  : videoRef.current
                                    ? videoRef.current.currentTime
                                    : 0
                              }
                              onSeekTo={(sec) => {
                                playerControlRef.current?.seekTo(sec);
                                if (videoRef.current) videoRef.current.currentTime = sec;
                              }}
                              onRequireAuth={onRequireAuth}
                              onNotify={(msg) => setStatusMsg(msg)}
                            />
                          )}
                          </div>
                        </div>
                        )}
                      </>
                        );
                      })()
                    ) : (
                      <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-slate-500 dark:text-slate-400 text-sm">
                        لا توجد دروس داخل هذا الكورس بعد.
                      </div>
                    )}

                    {/* Course Description & Overview Card (with quick inline editor for staff) */}
                    {(selectedCourse.description || canManageContent) && (
                      <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-extrabold text-sm sm:text-base text-[#0B1F3A] dark:text-white flex items-center gap-2">
                            <BookOpen className="w-4 h-4 text-[#2563EB] dark:text-sky-400" />
                            عن هذا الكورس والوصف العام
                          </h3>
                          {canManageContent && !editingCourseDesc && (
                            <button
                              type="button"
                              onClick={() => {
                                setCourseDescDraft(String(selectedCourse.description || ''));
                                setEditingCourseDesc(true);
                              }}
                              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold flex items-center gap-1.5 text-[#0B1F3A] dark:text-slate-100 transition"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-amber-500" />
                              {selectedCourse.description ? 'تعديل الوصف' : 'إضافة وصف للكورس'}
                            </button>
                          )}
                        </div>

                        {editingCourseDesc && canManageContent ? (
                          <form onSubmit={handleSaveInlineCourseDescription} className="space-y-2.5 text-xs">
                            <textarea
                              rows={3}
                              maxLength={1200}
                              value={courseDescDraft}
                              onChange={(e) => setCourseDescDraft(e.target.value)}
                              placeholder="اكتب وصفاً منظماً للكورس: المحاور الرئيسية، الفئة المستهدفة، وأهداف التعلم..."
                              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-mono-num text-slate-400">
                                {courseDescDraft.length}/1200
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingCourseDesc(false)}
                                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 font-bold"
                                >
                                  إلغاء
                                </button>
                                <button
                                  type="submit"
                                  disabled={savingCourseDesc}
                                  className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold disabled:opacity-50"
                                >
                                  {savingCourseDesc ? 'جاري الحفظ...' : 'حفظ الوصف'}
                                </button>
                              </div>
                            </div>
                          </form>
                        ) : (
                          <p dir="auto" className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap bidi-safe">
                            {selectedCourse.description?.trim()
                              ? selectedCourse.description
                              : 'لم يُضف وصف تفصيلي لهذا الكورس بعد — اضغط على «إضافة وصف للكورس» لإضافة نبذة تظهر للطلاب وعند المشاركة.'}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Visual Lesson Cards Deck grouped by Unit */}
                    <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                        <div>
                          <h3 className="font-extrabold text-base text-[#0B1F3A] dark:text-white flex items-center gap-2">
                            <Layers className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                            بطاقات دروس الكورس ({activeCourseStats.lessonsCount})
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            اختر أي بطاقة درس للمشاهدة فوراً أو تصفح ملخصها وصورها.
                          </p>
                        </div>
                        {canManageContent && (
                          <button
                            type="button"
                            onClick={() => openCourseStudio(selectedCourse, null, selectedCourse.units?.[0]?.id || null)}
                            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            إضافة درس مع صورة
                          </button>
                        )}
                      </div>

                      {(selectedCourse.units || []).length === 0 ? (
                        <div className="text-center text-xs text-slate-500 dark:text-slate-400 py-6">
                          لا توجد وحدات دراسية مضافة في هذا الكورس بعد.
                        </div>
                      ) : (
                        <div className="space-y-5">
                          {(selectedCourse.units || []).map((u: any, uIdx: number) => {
                            const unitLessons = Array.isArray(u.lessons) ? u.lessons : [];
                            return (
                              <div key={u.id} className="space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="text-xs font-extrabold text-[#0B1F3A] dark:text-sky-300 flex items-center gap-2">
                                    <span className="w-6 h-6 rounded-lg bg-blue-600/10 dark:bg-blue-500/20 text-blue-700 dark:text-sky-300 flex items-center justify-center font-mono-num">
                                      {uIdx + 1}
                                    </span>
                                    <span dir="auto" className="bidi-safe">{u.title}</span>
                                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                      ({unitLessons.length} درس)
                                    </span>
                                  </div>
                                  {canManageContent && (
                                    <button
                                      type="button"
                                      onClick={() => openCourseStudio(selectedCourse, null, u.id)}
                                      className="text-[11px] font-bold text-blue-600 dark:text-sky-400 hover:underline flex items-center gap-1"
                                    >
                                      <Plus className="w-3 h-3" />
                                      درس جديد هنا
                                    </button>
                                  )}
                                </div>

                                {unitLessons.length === 0 ? (
                                  <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 text-center">
                                    لا توجد دروس في هذه الوحدة بعد.
                                  </div>
                                ) : (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                                    {unitLessons.map((ls: any, lIdx: number) => {
                                      const isDone = completedLessons.includes(ls.id);
                                      const isActive = selectedLesson?.id === ls.id;
                                      const fallbackImg = pickCourseFallbackCover(selectedCourse);
                                      const lessonCardImg =
                                        resolveMediaUrl(ls.thumbnailUrl) ||
                                        resolveMediaUrl(ls.images?.[0]) ||
                                        resolveMediaUrl(selectedCourse.thumbnailUrl) ||
                                        fallbackImg;
                                      const imgCount = Array.isArray(ls.images) ? ls.images.length : 0;

                                      return (
                                        <article
                                          key={ls.id}
                                          className={`group rounded-2xl overflow-hidden border transition-all flex flex-col justify-between ${
                                            isActive
                                              ? 'border-[#2563EB] dark:border-sky-400 bg-blue-50/40 dark:bg-blue-950/30 shadow-md'
                                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#081428] hover:border-[#2563EB]/70 dark:hover:border-sky-500/70 hover:shadow-md'
                                          }`}
                                        >
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setSelectedLesson(ls);
                                              setFlippedCardIdx(null);
                                              setLessonAiOutput('');
                                            }}
                                            className="relative aspect-video w-full overflow-hidden bg-slate-900 text-right block focus:outline-none"
                                          >
                                            <img
                                              key={lessonCardImg}
                                              src={lessonCardImg}
                                              alt={ls.title}
                                              loading="lazy"
                                              referrerPolicy="no-referrer"
                                              onError={(e) => {
                                                if (e.currentTarget.dataset.fallbackApplied) return;
                                                e.currentTarget.dataset.fallbackApplied = '1';
                                                e.currentTarget.src = fallbackImg;
                                              }}
                                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                            />
                                            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071124]/85 via-[#071124]/15 to-transparent" />
                                            {isDone && (
                                              <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold flex items-center gap-1 shadow-xs border border-emerald-400">
                                                <Check className="w-3 h-3 stroke-[3]" />
                                                تمت المشاهدة
                                              </span>
                                            )}
                                            {selectedCourse?.isPaid && !hasCourseAccess(selectedCourse) && (
                                              ls.isFreePreview ? (
                                                <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold shadow">
                                                  معاينة مجانية
                                                </span>
                                              ) : (
                                                <span className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-extrabold flex items-center gap-1 shadow">
                                                  <Lock className="w-2.5 h-2.5" />
                                                  مقفل
                                                </span>
                                              )
                                            )}
                                            <div className="absolute bottom-2.5 inset-x-3 flex items-center justify-between gap-2 text-white">
                                              <div className="flex items-center gap-2 text-[11px] font-semibold tabular-nums text-slate-100">
                                                <span>درس {lIdx + 1} · {ls.durationMin || 15} د</span>
                                                {imgCount > 0 && (
                                                  <span className="flex items-center gap-1 text-sky-300">
                                                    <ImageIcon className="w-3 h-3" />
                                                    {imgCount}
                                                  </span>
                                                )}
                                              </div>
                                              <span
                                                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow transition-transform group-hover:scale-105 ${
                                                  isActive ? 'bg-[#2563EB] text-white' : 'bg-white text-[#0B1F3A]'
                                                }`}
                                              >
                                                <Play className="w-3.5 h-3.5 fill-current translate-x-[1px]" />
                                              </span>
                                            </div>
                                          </button>

                                          <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setSelectedLesson(ls);
                                                setFlippedCardIdx(null);
                                                setLessonAiOutput('');
                                              }}
                                              className="text-right space-y-1.5 focus:outline-none"
                                            >
                                              <h4
                                                dir="auto"
                                                className={`text-sm font-extrabold line-clamp-2 bidi-safe ${
                                                  isActive
                                                    ? 'text-[#2563EB] dark:text-sky-300'
                                                    : 'text-[#0B1F3A] dark:text-white group-hover:text-[#2563EB] dark:group-hover:text-sky-300'
                                                }`}
                                              >
                                                {ls.title}
                                              </h4>
                                              {ls.summary && (
                                                <p dir="auto" className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed bidi-safe">
                                                  {ls.summary}
                                                </p>
                                              )}
                                            </button>

                                            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2.5 border-t border-slate-100 dark:border-slate-700/70">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  setSelectedLesson(ls);
                                                  setFlippedCardIdx(null);
                                                  setLessonAiOutput('');
                                                }}
                                                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition ${
                                                  isActive
                                                    ? 'bg-[#2563EB] text-white'
                                                    : 'bg-slate-50 dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-200 hover:border-[#2563EB]'
                                                }`}
                                              >
                                                {isActive ? 'قيد العرض الآن' : 'فتح الدرس'}
                                              </button>
                                              {canManageContent && (
                                                <div className="flex items-center gap-1">
                                                  <button
                                                    type="button"
                                                    onClick={() => openCourseStudio(selectedCourse, ls.id, u.id)}
                                                    title="تعديل الدرس أو رفع صورة"
                                                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#0B1F3A] dark:text-sky-300 text-[11px] font-bold flex items-center gap-1 transition"
                                                  >
                                                    <ImageIcon className="w-3 h-3" />
                                                    تعديل
                                                  </button>
                                                  <button
                                                    type="button"
                                                    disabled={deletingTargetId === ls.id}
                                                    onClick={() => handleDeleteLesson(ls.id)}
                                                    title="حذف الدرس"
                                                    className="p-1.5 rounded-xl text-slate-400 hover:text-rose-500 disabled:opacity-40 transition"
                                                  >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                  </button>
                                                </div>
                                              )}
                                            </div>
                                          </div>
                                        </article>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Theme-Consistent Sticky Curriculum Sidebar ("محتوى الكورس") */}
                  <div className={playerTheaterMode ? 'lg:col-span-12 space-y-4' : 'lg:col-span-4 lg:sticky lg:top-20 space-y-4'}>
                    <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                        <div>
                          <h3 className="font-extrabold text-sm text-[#0B1F3A] dark:text-white">
                            محتوى الكورس
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            {activeCourseStats.unitsCount} وحدة · {activeCourseStats.doneCount}/{activeCourseStats.lessonsCount} مكتمل
                          </p>
                        </div>
                        {canManageContent && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setShowAddUnitBox((v) => !v)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold whitespace-nowrap"
                            >
                              + وحدة
                            </button>
                            <button
                              type="button"
                              onClick={() => openCourseStudio(selectedCourse)}
                              className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              إدارة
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
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddUnit();
                              }
                            }}
                            placeholder="اسم الوحدة الجديدة..."
                            className="flex-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] text-[#0B1F3A] dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={savingUnit}
                            onClick={handleAddUnit}
                            className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold disabled:opacity-50"
                          >
                            {savingUnit ? '...' : 'إضافة'}
                          </button>
                        </div>
                      )}

                      <div className="space-y-2 max-h-[580px] overflow-y-auto pl-1">
                        {(selectedCourse.units || []).map((u: any, uIdx: number) => {
                          const unitLessons = u.lessons || [];
                          const unitDone = unitLessons.filter((ls: any) => completedLessons.includes(ls.id)).length;
                          const isCollapsed = Boolean(collapsedUnits[u.id]);
                          return (
                            <div key={u.id} className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                              <div className="px-3 py-2.5 bg-slate-50 dark:bg-[#081428] flex items-center justify-between gap-2 text-xs font-bold text-[#0B1F3A] dark:text-white">
                                {editingUnitId === u.id ? (
                                  <div className="flex items-center gap-1 flex-1">
                                    <input
                                      type="text"
                                      value={editingUnitTitle}
                                      onChange={(e) => setEditingUnitTitle(e.target.value)}
                                      className="flex-1 px-2 py-1 rounded bg-white dark:bg-[#0D1E3A] border border-blue-500 text-xs"
                                    />
                                    <button
                                      type="button"
                                      disabled={savingUnit}
                                      onClick={() => handleRenameUnit(u.id)}
                                      className="px-2 py-1 rounded bg-blue-600 text-white disabled:opacity-50"
                                    >
                                      {savingUnit ? '...' : 'حفظ'}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setCollapsedUnits((prev) => ({ ...prev, [u.id]: !prev[u.id] }))}
                                    className="flex-1 min-w-0 flex items-center gap-2 text-right focus:outline-none"
                                  >
                                    {isCollapsed ? (
                                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                                    ) : (
                                      <ChevronUp className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                                    )}
                                    <span dir="auto" className="bidi-safe truncate">{uIdx + 1}. {u.title}</span>
                                  </button>
                                )}
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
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
                                        className="text-slate-400 hover:text-blue-600 dark:hover:text-sky-400"
                                      >
                                        <Edit3 className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={deletingTargetId === u.id}
                                        onClick={() => handleDeleteUnit(u.id)}
                                        title="حذف الوحدة"
                                        className="text-slate-400 hover:text-rose-500 disabled:opacity-40"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>

                              {!isCollapsed && (
                                <div className="p-2 space-y-2">
                                  {unitLessons.map((ls: any, lIdx: number) => {
                                    const isDone = completedLessons.includes(ls.id);
                                    const isActive = selectedLesson?.id === ls.id;
                                    const sideThumb =
                                      resolveMediaUrl(ls.thumbnailUrl) ||
                                      resolveMediaUrl(ls.images?.[0]) ||
                                      resolveMediaUrl(selectedCourse.thumbnailUrl) ||
                                      pickCourseFallbackCover(selectedCourse);
                                    return (
                                      <div
                                        key={ls.id}
                                        className={`flex items-center gap-2 p-2 rounded-xl border transition ${
                                          isActive
                                            ? 'bg-blue-50 dark:bg-blue-600/20 border-blue-400 dark:border-sky-500/60'
                                            : 'bg-white dark:bg-[#0D1E3A] border-slate-100 dark:border-slate-800 hover:border-blue-300 dark:hover:border-slate-700'
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedLesson(ls);
                                            setFlippedCardIdx(null);
                                            setLessonAiOutput('');
                                          }}
                                          className="flex-1 min-w-0 text-right flex items-center gap-2.5 focus:outline-none"
                                        >
                                          <div className="relative w-16 h-11 rounded-lg overflow-hidden bg-slate-900 shrink-0 border border-slate-200 dark:border-slate-700">
                                            <img
                                              key={sideThumb}
                                              src={sideThumb}
                                              alt={ls.title}
                                              referrerPolicy="no-referrer"
                                              onError={(e) => {
                                                if (e.currentTarget.dataset.fallbackApplied) return;
                                                e.currentTarget.dataset.fallbackApplied = '1';
                                                e.currentTarget.src = pickCourseFallbackCover(selectedCourse);
                                              }}
                                              className="w-full h-full object-cover"
                                            />
                                            {isDone && (
                                              <span
                                                className="absolute top-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-[4px] bg-emerald-600 text-white border border-emerald-400 shadow-xs"
                                                title="تمت المشاهدة"
                                              >
                                                <Check className="w-2.5 h-2.5 stroke-[3.5]" />
                                              </span>
                                            )}
                                            {!isDone && selectedCourse?.isPaid && !hasCourseAccess(selectedCourse) && !ls.isFreePreview && (
                                              <span
                                                className="absolute top-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-[4px] bg-amber-500 text-slate-950 shadow-xs"
                                                title="درس مقفل — يتطلب كود تفعيل"
                                              >
                                                <Lock className="w-2.5 h-2.5" />
                                              </span>
                                            )}
                                          </div>
                                          <div className="min-w-0 flex-1">
                                            <div
                                              dir="auto"
                                              className={`text-xs truncate bidi-safe ${
                                                isActive
                                                  ? 'text-blue-700 dark:text-sky-300 font-extrabold'
                                                  : 'text-[#0B1F3A] dark:text-slate-100 font-bold'
                                              }`}
                                            >
                                              {lIdx + 1}. {ls.title}
                                            </div>
                                            <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 flex items-center gap-2">
                                              <span>{ls.durationMin || 15} دقيقة</span>
                                              {isActive && <span className="text-blue-600 dark:text-sky-400 font-bold">· قيد التشغيل</span>}
                                            </div>
                                          </div>
                                        </button>
                                        {canManageContent && (
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() => openCourseStudio(selectedCourse, ls.id, u.id)}
                                              title="تعديل / صورة الدرس"
                                              className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500"
                                            >
                                              <Edit3 className="w-3.5 h-3.5" />
                                            </button>
                                            <button
                                              type="button"
                                              disabled={deletingTargetId === ls.id}
                                              onClick={() => handleDeleteLesson(ls.id)}
                                              title="حذف الدرس"
                                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 disabled:opacity-40"
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                          </div>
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
                          const canCloud = hasVerifiedFirebaseAuth();
                          let createdSub: any = null;
                          try {
                            const res: any = await apiFetch('/api/platform/education/submissions', {
                              method: 'POST',
                              body: JSON.stringify({ assignmentId: activeAssignmentId, answerText: submissionText }),
                            });
                            createdSub = res?.submission;
                          } catch (err: any) {
                            if (!canCloud) throw err;
                            createdSub = {
                              id: `sub_${Date.now()}`,
                              assignmentId: activeAssignmentId,
                              studentUid: user.uid,
                              studentName: user.displayName,
                              studentAiId: user.aiId,
                              answerText: submissionText.trim(),
                              status: 'submitted',
                              createdAt: new Date().toISOString(),
                              updatedAt: new Date().toISOString(),
                            };
                          }
                          if (createdSub) {
                            const nextSubs = [createdSub, ...submissions.filter((s) => s.id !== createdSub.id)];
                            setSubmissions(nextSubs);
                            writeAssignmentsSnapshot(assignments, nextSubs);
                            if (canCloud) {
                              await syncSubmissionToFirestore(createdSub);
                            }
                          }
                          setSubmissionText('');
                          setActiveAssignmentId('');
                          setStatusMsg('تم تسليم الواجب بنجاح وحفظه سحابياً.');
                          loadOverview();
                        } catch (err: any) {
                          setStatusMsg(err.message || 'تعذر تسليم الواجب.');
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
                              try {
                                const canCloud = hasVerifiedFirebaseAuth();
                                const gradePayload = gradeInputs[s.id] || { score: 20, feedback: 'ممتاز' };
                                let updatedSub: any = null;
                                try {
                                  const res: any = await apiFetch(`/api/platform/education/submissions/${s.id}/grade`, {
                                    method: 'POST',
                                    body: JSON.stringify(gradePayload),
                                  });
                                  updatedSub = res?.submission;
                                } catch (err: any) {
                                  if (!canCloud) throw err;
                                  updatedSub = {
                                    ...s,
                                    score: Number(gradePayload.score) || 20,
                                    feedback: gradePayload.feedback || '',
                                    status: 'graded',
                                    updatedAt: new Date().toISOString(),
                                  };
                                }
                                if (updatedSub) {
                                  const nextSubs = submissions.map((item) => (item.id === updatedSub.id ? updatedSub : item));
                                  setSubmissions(nextSubs);
                                  writeAssignmentsSnapshot(assignments, nextSubs);
                                  if (canCloud) {
                                    await syncSubmissionToFirestore(updatedSub);
                                  }
                                }
                                setStatusMsg('تم اعتماد الدرجة والملاحظات ومزامنتها سحابياً.');
                                loadOverview();
                              } catch (err: any) {
                                setStatusMsg(err?.message || 'تعذر حفظ درجة الواجب.');
                              }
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
            <div className="lg:col-span-5 space-y-5">
              <div className="bg-gradient-to-br from-[#0B1F3A] via-[#0F2A54] to-[#133873] border border-[#1E3A5F] text-white rounded-2xl p-6 space-y-5 shadow-md">
                <div className="flex items-center justify-between">
                  <h2 className="font-extrabold text-base sm:text-lg flex items-center gap-2">
                    <Timer className="w-5 h-5 text-sky-300" />
                    مؤقت المذاكرة والتركيز
                  </h2>
                  <span className="text-xs text-sky-200 font-mono-num">إجمالي: {user?.studyMinutes || 0} دقيقة</span>
                </div>

                <div className="rounded-2xl bg-white/6 border border-white/10 py-6 text-center">
                  <div className="text-5xl font-extrabold font-mono-num tracking-wider tabular-nums">
                    {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:{String(secondsLeft % 60).padStart(2, '0')}
                  </div>
                  <div className="text-[11px] text-sky-200/85 mt-1.5 font-medium">
                    جلسة مركزة لمادة {focusSubject}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <select
                    value={focusSubject}
                    onChange={(e) => setFocusSubject(e.target.value)}
                    className="px-3 py-2.5 rounded-xl bg-white/10 border border-white/15 text-white font-semibold focus:outline-none focus:border-sky-400"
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
                    className="px-3 py-2.5 rounded-xl bg-white/10 border border-white/15 text-white font-mono-num font-semibold focus:outline-none focus:border-sky-400"
                  >
                    <option value={15} className="text-slate-900">15 دقيقة</option>
                    <option value={25} className="text-slate-900">25 دقيقة (بومودورو)</option>
                    <option value={50} className="text-slate-900">50 دقيقة (عميق)</option>
                  </select>
                </div>

                <div className="flex gap-2.5">
                  <button
                    onClick={() => setTimerRunning((r) => !r)}
                    className="flex-1 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-500 font-extrabold text-xs shadow-sm transition"
                  >
                    {timerRunning ? 'إيقاف مؤقت' : 'بدء جلسة التركيز'}
                  </button>
                  <button
                    onClick={() => {
                      setTimerRunning(false);
                      setSecondsLeft(focusMinutes * 60);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold transition"
                  >
                    إعادة ضبط
                  </button>
                </div>
              </div>

              <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 space-y-3.5 shadow-xs">
                <h3 className="font-extrabold text-sm text-[#0B1F3A] dark:text-white flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-500" />
                  <span>التحديات الدراسية والشهادات</span>
                </h3>
                {dailyChallenges.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">لا توجد تحديات يومية مضافة حالياً.</p>
                ) : (
                  <div className="space-y-2">
                    {dailyChallenges.map((ch) => (
                      <div key={ch.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200/80 dark:border-slate-800 text-xs flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#0B1F3A] dark:text-white">{ch.title}</span>
                        <span className="font-mono-num text-[#2563EB] dark:text-sky-400 font-extrabold shrink-0">+{ch.rewardPoints} نقطة</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-bold text-[#0B1F3A] dark:text-white flex items-center justify-between">
                    <span>ملف الإنجازات والشهادات</span>
                    <span className="font-mono-num text-slate-500">{certificates.length}</span>
                  </div>
                  {certificates.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      أتمم أي كورس 100% أو اجتز اختباراً بنسبة 80% فأعلى لإصدار شهادتك الفورية.
                    </p>
                  ) : (
                    certificates.map((cert) => (
                      <div key={cert.id} className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/50 text-xs flex items-center justify-between">
                        <span className="font-bold text-amber-950 dark:text-amber-200">{cert.title}</span>
                        <span className="font-mono-num font-bold text-amber-800 dark:text-amber-300">{cert.scoreText}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Baccalauréat Countdown & Readiness Meter */}
              <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-extrabold text-sm text-[#0B1F3A] dark:text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#2563EB] dark:text-sky-400" />
                    <span>العد التنازلي للباكالوريا</span>
                  </h3>
                  <span className="font-mono-num text-xs font-extrabold text-[#2563EB] dark:text-sky-300">
                    {studyPlannerMetrics.diffDays} يوم متبقٍ
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 items-center">
                  <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-[#081428] border border-blue-100 dark:border-slate-800">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">مؤشر الجاهزية</div>
                    <div className="text-xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white mt-0.5">
                      {studyPlannerMetrics.readinessPct}%
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                      تاريخ الامتحان الوطني
                    </label>
                    <input
                      type="date"
                      value={bacTargetDate}
                      onChange={(e) => setBacTargetDate(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] text-xs font-mono-num text-[#0B1F3A] dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-[#2563EB] to-emerald-500 transition-all"
                    style={{ width: `${studyPlannerMetrics.readinessPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-5">
              <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-extrabold text-base sm:text-lg text-[#0B1F3A] dark:text-white">نظام الأكاديمية الذكية والتقرير الأسبوعي</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">تحليل نقاط القوة والضعف واقتراح خطة مذاكرة ومراجعة مخصصة بالذكاء الاصطناعي</p>
                  </div>
                  <button
                    onClick={handleGenerateSmartPlan}
                    disabled={loadingPlan}
                    className="px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shadow-xs transition"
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
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 text-xs focus:outline-none focus:border-[#2563EB]"
                />

                {smartPlan ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-blue-50/80 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-sm text-[#0B1F3A] dark:text-blue-100 leading-relaxed">
                      {smartPlan.weeklyReportSummary}
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 space-y-1.5">
                        <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-300">نقاط القوة</div>
                        {(smartPlan.strengths || []).map((s: string, i: number) => (
                          <div key={i} className="text-xs text-emerald-800 dark:text-emerald-200">• {s}</div>
                        ))}
                      </div>
                      <div className="p-4 rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-1.5">
                        <div className="text-xs font-extrabold text-amber-900 dark:text-amber-300">نقاط تحتاج لتقوية</div>
                        {(smartPlan.weaknesses || []).map((w: string, i: number) => (
                          <div key={i} className="text-xs text-amber-800 dark:text-amber-200">• {w}</div>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">جدول المذاكرة الأسبوعي المقترح</div>
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {(smartPlan.days || []).map((d: any, i: number) => (
                          <div key={i} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200/80 dark:border-slate-800 text-xs">
                            <div className="font-bold text-[#0B1F3A] dark:text-white">{d.day} · {d.durationMinutes} دقيقة</div>
                            <div className="text-[#2563EB] dark:text-sky-400 font-semibold mt-0.5">{d.focusTopic}</div>
                            <div className="text-slate-600 dark:text-slate-300 mt-0.5">{d.actionItem}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-5 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-2">
                    <div className="font-bold text-[#0B1F3A] dark:text-white">سجل جلسات المذاكرة الأخيرة ({studySessions.length})</div>
                    {studySessions.slice(0, 5).map((s) => (
                      <div key={s.id} className="flex items-center justify-between py-1.5 border-b border-slate-200/70 dark:border-slate-700/60 last:border-0">
                        <span className="font-medium">{s.subject}</span>
                        <span className="font-mono-num font-bold text-[#0B1F3A] dark:text-slate-200">{s.minutes} دقيقة</span>
                      </div>
                    ))}
                    {studySessions.length === 0 && <p>ابدأ جلسة تركيز أو اضغط على زر التحليل لإنشاء خطتك الذكية.</p>}
                  </div>
                )}
              </div>

              {/* Interactive Weighted Baccalauréat GPA & Distinction Simulator */}
              <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-extrabold text-base text-[#0B1F3A] dark:text-white flex items-center gap-2">
                      <Calculator className="w-4 h-4 text-[#2563EB] dark:text-sky-400" />
                      <span>حاسبة معدل الباكالوريا التفاعلية</span>
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      احتساب المعدل الموزون: 25% المراقبة المستمرة + 25% الجهوي + 50% الوطني
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#0B1F3A] dark:bg-[#081428] border border-slate-800 px-4 py-2 text-left">
                    <div className="text-2xl font-extrabold font-mono-num text-white leading-none">
                      {studyPlannerMetrics.weightedAvg} <span className="text-xs font-normal text-sky-300">/ 20</span>
                    </div>
                    <div className="text-[11px] font-bold text-amber-400 mt-1">
                      الميزة: {studyPlannerMetrics.mention}
                    </div>
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  <label className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200/80 dark:border-slate-800 space-y-1.5 block">
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">
                      المراقبة المستمرة (25%)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      step={0.25}
                      value={gpaCalc.cc}
                      onChange={(e) =>
                        setGpaCalc((prev) => ({ ...prev, cc: Math.min(20, Math.max(0, Number(e.target.value) || 0)) }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] font-mono-num text-sm font-bold text-[#0B1F3A] dark:text-white focus:outline-none focus:border-[#2563EB]"
                    />
                  </label>
                  <label className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200/80 dark:border-slate-800 space-y-1.5 block">
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">
                      الامتحان الجهوي (25%)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      step={0.25}
                      value={gpaCalc.reg}
                      onChange={(e) =>
                        setGpaCalc((prev) => ({ ...prev, reg: Math.min(20, Math.max(0, Number(e.target.value) || 0)) }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] font-mono-num text-sm font-bold text-[#0B1F3A] dark:text-white focus:outline-none focus:border-[#2563EB]"
                    />
                  </label>
                  <label className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-200/80 dark:border-slate-800 space-y-1.5 block">
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">
                      الامتحان الوطني (50%)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      step={0.25}
                      value={gpaCalc.nat}
                      onChange={(e) =>
                        setGpaCalc((prev) => ({ ...prev, nat: Math.min(20, Math.max(0, Number(e.target.value) || 0)) }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1E3A] font-mono-num text-sm font-bold text-[#0B1F3A] dark:text-white focus:outline-none focus:border-[#2563EB]"
                    />
                  </label>
                </div>

                <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/35 border border-blue-200/70 dark:border-blue-800/50 text-xs text-[#0B1F3A] dark:text-blue-100 flex flex-wrap items-center justify-between gap-2">
                  <span>النقطة المطلوبة في الامتحان الوطني لبلوغ ميزة حسن جداً (16/20):</span>
                  <span className="font-mono-num font-extrabold text-[#2563EB] dark:text-sky-300">
                    {studyPlannerMetrics.neededNatFor16 <= 20
                      ? `${Math.max(0, studyPlannerMetrics.neededNatFor16)} / 20`
                      : 'يتجاوز 20/20'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB: LIVE CLASSES & ATTENDANCE */}
        {activeTab === 'live' && (
          <LiveClassesPanel
            user={user}
            canManage={Boolean(canManageContent || user?.isTeacher)}
            courses={courses}
            subjectNames={allSubjectNames}
            openCreateNonce={liveCreateNonce}
            onRequireAuth={onRequireAuth}
            onNotify={(msg) => setStatusMsg(msg)}
            onPointsUpdated={(points, level) => onUserStatsUpdate({ points, level })}
          />
        )}

        {/* TAB: HONOR ROLL, PARENT REPORT & STUDENT TRACKING */}
        {activeTab === 'students' && (
          <StudentTrackingAndHonorPanel
            user={user}
            canManage={Boolean(canManageContent || user?.isTeacher)}
            onNotify={(msg) => setStatusMsg(msg)}
          />
        )}

      </div>

      {/* Isolated Fast Teacher Studios (No root re-render lag while typing) */}
      {canManageContent && (
        <CreateCourseStudioModal
          open={showCreateCoursePanel}
          onClose={() => setShowCreateCoursePanel(false)}
          user={user}
          allSubjectNames={allSubjectNames}
          canSyncFirestore={hasVerifiedFirebaseAuth()}
          onCourseCreated={(createdCourse, openStudioAfter) => {
            try {
              const rawDel = JSON.parse(localStorage.getItem('manara_deleted_course_ids_v1') || '[]');
              if (Array.isArray(rawDel)) {
                localStorage.setItem(
                  'manara_deleted_course_ids_v1',
                  JSON.stringify(rawDel.filter((id: string) => id !== createdCourse.id))
                );
              }
            } catch {
              // ignore
            }
            upsertCourseInState(createdCourse, createdCourse.units?.[0]?.lessons?.[0]);
            setSelectedCourseId(createdCourse.id);
            setSelectedLesson(createdCourse.units?.[0]?.lessons?.[0] || null);
            if (openStudioAfter) {
              setStudioCourseId(createdCourse.id);
            }
          }}
          onNotify={(msg) => setStatusMsg(msg)}
        />
      )}

      {canManageContent && studioCourseId && (
        <CourseCurriculumStudioDrawer
          course={courses.find((c) => c.id === studioCourseId) || null}
          allSubjectNames={allSubjectNames}
          availableExams={exams}
          canSyncFirestore={hasVerifiedFirebaseAuth()}
          initialLessonId={studioTargetLessonId}
          initialUnitId={studioTargetUnitId}
          onClose={() => {
            setStudioCourseId(null);
            setStudioTargetLessonId(null);
            setStudioTargetUnitId(null);
          }}
          onCourseUpdated={(nextCourse, preferredLesson, options) =>
            upsertCourseInState(nextCourse, preferredLesson, options)
          }
          onPreviewCourse={(c) => handleOpenCourse(c)}
          onNotify={(msg) => setStatusMsg(msg)}
        />
      )}

      {/* Student Checkout / Code Activation / Orders Modal */}
      <RedeemCodeModal
        open={redeemModalOpen}
        onClose={() => {
          setRedeemModalOpen(false);
          setRedeemTargetCourse(null);
        }}
        targetCourse={redeemTargetCourse}
        initialTab={redeemInitialTab}
        onUnlocked={(payload) => {
          setUnlockedCourseIds(payload.unlockedCourseIds);
          setUnlockedAllCourses(payload.unlockedAllCourses);
          setStatusMsg(payload.message);
          loadOverview();
        }}
      />

      {/* Owner/Staff Course Payment Center & Codes Studio */}
      {canManageContent && (
        <CourseCodesStudioModal
          open={codesStudioOpen}
          onClose={() => {
            setCodesStudioOpen(false);
            loadOverview();
          }}
          courses={courses}
          initialCourseId={selectedCourse?.isPaid ? selectedCourse.id : undefined}
          onNotify={(msg) => setStatusMsg(msg)}
        />
      )}

      {/* Organized Course Share Modal */}
      {shareCourseTarget && (
        <CourseShareModal
          course={shareCourseTarget}
          coverUrl={resolveMediaUrl(shareCourseTarget.thumbnailUrl) || pickCourseFallbackCover(shareCourseTarget)}
          lessonsCount={getCourseStats(shareCourseTarget).lessonsCount}
          totalMinutes={getCourseStats(shareCourseTarget).totalMinutes}
          onClose={() => setShareCourseTarget(null)}
          onShareToCommunity={onShareToCommunity}
          onNotify={(msg) => setStatusMsg(msg)}
        />
      )}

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
