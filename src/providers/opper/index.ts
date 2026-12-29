import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'opper',
  label: 'Opper',
  prefix: 'OPPER',
  address: 'https://api.opper.ai/v3/compat',
  model: 'claude-sonnet-4-6',
  accent: '#a8e6cf',
  logo: 'opper.png'
});
