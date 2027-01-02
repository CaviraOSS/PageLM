'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import BackgroundStage from '../../_design/BackgroundStage';
import type { BackgroundFinish } from '../background-mode';
import { colorSceneById, plates, type ColorSceneId, type PlateId } from '../../_design/art';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Self-contained elastic before/after compare modeled after Bencho's MIT
 * Image Compare (bencho.dev/r/image-compare.json): the knob stays under the
 * pointer while the divider endpoints trail on an under-damped spring
 * (k = 620, d = 44), cutting the original scene with the exact same quadratic
 * Bézier path in real container pixels.
 */
export default function ImageCompare({
  plate,
  colorScene,
  finish,
  finishLabel,
  accent,
  intensity,
  ditherStrength,
  customSrc = null,
  showPen,
  reduce,
}: {
  plate: PlateId;
  colorScene: ColorSceneId;
  finish: BackgroundFinish;
  finishLabel: string;
  accent: string;
  intensity: number;
  ditherStrength: number;
  customSrc?: string | null;
  showPen: boolean;
  reduce: boolean;
}) {
  const plateScene = plates.find(entry => entry.id === plate) ?? plates[0];
  const paintedScene = colorSceneById[colorScene] ?? colorSceneById['amber-hollow'];
  const originalSrc = customSrc || (finish === 'color-dither' || finish === 'full-color' ? paintedScene.src : plateScene.src);
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 640, h: 210 });
  const [p, setP] = useState(0.54);
  const [bend, setBend] = useState(0);
  const [held, setHeld] = useState(false);

  const cur = useRef(0.54);
  const target = useRef<number | null>(null);
  const ends = useRef({ x: 0.54, v: 0 });
  const drag = useRef<{ v: number; t: number; last: number } | null>(null);
  const raf = useRef(0);
  const widthRef = useRef(640);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const sync = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        widthRef.current = rect.width;
        setSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const loop = () => {
    if (raf.current) return;
    let prev = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.033, Math.max(0.001, (now - prev) / 1000));
      prev = now;
      if (target.current !== null) {
        if (reduce) {
          cur.current = target.current;
          target.current = null;
        } else {
          cur.current += (target.current - cur.current) * (1 - Math.pow(0.0004, dt));
          if (Math.abs(target.current - cur.current) < 0.0005) {
            cur.current = target.current;
            target.current = null;
          }
        }
      }
      const e = ends.current;
      if (reduce) {
        e.x = cur.current;
        e.v = 0;
        setP(cur.current);
        setBend(0);
        raf.current = 0;
        return;
      }
      e.v += ((cur.current - e.x) * 620 - e.v * 44) * dt;
      e.x += e.v * dt;
      setP(cur.current);
      setBend(clamp((cur.current - e.x) * widthRef.current * 0.48, -14, 14));
      const still = target.current === null && Math.abs(cur.current - e.x) < 0.0006 && Math.abs(e.v) < 0.002;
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
    target.current = clamp(to, 0.05, 0.95);
    loop();
  };

  const place = (v: number) => {
    const clamped = clamp(v, 0.05, 0.95);
    target.current = null;
    cur.current = clamped;
    setP(clamped);
    loop();
  };

  const at = (clientX: number) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return cur.current;
    return clamp((clientX - rect.left) / rect.width, 0.05, 0.95);
  };

  const onDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch {}
    const v = at(event.clientX);
    drag.current = { v: 0, t: performance.now(), last: v };
    setHeld(true);
    glide(v);
  };

  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const v = at(event.clientX);
    const now = performance.now();
    d.v = (v - d.last) / Math.max(1, now - d.t);
    d.t = now;
    d.last = v;
    place(v);
  };

  const onUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    setHeld(false);
    try { event.currentTarget.releasePointerCapture(event.pointerId); } catch {}
    if (!reduce && d && Math.abs(d.v) > 0.0028) {
      glide(d.v > 0 ? 0.95 : 0.05);
    }
  };

  const { w, h } = size;
  const x = p * w;
  const edgeX = x - bend;
  const ctrlX = x + bend;
  const curve = `M ${edgeX.toFixed(2)} 0 Q ${ctrlX.toFixed(2)} ${(h / 2).toFixed(2)} ${edgeX.toFixed(2)} ${h}`;
  const cut = `path("M 0 0 L ${edgeX.toFixed(2)} 0 Q ${ctrlX.toFixed(2)} ${(h / 2).toFixed(2)} ${edgeX.toFixed(2)} ${h} L 0 ${h} Z")`;
  const driftX = reduce ? 0 : (p - 0.5) * -10;

  return (
    <div className="ob-compare" data-dragging={held ? 'true' : 'false'}>
      <header className="ob-compare-head">
        <strong>Before and after</strong>
        <small>Drag or flick the elastic divider to compare the raw artwork against {finishLabel}.</small>
      </header>
      <div
        ref={boxRef}
        className="ob-compare-box"
        role="slider"
        tabIndex={0}
        aria-label={`Compare original scene with ${finishLabel}`}
        aria-valuemin={5}
        aria-valuemax={95}
        aria-valuenow={Math.round(p * 100)}
        style={{ '--cmp-p': p } as CSSProperties}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => { drag.current = null; setHeld(false); }}
        onKeyDown={event => {
          if (event.key === 'ArrowLeft') { event.preventDefault(); glide((target.current ?? cur.current) - 0.08); }
          if (event.key === 'ArrowRight') { event.preventDefault(); glide((target.current ?? cur.current) + 0.08); }
        }}
      >
        <div
          className="ob-compare-layer ob-compare-after"
          data-finish={finish}
          style={{ transform: `translate3d(${driftX.toFixed(1)}px, 0, 0) scale(1.03)` }}
        >
          <BackgroundStage
            backdrop={finish}
            art={plate}
            colorScene={colorScene}
            accentHex={accent}
            intensity={intensity}
            ditherStrength={ditherStrength}
            motion={false}
            lite={reduce}
            exact
            full
            showPen={showPen}
            customSrc={customSrc}
          />
        </div>
        <div className="ob-compare-layer ob-compare-before" style={{ clipPath: cut }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={originalSrc} alt="" draggable={false} />
        </div>
        <span className="ob-compare-tag is-left" data-off={p < 0.24 ? 'true' : undefined}>Original</span>
        <span className="ob-compare-tag is-right" data-off={p > 0.76 ? 'true' : undefined}>{finishLabel}</span>
        <svg className="ob-compare-edge" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
          <path d={curve} />
        </svg>
        <span className="ob-compare-handle" style={{ left: `${x.toFixed(1)}px` }} aria-hidden="true">
          <svg width="16" height="10" viewBox="0 0 16 10">
            <path d="M5 1 1 5l4 4M11 1l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </div>
    </div>
  );
}
