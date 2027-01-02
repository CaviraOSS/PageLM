'use client';

import * as React from 'react';

export interface PerspectiveMarqueeImage {
  id?: string;
  src?: string;
  alt?: string;
  caption?: string;
  render?: () => React.ReactNode;
}

export interface PerspectiveMarqueeProps {
  /** Scene URLs or rich card definitions distributed across tilted rows. */
  images: ReadonlyArray<string | PerspectiveMarqueeImage>;
  /** Number of horizontal alternating rows. Default: 4. */
  rows?: number;
  /** Cycle duration in seconds for the base row. Default: 40. */
  speed?: number;
  /** X-axis perspective tilt in degrees. Default: 18. */
  rotateX?: number;
  /** Z-axis diagonal tilt in degrees. Default: -22. */
  rotateZ?: number;
  /** Gap between cards and rows in px. Default: 22. */
  gap?: number;
  /** Freeze rows on pointer hover. Default: false. */
  pauseOnHover?: boolean;
  /** Soft alpha fade at the stage edges. Default: true. */
  edgeFade?: boolean;
  /** Subtle dashed gutter lines between cards. Default: true. */
  gridLines?: boolean;
  /** Static non-animated mode (e.g. Low-Resource or reduced motion). */
  staticMode?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

function normalizeItems(items: ReadonlyArray<string | PerspectiveMarqueeImage>): PerspectiveMarqueeImage[] {
  return items.map((item, idx) =>
    typeof item === 'string'
      ? { id: `img-${idx}`, src: item, alt: '' }
      : { id: item.id ?? `item-${idx}`, ...item },
  );
}

/**
 * Original PageLM PerspectiveMarquee.
 * Four horizontal alternating rows tilted on a 3D perspective plane
 * (rotateX=18deg, rotateZ=-22deg), pausing offscreen via IntersectionObserver
 * and rendering statically under reduced motion or Low-Resource mode.
 */
export function PerspectiveMarquee({
  images,
  rows = 4,
  speed = 40,
  rotateX = 18,
  rotateZ = -22,
  gap = 22,
  pauseOnHover = false,
  edgeFade = true,
  gridLines = true,
  staticMode = false,
  className,
  style,
}: PerspectiveMarqueeProps) {
  const hostRef = React.useRef<HTMLDivElement | null>(null);
  const [offscreen, setOffscreen] = React.useState(false);
  const [hovered, setHovered] = React.useState(false);
  const [osReduced, setOsReduced] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setOsReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  React.useEffect(() => {
    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setOffscreen(!entry.isIntersecting);
      },
      { threshold: 0.02 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const rowCount = Math.max(1, Math.min(6, Math.round(rows)));
  const normalized = React.useMemo(() => normalizeItems(images), [images]);

  const rowBuckets = React.useMemo(() => {
    if (!normalized.length) return [] as PerspectiveMarqueeImage[][];
    const buckets: PerspectiveMarqueeImage[][] = [];
    const minPerRow = 5;
    for (let r = 0; r < rowCount; r++) {
      const slice: PerspectiveMarqueeImage[] = [];
      const offset = (r * 2) % normalized.length;
      const count = Math.max(minPerRow, normalized.length);
      for (let i = 0; i < count; i++) {
        slice.push(normalized[(offset + i) % normalized.length]);
      }
      buckets.push(slice);
    }
    return buckets;
  }, [normalized, rowCount]);

  const isStatic = staticMode || osReduced;
  const isPaused = offscreen || (pauseOnHover && hovered);

  return (
    <div
      ref={hostRef}
      className={className ? `plm-pmq ${className}` : 'plm-pmq'}
      data-paused={isPaused ? 'true' : 'false'}
      data-static={isStatic ? 'true' : 'false'}
      data-edge-fade={edgeFade ? 'true' : 'false'}
      data-grid-lines={gridLines ? 'true' : 'false'}
      aria-hidden="true"
      onMouseEnter={pauseOnHover ? () => setHovered(true) : undefined}
      onMouseLeave={pauseOnHover ? () => setHovered(false) : undefined}
      style={style}
    >
      <div
        className="plm-pmq__plane"
        style={{
          gap: `${gap}px`,
          transform: `perspective(1200px) rotateX(${rotateX}deg) rotateZ(${rotateZ}deg) scale(1.24)`,
        }}
      >
        {rowBuckets.map((bucket, rowIndex) => {
          const reverse = rowIndex % 2 === 1;
          const rowDuration = Math.max(12, speed + (rowIndex % 3) * 4);
          return (
            <div className="plm-pmq__row" key={`row-${rowIndex}`}>
              <div
                className="plm-pmq__track"
                style={{
                  animationDuration: `${rowDuration}s`,
                  animationDirection: reverse ? 'reverse' : 'normal',
                }}
              >
                {[0, 1].map(copy => (
                  <div
                    className="plm-pmq__half"
                    key={copy}
                    style={{ gap: `${gap}px`, paddingRight: `${gap}px` }}
                  >
                    {bucket.map((item, cardIdx) => (
                      <div className="plm-pmq__card" key={`${rowIndex}-${copy}-${cardIdx}-${item.id}`}>
                        {item.render ? (
                          item.render()
                        ) : item.src ? (
                          <img src={item.src} alt={item.alt ?? ''} draggable={false} loading="lazy" />
                        ) : null}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default PerspectiveMarquee;
