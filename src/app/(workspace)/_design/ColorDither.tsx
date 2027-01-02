'use client';

import { useEffect, useRef } from 'react';
import { BAYER, JITTER, loadLuminance, type LuminanceMap } from './Plate';
import { colorSceneById, type ColorScene, type ColorSceneId } from './art';
import { shortSourceKey } from './custom-background';
import './color-dither.css';

/**
 * Color Dither / Full Color — the painted-scene finishes.
 *
 * An 8×8 ordered dither of a scene over pure black: the scene's luminance is
 * masked by a focus ellipse and a text-safe shape (left copy column + composer
 * well), then quantised with the Bayer matrix. Color Dither maps that into a
 * restrained three-tone scene palette; `vivid` (the Full Color finish) keeps
 * the artwork's true full-spectrum colours and dithers each channel against
 * the Bayer offset instead. Bright detail stays on the right half of the
 * stage and away from the composer; everything else feathers into #000. The
 * result is cached per scene / strength / mode / size bucket and blitted to
 * one canvas. Movement is a slow drift plus ≤4px pointer parallax, paused
 * while hidden or reduced. Inside the Compare preview the mask is bypassed
 * so the whole frame dithers.
 */

type RGB = [number, number, number];

const sceneCache = new Map<string, HTMLCanvasElement>();
const SCENE_CACHE_LIMIT = 16;

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);
const smooth = (edge0: number, edge1: number, value: number) => {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

const mix = (base: RGB, source: RGB, amount: number): RGB => [
  base[0] * (1 - amount) + source[0] * amount,
  base[1] * (1 - amount) + source[1] * amount,
  base[2] * (1 - amount) + source[2] * amount,
];

export function sceneMask(scene: ColorScene, nx: number, ny: number) {
  const { leftSafe, leftFeather, composer } = scene.mask;
  const left = smooth(leftSafe, leftSafe + leftFeather, nx);
  // Wide edge feathers on every side so the dithered scene reaches pure black
  // well inside the stage bounds, even if the canvas drifts or is cropped a
  // few pixels by parallax.
  const right = smooth(1, 0.84, nx);
  const top = smooth(0, 0.14, ny);
  const bottom = smooth(1, 0.82, ny);
  const edge = left * right * top * bottom;
  const { x, y, rx, ry } = scene.focus;
  const ex = (nx - x) / rx;
  const ey = (ny - y) / ry;
  const ellipse = 1 - Math.sqrt(ex * ex + ey * ey);
  const focus = smooth(-0.74, 0.34, ellipse);
  const cx = (nx - composer.x) / composer.rx;
  const cy = (ny - composer.y) / composer.ry;
  const cdist = Math.sqrt(cx * cx + cy * cy);
  const clearance = 1 - composer.strength * (1 - smooth(0.48, 1.14, cdist));
  return clamp01(edge * focus * clearance);
}

function renderScene(
  lum: LuminanceMap,
  cols: number,
  rows: number,
  scene: ColorScene,
  strength: number,
  masked: boolean,
  vivid: boolean,
): HTMLCanvasElement | null {
  const art = document.createElement('canvas');
  art.width = cols;
  art.height = rows;
  const context = art.getContext('2d');
  if (!context) return null;
  const image = context.createImageData(cols, rows);
  const pixels = image.data;
  const { data, colors, width: sourceWidth, height: sourceHeight } = lum;
  const canvasRatio = cols / rows;
  const imageRatio = sourceWidth / sourceHeight;
  const cropW = canvasRatio > imageRatio ? sourceWidth : sourceHeight * canvasRatio;
  const cropH = canvasRatio > imageRatio ? sourceWidth / canvasRatio : sourceHeight;
  const offsetX = (sourceWidth - cropW) / 2;
  const offsetY = (sourceHeight - cropH) / 2;

  const srcX = new Int32Array(cols);
  const nxArr = new Float32Array(cols);
  for (let x = 0; x < cols; x++) {
    const nx = (x + 0.5) / cols;
    nxArr[x] = nx;
    srcX[x] = Math.min(sourceWidth - 1, Math.max(0, Math.floor(offsetX + nx * cropW)));
  }
  const srcY = new Int32Array(rows);
  for (let y = 0; y < rows; y++) {
    const ny = (y + 0.5) / rows;
    srcY[y] = Math.min(sourceHeight - 1, Math.max(0, Math.floor(offsetY + ny * cropH))) * sourceWidth;
  }

  const midBase = scene.palette.mid;
  const lightBase = scene.palette.light;
  const accentBase = scene.palette.accent;
  const gain = 0.75 + strength * 0.35;

  let pixel = 0;
  for (let y = 0; y < rows; y++) {
    const rowOffset = srcY[y];
    const ny = (y + 0.5) / rows;
    const bayerRow = (y & 7) * 8;
    const jitterRow = (y & 63) * 64;
    for (let x = 0; x < cols; x++) {
      const sourceIndex = rowOffset + srcX[x];
      const lumValue = data[sourceIndex];
      const mask = masked ? sceneMask(scene, nxArr[x], ny) * strength : Math.max(strength, 0.6);
      const sourcePixel = sourceIndex * 3;
      const red = colors[sourcePixel];
      const green = colors[sourcePixel + 1];
      const blue = colors[sourcePixel + 2];

      if (vivid) {
        // Full Color: full-spectrum ordered dither. Every dot keeps the
        // artwork's true hue and saturation (no scene palette restriction)
        // and each channel is quantised against the Bayer offset so the
        // colours themselves dither into pure black.
        const boost = 0.94 + strength * 0.4;
        const density = clamp01(lumValue * boost * mask);
        if (density <= 0.012) { pixel += 4; continue; }
        const threshold = BAYER[bayerRow + (x & 7)];
        const jitter = JITTER[jitterRow + (x & 63)] * 0.3;
        const lit = density + (threshold - 0.5) * 0.56 + jitter;
        if (lit <= 0.12) { pixel += 4; continue; }
        const presence = clamp01((lit - 0.1) / 0.5);
        const lift = 1.16 + presence * 0.34;
        const levels = 6;
        const step = 255 / (levels - 1);
        const spread = (threshold - 0.5) * step * 0.9;
        const quantise = (channel: number) =>
          Math.min(255, Math.max(0, Math.round((channel * lift + spread) / step) * step));
        pixels[pixel] = quantise(red);
        pixels[pixel + 1] = quantise(green);
        pixels[pixel + 2] = quantise(blue);
        pixels[pixel + 3] = Math.round(255 * (0.6 + presence * 0.4));
        pixel += 4;
        continue;
      }

      const density = clamp01(lumValue * gain * mask);
      if (density <= 0.012) { pixel += 4; continue; }

      const threshold = BAYER[bayerRow + (x & 7)];
      const jitter = JITTER[jitterRow + (x & 63)] * 0.55;
      const value = density + (threshold - 0.5) * 0.46 + jitter;

      const source: RGB = [red, green, blue];
      const warm = red - blue > 26 && red > 112;

      let level = 0;
      if (value > 0.24) level = 1;
      if (value > 0.52) level = 2;
      if (value > 0.82 && warm) level = 3;
      if (value > 0.94) level = 2;
      if (!level) { pixel += 4; continue; }

      const base = level === 3 ? accentBase : level === 2 ? lightBase : midBase;
      const tint = level === 1 ? 0.34 : level === 2 ? 0.26 : 0.2;
      const lumaBoost = level === 1 ? 0.72 + lumValue * 0.5 : level === 2 ? 0.92 + lumValue * 0.28 : 1;
      const colour = mix(base, source, tint);
      const presence = clamp01((value - 0.06) / 0.42);
      const alpha = level === 1 ? 0.55 + presence * 0.4 : 0.78 + presence * 0.22;

      pixels[pixel] = Math.min(255, colour[0] * lumaBoost);
      pixels[pixel + 1] = Math.min(255, colour[1] * lumaBoost);
      pixels[pixel + 2] = Math.min(255, colour[2] * lumaBoost);
      pixels[pixel + 3] = Math.round(255 * alpha);
      pixel += 4;
    }
  }

  context.putImageData(image, 0, 0);
  return art;
}

export type ColorDitherProps = {
  scene: ColorSceneId;
  /** Dither strength 0–100. */
  strength?: number;
  /** Slow drift + pointer parallax. Paused automatically while hidden. */
  drift?: boolean;
  motion?: boolean;
  lite?: boolean;
  /** Static, small rendering for pickers and the compare preview. */
  thumb?: boolean;
  /** Skip the text-safe mask so the full frame dithers (Compare before/after). */
  full?: boolean;
  /** Further mute the art for tool routes. */
  quiet?: boolean;
  /** Optional user-uploaded background image data URL. */
  customSrc?: string | null;
  /** Full-spectrum colour dither (Full Color finish), no scene palette restriction. */
  vivid?: boolean;
  className?: string;
};

export default function ColorDither({
  scene,
  strength = 82,
  drift = true,
  motion = true,
  lite = false,
  thumb = false,
  full = false,
  quiet = false,
  customSrc = null,
  vivid = false,
  className = '',
}: ColorDitherProps) {
  const meta = colorSceneById[scene];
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
      const amount = clamp01((Number.isFinite(strength) ? strength : 82) / 100) * (quiet ? 0.72 : 1);
      const cell = full ? 2 : thumb ? 2 : lite ? 3 : 2;
      const cap = full ? 340 : thumb ? 150 : 620;
      const bandWidth = full ? Math.max(48, Math.round(width)) : Math.max(48, Math.round(width / 64) * 64);
      const bandHeight = full ? Math.max(48, Math.round(height)) : Math.max(48, Math.round(height / 64) * 64);
      const scale = Math.max(cell, bandWidth / cap);
      const cols = Math.max(8, Math.round(bandWidth / scale));
      const rows = Math.max(8, Math.round(bandHeight / scale));
      const key = `${meta.id}|${shortSourceKey(source)}|${vivid ? 'vivid' : 'tone'}|${full ? 'full' : 'mask'}|${Math.round(amount * 100)}|${cols}x${rows}`;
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
      const cached = sceneCache.get(key);
      if (cached) { show(cached); return; }
      void loadLuminance(source).then(lum => {
        if (cancelled) return;
        const art = renderScene(lum, cols, rows, meta, amount, !full, vivid);
        if (!art) return;
        if (sceneCache.size >= SCENE_CACHE_LIMIT) {
          const oldest = sceneCache.keys().next().value;
          if (oldest) sceneCache.delete(oldest);
        }
        sceneCache.set(key, art);
        show(art);
      }).catch(() => {
        // A missing scene degrades to pure black.
      });
    };

    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const run = () => { idle = 0; paint(); };
        if ('requestIdleCallback' in window && !thumb) idle = window.requestIdleCallback(run, { timeout: 260 });
        else run();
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
  }, [meta, scene, source, strength, lite, thumb, full, quiet, vivid]);

  // Micro-parallax (≤4px) with pointer movement; paused when hidden or reduced.
  useEffect(() => {
    const frame = host.current;
    if (!frame || thumb || full || !drift || !motion || lite) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = true;
    let pending = false;
    let nextX = 0;
    let nextY = 0;

    const apply = () => {
      pending = false;
      frame.style.setProperty('--lm-cd-x', nextX.toFixed(3));
      frame.style.setProperty('--lm-cd-y', nextY.toFixed(3));
    };
    const onMove = (event: PointerEvent) => {
      if (!visible || reduced.matches) return;
      nextX = (event.clientX / window.innerWidth - 0.5) * 2;
      nextY = (event.clientY / window.innerHeight - 0.5) * 2;
      if (!pending) { pending = true; requestAnimationFrame(apply); }
    };
    const sync = () => {
      const hidden = document.hidden || !visible;
      frame.dataset.paused = hidden ? 'true' : 'false';
    };
    const observer = new IntersectionObserver(entries => {
      visible = entries[0]?.isIntersecting ?? true;
      sync();
    });
    observer.observe(frame);
    const onReduced = () => sync();
    reduced.addEventListener('change', onReduced);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pointermove', onMove, { passive: true });
    sync();
    return () => {
      observer.disconnect();
      reduced.removeEventListener('change', onReduced);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pointermove', onMove);
    };
  }, [drift, motion, lite, thumb, full]);

  return (
    <div
      ref={host}
      className={`lm-cd${thumb ? ' lm-cd--thumb' : ''}${quiet ? ' lm-cd--quiet' : ''}${full ? ' lm-cd--full' : ''}${drift && motion && !lite && !thumb && !full ? ' lm-cd--alive' : ''} ${className}`.trim()}
      data-scene={scene}
      data-vivid={vivid || undefined}
      data-full={full || undefined}
      aria-hidden="true"
    >
      <canvas ref={canvas} className="lm-cd__dots" />
    </div>
  );
}
