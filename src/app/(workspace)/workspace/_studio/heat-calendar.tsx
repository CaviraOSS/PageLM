'use client';

// beUI HeatCalendar (MIT, starc007/ui-components), adapted from the registry
// chart: one hue whose strength carries magnitude, cells that spring in on a
// diagonal wave, a hover ripple that lifts a cell and its neighbours, a tooltip
// that glides to the hovered date, click-to-pin and span selection, and a
// legend that doubles as a level filter. Converted to AMOLED class names; the
// tooltip floats inside the grid instead of through a portal.
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn, EASE_OUT, SPRING_LAYOUT, SPRING_PRESS, useHoverCapable } from './core';

export type HeatCalendarCell = { w: number; d: number };
export interface HeatCalendarSelection {
  start: HeatCalendarCell;
  end?: HeatCalendarCell;
}

export interface HeatCalendarProps {
  /** Noun after every count, e.g. "points", "tasks". */
  unit?: string;
  /** Number of week columns. Default 16 */
  weeks?: number;
  /** Count a cell at intensity 1 stands for. */
  maxCount?: number;
  /** `values[week][day]` intensities in 0..1, seven days per week (Monday first). */
  values?: number[][];
  /** Last UTC calendar day of the grid. Defaults to today after mount. */
  endDate?: Date;
  /** The single hue. Any CSS color. */
  color?: string;
  className?: string;
  /** Called when a cell is clicked or pinned, with that cell's date. */
  onSelectDate?: (date: Date | null) => void;
  /** Controlled selected date, marked with a ring. */
  selectedDate?: Date | null;
  /** Compact grid (smaller cells) for side panels. */
  compact?: boolean;
  labels?: { less?: string; more?: string; empty?: string };
  children?: ReactNode;
}

const STEPS = [0, 24, 46, 70, 94] as const;
const EMPTY = 'color-mix(in srgb, var(--ink, #f2f2f1) 7%, transparent)';
const DAYS = Array.from({ length: 7 }, (_, d) => d);
const LIFT = [1.3, 1.08, 1.03];

const startOfDay = (d: Date) => {
  const x = new Date(d);
  x.setUTCHours(0, 0, 0, 0);
  return x;
};
const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setUTCDate(x.getUTCDate() + n);
  return x;
};
/** Monday on or before `d`, so every column reads Mon to Sun, top to bottom. */
const mondayOf = (d: Date) => addDays(startOfDay(d), -((d.getUTCDay() + 6) % 7));

const dayFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
const monthFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' });
const rangeFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });

export function HeatCalendar({
  unit = 'items',
  weeks = 16,
  maxCount = 14,
  values,
  endDate,
  color = 'var(--ink, #f2f2f1)',
  className,
  onSelectDate,
  selectedDate,
  compact = false,
  labels,
  children,
}: HeatCalendarProps) {
  const reduce = useReducedMotion() ?? false;
  const canHover = useHoverCapable();
  const [hover, setHover] = useState<HeatCalendarCell | null>(null);
  const [pinned, setPinned] = useState<HeatCalendarCell | null>(null);
  const [spanEnd, setSpanEnd] = useState<HeatCalendarCell | null>(null);
  const [step, setStep] = useState<number | null>(null);
  const [settled, setSettled] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();

  // the entrance wave owns the cells until it has landed; the ripple takes over after
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), reduce ? 0 : (weeks + 7) * 18 + 500);
    return () => clearTimeout(timer);
  }, [weeks, reduce]);

  // "today" is read after mount so server and client render the same HTML.
  const [today, setToday] = useState<Date | null>(null);
  useEffect(() => setToday(startOfDay(new Date())), []);
  const end = useMemo(() => (endDate ? startOfDay(endDate) : today), [endDate, today]);
  const start = useMemo(() => (end ? addDays(mondayOf(end), -(weeks - 1) * 7) : null), [end, weeks]);

  const level = (w: number, d: number) => Math.max(0, Math.min(1, values?.[w]?.[d] ?? 0));
  const bucket = (v: number) => Math.min(4, Math.floor(v * 5));
  const fill = (b: number) => (b === 0 ? EMPTY : `color-mix(in srgb, ${color} ${STEPS[b]}%, transparent)`);
  const count = (v: number) => Math.round(v * maxCount);
  const dateOf = (w: number, d: number) => (start ? addDays(start, w * 7 + d) : null);
  const future = (w: number, d: number) => {
    const date = dateOf(w, d);
    return end !== null && date !== null && date > end;
  };
  const validCell = (cell: HeatCalendarCell | null): cell is HeatCalendarCell =>
    !!cell && cell.w >= 0 && cell.w < weeks && cell.d >= 0 && cell.d < 7 && !future(cell.w, cell.d);

  const hot = validCell(hover) ? hover : null;
  const pinnedCell = validCell(pinned) ? pinned : null;
  const lockedEnd = validCell(spanEnd) ? spanEnd : null;

  // one label per month, at its first column; the leading label yields if the
  // next month starts within two columns, so two labels never overlap
  const cols = useMemo(() => {
    const list = Array.from({ length: weeks }, (_, w) => {
      const date = start ? addDays(start, w * 7) : null;
      const m = date ? date.getUTCMonth() : -1;
      const fresh = start !== null && date !== null && (w === 0 || addDays(start, (w - 1) * 7).getUTCMonth() !== m);
      return { id: `w${w}`, w, label: fresh && date ? monthFormat.format(date) : null };
    });
    if (list[1]?.label || list[2]?.label) list[0].label = null;
    return list;
  }, [start, weeks]);

  const idx = (c: HeatCalendarCell) => c.w * 7 + c.d;
  const spanTo = lockedEnd ?? (pinnedCell ? (hot ?? pinnedCell) : null);
  const span = pinnedCell && spanTo ? { lo: Math.min(idx(pinnedCell), idx(spanTo)), hi: Math.max(idx(pinnedCell), idx(spanTo)) } : null;
  let spanTotal = 0;
  if (span) {
    for (let i = span.lo; i <= span.hi; i++) spanTotal += count(level(Math.floor(i / 7), i % 7));
  }
  const select = (cell: HeatCalendarCell) => {
    if (lockedEnd) {
      setPinned(null);
      setSpanEnd(null);
      onSelectDate?.(dateOf(cell.w, cell.d));
    } else if (pinnedCell && idx(pinnedCell) === idx(cell)) {
      setPinned(null);
    } else if (pinnedCell) {
      setSpanEnd(cell);
      onSelectDate?.(dateOf(cell.w, cell.d));
    } else {
      setPinned(cell);
      onSelectDate?.(dateOf(cell.w, cell.d));
    }
  };

  const tip = lockedEnd ?? hot ?? pinnedCell;
  const tipDate = tip ? dateOf(tip.w, tip.d) : null;
  const tipDays = span ? span.hi - span.lo + 1 : 1;
  const tipTotal = span ? spanTotal : tip ? count(level(tip.w, tip.d)) : 0;
  const selectedKey = selectedDate && validCell({ w: 0, d: 0 }) ? selectedDate.getTime() : null;
  const gridWeeks = weeks;
  const pitch = compact ? 13 : 17;

  return (
    <div className={cn('am-heat', compact && 'is-compact', className)}>
      <div
        ref={gridRef}
        className="am-heat__grid"
        style={{
          gridTemplateColumns: `repeat(${gridWeeks}, minmax(0, 1fr))`,
          maxWidth: gridWeeks * pitch,
          rowGap: 3,
          columnGap: 3,
          ['--am-heat-pitch' as string]: `${pitch}px`,
        }}
        onPointerLeave={() => setHover(null)}
      >
        {cols.map((c) =>
          c.label ? (
            <span key={c.id} className="am-heat__month" style={{ gridColumn: c.w + 1, gridRow: 1 }}>
              {c.label}
            </span>
          ) : null,
        )}
        {cols.map(({ w }) =>
          DAYS.map((d) => {
            const date = dateOf(w, d);
            if (future(w, d)) return null;
            const v = level(w, d);
            const b = bucket(v);
            const i = w * 7 + d;
            const on = hot?.w === w && hot?.d === d;
            const isPinned = pinnedCell?.w === w && pinnedCell?.d === d;
            const isEnd = span ? i === span.lo || i === span.hi : isPinned;
            const isSelected = selectedKey !== null && date?.getTime() === selectedKey;
            const dim = (step !== null && step !== b) || (span !== null && (i < span.lo || i > span.hi));
            // the ripple: the hovered cell rises most, the ring around it a little, two out barely
            const dist = hot ? Math.max(Math.abs(hot.w - w), Math.abs(hot.d - d)) : 9;
            const lift = reduce || !canHover ? 1 : dist === 0 ? LIFT[0] : canHover && dist < LIFT.length ? LIFT[dist] : 1;
            return (
              <span
                key={`${w}-${d}`}
                className="am-heat__slot"
                style={{
                  gridColumn: w + 1,
                  gridRow: d + 2,
                  opacity: dim ? 0.25 : 1,
                  zIndex: lift > 1 ? LIFT.length - dist : 0,
                }}
              >
                <motion.button
                  type="button"
                  aria-label={date ? `${count(v)} ${unit} on ${dayFormat.format(date)}` : `${count(v)} ${unit}`}
                  data-heat-cell={`${w}-${d}`}
                  aria-pressed={isEnd || isSelected}
                  aria-describedby={on && tipDate ? tooltipId : undefined}
                  onPointerEnter={() => setHover({ w, d })}
                  onFocus={() => setHover({ w, d })}
                  onBlur={() => setHover(null)}
                  onClick={() => select({ w, d })}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      setPinned(null);
                      setSpanEnd(null);
                    }
                  }}
                  className="am-heat__hit"
                  whileTap={reduce ? undefined : { scale: 0.9, transition: SPRING_PRESS }}
                >
                  <motion.span
                    className="am-heat__cell"
                    style={{
                      background: fill(b),
                      boxShadow:
                        isSelected || isEnd
                          ? '0 0 0 1.5px var(--bg, #000), 0 0 0 3px var(--ink, #f2f2f1)'
                          : 'none',
                      transition: 'box-shadow 150ms',
                    }}
                    // the diagonal wave: each cell arrives (w + d) steps after the corner;
                    // once settled, the ripple spreads out from the hovered cell by distance
                    initial={reduce ? false : { opacity: 0, scale: 0.4 }}
                    animate={
                      settled
                        ? { opacity: 1, scale: lift, transition: { ...SPRING_PRESS, delay: Math.min(dist, 3) * 0.03 } }
                        : { opacity: 1, scale: 1, transition: reduce ? { duration: 0 } : { ...SPRING_PRESS, delay: (w + d) * 0.018 } }
                    }
                  >
                    <AnimatePresence>
                      {on && !isEnd ? (
                        <motion.span
                          className="am-heat__ring"
                          initial={reduce ? false : { opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.12, ease: EASE_OUT }}
                        />
                      ) : null}
                    </AnimatePresence>
                  </motion.span>
                </motion.button>
              </span>
            );
          }),
        )}
        {tip && tipDate ? (
          <motion.div
            id={tooltipId}
            key={lockedEnd ? 'locked' : 'hover'}
            className="am-heat__tip"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={reduce ? { duration: 0.12 } : SPRING_LAYOUT}
            style={{ left: `${(tip.w / gridWeeks) * 100}%`, top: `${((7 - tip.d) / 8) * 100}%` }}
          >
            <b className="am-tabular">{tipTotal}</b> {unit}
            <span>
              {tipDays > 1 && span && start
                ? `${rangeFormat.format(addDays(start, span.lo))} – ${rangeFormat.format(addDays(start, span.hi))}`
                : dayFormat.format(tipDate)}
            </span>
            {tipDays > 1 ? <em>{tipDays} days</em> : null}
          </motion.div>
        ) : null}
        {children}
      </div>
      <div className="am-heat__legend">
        <span>{start && end ? `${rangeFormat.format(start)} – ${rangeFormat.format(end)}` : '\u00a0'}</span>
        <span className="am-heat__steps" onPointerLeave={() => setStep(null)}>
          <i>{labels?.less ?? 'less'}</i>
          {STEPS.map((s, i) => (
            <button
              key={s}
              type="button"
              aria-label={`Show activity level ${i}`}
              aria-pressed={step === i}
              onPointerEnter={() => {
                if (canHover) setStep(i);
              }}
              onFocus={() => setStep(i)}
              onBlur={() => setStep(null)}
              onClick={() => setStep(step === i ? null : i)}
              style={{ background: fill(i), transform: !reduce && step === i ? 'scale(1.25)' : undefined }}
            />
          ))}
          <i>{labels?.more ?? 'more'}</i>
        </span>
      </div>
    </div>
  );
}
