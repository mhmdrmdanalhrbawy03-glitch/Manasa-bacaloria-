import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Expand,
  FastForward,
  Gauge,
  Keyboard,
  Loader2,
  Maximize2,
  Minimize2,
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
  theaterExpanded?: boolean;
  onTheaterChange?: (expanded: boolean) => void;
  isWatched?: boolean;
  onMarkWatched?: () => void;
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

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export default function ProtectedVideoPlayer({
  src,
  poster,
  title,
  storageKey,
  viewerName = 'طالب المنارة',
  viewerAiId = 'MNR-GUEST',
  notes = [],
  theaterExpanded,
  onTheaterChange,
  isWatched,
  onMarkWatched,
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
  const centerPulseTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const hold2xTimerRef = useRef<number | null>(null);
  const isHolding2xRef = useRef(false);
  const baseSpeedRef = useRef(1);
  const skipAccumRef = useRef<{ side: 'left' | 'right'; total: number; lastAt: number }>({
    side: 'right',
    total: 0,
    lastAt: 0,
  });
  const clickTapRef = useRef<{ time: number; x: number; side: 'left' | 'center' | 'right'; timer: number | null }>({
    time: 0,
    x: 0,
    side: 'center',
    timer: null,
  });
  const suppressClickUntilRef = useRef(0);
  const activeSeekZoneRef = useRef<{ side: 'left' | 'right'; expiresAt: number }>({
    side: 'right',
    expiresAt: 0,
  });

  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  const onSpeedChangeRef = useRef(onSpeedChange);
  onSpeedChangeRef.current = onSpeedChange;
  const speedRef = useRef(1);
  const isScrubbingRef = useRef(false);
  const speedMenuOpenRef = useRef(false);
  const showShortcutsRef = useRef(false);
  const toggleFullscreenRef = useRef<() => void>(() => {});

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
  const [isHolding2x, setIsHolding2x] = useState(false);
  const [internalTheaterMode, setInternalTheaterMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [securityNotice, setSecurityNotice] = useState('');
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [hoverSeek, setHoverSeek] = useState<{ pct: number; sec: number } | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubPct, setScrubPct] = useState<number | null>(null);
  const [skipFeedback, setSkipFeedback] = useState<{ label: string; side: 'left' | 'right'; nonce: number } | null>(null);
  const [centerPulse, setCenterPulse] = useState<{ kind: 'play' | 'pause'; nonce: number } | null>(null);

  const theaterMode = typeof theaterExpanded === 'boolean' ? theaterExpanded : internalTheaterMode;

  const setTheaterMode = useCallback(
    (nextVal: boolean) => {
      if (onTheaterChange) onTheaterChange(nextVal);
      else setInternalTheaterMode(nextVal);
    },
    [onTheaterChange]
  );

  isPlayingRef.current = isPlaying;
  currentTimeRef.current = currentTime;
  durationRef.current = duration;
  loopARef.current = loopA;
  loopBRef.current = loopB;
  speedRef.current = speed;
  isScrubbingRef.current = isScrubbing;
  speedMenuOpenRef.current = speedMenuOpen;
  showShortcutsRef.current = showShortcuts;

  const [wmPos, setWmPos] = useState({ top: 14, right: 12 });
  const [clockLabel, setClockLabel] = useState(() =>
    new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  );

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
    }, 8500);
    return () => window.clearInterval(id);
  }, []);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      if (seekFeedbackTimerRef.current) window.clearTimeout(seekFeedbackTimerRef.current);
      if (centerPulseTimerRef.current) window.clearTimeout(centerPulseTimerRef.current);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      if (hold2xTimerRef.current) window.clearTimeout(hold2xTimerRef.current);
      if (clickTapRef.current.timer) window.clearTimeout(clickTapRef.current.timer);
    };
  }, []);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (
      isPlayingRef.current &&
      !speedMenuOpenRef.current &&
      !showShortcutsRef.current &&
      !isScrubbingRef.current &&
      !isHolding2xRef.current
    ) {
      idleTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 2600);
    }
  }, []);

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

  const applyPlaybackRate = useCallback(
    (rate: number) => {
      if (isYouTube) {
        try {
          ytPlayerRef.current?.setPlaybackRate?.(rate);
        } catch {
          // ignore
        }
      } else {
        const v = videoEl();
        if (v) v.playbackRate = rate;
      }
    },
    [isYouTube]
  );

  const showCenterPulse = useCallback((kind: 'play' | 'pause') => {
    setCenterPulse({ kind, nonce: Date.now() });
    if (centerPulseTimerRef.current) window.clearTimeout(centerPulseTimerRef.current);
    centerPulseTimerRef.current = window.setTimeout(() => setCenterPulse(null), 500);
  }, []);

  const showSkipFlash = useCallback((deltaSec: number) => {
    const side: 'left' | 'right' = deltaSec > 0 ? 'right' : 'left';
    const now = Date.now();
    if (skipAccumRef.current.side === side && now - skipAccumRef.current.lastAt < 850) {
      skipAccumRef.current.total += Math.abs(deltaSec);
    } else {
      skipAccumRef.current.side = side;
      skipAccumRef.current.total = Math.abs(deltaSec);
    }
    skipAccumRef.current.lastAt = now;
    const total = skipAccumRef.current.total;
    setSkipFeedback({
      label: side === 'right' ? `+${total} ث` : `-${total} ث`,
      side,
      nonce: now,
    });
    if (seekFeedbackTimerRef.current) window.clearTimeout(seekFeedbackTimerRef.current);
    seekFeedbackTimerRef.current = window.setTimeout(() => {
      setSkipFeedback(null);
    }, 680);
  }, []);

  const triggerNotice = useCallback((msg: string) => {
    setSecurityNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setSecurityNotice(''), 2400);
  }, []);

  // Press-and-hold 2x speed (YouTube-style, never interrupts or destroys playback!)
  const startHold2xTimer = useCallback(() => {
    if (!hasCustomControls) return;
    if (hold2xTimerRef.current) window.clearTimeout(hold2xTimerRef.current);
    hold2xTimerRef.current = window.setTimeout(() => {
      hold2xTimerRef.current = null;
      if (!isPlayingRef.current) return;
      isHolding2xRef.current = true;
      suppressClickUntilRef.current = Date.now() + 60000;
      baseSpeedRef.current = speedRef.current;
      setIsHolding2x(true);
      applyPlaybackRate(2);
    }, 290);
  }, [hasCustomControls, applyPlaybackRate]);

  const stopHold2x = useCallback(() => {
    if (hold2xTimerRef.current) {
      window.clearTimeout(hold2xTimerRef.current);
      hold2xTimerRef.current = null;
    }
    if (isHolding2xRef.current) {
      isHolding2xRef.current = false;
      setIsHolding2x(false);
      applyPlaybackRate(baseSpeedRef.current);
      suppressClickUntilRef.current = Date.now() + 280;
      revealControls();
    }
  }, [applyPlaybackRate, revealControls]);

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
    setScrubPct(null);
    stopHold2x();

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
                e.target?.setPlaybackRate?.(baseSpeedRef.current);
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
                stopHold2x();
                onEndedRef.current?.();
              }
            },
            onError: () => {
              if (!cancelled) {
                setIsBuffering(false);
                setIsPlaying(false);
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
    // Mount strictly once per video URL — never tear down player on scrub/speed/UI toggles
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isYouTube, embedInfo.videoId, src, storageKey, ytRetryNonce]);

  // Smooth YouTube clock & A-B loop (never prematurely stops the video!)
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
        if (!isScrubbingRef.current) {
          setCurrentTime(t);
        }
        if (storageKey && t > 1) {
          try {
            localStorage.setItem(storageKey, String(t));
          } catch {
            // ignore
          }
        }
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [isYouTube, storageKey]);

  // Restore saved timestamp & disable any HTML5 textTracks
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

  // Keep playback rate synced when user changes base speed
  useEffect(() => {
    baseSpeedRef.current = speed;
    if (!isHolding2xRef.current) {
      applyPlaybackRate(speed);
    }
    onSpeedChangeRef.current?.(speed);
  }, [speed, applyPlaybackRate]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = useCallback(
    (withPulse = false) => {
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
          if (withPulse) showCenterPulse('play');
          return;
        }
        if (isPlayingRef.current) {
          p.pauseVideo?.();
          setIsPlaying(false);
          if (withPulse) showCenterPulse('pause');
        } else {
          p.playVideo?.();
          setIsPlaying(true);
          setHasStartedOnce(true);
          if (withPulse) showCenterPulse('play');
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
            if (withPulse) showCenterPulse('play');
          })
          .catch(() => setIsPlaying(false));
      } else {
        v.pause();
        setIsPlaying(false);
        if (withPulse) showCenterPulse('pause');
      }
    },
    [isYouTube, ytReady, isEnded, revealControls, showCenterPulse]
  );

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
      showSkipFlash(deltaSec);
      revealControls();
    },
    [isYouTube, seekTo, showSkipFlash, revealControls]
  );

  // Unified YouTube-style tap / double-tap / rapid multi-tap ±10s seek handler
  const handleStageTap = useCallback(
    (clientX: number, rect: DOMRect) => {
      const now = Date.now();
      if (now < suppressClickUntilRef.current) return;
      const relX = (clientX - rect.left) / Math.max(1, rect.width);
      const side: 'left' | 'center' | 'right' = relX < 0.35 ? 'left' : relX > 0.65 ? 'right' : 'center';
      const prev = clickTapRef.current;

      // Rapid multi-tap continuation (YouTube style: +10s -> +20s -> +30s with zero pausing!)
      if (
        (side === 'left' || side === 'right') &&
        activeSeekZoneRef.current.side === side &&
        now < activeSeekZoneRef.current.expiresAt
      ) {
        if (prev.timer) {
          window.clearTimeout(prev.timer);
          clickTapRef.current.timer = null;
        }
        activeSeekZoneRef.current = { side, expiresAt: now + 850 };
        seekBy(side === 'left' ? -10 : 10);
        return;
      }

      // Second tap completes a double-tap
      if (prev.timer && now - prev.time < 320 && prev.side === side) {
        window.clearTimeout(prev.timer);
        clickTapRef.current.timer = null;
        clickTapRef.current.time = 0;
        if (side === 'left') {
          activeSeekZoneRef.current = { side: 'left', expiresAt: now + 850 };
          seekBy(-10);
        } else if (side === 'right') {
          activeSeekZoneRef.current = { side: 'right', expiresAt: now + 850 };
          seekBy(10);
        } else {
          toggleFullscreenRef.current();
        }
        return;
      }

      if (prev.timer) window.clearTimeout(prev.timer);
      clickTapRef.current = {
        time: now,
        x: clientX,
        side,
        timer: window.setTimeout(() => {
          clickTapRef.current.timer = null;
          if (!isHolding2xRef.current) {
            togglePlay(true);
          }
        }, 250),
      };
    },
    [seekBy, togglePlay]
  );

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
        if (!isPlayingRef.current) togglePlay(false);
      },
      pause: () => {
        if (isPlayingRef.current) togglePlay(false);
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
    const clamped = Math.max(0, Math.min(1, Number(val.toFixed(2))));
    setVolume(clamped);
    if (isYouTube) {
      const p = ytPlayerRef.current;
      if (p && ytReady) {
        p.setVolume?.(Math.round(clamped * 100));
        if (clamped === 0) {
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
      v.volume = clamped;
      v.muted = clamped === 0;
      setIsMuted(clamped === 0);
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
      // Fallback: expand to theater mode cleanly inside the page/iframe
      setTheaterMode(!theaterMode);
      triggerNotice(theaterMode ? 'تم تصغير وضع العرض.' : 'تم تكبير وضع المسرح.');
    }
  };
  toggleFullscreenRef.current = toggleFullscreen;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const key = e.key.toLowerCase();
    if (e.code === 'Space' || key === 'k') {
      e.preventDefault();
      togglePlay(true);
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      seekBy(-5);
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      seekBy(5);
    } else if (key === 'j') {
      e.preventDefault();
      seekBy(-10);
    } else if (key === 'l') {
      e.preventDefault();
      seekBy(10);
    } else if (e.code === 'ArrowUp') {
      e.preventDefault();
      handleVolumeChange((isMuted ? 0 : volume) + 0.05);
      revealControls();
    } else if (e.code === 'ArrowDown') {
      e.preventDefault();
      handleVolumeChange((isMuted ? 0 : volume) - 0.05);
      revealControls();
    } else if (key === 'm') {
      toggleMute();
    } else if (key === 'f') {
      toggleFullscreen();
    } else if (key === 't') {
      setTheaterMode(!theaterMode);
    } else if (e.key === '>' || (e.shiftKey && e.code === 'Period')) {
      const idx = SPEED_OPTIONS.indexOf(speed);
      if (idx >= 0 && idx < SPEED_OPTIONS.length - 1) {
        const next = SPEED_OPTIONS[idx + 1];
        setSpeed(next);
        triggerNotice(`السرعة: ${next}x`);
      }
    } else if (e.key === '<' || (e.shiftKey && e.code === 'Comma')) {
      const idx = SPEED_OPTIONS.indexOf(speed);
      if (idx > 0) {
        const next = SPEED_OPTIONS[idx - 1];
        setSpeed(next);
        triggerNotice(`السرعة: ${next}x`);
      }
    } else if (/^[0-9]$/.test(e.key) && duration > 0) {
      e.preventDefault();
      const target = (Number(e.key) / 10) * duration;
      seekTo(target);
      revealControls();
    } else if (e.key === '?' || key === 'h') {
      setShowShortcuts((s) => !s);
    } else if (e.key === 'Escape') {
      setSpeedMenuOpen(false);
      setShowShortcuts(false);
    } else if (e.key === 'PrintScreen' || ((e.ctrlKey || e.metaKey) && ['s', 'u'].includes(key))) {
      e.preventDefault();
      triggerNotice('المحتوى المرئي محمي ولا يُسمح بتنزيله.');
    }
  };

  // Interactive pointer scrubber calculations (LTR timeline with instant visual feedback)
  const computeScrubAtClientX = (clientX: number) => {
    const el = timelineRef.current;
    if (!el || duration <= 0) return null;
    const rect = el.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return { pct: pct * 100, sec: pct * duration };
  };

  const handleTimelinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasCustomControls || duration <= 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsScrubbing(true);
    const info = computeScrubAtClientX(e.clientX);
    if (info) {
      setHoverSeek(info);
      setScrubPct(info.pct);
      setCurrentTime(info.sec);
    }
  };

  const handleTimelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasCustomControls || duration <= 0) return;
    const info = computeScrubAtClientX(e.clientX);
    if (!info) return;
    setHoverSeek(info);
    if (isScrubbing) {
      setScrubPct(info.pct);
      setCurrentTime(info.sec);
    }
  };

  const handleTimelinePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isScrubbing) {
      const info = computeScrubAtClientX(e.clientX);
      setIsScrubbing(false);
      setScrubPct(null);
      if (info) {
        seekTo(info.sec);
      }
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const displayProgressPct =
    scrubPct !== null ? scrubPct : duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const loopAPct = duration > 0 && loopA !== null ? Math.min(100, (loopA / duration) * 100) : null;
  const loopBPct = duration > 0 && loopB !== null ? Math.min(100, (loopB / duration) * 100) : null;

  const surfaceHeightClass = isFullscreen
    ? 'h-screen w-screen'
    : theaterMode
      ? 'aspect-video w-full max-h-[78vh] mx-auto'
      : 'aspect-video w-full';

  const shouldShowHud = controlsVisible || !isPlaying || showShortcuts || speedMenuOpen || isScrubbing || isHolding2x;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseMove={revealControls}
      onTouchStart={revealControls}
      onMouseLeave={() => {
        stopHold2x();
        if (isPlaying && !speedMenuOpen && !showShortcuts && !isScrubbing) {
          setControlsVisible(false);
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        triggerNotice('هذا المحتوى محمي داخل المنصة.');
      }}
      onDragStart={(e) => e.preventDefault()}
      className={`group @container relative select-none overflow-hidden rounded-2xl border border-slate-200/15 bg-[#050C1A] text-white shadow-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
        theaterMode ? 'ring-1 ring-sky-400/50' : ''
      }`}
    >
      {/* Main Cinema Canvas (explicit LTR to prevent RTL iframe seam artifacts) */}
      <div dir="ltr" className={`relative overflow-hidden bg-[#050C1A] ${surfaceHeightClass}`}>
        {isYouTube ? (
          <>
            <div
              ref={ytHostRef}
              dir="ltr"
              className="pointer-events-none absolute inset-0 h-full w-full select-none overflow-hidden bg-[#050C1A] [&_iframe]:block [&_iframe]:h-full [&_iframe]:w-full [&_iframe]:border-0 [&_iframe]:outline-none [&_iframe]:transform-none"
            />

            {/* Transparent YouTube Gesture Surface: single tap play/pause, double tap ±10s, hold 2x */}
            <div
              role="presentation"
              onPointerDown={(e) => {
                if (e.button !== 0 && e.pointerType === 'mouse') return;
                revealControls();
                startHold2xTimer();
              }}
              onPointerUp={() => stopHold2x()}
              onPointerCancel={() => stopHold2x()}
              onClick={(e) => {
                handleStageTap(e.clientX, e.currentTarget.getBoundingClientRect());
              }}
              className="absolute inset-0 z-10 cursor-pointer bg-transparent touch-manipulation"
            />

            {/* YouTube-style overlay: opaque only before first play / loading / ended; translucent when paused so the video frame stays visible! */}
            {(!hasStartedOnce || isEnded || !ytReady || ytInitFailed) ? (
              <div
                dir="rtl"
                onClick={(e) => {
                  if (ytReady && !ytInitFailed) {
                    handleStageTap(e.clientX, e.currentTarget.getBoundingClientRect());
                  } else {
                    e.stopPropagation();
                  }
                }}
                className="absolute inset-0 z-20 flex flex-col items-center justify-center overflow-hidden bg-[#050C1A] p-6 text-center transition-opacity duration-200 cursor-pointer"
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
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050C1A]/95 via-[#07142B]/65 to-[#050C1A]/75" />

                <div className="relative z-10 flex flex-col items-center gap-3.5 max-w-lg">
                  {ytInitFailed ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="rounded-2xl border border-rose-500/40 bg-slate-950/95 px-5 py-4 text-xs text-rose-100 space-y-3 shadow-2xl cursor-default"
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
                      <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-slate-900/80">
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
                          togglePlay(true);
                        }}
                        aria-label={isEnded ? 'إعادة مشاهدة الدرس' : 'تشغيل الدرس'}
                        className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-slate-950 shadow-[0_12px_36px_rgba(0,0,0,0.5)] transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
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
                          ? 'انتهى الدرس · اضغط للإعادة'
                          : 'اضغط للتشغيل · ضغطتان للتقديم/التراجع · ضغط مطول لتسريع 2x'}
                      </span>
                    </>
                  )}
                </div>
              </div>
            ) : !isPlaying ? (
              <div
                onClick={(e) => {
                  handleStageTap(e.clientX, e.currentTarget.getBoundingClientRect());
                }}
                className="absolute inset-0 z-[15] flex items-center justify-center bg-black/20 cursor-pointer touch-manipulation"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlay(true);
                  }}
                  aria-label="متابعة التشغيل"
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-white/95 text-slate-950 shadow-2xl transition-transform hover:scale-105 active:scale-95 cursor-pointer"
                >
                  <Play className="h-6 w-6 fill-current translate-x-[1px]" />
                </button>
              </div>
            ) : null}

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
            className="block h-full w-full border-0 bg-[#050C1A]"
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
              onPointerDown={(e) => {
                if (e.button !== 0 && e.pointerType === 'mouse') return;
                revealControls();
                startHold2xTimer();
              }}
              onPointerUp={() => stopHold2x()}
              onPointerCancel={() => stopHold2x()}
              onClick={(e) => {
                handleStageTap(e.clientX, e.currentTarget.getBoundingClientRect());
              }}
              onPlay={() => {
                setIsPlaying(true);
                setIsBuffering(false);
                setIsEnded(false);
                setHasStartedOnce(true);
              }}
              onPause={() => {
                setIsPlaying(false);
                stopHold2x();
              }}
              onWaiting={() => setIsBuffering(true)}
              onCanPlay={() => setIsBuffering(false)}
              onEnded={() => {
                setIsPlaying(false);
                setIsBuffering(false);
                setIsEnded(true);
                stopHold2x();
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
                if (!isScrubbing) {
                  setCurrentTime(t);
                }
                if (storageKey && t > 1) {
                  try {
                    localStorage.setItem(storageKey, String(t));
                  } catch {
                    // ignore
                  }
                }
              }}
              className="block h-full w-full cursor-pointer object-contain bg-[#050C1A] border-0 outline-none touch-manipulation"
            />

            {!isPlaying && (
              <div
                onClick={(e) => handleStageTap(e.clientX, e.currentTarget.getBoundingClientRect())}
                className="absolute inset-0 z-10 flex items-center justify-center bg-black/25 cursor-pointer touch-manipulation"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlay(true);
                  }}
                  aria-label="تشغيل الفيديو"
                  className="flex h-16 w-16 items-center justify-center rounded-full bg-white/95 text-slate-950 shadow-2xl transition-transform hover:scale-105 active:scale-95 cursor-pointer"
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
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-950/75">
                  <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
                </div>
              </div>
            )}
          </>
        )}

        {/* YouTube-style Press-and-Hold 2x Speed Pill */}
        {isHolding2x && (
          <div
            dir="ltr"
            className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-40 inline-flex items-center gap-1.5 rounded-full bg-black/80 border border-white/15 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xl"
          >
            <span className="font-code-ltr">2x</span>
            <FastForward className="w-3.5 h-3.5 fill-current text-sky-400" />
          </div>
        )}

        {/* Center Play/Pause Flash Icon */}
        {centerPulse && (
          <div
            key={centerPulse.nonce}
            className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
          >
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/55 text-white animate-ping [animation-duration:450ms] [animation-iteration-count:1]">
              {centerPulse.kind === 'play' ? (
                <Play className="w-7 h-7 fill-current translate-x-[1px]" />
              ) : (
                <Pause className="w-7 h-7 fill-current" />
              )}
            </div>
          </div>
        )}

        {/* YouTube-style Double-Tap / Multi-Tap Curved Side Ripple Feedback */}
        {skipFeedback && (
          <div
            key={skipFeedback.nonce}
            dir="rtl"
            className={`pointer-events-none absolute inset-y-0 z-30 flex w-[38%] flex-col items-center justify-center gap-1.5 bg-white/15 transition-opacity ${
              skipFeedback.side === 'left'
                ? 'left-0 rounded-r-full'
                : 'right-0 rounded-l-full'
            }`}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white shadow-lg">
              {skipFeedback.side === 'left' ? (
                <Rewind className="w-5 h-5 text-sky-300 fill-sky-300/40" />
              ) : (
                <FastForward className="w-5 h-5 text-sky-300 fill-sky-300/40" />
              )}
            </div>
            <span className="rounded-full bg-black/65 px-3 py-0.5 text-xs font-extrabold text-white tabular-nums shadow">
              {skipFeedback.label}
            </span>
          </div>
        )}

        {/* Subtle Shifting Watermark */}
        <div
          aria-hidden="true"
          dir="rtl"
          style={{ top: `${wmPos.top}%`, right: `${wmPos.right}%` }}
          className="pointer-events-none absolute z-20 select-none text-[11px] font-semibold text-white/30 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] transition-all duration-1000"
        >
          {viewerName} · <span className="font-code-ltr">{viewerAiId}</span> · {clockLabel}
        </div>

        {/* Floating Top Scrim Header (Always includes quick Zoom/Fullscreen buttons even if sidebar is open!) */}
        <div
          dir="rtl"
          className={`absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 bg-gradient-to-b from-[#050C1A]/80 via-[#050C1A]/30 to-transparent px-3.5 pt-2.5 pb-6 transition-opacity duration-150 ${
            shouldShowHud ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
            <span dir="auto" className="truncate text-xs font-bold text-white/95 bidi-safe">
              {title || 'مشغل الدروس'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden sm:inline font-code-ltr text-[10px] text-white/60 ml-1">
              {viewerAiId}
            </span>
            {onMarkWatched && (
              <button
                type="button"
                disabled={Boolean(isWatched)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!isWatched) onMarkWatched();
                }}
                title={isWatched ? 'تمت المشاهدة — محفوظة في حسابك بشكل دائم' : 'تسجيل تمت المشاهدة بشكل دائم'}
                aria-label="تمت المشاهدة"
                className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-[11px] font-extrabold whitespace-nowrap transition shrink-0 ${
                  isWatched
                    ? 'bg-emerald-600 border-emerald-400 text-white shadow-sm cursor-default'
                    : 'bg-black/45 border-white/20 text-white/95 hover:bg-emerald-600 hover:border-emerald-400 cursor-pointer'
                }`}
              >
                <span
                  className={`flex h-3.5 w-3.5 items-center justify-center rounded-[4px] border shrink-0 ${
                    isWatched
                      ? 'bg-white text-emerald-700 border-white'
                      : 'border-white/70 bg-transparent'
                  }`}
                >
                  {isWatched && <Check className="w-2.5 h-2.5 stroke-[3.5]" />}
                </span>
                <span className="hidden @[400px]:inline">تمت المشاهدة</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTheaterMode(!theaterMode)}
              title={theaterMode ? 'تصغير المشغل (T)' : 'تكبير المشغل (T)'}
              aria-label={theaterMode ? 'تصغير المشغل' : 'تكبير المشغل'}
              className={`flex h-7 w-7 items-center justify-center rounded-lg border transition shrink-0 ${
                theaterMode
                  ? 'bg-sky-500 text-slate-950 border-sky-400'
                  : 'bg-black/45 border-white/15 text-white/90 hover:bg-black/70'
              }`}
            >
              {theaterMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Security / Speed Notice Toast */}
        {securityNotice && (
          <div dir="rtl" className="pointer-events-none absolute top-12 left-4 z-40 rounded-xl bg-slate-950/92 border border-white/15 px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
            {securityNotice}
          </div>
        )}

        {/* Floating Bottom Scrim & Sleek Always-Fit Transport Controls */}
        {hasCustomControls && (
          <div
            className={`absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[#050C1A]/90 via-[#050C1A]/45 to-transparent px-3 sm:px-4 pt-8 pb-2.5 transition-opacity duration-150 ${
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
              className="group/bar relative mb-2 flex h-4 cursor-pointer items-center touch-none"
            >
              {hoverSeek && (
                <div
                  style={{ left: `${Math.max(4, Math.min(96, hoverSeek.pct))}%` }}
                  className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-md bg-slate-950/95 border border-white/15 px-1.5 py-0.5 font-code-ltr text-[10px] font-semibold text-white shadow"
                >
                  {formatClock(hoverSeek.sec)}
                </div>
              )}

              <div className="relative h-1 w-full rounded-full bg-white/25 transition-all group-hover/bar:h-1.5">
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-white/35"
                  style={{ width: `${bufferedPct}%` }}
                />
                {loopAPct !== null && loopBPct !== null && loopBPct > loopAPct && (
                  <div
                    className="absolute inset-y-0 rounded-full bg-emerald-400/75"
                    style={{ left: `${loopAPct}%`, width: `${loopBPct - loopAPct}%` }}
                  />
                )}
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-sky-400"
                  style={{ width: `${displayProgressPct}%` }}
                />
                <div
                  style={{ left: `${displayProgressPct}%` }}
                  className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-300 ring-2 ring-white shadow transition-transform ${
                    isScrubbing ? 'scale-110 opacity-100' : 'scale-0 group-hover/bar:scale-100'
                  }`}
                />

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

            {/* Responsive Single Row — right Zoom & Fullscreen buttons NEVER get clipped */}
            <div dir="ltr" className="flex items-center justify-between gap-1.5 text-xs min-w-0">
              {/* Left (LTR): Play, Skip, Volume, Clock */}
              <div className="flex items-center gap-0.5 sm:gap-1 min-w-0 overflow-hidden">
                <button
                  type="button"
                  onClick={() => togglePlay(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-slate-950 hover:bg-sky-100 transition shrink-0"
                  title="تشغيل / إيقاف (Space / K)"
                  aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                >
                  {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current translate-x-[0.5px]" />}
                </button>

                <button
                  type="button"
                  onClick={() => seekBy(-10)}
                  className="hidden @[380px]:flex h-8 w-8 items-center justify-center rounded-lg text-white/85 hover:bg-white/15 hover:text-white transition shrink-0"
                  title="تراجع 10 ثوانٍ (J)"
                  aria-label="تراجع 10 ثوانٍ"
                >
                  <Rewind className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => seekBy(10)}
                  className="hidden @[380px]:flex h-8 w-8 items-center justify-center rounded-lg text-white/85 hover:bg-white/15 hover:text-white transition shrink-0"
                  title="تقدم 10 ثوانٍ (L)"
                  aria-label="تقدم 10 ثوانٍ"
                >
                  <FastForward className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-1 shrink-0">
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
                    className="hidden @[560px]:block w-14 h-1 accent-sky-400 cursor-pointer"
                  />
                </div>

                <span className="ml-1 font-code-ltr text-[11px] font-medium text-white/90 tabular-nums whitespace-nowrap truncate">
                  {formatClock(currentTime)} <span className="text-white/45">/</span> {formatClock(duration)}
                </span>
              </div>

              {/* Right (LTR): Always-visible Speed, Theater/Zoom & Fullscreen + adaptive extras */}
              <div className="flex items-center gap-1 shrink-0">
                {onQuickAddNote && (
                  <button
                    type="button"
                    onClick={() => onQuickAddNote(currentTime, formatClock(currentTime))}
                    dir="rtl"
                    className="hidden @[620px]:inline-flex items-center gap-1 rounded-lg bg-white/12 hover:bg-white/20 px-2.5 h-8 text-[11px] font-semibold text-white whitespace-nowrap transition shrink-0"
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
                  className={`hidden @[480px]:flex items-center gap-1 rounded-lg px-2 h-8 font-code-ltr text-[11px] font-semibold transition whitespace-nowrap shrink-0 ${
                    loopA !== null && loopB !== null
                      ? 'bg-emerald-500 text-slate-950'
                      : loopA !== null
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-white/80 hover:bg-white/15 hover:text-white'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5" />
                  <span className="hidden @[680px]:inline">
                    {loopA === null ? 'A-B' : loopB === null ? `A ${formatClock(loopA)}` : 'Loop'}
                  </span>
                </button>

                {/* Speed Popover */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setSpeedMenuOpen((v) => !v)}
                    className={`flex items-center gap-1 rounded-lg px-2 h-8 font-code-ltr text-[11px] font-bold transition whitespace-nowrap shrink-0 ${
                      speed !== 1 ? 'bg-sky-500/25 text-sky-300' : 'text-white/85 hover:bg-white/15 hover:text-white'
                    }`}
                    title="سرعة التشغيل (< / >)"
                  >
                    <Gauge className="w-3.5 h-3.5" />
                    <span>{speed}x</span>
                  </button>

                  {speedMenuOpen && (
                    <div
                      dir="rtl"
                      className="absolute bottom-10 right-0 z-50 w-28 rounded-xl border border-white/15 bg-slate-950/96 p-1 shadow-2xl"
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
                  className={`hidden @[540px]:flex h-8 w-8 items-center justify-center rounded-lg transition shrink-0 ${
                    showShortcuts ? 'bg-sky-500 text-slate-950' : 'text-white/80 hover:bg-white/15 hover:text-white'
                  }`}
                  title="اختصارات لوحة المفاتيح (?)"
                  aria-label="الاختصارات"
                >
                  <Keyboard className="w-4 h-4" />
                </button>

                {/* Always-visible Zoom / Theater Expand & Collapse Button */}
                <button
                  type="button"
                  onClick={() => setTheaterMode(!theaterMode)}
                  className={`flex h-8 w-8 items-center justify-center rounded-lg transition shrink-0 ${
                    theaterMode
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-white/90 hover:bg-white/15 hover:text-white'
                  }`}
                  title={theaterMode ? 'تصغير المشغل (T)' : 'تكبير المشغل / وضع المسرح (T)'}
                  aria-label={theaterMode ? 'تصغير المشغل' : 'تكبير المشغل'}
                >
                  {theaterMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>

                {/* Always-visible Fullscreen Button */}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-white/90 hover:bg-white/15 hover:text-white transition shrink-0"
                  title={isFullscreen ? 'تصغير من ملء الشاشة (F)' : 'ملء الشاشة (F)'}
                  aria-label={isFullscreen ? 'تصغير من ملء الشاشة' : 'ملء الشاشة'}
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
            className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 p-4"
          >
            <div
              dir="rtl"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs rounded-2xl border border-white/15 bg-slate-950 p-4 text-xs space-y-2.5 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <span className="font-bold text-white">اختصارات وتحكم المشغل</span>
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
                  <span>ضغط مطول على الفيديو</span>
                  <kbd className="font-code-ltr rounded bg-sky-500/20 text-sky-300 px-2 py-0.5 text-[11px]">2x Speed</kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>تشغيل / إيقاف</span>
                  <kbd className="font-code-ltr rounded bg-white/10 px-2 py-0.5 text-[11px]">Space / K</kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>تقديم / تراجع 5 أو 10ث</span>
                  <kbd className="font-code-ltr rounded bg-white/10 px-2 py-0.5 text-[11px]">← / → · J / L</kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>تغيير السرعة</span>
                  <kbd className="font-code-ltr rounded bg-white/10 px-2 py-0.5 text-[11px]">&lt; / &gt;</kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>الصوت / الكتم</span>
                  <kbd className="font-code-ltr rounded bg-white/10 px-2 py-0.5 text-[11px]">↑ / ↓ · M</kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>تكبير المسرح / ملء الشاشة</span>
                  <kbd className="font-code-ltr rounded bg-white/10 px-2 py-0.5 text-[11px]">T / F</kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>الانتقال بنسبة مئوية</span>
                  <kbd className="font-code-ltr rounded bg-white/10 px-2 py-0.5 text-[11px]">0 – 9</kbd>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
