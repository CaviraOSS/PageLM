import { read_json } from '../../providers/http.ts';
import type { provider_response } from '../../providers/types.ts';

export type provider_error_code = 'auth' | 'rate_limit' | 'request' | 'not_found' | 'unavailable' | 'network' | 'incomplete' | 'invalid';

export class ProviderError extends Error {
  constructor(message: string, readonly code: provider_error_code, readonly status?: number) {
    super(message);
    this.name = 'ProviderError';
  }
}

const request_error = (status?: number): ProviderError => {
  const code: provider_error_code = status === 401 || status === 403 ? 'auth'
    : status === 429 ? 'rate_limit'
    : status === 404 ? 'not_found'
    : status && status >= 500 ? 'unavailable'
    : 'request';
  return new ProviderError('model request failed', code, status);
};

export const model_request_error = (status: number) => request_error(status);
export const retryable_model_status = (status: number) => [400, 404, 405, 415, 422, 501].includes(status);

export type usage_metrics = { input_tokens?: number; output_tokens?: number; total_tokens?: number; estimated?: boolean };

type raw_usage = {
  prompt_tokens?: unknown;
  completion_tokens?: unknown;
  total_tokens?: unknown;
  input_tokens?: unknown;
  output_tokens?: unknown;
};

type payload = {
  done?: boolean;
  done_reason?: string;
  stop_reason?: string;
  error?: unknown;
  type?: string;
  delta?: { type?: string; stop_reason?: string; text?: string; content?: unknown; refusal?: unknown };
  content_block?: { type?: string; text?: string };
  message?: { content?: unknown; stop_reason?: string; usage?: raw_usage };
  usage?: raw_usage;
  prompt_eval_count?: unknown;
  eval_count?: unknown;
  choices?: { finish_reason?: string; text?: string; delta?: { content?: unknown; refusal?: unknown; extra_content?: { google?: { thought?: boolean } } }; message?: { refusal?: unknown; content?: unknown } }[];
  content?: { type?: string; text?: string }[];
};

const token_count = (value: unknown): number | undefined => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
  return Math.min(1_000_000_000_000, Math.round(value));
};

const extract_usage = (data: payload, protocol: 'ollama' | 'claude' | 'openai', local: boolean): usage_metrics => {
  const usage = data.usage || (protocol === 'claude' ? data.message?.usage : undefined);
  const result: usage_metrics = {};
  if (usage) {
    const input = token_count(usage.prompt_tokens ?? usage.input_tokens);
    const output = token_count(usage.completion_tokens ?? usage.output_tokens);
    const total = token_count(usage.total_tokens);
    if (input !== undefined) result.input_tokens = input;
    if (output !== undefined) result.output_tokens = output;
    if (total !== undefined) result.total_tokens = total;
    else if (input !== undefined && output !== undefined) result.total_tokens = input + output;
  }
  if (local) {
    const input = token_count(data.prompt_eval_count);
    const output = token_count(data.eval_count);
    if (input !== undefined) result.input_tokens = input;
    if (output !== undefined) result.output_tokens = output;
    if (input !== undefined && output !== undefined) result.total_tokens = input + output;
  }
  return result;
};

const join_parts = (content: unknown): string | undefined => {
  if (!Array.isArray(content)) return typeof content === 'string' ? content : undefined;
  return content.map((part: unknown) => typeof part === 'string' ? part : part && typeof part === 'object' && 'type' in part && part.type === 'text' && 'text' in part && typeof part.text === 'string' ? part.text : '').join('');
};

// Provider response quirk containment zone. Every vendor invents its own finish_reason,
// refusal shape and "no, it's totally done, trust me" lie. If it's truncated or refused,
// actually say so instead of handing back half a lobotomized answer.
const extract_nonstream = (data: payload, protocol: 'ollama' | 'claude' | 'openai', local: boolean, response: provider_response | undefined, schema?: Record<string, unknown>) => {
  if (data?.done_reason === 'length' || data?.stop_reason === 'max_tokens' || data?.choices?.[0]?.finish_reason === 'length' || (schema && (data?.stop_reason === 'refusal' || data?.choices?.[0]?.finish_reason === 'content_filter' || data?.choices?.[0]?.message?.refusal))) throw new ProviderError('incomplete model response', 'incomplete');
  let content = local ? data?.message?.content : protocol === 'claude'
    ? Array.isArray(data?.content) ? data.content.filter(part => part.type === 'text' && typeof part.text === 'string').map(part => part.text).join('') : undefined
    : data?.choices?.[0]?.message?.content;
  if (Array.isArray(content) && response?.array_content) content = join_parts(content);
  if (typeof content !== 'string' || content.length > 128000) throw new ProviderError('invalid model response', 'invalid');
  return { content, usage: extract_usage(data, protocol, local) };
};

type stream_options = {
  provider: string;
  protocol: 'ollama' | 'claude' | 'openai';
  local: boolean;
  schema?: Record<string, unknown>;
  on_token?: (text: string) => void;
  on_usage?: (usage: usage_metrics) => void;
  response?: provider_response;
};

const stream_error = (error: unknown): ProviderError => {
  const value = error && typeof error === 'object' ? error as { type?: unknown; status?: unknown; code?: unknown } : {};
  const type = typeof value.type === 'string' ? value.type.toLowerCase() : '';
  if (type.includes('rate_limit') || type.includes('rate limit') || type.includes('too_many_requests')) return new ProviderError('model request failed', 'rate_limit');
  if (type.includes('auth') || type.includes('permission') || type.includes('invalid_api_key')) return new ProviderError('model request failed', 'auth');
  if (type.includes('not_found')) return new ProviderError('model request failed', 'not_found');
  return new ProviderError('model request failed', 'request');
};

// SSE parsing hellscape: Claude sends event objects, Ollama sends blob-ish chunks, and
// some providers forget [DONE] because why the fuck would they follow a spec. Buffer
// lines, tolerate junk, and fail loudly if the stream dies mid-thought.
const read_stream = async (response: Response, options: stream_options, limit = 256000) => {
  const reader = response.body?.getReader();
  if (!reader) throw new ProviderError('invalid model response', 'invalid');
  const { protocol, local, schema, on_token, on_usage, response: response_flags } = options;
  const decoder = new TextDecoder();
  let bytes = 0, content = '', finish = '', refused = false, saw_content = false;
  let buffer = '', plain = '', plain_active = false;
  const data_lines: string[] = [];
  let usage: usage_metrics = {};
  const merge_usage = (data: payload) => {
    const next = extract_usage(data, protocol, local);
    if (next.input_tokens !== undefined) usage.input_tokens = next.input_tokens;
    if (next.output_tokens !== undefined) usage.output_tokens = next.output_tokens;
    if (next.total_tokens !== undefined) usage.total_tokens = next.total_tokens;
    else if (usage.input_tokens !== undefined && usage.output_tokens !== undefined) usage.total_tokens = usage.input_tokens + usage.output_tokens;
  };

  const append = (text: string) => {
    if (!text) return;
    saw_content = true;
    if (content.length + text.length > 128000) throw new ProviderError('invalid model response', 'invalid');
    content += text;
    on_token?.(text);
  };

  const consume = (data: payload) => {
    if (!data || typeof data !== 'object') throw new ProviderError('invalid model response', 'invalid');
    if (data.error) throw stream_error(data.error);
    merge_usage(data);
    if (protocol === 'claude') {
      if (data.type === 'error') throw stream_error(data.error || data);
      if (data.type === 'content_block_start' && data.content_block?.type === 'text' && typeof data.content_block.text === 'string') append(data.content_block.text);
      if (data.type === 'content_block_delta' && data.delta?.type === 'text_delta' && typeof data.delta.text === 'string') append(data.delta.text);
      const stop = data.type === 'message_delta' ? data.delta?.stop_reason : data.type === 'message_start' ? data.message?.stop_reason : undefined;
      if (stop === 'max_tokens') finish = 'length';
      if (stop === 'refusal') refused = true;
      return;
    }
    if (local) {
      if (data.done_reason === 'length') finish = 'length';
      if (data.message && 'content' in data.message) {
        if (typeof data.message.content !== 'string') throw new ProviderError('invalid model response', 'invalid');
        saw_content = true;
        append(data.message.content);
      }
      return;
    }
    const choice = data.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason === 'length') finish = 'length';
    if (choice.finish_reason === 'content_filter') refused = true;
    if (choice.delta?.refusal || choice.message?.refusal) refused = true;
    if (response_flags?.thought_content && choice.delta?.extra_content?.google?.thought === true) return;
    const piece = choice.delta && 'content' in choice.delta ? choice.delta.content : choice.message ? choice.message.content : choice.text;
    if (piece === undefined || piece === null) return;
    if (Array.isArray(piece) && !response_flags?.array_content) return;
    const text = Array.isArray(piece) ? join_parts(piece) : typeof piece === 'string' ? piece : undefined;
    if (text === undefined) throw new ProviderError('invalid model response', 'invalid');
    saw_content = true;
    append(text);
  };

  const flush_data = () => {
    if (!data_lines.length) return;
    const raw = data_lines.join('\n').trim();
    data_lines.length = 0;
    if (!raw || raw === '[DONE]') return;
    let parsed: payload;
    try { parsed = JSON.parse(raw) as payload; } catch { throw new ProviderError('invalid model response', 'invalid'); }
    consume(parsed);
  };

  const handle_line = (raw_line: string) => {
    const line = raw_line.endsWith('\r') ? raw_line.slice(0, -1) : raw_line;
    if (line === '') { flush_data(); return; }
    if (line.startsWith(':')) return;
    if (line.startsWith('data:')) {
      if (data_lines.length) {
        const existing = data_lines.join('\n').trim();
        if (existing === '[DONE]') flush_data();
        else {
          try { JSON.parse(existing); flush_data(); } catch {}
        }
      }
      plain_active = false; plain = '';
      data_lines.push(line.slice(5).trimStart());
      return;
    }
    if (/^(event|id|retry):/.test(line)) return;
    const trimmed = line.trim();
    if (!trimmed || trimmed === '[DONE]') return;
    plain_active = true;
    plain += (plain ? '\n' : '') + line;
    try {
      const parsed = JSON.parse(plain) as payload;
      plain = ''; plain_active = false;
      consume(parsed);
    } catch {}
  };

  try {
    for (;;) {
      let part: ReadableStreamReadResult<Uint8Array>;
      try {
        part = await reader.read();
      } catch (err) {
        if (err instanceof ProviderError || (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError'))) throw err;
        throw new ProviderError('model request failed', 'network');
      }
      if (part.done) break;
      bytes += part.value.length;
      if (bytes > limit) throw new ProviderError('model response too large', 'invalid');
      buffer += decoder.decode(part.value, { stream: true });
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        handle_line(line);
      }
    }
    buffer += decoder.decode();
    if (buffer) handle_line(buffer);
    flush_data();
    if (plain_active && plain.trim()) {
      try { consume(JSON.parse(plain) as payload); plain = ''; plain_active = false; } catch { throw new ProviderError('invalid model response', 'invalid'); }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (finish === 'length' || (schema && refused)) throw new ProviderError('incomplete model response', 'incomplete');
  if (!saw_content) throw new ProviderError('invalid model response', 'invalid');
  if (on_usage && Object.keys(usage).length) on_usage({ ...usage });
  return content;
};

export const read_model_response = async (response: Response, options: stream_options & { stream: boolean }) => {
  if (!options.stream) {
    let data: payload;
    try { data = await read_json(response) as payload; }
    catch (err) {
      if (err instanceof Error && err.message === 'model request failed') throw new ProviderError('model request failed', 'request');
      throw err;
    }
    const { content, usage } = extract_nonstream(data, options.protocol, options.local, options.response, options.schema);
    if (options.on_usage && Object.keys(usage).length) options.on_usage(usage);
    if (options.on_token && content) options.on_token(content);
    return content;
  }
  const content_type = (response.headers.get('content-type') || '').toLowerCase();
  if (content_type.includes('application/json') && !content_type.includes('ndjson') && !content_type.includes('event-stream')) {
    let data: payload;
    try { data = await read_json(response) as payload; }
    catch (err) {
      if (err instanceof Error && err.message === 'model request failed') throw new ProviderError('model request failed', 'request');
      throw err;
    }
    const { content, usage } = extract_nonstream(data, options.protocol, options.local, options.response, options.schema);
    if (options.on_usage && Object.keys(usage).length) options.on_usage(usage);
    if (options.on_token && content) options.on_token(content);
    return content;
  }
  return read_stream(response, options);
};
