import { quiz } from '../study/quiz.ts';
import { realtime_jobs } from '../realtime/jobs.ts';
import { owner_key } from '../db/sqlite.ts';
import { learning_context, record_event } from '../ai/learning.ts';
import { randomUUID } from 'node:crypto';
import { save_artifact, type ArtifactScopeInput } from '../workspace/artifacts.ts';

let jobs: ReturnType<typeof realtime_jobs> | undefined;

export const start_quiz = (token: string, topic: string, scope?: ArtifactScopeInput) => {
  const queue = jobs ||= realtime_jobs();
  const id = queue.create(token, 'quiz');
  if (!id) return null;
  void (async () => {
    queue.emit(id, { type: 'phase', value: 'generating' });
    const context = await learning_context(owner_key(token), topic).catch(() => '');
    const result = await quiz(topic, undefined, context);
    const { artifact } = save_artifact(owner_key(token), { kind: 'quiz', payloadId: randomUUID(), title: topic.slice(0, 120), topic: topic.slice(0, 200), settings: { questionCount: result.length }, scope, content: { items: result } });
    void record_event(token, { kind: 'quiz', topic, detail: artifact.title }, { notebookId: artifact.notebookId, eventId: artifact.id }).catch(() => {});
    queue.emit(id, { type: 'quiz', quiz: result, artifactId: artifact.id });
    queue.emit(id, { type: 'done' });
  })().catch(() => queue.emit(id, { type: 'error', error: 'quiz generation failed' })).finally(() => queue.finish(id)).catch(err => console.error('job persistence failed', err));
  return id;
};
