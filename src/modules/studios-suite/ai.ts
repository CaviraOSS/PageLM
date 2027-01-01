import { parse_json_text, study_model } from '../ai/route.ts';
import { provider_state } from '../study/examlab.ts';

export const ai_available = (): boolean => {
  try { return provider_state().available; } catch { return false; }
};

const combined_signal = (signal?: AbortSignal, timeoutMs = 35000): AbortSignal => {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeout;
  try { return AbortSignal.any([signal, timeout]); } catch { return timeout; }
};

export const ask_text = async (prompt: string, topic: string, signal?: AbortSignal, timeoutMs = 35000): Promise<string | null> => {
  if (!ai_available()) return null;
  try {
    const raw = await study_model(prompt, topic, process.env, [], undefined, combined_signal(signal, timeoutMs));
    const text = String(raw ?? '').trim();
    return text || null;
  } catch {
    return null;
  }
};

export const ask_json = async <T>(
  prompt: string,
  topic: string,
  validate: (value: unknown) => T | null,
  signal?: AbortSignal,
  timeoutMs = 45000,
): Promise<T | null> => {
  if (!ai_available()) return null;
  try {
    const raw = await study_model(
      prompt,
      topic,
      process.env,
      [],
      undefined,
      combined_signal(signal, timeoutMs),
      value => { try { return validate(parse_json_text(value)) !== null; } catch { return false; } },
    );
    const parsed = parse_json_text(raw);
    return validate(parsed);
  } catch {
    return null;
  }
};
