// DOM structural types used by the browser/PWA fallbacks. The backend
// TypeScript target intentionally does not include the DOM lib, so browser
// globals are reached through these narrow interfaces instead of ambient
// `window`/`document` declarations. This also keeps the modules testable in Node.

import type { BrowserFileLike } from './types.ts';

export interface TauriInternals {
  invoke<T = unknown>(
    cmd: string,
    args?: Record<string, unknown>,
    options?: unknown,
  ): Promise<T>;
  transformCallback?(callback: (payload: unknown) => void, once?: boolean): number;
  metadata?: {
    currentWindow?: { label?: string };
    currentWebview?: { label?: string };
  };
}

export interface TauriLegacyGlobal {
  core?: {
    invoke<T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T>;
  };
  event?: {
    listen<T = unknown>(
      event: string,
      handler: (event: { payload: T }) => void,
    ): Promise<() => void>;
  };
}

export interface RuntimeWindowLike {
  __TAURI_INTERNALS__?: TauriInternals;
  __TAURI__?: TauriLegacyGlobal;
  __TAURI_EVENT_PLUGIN_INTERNALS__?: {
    unregisterListener?: (event: string, handlerId: number) => void;
  };
  location?: {
    href?: string;
    origin?: string;
    protocol?: string;
    pathname?: string;
  };
  Notification?: NotificationConstructor;
  showOpenFilePicker?: (options?: Record<string, unknown>) => Promise<FileSystemFileHandleLike[]>;
  showSaveFilePicker?: (options?: Record<string, unknown>) => Promise<FileSystemFileHandleLike>;
  open?: (url: string, target?: string, features?: string) => unknown;
  close?: () => void;
  addEventListener?: EventTargetLike['addEventListener'];
  removeEventListener?: EventTargetLike['removeEventListener'];
}

export interface EventTargetLike {
  addEventListener(type: string, listener: (event: never) => void, options?: unknown): void;
  removeEventListener(type: string, listener: (event: never) => void, options?: unknown): void;
}

export interface StyleLike {
  [key: string]: string;
}

export interface ElementLike {
  tagName?: string;
  style?: StyleLike;
  files?: FileListLike | null;
  value?: string;
  accept?: string;
  type?: string;
  multiple?: boolean;
  click?(): void;
  remove?(): void;
  setAttribute?(name: string, value: string): void;
  addEventListener?(type: string, listener: (event: unknown) => void): void;
  removeEventListener?(type: string, listener: (event: unknown) => void): void;
  appendChild?(child: unknown): unknown;
  requestFullscreen?: () => Promise<void>;
}

export interface DocumentLike {
  createElement(tag: string): ElementLike;
  documentElement?: ElementLike;
  body?: ElementLike;
  fullscreenElement?: ElementLike | null;
  exitFullscreen?: () => Promise<void>;
  addEventListener(type: string, listener: (event: never) => void, options?: unknown): void;
  removeEventListener(type: string, listener: (event: never) => void, options?: unknown): void;
  hidden?: boolean;
  visibilityState?: string;
}

export interface FileListLike {
  readonly length: number;
  item(index: number): BrowserFileLike | null;
  [index: number]: BrowserFileLike;
}

export interface DragEventLike {
  preventDefault(): void;
  stopPropagation?(): void;
  dataTransfer?: DataTransferLike | null;
  clientX?: number;
  clientY?: number;
  relatedTarget?: unknown;
}

export interface DataTransferLike {
  files?: FileListLike | null;
  types?: readonly string[] | string[];
  dropEffect?: string;
  effectAllowed?: string;
}

export interface ShareDataLike {
  title?: string;
  text?: string;
  url?: string;
}

export interface NavigatorLike {
  userAgent?: string;
  platform?: string;
  userAgentData?: {
    platform?: string;
    mobile?: boolean;
  };
  share?: (data: ShareDataLike) => Promise<void>;
  clipboard?: {
    writeText?: (text: string) => Promise<void>;
  };
  storage?: {
    getDirectory?: () => Promise<FileSystemDirectoryHandleLike>;
    estimate?: () => Promise<{ usage?: number; quota?: number }>;
  };
  serviceWorker?: {
    register?: (url: string, options?: Record<string, unknown>) => Promise<unknown>;
    controller?: unknown;
  };
}

export interface NotificationOptionsLike {
  body?: string;
  tag?: string;
  silent?: boolean;
  icon?: string;
}

export interface NotificationInstance {
  close?(): void;
  onclick?: (() => void) | null;
}

export interface NotificationConstructor {
  new (title: string, options?: NotificationOptionsLike): NotificationInstance;
  readonly permission?: string;
  requestPermission?: () => Promise<string>;
}

export interface FileSystemWritableLike {
  write(data: Blob | string | ArrayBuffer | ArrayBufferView): Promise<void>;
  close(): Promise<void>;
  abort?(): Promise<void>;
}

export interface FileSystemFileHandleLike {
  readonly kind?: string;
  readonly name: string;
  getFile?: () => Promise<BrowserFileLike>;
  createWritable?: (options?: Record<string, unknown>) => Promise<FileSystemWritableLike>;
}

export interface FileSystemDirectoryHandleLike {
  readonly kind?: string;
  readonly name?: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FileSystemDirectoryHandleLike>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileSystemFileHandleLike>;
  removeEntry?(name: string, options?: { recursive?: boolean }): Promise<void>;
  entries?(): AsyncIterableIterator<[string, { kind?: string; name?: string }]>;
  keys?(): AsyncIterableIterator<string>;
}

export interface PerformanceMemoryLike {
  usedJSHeapSize?: number;
  totalJSHeapSize?: number;
  jsHeapSizeLimit?: number;
}

export interface PerformanceLike {
  measureUserAgentSpecificMemory?: () => Promise<{
    bytes?: number;
    breakdown?: Array<{ bytes?: number; attribution?: unknown[] }>;
  }>;
  memory?: PerformanceMemoryLike;
}

export function getRuntimeWindow(): RuntimeWindowLike | null {
  const global = globalThis as unknown as { window?: RuntimeWindowLike };
  if (global.window) return global.window;
  const self = globalThis as unknown as RuntimeWindowLike;
  if (self.__TAURI_INTERNALS__ || self.__TAURI__) return self;
  return null;
}

export function getRuntimeDocument(): DocumentLike | null {
  const global = globalThis as unknown as { document?: DocumentLike };
  return global.document ?? null;
}

export function getRuntimeNavigator(): NavigatorLike | null {
  const global = globalThis as unknown as { navigator?: NavigatorLike };
  return global.navigator ?? null;
}

export function getRuntimePerformance(): PerformanceLike | null {
  const global = globalThis as unknown as { performance?: PerformanceLike };
  return global.performance ?? null;
}

export function getNotificationConstructor(): NotificationConstructor | null {
  const global = globalThis as unknown as { Notification?: NotificationConstructor };
  const fromGlobal = global.Notification;
  if (typeof fromGlobal === 'function') return fromGlobal;
  const fromWindow = getRuntimeWindow()?.Notification;
  return typeof fromWindow === 'function' ? fromWindow : null;
}

export function getGlobalFlag(name: string): unknown {
  return (globalThis as unknown as Record<string, unknown>)[name];
}
