import React, { useEffect, useState } from 'react';
import {
  Activity,
  BellRing,
  BookOpen,
  Bot,
  Check,
  Crown,
  Database,
  Download,
  FileSpreadsheet,
  Flag,
  KeyRound,
  LayoutGrid,
  Megaphone,
  Plus,
  Shield,
  ShieldAlert,
  Sliders,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { PlatformConfig, RolePermissions, UserProfile } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  permissions: RolePermissions;
  config: PlatformConfig;
  onConfigUpdated: (cfg: PlatformConfig) => void;
  onOpenSupport?: () => void;
}

type AdminTab =
  | 'kpis'
  | 'roles'
  | 'users'
  | 'sections'
  | 'broadcast_mod'
  | 'ai'
  | 'quran_admin'
  | 'reports'
  | 'security';

const PERMISSION_LABELS: Array<{ key: keyof RolePermissions; label: string }> = [
  { key: 'canManageSections', label: 'إدارة الأقسام الرئيسية والصفحات' },
  { key: 'canEditUI', label: 'تعديل التصميم والألوان والهوية' },
  { key: 'canAddSurahs', label: 'إضافة ملاحظات ومحتوى السور' },
  { key: 'canAddReciters', label: 'إضافة قراء وتلاوات مخصصة' },
  { key: 'canManageCourses', label: 'إدارة المواد والواجبات وتصحيحها' },
  { key: 'canManageTeachers', label: 'إدارة المعلمين' },
  { key: 'canManageUsers', label: 'إدارة الحسابات والتوثيق والإيقاف' },
  { key: 'canAddModerators', label: 'تعيين مشرفين' },
  { key: 'canDeleteContent', label: 'حذف المحتوى المخالف' },
  { key: 'canEditFiles', label: 'تعديل وإدارة المكتبة والملفات' },
  { key: 'canManageExams', label: 'إنشاء وإدارة الامتحانات وبنك الأسئلة' },
  { key: 'canGradeAppeals', label: 'مراجعة التظلمات وإعادة التصحيح' },
  { key: 'canManageGames', label: 'إدارة الألعاب والبطولات' },
  { key: 'canManageAI', label: 'التحكم في حدود وميزات الذكاء الاصطناعي' },
  { key: 'canSendGlobalNotifications', label: 'نشر الإعلانات والتنبيهات العامة' },
  { key: 'canReviewReports', label: 'مراجعة البلاغات والاقتراحات' },
  { key: 'canViewAuditLogs', label: 'الاطلاع على سجل العمليات الكامل' },
  { key: 'canManageBackups', label: 'النسخ الاحتياطي والاستعادة' },
];

export default function OwnerAdminConsole({
  open,
  onClose,
  user,
  permissions,
  config,
  onConfigUpdated,
  onOpenSupport,
}: Props) {
  const [tab, setTab] = useState<AdminTab>('kpis');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [metrics, setMetrics] = useState<any>({});
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [rolesList, setRolesList] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [ticketNoteMap, setTicketNoteMap] = useState<Record<string, string>>({});
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [ownerPinConfigured, setOwnerPinConfigured] = useState(false);

  // Moderation queue
  const [modQueue, setModQueue] = useState<{ posts: any[]; courses: any[]; exams: any[] }>({
    posts: [],
    courses: [],
    exams: [],
  });

  // Global notification broadcaster
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [notifAudience, setNotifAudience] = useState<'all' | 'teachers' | 'moderators'>('all');

  // Secondary PIN & Email Password for sensitive OWNER actions
  const [ownerPinInput, setOwnerPinInput] = useState('');
  const [newOwnerPin, setNewOwnerPin] = useState('');
  const [currentOwnerPin, setCurrentOwnerPin] = useState('');
  const [newOwnerEmailPass, setNewOwnerEmailPass] = useState('');

  // Users filter
  const [userSearch, setUserSearch] = useState('');

  // Custom role builder
  const [roleName, setRoleName] = useState('');
  const [roleTier, setRoleTier] = useState(5);
  const [roleDesc, setRoleDesc] = useState('');
  const [rolePerms, setRolePerms] = useState<RolePermissions>({
    canManageSections: false,
    canEditUI: false,
    canAddSurahs: true,
    canAddReciters: true,
    canManageCourses: false,
    canManageTeachers: false,
    canManageUsers: false,
    canAddModerators: false,
    canDeleteContent: false,
    canEditFiles: false,
    canManageExams: false,
    canGradeAppeals: false,
    canManageGames: false,
    canManageAI: false,
    canSendGlobalNotifications: false,
    canReviewReports: false,
    canViewAuditLogs: false,
    canManageBackups: false,
  });

  // Config local draft
  const [draftConfig, setDraftConfig] = useState<PlatformConfig>(config);
  const [newPageTitle, setNewPageTitle] = useState('');
  const [newPageSlug, setNewPageSlug] = useState('');
  const [newPageContent, setNewPageContent] = useState('');
  const [newAnnTitle, setNewAnnTitle] = useState('');
  const [newAnnBody, setNewAnnBody] = useState('');
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventDate, setNewEventDate] = useState('');
  const [newLinkTitle, setNewLinkTitle] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');

  // Custom Quran content
  const [reciterName, setReciterName] = useState('');
  const [reciterRiwayah, setReciterRiwayah] = useState('حفص عن عاصم');
  const [reciterUrl, setReciterUrl] = useState('');
  const [surahNoteNum, setSurahNoteNum] = useState(1);
  const [surahNoteText, setSurahNoteText] = useState('');

  const isOwner = user?.tier === 1;

  useEffect(() => {
    setDraftConfig(config);
  }, [config]);

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const [data, queue] = await Promise.all([
        apiFetch<any>('/api/platform/admin/dashboard'),
        apiFetch<any>('/api/platform/admin/moderation-queue').catch(() => ({ posts: [], courses: [], exams: [] })),
      ]);
      setMetrics(data.metrics || {});
      setUsersList(data.users || []);
      setRolesList(data.roles || []);
      setReports(data.reports || []);
      setSuggestions(data.suggestions || []);
      setAuditLogs(data.auditLogs || []);
      setOwnerPinConfigured(Boolean(data.ownerPinConfigured));
      setModQueue({
        posts: queue.posts || [],
        courses: queue.courses || [],
        exams: queue.exams || [],
      });
    } catch (e: any) {
      setError(e.message || 'تعذر تحميل لوحة التحكم الإدارية.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) loadDashboard();
  }, [open]);

  if (!open) return null;

  const manageUser = async (targetUid: string, body: Record<string, any>) => {
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ user: UserProfile }>(`/api/platform/admin/users/${targetUid}/manage`, {
        method: 'POST',
        body: JSON.stringify({ ...body, ownerPin: ownerPinInput }),
      });
      setUsersList((prev) => prev.map((u) => (u.uid === targetUid ? res.user : u)));
      setNotice(`تم تحديث حساب ${res.user.displayName} بنجاح.`);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const createCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleName.trim()) return;
    setError('');
    try {
      const res = await apiFetch<any>('/api/platform/admin/roles', {
        method: 'POST',
        body: JSON.stringify({
          name: roleName.trim(),
          tier: roleTier,
          description: roleDesc.trim() || 'درجة إشراف مخصصة',
          permissions: rolePerms,
        }),
      });
      setRolesList((prev) => [...prev, res.role]);
      setRoleName('');
      setRoleDesc('');
      setNotice(`تم إنشاء الدرجة المخصصة: ${res.role.name}`);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const saveConfig = async (updated: PlatformConfig, dangerousOperation = false) => {
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ config: PlatformConfig }>('/api/platform/admin/config', {
        method: 'POST',
        body: JSON.stringify({
          platformConfig: updated,
          ownerPin: ownerPinInput,
          dangerousOperation,
        }),
      });
      setDraftConfig(res.config);
      onConfigUpdated(res.config);
      setNotice('تم حفظ وتطبيق إعدادات المنصة الفورية.');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const sendBroadcastNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifBody.trim()) return;
    setError('');
    try {
      const res = await apiFetch<{ deliveredCount: number }>('/api/platform/admin/notifications/broadcast', {
        method: 'POST',
        body: JSON.stringify({ title: notifTitle.trim(), body: notifBody.trim(), audience: notifAudience }),
      });
      setNotifTitle('');
      setNotifBody('');
      setNotice(`تم إرسال الإشعار الإداري بنجاح إلى ${res.deliveredCount} حساب.`);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const deleteModeratedContent = async (kind: 'post' | 'course' | 'exam', id: string) => {
    setError('');
    try {
      await apiFetch(`/api/platform/admin/content/${kind}/${id}`, { method: 'DELETE' });
      setModQueue((prev) => ({
        posts: kind === 'post' ? prev.posts.filter((p) => p.id !== id) : prev.posts,
        courses: kind === 'course' ? prev.courses.filter((c) => c.id !== id) : prev.courses,
        exams: kind === 'exam' ? prev.exams.filter((e) => e.id !== id) : prev.exams,
      }));
      setNotice('تم حذف العنصر من المنصة وتسجيل الإجراء في سجل التدقيق.');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const setupOwnerPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/platform/admin/owner-pin/setup', {
        method: 'POST',
        body: JSON.stringify({ pin: newOwnerPin, currentPin: currentOwnerPin }),
      });
      setOwnerPinConfigured(true);
      setOwnerPinInput(newOwnerPin);
      setNewOwnerPin('');
      setCurrentOwnerPin('');
      setNotice('تم تفعيل وتحديث رمز المصادقة الإضافية للمالك الرئيسي.');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const setupOwnerEmailPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/platform/auth/set-owner-password', {
        method: 'POST',
        body: JSON.stringify({ password: newOwnerEmailPass }),
      });
      setNewOwnerEmailPass('');
      setNotice('تم حفظ كلمة مرور دخول المالك بالبريد الإلكتروني بنجاح — يمكنك الآن الدخول مباشرة ببريدك من أي نطاق.');
    } catch (e: any) {
      setError(e.message || 'تعذر حفظ كلمة مرور المالك.');
    }
  };

  const addQuranContent = async (kind: 'reciter' | 'surah_note') => {
    setError('');
    try {
      await apiFetch('/api/platform/admin/quran-content', {
        method: 'POST',
        body: JSON.stringify(
          kind === 'reciter'
            ? { kind, payload: { name: reciterName, riwayah: reciterRiwayah, surahServerBase: reciterUrl } }
            : { kind, payload: { surah: surahNoteNum, note: surahNoteText } }
        ),
      });
      setReciterName('');
      setReciterUrl('');
      setSurahNoteText('');
      setNotice(kind === 'reciter' ? 'تمت إضافة القارئ إلى مكتبة القرآن.' : 'تمت إضافة الملاحظة العلمية للسورة.');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const resolveReport = async (id: string) => {
    try {
      const customNote = (ticketNoteMap[id] || '').trim() || 'تمت المراجعة والاعتماد من الإدارة';
      const res = await apiFetch<any>(`/api/platform/admin/reports/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ note: customNote }),
      });
      setReports((prev) => prev.map((r) => (r.id === id ? res.item : r)));
      setSuggestions((prev) => prev.map((s) => (s.id === id ? res.item : s)));
      setTicketNoteMap((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setNotice('تم تحديث حالة التذكرة وإرسال الرد.');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const exportUsersCsv = () => {
    const header = ['AI_ID', 'DisplayName', 'Email', 'Role', 'Tier', 'Points', 'Status'];
    const rows = usersList.map((u) => [
      u.aiId,
      `"${String(u.displayName).replace(/"/g, '""')}"`,
      u.email || '',
      `"${String(u.roleName).replace(/"/g, '""')}"`,
      String(u.tier),
      String(u.points),
      u.isSuspended ? 'Suspended' : 'Active',
    ]);
    const csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `almanara-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice('تم تصدير تقرير المستخدمين بصيغة CSV.');
  };

  const downloadBackup = async () => {
    try {
      const data = await apiFetch<any>('/api/platform/admin/backup');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `almanara-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice('تم تنزيل النسخة الاحتياطية الكاملة للمنصة.');
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const backupObj = parsed.backup || parsed;
      await apiFetch('/api/platform/admin/backup/restore', {
        method: 'POST',
        body: JSON.stringify({ ownerPin: ownerPinInput, backup: backupObj }),
      });
      setNotice('تمت استعادة النسخة الاحتياطية بنجاح.');
      loadDashboard();
    } catch (err: any) {
      setError(err.message || 'ملف النسخة الاحتياطية غير صالح.');
    }
  };

  const filteredUsers = usersList.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return `${u.displayName} ${u.aiId} ${u.email || ''} ${u.roleName}`.toLowerCase().includes(q);
  });

  const navItems = [
    { id: 'kpis', label: 'المؤشرات والتقارير', icon: Activity, show: true },
    { id: 'users', label: 'المستخدمون والمشرفون', icon: Users, show: permissions.canManageUsers || isOwner },
    { id: 'roles', label: 'الدرجات الـ10 والأدوار', icon: Shield, show: true },
    { id: 'sections', label: 'النظام والأقسام والصفحات', icon: LayoutGrid, show: permissions.canManageSections || permissions.canEditUI || isOwner },
    { id: 'broadcast_mod', label: 'الإشعارات والرقابة', icon: BellRing, show: permissions.canSendGlobalNotifications || permissions.canDeleteContent || isOwner },
    { id: 'ai', label: 'الذكاء الاصطناعي', icon: Bot, show: permissions.canManageAI || isOwner },
    { id: 'quran_admin', label: 'إضافات القرآن', icon: BookOpen, show: permissions.canAddReciters || permissions.canAddSurahs || isOwner },
    { id: 'reports', label: 'البلاغات والاقتراحات', icon: Flag, show: permissions.canReviewReports || isOwner },
    { id: 'security', label: 'الأمان والنسخ الاحتياطي', icon: KeyRound, show: permissions.canViewAuditLogs || permissions.canManageBackups || isOwner },
  ].filter((t) => t.show);

  const totalUsersSafe = Math.max(1, metrics.totalUsers || usersList.length || 1);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-5 backdrop-blur-md">
      <div className="flex h-[93vh] w-full max-w-7xl flex-col overflow-hidden rounded-3xl border border-amber-500/35 bg-[#0C0F16] text-zinc-100 shadow-2xl">
        {/* Top Executive Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-gradient-to-l from-[#121622] to-[#0C0F16] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15">
              <Crown className="h-5 w-5 text-amber-400" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-amber-300">
                مركز السيطرة الإداري ({user?.roleName})
              </h2>
              <p className="text-[11px] text-zinc-400">
                {isOwner
                  ? 'صلاحيات المالك الرئيسي المطلقة (Tier 1) — إدارة فورية وشاملة للمنصة'
                  : 'لوحة الإدارة وفق الصلاحيات المعتمدة'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isOwner && ownerPinConfigured && (
              <input
                type="password"
                value={ownerPinInput}
                onChange={(e) => setOwnerPinInput(e.target.value)}
                placeholder="PIN المالك للعمليات الحساسة"
                className="w-44 rounded-xl border border-amber-500/40 bg-zinc-950 px-3 py-1.5 text-xs text-amber-200 placeholder:text-zinc-500"
              />
            )}
            <button
              onClick={exportUsersCsv}
              className="hidden sm:flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold hover:border-amber-400"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
              <span>تصدير CSV</span>
            </button>
            <button
              onClick={onClose}
              className="rounded-xl border border-zinc-700 p-2 text-zinc-300 hover:bg-zinc-800"
              aria-label="إغلاق لوحة الإدارة"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
          {/* Executive Sidebar (Desktop) / Horizontal Scroll Strip (Mobile) */}
          <aside className="flex lg:w-64 shrink-0 flex-row lg:flex-col gap-1.5 overflow-x-auto lg:overflow-y-auto border-b lg:border-b-0 lg:border-l border-zinc-800 bg-[#10141E] p-3">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id as AdminTab)}
                  className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-bold whitespace-nowrap shrink-0 transition-all text-right ${
                    active
                      ? 'bg-gradient-to-l from-amber-500 to-amber-400 text-zinc-950 shadow-md'
                      : 'text-zinc-300 hover:bg-zinc-800/80 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </aside>

          {/* Main Workspace */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {error && (
              <div className="rounded-xl border border-rose-700 bg-rose-950/70 px-4 py-2.5 text-sm text-rose-200">
                {error}
              </div>
            )}
            {notice && (
              <div className="flex items-center justify-between rounded-xl border border-emerald-700 bg-emerald-950/70 px-4 py-2.5 text-sm text-emerald-200">
                <span>{notice}</span>
                <button onClick={() => setNotice('')} className="text-xs underline">إخفاء</button>
              </div>
            )}

            {loading && <div className="py-6 text-center text-sm text-zinc-400">جاري تحديث بيانات لوحة التحكم...</div>}

            {/* TAB 1: KPIs */}
            {tab === 'kpis' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                  {[
                    { label: 'إجمالي المستخدمين', value: metrics.totalUsers ?? 0 },
                    { label: 'الحسابات النشطة', value: metrics.activeUsers ?? 0 },
                    { label: 'المشرفون المعينون', value: metrics.moderatorsCount ?? 0 },
                    { label: 'المعلمون المعتمدون', value: metrics.teachersCount ?? 0 },
                    { label: 'الملفات المرفوعة', value: metrics.filesCount ?? 0 },
                    { label: 'المساحة المستخدمة', value: `${Math.round((metrics.totalStorageBytes || 0) / 1024)} KB` },
                    { label: 'الامتحانات المتاحة', value: metrics.examsCount ?? 0 },
                    { label: 'محادثات الدعم المفتوحة', value: metrics.openSupportCount ?? 0 },
                  ].map((kpi) => (
                    <div key={kpi.label} className="rounded-2xl border border-zinc-800 bg-[#121622] p-4">
                      <div className="text-xs text-zinc-400">{kpi.label}</div>
                      <div className="mt-2 font-mono text-2xl font-bold text-amber-400 tabular-nums">
                        {kpi.value}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Live Distribution Progress Analytics */}
                <div className="rounded-2xl border border-zinc-800 bg-[#121622] p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-amber-300">مؤشرات التوزيع والصلاحيات</h3>
                    <span className="text-xs text-zinc-400">تحديث لحظي</span>
                  </div>
                  <div className="space-y-3 text-xs">
                    {[
                      { label: 'نسبة الحسابات النشطة', pct: Math.round(((metrics.activeUsers || 0) / totalUsersSafe) * 100), color: 'bg-emerald-500' },
                      { label: 'نسبة الكادر التعليمي (المعلمين)', pct: Math.round(((metrics.teachersCount || 0) / totalUsersSafe) * 100), color: 'bg-blue-500' },
                      { label: 'نسبة المشرفين والإداريين', pct: Math.round(((metrics.moderatorsCount || 0) / totalUsersSafe) * 100), color: 'bg-amber-400' },
                    ].map((bar) => (
                      <div key={bar.label} className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-300">{bar.label}</span>
                          <span className="font-mono text-amber-300">{Math.min(100, bar.pct)}%</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                          <div className={`h-full ${bar.color}`} style={{ width: `${Math.min(100, bar.pct)}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-zinc-800 bg-[#121622] p-5">
                  <h3 className="mb-3 font-bold text-amber-300">حماية المالك الدائمة</h3>
                  <ul className="space-y-1.5 text-sm text-zinc-300">
                    <li>· حساب المالك الرئيسي (<span className="font-mono text-amber-300">alherbawy550@gmail.com</span>) محصّن على مستوى الخادم وقاعدة البيانات.</li>
                    <li>· لا يمكن لأي مشرف أو مدير عام تعديل أو إيقاف أو سحب صلاحيات المالك الرئيسي أو إنشاء مالك ثانٍ.</li>
                    <li>· يتم تسجيل كافة العمليات الحساسة تلقائياً في سجل التدقيق غير القابل للتعديل.</li>
                  </ul>
                </div>
              </div>
            )}

            {/* TAB 2: 10 ROLES & CUSTOM ROLE BUILDER */}
            {tab === 'roles' && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="space-y-3">
                  <h3 className="font-bold text-amber-300">الدرجات الإدارية الـ10 والدرجات المخصصة</h3>
                  <div className="space-y-2.5">
                    {rolesList.map((role) => (
                      <div key={role.id} className="rounded-2xl border border-zinc-800 bg-[#121622] p-4">
                        <div className="flex items-center justify-between">
                          <div className="font-bold text-white">
                            الدرجة {role.tier}: {role.name}
                          </div>
                          <span className="text-xs text-amber-400">
                            {role.isCustom ? 'درجة مخصصة' : 'درجة أساسية'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-zinc-400">{role.description}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {isOwner && (
                  <form onSubmit={createCustomRole} className="space-y-4 rounded-2xl border border-amber-500/30 bg-[#121622] p-5">
                    <h3 className="flex items-center gap-2 font-bold text-amber-300">
                      <Plus className="h-4 w-4" />
                      <span>بناء درجة إشراف مخصصة (مثل: مشرف القرآن)</span>
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <input
                        value={roleName}
                        onChange={(e) => setRoleName(e.target.value)}
                        placeholder="اسم الدرجة (مثال: مشرف القرآن)"
                        className="sm:col-span-2 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                      />
                      <input
                        type="number"
                        min={2}
                        max={10}
                        value={roleTier}
                        onChange={(e) => setRoleTier(Number(e.target.value))}
                        className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                      />
                    </div>
                    <input
                      value={roleDesc}
                      onChange={(e) => setRoleDesc(e.target.value)}
                      placeholder="وصف الدور..."
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                    />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {PERMISSION_LABELS.map((perm) => (
                        <label key={perm.key} className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rolePerms[perm.key]}
                            onChange={(e) =>
                              setRolePerms((prev) => ({ ...prev, [perm.key]: e.target.checked }))
                            }
                          />
                          <span>{perm.label}</span>
                        </label>
                      ))}
                    </div>
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-zinc-950 hover:bg-amber-400"
                    >
                      حفظ واعتماد الدرجة المخصصة
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* TAB 3: USERS & MODERATORS MANAGEMENT */}
            {tab === 'users' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-bold text-amber-300">إدارة كافة المستخدمين والمشرفين والمعلمين ({filteredUsers.length})</h3>
                  <input
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="بحث بالاسم، البريد، AI ID..."
                    className="w-72 rounded-xl border border-zinc-700 bg-[#121622] px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="space-y-2.5">
                  {filteredUsers.map((u) => {
                    const isTargetOwner = u.tier === 1;
                    return (
                      <div key={u.uid} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-[#121622] p-4">
                        <div>
                          <div className="flex items-center gap-2 font-bold">
                            <span dir="auto" className="bidi-safe">{u.displayName}</span>
                            {isTargetOwner && <Crown className="h-4 w-4 text-amber-400" />}
                            {u.isVerified && <Check className="h-4 w-4 text-emerald-400" />}
                          </div>
                          <div className="mt-1 text-xs text-zinc-400">
                            <span className="font-code-ltr">{u.aiId}</span> · @{u.username} · {u.roleName} · <span className="font-code-ltr">{u.email || 'AI ID'}</span> · <span className="tabular-nums">{u.points}</span> نقطة
                          </div>
                        </div>

                        {!isTargetOwner ? (
                          <div className="flex flex-wrap items-center gap-2">
                            {isOwner && (
                              <select
                                value={u.customRoleId || String(u.tier)}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val.startsWith('custom_')) {
                                    manageUser(u.uid, { customRoleId: val });
                                  } else {
                                    manageUser(u.uid, { tier: Number(val) });
                                  }
                                }}
                                className="rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
                              >
                                <option value="0">طالب / عضو (عادي)</option>
                                {rolesList
                                  .filter((r) => r.tier > 1)
                                  .map((r) => (
                                    <option key={r.id} value={r.isCustom ? r.id : String(r.tier)}>
                                      الدرجة {r.tier}: {r.name}
                                    </option>
                                  ))}
                              </select>
                            )}

                            <button
                              onClick={() => manageUser(u.uid, { isTeacher: !u.isTeacher })}
                              className={`rounded-xl border px-2.5 py-1.5 text-xs ${
                                u.isTeacher ? 'border-blue-500 bg-blue-950 text-blue-200' : 'border-zinc-700 text-zinc-300'
                              }`}
                            >
                              {u.isTeacher ? 'معلم معتمد ✓' : 'ترقية كمعلم'}
                            </button>

                            <button
                              onClick={() => manageUser(u.uid, { isVerified: !u.isVerified })}
                              className={`rounded-xl border px-2.5 py-1.5 text-xs ${
                                u.isVerified ? 'border-emerald-500 bg-emerald-950 text-emerald-200' : 'border-zinc-700 text-zinc-300'
                              }`}
                            >
                              {u.isVerified ? 'موثق ✓' : 'توثيق'}
                            </button>

                            <button
                              onClick={() => manageUser(u.uid, { isSuspended: !u.isSuspended })}
                              className={`rounded-xl border px-2.5 py-1.5 text-xs ${
                                u.isSuspended ? 'border-emerald-600 bg-emerald-900 text-white' : 'border-rose-700 text-rose-300'
                              }`}
                            >
                              {u.isSuspended ? 'إعادة تفعيل' : 'إيقاف الحساب'}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs font-semibold text-amber-400">حساب المالك المحمي</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 4: SYSTEM CONTROLS, SECTIONS, PAGES, ANNOUNCEMENTS */}
            {tab === 'sections' && (
              <div className="space-y-6">
                {/* System Operational Switches */}
                <div className="rounded-2xl border border-amber-500/30 bg-[#121622] p-5 space-y-4">
                  <h3 className="flex items-center gap-2 font-bold text-amber-300">
                    <ShieldAlert className="h-5 w-5" />
                    <span>مفاتيح التشغيل المركزية للمنصة</span>
                  </h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 text-xs sm:text-sm cursor-pointer">
                      <div>
                        <div className="font-bold text-white">وضع الصيانة الشامل</div>
                        <div className="text-[11px] text-zinc-400">إغلاق التصفح مؤقتاً على غير المالك لإجراء التحديثات</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(draftConfig.maintenanceMode)}
                        onChange={(e) => setDraftConfig({ ...draftConfig, maintenanceMode: e.target.checked })}
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 text-xs sm:text-sm cursor-pointer">
                      <div>
                        <div className="font-bold text-white">السماح بالتسجيل الجديد</div>
                        <div className="text-[11px] text-zinc-400">تفعيل أو إيقاف إنشاء حسابات جديدة مؤقتاً</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draftConfig.registrationOpen !== false}
                        onChange={(e) => setDraftConfig({ ...draftConfig, registrationOpen: e.target.checked })}
                      />
                    </label>
                  </div>
                </div>

                {/* Sections Order & Visibility */}
                <div className="rounded-2xl border border-zinc-800 bg-[#121622] p-5">
                  <h3 className="mb-3 font-bold text-amber-300">الأقسام الأربعة الرئيسية (الترتيب والتفعيل والألوان)</h3>
                  <div className="space-y-3">
                    {draftConfig.sections.map((sec, idx) => (
                      <div key={sec.id} className="grid grid-cols-1 items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3 sm:grid-cols-6">
                        <input
                          value={sec.title}
                          onChange={(e) => {
                            const next = [...draftConfig.sections];
                            next[idx] = { ...sec, title: e.target.value };
                            setDraftConfig({ ...draftConfig, sections: next });
                          }}
                          className="sm:col-span-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm"
                        />
                        <input
                          type="number"
                          min={1}
                          max={4}
                          value={sec.order}
                          onChange={(e) => {
                            const next = [...draftConfig.sections];
                            next[idx] = { ...sec, order: Number(e.target.value) };
                            setDraftConfig({ ...draftConfig, sections: next });
                          }}
                          className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm"
                        />
                        <label className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={sec.enabled}
                            onChange={(e) => {
                              const next = [...draftConfig.sections];
                              next[idx] = { ...sec, enabled: e.target.checked };
                              setDraftConfig({ ...draftConfig, sections: next });
                            }}
                          />
                          <span>مفعّل</span>
                        </label>
                        <input
                          type="color"
                          value={sec.primaryColor}
                          onChange={(e) => {
                            const next = [...draftConfig.sections];
                            next[idx] = { ...sec, primaryColor: e.target.value };
                            setDraftConfig({ ...draftConfig, sections: next });
                          }}
                          title="اللون الأساسي"
                        />
                        <input
                          type="color"
                          value={sec.accentColor}
                          onChange={(e) => {
                            const next = [...draftConfig.sections];
                            next[idx] = { ...sec, accentColor: e.target.value };
                            setDraftConfig({ ...draftConfig, sections: next });
                          }}
                          title="اللون المكمل"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs text-zinc-400">اسم المنصة الرئيسي</label>
                      <input
                        value={draftConfig.theme.platformName}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            theme: { ...draftConfig.theme, platformName: e.target.value },
                          })
                        }
                        className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-zinc-400">الخط الافتراضي للواجهة</label>
                      <select
                        value={draftConfig.theme.fontFamily}
                        onChange={(e) =>
                          setDraftConfig({
                            ...draftConfig,
                            theme: { ...draftConfig.theme, fontFamily: e.target.value as 'Cairo' | 'Amiri' },
                          })
                        }
                        className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                      >
                        <option value="Cairo">Cairo (حديث وواضح)</option>
                        <option value="Amiri">Amiri (كلاسيكي أصيل)</option>
                      </select>
                    </div>
                  </div>
                  <button
                    onClick={() => saveConfig(draftConfig, true)}
                    className="mt-4 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-zinc-950 hover:bg-amber-400"
                  >
                    حفظ ونشر تغييرات النظام والأقسام
                  </button>
                </div>

                {/* Custom Pages + Announcements + External Links */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="space-y-3 rounded-2xl border border-zinc-800 bg-[#121622] p-5">
                    <h3 className="font-bold text-amber-300">إنشاء صفحة مخصصة للمنصة</h3>
                    <input
                      value={newPageTitle}
                      onChange={(e) => setNewPageTitle(e.target.value)}
                      placeholder="عنوان الصفحة..."
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                    />
                    <input
                      value={newPageSlug}
                      onChange={(e) => setNewPageSlug(e.target.value)}
                      placeholder="المسار (slug مثل: rules)"
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                    />
                    <textarea
                      value={newPageContent}
                      onChange={(e) => setNewPageContent(e.target.value)}
                      rows={3}
                      placeholder="محتوى الصفحة..."
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm"
                    />
                    <button
                      onClick={() => {
                        if (!newPageTitle.trim()) return;
                        const updated: PlatformConfig = {
                          ...draftConfig,
                          customPages: [
                            {
                              id: `page_${Date.now()}`,
                              slug: newPageSlug || `page-${Date.now()}`,
                              title: newPageTitle.trim(),
                              content: newPageContent.trim(),
                              sectionKey: 'all',
                              enabled: true,
                              createdAt: new Date().toISOString(),
                            },
                            ...draftConfig.customPages,
                          ],
                        };
                        setNewPageTitle('');
                        setNewPageSlug('');
                        setNewPageContent('');
                        saveConfig(updated, false);
                      }}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
                    >
                      إضافة الصفحة
                    </button>
                  </div>

                  <div className="space-y-3 rounded-2xl border border-zinc-800 bg-[#121622] p-5">
                    <h3 className="font-bold text-amber-300">نشر إعلان عام أو فعالية أو رابط خارجي</h3>
                    <input
                      value={newAnnTitle}
                      onChange={(e) => setNewAnnTitle(e.target.value)}
                      placeholder="عنوان الإعلان العام..."
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                    />
                    <input
                      value={newAnnBody}
                      onChange={(e) => setNewAnnBody(e.target.value)}
                      placeholder="نص الإعلان..."
                      className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                    />
                    <button
                      onClick={() => {
                        if (!newAnnTitle.trim()) return;
                        const updated: PlatformConfig = {
                          ...draftConfig,
                          announcements: [
                            {
                              id: `ann_${Date.now()}`,
                              title: newAnnTitle.trim(),
                              body: newAnnBody.trim(),
                              targetSection: 'all',
                              authorName: user?.displayName || 'المالك',
                              createdAt: new Date().toISOString(),
                            },
                            ...draftConfig.announcements,
                          ],
                        };
                        setNewAnnTitle('');
                        setNewAnnBody('');
                        saveConfig(updated, false);
                      }}
                      className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950"
                    >
                      نشر الإعلان
                    </button>

                    <div className="grid grid-cols-2 gap-2 border-t border-zinc-800 pt-3">
                      <input
                        value={newEventTitle}
                        onChange={(e) => setNewEventTitle(e.target.value)}
                        placeholder="عنوان الفعالية..."
                        className="rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="date"
                        value={newEventDate}
                        onChange={(e) => setNewEventDate(e.target.value)}
                        className="rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <button
                      onClick={() => {
                        if (!newEventTitle.trim()) return;
                        const updated: PlatformConfig = {
                          ...draftConfig,
                          events: [
                            {
                              id: `evt_${Date.now()}`,
                              title: newEventTitle.trim(),
                              date: newEventDate || new Date().toISOString().slice(0, 10),
                              category: 'عام',
                              description: 'فعالية رسمية على منصة المنارة',
                            },
                            ...draftConfig.events,
                          ],
                        };
                        setNewEventTitle('');
                        saveConfig(updated, false);
                      }}
                      className="rounded-xl border border-zinc-700 px-3 py-1.5 text-xs"
                    >
                      إضافة فعالية
                    </button>

                    <div className="grid grid-cols-2 gap-2 border-t border-zinc-800 pt-3">
                      <input
                        value={newLinkTitle}
                        onChange={(e) => setNewLinkTitle(e.target.value)}
                        placeholder="اسم رابط خارجي..."
                        className="rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        value={newLinkUrl}
                        onChange={(e) => setNewLinkUrl(e.target.value)}
                        placeholder="https://..."
                        className="rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <button
                      onClick={() => {
                        if (!newLinkTitle.trim() || !newLinkUrl.trim()) return;
                        const updated: PlatformConfig = {
                          ...draftConfig,
                          externalLinks: [
                            ...draftConfig.externalLinks,
                            { id: `lnk_${Date.now()}`, title: newLinkTitle.trim(), url: newLinkUrl.trim(), category: 'عام' },
                          ],
                        };
                        setNewLinkTitle('');
                        setNewLinkUrl('');
                        saveConfig(updated, false);
                      }}
                      className="rounded-xl border border-zinc-700 px-3 py-1.5 text-xs"
                    >
                      إضافة رابط خارجي
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: MODERN BROADCAST & CONTENT MODERATION */}
            {tab === 'broadcast_mod' && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <form onSubmit={sendBroadcastNotification} className="space-y-4 rounded-2xl border border-amber-500/30 bg-[#121622] p-5">
                  <h3 className="flex items-center gap-2 font-bold text-amber-300">
                    <Megaphone className="h-5 w-5" />
                    <span>بث إشعار إداري فوري للمستخدمين</span>
                  </h3>
                  <select
                    value={notifAudience}
                    onChange={(e) => setNotifAudience(e.target.value as any)}
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-xs"
                  >
                    <option value="all">جميع أعضاء المنصة</option>
                    <option value="teachers">الكادر التعليمي والمعلمون فقط</option>
                    <option value="moderators">الهيئة الإشرافية والإدارة فقط</option>
                  </select>
                  <input
                    required
                    value={notifTitle}
                    onChange={(e) => setNotifTitle(e.target.value)}
                    placeholder="عنوان الإشعار..."
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm"
                  />
                  <textarea
                    required
                    rows={4}
                    value={notifBody}
                    onChange={(e) => setNotifBody(e.target.value)}
                    placeholder="محتوى التنبيه الإداري..."
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3.5 text-sm"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-bold text-zinc-950 hover:bg-amber-400"
                  >
                    إرسال الإشعار الآن
                  </button>
                </form>

                <div className="space-y-4 rounded-2xl border border-zinc-800 bg-[#121622] p-5">
                  <h3 className="font-bold text-amber-300">رقابة المحتوى المباشرة (حذف المنشورات والمواد والامتحانات)</h3>
                  <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
                    {modQueue.posts.map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-bold text-emerald-300">منشور مجتمعي · {p.authorName}</div>
                          <div className="truncate text-zinc-400 mt-0.5">{p.content}</div>
                        </div>
                        <button
                          onClick={() => deleteModeratedContent('post', p.id)}
                          className="shrink-0 rounded-lg border border-rose-700/60 p-1.5 text-rose-400 hover:bg-rose-950"
                          title="حذف المنشور"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                    {modQueue.courses.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-bold text-sky-300">مادة تعليمية · {c.title}</div>
                          <div className="truncate text-zinc-400 mt-0.5">{c.stage} · {c.authorName}</div>
                        </div>
                        <button
                          onClick={() => deleteModeratedContent('course', c.id)}
                          className="shrink-0 rounded-lg border border-rose-700/60 p-1.5 text-rose-400 hover:bg-rose-950"
                          title="حذف المادة"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                    {modQueue.exams.map((ex) => (
                      <div key={ex.id} className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-bold text-amber-300">اختبار · {ex.title}</div>
                          <div className="truncate text-zinc-400 mt-0.5">{ex.subject} · {ex.stage}</div>
                        </div>
                        <button
                          onClick={() => deleteModeratedContent('exam', ex.id)}
                          className="shrink-0 rounded-lg border border-rose-700/60 p-1.5 text-rose-400 hover:bg-rose-950"
                          title="حذف الاختبار"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                    {modQueue.posts.length === 0 && modQueue.courses.length === 0 && modQueue.exams.length === 0 && (
                      <div className="py-6 text-center text-xs text-zinc-500">لا توجد عناصر في قائمة الرقابة حالياً.</div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 6: AI CONTROLS */}
            {tab === 'ai' && (
              <div className="mx-auto max-w-2xl space-y-4 rounded-2xl border border-zinc-800 bg-[#121622] p-5">
                <h3 className="flex items-center gap-2 font-bold text-amber-300">
                  <Sliders className="h-5 w-5" />
                  <span>التحكم المركزي في الذكاء الاصطناعي</span>
                </h3>
                <label className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 text-sm">
                  <span>تفعيل المساعد الذكي على مستوى المنصة</span>
                  <input
                    type="checkbox"
                    checked={draftConfig.aiSettings.enabled}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        aiSettings: { ...draftConfig.aiSettings, enabled: e.target.checked },
                      })
                    }
                  />
                </label>
                <label className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 text-sm">
                  <span>السماح بالمساعدة داخل الامتحانات التدريبية</span>
                  <input
                    type="checkbox"
                    checked={draftConfig.aiSettings.allowInExams}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        aiSettings: { ...draftConfig.aiSettings, allowInExams: e.target.checked },
                      })
                    }
                  />
                </label>
                <label className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 text-sm">
                  <span>تفعيل النطق الصوتي (TTS) والتعرف الصوتي (STT)</span>
                  <input
                    type="checkbox"
                    checked={draftConfig.aiSettings.allowVoiceTTS && draftConfig.aiSettings.allowTranscription}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        aiSettings: {
                          ...draftConfig.aiSettings,
                          allowVoiceTTS: e.target.checked,
                          allowTranscription: e.target.checked,
                        },
                      })
                    }
                  />
                </label>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">الحد اليومي للطلبات لكل مستخدم</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={draftConfig.aiSettings.dailyLimitPerUser}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        aiSettings: { ...draftConfig.aiSettings, dailyLimitPerUser: Number(e.target.value) },
                      })
                    }
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">التوجيه العام (System Directive)</label>
                  <textarea
                    rows={3}
                    value={draftConfig.aiSettings.systemDirective}
                    onChange={(e) =>
                      setDraftConfig({
                        ...draftConfig,
                        aiSettings: { ...draftConfig.aiSettings, systemDirective: e.target.value },
                      })
                    }
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm"
                  />
                </div>
                <button
                  onClick={() => saveConfig(draftConfig, false)}
                  className="rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-zinc-950 hover:bg-amber-400"
                >
                  حفظ إعدادات الذكاء الاصطناعي
                </button>
              </div>
            )}

            {/* TAB 7: QURAN ADMIN ADDITIONS */}
            {tab === 'quran_admin' && (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <div className="space-y-3 rounded-2xl border border-zinc-800 bg-[#121622] p-5">
                  <h3 className="font-bold text-amber-300">إضافة قارئ جديد لمكتبة القرآن</h3>
                  <input
                    value={reciterName}
                    onChange={(e) => setReciterName(e.target.value)}
                    placeholder="اسم القارئ..."
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                  />
                  <input
                    value={reciterRiwayah}
                    onChange={(e) => setReciterRiwayah(e.target.value)}
                    placeholder="الرواية (مثال: ورش عن نافع)"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                  />
                  <input
                    value={reciterUrl}
                    onChange={(e) => setReciterUrl(e.target.value)}
                    placeholder="رابط خادم السور الصوتي (اختياري)"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                  />
                  <button
                    onClick={() => addQuranContent('reciter')}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
                  >
                    إضافة القارئ
                  </button>
                </div>

                <div className="space-y-3 rounded-2xl border border-zinc-800 bg-[#121622] p-5">
                  <h3 className="font-bold text-amber-300">إضافة ملاحظة علمية لسورة</h3>
                  <input
                    type="number"
                    min={1}
                    max={114}
                    value={surahNoteNum}
                    onChange={(e) => setSurahNoteNum(Number(e.target.value))}
                    placeholder="رقم السورة (1 - 114)"
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                  />
                  <textarea
                    rows={3}
                    value={surahNoteText}
                    onChange={(e) => setSurahNoteText(e.target.value)}
                    placeholder="ملاحظة أو لطيفة علمية عن السورة..."
                    className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm"
                  />
                  <button
                    onClick={() => addQuranContent('surah_note')}
                    className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950"
                  >
                    نشر الملاحظة
                  </button>
                </div>
              </div>
            )}

            {/* TAB 8: REPORTS, LIVE SUPPORT & SUGGESTIONS */}
            {tab === 'reports' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-500/40 bg-emerald-950/30 p-5">
                  <div className="space-y-1">
                    <h3 className="text-base font-extrabold text-emerald-300">
                      صندوق الدعم الفني المباشر ({metrics.openSupportCount ?? 0} محادثة مفتوحة)
                    </h3>
                    <p className="text-xs text-zinc-300">
                      تواصل مباشر وفوري مع الطلاب عبر المحادثة المباشرة بدلاً من التذاكر، مع إمكانية استقبال الصور والملفات وإغلاق المحادثات.
                    </p>
                  </div>
                  {onOpenSupport && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSupport();
                      }}
                      className="rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-500 transition shrink-0"
                    >
                      فتح صندوق الدعم المباشر
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <div>
                    <h3 className="mb-3 font-bold text-rose-300">البلاغات والطلبات المؤرشفة ({reports.length})</h3>
                  <div className="space-y-2.5">
                    {reports.map((r) => (
                      <div key={r.id} className="rounded-2xl border border-zinc-800 bg-[#121622] p-4 text-sm space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold">
                            <span dir="auto" className="bidi-safe">{r.reporterName}</span>{' '}
                            <span className="font-code-ltr text-xs text-zinc-400">({r.reporterAiId})</span>
                          </span>
                          <span className="text-xs text-amber-400">
                            {r.status === 'resolved' ? 'تمت المعالجة ✓' : 'مفتوح'}
                          </span>
                        </div>
                        {(r.category || r.priority) && (
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                            {r.category && <span>{r.category}</span>}
                            {r.priority && (
                              <span className={r.priority === 'urgent' ? 'text-rose-400 font-bold' : r.priority === 'high' ? 'text-amber-300 font-bold' : ''}>
                                · الأولوية: {r.priority === 'urgent' ? 'طارئ' : r.priority === 'high' ? 'مهم' : 'عادي'}
                              </span>
                            )}
                          </div>
                        )}
                        <p dir="auto" className="text-xs text-zinc-300 bidi-safe whitespace-pre-wrap">{r.reason}</p>
                        {Array.isArray(r.attachments) && r.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {r.attachments.map((att: any, idx: number) =>
                              String(att.mimeType || '').startsWith('image/') && String(att.dataUrl || '').startsWith('data:') ? (
                                <a key={idx} href={att.dataUrl} download={att.name} className="block overflow-hidden rounded-lg border border-zinc-700">
                                  <img src={att.dataUrl} alt={att.name} className="h-16 w-24 object-cover" />
                                </a>
                              ) : (
                                <a
                                  key={idx}
                                  href={att.dataUrl}
                                  download={att.name}
                                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-amber-300 hover:border-amber-400"
                                >
                                  📎 {att.name}
                                </a>
                              )
                            )}
                          </div>
                        )}
                        {r.resolutionNote && (
                          <div className="rounded-xl bg-emerald-950/50 border border-emerald-800/60 px-3 py-2 text-xs text-emerald-200">
                            الرد المرسل: {r.resolutionNote}
                          </div>
                        )}
                        {r.status !== 'resolved' && (
                          <div className="flex gap-2 pt-1">
                            <input
                              type="text"
                              value={ticketNoteMap[r.id] || ''}
                              onChange={(e) => setTicketNoteMap((prev) => ({ ...prev, [r.id]: e.target.value }))}
                              placeholder="اكتب رد الإدارة لصاحب التذكرة..."
                              className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                            />
                            <button
                              onClick={() => resolveReport(r.id)}
                              className="rounded-xl bg-emerald-700 hover:bg-emerald-600 px-3 py-1.5 text-xs text-white font-bold shrink-0"
                            >
                              اعتماد وإرسال الرد
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                    {reports.length === 0 && <div className="text-xs text-zinc-500">لا توجد تذاكر أو بلاغات مسجلة.</div>}
                  </div>
                </div>

                <div>
                  <h3 className="mb-3 font-bold text-emerald-300">اقتراحات التطوير ({suggestions.length})</h3>
                  <div className="space-y-2.5">
                    {suggestions.map((s) => (
                      <div key={s.id} className="rounded-2xl border border-zinc-800 bg-[#121622] p-4 text-sm space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span dir="auto" className="font-bold bidi-safe">{s.reporterName}</span>
                          <span className="text-xs text-emerald-400">{s.status === 'resolved' ? 'تم الاعتماد ✓' : 'قيد المراجعة'}</span>
                        </div>
                        <p dir="auto" className="text-xs text-zinc-300 bidi-safe whitespace-pre-wrap">{s.reason}</p>
                        {Array.isArray(s.attachments) && s.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {s.attachments.map((att: any, idx: number) =>
                              String(att.mimeType || '').startsWith('image/') && String(att.dataUrl || '').startsWith('data:') ? (
                                <a key={idx} href={att.dataUrl} download={att.name} className="block overflow-hidden rounded-lg border border-zinc-700">
                                  <img src={att.dataUrl} alt={att.name} className="h-16 w-24 object-cover" />
                                </a>
                              ) : (
                                <a
                                  key={idx}
                                  href={att.dataUrl}
                                  download={att.name}
                                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-emerald-300 hover:border-emerald-400"
                                >
                                  📎 {att.name}
                                </a>
                              )
                            )}
                          </div>
                        )}
                        {s.resolutionNote && (
                          <div className="rounded-xl bg-emerald-950/50 border border-emerald-800/60 px-3 py-2 text-xs text-emerald-200">
                            الرد المرسل: {s.resolutionNote}
                          </div>
                        )}
                        {s.status !== 'resolved' && (
                          <div className="flex gap-2 pt-1">
                            <input
                              type="text"
                              value={ticketNoteMap[s.id] || ''}
                              onChange={(e) => setTicketNoteMap((prev) => ({ ...prev, [s.id]: e.target.value }))}
                              placeholder="رسالة شكر أو ملاحظة لصاحب الاقتراح..."
                              className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                            />
                            <button
                              onClick={() => resolveReport(s.id)}
                              className="rounded-xl bg-emerald-700 hover:bg-emerald-600 px-3 py-1.5 text-xs text-white font-bold shrink-0"
                            >
                              تأكيد والرد
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                    {suggestions.length === 0 && <div className="text-xs text-zinc-500">لا توجد اقتراحات حالياً.</div>}
                  </div>
                </div>
                </div>
              </div>
            )}

            {/* TAB 9: SECURITY, AUDIT LOGS & BACKUPS */}
            {tab === 'security' && (
              <div className="space-y-6">
                {isOwner && (
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <form onSubmit={setupOwnerPin} className="space-y-3 rounded-2xl border border-amber-500/40 bg-[#121622] p-5">
                      <h3 className="flex items-center gap-2 font-bold text-amber-300">
                        <KeyRound className="h-4 w-4" />
                        <span>رمز المصادقة الإضافية للمالك الرئيسي (2nd Factor PIN)</span>
                      </h3>
                      {ownerPinConfigured && (
                        <input
                          type="password"
                          value={currentOwnerPin}
                          onChange={(e) => setCurrentOwnerPin(e.target.value)}
                          placeholder="الرمز الحالي..."
                          className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                        />
                      )}
                      <input
                        type="password"
                        value={newOwnerPin}
                        onChange={(e) => setNewOwnerPin(e.target.value)}
                        placeholder="الرمز الجديد (4 خانات فأكثر)..."
                        className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                      />
                      <button
                        type="submit"
                        className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950"
                      >
                        {ownerPinConfigured ? 'تحديث رمز المالك' : 'تفعيل رمز المالك الآن'}
                      </button>
                    </form>

                    <form onSubmit={setupOwnerEmailPassword} className="space-y-3 rounded-2xl border border-emerald-500/35 bg-[#121622] p-5">
                      <h3 className="flex items-center gap-2 font-bold text-emerald-300">
                        <Shield className="h-4 w-4" />
                        <span>كلمة مرور دخول المالك بالبريد الإلكتروني</span>
                      </h3>
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        تتيح لك الدخول الفوري بحساب المالك (<span className="font-mono-num" dir="ltr">alherbawy550@gmail.com</span>) عبر البريد وكلمة المرور دون الاعتماد على نافذة Google المنبثقة.
                      </p>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={newOwnerEmailPass}
                        onChange={(e) => setNewOwnerEmailPass(e.target.value)}
                        placeholder="كلمة مرور المالك (6 أحرف فأكثر)..."
                        className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                      />
                      <button
                        type="submit"
                        className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white"
                      >
                        حفظ كلمة مرور المالك
                      </button>
                    </form>

                    <div className="space-y-3 rounded-2xl border border-zinc-800 bg-[#121622] p-5">
                      <h3 className="flex items-center gap-2 font-bold text-amber-300">
                        <Database className="h-4 w-4" />
                        <span>النسخ الاحتياطي الكامل والاستعادة</span>
                      </h3>
                      <p className="text-xs text-zinc-400">
                        صدّر نسخة JSON كاملة من قاعدة بيانات المنصة والأدوار والمستخدمين أو استعدها مباشرة.
                      </p>
                      <div className="flex flex-wrap gap-3">
                        <button
                          onClick={downloadBackup}
                          className="flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-600"
                        >
                          <Download className="h-4 w-4" />
                          <span>تحميل نسخة احتياطية كاملة</span>
                        </button>
                        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-amber-500/50 bg-zinc-950 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-zinc-800">
                          <Upload className="h-4 w-4" />
                          <span>استعادة من ملف JSON</span>
                          <input type="file" accept=".json,application/json" onChange={handleRestoreFile} className="hidden" />
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="mb-3 font-bold text-amber-300">سجل التدقيق غير القابل للتعديل (Audit Logs)</h3>
                  <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-[#121622]">
                    <table className="w-full text-right text-xs">
                      <thead className="border-b border-zinc-800 bg-zinc-950 text-zinc-400">
                        <tr>
                          <th className="p-3.5">المنفذ</th>
                          <th className="p-3.5">الإجراء</th>
                          <th className="p-3.5">التفاصيل</th>
                          <th className="p-3.5">التوقيت</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800">
                        {auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="p-3.5 font-semibold">
                              {log.actorName} <span className="font-mono text-zinc-500">({log.actorAiId})</span>
                            </td>
                            <td className="p-3.5 text-amber-300">{log.action}</td>
                            <td className="p-3.5 text-zinc-300">{log.details}</td>
                            <td className="p-3.5 font-mono text-zinc-400">
                              {new Date(log.createdAt).toLocaleString('ar-EG')}
                            </td>
                          </tr>
                        ))}
                        {auditLogs.length === 0 && (
                          <tr>
                            <td colSpan={4} className="p-6 text-center text-zinc-500">لا توجد عمليات مسجلة بعد.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
