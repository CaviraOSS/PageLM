import { generate_with } from '../../providers/llm/index.ts';
import { run_text_task, type routing_attempt } from '../../providers/llm/task-router.ts';

type env = Record<string, string | undefined>;
type history = { role: string; content: string }[];

export type routed_ask = (
  prompt: string, topic: string, env?: env, history?: history,
  schema?: Record<string, unknown>, signal?: AbortSignal,
  validate?: (raw: string) => boolean
) => Promise<string>;

export const study_model: routed_ask = async (prompt, topic, env = process.env, history_list = [], schema, signal, validate) => {
  const result = await run_text_task('study', topic, {
    env, signal, maxAttempts: 4,
    execute: ({ provider, model }) => generate_with(provider, model, prompt, topic, env, history_list, schema, signal),
    ...(validate ? { validate } : {})
  });
  return result.value;
};

export const json_validator = <T>(parse: (raw: string) => T): (raw: string) => boolean => raw => {
  try { parse(raw); return true; } catch { return false; }
};

export const parse_json_text = (raw: string): unknown => JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''));

export type { routing_attempt };
