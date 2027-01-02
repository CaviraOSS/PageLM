'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Files } from 'lucide-react';
import { citationHref, type CitationItem } from '../../../_components/workspace-api';

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

/**
 * Adapted from SmoothUI's MIT `cite-deck` (https://smoothui.dev/components/cite-deck).
 * PageLM keeps the hover/focus chip deck, pinned click state, outside-dismiss and
 * pager interactions, with citation data mapped from `CitationItem[]`.
 */
export default function CiteDeck({ items }: { items: CitationItem[] }) {
  const [active, setActive] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [pinned, setPinned] = useState(false);
  const [anchor, setAnchor] = useState(0);
  const [under, setUnder] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const id = useId();
  const reduced = useReducedMotion();
  const current = active === null ? undefined : items[page];
  const transition = reduced ? { duration: 0 } : { duration: 0.21, ease: EASE_OUT };

  const clearTimer = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Node && root.current?.contains(event.target))) {
        setActive(null);
        setPinned(false);
      }
    };
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, []);

  useEffect(() => {
    if (active === null) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActive(null);
        setPinned(false);
        origin.current?.focus();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [active]);

  const show = (event: { currentTarget: HTMLButtonElement }, index: number, pin: boolean) => {
    clearTimer();
    if (pinned && !pin) return;
    if (pinned && pin && index === active) {
      setActive(null);
      setPinned(false);
      return;
    }
    const bounds = root.current?.getBoundingClientRect();
    const button = event.currentTarget.getBoundingClientRect();
    origin.current = event.currentTarget;
    setUnder(button.top < 220);
    if (bounds) setAnchor((button.top + button.bottom) / 2 - bounds.top);
    if (index !== active) setPage(0);
    setActive(index);
    setPinned(pin);
  };

  const maybeClose = () => {
    if (pinned) return;
    clearTimer();
    closeTimer.current = setTimeout(() => setActive(null), 165);
  };

  if (!items.length) return null;

  return (
    <div className="lm-rm-cites" ref={root}>
      <div className="lm-rm-cites__row">
        <span className="lm-rm-cites__label">
          <Files size={12} strokeWidth={1.7} aria-hidden="true" />
          {items.length} {items.length === 1 ? 'source' : 'sources'}
        </span>
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className="lm-rm-cites__chip"
            aria-controls={active === index ? id : undefined}
            aria-expanded={active === index}
            aria-label={`Citation ${index + 1}: ${item.filename}`}
            data-cite-chip={index}
            onClick={event => show(event, index, true)}
            onPointerEnter={event => { if (event.pointerType === 'mouse') show(event, index, false); }}
            onPointerLeave={maybeClose}
            onFocus={event => { if (!pinned) show(event, index, false); }}
            onBlur={maybeClose}
          >
            <span className="lm-rm-cites__num" aria-hidden="true">{index + 1}</span>
            <span className="lm-rm-cites__name">{item.filename}</span>
          </button>
        ))}
      </div>
      <AnimatePresence>
        {current ? (
          <motion.div
            className={`lm-rm-cites__deck${under ? ' is-under' : ''}`}
            initial={{ opacity: 0, y: reduced ? 0 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : 4 }}
            transition={transition}
            style={{ top: anchor }}
            id={id}
          >
            <div className="lm-rm-cites__card" onPointerEnter={clearTimer} onPointerLeave={maybeClose}>
              <div className="lm-rm-cites__pub">{current.filename}</div>
              <div className="lm-rm-cites__title">
                {current.target ? current.target : 'Cited passage'}
              </div>
              <p className="lm-rm-cites__excerpt">
                {current.excerpt || (current.available
                  ? 'Open the source document to read this passage in context.'
                  : 'This cited source is no longer available.')}
              </p>
              <a
                className="lm-rm-cites__link"
                href={citationHref(current.sourceId, current.chunkId)}
                rel="noopener"
              >
                <span className="truncate">Open in {current.filename}</span>
                <ArrowUpRight size={13} aria-hidden="true" />
              </a>
              {items.length > 1 && (
                <div className="lm-rm-cites__pager">
                  <button
                    type="button"
                    aria-label="Previous source"
                    disabled={page === 0}
                    onClick={() => setPage(page - 1)}
                  >
                    <ChevronLeft size={14} aria-hidden="true" />
                  </button>
                  <span aria-live="polite" aria-atomic="true">{page + 1}/{items.length}</span>
                  <button
                    type="button"
                    aria-label="Next source"
                    disabled={page === items.length - 1}
                    onClick={() => setPage(page + 1)}
                  >
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
