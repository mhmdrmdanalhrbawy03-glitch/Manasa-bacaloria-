import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Award,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  File,
  FileCheck2,
  FileText,
  Film,
  Flag,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  Headphones,
  Heart,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Link2,
  List,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Share2,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { apiFetch, withSessionQueryToken } from '../lib/api';
import {
  deleteExamFromFirestore,
  deleteFileFromFirestore,
  fetchExamAttemptsFromFirestore,
  fetchExamsFromFirestore,
  fetchFilesFromFirestore,
  hasVerifiedFirebaseAuth,
  readExamsSnapshot,
  readFilesSnapshot,
  readFullExamsSnapshot,
  readFullFilesSnapshot,
  subscribeExamsFromFirestore,
  subscribeFilesFromFirestore,
  syncExamAttemptToFirestore,
  syncExamToFirestore,
  syncFileToFirestore,
  writeExamsSnapshot,
  writeFilesSnapshot,
} from '../lib/firestoreSync';
import {
  prepareCompactStudyImageDataUrl,
  prepareCoverImageDataUrl,
  resolveMediaPlayableUrl,
  uploadMediaSmart,
} from '../lib/mediaStorage';
import { inferExternalMediaMeta, sanitizeHttpUrl, sanitizeMediaSrc } from '../lib/urlSafety';
import sciencesCoverImg from '../assets/images/cover_bac_sciences_1797254821952.jpg';
import svtEconCoverImg from '../assets/images/cover_bac_svt_econ_1797254823906.jpg';
import atelierExamsArchiveImg from '../assets/images/atelier_exams_archive_1798053152081.jpg';
import atelierLibraryHeroImg from '../assets/images/atelier_library_hero_1798053154026.jpg';
import ProtectedVideoPlayer from '../components/ProtectedVideoPlayer';
import { AnimatedProgressRing } from '../components/DynamicBackdrop';
import { BAC2_HARD_EXAMS } from '../data/bac2Exams';
import { BAC_TRACKS, type RolePermissions, type UserProfile } from '../types';

interface FilesExamsSectionProps {
  user: UserProfile | null;
  permissions: RolePermissions | null;
  onRequireAuth: () => void;
  onOpenAiWithContext: (mode: 'exam' | 'central', contextText: string) => void;
  onShareToCommunity: (text: string) => void;
  quickAction?: {
    target: 'files_upload' | 'exam_builder' | 'tab_exams' | 'tab_favorites' | 'tab_files';
    nonce: number;
  } | null;
}

type PortalTab = 'files' | 'exams_list' | 'exam_runner' | 'results_appeals' | 'exam_builder' | 'manual_grading';

const DELETED_EXAMS_KEY = 'manara_deleted_exam_ids_v1';

function readDeletedExamIds(): string[] {
  try {
    const raw = localStorage.getItem(DELETED_EXAMS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function addDeletedExamId(examId: string): string[] {
  const next = Array.from(new Set([...readDeletedExamIds(), String(examId)])).slice(-200);
  try {
    localStorage.setItem(DELETED_EXAMS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

const DELETED_FILES_KEY = 'manara_deleted_file_ids_v1';

function readDeletedFileIds(): string[] {
  try {
    const raw = localStorage.getItem(DELETED_FILES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function addDeletedFileId(fileId: string): string[] {
  const next = Array.from(new Set([...readDeletedFileIds(), String(fileId)])).slice(-200);
  try {
    localStorage.setItem(DELETED_FILES_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

function mergeRecordsByUpdatedAt<T extends { id: string; updatedAt?: string; createdAt?: string }>(
  lists: T[][],
  deletedIds: string[] = []
): T[] {
  const deletedSet = new Set(deletedIds);
  const map = new Map<string, T>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item?.id || deletedSet.has(item.id)) continue;
      const prev = map.get(item.id);
      if (!prev) {
        map.set(item.id, item);
      } else {
        const nextTs = new Date(item.updatedAt || item.createdAt || 0).getTime();
        const prevTs = new Date(prev.updatedAt || prev.createdAt || 0).getTime();
        if (nextTs >= prevTs) {
          map.set(item.id, item);
        }
      }
    }
  }
  return Array.from(map.values()).sort(
    (a, b) =>
      new Date(b.updatedAt || b.createdAt || 0).getTime() -
      new Date(a.updatedAt || a.createdAt || 0).getTime()
  );
}

const isPendingManualAttempt = (a: any) =>
  a?.status === 'pending_grading' ||
  a?.status === 'submitted' ||
  (Array.isArray(a?.breakdown) && a.breakdown.some((b: any) => Boolean(b?.pendingManual)));

const getAttemptStatusMeta = (a: any) => {
  if (isPendingManualAttempt(a)) {
    return {
      label: 'بانتظار التصحيح اليدوي',
      className:
        'bg-amber-50 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/40',
    };
  }
  if (a?.status === 'appealed') {
    return {
      label: 'تظلم قيد المراجعة',
      className:
        'bg-sky-50 dark:bg-sky-950/70 text-sky-800 dark:text-[#5EEAD4] border-sky-300 dark:border-sky-500/40',
    };
  }
  return {
    label: 'مصحح ومعتمد',
    className:
      'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40',
  };
};

export default function FilesExamsSection({
  user,
  permissions,
  onRequireAuth,
  onOpenAiWithContext,
  onShareToCommunity,
  quickAction,
}: FilesExamsSectionProps) {
  const [activeTab, setActiveTab] = useState<PortalTab>('files');
  const uploadFormRef = React.useRef<HTMLFormElement | null>(null);

  // ==================== FILES STATE ====================
  const [files, setFiles] = useState<any[]>([]);
  const [folders, setFolders] = useState<any[]>([]);
  const [filesSearch, setFilesSearch] = useState('');
  const [fileCategory, setFileCategory] = useState('الكل');
  const [fileStage, setFileStage] = useState('الكل');
  const [fileBacTrack, setFileBacTrack] = useState('الكل');
  const [selectedFolderId, setSelectedFolderId] = useState('all');
  const [onlyFavFiles, setOnlyFavFiles] = useState(false);
  const [filesPage, setFilesPage] = useState(1);
  const [filesTotal, setFilesTotal] = useState(0);
  const [recentFileIds, setRecentFileIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('manara_recent_files') || '[]');
    } catch {
      return [];
    }
  });
  const [previewFile, setPreviewFile] = useState<any>(null);
  const [resolvedPreviewUrl, setResolvedPreviewUrl] = useState('');
  const [resolvedUrlsMap, setResolvedUrlsMap] = useState<Record<string, string>>({});
  const [aiFileSummary, setAiFileSummary] = useState('');
  const [loadingFileSummary, setLoadingFileSummary] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [uploadMode, setUploadMode] = useState<'images' | 'file' | 'url'>('images');
  const [lightboxImageUrl, setLightboxImageUrl] = useState('');
  const [uploadForm, setUploadForm] = useState({
    title: '',
    category: 'صور ورسوم',
    stage: 'الثانية باكالوريا',
    bacTrack: user?.bacTrack || 'جميع المسالك',
    visibility: 'public',
    textContent: '',
    externalUrl: '',
    thumbnailUrl: '',
  });
  const [selectedUploadFiles, setSelectedUploadFiles] = useState<File[]>([]);
  const [selectedImagePreviews, setSelectedImagePreviews] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [filesViewMode, setFilesViewMode] = useState<'grid' | 'list'>('grid');
  const [filesSort, setFilesSort] = useState<'newest' | 'popular' | 'name'>('newest');
  const [confirmDeleteFileId, setConfirmDeleteFileId] = useState<string | null>(null);
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);
  const [copiedFileId, setCopiedFileId] = useState<string | null>(null);
  const [examCompletionFilter, setExamCompletionFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [editingFileId, setEditingFileId] = useState<string | null>(null);
  const [editingFileTitle, setEditingFileTitle] = useState('');
  const [aiFileStyle, setAiFileStyle] = useState<'summary' | 'flashcards'>('summary');

  // ==================== EXAMS STATE ====================
  const initialExamsSnapshot = useMemo(() => readExamsSnapshot(), []);
  const [exams, setExams] = useState<any[]>(() => {
    const deletedSet = new Set(readDeletedExamIds());
    return (initialExamsSnapshot.exams || []).filter((e: any) => !deletedSet.has(e.id));
  });
  const [questionBank, setQuestionBank] = useState<any[]>([]);
  const [attempts, setAttempts] = useState<any[]>(() => initialExamsSnapshot.attempts || []);
  const [appeals, setAppeals] = useState<any[]>([]);
  const [examSearchQuery, setExamSearchQuery] = useState('');
  const [examSubjectFilter, setExamSubjectFilter] = useState('الكل');

  // Active Exam Runner
  const [runningExam, setRunningExam] = useState<any>(null);
  const [examModelLabel, setExamModelLabel] = useState<'نموذج أ' | 'نموذج ب' | 'نموذج ج'>('نموذج أ');
  const [flatQuestions, setFlatQuestions] = useState<any[]>([]);
  const [currentQIdx, setCurrentQIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [answerImages, setAnswerImages] = useState<Record<string, string>>({});
  const answersRef = React.useRef<Record<string, string>>({});
  answersRef.current = answers;
  const answerImagesRef = React.useRef<Record<string, string>>({});
  answerImagesRef.current = answerImages;
  const [flaggedIds, setFlaggedIds] = useState<string[]>([]);
  const [examSecondsLeft, setExamSecondsLeft] = useState(0);
  const [lastSubmittedAttempt, setLastSubmittedAttempt] = useState<any>(null);
  const [answerSavedAt, setAnswerSavedAt] = useState(0);
  const [qMapFilter, setQMapFilter] = useState<'all' | 'unanswered' | 'flagged'>('all');
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'wrong' | 'correct'>('all');

  // Appeal & Manual Grading State
  const [appealTargetId, setAppealTargetId] = useState('');
  const [appealReason, setAppealReason] = useState('');
  const [regradeInputs, setRegradeInputs] = useState<Record<string, { newScore: string; note: string }>>({});
  const [gradingFilter, setGradingFilter] = useState<'pending' | 'graded'>('pending');
  const [selectedGradingAttemptId, setSelectedGradingAttemptId] = useState<string>('');
  const [gradingInputs, setGradingInputs] = useState<Record<string, { score: string; feedback: string }>>({});
  const [gradingGeneralNote, setGradingGeneralNote] = useState('');
  const [savingGrade, setSavingGrade] = useState(false);

  // Exam Builder + Editing + AI Question Generator
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [savingExam, setSavingExam] = useState(false);
  const [confirmDeleteExamId, setConfirmDeleteExamId] = useState<string | null>(null);
  const [builderForm, setBuilderForm] = useState({
    title: '',
    subject: 'اللغة العربية',
    stage: 'الثانية باكالوريا',
    category: 'امتحان تدريبي',
    durationMinutes: 25,
    randomizeQuestions: true,
    randomizeChoices: true,
    showCorrectAnswers: true,
  });
  const [builderQuestions, setBuilderQuestions] = useState<any[]>([]);
  const [manualQ, setManualQ] = useState<{
    prompt: string;
    type: 'mcq' | 'tf' | 'fill' | 'essay';
    questionImageUrl: string;
    choices: string[];
    choiceImages: Record<string, string>;
    correctChoiceIndex: number;
    correctAnswer: string;
    modelAnswerImageUrl: string;
    points: number;
  }>({
    prompt: '',
    type: 'mcq',
    questionImageUrl: '',
    choices: ['الخيار الأول', 'الخيار الثاني', 'الخيار الثالث', 'الخيار الرابع'],
    choiceImages: {},
    correctChoiceIndex: 0,
    correctAnswer: '',
    modelAnswerImageUrl: '',
    points: 2,
  });
  const [aiGenTopic, setAiGenTopic] = useState('');
  const [aiGenLoading, setAiGenLoading] = useState(false);

  const [statusMsg, setStatusMsg] = useState('');

  const isActiveUser = Boolean(user && !user.isSuspended);
  const isStaff = Boolean(isActiveUser && user!.tier >= 1 && user!.tier <= 10);
  const canManageFiles = Boolean(
    isActiveUser && (user!.tier === 1 || permissions?.canEditFiles || (user!.tier >= 2 && user!.tier <= 9))
  );
  const canManageExamsOrAppeals = Boolean(
    isActiveUser &&
      (user!.tier === 1 ||
        permissions?.canManageExams ||
        permissions?.canGradeAppeals ||
        (user!.tier >= 2 && user!.tier <= 9))
  );

  const pendingGradingAttempts = useMemo(
    () => attempts.filter(isPendingManualAttempt),
    [attempts]
  );

  const loadFiles = async () => {
    const deletedIds = readDeletedFileIds();
    const deletedSet = new Set(deletedIds);
    const quickSnap = readFilesSnapshot();
    if (files.length === 0 && quickSnap.files.length > 0) {
      setFiles(quickSnap.files.filter((f: any) => !deletedSet.has(f.id)));
      if (quickSnap.folders.length > 0) setFolders(quickSnap.folders);
    }

    const params = new URLSearchParams({
      q: filesSearch,
      category: fileCategory,
      stage: fileStage,
      bacTrack: fileBacTrack,
      folderId: selectedFolderId,
      favorites: String(onlyFavFiles),
      sort: filesSort,
      page: String(filesPage),
      pageSize: '24',
    });

    const canStaffFiles = Boolean(canManageFiles || isStaff);
    const [fullSnap, serverRes, cloudFiles] = await Promise.all([
      readFullFilesSnapshot().catch(() => quickSnap),
      apiFetch(`/api/files?${params.toString()}`).catch(() => null),
      fetchFilesFromFirestore(canStaffFiles).catch(() => []),
    ]);

    const serverFiles: any[] = Array.isArray(serverRes?.files) ? serverRes.files : [];
    const serverFolders: any[] = Array.isArray(serverRes?.folders) ? serverRes.folders : [];
    const isUnfiltered =
      !filesSearch.trim() &&
      fileCategory === 'الكل' &&
      fileStage === 'الكل' &&
      fileBacTrack === 'الكل' &&
      selectedFolderId === 'all' &&
      !onlyFavFiles;

    let displayFiles: any[];
    if (isUnfiltered) {
      displayFiles = mergeRecordsByUpdatedAt([serverFiles, fullSnap.files || [], cloudFiles], deletedIds);
      writeFilesSnapshot(displayFiles, serverFolders.length ? serverFolders : fullSnap.folders || []);
    } else if (serverFiles.length > 0) {
      displayFiles = serverFiles.filter((f: any) => !deletedSet.has(f.id));
    } else {
      const combined = mergeRecordsByUpdatedAt([fullSnap.files || [], cloudFiles], deletedIds);
      const q = filesSearch.trim().toLowerCase();
      displayFiles = combined.filter((f: any) => {
        if (!canStaffFiles && f.visibility === 'private' && f.ownerUid !== user?.uid) return false;
        if (fileCategory !== 'الكل' && f.category !== fileCategory) return false;
        if (fileStage !== 'الكل' && f.stage !== fileStage) return false;
        if (fileBacTrack !== 'الكل' && (f.bacTrack || 'جميع المسالك') !== fileBacTrack) return false;
        if (selectedFolderId !== 'all' && f.folderId !== selectedFolderId) return false;
        if (onlyFavFiles && !(f.favoritedBy || []).includes(user?.uid)) return false;
        if (q) {
          const hay = `${f.title} ${f.category} ${f.stage} ${f.bacTrack || ''} ${f.textPreview || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    const sortedDisplay = [...displayFiles];
    if (filesSort === 'popular') {
      sortedDisplay.sort((a, b) => (Number(b.downloadsCount) || 0) - (Number(a.downloadsCount) || 0));
    } else if (filesSort === 'name') {
      sortedDisplay.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'ar'));
    } else {
      sortedDisplay.sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
    }

    setFiles(sortedDisplay);
    if (serverFolders.length > 0) setFolders(serverFolders);
    else if ((fullSnap.folders || []).length > 0) setFolders(fullSnap.folders);
    setFilesTotal(Math.max(Number(serverRes?.total || 0), sortedDisplay.length));

    if (canStaffFiles && isUnfiltered && serverRes) {
      const serverIds = new Set(serverFiles.map((f: any) => f.id));
      const missingOnServer = displayFiles.filter((f: any) => f?.id && !serverIds.has(f.id));
      if (missingOnServer.length > 0) {
        apiFetch('/api/platform/admin/bootstrap-sync', {
          method: 'POST',
          body: JSON.stringify({
            files: missingOnServer,
            folders: serverFolders.length ? serverFolders : fullSnap.folders || [],
          }),
        }).catch(() => {});
      }
      if (hasVerifiedFirebaseAuth()) {
        const fsIds = new Set(cloudFiles.map((f) => f.id));
        for (const sf of serverFiles.filter((f: any) => f?.id && !fsIds.has(f.id)).slice(0, 15)) {
          syncFileToFirestore(sf).catch(() => {});
        }
      }
    }
  };

  const loadExams = async () => {
    const deletedIds = readDeletedExamIds();
    const fullSnap = await readFullExamsSnapshot().catch(() => ({ exams: [], attempts: [] }));
    const [serverRes, cloudExams, cloudAttempts] = await Promise.all([
      apiFetch('/api/platform/exams').catch(() => null),
      fetchExamsFromFirestore(canManageExamsOrAppeals).catch(() => []),
      hasVerifiedFirebaseAuth()
        ? fetchExamAttemptsFromFirestore(canManageExamsOrAppeals).catch(() => [])
        : Promise.resolve([]),
    ]);

    const serverExams = Array.isArray(serverRes?.exams) ? serverRes.exams : [];
    const serverAttempts = Array.isArray(serverRes?.attempts) ? serverRes.attempts : [];

    const mergedExams = mergeRecordsByUpdatedAt(
      [BAC2_HARD_EXAMS, serverExams, fullSnap.exams || [], cloudExams],
      deletedIds
    );
    const scopedCloudAttempts = cloudAttempts.filter(
      (a: any) => !user?.uid ? false : a.userId === user.uid || isStaff || canManageExamsOrAppeals
    );
    const scopedSnapAttempts = (fullSnap.attempts || []).filter(
      (a: any) => !user?.uid ? false : a.userId === user.uid || isStaff || canManageExamsOrAppeals
    );
    const mergedAttempts = mergeRecordsByUpdatedAt([
      serverAttempts,
      scopedSnapAttempts,
      scopedCloudAttempts,
    ]);

    setExams(mergedExams);
    setAttempts(mergedAttempts);
    if (serverRes) {
      setQuestionBank(serverRes.questionBank || []);
      setAppeals(serverRes.appeals || []);
    }
    writeExamsSnapshot(mergedExams, mergedAttempts);

    if (
      canManageExamsOrAppeals &&
      serverRes &&
      (mergedExams.length > serverExams.length || mergedAttempts.length > serverAttempts.length)
    ) {
      apiFetch('/api/platform/admin/bootstrap-sync', {
        method: 'POST',
        body: JSON.stringify({ exams: mergedExams, examAttempts: mergedAttempts }),
      }).catch(() => {});
    }
  };

  useEffect(() => {
    loadFiles();
  }, [filesSearch, fileCategory, fileStage, fileBacTrack, selectedFolderId, onlyFavFiles, filesSort, filesPage, user?.uid, canManageFiles]);

  useEffect(() => {
    void loadExams();
  }, [user?.uid, canManageExamsOrAppeals]);

  // Real-time cloud sync for Files & Exams across Owner, supervisors, and students
  useEffect(() => {
    const canStaffFiles = Boolean(canManageFiles || isStaff);
    const unsubFiles = subscribeFilesFromFirestore(canStaffFiles, (cloudFiles) => {
      const deletedIds = readDeletedFileIds();
      setFiles((prev) => {
        const merged = mergeRecordsByUpdatedAt([prev, cloudFiles], deletedIds);
        writeFilesSnapshot(merged, folders);
        setFilesTotal((t) => Math.max(t, merged.length));
        return merged;
      });
    });
    const unsubExams = subscribeExamsFromFirestore(canManageExamsOrAppeals, (cloudExams) => {
      const deletedIds = readDeletedExamIds();
      setExams((prev) => {
        const merged = mergeRecordsByUpdatedAt([prev, cloudExams], deletedIds);
        writeExamsSnapshot(merged, attempts);
        return merged;
      });
    });
    return () => {
      unsubFiles();
      unsubExams();
    };
  }, [user?.uid, canManageFiles, isStaff, canManageExamsOrAppeals]);

  useEffect(() => {
    if (!quickAction) return;
    if (quickAction.target === 'exam_builder') {
      setActiveTab('exam_builder');
    } else if (quickAction.target === 'tab_exams') {
      setActiveTab('exams_list');
    } else if (quickAction.target === 'tab_favorites') {
      setActiveTab('files');
      setOnlyFavFiles(true);
    } else if (quickAction.target === 'tab_files') {
      setActiveTab('files');
      setOnlyFavFiles(false);
    } else if (quickAction.target === 'files_upload') {
      setActiveTab('files');
      setOnlyFavFiles(false);
      setTimeout(() => {
        uploadFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
    }
  }, [quickAction?.nonce]);

  // Countdown timer for active exam
  useEffect(() => {
    if (activeTab !== 'exam_runner' || !runningExam || examSecondsLeft <= 0) return;
    const id = setInterval(() => {
      setExamSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(id);
          submitExam();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [activeTab, runningExam?.id, examSecondsLeft > 0]);

  // Auto-save exam answers, images, flags, question index & timer in localStorage
  useEffect(() => {
    if (runningExam) {
      try {
        localStorage.setItem(
          `manara_exam_draft_${runningExam.id}`,
          JSON.stringify({ answers, answerImages, flaggedIds, currentQIdx, secondsLeft: examSecondsLeft, modelLabel: examModelLabel })
        );
      } catch {
        try {
          localStorage.setItem(
            `manara_exam_draft_${runningExam.id}`,
            JSON.stringify({ answers, answerImages: {}, flaggedIds, currentQIdx, secondsLeft: examSecondsLeft, modelLabel: examModelLabel })
          );
        } catch {
          // ignore
        }
      }
    }
  }, [answers, answerImages, flaggedIds, currentQIdx, runningExam?.id]);

  // Persist remaining exam timer periodically (every 5 seconds)
  useEffect(() => {
    if (activeTab !== 'exam_runner' || !runningExam || examSecondsLeft <= 0 || examSecondsLeft % 5 !== 0) return;
    try {
      localStorage.setItem(
        `manara_exam_draft_${runningExam.id}`,
        JSON.stringify({ answers: answersRef.current, answerImages: answerImagesRef.current, flaggedIds, currentQIdx, secondsLeft: examSecondsLeft, modelLabel: examModelLabel })
      );
    } catch {
      // ignore
    }
  }, [examSecondsLeft]);

  // RTL Keyboard shortcuts inside active exam runner (ArrowLeft=next, ArrowRight=prev, F=flag)
  useEffect(() => {
    if (activeTab !== 'exam_runner' || !runningExam || flatQuestions.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement | null)?.isContentEditable) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentQIdx((i) => Math.min(flatQuestions.length - 1, i + 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentQIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'f' || e.key === 'F') {
        const qid = flatQuestions[currentQIdx]?.id;
        if (!qid) return;
        e.preventDefault();
        setFlaggedIds((f) => (f.includes(qid) ? f.filter((x) => x !== qid) : [...f, qid]));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, runningExam?.id, flatQuestions, currentQIdx]);

  useEffect(() => {
    let active = true;
    const resolveLocalDownloads = async () => {
      const next: Record<string, string> = {};
      for (const f of files) {
        if (typeof f.downloadUrl === 'string' && f.downloadUrl.startsWith('idb://')) {
          const url = await resolveMediaPlayableUrl(f.downloadUrl).catch(() => '');
          if (url) next[f.id] = url;
        }
      }
      if (active && Object.keys(next).length > 0) {
        setResolvedUrlsMap((prev) => ({ ...prev, ...next }));
      }
    };
    resolveLocalDownloads();
    return () => {
      active = false;
    };
  }, [files]);

  const pickUploadFiles = (fileList: FileList | File[] | null) => {
    const arr = fileList ? Array.from(fileList) : [];
    setSelectedUploadFiles(arr);
    selectedImagePreviews.forEach((u) => URL.revokeObjectURL(u));
    const previews = arr
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, 12)
      .map((f) => URL.createObjectURL(f));
    setSelectedImagePreviews(previews);
    const first = arr[0];
    if (!first) return;
    const autoCategory = first.type.startsWith('video/')
      ? 'فيديوهات تعليمية'
      : first.type.startsWith('audio/')
      ? 'صوتيات'
      : first.type.startsWith('image/')
      ? 'صور ورسوم'
      : uploadForm.category;
    const baseName = first.name.replace(/\.[^.]+$/, '');
    setUploadForm((prev) => ({
      ...prev,
      title: arr.length === 1 && !prev.title.trim() ? baseName : prev.title,
      category: autoCategory,
    }));
  };

  const handleUploadFileThumb = async (file: File) => {
    try {
      const dataUrl = await prepareCoverImageDataUrl(file);
      setUploadForm((prev) => ({ ...prev, thumbnailUrl: dataUrl }));
      setStatusMsg('تم تجهيز صورة الغلاف وحفظها بنجاح.');
    } catch (err: any) {
      setStatusMsg(err?.message || 'تعذر قراءة صورة الغلاف.');
    }
  };

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireAuth();

    if (uploadForm.thumbnailUrl.trim() && !sanitizeMediaSrc(uploadForm.thumbnailUrl)) {
      setStatusMsg('رابط صورة الغلاف غير صالح؛ استخدم رابط https:// موثوق أو ارفع صورة.');
      return;
    }

    if (uploadMode === 'url') {
      const safeUrl = sanitizeHttpUrl(uploadForm.externalUrl, false);
      if (!safeUrl) {
        setStatusMsg('يرجى إدخال رابط مباشر صالح يبدأ بـ https:// أو http://.');
        return;
      }
      const inferred = inferExternalMediaMeta(safeUrl);
      const resolvedTitle = uploadForm.title.trim() || 'مورد تعليمي مباشر';
      setUploading(true);
      try {
        const canCloud = hasVerifiedFirebaseAuth();
        let savedFile: any = null;
        try {
          const uploadRes: any = await apiFetch('/api/files/upload', {
            method: 'POST',
            body: JSON.stringify({
              title: resolvedTitle,
              fileName: resolvedTitle,
              sourceType: 'url',
              externalUrl: safeUrl,
              thumbnailUrl: uploadForm.thumbnailUrl.trim(),
              mimeType: inferred.mimeType,
              category: uploadForm.category || inferred.category,
              stage: uploadForm.stage,
              bacTrack: uploadForm.bacTrack,
              folderId: selectedFolderId === 'all' ? 'folder_root' : selectedFolderId,
              visibility: uploadForm.visibility,
              textContent: uploadForm.textContent,
            }),
          });
          savedFile = uploadRes?.file || null;
        } catch (err: any) {
          if (!canCloud) throw err;
          savedFile = {
            id: `file_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            title: resolvedTitle,
            fileName: resolvedTitle,
            sourceType: 'url',
            downloadUrl: safeUrl,
            thumbnailUrl: uploadForm.thumbnailUrl.trim(),
            mimeType: inferred.mimeType,
            category: uploadForm.category || inferred.category,
            stage: uploadForm.stage,
            bacTrack: uploadForm.bacTrack,
            folderId: selectedFolderId === 'all' ? 'folder_root' : selectedFolderId,
            visibility: uploadForm.visibility,
            sizeBytes: 0,
            ownerUid: user.uid,
            ownerName: user.displayName,
            textPreview: uploadForm.textContent.slice(0, 600),
            favoritedBy: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
        }
        if (savedFile) {
          const nextFiles = mergeRecordsByUpdatedAt([[savedFile], files], readDeletedFileIds());
          setFiles(nextFiles);
          writeFilesSnapshot(nextFiles, folders);
          if (canCloud) {
            await syncFileToFirestore(savedFile);
          }
        }
        setUploadForm({
          title: '',
          category: 'ملفات تعليمية',
          stage: 'الثانية باكالوريا',
          bacTrack: user?.bacTrack || 'جميع المسالك',
          visibility: 'public',
          textContent: '',
          externalUrl: '',
          thumbnailUrl: '',
        });
        setStatusMsg('تمت إضافة الرابط المباشر بنجاح.');
        loadFiles();
      } catch (err: any) {
        setStatusMsg(err.message || 'تعذر حفظ الرابط المباشر.');
      } finally {
        setUploading(false);
      }
      return;
    }

    if (selectedUploadFiles.length === 0) {
      setStatusMsg('يرجى اختيار ملف واحد على الأقل أو التبديل إلى إضافة رابط مباشر.');
      return;
    }
    setUploading(true);
    try {
      const canCloud = hasVerifiedFirebaseAuth();
      let uploadedCount = 0;
      const newlyUploaded: any[] = [];
      for (const file of selectedUploadFiles) {
        const autoCat = file.type.startsWith('video/')
          ? 'فيديوهات تعليمية'
          : file.type.startsWith('audio/')
          ? 'صوتيات'
          : file.type.startsWith('image/')
          ? 'صور ورسوم'
          : uploadForm.category;
        const resolvedTitle =
          selectedUploadFiles.length === 1 && uploadForm.title.trim()
            ? uploadForm.title.trim()
            : file.name.replace(/\.[^.]+$/, '') || file.name;

        const uploadedRes: any = await uploadMediaSmart({
          file,
          title: resolvedTitle,
          category: autoCat,
          stage: uploadForm.stage,
          bacTrack: uploadForm.bacTrack,
          thumbnailUrl: uploadForm.thumbnailUrl.trim(),
          folderId: selectedFolderId === 'all' ? 'folder_root' : selectedFolderId,
          visibility: uploadForm.visibility,
          textContent: uploadForm.textContent,
        });
        if (uploadedRes?.file) {
          const enriched = {
            ...uploadedRes.file,
            ownerUid: uploadedRes.file.ownerUid || user.uid,
            ownerName: uploadedRes.file.ownerName || user.displayName,
            visibility: uploadedRes.file.visibility || uploadForm.visibility || 'public',
          };
          newlyUploaded.push(enriched);
          if (canCloud) {
            await syncFileToFirestore(enriched);
          }
        }
        uploadedCount += 1;
      }
      if (newlyUploaded.length > 0) {
        const nextFiles = mergeRecordsByUpdatedAt([newlyUploaded, files], readDeletedFileIds());
        setFiles(nextFiles);
        writeFilesSnapshot(nextFiles, folders);
      }
      setUploadForm({
        title: '',
        category: 'ملفات تعليمية',
        stage: 'الثانية باكالوريا',
        bacTrack: user?.bacTrack || 'جميع المسالك',
        visibility: 'public',
        textContent: '',
        externalUrl: '',
        thumbnailUrl: '',
      });
      selectedImagePreviews.forEach((u) => URL.revokeObjectURL(u));
      setSelectedImagePreviews([]);
      setSelectedUploadFiles([]);
      setStatusMsg(
        uploadedCount === 1
          ? 'تم رفع الملف وحفظه في المكتبة المركزية بنجاح.'
          : `تم رفع وحفظ ${uploadedCount} ملفات بنجاح في المكتبة المركزية.`
      );
      loadFiles();
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر رفع الملفات.');
    } finally {
      setUploading(false);
    }
  };

  const openFilePreview = async (f: any) => {
    setPreviewFile(f);
    setAiFileSummary('');
    if (f.inlineDataUrl && sanitizeMediaSrc(f.inlineDataUrl)) {
      setResolvedPreviewUrl(f.inlineDataUrl);
    } else if (typeof f.downloadUrl === 'string' && f.downloadUrl.startsWith('idb://')) {
      const url = await resolveMediaPlayableUrl(f.downloadUrl).catch(() => '');
      setResolvedPreviewUrl(url || f.inlineDataUrl || '');
    } else if (typeof f.downloadUrl === 'string' && f.downloadUrl.startsWith('/api/')) {
      setResolvedPreviewUrl(withSessionQueryToken(f.downloadUrl));
    } else {
      setResolvedPreviewUrl(sanitizeHttpUrl(f.downloadUrl, true) || '');
    }
    const nextRecent = [f.id, ...recentFileIds.filter((id) => id !== f.id)].slice(0, 10);
    setRecentFileIds(nextRecent);
    localStorage.setItem('manara_recent_files', JSON.stringify(nextRecent));
  };

  const startExam = (exam: any, model: 'نموذج أ' | 'نموذج ب' | 'نموذج ج' = 'نموذج أ', fresh = false) => {
    if (!user) return onRequireAuth();
    setExamModelLabel(model);
    setQMapFilter('all');
    setConfirmSubmitOpen(false);
    setReviewFilter('all');
    if (fresh) {
      try {
        localStorage.removeItem(`manara_exam_draft_${exam.id}`);
      } catch {
        // ignore
      }
    }
    let qs: any[] = [];
    for (const sec of exam.sections || []) {
      for (const q of sec.questions || []) {
        const choiceImageMap: Record<string, string> = {};
        if (Array.isArray(q.choices) && q.choiceImages && typeof q.choiceImages === 'object') {
          q.choices.forEach((choiceText: string, idx: number) => {
            const img = q.choiceImages[String(idx)] || q.choiceImages[choiceText];
            if (img) choiceImageMap[choiceText] = img;
          });
        }
        const cloned = { ...q, sectionTitle: sec.title, _choiceImageMap: choiceImageMap };
        if (exam.randomizeChoices && Array.isArray(cloned.choices)) {
          cloned.choices = [...cloned.choices].sort(() => Math.random() - 0.5);
        }
        qs.push(cloned);
      }
    }
    if (exam.randomizeQuestions || model !== 'نموذج أ') {
      qs = [...qs].sort(() => Math.random() - 0.5);
    }
    setRunningExam(exam);
    setFlatQuestions(qs);
    let restoredIdx = 0;
    let restoredFlags: string[] = [];
    let restoredSeconds = (exam.durationMinutes || 15) * 60;
    if (!fresh) {
      try {
        const saved = JSON.parse(localStorage.getItem(`manara_exam_draft_${exam.id}`) || '{}');
        if (saved && typeof saved === 'object' && ('answers' in saved || 'answerImages' in saved)) {
          setAnswers(saved.answers || {});
          setAnswerImages(saved.answerImages || {});
          if (Array.isArray(saved.flaggedIds)) restoredFlags = saved.flaggedIds.map(String);
          if (typeof saved.currentQIdx === 'number' && saved.currentQIdx >= 0 && saved.currentQIdx < qs.length) {
            restoredIdx = saved.currentQIdx;
          }
          if (typeof saved.secondsLeft === 'number' && saved.secondsLeft > 15 && saved.secondsLeft <= restoredSeconds) {
            restoredSeconds = Math.trunc(saved.secondsLeft);
          }
        } else {
          setAnswers(saved || {});
          setAnswerImages({});
        }
      } catch {
        setAnswers({});
        setAnswerImages({});
      }
    } else {
      setAnswers({});
      setAnswerImages({});
    }
    setCurrentQIdx(restoredIdx);
    setFlaggedIds(restoredFlags);
    setExamSecondsLeft(restoredSeconds);
    setLastSubmittedAttempt(null);
    setActiveTab('exam_runner');
  };

  const submitExam = async () => {
    if (!runningExam) return;
    let nextAttempt: any = null;
    try {
      const res = await apiFetch(`/api/platform/exams/${runningExam.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          answers: answersRef.current,
          answerImages: answerImagesRef.current,
        }),
      });
      nextAttempt = res.attempt;
    } catch (err: any) {
      const msg = String(err?.message || '');
      const isMissingOnContainer = msg.includes('غير موجود') || msg.includes('404');
      if (!isMissingOnContainer) {
        setStatusMsg(err.message || 'تعذر تسليم الامتحان.');
        return;
      }
      // Safe fallback when published container hasn't synced bundled exam yet
      let autoScore = 0;
      let maxScore = 0;
      let hasEssay = false;
      const breakdown: any[] = [];
      for (const sec of runningExam.sections || []) {
        for (const q of sec.questions || []) {
          const qPts = Number(q.points) || 2;
          maxScore += qPts;
          const userAns = String(answersRef.current[q.id] || '').trim();
          const userImageAns = answerImagesRef.current[q.id] || '';
          if (q.type === 'essay') {
            hasEssay = true;
            breakdown.push({
              questionId: q.id,
              prompt: q.prompt,
              questionImageUrl: q.questionImageUrl || '',
              type: q.type,
              userAns,
              userImageAns,
              correctAnswer: q.correctAnswer || '',
              modelAnswerImageUrl: q.modelAnswerImageUrl || '',
              ...(q.syllabusUnit ? { syllabusUnit: q.syllabusUnit } : {}),
              ...(q.explanation ? { explanation: q.explanation } : {}),
              earned: 0,
              max: qPts,
              pendingManual: true,
              teacherFeedback: '',
            });
          } else {
            const isCorrect = userAns.toLowerCase() === String(q.correctAnswer || '').trim().toLowerCase();
            const earned = isCorrect ? qPts : 0;
            autoScore += earned;
            breakdown.push({
              questionId: q.id,
              prompt: q.prompt,
              questionImageUrl: q.questionImageUrl || '',
              type: q.type,
              userAns,
              userImageAns,
              correctAnswer: runningExam.showCorrectAnswers !== false ? q.correctAnswer : 'مخفي',
              modelAnswerImageUrl: runningExam.showCorrectAnswers !== false ? q.modelAnswerImageUrl || '' : '',
              ...(q.syllabusUnit ? { syllabusUnit: q.syllabusUnit } : {}),
              ...(runningExam.showCorrectAnswers !== false && q.explanation ? { explanation: q.explanation } : {}),
              earned,
              max: qPts,
              isCorrect,
            });
          }
        }
      }
      const nowIso = new Date().toISOString();
      nextAttempt = {
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        examId: runningExam.id,
        examTitle: runningExam.title,
        subject: runningExam.subject || 'عام',
        userId: user?.uid || 'student',
        studentUid: user?.uid || 'student',
        studentName: user?.displayName || 'طالب',
        answers: answersRef.current,
        answerImages: answerImagesRef.current,
        flaggedQuestions: flaggedIds,
        breakdown,
        status: hasEssay ? 'pending_grading' : 'graded',
        score: autoScore,
        maxScore,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    localStorage.removeItem(`manara_exam_draft_${runningExam.id}`);
    setLastSubmittedAttempt(nextAttempt);
    if (nextAttempt) {
      const mergedAttempts = mergeRecordsByUpdatedAt([[nextAttempt], attempts]);
      setAttempts(mergedAttempts);
      writeExamsSnapshot(exams, mergedAttempts);
      if (hasVerifiedFirebaseAuth()) {
        await syncExamAttemptToFirestore(nextAttempt).catch(() => {});
      }
    }
    setRunningExam(null);
    setActiveTab('results_appeals');
    void loadExams();
  };

  const usedBytes = user?.storageUsedBytes || 0;
  const usedMb = (usedBytes / (1024 * 1024)).toFixed(2);

  const resetManualQuestionForm = (keepType?: 'mcq' | 'tf' | 'fill' | 'essay') => {
    setEditingQuestionId(null);
    setManualQ({
      prompt: '',
      type: keepType || 'mcq',
      questionImageUrl: '',
      choices: ['الخيار الأول', 'الخيار الثاني', 'الخيار الثالث', 'الخيار الرابع'],
      choiceImages: {},
      correctChoiceIndex: 0,
      correctAnswer: '',
      modelAnswerImageUrl: '',
      points: 2,
    });
  };

  const handleSaveManualQuestion = () => {
    const prompt = manualQ.prompt.trim();
    if (!prompt && !manualQ.questionImageUrl) {
      setStatusMsg('يرجى كتابة نص السؤال أو إرفاق صورة للسؤال.');
      return;
    }

    let choices: string[] = [];
    const choiceImages: Record<string, string> = {};
    let resolvedCorrect = manualQ.correctAnswer.trim();

    if (manualQ.type === 'mcq') {
      const normalizedRows = manualQ.choices.map((text, idx) => {
        const img = manualQ.choiceImages[String(idx)] || '';
        const clean = text.trim() || (img ? `الخيار ${idx + 1}` : '');
        return { clean, img, isCorrectIdx: idx === manualQ.correctChoiceIndex };
      }).filter((row) => row.clean.length > 0);

      if (normalizedRows.length < 2) {
        setStatusMsg('يرجى إدخال خيارين على الأقل (نص أو صورة) لسؤال الاختيار من متعدد.');
        return;
      }

      choices = normalizedRows.map((row, idx) => {
        if (row.img) {
          choiceImages[String(idx)] = row.img;
        }
        return row.clean;
      });
      const chosenRow = normalizedRows.find((r) => r.isCorrectIdx) || normalizedRows[0];
      resolvedCorrect = chosenRow.clean;
    } else if (manualQ.type === 'tf') {
      choices = ['صواب', 'خطأ'];
      resolvedCorrect = resolvedCorrect === 'خطأ' ? 'خطأ' : 'صواب';
    }

    const qObj = {
      id: editingQuestionId || `mq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      prompt: prompt || 'تأمل الصورة وأجب عن المطلوب',
      type: manualQ.type,
      questionImageUrl: manualQ.questionImageUrl.trim(),
      choices,
      choiceImages: Object.keys(choiceImages).length > 0 ? choiceImages : undefined,
      correctAnswer: resolvedCorrect,
      modelAnswerImageUrl: manualQ.modelAnswerImageUrl.trim(),
      points: Math.max(1, Number(manualQ.points) || 2),
      subject: builderForm.subject || 'عام',
      difficulty: 'متوسط',
    };

    if (editingQuestionId) {
      setBuilderQuestions((prev) => prev.map((q) => (q.id === editingQuestionId ? qObj : q)));
      setStatusMsg('تم تحديث بيانات السؤال بنجاح.');
    } else {
      setBuilderQuestions((prev) => [...prev, qObj]);
      setStatusMsg('تمت إضافة السؤال إلى قائمة الامتحان.');
    }
    resetManualQuestionForm(manualQ.type);
  };

  const handleLoadQuestionToEditor = (q: any) => {
    const qType = (['mcq', 'tf', 'fill', 'essay'].includes(q.type) ? q.type : 'mcq') as
      | 'mcq'
      | 'tf'
      | 'fill'
      | 'essay';
    const loadedChoices =
      qType === 'mcq' && Array.isArray(q.choices) && q.choices.length > 0
        ? q.choices.map((c: any) => String(c || ''))
        : ['الخيار الأول', 'الخيار الثاني', 'الخيار الثالث', 'الخيار الرابع'];
    const loadedChoiceImages: Record<string, string> = {};
    if (q.choiceImages && typeof q.choiceImages === 'object') {
      loadedChoices.forEach((c: string, idx: number) => {
        const found = q.choiceImages[String(idx)] || q.choiceImages[c];
        if (found) loadedChoiceImages[String(idx)] = found;
      });
    }
    const foundCorrectIdx = Math.max(
      0,
      loadedChoices.findIndex((c: string) => c.trim() === String(q.correctAnswer || '').trim())
    );
    setEditingQuestionId(q.id);
    setManualQ({
      prompt: q.prompt || '',
      type: qType,
      questionImageUrl: q.questionImageUrl || '',
      choices: loadedChoices,
      choiceImages: loadedChoiceImages,
      correctChoiceIndex: foundCorrectIdx,
      correctAnswer: q.correctAnswer || '',
      modelAnswerImageUrl: q.modelAnswerImageUrl || '',
      points: Number(q.points) || 2,
    });
  };

  const handleMoveBuilderQuestion = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= builderQuestions.length) return;
    setBuilderQuestions((prev) => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleEditExamInBuilder = (ex: any) => {
    setEditingExamId(ex.id);
    setBuilderForm({
      title: ex.title || '',
      subject: ex.subject || 'اللغة العربية',
      stage: ex.stage || 'الثانية باكالوريا',
      category: ex.category || 'امتحان تدريبي',
      durationMinutes: Number(ex.durationMinutes) || 25,
      randomizeQuestions: Boolean(ex.randomizeQuestions),
      randomizeChoices: Boolean(ex.randomizeChoices),
      showCorrectAnswers: ex.showCorrectAnswers !== false,
    });
    const allQs: any[] = [];
    for (const sec of ex.sections || []) {
      for (const q of sec.questions || []) {
        allQs.push({ ...q });
      }
    }
    setBuilderQuestions(allQs);
    resetManualQuestionForm();
    setActiveTab('exam_builder');
  };

  const handleSaveExam = async () => {
    if (!builderForm.title.trim() || builderQuestions.length === 0) {
      setStatusMsg('أدخل عنوان الامتحان وأضف سؤالاً واحداً على الأقل.');
      return;
    }
    setSavingExam(true);
    try {
      const canCloud = hasVerifiedFirebaseAuth();
      const payload = {
        ...builderForm,
        title: builderForm.title.trim(),
        sections: [{ id: 'sec_main', title: 'القسم الرئيسي', questions: builderQuestions }],
      };
      let savedExam: any = null;
      try {
        const examRes: any = editingExamId
          ? await apiFetch(`/api/platform/exams/${editingExamId}`, {
              method: 'PATCH',
              body: JSON.stringify(payload),
            }).catch(async (err: any) => {
              const msg = String(err?.message || '');
              if (msg.includes('غير موجود') || msg.includes('404')) {
                const existing = exams.find((ex) => ex.id === editingExamId);
                if (existing) {
                  await apiFetch('/api/platform/admin/bootstrap-sync', {
                    method: 'POST',
                    body: JSON.stringify({ exams: [existing] }),
                  }).catch(() => {});
                  return await apiFetch(`/api/platform/exams/${editingExamId}`, {
                    method: 'PATCH',
                    body: JSON.stringify(payload),
                  });
                }
              }
              throw err;
            })
          : await apiFetch('/api/platform/exams', {
              method: 'POST',
              body: JSON.stringify(payload),
            });
        savedExam = examRes?.exam || null;
      } catch (err: any) {
        if (!canCloud) throw err;
        const existing = editingExamId ? exams.find((ex) => ex.id === editingExamId) : null;
        savedExam = {
          ...(existing || {}),
          id: editingExamId || `exam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ...payload,
          authorUid: existing?.authorUid || user?.uid || 'owner',
          authorName: existing?.authorName || user?.displayName || 'مشرف المنارة',
          visibility: 'public',
          createdAt: existing?.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }
      if (savedExam) {
        const merged = mergeRecordsByUpdatedAt([[savedExam], exams], readDeletedExamIds());
        setExams(merged);
        writeExamsSnapshot(merged, attempts);
        if (canCloud) {
          await syncExamToFirestore(savedExam);
        }
      }
      setEditingExamId(null);
      setBuilderQuestions([]);
      setBuilderForm({
        title: '',
        subject: builderForm.subject,
        stage: builderForm.stage,
        category: 'امتحان تدريبي',
        durationMinutes: 25,
        randomizeQuestions: true,
        randomizeChoices: true,
        showCorrectAnswers: true,
      });
      resetManualQuestionForm();
      setStatusMsg(
        editingExamId ? 'تم حفظ تعديلات الامتحان وتحديثها بنجاح!' : 'تم نشر الامتحان بنجاح في مكتبة الامتحانات!'
      );
      setActiveTab('exams_list');
      void loadExams();
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر حفظ الامتحان.');
    } finally {
      setSavingExam(false);
    }
  };

  const handleDeleteExam = async (examId: string) => {
    addDeletedExamId(examId);
    const nextExams = exams.filter((e) => e.id !== examId);
    setExams(nextExams);
    writeExamsSnapshot(nextExams, attempts);
    setConfirmDeleteExamId(null);
    try {
      const canCloud = hasVerifiedFirebaseAuth();
      try {
        await apiFetch(`/api/platform/exams/${examId}`, { method: 'DELETE' });
      } catch (err: any) {
        if (!canCloud) throw err;
      }
      if (canCloud) {
        await deleteExamFromFirestore(examId);
      }
      setStatusMsg('تم حذف الامتحان نهائياً من الخادم والسحابة.');
    } catch (err: any) {
      setStatusMsg(err.message || 'تم حذف الامتحان محلياً.');
    }
  };

  const handleOpenAttemptForGrading = (attempt: any) => {
    setSelectedGradingAttemptId(attempt.id);
    const init: Record<string, { score: string; feedback: string }> = {};
    for (const item of attempt.breakdown || []) {
      if (item.type === 'essay' || item.pendingManual) {
        init[item.questionId] = {
          score: String(item.earned ?? 0),
          feedback: String(item.teacherFeedback || ''),
        };
      }
    }
    setGradingInputs(init);
    setGradingGeneralNote(String(attempt.generalNote || ''));
  };

  const handleSubmitManualGrade = async (attempt: any) => {
    if (!attempt) return;
    setSavingGrade(true);
    try {
      const res: any = await apiFetch(`/api/platform/exams/attempts/${attempt.id}/grade`, {
        method: 'POST',
        body: JSON.stringify({
          questionScores: gradingInputs,
          generalNote: gradingGeneralNote,
        }),
      });
      if (res?.attempt) {
        const mergedAttempts = mergeRecordsByUpdatedAt([[res.attempt], attempts]);
        setAttempts(mergedAttempts);
        writeExamsSnapshot(exams, mergedAttempts);
        if (hasVerifiedFirebaseAuth()) {
          await syncExamAttemptToFirestore(res.attempt);
        }
        setStatusMsg(
          res.issuedCertificate
            ? `تم اعتماد التصحيح (${res.attempt.score}/${res.attempt.maxScore}) وإصدار شهادة تفوق للطالب!`
            : `تم اعتماد الدرجة النهائية (${res.attempt.score}/${res.attempt.maxScore}) وإشعار الطالب بنجاح.`
        );
      }
      void loadExams();
    } catch (err: any) {
      setStatusMsg(err.message || 'تعذر حفظ نتيجة التصحيح اليدوي.');
    } finally {
      setSavingGrade(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F2] dark:bg-[#090B0E] text-[#11151B] dark:text-[#F2F2ED] pb-14 transition-colors">
      {/* Architectural Archive & Examination Masthead */}
      <div className="bg-[#FAFAF8] dark:bg-[#0D1016] border-b border-[#E2E2DC] dark:border-white/[0.08]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-4">
          <div className="relative overflow-hidden rounded-[22px] border border-[#DCDCD5] dark:border-white/10 bg-[#090B0E] min-h-[180px] sm:min-h-[205px] flex items-end">
            <img
              src={activeTab === 'files' ? atelierLibraryHeroImg : atelierExamsArchiveImg}
              alt={activeTab === 'files' ? 'المكتبة الرقمية لأكاديمية المنارة' : 'بوابة الامتحانات لتانية بكالوريا'}
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover object-center opacity-70"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090B0E]/95 via-[#090B0E]/55 to-[#090B0E]/20" />
            <div className="absolute inset-0 bg-gradient-to-l from-[#090B0E]/90 via-[#090B0E]/40 to-transparent" />

            <div className="relative z-10 w-full p-5 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
              <div className="space-y-1.5 max-w-2xl">
                <div className="text-[11px] font-semibold text-[#E7C677]">
                  {activeTab === 'files'
                    ? 'الأرشيف الأكاديمي · الملخصات والنماذج الموثقة'
                    : 'مركز التقييم والاختبارات · منهج تانية بكالوريا'}
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#F7F7F4] [text-wrap:balance]">
                  {activeTab === 'files' ? 'المكتبة الرقمية والمراجع' : 'بوابة الامتحانات الشاملة'}
                </h1>
                <p className="text-xs sm:text-sm text-[#D6DBD9] leading-relaxed">
                  {activeTab === 'files'
                    ? 'ملفات مراجعة، خرائط ذهنية، ومذكرات مصنفة حسب المواد والمسالك جاهزة للمعاينة والتحميل.'
                    : 'امتحانات تجريبية متكاملة في جميع مواد تانية بكالوريا مع مؤقت ذكي وتصحيح فوري وعرض الإجابات النموذجية.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-6 shrink-0 text-[#F5F5F2]">
                <div>
                  <div className="font-display text-2xl font-bold tabular-nums">{exams.length}</div>
                  <div className="text-[11px] text-[#B8C0CC]">امتحانات متاحة</div>
                </div>
                <div className="h-9 w-px bg-white/15" aria-hidden="true" />
                <div>
                  <div className="font-display text-2xl font-bold tabular-nums">{filesTotal}</div>
                  <div className="text-[11px] text-[#B8C0CC]">ملف بالمكتبة</div>
                </div>
                {user && (
                  <>
                    <div className="h-9 w-px bg-white/15 hidden sm:block" aria-hidden="true" />
                    <div className="hidden sm:flex items-center gap-2.5">
                      <AnimatedProgressRing
                        percent={Math.min(100, Math.max(12, exams.length * 10))}
                        size={36}
                        strokeWidth={3.5}
                        colorClass="text-[#14B8A6]"
                        trackClass="text-white/15"
                      />
                      <div className="text-xs font-mono-num">
                        <div className="font-bold tabular-nums text-[#E7C677]">{usedMb} MB</div>
                        <div className="text-[10px] text-[#B8C0CC]">مساحة مستخدمة</div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1 overflow-x-auto">
          {[
            { id: 'exams_list', label: 'الامتحانات والنماذج', icon: BookOpenCheck },
            { id: 'files', label: 'مكتبة الملفات والمجلدات', icon: FileText },
            ...(runningExam ? [{ id: 'exam_runner', label: 'قاعة الامتحان النشط', icon: Clock }] : []),
            { id: 'results_appeals', label: 'النتائج والتحليل والتظلمات', icon: Layers },
            ...(canManageExamsOrAppeals
              ? [
                  {
                    id: 'manual_grading',
                    label:
                      pendingGradingAttempts.length > 0
                        ? `التصحيح اليدوي (${pendingGradingAttempts.length})`
                        : 'التصحيح اليدوي للمقالي',
                    icon: ClipboardCheck,
                  },
                  {
                    id: 'exam_builder',
                    label: editingExamId ? 'تعديل الامتحان الحالي' : 'إنشاء امتحان وبنك الأسئلة',
                    icon: editingExamId ? Pencil : Plus,
                  },
                ]
              : []),
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as PortalTab)}
                className={`px-3.5 py-3 border-b-2 text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'border-[#0F766E] dark:border-[#14B8A6] text-[#0F766E] dark:text-[#14B8A6]'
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
        {statusMsg && (
          <div className="bg-blue-50 dark:bg-[#0F1319] border border-blue-200 dark:border-sky-500/40 text-slate-900 dark:text-slate-100 rounded-xl px-4 py-2.5 text-sm flex items-center justify-between gap-3 shadow-sm">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-manara-accent shrink-0" />
              <span>{statusMsg}</span>
            </span>
            <button onClick={() => setStatusMsg('')} className="text-xs font-bold text-manara-accent hover:underline whitespace-nowrap shrink-0">إغلاق</button>
          </div>
        )}

        {/* TAB 1: CENTRAL FILE LIBRARY */}
        {activeTab === 'files' && (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Sidebar: Folders & Staff-Only Upload Studio */}
            <div className={`${canManageFiles ? 'lg:col-span-4' : 'lg:col-span-3'} space-y-4`}>
              <div className="bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 space-y-3 shadow-sm">
                <h2 className="font-extrabold text-sm text-[#11151B] dark:text-white">المجلدات والوصول السريع</h2>
                {canManageFiles && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="اسم مجلد جديد..."
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081326] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-manara-accent"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return onRequireAuth();
                        const trimmed = newFolderName.trim();
                        if (!trimmed) return;
                        try {
                          const res: any = await apiFetch('/api/files/folders', {
                            method: 'POST',
                            body: JSON.stringify({ name: trimmed }),
                          });
                          if (res?.folder) {
                            const nextFolders = [...folders, res.folder];
                            setFolders(nextFolders);
                            writeFilesSnapshot(files, nextFolders);
                          }
                          setNewFolderName('');
                          setStatusMsg(`تم إنشاء وحفظ المجلد «${trimmed}» بنجاح.`);
                          loadFiles();
                        } catch (err: any) {
                          setStatusMsg(err?.message || 'تعذر إنشاء المجلد.');
                        }
                      }}
                      className="px-3 py-2 rounded-xl bg-manara-accent hover:opacity-95 text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 transition"
                    >
                      <FolderPlus className="w-4 h-4" />
                      إنشاء
                    </button>
                  </div>
                )}

                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => { setSelectedFolderId('all'); setOnlyFavFiles(false); }}
                    className={`w-full text-right px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
                      selectedFolderId === 'all' && !onlyFavFiles
                        ? 'bg-manara-accent text-white shadow-sm'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">جميع الملفات ({filesTotal})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlyFavFiles((v) => !v)}
                    className={`w-full text-right px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
                      onlyFavFiles
                        ? 'bg-manara-accent text-white shadow-sm'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Heart className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">الملفات المفضلة</span>
                  </button>
                  {folders.map((fl) => {
                    const isActive = selectedFolderId === fl.id;
                    const canDeleteFolder = canManageFiles && fl.ownerUid !== 'SYSTEM' && fl.id !== 'folder_root';
                    return (
                      <div key={fl.id} className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => { setSelectedFolderId(fl.id); setOnlyFavFiles(false); }}
                          className={`flex-1 min-w-0 text-right px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
                            isActive
                              ? 'bg-manara-accent text-white shadow-sm'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          {isActive ? <FolderOpen className="w-3.5 h-3.5 shrink-0" /> : <Folder className="w-3.5 h-3.5 shrink-0" />}
                          <span dir="auto" className="truncate bidi-safe">{fl.name}</span>
                        </button>
                        {canDeleteFolder && (
                          confirmDeleteFolderId === fl.id ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await apiFetch(`/api/files/folders/${fl.id}`, { method: 'DELETE' });
                                    const nextFolders = folders.filter((x) => x.id !== fl.id);
                                    const nextFiles = files.map((item) => item.folderId === fl.id ? { ...item, folderId: 'folder_root' } : item);
                                    setFolders(nextFolders);
                                    setFiles(nextFiles);
                                    writeFilesSnapshot(nextFiles, nextFolders);
                                    if (selectedFolderId === fl.id) setSelectedFolderId('all');
                                    setConfirmDeleteFolderId(null);
                                    setStatusMsg('تم حذف المجلد ونقل ملفاته بأمان إلى الرئيسية.');
                                  } catch (err: any) {
                                    setStatusMsg(err?.message || 'تعذر حذف المجلد.');
                                  }
                                }}
                                className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold"
                              >
                                تأكيد
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteFolderId(null)}
                                className="p-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteFolderId(fl.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 shrink-0"
                              title="حذف المجلد (تُحفظ الملفات في الرئيسية)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Staff-Only Upload Studio (Images | Files & Videos | Direct URL) */}
              {canManageFiles && (
                <form ref={uploadFormRef} onSubmit={handleFileUpload} className="bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 space-y-3 shadow-sm">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-sm">
                      {uploadMode === 'url' ? (
                        <Link2 className="w-4 h-4 text-manara-accent" />
                      ) : uploadMode === 'images' ? (
                        <ImageIcon className="w-4 h-4 text-manara-accent" />
                      ) : (
                        <Upload className="w-4 h-4 text-manara-accent" />
                      )}
                      استوديو رفع المحتوى (للمالك والمشرفين)
                    </h3>
                  </div>

                  {/* 3-Tab Mode Switch */}
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#081326] p-1 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setUploadMode('images');
                        setUploadForm((prev) => ({ ...prev, category: 'صور ورسوم' }));
                      }}
                      className={`py-2 rounded-lg transition ${
                        uploadMode === 'images'
                          ? 'bg-manara-accent text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      رفع صور
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUploadMode('file');
                        setUploadForm((prev) => ({ ...prev, category: 'ملفات تعليمية' }));
                      }}
                      className={`py-2 rounded-lg transition ${
                        uploadMode === 'file'
                          ? 'bg-manara-accent text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      ملفات وفيديو
                    </button>
                    <button
                      type="button"
                      onClick={() => setUploadMode('url')}
                      className={`py-2 rounded-lg transition ${
                        uploadMode === 'url'
                          ? 'bg-manara-accent text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      رابط مباشر
                    </button>
                  </div>

                  {uploadMode !== 'url' ? (
                    <div className="space-y-2">
                      <label
                        onDragOver={(e) => { e.preventDefault(); setIsDraggingFile(true); }}
                        onDragLeave={() => setIsDraggingFile(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDraggingFile(false);
                          pickUploadFiles(e.dataTransfer.files);
                        }}
                        className={`block cursor-pointer rounded-xl border-2 border-dashed p-4 text-center transition ${
                          isDraggingFile
                            ? 'border-manara-accent bg-blue-500/10'
                            : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#081326]/70 hover:border-manara-accent/60'
                        }`}
                      >
                        <input
                          type="file"
                          multiple
                          accept={uploadMode === 'images' ? 'image/png,image/jpeg,image/webp,image/gif' : '*/*'}
                          onChange={(e) => {
                            pickUploadFiles(e.target.files);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                        {selectedUploadFiles.length > 0 ? (
                          <div className="space-y-1">
                            <div dir="auto" className="text-xs font-bold text-[#9A7409] dark:text-[#C89B3C] truncate bidi-safe">
                              {selectedUploadFiles.length === 1
                                ? selectedUploadFiles[0].name
                                : `تم تحديد ${selectedUploadFiles.length} ${uploadMode === 'images' ? 'صور' : 'ملفات'} للرفع`}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                              {(() => {
                                const totalSz = selectedUploadFiles.reduce((s, f) => s + f.size, 0);
                                return totalSz / (1024 * 1024) >= 1
                                  ? `${(totalSz / (1024 * 1024)).toFixed(2)} MB`
                                  : `${(totalSz / 1024).toFixed(1)} KB`;
                              })()}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
                            {uploadMode === 'images' ? (
                              <ImageIcon className="w-5 h-5 mx-auto text-[#9A7409] dark:text-[#C89B3C]" />
                            ) : (
                              <Upload className="w-5 h-5 mx-auto text-[#9A7409] dark:text-[#C89B3C]" />
                            )}
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              {uploadMode === 'images' ? 'اختر أو اسحب صوراً متعددة هنا' : 'اسحب ملفاتك هنا أو اضغط للاختيار'}
                            </div>
                            <div className="text-[11px]">
                              {uploadMode === 'images'
                                ? 'PNG, JPG, WEBP — ملخصات مصورة، جداول ورسومات'
                                : 'فيديوهات HD، PDF، مستندات، صوتيات — بلا حدود'}
                            </div>
                          </div>
                        )}
                      </label>

                      {selectedImagePreviews.length > 0 && (
                        <div className="grid grid-cols-3 gap-1.5">
                          {selectedImagePreviews.map((src, i) => (
                            <img
                              key={i}
                              src={src}
                              alt={`معاينة ${i + 1}`}
                              className="h-16 w-full rounded-lg object-cover border border-slate-300 dark:border-white/15"
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0F1115]/70 p-3">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        رابط الفيديو أو الملف أو الصورة المباشر (MP4 / YouTube / Vimeo / Drive / PDF)
                      </label>
                      <input
                        type="url"
                        required
                        dir="ltr"
                        value={uploadForm.externalUrl}
                        onChange={(e) => {
                          const val = e.target.value;
                          const meta = inferExternalMediaMeta(val);
                          setUploadForm((prev) => ({
                            ...prev,
                            externalUrl: val,
                            category: val.trim() ? meta.category : prev.category,
                          }));
                        }}
                        placeholder="https://example.com/lesson-video.mp4"
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100 text-left"
                      />
                    </div>
                  )}

                  <input
                    type="text"
                    dir="auto"
                    required={uploadMode === 'url'}
                    value={uploadForm.title}
                    onChange={(e) => setUploadForm({ ...uploadForm, title: e.target.value })}
                    placeholder="عنوان الفيديو أو الصورة أو الملف"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100 bidi-safe"
                  />

                  {/* Cover Thumbnail URL or Device Upload */}
                  <div className="space-y-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0F1115]/70 p-3">
                    <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      صورة الغلاف / المصغرة (اختياري — رابط صورة أو رفع)
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="url"
                        dir="ltr"
                        value={uploadForm.thumbnailUrl.startsWith('data:') ? '' : uploadForm.thumbnailUrl}
                        onChange={(e) => setUploadForm({ ...uploadForm, thumbnailUrl: e.target.value })}
                        placeholder="https://example.com/cover.jpg"
                        className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 text-xs text-left"
                      />
                      <label className="px-2.5 py-1.5 rounded-lg bg-[#C89B3C] text-[#0F1115] text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0">
                        رفع صورة
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleUploadFileThumb(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    {sanitizeMediaSrc(uploadForm.thumbnailUrl) && (
                      <div className="flex items-center justify-between gap-2">
                        <img
                          src={sanitizeMediaSrc(uploadForm.thumbnailUrl)}
                          alt="معاينة الغلاف"
                          referrerPolicy="no-referrer"
                          className="h-14 w-24 rounded-lg object-cover border border-slate-300 dark:border-white/15"
                        />
                        <button
                          type="button"
                          onClick={() => setUploadForm({ ...uploadForm, thumbnailUrl: '' })}
                          className="text-[11px] text-rose-500 underline"
                        >
                          إزالة الغلاف
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={uploadForm.category}
                      onChange={(e) => setUploadForm({ ...uploadForm, category: e.target.value })}
                      className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="صور ورسوم">صور ورسوم</option>
                      <option value="ملفات تعليمية">ملفات تعليمية</option>
                      <option value="فيديوهات تعليمية">فيديوهات تعليمية</option>
                      <option value="ملخصات">ملخصات</option>
                      <option value="قرآن وتجويد">قرآن وتجويد</option>
                      <option value="صوتيات">صوتيات</option>
                    </select>
                    <select
                      value={uploadForm.bacTrack}
                      onChange={(e) => setUploadForm({ ...uploadForm, bacTrack: e.target.value })}
                      className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {BAC_TRACKS.map((tr) => (
                        <option key={tr} value={tr}>{tr}</option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={uploadForm.stage}
                      onChange={(e) => setUploadForm({ ...uploadForm, stage: e.target.value })}
                      className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="الثانية باكالوريا">الثانية باكالوريا</option>
                      <option value="المرحلة الثانوية">المرحلة الثانوية</option>
                      <option value="عام">عام</option>
                    </select>
                    <select
                      value={uploadForm.visibility}
                      onChange={(e) => setUploadForm({ ...uploadForm, visibility: e.target.value })}
                      className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="public">عام لجميع الأعضاء</option>
                      <option value="private">خاص بالإدارة فقط</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    dir="auto"
                    value={uploadForm.textContent}
                    onChange={(e) => setUploadForm({ ...uploadForm, textContent: e.target.value })}
                    placeholder="وصف أو محتوى نصي مفهرس (لتسهيل البحث والتلخيص بالذكاء الاصطناعي)..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100 bidi-safe"
                  />
                  <button
                    type="submit"
                    disabled={uploading}
                    className="w-full py-2.5 rounded-xl bg-manara-accent hover:opacity-95 text-white text-xs font-extrabold transition disabled:opacity-50 shadow-sm"
                  >
                    {uploading ? 'جاري الحفظ...' : uploadMode === 'url' ? 'إضافة الرابط والغلاف للمكتبة' : 'رفع وحفظ في المكتبة'}
                  </button>
                </form>
              )}
            </div>

            {/* Files Grid + In-Content Search + Preview */}
            <div className={`${canManageFiles ? 'lg:col-span-8' : 'lg:col-span-9'} space-y-4`}>
              <div className="bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-sm">
                <div className="flex flex-wrap gap-2.5 items-center">
                  <div className="flex-1 min-w-[200px] flex items-center gap-2 bg-slate-50 dark:bg-[#081326] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 focus-within:border-manara-accent">
                    <Search className="w-4 h-4 text-manara-accent shrink-0" />
                    <input
                      type="text"
                      dir="auto"
                      value={filesSearch}
                      onChange={(e) => { setFilesSearch(e.target.value); setFilesPage(1); }}
                      placeholder="ابحث باسم الملف أو داخل محتواه النصي..."
                      className="flex-1 bg-transparent text-xs text-slate-900 dark:text-slate-100 outline-none bidi-safe"
                    />
                  </div>
                  <select
                    value={fileBacTrack}
                    onChange={(e) => { setFileBacTrack(e.target.value); setFilesPage(1); }}
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081326] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="الكل">كل المسالك</option>
                    {BAC_TRACKS.map((tr) => (
                      <option key={tr} value={tr}>{tr}</option>
                    ))}
                  </select>
                  <select
                    value={fileStage}
                    onChange={(e) => { setFileStage(e.target.value); setFilesPage(1); }}
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081326] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="الكل">كل المراحل</option>
                    <option value="الثانية باكالوريا">الثانية باكالوريا</option>
                    <option value="المرحلة الثانوية">المرحلة الثانوية</option>
                    <option value="عام">عام</option>
                  </select>
                  <select
                    value={filesSort}
                    onChange={(e) => setFilesSort(e.target.value as 'newest' | 'popular' | 'name')}
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#081326] border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-slate-100"
                    title="ترتيب الملفات"
                  >
                    <option value="newest">الأحدث</option>
                    <option value="popular">الأكثر تحميلاً</option>
                    <option value="name">أبجدياً</option>
                  </select>
                  <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081326] p-1">
                    <button
                      type="button"
                      onClick={() => setFilesViewMode('grid')}
                      className={`p-1.5 rounded-lg transition ${filesViewMode === 'grid' ? 'bg-manara-accent text-white' : 'text-slate-500 dark:text-slate-400'}`}
                      title="عرض شبكي"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilesViewMode('list')}
                      className={`p-1.5 rounded-lg transition ${filesViewMode === 'list' ? 'bg-manara-accent text-white' : 'text-slate-500 dark:text-slate-400'}`}
                      title="عرض قائمة"
                    >
                      <List className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Quick Category Tabs */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {['الكل', 'فيديوهات تعليمية', 'ملفات تعليمية', 'ملخصات', 'قرآن وتجويد', 'صوتيات', 'صور ورسوم'].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => { setFileCategory(cat); setFilesPage(1); }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
                        fileCategory === cat
                          ? 'bg-manara-accent text-white shadow-sm'
                          : 'bg-slate-100 dark:bg-[#081326] text-slate-700 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 hover:border-manara-accent/50'
                      }`}
                    >
                      {cat === 'الكل' ? 'جميع التصنيفات' : cat}
                    </button>
                  ))}
                </div>
              </div>

              {files.length === 0 ? (
                <div className="bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-12 text-center space-y-2 shadow-sm">
                  <FileText className="w-10 h-10 mx-auto text-manara-accent/80" />
                  <div className="font-bold text-slate-900 dark:text-white">المكتبة فارغة حالياً</div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {canManageFiles
                      ? 'ارفع أول ملف تعليمي أو صورة أو فيديو محمي من استوديو الرفع الجانبي لمعاينته وتنظيمه.'
                      : 'لم تقم إدارة المنصة بإضافة ملفات في هذا التصنيف بعد.'}
                  </p>
                </div>
              ) : (
                <div className={filesViewMode === 'grid' ? 'grid sm:grid-cols-2 gap-4' : 'space-y-3'}>
                  {files.map((f) => {
                    const isFav = user && (f.favoritedBy || []).includes(user.uid);
                    const mime = String(f.mimeType || '');
                    const isVideo = mime.startsWith('video/');
                    const isAudio = mime.startsWith('audio/');
                    const isImage = mime.startsWith('image/');
                    const isUrlSource = f.sourceType === 'url';
                    const canModify = canManageFiles;
                    const canRemove = canManageFiles;
                    const TypeIcon = isVideo ? Film : isAudio ? Headphones : isImage ? ImageIcon : mime === 'application/pdf' ? FileText : File;
                    const sizeText = isUrlSource
                      ? 'رابط مباشر'
                      : f.sizeBytes >= 1024 * 1024
                      ? `${(f.sizeBytes / (1024 * 1024)).toFixed(2)} MB`
                      : `${(f.sizeBytes / 1024).toFixed(1)} KB`;

                    const resolvedDirectUrl = resolvedUrlsMap[f.id]
                      ? resolvedUrlsMap[f.id]
                      : f.inlineDataUrl && sanitizeMediaSrc(f.inlineDataUrl)
                      ? f.inlineDataUrl
                      : typeof f.downloadUrl === 'string' && f.downloadUrl.startsWith('/api/')
                      ? withSessionQueryToken(f.downloadUrl)
                      : sanitizeHttpUrl(f.downloadUrl, true);
                    const thumbSrc =
                      sanitizeMediaSrc(f.thumbnailUrl) ||
                      (isImage ? sanitizeMediaSrc(f.inlineDataUrl || resolvedDirectUrl) : '') ||
                      (isVideo
                        ? String(f.bacTrack || '').includes('الحياة') || String(f.bacTrack || '').includes('اقتصاد')
                          ? svtEconCoverImg
                          : sciencesCoverImg
                        : '');

                    return (
                      <div key={f.id} className="bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 hover:border-amber-500/70 transition-colors rounded-2xl overflow-hidden shadow-sm">
                        {thumbSrc && filesViewMode === 'grid' && (
                          <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                            <img
                              src={thumbSrc}
                              alt={f.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                const fallbackInline = sanitizeMediaSrc(f.inlineDataUrl || f.thumbnailUrl);
                                if (fallbackInline && e.currentTarget.src !== fallbackInline) {
                                  e.currentTarget.src = fallbackInline;
                                } else {
                                  e.currentTarget.style.display = 'none';
                                }
                              }}
                              className="h-full w-full object-cover"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                            <div className="absolute bottom-2.5 inset-x-3.5 flex items-center justify-between text-[11px] font-bold text-white">
                              <span>{f.category}</span>
                              {f.bacTrack && <span className="text-amber-300 truncate">{f.bacTrack}</span>}
                            </div>
                          </div>
                        )}
                        <div className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <div className={`w-10 h-10 rounded-xl shrink-0 flex items-center justify-center border ${
                              isVideo
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-700/50 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-50 dark:bg-[#081428] border-slate-200 dark:border-slate-700 text-[#9A7409] dark:text-[#C89B3C]'
                            }`}>
                              <TypeIcon className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              {editingFileId === f.id ? (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    dir="auto"
                                    value={editingFileTitle}
                                    onChange={(e) => setEditingFileTitle(e.target.value)}
                                    className="flex-1 px-2 py-1 rounded-lg bg-slate-50 dark:bg-[#081428] border border-[#C89B3C] text-xs text-slate-900 dark:text-white bidi-safe"
                                  />
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!editingFileTitle.trim()) return;
                                      const canCloud = hasVerifiedFirebaseAuth();
                                      try {
                                        let nextFile: any = { ...f, title: editingFileTitle.trim(), updatedAt: new Date().toISOString() };
                                        try {
                                          const patchRes: any = await apiFetch(`/api/files/${f.id}`, {
                                            method: 'PATCH',
                                            body: JSON.stringify({ title: editingFileTitle.trim() }),
                                          });
                                          if (patchRes?.file) nextFile = patchRes.file;
                                        } catch (err: any) {
                                          if (!canCloud) throw err;
                                        }
                                        if (canCloud) {
                                          await syncFileToFirestore(nextFile);
                                        }
                                        const updatedFiles = files.map((item) => item.id === f.id ? nextFile : item);
                                        setFiles(updatedFiles);
                                        writeFilesSnapshot(updatedFiles, folders);
                                        setEditingFileId(null);
                                        setStatusMsg('تم تحديث وحفظ اسم الملف بنجاح.');
                                        loadFiles();
                                      } catch (err: any) {
                                        setStatusMsg(err?.message || 'تعذر تعديل اسم الملف.');
                                      }
                                    }}
                                    className="p-1 rounded bg-emerald-700 text-white"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button type="button" onClick={() => setEditingFileId(null)} className="p-1 rounded bg-slate-700 text-white">
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <h3 dir="auto" className="font-extrabold text-slate-900 dark:text-white text-sm truncate bidi-safe">
                                  {f.title}
                                </h3>
                              )}
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                <span>{f.category}</span>
                                {f.bacTrack && (
                                  <>
                                    <span>·</span>
                                    <span>{f.bacTrack}</span>
                                  </>
                                )}
                                <span>·</span>
                                <span className="font-mono-num">{sizeText}</span>
                                {isVideo && (
                                  <>
                                    <span>·</span>
                                    <span className="font-bold text-emerald-700 dark:text-emerald-400">فيديو محمي</span>
                                  </>
                                )}
                                <span>·</span>
                                <span className="inline-flex items-center gap-1">
                                  {f.visibility === 'private' ? <Lock className="w-3 h-3 text-amber-500 dark:text-amber-400" /> : <Globe className="w-3 h-3 text-sky-600 dark:text-[#14B8A6]" />}
                                  {f.visibility === 'private' ? 'خاص' : 'عام'}
                                </span>
                                {f.ownerName && (
                                  <>
                                    <span>·</span>
                                    <span dir="auto" className="bidi-safe">{f.ownerName}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                          <button
                            onClick={async () => {
                              if (!user) return onRequireAuth();
                              try {
                                const favRes: any = await apiFetch(`/api/files/${f.id}/favorite`, { method: 'POST' });
                                if (Array.isArray(favRes?.favoritedBy) && hasVerifiedFirebaseAuth()) {
                                  await syncFileToFirestore({ ...f, favoritedBy: favRes.favoritedBy });
                                }
                                loadFiles();
                              } catch (err: any) {
                                setStatusMsg(err?.message || 'تعذر تحديث المفضلة.');
                              }
                            }}
                            className={`p-1.5 rounded-lg shrink-0 ${isFav ? 'text-rose-500 dark:text-rose-400' : 'text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
                            title="مفضلة"
                          >
                            <Heart className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-white/10 text-xs">
                          <button
                            type="button"
                            onClick={() => openFilePreview(f)}
                            className="px-3 py-1.5 rounded-lg bg-manara-accent hover:opacity-95 text-white font-bold flex items-center gap-1 whitespace-nowrap shadow-sm transition"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            معاينة وتلخيص AI
                          </button>
                          {(canManageFiles || !isVideo) && resolvedDirectUrl && (
                            <a
                              href={
                                isUrlSource
                                  ? resolvedDirectUrl
                                  : resolvedUrlsMap[f.id]
                                  ? resolvedUrlsMap[f.id]
                                  : f.inlineDataUrl && sanitizeMediaSrc(f.inlineDataUrl)
                                  ? f.inlineDataUrl
                                  : String(f.downloadUrl || '').startsWith('data:')
                                  ? f.downloadUrl
                                  : withSessionQueryToken(`${f.downloadUrl}?download=1`)
                              }
                              target={isUrlSource ? '_blank' : undefined}
                              rel={isUrlSource ? 'noopener noreferrer' : undefined}
                              download={!isUrlSource ? f.fileName || f.title : undefined}
                              className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#081326] border border-slate-200 dark:border-slate-700 hover:border-manara-accent text-slate-800 dark:text-slate-100 flex items-center gap-1 whitespace-nowrap transition"
                            >
                              {isUrlSource ? <ExternalLink className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                              {isUrlSource ? 'فتح الرابط' : 'تنزيل'}
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const shareText = `${f.title}${isUrlSource && resolvedDirectUrl ? `\n${resolvedDirectUrl}` : ''}`;
                              navigator.clipboard?.writeText(shareText).then(() => {
                                setCopiedFileId(f.id);
                                window.setTimeout(() => setCopiedFileId((p) => (p === f.id ? null : p)), 1500);
                              }).catch(() => {});
                            }}
                            className="p-1.5 rounded-lg bg-slate-50 dark:bg-[#081326] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-manara-accent transition"
                            title="نسخ عنوان/رابط الملف"
                          >
                            {copiedFileId === f.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onShareToCommunity(`مشاركة ملف من المكتبة: ${f.title}`);
                              setStatusMsg('تمت مشاركة الملف في المجتمع.');
                            }}
                            className="p-1.5 rounded-lg bg-slate-50 dark:bg-[#081326] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition"
                            title="مشاركة"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>

                          {canModify && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingFileId(f.id);
                                  setEditingFileTitle(f.title);
                                }}
                                className="p-1.5 rounded-lg bg-slate-50 dark:bg-[#081326] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-manara-accent transition"
                                title="تعديل الاسم"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const canCloud = hasVerifiedFirebaseAuth();
                                  const nextVis = f.visibility === 'private' ? 'public' : 'private';
                                  try {
                                    let nextFile: any = { ...f, visibility: nextVis, updatedAt: new Date().toISOString() };
                                    try {
                                      const patchRes: any = await apiFetch(`/api/files/${f.id}`, {
                                        method: 'PATCH',
                                        body: JSON.stringify({ visibility: nextVis }),
                                      });
                                      if (patchRes?.file) nextFile = patchRes.file;
                                    } catch (err: any) {
                                      if (!canCloud) throw err;
                                    }
                                    if (canCloud) {
                                      await syncFileToFirestore(nextFile);
                                    }
                                    const updatedFiles = files.map((item) => item.id === f.id ? nextFile : item);
                                    setFiles(updatedFiles);
                                    writeFilesSnapshot(updatedFiles, folders);
                                    setStatusMsg(nextVis === 'public' ? 'أصبح الملف متاحاً للجميع وتم الحفظ.' : 'أصبح الملف خاصاً بالإدارة وتم الحفظ.');
                                    loadFiles();
                                  } catch (err: any) {
                                    setStatusMsg(err?.message || 'تعذر تغيير صلاحية الملف.');
                                  }
                                }}
                                className="p-1.5 rounded-lg bg-slate-50 dark:bg-[#081326] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-amber-500 dark:hover:text-amber-300 transition"
                                title="تبديل الصلاحية (عام/خاص)"
                              >
                                {f.visibility === 'private' ? <Lock className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
                              </button>
                            </>
                          )}

                          {canRemove && (
                            confirmDeleteFileId === f.id ? (
                              <div className="flex items-center gap-1 mr-auto">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    addDeletedFileId(f.id);
                                    const canCloud = hasVerifiedFirebaseAuth();
                                    try {
                                      try {
                                        await apiFetch(`/api/files/${f.id}`, { method: 'DELETE' });
                                      } catch (err: any) {
                                        if (!canCloud) throw err;
                                      }
                                      if (canCloud) {
                                        await deleteFileFromFirestore(f.id);
                                      }
                                      const nextFiles = files.filter((item) => item.id !== f.id);
                                      setFiles(nextFiles);
                                      writeFilesSnapshot(nextFiles, folders);
                                      setConfirmDeleteFileId(null);
                                      if (previewFile?.id === f.id) setPreviewFile(null);
                                      setStatusMsg('تم حذف الملف نهائياً من المكتبة.');
                                      loadFiles();
                                    } catch (err: any) {
                                      setStatusMsg(err?.message || 'تعذر حذف الملف.');
                                    }
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                                >
                                  تأكيد
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteFileId(null)}
                                  className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-bold"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteFileId(f.id)}
                                className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900 mr-auto transition"
                                title="حذف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Preview Modal / Panel */}
              {previewFile && (
                <div className="bg-white dark:bg-[#0F1319] border border-amber-500/60 ring-1 ring-amber-500/20 rounded-2xl p-5 space-y-4 shadow-md">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 dir="auto" className="font-bold text-slate-900 dark:text-white bidi-safe">{previewFile.title}</h3>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{previewFile.mimeType} · {previewFile.category}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {(['summary', 'flashcards'] as const).map((styleKind) => (
                        <button
                          key={styleKind}
                          onClick={async () => {
                            if (!user) return onRequireAuth();
                            setAiFileStyle(styleKind);
                            setLoadingFileSummary(true);
                            try {
                              const res = await apiFetch('/api/ai/summarize', {
                                method: 'POST',
                                body: JSON.stringify({
                                  content: previewFile.textPreview || `عنوان الملف: ${previewFile.title}، التصنيف: ${previewFile.category}`,
                                  outputType: styleKind,
                                }),
                              });
                              setAiFileSummary(res.result || '');
                            } catch (err: any) {
                              setAiFileSummary(err.message);
                            } finally {
                              setLoadingFileSummary(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#C89B3C] text-[#0F1115] text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {loadingFileSummary && aiFileStyle === styleKind
                            ? 'جاري المعالجة...'
                            : styleKind === 'summary'
                            ? 'تلخيص بالذكاء الاصطناعي'
                            : 'بطاقات مراجعة AI'}
                        </button>
                      ))}
                      <button onClick={() => setPreviewFile(null)} className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white underline">إغلاق</button>
                    </div>
                  </div>

                  {previewFile.mimeType.startsWith('image/') && (resolvedPreviewUrl || previewFile.inlineDataUrl || previewFile.downloadUrl) && (
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxImageUrl(
                          resolvedPreviewUrl || previewFile.inlineDataUrl || withSessionQueryToken(previewFile.downloadUrl)
                        )
                      }
                      className="relative group block mx-auto"
                    >
                      <img
                        src={resolvedPreviewUrl || previewFile.inlineDataUrl || withSessionQueryToken(previewFile.downloadUrl)}
                        alt={previewFile.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const alt = sanitizeMediaSrc(previewFile.inlineDataUrl || previewFile.thumbnailUrl);
                          if (alt && e.currentTarget.src !== alt) e.currentTarget.src = alt;
                        }}
                        className="max-h-80 rounded-xl mx-auto"
                      />
                      <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#9A7409] dark:text-[#C89B3C]">
                        <ZoomIn className="w-3.5 h-3.5" />
                        اضغط لتكبير الصورة بملء الشاشة
                      </span>
                    </button>
                  )}
                  {previewFile.mimeType.startsWith('video/') && (resolvedPreviewUrl || previewFile.downloadUrl) && (
                    <ProtectedVideoPlayer
                      src={resolvedPreviewUrl || withSessionQueryToken(previewFile.downloadUrl)}
                      poster={sanitizeMediaSrc(previewFile.thumbnailUrl) || undefined}
                      title={previewFile.title}
                      storageKey={`manara_file_video_${previewFile.id}`}
                      viewerName={user?.displayName || 'مستخدم المنارة'}
                      viewerAiId={user?.aiId || 'MNR-GUEST'}
                    />
                  )}
                  {previewFile.mimeType.startsWith('audio/') && (resolvedPreviewUrl || previewFile.downloadUrl) && (
                    <audio controls src={resolvedPreviewUrl || withSessionQueryToken(previewFile.downloadUrl)} className="w-full" />
                  )}
                  {previewFile.mimeType === 'application/pdf' && (resolvedPreviewUrl || previewFile.inlineDataUrl || previewFile.downloadUrl) && (
                    <iframe
                      src={resolvedPreviewUrl || previewFile.inlineDataUrl || withSessionQueryToken(previewFile.downloadUrl)}
                      title={previewFile.title}
                      className="w-full h-96 rounded-xl bg-white"
                    />
                  )}
                  {previewFile.sourceType === 'url' &&
                    !previewFile.mimeType.startsWith('video/') &&
                    !previewFile.mimeType.startsWith('image/') &&
                    previewFile.mimeType !== 'application/pdf' &&
                    sanitizeHttpUrl(previewFile.downloadUrl, false) && (
                      <a
                        href={sanitizeHttpUrl(previewFile.downloadUrl, false)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl bg-[#C89B3C] px-4 py-2.5 text-xs font-extrabold text-[#0F1115]"
                      >
                        <ExternalLink className="w-4 h-4" />
                        فتح المورد الخارجي في تبويب آمن
                      </a>
                    )}
                  {previewFile.textPreview && (
                    <div dir="auto" className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1115] text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap max-h-48 overflow-y-auto bidi-safe">
                      {previewFile.textPreview}
                    </div>
                  )}
                  {aiFileSummary && (
                    <div dir="auto" className="p-4 rounded-xl bg-amber-50 dark:bg-[#0F1115] border border-amber-300 dark:border-[#C89B3C]/40 text-sm text-slate-900 dark:text-amber-100 whitespace-pre-wrap bidi-safe">
                      {aiFileSummary}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: EXAMS LIBRARY & VARIANTS */}
        {activeTab === 'exams_list' && (() => {
          const subjects = ['الكل', ...Array.from(new Set(exams.map((e) => String(e.subject || '').trim()).filter(Boolean)))];
          const myAttempts = user ? attempts.filter((a) => !a.studentUid || a.studentUid === user.uid) : attempts;
          const pctScores = myAttempts
            .map((a) => {
              const t = Number(a.totalPoints || a.maxScore || 0);
              const s = Number(a.score ?? a.totalScore ?? 0);
              return t > 0 ? Math.round((s / t) * 100) : null;
            })
            .filter((n): n is number => n !== null);
          const avgPct = pctScores.length ? Math.round(pctScores.reduce((x, y) => x + y, 0) / pctScores.length) : 0;
          const bestPct = pctScores.length ? Math.max(...pctScores) : 0;

          const q = examSearchQuery.trim().toLowerCase();
          const filteredExams = exams.filter((ex) => {
            if (examSubjectFilter !== 'الكل' && ex.subject !== examSubjectFilter) return false;
            const hasAttempted = myAttempts.some((a) => a.examId === ex.id);
            if (examCompletionFilter === 'pending' && hasAttempted) return false;
            if (examCompletionFilter === 'done' && !hasAttempted) return false;
            if (!q) return true;
            return (
              String(ex.title || '').toLowerCase().includes(q) ||
              String(ex.subject || '').toLowerCase().includes(q) ||
              String(ex.category || '').toLowerCase().includes(q)
            );
          });

          if (exams.length === 0) {
            return (
              <div className="bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-3xl p-12 text-center space-y-3 shadow-sm">
                <BookOpenCheck className="w-10 h-10 mx-auto text-[#9A7409] dark:text-[#C89B3C]/75" />
                <div className="font-bold text-slate-900 dark:text-white text-base">لا توجد امتحانات منشورة حالياً</div>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  يمكن للمالك والمشرفين إنشاء امتحانات ذكية تدعم الصور في الأسئلة والاختيارات والمقالي مع تصحيح يدوي للمدرس.
                </p>
                {canManageExamsOrAppeals && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingExamId(null);
                      setActiveTab('exam_builder');
                    }}
                    className="px-4 py-2.5 rounded-xl bg-[#C89B3C] text-[#0F1115] text-xs font-extrabold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    إنشاء أول امتحان الآن
                  </button>
                )}
              </div>
            );
          }

          return (
            <div className="space-y-5">
              {/* 4-KPI Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                {[
                  { label: 'إجمالي الامتحانات', value: String(exams.length), icon: BookOpenCheck, tone: 'text-[#0F766E] dark:text-[#14B8A6] bg-[#0F766E]/10 dark:bg-[#14B8A6]/15' },
                  { label: 'المحاولات المكتملة', value: String(myAttempts.length), icon: ClipboardCheck, tone: 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10' },
                  { label: 'متوسط النتيجة', value: `${avgPct}%`, icon: Award, tone: 'text-[#9A6F19] dark:text-[#E7C677] bg-[#C89B3C]/15' },
                  { label: 'أعلى نتيجة', value: `${bestPct}%`, icon: Sparkles, tone: 'text-[#0F766E] dark:text-[#5EEAD4] bg-[#0F766E]/10 dark:bg-[#14B8A6]/15' },
                ].map((k) => {
                  const KIcon = k.icon;
                  return (
                    <div
                      key={k.label}
                      className="rounded-2xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-4 flex items-center gap-3 shadow-sm"
                    >
                      <div className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 ${k.tone}`}>
                        <KIcon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xl font-extrabold tabular-nums text-slate-900 dark:text-white leading-tight">{k.value}</div>
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate mt-0.5">{k.label}</div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Search & Subject Filters */}
              <div className="rounded-2xl bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={examSearchQuery}
                    onChange={(e) => setExamSearchQuery(e.target.value)}
                    placeholder="ابحث عن امتحان أو مادة..."
                    className="w-full rounded-xl bg-slate-50 dark:bg-[#081326] border border-slate-200 dark:border-slate-700 pr-9 pl-3 py-2 text-xs outline-none focus:border-[#0F766E]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {([
                    { id: 'all', label: 'الكل' },
                    { id: 'pending', label: 'لم أبدأها' },
                    { id: 'done', label: 'مكتملة' },
                  ] as const).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setExamCompletionFilter(st.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                        examCompletionFilter === st.id
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-slate-100 dark:bg-[#081326] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                  <span className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-1" />
                  {subjects.map((sub) => (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => setExamSubjectFilter(sub)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                        examSubjectFilter === sub
                          ? 'bg-manara-accent text-white shadow-sm'
                          : 'bg-slate-100 dark:bg-[#081326] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {sub}
                    </button>
                  ))}
                </div>
              </div>

              {filteredExams.length === 0 ? (
                <div className="bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد امتحانات مطابقة للبحث الحالي.
                </div>
              ) : (
                <div className="grid md:grid-cols-2 gap-5">
                  {filteredExams.map((ex) => {
                    const allQs = (ex.sections || []).flatMap((s: any) => s.questions || []);
                    const totalPts = allQs.reduce((sum: number, q: any) => sum + (Number(q.points) || 2), 0);
                    const hasEssayQ = allQs.some((q: any) => q.type === 'essay');
                    const hasImages = allQs.some(
                      (q: any) =>
                        Boolean(q.questionImageUrl) ||
                        Boolean(q.modelAnswerImageUrl) ||
                        (q.choiceImages && Object.keys(q.choiceImages).length > 0)
                    );
                    const exAttempts = myAttempts.filter((a) => a.examId === ex.id);
                    const bestExPct = exAttempts.reduce((max, a) => {
                      const t = Number(a.totalPoints || a.maxScore || totalPts || 0);
                      const s = Number(a.score ?? a.totalScore ?? 0);
                      return t > 0 ? Math.max(max, Math.round((s / t) * 100)) : max;
                    }, 0);

                    return (
                      <div
                        key={ex.id}
                        className="group bg-white dark:bg-[#0F1319] border border-slate-200/80 dark:border-slate-800 hover:border-[#0F766E]/60 dark:hover:border-sky-400/50 transition-all rounded-3xl p-5 space-y-4 shadow-sm flex flex-col justify-between"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="text-xs text-[#9A7409] dark:text-[#C89B3C] font-bold flex flex-wrap items-center gap-1.5">
                                <span>{ex.subject}</span>
                                <span>·</span>
                                <span>{ex.category || 'امتحان تدريبي'}</span>
                                <span>·</span>
                                <span className="tabular-nums inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  {ex.durationMinutes} دقيقة
                                </span>
                              </div>
                              <h3 dir="auto" className="text-lg font-extrabold text-slate-900 dark:text-white mt-1 bidi-safe">
                                {ex.title}
                              </h3>
                            </div>

                            {canManageExamsOrAppeals && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleEditExamInBuilder(ex)}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#081326] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#C89B3C] text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Pencil className="w-3.5 h-3.5 text-[#9A7409] dark:text-[#C89B3C]" />
                                  تعديل
                                </button>
                                {confirmDeleteExamId === ex.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteExam(ex.id)}
                                      className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                                    >
                                      تأكيد الحذف
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteExamId(null)}
                                      className="px-2 py-1.5 rounded-lg bg-slate-200 dark:bg-white/10 text-xs"
                                    >
                                      إلغاء
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteExamId(ex.id)}
                                    className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60"
                                    title="حذف الامتحان"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                            <span>{allQs.length} سؤال</span>
                            <span>·</span>
                            <span>{totalPts} درجة</span>
                            {hasEssayQ && (
                              <>
                                <span>·</span>
                                <span className="font-sans font-bold text-amber-700 dark:text-amber-300">
                                  يتضمن مقالي
                                </span>
                              </>
                            )}
                            {hasImages && (
                              <>
                                <span>·</span>
                                <span className="font-sans font-bold text-sky-700 dark:text-[#5EEAD4]">
                                  أسئلة بالصور
                                </span>
                              </>
                            )}
                          </div>

                          {exAttempts.length > 0 && (
                            <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 px-3 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>{exAttempts.length} محاولة · أفضل درجة {bestExPct}%</span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                          {(['نموذج أ', 'نموذج ب', 'نموذج ج'] as const).map((mdl, idx) => (
                            <button
                              key={mdl}
                              type="button"
                              onClick={() => startExam(ex, mdl)}
                              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap transition active:scale-[0.98] ${
                                idx === 0
                                  ? 'bg-manara-accent hover:opacity-95 text-white shadow-sm'
                                  : 'bg-slate-100 dark:bg-[#081326] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-manara-accent'
                              }`}
                            >
                              بدء ({mdl})
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* TAB 3: EXAM RUNNER (IMAGES, TIMER, AUTO-SAVE, QUESTION MAP, REVIEW FLAG, ESSAY IMAGE UPLOAD) */}
        {activeTab === 'exam_runner' && runningExam && (() => {
          const answeredCount = flatQuestions.filter((q) => Boolean(answers[q.id]?.trim() || answerImages[q.id])).length;
          const unansweredCount = Math.max(0, flatQuestions.length - answeredCount);
          const progressPct = flatQuestions.length > 0 ? Math.round((answeredCount / flatQuestions.length) * 100) : 0;
          const isLowTime = examSecondsLeft > 0 && examSecondsLeft <= 300;
          const requestSubmit = () => {
            if (unansweredCount > 0) {
              setConfirmSubmitOpen(true);
            } else {
              void submitExam();
            }
          };
          return (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 bg-[#FAFAF8] dark:bg-[#0F1319] border border-[#E5E5DF] dark:border-white/10 rounded-3xl p-6 space-y-5 shadow-sm">
              <div className="space-y-3 pb-4 border-b border-[#E5E5DF] dark:border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#9A6F19] dark:text-[#E7C677] font-extrabold">
                      الامتحانات والواجبات · {runningExam.title} ({examModelLabel})
                    </div>
                    <div className="text-xs text-[#6B7280] dark:text-[#8E96A3] mt-0.5">
                      {flatQuestions[currentQIdx]?.sectionTitle || 'القسم الرئيسي'} · اختصارات: الأسهم للتنقل · F للمراجعة
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className={`px-3.5 py-1.5 rounded-xl border font-mono-num text-sm font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap ${
                      isLowTime
                        ? 'bg-rose-600 text-white border-rose-500 animate-pulse'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                    }`}>
                      <Clock className="w-4 h-4" />
                      {String(Math.floor(examSecondsLeft / 60)).padStart(2, '0')}:{String(examSecondsLeft % 60).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenAiWithContext('exam', flatQuestions[currentQIdx]?.prompt || '')}
                      className="px-3 py-1.5 rounded-xl bg-[#C89B3C]/12 border border-[#C89B3C]/35 text-xs text-[#7A550E] dark:text-[#E7C677] font-bold flex items-center gap-1 whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      توضيح السؤال بالذكاء الاصطناعي
                    </button>
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#6B7280] dark:text-[#8E96A3] tabular-nums">
                    <span>تقدم الإجابة: {answeredCount} من {flatQuestions.length} سؤال</span>
                    <span className="text-[#0F766E] dark:text-[#14B8A6]">{progressPct}%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#EFEFEA] dark:bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-l from-[#0F766E] to-[#14B8A6] transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
                {confirmSubmitOpen && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C89B3C]/45 bg-[#C89B3C]/10 p-3.5 text-xs">
                    <span className="font-bold text-[#7A550E] dark:text-[#E7C677]">
                      تبقى {unansweredCount} أسئلة بدون إجابة. هل تريد تسليم الامتحان الآن؟
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmSubmitOpen(false)}
                        className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#0D1016] border border-[#E5E5DF] dark:border-white/10 font-bold text-[#11151B] dark:text-[#F5F5F2]"
                      >
                        العودة للمراجعة
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmSubmitOpen(false);
                          void submitExam();
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold"
                      >
                        تأكيد التسليم
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {flatQuestions[currentQIdx] && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-bold text-slate-700 dark:text-slate-200 font-mono-num">
                      السؤال {currentQIdx + 1} من {flatQuestions.length} ({flatQuestions[currentQIdx].points} درجات)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const qid = flatQuestions[currentQIdx].id;
                        setFlaggedIds((f) => (f.includes(qid) ? f.filter((x) => x !== qid) : [...f, qid]));
                      }}
                      className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 font-bold border transition ${
                        flaggedIds.includes(flatQuestions[currentQIdx].id)
                          ? 'bg-amber-500 text-slate-950 border-amber-500'
                          : 'bg-slate-100 dark:bg-[#0F1115] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <Flag className="w-3.5 h-3.5" />
                      {flaggedIds.includes(flatQuestions[currentQIdx].id) ? 'محدد للمراجعة' : 'تحديد للمراجعة'}
                    </button>
                  </div>

                  <div className="rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 p-4 space-y-3">
                    {(flatQuestions[currentQIdx].syllabusUnit || flatQuestions[currentQIdx].difficulty) && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        {flatQuestions[currentQIdx].syllabusUnit && (
                          <span className="rounded-lg bg-[#0F766E]/10 dark:bg-[#14B8A6]/15 px-2.5 py-1 text-[#0F766E] dark:text-[#5EEAD4]">
                            {flatQuestions[currentQIdx].syllabusUnit}
                          </span>
                        )}
                        {flatQuestions[currentQIdx].difficulty && (
                          <span className="rounded-lg bg-[#C89B3C]/15 px-2.5 py-1 text-[#7A550E] dark:text-[#E7C677]">
                            {flatQuestions[currentQIdx].difficulty}
                          </span>
                        )}
                      </div>
                    )}
                    <h3 dir="auto" className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-relaxed bidi-safe">
                      {flatQuestions[currentQIdx].prompt}
                    </h3>
                    {sanitizeMediaSrc(flatQuestions[currentQIdx].questionImageUrl) && (
                      <button
                        type="button"
                        onClick={() => setLightboxImageUrl(sanitizeMediaSrc(flatQuestions[currentQIdx].questionImageUrl))}
                        className="block rounded-xl overflow-hidden border border-slate-200 dark:border-white/15 bg-white dark:bg-[#14171D] p-1.5 hover:border-[#C89B3C] transition"
                      >
                        <img
                          src={sanitizeMediaSrc(flatQuestions[currentQIdx].questionImageUrl)}
                          alt="صورة السؤال"
                          referrerPolicy="no-referrer"
                          className="max-h-72 w-auto rounded-lg object-contain mx-auto"
                        />
                        <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#9A7409] dark:text-[#C89B3C]">
                          <ZoomIn className="w-3.5 h-3.5" />
                          اضغط لتكبير صورة السؤال
                        </span>
                      </button>
                    )}
                  </div>

                  {(flatQuestions[currentQIdx].type === 'mcq' || flatQuestions[currentQIdx].type === 'tf') && (
                    <div className="space-y-2.5">
                      {(flatQuestions[currentQIdx].choices || []).map((ch: string, chIdx: number) => {
                        const qItem = flatQuestions[currentQIdx];
                        const selected = answers[qItem.id] === ch;
                        const choiceImg = sanitizeMediaSrc(
                          qItem._choiceImageMap?.[ch] ||
                            qItem.choiceImages?.[String(chIdx)] ||
                            qItem.choiceImages?.[ch]
                        );
                        return (
                          <div
                            key={`${ch}_${chIdx}`}
                            onClick={() => setAnswers({ ...answers, [qItem.id]: ch })}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setAnswers({ ...answers, [qItem.id]: ch });
                              }
                            }}
                            className={`w-full text-right px-4 py-3.5 rounded-xl border text-sm font-semibold transition-all cursor-pointer space-y-2 ${
                              selected
                                ? 'bg-[#0F766E]/10 dark:bg-[#14B8A6]/15 text-[#0F1319] dark:text-[#F5F5F2] border-[#0F766E] dark:border-[#14B8A6] ring-1 ring-[#0F766E]/30 dark:ring-[#14B8A6]/30'
                                : 'bg-white dark:bg-[#090B0E] border-[#E5E5DF] dark:border-white/10 hover:border-[#0F766E]/60 dark:hover:border-[#14B8A6]/50 text-[#11151B] dark:text-[#E5E7EB]'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <span
                                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition ${
                                  selected
                                    ? 'border-[#0F766E] dark:border-[#14B8A6]'
                                    : 'border-slate-300 dark:border-slate-600'
                                }`}
                              >
                                {selected && <span className="w-2.5 h-2.5 rounded-full bg-[#0F766E] dark:bg-[#14B8A6]" />}
                              </span>
                              <span dir="auto" className="flex-1 bidi-safe">{ch}</span>
                            </div>
                            {choiceImg && (
                              <div className="pr-8 flex items-center gap-3">
                                <img
                                  src={choiceImg}
                                  alt={`صورة الاختيار ${ch}`}
                                  referrerPolicy="no-referrer"
                                  className="max-h-36 rounded-lg border border-slate-200 dark:border-white/15 object-contain bg-white dark:bg-[#14171D]"
                                />
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setLightboxImageUrl(choiceImg);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1C2028] text-[11px] font-bold text-[#9A7409] dark:text-[#C89B3C] flex items-center gap-1"
                                >
                                  <ZoomIn className="w-3.5 h-3.5" />
                                  تكبير
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {(flatQuestions[currentQIdx].type === 'fill' || flatQuestions[currentQIdx].type === 'matching') && (
                    <div className="space-y-3">
                      {flatQuestions[currentQIdx].pairs && (
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0F1115] text-xs text-slate-700 dark:text-slate-300 space-y-1">
                          <div>الربط المطلوب (اكتب الإجابة بصيغة أ:ب|ج:د):</div>
                          {flatQuestions[currentQIdx].pairs.map((pr: any, i: number) => (
                            <div key={i}>• {pr.left} ↔ {pr.right}</div>
                          ))}
                        </div>
                      )}
                      <input
                        type="text"
                        dir="auto"
                        value={answers[flatQuestions[currentQIdx].id] || ''}
                        onChange={(e) => setAnswers({ ...answers, [flatQuestions[currentQIdx].id]: e.target.value })}
                        placeholder="اكتب إجابتك هنا (تُحفظ تلقائياً)..."
                        className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/15 text-sm text-slate-900 dark:text-slate-100 bidi-safe"
                      />
                    </div>
                  )}

                  {flatQuestions[currentQIdx].type === 'essay' && (
                    <div className="space-y-3">
                      <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30 text-xs text-amber-900 dark:text-amber-200 font-semibold">
                        سؤال مقالي: يمكنك كتابة الحل نصياً أو رفع صورة واضحة لورقة الحل ليصححها المدرس يدوياً.
                      </div>
                      <textarea
                        rows={5}
                        dir="auto"
                        value={answers[flatQuestions[currentQIdx].id] || ''}
                        onChange={(e) => setAnswers({ ...answers, [flatQuestions[currentQIdx].id]: e.target.value })}
                        placeholder="اكتب الإجابة المقالية التفصيلية هنا..."
                        className="w-full p-4 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/15 text-sm text-slate-900 dark:text-slate-100 bidi-safe"
                      />
                    </div>
                  )}

                  {(flatQuestions[currentQIdx].type === 'essay' || flatQuestions[currentQIdx].type === 'fill') && (
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                          <ImageIcon className="w-4 h-4 text-[#9A7409] dark:text-[#C89B3C]" />
                          إرفاق صورة للإجابة / خطوات الحل (اختياري)
                        </span>
                        <label className="px-3 py-1.5 rounded-lg bg-[#C89B3C] text-[#0F1115] text-xs font-extrabold cursor-pointer whitespace-nowrap">
                          رفع صورة الحل
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              const qid = flatQuestions[currentQIdx]?.id;
                              e.target.value = '';
                              if (!file || !qid) return;
                              try {
                                const compact = await prepareCompactStudyImageDataUrl(file, 680, 56000);
                                setAnswerImages((prev) => ({ ...prev, [qid]: compact }));
                                setAnswerSavedAt(Date.now());
                              } catch (err: any) {
                                setStatusMsg(err?.message || 'تعذر تجهيز صورة الإجابة.');
                              }
                            }}
                          />
                        </label>
                      </div>
                      {sanitizeMediaSrc(answerImages[flatQuestions[currentQIdx].id]) && (
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <img
                            src={sanitizeMediaSrc(answerImages[flatQuestions[currentQIdx].id])}
                            alt="صورة إجابتك"
                            onClick={() => setLightboxImageUrl(sanitizeMediaSrc(answerImages[flatQuestions[currentQIdx].id]))}
                            className="max-h-40 rounded-lg border border-slate-300 dark:border-white/15 object-contain cursor-zoom-in bg-white dark:bg-[#1C2028]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const qid = flatQuestions[currentQIdx].id;
                              setAnswerImages((prev) => {
                                const next = { ...prev };
                                delete next[qid];
                                return next;
                              });
                            }}
                            className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 text-xs font-bold"
                          >
                            حذف الصورة
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-white/10">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCurrentQIdx((i) => Math.max(0, i - 1))}
                        disabled={currentQIdx === 0}
                        className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 text-xs font-bold disabled:opacity-40 whitespace-nowrap"
                      >
                        السؤال السابق
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            localStorage.setItem(
                              `manara_exam_draft_${runningExam.id}`,
                              JSON.stringify({ answers, answerImages })
                            );
                          } catch {
                            // ignore
                          }
                          setAnswerSavedAt(Date.now());
                        }}
                        className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#0F1115] border border-slate-300 dark:border-[#C89B3C]/40 text-slate-800 dark:text-[#C89B3C] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap hover:bg-slate-200 dark:hover:bg-[#14171D]"
                      >
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        حفظ الإجابة
                      </button>
                      {answerSavedAt > 0 && Date.now() - answerSavedAt < 4000 && (
                        <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                          تم الحفظ ✓
                        </span>
                      )}
                    </div>
                    {currentQIdx + 1 < flatQuestions.length ? (
                      <button
                        type="button"
                        onClick={() => setCurrentQIdx((i) => i + 1)}
                        className="px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-extrabold whitespace-nowrap shadow-sm"
                      >
                        السؤال التالي
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={requestSubmit}
                        className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold whitespace-nowrap shadow-sm"
                      >
                        إنهاء وتسليم الامتحان
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Question Map */}
            <div className="lg:col-span-4 bg-[#FAFAF8] dark:bg-[#0F1319] border border-[#E5E5DF] dark:border-white/10 rounded-3xl p-5 space-y-4 shadow-sm lg:sticky lg:top-28">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-[#11151B] dark:text-[#E7C677] text-sm">خريطة الأسئلة</h3>
                <span className="font-mono-num text-xs font-bold text-[#6B7280] dark:text-[#8E96A3]">
                  {answeredCount}/{flatQuestions.length} مجاب
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#EFEFEA] dark:bg-white/[0.05] p-1 text-[11px] font-bold">
                {([
                  { id: 'all', label: `الكل (${flatQuestions.length})` },
                  { id: 'unanswered', label: `متبقي (${unansweredCount})` },
                  { id: 'flagged', label: `مراجعة (${flaggedIds.length})` },
                ] as const).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setQMapFilter(chip.id)}
                    className={`rounded-lg py-1.5 transition ${
                      qMapFilter === chip.id
                        ? 'bg-white dark:bg-[#131820] text-[#0F766E] dark:text-[#14B8A6] shadow-sm'
                        : 'text-[#6B7280] dark:text-[#8E96A3]'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-5 gap-2">
                {flatQuestions.map((q, i) => {
                  const answered = Boolean(answers[q.id]?.trim() || answerImages[q.id]);
                  const flagged = flaggedIds.includes(q.id);
                  if (qMapFilter === 'unanswered' && answered) return null;
                  if (qMapFilter === 'flagged' && !flagged) return null;
                  const isCurr = i === currentQIdx;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentQIdx(i)}
                      className={`relative h-10 rounded-xl font-mono-num text-xs font-extrabold border-2 transition ${
                        isCurr
                          ? 'border-[#0F766E] dark:border-[#14B8A6] bg-[#0F766E] dark:bg-[#14B8A6] text-white dark:text-[#090B0E] shadow-sm'
                          : flagged
                          ? 'border-[#C89B3C] bg-[#C89B3C]/15 text-[#7A550E] dark:text-[#E7C677]'
                          : answered
                          ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-[#E5E5DF] dark:border-white/10 bg-white dark:bg-[#090B0E] text-[#6B7280] dark:text-[#8E96A3]'
                      }`}
                    >
                      {i + 1}
                      {flagged && !isCurr && (
                        <span className="absolute -top-1 -left-1 w-2.5 h-2.5 rounded-full bg-[#C89B3C] border border-white dark:border-[#0F1319]" />
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6B7280] dark:text-[#8E96A3] pt-1 border-t border-[#E5E5DF] dark:border-white/10">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-[#0F766E] dark:bg-[#14B8A6]" /> الحالي
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-emerald-500" /> مجاب
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded bg-[#C89B3C]" /> مراجعة
                </span>
              </div>
              <div className="text-[11px] text-[#6B7280] dark:text-[#8E96A3]">يتم حفظ إجاباتك ووقتك تلقائياً — حتى لو أعدت تحميل الصفحة.</div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={requestSubmit}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold transition shadow-sm"
                >
                  تسليم الامتحان الآن
                </button>
                <button
                  type="button"
                  onClick={() => startExam(runningExam, examModelLabel, true)}
                  className="w-full py-2 rounded-xl border border-[#E5E5DF] dark:border-white/10 text-[11px] font-bold text-[#6B7280] dark:text-[#8E96A3] hover:text-[#11151B] dark:hover:text-white transition"
                >
                  إعادة البدء من الصفر (مسح المسودة)
                </button>
              </div>
            </div>
          </div>
          );
        })()}

        {/* TAB 4: RESULTS, BREAKDOWN WITH IMAGES, TEACHER FEEDBACK & APPEALS */}
        {activeTab === 'results_appeals' && (
          <div className="space-y-6">
            {lastSubmittedAttempt && (
              <div className="bg-white dark:bg-[#0F1319] border border-amber-500/60 ring-1 ring-amber-500/20 rounded-2xl p-6 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-[#9A7409] dark:text-[#C89B3C] font-bold">نتيجة الامتحان والمراجعة</span>
                      <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${getAttemptStatusMeta(lastSubmittedAttempt).className}`}>
                        {getAttemptStatusMeta(lastSubmittedAttempt).label}
                      </span>
                    </div>
                    <h2 dir="auto" className="text-xl font-extrabold text-slate-900 dark:text-white mt-1 bidi-safe">
                      {lastSubmittedAttempt.examTitle}
                    </h2>
                    {lastSubmittedAttempt.gradedBy && (
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        تم التصحيح بواسطة: <strong className="text-slate-800 dark:text-slate-200">{lastSubmittedAttempt.gradedBy}</strong>
                        {lastSubmittedAttempt.generalNote ? ` — ${lastSubmittedAttempt.generalNote}` : ''}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-2xl font-extrabold font-mono-num text-[#9A6F19] dark:text-[#E7C677]">
                      {lastSubmittedAttempt.score} / {lastSubmittedAttempt.maxScore}
                      {Number(lastSubmittedAttempt.maxScore) > 0 && (
                        <span className="mr-2 text-sm text-[#0F766E] dark:text-[#14B8A6]">
                          ({Math.round((Number(lastSubmittedAttempt.score || 0) / Number(lastSubmittedAttempt.maxScore)) * 100)}%)
                        </span>
                      )}
                    </span>
                    {(() => {
                      const targetExam = exams.find((ex) => ex.id === lastSubmittedAttempt.examId);
                      return targetExam ? (
                        <button
                          type="button"
                          onClick={() => startExam(targetExam, 'نموذج أ', true)}
                          className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D9488] text-white text-xs font-bold flex items-center gap-1.5"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          إعادة الامتحان
                        </button>
                      ) : null;
                    })()}
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-3.5 py-2 rounded-xl bg-[#EFEFEA] dark:bg-[#090B0E] border border-[#E5E5DF] dark:border-white/15 text-xs font-bold flex items-center gap-1.5"
                    >
                      <Printer className="w-4 h-4" />
                      طباعة PDF
                    </button>
                  </div>
                </div>

                {(() => {
                  const list = Array.isArray(lastSubmittedAttempt.breakdown) ? lastSubmittedAttempt.breakdown : [];
                  const correctCnt = list.filter((x: any) => !x.pendingManual && x.isCorrect).length;
                  const wrongCnt = list.filter((x: any) => !x.pendingManual && !x.isCorrect).length;
                  const pendingCnt = list.filter((x: any) => Boolean(x.pendingManual)).length;
                  return (
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-2.5">
                          <div className="font-mono-num text-base font-extrabold text-emerald-700 dark:text-emerald-300">{correctCnt}</div>
                          <div className="text-[11px] font-bold text-[#6B7280] dark:text-[#8E96A3]">صحيحة</div>
                        </div>
                        <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-2.5">
                          <div className="font-mono-num text-base font-extrabold text-rose-700 dark:text-rose-300">{wrongCnt}</div>
                          <div className="text-[11px] font-bold text-[#6B7280] dark:text-[#8E96A3]">أخطاء للمراجعة</div>
                        </div>
                        <div className="rounded-xl bg-[#C89B3C]/12 border border-[#C89B3C]/30 p-2.5">
                          <div className="font-mono-num text-base font-extrabold text-[#9A6F19] dark:text-[#E7C677]">{pendingCnt}</div>
                          <div className="text-[11px] font-bold text-[#6B7280] dark:text-[#8E96A3]">بانتظار التصحيح</div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {([
                          { id: 'all', label: `عرض الكل (${list.length})` },
                          { id: 'wrong', label: `الأخطاء فقط (${wrongCnt})` },
                          { id: 'correct', label: `الصحيحة (${correctCnt})` },
                        ] as const).map((rf) => (
                          <button
                            key={rf.id}
                            type="button"
                            onClick={() => setReviewFilter(rf.id)}
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition ${
                              reviewFilter === rf.id
                                ? 'bg-[#0F766E] text-white'
                                : 'bg-[#EFEFEA] dark:bg-white/[0.06] text-[#6B7280] dark:text-[#8E96A3]'
                            }`}
                          >
                            {rf.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                <div className="space-y-3">
                  {(lastSubmittedAttempt.breakdown || [])
                    .filter((b: any) => {
                      if (reviewFilter === 'wrong') return !b.pendingManual && !b.isCorrect;
                      if (reviewFilter === 'correct') return !b.pendingManual && Boolean(b.isCorrect);
                      return true;
                    })
                    .map((b: any, i: number) => (
                    <div key={i} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs space-y-2">
                      <div className="flex items-start justify-between gap-2 font-bold">
                        <span dir="auto" className="bidi-safe text-sm text-slate-900 dark:text-white">{b.prompt}</span>
                        <span className={`font-mono-num shrink-0 ${b.pendingManual ? 'text-amber-600 dark:text-amber-300' : b.isCorrect ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {b.pendingManual ? `بانتظار التصحيح (${b.max})` : `${b.earned} / ${b.max}`}
                        </span>
                      </div>

                      {sanitizeMediaSrc(b.questionImageUrl) && (
                        <img
                          src={sanitizeMediaSrc(b.questionImageUrl)}
                          alt="صورة السؤال"
                          onClick={() => setLightboxImageUrl(sanitizeMediaSrc(b.questionImageUrl))}
                          className="max-h-36 rounded-lg border border-slate-200 dark:border-white/15 object-contain cursor-zoom-in"
                        />
                      )}

                      <div className="grid sm:grid-cols-2 gap-2.5 pt-1">
                        <div className="p-2.5 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 space-y-1.5">
                          <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">إجابتك:</div>
                          <div dir="auto" className="text-slate-800 dark:text-slate-100 whitespace-pre-wrap bidi-safe">
                            {b.userAns || (b.userImageAns ? 'مرفق صورة للإجابة' : 'بدون إجابة')}
                          </div>
                          {sanitizeMediaSrc(b.userImageAns) && (
                            <img
                              src={sanitizeMediaSrc(b.userImageAns)}
                              alt="صورة إجابة الطالب"
                              onClick={() => setLightboxImageUrl(sanitizeMediaSrc(b.userImageAns))}
                              className="max-h-32 rounded-lg border border-slate-200 dark:border-white/15 object-contain cursor-zoom-in"
                            />
                          )}
                        </div>

                        <div className="p-2.5 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 space-y-1.5">
                          <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">الإجابة النموذجية:</div>
                          <div dir="auto" className="text-emerald-700 dark:text-emerald-300 whitespace-pre-wrap bidi-safe">
                            {b.pendingManual ? 'تظهر بعد اعتماد التصحيح اليدوي' : b.correctAnswer || '—'}
                          </div>
                          {!b.pendingManual && sanitizeMediaSrc(b.modelAnswerImageUrl) && (
                            <img
                              src={sanitizeMediaSrc(b.modelAnswerImageUrl)}
                              alt="صورة الإجابة النموذجية"
                              onClick={() => setLightboxImageUrl(sanitizeMediaSrc(b.modelAnswerImageUrl))}
                              className="max-h-32 rounded-lg border border-slate-200 dark:border-white/15 object-contain cursor-zoom-in"
                            />
                          )}
                        </div>
                      </div>

                      {b.explanation && (
                        <div className="px-3.5 py-2.5 rounded-xl bg-[#0F766E]/[0.08] dark:bg-[#14B8A6]/[0.1] border border-[#0F766E]/25 dark:border-[#14B8A6]/30 text-[#0F1319] dark:text-[#E5E7EB] leading-relaxed">
                          <strong className="text-[#0F766E] dark:text-[#5EEAD4]">فكرة الحل والشرح: </strong>
                          <span dir="auto" className="bidi-safe">{b.explanation}</span>
                        </div>
                      )}

                      {b.teacherFeedback && (
                        <div className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-[#1C2028] border border-amber-200 dark:border-[#C89B3C]/30 text-amber-900 dark:text-amber-200">
                          <strong>ملاحظة المدرس:</strong> {b.teacherFeedback}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-3 shadow-sm">
                <h3 className="font-bold text-[#9A7409] dark:text-[#C89B3C]">سجل الامتحانات ومقارنة المحاولات</h3>
                {attempts.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">لا توجد محاولات اختبارية مسجلة بعد.</p>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto">
                    {attempts.map((a) => {
                      const meta = getAttemptStatusMeta(a);
                      return (
                        <div key={a.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 dark:text-white truncate">{a.examTitle}</span>
                            <span className="font-mono-num text-[#9A7409] dark:text-[#C89B3C] font-bold shrink-0">{a.score} / {a.maxScore}</span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500 dark:text-slate-400">
                            <div className="flex items-center gap-2">
                              <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${meta.className}`}>{meta.label}</span>
                              <span className="font-mono-num">{String(a.createdAt || '').slice(0, 10)}</span>
                            </div>
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => setLastSubmittedAttempt(a)}
                                className="text-[#0F766E] dark:text-[#14B8A6] font-bold underline"
                              >
                                عرض التفاصيل
                              </button>
                              <button
                                type="button"
                                onClick={() => setAppealTargetId(a.id)}
                                className="text-[#9A7409] dark:text-[#C89B3C] underline"
                              >
                                رفع تظلم
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {appealTargetId && (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-[#C89B3C]/40 space-y-2">
                    <div className="text-xs font-bold text-[#9A7409] dark:text-[#C89B3C]">تقديم تظلم إلكتروني</div>
                    <textarea
                      rows={2}
                      value={appealReason}
                      onChange={(e) => setAppealReason(e.target.value)}
                      placeholder="اذكر سبب التظلم ورقم السؤال..."
                      className="w-full p-2.5 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch('/api/platform/exams/appeals', {
                          method: 'POST',
                          body: JSON.stringify({ attemptId: appealTargetId, reason: appealReason }),
                        });
                        setAppealTargetId('');
                        setAppealReason('');
                        setStatusMsg('تم إرسال التظلم بنجاح للمسؤول المخول.');
                        void loadExams();
                      }}
                      className="px-4 py-1.5 rounded-lg bg-[#C89B3C] text-[#0F1115] text-xs font-bold"
                    >
                      إرسال التظلم
                    </button>
                  </div>
                )}
              </div>

              <div className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-3 shadow-sm">
                <h3 className="font-bold text-[#9A7409] dark:text-[#C89B3C]">التظلمات وإعادة التصحيح المعتمدة</h3>
                {appeals.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">لا توجد تظلمات حالياً.</p>
                ) : (
                  <div className="space-y-3">
                    {appeals.map((ap) => (
                      <div key={ap.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs space-y-2">
                        <div className="flex items-center justify-between font-bold">
                          <span>{ap.userName} · {ap.examTitle}</span>
                          <span className={ap.status === 'resolved' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-300'}>
                            {ap.status === 'resolved' ? 'تم الحسم' : 'قيد المراجعة'}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{ap.reason}</p>
                        {isStaff ? (
                          ap.status !== 'resolved' && (
                            <div className="flex gap-2 pt-1">
                              <input
                                type="number"
                                placeholder="الدرجة الجديدة"
                                value={regradeInputs[ap.id]?.newScore || ''}
                                onChange={(e) =>
                                  setRegradeInputs({ ...regradeInputs, [ap.id]: { newScore: e.target.value, note: regradeInputs[ap.id]?.note || '' } })
                                }
                                className="w-24 px-2 py-1 rounded bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10"
                              />
                              <input
                                type="text"
                                placeholder="ملاحظة المراجعة"
                                value={regradeInputs[ap.id]?.note || ''}
                                onChange={(e) =>
                                  setRegradeInputs({ ...regradeInputs, [ap.id]: { newScore: regradeInputs[ap.id]?.newScore || '', note: e.target.value } })
                                }
                                className="flex-1 px-2 py-1 rounded bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/platform/exams/appeals/${ap.id}/resolve`, {
                                    method: 'POST',
                                    body: JSON.stringify(regradeInputs[ap.id] || { newScore: 10, note: 'تم التعديل' }),
                                  });
                                  void loadExams();
                                }}
                                className="px-3 py-1 rounded bg-emerald-500 text-slate-950 font-bold"
                              >
                                اعتماد
                              </button>
                            </div>
                          )
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: MANUAL ESSAY GRADING QUEUE (TEACHERS & STAFF) */}
        {activeTab === 'manual_grading' && canManageExamsOrAppeals && (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-extrabold text-[#9A7409] dark:text-[#C89B3C] flex items-center gap-2 text-base">
                  <ClipboardCheck className="w-5 h-5" />
                  صندوق تصحيح الأسئلة المقالية
                </h2>
                <span className="font-mono-num text-xs font-bold text-slate-500 dark:text-slate-300">
                  {pendingGradingAttempts.length} معلق
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-[#0F1115] p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setGradingFilter('pending')}
                  className={`py-2 rounded-lg transition ${
                    gradingFilter === 'pending'
                      ? 'bg-[#C89B3C] text-[#0F1115] shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  بانتظار التصحيح ({pendingGradingAttempts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setGradingFilter('graded')}
                  className={`py-2 rounded-lg transition ${
                    gradingFilter === 'graded'
                      ? 'bg-[#C89B3C] text-[#0F1115] shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  المصححة ({attempts.filter((a) => !isPendingManualAttempt(a)).length})
                </button>
              </div>

              <div className="space-y-2.5 max-h-[600px] overflow-y-auto">
                {(gradingFilter === 'pending'
                  ? pendingGradingAttempts
                  : attempts.filter((a) => !isPendingManualAttempt(a))
                ).length === 0 ? (
                  <div className="p-8 text-center rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 space-y-2">
                    <FileCheck2 className="w-8 h-8 mx-auto text-emerald-500" />
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      {gradingFilter === 'pending' ? 'لا توجد إجابات مقالية بانتظار التصحيح حالياً' : 'لا توجد امتحانات مصححة بعد'}
                    </div>
                  </div>
                ) : (
                  (gradingFilter === 'pending'
                    ? pendingGradingAttempts
                    : attempts.filter((a) => !isPendingManualAttempt(a))
                  ).map((att) => {
                    const isSelected = selectedGradingAttemptId === att.id;
                    const essayCount = (att.breakdown || []).filter(
                      (b: any) => b.type === 'essay' || b.pendingManual
                    ).length;
                    return (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => handleOpenAttemptForGrading(att)}
                        className={`w-full text-right p-3.5 rounded-xl border transition space-y-1.5 ${
                          isSelected
                            ? 'border-[#C89B3C] ring-1 ring-[#C89B3C]/30 bg-amber-50/70 dark:bg-[#C89B3C]/10'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#081428] hover:border-[#C89B3C]/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                            {att.userName || 'طالب المنارة'}
                          </span>
                          <span className="font-mono-num text-xs font-extrabold text-[#9A7409] dark:text-[#C89B3C] shrink-0">
                            {att.score} / {att.maxScore}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
                          {att.examTitle}
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono-num">{att.userAiId || ''} · {essayCount} سؤال مقالي</span>
                          <span className="font-mono-num">{String(att.createdAt || '').slice(0, 10)}</span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="lg:col-span-7">
              {(() => {
                const targetAttempt = attempts.find((a) => a.id === selectedGradingAttemptId);
                if (!targetAttempt) {
                  return (
                    <div className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-12 text-center space-y-2 shadow-sm">
                      <ClipboardCheck className="w-10 h-10 mx-auto text-[#9A7409] dark:text-[#C89B3C]/80" />
                      <div className="font-bold text-slate-900 dark:text-white">اختر ورقة طالب لمراجعة المقالي واعتماد الدرجة</div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        ستظهر هنا نصوص وصور إجابات الطالب مع النموذج الإرشادي وحقول رصد الدرجات والملاحظات.
                      </p>
                    </div>
                  );
                }

                const essayItems = (targetAttempt.breakdown || []).filter(
                  (b: any) => b.type === 'essay' || b.pendingManual
                );
                const objectiveEarned = (targetAttempt.breakdown || [])
                  .filter((b: any) => !(b.type === 'essay' || b.pendingManual))
                  .reduce((s: number, b: any) => s + (Number(b.earned) || 0), 0);
                const essayDraftTotal = essayItems.reduce((s: number, b: any) => {
                  const val = Number(gradingInputs[b.questionId]?.score ?? b.earned ?? 0);
                  return s + Math.min(Number(b.max) || 1, Math.max(0, Number.isFinite(val) ? val : 0));
                }, 0);

                return (
                  <div className="bg-white dark:bg-[#0F1319] border border-amber-500/50 ring-1 ring-amber-500/15 rounded-2xl p-6 space-y-5 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-white/10">
                      <div>
                        <div className="text-xs font-bold text-[#9A7409] dark:text-[#C89B3C]">
                          تصحيح ورقة الطالب: {targetAttempt.userName} ({targetAttempt.userAiId || 'طالب'})
                        </div>
                        <h3 dir="auto" className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5 bidi-safe">
                          {targetAttempt.examTitle}
                        </h3>
                      </div>
                      <div className="rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 px-4 py-2 text-left">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">المجموع التقديري بعد المقالي</div>
                        <div className="font-mono-num text-lg font-extrabold text-[#9A7409] dark:text-[#C89B3C]">
                          {objectiveEarned + essayDraftTotal} / {targetAttempt.maxScore}
                        </div>
                      </div>
                    </div>

                    {essayItems.length === 0 ? (
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0F1115] text-xs text-slate-600 dark:text-slate-300">
                        هذا الامتحان يتكون من أسئلة موضوعية مصححة تلقائياً فقط (المجموع: {targetAttempt.score}/{targetAttempt.maxScore}).
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {essayItems.map((b: any, idx: number) => {
                          const maxPts = Math.max(1, Number(b.max) || 2);
                          const currentScore = gradingInputs[b.questionId]?.score ?? String(b.earned ?? 0);
                          const currentFeedback = gradingInputs[b.questionId]?.feedback ?? String(b.teacherFeedback || '');
                          return (
                            <div
                              key={b.questionId || idx}
                              className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 space-y-3"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="space-y-1">
                                  <span className="text-[11px] font-bold text-[#9A7409] dark:text-[#C89B3C]">
                                    سؤال مقالي #{idx + 1} · من <span className="font-mono-num">{maxPts}</span> درجات
                                  </span>
                                  <div dir="auto" className="font-extrabold text-sm text-slate-900 dark:text-white bidi-safe">
                                    {b.prompt}
                                  </div>
                                </div>
                              </div>

                              {sanitizeMediaSrc(b.questionImageUrl) && (
                                <img
                                  src={sanitizeMediaSrc(b.questionImageUrl)}
                                  alt="صورة السؤال"
                                  onClick={() => setLightboxImageUrl(sanitizeMediaSrc(b.questionImageUrl))}
                                  className="max-h-36 rounded-lg border border-slate-200 dark:border-white/15 object-contain cursor-zoom-in"
                                />
                              )}

                              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                                <div className="p-3 rounded-xl bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 space-y-2">
                                  <div className="font-bold text-slate-700 dark:text-slate-200">إجابة الطالب:</div>
                                  <div dir="auto" className="text-slate-800 dark:text-slate-100 whitespace-pre-wrap bidi-safe">
                                    {b.userAns || (b.userImageAns ? 'أرفق الطالب صورة للحل أدناه' : 'لم يكتب الطالب نصاً')}
                                  </div>
                                  {sanitizeMediaSrc(b.userImageAns) && (
                                    <button
                                      type="button"
                                      onClick={() => setLightboxImageUrl(sanitizeMediaSrc(b.userImageAns))}
                                      className="block rounded-lg border border-[#C89B3C]/40 p-1 hover:border-[#C89B3C]"
                                    >
                                      <img
                                        src={sanitizeMediaSrc(b.userImageAns)}
                                        alt="صورة حل الطالب"
                                        className="max-h-40 rounded object-contain"
                                      />
                                      <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#9A7409] dark:text-[#C89B3C]">
                                        <ZoomIn className="w-3 h-3" />
                                        تكبير ورقة الطالب
                                      </span>
                                    </button>
                                  )}
                                </div>

                                <div className="p-3 rounded-xl bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 space-y-2">
                                  <div className="font-bold text-emerald-700 dark:text-emerald-300">النموذج الإرشادي للمدرس:</div>
                                  <div dir="auto" className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap bidi-safe">
                                    {b.correctAnswer || 'لا يوجد نص نموذج إرشادي'}
                                  </div>
                                  {sanitizeMediaSrc(b.modelAnswerImageUrl) && (
                                    <img
                                      src={sanitizeMediaSrc(b.modelAnswerImageUrl)}
                                      alt="صورة الإجابة النموذجية"
                                      onClick={() => setLightboxImageUrl(sanitizeMediaSrc(b.modelAnswerImageUrl))}
                                      className="max-h-36 rounded-lg border border-slate-200 dark:border-white/15 object-contain cursor-zoom-in"
                                    />
                                  )}
                                </div>
                              </div>

                              <div className="grid sm:grid-cols-12 gap-2.5 items-center pt-2 border-t border-slate-200 dark:border-white/10">
                                <div className="sm:col-span-5 flex items-center gap-2">
                                  <label className="text-xs font-bold whitespace-nowrap">الدرجة:</label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={maxPts}
                                    step={0.5}
                                    value={currentScore}
                                    onChange={(e) =>
                                      setGradingInputs((prev) => ({
                                        ...prev,
                                        [b.questionId]: {
                                          score: e.target.value,
                                          feedback: prev[b.questionId]?.feedback ?? currentFeedback,
                                        },
                                      }))
                                    }
                                    className="w-20 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/15 font-mono-num text-xs font-bold"
                                  />
                                  <div className="flex items-center gap-1">
                                    {[
                                      { label: '0', val: 0 },
                                      { label: 'نصف', val: Math.round((maxPts / 2) * 2) / 2 },
                                      { label: 'كاملة', val: maxPts },
                                    ].map((preset) => (
                                      <button
                                        key={preset.label}
                                        type="button"
                                        onClick={() =>
                                          setGradingInputs((prev) => ({
                                            ...prev,
                                            [b.questionId]: {
                                              score: String(preset.val),
                                              feedback: prev[b.questionId]?.feedback ?? currentFeedback,
                                            },
                                          }))
                                        }
                                        className="px-2 py-1 rounded bg-slate-200 dark:bg-white/10 hover:bg-[#C89B3C] hover:text-[#0F1115] text-[10px] font-bold transition"
                                      >
                                        {preset.label}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                <div className="sm:col-span-7">
                                  <input
                                    type="text"
                                    dir="auto"
                                    value={currentFeedback}
                                    onChange={(e) =>
                                      setGradingInputs((prev) => ({
                                        ...prev,
                                        [b.questionId]: {
                                          score: prev[b.questionId]?.score ?? currentScore,
                                          feedback: e.target.value,
                                        },
                                      }))
                                    }
                                    placeholder="ملاحظة وتوجيه للطالب على هذا السؤال..."
                                    className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/15 text-xs bidi-safe"
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-white/10">
                      <input
                        type="text"
                        dir="auto"
                        value={gradingGeneralNote}
                        onChange={(e) => setGradingGeneralNote(e.target.value)}
                        placeholder="ملاحظة ختامية عامة للطالب (اختياري)..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/15 text-xs bidi-safe"
                      />
                      <button
                        type="button"
                        disabled={savingGrade}
                        onClick={() => handleSubmitManualGrade(targetAttempt)}
                        className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition disabled:opacity-50"
                      >
                        <Award className="w-4 h-4" />
                        {savingGrade ? 'جاري اعتماد الدرجة...' : 'اعتماد الدرجة النهائية وإشعار الطالب'}
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* TAB 6: EXAM BUILDER (IMAGES IN QUESTIONS/CHOICES/MODEL ANSWERS, EDIT/REORDER, AI GENERATOR) */}
        {activeTab === 'exam_builder' && canManageExamsOrAppeals && (
          <div className="space-y-5">
            {/* Live Exam Summary Bar */}
            <div className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-[#C89B3C]/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
              <div className="space-y-1">
                <div className="text-xs font-bold text-[#9A7409] dark:text-[#C89B3C]">
                  {editingExamId ? 'وضع تعديل امتحان منشور' : 'استوديو بناء الامتحانات المتقدم'}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300 font-mono-num">
                  <span>الأسئلة: <strong>{builderQuestions.length}</strong></span>
                  <span>·</span>
                  <span>
                    إجمالي الدرجات:{' '}
                    <strong className="text-[#9A7409] dark:text-[#C89B3C]">
                      {builderQuestions.reduce((sum, q) => sum + (Number(q.points) || 2), 0)}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>المدة: <strong>{builderForm.durationMinutes} د</strong></span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={builderForm.randomizeQuestions}
                    onChange={(e) => setBuilderForm({ ...builderForm, randomizeQuestions: e.target.checked })}
                    className="accent-[#C89B3C]"
                  />
                  ترتيب عشوائي للأسئلة
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={builderForm.randomizeChoices}
                    onChange={(e) => setBuilderForm({ ...builderForm, randomizeChoices: e.target.checked })}
                    className="accent-[#C89B3C]"
                  />
                  خلط الاختيارات
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                  <input
                    type="checkbox"
                    checked={builderForm.showCorrectAnswers}
                    onChange={(e) => setBuilderForm({ ...builderForm, showCorrectAnswers: e.target.checked })}
                    className="accent-[#C89B3C]"
                  />
                  إظهار التصحيح بعد التسليم
                </label>
                {editingExamId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingExamId(null);
                      setBuilderQuestions([]);
                      setBuilderForm({
                        title: '',
                        subject: 'اللغة العربية',
                        stage: 'الثانية باكالوريا',
                        category: 'امتحان تدريبي',
                        durationMinutes: 25,
                        randomizeQuestions: true,
                        randomizeChoices: true,
                        showCorrectAnswers: true,
                      });
                      resetManualQuestionForm();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs font-bold"
                  >
                    إلغاء التعديل
                  </button>
                )}
              </div>
            </div>

            <div className="grid lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-4 shadow-sm">
                <h2 className="font-bold text-[#9A7409] dark:text-[#C89B3C]">
                  {editingExamId ? 'تحديث بيانات الامتحان وأسئلته' : 'إنشاء امتحان يدعم الصور والتصحيح اليدوي'}
                </h2>
                <input
                  type="text"
                  dir="auto"
                  value={builderForm.title}
                  onChange={(e) => setBuilderForm({ ...builderForm, title: e.target.value })}
                  placeholder="عنوان الامتحان (مثال: الفرض المحروس الأول — الفيزياء)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100 bidi-safe"
                />
                <div className="grid sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={builderForm.subject}
                    onChange={(e) => setBuilderForm({ ...builderForm, subject: e.target.value })}
                    placeholder="المادة"
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs"
                  />
                  <input
                    type="text"
                    value={builderForm.stage}
                    onChange={(e) => setBuilderForm({ ...builderForm, stage: e.target.value })}
                    placeholder="المستوى"
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs"
                  />
                  <input
                    type="text"
                    value={builderForm.category}
                    onChange={(e) => setBuilderForm({ ...builderForm, category: e.target.value })}
                    placeholder="التصنيف"
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    max={360}
                    value={builderForm.durationMinutes}
                    onChange={(e) => setBuilderForm({ ...builderForm, durationMinutes: Number(e.target.value) || 20 })}
                    placeholder="الدقائق"
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs font-mono-num"
                  />
                </div>

                {/* Question Editor (Text + Question Image + Choice Images + Essay Model Answer Image) */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      {editingQuestionId ? (
                        <Pencil className="w-4 h-4 text-[#9A7409] dark:text-[#C89B3C]" />
                      ) : (
                        <Plus className="w-4 h-4 text-[#9A7409] dark:text-[#C89B3C]" />
                      )}
                      {editingQuestionId ? 'تعديل السؤال المحدد' : 'إضافة سؤال جديد للامتحان'}
                    </div>
                    {editingQuestionId && (
                      <button
                        type="button"
                        onClick={() => resetManualQuestionForm()}
                        className="text-[11px] text-rose-500 underline"
                      >
                        إلغاء تعديل السؤال
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={manualQ.type}
                      onChange={(e) => setManualQ({ ...manualQ, type: e.target.value as any })}
                      className="col-span-2 px-3 py-2 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 font-bold"
                    >
                      <option value="mcq">اختيار من متعدد (يدعم صور الأسئلة والاختيارات)</option>
                      <option value="tf">صواب وخطأ</option>
                      <option value="fill">إكمال الفراغ / إجابة قصيرة</option>
                      <option value="essay">سؤال مقالي (يدعم صور + تصحيح يدوي للمدرس)</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={manualQ.points}
                      onChange={(e) => setManualQ({ ...manualQ, points: Number(e.target.value) || 2 })}
                      placeholder="الدرجة"
                      className="px-3 py-2 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 font-mono-num font-bold"
                    />
                  </div>

                  <textarea
                    rows={2}
                    dir="auto"
                    value={manualQ.prompt}
                    onChange={(e) => setManualQ({ ...manualQ, prompt: e.target.value })}
                    placeholder="اكتب نص السؤال هنا..."
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 bidi-safe"
                  />

                  {/* Question Image Upload or URL */}
                  <div className="p-2.5 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <ImageIcon className="w-3.5 h-3.5 text-[#9A7409] dark:text-[#C89B3C]" />
                        صورة توضيحية للسؤال (اختياري — من الجهاز أو رابط)
                      </span>
                      <label className="px-2.5 py-1 rounded bg-[#C89B3C] text-[#0F1115] font-bold cursor-pointer">
                        رفع صورة السؤال
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            try {
                              const compact = await prepareCompactStudyImageDataUrl(file, 620, 54000);
                              setManualQ((prev) => ({ ...prev, questionImageUrl: compact }));
                            } catch (err: any) {
                              setStatusMsg(err?.message || 'تعذر تجهيز صورة السؤال.');
                            }
                          }}
                        />
                      </label>
                    </div>
                    <input
                      type="url"
                      dir="ltr"
                      value={manualQ.questionImageUrl.startsWith('data:') ? '' : manualQ.questionImageUrl}
                      onChange={(e) => setManualQ({ ...manualQ, questionImageUrl: e.target.value })}
                      placeholder="https://example.com/diagram.png"
                      className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-left"
                    />
                    {sanitizeMediaSrc(manualQ.questionImageUrl) && (
                      <div className="flex items-center justify-between gap-2">
                        <img
                          src={sanitizeMediaSrc(manualQ.questionImageUrl)}
                          alt="معاينة صورة السؤال"
                          className="h-16 rounded border border-slate-200 dark:border-white/15 object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => setManualQ({ ...manualQ, questionImageUrl: '' })}
                          className="text-rose-500 underline"
                        >
                          إزالة الصورة
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Structured MCQ Choices with per-choice Image Upload */}
                  {manualQ.type === 'mcq' && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          الاختيارات (حدّد الإجابة الصحيحة ويمكنك إرفاق صورة لكل اختيار):
                        </span>
                        {manualQ.choices.length < 6 && (
                          <button
                            type="button"
                            onClick={() =>
                              setManualQ((prev) => ({
                                ...prev,
                                choices: [...prev.choices, `الخيار ${prev.choices.length + 1}`],
                              }))
                            }
                            className="px-2 py-1 rounded bg-slate-200 dark:bg-white/10 font-bold"
                          >
                            + خيار
                          </button>
                        )}
                      </div>
                      <div className="space-y-2">
                        {manualQ.choices.map((ch, cIdx) => {
                          const chImg = manualQ.choiceImages[String(cIdx)] || '';
                          return (
                            <div
                              key={cIdx}
                              className="p-2 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 space-y-1.5"
                            >
                              <div className="flex items-center gap-2">
                                <input
                                  type="radio"
                                  name="mcq_correct_choice"
                                  checked={manualQ.correctChoiceIndex === cIdx}
                                  onChange={() => setManualQ({ ...manualQ, correctChoiceIndex: cIdx })}
                                  className="accent-emerald-600"
                                  title="تعيين كإجابة صحيحة"
                                />
                                <input
                                  type="text"
                                  dir="auto"
                                  value={ch}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setManualQ((prev) => ({
                                      ...prev,
                                      choices: prev.choices.map((item, i) => (i === cIdx ? val : item)),
                                    }));
                                  }}
                                  placeholder={`نص الخيار ${cIdx + 1}`}
                                  className="flex-1 px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 bidi-safe"
                                />
                                <label className="px-2 py-1.5 rounded bg-slate-100 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 cursor-pointer font-bold flex items-center gap-1 whitespace-nowrap">
                                  <ImageIcon className="w-3.5 h-3.5 text-[#9A7409] dark:text-[#C89B3C]" />
                                  صورة
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp,image/gif"
                                    className="hidden"
                                    onChange={async (e) => {
                                      const file = e.target.files?.[0];
                                      e.target.value = '';
                                      if (!file) return;
                                      try {
                                        const compact = await prepareCompactStudyImageDataUrl(file, 520, 42000);
                                        setManualQ((prev) => ({
                                          ...prev,
                                          choiceImages: { ...prev.choiceImages, [String(cIdx)]: compact },
                                        }));
                                      } catch (err: any) {
                                        setStatusMsg(err?.message || 'تعذر تجهيز صورة الاختيار.');
                                      }
                                    }}
                                  />
                                </label>
                                {manualQ.choices.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setManualQ((prev) => {
                                        const nextChoices = prev.choices.filter((_, i) => i !== cIdx);
                                        const nextImgs: Record<string, string> = {};
                                        nextChoices.forEach((_, newI) => {
                                          const oldIdx = newI >= cIdx ? newI + 1 : newI;
                                          if (prev.choiceImages[String(oldIdx)]) {
                                            nextImgs[String(newI)] = prev.choiceImages[String(oldIdx)];
                                          }
                                        });
                                        return {
                                          ...prev,
                                          choices: nextChoices,
                                          choiceImages: nextImgs,
                                          correctChoiceIndex: Math.min(prev.correctChoiceIndex, nextChoices.length - 1),
                                        };
                                      })
                                    }
                                    className="p-1 text-rose-500"
                                    title="حذف الخيار"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                              {sanitizeMediaSrc(chImg) && (
                                <div className="flex items-center justify-between pr-6">
                                  <img
                                    src={sanitizeMediaSrc(chImg)}
                                    alt={`صورة الخيار ${cIdx + 1}`}
                                    className="h-12 rounded border border-slate-200 dark:border-white/15 object-contain"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setManualQ((prev) => {
                                        const next = { ...prev.choiceImages };
                                        delete next[String(cIdx)];
                                        return { ...prev, choiceImages: next };
                                      })
                                    }
                                    className="text-[11px] text-rose-500 underline"
                                  >
                                    إزالة صورة الاختيار
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {manualQ.type === 'tf' && (
                    <select
                      value={manualQ.correctAnswer || 'صواب'}
                      onChange={(e) => setManualQ({ ...manualQ, correctAnswer: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 font-bold"
                    >
                      <option value="صواب">الإجابة الصحيحة: صواب</option>
                      <option value="خطأ">الإجابة الصحيحة: خطأ</option>
                    </select>
                  )}

                  {(manualQ.type === 'fill' || manualQ.type === 'essay') && (
                    <div className="space-y-2">
                      {manualQ.type === 'essay' && (
                        <div className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 font-semibold">
                          يُصحَّح هذا السؤال يدوياً من المدرس عند تسليم الطالب (مع دعم إرفاق الطالب لصورة الحل).
                        </div>
                      )}
                      <textarea
                        rows={manualQ.type === 'essay' ? 2 : 1}
                        dir="auto"
                        value={manualQ.correctAnswer}
                        onChange={(e) => setManualQ({ ...manualQ, correctAnswer: e.target.value })}
                        placeholder={
                          manualQ.type === 'essay'
                            ? 'نموذج الإجابة الإرشادي للمدرس (اختياري)...'
                            : 'الإجابة الصحيحة المعتمدة...'
                        }
                        className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 bidi-safe"
                      />
                      <div className="p-2.5 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-700 dark:text-slate-200">
                            صورة الإجابة النموذجية (اختياري)
                          </span>
                          <label className="px-2.5 py-1 rounded bg-slate-100 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 font-bold cursor-pointer">
                            رفع صورة الإجابة
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (!file) return;
                                try {
                                  const compact = await prepareCompactStudyImageDataUrl(file, 620, 54000);
                                  setManualQ((prev) => ({ ...prev, modelAnswerImageUrl: compact }));
                                } catch (err: any) {
                                  setStatusMsg(err?.message || 'تعذر تجهيز صورة الإجابة.');
                                }
                              }}
                            />
                          </label>
                        </div>
                        {sanitizeMediaSrc(manualQ.modelAnswerImageUrl) && (
                          <div className="flex items-center justify-between">
                            <img
                              src={sanitizeMediaSrc(manualQ.modelAnswerImageUrl)}
                              alt="صورة الإجابة النموذجية"
                              className="h-14 rounded border border-slate-200 dark:border-white/15 object-contain"
                            />
                            <button
                              type="button"
                              onClick={() => setManualQ({ ...manualQ, modelAnswerImageUrl: '' })}
                              className="text-rose-500 underline"
                            >
                              حذف الصورة
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleSaveManualQuestion}
                    className="w-full py-2.5 rounded-lg bg-slate-900 dark:bg-[#C89B3C] hover:opacity-90 text-white dark:text-[#0F1115] font-extrabold"
                  >
                    {editingQuestionId ? 'حفظ تعديلات السؤال' : '+ إضافة السؤال لقائمة الامتحان'}
                  </button>
                </div>

                {/* AI Question Generator */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-[#C89B3C]/30 space-y-2">
                  <div className="text-xs font-bold text-[#9A7409] dark:text-[#C89B3C] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    توليد أسئلة بالذكاء الاصطناعي وإضافتها للامتحان
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={aiGenTopic}
                      onChange={(e) => setAiGenTopic(e.target.value)}
                      placeholder="اكتب موضوع الدرس لتوليد 4 أسئلة..."
                      className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 text-xs"
                    />
                    <button
                      type="button"
                      disabled={aiGenLoading}
                      onClick={async () => {
                        if (!aiGenTopic.trim()) return;
                        setAiGenLoading(true);
                        try {
                          const res = await apiFetch('/api/ai/generate-questions', {
                            method: 'POST',
                            body: JSON.stringify({ topic: aiGenTopic, count: 4, questionType: 'mcq' }),
                          });
                          const stamped = (res.questions || []).map((q: any, i: number) => ({
                            ...q,
                            id: `aiq_${Date.now()}_${i}`,
                          }));
                          setBuilderQuestions((prev) => [...prev, ...stamped]);
                        } catch (err: any) {
                          setStatusMsg(err.message);
                        } finally {
                          setAiGenLoading(false);
                        }
                      }}
                      className="px-3.5 py-2 rounded-lg bg-[#C89B3C] text-[#0F1115] text-xs font-bold"
                    >
                      {aiGenLoading ? 'توليد...' : 'توليد'}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={savingExam}
                  onClick={handleSaveExam}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold disabled:opacity-50"
                >
                  {savingExam
                    ? 'جاري الحفظ...'
                    : editingExamId
                    ? 'حفظ تعديلات الامتحان وتحديثه'
                    : 'اعتماد ونشر الامتحان'}
                </button>
              </div>

              <div className="lg:col-span-5 space-y-5">
                {/* Selected Questions List with Edit, Move Up/Down & Delete */}
                <div className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-3 shadow-sm">
                  <h3 className="font-bold text-[#9A7409] dark:text-[#C89B3C]">
                    أسئلة الامتحان ({builderQuestions.length})
                  </h3>
                  {builderQuestions.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      أضف أسئلة يدوياً (نص أو صور) أو من بنك الأسئلة بالأسفل.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-96 overflow-y-auto">
                      {builderQuestions.map((q, idx) => (
                        <div
                          key={q.id || idx}
                          className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2 ${
                            editingQuestionId === q.id
                              ? 'border-[#C89B3C] bg-amber-50/70 dark:bg-[#C89B3C]/10'
                              : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0F1115]'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                              <span className="font-mono-num px-1.5 py-0.5 rounded bg-slate-200 dark:bg-white/10">
                                #{idx + 1}
                              </span>
                              <span className="text-[#9A7409] dark:text-[#C89B3C]">
                                {q.type === 'essay'
                                  ? 'مقالي (يدوي)'
                                  : q.type === 'tf'
                                  ? 'صواب/خطأ'
                                  : q.type === 'fill'
                                  ? 'إكمال'
                                  : 'اختيار من متعدد'}
                              </span>
                              <span className="font-mono-num text-slate-500 dark:text-slate-400">
                                {q.points || 2} د
                              </span>
                              {(q.questionImageUrl ||
                                q.modelAnswerImageUrl ||
                                (q.choiceImages && Object.keys(q.choiceImages).length > 0)) && (
                                <span className="text-sky-600 dark:text-[#14B8A6] inline-flex items-center gap-0.5">
                                  <ImageIcon className="w-3 h-3" /> صور
                                </span>
                              )}
                            </div>
                            <div dir="auto" className="font-bold text-slate-900 dark:text-white line-clamp-2 bidi-safe">
                              {q.prompt}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleMoveBuilderQuestion(idx, -1)}
                              disabled={idx === 0}
                              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10 disabled:opacity-30"
                              title="أعلى"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveBuilderQuestion(idx, 1)}
                              disabled={idx === builderQuestions.length - 1}
                              className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10 disabled:opacity-30"
                              title="أسفل"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLoadQuestionToEditor(q)}
                              className="p-1 rounded text-[#9A7409] dark:text-[#C89B3C] hover:bg-slate-200 dark:hover:bg-white/10"
                              title="تعديل السؤال"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (editingQuestionId === q.id) resetManualQuestionForm();
                                setBuilderQuestions((qs) => qs.filter((_, i) => i !== idx));
                              }}
                              className="p-1 rounded text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60"
                              title="حذف السؤال"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Central Question Bank */}
                <div className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-3 shadow-sm">
                  <h3 className="font-bold text-[#9A7409] dark:text-[#C89B3C]">بنك الأسئلة المركزي</h3>
                  <div className="space-y-2 max-h-80 overflow-y-auto">
                    {questionBank.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        بنك الأسئلة فارغ حالياً — يتم إضافة الأسئلة تلقائياً عند نشر أي امتحان.
                      </p>
                    ) : (
                      questionBank.map((q) => (
                        <div
                          key={q.id}
                          className="p-3 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div dir="auto" className="font-bold text-slate-900 dark:text-white truncate bidi-safe">
                              {q.prompt}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                              {q.subject} · {q.difficulty} · {q.type}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setBuilderQuestions((prev) => [
                                ...prev,
                                { ...q, id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` },
                              ])
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-[#C89B3C] text-[#0F1115] font-bold shrink-0"
                          >
                            + إضافة
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Image Zoom Lightbox Modal */}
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
