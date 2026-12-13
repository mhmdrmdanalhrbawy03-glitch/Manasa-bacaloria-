import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Award, CheckCircle2, FileText, Globe, Lock, QrCode, Search, UserPlus, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { resolveAssetUrl } from '../lib/assets';
import type { UserProfile } from '../types';

interface DigitalCityModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile | null;
  initialTargetId?: string;
  onUserUpdated: (patch: Partial<UserProfile>) => void;
}

export default function DigitalCityModal({
  isOpen,
  onClose,
  currentUser,
  initialTargetId,
  onUserUpdated,
}: DigitalCityModalProps) {
  const [cityData, setCityData] = useState<any>(null);
  const [qrSvgUrl, setQrSvgUrl] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [directoryUsers, setDirectoryUsers] = useState<any[]>([]);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ displayName: '', username: '', bio: '', privacyLevel: 'public' });
  const [pinInput, setPinInput] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const targetId = initialTargetId || currentUser?.uid || '';

  const loadCity = (id: string) => {
    if (!id) return;
    apiFetch(`/api/platform/digital-city/${encodeURIComponent(id)}`)
      .then((res) => {
        setCityData(res);
        setEditForm({
          displayName: res.profile.displayName || '',
          username: res.profile.username || '',
          bio: res.profile.bio || '',
          privacyLevel: res.profile.privacyLevel || 'public',
        });
        QRCode.toDataURL(`ALMANARA-AIID:${res.profile.aiId}`, { width: 180, margin: 1 })
          .then(setQrSvgUrl)
          .catch(() => {});
      })
      .catch((err) => setStatusMsg(err.message));
  };

  useEffect(() => {
    if (!isOpen) return;
    if (targetId) loadCity(targetId);
    apiFetch('/api/platform/users/search?q=')
      .then((res) => setDirectoryUsers(res.users || []))
      .catch(() => {});
  }, [isOpen, targetId]);

  if (!isOpen) return null;

  const isSelf = currentUser && cityData?.profile?.uid === currentUser.uid;

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto text-slate-900 dark:text-slate-100">
        {/* Cover Image */}
        <div className="relative h-44 bg-slate-900">
          <img
            src={resolveAssetUrl(cityData?.profile?.coverUrl || '/src/assets/images/digital_city_cover_1797110255819.jpg')}
            alt="غلاف المدينة الرقمية"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-75"
          />
          <button
            onClick={onClose}
            className="absolute top-3 left-3 p-2 rounded-full bg-black/60 text-white hover:bg-black/80"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="absolute bottom-3 right-5 text-white">
            <div className="text-xs text-amber-300 font-semibold">المدينة الرقمية · المساحة الشخصية</div>
            <div className="text-xl font-bold flex items-center gap-2">
              <span dir="auto" className="bidi-safe">{cityData?.profile?.displayName || 'مستكشف المدينة الرقمية'}</span>
              {cityData?.profile?.isVerified && <CheckCircle2 className="w-4 h-4 text-sky-400" />}
            </div>
          </div>
        </div>

        <div className="p-6 space-y-6">
          {statusMsg && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-200 flex justify-between">
              <span>{statusMsg}</span>
              <button onClick={() => setStatusMsg('')}>إغلاق</button>
            </div>
          )}

          {/* Explorer Search */}
          <div className="flex flex-wrap items-center gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                apiFetch(`/api/platform/users/search?q=${encodeURIComponent(e.target.value)}`)
                  .then((r) => setDirectoryUsers(r.users || []))
                  .catch(() => {});
              }}
              placeholder="استكشف الأعضاء بالاسم أو AI ID..."
              className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-xs"
            />
            <div className="flex flex-wrap gap-1.5">
              {directoryUsers.slice(0, 5).map((u) => (
                <button
                  key={u.uid}
                  onClick={() => loadCity(u.uid)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs hover:bg-slate-200"
                >
                  {u.displayName} ({u.aiId})
                </button>
              ))}
            </div>
          </div>

          {cityData?.profile && (
            <div className="grid md:grid-cols-12 gap-6">
              {/* Identity, AI ID, QR Code & Privacy */}
              <div className="md:col-span-4 space-y-4">
                <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3 text-center">
                  <div className="text-xs text-slate-500">معرف المنصة الدائم</div>
                  <div className="text-lg font-bold font-code-ltr text-amber-600 dark:text-amber-400">{cityData.profile.aiId}</div>
                  <div className="text-xs text-slate-500">
                    <span dir="auto" className="bidi-safe font-semibold">@{cityData.profile.username}</span>
                    <span> · </span>
                    <span>{cityData.profile.roleName}</span>
                  </div>
                  {qrSvgUrl && (
                    <img src={qrSvgUrl} alt="رمز QR للحساب" className="w-36 h-36 mx-auto rounded-xl border border-slate-200 p-1 bg-white" />
                  )}
                  <div className="text-xs text-slate-600 dark:text-slate-300">{cityData.profile.bio}</div>

                  {!isSelf && currentUser && (
                    <div className="flex gap-2 pt-2">
                      <button
                        onClick={async () => {
                          await apiFetch('/api/platform/community/friends/request', {
                            method: 'POST',
                            body: JSON.stringify({ targetUid: cityData.profile.uid }),
                          });
                          setStatusMsg('تم إرسال طلب الصداقة / المتابعة.');
                        }}
                        className="flex-1 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        متابعة / صداقة
                      </button>
                      <button
                        onClick={async () => {
                          await apiFetch('/api/platform/community/friends/request', {
                            method: 'POST',
                            body: JSON.stringify({ targetUid: cityData.profile.uid, action: 'block' }),
                          });
                          setStatusMsg('تم حظر هذا الحساب.');
                        }}
                        className="px-3 py-2 rounded-xl bg-rose-100 text-rose-800 text-xs font-bold"
                      >
                        حظر
                      </button>
                    </div>
                  )}

                  {isSelf && (
                    <button
                      onClick={() => setEditing((v) => !v)}
                      className="w-full py-2 rounded-xl bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 text-xs font-bold"
                    >
                      {editing ? 'إلغاء التعديل' : 'تعديل الملف والخصوصية و PIN'}
                    </button>
                  )}
                </div>

                {isSelf && editing && (
                  <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                    <input
                      type="text"
                      dir="auto"
                      value={editForm.displayName}
                      onChange={(e) => setEditForm({ ...editForm, displayName: e.target.value })}
                      placeholder="الاسم الظاهر"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-right bidi-safe"
                    />
                    <input
                      type="text"
                      dir="auto"
                      value={editForm.username}
                      onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                      placeholder="اسم المستخدم"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent text-right bidi-safe"
                    />
                    <textarea
                      rows={2}
                      value={editForm.bio}
                      onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })}
                      placeholder="نبذة تعريفية..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
                    />
                    <select
                      value={editForm.privacyLevel}
                      onChange={(e) => setEditForm({ ...editForm, privacyLevel: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
                    >
                      <option value="public">الخصوصية: عام للجميع</option>
                      <option value="friends">الخصوصية: الأصدقاء فقط</option>
                      <option value="private">الخصوصية: خاص</option>
                    </select>
                    <button
                      onClick={async () => {
                        const res = await apiFetch('/api/platform/users/me', {
                          method: 'PATCH',
                          body: JSON.stringify(editForm),
                        });
                        onUserUpdated(res.user);
                        setEditing(false);
                        loadCity(currentUser!.uid);
                      }}
                      className="w-full py-2 rounded-lg bg-emerald-700 text-white font-bold"
                    >
                      حفظ التعديلات
                    </button>

                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                      <div className="font-bold">تعيين رمز PIN للدخول عبر AI ID</div>
                      <div className="flex gap-1.5">
                        <input
                          type="password"
                          value={pinInput}
                          onChange={(e) => setPinInput(e.target.value)}
                          placeholder="PIN (4+ خانات)"
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent"
                        />
                        <button
                          onClick={async () => {
                            await apiFetch('/api/platform/auth/set-pin', {
                              method: 'POST',
                              body: JSON.stringify({ pin: pinInput }),
                            });
                            setPinInput('');
                            setStatusMsg('تم حفظ رمز الدخول الخاص بـ AI ID.');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold"
                        >
                          حفظ
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Achievements, Certificates, Public Files & Posts */}
              <div className="md:col-span-8 space-y-5">
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                    <div className="text-2xl font-bold font-mono-num text-amber-600">{cityData.profile.points}</div>
                    <div className="text-xs text-slate-500">إجمالي النقاط</div>
                  </div>
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                    <div className="text-2xl font-bold font-mono-num">{cityData.profile.level}</div>
                    <div className="text-xs text-slate-500">المستوى العام</div>
                  </div>
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                    <div className="text-2xl font-bold font-mono-num">{cityData.profile.studyMinutes || 0}</div>
                    <div className="text-xs text-slate-500">دقائق المذاكرة</div>
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="font-bold text-sm flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-amber-600" />
                    الإنجازات والشارات والشهادات
                  </h3>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {(cityData.profile.badges || []).map((b: string, i: number) => (
                      <span key={i} className="px-3 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 font-semibold">
                        {b}
                      </span>
                    ))}
                    {(cityData.certificates || []).map((c: any) => (
                      <span key={c.id} className="px-3 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-emerald-800 dark:text-emerald-200 font-semibold">
                        {c.title} ({c.scoreText})
                      </span>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="font-bold text-sm flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-blue-600" />
                    الملفات العامة في المدينة الرقمية ({(cityData.files || []).length})
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-2 text-xs">
                    {(cityData.files || []).map((f: any) => (
                      <a
                        key={f.id}
                        href={String(f.downloadUrl || '').startsWith('data:') ? f.downloadUrl : `${f.downloadUrl}?download=1`}
                        download={f.fileName || f.title}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-amber-500 flex items-center justify-between"
                      >
                        <span className="font-semibold truncate">{f.title}</span>
                        <span className="text-slate-400 font-mono-num">{(f.sizeBytes / 1024).toFixed(0)} KB</span>
                      </a>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="font-bold text-sm">المشاركات ({(cityData.posts || []).length})</h3>
                  <div className="space-y-2 text-xs">
                    {(cityData.posts || []).map((p: any) => (
                      <div key={p.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                        {p.content}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
