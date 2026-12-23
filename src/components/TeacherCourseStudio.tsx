import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  ClipboardCheck,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Film,
  GraduationCap,
  Image as ImageIcon,
  Layers,
  Link2,
  Plus,
  Save,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { hasVerifiedFirebaseAuth, syncCourseToFirestore } from '../lib/firestoreSync';
import {
  prepareCompactStudyImageDataUrl,
  prepareCoverImageDataUrl,
  uploadMediaSmart,
} from '../lib/mediaStorage';
import { sanitizeHttpUrl, sanitizeMediaSrc } from '../lib/urlSafety';
import { BAC_TRACKS, type UserProfile } from '../types';

interface CreateCourseStudioModalProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  allSubjectNames: string[];
  canSyncFirestore: boolean;
  onCourseCreated: (course: any, openStudioAfter?: boolean) => void;
  onNotify: (msg: string) => void;
}

export function CreateCourseStudioModal({
  open,
  onClose,
  user,
  allSubjectNames,
  canSyncFirestore,
  onCourseCreated,
  onNotify,
}: CreateCourseStudioModalProps) {
  const createInitialForm = () => ({
    title: '',
    subject: '',
    stage: 'الثانية باكالوريا',
    grade: 'الثانية باكالوريا',
    bacTrack: user?.bacTrack || 'العلوم الفيزيائية',
    level: 'متوسط',
    thumbnailUrl: '',
    unitTitle: 'الوحدة الأولى: المدخل التأسيسي',
    description: '',
    lessonTitle: '',
    lessonSummary: '',
    durationMin: 20,
    videoUrl: '',
    lessonThumbnailUrl: '',
    lessonImages: [] as string[],
    isPaid: false,
    price: 0,
    originalPrice: 0,
    accessDurationDays: 0,
    currency: 'ج.م',
    paymentHint: '',
  });
  const [form, setForm] = useState(createInitialForm);
  const [saving, setSaving] = useState(false);
  const [processingImages, setProcessingImages] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (open) {
      setForm(createInitialForm());
      setLocalError('');
    }
  }, [open]);

  if (!open) return null;

  const handleUploadCover = async (file: File) => {
    setProcessingImages(true);
    setLocalError('');
    try {
      const dataUrl = await prepareCoverImageDataUrl(file);
      setForm((prev) => ({
        ...prev,
        thumbnailUrl: dataUrl,
        lessonThumbnailUrl: prev.lessonThumbnailUrl || dataUrl,
      }));
    } catch (err: any) {
      setLocalError(err?.message || 'تعذر تجهيز صورة الغلاف.');
    } finally {
      setProcessingImages(false);
    }
  };

  const handleUploadLessonCover = async (file: File) => {
    setProcessingImages(true);
    setLocalError('');
    try {
      const dataUrl = await prepareCoverImageDataUrl(file);
      setForm((prev) => ({ ...prev, lessonThumbnailUrl: dataUrl }));
    } catch (err: any) {
      setLocalError(err?.message || 'تعذر تجهيز صورة بطاقة الدرس.');
    } finally {
      setProcessingImages(false);
    }
  };

  const handleUploadLessonImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setProcessingImages(true);
    setLocalError('');
    try {
      const list = Array.from(files).filter((f) => f.type.startsWith('image/')).slice(0, 8);
      const encoded = await Promise.all(list.map((f) => prepareCompactStudyImageDataUrl(f)));
      setForm((prev) => ({
        ...prev,
        lessonImages: [...prev.lessonImages, ...encoded].slice(0, 8),
      }));
    } catch (err: any) {
      setLocalError(err?.message || 'تعذر تجهيز صور السبورة.');
    } finally {
      setProcessingImages(false);
    }
  };

  const handleUploadVideo = async (file: File) => {
    setUploadingVideo(true);
    setLocalError('');
    try {
      const res = await uploadMediaSmart({
        file,
        title: file.name.replace(/\.[^.]+$/, ''),
        category: 'فيديوهات تعليمية',
        stage: form.stage || 'الثانية باكالوريا',
        bacTrack: form.bacTrack || 'جميع المسالك',
        thumbnailUrl: form.thumbnailUrl,
        folderId: 'folder_root',
        visibility: 'public',
      });
      const url = res.file?.downloadUrl || `/api/files/${res.file?.id}/content`;
      setForm((prev) => ({ ...prev, videoUrl: url }));
    } catch (err: any) {
      setLocalError(err?.message || 'تعذر رفع الفيديو.');
    } finally {
      setUploadingVideo(false);
    }
  };

  const submitCreate = async (openStudioAfter: boolean) => {
    if (saving) return;
    setLocalError('');
    if (form.title.trim().length < 2) {
      setLocalError('يرجى كتابة عنوان الكورس (حرفان فأكثر).');
      return;
    }
    if (form.videoUrl.trim() && !sanitizeHttpUrl(form.videoUrl, true)) {
      setLocalError('رابط الفيديو غير صالح. يجب أن يبدأ بـ https:// أو http://.');
      return;
    }
    if (form.thumbnailUrl.trim() && !sanitizeMediaSrc(form.thumbnailUrl)) {
      setLocalError('رابط صورة الغلاف غير صالح.');
      return;
    }

    setSaving(true);
    try {
      const canCloud = canSyncFirestore || hasVerifiedFirebaseAuth();
      let createdCourse: any = null;
      try {
        const res = await apiFetch('/api/platform/education/courses', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        createdCourse = res?.course || null;
      } catch (serverErr: any) {
        if (!canCloud) throw serverErr;
        const ts = Date.now();
        createdCourse = {
          id: `course_${ts}_${Math.random().toString(36).slice(2, 6)}`,
          title: form.title.trim(),
          subject: form.subject.trim() || 'عام',
          stage: form.stage || 'الثانية باكالوريا',
          grade: form.grade || form.bacTrack || 'الثانية باكالوريا',
          bacTrack: form.bacTrack || 'جميع المسالك',
          level: form.level || 'متوسط',
          thumbnailUrl: form.thumbnailUrl || '',
          description: form.description || '',
          authorUid: user?.uid || 'owner',
          authorName: user?.displayName || 'مشرف المنارة',
          visibility: 'public',
          isPaid: Boolean(form.isPaid),
          price: form.isPaid ? Math.max(0, Number(form.price) || 0) : 0,
          originalPrice: form.isPaid ? Math.max(0, Number(form.originalPrice) || 0) : 0,
          accessDurationDays: form.isPaid ? Math.max(0, Math.trunc(Number(form.accessDurationDays) || 0)) : 0,
          currency: form.currency || 'ج.م',
          paymentHint: form.paymentHint.trim(),
          enrolledUids: [],
          ratingAvg: 5,
          ratingCount: 0,
          units: [
            {
              id: `unit_${ts}`,
              title: form.unitTitle.trim() || 'الوحدة الأولى',
              lessons: form.lessonTitle.trim()
                ? [
                    {
                      id: `lesson_${ts}`,
                      title: form.lessonTitle.trim(),
                      durationMin: Math.max(1, Number(form.durationMin) || 20),
                      videoUrl: form.videoUrl.trim(),
                      thumbnailUrl: form.lessonThumbnailUrl || form.thumbnailUrl || '',
                      images: form.lessonImages || [],
                      summary: form.lessonSummary.trim(),
                      flashcards: [],
                      attachments: [],
                    },
                  ]
                : [],
            },
          ],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }

      if (createdCourse) {
        if (canCloud) {
          try {
            await syncCourseToFirestore(createdCourse);
          } catch {
            // silent fallback if offline/transient
          }
        }
        onCourseCreated(createdCourse, openStudioAfter);
        onNotify(
          openStudioAfter
            ? 'تم إنشاء الكورس وفتح استوديو المنهج لإضافة وتعديل الدروس.'
            : 'تم نشر الكورس الأكاديمي بنجاح.'
        );
        onClose();
      }
    } catch (err: any) {
      setLocalError(err?.message || 'تعذر إنشاء الكورس.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-3xl bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 bg-[#11151B] text-white flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="font-extrabold text-base flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-sky-400" />
              إنشاء كورس أكاديمي جديد
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              ضغط تلقائي سريع للصور + حفظ فوري على الخادم والسحابة
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto text-xs">
          {localError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 font-bold">
              {localError}
            </div>
          )}

          <div className="space-y-3">
            <div className="font-extrabold text-sm text-[#11151B] dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
              1. هوية الكورس والغلاف
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="عنوان الكورس (مثلاً: الدوال العددية)"
                className="sm:col-span-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 font-semibold"
              />
              <input
                type="text"
                list="studio-subjects-list"
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="المادة الدراسية"
                className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
              />
              <datalist id="studio-subjects-list">
                {allSubjectNames.map((subName) => (
                  <option key={subName} value={subName} />
                ))}
              </datalist>
              <select
                value={form.level}
                onChange={(e) => setForm({ ...form, level: e.target.value })}
                className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 font-semibold"
              >
                <option value="مبتدئ">المستوى: مبتدئ</option>
                <option value="متوسط">المستوى: متوسط</option>
                <option value="متقدم">المستوى: متقدم</option>
              </select>
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5">
              <select
                value={form.bacTrack}
                onChange={(e) => setForm({ ...form, bacTrack: e.target.value })}
                className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 font-semibold"
              >
                {BAC_TRACKS.map((tr) => (
                  <option key={tr} value={tr}>الشعبة: {tr}</option>
                ))}
              </select>
              <input
                type="text"
                value={form.stage}
                onChange={(e) => setForm({ ...form, stage: e.target.value })}
                placeholder="المرحلة (الثانية باكالوريا)"
                className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="font-bold text-slate-700 dark:text-slate-200">
                  وصف الكورس ونبذة المنهج (يظهر للطلاب في بطاقة الكورس وعند المشاركة)
                </label>
                <span className="text-[11px] font-mono-num text-slate-400">
                  {form.description.length}/1200
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={1200}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="اكتب وصفاً واضحاً لمحتوى الكورس، الفئة المستهدفة، وأهم الأهداف التعليمية..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
              />
            </div>

            {/* Pricing & Access Mode */}
            <div className="rounded-xl border border-amber-300/60 dark:border-amber-500/35 bg-amber-50/45 dark:bg-amber-500/10 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#11151B] dark:text-amber-200">نوع الكورس والتسعير</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, isPaid: false, price: 0, originalPrice: 0, accessDurationDays: 0 })}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                      !form.isPaid
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-white dark:bg-[#081428] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    مجاني للجميع
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, isPaid: true, price: form.price || 150 })}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                      form.isPaid
                        ? 'bg-amber-500 text-slate-950 shadow-xs'
                        : 'bg-white dark:bg-[#081428] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    مدفوع (بكود أو طلب دفع)
                  </button>
                </div>
              </div>
              {form.isPaid && (
                <div className="grid sm:grid-cols-12 gap-2.5 pt-1">
                  <div className="sm:col-span-3 space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200">السعر الحالي</label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={form.price}
                      onChange={(e) => setForm({ ...form, price: Math.max(0, Number(e.target.value) || 0) })}
                      className="w-full px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-500/40 bg-white dark:bg-[#081428] dark:text-white font-bold"
                    />
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200">قبل الخصم (اختياري)</label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={form.originalPrice}
                      onChange={(e) => setForm({ ...form, originalPrice: Math.max(0, Number(e.target.value) || 0) })}
                      placeholder="0"
                      className="w-full px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-500/40 bg-white dark:bg-[#081428] dark:text-white"
                    />
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200">العملة</label>
                    <select
                      value={form.currency}
                      onChange={(e) => setForm({ ...form, currency: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-xl border border-amber-200 dark:border-amber-500/40 bg-white dark:bg-[#081428] dark:text-white font-bold"
                    >
                      <option value="ج.م">ج.م</option>
                      <option value="درهم">درهم</option>
                      <option value="ر.س">ر.س</option>
                      <option value="د.ت">د.ت</option>
                      <option value="$">$</option>
                    </select>
                  </div>
                  <div className="sm:col-span-3 space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200">مدة الوصول</label>
                    <select
                      value={form.accessDurationDays}
                      onChange={(e) => setForm({ ...form, accessDurationDays: Number(e.target.value) })}
                      className="w-full px-2 py-2 rounded-xl border border-amber-200 dark:border-amber-500/40 bg-white dark:bg-[#081428] dark:text-white font-bold"
                    >
                      <option value={0}>مدى الحياة</option>
                      <option value={30}>30 يوماً</option>
                      <option value={90}>90 يوماً</option>
                      <option value={180}>180 يوماً</option>
                      <option value={365}>سنة كاملة</option>
                    </select>
                  </div>
                  <div className="sm:col-span-12 space-y-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200">ملاحظة الدفع للطلاب (اختياري)</label>
                    <input
                      type="text"
                      maxLength={300}
                      value={form.paymentHint}
                      onChange={(e) => setForm({ ...form, paymentHint: e.target.value })}
                      placeholder="مثال: يمكنك الدفع عبر التحويل اليدوي أو إدخال كود التفعيل"
                      className="w-full px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-500/40 bg-white dark:bg-[#081428] dark:text-white"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-[#081428]/80 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-slate-700 dark:text-slate-200">غلاف الكورس (اختياري)</div>
                {form.thumbnailUrl.startsWith('data:') && (
                  <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    تم تجهيز صورة مرفوعة وحفظها تلقائياً
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="url"
                  dir="ltr"
                  value={form.thumbnailUrl.startsWith('data:') ? '' : form.thumbnailUrl}
                  onChange={(e) => setForm({ ...form, thumbnailUrl: e.target.value })}
                  placeholder={
                    form.thumbnailUrl.startsWith('data:')
                      ? 'صورة مرفوعة جاهزة (أو الصق رابطاً بديلاً)'
                      : 'https://example.com/cover.jpg'
                  }
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] dark:text-slate-100 text-left"
                />
                <label className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer whitespace-nowrap shrink-0">
                  {processingImages ? 'جاري الضغط...' : 'رفع صورة غلاف'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleUploadCover(file);
                      e.target.value = '';
                    }}
                  />
                </label>
                {form.thumbnailUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        thumbnailUrl: '',
                        lessonThumbnailUrl:
                          prev.lessonThumbnailUrl === prev.thumbnailUrl ? '' : prev.lessonThumbnailUrl,
                      }))
                    }
                    className="px-2.5 py-2 rounded-xl border border-rose-300 text-rose-600 dark:text-rose-300 font-semibold"
                  >
                    إزالة
                  </button>
                )}
              </div>
              {sanitizeMediaSrc(form.thumbnailUrl) && (
                <img
                  key={form.thumbnailUrl}
                  src={sanitizeMediaSrc(form.thumbnailUrl)}
                  alt="معاينة الغلاف"
                  referrerPolicy="no-referrer"
                  className="h-24 w-44 rounded-xl object-cover border border-slate-300 dark:border-slate-700"
                />
              )}
            </div>
          </div>

          <div className="space-y-3">
            <div className="font-extrabold text-sm text-[#11151B] dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
              2. الوحدة الأولى والدرس الافتتاحي (يمكنك تعديله لاحقاً من الاستوديو)
            </div>
            <div className="grid sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                value={form.unitTitle}
                onChange={(e) => setForm({ ...form, unitTitle: e.target.value })}
                placeholder="اسم الوحدة الأولى"
                className="sm:col-span-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
              />
              <input
                type="text"
                value={form.lessonTitle}
                onChange={(e) => setForm({ ...form, lessonTitle: e.target.value })}
                placeholder="عنوان الدرس الأول (اختياري)"
                className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
              />
              <input
                type="number"
                min={1}
                max={240}
                value={form.durationMin}
                onChange={(e) => setForm({ ...form, durationMin: Number(e.target.value) || 20 })}
                placeholder="المدة بالدقائق"
                className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 font-mono-num"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                dir="ltr"
                value={form.videoUrl}
                onChange={(e) => setForm({ ...form, videoUrl: e.target.value })}
                placeholder="رابط فيديو الدرس الأول (اختياري)..."
                className="flex-1 min-w-[200px] px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 text-left"
              />
              <label className="px-3.5 py-2.5 rounded-xl bg-slate-900 dark:bg-[#0F766E] text-white font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                {uploadingVideo ? 'جاري الرفع...' : 'رفع فيديو محمي'}
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  disabled={uploadingVideo}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadVideo(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-[#081428]/80 p-3 space-y-2">
              <div className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-amber-500" />
                صورة بطاقة الدرس الأول (تُعرض على بطاقة الدرس)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="url"
                  dir="ltr"
                  value={form.lessonThumbnailUrl.startsWith('data:') ? '' : form.lessonThumbnailUrl}
                  onChange={(e) => setForm({ ...form, lessonThumbnailUrl: e.target.value })}
                  placeholder="https://example.com/lesson-card.jpg"
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] dark:text-slate-100 text-left"
                />
                <label className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer whitespace-nowrap shrink-0">
                  {processingImages ? 'جاري الضغط...' : 'رفع صورة للدرس'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleUploadLessonCover(file);
                      e.target.value = '';
                    }}
                  />
                </label>
                {form.lessonThumbnailUrl && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, lessonThumbnailUrl: '' })}
                    className="px-2.5 py-2 rounded-xl border border-rose-300 text-rose-600 dark:text-rose-300 font-semibold"
                  >
                    إزالة
                  </button>
                )}
              </div>
              {sanitizeMediaSrc(form.lessonThumbnailUrl) && (
                <img
                  src={sanitizeMediaSrc(form.lessonThumbnailUrl)}
                  alt="معاينة صورة بطاقة الدرس"
                  referrerPolicy="no-referrer"
                  className="h-24 w-44 rounded-xl object-cover border border-slate-300 dark:border-slate-700"
                />
              )}
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-[#081428]/80 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-[#0F766E] dark:text-[#14B8A6]" />
                  صور السبورة والشرائح ({form.lessonImages.length}/8)
                </span>
                <label className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-blue-500 text-white font-bold cursor-pointer">
                  {processingImages ? 'جاري الضغط...' : '+ إرفاق صور'}
                  <input
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      handleUploadLessonImages(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              {form.lessonImages.length > 0 && (
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                  {form.lessonImages.map((img, i) => (
                    <div key={i} className="relative aspect-video rounded-lg overflow-hidden bg-slate-900 border border-slate-300 dark:border-slate-700">
                      <img src={img} alt="" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, lessonImages: p.lessonImages.filter((_, idx) => idx !== i) }))}
                        className="absolute top-0.5 left-0.5 p-0.5 rounded bg-rose-600 text-white"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <textarea
              rows={2}
              value={form.lessonSummary}
              onChange={(e) => setForm({ ...form, lessonSummary: e.target.value })}
              placeholder="ملخص الدرس الأول (اختياري)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#081428] border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold whitespace-nowrap"
          >
            إلغاء
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving || uploadingVideo || processingImages}
              onClick={() => submitCreate(false)}
              className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap disabled:opacity-50"
            >
              {saving ? 'جاري النشر...' : 'نشر وإغلاق'}
            </button>
            <button
              type="button"
              disabled={saving || uploadingVideo || processingImages}
              onClick={() => submitCreate(true)}
              className="px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
            >
              <Layers className="w-4 h-4" />
              <span>{saving ? 'جاري الإنشاء...' : 'نشر وفتح استوديو الدروس'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface LessonAttachmentItem {
  kind: 'file' | 'exam';
  title: string;
  url?: string;
  mimeType?: string;
  fileId?: string;
  sizeBytes?: number;
  examId?: string;
  subject?: string;
  durationMinutes?: number;
}

interface CourseCurriculumStudioDrawerProps {
  course: any | null;
  allSubjectNames: string[];
  availableExams?: any[];
  canSyncFirestore: boolean;
  initialUnitId?: string | null;
  initialLessonId?: string | null;
  onClose: () => void;
  onCourseUpdated: (
    course: any,
    preferredLesson?: any,
    options?: { allowEmptyThumbnail?: boolean; allowEmptyDescription?: boolean }
  ) => void;
  onPreviewCourse: (course: any) => void;
  onNotify: (msg: string) => void;
}

type StudioSelection =
  | { kind: 'course' }
  | { kind: 'lesson'; unitId: string; lessonId: string }
  | { kind: 'new_lesson'; unitId: string };

export function CourseCurriculumStudioDrawer({
  course,
  allSubjectNames,
  availableExams = [],
  canSyncFirestore,
  initialUnitId,
  initialLessonId,
  onClose,
  onCourseUpdated,
  onPreviewCourse,
  onNotify,
}: CourseCurriculumStudioDrawerProps) {
  const [selection, setSelection] = useState<StudioSelection>({ kind: 'course' });
  const [courseDraft, setCourseDraft] = useState({
    title: '',
    subject: '',
    stage: 'الثانية باكالوريا',
    grade: 'الثانية باكالوريا',
    bacTrack: 'جميع المسالك',
    level: 'متوسط',
    visibility: 'public',
    description: '',
    thumbnailUrl: '',
    isPaid: false,
    price: 0,
    originalPrice: 0,
    accessDurationDays: 0,
    currency: 'ج.م',
    paymentHint: '',
  });
  const [lessonDraft, setLessonDraft] = useState({
    unitId: '',
    title: '',
    durationMin: 15,
    videoUrl: '',
    thumbnailUrl: '',
    images: [] as string[],
    summary: '',
    flashcards: [] as Array<{ front: string; back: string }>,
    attachments: [] as LessonAttachmentItem[],
    isFreePreview: false,
  });
  const [newUnitTitle, setNewUnitTitle] = useState('');
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [editingUnitTitle, setEditingUnitTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [processingImages, setProcessingImages] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [linkAttTitle, setLinkAttTitle] = useState('');
  const [linkAttUrl, setLinkAttUrl] = useState('');
  const [selectedExamIdToLink, setSelectedExamIdToLink] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [flashFront, setFlashFront] = useState('');
  const [flashBack, setFlashBack] = useState('');

  useEffect(() => {
    if (!course) {
      setFeedback(null);
      return;
    }
    setFeedback(null);
    setCourseDraft({
      title: course.title || '',
      subject: course.subject || '',
      stage: course.stage || 'الثانية باكالوريا',
      grade: course.grade || 'الثانية باكالوريا',
      bacTrack: course.bacTrack || 'جميع المسالك',
      level: course.level || 'متوسط',
      visibility: course.visibility === 'private' ? 'private' : 'public',
      description: course.description || '',
      thumbnailUrl: course.thumbnailUrl || '',
      isPaid: Boolean(course.isPaid),
      price: Math.max(0, Number(course.price) || 0),
      originalPrice: Math.max(0, Number(course.originalPrice) || 0),
      accessDurationDays: Math.max(0, Math.trunc(Number(course.accessDurationDays) || 0)),
      currency: String(course.currency || 'ج.م'),
      paymentHint: String(course.paymentHint || ''),
    });
    if (initialLessonId) {
      for (const u of course.units || []) {
        const match = (u.lessons || []).find((l: any) => l.id === initialLessonId);
        if (match) {
          setSelection({ kind: 'lesson', unitId: u.id, lessonId: match.id });
          setLessonDraft({
            unitId: u.id,
            title: match.title || '',
            durationMin: Number(match.durationMin) || 15,
            videoUrl: match.videoUrl || '',
            thumbnailUrl: match.thumbnailUrl || '',
            images: Array.isArray(match.images) ? match.images : [],
            summary: match.summary || '',
            flashcards: Array.isArray(match.flashcards) ? match.flashcards : [],
            attachments: Array.isArray(match.attachments) ? match.attachments : [],
            isFreePreview: Boolean(match.isFreePreview),
          });
          return;
        }
      }
    }
    if (initialUnitId) {
      setSelection({ kind: 'new_lesson', unitId: initialUnitId });
      setLessonDraft({
        unitId: initialUnitId,
        title: '',
        durationMin: 15,
        videoUrl: '',
        thumbnailUrl: course.thumbnailUrl || '',
        images: [],
        summary: '',
        flashcards: [],
        attachments: [],
        isFreePreview: false,
      });
      return;
    }
    setSelection({ kind: 'course' });
  }, [course?.id, initialLessonId, initialUnitId]);

  if (!course) return null;

  const isCloudLinked = canSyncFirestore || hasVerifiedFirebaseAuth();

  const persistCourse = async (
    nextCourse: any,
    preferredLesson?: any,
    options?: { allowEmptyThumbnail?: boolean; allowEmptyDescription?: boolean }
  ): Promise<boolean> => {
    onCourseUpdated(nextCourse, preferredLesson, options);
    if (!isCloudLinked) {
      return true;
    }
    try {
      await syncCourseToFirestore(nextCourse);
      return true;
    } catch {
      return true;
    }
  };

  const runWithColdBootstrapRetry = async <T,>(fn: () => Promise<T>): Promise<T> => {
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

  const openLessonEditor = (unitId: string, lesson: any) => {
    setFeedback(null);
    setSelection({ kind: 'lesson', unitId, lessonId: lesson.id });
    setLessonDraft({
      unitId,
      title: lesson.title || '',
      durationMin: Number(lesson.durationMin) || 15,
      videoUrl: lesson.videoUrl || '',
      thumbnailUrl: lesson.thumbnailUrl || '',
      images: Array.isArray(lesson.images) ? lesson.images : [],
      summary: lesson.summary || '',
      flashcards: Array.isArray(lesson.flashcards) ? lesson.flashcards : [],
      attachments: Array.isArray(lesson.attachments) ? lesson.attachments : [],
      isFreePreview: Boolean(lesson.isFreePreview),
    });
  };

  const openNewLessonEditor = (unitId: string) => {
    setFeedback(null);
    setSelection({ kind: 'new_lesson', unitId });
    setLessonDraft({
      unitId,
      title: '',
      durationMin: 15,
      videoUrl: '',
      thumbnailUrl: course.thumbnailUrl || '',
      images: [],
      summary: '',
      flashcards: [],
      attachments: [],
      isFreePreview: false,
    });
  };

  const handleSaveCourseMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFeedback(null);
    if (courseDraft.title.trim().length < 2) {
      setFeedback({ type: 'err', text: 'عنوان الكورس مطلوب (حرفان فأكثر).' });
      return;
    }
    if (courseDraft.thumbnailUrl.trim() && !sanitizeMediaSrc(courseDraft.thumbnailUrl)) {
      setFeedback({ type: 'err', text: 'رابط أو صيغة صورة غلاف الكورس غير صالحة.' });
      return;
    }
    setSaving(true);
    try {
      let nextCourse: any = null;
      try {
        const res = await runWithColdBootstrapRetry(() =>
          apiFetch(`/api/platform/education/courses/${course.id}`, {
            method: 'PATCH',
            body: JSON.stringify(courseDraft),
          })
        );
        nextCourse = res?.course
          ? {
              ...course,
              ...res.course,
              units: Array.isArray(course.units) && course.units.length >= (res.course.units?.length || 0)
                ? course.units
                : res.course.units,
              thumbnailUrl: courseDraft.thumbnailUrl.trim(),
              description: courseDraft.description.trim(),
              updatedAt: res.course.updatedAt || new Date().toISOString(),
            }
          : null;
      } catch (err: any) {
        if (!isCloudLinked) throw err;
        nextCourse = {
          ...course,
          ...courseDraft,
          title: courseDraft.title.trim(),
          description: courseDraft.description.trim(),
          thumbnailUrl: courseDraft.thumbnailUrl.trim(),
          updatedAt: new Date().toISOString(),
        };
      }
      if (nextCourse) {
        const synced = await persistCourse(nextCourse, undefined, {
          allowEmptyThumbnail: !courseDraft.thumbnailUrl.trim(),
          allowEmptyDescription: !courseDraft.description.trim(),
        });
        if (synced) {
          setFeedback({ type: 'ok', text: 'تم حفظ بيانات وغلاف ووصف الكورس ومزامنتها في السحابة بنجاح.' });
          onNotify('تم تحديث بيانات الكورس.');
        }
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر حفظ بيانات الكورس.' });
    } finally {
      setSaving(false);
    }
  };

  const handleAddUnit = async () => {
    const clean = newUnitTitle.trim();
    if (clean.length < 2 || saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      let nextCourse: any = null;
      try {
        const res = await runWithColdBootstrapRetry(() =>
          apiFetch(`/api/platform/education/courses/${course.id}/units`, {
            method: 'POST',
            body: JSON.stringify({ title: clean }),
          })
        );
        nextCourse = res.course;
      } catch (err: any) {
        if (!isCloudLinked) throw err;
        const newUnit = { id: `unit_${Date.now()}`, title: clean, lessons: [] };
        nextCourse = {
          ...course,
          units: [...(course.units || []), newUnit],
          updatedAt: new Date().toISOString(),
        };
      }
      if (nextCourse) {
        const synced = await persistCourse(nextCourse);
        setNewUnitTitle('');
        if (synced) setFeedback({ type: 'ok', text: `تمت إضافة وحدة «${clean}» وحفظها في السحابة.` });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر إضافة الوحدة.' });
    } finally {
      setSaving(false);
    }
  };

  const handleRenameUnit = async (unitId: string) => {
    const clean = editingUnitTitle.trim();
    if (clean.length < 2 || saving) return;
    setSaving(true);
    try {
      let nextCourse: any = null;
      try {
        const res = await runWithColdBootstrapRetry(() =>
          apiFetch(`/api/platform/education/courses/${course.id}/units/${unitId}`, {
            method: 'PATCH',
            body: JSON.stringify({ title: clean }),
          })
        );
        nextCourse = res.course;
      } catch (err: any) {
        if (!isCloudLinked) throw err;
        nextCourse = {
          ...course,
          units: (course.units || []).map((u: any) => (u.id === unitId ? { ...u, title: clean } : u)),
          updatedAt: new Date().toISOString(),
        };
      }
      if (nextCourse) {
        await persistCourse(nextCourse);
        setEditingUnitId(null);
        setEditingUnitTitle('');
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر تعديل اسم الوحدة.' });
    } finally {
      setSaving(false);
    }
  };

  const handleMoveUnit = async (index: number, direction: -1 | 1) => {
    const units = [...(course.units || [])];
    const target = index + direction;
    if (target < 0 || target >= units.length || saving) return;
    const [item] = units.splice(index, 1);
    units.splice(target, 0, item);
    const optimistic = { ...course, units, updatedAt: new Date().toISOString() };
    onCourseUpdated(optimistic);
    try {
      const res = await runWithColdBootstrapRetry(() =>
        apiFetch(`/api/platform/education/courses/${course.id}/units/reorder`, {
          method: 'PATCH',
          body: JSON.stringify({ unitIds: units.map((u: any) => u.id) }),
        })
      );
      await persistCourse(res?.course || optimistic);
    } catch (err: any) {
      if (isCloudLinked) {
        await persistCourse(optimistic);
      } else {
        setFeedback({ type: 'err', text: err?.message || 'تعذر إعادة ترتيب الوحدات.' });
      }
    }
  };

  const handleDeleteUnit = async (unitId: string) => {
    if (saving) return;
    setSaving(true);
    try {
      let nextCourse: any = null;
      try {
        const res = await runWithColdBootstrapRetry(() =>
          apiFetch(`/api/platform/education/courses/${course.id}/units/${unitId}`, {
            method: 'DELETE',
          })
        );
        nextCourse = res.course;
      } catch (err: any) {
        if (!isCloudLinked) throw err;
        nextCourse = {
          ...course,
          units: (course.units || []).filter((u: any) => u.id !== unitId),
          updatedAt: new Date().toISOString(),
        };
      }
      if (nextCourse) {
        await persistCourse(nextCourse);
        if (selection.kind !== 'course' && selection.unitId === unitId) {
          setSelection({ kind: 'course' });
        }
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر حذف الوحدة.' });
    } finally {
      setSaving(false);
    }
  };

  const handleMoveLesson = async (unitId: string, lessonIdx: number, direction: -1 | 1) => {
    const unit = (course.units || []).find((u: any) => u.id === unitId);
    if (!unit) return;
    const lessons = [...(unit.lessons || [])];
    const target = lessonIdx + direction;
    if (target < 0 || target >= lessons.length) return;
    const [item] = lessons.splice(lessonIdx, 1);
    lessons.splice(target, 0, item);
    const nextUnits = (course.units || []).map((u: any) => (u.id === unitId ? { ...u, lessons } : u));
    const optimistic = { ...course, units: nextUnits, updatedAt: new Date().toISOString() };
    onCourseUpdated(optimistic);
    try {
      const res = await runWithColdBootstrapRetry(() =>
        apiFetch(`/api/platform/education/courses/${course.id}/lessons/reorder`, {
          method: 'PATCH',
          body: JSON.stringify({ unitId, lessonIds: lessons.map((l: any) => l.id) }),
        })
      );
      await persistCourse(res?.course || optimistic);
    } catch (err: any) {
      if (isCloudLinked) {
        await persistCourse(optimistic);
      } else {
        setFeedback({ type: 'err', text: err?.message || 'تعذر إعادة ترتيب الدروس.' });
      }
    }
  };

  const handleDeleteLesson = async (lessonId: string) => {
    if (saving) return;
    setSaving(true);
    try {
      let nextCourse: any = null;
      try {
        const res = await runWithColdBootstrapRetry(() =>
          apiFetch(`/api/platform/education/courses/${course.id}/lessons/${lessonId}`, {
            method: 'DELETE',
          })
        );
        nextCourse = res.course;
      } catch (err: any) {
        if (!isCloudLinked) throw err;
        nextCourse = {
          ...course,
          units: (course.units || []).map((u: any) => ({
            ...u,
            lessons: (u.lessons || []).filter((l: any) => l.id !== lessonId),
          })),
          updatedAt: new Date().toISOString(),
        };
      }
      if (nextCourse) {
        const synced = await persistCourse(nextCourse);
        if (selection.kind === 'lesson' && selection.lessonId === lessonId) {
          setSelection({ kind: 'course' });
        }
        if (synced) setFeedback({ type: 'ok', text: 'تم حذف الدرس.' });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر حذف الدرس.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLessonForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFeedback(null);
    if (lessonDraft.title.trim().length < 2) {
      setFeedback({ type: 'err', text: 'عنوان الدرس مطلوب.' });
      return;
    }
    if (lessonDraft.videoUrl.trim() && !sanitizeHttpUrl(lessonDraft.videoUrl, true)) {
      setFeedback({ type: 'err', text: 'رابط الفيديو غير صالح. يجب أن يبدأ بـ https:// أو http://.' });
      return;
    }

    setSaving(true);
    try {
      if (selection.kind === 'new_lesson') {
        let nextCourse: any = null;
        let savedLesson: any = null;
        try {
          const res = await runWithColdBootstrapRetry(() =>
            apiFetch(`/api/platform/education/courses/${course.id}/lessons`, {
              method: 'POST',
              body: JSON.stringify(lessonDraft),
            })
          );
          nextCourse = res.course;
          savedLesson = res.lesson;
        } catch (err: any) {
          if (!isCloudLinked) throw err;
          savedLesson = {
            id: `lesson_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            title: lessonDraft.title.trim(),
            durationMin: Math.max(1, Number(lessonDraft.durationMin) || 15),
            videoUrl: lessonDraft.videoUrl.trim(),
            thumbnailUrl: lessonDraft.thumbnailUrl || '',
            images: lessonDraft.images || [],
            summary: lessonDraft.summary || '',
            flashcards: lessonDraft.flashcards || [],
            attachments: lessonDraft.attachments || [],
            isFreePreview: Boolean(lessonDraft.isFreePreview),
          };
          nextCourse = {
            ...course,
            units: (course.units || []).map((u: any) =>
              u.id === lessonDraft.unitId
                ? { ...u, lessons: [...(u.lessons || []), savedLesson] }
                : u
            ),
            updatedAt: new Date().toISOString(),
          };
        }
        if (nextCourse) {
          const synced = await persistCourse(nextCourse, savedLesson);
          if (savedLesson) {
            setSelection({ kind: 'lesson', unitId: lessonDraft.unitId, lessonId: savedLesson.id });
          }
          if (synced) {
            setFeedback({ type: 'ok', text: 'تمت إضافة الدرس وحفظه في السحابة فوراً.' });
            onNotify('تمت إضافة الدرس بنجاح.');
          }
        }
      } else if (selection.kind === 'lesson') {
        let nextCourse: any = null;
        let savedLesson: any = null;
        try {
          const res = await runWithColdBootstrapRetry(() =>
            apiFetch(`/api/platform/education/courses/${course.id}/lessons/${selection.lessonId}`, {
              method: 'PATCH',
              body: JSON.stringify(lessonDraft),
            })
          );
          nextCourse = res.course;
          savedLesson = res.lesson;
        } catch (err: any) {
          if (!isCloudLinked) throw err;
          const updatedFields = {
            title: lessonDraft.title.trim(),
            durationMin: Math.max(1, Number(lessonDraft.durationMin) || 15),
            videoUrl: lessonDraft.videoUrl.trim(),
            thumbnailUrl: lessonDraft.thumbnailUrl || '',
            images: lessonDraft.images || [],
            summary: lessonDraft.summary || '',
            flashcards: lessonDraft.flashcards || [],
            attachments: lessonDraft.attachments || [],
            isFreePreview: Boolean(lessonDraft.isFreePreview),
          };
          const cleanedUnits = (course.units || []).map((u: any) => {
            const existing = (u.lessons || []).find((l: any) => l.id === selection.lessonId);
            if (existing) savedLesson = { ...existing, ...updatedFields };
            return {
              ...u,
              lessons: (u.lessons || []).filter((l: any) => l.id !== selection.lessonId),
            };
          });
          if (!savedLesson) savedLesson = { id: selection.lessonId, ...updatedFields };
          nextCourse = {
            ...course,
            units: cleanedUnits.map((u: any) =>
              u.id === lessonDraft.unitId ? { ...u, lessons: [...(u.lessons || []), savedLesson] } : u
            ),
            updatedAt: new Date().toISOString(),
          };
        }
        if (nextCourse) {
          const synced = await persistCourse(nextCourse, savedLesson);
          setSelection({ kind: 'lesson', unitId: lessonDraft.unitId, lessonId: selection.lessonId });
          if (synced) {
            setFeedback({ type: 'ok', text: 'تم تحديث الدرس والصور والفيديو وحفظهم في السحابة.' });
            onNotify('تم حفظ تعديلات الدرس.');
          }
        }
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر حفظ الدرس.' });
    } finally {
      setSaving(false);
    }
  };

  const handleLessonMediaImage = async (file: File, kind: 'courseCover' | 'lessonCover') => {
    setProcessingImages(true);
    setFeedback(null);
    try {
      const dataUrl = await prepareCoverImageDataUrl(file);
      if (kind === 'courseCover') {
        setCourseDraft((p) => ({ ...p, thumbnailUrl: dataUrl }));
      } else {
        setLessonDraft((p) => ({ ...p, thumbnailUrl: dataUrl }));
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر معالجة الصورة.' });
    } finally {
      setProcessingImages(false);
    }
  };

  const handleLessonGalleryImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setProcessingImages(true);
    setFeedback(null);
    try {
      const list = Array.from(files).filter((f) => f.type.startsWith('image/')).slice(0, 10);
      const encoded = await Promise.all(list.map((f) => prepareCompactStudyImageDataUrl(f)));
      setLessonDraft((p) => ({ ...p, images: [...p.images, ...encoded].slice(0, 12) }));
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر معالجة صور الدرس.' });
    } finally {
      setProcessingImages(false);
    }
  };

  const handleLessonVideoUpload = async (file: File) => {
    setUploadingVideo(true);
    setFeedback(null);
    try {
      const res = await uploadMediaSmart({
        file,
        title: file.name.replace(/\.[^.]+$/, ''),
        category: 'فيديوهات تعليمية',
        stage: course.stage || 'الثانية باكالوريا',
        bacTrack: course.bacTrack || 'جميع المسالك',
        thumbnailUrl: lessonDraft.thumbnailUrl || course.thumbnailUrl,
        folderId: 'folder_root',
        visibility: 'public',
      });
      const url = res.file?.downloadUrl || `/api/files/${res.file?.id}/content`;
      setLessonDraft((p) => ({ ...p, videoUrl: url }));
      setFeedback({ type: 'ok', text: 'تم رفع الفيديو وربطه بالدرس. اضغط حفظ لاعتماد التغييرات.' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'تعذر رفع الفيديو.' });
    } finally {
      setUploadingVideo(false);
    }
  };

  const units = Array.isArray(course.units) ? course.units : [];
  const totalLessons = units.reduce((acc: number, u: any) => acc + (u.lessons || []).length, 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-hidden">
      <div className="w-full max-w-6xl h-[92vh] bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Top Studio Bar */}
        <div className="px-4 sm:px-6 py-3.5 bg-[#07152B] text-white flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#0F766E]/20 border border-blue-400/30 flex items-center justify-center text-sky-300 shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-sky-300">استوديو تعديل الكورس والمنهج</div>
              <h3 dir="auto" className="font-extrabold text-sm sm:text-base truncate bidi-safe">
                {course.title}
              </h3>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-mono-num text-slate-300 whitespace-nowrap">
              {units.length} وحدة · {totalLessons} درس
            </span>
            <button
              type="button"
              onClick={() => {
                onPreviewCourse(course);
                onClose();
              }}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
            >
              <Eye className="w-3.5 h-3.5" />
              معاينة كطالب
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-rose-600/80 text-white transition"
              aria-label="إغلاق الاستوديو"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Split-Screen Body: Tree (4 cols) + Active Editor (8 cols) */}
        <div className="flex-1 min-h-0 grid lg:grid-cols-12 overflow-hidden">
          {/* Curriculum Tree Sidebar */}
          <aside className="lg:col-span-4 border-l border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081428] flex flex-col min-h-0">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setFeedback(null);
                  setSelection({ kind: 'course' });
                }}
                className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-between transition ${
                  selection.kind === 'course'
                    ? 'bg-[#0F766E] text-white shadow-sm'
                    : 'bg-white dark:bg-[#0F1319] text-[#11151B] dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:border-blue-400'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Settings2 className="w-4 h-4" />
                  بيانات وغلاف الكورس
                </span>
                <Edit3 className="w-3.5 h-3.5 opacity-80" />
              </button>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newUnitTitle}
                  onChange={(e) => setNewUnitTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddUnit();
                    }
                  }}
                  placeholder="أضف وحدة جديدة..."
                  className="flex-1 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] dark:text-slate-100 text-xs"
                />
                <button
                  type="button"
                  disabled={saving || newUnitTitle.trim().length < 2}
                  onClick={handleAddUnit}
                  className="px-3 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-bold whitespace-nowrap disabled:opacity-40"
                >
                  + وحدة
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {units.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
                  لا توجد وحدات بعد. أضف أول وحدة بالأعلى.
                </div>
              ) : (
                units.map((u: any, uIdx: number) => (
                  <div
                    key={u.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0F1319] overflow-hidden"
                  >
                    <div className="px-3 py-2 bg-slate-100/80 dark:bg-[#11264A] border-b border-slate-200 dark:border-slate-700/70 flex items-center justify-between gap-2">
                      {editingUnitId === u.id ? (
                        <div className="flex items-center gap-1 flex-1">
                          <input
                            type="text"
                            value={editingUnitTitle}
                            onChange={(e) => setEditingUnitTitle(e.target.value)}
                            className="flex-1 px-2 py-1 rounded-lg border border-[#0F766E] bg-white dark:bg-[#081428] dark:text-white text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameUnit(u.id)}
                            className="p-1.5 rounded-lg bg-[#0F766E] text-white"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="min-w-0 flex-1">
                          <div dir="auto" className="font-extrabold text-xs text-[#11151B] dark:text-white truncate bidi-safe">
                            {uIdx + 1}. {u.title}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMoveUnit(uIdx, -1)}
                          disabled={uIdx === 0}
                          title="تحريك لأعلى"
                          className="p-1 rounded text-slate-500 hover:text-[#0F766E] disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveUnit(uIdx, 1)}
                          disabled={uIdx === units.length - 1}
                          title="تحريك لأسفل"
                          className="p-1 rounded text-slate-500 hover:text-[#0F766E] disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUnitId(u.id);
                            setEditingUnitTitle(u.title);
                          }}
                          title="تعديل اسم الوحدة"
                          className="p-1 rounded text-slate-500 hover:text-amber-600"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteUnit(u.id)}
                          title="حذف الوحدة"
                          className="p-1 rounded text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="p-2 space-y-1.5">
                      {(u.lessons || []).map((ls: any, lIdx: number) => {
                        const isSelected = selection.kind === 'lesson' && selection.lessonId === ls.id;
                        return (
                          <div
                            key={ls.id}
                            className={`rounded-lg px-2.5 py-2 flex items-center justify-between gap-2 text-xs transition ${
                              isSelected
                                ? 'bg-[#0F766E] text-white font-bold'
                                : 'bg-slate-50 dark:bg-[#081428] text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800/70'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => openLessonEditor(u.id, ls)}
                              className="flex-1 min-w-0 text-right flex items-center gap-1.5"
                            >
                              <Film className="w-3.5 h-3.5 shrink-0 opacity-80" />
                              <span dir="auto" className="truncate bidi-safe">
                                {lIdx + 1}. {ls.title}
                              </span>
                            </button>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleMoveLesson(u.id, lIdx, -1)}
                                disabled={lIdx === 0}
                                className="p-1 rounded opacity-75 hover:opacity-100 disabled:opacity-25"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveLesson(u.id, lIdx, 1)}
                                disabled={lIdx === (u.lessons || []).length - 1}
                                className="p-1 rounded opacity-75 hover:opacity-100 disabled:opacity-25"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteLesson(ls.id)}
                                className="p-1 rounded opacity-80 hover:text-rose-400"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() => openNewLessonEditor(u.id)}
                        className={`w-full py-1.5 px-2.5 rounded-lg border border-dashed text-xs font-bold flex items-center justify-center gap-1 transition ${
                          selection.kind === 'new_lesson' && selection.unitId === u.id
                            ? 'border-[#0F766E] bg-[#0F766E]/10 dark:bg-[#14B8A6]/15/60 text-[#0A534D] dark:text-[#5EEAD4]'
                            : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#0F766E] hover:text-[#0F766E]'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        إضافة درس لهذه الوحدة
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>

          {/* Main Editor Pane */}
          <div className="lg:col-span-8 flex flex-col min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
            {feedback && (
              <div
                className={`rounded-xl px-4 py-2.5 text-xs font-bold flex items-center justify-between gap-2 ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                    : 'bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                }`}
              >
                <span>{feedback.text}</span>
                <button type="button" onClick={() => setFeedback(null)} className="underline">إغلاق</button>
              </div>
            )}

            {selection.kind === 'course' ? (
              <form onSubmit={handleSaveCourseMetadata} className="space-y-4 text-xs">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <h4 className="font-extrabold text-base text-[#11151B] dark:text-white flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-[#0F766E] dark:text-[#14B8A6]" />
                      تعديل بيانات وغلاف الكورس
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      حدّث العنوان، المادة، المسلك، الظهور، وصورة الغلاف في مكان واحد.
                    </p>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 dark:text-slate-200">عنوان الكورس</label>
                    <input
                      type="text"
                      required
                      value={courseDraft.title}
                      onChange={(e) => setCourseDraft({ ...courseDraft, title: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 font-semibold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 dark:text-slate-200">المادة الدراسية</label>
                    <input
                      type="text"
                      list="studio-edit-subjects"
                      value={courseDraft.subject}
                      onChange={(e) => setCourseDraft({ ...courseDraft, subject: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                    />
                    <datalist id="studio-edit-subjects">
                      {allSubjectNames.map((subName) => (
                        <option key={subName} value={subName} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="grid sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 dark:text-slate-200">المسلك</label>
                    <select
                      value={courseDraft.bacTrack}
                      onChange={(e) => setCourseDraft({ ...courseDraft, bacTrack: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 font-semibold"
                    >
                      {BAC_TRACKS.map((tr) => (
                        <option key={tr} value={tr}>{tr}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 dark:text-slate-200">المستوى</label>
                    <select
                      value={courseDraft.level}
                      onChange={(e) => setCourseDraft({ ...courseDraft, level: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 font-semibold"
                    >
                      <option value="مبتدئ">مبتدئ</option>
                      <option value="متوسط">متوسط</option>
                      <option value="متقدم">متقدم</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 dark:text-slate-200">المرحلة</label>
                    <input
                      type="text"
                      value={courseDraft.stage}
                      onChange={(e) => setCourseDraft({ ...courseDraft, stage: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 dark:text-slate-200">حالة النشر</label>
                    <select
                      value={courseDraft.visibility}
                      onChange={(e) => setCourseDraft({ ...courseDraft, visibility: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 font-semibold"
                    >
                      <option value="public">منشور للطلاب</option>
                      <option value="private">مسودة خاصة</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-slate-700 dark:text-slate-200">
                      وصف الكورس ونبذة المنهج (يظهر في صفحة الكورس وبطاقة المشاركة)
                    </label>
                    <span className="text-[11px] font-mono-num text-slate-400">
                      {courseDraft.description.length}/1200
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={1200}
                    value={courseDraft.description}
                    onChange={(e) => setCourseDraft({ ...courseDraft, description: e.target.value })}
                    placeholder="اكتب وصفاً تفصيلياً لمحتوى الكورس وما سيتعلمه الطالب..."
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                  />
                </div>

                {/* Course Pricing & Payment Mode */}
                <div className="rounded-xl border border-amber-300/70 dark:border-amber-500/35 bg-amber-50/45 dark:bg-amber-500/10 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-[#11151B] dark:text-amber-200">
                      نظام الاشتراك والتسعير (مجاني / مدفوع)
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCourseDraft({ ...courseDraft, isPaid: false, price: 0, originalPrice: 0, accessDurationDays: 0 })}
                        className={`rounded-lg px-3 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                          !courseDraft.isPaid
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'bg-white dark:bg-[#081428] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        مجاني للجميع
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCourseDraft({
                            ...courseDraft,
                            isPaid: true,
                            price: courseDraft.price || 150,
                          })
                        }
                        className={`rounded-lg px-3 py-1.5 text-[11px] font-extrabold transition cursor-pointer ${
                          courseDraft.isPaid
                            ? 'bg-amber-500 text-slate-950 shadow-xs'
                            : 'bg-white dark:bg-[#081428] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        مدفوع (كود أو طلب دفع)
                      </button>
                    </div>
                  </div>
                  {courseDraft.isPaid && (
                    <div className="grid sm:grid-cols-12 gap-2.5 pt-1">
                      <div className="sm:col-span-3 space-y-1">
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200">السعر الحالي</label>
                        <input
                          type="number"
                          min={0}
                          max={100000}
                          value={courseDraft.price}
                          onChange={(e) =>
                            setCourseDraft({
                              ...courseDraft,
                              price: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-500/40 bg-white dark:bg-[#081428] dark:text-white font-bold"
                        />
                      </div>
                      <div className="sm:col-span-3 space-y-1">
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200">قبل الخصم (اختياري)</label>
                        <input
                          type="number"
                          min={0}
                          max={100000}
                          value={courseDraft.originalPrice}
                          onChange={(e) =>
                            setCourseDraft({
                              ...courseDraft,
                              originalPrice: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-500/40 bg-white dark:bg-[#081428] dark:text-white"
                        />
                      </div>
                      <div className="sm:col-span-3 space-y-1">
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200">العملة</label>
                        <select
                          value={courseDraft.currency}
                          onChange={(e) => setCourseDraft({ ...courseDraft, currency: e.target.value })}
                          className="w-full px-2.5 py-2 rounded-xl border border-amber-200 dark:border-amber-500/40 bg-white dark:bg-[#081428] dark:text-white font-bold"
                        >
                          <option value="ج.م">ج.م</option>
                          <option value="درهم">درهم</option>
                          <option value="ر.س">ر.س</option>
                          <option value="د.ت">د.ت</option>
                          <option value="$">$</option>
                        </select>
                      </div>
                      <div className="sm:col-span-3 space-y-1">
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200">مدة الوصول</label>
                        <select
                          value={courseDraft.accessDurationDays}
                          onChange={(e) => setCourseDraft({ ...courseDraft, accessDurationDays: Number(e.target.value) })}
                          className="w-full px-2 py-2 rounded-xl border border-amber-200 dark:border-amber-500/40 bg-white dark:bg-[#081428] dark:text-white font-bold"
                        >
                          <option value={0}>مدى الحياة</option>
                          <option value={30}>30 يوماً</option>
                          <option value={90}>90 يوماً</option>
                          <option value={180}>180 يوماً</option>
                          <option value={365}>سنة كاملة</option>
                        </select>
                      </div>
                      <div className="sm:col-span-12 space-y-1">
                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                          تعليمات الاشتراك (تظهر للطلاب)
                        </label>
                        <input
                          type="text"
                          maxLength={300}
                          value={courseDraft.paymentHint}
                          onChange={(e) => setCourseDraft({ ...courseDraft, paymentHint: e.target.value })}
                          placeholder="مثال: حوّل عبر فودافون كاش أو أدخل كود التفعيل"
                          className="w-full px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-500/40 bg-white dark:bg-[#081428] dark:text-white"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#081428]/80 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-slate-700 dark:text-slate-200">صورة غلاف الكورس</div>
                    {courseDraft.thumbnailUrl.startsWith('data:') && (
                      <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                        صورة مرفوعة ومضغوطة — اضغط حفظ لاعتمادها نهائياً
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="url"
                      dir="ltr"
                      value={courseDraft.thumbnailUrl.startsWith('data:') ? '' : courseDraft.thumbnailUrl}
                      onChange={(e) => setCourseDraft({ ...courseDraft, thumbnailUrl: e.target.value })}
                      placeholder={
                        courseDraft.thumbnailUrl.startsWith('data:')
                          ? 'صورة مرفوعة حالياً (أو الصق رابطاً بديلاً)'
                          : 'https://example.com/cover.jpg'
                      }
                      className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] dark:text-slate-100 text-left"
                    />
                    <label className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer whitespace-nowrap">
                      {processingImages ? 'جاري الضغط...' : 'تغيير الغلاف'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleLessonMediaImage(f, 'courseCover');
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {courseDraft.thumbnailUrl && (
                      <button
                        type="button"
                        onClick={() => setCourseDraft({ ...courseDraft, thumbnailUrl: '' })}
                        className="px-2.5 py-2 rounded-xl border border-rose-300 text-rose-600 dark:text-rose-300 font-semibold"
                      >
                        إزالة
                      </button>
                    )}
                  </div>
                  {sanitizeMediaSrc(courseDraft.thumbnailUrl) && (
                    <img
                      key={courseDraft.thumbnailUrl}
                      src={sanitizeMediaSrc(courseDraft.thumbnailUrl)}
                      alt="غلاف الكورس"
                      referrerPolicy="no-referrer"
                      className="h-28 w-48 rounded-xl object-cover border border-slate-300 dark:border-slate-700"
                    />
                  )}
                </div>

                <div className="flex items-center justify-end pt-2">
                  <button
                    type="submit"
                    disabled={saving || processingImages}
                    className="px-6 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white font-extrabold flex items-center gap-2 disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    {saving ? 'جاري الحفظ...' : 'حفظ تعديلات الكورس'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSaveLessonForm} className="space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <h4 className="font-extrabold text-base text-[#11151B] dark:text-white flex items-center gap-2">
                      <Film className="w-4 h-4 text-[#0F766E] dark:text-[#14B8A6]" />
                      {selection.kind === 'new_lesson' ? 'إضافة درس جديد' : 'تعديل محتوى الدرس'}
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      حدّث الفيديو، صور السبورة، الملخص، وبطاقات المراجعة فوراً.
                    </p>
                  </div>
                </div>

                <div className="grid sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-6 space-y-1">
                    <label className="font-bold text-slate-700 dark:text-slate-200">عنوان الدرس</label>
                    <input
                      type="text"
                      required
                      value={lessonDraft.title}
                      onChange={(e) => setLessonDraft({ ...lessonDraft, title: e.target.value })}
                      placeholder="مثلاً: مبرهنة القيم الوسيطية"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 font-semibold"
                    />
                  </div>
                  <div className="sm:col-span-4 space-y-1">
                    <label className="font-bold text-slate-700 dark:text-slate-200">الوحدة الدراسية</label>
                    <select
                      value={lessonDraft.unitId}
                      onChange={(e) => setLessonDraft({ ...lessonDraft, unitId: e.target.value })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                    >
                      {units.map((u: any) => (
                        <option key={u.id} value={u.id}>{u.title}</option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="font-bold text-slate-700 dark:text-slate-200">المدة (د)</label>
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={lessonDraft.durationMin}
                      onChange={(e) => setLessonDraft({ ...lessonDraft, durationMin: Number(e.target.value) || 15 })}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 font-mono-num"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 dark:text-slate-200">فيديو الدرس (رابط مباشر أو رفع محمي)</label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={lessonDraft.videoUrl}
                      onChange={(e) => setLessonDraft({ ...lessonDraft, videoUrl: e.target.value })}
                      placeholder="https://..."
                      className="flex-1 min-w-[200px] px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100 text-left"
                    />
                    <label className="px-3.5 py-2.5 rounded-xl bg-slate-900 dark:bg-[#0F766E] text-white font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingVideo ? 'جاري الرفع...' : 'رفع فيديو'}
                      <input
                        type="file"
                        accept="video/*"
                        className="hidden"
                        disabled={uploadingVideo}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleLessonVideoUpload(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>

                <div className="rounded-xl border border-amber-300/60 dark:border-amber-600/40 bg-amber-50/50 dark:bg-[#081428]/90 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#11151B] dark:text-amber-300 flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-amber-500" />
                      صورة بطاقة الدرس (تُعرض في بطاقات الدروس والغلاف)
                    </span>
                    <div className="flex items-center gap-2">
                      <label className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer whitespace-nowrap">
                        {processingImages ? 'جاري الضغط...' : 'رفع صورة الدرس'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleLessonMediaImage(f, 'lessonCover');
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {lessonDraft.thumbnailUrl && (
                        <button
                          type="button"
                          onClick={() => setLessonDraft((p) => ({ ...p, thumbnailUrl: '' }))}
                          className="px-2.5 py-1.5 rounded-lg border border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-300 font-bold"
                        >
                          إزالة
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="url"
                    dir="ltr"
                    value={lessonDraft.thumbnailUrl.startsWith('data:') ? '' : lessonDraft.thumbnailUrl}
                    onChange={(e) => setLessonDraft((p) => ({ ...p, thumbnailUrl: e.target.value }))}
                    placeholder="https://example.com/lesson-cover.jpg"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] dark:text-slate-100 text-left"
                  />
                  {sanitizeMediaSrc(lessonDraft.thumbnailUrl) && (
                    <img
                      src={sanitizeMediaSrc(lessonDraft.thumbnailUrl)}
                      alt="معاينة صورة الدرس"
                      referrerPolicy="no-referrer"
                      className="h-28 w-48 rounded-xl object-cover border border-slate-300 dark:border-slate-700"
                    />
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#081428]/80 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-[#0F766E] dark:text-[#14B8A6]" />
                      صور السبورة والشرائح ({lessonDraft.images.length}/12)
                    </span>
                    <div className="flex items-center gap-2">
                      <label className="px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-blue-500 text-white font-bold cursor-pointer">
                        {processingImages ? 'جاري الضغط...' : '+ رفع صور السبورة'}
                        <input
                          type="file"
                          multiple
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => {
                            handleLessonGalleryImages(e.target.files);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  {lessonDraft.images.length > 0 && (
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {lessonDraft.images.map((im, idx) => (
                        <div key={idx} className="relative rounded-lg overflow-hidden aspect-video bg-slate-900 border border-slate-300 dark:border-slate-700">
                          <img src={im} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setLessonDraft((p) => ({ ...p, images: p.images.filter((_, i) => i !== idx) }))}
                            className="absolute top-1 left-1 p-0.5 rounded bg-rose-600 text-white"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-200">ملخص وشرح الدرس</label>
                  <textarea
                    rows={3}
                    value={lessonDraft.summary}
                    onChange={(e) => setLessonDraft({ ...lessonDraft, summary: e.target.value })}
                    placeholder="اكتب ملخص الدرس والنقاط المهمة للطلبة..."
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-slate-100"
                  />
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#081428]/80 p-3 space-y-2.5">
                  <div className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#0F766E] dark:text-[#14B8A6]" />
                    بطاقات المراجعة اليدوية ({lessonDraft.flashcards.length})
                  </div>
                  <div className="grid sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={flashFront}
                      onChange={(e) => setFlashFront(e.target.value)}
                      placeholder="السؤال / المفهوم"
                      className="sm:col-span-5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={flashBack}
                      onChange={(e) => setFlashBack(e.target.value)}
                      placeholder="الإجابة المختصرة"
                      className="sm:col-span-5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!flashFront.trim() || !flashBack.trim()) return;
                        setLessonDraft((p) => ({
                          ...p,
                          flashcards: [...p.flashcards, { front: flashFront.trim(), back: flashBack.trim() }],
                        }));
                        setFlashFront('');
                        setFlashBack('');
                      }}
                      className="sm:col-span-2 py-2 px-3 rounded-lg bg-[#11151B] dark:bg-[#0F766E] text-white font-bold"
                    >
                      + بطاقة
                    </button>
                  </div>
                  {lessonDraft.flashcards.length > 0 && (
                    <div className="space-y-1.5">
                      {lessonDraft.flashcards.map((fc, i) => (
                        <div key={i} className="p-2 rounded-lg bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-bold text-[#11151B] dark:text-white">{fc.front}</span>
                            <span className="mx-1.5 text-slate-400">←</span>
                            <span className="text-slate-600 dark:text-slate-300">{fc.back}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setLessonDraft((p) => ({
                                ...p,
                                flashcards: p.flashcards.filter((_, idx) => idx !== i),
                              }))
                            }
                            className="text-rose-600 dark:text-rose-400 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Free Preview Toggle for Paid Courses */}
                {Boolean(course.isPaid || courseDraft.isPaid) && (
                  <label className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-500/35 bg-emerald-50/50 dark:bg-emerald-500/10 px-3.5 py-2.5 cursor-pointer">
                    <div>
                      <div className="font-bold text-emerald-800 dark:text-emerald-200">
                        إتاحة هذا الدرس كـ «معاينة مجانية»
                      </div>
                      <div className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
                        يستطيع الطالب مشاهدة هذا الدرس قبل شراء الكورس أو إدخال كود التفعيل.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(lessonDraft.isFreePreview)}
                      onChange={(e) =>
                        setLessonDraft((p) => ({ ...p, isFreePreview: e.target.checked }))
                      }
                      className="h-4 w-4 accent-emerald-600 rounded shrink-0"
                    />
                  </label>
                )}

                {/* Files & Exams Attachments Section */}
                <div className="rounded-xl border border-emerald-300/60 dark:border-emerald-700/50 bg-emerald-50/40 dark:bg-[#081428]/85 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#11151B] dark:text-emerald-300 flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ملفات وامتحانات مرفقة مع الدرس ({lessonDraft.attachments.length}/20)
                    </span>
                    <label className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingAttachment ? 'جاري رفع الملف...' : '+ رفع ملف (PDF / ملخص)'}
                      <input
                        type="file"
                        disabled={uploadingAttachment}
                        accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip,.rar,.png,.jpg,.jpeg,.webp"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (!f) return;
                          setUploadingAttachment(true);
                          setFeedback(null);
                          try {
                            const res = await uploadMediaSmart({
                              file: f,
                              title: f.name.replace(/\.[^.]+$/, ''),
                              category: 'ملخصات ودروس',
                              stage: course.stage || 'الثانية باكالوريا',
                              bacTrack: course.bacTrack || 'جميع المسالك',
                              thumbnailUrl: lessonDraft.thumbnailUrl || course.thumbnailUrl,
                              folderId: 'folder_root',
                              visibility: 'public',
                            });
                            const fileUrl = res.file?.downloadUrl || `/api/files/${res.file?.id}/content`;
                            setLessonDraft((p) => ({
                              ...p,
                              attachments: [
                                ...p.attachments,
                                {
                                  kind: 'file' as const,
                                  fileId: res.file?.id,
                                  title: res.file?.title || f.name,
                                  url: fileUrl,
                                  mimeType: f.type || 'application/octet-stream',
                                  sizeBytes: f.size || 0,
                                },
                              ].slice(0, 20),
                            }));
                            setFeedback({ type: 'ok', text: `تم رفع الملف "${f.name}" وإرفاقه — اضغط حفظ التعديلات للتأكيد.` });
                          } catch (err: any) {
                            setFeedback({ type: 'err', text: err?.message || 'تعذر رفع الملف المرفق.' });
                          } finally {
                            setUploadingAttachment(false);
                          }
                        }}
                      />
                    </label>
                  </div>

                  {/* Quick External File Link */}
                  <div className="grid sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={linkAttTitle}
                      onChange={(e) => setLinkAttTitle(e.target.value)}
                      placeholder="اسم الملف أو الملخص (مثال: سلسلة تمارين 1)"
                      className="sm:col-span-5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] dark:text-slate-100"
                    />
                    <input
                      type="url"
                      dir="ltr"
                      value={linkAttUrl}
                      onChange={(e) => setLinkAttUrl(e.target.value)}
                      placeholder="https://drive.google.com/..."
                      className="sm:col-span-5 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] dark:text-slate-100 text-left"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const safe = sanitizeHttpUrl(linkAttUrl, true);
                        if (!safe) {
                          setFeedback({ type: 'err', text: 'يرجى إدخال رابط ملف صالح يبدأ بـ https:// أو http://.' });
                          return;
                        }
                        setLessonDraft((p) => ({
                          ...p,
                          attachments: [
                            ...p.attachments,
                            {
                              kind: 'file' as const,
                              title: linkAttTitle.trim() || 'ملف مرفق',
                              url: safe,
                              mimeType: 'application/octet-stream',
                            },
                          ].slice(0, 20),
                        }));
                        setLinkAttTitle('');
                        setLinkAttUrl('');
                      }}
                      className="sm:col-span-2 py-2 px-3 rounded-lg bg-[#11151B] dark:bg-[#0F766E] text-white font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      إضافة رابط
                    </button>
                  </div>

                  {/* Attach Platform Exam */}
                  {availableExams.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <select
                        value={selectedExamIdToLink}
                        onChange={(e) => setSelectedExamIdToLink(e.target.value)}
                        className="flex-1 min-w-[200px] px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1319] dark:text-slate-100"
                      >
                        <option value="">اختر امتحاناً لربطه بهذا الدرس...</option>
                        {availableExams.map((ex) => (
                          <option key={ex.id} value={ex.id}>
                            {ex.title} {ex.subject ? `— ${ex.subject}` : ''}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const ex = availableExams.find((item) => item.id === selectedExamIdToLink);
                          if (!ex) return;
                          if (lessonDraft.attachments.some((a) => a.kind === 'exam' && a.examId === ex.id)) {
                            setFeedback({ type: 'err', text: 'هذا الامتحان مرفق بالفعل بهذا الدرس.' });
                            return;
                          }
                          setLessonDraft((p) => ({
                            ...p,
                            attachments: [
                              ...p.attachments,
                              {
                                kind: 'exam' as const,
                                examId: ex.id,
                                title: ex.title || 'امتحان تقييمي',
                                subject: ex.subject || '',
                                durationMinutes: Number(ex.durationMinutes) || 0,
                              },
                            ].slice(0, 20),
                          }));
                          setSelectedExamIdToLink('');
                        }}
                        className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        + ربط امتحان
                      </button>
                    </div>
                  )}

                  {/* Current Attached Items List */}
                  {lessonDraft.attachments.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {lessonDraft.attachments.map((att, idx) => (
                        <div
                          key={`${att.kind}_${att.examId || att.fileId || idx}`}
                          className="p-2 rounded-lg bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {att.kind === 'exam' ? (
                              <span className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                                <ClipboardCheck className="w-3.5 h-3.5" />
                              </span>
                            ) : (
                              <span className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                                <FileText className="w-3.5 h-3.5" />
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="font-bold text-[#11151B] dark:text-white truncate">{att.title}</div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                {att.kind === 'exam'
                                  ? `امتحان تقييمي${att.durationMinutes ? ` · ${att.durationMinutes} دقيقة` : ''}`
                                  : `ملف مرفق${att.sizeBytes ? ` · ${Math.max(1, Math.round(att.sizeBytes / 1024))} KB` : ''}`}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {att.kind === 'file' && sanitizeHttpUrl(att.url, true) && (
                              <a
                                href={sanitizeHttpUrl(att.url, true)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 rounded-lg text-[#0F766E] dark:text-[#14B8A6] hover:bg-blue-50 dark:hover:bg-slate-800"
                                title="فتح الملف"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setLessonDraft((p) => ({
                                  ...p,
                                  attachments: p.attachments.filter((_, i) => i !== idx),
                                }))
                              }
                              className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="إزالة المرفق"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end pt-2">
                  <button
                    type="submit"
                    disabled={saving || uploadingVideo || uploadingAttachment || processingImages}
                    className="px-6 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white font-extrabold flex items-center gap-2 disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    {saving
                      ? 'جاري الحفظ...'
                      : selection.kind === 'new_lesson'
                      ? 'إضافة الدرس في المنهج'
                      : 'حفظ تعديلات الدرس'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
