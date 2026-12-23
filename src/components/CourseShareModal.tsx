import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  BookOpen,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Film,
  Link2,
  MessageCircle,
  MessageSquare,
  QrCode,
  Send,
  Share2,
  Star,
  X,
} from 'lucide-react';

interface CourseShareModalProps {
  course: any | null;
  coverUrl: string;
  lessonsCount: number;
  totalMinutes: number;
  onClose: () => void;
  onShareToCommunity?: (postText: string) => void;
  onNotify?: (msg: string) => void;
}

export default function CourseShareModal({
  course,
  coverUrl,
  lessonsCount,
  totalMinutes,
  onClose,
  onShareToCommunity,
  onNotify,
}: CourseShareModalProps) {
  const [copiedMode, setCopiedMode] = useState<'url' | 'invite' | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [showQr, setShowQr] = useState<boolean>(true);
  const [sharedCommunity, setSharedCommunity] = useState<boolean>(false);

  const shareUrl = useMemo(() => {
    if (!course?.id || typeof window === 'undefined') return '';
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('section', 'education');
    url.searchParams.set('course', String(course.id));
    return url.toString();
  }, [course?.id]);

  const inviteText = useMemo(() => {
    if (!course) return '';
    const desc = String(course.description || '').trim();
    const lines = [
      `📚 كورس تعليمي مميز على منصة المنارة:`,
      `«${course.title}»`,
      `🎓 المادة: ${course.subject || course.stage || 'منهج دراسي'} · ${course.bacTrack || 'جميع المسالك'}`,
      `👨‍🏫 الأستاذ: ${course.authorName || 'أكاديمية المنارة'} · ${lessonsCount} درس (${totalMinutes} دقيقة)`,
      desc ? `📝 الوصف: ${desc.slice(0, 260)}${desc.length > 260 ? '...' : ''}` : '',
      `🔗 رابط الدخول المباشر للكورس:\n${shareUrl}`,
    ].filter(Boolean);
    return lines.join('\n');
  }, [course, lessonsCount, totalMinutes, shareUrl]);

  useEffect(() => {
    let active = true;
    setCopiedMode(null);
    setSharedCommunity(false);
    if (!shareUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(shareUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#11151B', light: '#FFFFFF' },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [shareUrl]);

  if (!course) return null;

  const copyText = async (text: string, mode: 'url' | 'invite') => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedMode(mode);
      onNotify?.(
        mode === 'url'
          ? 'تم نسخ رابط الكورس المباشر بنجاح.'
          : 'تم نسخ بطاقة ودعوة الكورس كاملة بنجاح.'
      );
      window.setTimeout(() => setCopiedMode((cur) => (cur === mode ? null : cur)), 2400);
    } catch {
      onNotify?.('تعذر النسخ التلقائي — يمكنك نسخ الرابط من المربع الظاهر.');
    }
  };

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    try {
      await navigator.share({
        title: course.title || 'كورس على منصة المنارة',
        text: course.description
          ? `${course.title} — ${String(course.description).slice(0, 140)}`
          : `شاهد كورس "${course.title}" على منصة المنارة`,
        url: shareUrl,
      });
    } catch {
      // user cancelled native share dialog
    }
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(inviteText)}`;
  const telegramHref = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(
    `${course.title}\n${String(course.description || '').slice(0, 180)}`
  )}`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-2xl bg-white dark:bg-[#0F1319] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-[#11151B] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="font-extrabold text-base flex items-center gap-2">
              <Share2 className="w-5 h-5 text-sky-400 shrink-0" />
              <span>مشاركة الكورس بشكل منظم</span>
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5 truncate">
              رابط مباشر يفتح الكورس مباشرة للطلاب والمعلمين عبر مختلف المنصات
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto text-xs">
          {/* Organized Course Preview Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-[#081428] overflow-hidden flex flex-col sm:flex-row">
            <div className="sm:w-48 aspect-video sm:aspect-auto shrink-0 bg-slate-900 overflow-hidden">
              <img
                key={coverUrl}
                src={coverUrl}
                alt={course.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-4 flex-1 min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#0F766E] dark:text-[#14B8A6]">
                <span>{course.subject || course.stage || 'منهج دراسي'}</span>
                <span className="opacity-45">·</span>
                <span>{course.bacTrack || 'جميع المسالك'}</span>
                <span className="opacity-45">·</span>
                <span>{course.level || 'متوسط'}</span>
              </div>
              <h4 dir="auto" className="font-extrabold text-sm sm:text-base text-[#11151B] dark:text-white bidi-safe line-clamp-2">
                {course.title}
              </h4>
              <p dir="auto" className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3 bidi-safe">
                {course.description?.trim()
                  ? course.description
                  : 'كورس أكاديمي منظم متاح للمراجعة والدراسة عبر منصة المنارة.'}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span className="flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5 text-[#0F766E] dark:text-[#14B8A6]" />
                  أ. {course.authorName || 'أكاديمية المنارة'}
                </span>
                <span className="flex items-center gap-1">
                  <Film className="w-3.5 h-3.5" />
                  {lessonsCount} درس
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {totalMinutes} دقيقة
                </span>
                <span className="flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                  <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                  {course.ratingAvg || 5}/5
                </span>
              </div>
            </div>
          </div>

          {/* Direct Course Deep Link */}
          <div className="space-y-2">
            <label className="font-extrabold text-[#11151B] dark:text-white flex items-center gap-1.5">
              <Link2 className="w-4 h-4 text-[#0F766E] dark:text-[#14B8A6]" />
              الرابط المباشر للكورس
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                dir="ltr"
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] text-slate-700 dark:text-slate-200 font-code-ltr text-left text-[11px]"
              />
              <button
                type="button"
                onClick={() => copyText(shareUrl, 'url')}
                className={`px-4 py-2.5 rounded-xl font-extrabold flex items-center gap-1.5 whitespace-nowrap transition shrink-0 ${
                  copiedMode === 'url'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#0F766E] hover:bg-[#0D655E] text-white'
                }`}
              >
                {copiedMode === 'url' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedMode === 'url' ? 'تم النسخ' : 'نسخ الرابط'}
              </button>
            </div>
          </div>

          {/* Quick Channels Grid */}
          <div className="space-y-2">
            <div className="font-extrabold text-[#11151B] dark:text-white">قنوات المشاركة المباشرة</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>واتساب</span>
                <ExternalLink className="w-3 h-3 opacity-75" />
              </a>

              <a
                href={telegramHref}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap"
              >
                <Send className="w-4 h-4 shrink-0" />
                <span>تيليجرام</span>
                <ExternalLink className="w-3 h-3 opacity-75" />
              </a>

              <button
                type="button"
                onClick={() => copyText(inviteText, 'invite')}
                className={`px-3 py-2.5 rounded-xl border font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                  copiedMode === 'invite'
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#11151B] dark:text-slate-100'
                }`}
              >
                {copiedMode === 'invite' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4 text-[#0F766E] dark:text-[#14B8A6]" />}
                <span>{copiedMode === 'invite' ? 'نُسخت الدعوة' : 'نسخ بطاقة دعوة'}</span>
              </button>

              {canNativeShare ? (
                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#11151B] dark:text-slate-100 font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                >
                  <Share2 className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>مشاركة الجهاز</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowQr((v) => !v)}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#11151B] dark:text-slate-100 font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                >
                  <QrCode className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>{showQr ? 'إخفاء QR' : 'عرض QR'}</span>
                </button>
              )}
            </div>

            {onShareToCommunity && (
              <button
                type="button"
                disabled={sharedCommunity}
                onClick={() => {
                  onShareToCommunity(inviteText);
                  setSharedCommunity(true);
                  onNotify?.('تم نشر بطاقة الكورس في مجتمع المنصة.');
                }}
                className={`w-full mt-2 px-4 py-2.5 rounded-xl border font-extrabold flex items-center justify-center gap-2 transition ${
                  sharedCommunity
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                    : 'bg-[#0F766E]/8 dark:bg-[#14B8A6]/12/40 border-[#0F766E]/25 dark:border-[#14B8A6]/30 text-[#11151B] dark:text-sky-200 hover:bg-blue-100 dark:hover:bg-blue-900/50'
                }`}
              >
                <MessageSquare className="w-4 h-4 text-[#0F766E] dark:text-[#14B8A6]" />
                {sharedCommunity ? 'تمت المشاركة في مجتمع المنصة بنجاح' : 'نشر ومشاركة الكورس في مجتمع المنصة'}
              </button>
            )}
          </div>

          {/* QR Code & Formatted Invite Preview */}
          {showQr && qrDataUrl && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#081428] p-4 flex flex-col sm:flex-row items-center gap-4">
              <div className="p-2 bg-white rounded-xl border border-slate-200 shrink-0 shadow-sm">
                <img src={qrDataUrl} alt="QR Code للكورس" className="w-28 h-28 object-contain" />
              </div>
              <div className="flex-1 space-y-2 text-center sm:text-right">
                <div className="font-extrabold text-[#11151B] dark:text-white flex items-center justify-center sm:justify-start gap-1.5">
                  <QrCode className="w-4 h-4 text-[#0F766E] dark:text-[#14B8A6]" />
                  رمز QR السريع للكورس
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  يمكن للطلاب مسح هذا الرمز بكاميرا الهاتف للدخول فوراً إلى الكورس، أو تحميل الصورة ووضعها في المذكرات والعروض التقديمية.
                </p>
                <a
                  href={qrDataUrl}
                  download={`manara-course-${course.id}.png`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#11151B] dark:bg-[#0F766E] hover:opacity-90 text-white font-bold transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  تحميل صورة QR
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
