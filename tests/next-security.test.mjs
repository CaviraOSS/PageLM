import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, statSync, chmodSync, readFileSync, existsSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { createServer } from 'node:net';
import { createServer as create_http, request as http_request } from 'node:http';
import { Readable } from 'node:stream';
import { spawn, spawnSync } from 'node:child_process';
import { EventEmitter, getEventListeners, once } from 'node:events';
import assert from 'node:assert/strict';
import { WebSocket, WebSocketServer } from 'ws';
import { google_audio, parse_audio, transcribe } from '../dist/modules/audio/transcriber.js';
import { transcode } from '../dist/modules/audio/ffmpeg.js';
import { transcript_study } from '../dist/modules/audio/study.js';
import { parse_upload } from '../dist/modules/documents/upload.js';
import { extract } from '../dist/modules/documents/extract.js';
import { synthesize, podcast_audio } from '../dist/modules/audio/podcast.js';
import { sdk_audio } from '../dist/providers/speechsdk/index.js';
import { gradium_pcm, spoken_text } from '../dist/providers/gradium/index.js';
import { parse_voxcpm } from '../dist/modules/audio/voxcpm.js';
import { open_db, save_file } from '../dist/modules/db/sqlite.js';
import { realtime_jobs } from '../dist/modules/realtime/jobs.js';
import { session_store } from '../dist/modules/auth/sessions.js';
import { planner_db, planner_notices, planner_stats } from '../dist/modules/planner/index.js';
import { schedule } from '../dist/modules/planner/scheduler.js';
import { DatabaseSync } from 'node:sqlite';
import { PDFParse } from 'pdf-parse';
import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import { answer_format, parse_answer } from '../dist/modules/ai/answer.js';
import { model as generate_model } from '../dist/modules/ai/model.js';
import { model_history } from '../dist/modules/ai/history.js';
import { recall_and_remember, clear_memory, prune_memory } from '../dist/modules/ai/memory.js';
import { embeddings } from '../dist/modules/embeddings/index.js';
import { illustration } from '../dist/modules/images/index.js';
import { parse_notes } from '../dist/modules/study/notes_schema.js';
import { semantic_chunks } from '../dist/modules/documents/retrieve.js';
import { generate as gemini_generate, stream as gemini_stream } from '../dist/providers/gemini/index.js';

const root = process.cwd(), dir = mkdtempSync(join(tmpdir(), 'pagelm-next-'));
process.env.PAGELM_FILES_PER_KIND = '100';
process.env.PAGELM_FILE_BYTES_PER_KIND = '134217728';
process.env.PAGELM_GENERATED_DB_BYTES = '2147483648';
process.env.PAGELM_SOURCE_BYTES_PER_SESSION = '1048576';
process.env.PAGELM_CHAT_DOCUMENT_BYTES = '100000';
for (const name of ['.next', 'node_modules', 'src', 'public']) symlinkSync(join(root, name), join(dir, name));
const token = 'a'.repeat(62), owner = createHash('sha256').update(token).digest('hex');
{
  const proxy = create_http((req, res) => {
    if (req.url === '/model/info') {
      assert.equal(req.headers.authorization, undefined);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ model_name: 'embedding', model_info: { mode: 'embedding' } }, { model_name: 'chat', model_info: { mode: 'chat', max_output_tokens: 700 } }] }));
      return;
    }
    assert.equal(req.url, '/v1/chat/completions');
    assert.equal(req.headers.authorization, 'Bearer no-key');
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const data = JSON.parse(body);
      assert.equal(data.model, 'chat'); assert.equal(data.max_tokens, 700);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: [{ type: 'text', text: 'local proxy works' }] }, finish_reason: 'stop' }] }));
    });
  });
  await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
  try {
    const port = proxy.address().port;
    assert.equal(await generate_model('prompt', 'question', { LLM_PROVIDER: 'litellm', LITELLM_BASE_URL: `http://127.0.0.1:${port}`, OPENAI_API_KEY: 'never-send-this' }), 'local proxy works');
  } finally {
    proxy.closeAllConnections();
    await new Promise(resolve => proxy.close(resolve));
  }
}
{
  const config = { GRADIUM_API_KEY: 'test', GRADIUM_VOICE_A: 'voice-a', GRADIUM_VOICE_B: 'voice-b', GRADIUM_PADDING_BONUS: '-1', GRADIUM_TURN_GAP: '10', GRADIUM_REWRITE_RULES: 'en', GRADIUM_RETRY_DELAY_MS: '0', GRADIUM_TIMEOUT_MS: '5000' };
  const lines = [], progress = [];
  let attempts = 0, closed = 0;
  const connect = (url, key) => {
    assert.equal(url, 'wss://api.gradium.ai/api/speech/tts'); assert.equal(key, 'test');
    const socket = new EventEmitter(), attempt = ++attempts;
    socket.terminate = () => { closed++; };
    socket.send = raw => {
      const data = JSON.parse(raw); lines.push(data);
      if (data.type === 'setup') queueMicrotask(() => socket.emit('message', JSON.stringify(attempt === 1 ? { type: 'error', message: 'no worker' } : { type: 'ready' })));
      if (data.type === 'end_of_stream') queueMicrotask(() => {
        for (const item of [{ type: 'text', stream_id: 0, text: 'Hello source ready now' }, { type: 'text', stream_id: 1, text: 'Second' }, { type: 'audio', audio: 'AQI=' }, { type: 'end_of_stream' }]) socket.emit('message', JSON.stringify(item));
      });
    };
    queueMicrotask(() => socket.emit('open'));
    return socket;
  };
  const segments = [{ spk: 'A', md: '**Hello** [source](https://example.invalid); ready: now 10:30' }, { spk: 'B', md: 'Second' }];
  assert.deepEqual(await gradium_pcm(segments, index => progress.push(index), config, connect), Buffer.from([1, 2]));
  assert.equal(attempts, 2); assert.equal(closed, 2); assert.deepEqual(progress, [0, 1]);
  assert.deepEqual(lines[1].json_config, { padding_bonus: -1, turn_gap: 10, rewrite_rules: 'en' });
  assert.equal(lines.find(item => item.type === 'text').text, '**Hello** source, ready, now 10:30');
  assert.equal(spoken_text('Say <break time="1.5s"/> then *go*'), 'Say <break time="1.5s"/> then go');
  await assert.rejects(gradium_pcm(segments, undefined, { ...config, GRADIUM_RETRIES: '21' }, connect), /invalid gradium timing/);
  await assert.rejects(gradium_pcm(segments, undefined, { ...config, GRADIUM_HOST: 'example.com/path' }, connect), /invalid gradium host/);
  const invalid = () => {
    const socket = new EventEmitter(); socket.terminate = () => {};
    socket.send = raw => { if (JSON.parse(raw).type === 'setup') queueMicrotask(() => { socket.emit('message', '{"type":"ready"}'); socket.emit('message', '{"type":"audio","audio":"?!"}'); }); };
    queueMicrotask(() => socket.emit('open'));
    return socket;
  };
  await assert.rejects(gradium_pcm(segments, undefined, config, invalid), /speech failed/);
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(server, 'listening');
  server.on('connection', socket => socket.on('message', raw => {
    const data = JSON.parse(String(raw));
    if (data.type === 'setup') socket.send(JSON.stringify({ type: 'ready' }));
    if (data.type === 'end_of_stream') {
      socket.send(JSON.stringify({ type: 'audio', audio: 'AwQ=' }));
      socket.send(JSON.stringify({ type: 'end_of_stream' }));
    }
  }));
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const actual = () => new WebSocket(`ws://127.0.0.1:${address.port}`);
    assert.deepEqual(await gradium_pcm(segments, undefined, config, actual), Buffer.from([3, 4]));
  } finally {
    for (const client of server.clients) client.terminate();
    await new Promise(resolve => server.close(resolve));
  }
}
{
  const original_fetch = globalThis.fetch, previous = { provider: process.env.EMB_PROVIDER, key: process.env.OPENAI_EMBED_API_KEY, limit: process.env.PAGELM_EMBEDDING_BYTES_PER_SESSION };
  const cache = new DatabaseSync(':memory:');
  cache.exec("create table chats (id text primary key, owner text); create table documents (id text primary key, chat text); create table embeddings (document text, fingerprint text, chunk integer, vector blob, primary key(document, fingerprint, chunk)); insert into chats values ('chat', 'owner'); insert into documents values ('doc', 'chat')");
  let requests = 0;
  try {
    process.env.EMB_PROVIDER = 'openai'; process.env.OPENAI_EMBED_API_KEY = 'embedding-test';
    globalThis.fetch = async (url, options) => {
      requests++;
      assert.equal(String(url), 'https://api.openai.com/v1/embeddings');
      assert.equal(options.headers.authorization, 'Bearer embedding-test');
      const input = JSON.parse(options.body).input;
      return Response.json({ data: input.map((text, index) => ({ index, embedding: text.includes('stars') ? [1, 0] : [0, 1] })).reverse() });
    };
    const documents = [{ id: 'doc', content: `${'stars '.repeat(334)}ocean` }];
    const result = await semantic_chunks(cache, 'owner', documents, 'stars');
    assert.equal(result.length, 1);
    assert.match(result[0].text, /stars/);
    assert.equal(requests, 2);
    await semantic_chunks(cache, 'owner', documents, 'stars');
    assert.equal(requests, 3, 'cached document chunks should not be embedded again');
    cache.exec('delete from embeddings'); process.env.PAGELM_EMBEDDING_BYTES_PER_SESSION = '8';
    await assert.rejects(semantic_chunks(cache, 'owner', documents, 'stars'), /embedding storage full/);
    assert.equal(cache.prepare('select count(*) as n from embeddings').get().n, 0, 'quota failure rolls back the batch');
    delete process.env.PAGELM_EMBEDDING_BYTES_PER_SESSION;
    await assert.rejects(async () => embeddings({ EMB_PROVIDER: 'litellm', LITELLM_BASE_URL: 'http://example.com', LITELLM_EMBED_MODEL: 'model', LITELLM_API_KEY: 'secret' }), /invalid embedding url/);
    globalThis.fetch = async () => Response.json({ data: [{ index: 0, embedding: [1] }, { index: 0, embedding: [1] }] });
    await assert.rejects(embeddings({ EMB_PROVIDER: 'openai', OPENAI_API_KEY: 'test' }).embed(['a', 'b']), /invalid embedding response/);
    for (const provider of ['ollama', 'gemini']) {
      globalThis.fetch = async (url, options) => {
        const body = JSON.parse(options.body);
        if (provider === 'ollama') {
          assert.equal(String(url), 'http://localhost:11434/api/embed');
          assert.deepEqual(body.input, ['question']);
          return Response.json({ embeddings: [[1, 0]] });
        }
        assert.match(String(url), /:batchEmbedContents$/);
        assert.equal(body.requests[0].taskType, 'RETRIEVAL_QUERY');
        return Response.json({ embeddings: [{ values: [1, 0] }] });
      };
      assert.equal((await embeddings({ EMB_PROVIDER: provider, GEMINI_API_KEY: 'test' }).embed(['question'], true))[0].length, 2);
    }
    let leaflow_batches = 0;
    globalThis.fetch = async (address, options) => {
      assert.equal(String(address), 'https://llm.leaflow.cloud/v1/embeddings');
      assert.equal(options.headers.authorization, 'Bearer leaflow-test');
      const body = JSON.parse(options.body);
      assert.equal(body.model, 'text-embedding-v4');
      assert.ok(body.input.length <= 10);
      leaflow_batches++;
      return Response.json({ data: body.input.map((text, index) => ({ index, embedding: [text.length, 2] })) });
    };
    const leaflow_vectors = await embeddings({ EMB_PROVIDER: 'leaflow', LEAFLOW_API_KEY: 'leaflow-test' }).embed(Array.from({ length: 12 }, (_, i) => `text ${i}`));
    assert.equal(leaflow_vectors.length, 12);
    assert.equal(leaflow_batches, 2);
    assert.ok(Math.abs(leaflow_vectors[0].reduce((sum, value) => sum + value * value, 0) - 1) < 1e-5);
    assert.throws(() => embeddings({ EMB_PROVIDER: 'leaflow' }), /embedding credentials missing/);
    assert.throws(() => embeddings({ EMB_PROVIDER: 'leaflow', LEAFLOW_API_KEY: 'test', LEAFLOW_BASE_URL: 'http://example.com/v1' }), /invalid embedding url/);
    assert.equal(embeddings({ EMB_PROVIDER: 'leaflow', LEAFLOW_API_KEY: 'test', LEAFLOW_BASE_URL: 'http://127.0.0.1:4000/v1' }).fingerprint.length, 64);
  } finally {
    cache.close(); globalThis.fetch = original_fetch;
    if (previous.provider === undefined) delete process.env.EMB_PROVIDER; else process.env.EMB_PROVIDER = previous.provider;
    if (previous.key === undefined) delete process.env.OPENAI_EMBED_API_KEY; else process.env.OPENAI_EMBED_API_KEY = previous.key;
    if (previous.limit === undefined) delete process.env.PAGELM_EMBEDDING_BYTES_PER_SESSION; else process.env.PAGELM_EMBEDDING_BYTES_PER_SESSION = previous.limit;
  }
}
const memory_dir = mkdtempSync(join(tmpdir(), 'pagelm-memory-'));
process.chdir(memory_dir);
try {
  const other = createHash('sha256').update('other session').digest('hex');
  session_store().close();
  const sessions = open_db('sessions.sqlite');
  sessions.prepare('insert into sessions values (?, ?)').run(owner, Date.now() + 60000);
  sessions.prepare('insert into sessions values (?, ?)').run(other, Date.now() + 60000);
  assert.equal(await recall_and_remember(owner, 'I study celestial mechanics.'), '');
  assert.match(await recall_and_remember(owner, 'celestial mechanics'), /celestial mechanics/i);
  assert.doesNotMatch(await recall_and_remember(other, 'celestial mechanics'), /I study celestial mechanics/i);
  const unknown = createHash('sha256').update('unknown session').digest('hex');
  const orphan = join(memory_dir, 'storage', `memory-${unknown}.sqlite`);
  writeFileSync(orphan, 'recoverable');
  sessions.prepare('delete from memory_owners where owner = ?').run(owner);
  const other_expiry = sessions.prepare('select expires from sessions where id = ?').get(other).expires;
  sessions.prepare('delete from sessions where id = ?').run(other);
  await prune_memory();
  assert.equal(readFileSync(orphan, 'utf8'), 'recoverable', 'unknown memories must survive session database resets');
  assert.equal(existsSync(join(memory_dir, 'storage', `memory-${other}.sqlite`)), true, 'missing sessions are not automatically expired');
  assert.ok(sessions.prepare('select 1 from memory_owners where owner = ?').get(owner), 'existing live memories gain expiry records');
  sessions.prepare('insert into sessions values (?, ?)').run(other, other_expiry);
  const prior_limit = process.env.PAGELM_MEMORY_BYTES_PER_SESSION;
  try {
    process.env.PAGELM_MEMORY_BYTES_PER_SESSION = '1';
    await assert.rejects(recall_and_remember(owner, 'should not be stored'), /memory storage full/);
  } finally {
    if (prior_limit === undefined) delete process.env.PAGELM_MEMORY_BYTES_PER_SESSION;
    else process.env.PAGELM_MEMORY_BYTES_PER_SESSION = prior_limit;
  }
  assert.doesNotMatch(await recall_and_remember(owner, 'should not be stored'), /should not be stored/i);
  sessions.prepare('update sessions set expires = ? where id = ?').run(Date.now() - 1, other);
  sessions.prepare('update memory_owners set expires = ? where owner = ?').run(Date.now() - 1, other);
  const prune_sessions = session_store();
  prune_sessions.create(); prune_sessions.close();
  assert.equal(sessions.prepare('select 1 from sessions where id = ?').get(other), undefined);
  await prune_memory();
  assert.equal(existsSync(join(memory_dir, 'storage', `memory-${other}.sqlite`)), false);
  assert.equal(readFileSync(orphan, 'utf8'), 'recoverable');
  assert.equal(existsSync(join(memory_dir, 'storage', `memory-${owner}.sqlite`)), true);
  await assert.rejects(recall_and_remember(other, 'expired'), /session expired/);
  const running = realtime_jobs(), job = running.create(token, 'chat', randomUUID());
  assert.ok(job);
  assert.equal(await clear_memory(owner), false);
  assert.equal(existsSync(join(memory_dir, 'storage', `memory-${owner}.sqlite`)), true);
  running.finish(job); running.close();
  assert.equal(await clear_memory(owner), true);
  assert.equal(await recall_and_remember(owner, 'celestial mechanics'), '');
  await clear_memory(owner); await clear_memory(other);
  sessions.prepare('delete from sessions where id in (?, ?)').run(owner, other);
  sessions.close();
} finally { process.chdir(root); rmSync(memory_dir, { recursive: true, force: true }); }
const plan_now = new Date(2030, 0, 15, 8);
const plan_occupied = [
  { id: 'overnight', taskId: 'other', start: new Date(2030, 0, 14, 23).toISOString(), end: new Date(2030, 0, 15, 8, 15).toISOString(), kind: 'focus' },
  { id: 'meeting', taskId: 'other', start: new Date(2030, 0, 15, 8, 30).toISOString(), end: new Date(2030, 0, 15, 8, 45).toISOString(), kind: 'focus' }
];
const [planned_task] = schedule([{ id: 'task', dueAt: new Date(2030, 0, 18, 18).toISOString(), estMins: 50, priority: 3, status: 'todo' }], { pomodoroMins: 25, breakMins: 5, maxDailyMins: 60 }, plan_occupied, plan_now);
assert.equal(planned_task.plan.slots[0].start, new Date(2030, 0, 15, 8, 50).toISOString());
assert.deepEqual(planned_task.plan.slots.map(slot => (Date.parse(slot.end) - Date.parse(slot.start)) / 60000), [25, 20, 5]);
const blocked_slot = { id: 'skipped', taskId: 'task', start: new Date(2030, 0, 15, 8).toISOString(), end: new Date(2030, 0, 15, 8, 25).toISOString(), kind: 'focus' };
const [after_skip] = schedule([{ id: 'task', dueAt: new Date(2030, 0, 15, 18).toISOString(), estMins: 25, priority: 3, status: 'todo' }], { pomodoroMins: 25, breakMins: 5, maxDailyMins: 25 }, [], plan_now, [blocked_slot]);
assert.equal(after_skip.plan.slots[0].start, new Date(2030, 0, 15, 8, 30).toISOString());
assert.equal(after_skip.plan.unscheduledMins, 0);
{
  const db = new DatabaseSync(':memory:');
  db.exec('create table tasks (owner text, due text, data text)');
  const task = { status: 'done', dueAt: new Date(2030, 0, 16).toISOString(), updatedAt: new Date(2030, 0, 15).toISOString(), plan: { policy: { pomodoroMins: 25 }, slots: [
    { start: new Date(2030, 0, 15, 8).toISOString(), end: new Date(2030, 0, 15, 8, 25).toISOString(), done: true },
    { start: new Date(2030, 0, 15, 8, 30).toISOString(), end: new Date(2030, 0, 15, 8, 40).toISOString(), done: true }
  ] } };
  db.prepare('insert into tasks values (?, ?, ?)').run('owner', task.dueAt, JSON.stringify(task));
  db.prepare('insert into tasks values (?, ?, ?)').run('other', task.dueAt, JSON.stringify(task));
  const stats = planner_stats(db, 'owner');
  assert.equal(stats.totalPlannedMinutes, 35);
  assert.equal(stats.completedMinutes, 35);
  db.close();
}
const wave = seconds => {
  const bytes = Buffer.alloc(44 + seconds * 32000);
  bytes.write('RIFF', 0); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(16000, 24); bytes.writeUInt32LE(32000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(bytes.length - 44, 40);
  return bytes;
};
assert.equal((await google_audio(wave(1))).length, 32000);
await assert.rejects(google_audio(Buffer.from('not audio')), /invalid google audio/);
await assert.rejects(google_audio(wave(61)), /exceeds 60 seconds/);
const cancelled_audio = new AbortController(); cancelled_audio.abort();
await assert.rejects(google_audio(wave(1), cancelled_audio.signal), { name: 'AbortError' });
if (process.platform !== 'win32') {
  const fake_dir = mkdtempSync(join(tmpdir(), 'pagelm-ffmpeg-')), marker = join(fake_dir, 'started');
  const old_path = process.env.PATH, old_marker = process.env.PAGELM_FFMPEG_TEST_MARKER;
  let timer, pid;
  try {
    const quote = value => `'${value.replaceAll("'", "'\\''")}'`;
    const program = "process.on('SIGTERM', () => {}); require('node:fs').writeFileSync(process.env.PAGELM_FFMPEG_TEST_MARKER, String(process.pid)); process.stdin.resume(); setTimeout(() => process.exit(2), 5000);";
    writeFileSync(join(fake_dir, 'ffmpeg'), `#!/bin/sh\nexec ${quote(process.execPath)} -e ${quote(program)}\n`, { mode: 0o755 });
    process.env.PATH = fake_dir + delimiter + (old_path || ''); process.env.PAGELM_FFMPEG_TEST_MARKER = marker;
    const abort = new AbortController(), pending = transcode(Buffer.from('audio'), [], 1024, abort.signal);
    for (let i = 0; i < 200 && !existsSync(marker); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(existsSync(marker), 'fake decoder should start');
    pid = Number(readFileSync(marker, 'utf8'));
    abort.abort();
    await Promise.race([assert.rejects(pending, { name: 'AbortError' }), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('decoder did not stop')), 2000); })]);
    pid = undefined;
  } finally {
    clearTimeout(timer);
    if (pid) { try { process.kill(pid, 'SIGKILL'); } catch {} }
    if (old_path === undefined) delete process.env.PATH; else process.env.PATH = old_path;
    if (old_marker === undefined) delete process.env.PAGELM_FFMPEG_TEST_MARKER; else process.env.PAGELM_FFMPEG_TEST_MARKER = old_marker;
    rmSync(fake_dir, { recursive: true, force: true });
  }
}
if (process.platform === 'linux') {
  const limit_dir = mkdtempSync(join(tmpdir(), 'pagelm-ffmpeg-limit-')), limits = join(limit_dir, 'limits'), old_path = process.env.PATH;
  try {
    const quote = value => `'${value.replaceAll("'", "'\\''")}'`;
    writeFileSync(join(limit_dir, 'ffmpeg'), `#!/bin/sh\nulimit -v > ${quote(limits)}\nprintf ok\n`, { mode: 0o755 });
    process.env.PATH = limit_dir + delimiter + (old_path || '');
    assert.equal((await transcode(Buffer.from('audio'), [], 1024)).toString(), 'ok');
    assert.equal(readFileSync(limits, 'utf8').trim(), '4194304');
  } finally {
    if (old_path === undefined) delete process.env.PATH; else process.env.PATH = old_path;
    rmSync(limit_dir, { recursive: true, force: true });
  }
}
const old_metadata_detection = process.env.METADATA_SERVER_DETECTION;
process.env.METADATA_SERVER_DETECTION = 'none';
const { SpeechClient } = await import('@google-cloud/speech');
const recognize = SpeechClient.prototype.recognize, close_speech = SpeechClient.prototype.close;
try {
  let closed = false;
  SpeechClient.prototype.recognize = async () => [{ results: [] }];
  SpeechClient.prototype.close = async () => { closed = true; };
  const silent = await transcribe({ filename: 'silent.wav', mime: 'audio/wav', data: wave(1) }, 'google');
  assert.equal(silent.text, '');
  assert.equal(closed, true);
  await new Promise(resolve => setImmediate(resolve));
} finally {
  SpeechClient.prototype.recognize = recognize; SpeechClient.prototype.close = close_speech;
  if (old_metadata_detection === undefined) delete process.env.METADATA_SERVER_DETECTION; else process.env.METADATA_SERVER_DETECTION = old_metadata_detection;
}
for (const [parse, field, chunks] of [[parse_upload, 'q', 80], [parse_audio, 'provider', 180]]) {
  const stream = Readable.from((function* () {
    yield Buffer.from(`--boundary\r\nContent-Disposition: form-data; name="${field}"\r\n\r\n`);
    for (let i = 0; i < chunks; i++) yield Buffer.alloc(65536, 'x');
    yield Buffer.from('\r\n--boundary--\r\n');
  })());
  await assert.rejects(parse({ 'content-type': 'multipart/form-data; boundary=boundary' }, stream), /upload too large/);
  assert.equal(stream.destroyed, true);
}
const parse_form = async (parse, form) => {
  const request = new Request('http://localhost', { method: 'POST', body: form });
  return await parse(Object.fromEntries(request.headers), Readable.fromWeb(request.body));
};
const max_documents = new FormData();
max_documents.set('q', '漢'.repeat(10000)); max_documents.set('chatId', randomUUID()); max_documents.set('mode', 'Chat'); max_documents.set('length', 'Short');
for (let i = 0; i < 4; i++) max_documents.append('files', new Blob([Buffer.alloc(1048576)], { type: 'text/plain' }), `${i}.txt`);
const parsed_documents = await parse_form(parse_upload, max_documents);
assert.equal(parsed_documents.q.length, 10000);
assert.deepEqual(parsed_documents.files.map(file => file.data.length), [1048576, 1048576, 1048576, 1048576]);
const oversized_document = new FormData(); oversized_document.set('q', 'question'); oversized_document.set('file', new Blob([Buffer.alloc(1048577)], { type: 'text/plain' }), 'large.txt');
await assert.rejects(parse_form(parse_upload, oversized_document), /invalid multipart/);
const max_audio = new FormData(); max_audio.set('provider', 'google'); max_audio.set('file', new Blob([Buffer.alloc(10 * 1048576)], { type: 'audio/wav' }), 'audio.wav');
assert.equal((await parse_form(parse_audio, max_audio)).file.data.length, 10 * 1048576);
const oversized_audio = new FormData(); oversized_audio.set('file', new Blob([Buffer.alloc(10 * 1048576 + 1)], { type: 'audio/wav' }), 'large.wav');
await assert.rejects(parse_form(parse_audio, oversized_audio), /invalid upload/);
const docx_type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const docx = new JSZip();
docx.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
docx.file('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
docx.file('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Study material</w:t></w:r></w:p></w:body></w:document>');
assert.match(await extract({ mime: docx_type, data: await docx.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }) }), /Study material/);
docx.file('word/expanded.bin', Buffer.alloc(9 * 1048576));
const compressed = await docx.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
assert.ok(compressed.length < 1048576);
await assert.rejects(extract({ mime: docx_type, data: compressed }), /extraction failed/);
const prune_dir = mkdtempSync(join(tmpdir(), 'pagelm-prune-'));
try {
  mkdirSync(join(prune_dir, 'storage'));
  const sessions = new DatabaseSync(join(prune_dir, 'storage', 'sessions.sqlite'));
  sessions.exec('create table sessions (id text primary key, expires integer not null); create table migrations (name text primary key); insert into migrations values (\'legacy_sessions\')');
  sessions.prepare('insert into sessions values (?, ?)').run('active', Date.now() + 60000);
  sessions.prepare('insert into sessions values (?, ?)').run('expired', Date.now() - 1);
  sessions.close();
  const notes = new DatabaseSync(join(prune_dir, 'storage', 'smartnotes.sqlite'));
  const podcasts = new DatabaseSync(join(prune_dir, 'storage', 'podcasts.sqlite'));
  try {
    notes.exec('create table notes (id text primary key, owner text not null, pdf blob not null, created integer not null)');
    podcasts.exec('create table podcasts (id text primary key, owner text not null, audio blob not null, created integer not null)');
    for (const owner of ['active', 'expired', 'missing']) {
      notes.prepare('insert into notes values (?, ?, ?, ?)').run(`note-${owner}`, owner, Buffer.from('pdf'), 0);
      podcasts.prepare('insert into podcasts values (?, ?, ?, ?)').run(`podcast-${owner}`, owner, Buffer.from('audio'), 0);
    }
    const run = (...args) => spawnSync(process.execPath, [join(root, 'src', 'scripts', 'prune-generated.mjs'), ...args], { cwd: prune_dir, encoding: 'utf8' });
    const dry = run();
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /dry run; no files deleted/);
    assert.match(dry.stdout, /notes: expired 1 files, 3 bytes; missing 1 files, 3 bytes/);
    assert.equal(Number(notes.prepare('select count(*) as n from notes').get().n), 3);
    assert.equal(notes.prepare('pragma journal_mode = wal').get().journal_mode, 'wal');
    assert.equal(run().status, 0);
    const unsafe_prune = run('--apply');
    assert.equal(unsafe_prune.status, 1);
    assert.match(unsafe_prune.stderr, /rollback journals/);
    assert.equal(Number(notes.prepare('select count(*) as n from notes').get().n), 3);
    assert.equal(notes.prepare('pragma journal_mode = delete').get().journal_mode, 'delete');
    podcasts.exec("create trigger reject_prune before delete on podcasts begin select raise(abort, 'test failure'); end");
    assert.equal(run('--apply', '--include-missing').status, 1);
    assert.equal(Number(notes.prepare('select count(*) as n from notes').get().n), 3);
    assert.equal(Number(podcasts.prepare('select count(*) as n from podcasts').get().n), 3);
    podcasts.exec('drop trigger reject_prune');
    const applied = run('--apply');
    assert.equal(applied.status, 0, applied.stderr);
    assert.deepEqual(notes.prepare('select id from notes order by id').all().map(row => row.id), ['note-active', 'note-missing']);
    assert.deepEqual(podcasts.prepare('select id from podcasts order by id').all().map(row => row.id), ['podcast-active', 'podcast-missing']);
    const missing_applied = run('--apply', '--include-missing');
    assert.equal(missing_applied.status, 0, missing_applied.stderr);
    assert.deepEqual(notes.prepare('select id from notes').all().map(row => row.id), ['note-active']);
    assert.deepEqual(podcasts.prepare('select id from podcasts').all().map(row => row.id), ['podcast-active']);
    assert.equal(run('--unknown').status, 2);
    assert.equal(run('--include-missing').status, 2);
    notes.prepare('insert into notes values (?, ?, ?, ?)').run('note-unmigrated', 'missing', Buffer.from('pdf'), 0);
    const reset_sessions = new DatabaseSync(join(prune_dir, 'storage', 'sessions.sqlite'));
    reset_sessions.exec('delete from migrations'); reset_sessions.close();
    assert.equal(run('--apply').status, 1);
    assert.equal(Number(notes.prepare('select count(*) as n from notes').get().n), 2);
  } finally { notes.close(); podcasts.close(); }
} finally { rmSync(prune_dir, { recursive: true, force: true }); }
const journal_script = `
  import assert from 'node:assert/strict';
  import { join } from 'node:path';
  import { pathToFileURL } from 'node:url';
  const load = name => import(pathToFileURL(join(process.argv[1], 'dist/modules', name)).href);
  const { open_db, owner_key } = await load('db/sqlite.js');
  const { realtime_jobs } = await load('realtime/jobs.js');
  const { delete_chat } = await load('next/chat.js');
  const token = 'test-token', id = '12345678-1234-4123-8123-123456789abc';
  const chats = open_db('chats.sqlite');
  chats.exec('create table chats (id text primary key, owner text not null, title text not null, at integer not null); create table messages (seq integer primary key, chat text not null, role text not null, content text not null, at integer not null); create table documents (chat text not null, filename text not null, content text not null)');
  chats.prepare('insert into chats values (?, ?, ?, ?)').run(id, owner_key(token), 'chat', 1);
  chats.prepare('insert into messages (chat, role, content, at) values (?, ?, ?, ?)').run(id, 'user', 'text', 1);
  chats.close();
  const jobs = realtime_jobs(), job = jobs.create(token, 'chat', id); jobs.finish(job); jobs.close();
  const selected = open_db(process.argv[2]);
  assert.equal(selected.prepare('pragma journal_mode = wal').get().journal_mode, 'wal');
  selected.close();
  assert.equal(delete_chat(token, id), 'unsafe storage mode');
  const verify_chat = open_db('chats.sqlite'), verify_job = open_db('jobs.sqlite');
  assert.ok(verify_chat.prepare('select 1 from chats where id = ?').get(id));
  assert.ok(verify_chat.prepare('select 1 from messages where chat = ?').get(id));
  assert.ok(verify_job.prepare('select 1 from jobs where id = ?').get(job));
  verify_chat.close(); verify_job.close();
`;
for (const name of ['chats.sqlite', 'jobs.sqlite']) {
  const journal_dir = mkdtempSync(join(tmpdir(), 'pagelm-journal-'));
  try {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', journal_script, root, name], { cwd: journal_dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  } finally { rmSync(journal_dir, { recursive: true, force: true }); }
}
const migration_dir = mkdtempSync(join(tmpdir(), 'pagelm-sessions-'));
try {
  process.chdir(migration_dir);
  writeFileSync('sessions.json', '{');
  assert.throws(() => session_store());
  writeFileSync('sessions.json', JSON.stringify([{ session: { identifier: token, created: Date.now() } }]));
  const first = session_store();
  assert.equal(first.valid(token), true);
  first.close();
  const sessions_db = new DatabaseSync(join(migration_dir, 'storage', 'sessions.sqlite'));
  sessions_db.prepare('delete from sessions where id = ?').run(owner);
  sessions_db.close();
  const second = session_store();
  assert.equal(second.valid(token), false);
  second.close();
  const old_umask = process.umask(0);
  try { open_db('private.sqlite').close(); } finally { process.umask(old_umask); }
  assert.equal(statSync(join('storage', 'private.sqlite')).mode & 0o777, 0o600);
  chmodSync(join('storage', 'private.sqlite'), 0o666);
  open_db('private.sqlite').close();
  assert.equal(statSync(join('storage', 'private.sqlite')).mode & 0o777, 0o600);
  writeFileSync('target', 'untouched');
  symlinkSync(join(migration_dir, 'target'), join('storage', 'linked.sqlite'));
  assert.throws(() => open_db('linked.sqlite'));
  assert.equal(readFileSync('target', 'utf8'), 'untouched');
  const saved_a = open_db('saved-test.sqlite'), saved_b = open_db('saved-test.sqlite');
  try {
    saved_a.exec('create table notes (id text primary key, owner text not null, pdf blob not null, created integer not null)');
    const insert = saved_a.prepare('insert into notes values (?, ?, ?, ?)');
    for (let i = 0; i < 99; i++) insert.run(`saved-${i}`, 'a', Buffer.from('x'), 0);
    assert.equal(save_file(saved_a, 'notes', 'a', 'last', Buffer.from('x')), true);
    assert.equal(save_file(saved_b, 'notes', 'a', 'extra', Buffer.from('x')), false);
    assert.equal(save_file(saved_b, 'notes', 'b', 'other', Buffer.from('x')), true);
    assert.equal(save_file(saved_b, 'notes', 'b', 'oversized', Buffer.allocUnsafe(128 * 1048576 + 1)), false);
    saved_a.prepare('delete from notes where id = ?').run('last');
    assert.equal(save_file(saved_b, 'notes', 'a', 'replacement', Buffer.from('x')), true);
    process.env.PAGELM_FILES_PER_KIND = '2'; process.env.PAGELM_FILE_BYTES_PER_KIND = '4';
    assert.equal(save_file(saved_a, 'notes', 'c', 'small', Buffer.from('abc')), true);
    assert.equal(save_file(saved_b, 'notes', 'c', 'too-many-bytes', Buffer.from('de')), false);
    assert.equal(save_file(saved_b, 'notes', 'c', 'exact', Buffer.from('d')), true);
    assert.equal(save_file(saved_b, 'notes', 'c', 'too-many-files', Buffer.from('')), false);
    process.env.PAGELM_FILES_PER_KIND = 'invalid';
    assert.throws(() => save_file(saved_a, 'notes', 'd', 'invalid', Buffer.from('x')), /invalid PAGELM_FILES_PER_KIND/);
    process.env.PAGELM_FILES_PER_KIND = '100'; process.env.PAGELM_FILE_BYTES_PER_KIND = '134217728';
    assert.equal(save_file(saved_a, 'notes', 'd', 'after-error', Buffer.from('x')), true);
  } finally { saved_a.close(); saved_b.close(); }
  process.env.PAGELM_GENERATED_DB_BYTES = '65536';
  const disk_a = open_db('smartnotes.sqlite'), disk_b = open_db('smartnotes.sqlite');
  try {
    disk_a.exec('create table notes (id text primary key, owner text not null, pdf blob not null, created integer not null)');
    assert.equal(Number(disk_a.prepare('pragma max_page_count').get().max_page_count), 16);
    assert.equal(Number(disk_b.prepare('pragma max_page_count').get().max_page_count), 16);
    let full = false;
    for (let i = 0; i < 100 && !full; i++) {
      try { save_file(disk_a, 'notes', 'owner', `file-${i}`, Buffer.alloc(8192)); }
      catch (err) { assert.match(err.message, /storage full/); full = true; }
    }
    assert.equal(full, true);
    assert.equal(disk_a.isTransaction, false);
    assert.ok(Number(disk_b.prepare('select count(*) as n from notes').get().n) > 0);
    disk_b.prepare('delete from notes where id = ?').run('file-0');
    assert.equal(save_file(disk_a, 'notes', 'owner', 'recovered', Buffer.alloc(8192)), true);
  } finally { disk_a.close(); disk_b.close(); process.env.PAGELM_GENERATED_DB_BYTES = '2147483648'; }
  const worker_path = join(migration_dir, 'hanging-worker.mjs');
  writeFileSync(worker_path, 'setInterval(() => {}, 1000)');
  const previous_worker = globalThis.__pagelm_extract_worker, abort = new AbortController();
  try {
    globalThis.__pagelm_extract_worker = worker_path;
    const pending = extract({ mime: 'application/pdf', data: Buffer.from('%PDF-test') }, abort.signal);
    abort.abort();
    await assert.rejects(pending, /extraction aborted/);
    assert.equal(getEventListeners(abort.signal, 'abort').length, 0);
    writeFileSync(worker_path, "try { Buffer.allocUnsafe(3 * 1024 ** 3); process.stdout.write('unbounded'); } catch { process.stdout.write('bounded'); }");
    assert.equal(await extract({ mime: 'application/pdf', data: Buffer.from('%PDF-test') }), 'bounded');
    const old_concurrency = process.env.PAGELM_EXTRACT_CONCURRENCY;
    try {
      process.env.PAGELM_EXTRACT_CONCURRENCY = '1';
      const order_log = join(migration_dir, 'extract-order.log');
      writeFileSync(worker_path, `import { appendFileSync } from 'node:fs'; appendFileSync(${JSON.stringify(order_log)}, 'start\\n'); setTimeout(() => { appendFileSync(${JSON.stringify(order_log)}, 'end\\n'); process.stdout.write('ok'); }, 100);`);
      const pdf = { mime: 'application/pdf', data: Buffer.from('%PDF-test') };
      const queued_abort = new AbortController();
      const first = extract(pdf), second = extract(pdf), cancelled = extract(pdf, queued_abort.signal);
      queued_abort.abort();
      await assert.rejects(cancelled, /extraction aborted/);
      assert.equal(getEventListeners(queued_abort.signal, 'abort').length, 0);
      assert.deepEqual(await Promise.all([first, second]), ['ok', 'ok']);
      assert.equal(readFileSync(order_log, 'utf8'), 'start\nend\nstart\nend\n');
      process.env.PAGELM_EXTRACT_CONCURRENCY = '0';
      await assert.rejects(extract(pdf), /invalid PAGELM_EXTRACT_CONCURRENCY/);
      process.env.PAGELM_EXTRACT_CONCURRENCY = '1';
      assert.equal(await extract(pdf), 'ok');
    } finally {
      if (old_concurrency === undefined) delete process.env.PAGELM_EXTRACT_CONCURRENCY;
      else process.env.PAGELM_EXTRACT_CONCURRENCY = old_concurrency;
    }
  } finally { globalThis.__pagelm_extract_worker = previous_worker; }
  const planner_a = planner_db(), planner_b = planner_db();
  try {
    const morning = new Date(2030, 0, 15, 8, 1), task_due = new Date(2030, 0, 15, 15).toISOString();
    const slot = { start: new Date(2030, 0, 15, 9).toISOString() };
    const task = { title: 'Own task', status: 'todo', estMins: 60, plan: { slots: [slot] } };
    const add = planner_a.prepare('insert into tasks (id, owner, due, data) values (?, ?, ?, ?)');
    add.run('own', 'owner-a', task_due, JSON.stringify(task));
    add.run('tomorrow', 'owner-a', new Date(2030, 0, 16, 15).toISOString(), JSON.stringify({ ...task, title: 'Tomorrow task', plan: { slots: [] } }));
    add.run('other', 'owner-b', task_due, JSON.stringify({ ...task, title: 'Other task' }));
    const dispatch_a = planner_notices(planner_a), dispatch_b = planner_notices(planner_b);
    dispatch_a('owner-a', morning.getTime()); dispatch_b('owner-a', morning.getTime());
    dispatch_b('owner-b', morning.getTime());
    const events = planner_a.prepare('select data from planner_events where owner = ? order by seq');
    const digest = events.all('owner-a').map(row => JSON.parse(String(row.data)));
    assert.equal(digest.length, 1);
    assert.deepEqual(digest[0].due.map(item => item.title), ['Own task']);
    assert.equal(digest[0].sessions, 1);
    dispatch_a('owner-a', new Date(2030, 0, 15, 9, 1).getTime());
    dispatch_b('owner-a', new Date(2030, 0, 15, 10, 1).getTime());
    assert.equal(planner_a.prepare("select count(*) as n from planner_events where owner = ? and json_extract(data, '$.type') = 'break.reminder'").get('owner-a').n, 1);
    dispatch_b('owner-a', new Date(2030, 0, 15, 11, 2).getTime());
    assert.equal(planner_a.prepare("select at from planner_notices where owner = ? and kind = 'break.reminder'").get('owner-a').at, new Date(2030, 0, 15, 11, 2).getTime());
    dispatch_a('owner-a', new Date(2030, 0, 15, 20, 1).getTime());
    dispatch_b('owner-a', new Date(2030, 0, 15, 20, 2).getTime());
    const review = events.all('owner-a').map(row => JSON.parse(String(row.data))).filter(event => event.type === 'evening.review');
    assert.equal(review.length, 1);
    assert.equal(review[0].stats.totalTasks, 2);
    assert.deepEqual(review[0].tomorrowTasks.map(item => item.title), ['Tomorrow task']);
  } finally { planner_a.close(); planner_b.close(); }
} finally {
  process.chdir(root);
  rmSync(migration_dir, { recursive: true, force: true });
}
mkdirSync(join(dir, 'storage', 'database'), { recursive: true });
mkdirSync(join(dir, 'modules'));
{
  const original_fetch = globalThis.fetch;
  const tiny_png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGOwqThBEmIY1TCqYfhqAAB5G3wQsGMfigAAAABJRU5ErkJggg==', 'base64');
  try {
    globalThis.fetch = async () => { throw new Error('unexpected image fetch'); };
    assert.equal(await illustration('cover', {}), null);
    assert.equal(await illustration('cover', { LEAFLOW_API_KEY: 'test', SMARTNOTES_IMAGES: 'off' }), null);
    await assert.rejects(illustration('cover', { LEAFLOW_API_KEY: 'test', LEAFLOW_IMAGE_MODEL: 'bad model!' }), /invalid image model/);
    await assert.rejects(illustration('   ', { LEAFLOW_API_KEY: 'test' }), /invalid image prompt/);
    await assert.rejects(illustration('cover', { LEAFLOW_API_KEY: 'test', LEAFLOW_BASE_URL: 'http://example.com/v1' }), /invalid image url/);
    let seen;
    globalThis.fetch = async (address, options) => {
      seen = { address: String(address), auth: options.headers.authorization, body: JSON.parse(options.body) };
      return Response.json({ data: [{ b64_json: tiny_png.toString('base64') }] });
    };
    const image = await illustration('  study cover  ', { LEAFLOW_API_KEY: 'test', LEAFLOW_BASE_URL: 'http://127.0.0.1:4000/v1' });
    assert.equal(image.mime, 'image/png');
    assert.deepEqual([...image.data], [...tiny_png]);
    assert.equal(seen.address, 'http://127.0.0.1:4000/v1/images/generations');
    assert.equal(seen.auth, 'Bearer test');
    assert.deepEqual([seen.body.model, seen.body.size, seen.body.n, seen.body.prompt], ['qwen-image-2.1-turbo', '1024x1024', 1, 'study cover']);
    globalThis.fetch = async (address, options) => {
      if (String(address) === 'https://llm.leaflow.cloud/v1/images/generations') return Response.json({ data: [{ url: 'https://cdn.example/pic.png' }] });
      assert.equal(String(address), 'https://cdn.example/pic.png');
      assert.equal(options.redirect, 'error');
      return new Response(tiny_png, { headers: { 'content-type': 'image/png' } });
    };
    assert.equal((await illustration('cover', { LEAFLOW_API_KEY: 'test' })).mime, 'image/png');
    globalThis.fetch = async (address, options) => {
      if (String(address) === 'https://llm.leaflow.cloud/v1/images/generations') return Response.json({ data: [{ url: 'https://cdn.example/pic.png?Expires=123&Signature=abc' }] });
      assert.equal(String(address), 'https://cdn.example/pic.png?Expires=123&Signature=abc');
      assert.equal(options.redirect, 'error');
      return new Response(tiny_png, { headers: { 'content-type': 'image/png' } });
    };
    assert.equal((await illustration('cover', { LEAFLOW_API_KEY: 'test' })).mime, 'image/png');
    globalThis.fetch = async () => Response.json({ data: [{ b64_json: Buffer.from('not-image').toString('base64') }] });
    await assert.rejects(illustration('cover', { LEAFLOW_API_KEY: 'test' }), /invalid image/);
    globalThis.fetch = async address => String(address).endsWith('/images/generations') ? Response.json({ data: [{ url: 'https://cdn.example/pic.png' }] }) : new Response('html', { headers: { 'content-type': 'text/html' } });
    await assert.rejects(illustration('cover', { LEAFLOW_API_KEY: 'test' }), /invalid image type/);
    const parsed = parse_notes(JSON.stringify({ title: 'Old', notes: 'Legacy body', summary: 'Old summary', questions: ['Q?'], answers: ['A.'] }));
    assert.equal(parsed.sections[0].blocks[0].text, 'Legacy body');
    assert.equal(parsed.questions[0].answer, 'A.');
    assert.equal(parse_notes('not json'), null);
  } finally { globalThis.fetch = original_fetch; }
}
mkdirSync(join(dir, 'dist', 'modules', 'documents'), { recursive: true });
const test_worker = join(dir, 'dist', 'modules', 'documents', 'extract_worker.js');
writeFileSync(test_worker, "const fs = require('node:fs'); process.on('SIGTERM', () => {}); fs.writeFileSync('extract-started', String(process.pid)); setTimeout(() => process.exit(2), 12000); setInterval(() => {}, 1000);");
writeFileSync(join(dir, 'modules', 'sample.yml'), 'id: sample\nname: Sample\nsections:\n  - id: basics\n    title: Basics\n    durationSec: 300\n    gen:\n      type: mcq\n      count: 5\n      prompt: test topic\n');
writeFileSync(join(dir, 'sessions.json'), JSON.stringify([{ session: { identifier: token, created: Date.now() } }]));
writeFileSync(join(dir, 'storage', 'database', 'chats.json'), JSON.stringify({ all: ['old', 'unowned'], old: { id: 'old', user: owner }, unowned: { id: 'unowned', user: '0' } }));
const server = createServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
await new Promise(resolve => server.close(resolve));
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port2 = server.address().port;
await new Promise(resolve => server.close(resolve));
let companion_started, map_format, recent_history, chat_style, pdf_context, attachment_context, followup_context, unrelated_context, cancelled_map_started, cancelled_map_closed, retry_count = 0, exam_retry_count = 0, exam_fail_count = 0, transcript_format, semantic_context, embedding_calls = 0, image_calls = 0;
let release_fair;
const fair_gate = new Promise(resolve => { release_fair = resolve; });
const formats = new Map();
const model = create_http((req, res) => {
  let body = '';
  req.on('data', chunk => body += chunk);
  req.on('end', () => {
    if (!body.trim()) {
      if (req.url === '/api/tags') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ models: [] })); return; }
      if (req.url === '/v1/models') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data: [] })); return; }
      res.writeHead(400, { 'content-type': 'application/json' }); res.end('{}'); return;
    }
    const request = JSON.parse(body);
    if (req.url === '/api/embed') {
      embedding_calls++;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ embeddings: request.input.map(text => /brightest star|sirius/i.test(text) ? [1, 0] : [0, 1]) }));
      return;
    }
    if (req.url === '/v1/images/generations') {
      image_calls++;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ b64_json: 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGOwqThBEmIY1TCqYfhqAAB5G3wQsGMfigAAAABJRU5ErkJggg==' }] }));
      return;
    }
    const messages = request.messages;
    const schema = request.format ?? request.response_format?.json_schema?.schema;
    if (messages.at(-1).content.includes('What is the brightest star?') || messages.at(-1).content.includes('Summarize this document')) semantic_context = messages.at(-1).content;
    if (messages[0].content.startsWith('Create concise study materials grounded in the transcript')) {
      transcript_format = schema;
      const content = messages.at(-1).content.includes('force malformed') ? '{"summary":"incomplete"}' : JSON.stringify({ summary: 'A grounded summary', keyPoints: ['A point'], topics: [], categories: [], searchableKeywords: [], studyGuide: { mainConcepts: [], importantTerms: [], questions: [], takeaways: [] } });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: { content } }));
      return;
    }
    if (messages.at(-1).content === 'retry structured topic' && ++retry_count === 1) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: { content: JSON.stringify({ title: 'Incomplete' }) } }));
      return;
    }
    if (messages.at(-1).content.includes('"prompt":"retry exam"') && ++exam_retry_count === 1) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: { content: '{"items":[]}' } }));
      return;
    }
    if (messages.at(-1).content.includes('"prompt":"fail exam"')) {
      exam_fail_count++;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: { content: '{"items":[]}' } }));
      return;
    }
    if (messages.at(-1).content === 'cancel mindmap' || (messages[0].content.startsWith('extract assignment details') && messages.at(-1).content.includes('"title":"cancel planner"'))) {
      res.on('close', () => cancelled_map_closed?.());
      cancelled_map_started?.();
      return;
    }
    if (messages.at(-1).content.includes('How does ionic bonding work?')) pdf_context = messages.at(-1).content;
    if (messages.at(-1).content.endsWith('question:\nReview the attached material')) attachment_context = messages.at(-1).content;
    if (messages.at(-1).content.endsWith('Summarize the uploaded document')) followup_context = messages.at(-1).content;
    if (messages.at(-1).content.endsWith('What is the volcanic eruption?')) unrelated_context = messages.at(-1).content;
    if (messages.at(-1).content.endsWith('question:\nquestion')) chat_style = messages[0].content;
    if (messages.at(-1).content === 'Last turn') recent_history = messages;
    if (messages[0].content.startsWith('answer using only the supplied document')) companion_started?.();
    if (messages[0].content.startsWith('Create an accurate study mind map')) map_format = schema;
    const is_quiz = messages.at(-1).content === 'quiz topic' || messages[0].content.startsWith('create 5 distinct multiple-choice questions');
    const is_notes = messages[0].content.includes('Cornell-style study notes');
    const is_judge = messages[0].content.startsWith('judge the debate fairly');
    const is_planner = messages[0].content.startsWith('extract assignment details');
    const is_cards = messages[0].content.startsWith('create up to 15 flashcards');
    if (is_quiz || is_notes || is_judge || is_planner || is_cards || messages[0].content.startsWith('answer using only the supplied document') || messages[0].content.startsWith('write a natural educational two-speaker podcast')) formats.set(messages[0].content.split(' ').slice(0, 3).join(' '), schema);
    const quiz = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, question: `question ${i}`, options: ['a', 'b', 'c', 'd'], correct: 1, hint: 'hint', explanation: 'explanation' }));
    const content = messages[0].content.startsWith('Create an accurate study mind map') && messages.at(-1).content === 'invalid map' ? '{}' : messages[0].content.startsWith('Create an accurate study mind map') ? JSON.stringify({ topic: 'Bonding', summary: 'Atoms interact.', branches: [{ title: 'Ionic', description: 'Ion attraction.' }, { title: 'Covalent', description: 'Shared electrons.' }, { title: 'Metallic', description: 'Delocalized electrons.' }] }) : messages.at(-1).content === 'invalid structured topic' ? 'not json' : messages[0].content.startsWith('Return only a JSON object for a study lesson') && schema?.properties?.sections ? JSON.stringify({ title: 'A topic', introduction: 'The main idea', sections: [{ heading: 'How it works', blocks: [{ type: 'callout', label: 'Key idea', text: 'An explanation', tone: 'idea' }, { type: 'table', columns: ['Type', 'Example'], rows: [['One', 'A']] }, { type: 'example', question: 'Why?', explanation: 'Because.' }] }], terms: ['Topic'], questions: [{ question: 'Why?', answer: 'Because.' }] }) : messages[0].content.startsWith('answer using only the supplied document') && messages.at(-1).content.includes('invalid companion') ? 'not json' : messages[0].content.startsWith('answer using only the supplied document') ? JSON.stringify({ topic: 'Study', answer: messages.at(-1).content.includes('private source text') ? 'source matched' : 'answer', flashcards: [] }) : is_notes ? JSON.stringify({ title: 'Notes', subtitle: 'A study guide', summary: 'Summary', sections: [{ heading: 'Overview', blocks: [{ type: 'paragraph', text: messages.at(-1).content === 'unsupported test' ? '漢字' : 'Café κόσμος ∑' }, { type: 'callout', label: 'Key idea', text: 'Remember this.', tone: 'idea' }, { type: 'list', title: 'Points', items: ['First', 'Second'] }, { type: 'table', columns: ['Term', 'Meaning'], rows: [['One', 'First number']] }, { type: 'example', question: 'Why?', explanation: 'Because.' }] }], keyTerms: [{ term: 'Term', definition: 'A definition.' }], questions: [{ question: 'Why?', answer: 'Because.' }], imagePrompt: 'Abstract study illustration', diagram: { title: 'Map', nodes: [{ id: 'a', label: 'Atoms' }, { id: 'b', label: 'Bonds' }], edges: [{ from: 'a', to: 'b', label: 'form' }] } }) : is_quiz ? JSON.stringify({ items: quiz }) : is_planner ? JSON.stringify({ title: null, course: null, type: null, notes: null, dueAt: null, estMins: null, priority: null, steps: ['Review the material'] }) : is_cards ? JSON.stringify({ cards: [{ front: 'Question', back: 'Answer' }] }) : is_judge ? JSON.stringify({ winner: 'draw', reason: 'balanced', userStrengths: [], aiStrengths: [], userWeaknesses: [], aiWeaknesses: [], keyMoments: [], overallAssessment: 'balanced' }) : messages[0].content.startsWith('debate the topic') && messages.at(-1).content.includes('Concession topic') ? '[CONCEDE] Your evidence is convincing.' : 'answer';
    if (messages.at(-1).content === 'fairness test') {
      void fair_gate.then(() => { if (!res.destroyed) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(req.url?.startsWith('/v1/') ? { choices: [{ message: { content }, finish_reason: 'stop' }] } : { message: { content } })); } });
      return;
    }
    const reply = req.url?.startsWith('/v1/') ? { choices: [{ message: { content }, finish_reason: 'stop' }] } : { message: { content } };
    const timer = setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(reply)); }, messages.at(-1).content === 'crash' ? 15000 : 500);
    res.on('close', () => clearTimeout(timer));
  });
});
await new Promise(resolve => model.listen(0, '127.0.0.1', resolve));
const model_port = model.address().port;
const speech_stub = join(dir, 'speech-stub.mjs');
writeFileSync(speech_stub, "const original = globalThis.fetch; globalThis.fetch = (url, options) => String(url) === 'https://api.elevenlabs.io/v1/speech-to-text' ? Promise.resolve(Response.json({ text: (options.body.get('file').name === 'invalid.webm' ? 'force malformed ' : 'grounded transcript ') + 'word '.repeat(20) })) : original(url, options);");
writeFileSync(join(dir, '.env'), 'APP_PORT=not-a-port\n');
const child_env = { APP_PORT: String(port), PUBLIC_APP_HOST: '', WEB_RESEARCH: 'off', LLM_PROVIDER: 'ollama', OLLAMA_BASE_URL: `http://127.0.0.1:${model_port}`, TTS_PROVIDER: 'edge', TRANSCRIPTION_PROVIDER: 'elevenlabs', ELEVENLABS_API_KEY: 'test-key', LEAFLOW_API_KEY: 'leaflow-test-key', LEAFLOW_BASE_URL: `http://127.0.0.1:${model_port}/v1` };
const child = spawn(process.execPath, ['--import', speech_stub, join(root, 'next-server.mjs')], { cwd: dir, env: { ...process.env, ...child_env }, stdio: 'ignore' });
const child2 = spawn(process.execPath, ['--import', speech_stub, join(root, 'next-server.mjs')], { cwd: dir, env: { ...process.env, ...child_env, APP_PORT: String(port2) }, stdio: 'ignore' });
const url = `http://127.0.0.1:${port}`;
const url2 = `http://127.0.0.1:${port2}`;
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const file_port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  writeFileSync(join(dir, '.env'), `APP_PORT=${file_port}\nPUBLIC_APP_HOST=http://localhost:${file_port}\n`);
  const file_env = { ...process.env, NODE_ENV: 'production' };
  delete file_env.APP_PORT; delete file_env.PUBLIC_APP_HOST;
  const configured = spawn(process.execPath, [join(root, 'next-server.mjs')], { cwd: dir, env: file_env, stdio: 'ignore' });
  const configured_exit = once(configured, 'exit');
  try {
    let response;
    for (let i = 0; i < 1200 && !response && configured.exitCode === null; i++) {
      try { response = await fetch(`http://127.0.0.1:${file_port}/api/v1/providers`); } catch { await new Promise(resolve => setTimeout(resolve, 25)); }
    }
    assert.equal(response?.status, 200, 'server should listen on the port from .env');
  } finally {
    if (configured.exitCode === null && configured.signalCode === null) configured.kill('SIGTERM');
    await configured_exit;
    rmSync(join(dir, '.env'));
  }
  const original_model_fetch = globalThis.fetch;
  try {
    const model_defaults = { gemini: 'gemini-3.5-flash-lite', claude: 'claude-sonnet-5-5', openrouter: 'google/gemini-3.5-flash-lite', grok: 'grok-4.7', leaflow: 'deepseek-v4.1-flash', b16a: 'deepseek-v4.1-flash', infistar: 'gemini-3.5-flash' };
    for (const provider of ['ollama', 'openai', 'gemini', 'claude', 'openrouter', 'grok', 'requesty', 'cheaperinference', 'minimax', 'apiroute', 'leaflow', 'b16a', 'infistar', 'atlara', 'atlascloud', 'bf16', 'cloudgpu', 'groq', 'hopscotch', 'infer', 'llmtr', 'lunomi', 'martllm', 'opper', 'runcrate', 'worldrouter']) {
      globalThis.fetch = async (_address, options) => {
        const body = JSON.parse(options.body);
        assert.equal(provider === 'ollama' ? body.options.num_predict : ['claude', 'apiroute', 'leaflow', 'b16a', 'infistar', 'atlara', 'atlascloud', 'bf16', 'cloudgpu', 'groq', 'hopscotch', 'infer', 'llmtr', 'lunomi', 'martllm', 'opper', 'runcrate', 'worldrouter'].includes(provider) ? body.max_tokens : body.max_completion_tokens, 16384);
        if (model_defaults[provider]) assert.equal(body.model, model_defaults[provider]);
        if (provider === 'grok') assert.equal(String(_address), 'https://api.grok.com/v1/chat/completions');
        if (provider === 'leaflow') assert.equal(String(_address), 'https://llm.leaflow.cloud/v1/chat/completions');
        if (provider === 'b16a') assert.equal(String(_address), 'https://b16a.cc/v1/chat/completions');
        if (provider === 'infistar') assert.equal(String(_address), 'https://infistar.cc/v1/chat/completions');
        const schema = provider === 'ollama' ? body.format : provider === 'claude' ? body.output_config.format.schema : body.response_format.json_schema.schema;
        assert.deepEqual(schema, answer_format);
        if (provider !== 'ollama' && provider !== 'claude') assert.equal(body.response_format.json_schema.strict, true);
        if (provider === 'openrouter') assert.equal(body.provider.require_parameters, true);
        return Response.json(provider === 'ollama' ? { message: { content: '{}' } } : provider === 'claude' ? { content: [{ type: 'text', text: '{}' }] } : { choices: [{ message: { content: '{}' }, finish_reason: 'stop' }] });
      };
      const env = { LLM_PROVIDER: provider, OPENAI_API_KEY: 'test', GEMINI_API_KEY: 'test', ANTHROPIC_API_KEY: 'test', OPENROUTER_API_KEY: 'test', XAI_API_KEY: 'test', REQUESTY_API_KEY: 'test', CHEAPER_INFERENCE_API_KEY: 'test', MINIMAX_API_KEY: 'test', API_ROUTE_API_KEY: 'test' };
      env[`${provider.toUpperCase()}_API_KEY`] = 'test';
      assert.equal(await generate_model('prompt', 'topic', env, [], answer_format), '{}');
    }
    const groq = { LLM_PROVIDER: 'groq', GROQ_API_KEY: 'groq-test', GROQ_MAXTOK: '1200', LLM_MAX_OUTPUT_TOKENS: '2400' };
    globalThis.fetch = async (address, options) => {
      assert.equal(String(address), 'https://api.groq.com/openai/v1/chat/completions');
      assert.equal(options.headers.authorization, 'Bearer groq-test');
      const body = JSON.parse(options.body);
      assert.equal(body.max_tokens, 1200);
      if (body.model === 'openai/gpt-oss-120b') { assert.equal(body.reasoning_effort, 'low'); assert.equal(body.include_reasoning, false); }
      else if (body.model === 'other-model') { assert.equal(body.reasoning_effort, undefined); assert.equal(body.include_reasoning, undefined); }
      else { assert.equal(body.reasoning_effort, 'high'); assert.equal(body.include_reasoning, false); }
      return Response.json({ choices: [{ message: { content: 'ok' } }] });
    };
    assert.equal(await generate_model('prompt', 'topic', groq), 'ok');
    assert.equal(await generate_model('prompt', 'topic', { ...groq, GROQ_MODEL: 'other-model' }), 'ok');
    assert.equal(await generate_model('prompt', 'topic', { ...groq, GROQ_MODEL: 'custom-reasoner', GROQ_REASONING_EFFORT: 'high' }), 'ok');
    await assert.rejects(generate_model('prompt', 'topic', { ...groq, GROQ_MAXTOK: '0' }), /invalid GROQ_MAXTOK/);
    await assert.rejects(generate_model('prompt', 'topic', { ...groq, GROQ_TIMEOUT_MS: '2147483648' }), /invalid GROQ_TIMEOUT_MS/);
    await assert.rejects(generate_model('prompt', 'topic', { ...groq, GROQ_REASONING_EFFORT: 'invalid' }), /invalid GROQ_REASONING_EFFORT/);
    globalThis.fetch = async (_address, options) => await new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true }));
    await assert.rejects(generate_model('prompt', 'topic', { ...groq, GROQ_TIMEOUT_MS: '20' }), { name: 'TimeoutError' });
    globalThis.fetch = async (address, options) => {
      assert.equal(String(address), 'http://127.0.0.1:4005/v1/chat/completions');
      assert.equal(options.headers.authorization, 'Bearer openai-test');
      return Response.json({ choices: [{ message: { content: 'custom endpoint' } }] });
    };
    assert.equal(await generate_model('prompt', 'topic', { LLM_PROVIDER: 'openai', OPENAI_BASE_URL: 'http://127.0.0.1:4005/v1', OPENAI_API_KEY: 'openai-test' }), 'custom endpoint');
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'openai', OPENAI_BASE_URL: 'http://example.com/v1', OPENAI_API_KEY: 'test' }), /invalid model url/);
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'openai', OPENAI_BASE_URL: 'http://localhost:4005/v1' }), /credentials missing/);
    globalThis.fetch = async (address, options) => {
      assert.equal(String(address), 'http://127.0.0.1:4005/v1/chat/completions');
      assert.equal(options.headers.authorization, 'Bearer leaflow-test');
      assert.equal(JSON.parse(options.body).max_tokens, 16384);
      return Response.json({ choices: [{ message: { content: 'leaflow endpoint' } }] });
    };
    assert.equal(await generate_model('prompt', 'topic', { LLM_PROVIDER: 'leaflow', LEAFLOW_BASE_URL: 'http://127.0.0.1:4005/v1', LEAFLOW_API_KEY: 'leaflow-test' }), 'leaflow endpoint');
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'leaflow', LEAFLOW_BASE_URL: 'http://example.com/v1', LEAFLOW_API_KEY: 'test' }), /invalid model url/);
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'leaflow' }), /credentials missing/);
    globalThis.fetch = async (address, options) => {
      assert.equal(String(address), 'https://api.grok.com/v1/chat/completions');
      assert.equal(options.headers.authorization, 'Bearer grok-test');
      return Response.json({ choices: [{ message: { content: 'grok' } }] });
    };
    assert.equal(await generate_model('prompt', 'topic', { LLM_PROVIDER: 'grok', GROK_API_KEY: 'grok-test' }), 'grok');
    globalThis.fetch = async (address, options) => {
      assert.equal(String(address), 'https://ollama.com/api/chat');
      assert.equal(options.headers.authorization, 'Bearer ollama-test');
      assert.equal(JSON.parse(options.body).options.num_predict, 1200);
      return Response.json({ message: { content: 'cloud' } });
    };
    assert.equal(await generate_model('prompt', 'topic', { LLM_PROVIDER: 'ollama', OLLAMA_BASE_URL: 'https://ollama.com', OLLAMA_API_KEY: 'ollama-test', OPENAI_API_KEY: 'never-send-this', LLM_MAXTOK: '1200' }), 'cloud');
    globalThis.fetch = async (address, options) => {
      assert.equal(String(address), 'http://localhost:11434/api/chat');
      assert.equal(options.headers.authorization, undefined);
      assert.equal(JSON.parse(options.body).options.num_predict, 2000);
      return Response.json({ message: { content: 'local' } });
    };
    assert.equal(await generate_model('prompt', 'topic', { LLM_PROVIDER: 'ollama', OPENAI_API_KEY: 'never-send-this', LLM_MAXTOK: '1200', LLM_MAX_OUTPUT_TOKENS: '2000' }), 'local');
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'ollama', OLLAMA_BASE_URL: 'http://example.com', OLLAMA_API_KEY: 'secret' }), /invalid model url/);
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'ollama', LLM_MAXTOK: '0' }), /invalid LLM_MAXTOK/);
    globalThis.fetch = async (address, options) => {
      if (String(address).endsWith('/model/info')) { assert.equal(options.headers.authorization, undefined); return new Response('', { status: 404 }); }
      if (String(address).endsWith('/models')) return Response.json({ data: [{ id: 'local-model' }] });
      assert.equal(options.headers.authorization, 'Bearer no-key');
      assert.equal(JSON.parse(options.body).max_tokens, 16384);
      return Response.json({ choices: [{ message: { content: '{}' }, finish_reason: 'stop' }] });
    };
    for (const provider of ['litellm', 'rapidmlx', 'rapid-mlx']) assert.equal(await generate_model('prompt', 'topic', { LLM_PROVIDER: provider }, [], answer_format), '{}');
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'litellm', LITELLM_BASE_URL: 'http://example.com', LITELLM_API_KEY: 'test' }), /invalid model url/);
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'litellm', LITELLM_BASE_URL: 'https://example.com' }), /credentials missing/);
    const local = { LLM_PROVIDER: 'litellm', LITELLM_BASE_URL: ' http://localhost:4001/v1/ ', OPENAI_API_KEY: 'never-send-this' };
    let catalogs = 0;
    globalThis.fetch = async (address, options) => {
      const url = String(address);
      if (url.endsWith('/model/info')) {
        catalogs++;
        assert.equal(options.headers.authorization, undefined);
        return Response.json({ data: [
          { model_name: 'embedding', model_info: { mode: 'embedding' } },
          { model_name: 'chat', model_info: { mode: 'chat', max_output_tokens: 4096 } },
          { model_name: 'legacy', model_info: { mode: 'chat', max_tokens: 1024, max_input_tokens: 8000 } },
          { model_name: 'input-only', model_info: { mode: 'chat', max_tokens: 8192, max_input_tokens: 8192 } }
        ] });
      }
      assert.equal(url, 'http://localhost:4001/v1/chat/completions');
      assert.equal(options.headers.authorization, 'Bearer no-key');
      const body = JSON.parse(options.body);
      assert.equal(body.max_tokens, body.model === 'chat' ? 4096 : body.model === 'legacy' ? 1024 : 16384);
      return Response.json({ choices: [{ message: { content: [{ type: 'text', text: 'Hello' }, { type: 'image', url: 'data:,' }, { type: 'text', text: ' world' }] }, finish_reason: 'stop' }] });
    };
    assert.equal(await generate_model('prompt', 'topic', local), 'Hello world');
    assert.equal(await generate_model('prompt', 'topic', { ...local, LITELLM_MODEL: 'legacy' }), 'Hello world');
    assert.equal(await generate_model('prompt', 'topic', { ...local, LITELLM_MODEL: 'input-only' }), 'Hello world');
    assert.equal(catalogs, 1, 'model metadata should be reused');
    globalThis.fetch = async (address, options) => {
      const url = String(address);
      assert.equal(options.headers.authorization, 'Bearer proxy-key');
      if (url.endsWith('/model/info')) return new Response('', { status: 404 });
      if (url.endsWith('/models')) { assert.equal(url, 'https://proxy.example/sub/v1/models'); return Response.json({ data: [{ id: 'fallback-chat' }] }); }
      assert.equal(JSON.parse(options.body).model, 'fallback-chat');
      return Response.json({ choices: [{ message: { content: 'fallback' }, finish_reason: 'stop' }] });
    };
    assert.equal(await generate_model('prompt', 'topic', { LLM_PROVIDER: 'litellm', LITELLM_BASE_URL: 'https://proxy.example/sub/v1', LITELLM_API_KEY: 'proxy-key', OPENAI_API_KEY: 'never-send-this' }), 'fallback');
    globalThis.fetch = async (address, options) => {
      if (!String(address).endsWith('/chat/completions')) return new Response('', { status: 503 });
      assert.equal(JSON.parse(options.body).model, 'explicit');
      return Response.json({ choices: [{ message: { content: 'configured' }, finish_reason: 'stop' }] });
    };
    const unreachable = { LLM_PROVIDER: 'litellm', LITELLM_BASE_URL: 'http://localhost:4003', LITELLM_MODEL: 'explicit' };
    assert.equal(await generate_model('prompt', 'topic', unreachable), 'configured');
    await assert.rejects(generate_model('prompt', 'topic', { ...unreachable, LITELLM_MODEL: '' }), /model request failed/);
    globalThis.fetch = async () => Response.json({ data: [{ model_name: 'embed', model_info: { mode: 'embedding' } }] });
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'litellm', LITELLM_BASE_URL: 'http://localhost:4004' }), /no chat model available/);
    const controller = new AbortController();
    let calls = 0;
    globalThis.fetch = async (_address, options) => {
      calls++;
      return await new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true }));
    };
    const cancelled_catalog = generate_model('prompt', 'topic', { LLM_PROVIDER: 'litellm', LITELLM_BASE_URL: 'http://localhost:4005' }, [], undefined, controller.signal);
    controller.abort();
    await assert.rejects(cancelled_catalog, { name: 'AbortError' });
    assert.equal(calls, 1, 'cancellation must not start fallback requests');
    globalThis.fetch = async (_address, options) => {
      assert.equal(JSON.parse(options.body).model, 'custom/model');
      return Response.json({ choices: [{ message: { content: '{}' }, finish_reason: 'stop' }] });
    };
    for (const name of ['OPENROUTER_MODEL', 'openrouter_model']) assert.equal(await generate_model('prompt', 'topic', { LLM_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'test', [name]: 'custom/model' }, [], answer_format), '{}');
    globalThis.fetch = async (_address, options) => {
      const body = JSON.parse(options.body);
      assert.equal(body.max_completion_tokens, 16384);
      assert.equal(body.provider.require_parameters, true);
      return Response.json({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] });
    };
    assert.equal(await generate_model('prompt', 'topic', { LLM_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'test' }), 'ok');
    globalThis.fetch = async (_address, options) => {
      assert.equal(JSON.parse(options.body).max_completion_tokens, 2048);
      return Response.json({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] });
    };
    assert.equal(await generate_model('prompt', 'topic', { LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'test', LLM_MAX_OUTPUT_TOKENS: '2048' }), 'ok');
    for (const value of ['0', '-1', '1.5', '9007199254740992']) await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'test', LLM_MAX_OUTPUT_TOKENS: value }), /invalid LLM_MAX_OUTPUT_TOKENS/);
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'constructor' }), /unsupported/);
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'ollama', OLLAMA_BASE_URL: 'http://example.com:11434' }), /invalid model url/);
    globalThis.fetch = async (address, options) => {
      assert.equal(String(address), 'https://www.api-route.com/v1/chat/completions');
      assert.equal(options.headers.authorization, 'Bearer test');
      return Response.json({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] });
    };
    assert.equal(await generate_model('prompt', 'topic', { LLM_PROVIDER: 'api-route', API_ROUTE_API_KEY: 'test' }), 'ok');
    let gemini_tokens = 16384;
    globalThis.fetch = async (address, options) => {
      const url = new URL(address);
      assert.equal(url.pathname, `/v1beta/models/gemini-3.5-flash-lite:${url.searchParams.has('alt') ? 'streamGenerateContent' : 'generateContent'}`);
      assert.equal(url.searchParams.has('key'), false);
      assert.equal(options.headers['x-goog-api-key'], 'test');
      assert.equal(options.redirect, 'error');
      assert.equal(JSON.parse(options.body).generationConfig.maxOutputTokens, gemini_tokens);
      if (!url.searchParams.has('alt')) return Response.json({ candidates: [{ content: { parts: [{ text: 'hello' }] } }] });
      const data = new TextEncoder().encode('data: {"candidates":[{"content":{"parts":[{"text":"hé"}]}}]}\r\n\r\ndata: {"candidates":[{"content":{"parts":[{"text":"llo"}]}}]}');
      return new Response(new ReadableStream({ start(controller) { for (let i = 0; i < data.length; i += 3) controller.enqueue(data.slice(i, i + 3)); controller.close(); } }));
    };
    assert.equal(await gemini_generate('test', 'prompt'), 'hello');
    const chunks = [];
    assert.equal(await gemini_stream('test', 'prompt', chunk => chunks.push(chunk)), 'héllo');
    assert.deepEqual(chunks, ['hé', 'llo']);
    gemini_tokens = 257;
    assert.equal(await gemini_generate('test', 'prompt', { tokens: 257 }), 'hello');
    await assert.rejects(gemini_generate('test', 'prompt', { tokens: 0 }), /invalid token limit/);
    await assert.rejects(gemini_generate('test', 'prompt', { model: '../escape' }), /invalid model/);
    globalThis.fetch = async () => Response.json({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: 'partial' }] } }] });
    await assert.rejects(gemini_generate('test', 'prompt'), /incomplete/);
    globalThis.fetch = async () => new Response('data: {"candidates":[{"finishReason":"MAX_TOKENS"}]}\n\n');
    await assert.rejects(gemini_stream('test', 'prompt', () => {}), /incomplete/);
    globalThis.fetch = async () => new Response(new Uint8Array(1048577));
    await assert.rejects(gemini_generate('test', 'prompt'), /too large/);
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{}' }, finish_reason: 'length' }] });
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'test' }, [], answer_format), /incomplete/);
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'test' }), /incomplete/);
    globalThis.fetch = async () => new Response('', { status: 400 });
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'test' }, [], answer_format), /failed/);
    let cancelled = 0;
    globalThis.fetch = async () => new Response(new ReadableStream({ cancel() { cancelled++; } }), { status: 503 });
    await assert.rejects(generate_model('prompt', 'topic', { LLM_PROVIDER: 'openai', OPENAI_API_KEY: 'test' }), /failed/);
    await assert.rejects(gemini_generate('test', 'prompt'), /failed/);
    assert.equal(cancelled, 2);
  } finally { globalThis.fetch = original_model_fetch; }
  const original_fetch = globalThis.fetch, old_key = process.env.ELEVENLABS_API_KEY;
  process.env.ELEVENLABS_API_KEY = 'test-key';
  try {
    globalThis.fetch = async (address, options) => {
      assert.equal(address, 'https://api.elevenlabs.io/v1/speech-to-text');
      assert.equal(options.headers['xi-api-key'], 'test-key');
      assert.equal(options.body.get('model_id'), 'scribe_v2');
      assert.equal(options.body.get('file').name, 'voice.webm');
      return Response.json({ text: 'transcribed' });
    };
    assert.equal((await transcribe({ filename: 'voice.webm', mime: 'audio/webm', data: Buffer.from('audio') }, 'elevenlabs')).text, 'transcribed');
    const abort = new AbortController();
    let started = false;
    globalThis.fetch = async (_address, options) => {
      started = true;
      return await new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true }));
    };
    const pending = transcribe({ filename: 'voice.webm', mime: 'audio/webm', data: Buffer.from('audio') }, 'elevenlabs', abort.signal);
    assert.equal(started, true);
    abort.abort();
    await assert.rejects(pending, { name: 'AbortError' });
    started = false;
    await assert.rejects(transcribe({ filename: 'voice.webm', mime: 'audio/webm', data: Buffer.from('audio') }, 'elevenlabs', abort.signal), { name: 'AbortError' });
    assert.equal(started, false);
  } finally { globalThis.fetch = original_fetch; if (old_key === undefined) delete process.env.ELEVENLABS_API_KEY; else process.env.ELEVENLABS_API_KEY = old_key; }
  const transcript_materials = { summary: 'Summary', keyPoints: ['Point'], topics: [], categories: [], searchableKeywords: [], studyGuide: { mainConcepts: [], importantTerms: [{ term: 'Term', definition: 'Definition' }], questions: [], takeaways: [] } };
  const transcript_abort = new AbortController();
  const analysed = await transcript_study('a'.repeat(49999) + '🌱tail', transcript_abort.signal, async (_prompt, text, _env, _history, schema, signal) => {
    assert.equal(text.length, 49999);
    assert.equal(signal, transcript_abort.signal);
    assert.equal(schema.properties.studyGuide.type, 'object');
    return JSON.stringify(transcript_materials);
  });
  assert.equal(analysed.studyMaterialsTruncated, true);
  assert.deepEqual(analysed.studyMaterials, transcript_materials);
  await assert.rejects(transcript_study('long transcript', undefined, async () => '{"summary":"incomplete"}'));
  const audio = await synthesize([{ spk: 'A', md: 'hello' }, { spk: 'B', md: 'world' }], 'test-key', async (_url, options) => {
    assert.equal(options.headers.authorization, 'Bearer test-key');
    return new Response(new Uint8Array(4800));
  });
  assert.ok(audio.length > 0);
  for (const length of [0, 3]) {
    let calls = 0;
    await assert.rejects(synthesize([{ spk: 'A', md: 'hello' }, { spk: 'B', md: 'world' }], 'test-key', async () => new Response(new Uint8Array(++calls === 1 ? 4800 : length))), /invalid audio/);
    assert.equal(calls, 2);
  }
  await assert.rejects(synthesize([{ spk: 'A', md: 'hello' }], '', fetch, undefined, 'google', async () => new Uint8Array(3)), /invalid audio/);
  const old_openai = process.env.OPENAI_API_KEY, old_sdk_model = process.env.SPEECH_SDK_MODEL;
  const old_speechbase = process.env.SPEECHBASE_API_KEY;
  const old_voice_a = process.env.SPEECH_SDK_VOICE_A, old_voice_b = process.env.SPEECH_SDK_VOICE_B;
  process.env.OPENAI_API_KEY = 'test-key'; process.env.SPEECH_SDK_MODEL = 'openai/tts-1'; process.env.SPEECH_SDK_VOICE_A = 'alloy'; process.env.SPEECH_SDK_VOICE_B = 'echo'; delete process.env.SPEECHBASE_API_KEY;
  try {
    const rendered = await sdk_audio([{ spk: 'A', md: 'hello' }, { spk: 'B', md: 'world' }], async (address, options) => {
      assert.match(String(address), /^https:\/\/api\.openai\.com\//);
      assert.equal(options.headers.authorization || options.headers.Authorization, 'Bearer test-key');
      return new Response(audio, { headers: { 'content-type': 'audio/mpeg' } });
    });
    assert.ok(rendered.length > 0);
    process.env.SPEECHBASE_API_KEY = 'gateway-key';
    const gateway = await sdk_audio([{ spk: 'A', md: 'hello' }, { spk: 'B', md: 'world' }], async (address, options) => {
      assert.equal(String(address), 'https://api.speechbase.ai/v1/audio/conversation');
      assert.equal(options.headers.authorization, 'Bearer gateway-key');
      assert.equal(options.redirect, 'error');
      assert.deepEqual(JSON.parse(options.body), { model: 'openai/tts-1', turns: [{ text: 'hello', voice: 'alloy' }, { text: 'world', voice: 'echo' }], gapMs: 300, volumeDbfs: -20, output: 'mp3' });
      return new Response(audio, { headers: { 'content-type': 'audio/mpeg' } });
    });
    assert.deepEqual(gateway, Buffer.from(audio));
    await assert.rejects(sdk_audio([{ spk: 'A', md: 'hello' }], async () => new Response('{}', { headers: { 'content-type': 'application/json' } })), /speechbase request failed/);
    await assert.rejects(sdk_audio([{ spk: 'A', md: 'hello' }], async () => new Response(new Uint8Array(16 * 1024 * 1024 + 1), { headers: { 'content-type': 'audio/mpeg' } })), /audio too large/);
  } finally {
    for (const [key, value] of [['OPENAI_API_KEY', old_openai], ['SPEECH_SDK_MODEL', old_sdk_model], ['SPEECHBASE_API_KEY', old_speechbase], ['SPEECH_SDK_VOICE_A', old_voice_a], ['SPEECH_SDK_VOICE_B', old_voice_b]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
  const edge_voices = [];
  const edge_audio = await synthesize([{ spk: 'A', md: 'hello' }, { spk: 'B', md: 'world' }], '', fetch, undefined, 'edge', undefined, async function* (_text, voice) {
    edge_voices.push(voice);
    yield audio;
  });
  assert.deepEqual(edge_voices, [process.env.TTS_VOICE_EDGE || 'en-US-AvaNeural', process.env.TTS_VOICE_ALT_EDGE || 'en-US-AndrewNeural']);
  assert.ok(edge_audio.length > 0);
  const old_voice = process.env.ELEVEN_VOICE_A;
  process.env.ELEVEN_VOICE_A = 'voice123';
  try {
    const speech = await synthesize([{ spk: 'A', md: 'hello' }], 'test-key', async (address, options) => {
      assert.equal(address, 'https://api.elevenlabs.io/v1/text-to-speech/voice123?output_format=pcm_24000');
      assert.equal(options.headers['xi-api-key'], 'test-key');
      return new Response(new Uint8Array(4800));
    }, undefined, 'eleven');
    assert.ok(speech.length > 0);
  } finally { if (old_voice === undefined) delete process.env.ELEVEN_VOICE_A; else process.env.ELEVEN_VOICE_A = old_voice; }
  const voices = [];
  const google_audio = await synthesize([{ spk: 'A', md: 'hello' }, { spk: 'B', md: 'world' }], '', fetch, undefined, 'google', async (_text, voice) => {
    voices.push(voice);
    return new Uint8Array(4800);
  });
  assert.deepEqual(voices, [process.env.TTS_VOICE_GOOGLE || 'en-US-Neural2-F', process.env.TTS_VOICE_ALT_GOOGLE || 'en-US-Neural2-D']);
  assert.ok(google_audio.length > 0);
  const wav = Buffer.alloc(4844);
  wav.write('RIFF', 0); wav.writeUInt32LE(0xffffffff, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(0xffffffff, 40);
  const sse = `data: ${JSON.stringify({ type: 'speech.audio.delta', audio: wav.toString('base64') })}\n\ndata: ${JSON.stringify({ type: 'speech.audio.done' })}\n\n`;
  assert.equal(parse_voxcpm(sse).readUInt32LE(40), 4800);
  assert.throws(() => parse_voxcpm(`data: ${JSON.stringify({ type: 'speech.audio.delta', audio: 'invalid!' })}\n\n`));
  const vox_audio = await synthesize([{ spk: 'A', md: 'hello' }], 'test-key', async (address, options) => {
    assert.equal(address, 'https://api.modelbest.cn/v1/audio/speech');
    assert.equal(options.headers.authorization, 'Bearer test-key');
    return new Response(sse);
  }, undefined, 'voxcpm');
  assert.ok(vox_audio.length > 0);
  process.chdir(dir);
  try {
    assert.equal(podcast_audio('owner-token', 'test-id'), null);
    const podcast_db = new DatabaseSync(join(dir, 'storage', 'podcasts.sqlite'));
    podcast_db.prepare('insert into podcasts values (?, ?, ?, ?)').run('test-id', createHash('sha256').update('owner-token').digest('hex'), audio, Date.now());
    podcast_db.close();
    assert.ok(podcast_audio('owner-token', 'test-id'));
    assert.equal(podcast_audio('other-token', 'test-id'), null);
  } finally { process.chdir(root); }
  let first;
  for (let i = 0; i < 1200 && !first; i++) {
    try { first = await fetch(url + '/flashcards'); } catch { await new Promise(resolve => setTimeout(resolve, 25)); }
  }
  assert.ok(first);
  const homepage = await fetch(url + '/');
  assert.equal(homepage.status, 200);
  assert.match(await homepage.text(), /id="workspaceBar"/);
  assert.equal((await fetch(url + '/legacy')).status, 404);
  for (const path of ['/workspace-preview/index.html', '/workspace-preview/loaders.html', '/workspace-preview/studio-components.html', '/workspace-preview/style.css']) {
    assert.equal((await fetch(url + path)).status, 404, path);
  }
  for (const path of ['/assets/workspace/style.css', '/assets/workspace/vendor/studio-ui.css', '/assets/fonts/inter-400.ttf', '/assets/lessons/lesson-kit.css', '/assets/lessons/lesson-kit.js', '/assets/lessons/vendor/three.min.js', '/assets/notes/style-previews/academic-classic.webp']) {
    const response = await fetch(url + path);
    assert.equal(response.status, 200, path);
    await response.arrayBuffer();
  }
  let second;
  for (let i = 0; i < 1200 && !second; i++) {
    try { second = await fetch(url2 + '/api/v1/providers'); } catch { await new Promise(resolve => setTimeout(resolve, 25)); }
  }
  assert.equal(second?.status, 200);
  assert.equal(first.status, 200);
  const cookie = first.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(url + '/memory', { method: 'DELETE' })).status, 401);
  assert.equal((await fetch(url + '/memory', { method: 'DELETE', headers: { cookie, origin: 'https://example.com' } })).status, 403);
  assert.equal((await fetch(url + '/memory', { method: 'DELETE', headers: { cookie } })).status, 200);
  const fair_request = { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'fairness test' }) };
  const fair_attempts = await Promise.all([fetch(url + '/chat', fair_request), fetch(url2 + '/chat', fair_request), fetch(url + '/chat', fair_request)]);
  assert.deepEqual(fair_attempts.map(response => response.status).sort(), [202, 202, 429]);
  assert.equal((await fair_attempts.find(response => response.status === 429).json()).error, 'chat busy');
  const fair_streams = await Promise.all(fair_attempts.filter(response => response.status === 202).map(response => response.json()));
  const fair_chat = fair_streams[0].chatId;
  const resumed_chat = await (await fetch(url2 + `/chats/${fair_chat}`, { headers: { cookie } })).json();
  assert.equal(resumed_chat.stream, fair_streams[0].stream);
  assert.equal((await fetch(url2 + '/memory', { method: 'DELETE', headers: { cookie } })).status, 409);
  assert.equal((await fetch(url2 + `/chats/${fair_chat}`, { method: 'DELETE', headers: { cookie } })).status, 409);
  assert.equal((await fetch(url + `/chats/${fair_chat}`, { method: 'DELETE' })).status, 401);
  const foreign_cookie = (await fetch(url + '/flashcards')).headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(url + `/chats/${fair_chat}`, { method: 'DELETE', headers: { cookie: foreign_cookie } })).status, 404);
  assert.equal((await fetch(url + `/chats/${fair_chat}`, { headers: { cookie: foreign_cookie } })).status, 404);
  release_fair();
  await Promise.all(fair_streams.map(async job => {
    const socket = new WebSocket(`ws://127.0.0.1:${port2}${job.stream}`, { headers: { cookie, origin: url2 } });
    const events = [];
    socket.on('message', raw => events.push(JSON.parse(String(raw))));
    await once(socket, 'close');
    const question = events.find(event => event.type === 'user');
    assert.equal(question.text, 'fairness test');
    assert.ok(Number.isSafeInteger(question.seq));
    if (job.chatId === fair_chat) assert.equal(question.seq, resumed_chat.messages.at(-1).seq);
  }));
  assert.equal((await (await fetch(url + `/chats/${fair_chat}`, { headers: { cookie } })).json()).stream, undefined);
  const deletion_chats = new DatabaseSync(join(dir, 'storage', 'chats.sqlite'));
  const deletion_jobs = new DatabaseSync(join(dir, 'storage', 'jobs.sqlite'));
  try {
    deletion_chats.exec('pragma busy_timeout = 5000'); deletion_jobs.exec('pragma busy_timeout = 5000');
    deletion_chats.prepare('insert into documents (chat, filename, content) values (?, ?, ?)').run(fair_chat, 'example.txt', 'private content');
    deletion_chats.exec("create trigger reject_chat_delete before delete on messages begin select raise(abort, 'test delete failure'); end");
    assert.equal((await fetch(url + `/chats/${fair_chat}`, { method: 'DELETE', headers: { cookie } })).status, 500);
    assert.ok(deletion_chats.prepare('select 1 from chats where id = ?').get(fair_chat));
    assert.ok(deletion_jobs.prepare("select 1 from jobs where kind = 'chat' and subject = ?").get(fair_chat));
    deletion_chats.exec('drop trigger reject_chat_delete');
    assert.equal((await fetch(url2 + `/chats/${fair_chat}`, { method: 'DELETE', headers: { cookie } })).status, 200);
    assert.equal((await fetch(url + `/chats/${fair_chat}`, { headers: { cookie } })).status, 404);
    assert.equal(deletion_chats.prepare('select count(*) as n from messages where chat = ?').get(fair_chat).n, 0);
    assert.equal(deletion_chats.prepare('select count(*) as n from documents where chat = ?').get(fair_chat).n, 0);
    assert.equal(deletion_jobs.prepare("select count(*) as n from jobs where kind = 'chat' and subject = ?").get(fair_chat).n, 0);
  } finally { deletion_chats.exec('drop trigger if exists reject_chat_delete'); deletion_chats.close(); deletion_jobs.close(); }
  const model_started = new Promise(resolve => { cancelled_map_started = resolve; });
  const model_closed = new Promise(resolve => { cancelled_map_closed = resolve; });
  const map_abort = new AbortController();
  const pending_map = fetch(url + '/mindmap', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'cancel mindmap' }), signal: map_abort.signal });
  void pending_map.catch(() => {});
  await Promise.race([model_started, new Promise((_, reject) => setTimeout(() => reject(new Error('mind map model did not start')), 15000))]);
  map_abort.abort();
  await assert.rejects(pending_map, { name: 'AbortError' });
  await Promise.race([model_closed, new Promise((_, reject) => setTimeout(() => reject(new Error('mind map model was not cancelled')), 15000))]);
  const map_owner = createHash('sha256').update(cookie.slice(cookie.indexOf('=') + 1)).digest('hex');
  const map_jobs = new DatabaseSync(join(dir, 'storage', 'jobs.sqlite'));
  try {
    map_jobs.exec('pragma busy_timeout = 5000');
    const running = map_jobs.prepare("select count(*) as n from jobs where owner = ? and kind = 'mindmap' and active = 1");
    for (let i = 0; i < 200 && Number(running.get(map_owner).n); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(Number(running.get(map_owner).n), 0);
  } finally { map_jobs.close(); }
  const tasks_before = (await (await fetch(url + '/tasks', { headers: { cookie } })).json()).tasks.length;
  const planner_started = new Promise(resolve => { cancelled_map_started = resolve; });
  const planner_closed = new Promise(resolve => { cancelled_map_closed = resolve; });
  const planner_abort = new AbortController();
  const pending_planner = fetch(url + '/tasks', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'cancel planner' }), signal: planner_abort.signal });
  void pending_planner.catch(() => {});
  await Promise.race([planner_started, new Promise((_, reject) => setTimeout(() => reject(new Error('planner model did not start')), 5000))]);
  planner_abort.abort();
  await assert.rejects(pending_planner, { name: 'AbortError' });
  await Promise.race([planner_closed, new Promise((_, reject) => setTimeout(() => reject(new Error('planner model was not cancelled')), 5000))]);
  const planner_jobs = new DatabaseSync(join(dir, 'storage', 'jobs.sqlite'));
  try {
    planner_jobs.exec('pragma busy_timeout = 5000');
    const running = planner_jobs.prepare("select count(*) as n from jobs where owner = ? and kind = 'planner_generation' and active = 1");
    for (let i = 0; i < 200 && Number(running.get(map_owner).n); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(Number(running.get(map_owner).n), 0);
  } finally { planner_jobs.close(); }
  assert.equal((await (await fetch(url + '/tasks', { headers: { cookie } })).json()).tasks.length, tasks_before);
  const upload_owner = createHash('sha256').update(cookie.slice(cookie.indexOf('=') + 1)).digest('hex');
  const jobs_db = new DatabaseSync(join(dir, 'storage', 'jobs.sqlite'));
  try {
    jobs_db.exec('pragma busy_timeout = 5000');
    const uploads = jobs_db.prepare("select active from jobs where kind = 'upload' and owner = ?");
    const previous = uploads.all(upload_owner).length;
    const before = (await (await fetch(url + '/chats', { headers: { cookie } })).json()).chats.length;
    let finished = false;
    const req = http_request(url + '/chat', { method: 'POST', headers: { cookie, 'content-type': 'multipart/form-data; boundary=boundary' } });
    const result = new Promise(resolve => {
      req.on('response', res => { res.resume(); finished = true; resolve(res.statusCode); });
      req.on('error', err => { finished = true; resolve(err.code); });
      req.setTimeout(10000, () => req.destroy(new Error('upload timed out')));
    });
    req.write('--boundary\r\nContent-Disposition: form-data; name="q"\r\n\r\n');
    const chunk = Buffer.alloc(65536, 'x');
    for (let i = 0; i < 80 && !finished; i++) await Promise.race([new Promise(resolve => req.write(chunk, resolve)), result]);
    if (!finished) req.end('\r\n--boundary--\r\n');
    const status = await result;
    assert.ok(status === 400 || status === 'ECONNRESET', `unexpected upload result: ${status}`);
    let rows;
    for (let i = 0; i < 200; i++) {
      rows = uploads.all(upload_owner);
      if (rows.length > previous && rows.every(row => !row.active)) break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.ok(rows.length > previous, 'upload job should have been created');
    assert.ok(rows.every(row => !row.active), 'upload job should be released');
    assert.equal((await (await fetch(url + '/chats', { headers: { cookie } })).json()).chats.length, before);
  } finally { jobs_db.close(); }
  const interrupted_upload = new FormData();
  interrupted_upload.set('q', 'cancel extraction');
  interrupted_upload.set('file', new Blob(['%PDF-test'], { type: 'application/pdf' }), 'test.pdf');
  const cancellation = new AbortController();
  const before_cancel = (await (await fetch(url + '/chats', { headers: { cookie } })).json()).chats.length;
  const pending_upload = fetch(url + '/chat', { method: 'POST', headers: { cookie }, body: interrupted_upload, signal: cancellation.signal });
  void pending_upload.catch(() => {});
  let worker_pid;
  const worker_alive = () => { if (!worker_pid) return false; try { process.kill(worker_pid, 0); return true; } catch (err) { if (err.code === 'ESRCH') return false; throw err; } };
  try {
    for (let i = 0; i < 500 && !existsSync(join(dir, 'extract-started')); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(existsSync(join(dir, 'extract-started')), 'extraction worker should start');
    worker_pid = Number(readFileSync(join(dir, 'extract-started'), 'utf8'));
    cancellation.abort();
    await assert.rejects(pending_upload, { name: 'AbortError' });
    for (let i = 0; i < 400 && worker_alive(); i++) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(worker_alive(), false, 'disconnect should stop extraction');
    assert.equal((await (await fetch(url + '/chats', { headers: { cookie } })).json()).chats.length, before_cancel);
  } finally {
    cancellation.abort();
    if (worker_alive()) { try { process.kill(worker_pid, 'SIGKILL'); } catch {} }
    rmSync(test_worker, { force: true });
    symlinkSync(join(root, 'dist', 'modules', 'documents', 'extract_worker.js'), test_worker);
  }
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('Ionic bonding is attraction between oppositely charged ions.', { x: 40, size: 12 });
  const pdf_form = new FormData();
  pdf_form.set('q', 'How does ionic bonding work?');
  pdf_form.set('file', new Blob([await pdf.save()], { type: 'application/pdf' }), 'study.pdf');
  const pdf_request = await fetch(url + '/chat', { method: 'POST', headers: { cookie }, body: pdf_form });
  assert.equal(pdf_request.status, 202);
  const pdf_job = await pdf_request.json();
  const pdf_ws = new WebSocket(`ws://127.0.0.1:${port}${pdf_job.stream}`, { headers: { cookie, origin: url } });
  const pdf_events = [];
  pdf_ws.on('message', data => pdf_events.push(JSON.parse(String(data))));
  await once(pdf_ws, 'close');
  assert.ok(pdf_events.some(event => event.type === 'answer'));
  assert.ok(pdf_context.includes('Ionic bonding is attraction between oppositely charged ions.'), pdf_context);
  const pdf_chat = await (await fetch(url + `/chats/${pdf_job.chatId}`, { headers: { cookie } })).json();
  assert.equal(pdf_chat.documents[0].filename, 'study.pdf');
  assert.equal(pdf_chat.documents[0].id, pdf_job.documents[0].id);
  const pdf_other = (await fetch(url + '/chats')).headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(url + `/chats/${pdf_job.chatId}`, { headers: { cookie: pdf_other } })).status, 404);
  for (const question of ['Summarize the uploaded document', 'What is the volcanic eruption?']) {
    const followup = await fetch(url + '/chat', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: question, chatId: pdf_job.chatId }) });
    assert.equal(followup.status, 202);
    const job = await followup.json(), socket = new WebSocket(`ws://127.0.0.1:${port}${job.stream}`, { headers: { cookie, origin: url } });
    await once(socket, 'close');
  }
  assert.ok(followup_context.includes('Ionic bonding is attraction between oppositely charged ions.'));
  assert.equal(unrelated_context, 'What is the volcanic eruption?');
  const legacy_docs = new DatabaseSync(join(dir, 'storage', 'chats.sqlite'));
  legacy_docs.prepare('insert into documents (chat, filename, content) values (?, ?, ?)').run(pdf_job.chatId, 'legacy.txt', 'Earlier material');
  legacy_docs.close();
  const with_legacy = await (await fetch(url + `/chats/${pdf_job.chatId}`, { headers: { cookie } })).json();
  const legacy_id = with_legacy.documents.find(file => file.filename === 'legacy.txt').id;
  assert.match(legacy_id, /^[a-f0-9-]{36}$/i);
  const cached_document = new DatabaseSync(join(dir, 'storage', 'chats.sqlite'));
  cached_document.prepare('insert into embeddings values (?, ?, ?, ?)').run(legacy_id, 'test', 0, Buffer.alloc(8));
  assert.equal((await (await fetch(url2 + `/chats/${pdf_job.chatId}`, { headers: { cookie } })).json()).documents.find(file => file.filename === 'legacy.txt').id, legacy_id);
  const document_path = `/chats/${pdf_job.chatId}/documents/${legacy_id}`;
  assert.equal((await fetch(url + document_path, { method: 'DELETE', headers: { cookie: pdf_other } })).status, 404);
  process.chdir(dir);
  const doc_jobs = realtime_jobs();
  process.chdir(root);
  const doc_job = doc_jobs.create(cookie.slice(cookie.indexOf('=') + 1), 'chat', pdf_job.chatId);
  assert.ok(doc_job);
  try { assert.equal((await fetch(url2 + document_path, { method: 'DELETE', headers: { cookie } })).status, 409); }
  finally { doc_jobs.finish(doc_job); doc_jobs.close(); }
  assert.equal((await fetch(url + document_path, { method: 'DELETE', headers: { cookie } })).status, 200);
  assert.equal(cached_document.prepare('select count(*) as n from embeddings where document = ?').get(legacy_id).n, 0);
  cached_document.close();
  assert.equal((await fetch(url2 + document_path, { method: 'DELETE', headers: { cookie } })).status, 404);
  assert.deepEqual((await (await fetch(url + `/chats/${pdf_job.chatId}`, { headers: { cookie } })).json()).documents.map(file => file.filename), ['study.pdf']);
  const reconciled = await fetch(url2 + '/chat', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'Continue', chatId: pdf_job.chatId }) });
  assert.equal(reconciled.status, 202);
  const reconciled_job = await reconciled.json();
  assert.deepEqual(reconciled_job.documents.map(file => file.filename), ['study.pdf']);
  const reconciled_ws = new WebSocket(`ws://127.0.0.1:${port}${reconciled_job.stream}`, { headers: { cookie, origin: url } });
  await once(reconciled_ws, 'close');
  const attachment_form = new FormData();
  attachment_form.set('q', 'Review the attached material');
  for (const marker of ['alpha', 'bravo', 'charlie', 'delta']) attachment_form.append('files', new Blob([marker + 'x'.repeat(12000 - marker.length * 2) + marker], { type: 'text/plain' }), `${marker}.txt`);
  const attachment_request = await fetch(url + '/chat', { method: 'POST', headers: { cookie }, body: attachment_form });
  assert.equal(attachment_request.status, 202);
  const attachment_job = await attachment_request.json();
  const attachment_ws = new WebSocket(`ws://127.0.0.1:${port}${attachment_job.stream}`, { headers: { cookie, origin: url } });
  const attachment_events = [];
  attachment_ws.on('message', data => attachment_events.push(JSON.parse(String(data))));
  await once(attachment_ws, 'close');
  assert.ok(attachment_events.some(event => event.type === 'answer'));
  for (const marker of ['alpha', 'bravo', 'charlie', 'delta']) assert.equal(attachment_context.split(marker).length - 1, 2);
  assert.ok(attachment_context.length < 16500);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const semantic_port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  const semantic_url = `http://127.0.0.1:${semantic_port}`;
  const semantic_server = spawn(process.execPath, ['--import', speech_stub, join(root, 'next-server.mjs')], { cwd: dir, env: { ...process.env, APP_PORT: String(semantic_port), PUBLIC_APP_HOST: '', WEB_RESEARCH: 'off', LLM_PROVIDER: 'ollama', OLLAMA_BASE_URL: `http://127.0.0.1:${model_port}`, EMB_PROVIDER: 'ollama', OLLAMA_EMBED_MODEL: 'test-embedding' }, stdio: 'ignore' });
  const semantic_exit = once(semantic_server, 'exit');
  try {
    let ready;
    for (let i = 0; i < 1200 && !ready && semantic_server.exitCode === null; i++) {
      try { ready = await fetch(semantic_url + '/api/v1/providers'); } catch { await new Promise(resolve => setTimeout(resolve, 25)); }
    }
    assert.equal(ready?.status, 200);
    const form = new FormData();
    form.set('q', 'What is the brightest star?');
    form.set('file', new Blob(['cloud '.repeat(334) + 'Sirius is a bright star.'], { type: 'text/plain' }), 'sky.txt');
    const first_semantic = await fetch(semantic_url + '/chat', { method: 'POST', headers: { cookie }, body: form });
    assert.equal(first_semantic.status, 202);
    const semantic_job = await first_semantic.json();
    const socket = new WebSocket(`ws://127.0.0.1:${semantic_port}${semantic_job.stream}`, { headers: { cookie, origin: semantic_url } });
    await once(socket, 'close');
    assert.match(semantic_context, /Sirius is a bright star/);
    assert.equal(embedding_calls, 2);
    const followup = await fetch(semantic_url + '/chat', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'What is the brightest star?', chatId: semantic_job.chatId }) });
    assert.equal(followup.status, 202);
    const next_job = await followup.json();
    const next_socket = new WebSocket(`ws://127.0.0.1:${semantic_port}${next_job.stream}`, { headers: { cookie, origin: semantic_url } });
    await once(next_socket, 'close');
    assert.equal(embedding_calls, 3, 'follow-up should reuse the stored document vectors');
    const summary = new FormData();
    summary.set('q', 'Summarize this document');
    summary.set('file', new Blob(['sirius alpha'.padEnd(2000, ' ') + 'sirius bravo'.padEnd(2000, ' ') + 'sirius charlie'], { type: 'text/plain' }), 'long.txt');
    const summary_response = await fetch(semantic_url + '/chat', { method: 'POST', headers: { cookie }, body: summary });
    assert.equal(summary_response.status, 202);
    const summary_job = await summary_response.json();
    const summary_socket = new WebSocket(`ws://127.0.0.1:${semantic_port}${summary_job.stream}`, { headers: { cookie, origin: semantic_url } });
    await once(summary_socket, 'close');
    for (const marker of ['alpha', 'bravo', 'charlie']) assert.match(semantic_context, new RegExp(marker));
    const summary_followup = await fetch(semantic_url + '/chat', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'Summarize this document', chatId: summary_job.chatId }) });
    assert.equal(summary_followup.status, 202);
    const summary_followup_job = await summary_followup.json();
    const summary_followup_socket = new WebSocket(`ws://127.0.0.1:${semantic_port}${summary_followup_job.stream}`, { headers: { cookie, origin: semantic_url } });
    await once(summary_followup_socket, 'close');
    for (const marker of ['alpha', 'bravo', 'charlie']) assert.match(semantic_context, new RegExp(marker));
    assert.equal((await fetch(semantic_url + `/chats/${summary_job.chatId}`, { method: 'DELETE', headers: { cookie } })).status, 200);
    assert.equal((await fetch(semantic_url + `/chats/${semantic_job.chatId}`, { method: 'DELETE', headers: { cookie } })).status, 200);
    const saved = new DatabaseSync(join(dir, 'storage', 'chats.sqlite'));
    try { assert.equal(saved.prepare('select count(*) as n from embeddings where document = ?').get(semantic_job.documents[0].id).n, 0); }
    finally { saved.close(); }
  } finally {
    if (semantic_server.exitCode === null && semantic_server.signalCode === null) semantic_server.kill('SIGTERM');
    await semantic_exit;
  }
  const extra_attachment = () => {
    const form = new FormData(); form.set('q', 'More material'); form.set('chatId', attachment_job.chatId);
    form.append('files', new Blob(['x'.repeat(60000)], { type: 'text/plain' }), 'extra.txt'); return form;
  };
  const before_full = await (await fetch(url + `/chats/${attachment_job.chatId}`, { headers: { cookie } })).json();
  const full_chat = await fetch(url2 + '/chat', { method: 'POST', headers: { cookie }, body: extra_attachment() });
  assert.equal(full_chat.status, 409);
  assert.equal((await full_chat.json()).error, 'document storage full');
  const after_full = await (await fetch(url + `/chats/${attachment_job.chatId}`, { headers: { cookie } })).json();
  assert.equal(after_full.messages.length, before_full.messages.length);
  assert.equal(after_full.documents.length, 4);
  assert.equal((await fetch(url + `/chats/${attachment_job.chatId}/documents/${attachment_job.documents[0].id}`, { method: 'DELETE', headers: { cookie } })).status, 200);
  const with_space = await fetch(url2 + '/chat', { method: 'POST', headers: { cookie }, body: extra_attachment() });
  assert.equal(with_space.status, 202);
  const space_job = await with_space.json(), space_ws = new WebSocket(`ws://127.0.0.1:${port}${space_job.stream}`, { headers: { cookie, origin: url } });
  await once(space_ws, 'close');
  const bad_audio = new FormData();
  bad_audio.set('file', new Blob(['not audio'], { type: 'text/plain' }), 'bad.txt');
  assert.equal((await fetch(url + '/transcriber', { method: 'POST', headers: { cookie }, body: bad_audio })).status, 400);
  const bad_provider = new FormData();
  bad_provider.set('file', new Blob(['audio'], { type: 'audio/webm' }), 'voice.webm');
  bad_provider.set('provider', 'unknown');
  assert.equal((await fetch(url + '/transcriber', { method: 'POST', headers: { cookie }, body: bad_provider })).status, 400);
  const too_long_audio = new FormData();
  too_long_audio.set('provider', 'google'); too_long_audio.set('file', new Blob([wave(61)], { type: 'audio/wav' }), 'long.wav');
  const too_long = await fetch(url + '/transcriber', { method: 'POST', headers: { cookie }, body: too_long_audio });
  assert.equal(too_long.status, 400);
  assert.equal((await too_long.json()).error, 'google audio exceeds 60 seconds');
  for (const filename of ['voice.webm', 'invalid.webm']) {
    const form = new FormData(); form.set('file', new Blob(['audio'], { type: 'audio/webm' }), filename);
    const response = await fetch(url + '/transcriber', { method: 'POST', headers: { cookie }, body: form });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.ok(data.transcription.length > 50);
    if (filename === 'voice.webm') {
      assert.equal(data.studyMaterials.summary, 'A grounded summary');
      assert.equal(data.studyMaterialsTruncated, false);
      assert.equal(transcript_format.properties.studyGuide.type, 'object');
    } else {
      assert.equal(data.studyMaterialsError, 'unavailable');
      assert.equal(data.studyMaterials, undefined);
    }
  }
  const created = await fetch(url + '/flashcards', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ question: 'q', answer: 'a', tag: 't' }) });
  assert.equal(created.status, 200);
  const card = (await created.json()).flashcard;
  const other = await fetch(url + '/flashcards');
  const other_cookie = other.headers.get('set-cookie').split(';')[0];
  assert.deepEqual((await other.json()).flashcards, []);
  const podcast_id = randomUUID();
  const podcast_owner = createHash('sha256').update(cookie.slice(cookie.indexOf('=') + 1)).digest('hex');
  const podcast_file_db = new DatabaseSync(join(dir, 'storage', 'podcasts.sqlite'));
  podcast_file_db.prepare('insert into podcasts values (?, ?, ?, ?)').run(podcast_id, podcast_owner, audio, Date.now());
  podcast_file_db.close();
  const podcast_path = `/podcast/download/${podcast_id}/podcast.mp3`;
  const podcast_file = await fetch(url2 + podcast_path, { headers: { cookie } });
  assert.equal(podcast_file.status, 200);
  assert.equal(Buffer.from(await podcast_file.arrayBuffer()).length, audio.length);
  assert.equal((await fetch(url2 + podcast_path, { headers: { cookie: other_cookie } })).status, 404);

  await fetch(url + '/flashcards/' + card.id, { method: 'DELETE', headers: { cookie: other_cookie } });
  assert.equal((await (await fetch(url + '/flashcards', { headers: { cookie } })).json()).flashcards.length, 1);
  assert.equal((await fetch(url + '/flashcards', { headers: { cookie, origin: 'https://evil.example' } })).status, 403);
  const quota_session = await fetch(url + '/flashcards');
  const quota_cookie = quota_session.headers.get('set-cookie').split(';')[0];
  const quota_owner = createHash('sha256').update(quota_cookie.slice(quota_cookie.indexOf('=') + 1)).digest('hex');
  const cards_db = new DatabaseSync(join(dir, 'storage', 'flashcards.sqlite'));
  cards_db.exec('begin immediate');
  try {
    const insert = cards_db.prepare('insert into flashcards (owner, id, question, answer, tag, created) values (?, ?, ?, ?, ?, ?)');
    for (let i = 0; i < 999; i++) insert.run(quota_owner, randomUUID(), 'q', 'a', 'tag', Date.now());
    cards_db.exec('commit');
  } catch (err) { cards_db.exec('rollback'); throw err; }
  const quota_request = { method: 'POST', headers: { cookie: quota_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ question: 'q', answer: 'a', tag: 'tag' }) };
  const card_attempts = await Promise.all([fetch(url + '/flashcards', quota_request), fetch(url2 + '/flashcards', quota_request)]);
  assert.deepEqual(card_attempts.map(res => res.status).sort(), [200, 429]);
  assert.equal(Number(cards_db.prepare('select count(*) as n from flashcards where owner = ?').get(quota_owner).n), 1000);
  cards_db.close();

  assert.equal((await fetch(url + '/api/v1/keys')).status, 403);
  const listed = await fetch(url + '/api/v1/providers');
  assert.equal(listed.status, 200);
  assert.ok((await listed.json()).data.some(item => item.provider === 'openai' && item.meta.type === 'text'));
  const legacy_cookie = `fubelt.ss=${token}`;
  assert.equal((await (await fetch(url + '/api/v1/chats', { headers: { cookie: legacy_cookie } })).json()).data[0].id, 'old');
  assert.equal((await fetch(url + '/api/v1/chats/unowned', { headers: { cookie: legacy_cookie } })).status, 404);
  const chat = await fetch(url + '/api/v1/chats', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'private' }) });
  assert.equal(chat.status, 200);
  const chat_id = (await chat.json()).data.id;
  assert.equal((await fetch(url + '/api/v1/chats/' + chat_id, { headers: { cookie: other_cookie } })).status, 404);
  const api_quota_db = new DatabaseSync(join(dir, 'storage', 'api-chats.sqlite'));
  api_quota_db.exec('begin immediate');
  try {
    const insert = api_quota_db.prepare('insert into chats (id, owner, data) values (?, ?, ?)');
    for (let i = 0; i < 999; i++) insert.run(randomUUID(), quota_owner, '{}');
    api_quota_db.exec('commit');
  } catch (err) { api_quota_db.exec('rollback'); throw err; }
  const api_quota_request = { method: 'POST', headers: { cookie: quota_cookie, 'content-type': 'application/json' }, body: '{}' };
  const api_attempts = await Promise.all([fetch(url + '/api/v1/chats', api_quota_request), fetch(url2 + '/api/v1/chats', api_quota_request)]);
  assert.deepEqual(api_attempts.map(res => res.status).sort(), [200, 429]);
  assert.equal(Number(api_quota_db.prepare('select count(*) as n from chats where owner = ?').get(quota_owner).n), 1000);
  api_quota_db.close();
  const form = new FormData();
  form.set('q', 'question');
  form.set('mode', 'Explain'); form.set('length', 'Short');
  form.set('file', new Blob(['question reference text'], { type: 'text/plain' }), 'notes.txt');
  const started = await fetch(url + '/chat', { method: 'POST', headers: { cookie }, body: form });
  assert.equal(started.status, 202);
  const generation = await started.json(), stream = generation.stream;
  const duplicate = await fetch(url2 + '/chat', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'second', chatId: generation.chatId }) });
  assert.equal(duplicate.status, 429);
  const ws = new WebSocket(`ws://127.0.0.1:${port2}${stream}`, { headers: { cookie, origin: url2 } });
  const events = [];
  ws.on('message', data => events.push(JSON.parse(String(data))));
  const closed = await once(ws, 'close');
  assert.ok(chat_style.includes('Explain the reasoning step by step.') && chat_style.includes('Keep the lesson brief.'));
  assert.ok(events.some(event => event.type === 'answer' && JSON.parse(event.answer).title === 'A topic'), JSON.stringify({ events, closed: [closed[0], String(closed[1])] }));
  assert.ok(events.some(event => event.type === 'done'));
  const limit_session = await fetch(url + '/chats');
  const limit_cookie = limit_session.headers.get('set-cookie').split(';')[0];
  const limit_token = limit_cookie.slice(limit_cookie.indexOf('=') + 1);
  const limit_owner = createHash('sha256').update(limit_token).digest('hex');
  const chat_db = new DatabaseSync(join(dir, 'storage', 'chats.sqlite'));
  const existing_id = randomUUID();
  chat_db.exec('begin immediate');
  try {
    const insert_chat = chat_db.prepare('insert into chats (id, owner, title, at) values (?, ?, ?, ?)');
    insert_chat.run(existing_id, limit_owner, 'existing', Date.now());
    for (let i = 1; i < 999; i++) insert_chat.run(randomUUID(), limit_owner, 'seed', Date.now());
    const insert_message = chat_db.prepare('insert into messages (chat, role, content, at) values (?, ?, ?, ?)');
    const long_answer = JSON.stringify({ title: 'Previous lesson', introduction: 'Introduction', sections: [{ heading: 'Details', blocks: Array.from({ length: 3 }, () => ({ type: 'paragraph', text: '🌱'.repeat(2000) })) }], terms: [], questions: [] });
    for (let i = 0; i < 998; i++) insert_message.run(existing_id, i % 2 ? 'assistant' : 'user', i >= 978 && i % 2 ? long_answer : 'earlier message', Date.now());
    chat_db.exec('commit');
  } catch (err) { chat_db.exec('rollback'); throw err; }
  const new_chat = { method: 'POST', headers: { cookie: limit_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'Limit test' }) };
  const attempts = await Promise.all([fetch(url + '/chat', new_chat), fetch(url2 + '/chat', new_chat)]);
  assert.deepEqual(attempts.map(res => res.status).sort(), [202, 429]);
  const accepted = await attempts.find(res => res.status === 202).json();
  const accepted_ws = new WebSocket(`ws://127.0.0.1:${port2}${accepted.stream}`, { headers: { cookie: limit_cookie, origin: url2 } });
  await once(accepted_ws, 'close');
  assert.equal(Number(chat_db.prepare('select count(*) as n from chats where owner = ?').get(limit_owner).n), 1000);
  const all_sessions = (await (await fetch(url + '/chats', { headers: { cookie: limit_cookie } })).json()).chats;
  assert.equal(all_sessions.length, 1000);
  assert.ok(all_sessions.some(item => item.id === existing_id));
  assert.ok(!(await (await fetch(url + '/chats', { headers: { cookie: other_cookie } })).json()).chats.some(item => item.id === existing_id));
  const last_turn = await fetch(url + '/chat', { method: 'POST', headers: { cookie: limit_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'Last turn', chatId: existing_id }) });
  assert.equal(last_turn.status, 202);
  const last_job = await last_turn.json();
  const last_ws = new WebSocket(`ws://127.0.0.1:${port2}${last_job.stream}`, { headers: { cookie: limit_cookie, origin: url2 } });
  await once(last_ws, 'close');
  assert.equal(Number(chat_db.prepare('select count(*) as n from messages where chat = ?').get(existing_id).n), 1000);
  const first_history = await (await fetch(url + '/chats/' + existing_id, { headers: { cookie: limit_cookie } })).json();
  assert.equal(first_history.messages.length, 20);
  assert.equal(first_history.messages.at(-2).content, 'Last turn');
  assert.equal(first_history.before, Number(chat_db.prepare('select seq from messages where chat = ? order by seq desc limit 1 offset 19').get(existing_id).seq));
  const earlier = await (await fetch(url + `/chats/${existing_id}?before=${first_history.before}`, { headers: { cookie: limit_cookie } })).json();
  assert.equal(earlier.messages.length, 20);
  assert.equal(earlier.before, Number(chat_db.prepare('select seq from messages where chat = ? order by seq desc limit 1 offset 39').get(existing_id).seq));
  assert.equal((await fetch(url + `/chats/${existing_id}?before=-1`, { headers: { cookie: limit_cookie } })).status, 400);
  assert.equal((await fetch(url + `/chats/${existing_id}?before=${first_history.before}`, { headers: { cookie: other_cookie } })).status, 404);
  const history = recent_history.slice(1, -1);
  assert.ok(history.length < 20);
  assert.ok(history.reduce((sum, item) => sum + item.content.length, 0) <= 24000);
  assert.ok(history.some(item => item.content.startsWith('Previous lesson')));
  assert.ok(history.some(item => item.content.endsWith('[Previous answer truncated]')));
  assert.equal(history[0].role, 'user');
  const boundary = model_history([{ role: 'user', content: 'x'.repeat(10000) }, { role: 'assistant', content: 'y'.repeat(8000) }, { role: 'user', content: 'z'.repeat(10000) }]);
  assert.deepEqual(boundary.map(item => item.role), ['user']);
  const lesson_history = model_history([{ role: 'user', content: 'Explain bonding' }, { role: 'assistant', content: JSON.stringify({ title: 'Bonding', introduction: 'Introduction', sections: [{ heading: 'Details', blocks: Array.from({ length: 3 }, () => ({ type: 'paragraph', text: 'x'.repeat(4000) })) }], terms: ['valence'], questions: [{ question: 'Why bond?', answer: 'Lower energy.' }] }) }]);
  assert.match(lesson_history[1].content, /Important terms: valence/);
  assert.match(lesson_history[1].content, /Recall question: Why bond\?\nAnswer: Lower energy\./);
  assert.ok(lesson_history[1].content.length <= 8000);
  assert.ok(history.every(item => !/\p{Surrogate}/u.test(item.content)));
  assert.equal((await fetch(url2 + '/chat', { method: 'POST', headers: { cookie: limit_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'Too many', chatId: existing_id }) })).status, 429);
  assert.equal(Number(chat_db.prepare('select count(*) as n from messages where chat = ?').get(existing_id).n), 1000);
  chat_db.close();
  const failed_session = await fetch(url + '/chats');
  const failed_cookie = failed_session.headers.get('set-cookie').split(';')[0];
  const failed_owner = createHash('sha256').update(failed_cookie.slice(failed_cookie.indexOf('=') + 1)).digest('hex');
  const failure_db = new DatabaseSync(join(dir, 'storage', 'chats.sqlite'));
  failure_db.exec("create trigger test_document_failure before insert on documents when new.filename = 'failure.txt' begin select raise(abort, 'test failure'); end");
  try {
    const failure_form = new FormData(); failure_form.set('q', 'Test failed insertion'); failure_form.append('files', new Blob(['source'], { type: 'text/plain' }), 'failure.txt');
    assert.equal((await fetch(url + '/chat', { method: 'POST', headers: { cookie: failed_cookie }, body: failure_form })).status, 500);
    assert.equal(Number(failure_db.prepare('select count(*) as n from chats where owner = ?').get(failed_owner).n), 0);
  } finally { failure_db.exec('drop trigger test_document_failure'); failure_db.close(); }
  const structured_res = await fetch(url + '/chat', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'structured topic' }) });
  assert.equal(structured_res.status, 202);
  const structured_job = await structured_res.json();
  const structured_ws = new WebSocket(`ws://127.0.0.1:${port2}${structured_job.stream}`, { headers: { cookie, origin: url2 } });
  const structured_events = [];
  structured_ws.on('message', data => structured_events.push(JSON.parse(String(data))));
  await once(structured_ws, 'close');
  assert.equal(structured_events.find(event => event.type === 'answer')?.structured.sections[0].heading, 'How it works');
  const saved = await (await fetch(url + '/chats/' + structured_job.chatId, { headers: { cookie } })).json();
  assert.equal(JSON.parse(saved.messages[1].content).questions[0].answer, 'Because.');
  assert.equal((await fetch(url2 + '/chats/' + structured_job.chatId, { headers: { cookie: other_cookie } })).status, 404);
  assert.equal((await fetch(url2 + '/chat', { method: 'POST', headers: { cookie: other_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'foreign', chatId: structured_job.chatId }) })).status, 404);
  assert.ok(!(await (await fetch(url2 + '/chats', { headers: { cookie: other_cookie } })).json()).chats.some(item => item.id === structured_job.chatId));
  assert.equal(JSON.parse(saved.messages[1].content).sections[0].blocks[1].type, 'table');
  assert.equal(parse_answer(JSON.stringify({ title: 'x', introduction: 'x', sections: [{ heading: 'x', blocks: [{ type: 'table', columns: ['a', 'b'], rows: [['a']] }] }], terms: [], questions: [] }), false), null);
  assert.equal(parse_answer(JSON.stringify({ title: 'old', summary: 'summary', sections: [{ heading: 'heading', paragraphs: ['text'], key_points: [] }], questions: [] })).sections[0].blocks[0].text, 'text');
  const invalid_res = await fetch(url + '/chat', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'invalid structured topic' }) });
  const invalid_job = await invalid_res.json();
  const invalid_ws = new WebSocket(`ws://127.0.0.1:${port2}${invalid_job.stream}`, { headers: { cookie, origin: url2 } });
  const invalid_events = [];
  invalid_ws.on('message', data => invalid_events.push(JSON.parse(String(data))));
  await once(invalid_ws, 'close');
  assert.ok(invalid_events.some(event => event.type === 'error'));
  assert.ok(!invalid_events.some(event => event.type === 'answer'));
  assert.equal((await (await fetch(url + '/chats/' + invalid_job.chatId, { headers: { cookie } })).json()).messages.length, 1);
  const retry_res = await fetch(url + '/chat', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'retry structured topic' }) });
  const retry_job = await retry_res.json();
  const retry_ws = new WebSocket(`ws://127.0.0.1:${port2}${retry_job.stream}`, { headers: { cookie, origin: url2 } });
  const retry_events = [];
  retry_ws.on('message', data => retry_events.push(JSON.parse(String(data))));
  await once(retry_ws, 'close');
  assert.equal(retry_count, 2);
  assert.ok(retry_events.some(event => event.type === 'answer' && event.structured.title === 'A topic'));
  const retry_saved = await (await fetch(url + '/chats/' + retry_job.chatId, { headers: { cookie } })).json();
  assert.equal(retry_saved.messages.length, 2);
  assert.equal(JSON.parse(retry_saved.messages[1].content).title, 'A topic');
  const foreign = new WebSocket(`ws://127.0.0.1:${port2}${stream}`, { headers: { cookie: other_cookie, origin: url2 } });
  await assert.rejects(once(foreign, 'open'));
  const map_req = await fetch(url + '/mindmap', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'Bonding' }) });
  assert.equal(map_req.status, 200);
  const map = (await map_req.json()).map;
  assert.equal(map.branches.length, 3);
  assert.equal(map.branches[0].title, 'Ionic');
  assert.equal(map_format.properties.branches.type, 'array');
  assert.equal((await fetch(url + '/mindmap', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'invalid map' }) })).status, 502);
  assert.equal((await fetch(url + '/mindmap', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'Bonding' }) })).status, 401);
  assert.equal((await fetch(url + '/mindmap', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ topic: '' }) })).status, 400);
  const quiz = await fetch(url + '/quiz', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'quiz topic' }) });
  assert.equal(quiz.status, 202);
  const quiz_stream = (await quiz.json()).stream;
  const quiz_ws = new WebSocket(`ws://127.0.0.1:${port2}${quiz_stream}`, { headers: { cookie, origin: url2 } });
  const quiz_events = [];
  quiz_ws.on('message', data => quiz_events.push(JSON.parse(String(data))));
  await once(quiz_ws, 'close');
  assert.equal(quiz_events.find(event => event.type === 'quiz')?.quiz.length, 5);
  assert.equal(formats.get('create exactly five').properties.items.type, 'array');
  const failed_jobs = new DatabaseSync(join(dir, 'storage', 'jobs.sqlite'));
  failed_jobs.exec('pragma busy_timeout = 5000');
  try {
    failed_jobs.exec("create trigger reject_quiz_event before update of events on jobs when new.kind = 'quiz' begin select raise(abort, 'test event failure'); end");
    const failed = await fetch(url + '/quiz', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'quiz topic' }) });
    assert.equal(failed.status, 202);
    const failed_id = (await failed.json()).quizId;
    assert.ok(failed_id);
    const lookup = failed_jobs.prepare('select active from jobs where id = ?');
    for (let i = 0; i < 100 && lookup.get(failed_id)?.active; i++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(lookup.get(failed_id)?.active, 0);
    assert.equal((await fetch(url + '/flashcards', { headers: { cookie } })).status, 200);
    failed_jobs.exec('drop trigger reject_quiz_event');
    failed_jobs.exec("create trigger reject_quiz_finish before update of active on jobs when new.kind = 'quiz' begin select raise(abort, 'test finish failure'); end");
    const unfinished = await fetch(url + '/quiz', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'quiz topic' }) });
    assert.equal(unfinished.status, 202);
    const unfinished_id = (await unfinished.json()).quizId;
    const events = failed_jobs.prepare('select active, events from jobs where id = ?');
    for (let i = 0; i < 100 && !JSON.parse(events.get(unfinished_id).events).some(event => event.type === 'done'); i++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.ok(JSON.parse(events.get(unfinished_id).events).some(event => event.type === 'done'));
    assert.equal((await fetch(url + '/flashcards', { headers: { cookie } })).status, 200);
    assert.equal(events.get(unfinished_id).active, 1);
    failed_jobs.exec('drop trigger reject_quiz_finish');
    for (let i = 0; i < 200 && events.get(unfinished_id).active; i++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(events.get(unfinished_id).active, 0, 'job should finish when the database accepts writes again');
  } finally { failed_jobs.exec('drop trigger if exists reject_quiz_event; drop trigger if exists reject_quiz_finish'); failed_jobs.close(); }
  const large_exam = join(dir, 'modules', 'large.yml'), linked_exam = join(dir, 'modules', 'linked.yml'), outside_exam = join(dir, 'outside.yml');
  writeFileSync(large_exam, 'x'.repeat(262145));
  writeFileSync(outside_exam, 'id: linked\nname: Linked\nsections:\n  - id: basics\n    title: Basics\n    gen:\n      type: mcq\n      count: 5\n      prompt: test topic\n');
  symlinkSync(outside_exam, linked_exam);
  try {
    const exams = await (await fetch(url + '/exams', { headers: { cookie } })).json();
    assert.ok(exams.exams.some(exam => exam.id === 'sample'));
    assert.ok(exams.exams.some(exam => exam.id === 'chemical-bonding'));
    assert.ok(!exams.exams.some(exam => exam.id === 'linked' || exam.id === 'large'));
  } finally { rmSync(large_exam); rmSync(linked_exam); rmSync(outside_exam); }
  const override = join(dir, 'modules', 'chemical-bonding.yml');
  writeFileSync(override, 'id: chemical-bonding\nname: Custom bonding\nsections:\n  - id: custom\n    title: Custom\n    gen:\n      type: mcq\n      count: 5\n      prompt: custom topic\n');
  assert.equal((await (await fetch(url + '/exams', { headers: { cookie } })).json()).exams.find(exam => exam.id === 'chemical-bonding').name, 'Custom bonding');
  rmSync(override);
  assert.equal((await (await fetch(url + '/exams', { headers: { cookie } })).json()).exams.find(exam => exam.id === 'chemical-bonding').name, 'Chemical bonding');

  const exam_req = await fetch(url + '/exam', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ examId: 'sample' }) });
  assert.equal(exam_req.status, 202);
  const exam_stream = (await exam_req.json()).stream;
  const exam_ws = new WebSocket(`ws://127.0.0.1:${port2}${exam_stream}`, { headers: { cookie, origin: url2 } });
  const exam_events = [];
  exam_ws.on('message', data => exam_events.push(JSON.parse(String(data))));
  await once(exam_ws, 'close');
  const exam_chunk = exam_events.find(event => event.type === 'exam.chunk');
  assert.equal(JSON.parse(exam_chunk.data).payload.sections[0].items.length, 5);
  assert.equal(formats.get('create 5 distinct').properties.items.type, 'array');
  const retry_exam_file = join(dir, 'modules', 'retry-exam.yml');
  writeFileSync(retry_exam_file, 'id: retry-exam\nname: Retry\nsections:\n  - id: basics\n    title: Basics\n    gen:\n      type: mcq\n      count: 5\n      prompt: retry exam\n');
  try {
    const retry_exam = await fetch(url + '/exam', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ examId: 'retry-exam' }) });
    assert.equal(retry_exam.status, 202);
    const retry_socket = new WebSocket(`ws://127.0.0.1:${port2}${(await retry_exam.json()).stream}`, { headers: { cookie, origin: url2 } });
    const retry_events = [];
    retry_socket.on('message', data => retry_events.push(JSON.parse(String(data))));
    await once(retry_socket, 'close');
    assert.equal(exam_retry_count, 2);
    assert.ok(retry_events.some(event => event.type === 'exam.done'));
    assert.ok(!retry_events.some(event => event.type === 'error'));
    writeFileSync(retry_exam_file, 'id: retry-exam\nname: Retry\nsections:\n  - id: basics\n    title: Basics\n    gen:\n      type: mcq\n      count: 5\n      prompt: fail exam\n');
    const failed_exam = await fetch(url + '/exam', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ examId: 'retry-exam' }) });
    assert.equal(failed_exam.status, 202);
    const failed_socket = new WebSocket(`ws://127.0.0.1:${port2}${(await failed_exam.json()).stream}`, { headers: { cookie, origin: url2 } });
    const failed_events = [];
    failed_socket.on('message', data => failed_events.push(JSON.parse(String(data))));
    await once(failed_socket, 'close');
    assert.equal(exam_fail_count, 2);
    assert.ok(failed_events.some(event => event.type === 'error'));
    assert.ok(!failed_events.some(event => event.type === 'exam.done'));
  } finally { rmSync(retry_exam_file); }
  const foreign_exam = new WebSocket(`ws://127.0.0.1:${port2}${exam_stream}`, { headers: { cookie: other_cookie, origin: url2 } });
  await assert.rejects(once(foreign_exam, 'open'));
  assert.equal((await fetch(url + '/exam', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ examId: '../sample' }) })).status, 400);
  const debate_res = await fetch(url + '/debate/start', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'A topic', position: 'for' }) });
  assert.equal(debate_res.status, 200);
  const debate = await debate_res.json();
  assert.equal((await fetch(url2 + '/debate/' + debate.debateId, { headers: { cookie: other_cookie } })).status, 404);
  const debate_ws = new WebSocket(`ws://127.0.0.1:${port2}${debate.stream}`, { headers: { cookie, origin: url2 } });
  const debate_complete = new Promise(resolve => debate_ws.on('message', raw => { const event = JSON.parse(String(raw)); if (event.type === 'ai_complete') resolve(event); }));
  await once(debate_ws, 'open');
  const argument = { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ argument: 'My case' }) };
  assert.equal((await fetch(url + `/debate/${debate.debateId}/argue`, argument)).status, 202);
  assert.equal((await fetch(url2 + `/debate/${debate.debateId}/argue`, argument)).status, 429);
  assert.equal((await Promise.race([debate_complete, new Promise((_, reject) => setTimeout(() => reject(new Error('debate timeout')), 3000))])).content, 'answer');
  const debate_state = await (await fetch(url + '/debate/' + debate.debateId, { headers: { cookie } })).json();
  assert.equal(debate_state.session.messages.length, 2);
  debate_ws.close();
  const judge_ws = new WebSocket(`ws://127.0.0.1:${port2}/ws/debate/analyze?debateId=${debate.debateId}`, { headers: { cookie, origin: url2 } });
  const judged = new Promise(resolve => judge_ws.on('message', raw => { const event = JSON.parse(String(raw)); if (event.type === 'complete') resolve(event); }));
  await once(judge_ws, 'open');
  assert.equal((await fetch(url + `/debate/${debate.debateId}/analyze`, { method: 'POST', headers: { cookie } })).status, 202);
  const verdict = await Promise.race([judged, new Promise((_, reject) => setTimeout(() => reject(new Error('analysis timeout')), 3000))]);
  assert.equal(verdict.analysis.winner, 'draw');
  assert.equal(formats.get('judge the debate').properties.winner.type, 'string');
  const reopened = await (await fetch(url2 + `/debate/${debate.debateId}`, { headers: { cookie } })).json();
  assert.deepEqual(reopened.session.analysis, verdict.analysis);
  assert.equal(reopened.session.status, 'completed');
  assert.equal((await fetch(url2 + `/debate/${debate.debateId}`, { headers: { cookie: other_cookie } })).status, 404);
  judge_ws.close();
  const conceded = await (await fetch(url + '/debate/start', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'Concession topic', position: 'for' }) })).json();
  const concede_ws = new WebSocket(`ws://127.0.0.1:${port2}${conceded.stream}`, { headers: { cookie, origin: url2 } });
  const concession = new Promise(resolve => concede_ws.on('message', raw => { const event = JSON.parse(String(raw)); if (event.type === 'ai_concede') resolve(event); }));
  await once(concede_ws, 'open');
  assert.equal((await fetch(url + `/debate/${conceded.debateId}/argue`, argument)).status, 202);
  assert.equal((await Promise.race([concession, new Promise((_, reject) => setTimeout(() => reject(new Error('concession timeout')), 3000))])).reason, 'Your evidence is convincing.');
  const conceded_state = await (await fetch(url2 + `/debate/${conceded.debateId}`, { headers: { cookie } })).json();
  assert.equal(conceded_state.session.messages.at(-1).content, 'Your evidence is convincing.');
  assert.equal(conceded_state.session.status, 'ai_conceded');
  concede_ws.close();
  assert.equal((await fetch(url2 + `/debate/${conceded.debateId}`, { method: 'DELETE', headers: { cookie: other_cookie } })).status, 404);
  assert.equal((await fetch(url2 + `/debate/${conceded.debateId}`, { method: 'DELETE', headers: { cookie } })).status, 200);
  assert.equal((await fetch(url + `/debate/${conceded.debateId}`, { headers: { cookie } })).status, 404);
  const debates_db = new DatabaseSync(join(dir, 'storage', 'debates.sqlite'));
  assert.equal(Number(debates_db.prepare('select count(*) as n from debate_events where debate = ?').get(conceded.debateId).n), 0);
  try {
    debates_db.exec('pragma busy_timeout = 5000');
    const quota_cookie = (await fetch(url + '/debates')).headers.get('set-cookie').split(';')[0];
    const debate_owner = createHash('sha256').update(quota_cookie.slice(quota_cookie.indexOf('=') + 1)).digest('hex');
    const ids = Array.from({ length: 1001 }, () => randomUUID()), created = Date.now();
    const insert = debates_db.prepare('insert into debates values (?, ?, ?, ?)');
    debates_db.exec('begin');
    try {
      for (const id of ids) insert.run(id, debate_owner, JSON.stringify({ id, topic: 'Saved debate', position: 'for', messages: [], createdAt: created, status: 'active' }), created);
      debates_db.exec('commit');
    } catch (err) { debates_db.exec('rollback'); throw err; }
    const first_page = await (await fetch(url + '/debates', { headers: { cookie: quota_cookie } })).json();
    assert.equal(first_page.debates.length, 1000);
    assert.ok(first_page.next);
    const last_page = await (await fetch(url2 + `/debates?before=${encodeURIComponent(first_page.next)}`, { headers: { cookie: quota_cookie } })).json();
    assert.equal(last_page.debates.length, 1);
    assert.equal(last_page.next, null);
    assert.equal(new Set([...first_page.debates, ...last_page.debates].map(item => item.id)).size, 1001);
    assert.equal((await fetch(url + '/debates?before=invalid', { headers: { cookie: quota_cookie } })).status, 400);
    assert.equal((await fetch(url + `/debate/${ids[0]}`, { method: 'DELETE', headers: { cookie: other_cookie } })).status, 404);
    const start = { method: 'POST', headers: { cookie: quota_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'New debate', position: 'for' }) };
    assert.equal((await fetch(url + '/debate/start', start)).status, 409);
    for (const id of ids.slice(0, 2)) assert.equal((await fetch(url + `/debate/${id}`, { method: 'DELETE', headers: { cookie: quota_cookie } })).status, 200);
    const starts = await Promise.all([fetch(url + '/debate/start', start), fetch(url2 + '/debate/start', start)]);
    assert.deepEqual(starts.map(response => response.status).sort(), [200, 409]);
    assert.equal(Number(debates_db.prepare('select count(*) as n from debates where owner = ?').get(debate_owner).n), 1000);
  } finally { debates_db.close(); }
  const note_req = await fetch(url + '/smartnotes', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ notes: 'private notes', theme: 'forest', illustrations: true }) });
  assert.equal(note_req.status, 202);
  const note = await note_req.json();
  const note_ws = new WebSocket(`ws://127.0.0.1:${port2}${note.stream}`, { headers: { cookie, origin: url2 } });
  const note_events = [];
  note_ws.on('message', data => note_events.push(JSON.parse(String(data))));
  await once(note_ws, 'close');
  assert.equal(formats.get('create detailed Cornell-style').properties.questions.type, 'array');
  const note_file = note_events.find(event => event.type === 'file')?.file;
  assert.ok(note_file, JSON.stringify(note_events));
  assert.ok(image_calls > 0, 'smartnotes should request the cover illustration');
  const note_pdf = await fetch(url + note_file, { headers: { cookie } });
  assert.equal(note_pdf.status, 200);
  const pdf_bytes = Buffer.from(await note_pdf.arrayBuffer());
  assert.equal(pdf_bytes.subarray(0, 5).toString(), '%PDF-');
  assert.match(pdf_bytes.toString('latin1'), /\/Subtype \/Image/);
  const parser = new PDFParse({ data: pdf_bytes, isEvalSupported: false, useSystemFonts: false });
  try { const text = (await parser.getText()).text; assert.match(text, /Café κόσμος ∑/); } finally { await parser.destroy(); }
  assert.equal((await fetch(url + note_file, { headers: { cookie: other_cookie } })).status, 404);
  assert.ok((await (await fetch(url + '/smartnotes', { headers: { cookie } })).json()).files.some(file => note_file.includes(file.id)));
  assert.ok(!(await (await fetch(url + '/smartnotes', { headers: { cookie: other_cookie } })).json()).files.some(file => note_file.includes(file.id)));
  assert.equal((await fetch(url + note_file, { method: 'DELETE', headers: { cookie: other_cookie } })).status, 404);
  assert.equal((await fetch(url + note_file, { method: 'DELETE', headers: { cookie } })).status, 200);
  assert.equal((await fetch(url + note_file, { headers: { cookie } })).status, 404);
  const saved_podcast_id = randomUUID(), saved_podcast_file = `/podcast/download/${saved_podcast_id}/podcast.mp3`;
  const saved_podcasts = new DatabaseSync(join(dir, 'storage', 'podcasts.sqlite'));
  saved_podcasts.prepare('insert into podcasts values (?, ?, ?, ?)').run(saved_podcast_id, createHash('sha256').update(cookie.slice(cookie.indexOf('=') + 1)).digest('hex'), Buffer.from('audio'), Date.now());
  saved_podcasts.close();
  assert.ok((await (await fetch(url + '/podcast', { headers: { cookie } })).json()).files.some(file => file.id === saved_podcast_id));
  assert.equal((await fetch(url + saved_podcast_file, { method: 'DELETE', headers: { cookie: other_cookie } })).status, 404);
  assert.equal((await fetch(url + saved_podcast_file, { method: 'DELETE', headers: { cookie } })).status, 200);
  assert.equal((await fetch(url + saved_podcast_file, { headers: { cookie } })).status, 404);
  const quota_notes = new DatabaseSync(join(dir, 'storage', 'smartnotes.sqlite'));
  const quota_podcasts = new DatabaseSync(join(dir, 'storage', 'podcasts.sqlite'));
  const note_ids = Array.from({ length: 101 }, () => randomUUID()), podcast_ids = Array.from({ length: 101 }, () => randomUUID());
  try {
    quota_notes.exec('pragma busy_timeout = 5000'); quota_podcasts.exec('pragma busy_timeout = 5000');
    const add_note = quota_notes.prepare('insert into notes values (?, ?, ?, ?)'), add_podcast = quota_podcasts.prepare('insert into podcasts values (?, ?, ?, ?)');
    const created = Date.now();
    for (const id of note_ids) add_note.run(id, quota_owner, Buffer.from('x'), created);
    for (const id of podcast_ids) add_podcast.run(id, quota_owner, Buffer.from('x'), created);
    for (const path of ['/smartnotes', '/podcast']) {
      const first_page = await (await fetch(url + path, { headers: { cookie: quota_cookie } })).json();
      assert.equal(first_page.files.length, 100);
      assert.ok(first_page.next);
      const last_page = await (await fetch(url + `${path}?after=${encodeURIComponent(first_page.next)}`, { headers: { cookie: quota_cookie } })).json();
      assert.equal(last_page.files.length, 1);
      assert.equal(last_page.next, null);
      assert.equal(new Set([...first_page.files, ...last_page.files].map(file => file.id)).size, 101);
      assert.equal((await fetch(url + `${path}?after=bad`, { headers: { cookie: quota_cookie } })).status, 400);
      assert.equal((await (await fetch(url + `${path}?after=${encodeURIComponent(first_page.next)}`, { headers: { cookie: other_cookie } })).json()).files.length, 0);
    }
    const note_options = { method: 'POST', headers: { cookie: quota_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ notes: 'quota test' }) };
    const podcast_options = { method: 'POST', headers: { cookie: quota_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'quota test' }) };
    assert.equal((await fetch(url + '/smartnotes', note_options)).status, 409);
    assert.equal((await fetch(url2 + '/podcast', podcast_options)).status, 409);
    assert.equal((await fetch(url + `/storage/smartnotes/${note_ids[0]}.pdf`, { method: 'DELETE', headers: { cookie: quota_cookie } })).status, 200);
    assert.equal((await fetch(url + `/storage/smartnotes/${note_ids[1]}.pdf`, { method: 'DELETE', headers: { cookie: quota_cookie } })).status, 200);
    assert.equal((await fetch(url + `/podcast/download/${podcast_ids[0]}/podcast.mp3`, { method: 'DELETE', headers: { cookie: quota_cookie } })).status, 200);
    assert.equal((await (await fetch(url + '/podcast', { headers: { cookie: quota_cookie } })).json()).files.length, 100);
    const recovered = await fetch(url + '/smartnotes', note_options);
    assert.equal(recovered.status, 202);
    const recovered_job = await recovered.json();
    const recovered_ws = new WebSocket(`ws://127.0.0.1:${port2}${recovered_job.stream}`, { headers: { cookie: quota_cookie, origin: url2 } });
    const recovered_events = [];
    recovered_ws.on('message', raw => recovered_events.push(JSON.parse(String(raw))));
    await once(recovered_ws, 'close');
    assert.ok(recovered_events.some(event => event.type === 'file'));
  } finally { quota_notes.close(); quota_podcasts.close(); }
  assert.equal((await fetch(url + '/smartnotes', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ filePath: '/etc/passwd' }) })).status, 400);
  assert.equal((await fetch(url + '/smartnotes', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ notes: 'x', theme: 'neon' }) })).status, 400);
  assert.equal((await fetch(url + '/smartnotes', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ notes: 'x', illustrations: 'yes' }) })).status, 400);
  const unsupported_req = await fetch(url + '/smartnotes', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ notes: 'unsupported test' }) });
  const unsupported_job = await unsupported_req.json();
  const unsupported_ws = new WebSocket(`ws://127.0.0.1:${port2}${unsupported_job.stream}`, { headers: { cookie, origin: url2 } });
  const unsupported_events = [];
  unsupported_ws.on('message', data => unsupported_events.push(JSON.parse(String(data))));
  await once(unsupported_ws, 'close');
  assert.ok(unsupported_events.some(event => event.type === 'error' && event.error === 'unsupported characters'));
  assert.ok(!unsupported_events.some(event => event.type === 'file'));

  const started_companion = new Promise(resolve => { companion_started = resolve; });
  const companion_request = { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ question: 'What is this?', documentText: 'A document.' }) };
  const companion_response = fetch(url + '/api/companion/ask', companion_request);
  await started_companion;
  assert.equal((await fetch(url2 + '/api/companion/ask', companion_request)).status, 429);
  const legacy_dir = join(dir, 'old-jobs');
  mkdirSync(join(legacy_dir, 'storage'), { recursive: true });
  const old_jobs = new DatabaseSync(join(legacy_dir, 'storage', 'jobs.sqlite'));
  old_jobs.exec('create table jobs (id text primary key, kind text not null, owner text not null, subject text, active integer not null, expires integer, events text not null, pid integer)');
  old_jobs.prepare('insert into jobs values (?, ?, ?, ?, 1, null, ?, ?)').run('legacy-job', 'transcriber', createHash('sha256').update('legacy-owner').digest('hex'), null, '[]', 2147483647);
  old_jobs.close();
  process.chdir(legacy_dir);
  try {
    const migrated = realtime_jobs();
    assert.equal(migrated.get('legacy-owner', 'transcriber', 'legacy-job').active, true);
    migrated.finish('legacy-job'); migrated.close();
  } finally { process.chdir(root); }
  const companion = await companion_response;
  assert.equal(companion.status, 200);
  assert.equal((await companion.json()).companion.answer, 'answer');
  assert.equal(formats.get('answer using only').properties.flashcards.type, 'array');
  const invalid_companion = await fetch(url + '/api/companion/ask', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ question: 'invalid companion', documentText: 'A document.' }) });
  assert.equal(invalid_companion.status, 502);
  const podcast_request = await fetch(url + '/podcast', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'Invalid script' }) });
  assert.equal(podcast_request.status, 202);
  const podcast_stream = (await podcast_request.json()).stream;
  const podcast_ws = new WebSocket(`ws://127.0.0.1:${port2}${podcast_stream}`, { headers: { cookie, origin: url2 } });
  const podcast_events = [];
  podcast_ws.on('message', data => podcast_events.push(JSON.parse(String(data))));
  await once(podcast_ws, 'close');
  assert.ok(podcast_events.some(event => event.type === 'error'));
  assert.equal(formats.get('write a natural').properties.segments.type, 'array');

  process.chdir(dir);
  try {
    const first_jobs = realtime_jobs(), second_jobs = realtime_jobs();
    const first_chat = first_jobs.create('chat-owner', 'chat', randomUUID());
    const second_chat = second_jobs.create('chat-owner', 'chat', randomUUID());
    assert.ok(first_chat && second_chat);
    assert.equal(first_jobs.create('chat-owner', 'chat', randomUUID()), null);
    const other_chat = second_jobs.create('other-chat-owner', 'chat', randomUUID());
    assert.ok(other_chat);
    first_jobs.finish(first_chat);
    const replacement_chat = second_jobs.create('chat-owner', 'chat', randomUUID());
    assert.ok(replacement_chat, 'completed jobs must not consume active capacity');
    for (const id of [second_chat, other_chat, replacement_chat]) first_jobs.finish(id);
    const ids = ['a', 'b', 'c', 'd'].map(owner => first_jobs.create(owner, 'transcriber'));
    assert.ok(ids.every(Boolean));
    assert.equal(second_jobs.create('a', 'transcriber'), null);
    assert.equal(second_jobs.create('e', 'transcriber'), null);
    const connection = new DatabaseSync(join(dir, 'storage', 'jobs.sqlite'));
    connection.exec('pragma busy_timeout = 5000');
    const watched = first_jobs.create('watch-owner', 'quiz');
    assert.ok(watched);
    const initial = second_jobs.watch('watch-owner', 'quiz', watched, -1);
    assert.deepEqual(initial.events, []);
    assert.equal(second_jobs.watch('watch-owner', 'quiz', watched, initial.revision).events, null);
    assert.equal(second_jobs.watch('other-owner', 'quiz', watched, -1), null);
    first_jobs.emit(watched, { type: 'phase', value: 'working' });
    const changed = second_jobs.watch('watch-owner', 'quiz', watched, initial.revision);
    assert.deepEqual(changed.events, [{ type: 'phase', value: 'working' }]);
    connection.prepare("update jobs set events = json_insert(events, '$[#]', json(?)) where id = ?").run(JSON.stringify({ type: 'legacy' }), watched);
    const legacy_write = second_jobs.watch('watch-owner', 'quiz', watched, changed.revision);
    assert.deepEqual(legacy_write.events.at(-1), { type: 'legacy' });
    connection.prepare('update jobs set active = 0, expires = ? where id = ?').run(Date.now() + 300000, watched);
    const legacy_finish = second_jobs.watch('watch-owner', 'quiz', watched, legacy_write.revision);
    assert.equal(legacy_finish.active, false);
    assert.equal(legacy_finish.events.length, 2);
    connection.prepare('update jobs set pid = ?, scope = ? where id = ?').run(2147483647, 'different namespace', ids[0]);
    const started = connection.prepare('select started from jobs where id = ?').get(ids[1]).started;
    if (typeof started === 'string') connection.prepare('update jobs set started = ?, worker = null where id = ?').run('-1', ids[1]);
    connection.prepare('update jobs set started = null where id = ?').run(ids[2]);
    const checker = realtime_jobs();
    assert.equal(checker.get('a', 'transcriber', ids[0]).active, true);
    assert.equal(checker.get('c', 'transcriber', ids[2]).active, true);
    if (typeof started === 'string') {
      const reused = checker.get('b', 'transcriber', ids[1]);
      assert.equal(reused.active, false);
      assert.ok(reused.events.some(event => event.type === 'error' && event.error === 'generation interrupted'));
    }
    checker.close();
    first_jobs.finish(ids[0]);
    connection.close();
    const next = second_jobs.create('e', 'transcriber');
    assert.ok(next);
    for (const id of [...ids.slice(1), next]) second_jobs.finish(id);
    for (const kind of ['podcast', 'smartnotes']) {
      const heavy = ['one', 'one', 'two', 'three'].map(owner => first_jobs.create(owner, kind));
      assert.ok(heavy.every(Boolean));
      assert.equal(second_jobs.create('four', kind), null);
      first_jobs.finish(heavy[0]);
      const replacement = second_jobs.create('four', kind);
      assert.ok(replacement, 'completed media jobs should release capacity');
      for (const id of [...heavy, replacement]) second_jobs.finish(id);
    }
    first_jobs.close(); second_jobs.close();
  } finally { process.chdir(root); }
  {
    const script = `import { realtime_jobs } from ${JSON.stringify(new URL('../dist/modules/realtime/jobs.js', import.meta.url).href)};
      const jobs = realtime_jobs(); console.log(jobs.create('worker-owner', 'quiz')); setInterval(() => {}, 1000);`;
    const worker = spawn(process.execPath, ['--input-type=module', '-e', script], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
    let checker, connection;
    try {
      const [data] = await once(worker.stdout, 'data'), id = String(data).trim();
      assert.match(id, /^[a-f0-9-]{36}$/);
      connection = new DatabaseSync(join(dir, 'storage', 'jobs.sqlite'));
      connection.prepare('update jobs set pid = ?, scope = ? where id = ?').run(2147483647, 'different namespace', id);
      process.chdir(dir);
      try { checker = realtime_jobs(); } finally { process.chdir(root); }
      checker.recover();
      assert.equal(checker.get('worker-owner', 'quiz', id).active, true);
      worker.kill('SIGKILL');
      await once(worker, 'exit');
      checker.recover();
      const interrupted = checker.get('worker-owner', 'quiz', id);
      assert.equal(interrupted.active, false);
      assert.ok(interrupted.events.some(event => event.type === 'error' && event.error === 'generation interrupted'));
      connection.prepare('update jobs set active = 1, worker = ? where id = ?').run(randomUUID(), id);
      checker.recover();
      assert.equal(checker.get('worker-owner', 'quiz', id).active, true, 'missing lock file cannot establish worker death');
      checker.finish(id);
    } finally {
      if (worker.exitCode === null && worker.signalCode === null) { worker.kill('SIGKILL'); await once(worker, 'exit'); }
      checker?.close(); connection?.close();
    }
  }
  process.chdir(dir);
  const slow_jobs = realtime_jobs();
  process.chdir(root);
  const slow_token = cookie.slice(cookie.indexOf('=') + 1), slow_job = slow_jobs.create(slow_token, 'exams');
  assert.ok(slow_job);
  const slow_socket = new WebSocket(`ws://127.0.0.1:${port2}/ws/exams?runId=${slow_job}`, { headers: { cookie, origin: url2 } });
  const slow_messages = [];
  slow_socket.on('message', raw => {
    const event = JSON.parse(String(raw));
    if (event.type === 'exam.chunk') slow_messages.push(event.idx);
  });
  const slow_closed = once(slow_socket, 'close');
  void slow_closed.catch(() => {});
  try {
    await once(slow_socket, 'open');
    slow_socket.pause();
    const store = new DatabaseSync(join(dir, 'storage', 'jobs.sqlite'));
    try {
      store.exec('pragma busy_timeout = 5000');
      const payload = 'x'.repeat(131072);
      const events = Array.from({ length: 128 }, (_, idx) => ({ type: 'exam.chunk', idx, data: payload }));
      store.prepare('update jobs set events = ?, revision = revision + 1 where id = ?').run(JSON.stringify(events), slow_job);
    } finally { store.close(); }
    await new Promise(resolve => setTimeout(resolve, 1000));
    slow_socket.resume();
    const [code] = await Promise.race([slow_closed, new Promise((_, reject) => setTimeout(() => reject(new Error('slow socket timeout')), 10000))]);
    assert.equal(code, 1009);
    assert.ok(slow_messages.length < 128);
    assert.ok(slow_messages.every((value, i) => value === i));
    const replay = new WebSocket(`ws://127.0.0.1:${port2}/ws/exams?runId=${slow_job}`, { headers: { cookie, origin: url2 } });
    const replay_messages = [];
    replay.on('message', raw => {
      const event = JSON.parse(String(raw));
      if (event.type === 'exam.chunk') {
        replay_messages.push(event.idx);
        if (replay_messages.length === 128) slow_jobs.finish(slow_job);
      }
    });
    try {
      const [replay_code] = await Promise.race([once(replay, 'close'), new Promise((_, reject) => setTimeout(() => reject(new Error('replay timeout')), 15000))]);
      assert.equal(replay_code, 1000);
      assert.equal(replay_messages.length, 128);
      assert.ok(replay_messages.every((value, i) => value === i));
    } finally { replay.terminate(); }
  } finally { slow_socket.terminate(); slow_jobs.finish(slow_job); slow_jobs.close(); }
  const unsafe_companion = await fetch(url + '/api/companion/ask', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ question: 'read this', filePath: '/etc/passwd' }) });
  assert.equal(unsafe_companion.status, 400);
  const planner_ws = new WebSocket(`ws://127.0.0.1:${port2}/ws/planner`, { headers: { cookie, origin: url2 } });
  const other_planner = new WebSocket(`ws://127.0.0.1:${port2}/ws/planner`, { headers: { cookie: other_cookie, origin: url2 } });
  const other_events = [];
  other_planner.on('message', data => other_events.push(JSON.parse(String(data))));
  const planner_events = [];
  let created_event;
  const created_notice = new Promise(resolve => { created_event = resolve; });
  planner_ws.on('message', data => {
    const event = JSON.parse(String(data));
    planner_events.push(event);
    if (event.type === 'task.created') created_event(event);
  });
  await Promise.all([once(planner_ws, 'open'), once(other_planner, 'open')]);
  const due = new Date(Date.now() + 10 * 86400000).toISOString();
  const task_res = await fetch(url + '/tasks', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'private task', dueAt: due, estMins: 60, priority: 3, status: 'todo' }) });
  assert.equal(task_res.status, 200);
  const task = (await task_res.json()).task;
  const task_id = task.id;
  assert.deepEqual(task.steps, ['Review the material']);
  assert.ok(formats.get('extract assignment details').required.includes('dueAt'));
  assert.equal((await Promise.race([created_notice, new Promise((_, reject) => setTimeout(() => reject(new Error('planner event timeout')), 3000))])).task.id, task_id);
  assert.equal((await fetch(url2 + '/tasks/' + task_id, { headers: { cookie: other_cookie } })).status, 404);
  const planner_cookie = (await fetch(url + '/flashcards')).headers.get('set-cookie').split(';')[0];
  const planner_owner = createHash('sha256').update(planner_cookie.slice(planner_cookie.indexOf('=') + 1)).digest('hex');
  const planner_quota = new DatabaseSync(join(dir, 'storage', 'planner.sqlite'));
  try {
    const add = planner_quota.prepare('insert into tasks (id, owner, due, data) values (?, ?, ?, ?)');
    planner_quota.exec('begin');
    for (let i = 0; i < 999; i++) add.run(randomUUID(), planner_owner, due, JSON.stringify({ title: 'existing', dueAt: due, status: 'todo' }));
    planner_quota.exec('commit');
    const request = { method: 'POST', headers: { cookie: planner_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'last task', dueAt: due, estMins: 60, priority: 3, status: 'todo' }) };
    const attempts = await Promise.all([fetch(url + '/tasks', request), fetch(url2 + '/tasks', request)]);
    assert.equal(attempts.filter(response => response.status === 200).length, 1);
    assert.ok(attempts.every(response => [200, 409, 429].includes(response.status)));
    assert.equal((await fetch(url + '/tasks', request)).status, 409);
    assert.equal(Number(planner_quota.prepare('select count(*) as n from tasks where owner = ?').get(planner_owner).n), 1000);
    assert.equal((await (await fetch(url + '/tasks', { headers: { cookie: planner_cookie } })).json()).tasks.length, 1000);
  } finally { planner_quota.close(); }
  const peer = new WebSocket(`ws://127.0.0.1:${port}/ws/planner`, { headers: { cookie, origin: url } });
  await once(peer, 'open');
  const reminder_events = [planner_ws, peer].map(socket => new Promise(resolve => socket.on('message', raw => {
    const event = JSON.parse(String(raw)); if (event.type === 'reminder' && event.text === 'review now') resolve(event);
  })));
  const reminder_body = { text: 'review now', taskId: task_id, scheduledFor: new Date(Date.now() - 1000).toISOString() };
  const schedule = { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(reminder_body) };
  assert.equal((await fetch(url2 + '/reminders/schedule', { ...schedule, headers: { ...schedule.headers, cookie: other_cookie } })).status, 404);
  const scheduled = await fetch(url + '/reminders/schedule', schedule);
  assert.equal(scheduled.status, 200);
  const reminder = (await scheduled.json()).reminder;
  const received = await Promise.race([Promise.all(reminder_events), new Promise((_, reject) => setTimeout(() => reject(new Error('reminder timeout')), 5000))]);
  assert.ok(received.every(event => event.id === reminder.id && event.taskId === task_id));
  assert.ok(Number.isSafeInteger(received[0].seq) && received[0].seq > 0);
  const resumed = new WebSocket(`ws://127.0.0.1:${port2}/ws/planner?after=${received[0].seq - 1}`, { headers: { cookie, origin: url2 } });
  const replayed = new Promise(resolve => resumed.on('message', raw => { const event = JSON.parse(String(raw)); if (event.id === reminder.id) resolve(event); }));
  assert.equal((await Promise.race([replayed, new Promise((_, reject) => setTimeout(() => reject(new Error('reminder replay timeout')), 5000))])).seq, received[0].seq);
  resumed.close();
  const reminder_db = new DatabaseSync(join(dir, 'storage', 'planner.sqlite'));
  assert.equal(Number(reminder_db.prepare("select count(*) as n from planner_events where json_extract(data, '$.id') = ? and json_extract(data, '$.type') = 'reminder'").get(reminder.id).n), 1);
  assert.equal(Number(reminder_db.prepare('select count(*) as n from reminders where id = ?').get(reminder.id).n), 0);
  reminder_db.close(); peer.close();
  const offline_cookie = (await fetch(url + '/flashcards')).headers.get('set-cookie').split(';')[0];
  const offline_schedule = await fetch(url + '/reminders/schedule', { method: 'POST', headers: { cookie: offline_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ text: 'offline reminder', scheduledFor: reminder_body.scheduledFor }) });
  assert.equal(offline_schedule.status, 200);
  const offline_id = (await offline_schedule.json()).reminder.id;
  const offline_ws = new WebSocket(`ws://127.0.0.1:${port2}/ws/planner`, { headers: { cookie: offline_cookie, origin: url2 } });
  const offline_event = new Promise(resolve => offline_ws.on('message', raw => { const event = JSON.parse(String(raw)); if (event.type === 'reminder') resolve(event); }));
  assert.equal((await Promise.race([offline_event, new Promise((_, reject) => setTimeout(() => reject(new Error('offline reminder timeout')), 5000))])).id, offline_id);
  offline_ws.close();
  process.chdir(dir);
  const shared_jobs = realtime_jobs();
  process.chdir(root);
  const session_token = cookie.slice(cookie.indexOf('=') + 1);
  const upload_job = shared_jobs.create(session_token, 'upload');
  assert.ok(upload_job);
  try {
    const blocked_upload = new FormData(); blocked_upload.append('files', new Blob(['blocked'], { type: 'text/plain' }), 'blocked.txt');
    assert.equal((await fetch(url2 + `/tasks/${task_id}/files`, { method: 'POST', headers: { cookie }, body: blocked_upload })).status, 429);
    const blocked_chat = new FormData(); blocked_chat.set('q', 'question'); blocked_chat.append('files', new Blob(['blocked'], { type: 'text/plain' }), 'blocked.txt');
    assert.equal((await fetch(url + '/chat', { method: 'POST', headers: { cookie }, body: blocked_chat })).status, 429);
  } finally { shared_jobs.finish(upload_job); }
  const planner_job = shared_jobs.create(session_token, 'planner_generation');
  assert.ok(planner_job);
  try {
    const blocked = await fetch(url2 + `/tasks/${task_id}/materials`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'summary' }) });
    assert.equal(blocked.status, 429);
    const update = await fetch(url + `/tasks/${task_id}`, { method: 'PATCH', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'new title' }) });
    assert.equal(update.status, 429);
  } finally { shared_jobs.finish(planner_job); shared_jobs.close(); }
  const edit_task = (base, credentials, data) => fetch(base + `/tasks/${task_id}`, { method: 'PATCH', headers: { cookie: credentials, 'content-type': 'application/json' }, body: JSON.stringify(data) });
  assert.equal((await edit_task(url, other_cookie, { estMins: 70, expected: { estMins: 60 } })).status, 404);
  assert.equal((await edit_task(url, cookie, { estMins: 70, expected: { estMins: 60 } })).status, 200);
  assert.equal((await edit_task(url2, cookie, { estMins: 80, expected: { estMins: 60 } })).status, 409);
  assert.equal((await (await fetch(url + `/tasks/${task_id}`, { headers: { cookie } })).json()).task.estMins, 70);
  assert.equal((await edit_task(url2, cookie, { estMins: 60, expected: { estMins: 70 } })).status, 200);
  const sources = new FormData(); sources.append('files', new Blob(['private source text'], { type: 'text/plain' }), 'study.txt');
  const uploaded = await fetch(url + `/tasks/${task_id}/files`, { method: 'POST', headers: { cookie }, body: sources });
  assert.equal(uploaded.status, 200);
  const source = (await uploaded.json()).files[0], source_path = `/tasks/${task_id}/files/${source.id}`;
  const downloaded = await fetch(url2 + source_path, { headers: { cookie } });
  assert.equal(await downloaded.text(), 'private source text');
  assert.match(downloaded.headers.get('content-disposition'), /^attachment;/);
  assert.equal(downloaded.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await fetch(url2 + source_path, { headers: { cookie: other_cookie } })).status, 404);
  assert.equal((await fetch(url2 + source_path, { method: 'DELETE', headers: { cookie: other_cookie } })).status, 404);
  const preview_path = `${source_path}/preview`;
  const preview_response = await fetch(url2 + preview_path, { headers: { cookie } });
  assert.equal(preview_response.status, 200);
  const preview_body = await preview_response.json();
  assert.equal(preview_body.ok, true);
  assert.equal(preview_body.preview.name, 'study.txt');
  assert.equal(preview_body.preview.mime, 'text/plain');
  assert.equal(preview_body.preview.taskId, task_id);
  assert.equal(preview_body.preview.taskTitle, 'private task');
  assert.equal(preview_body.preview.text, 'private source text');
  assert.equal(preview_body.preview.chars, 19);
  assert.equal(preview_body.preview.words, 3);
  assert.equal(preview_body.preview.truncated, false);
  assert.ok(Date.parse(preview_body.preview.uploadedAt) > 0);
  assert.equal((await fetch(url2 + preview_path)).status, 404);
  assert.equal((await fetch(url2 + preview_path, { headers: { cookie: other_cookie } })).status, 404);
  assert.equal((await fetch(url2 + `/tasks/${task_id}/files/${randomUUID()}/preview`, { headers: { cookie } })).status, 404);
  assert.equal((await fetch(url2 + `/tasks/${task_id}/files/${source.id}/other`, { headers: { cookie } })).status, 404);
  assert.equal((await fetch(url2 + `/tasks/${randomUUID()}/files/${source.id}/preview`, { headers: { cookie } })).status, 404);
  const storage_response = await fetch(url2 + '/tasks', { headers: { cookie } });
  assert.equal(storage_response.status, 200);
  const storage_data = await storage_response.json();
  assert.ok(Number.isFinite(storage_data.storage?.used) && storage_data.storage.used >= 19);
  assert.ok(Number.isFinite(storage_data.storage?.limit) && storage_data.storage.limit > 0);
  const source_question = { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ question: 'Explain this', filePath: source_path }) };
  const locker = spawn(process.execPath, ['-e', "const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync(process.argv[1]); db.exec('begin exclusive'); process.stdout.write('locked'); process.stdin.once('data', () => { db.exec('commit'); db.close(); });", join(dir, 'storage', 'planner.sqlite')], { stdio: ['pipe', 'pipe', 'ignore'] });
  try {
    await once(locker.stdout, 'data');
    let finished = false;
    const waiting = fetch(url + '/api/companion/ask', source_question);
    void waiting.then(() => { finished = true; }, () => { finished = true; });
    await new Promise(resolve => setTimeout(resolve, 150));
    assert.equal(finished, false, 'attachment read should wait for the write lock');
    locker.stdin.end('release');
    const unlocked = await waiting;
    assert.equal(unlocked.status, 200);
    assert.equal((await unlocked.json()).companion.answer, 'source matched');
  } finally { locker.kill(); }
  const source_answer = await fetch(url + '/api/companion/ask', source_question);
  assert.equal(source_answer.status, 200);
  assert.equal((await source_answer.json()).companion.answer, 'source matched');
  assert.equal((await fetch(url2 + '/api/companion/ask', { ...source_question, headers: { cookie: other_cookie, 'content-type': 'application/json' } })).status, 404);
  for (const [session_cookie, allowed] of [[cookie, true], [other_cookie, false]]) {
    const notes_request = await fetch(url + '/smartnotes', { method: 'POST', headers: { cookie: session_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ filePath: source_path }) });
    assert.equal(notes_request.status, 202);
    const notes_job = await notes_request.json();
    const notes_ws = new WebSocket(`ws://127.0.0.1:${port2}${notes_job.stream}`, { headers: { cookie: session_cookie, origin: url2 } });
    const notes_events = [];
    notes_ws.on('message', data => notes_events.push(JSON.parse(String(data))));
    await once(notes_ws, 'close');
    assert.equal(notes_events.some(event => event.type === 'file'), allowed);
    if (!allowed) assert.ok(notes_events.some(event => event.type === 'error'));
  }
  const quota_tasks = [];
  for (const title of ['first quota task', 'second quota task']) {
    const response = await fetch(url + '/tasks', { method: 'POST', headers: { cookie: quota_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ title }) });
    assert.equal(response.status, 200);
    quota_tasks.push((await response.json()).task.id);
  }
  const large_source = () => {
    const form = new FormData();
    form.append('files', new Blob([Buffer.alloc(600 * 1024)], { type: 'text/plain' }), 'large.txt');
    return form;
  };
  const upload_source = (task, session_cookie = quota_cookie) => fetch(url + `/tasks/${task}/files`, { method: 'POST', headers: { cookie: session_cookie }, body: large_source() });
  const quota_uploads = await Promise.all(quota_tasks.map(task => upload_source(task)));
  assert.equal(quota_uploads.filter(response => response.status === 200).length, 1);
  assert.ok(quota_uploads.every(response => [200, 409, 429].includes(response.status)));
  const accepted_index = quota_uploads.findIndex(response => response.status === 200);
  const quota_file = (await quota_uploads[accepted_index].json()).files[0];
  const overflow = await upload_source(quota_tasks[1 - accepted_index]);
  assert.equal(overflow.status, 409);
  assert.equal((await overflow.json()).error, 'source storage full');
  const ingest = large_source(); ingest.set('q', 'task over source quota');
  const rejected_task = await fetch(url + '/tasks/ingest', { method: 'POST', headers: { cookie: quota_cookie }, body: ingest });
  assert.equal(rejected_task.status, 409);
  assert.equal((await (await fetch(url + '/tasks', { headers: { cookie: quota_cookie } })).json()).tasks.length, 2);
  const other_upload = await upload_source(task_id, cookie);
  assert.equal(other_upload.status, 200);
  const other_file = (await other_upload.json()).files[0];
  assert.equal((await fetch(url + `/tasks/${task_id}/files/${other_file.id}`, { method: 'DELETE', headers: { cookie } })).status, 200);
  assert.equal((await fetch(url + `/tasks/${quota_tasks[accepted_index]}/files/${quota_file.id}`, { method: 'DELETE', headers: { cookie: quota_cookie } })).status, 200);
  assert.equal((await upload_source(quota_tasks[1 - accepted_index])).status, 200);

  assert.equal((await fetch(url + source_path, { method: 'DELETE', headers: { cookie } })).status, 200);
  assert.equal((await fetch(url2 + source_path, { headers: { cookie } })).status, 404);

  const material_req = { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'summary' }) };
  const materials = await fetch(url + `/tasks/${task_id}/materials`, material_req);
  assert.equal(materials.status, 200);
  assert.equal((await materials.json()).materials, 'answer');
  const cards_result = await fetch(url + `/tasks/${task_id}/materials`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ type: 'flashcards' }) });
  assert.equal(cards_result.status, 200);
  assert.deepEqual((await cards_result.json()).materials, [{ front: 'Question', back: 'Answer' }]);
  assert.equal(formats.get('create up to').properties.cards.type, 'array');

  const planned = await fetch(url2 + `/tasks/${task_id}/plan`, { method: 'POST', headers: { cookie } });
  assert.equal(planned.status, 200);
  const slots = (await planned.json()).task.plan.slots;
  assert.ok(slots.length > 0);
  const start_study = (base, slotId) => fetch(base + '/sessions/start', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ taskId: task_id, ...(slotId ? { slotId } : {}) }) });
  const study_attempts = await Promise.all([start_study(url, slots[0].id), start_study(url2, slots[0].id)]);
  assert.deepEqual(study_attempts.map(response => response.status).sort(), [200, 409]);
  const study_id = (await study_attempts.find(response => response.status === 200).json()).session.id;
  assert.ok(slots.length > 1);
  const other_slot = await start_study(url2, slots[1].id);
  assert.equal(other_slot.status, 200);
  const other_study_id = (await other_slot.json()).session.id;
  const active_study = await (await fetch(url + `/sessions?taskId=${task_id}`, { headers: { cookie } })).json();
  assert.deepEqual(new Set(active_study.sessions.map(item => item.id)), new Set([study_id, other_study_id]));
  assert.equal(active_study.next, null);
  assert.equal((await fetch(url2 + `/sessions?taskId=${task_id}`, { headers: { cookie: other_cookie } })).status, 404);
  assert.equal((await fetch(url + `/sessions?taskId=${task_id}&after=bad`, { headers: { cookie } })).status, 400);
  const session_db = new DatabaseSync(join(dir, 'storage', 'planner.sqlite'));
  session_db.exec('pragma busy_timeout = 5000');
  const extra_sessions = Array.from({ length: 101 }, () => randomUUID()), session_owner = createHash('sha256').update(cookie.slice(cookie.indexOf('=') + 1)).digest('hex');
  try {
    const insert = session_db.prepare('insert into study_sessions (id, owner, task, data, status) values (?, ?, ?, ?, ?)');
    session_db.exec('begin');
    for (const id of extra_sessions) insert.run(id, session_owner, task_id, JSON.stringify({ id, taskId: task_id, startedAt: new Date().toISOString(), status: 'active' }), 'active');
    session_db.exec('commit');
    const first = await (await fetch(url + `/sessions?taskId=${task_id}`, { headers: { cookie } })).json();
    assert.equal(first.sessions.length, 100);
    assert.ok(first.next);
    const second = await (await fetch(url2 + `/sessions?taskId=${task_id}&after=${first.next}`, { headers: { cookie } })).json();
    assert.equal(second.next, null);
    assert.equal(new Set([...first.sessions, ...second.sessions].map(item => item.id)).size, 103);
  } finally {
    const remove = session_db.prepare('delete from study_sessions where id = ?');
    for (const id of extra_sessions) remove.run(id);
    session_db.close();
  }
  assert.equal((await fetch(url + `/sessions/${other_study_id}/stop`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ minutesWorked: 0 }) })).status, 200);
  const standalone = await start_study(url, null);
  assert.equal(standalone.status, 200);
  const standalone_id = (await standalone.json()).session.id;
  assert.equal((await start_study(url2, null)).status, 409);
  assert.equal((await fetch(url + `/sessions/${standalone_id}/stop`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ minutesWorked: 0 }) })).status, 200);
  const stop = { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ minutesWorked: 20, completed: true }) };
  assert.equal((await fetch(url2 + `/sessions/${study_id}/stop`, stop)).status, 200);
  assert.equal((await fetch(url + `/sessions/${study_id}/stop`, stop)).status, 409);
  const updated = await (await fetch(url + '/tasks/' + task_id, { headers: { cookie } })).json();
  assert.equal(updated.task.metrics.minutesSpent, 20);
  assert.equal(updated.task.plan.slots[0].done, true);
  const completed_study = await start_study(url, slots[0].id);
  assert.equal(completed_study.status, 409);
  assert.equal((await completed_study.json()).error, 'slot is completed');
  const week_cookie = (await fetch(url + '/tasks')).headers.get('set-cookie').split(';')[0];
  const week_owner = createHash('sha256').update(week_cookie.slice(week_cookie.indexOf('=') + 1)).digest('hex');
  const week_task = randomUUID(), doing_task = randomUUID();
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(9, 0, 0, 0);
  const week_slot = (taskId, offset, done = false) => ({ id: randomUUID(), taskId, start: new Date(tomorrow.getTime() + offset * 60000).toISOString(), end: new Date(tomorrow.getTime() + (offset + 25) * 60000).toISOString(), kind: 'focus', ...(done ? { done } : {}) });
  const completed_slot = week_slot(week_task, 0, true), active_slot = week_slot(week_task, -48 * 60 + 60), doing_slot = week_slot(doing_task, 30);
  const week_due = new Date(tomorrow.getTime() + 7 * 86400000).toISOString();
  const task_plan = slots => ({ slots, policy: { pomodoroMins: 25, breakMins: 5, maxDailyMins: 240 }, lastPlannedAt: new Date().toISOString() });
  const week_db = new DatabaseSync(join(dir, 'storage', 'planner.sqlite'));
  try {
    week_db.exec('pragma busy_timeout = 5000');
    const insert = week_db.prepare('insert into tasks (id, owner, due, data) values (?, ?, ?, ?)');
    const skip_cookie = (await fetch(url + '/tasks')).headers.get('set-cookie').split(';')[0];
    const skip_owner = createHash('sha256').update(skip_cookie.slice(skip_cookie.indexOf('=') + 1)).digest('hex');
    const skip_id = randomUUID(), skip_start = new Date();
    if (skip_start.getHours() < 8) skip_start.setHours(8, 0, 0, 0);
    else if (skip_start.getHours() >= 22 || (skip_start.getHours() === 21 && skip_start.getMinutes() >= 34)) { skip_start.setDate(skip_start.getDate() + 1); skip_start.setHours(8, 0, 0, 0); }
    else skip_start.setMinutes(skip_start.getMinutes() + 1);
    const skipped = { id: randomUUID(), taskId: skip_id, start: skip_start.toISOString(), end: new Date(skip_start.getTime() + 25 * 60000).toISOString(), kind: 'focus' };
    const skip_due = new Date(skip_start.getTime() + 7 * 86400000).toISOString();
    const skip_task = { id: skip_id, title: 'Reschedule', dueAt: skip_due, estMins: 25, priority: 3, status: 'todo', plan: task_plan([skipped]) };
    insert.run(skip_id, skip_owner, skip_due, JSON.stringify(skip_task));
    const skipped_response = await fetch(url + `/slots/${skip_id}/${skipped.id}`, { method: 'PATCH', headers: { cookie: skip_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ skip: true }) });
    assert.equal(skipped_response.status, 200);
    const rescheduled = (await skipped_response.json()).task.plan.slots;
    assert.ok(rescheduled.length);
    assert.ok(rescheduled.every(slot => slot.id !== skipped.id && (Date.parse(slot.end) <= Date.parse(skipped.start) || Date.parse(slot.start) >= Date.parse(skipped.end))));
    for (const task of [
      { id: week_task, title: 'Weekly task', dueAt: week_due, estMins: 100, priority: 3, status: 'todo', plan: task_plan([completed_slot, active_slot]) },
      { id: doing_task, title: 'In progress', dueAt: week_due, estMins: 25, priority: 3, status: 'doing', plan: task_plan([doing_slot]) }
    ]) insert.run(task.id, week_owner, week_due, JSON.stringify(task));
    const started = await fetch(url + '/sessions/start', { method: 'POST', headers: { cookie: week_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ taskId: week_task, slotId: active_slot.id }) });
    assert.equal(started.status, 200);
    const active_session = (await started.json()).session.id;
    const weekly = await fetch(url2 + '/planner/weekly', { method: 'POST', headers: { cookie: week_cookie, 'content-type': 'application/json' }, body: '{}' });
    assert.equal(weekly.status, 200);
    const replanned = (await weekly.json()).tasks.find(task => task.id === week_task);
    assert.equal(replanned.estMins, 100);
    assert.deepEqual(replanned.plan.slots.find(slot => slot.id === completed_slot.id), completed_slot);
    assert.deepEqual(replanned.plan.slots.find(slot => slot.id === active_slot.id), active_slot);
    const fresh = replanned.plan.slots.filter(slot => ![completed_slot.id, active_slot.id].includes(slot.id));
    assert.equal(fresh.reduce((sum, slot) => sum + (Date.parse(slot.end) - Date.parse(slot.start)) / 60000, 0), 50);
    assert.ok(fresh.every(slot => Date.parse(slot.end) <= Date.parse(doing_slot.start) || Date.parse(slot.start) >= Date.parse(doing_slot.end)));
    const single = await fetch(url + `/tasks/${week_task}/plan`, { method: 'POST', headers: { cookie: week_cookie } });
    assert.equal(single.status, 200);
    const single_plan = (await single.json()).task.plan.slots;
    assert.deepEqual(single_plan.find(slot => slot.id === completed_slot.id), completed_slot);
    assert.deepEqual(single_plan.find(slot => slot.id === active_slot.id), active_slot);
    assert.equal((await fetch(url + `/slots/${week_task}/${active_slot.id}`, { method: 'PATCH', headers: { cookie: week_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ skip: true }) })).status, 409);
    assert.equal((await fetch(url + `/slots/${week_task}/${completed_slot.id}`, { method: 'PATCH', headers: { cookie: week_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ skip: true }) })).status, 409);
    const again = await fetch(url + `/tasks/${week_task}/replan`, { method: 'POST', headers: { cookie: week_cookie } });
    assert.equal(again.status, 200);
    assert.deepEqual((await again.json()).task.plan.slots.find(slot => slot.id === active_slot.id), active_slot);
    assert.equal((await fetch(url + `/sessions/${active_session}/stop`, { method: 'POST', headers: { cookie: week_cookie, 'content-type': 'application/json' }, body: JSON.stringify({ minutesWorked: 25, completed: true }) })).status, 200);
    const saved = (await (await fetch(url + `/tasks/${week_task}`, { headers: { cookie: week_cookie } })).json()).task;
    assert.equal(saved.plan.slots.find(slot => slot.id === active_slot.id)?.done, true);
  } finally { week_db.close(); }
  assert.ok(other_events.every(event => ['ready', 'daily.digest', 'break.reminder', 'evening.review'].includes(event.type)));
  planner_ws.close();
  other_planner.close();
  const crash_req = await fetch(url + '/chat', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'crash' }) });
  assert.equal(crash_req.status, 202);
  const interrupted = await crash_req.json();
  child.kill('SIGKILL');
  await once(child, 'exit');
  const interrupted_ws = new WebSocket(`ws://127.0.0.1:${port2}${interrupted.stream}`, { headers: { cookie, origin: url2 } });
  const interrupted_events = [];
  interrupted_ws.on('message', data => interrupted_events.push(JSON.parse(String(data))));
  await once(interrupted_ws, 'close');
  assert.ok(interrupted_events.some(event => event.type === 'error' && event.error === 'generation interrupted'));
  const interrupted_chat = await (await fetch(url2 + `/chats/${interrupted.chatId}`, { headers: { cookie } })).json();
  assert.equal(interrupted_chat.stream, undefined);
  assert.equal(interrupted_chat.messages.at(-1).role, 'user');
  const retry = await fetch(url2 + '/chat', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ q: 'retry', chatId: interrupted.chatId }) });
  assert.equal(retry.status, 202);
} finally {
  if (child.exitCode === null && child.signalCode === null) { child.kill('SIGTERM'); await once(child, 'exit'); }
  if (child2.exitCode === null && child2.signalCode === null) { child2.kill('SIGTERM'); await once(child2, 'exit'); }
  await new Promise(resolve => model.close(resolve));
  rmSync(dir, { recursive: true, force: true });
}
