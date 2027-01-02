import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { build } from 'esbuild';

test('React Sources keeps task-backed sort, filtering and storage semantics', async () => {
  const { visibleSources, sourceQuota, sourcePath, sourceTopic } = await import('../src/app/(workspace)/workspace/sources/source-data.ts');
  const sources = [
    { id: 'f/1', originalName: 'b_study-guide.pdf', size: 2048, uploadedAt: '2026-02-03', task: { id: 't/1', title: 'Review <topic>', course: 'Calculus' } },
    { id: 'f2', originalName: 'A.md', size: 1024, uploadedAt: '2026-02-04', task: { id: 't/1', title: 'Review <topic>', course: 'Calculus' } },
    { id: 'f3', originalName: 'diagram.png', size: 4096, uploadedAt: '2026-02-01', task: { id: 't2', title: 'Other' } }
  ];
  const filters = { type: 'all', taskId: 'all', query: '', sort: 'newest' };
  assert.deepEqual(visibleSources(sources, filters).map(row => row.id), ['f2', 'f/1', 'f3']);
  assert.deepEqual(visibleSources(sources, { ...filters, query: 'calculus', type: 'notes' }).map(row => row.id), ['f2']);
  assert.deepEqual(visibleSources(sources, { ...filters, sort: 'size' }).map(row => row.id), ['f3', 'f/1', 'f2']);
  assert.equal(sourcePath(sources[0]), '/tasks/t%2F1/files/f%2F1');
  assert.equal(sourceTopic(sources[0]), 'b study guide');
  assert.deepEqual(sourceQuota(sources, null), { used: 7168, limit: 0, percent: 0, remaining: 0 });
  assert.deepEqual(sourceQuota(sources, { used: 150, limit: 100 }), { used: 150, limit: 100, percent: 100, remaining: 0 });
});

test('React Sources validates an entire multipart upload before sending it', async () => {
  const { buildSourceUpload } = await import('../src/app/(workspace)/workspace/sources/source-data.ts');
  const text = new File(['hello'], 'sample.MD', { type: 'application/octet-stream' });
  const form = buildSourceUpload([text, new File(['pdf'], 'sample.pdf')]);
  assert.deepEqual(form.getAll('files').map(file => [file.name, file.type]), [
    ['sample.MD', 'text/markdown'], ['sample.pdf', 'application/pdf']
  ]);
  assert.throws(() => buildSourceUpload([text, new File([], 'bad.md')]), /up to 1 MB/);
  assert.throws(() => buildSourceUpload(Array(5).fill(text)), /up to 4 files/);
});

test('React Sources retries the guarded preview endpoint and preserves plain extracted text and limits', async t => {
  const { readSourcePreview } = await import('../src/app/(workspace)/workspace/sources/source-data.ts');
  const path = '/tasks/task1/files/file1';
  const controller = new AbortController();
  const preview = { name: 'task.md', text: 'Line <unsafe> & "quoted"\nsecond line', chars: 200015, words: 420, truncated: true };
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, request) => {
    assert.equal(url, `${path}/preview`);
    assert.deepEqual(request, { cache: 'no-store', signal: controller.signal });
    if (fetchMock.mock.callCount() === 0) return Response.json({ error: 'source has no readable text' }, { status: 422 });
    if (fetchMock.mock.callCount() === 1) return Response.json({ preview });
    return Response.json({ preview: { ...preview, chars: 'bogus' } });
  });
  await assert.rejects(readSourcePreview(path, controller.signal), /No readable text/);
  assert.deepEqual(await readSourcePreview(path, controller.signal), preview);
  await assert.rejects(readSourcePreview(path, controller.signal), /Could not read the source preview/);
});

test('React Sources projects task files without losing metadata and groups only the visible rows', async () => {
  const { taskSources, visibleSources, sourcesByTask, sourceBytes, sourceQuota, sourceRemoval, confirmSourceRemoval } =
    await import('../src/app/(workspace)/workspace/sources/source-data.ts');
  const tasks = [
    { id: 'one', title: 'Review <topic>', course: 'Calculus', status: 'doing', dueAt: '2030-02-10T10:00:00Z', estMins: 45, files: [
      { id: 'a', originalName: 'alpha.pdf', size: 2048, uploadedAt: '2026-02-03' },
      { id: 'b', originalName: 'notes.md', size: 1024, uploadedAt: '2026-02-04' }
    ] },
    { id: 'two', title: 'Second & task', status: 'todo', files: [{ id: 'c', originalName: 'diagram.png', size: 4096, uploadedAt: '2026-02-01' }] }
  ];
  const sources = taskSources(tasks), view = { type: 'all', taskId: 'all', query: '', sort: 'newest' };
  const ids = patch => visibleSources(sources, { ...view, ...patch }).map(source => source.id);
  assert.equal(sources[1].task, tasks[0]);
  assert.equal(sources[1].uploadedAt, '2026-02-04');
  assert.deepEqual(ids({ type: 'pdf' }), ['a']);
  assert.deepEqual(ids({ type: 'other' }), ['c']);
  assert.deepEqual(ids({ sort: 'oldest' }), ['c', 'a', 'b']);
  assert.deepEqual(ids({ sort: 'name' }), ['a', 'c', 'b']);
  assert.deepEqual(ids({ taskId: 'two' }), ['c']);
  assert.deepEqual(ids({ query: 'calculus' }), ['b', 'a']);
  assert.deepEqual(ids({ query: 'diagram' }), ['c']);
  assert.deepEqual([...sourcesByTask(visibleSources(sources, view))].map(([id, rows]) => [id, rows.map(source => source.id)]), [
    ['one', ['b', 'a']], ['two', ['c']]
  ]);
  const quota = sourceQuota(sources, { used: 7168, limit: 1048576 });
  assert.equal(Math.round(quota.percent), 1);
  assert.equal(sourceBytes(quota.used), '7 KB');
  assert.equal(sourceBytes(quota.limit), '1.0 MB');
  assert.equal(sourceBytes(quota.remaining), '1017 KB');
  assert.match(confirmSourceRemoval(sources.slice(0, 2), true), /Delete 2 selected sources/);
  assert.deepEqual(sources.slice(0, 2).map(sourceRemoval), [
    { url: '/tasks/one/files/a', method: 'DELETE' }, { url: '/tasks/one/files/b', method: 'DELETE' }
  ]);
});

const chrome = [
  process.env.PAGELM_CHROME_PATH,
  '/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(file => file && existsSync(file));

test('React Sources reader, upload and Planner dialogs and reminders work without the compatibility runtime', {
  skip: !chrome && 'Chromium not installed', timeout: 30000
}, async t => {
  const result = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { createElement as h } from 'react';
      import { createRoot } from 'react-dom/client';
      import SourcesPage from './src/app/(workspace)/workspace/sources/SourcesPage';
      import PlannerPage from './src/app/(workspace)/workspace/planner/PlannerPage';
      import { PlannerReminders } from './src/app/(workspace)/workspace/planner/PlannerReminders';
      (${browserFixture.toString()})({ h, createRoot, SourcesPage, PlannerPage, PlannerReminders });
    ` },
    jsx: 'automatic', bundle: true, write: false, loader: { '.css': 'empty' },
    format: 'iife', define: { 'process.env.NODE_ENV': '"production"' }
  });
  const server = createServer((req, res) => {
    if (req.url === '/fixture.js') {
      res.writeHead(200, { 'content-type': 'text/javascript' }).end(result.outputFiles[0].text);
    } else {
      res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><meta charset="utf-8"><div id="fixture"></div><p id="result"></p><script src="/fixture.js"></script>');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); });
  const child = spawn(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-background-networking',
    '--dump-dom', '--virtual-time-budget=14000', `http://127.0.0.1:${server.address().port}`], { stdio: ['ignore', 'pipe', 'ignore'] });
  t.after(() => { child.kill(); });
  let html = '';
  child.stdout.setEncoding('utf8').on('data', chunk => { html += chunk; });
  const code = await new Promise((resolve, reject) => { child.on('close', resolve); child.on('error', reject); });
  assert.equal(code, 0);
  assert.match(html, /<p id="result">passed<\/p>/, html.match(/<p id="result">[\s\S]*?<\/p>/)?.[0] ?? html.slice(-1500));
});

function browserFixture({ h, createRoot, SourcesPage, PlannerPage, PlannerReminders }) {
  const task = {
    id: 'task-one', title: 'Review <topic>', course: 'Calculus', status: 'doing', dueAt: '2030-02-10T10:00:00Z', estMins: 45,
    plan: { slots: [{ id: 'slot-one', start: '2030-02-09T10:00:00Z', end: '2030-02-09T10:45:00Z' }] },
    files: [
      { id: 'one', originalName: 'notes.md', size: 1024, mimeType: 'text/markdown', uploadedAt: '2026-02-04' },
      { id: 'two', originalName: 'alpha.pdf', size: 2048, mimeType: 'application/pdf', uploadedAt: '2026-02-03' }
    ]
  };
  const text = 'Line <unsafe> & "quoted"\n' + 'Long preview text. '.repeat(110);
  const requests = [], notices = [], confirmMessages = [], opened = [], studyActions = [];
  let previewReady = false, allowDelete = false, copied = '', upload;
  let pendingReminder, pendingTask, pendingMaterials, deferredTaskLoads;
  let studySession, stopFails = true;
  const json = (body, status = 200) => Response.json(body, { status });
  window.confirm = message => { confirmMessages.push(message); return allowDelete; };
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: value => { copied = value; } } });
  window.WebSocket = class {
    constructor(url) {
      opened.push(this);
      this.url = String(url);
      setTimeout(() => this.onopen?.(), 0);
    }
    emit(value) { this.onmessage?.({ data: JSON.stringify(value) }); }
    close() { this.onclose?.(); }
  };
  window.XMLHttpRequest = class {
    upload = {};
    open(method, url) { this.method = method; this.url = url; }
    abort() {}
    send(form) {
      upload = { method: this.method, url: this.url, values: form.getAll('files') };
      task.files.push({ id: 'uploaded', originalName: upload.values[0].name, mimeType: upload.values[0].type, size: upload.values[0].size });
      this.status = 200;
      setTimeout(() => this.onload(), 0);
    }
  };
  window.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET', body = options.body && JSON.parse(options.body);
    requests.push({ url, method, body });
    if (url === '/tasks' && method === 'GET') {
      if (deferredTaskLoads) return new Promise(resolve => { deferredTaskLoads.push(resolve); });
      const used = task.files.reduce((sum, file) => sum + file.size, 0);
      return json({ tasks: [task], storage: { used, limit: 1048576 } });
    }
    if (url === '/tasks' && method === 'POST') {
      return new Promise(resolve => { pendingTask = resolve; });
    }
    if (String(url).endsWith('/preview')) {
      return previewReady
        ? json({ preview: { name: 'notes.md', text, chars: 200000, words: 420, truncated: true } })
        : json({ error: 'source has no readable text' }, 422);
    }
    if (url.startsWith('/tasks/task-one/files/') && method === 'DELETE') {
      task.files = task.files.filter(file => !url.endsWith(`/${file.id}`));
      return json({ ok: true });
    }
    if (url === '/tasks/task-one' && method === 'PATCH') {
      if (body.title === 'Conflict') return json({ error: 'conflict' }, 409);
      Object.assign(task, body);
      return json({ ok: true });
    }
    if (url === '/tasks/task-one/materials') {
      return body.type === 'flashcards' ? json({ materials: [{ front: '<Question>', back: 'Answer' }] })
        : new Promise(resolve => { pendingMaterials = resolve; });
    }
    if (url === '/flashcards') return json({ ok: true });
    if (url.startsWith('/sessions?')) return json({ sessions: studySession ? [studySession] : [], next: null });
    if (url === '/sessions/start') {
      studySession = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', startedAt: '2030-02-09T10:00:00Z', ...body };
      return json({ ok: true });
    }
    if (url.endsWith('/stop')) {
      if (stopFails) return json({ error: 'conflict' }, 409);
      studySession = null;
      return json({ ok: true });
    }
    if (url === '/reminders/schedule') return new Promise(resolve => { pendingReminder = resolve; });
    if (url.startsWith('/slots/')) return json({ ok: true });
    if (url === '/tasks/task-one' && method === 'DELETE') return json({ ok: true });
    throw new Error(`Unexpected request ${method} ${url}`);
  };
  const root = createRoot(document.getElementById('fixture'));
  const props = { ready: true, layout: 'workspace', toast: message => notices.push(message),
    onStudy: (action, source) => studyActions.push({ action, source }), navigate() {} };
  const mount = View => root.render(h(PlannerReminders, { ready: true }, h(View, props)));
  const assert = (value, label) => { if (!value) throw new Error(label); };
  const until = async (check, label) => {
    const end = Date.now() + 1000;
    while (Date.now() < end) {
      const value = check();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 12));
    }
    throw new Error(label);
  };
  const find = (scope, selector, label) => until(() => scope.querySelector(selector), label ?? `Missing ${selector}`);
  const button = (scope, label) => until(() => [...scope.querySelectorAll('button')].find(node =>
    node.textContent.trim() === label || node.getAttribute('aria-label') === label), `Missing button ${label}`);
  const choose = (node, value) => {
    if (node.tagName === 'SELECT') {
      node.value = value;
      node.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(node, value);
    node.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const submit = form => form.dispatchEvent(new SubmitEvent('submit', { cancelable: true, bubbles: true }));
  const request = (url, method = 'POST') => requests.filter(entry => entry.url === url && entry.method === method).at(-1);
  const close = async dialog => {
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    await until(() => !document.querySelector('dialog'), 'Dialog did not close');
  };
  void (async () => {
    mount(SourcesPage);
    const trigger = await button(document, 'Open notes.md');
    assert(document.querySelector('[role=progressbar]').getAttribute('aria-valuenow') === '0', 'Storage quota missing');
    assert(document.body.textContent.includes('In progress') && document.body.textContent.includes('Calculus'), 'Task metadata missing');
    trigger.click();
    let dialog = await find(document, 'dialog[open]');
    await until(() => dialog.textContent.includes('No readable text was found'), 'Missing preview error');
    previewReady = true;
    (await button(dialog, 'Try again')).click();
    await until(() => dialog.textContent.includes('420 words'), 'Missing recovered preview');
    assert(dialog.textContent.includes('About 2 min read') && dialog.textContent.includes('Preview limited'), 'Missing reading estimate or truncation notice');
    assert(!dialog.querySelector('unsafe') && dialog.innerHTML.includes('&lt;unsafe&gt;'), 'Unsafe markup in reader');
    assert(dialog.querySelector('a[download]').getAttribute('href') === '/tasks/task-one/files/one', 'Download endpoint changed');
    for (const label of ['Quiz', 'Flashcards', 'SmartNotes', 'Ask about this source']) await button(dialog, label);
    dialog.querySelector('.source-reader-toggle').click();
    await until(() => dialog.querySelector('pre').textContent === text, 'Expand preview failed');
    dialog.querySelector('.source-reader-toggle').click();
    await until(() => dialog.querySelector('pre').textContent.endsWith('…'), 'Collapse preview failed');
    (await button(dialog, 'Copy text')).click();
    await until(() => copied === text && notices.includes('Extracted text copied.'), 'Copy preview failed');
    await close(dialog);
    assert(document.activeElement === trigger, 'Reader failed to restore focus');
    assert(document.querySelector('.source-snippet').textContent.includes('<unsafe>'), 'Preview snippet missing');
    (await button(document, 'SmartNotes from notes.md')).click();
    await until(() => studyActions.length, 'Study action did not navigate');
    const notes = studyActions[0];
    assert(notes.action === 'notes' && notes.source.path === '/tasks/task-one/files/one' && notes.source.topic === 'notes', 'Study handoff lost the selected source');
    choose(document.querySelector('#sourceGroupBy'), 'task');
    await find(document, '.source-group');
    choose(document.querySelector('#librarySearch'), 'calculus');
    await until(() => document.querySelector('#sourceSummary').textContent.includes('Search: calculus'), 'Search chip missing');
    (await button(document, 'Clear filters')).click();
    (await button(document, 'Select all shown')).click();
    await until(() => document.body.textContent.includes('2 selected'), 'Select all failed');
    (await button(document, 'Clear selection')).click();
    await until(() => !document.querySelector('.source-bulk-delete'), 'Clear selection failed');
    for (const checkbox of document.querySelectorAll('.source-select')) checkbox.click();
    (await button(document, 'Delete selected')).click();
    assert(confirmMessages.at(-1).includes('Delete 2 selected sources') && !request('/tasks/task-one/files/one', 'DELETE'), 'Bulk confirmation bypassed');
    allowDelete = true;
    (await button(document, 'Delete selected')).click();
    await until(() => document.body.textContent.includes('Your source shelf is empty'), 'Delete did not refresh the shelf');
    assert(request('/tasks/task-one/files/one', 'DELETE') && request('/tasks/task-one/files/two', 'DELETE'), 'File delete endpoint changed');
    choose(document.querySelector('#sourceTask'), 'task-one');
    const input = document.querySelector('input[type=file]');
    const transfer = new DataTransfer();
    transfer.items.add(new File(['hello'], 'sample.md', { type: 'application/octet-stream' }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await until(() => document.body.textContent.includes('Uploaded · 1 KB') && upload, 'Upload queue failed');
    assert(upload.url === '/tasks/task-one/files' && upload.method === 'POST' && upload.values[0].type === 'text/markdown', 'Upload contract changed');
    await button(document, 'Open sample.md');

    mount(PlannerPage);
    (await button(document, 'Edit Review <topic>')).click();
    dialog = await find(document, 'dialog[open]');
    choose(dialog.querySelector('[name=title]'), 'Conflict');
    submit(dialog.querySelector('form'));
    await until(() => dialog.textContent.includes('This task changed'), 'Missing task conflict');
    choose(dialog.querySelector('[name=title]'), 'Updated title');
    choose(dialog.querySelector('[name=minutes]'), '90');
    submit(dialog.querySelector('form'));
    await until(() => !document.querySelector('dialog'), 'Edit did not close');
    const edit = request('/tasks/task-one', 'PATCH').body;
    assert(edit.title === 'Updated title' && edit.estMins === 90 && edit.expected.title === 'Review <topic>' &&
      edit.expected.estMins === 45 && edit.dueAt === undefined, 'Task edit lost its optimistic concurrency preconditions');
    (await button(document, 'Create study materials for Updated title')).click();
    dialog = await find(document, 'dialog[open]');
    choose(dialog.querySelector('select'), 'flashcards');
    submit(dialog.querySelector('form'));
    (await button(dialog, 'Save card')).click();
    await button(dialog, 'Saved');
    assert(request('/tasks/task-one/materials').body.type === 'flashcards' && request('/flashcards').body.question === '<Question>' &&
      request('/flashcards').body.tag === 'Updated title' && dialog.innerHTML.includes('&lt;Question&gt;'), 'Generated card contract or escaping changed');
    choose(dialog.querySelector('select'), 'summary');
    submit(dialog.querySelector('form'));
    await until(() => pendingMaterials, 'Materials request never started');
    await close(dialog);
    (await button(document, 'Create study materials for Updated title')).click();
    dialog = await find(document, 'dialog[open]');
    pendingMaterials(json({ materials: 'Previous task result' }));
    await new Promise(resolve => setTimeout(resolve, 30));
    assert(!dialog.textContent.includes('Previous task result'), 'A closed dialog loaded a stale result');
    await close(dialog);

    (await button(document, 'Study Updated title')).click();
    dialog = await find(document, 'dialog[open]');
    await until(() => dialog.textContent.includes('No active sessions'), 'Study session list did not load');
    choose(dialog.querySelector('[name=slot]'), 'slot-one');
    submit(dialog.querySelector('#liveStudyStart'));
    const stop = await find(dialog, '.live-study-session');
    assert(request('/sessions/start').body.slotId === 'slot-one', 'Start did not send the selected slot');
    choose(stop.querySelector('[name=minutes]'), '17');
    stop.querySelector('[name=completed]').click();
    submit(stop);
    await until(() => dialog.textContent.includes('Refresh the list'), 'Stop conflict was not displayed');
    assert(stop.querySelector('[name=minutes]').value === '17', 'A failed stop erased minutes worked');
    stopFails = false;
    submit(stop);
    await until(() => dialog.textContent.includes('No active sessions'), 'Stopping did not refresh sessions');
    const stopped = request('/sessions/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/stop').body;
    assert(stopped.minutesWorked === 17 && stopped.completed, 'Stop did not send minutes and completion');
    await close(dialog);
    allowDelete = false;
    const skipSlot = await button(document, 'Skip and reschedule');
    skipSlot.click();
    assert(!request('/slots/task-one/slot-one', 'PATCH'), 'Skip confirmation bypassed');
    allowDelete = true;
    skipSlot.click();
    await until(() => request('/slots/task-one/slot-one', 'PATCH')?.body.skip, 'Skip did not reschedule the slot');
    const remove = await button(document, 'Remove Updated title');
    await until(() => !remove.disabled, 'Planner mutation never settled');
    allowDelete = false;
    remove.click();
    assert(!request('/tasks/task-one', 'DELETE') && confirmMessages.at(-1).includes('sources, study sessions and reminders'), 'Task removal confirmation bypassed');
    allowDelete = true;
    remove.click();
    await until(() => request('/tasks/task-one', 'DELETE'), 'Task removal endpoint changed');

    const taskForm = document.querySelector('#taskForm');
    await until(() => !taskForm.querySelector('button').disabled, 'Planner mutation never settled');
    choose(taskForm.querySelector('[name=title]'), 'First task');
    choose(taskForm.querySelector('[name=due]'), '2030-02-04T12:00');
    submit(taskForm);
    await until(() => pendingTask, 'Task creation never started');
    choose(taskForm.querySelector('[name=title]'), 'Next task');
    pendingTask(json({ ok: true }));
    await until(() => !taskForm.querySelector('button').disabled, 'Task creation never settled');
    assert(taskForm.querySelector('[name=title]').value === 'Next task', 'Task creation erased edits made in flight');

    const reminders = document.querySelector('#liveReminderDetails');
    reminders.querySelector('summary').click();
    const form = reminders.querySelector('form');
    choose(form.querySelector('[name=text]'), 'Review notes');
    choose(form.querySelector('[name=due]'), '2030-01-01T12:00');
    submit(form);
    await until(() => pendingReminder, 'Reminder scheduling never started');
    choose(form.querySelector('[name=text]'), 'Next reminder');
    pendingReminder(json({ ok: true }));
    await until(() => notices.includes('Reminder scheduled.'), 'Reminder scheduling did not complete');
    assert(form.querySelector('[name=text]').value === 'Next reminder', 'Reminder scheduling erased edits made in flight');
    assert(request('/reminders/schedule').body.scheduledFor === new Date('2030-01-01T12:00').toISOString(), 'Reminder date did not round trip');
    const socket = opened.at(-1);
    socket.emit({ type: 'ready', cursor: 10 });
    socket.emit({ type: 'reminder', seq: 11, text: '<img src=x>' });
    socket.emit({ type: 'daily.digest', seq: 12, message: 'Your daily summary' });
    const notice = await find(document, '.live-reminder-notice:not([hidden])');
    assert(!notice.querySelector('img') && notice.textContent.includes('<img src=x>'), 'Reminder content was not rendered as text');
    (await button(notice, 'Dismiss')).click();
    await until(() => notice.textContent.includes('Your daily summary'), 'Dismissing did not advance the queue');
    deferredTaskLoads = [];
    taskForm.querySelector('[name=title]').focus();
    await until(() => deferredTaskLoads.length === 1, 'Remote planner refresh never started');
    socket.emit({ type: 'task.updated', seq: 13 });
    await until(() => deferredTaskLoads.length === 2, 'Second remote refresh never started');
    task.title = 'Remote task title';
    deferredTaskLoads[1](json({ tasks: [task] }));
    await button(document, 'Edit Remote task title');
    deferredTaskLoads[0](json({ tasks: [{ ...task, title: 'Outdated task title' }] }));
    await new Promise(resolve => setTimeout(resolve, 30));
    assert(!document.body.textContent.includes('Outdated task title'), 'An outdated response replaced newer tasks');
    assert(document.activeElement === taskForm.querySelector('[name=title]') && taskForm.querySelector('[name=title]').value === 'Next task',
      'Refreshing remote tasks changed focus or erased the draft');
    const list = document.querySelector('[role=tab][aria-selected=true]');
    list.focus();
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    const calendar = await until(() => {
      const selected = document.querySelector('[role=tab][aria-selected=true]');
      return selected.textContent === 'Calendar' && selected;
    }, 'Arrow key did not select Calendar');
    assert(calendar.textContent === 'Calendar' && document.activeElement === calendar, 'Arrow key did not select and focus Calendar');
    await find(document, '.studio-calendar-toolbar');
    await until(() => document.querySelector('[aria-label="Selected day"]').textContent.includes('Study · Remote task title'), 'Calendar lost its study event');
    calendar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await until(() => list.getAttribute('aria-selected') === 'true' && document.activeElement === list, 'Home did not return to List');
    document.getElementById('result').textContent = 'passed';
  })().catch(error => { document.getElementById('result').textContent = error.stack; });
}
