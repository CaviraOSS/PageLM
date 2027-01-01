import { constants, lstatSync, readFileSync } from 'node:fs';
import { lstat, open, opendir } from 'node:fs/promises';
import { basename, isAbsolute, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';
import { z } from 'zod';
import type { difficulty, question_type } from './examlab.ts';

export type marking = { correct: number; incorrect: number; blank: number };
export type preset_kind = 'bank' | 'legacy' | 'preset';
export type preset_section = {
  id: string; title: string; syllabus: string[] | null; durationSec: number | null;
  difficulty: difficulty | null; marking: marking | null; questionCount: number; topics: string[]; types: question_type[];
};
export type preset_summary = {
  id: string; title: string; kind: preset_kind; category: string; description: string;
  topics: string[]; tags: string[]; questionCount: number; difficulty: difficulty | null;
  durationSec: number | null; sections: preset_section[] | null; marking: marking | null;
  generative: boolean; accent: string | null;
};
export type diagnostic = { root: string; relativePath: string; code: string; field?: string };
export type diagnostic_summary = { count: number; truncated: boolean; codes: Record<string, number> };
export type preset_entry = { record: preset_record; root: string; relativePath: string; category: string };
export type preset_catalog = { presets: preset_entry[]; diagnostics: diagnostic[]; diagnosticsTruncated: boolean };

export type bank_exam = { id: string; name: string; category: string; description: string; accent: string };
export type bank_question = {
  id: string; examId: string; topic: string; difficulty: number; prompt: string;
  options: string[]; answer: number; explanation: string; hint: string; tags: string[];
};
export type legacy_gen = { type: 'mcq' | 'short'; count: number; prompt: string; topic?: string; style?: string; difficulty?: string };
export type legacy_section = { id: string; title: string; durationSec: number; gen: legacy_gen };
export type legacy_spec = { id: string; name: string; sections: legacy_section[] };
export type preset_group = { type: question_type; count: number; prompt: string; topics: string[] | null; tolerance?: number; unit?: string };
export type preset_spec = {
  version: 1; id: string; title: string; category: string; description: string | null; syllabus: string[] | null;
  durationSec: number | null; marking: marking | null; difficulty: difficulty | null;
  sections: { id: string; title: string; syllabus: string[] | null; durationSec: number | null; marking: marking | null; difficulty: difficulty | null; groups: preset_group[] }[];
};
export type preset_record =
  | { kind: 'bank'; exam: bank_exam; questions: bank_question[] }
  | { kind: 'legacy'; spec: legacy_spec }
  | { kind: 'preset'; spec: preset_spec };

export class PresetError extends Error {
  constructor(readonly code: string, message = code) { super(message); this.name = 'PresetError'; }
}

export const preset_limits = {
  fileBytes: 262144, treeBytes: 16 * 1024 * 1024, entriesPerRoot: 2048, depth: 8, diagnostics: 200, nodes: 200000
};

const safe_id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
const text = (max: number) => z.string().trim().min(1).max(max);
const plain = (max: number) => z.string().max(max);
const question_types = ['mcq', 'short', 'free', 'numerical', 'assertion'] as const;
const difficulties = ['easy', 'medium', 'hard', 'adaptive'] as const;
const duration = z.number().int().min(0).max(86400);
export const marking_schema = z.object({ correct: z.number().finite().min(0.01).max(100), incorrect: z.number().finite().min(-100).max(0), blank: z.number().finite().min(-100).max(0) }).strict();

const legacy_section_schema = z.object({
  id: text(100), title: text(200), durationSec: duration.default(0),
  gen: z.object({ type: z.enum(['mcq', 'short']), count: z.number().int().min(1).max(50), prompt: text(4000), topic: z.string().max(1000).optional(), style: z.string().max(1000).optional(), difficulty: z.string().max(200).optional() })
});
export const legacy_specification = z.object({ id: safe_id, name: text(200), sections: z.array(legacy_section_schema).min(1).max(10) })
  .refine(spec => spec.sections.reduce((sum, part) => sum + part.gen.count, 0) <= 100)
  .refine(spec => new Set(spec.sections.map(part => part.id)).size === spec.sections.length, { message: 'duplicate section id', path: ['sections'] });

export const bank_specification = z.object({
  exams: z.array(z.object({
    id: safe_id, name: z.string().min(1).max(200), category: z.string().min(1).max(100),
    description: plain(2000), accent: z.string().regex(/^#[0-9a-fA-F]{6}$/)
  }).strict()).min(1).max(2000),
  questions: z.array(z.object({
    id: safe_id, examId: safe_id, topic: z.string().min(1).max(200), difficulty: z.number().int().min(1).max(3),
    prompt: z.string().min(1).max(2000), options: z.array(z.string().min(1).max(300)).length(4)
      .refine(values => new Set(values.map(value => value.toLowerCase())).size === 4, 'options must be distinct'),
    answer: z.number().int().min(0).max(3), explanation: plain(4000), hint: plain(800), tags: z.array(z.string().min(1).max(50)).max(20)
  }).strict()).min(1).max(20000)
}).strict().superRefine((bank, ctx) => {
  const exam_ids = new Set<string>();
  for (const exam of bank.exams) {
    if (exam_ids.has(exam.id)) ctx.addIssue({ code: 'custom', message: 'duplicate exam id', path: ['exams'] });
    exam_ids.add(exam.id);
  }
  const question_ids = new Set<string>();
  for (const question of bank.questions) {
    if (question_ids.has(question.id)) ctx.addIssue({ code: 'custom', message: 'duplicate question id', path: ['questions'] });
    question_ids.add(question.id);
    if (!exam_ids.has(question.examId)) ctx.addIssue({ code: 'custom', message: 'question references unknown exam', path: ['questions'] });
  }
});

export const preset_specification = z.object({
  version: z.literal(1), id: safe_id, title: text(200), category: text(100), description: plain(2000).optional(),
  syllabus: z.array(text(300)).max(100).optional(), durationSec: duration.optional(), marking: marking_schema.optional(),
  difficulty: z.enum(difficulties).optional(),
  sections: z.array(z.object({
    id: safe_id, title: text(200), syllabus: z.array(text(300)).max(100).optional(), durationSec: duration.optional(),
    marking: marking_schema.optional(), difficulty: z.enum(difficulties).optional(),
    groups: z.array(z.object({
      type: z.enum(question_types), count: z.number().int().min(1).max(50), prompt: text(4000), topics: z.array(text(100)).max(20).optional(),
      tolerance: z.number().finite().min(0).max(1e9).optional(), unit: z.string().trim().min(1).max(40).optional()
    }).strict().superRefine((group, context) => {
      if ((group.tolerance !== undefined || group.unit !== undefined) && group.type !== 'numerical') {
        context.addIssue({ code: 'custom', message: 'tolerance and unit are only valid for numerical groups', path: ['type'] });
      }
    })).min(1).max(10)
  }).strict()).min(1).max(10)
}).strict()
  .refine(spec => new Set(spec.sections.map(section => section.id)).size === spec.sections.length, { message: 'duplicate section id', path: ['sections'] })
  .refine(spec => spec.sections.reduce((sum, section) => sum + section.groups.reduce((total, group) => total + group.count, 0), 0) <= 100, { message: 'too many questions', path: ['sections'] });

export const builtin_legacy = (id = 'chemical-bonding'): legacy_spec => ({
  id, name: 'Chemical bonding', sections: [{
    id: 'bonding', title: 'Bonding and molecular geometry', durationSec: 600,
    gen: { type: 'mcq', count: 5, topic: 'Chemical bonding and molecular geometry', prompt: 'Test ionic, covalent and metallic bonding, molecular geometry, and the limits of the octet rule with clear explanations.' }
  }]
});

const field_of = (error: z.ZodError) => error.issues[0]?.path.map(String).join('.') || '';

const normalize_preset = (data: z.output<typeof preset_specification>): preset_spec => ({
  version: 1, id: data.id, title: data.title, category: data.category, description: data.description ?? null,
  syllabus: data.syllabus ?? null, durationSec: data.durationSec ?? null, marking: data.marking ?? null, difficulty: data.difficulty ?? null,
  sections: data.sections.map(section => ({
    id: section.id, title: section.title, syllabus: section.syllabus ?? null, durationSec: section.durationSec ?? null,
    marking: section.marking ?? null, difficulty: section.difficulty ?? null,
    groups: section.groups.map(group => {
      const tolerance = group.type === 'numerical' && group.tolerance !== undefined ? group.tolerance : null;
      const unit = group.type === 'numerical' && group.unit !== undefined ? group.unit : null;
      const guidance = group.type === 'numerical' && (tolerance !== null || unit !== null)
        ? `\n\nNumerical grading hints:${tolerance !== null ? ` tolerance ±${tolerance} around the exact value;` : ''}${unit !== null ? ` expected unit ${unit};` : ''} put the numeric answer without the unit in the answer field and repeat the unit in the unit field.`
        : '';
      return {
        type: group.type, count: group.count, prompt: `${group.prompt}${guidance}`.slice(0, 4000), topics: group.topics ?? null,
        ...(tolerance !== null ? { tolerance } : {}), ...(unit !== null ? { unit } : {})
      };
    })
  }))
});

const parse_document = (bytes: Buffer, extension: string): { records?: preset_record[]; code?: string; field?: string } => {
  let source: string;
  try { source = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return { code: 'invalid_utf8' }; }
  let value: unknown;
  try { value = extension === '.json' ? JSON.parse(source) : load(source); }
  catch (err) {
    const message = err instanceof Error ? err.message : '';
    const code = extension === '.json' ? 'invalid_json'
      : /single document/.test(message) ? 'multi_document'
        : /unknown \w* tag/.test(message) ? 'custom_tag'
      : /duplicated mapping key/.test(message) ? 'duplicate_key' : 'invalid_yaml';
    return { code };
  }
  const stack: unknown[] = [value];
  const seen = new Set<object>();
  let nodes = 0;
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;
    if (seen.has(node)) return { code: 'cycle' };
    seen.add(node);
    if (++nodes > preset_limits.nodes) return { code: 'too_complex' };
    for (const child of Object.values(node)) stack.push(child);
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { code: 'invalid_schema' };
  if ('exams' in value && 'questions' in value) {
    const parsed = bank_specification.safeParse(value);
    if (!parsed.success) return { code: 'invalid_schema', field: field_of(parsed.error) };
    const exams = new Map(parsed.data.exams.map(exam => [exam.id, exam]));
    return { records: parsed.data.exams.map(exam => ({ kind: 'bank' as const, exam, questions: parsed.data.questions.filter(question => question.examId === exam.id) })) };
  }
  if ('version' in value) {
    const parsed = preset_specification.safeParse(value);
    if (parsed.success) return { records: [{ kind: 'preset', spec: normalize_preset(parsed.data) }] };
    const issue = parsed.error.issues[0];
    const code = issue?.path[0] === 'version' ? 'unsupported_version'
      : issue?.code === 'invalid_value' && issue.path.some(segment => /type|difficulty/.test(String(segment))) ? 'unsupported_type' : 'invalid_schema';
    return { code, field: field_of(parsed.error) };
  }
  const parsed = legacy_specification.safeParse(value);
  return parsed.success ? { records: [{ kind: 'legacy', spec: parsed.data }] } : { code: 'invalid_schema', field: field_of(parsed.error) };
};

export const catalog_path = (cwd = process.cwd()) => {
  const direct = join(cwd, 'src', 'modules', 'study', 'presets', 'catalog.json');
  try { if (lstatSync(direct).isFile()) return direct; } catch { /* fall through to the build-relative copy */ }
  return fileURLToPath(new URL('../../../src/modules/study/presets/catalog.json', import.meta.url));
};

const read_regular = async (path: string, max: number): Promise<{ bytes?: Buffer; code?: string }> => {
  let handle;
  try { handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); }
  catch (err) { return { code: ['ELOOP', 'EMLINK'].includes((err as NodeJS.ErrnoException).code || '') ? 'symlink_entry' : 'unreadable' }; }
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) return { code: 'not_regular' };
    if (stat.size > max) return { code: 'too_large' };
    const buffer = Buffer.allocUnsafe(max + 1);
    let size = 0;
    while (size < buffer.length) {
      const part = await handle.read(buffer, size, buffer.length - size, size);
      if (!part.bytesRead) break;
      size += part.bytesRead;
    }
    return size > max ? { code: 'too_large' } : { bytes: buffer.subarray(0, size) };
  } catch { return { code: 'unreadable' }; }
  finally { await handle.close(); }
};

const ignored = (name: string) => name.startsWith('.') || name === 'node_modules';
const extensions = new Set(['.yml', '.yaml', '.json']);

type scan_output = { pending: { record: preset_record; relativePath: string; folder: string; root: string }[]; diagnostics: diagnostic[] };
let reported = false;

const scan_root = async (path: string, root: string, optional: boolean, out: scan_output) => {
  let stat;
  try { stat = await lstat(path); }
  catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') { if (!optional) out.diagnostics.push({ root, relativePath: '.', code: 'root_missing' }); }
    else out.diagnostics.push({ root, relativePath: '.', code: 'unreadable' });
    return;
  }
  if (stat.isSymbolicLink()) return out.diagnostics.push({ root, relativePath: '.', code: 'root_symlink' });
  if (!stat.isDirectory()) return out.diagnostics.push({ root, relativePath: '.', code: 'root_not_directory' });
  if (stat.mode & 0o002) out.diagnostics.push({ root, relativePath: '.', code: 'root_world_writable' });
  const queue = [{ path, relative: '', depth: 0 }];
  let entries = 0, total = 0;
  while (queue.length) {
    const dir = queue.shift()!;
    let handle;
    try { handle = await opendir(dir.path); }
    catch { out.diagnostics.push({ root, relativePath: dir.relative || '.', code: 'unreadable' }); continue; }
    {
      for await (const entry of handle) {
        if (++entries > preset_limits.entriesPerRoot) return out.diagnostics.push({ root, relativePath: '.', code: 'too_many_entries' });
        if (ignored(entry.name)) continue;
        const relative = posix.join(dir.relative, entry.name);
        if (entry.isSymbolicLink()) { out.diagnostics.push({ root, relativePath: relative, code: 'symlink_entry' }); continue; }
        if (entry.isDirectory()) {
          if (dir.depth + 1 > preset_limits.depth) out.diagnostics.push({ root, relativePath: relative, code: 'too_deep' });
          else queue.push({ path: join(dir.path, entry.name), relative, depth: dir.depth + 1 });
          continue;
        }
        const extension = posix.extname(entry.name).toLowerCase();
        if (!extensions.has(extension)) { out.diagnostics.push({ root, relativePath: relative, code: 'unsupported_format' }); continue; }
        const result = await read_regular(join(dir.path, entry.name), preset_limits.fileBytes);
        if (result.code) { out.diagnostics.push({ root, relativePath: relative, code: result.code }); continue; }
        total += result.bytes!.length;
        if (total > preset_limits.treeBytes) return out.diagnostics.push({ root, relativePath: relative, code: 'tree_bytes_exceeded' });
        const parsed = parse_document(result.bytes!, extension);
        if (parsed.code || !parsed.records) { out.diagnostics.push({ root, relativePath: relative, code: parsed.code || 'invalid_schema', ...(parsed.field ? { field: parsed.field } : {}) }); continue; }
        for (const record of parsed.records) {
          if (record.kind === 'legacy' && record.spec.id !== basename(entry.name, extension)) { out.diagnostics.push({ root, relativePath: relative, code: 'basename_mismatch', field: record.spec.id }); continue; }
          out.pending.push({ record, relativePath: relative, folder: dir.relative, root });
        }
      }
    }
  }
};

export const record_id = (record: preset_record) => record.kind === 'bank' ? record.exam.id : record.spec.id;

export const load_exam_presets = async (options: { cwd?: string; env?: Record<string, string | undefined>; log?: boolean } = {}): Promise<preset_catalog> => {
  const cwd = options.cwd ?? process.cwd();
  const env = options.env ?? process.env;
  const diagnostics: diagnostic[] = [];
  const out: scan_output = { pending: [], diagnostics };
  await scan_root(join(cwd, 'modules'), 'modules', true, out);
  if (env.PAGELM_EXAM_PRESET_DIR) {
    if (isAbsolute(env.PAGELM_EXAM_PRESET_DIR)) await scan_root(env.PAGELM_EXAM_PRESET_DIR, 'PAGELM_EXAM_PRESET_DIR', false, out);
    else diagnostics.push({ root: 'PAGELM_EXAM_PRESET_DIR', relativePath: '.', code: 'root_not_absolute' });
  }

  const shipped_bytes = readFileSync(catalog_path(cwd));
  const shipped = parse_document(shipped_bytes, 'json');
  if (!shipped.records) throw new Error(`shipped exam catalog is invalid: ${shipped.code || 'invalid_schema'}`);
  const shipped_ids = new Set(shipped.records.map(record_id));

  const groups = new Map<string, typeof out.pending>();
  for (const entry of out.pending) groups.set(record_id(entry.record), [...(groups.get(record_id(entry.record)) || []), entry]);
  const accepted: preset_entry[] = [];
  for (const [id, entries] of groups) {
    if (entries.length > 1 || shipped_ids.has(id)) {
      const code = shipped_ids.has(id) ? 'redefines_shipped' : 'duplicate_id';
      for (const entry of entries) diagnostics.push({ root: entry.root, relativePath: entry.relativePath, code, field: id });
      continue;
    }
    const entry = entries[0];
    accepted.push({ record: entry.record, root: 'user', relativePath: entry.relativePath, category: entry.record.kind === 'legacy' ? entry.folder.split('/').pop() || 'Local' : summarize(entry.record).category });
  }
  const builtin_id = builtin_legacy().id;
  accepted.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  const presets: preset_entry[] = [
    ...shipped.records.map(record => ({ record, root: 'shipped', relativePath: 'catalog.json', category: record.kind === 'bank' ? record.exam.category : 'Builtin' })),
    ...(!accepted.some(entry => record_id(entry.record) === builtin_id) ? [{ record: { kind: 'legacy' as const, spec: builtin_legacy() }, root: 'builtin', relativePath: 'builtin', category: 'Builtin' }] : []),
    ...accepted
  ];
  const ordered = [...diagnostics.filter(item => item.relativePath === '.'), ...diagnostics.filter(item => item.relativePath !== '.')];
  const diagnosticsTruncated = ordered.length > preset_limits.diagnostics;
  const capped = diagnosticsTruncated ? ordered.slice(0, preset_limits.diagnostics) : ordered;
  if (options.log !== false && !reported && capped.length) {
    reported = true;
    console.warn(`[exam-presets] ${capped.length} rejected file(s): ${JSON.stringify(capped)}`);
  }
  return { presets, diagnostics: capped, diagnosticsTruncated };
};

export const summarize = (record: preset_record): preset_summary => {
  if (record.kind === 'bank') {
    const questions = record.questions;
    return {
      id: record.exam.id, title: record.exam.name, kind: 'bank', category: record.exam.category, description: record.exam.description,
      topics: order_topics(questions.map(question => question.topic)), tags: order_topics(questions.flatMap(question => question.tags)),
      questionCount: questions.length, difficulty: null, durationSec: null, sections: null, marking: null, generative: false, accent: record.exam.accent
    };
  }
  if (record.kind === 'legacy') {
    return {
      id: record.spec.id, title: record.spec.name, kind: 'legacy', category: 'Local', description: '',
      topics: order_topics(record.spec.sections.map(section => section.gen.topic || '')),
      tags: [], questionCount: record.spec.sections.reduce((sum, section) => sum + section.gen.count, 0),
      difficulty: null, durationSec: null,
      sections: record.spec.sections.map(section => ({
        id: section.id, title: section.title, syllabus: null, durationSec: section.durationSec, difficulty: null, marking: null,
        questionCount: section.gen.count, topics: section.gen.topic ? [section.gen.topic] : [], types: [section.gen.type]
      })),
      marking: null, generative: true, accent: null
    };
  }
  const spec = record.spec;
  return {
    id: spec.id, title: spec.title, kind: 'preset', category: spec.category, description: spec.description ?? '',
    topics: order_topics(spec.syllabus ?? []), tags: [],
    questionCount: spec.sections.reduce((sum, section) => sum + section.groups.reduce((total, group) => total + group.count, 0), 0),
    difficulty: spec.difficulty, durationSec: spec.durationSec,
    sections: spec.sections.map(section => ({
      id: section.id, title: section.title, syllabus: section.syllabus, durationSec: section.durationSec, difficulty: section.difficulty, marking: section.marking,
      questionCount: section.groups.reduce((sum, group) => sum + group.count, 0),
      topics: order_topics(section.groups.flatMap(group => group.topics ?? [])), types: question_types.filter(type => section.groups.some(group => group.type === type))
    })),
    marking: spec.marking, generative: true, accent: null
  };
};

const order_topics = (values: string[]) => [...new Set(values.map(value => value.trim()).filter(Boolean))];

export const public_summary = (entry: preset_entry): preset_summary => ({ ...summarize(entry.record), category: entry.category });

export const summarize_diagnostics = (diagnostics: diagnostic[], truncated: boolean): diagnostic_summary => ({
  count: diagnostics.length, truncated,
  codes: diagnostics.reduce((codes, item) => ({ ...codes, [item.code]: (codes[item.code] || 0) + 1 }), {} as Record<string, number>)
});

export const search_presets = (summaries: preset_summary[], query: string, category: string) => {
  const terms = query.toLowerCase().split(/\s+/).map(term => term.trim()).filter(Boolean).slice(0, 8);
  return summaries.filter(summary => {
    if (category && summary.category !== category) return false;
    const haystack = [summary.title, summary.id, summary.category, summary.description, ...summary.topics, ...summary.tags].join('\n').toLowerCase();
    return terms.every(term => haystack.includes(term));
  });
};

export const sort_summary = (a: preset_summary, b: preset_summary) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);

export const legacy_entries = (catalog: preset_catalog) => catalog.presets.filter(entry => entry.record.kind === 'legacy').map(entry => (entry.record as { spec: legacy_spec }).spec);
