import { randomUUID } from 'node:crypto';
import { open_ecosystem_db } from './db.ts';
import { assert_safe_mcp_url } from './mcp.ts';
import { decrypt_secret, encrypt_secret, sanitize_error_text } from '../providers/crypto.ts';
import { execute_text } from '../providers/engine.ts';
import { TASK_CATEGORIES, type task_category } from '../providers/policy.ts';
import { provider_has, normalize_provider } from '../llm/registry.ts';

export type env = Record<string, string | undefined>;

export class ToolError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'ToolError';
  }
}

export type tool_kind = 'http' | 'template' | 'model';

export type input_schema = {
  type?: 'object';
  properties?: Record<string, { type?: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object'; description?: string; maxLength?: number }>;
  required?: string[];
  additionalProperties?: boolean;
};

export type custom_tool = {
  id: string;
  name: string;
  description: string;
  kind: tool_kind;
  input_schema: input_schema;
  config: Record<string, unknown>;
  header_names: string[];
  enabled: boolean;
  created_at: number;
  updated_at: number;
};

type tool_secrets = { headers: Record<string, string> };

const CONTROL = /[\u0000-\u001f\u007f]/;
const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;

const parse_json = <T>(raw: unknown, fallback: T): T => {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
};

const clean_string = (value: unknown, max: number, required = false): string => {
  if (typeof value !== 'string') {
    if (!required) return '';
    throw new ToolError('a string value is required');
  }
  const trimmed = value.trim();
  if (required && !trimmed) throw new ToolError('a non-empty string value is required');
  if (trimmed.length > max || CONTROL.test(trimmed)) throw new ToolError('invalid string value');
  return trimmed;
};

const validate_input_schema = (raw: unknown): input_schema => {
  if (raw === undefined || raw === null) return { type: 'object', properties: {} };
  let value: unknown = raw;
  if (typeof raw === 'string') {
    if (raw.length > 16_000) throw new ToolError('input schema is too large');
    try { value = JSON.parse(raw); } catch { throw new ToolError('input schema must be valid JSON'); }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ToolError('input schema must be an object');
  const row = value as Record<string, unknown>;
  if (row.type !== undefined && row.type !== 'object') throw new ToolError('input schema must describe an object');
  const properties: input_schema['properties'] = {};
  if (row.properties !== undefined) {
    if (!row.properties || typeof row.properties !== 'object' || Array.isArray(row.properties)) throw new ToolError('invalid input schema properties');
    const entries = Object.entries(row.properties as Record<string, unknown>);
    if (entries.length > 40) throw new ToolError('too many input properties');
    for (const [key, prop] of entries) {
      if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,80}$/.test(key)) throw new ToolError('invalid input property name');
      if (!prop || typeof prop !== 'object' || Array.isArray(prop)) throw new ToolError('invalid input property schema');
      const item = prop as Record<string, unknown>;
      const type = item.type === undefined ? 'string' : String(item.type);
      if (!['string', 'number', 'integer', 'boolean', 'array', 'object'].includes(type)) throw new ToolError('unsupported input property type');
      properties[key] = {
        type: type as NonNullable<NonNullable<input_schema['properties']>[string]['type']>,
        ...(typeof item.description === 'string' ? { description: item.description.slice(0, 300) } : {}),
        ...(Number.isFinite(Number(item.maxLength)) ? { maxLength: Math.max(1, Math.min(100_000, Math.floor(Number(item.maxLength)))) } : {})
      };
    }
  }
  let required: string[] = [];
  if (row.required !== undefined) {
    if (!Array.isArray(row.required)) throw new ToolError('input schema required must be an array');
    required = row.required.filter((item): item is string => typeof item === 'string' && !!properties[item]).slice(0, 40);
  }
  const schema: input_schema = { type: 'object', properties, required };
  if (typeof row.additionalProperties === 'boolean') schema.additionalProperties = row.additionalProperties;
  if (JSON.stringify(schema).length > 16_000) throw new ToolError('input schema is too large');
  return schema;
};

const validate_headers = (raw: unknown): Record<string, string> => {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new ToolError('headers must be an object');
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > 20) throw new ToolError('too many headers');
  const result: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (!HEADER_NAME.test(key) || key.length > 80) throw new ToolError('invalid header name');
    if (typeof value !== 'string' || value.length > 4000 || /[\r\n\u0000]/.test(value)) throw new ToolError('invalid header value');
    result[key] = value;
  }
  return result;
};

const is_loopback = (hostname: string) => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname.toLowerCase());

const validate_tool_url = (raw: unknown): string => {
  if (typeof raw !== 'string' || !raw.trim()) throw new ToolError('URL is required');
  const value = raw.trim();
  if (value.length > 2048 || CONTROL.test(value)) throw new ToolError('invalid URL');
  let url: URL;
  try { url = new URL(value); } catch { throw new ToolError('invalid URL'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new ToolError('invalid URL');
  if (url.protocol === 'http:' && !is_loopback(url.hostname)) throw new ToolError('plain http is only allowed for loopback tool endpoints');
  if (url.hostname.endsWith('.local') || url.hostname.endsWith('.internal') || url.hostname === 'metadata.google.internal') throw new ToolError('internal hostnames are not allowed');
  return url.toString();
};

const validate_config = (kind: tool_kind, raw: unknown): { config: Record<string, unknown>; headers: Record<string, string> } => {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  if (kind === 'template') {
    const template = clean_string(input.template, 20_000, true);
    return { config: { template }, headers: {} };
  }
  if (kind === 'http') {
    const url = validate_tool_url(input.url);
    const method = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(String(input.method || 'GET').toUpperCase()) ? String(input.method || 'GET').toUpperCase() : 'GET';
    const headers = validate_headers(input.headers);
    const body_template = input.body_template === undefined ? '' : clean_string(input.body_template, 20_000);
    const timeoutRaw = Number(input.timeout_ms);
    const timeout_ms = Number.isFinite(timeoutRaw) && timeoutRaw >= 1000 && timeoutRaw <= 30_000 ? Math.round(timeoutRaw) : 15_000;
    return { config: { url, method, body_template, timeout_ms }, headers };
  }
  if (kind === 'model') {
    const prompt_template = clean_string(input.prompt_template ?? input.prompt, 20_000, true);
    const topic_template = input.topic_template === undefined ? '' : clean_string(input.topic_template, 20_000);
    const provider = input.provider ? normalize_provider(String(input.provider)) : '';
    if (provider && !provider_has(provider)) throw new ToolError('unsupported model provider');
    const model = input.model ? clean_string(input.model, 200) : '';
    const task = TASK_CATEGORIES.includes(input.task as task_category) ? String(input.task) : 'chat';
    const schema = input.schema && typeof input.schema === 'object' && !Array.isArray(input.schema) ? input.schema as Record<string, unknown> : null;
    if (schema && JSON.stringify(schema).length > 16_000) throw new ToolError('model response schema is too large');
    return {
      config: {
        prompt_template,
        topic_template,
        ...(provider ? { provider } : {}),
        ...(model ? { model } : {}),
        task,
        ...(schema ? { schema } : {})
      },
      headers: {}
    };
  }
  throw new ToolError('unsupported tool kind');
};

const map_tool = (row: Record<string, unknown>, headerNames: string[]): custom_tool => ({
  id: String(row.id),
  name: String(row.name),
  description: String(row.description || ''),
  kind: String(row.kind) as tool_kind,
  input_schema: parse_json<input_schema>(row.input_schema_json, { type: 'object', properties: {} }),
  config: parse_json<Record<string, unknown>>(row.config_json, {}),
  header_names: headerNames,
  enabled: Number(row.enabled) === 1,
  created_at: Number(row.created_at || 0),
  updated_at: Number(row.updated_at || 0)
});

const secrets_of = (row: Record<string, unknown>, env: env): tool_secrets => {
  if (typeof row.secrets_cipher === 'string' && row.secrets_cipher) {
    try {
      const parsed = JSON.parse(decrypt_secret(row.secrets_cipher, env)) as Partial<tool_secrets>;
      return { headers: parsed.headers || {} };
    } catch {
      return { headers: {} };
    }
  }
  return { headers: {} };
};

const get_row = (id: string, owner: string, env: env) => {
  const db = open_ecosystem_db(env);
  try {
    return db.prepare('select * from custom_tools where id = ? and owner = ?').get(id, owner.slice(0, 128)) as Record<string, unknown> | undefined;
  } finally {
    db.close();
  }
};

export const create_tool = (owner: string, input: Record<string, unknown>, env: env = process.env): custom_tool => {
  const name = clean_string(input.name, 80, true);
  if (!/^[A-Za-z0-9][A-Za-z0-9 _.-]*$/.test(name)) throw new ToolError('tool name may only contain letters, numbers, spaces, dots, dashes and underscores');
  const description = input.description === undefined ? '' : clean_string(input.description, 500);
  const kind = String(input.kind || '');
  if (!['http', 'template', 'model'].includes(kind)) throw new ToolError('tool kind must be http, template, or model');
  const inputSchema = validate_input_schema(input.inputSchema ?? input.input_schema);
  const { config, headers } = validate_config(kind as tool_kind, input.config ?? input);
  const secretsCipher = Object.keys(headers).length ? encrypt_secret(JSON.stringify({ headers }), env) : null;
  const id = randomUUID();
  const now = Date.now();
  const db = open_ecosystem_db(env);
  try {
    const count = Number((db.prepare('select count(*) as n from custom_tools where owner = ?').get(owner.slice(0, 128)) as Record<string, unknown>).n || 0);
    if (count >= 50) throw new ToolError('custom tool limit reached', 409);
    db.prepare(`insert into custom_tools (id, owner, name, description, kind, input_schema_json, config_json, secrets_cipher, enabled, created_at, updated_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`)
      .run(id, owner.slice(0, 128), name, description, kind, JSON.stringify(inputSchema), JSON.stringify(config), secretsCipher, now, now);
    const row = db.prepare('select * from custom_tools where id = ?').get(id) as Record<string, unknown>;
    return map_tool(row, Object.keys(headers));
  } finally {
    db.close();
  }
};

export const list_tools = (owner: string, env: env = process.env) => {
  const db = open_ecosystem_db(env);
  try {
    const rows = db.prepare('select * from custom_tools where owner = ? order by created_at asc').all(owner.slice(0, 128)) as Array<Record<string, unknown>>;
    const tools = rows.map(row => map_tool(row, Object.keys(secrets_of(row, env).headers)));
    const invocations = db.prepare('select at, kind, target_id, name, ok, duration_ms, error from tool_invocations where owner = ? order by id desc limit 20').all(owner.slice(0, 128)) as Array<Record<string, unknown>>;
    return {
      tools,
      invocations: invocations.map(row => ({
        at: Number(row.at || 0),
        kind: String(row.kind || ''),
        target_id: String(row.target_id || ''),
        name: String(row.name || ''),
        ok: Number(row.ok) === 1,
        duration_ms: Number(row.duration_ms || 0),
        error: row.error ? String(row.error) : null
      }))
    };
  } finally {
    db.close();
  }
};

export const get_tool = (id: string, owner: string, env: env = process.env) => {
  const row = get_row(id, owner, env);
  if (!row) return null;
  return map_tool(row, Object.keys(secrets_of(row, env).headers));
};

export const delete_tool = (id: string, owner: string, env: env = process.env) => {
  const db = open_ecosystem_db(env);
  try {
    const result = db.prepare('delete from custom_tools where id = ? and owner = ?').run(id, owner.slice(0, 128));
    if (!Number(result.changes || 0)) throw new ToolError('custom tool not found', 404);
    return { deleted: true, id };
  } finally {
    db.close();
  }
};

export const set_tool_enabled = (id: string, owner: string, enabled: boolean, env: env = process.env) => {
  const row = get_row(id, owner, env);
  if (!row) throw new ToolError('custom tool not found', 404);
  const db = open_ecosystem_db(env);
  try {
    db.prepare('update custom_tools set enabled = ?, updated_at = ? where id = ? and owner = ?').run(enabled ? 1 : 0, Date.now(), id, owner.slice(0, 128));
    const updated = db.prepare('select * from custom_tools where id = ?').get(id) as Record<string, unknown>;
    return map_tool(updated, Object.keys(secrets_of(updated, env).headers));
  } finally {
    db.close();
  }
};

const value_at = (input: Record<string, unknown>, path: string): unknown => {
  const lookup = (keys: string[]): unknown => {
    let current: unknown = input;
    for (const key of keys) {
      if (current === null || current === undefined || typeof current !== 'object') return undefined;
      if (!Object.prototype.hasOwnProperty.call(current, key)) return undefined;
      current = (current as Record<string, unknown>)[key];
    }
    return current;
  };
  const direct = lookup(path.split('.'));
  if (direct !== undefined) return direct;
  return path.startsWith('input.') ? lookup(path.slice(6).split('.')) : undefined;
};

const render_template = (template: string, input: Record<string, unknown>, encodeUrl = false): string => template.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_match, rawPath: string) => {
  const value = value_at(input, rawPath);
  const text = value === undefined || value === null ? '' : typeof value === 'string' ? value : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return encodeUrl ? encodeURIComponent(text) : text;
});

const validate_input = (schema: input_schema, raw: unknown): Record<string, unknown> => {
  const input = raw === undefined || raw === null ? {} : raw;
  if (typeof input !== 'object' || Array.isArray(input)) throw new ToolError('tool input must be an object');
  const record = input as Record<string, unknown>;
  const serialized = JSON.stringify(record);
  if (serialized.length > 100_000) throw new ToolError('tool input is too large');
  for (const key of schema.required || []) {
    if (record[key] === undefined || record[key] === null || record[key] === '') throw new ToolError(`missing required input: ${key}`);
  }
  for (const [key, prop] of Object.entries(schema.properties || {})) {
    if (record[key] === undefined) continue;
    const value = record[key];
    const type = prop.type || 'string';
    if (type === 'string' && typeof value !== 'string') throw new ToolError(`input ${key} must be a string`);
    if ((type === 'number' || type === 'integer') && (typeof value !== 'number' || !Number.isFinite(value))) throw new ToolError(`input ${key} must be a number`);
    if (type === 'integer' && typeof value === 'number' && !Number.isInteger(value)) throw new ToolError(`input ${key} must be an integer`);
    if (type === 'boolean' && typeof value !== 'boolean') throw new ToolError(`input ${key} must be a boolean`);
    if (type === 'array' && !Array.isArray(value)) throw new ToolError(`input ${key} must be an array`);
    if (type === 'object' && (!value || typeof value !== 'object' || Array.isArray(value))) throw new ToolError(`input ${key} must be an object`);
    if (typeof value === 'string' && value.length > (prop.maxLength || 20_000)) throw new ToolError(`input ${key} is too long`);
  }
  return record;
};

const read_limited = async (response: Response, maxBytes = 200_000) => {
  if (!response.body) return { text: '', truncated: false };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let truncated = false;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > maxBytes) {
        truncated = true;
        break;
      }
      chunks.push(part.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return { text: Buffer.concat(chunks).toString('utf8'), truncated };
};

const audit = (owner: string, toolId: string, name: string, ok: boolean, durationMs: number, error: string | null, env: env) => {
  try {
    const db = open_ecosystem_db(env);
    try {
      db.prepare('insert into tool_invocations (at, owner, kind, target_id, name, ok, duration_ms, error) values (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(Date.now(), owner.slice(0, 128), 'custom_tool', toolId, name.slice(0, 200), ok ? 1 : 0, Math.max(0, Math.round(durationMs)), error ? error.slice(0, 200) : null);
    } finally {
      db.close();
    }
  } catch { /* best-effort */ }
};

export const invoke_tool = async (id: string, owner: string, rawInput: unknown, env: env = process.env) => {
  const row = get_row(id, owner, env);
  if (!row) throw new ToolError('custom tool not found', 404);
  const tool = map_tool(row, Object.keys(secrets_of(row, env).headers));
  if (!tool.enabled) throw new ToolError('custom tool is disabled', 409);
  const input = validate_input(tool.input_schema, rawInput);
  const started = Date.now();
  try {
    let result: Record<string, unknown>;
    if (tool.kind === 'template') {
      result = { kind: 'template', text: render_template(String(tool.config.template || ''), input) };
    } else if (tool.kind === 'http') {
      const urlText = render_template(String(tool.config.url || ''), input, true);
      const url = await assert_safe_mcp_url(urlText);
      const secrets = secrets_of(row, env);
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(secrets.headers)) headers[key] = render_template(value, input).replace(/[\r\n]/g, '');
      const method = String(tool.config.method || 'GET');
      const bodyTemplate = String(tool.config.body_template || '');
      const body = bodyTemplate && !['GET', 'HEAD'].includes(method) ? render_template(bodyTemplate, input) : undefined;
      if (body && !headers['content-type'] && !headers['Content-Type']) headers['content-type'] = 'application/json';
      const timeoutMs = Math.max(1000, Math.min(30_000, Number(tool.config.timeout_ms) || 15_000));
      let response: Response;
      try {
        response = await fetch(url, { method, headers, body, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
      } catch (err) {
        throw new ToolError(err instanceof Error && err.name === 'TimeoutError' ? 'tool request timed out' : 'tool request failed', 502);
      }
      const { text, truncated } = await read_limited(response);
      let json: unknown = undefined;
      if ((response.headers.get('content-type') || '').includes('json')) {
        try { json = JSON.parse(text); } catch { /* leave text only */ }
      }
      const ok = response.ok;
      audit(owner, id, tool.name, ok, Date.now() - started, ok ? null : `HTTP ${response.status}`, env);
      result = {
        kind: 'http',
        ok,
        status: response.status,
        content_type: response.headers.get('content-type') || null,
        text,
        truncated,
        ...(json !== undefined ? { json } : {}),
        duration_ms: Date.now() - started
      };
    } else {
      const prompt = render_template(String(tool.config.prompt_template || ''), input);
      const renderedTopic = tool.config.topic_template ? render_template(String(tool.config.topic_template), input) : input.text && typeof input.text === 'string' ? input.text : JSON.stringify(input);
      const task = (TASK_CATEGORIES.includes(tool.config.task as task_category) ? tool.config.task : 'chat') as task_category;
      const execution = await execute_text({
        owner,
        task,
        prompt,
        topic: renderedTopic,
        provider: typeof tool.config.provider === 'string' ? tool.config.provider : undefined,
        model: typeof tool.config.model === 'string' ? tool.config.model : undefined,
        schema: tool.config.schema && typeof tool.config.schema === 'object' ? tool.config.schema as Record<string, unknown> : undefined,
        env
      });
      result = {
        kind: 'model',
        ok: true,
        content: execution.content,
        provider: execution.provider,
        model: execution.model,
        cached: execution.cached,
        latency_ms: execution.latency_ms,
        estimated_cost_usd: execution.estimated_cost_usd,
        tokens: { input: execution.input_tokens, output: execution.output_tokens }
      };
      audit(owner, id, tool.name, true, Date.now() - started, null, env);
    }
    return { tool: { id: tool.id, name: tool.name, kind: tool.kind }, result, duration_ms: Date.now() - started };
  } catch (err) {
    const message = sanitize_error_text(err, 'tool invocation failed');
    audit(owner, id, tool.name, false, Date.now() - started, message, env);
    throw err instanceof ToolError ? err : new ToolError(message, 502);
  }
};
