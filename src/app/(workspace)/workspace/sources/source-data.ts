import type { StorageQuota, Task, TaskFile } from '../planner/task-data';

export type Source = TaskFile & { task: Task };
export const sourceTypes = { all: 'All', pdf: 'PDFs', notes: 'Notes & docs', other: 'Other' } as const;
export const taskStatuses = { todo: 'To do', doing: 'In progress', done: 'Done', blocked: 'Blocked' } as const;
export type SourceFilter = keyof typeof sourceTypes;
export type SourceSort = 'newest' | 'oldest' | 'name' | 'size';
export type SourceAction = 'quiz' | 'cards' | 'notes' | 'ask';
export type SourceStudy = { name: string; mimeType: string; path: string; topic: string };
export type SourcePreview = { text: string; chars: number; words: number; truncated: boolean; uploadedAt?: string };

export const sourceActions = [
  { id: 'quiz', icon: 'quiz', label: 'Quiz', short: 'Quiz' },
  { id: 'cards', icon: 'card', label: 'Flashcards', short: 'Cards' },
  { id: 'notes', icon: 'notes', label: 'SmartNotes', short: 'Notes' },
  { id: 'ask', icon: 'learn', label: 'Ask about this source', short: 'Ask' }
] as const;

export const sourcePath = (source: Source) => `/tasks/${encodeURIComponent(source.task.id)}/files/${encodeURIComponent(source.id)}`;
export const sourceExt = (source: Source) => source.originalName.includes('.') ? source.originalName.split('.').at(-1)!.toUpperCase().slice(0, 5) : 'FILE';
export const sourceTopic = (source: Source) => source.originalName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 4000);
export const taskSources = (tasks: Task[]): Source[] => tasks.flatMap(task => (task.files ?? []).map(file => ({ ...file, task })));
export const sourceRemoval = (source: Source) => ({ url: sourcePath(source), method: 'DELETE' });
export const confirmSourceRemoval = (sources: Source[], bulk = false) => bulk
  ? `Delete ${sources.length} selected source${sources.length === 1 ? '' : 's'}? This cannot be undone.`
  : `Delete "${sources[0].originalName}" from this task?`;

export function sourcesByTask(sources: Source[]) {
  const groups = new Map<string, Source[]>();
  for (const source of sources) {
    const items = groups.get(source.task.id);
    if (items) items.push(source);
    else groups.set(source.task.id, [source]);
  }
  return groups;
}

export function previewExcerpt(text: string, expanded: boolean) {
  if (expanded || text.length <= 1800) return text;
  const excerpt = text.slice(0, 1800), cut = excerpt.lastIndexOf(' ');
  return `${cut > 1400 ? excerpt.slice(0, cut) : excerpt}…`;
}

export function sourceSnippet(text: string) {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > 220 ? `${flat.slice(0, 220)}…` : flat;
}

export function sourceGroup(source: Source): Exclude<SourceFilter, 'all'> {
  const ext = sourceExt(source);
  if (ext === 'PDF') return 'pdf';
  return ['TXT', 'MD', 'DOC', 'DOCX', 'MARK'].includes(ext) ? 'notes' : 'other';
}

export function visibleSources(sources: Source[], filters: { type: SourceFilter; taskId: string; query: string; sort: SourceSort }) {
  const query = filters.query.trim().toLowerCase();
  const time = (source: Source) => Date.parse(source.uploadedAt ?? '') || 0;
  return sources.filter(source =>
    (filters.type === 'all' || filters.type === sourceGroup(source)) &&
    (filters.taskId === 'all' || filters.taskId === source.task.id) &&
    `${source.originalName} ${source.task.title} ${source.task.course ?? ''}`.toLowerCase().includes(query)
  ).sort((a, b) => {
    const name = () => a.originalName.localeCompare(b.originalName);
    if (filters.sort === 'name') return a.originalName.localeCompare(b.originalName, undefined, { sensitivity: 'base' });
    if (filters.sort === 'oldest') return time(a) - time(b) || name();
    if (filters.sort === 'size') return (Number(b.size) || 0) - (Number(a.size) || 0) || name();
    return time(b) - time(a) || name();
  });
}

export function sourceQuota(sources: Source[], quota: StorageQuota | null) {
  const used = quota?.used ?? sources.reduce((sum, source) => sum + Math.max(0, Number(source.size) || 0), 0);
  const limit = quota?.limit ?? 0;
  return { used, limit, percent: limit ? Math.min(100, used / limit * 100) : 0, remaining: Math.max(0, limit - used) };
}

export function sourceBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

export function sourceDate(value?: string, time = false) {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  return new Date(value).toLocaleString(undefined, time
    ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
    : { year: 'numeric', month: 'short', day: 'numeric' });
}

const sourceMimes: Record<string, string> = {
  txt: 'text/plain',
  md: 'text/markdown',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};

export function buildSourceUpload(files: File[]) {
  if (!files.length || files.length > 4) throw new Error('Choose up to 4 files at a time.');
  const form = new FormData();
  for (const file of files) {
    const extension = file.name.split('.').at(-1)?.toLowerCase() ?? '';
    if (!Object.hasOwn(sourceMimes, extension) || !file.size || file.size > 1048576) throw new Error('Choose PDF, DOCX, TXT or Markdown files up to 1 MB.');
    const mime = sourceMimes[extension];
    form.append('files', file.type === mime ? file : new File([file], file.name, { type: mime, lastModified: file.lastModified }));
  }
  return form;
}

export async function readSourcePreview(path: string, signal: AbortSignal): Promise<SourcePreview> {
  const response = await fetch(`${path}/preview`, { cache: 'no-store', signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const code = data?.error;
    if (response.status === 413) throw new Error('This source is too large to preview.');
    if (response.status === 415) throw new Error('Preview is unavailable for this file type.');
    if (response.status === 422 && code === 'source has no readable text') throw new Error('No readable text was found in this source.');
    if (response.status === 400 && code === 'request aborted') throw new Error('Preview was interrupted. Try again.');
    if (response.status === 422) throw new Error('Could not read a preview of this source.');
    throw new Error('Could not load the source preview.');
  }
  const preview = data?.preview;
  if (!preview || typeof preview.text !== 'string' || typeof preview.name !== 'string' || !Number.isInteger(preview.chars) || !Number.isInteger(preview.words) || typeof preview.truncated !== 'boolean') throw new Error('Could not read the source preview.');
  return { ...preview, chars: Math.max(0, preview.chars), words: Math.max(0, preview.words) };
}
