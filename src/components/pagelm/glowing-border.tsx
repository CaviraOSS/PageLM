// GlowingBorder — original clean-room PageLM component.
// Built from observing the public interactive demo at
// https://ui.wensity.com/components/glowing-border (Wensity Pro is gated at HTTP 402
// and non-redistributable; no upstream source was copied).
// Supports both:
//   1. Wrapper mode (when `children` is supplied): Appendix A `radius`, `contentClassName`,
//      `className` with cursor-tracking localized 1.5px border illumination, concentric radius,
//      singleton pointer listener + sleeping rAF loop, state-bound `active` gate, and optional
//      `beam`/`spin`/`pulse` modes.
//   2. Overlay mode (when `children` is omitted, e.g. ReimaginationComposer): renders the
//      restrained `.pg-glow` overlay only when `active` is true.
'use client';

import {
  useEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';
import './glowing-border.css';

export type GlowingBorderVariant = 'cursor' | 'beam' | 'spin' | 'pulse';

type BorderEntry = {
  el: HTMLElement;
  variant: GlowingBorderVariant;
  active: boolean;
  reach: number;
  strength: number;
  target: number;
  alpha: number;
};

const registry = new Map<HTMLElement, BorderEntry>();
let pointerX = -9999;
let pointerY = -9999;
let rafId = 0;
let lastFrameTime = 0;
let listenersAttached = false;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const smoothstep = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function updateCursorPoint(entry: BorderEntry) {
  if (!entry.active) {
    entry.target = 0;
    return;
  }
  const rect = entry.el.getBoundingClientRect();
  if (!rect.width || !rect.height) {
    entry.target = 0;
    return;
  }
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dx = pointerX - cx;
  const dy = pointerY - cy;
  const halfW = rect.width / 2;
  const halfH = rect.height / 2;

  const clampedX = clamp(pointerX, rect.left, rect.right);
  const clampedY = clamp(pointerY, rect.top, rect.bottom);

  const outX = Math.max(0, Math.abs(dx) - halfW);
  const outY = Math.max(0, Math.abs(dy) - halfH);
  const distOutside = Math.hypot(outX, outY);

  const edgeFactor = distOutside > 0 ? smoothstep(1 - distOutside / entry.reach) : 1;
  entry.target = edgeFactor * entry.strength;

  const angleDeg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  entry.el.style.setProperty('--pgb-x', `${(clampedX - rect.left).toFixed(1)}px`);
  entry.el.style.setProperty('--pgb-y', `${(clampedY - rect.top).toFixed(1)}px`);
  entry.el.style.setProperty('--pgb-angle', `${angleDeg.toFixed(1)}deg`);
}

function tick(now: number) {
  rafId = 0;
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000 || 0.016);
  lastFrameTime = now;
  let keepRunning = false;

  for (const entry of registry.values()) {
    if (entry.variant !== 'cursor') continue;
    updateCursorPoint(entry);
    const delta = entry.target - entry.alpha;
    if (Math.abs(delta) > 0.003) {
      entry.alpha += delta * (1 - Math.pow(0.0015, dt));
      keepRunning = true;
    } else {
      entry.alpha = entry.target;
    }
    entry.el.style.setProperty('--pgb-alpha', clamp(entry.alpha, 0, 1).toFixed(3));
  }

  if (keepRunning) {
    rafId = requestAnimationFrame(tick);
  }
}

function scheduleTick() {
  if (rafId || prefersReducedMotion()) return;
  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(tick);
}

function handlePointerMove(event: PointerEvent) {
  pointerX = event.clientX;
  pointerY = event.clientY;
  if (prefersReducedMotion()) {
    for (const entry of registry.values()) {
      if (entry.variant !== 'cursor') continue;
      updateCursorPoint(entry);
      entry.alpha = entry.target;
      entry.el.style.setProperty('--pgb-alpha', entry.alpha.toFixed(3));
    }
    return;
  }
  scheduleTick();
}

function handlePointerReset() {
  pointerX = -9999;
  pointerY = -9999;
  if (prefersReducedMotion()) {
    for (const entry of registry.values()) {
      if (entry.variant !== 'cursor') continue;
      entry.alpha = 0;
      entry.target = 0;
      entry.el.style.setProperty('--pgb-alpha', '0');
    }
    return;
  }
  scheduleTick();
}

function attachGlobalListeners() {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;
  window.addEventListener('pointermove', handlePointerMove, { passive: true });
  window.addEventListener('pointerleave', handlePointerReset, { passive: true });
  document.addEventListener('pointerleave', handlePointerReset, { passive: true });
  window.addEventListener('blur', handlePointerReset, { passive: true });
}

function detachIfUnused() {
  if (registry.size > 0 || !listenersAttached || typeof window === 'undefined') return;
  listenersAttached = false;
  window.removeEventListener('pointermove', handlePointerMove);
  window.removeEventListener('pointerleave', handlePointerReset);
  document.removeEventListener('pointerleave', handlePointerReset);
  window.removeEventListener('blur', handlePointerReset);
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
}

export type GlowingBorderProps = {
  children?: ReactNode;
  /** Border radius matching the enclosing surface (number in px or CSS length). */
  radius?: number | string;
  /** Class applied to the inner content slot (wrapper mode). */
  contentClassName?: string;
  className?: string;
  /** Only illuminate while active; inactive stays a quiet hairline (wrapper) or renders nothing (overlay). */
  active?: boolean;
  /** Optional accent color override; defaults to PageLM `--lm-ember`. */
  accent?: string;
  variant?: GlowingBorderVariant;
  thickness?: number;
  reach?: number;
  strength?: number;
  glowSize?: number;
  glow?: number;
  innerGlow?: number;
  style?: CSSProperties;
};

export function GlowingBorder({
  children,
  radius = 16,
  contentClassName = '',
  className = '',
  active = true,
  accent,
  variant = 'cursor',
  thickness = 1.5,
  reach = 160,
  strength = 0.72,
  glowSize = 10,
  glow = 0.32,
  innerGlow = 0.22,
  style,
}: GlowingBorderProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const isWrapper = children !== undefined;

  useEffect(() => {
    if (!isWrapper) return;
    const el = hostRef.current;
    if (!el) return;
    attachGlobalListeners();
    const entry: BorderEntry = {
      el,
      variant,
      active,
      reach: Math.max(40, reach),
      strength: clamp(strength, 0, 1),
      target: 0,
      alpha: 0,
    };
    registry.set(el, entry);

    if (variant === 'cursor' && active && pointerX > -9000) {
      updateCursorPoint(entry);
      scheduleTick();
    } else if (!active) {
      el.style.setProperty('--pgb-alpha', '0');
    }

    const observer = new ResizeObserver(() => {
      if (entry.variant === 'cursor' && entry.active && !prefersReducedMotion()) {
        scheduleTick();
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      registry.delete(el);
      detachIfUnused();
    };
  }, [isWrapper, active, reach, strength, variant]);

  const radiusCss = typeof radius === 'number' ? `${radius}px` : radius;

  // Overlay mode (no children): used by ReimaginationComposer
  if (!isWrapper) {
    if (!active) return null;
    const overlayStyle: CSSProperties = {
      ...(radiusCss ? { borderRadius: radiusCss } : {}),
      ...(accent ? ({ '--pg-glow-accent': accent } as CSSProperties) : {}),
      ...style,
    };
    return (
      <div className={`pg-glow${className ? ` ${className}` : ''}`} style={overlayStyle} aria-hidden="true">
        <span className="pg-glow__ring" />
        <span className="pg-glow__beam" />
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      className={`pagelm-gb ${className}`.trim()}
      data-variant={variant}
      data-active={active ? 'true' : 'false'}
      style={
        {
          '--pgb-radius': radiusCss,
          '--pgb-thickness': `${thickness}px`,
          '--pgb-reach': `${reach}px`,
          '--pgb-glow-size': `${glowSize}px`,
          '--pgb-glow': clamp(glow, 0, 1),
          '--pgb-inner': clamp(innerGlow, 0, 1),
          ...(accent ? { '--lm-ember': accent } : {}),
          ...style,
        } as CSSProperties
      }
    >
      <span className="pagelm-gb__spill" aria-hidden="true" />
      <span className="pagelm-gb__ring" aria-hidden="true" />
      <span className="pagelm-gb__inner" aria-hidden="true" />
      <div className={`pagelm-gb__content ${contentClassName}`.trim()}>{children}</div>
    </div>
  );
}

export default GlowingBorder;
