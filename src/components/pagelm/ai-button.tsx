// AiButton — original clean-room PageLM component.
// Built from observing the public interactive demo at
// https://ui.wensity.com/components/ai-button (Wensity Pro is gated at HTTP 402
// and non-redistributable; no upstream source was copied).
// Observable behaviour matched:
// - Props: `variant` ('solid' | 'gradient' | 'ember' | 'mesh' | 'soft'), `loadingLabel`
//   (string | string[]), `onClick(event, { signal })` async abortable lifecycle, `iconOnly`,
//   `shortcut`, `doneLabel`, `errorLabel`.
// - Single leading icon slot: idle 4-point sparkle -> running turning sparkle (swaps to a
//   rounded stop square on pointer hover while running to signal cancel) -> animated check
//   stroke on success -> retry arrow on error.
// - Smooth spring width continuity via measured inner content + AnimatePresence blur-slide
//   label transitions between idle, stepped loading labels, done, and error.
// - Screen-reader live region announcements and reduced-motion stillness.
'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import './ai-button.css';

export type AiButtonVariant = 'solid' | 'gradient' | 'ember' | 'mesh' | 'soft';
export type AiButtonPhase = 'idle' | 'running' | 'done' | 'error';

export type AiButtonProps = {
  children?: ReactNode;
  variant?: AiButtonVariant;
  onClick: (
    event: ReactMouseEvent<HTMLButtonElement>,
    context: { signal: AbortSignal },
  ) => Promise<unknown> | unknown;
  loadingLabel?: string | string[];
  doneLabel?: string;
  errorLabel?: string;
  iconOnly?: boolean;
  shortcut?: string;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  onError?: (error: unknown) => void;
  onCancel?: () => void;
  onSettled?: (phase: 'done' | 'error' | 'cancelled') => void;
};

function SparkleIcon({ turning }: { turning: boolean }) {
  return (
    <svg
      className={`pagelm-aib__sparkle${turning ? ' is-turning' : ''}`}
      width="15"
      height="15"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        d="M12 2.4c.55 4.1 2.65 6.45 6.8 7.55.55.14.55.96 0 1.1-4.15 1.1-6.25 3.45-6.8 7.55-.08.58-.92.58-1 0-.55-4.1-2.65-6.45-6.8-7.55-.55-.14-.55-.96 0-1.1 4.15-1.1 6.25-3.45 6.8-7.55.08-.58.92-.58 1 0Z"
        fill="currentColor"
      />
      <path
        d="M19.2 15.2c.22 1.55 1 2.45 2.55 2.85-1.55.4-2.33 1.3-2.55 2.85-.22-1.55-1-2.45-2.55-2.85 1.55-.4 2.33-1.3 2.55-2.85Z"
        fill="currentColor"
        opacity="0.76"
      />
    </svg>
  );
}

export function AiButton({
  children,
  variant = 'solid',
  onClick,
  loadingLabel = ['Thinking'],
  doneLabel = 'Done',
  errorLabel = 'Try again',
  iconOnly = false,
  shortcut,
  disabled = false,
  className = '',
  ariaLabel,
  onError,
  onCancel,
  onSettled,
}: AiButtonProps) {
  const [phase, setPhase] = useState<AiButtonPhase>('idle');
  const [stepIndex, setStepIndex] = useState(0);
  const [hovering, setHovering] = useState(false);
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);
  const reduced = useReducedMotion();

  const controllerRef = useRef<AbortController | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const innerRef = useRef<HTMLSpanElement>(null);

  const steps = (Array.isArray(loadingLabel) ? loadingLabel : [loadingLabel]).filter(Boolean);
  const isRunning = phase === 'running';
  const activeLoadingText = steps[stepIndex % Math.max(1, steps.length)] ?? 'Working';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isRunning || steps.length < 2) return;
    const id = setInterval(() => setStepIndex(i => i + 1), 1350);
    return () => clearInterval(id);
  }, [isRunning, steps.length]);

  useLayoutEffect(() => {
    if (iconOnly) {
      setMeasuredWidth(null);
      return;
    }
    const el = innerRef.current;
    if (!el) return;
    const update = () => {
      const next = Math.ceil(el.getBoundingClientRect().width);
      if (next > 0) setMeasuredWidth(prev => (prev === next ? prev : next));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [iconOnly, phase, stepIndex, children, doneLabel, errorLabel, shortcut]);

  const execute = useCallback(
    async (event: ReactMouseEvent<HTMLButtonElement>) => {
      if (controllerRef.current) return;
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
      const ctrl = new AbortController();
      controllerRef.current = ctrl;
      setPhase('running');
      setStepIndex(0);

      try {
        await onClick(event, { signal: ctrl.signal });
        if (ctrl.signal.aborted || !mountedRef.current) {
          if (mountedRef.current) setPhase('idle');
          onSettled?.('cancelled');
          return;
        }
        setPhase('done');
        onSettled?.('done');
        resetTimerRef.current = setTimeout(() => {
          if (mountedRef.current) setPhase('idle');
        }, 1500);
      } catch (err) {
        if (ctrl.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          if (mountedRef.current) setPhase('idle');
          onSettled?.('cancelled');
          return;
        }
        if (mountedRef.current) setPhase('error');
        onError?.(err);
        onSettled?.('error');
      } finally {
        if (controllerRef.current === ctrl) {
          controllerRef.current = null;
        }
      }
    },
    [onClick, onError, onSettled],
  );

  const cancelRun = useCallback(() => {
    if (!controllerRef.current) return;
    controllerRef.current.abort();
    controllerRef.current = null;
    if (mountedRef.current) setPhase('idle');
    onCancel?.();
  }, [onCancel]);

  useEffect(() => {
    if (!shortcut) return;
    const key = shortcut.toLowerCase();
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      if (event.key.toLowerCase() !== key) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return;
      }
      event.preventDefault();
      if (disabled && !isRunning) return;
      if (isRunning) cancelRun();
      else void execute({ preventDefault() {} } as ReactMouseEvent<HTMLButtonElement>);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcut, disabled, isRunning, cancelRun, execute]);

  const handleClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (isRunning) {
      cancelRun();
      return;
    }
    if (disabled) return;
    void execute(event);
  };

  const showStop = isRunning && hovering;
  const labelKey =
    phase === 'running'
      ? `run-${stepIndex % Math.max(1, steps.length)}`
      : phase;
  const visibleLabel =
    phase === 'running'
      ? activeLoadingText
      : phase === 'done'
        ? doneLabel
        : phase === 'error'
          ? errorLabel
          : children;

  const liveStatus =
    phase === 'running'
      ? `${activeLoadingText}. Press again to cancel.`
      : phase === 'done'
        ? doneLabel
        : phase === 'error'
          ? errorLabel
          : '';

  return (
    <span className={`pagelm-aib-wrap ${className}`.trim()}>
      <motion.button
        type="button"
        className={`pagelm-aib pagelm-aib--${variant}`}
        data-phase={phase}
        data-icon-only={iconOnly || undefined}
        onClick={handleClick}
        onPointerEnter={() => setHovering(true)}
        onPointerLeave={() => setHovering(false)}
        disabled={disabled && !isRunning}
        aria-label={
          ariaLabel ??
          (isRunning
            ? `${activeLoadingText} — click to stop`
            : iconOnly
              ? typeof children === 'string'
                ? children
                : 'AI action'
              : undefined)
        }
        aria-busy={isRunning || undefined}
        animate={
          !iconOnly && measuredWidth !== null && !reduced
            ? { width: measuredWidth }
            : undefined
        }
        transition={{ type: 'spring', stiffness: 420, damping: 34, mass: 0.7 }}
      >
        <span ref={innerRef} className="pagelm-aib__inner">
          <span className="pagelm-aib__icon" aria-hidden="true">
            <AnimatePresence mode="wait" initial={false}>
              {phase === 'done' ? (
                <motion.svg
                  key="done"
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.7 }}
                  transition={{ duration: reduced ? 0.01 : 0.18 }}
                >
                  <motion.path
                    d="m5 12.5 4.6 4.6L19 7.6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={reduced ? { pathLength: 1 } : { pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: reduced ? 0.01 : 0.28, ease: 'easeOut' }}
                  />
                </motion.svg>
              ) : phase === 'error' ? (
                <motion.svg
                  key="error"
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  initial={reduced ? { opacity: 1 } : { opacity: 0, rotate: -45 }}
                  animate={{ opacity: 1, rotate: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduced ? 0.01 : 0.18 }}
                >
                  <path
                    d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </motion.svg>
              ) : showStop ? (
                <motion.span
                  key="stop"
                  className="pagelm-aib__stop"
                  initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ duration: reduced ? 0.01 : 0.14 }}
                />
              ) : (
                <motion.span
                  key={isRunning ? 'spin' : 'idle'}
                  className="pagelm-aib__sparkle-box"
                  initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.75 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.75 }}
                  transition={{ duration: reduced ? 0.01 : 0.14 }}
                >
                  <SparkleIcon turning={isRunning && !reduced} />
                </motion.span>
              )}
            </AnimatePresence>
          </span>

          {!iconOnly && (
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={labelKey}
                className={`pagelm-aib__label${isRunning ? ' pagelm-aib__label--shimmer' : ''}`}
                initial={
                  reduced
                    ? { opacity: 0 }
                    : { opacity: 0, y: 5, filter: 'blur(3px)' }
                }
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={
                  reduced
                    ? { opacity: 0 }
                    : { opacity: 0, y: -5, filter: 'blur(3px)' }
                }
                transition={{ duration: reduced ? 0.08 : 0.18, ease: [0.22, 1, 0.36, 1] }}
              >
                {visibleLabel}
              </motion.span>
            </AnimatePresence>
          )}

          {iconOnly && phase === 'idle' && <span className="lm-sr">{children}</span>}

          {shortcut && !iconOnly && phase === 'idle' && (
            <kbd className="pagelm-aib__kbd" aria-hidden="true">
              {shortcut}
            </kbd>
          )}
        </span>
      </motion.button>
      <span className="lm-sr" role="status" aria-live="polite">
        {liveStatus}
      </span>
    </span>
  );
}

export default AiButton;
