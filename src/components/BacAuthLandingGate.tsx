import React from 'react';
import {
  Atom,
  Award,
  BookOpen,
  Calculator,
  FileText,
  GraduationCap,
  Lock,
  Microscope,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
  Video,
} from 'lucide-react';
import heroBannerImg from '../assets/images/hero_bac_platform_1797254822646.jpg';
import sciencesCoverImg from '../assets/images/cover_bac_sciences_1797254821952.jpg';
import svtEconCoverImg from '../assets/images/cover_bac_svt_econ_1797254823906.jpg';
import { AuthPortalForm } from './AuthModal';
import type { RolePermissions, UserProfile } from '../types';

interface BacAuthLandingGateProps {
  platformName: string;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onAuthenticated: (user: UserProfile, permissions: RolePermissions, ownerPinConfigured: boolean) => void;
}

const TRACK_CARDS = [
  {
    title: 'العلوم الرياضية أ و ب',
    desc: 'التحليل، الجبر، البنيات، الفيزياء والكيمياء المتقدمة والوطنيات المصححة.',
    icon: Calculator,
    accent: 'text-amber-500',
  },
  {
    title: 'العلوم الفيزيائية',
    desc: 'الميكانيك، الكهرباء، الموجات، النووي، والكيمياء العضوية والتحليلية.',
    icon: Atom,
    accent: 'text-sky-500',
  },
  {
    title: 'علوم الحياة والأرض (SVT)',
    desc: 'الاستهلاك الطاقي، الوراثة البشرية، المناعة، والجيولوجيا التطبيقية.',
    icon: Microscope,
    accent: 'text-emerald-500',
  },
  {
    title: 'العلوم الاقتصادية والآداب',
    desc: 'الاقتصاد الكلي، المحاسبة، الفلسفة، اللغة العربية، والاجتماعيات.',
    icon: TrendingUp,
    accent: 'text-indigo-500',
  },
];

const PLATFORM_FEATURES = [
  {
    title: 'دروس مرئية مؤمّنة بعلامة مائية',
    desc: 'مشغل فيديو احترافي يدعم سرعة التشغيل، الإشارات الزمنية، والروابط المباشرة.',
    icon: Video,
  },
  {
    title: 'مكتبة ملفات وفروض بلا حدود',
    desc: 'ارفع أو أضف روابط الدروس والملخصات والصور التوضيحية مع أغلفة مخصصة.',
    icon: FileText,
  },
  {
    title: 'مصحف وقسم تربية إسلامية متكامل',
    desc: 'تلاوات وتدبر السور، حفظ الآيات، وأدوات مراجعة هادئة للطالب المسلم.',
    icon: BookOpen,
  },
  {
    title: 'أمان مشدد وهوية AI ID مستقلة',
    desc: 'تشفير الجلسات، حماية البيانات، ومساعد ذكي مخصص لأسئلة الثانية باكالوريا.',
    icon: ShieldCheck,
  },
];

export default function BacAuthLandingGate({
  platformName,
  darkMode,
  onToggleDarkMode,
  onAuthenticated,
}: BacAuthLandingGateProps) {
  const scrollToAuth = () => {
    document.getElementById('auth-portal')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors duration-300 ${
        darkMode ? 'bg-[#071224] text-slate-100' : 'bg-[#F8FAFC] text-[#0B1F3A]'
      }`}
    >
      {/* Top Bar */}
      <header
        className={`sticky top-0 z-30 h-16 border-b backdrop-blur-xl ${
          darkMode
            ? 'border-slate-800/90 bg-[#071224]/90 text-slate-100'
            : 'border-slate-200 bg-white/95 text-[#0B1F3A]'
        }`}
      >
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/50 bg-gradient-to-br from-amber-400/25 to-amber-600/10 font-quran text-xl font-bold text-amber-500">
              م
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold sm:text-base">{platformName}</div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                منصة تعليمية فائقة الجودة للثانية باكالوريا
              </div>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-xs font-bold">
            <a href="#tracks" className="hover:text-amber-500 transition-colors">
              مسالك الباكالوريا
            </a>
            <a href="#features" className="hover:text-amber-500 transition-colors">
              مميزات المنصة
            </a>
            <a href="#auth-portal" className="hover:text-amber-500 transition-colors">
              بوابة التسجيل
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleDarkMode}
              className={`rounded-xl border p-2 transition ${
                darkMode
                  ? 'border-white/15 bg-white/10 hover:bg-white/20'
                  : 'border-slate-200 bg-white hover:bg-slate-100'
              }`}
              title={darkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={scrollToAuth}
              className="rounded-xl bg-gradient-to-l from-amber-400 to-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-sm hover:opacity-95 transition whitespace-nowrap"
            >
              تسجيل الدخول
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Hero + Auth Portal */}
      <main className="flex-1">
        <section className="relative overflow-hidden border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:items-center lg:py-12">
            {/* Editorial EdTech Showcase (7 cols) */}
            <div className="space-y-6 lg:col-span-7">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-600 dark:text-amber-300">
                <Award className="h-4 w-4 shrink-0" />
                <span>البيئة الرقمية المعتمدة للتفوق الدراسي · الثانية باكالوريا</span>
              </div>

              <h1 className="text-3xl font-extrabold leading-snug tracking-tight sm:text-4xl lg:text-5xl">
                منصة تعليمية فائقة الجودة{' '}
                <span className="bg-gradient-to-l from-amber-500 via-amber-400 to-blue-600 bg-clip-text text-transparent">
                  للثانية باكالوريا
                </span>
              </h1>

              <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:text-base">
                بوابة أكاديمية متكاملة تجمع الدروس المرئية المؤمّنة، الكورسات المصنفة حسب المسالك العلمية والأدبية،
                الامتحانات الوطنية المصححة، ومكتبة الملفات والروابط الذكية في تجربة تعليمية حديثة ومحمية بالكامل.
              </p>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-emerald-500" />
                  <span>دخول إجباري محمي لتأمين المحتوى</span>
                </span>
                <span className="opacity-40">·</span>
                <span className="font-mono-num">6 مسالك رسمية</span>
                <span className="opacity-40">·</span>
                <span>رفع فيديوهات وملفات بالرابط أو الجهاز</span>
                <span className="opacity-40">·</span>
                <span>مساعد ذكي مخصص للمواد</span>
              </div>

              {/* Flagship Hero Visual Card */}
              <div className="relative overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-700/80 shadow-xl">
                <img
                  src={heroBannerImg}
                  alt="منصة المنارة التعليمية للثانية باكالوريا"
                  referrerPolicy="no-referrer"
                  className="h-56 w-full object-cover sm:h-72"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent" />
                <div className="absolute bottom-0 inset-x-0 p-5 text-white flex flex-wrap items-end justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold text-amber-300">
                      منهجية متكاملة · تحضير شامل للامتحان الوطني
                    </div>
                    <div className="text-base font-extrabold sm:text-lg">
                      أكاديمية المنارة · كورسات، دروس مرئية، وفروض مصححة
                    </div>
                  </div>
                  <div className="flex items-center gap-2 font-mono-num text-xs font-bold text-emerald-300">
                    <GraduationCap className="h-4 w-4" />
                    <span>2ème BAC</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Live Auth Portal Card (5 cols) */}
            <div id="auth-portal" className="lg:col-span-5">
              <div
                className={`overflow-hidden rounded-3xl border shadow-2xl ${
                  darkMode
                    ? 'border-amber-500/25 bg-[#0F172A] text-slate-100'
                    : 'border-slate-200 bg-white text-slate-900'
                }`}
              >
                <div className="h-1.5 w-full bg-gradient-to-l from-amber-400 via-emerald-600 to-blue-700" />
                <div className="p-6 sm:p-7 space-y-4">
                  <div className="rounded-2xl border border-blue-500/20 bg-blue-500/5 px-3.5 py-2.5 text-xs leading-relaxed text-blue-700 dark:text-sky-200 flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-amber-500" />
                    <span>يرجى تسجيل الدخول أو إنشاء حساب طالب لفتح الأقسام التعليمية والدروس.</span>
                  </div>

                  <AuthPortalForm embedded onAuthenticated={onAuthenticated} />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2ème Bac Tracks Section */}
        <section id="tracks" className="mx-auto max-w-7xl px-4 py-12 sm:px-6 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-bold text-amber-600 dark:text-amber-300">
                تغطية شاملة للمقرر الرسمي
              </div>
              <h2 className="mt-1 text-2xl font-extrabold">مسالك الثانية باكالوريا المدعومة</h2>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              اختر مسلكك عند التسجيل ليتم تخصيص المواد والملفات تلقائياً
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {TRACK_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  className={`rounded-2xl border p-5 transition hover:-translate-y-0.5 ${
                    darkMode
                      ? 'border-slate-800 bg-[#0D1A30] hover:border-amber-400/40'
                      : 'border-slate-200 bg-white hover:border-blue-400 shadow-sm'
                  }`}
                >
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800/80">
                    <Icon className={`h-5 w-5 ${card.accent}`} />
                  </div>
                  <h3 className="text-sm font-extrabold">{card.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {card.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Platform Capabilities Preview */}
        <section
          id="features"
          className={`border-t py-12 ${
            darkMode ? 'border-slate-800 bg-[#050E1C]' : 'border-slate-200 bg-white'
          }`}
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-8">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-6 space-y-4">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-sky-300">
                  <Sparkles className="h-4 w-4" />
                  <span>بنية تعليمية احترافية</span>
                </div>
                <h2 className="text-2xl font-extrabold">
                  كل ما يحتاجه تلميذ الباكالوريا في منصة واحدة محمية
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-2">
                  {PLATFORM_FEATURES.map((feat) => {
                    const Icon = feat.icon;
                    return (
                      <div
                        key={feat.title}
                        className={`rounded-2xl border p-4 space-y-1.5 ${
                          darkMode ? 'border-slate-800 bg-[#0B172B]' : 'border-slate-200 bg-slate-50/70'
                        }`}
                      >
                        <Icon className="h-4 w-4 text-amber-500" />
                        <h3 className="text-xs font-extrabold">{feat.title}</h3>
                        <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                          {feat.desc}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-6 grid grid-cols-2 gap-4">
                <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 shadow-lg">
                  <img
                    src={sciencesCoverImg}
                    alt="الرياضيات والعلوم الفيزيائية للثانية باكالوريا"
                    referrerPolicy="no-referrer"
                    className="aspect-video w-full object-cover"
                  />
                  <div className="p-3 text-xs font-bold">الرياضيات والعلوم الفيزيائية</div>
                </div>
                <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 shadow-lg">
                  <img
                    src={svtEconCoverImg}
                    alt="علوم الحياة والأرض والعلوم الاقتصادية"
                    referrerPolicy="no-referrer"
                    className="aspect-video w-full object-cover"
                  />
                  <div className="p-3 text-xs font-bold">علوم الحياة والأرض والاقتصاد</div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer
        className={`border-t py-5 text-center text-xs ${
          darkMode
            ? 'border-slate-800 bg-[#050D1A] text-slate-400'
            : 'border-slate-200 bg-slate-50 text-slate-600'
        }`}
      >
        {platformName} · منصة تعليمية فائقة الجودة للثانية باكالوريا · جميع البيانات والجلسات مشفرة ومحمية
      </footer>
    </div>
  );
}
