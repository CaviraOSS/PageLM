'use client';

/* ══ Bencho Card Swap — PageLM AMOLED adaptation ══════════════════════════
 * Original block: https://bencho.dev/blocks/card-swap (MIT, © Lorenzo Cabra)
 * Preserves flat perspective stage (no preserve-3d, perspective: 1000px,
 * perspective-origin: 150px 95px), slot-based z-index paint order,
 * STEP_X=34, STEP_Y=26, STEP_Z=70, skewY(6deg), 600ms cubic-bezier(0.22,1,0.36,1),
 * concentric 20px outer / 17px inner frame, rubber-band drag 160*tanh(d/160),
 * and release thresholds (far < 6 || far > 70 || (quick && far > 24)).
 *
 * Swiping or clicking the front card ONLY cycles the stack order — it NEVER
 * silently grades a flashcard.
 */

import './card-swap.css';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export const CARD_SWAP_STEP_X = 34;
export const CARD_SWAP_STEP_Y = 26;
export const CARD_SWAP_STEP_Z = 70;
const MAX_VISIBLE_SLOTS = 4;

export interface CardSwapItem {
  id: string;
  title?: string;
  src?: string;
}

export interface CardSwapProps<T extends CardSwapItem> {
  items: T[];
  /** Auto-cycle off by default so cards never jump while studying. */
  auto?: boolean;
  /** Seconds between auto swaps when auto is true. */
  every?: number;
  /** Preset stage dimensions: "classic" (196×246 card in 360×350) or "study" (352×256 card in 500×368) or "compact" (240×176 card in 368×266). */
  variant?: 'classic' | 'study' | 'compact';
  /** Render custom card content inside the concentric 17px inner frame. */
  renderCard?: (item: T, meta: { isFront: boolean; slotIndex: number; indexInDeck: number; total: number }) => ReactNode;
  /** Fires whenever the front card changes via click, drag, keyboard, or buttons. */
  onActiveChange?: (item: T, index: number) => void;
  /** Fires after a swap gesture cycles the front card to the back or brings the back forward. */
  onSwap?: (direction: 'next' | 'prev', nextFront: T) => void;
  /** Show built-in Previous / Next controls & card counter below the stack. */
  showControls?: boolean;
  /** Force reduced motion (in addition to OS prefers-reduced-motion). */
  reducedMotion?: boolean;
  /** Accessible label for the interactive card stack region. */
  ariaLabel?: string;
  className?: string;
}

const DIMENSIONS = {
  classic: { W: 360, H: 350, CW: 196, CH: 246 },
  study: { W: 492, H: 364, CW: 344, CH: 258 },
  compact: { W: 368, H: 266, CW: 238, CH: 174 },
} as const;

const slotTransform = (k: number) =>
  `translate3d(${k * CARD_SWAP_STEP_X}px, ${-k * CARD_SWAP_STEP_Y}px, ${-k * CARD_SWAP_STEP_Z}px) skewY(6deg)`;

function usePrefersReducedMotion(force?: boolean): boolean {
  const [osReduced, setOsReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setOsReduced(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);
  return Boolean(force || osReduced);
}

export function PagePeelCorner({
  peeled,
  onToggle,
  reducedMotion,
  label,
}: {
  peeled: boolean;
  onToggle: () => void;
  reducedMotion?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      className="csw-peel-corner"
      data-peeled={peeled ? 'true' : undefined}
      data-reduced={reducedMotion ? 'true' : undefined}
      data-csw-no-drag=""
      aria-pressed={peeled}
      aria-label={label ?? (peeled ? 'Hide peeled answer' : 'Peel corner to reveal answer')}
      title={label ?? (peeled ? 'Hide answer' : 'Peel corner to reveal answer')}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      <svg className="csw-peel-svg" viewBox="0 0 48 48" aria-hidden="true">
        <defs>
          <linearGradient id="cswPeelBack" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#262420" />
            <stop offset="55%" stopColor="#191816" />
            <stop offset="100%" stopColor="#0f0e0d" />
          </linearGradient>
          <linearGradient id="cswPeelUnder" x1="1" y1="0" x2="0.2" y2="0.8">
            <stop offset="0%" stopColor="var(--lm-ember, #d99b52)" stopOpacity={peeled ? '0.52' : '0.28'} />
            <stop offset="100%" stopColor="#0b0b0b" stopOpacity="0.92" />
          </linearGradient>
        </defs>
        <path d="M0 0 H48 V48 Z" fill="url(#cswPeelUnder)" />
        <path d="M0 0 C5 18 10 34 15 39 C20 44 32 45 48 48 L0 0 Z" fill="rgba(0,0,0,0.45)" />
        <path d="M0 0 C4 16 8 30 14 34 C20 38 33 43 48 48 C34 36 16 18 0 0 Z" fill="url(#cswPeelBack)" stroke="rgba(242,237,226,0.22)" strokeWidth="0.9" />
      </svg>
    </button>
  );
}

export function CardSwap<T extends CardSwapItem>({
  items,
  auto = false,
  every = 4,
  variant = 'study',
  renderCard,
  onActiveChange,
  onSwap,
  showControls = true,
  reducedMotion,
  ariaLabel = 'Card stack',
  className,
}: CardSwapProps<T>) {
  const reduce = usePrefersReducedMotion(reducedMotion);
  const { W, H, CW, CH } = DIMENSIONS[variant];

  const [order, setOrder] = useState<string[]>(() => items.map((c) => c.id));
  const [scale, setScale] = useState(1);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const els = useRef<Record<string, HTMLDivElement | null>>({});
  const unhook = useRef(() => {});
  const st = useRef({
    hover: false,
    drag: null as null | {
      id: string;
      real: boolean;
      pid: number;
      x: number;
      y: number;
      dx: number;
      dy: number;
      t: number;
    },
  });

  // Synchronize order cleanly when items are added/removed/filtered while preserving current front card if still present.
  const itemIdsKey = useMemo(() => items.map((i) => i.id).join('\u0000'), [items]);
  useEffect(() => {
    setOrder((prev) => {
      const nextIds = items.map((c) => c.id);
      const validSet = new Set(nextIds);
      const kept = prev.filter((id) => validSet.has(id));
      const keptSet = new Set(kept);
      const added = nextIds.filter((id) => !keptSet.has(id));
      return [...kept, ...added];
    });
  }, [itemIdsKey, items]);

  // Responsive proportional scaling so the exact Bencho geometry fits 390px mobile and narrow sidebars without overflow.
  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const measure = () => {
      const available = node.clientWidth;
      if (available > 0) {
        setScale(Math.min(1, available / W));
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, [W]);

  const itemMap = useMemo(() => new Map(items.map((item, index) => [item.id, { item, index }])), [items]);

  const frontId = order[0];
  const frontEntry = frontId ? itemMap.get(frontId) : undefined;

  // Notify parent whenever the active front card changes.
  const lastReportedId = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (frontEntry && frontEntry.item.id !== lastReportedId.current) {
      lastReportedId.current = frontEntry.item.id;
      onActiveChange?.(frontEntry.item, frontEntry.index);
    }
  }, [frontEntry, onActiveChange]);

  const settle = useCallback(() => {
    for (const el of Object.values(els.current)) {
      if (el) {
        el.style.transition = '';
        el.style.transform = '';
      }
    }
  }, []);

  const swapNext = useCallback(() => {
    settle();
    setOrder((prev) => {
      if (prev.length <= 1) return prev;
      const next = [...prev.slice(1), prev[0]];
      const entry = itemMap.get(next[0]);
      if (entry) onSwap?.('next', entry.item);
      return next;
    });
  }, [itemMap, onSwap, settle]);

  const swapPrev = useCallback(() => {
    settle();
    setOrder((prev) => {
      if (prev.length <= 1) return prev;
      const next = [prev[prev.length - 1], ...prev.slice(0, -1)];
      const entry = itemMap.get(next[0]);
      if (entry) onSwap?.('prev', entry.item);
      return next;
    });
  }, [itemMap, onSwap, settle]);

  useEffect(() => () => unhook.current(), []);

  const grab = (e: ReactPointerEvent<HTMLDivElement>, id: string, front: boolean) => {
    // Let buttons/links/peel corners inside the front card receive clicks cleanly without triggering a card drag.
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('button, a, input, textarea, select, [data-csw-no-drag]')) return;

    const s = st.current;
    if (s.drag && e.nativeEvent.isTrusted && !s.drag.real) {
      unhook.current();
      s.drag = null;
      settle();
    }
    if (!front || s.drag || e.button !== 0 || items.length <= 1) return;

    const el = e.currentTarget;
    s.drag = {
      id,
      real: e.nativeEvent.isTrusted,
      pid: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      dx: 0,
      dy: 0,
      t: performance.now(),
    };
    el.style.transition = 'none';

    // Exact Bencho rubber-band formula: 160 * Math.tanh(d / 160)
    const rub = (d: number) => 160 * Math.tanh(d / 160);
    const mine = (ev: PointerEvent) => !!s.drag && ev.pointerId === s.drag.pid && ev.isTrusted === s.drag.real;

    const mv = (ev: PointerEvent) => {
      if (!mine(ev) || !s.drag) return;
      const d = s.drag;
      d.dx = (ev.clientX - d.x) / Math.max(0.35, scale);
      d.dy = (ev.clientY - d.y) / Math.max(0.35, scale);
      const x = rub(d.dx);
      const y = rub(d.dy);
      el.style.transform = `${slotTransform(0)} translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(x * 0.05).toFixed(2)}deg)`;
    };

    const up = (ev: PointerEvent) => {
      if (!mine(ev) || !s.drag) return;
      const d = s.drag;
      s.drag = null;
      unhook.current();
      const far = Math.hypot(d.dx, d.dy);
      const quick = far / Math.max(1, performance.now() - d.t) > 0.6;
      // Exact Bencho release thresholds: press (<6), far drag (>70), or quick flick (>24)
      if (ev.type !== 'pointercancel' && (far < 6 || far > 70 || (quick && far > 24))) {
        swapNext();
        return;
      }
      settle();
    };

    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    unhook.current = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      unhook.current = () => {};
    };
  };

  // Optional auto-cycle (strictly false by default; paused on hover, drag, hidden tab, or reduced motion)
  useEffect(() => {
    if (!auto || reduce || items.length <= 1) return;
    const id = window.setInterval(() => {
      if (!st.current.hover && !st.current.drag && !document.hidden) swapNext();
    }, Math.max(1.5, every) * 1000);
    return () => window.clearInterval(id);
  }, [auto, every, reduce, items.length, swapNext]);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('input, textarea, select')) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      swapNext();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      swapPrev();
    }
  };

  // Show up to MAX_VISIBLE_SLOTS cards in the physical 3D stack (plus the card just sent to back if deck > MAX_VISIBLE_SLOTS)
  // so large flashcard decks stay crisp and fast while preserving exact back-slot depth travel.
  const visibleIds = useMemo(() => {
    if (order.length <= MAX_VISIBLE_SLOTS + 1) return order;
    return [...order.slice(0, MAX_VISIBLE_SLOTS), order[order.length - 1]];
  }, [order]);

  const renderedItems = useMemo(() => {
    const visibleSet = new Set(visibleIds);
    // Stable DOM key ordering from items array ensures CSS transform transitions animate smoothly across slot changes.
    return items.filter((item) => visibleSet.has(item.id));
  }, [items, visibleIds]);

  const scaledHeight = Math.ceil(H * scale);
  const frontPosition = frontEntry ? frontEntry.index + 1 : 0;

  if (!items.length) return null;

  return (
    <div
      ref={wrapRef}
      className={`csw-root${className ? ` ${className}` : ''}`}
      style={{ '--csw-scale': scale } as CSSProperties}
      role="region"
      aria-roledescription="card stack"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={onKeyDown}
    >
      <div className="csw-viewport" style={{ height: scaledHeight }}>
        <div className="csw-scaler" style={{ width: W, height: H }}>
          <div
            className="csw"
            style={{ width: W, height: H }}
            onPointerEnter={() => { st.current.hover = true; }}
            onPointerLeave={() => { st.current.hover = false; }}
          >
            <div className="csw-stage" style={{ width: CW, height: CH }}>
              {renderedItems.map((c) => {
                const slotIndex = visibleIds.indexOf(c.id);
                const k = slotIndex === -1 ? visibleIds.length - 1 : slotIndex;
                const front = k === 0;
                const origIndex = itemMap.get(c.id)?.index ?? 0;
                const visualDepth = Math.min(k, MAX_VISIBLE_SLOTS - 1);
                const isOverflowTail = order.length > MAX_VISIBLE_SLOTS + 1 && k === visibleIds.length - 1;

                return (
                  <div
                    key={c.id}
                    ref={(el) => { els.current[c.id] = el; }}
                    className="csw-card"
                    data-front={front ? 'true' : undefined}
                    data-slot={k}
                    data-reduced={reduce ? 'true' : undefined}
                    style={{
                      zIndex: visibleIds.length - k,
                      opacity: isOverflowTail ? 0 : 1,
                      ['--t' as string]: slotTransform(visualDepth),
                    }}
                    onPointerDown={(e) => grab(e, c.id, front)}
                  >
                    <div className="csw-inner">
                      {renderCard ? (
                        renderCard(c, { isFront: front, slotIndex: k, indexInDeck: origIndex, total: items.length })
                      ) : (
                        <>
                          {c.src && <img className="csw-photo" src={c.src} alt={c.title ?? ''} draggable={false} />}
                          {c.title && <div className="csw-tag">{c.title}</div>}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {showControls && items.length > 1 && (
        <div className="csw-controls" aria-label="Card stack navigation">
          <button
            type="button"
            className="csw-nav-btn"
            onClick={swapPrev}
            aria-label="Previous card"
          >
            <ChevronLeft size={14} strokeWidth={1.75} aria-hidden="true" />
            Previous
          </button>
          <span className="csw-counter" aria-live="polite">
            {frontPosition} / {items.length}
          </span>
          <button
            type="button"
            className="csw-nav-btn"
            onClick={swapNext}
            aria-label="Next card"
          >
            Next
            <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

export default CardSwap;
