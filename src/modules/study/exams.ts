import { constants } from 'node:fs';
import { open, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { load } from 'js-yaml';
import { z } from 'zod';
import { model } from '../ai/model.ts';
import { realtime_jobs } from '../db/sqlite.ts';

const text = (max: number) => z.string().trim().min(1).max(max);
const section = z.object({
  id: text(100), title: text(200), durationSec: z.number().int().min(0).max(86400).default(0),
  gen: z.object({ type: z.enum(['mcq', 'short']), count: z.number().int().min(1).max(50), prompt: text(4000), topic: z.string().max(1000).optional(), style: z.string().max(1000).optional(), difficulty: z.string().max(200).optional() })
});
const specification = z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/), name: text(200), sections: z.array(section).min(1).max(10) }).refine(spec => spec.sections.reduce((sum, part) => sum + part.gen.count, 0) <= 100);
const item = z.object({ id: z.number().int().min(1), question: text(500), options: z.array(text(200)).length(4).refine(values => new Set(values.map(value => value.toLowerCase())).size === 4), correct: z.number().int().min(1).max(4), hint: text(500), explanation: text(1000) }).strict();
type spec = z.infer<typeof specification>;
let jobs: ReturnType<typeof realtime_jobs> | undefined;

export const load_exams = async () => {
  const dir = join(process.cwd(), 'modules');
  let files;
  try { files = await readdir(dir, { withFileTypes: true }); }
  catch (err) { if ((err as NodeJS.ErrnoException).code === 'ENOENT') return []; throw err; }
  const out: spec[] = [];
  for (const file of files) {
    if (!file.isFile() || !file.name.endsWith('.yml')) continue;
    const handle = await open(join(dir, file.name), constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      if ((await handle.stat()).size > 262144) continue;
      const content = await handle.readFile();
      const parsed = specification.safeParse(load(content.toString('utf8')));
      if (parsed.success && parsed.data.id === file.name.slice(0, -4)) out.push(parsed.data);
    } catch { /* invalid definitions are omitted */ }
    finally { await handle.close(); }
  }
  return out;
};

const generate = async (exam: spec) => {
  const sections = [];
  for (const part of exam.sections) {
    const prompt = `create ${part.gen.count} distinct multiple-choice questions; return a JSON array with id, question, four distinct options, correct (1-4), hint and explanation. ${part.gen.type === 'short' ? 'Convert short-answer questions to multiple choice.' : ''}`;
    const raw = await model(prompt, JSON.stringify(part.gen));
    const parsed = z.array(item).length(part.gen.count).refine(items => new Set(items.map(value => value.id)).size === items.length).parse(JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')));
    sections.push({ id: part.id, title: part.title, durationSec: part.durationSec, items: parsed });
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
  })().catch(() => queue.emit(id, { type: 'error', error: 'exam generation failed' })).finally(() => queue.finish(id));
  return id;
};
