import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { DatabaseSync } from 'node:sqlite';
import { open_db, owner_key } from '../db/sqlite.ts';
import { with_workspace_attached_tx, require_owned_notebook } from '../workspace/db.ts';
import { is_uuid, WorkspaceError } from '../workspace/contracts.ts';
import { clear_memory, recall_memory, remember_memory } from './memory.ts';
import { list_cards, list_review_log } from '../study/flashcards.ts';
import { provider_state } from '../study/examlab.ts';
import { study_model, parse_json_text, type routed_ask } from './route.ts';
import { output_format } from './schema.ts';
import {
  build_intelligence_report, feynman_context_of, feynman_prompt, local_feynman_critique, normalize_ai_critique,
  type intelligence_report, type intelligence_review, type syllabus_input_item, type feynman_critique
} from '../study/mastery-intelligence.ts';

const text = (max: number) => z.string().trim().max(max);
export const event_kind = z.enum(['quiz', 'exam', 'flashcard', 'notes', 'chat', 'mindmap', 'report', 'video', 'debate', 'podcast', 'planner', 'focus']);
export const event_input = z.object({
  kind: event_kind,
  topic: text(200).optional().default('General'),
  score: z.number().int().min(0).max(10000).optional(),
  total: z.number().int().min(1).max(10000).optional(),
  detail: text(500).optional()
}).strict().superRefine((value, context) => {
  const scored = value.kind === 'quiz' || value.kind === 'exam' || value.kind === 'flashcard';
  if (scored && (value.score === undefined || value.total === undefined)) {
    context.addIssue({ code: 'custom', message: 'score and total required' });
    return;
  }
  if ((value.score === undefined) !== (value.total === undefined)) {
    context.addIssue({ code: 'custom', message: 'score and total must be paired' });
    return;
  }
  if (value.total !== undefined && (value.score as number) > value.total) {
    context.addIssue({ code: 'custom', message: 'score cannot exceed total' });
  }
});
export const preferences_input = z.object({
  goal: text(600).optional(),
  level: text(60).optional(),
  style: text(300).optional(),
  format: text(60).optional(),
  personalize: z.boolean().optional(),
  daily_goal: z.number().int().min(1).max(500).optional()
}).strict();
export type learning_event = z.infer<typeof event_input>;
export type learning_preferences = { goal: string; level: string; style: string; format: string; personalize: boolean; daily_goal: number; updated: number };
export type mastery_entry = { topic: string; correct: number; total: number; accuracy: number; attempts: number };
export type activity_day = { date: string; count: number };
export type learning_activity = { today: number; goal: number; streak: number; best_streak: number; days: activity_day[] };

const empty_preferences = (): learning_preferences => ({ goal: '', level: '', style: '', format: '', personalize: true, daily_goal: 20, updated: 0 });

export const ensure_learning_schema = (store: DatabaseSync) => {
  store.exec(`
    create table if not exists learning_events (id text primary key, owner text not null, kind text not null, topic text not null, score integer, total integer, detail text, created integer not null);
    create index if not exists learning_events_owner on learning_events(owner, created);
    create table if not exists learning_prefs (owner text primary key, goal text not null default '', level text not null default '', style text not null default '', format text not null default '', personalize integer not null default 1, daily_goal integer not null default 20, updated integer not null);
    create table if not exists learning_syllabus (
      owner text not null, topic_key text not null, topic text not null, prerequisites text not null default '[]',
      created integer not null, updated integer not null, primary key(owner, topic_key)
    );
    create index if not exists learning_syllabus_owner on learning_syllabus(owner, created);
  `);
  const columns = store.prepare('pragma table_info(learning_prefs)').all();
  if (!columns.some(column => String(column.name) === 'daily_goal')) {
    store.exec('alter table learning_prefs add column daily_goal integer not null default 20');
  }
  return store;
};

const db = () => ensure_learning_schema(open_db('learning.sqlite'));

const with_db = <t>(fn: (store: DatabaseSync) => t): t => {
  const store = db();
  try { return fn(store); } finally { store.close(); }
};

const event_text = (event: learning_event) => {
  const scored = event.score !== undefined && event.total !== undefined;
  return `Learning event: ${event.kind} on ${event.topic}${scored ? `, scored ${event.score}/${event.total}` : ''}${event.detail ? `. ${event.detail}` : ''}`;
};

// eventId makes a retry of the same committed action idempotent instead of recording a duplicate.
export type record_event_options = { notebookId?: string; eventId?: string };

const event_insert_sql = (schema: string, idempotent: boolean) =>
  `insert ${idempotent ? 'or ignore ' : ''}into ${schema}.learning_events (id, owner, kind, topic, score, total, detail, created) values (?, ?, ?, ?, ?, ?, ?, ?)`;
const event_values = (owner: string, id: string, event: learning_event, created: number) =>
  [id, owner, event.kind, event.topic, event.score ?? null, event.total ?? null, event.detail ?? null, created] as (string | number | null)[];

// A scoped event and its notebook mapping commit together; the notebook must be owned and active.
export const record_event = async (token: string, raw: unknown, options: record_event_options = {}) => {
  const event = event_input.parse(raw);
  const owner = owner_key(token), created = Date.now();
  const idempotent = options.eventId !== undefined;
  const id = idempotent && is_uuid(options.eventId) ? options.eventId : randomUUID();
  const notebookId = options.notebookId;
  if (notebookId !== undefined) {
    if (!is_uuid(notebookId)) throw new WorkspaceError('not_found', 'notebook not found');
    with_workspace_attached_tx({ learning: { initialize: ensure_learning_schema } }, (db, schemas) => {
      require_owned_notebook(db, owner, notebookId, { requireActive: true });
      db.prepare(event_insert_sql(schemas.learning as string, idempotent)).run(...event_values(owner, id, event, created));
      db.prepare(`insert ${idempotent ? 'or ignore ' : ''}into notebook_progress (owner, event_id, notebook_id) values (?, ?, ?)`)
        .run(owner, id, notebookId);
    });
  } else with_db(store => {
    store.prepare(event_insert_sql('main', idempotent)).run(...event_values(owner, id, event, created));
  });
  try { await remember_memory(owner, event_text(event)); } catch {}
  return { id, ...event, created };
};

const read_preferences = (store: DatabaseSync, owner: string): learning_preferences => {
  const row = store.prepare('select goal, level, style, format, personalize, daily_goal, updated from learning_prefs where owner = ?').get(owner);
  if (!row) return empty_preferences();
  return {
    goal: String(row.goal || ''),
    level: String(row.level || ''),
    style: String(row.style || ''),
    format: String(row.format || ''),
    personalize: !!row.personalize,
    daily_goal: Number(row.daily_goal || 20),
    updated: Number(row.updated || 0)
  };
};

export const save_preferences = (token: string, raw: unknown): learning_preferences => {
  const change = preferences_input.parse(raw);
  const owner = owner_key(token);
  return with_db(store => {
    const current = read_preferences(store, owner);
    const next = { ...current, ...change, updated: Date.now() };
    store.prepare(`insert into learning_prefs (owner, goal, level, style, format, personalize, daily_goal, updated) values (?, ?, ?, ?, ?, ?, ?, ?)
      on conflict(owner) do update set goal = excluded.goal, level = excluded.level, style = excluded.style, format = excluded.format, personalize = excluded.personalize, daily_goal = excluded.daily_goal, updated = excluded.updated`)
      .run(owner, next.goal, next.level, next.style, next.format, next.personalize ? 1 : 0, next.daily_goal, next.updated);
    return next;
  });
};

const DAY = 86400000;
const day_key = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const activity_summary = (
  events: { created: number; score?: number | null; total?: number | null }[],
  daily_goal: number,
  now = Date.now()
): learning_activity => {
  const counts = new Map<string, number>();
  for (const event of events) {
    const day = day_key(Number(event.created));
    const total = event.total === null || event.total === undefined ? 0 : Number(event.total);
    const points = total > 0 ? total : 1;
    counts.set(day, (counts.get(day) || 0) + points);
  }
  const today = day_key(now);
  let offset = counts.has(today) ? 0 : 1;
  let streak = 0;
  while (counts.has(day_key(now - offset * DAY))) { streak++; offset++; }
  const days = new Set(counts.keys());
  let best_streak = 0, running = 0, previous = -Infinity;
  for (const key of [...days].sort()) {
    const at = Date.parse(`${key}T00:00:00Z`);
    running = at - previous === DAY ? running + 1 : 1;
    previous = at;
    if (running > best_streak) best_streak = running;
  }
  const activity_days = Array.from({ length: 14 }, (_, index) => {
    const date = day_key(now - (13 - index) * DAY);
    return { date, count: counts.get(date) || 0 };
  });
  return { today: counts.get(today) || 0, goal: daily_goal, streak, best_streak, days: activity_days };
};

export const mastery_of = (rows: { topic: string; score: number | null; total: number | null }[]): mastery_entry[] => {
  const by_topic = new Map<string, mastery_entry>();
  for (const row of rows) {
    if (row.score === null || row.total === null || Number(row.total) <= 0) continue;
    const key = row.topic.trim().toLowerCase() || 'general';
    const entry = by_topic.get(key) || { topic: row.topic.trim() || 'General', correct: 0, total: 0, accuracy: 0, attempts: 0 };
    entry.correct += Number(row.score);
    entry.total += Number(row.total);
    entry.attempts += 1;
    entry.accuracy = entry.total ? entry.correct / entry.total : 0;
    by_topic.set(key, entry);
  }
  return [...by_topic.values()].sort((a, b) => a.accuracy - b.accuracy || b.total - a.total);
};

export const get_profile = (token: string) => {
  const owner = owner_key(token);
  return with_db(store => {
    const preferences = read_preferences(store, owner);
    const rows = store.prepare('select id, kind, topic, score, total, detail, created from learning_events where owner = ? order by created desc, id desc limit 100').all(owner);
    const events = rows.map(row => ({
      id: String(row.id), kind: String(row.kind), topic: String(row.topic),
      ...(row.score === null ? {} : { score: Number(row.score) }),
      ...(row.total === null ? {} : { total: Number(row.total) }),
      ...(row.detail ? { detail: String(row.detail) } : {}),
      created: Number(row.created)
    }));
    const scored = store.prepare('select topic, score, total from learning_events where owner = ? and score is not null and total is not null and total > 0').all(owner);
    const mastery = mastery_of(scored as { topic: string; score: number | null; total: number | null }[]);
    const weakTopics = mastery.filter(item => item.accuracy < 0.7).slice(0, 5);
    const activity_rows = store.prepare('select score, total, created from learning_events where owner = ?').all(owner);
    const activity = activity_summary(activity_rows as { created: number; score: number | null; total: number | null }[], preferences.daily_goal);
    const recommendations: string[] = [];
    for (const item of weakTopics.slice(0, 3)) {
      recommendations.push(`Review ${item.topic}: ${Math.round(item.accuracy * 100)}% accuracy across ${item.total} question${item.total === 1 ? '' : 's'}. Try a short ${item.topic} quiz or a study guide.`);
    }
    if (preferences.goal) recommendations.push(`Keep moving toward your goal: ${preferences.goal}.`);
    else if (!events.length) recommendations.push('Take your first quiz or generate a report to start building your learning profile.');
    if (preferences.style && recommendations.length < 5) recommendations.push(`Study using your preferred style: ${preferences.style}.`);
    if (!recommendations.length) recommendations.push('You are on track. Try a harder mixed quiz to find new weak spots.');
    const syllabus = read_syllabus(store, owner);
    const intelligence = intelligence_for(token, preferences, syllabus);
    return { preferences, events, mastery, weakTopics, recommendations: recommendations.slice(0, 5), activity, intelligence };
  });
};

const read_syllabus = (store: DatabaseSync, owner: string): syllabus_input_item[] => {
  const rows = store.prepare('select topic, prerequisites, created from learning_syllabus where owner = ? order by created, topic').all(owner);
  return rows.map(row => {
    let prerequisites: string[] = [];
    try {
      const parsed = JSON.parse(String(row.prerequisites || '[]'));
      if (Array.isArray(parsed)) prerequisites = parsed.filter(item => typeof item === 'string' && item.trim()).map(item => item.trim().slice(0, 160));
    } catch { /* ignore malformed stored prerequisites */ }
    return { topic: String(row.topic), prerequisites };
  });
};

const intelligence_for = (token: string, preferences: learning_preferences, syllabus: syllabus_input_item[]): intelligence_report => {
  const all_events = with_db(store => (store.prepare('select id, kind, topic, score, total, detail, created from learning_events where owner = ? order by created asc, id asc limit 4000').all(owner_key(token)) as Record<string, unknown>[])
    .map(row => ({
      id: String(row.id), kind: String(row.kind), topic: String(row.topic),
      score: row.score === null || row.score === undefined ? null : Number(row.score),
      total: row.total === null || row.total === undefined ? null : Number(row.total),
      detail: row.detail === null || row.detail === undefined ? null : String(row.detail),
      created: Number(row.created)
    })));
  let cards: ReturnType<typeof list_cards> = [];
  let reviews: ReturnType<typeof list_review_log> = [];
  try { cards = list_cards(token); } catch { cards = []; }
  try { reviews = list_review_log(token, 0); } catch { reviews = []; }
  const tags = new Map(cards.map(card => [card.id, card.tag || 'General']));
  const mapped_reviews: intelligence_review[] = reviews.map(review => ({ ...review, topic: tags.get(review.cardId) || 'General' }));
  return build_intelligence_report({
    events: all_events,
    cards: cards.map(card => ({
      id: card.id, tag: card.tag, question: card.question, type: card.type, due: card.due, stability: card.stability,
      difficulty: card.difficulty, state: card.state, lapses: card.lapses, reps: card.reps, interval_days: card.interval_days,
      last_rated: card.last_rated, last_rating: card.last_rating, retrievability: card.retrievability
    })),
    reviews: mapped_reviews,
    syllabus,
    dailyGoal: preferences.daily_goal,
    targetMinutes: Math.max(20, Math.min(120, preferences.daily_goal * 2))
  });
};

const syllabus_topic_input = z.object({
  topic: z.string().trim().min(1).max(160),
  prerequisites: z.array(z.string().trim().min(1).max(160)).max(20).optional()
}).strict();
const syllabus_input = z.union([
  syllabus_topic_input,
  z.object({ topics: z.array(z.union([z.string().trim().min(1).max(160), syllabus_topic_input])).min(1).max(200) }).strict()
]);

export const save_syllabus = (token: string, raw: unknown): { syllabus: syllabus_input_item[]; added: number; updated: number } => {
  const parsed = syllabus_input.parse(raw);
  const items: syllabus_input_item[] = ('topics' in parsed ? parsed.topics : [parsed]).map(item => typeof item === 'string'
    ? { topic: item.trim(), prerequisites: [] }
    : { topic: item.topic.trim(), prerequisites: [...new Set((item.prerequisites || []).map(prereq => prereq.trim()).filter(Boolean))].slice(0, 20) });
  const owner = owner_key(token);
  return with_db(store => {
    const now = Date.now();
    const existing = new Set(read_syllabus(store, owner).map(item => item.topic.trim().toLowerCase()));
    let added = 0, updated = 0;
    store.exec('begin immediate');
    try {
      for (const item of items) {
        const key = item.topic.trim().toLowerCase();
        const found = existing.has(key);
        store.prepare(`insert into learning_syllabus (owner, topic_key, topic, prerequisites, created, updated) values (?, ?, ?, ?, ?, ?)
          on conflict(owner, topic_key) do update set topic = excluded.topic, prerequisites = excluded.prerequisites, updated = excluded.updated`)
          .run(owner, key, item.topic, JSON.stringify(item.prerequisites), now, now);
        if (found) updated += 1; else { added += 1; existing.add(key); }
      }
      store.exec('commit');
    } catch (err) { if (store.isTransaction) store.exec('rollback'); throw err; }
    return { syllabus: read_syllabus(store, owner), added, updated };
  });
};

export const delete_syllabus = (token: string, raw_topic: unknown) => {
  const topic = String(raw_topic ?? '').trim();
  if (!topic) throw new Error('invalid syllabus topic');
  const owner = owner_key(token);
  return with_db(store => {
    const changed = store.prepare('delete from learning_syllabus where owner = ? and topic_key = ?').run(owner, topic.toLowerCase()).changes;
    return { removed: Number(changed) > 0, syllabus: read_syllabus(store, owner) };
  });
};

export const feynman_input = z.object({
  concept: z.string().trim().min(1).max(160),
  explanation: z.string().trim().min(10).max(6000)
}).strict();
const feynman_response_schema = z.object({
  summary: z.string().trim().min(1).max(1200),
  strengths: z.array(z.string().trim().min(1).max(400)).max(5),
  gaps: z.array(z.string().trim().min(1).max(400)).max(5),
  misconceptions: z.array(z.string().trim().min(1).max(400)).max(5),
  missingPrerequisites: z.array(z.string().trim().min(1).max(400)).max(5),
  nextSteps: z.array(z.string().trim().min(1).max(400)).max(5),
  score: z.number().finite().min(0).max(1)
});
const feynman_format = output_format(feynman_response_schema);

export const teach_concept = async (
  token: string,
  raw: unknown,
  options: { ask?: routed_ask; signal?: AbortSignal; env?: Record<string, string | undefined> } = {}
): Promise<{ critique: feynman_critique; context: ReturnType<typeof feynman_context_of> }> => {
  const input = feynman_input.parse(raw);
  const profile = get_profile(token);
  const report = profile.intelligence;
  const context = feynman_context_of(input.concept, report.topics, report.misconceptions, report.prerequisites);
  const env = options.env ?? process.env;
  const ask = options.ask;
  const available = !!ask || provider_state(env).available;
  if (available) {
    try {
      const prompt = feynman_prompt(input.concept, input.explanation, context);
      const call = ask || study_model;
      const validate = (value: string) => {
        try { feynman_response_schema.parse(parse_json_text(value)); return true; } catch { return false; }
      };
      const raw_reply = await call(prompt, input.concept, env, [], feynman_format, options.signal, validate);
      const critique = normalize_ai_critique(input.concept, feynman_response_schema.parse(parse_json_text(raw_reply)));
      if (critique) return { critique, context };
    } catch { /* fall back to deterministic checklist */ }
  }
  return { critique: local_feynman_critique(input.concept, input.explanation, context), context };
};

export const learning_context = async (owner: string, query: string) => {
  const token_profile_keys = with_db(store => {
    const preferences = read_preferences(store, owner);
    const scored = store.prepare('select topic, score, total from learning_events where owner = ? and score is not null and total is not null and total > 0').all(owner);
    const mastery = mastery_of(scored as { topic: string; score: number | null; total: number | null }[]);
    return { preferences, mastery, weakTopics: mastery.filter(item => item.accuracy < 0.7).slice(0, 5) };
  });
  const { preferences, mastery, weakTopics } = token_profile_keys;
  if (!preferences.personalize) return '';
  const strong_topics = mastery.filter(item => item.accuracy >= 0.85 && item.total >= 3)
    .sort((a, b) => b.accuracy - a.accuracy || b.total - a.total).slice(0, 3);
  let recalled = '';
  try { recalled = await recall_memory(owner, query || (preferences.goal || 'learning progress'), 500); } catch {}
  const lines = ['Personal learning profile (LongMemory):'];
  if (preferences.goal) lines.push(`- Goal: ${preferences.goal}`);
  if (preferences.level) lines.push(`- Level: ${preferences.level}`);
  if (preferences.style) lines.push(`- Preferred style: ${preferences.style}`);
  if (preferences.format) lines.push(`- Preferred format: ${preferences.format}`);
  if (weakTopics.length) lines.push(`- Weak topics: ${weakTopics.map(item => `${item.topic} (${Math.round(item.accuracy * 100)}% across ${item.total})`).join(', ')}`);
  if (strong_topics.length) lines.push(`- Demonstrated strengths: ${strong_topics.map(item => `${item.topic} (${Math.round(item.accuracy * 100)}% across ${item.total})`).join(', ')}`);
  if (recalled.trim()) lines.push(`- LongMemory recall: ${recalled.trim().slice(0, 1200)}`);
  lines.push('Adapt the depth, examples and practice to this profile when relevant. Address related weak topics and build on demonstrated strengths. Follow the current request over remembered preferences, and do not repeat private data unnecessarily.');
  return lines.join('\n');
};

// Clearing learning history also drops the owner's notebook progress mappings in the same transaction.
export const clear_learning = async (token: string) => {
  const owner = owner_key(token);
  with_workspace_attached_tx({ learning: { initialize: ensure_learning_schema } }, (db, schemas) => {
    const target = schemas.learning as string;
    db.prepare(`delete from ${target}.learning_events where owner = ?`).run(owner);
    db.prepare(`delete from ${target}.learning_prefs where owner = ?`).run(owner);
    db.prepare(`delete from ${target}.learning_syllabus where owner = ?`).run(owner);
    db.prepare('delete from notebook_progress where owner = ?').run(owner);
  });
  try { await clear_memory(owner); } catch {}
  return true;
};
