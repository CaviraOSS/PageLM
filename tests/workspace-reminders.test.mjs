import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const nodes = new Map(), listeners = {}, window_listeners = {}, timers = [], sockets = [], requests = [];
const node = id => {
  if (!nodes.has(id)) nodes.set(id, {
    id, innerHTML: '', textContent: '', hidden: true, value: '', style: {}, children: [],
    classList: { toggle() {}, add() {}, remove() {} }, scrollHeight: 48, scrollTop: 0, clientWidth: 300, clientHeight: 100,
    setAttribute() {}, addEventListener(type, fn) { this[type] = fn; }, append(...items) { this.children.push(...items); },
    querySelector() { return node('query'); }, querySelectorAll() { return []; }, focus() {}, contains() { return false; }, click() {}, remove() {}
  });
  return nodes.get(id);
};
class form_data { constructor(form) { this.values = form?.values || {}; } get(key) { return this.values[key] ?? null; } }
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
  localStorage: { getItem() { return null; }, setItem() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }), WebSocket: socket,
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
vm.runInContext("deck.push(['Question', 'Answer']); state.contextTab = 'review'", context);
assert.match(vm.runInContext('contextBody()', context), /0 questions/);
vm.runInContext("deck.pop(); state.contextTab = 'sources'", context);
const previous_fetch = sandbox.fetch;
sandbox.fetch = async () => Response.json({ error: 'task limit reached' }, { status: 409 });
assert.equal(await vm.runInContext("update_tasks('/tasks', 'POST', { title: 'task' })", context), false);
assert.match(vm.runInContext('tasks_error', context), /1,000 tasks/);
sandbox.fetch = previous_fetch;
vm.runInContext('transcript_busy = true', context);
assert.match(vm.runInContext('views.transcript()', context), /id="liveTranscriptText"[^>]*disabled/);
vm.runInContext('transcript_busy = false', context);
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
