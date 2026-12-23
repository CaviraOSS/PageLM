import { constants } from 'node:fs';
import { open, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { load } from 'js-yaml';
import { z } from 'zod';
import { study_model, type routed_ask } from '../ai/route.ts';
import { output_format } from '../ai/schema.ts';
import { realtime_jobs } from '../realtime/jobs.ts';

const text = (max: number) => z.string().trim().min(1).max(max);
const section = z.object({
  id: text(100), title: text(200), durationSec: z.number().int().min(0).max(86400).default(0),
  gen: z.object({ type: z.enum(['mcq', 'short']), count: z.number().int().min(1).max(50), prompt: text(4000), topic: z.string().max(1000).optional(), style: z.string().max(1000).optional(), difficulty: z.string().max(200).optional() })
});
const specification = z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/), name: text(200), sections: z.array(section).min(1).max(10) }).refine(spec => spec.sections.reduce((sum, part) => sum + part.gen.count, 0) <= 100);
const item = z.object({ id: z.number().int().min(1), question: text(500), options: z.array(text(200)).length(4).refine(values => new Set(values.map(value => value.toLowerCase())).size === 4), correct: z.number().int().min(1).max(4), hint: text(500), explanation: text(1000) }).strict();
const response = z.object({ items: z.array(item).min(1).max(50) }).strict();
const format = output_format(response);
type spec = z.infer<typeof specification>;
let jobs: ReturnType<typeof realtime_jobs> | undefined;

export const load_exams = async () => {
  const example: spec = { id: 'chemical-bonding', name: 'Chemical bonding', sections: [{
    id: 'bonding', title: 'Bonding and molecular geometry', durationSec: 600,
    gen: { type: 'mcq', count: 5, topic: 'Chemical bonding and molecular geometry', prompt: 'Test ionic, covalent and metallic bonding, molecular geometry, and the limits of the octet rule with clear explanations.' }
  }] };
  const exams = new Map<string, spec>([[example.id, example]]), dir = join(process.cwd(), 'modules');
  let files;
  try { files = await readdir(dir, { withFileTypes: true }); }
  catch (err) { if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [...exams.values()]; throw err; }
  const buffer = Buffer.allocUnsafe(262145);
  for (const file of files) {
    if (!file.isFile() || !file.name.endsWith('.yml')) continue;
    let handle;
    try { handle = await open(join(dir, file.name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK); }
    catch (err) { if (['ENOENT', 'ELOOP'].includes((err as NodeJS.ErrnoException).code || '')) continue; throw err; }
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > 262144) continue;
      let size = 0;
      while (size < buffer.length) {
        const part = await handle.read(buffer, size, buffer.length - size, size);
        if (!part.bytesRead) break;
        size += part.bytesRead;
      }
      if (size > 262144) continue;
      let value: unknown;
      try { value = load(buffer.subarray(0, size).toString('utf8')); } catch { continue; }
      const parsed = specification.safeParse(value);
      if (parsed.success && parsed.data.id === file.name.slice(0, -4)) exams.set(parsed.data.id, parsed.data);
    } finally { await handle.close(); }
  }
  return [...exams.values()];
};

const generate = async (exam: spec, ask: routed_ask = study_model) => {
  const sections = [];
  for (const part of exam.sections) {
    const prompt = `create ${part.gen.count} distinct multiple-choice questions; return a JSON object with an items array. Each item has id, question, four distinct options, correct (1-4), hint and explanation. ${part.gen.type === 'short' ? 'Convert short-answer questions to multiple choice.' : ''}`;
    let items: z.infer<typeof item>[] | undefined;
    for (let attempt = 0; attempt < 2 && !items; attempt++) {
      const valid = (raw: string) => {
        try {
          const value = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''));
          const parsed = response.safeParse(value);
          return parsed.success && parsed.data.items.length === part.gen.count && new Set(parsed.data.items.map(item => item.id)).size === parsed.data.items.length;
        } catch { return false; }
      };
      const raw = await ask(prompt + (attempt ? ` The previous response was invalid. Return exactly ${part.gen.count} items with distinct ids and four distinct options each.` : ''), JSON.stringify(part.gen), process.env, [], format, undefined, valid);
      let value: unknown;
      try { value = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')); } catch { continue; }
      const parsed = response.safeParse(value);
      if (parsed.success && parsed.data.items.length === part.gen.count && new Set(parsed.data.items.map(value => value.id)).size === parsed.data.items.length) items = parsed.data.items;
    }
    if (!items) throw new Error('invalid exam questions');
    sections.push({ id: part.id, title: part.title, durationSec: part.durationSec, items });
  }
  return { examId: exam.id, name: exam.name, sections };
};

export const start_exams = (token: string, exams: spec[], batch: boolean) => {
  const queue = jobs ||= realtime_jobs(), id = queue.create(token, 'exams');
  if (!id) return null;
  void (async () => {
    if (batch) queue.emit(id, { type: 'phase', value: 'generating_all', count: exams.length });
    for (const exam of exams) {
      queue.emit(id, { type: 'phase', value: 'generating', examId: exam.id });
      try {
        const payload = JSON.stringify({ examId: exam.id, payload: await generate(exam) });
        const total = Math.ceil(payload.length / 131072);
        for (let index = 0; index < total; index++) queue.emit(id, { type: 'exam.chunk', id, idx: index, total, more: index + 1 < total, encoding: 'plain', data: payload.slice(index * 131072, (index + 1) * 131072) });
        queue.emit(id, { type: 'exam.done', id, total });
      } catch { queue.emit(id, { type: 'error', examId: exam.id, error: 'exam generation failed' }); }
    }
    queue.emit(id, { type: 'done' });
  })().catch(() => queue.emit(id, { type: 'error', error: 'exam generation failed' })).finally(() => queue.finish(id)).catch(err => console.error('job persistence failed', err));
  return id;
};
