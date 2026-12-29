import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'infistar',
  label: 'Infistar CC',
  prefix: 'INFISTAR',
  address: 'https://infistar.cc/v1',
  model: 'gemini-3.5-flash',
  accent: '#7cc8ff',
  aliases: ['infistar_cc', 'infistar.cc', 'infistar-cc', 'infistarcc']
});
