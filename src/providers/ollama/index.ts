import { discover_ollama_models } from '../discovery.ts';
import type { provider_definition } from '../types.ts';

export const provider = {
  discover: (settings, signal) => discover_ollama_models(settings, signal),
  id: 'ollama',
  label: 'Ollama',
  accent: '#f4f4f2',
  connection: { keys: ['OLLAMA_API_KEY'], base: 'OLLAMA_BASE_URL', model: 'OLLAMA_MODEL', required: false },
  settings: env => ({
    protocol: 'ollama',
    address: env.OLLAMA_BASE_URL || 'http://localhost:11434',
    key: env.OLLAMA_API_KEY,
    name: env.OLLAMA_MODEL || 'llama4'
  })
} satisfies provider_definition;
