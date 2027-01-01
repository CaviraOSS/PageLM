// Shared TypeScript contracts for PageLM's platform layer. These types are
// consumed by the Next.js client (web/PWA and Tauri WebView) and by the server
// telemetry/deep-link routes, so they must stay free of DOM-only globals.

export type PlatformRuntimeKind = 'web' | 'tauri';
export type PlatformFamily = 'desktop' | 'mobile' | 'web';
export type PlatformOs =
  | 'windows'
  | 'macos'
  | 'linux'
  | 'android'
  | 'ios'
  | 'unknown';

export type PlatformMeasurementMode =
  | 'native-process-tree'
  | 'ua-specific-memory'
  | 'js-heap'
  | 'unavailable';

export interface NativeRuntimeCapabilities {
  filePicker: boolean;
  fileAccess: boolean;
  dragDrop: boolean;
  secureCredentials: boolean;
  notifications: boolean;
  systemTray: boolean;
  globalShortcuts: boolean;
  deepLinks: boolean;
  mobileShareSheet: boolean;
  externalLinks: boolean;
  windowControls: boolean;
  memoryTelemetry: boolean;
  systemWebview: string;
}

export interface PlatformRuntimeInfo {
  kind: PlatformRuntimeKind;
  family: PlatformFamily;
  os: PlatformOs;
  arch: string;
  isNative: boolean;
  isDesktop: boolean;
  isMobile: boolean;
  isWeb: boolean;
  appOrigin: string | null;
  appVersion: string | null;
  native: NativeRuntimeCapabilities;
  browser: BrowserCapabilities;
  capabilities: PlatformCapabilities;
}

export interface BrowserCapabilities {
  fileInput: boolean;
  fileSystemAccess: boolean;
  originPrivateFileSystem: boolean;
  dragAndDrop: boolean;
  notificationApi: boolean;
  webShare: boolean;
  clipboard: boolean;
  windowFullscreen: boolean;
  userAgentSpecificMemory: boolean;
  jsHeapMemory: boolean;
  serviceWorker: boolean;
  crossOriginIsolated: boolean;
}

export interface PlatformCapabilities {
  filePicker: boolean;
  fileAccess: boolean;
  dragDrop: boolean;
  secureCredentials: boolean;
  notifications: boolean;
  systemTray: boolean;
  globalShortcuts: boolean;
  deepLinks: boolean;
  mobileShareSheet: boolean;
  externalLinks: boolean;
  windowControls: boolean;
  memoryTelemetry: boolean;
}

export type NativeCommand =
  | 'platform_describe'
  | 'platform_setup_status'
  | 'platform_setup_complete'
  | 'platform_setup_locations'
  | 'platform_setup_reveal'
  | 'platform_memory_usage'
  | 'platform_grant_paths'
  | 'platform_file_action'
  | 'platform_credential_status'
  | 'platform_credential_set'
  | 'platform_credential_get'
  | 'platform_credential_delete'
  | 'platform_notification_permission'
  | 'platform_notify'
  | 'platform_share'
  | 'platform_open_external'
  | 'platform_window_control'
  | 'platform_tray_update'
  | 'platform_shortcut_register'
  | 'platform_shortcut_unregister'
  | 'platform_shortcut_list'
  | 'platform_deep_link_validate'
  | 'platform_pending_deep_link';

export interface NativeSetupSettings {
  provider?: string;
  model?: string;
  baseUrl?: string;
}

export interface NativeSetupInput {
  provider: string;
  model: string;
  baseUrl?: string;
  apiKey?: string;
}

export type NativeSetupState =
  | { state: 'required'; setupCompleted: false }
  | { state: 'complete'; setupCompleted: true; settings: NativeSetupSettings }
  | { state: 'storage-error'; setupCompleted: false; message: string };

export interface NativeMemoryProcess {
  pid: number;
  parentPid: number | null;
  name: string;
  residentBytes: number;
  isWebview: boolean;
}

export interface NativeMemorySnapshot {
  platform: string;
  available: boolean;
  totalBytes: number;
  mainBytes: number;
  childBytes: number;
  webviewBytes: number;
  processCount: number;
  processes: NativeMemoryProcess[];
  source: string;
  measurement: string;
  measuredAtUnixMs: number;
  notes: string[];
}

export interface MemorySnapshot {
  platform: string;
  mode: PlatformMeasurementMode;
  estimated: boolean;
  totalBytes: number;
  mainBytes: number;
  childBytes: number;
  webviewBytes: number;
  heapBytes: number | null;
  processCount: number | null;
  source: string;
  details: string;
  notes: string[];
  measuredAt: number;
}

export interface DeepLinkTarget {
  url: string;
  path: string;
  route: string;
  query: Array<[string, string]>;
  hash: string | null;
}

export interface DeepLinkValidation {
  valid: boolean;
  target: DeepLinkTarget | null;
  reason?: string;
  code?: string;
}

export interface ExternalUrlValidation {
  valid: boolean;
  url: string;
  scheme?: 'https' | 'mailto';
  host: string | null;
  reason?: string;
}

export interface PickedFileDescriptor {
  name: string;
  path: string | null;
  size: number | null;
  type: string;
  lastModified: number | null;
  directory: boolean;
  /** Present in browser/PWA mode only. */
  file?: BrowserFileLike;
}

export interface BrowserBlobLike {
  readonly size: number;
  readonly type: string;
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
  slice(start?: number, end?: number, contentType?: string): BrowserBlobLike;
}

export interface BrowserFileLike extends BrowserBlobLike {
  readonly name: string;
  readonly lastModified: number;
}

export interface FilePickerOptions {
  title?: string;
  multiple?: boolean;
  directory?: boolean;
  defaultPath?: string;
  filters?: Array<{ name: string; extensions: string[] }>;
}

export interface FileAccessWriteOptions {
  encoding?: 'utf8' | 'base64';
  overwrite?: boolean;
}

export interface FileAccessEntry {
  name: string;
  path: string;
  kind: 'file' | 'directory';
  size: number;
  modifiedMs: number | null;
}

export interface FileAccessStat {
  path: string;
  kind: 'file' | 'directory';
  size: number;
  modifiedMs: number | null;
}

export interface DragDropPayload {
  type: 'enter' | 'over' | 'drop' | 'leave';
  position: { x: number; y: number } | null;
  files: PickedFileDescriptor[];
}

export interface DragDropHandlers {
  onEnter?: (payload: DragDropPayload) => void;
  onOver?: (payload: DragDropPayload) => void;
  onDrop?: (payload: DragDropPayload) => void;
  onLeave?: (payload: DragDropPayload) => void;
}

export interface NativeCredentialStatus {
  available: boolean;
  backend: string;
  message: string;
}

export interface CredentialOverviewEntry {
  name: string;
  configured: boolean;
  source: 'vault' | 'environment' | 'native' | 'none';
  encryptedAtRest: boolean;
}

export interface CredentialSaveResult {
  name: string;
  storage: 'os-keychain' | 'server-vault' | 'unavailable';
  encryptedAtRest: boolean;
  syncedToServerVault: boolean;
}

export interface NotificationOptions {
  title: string;
  body: string;
  tag?: string;
  silent?: boolean;
}

export interface NotificationResult {
  delivered: boolean;
  method: 'native' | 'web-notification' | 'unavailable';
  permission: 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale' | 'unsupported';
}

export type TrayAction =
  | 'open'
  | 'new-chat'
  | 'quick-focus-timer'
  | 'toggle-low-resource'
  | 'quit';

export interface TrayState {
  lowResource?: boolean;
  focusTimerActive?: boolean;
  tooltip?: string;
}

export type GlobalShortcutAction =
  | 'quick-summon'
  | 'new-chat'
  | 'quick-focus-timer'
  | 'toggle-low-resource';

export interface ShortcutRegistration {
  action: string;
  registered: boolean;
  accelerator: string | null;
  fallback: boolean;
  reason: string | null;
}

export interface ShortcutList {
  platform: string;
  supported: boolean;
  shortcuts: Array<{ action: string; accelerator: string }>;
}

export interface ShareRequest {
  title?: string;
  text?: string;
  url?: string;
}

export interface ShareResult {
  shared: boolean;
  method: 'native' | 'web-share' | 'clipboard' | 'unavailable';
  reason?: string;
}

export type WindowAction =
  | 'minimize'
  | 'toggle-maximize'
  | 'maximize'
  | 'unmaximize'
  | 'close'
  | 'fullscreen'
  | 'focus'
  | 'show'
  | 'hide'
  | 'start-dragging'
  | 'state';

export interface WindowState {
  maximized: boolean;
  fullscreen: boolean;
  focused: boolean;
  minimized: boolean;
  visible: boolean;
}

export interface PlatformErrorDetails {
  code: string;
  cause?: unknown;
}

export class PlatformError extends Error {
  readonly code: string;
  readonly cause?: unknown;

  constructor(code: string, message: string, cause?: unknown) {
    super(message);
    this.name = 'PlatformError';
    this.code = code;
    this.cause = cause;
  }
}

export const PLATFORM_STACK_VERSION = '1.0.0';
