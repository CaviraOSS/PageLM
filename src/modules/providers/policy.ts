import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { provider_has } from '../llm/registry.ts';
import { open_ecosystem_db } from '../ecosystem/db.ts';

export type env = Record<string, string | undefined>;

export const TASK_CATEGORIES = ['chat', 'smartnotes', 'research', 'exams', 'study', 'embeddings', 'automation'] as const;
export type task_category = typeof TASK_CATEGORIES[number];
export type budget_action = 'downgrade' | 'stop' | 'warn';
export type budget_period = 'daily' | 'monthly' | 'total';

export type budget_rule = { cap_usd: number; warn_percent: number; action: budget_action; period: budget_period };
export type fallback_entry = { provider: string; model?: string };
export type hybrid_mode = 'auto' | 'local_first' | 'cloud_first' | 'privacy_lock';

export type provider_policy = {
  version: 1;
  fallback_order: fallback_entry[];
  max_fallbacks: number;
  cost_aware: boolean;
  hybrid: {
    mode: hybrid_mode;
    local_providers: string[];
    cloud_providers: string[];
    embeddings_local: boolean;
    sensitive_tasks_local: boolean;
  };
  budgets: {
    enabled: boolean;
    default_cap_usd: number;
    warn_percent: number;
    action: budget_action;
    period: budget_period;
    tasks: Partial<Record<task_category, budget_rule>>;
  };
  cache: { enabled: boolean; ttl_seconds: number; max_entries: number };
  updated_at: number;
};

export class PolicyError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'PolicyError';
  }
}

const policy_path = (env: env) => env.PAGELM_PROVIDER_POLICY_PATH ? resolve(env.PAGELM_PROVIDER_POLICY_PATH) : join(process.cwd(), 'storage', 'provider-policy.json');

export const default_policy = (): provider_policy => ({
  version: 1,
  fallback_order: [],
  max_fallbacks: 3,
  cost_aware: true,
  hybrid: {
    mode: 'auto',
    local_providers: [],
    cloud_providers: [],
    embeddings_local: true,
    sensitive_tasks_local: true
  },
  budgets: {
    enabled: false,
    default_cap_usd: 5,
    warn_percent: 80,
    action: 'warn',
    period: 'daily',
    tasks: {}
  },
  cache: { enabled: true, ttl_seconds: 3600, max_entries: 500 },
  updated_at: 0
});

const budget_rule_schema = z.object({
  cap_usd: z.number().finite().min(0).max(100000),
  warn_percent: z.number().int().min(1).max(100).optional(),
  action: z.enum(['downgrade', 'stop', 'warn']).optional(),
  period: z.enum(['daily', 'monthly', 'total']).optional()
}).strict();

const fallback_schema = z.object({
  provider: z.string().trim().min(1).max(60),
  model: z.string().trim().min(1).max(200).optional()
}).strict();

const policy_patch_schema = z.object({
  fallback_order: z.array(fallback_schema).max(20).optional(),
  max_fallbacks: z.number().int().min(0).max(8).optional(),
  cost_aware: z.boolean().optional(),
  hybrid: z.object({
    mode: z.enum(['auto', 'local_first', 'cloud_first', 'privacy_lock']).optional(),
    local_providers: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
    cloud_providers: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
    embeddings_local: z.boolean().optional(),
    sensitive_tasks_local: z.boolean().optional()
  }).strict().optional(),
  budgets: z.object({
    enabled: z.boolean().optional(),
    default_cap_usd: z.number().finite().min(0).max(100000).optional(),
    warn_percent: z.number().int().min(1).max(100).optional(),
    action: z.enum(['downgrade', 'stop', 'warn']).optional(),
    period: z.enum(['daily', 'monthly', 'total']).optional(),
    tasks: z.record(z.string(), budget_rule_schema.nullable()).optional()
  }).strict().optional(),
  cache: z.object({
    enabled: z.boolean().optional(),
    ttl_seconds: z.number().int().min(0).max(30 * 86400).optional(),
    max_entries: z.number().int().min(1).max(100000).optional()
  }).strict().optional()
}).strict();

type policy_patch = z.infer<typeof policy_patch_schema>;

const clean_policy = (raw: unknown): provider_policy => {
  const base = default_policy();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const input = raw as Record<string, unknown>;
  if (typeof input.cost_aware === 'boolean') base.cost_aware = input.cost_aware;
  if (Number.isFinite(Number(input.max_fallbacks))) base.max_fallbacks = Math.max(0, Math.min(8, Math.floor(Number(input.max_fallbacks))));
  if (Array.isArray(input.fallback_order)) {
    base.fallback_order = input.fallback_order.slice(0, 20).flatMap(item => {
      if (!item || typeof item !== 'object') return [];
      const row = item as Record<string, unknown>;
      const provider = typeof row.provider === 'string' ? row.provider.trim() : '';
      if (!provider || provider.length > 60) return [];
      const model = typeof row.model === 'string' && row.model.trim() ? row.model.trim().slice(0, 200) : undefined;
      return [{ provider, ...(model ? { model } : {}) }];
    });
  }
  if (input.hybrid && typeof input.hybrid === 'object' && !Array.isArray(input.hybrid)) {
    const hybrid = input.hybrid as Record<string, unknown>;
    if (['auto', 'local_first', 'cloud_first', 'privacy_lock'].includes(String(hybrid.mode))) base.hybrid.mode = hybrid.mode as hybrid_mode;
    if (Array.isArray(hybrid.local_providers)) base.hybrid.local_providers = hybrid.local_providers.filter((value): value is string => typeof value === 'string' && value.length <= 60).slice(0, 30);
    if (Array.isArray(hybrid.cloud_providers)) base.hybrid.cloud_providers = hybrid.cloud_providers.filter((value): value is string => typeof value === 'string' && value.length <= 60).slice(0, 30);
    if (typeof hybrid.embeddings_local === 'boolean') base.hybrid.embeddings_local = hybrid.embeddings_local;
    if (typeof hybrid.sensitive_tasks_local === 'boolean') base.hybrid.sensitive_tasks_local = hybrid.sensitive_tasks_local;
  }
  if (input.budgets && typeof input.budgets === 'object' && !Array.isArray(input.budgets)) {
    const budgets = input.budgets as Record<string, unknown>;
    if (typeof budgets.enabled === 'boolean') base.budgets.enabled = budgets.enabled;
    if (Number.isFinite(Number(budgets.default_cap_usd))) base.budgets.default_cap_usd = Math.max(0, Math.min(100000, Number(budgets.default_cap_usd)));
    if (Number.isFinite(Number(budgets.warn_percent))) base.budgets.warn_percent = Math.max(1, Math.min(100, Math.floor(Number(budgets.warn_percent))));
    if (['downgrade', 'stop', 'warn'].includes(String(budgets.action))) base.budgets.action = budgets.action as budget_action;
    if (['daily', 'monthly', 'total'].includes(String(budgets.period))) base.budgets.period = budgets.period as budget_period;
    if (budgets.tasks && typeof budgets.tasks === 'object' && !Array.isArray(budgets.tasks)) {
      for (const [task, rule] of Object.entries(budgets.tasks as Record<string, unknown>)) {
        if (!TASK_CATEGORIES.includes(task as task_category) || !rule || typeof rule !== 'object') continue;
        const parsed = budget_rule_schema.safeParse(rule);
        if (!parsed.success) continue;
        base.budgets.tasks[task as task_category] = {
          cap_usd: parsed.data.cap_usd,
          warn_percent: parsed.data.warn_percent ?? base.budgets.warn_percent,
          action: parsed.data.action ?? base.budgets.action,
          period: parsed.data.period ?? base.budgets.period
        };
      }
    }
  }
  if (input.cache && typeof input.cache === 'object' && !Array.isArray(input.cache)) {
    const cache = input.cache as Record<string, unknown>;
    if (typeof cache.enabled === 'boolean') base.cache.enabled = cache.enabled;
    if (Number.isFinite(Number(cache.ttl_seconds))) base.cache.ttl_seconds = Math.max(0, Math.min(30 * 86400, Math.floor(Number(cache.ttl_seconds))));
    if (Number.isFinite(Number(cache.max_entries))) base.cache.max_entries = Math.max(1, Math.min(100000, Math.floor(Number(cache.max_entries))));
  }
  base.updated_at = Number.isFinite(Number(input.updated_at)) ? Number(input.updated_at) : 0;
  return base;
};

export const read_policy = (env: env = process.env): provider_policy => {
  try {
    return clean_policy(JSON.parse(readFileSync(policy_path(env), 'utf8')));
  } catch {
    return default_policy();
  }
};

const write_policy = (policy: provider_policy, env: env) => {
  const file = policy_path(env);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(policy, null, 2), { encoding: 'utf8', mode: 0o600 });
  try { chmodSync(temp, 0o600); } catch {}
  renameSync(temp, file);
};

const validate_fallback_providers = (entries: fallback_entry[]) => {
  for (const entry of entries) {
    if (!provider_has(entry.provider)) throw new PolicyError(`unsupported fallback provider: ${entry.provider}`);
  }
};

const validate_provider_lists = (patch: policy_patch) => {
  const lists = [patch.hybrid?.local_providers, patch.hybrid?.cloud_providers];
  for (const list of lists) {
    if (!list) continue;
    for (const id of list) if (!provider_has(id)) throw new PolicyError(`unsupported provider in hybrid policy: ${id}`);
  }
};

export const update_policy = (raw: unknown, env: env = process.env): provider_policy => {
  const parsed = policy_patch_schema.safeParse(raw);
  if (!parsed.success) throw new PolicyError(parsed.error.issues[0]?.message || 'invalid policy');
  const patch = parsed.data;
  if (patch.fallback_order) validate_fallback_providers(patch.fallback_order);
  validate_provider_lists(patch);
  if (patch.budgets?.tasks) {
    for (const task of Object.keys(patch.budgets.tasks)) {
      if (!TASK_CATEGORIES.includes(task as task_category)) throw new PolicyError(`unsupported task category: ${task}`);
    }
  }
  const current = read_policy(env);
  const next: provider_policy = {
    ...current,
    ...(patch.max_fallbacks !== undefined ? { max_fallbacks: patch.max_fallbacks } : {}),
    ...(patch.cost_aware !== undefined ? { cost_aware: patch.cost_aware } : {}),
    ...(patch.fallback_order ? { fallback_order: patch.fallback_order.map(entry => ({ provider: entry.provider, ...(entry.model ? { model: entry.model } : {}) })) } : {}),
    hybrid: { ...current.hybrid, ...(patch.hybrid || {}) },
    budgets: {
      ...current.budgets,
      ...(patch.budgets || {}),
      tasks: { ...current.budgets.tasks }
    } as provider_policy['budgets'],
    cache: { ...current.cache, ...(patch.cache || {}) },
    updated_at: Date.now()
  };
  if (patch.budgets?.tasks) {
    for (const [task, rule] of Object.entries(patch.budgets.tasks)) {
      if (rule === null) delete next.budgets.tasks[task as task_category];
      else next.budgets.tasks[task as task_category] = {
        cap_usd: rule.cap_usd,
        warn_percent: rule.warn_percent ?? next.budgets.warn_percent,
        action: rule.action ?? next.budgets.action,
        period: rule.period ?? next.budgets.period
      };
    }
  }
  write_policy(next, env);
  return next;
};

export const set_task_budget = (task_input: unknown, raw: unknown, env: env = process.env) => {
  const task = String(task_input || '');
  if (!TASK_CATEGORIES.includes(task as task_category)) throw new PolicyError('unsupported task category');
  const parsed = budget_rule_schema.safeParse(raw);
  if (!parsed.success) throw new PolicyError(parsed.error.issues[0]?.message || 'invalid budget rule');
  return update_policy({ budgets: { tasks: { [task]: parsed.data } } }, env);
};

export const clear_task_budget = (task_input: unknown, env: env = process.env) => {
  const task = String(task_input || '');
  if (!TASK_CATEGORIES.includes(task as task_category)) throw new PolicyError('unsupported task category');
  return update_policy({ budgets: { tasks: { [task]: null } } }, env);
};

const round_usd = (value: number) => Math.round(value * 1_000_000) / 1_000_000;

export const period_start = (period: budget_period, now: number): number => {
  if (period === 'total') return 0;
  const date = new Date(now);
  if (period === 'daily') return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
};

export const record_spend = (input: { owner: string; task: task_category; provider: string; model: string; cost_usd: number; input_tokens?: number; output_tokens?: number; source?: string }, env: env = process.env, now = Date.now()) => {
  const db = open_ecosystem_db(env);
  try {
    db.prepare('insert into budget_events (at, owner, task, provider, model, input_tokens, output_tokens, cost_usd, source) values (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(now, input.owner.slice(0, 128), input.task, input.provider.slice(0, 60), input.model.slice(0, 200), Math.max(0, Math.floor(input.input_tokens || 0)), Math.max(0, Math.floor(input.output_tokens || 0)), round_usd(Math.max(0, input.cost_usd || 0)), input.source?.slice(0, 40) || 'generation');
  } finally {
    db.close();
  }
};

export const spend_since = (owner: string, task: task_category | null, since: number, env: env = process.env) => {
  const db = open_ecosystem_db(env);
  try {
    const row = task
      ? db.prepare('select coalesce(sum(cost_usd), 0) as cost, coalesce(sum(input_tokens), 0) as input_tokens, coalesce(sum(output_tokens), 0) as output_tokens, count(*) as requests from budget_events where owner = ? and task = ? and at >= ?').get(owner.slice(0, 128), task, since) as Record<string, unknown> | undefined
      : db.prepare('select coalesce(sum(cost_usd), 0) as cost, coalesce(sum(input_tokens), 0) as input_tokens, coalesce(sum(output_tokens), 0) as output_tokens, count(*) as requests from budget_events where owner = ? and at >= ?').get(owner.slice(0, 128), since) as Record<string, unknown> | undefined;
    return {
      cost_usd: round_usd(Number(row?.cost || 0)),
      input_tokens: Number(row?.input_tokens || 0),
      output_tokens: Number(row?.output_tokens || 0),
      requests: Number(row?.requests || 0)
    };
  } finally {
    db.close();
  }
};

export const task_budget_rule = (policy: provider_policy, task: task_category): budget_rule => policy.budgets.tasks[task] || {
  cap_usd: policy.budgets.default_cap_usd,
  warn_percent: policy.budgets.warn_percent,
  action: policy.budgets.action,
  period: policy.budgets.period
};

export type budget_check = {
  allowed: boolean;
  action: 'allow' | 'warn' | 'downgrade' | 'stop';
  task: task_category;
  spent_usd: number;
  cap_usd: number;
  percent: number;
  period: budget_period;
  downgrade: boolean;
  warning: string | null;
  reason?: string;
};

export const check_budget = (input: { owner: string; task: task_category; estimated_cost_usd?: number }, env: env = process.env, now = Date.now()): budget_check => {
  const policy = read_policy(env);
  const rule = task_budget_rule(policy, input.task);
  if (!policy.budgets.enabled || rule.cap_usd <= 0 && !policy.budgets.enabled) {
    return { allowed: true, action: 'allow', task: input.task, spent_usd: 0, cap_usd: rule.cap_usd, percent: 0, period: rule.period, downgrade: false, warning: null };
  }
  const start = period_start(rule.period, now);
  const spent = spend_since(input.owner, input.task, start, env).cost_usd;
  const estimated = Math.max(0, Number(input.estimated_cost_usd) || 0);
  const projected = spent + estimated;
  const percent = rule.cap_usd > 0 ? Math.round((projected / rule.cap_usd) * 1000) / 10 : 100;
  const exceeded = rule.cap_usd <= 0 ? projected > 0 || spent > 0 : projected > rule.cap_usd || spent >= rule.cap_usd;
  const warningPercent = spent >= rule.cap_usd * (rule.warn_percent / 100) || percent >= rule.warn_percent;
  if (exceeded) {
    const warning = `${input.task} budget cap ($${rule.cap_usd}) reached for this ${rule.period} period (spent $${spent.toFixed(4)}).`;
    if (rule.action === 'stop') return { allowed: false, action: 'stop', task: input.task, spent_usd: spent, cap_usd: rule.cap_usd, percent, period: rule.period, downgrade: false, warning, reason: warning };
    if (rule.action === 'downgrade') return { allowed: true, action: 'downgrade', task: input.task, spent_usd: spent, cap_usd: rule.cap_usd, percent, period: rule.period, downgrade: true, warning };
    return { allowed: true, action: 'warn', task: input.task, spent_usd: spent, cap_usd: rule.cap_usd, percent, period: rule.period, downgrade: false, warning };
  }
  if (warningPercent) {
    return {
      allowed: true,
      action: 'warn',
      task: input.task,
      spent_usd: spent,
      cap_usd: rule.cap_usd,
      percent,
      period: rule.period,
      downgrade: false,
      warning: `${input.task} budget is at ${percent}% of the $${rule.cap_usd} ${rule.period} cap.`
    };
  }
  return { allowed: true, action: 'allow', task: input.task, spent_usd: spent, cap_usd: rule.cap_usd, percent, period: rule.period, downgrade: false, warning: null };
};

export const budget_status = (owner: string, env: env = process.env, now = Date.now()) => {
  const policy = read_policy(env);
  const db = open_ecosystem_db(env);
  let tasks: Array<Record<string, unknown>> = [];
  let recent: Array<Record<string, unknown>> = [];
  try {
    tasks = db.prepare('select task, provider, model, input_tokens, output_tokens, cost_usd, at, source from budget_events where owner = ? and at >= ? order by at desc limit 1000').all(owner.slice(0, 128), period_start('total', now)) as unknown as Array<Record<string, unknown>>;
    recent = db.prepare('select task, provider, model, input_tokens, output_tokens, cost_usd, at, source from budget_events where owner = ? order by at desc, id desc limit 15').all(owner.slice(0, 128)) as unknown as Array<Record<string, unknown>>;
  } finally {
    db.close();
  }
  const events = tasks.map(row => ({
    task: String(row.task || 'chat'),
    provider: String(row.provider || ''),
    model: String(row.model || ''),
    input_tokens: Number(row.input_tokens || 0),
    output_tokens: Number(row.output_tokens || 0),
    cost_usd: round_usd(Number(row.cost_usd || 0)),
    at: Number(row.at || 0),
    source: String(row.source || 'generation')
  }));
  const seen = new Set<string>(events.map(event => event.task));
  const seenKnown = [...seen].filter(task => TASK_CATEGORIES.includes(task as task_category)) as task_category[];
  const categories = [...new Set<task_category>([...TASK_CATEGORIES, ...seenKnown])];
  const taskStatuses = categories.map(task => {
    const rule = task_budget_rule(policy, task);
    const start = period_start(rule.period, now);
    const relevant = events.filter(event => event.task === task && event.at >= start);
    const spent = round_usd(relevant.reduce((sum, event) => sum + event.cost_usd, 0));
    const percent = rule.cap_usd > 0 ? Math.round((spent / rule.cap_usd) * 1000) / 10 : 0;
    const state = !policy.budgets.enabled ? 'disabled' : spent >= rule.cap_usd ? 'exceeded' : percent >= rule.warn_percent ? 'warning' : 'ok';
    return {
      task,
      ...rule,
      spent_usd: spent,
      remaining_usd: Math.max(0, round_usd(rule.cap_usd - spent)),
      percent,
      state,
      requests: relevant.length
    };
  });
  const defaultRule = task_budget_rule(policy, 'chat');
  const totalStart = period_start(policy.budgets.period, now);
  const totalSpent = round_usd(events.filter(event => event.at >= totalStart).reduce((sum, event) => sum + event.cost_usd, 0));
  return {
    generated_at: now,
    owner,
    enabled: policy.budgets.enabled,
    total: {
      spent_usd: totalSpent,
      cap_usd: policy.budgets.default_cap_usd,
      period: policy.budgets.period,
      action: policy.budgets.action,
      warn_percent: policy.budgets.warn_percent,
      percent: policy.budgets.default_cap_usd > 0 ? Math.round((totalSpent / policy.budgets.default_cap_usd) * 1000) / 10 : 0,
      state: !policy.budgets.enabled ? 'disabled' : totalSpent >= policy.budgets.default_cap_usd ? 'exceeded' : totalSpent >= policy.budgets.default_cap_usd * (policy.budgets.warn_percent / 100) ? 'warning' : 'ok'
    },
    tasks: taskStatuses,
    recent: recent.map(row => ({
      task: String(row.task || ''),
      provider: String(row.provider || ''),
      model: String(row.model || ''),
      input_tokens: Number(row.input_tokens || 0),
      output_tokens: Number(row.output_tokens || 0),
      cost_usd: round_usd(Number(row.cost_usd || 0)),
      at: Number(row.at || 0),
      source: String(row.source || 'generation')
    })),
    default_rule: defaultRule
  };
};
