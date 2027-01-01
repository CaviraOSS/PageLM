import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-examlab-adaptive-'));
const bank_catalog = JSON.parse(readFileSync(join(root, 'src/modules/study/presets/catalog.json'), 'utf8'));
let examlab, session_store, token, other_token;

before(async () => {
  process.chdir(dir);
  examlab = await import('../dist/modules/study/examlab.js');
  ({ session_store } = await import('../dist/modules/auth/sessions.js'));
  token = session_store().create();
  other_token = session_store().create();
  assert.ok(token && other_token);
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

const numerical_item = () => ({
  type: 'numerical',
  concept: 'Kinematics',
  question: 'A car accelerates at 2 m/s^2 for 3 s. What is its change in speed?',
  options: [],
  correctIndex: -1,
  answer: '6',
  rubric: [],
  hint: 'Use the velocity relation for constant acceleration.',
  hints: ['Recall how acceleration relates to velocity.', 'Multiply acceleration by the time interval.'],
  tolerance: 0.01,
  unit: 'm/s',
  explanation: 'Change in speed is 2 × 3 = 6 m/s.',
  points: 2
});

const assertion_item = () => ({
  type: 'assertion',
  concept: 'Newton laws',
  question: 'Consider the assertion and reason below.',
  assertion: 'A body at rest stays at rest unless acted on by a net force.',
  reason: 'Inertia is the tendency to resist changes in motion.',
  options: [
    'Both A and R are true and R is the correct explanation of A',
    'Both A and R are true but R is NOT the correct explanation of A',
    'A is true but R is false',
    'A is false but R is true'
  ],
  correctIndex: 0,
  answer: 'Both A and R are true and R is the correct explanation of A',
  rubric: [],
  hint: 'Think about the first law of motion.',
  hints: ['Consider Newton’s first law.', 'Ask whether inertia explains the assertion.'],
  explanation: 'Both statements are true and the reason explains the assertion.',
  points: 1
});

const generated = (items, title = 'Rich types check') => JSON.stringify({ title, items });

const assert_no_answer_keys = exam => {
  for (const question of exam.questions) {
    for (const field of ['answer', 'correctIndex', 'explanation', 'hint', 'rubric', 'sourceId']) {
      assert.equal(field in question, false, `public question must not expose ${field}`);
    }
    assert.ok(Array.isArray(question.hints), 'public question includes progressive hints array');
  }
};

test('rich question types generate, grade numerical tolerance/units and assertion-reason, and drive analytics', async () => {
  const seen = [];
  const ask = async prompt => {
    seen.push(prompt);
    return generated([numerical_item(), assertion_item()]);
  };
  const exam = await examlab.generate_exam(token, {
    topic: 'Mechanics', questionCount: 2, difficulty: 'medium', timeLimitMin: 10, types: ['numerical', 'assertion']
  }, { ask, now: 1700000000000 });
  assert.match(seen[0], /1 numerical, 1 assertion-reason/);
  assert.match(seen[0], /Numerical: options is \[\]/);
  assert.match(seen[0], /Assertion-reason: question states the task/);
  assert.equal(exam.questions[0].type, 'numerical');
  assert.equal(exam.questions[0].unit, 'm/s');
  assert.equal(exam.questions[0].tolerance, 0.01);
  assert.equal(exam.questions[0].points, 2);
  assert.deepEqual(exam.questions[0].hints, numerical_item().hints);
  assert.equal(exam.questions[1].type, 'assertion');
  assert.equal(exam.questions[1].options.length, 4);
  assert.equal(exam.questions[1].points, 1);
  assert_no_answer_keys(exam);
  assert.equal('assertion' in exam.questions[1], true);
  assert.equal(JSON.stringify(exam.questions[1]).includes('correct explanation of A'), true);
  assert.deepEqual(examlab.get_exam(token, exam.id), exam);

  const attempt = await examlab.submit_exam(token, exam.id, {
    answers: { 1: '6.005 m/s', 2: 1 },
    durationSec: 45,
    confidence: { 1: 'low', 2: 'high' },
    timings: { 1: 12.5, 2: 20 }
  }, { now: 1700000010000 });
  assert.equal(attempt.items[0].verdict, 'correct', 'within numeric tolerance and matching unit');
  assert.equal(attempt.items[0].earned, 2);
  assert.equal(attempt.items[0].confidence, 'low');
  assert.equal(attempt.items[0].elapsedSec, 12.5);
  assert.equal(attempt.items[1].verdict, 'incorrect');
  assert.equal(attempt.items[1].assertion, assertion_item().assertion);
  assert.equal(attempt.items[1].reason, assertion_item().reason);
  assert.equal(attempt.items[1].confidence, 'high');
  assert.equal(attempt.percentage, 67);
  assert.equal(attempt.analytics.avgSecPerQuestion, 16.3);
  assert.equal(attempt.analytics.confidence.enabled, true);
  assert.equal(attempt.analytics.confidence.highConfidenceMistakes, 1);
  assert.equal(attempt.analytics.confidence.lowConfidenceGuesses, 1);
  assert.equal(attempt.analytics.confidence.buckets.length, 2);
  assert.deepEqual(attempt.analytics.types.map(row => row.key), ['numerical', 'assertion']);
  assert.deepEqual(attempt.analytics.topics.map(row => row.label).sort(), ['Kinematics', 'Newton laws']);
  assert.deepEqual(examlab.get_attempt(token, attempt.id), attempt);
  assert.equal(examlab.get_attempt(other_token, attempt.id), null);

  const retake = await examlab.submit_exam(token, exam.id, {
    answers: { 1: '6', 2: 0 },
    durationSec: 20,
    confidence: { 1: 'medium', 2: 'medium' },
    timings: { 1: 9, 2: 11 }
  }, { now: 1700000020000 });
  assert.equal(retake.items[0].verdict, 'incorrect');
  assert.match(retake.items[0].feedback, /m\/s/);
  assert.equal(retake.items[1].verdict, 'correct');
  assert.equal(retake.percentage, 33);
  assert.equal(retake.analytics.confidence.highConfidenceMistakes, 0);
  assert.equal(retake.analytics.confidence.lowConfidenceGuesses, 0);
});

test('adaptive mode selects weak concepts offline from the bank and ramps difficulty', async () => {
  await offline(async () => {
    const seed = await examlab.start_preset_exam(token, { presetId: 'sat-math' }, { now: 1700000100000 });
    const blank = await examlab.submit_exam(token, seed.id, {
      answers: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      durationSec: 60,
      timings: { 1: 15, 2: 12, 3: 10, 4: 13, 5: 10 }
    }, { now: 1700000110000, record_activity: false });
    assert.ok(blank.percentage < 100);

    const adaptive = await examlab.start_adaptive_exam(token, {
      questionCount: 5, timeLimitMin: 0, source: 'bank'
    }, { now: 1700000120000 });
    assert.equal(adaptive.adaptive.source, 'bank');
    assert.equal(adaptive.adaptive.startDifficulty, 'easy');
    assert.ok(adaptive.adaptive.weakConcepts.length > 0);
    assert.deepEqual(adaptive.adaptive.levels, ['easy', 'easy', 'easy', 'medium', 'medium']);
    assert.equal(adaptive.questions.length, 5);
    assert.ok(adaptive.questions.every(question => question.type === 'mcq' && question.hints.length === 1));
    assert.ok(adaptive.questions.some(question => /algebra/i.test(question.concept)), 'weak Algebra questions are prioritised');
    assert_no_answer_keys(adaptive);
    assert.equal(JSON.stringify(adaptive).includes('answer'), false);
    const sourceIds = adaptive.questions.map(question => question.id);
    assert.equal(new Set(sourceIds).size, 5);
    assert.ok(adaptive.questions.every(question => typeof question.question === 'string' && question.options.length === 4));
    const difficulties = adaptive.questions.map(question => {
      return bank_catalog.questions.find(item => item.prompt === question.question)?.difficulty;
    });
    assert.ok(difficulties.every(value => value >= 1 && value <= 3));
    assert.ok(difficulties.slice(0, 3).every(value => value === 1) || difficulties[0] <= difficulties[difficulties.length - 1]);
    assert.deepEqual(examlab.get_exam(token, adaptive.id), adaptive);
    assert.equal(examlab.get_exam(other_token, adaptive.id), null);

    const report = examlab.history_report(token);
    assert.ok(report.attempts.length >= 1);
    assert.ok(report.analytics.attempts >= 1);
    assert.ok(report.analytics.types.some(row => row.key === 'mcq'));
    assert.ok(report.focus.weakConcepts.some(concept => /algebra/i.test(concept)));
    assert.equal(report.focus.recommendedDifficulty, 'easy');

    await assert.rejects(examlab.start_adaptive_exam(token, { questionCount: 2, source: 'ai' }),
      err => err.code === 'no_provider' && err.status === 400);
    await assert.rejects(examlab.start_adaptive_exam(token, { questionCount: 2, source: 'bank', extra: true }),
      err => err.status === 400);
  });
});

test('adaptive AI mode feeds past weak concepts into generation and stores the plan', async () => {
  const prompts = [];
  const ask = async prompt => {
    prompts.push(prompt);
    return generated([numerical_item(), assertion_item()], 'Adaptive mechanics');
  };
  const adaptive = await examlab.start_adaptive_exam(token, {
    questionCount: 2, topic: 'Chemical bonding', source: 'ai', timeLimitMin: 5, types: ['numerical', 'assertion']
  }, { ask, now: 1700000200000 });
  assert.equal(prompts.length, 1);
  assert.match(prompts[0], /Adaptive exam personalization/);
  assert.match(prompts[0], /Weak concepts to target first/);
  assert.match(prompts[0], /Algebra/);
  assert.match(prompts[0], /Chemical bonding/);
  assert.match(prompts[0], /Recommended starting difficulty: easy/);
  assert.equal(adaptive.difficulty, 'adaptive');
  assert.equal(adaptive.adaptive.source, 'ai');
  assert.equal(adaptive.adaptive.startDifficulty, 'easy');
  assert.deepEqual(adaptive.adaptive.levels, ['easy', 'medium']);
  assert.ok(adaptive.adaptive.weakConcepts.some(concept => /algebra/i.test(concept)));
  assert.ok(adaptive.adaptive.targetConcepts.some(concept => /algebra/i.test(concept)));
  assert.deepEqual(adaptive.questions.map(question => question.type), ['numerical', 'assertion']);
  assert_no_answer_keys(adaptive);
  assert.deepEqual(examlab.get_exam(token, adaptive.id), adaptive);

  const attempt = await examlab.submit_exam(token, adaptive.id, {
    answers: { 1: '6.00 m/s', 2: 0 },
    durationSec: 30,
    confidence: { 1: 'high', 2: 'high' },
    timings: { 1: 10, 2: 20 }
  }, { ask: async () => '{"items":[]}', now: 1700000210000, record_activity: false });
  assert.equal(attempt.percentage, 100);
  assert.equal(attempt.analytics.confidence.highConfidenceMistakes, 0);
  assert.equal(attempt.analytics.confidence.trackedAccuracy, 100);
  assert.equal(attempt.analytics.avgSecPerQuestion, 15);
});
