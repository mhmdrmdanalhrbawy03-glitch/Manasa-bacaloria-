import React, { useState } from 'react';
import { KeyRound, ShieldCheck, UserPlus, X } from 'lucide-react';
import { signInWithGoogle } from '../firebase';
import { apiFetch, setSessionToken } from '../lib/api';
import type { RolePermissions, UserProfile } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserProfile, permissions: RolePermissions, ownerPinConfigured: boolean) => void;
}

export default function AuthModal({ isOpen, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'google' | 'ai_login' | 'ai_register'>('google');
  const [aiId, setAiId] = useState('');
  const [pin, setPin] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError('');
    try {
      const idToken = await signInWithGoogle();
      const res = await apiFetch('/api/platform/auth/firebase-sync', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      setSessionToken(res.sessionToken);
      onAuthenticated(res.user, res.permissions, Boolean(res.ownerPinConfigured));
      onClose();
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('unauthorized-domain')) {
        setError('هذا النطاق غير مضاف في النطاقات المصرح بها في Firebase Auth حالياً. يمكنك الدخول فوراً عبر تبويب «دخول بـ AI ID» (معرّف المالك الافتراضي: MNR-OWNER1 والرمز: 1234 على النسخة الساكنة) أو إنشاء حساب مستقل.');
      } else {
        setError(msg || 'تعذر تسجيل الدخول عبر Google.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAiIdLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/platform/auth/ai-id-login', {
        method: 'POST',
        body: JSON.stringify({ aiId, pin }),
      });
      setSessionToken(res.sessionToken);
      onAuthenticated(res.user, res.permissions, Boolean(res.ownerPinConfigured));
      onClose();
    } catch (err: any) {
      setError(err?.message || 'بيانات الدخول غير صحيحة.');
    } finally {
      setLoading(false);
    }
  };

  const handleAiIdRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/platform/auth/ai-id-register', {
        method: 'POST',
        body: JSON.stringify({ displayName, username, pin }),
      });
      setSessionToken(res.sessionToken);
      onAuthenticated(res.user, res.permissions, false);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'تعذر إنشاء الحساب.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-5 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">بوابة الحسابات و AI ID</h2>
            <p className="text-xs text-slate-500">سجل دخولك لحفظ تقدمك واستلام معرّف AI ID ورمز QR الخاص بك</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-semibold">
          <button
            onClick={() => { setMode('google'); setError(''); }}
            className={`py-2 rounded-lg ${mode === 'google' ? 'bg-white dark:bg-slate-950 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
          >
            Google / المالك
          </button>
          <button
            onClick={() => { setMode('ai_login'); setError(''); }}
            className={`py-2 rounded-lg ${mode === 'ai_login' ? 'bg-white dark:bg-slate-950 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
          >
            دخول بـ AI ID
          </button>
          <button
            onClick={() => { setMode('ai_register'); setError(''); }}
            className={`py-2 rounded-lg ${mode === 'ai_register' ? 'bg-white dark:bg-slate-950 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
          >
            حساب مستقل
          </button>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200">{error}</div>}

        {mode === 'google' && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              تسجيل الدخول الآمن عبر حساب Google يمنحك مزامنة سحابية مع قاعدة البيانات. حساب المالك الرئيسي (<span className="font-mono-num">OWNER</span>) يتم تفعيله تلقائياً بالبريد المعتمد.
            </p>
            <button
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full py-3 rounded-xl bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 font-bold text-sm flex items-center justify-center gap-2 hover:opacity-90"
            >
              <ShieldCheck className="w-4 h-4" />
              {loading ? 'جاري المصادقة...' : 'المتابعة عبر Google'}
            </button>
          </div>
        )}

        {mode === 'ai_login' && (
          <form onSubmit={handleAiIdLogin} className="space-y-3">
            <input
              type="text"
              required
              value={aiId}
              onChange={(e) => setAiId(e.target.value)}
              placeholder="معرف AI ID (مثال: MNR-123456)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm font-mono-num"
            />
            <input
              type="password"
              required
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="رمز الدخول الشخصي (PIN)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              {loading ? 'جاري التحقق...' : 'تسجيل الدخول بواسطة AI ID'}
            </button>
          </form>
        )}

        {mode === 'ai_register' && (
          <form onSubmit={handleAiIdRegister} className="space-y-3">
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="الاسم الكامل"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
            />
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="اسم المستخدم الفريد (بالإنجليزية مثل ahmad_99)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm font-mono-num"
            />
            <input
              type="password"
              required
              minLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="عيّن رمز PIN للدخول (4 خانات فأكثر)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2"
            >
              <UserPlus className="w-4 h-4" />
              {loading ? 'جاري الإنشاء...' : 'إنشاء حساب وإصدار AI ID'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
