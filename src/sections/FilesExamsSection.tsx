import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  File,
  FileText,
  Film,
  Flag,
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
  Plus,
  Printer,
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
import { resolveAssetUrl } from '../lib/assets';
import { prepareCoverImageDataUrl, resolveMediaPlayableUrl, uploadMediaSmart } from '../lib/mediaStorage';
import { inferExternalMediaMeta, sanitizeHttpUrl, sanitizeMediaSrc } from '../lib/urlSafety';
import sciencesCoverImg from '../assets/images/cover_bac_sciences_1797254821952.jpg';
import svtEconCoverImg from '../assets/images/cover_bac_svt_econ_1797254823906.jpg';
import ProtectedVideoPlayer from '../components/ProtectedVideoPlayer';
import { AnimatedProgressRing, DynamicBackdrop } from '../components/DynamicBackdrop';
import { BAC_TRACKS, type RolePermissions, type UserProfile } from '../types';

interface FilesExamsSectionProps {
  user: UserProfile | null;
  permissions: RolePermissions | null;
  onRequireAuth: () => void;
  onOpenAiWithContext: (mode: 'exam' | 'central', contextText: string) => void;
  onShareToCommunity: (text: string) => void;
  quickAction?: { target: 'files_upload' | 'exam_builder'; nonce: number } | null;
}

type PortalTab = 'files' | 'exams_list' | 'exam_runner' | 'results_appeals' | 'exam_builder';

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
  const [editingFileId, setEditingFileId] = useState<string | null>(null);
  const [editingFileTitle, setEditingFileTitle] = useState('');
  const [aiFileStyle, setAiFileStyle] = useState<'summary' | 'flashcards'>('summary');

  // ==================== EXAMS STATE ====================
  const [exams, setExams] = useState<any[]>([]);
  const [questionBank, setQuestionBank] = useState<any[]>([]);
  const [attempts, setAttempts] = useState<any[]>([]);
  const [appeals, setAppeals] = useState<any[]>([]);

  // Active Exam Runner
  const [runningExam, setRunningExam] = useState<any>(null);
  const [examModelLabel, setExamModelLabel] = useState<'نموذج أ' | 'نموذج ب' | 'نموذج ج'>('نموذج أ');
  const [flatQuestions, setFlatQuestions] = useState<any[]>([]);
  const [currentQIdx, setCurrentQIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const answersRef = React.useRef<Record<string, string>>({});
  answersRef.current = answers;
  const [flaggedIds, setFlaggedIds] = useState<string[]>([]);
  const [examSecondsLeft, setExamSecondsLeft] = useState(0);
  const [lastSubmittedAttempt, setLastSubmittedAttempt] = useState<any>(null);

  // Appeal Modal/Form
  const [appealTargetId, setAppealTargetId] = useState('');
  const [appealReason, setAppealReason] = useState('');
  const [regradeInputs, setRegradeInputs] = useState<Record<string, { newScore: string; note: string }>>({});

  // Exam Builder + AI Question Generator
  const [builderForm, setBuilderForm] = useState({
    title: '',
    subject: 'اللغة العربية',
    stage: 'المرحلة الثانوية',
    durationMinutes: 20,
    randomizeQuestions: true,
    randomizeChoices: true,
    showCorrectAnswers: true,
  });
  const [builderQuestions, setBuilderQuestions] = useState<any[]>([]);
  const [manualQ, setManualQ] = useState({
    prompt: '',
    type: 'mcq' as 'mcq' | 'tf' | 'fill' | 'essay',
    choicesText: 'الخيار الأول\nالخيار الثاني\nالخيار الثالث\nالخيار الرابع',
    correctAnswer: '',
    points: 2,
  });
  const [aiGenTopic, setAiGenTopic] = useState('');
  const [aiGenLoading, setAiGenLoading] = useState(false);

  const [statusMsg, setStatusMsg] = useState('');

  const loadFiles = () => {
    const params = new URLSearchParams({
      q: filesSearch,
      category: fileCategory,
      stage: fileStage,
      bacTrack: fileBacTrack,
      folderId: selectedFolderId,
      favorites: String(onlyFavFiles),
      page: String(filesPage),
      pageSize: '12',
    });
    apiFetch(`/api/files?${params.toString()}`)
      .then((res) => {
        setFiles(res.files || []);
        setFolders(res.folders || []);
        setFilesTotal(res.total || 0);
      })
      .catch(() => {});
  };

  const loadExams = () => {
    apiFetch('/api/platform/exams')
      .then((res) => {
        setExams(res.exams || []);
        setQuestionBank(res.questionBank || []);
        setAttempts(res.attempts || []);
        setAppeals(res.appeals || []);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadFiles();
  }, [filesSearch, fileCategory, fileStage, fileBacTrack, selectedFolderId, onlyFavFiles, filesPage, user?.uid]);

  useEffect(() => {
    loadExams();
  }, [user?.uid]);

  useEffect(() => {
    if (!quickAction) return;
    if (quickAction.target === 'exam_builder') {
      setActiveTab('exam_builder');
    } else if (quickAction.target === 'files_upload') {
      setActiveTab('files');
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

  // Auto-save exam answers in localStorage
  useEffect(() => {
    if (runningExam) {
      localStorage.setItem(`manara_exam_draft_${runningExam.id}`, JSON.stringify(answers));
    }
  }, [answers, runningExam?.id]);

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
        await apiFetch('/api/files/upload', {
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
        setStatusMsg('تمت إضافة الرابط المباشر مع الغلاف إلى المكتبة بنجاح.');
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
      let uploadedCount = 0;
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

        await uploadMediaSmart({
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
        uploadedCount += 1;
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
    if (typeof f.downloadUrl === 'string' && f.downloadUrl.startsWith('idb://')) {
      const url = await resolveMediaPlayableUrl(f.downloadUrl).catch(() => '');
      setResolvedPreviewUrl(url || '');
    } else if (typeof f.downloadUrl === 'string' && f.downloadUrl.startsWith('/api/')) {
      setResolvedPreviewUrl(withSessionQueryToken(f.downloadUrl));
    } else {
      setResolvedPreviewUrl(sanitizeHttpUrl(f.downloadUrl, true) || '');
    }
    const nextRecent = [f.id, ...recentFileIds.filter((id) => id !== f.id)].slice(0, 10);
    setRecentFileIds(nextRecent);
    localStorage.setItem('manara_recent_files', JSON.stringify(nextRecent));
  };

  const startExam = (exam: any, model: 'نموذج أ' | 'نموذج ب' | 'نموذج ج' = 'نموذج أ') => {
    if (!user) return onRequireAuth();
    setExamModelLabel(model);
    let qs: any[] = [];
    for (const sec of exam.sections || []) {
      for (const q of sec.questions || []) {
        const cloned = { ...q, sectionTitle: sec.title };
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
    setCurrentQIdx(0);
    try {
      const saved = JSON.parse(localStorage.getItem(`manara_exam_draft_${exam.id}`) || '{}');
      setAnswers(saved);
    } catch {
      setAnswers({});
    }
    setFlaggedIds([]);
    setExamSecondsLeft((exam.durationMinutes || 15) * 60);
    setLastSubmittedAttempt(null);
    setActiveTab('exam_runner');
  };

  const submitExam = async () => {
    if (!runningExam) return;
    try {
      const res = await apiFetch(`/api/platform/exams/${runningExam.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers: answersRef.current }),
      });
      localStorage.removeItem(`manara_exam_draft_${runningExam.id}`);
      setLastSubmittedAttempt(res.attempt);
      setRunningExam(null);
      setActiveTab('results_appeals');
      loadExams();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const isStaff = Boolean(user && !user.isSuspended && user.tier >= 1 && user.tier <= 10);
  const canManageFiles = isStaff;
  const canManageExamsOrAppeals = isStaff;

  const usedBytes = user?.storageUsedBytes || 0;
  const usedMb = (usedBytes / (1024 * 1024)).toFixed(2);

  const handleAddManualQuestion = () => {
    const prompt = manualQ.prompt.trim();
    if (!prompt) {
      setStatusMsg('يرجى كتابة نص السؤال أولاً.');
      return;
    }
    let choices: string[] = [];
    if (manualQ.type === 'mcq') {
      choices = manualQ.choicesText
        .split('\n')
        .map((c) => c.trim())
        .filter(Boolean);
      if (choices.length < 2) {
        setStatusMsg('يرجى إدخال خيارين على الأقل لسؤال الاختيار من متعدد.');
        return;
      }
    } else if (manualQ.type === 'tf') {
      choices = ['صواب', 'خطأ'];
    }
    const resolvedCorrect =
      manualQ.correctAnswer.trim() ||
      (manualQ.type === 'mcq' ? choices[0] : manualQ.type === 'tf' ? 'صواب' : '');
    const qObj = {
      id: `mq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      prompt,
      type: manualQ.type,
      choices,
      correctAnswer: resolvedCorrect,
      points: Math.max(1, Number(manualQ.points) || 2),
      subject: builderForm.subject || 'عام',
      difficulty: 'متوسط',
    };
    setBuilderQuestions((prev) => [...prev, qObj]);
    setManualQ({
      prompt: '',
      type: manualQ.type,
      choicesText: 'الخيار الأول\nالخيار الثاني\nالخيار الثالث\nالخيار الرابع',
      correctAnswer: '',
      points: 2,
    });
    setStatusMsg('تمت إضافة السؤال يدوياً إلى قائمة الامتحان.');
  };

  return (
    <div className="min-h-screen bg-[#F4F5F7] dark:bg-[#0F1115] text-slate-900 dark:text-slate-100 pb-12 transition-colors">
      {/* Obsidian Black, Gray & Gold Hero Banner */}
      <div className="relative overflow-hidden border-b border-[#D4AF37]/25 bg-[#0A0C0F]">
        <img
          src={resolveAssetUrl('/src/assets/images/files_exams_banner_1797110257162.jpg')}
          alt="الملفات والامتحانات"
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-44 sm:h-56 object-cover opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0F1115] via-[#0F1115]/75 to-[#0F1115]/25" />
        <DynamicBackdrop variant="files" />
        <div className="absolute inset-0 max-w-7xl mx-auto px-4 sm:px-6 flex flex-col justify-end pb-6 z-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/35 bg-[#0F1115]/80 px-2.5 py-1 text-[11px] font-bold text-[#D4AF37] backdrop-blur-sm">
                <span>الثانية باكالوريا</span>
                <span>·</span>
                <span>المكتبة المركزية للروابط والملفات وبوابة الامتحانات</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold text-white">
                المكتبة الرقمية وبوابة الامتحانات
              </h1>
            </div>
            {user && (
              <div className="px-4 py-2 rounded-xl bg-[#1C2028]/90 border border-[#D4AF37]/35 text-xs font-mono-num text-white backdrop-blur-sm shadow-lg flex items-center gap-3">
                <AnimatedProgressRing
                  percent={Math.min(100, Math.max(12, filesTotal * 8))}
                  size={44}
                  strokeWidth={4}
                  colorClass="text-[#D4AF37]"
                  trackClass="text-[#D4AF37]/20"
                />
                <div>
                  <div className="text-[11px] text-slate-300">المكتبة المفتوحة (بلا حد)</div>
                  <div className="font-bold">
                    <span className="text-[#D4AF37]">{usedMb} MB</span> · {filesTotal} ملف
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="sticky top-14 z-20 bg-white/95 dark:bg-[#14171D]/95 backdrop-blur-xl border-b border-slate-200 dark:border-white/10 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-2 overflow-x-auto py-2.5">
          {[
            { id: 'files', label: 'مكتبة الملفات والمجلدات', icon: FileText },
            { id: 'exams_list', label: 'مكتبة الامتحانات والنماذج', icon: BookOpenCheck },
            ...(runningExam ? [{ id: 'exam_runner', label: 'قاعة الامتحان النشط', icon: Clock }] : []),
            { id: 'results_appeals', label: 'النتائج والتحليل والتظلمات', icon: Layers },
            ...(canManageExamsOrAppeals ? [{ id: 'exam_builder', label: 'إنشاء امتحان وبنك الأسئلة', icon: Plus }] : []),
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as PortalTab)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-all ${
                  activeTab === t.id
                    ? 'bg-[#D4AF37] text-[#0F1115] shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C2028]'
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
          <div className="bg-amber-50 dark:bg-[#1C2028] border border-amber-300 dark:border-[#D4AF37]/40 text-slate-900 dark:text-slate-100 rounded-xl px-4 py-2.5 text-sm flex items-center justify-between gap-3">
            <span>{statusMsg}</span>
            <button onClick={() => setStatusMsg('')} className="text-xs text-[#9A7409] dark:text-[#D4AF37] underline whitespace-nowrap shrink-0">إغلاق</button>
          </div>
        )}

        {/* TAB 1: CENTRAL FILE LIBRARY */}
        {activeTab === 'files' && (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Sidebar: Folders & Staff-Only Upload Studio */}
            <div className={`${canManageFiles ? 'lg:col-span-4' : 'lg:col-span-3'} space-y-4`}>
              <div className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-3 shadow-sm">
                <h2 className="font-bold text-[#9A7409] dark:text-[#D4AF37]">المجلدات والوصول السريع</h2>
                {canManageFiles && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="اسم مجلد جديد..."
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <button
                      onClick={async () => {
                        if (!user) return onRequireAuth();
                        if (!newFolderName.trim()) return;
                        await apiFetch('/api/files/folders', {
                          method: 'POST',
                          body: JSON.stringify({ name: newFolderName }),
                        });
                        setNewFolderName('');
                        loadFiles();
                      }}
                      className="px-3 py-2 rounded-xl bg-[#D4AF37] text-[#0F1115] text-xs font-bold flex items-center gap-1"
                    >
                      <FolderPlus className="w-4 h-4" />
                      إنشاء
                    </button>
                  </div>
                )}

                <div className="space-y-1">
                  <button
                    onClick={() => { setSelectedFolderId('all'); setOnlyFavFiles(false); }}
                    className={`w-full text-right px-3 py-2 rounded-xl text-xs font-semibold ${
                      selectedFolderId === 'all' && !onlyFavFiles
                        ? 'bg-[#D4AF37] text-[#0F1115]'
                        : 'bg-slate-50 dark:bg-[#0F1115] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    جميع الملفات ({filesTotal})
                  </button>
                  <button
                    onClick={() => setOnlyFavFiles((v) => !v)}
                    className={`w-full text-right px-3 py-2 rounded-xl text-xs font-semibold ${
                      onlyFavFiles
                        ? 'bg-[#D4AF37] text-[#0F1115]'
                        : 'bg-slate-50 dark:bg-[#0F1115] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    الملفات المفضلة
                  </button>
                  {folders.map((fl) => (
                    <button
                      key={fl.id}
                      onClick={() => { setSelectedFolderId(fl.id); setOnlyFavFiles(false); }}
                      className={`w-full text-right px-3 py-2 rounded-xl text-xs font-semibold ${
                        selectedFolderId === fl.id
                          ? 'bg-[#D4AF37] text-[#0F1115]'
                          : 'bg-slate-50 dark:bg-[#0F1115] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      📁 {fl.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Staff-Only Upload Studio (Images | Files & Videos | Direct URL) */}
              {canManageFiles && (
                <form ref={uploadFormRef} onSubmit={handleFileUpload} className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-3 shadow-sm">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-sm">
                      {uploadMode === 'url' ? (
                        <Link2 className="w-4 h-4 text-[#9A7409] dark:text-[#D4AF37]" />
                      ) : uploadMode === 'images' ? (
                        <ImageIcon className="w-4 h-4 text-[#9A7409] dark:text-[#D4AF37]" />
                      ) : (
                        <Upload className="w-4 h-4 text-[#9A7409] dark:text-[#D4AF37]" />
                      )}
                      استوديو رفع المحتوى (للمالك والمشرفين)
                    </h3>
                  </div>

                  {/* 3-Tab Mode Switch */}
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0F1115] p-1 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setUploadMode('images');
                        setUploadForm((prev) => ({ ...prev, category: 'صور ورسوم' }));
                      }}
                      className={`py-2 rounded-lg transition ${
                        uploadMode === 'images'
                          ? 'bg-[#D4AF37] text-[#0F1115] shadow-sm'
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
                          ? 'bg-[#D4AF37] text-[#0F1115] shadow-sm'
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
                          ? 'bg-[#D4AF37] text-[#0F1115] shadow-sm'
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
                            ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                            : 'border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0F1115]/70 hover:border-[#D4AF37]/60'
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
                            <div dir="auto" className="text-xs font-bold text-[#9A7409] dark:text-[#D4AF37] truncate bidi-safe">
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
                              <ImageIcon className="w-5 h-5 mx-auto text-[#9A7409] dark:text-[#D4AF37]" />
                            ) : (
                              <Upload className="w-5 h-5 mx-auto text-[#9A7409] dark:text-[#D4AF37]" />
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
                      <label className="px-2.5 py-1.5 rounded-lg bg-[#D4AF37] text-[#0F1115] text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0">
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
                    className="w-full py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#e3bf49] text-[#0F1115] text-xs font-extrabold transition disabled:opacity-50"
                  >
                    {uploading ? 'جاري الحفظ...' : uploadMode === 'url' ? 'إضافة الرابط والغلاف للمكتبة' : 'رفع وحفظ في المكتبة'}
                  </button>
                </form>
              )}
            </div>

            {/* Files Grid + In-Content Search + Preview */}
            <div className={`${canManageFiles ? 'lg:col-span-8' : 'lg:col-span-9'} space-y-4`}>
              <div className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-4 space-y-3 shadow-sm">
                <div className="flex flex-wrap gap-2.5 items-center">
                  <div className="flex-1 min-w-[200px] flex items-center gap-2 bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2">
                    <Search className="w-4 h-4 text-[#9A7409] dark:text-[#D4AF37]" />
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
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="الكل">كل المسالك</option>
                    {BAC_TRACKS.map((tr) => (
                      <option key={tr} value={tr}>{tr}</option>
                    ))}
                  </select>
                  <select
                    value={fileStage}
                    onChange={(e) => { setFileStage(e.target.value); setFilesPage(1); }}
                    className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="الكل">كل المراحل</option>
                    <option value="الثانية باكالوريا">الثانية باكالوريا</option>
                    <option value="المرحلة الثانوية">المرحلة الثانوية</option>
                    <option value="عام">عام</option>
                  </select>
                  <div className="flex items-center rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0F1115] p-1">
                    <button
                      type="button"
                      onClick={() => setFilesViewMode('grid')}
                      className={`p-1.5 rounded-lg ${filesViewMode === 'grid' ? 'bg-[#D4AF37] text-[#0F1115]' : 'text-slate-500 dark:text-slate-400'}`}
                      title="عرض شبكي"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilesViewMode('list')}
                      className={`p-1.5 rounded-lg ${filesViewMode === 'list' ? 'bg-[#D4AF37] text-[#0F1115]' : 'text-slate-500 dark:text-slate-400'}`}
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
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition ${
                        fileCategory === cat
                          ? 'bg-[#D4AF37] text-[#0F1115]'
                          : 'bg-slate-50 dark:bg-[#0F1115] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:border-[#D4AF37]/40'
                      }`}
                    >
                      {cat === 'الكل' ? 'جميع التصنيفات' : cat}
                    </button>
                  ))}
                </div>
              </div>

              {files.length === 0 ? (
                <div className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-12 text-center space-y-2 shadow-sm">
                  <FileText className="w-10 h-10 mx-auto text-[#9A7409] dark:text-[#D4AF37]/70" />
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
                      : typeof f.downloadUrl === 'string' && f.downloadUrl.startsWith('/api/')
                      ? withSessionQueryToken(f.downloadUrl)
                      : sanitizeHttpUrl(f.downloadUrl, true);
                    const thumbSrc =
                      sanitizeMediaSrc(f.thumbnailUrl) ||
                      (isImage ? sanitizeMediaSrc(resolvedDirectUrl) : '') ||
                      (isVideo
                        ? String(f.bacTrack || '').includes('الحياة') || String(f.bacTrack || '').includes('اقتصاد')
                          ? svtEconCoverImg
                          : sciencesCoverImg
                        : '');

                    return (
                      <div key={f.id} className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 hover:border-[#D4AF37]/60 transition-colors rounded-2xl overflow-hidden shadow-sm">
                        {thumbSrc && filesViewMode === 'grid' && (
                          <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                            <img
                              src={thumbSrc}
                              alt={f.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                              className="h-full w-full object-cover"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                            <div className="absolute bottom-2 inset-x-3 flex items-center justify-between text-[10px] font-bold text-white">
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
                                ? 'bg-emerald-50 dark:bg-emerald-950/80 border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-50 dark:bg-[#0F1115] border-slate-200 dark:border-white/10 text-[#9A7409] dark:text-[#D4AF37]'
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
                                    className="flex-1 px-2 py-1 rounded-lg bg-slate-50 dark:bg-[#0F1115] border border-[#D4AF37] text-xs text-slate-900 dark:text-white bidi-safe"
                                  />
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!editingFileTitle.trim()) return;
                                      await apiFetch(`/api/files/${f.id}`, {
                                        method: 'PATCH',
                                        body: JSON.stringify({ title: editingFileTitle.trim() }),
                                      });
                                      setEditingFileId(null);
                                      loadFiles();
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
                                <div className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2 flex-wrap">
                                  <span dir="auto" className="truncate bidi-safe">{f.title}</span>
                                  {isVideo && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/90 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 whitespace-nowrap shrink-0">
                                      فيديو محمي
                                    </span>
                                  )}
                                </div>
                              )}
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span>{f.category}</span>
                                {f.bacTrack && (
                                  <>
                                    <span>·</span>
                                    <span>{f.bacTrack}</span>
                                  </>
                                )}
                                <span>·</span>
                                <span className="font-mono-num">{sizeText}</span>
                                <span>·</span>
                                <span className="inline-flex items-center gap-1">
                                  {f.visibility === 'private' ? <Lock className="w-3 h-3 text-amber-500 dark:text-amber-400" /> : <Globe className="w-3 h-3 text-sky-600 dark:text-sky-400" />}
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
                              await apiFetch(`/api/files/${f.id}/favorite`, { method: 'POST' });
                              loadFiles();
                            }}
                            className={`p-1.5 rounded-lg shrink-0 ${isFav ? 'text-rose-500 dark:text-rose-400' : 'text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
                            title="مفضلة"
                          >
                            <Heart className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-white/10 text-xs">
                          <button
                            onClick={() => openFilePreview(f)}
                            className="px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#e3bf49] text-[#0F1115] font-bold flex items-center gap-1 whitespace-nowrap"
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
                                  : String(f.downloadUrl || '').startsWith('data:')
                                  ? f.downloadUrl
                                  : withSessionQueryToken(`${f.downloadUrl}?download=1`)
                              }
                              target={isUrlSource ? '_blank' : undefined}
                              rel={isUrlSource ? 'noopener noreferrer' : undefined}
                              download={!isUrlSource ? f.fileName || f.title : undefined}
                              className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/15 hover:border-[#D4AF37] text-slate-800 dark:text-slate-100 flex items-center gap-1 whitespace-nowrap"
                            >
                              {isUrlSource ? <ExternalLink className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
                              {isUrlSource ? 'فتح الرابط' : 'تنزيل'}
                            </a>
                          )}
                          <button
                            onClick={() => {
                              onShareToCommunity(`مشاركة ملف من المكتبة: ${f.title}`);
                              setStatusMsg('تمت مشاركة الملف في المجتمع.');
                            }}
                            className="p-1.5 rounded-lg bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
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
                                className="p-1.5 rounded-lg bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:text-[#9A7409] dark:hover:text-[#D4AF37]"
                                title="تعديل الاسم"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/files/${f.id}`, {
                                    method: 'PATCH',
                                    body: JSON.stringify({ visibility: f.visibility === 'private' ? 'public' : 'private' }),
                                  });
                                  loadFiles();
                                }}
                                className="p-1.5 rounded-lg bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:text-amber-500 dark:hover:text-amber-300"
                                title="تبديل الصلاحية (عام/خاص)"
                              >
                                {f.visibility === 'private' ? <Lock className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
                              </button>
                            </>
                          )}

                          {canRemove && (
                            <button
                              onClick={async () => {
                                await apiFetch(`/api/files/${f.id}`, { method: 'DELETE' });
                                if (previewFile?.id === f.id) setPreviewFile(null);
                                loadFiles();
                              }}
                              className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900 mr-auto"
                              title="حذف"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
                <div className="bg-white dark:bg-[#1C2028] border-2 border-[#D4AF37]/60 rounded-2xl p-5 space-y-4 shadow-md">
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
                          className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#0F1115] text-xs font-bold flex items-center gap-1 whitespace-nowrap"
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

                  {previewFile.mimeType.startsWith('image/') && (resolvedPreviewUrl || previewFile.downloadUrl) && (
                    <button
                      type="button"
                      onClick={() => setLightboxImageUrl(resolvedPreviewUrl || withSessionQueryToken(previewFile.downloadUrl))}
                      className="relative group block mx-auto"
                    >
                      <img
                        src={resolvedPreviewUrl || withSessionQueryToken(previewFile.downloadUrl)}
                        alt={previewFile.title}
                        referrerPolicy="no-referrer"
                        className="max-h-80 rounded-xl mx-auto"
                      />
                      <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#9A7409] dark:text-[#D4AF37]">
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
                  {previewFile.mimeType === 'application/pdf' && (resolvedPreviewUrl || previewFile.downloadUrl) && (
                    <iframe
                      src={resolvedPreviewUrl || withSessionQueryToken(previewFile.downloadUrl)}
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
                        className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-extrabold text-[#0F1115]"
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
                    <div dir="auto" className="p-4 rounded-xl bg-amber-50 dark:bg-[#0F1115] border border-amber-300 dark:border-[#D4AF37]/40 text-sm text-slate-900 dark:text-amber-100 whitespace-pre-wrap bidi-safe">
                      {aiFileSummary}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: EXAMS LIBRARY & VARIANTS */}
        {activeTab === 'exams_list' && (
          exams.length === 0 ? (
            <div className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-12 text-center space-y-3 shadow-sm">
              <BookOpenCheck className="w-10 h-10 mx-auto text-[#9A7409] dark:text-[#D4AF37]/75" />
              <div className="font-bold text-slate-900 dark:text-white text-base">لا توجد امتحانات منشورة حالياً</div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                تم تنظيف المكتبة من الامتحانات التجريبية. يمكن للمالك والمشرفين إنشاء امتحانات ذكية مخصصة بنماذج (أ/ب/ج) من منشئ الامتحانات.
              </p>
              {canManageExamsOrAppeals && (
                <button
                  type="button"
                  onClick={() => setActiveTab('exam_builder')}
                  className="px-4 py-2.5 rounded-xl bg-[#D4AF37] text-[#0F1115] text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  إنشاء أول امتحان الآن
                </button>
              )}
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-5">
              {exams.map((ex) => (
                <div key={ex.id} className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-4 shadow-sm">
                  <div>
                    <div className="text-xs text-[#9A7409] dark:text-[#D4AF37] font-semibold">{ex.subject} · {ex.category || 'امتحان'} · {ex.durationMinutes} دقيقة</div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-1">{ex.title}</h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      الأقسام: {ex.sections?.length || 1} · {ex.randomizeQuestions ? 'ترتيب عشوائي للأسئلة' : 'ترتيب ثابت'}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(['نموذج أ', 'نموذج ب', 'نموذج ج'] as const).map((mdl) => (
                      <button
                        key={mdl}
                        onClick={() => startExam(ex, mdl)}
                        className="px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#e5c14f] text-[#0F1115] text-xs font-bold"
                      >
                        بدء ({mdl})
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {/* TAB 3: EXAM RUNNER (TIMER, AUTO-SAVE, QUESTION MAP, REVIEW FLAG, AI ASSISTANT) */}
        {activeTab === 'exam_runner' && runningExam && (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 bg-white dark:bg-[#1C2028] border border-[#D4AF37]/40 rounded-2xl p-6 space-y-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-white/10">
                <div>
                  <div className="text-xs text-[#9A7409] dark:text-[#D4AF37] font-bold">{runningExam.title} · {examModelLabel}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{flatQuestions[currentQIdx]?.sectionTitle}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-200 font-mono-num text-sm font-bold">
                    ⏱ {String(Math.floor(examSecondsLeft / 60)).padStart(2, '0')}:{String(examSecondsLeft % 60).padStart(2, '0')}
                  </span>
                  <button
                    onClick={() => onOpenAiWithContext('exam', flatQuestions[currentQIdx]?.prompt || '')}
                    className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-[#0F1115] border border-[#D4AF37]/40 text-xs text-[#9A7409] dark:text-[#D4AF37] font-bold flex items-center gap-1"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    توضيح السؤال بالذكاء الاصطناعي
                  </button>
                </div>
              </div>

              {flatQuestions[currentQIdx] && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>سؤال {currentQIdx + 1} من {flatQuestions.length} ({flatQuestions[currentQIdx].points} درجات)</span>
                    <button
                      onClick={() => {
                        const qid = flatQuestions[currentQIdx].id;
                        setFlaggedIds((f) => (f.includes(qid) ? f.filter((x) => x !== qid) : [...f, qid]));
                      }}
                      className={`px-2.5 py-1 rounded-lg flex items-center gap-1 ${
                        flaggedIds.includes(flatQuestions[currentQIdx].id)
                          ? 'bg-amber-500 text-slate-950 font-bold'
                          : 'bg-slate-100 dark:bg-[#0F1115] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <Flag className="w-3.5 h-3.5" />
                      تحديد للمراجعة
                    </button>
                  </div>

                  <h3 className="text-lg font-bold text-slate-900 dark:text-white leading-relaxed">{flatQuestions[currentQIdx].prompt}</h3>

                  {(flatQuestions[currentQIdx].type === 'mcq' || flatQuestions[currentQIdx].type === 'tf') && (
                    <div className="space-y-2.5">
                      {(flatQuestions[currentQIdx].choices || []).map((ch: string) => {
                        const selected = answers[flatQuestions[currentQIdx].id] === ch;
                        return (
                          <button
                            key={ch}
                            onClick={() => setAnswers({ ...answers, [flatQuestions[currentQIdx].id]: ch })}
                            className={`w-full text-right p-3.5 rounded-xl border text-sm font-semibold transition-colors ${
                              selected
                                ? 'bg-[#D4AF37] text-[#0F1115] border-[#D4AF37]'
                                : 'bg-slate-50 dark:bg-[#0F1115] border-slate-200 dark:border-white/10 hover:border-[#D4AF37]/60 text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {ch}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {(flatQuestions[currentQIdx].type === 'fill' || flatQuestions[currentQIdx].type === 'matching') && (
                    <div className="space-y-2">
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
                        value={answers[flatQuestions[currentQIdx].id] || ''}
                        onChange={(e) => setAnswers({ ...answers, [flatQuestions[currentQIdx].id]: e.target.value })}
                        placeholder="اكتب إجابتك هنا (تُحفظ تلقائياً)..."
                        className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/15 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}

                  {flatQuestions[currentQIdx].type === 'essay' && (
                    <textarea
                      rows={4}
                      value={answers[flatQuestions[currentQIdx].id] || ''}
                      onChange={(e) => setAnswers({ ...answers, [flatQuestions[currentQIdx].id]: e.target.value })}
                      placeholder="اكتب الإجابة المقالية التفصيلية هنا..."
                      className="w-full p-4 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/15 text-sm text-slate-900 dark:text-slate-100"
                    />
                  )}

                  <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-white/10">
                    <button
                      onClick={() => setCurrentQIdx((i) => Math.max(0, i - 1))}
                      disabled={currentQIdx === 0}
                      className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#0F1115] text-slate-700 dark:text-slate-200 text-xs font-semibold disabled:opacity-40"
                    >
                      السؤال السابق
                    </button>
                    {currentQIdx + 1 < flatQuestions.length ? (
                      <button
                        onClick={() => setCurrentQIdx((i) => i + 1)}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] text-[#0F1115] text-xs font-bold"
                      >
                        السؤال التالي
                      </button>
                    ) : (
                      <button
                        onClick={submitExam}
                        className="px-5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold"
                      >
                        إنهاء وتسليم الامتحان
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Question Map */}
            <div className="lg:col-span-4 bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-4 shadow-sm">
              <h3 className="font-bold text-[#9A7409] dark:text-[#D4AF37] text-sm">خريطة الأسئلة</h3>
              <div className="grid grid-cols-5 gap-2">
                {flatQuestions.map((q, i) => {
                  const answered = Boolean(answers[q.id]?.trim());
                  const flagged = flaggedIds.includes(q.id);
                  return (
                    <button
                      key={q.id}
                      onClick={() => setCurrentQIdx(i)}
                      className={`h-10 rounded-xl font-mono-num text-xs font-bold border ${
                        i === currentQIdx
                          ? 'border-slate-900 dark:border-white bg-[#D4AF37] text-[#0F1115]'
                          : flagged
                          ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                          : answered
                          ? 'border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0F1115] text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">يتم حفظ جميع إجاباتك تلقائياً أثناء الحل.</div>
              <button
                onClick={submitExam}
                className="w-full py-2.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold"
              >
                تسليم الامتحان الآن
              </button>
            </div>
          </div>
        )}

        {/* TAB 4: RESULTS, MISTAKE ANALYSIS, COMPARISON, PRINT PDF & APPEALS */}
        {activeTab === 'results_appeals' && (
          <div className="space-y-6">
            {lastSubmittedAttempt && (
              <div className="bg-white dark:bg-[#1C2028] border-2 border-[#D4AF37] rounded-2xl p-6 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#9A7409] dark:text-[#D4AF37] font-bold">نتيجة الامتحان والمراجعة</div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">{lastSubmittedAttempt.examTitle}</h2>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-2xl font-bold font-mono-num text-[#9A7409] dark:text-[#D4AF37]">
                      {lastSubmittedAttempt.score} / {lastSubmittedAttempt.maxScore}
                    </span>
                    <button
                      onClick={() => window.print()}
                      className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#0F1115] border border-slate-200 dark:border-white/15 text-xs flex items-center gap-1.5"
                    >
                      <Printer className="w-4 h-4" />
                      استخراج تقرير PDF
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {(lastSubmittedAttempt.breakdown || []).map((b: any, i: number) => (
                    <div key={i} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs space-y-1">
                      <div className="flex items-center justify-between font-bold">
                        <span>{b.prompt}</span>
                        <span className={b.isCorrect ? 'text-emerald-600 dark:text-emerald-400' : b.pendingManual ? 'text-amber-600 dark:text-amber-300' : 'text-rose-600 dark:text-rose-400'}>
                          {b.pendingManual ? 'تصحيح يدوي' : `${b.earned} / ${b.max}`}
                        </span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-300">إجابتك: {b.userAns || 'بدون إجابة'} · الإجابة المعتمدة: {b.correctAnswer}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-3 shadow-sm">
                <h3 className="font-bold text-[#9A7409] dark:text-[#D4AF37]">سجل الامتحانات ومقارنة المحاولات</h3>
                {attempts.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">لا توجد محاولات اختبارية مسجلة بعد.</p>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto">
                    {attempts.map((a) => (
                      <div key={a.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900 dark:text-white">{a.examTitle}</span>
                          <span className="font-mono-num text-[#9A7409] dark:text-[#D4AF37] font-bold">{a.score} / {a.maxScore}</span>
                        </div>
                        <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                          <span>الحالة: {a.status} · {a.createdAt.slice(0, 10)}</span>
                          <button
                            onClick={() => setAppealTargetId(a.id)}
                            className="text-[#9A7409] dark:text-[#D4AF37] underline"
                          >
                            رفع تظلم على الدرجة
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {appealTargetId && (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-[#D4AF37]/40 space-y-2">
                    <div className="text-xs font-bold text-[#9A7409] dark:text-[#D4AF37]">تقديم تظلم إلكتروني</div>
                    <textarea
                      rows={2}
                      value={appealReason}
                      onChange={(e) => setAppealReason(e.target.value)}
                      placeholder="اذكر سبب التظلم ورقم السؤال..."
                      className="w-full p-2.5 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <button
                      onClick={async () => {
                        await apiFetch('/api/platform/exams/appeals', {
                          method: 'POST',
                          body: JSON.stringify({ attemptId: appealTargetId, reason: appealReason }),
                        });
                        setAppealTargetId('');
                        setAppealReason('');
                        setStatusMsg('تم إرسال التظلم بنجاح للمسؤول المخول.');
                        loadExams();
                      }}
                      className="px-4 py-1.5 rounded-lg bg-[#D4AF37] text-[#0F1115] text-xs font-bold"
                    >
                      إرسال التظلم
                    </button>
                  </div>
                )}
              </div>

              <div className="bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-3 shadow-sm">
                <h3 className="font-bold text-[#9A7409] dark:text-[#D4AF37]">التظلمات وإعادة التصحيح المعتمدة</h3>
                {appeals.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">لا توجد تظلمات حالياً.</p>
                ) : (
                  <div className="space-y-3">
                    {appeals.map((ap) => (
                      <div key={ap.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs space-y-2">
                        <div className="flex items-center justify-between font-bold">
                          <span>{ap.userName} · {ap.examTitle}</span>
                          <span className={ap.status === 'resolved' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-300'}>{ap.status}</span>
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
                                onClick={async () => {
                                  await apiFetch(`/api/platform/exams/appeals/${ap.id}/resolve`, {
                                    method: 'POST',
                                    body: JSON.stringify(regradeInputs[ap.id] || { newScore: 10, note: 'تم التعديل' }),
                                  });
                                  loadExams();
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

        {/* TAB 5: EXAM BUILDER + MANUAL CREATOR + AI QUESTION GENERATOR */}
        {activeTab === 'exam_builder' && canManageExamsOrAppeals && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-4 shadow-sm">
              <h2 className="font-bold text-[#9A7409] dark:text-[#D4AF37]">إنشاء امتحان متعدد الأقسام</h2>
              <input
                type="text"
                value={builderForm.title}
                onChange={(e) => setBuilderForm({ ...builderForm, title: e.target.value })}
                placeholder="عنوان الامتحان"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={builderForm.subject}
                  onChange={(e) => setBuilderForm({ ...builderForm, subject: e.target.value })}
                  placeholder="المادة"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={builderForm.stage}
                  onChange={(e) => setBuilderForm({ ...builderForm, stage: e.target.value })}
                  placeholder="المرحلة"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  type="number"
                  value={builderForm.durationMinutes}
                  onChange={(e) => setBuilderForm({ ...builderForm, durationMinutes: Number(e.target.value) })}
                  placeholder="الدقائق"
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-slate-100 font-mono-num"
                />
              </div>

              {/* Manual Question Creator */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 space-y-2.5 text-xs">
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-[#9A7409] dark:text-[#D4AF37]" />
                  إضافة سؤال يدوياً للامتحان
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={manualQ.type}
                    onChange={(e) => setManualQ({ ...manualQ, type: e.target.value as any })}
                    className="col-span-2 px-3 py-2 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10"
                  >
                    <option value="mcq">اختيار من متعدد</option>
                    <option value="tf">صواب وخطأ</option>
                    <option value="fill">إكمال الفراغ</option>
                    <option value="essay">سؤال مقالي</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={manualQ.points}
                    onChange={(e) => setManualQ({ ...manualQ, points: Number(e.target.value) || 2 })}
                    placeholder="الدرجة"
                    className="px-3 py-2 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 font-mono-num"
                  />
                </div>
                <input
                  type="text"
                  value={manualQ.prompt}
                  onChange={(e) => setManualQ({ ...manualQ, prompt: e.target.value })}
                  placeholder="اكتب نص السؤال..."
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10"
                />
                {manualQ.type === 'mcq' && (
                  <textarea
                    rows={3}
                    value={manualQ.choicesText}
                    onChange={(e) => setManualQ({ ...manualQ, choicesText: e.target.value })}
                    placeholder="اكتب كل خيار في سطر مستقل..."
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10"
                  />
                )}
                {manualQ.type === 'tf' ? (
                  <select
                    value={manualQ.correctAnswer || 'صواب'}
                    onChange={(e) => setManualQ({ ...manualQ, correctAnswer: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10"
                  >
                    <option value="صواب">الإجابة الصحيحة: صواب</option>
                    <option value="خطأ">الإجابة الصحيحة: خطأ</option>
                  </select>
                ) : (
                  <input
                    type="text"
                    value={manualQ.correctAnswer}
                    onChange={(e) => setManualQ({ ...manualQ, correctAnswer: e.target.value })}
                    placeholder={manualQ.type === 'essay' ? 'نموذج الإجابة الإرشادي (اختياري)...' : 'الإجابة الصحيحة المعتمدة...'}
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10"
                  />
                )}
                <button
                  type="button"
                  onClick={handleAddManualQuestion}
                  className="w-full py-2 rounded-lg bg-slate-900 dark:bg-white/10 hover:bg-slate-800 dark:hover:bg-white/20 text-white font-bold"
                >
                  + إضافة السؤال لقائمة الامتحان
                </button>
              </div>

              {/* AI Question Generator */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-[#D4AF37]/30 space-y-2">
                <div className="text-xs font-bold text-[#9A7409] dark:text-[#D4AF37] flex items-center gap-1.5">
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
                    disabled={aiGenLoading}
                    onClick={async () => {
                      if (!aiGenTopic.trim()) return;
                      setAiGenLoading(true);
                      try {
                        const res = await apiFetch('/api/ai/generate-questions', {
                          method: 'POST',
                          body: JSON.stringify({ topic: aiGenTopic, count: 4, questionType: 'mcq' }),
                        });
                        const stamped = (res.questions || []).map((q: any, i: number) => ({ ...q, id: `aiq_${Date.now()}_${i}` }));
                        setBuilderQuestions((prev) => [...prev, ...stamped]);
                      } catch (err: any) {
                        setStatusMsg(err.message);
                      } finally {
                        setAiGenLoading(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-[#D4AF37] text-[#0F1115] text-xs font-bold"
                  >
                    {aiGenLoading ? 'توليد...' : 'توليد'}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="font-bold">الأسئلة المختارة ({builderQuestions.length})</div>
                {builderQuestions.map((q, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 flex items-center justify-between">
                    <span className="truncate">{q.prompt}</span>
                    <button onClick={() => setBuilderQuestions((qs) => qs.filter((_, i) => i !== idx))} className="text-rose-600 dark:text-rose-400">حذف</button>
                  </div>
                ))}
              </div>

              <button
                onClick={async () => {
                  if (!builderForm.title || builderQuestions.length === 0) {
                    setStatusMsg('أدخل عنوان الامتحان وأضف سؤالاً واحداً على الأقل.');
                    return;
                  }
                  await apiFetch('/api/platform/exams', {
                    method: 'POST',
                    body: JSON.stringify({
                      ...builderForm,
                      sections: [{ id: 'sec_main', title: 'القسم الرئيسي', questions: builderQuestions }],
                    }),
                  });
                  setBuilderQuestions([]);
                  setBuilderForm({ ...builderForm, title: '' });
                  setStatusMsg('تم نشر الامتحان في مكتبة الامتحانات!');
                  loadExams();
                }}
                className="w-full py-2.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold"
              >
                اعتماد ونشر الامتحان
              </button>
            </div>

            <div className="lg:col-span-6 bg-white dark:bg-[#1C2028] border border-slate-200 dark:border-white/10 rounded-2xl p-5 space-y-3 shadow-sm">
              <h3 className="font-bold text-[#9A7409] dark:text-[#D4AF37]">بنك الأسئلة المركزي</h3>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {questionBank.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">بنك الأسئلة فارغ حالياً — يتم إضافة الأسئلة تلقائياً عند نشر أي امتحان.</p>
                ) : (
                  questionBank.map((q) => (
                    <div key={q.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0F1115] border border-slate-200 dark:border-white/10 text-xs flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">{q.prompt}</div>
                        <div className="text-slate-500 dark:text-slate-400 mt-0.5">{q.subject} · {q.difficulty} · {q.type}</div>
                      </div>
                      <button
                        onClick={() => setBuilderQuestions((prev) => [...prev, { ...q, id: `q_${Date.now()}_${Math.random()}` }])}
                        className="px-2.5 py-1.5 rounded-lg bg-[#D4AF37] text-[#0F1115] font-bold shrink-0"
                      >
                        + إضافة
                      </button>
                    </div>
                  ))
                )}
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
