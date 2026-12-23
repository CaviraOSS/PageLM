import { quiz } from '../study/quiz.ts';
import { realtime_jobs } from '../realtime/jobs.ts';
import { owner_key } from '../db/sqlite.ts';
import { learning_context } from '../ai/learning.ts';

let jobs: ReturnType<typeof realtime_jobs> | undefined;

export const start_quiz = (token: string, topic: string) => {
  const queue = jobs ||= realtime_jobs();
  const id = queue.create(token, 'quiz');
  if (!id) return null;
  void (async () => {
    queue.emit(id, { type: 'phase', value: 'generating' });
    const context = await learning_context(owner_key(token), topic).catch(() => '');
    const result = await quiz(topic, undefined, context);
    queue.emit(id, { type: 'quiz', quiz: result });
    queue.emit(id, { type: 'done' });
  })().catch(() => queue.emit(id, { type: 'error', error: 'quiz generation failed' })).finally(() => queue.finish(id)).catch(err => console.error('job persistence failed', err));
  return id;
};
