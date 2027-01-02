'use client';

// beUI DonutChart (MIT, starc007/ui-components), adapted from the registry
// chart: round-capped arcs laid out clockwise from 12 o'clock, a ring that
// sweeps in from -90deg while segments fade in 60ms apart, hover / focus that
// pops a segment outward and dims the rest, a rolling centre readout and a
// legend whose share bars grow on a spring. AMOLED class names.
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn, EASE_OUT, SPRING_LAYOUT, useHoverCapable } from './core';

export interface DonutSegment {
  id: string;
  name: string;
  /** Any CSS color. */
  color: string;
  /** Nonnegative value. Zero and invalid values are left out of the ring. */
  value: number;
}

export type PlacedSegment = DonutSegment & { share: number; path: string };

const DONUT_SIZE = 200;
const CENTER = DONUT_SIZE / 2;

const point = (radius: number, degrees: number) => {
  const radians = (degrees * Math.PI) / 180;
  return [CENTER + radius * Math.sin(radians), CENTER - radius * Math.cos(radians)];
};

/** Lays segments clockwise from 12 o'clock as round-capped arcs. */
export function buildDonut(
  segments: readonly DonutSegment[],
  { radius, thickness, gap }: { radius: number; thickness: number; gap: number },
) {
  const valid = segments.filter((segment) => Number.isFinite(segment.value) && segment.value > 0);
  const total = valid.reduce((sum, segment) => sum + segment.value, 0);
  const capDegrees = ((thickness / 2) / radius) * (180 / Math.PI);
  const single = valid.length === 1;
  let cursor = 0;
  const placed: PlacedSegment[] = valid.map((segment) => {
    const share = total ? segment.value / total : 0;
    const sweep = share * 360;
    const inset = single ? 0 : gap / 2 + capDegrees;
    const start = cursor + inset;
    const end = Math.max(start + 0.01, cursor + sweep - inset);
    cursor += sweep;
    let path: string;
    if (single) {
      const [x1, y1] = point(radius, 0);
      const [x2, y2] = point(radius, 180);
      path = `M ${x1} ${y1} A ${radius} ${radius} 0 1 1 ${x2} ${y2} A ${radius} ${radius} 0 1 1 ${x1} ${y1}`;
    } else {
      const [x1, y1] = point(radius, start);
      const [x2, y2] = point(radius, end);
      path = `M ${x1} ${y1} A ${radius} ${radius} 0 ${end - start > 180 ? 1 : 0} 1 ${x2} ${y2}`;
    }
    return { ...segment, share, path };
  });
  return { placed, total };
}

const RING_ORIGIN = { transformBox: 'view-box', transformOrigin: `${CENTER}px ${CENTER}px` } as const;

export interface DonutChartProps {
  segments: readonly DonutSegment[];
  /** Ring thickness in viewBox units; the chart is 200 wide. */
  thickness?: number;
  /** Degrees of empty space between neighbouring segments. */
  gap?: number;
  formatValue?: (value: number) => string;
  label?: string;
  totalLabel?: ReactNode;
  className?: string;
  /** Controlled focused segment. */
  activeId?: string | null;
  onActiveChange?: (id: string | null) => void;
  /** Hide the legend rows. */
  legend?: boolean;
  /** Smaller ring for inline stat blocks. */
  size?: number;
  /** Value shown in the hole while no segment is focused. Defaults to the total. */
  centerValue?: number;
}

export function DonutChart({
  segments,
  thickness = 22,
  gap = 3,
  formatValue = (value) => value.toLocaleString('en-US'),
  label = 'Donut chart',
  totalLabel,
  className,
  activeId,
  onActiveChange,
  legend = true,
  size = 200,
  centerValue,
}: DonutChartProps) {
  const reduce = useReducedMotion() ?? false;
  const canHover = useHoverCapable();
  const radius = 100 - thickness / 2 - 8;
  const { placed, total } = buildDonut(segments, { radius, thickness, gap });
  const [internal, setInternal] = useState<string | null>(null);
  const raw = activeId === undefined ? internal : activeId;
  const active = raw !== null && placed.some((segment) => segment.id === raw) ? raw : null;
  const latest = useRef({ controlled: activeId !== undefined, onActiveChange });
  useLayoutEffect(() => {
    latest.current = { controlled: activeId !== undefined, onActiveChange };
  });
  const setActive = (id: string | null) => {
    if (!latest.current.controlled) setInternal(id);
    latest.current.onActiveChange?.(id);
  };

  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const shown = reduce || inView;
  const [entered, setEntered] = useState(false);

  const segment = placed.find((item) => item.id === active) ?? null;
  const value = segment?.value ?? centerValue ?? total;
  const [previous, setPrevious] = useState(value);
  const [direction, setDirection] = useState<'up' | 'down'>('up');
  if (value !== previous) {
    setPrevious(value);
    setDirection(value > previous ? 'up' : 'down');
  }

  return (
    <div className={cn('am-donut', !legend && 'is-bare', className)}>
      <div ref={ref} className="am-donut__ring" style={{ maxWidth: size }}>
        <svg viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`} role="img" aria-label={label} className="am-donut__svg">
          <circle cx={CENTER} cy={CENTER} r={radius} fill="none" strokeWidth={thickness} className="am-donut__track" opacity={0.6} />
          <motion.g
            style={RING_ORIGIN}
            initial={reduce ? false : { rotate: -90, scale: 0.88, opacity: 0 }}
            animate={shown ? { rotate: 0, scale: 1, opacity: 1 } : undefined}
            transition={{ duration: 0.9, ease: EASE_OUT }}
            onAnimationComplete={() => setEntered(true)}
          >
            {placed.map((item, index) => {
              const focused = active === item.id;
              const dimmed = active !== null && !focused;
              return (
                <motion.path
                  key={item.id}
                  d={item.path}
                  fill="none"
                  stroke={item.color}
                  strokeWidth={thickness}
                  strokeLinecap="round"
                  style={RING_ORIGIN}
                  initial={reduce ? false : { opacity: 0 }}
                  animate={shown ? { opacity: dimmed ? 0.3 : 1, scale: focused ? 1.05 : 1 } : undefined}
                  transition={
                    reduce
                      ? { duration: 0 }
                      : {
                          opacity: { duration: 0.4, ease: EASE_OUT, delay: entered ? 0 : 0.15 + index * 0.06 },
                          scale: SPRING_LAYOUT,
                        }
                  }
                  pointerEvents="none"
                  aria-hidden="true"
                />
              );
            })}
          </motion.g>
          {/* Static, slightly wider hit arcs own hover. They never scale, so the
              pointer stays on the same segment while its visual pops. */}
          <g>
            {placed.map((item) => (
              <path
                key={item.id}
                d={item.path}
                fill="none"
                stroke="transparent"
                strokeWidth={thickness + 8}
                strokeLinecap="round"
                pointerEvents={shown ? 'stroke' : 'none'}
                className="am-donut__hit"
                onPointerEnter={canHover ? () => setActive(item.id) : undefined}
                onPointerLeave={canHover ? () => setActive(null) : undefined}
              />
            ))}
          </g>
        </svg>
        <div className="am-donut__center" aria-live="polite">
          <p className="am-donut__value am-tabular">
            <motion.span
              key={`${value}-${direction}`}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: direction === 'up' ? 8 : -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduce ? 0.12 : 0.22, ease: EASE_OUT }}
              className="am-donut__roll"
            >
              {formatValue(value)}
            </motion.span>
          </p>
          <div className="am-donut__caption">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.p
                key={segment?.id ?? 'total'}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: '100%' }}
                animate={{ opacity: 1, y: '0%' }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: '-100%' }}
                transition={{ duration: reduce ? 0.12 : 0.22, ease: EASE_OUT }}
              >
                {segment ? (
                  <>
                    <span aria-hidden="true" className="am-donut__swatch" style={{ backgroundColor: segment.color }} />
                    <span>{segment.name} · {(segment.share * 100).toFixed(1)}%</span>
                  </>
                ) : (
                  (totalLabel ?? 'Total')
                )}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>
      </div>
      {legend ? (
        <ul className="am-donut__legend">
          {placed.map((item, index) => {
            const focused = active === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  data-donut-legend=""
                  className={cn('am-donut__row', focused && 'is-active')}
                  onPointerEnter={canHover ? () => setActive(item.id) : undefined}
                  onPointerLeave={canHover ? () => setActive(null) : undefined}
                  onFocus={() => setActive(item.id)}
                  onBlur={() => setActive(null)}
                >
                  <span className="am-donut__row-top">
                    <span aria-hidden="true" className="am-donut__dot" style={{ backgroundColor: item.color }} />
                    <span className="am-donut__name">{item.name}</span>
                    <span className="am-donut__share am-tabular">
                      <b>{(item.share * 100).toFixed(1)}%</b>
                      <em>{formatValue(item.value)}</em>
                    </span>
                  </span>
                  <span aria-hidden="true" className="am-donut__bar">
                    <motion.span
                      className="am-donut__bar-fill"
                      style={{ backgroundColor: item.color }}
                      initial={reduce ? false : { scaleX: 0 }}
                      animate={{ scaleX: item.share }}
                      transition={reduce ? { duration: 0 } : { ...SPRING_LAYOUT, delay: 0.2 + index * 0.06 }}
                    />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
