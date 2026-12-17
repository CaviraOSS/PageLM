import { z } from 'zod';
import { model } from '../ai/model.ts';
import { output_format } from '../ai/schema.ts';

const text = (max: number) => z.string().trim().min(1).max(max);
const item = z.object({
  id: z.number().int().min(1).max(5),
  question: text(500),
  options: z.array(text(200)).length(4).refine(a => new Set(a.map(x => x.toLowerCase())).size === 4),
  correct: z.number().int().min(1).max(4),
  hint: text(500),
  explanation: text(1000)
}).strict();
const result = z.object({ items: z.array(item).length(5).refine(a => new Set(a.map(x => x.id)).size === 5) }).strict();
const format = output_format(result);
const prompt = 'create exactly five distinct multiple choice questions about the topic. return only a json object with an items array. each item must have id (1 to 5), question, options (four distinct strings), correct (1 to 4, one-based), hint, and explanation.';

export const quiz = async (topic: string, ask: typeof model = model) => {
  topic = text(4000).parse(topic);
  for (let n = 0; n < 2; n++) {
    const raw = await ask(prompt, topic, process.env, [], format);
    if (typeof raw !== 'string' || raw.length > 128000) continue;
    try {
      const parsed = result.safeParse(JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')));
      if (parsed.success) return parsed.data.items;
    } catch {}
  }
  throw new Error('invalid quiz response');
};
