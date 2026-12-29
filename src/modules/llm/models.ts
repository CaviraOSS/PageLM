import {
  provider_has, provider_ids, provider_label, provider_manual_env_names, provider_settings, provider_connection_envs, normalize_provider, provider_custom_base
} from './index.ts';
import { provider_definition_for } from './registry.ts';
import type { provider_model } from '../../providers/types.ts';
import { provider_branding } from './branding.ts';
import {
  ModelError, add_runtime_manual, env_list, read_model_config, remove_runtime_manual, runtime_state, save_selection, valid_model_name,
  type env, type model_entry
} from './state.ts';

export { ModelError } from './state.ts';
export { runtime_state } from './state.ts';

type settings = { protocol: 'ollama' | 'claude' | 'openai'; address: string; name: string; key?: string; routing?: boolean; proxy?: boolean };

// Paranoia in URL form: credentials in the URL, query/hash garbage, and plain http to
// anything that isn't localhost/proxy/custom-base can all get fucked. This is the gate
// between a saved setting and our server making a request somewhere stupid.
const validate_discovery = (provider: string, settings: settings, env: env): URL => {
  let base: URL;
  try { base = new URL(settings.address); } catch { throw new ModelError('invalid model url'); }
  const local = settings.protocol === 'ollama', proxy = !!settings.proxy;
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
  const custom_http = provider_custom_base(provider, env);
  if (base.username || base.password || base.search || base.hash || (base.protocol !== 'https:' && !((local || proxy || custom_http) && base.protocol === 'http:' && loopback))) throw new ModelError('invalid model url');
  if (!local && !settings.key && !(proxy && loopback)) throw new ModelError('model credentials missing');
  return base;
};

const discover_remote = async (provider: string, settings: settings, abort?: AbortSignal): Promise<model_entry[]> => {
  const definition = provider_definition_for(provider);
  if (!definition?.discover) throw new Error('model list unavailable');
  const timeout = AbortSignal.timeout(5000);
  const signal = abort ? AbortSignal.any([abort, timeout]) : timeout;
  signal.throwIfAborted();
  const models = await definition.discover(settings, signal);
  return models.map((model: provider_model) => ({
    id: model.id,
    source: 'provider' as const,
    ...(model.name ? { name: model.name } : {}),
    ...(model.mode ? { mode: model.mode } : {}),
    ...(model.max ? { max: model.max } : {}),
    ...(model.metadata ? { metadata: model.metadata } : {})
  }));
};

const add_entry = (list: model_entry[], seen: Set<string>, entry: model_entry) => {
  const id = entry.id.trim();
  if (!id || id.length > 200 || seen.has(id)) return;
  seen.add(id);
  list.push({ ...entry, id });
};

export const validate_provider_config = (provider: string, env: env = process.env) => {
  const id = normalize_provider(provider);
  if (!provider_has(id)) throw new ModelError('unsupported model provider');
  const resolved = provider_settings(id, env);
  validate_discovery(id, resolved.settings, env);
  return { id, settings: resolved.settings };
};

const default_model = (id: string, env: env) => {
  try { return provider_settings(id, env).settings.name || null; } catch { return null; }
};

/** The saved choice, or the provider set in the environment, which is what `generate` uses. */
const active_selection = (env: env): { provider: string | null; model: string | null } => {
  const saved = runtime_state();
  if (saved.provider && saved.model && provider_has(saved.provider)) return { provider: normalize_provider(saved.provider), model: saved.model };
  const id = normalize_provider(env.LLM_PROVIDER || '');
  return id && provider_has(id) ? { provider: id, model: default_model(id, env) } : { provider: null, model: null };
};

export const list_models = async (provider: string, env: env = process.env, abort?: AbortSignal) => {
  const id = normalize_provider(provider);
  if (!provider_has(id)) throw new ModelError('unsupported model provider');
  const resolved = provider_settings(id, env);
  const settings = resolved.settings;
  validate_discovery(id, settings, env);
  let remote: model_entry[] = [], remoteError: string | null = null;
  try {
    if (abort?.aborted) throw abort.reason ?? new Error('aborted');
    remote = await discover_remote(id, settings, abort);
  } catch (err) {
    if (abort?.aborted) throw abort.reason ?? err;
    remoteError = err instanceof Error && err.message ? err.message : 'model list unavailable';
  }
  // Remote catalogs fail like it's their job. Swallow that shit and still show hand-typed,
  // env and config models so settings isn't a dead end when a provider flakes.
  const list: model_entry[] = [], seen = new Set<string>();
  for (const entry of remote) add_entry(list, seen, entry);
  const state = runtime_state();
  for (const model of state.manual[id] || []) add_entry(list, seen, { id: model, source: 'manual' });
  for (const name of provider_manual_env_names(id)) {
    for (const model of env_list(env[name])) add_entry(list, seen, { id: model, source: 'manual' });
  }
  const config = read_model_config(env);
  for (const model of env_list(env.LLM_MANUAL_MODELS)) add_entry(list, seen, { id: model, source: 'configured' });
  for (const model of config.global) add_entry(list, seen, { id: model, source: 'configured' });
  for (const model of config.providers[id] || []) add_entry(list, seen, { id: model, source: 'configured' });
  if (settings.name) add_entry(list, seen, { id: settings.name, source: 'configured' });
  const active = active_selection(env);
  const activeProvider = active.provider === id;
  return {
    provider: id,
    models: list,
    activeModel: activeProvider ? active.model : null,
    activeProvider,
    remoteError
  };
};

const has_value = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

export const provider_summaries = (env: env = process.env) => {
  const { provider: active_provider, model: active_model } = active_selection(env);
  return {
    activeProvider: active_provider,
    activeModel: active_model,
    providers: provider_ids().map(id => {
      const connection = provider_connection_envs(id)!;
      return {
        id,
        label: provider_label(id),
        ...provider_branding(id),
        selected: active_provider === id,
        defaultModel: default_model(id, env),
        keyRequired: connection.required,
        configured: connection.required ? connection.keys.some(key => has_value(env[key])) : true
      };
    })
  };
};

export const select_model = (provider: string, model: unknown, _env: env = process.env) => {
  const id = normalize_provider(String(provider || ''));
  if (!provider_has(id)) throw new ModelError('unsupported model provider');
  const name = valid_model_name(model);
  save_selection(id, name);
  return { provider: id, model: name };
};

export const add_manual_model = (provider: string, model: unknown): string[] => {
  const id = normalize_provider(String(provider || ''));
  if (!provider_has(id)) throw new ModelError('unsupported model provider');
  const name = valid_model_name(model);
  return add_runtime_manual(id, name);
};

export const remove_manual_model = (provider: string, model: unknown): string[] => {
  const id = normalize_provider(String(provider || ''));
  if (!provider_has(id)) throw new ModelError('unsupported model provider');
  const name = valid_model_name(model);
  return remove_runtime_manual(id, name);
};
