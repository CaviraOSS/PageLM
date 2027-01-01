'use client';

// beUI AnimatedNumber (MIT, starc007/ui-components), the beUI text shimmer used
// by ThinkingShimmer, and the beUI AgentProgress glyph. AMOLED class names.
import { animate, motion, useInView, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cn, EASE_IN_OUT, EASE_OUT } from './core';

export interface AnimatedNumberProps {
  /** Number to count to. Changes count from the last shown value. */
  value: number;
  /** Length of each count, in seconds. Default: 1.2 */
  duration?: number;
  /** Formats each frame's number. Defaults to a rounded, locale-grouped integer. */
  format?: (n: number) => string;
  className?: string;
  /** Wait until the number scrolls into view before counting. Default: true */
  startOnView?: boolean;
}

export function AnimatedNumber({
  value,
  duration = 1.2,
  format = (n) => Math.round(n).toLocaleString(),
  className,
  startOnView = true,
}: AnimatedNumberProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    if (startOnView && !inView) return;
    if (reduce) {
      fromRef.current = value;
      setDisplay(value);
      return;
    }
    const controls = animate(fromRef.current, value, {
      duration,
      ease: EASE_OUT,
      onUpdate: (v) => setDisplay(v),
    });
    fromRef.current = value;
    return () => controls.stop();
  }, [value, duration, inView, startOnView, reduce]);

  return (
    <span ref={ref} className={cn('am-tabular', className)}>
      {format(display)}
    </span>
  );
}

// beUI text-shimmer: a moving highlight band across transparent glyphs.
const TEXT_SHIMMER_KEYFRAMES =
  '@keyframes beui-text-shimmer{from{background-position:200% 0}to{background-position:-200% 0}}' +
  '@media (prefers-reduced-motion: reduce){.beui-text-shimmer{animation:none !important}}';

function textShimmerStyle(duration: number): CSSProperties {
  return { animation: `beui-text-shimmer ${duration}s linear infinite` };
}

export function ThinkingShimmer({
  children = 'Thinking',
  duration = 1.8,
  className,
}: {
  children?: ReactNode;
  duration?: number;
  className?: string;
}) {
  return (
    <>
      <style>{TEXT_SHIMMER_KEYFRAMES}</style>
      <span className={cn('beui-text-shimmer am-shimmer-text', className)} style={textShimmerStyle(duration)}>
        {children}
      </span>
    </>
  );
}

const GRID_CELLS = [
  { id: 'top-left', delay: 0 },
  { id: 'top-center', delay: 0.14 },
  { id: 'top-right', delay: 0.28 },
  { id: 'middle-left', delay: 0.42 },
  { id: 'middle-center', delay: 0.56 },
  { id: 'middle-right', delay: 0.7 },
  { id: 'bottom-left', delay: 0.84 },
  { id: 'bottom-center', delay: 0.98 },
  { id: 'bottom-right', delay: 1.12 },
];

export interface AgentProgressProps {
  /** Verb describing the activity. */
  label?: string;
  /** Controlled elapsed time in seconds. */
  elapsedSeconds?: number;
  /** Starting time for the internal timer, in seconds. */
  initialSeconds?: number;
  /** Whether the internal timer should advance. Ignored when elapsedSeconds is provided. */
  running?: boolean;
  className?: string;
}

export function AgentProgress({
  label = 'Working',
  elapsedSeconds,
  initialSeconds = 0,
  running = true,
  className,
}: AgentProgressProps) {
  const reduce = useReducedMotion() ?? false;
  const [internalSeconds, setInternalSeconds] = useState(initialSeconds);

  useEffect(() => {
    if (elapsedSeconds !== undefined || !running) return;
    const startedAt = performance.now() - initialSeconds * 1000;
    const timer = window.setInterval(() => {
      setInternalSeconds((performance.now() - startedAt) / 1000);
    }, 100);
    return () => window.clearInterval(timer);
  }, [elapsedSeconds, initialSeconds, running]);

  const elapsed = Math.max(0, elapsedSeconds ?? internalSeconds);
  const minutes = Math.floor(elapsed / 60);
  const seconds = (elapsed % 60).toFixed(1);

  return (
    <span role="status" aria-label={`${label}, in progress`} className={cn('am-agent-progress', className)}>
      <span aria-hidden="true" className="am-agent-progress__grid">
        {GRID_CELLS.map(({ id, delay }) => (
          <motion.span
            key={id}
            className="am-agent-progress__cell"
            animate={reduce ? { opacity: [0.35, 0.8, 0.35] } : { opacity: [0.28, 1, 0.28], scale: [0.72, 1, 0.72] }}
            transition={{ duration: 1.55, ease: EASE_IN_OUT, repeat: Infinity, delay }}
          />
        ))}
      </span>
      <span className="am-agent-progress__label">{label}</span>
      <span aria-hidden="true" className="am-agent-progress__time am-tabular">
        {minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`}
      </span>
    </span>
  );
}
