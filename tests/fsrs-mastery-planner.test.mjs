import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-fsrs-smart-'));
let learning, cards, fsrs, anki, mastery, scheduler, timetable, smart, plannerIndex, examPresets, sqlite, sessionStore, token, otherToken, ownerKey;

before(async () => {
  process.chdir(dir);
  learning = await import('../dist/modules/ai/learning.js');
  cards = await import('../dist/modules/study/flashcards.js');
  fsrs = await import('../dist/modules/study/fsrs.js');
  anki = await import('../dist/modules/study/anki.js');
  mastery = await import('../dist/modules/study/mastery-intelligence.js');
  scheduler = await import('../dist/modules/planner/scheduler.js');
  timetable = await import('../dist/modules/planner/timetable.js');
  smart = await import('../dist/modules/planner/smart.js');
  plannerIndex = await import('../dist/modules/planner/index.js');
  examPresets = await import('../dist/modules/study/exam-presets.js');
  sqlite = await import('../dist/modules/db/sqlite.js');
  ({ session_store: sessionStore } = await import('../dist/modules/auth/sessions.js'));
  ownerKey = sqlite.owner_key;
  token = sessionStore().create();
  otherToken = sessionStore().create();
});

after(() => { process.chdir(root); rmSync(dir, { recursive: true, force: true }); });

const DAY = 86400000;

test('legacy flashcard review rows migrate additively without losing schedules or history', () => {
  const store = sqlite.open_db('flashcards.sqlite');
  try {
    store.exec(`
      create table if not exists flashcards (owner text not null, id text primary key, question text not null, answer text not null, tag text not null, created integer not null);
      create table if not exists flashcard_reviews (owner text not null, card_id text not null, reps integer not null default 0, ease real not null default 2.5, interval_days integer not null default 0, due integer not null, last_rated integer not null, last_rating text not null, primary key (owner, card_id));
    `);
    const owner = ownerKey(token);
    const cardId = '11111111-1111-4111-8111-111111111111';
    const due = Date.now() - DAY;
    store.prepare('insert into flashcards (owner, id, question, answer, tag, created) values (?, ?, ?, ?, ?, ?)').run(owner, cardId, 'Old question', 'Old answer', 'Legacy', Date.now() - 5 * DAY);
    store.prepare('insert or replace into flashcard_reviews (owner, card_id, reps, ease, interval_days, due, last_rated, last_rating) values (?, ?, ?, ?, ?, ?, ?, ?)').run(owner, cardId, 3, 2.35, 7, due, Date.now() - 7 * DAY, 'good');
    cards.init_flashcard_schema(store);
    const columns = new Set(store.prepare('pragma table_info(flashcard_reviews)').all().map(row => String(row.name)));
    assert.ok(columns.has('stability') && columns.has('difficulty') && columns.has('state') && columns.has('fsrs'));
    const migrated = store.prepare('select reps, ease, interval_days, due, last_rated, last_rating, stability, difficulty, state, fsrs from flashcard_reviews where owner = ? and card_id = ?').get(owner, cardId);
    assert.equal(Number(migrated.reps), 3);
    assert.equal(Number(migrated.interval_days), 7);
    assert.equal(Number(migrated.due), due);
    assert.equal(String(migrated.last_rating), 'good');
    assert.equal(Number(migrated.fsrs), 1);
    assert.equal(String(migrated.state), 'review');
    assert.ok(Number(migrated.stability) >= 7);
    assert.equal(Number(migrated.difficulty) >= 1 && Number(migrated.difficulty) <= 10, true);
    const listed = cards.list_cards(token).find(card => card.id === cardId);
    assert.equal(listed.question, 'Old question');
    assert.equal(listed.reps, 3);
  } finally { store.close(); }
});

test('FSRS reviews schedule cards, preserve the legacy response contract and log history', () => {
  const first = fsrs.fsrs_schedule(null, 'good', Date.now());
  assert.equal(first.reps, 1);
  assert.equal(first.interval_days, 1);
  assert.equal(first.state, 'review');
  assert.ok(first.stability > 0 && first.difficulty >= 1);
  const again = fsrs.fsrs_schedule(first, 'again', Date.now() + DAY);
  assert.equal(again.state, 'relearning');
  assert.equal(again.lapses, 1);
  assert.equal(again.interval_days, 0);
  const recovered = fsrs.fsrs_schedule(again, 'good', Date.now() + DAY + 15 * 60000);
  assert.ok(recovered.interval_days >= 1);
  assert.equal(recovered.state, 'review');
  assert.ok(fsrs.retrievability(0, 5) === 1 && fsrs.retrievability(5, 5) < 1);

  const added = cards.add_card(token, { question: 'What is FSRS?', answer: 'A spaced repetition scheduler', tag: 'Study' });
  const review = cards.review_card(token, added.id, { rating: 'good' });
  assert.equal(review.rating, 'good');
  assert.equal(review.reps, 1);
  assert.equal(review.interval_days, 1);
  assert.ok(review.due > Date.now());
  assert.ok(review.stability > 0 && review.retrievability === 1);
  const listed = cards.list_cards(token).find(card => card.id === added.id);
  assert.equal(listed.type, 'basic');
  assert.ok(listed.stability > 0 && typeof listed.retrievability === 'number');
  const log = cards.list_review_log(token, 0);
  assert.ok(log.some(entry => entry.cardId === added.id && entry.rating === 'good'));
  assert.throws(() => cards.review_card(otherToken, added.id, { rating: 'good' }), err => err.status === 404);
});

test('cloze and image occlusion cards validate, persist and round-trip through Anki import/export', async () => {
  assert.throws(() => cards.add_card(token, { question: 'No cloze here', tag: 'Cloze', type: 'cloze' }), err => err.status === 400);
  const cloze = cards.add_card(token, { question: 'The capital of {{c1::France::country}} is Paris.', tag: 'Geography', type: 'cloze' });
  assert.equal(cloze.type, 'cloze');
  assert.equal(cloze.answer, 'France');
  const tiny = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const occlusion = cards.add_card(token, { question: 'Name the masked box', answer: 'Aorta', tag: 'Biology', type: 'occlusion', occlusion: { image: tiny, regions: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.2 }] } });
  assert.equal(occlusion.type, 'occlusion');
  assert.equal(occlusion.occlusion.regions.length, 1);
  assert.throws(() => cards.add_card(token, { answer: 'Bad', tag: 'Biology', type: 'occlusion', occlusion: { image: 'javascript:alert(1)', regions: [{ x: 0, y: 0, w: 0.2, h: 0.2 }] } }), err => err.status === 400);

  const ankiCards = cards.list_cards(token).map(card => ({ question: card.question, answer: card.answer, tag: card.tag, type: card.type }));
  const text = anki.export_anki_text(ankiCards, 'Study deck');
  const parsed = anki.parse_import_document(text, 'study.txt');
  assert.equal(parsed.cards.length, ankiCards.length);
  assert.ok(parsed.cards.some(card => card.type === 'cloze' && card.question.includes('{{c1::France')));
  const json = anki.parse_import_document(JSON.stringify(anki.export_json_deck(ankiCards, 'JSON deck')), 'deck.json');
  assert.equal(json.deckName, 'JSON deck');
  assert.equal(json.cards.length, ankiCards.length);
  const apkg = await anki.export_apkg(ankiCards, 'Packaged deck');
  assert.ok(apkg.length > 100);
  const imported = await anki.import_apkg(Buffer.from(apkg));
  assert.equal(imported.format, 'apkg');
  assert.equal(imported.cards.length, ankiCards.length);
  assert.ok(imported.cards.some(card => card.type === 'cloze'));
});

test('mastery intelligence estimates forgetting curves, readiness guardrails, weekly reports and local Feynman critique', async () => {
  const now = Date.now();
  const empty = mastery.build_intelligence_report({ events: [], cards: [], reviews: [], syllabus: [], now });
  assert.equal(empty.readiness.status, 'insufficient_evidence');
  assert.equal(empty.readiness.estimate, null);
  assert.equal(empty.readiness.interval, null);
  assert.equal(empty.dailySession.items.length, 0);

  for (let round = 0; round < 2; round++) await learning.record_event(token, { kind: 'quiz', topic: 'Thermodynamics', score: 2, total: 5, detail: 'Second law quiz' });
  await learning.record_event(token, { kind: 'quiz', topic: 'Kinematics', score: 5, total: 5 });
  await learning.record_event(token, { kind: 'focus', topic: 'Focus session', detail: '25 minute focus block' });
  const saved = learning.save_syllabus(token, { topics: [
    { topic: 'Thermodynamics', prerequisites: ['Kinematics'] },
    { topic: 'Electromagnetism', prerequisites: ['Calculus'] }
  ] });
  assert.equal(saved.syllabus.length, 2);
  const profile = learning.get_profile(token);
  const report = profile.intelligence;
  assert.ok(report.topics.some(topic => topic.topic === 'Thermodynamics' && topic.accuracy < 0.6));
  assert.ok(report.coverage.items.some(item => item.topic === 'Electromagnetism' && item.status === 'unassessed'));
  assert.ok(report.prerequisites.some(alert => alert.topic === 'Electromagnetism' && alert.prerequisite === 'Calculus' && alert.status === 'missing'));
  assert.ok(report.weeklyReport.totals.focusMinutes >= 25);
  assert.ok(report.learningPath.length > 0 && report.dailySession.items.length > 0);
  assert.equal(report.readiness.status, 'insufficient_evidence');

  const plenty = mastery.build_intelligence_report({
    events: [
      { kind: 'quiz', topic: 'Algebra', score: 17, total: 20, created: now - 2 * DAY },
      { kind: 'quiz', topic: 'Geometry', score: 19, total: 20, created: now - DAY },
      { kind: 'focus', topic: 'Focus session', detail: '30 minute focus block', created: now }
    ],
    cards: [1, 2, 3, 4].map(id => ({ id: `c${id}`, tag: 'Algebra', due: now + DAY, stability: 4, reps: 2, lapses: 0, last_rated: now - DAY, retrievability: 0.91 })),
    reviews: [{ cardId: 'c1', rating: 'good', reviewedAt: now - DAY, elapsedDays: 1, stability: 4, scheduledDays: 4, state: 'review', topic: 'Algebra' }],
    syllabus: [{ topic: 'Algebra', prerequisites: [] }, { topic: 'Geometry', prerequisites: [] }],
    now
  });
  assert.equal(plenty.readiness.status, 'estimated');
  assert.ok(plenty.readiness.estimate > 0.5 && plenty.readiness.estimate < 1);
  assert.ok(plenty.readiness.interval.low < plenty.readiness.estimate && plenty.readiness.interval.high > plenty.readiness.estimate);
  assert.ok(['low', 'moderate', 'high'].includes(plenty.readiness.confidence));
  assert.ok(plenty.retention[0].curve.length === 15 && plenty.retention[0].retention > 0);

  const verdict = await learning.teach_concept(token, { concept: 'Thermodynamics', explanation: 'Entropy always increases because heat flows from hot to cold. For example, ice melts in water.' }, { env: {} });
  assert.equal(verdict.critique.mode, 'local');
  assert.ok(verdict.critique.gaps.length + verdict.critique.misconceptions.length > 0);
  assert.ok(verdict.critique.score > 0 && verdict.critique.score <= 1);
  const deletes = learning.delete_syllabus(token, 'Electromagnetism');
  assert.equal(deletes.syllabus.length, 1);
});

test('smart planner budgets, timetable parsing, routines, revision sync and calendar export work per owner', () => {
  const now = new Date(2030, 0, 15, 9, 0, 0);
  const tasks = [
    { id: 'a', title: 'Physics lab', course: 'Physics', dueAt: new Date(2030, 0, 16, 18).toISOString(), estMins: 60, priority: 4, status: 'todo' },
    { id: 'b', title: 'Math set', course: 'Math', dueAt: new Date(2030, 0, 22, 18).toISOString(), estMins: 120, priority: 2, status: 'todo' },
    { id: 'c', title: 'Missed', course: 'History', dueAt: new Date(2030, 0, 15, 8).toISOString(), estMins: 30, priority: 3, status: 'todo', plan: { slots: [{ id: 's', taskId: 'c', start: new Date(2030, 0, 15, 7).toISOString(), end: new Date(2030, 0, 15, 7, 30).toISOString(), kind: 'focus' }], policy: { pomodoroMins: 25, breakMins: 5, maxDailyMins: 240 }, lastPlannedAt: new Date(2030, 0, 14).toISOString() } }
  ];
  const budgets = scheduler.allocate_subject_budgets(tasks, 90, now);
  assert.equal(budgets.totalMinutes, 90);
  assert.ok(budgets.subjects.some(item => item.subject === 'Physics' && item.allocatedMins > 0));
  assert.ok(budgets.subjects.reduce((sum, item) => sum + item.allocatedMins, 0) <= 90);

  const rescheduled = scheduler.reschedule_missed(tasks, { pomodoroMins: 25, breakMins: 5, maxDailyMins: 240 }, now);
  assert.ok(rescheduled.changes.some(change => change.taskId === 'c' && change.newSlots.length > 0));

  const csv = 'title,day,start,end,course\nPhysics class,Mon,09:00,10:30,Physics\nStudy block,Wed;Fri,18:00,19:00,\n';
  const parsedCsv = timetable.parse_timetable(csv, 'timetable.csv');
  assert.equal(parsedCsv.entries.length, 2);
  assert.deepEqual(parsedCsv.entries[0].daysOfWeek, [1]);
  assert.deepEqual(parsedCsv.entries[1].daysOfWeek, [3, 5]);
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0',
    'BEGIN:VEVENT', 'UID:1', 'DTSTART:20300107T090000', 'DTEND:20300107T100000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE', 'SUMMARY:Chemistry lecture', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:2', 'DTSTART:20300201T140000', 'DURATION:PT90M', 'SUMMARY:Mock exam', 'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');
  const parsedIcs = timetable.parse_timetable(ics, 'classes.ics');
  assert.equal(parsedIcs.entries.length, 2);
  assert.deepEqual(parsedIcs.entries[0].daysOfWeek, [1, 3]);
  assert.equal(parsedIcs.entries[1].date, '2030-02-01');
  assert.equal(parsedIcs.entries[1].durationMins, 90);

  const db = plannerIndex.planner_db();
  try {
    const syncToken = sessionStore().create();
    const owner = ownerKey(syncToken);
    const routine = smart.save_routine(db, owner, { title: 'Evening study', daysOfWeek: [1, 3, 5], startTime: '18:00', endTime: '19:00', kind: 'routine' });
    assert.ok(routine.id);
    const occurrences = timetable.routine_occurrence_slots(smart.list_routines(db, owner), now, 7);
    assert.ok(occurrences.length >= 1);
    const imported = smart.import_timetable(db, owner, { content: csv, filename: 'timetable.csv' });
    assert.equal(imported.imported, 2);
    const duplicateImport = smart.import_timetable(db, owner, { content: csv, filename: 'timetable.csv' });
    assert.equal(duplicateImport.imported, 0);
    assert.equal(duplicateImport.skipped, 2);

    cards.add_card(syncToken, { question: 'Entropy direction?', answer: 'Increases', tag: 'Thermodynamics' });
    cards.add_card(syncToken, { question: 'Entropy unit?', answer: 'J/K', tag: 'Thermodynamics' });
    cards.add_card(otherToken, { question: 'Other owner card', answer: 'Hidden', tag: 'Thermodynamics' });
    const synced = smart.sync_revisions(db, syncToken, owner, now);
    assert.equal(synced.dueCards, 2);
    assert.ok(synced.created >= 1 && synced.tasks.some(task => task.revisionSource === 'flashcards:thermodynamics'));
    assert.equal(smart.list_task_records(db, ownerKey(otherToken)).length, 0);
    const syncedAgain = smart.sync_revisions(db, syncToken, owner, now);
    assert.equal(syncedAgain.created, 0);
    assert.ok(synced.tasks.some(task => Array.isArray(task.steps) && task.plan));

    const overview = smart.smart_overview(db, owner, now);
    assert.ok(overview.routines.length >= 3);
    assert.ok(overview.heatmap.days.length === 84);
    assert.ok(overview.budgets.maxDailyMins >= 30);
    const exported = smart.planner_ics_export(db, owner, now);
    assert.match(exported, /BEGIN:VCALENDAR/);
    assert.match(exported, /RRULE:FREQ=WEEKLY/);
    assert.match(exported, /Review flashcards/);
    assert.equal(smart.list_routines(db, ownerKey(otherToken)).length, 0);
  } finally { db.close(); }
});

test('exam presets accept numerical groups with tolerance/unit and assertion groups', async () => {
  mkdirSync(join(dir, 'modules', 'local'), { recursive: true });
  const preset = {
    version: 1,
    id: 'mixed-types',
    title: 'Mixed local preset',
    category: 'Local',
    sections: [{
      id: 's1', title: 'Applied',
      groups: [
        { type: 'numerical', count: 2, prompt: 'Ask a calculation question.', tolerance: 0.01, unit: 'm/s' },
        { type: 'assertion', count: 1, prompt: 'Ask an assertion-reason question.' }
      ]
    }]
  };
  writeFileSync(join(dir, 'modules', 'local', 'mixed-types.json'), JSON.stringify(preset));
  const bad = { ...preset, id: 'bad-fields', sections: [{ id: 's', title: 'S', groups: [{ type: 'mcq', count: 1, prompt: 'Ask.', tolerance: 0.1 }] }] };
  writeFileSync(join(dir, 'modules', 'local', 'bad-fields.json'), JSON.stringify(bad));
  const catalog = await examPresets.load_exam_presets({ cwd: dir, env: {}, log: false });
  const entry = catalog.presets.find(item => examPresets.record_id(item.record) === 'mixed-types');
  assert.ok(entry);
  assert.equal(entry.record.kind, 'preset');
  const group = entry.record.spec.sections[0].groups[0];
  assert.equal(group.type, 'numerical');
  assert.equal(group.tolerance, 0.01);
  assert.equal(group.unit, 'm/s');
  assert.match(group.prompt, /tolerance/i);
  assert.equal(entry.record.spec.sections[0].groups[1].type, 'assertion');
  const summary = examPresets.public_summary(entry);
  assert.deepEqual(summary.sections[0].types, ['numerical', 'assertion']);
  assert.ok(catalog.diagnostics.some(item => item.relativePath.includes('bad-fields') && item.code === 'invalid_schema'));
});
