// Shared URL policy (TypeScript mirror of `src-tauri/core/src/url_policy.rs`).
// Used by the client adapters and server routes so allowlists never drift.

import type { ExternalUrlValidation } from './types.ts';

export const MAX_URL_LENGTH = 4096;
export const PRODUCTION_APP_URL = 'https://pagelm.app';
export const DEVELOPMENT_APP_URL = 'http://localhost:2001';
export const PRODUCTION_HOSTS = ['pagelm.app', 'www.pagelm.app', 'app.pagelm.app'] as const;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const MAIL_QUERY_KEYS = new Set(['subject', 'body', 'cc', 'bcc']);

function hasUnsafeChars(raw: string): boolean {
  if (!raw || raw.length > MAX_URL_LENGTH) return true;
  for (const char of raw) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f || /\s/.test(char) || char === '\\') return true;
  }
  return false;
}

function looksLikeMailbox(value: string): boolean {
  if (!value || value.length > 320) return false;
  const parts = value.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || !domain) return false;
  if (local.length > 64) return false;
  if (!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  return labels.every(
    label =>
      label.length > 0 &&
      label.length <= 63 &&
      !label.startsWith('-') &&
      !label.endsWith('-') &&
      /^[A-Za-z0-9-]+$/.test(label),
  );
}

/**
 * Validate a URL for the restricted external opener. Only https:// and
 * mailto: are allowed; file:, javascript:, data:, custom schemes and URLs with
 * embedded credentials are rejected.
 */
export function validateExternalUrl(raw: string): ExternalUrlValidation {
  if (typeof raw !== 'string' || hasUnsafeChars(raw)) {
    return { valid: false, url: typeof raw === 'string' ? raw.slice(0, 120) : '', host: null, reason: 'URL is empty, too long or contains unsafe characters' };
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { valid: false, url: raw.slice(0, 120), host: null, reason: 'URL could not be parsed' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, url: raw.slice(0, 120), host: null, reason: 'URLs with embedded credentials are not allowed' };
  }
  if (parsed.protocol === 'https:') {
    const host = parsed.hostname;
    if (!host || host.startsWith('.') || host.endsWith('.')) {
      return { valid: false, url: raw.slice(0, 120), host: null, reason: 'invalid HTTPS host' };
    }
    if (parsed.port === '0') {
      return { valid: false, url: raw.slice(0, 120), host: null, reason: 'invalid HTTPS port' };
    }
    return { valid: true, url: parsed.toString(), scheme: 'https', host };
  }
  if (parsed.protocol === 'mailto:') {
    const withoutScheme = raw.replace(/^mailto:/i, '');
    const queryIndex = withoutScheme.indexOf('?');
    const recipients = queryIndex >= 0 ? withoutScheme.slice(0, queryIndex) : withoutScheme;
    const query = queryIndex >= 0 ? withoutScheme.slice(queryIndex + 1) : null;
    if (!recipients || !recipients.split(',').every(looksLikeMailbox)) {
      return { valid: false, url: raw.slice(0, 120), host: null, reason: 'mailto URL has an invalid recipient' };
    }
    if (query !== null) {
      for (const pair of query.split('&')) {
        const eq = pair.indexOf('=');
        const key = (eq >= 0 ? pair.slice(0, eq) : pair).toLowerCase();
        const value = eq >= 0 ? pair.slice(eq + 1) : '';
        if (!MAIL_QUERY_KEYS.has(key)) {
          return { valid: false, url: raw.slice(0, 120), host: null, reason: 'mailto URL contains an unsupported query field' };
        }
        if (value.length > 2048) {
          return { valid: false, url: raw.slice(0, 120), host: null, reason: 'mailto value is too long' };
        }
      }
    }
    return { valid: true, url: raw, scheme: 'mailto', host: null };
  }
  return { valid: false, url: raw.slice(0, 120), host: null, reason: 'only https:// and mailto: URLs may be opened externally' };
}

export function isAllowedExternalUrl(raw: string): boolean {
  return validateExternalUrl(raw).valid;
}

export type AppOriginValidation =
  | { valid: true; origin: string }
  | { valid: false; reason: string };

/** Validate the app origin. Production requires HTTPS on allowlisted PageLM hosts. */
export function validateAppUrl(raw: string, allowDevLoopback: boolean): AppOriginValidation {
  if (typeof raw !== 'string' || hasUnsafeChars(raw)) {
    return { valid: false, reason: 'application URL is empty, too long or contains unsafe characters' };
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { valid: false, reason: 'application URL could not be parsed' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'application URL must not contain credentials' };
  }
  if ((parsed.pathname && parsed.pathname !== '/') || parsed.search || parsed.hash) {
    return { valid: false, reason: 'application URL must be an origin without path, query or fragment' };
  }
  if (parsed.protocol === 'https:') {
    const host = parsed.hostname.toLowerCase();
    if (!PRODUCTION_HOSTS.includes(host as (typeof PRODUCTION_HOSTS)[number])) {
      return { valid: false, reason: 'application URL host is not an allowlisted PageLM host' };
    }
  } else if (parsed.protocol === 'http:') {
    if (!allowDevLoopback || !LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
      return { valid: false, reason: 'production builds require an HTTPS application URL' };
    }
    if (!parsed.port) {
      return { valid: false, reason: 'development application URL must include an explicit port' };
    }
    if (parsed.port === '0') {
      return { valid: false, reason: 'invalid application URL port' };
    }
  } else {
    return { valid: false, reason: 'application URL must use https://' };
  }
  return { valid: true, origin: parsed.origin };
}

/** Navigation guard mirror: same-origin (or loopback in debug) only. */
export function isAllowedNavigation(
  target: string,
  appOrigin: string,
  allowDevLoopback: boolean,
): boolean {
  if (!target || target.length > MAX_URL_LENGTH) return false;
  for (const char of target) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) return false;
  }
  let targetUrl: URL;
  let appUrl: URL;
  try {
    targetUrl = new URL(target);
    appUrl = new URL(appOrigin);
  } catch {
    return false;
  }
  if (targetUrl.protocol !== 'https:' && targetUrl.protocol !== 'http:') return false;
  if (targetUrl.username || targetUrl.password) return false;
  if (targetUrl.origin === appUrl.origin) return true;
  if (allowDevLoopback) {
    return (
      targetUrl.protocol === 'http:' &&
      appUrl.protocol === 'http:' &&
      LOOPBACK_HOSTS.has(targetUrl.hostname.toLowerCase()) &&
      LOOPBACK_HOSTS.has(appUrl.hostname.toLowerCase())
    );
  }
  return false;
}

export type StartUrlResolution =
  | { valid: true; url: string; origin: string }
  | { valid: false; reason: string };

/** Resolve the start URL for the single primary WebView (debug loopback vs production HTTPS). */
export function resolveStartUrl(
  debug: boolean,
  devOverride: string | null | undefined,
  productionUrl: string = PRODUCTION_APP_URL,
): StartUrlResolution {
  const candidate = debug
    ? (devOverride ?? '').trim() || DEVELOPMENT_APP_URL
    : productionUrl;
  const validation = validateAppUrl(candidate, debug);
  if (!validation.valid) return { valid: false, reason: validation.reason };
  return { valid: true, origin: validation.origin, url: `${validation.origin}/` };
}
