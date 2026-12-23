import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Film,
  GraduationCap,
  HelpCircle,
  MessageSquare,
  Plus,
  Printer,
  Radio,
  Search,
  Send,
  ThumbsUp,
  Trash2,
  Trophy,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { sanitizeHttpUrl } from '../lib/urlSafety';
import { BAC_TRACKS, type UserProfile } from '../types';

export interface LiveClassItem {
  id: string;
  title: string;
  subject: string;
  courseId?: string;
  courseTitle?: string;
  bacTrack?: string;
  teacherName: string;
  platform: string;
  meetingUrl?: string;
  recordingUrl?: string;
  scheduledAt: string;
  durationMin: number;
  status: 'scheduled' | 'live' | 'ended';
  notes?: string;
  attendeesCount: number;
  myAttended: boolean;
  attendees?: Array<{
    id: string;
    userId: string;
    userName: string;
    userAiId: string;
    bacTrack?: string;
    attendedAt: string;
  }>;
}

export interface LessonQuestionReplyItem {
  id: string;
  authorUid: string;
  authorName: string;
  authorAiId: string;
  authorRoleName?: string;
  isTeacherReply: boolean;
  text: string;
  createdAt: string;
}

export interface LessonQuestionRecord {
  id: string;
  courseId: string;
  lessonId: string;
  lessonTitle: string;
  authorUid: string;
  authorName: string;
  authorAiId: string;
  text: string;
  timestampSec?: number;
  upvotes: string[];
  isResolved: boolean;
  replies: LessonQuestionReplyItem[];
  createdAt: string;
  updatedAt: string;
}

export interface StudentMetricRecord {
  uid: string;
  displayName: string;
  aiId: string;
  bacTrack: string;
  avatarUrl?: string;
  points: number;
  level: number;
  studyMinutes: number;
  watchedLessons: number;
  attendanceCount: number;
  examsCount: number;
  examAvgPct: number | null;
  submissionsCount: number;
  gradedSubmissions: number;
  certificatesCount: number;
  unlockedCoursesCount: number;
  unlockedAllCourses: boolean;
  badges: string[];
  rank?: number;
  totalStudents?: number;
  tier?: number;
  isTeacher?: boolean;
  isSuspended?: boolean;
  updatedAt?: string;
}

function formatArabicDateTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  try {
    return d.toLocaleString('ar-EG', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return d.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function formatCountdownLabel(iso?: string, nowMs = Date.now()): string {
  if (!iso) return '';
  const diff = new Date(iso).getTime() - nowMs;
  if (!Number.isFinite(diff)) return '';
  if (diff <= 0) return 'حان وقت البث';
  const totalMins = Math.floor(diff / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `بعد ${days} يوم و${hours} ساعة`;
  if (hours > 0) return `بعد ${hours} ساعة و${mins} دقيقة`;
  return `بعد ${Math.max(1, mins)} دقيقة`;
}

function formatTimeMMSS(sec?: number): string {
  if (sec === undefined || !Number.isFinite(sec) || sec < 0) return '00:00';
  const s = Math.floor(sec);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
  }
  return Promise.resolve(false);
}

function buildParentReportMessage(report: StudentMetricRecord): string {
  const hours = (report.studyMinutes / 60).toFixed(1);
  const examText = report.examAvgPct !== null ? `${report.examAvgPct}% (${report.examsCount} امتحان)` : 'لم يُجرَ امتحان بعد';
  const dateStr = new Date().toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
  return [
    `تقرير متابعة الطالب — منصة المنارة الشاملة`,
    `التاريخ: ${dateStr}`,
    `الطالب: ${report.displayName} (${report.aiId})`,
    `المسلك: ${report.bacTrack}`,
    `————————————`,
    `الدروس المكتملة: ${report.watchedLessons} درس`,
    `حضور الحصص المباشرة: ${report.attendanceCount} حصة`,
    `متوسط الامتحانات: ${examText}`,
    `الواجبات المسلمة: ${report.submissionsCount} (المصححة: ${report.gradedSubmissions})`,
    `ساعات المذاكرة المسجلة: ${hours} ساعة`,
    `النقاط والمستوى: ${report.points} نقطة — المستوى ${report.level}`,
    report.rank ? `الترتيب على المنصة: #${report.rank}${report.totalStudents ? ` من ${report.totalStudents}` : ''}` : '',
    `————————————`,
    `نشكركم على متابعتكم المستمرة ونتمنى للطالب دوام التفوق والنجاح.`,
  ]
    .filter(Boolean)
    .join('\n');
}

// ============================================================================
// 1. DASHBOARD LIVE CLASS BANNER
// ============================================================================

export function LiveClassDashboardBanner({
  user,
  canManage,
  onOpenLiveTab,
  onScheduleClick,
  onNotify,
  onPointsUpdated,
}: {
  user: UserProfile | null;
  canManage: boolean;
  onOpenLiveTab: () => void;
  onScheduleClick?: () => void;
  onNotify: (msg: string) => void;
  onPointsUpdated?: (points: number, level: number) => void;
}) {
  const [classes, setClasses] = useState<LiveClassItem[]>([]);
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    if (!user) return;
    let active = true;
    apiFetch<{ liveClasses: LiveClassItem[] }>('/api/platform/education/live-classes')
      .then((res) => {
        if (active && Array.isArray(res?.liveClasses)) setClasses(res.liveClasses);
      })
      .catch(() => {});
    const tick = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      active = false;
      window.clearInterval(tick);
    };
  }, [user?.uid]);

  const featured = useMemo(() => {
    const liveNow = classes.find((c) => c.status === 'live');
    if (liveNow) return liveNow;
    return classes.find((c) => c.status === 'scheduled') || null;
  }, [classes]);

  if (!featured && !canManage) return null;

  const isLive = featured?.status === 'live';
  const safeMeeting = featured?.meetingUrl ? sanitizeHttpUrl(featured.meetingUrl, false) : '';

  const handleJoinAttend = async () => {
    if (!featured) return;
    try {
      const res = await apiFetch<{ awardedPoints: number; points: number; level: number; alreadyAttended: boolean }>(
        `/api/platform/education/live-classes/${encodeURIComponent(featured.id)}/attend`,
        { method: 'POST' }
      );
      setClasses((prev) =>
        prev.map((c) =>
          c.id === featured.id
            ? { ...c, myAttended: true, attendeesCount: c.myAttended ? c.attendeesCount : c.attendeesCount + 1 }
            : c
        )
      );
      if (res.awardedPoints > 0 && onPointsUpdated) onPointsUpdated(res.points, res.level);
      onNotify(
        res.alreadyAttended
          ? 'تم تأكيد حضورك في هذه الحصة بالفعل.'
          : `تم تسجيل حضورك وإضافة +${res.awardedPoints} نقطة إلى حسابك.`
      );
    } catch (err: any) {
      onNotify(err?.message || 'تعذر تسجيل الحضور.');
    }
  };

  return (
    <div
      className={`rounded-2xl border p-4 sm:px-5 flex flex-wrap items-center justify-between gap-4 transition ${
        isLive
          ? 'bg-gradient-to-l from-rose-700 via-rose-600 to-amber-600 text-white border-rose-500/40 shadow-md shadow-rose-900/15'
          : 'bg-white dark:bg-[#0F1319] border-slate-200/90 dark:border-slate-800 text-[#11151B] dark:text-white'
      }`}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div
          className={`h-11 w-11 rounded-xl flex items-center justify-center shrink-0 ${
            isLive
              ? 'bg-white/20 text-white'
              : 'bg-blue-50 dark:bg-sky-500/15 text-[#0F766E] dark:text-[#14B8A6]'
          }`}
        >
          {isLive ? <Radio className="w-5 h-5 animate-pulse" /> : <Video className="w-5 h-5" />}
        </div>
        <div className="min-w-0">
          {featured ? (
            <>
              <div className="text-xs font-semibold flex flex-wrap items-center gap-2 opacity-90">
                <span className={isLive ? 'font-extrabold text-white' : 'font-bold text-[#0F766E] dark:text-[#14B8A6]'}>
                  {isLive ? 'بث مباشر الآن' : 'الحصة المباشرة القادمة'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{featured.subject}</span>
                <span aria-hidden="true">·</span>
                <span>{featured.platform}</span>
              </div>
              <div className="font-extrabold text-sm sm:text-base truncate mt-0.5">{featured.title}</div>
              <div className={`text-xs mt-0.5 flex flex-wrap items-center gap-2 ${isLive ? 'text-white/90' : 'text-slate-500 dark:text-slate-400'}`}>
                <span>{featured.teacherName}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{isLive ? `${featured.attendeesCount} طالب مسجل حضور` : formatCountdownLabel(featured.scheduledAt, nowMs)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatArabicDateTime(featured.scheduledAt)}</span>
              </div>
            </>
          ) : (
            <>
              <div className="text-sm font-extrabold">جدول الحصص المباشرة والحضور</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                لا توجد حصص مباشرة مجدولة حالياً — يمكنك جدولة أول بث لطلابك مع تسجيل الحضور التلقائي.
              </div>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {featured && safeMeeting && (
          <a
            href={safeMeeting}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleJoinAttend}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap transition ${
              isLive
                ? 'bg-white text-rose-700 hover:bg-rose-50'
                : 'bg-[#0F766E] text-white hover:bg-[#0D655E]'
            }`}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {featured.myAttended ? 'دخول الحصة' : 'انضم وسجّل حضورك'}
          </a>
        )}
        {featured && !safeMeeting && !featured.myAttended && (
          <button
            type="button"
            onClick={handleJoinAttend}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap transition ${
              isLive ? 'bg-white text-rose-700 hover:bg-rose-50' : 'bg-[#0F766E] text-white hover:bg-[#0D655E]'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            سجّل حضوري
          </button>
        )}
        <button
          type="button"
          onClick={featured ? onOpenLiveTab : (onScheduleClick || onOpenLiveTab)}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition border ${
            isLive
              ? 'border-white/40 text-white hover:bg-white/15'
              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          {featured ? 'جدول الحصص' : 'جدولة حصة'}
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// 2. FULL LIVE CLASSES & ATTENDANCE PANEL
// ============================================================================

export function LiveClassesPanel({
  user,
  canManage,
  courses,
  subjectNames,
  openCreateNonce,
  onRequireAuth,
  onNotify,
  onPointsUpdated,
}: {
  user: UserProfile | null;
  canManage: boolean;
  courses: any[];
  subjectNames: string[];
  openCreateNonce?: number;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
  onPointsUpdated?: (points: number, level: number) => void;
}) {
  const [classes, setClasses] = useState<LiveClassItem[]>([]);
  const [myAttendanceCount, setMyAttendanceCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<'all' | 'live' | 'scheduled' | 'ended'>('all');
  const [showForm, setShowForm] = useState(false);
  const [rosterClass, setRosterClass] = useState<LiveClassItem | null>(null);
  const [recordingModal, setRecordingModal] = useState<LiveClassItem | null>(null);
  const [recordingInput, setRecordingInput] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());
  const [saving, setSaving] = useState(false);

  const defaultWhen = () => {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const [form, setForm] = useState({
    title: '',
    subject: subjectNames[0] || 'عام',
    courseId: '',
    bacTrack: 'جميع المسالك',
    teacherName: user?.displayName || '',
    platform: 'Zoom',
    meetingUrl: '',
    scheduledAt: defaultWhen(),
    durationMin: 60,
    status: 'scheduled' as 'scheduled' | 'live',
    notes: '',
    notifyStudents: true,
  });

  const loadClasses = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ liveClasses: LiveClassItem[]; myAttendanceCount: number }>(
        '/api/platform/education/live-classes'
      );
      setClasses(Array.isArray(res.liveClasses) ? res.liveClasses : []);
      setMyAttendanceCount(Number(res.myAttendanceCount) || 0);
    } catch (err: any) {
      onNotify(err?.message || 'تعذر تحميل جدول الحصص المباشرة.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadClasses();
    const t = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, [user?.uid]);

  useEffect(() => {
    if (openCreateNonce && canManage) {
      setShowForm(true);
    }
  }, [openCreateNonce, canManage]);

  const filtered = useMemo(() => {
    if (filter === 'all') return classes;
    return classes.filter((c) => c.status === filter);
  }, [classes, filter]);

  const liveCount = classes.filter((c) => c.status === 'live').length;
  const upcomingCount = classes.filter((c) => c.status === 'scheduled').length;
  const endedCount = classes.filter((c) => c.status === 'ended').length;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireAuth();
    setSaving(true);
    try {
      await apiFetch('/api/platform/education/live-classes', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : new Date().toISOString(),
        }),
      });
      setForm({
        title: '',
        subject: subjectNames[0] || 'عام',
        courseId: '',
        bacTrack: 'جميع المسالك',
        teacherName: user?.displayName || '',
        platform: 'Zoom',
        meetingUrl: '',
        scheduledAt: defaultWhen(),
        durationMin: 60,
        status: 'scheduled',
        notes: '',
        notifyStudents: true,
      });
      setShowForm(false);
      onNotify('تمت جدولة الحصة المباشرة وحفظها بنجاح.');
      loadClasses();
    } catch (err: any) {
      onNotify(err?.message || 'تعذر حفظ الحصة المباشرة.');
    } finally {
      setSaving(false);
    }
  };

  const handleAttend = async (lc: LiveClassItem) => {
    if (!user) return onRequireAuth();
    try {
      const res = await apiFetch<{
        alreadyAttended: boolean;
        awardedPoints: number;
        points: number;
        level: number;
        attendeesCount: number;
      }>(`/api/platform/education/live-classes/${encodeURIComponent(lc.id)}/attend`, { method: 'POST' });
      if (!res.alreadyAttended) {
        setMyAttendanceCount((n) => n + 1);
      }
      setClasses((prev) =>
        prev.map((c) => (c.id === lc.id ? { ...c, myAttended: true, attendeesCount: res.attendeesCount } : c))
      );
      if (res.awardedPoints > 0 && onPointsUpdated) onPointsUpdated(res.points, res.level);
      onNotify(
        res.alreadyAttended
          ? 'حضورك مسجل مسبقاً في هذه الحصة.'
          : `تم تسجيل حضورك بنجاح (+${res.awardedPoints} نقطة).`
      );
    } catch (err: any) {
      onNotify(err?.message || 'تعذر تسجيل الحضور.');
    }
  };

  const handleStatusChange = async (lc: LiveClassItem, nextStatus: 'scheduled' | 'live' | 'ended', recUrl?: string) => {
    try {
      await apiFetch(`/api/platform/education/live-classes/${encodeURIComponent(lc.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, ...(recUrl !== undefined ? { recordingUrl: recUrl } : {}) }),
      });
      onNotify(
        nextStatus === 'live'
          ? 'تم تشغيل حالة البث المباشر للحصة.'
          : nextStatus === 'ended'
            ? 'تم إنهاء الحصة وحفظ رابط التسجيل.'
            : 'تم تحديث حالة الحصة.'
      );
      setRecordingModal(null);
      setRecordingInput('');
      loadClasses();
    } catch (err: any) {
      onNotify(err?.message || 'تعذر تحديث الحالة.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/platform/education/live-classes/${encodeURIComponent(id)}`, { method: 'DELETE' });
      onNotify('تم حذف الحصة المباشرة.');
      loadClasses();
    } catch (err: any) {
      onNotify(err?.message || 'تعذر حذف الحصة.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg sm:text-xl font-extrabold text-[#11151B] dark:text-white flex items-center gap-2">
            <Radio className="w-5 h-5 text-rose-500" />
            جدول الحصص المباشرة والحضور
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            تابع المواعيد القادمة، انضم للبث المباشر، وسجّل حضورك تلقائياً لجمع النقاط وإدراج الحصة في تقرير ولي الأمر.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
            <span>حضورك المسجل:</span>
            <span className="font-extrabold font-mono-num text-[#0F766E] dark:text-[#14B8A6]">{myAttendanceCount} حصة</span>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => setShowForm((s) => !s)}
              className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap transition"
            >
              <Plus className="w-4 h-4" />
              {showForm ? 'إغلاق النموذج' : 'جدولة حصة مباشرة'}
            </button>
          )}
        </div>
      </div>

      {/* Create Live Class Form */}
      {canManage && showForm && (
        <form
          onSubmit={handleCreate}
          className="bg-white dark:bg-[#0F1319] border border-blue-200 dark:border-sky-800/70 rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="font-extrabold text-sm text-[#11151B] dark:text-white">بيانات الحصة المباشرة الجديدة</h3>
            <button type="button" onClick={() => setShowForm(false)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block font-bold mb-1 text-slate-700 dark:text-slate-200">عنوان الحصة</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="مثال: مراجعة شاملة على الفصل الأول وحل امتحانات"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold mb-1 text-slate-700 dark:text-slate-200">المادة</label>
              <input
                list="live-subjects-list"
                value={form.subject}
                onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-white"
              />
              <datalist id="live-subjects-list">
                {subjectNames.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block font-bold mb-1 text-slate-700 dark:text-slate-200">المسلك</label>
              <select
                value={form.bacTrack}
                onChange={(e) => setForm((p) => ({ ...p, bacTrack: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-white"
              >
                <option value="جميع المسالك">جميع المسالك</option>
                {BAC_TRACKS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1 text-slate-700 dark:text-slate-200">المنصة</label>
              <select
                value={form.platform}
                onChange={(e) => setForm((p) => ({ ...p, platform: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-white"
              >
                {['Zoom', 'Google Meet', 'YouTube Live', 'Microsoft Teams', 'بث مباشر'].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1 text-slate-700 dark:text-slate-200">اسم المعلم</label>
              <input
                value={form.teacherName}
                onChange={(e) => setForm((p) => ({ ...p, teacherName: e.target.value }))}
                placeholder="الأستاذ / المشرف"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold mb-1 text-slate-700 dark:text-slate-200">الموعد</label>
              <input
                type="datetime-local"
                required
                value={form.scheduledAt}
                onChange={(e) => setForm((p) => ({ ...p, scheduledAt: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-white font-mono-num"
              />
            </div>
            <div>
              <label className="block font-bold mb-1 text-slate-700 dark:text-slate-200">المدة (دقيقة)</label>
              <input
                type="number"
                min={10}
                max={360}
                value={form.durationMin}
                onChange={(e) => setForm((p) => ({ ...p, durationMin: Number(e.target.value) || 60 }))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-white font-mono-num"
              />
            </div>
            <div>
              <label className="block font-bold mb-1 text-slate-700 dark:text-slate-200">الحالة</label>
              <select
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as 'scheduled' | 'live' }))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-white"
              >
                <option value="scheduled">مجدولة (قادمة)</option>
                <option value="live">مباشرة الآن</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold mb-1 text-slate-700 dark:text-slate-200">رابط البث / الاجتماع (اختياري)</label>
              <input
                type="url"
                dir="ltr"
                value={form.meetingUrl}
                onChange={(e) => setForm((p) => ({ ...p, meetingUrl: e.target.value }))}
                placeholder="https://zoom.us/j/... أو https://meet.google.com/..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold mb-1 text-slate-700 dark:text-slate-200">ربط بكورس (اختياري)</label>
              <select
                value={form.courseId}
                onChange={(e) => setForm((p) => ({ ...p, courseId: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-white"
              >
                <option value="">بدون ربط</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block font-bold mb-1 text-slate-700 dark:text-slate-200">ملاحظات للطلاب قبل الحصة</label>
              <input
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="مثال: أحضروا كراسة التمارين وحلّوا الواجب الثاني قبل الدخول."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-white"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.notifyStudents}
                onChange={(e) => setForm((p) => ({ ...p, notifyStudents: e.target.checked }))}
                className="rounded border-slate-300 text-[#0F766E]"
              />
              إرسال إشعار فوري لجميع الطلاب بهذه الحصة
            </label>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-extrabold disabled:opacity-60 transition"
            >
              {saving ? 'جارٍ الحفظ...' : 'نشر الحصة المباشرة'}
            </button>
          </div>
        </form>
      )}

      {/* Segmented filter tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-xl p-1.5 w-fit">
        {[
          { id: 'all', label: `الكل (${classes.length})` },
          { id: 'live', label: `مباشر الآن (${liveCount})` },
          { id: 'scheduled', label: `القادمة (${upcomingCount})` },
          { id: 'ended', label: `المسجلة (${endedCount})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id as any)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
              filter === item.id
                ? 'bg-[#0F766E] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Live Classes List */}
      {loading && classes.length === 0 ? (
        <div className="bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-500">
          جارٍ تحميل جدول الحصص المباشرة...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-2">
          <Video className="w-9 h-9 text-slate-400 mx-auto" />
          <div className="font-bold text-sm text-[#11151B] dark:text-white">لا توجد حصص ضمن هذا التصنيف حالياً</div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {canManage ? 'اضغط على «جدولة حصة مباشرة» لإضافة أول موعد بث لطلابك.' : 'ستظهر هنا مواعيد الحصص المباشرة فور إعلان المعلم عنها.'}
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filtered.map((lc) => {
            const safeMeet = lc.meetingUrl ? sanitizeHttpUrl(lc.meetingUrl, false) : '';
            const safeRec = lc.recordingUrl ? sanitizeHttpUrl(lc.recordingUrl, false) : '';
            const isLive = lc.status === 'live';
            const isEnded = lc.status === 'ended';
            return (
              <div
                key={lc.id}
                className={`bg-white dark:bg-[#0F1319] rounded-2xl border p-5 flex flex-col justify-between gap-4 transition ${
                  isLive
                    ? 'border-rose-400 dark:border-rose-500/70 shadow-sm shadow-rose-500/10'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-slate-400">
                      <span
                        className={`font-extrabold ${
                          isLive
                            ? 'text-rose-600 dark:text-rose-400'
                            : isEnded
                              ? 'text-slate-500'
                              : 'text-[#0F766E] dark:text-[#14B8A6]'
                        }`}
                      >
                        {isLive ? '● مباشر الآن' : isEnded ? 'انتهت' : formatCountdownLabel(lc.scheduledAt, nowMs)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{lc.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span>{lc.platform}</span>
                    </div>
                    {lc.myAttended && (
                      <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        تم تسجيل الحضور
                      </span>
                    )}
                  </div>

                  <h3 className="text-base font-extrabold text-[#11151B] dark:text-white leading-snug">{lc.title}</h3>

                  <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>{lc.teacherName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      {formatArabicDateTime(lc.scheduledAt)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">{lc.durationMin} دقيقة</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      {lc.attendeesCount} حاضر
                    </span>
                  </div>

                  {lc.notes && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#081428] rounded-xl px-3 py-2 border border-slate-100 dark:border-slate-800/80">
                      {lc.notes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    {!isEnded && safeMeet && (
                      <a
                        href={safeMeet}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleAttend(lc)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap transition ${
                          isLive
                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                            : 'bg-[#0F766E] hover:bg-[#0D655E] text-white'
                        }`}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {lc.myAttended ? 'دخول البث' : 'انضم وسجّل حضورك'}
                      </a>
                    )}
                    {!isEnded && !safeMeet && (
                      <button
                        type="button"
                        onClick={() => handleAttend(lc)}
                        disabled={lc.myAttended}
                        className="px-3.5 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] disabled:bg-emerald-600 text-white text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap transition"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        {lc.myAttended ? 'حضورك مسجل' : 'سجّل حضوري (+10 نقطة)'}
                      </button>
                    )}
                    {isEnded && safeRec && (
                      <a
                        href={safeRec}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3.5 py-2 rounded-xl bg-[#11151B] dark:bg-sky-600 hover:bg-blue-900 text-white text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Film className="w-3.5 h-3.5" />
                        مشاهدة التسجيل
                      </a>
                    )}
                    {safeMeet && !isEnded && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await copyTextSafe(safeMeet);
                          onNotify(ok ? 'تم نسخ رابط الحصة المباشرة.' : 'تعذر نسخ الرابط.');
                        }}
                        className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        نسخ الرابط
                      </button>
                    )}
                  </div>

                  {canManage && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {lc.status === 'scheduled' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(lc, 'live')}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-[11px] font-bold"
                        >
                          بدء البث
                        </button>
                      )}
                      {lc.status !== 'ended' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRecordingModal(lc);
                            setRecordingInput(lc.recordingUrl || '');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold"
                        >
                          إنهاء وتسجيل
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setRosterClass(lc)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold"
                      >
                        الحضور ({lc.attendeesCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(lc.id)}
                        className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="حذف الحصة"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* End + Add Recording Modal */}
      {recordingModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-700 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-sm text-[#11151B] dark:text-white">إنهاء الحصة وإضافة رابط التسجيل</h3>
              <button type="button" onClick={() => setRecordingModal(null)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {recordingModal.title} — يمكنك إضافة رابط YouTube أو Google Drive لتسجيل الحصة ليتمكن الطلاب الغائبون من مشاهدتها.
            </p>
            <input
              type="url"
              dir="ltr"
              value={recordingInput}
              onChange={(e) => setRecordingInput(e.target.value)}
              placeholder="https://youtube.com/watch?v=... (اختياري)"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-white text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRecordingModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => handleStatusChange(recordingModal, 'ended', recordingInput.trim())}
                className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-extrabold"
              >
                حفظ وإنهاء الحصة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Attendance Roster Modal (Staff) */}
      {rosterClass && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[82vh] bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden flex flex-col">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-sm text-[#11151B] dark:text-white">سجل الحضور — {rosterClass.title}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">إجمالي المسجلين: {rosterClass.attendeesCount} طالب</p>
              </div>
              <button type="button" onClick={() => setRosterClass(null)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2">
              {(!rosterClass.attendees || rosterClass.attendees.length === 0) ? (
                <p className="text-center text-xs text-slate-500 py-8">لم يسجل أي طالب حضوره في هذه الحصة بعد.</p>
              ) : (
                rosterClass.attendees.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#081428] px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#11151B] dark:text-white truncate">{att.userName}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                        {att.userAiId} · {att.bacTrack || 'الثانية باكالوريا'}
                      </div>
                    </div>
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono-num shrink-0">
                      {formatArabicDateTime(att.attendedAt)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 3. LESSON Q&A («اسأل المعلم») INSIDE VIDEO PLAYER
// ============================================================================

export function LessonQAPanel({
  courseId,
  lessonId,
  lessonTitle,
  user,
  canModerate,
  getCurrentVideoTimeSec,
  onSeekTo,
  onRequireAuth,
  onNotify,
}: {
  courseId: string;
  lessonId: string;
  lessonTitle: string;
  user: UserProfile | null;
  canModerate: boolean;
  getCurrentVideoTimeSec: () => number;
  onSeekTo: (sec: number) => void;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
}) {
  const [questions, setQuestions] = useState<LessonQuestionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [newQuestion, setNewQuestion] = useState('');
  const [tagTimestamp, setTagTimestamp] = useState(true);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [activeReplyId, setActiveReplyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadQuestions = async () => {
    if (!user || !lessonId || !courseId) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ questions: LessonQuestionRecord[] }>(
        `/api/platform/education/lessons/${encodeURIComponent(lessonId)}/questions?courseId=${encodeURIComponent(courseId)}`
      );
      setQuestions(Array.isArray(res.questions) ? res.questions : []);
    } catch {
      setQuestions([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuestions();
  }, [user?.uid, courseId, lessonId]);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onRequireAuth();
    const clean = newQuestion.trim();
    if (clean.length < 3) {
      onNotify('اكتب سؤالك بوضوح قبل الإرسال.');
      return;
    }
    setSubmitting(true);
    try {
      const ts = tagTimestamp ? Math.max(0, Math.floor(getCurrentVideoTimeSec() || 0)) : undefined;
      const res = await apiFetch<{ question: LessonQuestionRecord }>(
        `/api/platform/education/lessons/${encodeURIComponent(lessonId)}/questions`,
        {
          method: 'POST',
          body: JSON.stringify({
            courseId,
            lessonTitle,
            text: clean,
            ...(ts !== undefined && ts > 0 ? { timestampSec: ts } : {}),
          }),
        }
      );
      setQuestions((prev) => [res.question, ...prev]);
      setNewQuestion('');
      onNotify('تم إرسال سؤالك للمعلم وطلاب الكورس بنجاح.');
    } catch (err: any) {
      onNotify(err?.message || 'تعذر إرسال السؤال.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReply = async (qId: string) => {
    if (!user) return onRequireAuth();
    const text = String(replyDrafts[qId] || '').trim();
    if (text.length < 2) return;
    try {
      const res = await apiFetch<{ question: LessonQuestionRecord }>(
        `/api/platform/education/lessons/${encodeURIComponent(lessonId)}/questions/${encodeURIComponent(qId)}/reply`,
        {
          method: 'POST',
          body: JSON.stringify({ text, markResolved: true }),
        }
      );
      setQuestions((prev) => prev.map((q) => (q.id === qId ? res.question : q)));
      setReplyDrafts((p) => ({ ...p, [qId]: '' }));
      setActiveReplyId(null);
      onNotify(canModerate ? 'تم نشر رد المعلم وإشعار الطالب.' : 'تمت إضافة ردك.');
    } catch (err: any) {
      onNotify(err?.message || 'تعذر إرسال الرد.');
    }
  };

  const handleUpvote = async (qId: string) => {
    if (!user) return onRequireAuth();
    try {
      const res = await apiFetch<{ question: LessonQuestionRecord }>(
        `/api/platform/education/lessons/${encodeURIComponent(lessonId)}/questions/${encodeURIComponent(qId)}/upvote`,
        { method: 'POST' }
      );
      setQuestions((prev) => prev.map((q) => (q.id === qId ? res.question : q)));
    } catch {
      // ignore
    }
  };

  const handleResolveToggle = async (q: LessonQuestionRecord) => {
    try {
      const res = await apiFetch<{ question: LessonQuestionRecord }>(
        `/api/platform/education/lessons/${encodeURIComponent(lessonId)}/questions/${encodeURIComponent(q.id)}/resolve`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isResolved: !q.isResolved }),
        }
      );
      setQuestions((prev) => prev.map((item) => (item.id === q.id ? res.question : item)));
    } catch (err: any) {
      onNotify(err?.message || 'تعذر تحديث حالة السؤال.');
    }
  };

  const handleDelete = async (qId: string) => {
    try {
      await apiFetch(
        `/api/platform/education/lessons/${encodeURIComponent(lessonId)}/questions/${encodeURIComponent(qId)}`,
        { method: 'DELETE' }
      );
      setQuestions((prev) => prev.filter((item) => item.id !== qId));
      onNotify('تم حذف السؤال.');
    } catch (err: any) {
      onNotify(err?.message || 'تعذر حذف السؤال.');
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleAsk} className="space-y-2.5 bg-slate-50 dark:bg-[#081428] border border-slate-200 dark:border-slate-700/80 rounded-xl p-3.5">
        <textarea
          rows={2}
          value={newQuestion}
          onChange={(e) => setNewQuestion(e.target.value)}
          placeholder="اسأل المعلم عن أي نقطة في هذا الدرس وسيصلك إشعار عند الرد..."
          className="w-full bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm dark:text-white focus:outline-none focus:border-[#0F766E]"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={tagTimestamp}
              onChange={(e) => setTagTimestamp(e.target.checked)}
              className="rounded border-slate-300 text-[#0F766E]"
            />
            إرفاق توقيت الفيديو الحالي مع السؤال
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-60 transition"
          >
            <Send className="w-3.5 h-3.5" />
            {submitting ? 'جارٍ الإرسال...' : 'إرسال السؤال'}
          </button>
        </div>
      </form>

      {loading && questions.length === 0 ? (
        <div className="text-center text-xs text-slate-500 py-4">جارٍ تحميل الأسئلة...</div>
      ) : questions.length === 0 ? (
        <div className="text-center py-6 space-y-1.5">
          <HelpCircle className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300">لا توجد أسئلة على هذا الدرس بعد — كن أول من يسأل!</p>
        </div>
      ) : (
        <div className="space-y-3">
          {questions.map((q) => {
            const upvoted = Boolean(user && q.upvotes?.includes(user.uid));
            const canEdit = Boolean(canModerate || (user && q.authorUid === user.uid));
            return (
              <div
                key={q.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#081428] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-bold text-[#11151B] dark:text-white">{q.authorName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">{formatArabicDateTime(q.createdAt)}</span>
                      {q.timestampSec !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => onSeekTo(q.timestampSec!)}
                            className="font-mono-num font-bold text-[#0F766E] dark:text-[#14B8A6] hover:underline"
                          >
                            عند {formatTimeMMSS(q.timestampSec)}
                          </button>
                        </>
                      )}
                      {q.isResolved && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 dark:text-emerald-400 font-bold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            تمت الإجابة
                          </span>
                        </>
                      )}
                    </div>
                    <p dir="auto" className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-line">
                      {q.text}
                    </p>
                  </div>
                </div>

                {/* Replies */}
                {q.replies && q.replies.length > 0 && (
                  <div className="space-y-2 pr-4 border-r-2 border-slate-200 dark:border-slate-700">
                    {q.replies.map((r) => (
                      <div
                        key={r.id}
                        className={`rounded-xl p-3 text-xs space-y-1 ${
                          r.isTeacherReply
                            ? 'bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70'
                            : 'bg-slate-50 dark:bg-[#0F1319] border border-slate-100 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`font-extrabold ${r.isTeacherReply ? 'text-emerald-800 dark:text-emerald-300' : 'text-[#11151B] dark:text-white'}`}>
                            {r.authorName}
                          </span>
                          {r.isTeacherReply && (
                            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                              · إجابة المعلم
                            </span>
                          )}
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                            · {formatArabicDateTime(r.createdAt)}
                          </span>
                        </div>
                        <p dir="auto" className="text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-line">
                          {r.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleUpvote(q.id)}
                      className={`px-2.5 py-1 rounded-lg border flex items-center gap-1 font-bold transition ${
                        upvoted
                          ? 'bg-blue-50 dark:bg-sky-500/15 border-blue-300 dark:border-sky-500 text-[#0F766E] dark:text-[#5EEAD4]'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      مفيد ({q.upvotes?.length || 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveReplyId(activeReplyId === q.id ? null : q.id)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold flex items-center gap-1"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {canModerate ? 'رد المعلم' : 'إضافة رد'}
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleResolveToggle(q)}
                        className="px-2.5 py-1 rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-bold flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {q.isResolved ? 'إعادة فتح' : 'تمت الإجابة'}
                      </button>
                    )}
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => handleDelete(q.id)}
                      className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      title="حذف السؤال"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {activeReplyId === q.id && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <input
                      value={replyDrafts[q.id] || ''}
                      onChange={(e) => setReplyDrafts((p) => ({ ...p, [q.id]: e.target.value }))}
                      placeholder={canModerate ? 'اكتب إجابتك الرسمية كمعلم...' : 'اكتب ردك لمساعدة زميلك...'}
                      className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F1319] dark:text-white text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleReply(q.id)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold whitespace-nowrap"
                    >
                      إرسال الرد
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
}

// ============================================================================
// 4. HONOR ROLL, PARENT REPORT & TEACHER STUDENT TRACKING PANEL
// ============================================================================

export function StudentTrackingAndHonorPanel({
  user,
  canManage,
  onNotify,
}: {
  user: UserProfile | null;
  canManage: boolean;
  onNotify: (msg: string) => void;
}) {
  const [subView, setSubView] = useState<'honor' | 'tracking'>(canManage ? 'tracking' : 'honor');
  const [topStudents, setTopStudents] = useState<Array<{
    rank: number;
    uid: string;
    displayName: string;
    aiId: string;
    bacTrack: string;
    points: number;
    level: number;
    watchedLessons: number;
  }>>([]);
  const [myReport, setMyReport] = useState<StudentMetricRecord | null>(null);
  const [students, setStudents] = useState<StudentMetricRecord[]>([]);
  const [summary, setSummary] = useState<{
    totalStudents: number;
    avgAttendance: number;
    avgExamScore: number | null;
    totalWatchedLessons: number;
  } | null>(null);
  const [search, setSearch] = useState('');
  const [trackFilter, setTrackFilter] = useState('الكل');
  const [notifyTarget, setNotifyTarget] = useState<StudentMetricRecord | null>(null);
  const [notifyTitle, setNotifyTitle] = useState('رسالة تشجيع ومتابعة من المعلم');
  const [notifyBody, setNotifyBody] = useState('');
  const [sendingNotify, setSendingNotify] = useState(false);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ topStudents: any[]; myReport: StudentMetricRecord | null }>('/api/platform/education/honor-roll')
      .then((res) => {
        setTopStudents(Array.isArray(res.topStudents) ? res.topStudents : []);
        setMyReport(res.myReport || null);
      })
      .catch(() => {});

    if (canManage) {
      apiFetch<{ students: StudentMetricRecord[]; summary: any }>('/api/platform/education/students/tracking')
        .then((res) => {
          setStudents(Array.isArray(res.students) ? res.students : []);
          setSummary(res.summary || null);
        })
        .catch(() => {});
    }
  }, [user?.uid, canManage]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (trackFilter !== 'الكل' && s.bacTrack !== trackFilter) return false;
      if (!q) return true;
      return (
        s.displayName.toLowerCase().includes(q) ||
        s.aiId.toLowerCase().includes(q) ||
        s.bacTrack.toLowerCase().includes(q)
      );
    });
  }, [students, search, trackFilter]);

  const handleCopyParentReport = async (rec: StudentMetricRecord) => {
    const ok = await copyTextSafe(buildParentReportMessage(rec));
    onNotify(ok ? 'تم نسخ تقرير ولي الأمر جاهزاً للإرسال عبر واتساب.' : 'تعذر نسخ التقرير.');
  };

  const handleSendStudentNotify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifyTarget || !notifyBody.trim()) return;
    setSendingNotify(true);
    try {
      await apiFetch(`/api/platform/education/students/${encodeURIComponent(notifyTarget.uid)}/notify`, {
        method: 'POST',
        body: JSON.stringify({ title: notifyTitle, body: notifyBody.trim(), priority: 'important' }),
      });
      setNotifyTarget(null);
      setNotifyBody('');
      onNotify(`تم إرسال رسالة المتابعة إلى الطالب ${notifyTarget.displayName}.`);
    } catch (err: any) {
      onNotify(err?.message || 'تعذر إرسال التنبيه.');
    } finally {
      setSendingNotify(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg sm:text-xl font-extrabold text-[#11151B] dark:text-white flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-500" />
            أوائل المنصة وتقرير متابعة ولي الأمر
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            تابع ترتيبك بين المتفوقين، وشارك ملخص تقدمك وحضورك ونتائج امتحاناتك مباشرة مع ولي الأمر.
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-[#081428] p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setSubView('honor')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
              subView === 'honor'
                ? 'bg-white dark:bg-[#0F1319] text-[#11151B] dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            لوحة الأوائل والتقرير
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setSubView('tracking')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                subView === 'tracking'
                  ? 'bg-white dark:bg-[#0F1319] text-[#11151B] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              متابعة جميع الطلاب ({students.length})
            </button>
          )}
        </div>
      </div>

      {/* VIEW A: Honor Roll + Personal Parent Report */}
      {subView === 'honor' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-extrabold text-sm sm:text-base text-[#11151B] dark:text-white flex items-center gap-2">
                <Award className="w-5 h-5 text-amber-500" />
                لوحة الشرف — أوائل المنصة
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">مرتبة حسب النقاط</span>
            </div>
            {topStudents.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">لا توجد بيانات ترتيب متاحة حالياً.</div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {topStudents.map((st) => {
                  const isMe = user?.uid === st.uid;
                  const medal = st.rank === 1 ? 'text-amber-500' : st.rank === 2 ? 'text-slate-400' : st.rank === 3 ? 'text-amber-700' : 'text-slate-500';
                  return (
                    <div
                      key={st.uid}
                      className={`px-5 py-3.5 flex items-center justify-between gap-3 ${
                        isMe ? 'bg-blue-50/70 dark:bg-sky-500/10' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className={`w-8 text-center font-extrabold font-mono-num text-base shrink-0 ${medal}`}>
                          #{st.rank}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-[#11151B] dark:text-white truncate">
                            {st.displayName} {isMe ? '(أنت)' : ''}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                            <span>{st.bacTrack}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">{st.watchedLessons} درس</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">المستوى {st.level}</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-left shrink-0">
                        <div className="font-extrabold font-mono-num text-sm text-[#0F766E] dark:text-[#14B8A6]">{st.points}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">نقطة</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-sm sm:text-base text-[#11151B] dark:text-white flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-[#0F766E] dark:text-[#14B8A6]" />
                بطاقة تقرير ولي الأمر
              </h3>
              {myReport?.rank && (
                <span className="text-xs font-extrabold font-mono-num text-amber-600 dark:text-amber-400">
                  الترتيب #{myReport.rank}
                </span>
              )}
            </div>
            {myReport ? (
              <>
                <div className="rounded-xl bg-slate-50 dark:bg-[#081428] border border-slate-100 dark:border-slate-800 p-4 space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">الطالب</span>
                    <span className="font-bold text-[#11151B] dark:text-white">{myReport.displayName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">كود الطالب</span>
                    <span className="font-mono-num font-bold text-[#0F766E] dark:text-[#14B8A6]">{myReport.aiId}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">الدروس المكتملة</span>
                    <span className="font-mono-num font-bold">{myReport.watchedLessons} درس</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">حضور الحصص المباشرة</span>
                    <span className="font-mono-num font-bold">{myReport.attendanceCount} حصة</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">متوسط الامتحانات</span>
                    <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                      {myReport.examAvgPct !== null ? `${myReport.examAvgPct}%` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">الواجبات المسلمة</span>
                    <span className="font-mono-num font-bold">{myReport.submissionsCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">ساعات المذاكرة</span>
                    <span className="font-mono-num font-bold">{(myReport.studyMinutes / 60).toFixed(1)} ساعة</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">النقاط والمستوى</span>
                    <span className="font-mono-num font-bold">{myReport.points} نقطة · م {myReport.level}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyParentReport(myReport)}
                    className="flex-1 min-w-[160px] py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    نسخ تقرير ولي الأمر (واتساب)
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    طباعة
                  </button>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500 py-4">سجّل دخولك لعرض تقرير المتابعة الشخصي.</p>
            )}
          </div>
        </div>
      )}

      {/* VIEW B: Staff Student Tracking Dashboard */}
      {subView === 'tracking' && canManage && (
        <div className="space-y-4">
          {summary && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">إجمالي الطلاب النشطين</div>
                <div className="text-2xl font-extrabold font-mono-num text-[#11151B] dark:text-white mt-1">{summary.totalStudents}</div>
              </div>
              <div className="bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">متوسط حضور المباشر</div>
                <div className="text-2xl font-extrabold font-mono-num text-[#0F766E] dark:text-[#14B8A6] mt-1">{summary.avgAttendance}</div>
              </div>
              <div className="bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">متوسط الامتحانات</div>
                <div className="text-2xl font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400 mt-1">
                  {summary.avgExamScore !== null ? `${summary.avgExamScore}%` : '—'}
                </div>
              </div>
              <div className="bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">إجمالي الدروس المشاهدة</div>
                <div className="text-2xl font-extrabold font-mono-num text-amber-600 dark:text-amber-400 mt-1">{summary.totalWatchedLessons}</div>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث باسم الطالب أو كود MNR..."
                  className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-white text-xs"
                />
              </div>
              <select
                value={trackFilter}
                onChange={(e) => setTrackFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] dark:text-white text-xs"
              >
                <option value="الكل">جميع المسالك</option>
                {BAC_TRACKS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 dark:bg-[#081428] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4 font-bold">الطالب</th>
                    <th className="py-3 px-3 font-bold">الدروس</th>
                    <th className="py-3 px-3 font-bold">الحضور</th>
                    <th className="py-3 px-3 font-bold">الامتحانات</th>
                    <th className="py-3 px-3 font-bold">الواجبات</th>
                    <th className="py-3 px-3 font-bold">النقاط</th>
                    <th className="py-3 px-4 font-bold text-left">إجراءات المتابعة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">لا يوجد طلاب مطابقون للبحث.</td>
                    </tr>
                  ) : (
                    filteredStudents.map((s) => (
                      <tr key={s.uid} className="hover:bg-slate-50/70 dark:hover:bg-white/3">
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#11151B] dark:text-white">{s.displayName}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                            {s.aiId} · {s.bacTrack}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono-num font-bold">{s.watchedLessons}</td>
                        <td className="py-3 px-3 font-mono-num font-bold text-[#0F766E] dark:text-[#14B8A6]">{s.attendanceCount}</td>
                        <td className="py-3 px-3 font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                          {s.examAvgPct !== null ? `${s.examAvgPct}% (${s.examsCount})` : '—'}
                        </td>
                        <td className="py-3 px-3 font-mono-num">{s.submissionsCount}</td>
                        <td className="py-3 px-3 font-mono-num font-extrabold">{s.points}</td>
                        <td className="py-3 px-4 text-left whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCopyParentReport(s)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold hover:bg-emerald-100 inline-flex items-center gap-1"
                              title="نسخ تقرير ولي الأمر"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              تقرير ولي الأمر
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setNotifyTarget(s);
                                setNotifyTitle('متابعة وتشجيع من المعلم');
                                setNotifyBody('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-sky-500/15 text-[#0F766E] dark:text-[#5EEAD4] font-bold hover:bg-blue-100 inline-flex items-center gap-1"
                              title="إرسال تنبيه للطالب"
                            >
                              <Bell className="w-3.5 h-3.5" />
                              تنبيه
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Send Direct Follow-up Alert Modal */}
      {notifyTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSendStudentNotify}
            className="w-full max-w-md bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-700 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-sm text-[#11151B] dark:text-white">
                إرسال رسالة متابعة إلى {notifyTarget.displayName}
              </h3>
              <button type="button" onClick={() => setNotifyTarget(null)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              required
              value={notifyTitle}
              onChange={(e) => setNotifyTitle(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-white text-xs"
            />
            <textarea
              required
              rows={3}
              value={notifyBody}
              onChange={(e) => setNotifyBody(e.target.value)}
              placeholder="مثال: أحسنت في آخر امتحان! ننتظرك في الحصة المباشرة القادمة للمراجعة النهائية."
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081428] dark:text-white text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNotifyTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={sendingNotify}
                className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-extrabold disabled:opacity-60"
              >
                {sendingNotify ? 'جارٍ الإرسال...' : 'إرسال الإشعار'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
