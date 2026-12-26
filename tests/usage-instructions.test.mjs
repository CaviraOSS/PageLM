import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, lstatSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  normalize_provider, provider_has, provider_label, provider_connection_envs,
  provider_custom_base, generate_with
} from '../dist/providers/llm/index.js';
import { validate_provider_config, list_models, provider_summaries } from '../dist/providers/llm/models.js';
import { provider_branding } from '../dist/providers/llm/branding.js';
import {
  instruction_templates, save_custom_instructions, read_custom_instructions, custom_instruction_block
} from '../dist/providers/llm/instructions.js';
import {
  record_usage, usage_summary, save_model_rate, reset_model_rate,
  save_default_rate, reset_default_rate, DEFAULT_RATE
} from '../dist/providers/llm/usage.js';
import { embeddings } from '../dist/providers/embeddings/index.js';
import { image_adapter } from '../dist/providers/images/index.js';

const temp_env = (extra = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'pagelm-usage-'));
  return {
    dir,
    env: {
      PAGELM_INSTRUCTIONS_PATH: join(dir, 'custom-instructions.json'),
      PAGELM_USAGE_DB: join(dir, 'usage.sqlite'),
      PAGELM_PRICING_PATH: join(dir, 'pricing.json'),
      MODEL_CONFIG_PATH: join(dir, 'models.config.json'),
      ...extra
    },
    cleanup: () => rmSync(dir, { recursive: true, force: true })
  };
};

test('b16a and infistar provider registration, aliases, branding and validation', () => {
  assert.equal(normalize_provider('infistar_cc'), 'infistar');
  assert.equal(normalize_provider('infistar.cc'), 'infistar');
  assert.equal(normalize_provider('infistar-cc'), 'infistar');
  assert.equal(normalize_provider('b16a.cc'), 'b16a');
  assert.equal(normalize_provider(' B16A '), 'b16a');
  assert.equal(provider_has('infistar'), true);
  assert.equal(provider_has('b16a'), true);
  assert.equal(provider_label('infistar'), 'Infistar CC');
  assert.equal(provider_label('b16a'), 'B16A');
  assert.deepEqual(provider_connection_envs('infistar').keys, ['INFISTAR_API_KEY']);
  assert.equal(provider_connection_envs('infistar').base, 'INFISTAR_BASE_URL');
  assert.equal(provider_connection_envs('b16a').model, 'B16A_MODEL');
  assert.equal(provider_custom_base('b16a', { B16A_BASE_URL: 'http://127.0.0.1:1234/v1' }), true);
  assert.equal(provider_custom_base('b16a', {}), false);
  assert.equal(provider_branding('b16a').accent, '#f6b85c');
  assert.equal(provider_branding('b16a').logo, '/provider-logos/b16a.svg');
  assert.equal(provider_branding('infistar').accent, '#7cc8ff');
  assert.equal(provider_branding('infistar').logo, '/provider-logos/infistar.svg');

  const summaries = provider_summaries({ INFISTAR_API_KEY: 'x', B16A_API_KEY: 'y' });
  const infistar = summaries.providers.find(item => item.id === 'infistar');
  const b16a = summaries.providers.find(item => item.id === 'b16a');
  assert.equal(infistar?.label, 'Infistar CC');
  assert.equal(infistar?.configured, true);
  assert.equal(infistar?.defaultModel, 'gemini-3.5-flash');
  assert.equal(b16a?.label, 'B16A');
  assert.equal(b16a?.configured, true);
  assert.equal(b16a?.defaultModel, 'deepseek-v4.1-flash');

  assert.equal(validate_provider_config('infistar', { INFISTAR_API_KEY: 'x' }).id, 'infistar');
  assert.equal(validate_provider_config('b16a', { B16A_API_KEY: 'x', B16A_BASE_URL: 'http://127.0.0.1:1234/v1' }).id, 'b16a');
  assert.throws(() => validate_provider_config('b16a', { B16A_API_KEY: 'x', B16A_BASE_URL: 'http://example.com/v1' }), /invalid model url/);
  assert.throws(() => validate_provider_config('b16a', { B16A_BASE_URL: 'https://b16a.cc/v1' }), /model credentials missing/);
});

test('b16a and infistar model discovery uses OpenAI-compatible /models', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), auth: new Headers(init?.headers).get('authorization') });
    return new Response(JSON.stringify({ data: [{ id: 'deepseek-v4.1-flash' }, { id: 'extra-model' }] }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  try {
    const b16a = await list_models('b16a', {
      B16A_API_KEY: 'test', B16A_BASE_URL: 'https://b16a.cc/v1', MODEL_CONFIG_PATH: '/nonexistent/models.config.json'
    });
    assert.equal(calls[0].url, 'https://b16a.cc/v1/models');
    assert.equal(calls[0].auth, 'Bearer test');
    assert.equal(b16a.remoteError, null);
    assert.ok(b16a.models.some(model => model.id === 'deepseek-v4.1-flash'));
    assert.ok(b16a.models.some(model => model.id === 'extra-model'));

    const infistar = await list_models('infistar_cc', {
      INFISTAR_API_KEY: 'test', INFISTAR_BASE_URL: 'https://infistar.cc/v1', MODEL_CONFIG_PATH: '/nonexistent/models.config.json'
    });
    assert.equal(calls[1].url, 'https://infistar.cc/v1/models');
    assert.equal(infistar.provider, 'infistar');
    assert.equal(infistar.remoteError, null);
    assert.ok(infistar.models.some(model => model.id === 'gemini-3.5-flash'));
  } finally {
    globalThis.fetch = original;
  }
});

test('custom instructions save, validate, read and inject', () => {
  const { env, cleanup } = temp_env();
  try {
    assert.equal(instruction_templates.length, 6);
    assert.ok(instruction_templates.every(item => item.id && item.title && item.description && item.text));
    assert.deepEqual(read_custom_instructions(env), { enabled: false, text: '', updated: 0 });
    assert.equal(custom_instruction_block(env), '');

    const saved = save_custom_instructions({ enabled: true, text: '  Use concrete analogies.  ' }, env);
    assert.equal(saved.enabled, true);
    assert.equal(saved.text, 'Use concrete analogies.');
    assert.ok(saved.updated > 0);
    assert.equal(lstatSync(env.PAGELM_INSTRUCTIONS_PATH).mode & 0o777, 0o600);
    assert.deepEqual(read_custom_instructions(env), saved);

    const block = custom_instruction_block(env);
    assert.match(block, /<custom_instructions>/);
    assert.match(block, /Use concrete analogies\./);
    assert.match(block, /Output format requirements always take priority/);
    assert.equal(custom_instruction_block({}), '');

    save_custom_instructions({ enabled: false, text: 'Use concrete analogies.' }, env);
    assert.equal(custom_instruction_block(env), '');
    assert.throws(() => save_custom_instructions({ enabled: true, text: 'x'.repeat(8001) }, env), /too long/);
    assert.throws(() => save_custom_instructions({ enabled: true, text: 'bad\u0000text' }, env), /invalid characters/);
    assert.throws(() => save_custom_instructions({ enabled: true, text: 5 }, env), /text is required/);
  } finally {
    cleanup();
  }
});

test('usage ledger, cost estimates and editable pricing', () => {
  const { env, cleanup } = temp_env();
  try {
    record_usage({
      provider: 'b16a', model: 'deepseek-v4.1-flash',
      input_tokens: 1_000_000, output_tokens: 500_000, total_tokens: 1_500_000,
      estimated: false, source: 'text'
    }, env);
    let summary = usage_summary(env);
    assert.equal(summary.totals.requests, 1);
    assert.equal(summary.totals.input_tokens, 1_000_000);
    assert.equal(summary.totals.output_tokens, 500_000);
    assert.equal(summary.totals.total_tokens, 1_500_000);
    assert.equal(summary.totals.estimated_requests, 0);
    assert.equal(summary.totals.estimated_cost_usd, 0.49);
    assert.equal(summary.models.length, 1);
    assert.equal(summary.models[0].custom_rate, false);
    assert.equal(summary.models[0].cost_usd, 0.49);
    assert.equal(summary.recent.length, 1);
    assert.equal(summary.recent[0].provider, 'b16a');

    save_model_rate('b16a', 'deepseek-v4.1-flash', 1, 2, env);
    summary = usage_summary(env);
    assert.equal(summary.models[0].custom_rate, true);
    assert.equal(summary.models[0].input_per_million, 1);
    assert.equal(summary.models[0].output_per_million, 2);
    assert.equal(summary.totals.estimated_cost_usd, 2);
    assert.equal(summary.pricing.overrides.length, 1);

    reset_model_rate('b16a', 'deepseek-v4.1-flash', env);
    summary = usage_summary(env);
    assert.equal(summary.models[0].custom_rate, false);
    assert.equal(summary.totals.estimated_cost_usd, 0.49);

    record_usage({
      provider: 'custom', model: 'unknown-model',
      input_tokens: 1_000_000, output_tokens: 1_000_000, total_tokens: 2_000_000,
      estimated: true, source: 'text'
    }, env);
    summary = usage_summary(env);
    const unknown = summary.models.find(item => item.model === 'unknown-model');
    assert.equal(unknown.input_per_million, DEFAULT_RATE.input_per_million);
    assert.equal(unknown.output_per_million, DEFAULT_RATE.output_per_million);
    assert.equal(unknown.cost_usd, 2);
    assert.equal(summary.totals.estimated_requests, 1);

    save_default_rate(2, 3, env);
    summary = usage_summary(env);
    const unknown_custom = summary.models.find(item => item.model === 'unknown-model');
    assert.equal(unknown_custom.input_per_million, 2);
    assert.equal(unknown_custom.output_per_million, 3);
    assert.equal(unknown_custom.cost_usd, 5);
    assert.equal(summary.pricing.default_custom, true);

    reset_default_rate(env);
    summary = usage_summary(env);
    assert.equal(summary.pricing.default_custom, false);
    assert.deepEqual(summary.pricing.default, DEFAULT_RATE);
  } finally {
    cleanup();
  }
});

test('generate_with injects custom instructions and records reported usage', async () => {
  const { env, cleanup } = temp_env();
  const original = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) };
    return new Response(JSON.stringify({
      choices: [{ message: { content: 'Hello learner' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    save_custom_instructions({ enabled: true, text: 'Use analogies.' }, env);
    const usage_events = [];
    const content = await generate_with(
      'b16a', undefined, 'System rules', 'What is gravity?',
      { ...env, B16A_API_KEY: 'test', B16A_BASE_URL: 'https://b16a.cc/v1' },
      [], undefined, undefined, undefined, usage => usage_events.push(usage)
    );
    assert.equal(content, 'Hello learner');
    assert.equal(request.url, 'https://b16a.cc/v1/chat/completions');
    assert.equal(request.headers.get('authorization'), 'Bearer test');
    assert.equal(request.body.model, 'deepseek-v4.1-flash');
    assert.equal(typeof request.body.max_tokens, 'number');
    assert.match(request.body.messages[0].content, /System rules/);
    assert.match(request.body.messages[0].content, /<custom_instructions>/);
    assert.match(request.body.messages[0].content, /Use analogies\./);
    assert.equal(request.body.messages.at(-1).content, 'What is gravity?');
    assert.deepEqual(usage_events, [{ input_tokens: 10, output_tokens: 5, total_tokens: 15 }]);

    const summary = usage_summary(env);
    assert.equal(summary.totals.requests, 1);
    assert.equal(summary.totals.total_tokens, 15);
    assert.equal(summary.totals.estimated_requests, 0);
    assert.equal(summary.models[0].provider, 'b16a');
    assert.equal(summary.models[0].model, 'deepseek-v4.1-flash');
    assert.equal(summary.models[0].cost_usd, 0.000005);
  } finally {
    globalThis.fetch = original;
    cleanup();
  }
});

test('generate_with estimates tokens when provider omits usage', async () => {
  const { env, cleanup } = temp_env();
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    choices: [{ message: { content: 'Estimated answer' }, finish_reason: 'stop' }]
  }), { status: 200, headers: { 'content-type': 'application/json' } });
  try {
    const usage_events = [];
    const content = await generate_with(
      'infistar', undefined, 'System', 'Question',
      { ...env, INFISTAR_API_KEY: 'test', INFISTAR_BASE_URL: 'https://infistar.cc/v1' },
      [], undefined, undefined, undefined, usage => usage_events.push(usage)
    );
    assert.equal(content, 'Estimated answer');
    assert.equal(usage_events.length, 0);
    const summary = usage_summary(env);
    assert.equal(summary.totals.requests, 1);
    assert.equal(summary.totals.estimated_requests, 1);
    assert.ok(summary.totals.input_tokens > 0);
    assert.ok(summary.totals.output_tokens > 0);
    assert.equal(summary.totals.total_tokens, summary.totals.input_tokens + summary.totals.output_tokens);
    assert.equal(summary.recent[0].estimated, true);
    assert.equal(summary.models[0].provider, 'infistar');
    assert.equal(summary.models[0].model, 'gemini-3.5-flash');
  } finally {
    globalThis.fetch = original;
    cleanup();
  }
});

test('generate_with streaming captures final OpenAI usage chunk and requests include_usage', async () => {
  const { env, cleanup } = temp_env();
  const original = globalThis.fetch;
  let request;
  const encoder = new TextEncoder();
  globalThis.fetch = async (url, init) => {
    request = { url: String(url), body: JSON.parse(String(init?.body)) };
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n'));
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"lo"}}]}\n\n'));
        controller.enqueue(encoder.encode('data: {"choices":[],"usage":{"prompt_tokens":11,"completion_tokens":7,"total_tokens":18}}\n\n'));
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      }
    });
    return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  try {
    const tokens = [];
    const usage_events = [];
    const content = await generate_with(
      'b16a', undefined, 'System', 'Question',
      { ...env, B16A_API_KEY: 'test', B16A_BASE_URL: 'https://b16a.cc/v1' },
      [], undefined, undefined,
      token => tokens.push(token),
      usage => usage_events.push(usage)
    );
    assert.equal(content, 'Hello');
    assert.deepEqual(tokens, ['Hel', 'lo']);
    assert.equal(request.body.stream, true);
    assert.deepEqual(request.body.stream_options, { include_usage: true });
    assert.deepEqual(usage_events, [{ input_tokens: 11, output_tokens: 7, total_tokens: 18 }]);
    const summary = usage_summary(env);
    assert.equal(summary.totals.total_tokens, 18);
    assert.equal(summary.totals.estimated_requests, 0);
    assert.equal(summary.models[0].cost_usd, 0.000006);
  } finally {
    globalThis.fetch = original;
    cleanup();
  }
});

test('b16a and infistar embeddings and image adapter support', async () => {
  const original = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) };
    return new Response(JSON.stringify({ data: [{ index: 0, embedding: [0.1, 0.2] }] }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  try {
    const vectors = await embeddings({
      EMB_PROVIDER: 'infistar', INFISTAR_API_KEY: 'test',
      INFISTAR_BASE_URL: 'https://infistar.cc/v1', INFISTAR_EMBED_MODEL: 'embed-model'
    }).embed(['hello']);
    assert.equal(request.url, 'https://infistar.cc/v1/embeddings');
    assert.equal(request.headers.get('authorization'), 'Bearer test');
    assert.deepEqual(request.body, { model: 'embed-model', input: ['hello'] });
    assert.equal(vectors.length, 1);
    assert.equal(vectors[0].length, 2);
    assert.equal(image_adapter('b16a', { B16A_API_KEY: 'test' }), 'openai');
    assert.equal(image_adapter('infistar_cc', { INFISTAR_API_KEY: 'test' }), 'openai');
  } finally {
    globalThis.fetch = original;
  }
});
