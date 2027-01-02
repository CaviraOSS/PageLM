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
import './chapter-scrubber.css';

export type ScrubberChapter = {
  index: number;
  turn: number;
  title: string;
  start: number;
};

export type ScrubberBookmark = {
  id?: string;
  time: number;
  turn: number;
  label: string;
};

export type ChapterScrubberProps = {
  currentTime: number;
  duration: number;
  chapters: ScrubberChapter[];
  bookmarks?: ScrubberBookmark[];
  activeChapterIndex?: number;
  onSeek: (seconds: number, autoPlay?: boolean) => void;
  /** Pointer magnification reach in px (Bencho default ~30–42px). */
  reach?: number;
  /** Maximum upward tick lift in px (Bencho default ~20–26px). */
  lift?: number;
  disabled?: boolean;
  reducedMotion?: boolean;
  showChapterPills?: boolean;
  ariaLabel?: string;
  className?: string;
};

function formatClock(seconds: number) {
  const total = Number.isFinite(seconds) ? Math.floor(Math.max(0, seconds)) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : String(m)) + ':' + String(s).padStart(2, '0');
}

/**
 * PageLM ChapterScrubber — clean-room magnifying tick timeline inspired by
 * Bencho Chapter Scrubber. Renders fine ruler ticks, tall chapter boundary marks,
 * bookmark pins, pointer-proximity cosine magnification, and chapter readout
 * bound to real podcast timestamps.
 */
export function ChapterScrubber({
  currentTime,
  duration,
  chapters,
  bookmarks = [],
  activeChapterIndex = 0,
  onSeek,
  reach = 38,
  lift = 20,
  disabled = false,
  reducedMotion = false,
  showChapterPills = true,
  ariaLabel = 'Chapter timeline scrubber',
  className,
}: ChapterScrubberProps) {
  const rulerRef = useRef<HTMLDivElement>(null);
  const [rulerWidth, setRulerWidth] = useState(320);
  const [pointerX, setPointerX] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [sysReduced, setSysReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () =>
      setSysReduced(mq.matches || document.documentElement.classList.contains('optical-still'));
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const el = rulerRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 20) setRulerWidth(w);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const still = reducedMotion || sysReduced;
  const effectiveLift = still ? 0 : lift;
  const canSeek = !disabled && duration > 0;

  const tickCount = useMemo(() => {
    return Math.max(32, Math.min(72, Math.floor(rulerWidth / 6)));
  }, [rulerWidth]);

  const tickMeta = useMemo(() => {
    const chapterAt = new Map<number, ScrubberChapter>();
    const bookmarkAt = new Map<number, ScrubberBookmark>();
    if (duration > 0) {
      for (const ch of chapters) {
        const idx = Math.max(
          0,
          Math.min(tickCount - 1, Math.round((ch.start / duration) * (tickCount - 1))),
        );
        if (!chapterAt.has(idx)) chapterAt.set(idx, ch);
      }
      for (const bm of bookmarks) {
        const idx = Math.max(
          0,
          Math.min(tickCount - 1, Math.round((bm.time / duration) * (tickCount - 1))),
        );
        if (!bookmarkAt.has(idx)) bookmarkAt.set(idx, bm);
      }
    }
    return { chapterAt, bookmarkAt };
  }, [chapters, bookmarks, duration, tickCount]);

  const progressRatio = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

  const localXFromClient = useCallback((clientX: number) => {
    const el = rulerRef.current;
    if (!el) return { x: 0, ratio: 0 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const ratio = rect.width > 0 ? x / rect.width : 0;
    return { x, ratio };
  }, []);

  const seekAtRatio = useCallback(
    (ratio: number, snapChapter: boolean) => {
      if (!canSeek) return;
      const targetTime = ratio * duration;
      if (snapChapter && chapters.length > 0 && rulerWidth > 0) {
        const targetPx = ratio * rulerWidth;
        for (const ch of chapters) {
          const chPx = (ch.start / duration) * rulerWidth;
          if (Math.abs(chPx - targetPx) <= 7) {
            onSeek(ch.start, false);
            return;
          }
        }
      }
      onSeek(targetTime, false);
    },
    [canSeek, duration, chapters, rulerWidth, onSeek],
  );

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!canSeek) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {}
    setDragging(true);
    const { x, ratio } = localXFromClient(event.clientX);
    setPointerX(x);
    seekAtRatio(ratio, true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const { x, ratio } = localXFromClient(event.clientX);
    setPointerX(x);
    if (dragging && canSeek) {
      seekAtRatio(ratio, false);
    }
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging) {
      setDragging(false);
      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {}
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!canSeek) return;
    const step = event.shiftKey ? 15 : 5;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      event.stopPropagation();
      onSeek(Math.max(0, currentTime - step), false);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      onSeek(Math.min(duration, currentTime + step), false);
    } else if (event.key === 'PageUp' && chapters.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      const prev = chapters[Math.max(0, activeChapterIndex - 1)];
      if (prev) onSeek(prev.start, false);
    } else if (event.key === 'PageDown' && chapters.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      const next = chapters[Math.min(chapters.length - 1, activeChapterIndex + 1)];
      if (next) onSeek(next.start, false);
    } else if (event.key === 'Home') {
      event.preventDefault();
      event.stopPropagation();
      onSeek(0, false);
    } else if (event.key === 'End') {
      event.preventDefault();
      event.stopPropagation();
      onSeek(duration, false);
    }
  };

  const hoverInfo = useMemo(() => {
    if (pointerX === null || duration <= 0 || rulerWidth <= 0) return null;
    const ratio = Math.max(0, Math.min(1, pointerX / rulerWidth));
    const time = ratio * duration;
    let label = '';
    for (const bm of bookmarks) {
      const bmPx = (bm.time / duration) * rulerWidth;
      if (Math.abs(bmPx - pointerX) <= 7) {
        label = `Pinned · ${bm.label}`;
        break;
      }
    }
    if (!label && chapters.length > 0) {
      let currentChapter = chapters[0];
      for (const ch of chapters) {
        if (ch.start <= time + 0.25) currentChapter = ch;
      }
      label = currentChapter?.title || '';
    }
    return {
      time,
      label,
      leftPct: Math.max(12, Math.min(88, ratio * 100)),
    };
  }, [pointerX, duration, rulerWidth, chapters, bookmarks]);

  const currentChapterTitle = chapters[activeChapterIndex]?.title;

  return (
    <div className={`pg-cs ${className ?? ''}`} data-chapter-scrubber="">
      <div className="pg-cs__row">
        <span className="pg-cs__time">{formatClock(currentTime)}</span>

        <div
          ref={rulerRef}
          className="pg-cs__ruler-wrap"
          role="slider"
          tabIndex={canSeek ? 0 : -1}
          aria-label={ariaLabel}
          aria-disabled={!canSeek}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          aria-valuetext={
            `${formatClock(currentTime)} of ${formatClock(duration)}` +
            (currentChapterTitle ? ` · ${currentChapterTitle}` : '')
          }
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            if (!dragging) setPointerX(null);
          }}
          onKeyDown={handleKeyDown}
        >
          {hoverInfo && (
            <div
              className="pg-cs__popover"
              style={{ left: `${hoverInfo.leftPct}%` }}
              aria-hidden="true"
            >
              <span className="pg-cs__popover-time">{formatClock(hoverInfo.time)}</span>
              {hoverInfo.label && (
                <span className="pg-cs__popover-label">{hoverInfo.label}</span>
              )}
            </div>
          )}

          <div className="pg-cs__ticks" aria-hidden="true">
            {Array.from({ length: tickCount }, (_, index) => {
              const tickRatio = tickCount > 1 ? index / (tickCount - 1) : 0;
              const tickPx = tickRatio * rulerWidth;
              const chapter = tickMeta.chapterAt.get(index);
              const bookmark = tickMeta.bookmarkAt.get(index);
              const isPlayed = duration > 0 && tickRatio <= progressRatio + 0.002;
              const baseHeight = chapter ? 17 : bookmark ? 15 : 9;

              let mag = 0;
              if (pointerX !== null && effectiveLift > 0) {
                const dist = Math.abs(pointerX - tickPx);
                if (dist < reach) {
                  mag = Math.pow(Math.cos((dist / reach) * (Math.PI / 2)), 2);
                }
              }
              const h = Math.round((baseHeight + mag * effectiveLift) * 10) / 10;

              return (
                <span
                  key={index}
                  className={
                    'pg-cs__tick' +
                    (isPlayed ? ' is-played' : '') +
                    (chapter ? ' is-chapter' : '') +
                    (bookmark ? ' is-bookmark' : '') +
                    (mag > 0.35 ? ' is-magnified' : '')
                  }
                  style={{ height: `${h}px` }}
                />
              );
            })}
          </div>

          {duration > 0 && (
            <span
              className="pg-cs__playhead"
              style={{ left: `${progressRatio * 100}%` }}
              aria-hidden="true"
            />
          )}
        </div>

        <span className="pg-cs__time pg-cs__time--end">{formatClock(duration)}</span>
      </div>

      {showChapterPills && duration > 0 && chapters.length > 0 && (
        <div className="pg-cs__chapters" role="group" aria-label="Episode chapters">
          {chapters.map((chapter, idx) => (
            <button
              key={`${chapter.turn}-${idx}`}
              type="button"
              className={`pg-cs__chapter-btn ${idx === activeChapterIndex ? 'is-current' : ''}`}
              aria-current={idx === activeChapterIndex ? 'true' : undefined}
              title={`Jump to ${chapter.title} (${formatClock(chapter.start)})`}
              onClick={() => onSeek(chapter.start, true)}
            >
              <span className="pg-cs__chapter-time">{formatClock(chapter.start)}</span>
              <span className="pg-cs__chapter-title">{chapter.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default ChapterScrubber;
