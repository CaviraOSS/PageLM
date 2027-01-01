import { randomUUID } from 'node:crypto';
import { open_ecosystem_db } from './db.ts';
import { invoke_tool } from './tools.ts';
import { get_source_record } from '../workspace/sources.ts';
import { get_source_version } from '../workspace/source-store.ts';
import { planner_db } from '../planner/index.ts';
import { import_cards } from '../study/flashcards.ts';
import { makeBlockId } from '../study/smartnotes-blocks.ts';
import { upsertSmartNotesDocument } from '../study/smartnotes-store.ts';
import { execute_text } from '../providers/engine.ts';
import { RouteError } from '../providers/routing.ts';
import { sanitize_error_text } from '../providers/crypto.ts';
import { TASK_CATEGORIES, type task_category } from '../providers/policy.ts';

export type env = Record<string, string | undefined>;

export const WORKFLOW_NODE_TYPES = ['ingest_source', 'extract_concepts', 'generate_smartnotes', 'create_flashcards', 'schedule_planner', 'model', 'template', 'tool'] as const;
export type workflow_node_type = typeof WORKFLOW_NODE_TYPES[number];

export type workflow_node = {
  id: string;
  type: workflow_node_type;
  label: string;
  x: number;
  y: number;
  config: Record<string, unknown>;
};

export type workflow_edge = { id: string; from: string; to: string };

export type workflow_definition = {
  id: string;
  name: string;
  description: string;
  nodes: workflow_node[];
  edges: workflow_edge[];
  created_at: number;
  updated_at: number;
};

export type workflow_node_state = {
  node_id: string;
  type: string;
  label: string;
  status: 'ok' | 'failed' | 'skipped';
  started_at: number;
  finished_at: number;
  duration_ms: number;
  output: Record<string, unknown> | null;
  error: string | null;
};

export type workflow_run = {
  id: string;
  workflow_id: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  input: Record<string, unknown>;
  node_states: workflow_node_state[];
  output: Record<string, unknown> | null;
  error: string | null;
  started_at: number;
  finished_at: number | null;
};

export class WorkflowError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'WorkflowError';
  }
}

const CONTROL = /[\u0000-\u001f\u007f]/;
const NODE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$/;

const parse_json = <T>(raw: unknown, fallback: T): T => {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
};

const clean_text = (value: unknown, max: number, fallback = ''): string => {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max || CONTROL.test(trimmed)) return fallback;
  return trimmed;
};

const clean_config = (raw: unknown): Record<string, unknown> => {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new WorkflowError('node config must be an object');
  let serialized: string;
  try { serialized = JSON.stringify(raw); } catch { throw new WorkflowError('node config must be JSON serializable'); }
  if (serialized.length > 16_000) throw new WorkflowError('node config is too large');
  return JSON.parse(serialized) as Record<string, unknown>;
};

const normalize_nodes = (raw: unknown): workflow_node[] => {
  if (!Array.isArray(raw)) throw new WorkflowError('nodes must be an array');
  if (raw.length > 30) throw new WorkflowError('workflow supports at most 30 nodes');
  const seen = new Set<string>();
  return raw.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new WorkflowError(`invalid node at index ${index}`);
    const row = item as Record<string, unknown>;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    if (!NODE_ID.test(id)) throw new WorkflowError('invalid node id');
    if (seen.has(id)) throw new WorkflowError(`duplicate node id: ${id}`);
    seen.add(id);
    const type = String(row.type || '');
    if (!(WORKFLOW_NODE_TYPES as readonly string[]).includes(type)) throw new WorkflowError(`unsupported node type: ${type}`);
    const label = clean_text(row.label, 80) || type;
    const x = Number.isFinite(Number(row.x)) ? Math.max(0, Math.min(4000, Number(row.x))) : 60 + (index % 5) * 260;
    const y = Number.isFinite(Number(row.y)) ? Math.max(0, Math.min(4000, Number(row.y))) : 120 + Math.floor(index / 5) * 180;
    return { id, type: type as workflow_node_type, label, x: Math.round(x), y: Math.round(y), config: clean_config(row.config) };
  });
};

const normalize_edges = (raw: unknown, nodes: workflow_node[]): workflow_edge[] => {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new WorkflowError('edges must be an array');
  if (raw.length > 60) throw new WorkflowError('workflow supports at most 60 edges');
  const ids = new Set(nodes.map(node => node.id));
  const seen = new Set<string>();
  const edges: workflow_edge[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new WorkflowError('invalid edge');
    const row = item as Record<string, unknown>;
    const from = typeof row.from === 'string' ? row.from.trim() : '';
    const to = typeof row.to === 'string' ? row.to.trim() : '';
    if (!ids.has(from) || !ids.has(to)) throw new WorkflowError('edge references an unknown node');
    if (from === to) throw new WorkflowError('self-referencing edges are not allowed');
    const key = `${from}->${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({ id: typeof row.id === 'string' && row.id.trim() ? row.id.trim().slice(0, 60) : `${from}-${to}`, from, to });
  }
  return edges;
};

const topological_order = (nodes: workflow_node[], edges: workflow_edge[]): workflow_node[] => {
  const indegree = new Map<string, number>(nodes.map(node => [node.id, 0]));
  const outgoing = new Map<string, string[]>(nodes.map(node => [node.id, []]));
  for (const edge of edges) {
    indegree.set(edge.to, (indegree.get(edge.to) || 0) + 1);
    outgoing.get(edge.from)!.push(edge.to);
  }
  const orderIndex = new Map(nodes.map((node, index) => [node.id, index]));
  const ready = nodes.filter(node => (indegree.get(node.id) || 0) === 0).sort((a, b) => (orderIndex.get(a.id) || 0) - (orderIndex.get(b.id) || 0));
  const ordered: workflow_node[] = [];
  const byId = new Map(nodes.map(node => [node.id, node]));
  while (ready.length) {
    const node = ready.shift()!;
    ordered.push(node);
    for (const nextId of outgoing.get(node.id) || []) {
      const nextDegree = (indegree.get(nextId) || 0) - 1;
      indegree.set(nextId, nextDegree);
      if (nextDegree === 0) {
        const next = byId.get(nextId)!;
        ready.push(next);
        ready.sort((a, b) => (orderIndex.get(a.id) || 0) - (orderIndex.get(b.id) || 0));
      }
    }
  }
  if (ordered.length !== nodes.length) throw new WorkflowError('workflow graph must be acyclic');
  return ordered;
};

const validate_definition = (input: Record<string, unknown>) => {
  const name = clean_text(input.name, 120, '');
  if (!name) throw new WorkflowError('workflow name is required');
  const description = clean_text(input.description, 600, '');
  const nodes = normalize_nodes(input.nodes);
  if (!nodes.length) throw new WorkflowError('workflow needs at least one node');
  const edges = normalize_edges(input.edges, nodes);
  topological_order(nodes, edges);
  return { name, description, nodes, edges };
};

const map_workflow = (row: Record<string, unknown>): workflow_definition => ({
  id: String(row.id),
  name: String(row.name),
  description: String(row.description || ''),
  nodes: parse_json<workflow_node[]>(row.nodes_json, []),
  edges: parse_json<workflow_edge[]>(row.edges_json, []),
  created_at: Number(row.created_at || 0),
  updated_at: Number(row.updated_at || 0)
});

export const workflow_templates = () => [
  {
    id: 'study-pipeline',
    name: 'Source → SmartNotes → Flashcards → Planner',
    description: 'Ingest a source or topic, extract key concepts, build a SmartNotes document, create a flashcard deck, and schedule a review task.',
    nodes: [
      { id: 'source', type: 'ingest_source', label: 'Ingest Source', x: 40, y: 180, config: { title: '' } },
      { id: 'concepts', type: 'extract_concepts', label: 'Extract Concepts', x: 300, y: 180, config: { mode: 'auto' } },
      { id: 'notes', type: 'generate_smartnotes', label: 'Generate SmartNotes', x: 560, y: 180, config: { mode: 'auto' } },
      { id: 'cards', type: 'create_flashcards', label: 'Create Flashcards', x: 820, y: 180, config: { count: 6, mode: 'auto' } },
      { id: 'planner', type: 'schedule_planner', label: 'Schedule Planner', x: 1080, y: 180, config: { due_days: 1, est_mins: 45, priority: 3 } }
    ] as workflow_node[],
    edges: [
      { id: 'source-concepts', from: 'source', to: 'concepts' },
      { id: 'concepts-notes', from: 'concepts', to: 'notes' },
      { id: 'notes-cards', from: 'notes', to: 'cards' },
      { id: 'cards-planner', from: 'cards', to: 'planner' }
    ] as workflow_edge[]
  },
  {
    id: 'quick-revision',
    name: 'Quick Revision Pack',
    description: 'Extract concepts, generate a revision note, and schedule a planner reminder.',
    nodes: [
      { id: 'source', type: 'ingest_source', label: 'Ingest Source', x: 40, y: 160, config: {} },
      { id: 'concepts', type: 'extract_concepts', label: 'Extract Concepts', x: 300, y: 160, config: { mode: 'auto' } },
      { id: 'notes', type: 'generate_smartnotes', label: 'Revision Note', x: 560, y: 160, config: { mode: 'auto' } },
      { id: 'planner', type: 'schedule_planner', label: 'Schedule Review', x: 820, y: 160, config: { due_days: 2, est_mins: 30, priority: 4 } }
    ] as workflow_node[],
    edges: [
      { id: 'source-concepts', from: 'source', to: 'concepts' },
      { id: 'concepts-notes', from: 'concepts', to: 'notes' },
      { id: 'notes-planner', from: 'notes', to: 'planner' }
    ] as workflow_edge[]
  }
];

export const list_workflows = (owner: string, env: env = process.env) => {
  const db = open_ecosystem_db(env);
  try {
    const rows = db.prepare('select * from workflows where owner = ? order by updated_at desc').all(owner.slice(0, 128)) as Array<Record<string, unknown>>;
    return rows.map(row => {
      const workflow = map_workflow(row);
      const lastRun = db.prepare('select id, status, started_at, finished_at from workflow_runs where owner = ? and workflow_id = ? order by started_at desc limit 1').get(owner.slice(0, 128), workflow.id) as Record<string, unknown> | undefined;
      return {
        ...workflow,
        node_count: workflow.nodes.length,
        edge_count: workflow.edges.length,
        last_run: lastRun ? { id: String(lastRun.id), status: String(lastRun.status), started_at: Number(lastRun.started_at), finished_at: lastRun.finished_at ? Number(lastRun.finished_at) : null } : null
      };
    });
  } finally {
    db.close();
  }
};

export const get_workflow = (id: string, owner: string, env: env = process.env) => {
  const db = open_ecosystem_db(env);
  try {
    const row = db.prepare('select * from workflows where owner = ? and id = ?').get(owner.slice(0, 128), id) as Record<string, unknown> | undefined;
    return row ? map_workflow(row) : null;
  } finally {
    db.close();
  }
};

export const create_workflow = (owner: string, input: Record<string, unknown>, env: env = process.env): workflow_definition => {
  const validated = validate_definition(input);
  const id = randomUUID();
  const now = Date.now();
  const db = open_ecosystem_db(env);
  try {
    const count = Number((db.prepare('select count(*) as n from workflows where owner = ?').get(owner.slice(0, 128)) as Record<string, unknown>).n || 0);
    if (count >= 100) throw new WorkflowError('workflow limit reached', 409);
    db.prepare('insert into workflows (id, owner, name, description, nodes_json, edges_json, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, owner.slice(0, 128), validated.name, validated.description, JSON.stringify(validated.nodes), JSON.stringify(validated.edges), now, now);
    const row = db.prepare('select * from workflows where id = ?').get(id) as Record<string, unknown>;
    return map_workflow(row);
  } finally {
    db.close();
  }
};

export const update_workflow = (id: string, owner: string, input: Record<string, unknown>, env: env = process.env): workflow_definition => {
  const existing = get_workflow(id, owner, env);
  if (!existing) throw new WorkflowError('workflow not found', 404);
  const merged = validate_definition({
    name: input.name ?? existing.name,
    description: input.description ?? existing.description,
    nodes: input.nodes ?? existing.nodes,
    edges: input.edges ?? existing.edges
  });
  const now = Date.now();
  const db = open_ecosystem_db(env);
  try {
    db.prepare('update workflows set name = ?, description = ?, nodes_json = ?, edges_json = ?, updated_at = ? where id = ? and owner = ?')
      .run(merged.name, merged.description, JSON.stringify(merged.nodes), JSON.stringify(merged.edges), now, id, owner.slice(0, 128));
    const row = db.prepare('select * from workflows where id = ?').get(id) as Record<string, unknown>;
    return map_workflow(row);
  } finally {
    db.close();
  }
};

export const delete_workflow = (id: string, owner: string, env: env = process.env) => {
  const db = open_ecosystem_db(env);
  try {
    const result = db.prepare('delete from workflows where id = ? and owner = ?').run(id, owner.slice(0, 128));
    if (!Number(result.changes || 0)) throw new WorkflowError('workflow not found', 404);
    db.prepare('delete from workflow_runs where workflow_id = ? and owner = ?').run(id, owner.slice(0, 128));
    return { deleted: true, id };
  } finally {
    db.close();
  }
};

const map_run = (row: Record<string, unknown>): workflow_run => ({
  id: String(row.id),
  workflow_id: String(row.workflow_id),
  status: String(row.status) as workflow_run['status'],
  input: parse_json<Record<string, unknown>>(row.input_json, {}),
  node_states: parse_json<workflow_node_state[]>(row.node_states_json, []),
  output: parse_json<Record<string, unknown> | null>(row.output_json, null),
  error: row.error ? String(row.error) : null,
  started_at: Number(row.started_at || 0),
  finished_at: row.finished_at ? Number(row.finished_at) : null
});

export const list_workflow_runs = (workflowId: string, owner: string, env: env = process.env, limit = 20): workflow_run[] => {
  const db = open_ecosystem_db(env);
  try {
    return (db.prepare('select * from workflow_runs where owner = ? and workflow_id = ? order by started_at desc limit ?').all(owner.slice(0, 128), workflowId, Math.max(1, Math.min(50, limit))) as Array<Record<string, unknown>>).map(map_run);
  } finally {
    db.close();
  }
};

const truncate_string = (value: string, max = 2500) => value.length > max ? `${value.slice(0, max)}…` : value;

const summarize = (value: unknown, depth = 0): unknown => {
  if (typeof value === 'string') return truncate_string(value);
  if (value === null || value === undefined || typeof value === 'number' || typeof value === 'boolean') return value ?? null;
  if (depth > 3) return '[truncated]';
  if (Array.isArray(value)) return value.slice(0, 20).map(item => summarize(item, depth + 1));
  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>).slice(0, 40)) result[key] = summarize(item, depth + 1);
    return result;
  }
  return String(value);
};

const parse_model_json = (raw: string): unknown => {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
  try { return JSON.parse(cleaned); } catch {}
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { return JSON.parse(cleaned.slice(start, end + 1)); } catch {}
  }
  return null;
};

const STOPWORDS = new Set(['this', 'that', 'with', 'from', 'have', 'will', 'were', 'they', 'them', 'their', 'there', 'these', 'those', 'which', 'where', 'when', 'what', 'while', 'about', 'above', 'below', 'into', 'over', 'under', 'between', 'through', 'during', 'before', 'after', 'then', 'than', 'also', 'more', 'most', 'some', 'such', 'only', 'just', 'like', 'each', 'other', 'into', 'your', 'used', 'using', 'been', 'being', 'because', 'should', 'could', 'would', 'very', 'much', 'many', 'make', 'made', 'does', 'done', 'here', 'into', 'upon', 'within', 'without', 'across', 'against', 'however', 'therefore', 'thus', 'than', 'that']);

const deterministic_concepts = (text: string): string[] => {
  const counts = new Map<string, number>();
  const words = text.replace(/[^A-Za-z0-9\s-]/g, ' ').split(/\s+/).filter(word => word.length >= 4 && word.length <= 40);
  for (const raw of words) {
    const word = raw.toLowerCase();
    if (STOPWORDS.has(word) || /^\d+$/.test(word)) continue;
    counts.set(word, (counts.get(word) || 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8).map(([word]) => word.charAt(0).toUpperCase() + word.slice(1));
  if (top.length) return top;
  const fallback = text.split(/[.\n]+/).map(part => part.trim()).filter(Boolean).slice(0, 5).map(part => part.slice(0, 60));
  return fallback.length ? fallback : ['Core concepts'];
};

const collect_context = (upstream: Record<string, Record<string, unknown>>, input: Record<string, unknown>): { text: string; concepts: string[]; title: string } => {
  const parts: string[] = [];
  const concepts: string[] = [];
  let title = typeof input.title === 'string' ? input.title : typeof input.topic === 'string' ? input.topic : '';
  for (const output of Object.values(upstream)) {
    if (typeof output.text === 'string' && output.text.trim()) parts.push(output.text);
    if (typeof output.markdown === 'string' && output.markdown.trim()) parts.push(output.markdown);
    if (typeof output.summary === 'string' && output.summary.trim()) parts.push(output.summary);
    if (Array.isArray(output.concepts)) for (const concept of output.concepts) if (typeof concept === 'string') concepts.push(concept);
    if (!title && typeof output.title === 'string') title = output.title;
  }
  if (!parts.length && typeof input.text === 'string') parts.push(input.text);
  if (!parts.length && typeof input.topic === 'string') parts.push(input.topic);
  return { text: parts.join('\n\n').slice(0, 30_000), concepts: [...new Set(concepts)].slice(0, 20), title: title.trim().slice(0, 160) || 'Study workflow' };
};

const render_vars = (template: string, variables: { input: Record<string, unknown>; upstream: Record<string, Record<string, unknown>>; vars: Record<string, unknown> }): string => template.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_match, rawPath: string) => {
  const parts = rawPath.split('.');
  let current: unknown;
  if (parts[0] === 'input') current = variables.input;
  else if (parts[0] === 'upstream') current = variables.upstream;
  else if (parts[0] === 'vars') current = variables.vars;
  else current = variables.input;
  if (parts[0] === 'input' || parts[0] === 'vars') parts.shift();
  else if (parts[0] === 'upstream') {
    parts.shift();
    const nodeId = parts.shift();
    current = nodeId && current && typeof current === 'object' ? (current as Record<string, unknown>)[nodeId] : undefined;
  }
  for (const key of parts) {
    if (current === null || current === undefined || typeof current !== 'object') { current = undefined; break; }
    current = (current as Record<string, unknown>)[key];
  }
  return current === undefined || current === null ? '' : typeof current === 'string' ? current : typeof current === 'object' ? JSON.stringify(current) : String(current);
});

const is_deterministic = (config: Record<string, unknown>, input: Record<string, unknown>) =>
  String(config.mode || '') === 'deterministic' || String(input.mode || '') === 'deterministic' || input.offline === true;

const build_note_document = (title: string, summary: string, sections: Array<{ heading: string; text: string }>) => {
  const blocks: Array<Record<string, unknown>> = [{ id: makeBlockId('hd'), type: 'heading', level: 1, text: title.slice(0, 240) }];
  if (summary.trim()) blocks.push({ id: makeBlockId('p'), type: 'paragraph', text: summary.trim().slice(0, 6000) });
  for (const section of sections.slice(0, 30)) {
    blocks.push({ id: makeBlockId('hd'), type: 'heading', level: 2, text: (section.heading || 'Section').slice(0, 240) });
    const text = (section.text || '').trim();
    if (text) blocks.push({ id: makeBlockId('p'), type: 'paragraph', text: text.slice(0, 6000) });
  }
  return {
    id: randomUUID(),
    title: title.slice(0, 240),
    subtitle: '',
    summary: summary.slice(0, 4000),
    studyFormat: 'standard' as const,
    blocks,
    glossary: [],
    footnotes: [],
    updatedAt: Date.now()
  };
};

const execute_node = async (
  node: workflow_node,
  upstream: Record<string, Record<string, unknown>>,
  input: Record<string, unknown>,
  context: { owner: string; token: string; env: env; signal?: AbortSignal }
): Promise<Record<string, unknown>> => {
  const config = node.config || {};
  const { text, concepts, title } = collect_context(upstream, input);
  const deterministic = is_deterministic(config, input);
  if (context.signal?.aborted) throw new WorkflowError('workflow cancelled', 408);

  if (node.type === 'ingest_source') {
    const sourceId = typeof config.sourceId === 'string' && config.sourceId.trim() ? config.sourceId.trim() : typeof input.sourceId === 'string' ? input.sourceId.trim() : '';
    if (sourceId) {
      const record = get_source_record(context.owner, sourceId);
      if (!record) throw new WorkflowError('source not found', 404);
      const version = get_source_version(context.owner, record.id, record.revision);
      return { title: clean_text(config.title, 200) || record.filename, source_id: record.id, revision: record.revision, text: version.text, char_count: version.text.length };
    }
    const directText = clean_text(config.text, 200_000) || clean_text(input.text, 200_000) || clean_text(input.topic, 200_000);
    if (!directText) throw new WorkflowError('ingest_source needs a sourceId, text, or topic');
    const sourceTitle = clean_text(config.title, 200) || clean_text(input.title, 200) || (typeof input.topic === 'string' ? input.topic.slice(0, 120) : '') || 'Untitled source';
    return { title: sourceTitle, text: directText, char_count: directText.length };
  }

  if (node.type === 'extract_concepts') {
    if (!text.trim()) throw new WorkflowError('extract_concepts has no input text');
    if (!deterministic) {
      try {
        const result = await execute_text({
          owner: context.owner,
          task: 'study',
          prompt: 'Extract the most important study concepts from the material. Return only JSON with a "concepts" array of 6-12 short concept names.',
          topic: text.slice(0, 14_000),
          schema: { type: 'object', properties: { concepts: { type: 'array', items: { type: 'string' } } }, required: ['concepts'] },
          env: context.env,
          signal: context.signal
        });
        const parsed = parse_model_json(result.content) as { concepts?: unknown } | null;
        if (parsed && Array.isArray(parsed.concepts)) {
          const extracted = parsed.concepts.filter((item): item is string => typeof item === 'string' && !!item.trim()).map(item => item.trim().slice(0, 120)).slice(0, 15);
          if (extracted.length) return { concepts: extracted, provider: result.provider, model: result.model, cached: result.cached, source: 'model' };
        }
      } catch (err) {
        if (err instanceof RouteError && /no provider|no local model|not configured/.test(err.message)) {
          return { concepts: concepts.length ? concepts : deterministic_concepts(text), provider: 'deterministic', model: null, cached: false, source: 'deterministic', note: err.message };
        }
        if (context.signal?.aborted) throw new WorkflowError('workflow cancelled', 408);
      }
    }
    return { concepts: concepts.length ? concepts : deterministic_concepts(text), provider: 'deterministic', model: null, cached: false, source: 'deterministic' };
  }

  if (node.type === 'generate_smartnotes') {
    const noteTitle = clean_text(config.title, 120) || title || 'SmartNotes from workflow';
    let summary = '';
    let sections: Array<{ heading: string; text: string }> = [];
    let provider = 'deterministic';
    let model: string | null = null;
    let cached = false;
    let note: string | undefined;
    if (!deterministic) {
      try {
        const result = await execute_text({
          owner: context.owner,
          task: 'smartnotes',
          prompt: 'Create focused study notes from the material. Return only JSON: {"title":string,"summary":string,"sections":[{"heading":string,"text":string}]}. Keep sections concise and exam-focused.',
          topic: `${noteTitle}\n\n${text.slice(0, 14_000)}`,
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              summary: { type: 'string' },
              sections: { type: 'array', items: { type: 'object', properties: { heading: { type: 'string' }, text: { type: 'string' } }, required: ['heading', 'text'] } }
            },
            required: ['title', 'summary', 'sections']
          },
          env: context.env,
          signal: context.signal
        });
        const parsed = parse_model_json(result.content) as { title?: unknown; summary?: unknown; sections?: unknown } | null;
        if (parsed && Array.isArray(parsed.sections)) {
          sections = (parsed.sections as Array<Record<string, unknown>>).slice(0, 20).map(row => ({ heading: String(row.heading || 'Section').slice(0, 120), text: String(row.text || '').slice(0, 6000) })).filter(row => row.text.trim());
          summary = typeof parsed.summary === 'string' ? parsed.summary.slice(0, 2000) : '';
          if (sections.length) { provider = result.provider; model = result.model; cached = result.cached; note = result.content; }
        }
      } catch (err) {
        if (context.signal?.aborted) throw new WorkflowError('workflow cancelled', 408);
      }
    }
    if (!sections.length) {
      const focus = concepts.length ? concepts : deterministic_concepts(text);
      summary = `${noteTitle}: a structured study guide covering ${focus.slice(0, 4).join(', ')}.`;
      sections = focus.slice(0, 8).map((concept, index) => {
        const excerpt = text.split(/\n{2,}|(?<=\.)\s+/).map(part => part.trim()).filter(part => part.toLowerCase().includes(concept.toLowerCase().split(' ')[0]))[0] || text.slice(index * 280, index * 280 + 380);
        return { heading: concept, text: `${concept} is a key idea in this material. ${excerpt ? excerpt.slice(0, 600) : 'Review its definition, purpose, and one worked example.'}` };
      });
    }
    const doc = build_note_document(noteTitle, summary, sections);
    const saved = upsertSmartNotesDocument(context.token, doc, { snapshotLabel: 'Workflow generation' });
    const markdown = `# ${noteTitle}\n\n${summary}\n\n${sections.map(section => `## ${section.heading}\n\n${section.text}`).join('\n\n')}`;
    return { note_id: saved.document.id, title: noteTitle, summary, sections: sections.length, markdown, provider, model, cached, ...(note ? { raw: truncate_string(note, 2000) } : {}) };
  }

  if (node.type === 'create_flashcards') {
    const count = Math.max(1, Math.min(20, Math.floor(Number(config.count) || 6)));
    const tag = clean_text(config.tag, 60) || (title.split(/\s+/).slice(0, 4).join(' ') || 'Workflow');
    let cards: Array<{ question: string; answer: string; tag: string }> = [];
    if (!deterministic) {
      try {
        const result = await execute_text({
          owner: context.owner,
          task: 'study',
          prompt: `Create ${count} active-recall flashcards from the material. Return only JSON: {"cards":[{"question":string,"answer":string}]}. Questions and answers must be self-contained.`,
          topic: `${title}\n\n${text.slice(0, 12_000)}`,
          schema: { type: 'object', properties: { cards: { type: 'array', items: { type: 'object', properties: { question: { type: 'string' }, answer: { type: 'string' } }, required: ['question', 'answer'] } } }, required: ['cards'] },
          env: context.env,
          signal: context.signal
        });
        const parsed = parse_model_json(result.content) as { cards?: unknown } | null;
        if (parsed && Array.isArray(parsed.cards)) {
          cards = (parsed.cards as Array<Record<string, unknown>>).slice(0, 20).map(row => ({
            question: String(row.question || '').trim().slice(0, 2000),
            answer: String(row.answer || '').trim().slice(0, 2000),
            tag
          })).filter(card => card.question && card.answer);
        }
      } catch (err) {
        if (context.signal?.aborted) throw new WorkflowError('workflow cancelled', 408);
      }
    }
    if (!cards.length) {
      const focus = concepts.length ? concepts : deterministic_concepts(text);
      cards = focus.slice(0, count).map(concept => ({
        question: `What is ${concept} and why is it important?`,
        answer: `Explain ${concept} in your own words, including its definition, role, and one example from the source material.`,
        tag
      }));
    }
    const deck = import_cards(context.token, { cards }, { title: `${title} · Flashcards`, topic: title.slice(0, 200) });
    return {
      imported: deck.imported,
      artifact_id: deck.artifactId || null,
      deck_title: `${title} · Flashcards`,
      cards: deck.flashcards.map(card => ({ id: card.id, question: card.question, answer: card.answer, tag: card.tag })),
      provider: deterministic || !cards.length ? 'deterministic' : 'model'
    };
  }

  if (node.type === 'schedule_planner') {
    const taskTitle = clean_text(config.title, 200) || clean_text(input.title, 200) || title || 'Workflow review session';
    const dueDays = Math.max(0, Math.min(365, Number.isFinite(Number(config.due_days)) ? Number(config.due_days) : 1));
    const estMins = Math.max(5, Math.min(600, Number.isFinite(Number(config.est_mins)) ? Number(config.est_mins) : 45));
    const priority = Math.max(1, Math.min(5, Number.isFinite(Number(config.priority)) ? Number(config.priority) : 3));
    const now = new Date();
    const due = new Date(now.getTime() + dueDays * 86400000);
    due.setHours(18, 0, 0, 0);
    const db = planner_db();
    try {
      const count = Number((db.prepare('select count(*) as n from tasks where owner = ?').get(context.owner) as Record<string, unknown> | undefined)?.n || 0);
      if (count >= 1000) throw new WorkflowError('planner task limit reached', 409);
      const taskId = randomUUID();
      const iso = now.toISOString();
      const task = {
        id: taskId,
        title: taskTitle.slice(0, 200),
        ...(typeof config.course === 'string' && config.course.trim() ? { course: config.course.trim().slice(0, 120) } : {}),
        dueAt: due.toISOString(),
        estMins,
        priority,
        status: 'todo',
        steps: ['review generated notes', 'self-test with flashcards', 'schedule follow-up'],
        source: 'workflow',
        createdAt: iso,
        updatedAt: iso,
        files: []
      };
      db.prepare('insert into tasks (id, owner, due, data) values (?, ?, ?, ?)').run(task.id, context.owner, task.dueAt, JSON.stringify(task));
      db.prepare('delete from planner_events where at < ?').run(Date.now() - 3600000);
      db.prepare('insert into planner_events (owner, at, data) values (?, ?, ?)').run(context.owner, Date.now(), JSON.stringify({ type: 'task.created', task }));
      return { task_id: task.id, title: task.title, due_at: task.dueAt, est_mins: task.estMins, priority: task.priority };
    } finally {
      db.close();
    }
  }

  if (node.type === 'model') {
    const prompt = typeof config.prompt === 'string' && config.prompt.trim() ? config.prompt.trim().slice(0, 20_000) : 'Complete the study task using the provided material.';
    const topicTemplate = typeof config.topic === 'string' ? config.topic : '';
    const topic = topicTemplate ? render_vars(topicTemplate.slice(0, 20_000), { input, upstream, vars: {} }) : text || title;
    const task = (TASK_CATEGORIES.includes(config.task as task_category) ? config.task : 'study') as task_category;
    const result = await execute_text({
      owner: context.owner,
      task,
      prompt,
      topic: topic || 'No input provided.',
      schema: config.schema && typeof config.schema === 'object' && !Array.isArray(config.schema) ? config.schema as Record<string, unknown> : undefined,
      provider: typeof config.provider === 'string' ? config.provider : undefined,
      model: typeof config.model === 'string' ? config.model : undefined,
      env: context.env,
      signal: context.signal
    });
    return { content: result.content, text: result.content, provider: result.provider, model: result.model, cached: result.cached, latency_ms: result.latency_ms };
  }

  if (node.type === 'template') {
    const template = typeof config.template === 'string' ? config.template.slice(0, 20_000) : '{{input.topic}}';
    const rendered = render_vars(template, { input, upstream, vars: config.variables && typeof config.variables === 'object' ? config.variables as Record<string, unknown> : {} });
    return { text: rendered, char_count: rendered.length };
  }

  if (node.type === 'tool') {
    const toolId = clean_text(config.tool_id, 80);
    if (!toolId) throw new WorkflowError('tool node needs a tool_id');
    const toolInput: Record<string, unknown> = { text, title, ...(config.input && typeof config.input === 'object' && !Array.isArray(config.input) ? config.input as Record<string, unknown> : {}) };
    if (config.input && typeof config.input === 'object' && !Array.isArray(config.input)) {
      for (const [key, value] of Object.entries(config.input as Record<string, unknown>)) {
        if (typeof value === 'string') toolInput[key] = render_vars(value, { input, upstream, vars: {} });
      }
    }
    const invocation = await invoke_tool(toolId, context.owner, toolInput, context.env);
    return { text: typeof invocation.result?.text === 'string' ? invocation.result.text : typeof invocation.result?.content === 'string' ? invocation.result.content : JSON.stringify(invocation.result), tool: invocation.tool, duration_ms: invocation.duration_ms };
  }

  throw new WorkflowError(`unsupported node type: ${node.type}`);
};

export const run_workflow = async (id: string, owner: string, token: string, rawInput: unknown, env: env = process.env, signal?: AbortSignal): Promise<workflow_run> => {
  const workflow = get_workflow(id, owner, env);
  if (!workflow) throw new WorkflowError('workflow not found', 404);
  const input = rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput) ? rawInput as Record<string, unknown> : {};
  let inputSerialized: string;
  try { inputSerialized = JSON.stringify(input); } catch { throw new WorkflowError('workflow input must be JSON serializable'); }
  if (inputSerialized.length > 200_000) throw new WorkflowError('workflow input is too large');
  const nodes = normalize_nodes(workflow.nodes);
  const edges = normalize_edges(workflow.edges, nodes);
  const order = topological_order(nodes, edges);
  const incoming = new Map<string, string[]>();
  for (const edge of edges) {
    incoming.set(edge.to, [...(incoming.get(edge.to) || []), edge.from]);
  }
  const runId = randomUUID();
  const startedAt = Date.now();
  const states: workflow_node_state[] = [];
  const outputs: Record<string, Record<string, unknown>> = {};
  const db = open_ecosystem_db(env);
  try {
    db.prepare('insert into workflow_runs (id, workflow_id, owner, status, input_json, node_states_json, started_at) values (?, ?, ?, ?, ?, ?, ?)')
      .run(runId, workflow.id, owner.slice(0, 128), 'running', inputSerialized.slice(0, 200_000), '[]', startedAt);
  } finally {
    db.close();
  }
  let status: workflow_run['status'] = 'running';
  let runError: string | null = null;
  let failed = false;
  for (const node of order) {
    if (failed) {
      states.push({ node_id: node.id, type: node.type, label: node.label, status: 'skipped', started_at: 0, finished_at: 0, duration_ms: 0, output: null, error: 'upstream step failed' });
      continue;
    }
    if (signal?.aborted) {
      status = 'cancelled';
      runError = 'workflow cancelled';
      states.push({ node_id: node.id, type: node.type, label: node.label, status: 'skipped', started_at: 0, finished_at: 0, duration_ms: 0, output: null, error: 'workflow cancelled' });
      failed = true;
      continue;
    }
    const upstream: Record<string, Record<string, unknown>> = {};
    for (const sourceId of incoming.get(node.id) || []) {
      if (outputs[sourceId]) upstream[sourceId] = outputs[sourceId];
    }
    const nodeStarted = Date.now();
    try {
      const output = await execute_node(node, upstream, input, { owner, token, env, signal });
      outputs[node.id] = output;
      states.push({ node_id: node.id, type: node.type, label: node.label, status: 'ok', started_at: nodeStarted, finished_at: Date.now(), duration_ms: Date.now() - nodeStarted, output: summarize(output) as Record<string, unknown>, error: null });
    } catch (err) {
      const message = sanitize_error_text(err, 'workflow step failed');
      failed = true;
      status = err instanceof WorkflowError && err.status === 408 ? 'cancelled' : 'failed';
      runError = message;
      states.push({ node_id: node.id, type: node.type, label: node.label, status: 'failed', started_at: nodeStarted, finished_at: Date.now(), duration_ms: Date.now() - nodeStarted, output: null, error: message });
    }
    const checkpointDb = open_ecosystem_db(env);
    try {
      checkpointDb.prepare('update workflow_runs set node_states_json = ? where id = ?').run(JSON.stringify(states), runId);
    } finally {
      checkpointDb.close();
    }
  }
  if (status === 'running') status = 'completed';
  const finalOutput = status === 'completed' ? summarize(outputs[order[order.length - 1]?.id] || {}) as Record<string, unknown> : null;
  const finishedAt = Date.now();
  const finalDb = open_ecosystem_db(env);
  try {
    finalDb.prepare('update workflow_runs set status = ?, node_states_json = ?, output_json = ?, error = ?, finished_at = ? where id = ?')
      .run(status, JSON.stringify(states), finalOutput ? JSON.stringify(finalOutput) : null, runError, finishedAt, runId);
  } finally {
    finalDb.close();
  }
  return {
    id: runId,
    workflow_id: workflow.id,
    status,
    input: summarize(input) as Record<string, unknown>,
    node_states: states,
    output: finalOutput,
    error: runError,
    started_at: startedAt,
    finished_at: finishedAt
  };
};
