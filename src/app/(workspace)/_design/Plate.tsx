'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { plateById, type PlateId } from './art';
import './plate.css';

/**
 * The engraved plates behind PageLM.
 *
 * Each artwork is ordered-dithered in canvas against a lamplight mask: brightness
 * is concentrated around the plate's focal subject and dissolved into pure black
 * toward the edges, so dots read as a lit engraving instead of a screen-wide veil.
 * The heavy pass runs only on load, resize and palette changes; ambience comes
 * from cheap CSS layers (glow, mist, grain, parallax).
 */

export type PlateFinish = 'dither' | 'dither-amoled';

const BAYER_8 = [
  0, 32, 8, 40, 2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37,
  63, 31, 55, 23, 61, 29, 53, 21,
];

type LuminanceMap = { data: Float32Array; width: number; height: number };

const luminanceCache = new Map<string, Promise<LuminanceMap>>();

function loadLuminance(src: string) {
  let pending = luminanceCache.get(src);
  if (!pending) {
    pending = new Promise<LuminanceMap>((resolve, reject) => {
      const image = new Image();
      image.decoding = 'async';
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        const width = 420;
        const height = Math.max(1, Math.round((image.height / image.width) * width));
        const offscreen = document.createElement('canvas');
        offscreen.width = width;
        offscreen.height = height;
        const context = offscreen.getContext('2d', { willReadFrequently: true });
        if (!context) { reject(new Error('canvas unavailable')); return; }
        context.drawImage(image, 0, 0, width, height);
        const { data } = context.getImageData(0, 0, width, height);
        const luminance = new Float32Array(width * height);
        for (let index = 0, pixel = 0; index < luminance.length; index++, pixel += 4) {
          const value = (0.2126 * data[pixel] + 0.7152 * data[pixel + 1] + 0.0722 * data[pixel + 2]) / 255;
          luminance[index] = Math.pow(value, 0.82);
        }
        resolve({ data: luminance, width, height });
      };
      image.onerror = () => reject(new Error('plate failed to load'));
      image.src = src;
    });
    luminanceCache.set(src, pending);
  }
  return pending;
}

const clamp = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);
const smooth = (edge0: number, edge1: number, value: number) => {
  const t = clamp((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};
const hash = (x: number, y: number) => {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
};

type RGB = readonly [number, number, number];

function mix(from: RGB, to: RGB, amount: number): RGB {
  return [
    Math.round(from[0] + (to[0] - from[0]) * amount),
    Math.round(from[1] + (to[1] - from[1]) * amount),
    Math.round(from[2] + (to[2] - from[2]) * amount),
  ];
}

export type PlateProps = {
  plate: PlateId;
  finish?: PlateFinish;
  accent?: string;
  intensity?: number;
  motion?: boolean;
  lite?: boolean;
  /** Static, small rendering for pickers and covers. */
  thumb?: boolean;
  /** Mute the plate for surfaces where text must dominate. */
  quiet?: boolean;
  className?: string;
};

function hexToRgb(hex: string): RGB {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return [232, 165, 70];
  const value = parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export default function Plate({
  plate,
  finish = 'dither',
  accent = '#E8A646',
  intensity = 80,
  motion = true,
  lite = false,
  thumb = false,
  quiet = false,
  className = '',
}: PlateProps) {
  const meta = plateById[plate];
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const frame = host.current;
    if (!element || !frame) return;
    let cancelled = false;
    let raf = 0;

    const paint = async () => {
      try {
        const luminance = await loadLuminance(meta.src);
        if (cancelled) return;
        const { width, height } = luminance;
        const targetWidth = Math.max(1, frame.clientWidth);
        const targetHeight = Math.max(1, frame.clientHeight);
        if (!targetWidth || !targetHeight) return;

        const css = getComputedStyle(frame);
        const accentHex = css.getPropertyValue('--lm-ember').trim() || accent;
        const ember = hexToRgb(accentHex);
        const strength = clamp((Number.isFinite(intensity) ? intensity : 80) / 100) * (quiet ? 0.78 : 1.08);
        const reach = thumb ? 0.15 : 0.3;

        // Visible dot size in CSS pixels. Retina screens get finer dots.
        const cell = thumb ? 1.5 : lite ? 3 : 2;
        const cols = Math.max(1, Math.ceil(targetWidth / cell));
        const rows = Math.max(1, Math.ceil(targetHeight / cell));
        if (element.width !== cols || element.height !== rows) {
          element.width = cols;
          element.height = rows;
        }
        const context = element.getContext('2d');
        if (!context) return;

        // Cover-fit the artwork into the canvas.
        const canvasRatio = cols / rows;
        const imageRatio = width / height;
        const cropW = canvasRatio > imageRatio ? width : height * canvasRatio;
        const cropH = canvasRatio > imageRatio ? width / canvasRatio : height;
        const offsetX = (width - cropW) / 2;
        const offsetY = (height - cropH) / 2;

        const ivory: RGB = finish === 'dither' ? [244, 235, 214] : [232, 236, 242];
        const lowInk: RGB = finish === 'dither' ? mix(ember, [16, 12, 8], 0.58) : mix(ember, [6, 8, 12], 0.62);
        const data = context.createImageData(cols, rows);
        const pixels = data.data;
        const focal = meta.focus;

        for (let y = 0; y < rows; y++) {
          const ny = (y + 0.5) / rows;
          for (let x = 0; x < cols; x++) {
            const nx = (x + 0.5) / cols;
            const sx = offsetX + nx * cropW;
            const sy = offsetY + ny * cropH;
            const iy = Math.min(height - 1, Math.max(0, Math.floor(sy)));
            const ix = Math.min(width - 1, Math.max(0, Math.floor(sx)));
            const lum = luminance.data[iy * width + ix];

            // Lamplight mask: gathered around the subject, gone at the edges.
            const ex = (nx - focal.x) / focal.rx;
            const ey = (ny - focal.y) / focal.ry;
            const ellipse = 1 - Math.sqrt(ex * ex + ey * ey);
            const focus = smooth(-0.32, 0.58, ellipse);
            const edge = smooth(0, reach, nx) * smooth(1, 1 - reach, nx) * smooth(0, reach * 0.6, ny) * smooth(1, 1 - reach * 0.9, ny);
            const floorFade = 1 - 0.5 * smooth(0.58, 1.08, ny);
            const mask = focus * edge * floorFade;

            const density = clamp(lum * mask * strength);
            const threshold = (BAYER_8[(y & 7) * 8 + (x & 7)] + 0.5) / 64;
            const jitter = (hash(x, y) - 0.5) * 0.09;
            const lit = density + jitter > threshold;

            const index = (y * cols + x) * 4;
            if (!lit) continue;
            const ink = mix(lowInk, ivory, smooth(0.22, 0.86, lum));
            const presence = smooth(0, 0.22, density - threshold + jitter);
            pixels[index] = ink[0];
            pixels[index + 1] = ink[1];
            pixels[index + 2] = ink[2];
            pixels[index + 3] = Math.round(255 * clamp(0.32 + presence * 0.68));
          }
        }
        context.putImageData(data, 0, 0);
      } catch {
        // A missing plate degrades to the CSS lamplight glow alone.
      }
    };

    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { void paint(); });
    };

    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(frame);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [meta.src, plate, finish, accent, intensity, lite, thumb, quiet]);

  // Cursor parallax: only on pointer-capable, motion-friendly, non-thumb plates.
  useEffect(() => {
    const frame = host.current;
    if (!frame || thumb || lite || !motion) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!window.matchMedia('(pointer: fine)').matches) return;
    let raf = 0;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    const step = () => {
      currentX += (targetX - currentX) * 0.06;
      currentY += (targetY - currentY) * 0.06;
      frame.style.setProperty('--mx', currentX.toFixed(4));
      frame.style.setProperty('--my', currentY.toFixed(4));
      if (Math.abs(targetX - currentX) > 0.002 || Math.abs(targetY - currentY) > 0.002) {
        raf = requestAnimationFrame(step);
      } else {
        raf = 0;
      }
    };
    const onMove = (event: PointerEvent) => {
      targetX = (event.clientX / window.innerWidth - 0.5) * 2;
      targetY = (event.clientY / window.innerHeight - 0.5) * 2;
      if (!raf) raf = requestAnimationFrame(step);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(raf);
    };
  }, [thumb, lite, motion, plate]);

  const style = {
    '--lm-plate-fx': `${Math.round(meta.focus.x * 100)}%`,
    '--lm-plate-fy': `${Math.round(meta.focus.y * 100)}%`,
  } as CSSProperties;

  return (
    <div
      ref={host}
      className={`lm-plate${thumb ? ' lm-plate--thumb' : ''}${quiet ? ' lm-plate--quiet' : ''}${motion && !thumb && !lite ? ' lm-plate--alive' : ''} ${className}`.trim()}
      data-finish={finish}
      data-plate={plate}
      style={style}
      aria-hidden="true"
    >
      <div className="lm-plate__lamplight" />
      <canvas ref={canvas} className="lm-plate__dots" />
      <div className="lm-plate__mist lm-plate__mist--a" />
      <div className="lm-plate__mist lm-plate__mist--b" />
      <div className="lm-plate__grain" />
      <div className="lm-plate__vignette" />
    </div>
  );
}
