"use client";

import { AnimatePresence, motion, type PanInfo, useReducedMotion } from "motion/react";
import {
  type CSSProperties,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { EASE_OUT } from "../../lib/ease";
import { useMessages } from "../../lib/i18n";
import { useSound } from "../../lib/sound";
import { errorSound } from "../../lib/sounds/error";
import { notifySound } from "../../lib/sounds/notify";
import { popSound } from "../../lib/sounds/pop";
import { successSound } from "../../lib/sounds/success";
import { cn } from "../../lib/utils";
import { renderContent, ToastBody, toastShape, toastSurface } from "./animated-toast-stack/toast-body";
import { toastStore } from "./animated-toast-stack/toast-store";
import type {
  AnimatedToast,
  ToastClassNames,
  ToastOffset,
  ToastPosition,
  ToastStatus,
  ToastSwipeDirection,
} from "./animated-toast-stack/types";
import { useToastTimers } from "./animated-toast-stack/use-toast-timers";

export { toast } from "./animated-toast-stack/toast-store";
export type {
  AnimatedToast,
  AnimatedToastAction,
  ToastClassNames,
  ToastContent,
  ToastInput,
  ToastOffset,
  ToastOptions,
  ToastPosition,
  ToastPromiseOptions,
  ToastStatus,
  ToastSwipeDirection,
  UseAnimatedToastStackOptions,
} from "./animated-toast-stack/types";
export { useAnimatedToastStack } from "./animated-toast-stack/use-animated-toast-stack";

/** English defaults. Override per instance with `labels`, or app-wide with `LocaleProvider`. */
export const animatedToastStackMessages = {
  dismiss: "Dismiss toast",
  region: "Notifications",
};

export type AnimatedToastStackMessages = typeof animatedToastStackMessages;

export interface AnimatedToastStackProps {
  /** Toasts to show, oldest first. Usually the `toasts` from `useAnimatedToastStack`. */
  toasts: AnimatedToast[];
  /** Called with the toast id when it closes: by hand, by swipe or when its time runs out. Closing works only when set. */
  onDismiss?: (id: string) => void;
  /** Time before a toast without its own `duration` closes, in ms; 0 keeps toasts open. Default: 4000 */
  duration?: number;
  /** Screen corner or edge the stack anchors to. Default: "bottom-center" */
  position?: ToastPosition;
  /** How the stack is positioned. Overrides `fixed` when set. */
  placement?: "static" | "fixed" | "absolute";
  /** Shorthand for `placement="fixed"`. Default: false */
  fixed?: boolean;
  /** Render into a portal. Defaults to true when the placement is fixed. */
  portal?: boolean;
  /** Element to portal into. Defaults to `document.body`. */
  portalRoot?: Element | null;
  /** Space from the viewport edges at 640px and wider. Default: 24 */
  offset?: ToastOffset;
  /** Space from the viewport edges below 640px. Default: 16 */
  mobileOffset?: ToastOffset;
  /** How many toasts the stack holds on screen; the open list shows them all. Default: 3 */
  maxVisible?: number;
  /** Show the toasts as an open list all the time instead of tucked behind each other. Default: false */
  expand?: boolean;
  /** Space between toasts in the open list, in px. Default: 8 */
  gap?: number;
  /** Show a close button on every toast. A toast's own `closeButton` wins. Default: false */
  closeButton?: boolean;
  /** Tint each toast in its status colour. A toast's own `richColors` wins. Default: false */
  richColors?: boolean;
  /** Directions a toast can be swiped away in. Default: left, right and toward the stack's edge */
  swipeDirections?: ToastSwipeDirection[];
  /** Keys that move focus to the stack and open it, as `KeyboardEvent` flags and codes. Empty turns it off. Default: ["altKey", "KeyT"] */
  hotkey?: string[];
  /** Classes merged onto the root element. */
  className?: string;
  /** Classes for each inner part, keyed by slot. */
  classNames?: ToastClassNames;
  /** Icons per status, used in place of the built-in ones. */
  icons?: Partial<Record<ToastStatus, ReactNode>>;
  /** Renders a toast's whole body in place of the built-in pill. */
  renderToast?: (toast: AnimatedToast) => ReactNode;
  /** Override any built-in string. */
  labels?: Partial<AnimatedToastStackMessages>;
  /**
   * Play a sound for each status: rising mallet notes for success, falling
   * wooden knocks for an error, a bell for info, warning and neutral, and a
   * soft pop when a loading toast appears. A loading toast that turns into
   * success or an error plays that result. One sound per update, error first.
   * Off by default; a `SoundProvider` can mute it app-wide. Default: false
   */
  sound?: boolean;
  /** Called when someone starts reading the stack (hover, focus or a tap). Countdowns hold until it closes. */
  onPause?: () => void;
  /** Called when they stop and the countdowns run again. */
  onResume?: () => void;
}

// Older toasts tuck behind the newest: each one 6px further back and 5% smaller.
const TUCK = 6;
const SHRINK = 0.05;
// Back layers drawn behind the newest toast while the stack is closed.
const BACK_LAYERS = 2;
// Toasts rise this far as they arrive and drop it again as they leave.
const RISE = 8;
// Closing waits a beat, so moving the pointer across the gap between two
// toasts never folds the list.
const COLLAPSE_DELAY = 120;
const ENTER = { duration: 0.22, ease: EASE_OUT } as const;
const EXIT = { duration: 0.16, ease: EASE_OUT } as const;
const FADE = { duration: 0.12, ease: EASE_OUT } as const;
// A swipe this far (px) or this fast (px/s) dismisses.
const SWIPE_DISTANCE = 48;
const SWIPE_SPEED = 500;

const ALIGN_CLASS: Record<ToastPosition, string> = {
  "top-left": "items-start",
  "top-center": "items-center",
  "top-right": "items-end",
  "bottom-left": "items-start",
  "bottom-center": "items-center",
  "bottom-right": "items-end",
};

// Edges read CSS variables, so `offset` and `mobileOffset` can differ by width.
const EDGE_CLASS = {
  top: "top-(--toast-m-top) sm:top-(--toast-top)",
  bottom: "bottom-(--toast-m-bottom) sm:bottom-(--toast-bottom)",
  left: "left-(--toast-m-left) sm:left-(--toast-left)",
  right: "right-(--toast-m-right) sm:right-(--toast-right)",
  center: "left-1/2 -translate-x-1/2",
};

const px = (value: number | string) => (typeof value === "number" ? `${value}px` : value);

function offsetVars(offset: ToastOffset, mobile: ToastOffset): CSSProperties {
  const sides = ["top", "right", "bottom", "left"] as const;
  const vars: Record<string, string> = {};
  const read = (value: ToastOffset, side: (typeof sides)[number], fallback: number) =>
    typeof value === "object" ? px(value[side] ?? fallback) : px(value);
  for (const side of sides) {
    vars[`--toast-${side}`] = read(offset, side, 24);
    vars[`--toast-m-${side}`] = read(mobile, side, 16);
  }
  return vars as CSSProperties;
}

/** Which status wins when one update brings several: an error is never drowned out. */
const SOUND_RANK: Record<ToastStatus, number> = {
  loading: 0,
  neutral: 1,
  info: 1,
  warning: 1,
  success: 2,
  error: 3,
};

const HOTKEY_NAMES: Record<string, string> = { altKey: "Alt", ctrlKey: "Control", metaKey: "Meta", shiftKey: "Shift" };
const keyshortcut = (hotkey: string[]) =>
  hotkey.map((key) => HOTKEY_NAMES[key] ?? key.replace(/^Key|^Digit/, "")).join("+");

export function AnimatedToastStack({
  toasts,
  onDismiss,
  duration = 4000,
  position = "bottom-center",
  placement,
  fixed = false,
  portal,
  portalRoot,
  offset = 24,
  mobileOffset = 16,
  maxVisible = 3,
  expand = false,
  gap = 8,
  closeButton = false,
  richColors = false,
  swipeDirections,
  hotkey = ["altKey", "KeyT"],
  className,
  classNames,
  icons,
  renderToast,
  labels,
  sound = false,
  onPause,
  onResume,
}: AnimatedToastStackProps) {
  const t = useMessages("animatedToastStack", animatedToastStackMessages, labels);
  const [portalTarget, setPortalTarget] = useState<Element | null>(null);
  const [reading, setReading] = useState(false);
  const playSuccess = useSound(successSound, { enabled: sound });
  const playError = useSound(errorSound, { enabled: sound });
  const playNotify = useSound(notifySound, { enabled: sound });
  const playLoading = useSound(popSound, { enabled: sound, volume: 0.6 });
  // Toasts present on the first render are already on screen, so only toasts
  // that arrive later, or change status later, make a sound: the most
  // important one per update, so a batch never plays a chord of sounds.
  const seen = useRef<Map<string, ToastStatus> | null>(null);
  useEffect(() => {
    const previous = seen.current;
    seen.current = new Map(toasts.map((toast) => [toast.id, toast.status ?? "neutral"]));
    if (!previous) return;
    let loudest = -1;
    for (const toast of toasts) {
      const status = toast.status ?? "neutral";
      const before = previous.get(toast.id);
      if (before === status) continue;
      // A status change only sounds once it settles on a result.
      if (before !== undefined && status === "loading") continue;
      loudest = Math.max(loudest, SOUND_RANK[status]);
    }
    if (loudest === SOUND_RANK.error) playError();
    else if (loudest === SOUND_RANK.success) playSuccess();
    else if (loudest === SOUND_RANK.info) playNotify();
    else if (loudest === SOUND_RANK.loading) playLoading();
  }, [toasts, playSuccess, playError, playNotify, playLoading]);

  // Countdowns hold while someone reads the stack and while the tab is hidden.
  useToastTimers(toasts, {
    duration,
    paused: reading,
    onExpire: (toast) => {
      toast.onAutoClose?.(toast);
      onDismiss?.(toast.id);
    },
  });

  const latest = useRef({ onPause, onResume });
  useLayoutEffect(() => {
    latest.current = { onPause, onResume };
  });
  const started = useRef(false);
  useEffect(() => {
    if (!started.current && !reading) return;
    started.current = true;
    if (reading) latest.current.onPause?.();
    else latest.current.onResume?.();
  }, [reading]);

  const close = useCallback(
    (toast: AnimatedToast) => {
      toast.onDismiss?.(toast);
      onDismiss?.(toast.id);
    },
    [onDismiss],
  );

  const visible = toasts.slice(-Math.max(1, maxVisible));
  const resolvedPlacement = placement ?? (fixed ? "fixed" : "static");
  const shouldPortal = portal ?? resolvedPlacement === "fixed";
  const [y, x] = position.split("-") as ["top" | "bottom", "left" | "center" | "right"];

  useEffect(() => {
    setPortalTarget(shouldPortal ? (portalRoot ?? document.body) : null);
  }, [portalRoot, shouldPortal]);

  const layer = (
    <div
      style={resolvedPlacement === "static" ? undefined : offsetVars(offset, mobileOffset)}
      className={cn(
        // A constant width, the widest a toast gets: the stack never resizes
        // or re-centres under a toast, so one that is leaving, measured from
        // the stack's edge, stays exactly where it was drawn.
        "pointer-events-none flex w-[min(22.5rem,calc(100vw-2rem))] flex-col",
        ALIGN_CLASS[position],
        // Above dialogs and menus (z-[100]), so a toast fired from one shows;
        // below tooltips and popovers (z-[9999]).
        resolvedPlacement === "fixed" && "fixed z-[200]",
        resolvedPlacement === "absolute" && "absolute z-20",
        resolvedPlacement !== "static" && cn(EDGE_CLASS[y], EDGE_CLASS[x]),
        classNames?.root,
        className,
      )}
    >
      {/* The stack shows one toast at a time, so a hidden live region reads
          out every new toast, and every change to one, politely. */}
      <div className="sr-only" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <p key={toast.id}>
            {renderContent(toast.title)}
            {toast.description ? ". " : null}
            {renderContent(toast.description)}
          </p>
        ))}
      </div>
      <Stack
        toasts={visible}
        position={position}
        expand={expand}
        gap={gap}
        hotkey={hotkey}
        swipeDirections={swipeDirections}
        onClose={onDismiss ? close : undefined}
        onReadingChange={setReading}
        closeButton={closeButton}
        richColors={richColors}
        classNames={classNames}
        icons={icons}
        renderToast={renderToast}
        labels={{ dismiss: t("dismiss"), region: t("region") }}
      />
    </div>
  );

  if (shouldPortal && !portalTarget) return null;
  if (shouldPortal && portalTarget) return createPortal(<div className="pagelm-ui" data-beui-portal>{layer}</div>, portalTarget);
  return layer;
}

export interface ToasterProps
  extends Omit<AnimatedToastStackProps, "toasts" | "onDismiss" | "placement" | "fixed"> {
  /** Name for this toaster; toasts with a matching `toasterId` show here. Default: none, for toasts without one */
  id?: string;
}

/**
 * Renders the toasts from `toast()`. Put one near the root of your app; a toast
 * with its own `position` gets its own stack at that edge.
 */
export function Toaster({ id, position = "bottom-center", ...props }: ToasterProps) {
  const all = useSyncExternalStore(toastStore.subscribe, toastStore.getSnapshot, toastStore.getServerSnapshot);
  const mine = all.filter((toast) => toast.toasterId === id);
  // Every edge that has shown a toast keeps its stack mounted, so the last
  // toast there still plays its exit.
  const [edges, setEdges] = useState<ToastPosition[]>([position]);
  const wanted = [position, ...mine.map((toast) => toast.position ?? position)];
  const missing = wanted.filter((edge, index) => !edges.includes(edge) && wanted.indexOf(edge) === index);
  if (missing.length > 0) setEdges([...edges, ...missing]);
  const dismiss = useCallback((toastId: string) => toastStore.dismiss(toastId), []);

  return (
    <>
      {edges.map((edge) => (
        <AnimatedToastStack
          key={edge}
          {...props}
          // Only the main stack answers the hotkey.
          hotkey={edge === position ? props.hotkey : []}
          position={edge}
          placement="fixed"
          toasts={mine.filter((toast) => (toast.position ?? position) === edge)}
          onDismiss={dismiss}
        />
      ))}
    </>
  );
}

type ExitContext = { ids: Set<string> };

function Stack({
  toasts,
  position,
  expand,
  gap,
  hotkey,
  swipeDirections,
  onClose,
  onReadingChange,
  closeButton,
  richColors,
  classNames,
  icons,
  renderToast,
  labels,
}: {
  toasts: AnimatedToast[];
  position: ToastPosition;
  expand: boolean;
  gap: number;
  hotkey: string[];
  swipeDirections?: ToastSwipeDirection[];
  onClose?: (toast: AnimatedToast) => void;
  onReadingChange: (reading: boolean) => void;
  closeButton: boolean;
  richColors: boolean;
  classNames?: ToastClassNames;
  icons?: Partial<Record<ToastStatus, ReactNode>>;
  renderToast?: (toast: AnimatedToast) => ReactNode;
  labels: { dismiss: string; region: string };
}) {
  const reduce = useReducedMotion() ?? false;
  const sectionRef = useRef<HTMLElement>(null);
  const fromBottom = position.startsWith("bottom");
  // +1 when the stack grows up from the bottom edge, -1 when it hangs from the top.
  const edge = fromBottom ? 1 : -1;
  const newest = toasts[toasts.length - 1];
  const directions: ToastSwipeDirection[] = swipeDirections ?? ["left", "right", fromBottom ? "bottom" : "top"];

  // Someone is reading while the stack is hovered or focused, or after a tap
  // on a touch screen: it fans out into a list and every countdown holds.
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tapped, setTapped] = useState(false);
  const reading = (hovered || focused || tapped) && toasts.length > 0;
  const open = (expand || reading) && toasts.length > 0;
  const collapseTimer = useRef<number | null>(null);

  useEffect(() => {
    onReadingChange(reading);
  }, [reading, onReadingChange]);
  useEffect(
    () => () => {
      if (collapseTimer.current) window.clearTimeout(collapseTimer.current);
    },
    [],
  );

  // With nothing left to read, the stack closes, so the next toast arrives
  // into a closed stack and its countdown runs.
  useEffect(() => {
    if (toasts.length > 0) return;
    setHovered(false);
    setTapped(false);
  }, [toasts.length]);

  // A tap anywhere else closes what a tap opened.
  useEffect(() => {
    if (!tapped) return;
    const onDown = (event: PointerEvent) => {
      if (!sectionRef.current?.contains(event.target as Node)) setTapped(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [tapped]);

  // The hotkey moves focus to the stack, which opens it.
  const hotkeyId = hotkey.join("+");
  useEffect(() => {
    const keys = hotkeyId ? hotkeyId.split("+") : [];
    if (keys.length === 0) return;
    const onKey = (event: KeyboardEvent) => {
      const pressed = keys.every(
        (key) => (key in event && Boolean(event[key as keyof KeyboardEvent])) || event.code === key,
      );
      if (pressed && sectionRef.current?.tabIndex === 0) sectionRef.current.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [hotkeyId]);

  // Ids on screen in the last commit: a newest toast that was already among
  // them comes forward from the back, a new one rises in from the edge.
  const known = useRef<Set<string>>(new Set());
  useEffect(() => {
    known.current = new Set(toasts.map((toast) => toast.id));
  }, [toasts]);

  const ids = new Set(toasts.map((toast) => toast.id));
  // Newest first in the DOM; flex direction puts it at the anchored edge.
  const shown = open ? [...toasts].reverse() : newest ? [newest] : [];
  // Your own content has a shape the back layers can't match, so it stands alone.
  const custom = Boolean(renderToast) || newest?.jsx !== undefined;
  const backLayers = open || custom ? 0 : Math.min(toasts.length - 1, BACK_LAYERS);
  const hasToasts = toasts.length > 0;

  return (
    <motion.section
      ref={sectionRef}
      aria-label={hasToasts ? labels.region : undefined}
      aria-keyshortcuts={hasToasts && hotkey.length > 0 ? keyshortcut(hotkey) : undefined}
      // Reachable from the keyboard even when no toast has a button.
      tabIndex={hasToasts ? 0 : -1}
      onTap={(event) => {
        const pointer = (event as PointerEvent).pointerType;
        if (pointer !== "touch" && pointer !== "pen") return;
        // A tap on a toast's own button (close, action) is that button's.
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest("button")) return;
        setTapped((current) => !current);
      }}
      // Over and out, not enter and leave: the section is click-through, so
      // these bubble up from the toasts. Moving between parts of a toast fires
      // out then over, and the over cancels the pending collapse.
      onPointerOver={(event) => {
        if (event.pointerType === "touch") return;
        if (collapseTimer.current) window.clearTimeout(collapseTimer.current);
        setHovered(true);
      }}
      onPointerOut={(event) => {
        if (event.pointerType === "touch") return;
        if (collapseTimer.current) window.clearTimeout(collapseTimer.current);
        collapseTimer.current = window.setTimeout(() => setHovered(false), COLLAPSE_DELAY);
      }}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        setHovered(false);
        setTapped(false);
        (document.activeElement as HTMLElement | null)?.blur();
      }}
      className={cn(
        // Full width but click-through: only the toasts themselves take the
        // pointer, and hovering one still opens the stack.
        "pointer-events-none relative flex w-full flex-col rounded-[22px] outline-none",
        "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-foreground/20",
        ALIGN_CLASS[position],
      )}
    >
      <ol
        style={{ gap }}
        className={cn("relative flex w-full", fromBottom ? "flex-col-reverse" : "flex-col", ALIGN_CLASS[position])}
      >
        <AnimatePresence initial={false} mode="popLayout" custom={{ ids } satisfies ExitContext}>
          {shown.map((toast, depth) => (
            <Row
              key={toast.id}
              toast={toast}
              depth={depth}
              fresh={!known.current.has(toast.id)}
              backLayers={depth === 0 ? backLayers : 0}
              edge={edge}
              directions={directions}
              onClose={onClose}
              closeButton={closeButton}
              richColors={richColors}
              classNames={classNames}
              icons={icons}
              renderToast={renderToast}
              dismissLabel={labels.dismiss}
              reduce={reduce}
            />
          ))}
        </AnimatePresence>
      </ol>
    </motion.section>
  );
}

/** One toast, with the stack's back layers behind it when it is in front. */
function Row({
  ref,
  toast,
  depth,
  fresh,
  backLayers,
  edge,
  directions,
  onClose,
  closeButton,
  richColors,
  classNames,
  icons,
  renderToast,
  dismissLabel,
  reduce,
}: {
  // popLayout pins a leaving row through this ref while the others close up.
  ref?: Ref<HTMLLIElement>;
  toast: AnimatedToast;
  // 0 is the newest toast, at the anchored edge.
  depth: number;
  // Just arrived, rather than already in the stack.
  fresh: boolean;
  backLayers: number;
  edge: 1 | -1;
  directions: ToastSwipeDirection[];
  onClose?: (toast: AnimatedToast) => void;
  closeButton: boolean;
  richColors: boolean;
  classNames?: ToastClassNames;
  icons?: Partial<Record<ToastStatus, ReactNode>>;
  renderToast?: (toast: AnimatedToast) => ReactNode;
  dismissLabel: string;
  reduce: boolean;
}) {
  const [flung, setFlung] = useState<{ x: number; y: number } | null>(null);
  const canSwipe = toast.dismissible !== false && Boolean(onClose);
  const horizontal = directions.includes("left") || directions.includes("right");
  const vertical = directions.includes("top") || directions.includes("bottom");
  const drag = !canSwipe ? false : horizontal && vertical ? true : horizontal ? "x" : vertical ? "y" : false;
  const tucked = { opacity: 0, y: -TUCK * edge, scale: 1 - SHRINK };

  const initial = reduce
    ? { opacity: 0 }
    : fresh && depth === 0
      ? { opacity: 0, y: RISE * edge }
      : depth === 0
        ? tucked
        : // Fanning out: each toast slides out from behind the one in front.
          { opacity: 0, y: RISE * 1.5 * edge, scale: 1 - SHRINK };

  const variants = {
    exit: ({ ids }: ExitContext) => {
      if (reduce) return { opacity: 0, transition: FADE };
      if (flung) return { opacity: 0, ...flung, transition: EXIT };
      // Still in the stack: the front toast steps back for a newer one, and a
      // row of the open list folds back behind the front.
      if (ids.has(toast.id)) {
        return depth === 0
          ? { ...tucked, transition: EXIT }
          : { opacity: 0, y: RISE * 1.5 * edge, scale: 1 - SHRINK, transition: EXIT };
      }
      // Dismissed or timed out: it drops back the way it came in.
      return { opacity: 0, y: RISE * edge, transition: EXIT };
    },
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const { x, y } = info.offset;
    const along = Math.abs(x) >= Math.abs(y);
    const direction: ToastSwipeDirection = along ? (x < 0 ? "left" : "right") : y < 0 ? "top" : "bottom";
    const distance = along ? Math.abs(x) : Math.abs(y);
    const speed = Math.abs(along ? info.velocity.x : info.velocity.y);
    if (!directions.includes(direction) || (distance < SWIPE_DISTANCE && speed < SWIPE_SPEED)) return;
    const sign = direction === "left" || direction === "top" ? -1 : 1;
    setFlung(along ? { x: sign * 120, y: 0 } : { x: 0, y: sign * 48 });
    onClose?.(toast);
  };

  return (
    <motion.li
      ref={ref}
      layout={reduce ? false : "position"}
      initial={initial}
      animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
      exit="exit"
      variants={variants}
      transition={reduce ? FADE : ENTER}
      drag={drag}
      dragDirectionLock={drag === true}
      dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
      // Pulls freely toward a direction that dismisses, barely against one that doesn't.
      dragElastic={{
        left: directions.includes("left") ? 0.4 : 0.04,
        right: directions.includes("right") ? 0.4 : 0.04,
        top: directions.includes("top") ? 0.4 : 0.04,
        bottom: directions.includes("bottom") ? 0.4 : 0.04,
      }}
      onDragEnd={onDragEnd}
      style={{ transformOrigin: edge === 1 ? "bottom center" : "top center" }}
      className={cn(
        "pointer-events-auto relative max-w-full",
        // A vertical swipe needs the touch for itself; a sideways one leaves scrolling to the page.
        drag === true || drag === "y" ? "touch-none" : "touch-pan-y",
        classNames?.item,
      )}
    >
      <AnimatePresence initial={false}>
        {/* Farthest first, so each layer paints behind the one nearer the front. */}
        {Array.from({ length: backLayers }, (_, index) => {
          const level = backLayers - index;
          return (
            <motion.div
              key={level}
              aria-hidden="true"
              initial={{ opacity: 0, y: 0, scale: 1 }}
              animate={{ opacity: level === 1 ? 1 : 0.6, y: -TUCK * level * edge, scale: 1 - SHRINK * level }}
              exit={{ opacity: 0, y: 0, scale: 1, transition: EXIT }}
              transition={reduce ? { duration: 0 } : ENTER}
              // Scaled from the edge that peeks out, so each layer shows exactly TUCK px.
              style={{ transformOrigin: edge === 1 ? "top center" : "bottom center" }}
              className={cn(
                "absolute inset-0",
                toastSurface(toast, toast.richColors ?? richColors),
                toastShape(toast),
              )}
            />
          );
        })}
      </AnimatePresence>
      <div className="relative">
        <ToastBody
          toast={toast}
          onClose={onClose}
          closeButton={closeButton}
          richColors={richColors}
          dismissLabel={dismissLabel}
          classNames={classNames}
          icons={icons}
          renderToast={renderToast}
          reduce={reduce}
        />
      </div>
    </motion.li>
  );
}
