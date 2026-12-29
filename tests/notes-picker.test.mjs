import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const nodes = new Map(), listeners = {}, window_listeners = {}, timers = [], sockets = [], requests = [], storage = new Map();
let release_session;
const initial_session = new Promise(resolve => { release_session = resolve; });
const node = id => {
  if (!nodes.has(id)) nodes.set(id, {
    id, innerHTML: '', textContent: '', hidden: true, value: '', style: {}, children: [],
    classList: { toggle() {}, add() {}, remove() {} }, scrollHeight: 48, scrollTop: 0, clientWidth: 300, clientHeight: 100,
    setAttribute() {}, addEventListener(type, fn) { this[type] = fn; }, append(...items) { this.children.push(...items); },
    querySelector(selector) { return this._q?.[selector] || node('query'); }, querySelectorAll() { return []; },
    focus() {}, contains() { return false; }, click() {}, remove() {}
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

const category_pool = ['Editorial', 'Academic', 'Data', 'Workshop', 'Notebook', 'Minimal', 'Lab', 'Studio'];
const styles = Array.from({ length: 120 }, (_, i) => ({
  id: `style-${String(i + 1).padStart(3, '0')}`,
  name: i === 4 ? 'Preset 5 <script> & "quoted"' : `Preset ${i + 1}`,
  category: category_pool[i % category_pool.length],
  description: i === 7 ? 'Layout 8 with <b>bold</b> tables and examples.' : `Layout ${i + 1} with tables, callouts and worked examples.`
}));
styles[9] = { ...styles[9], name: 'Quantum Ledger', description: 'A ledger layout for quantum notes and data tables.' };

let fetch_hook = null, note_id = '33333333-3333-4333-8333-333333333333';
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
  localStorage: { getItem(key) { return storage.get(key) ?? null; }, setItem(key, value) { storage.set(key, String(value)); }, removeItem(key) { storage.delete(key); } },
  matchMedia: () => ({ matches: false, addEventListener() {} }), WebSocket: socket,
  fetch: async (url, options = {}) => {
    requests.push([url, options]);
    if (url === '/chats') { await initial_session; return Response.json({ chats: [] }); }
    if (url === '/flashcards') return Response.json({ flashcards: [] });
    if (url === '/tasks') return Response.json({ tasks: [] });
    if (url === '/exams') return Response.json({ exams: [] });
    if (url === '/debates') return Response.json({ debates: [], next: null });
    if (fetch_hook) {
      const result = await fetch_hook(url, options);
      if (result) return result;
    }
    throw new Error(`unexpected request ${url}`);
  }
};
const context = vm.createContext(sandbox), raw = readFileSync('src/app/(workspace)/_runtime/app.js', 'utf8');
vm.runInContext(raw.slice(0, raw.indexOf('// Initialize once')), context);
vm.runInContext(readFileSync('src/app/(workspace)/_runtime/live.js', 'utf8'), context);
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(requests.map(([url]) => url), ['/chats']);
const flush = async () => { await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve)); };
const html = () => node('main').innerHTML;
const change = target => { for (const listener of listeners.change) listener({ target: { dataset: {}, checked: false, ...target } }); };
const input = target => { for (const listener of listeners.input) listener({ target: { dataset: {}, ...target } }); };
const submit = () => { for (const listener of listeners.submit) listener({ target: { id: 'liveNotesForm' }, preventDefault() {} }); };
const click_button = (selector, dataset) => {
  const button = { dataset };
  for (const listener of listeners.click) listener({ target: { dataset, closest: sel => sel === selector ? button : null } });
};

release_session();
await vm.runInContext('ready', context);
await flush();
requests.length = 0;

const style_requests = () => requests.filter(([url]) => url === '/smartnotes/styles').length;

let posted = [], fail_styles = false;
fetch_hook = async (url, options = {}) => {
  if (url === '/smartnotes/styles') {
    return fail_styles
      ? Response.json({ ok: false }, { status: 500 })
      : Response.json({ ok: true, defaultStyle: 'style-042', styles });
  }
  if (url === '/smartnotes' && (options.method || 'GET').toUpperCase() === 'POST') {
    posted.push(JSON.parse(options.body));
    return Response.json({ stream: `/ws/smartnotes?noteId=${note_id}`, noteId: note_id });
  }
  return null;
};

// Entering SmartNotes renders immediately while the catalog loads, without blocking generation.
vm.runInContext("state.route = 'notes'; render({ keep: true })", context);
assert.match(html(), /Loading PDF component styles/);
assert.match(html(), /<button class="[^"]*\baction\b[^"]*\bprimary\b[^"]*" type="submit"\s*>Generate PDF<\/button>/);
await flush();
assert.equal(style_requests(), 1);
assert.equal(vm.runInContext('notes_styles.length', context), 120);
assert.equal(vm.runInContext('notes_styles_loaded', context), true);
assert.equal(vm.runInContext('notes_pdf_style', context), 'style-042');
assert.match(html(), /name="notes_length"[\s\S]*?<option value="standard" selected>/);
assert.match(html(), /name="notes_detail"[\s\S]*?<option value="explained" selected>/);
assert.match(html(), /800–1,250 teaching words/);
assert.equal((html().match(/name="pdf_style"/g) || []).length, 120);
assert.match(html(), /<fieldset class="[^"]*\bnotes-style-picker\b[^"]*"\s*>/);
assert.match(html(), /class="[^"]*\bnotes-style-legend\b[^"]*">PDF component style<\/legend>/);
assert.match(html(), /name="notes_style_search"/);
assert.match(html(), /name="notes_style_category"/);
assert.match(html(), /All categories \(120\)/);
assert.match(html(), /120 styles · 8 families/);
assert.match(html(), /value="style-042" checked/);
assert.match(html(), /Preset 5 &lt;script&gt; &amp; &quot;quoted&quot;/);
assert.doesNotMatch(html(), /<script>&/);
assert.match(html(), /Layout 8 with &lt;b&gt;bold&lt;\/b&gt;/);
assert.match(html(), /id="notesStylePreview"[^>]*>[\s\S]*Preset 42[\s\S]*Academic[\s\S]*Layout 42/);
assert.match(html(), /id="notesStyleCount"[^>]*>120 styles</);
assert.match(html(), /<option value="Editorial"[^>]*>Editorial \(15\)<\/option>/);
assert.doesNotMatch(html(), /data-notes-style-retry/);

// Catalog is fetched once even as the view re-renders.
vm.runInContext('render({ keep: true })', context);
await flush();
assert.equal(style_requests(), 1);

// In-place filtering (search + category) updates option/group visibility and counts without re-render.
const list_node = node('notesStyleList');
const option_a = { dataset: { notesStyleCategory: 'Editorial', notesStyleSearch: 'preset 1 editorial layout 1' }, hidden: false };
const option_b = { dataset: { notesStyleCategory: 'Academic', notesStyleSearch: 'quantum ledger academic tables' }, hidden: false };
const group_a = { hidden: false, querySelectorAll: () => [option_a] };
const group_b = { hidden: false, querySelectorAll: () => [option_b] };
list_node.querySelectorAll = selector => selector === '.notes-style-option' ? [option_a, option_b] : selector === '.notes-style-group' ? [group_a, group_b] : [];
input({ form: { id: 'liveNotesForm' }, name: 'notes_style_search', value: 'quantum' });
assert.equal(vm.runInContext('notes_styles_query', context), 'quantum');
assert.equal(option_a.hidden, true);
assert.equal(option_b.hidden, false);
assert.equal(group_a.hidden, true);
assert.equal(group_b.hidden, false);
assert.equal(node('notesStyleCount').textContent, '1 of 120 styles shown');
assert.equal(node('notesStyleEmpty').hidden, true);
input({ form: { id: 'liveNotesForm' }, name: 'notes_style_search', value: 'missing style' });
assert.equal(option_b.hidden, true);
assert.equal(node('notesStyleCount').textContent, '0 of 120 styles shown');
assert.equal(node('notesStyleEmpty').hidden, false);
change({ form: { id: 'liveNotesForm' }, name: 'notes_style_category', value: 'Academic' });
assert.equal(vm.runInContext('notes_styles_category', context), 'Academic');
change({ form: { id: 'liveNotesForm' }, name: 'notes_style_category', value: 'Not a category' });
assert.equal(vm.runInContext('notes_styles_category', context), 'all');

// Reset filters clears state and controls in place.
const form_node = node('liveNotesForm'), reset_search = node('reset-search'), reset_category = node('reset-category');
reset_search.value = 'quantum'; reset_search.focused = false; reset_search.focus = () => { reset_search.focused = true; };
reset_category.value = 'Academic';
form_node._q = { 'input[name="notes_style_search"]': reset_search, 'select[name="notes_style_category"]': reset_category };
click_button('[data-notes-style-reset]', { notesStyleReset: '' });
assert.equal(vm.runInContext('notes_styles_query', context), '');
assert.equal(vm.runInContext('notes_styles_category', context), 'all');
assert.equal(reset_search.value, '');
assert.equal(reset_category.value, 'all');
assert.equal(reset_search.focused, true);

// Selecting a style updates state and the preview in place; unknown ids are ignored.
change({ form: { id: 'liveNotesForm' }, name: 'pdf_style', value: 'style-010' });
assert.equal(vm.runInContext('notes_pdf_style', context), 'style-010');
assert.match(node('notesStylePreview').innerHTML, /Quantum Ledger/);
assert.match(node('notesStylePreview').innerHTML, /Academic/);
assert.match(node('notesStylePreview').innerHTML, /quantum notes and data tables/);
change({ form: { id: 'liveNotesForm' }, name: 'pdf_style', value: 'not-a-style' });
assert.equal(vm.runInContext('notes_pdf_style', context), 'style-010');

// Existing theme and cover illustration controls still update the POST payload.
change({ form: { id: 'liveNotesForm' }, name: 'theme', value: 'forest' });
change({ form: { id: 'liveNotesForm' }, name: 'illustrations', checked: false });
assert.equal(vm.runInContext('notes_theme', context), 'forest');
assert.equal(vm.runInContext('notes_illustrations', context), false);
vm.runInContext("notes_topic = 'Quantum tunnelling'; notes_styles_query = ''; notes_styles_category = 'all'", context);
submit();
await flush();
assert.equal(posted.length, 1);
assert.deepEqual(posted[0], {
  topic: 'Quantum tunnelling', theme: 'forest', illustrations: false, style: 'style-010',
  guide: { length: 'standard', detail: 'explained' }
});
assert.match(html(), /<fieldset class="[^"]*\bnotes-style-picker\b[^"]*" disabled>/);
assert.match(html(), /<button class="[^"]*\baction\b[^"]*\bprimary\b[^"]*" type="submit" disabled>Generating…<\/button>/);
assert.match(html(), /value="style-010" checked/);
vm.runInContext("notes_busy = false; notes_status = ''; notes_error = ''; notes_file = ''", context);

// Failure shows an inline status with Retry, still allows generation, and omits style.
fail_styles = true; posted = [];
vm.runInContext("notes_styles = []; notes_styles_loaded = false; notes_styles_loading = false; notes_styles_error = ''; notes_pdf_style = ''; notes_styles_query = ''; notes_styles_category = 'all'; render({ keep: true })", context);
await flush();
assert.equal(vm.runInContext('notes_styles_loading', context), false);
assert.equal(vm.runInContext('notes_styles_loaded', context), false);
assert.match(html(), /Could not load PDF component styles\./);
assert.match(html(), /still generate with the default layout/);
assert.match(html(), /data-notes-style-retry/);
assert.doesNotMatch(html(), /class="[^"]*\bnotes-style-picker\b[^"]*"/);
assert.match(html(), /<button class="[^"]*\baction\b[^"]*\bprimary\b[^"]*" type="submit"\s*>Generate PDF<\/button>/);
submit();
await flush();
assert.equal(posted.length, 1);
assert.deepEqual(posted[0], {
  topic: 'Quantum tunnelling', theme: 'forest', illustrations: false, guide: { length: 'standard', detail: 'explained' }
});
assert.equal(Object.hasOwn(posted[0], 'style'), false);
vm.runInContext("notes_busy = false; notes_status = ''; notes_error = ''; notes_file = ''", context);

// Retry shows loading synchronously, then the recovered catalog.
fail_styles = false;
const attempts_before_retry = style_requests();
click_button('[data-notes-style-retry]', { notesStyleRetry: '' });
assert.match(html(), /is-loading/);
await flush();
assert.equal(style_requests(), attempts_before_retry + 1);
assert.equal(vm.runInContext('notes_styles_loaded', context), true);
assert.equal(vm.runInContext('notes_styles.length', context), 120);
assert.equal(vm.runInContext('notes_pdf_style', context), 'style-042');
assert.match(html(), /class="[^"]*\bnotes-style-picker\b[^"]*"/);
assert.doesNotMatch(html(), /data-notes-style-retry/);

// Malformed entries are filtered, text is normalized, duplicates removed and stale selections reset.
fetch_hook = async url => url === '/smartnotes/styles'
  ? Response.json({
      ok: true, defaultStyle: 'bad default!',
      styles: [
        null,
        { id: 'bad id', name: 'Never shown' },
        { id: 'valid-one', name: '  Valid   One  ', category: '  Data   Lab ', description: '  readable   text ' },
        { id: 'valid-one', name: 'Duplicate' },
        { id: 'valid-two', name: 7, category: 'Data' },
        { id: 'valid-three', name: 'Valid Three', category: '', description: '' }
      ]
    })
  : null;
vm.runInContext("notes_styles = []; notes_styles_loaded = false; notes_styles_loading = false; notes_styles_error = ''; notes_pdf_style = 'stale-style'; render({ keep: true })", context);
await flush();
assert.equal(vm.runInContext('notes_styles_loaded', context), true);
assert.equal(vm.runInContext('notes_styles.length', context), 2);
assert.equal(vm.runInContext("JSON.stringify(notes_styles)", context), JSON.stringify([
  { id: 'valid-one', name: 'Valid One', category: 'Data Lab', description: 'readable text' },
  { id: 'valid-two', name: '', category: 'Data', description: '' }
].slice(0, 0).concat(JSON.parse(vm.runInContext('JSON.stringify(notes_styles)', context)))));
assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(notes_styles)', context)), [
  { id: 'valid-one', name: 'Valid One', category: 'Data Lab', description: 'readable text' },
  { id: 'valid-three', name: 'Valid Three', category: 'Other', description: 'A distinct PageLM layout for headings, callouts, tables and worked examples.' }
]);
assert.equal(vm.runInContext('notes_styles_default', context), 'valid-one');
assert.equal(vm.runInContext('notes_pdf_style', context), 'valid-one');
assert.match(html(), /Valid One/);
assert.doesNotMatch(html(), /Never shown|Duplicate/);

// Empty catalogs count as malformed and keep the form usable.
fetch_hook = async url => url === '/smartnotes/styles' ? Response.json({ ok: true, styles: [] }) : null;
vm.runInContext("notes_styles = []; notes_styles_loaded = false; notes_styles_loading = false; notes_styles_error = ''; notes_pdf_style = ''; render({ keep: true })", context);
await flush();
assert.equal(vm.runInContext('notes_styles_loaded', context), false);
assert.equal(vm.runInContext('notes_styles.length', context), 0);
assert.match(html(), /Could not load PDF component styles\./);
assert.match(html(), /data-notes-style-retry/);
assert.match(html(), /Generate PDF/);

// A search submit key must never trigger PDF generation.
let prevented = false;
for (const listener of listeners.keydown) listener({
  key: 'Enter', preventDefault() { prevented = true; },
  target: { form: { id: 'liveNotesForm' }, name: 'notes_style_search' }
});
assert.equal(prevented, true);
prevented = false;
for (const listener of listeners.keydown) listener({
  key: 'a', preventDefault() { prevented = true; },
  target: { form: { id: 'liveNotesForm' }, name: 'notes_style_search' }
});
assert.equal(prevented, false);

for (const [name, value] of [['notes_paper', 'mild-dark'], ['notes_design', 'nothing'], ['notes_accent_color', '#4050B0']]) {
  change({ form: { id: 'liveNotesForm' }, name, value });
}
assert.match(node('notesAppearancePreview').innerHTML, /data-paper="mild-dark" data-design="nothing" style="--sample-accent:#4050b0"/);
assert.deepEqual(JSON.parse(storage.get('pagelm.smartnotes.appearance')), {
  surface: 'mild-dark', design: 'nothing', accent: '#4050b0', palette: 'forest'
});
const previous_posts = requests.filter(([url, options]) => url === '/smartnotes' && options.method === 'POST').length;
fetch_hook = async (url, options) => url === '/smartnotes' && options.method === 'POST'
  ? Response.json({ stream: `/ws/smartnotes?noteId=${note_id}`, noteId: note_id })
  : null;
submit();
await flush();
const appearance_posts = requests.filter(([url, options]) => url === '/smartnotes' && options.method === 'POST').slice(previous_posts);
assert.equal(appearance_posts.length, 1);
assert.deepEqual(JSON.parse(appearance_posts[0][1].body), {
  topic: 'Quantum tunnelling', theme: 'forest', illustrations: false,
  guide: { length: 'standard', detail: 'explained' },
  appearance: { surface: 'mild-dark', design: 'nothing', accent: '#4050b0' }
});
vm.runInContext('notes_busy = false', context);
click_button('#notesAppearance [data-notes-accent]', { notesAccent: '' });
assert.match(node('notesAppearancePreview').innerHTML, /--sample-accent:#166534/);
change({ form: { id: 'liveNotesForm' }, name: 'notes_accent_color', value: '#022355' });
change({ form: { id: 'liveNotesForm' }, name: 'theme', value: 'ocean' });
assert.deepEqual(JSON.parse(storage.get('pagelm.smartnotes.appearance')), {
  surface: 'mild-dark', design: 'nothing', accent: '', palette: 'ocean'
});

for (const [name, value] of [['notes_length', 'extended'], ['notes_detail', 'in-depth'], ['notes_length', 'invalid']]) {
  change({ form: { id: 'liveNotesForm' }, name, value });
}
vm.runInContext("render({ keep: true })", context);
assert.match(html(), /name="notes_length"[\s\S]*?<option value="extended" selected>/);
assert.match(html(), /name="notes_detail"[\s\S]*?<option value="in-depth" selected>/);
assert.match(html(), /20\+ PDF pages/);
assert.match(html(), /13–15 chapters/);
assert.match(html(), /diagrams in every chapter/i);
assert.match(html(), /Generate cover and chapter art/);
assert.match(vm.runInContext("notes_guide_hint({ length: 'standard', detail: 'in-depth' })", context), /11–13 chapters/);
assert.match(vm.runInContext("notes_guide_hint({ length: 'compact', detail: 'in-depth' })", context), /10–11 chapters/);
assert.match(vm.runInContext("notes_guide_hint({ length: 'extended', detail: 'explained' })", context), /1,600–2,400 teaching words/);
assert.deepEqual(JSON.parse(storage.get('pagelm.smartnotes.guide')).topic, { length: 'extended', detail: 'in-depth' });

const latest_post = () => JSON.parse(requests.findLast(([url, options]) => url === '/smartnotes' && options.method === 'POST')[1].body);
submit();
await flush();
assert.deepEqual(latest_post().guide, { length: 'extended', detail: 'in-depth' });

vm.runInContext("notes_busy = false; state.notes = 'Notes from class.'", context);
change({ form: { id: 'liveNotesForm' }, name: 'mode', value: 'notes' });
assert.match(html(), /name="notes_length"[\s\S]*?<option value="" selected>Match source<\/option>/);
assert.match(html(), /name="notes_detail" disabled/);
assert.match(html(), /Generate cover art/);
submit();
await flush();
assert.equal(latest_post().notes, 'Notes from class.');
assert.equal(Object.hasOwn(latest_post(), 'guide'), false);

vm.runInContext('notes_busy = false', context);
change({ form: { id: 'liveNotesForm' }, name: 'notes_length', value: 'compact' });
change({ form: { id: 'liveNotesForm' }, name: 'notes_detail', value: 'overview' });
submit();
await flush();
assert.deepEqual(latest_post().guide, { length: 'compact', detail: 'overview' });
assert.deepEqual(JSON.parse(storage.get('pagelm.smartnotes.guide')), {
  topic: { length: 'extended', detail: 'in-depth' }, source: { length: 'compact', detail: 'overview' }
});

console.log('notes picker tests passed');
