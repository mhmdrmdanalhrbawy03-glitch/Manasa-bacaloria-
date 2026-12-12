import { useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  Bot,
  Check,
  Crown,
  Database,
  Download,
  Flag,
  KeyRound,
  LayoutGrid,
  Plus,
  Shield,
  Sliders,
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
}

type AdminTab = 'kpis' | 'roles' | 'users' | 'sections' | 'ai' | 'quran_admin' | 'reports' | 'security';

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
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [ownerPinConfigured, setOwnerPinConfigured] = useState(false);

  // Secondary PIN input for sensitive OWNER actions
  const [ownerPinInput, setOwnerPinInput] = useState('');
  const [newOwnerPin, setNewOwnerPin] = useState('');
  const [currentOwnerPin, setCurrentOwnerPin] = useState('');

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
      const data = await apiFetch<any>('/api/platform/admin/dashboard');
      setMetrics(data.metrics || {});
      setUsersList(data.users || []);
      setRolesList(data.roles || []);
      setReports(data.reports || []);
      setSuggestions(data.suggestions || []);
      setAuditLogs(data.auditLogs || []);
      setOwnerPinConfigured(Boolean(data.ownerPinConfigured));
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
      const res = await apiFetch<any>(`/api/platform/admin/reports/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ note: 'تمت المراجعة والاعتماد من الإدارة' }),
      });
      setReports((prev) => prev.map((r) => (r.id === id ? res.item : r)));
      setSuggestions((prev) => prev.map((s) => (s.id === id ? res.item : s)));
      setNotice('تم تحديث حالة البلاغ/الاقتراح.');
    } catch (e: any) {
      setError(e.message);
    }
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5 backdrop-blur-sm">
      <div className="flex h-[92vh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-amber-500/40 bg-zinc-950 text-zinc-100 shadow-2xl">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-900 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <Crown className="h-6 w-6 text-amber-400" />
            <div>
              <h2 className="text-lg font-bold text-amber-300">
                لوحة السيطرة العليا والإدارة ({user?.roleName})
              </h2>
              <p className="text-xs text-zinc-400">
                {isOwner
                  ? 'صلاحيات المالك الرئيسي المطلقة (Tier 1) — التحكم الكامل في المنصة والمشرفين والنسخ الاحتياطي'
                  : 'لوحة الإدارة المحددة وفق درجة الإشراف المعتمدة'}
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
                className="w-48 rounded-lg border border-amber-500/40 bg-zinc-950 px-3 py-1.5 text-xs text-amber-200 placeholder:text-zinc-500"
              />
            )}
            <button
              onClick={onClose}
              className="rounded-lg border border-zinc-700 p-2 text-zinc-300 hover:bg-zinc-800"
              aria-label="إغلاق لوحة الإدارة"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto border-b border-zinc-800 bg-zinc-900/60 px-5 py-2.5">
          {[
            { id: 'kpis', label: 'المؤشرات المباشرة', icon: Activity, show: true },
            { id: 'roles', label: 'الدرجات الـ10 وبناء الأدوار', icon: Shield, show: true },
            { id: 'users', label: 'إدارة المستخدمين والمشرفين', icon: Users, show: permissions.canManageUsers || isOwner },
            { id: 'sections', label: 'الأقسام والصفحات والهوية', icon: LayoutGrid, show: permissions.canManageSections || permissions.canEditUI || isOwner },
            { id: 'ai', label: 'التحكم في الذكاء الاصطناعي', icon: Bot, show: permissions.canManageAI || isOwner },
            { id: 'quran_admin', label: 'إضافات القرآن الكريم', icon: BookOpen, show: permissions.canAddReciters || permissions.canAddSurahs || isOwner },
            { id: 'reports', label: 'البلاغات والاقتراحات', icon: Flag, show: permissions.canReviewReports || isOwner },
            { id: 'security', label: 'الأمان والسجلات والنسخ الاحتياطي', icon: KeyRound, show: permissions.canViewAuditLogs || permissions.canManageBackups || isOwner },
          ]
            .filter((t) => t.show)
            .map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id as AdminTab)}
                  className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                    active
                      ? 'bg-amber-500 text-zinc-950'
                      : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </div>

        {error && (
          <div className="mx-5 mt-3 rounded-lg border border-rose-700 bg-rose-950/70 px-4 py-2 text-sm text-rose-200">
            {error}
          </div>
        )}
        {notice && (
          <div className="mx-5 mt-3 flex items-center justify-between rounded-lg border border-emerald-700 bg-emerald-950/70 px-4 py-2 text-sm text-emerald-200">
            <span>{notice}</span>
            <button onClick={() => setNotice('')} className="text-xs underline">إخفاء</button>
          </div>
        )}

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading && <div className="py-8 text-center text-sm text-zinc-400">جاري تحميل لوحة التحكم...</div>}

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
                  { label: 'طلبات AI اليوم', value: metrics.todayAiCalls ?? 0 },
                ].map((kpi) => (
                  <div key={kpi.label} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                    <div className="text-xs text-zinc-400">{kpi.label}</div>
                    <div className="mt-2 font-mono text-2xl font-bold text-amber-400 tabular-nums">
                      {kpi.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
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
                    <div key={role.id} className="rounded-xl border border-zinc-800 bg-zinc-900 p-3.5">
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
                <form onSubmit={createCustomRole} className="space-y-4 rounded-xl border border-amber-500/30 bg-zinc-900 p-4">
                  <h3 className="flex items-center gap-2 font-bold text-amber-300">
                    <Plus className="h-4 w-4" />
                    <span>بناء درجة إشراف مخصصة (مثل: مشرف القرآن)</span>
                  </h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      value={roleName}
                      onChange={(e) => setRoleName(e.target.value)}
                      placeholder="اسم الدرجة (مثال: مشرف القرآن)"
                      className="sm:col-span-2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      min={2}
                      max={10}
                      value={roleTier}
                      onChange={(e) => setRoleTier(Number(e.target.value))}
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                    />
                  </div>
                  <input
                    value={roleDesc}
                    onChange={(e) => setRoleDesc(e.target.value)}
                    placeholder="وصف الدور..."
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                  />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {PERMISSION_LABELS.map((perm) => (
                      <label key={perm.key} className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs cursor-pointer">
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
                    className="w-full rounded-lg bg-amber-500 py-2.5 text-sm font-bold text-zinc-950 hover:bg-amber-400"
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
                  className="w-72 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-2.5">
                {filteredUsers.map((u) => {
                  const isTargetOwner = u.tier === 1;
                  return (
                    <div key={u.uid} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900 p-3.5">
                      <div>
                        <div className="flex items-center gap-2 font-bold">
                          <span>{u.displayName}</span>
                          {isTargetOwner && <Crown className="h-4 w-4 text-amber-400" />}
                          {u.isVerified && <Check className="h-4 w-4 text-emerald-400" />}
                        </div>
                        <div className="mt-0.5 text-xs text-zinc-400 font-mono">
                          {u.aiId} · {u.roleName} · {u.email || 'AI ID'} · {u.points} نقطة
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
                              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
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
                            className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                              u.isTeacher ? 'border-blue-500 bg-blue-950 text-blue-200' : 'border-zinc-700 text-zinc-300'
                            }`}
                          >
                            {u.isTeacher ? 'معلم معتمد ✓' : 'ترقية كمعلم'}
                          </button>

                          <button
                            onClick={() => manageUser(u.uid, { isVerified: !u.isVerified })}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                              u.isVerified ? 'border-emerald-500 bg-emerald-950 text-emerald-200' : 'border-zinc-700 text-zinc-300'
                            }`}
                          >
                            {u.isVerified ? 'موثق ✓' : 'توثيق'}
                          </button>

                          <button
                            onClick={() => manageUser(u.uid, { isSuspended: !u.isSuspended })}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs ${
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

          {/* TAB 4: SECTIONS, PAGES, THEME, ANNOUNCEMENTS, LINKS */}
          {tab === 'sections' && (
            <div className="space-y-6">
              {/* Sections Order & Visibility */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                <h3 className="mb-3 font-bold text-amber-300">الأقسام الأربعة الرئيسية (الترتيب والتفعيل والألوان)</h3>
                <div className="space-y-3">
                  {draftConfig.sections.map((sec, idx) => (
                    <div key={sec.id} className="grid grid-cols-1 items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-950 p-3 sm:grid-cols-6">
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
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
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
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                    >
                      <option value="Cairo">Cairo (حديث وواضح)</option>
                      <option value="Amiri">Amiri (كلاسيكي أصيل)</option>
                    </select>
                  </div>
                </div>
                <button
                  onClick={() => saveConfig(draftConfig, true)}
                  className="mt-4 rounded-lg bg-amber-500 px-5 py-2 text-sm font-bold text-zinc-950 hover:bg-amber-400"
                >
                  حفظ ونشر تغييرات الأقسام والتصميم
                </button>
              </div>

              {/* Custom Pages + Announcements + External Links */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                  <h3 className="font-bold text-amber-300">إنشاء صفحة مخصصة للمنصة</h3>
                  <input
                    value={newPageTitle}
                    onChange={(e) => setNewPageTitle(e.target.value)}
                    placeholder="عنوان الصفحة..."
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                  />
                  <input
                    value={newPageSlug}
                    onChange={(e) => setNewPageSlug(e.target.value)}
                    placeholder="المسار (slug مثل: rules)"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                  />
                  <textarea
                    value={newPageContent}
                    onChange={(e) => setNewPageContent(e.target.value)}
                    rows={3}
                    placeholder="محتوى الصفحة..."
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-sm"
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
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
                  >
                    إضافة الصفحة
                  </button>
                </div>

                <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                  <h3 className="font-bold text-amber-300">نشر إعلان عام أو فعالية أو رابط خارجي</h3>
                  <input
                    value={newAnnTitle}
                    onChange={(e) => setNewAnnTitle(e.target.value)}
                    placeholder="عنوان الإعلان العام..."
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                  />
                  <input
                    value={newAnnBody}
                    onChange={(e) => setNewAnnBody(e.target.value)}
                    placeholder="نص الإعلان..."
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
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
                    className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950"
                  >
                    نشر الإعلان
                  </button>

                  <div className="grid grid-cols-2 gap-2 border-t border-zinc-800 pt-3">
                    <input
                      value={newEventTitle}
                      onChange={(e) => setNewEventTitle(e.target.value)}
                      placeholder="عنوان الفعالية..."
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="date"
                      value={newEventDate}
                      onChange={(e) => setNewEventDate(e.target.value)}
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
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
                    className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs"
                  >
                    إضافة فعالية
                  </button>

                  <div className="grid grid-cols-2 gap-2 border-t border-zinc-800 pt-3">
                    <input
                      value={newLinkTitle}
                      onChange={(e) => setNewLinkTitle(e.target.value)}
                      placeholder="اسم رابط خارجي..."
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      value={newLinkUrl}
                      onChange={(e) => setNewLinkUrl(e.target.value)}
                      placeholder="https://..."
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs"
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
                    className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs"
                  >
                    إضافة رابط خارجي
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: AI CONTROLS */}
          {tab === 'ai' && (
            <div className="mx-auto max-w-2xl space-y-4 rounded-xl border border-zinc-800 bg-zinc-900 p-5">
              <h3 className="flex items-center gap-2 font-bold text-amber-300">
                <Sliders className="h-5 w-5" />
                <span>التحكم المركزي في الذكاء الاصطناعي</span>
              </h3>
              <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-sm">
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
              <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-sm">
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
              <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-sm">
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
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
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
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-sm"
                />
              </div>
              <button
                onClick={() => saveConfig(draftConfig, false)}
                className="rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-bold text-zinc-950 hover:bg-amber-400"
              >
                حفظ إعدادات الذكاء الاصطناعي
              </button>
            </div>
          )}

          {/* TAB 6: QURAN ADMIN ADDITIONS */}
          {tab === 'quran_admin' && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                <h3 className="font-bold text-amber-300">إضافة قارئ جديد لمكتبة القرآن</h3>
                <input
                  value={reciterName}
                  onChange={(e) => setReciterName(e.target.value)}
                  placeholder="اسم القارئ..."
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                />
                <input
                  value={reciterRiwayah}
                  onChange={(e) => setReciterRiwayah(e.target.value)}
                  placeholder="الرواية (مثال: ورش عن نافع)"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                />
                <input
                  value={reciterUrl}
                  onChange={(e) => setReciterUrl(e.target.value)}
                  placeholder="رابط خادم السور الصوتي (اختياري)"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                />
                <button
                  onClick={() => addQuranContent('reciter')}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
                >
                  إضافة القارئ
                </button>
              </div>

              <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                <h3 className="font-bold text-amber-300">إضافة ملاحظة علمية لسورة</h3>
                <input
                  type="number"
                  min={1}
                  max={114}
                  value={surahNoteNum}
                  onChange={(e) => setSurahNoteNum(Number(e.target.value))}
                  placeholder="رقم السورة (1 - 114)"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                />
                <textarea
                  rows={3}
                  value={surahNoteText}
                  onChange={(e) => setSurahNoteText(e.target.value)}
                  placeholder="ملاحظة أو لطيفة علمية عن السورة..."
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-sm"
                />
                <button
                  onClick={() => addQuranContent('surah_note')}
                  className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950"
                >
                  نشر الملاحظة
                </button>
              </div>
            </div>
          )}

          {/* TAB 7: REPORTS & SUGGESTIONS */}
          {tab === 'reports' && (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div>
                <h3 className="mb-3 font-bold text-rose-300">البلاغات ({reports.length})</h3>
                <div className="space-y-2.5">
                  {reports.map((r) => (
                    <div key={r.id} className="rounded-xl border border-zinc-800 bg-zinc-900 p-3.5 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-bold">{r.reporterName} ({r.reporterAiId})</span>
                        <span className="text-xs text-amber-400">{r.status === 'resolved' ? 'تمت المعالجة' : 'مفتوح'}</span>
                      </div>
                      <p className="mt-2 text-xs text-zinc-300">{r.reason}</p>
                      {r.status !== 'resolved' && (
                        <button
                          onClick={() => resolveReport(r.id)}
                          className="mt-2.5 rounded-lg bg-emerald-700 px-3 py-1 text-xs text-white"
                        >
                          اعتماد وحل البلاغ
                        </button>
                      )}
                    </div>
                  ))}
                  {reports.length === 0 && <div className="text-xs text-zinc-500">لا توجد بلاغات مسجلة.</div>}
                </div>
              </div>

              <div>
                <h3 className="mb-3 font-bold text-emerald-300">اقتراحات التطوير ({suggestions.length})</h3>
                <div className="space-y-2.5">
                  {suggestions.map((s) => (
                    <div key={s.id} className="rounded-xl border border-zinc-800 bg-zinc-900 p-3.5 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-bold">{s.reporterName}</span>
                        <span className="text-xs text-emerald-400">{s.status === 'resolved' ? 'تم الاعتماد' : 'قيد المراجعة'}</span>
                      </div>
                      <p className="mt-2 text-xs text-zinc-300">{s.reason}</p>
                      {s.status !== 'resolved' && (
                        <button
                          onClick={() => resolveReport(s.id)}
                          className="mt-2.5 rounded-lg bg-emerald-700 px-3 py-1 text-xs text-white"
                        >
                          تأكيد الاستلام
                        </button>
                      )}
                    </div>
                  ))}
                  {suggestions.length === 0 && <div className="text-xs text-zinc-500">لا توجد اقتراحات حالياً.</div>}
                </div>
              </div>
            </div>
          )}

          {/* TAB 8: SECURITY, AUDIT LOGS & BACKUPS */}
          {tab === 'security' && (
            <div className="space-y-6">
              {isOwner && (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <form onSubmit={setupOwnerPin} className="space-y-3 rounded-xl border border-amber-500/40 bg-zinc-900 p-4">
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
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                      />
                    )}
                    <input
                      type="password"
                      value={newOwnerPin}
                      onChange={(e) => setNewOwnerPin(e.target.value)}
                      placeholder="الرمز الجديد (4 خانات فأكثر)..."
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950"
                    >
                      {ownerPinConfigured ? 'تحديث رمز المالك' : 'تفعيل رمز المالك الآن'}
                    </button>
                  </form>

                  <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4">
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
                        className="flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-600"
                      >
                        <Download className="h-4 w-4" />
                        <span>تحميل نسخة احتياطية كاملة</span>
                      </button>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-500/50 bg-zinc-950 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-zinc-800">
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
                <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900">
                  <table className="w-full text-right text-xs">
                    <thead className="border-b border-zinc-800 bg-zinc-950 text-zinc-400">
                      <tr>
                        <th className="p-3">المنفذ</th>
                        <th className="p-3">الإجراء</th>
                        <th className="p-3">التفاصيل</th>
                        <th className="p-3">التوقيت</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800">
                      {auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="p-3 font-semibold">
                            {log.actorName} <span className="font-mono text-zinc-500">({log.actorAiId})</span>
                          </td>
                          <td className="p-3 text-amber-300">{log.action}</td>
                          <td className="p-3 text-zinc-300">{log.details}</td>
                          <td className="p-3 font-mono text-zinc-400">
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
  );
}
