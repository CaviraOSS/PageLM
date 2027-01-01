import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-examlab-revision-'));
const bank_catalog = JSON.parse(readFileSync(join(root, 'src/modules/study/presets/catalog.json'), 'utf8'));
const bank_questions = bank_catalog.questions;
const sat_math = bank_questions.filter(question => question.examId === 'sat-math');
let examlab, notebooks, sources, artifacts, owner_key, session_store;

before(async () => {
  process.chdir(dir);
  examlab = await import('../dist/modules/study/examlab.js');
  notebooks = await import('../dist/modules/workspace/notebooks.js');
  sources = await import('../dist/modules/workspace/sources.js');
  artifacts = await import('../dist/modules/workspace/artifacts.js');
  ({ owner_key } = await import('../dist/modules/db/sqlite.js'));
  ({ session_store } = await import('../dist/modules/auth/sessions.js'));
  delete process.env.PAGELM_EXAM_PRESET_DIR;
});

after(() => {
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

const offline = async fn => {
  const saved = { ...process.env };
  delete process.env.LLM_PROVIDER;
  delete process.env.OPENAI_API_KEY;
  try { return await fn(); }
  finally {
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key];
    Object.assign(process.env, saved);
  }
};

const wrong_index = question => (question.answer + 1) % 4;
const assert_no_answer_keys = exam => {
  for (const question of exam.questions) {
    for (const field of ['answer', 'correctIndex', 'explanation', 'hint', 'rubric', 'sourceId']) {
      assert.equal(field in question, false, `public question must not expose ${field}`);
    }
  }
};
const answer_for_prompt = prompt => {
  const match = bank_questions.find(question => question.prompt === prompt);
  assert.ok(match, `question not found in shipped bank: ${prompt}`);
  return match.answer;
};

const mcq_item = (index, concept = 'Bond polarity', points = 1) => ({
  type: 'mcq',
  concept,
  question: `Which choice best describes bond polarity ${index}?`,
  options: ['Non-polar', 'Polar covalent', 'Ionic', 'Metallic'],
  correctIndex: 1,
  answer: 'Polar covalent',
  rubric: [],
  hint: 'Think electronegativity.',
  explanation: 'Unequal electron sharing produces a polar covalent bond.',
  points
});
const short_item = () => ({
  type: 'short',
  concept: 'Light reactions',
  question: 'Where do the light reactions take place?',
  options: [],
  correctIndex: -1,
  answer: 'In the thylakoid membranes of the chloroplast.',
  rubric: ['thylakoid membranes', 'chloroplast'],
  hint: 'Think about membrane stacks in the organelle.',
  explanation: 'Light-dependent reactions occur in the thylakoid membrane.',
  points: 2
});
const free_item = () => ({
  type: 'free',
  concept: 'Calvin cycle',
  question: 'Explain why leaves change colour in autumn.',
  options: [],
  correctIndex: -1,
  answer: 'Chlorophyll breaks down, revealing yellow and orange pigments that were already present.',
  rubric: ['chlorophyll breaks down', 'yellow and orange pigments revealed'],
  hint: 'Consider what pigments remain when chlorophyll fades.',
  explanation: 'Revealed accessory pigments cause autumn colour.',
  points: 3
});

test('mistake notebook derives factual counts from saved attempts and isolates owners', async () => {
  const token = session_store().create();
  const other = session_store().create();
  const owner = owner_key(token);
  const T1 = 1700000000000, T2 = 1700000100000;
  const first = await examlab.start_preset_exam(token, { presetId: 'sat-math' }, { now: T1 });
  const first_attempt = await examlab.submit_exam(token, first.id, {
    answers: { 1: wrong_index(sat_math[0]), 2: sat_math[1].answer, 3: wrong_index(sat_math[2]), 4: sat_math[3].answer, 5: sat_math[4].answer },
    durationSec: 40
  }, { now: T1 + 1000, record_activity: false });
  const second = await examlab.start_preset_exam(token, { presetId: 'sat-math' }, { now: T2 });
  const second_attempt = await examlab.submit_exam(token, second.id, {
    answers: { 1: wrong_index(sat_math[0]), 2: sat_math[1].answer, 3: sat_math[2].answer, 4: sat_math[3].answer, 5: sat_math[4].answer },
    durationSec: 35
  }, { now: T2 + 1000, record_activity: false });

  const notebook = await offline(() => examlab.list_mistakes(token));
  assert.equal(notebook.summary.attempts, 2);
  assert.equal(notebook.summary.missedAttempts, 2);
  assert.equal(notebook.summary.mistakes, 2);
  assert.equal(notebook.summary.missed, 3);
  assert.equal(notebook.summary.concepts, 1);
  assert.equal(notebook.summary.truncated, false);
  assert.deepEqual(notebook.revision, { aiAvailable: false, offlineAvailable: true, bankAvailable: true });
  assert.equal(notebook.concepts.length, 1);
  assert.deepEqual(
    { ...notebook.concepts[0], lastMissedAt: undefined },
    { concept: 'Algebra', missedQuestions: 2, missedTotal: 3, lastMissedAt: undefined, bankQuestionCount: 5 }
  );
  assert.equal(notebook.concepts[0].lastMissedAt, T2 + 1000);

  const repeated = notebook.mistakes.find(item => item.key === 'bank:sat-math-1');
  const later_correct = notebook.mistakes.find(item => item.key === 'bank:sat-math-3');
  assert.ok(repeated && later_correct);
  assert.deepEqual(
    [repeated.missedCount, repeated.attemptsSeen, repeated.lastVerdict, repeated.lastMissed.userAnswer, repeated.lastMissed.attemptId],
    [2, 2, 'incorrect', wrong_index(sat_math[0]), second_attempt.id]
  );
  assert.deepEqual(
    [later_correct.missedCount, later_correct.attemptsSeen, later_correct.lastVerdict, later_correct.lastMissed.attemptId, later_correct.lastMissedAt],
    [1, 2, 'correct', first_attempt.id, T1 + 1000]
  );
  assert.equal(repeated.correctAnswer, sat_math[0].options[sat_math[0].answer]);
  assert.equal(repeated.explanation, sat_math[0].explanation);

  const isolated = await offline(() => examlab.list_mistakes(other));
  assert.deepEqual(isolated.mistakes, []);
  assert.deepEqual(isolated.concepts, []);
  assert.equal(isolated.summary.attempts, 0);
  assert.deepEqual(isolated.revision, { aiAvailable: false, offlineAvailable: false, bankAvailable: false });
  assert.deepEqual(artifacts.list_artifacts(owner_key(other), { kind: 'exam' }).items, []);

  const provider_before = process.env.LLM_PROVIDER;
  process.env.LLM_PROVIDER = 'ollama';
  try {
    const available = await examlab.list_mistakes(token);
    assert.equal(available.revision.aiAvailable, true);
  } finally {
    if (provider_before === undefined) delete process.env.LLM_PROVIDER; else process.env.LLM_PROVIDER = provider_before;
  }
});

test('retrying missed questions preserves original attempts, scoring and notebook scope without exposing answer keys', async () => {
  const token = session_store().create();
  const other = session_store().create();
  const owner = owner_key(token);
  const T = 1700001000000;
  await offline(async () => {
    const started = await examlab.start_preset_exam(token, { presetId: 'sat-math' }, { now: T });
    const attempt = await examlab.submit_exam(token, started.id, {
      answers: { 1: wrong_index(sat_math[0]), 2: sat_math[1].answer, 3: wrong_index(sat_math[2]), 4: sat_math[3].answer, 5: sat_math[4].answer },
      durationSec: 45
    }, { now: T + 1000, record_activity: false });
    assert.equal(attempt.percentage, 60);

    const notebook = notebooks.create_notebook(owner, { title: 'Algebra focus', subject: 'Math' }).notebook;
    const revision = await examlab.start_revision_exam(token, { mode: 'missed', concepts: ['Algebra'], count: 1, notebookId: notebook.id }, { now: T + 2000 });
    assert.equal(revision.title, 'Retry missed: Algebra');
    assert.equal(revision.topic, 'Algebra');
    assert.equal(revision.difficulty, null);
    assert.equal(revision.timeLimitSec, 0);
    assert.deepEqual(revision.types, ['mcq']);
    assert.equal(revision.questions.length, 1);
    assert.equal(revision.questions[0].question, sat_math[0].prompt);
    assert.equal(revision.questions[0].points, 1);
    assert_no_answer_keys(revision);
    assert.deepEqual(examlab.get_exam(token, revision.id), revision);
    assert.equal(examlab.get_exam(other, revision.id), null);
    const artifact = artifacts.find_artifact_by_payload(owner, 'exam', revision.id);
    assert.ok(artifact);
    assert.equal(artifact.notebookId, notebook.id);
    assert.deepEqual(artifact.sources, []);

    const retried = await examlab.submit_exam(token, revision.id, { answers: { 1: sat_math[0].answer }, durationSec: 12 }, { now: T + 3000, record_activity: false });
    assert.equal(retried.grading, 'objective');
    assert.equal(retried.percentage, 100);
    assert.equal(retried.earned, 1);
    assert.equal(retried.total, 1);
    assert.equal(retried.items[0].sourceId, 'sat-math-1');
    assert.deepEqual(examlab.get_attempt(token, attempt.id), attempt, 'original attempt must stay unchanged');
    assert.equal(examlab.get_attempt(token, attempt.id).percentage, 60);
    assert.equal(examlab.get_exam(token, started.id).title, started.title);
    assert.deepEqual(examlab.list_history(token).map(item => item.id), [retried.id, attempt.id]);

    await assert.rejects(examlab.start_revision_exam(token, { mode: 'missed', concepts: ['Algebra'], sourceIds: [notebook.id] }),
      error => error.status === 400 && error.code === 'invalid_revision');
    await assert.rejects(examlab.start_revision_exam(token, { mode: 'missed', concepts: [] }),
      error => error.status === 400 && error.code === 'invalid_revision');
    await assert.rejects(examlab.start_revision_exam(token, { mode: 'missed', concepts: ['Algebra'], extra: true }),
      error => error.status === 400 && error.code === 'invalid_revision');
    await assert.rejects(examlab.start_revision_exam(token, { mode: 'missed', concepts: ['Missing concept'] }),
      error => error.status === 404 && error.code === 'no_mistakes');
    await assert.rejects(examlab.start_revision_exam(other, { mode: 'missed', concepts: ['Algebra'] }),
      error => error.status === 404 && error.code === 'no_mistakes');

    const foreign = notebooks.create_notebook(owner_key(other), { title: 'Foreign notebook', subject: 'Math' }).notebook;
    const countBefore = artifacts.list_artifacts(owner, { kind: 'exam' }).items.length;
    await assert.rejects(examlab.start_revision_exam(token, { mode: 'missed', concepts: ['Algebra'], notebookId: foreign.id }),
      error => error.status === 404 && error.code === 'not_found');
    assert.equal(artifacts.list_artifacts(owner, { kind: 'exam' }).items.length, countBefore, 'failed scope must not leave an exam artifact');
  });
});

test('local bank revision picks fresh questions for missed concepts and stays offline', async () => {
  const token = session_store().create();
  const T = 1700002000000;
  await offline(async () => {
    const started = await examlab.start_preset_exam(token, { presetId: 'sat-math' }, { now: T });
    await examlab.submit_exam(token, started.id, {
      answers: { 1: sat_math[0].answer, 2: sat_math[1].answer, 3: sat_math[2].answer, 4: wrong_index(sat_math[3]), 5: sat_math[4].answer },
      durationSec: 30
    }, { now: T + 1000, record_activity: false });
    const notebook = await examlab.list_mistakes(token);
    const geometry = notebook.concepts.find(item => item.concept === 'Geometry');
    assert.ok(geometry);
    assert.ok(geometry.bankQuestionCount > 0);
    assert.equal(notebook.concepts.find(item => item.concept === 'Algebra'), undefined);
    assert.equal(notebook.revision.bankAvailable, true);

    const revision = await examlab.start_revision_exam(token, { mode: 'bank', concepts: ['Geometry'], count: 20 }, { now: T + 2000 });
    assert.equal(revision.title, 'Bank revision: Geometry');
    assert.equal(revision.timeLimitSec, 0);
    assert.equal(revision.questions.length, geometry.bankQuestionCount);
    assert.ok(revision.questions.length >= 2);
    assert_no_answer_keys(revision);
    for (const question of revision.questions) {
      const source = bank_questions.find(item => item.prompt === question.question);
      assert.ok(source);
      assert.match(source.topic.toLowerCase(), /geometry/);
      assert.notEqual(source.examId, 'sat-math');
      assert.equal(question.question === sat_math[3].prompt, false, 'seen bank questions are excluded');
    }
    const submitted = await examlab.submit_exam(token, revision.id, {
      answers: Object.fromEntries(revision.questions.map(question => [question.id, answer_for_prompt(question.question)])),
      durationSec: 25
    }, { now: T + 3000, record_activity: false });
    assert.equal(submitted.grading, 'objective');
    assert.equal(submitted.percentage, 100);
    for (const item of submitted.items) {
      const source = bank_questions.find(question => question.id === item.sourceId);
      assert.ok(source);
      assert.match(source.topic.toLowerCase(), /geometry/);
      assert.notEqual(source.examId, 'sat-math');
    }
  });
});

test('open-answer mistakes retry offline with rubric grading and original points', async () => {
  const token = session_store().create();
  const T = 1700003000000;
  await offline(async () => {
    const generated = JSON.stringify({ title: 'Cell check', items: [mcq_item(1), short_item(), free_item()] });
    const exam = await examlab.generate_exam(token, {
      topic: 'Cell revision', questionCount: 3, difficulty: 'medium', timeLimitMin: 10, types: ['mcq', 'short', 'free']
    }, { ask: async () => generated, now: T });
    const original = await examlab.submit_exam(token, exam.id, {
      answers: { 1: 0, 2: 'No idea', 3: '' }, durationSec: 30
    }, { now: T + 1000, record_activity: false });
    assert.equal(original.percentage, 0);
    assert.equal(original.grading, 'rubric');

    const notebook = await examlab.list_mistakes(token);
    assert.deepEqual(notebook.mistakes.map(item => item.type).sort(), ['free', 'mcq', 'short']);
    assert.equal(notebook.summary.mistakes, 3);
    assert.equal(notebook.summary.bankQuestions, 0);
    assert.equal(notebook.revision.bankAvailable, false);
    assert.deepEqual(notebook.mistakes.find(item => item.type === 'short').lastMissed, {
      attemptId: original.id,
      attemptTitle: 'Cell check',
      submittedAt: T + 1000,
      userAnswer: 'No idea',
      verdict: 'incorrect',
      earned: 0,
      points: 2,
      feedback: 'No rubric points matched. Compare your answer with the model answer.',
      matched: [],
      missing: ['thylakoid membranes', 'chloroplast']
    });

    await assert.rejects(examlab.start_revision_exam(token, { mode: 'bank', concepts: ['Bond polarity'] }),
      error => error.status === 404 && error.code === 'no_bank_questions');

    const revision = await examlab.start_revision_exam(token, {
      mode: 'missed', concepts: ['Bond polarity', 'Light reactions', 'Calvin cycle'], count: 10
    }, { now: T + 2000 });
    assert.match(revision.title, /^Retry missed:/);
    assert.equal(revision.timeLimitSec, 0);
    assert.deepEqual(revision.types, ['mcq', 'short', 'free']);
    assert.deepEqual(Object.fromEntries(revision.questions.map(question => [question.type, question.points])), { mcq: 1, short: 2, free: 3 });
    assert_no_answer_keys(revision);

    const answers = {};
    for (const question of revision.questions) {
      if (question.type === 'mcq') answers[question.id] = 1;
      else if (question.question.includes('light reactions')) answers[question.id] = 'In the thylakoid membranes of the chloroplast.';
      else answers[question.id] = 'Chlorophyll breaks down, revealing yellow and orange pigments that were already present.';
    }
    const retried = await examlab.submit_exam(token, revision.id, { answers, durationSec: 60 }, { now: T + 3000, record_activity: false });
    assert.equal(retried.grading, 'rubric');
    assert.equal(retried.earned, 6);
    assert.equal(retried.total, 6);
    assert.equal(retried.percentage, 100);
    assert.ok(retried.items.every(item => item.verdict === 'correct'));
    assert.deepEqual(examlab.get_attempt(token, original.id), original, 'original open-answer attempt stays unchanged');
  });
});

test('AI revision targets missed concepts, grounds in notebook sources and reports missing providers', async () => {
  const token = session_store().create();
  const other = session_store().create();
  const owner = owner_key(token);
  const T = 1700004000000;
  await offline(async () => {
    await assert.rejects(examlab.start_revision_exam(token, { mode: 'generate', concepts: ['Algebra'] }),
      error => error.status === 400 && error.code === 'no_provider' && /Settings/.test(error.message));

    const notebook = notebooks.create_notebook(owner, { title: 'Chemistry revision', subject: 'Chemistry' }).notebook;
    const source = await sources.create_upload_source(owner, {
      filename: 'redox-revision.txt',
      mime: 'text/plain',
      data: Buffer.from('Synthetic revision note: balancing redox reactions uses half-reactions and electron transfer.')
    }, { notebookId: notebook.id, instructions: 'Focus on half-reactions.' });
    const calls = [];
    const ask = async (prompt, payload) => {
      calls.push({ prompt, payload });
      return JSON.stringify({ title: 'Model title should not replace revision title', items: [mcq_item(1, 'Redox balancing')] });
    };
    const revision = await examlab.start_revision_exam(token, {
      mode: 'generate',
      concepts: ['Redox balancing'],
      count: 1,
      types: ['mcq'],
      notebookId: notebook.id,
      sourceIds: [source.id]
    }, { ask, now: T });
    assert.equal(calls.length, 1);
    assert.match(calls[0].prompt, /Focused revision: Redox balancing/);
    assert.match(calls[0].prompt, /previously missed concepts/);
    assert.match(calls[0].prompt, /Synthetic revision note/);
    assert.match(calls[0].prompt, /Focus on half-reactions/);
    assert.equal(revision.title, 'Focused revision: Redox balancing');
    assert.equal(revision.topic, 'Focused revision: Redox balancing');
    assert.equal(revision.timeLimitSec, 0);
    assert.equal(revision.difficulty, 'medium');
    assert.deepEqual(revision.questions.map(question => question.type), ['mcq']);
    assert_no_answer_keys(revision);
    const artifact = artifacts.find_artifact_by_payload(owner, 'exam', revision.id);
    assert.ok(artifact);
    assert.equal(artifact.notebookId, notebook.id);
    assert.deepEqual(artifact.sources.map(item => item.id), [source.id]);

    await assert.rejects(examlab.start_revision_exam(other, {
      mode: 'generate', concepts: ['Redox balancing'], count: 1, types: ['mcq'], notebookId: notebook.id, sourceIds: [source.id]
    }, { ask: () => assert.fail('foreign source reached the model') }), error => error.status === 404);
  });
});

test('HTTP mistake notebook and revision routes keep owner isolation, guards and pre-submission answer privacy', async () => {
  const httpdir = mkdtempSync(join(tmpdir(), 'pagelm-examlab-revision-http-'));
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

    const empty = await (await fetch(`${appUrl}/exams/mistakes`, { headers: { cookie: cookieA } })).json();
    assert.equal(empty.ok, true);
    assert.deepEqual(empty.mistakes, []);
    assert.deepEqual(empty.concepts, []);
    assert.equal(empty.summary.attempts, 0);
    assert.deepEqual(empty.revision, { aiAvailable: false, offlineAvailable: false, bankAvailable: false });

    const unauth = await fetch(`${appUrl}/exams/revision`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'missed', concepts: ['Algebra'] })
    });
    assert.equal(unauth.status, 401);

    const startRes = await fetch(`${appUrl}/exams/generate`, {
      method: 'POST', headers: { cookie: cookieA, 'content-type': 'application/json' }, body: JSON.stringify({ presetId: 'sat-math' })
    });
    assert.equal(startRes.status, 201);
    const startedExam = (await startRes.json()).exam;
    assert_no_answer_keys(startedExam);

    const submitRes = await fetch(`${appUrl}/exams/${startedExam.id}/submit`, {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({
        answers: { 1: wrong_index(sat_math[0]), 2: sat_math[1].answer, 3: wrong_index(sat_math[2]), 4: sat_math[3].answer, 5: sat_math[4].answer },
        durationSec: 30
      })
    });
    assert.equal(submitRes.status, 200);
    const originalAttempt = (await submitRes.json()).attempt;

    const notebookRes = await fetch(`${appUrl}/exams/mistakes`, { headers: { cookie: cookieA } });
    assert.equal(notebookRes.status, 200);
    const notebook = await notebookRes.json();
    assert.equal(notebook.ok, true);
    assert.equal(notebook.mistakes.length, 2);
    assert.equal(notebook.summary.missedAttempts, 1);
    assert.equal(notebook.concepts[0].concept, 'Algebra');
    assert.ok(notebook.concepts[0].bankQuestionCount > 0);
    assert.equal(notebook.revision.aiAvailable, false);
    assert.equal(notebook.revision.bankAvailable, true);

    const otherNotebook = await (await fetch(`${appUrl}/exams/mistakes`, { headers: { cookie: cookieB } })).json();
    assert.deepEqual(otherNotebook.mistakes, []);
    assert.equal(otherNotebook.summary.attempts, 0);
    assert.equal((await fetch(`${appUrl}/exams/${startedExam.id}`, { headers: { cookie: cookieB } })).status, 404);
    const foreignStart = await fetch(`${appUrl}/exams/revision`, {
      method: 'POST', headers: { cookie: cookieB, 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'missed', concepts: ['Algebra'] })
    });
    assert.equal(foreignStart.status, 404);
    assert.equal((await foreignStart.json()).error, 'no_mistakes');

    const revisionRes = await fetch(`${appUrl}/exams/revision`, {
      method: 'POST', headers: { cookie: cookieA, 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'missed', concepts: ['Algebra'] })
    });
    assert.equal(revisionRes.status, 201);
    const revisionExam = (await revisionRes.json()).exam;
    assert.equal(revisionExam.questions.length, 2);
    assert.equal(revisionExam.timeLimitSec, 0);
    assert_no_answer_keys(revisionExam);
    assert.ok(revisionExam.questions.every(question => question.concept === 'Algebra'));
    assert.equal((await fetch(`${appUrl}/exams/${revisionExam.id}`, { headers: { cookie: cookieA } })).status, 200);
    assert.equal((await fetch(`${appUrl}/exams/${revisionExam.id}`, { headers: { cookie: cookieB } })).status, 404);
    const reloadedRevision = (await (await fetch(`${appUrl}/exams/${revisionExam.id}`, { headers: { cookie: cookieA } })).json()).exam;
    assert_no_answer_keys(reloadedRevision);

    const originalReload = await (await fetch(`${appUrl}/exams/attempts/${originalAttempt.id}`, { headers: { cookie: cookieA } })).json();
    assert.deepEqual(originalReload.attempt, originalAttempt);

    const revisionAnswers = {};
    for (const question of revisionExam.questions) revisionAnswers[question.id] = answer_for_prompt(question.question);
    const revisionSubmit = await fetch(`${appUrl}/exams/${revisionExam.id}/submit`, {
      method: 'POST', headers: { cookie: cookieA, 'content-type': 'application/json' }, body: JSON.stringify({ answers: revisionAnswers, durationSec: 10 })
    });
    assert.equal(revisionSubmit.status, 200);
    const retriedAttempt = (await revisionSubmit.json()).attempt;
    assert.equal(retriedAttempt.grading, 'objective');
    assert.equal(retriedAttempt.percentage, 100);
    const originalAfter = await (await fetch(`${appUrl}/exams/attempts/${originalAttempt.id}`, { headers: { cookie: cookieA } })).json();
    assert.deepEqual(originalAfter.attempt, originalAttempt);
    const history = await (await fetch(`${appUrl}/exams/history`, { headers: { cookie: cookieA } })).json();
    assert.equal(history.attempts.length, 2);

    const bankRes = await fetch(`${appUrl}/exams/revision`, {
      method: 'POST', headers: { cookie: cookieA, 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'bank', concepts: ['Geometry'] })
    });
    assert.equal(bankRes.status, 201);
    const bankExam = (await bankRes.json()).exam;
    assert.ok(bankExam.questions.length > 0);
    assert_no_answer_keys(bankExam);
    for (const question of bankExam.questions) {
      const source = bank_questions.find(item => item.prompt === question.question);
      assert.ok(source);
      assert.match(source.topic.toLowerCase(), /geometry/);
      assert.notEqual(source.examId, 'sat-math');
    }

    const badSourceRes = await fetch(`${appUrl}/exams/revision`, {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'bank', concepts: ['Geometry'], sourceIds: ['11111111-1111-4111-8111-111111111111'] })
    });
    assert.equal(badSourceRes.status, 400);
    assert.equal((await badSourceRes.json()).error, 'invalid_revision');

    const noProviderRes = await fetch(`${appUrl}/exams/revision`, {
      method: 'POST', headers: { cookie: cookieA, 'content-type': 'application/json' }, body: JSON.stringify({ mode: 'generate', concepts: ['Algebra'], count: 1, types: ['mcq'] })
    });
    assert.equal(noProviderRes.status, 400);
    const noProvider = await noProviderRes.json();
    assert.equal(noProvider.error, 'no_provider');
    assert.match(noProvider.message, /Settings/);

    const notebookA = (await (await fetch(`${appUrl}/api/v1/notebooks`, {
      method: 'POST', headers: { cookie: cookieA, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Algebra focus', subject: 'Math' })
    })).json()).notebook;
    const notebookB = (await (await fetch(`${appUrl}/api/v1/notebooks`, {
      method: 'POST', headers: { cookie: cookieB, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Other notebook', subject: 'Math' })
    })).json()).notebook;
    const scopedRevisionRes = await fetch(`${appUrl}/exams/revision`, {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'missed', concepts: ['Algebra'], notebookId: notebookA.id })
    });
    assert.equal(scopedRevisionRes.status, 201);
    const scopedRevision = (await scopedRevisionRes.json()).exam;
    const scopedArtifacts = await (await fetch(`${appUrl}/api/v1/artifacts?kind=exam&notebookId=${notebookA.id}`, { headers: { cookie: cookieA } })).json();
    assert.ok(scopedArtifacts.items.some(item => item.title === scopedRevision.title && item.notebookId === notebookA.id));

    const foreignScopeRes = await fetch(`${appUrl}/exams/revision`, {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'missed', concepts: ['Algebra'], notebookId: notebookB.id })
    });
    assert.equal(foreignScopeRes.status, 404);
  } finally {
    if (appServer && appServer.exitCode === null && appServer.signalCode === null) appServer.kill('SIGTERM');
    if (appExit) await appExit;
    rmSync(httpdir, { recursive: true, force: true });
  }
});
