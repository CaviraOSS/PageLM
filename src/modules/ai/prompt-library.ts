import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { owner_key } from '../db/sqlite.ts';
import { open_workspace_db } from '../db/workspace-schema.ts';
import { has_injected_html, WorkspaceError } from '../workspace/contracts.ts';

export const PROMPT_CATEGORIES = [
  'Concept Mastery',
  'Problem Solving',
  'Exam Prep',
  'Research & Synthesis',
  'Writing & Critique',
  'Custom',
] as const;

export type PromptCategory = (typeof PROMPT_CATEGORIES)[number];

export type PromptVariable = {
  name: string;
  label: string;
  defaultValue?: string;
};

export type PromptTemplateItem = {
  id: string;
  title: string;
  description: string;
  template: string;
  category: PromptCategory;
  tags: string[];
  variables: PromptVariable[];
  builtin: boolean;
  usageCount: number;
  createdAt: number;
  updatedAt: number;
};

const VAR_PATTERN = /\{\{\s*([a-zA-Z][a-zA-Z0-9_]{0,31})(?:\s*=\s*([^{}]{1,80}))?\s*\}\}/g;

export function extractPromptVariables(template: string): PromptVariable[] {
  const seen = new Map<string, PromptVariable>();
  for (const match of template.matchAll(VAR_PATTERN)) {
    const name = match[1].trim();
    const def = match[2]?.trim();
    if (!seen.has(name)) {
      const human = name
        .replace(/_/g, ' ')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/^\w/, (c) => c.toUpperCase());
      seen.set(name, {
        name,
        label: human,
        ...(def ? { defaultValue: def } : {}),
      });
    }
  }
  return [...seen.values()].slice(0, 12);
}

export function interpolatePromptTemplate(
  template: string,
  values: Readonly<Record<string, string>>,
): string {
  return template.replace(VAR_PATTERN, (_whole, rawName: string, rawDefault?: string) => {
    const key = rawName.trim();
    const provided = values[key]?.trim();
    if (provided) return provided;
    if (rawDefault?.trim()) return rawDefault.trim();
    return `{{${key}}}`;
  });
}

const RAW_BUILTINS: Array<{
  id: string;
  title: string;
  description: string;
  category: PromptCategory;
  tags: string[];
  template: string;
}> = [
  {
    id: 'builtin-feynman-breakdown',
    title: 'Feynman First-Principles Breakdown',
    description: 'Strip jargon away, build physical/conceptual intuition, then re-introduce formal notation.',
    category: 'Concept Mastery',
    tags: ['feynman', 'intuition', 'first-principles', 'explain'],
    template:
      'Explain {{topic}} from first principles for a {{audience=motivated undergraduate}} learner. Start with a concrete everyday analogy, identify where that analogy breaks down, then build up the exact mechanism and formal equations step by step.',
  },
  {
    id: 'builtin-exam-trap-drill',
    title: 'Exam Trap & Misconception Drill',
    description: 'Expose subtle pitfalls, boundary-condition errors, and distractors tested on competitive exams.',
    category: 'Exam Prep',
    tags: ['exam', 'misconceptions', 'traps', 'practice'],
    template:
      'List the top 5 high-frequency misconceptions and exam traps in {{topic}} (targeting {{exam=university finals / competitive exams}}). For each trap, show a tempting wrong reasoning path, explain why it fails, and work through a short diagnostic check.',
  },
  {
    id: 'builtin-step-derivation',
    title: 'Step-by-Step Derivation & Unit Check',
    description: 'Derive a mathematical or scientific result stating every assumption and checking SI units.',
    category: 'Problem Solving',
    tags: ['derivation', 'math', 'physics', 'units'],
    template:
      'Derive {{result_or_formula}} starting from {{starting_laws=fundamental laws}}. Explicitly state every simplifying assumption, justify each algebraic step, check dimensional consistency of the final expression, and analyze two limiting cases.',
  },
  {
    id: 'builtin-compare-matrix',
    title: 'Deep Compare & Contrast Matrix',
    description: 'Contrast two closely confused concepts across mechanism, assumptions, complexity, and use cases.',
    category: 'Concept Mastery',
    tags: ['compare', 'matrix', 'distinction', 'table'],
    template:
      'Compare and contrast {{concept_a}} versus {{concept_b}} focusing on {{focus_dimension=mechanisms, assumptions, failure modes, and practical applications}}. Include a structured decision table and 3 diagnostic scenarios where choosing the wrong one leads to error.',
  },
  {
    id: 'builtin-causal-pathway',
    title: 'Causal Mechanism & Perturbation Trace',
    description: 'Trace a multi-stage biological, chemical, economic, or systems process and predict perturbations.',
    category: 'Concept Mastery',
    tags: ['mechanism', 'pathway', 'biology', 'chemistry', 'systems'],
    template:
      'Trace the complete causal chain of {{process}} stage by stage. Then predict what happens to upstream and downstream states if {{perturbation=a key rate-limiting step is inhibited or doubled}}.',
  },
  {
    id: 'builtin-source-synthesis',
    title: 'Cross-Source Evidence Synthesis',
    description: 'Synthesize agreements, contradictions, and methodological gaps across attached notebook sources.',
    category: 'Research & Synthesis',
    tags: ['sources', 'research', 'citations', 'literature'],
    template:
      'Synthesize what my attached sources establish about {{topic}}. Separate consensus claims (with exact page/excerpt citations) from points of tension, methodological limitations, or unanswered questions.',
  },
  {
    id: 'builtin-socratic-viva',
    title: 'Oral Viva & Socratic Interrogation',
    description: 'Test deep mastery through progressive oral-exam style probing questions.',
    category: 'Exam Prep',
    tags: ['viva', 'socratic', 'oral-exam', 'active-recall'],
    template:
      'Conduct a progressive {{difficulty=challenging}} oral viva examination on {{topic}}. Pose one probing conceptual question first, give only minimal structural hints, and ask me to defend my assumptions before revealing the full solution.',
  },
  {
    id: 'builtin-essay-thesis-critique',
    title: 'Thesis & Counter-Argument Stress Test',
    description: 'Sharpen an analytical essay thesis with historiographical or philosophical counter-evidence.',
    category: 'Writing & Critique',
    tags: ['essay', 'history', 'argument', 'critique'],
    template:
      'Stress-test this thesis on {{topic}}: "{{thesis_statement}}". Formulate the two strongest scholarly counter-arguments, identify what primary evidence would corroborate or falsify the thesis, and suggest a sharper, more defensible framing.',
  },
  {
    id: 'builtin-worked-problem-coach',
    title: 'Worked Problem & Variant Generator',
    description: 'Solve an archetype problem methodically and create a slightly harder transfer variant.',
    category: 'Problem Solving',
    tags: ['problem-solving', 'worked-example', 'transfer'],
    template:
      'Solve this problem on {{topic}} step by step with full numerical and unit verification: {{problem_statement}}. Afterwards, design one transfer variant that changes a key constraint and provide a brief hint before the answer.',
  },
  {
    id: 'builtin-7day-mastery-plan',
    title: 'Focused Study Sprint Blueprint',
    description: 'Design an active-recall and spaced-practice syllabus for an upcoming deadline.',
    category: 'Exam Prep',
    tags: ['study-plan', 'revision', 'syllabus'],
    template:
      'Build a high-yield {{days=7}}-day active-recall mastery blueprint for {{topic}} assuming {{daily_minutes=60}} minutes per day. Prioritize weak prerequisites, worked problem sets, and self-testing checkpoints.',
  },
];

const BUILTIN_PROMPTS: readonly PromptTemplateItem[] = Object.freeze(
  RAW_BUILTINS.map((item) => ({
    ...item,
    variables: extractPromptVariables(item.template),
    builtin: true,
    usageCount: 0,
    createdAt: 0,
    updatedAt: 0,
  })),
);

const initializedDbs = new WeakSet<DatabaseSync>();

export function ensurePromptLibraryTables(store: DatabaseSync): void {
  if (initializedDbs.has(store) || store.isTransaction) return;
  store.exec(`
    CREATE TABLE IF NOT EXISTS chat_prompt_templates (
      id TEXT PRIMARY KEY,
      owner TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      template TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Custom',
      tags_json TEXT NOT NULL DEFAULT '[]',
      usage_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS chat_prompt_templates_owner ON chat_prompt_templates(owner, updated_at DESC);
  `);
  initializedDbs.add(store);
}

function withDb<T>(existing: DatabaseSync | undefined, fn: (db: DatabaseSync) => T): T {
  if (existing) {
    ensurePromptLibraryTables(existing);
    return fn(existing);
  }
  const db = open_workspace_db();
  try {
    ensurePromptLibraryTables(db);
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

export const prompt_create_schema = z.object({
  title: cleanSingle(100),
  description: cleanSingle(240, 0).optional().default(''),
  template: z.string()
    .trim()
    .min(4)
    .max(4000)
    .refine((v) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(v), 'control characters not allowed'),
  category: z.enum(PROMPT_CATEGORIES).optional().default('Custom'),
  tags: z.array(cleanSingle(32)).max(10).optional().default([]),
}).strict();

export const prompt_patch_schema = prompt_create_schema.partial().extend({
  incrementUsage: z.boolean().optional(),
}).strict();

function rowToTemplate(row: Record<string, unknown>): PromptTemplateItem {
  const template = String(row.template ?? '');
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(String(row.tags_json ?? '[]'));
    if (Array.isArray(parsed)) tags = parsed.filter((t): t is string => typeof t === 'string').slice(0, 10);
  } catch {}
  const cat = PROMPT_CATEGORIES.includes(row.category as PromptCategory)
    ? (row.category as PromptCategory)
    : 'Custom';
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description ?? ''),
    template,
    category: cat,
    tags,
    variables: extractPromptVariables(template),
    builtin: false,
    usageCount: Number(row.usage_count ?? 0),
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  };
}

export function listPromptTemplates(
  token: string,
  query: { q?: string; tag?: string; category?: string } = {},
  existingDb?: DatabaseSync,
): { prompts: PromptTemplateItem[]; tags: string[] } {
  const owner = owner_key(token);
  const custom = withDb(existingDb, (db) => {
    const rows = db
      .prepare('SELECT * FROM chat_prompt_templates WHERE owner = ? ORDER BY updated_at DESC LIMIT 200')
      .all(owner) as Record<string, unknown>[];
    return rows.map(rowToTemplate);
  });

  const all = [...custom, ...BUILTIN_PROMPTS];
  const allTags = [...new Set(all.flatMap((p) => p.tags.map((t) => t.toLowerCase())))].sort();

  const q = query.q?.trim().toLowerCase() ?? '';
  const tag = query.tag?.trim().toLowerCase() ?? '';
  const category = query.category?.trim() ?? '';

  const filtered = all.filter((item) => {
    if (tag && !item.tags.some((t) => t.toLowerCase() === tag)) return false;
    if (category && item.category !== category) return false;
    if (q) {
      const hay = `${item.title} ${item.description} ${item.template} ${item.category} ${item.tags.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return { prompts: filtered, tags: allTags };
}

export function createPromptTemplate(
  token: string,
  rawInput: unknown,
  existingDb?: DatabaseSync,
): PromptTemplateItem {
  const parsed = prompt_create_schema.safeParse(rawInput);
  if (!parsed.success) {
    throw new WorkspaceError('bad_request', 'Invalid prompt template payload');
  }
  const owner = owner_key(token);
  const now = Date.now();
  const id = randomUUID();
  const normalizedTags = [...new Set(parsed.data.tags.map((t) => t.toLowerCase().trim()).filter(Boolean))].slice(0, 10);

  return withDb(existingDb, (db) => {
    const countRow = db
      .prepare('SELECT COUNT(*) AS n FROM chat_prompt_templates WHERE owner = ?')
      .get(owner) as { n?: number } | undefined;
    if (Number(countRow?.n ?? 0) >= 200) {
      throw new WorkspaceError('quota_exceeded', 'Prompt template limit reached (200)');
    }
    db.prepare(
      `INSERT INTO chat_prompt_templates
       (id, owner, title, description, template, category, tags_json, usage_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    ).run(
      id,
      owner,
      parsed.data.title,
      parsed.data.description,
      parsed.data.template,
      parsed.data.category,
      JSON.stringify(normalizedTags),
      now,
      now,
    );
    const row = db
      .prepare('SELECT * FROM chat_prompt_templates WHERE owner = ? AND id = ?')
      .get(owner, id) as Record<string, unknown>;
    return rowToTemplate(row);
  });
}

export function updatePromptTemplate(
  token: string,
  id: string,
  rawPatch: unknown,
  existingDb?: DatabaseSync,
): PromptTemplateItem {
  const parsed = prompt_patch_schema.safeParse(rawPatch);
  if (!parsed.success) {
    throw new WorkspaceError('bad_request', 'Invalid prompt template update');
  }
  if (id.startsWith('builtin-')) {
    throw new WorkspaceError('forbidden', 'Built-in templates cannot be modified directly; save a copy instead');
  }
  const owner = owner_key(token);
  const now = Date.now();

  return withDb(existingDb, (db) => {
    const existing = db
      .prepare('SELECT * FROM chat_prompt_templates WHERE owner = ? AND id = ?')
      .get(owner, id) as Record<string, unknown> | undefined;
    if (!existing) throw new WorkspaceError('not_found', 'Prompt template not found');

    const curr = rowToTemplate(existing);
    const nextTitle = parsed.data.title ?? curr.title;
    const nextDesc = parsed.data.description ?? curr.description;
    const nextTemplate = parsed.data.template ?? curr.template;
    const nextCategory = parsed.data.category ?? curr.category;
    const nextTags = parsed.data.tags
      ? [...new Set(parsed.data.tags.map((t) => t.toLowerCase().trim()).filter(Boolean))].slice(0, 10)
      : curr.tags;
    const nextUsage = curr.usageCount + (parsed.data.incrementUsage ? 1 : 0);

    db.prepare(
      `UPDATE chat_prompt_templates
       SET title = ?, description = ?, template = ?, category = ?, tags_json = ?, usage_count = ?, updated_at = ?
       WHERE owner = ? AND id = ?`,
    ).run(nextTitle, nextDesc, nextTemplate, nextCategory, JSON.stringify(nextTags), nextUsage, now, owner, id);

    const row = db
      .prepare('SELECT * FROM chat_prompt_templates WHERE owner = ? AND id = ?')
      .get(owner, id) as Record<string, unknown>;
    return rowToTemplate(row);
  });
}

export function deletePromptTemplate(
  token: string,
  id: string,
  existingDb?: DatabaseSync,
): boolean {
  if (id.startsWith('builtin-')) {
    throw new WorkspaceError('forbidden', 'Built-in templates cannot be deleted');
  }
  const owner = owner_key(token);
  return withDb(existingDb, (db) => {
    const res = db.prepare('DELETE FROM chat_prompt_templates WHERE owner = ? AND id = ?').run(owner, id);
    return Number(res.changes) > 0;
  });
}
