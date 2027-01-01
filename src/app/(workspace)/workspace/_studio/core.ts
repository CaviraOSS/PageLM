'use client';

// Shared motion tokens, hooks and class helper for the study surfaces.
// Copied from beUI (MIT, starc007/ui-components): lib/ease.ts and lib/hooks.
import { clsx, type ClassValue } from 'clsx';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

/** Strong custom variants - defaults like ease-in/ease-out feel weak. */
export const EASE_OUT = [0.16, 1, 0.3, 1] as const;
export const EASE_IN = [0.55, 0, 1, 0.45] as const;
export const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;
export const EASE_OUT_CSS = 'cubic-bezier(0.16, 1, 0.3, 1)';

/** Press feedback on buttons and other tappable surfaces. */
export const SPRING_PRESS = { type: 'spring', stiffness: 500, damping: 30, mass: 0.6 } as const;
/** Playful pops - badges, checkmarks and counts that land with a small overshoot. */
export const SPRING_BOUNCE = { type: 'spring', stiffness: 480, damping: 24, mass: 0.7 } as const;
/** Content swaps - label/icon slots trading places inside a control. */
export const SPRING_SWAP = { type: 'spring', stiffness: 460, damping: 30, mass: 0.55 } as const;
/** Overlay panel entrances - modals and sheets summoned by pointer. */
export const SPRING_PANEL = { type: 'spring', stiffness: 420, damping: 40, mass: 0.5 } as const;
/** Shared-layout glides - pills, indicators and panels morphing between positions. */
export const SPRING_LAYOUT = { type: 'spring', stiffness: 360, damping: 32, mass: 0.6 } as const;
/** Cursor-follow physics for decorative mouse tracking (magnetic, tilt, dock). */
export const SPRING_MOUSE = { stiffness: 200, damping: 15, mass: 0.3 } as const;
/** Dragged handles and fills (sliders) - critically damped, no rebound off an end. */
export const SPRING_GLIDE = { stiffness: 700, damping: 50, mass: 0.5 } as const;

/**
 * Returns true only on devices that have a true hover (mouse / trackpad).
 * Touch devices fire phantom :hover on tap that sticks until tap-elsewhere.
 */
export function useHoverCapable() {
  const [canHover, setCanHover] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const update = () => setCanHover(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);
  return canHover;
}

/** A value that is controlled when `value` is defined and uncontrolled otherwise. */
export function useControllable<T>(value: T | undefined, defaultValue: T, onChange?: (next: T) => void) {
  const [internal, setInternal] = useState(defaultValue);
  const latest = useRef({ value, internal, onChange });
  useLayoutEffect(() => {
    latest.current = { value, internal, onChange };
  });
  const set = useCallback((next: T) => {
    const current = latest.current;
    if (current.value === undefined) setInternal(next);
    if ((current.value === undefined ? current.internal : current.value) !== next) current.onChange?.(next);
  }, []);
  return [value === undefined ? internal : value, set, setInternal] as const;
}
