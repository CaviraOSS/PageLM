"use client";

import { useEffect, useMemo, useRef } from "react";
import { dot, fibonacciSphere, project, rotate, seeded, useDotCanvas, type Vec3 } from "../lib/dots";
import { useMotion } from "../lib/motion";
import { cn } from "../lib/utils";

export type AgentAction =
  | "thinking"
  | "listening"
  | "speaking"
  | "searching"
  | "working"
  | "planning"
  | "building"
  | "analyzing"
  | "processing";

export type AgentStateOrbProps = {
  action: AgentAction;
  /** Size in px. */
  size?: number;
  className?: string;
};

const COUNT = 196;
const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

type Shape = (i: number, t: number) => [x: number, y: number, z: number, light: number];

/* Every formation uses the same 196 dots, so switching action is a morph,
   not a swap: each dot travels from where it is to its slot in the next
   shape. Formations carry their own motion (spin, sweep, flow). */
function shapes(sphere: Vec3[]): Record<AgentAction, Shape> {
  const spin = (p: Vec3, t: number, pitch = 0.35, speed = 0.5) => rotate(p, pitch, t * speed);

  return {
    // A sphere with a band of light rolling pole to pole
    thinking: (i, t) => {
      const p = sphere[i];
      const [x, y, z] = spin([p[0] * 0.85, p[1] * 0.85, p[2] * 0.85], t);
      return [x, y, z, 0.55 + Math.exp(-((p[1] - Math.sin(t * 1.6)) ** 2) * 9) * 0.8];
    },
    // Four rings drawing in toward the center, facing the viewer
    listening: (i, t) => {
      const ring = i % 4;
      const k = Math.floor(i / 4) / (COUNT / 4);
      const phase = (ring / 4 + t * 0.28) % 1;
      const r = 0.95 * (1 - phase);
      const a = k * TAU + ring;
      const fade = Math.sin(phase * Math.PI);
      return [Math.cos(a) * r, Math.sin(a) * r, 0, 0.25 + fade * 0.9];
    },
    // A sphere whose latitudes swell like a voice
    speaking: (i, t) => {
      const p = sphere[i];
      const swell = 0.78 + 0.14 * Math.sin(p[1] * 7 + t * 7) * (0.6 + 0.4 * Math.sin(t * 2.3));
      const [x, y, z] = spin([p[0] * swell, p[1] * 0.85, p[2] * swell], t, 0.2, 0.35);
      return [x, y, z, 0.7 + (swell - 0.78) * 2.5];
    },
    // A tilted disk with a radar beam sweeping it
    searching: (i, t) => {
      const r = Math.sqrt((i + 0.5) / COUNT) * 0.95;
      const a = i * GOLDEN;
      const beam = (((t * 1.4 - a) % TAU) + TAU) % TAU;
      const [x, y, z] = rotate([Math.cos(a) * r, 0, Math.sin(a) * r], -0.95, t * 0.15);
      return [x, y, z, 0.3 + Math.exp(-beam * 1.6) * 1.1];
    },
    // Particles on tilted orbits at their own speeds
    working: (i, t) => {
      const r = 0.35 + seeded(i) * 0.6;
      const tilt = (seeded(i + 99) - 0.5) * 2.2;
      const speed = 0.6 + seeded(i + 7) * 1.4;
      const a = seeded(i + 3) * TAU + t * speed * (0.9 / r);
      const [x, y, z] = rotate([Math.cos(a) * r, 0, Math.sin(a) * r], tilt, seeded(i + 11) * TAU);
      return [x, y, z, 0.7];
    },
    // A double helix with a highlight travelling along it, like a chain of steps
    planning: (i, t) => {
      const strand = i % 2;
      const k = Math.floor(i / 2) / (COUNT / 2);
      const a = k * TAU * 2 + t * 1.1 + strand * Math.PI;
      const y = (k - 0.5) * 1.9;
      const x = Math.cos(a) * 0.42;
      const z = Math.sin(a) * 0.42;
      const head = (t * 0.35) % 1;
      return [x, y, z, 0.45 + Math.exp(-((k - head) ** 2) * 160) * 1.1];
    },
    // A cube shell, turning
    building: (i, t) => {
      const p = sphere[i];
      const m = Math.max(Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2]));
      const [x, y, z] = rotate([(p[0] / m) * 0.6, (p[1] / m) * 0.6, (p[2] / m) * 0.6], -0.55, t * 0.6 + 0.8);
      return [x, y, z, 0.75];
    },
    // A plane of dots with a ripple travelling across it
    analyzing: (i, t) => {
      const n = 14;
      const gx = ((i % n) / (n - 1)) * 2 - 1;
      const gz = (Math.floor(i / n) / (n - 1)) * 2 - 1;
      const h = Math.sin(gx * 3.2 + t * 2.4) * Math.cos(gz * 2.4 - t * 1.3) * 0.16;
      const [x, y, z] = rotate([gx * 0.8, h, gz * 0.8], -0.8, t * 0.12 + 0.5);
      return [x, y, z, 0.4 + (h + 0.16) * 3];
    },
    // A torus with dots flowing around the tube
    processing: (i, t) => {
      const u = (i / COUNT) * TAU;
      const v = ((i * 0.618) % 1) * TAU + t * 2;
      const R = 0.6;
      const r = 0.24;
      const [x, y, z] = rotate([(R + r * Math.cos(v)) * Math.cos(u), r * Math.sin(v), (R + r * Math.cos(v)) * Math.sin(u)], 0.9 + Math.sin(t * 0.4) * 0.2, t * 0.5);
      return [x, y, z, 0.75];
    },
  };
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** One dotted indicator for every agent action: its dots morph into a new formation when the action changes. */
export function AgentStateOrb({ action, size = 48, className }: AgentStateOrbProps) {
  const m = useMotion();
  const formations = useMemo(() => shapes(fibonacciSphere(COUNT)), []);
  const state = useRef({
    action,
    from: new Float32Array(COUNT * 3),
    current: new Float32Array(COUNT * 3),
    // Brightness morphs with position, so a dot never flashes to its new formation's light
    fromLight: new Float32Array(COUNT),
    currentLight: new Float32Array(COUNT),
    // When the current morph began; null = starts on the next frame. Mounting starts settled.
    started: -Infinity as number | null,
    seeded: false,
  });
  const morphSeconds = m.reduce ? 0 : 1.1;

  // Snapshot where every dot is right now; the draw loop eases from here
  useEffect(() => {
    const s = state.current;
    if (s.action === action) return;
    s.from.set(s.current);
    s.fromLight.set(s.currentLight);
    s.action = action;
    s.started = null;
  }, [action]);

  const ref = useDotCanvas(({ ctx, time, size: px, ink }) => {
    const s = state.current;
    const shape = formations[s.action];
    s.started ??= time;
    const elapsed = time - s.started;
    // Small marks (list rows, the status line) draw a third of the dots, larger and brighter: 196 hairline dots
    // in 20px blur into a grey smudge
    const small = px < 32;
    const every = small ? 3 : 1;
    const r = small ? Math.max(0.9, px / 30) : Math.max(0.55, px / 56);

    const drawn: { x: number; y: number; depth: number; scale: number; a: number }[] = [];
    for (let i = 0; i < COUNT; i++) {
      const [tx, ty, tz, tl] = shape(i, time);
      let x = tx;
      let y = ty;
      let z = tz;
      let light = tl;
      // The very first frame starts in formation; later changes morph
      if (s.seeded && morphSeconds > 0) {
        // Staggered per dot so the change ripples instead of snapping
        const delay = seeded(i + 5) * 0.35;
        const k = smooth(Math.min(1, Math.max(0, (elapsed - delay) / morphSeconds)));
        if (k < 1) {
          x = s.from[i * 3] + (tx - s.from[i * 3]) * k;
          y = s.from[i * 3 + 1] + (ty - s.from[i * 3 + 1]) * k;
          z = s.from[i * 3 + 2] + (tz - s.from[i * 3 + 2]) * k;
          light = s.fromLight[i] + (tl - s.fromLight[i]) * k;
        }
      }
      s.current[i * 3] = x;
      s.current[i * 3 + 1] = y;
      s.current[i * 3 + 2] = z;
      s.currentLight[i] = light;
      if (i % every) continue;
      const p = project([x, y, z], px);
      drawn.push({ ...p, a: (small ? 0.45 + p.depth * 0.55 : 0.2 + p.depth * 0.6) * light });
    }
    s.seeded = true;

    drawn.sort((a, b) => a.depth - b.depth);
    for (const d of drawn) dot(ctx, d.x, d.y, r * d.scale, ink, d.a);
    // Under reduced motion nothing animates, so repaint the new formation explicitly
  }, { redrawKey: action });

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={`Agent ${action}`}
      className={cn("orb-canvas", className)}
      style={{ width: size, height: size }}
    />
  );
}
