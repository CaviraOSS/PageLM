import assert from 'node:assert/strict';
import test from 'node:test';

test('React reminder stream refreshes, resumes and ignores repeated or malformed delivery', async () => {
  const { subscribePlannerReminders } = await import('../src/app/(workspace)/workspace/planner/reminder-stream.ts');
  const opened = [], scheduled = new Map(), received = [], lifecycle = new EventTarget();
  const stop = subscribePlannerReminders({
    href: 'https://localhost/workspace/planner',
    lifecycle,
    open: url => {
      const socket = { url: String(url), close() { this.onclose?.(); } };
      opened.push(socket);
      return socket;
    },
    schedule: (fn, ms) => { scheduled.set(ms, fn); return () => scheduled.delete(ms); },
    status: value => received.push(['connected', value]),
    refresh: () => received.push(['refresh']),
    notice: message => received.push(['notice', message])
  });
  const first = opened[0];
  assert.equal(first.url, 'wss://localhost/ws/planner');
  first.onopen();
  const emit = (socket, body) => socket.onmessage({ data: body });
  emit(first, '{"type":"ready","cursor":10}');
  emit(first, 'null');
  emit(first, '{"type":"task.updated","seq":11}');
  emit(first, '{"type":"reminder","seq":12,"text":"<img src=x>"}');
  emit(first, '{"type":"reminder","seq":12,"text":"duplicate"}');
  assert.deepEqual(received, [['connected', true], ['refresh'], ['refresh'], ['notice', '<img src=x>']]);
  first.onclose();
  assert.deepEqual([...scheduled.keys()], [1000]);
  const retry = scheduled.get(1000); scheduled.delete(1000); retry();
  assert.equal(opened[1].url, 'wss://localhost/ws/planner?after=12');
  emit(opened[1], '{"type":"evening.review","seq":13,"message":"Review"}');
  lifecycle.dispatchEvent(new Event('pagehide'));
  assert.equal(scheduled.size, 0);
  lifecycle.dispatchEvent(new Event('pageshow'));
  assert.equal(opened[2].url, 'wss://localhost/ws/planner?after=13');
  stop();
  lifecycle.dispatchEvent(new Event('pageshow'));
  assert.equal(opened.length, 3);
});

test('React planner edits compare original values only for fields the user changes', async () => {
  const { localDate, taskChanges, taskFields } = await import('../src/app/(workspace)/workspace/planner/task-data.ts');
  const task = { id: 'task', title: 'Study <topic>', dueAt: '2030-03-20T11:30:59.000Z', estMins: 60, status: 'doing' };
  const due = localDate(new Date(task.dueAt));
  assert.deepEqual(taskChanges(task, { title: 'New title', due, minutes: '90' }), {
    changes: { title: 'New title', estMins: 90 },
    expected: { title: 'Study <topic>', estMins: 60 }
  });
  assert.deepEqual(taskChanges(task, { title: task.title, due, minutes: '60' }), { changes: {}, expected: {} });
  assert.equal(taskFields({ title: ' ', due, minutes: '60' }), null);
  assert.equal(taskFields({ title: task.title, due, minutes: '1.5' }), null);
});

test('React reminder scheduling keeps local date semantics and only attaches an available task', async () => {
  const { reminderFields, requestJson, slotPath, taskDeletePrompt } = await import('../src/app/(workspace)/workspace/planner/task-data.ts');
  const draft = { text: ' Review notes ', due: '2030-01-01T12:00', task: 'task/one' };
  const task = { id: 'task/one', title: 'Review <topic>' };
  const scheduledFor = new Date(draft.due).toISOString();
  assert.deepEqual(reminderFields(draft, []), { text: 'Review notes', scheduledFor });
  assert.deepEqual(reminderFields(draft, [task]), { text: 'Review notes', scheduledFor, taskId: task.id });
  assert.deepEqual(JSON.parse(requestJson('POST', reminderFields(draft, [task])).body), { text: 'Review notes', scheduledFor, taskId: task.id });
  assert.equal(reminderFields({ ...draft, text: ' ' }, [task]), null);
  assert.equal(reminderFields({ ...draft, due: 'invalid' }, [task]), null);
  assert.equal(slotPath(task.id, 'slot/one'), '/slots/task%2Fone/slot%2Fone');
  assert.match(taskDeletePrompt(task), /Delete "Review <topic>".*sources, study sessions and reminders/);
});

test('React reminders back off to 30 seconds and detach the delivery handlers on pause', async () => {
  const { subscribePlannerReminders } = await import('../src/app/(workspace)/workspace/planner/reminder-stream.ts');
  const lifecycle = new EventTarget(), opened = [], notices = [];
  let retry;
  const stop = subscribePlannerReminders({
    href: 'http://localhost/workspace/sources', lifecycle,
    open: url => {
      const socket = { url: String(url), close() { this.onclose?.(); } };
      opened.push(socket);
      return socket;
    },
    schedule: (fn, ms) => { retry = { fn, ms }; return () => { retry = undefined; }; },
    status() {}, refresh() {}, notice: value => notices.push(value)
  });
  for (const ms of [1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
    opened.at(-1).onclose();
    assert.equal(retry.ms, ms);
    const { fn } = retry;
    retry = undefined;
    fn();
  }
  const socket = opened.at(-1);
  socket.onopen();
  socket.onmessage({ data: '{"type":"break.reminder","seq":15,"text":"Take a break"}' });
  socket.onmessage({ data: '{"type":"daily.digest","seq":16,"message":"Digest"}' });
  assert.deepEqual(notices, ['Take a break', 'Digest']);
  lifecycle.dispatchEvent(new Event('pagehide'));
  assert.equal(socket.onmessage, null);
  assert.equal(retry, undefined);
  lifecycle.dispatchEvent(new Event('pageshow'));
  assert.equal(opened.at(-1).url, 'ws://localhost/ws/planner?after=16');
  stop();
});
