// DitherChart — clean-room PageLM 1-bit Bayer-dithered area chart inspired by Bencho Dither Chart
// (https://bencho.dev/blocks/dither-chart; Bencho Pro block — no upstream source copied).
// Observable behaviour matched:
// - 8x8 Bayer ordered-dither matrix rendering 3px square cells dense at the curve ridge and
//   thinning toward the baseline on a HiDPI canvas.
// - Interactive pointer & keyboard density lens with live vertical hairline and exact datum readout.
// - Legible Y/X axes, optional Colour/Mono tone toggle, accessible table fallback, reduced-motion
//   stability, and strict empty-state gating (never renders fake analytics or 0/0 bars).
'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { useReducedMotion } from 'motion/react';
import './dither-chart.css';

export type DitherChartPoint = {
  label: string;
  shortLabel?: string;
  value: number;
  detail?: string;
};

export type DitherChartProps = {
  title: string;
  data: DitherChartPoint[];
  /** Primary headline metric shown above the chart (defaults to hovered value or latest/sum). */
  headline?: string;
  /** Secondary context line beside or under headline. */
  subline?: string;
  /** Format numeric values for axes and hover readout. */
  formatValue?: (value: number) => string;
  /** Fixed y-axis ceiling (e.g. 100 for percentages); computed from real data if omitted. */
  maxValue?: number;
  /** Optional unit label for accessible table. */
  valueLabel?: string;
  /** Default print tone: 'colour' uses crisp paper white; 'mono' uses warm paper ink. */
  defaultTone?: 'colour' | 'mono';
  /** Allow toggling between Colour and Mono print. */
  showToneToggle?: boolean;
  /** Canvas height in CSS pixels. */
  height?: number;
  /** When true (default), hides the chart and renders an empty state if all points are <= 0. */
  requireNonZero?: boolean;
  emptyTitle?: string;
  emptyBody?: string;
  className?: string;
};

// Classic 8x8 Bayer ordered dithering matrix normalized to [0, 1).
const BAYER_8X8: readonly number[] = [
  0, 32, 8, 40, 2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37,
  63, 31, 55, 23, 61, 29, 53, 21,
].map(v => (v + 0.5) / 64);

function sampleCurve(values: number[], t: number): number {
  if (values.length === 0) return 0;
  if (values.length === 1) return values[0];
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (values.length - 1);
  const idx = Math.floor(scaled);
  const next = Math.min(values.length - 1, idx + 1);
  const frac = scaled - idx;
  // Smooth cubic Hermite easing between real adjacent observations
  const smooth = frac * frac * (3 - 2 * frac);
  return values[idx] + (values[next] - values[idx]) * smooth;
}

export function DitherChart({
  title,
  data,
  headline,
  subline,
  formatValue = value => `${Math.round(value)}`,
  maxValue,
  valueLabel = 'Value',
  defaultTone = 'mono',
  showToneToggle = true,
  height = 164,
  requireNonZero = true,
  emptyTitle = 'No history yet',
  emptyBody = 'Complete a session and real progress appears here.',
  className = '',
}: DitherChartProps) {
  const reduced = useReducedMotion();
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [tone, setTone] = useState<'colour' | 'mono'>(defaultTone);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 0, height });

  const hasData = useMemo(() => {
    if (!data.length) return false;
    if (!requireNonZero) return true;
    return data.some(point => Number.isFinite(point.value) && point.value > 0);
  }, [data, requireNonZero]);

  const ceiling = useMemo(() => {
    if (maxValue && maxValue > 0) return maxValue;
    const peak = Math.max(0, ...data.map(d => (Number.isFinite(d.value) ? d.value : 0)));
    if (peak <= 0) return 10;
    const step = peak <= 10 ? 2 : peak <= 50 ? 10 : peak <= 100 ? 20 : Math.pow(10, Math.floor(Math.log10(peak)));
    return Math.ceil(peak / step) * step;
  }, [data, maxValue]);

  useEffect(() => {
    const el = canvasWrapRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const nextW = Math.max(120, Math.floor(rect.width));
      setSize(prev => (prev.width === nextW && prev.height === height ? prev : { width: nextW, height }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [height, hasData]);

  useEffect(() => {
    if (!hasData || !size.width) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = size.width;
    const h = size.height;
    ctx.clearRect(0, 0, w, h);

    const padTop = 10;
    const padBottom = 6;
    const plotH = Math.max(24, h - padTop - padBottom);
    const values = data.map(d => Math.max(0, Number.isFinite(d.value) ? d.value : 0));

    const pitch = 4; // 3px cell + 1px breathing gap
    const cell = 3;
    const cols = Math.floor(w / pitch);
    const rows = Math.floor(plotH / pitch);
    const activeX =
      activeIndex !== null && data.length > 0
        ? data.length === 1
          ? w / 2
          : (activeIndex / (data.length - 1)) * w
        : null;

    const primaryColor = tone === 'colour' ? '#f5f5f5' : '#f2ede2';

    // Subtle horizontal hairline baseline
    ctx.fillStyle = 'rgba(242, 237, 226, 0.08)';
    ctx.fillRect(0, h - padBottom, w, 1);

    // Draw 1-bit Bayer-dithered area cells
    for (let cx = 0; cx < cols; cx++) {
      const px = cx * pitch;
      const t = cols <= 1 ? 0.5 : cx / (cols - 1);
      const val = sampleCurve(values, t);
      const norm = Math.max(0, Math.min(1, val / ceiling));
      const curveY = padTop + (1 - norm) * plotH;

      // Density lens around hovered/focused x
      const distX = activeX === null ? Infinity : Math.abs(px + cell * 0.5 - activeX);
      const lensBoost = distX < 34 ? (1 - distX / 34) * 0.24 : 0;

      for (let ry = 0; ry < rows; ry++) {
        const py = padTop + ry * pitch;
        if (py + cell < curveY) continue;

        const depthBelow = (py - curveY) / Math.max(12, h - padBottom - curveY);
        const ridgeProximity = Math.max(0, 1 - Math.max(0, depthBelow));
        // Dense along the curve ridge (~0.92), thinning smoothly toward baseline (~0.08)
        const density = Math.min(0.98, 0.07 + Math.pow(ridgeProximity, 1.35) * 0.85 + lensBoost);
        const threshold = BAYER_8X8[(ry & 7) * 8 + (cx & 7)];

        if (density > threshold) {
          if (distX < 6) {
            ctx.fillStyle = '#fff5e4';
          } else {
            ctx.fillStyle = primaryColor;
          }
          ctx.fillRect(px, py, cell, cell);
        }
      }
    }

    // Active datum hairline + crisp ridge marker
    if (activeIndex !== null && activeX !== null && data[activeIndex]) {
      const pt = data[activeIndex];
      const clampedX = Math.max(2, Math.min(w - 2, Math.round(activeX)));
      const norm = Math.max(0, Math.min(1, pt.value / ceiling));
      const ptY = padTop + (1 - norm) * plotH;

      ctx.fillStyle = 'rgba(242, 237, 226, 0.26)';
      ctx.fillRect(clampedX, padTop, 1, plotH);

      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.arc(clampedX + 0.5, ptY, 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = primaryColor;
      ctx.beginPath();
      ctx.arc(clampedX + 0.5, ptY, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [hasData, size, data, ceiling, tone, activeIndex, reduced]);

  const updateIndexFromClientX = useCallback(
    (clientX: number) => {
      const el = canvasWrapRef.current;
      if (!el || !data.length) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const idx = data.length === 1 ? 0 : Math.round(ratio * (data.length - 1));
      setActiveIndex(idx);
    },
    [data.length],
  );

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    updateIndexFromClientX(event.clientX);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!data.length) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      setActiveIndex(prev => (prev === null ? 0 : Math.min(data.length - 1, prev + 1)));
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setActiveIndex(prev => (prev === null ? data.length - 1 : Math.max(0, prev - 1)));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(data.length - 1);
    } else if (event.key === 'Escape') {
      setActiveIndex(null);
    }
  };

  if (!hasData) {
    return (
      <section className={`pg-dc ${className}`.trim()} aria-label={title}>
        <div className="pg-dc-head">
          <h3 className="pg-dc-title">{title}</h3>
        </div>
        <div className="pg-dc-empty">
          <strong>{emptyTitle}</strong>
          <p>{emptyBody}</p>
        </div>
      </section>
    );
  }

  const activePoint = activeIndex !== null ? data[activeIndex] ?? null : null;
  const displayHeadline = activePoint
    ? formatValue(activePoint.value)
    : headline ?? formatValue(data[data.length - 1].value);
  const displaySubline = activePoint
    ? `${activePoint.label}${activePoint.detail ? ` · ${activePoint.detail}` : ''}`
    : subline ?? `${data[0].shortLabel ?? data[0].label} – ${data[data.length - 1].shortLabel ?? data[data.length - 1].label}`;

  const firstTick = data[0]?.shortLabel ?? data[0]?.label ?? '';
  const midTick = data.length >= 4 ? (data[Math.floor((data.length - 1) / 2)]?.shortLabel ?? data[Math.floor((data.length - 1) / 2)]?.label ?? '') : '';
  const lastTick = data.length > 1 ? (data[data.length - 1]?.shortLabel ?? data[data.length - 1]?.label ?? '') : '';

  const hoverLeftPct =
    activeIndex !== null && data.length > 1
      ? Math.max(8, Math.min(72, (activeIndex / (data.length - 1)) * 100 - 12))
      : 50;

  return (
    <section ref={hostRef} className={`pg-dc ${className}`.trim()} aria-label={title}>
      <div className="pg-dc-head">
        <div className="pg-dc-title-col">
          <h3 className="pg-dc-title">{title}</h3>
          <div className="pg-dc-value-row">
            <span className="pg-dc-value">{displayHeadline}</span>
            <span className="pg-dc-delta">{displaySubline}</span>
          </div>
        </div>

        {showToneToggle && (
          <div className="pg-dc-controls">
            <div className="pg-dc-seg" role="group" aria-label="Chart print tone">
              <button
                type="button"
                className="pg-dc-seg-btn"
                aria-pressed={tone === 'mono'}
                onClick={() => setTone('mono')}
              >
                Mono
              </button>
              <button
                type="button"
                className="pg-dc-seg-btn"
                aria-pressed={tone === 'colour'}
                onClick={() => setTone('colour')}
              >
                Colour
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="pg-dc-stage">
        <div className="pg-dc-yaxis" aria-hidden="true">
          <span>{formatValue(ceiling)}</span>
          <span>{formatValue(ceiling / 2)}</span>
          <span>0</span>
        </div>

        <div
          ref={canvasWrapRef}
          className="pg-dc-canvas-wrap"
          style={{ height }}
          tabIndex={0}
          role="img"
          aria-label={`${title}: ${data.length} points from ${firstTick} to ${lastTick || firstTick}. Use left and right arrow keys to inspect values.`}
          onPointerMove={handlePointerMove}
          onPointerDown={handlePointerMove}
          onPointerLeave={() => setActiveIndex(null)}
          onBlur={() => setActiveIndex(null)}
          onKeyDown={handleKeyDown}
        >
          <canvas ref={canvasRef} className="pg-dc-canvas" />
          {activePoint && (
            <div
              className="pg-dc-hover-pill"
              style={{ left: `${hoverLeftPct}%` }}
              aria-hidden="true"
            >
              <span>{activePoint.label}</span> · <b>{formatValue(activePoint.value)}</b>
            </div>
          )}
        </div>
      </div>

      <div className="pg-dc-xaxis" aria-hidden="true">
        <span>{firstTick}</span>
        {midTick ? <span>{midTick}</span> : null}
        {lastTick ? <span>{lastTick}</span> : null}
      </div>

      <table className="lm-sr">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>{valueLabel}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((point, idx) => (
            <tr key={`${point.label}-${idx}`}>
              <td>{point.label}</td>
              <td>{formatValue(point.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default DitherChart;
