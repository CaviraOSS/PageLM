import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-tools-'));
let learning, cards, session_store, token;

before(async () => {
  process.chdir(dir);
  learning = await import('../dist/modules/ai/learning.js');
  cards = await import('../dist/modules/study/flashcards.js');
  ({ session_store } = await import('../dist/modules/auth/sessions.js'));
  token = session_store().create();
  assert.ok(token);
});

after(() => {
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

test('flashcard reviews follow a spaced repetition schedule', () => {
  const day = 86400000;
  const t = Date.UTC(2026, 0, 10, 12);
  const first = cards.review_schedule(null, 'good', t);
  assert.equal(first.reps, 1);
  assert.equal(first.interval_days, 1);
  assert.equal(first.due, t + day);
  assert.equal(first.ease, 2.5);
  assert.equal(first.last_rating, 'good');

  const second = cards.review_schedule(first, 'good', t + day);
  assert.equal(second.reps, 2);
  assert.ok(second.interval_days >= 6);
  assert.equal(second.due, t + day + second.interval_days * day);

  const third = cards.review_schedule(second, 'easy', t + 7 * day);
  assert.ok(third.interval_days > second.interval_days);
  assert.ok(third.ease > second.ease);

  const again = cards.review_schedule(third, 'again', t + 20 * day);
  assert.equal(again.reps, 0);
  assert.equal(again.interval_days, 0);
  assert.ok(again.due > t + 20 * day);
  assert.ok(again.due <= t + 20 * day + 15 * 60000);
  assert.ok(again.ease < third.ease);

  const hard = cards.review_schedule(second, 'hard', t + 8 * day);
  assert.ok(hard.interval_days >= 1);
  assert.ok(hard.ease < second.ease);

  assert.throws(() => cards.review_schedule(null, 'terrible', t));
});

test('flashcards persist review schedules, due counts and bulk import per owner', () => {
  const other = session_store().create();
  const added = cards.add_card(token, { question: 'Q1', answer: 'A1', tag: 'Bio' });
  const imported = cards.import_cards(token, { cards: [
    { question: 'Q2', answer: 'A2', tag: 'Bio' },
    { question: 'Q3', answer: 'A3', tag: 'Chem' }
  ] });
  assert.equal(imported.imported, 2);
  assert.equal(cards.list_cards(token).length, 3);
  assert.equal(cards.list_cards(other).length, 0);

  const fresh = cards.list_cards(token).find(card => card.id === added.id);
  assert.equal(fresh.reps, 0);
  assert.equal(fresh.due, null);
  assert.equal(cards.due_count(cards.list_cards(token), Date.now()), 3);

  const reviewed = cards.review_card(token, added.id, { rating: 'Good' });
  assert.equal(reviewed.rating, 'good');
  assert.equal(reviewed.reps, 1);
  assert.equal(reviewed.interval_days, 1);
  assert.ok(reviewed.due > Date.now());
  const scheduled = cards.list_cards(token).find(card => card.id === added.id);
  assert.equal(scheduled.reps, 1);
  assert.equal(scheduled.last_rating, 'good');
  assert.ok(scheduled.due > Date.now());
  assert.equal(cards.due_count(cards.list_cards(token), Date.now()), 2);

  assert.throws(() => cards.review_card(other, added.id, { rating: 'good' }), err => err.status === 404);
  assert.throws(() => cards.review_card(token, added.id, { rating: 'terrible' }));
  assert.throws(() => cards.review_card(token, '00000000-0000-4000-8000-000000000000', { rating: 'good' }), err => err.status === 404);
  assert.throws(() => cards.import_cards(token, { cards: [] }));
  assert.throws(() => cards.import_cards(token, { cards: [{ question: '', answer: 'a', tag: 't' }] }));

  cards.delete_card(token, added.id);
  assert.equal(cards.list_cards(token).length, 2);
  assert.equal(cards.review_card(token, cards.list_cards(token)[0].id, { rating: 'hard' }).interval_days, 1);
});

test('learning profile reports daily goal, focus events and activity streaks', async () => {
  await learning.record_event(token, { kind: 'quiz', topic: 'Algebra', score: 3, total: 5 });
  await learning.record_event(token, { kind: 'focus', topic: 'Focus session', detail: '25 minute focus block' });
  const prefs = learning.save_preferences(token, { daily_goal: 12 });
  assert.equal(prefs.daily_goal, 12);
  assert.throws(() => learning.save_preferences(token, { daily_goal: 0 }));
  assert.throws(() => learning.save_preferences(token, { daily_goal: 501 }));

  const profile = learning.get_profile(token);
  assert.equal(profile.preferences.daily_goal, 12);
  assert.ok(profile.events.some(event => event.kind === 'focus'));
  assert.equal(profile.activity.goal, 12);
  assert.ok(profile.activity.today >= 6);
  assert.ok(profile.activity.streak >= 1);
  assert.ok(profile.activity.best_streak >= 1);
  assert.equal(profile.activity.days.length, 14);
  assert.equal(profile.activity.days.at(-1).count, profile.activity.today);

  const day = 86400000;
  const base = Date.UTC(2026, 0, 10, 12);
  const summary = learning.activity_summary([
    { created: base, total: 30 },
    { created: base - day, total: 10 },
    { created: base - day * 2, total: 5 },
    { created: base - day * 4, total: 2 }
  ], 20, base);
  assert.equal(summary.today, 30);
  assert.equal(summary.goal, 20);
  assert.equal(summary.streak, 3);
  assert.equal(summary.best_streak, 3);
  assert.equal(summary.days.length, 14);
  assert.equal(summary.days.at(-1).date, '2026-01-10');

  const yesterday_only = learning.activity_summary([{ created: base - day, total: 4 }], 10, base);
  assert.equal(yesterday_only.today, 0);
  assert.equal(yesterday_only.streak, 1);
  assert.equal(learning.activity_summary([], 10, base).streak, 0);
});

test('workspace UI exposes spaced repetition and learning activity controls', () => {
  const view = name => readFileSync(join(root, 'src', 'app', '(workspace)', 'workspace', name), 'utf8');
  const cards = view('flashcards/FlashcardsPage.tsx');
  const learning = view('learning-profile/LearningProfilePage.tsx');
  const timer = view('learning-profile/FocusTimer.tsx');
  const css = readFileSync(join(root, 'public', 'assets', 'workspace', 'style.css'), 'utf8');
  for (const needle of ['/flashcards/import', '/review', 'cardsCsv', 'onSubmit']) assert.ok(cards.includes(needle), needle);
  for (const needle of ['daily_goal', 'activity-days', 'learning-activity']) assert.ok(learning.includes(needle), needle);
  assert.match(timer, /learning-focus/);
  assert.match(css, /^\/\*! tailwindcss v4/);
});
