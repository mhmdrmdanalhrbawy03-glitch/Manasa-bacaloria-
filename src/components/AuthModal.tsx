import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { getGoogleAuthDiagnostics, registerWithEmail, signInWithEmail, signInWithGoogle } from '../firebase';
import { apiFetch, setSessionToken } from '../lib/api';
import { BAC_TRACKS, type RolePermissions, type UserProfile } from '../types';

export interface AuthPortalFormProps {
  onAuthenticated: (user: UserProfile, permissions: RolePermissions, ownerPinConfigured: boolean) => void;
  onDone?: () => void;
  embedded?: boolean;
}

export function AuthPortalForm({ onAuthenticated, onDone, embedded = false }: AuthPortalFormProps) {
  const [tab, setTab] = useState<'email' | 'ai_login' | 'ai_register'>('email');
  const [emailAction, setEmailAction] = useState<'login' | 'register'>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [aiId, setAiId] = useState('');
  const [pin, setPin] = useState('');
  const [emailDisplayName, setEmailDisplayName] = useState('');
  const [emailUsername, setEmailUsername] = useState('');
  const [aiDisplayName, setAiDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bacTrack, setBacTrack] = useState<string>(BAC_TRACKS[2]); // العلوم الفيزيائية

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [googleBlockedNotice, setGoogleBlockedNotice] = useState(false);
  const [successInfo, setSuccessInfo] = useState('');

  const googleDiag = getGoogleAuthDiagnostics();

  const finishAuth = (res: any) => {
    if (res?.sessionToken) {
      setSessionToken(res.sessionToken);
    }
    onAuthenticated(res.user, res.permissions || {}, Boolean(res.ownerPinConfigured));
    onDone?.();
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError('');
    setGoogleBlockedNotice(false);
    setSuccessInfo('');
    try {
      const token = await signInWithGoogle();
      const res = await apiFetch('/api/platform/auth/firebase-sync', {
        method: 'POST',
        body: JSON.stringify({ idToken: token }),
      });
      finishAuth(res);
    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('popup_closed') || msg.includes('popup-closed-by-user') || msg.includes('popup_failed_to_open') || msg.includes('popup-blocked')) {
        setError('تم إغلاق نافذة تسجيل الدخول أو حظرها من المتصفح. يمكنك إنشاء حساب أو الدخول فوراً بالبريد الإلكتروني أو نظام AI ID.');
      } else if (
        msg.includes('google_access_blocked') ||
        msg.includes('unauthorized-domain') ||
        msg.includes('redirect_uri_mismatch') ||
        msg.includes('origin_mismatch') ||
        msg.includes('access_denied') ||
        msg.includes('admin_policy') ||
        msg.includes('org_internal') ||
        msg.includes('google_unavailable') ||
        msg.includes('idpiframe')
      ) {
        setGoogleBlockedNotice(true);
      } else {
        setError(err?.message || 'تعذر إتمام الدخول عبر Google حالياً. يرجى استخدام البريد الإلكتروني أو AI ID.');
      }
    } finally {
      setLoading(false);
    }
  };

  const switchToEmailRegister = () => {
    setTab('email');
    setEmailAction('register');
    setGoogleBlockedNotice(false);
    setError('');
  };

  const linkClientFirebaseAccount = async (
    currentRes: any,
    fbEmail: string,
    fbPass: string,
    displayName: string,
    isNewSignup: boolean
  ) => {
    try {
      let fbToken = '';
      if (isNewSignup) {
        try {
          fbToken = await registerWithEmail(displayName, fbEmail, fbPass);
        } catch (fbErr: any) {
          if (String(fbErr?.code || '').includes('email-already-in-use')) {
            fbToken = await signInWithEmail(fbEmail, fbPass);
          }
        }
      } else {
        try {
          fbToken = await signInWithEmail(fbEmail, fbPass);
        } catch {
          try {
            fbToken = await registerWithEmail(displayName, fbEmail, fbPass);
          } catch {
            // Firebase email provider disabled or password mismatch on linked Google account
          }
        }
      }
      if (fbToken && currentRes?.user?.uid) {
        if (currentRes?.sessionToken) setSessionToken(currentRes.sessionToken);
        const linked = await apiFetch('/api/platform/auth/link-firebase-uid', {
          method: 'POST',
          body: JSON.stringify({ firebaseIdToken: fbToken }),
        }).catch(() => null);
        if (linked?.user) return linked;
      }
    } catch {
      // Non-fatal fallback: Express session remains active
    }
    return currentRes;
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setGoogleBlockedNotice(false);
    setSuccessInfo('');
    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = emailDisplayName.trim().replace(/\s+/g, ' ');
      let preFirebaseToken = '';

      if (emailAction === 'register' && cleanEmail !== 'alherbawy550@gmail.com') {
        try {
          preFirebaseToken = await registerWithEmail(cleanName, cleanEmail, password);
        } catch (fbErr: any) {
          if (String(fbErr?.code || '').includes('email-already-in-use')) {
            preFirebaseToken = await signInWithEmail(cleanEmail, password).catch(() => '');
          }
        }
      }

      const endpoint =
        emailAction === 'register'
          ? '/api/platform/auth/email-register'
          : '/api/platform/auth/email-login';

      const payload =
        emailAction === 'register'
          ? {
              displayName: cleanName,
              username: emailUsername.trim(),
              email: cleanEmail,
              password,
              bacTrack,
              firebaseIdToken: preFirebaseToken || undefined,
            }
          : { email: cleanEmail, password };

      let res: any = await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (emailAction === 'login' && cleanEmail !== 'alherbawy550@gmail.com' && password.length >= 6) {
        res = await linkClientFirebaseAccount(res, cleanEmail, password, res?.user?.displayName || cleanEmail.split('@')[0], false);
      }

      finishAuth(res);
    } catch (err: any) {
      setError(err?.message || 'تعذر إتمام العملية، تأكد من البيانات المدخلة.');
    } finally {
      setLoading(false);
    }
  };

  const handleAiIdLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setGoogleBlockedNotice(false);
    setSuccessInfo('');
    try {
      let res: any = await apiFetch('/api/platform/auth/ai-id-login', {
        method: 'POST',
        body: JSON.stringify({ aiId: aiId.trim(), pin: pin.trim() }),
      });
      if (res?.user?.aiId) {
        const aiEmail = `${String(res.user.aiId).toLowerCase()}@aiid.almanara.local`;
        const aiPass = `Manara#${String(res.user.aiId).toUpperCase()}#${pin.trim()}`;
        res = await linkClientFirebaseAccount(res, aiEmail, aiPass, res.user.displayName || res.user.aiId, false);
      }
      finishAuth(res);
    } catch (err: any) {
      setError(err?.message || 'معرّف AI ID أو رمز PIN غير صحيح.');
    } finally {
      setLoading(false);
    }
  };

  const handleAiIdRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setGoogleBlockedNotice(false);
    setSuccessInfo('');
    try {
      let res: any = await apiFetch('/api/platform/auth/ai-id-register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: aiDisplayName.trim().replace(/\s+/g, ' '),
          username: username.trim(),
          pin: pin.trim(),
          bacTrack,
        }),
      });
      if (res?.user?.aiId) {
        const aiEmail = `${String(res.user.aiId).toLowerCase()}@aiid.almanara.local`;
        const aiPass = `Manara#${String(res.user.aiId).toUpperCase()}#${pin.trim()}`;
        res = await linkClientFirebaseAccount(res, aiEmail, aiPass, res.user.displayName || res.user.aiId, true);
      }
      setSuccessInfo(`تم إصدار هويتك الرقمية بنجاح: ${res.user.aiId}`);
      setTimeout(() => finishAuth(res), 600);
    } catch (err: any) {
      setError(err?.message || 'تعذر إنشاء حساب AI ID.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {embedded && (
        <div className="flex items-center gap-3 pb-1">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-600 dark:text-amber-300">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold">دخول الطلاب والأساتذة</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              سجّل حسابك للوصول إلى الدروس، المكتبة، والاختبارات
            </p>
          </div>
        </div>
      )}

      {/* Main 3 Tabs */}
      <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-800 rounded-2xl text-xs font-bold">
        <button
          type="button"
          onClick={() => {
            setTab('email');
            setError('');
            setGoogleBlockedNotice(false);
          }}
          className={`py-2.5 rounded-xl transition-all ${
            tab === 'email'
              ? 'bg-white dark:bg-amber-400 text-slate-950 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          البريد / Google
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('ai_login');
            setError('');
            setGoogleBlockedNotice(false);
          }}
          className={`py-2.5 rounded-xl transition-all ${
            tab === 'ai_login'
              ? 'bg-white dark:bg-amber-400 text-slate-950 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          دخول AI ID
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('ai_register');
            setError('');
            setGoogleBlockedNotice(false);
          }}
          className={`py-2.5 rounded-xl transition-all ${
            tab === 'ai_register'
              ? 'bg-white dark:bg-amber-400 text-slate-950 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          حساب مستقل
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-xs leading-relaxed text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {googleBlockedNotice && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300/70 dark:border-amber-700/60 text-xs leading-relaxed text-amber-950 dark:text-amber-100 space-y-2.5">
          <div className="font-extrabold flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>تم حماية الجلسة من حظر Google OAuth على هذا النطاق</span>
          </div>
          <p className="text-[11px] opacity-90">
            ظهور رسالة «تم حظر إمكانية الوصول» من Google يحدث عندما لا يكون النطاق الحالي (
            <span className="font-mono-num" dir="ltr">
              {googleDiag.currentHost || 'النطاق المخصص'}
            </span>
            ) مضافاً في إعدادات Firebase / Google Cloud OAuth أو يكون تطبيق Google في وضع الاختبار.
          </p>
          <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">
            للمالك: يمكنك الدخول مباشرة عبر نموذج «تسجيل الدخول» أعلاه باستخدام بريدك مع كلمة مرور المالك أو رمز الأمان (PIN).
          </p>
          <button
            type="button"
            onClick={switchToEmailRegister}
            className="w-full py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs transition flex items-center justify-center gap-1.5"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>إنشاء حساب جديد بالبريد الإلكتروني فوراً (بدون حظر)</span>
          </button>
          <details className="pt-1 text-[11px] text-amber-900/90 dark:text-amber-200/90">
            <summary className="cursor-pointer font-bold hover:underline">
              لمالك المنصة: خطوات تفعيل زر Google المباشر على هذا النطاق
            </summary>
            <ol className="mt-2 space-y-1 list-decimal list-inside pr-1 opacity-90">
              <li>
                أضف النطاق <span className="font-mono-num" dir="ltr">{googleDiag.currentHost}</span> في Firebase Console → Authentication → Settings → Authorized domains.
              </li>
              <li>
                في Google Cloud Console → OAuth consent screen، حوّل الحالة إلى <strong>In Production</strong> وأضف{' '}
                <span className="font-mono-num" dir="ltr">{googleDiag.currentOrigin}</span> في Authorized JavaScript origins.
              </li>
            </ol>
          </details>
        </div>
      )}

      {successInfo && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successInfo}</span>
        </div>
      )}

      {/* TAB 1: EMAIL + PASSWORD + GOOGLE */}
      {tab === 'email' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => {
                setEmailAction('login');
                setError('');
                setGoogleBlockedNotice(false);
              }}
              className={`py-2 rounded-lg font-bold transition-colors ${
                emailAction === 'login'
                  ? 'bg-white dark:bg-[#173A6B] text-[#0A534D] dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => {
                setEmailAction('register');
                setError('');
                setGoogleBlockedNotice(false);
              }}
              className={`py-2 rounded-lg font-bold transition-colors ${
                emailAction === 'register'
                  ? 'bg-white dark:bg-emerald-700 text-emerald-700 dark:text-white shadow-sm'
                  : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}
            >
              إنشاء حساب جديد بالبريد
            </button>
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-3">
            {emailAction === 'register' && (
              <>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    dir="auto"
                    value={emailDisplayName}
                    onChange={(e) => setEmailDisplayName(e.target.value)}
                    placeholder="الاسم الكامل (مثل: محمد رمضان)"
                    className="w-full pr-10 pl-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-right bidi-safe focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <input
                  type="text"
                  dir="auto"
                  value={emailUsername}
                  onChange={(e) => setEmailUsername(e.target.value)}
                  placeholder="اسم المستخدم بالعربية أو الإنجليزية (اختياري)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-right bidi-safe focus:border-amber-500 focus:outline-none"
                />
                <div className="relative">
                  <GraduationCap className="w-4 h-4 text-slate-400 absolute right-3.5 top-3 pointer-events-none" />
                  <select
                    value={bacTrack}
                    onChange={(e) => setBacTrack(e.target.value)}
                    aria-label="مسلك الثانية باكالوريا"
                    className="w-full pr-10 pl-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-right focus:border-amber-500 focus:outline-none"
                  >
                    {BAC_TRACKS.map((tr) => (
                      <option key={tr} value={tr}>
                        الثانية باكالوريا — {tr}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@gmail.com"
                dir="ltr"
                className="w-full pr-10 pl-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-left focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
              <input
                type={showPass ? 'text' : 'password'}
                required
                minLength={emailAction === 'register' ? 6 : 4}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  email.trim().toLowerCase() === 'alherbawy550@gmail.com' && emailAction === 'login'
                    ? 'كلمة مرور المالك أو رمز الأمان (PIN)'
                    : 'كلمة المرور (6 أحرف فأكثر)'
                }
                className="w-full pr-10 pl-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm focus:border-amber-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute left-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                tabIndex={-1}
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {emailAction === 'login' && email.trim().toLowerCase() === 'alherbawy550@gmail.com' && (
              <div className="rounded-xl border border-amber-300/70 dark:border-amber-700/60 bg-amber-50/80 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                وضع المالك الرئيسي: أدخل كلمة مرور المالك أو رمز الأمان الإضافي (PIN) للدخول بصلاحيات النشر والإدارة الكاملة.
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-l from-[#11151B] to-[#173A6B] dark:from-amber-400 dark:to-amber-500 text-white dark:text-slate-950 font-bold text-sm flex items-center justify-center gap-2 hover:opacity-95 transition disabled:opacity-60 shadow-md"
            >
              {emailAction === 'register' ? <UserPlus className="w-4 h-4" /> : <KeyRound className="w-4 h-4" />}
              <span>
                {loading
                  ? 'جاري المعالجة والحفظ...'
                  : emailAction === 'register'
                  ? 'إنشاء الحساب والدخول للمنصة'
                  : 'تسجيل الدخول وحفظ الجلسة'}
              </span>
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            <span className="shrink mx-3 text-[11px] text-slate-400">أو المتابعة السريعة عبر</span>
            <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
          </div>

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-2 transition"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-amber-400" />
              <span>المتابعة بحساب Google</span>
            </button>
            {!googleDiag.isSandboxHost && !googleDiag.hasCustomClientId && (
              <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                إن ظهر قيد على Google، استخدم «إنشاء حساب جديد بالبريد» أعلاه ببريدك Gmail مباشرة.
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: AI ID + PIN LOGIN */}
      {tab === 'ai_login' && (
        <form onSubmit={handleAiIdLogin} className="space-y-3.5">
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            أدخل معرّف الهوية الرقمية (<span className="font-mono-num">MNR-XXXXXX</span>) ورمز PIN الشخصي للدخول واسترجاع جلساتك المحفوظة فوراً.
          </p>
          <input
            type="text"
            required
            value={aiId}
            onChange={(e) => setAiId(e.target.value)}
            placeholder="MNR-123456"
            dir="ltr"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-left font-mono-num focus:border-amber-500 focus:outline-none"
          />
          <input
            type="password"
            required
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="رمز الدخول الشخصي (PIN)"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm focus:border-amber-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-[#0D655E] hover:bg-[#0F766E] text-white font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
          >
            <KeyRound className="w-4 h-4" />
            <span>{loading ? 'جاري التحقق...' : 'تسجيل الدخول وحفظ الجلسة'}</span>
          </button>
        </form>
      )}

      {/* TAB 3: INDEPENDENT AI ID REGISTRATION */}
      {tab === 'ai_register' && (
        <form onSubmit={handleAiIdRegister} className="space-y-3">
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            أنشئ حساباً مستقلاً في منصة المنارة وسيتم إصدار بطاقة وهوية <span className="font-mono-num">AI ID</span> خاصة بك فوراً مع حفظ الجلسة.
          </p>
          <input
            type="text"
            required
            minLength={2}
            dir="auto"
            value={aiDisplayName}
            onChange={(e) => setAiDisplayName(e.target.value)}
            placeholder="الاسم الكامل (مثل: محمد رمضان)"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-right bidi-safe focus:border-emerald-500 focus:outline-none"
          />
          <input
            type="text"
            dir="auto"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="اسم المستخدم بالعربية أو الإنجليزية (اختياري)"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-right bidi-safe focus:border-emerald-500 focus:outline-none"
          />
          <select
            value={bacTrack}
            onChange={(e) => setBacTrack(e.target.value)}
            aria-label="مسلك الثانية باكالوريا"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-right focus:border-emerald-500 focus:outline-none"
          >
            {BAC_TRACKS.map((tr) => (
              <option key={tr} value={tr}>
                الثانية باكالوريا — {tr}
              </option>
            ))}
          </select>
          <input
            type="password"
            required
            minLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="عيّن رمز PIN للدخول (4 خانات فأكثر)"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
          >
            <UserPlus className="w-4 h-4" />
            <span>{loading ? 'جاري الإنشاء...' : 'إنشاء حساب وإصدار AI ID'}</span>
          </button>
        </form>
      )}
    </div>
  );
}

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserProfile, permissions: RolePermissions, ownerPinConfigured: boolean) => void;
}

export default function AuthModal({ isOpen, onClose, onAuthenticated }: AuthModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
      <div className="relative bg-white dark:bg-[#111622] border border-slate-200 dark:border-amber-500/25 rounded-3xl max-w-md w-full overflow-hidden shadow-2xl text-slate-900 dark:text-slate-100">
        <div className="h-1.5 w-full bg-gradient-to-l from-amber-400 via-emerald-600 to-blue-700" />

        <div className="p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-600 dark:text-amber-300">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold">بوابة الدخول والهوية الرقمية</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  حفظ تلقائي للجلسة · إصدار معرّف AI ID فوري
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <AuthPortalForm onAuthenticated={onAuthenticated} onDone={onClose} />
        </div>
      </div>
    </div>
  );
}
