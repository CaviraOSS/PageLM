"use client";

import { useEffect, useRef } from "react";
import { motionSpec, useMotion } from "./motion";

/* ============================================================
   DOT CANVAS
   A tiny 2D-canvas engine for the agent-state loaders: crisp,
   retina-sharp dots, 3D rotation + perspective, theme-aware ink.

   2D canvas instead of WebGL on purpose: these sit inline in
   chat rows by the dozen, and canvas has no context limit.
   The loop only runs while the canvas is on screen, and only
   once the page has loaded; reduced motion draws a single
   still frame.
   ============================================================ */

export type Vec3 = [number, number, number];
export type RGB = [number, number, number];

export type DotFrame = {
  ctx: CanvasRenderingContext2D;
  /** Seconds, already divided by the motion scale (slow-motion aware). */
  time: number;
  delta: number;
  /** CSS pixel size of the (square) canvas. */
  size: number;
  /** Current theme ink, 0–255. */
  ink: RGB;
};

let probe: CanvasRenderingContext2D | null = null;

/* Loops wait for the page to finish loading and the browser to go idle, so a page full of
   loaders doesn't fight hydration for the main thread. Until then each visible canvas holds
   its first frame. After the first page this has already resolved, and loops start at once. */
let pageReady = false;
let pageReadyPromise: Promise<void> | null = null;
function whenPageReady() {
  pageReadyPromise ??= new Promise<void>((resolve) => {
    const done = () => {
      pageReady = true;
      resolve();
    };
    // Safari has no requestIdleCallback; a short timeout stands in for it
    const idle = () =>
      typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(done, { timeout: 1500 }) : setTimeout(done, 300);
    if (document.readyState === "complete") idle();
    else window.addEventListener("load", idle, { once: true });
  });
  return pageReadyPromise;
}

/** A CSS color token resolved to 0–255 RGB, for canvas drawing. */
export function readInk(el: Element, token: string): RGB {
  const value = getComputedStyle(el).getPropertyValue(token).trim();
  probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!probe || !value) return [244, 244, 245];
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = value;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

/**
 * Drives a square canvas. `draw` runs every frame while visible; read refs inside it, not state.
 * Pass `redrawKey` (any primitive) to repaint when it changes: needed for the still frame
 * under reduced motion, where nothing else would trigger a draw.
 */
export function useDotCanvas(
  draw: (frame: DotFrame) => void,
  { ink: inkToken = "--text-primary", stillTime = 1.4, redrawKey }: { ink?: string; stillTime?: number; redrawKey?: string | number | boolean } = {},
) {
  const ref = useRef<HTMLCanvasElement>(null);
  const redraw = useRef<() => void>(() => {});
  const m = useMotion();
  const live = useRef({ draw, scale: m.scale });

  useEffect(() => {
    live.current = { draw, scale: m.scale };
  });

  const reduce = m.reduce;

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    // Read on the first frame, not on mount: getComputedStyle forces a style pass, and most canvases start off screen
    let ink: RGB | null = null;
    let size = 0;
    let dpr = 1;
    let raf = 0;
    let last = 0;
    let time = reduce ? stillTime : 0;
    let visible = false;

    let zoom = 1;
    const resize = () => {
      // A CSS-zoomed ancestor enlarges the canvas on screen, so render that many more pixels to stay sharp
      zoom = (canvas as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1;
      // 2x is already sharper than the eye can tell for dots; 3x would draw 2.25x the pixels
      dpr = Math.min(window.devicePixelRatio || 1, 2) * zoom;
      size = canvas.clientWidth;
      const px = Math.max(1, Math.round(size * dpr));
      if (canvas.width !== px) {
        canvas.width = px;
        canvas.height = px;
      }
    };

    let frames = 0;
    const frame = (now: number) => {
      if (((canvas as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1) !== zoom) resize();
      // rAF timestamps can trail the performance.now() used for the first frame; never step time backwards
      // Ambient loops run at the design system tempo, so orbs and agent states stay calm
      const delta = last ? (Math.min(Math.max(0, (now - last) / 1000), 0.1) * motionSpec.tempo) / live.current.scale : 0;
      last = now;
      if (!reduce) time += delta;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      // Colours can change without any event (a token set on a parent, like the Studio's Compare), so look again a few times a second
      if (++frames % 20 === 0) ink = null;
      ink ??= readInk(canvas, inkToken);
      live.current.draw({ ctx, time, delta, size, ink });
      raf = visible && pageReady && !reduce && !document.hidden ? requestAnimationFrame(frame) : 0;
    };
    const start = () => {
      if (raf) return;
      last = 0;
      frame(performance.now());
    };

    // Off-screen canvases skip drawing; the IntersectionObserver paints them when they scroll in
    const ro = new ResizeObserver(() => {
      resize();
      if (!raf && visible) frame(performance.now());
    });
    ro.observe(canvas);
    resize();

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
    });
    io.observe(canvas);

    const themeObserver = new MutationObserver(() => {
      ink = null;
      if (!raf && visible) frame(performance.now());
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    redraw.current = () => {
      if (!raf && visible) frame(performance.now());
    };

    const onVisibility = () => !document.hidden && visible && start();
    document.addEventListener("visibilitychange", onVisibility);
    let disposed = false;
    if (!pageReady) void whenPageReady().then(() => !disposed && visible && start());

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      themeObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      redraw.current = () => {};
    };
  }, [reduce, inkToken, stillTime]);

  useEffect(() => redraw.current(), [redrawKey]);

  return ref;
}

/** Rotate around X (pitch), then Y (yaw), then Z (roll). */
export function rotate([x, y, z]: Vec3, ax: number, ay: number, az = 0): Vec3 {
  let cy = Math.cos(ax);
  let sy = Math.sin(ax);
  const y1 = y * cy - z * sy;
  const z1 = y * sy + z * cy;
  cy = Math.cos(ay);
  sy = Math.sin(ay);
  const x2 = x * cy + z1 * sy;
  const z2 = -x * sy + z1 * cy;
  cy = Math.cos(az);
  sy = Math.sin(az);
  return [x2 * cy - y1 * sy, x2 * sy + y1 * cy, z2];
}

/** Perspective-project a point in roughly [-1, 1]³ onto a square canvas. `depth` is 0 (back) – 1 (front). */
export function project([x, y, z]: Vec3, size: number, fov = 3.2) {
  const k = fov / (fov - z);
  const half = size / 2;
  return { x: half + x * k * half * 0.82, y: half - y * k * half * 0.82, depth: (z + 1) / 2, scale: k };
}

/** Evenly spread points on a unit sphere. */
export function fibonacciSphere(count: number): Vec3[] {
  const points: Vec3[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = golden * i;
    points.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  return points;
}

/** One round dot in the theme ink. */
export function dot(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, ink: RGB, alpha: number) {
  if (alpha <= 0.01 || radius <= 0) return;
  ctx.fillStyle = `rgba(${ink[0]},${ink[1]},${ink[2]},${Math.min(1, alpha)})`;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/** Deterministic 0–1 noise for per-dot variation. */
export function seeded(i: number) {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * A stroked polyline in the theme ink. Pass `alpha` as a number, or a function of the
 * segment index for depth-faded 3D lines (each segment is then stroked on its own).
 */
export function stroke(
  ctx: CanvasRenderingContext2D,
  points: readonly { x: number; y: number }[],
  ink: RGB,
  alpha: number | ((segment: number) => number),
  width = 1,
  closed = false,
) {
  if (points.length < 2) return;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (typeof alpha === "number") {
    if (alpha <= 0.01) return;
    ctx.strokeStyle = `rgba(${ink[0]},${ink[1]},${ink[2]},${Math.min(1, alpha)})`;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    if (closed) ctx.closePath();
    ctx.stroke();
    return;
  }
  const n = closed ? points.length : points.length - 1;
  for (let i = 0; i < n; i++) {
    const a = alpha(i);
    if (a <= 0.01) continue;
    const p = points[i];
    const q = points[(i + 1) % points.length];
    ctx.strokeStyle = `rgba(${ink[0]},${ink[1]},${ink[2]},${Math.min(1, a)})`;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
  }
}

/* ── Agent states for the single-action loaders ──
   A loader drawn with no `state` plays its own action, as it always has. Given a state, it plays
   that state's motion instead, and a change crossfades in about 0.4s. */

export type LoaderState = "listening" | "thinking" | "searching" | "creating" | "speaking";
export const loaderStates: readonly LoaderState[] = ["listening", "thinking", "searching", "creating", "speaking"];

/** Weights for the states being drawn. Call the returned function once per frame with the frame's delta. */
export function useStateMix<S extends string>(state: S | undefined, home: S) {
  const target = useRef<S>(state ?? home);
  useEffect(() => {
    target.current = state ?? home;
  });
  const weights = useRef<Map<S, number> | null>(null);
  return (delta: number) => {
    const goal = target.current;
    const w = (weights.current ??= new Map([[goal, 1]]));
    // No time passed (reduced motion, or the first frame after a pause): jump straight there
    const k = delta > 0 ? 1 - Math.exp(-delta * 7) : 1;
    if (!w.has(goal)) w.set(goal, 0);
    for (const [key, value] of w) {
      const next = value + ((key === goal ? 1 : 0) - value) * k;
      if (key !== goal && next < 0.004) w.delete(key);
      else w.set(key, next);
    }
    return w;
  };
}

/** Draws each state at its weight, so a change of state crossfades. */
export function drawMix<S extends string>(ctx: CanvasRenderingContext2D, weights: Map<S, number>, draw: (state: S) => void) {
  for (const [state, weight] of weights) {
    if (weight < 0.004) continue;
    ctx.save();
    ctx.globalAlpha = weight;
    draw(state);
    ctx.restore();
  }
}

/** Phrases with pauses, syllables inside them: a voice level from 0 to 1 that reads as speech. */
export function voiceLevel(t: number) {
  const s = Math.min(1, Math.max(0, (Math.sin(t * 1.25) + 0.55 * Math.sin(t * 0.47 + 1) + 0.35) / 0.7));
  const phrase = s * s * (3 - 2 * s);
  return phrase * (0.5 + 0.5 * Math.abs(Math.sin(t * 5.2 + Math.sin(t * 1.7) * 1.5)));
}
