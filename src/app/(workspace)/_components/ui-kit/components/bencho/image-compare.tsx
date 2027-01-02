// Compare — copied from Bencho Image Compare (https://bencho.dev/blocks/image-compare),
// a free MIT block. MIT License, Copyright (c) 2026 Lorenzo Cabra — see ../../LICENSE-bencho.
// PageLM changes: responsive pixel geometry measured from the rendered frame via ResizeObserver
// (and read from a live ref inside the spring loop), any ReactNode on each side so the same scene
// can be compared raw vs dithered at exact crop, Home/End keys, automatic + explicit reduced-motion
// static A/B fallback, and AMOLED token mapping in image-compare.css.
'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useReducedMotion } from 'motion/react';
import './image-compare.css';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const STIFFNESS = 620;
const DAMPING = 44;
const MAX_BEND = 9;
const FLICK_VELOCITY = 0.0025;

export type ImageCompareProps = {
  before: ReactNode;
  after: ReactNode;
  labels?: boolean;
  tags?: [string, string];
  corner?: number;
  className?: string;
  reducedMotion?: boolean;
  ariaLabel?: string;
  onValueChange?: (value: number) => void;
};

export function Compare({
  before,
  after,
  labels = true,
  corner = 20,
  tags = ['Before', 'After'],
  className = '',
  reducedMotion = false,
  ariaLabel = 'Image compare',
  onValueChange,
}: ImageCompareProps) {
  const osReduced = useReducedMotion();
  const isStatic = Boolean(reducedMotion || osReduced);

  const [p, setP] = useState(0.5);
  const [bend, setBend] = useState(0);
  const [size, setSize] = useState({ w: 320, h: 180 });
  const [held, setHeld] = useState(false);
  const [side, setSide] = useState<'before' | 'after'>('after');

  const sizeRef = useRef({ w: 320, h: 180 });
  const cur = useRef(0.5);
  const target = useRef<number | null>(null);
  const ends = useRef({ x: 0.5, v: 0 });
  const raf = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ v: number; t: number; last: number } | null>(null);

  const report = useCallback((value: number) => onValueChange?.(value), [onValueChange]);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const next = { w: Math.round(rect.width), h: Math.round(rect.height) };
        sizeRef.current = next;
        setSize(prev => (prev.w === next.w && prev.h === next.h ? prev : next));
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isStatic) return;
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    target.current = null;
    cur.current = 0.5;
    ends.current = { x: 0.5, v: 0 };
    setP(0.5);
    setBend(0);
  }, [isStatic]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const loop = () => {
    if (raf.current) return;
    let prev = performance.now();
    const step = (t: number) => {
      const dt = Math.min(0.033, (t - prev) / 1000);
      prev = t;
      if (target.current !== null) {
        cur.current += (target.current - cur.current) * (1 - Math.pow(0.0004, dt));
        if (Math.abs(target.current - cur.current) < 0.0005) {
          cur.current = target.current;
          target.current = null;
        }
      }
      const e = ends.current;
      e.v += ((cur.current - e.x) * STIFFNESS - e.v * DAMPING) * dt;
      e.x += e.v * dt;
      setP(cur.current);
      setBend(clamp((cur.current - e.x) * sizeRef.current.w * 0.5, -MAX_BEND, MAX_BEND));
      report(cur.current);
      const still =
        target.current === null &&
        Math.abs(cur.current - e.x) < 0.0006 &&
        Math.abs(e.v) < 0.002;
      if (still) {
        e.x = cur.current;
        e.v = 0;
        setBend(0);
        raf.current = 0;
        return;
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };

  const glide = (to: number) => {
    target.current = to;
    loop();
  };

  const place = (v: number) => {
    target.current = null;
    cur.current = v;
    setP(v);
    report(v);
    loop();
  };

  const at = (cx: number) => {
    const rect = box.current!.getBoundingClientRect();
    return clamp((cx - rect.left) / rect.width, 0, 1);
  };

  const r = clamp(corner, 0, 28);
  const { w, h } = size;
  const x = p * w;
  const top = x - bend;
  const curve = `M ${top.toFixed(2)} 0 Q ${(x + bend).toFixed(2)} ${h / 2} ${top.toFixed(2)} ${h}`;
  const cut = `path("M 0 0 L ${top.toFixed(2)} 0 Q ${(x + bend).toFixed(2)} ${h / 2} ${top.toFixed(2)} ${h} L 0 ${h} Z")`;

  if (isStatic) {
    return (
      <div
        ref={box}
        className={`cmp cmp--static ${className}`.trim()}
        style={{ borderRadius: r } as CSSProperties}
      >
        <div className="cmp-before">
          <div className="cmp-layer">{side === 'before' ? before : after}</div>
        </div>
        {labels && <span className="cmp-tag">{side === 'before' ? tags[0] : tags[1]}</span>}
        <div className="cmp-static" role="group" aria-label={ariaLabel}>
          <button
            type="button"
            className="cmp-static__btn"
            aria-pressed={side === 'before'}
            onClick={() => {
              setSide('before');
              report(0);
            }}
          >
            {tags[0]}
          </button>
          <button
            type="button"
            className="cmp-static__btn"
            aria-pressed={side === 'after'}
            onClick={() => {
              setSide('after');
              report(1);
            }}
          >
            {tags[1]}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={box}
      className={`cmp ${className}`.trim()}
      data-held={held || undefined}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(p * 100)}
      style={{ borderRadius: r } as CSSProperties}
      onPointerDown={event => {
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          /* synthetic pointer */
        }
        const v = at(event.clientX);
        drag.current = { v: 0, t: performance.now(), last: v };
        setHeld(true);
        glide(v);
      }}
      onPointerMove={event => {
        const d = drag.current;
        if (!d) return;
        const v = at(event.clientX);
        const now = performance.now();
        d.v = (v - d.last) / Math.max(1, now - d.t);
        d.t = now;
        d.last = v;
        place(v);
      }}
      onPointerUp={event => {
        const d = drag.current;
        drag.current = null;
        setHeld(false);
        try {
          event.currentTarget.releasePointerCapture(event.pointerId);
        } catch {
          /* never captured */
        }
        if (d && Math.abs(d.v) > FLICK_VELOCITY) {
          glide(d.v > 0 ? 1 : 0);
        }
      }}
      onPointerCancel={() => {
        drag.current = null;
        setHeld(false);
      }}
      onKeyDown={event => {
        const now = target.current ?? cur.current;
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          glide(clamp(now - 0.1, 0, 1));
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          glide(clamp(now + 0.1, 0, 1));
        } else if (event.key === 'Home') {
          event.preventDefault();
          glide(0);
        } else if (event.key === 'End') {
          event.preventDefault();
          glide(1);
        }
      }}
    >
      <div className="cmp-layer">{after}</div>
      <div className="cmp-before" style={{ clipPath: cut }}>
        <div className="cmp-layer">{before}</div>
      </div>
      {labels && (
        <>
          <span className="cmp-tag" data-off={p < 0.3 || undefined}>
            {tags[0]}
          </span>
          <span className="cmp-tag cmp-right" data-off={p > 0.7 || undefined}>
            {tags[1]}
          </span>
        </>
      )}
      <svg className="cmp-line" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <path d={curve} />
      </svg>
      <span className="cmp-grip" style={{ left: x }}>
        <span className="cmp-knob">
          <svg width="16" height="10" viewBox="0 0 16 10" aria-hidden="true">
            <path
              d="M5 1 1 5l4 4M11 1l4 4-4 4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </span>
    </div>
  );
}

export default Compare;
