'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { motion } from 'motion/react';
import {
  Download,
  ExternalLink,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Trash2,
} from 'lucide-react';
import './cover-flow.css';

export type CoverFlowItem = {
  id: string;
  title: string;
  subtitle?: string;
  meta?: string;
  badge?: string;
  durationLabel?: string;
  artwork?: ReactNode;
  artworkThumb?: ReactNode;
  isCurrent?: boolean;
  isPlaying?: boolean;
  /** 0..1 playback progress for the currently loaded episode. */
  progress?: number;
  downloadHref?: string;
};

export type CoverFlowProps = {
  items: CoverFlowItem[];
  activeIndex?: number;
  defaultActiveIndex?: number;
  onActiveIndexChange?: (index: number, item: CoverFlowItem) => void;
  /**
   * STRICT: defaults to false. Browsing or selecting covers MUST NEVER autoplay
   * or restart audio as a side effect.
   */
  defaultPlaying?: boolean;
  playing?: boolean;
  onPlayingChange?: (playing: boolean, item: CoverFlowItem) => void;
  onOpenItem?: (item: CoverFlowItem) => void;
  onDeleteItem?: (item: CoverFlowItem) => void;
  cardSize?: number;
  perspective?: number;
  disabled?: boolean;
  reducedMotion?: boolean;
  className?: string;
  ariaLabel?: string;
};

const SPRING = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 28,
  mass: 0.9,
};

function clampIndex(index: number, length: number) {
  if (length <= 0) return 0;
  return Math.max(0, Math.min(length - 1, index));
}

function useCompactOrReduced(explicitReduced?: boolean) {
  const [narrow, setNarrow] = useState(false);
  const [sysReduced, setSysReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mqNarrow = window.matchMedia('(max-width: 560px)');
    const mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      setNarrow(mqNarrow.matches);
      setSysReduced(
        mqReduced.matches || document.documentElement.classList.contains('optical-still'),
      );
    };
    update();
    mqNarrow.addEventListener('change', update);
    mqReduced.addEventListener('change', update);
    return () => {
      mqNarrow.removeEventListener('change', update);
      mqReduced.removeEventListener('change', update);
    };
  }, []);

  return { narrow, reduced: Boolean(explicitReduced || sysReduced) };
}

/**
 * PageLM CoverFlow — clean-room 3D Cover Flow carousel and glass mini-player
 * inspired by the observable Wensity Cover Flow interaction pattern.
 *
 * Strictly preserves non-autoplay browsing: changing the active cover by click,
 * drag, or keyboard arrow keys never triggers or restarts audio playback.
 */
export function CoverFlow({
  items,
  activeIndex: controlledIndex,
  defaultActiveIndex = 0,
  onActiveIndexChange,
  defaultPlaying = false,
  playing: controlledPlaying,
  onPlayingChange,
  onOpenItem,
  onDeleteItem,
  cardSize = 232,
  perspective = 1100,
  disabled = false,
  reducedMotion,
  className,
  ariaLabel = 'Episode Cover Flow',
}: CoverFlowProps) {
  const [internalIndex, setInternalIndex] = useState(() =>
    clampIndex(defaultActiveIndex, items.length),
  );
  const [internalPlaying, setInternalPlaying] = useState(Boolean(defaultPlaying));
  const { narrow, reduced } = useCompactOrReduced(reducedMotion);
  const useFlatMode = narrow || reduced;

  const activeIndex = clampIndex(
    controlledIndex !== undefined ? controlledIndex : internalIndex,
    items.length,
  );

  useEffect(() => {
    if (controlledIndex === undefined && internalIndex >= items.length && items.length > 0) {
      setInternalIndex(items.length - 1);
    }
  }, [controlledIndex, internalIndex, items.length]);

  const setActive = useCallback(
    (nextRaw: number) => {
      if (!items.length) return;
      const next = clampIndex(nextRaw, items.length);
      if (controlledIndex === undefined) setInternalIndex(next);
      const item = items[next];
      if (item && next !== activeIndex) {
        onActiveIndexChange?.(next, item);
      }
    },
    [items, controlledIndex, activeIndex, onActiveIndexChange],
  );

  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    lastX: number;
    lastTime: number;
    velocityX: number;
    moved: boolean;
  } | null>(null);
  const suppressClickUntil = useRef(0);

  const handleStagePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (useFlatMode || disabled || items.length <= 1) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      lastX: event.clientX,
      lastTime: performance.now(),
      velocityX: 0,
      moved: false,
    };
  };

  const handleStagePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    if (!state.moved && Math.abs(dx) > 8) {
      state.moved = true;
      setDragging(true);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {}
    }
    if (!state.moved) return;
    const now = performance.now();
    const dt = Math.max(8, now - state.lastTime);
    state.velocityX = (event.clientX - state.lastX) / dt;
    state.lastX = event.clientX;
    state.lastTime = now;
    setDragX(dx);
  };

  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (state.moved) {
      suppressClickUntil.current = performance.now() + 220;
      const dx = event.clientX - state.startX;
      const projected = dx + state.velocityX * 140;
      const stepPx = Math.max(96, cardSize * 0.56);
      const deltaCards = Math.round(-projected / stepPx);
      if (deltaCards !== 0) {
        setActive(activeIndex + deltaCards);
      }
      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {}
    }
    setDragging(false);
    setDragX(0);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!items.length || disabled) return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
    ) {
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      event.stopPropagation();
      setActive(activeIndex - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      setActive(activeIndex + 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      event.stopPropagation();
      setActive(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      event.stopPropagation();
      setActive(items.length - 1);
    }
  };

  const centeredItem = items[activeIndex] ?? null;

  const isCenteredPlaying = useMemo(() => {
    if (!centeredItem) return false;
    if (typeof centeredItem.isPlaying === 'boolean') return centeredItem.isPlaying;
    if (controlledPlaying !== undefined) return Boolean(controlledPlaying && centeredItem.isCurrent);
    return internalPlaying;
  }, [centeredItem, controlledPlaying, internalPlaying]);

  const progressRatio = useMemo(() => {
    if (!centeredItem) return 0;
    const raw = centeredItem.progress ?? 0;
    return Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0;
  }, [centeredItem]);

  const handleTogglePlay = () => {
    if (!centeredItem || disabled) return;
    const next = !isCenteredPlaying;
    if (controlledPlaying === undefined) setInternalPlaying(next);
    onPlayingChange?.(next, centeredItem);
  };

  const handleCardActivate = (index: number, item: CoverFlowItem) => {
    if (disabled) return;
    if (performance.now() < suppressClickUntil.current) return;
    if (index !== activeIndex) {
      setActive(index);
      return;
    }
    onOpenItem?.(item);
  };

  if (!items.length) return null;

  const ringRadius = 17;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = reduced
    ? ringCircumference
    : ringCircumference * (1 - (centeredItem?.isCurrent ? progressRatio : 0));

  const dragOffsetCards = dragging ? dragX / Math.max(120, cardSize * 0.68) : 0;

  return (
    <section
      className={`pg-cf ${className ?? ''}`}
      aria-label={ariaLabel}
      aria-roledescription="carousel"
      data-cover-flow-mode={useFlatMode ? 'flat' : '3d'}
      data-active-index={activeIndex}
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      {useFlatMode ? (
        <div className="pg-cf__flat" role="list" aria-label="Episodes">
          {items.map((item, index) => {
            const isCenter = index === activeIndex;
            return (
              <div className="pg-cf__flat-item" role="listitem" key={item.id}>
                <button
                  type="button"
                  className={`pg-cf__card ${isCenter ? 'is-center' : ''}`}
                  aria-current={isCenter ? 'true' : undefined}
                  aria-label={
                    isCenter ? `Open ${item.title}` : `Focus ${item.title}`
                  }
                  disabled={disabled}
                  onClick={() => handleCardActivate(index, item)}
                >
                  <div className="pg-cf__art">
                    {item.artwork}
                    <div className="pg-cf__art-scrim" aria-hidden="true" />
                    {(item.isPlaying || item.badge) && (
                      <span className="pg-cf__badge">
                        <span className="pg-cf__badge-dot" aria-hidden="true" />
                        {item.isPlaying ? 'Playing' : item.badge}
                      </span>
                    )}
                  </div>
                  <div className="pg-cf__card-copy">
                    <span className="pg-cf__card-title">{item.title}</span>
                    {item.subtitle && (
                      <span className="pg-cf__card-sub">
                        {item.subtitle}
                        {item.durationLabel ? ` · ${item.durationLabel}` : ''}
                      </span>
                    )}
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div
          className={`pg-cf__stage ${dragging ? 'is-dragging' : ''}`}
          style={{ perspective: `${perspective}px` } as CSSProperties}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
        >
          <div className="pg-cf__deck" style={{ height: cardSize + 86 }}>
            {items.map((item, index) => {
              const rawOffset = index - activeIndex + dragOffsetCards;
              const absOffset = Math.abs(rawOffset);
              const isVisible = absOffset <= 2.65;
              const isCenter = index === activeIndex;

              const sign = rawOffset === 0 ? 0 : rawOffset > 0 ? 1 : -1;
              const clampedAbs = Math.min(2.6, absOffset);
              const rotateY =
                clampedAbs < 0.02
                  ? 0
                  : -sign * (Math.min(1, clampedAbs) * 41 + Math.max(0, clampedAbs - 1) * 9);
              const translateX =
                sign *
                (Math.min(1, clampedAbs) * cardSize * 0.66 +
                  Math.max(0, clampedAbs - 1) * cardSize * 0.44);
              const translateZ = -clampedAbs * 92 + (isCenter ? 36 : 0);
              const scale = Math.max(0.72, 1 - clampedAbs * 0.11);
              const opacity = !isVisible ? 0 : clampedAbs > 2.2 ? Math.max(0, 1 - (clampedAbs - 2.2) / 0.45) : 1;
              const brightness = Math.max(0.46, 1 - clampedAbs * 0.24);
              const zIndex = Math.round(50 - absOffset * 10);

              return (
                <motion.div
                  key={item.id}
                  className="pg-cf__card-wrap"
                  style={{
                    width: cardSize,
                    marginLeft: -cardSize / 2,
                    marginTop: -(cardSize + 64) / 2,
                    zIndex,
                    pointerEvents: isVisible ? 'auto' : 'none',
                  }}
                  animate={{
                    x: translateX,
                    z: translateZ,
                    rotateY,
                    scale,
                    opacity,
                    filter: `brightness(${brightness.toFixed(2)})`,
                  }}
                  transition={dragging ? { duration: 0.04, ease: 'linear' } : SPRING}
                  aria-hidden={!isVisible}
                >
                  <button
                    type="button"
                    className={`pg-cf__card ${isCenter ? 'is-center' : ''}`}
                    tabIndex={isVisible ? 0 : -1}
                    aria-current={isCenter ? 'true' : undefined}
                    aria-label={
                      isCenter
                        ? `${item.title} — open episode`
                        : `${item.title} — bring to center`
                    }
                    disabled={disabled}
                    onClick={() => handleCardActivate(index, item)}
                  >
                    <div className="pg-cf__art">
                      {item.artwork}
                      <div className="pg-cf__art-scrim" aria-hidden="true" />
                      {(item.isPlaying || item.badge) && (
                        <span className="pg-cf__badge">
                          <span className="pg-cf__badge-dot" aria-hidden="true" />
                          {item.isPlaying ? 'Playing' : item.badge}
                        </span>
                      )}
                    </div>
                    <div className="pg-cf__card-copy">
                      <span className="pg-cf__card-title">{item.title}</span>
                      <span className="pg-cf__card-sub">
                        {item.subtitle || 'Episode'}
                        {item.durationLabel ? ` · ${item.durationLabel}` : ''}
                      </span>
                    </div>
                  </button>
                </motion.div>
              );
            })}
          </div>
        </div>
      )}

      {centeredItem && (
        <div className="pg-cf__pill" role="region" aria-label="Selected episode mini controls">
          <div className="pg-cf__transport">
            <button
              type="button"
              className="pg-cf__nav-btn"
              aria-label="Previous cover"
              title="Previous cover (←)"
              disabled={disabled || activeIndex <= 0}
              onClick={() => setActive(activeIndex - 1)}
            >
              <SkipBack size={15} />
            </button>
            <button
              type="button"
              className="pg-cf__play-btn"
              aria-label={
                isCenteredPlaying
                  ? `Pause ${centeredItem.title}`
                  : `Play ${centeredItem.title}`
              }
              title={isCenteredPlaying ? 'Pause' : 'Play episode'}
              disabled={disabled}
              onClick={handleTogglePlay}
            >
              <svg className="pg-cf__play-ring" viewBox="0 0 38 38" aria-hidden="true">
                <circle className="pg-cf__play-ring-track" cx="19" cy="19" r={ringRadius} />
                <circle
                  className="pg-cf__play-ring-fill"
                  cx="19"
                  cy="19"
                  r={ringRadius}
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              {isCenteredPlaying ? (
                <Pause size={15} fill="currentColor" />
              ) : (
                <Play size={15} fill="currentColor" style={{ marginLeft: 1 }} />
              )}
            </button>
            <button
              type="button"
              className="pg-cf__nav-btn"
              aria-label="Next cover"
              title="Next cover (→)"
              disabled={disabled || activeIndex >= items.length - 1}
              onClick={() => setActive(activeIndex + 1)}
            >
              <SkipForward size={15} />
            </button>
          </div>

          <button
            type="button"
            className="pg-cf__track-well"
            disabled={disabled}
            aria-label={`Open ${centeredItem.title} in player`}
            title="Open episode"
            onClick={() => onOpenItem?.(centeredItem)}
          >
            <span className="pg-cf__thumb" aria-hidden="true">
              {centeredItem.artworkThumb ?? centeredItem.artwork}
            </span>
            <span className="pg-cf__track-copy">
              <span className="pg-cf__track-title">{centeredItem.title}</span>
              <span className="pg-cf__track-meta">
                {centeredItem.meta || centeredItem.subtitle || 'Saved episode'}
                {centeredItem.durationLabel ? ` · ${centeredItem.durationLabel}` : ''}
              </span>
            </span>
            <span
              className={`pg-cf__eq ${isCenteredPlaying && !reduced ? 'is-playing' : ''}`}
              aria-hidden="true"
            >
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
          </button>

          <div className="pg-cf__actions">
            {onOpenItem && (
              <button
                type="button"
                className="pg-cf__action-btn"
                aria-label={`Open ${centeredItem.title}`}
                title="Open episode"
                disabled={disabled}
                onClick={() => onOpenItem(centeredItem)}
              >
                <ExternalLink size={14} />
              </button>
            )}
            {centeredItem.downloadHref && (
              <a
                className="pg-cf__action-btn pg-cf__action-hide-sm"
                href={centeredItem.downloadHref}
                download
                aria-label={`Download ${centeredItem.title}`}
                title="Download audio"
              >
                <Download size={14} />
              </a>
            )}
            {onDeleteItem && (
              <button
                type="button"
                className="pg-cf__action-btn is-danger pg-cf__action-hide-sm"
                aria-label={`Delete ${centeredItem.title}`}
                title="Delete episode"
                disabled={disabled}
                onClick={() => onDeleteItem(centeredItem)}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      {items.length > 1 && (
        <div className="pg-cf__counter">
          <span>
            {activeIndex + 1} / {items.length}
          </span>
          <div className="pg-cf__dots" role="tablist" aria-label="Choose cover">
            {items.slice(0, 12).map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={idx === activeIndex}
                aria-label={`Show ${item.title}`}
                className={`pg-cf__dot ${idx === activeIndex ? 'is-active' : ''}`}
                onClick={() => setActive(idx)}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export default CoverFlow;
