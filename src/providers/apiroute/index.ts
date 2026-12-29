import { discover_openai_models } from '../discovery.ts';
import type { provider_definition } from '../types.ts';

export const provider = {
  image: { adapter: 'openai' },
  discover: (settings, signal) => discover_openai_models(settings, signal),
  id: 'apiroute',
  label: 'API Route',
  aliases: ['api_route', 'api-route'],
  accent: '#ff9f6b',
  logo: 'apiroute.png',
  max_tokens: true,
  connection: { keys: ['API_ROUTE_API_KEY', 'APIROUTE_API_KEY'], base: 'API_ROUTE_BASE_URL', model: 'API_ROUTE_MODEL', required: true },
  manual_env_extras: ['APIROUTE_MANUAL_MODELS'],
  settings: env => ({
    protocol: 'openai',
    address: env.API_ROUTE_BASE_URL || 'https://www.api-route.com/v1',
    key: env.API_ROUTE_API_KEY || env.APIROUTE_API_KEY,
    name: env.API_ROUTE_MODEL || env.APIROUTE_MODEL || 'gpt-5.4-mini'
  })
} satisfies provider_definition;
