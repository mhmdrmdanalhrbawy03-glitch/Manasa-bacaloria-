import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { signInWithGoogle } from '../firebase';
import { apiFetch, setSessionToken } from '../lib/api';
import type { RolePermissions, UserProfile } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserProfile, permissions: RolePermissions, ownerPinConfigured: boolean) => void;
}

export default function AuthModal({ isOpen, onClose, onAuthenticated }: AuthModalProps) {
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

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successInfo, setSuccessInfo] = useState('');

  if (!isOpen) return null;

  const finishAuth = (res: any) => {
    if (res?.sessionToken) {
      setSessionToken(res.sessionToken);
    }
    onAuthenticated(res.user, res.permissions || {}, Boolean(res.ownerPinConfigured));
    onClose();
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError('');
    setSuccessInfo('');
    try {
      const idToken = await signInWithGoogle();
      const res = await apiFetch('/api/platform/auth/firebase-sync', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      finishAuth(res);
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('unauthorized-domain')) {
        setError('تسجيل الدخول عبر Google مقيد مؤقتاً على هذا النطاق. استخدم البريد الإلكتروني وكلمة المرور أو نظام AI ID أدناه لحفظ جلستك فوراً.');
      } else if (msg.includes('popup-closed-by-user') || msg.includes('popup-blocked')) {
        setError('تم إغلاق أو حظر نافذة Google المنبثقة. يمكنك تسجيل الدخول بالبريد الإلكتروني وكلمة المرور مباشرة.');
      } else {
        setError(msg || 'تعذر تسجيل الدخول عبر Google.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccessInfo('');
    try {
      const endpoint =
        emailAction === 'register'
          ? '/api/platform/auth/email-register'
          : '/api/platform/auth/email-login';

      const payload =
        emailAction === 'register'
          ? {
              displayName: emailDisplayName.trim().replace(/\s+/g, ' '),
              username: emailUsername.trim(),
              email: email.trim(),
              password,
            }
          : { email: email.trim(), password };

      const res = await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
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
    setSuccessInfo('');
    try {
      const res = await apiFetch('/api/platform/auth/ai-id-login', {
        method: 'POST',
        body: JSON.stringify({ aiId: aiId.trim(), pin: pin.trim() }),
      });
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
    setSuccessInfo('');
    try {
      const res = await apiFetch('/api/platform/auth/ai-id-register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: aiDisplayName.trim().replace(/\s+/g, ' '),
          username: username.trim(),
          pin: pin.trim(),
        }),
      });
      setSuccessInfo(`تم إصدار هويتك الرقمية بنجاح: ${res.user.aiId}`);
      setTimeout(() => finishAuth(res), 600);
    } catch (err: any) {
      setError(err?.message || 'تعذر إنشاء حساب AI ID.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
      <div className="relative bg-white dark:bg-[#111622] border border-slate-200 dark:border-amber-500/25 rounded-3xl max-w-md w-full overflow-hidden shadow-2xl text-slate-900 dark:text-slate-100">
        {/* Luxury Top Accent Bar */}
        <div className="h-1.5 w-full bg-gradient-to-l from-amber-400 via-emerald-600 to-blue-700" />

        <div className="p-6 space-y-5">
          {/* Header */}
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

          {/* Main 3 Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-800 rounded-2xl text-xs font-bold">
            <button
              type="button"
              onClick={() => { setTab('email'); setError(''); }}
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
              onClick={() => { setTab('ai_login'); setError(''); }}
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
              onClick={() => { setTab('ai_register'); setError(''); }}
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

          {successInfo && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successInfo}</span>
            </div>
          )}

          {/* TAB 1: EMAIL + PASSWORD + GOOGLE */}
          {tab === 'email' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2 text-xs">
                <button
                  type="button"
                  onClick={() => { setEmailAction('login'); setError(''); }}
                  className={`pb-1 font-bold transition-colors ${
                    emailAction === 'login'
                      ? 'text-blue-700 dark:text-amber-300 border-b-2 border-blue-700 dark:border-amber-400'
                      : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                  }`}
                >
                  تسجيل الدخول بحساب قائم
                </button>
                <button
                  type="button"
                  onClick={() => { setEmailAction('register'); setError(''); }}
                  className={`pb-1 font-bold transition-colors ${
                    emailAction === 'register'
                      ? 'text-emerald-700 dark:text-amber-300 border-b-2 border-emerald-700 dark:border-amber-400'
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
                  </>
                )}

                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    dir="ltr"
                    className="w-full pr-10 pl-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-sm text-left focus:border-amber-500 focus:outline-none"
                  />
                </div>

                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="كلمة المرور (6 أحرف فأكثر)"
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

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-gradient-to-l from-[#0B1F3A] to-[#173A6B] dark:from-amber-400 dark:to-amber-500 text-white dark:text-slate-950 font-bold text-sm flex items-center justify-center gap-2 hover:opacity-95 transition disabled:opacity-60 shadow-md"
                >
                  {emailAction === 'register' ? <UserPlus className="w-4 h-4" /> : <KeyRound className="w-4 h-4" />}
                  <span>
                    {loading
                      ? 'جاري المعالجة والحفظ...'
                      : emailAction === 'register'
                      ? 'إنشاء الحساب وحفظ تسجيل الدخول'
                      : 'تسجيل الدخول وحفظ الجلسة'}
                  </span>
                </button>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                <span className="shrink mx-3 text-[11px] text-slate-400">أو المتابعة السريعة عبر</span>
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={loading}
                className="w-full py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold text-xs flex items-center justify-center gap-2 transition"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-amber-400" />
                <span>المتابعة بحساب Google (يشمل تفعيل OWNER تلقائياً)</span>
              </button>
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
                className="w-full py-3 rounded-xl bg-blue-700 hover:bg-blue-600 text-white font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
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
      </div>
    </div>
  );
}
