import { discover_claude_models } from '../discovery.ts';
import type { provider_definition } from '../types.ts';

export const provider = {
  discover: (settings, signal) => discover_claude_models(settings, signal),
  id: 'claude',
  label: 'Claude',
  accent: '#e08b6b',
  connection: { keys: ['ANTHROPIC_API_KEY'], model: 'CLAUDE_MODEL', required: true },
  manual_env_extras: ['ANTHROPIC_MANUAL_MODELS'],
  settings: env => ({
    protocol: 'claude',
    address: 'https://api.anthropic.com/v1',
    key: env.ANTHROPIC_API_KEY,
    name: env.CLAUDE_MODEL || 'claude-sonnet-5-5'
  })
} satisfies provider_definition;
