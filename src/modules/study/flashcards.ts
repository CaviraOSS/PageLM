import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { open_db, owner_key } from '../db/sqlite.ts';

const DAY = 86400000;
const AGAIN_DELAY = 10 * 60000;

export const card_input = z.object({
  question: z.string().trim().min(1).max(10000),
  answer: z.string().trim().min(1).max(10000),
  tag: z.string().trim().min(1).max(200)
}).strict();
export const review_input = z.object({
  rating: z.preprocess(value => typeof value === 'string' ? value.toLowerCase() : value, z.enum(['again', 'hard', 'good', 'easy']))
}).strict();
export const import_input = z.object({ cards: z.array(card_input).min(1).max(500) }).strict();

export type review_rating = 'again' | 'hard' | 'good' | 'easy';
export type card_schedule = { reps: number; ease: number; interval_days: number; due: number; last_rated: number; last_rating: review_rating };
export type stored_card = { id: string; question: string; answer: string; tag: string; created: number };
export type scheduled_card = stored_card & { reps: number; ease: number; interval_days: number; due: number | null; last_rated: number | null; last_rating: review_rating | null };

export class FlashcardError extends Error {
  constructor(readonly code: string, readonly status: number) { super(code); }
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export const review_schedule = (
  previous: { reps: number; ease: number; interval_days: number } | null,
  raw_rating: unknown,
  now = Date.now()
): card_schedule => {
  const rating = review_input.parse({ rating: raw_rating }).rating;
  const reps = Math.max(0, Number(previous?.reps) || 0);
  const ease = Math.max(1.3, Number(previous?.ease) || 2.5);
  const interval = Math.max(0, Number(previous?.interval_days) || 0);
  let next_reps = reps;
  let next_ease = ease;
  let next_interval = interval;
  if (rating === 'again') {
    next_reps = 0;
    next_ease = Math.max(1.3, ease - 0.2);
    next_interval = 0;
  } else if (rating === 'hard') {
    next_reps = reps + 1;
    next_ease = Math.max(1.3, ease - 0.15);
    next_interval = interval > 0 ? Math.max(1, Math.round(interval * 1.2)) : 1;
  } else if (rating === 'good') {
    next_reps = reps + 1;
    next_interval = interval <= 0 ? 1 : reps === 1 ? 6 : Math.max(1, Math.round(interval * ease));
  } else {
    next_reps = reps + 1;
    next_ease = Math.min(3.5, ease + 0.15);
    next_interval = interval <= 0 ? 2 : Math.max(1, Math.round(interval * ease * 1.3));
  }
  return {
    reps: next_reps,
    ease: round2(next_ease),
    interval_days: next_interval,
    due: now + (rating === 'again' ? AGAIN_DELAY : next_interval * DAY),
    last_rated: now,
    last_rating: rating
  };
};

export const due_count = (cards: { due: number | null }[], now = Date.now()) =>
  cards.filter(card => card.due === null || card.due === undefined || Number(card.due) <= now).length;

const db = () => {
  const store = open_db('flashcards.sqlite');
  store.exec(`
    create table if not exists flashcards (owner text not null, id text primary key, question text not null, answer text not null, tag text not null, created integer not null);
    create index if not exists flashcards_owner on flashcards(owner, created);
    create table if not exists flashcard_reviews (
      owner text not null, card_id text not null, reps integer not null default 0, ease real not null default 2.5,
      interval_days integer not null default 0, due integer not null, last_rated integer not null, last_rating text not null,
      primary key (owner, card_id)
    );
    create index if not exists flashcard_reviews_owner_due on flashcard_reviews(owner, due);
  `);
  return store;
};

export const list_cards = (token: string): scheduled_card[] => {
  const store = db();
  try {
    const owner = owner_key(token);
    const rows = store.prepare(`
      select f.id, f.question, f.answer, f.tag, f.created,
        r.reps as review_reps, r.ease as review_ease, r.interval_days as review_interval,
        r.due as review_due, r.last_rated as review_last_rated, r.last_rating as review_last_rating
      from flashcards f
      left join flashcard_reviews r on r.owner = f.owner and r.card_id = f.id
      where f.owner = ?
      order by f.created desc, f.id
    `).all(owner);
    return rows.map(row => ({
      id: String(row.id),
      question: String(row.question),
      answer: String(row.answer),
      tag: String(row.tag),
      created: Number(row.created),
      reps: Number(row.review_reps ?? 0),
      ease: Number(row.review_ease ?? 2.5),
      interval_days: Number(row.review_interval ?? 0),
      due: row.review_due === null || row.review_due === undefined ? null : Number(row.review_due),
      last_rated: row.review_last_rated === null || row.review_last_rated === undefined ? null : Number(row.review_last_rated),
      last_rating: row.review_last_rating ? String(row.review_last_rating) as review_rating : null
    }));
  } finally { store.close(); }
};

export const add_card = (token: string, raw: unknown): stored_card => {
  const parsed = card_input.safeParse(raw);
  if (!parsed.success) throw new FlashcardError('invalid flashcard', 400);
  const store = db();
  const owner = owner_key(token);
  store.exec('begin immediate');
  try {
    const count = store.prepare('select count(*) as n from flashcards where owner = ?').get(owner);
    if (Number(count?.n) >= 1000) { store.exec('rollback'); throw new FlashcardError('flashcard limit reached', 429); }
    const card = { id: randomUUID(), ...parsed.data, created: Date.now() };
    store.prepare('insert into flashcards (owner, id, question, answer, tag, created) values (?, ?, ?, ?, ?, ?)').run(owner, card.id, card.question, card.answer, card.tag, card.created);
    store.exec('commit');
    return card;
  } catch (err) {
    if (store.isTransaction) store.exec('rollback');
    throw err;
  } finally { store.close(); }
};

export const import_cards = (token: string, raw: unknown): { imported: number; flashcards: stored_card[] } => {
  const parsed = import_input.safeParse(raw);
  if (!parsed.success) throw new FlashcardError('invalid flashcards', 400);
  const store = db();
  const owner = owner_key(token);
  store.exec('begin immediate');
  try {
    const count = store.prepare('select count(*) as n from flashcards where owner = ?').get(owner);
    if (Number(count?.n) + parsed.data.cards.length > 1000) { store.exec('rollback'); throw new FlashcardError('flashcard limit reached', 429); }
    const insert = store.prepare('insert into flashcards (owner, id, question, answer, tag, created) values (?, ?, ?, ?, ?, ?)');
    const now = Date.now();
    const flashcards = parsed.data.cards.map((card, index) => {
      const stored = { id: randomUUID(), ...card, created: now + index };
      insert.run(owner, stored.id, stored.question, stored.answer, stored.tag, stored.created);
      return stored;
    });
    store.exec('commit');
    return { imported: flashcards.length, flashcards };
  } catch (err) {
    if (store.isTransaction) store.exec('rollback');
    throw err;
  } finally { store.close(); }
};

export const review_card = (token: string, card_id: string, raw: unknown) => {
  if (!z.uuid().safeParse(card_id).success) throw new FlashcardError('invalid id', 400);
  const parsed = review_input.safeParse(raw);
  if (!parsed.success) throw new FlashcardError('invalid rating', 400);
  const parsed_card = card_id;
  const store = db();
  const owner = owner_key(token);
  try {
    const card = store.prepare('select id from flashcards where owner = ? and id = ?').get(owner, parsed_card);
    if (!card) throw new FlashcardError('not found', 404);
    const previous = store.prepare('select reps, ease, interval_days from flashcard_reviews where owner = ? and card_id = ?').get(owner, parsed_card);
    const next = review_schedule(previous ? {
      reps: Number(previous.reps), ease: Number(previous.ease), interval_days: Number(previous.interval_days)
    } : null, parsed.data.rating);
    store.prepare(`insert into flashcard_reviews (owner, card_id, reps, ease, interval_days, due, last_rated, last_rating)
      values (?, ?, ?, ?, ?, ?, ?, ?)
      on conflict(owner, card_id) do update set reps = excluded.reps, ease = excluded.ease, interval_days = excluded.interval_days,
        due = excluded.due, last_rated = excluded.last_rated, last_rating = excluded.last_rating`)
      .run(owner, parsed_card, next.reps, next.ease, next.interval_days, next.due, next.last_rated, next.last_rating);
    return { card_id: parsed_card, rating: next.last_rating, reps: next.reps, ease: next.ease, interval_days: next.interval_days, due: next.due, last_rated: next.last_rated };
  } finally { store.close(); }
};

export const delete_card = (token: string, id: string) => {
  const store = db();
  const owner = owner_key(token);
  try {
    store.prepare('delete from flashcard_reviews where owner = ? and card_id = ?').run(owner, id);
    store.prepare('delete from flashcards where owner = ? and id = ?').run(owner, id);
  } finally { store.close(); }
};
