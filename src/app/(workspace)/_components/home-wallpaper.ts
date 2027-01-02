import { useSyncExternalStore, type CSSProperties } from 'react';
import { bayerThreshold, clamp01 } from './dither';

const key = 'pagelm-home-wallpaper.v1';
const maxStoredLength = 1_500_000;
const maxFileSize = 12 * 1024 * 1024;
const maxImageEdge = 8192;
const maxImagePixels = 24_000_000;
const maxOutputEdge = 960;
const listeners = new Set<() => void>();
let snapshot: string | null | undefined;

function getSnapshot() {
  if (snapshot === undefined) {
    try {
      const saved = localStorage.getItem(key);
      snapshot = saved && saved.length <= maxStoredLength && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(saved)
        ? saved : null;
    } catch {
      snapshot = null;
    }
  }
  return snapshot;
}

function notify() {
  listeners.forEach(listener => listener());
}

function onStorage(event: StorageEvent) {
  if (event.key !== key && event.key !== null) return;
  snapshot = undefined;
  notify();
}

function subscribe(listener: () => void) {
  if (!listeners.size) {
    snapshot = undefined;
    window.addEventListener('storage', onStorage);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener('storage', onStorage);
  };
}

export function useHomeWallpaper() {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

export function saveHomeWallpaper(image: string | null) {
  try {
    if (image) localStorage.setItem(key, image);
    else localStorage.removeItem(key);
  } catch {
    throw new Error('This browser couldn’t save the change. Your background is unchanged.');
  }
  snapshot = image;
  notify();
}

export function wallpaperStyle(image: string): CSSProperties {
  return { '--home-wallpaper': `url("${image}")` } as CSSProperties;
}

function imageDimensions(header: DataView, type: string) {
  const { byteLength: length } = header;
  if (type === 'image/png' && length >= 24 &&
      header.getUint32(0) === 0x89504e47 && header.getUint32(4) === 0x0d0a1a0a &&
      header.getUint32(8) === 13 && header.getUint32(12) === 0x49484452) {
    return [header.getUint32(16), header.getUint32(20)];
  }
  if (type !== 'image/jpeg' || length < 4 || header.getUint16(0) !== 0xffd8) return null;

  let offset = 2;
  while (offset + 4 <= length && header.getUint8(offset++) === 0xff) {
    while (offset < length && header.getUint8(offset) === 0xff) offset++;
    if (offset + 3 > length) break;
    const marker = header.getUint8(offset++);
    if (marker === 0xda || marker === 0xd9) break;
    const segmentLength = header.getUint16(offset);
    if (segmentLength < 2 || offset + segmentLength > length) break;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (segmentLength < 8) break;
      return [header.getUint16(offset + 5), header.getUint16(offset + 3)];
    }
    offset += segmentLength;
  }
  return null;
}

function checkSize(width: number, height: number) {
  if (!width || !height || Math.max(width, height) > maxImageEdge || width * height > maxImagePixels) {
    throw new Error('Choose an image up to 8,192 px per side and 24 megapixels.');
  }
}

export async function createHomeWallpaper(file: File, signal: AbortSignal) {
  if (file.type !== 'image/png' && file.type !== 'image/jpeg') throw new Error('Choose a JPG or PNG image.');
  if (file.size > maxFileSize) throw new Error('Choose an image no larger than 12 MB.');

  const header = new DataView(await file.slice(0, file.type === 'image/png' ? 24 : 256 * 1024).arrayBuffer());
  const dimensions = imageDimensions(header, file.type);
  if (!dimensions) throw new Error('This image couldn’t be read. Try a different JPG or PNG.');
  checkSize(dimensions[0], dimensions[1]);
  signal.throwIfAborted();

  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file);
  } catch {
    throw new Error('This image couldn’t be opened in your browser. Try a different JPG or PNG.');
  }

  const canvas = document.createElement('canvas');
  try {
    signal.throwIfAborted();
    checkSize(image.width, image.height);
    const render = (edge: number) => {
      const scale = Math.min(1, edge / Math.max(image.width, image.height));
      const width = canvas.width = Math.max(1, Math.round(image.width * scale));
      const height = canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
      if (!ctx) throw new Error('This browser couldn’t prepare the wallpaper.');
      ctx.drawImage(image, 0, 0, width, height);

      const pixels = ctx.getImageData(0, 0, width, height);
      const data = pixels.data;
      // Ordered 8×8 Bayer over an AMOLED palette: deep shadows collapse to pure
      // black, highlights keep a warm screen, and a soft vignette keeps the
      // Home text column readable. Levels are powers of the same step so the
      // dots read as one tonal screen instead of per-channel noise.
      const levels = 7;
      const step = 255 / levels;
      for (let y = 0, index = 0; y < height; y++) {
        const ny = y / height;
        for (let x = 0; x < width; x++, index += 4) {
          const nx = x / width;
          const vignette = 0.62 + 0.38 * clamp01(Math.abs(nx - 0.5) * 1.6 + Math.abs(ny - 0.5) * 1.1);
          const threshold = bayerThreshold(x, y);
          for (let channel = 0; channel < 3; channel++) {
            const value = (data[index + channel] * vignette) / step;
            data[index + channel] = Math.max(0, Math.min(255, Math.round((Math.floor(value) + (value % 1 > threshold ? 1 : 0)) * step)));
          }
          // Push the darkest tones to true black so AMOLED panels stay black.
          const luminance = (data[index] + data[index + 1] + data[index + 2]) / 3;
          if (luminance < step * 0.75) {
            data[index] = 0;
            data[index + 1] = 0;
            data[index + 2] = 0;
          }
        }
      }
      ctx.putImageData(pixels, 0, 0);
      const wallpaper = canvas.toDataURL('image/png');
      if (!wallpaper.startsWith('data:image/png;base64,')) throw new Error('This browser couldn’t prepare the wallpaper.');
      return wallpaper;
    };
    const full = render(maxOutputEdge);
    if (full.length <= maxStoredLength) return full;
    const reduced = render(Math.round(maxOutputEdge * 0.68));
    if (reduced.length > maxStoredLength) throw new Error('This image is too detailed to save. Try a smaller image.');
    return reduced;
  } finally {
    image.close();
    canvas.width = canvas.height = 0;
  }
}
