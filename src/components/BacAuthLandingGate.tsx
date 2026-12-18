import React from 'react';
import {
  Atom,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calculator,
  CheckCircle2,
  FileText,
  GraduationCap,
  Headphones,
  Laptop,
  Lock,
  MessageSquare,
  Microscope,
  Moon,
  Play,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Tablet,
  TrendingUp,
  Users,
} from 'lucide-react';
import heroStudentImg from '../assets/images/hero_bac_student_tablet_1797333154389.jpg';
import academyBooksCapImg from '../assets/images/academy_books_cap_1797333157458.jpg';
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
    accent: 'text-blue-500',
  },
];

const COMPREHENSIVE_FEATURES = [
  { label: 'إشعارات فورية', desc: 'تنبيهات الواجبات والردود الإدارية لحظياً', icon: Bell, tone: 'text-blue-600 dark:text-sky-400' },
  { label: 'دعم فني مباشر', desc: 'محادثة مباشرة وفورية مع الإدارة بالصور', icon: Headphones, tone: 'text-emerald-600 dark:text-emerald-400' },
  { label: 'شهادات معتمدة', desc: 'إصدار شهادات إتمام الكورسات والامتحانات', icon: Award, tone: 'text-amber-500' },
  { label: 'امتحانات وواجبات', desc: 'مؤقت ذكي، تصحيح تلقائي ومراجعة التظلمات', icon: FileText, tone: 'text-indigo-600 dark:text-indigo-400' },
  { label: 'كورسات متنوعة', desc: 'فيديوهات مؤمّنة بعلامة مائية وشرائح توضيحية', icon: BookOpen, tone: 'text-blue-600 dark:text-sky-400' },
  { label: 'بحث متقدم', desc: 'وصول سريع للدروس والملفات والمصطلحات', icon: Search, tone: 'text-slate-700 dark:text-slate-300' },
  { label: 'مجموعات نقاش', desc: 'غرف دراسية وتعاون بين طلاب الباكالوريا', icon: MessageSquare, tone: 'text-sky-600 dark:text-sky-400' },
  { label: 'تقارير وإحصائيات', desc: 'متابعة التقدم وساعات المذاكرة والنقاط', icon: BarChart3, tone: 'text-blue-600 dark:text-sky-400' },
  { label: 'مجتمع تعليمي', desc: 'مشاركة الفوائد والملخصات والملفات بفعالية', icon: Users, tone: 'text-emerald-600 dark:text-emerald-400' },
];

export default function BacAuthLandingGate({
  platformName,
  darkMode,
  onToggleDarkMode,
  onAuthenticated,
}: BacAuthLandingGateProps) {
  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors duration-300 ${
        darkMode ? 'bg-[#071224] text-slate-100' : 'bg-[#F8FAFC] text-[#0B1F3A]'
      }`}
    >
      {/* Clean Single-Row Academy Top Bar */}
      <header
        className={`sticky top-0 z-30 h-16 border-b backdrop-blur-xl ${
          darkMode
            ? 'border-slate-800/90 bg-[#071224]/92 text-slate-100'
            : 'border-slate-200 bg-white/95 text-[#0B1F3A]'
        }`}
      >
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B1F3A] text-amber-400 dark:bg-blue-600 dark:text-white shadow-sm">
              <BookOpen className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold sm:text-base">{platformName}</div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                أكاديمية المنارة للتعليم الإلكتروني · الثانية باكالوريا
              </div>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-xs font-bold whitespace-nowrap">
            <a href="#tracks" className="hover:text-blue-600 dark:hover:text-sky-400 transition-colors">
              مسالك الباكالوريا
            </a>
            <a href="#features" className="hover:text-blue-600 dark:hover:text-sky-400 transition-colors">
              مميزات المنصة
            </a>
            <a href="#security-devices" className="hover:text-blue-600 dark:hover:text-sky-400 transition-colors">
              الأمان والأجهزة
            </a>
            <a href="#auth-portal" className="hover:text-blue-600 dark:hover:text-sky-400 transition-colors">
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
              onClick={() => scrollToSection('auth-portal')}
              className="rounded-xl bg-[#2563EB] hover:bg-blue-700 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition whitespace-nowrap"
            >
              ابدأ التعلم الآن
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Flagship Deep-Navy Hero Showcase + Embedded Auth Portal */}
        <section className="relative overflow-hidden border-b border-slate-200/80 dark:border-slate-800/80 bg-gradient-to-bl from-[#040C1E] via-[#0B1F3A] to-[#12336B] text-white">
          <div className="pointer-events-none absolute inset-0 opacity-25 bg-[radial-gradient(circle_at_top_left,_rgba(59,130,246,0.6),_transparent_55%),radial-gradient(circle_at_bottom_right,_rgba(56,189,248,0.32),_transparent_52%)]" />
          <div className="relative mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:items-center lg:py-12">
            {/* Hero Visual & Copy (7 cols) */}
            <div className="space-y-6 lg:col-span-7">
              {/* Academy Emblem + Subtitle */}
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-sky-400/35 bg-white/10 backdrop-blur-sm">
                  <GraduationCap className="h-6 w-6 text-amber-400" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-amber-300">أكاديمية المنارة للتعليم الإلكتروني</div>
                  <div className="text-[11px] text-slate-300">منصة تعليمية فائقة الجودة للثانية باكالوريا</div>
                </div>
              </div>

              <h1 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
                معاً نحو التفوق{' '}
                <span className="block text-sky-300 mt-1 text-2xl sm:text-3xl font-bold">
                  منصة تعليمية متكاملة لطلاب الثانوية العامة والباكالوريا
                </span>
              </h1>

              <p className="max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
                كورسات تفاعلية مصنفة حسب المسالك · فيديوهات محمية بجودة عالية · امتحانات مع مؤقت وتصحيح فوري ·
                شهادات معتمدة · دعم فني مباشر ومتابعة ذكية للتقدم الدراسي.
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => scrollToSection('auth-portal')}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] hover:bg-blue-500 px-5 py-3 text-xs sm:text-sm font-extrabold text-white shadow-lg transition whitespace-nowrap"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>ابدأ التعلم الآن</span>
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('features')}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 hover:bg-white/20 px-5 py-3 text-xs sm:text-sm font-bold text-white transition whitespace-nowrap"
                >
                  <span>استكشف الكورسات والمميزات</span>
                </button>
              </div>

              {/* Hero Visual Banner Card with Joyful Student */}
              <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-[#061428]/80 shadow-2xl">
                <img
                  src={heroStudentImg}
                  alt="طالب متفوق في أكاديمية المنارة للثانية باكالوريا"
                  referrerPolicy="no-referrer"
                  className="h-60 w-full object-cover object-top sm:h-72"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#061428] via-[#061428]/25 to-transparent" />
                <div className="absolute bottom-0 inset-x-0 p-5 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold text-amber-300">
                      محتوى تعليمي موثق · حماية كاملة لحقوق المعلمين والطلبة
                    </div>
                    <div className="text-base font-extrabold text-white sm:text-lg">
                      كورسات مرئية، مكتبة ملفات بلا حدود، وامتحانات وطنية
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-950/80 px-2.5 py-1 text-xs font-bold text-emerald-300">
                    <Lock className="h-3.5 w-3.5" />
                    <span>بيئة محمية بالكامل</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Embedded Auth Portal Card (5 cols) */}
            <div id="auth-portal" className="lg:col-span-5">
              <div
                className={`overflow-hidden rounded-3xl border shadow-2xl ${
                  darkMode
                    ? 'border-sky-400/25 bg-[#0B172B] text-slate-100'
                    : 'border-slate-200 bg-white text-[#0B1F3A]'
                }`}
              >
                <div className="h-1.5 w-full bg-gradient-to-l from-[#38BDF8] via-[#2563EB] to-emerald-500" />
                <div className="p-6 sm:p-7 space-y-4">
                  <div className="rounded-2xl border border-blue-500/25 bg-blue-500/8 px-3.5 py-2.5 text-xs leading-relaxed text-blue-700 dark:text-sky-200 flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-sky-400" />
                    <span>سجّل الدخول أو أنشئ حسابك التعليمي لفتح الكورسات والامتحانات والمجتمع.</span>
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
              <div className="text-xs font-bold text-[#2563EB] dark:text-sky-400">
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
                      ? 'border-slate-800 bg-[#0D1E3A] hover:border-sky-400/50'
                      : 'border-slate-200 bg-white hover:border-blue-400 shadow-sm'
                  }`}
                >
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-[#08172E]">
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

        {/* Comprehensive Platform Capabilities Grid */}
        <section
          id="features"
          className={`border-t py-12 ${
            darkMode ? 'border-slate-800 bg-[#050E1C]' : 'border-slate-200 bg-white'
          }`}
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2563EB] dark:text-sky-400">
                  <Sparkles className="h-4 w-4" />
                  <span>تجربة تعليمية متكاملة</span>
                </div>
                <h2 className="mt-1 text-2xl font-extrabold">مميزات المنصة بشكل شامل</h2>
              </div>
              <div className="grid grid-cols-2 gap-3 max-w-md w-full sm:w-auto">
                <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                  <img src={sciencesCoverImg} alt="العلوم الفيزيائية والرياضيات" referrerPolicy="no-referrer" className="h-14 w-full object-cover" />
                </div>
                <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                  <img src={svtEconCoverImg} alt="علوم الحياة والأرض والاقتصاد" referrerPolicy="no-referrer" className="h-14 w-full object-cover" />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {COMPREHENSIVE_FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.label}
                    className={`rounded-2xl border p-4 text-center space-y-2 transition hover:-translate-y-0.5 ${
                      darkMode
                        ? 'border-slate-800 bg-[#0B1A33] hover:border-blue-500/40'
                        : 'border-slate-200 bg-[#F8FAFC] hover:border-blue-400 shadow-sm'
                    }`}
                  >
                    <div className={`mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-white dark:bg-[#071224] shadow-sm ${feat.tone}`}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-xs sm:text-sm font-extrabold">{feat.label}</h3>
                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                      {feat.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bottom 3 Navy Showcase Cards: Multi-Device | Security | Comprehensive Platform */}
        <section id="security-devices" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Card 1: Compatible with All Devices */}
            <div className="lg:col-span-4 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1E3A] p-6 shadow-sm flex flex-col justify-between gap-5">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-3">
                  <h3 className="text-xl font-extrabold leading-snug">
                    متوافق مع جميع الأجهزة
                  </h3>
                  <ul className="space-y-2.5 text-xs font-bold">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                      <Smartphone className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                      <span>موبايل (iOS و Android)</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                      <Tablet className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                      <span>تابلت وشاشات لمسية</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                      <Laptop className="h-3.5 w-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                      <span>كمبيوتر ومحمول</span>
                    </li>
                  </ul>
                </div>

                {/* Clean Mobile Preview Frame */}
                <div className="w-28 shrink-0 rounded-2xl border-2 border-[#0B1F3A] bg-[#08172E] p-2 text-white shadow-lg">
                  <div className="mx-auto mb-2 h-1 w-8 rounded bg-white/25" />
                  <div className="rounded-xl bg-[#0D2345] p-2.5 text-center space-y-2">
                    <BookOpen className="mx-auto h-5 w-5 text-amber-400" />
                    <div className="text-[9px] font-extrabold leading-tight">أكاديمية المنارة</div>
                    <div className="rounded-md bg-[#2563EB] py-1 text-[8px] font-bold">ابدأ التعلم</div>
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                تزامن تلقائي لحسابك، دروسك، ودرجاتك أينما كنت وبواجهة عربية سريعة الاستجابة.
              </p>
            </div>

            {/* Card 2: Security & Protection */}
            <div className="lg:col-span-4 rounded-3xl bg-gradient-to-br from-[#061428] to-[#0E274D] p-6 text-white shadow-xl flex flex-col justify-between gap-4 border border-sky-400/20">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xl font-extrabold">الأمان والحماية</h3>
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#2563EB] text-white shadow-md">
                  <Lock className="h-6 w-6" />
                </div>
              </div>
              <ul className="space-y-3 text-xs sm:text-sm font-semibold text-slate-100">
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>تشفير البيانات والاتصالات</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>حماية متقدمة للحسابات والدروس</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>صلاحيات متعددة (مالك، مشرفون، طلبة)</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>نسخ احتياطي دوري وسجل تدقيق</span>
                </li>
              </ul>
            </div>

            {/* Card 3: Comprehensive Educational Experience */}
            <div className="lg:col-span-4 rounded-3xl bg-gradient-to-br from-[#08172E] via-[#0B2244] to-[#13386F] p-6 text-white shadow-xl flex flex-col justify-between gap-4 border border-sky-400/20">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <h3 className="text-xl font-extrabold">منصة تعليمية شاملة</h3>
                  <p className="text-xs font-semibold text-sky-300">تجربة تعلم استثنائية لمستقبل أفضل</p>
                </div>
                <img
                  src={academyBooksCapImg}
                  alt="قبعة التخرج وكتب المنارة"
                  referrerPolicy="no-referrer"
                  className="h-20 w-20 shrink-0 rounded-2xl object-cover border border-white/15 shadow-md"
                />
              </div>

              <ul className="space-y-2 text-xs font-semibold text-slate-100">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>تصميم عصري وسهل الاستخدام</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>أداء عالي وسرعة في التصفح</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>نظام آمن وموثوق للثانية باكالوريا</span>
                </li>
              </ul>

              <button
                type="button"
                onClick={() => scrollToSection('auth-portal')}
                className="w-full rounded-xl bg-[#2563EB] hover:bg-blue-500 py-2.5 text-xs font-extrabold text-white shadow-md transition"
              >
                ابدأ الآن ←
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer
        className={`border-t py-5 px-4 sm:px-6 text-xs ${
          darkMode
            ? 'border-slate-800 bg-[#050D1A] text-slate-300'
            : 'border-slate-200 bg-slate-50 text-slate-700'
        }`}
      >
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-between gap-3">
          <div className="font-bold text-center sm:text-right">
            جميع الحقوق محفوظة لـ <span className="text-[#2563EB] dark:text-sky-400 font-extrabold">عمرو محمد عطيه</span> © {new Date().getFullYear()} · {platformName}
          </div>
          <a
            href="https://wa.me/201500492203"
            target="_blank"
            rel="noopener noreferrer"
            dir="ltr"
            title="تواصل مع المطور عبر واتساب: 01500492203"
            className="group inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#081427] px-3.5 py-1.5 font-extrabold shadow-sm shadow-amber-500/10 transition hover:-translate-y-0.5 hover:border-[#F7DF8E] hover:shadow-md hover:shadow-amber-500/20"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#F5D061] transition-transform group-hover:scale-110" />
            <span className="bg-gradient-to-r from-[#D4AF37] via-[#FCE588] to-[#D4AF37] bg-clip-text text-transparent">
              Powered by Mohamed Ramadan Alherbawy
            </span>
          </a>
        </div>
      </footer>
    </div>
  );
}
