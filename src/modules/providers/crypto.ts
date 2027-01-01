import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export type env = Record<string, string | undefined>;

const ALGORITHM = 'aes-256-gcm';
const VERSION = 'v1';
const AAD = Buffer.from('pagelm-provider-credential-v1', 'utf8');
const TOKEN_PATTERN = /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]+$/;

const key_file = (env: env) => env.PAGELM_CREDENTIAL_KEY_FILE ? resolve(env.PAGELM_CREDENTIAL_KEY_FILE) : join(process.cwd(), 'storage', '.credential.key');

const read_or_create_machine_secret = (env: env): string => {
  const file = key_file(env);
  try {
    const existing = readFileSync(file, 'utf8').trim();
    if (existing) return existing;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const created = randomBytes(32).toString('base64url');
  const temp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  writeFileSync(temp, created, { encoding: 'utf8', mode: 0o600 });
  try { chmodSync(temp, 0o600); } catch {}
  renameSync(temp, file);
  return created;
};

let cached: { secret: string; key: Buffer } | undefined;

const credential_key = (env: env): Buffer => {
  const configured = (env.PAGELM_CREDENTIAL_KEY || env.PAGELM_SECRET_KEY || '').trim();
  const secret = configured || read_or_create_machine_secret(env);
  if (cached?.secret === secret) return cached.key;
  const key = scryptSync(secret, 'pagelm-credential-vault-v1', 32);
  cached = { secret, key };
  return key;
};

export const credential_key_source = (env: env): 'environment' | 'machine-file' =>
  (env.PAGELM_CREDENTIAL_KEY || env.PAGELM_SECRET_KEY || '').trim() ? 'environment' : 'machine-file';

export const is_encrypted_secret = (value: unknown): value is string => typeof value === 'string' && TOKEN_PATTERN.test(value);

export const encrypt_secret = (plaintext: string, env: env = process.env): string => {
  if (typeof plaintext !== 'string' || !plaintext.trim()) throw new Error('secret value is required');
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, credential_key(env), iv, { authTagLength: 16 });
  cipher.setAAD(AAD);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${VERSION}.${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
};

export const decrypt_secret = (token: string, env: env = process.env): string => {
  if (!is_encrypted_secret(token)) throw new Error('invalid encrypted secret');
  const [, iv, tag, payload] = token.split('.');
  const decipher = createDecipheriv(ALGORITHM, credential_key(env), Buffer.from(iv, 'base64url'), { authTagLength: 16 });
  decipher.setAAD(AAD);
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(payload, 'base64url')), decipher.final()]).toString('utf8');
};

export const redact_secrets = (text: string): string => text
  .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [redacted]')
  .replace(/\b(?:sk|pk|rk|key|token|secret)[-_][A-Za-z0-9_-]{8,}\b/gi, '[redacted]')
  .replace(/((?:api[_-]?key|authorization|token|cookie)\s*[:=]\s*)[^\s,;]+/gi, '$1[redacted]');

export const sanitize_error_text = (err: unknown, fallback = 'request failed'): string => {
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const cleaned = redact_secrets(message)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, 180);
};
