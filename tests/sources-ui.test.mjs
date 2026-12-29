import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const nodes = new Map(), listeners = {}, timers = [], sockets = [], requests = [], storage = new Map(), copied = [], confirm_messages = [];
let release_session;
const initial_session = new Promise(resolve => { release_session = resolve; });
const node = id => {
  if (!nodes.has(id)) nodes.set(id, {
    id, innerHTML: '', textContent: '', hidden: true, value: '', style: {}, children: [],
    classList: { toggle() {}, add() {}, remove() {} }, scrollHeight: 48, scrollTop: 0, clientWidth: 300, clientHeight: 100,
    setAttribute() {}, addEventListener(type, fn) { this[type] = fn; }, append(...items) { this.children.push(...items); },
    querySelector() { return node('query'); }, querySelectorAll() { return []; }, focus() {}, contains() { return false; }, click() {}, remove() {}
  });
  return nodes.get(id);
};
class form_data {
  constructor(form) { this.values = form?.values || {}; }
  get(key) { return this.values[key] ?? null; }
  set(key, value) { this.values[key] = value; }
  append(key, value) { this.values[key] = value; }
}
class socket {
  constructor(url) { this.url = String(url); sockets.push(this); }
  close() { this.onclose?.(); }
}
const T1 = '11111111-1111-4111-8111-111111111111', T2 = '22222222-2222-4222-8222-222222222222';
let server_tasks = [
  {
    id: T1, title: 'Review <topic>', course: 'Calculus', status: 'doing', dueAt: '2030-02-10T10:00:00Z', estMins: 45,
    files: [
      { id: 'file-alpha', originalName: 'alpha.pdf', mimeType: 'application/pdf', size: 2048, uploadedAt: '2026-02-03T12:00:00Z' },
      { id: 'file-notes', originalName: 'notes.md', mimeType: 'text/markdown', size: 1024, uploadedAt: '2026-02-04T12:00:00Z' }
    ]
  },
  {
    id: T2, title: 'Second & task', status: 'todo', dueAt: '', estMins: 0, course: '',
    files: [{ id: 'file-image', originalName: 'diagram.png', mimeType: 'image/png', size: 4096, uploadedAt: '2026-02-01T12:00:00Z' }]
  }
];
let storage_meta = { used: 7168, limit: 1048576 }, include_storage = true;
let preview_hook = null, confirm_result = false;

const sandbox = {
  console, URL, FormData: form_data, File, Response, TextEncoder, Date, Math, innerWidth: 1440, innerHeight: 900,
  navigator: { clipboard: { writeText: async text => { copied.push(text); } } },
  setTimeout(fn, ms) { const timer = { fn, ms, cleared: false }; timers.push(timer); return timer; },
  clearTimeout(timer) { if (timer) timer.cleared = true; }, setInterval() {}, requestAnimationFrame() {},
  location: { hash: '', href: 'http://localhost:3000/', origin: 'http://localhost:3000' },
  window: {
    innerWidth: 1440, history: { pushState() {} }, addEventListener() {}, removeEventListener() {},
    confirm(message) { confirm_messages.push(message); return confirm_result; }
  },
  document: {
    getElementById: node, querySelector: node, addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    createElement(tag) { return node(`created-${tag}-${nodes.size}`); }, body: node('body'), documentElement: { classList: { toggle() {} } }, hidden: false
  },
  localStorage: { getItem(key) { return storage.get(key) ?? null; }, setItem(key, value) { storage.set(key, String(value)); }, removeItem(key) { storage.delete(key); } },
  matchMedia: () => ({ matches: false, addEventListener() {} }), WebSocket: socket,
  fetch: async (url, options = {}) => {
    requests.push([url, options]);
    const method = (options.method || 'GET').toUpperCase();
    if (url === '/chats') { await initial_session; return Response.json({ chats: [] }); }
    if (url === '/flashcards') return Response.json({ flashcards: [] });
    if (url === '/tasks' && method === 'GET') return Response.json(include_storage ? { tasks: server_tasks, storage: storage_meta } : { tasks: server_tasks });
    if (preview_hook) {
      const result = preview_hook(url, options);
      if (result) return result;
    }
    const remove = /^\/tasks\/([^/]+)\/files\/([^/]+)$/.exec(url);
    if (remove && method === 'DELETE') {
      const task = server_tasks.find(item => item.id === remove[1]);
      if (task) task.files = task.files.filter(file => file.id !== remove[2]);
      storage_meta = { ...storage_meta, used: server_tasks.reduce((sum, item) => sum + item.files.reduce((n, file) => n + file.size, 0), 0) };
      return Response.json({ ok: true });
    }
    throw new Error(`unexpected request ${method} ${url}`);
  }
};
const context = vm.createContext(sandbox), raw = readFileSync('src/app/(workspace)/_runtime/app.js', 'utf8');
vm.runInContext(raw.slice(0, raw.indexOf('// Initialize once')), context);
vm.runInContext(readFileSync('src/app/(workspace)/_runtime/live.js', 'utf8'), context);
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(requests.map(([url]) => url), ['/chats']);
const flush = async () => { await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve)); };
const click = button => { for (const listener of listeners.click) listener({ target: { closest: selector => selector === 'button' ? button : null } }); };
const change = target => { for (const listener of listeners.change) listener({ target }); };

release_session();
await vm.runInContext('ready', context);
await flush();
requests.length = 0;
vm.runInContext("state.route = 'library'", context);
await vm.runInContext('load_tasks()', context);
assert.deepEqual(requests.map(([url]) => url), ['/tasks']);
assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(source_storage)', context)), { used: 7168, limit: 1048576 });
const loaded = vm.runInContext('JSON.parse(JSON.stringify(state.sources))', context);
assert.equal(loaded.length, 3);
const notes = loaded.find(source => source.id === 'file-notes');
assert.equal(notes.task_id, T1);
assert.equal(notes.task, 'Review <topic>');
assert.equal(notes.task_status, 'doing');
assert.equal(notes.task_course, 'Calculus');
assert.equal(notes.task_est, 45);
assert.equal(notes.task_due, '2030-02-10T10:00:00Z');
assert.equal(notes.uploadedAt, '2026-02-04T12:00:00Z');

const library_html = vm.runInContext('views.library()', context);
assert.match(library_html, /Review &lt;topic&gt;/);
assert.match(library_html, /Second &amp; task/);
assert.match(library_html, /7 KB/);
assert.match(library_html, /role="progressbar"[^>]*aria-valuenow="1"/);
assert.match(library_html, /1% of 1\.0 MB used · 1017 KB remaining/);
assert.match(library_html, /data-source-select="file-notes"/);
assert.match(library_html, /In progress/);
assert.match(library_html, /Calculus/);
assert.match(library_html, /data-source-card="file-notes"/);

include_storage = false;
await vm.runInContext('load_tasks()', context);
const fallback_html = vm.runInContext('views.library()', context);
assert.match(fallback_html, /7 KB/);
assert.doesNotMatch(fallback_html, /role="progressbar"/);
include_storage = true;
await vm.runInContext('load_tasks()', context);

const visible = async settings => {
  vm.runInContext(`Object.assign(globalThis.__settings, {})`, context);
  for (const [key, value] of Object.entries(settings)) await vm.runInContext(`${key} = ${JSON.stringify(value)}`, context);
  return JSON.parse(vm.runInContext('JSON.stringify(source_visible().map(source => source.name))', context));
};
vm.runInContext('globalThis.__settings = {}', context);
assert.deepEqual(await visible({ source_filter: 'other', source_query: '', source_task_filter: 'all', source_sort: 'newest', source_group_by: 'none' }), ['diagram.png']);
assert.deepEqual(await visible({ source_filter: 'pdf' }), ['alpha.pdf']);
assert.deepEqual(await visible({ source_filter: 'notes' }), ['notes.md']);
assert.deepEqual(await visible({ source_filter: 'all', source_sort: 'newest' }), ['notes.md', 'alpha.pdf', 'diagram.png']);
assert.deepEqual(await visible({ source_sort: 'oldest' }), ['diagram.png', 'alpha.pdf', 'notes.md']);
assert.deepEqual(await visible({ source_sort: 'name' }), ['alpha.pdf', 'diagram.png', 'notes.md']);
assert.deepEqual(await visible({ source_sort: 'size' }), ['diagram.png', 'alpha.pdf', 'notes.md']);
assert.deepEqual(await visible({ source_sort: 'newest', source_task_filter: T2 }), ['diagram.png']);
assert.deepEqual(await visible({ source_task_filter: 'all', source_query: 'calculus' }), ['notes.md', 'alpha.pdf']);
assert.deepEqual(await visible({ source_query: 'diagram' }), ['diagram.png']);
const filtered_list = vm.runInContext('libraryList("calculus")', context);
assert.match(filtered_list, /data-source-card="file-notes"/);
assert.match(filtered_list, /data-source-card="file-alpha"/);
assert.doesNotMatch(filtered_list, /data-source-card="file-image"/);
const filtered_summary = vm.runInContext('source_summary()', context);
assert.match(filtered_summary, /2 of 3 materials shown/);
assert.match(filtered_summary, /Search: calculus/);
assert.match(filtered_summary, /data-source-clear-filters/);
vm.runInContext("source_query = ''; source_filter = 'all'; source_task_filter = 'all'; source_sort = 'newest'; source_group_by = 'task'", context);
const grouped = vm.runInContext('libraryList()', context);
assert.match(grouped, /class="[^"]*\bsource-group\b[^"]*"/);
assert.match(grouped, /Review &lt;topic&gt;/);
assert.match(grouped, /Second &amp; task/);
assert.equal((grouped.match(/class="(?:[^"]*\s)?source-group(?:\s[^"]*)?"/g) || []).length, 2);
const grouped_summary = vm.runInContext('source_summary()', context);
assert.match(grouped_summary, /3 of 3 materials shown/);
vm.runInContext("source_group_by = 'none'", context);

const notes_text = 'Line <unsafe> & "quoted"\nsecond line';
const notes_words = notes_text.trim().split(/\s+/).length;
const preview_url = `/tasks/${T1}/files/file-notes/preview`;
let resolve_preview;
preview_hook = url => url === preview_url ? new Promise(resolve => { resolve_preview = resolve; }) : null;
vm.runInContext(`openDialog('source', state.sources.find(source => source.id === 'file-notes'))`, context);
await flush();
assert.equal(requests.filter(([url]) => url === preview_url).length, 1);
assert.match(node('dialog').innerHTML, /Reading this source/);
assert.match(node('dialog').innerHTML, /role="status"/);
resolve_preview(Response.json({ ok: true, preview: { name: 'notes.md', mime: 'text/markdown', uploadedAt: '2026-02-04T12:00:00Z', taskId: T1, taskTitle: 'Review <topic>', text: notes_text, chars: notes_text.length, words: notes_words, truncated: false } }));
await flush();
let dialog_html = node('dialog').innerHTML;
assert.match(dialog_html, /Line &lt;unsafe&gt; &amp;/);
assert.doesNotMatch(dialog_html, /<unsafe>/);
assert.match(dialog_html, new RegExp(`${notes_text.length} characters`));
assert.match(dialog_html, new RegExp(`${notes_words} words`));
assert.match(dialog_html, /About 1 min read/);
assert.match(dialog_html, /data-live-source-copy="file-notes"/);
assert.match(dialog_html, /href="\/tasks\/11111111-1111-4111-8111-111111111111\/files\/file-notes" download/);
assert.match(dialog_html, /data-live-source-quiz="file-notes"/);
assert.match(dialog_html, /data-live-source-cards="file-notes"/);
assert.match(dialog_html, /data-live-source-notes="file-notes"/);
assert.match(dialog_html, /data-live-source-ask="file-notes"/);
assert.match(node('libraryList').innerHTML, /source-snippet/);
assert.match(node('libraryList').innerHTML, /Line &lt;unsafe&gt;/);
click({ dataset: { liveSourceCopy: 'file-notes' } });
await flush();
assert.deepEqual(copied, [notes_text]);
assert.match(node('toast').textContent, /Extracted text copied\./);

const long_text = 'Long source line '.repeat(140).trim();
let long_chars = long_text.length;
preview_hook = url => url.endsWith('/file-alpha/preview')
  ? Promise.resolve(Response.json({ ok: true, preview: { name: 'alpha.pdf', mime: 'application/pdf', uploadedAt: '2026-02-03T12:00:00Z', taskId: T1, taskTitle: 'Review <topic>', text: long_text, chars: long_chars + 500, words: 420, truncated: true } }))
  : null;
vm.runInContext(`openDialog('source', state.sources.find(source => source.id === 'file-alpha'))`, context);
await flush();
dialog_html = node('dialog').innerHTML;
assert.match(dialog_html, /Preview limited/);
assert.match(dialog_html, /This preview is limited to the first 200,000 characters/);
assert.match(dialog_html, new RegExp(`Show full preview \\(${long_chars.toLocaleString()} characters\\)`));
assert.match(dialog_html, new RegExp(`${(long_chars + 500).toLocaleString()} characters`));
assert.match(dialog_html, /420 words/);
assert.match(dialog_html, /About 2 min read/);
click({ dataset: { sourcePreviewToggle: 'file-alpha' } });
assert.match(node('dialog').innerHTML, /Show less/);
assert.ok(node('dialog').innerHTML.includes(long_text.slice(-40)));
click({ dataset: { sourcePreviewToggle: 'file-alpha' } });
assert.match(node('dialog').innerHTML, /Show full preview/);

preview_hook = url => url.endsWith('/file-image/preview')
  ? Promise.resolve(new Response(JSON.stringify({ ok: false, error: 'source has no readable text' }), { status: 422, headers: { 'content-type': 'application/json' } }))
  : null;
vm.runInContext(`openDialog('source', state.sources.find(source => source.id === 'file-image'))`, context);
await flush();
dialog_html = node('dialog').innerHTML;
assert.match(dialog_html, /Could not load preview/);
assert.match(dialog_html, /role="alert"/);
assert.match(dialog_html, /No readable text was found in this source\./);
assert.match(dialog_html, /data-source-preview-retry="file-image"/);
preview_hook = url => url.endsWith('/file-image/preview')
  ? Promise.resolve(Response.json({ ok: true, preview: { name: 'diagram.png', mime: 'image/png', uploadedAt: '2026-02-01T12:00:00Z', taskId: T2, taskTitle: 'Second & task', text: 'Recovered diagram OCR', chars: 20, words: 3, truncated: false } }))
  : null;
click({ dataset: { sourcePreviewRetry: 'file-image' } });
await flush();
assert.match(node('dialog').innerHTML, /Recovered diagram OCR/);
assert.match(node('dialog').innerHTML, /role="status"[^>]*>|Recovered diagram OCR/);
assert.doesNotMatch(node('dialog').innerHTML, /No readable text was found/);

vm.runInContext("closeDialog(false); source_filter = 'all'; source_query = ''; source_task_filter = 'all'; source_group_by = 'none'; source_sort = 'newest'", context);
vm.runInContext('source_selected.clear()', context);
click({ dataset: { sourceSelectAll: '' } });
assert.equal(vm.runInContext('source_selected.size', context), 3);
click({ dataset: { sourceClearSelection: '' } });
assert.equal(vm.runInContext('source_selected.size', context), 0);
change({ dataset: { sourceSelect: 'file-notes' }, checked: true });
change({ dataset: { sourceSelect: 'file-alpha' }, checked: true });
assert.equal(vm.runInContext('source_selected.size', context), 2);
assert.match(node('main').innerHTML, /data-source-select="file-notes"[^>]*checked/);
assert.match(node('main').innerHTML, /data-source-select="file-alpha"[^>]*checked/);
confirm_result = false;
click({ dataset: { sourceBulkDelete: '' } });
await flush();
assert.equal(requests.filter(([, options]) => (options?.method || 'GET') === 'DELETE').length, 0);
assert.match(confirm_messages.at(-1), /Delete 2 selected sources\? This cannot be undone\./);
confirm_result = true;
click({ dataset: { sourceBulkDelete: '' } });
await flush(); await flush();
assert.equal(requests.filter(([, options]) => (options?.method || 'GET') === 'DELETE').length, 2);
assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(state.sources.map(source => source.name))', context)), ['diagram.png']);
assert.equal(vm.runInContext('source_selected.size', context), 0);
assert.equal(vm.runInContext('source_storage.used', context), 4096);

console.log('sources UI tests passed');
