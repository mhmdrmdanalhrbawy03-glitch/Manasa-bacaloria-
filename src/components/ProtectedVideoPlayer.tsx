import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Expand,
  FastForward,
  Keyboard,
  Lock,
  Minimize2,
  Monitor,
  Pause,
  Play,
  Repeat,
  Rewind,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';

import { getVideoEmbedInfo, sanitizeMediaSrc } from '../lib/urlSafety';

export interface VideoTimelineNote {
  time: string;
  seconds?: number;
  text: string;
}

interface ProtectedVideoPlayerProps {
  src: string;
  poster?: string;
  title?: string;
  storageKey?: string;
  viewerName?: string;
  viewerAiId?: string;
  notes?: VideoTimelineNote[];
  onQuickAddNote?: (currentSeconds: number, formattedTime: string) => void;
  onSpeedChange?: (speed: number) => void;
  videoRefExternal?: React.MutableRefObject<HTMLVideoElement | null>;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function ProtectedVideoPlayer({
  src,
  poster,
  title,
  storageKey,
  viewerName = 'زائر المنصة',
  viewerAiId = 'MNR-GUEST',
  notes = [],
  onQuickAddNote,
  onSpeedChange,
  videoRefExternal,
}: ProtectedVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const internalVideoRef = useRef<HTMLVideoElement | null>(null);
  const videoEl = () => videoRefExternal?.current || internalVideoRef.current;
  const embedInfo = getVideoEmbedInfo(src);
  const isEmbed = embedInfo.kind === 'iframe';
  const safePoster = sanitizeMediaSrc(poster);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [theaterMode, setTheaterMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [securityNotice, setSecurityNotice] = useState('');
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);

  // Dynamic moving anti-piracy watermark coordinates (inside safe inner area)
  const [wmPos, setWmPos] = useState({ top: 14, right: 10 });
  const [clockLabel, setClockLabel] = useState(() =>
    new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  );

  // Periodically shift watermark position so static cropping/blurring cannot hide it
  useEffect(() => {
    const spots = [
      { top: 12, right: 8 },
      { top: 14, right: 64 },
      { top: 68, right: 12 },
      { top: 66, right: 62 },
      { top: 38, right: 36 },
    ];
    let idx = 0;
    const id = setInterval(() => {
      idx = (idx + 1) % spots.length;
      setWmPos(spots[idx]);
      setClockLabel(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
    }, 6500);
    return () => clearInterval(id);
  }, []);

  // Restore saved resume timestamp
  useEffect(() => {
    const v = videoEl();
    if (!v || !storageKey) return;
    const saved = Number(localStorage.getItem(storageKey) || '0');
    const applySaved = () => {
      if (saved > 1 && v.duration && saved < v.duration - 1) {
        v.currentTime = saved;
        setCurrentTime(saved);
      }
    };
    v.addEventListener('loadedmetadata', applySaved);
    return () => v.removeEventListener('loadedmetadata', applySaved);
  }, [src, storageKey]);

  // Keep playback rate synced
  useEffect(() => {
    const v = videoEl();
    if (v) v.playbackRate = speed;
    onSpeedChange?.(speed);
  }, [speed]);

  // Listen to browser fullscreen exit
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const triggerNotice = (msg: string) => {
    setSecurityNotice(msg);
    setTimeout(() => setSecurityNotice(''), 2600);
  };

  const togglePlay = () => {
    const v = videoEl();
    if (!v) return;
    if (v.paused) {
      v.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const seekBy = (deltaSec: number) => {
    const v = videoEl();
    if (!v) return;
    const next = Math.max(0, Math.min(v.duration || 0, v.currentTime + deltaSec));
    v.currentTime = next;
    setCurrentTime(next);
  };

  const seekTo = (sec: number) => {
    const v = videoEl();
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(v.duration || 0, sec));
    setCurrentTime(v.currentTime);
  };

  const toggleMute = () => {
    const v = videoEl();
    if (!v) return;
    v.muted = !v.muted;
    setIsMuted(v.muted);
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await containerRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      triggerNotice('وضع ملء الشاشة محمي داخل الحاوية.');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay();
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      seekBy(-10);
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      seekBy(10);
    } else if (e.key.toLowerCase() === 'm') {
      toggleMute();
    } else if (e.key.toLowerCase() === 'f') {
      toggleFullscreen();
    } else if (e.key === '?' || e.key.toLowerCase() === 'h') {
      setShowShortcuts((s) => !s);
    } else if (e.key === 'PrintScreen' || ((e.ctrlKey || e.metaKey) && ['s', 'u'].includes(e.key.toLowerCase()))) {
      e.preventDefault();
      triggerNotice('المحتوى المرئي محمي بعلامة مائية ولا يُسمح بتنزيله.');
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onContextMenu={(e) => {
        e.preventDefault();
        triggerNotice('هذا الفيديو محمي بنظام المنارة ولا يمكن حفظه أو تحميله.');
      }}
      onDragStart={(e) => e.preventDefault()}
      className={`group relative select-none overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-950 text-white shadow-2xl focus:outline-none focus:ring-2 focus:ring-amber-400/60 ${
        theaterMode ? 'ring-2 ring-blue-500/50' : ''
      }`}
    >
      {/* Protected Video Header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-slate-900/95 px-3.5 py-2 text-[11px]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-300 shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" />
            مشغل محمي
          </span>
          {title && <span className="truncate font-semibold text-slate-200">{title}</span>}
        </div>
        <div className="flex items-center gap-2 font-mono text-[10px] text-amber-300/90 shrink-0">
          <Lock className="w-3 h-3" />
          <span>{viewerAiId}</span>
        </div>
      </div>

      {/* Video Surface + Anti-Piracy Watermark */}
      <div className="relative bg-black">
        {isEmbed ? (
          <iframe
            src={embedInfo.src}
            title={title || 'درس مرئي محمي'}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className={`w-full border-0 bg-black ${
              isFullscreen ? 'h-[calc(100vh-110px)]' : theaterMode ? 'h-[70vh]' : 'aspect-video min-h-[260px] max-h-[460px]'
            }`}
          />
        ) : (
          <>
            <video
              ref={(el) => {
                internalVideoRef.current = el;
                if (videoRefExternal) videoRefExternal.current = el;
              }}
              src={embedInfo.src || src}
              poster={safePoster || undefined}
              playsInline
              preload="metadata"
              controlsList="nodownload noplaybackrate"
              disablePictureInPicture
              onClick={togglePlay}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                if (loopA !== null && loopB !== null && loopB > loopA && t >= loopB) {
                  e.currentTarget.currentTime = loopA;
                  setCurrentTime(loopA);
                  return;
                }
                setCurrentTime(t);
                if (storageKey && t > 1) {
                  localStorage.setItem(storageKey, String(t));
                }
              }}
              className={`w-full cursor-pointer object-contain bg-black transition-all ${
                isFullscreen ? 'h-[calc(100vh-110px)]' : theaterMode ? 'max-h-[70vh]' : 'max-h-96'
              }`}
            />

            {/* Transparent Interactive Overlay Guard + Center Play Trigger */}
            {!isPlaying && (
              <button
                type="button"
                onClick={togglePlay}
                aria-label="تشغيل الفيديو"
                className="absolute inset-0 flex items-center justify-center bg-black/35 transition hover:bg-black/25"
              >
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/60 bg-slate-950/85 text-amber-300 shadow-2xl backdrop-blur-md">
                  <Play className="h-7 w-7 fill-current" />
                </div>
              </button>
            )}
          </>
        )}

        {/* Dynamic Shifting Watermark (Stays visible even in Fullscreen!) */}
        <div
          aria-hidden="true"
          style={{ top: `${wmPos.top}%`, right: `${wmPos.right}%` }}
          className="pointer-events-none absolute z-10 select-none rounded-lg border border-white/15 bg-black/35 px-3 py-1.5 backdrop-blur-[2px] transition-all duration-1000"
        >
          <div className="text-[11px] font-bold text-white/60 leading-tight">{viewerName}</div>
          <div className="font-mono text-[10px] font-semibold text-amber-300/75">
            {viewerAiId} · {clockLabel}
          </div>
        </div>

        {/* Diagonal Subtle Repeat Seal */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-3 left-3 select-none font-mono text-[10px] font-bold tracking-wider text-white/25"
        >
          AL-MANARA PROTECTED · {viewerAiId}
        </div>

        {/* Security Notice Toast */}
        {securityNotice && (
          <div className="pointer-events-none absolute top-3 left-3 z-20 rounded-xl border border-rose-500/60 bg-rose-950/90 px-3 py-1.5 text-xs font-bold text-rose-100 shadow-lg">
            {securityNotice}
          </div>
        )}

        {/* Keyboard Shortcuts Overlay */}
        {showShortcuts && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <div className="w-full max-w-xs rounded-2xl border border-amber-400/40 bg-slate-900 p-4 text-xs space-y-2.5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-bold text-amber-300">اختصارات المشغل المحمي</span>
                <button type="button" onClick={() => setShowShortcuts(false)} className="text-slate-400 hover:text-white">
                  إغلاق
                </button>
              </div>
              <div className="space-y-1.5 text-slate-200">
                <div className="flex justify-between"><span>تشغيل / إيقاف</span><kbd className="font-code-ltr bg-white/10 px-1.5 py-0.5 rounded">Space</kbd></div>
                <div className="flex justify-between"><span>تقديم / تراجع 10ث</span><kbd className="font-code-ltr bg-white/10 px-1.5 py-0.5 rounded">← / →</kbd></div>
                <div className="flex justify-between"><span>كتم الصوت</span><kbd className="font-code-ltr bg-white/10 px-1.5 py-0.5 rounded">M</kbd></div>
                <div className="flex justify-between"><span>ملء الشاشة</span><kbd className="font-code-ltr bg-white/10 px-1.5 py-0.5 rounded">F</kbd></div>
                <div className="flex justify-between"><span>هذه القائمة</span><kbd className="font-code-ltr bg-white/10 px-1.5 py-0.5 rounded">H / ?</kbd></div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Interactive Timeline with Note Markers */}
      <div className="border-t border-white/10 bg-[#0A1324] px-3.5 pt-2.5 pb-3 space-y-2.5">
        {!isEmbed && (
          <div className="relative flex items-center">
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={0.1}
              value={currentTime}
              onChange={(e) => seekTo(Number(e.target.value))}
              aria-label="شريط التقدم"
              className="h-1.5 w-full cursor-pointer accent-amber-400"
            />
            {duration > 0 &&
              notes.map((n, i) => {
                const sec = typeof n.seconds === 'number' ? n.seconds : parseInt(n.time, 10) || 0;
                const pct = Math.max(0, Math.min(100, (sec / duration) * 100));
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => seekTo(sec)}
                    title={`${n.time}: ${n.text}`}
                    style={{ left: `${pct}%` }}
                    className="absolute -top-1.5 h-3 w-1.5 -translate-x-1/2 rounded-sm bg-sky-400 hover:bg-amber-300"
                  />
                );
              })}
          </div>
        )}

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {!isEmbed ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={togglePlay}
              className="rounded-lg bg-amber-400 px-2.5 py-1.5 font-bold text-slate-950 hover:bg-amber-300"
              title="تشغيل / إيقاف (Space)"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => seekBy(-10)}
              className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
              title="تراجع 10 ثوانٍ"
            >
              <Rewind className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => seekBy(10)}
              className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
              title="تقدم 10 ثوانٍ"
            >
              <FastForward className="w-4 h-4" />
            </button>

            <span className="mx-1 font-mono text-[11px] text-slate-300 tabular-nums">
              {formatClock(currentTime)} / {formatClock(duration)} ({Math.round(progressPct)}%)
            </span>

            <button
              type="button"
              onClick={toggleMute}
              className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
              title="كتم الصوت (M)"
            >
              {isMuted || volume === 0 ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => {
                const val = Number(e.target.value);
                setVolume(val);
                const v = videoEl();
                if (v) {
                  v.volume = val;
                  v.muted = val === 0;
                  setIsMuted(val === 0);
                }
              }}
              aria-label="مستوى الصوت"
              className="hidden sm:block w-16 accent-amber-400 cursor-pointer"
            />
          </div>
          ) : (
            <div className="text-[11px] font-semibold text-amber-200/90">
              عرض مدمج محمي بعلامة مائية ({viewerAiId})
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            {onQuickAddNote && !isEmbed && (
              <button
                type="button"
                onClick={() => onQuickAddNote(currentTime, formatClock(currentTime))}
                className="flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>إشارة عند {formatClock(currentTime)}</span>
              </button>
            )}

            {!isEmbed && (
              <>
                <div className="flex items-center gap-1 rounded-lg bg-white/10 p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (loopA === null) {
                        setLoopA(currentTime);
                      } else if (loopB === null && currentTime > loopA) {
                        setLoopB(currentTime);
                      } else {
                        setLoopA(null);
                        setLoopB(null);
                      }
                    }}
                    title={
                      loopA === null
                        ? 'تحديد بداية التكرار (A)'
                        : loopB === null
                        ? 'تحديد نهاية التكرار (B)'
                        : 'إلغاء تكرار المقطع'
                    }
                    className={`flex items-center gap-1 rounded px-2 py-1 font-mono text-[10px] font-bold transition ${
                      loopA !== null && loopB !== null
                        ? 'bg-emerald-500 text-slate-950'
                        : loopA !== null
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-200 hover:text-white'
                    }`}
                  >
                    <Repeat className="w-3 h-3" />
                    <span>
                      {loopA === null
                        ? 'A-B'
                        : loopB === null
                        ? `A ${formatClock(loopA)}`
                        : `${formatClock(loopA)}-${formatClock(loopB)}`}
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-0.5 rounded-lg bg-white/10 p-0.5">
                  {[0.75, 1, 1.25, 1.5, 2].map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpeed(sp)}
                      className={`rounded px-1.5 py-1 font-mono text-[10px] font-bold transition ${
                        speed === sp ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowShortcuts((s) => !s)}
              className={`rounded-lg p-1.5 transition ${showShortcuts ? 'bg-amber-400 text-slate-950' : 'bg-white/10 hover:bg-white/20'}`}
              title="اختصارات لوحة المفاتيح (?)"
            >
              <Keyboard className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setTheaterMode((v) => !v)}
              className={`rounded-lg p-1.5 transition ${theaterMode ? 'bg-blue-600 text-white' : 'bg-white/10 hover:bg-white/20'}`}
              title="وضع السينما"
            >
              <Monitor className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
              title="ملء الشاشة المحمي (F)"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Expand className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
