import {
  applyChatEvent,
  chatIdPattern,
  chatSocketUrl,
  type ChatComparisonCandidateView,
  type ChatEvent,
  type ChatExtendedArtifactKind,
  type ChatMessage,
  type ChatModelComparisonView,
  type ChatTurn,
  type ChatTutorBadge,
} from './chat-protocol.ts';
import type { ClaimVerificationReport } from '../../../../modules/ai/claim-verifier.ts';
import type { ChainedToolResult } from '../../../../modules/ai/tool-chaining.ts';
import type { CitationItem } from '../../_components/workspace-api.ts';

export type ChatMode = 'Chat' | 'Explain' | 'Summarize';
export type ChatLength = 'Concise' | 'Balanced' | 'Detailed' | 'Short' | 'Medium';
export type ChatAcademicLevel = 'High School' | 'Undergraduate' | 'Advanced';
export type ChatQuote = { id: string; text: string; seq?: number };
export type ChatBranchOrigin = {
  chatId: string | null;
  title: string;
  parentSeq: number;
  checkpointTurn: number;
  preview: string;
  available: boolean;
};
export type ChatBranchLink = {
  chatId: string;
  title: string;
  parentSeq: number;
  checkpointTurn: number;
  preview: string;
  createdAt: number;
};
export type ChatCompareModelOption = {
  provider: string;
  model: string;
};

export type ChatSubmitControls = {
  level?: ChatAcademicLevel;
  socratic?: boolean;
  temporary?: boolean;
  deepResearch?: boolean;
  compareModels?: ChatCompareModelOption[];
  tutorId?: string;
  promptOverride?: string;
};
export type ChatSummary = {
  id: string;
  title: string;
  at: number;
  notebookId?: string;
  temporary?: boolean;
  branchOf?: ChatBranchOrigin;
  branches?: ChatBranchLink[];
};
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
  quotes: ChatQuote[];
  notebookId?: string;
  sourceSelections?: Record<string, string[]>;
  artifactKind?: ChatExtendedArtifactKind;
  compareModels?: ChatCompareModelOption[];
  temporary?: boolean;
  branchOf?: ChatBranchOrigin;
  branches?: ChatBranchLink[];
  scroll: number | null;
};
const empty: ChatSession = {
  messages: [], partial: '', phase: '', error: '', received: false, pending: false,
  documents: [], title: 'New chat', before: null, loading: false, loaded: false, historyLoading: false,
  uploading: false, suspended: false, draft: '', files: [], quotes: [], scroll: null,
};
type Draft = Pick<ChatSession, 'draft' | 'files' | 'quotes' | 'sourceSelections' | 'artifactKind' | 'temporary'>;
const activeKey = 'pagelm-access-chat-jobs';
const currentDraftKey = 'pagelm-access-current-draft';
const UPLOAD_FORM_FIELDS = new Set(['q', 'chatId', 'notebookId', 'sourceIds', 'mode', 'length', 'memory', 'web', 'artifactKind']);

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
    if (read(id).temporary) return;
    try {
      const active = JSON.parse(localStorage.getItem(activeKey) ?? '{}') as Record<string, string>;
      if (url) active[id] = url;
      else delete active[id];
      localStorage.setItem(activeKey, JSON.stringify(active));
    } catch {}
  }

  function restoreActive(id: string) {
    if (read(id).temporary) return undefined;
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
          const current = read(id);
          if (value && !current.temporary && !current.draft && !current.files.length && !current.quotes.length && !current.artifactKind && !current.pending) {
            update(id, {
              ...value,
              quotes: Array.isArray(value.quotes) ? value.quotes : [],
            });
          }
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
    const { draft, files, quotes, sourceSelections, artifactKind, temporary } = read(id);
    draftTransaction('readwrite', store => {
      if (temporary) {
        store.delete(id);
        return;
      }
      if (draft || files.length || quotes.length || artifactKind || Object.values(sourceSelections ?? {}).some(ids => ids.length)) {
        store.put({ draft, files, quotes, sourceSelections, artifactKind }, id);
      } else {
        store.delete(id);
      }
    });
  }

  function addQuote(id: string, rawText: string, seq?: number) {
    const cleaned = rawText.replace(/\s+/g, ' ').trim().slice(0, 480);
    if (!cleaned) return;
    const current = read(id).quotes;
    if (current.some(item => item.text === cleaned)) return;
    const nextQuote: ChatQuote = {
      id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `q-${Date.now()}`,
      text: cleaned,
      ...(seq !== undefined ? { seq } : {}),
    };
    saveDraft(id, { quotes: [...current.slice(-3), nextQuote] });
  }

  function removeQuote(id: string, quoteId: string) {
    saveDraft(id, { quotes: read(id).quotes.filter(item => item.id !== quoteId) });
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
          if (!read(id).temporary) void refresh().catch(() => {});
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
      update(id, {
        title: data.chat.title,
        notebookId: data.chat.notebookId,
        temporary: data.chat.temporary === true,
        branchOf: data.chat.branchOf,
        branches: data.chat.branches,
        messages: data.messages,
        documents: data.documents,
        before: data.before,
        loaded: true,
      });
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

  async function submit(
    id: string,
    mode: ChatMode,
    length: ChatLength,
    memory: boolean,
    web: boolean,
    notebookId?: string,
    sourceIds?: string[],
    controls?: ChatSubmitControls
  ) {
    const state = read(id);
    const existing = chatIdPattern.test(id);
    const overrideText = controls?.promptOverride?.trim();
    const hasInput = !!(overrideText || state.draft.trim() || state.quotes.length || state.files.length || sourceIds?.length);
    if (state.pending || deleting.has(id) || (existing && !state.loaded) || !hasInput) return;
    const controller = new AbortController();
    uploads.set(id, controller);

    const quotedBlock = !overrideText && state.quotes.length
      ? state.quotes.map(item => `> "${item.text}"`).join('\n\n')
      : '';
    const baseQuestion = overrideText
      || state.draft.trim()
      || (quotedBlock ? 'Explain this quoted passage further.' : 'Review the attached material');
    const q = [quotedBlock, baseQuestion].filter(Boolean).join('\n\n').slice(0, 10000);
    const isTemporary = existing ? !!state.temporary : !!(controls?.temporary ?? state.temporary);
    const effectiveMemory = isTemporary ? false : memory;

    const options: Record<string, unknown> = {
      q,
      mode,
      length,
      memory: effectiveMemory,
      web,
      ...(existing ? { chatId: id } : {}),
      ...(notebookId ? { notebookId } : {}),
      ...(sourceIds?.length ? { sourceIds } : {}),
      ...(state.artifactKind ? { artifactKind: state.artifactKind } : {}),
      ...(controls?.level ? { level: controls.level } : {}),
      ...(controls?.socratic ? { socratic: true } : {}),
      ...(controls?.deepResearch && !state.artifactKind && !(controls?.compareModels?.length) ? { deepResearch: true } : {}),
      ...(controls?.compareModels && controls.compareModels.length >= 2 && !state.artifactKind ? { compareModels: controls.compareModels.slice(0, 3) } : {}),
      ...(controls?.tutorId ? { tutorId: controls.tutorId } : {}),
      ...(isTemporary ? { temporary: true } : {}),
    };

    const uploadingFiles = overrideText ? [] : state.files;
    update(id, { pending: true, uploading: true, error: '', suspended: false, phase: uploadingFiles.length ? 'Reading your files…' : 'Starting answer…' });
    try {
      await connect();
      const signal = controller.signal;
      let request: RequestInit;
      if (uploadingFiles.length) {
        const form = new FormData();
        for (const [key, value] of Object.entries(options)) {
          if (!UPLOAD_FORM_FIELDS.has(key)) continue;
          form.set(key, Array.isArray(value) ? JSON.stringify(value) : String(value));
        }
        for (const file of uploadingFiles) form.append('files', file);
        const headerControls: Record<string, unknown> = {
          ...(controls?.level ? { level: controls.level } : {}),
          ...(controls?.socratic ? { socratic: true } : {}),
          ...(controls?.deepResearch && !state.artifactKind && !(controls?.compareModels?.length) ? { deepResearch: true } : {}),
          ...(controls?.compareModels && controls.compareModels.length >= 2 && !state.artifactKind ? { compareModels: controls.compareModels.slice(0, 3) } : {}),
          ...(controls?.tutorId ? { tutorId: controls.tutorId } : {}),
          ...(isTemporary ? { temporary: true } : {}),
        };
        request = {
          method: 'POST',
          ...(Object.keys(headerControls).length ? { headers: { 'x-pagelm-chat-controls': JSON.stringify(headerControls) } } : {}),
          body: form,
          signal,
        };
      } else {
        request = {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(options),
          signal,
        };
      }
      const response = await fetch('/chat', request);
      const data = await response.json() as { chatId: string; notebookId?: string; temporary?: boolean; documents: ChatDocument[]; stream: string; error?: string };
      if (!response.ok) throw new Error(requestError(data));
      if (!chatIdPattern.test(data.chatId) || (existing && data.chatId !== id)) throw new Error('Invalid session response.');
      chatSocketUrl(data.stream, data.chatId, location.origin);
      if (!overrideText) {
        saveDraft(id, { draft: '', files: [], quotes: [], sourceSelections: {}, artifactKind: undefined, temporary: existing ? state.temporary : false });
      }
      update(id, { pending: false, uploading: false, phase: '' });
      const resolvedTemporary = data.temporary === true || isTemporary;
      update(data.chatId, {
        messages: [...state.messages, { role: 'user', content: q }],
        documents: data.documents,
        title: existing ? state.title : q.replace(/^>\s*"[^"]*"\s*/g, '').slice(0, 68) || q.slice(0, 68),
        notebookId: data.notebookId ?? state.notebookId,
        temporary: resolvedTemporary,
        branchOf: state.branchOf,
        branches: state.branches,
        loaded: true,
        loading: false,
        before: state.before,
        suspended: false,
      });
      watch(data.chatId, data.stream);
      if (!resolvedTemporary) void refresh().catch(() => {});
      return data.chatId;
    } catch (error) {
      update(id, {
        pending: false,
        uploading: false,
        phase: '',
        error: controller.signal.aborted ? '' : (error as Error).message,
      });
    } finally { uploads.delete(id); }
  }

  async function branchConversation(id: string, uptoSeq?: number) {
    if (!chatIdPattern.test(id)) throw new Error('Conversation must be saved before branching.');
    if (read(id).pending) throw new Error('Wait for the current answer to finish before branching.');
    const response = await fetch(`/chats/${encodeURIComponent(id)}/branch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(uptoSeq !== undefined ? { uptoSeq } : {}),
    });
    const data = await response.json().catch(() => ({})) as {
      ok?: boolean;
      chatId?: string;
      chat?: ChatSummary;
      error?: string;
    };
    if (!response.ok || !data.chatId || !chatIdPattern.test(data.chatId)) {
      throw new Error(data.error === 'notebook is archived and read-only'
        ? 'Restore this archived notebook before creating a branch.'
        : data.error === 'chat limit reached'
          ? 'You have reached the session limit.'
          : 'Could not branch this conversation.');
    }
    const current = read(id);
    if (data.chat?.branchOf) {
      const nextLink: ChatBranchLink = {
        chatId: data.chatId,
        title: data.chat.title,
        parentSeq: data.chat.branchOf.parentSeq,
        checkpointTurn: data.chat.branchOf.checkpointTurn,
        preview: data.chat.branchOf.preview,
        createdAt: data.chat.at,
      };
      update(id, { branches: [nextLink, ...(current.branches ?? [])] });
    }
    if (!data.chat?.temporary) void refresh().catch(() => {});
    return data.chatId;
  }

  function pause(id: string) {
    uploads.get(id)?.abort();
    clearTimeout(retries.get(id));
    retries.delete(id);
    const socket = sockets.get(id);
    sockets.delete(id);
    socket?.close();
    update(id, { suspended: !!socket || !read(id).uploading, pending: false, partial: '', phase: '' });
  }

  function forget(id: string) {
    clearTimeout(retries.get(id));
    retries.delete(id);
    const socket = sockets.get(id);
    sockets.delete(id);
    socket?.close();
    entries.delete(id);
    summaries = summaries.filter(item => item.id !== id);
    revision++;
    try {
      const active = JSON.parse(localStorage.getItem(activeKey) ?? '{}') as Record<string, string>;
      if (id in active) {
        delete active[id];
        localStorage.setItem(activeKey, JSON.stringify(active));
      }
    } catch {}
    draftTransaction('readwrite', store => store.delete(id));
    emit();
  }

  async function clearTemporary(id: string, options: { keepalive?: boolean } = {}) {
    if (!chatIdPattern.test(id)) {
      saveDraft(id, { temporary: false, draft: '', files: [], quotes: [] });
      return;
    }
    uploads.get(id)?.abort();
    forget(id);
    try {
      await fetch(`/chats/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        keepalive: options.keepalive ?? true,
      });
    } catch {}
  }

  async function selectComparisonCandidate(id: string, seq: number, candidateId: string) {
    if (!chatIdPattern.test(id)) throw new Error('Invalid session.');
    const response = await fetch(`/chats/${encodeURIComponent(id)}/select-model`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seq, candidateId }),
    });
    const data = await response.json().catch(() => ({})) as {
      ok?: boolean;
      content?: string;
      citations?: CitationItem[];
      verification?: ClaimVerificationReport;
      comparison?: ChatModelComparisonView;
      error?: string;
    };
    if (!response.ok || !data.ok || !data.content || !data.comparison) {
      throw new Error(data.error || 'Could not select model response.');
    }
    const curr = read(id);
    const messages = curr.messages.map((msg) =>
      msg.seq === seq && msg.role === 'assistant'
        ? {
            ...msg,
            content: data.content!,
            ...(data.citations ? { citations: data.citations } : { citations: [] }),
            ...(data.verification ? { verification: data.verification } : {}),
            comparison: data.comparison,
          }
        : msg,
    );
    update(id, { messages });
  }

  function recordChainedAction(id: string, seq: number | undefined, chained: ChainedToolResult) {
    const curr = read(id);
    if (!curr.messages.length) return;
    const messages = curr.messages.map((msg, idx) => {
      const matches = seq !== undefined
        ? msg.seq === seq && msg.role === 'assistant'
        : idx === curr.messages.length - 1 && msg.role === 'assistant';
      return matches ? { ...msg, toolChain: chained } : msg;
    });
    update(id, { messages });
  }

  function appendVoiceTurn(
    draftOrChatId: string,
    payload: {
      chatId: string;
      notebookId?: string;
      temporary?: boolean;
      userText: string;
      userSeq: number;
      assistantSeq: number;
      answer: string;
      citations?: CitationItem[];
      verification?: ClaimVerificationReport;
      tutor?: ChatTutorBadge;
    },
  ) {
    const curr = read(payload.chatId).loaded ? read(payload.chatId) : read(draftOrChatId);
    const userMsg: ChatMessage = { seq: payload.userSeq, role: 'user', content: payload.userText };
    const assistantMsg: ChatMessage = {
      seq: payload.assistantSeq,
      role: 'assistant',
      content: payload.answer,
      ...(payload.citations?.length ? { citations: payload.citations } : {}),
      ...(payload.verification ? { verification: payload.verification } : {}),
      ...(payload.tutor ? { tutor: payload.tutor } : {}),
    };
    const existingSeqs = new Set(curr.messages.map((m) => m.seq).filter(Boolean));
    const nextMessages = [
      ...curr.messages,
      ...(existingSeqs.has(payload.userSeq) ? [] : [userMsg]),
      ...(existingSeqs.has(payload.assistantSeq) ? [] : [assistantMsg]),
    ];
    update(payload.chatId, {
      ...curr,
      title: curr.loaded ? curr.title : payload.userText.slice(0, 68) || 'Voice Tutor Session',
      notebookId: payload.notebookId ?? curr.notebookId,
      temporary: payload.temporary === true || !!curr.temporary,
      loaded: true,
      loading: false,
      pending: false,
      partial: '',
      phase: '',
      messages: nextMessages,
    });
    if (!payload.temporary) void refresh().catch(() => {});
  }

  return {
    read, refresh, connect, load, loadEarlier, submit, saveDraft, restoreDraft,
    addQuote, removeQuote, branchConversation, clearTemporary,
    selectComparisonCandidate, recordChainedAction, appendVoiceTurn,
    hasPending: () => [...entries.values()].some(item => item.pending),
    getDraftKey: () => draftKey,
    getServerDraftKey: () => '',
    restoreDraftKey() {
      try {
        const value = localStorage.getItem(currentDraftKey);
        if (value && /^draft-[0-9a-f-]{36}$/.test(value)) { draftKey = value; emit(); }
      } catch {}
    },
    startDraft(options?: { temporary?: boolean }) {
      if (!read(draftKey).pending && options?.temporary === undefined) {
        if (options === undefined) return;
      }
      if (read(draftKey).pending || options?.temporary !== undefined) {
        draftKey = `draft-${crypto.randomUUID()}`;
        try { localStorage.setItem(currentDraftKey, draftKey); } catch {}
        if (options?.temporary) {
          entries.set(draftKey, { ...empty, temporary: true });
        }
        emit();
      }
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
    pause,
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
    forget,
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
