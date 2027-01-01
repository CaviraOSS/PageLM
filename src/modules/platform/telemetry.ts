// Server-side runtime/memory telemetry helpers for /api/v1/platform/runtime.
// This module is Node-only and intentionally not re-exported from the client
// platform facade (`index.ts`).

import { arch, cpus, freemem, platform, totalmem, uptime as systemUptime } from 'node:os';
import type { MemorySnapshot, PlatformMeasurementMode } from './types.ts';

const MEMORY_MODES = new Set<PlatformMeasurementMode>([
  'native-process-tree',
  'ua-specific-memory',
  'js-heap',
  'unavailable',
]);
const MAX_BYTES = 1_000_000_000_000_000; // 1 PB sanity bound

export interface ServerMemorySnapshot {
  rssBytes: number;
  heapTotalBytes: number;
  heapUsedBytes: number;
  externalBytes: number;
  arrayBufferBytes: number;
  systemTotalBytes: number;
  systemFreeBytes: number;
  processUptimeSeconds: number;
  systemUptimeSeconds: number;
}

export interface ServerRuntimeSnapshot {
  platform: string;
  arch: string;
  nodeVersion: string;
  pid: number;
  cpuCount: number;
  measuredAt: number;
  memory: ServerMemorySnapshot;
  notes: string[];
}

export interface PlatformTargetSupport {
  target: string;
  os: string;
  webview: string;
  bundles: string[];
  frontend: string;
}

export function serverRuntimeSnapshot(): ServerRuntimeSnapshot {
  const usage = process.memoryUsage();
  return {
    platform: platform(),
    arch: arch(),
    nodeVersion: process.version,
    pid: process.pid,
    cpuCount: cpus().length,
    measuredAt: Date.now(),
    memory: {
      rssBytes: usage.rss,
      heapTotalBytes: usage.heapTotal,
      heapUsedBytes: usage.heapUsed,
      externalBytes: usage.external,
      arrayBufferBytes: usage.arrayBuffers,
      systemTotalBytes: totalmem(),
      systemFreeBytes: freemem(),
      processUptimeSeconds: process.uptime(),
      systemUptimeSeconds: systemUptime(),
    },
    notes: [
      'Server memory is the Next.js Node.js process only; client WebView and system WebView helper memory is measured separately by the native shell or browser fallback and reported by the client.',
      'Next.js SSR and Route Handlers remain on the server; the Tauri shell loads the app over HTTPS in a single system WebView.',
    ],
  };
}

export function platformSupportMatrix(): PlatformTargetSupport[] {
  return [
    {
      target: 'web',
      os: 'any modern browser / PWA',
      webview: 'browser engine',
      bundles: ['static Next.js app', 'optional PWA manifest + service worker'],
      frontend: 'Next.js App Router',
    },
    {
      target: 'windows',
      os: 'Windows 10 1809+ / 11',
      webview: 'WebView2 (system, Chromium-based)',
      bundles: ['nsis', 'msi'],
      frontend: 'single WebView loading HTTPS Next.js app',
    },
    {
      target: 'macos',
      os: 'macOS 11+',
      webview: 'WKWebView',
      bundles: ['app', 'dmg'],
      frontend: 'single WebView loading HTTPS Next.js app',
    },
    {
      target: 'linux',
      os: 'Linux x86_64/arm64',
      webview: 'WebKitGTK 4.1',
      bundles: ['appimage', 'deb', 'rpm'],
      frontend: 'single WebView loading HTTPS Next.js app',
    },
    {
      target: 'android',
      os: 'Android 7+ (minSdk 24)',
      webview: 'Android System WebView',
      bundles: ['apk', 'aab'],
      frontend: 'single WebView loading HTTPS Next.js app',
    },
    {
      target: 'ios',
      os: 'iOS/iPadOS 15+',
      webview: 'WKWebView',
      bundles: ['signed ipa'],
      frontend: 'single WebView loading HTTPS Next.js app',
    },
  ];
}

function boundedString(value: unknown, field: string, maxLength: number, allowEmpty = false): string {
  if (typeof value !== 'string') throw new Error(`invalid client memory snapshot: ${field} must be a string`);
  if (!allowEmpty && value.length === 0) throw new Error(`invalid client memory snapshot: ${field} is empty`);
  if (value.length > maxLength) throw new Error(`invalid client memory snapshot: ${field} is too long`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
    throw new Error(`invalid client memory snapshot: ${field} contains control characters`);
  }
  return value;
}

function boundedBytes(value: unknown, field: string, nullable = false): number | null {
  if (value === null || value === undefined) {
    if (nullable) return null;
    throw new Error(`invalid client memory snapshot: ${field} is required`);
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > MAX_BYTES) {
    throw new Error(`invalid client memory snapshot: ${field} is out of range`);
  }
  return value;
}

/** Strictly validate an untrusted client memory snapshot before accepting telemetry. */
export function normalizeClientMemorySnapshot(input: unknown): MemorySnapshot {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('invalid client memory snapshot: expected an object');
  }
  const record = input as Record<string, unknown>;
  const mode = record.mode;
  if (typeof mode !== 'string' || !MEMORY_MODES.has(mode as PlatformMeasurementMode)) {
    throw new Error('invalid client memory snapshot: unknown mode');
  }
  if (typeof record.estimated !== 'boolean') {
    throw new Error('invalid client memory snapshot: estimated must be a boolean');
  }
  const totalBytes = boundedBytes(record.totalBytes, 'totalBytes') as number;
  const mainBytes = boundedBytes(record.mainBytes, 'mainBytes') as number;
  const childBytes = boundedBytes(record.childBytes, 'childBytes') as number;
  const webviewBytes = boundedBytes(record.webviewBytes, 'webviewBytes') as number;
  const heapBytes = boundedBytes(record.heapBytes, 'heapBytes', true);
  let processCount: number | null = null;
  if (record.processCount !== null && record.processCount !== undefined) {
    if (
      typeof record.processCount !== 'number' ||
      !Number.isInteger(record.processCount) ||
      record.processCount < 0 ||
      record.processCount > 1_000_000
    ) {
      throw new Error('invalid client memory snapshot: processCount is out of range');
    }
    processCount = record.processCount;
  }
  const measuredAt = record.measuredAt;
  if (typeof measuredAt !== 'number' || !Number.isFinite(measuredAt) || measuredAt < 0 || measuredAt > 4_102_444_800_000) {
    throw new Error('invalid client memory snapshot: measuredAt is out of range');
  }
  const rawNotes = record.notes;
  if (!Array.isArray(rawNotes) || rawNotes.length > 32) {
    throw new Error('invalid client memory snapshot: notes must be an array of at most 32 entries');
  }
  const notes = rawNotes.map(note => boundedString(note, 'notes[]', 400));
  return {
    platform: boundedString(record.platform, 'platform', 64),
    mode: mode as PlatformMeasurementMode,
    estimated: record.estimated,
    totalBytes,
    mainBytes,
    childBytes,
    webviewBytes,
    heapBytes,
    processCount,
    source: boundedString(record.source, 'source', 120),
    details: boundedString(record.details, 'details', 500, true),
    notes,
    measuredAt,
  };
}
