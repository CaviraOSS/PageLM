import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-examlab-'));
let examlab, session_store, open_db, token, other_token;

before(async () => {
  process.chdir(dir);
  examlab = await import('../dist/modules/study/examlab.js');
  ({ session_store } = await import('../dist/modules/auth/sessions.js'));
  ({ open_db } = await import('../dist/modules/db/sqlite.js'));
  token = session_store().create();
  other_token = session_store().create();
  assert.ok(token && other_token);
});

after(() => {
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

const mcq = index => ({
  type: 'mcq',
  concept: 'Bond polarity',
  question: `Which choice best describes bond polarity ${index}?`,
  options: ['Non-polar', 'Polar covalent', 'Ionic', 'Metallic'],
  correctIndex: 1,
  answer: 'Polar covalent',
  rubric: [],
  hint: 'Think electronegativity.',
  explanation: 'Unequal electron sharing produces a polar covalent bond.',
  points: 1
});

const short = () => ({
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

const free = () => ({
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

const generated = (items, title = 'Photosynthesis check') => JSON.stringify({ title, items });

test('generation validates, retries, persists and keeps answers out of the public payload', async () => {
  const prompts = [];
  let calls = 0;
  const ask = async (prompt, topic, _env, _history, format, _signal, validate) => {
    calls++;
    prompts.push({ prompt, topic, format });
    if (calls === 1) assert.equal(validate(JSON.stringify({ title: 'Broken', items: [mcq(1)] })), false);
    const raw = generated([mcq(1), short(), free()]);
    assert.equal(validate(raw), true);
    return raw;
  };
  const exam = await examlab.generate_exam(token, {
    topic: 'Photosynthesis',
    questionCount: 3,
    difficulty: 'medium',
    timeLimitMin: 10,
    types: ['mcq', 'short', 'free']
  }, { ask, now: 1700000000000 });

  assert.equal(calls, 1);
  assert.match(prompts[0].prompt, /1 multiple-choice, 1 short-answer, 1 free-response/);
  assert.match(prompts[0].prompt, /medium/);
  assert.equal(prompts[0].format.properties.items.type, 'array');
  assert.equal(exam.title, 'Photosynthesis check');
  assert.equal(exam.topic, 'Photosynthesis');
  assert.equal(exam.timeLimitSec, 600);
  assert.equal(exam.createdAt, 1700000000000);
  assert.equal(exam.questions.length, 3);
  assert.deepEqual(exam.questions.map(question => question.type), ['mcq', 'short', 'free']);
  for (const question of exam.questions) {
    assert.equal('answer' in question, false);
    assert.equal('correctIndex' in question, false);
    assert.equal('explanation' in question, false);
    assert.equal('rubric' in question, false);
  }
  assert.equal(exam.questions[0].options.length, 4);
  assert.equal(exam.questions[0].points, 1);
  assert.equal(exam.questions[2].points, 3);

  const reloaded = examlab.get_exam(token, exam.id);
  assert.deepEqual(reloaded, exam);
  assert.equal(examlab.get_exam(other_token, exam.id), null);
});

test('generation rejects bad structures, accepts notes/source material and reports missing providers', async () => {
  const bad_types = async () => generated([short(), short(), short()]);
  await assert.rejects(examlab.generate_exam(token, {
    topic: 'Excluded topic', questionCount: 3, timeLimitMin: 5, types: ['mcq', 'short']
  }, { ask: bad_types }), /invalid exam/);

  const seen = [];
  const ask = async (prompt, topic) => {
    seen.push({ prompt, topic });
    return generated([mcq(1), short(), free()], 'Notes exam');
  };
  const notes = await examlab.generate_exam(token, {
    topic: '', material: 'Photosynthesis converts light energy into chemical energy in chloroplasts.', questionCount: 3, timeLimitMin: 0, types: ['mcq', 'short', 'free']
  }, { ask });
  assert.match(seen[0].prompt, /Ground every question in the supplied study material/);
  assert.match(seen[0].prompt, /chloroplasts/);
  assert.equal(notes.timeLimitSec, 0);
  assert.equal(notes.topic, 'Photosynthesis converts light energy into chemical energy in chloroplasts.');

  const chatId = '11111111-1111-4111-8111-111111111111';
  const documentId = '22222222-2222-4222-8222-222222222222';
  const chats = open_db('chats.sqlite');
  chats.exec('create table if not exists chats (id text primary key, owner text not null, title text not null, at integer not null)');
  chats.exec('create table if not exists documents (chat text not null, filename text not null, content text not null, id text)');
  const owner = (await import('node:crypto')).createHash('sha256').update(token).digest('hex');
  chats.prepare('insert into chats values (?, ?, ?, ?)').run(chatId, owner, 'Biology notes', Date.now());
  chats.prepare('insert into documents values (?, ?, ?, ?)').run(chatId, 'autumn-leaves.txt', 'Autumn leaves change colour when chlorophyll breaks down.', documentId);
  chats.close();

  const sources = examlab.list_sources(token);
  assert.equal(sources.length, 1);
  assert.deepEqual(sources[0], { id: documentId, chatId, filename: 'autumn-leaves.txt', chatTitle: 'Biology notes' });
  assert.deepEqual(examlab.list_sources(other_token), []);

  const source_exam = await examlab.generate_exam(token, {
    source: { chatId, documentId }, questionCount: 3, timeLimitMin: 15, types: ['mcq', 'short', 'free']
  }, { ask });
  assert.equal(source_exam.topic, 'autumn leaves');
  assert.match(seen[1].prompt, /Autumn leaves change colour/);

  const saved = { ...process.env };
  const saved_provider = process.env.LLM_PROVIDER, saved_key = process.env.OPENAI_API_KEY;
  delete process.env.LLM_PROVIDER; delete process.env.OPENAI_API_KEY;
  const previous_cwd = process.cwd();
  try {
    // No active selection and no key: generation must ask for credentials.
    const no_provider = await examlab.generate_exam(token, { topic: 'No model', questionCount: 1, types: ['mcq'] }).catch(err => err);
    assert.equal(no_provider.code, 'no_provider');
    assert.equal(no_provider.status, 400);
    assert.match(no_provider.message, /Settings/);
  } finally {
    process.env = saved;
    if (saved_provider === undefined) delete process.env.LLM_PROVIDER; else process.env.LLM_PROVIDER = saved_provider;
    if (saved_key === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = saved_key;
    process.chdir(previous_cwd);
  }
});

test('submission grades objective and AI open answers, saves history and isolates owners', async () => {
  const exam_source = generated([mcq(1), short(), free()]);
  const exam = await examlab.generate_exam(token, {
    topic: 'Photosynthesis', questionCount: 3, timeLimitMin: 10, types: ['mcq', 'short', 'free']
  }, { ask: async () => exam_source });

  const grader_calls = [];
  const grader = async (prompt, topic, _env, _history, format) => {
    grader_calls.push(JSON.parse(topic));
    assert.match(prompt, /fair exam grader/);
    assert.equal(format.properties.items.type, 'array');
    return JSON.stringify({ items: [
      { id: 2, score: 1, feedback: 'Names the thylakoid membranes.', matched: ['thylakoid membranes', 'chloroplast'], missing: [] },
      { id: 3, score: 0.5, feedback: 'Mentions chlorophyll but misses pigment colour.', matched: ['chlorophyll breaks down'], missing: ['yellow and orange pigments revealed'] }
    ] });
  };

  const attempt = await examlab.submit_exam(token, exam.id, {
    answers: { 1: 1, 2: 'In the thylakoid membranes of the chloroplast.', 3: 'Chlorophyll breaks down in autumn.' },
    durationSec: 321,
    autoSubmitted: false
  }, { ask: grader, now: 1700000001000 });

  assert.equal(grader_calls.length, 1);
  assert.equal(grader_calls[0].length, 2);
  assert.equal(attempt.earned, 1 + 2 + 1.5);
  assert.equal(attempt.total, 6);
  assert.equal(attempt.percentage, 75);
  assert.equal(attempt.grading, 'ai');
  assert.equal(attempt.durationSec, 321);
  assert.equal(attempt.submittedAt, 1700000001000);
  assert.equal(attempt.items[0].verdict, 'correct');
  assert.equal(attempt.items[1].verdict, 'correct');
  assert.equal(attempt.items[2].verdict, 'partial');
  assert.equal(attempt.items[2].feedback, 'Mentions chlorophyll but misses pigment colour.');
  assert.deepEqual(attempt.items[2].matched, ['chlorophyll breaks down']);
  assert.equal(attempt.items[0].correctAnswer, 'Polar covalent');
  assert.match(attempt.items[0].explanation, /polar covalent/i);
  assert.deepEqual(attempt.weakTopics.map(topic => topic.concept), ['Calvin cycle']);
  assert.deepEqual(attempt.breakdown, [
    { type: 'mcq', count: 1, earned: 1, total: 1 },
    { type: 'short', count: 1, earned: 2, total: 2 },
    { type: 'free', count: 1, earned: 1.5, total: 3 }
  ]);

  const stored = examlab.get_attempt(token, attempt.id);
  assert.deepEqual(stored, attempt);
  assert.equal(examlab.get_attempt(other_token, attempt.id), null);
  assert.deepEqual(examlab.list_history(token).map(item => item.id), [attempt.id]);
  assert.equal(examlab.list_history(token)[0].percentage, 75);
  assert.deepEqual(examlab.list_history(other_token), []);
  await assert.rejects(examlab.submit_exam(other_token, exam.id, { answers: {} }), err => err.status === 404 && err.code === 'exam not found');
  assert.equal(examlab.delete_attempt(other_token, attempt.id), false);
  assert.equal(examlab.delete_attempt(token, attempt.id), true);
  assert.deepEqual(examlab.list_history(token), []);
});

test('unanswered open answers and failed AI grading fall back to rubric scoring', async () => {
  const exam_source = generated([mcq(1), short(), free()]);
  const exam = await examlab.generate_exam(token, {
    topic: 'Photosynthesis', questionCount: 3, timeLimitMin: 10, types: ['mcq', 'short', 'free']
  }, { ask: async () => exam_source });

  const failed_grader = async () => { throw new Error('provider unavailable'); };
  let calls = 0;
  const counting_grader = async () => { calls++; throw new Error('nope'); };
  const attempt = await examlab.submit_exam(token, exam.id, {
    answers: { 1: 'Polar covalent', 2: '' },
    durationSec: 12,
    autoSubmitted: true
  }, { ask: counting_grader, record_activity: false });
  // Only the empty short answer should be dropped; the free question is unanswered too, so no grader call happens.
  assert.equal(calls, 0);
  assert.equal(attempt.items[1].verdict, 'unanswered');
  assert.equal(attempt.items[2].verdict, 'unanswered');
  assert.equal(attempt.grading, 'objective');
  assert.equal(attempt.autoSubmitted, true);
  assert.equal(attempt.items[0].userAnswer, 1);

  // Partial rubric answer falls back to local matching without an AI grader.
  const exam2 = await examlab.generate_exam(token, {
    topic: 'Photosynthesis', questionCount: 3, timeLimitMin: 10, types: ['mcq', 'short', 'free']
  }, { ask: async () => exam_source });
  const previous_provider = process.env.LLM_PROVIDER, previous_key = process.env.OPENAI_API_KEY;
  delete process.env.LLM_PROVIDER; delete process.env.OPENAI_API_KEY;
  try {
    const partial = await examlab.submit_exam(token, exam2.id, {
      answers: { 1: 0, 2: 'Thylakoid membranes inside the chloroplast', 3: 'The green chlorophyll breaks down and yellow pigments show.' },
      durationSec: 60
    }, { record_activity: false });
    assert.equal(partial.grading, 'rubric');
    assert.equal(partial.items[0].verdict, 'incorrect');
    assert.equal(partial.items[1].verdict, 'correct');
    assert.equal(partial.items[1].gradedBy, 'rubric');
    assert.equal(partial.items[2].verdict, 'partial');
    assert.ok(partial.items[2].matched.length >= 1);
    assert.equal(partial.percentage, Math.round((2 + 1.5) / 6 * 100));
    assert.equal(partial.items[1].userAnswer, 'Thylakoid membranes inside the chloroplast');
  } finally {
    if (previous_provider !== undefined) process.env.LLM_PROVIDER = previous_provider;
    if (previous_key !== undefined) process.env.OPENAI_API_KEY = previous_key;
  }
});

test('submission input validation rejects malformed bodies', async () => {
  const exam = await examlab.generate_exam(token, {
    topic: 'Photosynthesis', questionCount: 1, timeLimitMin: 10, types: ['mcq']
  }, { ask: async () => generated([mcq(1)]) });
  await assert.rejects(examlab.submit_exam(token, exam.id, { answers: { 1: 9 } }), err => err.status === 400 && err.code === 'invalid submission');
  await assert.rejects(examlab.submit_exam(token, exam.id, { answers: {}, extra: true }), err => err.status === 400);
  await assert.rejects(examlab.submit_exam(token, 'not-a-uuid', { answers: {} }), err => err.status === 404);
  await assert.rejects(examlab.generate_exam(token, { topic: '', questionCount: 5, types: ['mcq'] }, { ask: async () => generated([mcq(1)]) }), err => err.status === 400);
});

test('ExamLab React page is wired through the workspace bridge and built styles', () => {
  const read = path => readFileSync(join(root, path), 'utf8');
  assert.match(read('src/app/(workspace)/_components/WorkspacePage.tsx'), /case 'exam':\s*\n\s*return <ExamPage/);
  assert.match(read('src/app/(workspace)/_components/useWorkspaceBridge.tsx'), /exam: model => show\(\{ route: 'exam', model \}\)/);
  assert.match(read('src/app/(workspace)/_runtime/live.js'), /window\.__pagelmWorkspace\.exam\(/);
  assert.match(read('src/app/exams/generate/route.ts'), /examlab_input/);
  assert.match(read('public/assets/workspace/areas/practice.css'), /border: 1px solid #1b1b21/);
});
