// Strict `pagelm://` deep-link validation shared by the client adapter and the
// server validator route. Mirrors `src-tauri/core/src/deep_link.rs`.
//
// The route allowlist is derived from the workspace route table plus the extra
// workspace pages, so adding a page to routes.ts extends deep-link support
// without duplicating the route mapping here.

import { workspaceRoutes } from '../../app/(workspace)/_components/routes.ts';
import type { DeepLinkTarget, DeepLinkValidation } from './types.ts';

export const DEEP_LINK_SCHEME = 'pagelm';
export const MAX_DEEP_LINK_LENGTH = 2048;
export const MAX_QUERY_PAIRS = 8;
export const MAX_QUERY_VALUE_LENGTH = 160;
export const MAX_HASH_LENGTH = 64;

const EXTRA_WORKSPACE_SLUGS = [
  'chat',
  'answer-evaluator',
  'assignments',
  'code-lab',
  'concept-atlas',
  'courses',
  'math-lab',
  'simulations',
] as const;

const ROUTE_ALIASES: Record<string, string> = Object.fromEntries(
  Object.entries(workspaceRoutes).map(([alias, slug]) => [alias, slug]),
);

export const WORKSPACE_SLUGS: ReadonlySet<string> = new Set([
  ...Object.values(workspaceRoutes),
  ...EXTRA_WORKSPACE_SLUGS,
]);

export const DETAIL_SLUGS: ReadonlySet<string> = new Set([
  'chat',
  'notebooks',
  'sources',
  'sessions',
  'flashcards',
  'quiz',
  'smartnotes',
  'exam',
  'planner',
  'podcast',
  'mindmap',
  'debate',
  'study-companion',
  'assignments',
  'courses',
  'simulations',
  'concept-atlas',
]);

const ALLOWED_QUERY_KEYS = new Set([
  'notebook',
  'source',
  'sources',
  'tab',
  'q',
  'focus',
  'model',
  'view',
  'id',
  'search',
  'sort',
]);

const SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const HASH_PATTERN = /^[A-Za-z0-9._~-]{1,64}$/;
const QUERY_VALUE_PATTERN = /^[A-Za-z0-9._~,:@/+\- ]{0,160}$/;

function isValidSegment(segment: string): boolean {
  return SEGMENT_PATTERN.test(segment) && segment !== '.' && segment !== '..';
}

function resolveRoute(token: string): string | null {
  if (Object.hasOwn(ROUTE_ALIASES, token)) return ROUTE_ALIASES[token];
  return WORKSPACE_SLUGS.has(token) ? token : null;
}

function isAlias(token: string): boolean {
  return Object.hasOwn(ROUTE_ALIASES, token);
}

function splitPathTokens(path: string): string[] | null {
  if (!path || path === '/') return [];
  const trimmed = path.startsWith('/') ? path.slice(1) : path;
  if (!trimmed) return [];
  const tokens: string[] = [];
  for (const segment of trimmed.split('/')) {
    if (!segment || !isValidSegment(segment)) return null;
    tokens.push(segment);
  }
  return tokens;
}

function parseQuery(search: string): { pairs: Array<[string, string]> } | { error: string } {
  const raw = search.startsWith('?') ? search.slice(1) : search;
  if (!raw) return { pairs: [] };
  const params = new URLSearchParams(raw);
  const pairs: Array<[string, string]> = [];
  for (const [key, value] of params.entries()) {
    if (!ALLOWED_QUERY_KEYS.has(key)) return { error: 'deep link query parameter is not allowlisted' };
    if (!QUERY_VALUE_PATTERN.test(value)) return { error: 'deep link query value contains disallowed characters' };
    pairs.push([key, value]);
    if (pairs.length > MAX_QUERY_PAIRS) return { error: 'too many deep link query parameters' };
  }
  return { pairs };
}

function parseHash(hash: string): { hash: string | null } | { error: string } {
  if (!hash) return { hash: null };
  if (hash === '#') return { error: 'invalid deep link hash' };
  const value = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!HASH_PATTERN.test(value)) return { error: 'deep link hash contains disallowed characters' };
  return { hash: value };
}

function reject(code: string, reason: string): DeepLinkValidation {
  return { valid: false, target: null, code, reason };
}

/** Validate a deep link against the workspace route allowlist and normalize it. */
export function parseDeepLink(raw: string): DeepLinkValidation {
  if (typeof raw !== 'string' || !raw) return reject('invalid_url', 'deep link is empty');
  if (raw.length > MAX_DEEP_LINK_LENGTH) return reject('invalid_url', 'deep link is too long');
  for (const char of raw) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f || /\s/.test(char) || char === '\\') {
      return reject('invalid_url', 'deep link contains unsafe characters');
    }
  }
  const schemeIndex = raw.indexOf('://');
  if (schemeIndex < 0) return reject('invalid_url', 'deep link must start with pagelm://');
  const rawScheme = raw.slice(0, schemeIndex).toLowerCase();
  if (rawScheme !== DEEP_LINK_SCHEME && rawScheme !== 'https') {
    return reject('scheme_not_allowed', 'deep links must use the pagelm:// scheme (or an allowlisted PageLM HTTPS universal link)');
  }
  const afterScheme = raw.slice(schemeIndex + 3);
  const pathEnd = afterScheme.search(/[?#]/);
  const authorityAndPath = pathEnd >= 0 ? afterScheme.slice(0, pathEnd) : afterScheme;
  const rawPathOnly = authorityAndPath.slice(authorityAndPath.indexOf('/') >= 0 ? authorityAndPath.indexOf('/') : authorityAndPath.length);
  if (rawPathOnly.includes('%')) {
    return reject('invalid_path', 'percent-encoded paths are not allowed in deep links');
  }
  // Reject traversal before the URL parser can normalize it away.
  const slashParts = authorityAndPath.split('/');
  const pathSegments = slashParts.slice(1);
  for (const segment of pathSegments) {
    if (segment === '') {
      if (slashParts.length > 1 && segment === '' && pathSegments.length > 1) {
        return reject('invalid_path', 'deep link path contains an empty segment');
      }
      continue;
    }
    if (segment === '.' || segment === '..') {
      return reject('invalid_path', 'deep link path contains a relative segment');
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return reject('invalid_url', 'deep link could not be parsed');
  }
  if (parsed.protocol !== `${DEEP_LINK_SCHEME}:` && parsed.protocol !== 'https:') {
    return reject('scheme_not_allowed', 'deep links must use the pagelm:// scheme (or an allowlisted PageLM HTTPS universal link)');
  }
  if (parsed.username || parsed.password) {
    return reject('invalid_url', 'deep link must not contain credentials');
  }
  const pathname = parsed.pathname;
  if (pathname.includes('%')) {
    return reject('invalid_path', 'percent-encoded paths are not allowed in deep links');
  }
  const host = parsed.host.toLowerCase();
  let tokens: string[] = [];
  if (parsed.protocol === 'https:') {
    const allowedHosts = ['pagelm.app', 'www.pagelm.app', 'app.pagelm.app'];
    if (!allowedHosts.includes(host)) {
      return reject('host_not_allowed', 'universal link host is not an allowlisted PageLM host');
    }
    if (pathname === '' || pathname === '/') {
      tokens = [];
    } else if (pathname.startsWith('/workspace')) {
      const stripped = pathname.slice('/workspace'.length);
      if (stripped && !stripped.startsWith('/')) {
        return reject('invalid_path', 'universal link path must start with /workspace');
      }
      const pathTokens = splitPathTokens(stripped);
      if (!pathTokens) return reject('invalid_path', 'path segment contains disallowed characters');
      tokens = pathTokens;
    } else {
      return reject('invalid_path', 'universal link path must start with /workspace');
    }
  } else if (host === 'workspace') {
    if (pathname.includes('/workspace/')) {
      return reject('invalid_path', 'deep link path is duplicated');
    }
    const pathTokens = splitPathTokens(pathname);
    if (!pathTokens) return reject('invalid_path', 'path segment contains disallowed characters');
    tokens = pathTokens;
  } else if (host === '') {
    const path = pathname === '' || pathname === '/' ? '' : pathname;
    if (path && !path.startsWith('/workspace')) {
      return reject('invalid_path', 'deep link path must start with /workspace');
    }
    const stripped = path ? path.slice('/workspace'.length) : '';
    const pathTokens = splitPathTokens(stripped);
    if (!pathTokens) return reject('invalid_path', 'path segment contains disallowed characters');
    tokens = pathTokens;
  } else {
    if (!isValidSegment(host)) return reject('invalid_host', 'invalid deep link host');
    if (!isAlias(host) && !WORKSPACE_SLUGS.has(host)) {
      return reject('unknown_route', 'deep link route is not allowlisted');
    }
    tokens = [host];
    const pathTokens = splitPathTokens(pathname);
    if (!pathTokens) return reject('invalid_path', 'path segment contains disallowed characters');
    tokens.push(...pathTokens);
  }

  const queryResult = parseQuery(parsed.search);
  if ('error' in queryResult) return reject('invalid_query', queryResult.error);
  const hashResult = parseHash(parsed.hash);
  if ('error' in hashResult) return reject('invalid_hash', hashResult.error);

  let route: string;
  let appPath: string;
  if (tokens.length === 0) {
    route = 'chat';
    appPath = '/';
  } else {
    const token = tokens[0].toLowerCase();
    const resolved = resolveRoute(token);
    if (!resolved) return reject('unknown_route', 'deep link route is not allowlisted');
    if (tokens.length > 2) return reject('invalid_path', 'deep link path has too many segments');
    const detail = tokens[1];
    route = resolved;
    if (token === 'learn') {
      appPath = detail ? `/workspace/chat/${detail}` : '/';
    } else {
      if (detail && !DETAIL_SLUGS.has(resolved)) {
        return reject('detail_not_allowed', 'deep link route does not accept a detail segment');
      }
      appPath = detail ? `/workspace/${resolved}/${detail}` : `/workspace/${resolved}`;
    }
  }

  let normalized = appPath;
  if (queryResult.pairs.length > 0) {
    const params = new URLSearchParams();
    for (const [key, value] of queryResult.pairs) params.append(key, value);
    normalized += `?${params.toString()}`;
  }
  if (hashResult.hash) normalized += `#${hashResult.hash}`;

  const workspacePath = appPath.startsWith('/workspace') ? appPath.slice('/workspace'.length) : '/';
  const target: DeepLinkTarget = {
    url: `pagelm://workspace${workspacePath || '/'}`,
    path: normalized,
    route,
    query: queryResult.pairs,
    hash: hashResult.hash,
  };
  return { valid: true, target };
}

/** Build a normalized deep link from an allowlisted in-app path. */
export function buildDeepLink(appPath: string): DeepLinkValidation {
  if (typeof appPath !== 'string' || !appPath.startsWith('/')) {
    return reject('invalid_path', 'deep link path must start with /');
  }
  return parseDeepLink(`pagelm://workspace${appPath.startsWith('/workspace') ? appPath.slice('/workspace'.length) : appPath}`);
}

export function isAllowedDeepLink(raw: string): boolean {
  return parseDeepLink(raw).valid;
}

/** Extract workspace destination string (routes.ts vocabulary) from a deep link target. */
export function deepLinkDestination(target: DeepLinkTarget): string {
  if (target.path === '/' || target.path === '') return 'learn';
  const [, namespace, slug, detail] = target.path.replace(/^#/, '').split('?')[0].split('/');
  if (namespace !== 'workspace' || !slug) return 'learn';
  const aliasEntry = Object.entries(workspaceRoutes).find(([, value]) => value === slug);
  const route = aliasEntry ? aliasEntry[0] : slug;
  if ((route === 'learn' || route === 'notebooks' || route === 'library') && detail) {
    return `${route}/${detail}`;
  }
  return route;
}
