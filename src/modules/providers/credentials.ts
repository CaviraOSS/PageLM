import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { normalize_provider, provider_connection_envs, provider_has, provider_ids, provider_label } from '../llm/registry.ts';
import { credential_key_source, decrypt_secret, encrypt_secret, is_encrypted_secret } from './crypto.ts';

export type env = Record<string, string | undefined>;

type vault_entry = { provider: string; ciphertext: string; updated_at: number };
type vault_file = { version: 1; entries: Record<string, vault_entry> };

const CONTROL = /[\u0000-\u001f\u007f]/;
const ENV_KEY = /^[A-Z_][A-Z0-9_]*$/;

const vault_path = (env: env) => env.PAGELM_CREDENTIAL_VAULT_PATH ? resolve(env.PAGELM_CREDENTIAL_VAULT_PATH) : join(process.cwd(), 'storage', 'provider-credentials.vault.json');

const provider_for_key = (key: string): string => {
  for (const id of provider_ids()) {
    if (provider_connection_envs(id)?.keys.includes(key)) return id;
  }
  return key.toLowerCase().replace(/_api_key$/, '') || 'custom';
};

const parse_entries = (raw: unknown, env: env): { entries: Record<string, vault_entry>; migrated: boolean } => {
  const entries: Record<string, vault_entry> = {};
  let migrated = false;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { entries, migrated };
  const root = raw as Record<string, unknown>;
  const source = root.entries && typeof root.entries === 'object' && !Array.isArray(root.entries)
    ? root.entries as Record<string, unknown>
    : root;
  const now = Date.now();
  for (const [key, value] of Object.entries(source)) {
    if (key === 'version' || key === 'entries') continue;
    if (!ENV_KEY.test(key)) continue;
    let provider = provider_for_key(key);
    let ciphertext: string | null = null;
    let updated_at = now;
    if (typeof value === 'string' && value.trim()) {
      if (is_encrypted_secret(value)) ciphertext = value;
      else { ciphertext = encrypt_secret(value, env); migrated = true; }
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      const item = value as Record<string, unknown>;
      if (typeof item.provider === 'string' && item.provider.trim()) provider = normalize_provider(item.provider);
      if (Number.isFinite(Number(item.updated_at))) updated_at = Number(item.updated_at);
      const secret = [item.ciphertext, item.value, item.apiKey, item.plaintext].find(candidate => typeof candidate === 'string' && candidate.trim());
      if (typeof secret === 'string') {
        if (is_encrypted_secret(secret)) ciphertext = secret;
        else { ciphertext = encrypt_secret(secret, env); migrated = true; }
      }
    }
    if (ciphertext) entries[key] = { provider, ciphertext, updated_at };
  }
  return { entries, migrated };
};

const write_vault = (entries: Record<string, vault_entry>, env: env) => {
  const file = vault_path(env);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const content: vault_file = { version: 1, entries };
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(content, null, 2), { encoding: 'utf8', mode: 0o600 });
  try { chmodSync(temp, 0o600); } catch {}
  renameSync(temp, file);
  try { chmodSync(file, 0o600); } catch {}
};

const read_vault = (env: env): { entries: Record<string, vault_entry>; migrated: boolean } => {
  const file = vault_path(env);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { entries: {}, migrated: false };
    if (err instanceof SyntaxError) return { entries: {}, migrated: false };
    throw err;
  }
  const parsed = parse_entries(raw, env);
  if (parsed.migrated && Object.keys(parsed.entries).length) write_vault(parsed.entries, env);
  return parsed;
};

export const resolve_provider_key_name = (provider_input: string, requested?: string): { provider: string; keyName: string } => {
  const provider = normalize_provider(provider_input || '');
  if (!provider_has(provider)) throw new Error('unsupported model provider');
  const connection = provider_connection_envs(provider);
  if (!connection || !connection.keys.length) throw new Error('provider does not use an API key');
  const keyName = requested ? String(requested).trim() : connection.keys[0];
  if (!ENV_KEY.test(keyName) || !connection.keys.includes(keyName)) throw new Error('invalid credential key for provider');
  return { provider, keyName };
};

export const save_credential = (input: { provider?: unknown; apiKey?: unknown; keyName?: unknown }, env: env = process.env) => {
  const provider_input = typeof input.provider === 'string' ? input.provider : '';
  const { provider, keyName } = resolve_provider_key_name(provider_input, typeof input.keyName === 'string' ? input.keyName : undefined);
  const value = typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
  if (!value) throw new Error('api key is required');
  if (value.length > 4000 || CONTROL.test(value)) throw new Error('invalid api key');
  const current = read_vault(env);
  const now = Date.now();
  const entries = { ...current.entries, [keyName]: { provider, ciphertext: encrypt_secret(value, env), updated_at: now } };
  write_vault(entries, env);
  return {
    provider,
    keyName,
    configured: true,
    encrypted: true,
    algorithm: 'aes-256-gcm',
    updatedAt: now,
    migrated: current.migrated
  };
};

export const delete_credential = (provider_input: unknown, keyName_input?: unknown, env: env = process.env) => {
  const provider = normalize_provider(typeof provider_input === 'string' ? provider_input : '');
  if (!provider_has(provider)) throw new Error('unsupported model provider');
  const connection = provider_connection_envs(provider);
  const keyName = typeof keyName_input === 'string' && keyName_input.trim() ? keyName_input.trim() : null;
  if (keyName && (!connection?.keys.includes(keyName) || !ENV_KEY.test(keyName))) throw new Error('invalid credential key for provider');
  const current = read_vault(env);
  let removed = 0;
  const entries = { ...current.entries };
  for (const [key, entry] of Object.entries(entries)) {
    if (keyName ? key === keyName : entry.provider === provider) {
      delete entries[key];
      removed += 1;
    }
  }
  if (removed) write_vault(entries, env);
  return { provider, removed, encrypted: true };
};

export const import_environment_credentials = (env: env = process.env) => {
  const current = read_vault(env);
  const entries = { ...current.entries };
  const imported: string[] = [];
  const now = Date.now();
  for (const id of provider_ids()) {
    const connection = provider_connection_envs(id);
    if (!connection) continue;
    for (const key of connection.keys) {
      const raw = env[key];
      if (typeof raw !== 'string' || !raw.trim() || entries[key]) continue;
      entries[key] = { provider: id, ciphertext: encrypt_secret(raw.trim(), env), updated_at: now };
      imported.push(key);
    }
  }
  if (imported.length) write_vault(entries, env);
  return { imported: imported.length, providers: [...new Set(imported.map(provider_for_key))], migratedPlaintextEntries: current.migrated };
};

// In-memory overlay: decrypted vault keys are only handed to server-side provider calls, never to responses.
export const build_runtime_env = (env: env = process.env): env => {
  const { entries } = read_vault(env);
  const keys = Object.keys(entries);
  if (!keys.length) return env;
  const overlay: env = { ...env };
  for (const key of keys) {
    try {
      const value = decrypt_secret(entries[key].ciphertext, env);
      if (value) overlay[key] = value;
    } catch {
      // A vault entry encrypted under a different machine key is ignored instead of crashing provider setup.
    }
  }
  if (!overlay.PAGELM_USAGE_DB) overlay.PAGELM_USAGE_DB = join(process.cwd(), 'storage', 'usage.sqlite');
  return overlay;
};

export const credential_overview = (env: env = process.env) => {
  const { entries, migrated } = read_vault(env);
  const providers = provider_ids().map(id => {
    const connection = provider_connection_envs(id)!;
    const keys = connection.keys.map(key => {
      const vault = entries[key];
      const environment = typeof env[key] === 'string' && env[key]!.trim().length > 0;
      return {
        name: key,
        configured: !!vault || environment,
        source: vault ? 'vault' as const : environment ? 'environment' as const : 'none' as const,
        encryptedAtRest: !!vault
      };
    });
    const configuredKey = keys.find(key => key.configured);
    return {
      id,
      label: provider_label(id),
      keyRequired: connection.required,
      configured: connection.required ? keys.some(key => key.configured) : true,
      source: configuredKey?.source || 'none',
      encryptedAtRest: !!configuredKey?.encryptedAtRest,
      keys
    };
  });
  return {
    generatedAt: Date.now(),
    vault: {
      algorithm: 'aes-256-gcm',
      keySource: credential_key_source(env),
      entries: Object.keys(entries).length,
      migratedPlaintextEntries: migrated
    },
    providers
  };
};
