import { assert_owner, with_workspace_db, with_workspace_tx } from './db.ts';
import { has_injected_html, WorkspaceError, type UUID } from './contracts.ts';
import {
  bibliography_to_extracted,
  extract_bibliography_file,
  parse_bibliography,
  zotero_item_to_entry,
  type CitationEntry,
} from '../documents/bibliography.ts';
import { safe_fetch, WebImportError } from '../documents/web-import.ts';
import { create_extracted_source, type CreatedSourceDetail } from './sources.ts';

export type ZoteroIntegrationStatus = {
  connected: boolean;
  libraryType: 'user' | 'group' | null;
  libraryId: string | null;
  hasKey: boolean;
  updatedAt: number | null;
};

type ZoteroConfig = {
  apiKey: string | null;
  libraryType: 'user' | 'group';
  libraryId: string;
  collectionKey: string | null;
};

const public_status = (config: ZoteroConfig | null, updatedAt: number | null): ZoteroIntegrationStatus => config
  ? {
      connected: true,
      libraryType: config.libraryType,
      libraryId: config.libraryId,
      hasKey: Boolean(config.apiKey),
      updatedAt,
    }
  : { connected: false, libraryType: null, libraryId: null, hasKey: false, updatedAt: null };

export const get_zotero_status = (owner: string): ZoteroIntegrationStatus => {
  const safeOwner = assert_owner(owner);
  return with_workspace_db(tx => {
    const row = tx.prepare("SELECT config_json, updated FROM source_integrations WHERE owner = ? AND kind = 'zotero'").get(safeOwner);
    if (!row) return public_status(null, null);
    try {
      const parsed = JSON.parse(String(row.config_json)) as Partial<ZoteroConfig>;
      const config: ZoteroConfig = {
        apiKey: typeof parsed.apiKey === 'string' && parsed.apiKey ? parsed.apiKey : null,
        libraryType: parsed.libraryType === 'group' ? 'group' : 'user',
        libraryId: String(parsed.libraryId ?? ''),
        collectionKey: typeof parsed.collectionKey === 'string' && parsed.collectionKey ? parsed.collectionKey : null,
      };
      return public_status(config, Number(row.updated ?? 0));
    } catch {
      return public_status(null, null);
    }
  });
};

const validate_library_id = (raw: unknown): string => {
  const value = String(raw ?? '').trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(value)) throw new WorkspaceError('bad_request', 'invalid Zotero library id');
  return value;
};

const validate_collection_key = (raw: unknown): string | null => {
  if (raw === undefined || raw === null || raw === '') return null;
  const value = String(raw).trim();
  if (!/^[A-Za-z0-9]{1,32}$/.test(value)) throw new WorkspaceError('bad_request', 'invalid Zotero collection key');
  return value;
};

export const save_zotero_integration = (
  owner: string,
  raw: { apiKey?: unknown; libraryType?: unknown; libraryId?: unknown; collectionKey?: unknown },
  now = Date.now()
): ZoteroIntegrationStatus => {
  const safeOwner = assert_owner(owner);
  if (!raw || typeof raw !== 'object') throw new WorkspaceError('bad_request', 'invalid Zotero connection');
  const libraryType = raw.libraryType === 'group' ? 'group' : raw.libraryType === 'user' || raw.libraryType === undefined ? 'user' : (() => { throw new WorkspaceError('bad_request', 'invalid Zotero library type'); })();
  const libraryId = validate_library_id(raw.libraryId);
  const collectionKey = validate_collection_key(raw.collectionKey);
  let apiKey: string | null = null;
  if (raw.apiKey !== undefined && raw.apiKey !== null) {
    if (typeof raw.apiKey !== 'string') throw new WorkspaceError('bad_request', 'invalid Zotero API key');
    const trimmed = raw.apiKey.trim();
    if (trimmed.length > 512 || /[\u0000-\u001f\u007f]/.test(trimmed)) throw new WorkspaceError('bad_request', 'invalid Zotero API key');
    apiKey = trimmed || null;
  }
  return with_workspace_db(db => with_workspace_tx(db, tx => {
    if (raw.apiKey === undefined) {
      const existing = tx.prepare("SELECT config_json FROM source_integrations WHERE owner = ? AND kind = 'zotero'").get(safeOwner);
      if (existing) {
        try {
          const parsed = JSON.parse(String(existing.config_json)) as Partial<ZoteroConfig>;
          if (typeof parsed.apiKey === 'string' && parsed.apiKey) apiKey = parsed.apiKey;
        } catch { /* ignore */ }
      }
    }
    const config: ZoteroConfig = { apiKey, libraryType, libraryId, collectionKey };
    tx.prepare(
      `INSERT INTO source_integrations (owner, kind, config_json, updated) VALUES (?, 'zotero', ?, ?)
       ON CONFLICT(owner, kind) DO UPDATE SET config_json = excluded.config_json, updated = excluded.updated`
    ).run(safeOwner, JSON.stringify(config), now);
    return public_status(config, now);
  }));
};

const read_config = (owner: string): ZoteroConfig | null => {
  const safeOwner = assert_owner(owner);
  return with_workspace_db(tx => {
    const row = tx.prepare("SELECT config_json FROM source_integrations WHERE owner = ? AND kind = 'zotero'").get(safeOwner);
    if (!row) return null;
    try {
      const parsed = JSON.parse(String(row.config_json)) as Partial<ZoteroConfig>;
      return {
        apiKey: typeof parsed.apiKey === 'string' && parsed.apiKey ? parsed.apiKey : null,
        libraryType: parsed.libraryType === 'group' ? 'group' : 'user',
        libraryId: String(parsed.libraryId ?? ''),
        collectionKey: typeof parsed.collectionKey === 'string' && parsed.collectionKey ? parsed.collectionKey : null,
      };
    } catch { return null; }
  });
};

export const clear_zotero_integration = (owner: string): { cleared: boolean } => {
  const safeOwner = assert_owner(owner);
  return with_workspace_db(tx => {
    const changes = Number(tx.prepare("DELETE FROM source_integrations WHERE owner = ? AND kind = 'zotero'").run(safeOwner).changes);
    return { cleared: changes > 0 };
  });
};

const ZOTERO_HOST = 'api.zotero.org';
const zotero_host_allowed = (hostname: string): boolean => hostname.toLowerCase() === ZOTERO_HOST;

export const fetch_zotero_collection = async (
  input: { libraryType: 'user' | 'group'; libraryId: string; collectionKey?: string | null; apiKey?: string | null },
  options: { signal?: AbortSignal; maxItems?: number } = {}
): Promise<{ items: unknown[]; collectionName: string | null }> => {
  const maxItems = Math.max(1, Math.min(1000, options.maxItems ?? 300));
  const base = `https://${ZOTERO_HOST}/${input.libraryType === 'group' ? 'groups' : 'users'}/${encodeURIComponent(input.libraryId)}`;
  const collectionKey = input.collectionKey ? encodeURIComponent(input.collectionKey) : null;
  const headers: Record<string, string> = { 'zotero-api-version': '3', accept: 'application/json' };
  if (input.apiKey) headers.authorization = `Bearer ${input.apiKey}`;
  const request = async (url: string) => {
    try {
      return await safe_fetch(url, { maxBytes: 4 * 1048576, timeoutMs: 20000, signal: options.signal, headers, allowedHosts: zotero_host_allowed });
    } catch (err) {
      if (err instanceof WebImportError) {
        if (err.code === 'remote_error') throw new WebImportError('Zotero refused the request. Check the library ID and API key permissions.', 422, 'zotero_error');
        if (err.code === 'not_found') throw new WebImportError('Zotero library or collection was not found, or is not accessible with this key.', 404, 'zotero_not_found');
        throw new WebImportError(err.message, err.status, err.code);
      }
      throw err;
    }
  };
  let collectionName: string | null = null;
  if (collectionKey) {
    try {
      const meta = await request(`${base}/collections/${collectionKey}`);
      const parsed = JSON.parse(meta.body.toString('utf8')) as { data?: { name?: unknown } };
      if (parsed?.data && typeof parsed.data.name === 'string') collectionName = parsed.data.name.slice(0, 120);
    } catch { /* collection metadata is optional */ }
  }
  const path = collectionKey ? `${base}/collections/${collectionKey}/items/top` : `${base}/items/top`;
  const items: unknown[] = [];
  for (let start = 0; start < maxItems; start += 100) {
    const response = await request(`${path}?format=json&limit=100&start=${start}`);
    let page: unknown;
    try { page = JSON.parse(response.body.toString('utf8')); } catch { throw new WebImportError('Zotero returned an invalid JSON response.', 422, 'zotero_error'); }
    if (!Array.isArray(page)) throw new WebImportError('Zotero returned an unexpected response shape.', 422, 'zotero_error');
    items.push(...page.slice(0, maxItems - items.length));
    if (page.length < 100) break;
  }
  // Attach child notes for a bounded number of top-level items, preserving Zotero notes as citation notes.
  for (const item of items.slice(0, 25)) {
    if (!item || typeof item !== 'object') continue;
    const record = item as { key?: unknown; data?: { itemType?: unknown } };
    if (typeof record.key !== 'string' || !/^[A-Za-z0-9]{1,32}$/.test(record.key)) continue;
    try {
      const child = await request(`${base}/items/${encodeURIComponent(record.key)}/children?itemType=note&format=json&limit=20`);
      const notes = JSON.parse(child.body.toString('utf8'));
      if (!Array.isArray(notes)) continue;
      const plainNotes = notes
        .map(note => (note && typeof note === 'object' && typeof (note as { data?: { note?: unknown } }).data?.note === 'string'
          ? (note as { data: { note: string } }).data.note.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
          : ''))
        .filter(Boolean);
      if (plainNotes.length) {
        const data = (record as { data?: Record<string, unknown> }).data ?? {};
        const existing = typeof data.extra === 'string' ? data.extra : '';
        data.extra = [existing, ...plainNotes].filter(Boolean).join('\n');
        record.data = data;
      }
    } catch { /* child notes are best-effort */ }
  }
  return { items, collectionName };
};

const keywords_from_entries = (entries: CitationEntry[]): string[] => {
  const counts = new Map<string, number>();
  for (const entry of entries) for (const keyword of entry.keywords) counts.set(keyword, (counts.get(keyword) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([keyword]) => keyword);
};

export const import_zotero_file = (
  owner: string,
  input: { filename: string; mime: string; data: Buffer; format?: 'bibtex' | 'ris' | 'csl-json'; notebookId?: UUID; instructions?: string }
): CreatedSourceDetail => {
  const safeOwner = assert_owner(owner);
  const raw = input.data.toString('utf8');
  if (!raw.trim()) throw new WorkspaceError('bad_request', 'bibliography file is empty');
  const format = input.format ?? (input.filename.toLowerCase().endsWith('.json') ? 'csl-json' : input.filename.toLowerCase().endsWith('.ris') ? 'ris' : 'bibtex');
  const entries = parse_bibliography(raw, format);
  if (!entries.length) throw new WorkspaceError('bad_request', 'no bibliography entries were found in this file', 422);
  const extracted = format === 'bibtex' || format === 'ris'
    ? extract_bibliography_file(raw, input.filename)
    : bibliography_to_extracted(entries, { title: input.filename, zoteroFormat: 'csl-json' });
  const keywords = keywords_from_entries(entries);
  const segments = extracted.segments.map(segment => ({ segment: segment.segment, page: segment.page, label: segment.label ?? null, text: segment.text }));
  return create_extracted_source(safeOwner, {
    filename: input.filename,
    mime: input.mime,
    extracted: {
      ...extracted,
      segments,
      meta: {
        ...(extracted.meta ?? {}),
        sourceType: 'bibliography',
        entryCount: entries.length,
        ...(keywords.length ? { keywords } : {}),
        ...(typeof extracted.meta?.title === 'string' ? { title: extracted.meta.title } : { title: input.filename }),
      },
    },
    original: input.data,
    meta: { sourceType: 'bibliography', entryCount: entries.length, ...(keywords.length ? { keywords } : {}) },
    notebookId: input.notebookId,
    instructions: input.instructions,
    sourceTypeHint: 'bibliography',
  });
};

export const import_zotero_collection = async (
  owner: string,
  options: { notebookId?: UUID; instructions?: string; signal?: AbortSignal; libraryType?: 'user' | 'group'; libraryId?: string; collectionKey?: string | null; apiKey?: string | null } = {}
): Promise<CreatedSourceDetail> => {
  const safeOwner = assert_owner(owner);
  const stored = read_config(safeOwner);
  const libraryType = options.libraryType ?? stored?.libraryType;
  const libraryId = options.libraryId ?? stored?.libraryId;
  if (!libraryType || !libraryId) throw new WorkspaceError('bad_request', 'connect a Zotero library first');
  const collectionKey = options.collectionKey !== undefined ? options.collectionKey : stored?.collectionKey ?? null;
  const apiKey = options.apiKey !== undefined ? options.apiKey : stored?.apiKey ?? null;
  if (!stored && (options.apiKey !== undefined || options.collectionKey !== undefined || options.libraryId !== undefined)) {
    save_zotero_integration(safeOwner, {
      libraryType,
      libraryId,
      collectionKey: collectionKey ?? undefined,
      ...(apiKey !== null ? { apiKey } : {}),
    });
  }
  let fetched: { items: unknown[]; collectionName: string | null };
  try {
    fetched = await fetch_zotero_collection({ libraryType, libraryId, collectionKey, apiKey }, { signal: options.signal });
  } catch (err) {
    if (err instanceof WorkspaceError) throw err;
    if (err instanceof WebImportError) throw new WorkspaceError('bad_request', err.message, err.status);
    throw err;
  }
  const entries = fetched.items.map(zotero_item_to_entry).filter((entry): entry is CitationEntry => Boolean(entry));
  if (!entries.length) throw new WorkspaceError('bad_request', 'this Zotero collection has no importable items', 422);
  const title = fetched.collectionName || `Zotero ${libraryType} library ${libraryId}`;
  const extracted = bibliography_to_extracted(entries, {
    title,
    zotero: { libraryType, libraryId, collectionKey, itemCount: entries.length },
  });
  const keywords = keywords_from_entries(entries);
  const segments = extracted.segments.map(segment => ({ segment: segment.segment, page: segment.page, label: segment.label ?? null, text: segment.text }));
  return create_extracted_source(safeOwner, {
    filename: `${title} (Zotero).bib`.slice(0, 255),
    mime: 'application/x-bibtex',
    extracted: {
      ...extracted,
      segments,
      meta: {
        ...(extracted.meta ?? {}),
        sourceType: 'bibliography',
        title,
        entryCount: entries.length,
        zotero: { libraryType, libraryId, collectionKey, itemCount: entries.length },
        ...(keywords.length ? { keywords } : {}),
      },
    },
    meta: {
      sourceType: 'bibliography',
      title,
      entryCount: entries.length,
      zotero: { libraryType, libraryId, collectionKey, itemCount: entries.length },
      ...(keywords.length ? { keywords } : {}),
    },
    notebookId: options.notebookId,
    instructions: options.instructions,
    sourceTypeHint: 'bibliography',
  });
};

export const parse_zotero_connection_body = (raw: unknown): { libraryType: 'user' | 'group'; libraryId: string; collectionKey: string | null; apiKey?: string } => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WorkspaceError('bad_request', 'invalid Zotero import request');
  const body = raw as Record<string, unknown>;
  const libraryType = body.libraryType === 'group' ? 'group' : 'user';
  const libraryId = validate_library_id(body.libraryId);
  const collectionKey = validate_collection_key(body.collectionKey);
  const parsed: { libraryType: 'user' | 'group'; libraryId: string; collectionKey: string | null; apiKey?: string } = { libraryType, libraryId, collectionKey };
  if (body.apiKey !== undefined) {
    if (typeof body.apiKey !== 'string' || body.apiKey.length > 512 || /[\u0000-\u001f\u007f]/.test(body.apiKey) || has_injected_html(body.apiKey)) {
      throw new WorkspaceError('bad_request', 'invalid Zotero API key');
    }
    parsed.apiKey = body.apiKey.trim();
  }
  return parsed;
};
