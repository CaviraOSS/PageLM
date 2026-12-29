import { ProviderError, model_request_error, read_model_response, retryable_model_status, type usage_metrics } from './response.ts';
import { custom_instruction_block } from './instructions.ts';
import { record_usage } from './usage.ts';
import { ModelError, runtime_state, type env } from './state.ts';
import {
  normalize_provider, provider_connection_envs, provider_custom_base, provider_has, provider_ids, provider_label,
  provider_manual_env_names, provider_model_envs, provider_definition_for
} from './registry.ts';
import type { provider_settings as settings } from '../../providers/types.ts';

export {
  normalize_provider, provider_connection_envs, provider_custom_base, provider_has, provider_ids, provider_label,
  provider_manual_env_names, provider_model_envs
};

export const provider_settings = (provider: string, env: env = process.env): { id: string; settings: settings } => {
  const id = normalize_provider(provider);
  const definition = provider_definition_for(id);
  if (!definition) throw new ModelError('unsupported model provider');
  return { id, settings: definition.settings(env) };
};

export const generate_with = async (provider_input: string, model_input: string | undefined, prompt: string, topic: string, env: env = process.env, history: { role: string; content: string }[] = [], schema?: Record<string, unknown>, abort?: AbortSignal, on_token?: (text: string) => void, on_usage?: (usage: usage_metrics) => void) => {
  const provider = normalize_provider(provider_input);
  const definition = provider_definition_for(provider);
  if (!definition) throw new Error('unsupported model provider');
  const timeout_env = definition.timeout_env;
  const raw_timeout = timeout_env ? env[timeout_env] || '60000' : '60000', duration = Number(raw_timeout);
  if (!/^[1-9]\d*$/.test(raw_timeout) || !Number.isSafeInteger(duration) || duration > 2147483647) throw new Error(`invalid ${timeout_env || 'LLM_TIMEOUT_MS'}`);
  const timeout = AbortSignal.timeout(duration), signal = abort ? AbortSignal.any([abort, timeout]) : timeout;
  signal.throwIfAborted();
  const limit_name = definition.max_tokens_env && env[definition.max_tokens_env] ? definition.max_tokens_env : env.LLM_MAX_OUTPUT_TOKENS ? 'LLM_MAX_OUTPUT_TOKENS' : 'LLM_MAXTOK';
  const raw_limit = env[limit_name] || '16384';
  let limit = Number(raw_limit);
  if (!/^[1-9]\d*$/.test(raw_limit) || !Number.isSafeInteger(limit)) throw new Error(`invalid ${limit_name}`);
  const settings = definition.settings(env), { protocol, address, key, routing, proxy } = settings, local = protocol === 'ollama';
  let name = model_input ?? settings.name;
  const base = new URL(address);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
  if (base.username || base.password || base.search || base.hash || (base.protocol !== 'https:' && !((local || proxy || provider_custom_base(provider, env)) && base.protocol === 'http:' && loopback))) throw new Error('invalid model url');
  if (!local && !key && !(proxy && loopback)) throw new Error('model credentials missing');
  if (definition.catalog_models) {
    let models: Awaited<ReturnType<NonNullable<typeof definition.catalog_models>>> | undefined;
    try { models = await definition.catalog_models(base, key, signal); }
    catch (err) { signal.throwIfAborted(); if (!name) throw err; }
    const selected = name ? models?.find(model => model.id === name) : models?.find(model => !model.mode || model.mode === 'chat' || model.mode === 'responses');
    if (!name) name = selected?.id || '';
    if (!name) throw new Error('no chat model available');
    if (selected?.max) limit = Math.min(limit, selected.max);
  }
  const url = new URL(base);
  url.pathname = local ? '/api/chat' : `${base.pathname.replace(/\/+$/, '')}/${protocol === 'claude' ? 'messages' : 'chat/completions'}`;
  const effective_prompt = prompt + custom_instruction_block(env);
  const messages = [{ role: 'system', content: effective_prompt }, ...history, { role: 'user', content: topic }];
  const reasoning = definition.reasoning_env ? env[definition.reasoning_env] || definition.reasoning_defaults?.[name] || '' : '';
  if (reasoning && !['none', 'default', 'low', 'medium', 'high', 'xhigh'].includes(reasoning)) throw new Error(`invalid ${definition.reasoning_env || 'LLM_REASONING_EFFORT'}`);
  const stream_requested = typeof on_token === 'function';
  const plans: { stream: boolean; use_schema: boolean }[] = [];
  if (schema) {
    if (stream_requested) {
      plans.push({ stream: true, use_schema: true });
      plans.push({ stream: true, use_schema: false });
      plans.push({ stream: false, use_schema: true });
    } else plans.push({ stream: false, use_schema: true });
    plans.push({ stream: false, use_schema: false });
  } else {
    if (stream_requested) plans.push({ stream: true, use_schema: false });
    plans.push({ stream: false, use_schema: false });
  }
  const headers = { 'content-type': 'application/json', ...(protocol === 'claude' ? { 'x-api-key': key!, 'anthropic-version': '2023-06-01' } : key || (!local && proxy) ? { authorization: `Bearer ${key || 'no-key'}` } : {}) };
  for (let index = 0; index < plans.length; index++) {
    const plan = plans[index];
    signal.throwIfAborted();
    const active_schema = plan.use_schema ? schema : undefined;
    const body = protocol === 'claude'
      ? { model: name, system: effective_prompt, messages: messages.slice(1), max_tokens: limit, stream: plan.stream, ...(active_schema && { output_config: { format: { type: 'json_schema', schema: active_schema } } }) }
      : { model: name, messages, stream: plan.stream, ...(plan.stream && protocol === 'openai' && !local ? { stream_options: { include_usage: true } } : {}), ...(local ? { options: { num_predict: limit } } : definition.max_tokens || proxy ? { max_tokens: limit } : { max_completion_tokens: limit }), ...(routing && { provider: { require_parameters: true } }), ...(reasoning && { reasoning_effort: reasoning, include_reasoning: false }), ...(active_schema && (local ? { format: active_schema } : { response_format: { type: 'json_schema', json_schema: { name: 'lesson', strict: true, schema: active_schema } } })) };
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST', redirect: 'error', signal,
        headers: { ...headers, accept: plan.stream ? protocol === 'claude' || !local ? 'text/event-stream' : 'application/x-ndjson' : 'application/json' },
        body: JSON.stringify(body)
      });
    } catch (err) {
      if (signal.aborted) throw signal.reason ?? err;
      throw new ProviderError('model request failed', 'network');
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      if (retryable_model_status(response.status) && index < plans.length - 1) continue;
      throw model_request_error(response.status);
    }
    let captured_usage: usage_metrics | undefined;
    const capture_usage = (usage: usage_metrics) => {
      captured_usage = { ...captured_usage, ...usage };
      on_usage?.(usage);
    };
    const content = await read_model_response(response, { provider, protocol, local, schema: active_schema, on_token, on_usage: capture_usage, stream: plan.stream, response: definition.response });
    const estimate = (text: string) => Math.max(1, Math.ceil(text.length / 4));
    const input_text = [effective_prompt, ...history.map(item => `${item.role}: ${item.content}`), topic].join('\n');
    const input_tokens = captured_usage?.input_tokens ?? estimate(input_text);
    const output_tokens = captured_usage?.output_tokens ?? estimate(content);
    const total_tokens = captured_usage?.total_tokens ?? input_tokens + output_tokens;
    const estimated = !captured_usage || captured_usage.input_tokens === undefined || captured_usage.output_tokens === undefined;
    record_usage({ provider, model: name || 'default', input_tokens, output_tokens, total_tokens, estimated, source: 'text' }, env);
    return content;
  }
  throw new ProviderError('model request failed', 'request');
};

export const generate = async (prompt: string, topic: string, env: env = process.env, history: { role: string; content: string }[] = [], schema?: Record<string, unknown>, abort?: AbortSignal, on_token?: (text: string) => void, on_usage?: (usage: usage_metrics) => void) => {
  if (env === process.env) {
    const saved = runtime_state();
    if (saved.provider && saved.model) {
      const saved_provider = normalize_provider(saved.provider);
      if (provider_has(saved_provider) && saved.model.trim() && saved.model.length <= 200) {
        return generate_with(saved_provider, saved.model, prompt, topic, env, history, schema, abort, on_token, on_usage);
      }
    }
  }
  const requested = normalize_provider(env.LLM_PROVIDER || 'ollama');
  return generate_with(requested, undefined, prompt, topic, env, history, schema, abort, on_token, on_usage);
};
