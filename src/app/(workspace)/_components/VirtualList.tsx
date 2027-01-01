'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';

import { computeVirtualWindow, type VirtualWindowRange } from './virtual-window';
export { computeVirtualWindow, type VirtualWindowRange };

export interface VirtualListProps<T> {
  items: readonly T[];
  getKey: (item: T, index: number) => string | number;
  renderItem: (item: T, index: number) => ReactNode;
  estimateSize?: number;
  overscan?: number;
  threshold?: number;
  scrollContainerRef?: RefObject<HTMLElement | null>;
  maxHeight?: number | string;
  as?: 'div' | 'ul';
  className?: string;
  id?: string;
  role?: string;
  ariaLabel?: string;
  itemClassName?: string;
}

function findScrollableParent(node: HTMLElement | null): HTMLElement | null {
  let current = node?.parentElement ?? null;
  while (current && current !== document.body) {
    if (
      current.classList.contains('page-scroll') ||
      current.id === 'conversationScroll' ||
      current.classList.contains('artifacts-list')
    ) {
      return current;
    }
    const style = window.getComputedStyle(current);
    const overflowY = style.overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && current.clientHeight > 0) {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

export default function VirtualList<T>({
  items,
  getKey,
  renderItem,
  estimateSize = 68,
  overscan = 6,
  threshold = 24,
  scrollContainerRef,
  maxHeight,
  as = 'div',
  className,
  id,
  role,
  ariaLabel,
  itemClassName,
}: VirtualListProps<T>) {
  const hostRef = useRef<HTMLDivElement & HTMLUListElement>(null);
  const measuredRef = useRef<Map<number, number>>(new Map());
  const [measureTick, setMeasureTick] = useState(0);
  const [viewport, setViewport] = useState({ offset: 0, height: 760 });
  const virtualized = items.length > threshold;

  useEffect(() => {
    if (measuredRef.current.size > items.length * 2) {
      measuredRef.current.clear();
    }
  }, [items.length]);

  useLayoutEffect(() => {
    if (!virtualized) return;
    const host = hostRef.current;
    if (!host) return;

    const selfScrolling = maxHeight !== undefined;
    const scroller = selfScrolling
      ? host
      : scrollContainerRef?.current ?? findScrollableParent(host);

    let raf = 0;
    const update = () => {
      raf = 0;
      if (!host.isConnected) return;
      if (selfScrolling) {
        setViewport((prev) =>
          prev.offset === host.scrollTop && prev.height === host.clientHeight
            ? prev
            : { offset: host.scrollTop, height: host.clientHeight || 640 },
        );
        return;
      }
      if (scroller) {
        const hostRect = host.getBoundingClientRect();
        const scrollerRect = scroller.getBoundingClientRect();
        const relativeOffset = Math.max(0, scrollerRect.top - hostRect.top);
        const height = scroller.clientHeight || window.innerHeight || 760;
        setViewport((prev) =>
          Math.abs(prev.offset - relativeOffset) < 4 && Math.abs(prev.height - height) < 4
            ? prev
            : { offset: relativeOffset, height },
        );
      } else {
        const hostRect = host.getBoundingClientRect();
        const relativeOffset = Math.max(0, -hostRect.top);
        const height = window.innerHeight || 760;
        setViewport((prev) =>
          Math.abs(prev.offset - relativeOffset) < 4 && Math.abs(prev.height - height) < 4
            ? prev
            : { offset: relativeOffset, height },
        );
      }
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    update();
    const target: EventTarget = scroller ?? window;
    target.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });

    return () => {
      if (raf) cancelAnimationFrame(raf);
      target.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [virtualized, maxHeight, scrollContainerRef, items.length]);

  const measureItem = useCallback((index: number, element: HTMLElement | null) => {
    if (!element) return;
    const height = element.offsetHeight;
    if (height > 0) {
      const prev = measuredRef.current.get(index);
      if (prev === undefined || Math.abs(prev - height) > 2) {
        measuredRef.current.set(index, height);
        setMeasureTick((v) => v + 1);
      }
    }
  }, []);

  const range = useMemo(() => {
    void measureTick;
    if (!virtualized) {
      return {
        startIndex: 0,
        endIndex: items.length - 1,
        topSpacer: 0,
        bottomSpacer: 0,
        totalHeight: 0,
      };
    }
    return computeVirtualWindow({
      count: items.length,
      estimateSize,
      measuredSizes: measuredRef.current,
      scrollOffset: viewport.offset,
      viewportHeight: viewport.height,
      overscan,
    });
  }, [virtualized, items.length, estimateSize, viewport.offset, viewport.height, overscan, measureTick]);

  const containerStyle: CSSProperties | undefined =
    maxHeight !== undefined
      ? { maxHeight, overflowY: 'auto', overscrollBehavior: 'contain' }
      : undefined;

  if (!virtualized) {
    if (as === 'ul') {
      return (
        <ul ref={hostRef} id={id} className={className} role={role} aria-label={ariaLabel} style={containerStyle}>
          {items.map((item, index) => (
            <li key={getKey(item, index)} className={itemClassName}>
              {renderItem(item, index)}
            </li>
          ))}
        </ul>
      );
    }
    return (
      <div ref={hostRef} id={id} className={className} role={role} aria-label={ariaLabel} style={containerStyle}>
        {items.map((item, index) => (
          <div key={getKey(item, index)} className={itemClassName}>
            {renderItem(item, index)}
          </div>
        ))}
      </div>
    );
  }

  const slice: ReactNode[] = [];
  for (let index = range.startIndex; index <= range.endIndex && index < items.length; index++) {
    const item = items[index];
    const key = getKey(item, index);
    if (as === 'ul') {
      slice.push(
        <li
          key={key}
          data-virtual-index={index}
          className={itemClassName}
          ref={(el) => measureItem(index, el)}
        >
          {renderItem(item, index)}
        </li>,
      );
    } else {
      slice.push(
        <div
          key={key}
          data-virtual-index={index}
          className={itemClassName}
          ref={(el) => measureItem(index, el)}
        >
          {renderItem(item, index)}
        </div>,
      );
    }
  }

  if (as === 'ul') {
    return (
      <ul
        ref={hostRef}
        id={id}
        className={className}
        role={role}
        aria-label={ariaLabel}
        data-virtual-list="true"
        data-virtual-total={items.length}
        style={containerStyle}
      >
        {range.topSpacer > 0 && (
          <li aria-hidden="true" style={{ height: range.topSpacer, listStyle: 'none', padding: 0, margin: 0, border: 0 }} />
        )}
        {slice}
        {range.bottomSpacer > 0 && (
          <li aria-hidden="true" style={{ height: range.bottomSpacer, listStyle: 'none', padding: 0, margin: 0, border: 0 }} />
        )}
      </ul>
    );
  }

  return (
    <div
      ref={hostRef}
      id={id}
      className={className}
      role={role}
      aria-label={ariaLabel}
      data-virtual-list="true"
      data-virtual-total={items.length}
      style={containerStyle}
    >
      {range.topSpacer > 0 && <div aria-hidden="true" style={{ height: range.topSpacer }} />}
      {slice}
      {range.bottomSpacer > 0 && <div aria-hidden="true" style={{ height: range.bottomSpacer }} />}
    </div>
  );
}
