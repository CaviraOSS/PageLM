"use client";
// beui.dev/components/motion/particle-morph

import { useReducedMotion } from "motion/react";
import { type PointerEvent, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { EASE_OUT_CSS } from "../../lib/ease";
import { cn } from "../../lib/utils";

export interface ParticleIcon {
  /** SVG path data. Join several paths into one string. */
  path: string;
  /** What the icon means, read by screen readers. */
  label: string;
  /** Side of the square the path was drawn in. Default: 24 */
  viewBox?: number;
  /** Line width in viewBox units. Leave it out to fill the path. */
  strokeWidth?: number;
}

/** A word, or an icon drawn from SVG path data. */
export type ParticleShape = string | ParticleIcon;

export interface ParticleMorphProps {
  /** What the dots form. Changing it sends every dot to the new shape. */
  shape: ParticleShape;
  /** Distance between dots, in px. Smaller is sharper and uses more dots. Default: 4 */
  gap?: number;
  /** Diameter of one dot, in px. Default: 0.75 of `gap` */
  dotSize?: number;
  /** Rough length of a morph, in seconds. Default: 0.9 */
  duration?: number;
  /** How far around the pointer dots are pushed away, in px. 0 turns it off. Default: 48 */
  scatterRadius?: number;
  /** Called when the dots come to rest in a new shape. */
  onSettled?: () => void;
  /** Classes merged onto the root. Set the height here, the text colour for the dots, and the font for words. */
  className?: string;
}

/** Most dots drawn at once. A larger shape spaces its dots out instead. */
const MAX_DOTS = 5000;
/** Share of the box a shape fills, leaving room for dots to scatter into. */
const FIT = 0.8;
/** Share of `duration` between the first and the last dot leaving. */
const SPREAD = 0.28;
/** Below 1 a dot runs slightly past its place and comes back, like something with weight. */
const DAMPING = 0.82;
/** Sideways pull in flight, as a share of the pull home, so paths curve. Each dot adds up to SWIRL_SPREAD more. */
const SWIRL = 0.25;
const SWIRL_SPREAD = 0.45;
/** Distance from home, in px, under which that pull fades away. */
const SWIRL_FADE = 40;
/** Strength of the pointer's push, against the pull home. */
const PUSH = 1.1;
/** Outward speed a press gives the dots under it, in px/s, and its reach as a share of `scatterRadius`. */
const BURST_SPEED = 900;
const BURST_REACH = 2.2;
/** Cross-fade that replaces the flight under reduced motion, in ms. */
const REDUCED_MS = 200;
const TAU = Math.PI * 2;

interface Point {
  x: number;
  y: number;
}

interface Dot extends Point {
  vx: number;
  vy: number;
  /** Where the dot is pulled now. */
  tx: number;
  ty: number;
  /** Where it is pulled once `wait` seconds have passed. */
  nextX: number;
  nextY: number;
  wait: number;
  /** Fixed random value, 0 to 1. */
  r: number;
}

function hash(n: number) {
  let t = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  t ^= t >>> 13;
  t = Math.imul(t, 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
}

function drawShape(ctx: CanvasRenderingContext2D, shape: ParticleShape, width: number, height: number, font: string) {
  ctx.fillStyle = "#000";
  if (typeof shape === "string") {
    ctx.font = font.replace("{size}", "100");
    const wide = ctx.measureText(shape).width || 1;
    const size = Math.min(height * FIT, ((width * FIT) / wide) * 100);
    ctx.font = font.replace("{size}", String(size));
    // Centred on the ink itself, so words with and without tails both sit in the middle.
    const box = ctx.measureText(shape);
    const x = (width - box.actualBoundingBoxRight + box.actualBoundingBoxLeft) / 2;
    const y = (height + box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2;
    ctx.fillText(shape, x, y);
    return;
  }
  const viewBox = shape.viewBox ?? 24;
  const side = Math.min(width, height) * FIT;
  ctx.save();
  ctx.translate((width - side) / 2, (height - side) / 2);
  ctx.scale(side / viewBox, side / viewBox);
  const path = new Path2D(shape.path);
  if (shape.strokeWidth) {
    ctx.lineWidth = shape.strokeWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(path);
  } else {
    ctx.fill(path);
  }
  ctx.restore();
}

/** Dot centres on a grid, wherever the shape covers about half of the cell. */
function sampleShape(shape: ParticleShape, width: number, height: number, gap: number, font: string): Point[] {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  drawShape(ctx, shape, width, height, font);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);

  const collect = (pitch: number) => {
    const points: Point[] = [];
    // The grid is centred, so a symmetric shape gets symmetric dots.
    const startX = (canvas.width / 2) % pitch;
    const startY = (canvas.height / 2) % pitch;
    const reach = pitch / 3;
    for (let y = startY; y < canvas.height; y += pitch) {
      for (let x = startX; x < canvas.width; x += pitch) {
        let ink = 0;
        for (let row = -1; row <= 1; row++) {
          for (let column = -1; column <= 1; column++) {
            const px = Math.floor(x + column * reach);
            const py = Math.floor(y + row * reach);
            if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) continue;
            ink += data[(py * canvas.width + px) * 4 + 3];
          }
        }
        if (ink > 9 * 115) points.push({ x, y });
      }
    }
    return points;
  };

  let pitch = Math.max(2, gap);
  let points = collect(pitch);
  while (points.length > MAX_DOTS) {
    pitch *= Math.sqrt(points.length / MAX_DOTS) * 1.02;
    points = collect(pitch);
  }
  return points;
}

/**
 * Gives every dot a place in the new shape. Both sides are ordered left to
 * right with some noise, so the crowd moves together instead of crossing
 * itself. Missing dots split off existing ones; spare dots share a place.
 */
function assign(dots: Dot[], points: Point[], width: number, spread: number, instant: boolean) {
  if (points.length === 0) {
    dots.length = 0;
    return;
  }
  const born = dots.length;
  while (dots.length < points.length) {
    const index = dots.length;
    const r = hash(index);
    const from = born ? dots[Math.floor(r * born)] : points[index];
    dots.push({ x: from.x, y: from.y, vx: 0, vy: 0, tx: from.x, ty: from.y, nextX: from.x, nextY: from.y, wait: 0, r });
  }
  const noise = width * 0.12;
  const order = <T extends Point>(list: T[], seed: number) =>
    list
      .map((item, index) => ({ item, key: item.x + hash(index + seed) * noise }))
      .sort((a, b) => a.key - b.key)
      .map(({ item }) => item);
  const places = order(points, 7919);
  order(dots, 104729).forEach((dot, index) => {
    const share = index / dots.length;
    // Multiplied before dividing: rounding `share` first would skip places and leave holes.
    const place = places[Math.floor((index * places.length) / dots.length)];
    dot.nextX = place.x;
    dot.nextY = place.y;
    dot.wait = instant ? 0 : (share * 0.7 + dot.r * 0.3) * spread;
    if (!instant) return;
    dot.x = dot.tx = place.x;
    dot.y = dot.ty = place.y;
    dot.vx = dot.vy = 0;
  });
}

/** Moves every dot by `dt` seconds. Returns whether any is still moving. */
function step(dots: Dot[], dt: number, duration: number, pointer: Point | null, radius: number) {
  const pace = 9.5 / Math.max(0.1, duration);
  let moving = false;
  for (const dot of dots) {
    if (dot.wait > 0) {
      dot.wait -= dt;
      moving = true;
    }
    if (dot.wait <= 0) {
      dot.tx = dot.nextX;
      dot.ty = dot.nextY;
    }
    // Dots differ a little in weight, so they never land in one block.
    const omega = pace * (0.85 + dot.r * 0.4);
    const pull = omega * omega;
    const dx = dot.tx - dot.x;
    const dy = dot.ty - dot.y;
    // Fades out near home, so dots curve on the way and land straight.
    const curve = Math.min(1, (Math.abs(dx) + Math.abs(dy)) / SWIRL_FADE);
    const swirl = (SWIRL + SWIRL_SPREAD * dot.r) * ((dot.r * 97) % 1 < 0.5 ? -1 : 1) * curve;
    let ax = pull * (dx - dy * swirl);
    let ay = pull * (dy + dx * swirl);
    if (pointer && radius > 0) {
      const awayX = dot.x - pointer.x;
      const awayY = dot.y - pointer.y;
      const distance = Math.hypot(awayX, awayY) || 0.01;
      if (distance < radius) {
        // Scaled by the pull home, so the hole is the same size at any duration.
        const force = (pull * PUSH * (radius - distance)) / distance;
        ax += awayX * force;
        ay += awayY * force;
      }
    }
    const drag = Math.exp(-2 * DAMPING * omega * dt);
    dot.vx = (dot.vx + ax * dt) * drag;
    dot.vy = (dot.vy + ay * dt) * drag;
    dot.x += dot.vx * dt;
    dot.y += dot.vy * dt;
    if (Math.abs(dot.vx) + Math.abs(dot.vy) > 1.5) moving = true;
    else if (!pointer && Math.abs(dx) + Math.abs(dy) > 0.3) moving = true;
  }
  return moving;
}

function paint(canvas: HTMLCanvasElement, dots: Dot[], size: number, color: string) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = color;
  const radius = size / 2;
  // One path and one fill for the whole crowd.
  ctx.beginPath();
  for (const dot of dots) {
    ctx.moveTo(dot.x + radius, dot.y);
    ctx.arc(dot.x, dot.y, radius, 0, TAU);
  }
  ctx.fill();
}

/**
 * A word or icon made of dots on a canvas. Changing the shape sends the dots
 * flying into the new one, and the pointer pushes them apart. The dots live
 * outside React, and the loop sleeps once they rest.
 */
export function ParticleMorph({
  shape,
  gap = 4,
  dotSize = gap * 0.75,
  duration = 0.9,
  scatterRadius = 48,
  onSettled,
  className,
}: ParticleMorphProps) {
  const reduce = useReducedMotion() ?? false;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dots = useRef<Dot[]>([]);
  const pointer = useRef<Point | null>(null);
  const box = useRef({ width: 0, height: 0 });
  const frame = useRef(0);
  const morphing = useRef(false);
  // An inline icon object is new on every render, so shapes compare by content.
  const shapeKey = typeof shape === "string" ? shape : JSON.stringify(shape);

  const live = useRef({ shape, gap, dotSize, duration, scatterRadius, onSettled, reduce });
  useLayoutEffect(() => {
    live.current = { shape, gap, dotSize, duration, scatterRadius, onSettled, reduce };
  });

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    if (canvas && box.current.width) {
      paint(canvas, dots.current, live.current.dotSize, getComputedStyle(canvas).color);
    }
  }, []);

  const wake = useCallback(() => {
    if (frame.current) return;
    let last = 0;
    const tick = (now: number) => {
      // A dropped frame slows the dots a little rather than making them jump.
      const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
      last = now;
      const { duration: seconds, scatterRadius: radius } = live.current;
      const moving = step(dots.current, dt, seconds, pointer.current, radius);
      if (!moving && !pointer.current) {
        for (const dot of dots.current) {
          dot.x = dot.tx;
          dot.y = dot.ty;
          dot.vx = dot.vy = 0;
        }
      }
      render();
      frame.current = moving ? requestAnimationFrame(tick) : 0;
      if (!moving && morphing.current) {
        morphing.current = false;
        live.current.onSettled?.();
      }
    };
    frame.current = requestAnimationFrame(tick);
  }, [render]);

  /** Reads the shape at the current size and sends the dots to it, or puts them there at once. */
  const form = useCallback(
    (instant: boolean) => {
      const canvas = canvasRef.current;
      const { width, height } = box.current;
      if (!canvas || !width || !height) return;
      const { shape: next, gap: pitch, duration: seconds } = live.current;
      const { fontFamily, fontWeight } = getComputedStyle(canvas);
      const points = sampleShape(next, width, height, pitch, `${fontWeight} {size}px ${fontFamily}`);
      assign(dots.current, points, width, seconds * SPREAD, instant);
      if (instant) render();
      else wake();
    },
    [render, wake],
  );

  // The dots follow the box: a new size re-forms the shape in place, before paint.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      box.current = { width, height };
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      form(true);
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [form]);

  // A web font that arrives late changes the word's outline.
  useEffect(() => {
    let mounted = true;
    if (document.fonts && document.fonts.status !== "loaded") {
      document.fonts.ready.then(() => {
        if (mounted && !morphing.current) form(true);
      });
    }
    return () => {
      mounted = false;
    };
  }, [form]);

  const formed = useRef(shapeKey);
  useEffect(() => {
    if (formed.current === shapeKey) return;
    formed.current = shapeKey;
    if (!live.current.reduce) {
      morphing.current = true;
      form(false);
      return;
    }
    form(true);
    canvasRef.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: REDUCED_MS, easing: EASE_OUT_CSS });
    live.current.onSettled?.();
  }, [shapeKey, form]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new pitch or dot size re-forms the shape in place
  useEffect(() => {
    form(true);
  }, [gap, dotSize, form]);

  // A canvas does not repaint itself when the theme changes its text colour.
  useEffect(() => {
    const observer = new MutationObserver(render);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    const onEnd = (event: TransitionEvent) => {
      const canvas = canvasRef.current;
      if (canvas && event.propertyName === "color" && event.target instanceof Node && event.target.contains(canvas)) render();
    };
    document.addEventListener("transitionend", onEnd);
    return () => {
      observer.disconnect();
      document.removeEventListener("transitionend", onEnd);
    };
  }, [render]);

  const active = !reduce && scatterRadius > 0;
  const track = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!active) return;
    pointer.current = { x: event.nativeEvent.offsetX, y: event.nativeEvent.offsetY };
    wake();
  };
  const release = () => {
    if (!pointer.current) return;
    pointer.current = null;
    wake();
  };
  const burst = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!active) return;
    track(event);
    const { offsetX, offsetY } = event.nativeEvent;
    const reach = scatterRadius * BURST_REACH;
    for (const dot of dots.current) {
      const dx = dot.x - offsetX;
      const dy = dot.y - offsetY;
      const distance = Math.hypot(dx, dy) || 0.01;
      if (distance > reach) continue;
      const speed = (BURST_SPEED * (1 - distance / reach) * (0.6 + dot.r * 0.8)) / distance;
      dot.vx += dx * speed;
      dot.vy += dy * speed;
    }
  };

  return (
    <div className={cn("relative h-40 w-full font-bold text-foreground", className)}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={typeof shape === "string" ? shape : shape.label}
        onPointerMove={track}
        onPointerDown={burst}
        onPointerLeave={release}
        onPointerCancel={release}
        onPointerUp={(event) => {
          // A finger that lifts is gone; a mouse is still there.
          if (event.pointerType !== "mouse") release();
        }}
        // Sideways drags scatter the dots while vertical ones still scroll the page.
        className="absolute inset-0 size-full touch-pan-y"
      />
    </div>
  );
}
