'use client';

import { useEffect, useRef } from 'react';

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

const FILL_MS = 2200;
const HOLD_MS = 260;
const FADE_MS = 380;
const CELL = 6;
const CAPTURE_DELAYS = [90, 980, 1600];

type Snapshot = {
  palette: string[];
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
 * runs) straight after it mounts. The reveal wave then assembles those cells
 * as dithered dust, tinted by the real destination content, before fading
 * away to hand over to the workspace underneath.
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
      const borders: [string, string, string, string, string, string][] = [
        [style.borderTopWidth, style.borderTopStyle, style.borderTopColor, 'h', style.borderTopLeftRadius, style.borderTopRightRadius],
        [style.borderBottomWidth, style.borderBottomStyle, style.borderBottomColor, 'h', style.borderBottomLeftRadius, style.borderBottomRightRadius],
        [style.borderLeftWidth, style.borderLeftStyle, style.borderLeftColor, 'v', style.borderTopLeftRadius, style.borderBottomLeftRadius],
        [style.borderRightWidth, style.borderRightStyle, style.borderRightColor, 'v', style.borderTopRightRadius, style.borderBottomRightRadius],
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
    const palette = new Array<string>(cells).fill('');
    const present = new Uint8Array(cells);
    for (let index = 0; index < cells; index++) {
      const pixel = index * 4;
      const alpha = data[pixel + 3];
      if (alpha <= 26) continue;
      const red = data[pixel];
      const green = data[pixel + 1];
      const blue = data[pixel + 2];
      if (red + green + blue + alpha <= 78) continue;
      present[index] = 1;
      const lift = (channel: number) => Math.min(255, Math.round(channel * 1.26 + 20));
      palette[index] = `rgb(${lift(red)}, ${lift(green)}, ${lift(blue)})`;
    }
    return { palette, present };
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
    let lastDraw = -1;
    let snapshot: Snapshot | null = null;
    const timers: number[] = [];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    const cols = Math.max(1, Math.ceil(width / CELL));
    const rows = Math.max(1, Math.ceil(height / CELL));
    node.width = Math.round(width * dpr);
    node.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const grains = new Float32Array(cols * rows);
    const seeds = new Float32Array(cols * rows);
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const index = gy * cols + gx;
        grains[index] = ((BAYER[gy & 3][gx & 3] + 0.5) / 16) * 0.75
          + (Math.abs(Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453) % 1) * 0.25;
        seeds[index] = Math.abs(Math.sin(gx * 39.3467 + gy * 11.135 + 2.7) * 24634.6345) % 1;
      }
    }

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

    const paint = (fill: number, now: number) => {
      const eased = fill * fill * (3 - 2 * fill);
      const wave = eased * 1.74 - 0.2;

      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);

      const palette = snapshot?.palette;
      const present = snapshot?.present;

      for (let gy = 0; gy < rows; gy++) {
        const y = gy * CELL;
        const ny = (y + CELL / 2) / height;
        for (let gx = 0; gx < cols; gx++) {
          const x = gx * CELL;
          const nx = (x + CELL / 2) / width;
          const index = gy * cols + gx;
          const grain = grains[index];
          const seed = seeds[index];
          const colour = palette ? palette[index] : '';
          const hasColour = Boolean(colour) && Boolean(present?.[index]);
          const distance = nx * 0.7 + ny * 0.3 + (grain - 0.5) * 0.24;
          const reveal = wave - distance;
          if (reveal <= -0.17) continue;

          if (reveal <= 0) {
            // Dust ahead of the front, tinted by the destination cell it will settle into.
            if (seed < 0.58) continue;
            const lead = Math.min(1, -reveal / 0.17);
            const flutter = Math.sin(now * 0.011 + seed * 42) * 1.5;
            const drift = lead * (8 + seed * 18);
            ctx.globalAlpha = (0.14 + seed * 0.34) * (1 - lead * 0.65);
            ctx.fillStyle = hasColour ? colour : '#c8d0e8';
            const size = seed > 0.86 ? 2 : 1;
            ctx.fillRect(x + (seed > 0.7 ? 2 : 1) + flutter * 0.4, y - drift + flutter, size, size);
            continue;
          }

          if (!hasColour) {
            if (grain > 0.42) continue;
            const settle = Math.min(1, reveal / 0.4);
            ctx.globalAlpha = (0.05 + seed * 0.1) * settle;
            ctx.fillStyle = '#c8d0e8';
            const size = reveal < 0.25 ? 2 : CELL;
            ctx.fillRect(x + ((CELL - size) >> 1), y + ((CELL - size) >> 1), size, size);
            continue;
          }

          const settle = Math.min(1, reveal / 0.4);
          if (settle < 0.6 && grain > 0.24 + settle) continue;
          ctx.fillStyle = colour;
          if (reveal < 0.2) {
            const size = 2 + Math.round(seed * 2);
            ctx.globalAlpha = Math.min(1, 0.45 + reveal * 2);
            ctx.fillRect(x + ((CELL - size) >> 1), y + ((CELL - size) >> 1), size, size);
          } else {
            ctx.globalAlpha = 0.84 + settle * 0.16;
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
        const step = Math.round(fill * 110);
        if (step !== lastDraw) {
          lastDraw = step;
          paint(fill, now);
        }
      }

      if (elapsed >= FILL_MS + HOLD_MS) {
        const fade = Math.min(1, (elapsed - FILL_MS - HOLD_MS) / FADE_MS);
        node.style.opacity = String(1 - fade);
      }

      if (elapsed >= FILL_MS + HOLD_MS + FADE_MS) {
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
