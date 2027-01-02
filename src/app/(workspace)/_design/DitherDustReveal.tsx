'use client';

import { useEffect, useRef } from 'react';

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

const FILL_MS = 2600;
const FADE_MS = 420;
const CELL = 6;

export default function DitherDustReveal({ reduce, onDone }: { reduce: boolean; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const node = canvas.current;
    const finish = () => onDone();
    if (!node || reduce) {
      finish();
      return;
    }
    const ctx = node.getContext('2d');
    if (!ctx) {
      finish();
      return;
    }

    let done = false;
    let frame = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    node.width = Math.round(width * dpr);
    node.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const started = performance.now();
    let lastDraw = -1;

    const complete = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('pointerdown', complete);
      window.removeEventListener('keydown', complete);
      window.removeEventListener('wheel', complete, true);
      onDone();
    };

    const paint = (fill: number) => {
      const eased = fill * fill * (3 - 2 * fill);
      const wave = eased * 1.75 - 0.25;

      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);

      for (let gy = 0; gy * CELL < height; gy++) {
        const y = gy * CELL;
        const ny = (y + CELL / 2) / height;
        for (let gx = 0; gx * CELL < width; gx++) {
          const x = gx * CELL;
          const nx = (x + CELL / 2) / width;
          const d = nx * 0.68 + ny * 0.32;
          const reveal = wave - d;
          if (reveal <= 0) continue;

          const grain = (BAYER[gy & 3][gx & 3] + 0.5) / 16;
          const seed = Math.abs(Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453) % 1;

          if (reveal < 0.18) {
            const glow = 1 - reveal / 0.18;
            if (seed > 0.78) {
              const alpha = (0.3 + seed * 0.5) * glow;
              const size = seed > 0.9 ? 3 : 2;
              ctx.globalAlpha = alpha;
              ctx.fillStyle = '#e2e5f0';
              ctx.fillRect(x + ((gx + gy) & 1 ? 1 : 2), y - seed * reveal * 26, size, size);
            }
          }

          const settle = Math.min(1, reveal / 0.45);
          const density = settle * (0.24 + seed * 0.3);
          if (grain < density) {
            ctx.globalAlpha = 0.06 + seed * 0.16 * settle;
            ctx.fillStyle = '#c8d0e8';
            ctx.fillRect(x, y, CELL, CELL);
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    const draw = (now: number) => {
      if (done) return;
      const elapsed = now - started;

      if (elapsed < FILL_MS + 40) {
        const fill = Math.min(1, elapsed / FILL_MS);
        const step = Math.round(fill * 90);
        if (step !== lastDraw) {
          lastDraw = step;
          paint(fill);
        }
      }

      if (elapsed >= FILL_MS) {
        const fade = Math.min(1, (elapsed - FILL_MS) / FADE_MS);
        node.style.opacity = String(1 - fade);
      }

      if (elapsed >= FILL_MS + FADE_MS) {
        complete();
        return;
      }
      frame = requestAnimationFrame(draw);
    };

    frame = requestAnimationFrame(draw);
    window.addEventListener('pointerdown', complete, { passive: true });
    window.addEventListener('keydown', complete);
    window.addEventListener('wheel', complete, { passive: true, capture: true });

    return () => {
      done = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('pointerdown', complete);
      window.removeEventListener('keydown', complete);
      window.removeEventListener('wheel', complete, true);
    };
  }, [reduce, onDone]);

  if (reduce) return null;
  return <canvas ref={canvas} className="lm-dust-reveal" aria-hidden="true" />;
}
