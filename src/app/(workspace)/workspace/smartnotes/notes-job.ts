import type { SourceScope } from '../../_components/useSourceScope';
import type { NoteInput } from './notes-settings';

const initial = { busy: false, status: '', error: '', file: '' };
const pendingKey = 'pagelm.smartnotes.pending';
type Pending = { id: string; book: boolean };
let state = initial;
const listeners = new Set<() => void>();
const publish = (next: typeof initial) => {
  state = next;
  for (const listener of listeners) listener();
};
export const notesJob = {
  getSnapshot: () => state,
  getServerSnapshot: () => initial,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};

export const isFileId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id);
export const pdfPath = (id: string) => `/storage/smartnotes/${id}.pdf`;
const initialStatus = (book: boolean) => book ? 'Preparing your in-depth guide…' : 'Writing notes…';
const fullError = 'Generated-file storage is full. Delete saved files or contact the administrator.';
function jobError(value: unknown) {
  if (value === 'storage full') return fullError;
  if (value === 'unsupported characters') return 'The PDF font cannot display some characters in these notes.';
  if (typeof value === 'string' && value && value !== 'notes generation failed' && !/bearer|api[_ -]?key|sk-[a-z0-9]/i.test(value)) return value.slice(0, 500);
  return 'Could not generate notes. Check your source and model settings.';
}

type Phase = { value: string; completed?: number; total?: number; model?: string; providerLabel?: string; provider?: string; auto?: boolean };
function phaseText(event: Phase, book: boolean) {
  const { value, completed, total, model, providerLabel, provider, auto } = event;
  if (value === 'researching') return 'Researching the web for relevant material and images…';
  if (value === 'outline') return 'Planning your guide and finding related topics…';
  if (value === 'chapters' && typeof completed === 'number' && typeof total === 'number' && Number.isInteger(completed) && Number.isInteger(total) && completed >= 0 && completed <= total && total > 0) {
    return `Writing chapters… ${completed} of ${total} complete.`;
  }
  if (value === 'illustrating') return book ? 'Creating illustrations…' : 'Creating cover art…';
  if (value === 'designing') return 'Designing your PDF…';
  if (value === 'generating' && typeof model === 'string' && model) {
    return `Writing notes with ${providerLabel || provider || 'the selected model'} · ${model}${auto ? ' (auto)' : ''}…`;
  }
  return initialStatus(book);
}

function remember(pending?: Pending) {
  try {
    if (pending) sessionStorage.setItem(pendingKey, JSON.stringify(pending));
    else sessionStorage.removeItem(pendingKey);
  } catch {}
}

function follow(pending: Pending, retry = true) {
  const { id, book } = pending;
  const url = new URL(`/ws/smartnotes?noteId=${encodeURIComponent(id)}`, location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  let socket: WebSocket;
  try { socket = new WebSocket(url); } catch {
    remember();
    publish({ ...initial, error: 'The notes connection was interrupted.' });
    return;
  }
  const settle = (next: typeof initial) => {
    remember();
    publish(next);
    socket.onclose = null;
    socket.close();
  };
  socket.onmessage = event => {
    try {
      const value = JSON.parse(event.data);
      if (value.type === 'phase') publish({ ...state, status: phaseText(value, book) });
      if (value.type === 'file') {
        if (value.file !== pdfPath(id)) throw new Error('invalid file');
        const status = Number.isInteger(value.pages) && value.pages >= 20
          ? `Your ${value.pages}-page guide is ready.` : 'Your notes are ready.';
        settle({ ...initial, file: value.file, status });
      }
      if (value.type === 'error') settle({ ...initial, error: jobError(value.error) });
    } catch {
      settle({ ...initial, error: 'Could not read the notes response.' });
    }
  };
  socket.onclose = event => {
    if (retry && event.code !== 1000 && event.code !== 1008) {
      window.setTimeout(() => follow(pending, false), 400);
      return;
    }
    remember();
    publish({ ...initial, error: event.code === 1000 ? 'The connection closed before your notes were ready.' : 'The notes connection was interrupted.' });
  };
}

export function resumeNotesJob() {
  if (state !== initial) return;
  let pending: unknown;
  try {
    pending = JSON.parse(sessionStorage.getItem(pendingKey) || 'null');
  } catch { return; }
  if (!pending || typeof pending !== 'object' || !('id' in pending) || !isFileId(pending.id) || !('book' in pending) || typeof pending.book !== 'boolean') return;
  publish({ ...initial, busy: true, status: initialStatus(pending.book) });
  follow({ id: pending.id, book: pending.book });
}

export async function startNotesJob(input: NoteInput & { scope?: SourceScope }) {
  if (state.busy) return;
  const book = input.guide?.detail === 'in-depth';
  publish({ ...initial, busy: true, status: initialStatus(book) });
  try {
    const response = await fetch('/smartnotes', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { code?: string; error?: string } | null;
      if (payload?.code === 'notebook_archived') throw new Error('This notebook is archived and read-only. Choose an active notebook.');
      if (response.status === 404) throw new Error('One or more selected sources or the notebook are no longer available. Review your selection and try again.');
      throw new Error(response.status === 409 ? fullError : response.status === 429 ? 'Note generation is busy. Try again shortly.' : 'Could not start note generation.');
    }
    const { stream, noteId } = await response.json();
    const url = new URL(stream, location.origin);
    if (!isFileId(noteId) || url.origin !== location.origin || url.pathname !== '/ws/smartnotes' || url.searchParams.get('noteId') !== noteId) throw new Error('Invalid notes stream.');
    const pending = { id: noteId, book };
    remember(pending);
    follow(pending);
  } catch (error) {
    remember();
    publish({ ...initial, error: error instanceof Error ? error.message : 'Could not start note generation.' });
  }
}

export function clearNotesResult(path: string) {
  if (state.file === path) publish(initial);
}
