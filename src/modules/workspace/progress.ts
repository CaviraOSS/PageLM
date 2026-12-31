import type { DatabaseSync } from 'node:sqlite';
import { activity_summary, ensure_learning_schema, mastery_of, record_event, type learning_activity, type mastery_entry } from '../ai/learning.ts';
import { assert_owner, require_owned_notebook, with_workspace_attached_tx } from './db.ts';
import { WorkspaceError, type Notebook, type UUID } from './contracts.ts';

export type ProgressEvent = {
  id: string;
  kind: string;
  topic: string;
  score: number | null;
  total: number | null;
  detail: string | null;
  created: number;
};

export type NotebookProgress = {
  notebook: Notebook;
  events: number;
  scored: { correct: number; total: number; accuracy: number; attempts: number };
  byKind: Record<string, number>;
  mastery: mastery_entry[];
  activity: learning_activity;
  recent: ProgressEvent[];
  chats: number;
  sources: number;
};

export type LearningEventInput = Record<string, unknown>;

const RECENT_LIMIT = 20;
const empty_activity = (goal: number): learning_activity => ({
  today: 0, goal, streak: 0, best_streak: 0,
  days: Array.from({ length: 14 }, (_, index) => {
    const date = new Date(Date.now() - (13 - index) * 86400000).toISOString().slice(0, 10);
    return { date, count: 0 };
  }),
});

const map_event = (row: Record<string, unknown>): ProgressEvent => ({
  id: String(row.id),
  kind: String(row.kind),
  topic: String(row.topic),
  score: row.score === null || row.score === undefined ? null : Number(row.score),
  total: row.total === null || row.total === undefined ? null : Number(row.total),
  detail: row.detail === null || row.detail === undefined || !row.detail ? null : String(row.detail),
  created: Number(row.created),
});

// Notebook progress aggregates the owner's learning events mapped to the notebook. The default notebook
// also inherits legacy/unmapped events so no history disappears; nothing is synthesized or copied.
export const notebook_progress_in_tx = (db: DatabaseSync, owner: string, notebookId: UUID, now = Date.now()): NotebookProgress => {
  if (!db.isTransaction) throw new Error('notebook_progress_in_tx requires an active transaction');
  const safeOwner = assert_owner(owner);
  const notebook = require_owned_notebook(db, safeOwner, notebookId);
  const goalRow = db.prepare('SELECT daily_goal FROM learning_store.learning_prefs WHERE owner = ?').get(safeOwner);
  const goal = Math.max(1, Math.min(500, Number(goalRow?.daily_goal || 20)));
  const rows = db.prepare(
    `SELECT e.id AS id, e.kind AS kind, e.topic AS topic, e.score AS score, e.total AS total, e.detail AS detail, e.created AS created
     FROM learning_store.learning_events e
     WHERE e.owner = ? AND (
       EXISTS (SELECT 1 FROM main.notebook_progress p WHERE p.owner = e.owner AND p.event_id = e.id AND p.notebook_id = ?)
       OR (? = 1 AND NOT EXISTS (SELECT 1 FROM main.notebook_progress p WHERE p.owner = e.owner AND p.event_id = e.id))
     ) ORDER BY e.created DESC, e.id DESC`
  ).all(safeOwner, notebookId, notebook.isDefault ? 1 : 0);
  const events = rows.map(map_event);
  const scored = mastery_of(events);
  const correct = scored.reduce((sum, item) => sum + item.correct, 0);
  const total = scored.reduce((sum, item) => sum + item.total, 0);
  const attempts = scored.reduce((sum, item) => sum + item.attempts, 0);
  const byKind: Record<string, number> = {};
  for (const event of events) byKind[event.kind] = (byKind[event.kind] || 0) + 1;
  const chats = Number(db.prepare('SELECT COUNT(*) AS n FROM notebook_chats WHERE owner = ? AND notebook_id = ?').get(safeOwner, notebookId)?.n ?? 0);
  const sources = Number(
    db.prepare(
      `SELECT COUNT(*) AS n FROM notebook_sources ns JOIN library_sources s ON s.owner = ns.owner AND s.id = ns.source_id
       WHERE ns.owner = ? AND ns.notebook_id = ? AND s.state <> 'deleted'`
    ).get(safeOwner, notebookId)?.n ?? 0
  );
  return {
    notebook,
    events: events.length,
    scored: { correct, total, accuracy: total > 0 ? correct / total : 0, attempts },
    byKind,
    mastery: scored,
    activity: events.length ? activity_summary(events, goal, now) : empty_activity(goal),
    recent: events.slice(0, RECENT_LIMIT),
    chats,
    sources,
  };
};

export const get_notebook_progress = (owner: string, notebookId: UUID, now = Date.now()): NotebookProgress => {
  const safeOwner = assert_owner(owner);
  return with_workspace_attached_tx(
    { learning: { initialize: ensure_learning_schema } },
    db => notebook_progress_in_tx(db, safeOwner, notebookId, now)
  );
};

// Records a learning event into a specific active notebook; the event and its mapping commit atomically.
export const record_scoped_event = async (
  token: string,
  raw: unknown,
  options: { notebookId: UUID; eventId?: UUID }
): Promise<unknown> => {
  if (!options.notebookId) throw new WorkspaceError('bad_request', 'notebookId is required for a scoped learning event');
  return record_event(token, raw, { notebookId: options.notebookId, eventId: options.eventId });
};
