'use client';

import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'pagelm-custom-background.v1';
const META_KEY = 'pagelm-custom-background-name.v1';
const MAX_FILE_BYTES = 12 * 1024 * 1024;
const MAX_STORED_LENGTH = 1_650_000;
const MAX_OUTPUT_EDGE = 1600;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VALID_DATA_URL = /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;

export const CUSTOM_BACKGROUND_ACCEPT = 'image/jpeg,image/png,image/webp';
export const CUSTOM_BACKGROUND_MAX_MB = 12;

export type CustomBackgroundSnapshot = {
  src: string;
  name: string;
} | null;

const listeners = new Set<() => void>();
let cached: CustomBackgroundSnapshot | undefined;

function readFromStorage(): CustomBackgroundSnapshot {
  if (typeof window === 'undefined') return null;
  try {
    const src = window.localStorage.getItem(STORAGE_KEY);
    if (!src || src.length > MAX_STORED_LENGTH || !VALID_DATA_URL.test(src)) return null;
    const name = window.localStorage.getItem(META_KEY) || 'Custom image';
    return { src, name };
  } catch {
    return null;
  }
}

function getSnapshot(): CustomBackgroundSnapshot {
  if (cached === undefined) cached = readFromStorage();
  return cached;
}

function notify() {
  listeners.forEach(listener => listener());
}

function onStorage(event: StorageEvent) {
  if (event.key !== STORAGE_KEY && event.key !== META_KEY && event.key !== null) return;
  cached = undefined;
  notify();
}

function subscribe(listener: () => void) {
  if (typeof window === 'undefined') return () => {};
  if (!listeners.size) {
    cached = undefined;
    window.addEventListener('storage', onStorage);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener('storage', onStorage);
  };
}

export function useCustomBackground(): CustomBackgroundSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

export function saveCustomBackground(image: { src: string; name: string } | null) {
  if (typeof window === 'undefined') return;
  try {
    if (image) {
      if (image.src.length > MAX_STORED_LENGTH || !VALID_DATA_URL.test(image.src)) {
        throw new Error('This image is too large to save locally. Try a smaller file.');
      }
      window.localStorage.setItem(STORAGE_KEY, image.src);
      window.localStorage.setItem(META_KEY, image.name.slice(0, 120) || 'Custom image');
      cached = { src: image.src, name: image.name.slice(0, 120) || 'Custom image' };
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(META_KEY);
      cached = null;
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('too large')) throw error;
    throw new Error('This browser could not save the custom image locally.');
  }
  notify();
}

function loadFileImage(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file).then(bitmap => ({
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => ctx.drawImage(bitmap, 0, 0, w, h),
      close: () => bitmap.close(),
    })).catch(() => loadViaImageElement(file));
  }
  return loadViaImageElement(file);
}

function loadViaImageElement(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; close: () => void }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        close: () => {},
      });
      img.onerror = () => reject(new Error('This image could not be decoded. Try a JPG, PNG, or WebP file.'));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export async function prepareCustomBackground(file: File, signal?: AbortSignal): Promise<{ src: string; name: string }> {
  const mime = file.type.toLowerCase();
  if (!ALLOWED_TYPES.has(mime)) {
    throw new Error('Choose a JPG, PNG, or WebP image.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`Choose an image up to ${CUSTOM_BACKGROUND_MAX_MB} MB.`);
  }
  signal?.throwIfAborted();

  const decoded = await loadFileImage(file);
  const canvas = document.createElement('canvas');
  try {
    signal?.throwIfAborted();
    if (!decoded.width || !decoded.height) {
      throw new Error('This image has invalid dimensions.');
    }

    const encode = (edge: number, quality: number) => {
      const scale = Math.min(1, edge / Math.max(decoded.width, decoded.height));
      const width = Math.max(1, Math.round(decoded.width * scale));
      const height = Math.max(1, Math.round(decoded.height * scale));
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('Canvas rendering is unavailable in this browser.');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      decoded.draw(ctx, width, height);

      const webp = canvas.toDataURL('image/webp', quality);
      if (webp.startsWith('data:image/webp;base64,')) return webp;
      return canvas.toDataURL('image/jpeg', quality);
    };

    const attempts: [number, number][] = [
      [MAX_OUTPUT_EDGE, 0.88],
      [1280, 0.82],
      [960, 0.76],
    ];
    for (const [edge, quality] of attempts) {
      signal?.throwIfAborted();
      const result = encode(edge, quality);
      if (result.length <= MAX_STORED_LENGTH && VALID_DATA_URL.test(result)) {
        return { src: result, name: file.name || 'Custom image' };
      }
    }
    throw new Error('This image is too detailed to store locally. Try a smaller file.');
  } finally {
    decoded.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function shortSourceKey(src: string): string {
  if (!src.startsWith('data:')) return src;
  let hash = 2166136261;
  const step = Math.max(1, Math.floor(src.length / 256));
  for (let i = 0; i < src.length; i += step) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `custom:${src.length}:${(hash >>> 0).toString(36)}`;
}
