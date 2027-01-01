import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { bad_request, CollabError, forbidden, not_found, unauthorized } from './errors.ts';
import { as_int, new_id, sha256_hex, with_db, with_tx } from './db.ts';
import { enforce_rate_limit } from './rate-limit.ts';
import { object_input, read_optional_string, read_string, sanitize_inline } from './validate.ts';

export type PlatformRole = 'user' | 'moderator' | 'admin';

export type PublicUser = {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  role: PlatformRole;
  createdAt: number;
  lastLoginAt: number | null;
  suspendedAt: number | null;
  suspendedUntil: number | null;
  suspendedReason: string | null;
};

type UserRow = {
  id: string;
  username: string;
  display_name: string;
  email: string | null;
  role: string;
  password_hash?: string;
  created_at: number;
  last_login_at: number | null;
  suspended_at: number | null;
  suspended_until: number | null;
  suspended_reason: string | null;
};

const SESSION_LIFETIME_MS = 30 * 86400000;
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;
const DUMMY_PASSWORD_HASH =
  'scrypt$16384$8$1$ZHVtbXlzYWx0MTIzNDU2Nzg5MDEyMw$' +
  Buffer.alloc(64, 7).toString('base64url');

export const to_public_user = (row: UserRow): PublicUser => ({
  id: row.id,
  username: row.username,
  displayName: row.display_name,
  email: row.email ?? null,
  role: (['user', 'moderator', 'admin'].includes(row.role) ? row.role : 'user') as PlatformRole,
  createdAt: Number(row.created_at),
  lastLoginAt: row.last_login_at === null || row.last_login_at === undefined ? null : Number(row.last_login_at),
  suspendedAt: row.suspended_at === null || row.suspended_at === undefined ? null : Number(row.suspended_at),
  suspendedUntil: row.suspended_until === null || row.suspended_until === undefined ? null : Number(row.suspended_until),
  suspendedReason: row.suspended_reason ?? null,
});

export const is_suspended = (user: Pick<PublicUser, 'suspendedAt' | 'suspendedUntil'>, now = Date.now()): boolean => {
  if (user.suspendedAt === null) return false;
  return user.suspendedUntil === null || user.suspendedUntil > now;
};

export const hash_password = (password: string): string => {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
};

export const verify_password = (password: string, stored: string): boolean => {
  try {
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const n = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    if (![n, r, p].every(value => Number.isInteger(value) && value > 0)) return false;
    const salt = Buffer.from(parts[4], 'base64url');
    const expected = Buffer.from(parts[5], 'base64url');
    if (!salt.length || !expected.length) return false;
    const actual = scryptSync(password, salt, expected.length, { N: n, r, p, maxmem: SCRYPT_MAXMEM });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
};

const validate_username = (raw: unknown): string => {
  if (typeof raw !== 'string') throw bad_request('username is required');
  const username = raw.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(username)) {
    throw bad_request('username must be 3-32 characters of letters, numbers, dot, dash or underscore');
  }
  return username;
};

const validate_password = (raw: unknown): string => {
  if (typeof raw !== 'string') throw bad_request('password is required');
  if (raw.length < 8 || raw.length > 200) throw bad_request('password must be 8-200 characters');
  if (!raw.trim()) throw bad_request('password cannot be blank');
  return raw;
};

const validate_display_name = (raw: unknown): string => {
  if (raw === undefined || raw === null || raw === '') return '';
  if (typeof raw !== 'string') throw bad_request('displayName must be text');
  const name = sanitize_inline(raw, 60);
  if (name.length < 1) throw bad_request('displayName is required');
  return name;
};

const validate_email = (raw: unknown): string | null => {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') throw bad_request('email must be text');
  const email = raw.trim().toLowerCase();
  if (!email) return null;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad_request('invalid email address');
  return email;
};

const normalize_workspace_owner = (raw: unknown): string | null => {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string' || !/^[a-f0-9]{64}$/i.test(raw)) return null;
  return raw.toLowerCase();
};

export const issue_auth_session = (db: DatabaseSync, userId: string, now = Date.now()): { token: string; expiresAt: number } => {
  db.prepare('delete from auth_sessions where expires_at <= ?').run(now);
  const token = randomBytes(32).toString('base64url');
  const expiresAt = now + SESSION_LIFETIME_MS;
  db.prepare(
    'insert into auth_sessions (token_hash, user_id, created_at, expires_at, last_seen_at) values (?, ?, ?, ?, ?)'
  ).run(sha256_hex(token), userId, now, expiresAt, now);
  return { token, expiresAt };
};

export const bind_workspace_owner = (db: DatabaseSync, userId: string, ownerKey: string | null, now = Date.now()): boolean => {
  if (!ownerKey) return false;
  const existing = db.prepare('select user_id from user_workspaces where owner_key = ?').get(ownerKey) as { user_id?: string } | undefined;
  if (existing) return existing.user_id === userId;
  db.prepare('insert into user_workspaces (user_id, owner_key, bound_at) values (?, ?, ?)').run(userId, ownerKey, now);
  return true;
};

export const list_workspace_owner_keys = (db: DatabaseSync, userId: string): string[] => {
  const rows = db.prepare('select owner_key from user_workspaces where user_id = ? order by bound_at asc').all(userId) as { owner_key: string }[];
  return rows.map(row => row.owner_key);
};

export type AuthResult = { user: PublicUser; token: string; expiresAt: number };

export const register_user = (
  rawInput: unknown,
  options: { workspaceOwner?: string | null; ip?: string; now?: number } = {}
): AuthResult => {
  const input = object_input(rawInput);
  const username = validate_username(input.username);
  const password = validate_password(input.password);
  const displayName = validate_display_name(input.displayName) || username;
  const email = validate_email(input.email);
  const workspaceOwner = normalize_workspace_owner(options.workspaceOwner);
  const now = options.now ?? Date.now();
  const passwordHash = hash_password(password);
  return with_db(db => with_tx(db, () => {
    enforce_rate_limit(db, 'auth_register', options.ip || 'local', 80, 10 * 60 * 1000, now);
    const existing = db.prepare('select id from users where username = ?').get(username);
    if (existing) throw new CollabError('conflict', 'That username is already registered.', 409);
    const total = Number((db.prepare('select count(*) as n from users').get() as { n?: number })?.n ?? 0);
    const role: PlatformRole = total === 0 ? 'admin' : 'user';
    const userId = new_id();
    try {
      db.prepare(
        `insert into users (id, username, display_name, email, role, password_hash, created_at, last_login_at)
         values (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(userId, username, displayName, email, role, passwordHash, now, now);
    } catch (err) {
      if (err && typeof err === 'object' && 'errcode' in err && Number((err as { errcode?: unknown }).errcode) % 256 === 19) {
        throw new CollabError('conflict', 'That username is already registered.', 409);
      }
      throw err;
    }
    bind_workspace_owner(db, userId, workspaceOwner, now);
    const session = issue_auth_session(db, userId, now);
    record_auth_audit(db, userId, 'auth.registered', userId, { role });
    return { user: get_user_row(db, userId)!, token: session.token, expiresAt: session.expiresAt };
  }));
};

export const login_user = (
  rawInput: unknown,
  options: { workspaceOwner?: string | null; ip?: string; now?: number } = {}
): AuthResult => {
  const input = object_input(rawInput);
  const usernameRaw = input.username;
  if (typeof usernameRaw !== 'string' || !usernameRaw.trim()) throw bad_request('username is required');
  const password = typeof input.password === 'string' ? input.password : '';
  if (!password) throw bad_request('password is required');
  const username = usernameRaw.trim().toLowerCase();
  const workspaceOwner = normalize_workspace_owner(options.workspaceOwner);
  const now = options.now ?? Date.now();
  return with_db(db => with_tx(db, () => {
    enforce_rate_limit(db, 'auth_login', `${options.ip || 'local'}:${username}`, 80, 10 * 60 * 1000, now);
    const row = db.prepare('select * from users where username = ?').get(username) as UserRow | undefined;
    if (!row) {
      verify_password(password, DUMMY_PASSWORD_HASH);
      throw new CollabError('invalid_credentials', 'Invalid username or password.', 401);
    }
    if (!verify_password(password, row.password_hash || '')) {
      record_auth_audit(db, null, 'auth.login_failed', row.id, { username });
      throw new CollabError('invalid_credentials', 'Invalid username or password.', 401);
    }
    const publicUser = to_public_user(row);
    if (is_suspended(publicUser, now)) {
      throw new CollabError('suspended', publicUser.suspendedReason ? `Account suspended: ${publicUser.suspendedReason}` : 'Account suspended.', 403);
    }
    db.prepare('update users set last_login_at = ? where id = ?').run(now, row.id);
    bind_workspace_owner(db, row.id, workspaceOwner, now);
    const session = issue_auth_session(db, row.id, now);
    record_auth_audit(db, row.id, 'auth.login', row.id, {});
    const user = get_user_row(db, row.id)!;
    return { user, token: session.token, expiresAt: session.expiresAt };
  }));
};

const record_auth_audit = (db: DatabaseSync, actorId: string | null, action: string, targetId: string, metadata: Record<string, unknown>) => {
  try {
    db.prepare(
      'insert into audit_log (actor_id, action, target_kind, target_id, metadata_json, created_at) values (?, ?, ?, ?, ?, ?)'
    ).run(actorId, action, 'user', targetId, JSON.stringify(metadata), Date.now());
  } catch {
    // Audit failures must not block sign-in.
  }
};

export const logout_session = (token: string, now = Date.now()): void => {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return;
  with_db(db => {
    db.prepare('update auth_sessions set revoked_at = ? where token_hash = ? and revoked_at is null').run(now, sha256_hex(token));
  });
};

export type SessionResolution = { user: PublicUser; suspended: boolean; expiresAt: number };

export const resolve_session = (token: string, now = Date.now()): SessionResolution | null => {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return with_db(db => {
    const row = db.prepare(
      `select u.*, s.expires_at as session_expires_at, s.revoked_at as session_revoked_at
       from auth_sessions s join users u on u.id = s.user_id
       where s.token_hash = ?`
    ).get(sha256_hex(token)) as (UserRow & { session_expires_at: number; session_revoked_at: number | null }) | undefined;
    if (!row || row.session_revoked_at !== null || Number(row.session_expires_at) <= now) return null;
    db.prepare('update auth_sessions set last_seen_at = ? where token_hash = ?').run(now, sha256_hex(token));
    let publicUser = to_public_user(row);
    const suspended = is_suspended(publicUser, now);
    if (!suspended && publicUser.suspendedAt !== null && publicUser.suspendedUntil !== null && publicUser.suspendedUntil <= now) {
      db.prepare('update users set suspended_at = null, suspended_until = null, suspended_reason = null where id = ?').run(publicUser.id);
      publicUser = { ...publicUser, suspendedAt: null, suspendedUntil: null, suspendedReason: null };
    }
    return { user: publicUser, suspended, expiresAt: Number(row.session_expires_at) };
  });
};

export const revoke_user_sessions = (db: DatabaseSync, userId: string, now = Date.now()): number => {
  const result = db.prepare('update auth_sessions set revoked_at = ? where user_id = ? and revoked_at is null').run(now, userId);
  return Number(result.changes ?? 0);
};

const get_user_row = (db: DatabaseSync, userId: string): PublicUser | null => {
  const row = db.prepare('select * from users where id = ?').get(userId) as UserRow | undefined;
  return row ? to_public_user(row) : null;
};

export const get_user = (userId: string): PublicUser | null => {
  if (!userId) return null;
  return with_db(db => get_user_row(db, userId));
};

export const get_user_with_db = (db: DatabaseSync, userId: string): PublicUser | null => get_user_row(db, userId);

export const get_user_by_username = (username: string): PublicUser | null => {
  const normalized = username.trim().toLowerCase();
  if (!normalized) return null;
  return with_db(db => {
    const row = db.prepare('select * from users where username = ?').get(normalized) as UserRow | undefined;
    return row ? to_public_user(row) : null;
  });
};

export const find_user_by_username_in_db = (db: DatabaseSync, username: string): PublicUser | null => {
  const normalized = username.trim().toLowerCase();
  if (!normalized) return null;
  const row = db.prepare('select * from users where username = ?').get(normalized) as UserRow | undefined;
  return row ? to_public_user(row) : null;
};

export const require_active_user = (user: PublicUser | null | undefined, now = Date.now()): PublicUser => {
  if (!user) throw unauthorized();
  const fresh = with_db(db => db.prepare('select role, suspended_at, suspended_until, suspended_reason from users where id = ?').get(user.id) as {
    role?: string;
    suspended_at?: number | null;
    suspended_until?: number | null;
    suspended_reason?: string | null;
  } | undefined);
  if (!fresh) throw unauthorized();
  const current: PublicUser = {
    ...user,
    role: (['user', 'moderator', 'admin'].includes(String(fresh.role)) ? fresh.role : 'user') as PlatformRole,
    suspendedAt: fresh.suspended_at === null || fresh.suspended_at === undefined ? null : Number(fresh.suspended_at),
    suspendedUntil: fresh.suspended_until === null || fresh.suspended_until === undefined ? null : Number(fresh.suspended_until),
    suspendedReason: fresh.suspended_reason ?? null,
  };
  if (is_suspended(current, now)) {
    throw new CollabError('suspended', current.suspendedReason ? `Account suspended: ${current.suspendedReason}` : 'Account suspended.', 403);
  }
  return current;
};

export const user_display_name = (db: DatabaseSync, userId: string): string => {
  const row = db.prepare('select display_name from users where id = ?').get(userId) as { display_name?: string } | undefined;
  return row?.display_name || 'Member';
};

export const list_users_public = (actor: PublicUser, query?: string): PublicUser[] => {
  if (actor.role !== 'admin' && actor.role !== 'moderator') throw forbidden();
  const q = query ? `%${query.trim().toLowerCase().replace(/[%_]/g, ch => `\\${ch}`)}%` : null;
  return with_db(db => {
    const rows = (q
      ? db.prepare("select * from users where username like ? escape '\\' or display_name like ? escape '\\' order by created_at desc limit 100").all(q, q)
      : db.prepare('select * from users order by created_at desc limit 100').all()) as UserRow[];
    return rows.map(to_public_user);
  });
};

export const AUTH_COOKIE = 'pagelm.collab';
export const AUTH_SESSION_LIFETIME_SECONDS = Math.floor(SESSION_LIFETIME_MS / 1000);

export const parse_auth_input = (input: unknown) => {
  const raw = object_input(input);
  read_optional_string(raw, 'displayName', { max: 60 });
  read_string(raw, 'username', { max: 64 });
  read_string(raw, 'password', { max: 200 });
  return raw;
};

export const account_summary = (user: PublicUser) => ({
  ...user,
  workspaceBindings: with_db(db => list_workspace_owner_keys(db, user.id).length),
});

export const ensure_user_exists = (db: DatabaseSync, userId: string): PublicUser => {
  const user = get_user_row(db, userId);
  if (!user) throw not_found('User');
  return user;
};

export const touch_user_suspension_expiry = as_int;
