import * as fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { open_db } from '../../modules/db/sqlite.ts';

type env = Record<string, string | undefined>;
export type token_usage = { input_tokens?: number; output_tokens?: number; total_tokens?: number; estimated?: boolean };
export type usage_entry = { provider: string; model: string; input_tokens: number; output_tokens: number; total_tokens?: number; estimated?: boolean; source?: string };
type rate = { input_per_million: number; output_per_million: number };
type rate_override = rate & { provider: string; model: string; updated: number };
type pricing_file = { default_rate?: rate; models: rate_override[] };

export const TOKENS_PER_MILLION = 1_000_000;
export const DEFAULT_RATE: rate = { input_per_million: 0.5, output_per_million: 1.5 };

// Reference rates are deliberately editable estimates, not provider invoices.
const reference_rate = (model: string): rate | null => {
  const name = model.toLowerCase();
  if (/deepseek/.test(name)) return { input_per_million: 0.28, output_per_million: 0.42 };
  if (/gemini/.test(name)) return { input_per_million: 0.3, output_per_million: 2.5 };
  if (/claude/.test(name)) return { input_per_million: 3, output_per_million: 15 };
  if (/gpt/.test(name)) return { input_per_million: 0.4, output_per_million: 1.6 };
  if (/qwen/.test(name)) return { input_per_million: 0.15, output_per_million: 0.6 };
  if (/grok/.test(name)) return { input_per_million: 0.3, output_per_million: 0.5 };
  if (/llama|mistral|gemma/.test(name)) return { input_per_million: 0.1, output_per_million: 0.2 };
  return null;
};

const pricing_path = (env: env) => env.PAGELM_PRICING_PATH ? resolve(env.PAGELM_PRICING_PATH) : join(process.cwd(), 'storage', 'pricing.json');
const round_rate = (value: number) => Math.round(value * 1_000_000) / 1_000_000;
const round_cost = (value: number) => Math.round(value * 1_000_000) / 1_000_000;

const valid_rate = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 10000) throw new Error('invalid pricing rate');
  return round_rate(value);
};
const valid_rate_pair = (input: unknown, output: unknown): rate => ({ input_per_million: valid_rate(input), output_per_million: valid_rate(output) });
const valid_label = (value: unknown, max: number) => {
  if (typeof value !== 'string') throw new Error('invalid pricing model');
  const text = value.trim();
  if (!text || text.length > max || /[\u0000-\u001f\u007f]/.test(text)) throw new Error('invalid pricing model');
  return text;
};

const read_pricing = (env: env = process.env): pricing_file => {
  try {
    const file = pricing_path(env);
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat || !stat.isFile() || stat.size > 128 * 1024) return { models: [] };
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return { models: [] };
    const value = parsed as { default_rate?: unknown; models?: unknown };
    const result: pricing_file = { models: [] };
    if (value.default_rate && typeof value.default_rate === 'object') {
      const raw = value.default_rate as { input_per_million?: unknown; output_per_million?: unknown };
      try { result.default_rate = valid_rate_pair(raw.input_per_million, raw.output_per_million); } catch {}
    }
    if (Array.isArray(value.models)) {
      for (const item of value.models) {
        if (!item || typeof item !== 'object') continue;
        const raw = item as Record<string, unknown>;
        try {
          result.models.push({
            provider: valid_label(raw.provider, 60),
            model: valid_label(raw.model, 200),
            ...valid_rate_pair(raw.input_per_million, raw.output_per_million),
            updated: typeof raw.updated === 'number' && Number.isFinite(raw.updated) ? raw.updated : 0
          });
        } catch {}
      }
    }
    return result;
  } catch {
    return { models: [] };
  }
};

const write_pricing = (config: pricing_file, env: env = process.env) => {
  const file = pricing_path(env);
  fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('pricing file cannot be a symlink');
  const temp = `${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(temp, JSON.stringify(config), { mode: 0o600 });
    fs.renameSync(temp, file);
    fs.chmodSync(file, 0o600);
  } catch (err) {
    fs.rmSync(temp, { force: true });
    throw err;
  }
};

export const save_model_rate = (provider_input: unknown, model_input: unknown, input_input: unknown, output_input: unknown, env: env = process.env) => {
  const provider = valid_label(provider_input, 60);
  const model = valid_label(model_input, 200);
  const rate = valid_rate_pair(input_input, output_input);
  const config = read_pricing(env);
  const next: rate_override = { provider, model, ...rate, updated: Date.now() };
  const index = config.models.findIndex(item => item.provider === provider && item.model === model);
  if (index >= 0) config.models[index] = next;
  else config.models.push(next);
  write_pricing(config, env);
  return next;
};

export const reset_model_rate = (provider_input: unknown, model_input: unknown, env: env = process.env) => {
  const provider = valid_label(provider_input, 60);
  const model = valid_label(model_input, 200);
  const config = read_pricing(env);
  config.models = config.models.filter(item => !(item.provider === provider && item.model === model));
  write_pricing(config, env);
};

export const save_default_rate = (input_input: unknown, output_input: unknown, env: env = process.env) => {
  const config = read_pricing(env);
  config.default_rate = valid_rate_pair(input_input, output_input);
  write_pricing(config, env);
  return config.default_rate;
};

export const reset_default_rate = (env: env = process.env) => {
  const config = read_pricing(env);
  delete config.default_rate;
  write_pricing(config, env);
};

const token_value = (value: unknown): number | undefined => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
  return Math.min(1_000_000_000_000, Math.round(value));
};

const ensure_usage_schema = (db: ReturnType<typeof open_db>) => {
  db.exec(`create table if not exists usage_events (
    id integer primary key autoincrement,
    at integer not null,
    provider text not null,
    model text not null,
    input_tokens integer not null default 0,
    output_tokens integer not null default 0,
    total_tokens integer not null default 0,
    estimated integer not null default 0,
    source text not null default 'text'
  ); create index if not exists usage_events_at on usage_events(at);`);
};

export const record_usage = (entry: usage_entry, env: env = process.env) => {
  if (env !== process.env && !env.PAGELM_USAGE_DB) return;
  try {
    const provider = valid_label(entry.provider, 60);
    const model = valid_label(entry.model, 200);
    const input = token_value(entry.input_tokens) ?? 0;
    const output = token_value(entry.output_tokens) ?? 0;
    const total = token_value(entry.total_tokens) ?? input + output;
    const source = typeof entry.source === 'string' && entry.source.trim() ? entry.source.trim().slice(0, 40) : 'text';
    const db = open_db('usage.sqlite', env.PAGELM_USAGE_DB);
    try {
      ensure_usage_schema(db);
      db.prepare('insert into usage_events (at, provider, model, input_tokens, output_tokens, total_tokens, estimated, source) values (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(Date.now(), provider, model, input, output, total, entry.estimated ? 1 : 0, source);
    } finally {
      db.close();
    }
  } catch (err) {
    console.error('usage record failed', err);
  }
};

export const usage_summary = (env: env = process.env) => {
  const db = open_db('usage.sqlite', env.PAGELM_USAGE_DB);
  let totals_row: Record<string, unknown> = {};
  let model_rows: Record<string, unknown>[] = [];
  let recent_rows: Record<string, unknown>[] = [];
  try {
    ensure_usage_schema(db);
    totals_row = (db.prepare(`select count(*) as requests,
      coalesce(sum(input_tokens), 0) as input_tokens,
      coalesce(sum(output_tokens), 0) as output_tokens,
      coalesce(sum(total_tokens), 0) as total_tokens,
      coalesce(sum(estimated), 0) as estimated_requests
      from usage_events`).get() || {}) as Record<string, unknown>;
    model_rows = db.prepare(`select provider, model, count(*) as requests,
      coalesce(sum(input_tokens), 0) as input_tokens,
      coalesce(sum(output_tokens), 0) as output_tokens,
      coalesce(sum(total_tokens), 0) as total_tokens,
      coalesce(sum(estimated), 0) as estimated_requests
      from usage_events group by provider, model order by sum(total_tokens) desc, model asc`).all() as unknown as Record<string, unknown>[];
    recent_rows = db.prepare(`select id, at, provider, model, input_tokens, output_tokens, total_tokens, estimated, source
      from usage_events order by at desc, id desc limit 25`).all() as unknown as Record<string, unknown>[];
  } finally {
    db.close();
  }
  const pricing = read_pricing(env);
  const default_rate = pricing.default_rate || DEFAULT_RATE;
  const rate_for = (provider: string, model: string) => {
    const override = pricing.models.find(item => item.provider === provider && item.model === model);
    if (override) return { ...override, custom: true };
    const reference = reference_rate(model);
    return reference ? { ...reference, custom: false } : { ...default_rate, custom: false };
  };
  const models = model_rows.map(row => {
    const provider = String(row.provider || '');
    const model = String(row.model || '');
    const input_tokens = Number(row.input_tokens || 0), output_tokens = Number(row.output_tokens || 0), total_tokens = Number(row.total_tokens || 0);
    const rate = rate_for(provider, model);
    const cost_usd = round_cost((input_tokens / TOKENS_PER_MILLION) * rate.input_per_million + (output_tokens / TOKENS_PER_MILLION) * rate.output_per_million);
    return {
      provider, model,
      requests: Number(row.requests || 0),
      input_tokens, output_tokens, total_tokens,
      estimated_requests: Number(row.estimated_requests || 0),
      input_per_million: rate.input_per_million,
      output_per_million: rate.output_per_million,
      custom_rate: rate.custom,
      cost_usd
    };
  });
  const totals = {
    requests: Number(totals_row.requests || 0),
    input_tokens: Number(totals_row.input_tokens || 0),
    output_tokens: Number(totals_row.output_tokens || 0),
    total_tokens: Number(totals_row.total_tokens || 0),
    estimated_requests: Number(totals_row.estimated_requests || 0),
    estimated_cost_usd: round_cost(models.reduce((sum, item) => sum + item.cost_usd, 0))
  };
  const recent = recent_rows.map(row => ({
    id: Number(row.id || 0),
    at: Number(row.at || 0),
    provider: String(row.provider || ''),
    model: String(row.model || ''),
    input_tokens: Number(row.input_tokens || 0),
    output_tokens: Number(row.output_tokens || 0),
    total_tokens: Number(row.total_tokens || 0),
    estimated: Boolean(Number(row.estimated || 0)),
    source: String(row.source || 'text')
  }));
  return {
    generated_at: Date.now(),
    totals,
    models,
    recent,
    pricing: {
      default: default_rate,
      default_custom: Boolean(pricing.default_rate),
      overrides: pricing.models.map(({ provider, model, input_per_million, output_per_million, updated }) => ({ provider, model, input_per_million, output_per_million, updated }))
    }
  };
};

export type usage_summary_data = ReturnType<typeof usage_summary>;
