'use client';

import { useEffect, useRef } from 'react';
import { PenTool } from 'lucide-react';
import { plateById, type PlateId } from './art';
import { shortSourceKey } from './custom-background';
import './plate.css';

/**
 * The engraved plates behind PageLM.
 *
 * Each artwork is ordered-dithered once into a small offscreen canvas against a
 * lamplight mask, cached by artwork / finish / ink / size bucket, and blitted to
 * the visible canvas. Sizing is quantised to 64px bands so resizing rarely
 * re-renders. The glow, dots and edge fade are all baked into that one canvas,
 * so the plate is a single composited layer with no blur filters and no
 * per-frame JavaScript.
 */

export type PlateFinish = 'dither' | 'dither-amoled' | 'color-dither' | 'full-color';

// Thresholds in [0, 1): (Bayer value + 0.5) / 64.
export const BAYER = new Float32Array(64);
{
  const matrix = [
    0, 32, 8, 40, 2, 34, 10, 42,
    48, 16, 56, 24, 50, 18, 58, 26,
    12, 44, 4, 36, 14, 46, 6, 38,
    60, 28, 52, 20, 62, 30, 54, 22,
    3, 35, 11, 43, 1, 33, 9, 41,
    51, 19, 59, 27, 49, 17, 57, 25,
    15, 47, 7, 39, 13, 45, 5, 37,
    63, 31, 55, 23, 61, 29, 53, 21,
  ];
  for (let index = 0; index < 64; index++) BAYER[index] = (matrix[index] + 0.5) / 64;
}

// Periodic grain jitter, ±0.045, built once so the render loop never hashes.
export const JITTER = new Float32Array(64 * 64);
for (let y = 0; y < 64; y++) {
  for (let x = 0; x < 64; x++) {
    let n = (x * 374761393 + y * 668265263) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    n = n ^ (n >>> 16);
    JITTER[y * 64 + x] = ((n >>> 0) % 1024) / 1024 * 0.09 - 0.045;
  }
}

type RGB = [number, number, number];
export type LuminanceMap = { data: Float32Array; colors: Uint8ClampedArray; width: number; height: number };

const luminanceCache = new Map<string, Promise<LuminanceMap>>();
const artCache = new Map<string, HTMLCanvasElement>();
const ART_CACHE_LIMIT = 28;

export function loadLuminance(src: string) {
  let pending = luminanceCache.get(src);
  if (!pending) {
    pending = new Promise<LuminanceMap>((resolve, reject) => {
      const image = new Image();
      image.decoding = 'async';
      image.crossOrigin = 'anonymous';
      image.onload = () => {
        const width = 480;
        const height = Math.max(1, Math.round((image.height / image.width) * width));
        const offscreen = document.createElement('canvas');
        offscreen.width = width;
        offscreen.height = height;
        const context = offscreen.getContext('2d', { willReadFrequently: true });
        if (!context) { reject(new Error('canvas unavailable')); return; }
        context.drawImage(image, 0, 0, width, height);
        const { data } = context.getImageData(0, 0, width, height);
        const luminance = new Float32Array(width * height);
        const colors = new Uint8ClampedArray(width * height * 3);
        for (let index = 0, pixel = 0; index < luminance.length; index++, pixel += 4) {
          const red = data[pixel];
          const green = data[pixel + 1];
          const blue = data[pixel + 2];
          const value = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
          luminance[index] = Math.pow(value, 0.82);
          const colorOffset = index * 3;
          colors[colorOffset] = red;
          colors[colorOffset + 1] = green;
          colors[colorOffset + 2] = blue;
        }
        resolve({ data: luminance, colors, width, height });
      };
      image.onerror = () => reject(new Error('plate failed to load'));
      image.src = src;
    });
    luminanceCache.set(src, pending);
  }
  return pending;
}

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);
const smooth = (edge0: number, edge1: number, value: number) => {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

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
  /** Exact frame crop without edge fade (used inside Image Compare). */
  exact?: boolean;
  showPen?: boolean;
  /** Optional user-uploaded background image data URL. */
  customSrc?: string | null;
  className?: string;
};

function hexToRgb(hex: string): RGB {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return [232, 165, 70];
  const value = parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function renderArt(
  lum: LuminanceMap,
  cols: number,
  rows: number,
  finish: PlateFinish,
  ember: RGB,
  strength: number,
  reach: number,
  focal: { x: number; y: number; rx: number; ry: number },
): HTMLCanvasElement | null {
  const art = document.createElement('canvas');
  art.width = cols;
  art.height = rows;
  const context = art.getContext('2d');
  if (!context) return null;
  const image = context.createImageData(cols, rows);
  const pixels = image.data;

  const shadowInk: RGB = finish === 'dither-amoled' ? [4, 7, 11] : [14, 12, 8];
  const { data, colors, width: sourceWidth, height: sourceHeight } = lum;
  const canvasRatio = cols / rows;
  const imageRatio = sourceWidth / sourceHeight;
  const cropW = canvasRatio > imageRatio ? sourceWidth : sourceHeight * canvasRatio;
  const cropH = canvasRatio > imageRatio ? sourceWidth / canvasRatio : sourceHeight;
  const offsetX = (sourceWidth - cropW) / 2;
  const offsetY = (sourceHeight - cropH) / 2;

  const srcX = new Int32Array(cols);
  const colEdge = new Float32Array(cols);
  const ex2 = new Float32Array(cols);
  for (let x = 0; x < cols; x++) {
    const nx = (x + 0.5) / cols;
    srcX[x] = Math.min(sourceWidth - 1, Math.max(0, Math.floor(offsetX + nx * cropW)));
    colEdge[x] = smooth(0, reach, nx) * smooth(1, 1 - reach, nx);
    const ex = (nx - focal.x) / focal.rx;
    ex2[x] = ex * ex;
  }
  const srcY = new Int32Array(rows);
  const rowMask = new Float32Array(rows);
  const ey2 = new Float32Array(rows);
  for (let y = 0; y < rows; y++) {
    const ny = (y + 0.5) / rows;
    srcY[y] = Math.min(sourceHeight - 1, Math.max(0, Math.floor(offsetY + ny * cropH))) * sourceWidth;
    const edge = smooth(0, reach * 0.6, ny) * smooth(1, 1 - reach * 0.9, ny);
    rowMask[y] = edge * (1 - 0.5 * smooth(0.58, 1.08, ny));
    const ey = (ny - focal.y) / focal.ry;
    ey2[y] = ey * ey;
  }

  // The plate is one self-contained layer: lamplight halo, halftone dots and
  // edge fade are all written into these pixels, so nothing else is stacked on top.
  const halo: RGB = [ember[0] * 0.68 + 4, ember[1] * 0.68 + 3, ember[2] * 0.68 + 2];
  const haloGain = 0.13 * strength * 255;

  let pixel = 0;
  for (let y = 0; y < rows; y++) {
    const sourceRow = srcY[y];
    const ey = ey2[y];
    const mask = rowMask[y] * strength;
    const bayerRow = (y & 7) * 8;
    const jitterRow = (y & 63) * 64;
    const haloRow = rowMask[y] * haloGain;
    for (let x = 0; x < cols; x++) {
      const lumValue = data[sourceRow + srcX[x]];
      // Lamplight mask: gathered around the subject, gone at the edges.
      const ellipse = 1 - Math.sqrt(ex2[x] + ey);
      const focus = smooth(-0.62, 0.44, ellipse);
      const edge = colEdge[x];
      const glow = smooth(-0.24, 0.46, ellipse) * edge * haloRow;
      if (glow > 0.5) {
        pixels[pixel] = halo[0];
        pixels[pixel + 1] = halo[1];
        pixels[pixel + 2] = halo[2];
        pixels[pixel + 3] = glow;
      }

      const density = clamp01(lumValue * focus * edge * mask);
      const threshold = BAYER[bayerRow + (x & 7)];
      const lit = density + JITTER[jitterRow + (x & 63)];

      if (lit > threshold) {
        let tone = (lumValue - 0.22) / 0.64;
        tone = tone < 0 ? 0 : tone > 1 ? 1 : tone;
        tone = tone * tone * (3 - 2 * tone);
        const sourcePixel = (sourceRow + srcX[x]) * 3;
        const colorLift = 0.64 + tone * 0.62;
        const tint = 0.012 + glow * 0.0004;
        for (let channel = 0; channel < 3; channel++) {
          const natural = colors[sourcePixel + channel] * colorLift;
          pixels[pixel + channel] = Math.min(255, shadowInk[channel] + (natural - shadowInk[channel]) * 0.88 + (ember[channel] - natural) * tint);
        }
        const presence = clamp01((lit - threshold) / 0.22);
        pixels[pixel + 3] = 82 + presence * 173;
      }
      pixel += 4;
    }
  }

  context.putImageData(image, 0, 0);
  return art;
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
  exact = false,
  showPen = false,
  customSrc = null,
  className = '',
}: PlateProps) {
  const meta = plateById[plate];
  const source = customSrc || meta.src;
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const frame = host.current;
    if (!element || !frame) return;
    let cancelled = false;
    let raf = 0;
    let idle = 0;

    const paint = () => {
      const width = frame.clientWidth;
      const height = frame.clientHeight;
      if (!width || !height) return;

      const css = getComputedStyle(frame);
      const accentHex = accent || css.getPropertyValue('--lm-bg-ink').trim() || css.getPropertyValue('--lm-ember').trim() || '#E8A646';
      const ember = hexToRgb(accentHex);
      const strength = clamp01((Number.isFinite(intensity) ? intensity : 80) / 100) * (quiet ? 0.78 : 1.08);
      const reach = exact ? 0.02 : thumb ? 0.15 : 0.3;

      // Dot size in CSS pixels, with resolution capped so huge screens stay cheap.
      const cell = exact ? 2 : thumb ? 2 : lite ? 3 : 2;
      const cap = exact ? 340 : thumb ? 150 : 620;
      const bandWidth = exact ? Math.max(48, Math.round(width)) : Math.max(48, Math.round(width / 64) * 64);
      const bandHeight = exact ? Math.max(48, Math.round(height)) : Math.max(48, Math.round(height / 64) * 64);
      const scale = Math.max(cell, bandWidth / cap);
      const cols = Math.max(8, Math.round(bandWidth / scale));
      const rows = Math.max(8, Math.round(bandHeight / scale));

      const key = `${shortSourceKey(source)}|${finish}|${accentHex}|${Math.round(strength * 100)}|${exact ? 'e' : thumb ? 1 : 0}|${cols}x${rows}`;
      const show = (art: HTMLCanvasElement) => {
        if (cancelled) return;
        if (element.width !== art.width || element.height !== art.height) {
          element.width = art.width;
          element.height = art.height;
        }
        const context = element.getContext('2d');
        if (!context) return;
        context.imageSmoothingEnabled = false;
        context.clearRect(0, 0, element.width, element.height);
        context.drawImage(art, 0, 0);
        element.dataset.ready = '1';
      };

      const cached = artCache.get(key);
      if (cached) { show(cached); return; }

      void loadLuminance(source).then(lum => {
        if (cancelled) return;
        const focus = customSrc ? { x: 0.68, y: 0.48, rx: 0.56, ry: 0.64 } : meta.focus;
        const art = renderArt(lum, cols, rows, finish, ember, strength, reach, focus);
        if (!art) return;
        if (artCache.size >= ART_CACHE_LIMIT) {
          const oldest = artCache.keys().next().value;
          if (oldest) artCache.delete(oldest);
        }
        artCache.set(key, art);
        show(art);
      }).catch(() => {
        // A missing plate degrades to the CSS lamplight glow alone.
      });
    };

    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const run = () => { idle = 0; paint(); };
        if ('requestIdleCallback' in window && !thumb) {
          idle = window.requestIdleCallback(run, { timeout: 260 });
        } else {
          run();
        }
      });
    };

    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(frame);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      if (idle && 'cancelIdleCallback' in window) window.cancelIdleCallback(idle);
      observer.disconnect();
    };
  }, [meta, plate, source, customSrc, finish, accent, intensity, lite, thumb, quiet, exact]);

  return (
    <div
      ref={host}
      className={`lm-plate${thumb ? ' lm-plate--thumb' : ''}${exact ? ' lm-plate--exact' : ''}${quiet ? ' lm-plate--quiet' : ''}${motion && !thumb && !lite ? ' lm-plate--alive' : ''} ${className}`.trim()}
      data-finish={finish}
      data-plate={plate}
      aria-hidden="true"
    >
      <canvas ref={canvas} className="lm-plate__dots" />
      {showPen && <PenTool className="lm-plate__pen" style={{ color: accent }} strokeWidth={1.15} aria-hidden="true" />}
    </div>
  );
}
