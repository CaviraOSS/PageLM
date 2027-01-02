"use client";

import { useMemo } from "react";
import { dot, drawMix, fibonacciSphere, project, rotate, useDotCanvas, useStateMix, voiceLevel, type LoaderState } from "../lib/dots";
import { cn } from "../lib/utils";

export type ThinkingSphereProps = {
  /** Size in px. */
  size?: number;
  /** Number of dots on the sphere. */
  dots?: number;
  /** What the agent is doing. Leave it out for the plain think: a wave of light rolling pole to pole. */
  state?: LoaderState;
  className?: string;
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** A slowly turning sphere of dots with a wave of light rolling across it: thinking. */
export function ThinkingSphere({ size = 32, dots = 140, state, className }: ThinkingSphereProps) {
  const mix = useStateMix<LoaderState>(state, "thinking");
  const points = useMemo(() => fibonacciSphere(dots), [dots]);

  const ref = useDotCanvas(
    ({ ctx, time, delta, size: s, ink }) => {
      const r = Math.max(0.6, s / 48);
      const shade = (depth: number, lit: number) => (0.18 + depth * 0.55) * (0.55 + lit * 0.9);

      drawMix(ctx, mix(delta), (mode) => {
        if (mode === "thinking") return think();

        if (mode === "listening") {
          // Rings of light close in from the rim to the centre, and the sphere draws in a touch with the voice
          const v = voiceLevel(time);
          const shrink = 1 - v * 0.08;
          const wave = 1 - ((time * 0.7) % 1);
          for (const p of points) {
            const q = rotate([p[0] * shrink, p[1] * shrink, p[2] * shrink], 0.35, time * 0.3);
            const { x, y, depth, scale } = project(q, s);
            const lit = Math.exp(-(((Math.hypot(q[0], q[1]) - wave) * 4.5) ** 2)) * (0.3 + 0.7 * v);
            dot(ctx, x, y, r * scale * (0.75 + lit * 0.45), ink, shade(depth, lit));
          }
        } else if (mode === "searching") {
          // A spot of light roams the surface, looking around, while the sphere turns a little quicker
          const az = time * 1.7 + Math.sin(time * 0.6) * 1.2;
          const el = Math.sin(time * 1.1) * 0.7;
          const sx = Math.cos(el) * Math.sin(az);
          const sy = Math.sin(el);
          const sz = Math.cos(el) * Math.cos(az) * 0.6 + 0.4;
          const len = Math.hypot(sx, sy, sz);
          for (const p of points) {
            const q = rotate(p, 0.35, time * 0.8);
            const { x, y, depth, scale } = project(q, s);
            const lit = clamp01(((q[0] * sx + q[1] * sy + q[2] * sz) / len - 0.72) / 0.28) ** 1.5;
            dot(ctx, x, y, r * scale * (0.75 + lit * 0.45), ink, shade(depth, lit));
          }
        } else if (mode === "creating") {
          // The dots are wound on along the spiral, top to bottom, each popping in; a light runs down the finished
          // sphere, then it clears and starts again
          const length = 4.2;
          const t = (time % length) / length;
          const built = (t / 0.68) * points.length;
          const fade = t > 0.86 ? 1 - (t - 0.86) / 0.14 : 1;
          const glint = t > 0.68 && t < 0.86 ? 1 - ((t - 0.68) / 0.18) * 2.4 : -9;
          points.forEach((p, i) => {
            const k = clamp01((built - i) / 6);
            if (k <= 0) return;
            const pop = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.6 : 1;
            const { x, y, depth, scale } = project(rotate(p, 0.35, time * 0.5), s);
            const lit = Math.exp(-(((p[1] - glint) * 4) ** 2)) + (k < 1 ? 0.5 : 0);
            dot(ctx, x, y, r * scale * (0.75 + lit * 0.45) * pop, ink, shade(depth, lit) * fade);
          });
        } else {
          // Speaking: ripples run out from the point facing you and push the surface outward with the voice
          const v = voiceLevel(time);
          for (const p of points) {
            const q = rotate(p, 0.35, time * 0.4);
            const angle = Math.acos(Math.max(-1, Math.min(1, q[2])));
            const ripple = Math.max(0, Math.sin(angle * 3 - time * 6)) * v;
            const push = 1 + ripple * 0.09 + v * 0.03;
            const { x, y, depth, scale } = project([q[0] * push, q[1] * push, q[2] * push], s);
            dot(ctx, x, y, r * scale * (0.75 + ripple * 0.45), ink, shade(depth, ripple));
          }
        }
      });

      function think() {
        const yaw = time * 0.5;
        const pitch = 0.35 + Math.sin(time * 0.3) * 0.15;
        // A band of light sweeps pole to pole, like a thought crossing the surface
        const wave = Math.sin(time * 1.6);

        for (const p of points) {
          const q = rotate(p, pitch, yaw);
          const { x, y, depth, scale } = project(q, s);
          const lit = Math.exp(-((p[1] - wave) ** 2) * 9);
          const alpha = (0.18 + depth * 0.55) * (0.55 + lit * 0.9);
          dot(ctx, x, y, r * scale * (0.75 + lit * 0.45), ink, alpha);
        }
      }
    },
    { redrawKey: state },
  );

  return <canvas ref={ref} aria-hidden className={cn("orb-canvas", className)} style={{ width: size, height: size }} />;
}
