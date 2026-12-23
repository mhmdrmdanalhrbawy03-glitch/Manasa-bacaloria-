import React from 'react';
import type { MainSectionKey } from '../types';

interface DynamicBackdropProps {
  variant: MainSectionKey;
  className?: string;
}

/**
 * Advanced animated SVG geometric shapes tailored to each section's visual DNA:
 * - quran: Islamic 8-point Rub el Hizb star mandala & concentric calligraphy rings
 * - education: Orbital knowledge arcs, lattice grid, and precision compass rings
 * - games: Hexagonal competitive arena mesh and floating faceted diamonds
 * - files: Architectural isometric prisms and vault nodes
 */
export function DynamicBackdrop({ variant, className = '' }: DynamicBackdropProps) {
  if (variant === 'quran') {
    return (
      <div className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`} aria-hidden="true">
        {/* Top-left rotating Rub el Hizb Mandala */}
        <svg
          viewBox="0 0 260 260"
          className="absolute -left-12 -top-12 h-64 w-64 text-[#C89B3C]/30 animate-orbit-slow"
        >
          <circle cx="130" cy="130" r="112" fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray="6 6" />
          <circle cx="130" cy="130" r="88" fill="none" stroke="currentColor" strokeWidth="1" />
          <rect x="65" y="65" width="130" height="130" rx="8" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <rect
            x="65"
            y="65"
            width="130"
            height="130"
            rx="8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            transform="rotate(45 130 130)"
          />
          <circle cx="130" cy="130" r="34" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </svg>

        {/* Bottom-right floating geometric crescent/star frame */}
        <svg
          viewBox="0 0 180 180"
          className="absolute right-8 -bottom-10 h-44 w-44 text-emerald-300/20 animate-float-slow"
        >
          <polygon points="90,10 112,68 170,90 112,112 90,170 68,112 10,90 68,68" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="90" cy="90" r="46" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" />
        </svg>
      </div>
    );
  }

  if (variant === 'education') {
    return (
      <div className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`} aria-hidden="true">
        {/* Orbital Knowledge Rings */}
        <svg
          viewBox="0 0 260 260"
          className="absolute -left-10 -top-14 h-72 w-72 text-sky-400/30 animate-orbit-slow"
        >
          <circle cx="130" cy="130" r="108" fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray="10 6" />
          <ellipse cx="130" cy="130" rx="115" ry="48" fill="none" stroke="currentColor" strokeWidth="1.2" transform="rotate(28 130 130)" />
          <ellipse cx="130" cy="130" rx="115" ry="48" fill="none" stroke="currentColor" strokeWidth="1.2" transform="rotate(-28 130 130)" />
          <circle cx="130" cy="22" r="5" fill="currentColor" />
        </svg>

        {/* Floating Academic Prism Cube */}
        <svg
          viewBox="0 0 160 160"
          className="absolute right-10 -bottom-6 h-40 w-40 text-blue-400/25 animate-float-reverse"
        >
          <polygon points="80,14 140,48 140,112 80,146 20,112 20,48" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <line x1="80" y1="14" x2="80" y2="80" stroke="currentColor" strokeWidth="1.2" />
          <line x1="80" y1="80" x2="140" y2="48" stroke="currentColor" strokeWidth="1.2" />
          <line x1="80" y1="80" x2="20" y2="48" stroke="currentColor" strokeWidth="1.2" />
          <line x1="80" y1="80" x2="80" y2="146" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      </div>
    );
  }

  if (variant === 'games') {
    return (
      <div className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`} aria-hidden="true">
        {/* Hexagonal Arena Mesh */}
        <svg
          viewBox="0 0 260 220"
          className="absolute -left-8 -top-8 h-64 w-64 text-amber-400/30 animate-float-slow"
        >
          <polygon points="70,15 115,40 115,90 70,115 25,90 25,40" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <polygon points="160,15 205,40 205,90 160,115 115,90 115,40" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <polygon points="115,90 160,115 160,165 115,190 70,165 70,115" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="70" cy="65" r="8" fill="currentColor" className="animate-pulse-soft" />
          <circle cx="160" cy="65" r="5" fill="currentColor" />
        </svg>

        {/* Rotating Trophy / Star Orbit */}
        <svg
          viewBox="0 0 180 180"
          className="absolute right-8 -bottom-10 h-44 w-44 text-teal-400/25 animate-orbit-reverse"
        >
          <circle cx="90" cy="90" r="72" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="8 8" />
          <polygon points="90,28 142,120 38,120" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <polygon points="90,152 142,60 38,60" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </div>
    );
  }

  // files variant
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`} aria-hidden="true">
      {/* Architectural Faceted Vault Geometry */}
      <svg
        viewBox="0 0 240 240"
        className="absolute -left-8 -top-10 h-64 w-64 text-[#C89B3C]/30 animate-float-slow"
      >
        <rect x="40" y="40" width="160" height="160" rx="22" fill="none" stroke="currentColor" strokeWidth="1.3" />
        <rect x="64" y="64" width="112" height="112" rx="14" fill="none" stroke="currentColor" strokeWidth="1.2" transform="rotate(15 120 120)" />
        <rect x="86" y="86" width="68" height="68" rx="10" fill="none" stroke="currentColor" strokeWidth="1.4" transform="rotate(30 120 120)" />
      </svg>
      <svg
        viewBox="0 0 180 180"
        className="absolute right-6 -bottom-8 h-40 w-40 text-amber-300/20 animate-orbit-slow"
      >
        <circle cx="90" cy="90" r="68" fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray="4 6" />
        <polygon points="90,22 158,90 90,158 22,90" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    </div>
  );
}

interface AnimatedProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  colorClass?: string;
  trackClass?: string;
  label?: string;
}

export function AnimatedProgressRing({
  percent,
  size = 56,
  strokeWidth = 5,
  colorClass = 'text-amber-400',
  trackClass = 'text-slate-200 dark:text-white/15',
  label,
}: AnimatedProgressRingProps) {
  const safePct = Math.max(0, Math.min(100, Math.round(percent || 0)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safePct / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className={trackClass}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className={`${colorClass} transition-all duration-700 ease-out`}
        />
      </svg>
      <span className="absolute font-mono-num text-[11px] font-extrabold">
        {label ?? `${safePct}%`}
      </span>
    </div>
  );
}
