import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { open_db, owner_key } from '../db/sqlite.ts';
import { delete_artifact_by_payload, register_payload_adapter, remove_card_from_artifacts, save_artifact_in_tx, type ArtifactScopeInput } from '../workspace/artifacts.ts';
import { with_workspace_attached_tx, with_workspace_db } from '../workspace/db.ts';
import { cloze_answer, is_cloze_template, validate_occlusion, type card_type, type occlusion_data } from './flashcards-cloze.ts';
import { card_retrievability, fsrs_schedule, migrate_legacy_state, type fsrs_state } from './fsrs.ts';

const DAY = 86400000;

const base_card_input = z.object({
  question: z.string().trim().max(10000).optional(),
  answer: z.string().trim().max(10000).optional(),
  tag: z.string().trim().min(1).max(200),
  type: z.enum(['basic', 'cloze', 'occlusion']).optional(),
  occlusion: z.unknown().optional()
}).strict();

type normalized_card_input = {
  question: string;
  answer: string;
  tag: string;
  type: card_type;
  occlusion: occlusion_data | null;
};

export const card_input = base_card_input.superRefine((value, context) => {
  const type = value.type ?? 'basic';
  if (type === 'basic') {
    if (!value.question || !value.answer) {
      context.addIssue({ code: 'custom', message: 'question and answer are required' });
    }
    return;
  }
  if (type === 'cloze') {
    if (!value.question || !is_cloze_template(value.question)) {
      context.addIssue({ code: 'custom', message: 'cloze cards need {{c1::answer::hint}} markup in the question' });
    }
    return;
  }
  if (!value.answer) context.addIssue({ code: 'custom', message: 'occlusion cards need an answer label' });
  const checked = validate_occlusion(value.occlusion);
  if (!checked.ok) context.addIssue({ code: 'custom', message: checked.reason, path: ['occlusion'] });
}).transform((value): normalized_card_input => {
  const type = value.type ?? 'basic';
  const occlusion = type === 'occlusion' ? (validate_occlusion(value.occlusion) as { ok: true; data: occlusion_data }).data : null;
  const question = (value.question || (type === 'occlusion' ? 'Identify the masked region' : '')).trim();
  const answer = type === 'cloze'
    ? (value.answer?.trim() || cloze_answer(question))
    : (value.answer || '').trim();
  return { question, answer, tag: value.tag, type, occlusion };
});

export const review_input = z.object({
  rating: z.preprocess(value => typeof value === 'string' ? value.toLowerCase() : value, z.enum(['again', 'hard', 'good', 'easy']))
}).strict();
export const import_input = z.object({ cards: z.array(card_input).min(1).max(1000) }).strict();

export type review_rating = 'again' | 'hard' | 'good' | 'easy';
export type card_schedule = { reps: number; ease: number; interval_days: number; due: number; last_rated: number; last_rating: review_rating };
export type stored_card = { id: string; question: string; answer: string; tag: string; created: number; type: card_type; occlusion?: occlusion_data };
export type scheduled_card = stored_card & {
  reps: number; ease: number; interval_days: number; due: number | null; last_rated: number | null; last_rating: review_rating | null;
  stability: number; difficulty: number; state: string; lapses: number; reps_total: number; scheduled_days: number; retrievability: number | null;
};
export type review_log_entry = { id: number; cardId: string; rating: review_rating; reviewedAt: number; elapsedDays: number; stability: number; difficulty: number; scheduledDays: number; state: string };

export class FlashcardError extends Error {
  constructor(readonly code: string, readonly status: number) { super(code); }
}

const round2 = (value: number) => Math.round(value * 100) / 100;

// Legacy SM-2 style scheduler retained for API compatibility and direct callers.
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
    due: now + (rating === 'again' ? 10 * 60000 : next_interval * DAY),
    last_rated: now,
    last_rating: rating
  };
};

export const due_count = (cards: { due: number | null }[], now = Date.now()) =>
  cards.filter(card => card.due === null || card.due === undefined || Number(card.due) <= now).length;

const ensure_columns = (store: DatabaseSync, table: string, columns: [string, string][]) => {
  const existing = new Set(store.prepare(`pragma table_info(${table})`).all().map(row => String(row.name)));
  for (const [name, definition] of columns) {
    if (!existing.has(name)) store.exec(`alter table ${table} add column ${name} ${definition}`);
  }
};

export const init_flashcard_schema = (store: DatabaseSync) => {
  store.exec(`
    create table if not exists flashcards (owner text not null, id text primary key, question text not null, answer text not null, tag text not null, created integer not null, type text not null default 'basic', occlusion text);
    create index if not exists flashcards_owner on flashcards(owner, created);
    create table if not exists flashcard_reviews (
      owner text not null, card_id text not null, reps integer not null default 0, ease real not null default 2.5,
      interval_days integer not null default 0, due integer not null, last_rated integer not null, last_rating text not null,
      primary key (owner, card_id)
    );
    create index if not exists flashcard_reviews_owner_due on flashcard_reviews(owner, due);
    create table if not exists flashcard_review_log (
      id integer primary key autoincrement, owner text not null, card_id text not null, rating text not null, reviewed_at integer not null,
      elapsed_days real not null default 0, stability real not null default 0, difficulty real not null default 5,
      scheduled_days real not null default 0, state text not null default 'review'
    );
    create index if not exists flashcard_review_log_owner on flashcard_review_log(owner, reviewed_at);
    create index if not exists flashcard_review_log_card on flashcard_review_log(owner, card_id);
  `);
  ensure_columns(store, 'flashcards', [['type', "text not null default 'basic'"], ['occlusion', 'text']]);
  ensure_columns(store, 'flashcard_reviews', [
    ['stability', 'real not null default 0'], ['difficulty', 'real not null default 5'], ['state', "text not null default 'new'"],
    ['step', 'integer not null default 0'], ['lapses', 'integer not null default 0'], ['reps_total', 'integer not null default 0'],
    ['elapsed_days', 'real not null default 0'], ['scheduled_days', 'real not null default 0'], ['fsrs', 'integer not null default 0']
  ]);
  // Non-destructive FSRS migration: existing review rows keep their legacy columns and are converted once.
  const legacy = store.prepare('select owner, card_id, reps, ease, interval_days, due, last_rated, last_rating from flashcard_reviews where fsrs = 0').all();
  if (legacy.length) {
    const update = store.prepare(`update flashcard_reviews set stability = ?, difficulty = ?, state = ?, step = ?, lapses = ?, reps_total = ?,
      elapsed_days = ?, scheduled_days = ?, fsrs = 1 where owner = ? and card_id = ?`);
    for (const row of legacy) {
      const state = migrate_legacy_state({
        reps: Number(row.reps), ease: Number(row.ease), interval_days: Number(row.interval_days),
        last_rated: Number(row.last_rated), last_rating: String(row.last_rating), fsrs: 0
      });
      const elapsed = state.last_review ? Math.max(0, (Date.now() - state.last_review) / DAY) : 0;
      update.run(state.stability, state.difficulty, state.state === 'new' ? 'review' : state.state, state.step, state.lapses, Math.max(state.reps, Number(row.reps) || 0),
        round2(elapsed), state.scheduled_days, row.owner, row.card_id);
    }
  }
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
      try { tx.prepare(`delete from ${schema}.flashcard_review_log where owner = ? and card_id = ?`).run(owner, cardId); } catch { /* log table may be absent on old schema */ }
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
        cards: (store.prepare(`select id, question, answer, tag, created, type, occlusion from flashcards where owner = ? and id in (${placeholders}) order by created, id`).all(record.owner, ...members) as card_row[])
          .map(row => map_stored_card(row))
      };
    } finally { store.close(); }
  },
});
const db = () => {
  const store = open_db('flashcards.sqlite');
  init_flashcard_schema(store);
  return store;
};

type card_row = { id: string; question: string; answer: string; tag: string; created: number; type?: string | null; occlusion?: string | null };
const parse_occlusion = (raw: unknown): occlusion_data | undefined => {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    const checked = validate_occlusion(JSON.parse(raw));
    return checked.ok ? checked.data : undefined;
  } catch { return undefined; }
};
const map_stored_card = (row: card_row): stored_card => {
  const type: card_type = row.type === 'cloze' || row.type === 'occlusion' ? row.type : 'basic';
  const occlusion = type === 'occlusion' ? parse_occlusion(row.occlusion) : undefined;
  return {
    id: String(row.id), question: String(row.question), answer: String(row.answer), tag: String(row.tag), created: Number(row.created),
    type, ...(occlusion ? { occlusion } : {})
  };
};

export const list_cards = (token: string, now = Date.now()): scheduled_card[] => {
  const store = db();
  try {
    const owner = owner_key(token);
    const rows = store.prepare(`
      select f.id, f.question, f.answer, f.tag, f.created, f.type, f.occlusion,
        r.reps as review_reps, r.ease as review_ease, r.interval_days as review_interval,
        r.due as review_due, r.last_rated as review_last_rated, r.last_rating as review_last_rating,
        r.stability, r.difficulty, r.state, r.lapses, r.reps_total, r.scheduled_days
      from flashcards f
      left join flashcard_reviews r on r.owner = f.owner and r.card_id = f.id
      where f.owner = ?
      order by f.created desc, f.id
    `).all(owner);
    return rows.map(row => {
      const card = map_stored_card(row as card_row);
      const stability = Number(row.stability ?? 0);
      const due = row.review_due === null || row.review_due === undefined ? null : Number(row.review_due);
      const last_rated = row.review_last_rated === null || row.review_last_rated === undefined ? null : Number(row.review_last_rated);
      return {
        ...card,
        reps: Number(row.review_reps ?? 0),
        ease: Number(row.review_ease ?? 2.5),
        interval_days: Number(row.review_interval ?? 0),
        due,
        last_rated,
        last_rating: row.review_last_rating ? String(row.review_last_rating) as review_rating : null,
        stability,
        difficulty: Number(row.difficulty ?? 5),
        state: String(row.state ?? (due === null ? 'new' : 'review')),
        lapses: Number(row.lapses ?? 0),
        reps_total: Number(row.reps_total ?? row.review_reps ?? 0),
        scheduled_days: Number(row.scheduled_days ?? row.review_interval ?? 0),
        retrievability: stability > 0 && last_rated ? card_retrievability({ stability, last_rated }, now) : null
      };
    });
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
    const card = { id: randomUUID(), created: Date.now(), ...parsed.data };
    store.prepare('insert into flashcards (owner, id, question, answer, tag, created, type, occlusion) values (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(owner, card.id, card.question, card.answer, card.tag, card.created, card.type, card.occlusion ? JSON.stringify(card.occlusion) : null);
    store.exec('commit');
    return {
      id: card.id, question: card.question, answer: card.answer, tag: card.tag, created: card.created,
      type: card.type, ...(card.occlusion ? { occlusion: card.occlusion } : {})
    };
  } catch (err) {
    if (store.isTransaction) store.exec('rollback');
    throw err;
  } finally { store.close(); }
};

export type deck_meta = { title?: string; description?: string; topic?: string; scope?: ArtifactScopeInput; settings?: Record<string, unknown> };

const insert_cards_in_tx = (tx: DatabaseSync, schema: string, owner: string, cards: normalized_card_input[]): stored_card[] => {
  if (!tx.isTransaction) throw new Error('insert_cards_in_tx requires an active transaction');
  const count = tx.prepare(`select count(*) as n from ${schema}.flashcards where owner = ?`).get(owner);
  if (Number(count?.n) + cards.length > 1000) throw new FlashcardError('flashcard limit reached', 429);
  const insert = tx.prepare(`insert into ${schema}.flashcards (owner, id, question, answer, tag, created, type, occlusion) values (?, ?, ?, ?, ?, ?, ?, ?)`);
  const now = Date.now();
  return cards.map((card, index) => {
    const stored = { id: randomUUID(), ...card, created: now + index };
    insert.run(owner, stored.id, stored.question, stored.answer, stored.tag, stored.created, stored.type, stored.occlusion ? JSON.stringify(stored.occlusion) : null);
    return {
      id: stored.id, question: stored.question, answer: stored.answer, tag: stored.tag, created: stored.created,
      type: stored.type, ...(stored.occlusion ? { occlusion: stored.occlusion } : {})
    };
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

const review_row_to_previous = (row: Record<string, unknown> | undefined) => row ? {
  reps: Number(row.reps), ease: Number(row.ease), interval_days: Number(row.interval_days),
  stability: Number(row.stability), difficulty: Number(row.difficulty), state: row.state === null || row.state === undefined ? null : String(row.state),
  step: Number(row.step), lapses: Number(row.lapses), reps_total: Number(row.reps_total),
  last_rated: row.last_rated === null || row.last_rated === undefined ? null : Number(row.last_rated),
  last_rating: row.last_rating === null || row.last_rating === undefined ? null : String(row.last_rating),
  scheduled_days: Number(row.scheduled_days), fsrs: Number(row.fsrs ?? 1)
} : null;

export const review_card = (token: string, card_id: string, raw: unknown, now = Date.now()) => {
  if (!z.uuid().safeParse(card_id).success) throw new FlashcardError('invalid id', 400);
  const parsed = review_input.safeParse(raw);
  if (!parsed.success) throw new FlashcardError('invalid rating', 400);
  const store = db();
  const owner = owner_key(token);
  try {
    const card = store.prepare('select id from flashcards where owner = ? and id = ?').get(owner, card_id);
    if (!card) throw new FlashcardError('not found', 404);
    const previous = store.prepare(`select reps, ease, interval_days, stability, difficulty, state, step, lapses, reps_total, last_rated, last_rating, scheduled_days, fsrs
      from flashcard_reviews where owner = ? and card_id = ?`).get(owner, card_id);
    const next: fsrs_state = fsrs_schedule(review_row_to_previous(previous), parsed.data.rating, now);
    store.exec('begin immediate');
    try {
      store.prepare(`insert into flashcard_reviews (owner, card_id, reps, ease, interval_days, due, last_rated, last_rating,
          stability, difficulty, state, step, lapses, reps_total, elapsed_days, scheduled_days, fsrs)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        on conflict(owner, card_id) do update set reps = excluded.reps, ease = excluded.ease, interval_days = excluded.interval_days,
          due = excluded.due, last_rated = excluded.last_rated, last_rating = excluded.last_rating,
          stability = excluded.stability, difficulty = excluded.difficulty, state = excluded.state, step = excluded.step,
          lapses = excluded.lapses, reps_total = excluded.reps_total, elapsed_days = excluded.elapsed_days,
          scheduled_days = excluded.scheduled_days, fsrs = 1`)
        .run(owner, card_id, next.reps, next.ease, next.interval_days, next.due, now, parsed.data.rating,
          next.stability, next.difficulty, next.state, next.step, next.lapses, next.reps_total, next.elapsed_days, next.scheduled_days);
      store.prepare(`insert into flashcard_review_log (owner, card_id, rating, reviewed_at, elapsed_days, stability, difficulty, scheduled_days, state)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(owner, card_id, parsed.data.rating, now, next.elapsed_days, next.stability, next.difficulty, next.scheduled_days, next.state);
      store.exec('commit');
    } catch (err) { if (store.isTransaction) store.exec('rollback'); throw err; }
    return {
      card_id, rating: parsed.data.rating, reps: next.reps, ease: next.ease, interval_days: next.interval_days,
      due: next.due, last_rated: now, stability: next.stability, difficulty: next.difficulty, state: next.state,
      lapses: next.lapses, scheduled_days: next.scheduled_days, retrievability: card_retrievability({ stability: next.stability, last_rated: now }, now)
    };
  } finally { store.close(); }
};

export const list_review_log = (token: string, since = 0): review_log_entry[] => {
  const store = db();
  try {
    const rows = store.prepare(`select id, card_id, rating, reviewed_at, elapsed_days, stability, difficulty, scheduled_days, state
      from flashcard_review_log where owner = ? and reviewed_at >= ? order by reviewed_at desc, id desc limit 5000`).all(owner_key(token), since);
    return rows.map(row => ({
      id: Number(row.id), cardId: String(row.card_id), rating: String(row.rating) as review_rating,
      reviewedAt: Number(row.reviewed_at), elapsedDays: Number(row.elapsed_days), stability: Number(row.stability),
      difficulty: Number(row.difficulty), scheduledDays: Number(row.scheduled_days), state: String(row.state)
    }));
  } catch { return []; } finally { store.close(); }
};

export const delete_card = (token: string, id: string) => {
  const owner = owner_key(token);
  remove_card_from_artifacts(owner, id);
  delete_artifact_by_payload(owner, 'flashcards', id);
};
