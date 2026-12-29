export type provider_env = Record<string, string | undefined>;

export type provider_protocol = 'ollama' | 'claude' | 'openai';

export type provider_settings = {
  protocol: provider_protocol;
  address: string;
  name: string;
  key?: string;
  routing?: boolean;
  proxy?: boolean;
};

export type provider_connection = {
  keys: string[];
  base?: string;
  model: string;
  required: boolean;
};

export type provider_model_metadata = {
  family?: string;
  reasoning?: boolean;
  modalities?: { input?: string[]; output?: string[] };
};

export type provider_model = {
  id: string;
  name?: string;
  mode?: string;
  max?: number;
  metadata?: provider_model_metadata;
};

export type provider_image = {
  adapter: 'openai' | 'gemini';
  /** Environment variable overriding the model used when no model is selected. */
  model_env?: string;
  /** Default model when neither the environment nor a provider catalog picks one. */
  default_model?: string;
  /** Native image endpoint when it differs from the OpenAI-compatible base. */
  endpoint?: string;
};

export type provider_response = {
  /** Some routers return content as an array of typed text parts instead of a string. */
  array_content?: boolean;
  /** Gemini's OpenAI-compatible stream marks reasoning chunks with this flag. */
  thought_content?: boolean;
};

export type provider_definition = {
  id: string;
  label: string;
  aliases?: string[];
  connection: provider_connection;
  settings: (env: provider_env) => provider_settings;
  /** Lists models through the provider's native API. */
  discover?: (settings: provider_settings, signal: AbortSignal) => Promise<provider_model[]>;
  manual_env_extras?: string[];
  accent?: string;
  logo?: string;
  /** Compatible routers expect the legacy `max_tokens` field instead of `max_completion_tokens`. */
  max_tokens?: boolean;
  timeout_env?: string;
  max_tokens_env?: string;
  reasoning_env?: string;
  /** Exact model-id request defaults for providers that document them. No substring matching. */
  reasoning_defaults?: Record<string, string>;
  response?: provider_response;
  image?: provider_image;
  /** Open catalog used by providers whose proxy API cannot list models reliably. */
  catalog_models?: (base: URL, key: string | undefined, signal: AbortSignal) => Promise<provider_model[]>;
};
