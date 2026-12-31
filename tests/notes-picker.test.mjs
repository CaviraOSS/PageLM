import { existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readAppearance, readGuides, guideHint, guideKey, appearanceKey, noteInput } from '../src/app/(workspace)/workspace/smartnotes/notes-settings.ts';
import { notesJob, pdfPath, startNotesJob, resumeNotesJob, clearNotesResult } from '../src/app/(workspace)/workspace/smartnotes/notes-job.ts';

const directory = 'src/app/(workspace)/workspace/smartnotes/';
const read = name => {
  const path = directory + name;
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
};
const page = read('SmartNotesPage.tsx');
const picker = read('NotesStylePicker.tsx');
const settings = read('notes-settings.ts');
const job = read('notes-job.ts');

test('the SmartNotes route owns the source wizard and export in React', () => {
  assert.match(read('page.tsx'), /<SmartNotesPage\b/);
  assert.doesNotMatch(read('page.tsx'), /WorkspacePage/);
  for (const label of ['Source material', 'My notes', 'Planner attachment', 'Generate PDF', 'Export text', 'Download PDF', 'Saved PDFs']) {
    assert.ok(page.includes(label), label);
  }
  assert.match(page, /\/tasks\b/);
  assert.match(page, /pagelm-access-notes/);
  assert.doesNotMatch(page + picker, /(?:dangerouslySetInnerHTML|\.innerHTML|querySelector)/);
});

test('the PDF component layout catalog is searchable, filterable and optional', () => {
  assert.match(page, /<NotesStylePicker\b/);
  assert.match(picker, /\/smartnotes\/styles/);
  for (const text of ['PDF component style', 'Search styles', 'All categories', 'No styles match these filters', 'Clear filters', 'Show all', 'Show fewer styles', 'Loading PDF component styles', 'You can still generate with the default layout', 'Retry']) {
    assert.ok(picker.includes(text), text);
  }
  assert.match(picker, /aria-live="polite"/);
  assert.match(picker, /name="pdf_style"/);
  assert.match(picker, /event\.key === 'Enter'.*event\.preventDefault\(\)/);
  assert.match(picker, /defaultStyle/);
  assert.match(settings, /style \? \{ style \}/);
});

test('guide and PDF appearance controls preserve separate settings and job results', () => {
  assert.match(settings, /pagelm\.smartnotes\.guide/);
  assert.match(settings, /pagelm\.smartnotes\.appearance/);
  assert.match(settings, /topic:.*source:/s);
  assert.match(settings, /350–600 teaching words.*800–1,250 teaching words.*1,600–2,400 teaching words/s);
  assert.match(settings, /10–11 chapters.*11–13 chapters.*13–15 chapters/s);
  assert.match(settings, /guide\.length \? \{ guide \}/);
  for (const text of ['Match source', 'Generate cover and chapter art', 'PDF appearance', 'Appearance preview', 'Picking a palette clears your custom color']) {
    assert.ok(page.includes(text), text);
  }
  assert.match(page, /data-paper=.*data-design=/);
  assert.match(page, /name="notes_detail".*disabled=\{!guide\.length\}/);
  assert.match(job, /\/ws\/smartnotes\?noteId=/);
  assert.match(job, /\/storage\/smartnotes\/.*\.pdf/);
});

test('saved notes settings round-trip and replay a guide with its selected PDF options', async t => {
  const id = 'a3c23af3-b84e-464a-a303-b0209996ea37';
  const pendingKey = 'pagelm.smartnotes.pending';
  const stream = `/ws/smartnotes?noteId=${id}`;
  const saved = new Map([
    [guideKey, JSON.stringify({ topic: { length: 'extended', detail: 'in-depth' }, source: { length: 'invalid', detail: 'invalid' } })],
    [appearanceKey, JSON.stringify({ surface: 'mild-dark', design: 'nothing', palette: 'sunset', accent: '#4050B0' })],
    [pendingKey, JSON.stringify({ id, book: true })],
  ]);
  const storage = { getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) };
  const sockets = [];
  const globals = {
    localStorage: storage,
    sessionStorage: storage,
    location: { origin: 'https://page.test' },
    WebSocket: class {
      constructor(url) { this.url = String(url); sockets.push(this); }
      receive(value) { this.onmessage({ data: JSON.stringify(value) }); }
      close() {}
    },
  };
  const prior = Object.entries(globals).map(([key, value]) => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    return [key, descriptor];
  });
  t.after(() => { for (const [key, descriptor] of prior) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; });
  const current = notesJob.getSnapshot;
  const guide = readGuides();
  assert.deepEqual(guide, { topic: { length: 'extended', detail: 'in-depth' }, source: { length: '', detail: 'explained' } });
  assert.match(guideHint(guide.topic), /20\+ PDF pages across 13–15 chapters/);
  assert.match(guideHint(guide.source), /Let your source set the length/);
  const appearance = readAppearance();
  const input = noteInput({ topic: 'Water cycle' }, appearance, true, guide.topic, 'dark-carbon');
  assert.deepEqual(input, { topic: 'Water cycle', theme: 'sunset', illustrations: true, guide: guide.topic,
    appearance: { surface: 'mild-dark', design: 'nothing', accent: '#4050b0' }, style: 'dark-carbon' });
  const attachment = noteInput({ filePath: '/workspace/test-attachment' }, appearance, false, guide.source, '');
  assert.ok(!('guide' in attachment) && !('style' in attachment));
  resumeNotesJob();
  resumeNotesJob();
  assert.equal(sockets.length, 1);
  assert.equal(sockets[0].url, `wss://page.test${stream}`);
  assert.match(current().status, /in-depth guide/);
  sockets[0].receive({ type: 'phase', value: 'chapters', completed: 3, total: 13 });
  assert.equal(current().status, 'Writing chapters… 3 of 13 complete.');
  sockets[0].receive({ type: 'file', file: pdfPath(id), pages: 24 });
  assert.equal(current().status, 'Your 24-page guide is ready.');
  assert.equal(current().file, pdfPath(id));
  assert.equal(saved.has(pendingKey), false);
  clearNotesResult(pdfPath(id));
  assert.equal(current().file, '');
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests++;
    assert.equal(url, '/smartnotes');
    assert.deepEqual(JSON.parse(options.body), input);
    return Response.json({ stream, noteId: id }, { status: 202 });
  });
  await Promise.all([startNotesJob(input), startNotesJob(input)]);
  assert.equal(requests, 1);
  sockets[1].receive({ type: 'error', error: 'storage full' });
  assert.match(current().error, /Generated-file storage is full/);
  assert.equal(current().busy, false);
  assert.equal(saved.has(pendingKey), false);
});
