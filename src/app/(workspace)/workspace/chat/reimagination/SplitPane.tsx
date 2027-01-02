'use client';

import {
  useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode,
} from 'react';

/**
 * Resizable two-column split derived from the Wensity `resizable` group geometry
 * (percentage sizes, clamped panel constraints, keyboard separator) and adapted to
 * PageLM's answer / source / artifact session columns. Pointer capture resizes the
 * side column; the ratio persists per storage key.
 */
export default function SplitPane({
  storageKey,
  primary,
  secondary,
  initial = 30,
  min = 22,
  max = 48,
  sideLabel = 'Side panel',
  className,
}: {
  storageKey: string;
  primary: ReactNode;
  secondary: ReactNode;
  initial?: number;
  min?: number;
  max?: number;
  sideLabel?: string;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ startX: number; startSize: number; width: number } | null>(null);
  const [size, setSize] = useState(initial);
  const [resizing, setResizing] = useState(false);

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey));
      if (Number.isFinite(saved) && saved >= min && saved <= max) setSize(saved);
    } catch {}
  }, [storageKey, min, max]);

  const commit = useCallback((next: number) => {
    const clamped = Math.max(min, Math.min(max, next));
    setSize(clamped);
    try { localStorage.setItem(storageKey, String(Math.round(clamped * 10) / 10)); } catch {}
  }, [storageKey, min, max]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const box = root.current?.getBoundingClientRect();
    if (!box) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = { startX: event.clientX, startSize: size, width: box.width };
    setResizing(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = dragging.current;
    if (!state || !state.width) return;
    const delta = ((state.startX - event.clientX) / state.width) * 100;
    commit(state.startSize + delta);
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    dragging.current = null;
    setResizing(false);
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch {}
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const amount = event.shiftKey ? 6 : 2;
    commit(size + (event.key === 'ArrowLeft' ? amount : -amount));
  };

  return (
    <div
      ref={root}
      className={`lm-rm-split${resizing ? ' is-resizing' : ''}${className ? ` ${className}` : ''}`}
      data-side-open={secondary ? 'true' : undefined}
    >
      <div className="lm-rm-split__main">{primary}</div>
      {secondary && <><div
        className="lm-rm-split__handle"
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${sideLabel}`}
        aria-valuemin={Math.round(min)}
        aria-valuemax={Math.round(max)}
        aria-valuenow={Math.round(size)}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
      >
        <span aria-hidden="true" />
      </div>
      <div className="lm-rm-split__side" style={{ width: `${size}%` }} aria-label={sideLabel}>
        {secondary}
      </div></>}
    </div>
  );
}
