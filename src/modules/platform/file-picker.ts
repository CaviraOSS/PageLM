import {
  getRuntimeDocument,
  getRuntimeWindow,
  type DocumentLike,
  type ElementLike,
  type FileListLike,
  type RuntimeWindowLike,
} from './globals.ts';
import { invokeNative, isTauriRuntime } from './runtime.ts';
import {
  PlatformError,
  type BrowserFileLike,
  type FilePickerOptions,
  type PickedFileDescriptor,
} from './types.ts';

export interface FileFilter {
  name: string;
  extensions: string[];
}

const MAX_TITLE_LENGTH = 120;
const MAX_PATH_LENGTH = 4096;
const MAX_FILTERS = 8;
const MAX_EXTENSIONS = 32;

function sanitizeTitle(title: string | undefined): string | undefined {
  if (title === undefined) return undefined;
  if (typeof title !== 'string' || !title.trim() || title.length > MAX_TITLE_LENGTH) {
    throw new PlatformError('invalid_picker_option', 'picker title must be 1-120 characters');
  }
  for (const char of title) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) {
      throw new PlatformError('invalid_picker_option', 'picker title contains control characters');
    }
  }
  return title;
}

function sanitizeDefaultPath(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_PATH_LENGTH) {
    throw new PlatformError('invalid_picker_option', 'defaultPath is invalid');
  }
  if (value.includes('\0') || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new PlatformError('invalid_picker_option', 'defaultPath contains control characters');
  }
  return value;
}

function sanitizeFilters(filters: FileFilter[] | undefined): FileFilter[] | undefined {
  if (!filters) return undefined;
  if (!Array.isArray(filters) || filters.length === 0) {
    throw new PlatformError('invalid_picker_option', 'filters must be a non-empty array');
  }
  if (filters.length > MAX_FILTERS) {
    throw new PlatformError('invalid_picker_option', 'too many file filters');
  }
  return filters.map(filter => {
    if (!filter || typeof filter.name !== 'string' || !filter.name.trim() || filter.name.length > 32) {
      throw new PlatformError('invalid_picker_option', 'filter name is invalid');
    }
    for (const char of filter.name) {
      const code = char.codePointAt(0) ?? 0;
      if (code < 0x20 || code === 0x7f) {
        throw new PlatformError('invalid_picker_option', 'filter name contains control characters');
      }
    }
    if (!Array.isArray(filter.extensions) || filter.extensions.length === 0 || filter.extensions.length > MAX_EXTENSIONS) {
      throw new PlatformError('invalid_picker_option', 'filter extensions are invalid');
    }
    const extensions = filter.extensions.map(extension => {
      const value = extension.replace(/^\./, '');
      if (!/^[A-Za-z0-9*]{1,16}$/.test(value)) {
        throw new PlatformError('invalid_picker_option', 'filter extension contains disallowed characters');
      }
      return value;
    });
    return { name: filter.name, extensions };
  });
}

export function basename(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

function acceptAttribute(filters: FileFilter[] | undefined): string | undefined {
  if (!filters || filters.length === 0) return undefined;
  const tokens = new Set<string>();
  for (const filter of filters) {
    for (const extension of filter.extensions) {
      if (extension === '*') tokens.add('*/*');
      else tokens.add(`.${extension}`);
    }
  }
  return tokens.size ? [...tokens].join(',') : undefined;
}

function filesFromList(list: FileListLike | null | undefined): BrowserFileLike[] {
  if (!list) return [];
  const files: BrowserFileLike[] = [];
  for (let index = 0; index < list.length; index += 1) {
    const file = typeof list.item === 'function' ? list.item(index) : list[index];
    if (file) files.push(file);
  }
  return files;
}

export function descriptorFromBrowserFile(file: BrowserFileLike): PickedFileDescriptor {
  return {
    name: file.name,
    path: null,
    size: typeof file.size === 'number' ? file.size : null,
    type: typeof file.type === 'string' ? file.type : '',
    lastModified: typeof file.lastModified === 'number' ? file.lastModified : null,
    directory: false,
    file,
  };
}

async function browserInputPicker(
  doc: DocumentLike,
  options: { multiple: boolean; directory: boolean; accept?: string; title?: string },
): Promise<BrowserFileLike[]> {
  return new Promise((resolve, reject) => {
    let input: ElementLike;
    try {
      input = doc.createElement('input');
    } catch (error) {
      reject(new PlatformError('picker_unavailable', 'File input is unavailable', error));
      return;
    }
    input.type = 'file';
    input.multiple = options.multiple;
    if (options.accept) input.accept = options.accept;
    if (options.directory) input.setAttribute?.('webkitdirectory', '');
    if (input.style) {
      input.style.position = 'fixed';
      input.style.left = '-9999px';
      input.style.opacity = '0';
    }
    let settled = false;
    const finish = (files: BrowserFileLike[]) => {
      if (settled) return;
      settled = true;
      input.removeEventListener?.('change', onChange);
      input.removeEventListener?.('cancel', onCancel as (event: unknown) => void);
      input.remove?.();
      resolve(files);
    };
    const onChange = () => finish(filesFromList(input.files));
    const onCancel = () => finish([]);
    input.addEventListener?.('change', onChange);
    input.addEventListener?.('cancel', onCancel);
    try {
      doc.body?.appendChild?.(input);
      if (typeof input.click !== 'function') {
        finish([]);
        return;
      }
      input.click();
    } catch (error) {
      finish([]);
      reject(new PlatformError('picker_unavailable', 'File input could not be opened', error));
    }
  });
}

async function pickWithFileSystemAccess(
  win: RuntimeWindowLike,
  options: { multiple: boolean; filters?: FileFilter[] },
): Promise<PickedFileDescriptor[] | null> {
  if (typeof win.showOpenFilePicker !== 'function') return null;
  try {
    const types = options.filters
      ?.filter(filter => filter.extensions.every(extension => extension !== '*'))
      .map(filter => ({
        description: filter.name,
        accept: Object.fromEntries(
          filter.extensions.map(extension => [
            extension === 'pdf'
              ? 'application/pdf'
              : extension === 'png'
                ? 'image/png'
                : extension === 'jpg' || extension === 'jpeg'
                  ? 'image/jpeg'
                  : extension === 'txt' || extension === 'md'
                    ? 'text/plain'
                    : 'application/octet-stream',
            [`.${extension}`],
          ]),
        ),
      }));
    const handles = await win.showOpenFilePicker({
      multiple: options.multiple,
      types: types && types.length ? types : undefined,
      excludeAcceptAllOption: false,
    });
    const descriptors: PickedFileDescriptor[] = [];
    for (const handle of handles) {
      const file = handle.getFile ? await handle.getFile() : null;
      if (file) {
        descriptors.push(descriptorFromBrowserFile(file));
      } else {
        descriptors.push({
          name: handle.name,
          path: null,
          size: null,
          type: '',
          lastModified: null,
          directory: false,
        });
      }
    }
    return descriptors;
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    if (name === 'AbortError') return [];
    return null;
  }
}

async function pickBrowser(options: FilePickerOptions): Promise<PickedFileDescriptor[]> {
  const doc = getRuntimeDocument();
  const win = getRuntimeWindow();
  if (options.directory) {
    if (!doc) throw new PlatformError('picker_unavailable', 'Directory picking is unavailable in this runtime');
    const files = await browserInputPicker(doc, { multiple: false, directory: true });
    if (files.length === 0) return [];
    const first = files[0];
    const relative = (first as unknown as { webkitRelativePath?: string }).webkitRelativePath;
    const name = relative?.split('/')[0] || 'selected-directory';
    return [
      {
        name,
        path: null,
        size: null,
        type: '',
        lastModified: null,
        directory: true,
      },
    ];
  }
  if (win && typeof win.showOpenFilePicker === 'function') {
    const viaFs = await pickWithFileSystemAccess(win, {
      multiple: options.multiple ?? false,
      filters: options.filters,
    });
    if (viaFs !== null) return viaFs;
  }
  if (!doc) throw new PlatformError('picker_unavailable', 'File picking is unavailable in this runtime');
  const files = await browserInputPicker(doc, {
    multiple: options.multiple ?? false,
    directory: false,
    accept: acceptAttribute(options.filters),
  });
  const descriptors = files.map(descriptorFromBrowserFile);
  return options.multiple ? descriptors : descriptors.slice(0, 1);
}

async function pickNative(options: FilePickerOptions): Promise<PickedFileDescriptor[]> {
  const title = sanitizeTitle(options.title);
  const defaultPath = sanitizeDefaultPath(options.defaultPath);
  const filters = sanitizeFilters(options.filters);
  const multiple = Boolean(options.multiple);
  const directory = Boolean(options.directory);
  const dialogOptions: Record<string, unknown> = {
    multiple,
    directory,
  };
  if (title) dialogOptions.title = title;
  if (defaultPath) dialogOptions.defaultPath = defaultPath;
  if (filters && filters.length) dialogOptions.filters = filters;
  const selected = await invokeNative<string[] | string | null>('plugin:dialog|open', {
    options: dialogOptions,
  });
  const rawPaths = Array.isArray(selected) ? selected : typeof selected === 'string' ? [selected] : [];
  const paths = rawPaths.filter((value): value is string => typeof value === 'string' && value.length > 0);
  if (paths.length === 0) return [];
  const granted = await invokeNative<Array<{ path: string; directory: boolean }>>('platform_grant_paths', {
    paths,
  });
  const descriptors: PickedFileDescriptor[] = [];
  for (const item of granted) {
    const name = basename(item.path);
    if (item.directory) {
      descriptors.push({
        name,
        path: item.path,
        size: null,
        type: '',
        lastModified: null,
        directory: true,
      });
      continue;
    }
    let size: number | null = null;
    let type = '';
    let lastModified: number | null = null;
    try {
      const stat = await invokeNative<{ bytes?: number; kind?: string; modifiedMs?: number }>('platform_file_action', {
        request: { action: 'stat', path: item.path },
      });
      size = typeof stat.bytes === 'number' ? stat.bytes : null;
      lastModified = typeof stat.modifiedMs === 'number' ? stat.modifiedMs : null;
      if (stat.kind === 'directory') {
        descriptors.push({
          name,
          path: item.path,
          size: null,
          type: '',
          lastModified,
          directory: true,
        });
        continue;
      }
    } catch {}
    const extension = name.includes('.') ? name.split('.').pop()?.toLowerCase() : '';
    if (extension === 'pdf') type = 'application/pdf';
    else if (extension === 'png') type = 'image/png';
    else if (extension === 'jpg' || extension === 'jpeg') type = 'image/jpeg';
    else if (extension === 'txt' || extension === 'md') type = 'text/plain';
    else if (extension === 'json') type = 'application/json';
    descriptors.push({
      name,
      path: item.path,
      size,
      type,
      lastModified,
      directory: false,
    });
  }
  return options.multiple ? descriptors : descriptors.slice(0, 1);
}

/** Open the native file dialog (Tauri) or browser file picker / File System Access API fallback. */
export async function pickFiles(options: FilePickerOptions = {}): Promise<PickedFileDescriptor[]> {
  const normalized: FilePickerOptions = {
    ...options,
    title: sanitizeTitle(options.title),
    defaultPath: sanitizeDefaultPath(options.defaultPath),
    filters: sanitizeFilters(options.filters),
    directory: false,
  };
  if (isTauriRuntime()) return pickNative(normalized);
  return pickBrowser(normalized);
}

/** Pick a single directory. */
export async function pickDirectory(options: Omit<FilePickerOptions, 'multiple' | 'directory'> = {}): Promise<PickedFileDescriptor | null> {
  const result = await pickFiles({ ...options, multiple: false, directory: true });
  return result[0] ?? null;
}

export interface SavePickerOptions {
  title?: string;
  defaultPath?: string;
  filters?: FileFilter[];
}

export interface SaveLocation {
  name: string;
  path: string;
}

/** Native save dialog (Tauri). In the browser, use the Blob download fallback in file-access. */
export async function pickSaveLocation(options: SavePickerOptions = {}): Promise<SaveLocation | null> {
  const title = sanitizeTitle(options.title);
  const defaultPath = sanitizeDefaultPath(options.defaultPath);
  const filters = sanitizeFilters(options.filters);
  if (!isTauriRuntime()) {
    throw new PlatformError('picker_unavailable', 'Native save dialog is unavailable in browser mode; use downloadBlob instead');
  }
  const dialogOptions: Record<string, unknown> = {};
  if (title) dialogOptions.title = title;
  if (defaultPath) dialogOptions.defaultPath = defaultPath;
  if (filters && filters.length) dialogOptions.filters = filters;
  const selected = await invokeNative<string | null>('plugin:dialog|save', { options: dialogOptions });
  if (typeof selected !== 'string' || !selected) return null;
  const granted = await invokeNative<Array<{ path: string; directory: boolean }>>('platform_grant_paths', {
    paths: [selected],
  });
  const path = granted[0]?.path ?? selected;
  return { name: basename(path), path };
}
