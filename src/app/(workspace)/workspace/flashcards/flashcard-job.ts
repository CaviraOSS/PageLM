import type { SourceScope } from '../../_components/useSourceScope';
const pendingKey = 'pagelm.flashcards.pending';
const initial = { topic: '', busy: false, error: '', notice: '', revision: 0 };
let snapshot = initial;
const listeners = new Set<() => void>();

function update(patch: Partial<typeof initial>) {
  snapshot = { ...snapshot, ...patch };
  for (const listener of listeners) listener();
}

export const flashcardJob = {
  getSnapshot: () => snapshot,
  getServerSnapshot: () => initial,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};

type Pending = { id: string; topic: string };
const isJobId = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);

function remember(pending?: Pending) {
  try {
    if (pending) sessionStorage.setItem(pendingKey, JSON.stringify(pending));
    else sessionStorage.removeItem(pendingKey);
  } catch {}
}

function fail(message: string) {
  remember();
  update({ error: message, busy: false });
}

function follow(pending: Pending, retry = true) {
  const { id, topic } = pending;
  const url = new URL(`/ws/flashcards?flashcardsId=${encodeURIComponent(id)}`, location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  let socket: WebSocket;
  try { socket = new WebSocket(url); } catch { fail('The flashcard connection was interrupted.'); return; }
  socket.onmessage = event => {
    try {
      const value = JSON.parse(event.data);
      if (value.type === 'error') {
        const msg = value.error === 'flashcard limit reached'
          ? 'Flashcard limit reached. Delete some cards first.'
          : typeof value.error === 'string' && /archived|unavailable in this notebook|notebook not found/i.test(value.error)
            ? 'One or more selected sources or the notebook became unavailable. Review your selection and try again.'
            : 'Could not generate flashcards. Check your model settings.';
        fail(msg);
      } else if (value.type === 'flashcards') {
        if (!Array.isArray(value.flashcards) || value.flashcards.length < 10 || !value.flashcards.every((card: { question?: string; answer?: string; tag?: string }) => card && typeof card.question === 'string' && typeof card.answer === 'string' && typeof card.tag === 'string')) throw new Error('The generated deck was incomplete. Try again.');
        const count = Number(value.imported) || value.flashcards.length;
        remember();
        update({ notice: `Added ${count} cards about “${topic}” to your deck.`, busy: false, revision: snapshot.revision + 1 });
      } else return;
    } catch (error) {
      fail(error instanceof SyntaxError ? 'Could not read the generated flashcards.' : error instanceof Error ? error.message : 'Could not read the generated flashcards.');
    }
    socket.onclose = null;
    socket.close();
  };
  socket.onclose = event => {
    if (retry && event.code !== 1000 && event.code !== 1008) {
      window.setTimeout(() => follow(pending, false), 400);
      return;
    }
    fail(event.code === 1000 ? 'The connection closed before the deck was ready.' : 'The flashcard connection was interrupted.');
  };
}

export function prepareFlashcardTopic(topic: string) {
  if (!snapshot.busy) update({ topic: topic.trim().slice(0, 4000) });
}

export function setFlashcardTopic(topic: string) {
  if (!snapshot.busy) update({ topic });
}

export function resumeFlashcardJob() {
  if (snapshot.busy || snapshot.revision) return;
  try {
    const pending = JSON.parse(sessionStorage.getItem(pendingKey) || 'null');
    if (!pending || !isJobId(pending.id) || typeof pending.topic !== 'string') return;
    update({ topic: pending.topic, busy: true, error: '', notice: '' });
    follow(pending);
  } catch { remember(); }
}

export async function generateFlashcards(raw: string, scope?: SourceScope) {
  const topic = raw.trim().slice(0, 4000);
  if (!topic || snapshot.busy) return;
  update({ topic, busy: true, error: '', notice: '' });
  try {
    const response = await fetch('/flashcards/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic, scope }) });
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { code?: string } | null;
      if (payload?.code === 'notebook_archived') throw new Error('This notebook is archived and read-only. Choose an active notebook.');
      if (response.status === 404) throw new Error('One or more selected sources or the notebook are no longer available. Review your selection and try again.');
      throw new Error(response.status === 429 ? 'Another flashcard deck is already being generated. Wait for it to finish.' : 'Could not start flashcard generation.');
    }
    const data = await response.json();
    const url = new URL(data.stream, location.origin);
    if (!isJobId(data.jobId) || url.origin !== location.origin || url.pathname !== '/ws/flashcards' || url.searchParams.get('flashcardsId') !== data.jobId) throw new Error('Invalid flashcard stream.');
    const pending = { id: data.jobId, topic };
    remember(pending);
    follow(pending);
  } catch (error) {
    fail(error instanceof Error ? error.message : 'Could not generate flashcards.');
  }
}
