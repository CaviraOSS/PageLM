'use client';
import { useEffect, useState } from 'react';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { createToolState } from '../studio/tool-state';
import CompanionPage, { type CompanionModel } from './CompanionPage';

type Reply = {
  topic: string;
  answer: string;
  flashcards: { q: string; a: string; tags: string[] }[];
};
type Turn = { question: string; result: Reply; saved: number[] };
type Task = { id: string; title: string; files?: { id: string; originalName: string }[] };

const companion = createToolState({
  source: '', mode: 'text', file: '', question: '', turns: [] as Turn[],
  busy: false, error: '',
});

function change(field: string, value: string) {
  if (field === 'question') companion.update({ question: value });
  if (field === 'source' || field === 'mode' || field === 'file') {
    companion.update({ [field]: value, turns: [] });
  }
}

async function submit() {
  const state = companion.read();
  const question = state.question.trim();
  if (state.busy || !question || (state.mode === 'text' ? !state.source.trim() : !state.file)) return;
  const history = state.turns.flatMap(turn => [
    { role: 'user', content: turn.question },
    { role: 'assistant', content: turn.result.answer.slice(0, 10000) },
  ]).slice(-20);
  const body = { question, ...(state.mode === 'text' ? { documentText: state.source.trim() } : { filePath: state.file }), history };
  const encoder = new TextEncoder();
  while (history.length && encoder.encode(JSON.stringify(body)).length > 65536) history.splice(0, 2);
  if (encoder.encode(JSON.stringify(body)).length > 65536) {
    companion.update({ error: 'This material is too large. Shorten it or use a planner attachment.' });
    return;
  }
  companion.update({ busy: true, error: '' });
  try {
    const response = await fetch('/api/companion/ask', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(response.status === 429 ? 'The companion is busy. Try again shortly.'
        : response.status === 404 ? 'The source is no longer available.' : 'Could not answer from this material.');
    }
    const { companion: result } = await response.json() as { companion?: Reply };
    if (!result || typeof result.topic !== 'string' || typeof result.answer !== 'string' ||
      !Array.isArray(result.flashcards) || result.flashcards.length > 50 ||
      !result.flashcards.every(card => card && typeof card.q === 'string' && typeof card.a === 'string' &&
        Array.isArray(card.tags) && card.tags.every(tag => typeof tag === 'string'))) {
      throw new Error('Could not read the companion response.');
    }
    companion.update({ turns: [...state.turns, { question, result, saved: [] }], question: '' });
  } catch (error) {
    companion.update({ error: error instanceof Error ? error.message : 'Could not answer.' });
  } finally {
    companion.update({ busy: false });
  }
}

async function saveCard(i: number, j: number) {
  const { busy, turns } = companion.read();
  const turn = turns[i];
  const card = turn?.result.flashcards[j];
  if (busy || !card || turn.saved.includes(j) || !card.q.trim() || !card.a.trim()) return;
  companion.update({ busy: true });
  try {
    const tag = (card.tags.find(item => item.trim()) || turn.result.topic.trim() || 'Study companion').slice(0, 200);
    const response = await fetch('/flashcards', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: card.q, answer: card.a, tag }),
    });
    if (!response.ok) throw new Error();
    companion.update({ turns: turns.map((item, index) => index === i ? { ...item, saved: [...item.saved, j] } : item) });
  } catch {
    companion.update({ error: 'Could not save the card.' });
  } finally {
    companion.update({ busy: false });
  }
}

export default function Page() {
  const { navigate, ready } = useWorkspace();
  const model = companion.useSnapshot();
  const [sources, setSources] = useState<CompanionModel['sources']>([]);
  const [sourcesError, setSourcesError] = useState('');
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/tasks', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error();
        const { tasks } = await response.json() as { tasks: Task[] };
        if (!Array.isArray(tasks)) throw new Error();
        if (controller.signal.aborted) return;
        setSources(tasks.flatMap(task => (Array.isArray(task.files) ? task.files : []).map(file => ({
          id: file.id, task_id: task.id, task: task.title, name: file.originalName,
        }))));
        setSourcesError('');
      } catch {
        if (!controller.signal.aborted) setSourcesError('Could not load planner attachments.');
      }
    })();
    return () => controller.abort();
  }, [ready]);

  return <CompanionPage model={{ ...model, sources, sourcesError, back: () => navigate('practice'), change, submit, saveCard }} />;
}
