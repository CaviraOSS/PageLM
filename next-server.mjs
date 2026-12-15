import * as fs from 'node:fs';
import * as http from 'node:http';
import { fileURLToPath } from 'node:url';
import next from 'next';
import { WebSocketServer } from 'ws';
import { session_store } from './dist/modules/next_sessions.js';
import { subscribe_quiz } from './dist/modules/next_quiz.js';
import { subscribe_chat } from './dist/modules/next_chat.js';
import { allowed_origin } from './dist/modules/server/guard.js';

if (fs.existsSync('.env')) process.loadEnvFile('.env');
globalThis.__pagelm_extract_worker = fileURLToPath(new URL('./dist/modules/extract_worker.js', import.meta.url));
const port = Number(process.env.APP_PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('invalid port');
const app = next({ dev: false, dir: fileURLToPath(new URL('.', import.meta.url)), hostname: '127.0.0.1', port });
await app.prepare();
const handle = app.getRequestHandler(), upgrade = app.getUpgradeHandler();
const sessions = session_store();
const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
const server = http.createServer((req, res) => {
  Promise.resolve(handle(req, res)).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); });
});
server.on('upgrade', (req, socket, head) => {
  let url;
  try { url = new URL(req.url || '', 'http://localhost'); } catch { socket.destroy(); return; }
  if (!['/ws/quiz', '/ws/chat'].includes(url.pathname)) {
    try { Promise.resolve(upgrade(req, socket, head)).catch(() => socket.destroy()); }
    catch { socket.destroy(); }
    return;
  }
  const token = /(?:^|;\s*)fubelt\.ss=([a-zA-Z0-9_-]{43,62})(?:;|$)/.exec(req.headers.cookie || '')?.[1] || '';
  if (!allowed_origin(req) || !sessions.valid(token)) { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, ws => {
    ws.on('error', () => {});
    ws.on('message', () => ws.close(1008, 'messages not supported'));
    const subscribed = url.pathname === '/ws/quiz' ? subscribe_quiz(token, url.searchParams.get('quizId') || '', ws) : subscribe_chat(token, url.searchParams.get('chatId') || '', ws);
    if (!subscribed) ws.close(1008, 'not available');
  });
});
server.listen(port, '127.0.0.1', () => { globalThis.__pagelm_realtime = true; console.log(`next server listening on 127.0.0.1:${port}`); });
const shutdown = async () => {
  globalThis.__pagelm_realtime = false;
  for (const ws of wss.clients) ws.terminate();
  wss.close();
  server.close();
  await app.close();
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
