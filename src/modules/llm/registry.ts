import { provider as ollama } from '../../providers/ollama/index.ts';
import { provider as openai } from '../../providers/openai/index.ts';
import { provider as gemini } from '../../providers/gemini/index.ts';
import { provider as litellm } from '../../providers/litellm/index.ts';
import { provider as rapidmlx } from '../../providers/rapidmlx/index.ts';
import { provider as claude } from '../../providers/claude/index.ts';
import { provider as openrouter } from '../../providers/openrouter/index.ts';
import { provider as requesty } from '../../providers/requesty/index.ts';
import { provider as cheaperinference } from '../../providers/cheaperinference/index.ts';
import { provider as grok } from '../../providers/grok/index.ts';
import { provider as minimax } from '../../providers/minimax/index.ts';
import { provider as apiroute } from '../../providers/apiroute/index.ts';
import { provider as leaflow } from '../../providers/leaflow/index.ts';
import { provider as atlara } from '../../providers/atlara/index.ts';
import { provider as atlascloud } from '../../providers/atlascloud/index.ts';
import { provider as bf16 } from '../../providers/bf16/index.ts';
import { provider as b16a } from '../../providers/b16a/index.ts';
import { provider as infistar } from '../../providers/infistar/index.ts';
import { provider as cloudgpu } from '../../providers/cloudgpu/index.ts';
import { provider as groq } from '../../providers/groq/index.ts';
import { provider as hopscotch } from '../../providers/hopscotch/index.ts';
import { provider as infer } from '../../providers/infer/index.ts';
import { provider as llmtr } from '../../providers/llmtr/index.ts';
import { provider as lunomi } from '../../providers/lunomi/index.ts';
import { provider as martllm } from '../../providers/martllm/index.ts';
import { provider as opper } from '../../providers/opper/index.ts';
import { provider as runcrate } from '../../providers/runcrate/index.ts';
import { provider as worldrouter } from '../../providers/worldrouter/index.ts';
import { manual_env_names } from './state.ts';
import type { provider_definition, provider_env } from '../../providers/types.ts';

// Order here is the order shown in setup and model pickers. Don't alphabetize this shit,
// people expect the ones they actually use first, not whatever tidy bullshit a clanker picked.
const definitions: provider_definition[] = [
  ollama, openai, gemini, litellm, rapidmlx, claude, openrouter, requesty, cheaperinference, grok, minimax, apiroute, leaflow,
  atlara, atlascloud, bf16, b16a, infistar, cloudgpu, groq, hopscotch, infer, llmtr, lunomi, martllm, opper, runcrate, worldrouter
];

const by_id = new Map(definitions.map(provider => [provider.id, provider]));
// Old configs and env files spell provider names like ass. Keep aliases so some poor
// bastard's existing setup doesn't explode because they typed an underscore once.
const aliases = new Map<string, string>();
for (const provider of definitions) {
  for (const alias of provider.aliases || []) aliases.set(alias, provider.id);
}

export const normalize_provider = (requested: string) => {
  const id = requested.trim().toLowerCase();
  return aliases.get(id) || id;
};

export const provider_has = (provider: string) => by_id.has(normalize_provider(provider));
export const provider_ids = () => definitions.map(provider => provider.id);
export const provider_definition_for = (provider: string) => by_id.get(normalize_provider(provider));
export const provider_connection_envs = (provider: string) => provider_definition_for(provider)?.connection;
export const provider_label = (provider: string) => provider_definition_for(provider)?.label || provider;

export const provider_custom_base = (provider: string, env: provider_env) => {
  const base_env = provider_connection_envs(provider)?.base;
  return !!(base_env && env[base_env]);
};

export const provider_model_envs: Record<string, string> = Object.fromEntries(
  definitions.map(provider => [provider.id, provider.connection.model])
);

const manual_env_extras: Record<string, string[]> = Object.fromEntries(
  definitions.filter(provider => provider.manual_env_extras).map(provider => [provider.id, provider.manual_env_extras!])
);

export const provider_manual_env_names = (provider: string) => {
  const id = normalize_provider(provider);
  return manual_env_names(id, provider_model_envs[id], manual_env_extras);
};
