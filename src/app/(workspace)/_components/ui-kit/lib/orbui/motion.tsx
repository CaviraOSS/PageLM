// Copied from the OrbUI registry: https://orbui.dev/r/orbui-status-pill
// MIT License, Copyright (c) OrbUI (designeraashish/orbui) — see ../../LICENSE-orbui.
// PageLM change: imports resolve relative to ui-kit/; `framer-motion` maps to `motion/react`. No other edits.
"use client";

import { staggerRows } from "../stagger";
import { useReducedMotion, useTransform, useVelocity, type MotionValue, type Transition } from "motion/react";
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject } from "react";

/* ============================================================
   MOTION
   One fixed set of values for every component, taken from Emil
   Kowalski's skills (emil-design-eng, animate, choreograph,
   apple-design, animation-performance, review-animations).
   There are no presets: every component moves the same way.
   The rules for using it are in docs/design-system.md.
   ============================================================ */

type Bezier = readonly [number, number, number, number];
type SpringToken = { visualDuration: number; bounce: number };
/** The five kinds of ambient loop. Drawings with their own timing (orbs, faces, shaders) use `tempo` instead. */
export type LoopKind = "ping" | "shimmer" | "spin" | "breathe" | "blink";

/** How long a picture takes to move, shortest first. */
export type SceneLength = "part" | "object" | "stage" | "demo" | "tour";
/** How a thing with weight comes to rest. */
export type SceneSpring = "settle" | "nudge";
/** The gaps between the steps of something that plays by itself. */
export type SceneBeat = "wait" | "step" | "tick" | "type";
/** How long one example stays before the next. */
export type Dwell = "glance" | "read" | "watch";

export type MotionSpec = {
  ease: { out: Bezier; inOut: Bezier; drawer: Bezier; even: Bezier };
  duration: { fast: number; base: number; slow: number; slower: number };
  spring: { micro: SpringToken; base: SpringToken; layout: SpringToken; emphasis: SpringToken; elastic: SpringToken };
  distance: { sm: number; md: number; lg: number };
  blur: number;
  scaleFrom: number;
  overlay: { distance: number; blur: number; behind: number; in: number; out: number; rowStep: number };
  menu: { distance: number; blur: number; in: number; out: number };
  tab: { in: number; out: number; from: number; content: number };
  pressScale: number;
  pressRow: number;
  stagger: number;
  loop: number;
  loops: Record<LoopKind, { duration: number; ease: "linear" | EaseRole }>;
  moments: { cursorClick: number; highlightFade: { duration: number; delay: number } };
  scene: Record<SceneLength, { duration: number; ease: EaseRole }> &
    Record<SceneSpring, { duration: number; bounce: number }> &
    Record<SceneBeat, number> & { dwell: Record<Dwell, number>; follow: { stiffness: number; damping: number } };
  stretch: number;
  rubberBand: number;
  touch: { stiffness: number; damping: number; lag: number; spread: number; most: number; ready: number; limit: number; swing: number; lean: number };
  tempo: number;
};

export const motionSpec: MotionSpec = {
  ease: {
    /** Entering and exiting. Strong ease-orb-out: starts fast, feels responsive. Never ease-in on UI. */
    out: [0.23, 1, 0.32, 1],
    /** Moving or morphing something already on screen. */
    inOut: [0.77, 0, 0.175, 1],
    /** Drawers and sheets (iOS-like). */
    drawer: [0.32, 0.72, 0, 1],
    /** Long scenes only (`scene.demo`, `scene.tour`): soft at both ends and even in between, so it can be watched. */
    even: [0.45, 0, 0.25, 1],
  },
  /** Seconds. UI stays under 300ms; `slower` is only for modals, drawers and sheets. */
  duration: { fast: 0.15, base: 0.2, slow: 0.25, slower: 0.4 },
  /** Critically damped by default (bounce 0). Bounce only after a gesture that carried momentum. */
  spring: {
    /** Toggles, icons, presses */
    micro: { visualDuration: 0.2, bounce: 0 },
    /** Entrances and exits */
    base: { visualDuration: 0.3, bounce: 0 },
    /** Size and position changes */
    layout: { visualDuration: 0.35, bounce: 0 },
    /** Success states, rare moments */
    emphasis: { visualDuration: 0.4, bounce: 0.1 },
    /** Drag release, flicks: the only place bounce belongs */
    elastic: { visualDuration: 0.4, bounce: 0.2 },
  },
  /** Travel in px for enter and exit. */
  distance: { sm: 4, md: 8, lg: 12 },
  /** Blur in px while a crossfade is in flight. Subtle; never a resting state. */
  blur: 2,
  /** Never scale from 0. Modals and anything entering on its own. */
  scaleFrom: 0.95,
  /**
   * Modals and dialogs: fade in sharpening from a blur while rising `distance` px, and leave the same way,
   * quicker; their rows then load one by one, `rowStep` apart (src/lib/stagger.ts). Seconds.
   * The blur is only ever in motion, never at rest.
   */
  overlay: { distance: 20, blur: 8, behind: 8, in: 0.3, out: 0.2, rowStep: 0.04 },
  /**
   * Dropdowns, menus, popovers and tooltips: opened tens of times a day, so quicker and closer than a modal
   * (150–250ms budget). They grow from the corner touching their trigger; their rows arrive with them.
   */
  menu: { distance: 8, blur: 2, in: 0.2, out: 0.15 },
  /**
   * Switching tabs (`TabPill`, `useTabContent`): nothing travels. The highlight left behind fades out in place, the new
   * one fills in from `from` of its size, and what the tab shows fades in with it. Seconds.
   */
  tab: { in: 0.2, out: 0.15, from: 0.92, content: 0.2 },
  /** Pressed scale for anything pressable (CSS: `orb-press`, `--orb-motion-press-scale`). */
  pressScale: 0.97,
  /** Pressed scale for wide rows, so a whole row doesn't visibly shrink (CSS: `orb-press-row`). */
  pressRow: 0.99,
  /** Seconds between staggered items (30–80ms; total under ~300ms). */
  stagger: 0.05,
  /** Seconds per cycle of a small ambient loop, such as typing dots (same as `loops.breathe`). */
  loop: 1.2,
  /**
   * Ambient loops, so two of the same kind on one screen move together.
   * ping: a ring growing and fading off a live dot · shimmer: a sheen sweeping a bar or card ·
   * spin: a loading arc · breathe: an opacity pulse on something waiting · blink: a text caret.
   * Constant motion is linear; pulses ease.
   */
  loops: {
    ping: { duration: 1.4, ease: "out" },
    shimmer: { duration: 1.6, ease: "linear" },
    spin: { duration: 0.8, ease: "linear" },
    breathe: { duration: 1.2, ease: "inOut" },
    blink: { duration: 0.5, ease: "linear" },
  },
  /**
   * One-off moments that explain something, so they run longer than UI feedback. Seconds.
   * cursorClick: an agent's click ripple, long enough to read as "it clicked here" ·
   * highlightFade: a just-applied text highlight fading out, after a short hold.
   */
  moments: { cursorClick: 1.1, highlightFade: { duration: 0.9, delay: 0.5 } },
  /**
   * Scenes: pictures that explain a product, on landing sections. They are watched, not used, so they run longer than
   * UI. Anything that answers a orb-press still uses `duration` and `spring`. Seconds.
   */
  scene: {
    /** One piece of the picture: a line, a word, a row */
    part: { duration: 0.6, ease: "out" },
    /** The whole object once */
    object: { duration: 1, ease: "inOut" },
    /** Something large getting into place */
    stage: { duration: 1.8, ease: "inOut" },
    /** The section's one value played from start to end */
    demo: { duration: 3.4, ease: "even" },
    /** The same, when there is a long way to go: a day, a storm */
    tour: { duration: 6, ease: "even" },
    /** A heavy thing landing: a card, a ticket, a sheet of paper */
    settle: { duration: 1, bounce: 0.15 },
    /** A light thing leaning, turning over or being stamped */
    nudge: { duration: 0.7, bounce: 0.2 },
    /** The picture following the mouse */
    follow: { stiffness: 90, damping: 20 },
    /** Before a scene starts by itself */
    wait: 0.6,
    /** Between two steps you read */
    step: 1,
    /** Between two steps you only count */
    tick: 0.35,
    /** One typed letter */
    type: 0.03,
    /** One example, before the next takes over: a line, a short answer, a whole conversation */
    dwell: { glance: 3.5, read: 5.5, watch: 9 },
  },
  /** Squash & stretch is off: shapes stay rigid. */
  stretch: 0,
  /** How far a drag follows past its limits, 0–1 (friction, not a wall). */
  rubberBand: 0.15,
  /**
   * Phone lists and dials under a finger (src/components/orbui/phone-parts.tsx). Rows hang together like beads on a spring:
   * the further a row is from the finger the later it follows (`lag`, never more than `most` px behind), and pulling past the
   * top opens the gaps (`spread`, per row). `ready`: px pulled before letting go does something. `limit`: it never gets further.
   * `swing`: degrees something hanging leans per 1000 px a second, never more than `lean`.
   */
  touch: { stiffness: 260, damping: 22, lag: 0.09, spread: 0.07, most: 28, ready: 84, limit: 168, swing: 22, lean: 26 },
  /**
   * Speed of ambient animation (orbs, dot and line agent states, shaders):
   * 1 is real time. Below 1 keeps loops calm and readable.
   */
  tempo: 0.7,
};
export type MenuFrom = `${"top" | "bottom"} ${"left" | "right" | "center"}`;
export type SpringRole = keyof MotionSpec["spring"];
export type DurationRole = keyof MotionSpec["duration"];
export type EaseRole = keyof MotionSpec["ease"];

const ScaleContext = createContext(1);

/** Multiplies every duration below it. `scale={4}` plays at 0.25×, for checking motion in slow motion. */
export function MotionScaleProvider({ scale, children }: { scale: number; children: ReactNode }) {
  return <ScaleContext value={scale}>{children}</ScaleContext>;
}

/* ── The hook every component uses ───────────────────────── */

// Match the server markup during hydration. Motion supplies the client preference.
const subscribeHydration = () => () => {};
const serverMotion = () => false;

export function useMotion() {
  const scale = useContext(ScaleContext);
  const preference = useReducedMotion();
  const reduce = useSyncExternalStore(subscribeHydration, () => preference ?? false, serverMotion);

  return useMemo(() => {
    const p = motionSpec;
    const blur = (px = p.blur) => `blur(${px}px)`;

    const spring = (role: SpringRole = "base"): Transition => ({
      type: "spring",
      bounce: p.spring[role].bounce,
      visualDuration: p.spring[role].visualDuration * scale,
    });

    const tween = (d: DurationRole | number = "base", e: EaseRole = "out"): Transition => ({
      duration: (typeof d === "number" ? d : p.duration[d]) * scale,
      ease: p.ease[e],
    });

    /** How a scene moves. With reduced motion it is already there. Pass another ease when the default doesn't fit. */
    const scene = (role: SceneLength | SceneSpring, e?: EaseRole | "linear"): Transition => {
      if (reduce) return { duration: 0 };
      const s = p.scene[role];
      if ("bounce" in s) return { type: "spring", duration: s.duration * scale, bounce: s.bounce };
      const ease = e ?? s.ease;
      return { duration: s.duration * scale, ease: ease === "linear" ? "linear" : p.ease[ease] };
    };
    const length = (role: SceneLength | SceneBeat | Dwell) => {
      const v = role in p.scene.dwell ? p.scene.dwell[role as Dwell] : p.scene[role as SceneLength | SceneBeat];
      return (typeof v === "number" ? v : v.duration) * scale;
    };

    // Reduced motion keeps the fade and drops movement, so the presets work without a MotionConfig
    /** Modal motion: opacity, a blur that clears, and 20px of travel ("up" rises into place). */
    const overlay = (dir: "up" | "down", panel?: RefObject<HTMLDivElement | null>) => {
      const o = p.overlay;
      const off = dir === "up" ? o.distance : -o.distance;
      if (reduce) return { ...fadeOnly(), ref: panel };
      // Its rows then load one by one, 40ms apart, moving the same way the panel does
      const rows = staggerRows(dir === "up" ? 8 : -8, 0.06 * scale, o.in * scale, o.rowStep * scale);
      return {
        initial: { opacity: 0, y: off, filter: `blur(${o.blur}px)` },
        animate: { opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } },
        // Clicks go straight through a closing panel
        exit: { opacity: 0, y: off, filter: `blur(${o.blur}px)`, pointerEvents: "none" as const, transition: tween(o.out) },
        transition: tween(o.in),
        ref: (el: HTMLDivElement | null) => {
          if (panel) panel.current = el;
          rows(el);
        },
      };
    };
    const fadeOnly = () => ({
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0, transition: tween("fast") },
      transition: tween("fast"),
    });

    /**
     * An ambient loop's transition. Reduced motion: no loop (the resting frame), except spinners, which keep
     * turning because they tell you something is loading.
     */
    const loop = (kind: LoopKind, extra: Transition = {}): Transition => {
      if (reduce && kind !== "spin") return { duration: 0 };
      const l = p.loops[kind];
      return {
        duration: l.duration * scale,
        ease: l.ease === "linear" ? "linear" : p.ease[l.ease],
        repeat: Infinity,
        ...(kind === "blink" ? { repeatType: "reverse" as const } : {}),
        ...extra,
      };
    };

    return {
      spec: p,
      loop,
      /** The ping ring's keyframes: grows to 2.4× while it fades from 0.6. Spread on `animate`. */
      ping: reduce ? { scale: 1, opacity: 0 } : { scale: [1, 2.4], opacity: [0.6, 0] },
      scale,
      reduce,
      spring,
      tween,
      scene,
      /** `n` beats of a scene in seconds, for `delay`. None with reduced motion. */
      delay: (role: SceneLength | SceneBeat, n = 1) => (reduce ? 0 : length(role) * n),
      /** The same in milliseconds, for timers. */
      beat: (role: SceneLength | SceneBeat | Dwell, n = 1) => length(role) * 1000 * n,
      blur,
      distance: p.distance,
      /** Scale a millisecond value, for timers that drive animation. */
      ms: (value: number) => value * scale,
      /** Delay for the i-th staggered child. */
      stagger: (i: number) => i * p.stagger * scale,
      /** Pressed state: a subtle shrink. */
      orbPress: { scaleX: p.pressScale * (1 + p.stretch * 0.5), scaleY: p.pressScale * (1 - p.stretch * 0.5) },
      /** Pressed state for wide rows. */
      pressRow: { scale: p.pressRow },
      stretch: p.stretch,
      rubberBand: p.rubberBand,
      /** Rubber-band drag that springs back to where it started. Pair with useStretch for squash & stretch. */
      drag: (axis: boolean | "x" | "y" = true) => ({
        drag: axis,
        dragElastic: p.rubberBand,
        dragSnapToOrigin: true,
        dragTransition: { bounceStiffness: 400, bounceDamping: 40 * (1 - p.spring.elastic.bounce) + 8 },
        transition: spring("elastic"),
      }),

      /** Rise into place from below. Reduced motion: a plain fade, no travel or blur. */
      fadeUp: (distance = p.distance.md) =>
        reduce
          ? fadeOnly()
          : {
              initial: { opacity: 0, y: distance, filter: blur() },
              animate: { opacity: 1, y: 0, filter: blur(0) },
              exit: { opacity: 0, y: -distance / 2, filter: blur(), transition: tween("fast") },
              transition: spring("base"),
            },
      /** Pop in from a smaller scale — icons, badges. Reduced motion: a plain fade. */
      pop: () =>
        reduce
          ? fadeOnly()
          : {
              initial: { opacity: 0, scale: p.scaleFrom, filter: blur() },
              animate: { opacity: 1, scale: 1, filter: blur(0) },
              exit: { opacity: 0, scale: p.scaleFrom, filter: blur(), transition: tween("fast") },
              transition: spring("micro"),
            },
      /** Vertical swap for labels whose text changes. Reduced motion: a crossfade. */
      swap: () =>
        reduce
          ? fadeOnly()
          : {
              initial: { opacity: 0, y: p.distance.md, filter: blur() },
              animate: { opacity: 1, y: 0, filter: blur(0) },
              exit: { opacity: 0, y: -p.distance.md, filter: blur(), transition: tween("fast") },
              transition: tween("base"),
            },
      /**
       * Every modal, dialog and popup: spread the three parts onto the layer (a ModalLayer, direct child of
       * AnimatePresence), its backdrop and its panel. The panel fades in from a blur, rising 20px, and leaves
       * sinking 20px; its rows load one by one, 40ms apart. The page behind is softly blurred and a little darker:
       * the backdrop fades both in and out (the blur itself never animates, which would be slow), and closes on a click.
       * The panel's ref is taken by the rows, so hand yours in with `useModalMotion(dialog)`. A `ref` next to the spread is lost,
       * and with it the focus and the Tab key.
       * Reduced motion: fades only.
       */
      modal: (panel?: RefObject<HTMLDivElement | null>) => ({
        layer: { initial: { opacity: 1 }, exit: { opacity: 1, transition: { duration: p.overlay.out * scale } } },
        backdrop: {
          initial: { opacity: 0 },
          animate: { opacity: 1 },
          exit: { opacity: 0, transition: tween(p.overlay.out) },
          transition: tween(p.overlay.in),
          style: { background: "var(--orb-modal-behind)", backdropFilter: `blur(${p.overlay.behind}px)`, WebkitBackdropFilter: `blur(${p.overlay.behind}px)` },
        },
        panel: overlay("up", panel),
      }),
      /**
       * Dropdowns, menus and popovers. `from` is the corner of the panel that touches its trigger, e.g.
       * "top right" for a menu under a right-aligned button, "bottom left" for one that opens upwards.
       * It grows from that corner, 8px away from its trigger, in 200ms, and shrinks back toward it in 150ms.
       * Its rows arrive with it. Clicks pass through it while it closes. Reduced motion: a fade.
       */
      menu: (from: MenuFrom = "top center") => {
        const o = p.menu;
        const off = from.startsWith("bottom") ? o.distance : -o.distance;
        const style = { transformOrigin: from };
        if (reduce) return { ...fadeOnly(), style };
        const away = { opacity: 0, y: off, scale: p.scaleFrom, filter: `blur(${o.blur}px)` };
        return {
          initial: away,
          animate: { opacity: 1, y: 0, scale: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } },
          exit: { ...away, pointerEvents: "none" as const, transition: tween(o.out) },
          transition: tween(o.in),
          style,
        };
      },
      /**
       * The search palette and anything else opened from the keyboard: no animation at all. It is used
       * hundreds of times a day, and any motion makes it feel slow.
       */
      palette: () => ({
        initial: false as const,
        exit: { opacity: 0, transition: { duration: 0 } },
      }),
      /** A side sheet sliding in from its edge on the iOS sheet curve. Reduced motion: a fade. */
      sheet: (side: "left" | "right" = "right") => {
        const from = side === "right" ? "100%" : "-100%";
        if (reduce) return fadeOnly();
        return {
          initial: { x: from },
          animate: { x: 0 },
          exit: { x: from, pointerEvents: "none" as const, transition: tween("base", "drawer") },
          transition: tween("slower", "drawer"),
        };
      },
      /** Height auto expand / collapse. Reduced motion: the height jumps and the content fades. */
      collapse: () =>
        reduce
          ? {
              initial: { height: 0, opacity: 0 },
              animate: { height: "auto", opacity: 1 },
              exit: { height: 0, opacity: 0, transition: { height: { duration: 0 }, opacity: tween("fast") } },
              transition: { height: { duration: 0 }, opacity: tween("fast") },
            }
          : {
              initial: { height: 0, opacity: 0 },
              animate: { height: "auto", opacity: 1 },
              exit: { height: 0, opacity: 0, transition: tween("base", "inOut") },
              transition: spring("layout"),
            },
    };
  }, [scale, reduce]);
}

/**
 * Squash & stretch driven by velocity. Pass the motion values that move
 * the element; returns scaleX / scaleY for its style. Rigid when the
 * stretch is 0 or reduced motion is on.
 */
export function useStretch(x: MotionValue<number>, y?: MotionValue<number>, maxVelocity = 1600) {
  const m = useMotion();
  const amount = m.reduce ? 0 : m.spec.stretch;
  const vx = useVelocity(x);
  const vy = useVelocity(y ?? x);
  const speed = (v: number) => Math.min(Math.abs(v) / maxVelocity, 1) * amount;

  const scaleX = useTransform(() => {
    const ax = speed(vx.get());
    const ay = y ? speed(vy.get()) : 0;
    return 1 + ax - (y ? ay : ax) * 0.6;
  });
  const scaleY = useTransform(() => {
    const ax = speed(vx.get());
    const ay = y ? speed(vy.get()) : 0;
    return y ? 1 + ay - ax * 0.6 : 1 - ax * 0.6;
  });
  return { scaleX, scaleY };
}

/* ── Tabs ────────────────────────────────────────────────── */

/** `m.modal()` for a panel that has a ref of its own: pass it here, not as `ref` on the panel, where the rows would replace it. */
export function useModalMotion(panel: RefObject<HTMLDivElement | null>) {
  return useMotion().modal(panel);
}

/** Each group's highlight while it fades out of the tab just left. */
const leaving = new Map<string, HTMLElement>();

/**
 * The highlight behind the current tab, row or option. Render it inside the current one only. Nothing travels between
 * tabs: the one you leave fades out where it is, and the one you pick fills in where it is. `id` is shared by the group.
 * It sits behind the label, so the tab (or the row around the tabs) needs `isolate`. `instant` is for arrow keys, which
 * never animate.
 */
export function TabPill({ id, className, radius, instant = false }: { id: string; className?: string; radius?: CSSProperties["borderRadius"]; instant?: boolean }) {
  const m = useMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const now = useRef({ m, instant });
  useLayoutEffect(() => {
    now.current = { m, instant };
  });

  useLayoutEffect(() => {
    const pill = ref.current;
    const tab = pill?.parentElement;
    if (!pill || !tab) return;
    const { m, instant } = now.current;
    const { in: enter, out, from } = m.spec.tab;
    const easing = `cubic-bezier(${m.spec.ease.out.join(",")})`;
    // Back before it had faded out: carry on from what is left of it
    const own = tab.querySelector<HTMLElement>(":scope > [data-pill-leaving]");
    const start = own ? Number(getComputedStyle(own).opacity) : 0;
    own?.remove();
    if (instant) leaving.get(id)?.remove();
    // Only when the group's highlight changed place, not when it first appears with the page
    if ((own || leaving.has(id)) && !instant && start < 1) {
      const scale = m.reduce ? 1 : from + (1 - from) * start;
      pill.animate([{ opacity: start, transform: `scale(${scale})` }, { opacity: 1, transform: "none" }], { duration: enter * 1000 * m.scale, easing });
    }
    leaving.delete(id);
    return () => {
      const ghost = pill.cloneNode() as HTMLElement;
      ghost.removeAttribute("data-pill");
      ghost.dataset.pillLeaving = "";
      const opacity = getComputedStyle(pill).opacity;
      // First, so it lies under the words of the option it leaves
      tab.prepend(ghost);
      leaving.set(id, ghost);
      ghost.animate([{ opacity }, { opacity: 0 }], { duration: out * 1000 * m.scale, easing, fill: "forwards" }).onfinish = () => {
        ghost.remove();
        if (leaving.get(id) === ghost) leaving.delete(id);
      };
    };
  }, [id]);

  return <span ref={ref} aria-hidden data-pill className={`pointer-events-none absolute inset-0 -z-10 ${className ?? ""}`} style={{ borderRadius: radius }} />;
}

/** Ref for what the tabs show: it fades in when the tab changes. `parts` fades only what is inside panels that stay put. */
export function useTabContent<T extends HTMLElement>(index: number, { instant = false, parts }: { instant?: boolean; parts?: string } = {}) {
  const m = useMotion();
  const ref = useRef<T>(null);
  const before = useRef(index);
  useLayoutEffect(() => {
    const changed = index !== before.current;
    before.current = index;
    if (!changed || instant || !ref.current) return;
    const els = parts ? [...ref.current.querySelectorAll<HTMLElement>(parts)] : [ref.current];
    const runs = els.map((el) =>
      el.animate([{ opacity: 0 }, {}], { duration: m.spec.tab.content * 1000 * m.scale, easing: `cubic-bezier(${m.spec.ease.out.join(",")})` }),
    );
    return () => runs.forEach((run) => run.cancel());
  }, [index, instant, parts, m]);
  return ref;
}
