import { randomUUID as uuid } from 'node:crypto';
import { z } from 'zod';
import type { WebSocket as socket } from 'ws';
import { quiz } from './quiz.ts';
import { getByCookies as session } from './server/sessions.ts';
import { allowed_origin } from './server/guard.ts';

type job = { owner: string; sockets: Set<socket>; events: object[]; done: boolean };
const jobs = new Map<string, job>();
const input = z.object({ topic: z.string().trim().min(1).max(4000) });
const send = (ws: socket, event: object) => { if (ws.readyState === 1) ws.send(JSON.stringify(event)); };
const emit = (job: job, event: object) => { job.events.push(event); for (const ws of job.sockets) send(ws, event); };

export default (app: any) => {
  app.post('/quiz', (req: any, res: any) => {
    const parsed = input.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'topic required' });
    const owner = req.session.session.identifier;
    const active = [...jobs.values()].filter(job => !job.done);
    if (active.length >= 100 || active.filter(job => job.owner === owner).length >= 2) return res.status(429).json({ ok: false, error: 'quiz limit reached' });
    if (jobs.size >= 100) {
      const expired = [...jobs].find(([, job]) => job.done);
      if (expired) { for (const ws of expired[1].sockets) ws.close(1000, 'expired'); jobs.delete(expired[0]); }
    }
    const id = uuid(), job: job = { owner, sockets: new Set(), events: [], done: false };
    jobs.set(id, job);
    res.status(202).json({ ok: true, quizId: id, stream: `/ws/quiz?quizId=${id}` });
    emit(job, { type: 'phase', value: 'generating' });
    void quiz(parsed.data.topic).then(out => { emit(job, { type: 'quiz', quiz: out }); emit(job, { type: 'done' }); }).catch(() => emit(job, { type: 'error', error: 'quiz generation failed' })).finally(() => {
      job.done = true;
      const timer = setTimeout(() => { for (const ws of job.sockets) ws.close(1000, 'expired'); jobs.delete(id); }, 300000);
      timer.unref();
    });
  });

  app.ws('/ws/quiz', (ws: socket, req: any) => {
    ws.on('error', () => {});
    try {
      const user = session(req.headers.cookie || '');
      const id = new URL(req.url, 'http://localhost').searchParams.get('quizId') || '';
      const job = jobs.get(id);
      if (!allowed_origin(req) || !user || Date.now() - user.session.created >= 30 * 86400000 || !job || job.owner !== user.session.identifier || job.sockets.size >= 3) return ws.close(1008, 'not available');
      job.sockets.add(ws);
      ws.on('close', () => job.sockets.delete(ws));
      send(ws, { type: 'ready', quizId: id });
      for (const event of job.events) send(ws, event);
    } catch { ws.close(1008, 'not available'); }
  });
};
