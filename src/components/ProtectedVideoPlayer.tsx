import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Expand,
  FastForward,
  Gauge,
  Keyboard,
  Loader2,
  Minimize2,
  Monitor,
  Pause,
  Play,
  Repeat,
  Rewind,
  RotateCcw,
  ShieldCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

import { getVideoEmbedInfo, sanitizeMediaSrc } from '../lib/urlSafety';

export interface VideoTimelineNote {
  time: string;
  seconds?: number;
  text: string;
}

export interface ProtectedVideoPlayerHandle {
  seekTo: (seconds: number) => void;
  getCurrentTime: () => number;
  play: () => void;
  pause: () => void;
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
  onEnded?: () => void;
  videoRefExternal?: React.MutableRefObject<HTMLVideoElement | null>;
  playerRef?: React.RefObject<ProtectedVideoPlayerHandle | null>;
}

let ytApiPromise: Promise<any> | null = null;

function loadYouTubeIframeApi(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  const win = window as any;
  if (win.YT?.Player) {
    return Promise.resolve(win.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const prevReady = win.onYouTubeIframeAPIReady;
    win.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      if (win.YT?.Player) resolve(win.YT);
    };
    const existing = document.querySelector<HTMLScriptElement>('script[data-manara-yt-api="1"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.dataset.manaraYtApi = '1';
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Failed loading YouTube IFrame API'));
      };
      document.head.appendChild(script);
    }
    const poll = window.setInterval(() => {
      if (win.YT?.Player) {
        window.clearInterval(poll);
        resolve(win.YT);
      }
    }, 120);
    window.setTimeout(() => window.clearInterval(poll), 12000);
  });
  return ytApiPromise;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export default function ProtectedVideoPlayer({
  src,
  poster,
  title,
  storageKey,
  viewerName = 'طالب المنارة',
  viewerAiId = 'MNR-GUEST',
  notes = [],
  onQuickAddNote,
  onSpeedChange,
  onEnded,
  videoRefExternal,
  playerRef,
}: ProtectedVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timelineRef = useRef<HTMLDivElement | null>(null);
  const internalVideoRef = useRef<HTMLVideoElement | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<any>(null);

  const isPlayingRef = useRef(false);
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const loopARef = useRef<number | null>(null);
  const loopBRef = useRef<number | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const seekFeedbackTimerRef = useRef<number | null>(null);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  const videoEl = () => videoRefExternal?.current || internalVideoRef.current;
  const embedInfo = getVideoEmbedInfo(src);
  const isYouTube = embedInfo.kind === 'iframe' && embedInfo.provider === 'youtube' && Boolean(embedInfo.videoId);
  const isExternalIframe = embedInfo.kind === 'iframe' && !isYouTube;
  const hasCustomControls = !isExternalIframe;
  const safePoster = sanitizeMediaSrc(poster);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isEnded, setIsEnded] = useState(false);
  const [hasStartedOnce, setHasStartedOnce] = useState(false);
  const [ytReady, setYtReady] = useState(false);
  const [ytInitFailed, setYtInitFailed] = useState(false);
  const [ytRetryNonce, setYtRetryNonce] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedPct, setBufferedPct] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [theaterMode, setTheaterMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [securityNotice, setSecurityNotice] = useState('');
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [hoverSeek, setHoverSeek] = useState<{ pct: number; sec: number } | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [skipFeedback, setSkipFeedback] = useState<{ label: string; side: 'left' | 'right' | 'center'; nonce: number } | null>(null);

  isPlayingRef.current = isPlaying;
  currentTimeRef.current = currentTime;
  durationRef.current = duration;
  loopARef.current = loopA;
  loopBRef.current = loopB;

  const [wmPos, setWmPos] = useState({ top: 14, right: 12 });
  const [clockLabel, setClockLabel] = useState(() =>
    new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  );

  // Subtle shifting anti-piracy watermark (kept out of dead-center reading line)
  useEffect(() => {
    const spots = [
      { top: 14, right: 10 },
      { top: 14, right: 66 },
      { top: 72, right: 12 },
      { top: 72, right: 64 },
    ];
    let idx = 0;
    const id = window.setInterval(() => {
      idx = (idx + 1) % spots.length;
      setWmPos(spots[idx]);
      setClockLabel(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
    }, 7500);
    return () => window.clearInterval(id);
  }, []);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (isPlayingRef.current && !speedMenuOpen && !showShortcuts && !isScrubbing) {
      idleTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 2600);
    }
  }, [speedMenuOpen, showShortcuts, isScrubbing]);

  useEffect(() => {
    if (!isPlaying || speedMenuOpen || showShortcuts || isScrubbing) {
      setControlsVisible(true);
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      return;
    }
    revealControls();
    return () => {
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [isPlaying, speedMenuOpen, showShortcuts, isScrubbing, revealControls]);

  const showSkipFlash = (label: string, side: 'left' | 'right' | 'center') => {
    setSkipFeedback({ label, side, nonce: Date.now() });
    if (seekFeedbackTimerRef.current) window.clearTimeout(seekFeedbackTimerRef.current);
    seekFeedbackTimerRef.current = window.setTimeout(() => {
      setSkipFeedback(null);
    }, 650);
  };

  // Mount chromeless YouTube IFrame API Player when URL is YouTube
  useEffect(() => {
    setIsPlaying(false);
    setIsBuffering(false);
    setIsEnded(false);
    setHasStartedOnce(false);
    setCurrentTime(0);
    setDuration(0);
    setBufferedPct(0);
    setYtReady(false);
    setYtInitFailed(false);
    setLoopA(null);
    setLoopB(null);
    setSpeedMenuOpen(false);

    if (!isYouTube || !embedInfo.videoId || !ytHostRef.current) return;

    let cancelled = false;
    const hostEl = ytHostRef.current;
    hostEl.innerHTML = '';
    const mountTarget = document.createElement('div');
    mountTarget.dir = 'ltr';
    mountTarget.className = 'w-full h-full block';
    hostEl.appendChild(mountTarget);

    const disableYouTubeCaptions = (player: any) => {
      if (!player) return;
      try { player.unloadModule?.('captions'); } catch { /* ignore */ }
      try { player.unloadModule?.('cc'); } catch { /* ignore */ }
      try { player.setOption?.('captions', 'track', {}); } catch { /* ignore */ }
      try { player.setOption?.('cc', 'track', {}); } catch { /* ignore */ }
      try { player.setOption?.('captions', 'reload', true); } catch { /* ignore */ }
    };

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled) return;
        const player = new YT.Player(mountTarget, {
          videoId: embedInfo.videoId,
          host: 'https://www.youtube-nocookie.com',
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            iv_load_policy: 3,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            cc_load_policy: 0,
            cc_lang_pref: '',
            hl: 'ar',
            showinfo: 0,
            origin: typeof window !== 'undefined' ? window.location.origin : undefined,
          },
          events: {
            onReady: (e: any) => {
              if (cancelled) return;
              setYtReady(true);
              disableYouTubeCaptions(e.target);
              window.setTimeout(() => {
                if (!cancelled) disableYouTubeCaptions(e.target);
              }, 350);
              const dur = Number(e.target?.getDuration?.() || 0);
              if (dur > 0) setDuration(dur);
              try {
                e.target?.setPlaybackRate?.(speed);
              } catch {
                // ignore
              }
              if (storageKey) {
                const saved = Number(localStorage.getItem(storageKey) || '0');
                if (saved > 1 && dur > 2 && saved < dur - 2) {
                  e.target.seekTo(saved, true);
                  setCurrentTime(saved);
                }
              }
            },
            onApiChange: (e: any) => {
              if (cancelled) return;
              disableYouTubeCaptions(e.target);
            },
            onStateChange: (e: any) => {
              if (cancelled) return;
              const st = e.data;
              const YTState = (window as any).YT?.PlayerState;
              if (st === YTState?.PLAYING) {
                disableYouTubeCaptions(e.target);
                setIsPlaying(true);
                setIsBuffering(false);
                setIsEnded(false);
                setHasStartedOnce(true);
                const dur = Number(e.target?.getDuration?.() || 0);
                if (dur > 0) setDuration(dur);
              } else if (st === YTState?.BUFFERING) {
                disableYouTubeCaptions(e.target);
                setIsBuffering(true);
              } else if (st === YTState?.CUED) {
                disableYouTubeCaptions(e.target);
              } else if (st === YTState?.PAUSED) {
                setIsPlaying(false);
                setIsBuffering(false);
              } else if (st === YTState?.ENDED) {
                try {
                  e.target?.pauseVideo?.();
                } catch {
                  // ignore
                }
                setIsPlaying(false);
                setIsBuffering(false);
                setIsEnded(true);
                onEndedRef.current?.();
              }
            },
            onError: () => {
              if (!cancelled) {
                setYtBufferingReset();
                setYtInitFailed(true);
              }
            },
          },
        });
        ytPlayerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) setYtInitFailed(true);
      });

    function setYtBufferingReset() {
      setIsBuffering(false);
      setIsPlaying(false);
    }

    return () => {
      cancelled = true;
      try {
        ytPlayerRef.current?.destroy?.();
      } catch {
        // ignore
      }
      ytPlayerRef.current = null;
      hostEl.innerHTML = '';
    };
  }, [isYouTube, embedInfo.videoId, src, storageKey, ytRetryNonce]);

  // Smooth YouTube clock & A-B loop & end-screen shield
  useEffect(() => {
    if (!isYouTube) return;
    const timer = window.setInterval(() => {
      const p = ytPlayerRef.current;
      if (!p || typeof p.getCurrentTime !== 'function') return;
      const dur = Number(p.getDuration?.() || 0);
      const t = Number(p.getCurrentTime?.() || 0);
      const loadedFrac = Number(p.getVideoLoadedFraction?.() || 0);
      if (dur > 0) setDuration(dur);
      if (Number.isFinite(loadedFrac) && loadedFrac >= 0) {
        setBufferedPct(Math.min(100, Math.round(loadedFrac * 100)));
      }
      if (Number.isFinite(t)) {
        if (
          loopARef.current !== null &&
          loopBRef.current !== null &&
          loopBRef.current > loopARef.current &&
          t >= loopBRef.current
        ) {
          p.seekTo(loopARef.current, true);
          setCurrentTime(loopARef.current);
          return;
        }
        // Intercept slightly before end so YouTube end-screen recommendations never mount
        if (dur > 3 && t >= dur - 0.7 && isPlayingRef.current) {
          p.pauseVideo?.();
          p.seekTo?.(Math.max(0, dur - 0.75), true);
          setIsPlaying(false);
          setIsEnded(true);
          onEndedRef.current?.();
          return;
        }
        setCurrentTime(t);
        if (storageKey && t > 1) {
          try {
            localStorage.setItem(storageKey, String(t));
          } catch {
            // ignore
          }
        }
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [isYouTube, storageKey]);

  // Restore saved timestamp & disable any HTML5 textTracks / auto-captions
  useEffect(() => {
    if (isYouTube || isExternalIframe) return;
    const v = videoEl();
    if (!v) return;
    const disableTracks = () => {
      try {
        const tracks = v.textTracks;
        if (!tracks) return;
        for (let i = 0; i < tracks.length; i++) {
          tracks[i].mode = 'disabled';
        }
      } catch {
        // ignore
      }
    };
    const saved = storageKey ? Number(localStorage.getItem(storageKey) || '0') : 0;
    const applySavedAndDisable = () => {
      disableTracks();
      if (storageKey && saved > 1 && v.duration && saved < v.duration - 1) {
        v.currentTime = saved;
        setCurrentTime(saved);
      }
    };
    disableTracks();
    v.addEventListener('loadedmetadata', applySavedAndDisable);
    v.addEventListener('loadeddata', disableTracks);
    v.addEventListener('play', disableTracks);
    v.textTracks?.addEventListener?.('addtrack', disableTracks);
    return () => {
      v.removeEventListener('loadedmetadata', applySavedAndDisable);
      v.removeEventListener('loadeddata', disableTracks);
      v.removeEventListener('play', disableTracks);
      v.textTracks?.removeEventListener?.('addtrack', disableTracks);
    };
  }, [src, storageKey, isYouTube, isExternalIframe]);

  // Keep playback rate synced across YouTube and HTML5 video
  useEffect(() => {
    if (isYouTube) {
      try {
        ytPlayerRef.current?.setPlaybackRate?.(speed);
      } catch {
        // ignore
      }
    } else {
      const v = videoEl();
      if (v) v.playbackRate = speed;
    }
    onSpeedChange?.(speed);
  }, [speed, isYouTube]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const triggerNotice = (msg: string) => {
    setSecurityNotice(msg);
    window.setTimeout(() => setSecurityNotice(''), 2600);
  };

  const togglePlay = useCallback(() => {
    revealControls();
    if (isYouTube) {
      const p = ytPlayerRef.current;
      if (!p || !ytReady) return;
      if (isEnded) {
        p.seekTo?.(0, true);
        setCurrentTime(0);
        setIsEnded(false);
        p.playVideo?.();
        setIsPlaying(true);
        setHasStartedOnce(true);
        return;
      }
      if (isPlayingRef.current) {
        p.pauseVideo?.();
        setIsPlaying(false);
      } else {
        p.playVideo?.();
        setIsPlaying(true);
        setHasStartedOnce(true);
      }
      return;
    }

    const v = videoEl();
    if (!v) return;
    if (v.paused) {
      v.play()
        .then(() => {
          setIsPlaying(true);
          setIsEnded(false);
          setHasStartedOnce(true);
        })
        .catch(() => setIsPlaying(false));
    } else {
      v.pause();
      setIsPlaying(false);
    }
  }, [isYouTube, ytReady, isEnded, revealControls]);

  const seekTo = useCallback(
    (sec: number) => {
      const maxDur = durationRef.current || 0;
      const target = Math.max(0, maxDur > 0 ? Math.min(maxDur, sec) : sec);
      if (isYouTube) {
        const p = ytPlayerRef.current;
        if (!p || !ytReady) return;
        p.seekTo?.(target, true);
        try {
          p.unloadModule?.('captions');
          p.unloadModule?.('cc');
          p.setOption?.('captions', 'track', {});
        } catch {
          // ignore
        }
        setCurrentTime(target);
        if (maxDur > 0 && target < maxDur - 1) setIsEnded(false);
        return;
      }
      const v = videoEl();
      if (!v) return;
      const vDur = v.duration || maxDur || target;
      v.currentTime = Math.max(0, Math.min(vDur, target));
      setCurrentTime(v.currentTime);
      setIsEnded(false);
    },
    [isYouTube, ytReady]
  );

  const seekBy = useCallback(
    (deltaSec: number) => {
      const base = isYouTube ? currentTimeRef.current : videoEl()?.currentTime ?? currentTimeRef.current;
      seekTo(base + deltaSec);
      showSkipFlash(deltaSec > 0 ? `+${deltaSec} ث` : `${deltaSec} ث`, deltaSec > 0 ? 'right' : 'left');
      revealControls();
    },
    [isYouTube, seekTo, revealControls]
  );

  // Expose imperative player API for timestamped notes & parent jumps
  useImperativeHandle(
    playerRef,
    () => ({
      seekTo: (sec: number) => {
        seekTo(sec);
        revealControls();
      },
      getCurrentTime: () => {
        if (isYouTube) {
          const t = ytPlayerRef.current?.getCurrentTime?.();
          return Number.isFinite(t) ? t : currentTimeRef.current;
        }
        return videoEl()?.currentTime ?? currentTimeRef.current;
      },
      play: () => {
        if (!isPlayingRef.current) togglePlay();
      },
      pause: () => {
        if (isPlayingRef.current) togglePlay();
      },
    }),
    [isYouTube, seekTo, togglePlay, revealControls]
  );

  const toggleMute = () => {
    revealControls();
    if (isYouTube) {
      const p = ytPlayerRef.current;
      if (!p || !ytReady) return;
      if (isMuted) {
        p.unMute?.();
        p.setVolume?.(Math.round((volume || 1) * 100));
        setIsMuted(false);
      } else {
        p.mute?.();
        setIsMuted(true);
      }
      return;
    }
    const v = videoEl();
    if (!v) return;
    v.muted = !v.muted;
    setIsMuted(v.muted);
  };

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    if (isYouTube) {
      const p = ytPlayerRef.current;
      if (p && ytReady) {
        p.setVolume?.(Math.round(val * 100));
        if (val === 0) {
          p.mute?.();
          setIsMuted(true);
        } else {
          p.unMute?.();
          setIsMuted(false);
        }
      }
      return;
    }
    const v = videoEl();
    if (v) {
      v.volume = val;
      v.muted = val === 0;
      setIsMuted(val === 0);
    }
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
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.code === 'Space' || e.key.toLowerCase() === 'k') {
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
    } else if (e.key === 'Escape') {
      setSpeedMenuOpen(false);
      setShowShortcuts(false);
    } else if (e.key === 'PrintScreen' || ((e.ctrlKey || e.metaKey) && ['s', 'u'].includes(e.key.toLowerCase()))) {
      e.preventDefault();
      triggerNotice('المحتوى المرئي محمي ولا يُسمح بتنزيله.');
    }
  };

  // Interactive pointer scrubber calculations (LTR timeline)
  const computeScrubAtClientX = (clientX: number) => {
    const el = timelineRef.current;
    if (!el || duration <= 0) return null;
    const rect = el.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return { pct: pct * 100, sec: pct * duration };
  };

  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasCustomControls || duration <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsScrubbing(true);
    const info = computeScrubAtClientX(e.clientX);
    if (info) {
      setHoverSeek(info);
      seekTo(info.sec);
    }
  };

  const handleTimelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasCustomControls || duration <= 0) return;
    const info = computeScrubAtClientX(e.clientX);
    if (!info) return;
    setHoverSeek(info);
    if (isScrubbing) {
      seekTo(info.sec);
    }
  };

  const handleTimelinePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isScrubbing) {
      setIsScrubbing(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const loopAPct = duration > 0 && loopA !== null ? Math.min(100, (loopA / duration) * 100) : null;
  const loopBPct = duration > 0 && loopB !== null ? Math.min(100, (loopB / duration) * 100) : null;

  const surfaceHeightClass = isFullscreen
    ? 'h-screen w-screen'
    : theaterMode
      ? 'aspect-video w-full max-w-5xl mx-auto'
      : 'aspect-video w-full';

  const shouldShowHud = controlsVisible || !isPlaying || showShortcuts || speedMenuOpen || isScrubbing;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseMove={revealControls}
      onTouchStart={revealControls}
      onMouseLeave={() => {
        if (isPlaying && !speedMenuOpen && !showShortcuts && !isScrubbing) {
          setControlsVisible(false);
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        triggerNotice('هذا المحتوى محمي داخل المنصة.');
      }}
      onDragStart={(e) => e.preventDefault()}
      className={`group relative select-none overflow-hidden rounded-2xl border border-slate-200/15 bg-[#071124] text-white shadow-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
        theaterMode ? 'ring-1 ring-sky-500/40' : ''
      }`}
    >
      {/* Main Cinema Canvas (explicit LTR to prevent RTL iframe seam artifacts) */}
      <div dir="ltr" className={`relative overflow-hidden bg-[#071124] ${surfaceHeightClass}`}>
        {isYouTube ? (
          <>
            {/* Chromeless non-interactive YouTube container (no fractional CSS scale to prevent GPU compositor split lines) */}
            <div
              ref={ytHostRef}
              dir="ltr"
              className="pointer-events-none absolute inset-0 h-full w-full select-none overflow-hidden bg-[#071124] [&_iframe]:block [&_iframe]:h-full [&_iframe]:w-full [&_iframe]:border-0 [&_iframe]:outline-none [&_iframe]:transform-none"
            />

            {/* Transparent click-shield: reveals controls on tap/click without ever pausing */}
            <div
              role="presentation"
              onClick={revealControls}
              onDoubleClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
                if (relX < 0.3) {
                  seekBy(-10);
                } else if (relX > 0.7) {
                  seekBy(10);
                } else {
                  toggleFullscreen();
                }
              }}
              className="absolute inset-0 z-10 cursor-default bg-transparent"
            />

            {/* Sleek Cinema Curtain when pre-play, paused, loading, or ended (hides all YouTube chrome completely) */}
            {(!isPlaying || isEnded || !ytReady) && (
              <div
                dir="rtl"
                onClick={revealControls}
                className="absolute inset-0 z-20 flex flex-col items-center justify-center overflow-hidden bg-[#071124] p-6 text-center transition-opacity duration-200"
              >
                {safePoster && (
                  <img
                    src={safePoster}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
                  />
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071124]/95 via-[#091731]/70 to-[#071124]/80" />

                <div className="relative z-10 flex flex-col items-center gap-3.5 max-w-lg">
                  {ytInitFailed ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="rounded-2xl border border-rose-500/40 bg-slate-950/90 px-5 py-4 text-xs text-rose-100 space-y-3 shadow-2xl"
                    >
                      <p className="leading-relaxed">
                        تعذر تحميل بث الفيديو في المتصفح؛ قد يكون التضمين مقيداً من المصدر أو الشبكة.
                      </p>
                      <button
                        type="button"
                        onClick={() => setYtRetryNonce((n) => n + 1)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 px-4 py-2 text-xs font-bold text-slate-950 transition"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        إعادة المحاولة
                      </button>
                    </div>
                  ) : !ytReady ? (
                    <div className="flex flex-col items-center gap-3">
                      <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-white/10 backdrop-blur-md">
                        <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
                      </div>
                      <span className="text-xs font-semibold text-slate-200">جاري تجهيز عرض الدرس...</span>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePlay();
                        }}
                        aria-label={isEnded ? 'إعادة مشاهدة الدرس' : 'تشغيل الدرس'}
                        className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-slate-950 shadow-[0_12px_36px_rgba(0,0,0,0.45)] transition-transform duration-200 hover:scale-105 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                      >
                        {isEnded ? (
                          <RotateCcw className="h-7 w-7" />
                        ) : (
                          <Play className="h-7 w-7 fill-current translate-x-[1px]" />
                        )}
                      </button>
                      {title && (
                        <h4 dir="auto" className="text-sm sm:text-base font-bold text-white/95 line-clamp-2 bidi-safe">
                          {title}
                        </h4>
                      )}
                      <span className="text-xs text-slate-300 font-medium">
                        {isEnded
                          ? 'انتهى الدرس · اضغط زر التشغيل للإعادة'
                          : hasStartedOnce
                            ? `متوقف مؤقتاً عند ${formatClock(currentTime)} · اضغط زر التشغيل للمتابعة`
                            : 'اضغط زر التشغيل لبدء المشاهدة'}
                      </span>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Buffering spinner during active playback */}
            {isPlaying && isBuffering && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-950/75">
                  <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
                </div>
              </div>
            )}
          </>
        ) : isExternalIframe ? (
          <iframe
            src={embedInfo.src}
            title={title || 'درس مرئي'}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="block h-full w-full border-0 bg-[#071124]"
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
              onClick={revealControls}
              onDoubleClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
                if (relX < 0.3) seekBy(-10);
                else if (relX > 0.7) seekBy(10);
                else toggleFullscreen();
              }}
              onPlay={() => {
                setIsPlaying(true);
                setIsBuffering(false);
                setIsEnded(false);
                setHasStartedOnce(true);
              }}
              onPause={() => setIsPlaying(false)}
              onWaiting={() => setIsBuffering(true)}
              onCanPlay={() => setIsBuffering(false)}
              onEnded={() => {
                setIsPlaying(false);
                setIsBuffering(false);
                setIsEnded(true);
                onEndedRef.current?.();
              }}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
              onProgress={(e) => {
                const v = e.currentTarget;
                if (v.duration > 0 && v.buffered.length > 0) {
                  const end = v.buffered.end(v.buffered.length - 1);
                  setBufferedPct(Math.min(100, Math.round((end / v.duration) * 100)));
                }
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                if (loopA !== null && loopB !== null && loopB > loopA && t >= loopB) {
                  e.currentTarget.currentTime = loopA;
                  setCurrentTime(loopA);
                  return;
                }
                setCurrentTime(t);
                if (storageKey && t > 1) {
                  try {
                    localStorage.setItem(storageKey, String(t));
                  } catch {
                    // ignore
                  }
                }
              }}
              className="block h-full w-full cursor-default object-contain bg-[#071124] border-0 outline-none"
            />

            {!isPlaying && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#071124]/45">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label="تشغيل الفيديو"
                  className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-slate-950 shadow-2xl transition-transform hover:scale-105 cursor-pointer"
                >
                  {isEnded ? (
                    <RotateCcw className="h-7 w-7" />
                  ) : (
                    <Play className="h-7 w-7 fill-current translate-x-[1px]" />
                  )}
                </button>
              </div>
            )}

            {isPlaying && isBuffering && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-950/65 backdrop-blur-sm">
                  <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
                </div>
              </div>
            )}
          </>
        )}

        {/* Double-click / Skip Feedback Indicator */}
        {skipFeedback && (
          <div
            key={skipFeedback.nonce}
            dir="rtl"
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-30 rounded-full bg-slate-950/85 px-4 py-2 text-xs font-bold text-white shadow-lg ${
              skipFeedback.side === 'left'
                ? 'left-6'
                : skipFeedback.side === 'right'
                  ? 'right-6'
                  : 'left-1/2 -translate-x-1/2'
            }`}
          >
            {skipFeedback.label}
          </div>
        )}

        {/* Clean Unobtrusive Shifting Watermark */}
        <div
          aria-hidden="true"
          dir="rtl"
          style={{ top: `${wmPos.top}%`, right: `${wmPos.right}%` }}
          className="pointer-events-none absolute z-20 select-none text-[11px] font-semibold text-white/35 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] transition-all duration-1000"
        >
          {viewerName} · <span className="font-code-ltr">{viewerAiId}</span> · {clockLabel}
        </div>

        {/* Floating Top Scrim Header (Auto-hides cleanly during playback) */}
        <div
          dir="rtl"
          className={`pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-3 bg-gradient-to-b from-[#071124]/70 via-[#071124]/20 to-transparent px-4 pt-3 pb-6 transition-opacity duration-200 ${
            shouldShowHud ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
            <span dir="auto" className="truncate text-xs font-bold text-white/95 bidi-safe">
              {title || 'مشغل الدروس'}
            </span>
          </div>
          <span className="font-code-ltr text-[10px] text-white/65 shrink-0">{viewerAiId}</span>
        </div>

        {/* Security Notice Toast */}
        {securityNotice && (
          <div dir="rtl" className="pointer-events-none absolute top-12 left-4 z-40 rounded-xl bg-slate-950/90 border border-white/15 px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
            {securityNotice}
          </div>
        )}

        {/* Floating Bottom Scrim & Sleek Transport Controls */}
        {hasCustomControls && (
          <div
            className={`absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[#071124]/85 via-[#071124]/35 to-transparent px-3.5 sm:px-4 pt-8 pb-3 transition-opacity duration-200 ${
              shouldShowHud ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Interactive LTR Precision Timeline Scrubber */}
            <div
              ref={timelineRef}
              dir="ltr"
              onPointerDown={handleTimelinePointerDown}
              onPointerMove={handleTimelinePointerMove}
              onPointerUp={handleTimelinePointerUp}
              onPointerLeave={() => {
                if (!isScrubbing) setHoverSeek(null);
              }}
              role="slider"
              aria-label="شريط تقدم الفيديو"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration || 100)}
              aria-valuenow={Math.round(currentTime)}
              className="group/bar relative mb-2.5 flex h-4 cursor-pointer items-center touch-none"
            >
              {/* Hover timestamp preview */}
              {hoverSeek && (
                <div
                  style={{ left: `${hoverSeek.pct}%` }}
                  className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-md bg-slate-950/95 border border-white/15 px-1.5 py-0.5 font-code-ltr text-[10px] font-semibold text-white shadow"
                >
                  {formatClock(hoverSeek.sec)}
                </div>
              )}

              <div className="relative h-1 w-full rounded-full bg-white/25 transition-all group-hover/bar:h-1.5">
                {/* Buffered Fill */}
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-white/30"
                  style={{ width: `${bufferedPct}%` }}
                />
                {/* A-B Loop Highlight */}
                {loopAPct !== null && loopBPct !== null && loopBPct > loopAPct && (
                  <div
                    className="absolute inset-y-0 rounded-full bg-emerald-400/75"
                    style={{ left: `${loopAPct}%`, width: `${loopBPct - loopAPct}%` }}
                  />
                )}
                {/* Played Fill */}
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-sky-400"
                  style={{ width: `${progressPct}%` }}
                />
                {/* Scrubber Thumb */}
                <div
                  style={{ left: `${progressPct}%` }}
                  className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow opacity-0 scale-75 transition group-hover/bar:opacity-100 group-hover/bar:scale-100"
                />

                {/* Note Markers */}
                {duration > 0 &&
                  notes.map((n, i) => {
                    const sec = typeof n.seconds === 'number' ? n.seconds : parseInt(n.time, 10) || 0;
                    const pct = Math.max(0, Math.min(100, (sec / duration) * 100));
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          seekTo(sec);
                        }}
                        title={`${n.time}: ${n.text}`}
                        style={{ left: `${pct}%` }}
                        className="absolute top-1/2 h-2.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300 hover:scale-125 transition"
                      />
                    );
                  })}
              </div>
            </div>

            {/* Single Clean Control Row */}
            <div dir="ltr" className="flex items-center justify-between gap-2 text-xs">
              {/* Left (LTR): Play, Skip, Volume, Clock */}
              <div className="flex items-center gap-1 sm:gap-1.5">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-slate-950 hover:bg-sky-100 transition shrink-0"
                  title="تشغيل / إيقاف (Space)"
                  aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                >
                  {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current translate-x-[0.5px]" />}
                </button>

                <button
                  type="button"
                  onClick={() => seekBy(-10)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-white/85 hover:bg-white/15 hover:text-white transition shrink-0"
                  title="تراجع 10 ثوانٍ"
                  aria-label="تراجع 10 ثوانٍ"
                >
                  <Rewind className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => seekBy(10)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-white/85 hover:bg-white/15 hover:text-white transition shrink-0"
                  title="تقدم 10 ثوانٍ"
                  aria-label="تقدم 10 ثوانٍ"
                >
                  <FastForward className="w-4 h-4" />
                </button>

                <div className="group/vol flex items-center gap-1">
                  <button
                    type="button"
                    onClick={toggleMute}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-white/85 hover:bg-white/15 hover:text-white transition shrink-0"
                    title="كتم الصوت (M)"
                    aria-label="الصوت"
                  >
                    {isMuted || volume === 0 ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    aria-label="مستوى الصوت"
                    className="hidden sm:block w-16 h-1 accent-sky-400 cursor-pointer"
                  />
                </div>

                <span className="ml-1 font-code-ltr text-[11px] font-medium text-white/85 tabular-nums whitespace-nowrap">
                  {formatClock(currentTime)} <span className="text-white/45">/</span> {formatClock(duration)}
                </span>
              </div>

              {/* Right (LTR): Quick Note, A-B Loop, Speed Popover, Shortcuts, Theater, Fullscreen */}
              <div className="flex items-center gap-1 shrink-0">
                {onQuickAddNote && (
                  <button
                    type="button"
                    onClick={() => onQuickAddNote(currentTime, formatClock(currentTime))}
                    dir="rtl"
                    className="hidden sm:inline-flex items-center gap-1 rounded-lg bg-white/12 hover:bg-white/20 px-2.5 h-8 text-[11px] font-semibold text-white whitespace-nowrap transition"
                    title="إضافة ملاحظة عند اللحظة الحالية"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5 text-sky-300" />
                    <span>ملاحظة</span>
                  </button>
                )}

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
                      ? 'تكرار مقطع (تحديد A)'
                      : loopB === null
                        ? 'تكرار مقطع (تحديد B)'
                        : 'إلغاء التكرار'
                  }
                  className={`flex items-center gap-1 rounded-lg px-2 h-8 font-code-ltr text-[11px] font-semibold transition whitespace-nowrap ${
                    loopA !== null && loopB !== null
                      ? 'bg-emerald-500 text-slate-950'
                      : loopA !== null
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-white/80 hover:bg-white/15 hover:text-white'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">
                    {loopA === null ? 'A-B' : loopB === null ? `A ${formatClock(loopA)}` : 'Loop'}
                  </span>
                </button>

                {/* Compact Speed Dropdown Popover */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setSpeedMenuOpen((v) => !v)}
                    className={`flex items-center gap-1 rounded-lg px-2 h-8 font-code-ltr text-[11px] font-bold transition whitespace-nowrap ${
                      speed !== 1 ? 'bg-sky-500/25 text-sky-300' : 'text-white/85 hover:bg-white/15 hover:text-white'
                    }`}
                    title="سرعة التشغيل"
                  >
                    <Gauge className="w-3.5 h-3.5" />
                    <span>{speed}x</span>
                  </button>

                  {speedMenuOpen && (
                    <div
                      dir="rtl"
                      className="absolute bottom-10 right-0 z-50 w-28 rounded-xl border border-white/15 bg-slate-950/95 p-1 shadow-2xl backdrop-blur-md"
                    >
                      {SPEED_OPTIONS.map((sp) => (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => {
                            setSpeed(sp);
                            setSpeedMenuOpen(false);
                          }}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 font-code-ltr text-xs font-semibold transition ${
                            speed === sp ? 'bg-sky-500 text-slate-950' : 'text-slate-200 hover:bg-white/10'
                          }`}
                        >
                          <span>{sp}x</span>
                          {speed === sp && <Check className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowShortcuts((s) => !s)}
                  className={`hidden sm:flex h-8 w-8 items-center justify-center rounded-lg transition ${
                    showShortcuts ? 'bg-sky-500 text-slate-950' : 'text-white/80 hover:bg-white/15 hover:text-white'
                  }`}
                  title="اختصارات لوحة المفاتيح (?)"
                  aria-label="الاختصارات"
                >
                  <Keyboard className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setTheaterMode((v) => !v)}
                  className={`hidden md:flex h-8 w-8 items-center justify-center rounded-lg transition ${
                    theaterMode ? 'bg-sky-500 text-slate-950' : 'text-white/80 hover:bg-white/15 hover:text-white'
                  }`}
                  title="وضع المسرح"
                  aria-label="وضع المسرح"
                >
                  <Monitor className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-white/85 hover:bg-white/15 hover:text-white transition"
                  title="ملء الشاشة (F)"
                  aria-label="ملء الشاشة"
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Expand className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Keyboard Shortcuts Overlay */}
        {showShortcuts && (
          <div
            onClick={() => setShowShortcuts(false)}
            className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs rounded-2xl border border-white/15 bg-slate-950 p-4 text-xs space-y-3 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <span className="font-bold text-white">اختصارات المشغل</span>
                <button
                  type="button"
                  onClick={() => setShowShortcuts(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-2 text-slate-200">
                <div className="flex items-center justify-between">
                  <span>تشغيل / إيقاف</span>
                  <kbd className="font-code-ltr rounded bg-white/10 px-2 py-0.5 text-[11px]">Space / K</kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>تقديم / تراجع 10ث</span>
                  <kbd className="font-code-ltr rounded bg-white/10 px-2 py-0.5 text-[11px]">← / →</kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>كتم الصوت</span>
                  <kbd className="font-code-ltr rounded bg-white/10 px-2 py-0.5 text-[11px]">M</kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>ملء الشاشة</span>
                  <kbd className="font-code-ltr rounded bg-white/10 px-2 py-0.5 text-[11px]">F</kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>الاختصارات</span>
                  <kbd className="font-code-ltr rounded bg-white/10 px-2 py-0.5 text-[11px]">H / ?</kbd>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
