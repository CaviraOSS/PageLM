import * as crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import { owner_key } from './flashcard_store.ts';
import { quiz } from './quiz.ts';

type job = { owner: string; sockets: Set<WebSocket>; events: object[]; done: boolean };
declare global { var __pagelm_quiz: Map<string, job> | undefined; var __pagelm_realtime: boolean | undefined; }
const jobs = globalThis.__pagelm_quiz ||= new Map<string, job>();

const send = (ws: WebSocket, event: object) => {
  if (ws.readyState === 1) {
    try { ws.send(JSON.stringify(event), () => {}); } catch { ws.terminate(); }
  }
};
const emit = (job: job, event: object) => {
  job.events.push(event);
  for (const ws of job.sockets) send(ws, event);
};

export const start_quiz = (token: string, topic: string) => {
  const owner = owner_key(token);
  const active = [...jobs.values()].filter(job => !job.done);
  if (active.length >= 100 || active.filter(job => job.owner === owner).length >= 2) return null;
  if (jobs.size >= 100) {
    const expired = [...jobs].find(([, job]) => job.done);
    if (expired) { for (const ws of expired[1].sockets) ws.close(1000, 'expired'); jobs.delete(expired[0]); }
  }
  const id = crypto.randomUUID(), job: job = { owner, sockets: new Set(), events: [], done: false };
  jobs.set(id, job);
  emit(job, { type: 'phase', value: 'generating' });
  void quiz(topic).then(result => { emit(job, { type: 'quiz', quiz: result }); emit(job, { type: 'done' }); })
    .catch(() => emit(job, { type: 'error', error: 'quiz generation failed' }))
    .finally(() => {
      job.done = true;
      const timer = setTimeout(() => { for (const ws of job.sockets) ws.close(1000, 'expired'); jobs.delete(id); }, 300000);
      timer.unref();
    });
  return id;
};

export const realtime_available = () => globalThis.__pagelm_realtime === true;

export const subscribe_quiz = (token: string, id: string, ws: WebSocket) => {
  const job = jobs.get(id);
  if (!job || job.owner !== owner_key(token) || job.sockets.size >= 3) return false;
  job.sockets.add(ws);
  ws.on('close', () => job.sockets.delete(ws));
  send(ws, { type: 'ready', quizId: id });
  for (const event of job.events) send(ws, event);
  return true;
};
