'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import type { BackgroundMode } from './background-mode';
import { bayerThreshold, clamp01 } from './dither';

type DitherLayerProps = {
  mode: BackgroundMode;
  color: string;
  intensity: number;
  lite: boolean;
};

const ACCENTS: Record<string, [number, number, number]> = {
  blue: [87, 131, 255],
  silver: [185, 187, 199],
  amber: [235, 157, 72],
  violet: [158, 113, 240],
  emerald: [52, 199, 123],
  rose: [232, 93, 130],
};

// Edge-weighted luminance field. The middle of the page stays clear so text is
// never sitting on a veil of dots; density gathers at the corners and along a
// soft arc that gives the pattern depth without becoming a wash.
function amoledField(nx: number, ny: number) {
  const top = Math.exp(-(((nx - 1.02) ** 2) / 0.2) - (((ny + 0.06) ** 2) / 0.42));
  const bottom = Math.exp(-(((nx + 0.04) ** 2) / 0.24) - (((ny - 1.08) ** 2) / 0.26));
  const arc = Math.exp(-((ny - (0.96 - 0.55 * nx * nx)) ** 2) / 0.02) * 0.34 * clamp01(0.25 + nx * 0.9);
  const raw = clamp01((((nx - 0.5) ** 2) * 2.1 + ((ny - 0.46) ** 2) * 1.5 - 0.05) / 0.3);
  const centre = raw * raw * (3 - 2 * raw);
  return clamp01((top * 0.72 + bottom * 0.6 + arc) * (0.16 + centre * 0.84));
}

function warmField(nx: number, ny: number) {
  const sweep = Math.exp(-(((ny - (0.16 + 0.7 * nx)) ** 2) / 0.09)) * 0.55;
  const corner = Math.exp(-(((nx - 1.04) ** 2 + (ny + 0.08) ** 2) / 0.3)) * 0.8;
  const floor = Math.exp(-(((nx - 0.06) ** 2 + (ny - 1.06) ** 2) / 0.34)) * 0.5;
  const raw = clamp01((((nx - 0.5) ** 2) * 2.2 + ((ny - 0.48) ** 2) * 1.4 - 0.04) / 0.34);
  const centre = raw * raw * (3 - 2 * raw);
  return clamp01((sweep + corner + floor) * (0.2 + centre * 0.8));
}

export default function DitherLayer({ mode, color, intensity, lite }: DitherLayerProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;

    const accent = ACCENTS[color] ?? ACCENTS.blue;
    const strength = Math.max(0, Math.min(100, intensity)) / 100;
    const cell = lite ? 4 : 2;
    let frame = 0;

    const paint = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height) return;
      const cols = Math.max(1, Math.ceil(width / cell));
      const rows = Math.max(1, Math.ceil(height / cell));
      if (canvas.width !== cols || canvas.height !== rows) {
        canvas.width = cols;
        canvas.height = rows;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const image = ctx.createImageData(cols, rows);
      const pixels = image.data;
      const warm = mode === 'dither';
      const base = warm ? [10, 8, 7] : [0, 0, 0];
      const dot = warm ? [238, 206, 166] : accent;
      const floorAlpha = warm ? 0.16 * strength : 0;
      const peakAlpha = (warm ? 0.52 : 0.42) * strength;
      // A finer secondary lattice keeps the pattern from reading as a single
      // flat screen: every other dot is half weight.
      for (let y = 0; y < rows; y++) {
        const ny = y / rows;
        for (let x = 0; x < cols; x++) {
          const nx = x / cols;
          const density = (warm ? warmField(nx, ny) : amoledField(nx, ny)) * strength;
          const threshold = bayerThreshold(x, y);
          const index = (y * cols + x) * 4;
          const lit = density > threshold;
          const weight = (x + y) & 1 ? 0.72 : 1;
          if (lit) {
            const alpha = clamp01(floorAlpha + (density - threshold) * peakAlpha * 2.6 * weight);
            pixels[index] = dot[0];
            pixels[index + 1] = dot[1];
            pixels[index + 2] = dot[2];
            pixels[index + 3] = Math.round(clamp01(alpha) * 255);
          } else if (base[0] || base[1] || base[2]) {
            pixels[index] = base[0];
            pixels[index + 1] = base[1];
            pixels[index + 2] = base[2];
            pixels[index + 3] = 255;
          }
        }
      }
      ctx.putImageData(image, 0, 0);
    };

    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(paint);
    };

    paint();
    const observer = new ResizeObserver(schedule);
    observer.observe(host);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [mode, color, intensity, lite]);

  return <canvas ref={ref} className="dither-layer" data-dither={mode} aria-hidden="true" />;
}
