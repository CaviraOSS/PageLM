import { createServer } from 'node:http';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import next from 'next';
import next_env from '@next/env';
import { WebSocketServer } from 'ws';
import { allowed_origin } from './dist/modules/http/guard.js';
import { session_store } from './dist/modules/auth/sessions.js';
import { realtime_jobs } from './dist/modules/realtime/jobs.js';
import { planner_db, planner_notices, reminder_dispatch } from './dist/modules/planner/index.js';
import { owner_key } from './dist/modules/db/sqlite.js';
import { debate_db } from './dist/modules/study/debate.js';
import { prune_memory } from './dist/modules/ai/memory.js';

const dev = process.argv.includes('--dev');
if (dev) {
  process.env.NODE_ENV = 'development';
  // Next's env reload restores the initial environment before loading .env files.
  process.env.__NEXT_DEV_SERVER = '1';
} else if (!process.env.NODE_ENV) process.env.NODE_ENV = 'production';
next_env.loadEnvConfig(process.cwd(), dev);
const port = Number(process.env.APP_PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('invalid port');
globalThis.__pagelm_extract_worker = fileURLToPath(new URL('./dist/modules/documents/extract_worker.js', import.meta.url));
// Next installs its own upgrade listener; keep it off the public server.
const app = next({ dev, hostname: '127.0.0.1', port, httpServer: new EventEmitter() });
await app.prepare();
const sessions = session_store(), jobs = realtime_jobs(), planner = planner_db(), debates = debate_db();
const clean_memory = () => { void prune_memory().catch(err => console.error('memory cleanup failed', err)); };
clean_memory();
setInterval(clean_memory, 60 * 60 * 1000).unref();
const dispatch_reminders = reminder_dispatch(planner);
const dispatch_notices = planner_notices(planner);
const planner_latest = planner.prepare('select coalesce(max(seq), 0) as seq from planner_events where owner = ?');
const planner_after = planner.prepare('select seq, data from planner_events where owner = ? and seq > ? order by seq limit 100');
const debate_get = debates.prepare('select 1 from debates where owner = ? and id = ?');
const debate_latest = debates.prepare('select coalesce(max(seq), 0) as seq from debate_events where owner = ? and debate = ? and channel = ?');
const debate_after = debates.prepare('select seq, data from debate_events where owner = ? and debate = ? and channel = ? and seq > ? order by seq limit 100');
const server = createServer(app.getRequestHandler());
server.requestTimeout = 30000;
const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
globalThis.__pagelm_realtime = true;
server.on('upgrade', (req, socket, head) => {
  try {
    if (!allowed_origin(req) || sockets.clients.size >= 1000) return socket.destroy();
    const url = new URL(req.url || '', 'http://localhost');
    const kind = url.pathname === '/ws/chat' ? 'chat' : url.pathname === '/ws/quiz' ? 'quiz' : url.pathname === '/ws/flashcards' ? 'flashcards' : url.pathname === '/ws/smartnotes' ? 'smartnotes' : url.pathname === '/ws/exams' ? 'exams' : url.pathname === '/ws/podcast' ? 'podcast' : url.pathname === '/ws/planner' ? 'planner' : url.pathname === '/ws/debate' ? 'debate' : url.pathname === '/ws/debate/analyze' ? 'analysis' : null;
    if (!kind) return dev && url.pathname.startsWith('/_next/') ? app.getUpgradeHandler()(req, socket, head) : socket.destroy();
    const token = (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith('fubelt.ss='))?.slice(10) || '';
    const id = kind === 'planner' ? token : url.searchParams.get(kind === 'chat' ? 'jobId' : kind === 'quiz' ? 'quizId' : kind === 'flashcards' ? 'flashcardsId' : kind === 'exams' ? 'runId' : kind === 'podcast' ? 'pid' : kind === 'debate' || kind === 'analysis' ? 'debateId' : 'noteId') || '';
    const subject = url.searchParams.get('chatId');
    if (!sessions.valid(token) || (kind !== 'planner' && !/^[a-f0-9-]{36}$/.test(id))) return socket.destroy();
    const live_debate = kind === 'debate' || kind === 'analysis', owner = live_debate || kind === 'planner' ? owner_key(token) : '';
    const job = kind === 'planner' || live_debate ? null : jobs.get(token, kind, id);
    if (live_debate ? !debate_get.get(owner, id) : kind !== 'planner' && (!job || (kind === 'chat' && job.subject !== subject))) return socket.destroy();
    let index = kind === 'planner' ? Number(planner_latest.get(owner)?.seq || 0) : live_debate ? Number(debate_latest.get(owner, id, kind)?.seq || 0) : 0;
    if (kind === 'planner') {
      const after = url.searchParams.get('after');
      if (after && /^\d+$/.test(after) && Number.isSafeInteger(Number(after))) index = Math.min(index, Number(after));
    }
    let count = 0;
    for (const ws of sockets.clients) if (ws.job_id === id && ++count >= 3) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, ws => {
      ws.job_id = id;
      let next_reminders = 0, next_notices = 0, revision = -1;
      ws.on('error', () => {});
      ws.on('message', () => ws.close(1008, 'read only'));
      ws.send(JSON.stringify(kind === 'chat' ? { type: 'ready', chatId: subject } : kind === 'quiz' ? { type: 'ready', quizId: id } : kind === 'flashcards' ? { type: 'ready', flashcardsId: id } : kind === 'smartnotes' ? { type: 'ready', noteId: id } : kind === 'exams' ? { type: 'ready', runId: id } : kind === 'podcast' ? { type: 'ready', pid: id } : live_debate ? { type: 'ready', debateId: id } : { type: 'ready', sid: 'default', cursor: index }));
      const poll = () => {
        try {
          if (ws.bufferedAmount > 1048576) return ws.close(1009, 'consumer too slow');
          if (live_debate) {
            if (!sessions.valid(token) || !debate_get.get(owner, id)) return ws.close(1008, 'not available');
            for (const event of debate_after.all(owner, id, kind, index)) {
              if (ws.bufferedAmount > 1048576) break;
              ws.send(String(event.data)); index = Number(event.seq);
            }
            return;
          }
          if (kind === 'planner') {
            if (!sessions.valid(token)) return ws.close(1008, 'not available');
            if (Date.now() >= next_reminders) { dispatch_reminders(owner); next_reminders = Date.now() + 1000; }
            if (Date.now() >= next_notices) { dispatch_notices(owner); next_notices = Date.now() + 60000; }
            const events = planner_after.all(owner, index);
            for (const event of events) {
              if (ws.bufferedAmount > 1048576) break;
              ws.send(JSON.stringify({ ...JSON.parse(String(event.data)), seq: Number(event.seq) })); index = Number(event.seq);
            }
            return;
          }
          const current = sessions.valid(token) && jobs.watch(token, kind, id, revision);
          if (!current) return ws.close(1008, 'not available');
          if (!current.events) return;
          while (index < current.events.length && ws.bufferedAmount <= 1048576) ws.send(JSON.stringify(current.events[index++]));
          if (index === current.events.length) {
            revision = current.revision;
            if (!current.active) ws.close(1000, 'complete');
          }
        } catch { ws.close(1011, 'stream unavailable'); }
      };
      const timer = setInterval(poll, kind === 'chat' ? 28 : kind === 'flashcards' ? 100 : 200);
      ws.on('close', () => clearInterval(timer));
      poll();
    });
  } catch { socket.destroy(); }
});
server.listen(port, '127.0.0.1', () => console.log(`Listening on http://127.0.0.1:${port}`));
