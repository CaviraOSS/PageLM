'use client';

import { useEffect, useRef } from 'react';

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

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

    const duration = reduce ? 1 : 1400;
    const started = performance.now();

    const complete = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('pointerdown', complete);
      window.removeEventListener('keydown', complete);
      window.removeEventListener('wheel', complete, true);
      onDone();
    };

    const draw = (now: number) => {
      if (done) return;
      const elapsed = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - elapsed, 3);
      const wave = eased * 1.45 - 0.22;
      const cell = 6;

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#000000';

      for (let gy = 0; gy * cell < height; gy++) {
        const y = gy * cell;
        const ny = (y + cell / 2) / height;
        for (let gx = 0; gx * cell < width; gx++) {
          const x = gx * cell;
          const nx = (x + cell / 2) / width;
          const d = nx * 0.68 + ny * 0.32;
          const reveal = wave - d;
          const grain = (BAYER[gy & 3][gx & 3] + 0.5) / 16;
          const edge = (grain - 0.5) * 0.14;

          if (reveal < -0.14) {
            ctx.fillRect(x, y, cell, cell);
            continue;
          }
          if (reveal < 0.14) {
            if (reveal < edge) {
              ctx.fillRect(x, y, cell, cell);
              continue;
            }
            const seed = Math.abs(Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453) % 1;
            const glow = Math.max(0, 1 - Math.abs(reveal) / 0.14);
            const alpha = (0.18 + seed * 0.62) * glow;
            const size = seed > 0.82 ? 3 : 2;
            ctx.fillStyle = `rgba(226, 229, 240, ${alpha.toFixed(3)})`;
            ctx.fillRect(x + ((gx + gy) & 1 ? 1 : 2), y - seed * reveal * 18, size, size);
            ctx.fillStyle = '#000000';
            continue;
          }
          if (reveal < 0.22) {
            const seed = Math.abs(Math.sin(gx * 4.1414 + gy * 9.733) * 12345.6789) % 1;
            if (seed > 0.78) {
              const alpha = (1 - (reveal - 0.14) / 0.08) * 0.35;
              ctx.fillStyle = `rgba(200, 208, 232, ${alpha.toFixed(3)})`;
              ctx.fillRect(x + 2, y + 2 - reveal * 22, 2, 2);
            }
          }
        }
      }

      if (elapsed >= 1) {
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
