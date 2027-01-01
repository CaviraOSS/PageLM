import { applyChatEvent, chatIdPattern, chatSocketUrl, type ChatEvent, type ChatMessage, type ChatTurn } from './chat-protocol.ts';
import type { ChatArtifactKind } from '../../../../modules/workspace/contracts.ts';

export type ChatMode = 'Chat' | 'Explain' | 'Summarize';
export type ChatLength = 'Short' | 'Medium' | 'Detailed';
export type ChatSummary = { id: string; title: string; at: number; notebookId?: string };
export type ChatDocument = { id: string; filename: string };
type ChatResponse = {
  chat: ChatSummary;
  documents: ChatDocument[];
  messages: ChatMessage[];
  before: number | null;
  stream?: string;
};
export type ChatSession = ChatTurn & {
  documents: ChatDocument[];
  title: string;
  before: number | null;
  loading: boolean;
  loaded: boolean;
  historyLoading: boolean;
  uploading: boolean;
  suspended: boolean;
  draft: string;
  files: File[];
  notebookId?: string;
  sourceSelections?: Record<string, string[]>;
  artifactKind?: ChatArtifactKind;
  scroll: number | null;
};
const empty: ChatSession = {
  messages: [], partial: '', phase: '', error: '', received: false, pending: false,
  documents: [], title: 'New chat', before: null, loading: false, loaded: false, historyLoading: false,
  uploading: false, suspended: false, draft: '', files: [], scroll: null,
};
type Draft = Pick<ChatSession, 'draft' | 'files' | 'sourceSelections' | 'artifactKind'>;
const activeKey = 'pagelm-access-chat-jobs';
const currentDraftKey = 'pagelm-access-current-draft';

function draftTransaction(mode: IDBTransactionMode, callback: (store: IDBObjectStore) => void, onFailure = () => {}) {
  if (typeof indexedDB === 'undefined') { onFailure(); return; }
  let request: IDBOpenDBRequest;
  try { request = indexedDB.open('pagelm-chat-drafts', 1); } catch { onFailure(); return; }
  request.onupgradeneeded = () => request.result.createObjectStore('drafts');
  request.onerror = request.onblocked = onFailure;
  request.onsuccess = () => {
    const db = request.result;
    const transaction = db.transaction('drafts', mode);
    transaction.oncomplete = () => db.close();
    transaction.onabort = () => { db.close(); onFailure(); };
    callback(transaction.objectStore('drafts'));
  };
}

function sessionError(status: number) {
  if (status === 404) return 'Session not found.';
  return 'Could not load this session.';
}

function requestError(data: { error?: string }) {
  switch (data.error) {
    case 'chat busy': return 'Chat generation is busy. Wait for the response and try again.';
    case 'chat limit reached': return 'This session has reached its chat limit.';
    case 'document limit reached': return 'This session has reached its attachment limit.';
    case 'invalid upload': return 'Could not read the attachments. Check the file type and size.';
    case 'documents too large': return 'These attachments contain too much text. Try fewer files.';
    case 'attachment storage full': return 'Attachment storage is full. Remove some attachments and try again.';
    case 'document storage full': return 'Attachment storage is full. Remove some attachments and try again.';
    default: return 'Could not start the answer.';
  }
}

export function createChatStore() {
  const entries = new Map<string, ChatSession>();
  const drafts = new Map<string, Promise<void>>();
  const sockets = new Map<string, WebSocket>();
  const retries = new Map<string, ReturnType<typeof setTimeout>>();
  const uploads = new Map<string, AbortController>();
  const deleting = new Set<string>();
  const loads = new Map<string, object>();
  const listeners = new Set<() => void>();
  const emptySummaries: ChatSummary[] = [];
  let summaries = emptySummaries;
  let connected: Promise<boolean> | undefined;
  let draftKey = '';
  let revision = 0;

  const read = (id: string) => entries.get(id) ?? empty;
  const emit = () => listeners.forEach(listener => listener());
  function update(id: string, patch: Partial<ChatSession>) {
    entries.set(id, { ...read(id), ...patch });
    emit();
  }

  function saveActive(id: string, url?: string) {
    try {
      const active = JSON.parse(localStorage.getItem(activeKey) ?? '{}') as Record<string, string>;
      if (url) active[id] = url;
      else delete active[id];
      localStorage.setItem(activeKey, JSON.stringify(active));
    } catch {}
  }

  function restoreActive(id: string) {
    try {
      const active = JSON.parse(localStorage.getItem(activeKey) ?? '{}') as Record<string, unknown>;
      return typeof active[id] === 'string' ? active[id] : undefined;
    } catch { return undefined; }
  }

  function restoreDraft(id: string) {
    const existing = drafts.get(id);
    if (existing) return existing;
    const restoring = new Promise<void>(resolve => {
      if (typeof indexedDB === 'undefined') { resolve(); return; }
      draftTransaction('readonly', store => {
        const request = store.get(id);
        request.onsuccess = () => {
          const value = request.result as Draft | undefined;
          if (value && !read(id).draft && !read(id).files.length && !read(id).artifactKind && !read(id).pending) update(id, value);
          resolve();
        };
        request.onerror = () => resolve();
      }, resolve);
    });
    drafts.set(id, restoring);
    return restoring;
  }

  function saveDraft(id: string, patch: Partial<Draft>) {
    update(id, patch);
    const { draft, files, sourceSelections, artifactKind } = read(id);
    draftTransaction('readwrite', store => {
      if (draft || files.length || artifactKind || Object.values(sourceSelections ?? {}).some(ids => ids.length)) store.put({ draft, files, sourceSelections, artifactKind }, id);
      else store.delete(id);
    });
  }

  async function refresh() {
    const request = ++revision;
    const response = await fetch('/chats', { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load sessions.');
    const data = await response.json() as { chats: ChatSummary[]; setupRequired?: boolean };
    if (request === revision) {
      summaries = data.chats;
      emit();
    }
    return data.setupRequired === true;
  }

  function connect() {
    return connected ??= refresh().catch(error => { connected = undefined; throw error; });
  }

  function watch(id: string, stream: string, attempt = 0) {
    if (sockets.has(id)) return;
    let url: URL;
    try { url = chatSocketUrl(stream, id, location.origin); }
    catch (error) { update(id, { pending: false, error: (error as Error).message }); return; }
    saveActive(id, stream);
    const socket = new WebSocket(url);
    sockets.set(id, socket);
    update(id, { pending: true, received: false, partial: '', phase: attempt ? 'Reconnecting…' : 'Generating answer…' });
    let terminal = false;
    socket.onmessage = event => {
      if (sockets.get(id) !== socket || terminal) return;
      try {
        const item = JSON.parse(event.data) as ChatEvent;
        const current = read(id);
        const next = applyChatEvent(current, item);
        if (next !== current) update(id, next);
        if (item.type === 'answer' || item.type === 'done' || item.type === 'error') {
          terminal = true;
          update(id, { pending: false });
          saveActive(id);
          void refresh().catch(() => {});
          socket.close();
        }
      } catch { socket.close(); }
    };
    socket.onclose = () => {
      if (sockets.get(id) !== socket) return;
      sockets.delete(id);
      if (terminal) return;
      if (attempt >= 3) {
        update(id, { pending: false, partial: '', phase: '', error: 'The connection was interrupted. Reconnect to check for an answer.' });
        return;
      }
      retries.set(id, setTimeout(() => {
        retries.delete(id);
        watch(id, stream, attempt + 1);
      }, 350 * 2 ** attempt));
    };
  }

  async function load(id: string, signal?: AbortSignal, force = false) {
    restoreDraft(id);
    if (!chatIdPattern.test(id) || (read(id).loaded && !force)) return;
    if (sockets.has(id) || (retries.has(id) && !force)) return;
    if (force && retries.has(id)) {
      clearTimeout(retries.get(id));
      retries.delete(id);
    }
    const request = {};
    loads.set(id, request);
    const stale = () => signal?.aborted || loads.get(id) !== request;
    update(id, { loading: true, error: '', suspended: false });
    try {
      await connect();
      if (stale()) return;
      const response = await fetch(`/chats/${encodeURIComponent(id)}`, { cache: 'no-store', signal });
      if (!response.ok) throw new Error(sessionError(response.status));
      const data = await response.json() as ChatResponse;
      if (stale() || sockets.has(id)) return;
      update(id, { title: data.chat.title, notebookId: data.chat.notebookId, messages: data.messages, documents: data.documents, before: data.before, loaded: true });
      const previous = data.messages.at(-1);
      const stream = data.stream ?? (previous?.role === 'user' ? restoreActive(id) : undefined);
      if (stream) watch(id, stream);
      else {
        saveActive(id);
        update(id, { pending: false, partial: '', error: previous?.role === 'user' ? 'No response was saved for the last question. You can try again.' : '' });
      }
    } catch (error) {
      if (!stale()) {
        if (error instanceof Error && error.message === 'Session not found.') saveActive(id);
        update(id, { error: (error as Error).message });
      }
    } finally {
      if (loads.get(id) === request) {
        loads.delete(id);
        update(id, { loading: false });
      }
    }
  }

  async function loadEarlier(id: string, signal?: AbortSignal) {
    const { before, historyLoading } = read(id);
    if (!before || historyLoading) return;
    update(id, { historyLoading: true });
    try {
      const response = await fetch(`/chats/${encodeURIComponent(id)}?before=${before}`, { cache: 'no-store', signal });
      if (!response.ok) throw new Error('Could not load earlier messages.');
      const data = await response.json() as ChatResponse;
      const messages = read(id).messages;
      const sequences = new Set(messages.map(message => message.seq));
      update(id, { messages: [...data.messages.filter(item => !sequences.has(item.seq)), ...messages], before: data.before });
    } catch (error) {
      if (!signal?.aborted) update(id, { error: (error as Error).message });
    } finally { update(id, { historyLoading: false }); }
  }

  async function submit(id: string, mode: ChatMode, length: ChatLength, memory: boolean, web: boolean, notebookId?: string, sourceIds?: string[]) {
    const state = read(id);
    const existing = chatIdPattern.test(id);
    if (state.pending || deleting.has(id) || (existing && !state.loaded) || (!state.draft.trim() && !state.files.length && !sourceIds?.length)) return;
    const controller = new AbortController();
    uploads.set(id, controller);
    const q = state.draft.trim() || 'Review the attached material';
    const options = { q, mode, length, memory, web, ...(existing ? { chatId: id } : {}),
      ...(notebookId ? { notebookId } : {}), ...(sourceIds?.length ? { sourceIds } : {}),
      ...(state.artifactKind ? { artifactKind: state.artifactKind } : {}) };
    update(id, { pending: true, uploading: true, error: '', suspended: false, phase: state.files.length ? 'Reading your files…' : 'Starting answer…' });
    try {
      await connect();
      const form = new FormData();
      for (const [key, value] of Object.entries(options)) form.set(key, Array.isArray(value) ? JSON.stringify(value) : String(value));
      for (const file of state.files) form.append('files', file);
      const signal = controller.signal;
      const request: RequestInit = state.files.length
        ? { method: 'POST', body: form, signal }
        : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(options), signal };
      const response = await fetch('/chat', request);
      const data = await response.json() as { chatId: string; notebookId?: string; documents: ChatDocument[]; stream: string; error?: string };
      if (!response.ok) throw new Error(requestError(data));
      if (!chatIdPattern.test(data.chatId) || (existing && data.chatId !== id)) throw new Error('Invalid session response.');
      chatSocketUrl(data.stream, data.chatId, location.origin);
      saveDraft(id, { draft: '', files: [], sourceSelections: {}, artifactKind: undefined });
      update(id, { pending: false, uploading: false, phase: '' });
      update(data.chatId, {
        messages: [...state.messages, { role: 'user', content: q }], documents: data.documents,
        title: existing ? state.title : q.slice(0, 68), notebookId: data.notebookId, loaded: true,
        loading: false, before: state.before, suspended: false,
      });
      watch(data.chatId, data.stream);
      void refresh().catch(() => {});
      return data.chatId;
    } catch (error) {
      update(id, { pending: false, uploading: false, phase: '',
        error: controller.signal.aborted ? '' : (error as Error).message });
    } finally { uploads.delete(id); }
  }

  return {
    read, refresh, connect, load, loadEarlier, submit, saveDraft, restoreDraft,
    hasPending: () => [...entries.values()].some(item => item.pending),
    getDraftKey: () => draftKey,
    getServerDraftKey: () => '',
    restoreDraftKey() {
      try {
        const value = localStorage.getItem(currentDraftKey);
        if (value && /^draft-[0-9a-f-]{36}$/.test(value)) { draftKey = value; emit(); }
      } catch {}
    },
    startDraft() {
      if (!read(draftKey).pending) return;
      draftKey = `draft-${crypto.randomUUID()}`;
      try { localStorage.setItem(currentDraftKey, draftKey); } catch {}
      emit();
    },
    restoreJobs(signal: AbortSignal) {
      try {
        const active = JSON.parse(localStorage.getItem(activeKey) ?? '{}');
        for (const id of Object.keys(active).filter(id => chatIdPattern.test(id)).slice(0, 16)) void load(id, signal);
      } catch {}
    },
    getServerSession: () => empty,
    getSummaries: () => summaries,
    getServerSummaries: () => emptySummaries,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    saveScroll(id: string, scroll: number) { entries.set(id, { ...read(id), scroll }); },
    pause(id: string) {
      uploads.get(id)?.abort();
      clearTimeout(retries.get(id));
      retries.delete(id);
      const socket = sockets.get(id);
      sockets.delete(id);
      socket?.close();
      update(id, { suspended: !!socket || !read(id).uploading, pending: false, partial: '', phase: '' });
    },
    async removeDocument(id: string, doc: string) {
      if (read(id).pending) throw new Error('Wait for the answer to finish before removing this attachment.');
      if (deleting.has(id)) return;
      deleting.add(id);
      try {
        const response = await fetch(`/chats/${encodeURIComponent(id)}/documents/${encodeURIComponent(doc)}`, { method: 'DELETE' });
        if (response.status === 409) throw new Error('Wait for the answer to finish before removing this attachment.');
        if (!response.ok) throw new Error('Could not remove the attachment.');
        update(id, { documents: read(id).documents.filter(item => item.id !== doc) });
      } finally { deleting.delete(id); }
    },
    forget(id: string) {
      clearTimeout(retries.get(id));
      retries.delete(id);
      const socket = sockets.get(id);
      sockets.delete(id);
      socket?.close();
      entries.delete(id);
      summaries = summaries.filter(item => item.id !== id);
      revision++;
      saveActive(id);
      draftTransaction('readwrite', store => store.delete(id));
      emit();
    },
    disconnect() {
      for (const timer of retries.values()) clearTimeout(timer);
      retries.clear();
      const open = [...sockets.values()];
      sockets.clear();
      for (const socket of open) socket.close();
      for (const upload of uploads.values()) upload.abort();
    },
  };
}
