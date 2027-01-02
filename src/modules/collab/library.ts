import type { DatabaseSync } from 'node:sqlite';
import { bad_request, CollabError, forbidden, not_found } from './errors.ts';
import { new_id, parse_json, with_db, with_tx } from './db.ts';
import { is_platform_moderator, require_active } from './acl.ts';
import { assert_content_approved, moderate_content, record_audit } from './moderation.ts';
import { enforce_rate_limit } from './rate-limit.ts';
import type { PublicUser } from './auth.ts';
import {
  is_object,
  is_uuid,
  object_input,
  read_int,
  read_optional_string,
  read_string,
  read_string_array,
  sanitize_inline,
  sanitize_json_text,
  sanitize_multiline,
  collect_texts,
} from './validate.ts';

export const LIBRARY_KINDS = ['course', 'deck', 'template', 'notebook', 'study-pack'] as const;
export type LibraryKind = (typeof LIBRARY_KINDS)[number];

const MAX_PAYLOAD_BYTES = 128 * 1024;

type LibraryRow = {
  id: string;
  author_id: string;
  kind: LibraryKind;
  title: string;
  description: string;
  subject: string;
  tags_json: string;
  payload_json: string;
  status: 'pending_review' | 'published' | 'quarantined' | 'removed' | 'rejected';
  moderation_notes: string | null;
  moderated_by: string | null;
  moderated_at: number | null;
  clone_count: number;
  created_at: number;
  updated_at: number;
};

export type LibraryItemSummary = {
  id: string;
  authorId: string;
  authorName: string;
  kind: LibraryKind;
  title: string;
  description: string;
  subject: string;
  tags: string[];
  status: string;
  cloneCount: number;
  createdAt: number;
  updatedAt: number;
};

export type LibraryItemDetail = LibraryItemSummary & {
  payload: Record<string, unknown>;
  moderationNotes: string | null;
  moderatedAt: number | null;
};

export type LibraryClone = {
  id: string;
  itemId: string;
  itemTitle: string;
  kind: string;
  title: string;
  payload: Record<string, unknown>;
  deckId?: string;
  docId?: string;
  createdAt: number;
};

const escape_like = (value: string) => value.replace(/[%_\\]/g, ch => `\\${ch}`);

const parse_tags = (json: string): string[] => {
  const parsed = parse_json<unknown>(json, []);
  return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
};

const author_name = (db: DatabaseSync, authorId: string): string => {
  const row = db.prepare('select display_name from users where id = ?').get(authorId) as { display_name?: string } | undefined;
  return row?.display_name || 'Member';
};

const map_summary = (db: DatabaseSync, row: LibraryRow): LibraryItemSummary => ({
  id: row.id,
  authorId: row.author_id,
  authorName: author_name(db, row.author_id),
  kind: row.kind,
  title: row.title,
  description: row.description ?? '',
  subject: row.subject ?? 'General',
  tags: parse_tags(row.tags_json),
  status: row.status,
  cloneCount: Number(row.clone_count ?? 0),
  createdAt: Number(row.created_at),
  updatedAt: Number(row.updated_at),
});

const map_detail = (db: DatabaseSync, row: LibraryRow): LibraryItemDetail => ({
  ...map_summary(db, row),
  payload: parse_json<Record<string, unknown>>(row.payload_json, {}),
  moderationNotes: row.moderation_notes ?? null,
  moderatedAt: row.moderated_at === null || row.moderated_at === undefined ? null : Number(row.moderated_at),
});

const load_item = (db: DatabaseSync, itemId: string): LibraryRow => {
  if (!is_uuid(itemId)) throw not_found('Library item');
  const row = db.prepare('select * from library_items where id = ?').get(itemId) as LibraryRow | undefined;
  if (!row) throw not_found('Library item');
  return row;
};

export const publish_library_item = (userInput: PublicUser, rawInput: unknown, now = Date.now()): LibraryItemDetail => {
  const input = object_input(rawInput);
  const kind = read_string(input, 'kind', { max: 30 }) as LibraryKind;
  if (!(LIBRARY_KINDS as readonly string[]).includes(kind)) throw bad_request('kind must be one of: course, deck, template, notebook, study-pack');
  const title = read_string(input, 'title', { min: 3, max: 160 });
  const description = read_string(input, 'description', { optional: true, multiline: true, max: 4000, default: '' });
  const subject = read_string(input, 'subject', { optional: true, max: 80, default: 'General' });
  const tags = read_string_array(input, 'tags', { optional: true, max: 12, itemMax: 32 });
  const rawPayload = input.payload === undefined || input.payload === null ? {} : input.payload;
  if (!is_object(rawPayload)) throw bad_request('payload must be an object');
  const payload = sanitize_json_text(rawPayload) as Record<string, unknown>;
  const payloadJson = JSON.stringify(payload);
  if (Buffer.byteLength(payloadJson, 'utf8') > MAX_PAYLOAD_BYTES) throw bad_request('payload is too large');
  const moderation = moderate_content([title, description, subject, ...tags, ...collect_texts(payload)]);
  if (moderation.decision === 'rejected') {
    throw new CollabError('content_rejected', 'This content violates the community safety policy and cannot be published.', 422, {
      decision: moderation.decision,
      flags: moderation.flags,
    });
  }
  const status: LibraryRow['status'] = moderation.decision === 'approved' ? 'published' : 'pending_review';
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'library_publish', user.id, 20, 60 * 60 * 1000, now);
    const id = new_id();
    db.prepare(
      `insert into library_items (id, author_id, kind, title, description, subject, tags_json, payload_json, status, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, user.id, kind, title, description, subject, JSON.stringify(tags), payloadJson, status, now, now);
    record_audit(db, user.id, status === 'published' ? 'library.published' : 'library.submitted_for_review', 'library_item', id, {
      kind,
      title,
      flags: moderation.flags.map(flag => flag.category),
    }, now);
    return map_detail(db, load_item(db, id));
  }));
};

export const list_library = (
  userInput: PublicUser,
  query: { kind?: string; subject?: string; q?: string; limit?: number; offset?: number } = {}
): { items: LibraryItemSummary[]; total: number; limit: number; offset: number } => {
  return with_db(db => {
    require_active(userInput);
    const limit = Math.min(50, Math.max(1, Math.trunc(Number(query.limit) || 20)));
    const offset = Math.min(10000, Math.max(0, Math.trunc(Number(query.offset) || 0)));
    const where: string[] = ["status = 'published'"];
    const params: (string | number)[] = [];
    if (query.kind) {
      if (!(LIBRARY_KINDS as readonly string[]).includes(query.kind)) throw bad_request('invalid kind filter');
      where.push('kind = ?');
      params.push(query.kind);
    }
    if (query.subject && query.subject.trim()) {
      where.push('lower(subject) = ?');
      params.push(query.subject.trim().toLowerCase());
    }
    if (query.q && query.q.trim()) {
      const like = `%${escape_like(query.q.trim().toLowerCase())}%`;
      where.push("(lower(title) like ? escape '\\' or lower(description) like ? escape '\\' or lower(subject) like ? escape '\\' or lower(tags_json) like ? escape '\\')");
      params.push(like, like, like, like);
    }
    const sqlWhere = where.join(' and ');
    const total = Number((db.prepare(`select count(*) as n from library_items where ${sqlWhere}`).get(...params) as { n?: number })?.n ?? 0);
    const rows = db.prepare(
      `select * from library_items where ${sqlWhere} order by clone_count desc, created_at desc limit ? offset ?`
    ).all(...params, limit, offset) as LibraryRow[];
    return { items: rows.map(row => map_summary(db, row)), total, limit, offset };
  });
};

export const get_library_item = (userInput: PublicUser, itemId: string, now = Date.now()): LibraryItemDetail => {
  return with_db(db => {
    const user = require_active(userInput, now);
    const row = load_item(db, itemId);
    if (row.status !== 'published' && row.author_id !== user.id && !is_platform_moderator(user)) throw not_found('Library item');
    return map_detail(db, row);
  });
};

export type CloneResult = {
  item: LibraryItemSummary;
  clone: LibraryClone;
};

export const clone_library_item = (userInput: PublicUser, itemId: string, now = Date.now()): CloneResult => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'library_clone', user.id, 80, 60 * 60 * 1000, now);
    const item = load_item(db, itemId);
    if (item.status !== 'published') {
      if (item.author_id !== user.id && !is_platform_moderator(user)) throw not_found('Library item');
      throw new CollabError('conflict', 'This library item is not published.', 409);
    }
    const payload = parse_json<Record<string, unknown>>(item.payload_json, {});
    const cloneId = new_id();
    let deckId: string | undefined;
    let docId: string | undefined;
    let clonePayload: Record<string, unknown> = payload;
    if (item.kind === 'deck') {
      const cards = Array.isArray(payload.cards) ? payload.cards : [];
      if (!cards.length) throw bad_request('Deck library item has no cards.');
      if (cards.length > 300) throw bad_request('Deck library item has too many cards.');
      const normalizedCards = cards.map(card => {
        if (!is_object(card)) throw bad_request('Invalid deck card in library item.');
        const question = read_string(card, 'question', { min: 1, max: 4000 });
        const answer = read_string(card, 'answer', { min: 1, max: 4000 });
        const tag = read_string(card, 'tag', { optional: true, max: 80, default: 'General' });
        return { question, answer, tag };
      });
      assert_content_approved(normalizedCards.flatMap(card => [card.question, card.answer, card.tag]), ['card']);
      const title = item.title.slice(0, 160);
      deckId = new_id();
      db.prepare(
        `insert into decks (id, owner_id, group_id, title, description, subject, revision, moderation_state, created_at, updated_at)
         values (?, ?, null, ?, ?, ?, 1, 'approved', ?, ?)`
      ).run(deckId, user.id, title, item.description, item.subject, now, now);
      const insertCard = db.prepare(
        `insert into deck_cards (id, deck_id, question, answer, tag, created_by, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const card of normalizedCards) insertCard.run(new_id(), deckId, card.question, card.answer, card.tag, user.id, now, now);
      clonePayload = { deckId, cardCount: normalizedCards.length };
    } else if (item.kind === 'template' && typeof payload.content === 'string' && payload.content.trim()) {
      const content = sanitize_multiline(payload.content, 200_000);
      docId = new_id();
      db.prepare(
        `insert into docs (id, owner_id, group_id, title, content, revision, moderation_state, last_edited_by, created_at, updated_at)
         values (?, ?, null, ?, ?, 1, 'approved', ?, ?, ?)`
      ).run(docId, user.id, item.title.slice(0, 160), content, user.id, now, now);
      db.prepare(
        `insert into doc_revisions (doc_id, revision, author_id, author_name, ops_json, content, summary, created_at)
         values (?, 1, ?, ?, '[]', ?, ?, ?)`
      ).run(docId, user.id, user.displayName, content, `cloned from ${item.title}`, now);
      clonePayload = { ...payload, docId };
    }
    db.prepare(
      `insert into library_clones (id, item_id, user_id, kind, title, payload_json, created_at) values (?, ?, ?, ?, ?, ?, ?)`
    ).run(cloneId, item.id, user.id, item.kind, item.title, JSON.stringify(clonePayload), now);
    db.prepare('update library_items set clone_count = clone_count + 1 where id = ?').run(item.id);
    record_audit(db, user.id, 'library.cloned', 'library_item', item.id, { cloneId, deckId, docId }, now);
    const updated = load_item(db, item.id);
    return {
      item: map_summary(db, updated),
      clone: {
        id: cloneId,
        itemId: item.id,
        itemTitle: item.title,
        kind: item.kind,
        title: item.title,
        payload: clonePayload,
        ...(deckId ? { deckId } : {}),
        ...(docId ? { docId } : {}),
        createdAt: now,
      },
    };
  }));
};

export const list_library_clones = (userInput: PublicUser): LibraryClone[] => {
  return with_db(db => {
    const user = require_active(userInput);
    const rows = db.prepare(
      `select c.*, l.title as item_title from library_clones c left join library_items l on l.id = c.item_id
       where c.user_id = ? order by c.created_at desc limit 100`
    ).all(user.id) as Record<string, unknown>[];
    return rows.map(row => {
      const payload = parse_json<Record<string, unknown>>(String(row.payload_json ?? '{}'), {});
      return {
        id: String(row.id),
        itemId: String(row.item_id),
        itemTitle: String(row.item_title ?? row.title ?? ''),
        kind: String(row.kind),
        title: String(row.title),
        payload,
        ...(typeof payload.deckId === 'string' ? { deckId: payload.deckId } : {}),
        ...(typeof payload.docId === 'string' ? { docId: payload.docId } : {}),
        createdAt: Number(row.created_at),
      };
    });
  });
};

export const delete_library_item = (userInput: PublicUser, itemId: string, now = Date.now()): { removed: true } => {
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const item = load_item(db, itemId);
    if (item.author_id !== user.id && !is_platform_moderator(user)) throw forbidden('Only the author or a moderator can remove this library item.');
    db.prepare("update library_items set status = 'removed', updated_at = ? where id = ?").run(now, item.id);
    record_audit(db, user.id, 'library.removed', 'library_item', item.id, {}, now);
    return { removed: true as const };
  }));
};

export const LIBRARY_HELPERS = { read_int, read_optional_string, sanitize_inline, escape_like };
