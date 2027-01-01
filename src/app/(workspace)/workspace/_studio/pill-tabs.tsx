'use client';

// beUI SharedLayoutBg (MIT, starc007/ui-components): a hover / focus pill that
// glides between rows on a shared layoutId and blurs out when the pointer
// leaves. Converted to a press-selected filter bar for the Studio toolkit and
// planner view switch, on AMOLED surfaces.
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'motion/react';
import { useId, useState, type ReactNode } from 'react';
import { cn, SPRING_LAYOUT, SPRING_PRESS } from './core';

export interface PillTabItem<T extends string> {
  id: T;
  label: ReactNode;
  count?: number;
}

const pillVariants: Variants = {
  initial: { opacity: 0, filter: 'blur(6px)' },
  animate: { opacity: 1, filter: 'blur(0px)' },
  exit: (isActive: boolean) => (!isActive ? { opacity: 0, filter: 'blur(6px)' } : {}),
};

const reducedVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: (isActive: boolean) => (!isActive ? { opacity: 0 } : {}),
};

export function PillTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className,
  role = 'tab',
  itemId,
}: {
  items: PillTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  className?: string;
  /** `tab` for a panel switch, `button` for a filter group. */
  role?: 'tab' | 'button';
  /** Extra data attributes keyed by item id. */
  itemId?: (id: T) => Record<string, string>;
}) {
  const uid = useId();
  const reduce = useReducedMotion();
  const [hovered, setHovered] = useState<T | null>(null);

  return (
    <div
      className={cn('am-pills', className)}
      role={role === 'tab' ? 'tablist' : 'group'}
      aria-label={ariaLabel}
      onMouseLeave={() => setHovered(null)}
    >
      {items.map((item) => {
        const active = item.id === value;
        const showHover = hovered === item.id && !active;
        return (
          <motion.button
            key={item.id}
            type="button"
            role={role}
            aria-selected={role === 'tab' ? active : undefined}
            aria-pressed={role === 'button' ? active : undefined}
            data-filter={item.id}
            {...itemId?.(item.id)}
            className={cn('am-pill', active && 'is-active')}
            whileTap={reduce ? undefined : { scale: 0.96 }}
            transition={SPRING_PRESS}
            onMouseEnter={() => setHovered(item.id)}
            onFocus={() => setHovered(item.id)}
            onBlur={() => setHovered(null)}
            onClick={() => onChange(item.id)}
          >
            <AnimatePresence custom={true}>
              {showHover ? (
                <motion.span
                  variants={reduce ? reducedVariants : pillVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  custom={true}
                  className="am-pill__layer"
                >
                  <motion.span layoutId={`am-pill-hover-${uid}`} transition={reduce ? { duration: 0 } : SPRING_LAYOUT} className="am-pill__hover" />
                </motion.span>
              ) : null}
            </AnimatePresence>
            {active ? (
              <motion.span
                layoutId={`am-pill-active-${uid}`}
                transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
                className="am-pill__active"
              />
            ) : null}
            <span className="am-pill__label">{item.label}</span>
            {item.count !== undefined ? <span className="am-pill__count am-tabular">{item.count}</span> : null}
          </motion.button>
        );
      })}
    </div>
  );
}

/**
 * beUI Tabs (`variant="segment"`): the selected indicator is a measured spring
 * box under the trigger, so a tab with a different width glides rather than
 * jumps. Used by the planner's List / Calendar switch.
 */
export function SegmentTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  items: PillTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  const uid = useId();
  const reduce = useReducedMotion();
  return (
    <div role="tablist" aria-label={ariaLabel} className={cn('am-segments', className)}>
      {items.map((item) => {
        const active = item.id === value;
        return (
          <motion.button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={cn('am-segment', active && 'is-active')}
            whileTap={reduce ? undefined : { scale: 0.97 }}
            transition={SPRING_PRESS}
            onClick={() => onChange(item.id)}
          >
            {active ? (
              <motion.span
                layoutId={`am-segment-${uid}`}
                transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
                className="am-segment__bg"
              />
            ) : null}
            <span className="am-segment__label">{item.label}</span>
            {item.count !== undefined ? <span className="am-segment__count am-tabular">{item.count}</span> : null}
          </motion.button>
        );
      })}
    </div>
  );
}
