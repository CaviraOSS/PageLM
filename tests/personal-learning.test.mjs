import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-learning-'));
let learning, report, video, session_store, token, owner_key, GET_learning, DELETE_learning, POST_event, POST_prefs, POST_report, GET_report, POST_video, GET_video;

before(async () => {
  process.chdir(dir);
  learning = await import('../dist/modules/ai/learning.js');
  report = await import('../dist/modules/study/report.js');
  video = await import('../dist/modules/study/video.js');
  ({ session_store } = await import('../dist/modules/auth/sessions.js'));
  ({ owner_key } = await import('../dist/modules/db/sqlite.js'));
  ({ learning_get: GET_learning, learning_delete: DELETE_learning, learning_event_post: POST_event, learning_preferences_post: POST_prefs, report_get: GET_report, report_post: POST_report, video_get: GET_video, video_post: POST_video } = await import('../dist/modules/http/studios.js'));
  token = session_store().create();
  assert.ok(token);
});

after(() => {
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

const cookies = () => ({ cookie: `fubelt.ss=${token}`, 'content-type': 'application/json' });
const request = (path, method, body) => new Request(`http://localhost${path}`, {
  method,
  headers: cookies(),
  ...(body !== undefined ? { body: JSON.stringify(body) } : {})
});

test('learning events build a mastery profile and LongMemory context', async () => {
  assert.equal(learning.get_profile(token).preferences.personalize, true);
  await learning.record_event(token, { kind: 'quiz', topic: 'Algebra', score: 2, total: 5, detail: 'Quadratic quiz' });
  await learning.record_event(token, { kind: 'exam', topic: 'Geometry', score: 4, total: 4 });
  await learning.record_event(token, { kind: 'flashcard', topic: 'Algebra', score: 1, total: 1 });
  await learning.record_event(token, { kind: 'notes', topic: 'Calculus', detail: 'Generated SmartNotes on limits' });
  const prefs = learning.save_preferences(token, { goal: 'Pass calculus', level: 'beginner', style: 'worked examples', format: 'visual', personalize: true });
  assert.equal(prefs.goal, 'Pass calculus');
  assert.equal(prefs.personalize, true);

  const profile = learning.get_profile(token);
  const algebra = profile.mastery.find(item => item.topic === 'Algebra');
  assert.equal(algebra.total, 6);
  assert.equal(algebra.correct, 3);
  assert.equal(Math.round(algebra.accuracy * 100), 50);
  assert.ok(profile.weakTopics.some(item => item.topic === 'Algebra'));
  assert.ok(profile.recommendations.some(text => /Algebra/i.test(text)));
  assert.equal(profile.preferences.style, 'worked examples');
  assert.ok(profile.events.length >= 4);
  assert.ok(profile.recommendations.length <= 5);

  const context = await learning.learning_context(owner_key(token), 'How do I solve quadratic equations?');
  assert.match(context, /Pass calculus/);
  assert.match(context, /worked examples/);
  assert.match(context, /Algebra/);
  assert.match(context, /LongMemory/i);
  assert.match(context, /Demonstrated strengths: Geometry \(100% across 4\)/);
  assert.match(context, /Adapt the depth, examples and practice/);
});

test('learning API validates sessions and payloads', async () => {
  const unauth = await GET_learning(new Request('http://localhost/learning'));
  assert.equal(unauth.status, 401);
  const bad = await POST_event(request('/learning/events', 'POST', { kind: 'unknown-kind' }));
  assert.equal(bad.status, 400);
  const too_big = await POST_event(request('/learning/events', 'POST', { kind: 'quiz', score: 10, total: 2 }));
  assert.equal(too_big.status, 400);
  const event_ok = await POST_event(request('/learning/events', 'POST', { kind: 'quiz', topic: 'Algebra', score: 5, total: 5 }));
  assert.equal(event_ok.status, 200);
  const pref_bad = await POST_prefs(request('/learning/preferences', 'POST', { style: 'x'.repeat(1000) }));
  assert.equal(pref_bad.status, 400);
  const pref_ok = await POST_prefs(request('/learning/preferences', 'POST', { goal: 'Master geometry', personalize: false }));
  assert.equal(pref_ok.status, 200);
  assert.equal((await pref_ok.json()).preferences.goal, 'Master geometry');
  const profile = await GET_learning(request('/learning', 'GET'));
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).preferences.personalize, false);
  assert.equal(await learning.learning_context(owner_key(token), 'anything'), '');
  const cleared = await DELETE_learning(request('/learning', 'DELETE'));
  assert.equal(cleared.status, 200);
  assert.equal(learning.get_profile(token).events.length, 0);
});

const valid_report = {
  title: 'Bonding briefing', subtitle: 'How atoms stick together', kind: 'study-guide',
  sections: [
    { heading: 'Ionic bonds', summary: 'Electrons transfer.', bullets: ['Metal plus non-metal', 'Lattice held by attraction'] },
    { heading: 'Covalent bonds', summary: 'Electrons are shared.', bullets: ['Non-metals', 'Polar when sharing is unequal'] }
  ],
  keyTerms: [{ term: 'Electronegativity', definition: 'Pull on shared electrons.' }],
  questions: [{ question: 'Why does NaCl conduct when molten?', answer: 'Ions become mobile.' }]
};
const valid_video = {
  title: 'Bonding in motion', subtitle: 'A quick visual overview', style: 'editorial',
  slides: [
    { title: 'Why bonds form', narration: 'Atoms bond to reach a lower energy state.', bullets: ['Energy drops', 'Stability rises'], visual: 'Atoms settling into a lattice' },
    { title: 'Ionic transfer', narration: 'Sodium gives an electron to chlorine.', bullets: ['Na loses one', 'Cl gains one'], visual: 'Electron moving between atoms' },
    { title: 'Covalent sharing', narration: 'Atoms share pairs of electrons.', bullets: ['Shared pairs', 'Can be polar'], visual: 'Two atoms sharing electron clouds' }
  ]
};

test('reports generate against a schema, include personal context and persist per owner', async () => {
  let seen;
  const ask = async (prompt, topic, env, history, format) => {
    seen = { prompt, topic, format };
    return JSON.stringify(valid_report);
  };
  const input = report.report_input.parse({ topic: 'Chemical bonding', kind: 'study-guide' });
  const generated = await report.generate_report(input, ask, 'Learner prefers worked examples');
  assert.equal(generated.title, 'Bonding briefing');
  assert.match(seen.prompt, /worked examples/);
  assert.match(seen.prompt, /study guide|study-guide/i);
  assert.equal(seen.topic, 'Chemical bonding');
  assert.equal(seen.format.properties.sections.type, 'array');
  const saved = report.save_report('owner-a', input.topic, input.kind, generated);
  assert.ok(saved.id);
  assert.equal(report.list_reports('owner-a').length, 1);
  assert.equal(report.list_reports('owner-b').length, 0);
  assert.equal(report.get_report('owner-a', saved.id).report.title, 'Bonding briefing');
  assert.equal(report.delete_report('owner-b', saved.id), false);
  assert.equal(report.delete_report('owner-a', saved.id), true);

  await assert.rejects(report.generate_report(input, async () => 'not json', ''), /report generation failed/);
});

test('video overviews validate slides and persist per owner', async () => {
  let seen;
  const ask = async (prompt, topic, env, history, format) => {
    seen = { prompt, topic, format };
    return JSON.stringify(valid_video);
  };
  const input = video.video_input.parse({ topic: 'Chemical bonding' });
  const generated = await video.generate_video(input, ask, 'Learner is visual');
  assert.equal(generated.slides.length, 3);
  assert.equal(generated.slides[0].narration, 'Atoms bond to reach a lower energy state.');
  assert.match(seen.prompt, /Learner is visual/);
  assert.equal(seen.topic, 'Chemical bonding');
  assert.equal(seen.format.properties.slides.type, 'array');
  const saved = video.save_video('owner-a', input.topic, generated);
  assert.equal(video.list_videos('owner-a').length, 1);
  assert.equal(video.list_videos('owner-b').length, 0);
  assert.equal(video.get_video('owner-a', saved.id).video.title, 'Bonding in motion');
  assert.equal(video.delete_video('owner-a', saved.id), true);
  await assert.rejects(video.generate_video(input, async () => JSON.stringify({ ...valid_video, slides: [] }), ''), /video generation failed/);
});

test('report and video API endpoints enforce auth, validation and listing', async () => {
  assert.equal((await POST_report(new Request('http://localhost/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'Bonding' }) }))).status, 401);
  assert.equal((await POST_video(new Request('http://localhost/video', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic: 'Bonding' }) }))).status, 401);
  assert.equal((await POST_report(request('/report', 'POST', { topic: '' }))).status, 400);
  assert.equal((await POST_report(request('/report', 'POST', { topic: 'Bonding', kind: 'nope' }))).status, 400);
  assert.equal((await POST_video(request('/video', 'POST', { topic: 'Bonding', extra: true }))).status, 400);
  assert.equal((await GET_report(request('/report', 'GET'))).status, 200);
  assert.equal((await GET_video(request('/video', 'GET'))).status, 200);
  assert.equal((await GET_report(new Request('http://localhost/report'))).status, 401);
});

test('workspace UI exposes studio reports, video overview and learning profile', () => {
  const view = name => readFileSync(join(root, 'src', 'app', '(workspace)', 'workspace', name), 'utf8');
  const report = view('report/ReportPage.tsx');
  const video = view('video/VideoPage.tsx');
  const learning = view('learning-profile/LearningProfilePage.tsx');
  const timer = view('learning-profile/FocusTimer.tsx');
  const css = readFileSync(join(root, 'public', 'assets', 'workspace', 'style.css'), 'utf8');
  for (const needle of ['/report', '/video', '/learning', '/learning/events', '/learning/preferences']) assert.ok((report + video + learning + timer).includes(needle), needle);
  for (const [source, component, token] of [[report, 'ReportPage', 'report-sheet'], [video, 'VideoPage', 'video-stage'], [learning, 'LearningProfilePage', 'learning-grid']]) {
    assert.ok(source.includes(`export default function ${component}`));
    assert.ok(source.includes(token), token);
  }
  assert.match(css, /^\/\*! tailwindcss v4/);
});
