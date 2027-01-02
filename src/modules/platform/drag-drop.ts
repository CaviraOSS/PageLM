import {
  getRuntimeDocument,
  type DragEventLike,
  type ElementLike,
} from './globals.ts';
import { descriptorFromBrowserFile } from './file-picker.ts';
import { listenNativeEvent, invokeNative, isTauriRuntime } from './runtime.ts';
import {
  PlatformError,
  type DragDropHandlers,
  type DragDropPayload,
  type PickedFileDescriptor,
} from './types.ts';

interface NativeDragPayload {
  type?: string;
  paths?: unknown;
  position?: { x?: number; y?: number };
}

const MAX_DROPPED_PATHS = 128;

function normalizePosition(position: unknown): { x: number; y: number } | null {
  if (!position || typeof position !== 'object') return null;
  const x = Number((position as { x?: unknown }).x);
  const y = Number((position as { y?: unknown }).y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

function normalizePaths(paths: unknown): string[] {
  if (!Array.isArray(paths)) return [];
  const result: string[] = [];
  for (const path of paths) {
    if (typeof path !== 'string' || !path || path.length > 4096) continue;
    if (result.includes(path)) continue;
    result.push(path);
    if (result.length >= MAX_DROPPED_PATHS) break;
  }
  return result;
}

function basenameOf(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

async function grantDroppedPaths(paths: string[]): Promise<PickedFileDescriptor[]> {
  if (paths.length === 0) return [];
  const granted = await invokeNative<Array<{ path: string; directory: boolean }>>('platform_grant_paths', {
    paths,
  });
  const descriptors: PickedFileDescriptor[] = [];
  for (const item of granted) {
    let size: number | null = null;
    let lastModified: number | null = null;
    let directory = item.directory;
    if (!directory) {
      try {
        const stat = await invokeNative<{ bytes?: number; kind?: string; modifiedMs?: number }>('platform_file_action', {
          request: { action: 'stat', path: item.path },
        });
        size = typeof stat.bytes === 'number' ? stat.bytes : null;
        lastModified = typeof stat.modifiedMs === 'number' ? stat.modifiedMs : null;
        directory = stat.kind === 'directory';
      } catch {}
    }
    descriptors.push({
      name: basenameOf(item.path),
      path: item.path,
      size: directory ? null : size,
      type: '',
      lastModified,
      directory,
    });
  }
  return descriptors;
}

async function subscribeNativeDragDrop(handlers: DragDropHandlers): Promise<() => void> {
  const unsubscribers: Array<() => void> = [];
  const makeHandler =
    (type: 'enter' | 'over' | 'drop' | 'leave') =>
    (raw: NativeDragPayload) => {
      const position = normalizePosition(raw?.position);
      if (type === 'leave') {
        handlers.onLeave?.({ type, position, files: [] });
        return;
      }
      if (type === 'drop') {
        const paths = normalizePaths(raw?.paths);
        void grantDroppedPaths(paths)
          .then(files => {
            handlers.onDrop?.({ type: 'drop', position, files });
          })
          .catch(error => {
            handlers.onDrop?.({ type: 'drop', position, files: [] });
            if (typeof console !== 'undefined') console.warn('drag-drop grant failed', error);
          });
        return;
      }
      if (type === 'enter') {
        const files: PickedFileDescriptor[] = normalizePaths(raw?.paths).map(path => ({
          name: basenameOf(path),
          path: null,
          size: null,
          type: '',
          lastModified: null,
          directory: false,
        }));
        handlers.onEnter?.({ type, position, files });
        return;
      }
      handlers.onOver?.({ type, position, files: [] });
    };
  unsubscribers.push(await listenNativeEvent<NativeDragPayload>('tauri://drag-enter', makeHandler('enter')));
  unsubscribers.push(await listenNativeEvent<NativeDragPayload>('tauri://drag-over', makeHandler('over')));
  unsubscribers.push(await listenNativeEvent<NativeDragPayload>('tauri://drag-drop', makeHandler('drop')));
  unsubscribers.push(await listenNativeEvent<NativeDragPayload>('tauri://drag-leave', makeHandler('leave')));
  return () => {
    for (const unsubscribe of unsubscribers) {
      try {
        unsubscribe();
      } catch {}
    }
  };
}

function filesFromDataTransfer(event: DragEventLike): PickedFileDescriptor[] {
  const transfer = event.dataTransfer;
  if (!transfer?.files) return [];
  const list = transfer.files;
  const descriptors: PickedFileDescriptor[] = [];
  for (let index = 0; index < list.length; index += 1) {
    const file = typeof list.item === 'function' ? list.item(index) : list[index];
    if (file) descriptors.push(descriptorFromBrowserFile(file));
  }
  return descriptors;
}

function subscribeBrowserDragDrop(
  handlers: DragDropHandlers,
  target?: ElementLike | null,
): () => void {
  const doc = getRuntimeDocument();
  const element = target ?? (doc ? (doc.body as ElementLike | undefined) : undefined);
  if (!element?.addEventListener) {
    return () => {};
  }
  let depth = 0;
  const position = (event: DragEventLike) => ({
    x: typeof event.clientX === 'number' ? event.clientX : 0,
    y: typeof event.clientY === 'number' ? event.clientY : 0,
  });
  const onEnter = (raw: unknown) => {
    const event = raw as DragEventLike;
    depth += 1;
    if (depth === 1) {
      handlers.onEnter?.({ type: 'enter', position: position(event), files: [] });
    }
  };
  const onOver = (raw: unknown) => {
    const event = raw as DragEventLike;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    handlers.onOver?.({ type: 'over', position: position(event), files: [] });
  };
  const onLeave = (raw: unknown) => {
    const event = raw as DragEventLike;
    depth = Math.max(0, depth - 1);
    if (depth === 0) handlers.onLeave?.({ type: 'leave', position: position(event), files: [] });
  };
  const onDrop = (raw: unknown) => {
    const event = raw as DragEventLike;
    event.preventDefault();
    depth = 0;
    const files = filesFromDataTransfer(event);
    handlers.onDrop?.({ type: 'drop', position: position(event), files });
  };
  element.addEventListener('dragenter', onEnter);
  element.addEventListener('dragover', onOver);
  element.addEventListener('dragleave', onLeave);
  element.addEventListener('drop', onDrop);
  return () => {
    element.removeEventListener?.('dragenter', onEnter);
    element.removeEventListener?.('dragover', onOver);
    element.removeEventListener?.('dragleave', onLeave);
    element.removeEventListener?.('drop', onDrop);
  };
}

/**
 * Subscribe to native Tauri drag/drop events with an HTML5 fallback for
 * browser/PWA mode. Returns an async cleanup function.
 */
export async function subscribeDragAndDrop(
  handlers: DragDropHandlers,
  options: { target?: ElementLike | null; allowBrowserFallback?: boolean } = {},
): Promise<() => void> {
  if (isTauriRuntime()) {
    try {
      return await subscribeNativeDragDrop(handlers);
    } catch (error) {
      if (options.allowBrowserFallback === false) {
        throw error instanceof PlatformError
          ? error
          : new PlatformError('drag_drop_unavailable', 'Native drag-drop listener failed', error);
      }
    }
  }
  return subscribeBrowserDragDrop(handlers, options.target);
}

export function dragDropSupported(): boolean {
  if (isTauriRuntime()) return true;
  return Boolean(getRuntimeDocument());
}
