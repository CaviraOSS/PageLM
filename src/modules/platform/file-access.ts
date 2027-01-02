// Scoped native file access + browser OPFS/Blob fallback.
//
// In Tauri, every path must have been granted via the native dialog grant
// command (or live in the app's sandbox root); the Rust side rejects path
// traversal, symlinks and hidden dotfiles. In the browser, relative virtual
// paths map to the Origin Private File System and exports use Blob downloads.

import {
  getRuntimeDocument,
  getRuntimeNavigator,
  getRuntimeWindow,
  type FileSystemDirectoryHandleLike,
  type FileSystemFileHandleLike,
  type FileSystemWritableLike,
} from './globals.ts';
import { invokeNative, isTauriRuntime } from './runtime.ts';
import { PlatformError, type FileAccessEntry, type FileAccessStat } from './types.ts';

const MAX_READ_BYTES = 32 * 1024 * 1024;
const RESERVED_NAMES = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

/** Validate a portable relative path (mirrors Rust `validate_relative_path`). */
export function normalizeVirtualPath(raw: string): string {
  if (typeof raw !== 'string' || !raw) {
    throw new PlatformError('invalid_path', 'path is empty');
  }
  if (raw.length > 4096) throw new PlatformError('path_too_long', 'path is too long');
  if (raw.startsWith('/')) throw new PlatformError('absolute_path', 'relative path expected');
  if (raw.includes('\\')) throw new PlatformError('invalid_path', 'backslashes are not accepted in portable paths');
  for (const char of raw) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) throw new PlatformError('invalid_path', 'path contains control characters');
  }
  const segments = raw.split('/');
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..') {
      throw new PlatformError('invalid_path', 'path contains an empty or relative segment');
    }
    if (segment.startsWith('.')) {
      throw new PlatformError('dotfile_forbidden', 'hidden files and directories are not accessible');
    }
    if (segment.length > 255) throw new PlatformError('path_too_long', 'path segment is too long');
    if (segment.endsWith('.') || segment.endsWith(' ')) {
      throw new PlatformError('invalid_path', 'path segment may not end with a dot or space');
    }
    if (/[<>:"|?*\u0000-\u001f\u007f]/.test(segment)) {
      throw new PlatformError('invalid_path', 'path segment contains disallowed characters');
    }
    const stem = segment.split('.')[0]?.toLowerCase() ?? segment.toLowerCase();
    if (RESERVED_NAMES.has(stem)) {
      throw new PlatformError('reserved_name', 'path segment uses a reserved device name');
    }
  }
  return segments.join('/');
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let output = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0;
    const second = bytes[index + 1] ?? 0;
    const third = bytes[index + 2] ?? 0;
    const combined = (first << 16) | (second << 8) | third;
    output += BASE64_ALPHABET[(combined >> 18) & 63];
    output += BASE64_ALPHABET[(combined >> 12) & 63];
    output += index + 1 < bytes.length ? BASE64_ALPHABET[(combined >> 6) & 63] : '=';
    output += index + 2 < bytes.length ? BASE64_ALPHABET[combined & 63] : '=';
  }
  return output;
}

export function base64ToBytes(input: string): Uint8Array {
  const clean = input.replace(/[\r\n\s]/g, '');
  if (clean.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) {
    throw new PlatformError('invalid_base64', 'value is not valid base64');
  }
  const lookup = new Map<string, number>();
  for (let index = 0; index < BASE64_ALPHABET.length; index += 1) lookup.set(BASE64_ALPHABET[index], index);
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const output = new Uint8Array((clean.length / 4) * 3 - padding);
  let cursor = 0;
  for (let index = 0; index < clean.length; index += 4) {
    const a = lookup.get(clean[index]) ?? 0;
    const b = lookup.get(clean[index + 1]) ?? 0;
    const c = clean[index + 2] === '=' ? 0 : lookup.get(clean[index + 2]) ?? 0;
    const d = clean[index + 3] === '=' ? 0 : lookup.get(clean[index + 3]) ?? 0;
    const combined = (a << 18) | (b << 12) | (c << 6) | d;
    if (cursor < output.length) output[cursor++] = (combined >> 16) & 255;
    if (cursor < output.length) output[cursor++] = (combined >> 8) & 255;
    if (cursor < output.length) output[cursor++] = combined & 255;
  }
  return output;
}

function textToBytes(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index) & 255;
  return bytes;
}

function bytesToText(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
  return Array.from(bytes, byte => String.fromCharCode(byte)).join('');
}

async function requireOpfsRoot(): Promise<FileSystemDirectoryHandleLike> {
  const nav = getRuntimeNavigator();
  if (typeof nav?.storage?.getDirectory !== 'function') {
    throw new PlatformError('opfs_unavailable', 'Origin Private File System is unavailable in this browser');
  }
  return nav.storage.getDirectory();
}

async function opfsDirectory(path: string, create: boolean): Promise<FileSystemDirectoryHandleLike> {
  const normalized = normalizeVirtualPath(path);
  let handle = await requireOpfsRoot();
  for (const segment of normalized.split('/')) {
    handle = await handle.getDirectoryHandle(segment, { create });
  }
  return handle;
}

async function opfsParentAndName(path: string): Promise<{ parent: FileSystemDirectoryHandleLike; name: string; normalized: string }> {
  const normalized = normalizeVirtualPath(path);
  const segments = normalized.split('/');
  const name = segments.pop()!;
  let parent = await requireOpfsRoot();
  for (const segment of segments) {
    parent = await parent.getDirectoryHandle(segment, { create: true });
  }
  return { parent, name, normalized };
}

interface NativeFileActionResult {
  action: string;
  path: string;
  content?: string;
  encoding?: string;
  bytes?: number;
  kind?: string;
  modifiedMs?: number;
  entries?: FileAccessEntry[];
}

async function nativeAction(request: Record<string, unknown>): Promise<NativeFileActionResult> {
  return invokeNative<NativeFileActionResult>('platform_file_action', { request });
}

/** Grant selected paths (only needed in Tauri; valid paths raise in browser mode). */
export async function grantPaths(paths: string[]): Promise<Array<{ path: string; directory: boolean }>> {
  if (!isTauriRuntime()) {
    throw new PlatformError('native_unavailable', 'Path grants are only available in the native shell');
  }
  if (!Array.isArray(paths) || paths.length === 0 || paths.length > 64) {
    throw new PlatformError('invalid_path', 'provide 1-64 paths to grant');
  }
  return invokeNative('platform_grant_paths', { paths });
}

export async function readFileText(path: string, options: { maxBytes?: number } = {}): Promise<string> {
  if (isTauriRuntime()) {
    const maxBytes = options.maxBytes ?? MAX_READ_BYTES;
    if (!Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_READ_BYTES) {
      throw new PlatformError('invalid_option', 'maxBytes is out of range');
    }
    const result = await nativeAction({ action: 'read', path, encoding: 'utf8', maxBytes });
    return result.content ?? '';
  }
  const normalized = normalizeVirtualPath(path);
  const { parent, name } = await opfsParentAndName(normalized);
  const fileHandle: FileSystemFileHandleLike = await parent.getFileHandle(name, { create: false });
  const file = await fileHandle.getFile?.();
  if (!file) throw new PlatformError('file_unavailable', 'virtual file could not be read');
  if (typeof options.maxBytes === 'number' && file.size > options.maxBytes) {
    throw new PlatformError('file_too_large', 'file exceeds the allowed read size');
  }
  return file.text();
}

export async function readFileBase64(path: string, options: { maxBytes?: number } = {}): Promise<string> {
  if (isTauriRuntime()) {
    const maxBytes = options.maxBytes ?? MAX_READ_BYTES;
    if (!Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_READ_BYTES) {
      throw new PlatformError('invalid_option', 'maxBytes is out of range');
    }
    const result = await nativeAction({ action: 'read', path, encoding: 'base64', maxBytes });
    return result.content ?? '';
  }
  const normalized = normalizeVirtualPath(path);
  const { parent, name } = await opfsParentAndName(normalized);
  const fileHandle = await parent.getFileHandle(name, { create: false });
  const file = await fileHandle.getFile?.();
  if (!file) throw new PlatformError('file_unavailable', 'virtual file could not be read');
  if (typeof options.maxBytes === 'number' && file.size > options.maxBytes) {
    throw new PlatformError('file_too_large', 'file exceeds the allowed read size');
  }
  return bytesToBase64(new Uint8Array(await file.arrayBuffer()));
}

async function writeVirtualBytes(path: string, bytes: Uint8Array | Blob | string): Promise<string> {
  const { parent, name, normalized } = await opfsParentAndName(path);
  const handle = await parent.getFileHandle(name, { create: true });
  if (!handle.createWritable) throw new PlatformError('opfs_unavailable', 'OPFS writable streams are unavailable');
  const writable: FileSystemWritableLike = await handle.createWritable();
  try {
    if (typeof bytes === 'string') await writable.write(bytes);
    else if (bytes instanceof Uint8Array) await writable.write(bytes);
    else await writable.write(bytes);
    await writable.close();
  } catch (error) {
    await writable.abort?.().catch(() => undefined);
    throw new PlatformError('write_failed', 'virtual file could not be written', error);
  }
  return normalized;
}

export async function writeFileText(path: string, content: string): Promise<{ path: string; bytes: number }> {
  if (typeof content !== 'string') throw new PlatformError('invalid_option', 'content must be a string');
  if (isTauriRuntime()) {
    const result = await nativeAction({ action: 'write', path, encoding: 'utf8', data: content });
    return { path: result.path, bytes: result.bytes ?? 0 };
  }
  const bytes = textToBytes(content);
  const normalized = await writeVirtualBytes(path, content);
  return { path: normalized, bytes: bytes.length };
}

export async function writeFileBase64(path: string, base64: string): Promise<{ path: string; bytes: number }> {
  if (typeof base64 !== 'string') throw new PlatformError('invalid_option', 'content must be base64 text');
  if (isTauriRuntime()) {
    const result = await nativeAction({ action: 'write', path, encoding: 'base64', data: base64 });
    return { path: result.path, bytes: result.bytes ?? 0 };
  }
  const bytes = base64ToBytes(base64);
  const normalized = await writeVirtualBytes(path, bytes);
  return { path: normalized, bytes: bytes.length };
}

export async function listDirectory(path: string): Promise<FileAccessEntry[]> {
  if (isTauriRuntime()) {
    const result = await nativeAction({ action: 'list', path });
    return result.entries ?? [];
  }
  const directory = await opfsDirectory(path, false);
  const entries: FileAccessEntry[] = [];
  if (directory.entries) {
    for await (const [name, handle] of directory.entries()) {
      if (name.startsWith('.')) continue;
      const kind = handle.kind === 'directory' ? 'directory' : 'file';
      let size = 0;
      let modifiedMs: number | null = null;
      if (kind === 'file') {
        try {
          const file = await (handle as unknown as FileSystemFileHandleLike).getFile?.();
          size = file?.size ?? 0;
          modifiedMs = typeof file?.lastModified === 'number' ? file.lastModified : null;
        } catch {}
      }
      entries.push({
        name,
        path: `${normalizeVirtualPath(path)}/${name}`,
        kind,
        size,
        modifiedMs,
      });
    }
  }
  entries.sort((left, right) => left.name.localeCompare(right.name));
  return entries;
}

export async function statPath(path: string): Promise<FileAccessStat> {
  if (isTauriRuntime()) {
    const result = await nativeAction({ action: 'stat', path });
    return {
      path: result.path,
      kind: result.kind === 'directory' ? 'directory' : 'file',
      size: result.bytes ?? 0,
      modifiedMs: result.modifiedMs ?? null,
    };
  }
  const normalized = normalizeVirtualPath(path);
  const segments = normalized.split('/');
  const name = segments.pop()!;
  let parent = await requireOpfsRoot();
  for (const segment of segments) parent = await parent.getDirectoryHandle(segment, { create: false });
  try {
    const fileHandle = await parent.getFileHandle(name, { create: false });
    const file = await fileHandle.getFile?.();
    return {
      path: normalized,
      kind: 'file',
      size: file?.size ?? 0,
      modifiedMs: typeof file?.lastModified === 'number' ? file.lastModified : null,
    };
  } catch {
    await parent.getDirectoryHandle(name, { create: false });
    return { path: normalized, kind: 'directory', size: 0, modifiedMs: null };
  }
}

/** Blob download fallback for browsers/PWA (native shells use the file dialog + file commands). */
export function downloadBlob(filename: string, blob: Blob, mimeType?: string): boolean {
  const doc = getRuntimeDocument();
  const win = getRuntimeWindow();
  if (!doc || !win) return false;
  const safeName = filename.replace(/[\\/\u0000-\u001f\u007f]/g, '_').slice(0, 180) || 'download';
  const payload = mimeType && blob.type !== mimeType ? new Blob([blob], { type: mimeType }) : blob;
  const urlApi = (globalThis as unknown as { URL?: typeof URL }).URL;
  if (!urlApi) return false;
  const objectUrl = urlApi.createObjectURL(payload);
  try {
    const anchor = doc.createElement('a');
    anchor.setAttribute?.('href', objectUrl);
    anchor.setAttribute?.('download', safeName);
    anchor.setAttribute?.('rel', 'noopener');
    if (anchor.style) anchor.style.display = 'none';
    doc.body?.appendChild?.(anchor);
    anchor.click?.();
    anchor.remove?.();
    return true;
  } finally {
    setTimeout(() => {
      try {
        urlApi.revokeObjectURL(objectUrl);
      } catch {}
    }, 5000);
  }
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): boolean {
  return downloadBlob(filename, new Blob([content], { type: mimeType }), mimeType);
}

export const fileAccess = {
  normalizeVirtualPath,
  grantPaths,
  readText: readFileText,
  readBase64: readFileBase64,
  writeText: writeFileText,
  writeBase64: writeFileBase64,
  list: listDirectory,
  stat: statPath,
  downloadBlob,
  downloadTextFile,
};
