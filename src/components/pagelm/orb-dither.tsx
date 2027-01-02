'use client';

import { useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { OrbDither as OrbDitherCore, type OrbDitherState } from './orb-dither-core/orb-dither';

export type { OrbDitherState };

export type OrbDitherPalette = readonly [string, string, string, string];

export type OrbDitherProps = {
  state?: OrbDitherState;
  /** Real measured microphone or playback amplitude (0–1). Never simulated. */
  level?: number;
  size?: number | string;
  colors?: OrbDitherPalette;
  className?: string;
  /** Accessible label override. */
  label?: string;
  /** When false the orb unmounts its GPU surface (voice interaction inactive). */
  active?: boolean;
  /** Reduced motion: renders the authentic 4×4 Bayer STILL frame without rAF animation. */
  reduced?: boolean;
  /** Explicit Low-Resource mode: skips WebGL entirely and uses the static disc fallback. */
  lowResource?: boolean;
};

const STATE_LABEL: Record<OrbDitherState, string> = {
  idle: 'Voice ready',
  listening: 'Listening',
  thinking: 'Thinking',
  searching: 'Searching sources',
  creating: 'Creating study material',
  speaking: 'Speaking',
};

function hasWebGl() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl') || canvas.getContext('experimental-webgl'));
  } catch {
    return false;
  }
}

function readAccent() {
  try {
    const host = document.querySelector('.lm-app') ?? document.documentElement;
    const value = getComputedStyle(host).getPropertyValue('--lm-ember').trim();
    if (value) return value;
  } catch {}
  return '#eba048';
}

/**
 * PageLM OrbDither — the user-supplied OrbUI MIT 4×4 Bayer ordered-dither sphere
 * (see ./orb-dither-core for the exact GLSL and upstream implementation).
 * Four-colour PageLM ember ramp, real audio level only, state-weight crossfades,
 * capped DPR (1.5), reduced-motion STILL frame and static non-WebGL / low-resource fallback.
 */
export default function OrbDither({
  state = 'idle',
  level,
  size = 160,
  colors,
  className,
  label,
  active = true,
  reduced = false,
  lowResource = false,
}: OrbDitherProps) {
  const [webgl, setWebgl] = useState<boolean | null>(null);

  useEffect(() => {
    setWebgl(hasWebGl());
  }, []);

  if (!active) return null;

  const palette: OrbDitherPalette = colors ?? ['#070504', readAccent(), '#f5c16c', '#fff1d6'] as const;

  if (webgl === null) {
    return <span className={`pg-orb pg-orb--placeholder ${className ?? ''}`} style={{ width: size, height: size }} aria-hidden="true" />;
  }

  if (!webgl || lowResource) {
    return (
      <span
        className={`pg-orb pg-orb--static ${className ?? ''}`}
        style={{ width: size, height: size }}
        role="img"
        aria-label={label ?? STATE_LABEL[state]}
      >
        <span className="pg-orb__disc" aria-hidden="true" />
      </span>
    );
  }

  return (
    <span className={`pg-orb pg-orb--live ${className ?? ''}`} style={{ width: size, height: size }}>
      <MotionConfig reducedMotion={reduced ? 'always' : 'user'}>
        <OrbDitherCore
          state={state}
          level={Math.max(0, Math.min(1, level ?? 0))}
          size={size}
          colors={palette}
          className="pg-orb__shader"
        />
      </MotionConfig>
      <span className="pg-orb__label pg-sr">{label ?? STATE_LABEL[state]}</span>
    </span>
  );
}
