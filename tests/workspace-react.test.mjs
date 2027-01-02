import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { paintMaterial } from '../src/app/(workspace)/_components/material.ts';
import { applyChatEvent, chatSocketUrl } from '../src/app/(workspace)/workspace/chat/chat-protocol.ts';
import { createChatStore } from '../src/app/(workspace)/workspace/chat/chat-store.ts';
import { lessonText } from '../src/app/(workspace)/workspace/chat/lesson-text.ts';

const read = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8');

test('chat replay deduplicates the saved turn, handles token reset and retains earlier identical turns', () => {
  let turn = { messages: [
    { role: 'user', content: 'Same question', seq: 10 },
    { role: 'assistant', content: 'Same answer', seq: 11 },
    { role: 'user', content: 'Same question', seq: 12 },
  ], partial: '', phase: '', error: '', received: false, pending: true };
  for (const event of [
    { type: 'user', seq: 12, text: 'Same question' },
    { type: 'token', text: 'discard me' },
    { type: 'token', reset: true },
    { type: 'token', text: 'replacement' },
  ]) turn = applyChatEvent(turn, event);
  assert.equal(turn.messages.length, 3);
  assert.equal(turn.partial, 'replacement');
  turn = applyChatEvent(turn, { type: 'answer', answer: 'Same answer' });
  assert.equal(turn.partial, '');
  assert.equal(turn.messages.length, 4);
  turn = applyChatEvent(turn, { type: 'answer', answer: 'Same answer' });
  assert.equal(turn.messages.length, 4);
  turn = applyChatEvent(turn, { type: 'done' });
  assert.equal(turn.pending, false);
});

test('chat replay only connects to the same-origin socket for this chat and a valid job', () => {
  const origin = 'https://page.test';
  const chat = 'a3c23af3-b84e-464a-a303-b0209996ea37';
  const job = 'e5d17ea4-e446-467f-b6a2-7e4cb15a5562';
  const path = `/ws/chat?chatId=${chat}&jobId=${job}`;
  assert.equal(chatSocketUrl(path, chat, origin).href, `wss://page.test${path}`);
  assert.throws(() => chatSocketUrl(`https://external.test${path}`, chat, origin));
  assert.throws(() => chatSocketUrl(path, job, origin));
  assert.throws(() => chatSocketUrl(path.replace(job, 'bad'), chat, origin));
});

test('persistent chat store protects the second draft and deduplicates server replay after reload', async t => {
  const id = 'a3c23af3-b84e-464a-a303-b0209996ea37';
  const doc = '28c3a824-a7cb-421e-b96a-0f8f0525b3ba';
  const stream = `/ws/chat?chatId=${id}&jobId=e5d17ea4-e446-467f-b6a2-7e4cb15a5562`;
  const payload = { chatId: id, documents: [{ id: doc, filename: 'kept.txt' }], stream };
  const row = { id, title: 'First draft', at: Date.now() };
  const saved = { chat: row, before: null, documents: payload.documents, messages: [{ seq: 14, role: 'user', content: 'First draft' }], stream };
  const storage = new Map();
  const sockets = [];
  const restore = new Map();
  for (const [key, value] of Object.entries({
    location: { origin: 'https://page.test' },
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    WebSocket: class {
      constructor(url) { this.url = url; sockets.push(this); }
      sendEvent(value) { this.onmessage?.({ data: JSON.stringify(value) }); }
      close() { queueMicrotask(() => this.onclose?.()); }
    },
  })) {
    restore.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true });
  }
  t.after(() => { for (const [key, descriptor] of restore) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; });
  let resolvePost;
  let posted;
  let documentBusy = true;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === '/chat') {
      posted = JSON.parse(options.body);
      return new Promise(resolve => { resolvePost = resolve; });
    }
    if (url === '/chats') return Response.json({ chats: [row], setupRequired: false });
    if (url === `/chats/${id}`) return Response.json(saved);
    assert.equal(url, `/chats/${id}/documents/${doc}`);
    assert.equal(options.method, 'DELETE');
    return Response.json({}, { status: documentBusy ? 409 : 200 });
  });
  const store = createChatStore();
  await store.connect();
  store.saveDraft('', { draft: 'First draft' });
  const sending = store.submit('', 'Chat', 'Medium', true, false);
  assert.equal(await store.submit('', 'Chat', 'Medium', true, false), undefined);
  assert.equal(store.read('').pending, true);
  store.startDraft();
  const second = store.getDraftKey();
  assert.match(second, /^draft-/);
  store.saveDraft(second, { draft: 'Second draft' });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(posted, { q: 'First draft', mode: 'Chat', length: 'Medium', memory: true, web: false });
  resolvePost(Response.json(payload, { status: 202 }));
  assert.equal(await sending, id);
  assert.equal(store.read(second).draft, 'Second draft');
  assert.equal(store.read(id).documents[0].filename, 'kept.txt');
  assert.equal(store.read(id).pending, true);
  store.disconnect();

  const reopened = createChatStore();
  reopened.restoreDraftKey();
  assert.equal(reopened.getDraftKey(), second);
  await reopened.load(id);
  const resumed = sockets.at(-1);
  assert.match(resumed.url.href, /^wss:\/\/page.test\/ws\/chat/);
  resumed.sendEvent({ type: 'user', seq: 14, text: 'First draft' });
  resumed.sendEvent({ type: 'phase', value: 'researching' });
  assert.equal(reopened.read(id).phase, 'Searching the web…');
  resumed.sendEvent({ type: 'answer', answer: 'Resumed answer' });
  assert.deepEqual(reopened.read(id).messages.map(message => message.content), ['First draft', 'Resumed answer']);
  assert.equal(reopened.read(id).pending, false);
  await assert.rejects(reopened.removeDocument(id, doc), /finish/);
  assert.equal(reopened.read(id).documents.length, 1);
  documentBusy = false;
  await reopened.removeDocument(id, doc);
  assert.deepEqual(reopened.read(id).documents, []);
  reopened.forget(id);
  assert.equal(reopened.read(id).messages.length, 0);
  assert.ok(reopened.getSummaries().every(item => item.id !== id));
});

test('copy and narration keep legacy and structured lesson text without inserting HTML', () => {
  const raw = JSON.stringify({
    title: 'Lesson', introduction: 'Introduction', terms: ['valence', '<img src=x>'],
    sections: [{ heading: 'Section', blocks: [
      { type: 'callout', label: 'Key idea', text: 'Remember this' },
      { type: 'callout', tone: 'caution', label: '<Warning>', text: 'Check this' },
      { type: 'list', items: ['First', 'Second'] },
      { type: 'table', columns: ['Type', 'Example'], rows: [['One', 'A']] },
      { type: 'html', title: 'Interactive example', html: '<script>throw \"unexpected\"</script>' },
    ] }],
    questions: [{ question: 'Why?', answer: 'Because.' }],
    flashcards: [{ question: 'Recall?', answer: 'Answer.' }],
  });
  const result = lessonText(raw);
  for (const value of ['Lesson\n\nIntroduction', 'Key idea: Remember this', 'Caution · <Warning>: Check this',
    '- First\n- Second', 'Type | Example\nOne | A', 'Why?\nBecause.', 'Recall?\nAnswer.', 'valence · <img src=x>']) {
    assert.ok(result.includes(value), value);
  }
  assert.doesNotMatch(result, /<script>/);
  assert.match(lessonText(JSON.stringify({ summary: 'Earlier summary', sections: [{ paragraphs: ['Earlier explanation'], key_points: ['<img src=x>'] }] })), /Earlier summary\n\nEarlier explanation\n\n- <img src=x>/);
  assert.equal(lessonText('Plain answer'), 'Plain answer');
});

test('react background retains its original color, texture, intensity and black focus mode', () => {
  const stops = [], fills = [];
  const context = {
    fillStyle: '', fillRect(...rect) { fills.push([this.fillStyle,...rect]); },
    save(){}, restore(){}, translate(){}, scale(){}, beginPath(){}, rect(){}, fill(){},
    createRadialGradient(){ return {addColorStop(...stop){stops.push(stop);}}; }
  };
  const canvas = {width:390,height:844,getContext:()=>context};
  paintMaterial(canvas,'dither',0,0,'blue');
  assert.deepEqual(fills,[['#000',0,0,390,844]]);
  assert.equal(stops.length,0);
  paintMaterial(canvas,'dither',0,.8,'blue');
  assert.equal(stops.length,8);
  assert.match(stops[0][1], /^rgba\(87,131,255,0\.104/);
  stops.length=0;
  paintMaterial(canvas,'glass',0,.8,'violet',true);
  assert.match(stops[0][1], /^rgba\(158,113,240,0\.104/);
  const amoled = read('public/assets/workspace/amoled.css');
  assert.match(amoled, /^\/\*! tailwindcss v4/);
  assert.match(amoled, /#tw-sheet-amoled/);
  assert.match(amoled, /#atmosphere[^{]*\{[^}]*opacity:\s*100%/);
  assert.match(amoled, /\.session-chat #atmosphere\s*\{[^}]*visibility:\s*hidden/);
});

test('React owns all workspace navigation and views without legacy HTML replacement', () => {
  const root = 'src/app/(workspace)';
  const shell = read(`${root}/_components/WorkspaceShell.tsx`);
  for(const host of ['rail','workspaceBar','mobileNav','studyDock','islandStack','islandMobile']){
    assert.ok(shell.includes('id="'+host+'"'),host);
  }
  for (const file of ['_runtime/app.js','_runtime/live.js','_runtime/amoled.js','_runtime/runtime.generated.js',
    '_components/WorkspacePage.tsx','_components/useWorkspaceBridge.tsx']) assert.equal(existsSync(`${root}/${file}`), false, file);
  for (const file of readdirSync(root, { recursive: true }).filter(file => /\.(tsx?|m?js)$/.test(file))) {
    assert.doesNotMatch(read(`${root}/${file}`), /createRoot\(|legacyPage|__pagelmWorkspace|__pagelmRoutes|__pagelm_restore|__pagelmAtmosphere|dangerouslySetInnerHTML|\.innerHTML\s*=/, file);
  }
  assert.match(shell, /useSyncExternalStore/);
  assert.match(read(`${root}/workspace/sessions/page.tsx`), /<SessionsPage/);
  assert.match(read(`${root}/workspace/studio/page.tsx`), /<StudioPage/);
  assert.match(read(`${root}/workspace/sessions/SessionsPage.tsx`), /onChange=.*setFilter/);
  assert.match(read(`${root}/workspace/studio/StudioPage.tsx`), /onChange=.*setQuery/);
  const lesson = read(`${root}/workspace/chat/LessonView.tsx`);
  assert.match(lesson, /sandbox="allow-scripts"/);
  assert.match(lesson, /srcDoc=\{lessonDocument/);
  assert.match(lesson, /event\.source !== frame\.current\?\.contentWindow/);
});
