// Total application memory telemetry.
//
// Native shell: Rust walks the process tree (Linux /proc, macOS ps, Windows
// PowerShell CIM) and sums RSS for the main process and all descendants,
// including system WebView helper processes.
// Web/PWA: uses performance.measureUserAgentSpecificMemory() when available
// (requires cross-origin isolation), otherwise the JS heap fallback, and says
// honestly that WebView/DOM/GPU memory is not included.

import { getRuntimePerformance } from './globals.ts';
import { getPlatformRuntimeInfo, invokeNative, isTauriRuntime } from './runtime.ts';
import {
  PlatformError,
  type MemorySnapshot,
  type NativeMemorySnapshot,
  type PlatformMeasurementMode,
} from './types.ts';

export function formatBytes(bytes: number, fractionDigits = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 ? 0 : fractionDigits;
  return `${value.toFixed(digits)} ${units[unit]}`;
}

function toWebSnapshot(
  platform: string,
  mode: PlatformMeasurementMode,
  fields: Partial<MemorySnapshot>,
): MemorySnapshot {
  return {
    platform,
    mode,
    estimated: fields.estimated ?? false,
    totalBytes: fields.totalBytes ?? 0,
    mainBytes: fields.mainBytes ?? 0,
    childBytes: fields.childBytes ?? 0,
    webviewBytes: fields.webviewBytes ?? 0,
    heapBytes: fields.heapBytes ?? null,
    processCount: fields.processCount ?? null,
    source: fields.source ?? mode,
    details: fields.details ?? '',
    notes: fields.notes ?? [],
    measuredAt: fields.measuredAt ?? Date.now(),
  };
}

/** Ask the Rust shell for the total RSS of the PageLM process tree. */
export async function measureNativeMemory(): Promise<MemorySnapshot> {
  if (!isTauriRuntime()) {
    throw new PlatformError('native_unavailable', 'Native memory telemetry requires the Tauri shell');
  }
  const raw = await invokeNative<NativeMemorySnapshot>('platform_memory_usage');
  const notes = Array.isArray(raw.notes) ? raw.notes.filter(note => typeof note === 'string') : [];
  return {
    platform: raw.platform || 'unknown',
    mode: 'native-process-tree',
    estimated: true,
    totalBytes: Number.isFinite(raw.totalBytes) ? raw.totalBytes : 0,
    mainBytes: Number.isFinite(raw.mainBytes) ? raw.mainBytes : 0,
    childBytes: Number.isFinite(raw.childBytes) ? raw.childBytes : 0,
    webviewBytes: Number.isFinite(raw.webviewBytes) ? raw.webviewBytes : 0,
    heapBytes: null,
    processCount: Number.isFinite(raw.processCount) ? raw.processCount : null,
    source: raw.source || 'native-process-tree',
    details: `${raw.processCount ?? 0} process${raw.processCount === 1 ? '' : 'es'} in the PageLM tree, ${formatBytes(raw.webviewBytes ?? 0)} in WebView helper processes`,
    notes,
    measuredAt: Number.isFinite(raw.measuredAtUnixMs) ? raw.measuredAtUnixMs : Date.now(),
  };
}

/** Browser/PWA measurement with honest fallbacks. */
export async function measureWebMemory(): Promise<MemorySnapshot> {
  const runtime = getPlatformRuntimeInfo();
  const perf = getRuntimePerformance();
  if (perf?.measureUserAgentSpecificMemory) {
    try {
      const result = await perf.measureUserAgentSpecificMemory();
      const bytes = Number(result?.bytes);
      if (Number.isFinite(bytes) && bytes >= 0) {
        const breakdownTotal = Array.isArray(result?.breakdown)
          ? result.breakdown.reduce((sum, item) => sum + (Number.isFinite(Number(item?.bytes)) ? Number(item.bytes) : 0), 0)
          : null;
        return toWebSnapshot(runtime.os, 'ua-specific-memory', {
          estimated: false,
          totalBytes: bytes,
          mainBytes: bytes,
          source: 'performance.measureUserAgentSpecificMemory',
          details: `Cross-origin-isolated agent memory measurement${breakdownTotal !== null ? ` (breakdown sum ${formatBytes(breakdownTotal)})` : ''}`,
          notes: [
            'Measures memory attributed to this JavaScript agent across its workers and iframes.',
            'Browser processes and GPU memory are outside this API; it does not equal total process RSS.',
          ],
        });
      }
    } catch {
      // Fall through to js heap or unavailable.
    }
  }
  const heap = perf?.memory;
  if (heap && typeof heap.usedJSHeapSize === 'number') {
    const used = heap.usedJSHeapSize;
    const total = typeof heap.totalJSHeapSize === 'number' ? heap.totalJSHeapSize : null;
    const limit = typeof heap.jsHeapSizeLimit === 'number' ? heap.jsHeapSizeLimit : null;
    return toWebSnapshot(runtime.os, 'js-heap', {
      estimated: true,
      totalBytes: used,
      mainBytes: used,
      heapBytes: used,
      source: 'performance.memory',
      details: `JS heap ${formatBytes(used)}${total !== null ? ` of ${formatBytes(total)} allocated` : ''}${limit !== null ? ` (limit ${formatBytes(limit)})` : ''}`,
      notes: [
        'JS heap only. DOM, WebView renderer, compositor and GPU memory are not included, so this is not total application memory.',
        'Use the desktop/mobile native shell for process-tree RSS including WebView helper processes.',
      ],
    });
  }
  return toWebSnapshot(runtime.os, 'unavailable', {
    source: 'unavailable',
    details: 'No browser memory measurement API is available in this runtime',
    notes: [
      'performance.measureUserAgentSpecificMemory() requires cross-origin isolation (COOP/COEP) and performance.memory is Chromium-specific.',
      'No memory number is fabricated when neither API is available.',
    ],
  });
}

/** Measure total application memory using the best mechanism for this runtime. */
export async function getMemoryTelemetry(): Promise<MemorySnapshot> {
  if (isTauriRuntime()) {
    try {
      return await measureNativeMemory();
    } catch (error) {
      const fallback = await measureWebMemory();
      fallback.notes = [
        ...fallback.notes,
        `Native process-tree telemetry failed (${error instanceof Error ? error.message : 'unknown error'}); showing WebView heap fallback.`,
      ];
      return fallback;
    }
  }
  return measureWebMemory();
}

export function formatMemorySnapshot(snapshot: MemorySnapshot): string {
  if (snapshot.mode === 'unavailable') return 'Memory unavailable';
  if (snapshot.mode === 'native-process-tree') {
    return `${formatBytes(snapshot.totalBytes)} total (${formatBytes(snapshot.webviewBytes)} WebView)`;
  }
  if (snapshot.mode === 'ua-specific-memory') return `${formatBytes(snapshot.totalBytes)} agent memory`;
  return `${formatBytes(snapshot.totalBytes)} JS heap (estimate)`;
}
