'use client';

import { useEffect, useRef } from 'react';

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

const CELL = 5;
const SWEEP_MS = 4200;
const SETTLE_MS = 140;
const DISSOLVE_MS = 560;
const SPRAY = 0.09;
const FRAME_MS = 32;
const CAPTURE_DELAYS = [60, 240, 560, 1000, 1600, 2400, 3300];

type Snapshot = {
  red: Uint8Array;
  green: Uint8Array;
  blue: Uint8Array;
  present: Uint8Array;
};

const parseColor = (value: string): [number, number, number, number] | null => {
  const match = /rgba?\(([^)]+)\)/.exec(value);
  if (!match) return null;
  const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
  if (parts.length < 3 || parts.some(part => !Number.isFinite(part))) return null;
  return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
};

/**
 * Approximate the incoming workspace as a low-resolution colour map by
 * sampling its live DOM geometry (panels, borders, images, canvases and text
 * runs) straight after it mounts. The dust wave then paints those cells as
 * dithered specks in the real destination colours, top-left first, before
 * dissolving to hand over to the live UI.
 */
function captureSnapshot(cols: number, rows: number, width: number, height: number): Snapshot | null {
  const root = document.querySelector<HTMLElement>('.lm-app') ?? document.body;
  if (!root) return null;
  const surface = document.createElement('canvas');
  surface.width = cols;
  surface.height = rows;
  const draw = surface.getContext('2d', { willReadFrequently: true });
  if (!draw) return null;

  const viewport = width * height;
  let budget = 2600;

  const paintRect = (rect: DOMRect, color: string) => {
    draw.fillStyle = color;
    draw.fillRect(rect.left, rect.top, rect.width, rect.height);
  };

  const drawCover = (image: CanvasImageSource, iw: number, ih: number, rect: DOMRect) => {
    if (!iw || !ih || !rect.width || !rect.height) return;
    const imageRatio = iw / ih;
    const boxRatio = rect.width / rect.height;
    let sx = 0;
    let sy = 0;
    let sw = iw;
    let sh = ih;
    if (boxRatio > imageRatio) {
      sh = iw / boxRatio;
      sy = (ih - sh) / 2;
    } else {
      sw = ih * boxRatio;
      sx = (iw - sw) / 2;
    }
    try {
      draw.drawImage(image, sx, sy, sw, sh, rect.left, rect.top, rect.width, rect.height);
    } catch {
      // A cross-origin frame cannot be sampled; skip it.
    }
  };

  const paintText = (rect: DOMRect, color: string) => {
    draw.fillStyle = color;
    const height = Math.max(1.2, rect.height * 0.56);
    const top = rect.top + (rect.height - height) / 2;
    const step = Math.max(2.6, height * 0.62);
    const bar = step * 0.66;
    for (let x = rect.left; x < rect.right; x += step) {
      const wobble = ((x * 7.13 + rect.top * 3.17) % 1) * 0.5;
      draw.fillRect(x, top + wobble, Math.min(bar, rect.right - x), Math.max(1.2, height - wobble));
    }
  };

  const visit = (node: Node) => {
    if (!budget) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const content = node.nodeValue?.replace(/\s+/g, ' ').trim();
      if (!content) return;
      const parent = node.parentElement;
      if (!parent) return;
      const parentStyle = getComputedStyle(parent);
      if (parentStyle.visibility === 'hidden' || parentStyle.display === 'none') return;
      const color = parseColor(parentStyle.color);
      if (!color || color[3] <= 0.05) return;
      budget--;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.width < 2 || rect.height < 3) continue;
        if (rect.bottom < 0 || rect.top > height || rect.right < 0 || rect.left > width) continue;
        paintText(rect, parentStyle.color);
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as HTMLElement;
    const tag = element.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'link' || tag === 'meta') return;
    if (element.classList.contains('lm-dust-reveal')) return;
    if (!budget) return;
    const style = getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') return;
    const opacity = Number(style.opacity);
    if (Number.isFinite(opacity) && opacity <= 0.02) return;
    const rect = element.getBoundingClientRect();
    const inView = rect.width >= 1 && rect.height >= 1
      && rect.right > 0 && rect.bottom > 0 && rect.left < width && rect.top < height;
    budget--;

    if (tag === 'canvas') {
      const source = element as HTMLCanvasElement;
      if (source.width && source.height) drawCover(source, source.width, source.height, rect);
    } else if (tag === 'img') {
      const image = element as HTMLImageElement;
      if (image.complete && image.naturalWidth) drawCover(image, image.naturalWidth, image.naturalHeight, rect);
    } else if (tag === 'svg') {
      if (inView && rect.width * rect.height < 26000) {
        const color = parseColor(style.color);
        if (color) paintRect(rect, `rgba(${color[0]}, ${color[1]}, ${color[2]}, 0.72)`);
      }
    } else if (inView) {
      const background = parseColor(style.backgroundColor);
      const fullFrame = rect.width * rect.height > viewport * 0.62;
      if (background && background[3] > 0.03 && !fullFrame) {
        paintRect(rect, `rgba(${background[0]}, ${background[1]}, ${background[2]}, ${background[3]})`);
      }
      const borders: [string, string, string, string][] = [
        [style.borderTopWidth, style.borderTopStyle, style.borderTopColor, 'h'],
        [style.borderBottomWidth, style.borderBottomStyle, style.borderBottomColor, 'h'],
        [style.borderLeftWidth, style.borderLeftStyle, style.borderLeftColor, 'v'],
        [style.borderRightWidth, style.borderRightStyle, style.borderRightColor, 'v'],
      ];
      for (const [rawWidth, borderStyle, rawColor, axis] of borders) {
        const borderWidth = parseFloat(rawWidth);
        if (!Number.isFinite(borderWidth) || borderWidth <= 0 || borderStyle === 'none' || borderStyle === 'hidden') continue;
        const color = parseColor(rawColor);
        if (!color || color[3] <= 0.03) continue;
        const stroke = `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${color[3]})`;
        if (axis === 'h') {
          paintRect(new DOMRect(rect.left, rect.top, rect.width, borderWidth), stroke);
          paintRect(new DOMRect(rect.left, rect.bottom - borderWidth, rect.width, borderWidth), stroke);
        } else {
          paintRect(new DOMRect(rect.left, rect.top, borderWidth, rect.height), stroke);
          paintRect(new DOMRect(rect.right - borderWidth, rect.top, borderWidth, rect.height), stroke);
        }
      }
    }

    if (tag === 'img' || tag === 'canvas') return;
    for (const child of Array.from(node.childNodes)) visit(child);
  };

  draw.save();
  draw.beginPath();
  draw.rect(0, 0, width, height);
  draw.clip();
  draw.scale(1 / CELL, 1 / CELL);
  visit(root);
  draw.restore();

  try {
    const { data } = draw.getImageData(0, 0, cols, rows);
    const cells = cols * rows;
    const red = new Uint8Array(cells);
    const green = new Uint8Array(cells);
    const blue = new Uint8Array(cells);
    const present = new Uint8Array(cells);
    for (let index = 0; index < cells; index++) {
      const pixel = index * 4;
      const alpha = data[pixel + 3];
      if (alpha <= 26) continue;
      const r = data[pixel];
      const g = data[pixel + 1];
      const b = data[pixel + 2];
      if (r + g + b + alpha <= 78) continue;
      present[index] = 1;
      red[index] = Math.min(255, Math.round(r * 1.24 + 18));
      green[index] = Math.min(255, Math.round(g * 1.24 + 18));
      blue[index] = Math.min(255, Math.round(b * 1.24 + 18));
    }
    return { red, green, blue, present };
  } catch {
    return null;
  }
}

export default function DitherDustReveal({ reduce, onDone }: { reduce: boolean; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const finishRef = useRef(onDone);
  finishRef.current = onDone;

  useEffect(() => {
    const node = canvas.current;
    const finish = () => finishRef.current();
    if (!node || reduce) {
      if (reduce) finish();
      return;
    }
    const ctx = node.getContext('2d');
    if (!ctx) {
      finish();
      return;
    }

    let done = false;
    let frame = 0;
    let lastPaint = -1;
    let snapshot: Snapshot | null = null;
    const timers: number[] = [];
    const width = Math.max(1, Math.floor(window.innerWidth));
    const height = Math.max(1, Math.floor(window.innerHeight));
    const cols = Math.max(1, Math.ceil(width / CELL));
    const rows = Math.max(1, Math.ceil(height / CELL));
    const scale = Math.min(1, Math.sqrt(2_000_000 / (width * height)));
    const rw = Math.max(1, Math.round(width * scale));
    const rh = Math.max(1, Math.round(height * scale));
    node.width = rw;
    node.height = rh;
    const image = ctx.createImageData(rw, rh);
    const pixels = image.data;

    const pixelCount = rw * rh;
    const thresholds = new Float32Array(pixelCount);
    const seeds = new Float32Array(pixelCount);
    const columnDistance = new Float32Array(rw);
    const rowDistance = new Float32Array(rh);
    const columnCell = new Uint16Array(rw);
    const rowCell = new Uint16Array(rh);
    for (let x = 0; x < rw; x++) {
      columnDistance[x] = ((x + 0.5) / rw) * 0.72;
      columnCell[x] = Math.min(cols - 1, Math.floor(((x + 0.5) / rw) * cols));
    }
    for (let y = 0; y < rh; y++) {
      rowDistance[y] = ((y + 0.5) / rh) * 0.48;
      rowCell[y] = Math.min(rows - 1, Math.floor(((y + 0.5) / rh) * rows));
    }
    for (let y = 0; y < rh; y++) {
      const base = y * rw;
      for (let x = 0; x < rw; x++) {
        const index = base + x;
        const bayer = (BAYER[y & 3][x & 3] + 0.5) / 16;
        const noise = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
        thresholds[index] = bayer * 0.78 + noise * 0.22;
        seeds[index] = Math.abs(Math.sin(x * 39.3467 + y * 11.135 + 2.7) * 24634.6345) % 1;
      }
    }
    // Opaque black first frame so the workspace never flashes before the sweep.
    for (let index = 0; index < pixelCount; index++) {
      pixels[index * 4 + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);

    const started = performance.now();

    const capture = () => {
      if (done) return;
      const next = captureSnapshot(cols, rows, width, height);
      if (next) snapshot = next;
    };
    const captureWhenStageReady = () => {
      if (done) return;
      const stage = document.querySelector('.lm-stage__art');
      const painted = !stage || Boolean(stage.querySelector('canvas[data-ready]')) || !stage.querySelector('canvas');
      if (!painted && performance.now() - started < 700) {
        timers.push(window.setTimeout(captureWhenStageReady, 55));
        return;
      }
      capture();
    };
    for (const delay of CAPTURE_DELAYS) {
      timers.push(window.setTimeout(capture, delay));
    }
    timers.push(window.setTimeout(captureWhenStageReady, 240));

    const complete = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(frame);
      for (const timer of timers) window.clearTimeout(timer);
      window.removeEventListener('pointerdown', complete);
      window.removeEventListener('keydown', complete);
      window.removeEventListener('wheel', complete, true);
      finish();
    };

    const paint = (wave: number, dissolve: number, now: number) => {
      const red = snapshot?.red;
      const green = snapshot?.green;
      const blue = snapshot?.blue;
      const present = snapshot?.present;
      const shimmer = now * 0.0055;

      for (let y = 0; y < rh; y++) {
        const base = y * rw;
        const rowBase = rowCell[y] * cols;
        const dy = rowDistance[y];
        for (let x = 0; x < rw; x++) {
          const index = base + x;
          const offset = index * 4;
          const threshold = thresholds[index];
          const seed = seeds[index];
          const cell = rowBase + columnCell[x];
          const reveal = wave - (columnDistance[x] + dy + (threshold - 0.5) * 0.18);

          pixels[offset] = 0;
          pixels[offset + 1] = 0;
          pixels[offset + 2] = 0;
          pixels[offset + 3] = 255;

          if (reveal <= -SPRAY) continue;

          const hasColour = present ? present[cell] === 1 : false;
          const r = red ? red[cell] : 0;
          const g = green ? green[cell] : 0;
          const b = blue ? blue[cell] : 0;

          if (reveal <= 0) {
            // Leading spray of dust flung ahead of the advancing front.
            const lead = 1 + reveal / SPRAY;
            if (seed > 0.045 + lead * 0.12) continue;
            if (hasColour) {
              const flare = 0.45 + lead * 0.35;
              pixels[offset] = Math.round(r * flare + 30 * lead);
              pixels[offset + 1] = Math.round(g * flare + 30 * lead);
              pixels[offset + 2] = Math.round(b * flare + 30 * lead);
            } else {
              const value = Math.round(26 + lead * 34);
              pixels[offset] = value;
              pixels[offset + 1] = value + 4;
              pixels[offset + 2] = Math.min(255, value + 16);
            }
            continue;
          }

          const density = Math.min(1, reveal / 0.24);
          if (dissolve > 0 && threshold < dissolve) {
            pixels[offset + 3] = 0;
            continue;
          }
          if (hasColour) {
            const cutoff = density * (0.68 + Math.sin(shimmer + seed * 46) * 0.05);
            if (threshold > cutoff) continue;
            const flare = 1 + Math.max(0, 1 - reveal / 0.2) * 0.55;
            pixels[offset] = Math.min(255, Math.round(r * flare));
            pixels[offset + 1] = Math.min(255, Math.round(g * flare));
            pixels[offset + 2] = Math.min(255, Math.round(b * flare));
          } else {
            const cutoff = density * 0.14;
            if (threshold > cutoff) continue;
            const value = Math.round(44 + seed * 54);
            pixels[offset] = value;
            pixels[offset + 1] = value + 4;
            pixels[offset + 2] = Math.min(255, value + 18);
          }
        }
      }
      ctx.putImageData(image, 0, 0);
    };

    const draw = (now: number) => {
      if (done) return;
      const elapsed = now - started;

      if (lastPaint < 0 || now - lastPaint >= FRAME_MS) {
        lastPaint = now;
        const fill = Math.min(1, Math.max(0, elapsed / SWEEP_MS));
        const eased = fill * fill * (3 - 2 * fill) * 0.35 + fill * 0.65;
        const wave = -SPRAY + eased * (1.2 + SPRAY * 2);
        const dissolveStart = SWEEP_MS + SETTLE_MS;
        const dissolve = elapsed > dissolveStart
          ? Math.min(1, (elapsed - dissolveStart) / DISSOLVE_MS)
          : 0;
        paint(wave, dissolve, now);
      }

      if (elapsed >= SWEEP_MS + SETTLE_MS + DISSOLVE_MS) {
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
      for (const timer of timers) window.clearTimeout(timer);
      window.removeEventListener('pointerdown', complete);
      window.removeEventListener('keydown', complete);
      window.removeEventListener('wheel', complete, true);
    };
  }, [reduce]);

  if (reduce) return null;
  return <canvas ref={canvas} className="lm-dust-reveal" aria-hidden="true" />;
}
