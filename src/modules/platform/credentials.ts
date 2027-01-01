// Secure credentials adapter.
//
// Tauri desktop: OS credential store via Rust `platform_credential_*` commands
// (Secret Service / macOS Keychain / Windows Credential Manager).
// Fallback (web/PWA, mobile, or unavailable OS store): PageLM's server-side
// AES-256-GCM encrypted vault at /api/v1/providers/credentials, which powers
// provider calls without ever returning plaintext secrets to the client.

import { invokeNative, isTauriRuntime } from './runtime.ts';
import {
  PlatformError,
  type CredentialOverviewEntry,
  type CredentialSaveResult,
  type NativeCredentialStatus,
} from './types.ts';

const PROVIDER_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const CREDENTIAL_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/;
const ENV_KEY_PATTERN = /^[A-Z_][A-Z0-9_]{0,63}$/;
const MAX_SECRET_LENGTH = 8192;

export interface CredentialStatusSummary {
  native: NativeCredentialStatus;
  fallback: {
    available: boolean;
    storage: 'server-vault';
    algorithm: 'aes-256-gcm';
  };
}

export interface ProviderKeyInput {
  provider: string;
  apiKey: string;
  keyName?: string;
}

export interface ProviderKeyLookup {
  provider: string;
  keyName?: string;
}

export interface ProviderKeyResult {
  value: string | null;
  storage: 'os-keychain' | 'server-vault' | 'unavailable';
  note?: string;
}

function validateSecret(secret: string): string {
  if (typeof secret !== 'string' || secret.length === 0 || secret.length > MAX_SECRET_LENGTH) {
    throw new PlatformError('invalid_credential', 'credential value must be 1-8192 characters');
  }
  for (const char of secret) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) {
      throw new PlatformError('invalid_credential', 'credential value must not contain control characters');
    }
  }
  return secret;
}

function validateCredentialName(name: string): string {
  if (typeof name !== 'string' || !CREDENTIAL_NAME_PATTERN.test(name)) {
    throw new PlatformError('invalid_credential_name', 'credential name is invalid');
  }
  return name;
}

function validateProvider(provider: string): string {
  if (typeof provider !== 'string' || !PROVIDER_PATTERN.test(provider)) {
    throw new PlatformError('invalid_provider', 'provider id is invalid');
  }
  return provider;
}

function validateKeyName(keyName: string | undefined): string | undefined {
  if (keyName === undefined) return undefined;
  if (typeof keyName !== 'string' || !ENV_KEY_PATTERN.test(keyName)) {
    throw new PlatformError('invalid_credential_name', 'provider key name is invalid');
  }
  return keyName;
}

function nativeAccountName(provider: string, keyName?: string): string {
  if (keyName) return keyName;
  return `provider-${provider}-api-key`;
}

async function nativeStatus(): Promise<NativeCredentialStatus> {
  if (!isTauriRuntime()) {
    return {
      available: false,
      backend: 'browser',
      message: 'Native OS credential store is unavailable in browser/PWA mode; using the PageLM server vault',
    };
  }
  try {
    return await invokeNative<NativeCredentialStatus>('platform_credential_status');
  } catch {
    return {
      available: false,
      backend: 'unavailable',
      message: 'OS credential store bridge is unavailable; using the PageLM server vault',
    };
  }
}

interface ServerEnvelope<T> {
  success?: boolean;
  message?: string;
  data?: T;
}

async function serverVaultRequest<T>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: Record<string, unknown>,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    throw new PlatformError('server_vault_unavailable', 'PageLM server vault is unreachable', error);
  }
  let payload: ServerEnvelope<T> | null = null;
  try {
    payload = (await response.json()) as ServerEnvelope<T>;
  } catch {
    payload = null;
  }
  if (!response.ok || !payload?.success) {
    throw new PlatformError(
      'server_vault_failed',
      payload?.message || `PageLM server vault request failed (${response.status})`,
    );
  }
  return payload.data as T;
}

export async function credentialStatus(): Promise<CredentialStatusSummary> {
  const native = await nativeStatus();
  return {
    native,
    fallback: {
      available: true,
      storage: 'server-vault',
      algorithm: 'aes-256-gcm',
    },
  };
}

/** Generic native-only secret storage for desktop app secrets. */
export async function setSecret(name: string, secret: string): Promise<{ name: string; storage: 'os-keychain'; encryptedAtRest: boolean }> {
  const account = validateCredentialName(name);
  const value = validateSecret(secret);
  const status = await nativeStatus();
  if (!status.available) {
    throw new PlatformError('secure_store_unavailable', status.message);
  }
  await invokeNative('platform_credential_set', { name: account, secret: value });
  return { name: account, storage: 'os-keychain', encryptedAtRest: true };
}

export async function getSecret(name: string): Promise<{ value: string | null; storage: 'os-keychain' | 'unavailable' }> {
  const account = validateCredentialName(name);
  const status = await nativeStatus();
  if (!status.available) return { value: null, storage: 'unavailable' };
  try {
    const value = await invokeNative<string | null>('platform_credential_get', { name: account });
    return { value: typeof value === 'string' ? value : null, storage: 'os-keychain' };
  } catch {
    return { value: null, storage: 'unavailable' };
  }
}

export async function deleteSecret(name: string): Promise<{ name: string; deleted: boolean }> {
  const account = validateCredentialName(name);
  const status = await nativeStatus();
  if (!status.available) return { name: account, deleted: false };
  try {
    const deleted = await invokeNative<boolean>('platform_credential_delete', { name: account });
    return { name: account, deleted: Boolean(deleted) };
  } catch {
    return { name: account, deleted: false };
  }
}

/**
 * Save a provider API key. Stores it in the OS credential store when available
 * and syncs it to the server vault so the Next.js backend can call providers;
 * otherwise falls back to the server vault only.
 */
export async function saveProviderKey(input: ProviderKeyInput): Promise<CredentialSaveResult> {
  const provider = validateProvider(input.provider);
  const apiKey = validateSecret(input.apiKey);
  const keyName = validateKeyName(input.keyName);
  const account = nativeAccountName(provider, keyName);
  const status = await nativeStatus();
  let storedNative = false;
  if (status.available) {
    try {
      await invokeNative('platform_credential_set', { name: account, secret: apiKey });
      storedNative = true;
    } catch {
      storedNative = false;
    }
  }
  let syncedToServerVault = false;
  let serverError: unknown = null;
  try {
    await serverVaultRequest('POST', '/api/v1/providers/credentials', {
      provider,
      apiKey,
      ...(keyName ? { keyName } : {}),
    });
    syncedToServerVault = true;
  } catch (error) {
    serverError = error;
  }
  if (storedNative) {
    if (!syncedToServerVault) {
      return {
        name: account,
        storage: 'os-keychain',
        encryptedAtRest: true,
        syncedToServerVault: false,
      };
    }
    return {
      name: account,
      storage: 'os-keychain',
      encryptedAtRest: true,
      syncedToServerVault: true,
    };
  }
  if (syncedToServerVault) {
    return {
      name: keyName ?? provider,
      storage: 'server-vault',
      encryptedAtRest: true,
      syncedToServerVault: true,
    };
  }
  if (serverError instanceof PlatformError) throw serverError;
  throw new PlatformError('credential_save_failed', 'Provider credential could not be stored', serverError);
}

export async function getProviderKey(input: ProviderKeyLookup): Promise<ProviderKeyResult> {
  const provider = validateProvider(input.provider);
  const keyName = validateKeyName(input.keyName);
  const status = await nativeStatus();
  if (status.available) {
    const account = nativeAccountName(provider, keyName);
    try {
      const value = await invokeNative<string | null>('platform_credential_get', { name: account });
      if (typeof value === 'string') {
        return { value, storage: 'os-keychain' };
      }
    } catch {
      // Fall through to server-vault result.
    }
  }
  return {
    value: null,
    storage: 'server-vault',
    note: 'PageLM server vault stores provider keys encrypted at rest (AES-256-GCM) and never returns plaintext secrets to the client.',
  };
}

export async function deleteProviderKey(input: ProviderKeyLookup): Promise<{
  provider: string;
  deletedNative: boolean;
  deletedServer: boolean;
}> {
  const provider = validateProvider(input.provider);
  const keyName = validateKeyName(input.keyName);
  let deletedNative = false;
  const status = await nativeStatus();
  if (status.available) {
    try {
      deletedNative = await invokeNative<boolean>('platform_credential_delete', {
        name: nativeAccountName(provider, keyName),
      });
    } catch {
      deletedNative = false;
    }
  }
  let deletedServer = false;
  const params = new URLSearchParams({ provider });
  if (keyName) params.set('keyName', keyName);
  await serverVaultRequest('DELETE', `/api/v1/providers/credentials?${params.toString()}`);
  deletedServer = true;
  return { provider, deletedNative, deletedServer };
}

export interface ServerVaultOverview {
  generatedAt?: number;
  vault?: {
    algorithm?: string;
    keySource?: string;
    entries?: number;
    migratedPlaintextEntries?: number;
  };
  providers?: Array<{
    id: string;
    label: string;
    configured: boolean;
    source?: string;
    encryptedAtRest?: boolean;
    keys?: Array<{ name: string; configured: boolean; source?: string; encryptedAtRest?: boolean }>;
  }>;
}

export async function fetchServerVaultOverview(): Promise<ServerVaultOverview> {
  return serverVaultRequest<ServerVaultOverview>('GET', '/api/v1/providers/credentials');
}

export function providerCredentialEntries(
  overview: ServerVaultOverview,
): CredentialOverviewEntry[] {
  const entries: CredentialOverviewEntry[] = [];
  for (const provider of overview.providers ?? []) {
    for (const key of provider.keys ?? []) {
      entries.push({
        name: key.name,
        configured: key.configured,
        source: key.source === 'vault' ? 'vault' : key.source === 'environment' ? 'environment' : 'none',
        encryptedAtRest: Boolean(key.encryptedAtRest),
      });
    }
  }
  return entries;
}

export const secureCredentials = {
  status: credentialStatus,
  setSecret,
  getSecret,
  deleteSecret,
  saveProviderKey,
  getProviderKey,
  deleteProviderKey,
  overview: fetchServerVaultOverview,
};
