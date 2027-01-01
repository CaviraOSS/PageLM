import { read_generation_evidence } from '../workspace/generation-evidence.ts';
import { generate_flashcards } from '../study/flashcard-generation.ts';
import { import_cards, FlashcardError } from '../study/flashcards.ts';
import { realtime_jobs } from '../realtime/jobs.ts';
import { owner_key } from '../db/sqlite.ts';
import { learning_context, record_event } from '../ai/learning.ts';
import type { ArtifactScopeInput } from '../workspace/artifacts.ts';
import { WorkspaceError } from '../workspace/contracts.ts';

let jobs: ReturnType<typeof realtime_jobs> | undefined;

export const start_flashcard_generation = (token: string, topic: string, scope?: ArtifactScopeInput) => {
  const queue = jobs ||= realtime_jobs();
  const id = queue.create(token, 'flashcards');
  if (!id) return null;
  void (async () => {
    queue.emit(id, { type: 'phase', value: 'generating' });
    const owner = owner_key(token);
    const [context, evidence] = await Promise.all([
      learning_context(owner, topic).catch(() => ''),
      read_generation_evidence(owner, scope, topic, 'flashcards'),
    ]);
    const cards = await generate_flashcards(topic, undefined, context, evidence.promptText);
    const result = import_cards(token, { cards }, { title: topic, topic: topic.slice(0, 200), scope, settings: { count: cards.length } });
    if (result.artifactId) void record_event(token, { kind: 'flashcard', topic, detail: String(result.imported) }, { notebookId: result.notebookId, eventId: result.artifactId }).catch(() => {});
    queue.emit(id, { type: 'flashcards', flashcards: result.flashcards, imported: result.imported, artifactId: result.artifactId });
    queue.emit(id, { type: 'done' });
  })().catch(err => {
    const code = err instanceof FlashcardError && err.code === 'flashcard limit reached'
      ? 'flashcard limit reached'
      : err instanceof WorkspaceError
        ? err.message
        : 'flashcard generation failed';
    queue.emit(id, { type: 'error', error: code });
  }).finally(() => queue.finish(id)).catch(err => console.error('job persistence failed', err));
  return id;
};
