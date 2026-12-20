import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const nodes = new Map(), listeners = {}, window_listeners = {}, timers = [], sockets = [], requests = [], storage = new Map();
const node = id => {
  if (!nodes.has(id)) nodes.set(id, {
    id, innerHTML: '', textContent: '', hidden: true, value: '', style: {}, children: [],
    classList: { toggle() {}, add() {}, remove() {} }, scrollHeight: 48, scrollTop: 0, clientWidth: 300, clientHeight: 100,
    setAttribute() {}, addEventListener(type, fn) { this[type] = fn; }, append(...items) { this.children.push(...items); },
    querySelector() { return node('query'); }, querySelectorAll() { return []; }, focus() {}, contains() { return false; }, click() {}, remove() {}
  });
  return nodes.get(id);
};
class form_data { constructor(form) { this.values = form?.values || {}; } get(key) { return this.values[key] ?? null; } set(key, value) { this.values[key] = value; } append(key, value) { this.values[key] = value; } }
class socket {
  constructor(url) { this.url = String(url); sockets.push(this); }
  close() { this.onclose?.(); }
}
const sandbox = {
  console, URL, FormData: form_data, File, Response, TextEncoder, Date, Math, innerWidth: 1440, innerHeight: 900,
  setTimeout(fn, ms) { const timer = { fn, ms, cleared: false }; timers.push(timer); return timer; },
  clearTimeout(timer) { if (timer) timer.cleared = true; }, setInterval() {}, requestAnimationFrame() {},
  location: { hash: '', href: 'http://localhost:3000/', origin: 'http://localhost:3000' },
  window: { innerWidth: 1440, history: { pushState() {} }, addEventListener(type, fn) { (window_listeners[type] ||= []).push(fn); }, removeEventListener() {} },
  document: {
    getElementById: node, querySelector: node, addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    createElement(tag) { return node(`created-${tag}-${nodes.size}`); }, body: node('body'), documentElement: { classList: { toggle() {} } }, hidden: false
  },
  localStorage: { getItem(key) { return storage.get(key) ?? null; }, setItem(key, value) { storage.set(key, String(value)); }, removeItem(key) { storage.delete(key); } }, matchMedia: () => ({ matches: false, addEventListener() {} }), WebSocket: socket,
  fetch: async (url, options) => {
    requests.push([url, options]);
    if (url === '/chats') return Response.json({ chats: [] });
    if (url === '/flashcards') return Response.json({ flashcards: [] });
    if (url === '/tasks') return Response.json({ tasks: [] });
    if (url === '/reminders/schedule') return Response.json({ ok: true });
    throw new Error(`unexpected request ${url}`);
  }
};
const context = vm.createContext(sandbox), raw = readFileSync('public/workspace-preview/app.js', 'utf8');
vm.runInContext(raw.slice(0, raw.indexOf('// Initialize once')), context);
vm.runInContext(readFileSync('public/workspace-preview/live.js', 'utf8'), context);
await vm.runInContext('ready', context);
await new Promise(resolve => setImmediate(resolve));
const lesson = JSON.stringify({ title: 'Lesson', introduction: 'Intro', sections: [{ heading: 'Section', blocks: [{ type: 'paragraph', text: 'Explanation' }] }], terms: ['valence', '<img src=x>'], questions: [] });
const rendered = vm.runInContext(`render_answer(${JSON.stringify(lesson)})`, context);
assert.match(rendered, /Important terms/);
assert.match(rendered, /valence · &lt;img src=x&gt;/);
assert.doesNotMatch(rendered, /<img/);
const old_lesson = JSON.stringify({ title: 'Older lesson', summary: 'Earlier summary', sections: [{ heading: 'Details', paragraphs: ['Earlier explanation'], key_points: ['<img src=x>'] }], questions: [{ question: 'Why?', answer: 'Because.' }] });
const old_rendered = vm.runInContext(`render_answer(${JSON.stringify(old_lesson)})`, context);
for (const text of ['Earlier summary', 'Earlier explanation', '&lt;img src=x&gt;', 'Because.']) assert.ok(old_rendered.includes(text));
assert.doesNotMatch(old_rendered, /<img/);
vm.runInContext("deck.push(['Question', 'Answer']); state.contextTab = 'review'", context);
assert.match(vm.runInContext('contextBody()', context), /0 questions/);
vm.runInContext("deck.pop(); state.contextTab = 'sources'", context);
const previous_fetch = sandbox.fetch;
let card_list = [{ id: 'card-a', question: 'A', answer: 'a', tag: 'tag' }, { id: 'card-b', question: 'B', answer: 'b', tag: 'tag' }];
sandbox.fetch = async () => Response.json({ flashcards: card_list });
await vm.runInContext('load_cards()', context);
vm.runInContext("state.ratings[0] = 'Good'; save()", context);
assert.equal(JSON.parse(storage.get('pagelm-access-card-ratings'))['card-a'], 'Good');
card_list = [card_list[1], card_list[0]];
await vm.runInContext('load_cards()', context);
assert.equal(vm.runInContext('state.ratings[1]', context), 'Good');
assert.equal(vm.runInContext('state.ratings[0]', context), undefined);
card_list = [card_list[0]];
await vm.runInContext('load_cards()', context);
assert.deepEqual(JSON.parse(storage.get('pagelm-access-card-ratings')), {});
sandbox.fetch = async () => Response.json({ error: 'chat busy' }, { status: 429 });
vm.runInContext("state.draft = 'question'", context);
await vm.runInContext('send()', context);
assert.match(nodes.get('toast').textContent, /generation is busy/);
vm.runInContext("state.draft = ''", context);
sandbox.fetch = async () => Response.json({ error: 'task limit reached' }, { status: 409 });
assert.equal(await vm.runInContext("update_tasks('/tasks', 'POST', { title: 'task' })", context), false);
assert.match(vm.runInContext('tasks_error', context), /1,000 tasks/);
sandbox.fetch = async () => Response.json({ error: 'source storage full' }, { status: 409 });
assert.equal(await vm.runInContext("update_tasks('/tasks/test/files', 'POST', {})", context), false);
assert.match(vm.runInContext('tasks_error', context), /Source storage is full/);
sandbox.fetch = previous_fetch;
vm.runInContext('transcript_busy = true', context);
assert.match(vm.runInContext('views.transcript()', context), /id="liveTranscriptText"[^>]*disabled/);
vm.runInContext('transcript_busy = false', context);
const transcript_study = { summary: 'Summary', keyPoints: ['<img src=x>'], topics: [], categories: [], searchableKeywords: [], studyGuide: { mainConcepts: [], importantTerms: [{ term: 'Term', definition: 'Definition' }], questions: [], takeaways: [] } };
assert.equal(vm.runInContext(`valid_transcript_materials(${JSON.stringify(transcript_study)})`, context), true);
vm.runInContext(`transcript_materials = ${JSON.stringify(transcript_study)}`, context);
const transcript_view = vm.runInContext('transcript_materials_view()', context);
assert.match(transcript_view, /&lt;img src=x&gt;/);
assert.match(transcript_view, /Definition/);
assert.doesNotMatch(transcript_view, /<img/);
vm.runInContext('transcript_materials = null', context);
sandbox.fetch = async () => Response.json({ error: 'google audio exceeds 60 seconds' }, { status: 400 });
vm.runInContext("recording = new File(['audio'], 'voice.wav', { type: 'audio/wav' }); state.route = 'transcript'", context);
for (const listener of listeners.submit) listener({ target: { id: 'liveTranscriptForm' }, preventDefault() {} });
await new Promise(resolve => setImmediate(resolve));
assert.match(vm.runInContext('transcript_error', context), /up to 60 seconds/);
sandbox.fetch = previous_fetch;
let finish_session;
sandbox.fetch = () => new Promise(resolve => { finish_session = resolve; });
vm.runInContext("state.sessions.push({ id: 'old-session', title: 'Old', when: 'Earlier', messages: [{ who: 'status', text: 'Loading' }], unloaded: true })", context);
const opening_session = vm.runInContext("openSession('old-session')", context);
vm.runInContext("go('practice')", context);
finish_session(Response.json({ messages: [{ role: 'user', content: 'Older question' }], before: null }));
await opening_session;
assert.equal(vm.runInContext('state.route', context), 'practice');
assert.notEqual(vm.runInContext('state.active', context), 'old-session');
sandbox.fetch = previous_fetch;
const saved_id = '12345678-1234-4123-8123-123456789abc', saved_requests = [];
let deleted = false;
sandbox.window.confirm = () => true;
sandbox.fetch = async (url, options) => {
  saved_requests.push([url, options]);
  if (options?.method === 'DELETE') { deleted = true; return Response.json({ ok: true }); }
  return Response.json({ files: deleted ? [] : [{ id: saved_id, size: 2048, created: 1700000000000 }] });
};
await vm.runInContext("load_saved('notes')", context);
assert.match(vm.runInContext("saved_view('notes')", context), new RegExp(saved_id));
const delete_event = { target: { closest: () => ({ dataset: { deleteSaved: `notes:${saved_id}` } }) } };
for (const listener of listeners.click) listener(delete_event);
await new Promise(resolve => setImmediate(resolve));
await new Promise(resolve => setImmediate(resolve));
assert.ok(saved_requests.some(([url, options]) => url === `/storage/smartnotes/${saved_id}.pdf` && options?.method === 'DELETE'));
assert.equal(vm.runInContext('saved_files.notes.rows.length', context), 0);
let finish_old, reads = 0;
sandbox.fetch = () => ++reads === 1 ? new Promise(resolve => { finish_old = resolve; }) : Promise.resolve(Response.json({ files: [{ id: saved_id, size: 10, created: 1 }] }));
const old_load = vm.runInContext("load_saved('notes')", context);
await new Promise(resolve => setImmediate(resolve));
vm.runInContext("void load_saved('notes')", context);
finish_old(Response.json({ files: [] }));
await old_load;
await new Promise(resolve => setImmediate(resolve));
assert.equal(reads, 2);
assert.equal(vm.runInContext('saved_files.notes.rows.length', context), 1);
const second_id = '87654321-4321-4321-8321-cba987654321';
sandbox.fetch = async url => url.includes('?after=')
  ? Response.json({ files: [{ id: second_id, size: 20, created: 1 }], next: null })
  : Response.json({ files: [{ id: saved_id, size: 10, created: 1 }], next: `1:${saved_id}` });
await vm.runInContext("load_saved('notes')", context);
assert.match(vm.runInContext("saved_view('notes')", context), /Load more/);
const more_event = { target: { closest: () => ({ dataset: { moreSaved: 'notes' } }) } };
for (const listener of listeners.click) listener(more_event);
await new Promise(resolve => setImmediate(resolve));
assert.equal(vm.runInContext('saved_files.notes.rows.length', context), 2);
assert.doesNotMatch(vm.runInContext("saved_view('notes')", context), /Load more/);
sandbox.fetch = previous_fetch;
assert.equal(sockets[0].url, 'ws://localhost:3000/ws/planner');
sockets[0].onopen();
assert.equal(vm.runInContext('reminder_connected', context), true);
sockets[0].onmessage({ data: JSON.stringify({ type: 'reminder', text: '<img src=x onerror=alert(1)>' }) });
assert.equal(vm.runInContext('reminder_message.textContent', context), '<img src=x onerror=alert(1)>');
assert.equal(vm.runInContext('reminder_notice.hidden', context), false);
sockets[0].onmessage({ data: JSON.stringify({ type: 'daily.digest', message: 'Your daily summary' }) });
vm.runInContext('reminder_dismiss.click()', context);
assert.equal(vm.runInContext('reminder_message.textContent', context), 'Your daily summary');
vm.runInContext("state.route='planner'", context);
const due = '2030-01-01T12:00';
for (const listener of listeners.submit) listener({ target: { id: 'liveReminderForm', values: { text: 'Review notes', due, task: '' } }, preventDefault() {} });
await new Promise(resolve => setImmediate(resolve));
const posted = requests.find(([url]) => url === '/reminders/schedule');
assert.deepEqual(JSON.parse(posted[1].body), { text: 'Review notes', scheduledFor: new Date(due).toISOString() });
sockets[0].onclose();
const retry = timers.at(-1);
assert.equal(retry.ms, 1000);
retry.fn();
await new Promise(resolve => setImmediate(resolve));
assert.equal(sockets.length, 2);
for (const listener of window_listeners.pagehide) listener();
assert.equal(vm.runInContext('reminder_paused', context), true);
console.log('workspace reminders: scheduling, safe display, reconnect and cleanup passed');
