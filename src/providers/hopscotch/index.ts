import { openai_compatible } from '../openai-compatible.ts';

export const provider = openai_compatible({
  id: 'hopscotch',
  label: 'Hopscotch',
  prefix: 'HOPSCOTCH',
  address: 'https://api.hopscotchlabs.ai/v1',
  model: 'z-ai/glm-5.3',
  accent: '#ffd36e'
});
