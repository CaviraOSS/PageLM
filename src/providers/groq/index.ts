import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'groq',
  label: 'GROQ',
  prefix: 'GROQ',
  address: 'https://api.groq.com/openai/v1',
  model: 'openai/gpt-oss-120b',
  accent: '#ff6b4a'
});

Object.assign(provider, {
  timeout_env: 'GROQ_TIMEOUT_MS',
  max_tokens_env: 'GROQ_MAXTOK',
  reasoning_env: 'GROQ_REASONING_EFFORT',
  reasoning_defaults: { 'openai/gpt-oss-20b': 'low', 'openai/gpt-oss-120b': 'low' }
});
