import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import type { ExtractedDocument, ExtractedSegment } from './extract.ts';

export class WebImportError extends Error {
  constructor(message: string, readonly status = 422, readonly code = 'import_failed') {
    super(message);
    this.name = 'WebImportError';
  }
}

const blocked = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(network, prefix, 'ipv4');
for (const [network, prefix] of [
  ['::', 128], ['::1', 128], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['100::', 64],
  ['2001:db8::', 32], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
] as const) blocked.addSubnet(network, prefix, 'ipv6');

export const is_blocked_ip = (address: string): boolean => {
  const family = isIP(address);
  if (family === 4) return blocked.check(address, 'ipv4');
  if (family === 6) {
    const lower = address.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped) return blocked.check(mapped[1], 'ipv4');
    return blocked.check(lower, 'ipv6');
  }
  return true;
};

const BLOCKED_HOSTNAMES = new Set([
  'localhost', 'localhost.localdomain', 'metadata.google.internal', 'metadata',
  'instance-data', '169.254.169.254',
]);

const normalize_hostname = (hostname: string): string =>
  hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');

const is_blocked_hostname = (hostname: string): boolean => {
  const host = normalize_hostname(hostname);
  if (!host || BLOCKED_HOSTNAMES.has(host)) return true;
  if (host === 'local' || host.endsWith('.local') || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.home.arpa') || host.endsWith('.lan')) return true;
  if (isIP(host)) return is_blocked_ip(host);
  return false;
};

type ResolvedAddress = { address: string; family: 4 | 6 };

export const resolve_public_url = async (raw: string, options: { allowedHosts?: (hostname: string) => boolean } = {}): Promise<{ url: URL; pinned: ResolvedAddress }> => {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new WebImportError('Invalid URL.', 400, 'invalid_url');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new WebImportError('Only http and https URLs are supported.', 400, 'invalid_url');
  if (url.username || url.password) throw new WebImportError('URLs with credentials are not supported.', 400, 'invalid_url');
  const host = normalize_hostname(url.hostname);
  if (is_blocked_hostname(host)) throw new WebImportError('This URL points to a private or local address and is not allowed.', 400, 'blocked_url');
  if (options.allowedHosts && !options.allowedHosts(host)) throw new WebImportError('This host is not allowed for this import type.', 400, 'blocked_url');
  const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
  if (!Number.isInteger(port) || ![80, 443].includes(port)) throw new WebImportError('Only standard web ports (80 and 443) are allowed.', 400, 'blocked_url');
  if (isIP(host)) {
    if (is_blocked_ip(host)) throw new WebImportError('This URL points to a private or local address and is not allowed.', 400, 'blocked_url');
    return { url, pinned: { address: host, family: isIP(host) === 6 ? 6 : 4 } };
  }
  if (!host.includes('.')) throw new WebImportError('This URL hostname is not allowed.', 400, 'blocked_url');
  let addresses: { address: string; family: number }[];
  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new WebImportError('Could not resolve this URL hostname.', 422, 'unresolvable_url');
  }
  if (!addresses.length) throw new WebImportError('Could not resolve this URL hostname.', 422, 'unresolvable_url');
  for (const entry of addresses) if (is_blocked_ip(entry.address)) throw new WebImportError('This URL resolves to a private or local address and is not allowed.', 400, 'blocked_url');
  const first = addresses[0];
  return { url, pinned: { address: first.address, family: first.family === 6 ? 6 : 4 } };
};

type FetchOptions = {
  maxBytes?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  allowedHosts?: (hostname: string) => boolean;
};

export type SafeFetchResult = {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  url: string;
};

const single_request = (
  target: URL,
  pinned: ResolvedAddress,
  options: FetchOptions
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer; location: string | null }> => new Promise((resolve, reject) => {
  const timeoutMs = options.timeoutMs ?? 15000;
  const maxBytes = options.maxBytes ?? 2 * 1048576;
  const transport = target.protocol === 'https:' ? https : http;
  const headers: Record<string, string> = {
    'user-agent': 'PageLM/1.0 (+https://pagelm.local; source importer)',
    accept: 'text/html,application/xhtml+xml,application/json,text/xml;q=0.9,*/*;q=0.5',
    'accept-encoding': 'gzip, deflate, br',
    ...(options.headers ?? {}),
  };
  const req = transport.request({
    hostname: normalize_hostname(target.hostname),
    port: target.port ? Number(target.port) : target.protocol === 'https:' ? 443 : 80,
    path: `${target.pathname}${target.search}`,
    method: 'GET',
    headers,
    agent: false,
    servername: target.protocol === 'https:' ? normalize_hostname(target.hostname) : undefined,
    lookup: ((_hostname: string, lookupOptions: { all?: boolean }, callback: (err: NodeJS.ErrnoException | null, address: string | ResolvedAddress[], family?: number) => void) => {
      if (lookupOptions?.all) callback(null, [pinned]);
      else callback(null, pinned.address, pinned.family);
    }) as never,
  }, response => {
    const status = response.statusCode ?? 0;
    const location = typeof response.headers.location === 'string' ? response.headers.location : null;
    if (status >= 300 && status < 400 && location) {
      response.resume();
      resolve({ status, headers: response.headers, body: Buffer.alloc(0), location });
      return;
    }
    if (status < 200 || status >= 300) {
      response.resume();
      resolve({ status, headers: response.headers, body: Buffer.alloc(0), location: null });
      return;
    }
    const declared = Number(response.headers['content-length']);
    if (Number.isFinite(declared) && declared > maxBytes) {
      response.destroy();
      reject(new WebImportError('Remote page is too large to import.', 413, 'too_large'));
      return;
    }
    const encoding = String(response.headers['content-encoding'] || '').toLowerCase();
    let stream: NodeJS.ReadableStream = response;
    if (encoding === 'gzip' || encoding === 'x-gzip') stream = response.pipe(zlib.createGunzip());
    else if (encoding === 'deflate') stream = response.pipe(zlib.createInflate());
    else if (encoding === 'br') stream = response.pipe(zlib.createBrotliDecompress());
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const fail = (error: WebImportError) => {
      if (settled) return;
      settled = true;
      response.destroy();
      reject(error);
    };
    stream.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) return fail(new WebImportError('Remote page is too large to import.', 413, 'too_large'));
      chunks.push(chunk);
    });
    stream.on('error', () => fail(new WebImportError('Could not read the remote page.', 422, 'fetch_failed')));
    stream.on('end', () => {
      if (settled) return;
      settled = true;
      resolve({ status, headers: response.headers, body: Buffer.concat(chunks), location: null });
    });
  });
  req.setTimeout(timeoutMs, () => req.destroy(new WebImportError('Remote page request timed out.', 504, 'timeout')));
  req.on('error', err => {
    if (err instanceof WebImportError) reject(err);
    else reject(new WebImportError('Could not reach the remote page.', 422, 'fetch_failed'));
  });
  if (options.signal) {
    if (options.signal.aborted) { req.destroy(new WebImportError('Import was cancelled.', 400, 'aborted')); return; }
    const cancel = () => req.destroy(new WebImportError('Import was cancelled.', 400, 'aborted'));
    options.signal.addEventListener('abort', cancel, { once: true });
    req.on('close', () => options.signal?.removeEventListener('abort', cancel));
  }
  req.end();
});

export const safe_fetch = async (rawUrl: string, options: FetchOptions = {}): Promise<SafeFetchResult> => {
  let current = rawUrl;
  for (let hop = 0; hop <= 5; hop++) {
    const { url, pinned } = await resolve_public_url(current, { allowedHosts: options.allowedHosts });
    const response = await single_request(url, pinned, options);
    if (response.location) {
      if (hop === 5) throw new WebImportError('Too many redirects.', 422, 'redirect_limit');
      let next: string;
      try { next = new URL(response.location, url).toString(); }
      catch { throw new WebImportError('Remote page returned an invalid redirect.', 422, 'invalid_redirect'); }
      current = next;
      continue;
    }
    if (response.status === 404) throw new WebImportError('Remote page was not found (404).', 422, 'not_found');
    if (response.status < 200 || response.status >= 300) {
      throw new WebImportError(`Remote page refused the request (HTTP ${response.status}).`, 422, 'remote_error');
    }
    return { status: response.status, headers: response.headers, body: response.body, url: url.toString() };
  }
  throw new WebImportError('Too many redirects.', 422, 'redirect_limit');
};

const decode_entities = (raw: string): string => raw
  .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
    const code = Number.parseInt(hex, 16);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  })
  .replace(/&#(\d+);/g, (_, dec: string) => {
    const code = Number(dec);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  })
  .replace(/&nbsp;/gi, ' ')
  .replace(/&quot;/gi, '"')
  .replace(/&apos;|&#39;/gi, "'")
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&amp;/gi, '&');

const decode_body_text = (body: Buffer, contentType: string): string => {
  const charset = /charset\s*=\s*"?([\w-]+)/i.exec(contentType)?.[1]?.toLowerCase();
  if (charset && !['utf-8', 'utf8', 'us-ascii', 'ascii'].includes(charset)) {
    try { return new TextDecoder(charset).decode(body); } catch { /* fall through */ }
  }
  return new TextDecoder('utf-8').decode(body);
};

const strip_control = (value: string): string => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');

// --- YouTube transcript import ---

export const parse_youtube_video_id = (input: string): string => {
  const trimmed = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  let url: URL;
  try { url = new URL(trimmed); } catch { throw new WebImportError('Enter a valid YouTube video URL or 11-character video ID.', 400, 'invalid_youtube_url'); }
  const host = normalize_hostname(url.hostname).replace(/^www\.|^m\./, '');
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0] || '';
    if (/^[A-Za-z0-9_-]{11}$/.test(id)) return id;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host.endsWith('.youtube.com')) {
    const v = url.searchParams.get('v');
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    const parts = url.pathname.split('/').filter(Boolean);
    if (['shorts', 'embed', 'live', 'v'].includes(parts[0]) && parts[1] && /^[A-Za-z0-9_-]{11}$/.test(parts[1])) return parts[1];
  }
  throw new WebImportError('Enter a valid YouTube video URL or 11-character video ID.', 400, 'invalid_youtube_url');
};

const youtube_allowed_host = (hostname: string): boolean => {
  const host = normalize_hostname(hostname);
  return host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be'
    || host === 'video.google.com' || host === 'google.com' || host.endsWith('.google.com')
    || host === 'googlevideo.com' || host.endsWith('.googlevideo.com');
};

const extract_json_assignment = (html: string, marker: string): unknown | null => {
  let from = 0;
  while (from < html.length) {
    const at = html.indexOf(marker, from);
    if (at < 0) return null;
    from = at + marker.length;
    const eq = html.indexOf('=', from);
    if (eq < 0 || eq - from > 40) continue;
    const brace = html.indexOf('{', eq);
    if (brace < 0 || brace - eq > 12) continue;
    let depth = 0;
    let inString = false;
    let quote = '';
    let escape = false;
    for (let i = brace; i < html.length; i++) {
      const ch = html[i];
      if (inString) {
        if (escape) { escape = false; continue; }
        if (ch === '\\') { escape = true; continue; }
        if (ch === quote) inString = false;
        continue;
      }
      if (ch === '"' || ch === "'") { inString = true; quote = ch; continue; }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(html.slice(brace, i + 1)); } catch { break; }
        }
      }
    }
  }
  return null;
};

const format_timestamp = (seconds: number): string => {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

const parse_json3_captions = (raw: string): { start: number; duration: number; text: string }[] => {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return []; }
  if (!parsed || typeof parsed !== 'object') return [];
  const events = (parsed as { events?: unknown }).events;
  if (!Array.isArray(events)) return [];
  const cues: { start: number; duration: number; text: string }[] = [];
  for (const event of events) {
    if (!event || typeof event !== 'object') continue;
    const record = event as { tStartMs?: unknown; dDurationMs?: unknown; segs?: unknown; aAppend?: unknown };
    const start = Number(record.tStartMs);
    if (!Number.isFinite(start) || start < 0) continue;
    const duration = Number(record.dDurationMs);
    const segs = Array.isArray(record.segs) ? record.segs : [];
    const text = segs.map(seg => (seg && typeof seg === 'object' && typeof (seg as { utf8?: unknown }).utf8 === 'string' ? (seg as { utf8: string }).utf8 : '')).join('').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (cues.length && cues[cues.length - 1].text === text && Math.abs(cues[cues.length - 1].start - start) < 800 && record.aAppend) continue;
    cues.push({ start, duration: Number.isFinite(duration) && duration >= 0 ? duration : 0, text });
  }
  return cues;
};

const parse_xml_captions = (raw: string): { start: number; duration: number; text: string }[] => {
  const cues: { start: number; duration: number; text: string }[] = [];
  for (const match of raw.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi)) {
    const attrs = match[1];
    const start = Number(/\bstart\s*=\s*"([^"]+)"/i.exec(attrs)?.[1] ?? 'NaN');
    const dur = Number(/\bdur\s*=\s*"([^"]+)"/i.exec(attrs)?.[1] ?? '0');
    const text = decode_entities(match[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (Number.isFinite(start) && text) cues.push({ start, duration: Number.isFinite(dur) ? dur : 0, text });
  }
  return cues;
};

const group_transcript_cues = (cues: { start: number; duration: number; text: string }[]): ExtractedSegment[] => {
  const ordered = [...cues].sort((a, b) => a.start - b.start);
  const segments: ExtractedSegment[] = [];
  let currentLines: string[] = [];
  let start = ordered[0]?.start ?? 0;
  let end = start;
  let chars = 0;
  const flush = () => {
    if (!currentLines.length) return;
    const text = currentLines.join('\n').trim();
    if (text) segments.push({
      segment: segments.length + 1,
      page: null,
      label: `${format_timestamp(start)}–${format_timestamp(end)}`.slice(0, 64),
      text,
    });
    currentLines = [];
    chars = 0;
  };
  for (const cue of ordered) {
    const line = `[${format_timestamp(cue.start)}] ${strip_control(cue.text).trim()}`;
    if (!line.trim()) continue;
    if (currentLines.length && (cue.start - start >= 30000 || chars + line.length > 1800)) flush();
    if (!currentLines.length) { start = cue.start; end = cue.start; }
    currentLines.push(line);
    chars += line.length + 1;
    end = cue.start + Math.max(0, cue.duration);
    if (segments.reduce((sum, seg) => sum + seg.text.length, 0) + chars > 195000) throw new Error('document too large');
  }
  flush();
  const total = segments.reduce((sum, seg) => sum + seg.text.length, 0);
  if (total > 200000) throw new Error('document too large');
  return segments;
};

export const fetch_youtube_transcript = async (input: string, options: { signal?: AbortSignal } = {}): Promise<ExtractedDocument> => {
  const videoId = parse_youtube_video_id(input);
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}&hl=en`;
  const page = await safe_fetch(watchUrl, {
    maxBytes: 3 * 1048576,
    timeoutMs: 20000,
    signal: options.signal,
    headers: { 'accept-language': 'en-US,en;q=0.9' },
    allowedHosts: youtube_allowed_host,
  });
  const html = page.body.toString('utf8');
  const player = extract_json_assignment(html, 'ytInitialPlayerResponse') as {
    playabilityStatus?: { status?: string; reason?: string };
    videoDetails?: { title?: string; author?: string; lengthSeconds?: string; shortDescription?: string };
    captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: { baseUrl?: string; languageCode?: string; kind?: string; name?: { simpleText?: string; runs?: { text?: string }[] } }[] } };
  } | null;
  if (!player) throw new WebImportError('YouTube returned a page that could not be parsed. Check the video URL and that the video is public.', 422, 'youtube_unavailable');
  const status = player.playabilityStatus?.status || 'OK';
  if (status !== 'OK' && status !== 'LIVE_STREAM_OFFLINE') {
    const reason = player.playabilityStatus?.reason ? `: ${player.playabilityStatus.reason}` : '';
    throw new WebImportError(`This YouTube video is not available for transcript import${reason}`, 422, 'youtube_unavailable');
  }
  const tracks = player.captions?.playerCaptionsTracklistRenderer?.captionTracks;
  if (!Array.isArray(tracks) || !tracks.length) {
    throw new WebImportError('This video has no captions or transcript available. Enable captions or upload a transcript file instead.', 422, 'captions_unavailable');
  }
  const preferred = tracks.find(track => track.baseUrl && (track.languageCode || '').toLowerCase().startsWith('en') && track.kind !== 'asr')
    || tracks.find(track => track.baseUrl && (track.languageCode || '').toLowerCase().startsWith('en'))
    || tracks.find(track => track.baseUrl);
  if (!preferred?.baseUrl) throw new WebImportError('This video has no usable caption track.', 422, 'captions_unavailable');
  let base: URL;
  try { base = new URL(preferred.baseUrl); } catch { throw new WebImportError('YouTube returned an invalid caption URL.', 422, 'captions_unavailable'); }
  if (base.protocol !== 'https:' || !youtube_allowed_host(base.hostname)) throw new WebImportError('YouTube caption track host is not allowed.', 400, 'blocked_url');
  const jsonUrl = new URL(base.toString());
  jsonUrl.searchParams.set('fmt', 'json3');
  let cues: { start: number; duration: number; text: string }[] = [];
  try {
    const captions = await safe_fetch(jsonUrl.toString(), { maxBytes: 3 * 1048576, timeoutMs: 20000, signal: options.signal, allowedHosts: youtube_allowed_host });
    cues = parse_json3_captions(captions.body.toString('utf8'));
    if (!cues.length) cues = parse_xml_captions(captions.body.toString('utf8'));
  } catch {
    const fallback = await safe_fetch(base.toString(), { maxBytes: 3 * 1048576, timeoutMs: 20000, signal: options.signal, allowedHosts: youtube_allowed_host }).catch(() => null);
    if (fallback) cues = parse_json3_captions(fallback.body.toString('utf8'));
    if (!cues.length && fallback) cues = parse_xml_captions(fallback.body.toString('utf8'));
  }
  if (!cues.length) throw new WebImportError('No transcript cues were found for this video.', 422, 'captions_unavailable');
  const segments = group_transcript_cues(cues);
  const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(html);
  const title = strip_control(player.videoDetails?.title || (titleMatch ? decode_entities(titleMatch[1].replace(/\s+/g, ' ')) : '') || `YouTube video ${videoId}`).trim().slice(0, 200);
  const author = strip_control(player.videoDetails?.author || '').trim().slice(0, 160) || null;
  const text = segments.map(segment => segment.text).join('\n\n');
  return {
    text,
    segments,
    pageCount: null,
    meta: {
      sourceType: 'youtube',
      videoId,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      title,
      ...(author ? { author } : {}),
      languageCode: preferred.languageCode || null,
      trackKind: preferred.kind || null,
      cueCount: cues.length,
    },
  };
};

// --- Website & article import ---

const HTML_ENTITIES = decode_entities;

const meta_tags = (html: string): Map<string, string> => {
  const values = new Map<string, string>();
  for (const match of html.matchAll(/<meta\b([^>]*)\/?>/gi)) {
    const attrs = match[1];
    const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    if (!content) continue;
    const key = /\b(?:property|name|itemprop)\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
    if (!key) continue;
    const name = (key[1] ?? key[2] ?? '').trim().toLowerCase();
    const value = HTML_ENTITIES(content[1] ?? content[2] ?? '').replace(/\s+/g, ' ').trim();
    if (name && value && !values.has(name)) values.set(name, value);
  }
  return values;
};

const json_ld_metadata = (html: string): Record<string, unknown> => {
  const output: Record<string, unknown> = {};
  for (const match of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let parsed: unknown;
    try { parsed = JSON.parse(match[1].trim()); } catch { continue; }
    const candidates = Array.isArray(parsed) ? parsed : [parsed];
    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== 'object') continue;
      const record = candidate as Record<string, unknown>;
      const graph = Array.isArray(record['@graph']) ? record['@graph'] as unknown[] : [record];
      for (const node of graph) {
        if (!node || typeof node !== 'object') continue;
        const item = node as Record<string, unknown>;
        if (typeof item.headline === 'string' && !output.headline) output.headline = item.headline;
        if (typeof item.name === 'string' && !output.headline && /Article|Blog|News/i.test(String(item['@type'] ?? ''))) output.headline = item.name;
        if (typeof item.datePublished === 'string' && !output.datePublished) output.datePublished = item.datePublished;
        if (!output.author && item.author) {
          const raw = Array.isArray(item.author) ? item.author[0] : item.author;
          if (typeof raw === 'string') output.author = raw;
          else if (raw && typeof raw === 'object' && typeof (raw as { name?: unknown }).name === 'string') output.author = (raw as { name: string }).name;
        }
        if (!output.publisher && item.publisher && typeof item.publisher === 'object' && typeof (item.publisher as { name?: unknown }).name === 'string') {
          output.publisher = (item.publisher as { name: string }).name;
        }
      }
    }
  }
  return output;
};

const extract_article_segments = (markdown: string, fallbackTitle: string): ExtractedSegment[] => {
  const lines = markdown.split('\n');
  const sections: { heading: string; lines: string[] }[] = [];
  let current: { heading: string; lines: string[] } = { heading: fallbackTitle || 'Article', lines: [] };
  for (const line of lines) {
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(line);
    if (headingMatch) {
      if (current.lines.some(item => item.trim())) sections.push(current);
      const heading = headingMatch[2].replace(/\s+/g, ' ').trim().slice(0, 120);
      current = { heading: heading || fallbackTitle || 'Section', lines: [line] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.lines.some(item => item.trim())) sections.push(current);
  const segments: ExtractedSegment[] = [];
  for (const section of sections) {
    const text = section.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!text) continue;
    segments.push({ segment: segments.length + 1, page: null, label: section.heading.slice(0, 64), text });
    if (segments.length >= 400) break;
  }
  return segments;
};

const html_to_readable = (input: string): string => {
  let html = input
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg|canvas|iframe|form|nav|header|footer|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const body = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html)?.[1]
    || /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html)?.[1]
    || /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html)?.[1]
    || html;
  html = body
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<hr\s*\/?>/gi, '\n\n')
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi, (_, level: string, inner: string) => {
      const text = decode_entities(inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      return text ? `\n\n${'#'.repeat(Math.min(4, Number(level)))} ${text}\n\n` : '\n\n';
    })
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, inner: string) => {
      const text = decode_entities(inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      return text ? `\n- ${text}` : '';
    })
    .replace(/<(p|div|section|article|blockquote|tr|pre|figure|figcaption)\b[^>]*>/gi, '\n')
    .replace(/<\/(p|div|section|article|blockquote|tr|pre|figure|figcaption|ul|ol|table)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const text = decode_entities(html)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.replace(/[ \t\f\v]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return strip_control(text);
};

export type ArticleExtraction = {
  url: string;
  finalUrl: string;
  domain: string;
  title: string;
  author: string | null;
  publisher: string | null;
  publishedAt: string | null;
  description: string | null;
  headings: string[];
  document: ExtractedDocument;
};

export const import_article_url = async (rawUrl: string, options: { signal?: AbortSignal } = {}): Promise<ArticleExtraction> => {
  const fetched = await safe_fetch(rawUrl, { maxBytes: 2 * 1048576, timeoutMs: 15000, signal: options.signal });
  const contentType = String(fetched.headers['content-type'] || '').toLowerCase();
  if (contentType && !contentType.includes('html') && !contentType.includes('xml') && !contentType.includes('text/plain')) {
    throw new WebImportError('URL does not point to an HTML article page.', 422, 'unsupported_content');
  }
  const html = decode_body_text(fetched.body, contentType);
  if (!html.trim()) throw new WebImportError('The page returned no content.', 422, 'empty_page');
  const metas = meta_tags(html);
  const ld = json_ld_metadata(html);
  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1];
  const pick = (...values: unknown[]): string => {
    for (const value of values) {
      if (typeof value === 'string') {
        const clean = HTML_ENTITIES(value.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
        if (clean) return strip_control(clean);
      }
    }
    return '';
  };
  const title = (pick(ld.headline, metas.get('og:title'), metas.get('twitter:title'), h1, titleTag, new URL(fetched.url).hostname) || 'Web article').slice(0, 200);
  const author = pick(ld.author, metas.get('author'), metas.get('article:author'), metas.get('byl')) || null;
  const publisher = pick(ld.publisher, metas.get('og:site_name'), metas.get('publisher')) || null;
  const publishedAt = pick(ld.datePublished, metas.get('article:published_time'), metas.get('datepublished'), metas.get('date'), metas.get('dc.date')) || null;
  const description = pick(metas.get('og:description'), metas.get('description'), metas.get('twitter:description')) || null;
  const readable = html_to_readable(html);
  if (readable.length < 60) throw new WebImportError('Could not extract readable article text from this page.', 422, 'no_readable_text');
  const headings: string[] = [];
  for (const match of html.matchAll(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/gi)) {
    const text = HTML_ENTITIES(match[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (text && text.length <= 160 && !headings.includes(text)) headings.push(strip_control(text));
    if (headings.length >= 40) break;
  }
  let markdown = readable;
  if (!markdown.toLowerCase().includes(title.toLowerCase().slice(0, 32))) {
    markdown = `# ${title}\n\n${markdown}`;
  }
  const segments = extract_article_segments(markdown, title);
  if (!segments.length) throw new WebImportError('Could not extract readable article text from this page.', 422, 'no_readable_text');
  let total = 0;
  for (const segment of segments) {
    total += segment.text.length;
    if (total > 200000) throw new Error('document too large');
  }
  const finalUrl = fetched.url;
  let domain = '';
  try { domain = new URL(finalUrl).hostname.replace(/^www\./, ''); } catch { domain = ''; }
  const text = segments.map(segment => segment.text).join('\n\n');
  return {
    url: rawUrl,
    finalUrl,
    domain,
    title,
    author,
    publisher,
    publishedAt,
    description,
    headings,
    document: {
      text,
      segments,
      pageCount: null,
      meta: {
        sourceType: 'web-article',
        url: finalUrl,
        requestedUrl: rawUrl,
        domain,
        title,
        author,
        publisher,
        publishedAt,
        description,
      },
    },
  };
};

export const clip_to_extracted = (input: { title?: string; url?: string; text: string }): ExtractedDocument => {
  const text = strip_control(input.text.replace(/\r\n?/g, '\n'))
    .split('\n')
    .map(line => line.replace(/[ \t\f\v]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!text) throw new WebImportError('A web clip needs selected text or an article URL.', 400, 'empty_clip');
  if (text.length > 200000) throw new Error('document too large');
  const title = strip_control((input.title || '').replace(/\s+/g, ' ').trim()).slice(0, 200) || 'Web clip';
  let domain = '';
  if (input.url) {
    try { domain = new URL(input.url).hostname.replace(/^www\./, ''); } catch { domain = ''; }
  }
  const paragraphs = text.split(/\n\s*\n/).filter(part => part.trim());
  let segments: ExtractedSegment[];
  if (paragraphs.length <= 1) {
    segments = [{ segment: 1, page: null, label: title.slice(0, 64), text }];
  } else {
    segments = [];
    let buffer = '';
    for (const paragraph of paragraphs) {
      if (buffer && buffer.length + paragraph.length > 1800) {
        segments.push({ segment: segments.length + 1, page: null, label: `${title} · part ${segments.length + 1}`.slice(0, 64), text: buffer.trim() });
        buffer = '';
      }
      buffer += `${buffer ? '\n\n' : ''}${paragraph}`;
    }
    if (buffer.trim()) segments.push({ segment: segments.length + 1, page: null, label: `${title} · part ${segments.length + 1}`.slice(0, 64), text: buffer.trim() });
    if (segments.length === 1) segments[0].label = title.slice(0, 64);
  }
  return {
    text,
    segments,
    pageCount: null,
    meta: {
      sourceType: 'web-clip',
      title,
      ...(input.url ? { url: input.url } : {}),
      ...(domain ? { domain } : {}),
    },
  };
};
