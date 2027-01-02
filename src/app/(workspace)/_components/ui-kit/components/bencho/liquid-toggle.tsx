// Liquid Toggle — adapted from Bencho "Liquid Toggle" (https://bencho.dev/blocks/liq-toggle),
// a free MIT block. MIT License, Copyright (c) 2026 Lorenzo Cabra — see ../../LICENSE-bencho.
// PageLM changes: `motion/react` instead of framer-motion, controlled `checked` /
// `onCheckedChange` props, the track is 64×34 instead of 92×46 to sit on a settings row,
// the goo filter is dropped (as in the current Bencho source, which also dropped it), and
// colours are remapped to PageLM's AMOLED tokens in liquid-toggle.css.
'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { animate, motion, useMotionValue, useSpring, useTransform, useVelocity } from 'motion/react';
import './liquid-toggle.css';

const TRACK = 62;
const THUMB = 26;
const PAD = (TRACK - THUMB) / 2;
const HALF = 34;
const SHUT_X = (TRACK - HALF) / 2;
const OPEN_X = TRACK - HALF - SHUT_X;
const MID_X = (SHUT_X + OPEN_X) / 2;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export type LiquidToggleProps = {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  label?: string;
  stretch?: number;
  speed?: number;
  disabled?: boolean;
  className?: string;
};

export function LiquidToggle({
  checked,
  onCheckedChange,
  label = 'Toggle',
  stretch = 36,
  speed = 50,
  disabled = false,
  className = '',
}: LiquidToggleProps) {
  const [held, setHeld] = useState(false);
  const [hot, setHot] = useState(false);
  const rail = useRef<HTMLButtonElement | null>(null);
  const grip = useRef<{ id: number; grab: number | null; moved: boolean } | null>(null);

  const x = useMotionValue<number>(checked ? OPEN_X : SHUT_X);
  const vel = useVelocity(x);
  const eased = useSpring(vel, { stiffness: 380, damping: 34, mass: 0.6 });
  const lengthen = (v: number) => 1 + Math.min(0.4, Math.abs(v) / 600) * (clamp(stretch, 0, 100) / 100);
  const swell = useSpring(hot ? 1.035 : 1, { stiffness: 380, damping: 34, mass: 0.6 });
  const wide = useTransform([eased, swell], ([v, s]: number[]) => lengthen(v) * s);
  const tall = useTransform([eased, swell], ([v, s]: number[]) => s / lengthen(v));

  const settle = useMemo(
    () => ({
      type: 'spring' as const,
      stiffness: 170 - (50 - speed) * 1.1,
      damping: 21.5,
      mass: 0.9,
    }),
    [speed],
  );

  useEffect(() => {
    if (held) return;
    const run = animate(x, checked ? OPEN_X : SHUT_X, settle);
    return () => run.stop();
  }, [checked, held, x, settle]);

  const local = (clientX: number) => {
    const el = rail.current;
    if (!el) return 0;
    const b = el.getBoundingClientRect();
    const k = b.width / (el.offsetWidth || b.width) || 1;
    return (clientX - b.left) / k;
  };

  const down = (event: React.PointerEvent) => {
    if (disabled) return;
    grip.current = { id: event.pointerId, grab: null, moved: false };
    setHeld(true);
    try { rail.current?.setPointerCapture(event.pointerId); } catch { /* not live */ }
  };

  const move = (event: React.PointerEvent) => {
    const g = grip.current;
    if (!g || g.id !== event.pointerId) return;
    const at = local(event.clientX);
    if (g.grab === null) g.grab = at - x.get();
    const next = clamp(at - g.grab, SHUT_X, OPEN_X);
    if (Math.abs(next - x.get()) > 0.4) g.moved = true;
    x.set(next);
    const past = next > MID_X;
    if (past !== checked) onCheckedChange(past);
  };

  const up = (event: React.PointerEvent) => {
    const g = grip.current;
    if (!g) return;
    grip.current = null;
    try { rail.current?.releasePointerCapture?.(event.pointerId); } catch { /* never captured */ }
    if (!g.moved) onCheckedChange(!checked);
    setHeld(false);
  };

  return (
    <div className={`liq-well ${className}`.trim()} style={{ '--liq-thumb': `${THUMB}px`, '--liq-half': `${HALF}px`, '--liq-track': `${TRACK}px` } as CSSProperties}>
      <button
        ref={rail}
        type="button"
        className="liq-sw"
        data-on={checked}
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerEnter={() => setHot(true)}
        onPointerLeave={() => setHot(false)}
        onKeyDown={event => {
          if (event.key !== ' ' && event.key !== 'Enter') return;
          event.preventDefault();
          if (!disabled) onCheckedChange(!checked);
        }}
      >
        <span className="liq-sw-blobs" aria-hidden="true">
          <motion.span className="liq-thumb" style={{ x, scaleX: wide, scaleY: tall }} />
        </span>
      </button>
    </div>
  );
}

export default LiquidToggle;
