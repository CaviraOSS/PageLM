'use client';

import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';

export interface AnimatedTabItem {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly description?: string;
  readonly image?: string;
  readonly imageAlt?: string;
  readonly render?: () => React.ReactNode;
}

export interface AnimatedTabsProps {
  /** Tab definitions driving both the clipped pill triggers and the stacked card deck. */
  readonly tabs: readonly AnimatedTabItem[];
  /** Controlled active tab id. */
  readonly value?: string;
  /** Uncontrolled initial tab id. Defaults to first tab. */
  readonly defaultValue?: string;
  /** Callback fired when active tab changes. */
  readonly onValueChange?: (value: string) => void;
  readonly ariaLabel?: string;
  readonly className?: string;
}

const MAX_PEEK = 3;

const DECK_SPRING = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 28,
  mass: 0.85,
};

const FADE_SPRING = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 34,
  mass: 0.7,
};

function supportsFineHover(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

function depthFromActive(index: number, activeIndex: number, total: number): number {
  return (index - activeIndex + total) % total;
}

function computeRestPose(depth: number, selected: boolean, visible: boolean, direction: number) {
  if (!visible) {
    return { x: direction * -14, y: -32, scale: 0.9, rotate: 0, opacity: 0 };
  }
  if (selected) {
    return { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 };
  }
  return {
    x: 0,
    y: -11 * depth,
    scale: 1 - depth * 0.032,
    rotate: 0,
    opacity: Math.max(0.8, 1 - depth * 0.09),
  };
}

function computeFanPose(depth: number, selected: boolean, visible: boolean) {
  if (!visible) return { x: 0, y: 0, scale: 0.92, rotate: 0, opacity: 0 };
  if (selected) return { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 };
  const side = depth % 2 === 1 ? -1 : 1;
  const tier = Math.ceil(depth / 2);
  return {
    x: side * (82 + (tier - 1) * 34),
    y: 8 + (tier - 1) * 6,
    scale: 0.92 - (tier - 1) * 0.03,
    rotate: side * (5.5 + (tier - 1) * 2),
    opacity: Math.max(0.86, 1 - (tier - 1) * 0.06),
  };
}

function DeckCard({
  tab,
  depth,
  selected,
}: {
  tab: AnimatedTabItem;
  depth: number;
  selected: boolean;
}) {
  return (
    <div className="plm-atabs__card">
      <div className="plm-atabs__media-wrap">
        <div className="plm-atabs__media">
          {tab.render ? (
            <div className="plm-atabs__slot">{tab.render()}</div>
          ) : tab.image ? (
            <img src={tab.image} alt={tab.imageAlt ?? tab.title} draggable={false} />
          ) : null}
          {!selected && (
            <div
              className="plm-atabs__dim"
              aria-hidden="true"
              style={{ opacity: Math.min(0.42, 0.1 + depth * 0.12) }}
            />
          )}
        </div>
      </div>
      <div className="plm-atabs__foot">
        <h3>
          <span>{tab.label}</span>
          <span className="plm-atabs__sep" aria-hidden="true">·</span>
          <em>{tab.title}</em>
        </h3>
        {tab.description && <p>{tab.description}</p>}
      </div>
    </div>
  );
}

/**
 * Original PageLM AnimatedTabs.
 * Dual-layer clip-path inverted tab bar paired with a physical stacked card
 * deck that fans side cards left/right on fine-pointer hover and handles rapid
 * switching and directional keyboard navigation cleanly.
 */
export function AnimatedTabs({
  tabs,
  value,
  defaultValue,
  onValueChange,
  ariaLabel = 'Study outputs',
  className,
}: AnimatedTabsProps) {
  const reduced = useReducedMotion() ?? false;
  const controlled = value !== undefined;
  const [internal, setInternal] = React.useState(() => defaultValue ?? tabs[0]?.id ?? '');
  const activeId = controlled ? value : internal;

  const activeIndex = Math.max(0, tabs.findIndex(t => t.id === activeId));
  const activeTab = tabs[activeIndex] ?? tabs[0];

  const prevIndexRef = React.useRef(activeIndex);
  const directionRef = React.useRef(1);
  if (prevIndexRef.current !== activeIndex) {
    directionRef.current = activeIndex > prevIndexRef.current ? 1 : -1;
    prevIndexRef.current = activeIndex;
  }

  const [fanned, setFanned] = React.useState(false);
  const listRef = React.useRef<HTMLDivElement | null>(null);
  const btnRefs = React.useRef(new Map<string, HTMLButtonElement>());
  const [clipRect, setClipRect] = React.useState({ left: 0, width: 0, total: 0 });

  const selectTab = React.useCallback(
    (nextId: string) => {
      if (nextId === activeId) return;
      if (!tabs.some(t => t.id === nextId)) return;
      if (!controlled) setInternal(nextId);
      onValueChange?.(nextId);
    },
    [activeId, controlled, onValueChange, tabs],
  );

  const measure = React.useCallback(() => {
    const list = listRef.current;
    const btn = btnRefs.current.get(activeId);
    if (!list || !btn) return;
    const lr = list.getBoundingClientRect();
    const br = btn.getBoundingClientRect();
    setClipRect({ left: br.left - lr.left, width: br.width, total: lr.width });
  }, [activeId]);

  React.useLayoutEffect(() => {
    measure();
  }, [measure, tabs]);

  React.useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(list);
    for (const node of btnRefs.current.values()) ro.observe(node);
    return () => ro.disconnect();
  }, [measure, tabs]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!tabs.length) return;
    let next = activeIndex;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      next = (activeIndex + 1) % tabs.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      next = (activeIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') {
      event.preventDefault();
      next = 0;
    } else if (event.key === 'End') {
      event.preventDefault();
      next = tabs.length - 1;
    } else {
      return;
    }
    const target = tabs[next];
    if (!target) return;
    selectTab(target.id);
    btnRefs.current.get(target.id)?.focus();
  };

  if (!activeTab) return null;

  const clipPath =
    clipRect.width > 0 && clipRect.total > 0
      ? `inset(0 ${Math.max(0, clipRect.total - clipRect.left - clipRect.width)}px 0 ${clipRect.left}px round 999px)`
      : 'inset(0 100% 0 0 round 999px)';

  const fanActive = fanned && !reduced;
  const moveTransition = reduced ? { duration: 0.01 } : DECK_SPRING;
  const fadeTransition = reduced ? { duration: 0.01 } : FADE_SPRING;

  return (
    <div className={className ? `plm-atabs ${className}` : 'plm-atabs'} data-fanned={fanActive ? 'true' : 'false'}>
      <div className="plm-atabs__bar" role="tablist" aria-label={ariaLabel} onKeyDown={onKeyDown}>
        <div ref={listRef} className="plm-atabs__list">
          <div className="plm-atabs__row">
            {tabs.map(tab => {
              const selected = tab.id === activeId;
              return (
                <button
                  key={tab.id}
                  ref={node => {
                    if (node) btnRefs.current.set(tab.id, node);
                    else btnRefs.current.delete(tab.id);
                  }}
                  type="button"
                  role="tab"
                  id={`plm-atab-${tab.id}`}
                  aria-selected={selected}
                  aria-controls={`plm-atab-panel-${tab.id}`}
                  tabIndex={selected ? 0 : -1}
                  className="plm-atabs__trigger"
                  onClick={() => selectTab(tab.id)}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="plm-atabs__overlay" aria-hidden="true">
            <div
              className="plm-atabs__clip"
              style={{
                clipPath,
                transition: reduced ? 'none' : 'clip-path 200ms cubic-bezier(0.23, 1, 0.32, 1)',
              }}
            >
              <div className="plm-atabs__row">
                {tabs.map(tab => (
                  <div key={`active-${tab.id}`} className="plm-atabs__trigger plm-atabs__trigger--active">
                    {tab.label}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div
        className="plm-atabs__deck-wrap"
        onMouseEnter={() => { if (supportsFineHover()) setFanned(true); }}
        onMouseLeave={() => setFanned(false)}
      >
        <div className="plm-atabs__deck">
          <div className="plm-atabs__sizer" aria-hidden="true">
            <DeckCard tab={activeTab} depth={0} selected />
          </div>

          {tabs.map((tab, index) => {
            const depth = depthFromActive(index, activeIndex, tabs.length);
            const selected = depth === 0;
            const visible = depth < MAX_PEEK;
            const pose = fanActive
              ? computeFanPose(depth, selected, visible)
              : computeRestPose(depth, selected, visible, directionRef.current);
            const clickable = selected || (fanActive && visible);
            const fanDelay = fanActive && !selected && visible ? depth * 0.035 : 0;

            return (
              <motion.div
                key={tab.id}
                role="tabpanel"
                id={`plm-atab-panel-${tab.id}`}
                aria-labelledby={`plm-atab-${tab.id}`}
                aria-hidden={!selected}
                inert={!clickable ? true : undefined}
                initial={false}
                animate={{
                  opacity: reduced ? (selected ? 1 : 0) : pose.opacity,
                  transform: reduced
                    ? 'translate(0px, 0px) rotate(0deg) scale(1)'
                    : `translate(${pose.x}px, ${pose.y}px) rotate(${pose.rotate}deg) scale(${pose.scale})`,
                }}
                transition={{
                  transform: { ...moveTransition, delay: reduced ? 0 : fanDelay },
                  opacity: { ...fadeTransition, delay: reduced ? 0 : fanDelay },
                }}
                className="plm-atabs__layer"
                data-selected={selected ? 'true' : 'false'}
                data-clickable={!selected && clickable ? 'true' : 'false'}
                style={{
                  zIndex: tabs.length - depth,
                  pointerEvents: clickable ? 'auto' : 'none',
                }}
                onClick={() => { if (!selected && fanActive) selectTab(tab.id); }}
              >
                <DeckCard tab={tab} depth={depth} selected={selected} />
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default AnimatedTabs;
