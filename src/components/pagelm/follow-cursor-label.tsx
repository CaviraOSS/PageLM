// FollowCursorLabel — original clean-room PageLM component.
// Built from observing the public interactive demo at
// https://ui.wensity.com/components/follow-cursor-label (Wensity Pro is gated at HTTP 402
// and non-redistributable; no upstream source was copied).
// Observable behaviour matched: speech-bubble pill (rounded with crisp bottom-left tail
// pointing toward cursor), elastic pop-in from bottom-left, spring-trailed pointer follow,
// smooth label morph across adjacent targets, viewport edge clamping/flip, fine-pointer only
// (touch hidden), decorative aria-hidden so target controls keep their accessible names,
// and reduced-motion crossfade fallback.
'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'motion/react';
import './follow-cursor-label.css';

type LabelState = {
  id: string;
  label: string;
  className?: string;
} | null;

type FollowCursorContextValue = {
  enter: (id: string, label: string, className: string | undefined, x: number, y: number) => void;
  move: (x: number, y: number) => void;
  leave: (id: string) => void;
  isFinePointer: boolean;
};

const FollowCursorContext = createContext<FollowCursorContextValue | null>(null);

const VIEWPORT_MARGIN = 10;

export type FollowCursorLabelProps = {
  children: ReactNode;
  className?: string;
  /** Horizontal offset from cursor tip in pixels. */
  offsetX?: number;
  /** Vertical offset above cursor tip in pixels. */
  offsetY?: number;
  /** Disable floating cursor label explicitly. */
  disabled?: boolean;
};

export function FollowCursorLabel({
  children,
  className = '',
  offsetX = 12,
  offsetY = 8,
  disabled = false,
}: FollowCursorLabelProps) {
  const [active, setActive] = useState<LabelState>(null);
  const [mounted, setMounted] = useState(false);
  const [isFinePointer, setIsFinePointer] = useState(false);
  const [flippedX, setFlippedX] = useState(false);
  const [flippedY, setFlippedY] = useState(false);
  const reduced = useReducedMotion();
  const labelRef = useRef<HTMLSpanElement>(null);
  const activeIdRef = useRef<string | null>(null);

  const rawX = useMotionValue(-9999);
  const rawY = useMotionValue(-9999);
  const springX = useSpring(rawX, { stiffness: 360, damping: 28, mass: 0.55 });
  const springY = useSpring(rawY, { stiffness: 360, damping: 28, mass: 0.55 });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setMounted(true);
    const media = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setIsFinePointer(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  const positionAt = useCallback(
    (clientX: number, clientY: number, snap = false) => {
      const node = labelRef.current;
      const w = node?.offsetWidth || 88;
      const h = node?.offsetHeight || 28;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      let flipX = false;
      let left = clientX + offsetX;
      if (left + w + VIEWPORT_MARGIN > vw) {
        left = Math.max(VIEWPORT_MARGIN, clientX - w - offsetX);
        flipX = true;
      } else {
        left = Math.max(VIEWPORT_MARGIN, left);
      }

      let flipY = false;
      let top = clientY - h - offsetY;
      if (top < VIEWPORT_MARGIN) {
        top = Math.min(vh - h - VIEWPORT_MARGIN, clientY + offsetY + 14);
        flipY = true;
      } else {
        top = Math.min(vh - h - VIEWPORT_MARGIN, top);
      }

      setFlippedX(prev => (prev === flipX ? prev : flipX));
      setFlippedY(prev => (prev === flipY ? prev : flipY));

      if (snap) {
        rawX.jump(left);
        rawY.jump(top);
        springX.jump(left);
        springY.jump(top);
      } else {
        rawX.set(left);
        rawY.set(top);
      }
    },
    [offsetX, offsetY, rawX, rawY, springX, springY],
  );

  const enter = useCallback(
    (id: string, label: string, labelClassName: string | undefined, x: number, y: number) => {
      const wasEmpty = activeIdRef.current === null;
      activeIdRef.current = id;
      setActive({ id, label, className: labelClassName });
      positionAt(x, y, wasEmpty);
    },
    [positionAt],
  );

  const move = useCallback(
    (x: number, y: number) => {
      if (activeIdRef.current === null) return;
      positionAt(x, y, false);
    },
    [positionAt],
  );

  const leave = useCallback((id: string) => {
    if (activeIdRef.current !== id) return;
    activeIdRef.current = null;
    setActive(null);
  }, []);

  useEffect(() => {
    const clear = () => {
      activeIdRef.current = null;
      setActive(null);
    };
    window.addEventListener('scroll', clear, { passive: true, capture: true });
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('scroll', clear, { capture: true });
      window.removeEventListener('blur', clear);
    };
  }, []);

  const contextValue = useMemo<FollowCursorContextValue>(
    () => ({ enter, move, leave, isFinePointer }),
    [enter, move, leave, isFinePointer],
  );

  const visible = Boolean(active && isFinePointer && !disabled);

  const pill = (
    <AnimatePresence>
      {visible && active && (
        <motion.span
          ref={labelRef}
          key="pagelm-fcl-pill"
          aria-hidden="true"
          data-fcl-label=""
          data-flip-x={flippedX || undefined}
          data-flip-y={flippedY || undefined}
          className={`pagelm-fcl-label ${active.className ?? ''}`.trim()}
          style={{
            x: reduced ? rawX : springX,
            y: reduced ? rawY : springY,
          }}
          initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.45, rotate: -6 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          exit={
            reduced
              ? { opacity: 0, transition: { duration: 0.1 } }
              : { opacity: 0, scale: 0.55, transition: { duration: 0.13, ease: [0.4, 0, 1, 1] } }
          }
          transition={
            reduced
              ? { duration: 0.12 }
              : { type: 'spring', stiffness: 520, damping: 24, mass: 0.55 }
          }
        >
          <span className="pagelm-fcl-text">{active.label}</span>
        </motion.span>
      )}
    </AnimatePresence>
  );

  return (
    <FollowCursorContext.Provider value={contextValue}>
      <div
        className={`pagelm-fcl-root ${className}`.trim()}
        onPointerLeave={() => {
          activeIdRef.current = null;
          setActive(null);
        }}
      >
        {children}
        {mounted ? createPortal(pill, document.body) : null}
      </div>
    </FollowCursorContext.Provider>
  );
}

export type FollowCursorLabelTargetProps = {
  label: string;
  labelClassName?: string;
  children: ReactNode;
  className?: string;
};

export function FollowCursorLabelTarget({
  label,
  labelClassName,
  children,
  className = '',
}: FollowCursorLabelTargetProps) {
  const ctx = useContext(FollowCursorContext);
  const id = useId();

  if (!ctx) {
    throw new Error('FollowCursorLabelTarget must be used inside FollowCursorLabel.');
  }

  return (
    <span
      className={`pagelm-fcl-target ${className}`.trim()}
      data-fcl-target={id}
      onPointerEnter={event => {
        if (event.pointerType === 'touch' || event.pointerType === 'pen') return;
        ctx.enter(id, label, labelClassName, event.clientX, event.clientY);
      }}
      onPointerMove={event => {
        if (event.pointerType === 'touch' || event.pointerType === 'pen') return;
        ctx.move(event.clientX, event.clientY);
      }}
      onPointerLeave={() => ctx.leave(id)}
      onFocus={() => ctx.leave(id)}
    >
      {children}
    </span>
  );
}

export default FollowCursorLabel;
