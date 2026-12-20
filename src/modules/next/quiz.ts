import { quiz } from '../study/quiz.ts';
import { realtime_jobs } from '../realtime/jobs.ts';

let jobs: ReturnType<typeof realtime_jobs> | undefined;

export const start_quiz = (token: string, topic: string) => {
  const queue = jobs ||= realtime_jobs();
  const id = queue.create(token, 'quiz');
  if (!id) return null;
  queue.emit(id, { type: 'phase', value: 'generating' });
  void quiz(topic).then(result => {
    queue.emit(id, { type: 'quiz', quiz: result });
    queue.emit(id, { type: 'done' });
  }).catch(() => queue.emit(id, { type: 'error', error: 'quiz generation failed' })).finally(() => queue.finish(id));
  return id;
};
