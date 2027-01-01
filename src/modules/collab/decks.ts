import type { DatabaseSync } from 'node:sqlite';
import { bad_request, conflict, forbidden, not_found } from './errors.ts';
import { new_id, with_db, with_tx } from './db.ts';
import {
  is_platform_moderator,
  require_active,
  require_group_editor,
  require_resource_edit,
  require_resource_manage,
  require_resource_view,
  resolve_resource_access,
  type ResourceRole,
} from './acl.ts';
import { assert_content_approved, can_view_moderated, record_audit } from './moderation.ts';
import { enforce_rate_limit } from './rate-limit.ts';
import type { PublicUser } from './auth.ts';
import {
  card_retrievability,
  fsrs_schedule,
  is_fsrs_rating,
  type fsrs_previous,
  type fsrs_rating,
} from '../study/fsrs.ts';
import {
  is_uuid,
  object_input,
  read_optional_string,
  read_string,
  sanitize_inline,
} from './validate.ts';

export const MAX_CARDS_PER_DECK = 500;

export type DeckCard = {
  id: string;
  deckId: string;
  question: string;
  answer: string;
  tag: string;
  createdBy: string | null;
  createdAt: number;
  updatedAt: number;
};

export type DeckRecord = {
  id: string;
  ownerId: string;
  groupId: string | null;
  title: string;
  description: string;
  subject: string;
  forkedFrom: string | null;
  revision: number;
  moderationState: string;
  createdAt: number;
  updatedAt: number;
};

export type DeckSummary = DeckRecord & {
  myRole: ResourceRole | null;
  canEdit: boolean;
  cardCount: number;
  subscribed: boolean;
  ownerName: string;
};

export type DeckDetail = DeckRecord & {
  myRole: ResourceRole | null;
  canEdit: boolean;
  canManage: boolean;
  ownerName: string;
  cards: DeckCard[];
  subscribed: boolean;
  subscriberCount: number;
  serverNow: number;
};

export type CardSchedule = {
  reps: number;
  repsTotal: number;
  lapses: number;
  state: string;
  step: number;
  stability: number;
  difficulty: number;
  due: number | null;
  lastRated: number | null;
  lastRating: string | null;
  intervalDays: number;
  ease: number;
  retrievability: number | null;
  dueNow: boolean;
};

type DeckRow = {
  id: string;
  owner_id: string;
  group_id: string | null;
  title: string;
  description: string;
  subject: string;
  forked_from: string | null;
  revision: number;
  moderation_state: string;
  created_at: number;
  updated_at: number;
};

type CardRow = {
  id: string;
  deck_id: string;
  question: string;
  answer: string;
  tag: string;
  created_by: string | null;
  created_at: number;
  updated_at: number;
};

type ReviewRow = {
  user_id: string;
  card_id: string;
  deck_id: string;
  reps: number;
  reps_total: number;
  lapses: number;
  state: string;
  step: number;
  stability: number;
  difficulty: number;
  due: number;
  last_rated: number | null;
  last_rating: string | null;
  elapsed_days: number;
  scheduled_days: number;
  interval_days: number;
  ease: number;
};

const map_deck = (row: DeckRow): DeckRecord => ({
  id: row.id,
  ownerId: row.owner_id,
  groupId: row.group_id ?? null,
  title: row.title,
  description: row.description ?? '',
  subject: row.subject ?? 'General',
  forkedFrom: row.forked_from ?? null,
  revision: Number(row.revision),
  moderationState: row.moderation_state,
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
});

const map_card = (row: CardRow): DeckCard => ({
  id: row.id,
  deckId: row.deck_id,
  question: row.question,
  answer: row.answer,
  tag: row.tag,
  createdBy: row.created_by ?? null,
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
});

const deck_resource = (row: DeckRow) => ({ kind: 'deck', resourceId: row.id, ownerId: row.owner_id, groupId: row.group_id });

const owner_name = (db: DatabaseSync, ownerId: string): string => {
  const row = db.prepare('select display_name from users where id = ?').get(ownerId) as { display_name?: string } | undefined;
  return row?.display_name || 'Member';
};

const is_subscribed = (db: DatabaseSync, userId: string, deckId: string): boolean =>
  !!db.prepare('select 1 from deck_subscriptions where user_id = ? and deck_id = ?').get(userId, deckId);

const deck_cards = (db: DatabaseSync, deckId: string): DeckCard[] => {
  const rows = db.prepare('select * from deck_cards where deck_id = ? order by created_at asc, id asc').all(deckId) as CardRow[];
  return rows.map(map_card);
};

const detail_from_db = (db: DatabaseSync, row: DeckRow, user: PublicUser, now: number): DeckDetail => {
  const access = resolve_resource_access(db, user, deck_resource(row), now);
  const subscriberCount = Number((db.prepare('select count(*) as n from deck_subscriptions where deck_id = ?').get(row.id) as { n?: number })?.n ?? 0);
  return {
    ...map_deck(row),
    myRole: access.role,
    canEdit: access.canEdit,
    canManage: access.canManage,
    ownerName: owner_name(db, row.owner_id),
    cards: deck_cards(db, row.id),
    subscribed: is_subscribed(db, user.id, row.id),
    subscriberCount,
    serverNow: now,
  };
};

const load_deck_for_view = (db: DatabaseSync, user: PublicUser, deckId: string, now: number): DeckRow => {
  if (!is_uuid(deckId)) throw not_found('Flashcard deck');
  const row = db.prepare('select * from decks where id = ?').get(deckId) as DeckRow | undefined;
  if (!row) throw not_found('Flashcard deck');
  require_resource_view(db, user, deck_resource(row), now);
  if (row.moderation_state !== 'approved' && !can_view_moderated(row.moderation_state, user, row.owner_id)) throw not_found('Flashcard deck');
  return row;
};

const load_deck_for_edit = (db: DatabaseSync, user: PublicUser, deckId: string, now: number): DeckRow => {
  if (!is_uuid(deckId)) throw not_found('Flashcard deck');
  const row = db.prepare('select * from decks where id = ?').get(deckId) as DeckRow | undefined;
  if (!row) throw not_found('Flashcard deck');
  require_resource_edit(db, user, deck_resource(row), now);
  if (row.moderation_state === 'removed') throw forbidden('This deck was removed by moderation.');
  if (row.moderation_state !== 'approved' && !can_view_moderated(row.moderation_state, user, row.owner_id)) throw not_found('Flashcard deck');
  return row;
};

export const create_deck = (userInput: PublicUser, rawInput: unknown, now = Date.now()): DeckDetail => {
  const input = object_input(rawInput);
  const title = read_string(input, 'title', { min: 1, max: 160 });
  const description = read_string(input, 'description', { optional: true, multiline: true, max: 1500, default: '' });
  const subject = read_string(input, 'subject', { optional: true, max: 80, default: 'General' });
  const groupId = read_optional_string(input, 'groupId', { max: 120 });
  assert_content_approved([title, description, subject], ['title', 'description', 'subject']);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'deck_create', user.id, 40, 10 * 60 * 1000, now);
    if (groupId) {
      if (!is_uuid(groupId)) throw not_found('Study group');
      require_group_editor(db, user, groupId, now);
    }
    const id = new_id();
    db.prepare(
      `insert into decks (id, owner_id, group_id, title, description, subject, revision, moderation_state, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, 1, 'approved', ?, ?)`
    ).run(id, user.id, groupId || null, title, description, subject, now, now);
    record_audit(db, user.id, 'deck.created', 'deck', id, { groupId: groupId || null }, now);
    const row = db.prepare('select * from decks where id = ?').get(id) as DeckRow;
    return detail_from_db(db, row, user, now);
  }));
};

export const list_decks = (userInput: PublicUser, query: { groupId?: string | null } = {}): DeckSummary[] => {
  return with_db(db => {
    const user = require_active(userInput);
    const modFlag = is_platform_moderator(user) ? 1 : 0;
    const rows = db.prepare(
      `select d.* from decks d
       where (
         d.owner_id = ?
         or (d.group_id is not null and d.group_id in (select group_id from group_members where user_id = ?))
         or exists (select 1 from shares s where s.resource_kind = 'deck' and s.resource_id = d.id and s.revoked_at is null
              and ((s.grantee_type = 'user' and s.grantee_id = ?)
                or (s.grantee_type = 'group' and s.grantee_id in (select group_id from group_members where user_id = ?))))
         or ? = 1
       )
       and (? is null or d.group_id = ?)
       order by d.updated_at desc limit 200`
    ).all(user.id, user.id, user.id, user.id, modFlag, query.groupId ?? null, query.groupId ?? null) as DeckRow[];
    const out: DeckSummary[] = [];
    for (const row of rows) {
      if (row.moderation_state !== 'approved' && row.owner_id !== user.id && !is_platform_moderator(user)) continue;
      const access = resolve_resource_access(db, user, deck_resource(row));
      if (!access.canView) continue;
      const cardCount = Number((db.prepare('select count(*) as n from deck_cards where deck_id = ?').get(row.id) as { n?: number })?.n ?? 0);
      out.push({
        ...map_deck(row),
        myRole: access.role,
        canEdit: access.canEdit,
        cardCount,
        subscribed: is_subscribed(db, user.id, row.id),
        ownerName: owner_name(db, row.owner_id),
      });
    }
    return out;
  });
};

export const get_deck = (userInput: PublicUser, deckId: string, now = Date.now()): DeckDetail => {
  return with_db(db => {
    const user = require_active(userInput, now);
    const row = load_deck_for_view(db, user, deckId, now);
    return detail_from_db(db, row, user, now);
  });
};

export const update_deck = (userInput: PublicUser, deckId: string, rawInput: unknown, now = Date.now()): DeckDetail => {
  const input = object_input(rawInput);
  const title = read_optional_string(input, 'title', { min: 1, max: 160 });
  const description = read_optional_string(input, 'description', { multiline: true, max: 1500 });
  const subject = read_optional_string(input, 'subject', { max: 80 });
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const row = load_deck_for_edit(db, user, deckId, now);
    const nextTitle = title ?? row.title;
    const nextDescription = description ?? row.description;
    const nextSubject = subject ?? row.subject;
    assert_content_approved([nextTitle, nextDescription, nextSubject], ['title', 'description', 'subject']);
    db.prepare('update decks set title = ?, description = ?, subject = ?, updated_at = ? where id = ?').run(
      nextTitle,
      nextDescription,
      nextSubject,
      now,
      row.id
    );
    record_audit(db, user.id, 'deck.updated', 'deck', row.id, {}, now);
    const updated = db.prepare('select * from decks where id = ?').get(row.id) as DeckRow;
    return detail_from_db(db, updated, user, now);
  }));
};

export const delete_deck = (userInput: PublicUser, deckId: string, now = Date.now()): { deleted: true } => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    if (!is_uuid(deckId)) throw not_found('Flashcard deck');
    const row = db.prepare('select * from decks where id = ?').get(deckId) as DeckRow | undefined;
    if (!row) throw not_found('Flashcard deck');
    require_resource_manage(db, user, deck_resource(row), now);
    db.prepare('delete from decks where id = ?').run(deckId);
    record_audit(db, user.id, 'deck.deleted', 'deck', deckId, {}, now);
    return { deleted: true as const };
  }));
};

const bump_deck = (db: DatabaseSync, deckId: string, now: number) => {
  db.prepare('update decks set revision = revision + 1, updated_at = ? where id = ?').run(now, deckId);
};

export const add_deck_card = (userInput: PublicUser, deckId: string, rawInput: unknown, now = Date.now()): DeckCard => {
  const input = object_input(rawInput);
  const question = read_string(input, 'question', { min: 1, max: 4000 });
  const answer = read_string(input, 'answer', { min: 1, max: 4000 });
  const tag = read_string(input, 'tag', { optional: true, max: 80, default: 'General' });
  assert_content_approved([question, answer, tag], ['question', 'answer', 'tag']);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const row = load_deck_for_edit(db, user, deckId, now);
    const count = Number((db.prepare('select count(*) as n from deck_cards where deck_id = ?').get(row.id) as { n?: number })?.n ?? 0);
    if (count >= MAX_CARDS_PER_DECK) throw bad_request(`deck cannot exceed ${MAX_CARDS_PER_DECK} cards`);
    const id = new_id();
    db.prepare(
      `insert into deck_cards (id, deck_id, question, answer, tag, created_by, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, row.id, question, answer, tag, user.id, now, now);
    bump_deck(db, row.id, now);
    const card = db.prepare('select * from deck_cards where id = ?').get(id) as CardRow;
    return map_card(card);
  }));
};

export const update_deck_card = (userInput: PublicUser, deckId: string, cardId: string, rawInput: unknown, now = Date.now()): DeckCard => {
  const input = object_input(rawInput);
  const question = read_optional_string(input, 'question', { min: 1, max: 4000 });
  const answer = read_optional_string(input, 'answer', { min: 1, max: 4000 });
  const tag = read_optional_string(input, 'tag', { max: 80 });
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const row = load_deck_for_edit(db, user, deckId, now);
    if (!is_uuid(cardId)) throw not_found('Card');
    const card = db.prepare('select * from deck_cards where id = ? and deck_id = ?').get(cardId, row.id) as CardRow | undefined;
    if (!card) throw not_found('Card');
    const nextQuestion = question ?? card.question;
    const nextAnswer = answer ?? card.answer;
    const nextTag = tag ?? card.tag;
    assert_content_approved([nextQuestion, nextAnswer, nextTag], ['question', 'answer', 'tag']);
    db.prepare('update deck_cards set question = ?, answer = ?, tag = ?, updated_at = ? where id = ? and deck_id = ?').run(
      nextQuestion,
      nextAnswer,
      nextTag,
      now,
      card.id,
      row.id
    );
    bump_deck(db, row.id, now);
    const updated = db.prepare('select * from deck_cards where id = ?').get(card.id) as CardRow;
    return map_card(updated);
  }));
};

export const delete_deck_card = (userInput: PublicUser, deckId: string, cardId: string, now = Date.now()): { deleted: true } => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const row = load_deck_for_edit(db, user, deckId, now);
    if (!is_uuid(cardId)) throw not_found('Card');
    const result = db.prepare('delete from deck_cards where id = ? and deck_id = ?').run(cardId, row.id);
    if (Number(result.changes ?? 0) === 0) throw not_found('Card');
    bump_deck(db, row.id, now);
    return { deleted: true as const };
  }));
};

export const subscribe_deck = (userInput: PublicUser, deckId: string, now = Date.now()): { subscribed: true; deckId: string } => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const row = load_deck_for_view(db, user, deckId, now);
    db.prepare('insert or ignore into deck_subscriptions (user_id, deck_id, subscribed_at) values (?, ?, ?)').run(user.id, row.id, now);
    return { subscribed: true as const, deckId: row.id };
  }));
};

export const unsubscribe_deck = (userInput: PublicUser, deckId: string, now = Date.now()): { subscribed: false; deckId: string } => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const row = load_deck_for_view(db, user, deckId, now);
    db.prepare('delete from deck_subscriptions where user_id = ? and deck_id = ?').run(user.id, row.id);
    db.prepare('delete from deck_reviews where user_id = ? and deck_id = ?').run(user.id, row.id);
    return { subscribed: false as const, deckId: row.id };
  }));
};

export const fork_deck = (userInput: PublicUser, deckId: string, rawInput: unknown = {}, now = Date.now()): DeckDetail => {
  const input = object_input(rawInput ?? {});
  const requestedTitle = read_optional_string(input, 'title', { min: 1, max: 160 });
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'deck_fork', user.id, 60, 10 * 60 * 1000, now);
    const source = load_deck_for_view(db, user, deckId, now);
    if (source.moderation_state !== 'approved') throw forbidden('This deck cannot be forked while moderated.');
    const cards = deck_cards(db, source.id);
    const title = requestedTitle ?? `${source.title} (copy)`.slice(0, 160);
    assert_content_approved([title, source.description, ...cards.flatMap(card => [card.question, card.answer, card.tag])], ['title']);
    const id = new_id();
    db.prepare(
      `insert into decks (id, owner_id, group_id, title, description, subject, forked_from, revision, moderation_state, created_at, updated_at)
       values (?, ?, null, ?, ?, ?, ?, 1, 'approved', ?, ?)`
    ).run(id, user.id, title, source.description, source.subject, source.id, now, now);
    const insertCard = db.prepare(
      `insert into deck_cards (id, deck_id, question, answer, tag, created_by, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const card of cards) {
      insertCard.run(new_id(), id, card.question, card.answer, card.tag, user.id, now, now);
    }
    record_audit(db, user.id, 'deck.forked', 'deck', id, { sourceDeckId: source.id }, now);
    const row = db.prepare('select * from decks where id = ?').get(id) as DeckRow;
    return detail_from_db(db, row, user, now);
  }));
};

const schedule_from_row = (row: ReviewRow | undefined, now: number): CardSchedule | null => {
  if (!row) return null;
  const retrievability = row.last_rated ? card_retrievability({ stability: row.stability, last_rated: row.last_rated, due: row.due, interval_days: row.interval_days }, now) : null;
  return {
    reps: Number(row.reps),
    repsTotal: Number(row.reps_total),
    lapses: Number(row.lapses),
    state: row.state,
    step: Number(row.step),
    stability: Number(row.stability),
    difficulty: Number(row.difficulty),
    due: Number(row.due),
    lastRated: row.last_rated === null || row.last_rated === undefined ? null : Number(row.last_rated),
    lastRating: row.last_rating ?? null,
    intervalDays: Number(row.interval_days),
    ease: Number(row.ease),
    retrievability,
    dueNow: Number(row.due) <= now,
  };
};

const previous_from_row = (row: ReviewRow): fsrs_previous => ({
  reps: Number(row.reps),
  reps_total: Number(row.reps_total),
  lapses: Number(row.lapses),
  state: row.state,
  step: Number(row.step),
  stability: Number(row.stability),
  difficulty: Number(row.difficulty),
  interval_days: Number(row.interval_days),
  ease: Number(row.ease),
  last_rated: row.last_rated === null || row.last_rated === undefined ? null : Number(row.last_rated),
  last_rating: row.last_rating ?? null,
  scheduled_days: Number(row.scheduled_days),
  fsrs: 1,
});

export type ScheduleCard = DeckCard & { schedule: CardSchedule | null };

export const get_deck_schedule = (
  userInput: PublicUser,
  deckId: string,
  now = Date.now()
): { deckId: string; subscribed: boolean; dueCount: number; cards: ScheduleCard[]; serverNow: number } => {
  return with_db(db => {
    const user = require_active(userInput, now);
    const row = load_deck_for_view(db, user, deckId, now);
    const cards = deck_cards(db, row.id);
    const reviews = db.prepare('select * from deck_reviews where user_id = ? and deck_id = ?').all(user.id, row.id) as ReviewRow[];
    const byCard = new Map(reviews.map(review => [review.card_id, review]));
    let dueCount = 0;
    const scheduled: ScheduleCard[] = cards.map(card => {
      const schedule = schedule_from_row(byCard.get(card.id), now);
      if (!schedule || schedule.dueNow) dueCount++;
      return { ...card, schedule };
    });
    return { deckId: row.id, subscribed: is_subscribed(db, user.id, row.id), dueCount, cards: scheduled, serverNow: now };
  });
};

export const review_deck_card = (
  userInput: PublicUser,
  deckId: string,
  cardId: string,
  rawInput: unknown,
  now = Date.now()
): { deckId: string; cardId: string; schedule: CardSchedule; serverNow: number } => {
  const input = object_input(rawInput);
  const rawRating = read_string(input, 'rating', { max: 20 }).toLowerCase();
  if (!is_fsrs_rating(rawRating)) throw bad_request('rating must be one of: again, hard, good, easy');
  const rating = rawRating as fsrs_rating;
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, `deck_review:${deckId}`, user.id, 600, 60 * 1000, now);
    const row = load_deck_for_view(db, user, deckId, now);
    if (!is_subscribed(db, user.id, row.id)) throw forbidden('Subscribe to this deck before reviewing its cards.');
    if (!is_uuid(cardId)) throw not_found('Card');
    const card = db.prepare('select * from deck_cards where id = ? and deck_id = ?').get(cardId, row.id) as CardRow | undefined;
    if (!card) throw not_found('Card');
    const previous = db.prepare('select * from deck_reviews where user_id = ? and card_id = ?').get(user.id, card.id) as ReviewRow | undefined;
    let next;
    try {
      next = fsrs_schedule(previous ? previous_from_row(previous) : null, rating, now);
    } catch {
      throw bad_request('invalid review rating');
    }
    db.prepare(
      `insert into deck_reviews (user_id, card_id, deck_id, reps, reps_total, lapses, state, step, stability, difficulty, due, last_rated, last_rating, elapsed_days, scheduled_days, interval_days, ease)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict(user_id, card_id) do update set deck_id = excluded.deck_id, reps = excluded.reps, reps_total = excluded.reps_total,
         lapses = excluded.lapses, state = excluded.state, step = excluded.step, stability = excluded.stability,
         difficulty = excluded.difficulty, due = excluded.due, last_rated = excluded.last_rated, last_rating = excluded.last_rating,
         elapsed_days = excluded.elapsed_days, scheduled_days = excluded.scheduled_days, interval_days = excluded.interval_days, ease = excluded.ease`
    ).run(
      user.id,
      card.id,
      row.id,
      next.reps,
      next.reps_total,
      next.lapses,
      next.state,
      next.step,
      next.stability,
      next.difficulty,
      next.due,
      next.last_review ?? now,
      next.last_rating ?? rating,
      next.elapsed_days,
      next.scheduled_days,
      next.interval_days,
      next.ease
    );
    const saved = db.prepare('select * from deck_reviews where user_id = ? and card_id = ?').get(user.id, card.id) as ReviewRow;
    const schedule = schedule_from_row(saved, now)!;
    return { deckId: row.id, cardId: card.id, schedule, serverNow: now };
  }));
};

export const DECK_HELPERS = { conflict, sanitize_inline };
