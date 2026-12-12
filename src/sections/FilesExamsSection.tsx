import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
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
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { resolveAssetUrl } from '../lib/assets';
import ProtectedVideoPlayer from '../components/ProtectedVideoPlayer';
import type { RolePermissions, UserProfile } from '../types';

interface FilesExamsSectionProps {
  user: UserProfile | null;
  permissions: RolePermissions | null;
  onRequireAuth: () => void;
  onOpenAiWithContext: (mode: 'exam' | 'central', contextText: string) => void;
  onShareToCommunity: (text: string) => void;
}

type PortalTab = 'files' | 'exams_list' | 'exam_runner' | 'results_appeals' | 'exam_builder';

export default function FilesExamsSection({
  user,
  permissions,
  onRequireAuth,
  onOpenAiWithContext,
  onShareToCommunity,
}: FilesExamsSectionProps) {
  const [activeTab, setActiveTab] = useState<PortalTab>('files');

  // ==================== FILES STATE ====================
  const [files, setFiles] = useState<any[]>([]);
  const [folders, setFolders] = useState<any[]>([]);
  const [filesSearch, setFilesSearch] = useState('');
  const [fileCategory, setFileCategory] = useState('الكل');
  const [fileStage, setFileStage] = useState('الكل');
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
  const [aiFileSummary, setAiFileSummary] = useState('');
  const [loadingFileSummary, setLoadingFileSummary] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [uploadForm, setUploadForm] = useState({
    title: '',
    category: 'ملفات تعليمية',
    stage: 'المرحلة الثانوية',
    visibility: 'public',
    textContent: '',
  });
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null);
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
  const [aiGenTopic, setAiGenTopic] = useState('');
  const [aiGenLoading, setAiGenLoading] = useState(false);

  const [statusMsg, setStatusMsg] = useState('');

  const loadFiles = () => {
    const params = new URLSearchParams({
      q: filesSearch,
      category: fileCategory,
      stage: fileStage,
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
  }, [filesSearch, fileCategory, fileStage, selectedFolderId, onlyFavFiles, filesPage, user?.uid]);

  useEffect(() => {
    loadExams();
  }, [user?.uid]);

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

  const pickUploadFile = (file: File | null) => {
    setSelectedUploadFile(file);
    if (!file) return;
    const autoCategory = file.type.startsWith('video/')
      ? 'فيديوهات تعليمية'
      : file.type.startsWith('audio/')
      ? 'صوتيات'
      : file.type.startsWith('image/')
      ? 'صور ورسوم'
      : uploadForm.category;
    const baseName = file.name.replace(/\.[^.]+$/, '');
    setUploadForm((prev) => ({
      ...prev,
      title: prev.title.trim() ? prev.title : baseName,
      category: autoCategory,
    }));
  };

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireAuth();
    if (!selectedUploadFile) {
      setStatusMsg('يرجى اختيار ملف أو سحبه إلى منطقة الرفع.');
      return;
    }
    setUploading(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
        reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
        reader.readAsDataURL(selectedUploadFile);
      });
      await apiFetch('/api/files/upload', {
        method: 'POST',
        body: JSON.stringify({
          title: uploadForm.title || selectedUploadFile.name,
          fileName: selectedUploadFile.name,
          mimeType: selectedUploadFile.type || 'application/octet-stream',
          base64Data,
          category: uploadForm.category,
          stage: uploadForm.stage,
          folderId: selectedFolderId === 'all' ? 'folder_root' : selectedFolderId,
          visibility: uploadForm.visibility,
          textContent: uploadForm.textContent,
        }),
      });
      setUploadForm({ title: '', category: 'ملفات تعليمية', stage: 'المرحلة الثانوية', visibility: 'public', textContent: '' });
      setSelectedUploadFile(null);
      setStatusMsg('تم رفع الملف وحفظه في المكتبة المركزية بنجاح.');
      loadFiles();
    } catch (err: any) {
      setStatusMsg(err.message);
    } finally {
      setUploading(false);
    }
  };

  const openFilePreview = (f: any) => {
    setPreviewFile(f);
    setAiFileSummary('');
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

  const canManageExamsOrAppeals = Boolean(
    user && (user.tier === 1 || user.isTeacher || permissions?.canManageExams || permissions?.canGradeAppeals)
  );

  const usedMb = ((user?.storageUsedBytes || 0) / (1024 * 1024)).toFixed(2);
  const quotaMb = ((user?.storageQuotaBytes || 50 * 1024 * 1024) / (1024 * 1024)).toFixed(0);

  return (
    <div className="min-h-screen bg-[#0F1115] text-slate-100 pb-24">
      {/* Obsidian Black, Gray & Gold Hero Banner */}
      <div className="relative overflow-hidden border-b border-[#D4AF37]/25 bg-[#0A0C0F]">
        <img
          src={resolveAssetUrl('/src/assets/images/files_exams_banner_1797110257162.jpg')}
          alt="الملفات والامتحانات"
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-48 sm:h-60 object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0F1115] via-[#0F1115]/70 to-[#0F1115]/20" />
        <div className="absolute inset-0 max-w-7xl mx-auto px-4 sm:px-6 flex flex-col justify-end pb-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/35 bg-[#0F1115]/80 px-2.5 py-1 text-[11px] font-bold text-[#D4AF37] backdrop-blur-sm">
                <span>القسم الرابع</span>
                <span>·</span>
                <span>المكتبة المركزية للملفات وبوابة الامتحانات الذكية</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
                المكتبة الرقمية وبوابة الامتحانات
              </h1>
            </div>
            {user && (
              <div className="px-4 py-2.5 rounded-xl bg-[#1C2028]/90 border border-[#D4AF37]/35 text-xs font-mono-num backdrop-blur-sm shadow-lg">
                المساحة التخزينية: <span className="text-[#D4AF37] font-bold">{usedMb}</span> / {quotaMb} MB
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="sticky top-14 z-20 bg-[#14171D]/95 backdrop-blur-xl border-b border-white/10 shadow-md">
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
                  activeTab === t.id ? 'bg-[#D4AF37] text-[#0F1115] shadow-sm' : 'text-slate-300 hover:bg-[#1C2028]'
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
          <div className="bg-[#1C2028] border border-[#D4AF37]/40 rounded-xl px-4 py-2.5 text-sm flex items-center justify-between">
            <span>{statusMsg}</span>
            <button onClick={() => setStatusMsg('')} className="text-xs text-[#D4AF37] underline">إغلاق</button>
          </div>
        )}

        {/* TAB 1: CENTRAL FILE LIBRARY */}
        {activeTab === 'files' && (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Sidebar: Folders & Upload */}
            <div className="lg:col-span-4 space-y-4">
              <div className="bg-[#1C2028] border border-white/10 rounded-2xl p-5 space-y-3">
                <h2 className="font-bold text-[#D4AF37]">المجلدات والوصول السريع</h2>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="اسم مجلد شخصي جديد..."
                    className="flex-1 px-3 py-2 rounded-xl bg-[#0F1115] border border-white/10 text-xs"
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

                <div className="space-y-1">
                  <button
                    onClick={() => { setSelectedFolderId('all'); setOnlyFavFiles(false); }}
                    className={`w-full text-right px-3 py-2 rounded-xl text-xs font-semibold ${
                      selectedFolderId === 'all' && !onlyFavFiles ? 'bg-[#D4AF37] text-[#0F1115]' : 'bg-[#0F1115] text-slate-300'
                    }`}
                  >
                    جميع الملفات ({filesTotal})
                  </button>
                  <button
                    onClick={() => setOnlyFavFiles((v) => !v)}
                    className={`w-full text-right px-3 py-2 rounded-xl text-xs font-semibold ${
                      onlyFavFiles ? 'bg-[#D4AF37] text-[#0F1115]' : 'bg-[#0F1115] text-slate-300'
                    }`}
                  >
                    الملفات المفضلة
                  </button>
                  {folders.map((fl) => (
                    <button
                      key={fl.id}
                      onClick={() => { setSelectedFolderId(fl.id); setOnlyFavFiles(false); }}
                      className={`w-full text-right px-3 py-2 rounded-xl text-xs font-semibold ${
                        selectedFolderId === fl.id ? 'bg-[#D4AF37] text-[#0F1115]' : 'bg-[#0F1115] text-slate-300'
                      }`}
                    >
                      📁 {fl.name}
                    </button>
                  ))}
                </div>
              </div>

              {/* Upload File Form with Drag & Drop */}
              <form onSubmit={handleFileUpload} className="bg-[#1C2028] border border-white/10 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-white flex items-center gap-2 text-sm">
                    <Upload className="w-4 h-4 text-[#D4AF37]" />
                    مركز رفع الملفات
                  </h3>
                  <span className="text-[11px] font-mono-num text-slate-400">حد أقصى 15MB</span>
                </div>

                <label
                  onDragOver={(e) => { e.preventDefault(); setIsDraggingFile(true); }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    const f = e.dataTransfer.files?.[0] || null;
                    pickUploadFile(f);
                  }}
                  className={`block cursor-pointer rounded-xl border-2 border-dashed p-4 text-center transition ${
                    isDraggingFile
                      ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                      : 'border-white/15 bg-[#0F1115]/70 hover:border-[#D4AF37]/50'
                  }`}
                >
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.mp3,.wav,.ogg,.mp4,.webm,.txt,.md"
                    onChange={(e) => pickUploadFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                  {selectedUploadFile ? (
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-[#D4AF37] truncate">{selectedUploadFile.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono-num">
                        {(selectedUploadFile.size / (1024 * 1024) >= 1
                          ? `${(selectedUploadFile.size / (1024 * 1024)).toFixed(2)} MB`
                          : `${(selectedUploadFile.size / 1024).toFixed(1)} KB`)}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1 text-xs text-slate-400">
                      <Upload className="w-5 h-5 mx-auto text-[#D4AF37]" />
                      <div className="font-semibold text-slate-200">اسحب الملف هنا أو اضغط للاختيار</div>
                      <div className="text-[11px]">PDF, Word, PPT, فيديو محمي MP4/WebM, صوت, صور</div>
                    </div>
                  )}
                </label>

                <input
                  type="text"
                  dir="auto"
                  value={uploadForm.title}
                  onChange={(e) => setUploadForm({ ...uploadForm, title: e.target.value })}
                  placeholder="عنوان الملف"
                  className="w-full px-3 py-2 rounded-xl bg-[#0F1115] border border-white/10 text-xs bidi-safe"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={uploadForm.category}
                    onChange={(e) => setUploadForm({ ...uploadForm, category: e.target.value })}
                    className="px-2.5 py-2 rounded-xl bg-[#0F1115] border border-white/10 text-xs"
                  >
                    <option value="ملفات تعليمية">ملفات تعليمية</option>
                    <option value="فيديوهات تعليمية">فيديوهات تعليمية</option>
                    <option value="ملخصات">ملخصات</option>
                    <option value="قرآن وتجويد">قرآن وتجويد</option>
                    <option value="صوتيات">صوتيات</option>
                    <option value="صور ورسوم">صور ورسوم</option>
                  </select>
                  <select
                    value={uploadForm.stage}
                    onChange={(e) => setUploadForm({ ...uploadForm, stage: e.target.value })}
                    className="px-2.5 py-2 rounded-xl bg-[#0F1115] border border-white/10 text-xs"
                  >
                    <option value="المرحلة الثانوية">المرحلة الثانوية</option>
                    <option value="المرحلة المتوسطة">المرحلة المتوسطة</option>
                    <option value="المرحلة الابتدائية">المرحلة الابتدائية</option>
                    <option value="الجامعة والتخصص">الجامعة والتخصص</option>
                    <option value="عام">عام</option>
                  </select>
                </div>
                <select
                  value={uploadForm.visibility}
                  onChange={(e) => setUploadForm({ ...uploadForm, visibility: e.target.value })}
                  className="w-full px-2.5 py-2 rounded-xl bg-[#0F1115] border border-white/10 text-xs"
                >
                  <option value="public">صلاحية الوصول: عام لجميع الأعضاء</option>
                  <option value="private">صلاحية الوصول: خاص بحسابي فقط</option>
                </select>
                <textarea
                  rows={2}
                  dir="auto"
                  value={uploadForm.textContent}
                  onChange={(e) => setUploadForm({ ...uploadForm, textContent: e.target.value })}
                  placeholder="وصف أو محتوى نصي مفهرس (لتسهيل البحث والتلخيص بالذكاء الاصطناعي)..."
                  className="w-full px-3 py-2 rounded-xl bg-[#0F1115] border border-white/10 text-xs bidi-safe"
                />
                <button
                  type="submit"
                  disabled={uploading}
                  className="w-full py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#e3bf49] text-[#0F1115] text-xs font-extrabold transition disabled:opacity-50"
                >
                  {uploading ? 'جاري الرفع والحفظ...' : 'رفع وحفظ في المكتبة'}
                </button>
              </form>
            </div>

            {/* Files Grid + In-Content Search + Preview */}
            <div className="lg:col-span-8 space-y-4">
              <div className="bg-[#1C2028] border border-white/10 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap gap-2.5 items-center">
                  <div className="flex-1 min-w-[200px] flex items-center gap-2 bg-[#0F1115] border border-white/10 rounded-xl px-3 py-2">
                    <Search className="w-4 h-4 text-[#D4AF37]" />
                    <input
                      type="text"
                      dir="auto"
                      value={filesSearch}
                      onChange={(e) => { setFilesSearch(e.target.value); setFilesPage(1); }}
                      placeholder="ابحث باسم الملف أو داخل محتواه النصي..."
                      className="flex-1 bg-transparent text-xs outline-none bidi-safe"
                    />
                  </div>
                  <select
                    value={fileStage}
                    onChange={(e) => { setFileStage(e.target.value); setFilesPage(1); }}
                    className="px-3 py-2 rounded-xl bg-[#0F1115] border border-white/10 text-xs"
                  >
                    <option value="الكل">كل المراحل</option>
                    <option value="المرحلة الثانوية">المرحلة الثانوية</option>
                    <option value="المرحلة المتوسطة">المرحلة المتوسطة</option>
                    <option value="المرحلة الابتدائية">المرحلة الابتدائية</option>
                    <option value="الجامعة والتخصص">الجامعة والتخصص</option>
                    <option value="عام">عام</option>
                  </select>
                  <div className="flex items-center rounded-xl border border-white/10 bg-[#0F1115] p-1">
                    <button
                      type="button"
                      onClick={() => setFilesViewMode('grid')}
                      className={`p-1.5 rounded-lg ${filesViewMode === 'grid' ? 'bg-[#D4AF37] text-[#0F1115]' : 'text-slate-400'}`}
                      title="عرض شبكي"
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilesViewMode('list')}
                      className={`p-1.5 rounded-lg ${filesViewMode === 'list' ? 'bg-[#D4AF37] text-[#0F1115]' : 'text-slate-400'}`}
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
                          : 'bg-[#0F1115] text-slate-300 border border-white/10 hover:border-[#D4AF37]/40'
                      }`}
                    >
                      {cat === 'الكل' ? 'جميع التصنيفات' : cat}
                    </button>
                  ))}
                </div>
              </div>

              {files.length === 0 ? (
                <div className="bg-[#1C2028] border border-white/10 rounded-2xl p-12 text-center space-y-2">
                  <FileText className="w-10 h-10 mx-auto text-[#D4AF37]/70" />
                  <div className="font-bold text-white">المكتبة فارغة حالياً</div>
                  <p className="text-xs text-slate-400">
                    ارفع أول ملف تعليمي أو فيديو محمي من مركز الرفع الجانبي لمعاينته، تنظيمه في مجلدات، وتلخيصه بالذكاء الاصطناعي.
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
                    const canModify = Boolean(user && (user.uid === f.ownerUid || user.tier === 1 || permissions?.canEditFiles));
                    const canRemove = Boolean(user && (user.uid === f.ownerUid || user.tier === 1 || permissions?.canDeleteContent || permissions?.canEditFiles));
                    const TypeIcon = isVideo ? Film : isAudio ? Headphones : isImage ? ImageIcon : mime === 'application/pdf' ? FileText : File;
                    const sizeText = f.sizeBytes >= 1024 * 1024
                      ? `${(f.sizeBytes / (1024 * 1024)).toFixed(2)} MB`
                      : `${(f.sizeBytes / 1024).toFixed(1)} KB`;

                    return (
                      <div key={f.id} className="bg-[#1C2028] border border-white/10 hover:border-[#D4AF37]/45 transition-colors rounded-2xl p-4 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <div className={`w-10 h-10 rounded-xl shrink-0 flex items-center justify-center border ${
                              isVideo
                                ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300'
                                : 'bg-[#0F1115] border-white/10 text-[#D4AF37]'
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
                                    className="flex-1 px-2 py-1 rounded-lg bg-[#0F1115] border border-[#D4AF37] text-xs text-white bidi-safe"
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
                                <div className="font-bold text-white text-sm flex items-center gap-2 flex-wrap">
                                  <span dir="auto" className="truncate bidi-safe">{f.title}</span>
                                  {isVideo && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-950/90 text-emerald-300 border border-emerald-500/30 whitespace-nowrap shrink-0">
                                      فيديو محمي
                                    </span>
                                  )}
                                </div>
                              )}
                              <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span>{f.category}</span>
                                <span>·</span>
                                <span className="font-mono-num">{sizeText}</span>
                                <span>·</span>
                                <span className="inline-flex items-center gap-1">
                                  {f.visibility === 'private' ? <Lock className="w-3 h-3 text-amber-400" /> : <Globe className="w-3 h-3 text-sky-400" />}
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
                            className={`p-1.5 rounded-lg shrink-0 ${isFav ? 'text-rose-400' : 'text-slate-500 hover:text-white'}`}
                            title="مفضلة"
                          >
                            <Heart className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/10 text-xs">
                          <button
                            onClick={() => openFilePreview(f)}
                            className="px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#e3bf49] text-[#0F1115] font-bold flex items-center gap-1 whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            معاينة وتلخيص AI
                          </button>
                          {!isVideo && (
                            <a
                              href={String(f.downloadUrl || '').startsWith('data:') ? f.downloadUrl : `${f.downloadUrl}?download=1`}
                              download={f.fileName || f.title}
                              className="px-3 py-1.5 rounded-lg bg-[#0F1115] border border-white/15 hover:border-[#D4AF37] flex items-center gap-1 whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              تنزيل
                            </a>
                          )}
                          <button
                            onClick={() => {
                              onShareToCommunity(`مشاركة ملف من المكتبة: ${f.title}`);
                              setStatusMsg('تمت مشاركة الملف في المجتمع.');
                            }}
                            className="p-1.5 rounded-lg bg-[#0F1115] border border-white/10 text-slate-300 hover:text-white"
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
                                className="p-1.5 rounded-lg bg-[#0F1115] border border-white/10 text-slate-300 hover:text-[#D4AF37]"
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
                                className="p-1.5 rounded-lg bg-[#0F1115] border border-white/10 text-slate-300 hover:text-amber-300"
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
                              className="p-1.5 rounded-lg bg-rose-950/60 text-rose-300 hover:bg-rose-900 mr-auto"
                              title="حذف"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Preview Modal / Panel */}
              {previewFile && (
                <div className="bg-[#1C2028] border-2 border-[#D4AF37]/60 rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 dir="auto" className="font-bold text-white bidi-safe">{previewFile.title}</h3>
                      <div className="text-xs text-slate-400">{previewFile.mimeType} · {previewFile.category}</div>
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
                      <button onClick={() => setPreviewFile(null)} className="text-xs text-slate-400 hover:text-white underline">إغلاق</button>
                    </div>
                  </div>

                  {previewFile.mimeType.startsWith('image/') && (
                    <img src={previewFile.downloadUrl} alt={previewFile.title} className="max-h-80 rounded-xl mx-auto" />
                  )}
                  {previewFile.mimeType.startsWith('video/') && (
                    <ProtectedVideoPlayer
                      src={previewFile.downloadUrl}
                      title={previewFile.title}
                      storageKey={`manara_file_video_${previewFile.id}`}
                      viewerName={user?.displayName || 'مستخدم المنارة'}
                      viewerAiId={user?.aiId || 'MNR-GUEST'}
                    />
                  )}
                  {previewFile.mimeType.startsWith('audio/') && (
                    <audio controls src={previewFile.downloadUrl} className="w-full" />
                  )}
                  {previewFile.mimeType === 'application/pdf' && (
                    <iframe src={previewFile.downloadUrl} title={previewFile.title} className="w-full h-96 rounded-xl bg-white" />
                  )}
                  {previewFile.textPreview && (
                    <div dir="auto" className="p-3.5 rounded-xl bg-[#0F1115] text-xs text-slate-200 whitespace-pre-wrap max-h-48 overflow-y-auto bidi-safe">
                      {previewFile.textPreview}
                    </div>
                  )}
                  {aiFileSummary && (
                    <div dir="auto" className="p-4 rounded-xl bg-[#0F1115] border border-[#D4AF37]/40 text-sm text-amber-100 whitespace-pre-wrap bidi-safe">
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
            <div className="bg-[#1C2028] border border-white/10 rounded-2xl p-12 text-center space-y-3">
              <BookOpenCheck className="w-10 h-10 mx-auto text-[#D4AF37]/75" />
              <div className="font-bold text-white text-base">لا توجد امتحانات منشورة حالياً</div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                تم تنظيف المكتبة من الامتحانات التجريبية. يمكن للمعلمين والمشرفين إنشاء امتحانات ذكية مخصصة بنماذج (أ/ب/ج) من منشئ الامتحانات.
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
                <div key={ex.id} className="bg-[#1C2028] border border-white/10 rounded-2xl p-5 space-y-4">
                  <div>
                    <div className="text-xs text-[#D4AF37] font-semibold">{ex.subject} · {ex.category || 'امتحان'} · {ex.durationMinutes} دقيقة</div>
                    <h3 className="text-lg font-bold text-white mt-1">{ex.title}</h3>
                    <div className="text-xs text-slate-400 mt-1">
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
            <div className="lg:col-span-8 bg-[#1C2028] border border-[#D4AF37]/30 rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <div className="text-xs text-[#D4AF37]">{runningExam.title} · {examModelLabel}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{flatQuestions[currentQIdx]?.sectionTitle}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="px-3 py-1.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 font-mono-num text-sm font-bold">
                    ⏱ {String(Math.floor(examSecondsLeft / 60)).padStart(2, '0')}:{String(examSecondsLeft % 60).padStart(2, '0')}
                  </span>
                  <button
                    onClick={() => onOpenAiWithContext('exam', flatQuestions[currentQIdx]?.prompt || '')}
                    className="px-3 py-1.5 rounded-xl bg-[#0F1115] border border-[#D4AF37]/40 text-xs text-[#D4AF37] flex items-center gap-1"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    توضيح السؤال بالذكاء الاصطناعي
                  </button>
                </div>
              </div>

              {flatQuestions[currentQIdx] && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>سؤال {currentQIdx + 1} من {flatQuestions.length} ({flatQuestions[currentQIdx].points} درجات)</span>
                    <button
                      onClick={() => {
                        const qid = flatQuestions[currentQIdx].id;
                        setFlaggedIds((f) => (f.includes(qid) ? f.filter((x) => x !== qid) : [...f, qid]));
                      }}
                      className={`px-2.5 py-1 rounded-lg flex items-center gap-1 ${
                        flaggedIds.includes(flatQuestions[currentQIdx].id) ? 'bg-amber-500 text-slate-950 font-bold' : 'bg-[#0F1115] text-slate-300'
                      }`}
                    >
                      <Flag className="w-3.5 h-3.5" />
                      تحديد للمراجعة
                    </button>
                  </div>

                  <h3 className="text-lg font-bold text-white leading-relaxed">{flatQuestions[currentQIdx].prompt}</h3>

                  {(flatQuestions[currentQIdx].type === 'mcq' || flatQuestions[currentQIdx].type === 'tf') && (
                    <div className="space-y-2.5">
                      {(flatQuestions[currentQIdx].choices || []).map((ch: string) => {
                        const selected = answers[flatQuestions[currentQIdx].id] === ch;
                        return (
                          <button
                            key={ch}
                            onClick={() => setAnswers({ ...answers, [flatQuestions[currentQIdx].id]: ch })}
                            className={`w-full text-right p-3.5 rounded-xl border text-sm font-semibold transition-colors ${
                              selected ? 'bg-[#D4AF37] text-[#0F1115] border-[#D4AF37]' : 'bg-[#0F1115] border-white/10 hover:border-[#D4AF37]/50'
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
                        <div className="p-3 rounded-xl bg-[#0F1115] text-xs text-slate-300 space-y-1">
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
                        className="w-full px-4 py-3 rounded-xl bg-[#0F1115] border border-white/15 text-sm"
                      />
                    </div>
                  )}

                  {flatQuestions[currentQIdx].type === 'essay' && (
                    <textarea
                      rows={4}
                      value={answers[flatQuestions[currentQIdx].id] || ''}
                      onChange={(e) => setAnswers({ ...answers, [flatQuestions[currentQIdx].id]: e.target.value })}
                      placeholder="اكتب الإجابة المقالية التفصيلية هنا..."
                      className="w-full p-4 rounded-xl bg-[#0F1115] border border-white/15 text-sm"
                    />
                  )}

                  <div className="flex items-center justify-between pt-3 border-t border-white/10">
                    <button
                      onClick={() => setCurrentQIdx((i) => Math.max(0, i - 1))}
                      disabled={currentQIdx === 0}
                      className="px-4 py-2 rounded-xl bg-[#0F1115] text-xs font-semibold disabled:opacity-40"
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
            <div className="lg:col-span-4 bg-[#1C2028] border border-white/10 rounded-2xl p-5 space-y-4">
              <h3 className="font-bold text-[#D4AF37] text-sm">خريطة الأسئلة</h3>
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
                          ? 'border-white bg-[#D4AF37] text-[#0F1115]'
                          : flagged
                          ? 'border-amber-400 bg-amber-950/60 text-amber-300'
                          : answered
                          ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                          : 'border-white/10 bg-[#0F1115] text-slate-400'
                      }`}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
              <div className="text-[11px] text-slate-400">يتم حفظ جميع إجاباتك تلقائياً أثناء الحل.</div>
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
              <div className="bg-[#1C2028] border-2 border-[#D4AF37] rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#D4AF37] font-bold">نتيجة الامتحان والمراجعة</div>
                    <h2 className="text-xl font-bold text-white">{lastSubmittedAttempt.examTitle}</h2>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-2xl font-bold font-mono-num text-[#D4AF37]">
                      {lastSubmittedAttempt.score} / {lastSubmittedAttempt.maxScore}
                    </span>
                    <button
                      onClick={() => window.print()}
                      className="px-3.5 py-2 rounded-xl bg-[#0F1115] border border-white/15 text-xs flex items-center gap-1.5"
                    >
                      <Printer className="w-4 h-4" />
                      استخراج تقرير PDF
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {(lastSubmittedAttempt.breakdown || []).map((b: any, i: number) => (
                    <div key={i} className="p-3 rounded-xl bg-[#0F1115] border border-white/10 text-xs space-y-1">
                      <div className="flex items-center justify-between font-bold">
                        <span>{b.prompt}</span>
                        <span className={b.isCorrect ? 'text-emerald-400' : b.pendingManual ? 'text-amber-300' : 'text-rose-400'}>
                          {b.pendingManual ? 'تصحيح يدوي' : `${b.earned} / ${b.max}`}
                        </span>
                      </div>
                      <div className="text-slate-300">إجابتك: {b.userAns || 'بدون إجابة'} · الإجابة المعتمدة: {b.correctAnswer}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid lg:grid-cols-2 gap-6">
              <div className="bg-[#1C2028] border border-white/10 rounded-2xl p-5 space-y-3">
                <h3 className="font-bold text-[#D4AF37]">سجل الامتحانات ومقارنة المحاولات</h3>
                {attempts.length === 0 ? (
                  <p className="text-xs text-slate-400">لا توجد محاولات اختبارية مسجلة بعد.</p>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto">
                    {attempts.map((a) => (
                      <div key={a.id} className="p-3.5 rounded-xl bg-[#0F1115] border border-white/10 text-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-white">{a.examTitle}</span>
                          <span className="font-mono-num text-[#D4AF37] font-bold">{a.score} / {a.maxScore}</span>
                        </div>
                        <div className="flex items-center justify-between text-slate-400">
                          <span>الحالة: {a.status} · {a.createdAt.slice(0, 10)}</span>
                          <button
                            onClick={() => setAppealTargetId(a.id)}
                            className="text-[#D4AF37] underline"
                          >
                            رفع تظلم على الدرجة
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {appealTargetId && (
                  <div className="p-4 rounded-xl bg-[#0F1115] border border-[#D4AF37]/40 space-y-2">
                    <div className="text-xs font-bold text-[#D4AF37]">تقديم تظلم إلكتروني</div>
                    <textarea
                      rows={2}
                      value={appealReason}
                      onChange={(e) => setAppealReason(e.target.value)}
                      placeholder="اذكر سبب التظلم ورقم السؤال..."
                      className="w-full p-2.5 rounded-lg bg-[#1C2028] text-xs"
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

              <div className="bg-[#1C2028] border border-white/10 rounded-2xl p-5 space-y-3">
                <h3 className="font-bold text-[#D4AF37]">التظلمات وإعادة التصحيح المعتمدة</h3>
                {appeals.length === 0 ? (
                  <p className="text-xs text-slate-400">لا توجد تظلمات حالياً.</p>
                ) : (
                  <div className="space-y-3">
                    {appeals.map((ap) => (
                      <div key={ap.id} className="p-3.5 rounded-xl bg-[#0F1115] border border-white/10 text-xs space-y-2">
                        <div className="flex items-center justify-between font-bold">
                          <span>{ap.userName} · {ap.examTitle}</span>
                          <span className={ap.status === 'resolved' ? 'text-emerald-400' : 'text-amber-300'}>{ap.status}</span>
                        </div>
                        <p className="text-slate-300">{ap.reason}</p>
                        {permissions?.canGradeAppeals || user?.tier === 1 ? (
                          ap.status !== 'resolved' && (
                            <div className="flex gap-2 pt-1">
                              <input
                                type="number"
                                placeholder="الدرجة الجديدة"
                                value={regradeInputs[ap.id]?.newScore || ''}
                                onChange={(e) =>
                                  setRegradeInputs({ ...regradeInputs, [ap.id]: { newScore: e.target.value, note: regradeInputs[ap.id]?.note || '' } })
                                }
                                className="w-24 px-2 py-1 rounded bg-[#1C2028] border border-white/10"
                              />
                              <input
                                type="text"
                                placeholder="ملاحظة المراجعة"
                                value={regradeInputs[ap.id]?.note || ''}
                                onChange={(e) =>
                                  setRegradeInputs({ ...regradeInputs, [ap.id]: { newScore: regradeInputs[ap.id]?.newScore || '', note: e.target.value } })
                                }
                                className="flex-1 px-2 py-1 rounded bg-[#1C2028] border border-white/10"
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

        {/* TAB 5: EXAM BUILDER + AI QUESTION GENERATOR */}
        {activeTab === 'exam_builder' && canManageExamsOrAppeals && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-[#1C2028] border border-white/10 rounded-2xl p-5 space-y-4">
              <h2 className="font-bold text-[#D4AF37]">إنشاء امتحان متعدد الأقسام</h2>
              <input
                type="text"
                value={builderForm.title}
                onChange={(e) => setBuilderForm({ ...builderForm, title: e.target.value })}
                placeholder="عنوان الامتحان"
                className="w-full px-3 py-2 rounded-xl bg-[#0F1115] border border-white/10 text-xs"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={builderForm.subject}
                  onChange={(e) => setBuilderForm({ ...builderForm, subject: e.target.value })}
                  placeholder="المادة"
                  className="px-3 py-2 rounded-xl bg-[#0F1115] border border-white/10 text-xs"
                />
                <input
                  type="text"
                  value={builderForm.stage}
                  onChange={(e) => setBuilderForm({ ...builderForm, stage: e.target.value })}
                  placeholder="المرحلة"
                  className="px-3 py-2 rounded-xl bg-[#0F1115] border border-white/10 text-xs"
                />
                <input
                  type="number"
                  value={builderForm.durationMinutes}
                  onChange={(e) => setBuilderForm({ ...builderForm, durationMinutes: Number(e.target.value) })}
                  placeholder="الدقائق"
                  className="px-3 py-2 rounded-xl bg-[#0F1115] border border-white/10 text-xs font-mono-num"
                />
              </div>

              {/* AI Question Generator */}
              <div className="p-3.5 rounded-xl bg-[#0F1115] border border-[#D4AF37]/30 space-y-2">
                <div className="text-xs font-bold text-[#D4AF37] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  توليد أسئلة بالذكاء الاصطناعي وإضافتها للامتحان
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={aiGenTopic}
                    onChange={(e) => setAiGenTopic(e.target.value)}
                    placeholder="اكتب موضوع الدرس لتوليد 4 أسئلة..."
                    className="flex-1 px-3 py-2 rounded-lg bg-[#1C2028] text-xs"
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
                  <div key={idx} className="p-2.5 rounded-lg bg-[#0F1115] flex items-center justify-between">
                    <span className="truncate">{q.prompt}</span>
                    <button onClick={() => setBuilderQuestions((qs) => qs.filter((_, i) => i !== idx))} className="text-rose-400">حذف</button>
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

            <div className="lg:col-span-6 bg-[#1C2028] border border-white/10 rounded-2xl p-5 space-y-3">
              <h3 className="font-bold text-[#D4AF37]">بنك الأسئلة المركزي</h3>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {questionBank.map((q) => (
                  <div key={q.id} className="p-3 rounded-xl bg-[#0F1115] border border-white/10 text-xs flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-white">{q.prompt}</div>
                      <div className="text-slate-400 mt-0.5">{q.subject} · {q.difficulty} · {q.type}</div>
                    </div>
                    <button
                      onClick={() => setBuilderQuestions((prev) => [...prev, { ...q, id: `q_${Date.now()}_${Math.random()}` }])}
                      className="px-2.5 py-1.5 rounded-lg bg-[#D4AF37] text-[#0F1115] font-bold shrink-0"
                    >
                      + إضافة
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
