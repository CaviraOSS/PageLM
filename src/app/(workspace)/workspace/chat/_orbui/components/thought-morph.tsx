"use client";

import { useEffect, useMemo, useRef } from "react";
import { dot, fibonacciSphere, project, rotate, useDotCanvas, type Vec3 } from "../lib/dots";
import { useMotion } from "../lib/motion";
import { cn } from "../lib/utils";

export type ThoughtMorphState = "thinking" | "searching" | "reasoning" | "planning" | "writing";

/** Every state in order, with a label you can show beside it. */
export const thoughtMorphStates: { state: ThoughtMorphState; label: string }[] = [
  { state: "thinking", label: "Thinking" },
  { state: "searching", label: "Searching the web" },
  { state: "reasoning", label: "Reasoning" },
  { state: "planning", label: "Planning" },
  { state: "writing", label: "Writing" },
];

export type ThoughtMorphProps = {
  /** What the agent is doing. Change it and the dots flow into the new shape. */
  state?: ThoughtMorphState;
  /** Size in px, or any CSS width such as "100%" (the canvas stays square). */
  size?: number | string;
  /** Number of dots. Fewer suits small sizes. */
  dots?: number;
  /** Dots part around the mouse pointer. */
  interactive?: boolean;
  className?: string;
};

type Shape = {
  /** How much the shape spins on its own; flat shapes face the viewer and only sway. */
  spin: number;
  points: Vec3[];
  /** Brightness for dot i, 0–1, or -1 to hide it. `t` is global time, `local` is time in this state. */
  lit: (i: number, p: Vec3, t: number, local: number) => number;
};

const hash = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);

/** Seconds to type a full page in the writing state. */
const TYPE_TIME = 2.8;
/** Seconds the full page holds before it is typed again. */
const TYPE_HOLD = 1.4;
/** Seconds for the dots to travel between two shapes. */
const MORPH_TIME = 1.4;
/** A state-time that means "settled long ago": the page is fully typed. */
const SETTLED = 1e9;

function buildShapes(n: number): Record<ThoughtMorphState, Shape> {
  // Searching: concentric rings, lit by a radar sweep
  const RINGS = 7;
  const radar: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const ring = 1 + (i % RINGS);
    const r = (ring / RINGS) * 0.95;
    const a = (Math.floor(i / RINGS) / (n / RINGS)) * Math.PI * 2 + ring * 0.4;
    radar.push([Math.cos(a) * r, Math.sin(a) * r, 0]);
  }

  // Reasoning: a double helix with rungs between the strands
  const helix: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 2 - 1;
    const a = t * Math.PI * 3.2;
    if (i % 6 === 0) {
      const k = hash(i) * 2 - 1;
      helix.push([Math.cos(a) * 0.42 * k, t * 0.95, Math.sin(a) * 0.42 * k]);
    } else {
      const strand = i % 2 ? Math.PI : 0;
      helix.push([Math.cos(a + strand) * 0.42, t * 0.95, Math.sin(a + strand) * 0.42]);
    }
  }

  // Planning: a winding route through five waypoints
  const NODES = [-0.85, -0.42, 0, 0.42, 0.85];
  const routeY = (x: number) => Math.sin(x * 3.1) * 0.38;
  const path: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    if (i % 4 === 0) {
      const node = NODES[(i / 4) % NODES.length];
      const a = hash(i) * Math.PI * 2;
      const r = 0.05 + hash(i + 9) * 0.07;
      path.push([node + Math.cos(a) * r, routeY(node) + Math.sin(a) * r, 0]);
    } else {
      const x = (hash(i) * 2 - 1) * 0.9;
      path.push([x, routeY(x) + (hash(i + 3) - 0.5) * 0.03, 0]);
    }
  }

  // Writing: a page of text; cols chosen so the page keeps a landscape shape at any dot count
  const COLS = Math.max(8, Math.round(Math.sqrt(n * 2.2)));
  const ROWS = Math.ceil(n / COLS);
  const page: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const c = i % COLS;
    const r = Math.floor(i / COLS);
    page.push([-0.9 + (c / (COLS - 1)) * 1.8, 0.6 - (r / Math.max(1, ROWS - 1)) * 1.2, 0]);
  }

  return {
    thinking: {
      spin: 1,
      points: fibonacciSphere(n),
      lit: (_, p, t) => Math.exp(-((p[1] - Math.sin(t * 1.4)) ** 2) * 7),
    },
    searching: {
      spin: 0,
      points: radar,
      lit: (_, p, t) => {
        const a = Math.atan2(p[1], p[0]);
        const sweep = (t * 2.2) % (Math.PI * 2);
        const d = (((sweep - a) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        return Math.exp(-d * 1.6);
      },
    },
    reasoning: {
      spin: 1.4,
      points: helix,
      lit: (_, p, t) => Math.exp(-((p[1] - Math.sin(t * 1.1) * 0.9) ** 2) * 10),
    },
    planning: {
      spin: 0,
      points: path,
      lit: (_, p, t) => Math.exp(-((p[0] - (((t * 0.6) % 2.4) - 1.2)) ** 2) * 14),
    },
    writing: {
      spin: 0,
      points: page,
      lit: (i, _, __, local) => {
        if (hash(i * 3) < 0.18) return -1; // spaces between words
        const cycle = TYPE_TIME + TYPE_HOLD;
        const caret = local >= SETTLED ? n : ((Math.max(0, local - MORPH_TIME * 0.5) % cycle) / TYPE_TIME) * n;
        if (i > caret) return -1; // not typed yet
        return caret - i < Math.max(4, n / 120) ? 1 : 0.38; // the last few keystrokes glow
      },
    },
  };
}

/**
 * One cloud of dots that flows between agent states: a sphere while thinking, radar rings while
 * searching, a double helix while reasoning, a route while planning and a page while writing.
 */
export function ThoughtMorph({ state = "thinking", size = 320, dots = 760, interactive = true, className }: ThoughtMorphProps) {
  const m = useMotion();
  const shapes = useMemo(() => buildShapes(Math.max(40, Math.round(dots))), [dots]);
  const n = shapes.thinking.points.length;
  const st = useRef({
    from: state,
    to: state,
    since: 0,
    clock: 0,
    pointer: { x: -1e4, y: -1e4 },
    ox: new Float32Array(n),
    oy: new Float32Array(n),
  });

  useEffect(() => {
    const s = st.current;
    if (state === s.to) return;
    // With reduced motion the new shape appears at once instead of flowing in
    s.from = m.reduce ? state : s.to;
    s.to = state;
    s.since = s.clock;
  }, [state, m.reduce]);

  const ref = useDotCanvas(
    ({ ctx, time, delta, size: px, ink }) => {
      const s = st.current;
      s.clock = time;
      if (s.ox.length !== n) {
        s.ox = new Float32Array(n);
        s.oy = new Float32Array(n);
      }
      const A = shapes[s.from];
      const B = shapes[s.to];
      const local = m.reduce ? SETTLED : time - s.since;
      const raw = m.reduce ? 1 : clamp(local / MORPH_TIME);
      const sway = Math.sin(time * 0.5) * 0.28;
      const r = Math.max(0.6, px / 210) * Math.sqrt(760 / Math.max(160, n));
      const R = px * 0.16;
      const follow = Math.min(1, delta * 9);

      for (let i = 0; i < n; i++) {
        // Each dot leaves a little after its neighbour, so the cloud flows rather than snaps
        const e = ease(clamp((raw - hash(i) * 0.35) / 0.65));
        const pa = A.points[i];
        const pb = B.points[i];
        const arc = Math.sin(e * Math.PI);
        const swirl = arc * 0.35 * (hash(i + 5) - 0.5);
        const p: Vec3 = [
          pa[0] + (pb[0] - pa[0]) * e + swirl,
          pa[1] + (pb[1] - pa[1]) * e - swirl * 0.6,
          pa[2] + (pb[2] - pa[2]) * e + arc * (hash(i + 7) - 0.5) * 0.6,
        ];
        const yaw = time * 0.5 * (A.spin + (B.spin - A.spin) * e) + sway;
        const pr = project(rotate(p, 0.28, yaw), px);

        // The pointer pushes nearby dots aside; they ease back when it leaves
        const dx = pr.x - s.pointer.x;
        const dy = pr.y - s.pointer.y;
        const d = Math.hypot(dx, dy) || 1;
        const push = d < R ? (1 - d / R) ** 2 * px * 0.07 : 0;
        s.ox[i] += ((dx / d) * push - s.ox[i]) * follow;
        s.oy[i] += ((dy / d) * push - s.oy[i]) * follow;

        const la = A.lit(i, pa, time, SETTLED);
        const lb = B.lit(i, pb, time, local);
        const hidden = (la < 0 ? 1 - e : 0) + (lb < 0 ? e : 0);
        const lit = Math.max(0, la) * (1 - e) + Math.max(0, lb) * e;
        const alpha = (0.14 + pr.depth * 0.5) * (0.45 + lit * 1.3) * (1 - hidden * 0.92);
        dot(ctx, pr.x + s.ox[i], pr.y + s.oy[i], r * pr.scale * (0.7 + lit * 0.7), ink, alpha);
      }
    },
    { redrawKey: state },
  );

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={cn("orb-canvas", className)}
      style={{ width: size, height: typeof size === "number" ? size : "auto", aspectRatio: "1" }}
      onPointerMove={
        interactive
          ? (e) => {
              // Mouse only: on touch screens the page should scroll, not grab the dots
              if (e.pointerType === "touch") return;
              const box = e.currentTarget.getBoundingClientRect();
              st.current.pointer = { x: e.clientX - box.left, y: e.clientY - box.top };
            }
          : undefined
      }
      onPointerLeave={interactive ? () => (st.current.pointer = { x: -1e4, y: -1e4 }) : undefined}
    />
  );
}
