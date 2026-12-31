import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { open_db, owner_key } from '../db/sqlite.ts';
import { delete_artifact_by_payload, register_payload_adapter, remove_card_from_artifacts, save_artifact_in_tx, type ArtifactScopeInput } from '../workspace/artifacts.ts';
import { with_workspace_attached_tx, with_workspace_db } from '../workspace/db.ts';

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

export const init_flashcard_schema = (store: DatabaseSync) => {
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
};
register_payload_adapter('flashcards', {
  payloadDb: 'flashcards',
  verifyPayload: false,
  initialize: init_flashcard_schema,
  exists: (tx, schema, owner, id) => !!tx.prepare(`select 1 from ${schema}.flashcards where owner = ? and id = ?`).get(owner, id),
  remove: (tx, schema, owner, id) => {
    const members = (tx.prepare(`SELECT ac.card_id AS card_id FROM main.artifact_cards ac JOIN main.artifacts a ON a.owner = ac.owner AND a.id = ac.artifact_id
      WHERE ac.owner = ? AND a.owner = ? AND a.kind = 'flashcards' AND a.payload_id = ?`).all(owner, owner, id) as { card_id: string }[]).map(row => row.card_id);
    const targets = members.length ? members : [id];
    let removed = false;
    for (const cardId of targets) {
      tx.prepare(`delete from ${schema}.flashcard_reviews where owner = ? and card_id = ?`).run(owner, cardId);
      removed = Number(tx.prepare(`delete from ${schema}.flashcards where owner = ? and id = ?`).run(owner, cardId).changes) > 0 || removed;
    }
    return removed;
  },
  readContent: (_db, _schema, record) => {
    const store = db();
    try {
      const members = with_workspace_db(catalog => (catalog.prepare('SELECT card_id FROM artifact_cards WHERE owner = ? AND artifact_id = ?').all(record.owner, record.id) as { card_id: string }[]).map(row => row.card_id));
      if (!members.length) return null;
      const placeholders = members.map(() => '?').join(', ');
      return {
        cards: (store.prepare(`select id, question, answer, tag, created from flashcards where owner = ? and id in (${placeholders}) order by created, id`).all(record.owner, ...members) as { id: string; question: string; answer: string; tag: string; created: number }[])
          .map(row => ({ id: String(row.id), question: String(row.question), answer: String(row.answer), tag: String(row.tag), created: Number(row.created) }))
      };
    } finally { store.close(); }
  },
});
const db = () => {
  const store = open_db('flashcards.sqlite');
  init_flashcard_schema(store);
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

export type deck_meta = { title?: string; description?: string; topic?: string; scope?: ArtifactScopeInput; settings?: Record<string, unknown> };

const insert_cards_in_tx = (tx: DatabaseSync, schema: string, owner: string, cards: z.infer<typeof card_input>[]): stored_card[] => {
  if (!tx.isTransaction) throw new Error('insert_cards_in_tx requires an active transaction');
  const count = tx.prepare(`select count(*) as n from ${schema}.flashcards where owner = ?`).get(owner);
  if (Number(count?.n) + cards.length > 1000) throw new FlashcardError('flashcard limit reached', 429);
  const insert = tx.prepare(`insert into ${schema}.flashcards (owner, id, question, answer, tag, created) values (?, ?, ?, ?, ?, ?)`);
  const now = Date.now();
  return cards.map((card, index) => {
    const stored = { id: randomUUID(), ...card, created: now + index };
    insert.run(owner, stored.id, stored.question, stored.answer, stored.tag, stored.created);
    return stored;
  });
};

// Deck imports keep every card and the artifact row in one attached transaction so a quota or
// catalog failure never leaves half a deck behind. Chat auto-import and generation use this hook.
export const import_cards = (token: string, raw: unknown, deck?: deck_meta): { imported: number; flashcards: stored_card[]; artifactId?: string; notebookId?: string } => {
  const parsed = import_input.safeParse(raw);
  if (!parsed.success) throw new FlashcardError('invalid flashcards', 400);
  const owner = owner_key(token);
  if (!deck) {
    const store = db();
    try {
      store.exec('begin immediate');
      try {
        const flashcards = insert_cards_in_tx(store, 'main', owner, parsed.data.cards);
        store.exec('commit');
        return { imported: flashcards.length, flashcards };
      } catch (err) { if (store.isTransaction) store.exec('rollback'); throw err; }
    } finally { store.close(); }
  }
  const title = (deck.title || deck.topic || '').trim().slice(0, 120) || 'Flashcard deck';
  return with_workspace_attached_tx({ payload: { key: 'flashcards', initialize: init_flashcard_schema } }, (tx, schemas) => {
    const schema = schemas.payload;
    if (!schema) throw new Error('payload schema is required');
    const flashcards = insert_cards_in_tx(tx, schema, owner, parsed.data.cards);
    const artifact = save_artifact_in_tx(tx, owner, {
      kind: 'flashcards', payloadId: randomUUID(), title, description: deck.description, topic: deck.topic,
      settings: { ...deck.settings, count: flashcards.length, tag: parsed.data.cards[0]?.tag }, scope: deck.scope, cardIds: flashcards.map(card => card.id)
    }, { schema });
    return { imported: flashcards.length, flashcards, artifactId: artifact.id, notebookId: artifact.notebookId };
  });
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
  const owner = owner_key(token);
  remove_card_from_artifacts(owner, id);
  delete_artifact_by_payload(owner, 'flashcards', id);
};
