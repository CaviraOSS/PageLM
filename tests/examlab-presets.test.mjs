import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dump } from 'js-yaml';
import ts from 'typescript';

const root = process.cwd();
const staged = '/home/user/.capy/artifacts/captain-captain/handoffs/examlab-presets/seed/catalog.json';
const staged_sha = '69889e225cb15f03a03dd9f0909754e59349dba4731bf3531d2787ca49edd197';
const dir = mkdtempSync(join(tmpdir(), 'pagelm-exam-presets-'));
let examlab, presets, exams, notebooks, artifacts, owner_key, session_store, token, other_token;
const expected_ids = 'sat-math sat-reading act-math gre-quant gre-verbal lsat-logic jee-physics jee-chemistry jee-math neet-biology neet-chemistry upsc-polity upsc-geography gate-cs cbse-science aws-cloud ap-physics ap-chemistry ap-biology ap-calculus world-history us-history ap-cs data-sql'.split(' ');
const expected_categories = ['Civil Services', 'Engineering', 'Graduate', 'Humanities', 'Medical', 'Mathematics', 'Professional', 'School', 'Science', 'Technology', 'Test Prep'];

before(async () => {
  process.chdir(dir);
  examlab = await import('../dist/modules/study/examlab.js');
  presets = await import('../dist/modules/study/exam-presets.js');
  exams = await import('../dist/modules/study/exams.js');
  notebooks = await import('../dist/modules/workspace/notebooks.js');
  artifacts = await import('../dist/modules/workspace/artifacts.js');
  ({ owner_key } = await import('../dist/modules/db/sqlite.js'));
  ({ session_store } = await import('../dist/modules/auth/sessions.js'));
  token = session_store().create();
  other_token = session_store().create();
  delete process.env.PAGELM_EXAM_PRESET_DIR;
});
after(() => { process.chdir(root); rmSync(dir, { recursive: true, force: true }); });

const load = (env = {}) => presets.load_exam_presets({ cwd: dir, env, log: false });
const write = (path, content) => { mkdirSync(join(dir, path, '..'), { recursive: true }); writeFileSync(join(dir, path), content); };
const mcq = (index, points = 1) => ({ type: 'mcq', concept: `Concept ${index}`, question: `Question ${index}?`, options: ['Alpha', 'Beta', 'Gamma', 'Delta'], correctIndex: 1, answer: 'Beta', rubric: [], hint: 'Hint', explanation: 'Explanation of beta.', points });
const short = () => ({ type: 'short', concept: 'Open', question: 'Explain beta.', options: [], correctIndex: -1, answer: 'Beta is the second letter.', rubric: ['beta', 'second letter'], hint: 'Hint', explanation: 'Beta follows alpha.', points: 2 });
const free = () => ({ ...short(), type: 'free', points: 3 });
const fake_ask = (grader = { score: 0.5, feedback: 'Half there.', matched: ['beta'], missing: ['second letter'] }) => async (prompt, payload) => {
  if (/fair exam grader/.test(prompt)) return JSON.stringify({ items: JSON.parse(payload).map(item => ({ id: item.id, ...grader })) });
  const count = Number(/Create exactly (\d+)/.exec(prompt)[1]);
  const mix = { 'multiple-choice': 0, 'short-answer': 0, 'free-response': 0 };
  for (const [, size, label] of prompt.matchAll(/(\d+) (multiple-choice|short-answer|free-response)/g)) mix[label] = Number(size);
  const items = [];
  for (let index = 0; index < mix['multiple-choice']; index++) items.push(mcq(index + 1));
  for (let index = 0; index < mix['short-answer']; index++) items.push(short());
  for (let index = 0; index < mix['free-response']; index++) items.push(free());
  assert.equal(items.length, count);
  return JSON.stringify({ title: 'Generated', items });
};

const offline = async (fn) => {
  const saved = { ...process.env };
  delete process.env.LLM_PROVIDER; delete process.env.OPENAI_API_KEY;
  try { return await fn(); } finally { process.env = saved; }
};

test('shipped bank matches the staged catalog exactly and is imported once', async () => {
  const vendored = readFileSync(join(root, 'src/modules/study/presets/catalog.json'));
  assert.equal(createHash('sha256').update(vendored).digest('hex'), staged_sha);
  if (existsSync(staged)) assert.equal(createHash('sha256').update(readFileSync(staged)).digest('hex'), staged_sha);
  assert.deepEqual(readdirSync(join(root, 'src/modules/study/presets')).sort(), ['catalog.json']);
  const raw = JSON.parse(vendored.toString('utf8'));
  const catalog = await load();
  const bank = catalog.presets.filter(entry => entry.record.kind === 'bank');
  assert.equal(bank.length, 24);
  assert.deepEqual(catalog.diagnostics, []);
  assert.deepEqual(bank.map(entry => presets.record_id(entry.record)), expected_ids);
  const questions = bank.flatMap(entry => entry.record.questions);
  assert.equal(questions.length, 120);
  assert.equal(new Set(questions.map(question => question.id)).size, 120);
  for (const entry of bank) {
    const source = raw.questions.filter(question => question.examId === entry.record.exam.id);
    assert.equal(source.length, 5);
    assert.equal(entry.record.questions.length, 5);
    assert.deepEqual(entry.record.exam, raw.exams.find(exam => exam.id === entry.record.exam.id));
    assert.deepEqual(entry.record.questions, source);
    const summary = presets.public_summary(entry);
    assert.equal(summary.questionCount, 5);
    assert.equal(summary.kind, 'bank');
    assert.equal(summary.generative, false);
    assert.deepEqual(Object.keys(summary).sort(), ['accent', 'category', 'description', 'difficulty', 'durationSec', 'generative', 'id', 'kind', 'marking', 'questionCount', 'sections', 'tags', 'title', 'topics']);
    assert.equal(summary.difficulty, null);
    assert.equal(summary.durationSec, null);
    assert.equal(summary.sections, null);
    assert.equal(JSON.stringify(summary).includes('"answer"'), false);
    assert.equal(JSON.stringify(summary).includes(source[0].prompt), false);
    assert.equal(JSON.stringify(summary).includes(source[0].explanation), false);
  }
  const categories = [...new Set(bank.map(entry => entry.category))].sort();
  assert.deepEqual(categories, expected_categories.sort((a, b) => a.localeCompare(b)));
  assert.equal(catalog.presets.filter(entry => entry.record.kind === 'legacy' && entry.root === 'builtin').length, 1);
  assert.equal(catalog.presets.length, 25);
  const walk = (folder) => readdirSync(join(root, folder), { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(join(folder, entry.name)) : [join(folder, entry.name)]);
  const catalog_hash = createHash('sha256').update(vendored).digest('hex');
  for (const file of walk('public')) assert.notEqual(createHash('sha256').update(readFileSync(join(root, file))).digest('hex'), catalog_hash, `${file} must not ship the catalog`);
  for (const file of walk('src/app/(workspace)').filter(file => /\.(ts|tsx)$/.test(file))) {
    const imports = ts.preProcessFile(readFileSync(join(root, file), 'utf8'), true, true).importedFiles;
    assert.equal(imports.some(({ fileName }) => /exam-presets|study\/examlab|presets\/catalog/.test(fileName)), false, `${file} must not import the server catalog`);
  }
});

test('fixed-bank presets start, submit and review offline with no provider', async () => {
  const result = await offline(async () => {
    const started = await examlab.start_preset_exam(token, { presetId: 'sat-math' });
    const saved = examlab.get_exam(token, started.id);
    const submitted = await examlab.submit_exam(token, started.id, { answers: { 1: 2, 2: 0 }, durationSec: 30 }, { record_activity: false });
    return { started, saved, submitted, history: examlab.list_history(token), review: examlab.get_attempt(token, submitted.id) };
  });
  const { started } = result;
  assert.equal(started.preset.id, 'sat-math');
  assert.equal(started.title, 'SAT Math');
  assert.equal(started.preset.kind, 'bank');
  assert.equal(started.timeLimitSec, 0);
  assert.equal(started.difficulty, null);
  assert.equal(started.types.length, 1);
  assert.deepEqual(started.questions.map(question => question.id), [1, 2, 3, 4, 5]);
  for (const question of started.questions) {
    assert.equal('answer' in question, false);
    assert.equal('correctIndex' in question, false);
    assert.equal('explanation' in question, false);
    assert.equal('hint' in question, false);
    assert.equal('sourceId' in question, false);
  }
  assert.deepEqual(result.saved, started);
  assert.equal(result.submitted.earned, 1);
  assert.equal(result.submitted.total, 5);
  assert.equal(result.submitted.percentage, 20);
  assert.equal(result.submitted.grading, 'objective');
  assert.equal(result.submitted.items[0].userAnswer, 2);
  assert.equal(result.submitted.items[0].sourceId, 'sat-math-1');
  assert.equal(result.submitted.items[1].verdict, 'incorrect');
  assert.equal(result.submitted.items[2].verdict, 'unanswered');
  assert.match(result.submitted.items[0].explanation, /3x/);
  assert.deepEqual(result.history.map(item => [item.examId, item.percentage]), [[started.id, 20]]);
  assert.deepEqual(result.review, result.submitted);
  assert.equal(examlab.get_exam(other_token, started.id), null);
  assert.equal(examlab.get_attempt(other_token, result.submitted.id), null);
  await assert.rejects(examlab.start_preset_exam(token, { presetId: 'missing' }), err => err.code === 'preset_not_found' && err.status === 404);
  await assert.rejects(examlab.start_preset_exam(token, { presetId: 'sat-math', extra: true }), err => err.status === 400);
  await assert.rejects(examlab.start_preset_exam(token, { presetId: 'chemical-bonding' }), err => err.code === 'no_provider' && err.status === 400);
  const owner = owner_key(token);
  const artifact = artifacts.find_artifact_by_payload(owner, 'exam', started.id);
  const removed = artifacts.delete_artifact(owner, artifact.id, { revision: artifact.revision });
  assert.equal(removed.tombstoned, true);
  assert.equal(examlab.get_exam(token, started.id), null);
  assert.deepEqual(examlab.get_attempt(token, result.submitted.id), result.submitted);
  await assert.rejects(examlab.submit_exam(token, started.id, { answers: {} }), { status: 404 });
});

test('custom exam grounds in selected notebook text and rejects another owner before generation', async () => {
  const { create_upload_source } = await import('../dist/modules/workspace/sources.js');
  const owner = owner_key(token);
  const { notebook } = notebooks.create_notebook(owner, { title: 'Evidence fixture', subject: 'Physics' });
  const source = await create_upload_source(owner, {
    filename: 'wave-fixture.txt',
    mime: 'text/plain',
    data: Buffer.from('The synthetic aperture has a unique wave phase at the second slit.'),
  }, { notebookId: notebook.id, instructions: 'Focus on the aperture.' });
  const scope = { notebookId: notebook.id, sourceIds: [source.id] };
  const input = { topic: 'Synthetic aperture', questionCount: 1, difficulty: 'easy', timeLimitMin: 0, types: ['mcq'], ...scope };
  const ask = async (prompt, input) => {
    assert.match(input, /unique wave phase/);
    assert.match(input, /Focus on the aperture/);
    return fake_ask()(prompt, input);
  };
  const exam = await examlab.generate_exam(token, input, { ask });
  const artifact = artifacts.find_artifact_by_payload(owner, 'exam', exam.id);
  assert.equal(artifact.notebookId, notebook.id);
  assert.deepEqual(artifact.sources.map(item => item.id), [source.id]);
  await assert.rejects(examlab.generate_exam(other_token, input, { ask: () => assert.fail('foreign source reached the model') }),
    error => error.status === 404);
});

const structured = {
  version: 1, id: 'waves', title: 'Waves and optics', category: 'Physics', description: 'Section-timed practice.',
  syllabus: ['Interference', 'Diffraction'], durationSec: 120, marking: { correct: 4, incorrect: -1, blank: 0 },
  sections: [
    { id: 'core', title: 'Core concepts', durationSec: 60, groups: [{ type: 'mcq', count: 2, prompt: 'Ask about interference.', topics: ['Interference'] }] },
    { id: 'open', title: 'Free explanation', groups: [{ type: 'short', count: 1, prompt: 'Ask about diffraction.' }, { type: 'free', count: 1, prompt: 'Ask why the sky is blue.' }] }
  ]
};

test('nested YAML and JSON presets round-trip with short/free types, marks and section timing', async () => {
  write('modules/physics/waves.yaml', dump(structured));
  const json_version = { ...structured, id: 'waves-json', title: 'Waves (JSON)' };
  write('modules/physics/nested/waves.json', JSON.stringify(json_version));
  const catalog = await load();
  assert.deepEqual(catalog.diagnostics, []);
  const yaml_entry = catalog.presets.find(entry => presets.record_id(entry.record) === 'waves');
  const json_entry = catalog.presets.find(entry => presets.record_id(entry.record) === 'waves-json');
  assert.equal(yaml_entry.relativePath, 'physics/waves.yaml');
  assert.equal(json_entry.relativePath, 'physics/nested/waves.json');
  assert.equal(yaml_entry.category, 'Physics');
  const summary = presets.public_summary(yaml_entry);
  const strip = ({ id, title, ...rest }) => rest;
  assert.deepEqual(strip(summary), strip(presets.public_summary(json_entry)));
  assert.deepEqual(summary.topics, ['Interference', 'Diffraction']);
  assert.equal(summary.difficulty, null);
  assert.equal(summary.durationSec, 120);
  assert.deepEqual(summary.marking, { correct: 4, incorrect: -1, blank: 0 });
  assert.equal(summary.questionCount, 4);
  assert.equal(summary.generative, true);
  assert.deepEqual(summary.sections.map(section => [section.id, section.durationSec, section.questionCount, section.types]), [['core', 60, 2, ['mcq']], ['open', null, 2, ['short', 'free']]]);
  const record = yaml_entry.record.spec;
  assert.deepEqual(record.sections[0].groups, [{ type: 'mcq', count: 2, prompt: 'Ask about interference.', topics: ['Interference'] }]);
  assert.deepEqual(record.sections[1].groups.map(group => group.topics), [null, null]);
  assert.equal(record.sections[1].syllabus, null);
  assert.equal(record.sections[0].marking, null);

  const T = 1700000000000;
  await assert.rejects(
    examlab.start_preset_exam(token, { presetId: 'waves', notebookId: '11111111-1111-4111-8111-111111111111' }, { ask: fake_ask(), now: T, catalog }),
    err => err.status === 404
  );
  const physicsNotebook = notebooks.create_notebook(owner_key(token), { title: 'Physics', subject: 'Physics' }).notebook;
  const started = await examlab.start_preset_exam(token, { presetId: 'waves', notebookId: physicsNotebook.id }, { ask: fake_ask(), now: T, catalog });
  const savedExamArtifact = artifacts.find_artifact_by_payload(owner_key(token), 'exam', started.id);
  assert.ok(savedExamArtifact && savedExamArtifact.notebookId === physicsNotebook.id);
  assert.equal(started.timeLimitSec, 120);
  assert.deepEqual(started.types, ['mcq', 'short', 'free']);
  assert.deepEqual(started.questions.map(question => [question.type, question.sectionId, question.points]), [['mcq', 'core', 4], ['mcq', 'core', 4], ['short', 'open', 4], ['free', 'open', 4]]);
  assert.deepEqual(started.sections.map(section => [section.id, section.startedAt, section.deadline, section.locked]), [['core', null, null, false], ['open', null, null, false]]);
  assert.equal('answer' in started.questions[0], false);
  assert.equal(examlab.get_exam(token, started.id, T).sections[0].locked, false);

  const core = examlab.start_section(token, started.id, 'core', T);
  assert.deepEqual([core.startedAt, core.deadline, core.locked], [T, T + 60000, false]);
  assert.deepEqual(examlab.start_section(token, started.id, 'core', T + 1000), core);
  assert.equal(examlab.get_exam(token, started.id, T).startedAt, T);
  assert.throws(() => examlab.save_section_answers(token, started.id, 'open', { answers: { 3: 'x' } }, T + 1), err => err.code === 'section_not_started');
  examlab.save_section_answers(token, started.id, 'core', { answers: { 1: 1 } }, T + 10000);
  examlab.save_section_answers(token, started.id, 'core', { answers: { 2: 'Alpha' } }, T + 20000);
  assert.throws(() => examlab.save_section_answers(token, started.id, 'core', { answers: { 3: 1 } }, T + 30000), err => err.code === 'invalid submission');
  const open = examlab.start_section(token, started.id, 'open', T + 30000);
  assert.deepEqual([open.startedAt, open.deadline], [T + 30000, T + 120000]);
  assert.equal(examlab.get_exam(token, started.id, T + 60001).sections[0].locked, true);
  assert.throws(() => examlab.save_section_answers(token, started.id, 'core', { answers: { 1: 0 } }, T + 61000), err => err.code === 'section_locked' && err.status === 409);

  const attempt = await examlab.submit_exam(token, started.id, { answers: { 1: 0, 2: 0, 3: 'It is beta.', 4: '' }, durationSec: 70 }, { ask: fake_ask(), now: T + 70000, record_activity: false });
  assert.equal(attempt.autoSubmitted, false);
  assert.equal(attempt.items[0].userAnswer, 1);
  assert.equal(attempt.items[0].earned, 4);
  assert.equal(attempt.items[0].verdict, 'correct');
  assert.equal(attempt.items[1].userAnswer, 0);
  assert.equal(attempt.items[1].earned, -1);
  assert.equal(attempt.items[1].verdict, 'incorrect');
  assert.equal(attempt.items[1].sectionId, 'core');
  assert.equal(attempt.items[2].earned, 2);
  assert.equal(attempt.items[2].verdict, 'partial');
  assert.equal(attempt.items[3].earned, 0);
  assert.equal(attempt.items[3].verdict, 'unanswered');
  assert.equal(attempt.earned, 4 - 1 + 2 + 0);
  assert.equal(attempt.total, 16);
  assert.equal(attempt.percentage, 31);

  const late = await examlab.start_preset_exam(token, { presetId: 'waves-json' }, { ask: fake_ask(), now: T, catalog });
  examlab.start_section(token, late.id, 'core', T);
  examlab.save_section_answers(token, late.id, 'core', { answers: { 1: 1, 2: 0 } }, T + 1000);
  const overdue = await examlab.submit_exam(token, late.id, { answers: { 1: 2, 2: 2, 3: 'Late text', 4: 'Late text' }, autoSubmitted: false }, { ask: fake_ask(), now: T + 121000, record_activity: false });
  assert.equal(overdue.autoSubmitted, true);
  assert.deepEqual(overdue.items.map(item => item.userAnswer), [1, 0, null, null]);
  assert.equal(overdue.items[0].earned, 4);
  assert.equal(overdue.earned, 3);
  assert.equal(overdue.percentage, 19);
  const resubmit = await examlab.submit_exam(token, late.id, { answers: {} }, { now: T + 121000, record_activity: false });
  assert.equal(resubmit.earned, 3);
  assert.equal(resubmit.percentage, 19);
  assert.throws(() => examlab.start_section(token, late.id, 'open', T + 121000), err => err.code === 'exam_closed');

  write('modules/physics/negative.json', JSON.stringify({ ...structured, id: 'negative', title: 'Negative marking', durationSec: 1, syllabus: [], marking: { correct: 1, incorrect: -2, blank: -1 }, sections: [{ id: 's', title: 'S', groups: [{ type: 'mcq', count: 2, prompt: 'Ask.' }] }] }));
  const catalog2 = await load();
  const blank = await examlab.start_preset_exam(token, { presetId: 'negative' }, { ask: fake_ask(), now: T, catalog: catalog2 });
  const failed = await examlab.submit_exam(token, blank.id, { answers: { 1: 0, 2: 0 } }, { now: T + 1000, record_activity: false });
  assert.equal(failed.earned, -4);
  assert.equal(failed.total, 2);
  assert.equal(failed.percentage, 0);
  assert.equal(failed.items[0].earned, -2);
  assert.equal(failed.items[0].points, 1);
});

test('legacy YAML overrides the builtin, keeps short conversion for the batch consumer and produces true short answers on Start', async () => {
  const legacy = { id: 'chemical-bonding', name: 'Bonding override', sections: [{ id: 'a', title: 'Part A', gen: { type: 'short', count: 1, prompt: 'Ask about VSEPR.' } }, { id: 'b', title: 'Part B', durationSec: 120, gen: { type: 'mcq', count: 1, prompt: 'Ask about polarity.' } }] };
  write('modules/chemical-bonding.yml', dump(legacy));
  write('modules/local/organic.yml', dump({ id: 'organic', name: 'Organic chemistry', sections: [{ id: 'o', title: 'Organic', durationSec: 300, gen: { type: 'mcq', count: 2, prompt: 'Ask about isomers.' } }] }));
  const catalog = await load();
  assert.deepEqual(catalog.diagnostics, []);
  const list = await exams.load_exams();
  assert.deepEqual(list.map(spec => spec.id), ['chemical-bonding', 'organic']);
  assert.equal(list[0].name, 'Bonding override');
  assert.deepEqual(list[1].sections[0], { id: 'o', title: 'Organic', durationSec: 300, gen: { type: 'mcq', count: 2, prompt: 'Ask about isomers.' } });
  assert.equal(catalog.presets.filter(entry => entry.record.kind === 'legacy').length, 2);
  assert.equal(catalog.presets.some(entry => entry.root === 'builtin'), false);
  const organic = catalog.presets.find(entry => presets.record_id(entry.record) === 'organic');
  assert.equal(organic.category, 'local');
  assert.deepEqual(presets.public_summary(organic).sections.map(section => section.types), [['mcq']]);
  const run = exams.start_exams(token, [list[0]], false);
  assert.match(run, /^[a-f0-9-]{36}$/);

  const started = await examlab.start_preset_exam(token, { presetId: 'chemical-bonding' }, { ask: fake_ask(), catalog, now: 1700000000000 });
  assert.deepEqual(started.questions.map(question => question.type), ['short', 'mcq']);
  assert.deepEqual(started.sections.map(section => [section.id, section.durationSec]), [['a', 0], ['b', 120]]);
  assert.equal(started.timeLimitSec, 0);
  assert.equal(started.difficulty, null);
  assert.equal(started.preset.kind, 'legacy');
  assert.equal(started.questions[0].points, 2);
  assert.equal(started.questions[0].options.length, 0);
  assert.deepEqual(started.types, ['mcq', 'short']);
  const attempt = await examlab.submit_exam(token, started.id, { answers: { 1: 'Beta', 2: 1 } }, { ask: fake_ask(), record_activity: false });
  assert.equal(attempt.earned, 1 + 1);
  assert.equal(attempt.items[0].gradedBy, 'ai');
});

test('ambiguous, malformed and unsupported files are reported and never silently loaded', async () => {
  const catalog_json = JSON.parse(readFileSync(join(root, 'src/modules/study/presets/catalog.json'), 'utf8'));
  const duplicate_exam = { exams: [catalog_json.exams[0], { ...catalog_json.exams[1], id: catalog_json.exams[0].id }], questions: [catalog_json.questions[0]] };
  const duplicate_question = { exams: [catalog_json.exams[0]], questions: [{ ...catalog_json.questions[0] }, { ...catalog_json.questions[1], id: catalog_json.questions[0].id }] };
  const bad_answer = { exams: [catalog_json.exams[0]], questions: [{ ...catalog_json.questions[0], answer: 4 }] };
  const same_options = { exams: [catalog_json.exams[0]], questions: [{ ...catalog_json.questions[0], options: ['A', 'A', 'b', 'c'] }] };
  const orphan = { exams: [catalog_json.exams[0]], questions: [{ ...catalog_json.questions[0], examId: 'ghost' }] };
  const bad_accent = { exams: [{ ...catalog_json.exams[0], accent: 'red' }], questions: [] };
  write('modules/bad/dup-exam.json', JSON.stringify(duplicate_exam));
  write('modules/bad/dup-question.json', JSON.stringify(duplicate_question));
  write('modules/bad/bad-answer.json', JSON.stringify(bad_answer));
  write('modules/bad/same-options.json', JSON.stringify(same_options));
  write('modules/bad/orphan.json', JSON.stringify(orphan));
  write('modules/bad/accent.json', JSON.stringify(bad_accent));
  write('modules/bad/broken.json', '{"exams": [');
  write('modules/bad/broken.yml', 'id: x\nname: [\n  - 1');
  write('modules/bad/multi.yml', 'id: a\nname: A\nsections: []\n---\nid: b\n');
  write('modules/bad/dupkey.yml', 'id: a\nname: A\nname: B\n');
  write('modules/bad/tag.yml', 'id: !custom a\nname: A\n');
  write('modules/bad/cycle.yml', 'id: &a [*a]\nname: A\n');
  write('modules/bad/utf8.yml', Buffer.from([0x69, 0x64, 0x3a, 0x20, 0xff, 0xfe, 0x0a]));
  write('modules/bad/latin.json', Buffer.from([0x7b, 0x22, 0x61, 0x22, 0x3a, 0x20, 0xe9, 0x7d]));
  write('modules/bad/notes.txt', 'not a preset');
  write('modules/bad/README', 'plain');
  write('modules/bad/mismatch.yml', 'id: other-name\nname: Other\nsections: [{ id: s, title: S, gen: { type: mcq, count: 1, prompt: p } }]');
  write('modules/bad/schema.yml', 'id: schema-bad\nname: Schema\nsections: [{ id: s, title: S, gen: { type: essay, count: 1, prompt: p } }]');
  write('modules/bad/version.json', JSON.stringify({ ...structured, version: 2 }));
  write('modules/bad/type.json', JSON.stringify({ ...structured, id: 'bad-type', sections: [{ id: 's', title: 'S', groups: [{ type: 'essay', count: 1, prompt: 'p' }] }] }));
  write('modules/bad/markings.json', JSON.stringify({ ...structured, id: 'bad-marks', marking: { correct: 1, incorrect: 0.5, blank: 0 } }));
  write('modules/bad/cycle-sections.json', JSON.stringify({ ...structured, id: 'bad-sections', sections: [structured.sections[0], structured.sections[0]] }));
  write('modules/bad/extras.yml', JSON.stringify({ ...structured, id: 'extras', unknown: true }));
  const catalog = await load();
  const diag = path => catalog.diagnostics.filter(item => item.relativePath === path).map(item => [item.code, item.field]);
  assert.deepEqual(diag('bad/dup-exam.json'), [['invalid_schema', 'exams']]);
  assert.deepEqual(diag('bad/dup-question.json'), [['invalid_schema', 'questions']]);
  assert.deepEqual(diag('bad/bad-answer.json'), [['invalid_schema', 'questions.0.answer']]);
  assert.deepEqual(diag('bad/same-options.json'), [['invalid_schema', 'questions.0.options']]);
  assert.deepEqual(diag('bad/orphan.json'), [['invalid_schema', 'questions']]);
  assert.deepEqual(diag('bad/accent.json'), [['invalid_schema', 'exams.0.accent']]);
  assert.deepEqual(diag('bad/broken.json'), [['invalid_json', undefined]]);
  assert.deepEqual(diag('bad/broken.yml'), [['invalid_yaml', undefined]]);
  assert.deepEqual(diag('bad/multi.yml'), [['multi_document', undefined]]);
  assert.deepEqual(diag('bad/dupkey.yml'), [['duplicate_key', undefined]]);
  assert.deepEqual(diag('bad/tag.yml'), [['custom_tag', undefined]]);
  assert.deepEqual(diag('bad/cycle.yml'), [['cycle', undefined]]);
  assert.deepEqual(diag('bad/utf8.yml'), [['invalid_utf8', undefined]]);
  assert.deepEqual(diag('bad/latin.json'), [['invalid_utf8', undefined]]);
  assert.deepEqual(diag('bad/notes.txt'), [['unsupported_format', undefined]]);
  assert.deepEqual(diag('bad/README'), [['unsupported_format', undefined]]);
  assert.deepEqual(diag('bad/mismatch.yml'), [['basename_mismatch', 'other-name']]);
  assert.deepEqual(diag('bad/schema.yml'), [['invalid_schema', 'sections.0.gen.type']]);
  assert.deepEqual(diag('bad/version.json'), [['unsupported_version', 'version']]);
  assert.deepEqual(diag('bad/type.json'), [['unsupported_type', 'sections.0.groups.0.type']]);
  assert.deepEqual(diag('bad/markings.json'), [['invalid_schema', 'marking.incorrect']]);
  assert.deepEqual(diag('bad/cycle-sections.json'), [['invalid_schema', 'sections']]);
  assert.deepEqual(diag('bad/extras.yml'), [['invalid_schema', undefined]]);
  assert.equal(JSON.stringify(catalog.diagnostics).includes(process.cwd()), false);
  for (const item of catalog.diagnostics) assert.deepEqual(Object.keys(item).sort(), item.field ? ['code', 'field', 'relativePath', 'root'] : ['code', 'relativePath', 'root']);
  const ids = catalog.presets.map(entry => presets.record_id(entry.record));
  for (const rejected of ['schema-bad', 'version', 'bad-type', 'bad-marks', 'bad-sections', 'extras', 'other-name']) assert.equal(ids.includes(rejected), false, rejected);
  assert.equal(ids.length, 29);
  assert.equal(presets.summarize_diagnostics(catalog.diagnostics, false).codes.invalid_schema, 10);
  rmSync(join(dir, 'modules/bad'), { recursive: true });
});

test('duplicate ids across roots, shipped-id redefinition, symlinks and tree limits are rejected explicitly', async () => {
  const spec = { id: 'shared', name: 'Shared', sections: [{ id: 's', title: 'S', gen: { type: 'mcq', count: 1, prompt: 'p' } }] };
  write('modules/a/shared.yml', dump(spec));
  const extra = mkdtempSync(join(tmpdir(), 'pagelm-exam-presets-extra-'));
  writeFileSync(join(extra, 'shared.yaml'), dump({ ...spec, name: 'Other root' }));
  writeFileSync(join(extra, 'sat-math.json'), JSON.stringify({ exams: [{ id: 'sat-math', name: 'Fake', category: 'X', description: '', accent: '#000000' }], questions: [{ id: 'fake-1', examId: 'sat-math', topic: 'T', difficulty: 1, prompt: 'P', options: ['a', 'b', 'c', 'd'], answer: 0, explanation: '', hint: '', tags: [] }] }));
  symlinkSync(join(dir, 'modules/organic.yml'), join(extra, 'link.yml'));
  symlinkSync(join(dir, 'modules/local'), join(extra, 'linkdir'));
  mkdirSync(join(extra, '.git'));
  writeFileSync(join(extra, '.git', 'config.yml'), 'id: hidden\n');
  mkdirSync(join(extra, 'deep/1/2/3/4/5/6/7/8'), { recursive: true });
  writeFileSync(join(extra, 'deep/1/2/3/4/5/6/7/8/too-deep.yml'), dump({ ...spec, id: 'deep' }));
  writeFileSync(join(extra, 'big.json'), JSON.stringify({ exams: [{ id: 'big', name: 'Big', category: 'X', description: 'x'.repeat(300000), accent: '#000000' }], questions: [] }));
  let catalog = await load({ PAGELM_EXAM_PRESET_DIR: extra });
  const codes = Object.fromEntries(catalog.diagnostics.map(item => [item.relativePath, item.code]));
  assert.equal(codes['a/shared.yml'], 'duplicate_id');
  assert.equal(codes['shared.yaml'], 'duplicate_id');
  assert.equal(codes['sat-math.json'], 'redefines_shipped');
  assert.equal(codes['link.yml'], 'symlink_entry');
  assert.equal(codes['linkdir'], 'symlink_entry');
  assert.equal(codes['deep/1/2/3/4/5/6/7/8'], 'too_deep');
  assert.equal(codes['deep/1/2/3/4/5/6/7/8/too-deep.yml'], undefined);
  assert.equal(codes['big.json'], 'too_large');
  assert.equal(codes['.git/config.yml'], undefined);
  assert.deepEqual(catalog.diagnostics.filter(item => item.code === 'root_world_writable').length, 0);
  assert.equal(catalog.presets.some(entry => presets.record_id(entry.record) === 'shared'), false);
  assert.equal(catalog.presets.filter(entry => presets.record_id(entry.record) === 'sat-math').length, 1);
  assert.equal(catalog.diagnostics.some(item => item.code === 'redefines_shipped' && item.field === 'sat-math'), true);

  const missing = await load({ PAGELM_EXAM_PRESET_DIR: join(dir, 'nowhere') });
  assert.deepEqual(missing.diagnostics, [{ root: 'PAGELM_EXAM_PRESET_DIR', relativePath: '.', code: 'root_missing' }]);
  const relative = await load({ PAGELM_EXAM_PRESET_DIR: 'modules' });
  assert.equal(relative.diagnostics[0].code, 'root_not_absolute');
  const linked_root = await load({ PAGELM_EXAM_PRESET_DIR: join(dir, 'modules/local') });
  assert.deepEqual(linked_root.diagnostics.map(item => [item.relativePath, item.code]).sort(), [['local/organic.yml', 'duplicate_id'], ['organic.yml', 'duplicate_id']]);
  symlinkSync(join(dir, 'modules/local'), join(dir, 'rootlink'));
  const symlink_root = await load({ PAGELM_EXAM_PRESET_DIR: join(dir, 'rootlink') });
  assert.deepEqual(symlink_root.diagnostics.at(-1), { root: 'PAGELM_EXAM_PRESET_DIR', relativePath: '.', code: 'root_symlink' });
  mkdirSync(join(extra, 'node_modules'), { recursive: true });
  writeFileSync(join(extra, 'node_modules', 'x.yml'), 'id: nm\nname: NM\n');
  writeFileSync(join(extra, 'many.txt'), 'x');
  catalog = await load({ PAGELM_EXAM_PRESET_DIR: extra });
  assert.ok(catalog.diagnostics.every(item => !item.relativePath.startsWith('node_modules')));
  rmSync(extra, { recursive: true, force: true });
  rmSync(join(dir, 'modules/a'), { recursive: true, force: true });
  for (let index = 0; index < 2048; index++) writeFileSync(join(dir, 'modules/local', `f${index}.txt`), 'x');
  catalog = await load();
  assert.equal(catalog.diagnostics[0].code, 'too_many_entries');
  assert.equal(catalog.diagnostics.filter(item => item.code === 'unsupported_format').length, 199);
  assert.equal(catalog.diagnosticsTruncated, true);
  rmSync(join(dir, 'modules/local'), { recursive: true, force: true });
  mkdirSync(join(dir, 'modules/bytes'), { recursive: true });
  for (let index = 0; index < 65; index++) writeFileSync(join(dir, 'modules/bytes', `f${index}.json`), JSON.stringify({ ...structured, id: `bytes-${index}` }).padEnd(262144, ' '));
  catalog = await load();
  assert.equal(catalog.diagnostics.at(-1).code, 'tree_bytes_exceeded');
  assert.ok(catalog.presets.filter(entry => presets.record_id(entry.record).startsWith('bytes-')).length < 65);
  rmSync(join(dir, 'modules/bytes'), { recursive: true, force: true });
});

test('catalog search, facets and cursors are bounded and deterministic', async () => {
  const catalog = await load();
  const summaries = catalog.presets.map(presets.public_summary).sort(presets.sort_summary);
  assert.deepEqual(summaries.filter(summary => summary.kind === 'bank').slice(0, 3).map(summary => summary.id), ['upsc-geography', 'upsc-polity', 'gate-cs']);
  assert.ok(presets.search_presets(summaries, 'algebra', '').some(summary => summary.id === 'sat-math'));
  assert.deepEqual(presets.search_presets(summaries, 'sat-math', '').map(summary => summary.id), ['sat-math']);
  assert.deepEqual(presets.search_presets(summaries, 'SQL data', '').map(summary => summary.id), ['data-sql']);
  assert.deepEqual(presets.search_presets(summaries, 'college board', ''), []);
  assert.equal(presets.search_presets(summaries, 'SAT', 'Engineering').length, 0);
  assert.deepEqual(summaries.filter(summary => summary.category === 'Engineering').map(summary => summary.id), ['gate-cs', 'jee-chemistry', 'jee-math', 'jee-physics']);
  const facets = new Map();
  for (const summary of summaries.filter(summary => summary.kind === 'bank')) facets.set(summary.category, (facets.get(summary.category) || 0) + 1);
  assert.equal(facets.size, 11);
  assert.equal(facets.get('Engineering'), 4);
  assert.equal(facets.get("Technology"), 2);
  const first = presets.search_presets(summaries, '', '').slice(0, 10);
  assert.equal(new Set(first.map(summary => summary.id)).size, 10);
  assert.equal(JSON.stringify(first).includes('"answer"'), false);
  assert.equal(JSON.stringify(first).includes('3x + 5'), false);
});
