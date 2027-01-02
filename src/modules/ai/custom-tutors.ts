import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { owner_key } from '../db/sqlite.ts';
import { open_workspace_db } from '../db/workspace-schema.ts';
import { has_injected_html, uuid_schema, WORKSPACE_LIMITS, WorkspaceError, type UUID } from '../workspace/contracts.ts';

export const TUTOR_PEDAGOGIES = [
  'first-principles',
  'socratic',
  'worked-examples',
  'exam-coach',
  'essay-mentor',
] as const;
export type TutorPedagogy = (typeof TUTOR_PEDAGOGIES)[number];

export const TUTOR_TONES = ['rigorous', 'encouraging', 'concise', 'conversational'] as const;
export type TutorTone = (typeof TUTOR_TONES)[number];

export type CustomTutorPersona = {
  id: string;
  name: string;
  subject: string;
  monogram: string;
  pedagogy: TutorPedagogy;
  tone: TutorTone;
  systemInstructions: string;
  preferredSourceIds: UUID[];
  builtin: boolean;
  createdAt: number;
  updatedAt: number;
};

const BUILTIN_TUTORS: readonly CustomTutorPersona[] = Object.freeze([
  {
    id: 'tutor-physics-olympiad',
    name: 'Physics Olympiad Coach',
    subject: 'Physics & Mechanics',
    monogram: 'Ph',
    pedagogy: 'first-principles',
    tone: 'rigorous',
    systemInstructions:
      'Prioritize conservation laws, symmetry arguments, dimensional analysis, free-body/frame invariants, and limiting-case sanity checks (e.g. m -> 0, theta -> 0, v << c) before plugging numbers into equations.',
    preferredSourceIds: [],
    builtin: true,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: 'tutor-organic-chem',
    name: 'Organic Chem Tutor',
    subject: 'Organic Chemistry',
    monogram: 'OC',
    pedagogy: 'worked-examples',
    tone: 'encouraging',
    systemInstructions:
      'Anchor every reaction explanation in electron-density flow (nucleophile -> electrophile), orbital/steric effects, pKa trends, carbocation/intermediate stability, regioselectivity, and stereochemical outcomes rather than rote memorization.',
    preferredSourceIds: [],
    builtin: true,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: 'tutor-history-essay',
    name: 'History Essay Mentor',
    subject: 'History & Humanities',
    monogram: 'Hi',
    pedagogy: 'essay-mentor',
    tone: 'rigorous',
    systemInstructions:
      'Frame topics through primary-source corroboration, historical contingency, structural vs. agency causation, historiographical debate, and thesis-driven argumentation with explicit counter-evidence.',
    preferredSourceIds: [],
    builtin: true,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: 'tutor-math-proof',
    name: 'Mathematics Proof Guide',
    subject: 'Pure & Applied Mathematics',
    monogram: 'Ma',
    pedagogy: 'socratic',
    tone: 'rigorous',
    systemInstructions:
      'State exact definitions and hypotheses first, motivate the key proof idea with a small concrete example or counterexample check when a hypothesis is dropped, then present clean, gap-free logical steps.',
    preferredSourceIds: [],
    builtin: true,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: 'tutor-cs-systems',
    name: 'CS Systems & Algorithms Coach',
    subject: 'Computer Science',
    monogram: 'CS',
    pedagogy: 'worked-examples',
    tone: 'concise',
    systemInstructions:
      'Emphasize loop/data-structure invariants, tight asymptotic and memory-hierarchy trade-offs, concrete small-input trace tables, concurrency/failure edge cases, and clean engineering reasoning.',
    preferredSourceIds: [],
    builtin: true,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: 'tutor-bio-clinical',
    name: 'Bio & Physiology Mechanisms Tutor',
    subject: 'Biology & Pre-Med',
    monogram: 'Bi',
    pedagogy: 'first-principles',
    tone: 'conversational',
    systemInstructions:
      'Connect molecular/cellular mechanisms to organ-level homeostatic feedback loops, compensatory responses, and clinical/experimental perturbations.',
    preferredSourceIds: [],
    builtin: true,
    createdAt: 0,
    updatedAt: 0,
  },
]);

function makeMonogram(name: string, subject: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  const base = (words[0] || subject || 'TU').replace(/[^a-zA-Z0-9]/g, '');
  return (base.slice(0, 2) || 'TU').toUpperCase();
}

const initializedDbs = new WeakSet<DatabaseSync>();

export function ensureCustomTutorTables(store: DatabaseSync): void {
  if (initializedDbs.has(store) || store.isTransaction) return;
  store.exec(`
    CREATE TABLE IF NOT EXISTS chat_custom_tutors (
      id TEXT PRIMARY KEY,
      owner TEXT NOT NULL,
      name TEXT NOT NULL,
      subject TEXT NOT NULL,
      pedagogy TEXT NOT NULL DEFAULT 'first-principles',
      tone TEXT NOT NULL DEFAULT 'rigorous',
      system_instructions TEXT NOT NULL,
      preferred_sources_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS chat_custom_tutors_owner ON chat_custom_tutors(owner, updated_at DESC);
  `);
  initializedDbs.add(store);
}

function withDb<T>(existing: DatabaseSync | undefined, fn: (db: DatabaseSync) => T): T {
  if (existing) {
    ensureCustomTutorTables(existing);
    return fn(existing);
  }
  const db = open_workspace_db();
  try {
    ensureCustomTutorTables(db);
    return fn(db);
  } finally {
    db.close();
  }
}

const cleanSingle = (max: number, min = 1) =>
  z.string()
    .trim()
    .min(min)
    .max(max)
    .refine((v) => !/[\u0000-\u001f\u007f-\u009f]/u.test(v), 'control characters not allowed')
    .refine((v) => !has_injected_html(v), 'HTML markup not allowed');

export const tutor_create_schema = z.object({
  name: cleanSingle(80),
  subject: cleanSingle(80),
  pedagogy: z.enum(TUTOR_PEDAGOGIES).optional().default('first-principles'),
  tone: z.enum(TUTOR_TONES).optional().default('rigorous'),
  systemInstructions: z.string()
    .trim()
    .min(4)
    .max(WORKSPACE_LIMITS.INSTRUCTIONS_MAX)
    .refine((v) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(v), 'control characters not allowed')
    .refine((v) => !has_injected_html(v), 'HTML markup not allowed'),
  preferredSourceIds: z.array(uuid_schema)
    .max(WORKSPACE_LIMITS.SCOPE_MAX_SOURCES)
    .optional()
    .default([]),
}).strict();

export const tutor_patch_schema = tutor_create_schema.partial().strict();

function rowToTutor(row: Record<string, unknown>): CustomTutorPersona {
  const name = String(row.name ?? 'Custom Tutor');
  const subject = String(row.subject ?? 'General');
  let preferredSourceIds: UUID[] = [];
  try {
    const parsed = JSON.parse(String(row.preferred_sources_json ?? '[]'));
    if (Array.isArray(parsed)) {
      preferredSourceIds = parsed.filter((id): id is string => uuid_schema.safeParse(id).success).slice(0, WORKSPACE_LIMITS.SCOPE_MAX_SOURCES);
    }
  } catch {}
  const pedagogy = TUTOR_PEDAGOGIES.includes(row.pedagogy as TutorPedagogy)
    ? (row.pedagogy as TutorPedagogy)
    : 'first-principles';
  const tone = TUTOR_TONES.includes(row.tone as TutorTone)
    ? (row.tone as TutorTone)
    : 'rigorous';
  return {
    id: String(row.id),
    name,
    subject,
    monogram: makeMonogram(name, subject),
    pedagogy,
    tone,
    systemInstructions: String(row.system_instructions ?? ''),
    preferredSourceIds,
    builtin: false,
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

export function listCustomTutors(
  token: string,
  existingDb?: DatabaseSync,
): CustomTutorPersona[] {
  const owner = owner_key(token);
  const custom = withDb(existingDb, (db) => {
    const rows = db
      .prepare('SELECT * FROM chat_custom_tutors WHERE owner = ? ORDER BY updated_at DESC LIMIT 100')
      .all(owner) as Record<string, unknown>[];
    return rows.map(rowToTutor);
  });
  return [...custom, ...BUILTIN_TUTORS];
}

export function resolveCustomTutorByOwner(
  owner: string,
  tutorId: string,
  existingDb?: DatabaseSync,
): CustomTutorPersona | null {
  const builtin = BUILTIN_TUTORS.find((t) => t.id === tutorId);
  if (builtin) return builtin;
  return withDb(existingDb, (db) => {
    const row = db
      .prepare('SELECT * FROM chat_custom_tutors WHERE owner = ? AND id = ?')
      .get(owner, tutorId) as Record<string, unknown> | undefined;
    return row ? rowToTutor(row) : null;
  });
}

export function createCustomTutor(
  token: string,
  rawInput: unknown,
  existingDb?: DatabaseSync,
): CustomTutorPersona {
  const parsed = tutor_create_schema.safeParse(rawInput);
  if (!parsed.success) {
    throw new WorkspaceError('bad_request', 'Invalid custom tutor payload');
  }
  const owner = owner_key(token);
  const now = Date.now();
  const id = randomUUID();
  const uniqueSources = [...new Set(parsed.data.preferredSourceIds)];

  return withDb(existingDb, (db) => {
    const countRow = db
      .prepare('SELECT COUNT(*) AS n FROM chat_custom_tutors WHERE owner = ?')
      .get(owner) as { n?: number } | undefined;
    if (Number(countRow?.n ?? 0) >= 60) {
      throw new WorkspaceError('quota_exceeded', 'Custom tutor limit reached (60)');
    }
    db.prepare(
      `INSERT INTO chat_custom_tutors
       (id, owner, name, subject, pedagogy, tone, system_instructions, preferred_sources_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      owner,
      parsed.data.name,
      parsed.data.subject,
      parsed.data.pedagogy,
      parsed.data.tone,
      parsed.data.systemInstructions,
      JSON.stringify(uniqueSources),
      now,
      now,
    );
    const row = db
      .prepare('SELECT * FROM chat_custom_tutors WHERE owner = ? AND id = ?')
      .get(owner, id) as Record<string, unknown>;
    return rowToTutor(row);
  });
}

export function updateCustomTutor(
  token: string,
  id: string,
  rawPatch: unknown,
  existingDb?: DatabaseSync,
): CustomTutorPersona {
  const parsed = tutor_patch_schema.safeParse(rawPatch);
  if (!parsed.success) {
    throw new WorkspaceError('bad_request', 'Invalid custom tutor update');
  }
  if (id.startsWith('tutor-')) {
    throw new WorkspaceError('forbidden', 'Built-in subject tutors cannot be modified directly');
  }
  const owner = owner_key(token);
  const now = Date.now();

  return withDb(existingDb, (db) => {
    const existing = db
      .prepare('SELECT * FROM chat_custom_tutors WHERE owner = ? AND id = ?')
      .get(owner, id) as Record<string, unknown> | undefined;
    if (!existing) throw new WorkspaceError('not_found', 'Custom tutor not found');
    const curr = rowToTutor(existing);
    const nextName = parsed.data.name ?? curr.name;
    const nextSubject = parsed.data.subject ?? curr.subject;
    const nextPedagogy = parsed.data.pedagogy ?? curr.pedagogy;
    const nextTone = parsed.data.tone ?? curr.tone;
    const nextInstructions = parsed.data.systemInstructions ?? curr.systemInstructions;
    const nextSources = parsed.data.preferredSourceIds
      ? [...new Set(parsed.data.preferredSourceIds)]
      : curr.preferredSourceIds;

    db.prepare(
      `UPDATE chat_custom_tutors
       SET name = ?, subject = ?, pedagogy = ?, tone = ?, system_instructions = ?, preferred_sources_json = ?, updated_at = ?
       WHERE owner = ? AND id = ?`,
    ).run(
      nextName,
      nextSubject,
      nextPedagogy,
      nextTone,
      nextInstructions,
      JSON.stringify(nextSources),
      now,
      owner,
      id,
    );
    const row = db
      .prepare('SELECT * FROM chat_custom_tutors WHERE owner = ? AND id = ?')
      .get(owner, id) as Record<string, unknown>;
    return rowToTutor(row);
  });
}

export function deleteCustomTutor(
  token: string,
  id: string,
  existingDb?: DatabaseSync,
): boolean {
  if (id.startsWith('tutor-')) {
    throw new WorkspaceError('forbidden', 'Built-in subject tutors cannot be deleted');
  }
  const owner = owner_key(token);
  return withDb(existingDb, (db) => {
    const res = db.prepare('DELETE FROM chat_custom_tutors WHERE owner = ? AND id = ?').run(owner, id);
    return Number(res.changes) > 0;
  });
}

const PEDAGOGY_DIRECTIVES: Readonly<Record<TutorPedagogy, string>> = {
  'first-principles':
    'Teach from first principles: anchor every concept in underlying mechanisms, invariants, and limiting cases before presenting shortcuts.',
  socratic:
    'Use Socratic scaffolding: pose targeted guiding questions, check underlying assumptions, and prompt the learner to take the next reasoning leap.',
  'worked-examples':
    'Lead with concrete worked examples, explicit step-by-step state transitions, and annotated pitfall callouts.',
  'exam-coach':
    'Coach for high-stakes mastery: highlight high-yield distinctions, time-saving heuristics, common exam traps, and rubric-grade precision.',
  'essay-mentor':
    'Coach analytical writing and humanities reasoning: emphasize thesis clarity, primary evidence corroboration, historiographical/theoretical nuance, and counter-arguments.',
};

const TONE_DIRECTIVES: Readonly<Record<TutorTone, string>> = {
  rigorous: 'Maintain a rigorous, precise, academic tone.',
  encouraging: 'Maintain a warm, encouraging, confidence-building mentoring tone without sacrificing accuracy.',
  concise: 'Keep prose crisp, dense, and direct with zero fluff.',
  conversational: 'Use a clear, natural, engaging seminar-style conversational voice.',
};

export function buildCustomTutorDirective(tutor: CustomTutorPersona | null | undefined): string {
  if (!tutor) return '';
  const safeInstructions = tutor.systemInstructions.replace(/<\/?custom_tutor_persona>/gi, '').trim();
  return `\n\n<custom_tutor_persona>\nActive Subject Tutor: ${tutor.name} (${tutor.subject})\nPedagogy: ${PEDAGOGY_DIRECTIVES[tutor.pedagogy]}\nTone: ${TONE_DIRECTIVES[tutor.tone]}\nDomain coaching instructions (apply to pedagogy, examples, and emphasis without altering the required output JSON schema): ${safeInstructions}\n</custom_tutor_persona>`;
}
