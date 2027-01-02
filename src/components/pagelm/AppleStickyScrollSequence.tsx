'use client';

import * as React from 'react';

export interface StickyScrollFrame {
  readonly id: string;
  readonly kicker?: string;
  readonly title: string;
  readonly description: string;
  readonly points?: readonly string[];
  readonly accent?: string;
  readonly image?: string;
  readonly imageAlt?: string;
  readonly renderVisual?: (state: { active: boolean; progress: number; reduced: boolean }) => React.ReactNode;
}

export interface AppleStickyScrollSequenceProps {
  /** Total scroll travel height of the pinned desktop track (e.g. "320vh" or px). */
  readonly height?: string | number;
  /** Ordered sequence of frames morphed in lock-step with scroll. */
  readonly frames: readonly StickyScrollFrame[];
  /** Optional ref to an embedded scroll container; auto-detects nearest scrollable ancestor or window if omitted. */
  readonly scrollContainerRef?: React.RefObject<HTMLElement | null>;
  /** Force reduced-motion non-pinned fallback. */
  readonly reducedMotion?: boolean;
  /** Called whenever the nearest active frame index changes. */
  readonly onActiveChange?: (index: number) => void;
  /** Optional skip handler rendered in the walkthrough toolbar. */
  readonly onSkip?: () => void;
  /** Optional completion handler invoked when clicking Next on the final frame. */
  readonly onComplete?: () => void;
  readonly skipLabel?: string;
  readonly completeLabel?: string;
  readonly className?: string;
}

function findScrollParent(node: HTMLElement | null): HTMLElement | null {
  let current = node?.parentElement ?? null;
  while (current) {
    const cs = window.getComputedStyle(current);
    if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && current.scrollHeight >= current.clientHeight) {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Original PageLM AppleStickyScrollSequence.
 * Pinned two-column cinematic stage on desktop where every frame stays mounted
 * and scroll progress continuously drives opacity, transform, and subtle blur
 * in lock-step forward and backward. Collapses cleanly into a non-pinned vertical
 * flow on mobile (< 900px) and under reduced motion without scroll trapping.
 */
export function AppleStickyScrollSequence({
  height,
  frames,
  scrollContainerRef,
  reducedMotion = false,
  onActiveChange,
  onSkip,
  onComplete,
  skipLabel = 'Skip',
  completeLabel = 'Continue',
  className,
}: AppleStickyScrollSequenceProps) {
  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const frameRefs = React.useRef<Array<HTMLElement | null>>([]);
  const [desktop, setDesktop] = React.useState(false);
  const [osReduced, setOsReduced] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [active, setActive] = React.useState(0);

  const onActiveRef = React.useRef(onActiveChange);
  onActiveRef.current = onActiveChange;

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mqWide = window.matchMedia('(min-width: 900px)');
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setDesktop(mqWide.matches);
      setOsReduced(mqReduce.matches);
    };
    sync();
    mqWide.addEventListener('change', sync);
    mqReduce.addEventListener('change', sync);
    return () => {
      mqWide.removeEventListener('change', sync);
      mqReduce.removeEventListener('change', sync);
    };
  }, []);

  const isReduced = reducedMotion || osReduced;
  const pinned = desktop && !isReduced && frames.length > 1;
  const count = Math.max(1, frames.length);

  // Measure continuous scroll progress 0..1 inside either embedded scroller or window.
  // Capture-phase listener on document ensures embedded scrollers stay synced even if
  // external stylesheets activate overflow-y: auto after initial mount.
  React.useEffect(() => {
    if (!pinned) return;
    const track = trackRef.current;
    if (!track) return;

    let raf = 0;
    const compute = () => {
      raf = 0;
      const scroller = scrollContainerRef?.current ?? findScrollParent(track);
      const trackRect = track.getBoundingClientRect();
      const viewTop = scroller ? scroller.getBoundingClientRect().top : 0;
      const viewHeight = scroller ? scroller.clientHeight : window.innerHeight;
      const stickyOffset = Math.min(116, viewHeight * 0.13);
      const travel = Math.max(1, track.offsetHeight - viewHeight);
      const passed = viewTop + stickyOffset - trackRect.top;
      const nextP = clamp01(passed / travel);
      setProgress(nextP);
      const nextIdx = Math.min(count - 1, Math.max(0, Math.round(nextP * (count - 1))));
      setActive(prev => {
        if (prev !== nextIdx) onActiveRef.current?.(nextIdx);
        return nextIdx;
      });
    };

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(compute);
    };

    compute();
    document.addEventListener('scroll', onScroll, { passive: true, capture: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [pinned, count, scrollContainerRef]);

  const jumpToFrame = React.useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(count - 1, index));
      setActive(clamped);
      onActiveRef.current?.(clamped);

      if (!pinned) {
        const node = frameRefs.current[clamped];
        node?.scrollIntoView({ behavior: isReduced ? 'auto' : 'smooth', block: 'start' });
        return;
      }

      const track = trackRef.current;
      if (!track) return;
      const scroller = scrollContainerRef?.current ?? findScrollParent(track);
      const targetRatio = count > 1 ? clamped / (count - 1) : 0;

      if (scroller) {
        const scrollerRect = scroller.getBoundingClientRect();
        const trackRect = track.getBoundingClientRect();
        const trackTopInScroller = trackRect.top - scrollerRect.top + scroller.scrollTop;
        const travel = Math.max(1, track.offsetHeight - scroller.clientHeight);
        scroller.scrollTo({
          top: trackTopInScroller + targetRatio * travel,
          behavior: isReduced ? 'auto' : 'smooth',
        });
      } else {
        const trackTop = track.getBoundingClientRect().top + window.scrollY;
        const travel = Math.max(1, track.offsetHeight - window.innerHeight);
        window.scrollTo({
          top: trackTop + targetRatio * travel,
          behavior: isReduced ? 'auto' : 'smooth',
        });
      }
      setProgress(targetRatio);
    },
    [count, pinned, isReduced, scrollContainerRef],
  );

  const handleNext = () => {
    if (active >= count - 1) onComplete?.();
    else jumpToFrame(active + 1);
  };

  const trackHeight =
    height !== undefined
      ? typeof height === 'number'
        ? `${height}px`
        : height
      : `${Math.max(240, count * 68)}vh`;

  const scaledPos = progress * (count - 1);

  return (
    <div
      className={className ? `plm-sticky ${className}` : 'plm-sticky'}
      data-layout={pinned ? 'pinned' : 'stacked'}
      data-active={active}
    >
      <div className="plm-sticky__bar">
        <div className="plm-sticky__steps" role="tablist" aria-label="Walkthrough frames">
          {frames.map((frame, index) => (
            <button
              key={frame.id}
              type="button"
              role="tab"
              aria-selected={active === index}
              className="plm-sticky__step"
              onClick={() => jumpToFrame(index)}
            >
              <span>{String(index + 1).padStart(2, '0')}</span>
              <em>{frame.kicker ?? frame.title}</em>
            </button>
          ))}
        </div>
        <div className="plm-sticky__controls">
          {onSkip && (
            <button type="button" className="plm-sticky__skip" onClick={onSkip}>
              {skipLabel}
            </button>
          )}
          <button
            type="button"
            className="plm-sticky__btn plm-sticky__btn--ghost"
            disabled={active === 0}
            onClick={() => jumpToFrame(active - 1)}
          >
            Back
          </button>
          <button type="button" className="plm-sticky__btn plm-sticky__btn--primary" onClick={handleNext}>
            {active >= count - 1 ? completeLabel : 'Next'}
          </button>
        </div>
      </div>

      {pinned ? (
        <div ref={trackRef} className="plm-sticky__track" style={{ height: trackHeight }}>
          <div className="plm-sticky__viewport">
            <div className="plm-sticky__stage">
              <div className="plm-sticky__visuals">
                {frames.map((frame, index) => {
                  const delta = scaledPos - index;
                  const dist = Math.abs(delta);
                  const opacity = clamp01(1 - dist * 1.35);
                  const scale = 1.04 - clamp01(dist) * 0.04 + (delta < 0 ? dist * 0.04 : -dist * 0.02);
                  const blur = dist > 0.12 ? Math.min(6, (dist - 0.12) * 8) : 0;
                  const isCurrent = index === active;
                  return (
                    <div
                      key={frame.id}
                      className="plm-sticky__visual-layer"
                      data-active={isCurrent ? 'true' : 'false'}
                      aria-hidden={!isCurrent}
                      style={{
                        opacity,
                        transform: `scale(${scale.toFixed(4)})`,
                        filter: blur > 0.1 ? `blur(${blur.toFixed(2)}px)` : 'none',
                        zIndex: isCurrent ? 2 : 1,
                        pointerEvents: isCurrent ? 'auto' : 'none',
                      }}
                    >
                      {frame.renderVisual ? (
                        frame.renderVisual({ active: isCurrent, progress: clamp01(1 - dist), reduced: isReduced })
                      ) : frame.image ? (
                        <img src={frame.image} alt={frame.imageAlt ?? frame.title} draggable={false} />
                      ) : null}
                    </div>
                  );
                })}
                <div className="plm-sticky__dots" role="group" aria-label="Frame progress">
                  {frames.map((frame, index) => (
                    <button
                      key={frame.id}
                      type="button"
                      className="plm-sticky__dot"
                      data-active={active === index ? 'true' : 'false'}
                      aria-label={`Jump to ${frame.title}`}
                      aria-current={active === index ? 'step' : undefined}
                      onClick={() => jumpToFrame(index)}
                    />
                  ))}
                </div>
              </div>

              <div className="plm-sticky__copy-stage" aria-live="polite">
                {frames.map((frame, index) => {
                  const delta = scaledPos - index;
                  const dist = Math.abs(delta);
                  const opacity = clamp01(1 - dist * 1.45);
                  const translateY = clamp01(dist) * (delta > 0 ? -22 : 22);
                  const isCurrent = index === active;
                  return (
                    <article
                      key={frame.id}
                      className="plm-sticky__copy-layer"
                      data-active={isCurrent ? 'true' : 'false'}
                      aria-hidden={!isCurrent}
                      style={{
                        opacity,
                        transform: `translate3d(0, ${translateY.toFixed(1)}px, 0)`,
                        pointerEvents: isCurrent ? 'auto' : 'none',
                      }}
                    >
                      <h2 className="plm-sticky__heading">
                        <span
                          className="plm-sticky__dash"
                          aria-hidden="true"
                          style={frame.accent ? { background: frame.accent } : undefined}
                        />
                        {frame.title}
                      </h2>
                      <p className="plm-sticky__desc">{frame.description}</p>
                      {frame.points && frame.points.length > 0 && (
                        <ul className="plm-sticky__points">
                          {frame.points.map(point => (
                            <li key={point}>
                              <span
                                className="plm-sticky__star"
                                aria-hidden="true"
                                style={frame.accent ? { color: frame.accent } : undefined}
                              >
                                ✦
                              </span>
                              <span>{point}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="plm-sticky__stack">
          {frames.map((frame, index) => (
            <article
              key={frame.id}
              ref={node => { frameRefs.current[index] = node; }}
              className="plm-sticky__stack-item"
              data-active={active === index ? 'true' : 'false'}
            >
              <div className="plm-sticky__stack-visual">
                {frame.renderVisual ? (
                  frame.renderVisual({ active: true, progress: 1, reduced: isReduced })
                ) : frame.image ? (
                  <img src={frame.image} alt={frame.imageAlt ?? frame.title} draggable={false} />
                ) : null}
              </div>
              <div className="plm-sticky__stack-copy">
                <h2 className="plm-sticky__heading">
                  <span
                    className="plm-sticky__dash"
                    aria-hidden="true"
                    style={frame.accent ? { background: frame.accent } : undefined}
                  />
                  {frame.title}
                </h2>
                <p className="plm-sticky__desc">{frame.description}</p>
                {frame.points && frame.points.length > 0 && (
                  <ul className="plm-sticky__points">
                    {frame.points.map(point => (
                      <li key={point}>
                        <span
                          className="plm-sticky__star"
                          aria-hidden="true"
                          style={frame.accent ? { color: frame.accent } : undefined}
                        >
                          ✦
                        </span>
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default AppleStickyScrollSequence;
