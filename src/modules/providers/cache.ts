import { createHash } from 'node:crypto';
import { open_ecosystem_db } from '../ecosystem/db.ts';
import { read_policy } from './policy.ts';

export type env = Record<string, string | undefined>;
export type source_ref = { id: string; revision: number };

export type cache_entry = {
  cache_key: string;
  owner: string;
  provider: string;
  model: string;
  task: string;
  prompt_hash: string;
  sources_fingerprint: string;
  content: string;
  created_at: number;
  expires_at: number;
  hits: number;
  last_hit_at: number | null;
};

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export const hash_prompt = (input: {
  prompt: string;
  topic: string;
  history?: { role: string; content: string }[];
  schema?: Record<string, unknown>;
  task?: string;
}): string => sha256(JSON.stringify({
  prompt: input.prompt,
  topic: input.topic,
  history: (input.history || []).map(item => [item.role, item.content]),
  schema: input.schema || null,
  task: input.task || 'chat'
}));

export const sources_fingerprint = (refs?: source_ref[]): string => {
  const normalized = (refs || [])
    .filter(ref => ref && typeof ref.id === 'string')
    .map(ref => [ref.id, Number.isFinite(Number(ref.revision)) ? Math.floor(Number(ref.revision)) : 0] as const)
    .sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]);
  return sha256(JSON.stringify(normalized));
};

export const build_cache_key = (input: {
  owner: string;
  model: string;
  prompt_hash: string;
  sources_fingerprint: string;
}): string => sha256([input.owner, input.model, input.prompt_hash, input.sources_fingerprint].join('|'));

const map_row = (row: Record<string, unknown>): cache_entry => ({
  cache_key: String(row.cache_key),
  owner: String(row.owner),
  provider: String(row.provider),
  model: String(row.model),
  task: String(row.task),
  prompt_hash: String(row.prompt_hash),
  sources_fingerprint: String(row.sources_fingerprint),
  content: String(row.content),
  created_at: Number(row.created_at),
  expires_at: Number(row.expires_at),
  hits: Number(row.hits || 0),
  last_hit_at: row.last_hit_at === null || row.last_hit_at === undefined ? null : Number(row.last_hit_at)
});

export const cache_lookup = (input: { key: string; owner: string; env?: env; now?: number }): cache_entry | null => {
  const now = input.now ?? Date.now();
  const db = open_ecosystem_db(input.env);
  try {
    const row = db.prepare('select * from response_cache where cache_key = ? and owner = ?').get(input.key, input.owner) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (Number(row.expires_at) <= now) {
      db.prepare('delete from response_cache where cache_key = ? and owner = ?').run(input.key, input.owner);
      return null;
    }
    db.prepare('update response_cache set hits = hits + 1, last_hit_at = ? where cache_key = ? and owner = ?').run(now, input.key, input.owner);
    return map_row({ ...row, hits: Number(row.hits || 0) + 1, last_hit_at: now });
  } finally {
    db.close();
  }
};

export const cache_store = (input: {
  key: string;
  owner: string;
  provider: string;
  model: string;
  task: string;
  prompt_hash: string;
  sources_fingerprint: string;
  content: string;
  ttl_seconds?: number;
  max_entries?: number;
  env?: env;
  now?: number;
}) => {
  const now = input.now ?? Date.now();
  const policy = read_policy(input.env);
  const ttlSeconds = input.ttl_seconds ?? policy.cache.ttl_seconds ?? 3600;
  const maxEntries = Math.max(1, input.max_entries ?? policy.cache.max_entries ?? 500);
  if (ttlSeconds <= 0 || !input.content) return { stored: false, expires_at: 0 as const };
  const expires = now + ttlSeconds * 1000;
  const db = open_ecosystem_db(input.env);
  try {
    db.prepare(`insert into response_cache (cache_key, owner, provider, model, task, prompt_hash, sources_fingerprint, content, created_at, expires_at, hits, last_hit_at)
      values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, null)
      on conflict(cache_key) do update set provider = excluded.provider, model = excluded.model, task = excluded.task,
        prompt_hash = excluded.prompt_hash, sources_fingerprint = excluded.sources_fingerprint, content = excluded.content,
        created_at = excluded.created_at, expires_at = excluded.expires_at, owner = excluded.owner`)
      .run(input.key, input.owner, input.provider, input.model, input.task, input.prompt_hash, input.sources_fingerprint, input.content, now, expires);
    db.prepare('delete from response_cache where owner = ? and expires_at <= ?').run(input.owner, now);
    const count = Number((db.prepare('select count(*) as n from response_cache where owner = ?').get(input.owner) as Record<string, unknown> | undefined)?.n || 0);
    if (count > maxEntries) {
      db.prepare(`delete from response_cache where cache_key in (
        select cache_key from response_cache where owner = ? order by coalesce(last_hit_at, created_at) asc limit ?
      )`).run(input.owner, count - maxEntries);
    }
    return { stored: true, expires_at: expires };
  } finally {
    db.close();
  }
};

export const cache_stats = (owner: string | null, env: env = process.env, now = Date.now()) => {
  const db = open_ecosystem_db(env);
  try {
    const where = owner ? 'owner = ?' : '1 = 1';
    const params = owner ? [owner.slice(0, 128)] : [];
    const totals = db.prepare(`select count(*) as entries, coalesce(sum(hits), 0) as hits, coalesce(sum(length(content)), 0) as bytes,
      coalesce(sum(case when expires_at > ? then 1 else 0 end), 0) as active_entries,
      coalesce(sum(case when expires_at <= ? then 1 else 0 end), 0) as expired_entries,
      max(last_hit_at) as last_hit_at, max(created_at) as last_created_at
      from response_cache where ${where}`).get(now, now, ...params) as Record<string, unknown> | undefined;
    const models = db.prepare(`select provider, model, count(*) as entries, coalesce(sum(hits), 0) as hits, coalesce(sum(length(content)), 0) as bytes
      from response_cache where ${where} and expires_at > ? group by provider, model order by entries desc limit 20`).all(...params, now) as Array<Record<string, unknown>>;
    const policy = read_policy(env);
    return {
      generated_at: now,
      owner: owner || 'all',
      enabled: policy.cache.enabled,
      ttl_seconds: policy.cache.ttl_seconds,
      max_entries: policy.cache.max_entries,
      entries: Number(totals?.entries || 0),
      active_entries: Number(totals?.active_entries || 0),
      expired_entries: Number(totals?.expired_entries || 0),
      hits: Number(totals?.hits || 0),
      bytes: Number(totals?.bytes || 0),
      hit_ratio: 0,
      last_hit_at: totals?.last_hit_at ? Number(totals.last_hit_at) : null,
      last_created_at: totals?.last_created_at ? Number(totals.last_created_at) : null,
      models: models.map(row => ({
        provider: String(row.provider || ''),
        model: String(row.model || ''),
        entries: Number(row.entries || 0),
        hits: Number(row.hits || 0),
        bytes: Number(row.bytes || 0)
      }))
    };
  } finally {
    db.close();
  }
};

export const clear_cache = (owner: string | null, env: env = process.env) => {
  const db = open_ecosystem_db(env);
  try {
    const result = owner
      ? db.prepare('delete from response_cache where owner = ?').run(owner.slice(0, 128))
      : db.prepare('delete from response_cache').run();
    return { cleared: Number(result.changes || 0), scope: owner || 'all' };
  } finally {
    db.close();
  }
};

export const prune_cache = (env: env = process.env, now = Date.now()) => {
  const db = open_ecosystem_db(env);
  try {
    const result = db.prepare('delete from response_cache where expires_at <= ?').run(now);
    return { pruned: Number(result.changes || 0) };
  } finally {
    db.close();
  }
};
