// Platform runtime detection and the single safe bridge to Tauri 2 IPC.
// Tauri 2 exposes `window.__TAURI_INTERNALS__.invoke`; browser/PWA mode never
// reaches any native command and uses the documented web fallbacks instead.

import {
  getGlobalFlag,
  getRuntimeDocument,
  getRuntimeNavigator,
  getRuntimePerformance,
  getRuntimeWindow,
  type TauriInternals,
  type TauriLegacyGlobal,
} from './globals.ts';
import type {
  BrowserCapabilities,
  NativeCommand,
  NativeRuntimeCapabilities,
  PlatformCapabilities,
  PlatformFamily,
  PlatformOs,
  PlatformRuntimeInfo,
} from './types.ts';
import { PlatformError } from './types.ts';

export const PLATFORM_EVENTS = {
  ready: 'platform://ready',
  trayAction: 'platform://tray-action',
  shortcut: 'platform://shortcut',
  deepLink: 'platform://deep-link',
  deepLinkRejected: 'platform://deep-link-rejected',
} as const;

export interface NativeRuntimeDescription {
  app: string;
  version: string;
  os: string;
  arch: string;
  family: 'desktop' | 'mobile';
  platformKind: string;
  appOrigin: string;
  isDebug: boolean;
  originLocked: boolean;
  capabilities: NativeRuntimeCapabilities;
  credentialBackend: string;
  transport: string;
}

type InvokeFn = <T = unknown>(cmd: string, args?: Record<string, unknown>, options?: unknown) => Promise<T>;

function getTauriInternals(): TauriInternals | null {
  const win = getRuntimeWindow();
  const internals = win?.__TAURI_INTERNALS__ ?? getGlobalFlag('__TAURI_INTERNALS__');
  if (internals && typeof (internals as TauriInternals).invoke === 'function') {
    return internals as TauriInternals;
  }
  return null;
}

function getTauriLegacy(): TauriLegacyGlobal | null {
  const win = getRuntimeWindow();
  const legacy = win?.__TAURI__ ?? getGlobalFlag('__TAURI__');
  if (legacy && typeof (legacy as TauriLegacyGlobal).core?.invoke === 'function') {
    return legacy as TauriLegacyGlobal;
  }
  return null;
}

export function isTauriRuntime(): boolean {
  return getTauriInternals() !== null || getTauriLegacy() !== null;
}

export function getTauriWindowLabel(): string {
  const internals = getTauriInternals();
  return internals?.metadata?.currentWindow?.label || 'main';
}

export function getNativeInvoke(): InvokeFn | null {
  const internals = getTauriInternals();
  if (internals) {
    const invoke = internals.invoke;
    return <T>(cmd: string, args?: Record<string, unknown>, options?: unknown) =>
      invoke.call(internals, cmd, args, options) as Promise<T>;
  }
  const legacy = getTauriLegacy();
  if (legacy?.core) {
    const core = legacy.core;
    return <T>(cmd: string, args?: Record<string, unknown>) => core.invoke<T>(cmd, args);
  }
  return null;
}

function nativeErrorMessage(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return 'native command failed';
}

/** Invoke a PageLM or Tauri plugin command. Rejects cleanly outside Tauri. */
export async function invokeNative<T = unknown>(
  command: NativeCommand | string,
  args?: Record<string, unknown>,
): Promise<T> {
  const invoke = getNativeInvoke();
  if (!invoke) {
    throw new PlatformError('native_unavailable', `Native command ${command} is unavailable in this runtime`);
  }
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    throw new PlatformError('native_command_failed', nativeErrorMessage(error), error);
  }
}

export interface NativeEventEnvelope {
  event?: string;
  id?: number;
  payload?: unknown;
}

function extractEventPayload<T>(raw: unknown): T {
  if (raw && typeof raw === 'object' && 'payload' in raw) {
    return (raw as { payload: T }).payload;
  }
  return raw as T;
}

/**
 * Subscribe to a Tauri event without bundling `@tauri-apps/api`.
 * Returns an unsubscribe function. Outside Tauri this throws native_unavailable.
 */
export async function listenNativeEvent<T>(
  event: string,
  handler: (payload: T) => void,
): Promise<() => void> {
  const legacy = getTauriLegacy();
  if (legacy?.event && typeof legacy.event.listen === 'function') {
    const unlisten = await legacy.event.listen<T>(event, envelope => handler(envelope.payload));
    return () => {
      void Promise.resolve(unlisten()).catch(() => undefined);
    };
  }
  const internals = getTauriInternals();
  const invoke = getNativeInvoke();
  if (!internals || !invoke) {
    throw new PlatformError('native_unavailable', 'Tauri event bridge is unavailable in this runtime');
  }
  if (typeof internals.transformCallback !== 'function') {
    throw new PlatformError('native_unavailable', 'Tauri callback bridge is unavailable in this runtime');
  }
  let registered = false;
  let handlerId = 0;
  let eventId: number | null = null;
  handlerId = internals.transformCallback(raw => {
    if (!registered) return;
    handler(extractEventPayload<T>(raw));
  });
  eventId = await invoke<number>('plugin:event|listen', {
    event,
    target: { kind: 'Any' },
    handler: handlerId,
  });
  registered = true;
  return () => {
    if (!registered) return;
    registered = false;
    const internalsWindow = getRuntimeWindow();
    const eventInternals = internalsWindow?.__TAURI_EVENT_PLUGIN_INTERNALS__ ?? getGlobalFlag('__TAURI_EVENT_PLUGIN_INTERNALS__');
    try {
      (eventInternals as { unregisterListener?: (name: string, id: number) => void } | undefined)?.unregisterListener?.(event, handlerId);
    } catch {}
    if (eventId !== null) {
      void invoke('plugin:event|unlisten', { event, eventId }).catch(() => undefined);
    }
  };
}

function detectOsFromEnvironment(): PlatformOs {
  const nav = getRuntimeNavigator();
  const candidates = [
    nav?.userAgentData?.platform,
    nav?.platform,
    nav?.userAgent,
  ].filter((value): value is string => typeof value === 'string' && value.length > 0);
  for (const candidate of candidates) {
    const value = candidate.toLowerCase();
    if (/android/.test(value)) return 'android';
    if (/iphone|ipad|ipod|ios/.test(value) || (/mac/.test(value) && nav?.userAgentData?.mobile)) return 'ios';
    if (/win/.test(value)) return 'windows';
    if (/mac|darwin/.test(value)) return 'macos';
    if (/linux|x11/.test(value)) return 'linux';
  }
  const nodeProcess = (globalThis as unknown as { process?: { platform?: string } }).process;
  const nodePlatform = nodeProcess?.platform;
  if (nodePlatform === 'win32') return 'windows';
  if (nodePlatform === 'darwin') return 'macos';
  if (nodePlatform === 'linux') return 'linux';
  if (nodePlatform === 'android') return 'android';
  return 'unknown';
}

function normalizeOs(value: string): PlatformOs {
  const normalized = value.toLowerCase();
  if (normalized === 'windows' || normalized === 'win32') return 'windows';
  if (normalized === 'macos' || normalized === 'darwin') return 'macos';
  if (normalized === 'linux') return 'linux';
  if (normalized === 'android') return 'android';
  if (normalized === 'ios') return 'ios';
  return 'unknown';
}

export function detectBrowserCapabilities(): BrowserCapabilities {
  const win = getRuntimeWindow();
  const nav = getRuntimeNavigator();
  const doc = getRuntimeDocument();
  const perf = getRuntimePerformance();
  const winRecord = (win ?? {}) as unknown as Record<string, unknown>;
  return {
    fileInput: typeof doc?.createElement === 'function',
    fileSystemAccess:
      typeof winRecord.showOpenFilePicker === 'function' ||
      typeof winRecord.showSaveFilePicker === 'function',
    originPrivateFileSystem: typeof nav?.storage?.getDirectory === 'function',
    dragAndDrop: typeof win?.addEventListener === 'function' && (typeof winRecord.DataTransfer !== 'undefined' || typeof doc?.createElement === 'function'),
    notificationApi: typeof (getGlobalFlag('Notification') ?? win?.Notification) === 'function',
    webShare: typeof nav?.share === 'function',
    clipboard: typeof nav?.clipboard?.writeText === 'function',
    windowFullscreen: typeof doc?.documentElement?.requestFullscreen === 'function',
    userAgentSpecificMemory: typeof perf?.measureUserAgentSpecificMemory === 'function',
    jsHeapMemory: typeof perf?.memory?.usedJSHeapSize === 'number',
    serviceWorker: typeof nav?.serviceWorker?.register === 'function',
    crossOriginIsolated: getGlobalFlag('crossOriginIsolated') === true,
  };
}

function emptyNativeCapabilities(systemWebview = ''): NativeRuntimeCapabilities {
  return {
    filePicker: false,
    fileAccess: false,
    dragDrop: false,
    secureCredentials: false,
    notifications: false,
    systemTray: false,
    globalShortcuts: false,
    deepLinks: false,
    mobileShareSheet: false,
    externalLinks: false,
    windowControls: false,
    memoryTelemetry: false,
    systemWebview,
  };
}

function assumedNativeCapabilities(os: PlatformOs): NativeRuntimeCapabilities {
  const desktop = os === 'windows' || os === 'macos' || os === 'linux';
  const mobile = os === 'android' || os === 'ios';
  return {
    filePicker: true,
    fileAccess: true,
    dragDrop: true,
    secureCredentials: desktop,
    notifications: true,
    systemTray: desktop,
    globalShortcuts: desktop,
    deepLinks: true,
    mobileShareSheet: mobile || os === 'macos' || os === 'windows',
    externalLinks: true,
    windowControls: desktop,
    memoryTelemetry: true,
    systemWebview: '',
  };
}

function mergeCapabilities(
  native: NativeRuntimeCapabilities,
  browser: BrowserCapabilities,
  isTauri: boolean,
): PlatformCapabilities {
  return {
    filePicker: native.filePicker || browser.fileInput || browser.fileSystemAccess,
    fileAccess: native.fileAccess || browser.originPrivateFileSystem,
    dragDrop: native.dragDrop || browser.dragAndDrop,
    // Native OS store or PageLM's server-side AES-256-GCM vault is always available.
    secureCredentials: true,
    notifications: native.notifications || browser.notificationApi,
    systemTray: isTauri && native.systemTray,
    globalShortcuts: isTauri && native.globalShortcuts,
    deepLinks: native.deepLinks || !isTauri,
    mobileShareSheet: native.mobileShareSheet || browser.webShare || browser.clipboard,
    externalLinks: true,
    windowControls: native.windowControls || browser.windowFullscreen,
    // Native process-tree telemetry or the WebView heap fallback.
    memoryTelemetry: true,
  };
}

function buildRuntimeInfo(
  description: NativeRuntimeDescription | null,
): PlatformRuntimeInfo {
  const isTauri = isTauriRuntime();
  const browser = detectBrowserCapabilities();
  const detectedOs = detectOsFromEnvironment();
  const os = isTauri
    ? description
      ? normalizeOs(description.os)
      : detectedOs
    : detectedOs;
  const kind = isTauri ? 'tauri' : 'web';
  const family: PlatformFamily = isTauri
    ? description?.family ?? (os === 'android' || os === 'ios' ? 'mobile' : 'desktop')
    : 'web';
  const native = isTauri
    ? description?.capabilities ?? assumedNativeCapabilities(os)
    : emptyNativeCapabilities();
  const win = getRuntimeWindow();
  const appOrigin = isTauri
    ? description?.appOrigin ?? (win?.location?.origin || null)
    : win?.location?.origin || null;
  return {
    kind,
    family,
    os,
    arch: description?.arch ?? (globalThis as unknown as { process?: { arch?: string } }).process?.arch ?? 'unknown',
    isNative: isTauri,
    isDesktop: isTauri && (os === 'windows' || os === 'macos' || os === 'linux'),
    isMobile: isTauri && (os === 'android' || os === 'ios'),
    isWeb: !isTauri,
    appOrigin,
    appVersion: description?.version ?? null,
    native,
    browser,
    capabilities: mergeCapabilities(native, browser, isTauri),
  };
}

let cachedDescription: NativeRuntimeDescription | null = null;
let cachedRuntime: PlatformRuntimeInfo | null = null;
let initPromise: Promise<PlatformRuntimeInfo> | null = null;

/** Synchronous runtime snapshot; native capability details arrive via `initializePlatformRuntime`. */
export function getPlatformRuntimeInfo(): PlatformRuntimeInfo {
  if (!cachedRuntime) {
    cachedRuntime = buildRuntimeInfo(cachedDescription);
  } else if (cachedRuntime.kind !== (isTauriRuntime() ? 'tauri' : 'web')) {
    cachedRuntime = buildRuntimeInfo(cachedDescription);
  }
  return cachedRuntime;
}

/** Query the native shell (when present) for authoritative platform capabilities. */
export async function initializePlatformRuntime(force = false): Promise<PlatformRuntimeInfo> {
  if (!isTauriRuntime()) {
    cachedRuntime = buildRuntimeInfo(null);
    return cachedRuntime;
  }
  if (force && initPromise) {
    initPromise = null;
  }
  if (!initPromise) {
    initPromise = (async () => {
      try {
        cachedDescription = await invokeNative<NativeRuntimeDescription>('platform_describe');
      } catch {
        cachedDescription = null;
      }
      cachedRuntime = buildRuntimeInfo(cachedDescription);
      return cachedRuntime;
    })();
  }
  return initPromise;
}

export function getNativeRuntimeDescription(): NativeRuntimeDescription | null {
  return cachedDescription;
}

/** Test helper: clear cached detection state. */
export function resetPlatformRuntimeCache(): void {
  cachedDescription = null;
  cachedRuntime = null;
  initPromise = null;
}
