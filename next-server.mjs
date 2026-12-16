import { createServer } from 'node:http';
import { EventEmitter } from 'node:events';
import next from 'next';
import { WebSocketServer } from 'ws';
import { allowed_origin } from './dist/modules/http/guard.js';
import { session_store } from './dist/modules/db/sqlite.js';
import { realtime_jobs } from './dist/modules/db/sqlite.js';
import { planner_events } from './dist/modules/db/sqlite.js';
import { debate_store } from './dist/modules/db/sqlite.js';

const port = Number(process.env.APP_PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('invalid port');
const dev = process.argv.includes('--dev');
// Next installs its own upgrade listener; keep it off the public server.
const app = next({ dev, hostname: '127.0.0.1', port, httpServer: new EventEmitter() });
await app.prepare();
const sessions = session_store(), jobs = realtime_jobs(), planner = planner_events(), debates = debate_store();
const server = createServer(app.getRequestHandler());
server.requestTimeout = 30000;
const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
globalThis.__pagelm_realtime = true;
server.on('upgrade', (req, socket, head) => {
  try {
    if (!allowed_origin(req) || sockets.clients.size >= 1000) return socket.destroy();
    const url = new URL(req.url || '', 'http://localhost');
    const kind = url.pathname === '/ws/chat' ? 'chat' : url.pathname === '/ws/quiz' ? 'quiz' : url.pathname === '/ws/smartnotes' ? 'smartnotes' : url.pathname === '/ws/exams' ? 'exams' : url.pathname === '/ws/podcast' ? 'podcast' : url.pathname === '/ws/planner' ? 'planner' : url.pathname === '/ws/debate' ? 'debate' : url.pathname === '/ws/debate/analyze' ? 'analysis' : null;
    if (!kind) return dev && url.pathname.startsWith('/_next/') ? app.getUpgradeHandler()(req, socket, head) : socket.destroy();
    const token = (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith('fubelt.ss='))?.slice(10) || '';
    const id = kind === 'planner' ? token : url.searchParams.get(kind === 'chat' ? 'jobId' : kind === 'quiz' ? 'quizId' : kind === 'exams' ? 'runId' : kind === 'podcast' ? 'pid' : kind === 'debate' || kind === 'analysis' ? 'debateId' : 'noteId') || '';
    const subject = url.searchParams.get('chatId');
    if (!sessions.valid(token) || (kind !== 'planner' && !/^[a-f0-9-]{36}$/.test(id))) return socket.destroy();
    const live_debate = kind === 'debate' || kind === 'analysis';
    const job = kind === 'planner' || live_debate ? null : jobs.get(token, kind, id);
    if (live_debate ? !debates.get(token, id) : kind !== 'planner' && (!job || (kind === 'chat' && job.subject !== subject))) return socket.destroy();
    let index = kind === 'planner' ? planner.latest(token) : live_debate ? debates.latest(token, id, kind) : 0;
    let count = 0;
    for (const ws of sockets.clients) if (ws.job_id === id && ++count >= 3) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, ws => {
      ws.job_id = id;
      ws.on('error', () => {});
      ws.on('message', () => ws.close(1008, 'read only'));
      ws.send(JSON.stringify(kind === 'chat' ? { type: 'ready', chatId: subject } : kind === 'quiz' ? { type: 'ready', quizId: id } : kind === 'smartnotes' ? { type: 'ready', noteId: id } : kind === 'exams' ? { type: 'ready', runId: id } : kind === 'podcast' ? { type: 'ready', pid: id } : live_debate ? { type: 'ready', debateId: id } : { type: 'ready', sid: 'default' }));
      const poll = () => {
        try {
          if (ws.bufferedAmount > 1048576) return ws.close(1009, 'consumer too slow');
          if (live_debate) {
            if (!sessions.valid(token) || !debates.get(token, id)) return ws.close(1008, 'not available');
            for (const event of debates.after(token, id, kind, index)) { ws.send(event.data); index = event.seq; }
            return;
          }
          if (kind === 'planner') {
            if (!sessions.valid(token)) return ws.close(1008, 'not available');
            const events = planner.after(token, index);
            for (const event of events) { ws.send(event.data); index = event.seq; }
            return;
          }
          const current = sessions.valid(token) && jobs.get(token, kind, id);
          if (!current) return ws.close(1008, 'not available');
          while (index < current.events.length) ws.send(JSON.stringify(current.events[index++]));
          if (!current.active) ws.close(1000, 'complete');
        } catch { ws.close(1011, 'stream unavailable'); }
      };
      const timer = setInterval(poll, 200);
      ws.on('close', () => clearInterval(timer));
      poll();
    });
  } catch { socket.destroy(); }
});
server.listen(port, '127.0.0.1', () => console.log(`Listening on http://127.0.0.1:${port}`));
