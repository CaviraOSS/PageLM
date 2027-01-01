import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-concept-progress-'));
let concept, examlab, notebooks, progress, artifacts, session_store, owner_key;

before(async () => {
  process.chdir(dir);
  concept = await import('../dist/modules/study/concept-mastery.js');
  examlab = await import('../dist/modules/study/examlab.js');
  notebooks = await import('../dist/modules/workspace/notebooks.js');
  progress = await import('../dist/modules/workspace/progress.js');
  artifacts = await import('../dist/modules/workspace/artifacts.js');
  ({ session_store } = await import('../dist/modules/auth/sessions.js'));
  ({ owner_key } = await import('../dist/modules/db/sqlite.js'));
  delete process.env.PAGELM_EXAM_PRESET_DIR;
});

after(() => {
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

const offline = async fn => {
  const saved = { ...process.env };
  for (const key of Object.keys(process.env)) {
    if (/^(?:LLM_|OPENAI_|ANTHROPIC_|GEMINI_|GOOGLE_|MISTRAL_|GROQ_|DEEPSEEK_|OPENROUTER_|XAI_|OLLAMA_|AZURE_|TOGETHER_|FIREWORKS_|COHERE_|PERPLEXITY_)/i.test(key)) delete process.env[key];
  }
  try { return await fn(); }
  finally {
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
};

const sat_math = [
  ['sat-math-1', 'Algebra', 2],
  ['sat-math-2', 'Algebra', 1],
  ['sat-math-3', 'Algebra', 1],
  ['sat-math-4', 'Geometry', 2],
  ['sat-math-5', 'Data Analysis', 1]
].map(([id, topic, answer]) => ({ id, topic, answer }));

const wrong = question => (question.answer + 1) % 4;

const bank_item = (sourceId, verdict = 'correct', extra = {}) => ({
  type: 'mcq',
  concept: 'Algebra',
  question: `Question for ${sourceId}`,
  options: ['A', 'B', 'C', 'D'],
  sourceId,
  verdict,
  earned: verdict === 'correct' ? 1 : verdict === 'partial' ? 0.5 : 0,
  points: 1,
  ...extra
});

test('concept evidence counts distinct questions, latest results, recency and retakes without inflation', () => {
  const result = concept.derive_concept_progress([
    {
      id: 'a1', submittedAt: 1000, items: [
        bank_item('q1', 'incorrect'),
        bank_item('q2', 'correct'),
        bank_item('q3', 'incorrect'),
        { type: 'short', concept: 'Fractions', question: 'Explain halves', options: [], verdict: 'partial', earned: 1, points: 2 }
      ]
    },
    {
      id: 'a2', submittedAt: 2000, items: [
        bank_item('q1', 'correct'),
        bank_item('q2', 'correct'),
        bank_item('q3', 'incorrect')
      ]
    }
  ]);

  assert.equal(result.summary.attempts, 2);
  assert.equal(result.summary.concepts, 2);
  assert.equal(result.summary.distinctItems, 4);
  assert.equal(result.summary.truncated, false);
  assert.equal(result.summary.attemptLimit, 100);
  assert.deepEqual(result.concepts.map(entry => entry.concept), ['Fractions', 'Algebra']);

  const algebra = result.concepts.find(entry => entry.concept === 'Algebra');
  assert.equal(algebra.evidenceBand, 'moderate');
  assert.equal(algebra.distinctItems, 3);
  assert.equal(algebra.attempts, 2);
  assert.equal(algebra.exposures, 6);
  assert.equal(algebra.repeatedItems, 3);
  assert.equal(algebra.correctItems, 2);
  assert.equal(algebra.partialItems, 0);
  assert.equal(algebra.missedItems, 1);
  assert.equal(algebra.unansweredItems, 0);
  assert.equal(algebra.accuracy, 2 / 3);
  assert.equal(algebra.lastSeenAt, 2000);
  const retried = algebra.items.find(item => item.key === 'bank:q1');
  assert.deepEqual(
    {
      attempts: retried.attempts,
      exposures: retried.exposures,
      latestVerdict: retried.latestVerdict,
      latestEarned: retried.latestEarned,
      latestPoints: retried.latestPoints,
      latestScore: retried.latestScore,
      firstSeenAt: retried.firstSeenAt,
      lastSeenAt: retried.lastSeenAt
    },
    {
      attempts: 2,
      exposures: 2,
      latestVerdict: 'correct',
      latestEarned: 1,
      latestPoints: 1,
      latestScore: 1,
      firstSeenAt: 1000,
      lastSeenAt: 2000
    }
  );
  assert.equal(algebra.items.find(item => item.key === 'bank:q3').latestScore, 0);

  const fractions = result.concepts.find(entry => entry.concept === 'Fractions');
  assert.equal(fractions.evidenceBand, 'sparse');
  assert.equal(fractions.distinctItems, 1);
  assert.equal(fractions.partialItems, 1);
  assert.equal(fractions.missedItems, 0);
  assert.equal(fractions.accuracy, 0.5);
  assert.equal(fractions.items[0].latestScore, 0.5);
  assert.equal(fractions.items[0].question, 'Explain halves');
});

test('retaking the same item many times stays sparse and five distinct items are stronger evidence', () => {
  const repeated = concept.derive_concept_progress(
    Array.from({ length: 8 }, (_, index) => ({
      id: `repeat-${index}`,
      submittedAt: 1000 + index,
      items: [bank_item('only', index === 7 ? 'correct' : 'incorrect')]
    }))
  );
  const only = repeated.concepts[0];
  assert.deepEqual(
    {
      evidenceBand: only.evidenceBand,
      distinctItems: only.distinctItems,
      attempts: only.attempts,
      exposures: only.exposures,
      repeatedItems: only.repeatedItems,
      correctItems: only.correctItems,
      accuracy: only.accuracy
    },
    {
      evidenceBand: 'sparse',
      distinctItems: 1,
      attempts: 8,
      exposures: 8,
      repeatedItems: 1,
      correctItems: 1,
      accuracy: 1
    }
  );

  const stronger = concept.derive_concept_progress([
    { id: 'five', submittedAt: 3000, items: Array.from({ length: 5 }, (_, index) => bank_item(`five-${index}`, 'correct')) }
  ]);
  assert.equal(stronger.concepts[0].evidenceBand, 'stronger');
  assert.equal(stronger.concepts[0].distinctItems, 5);
  assert.equal(stronger.concepts[0].accuracy, 1);

  const four = concept.derive_concept_progress([
    { id: 'four', submittedAt: 3000, items: Array.from({ length: 4 }, (_, index) => bank_item(`four-${index}`, 'correct')) }
  ]);
  assert.equal(four.concepts[0].evidenceBand, 'moderate');

  const two = concept.derive_concept_progress([
    { id: 'two', submittedAt: 3000, items: [bank_item('two-a'), bank_item('two-b')] }
  ]);
  assert.equal(two.concepts[0].evidenceBand, 'sparse');
});

test('concept grouping is case-insensitive, generated items use stable content keys, and malformed payloads are skipped', () => {
  const grouped = concept.derive_concept_progress([
    { id: 'g1', submittedAt: 1, items: [bank_item('g-a', 'correct', { concept: ' Algebra ' })] },
    { id: 'g2', submittedAt: 2, items: [bank_item('g-b', 'correct', { concept: 'ALGEBRA' })] }
  ]);
  assert.equal(grouped.concepts.length, 1);
  assert.equal(grouped.concepts[0].concept, 'ALGEBRA');
  assert.equal(grouped.concepts[0].distinctItems, 2);
  assert.equal(grouped.concepts[0].evidenceBand, 'sparse');

  const generated = {
    type: 'short', concept: 'Light reactions', question: 'Where do the light reactions happen?',
    options: [], verdict: 'incorrect', earned: 0, points: 2
  };
  const first = concept.question_key(generated);
  assert.match(first, /^q:[a-f0-9]{24}$/);
  assert.equal(concept.question_key({ ...generated }), first, 'same content keeps the same item identity on retry');
  assert.notEqual(concept.question_key({ ...generated, question: 'A different question' }), first);
  assert.equal(concept.question_key({ ...generated, sourceId: 'bank-1' }), 'bank:bank-1');

  const malformed = concept.derive_concept_progress([
    { id: 'bad', submittedAt: 1, items: [null, { question: 'Missing concept' }, { concept: 'Algebra', question: '   ' }, { concept: '   ', question: 'Missing concept again' }] },
    { id: 'no-items', submittedAt: 2, items: null }
  ], { truncated: true });
  assert.deepEqual(malformed.concepts, []);
  assert.equal(malformed.summary.attempts, 1);
  assert.equal(malformed.summary.truncated, true);
});

const generated_exam_payload = () => ({
  title: 'Bonding check',
  items: Array.from({ length: 5 }, (_, index) => ({
    type: 'mcq',
    concept: 'Bond polarity',
    question: `Which choice best describes bond polarity ${index + 1}?`,
    options: ['Non-polar', 'Polar covalent', 'Ionic', 'Metallic'],
    correctIndex: 1,
    answer: 'Polar covalent',
    rubric: [],
    hint: 'Think electronegativity.',
    explanation: 'Unequal electron sharing produces a polar covalent bond.',
    points: 1
  }))
});

test('notebook progress derives scoped concept evidence from persisted attempts and preserves retries and attempt history', async () => {
  const token = session_store().create();
  const other_token = session_store().create();
  const owner = owner_key(token);
  const other_owner = owner_key(other_token);
  const T = 1701000000000;

  await offline(async () => {
    const notebook = notebooks.create_notebook(owner, { title: 'Algebra lab', subject: 'Math' }).notebook;
    const otherNotebook = notebooks.create_notebook(owner, { title: 'Other subject', subject: 'Math' }).notebook;
    const general = notebooks.list_notebooks(owner).items.find(item => item.isDefault);
    assert.ok(general);

    const started = await examlab.start_preset_exam(token, { presetId: 'sat-math', notebookId: notebook.id }, { now: T });
    const firstAttempt = await examlab.submit_exam(token, started.id, {
      answers: {
        1: wrong(sat_math[0]),
        2: sat_math[1].answer,
        3: wrong(sat_math[2]),
        4: sat_math[3].answer,
        5: sat_math[4].answer
      },
      durationSec: 42
    }, { now: T + 1000 });
    assert.equal(firstAttempt.percentage, 60);
    assert.ok(artifacts.find_artifact_by_payload(owner, 'exam', started.id));

    const first = progress.get_notebook_progress(owner, notebook.id, T + 1500);
    assert.equal(first.concepts.length, 3);
    const algebra = first.concepts.find(entry => entry.concept === 'Algebra');
    assert.equal(algebra.evidenceBand, 'moderate');
    assert.equal(algebra.distinctItems, 3);
    assert.equal(algebra.attempts, 1);
    assert.equal(algebra.exposures, 3);
    assert.equal(algebra.repeatedItems, 0);
    assert.equal(algebra.correctItems, 1);
    assert.equal(algebra.missedItems, 2);
    assert.equal(algebra.accuracy, 1 / 3);
    assert.equal(algebra.lastSeenAt, T + 1000);
    assert.deepEqual(algebra.items.map(item => item.key).sort(), ['bank:sat-math-1', 'bank:sat-math-2', 'bank:sat-math-3']);
    const geometry = first.concepts.find(entry => entry.concept === 'Geometry');
    assert.equal(geometry.evidenceBand, 'sparse');
    assert.equal(geometry.accuracy, 1);
    assert.equal(first.conceptSummary.attempts, 1);
    assert.equal(first.conceptSummary.truncated, false);

    const otherScoped = progress.get_notebook_progress(owner, otherNotebook.id, T + 1500);
    assert.deepEqual(otherScoped.concepts, []);
    assert.equal(otherScoped.conceptSummary.attempts, 0);
    const generalScoped = progress.get_notebook_progress(owner, general.id, T + 1500);
    assert.deepEqual(generalScoped.concepts, [], 'filed attempts stay in their notebook');
    assert.equal(generalScoped.conceptSummary.attempts, 0);

    const otherUsersNotebook = notebooks.create_notebook(other_owner, { title: 'Other learner', subject: 'Math' }).notebook;
    const isolated = progress.get_notebook_progress(other_owner, otherUsersNotebook.id, T + 1500);
    assert.deepEqual(isolated.concepts, []);
    assert.throws(
      () => progress.get_notebook_progress(other_owner, notebook.id, T + 1500),
      error => error.status === 404 && error.code === 'not_found',
      'another owner cannot read this notebook progress'
    );

    assert.deepEqual(progress.get_notebook_progress(owner, notebook.id, T + 1500), first, 'repeated reads are stable');
    assert.deepEqual(examlab.get_attempt(token, firstAttempt.id), firstAttempt, 'reading progress never mutates attempts');

    const revision = await examlab.start_revision_exam(token, { mode: 'missed', concepts: ['Algebra'], count: 1, notebookId: notebook.id }, { now: T + 2000 });
    assert.equal(revision.questions[0].question, started.questions[0].question);
    const retried = await examlab.submit_exam(token, revision.id, { answers: { 1: sat_math[0].answer }, durationSec: 8 }, { now: T + 3000 });
    assert.equal(retried.percentage, 100);
    assert.equal(retried.items[0].sourceId, 'sat-math-1');

    const afterRetry = progress.get_notebook_progress(owner, notebook.id, T + 3500);
    const algebraAfter = afterRetry.concepts.find(entry => entry.concept === 'Algebra');
    assert.equal(algebraAfter.distinctItems, 3, 'retrying a missed item adds no new distinct question');
    assert.equal(algebraAfter.evidenceBand, 'moderate', 'retakes do not upgrade evidence strength');
    assert.equal(algebraAfter.attempts, 2);
    assert.equal(algebraAfter.exposures, 4);
    assert.equal(algebraAfter.repeatedItems, 1);
    assert.equal(algebraAfter.correctItems, 2);
    assert.equal(algebraAfter.missedItems, 1);
    assert.equal(algebraAfter.accuracy, 2 / 3);
    assert.equal(algebraAfter.lastSeenAt, T + 3000);
    const retriedItem = algebraAfter.items.find(item => item.key === 'bank:sat-math-1');
    assert.deepEqual(
      [retriedItem.attempts, retriedItem.exposures, retriedItem.latestVerdict, retriedItem.firstSeenAt, retriedItem.lastSeenAt],
      [2, 2, 'correct', T + 1000, T + 3000]
    );
    assert.deepEqual(examlab.get_attempt(token, firstAttempt.id), firstAttempt, 'the original attempt remains unchanged');
    assert.deepEqual(examlab.list_history(token).map(item => item.id), [retried.id, firstAttempt.id]);

    const strongNotebook = notebooks.create_notebook(owner, { title: 'Bonding', subject: 'Chemistry' }).notebook;
    const generated = await examlab.generate_exam(token, {
      topic: 'Bonding', questionCount: 5, difficulty: 'medium', timeLimitMin: 10, types: ['mcq'], notebookId: strongNotebook.id
    }, { ask: async () => JSON.stringify(generated_exam_payload()), now: T + 4000 });
    const generatedFirst = await examlab.submit_exam(token, generated.id, {
      answers: { 1: 1, 2: 1, 3: 0, 4: 1, 5: 1 }, durationSec: 30
    }, { now: T + 5000 });
    assert.equal(generatedFirst.items[2].verdict, 'incorrect');

    const strongFirst = progress.get_notebook_progress(owner, strongNotebook.id, T + 5500);
    const polarity = strongFirst.concepts[0];
    assert.equal(polarity.concept, 'Bond polarity');
    assert.equal(polarity.evidenceBand, 'stronger');
    assert.equal(polarity.distinctItems, 5);
    assert.equal(polarity.correctItems, 4);
    assert.equal(polarity.missedItems, 1);
    assert.equal(polarity.accuracy, 4 / 5);
    assert.ok(polarity.items.every(item => item.key.startsWith('q:')));

    const generatedRetry = await examlab.start_revision_exam(token, { mode: 'missed', concepts: ['Bond polarity'], count: 1, notebookId: strongNotebook.id }, { now: T + 6000 });
    assert.equal(generatedRetry.questions.length, 1);
    assert.equal(generatedRetry.questions[0].question, generated_exam_payload().items[2].question);
    await examlab.submit_exam(token, generatedRetry.id, { answers: { 1: 1 }, durationSec: 10 }, { now: T + 7000 });

    const strongAfter = progress.get_notebook_progress(owner, strongNotebook.id, T + 7500);
    const polarityAfter = strongAfter.concepts[0];
    assert.equal(polarityAfter.evidenceBand, 'stronger');
    assert.equal(polarityAfter.distinctItems, 5, 'a generated-answer retry keeps the same item identity');
    assert.equal(polarityAfter.attempts, 2);
    assert.equal(polarityAfter.exposures, 6);
    assert.equal(polarityAfter.repeatedItems, 1);
    assert.equal(polarityAfter.correctItems, 5);
    assert.equal(polarityAfter.missedItems, 0);
    assert.equal(polarityAfter.accuracy, 1);
    assert.equal(polarityAfter.items.find(item => item.latestVerdict === 'correct' && item.attempts === 2).exposures, 2);

    const reading = await examlab.start_preset_exam(token, { presetId: 'sat-reading' }, { now: T + 8000 });
    await examlab.submit_exam(token, reading.id, { answers: {}, durationSec: 15 }, { now: T + 9000 });
    const generalAfter = progress.get_notebook_progress(owner, general.id, T + 9500);
    assert.equal(generalAfter.conceptSummary.attempts, 1, 'the default notebook inherits unfiled attempts');
    assert.ok(generalAfter.concepts.length > 0);
    assert.equal(generalAfter.concepts.reduce((sum, entry) => sum + entry.unansweredItems, 0) > 0, true);
    assert.deepEqual(progress.get_notebook_progress(owner, otherNotebook.id, T + 9500).concepts, []);
    assert.equal(process.env.LLM_PROVIDER, undefined);
    assert.equal(process.env.OPENAI_API_KEY, undefined);
  });
});

test('notebook progress HTTP route serves scoped concept evidence offline and enforces owner isolation', async () => {
  const httpdir = mkdtempSync(join(tmpdir(), 'pagelm-concept-progress-http-'));
  let appServer;
  let appExit;
  try {
    mkdirSync(join(httpdir, 'storage'), { recursive: true });
    for (const name of ['.next', 'node_modules', 'public', 'src', 'dist']) symlinkSync(join(root, name), join(httpdir, name));
    const probe = createServer();
    await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
    const port = probe.address().port;
    await new Promise(resolve => probe.close(resolve));
    const appUrl = `http://127.0.0.1:${port}`;
    const env = { ...process.env, APP_PORT: String(port), PUBLIC_APP_HOST: '', WEB_RESEARCH: 'off', EMB_PROVIDER: 'none' };
    for (const key of Object.keys(env)) {
      if (/^(?:LLM_|OPENAI_|ANTHROPIC_|GEMINI_|GOOGLE_|MISTRAL_|GROQ_|DEEPSEEK_|OPENROUTER_|XAI_|OLLAMA_|AZURE_|TOGETHER_|FIREWORKS_|COHERE_|PERPLEXITY_)/i.test(key)) delete env[key];
    }
    appServer = spawn(process.execPath, [join(root, 'next-server.mjs')], { cwd: httpdir, env, stdio: 'ignore' });
    appExit = once(appServer, 'exit');
    let ready;
    for (let i = 0; i < 600 && !ready && appServer.exitCode === null; i++) {
      try { ready = await fetch(`${appUrl}/api/v1/providers`); }
      catch { await new Promise(resolve => setTimeout(resolve, 25)); }
    }
    assert.equal(ready?.status, 200, 'next-server did not become ready');

    const cookieA = (await fetch(`${appUrl}/exams/history`)).headers.get('set-cookie').split(';')[0];
    const cookieB = (await fetch(`${appUrl}/exams/history`)).headers.get('set-cookie').split(';')[0];
    assert.notEqual(cookieA, cookieB);

    const created = await (await fetch(`${appUrl}/api/v1/notebooks`, {
      method: 'POST', headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'HTTP Algebra', subject: 'Math' })
    })).json();
    const notebook = created.notebook;
    const bDefault = (await (await fetch(`${appUrl}/api/v1/notebooks`, { headers: { cookie: cookieB } })).json()).items.find(item => item.isDefault);

    const empty = await (await fetch(`${appUrl}/api/v1/notebooks/${notebook.id}/progress`, { headers: { cookie: cookieA } })).json();
    assert.equal(empty.ok, true);
    assert.deepEqual(empty.concepts, []);
    assert.deepEqual(empty.conceptSummary, { attempts: 0, concepts: 0, distinctItems: 0, truncated: false, attemptLimit: 100 });

    const startRes = await fetch(`${appUrl}/exams/generate`, {
      method: 'POST', headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ presetId: 'sat-math', notebookId: notebook.id })
    });
    assert.equal(startRes.status, 201);
    const started = (await startRes.json()).exam;
    const submitRes = await fetch(`${appUrl}/exams/${started.id}/submit`, {
      method: 'POST', headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({
        answers: {
          1: wrong(sat_math[0]), 2: sat_math[1].answer, 3: wrong(sat_math[2]), 4: sat_math[3].answer, 5: sat_math[4].answer
        },
        durationSec: 25
      })
    });
    assert.equal(submitRes.status, 200);
    const originalAttempt = (await submitRes.json()).attempt;

    const progressRes = await fetch(`${appUrl}/api/v1/notebooks/${notebook.id}/progress`, { headers: { cookie: cookieA } });
    assert.equal(progressRes.status, 200);
    const body = await progressRes.json();
    assert.equal(body.ok, true);
    assert.equal(body.conceptSummary.attempts, 1);
    assert.equal(body.conceptSummary.distinctItems, 5);
    const algebra = body.concepts.find(entry => entry.concept === 'Algebra');
    assert.equal(algebra.evidenceBand, 'moderate');
    assert.equal(algebra.distinctItems, 3);
    assert.equal(algebra.accuracy, 1 / 3);
    for (const item of algebra.items) {
      assert.equal('correctAnswer' in item, false, 'progress evidence never exposes answer keys');
      assert.equal('explanation' in item, false);
    }

    assert.equal((await fetch(`${appUrl}/api/v1/notebooks/${notebook.id}/progress`, { headers: { cookie: cookieB } })).status, 404);
    const bProgress = await (await fetch(`${appUrl}/api/v1/notebooks/${bDefault.id}/progress`, { headers: { cookie: cookieB } })).json();
    assert.deepEqual(bProgress.concepts, []);
    assert.equal(bProgress.conceptSummary.attempts, 0);

    const unchanged = await (await fetch(`${appUrl}/exams/attempts/${originalAttempt.id}`, { headers: { cookie: cookieA } })).json();
    assert.deepEqual(unchanged.attempt, originalAttempt);
  } finally {
    if (appServer && appServer.exitCode === null && appServer.signalCode === null) appServer.kill('SIGTERM');
    if (appExit) await appExit;
    rmSync(httpdir, { recursive: true, force: true });
  }
});
