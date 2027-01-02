import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { assert_owner, with_workspace_db } from './db.ts';
import { tokenize_terms } from '../documents/retrieve.ts';
import { has_injected_html, is_uuid, WorkspaceError, type UUID } from './contracts.ts';
import { ocr_capabilities } from '../documents/ocr.ts';

export type CredibilitySignal = {
  id: string;
  label: string;
  detail: string;
  state: 'supporting' | 'neutral' | 'missing';
  weight: number;
  evidence?: string;
};

export type SourceCredibility = {
  heuristic: true;
  disclaimer: string;
  level: 'limited' | 'moderate' | 'stronger';
  score: number;
  publisherType: string | null;
  domain: string | null;
  signals: CredibilitySignal[];
};

export type SourceTag = { tag: string; kind: 'auto' | 'user' };

export type SourceDuplicateWarning = {
  sourceId: UUID;
  filename: string;
  kind: 'exact' | 'near';
  similarity: number;
};

export type SourceOcrInfo = {
  status: string;
  engine: string | null;
  lowTextPages: number[];
  ocrPages: number[];
  detail: string;
};

export type SourceInsight = {
  sourceId: UUID;
  filename: string;
  contentSha256: string | null;
  simhash: string | null;
  ocr: SourceOcrInfo;
  meta: Record<string, unknown>;
  credibility: SourceCredibility;
  tags: SourceTag[];
  duplicateWarnings: SourceDuplicateWarning[];
  annotations: number;
  versions: number;
  revision: number;
};

export type ComputedIntel = {
  contentSha256: string;
  simhash: string;
  signature: string[];
  credibility: SourceCredibility;
  autoTags: string[];
  meta: Record<string, unknown>;
  ocrStatus: string;
  ocrDetail: string | null;
};

const DISCLAIMER = 'Heuristic indicators assembled from document text and metadata only. They are not a verification of accuracy, authority, or peer review.';

const EXTRA_STOPWORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'also', 'although', 'among', 'another', 'because', 'before', 'being',
  'below', 'between', 'both', 'chapter', 'content', 'could', 'course', 'document', 'during', 'each', 'example', 'figure',
  'first', 'following', 'from', 'further', 'have', 'including', 'into', 'introduction', 'lecture', 'like', 'material',
  'more', 'most', 'notes', 'only', 'other', 'over', 'page', 'part', 'pdf', 'present', 'section', 'should', 'show', 'some',
  'study', 'such', 'table', 'than', 'their', 'them', 'there', 'these', 'they', 'this', 'those', 'through', 'topic', 'under',
  'using', 'very', 'were', 'what', 'when', 'where', 'which', 'while', 'with', 'within', 'without', 'would', 'your',
  'image', 'text', 'slide', 'sheet', 'file', 'source', 'source-type', 'untitled', 'abstract', 'keywords', 'references',
]);

export const sha256_hex = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex');

const terms_of = (text: string): string[] => tokenize_terms(text).filter(term => term.length >= 3 && !EXTRA_STOPWORDS.has(term) && !/^\d+$/.test(term));

const frequencies = (text: string): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const term of terms_of(text)) counts.set(term, (counts.get(term) ?? 0) + 1);
  return counts;
};

export const simhash_of_text = (text: string): string => {
  const counts = frequencies(text);
  const vector = new Array<number>(64).fill(0);
  for (const [term, weight] of counts) {
    const digest = createHash('sha256').update(term).digest();
    const hash = digest.readBigUInt64BE(0);
    for (let bit = 0; bit < 64; bit++) {
      if ((hash >> BigInt(bit)) & 1n) vector[bit] += weight;
      else vector[bit] -= weight;
    }
  }
  let result = 0n;
  for (let bit = 0; bit < 64; bit++) if (vector[bit] > 0) result |= 1n << BigInt(bit);
  return result.toString(16).padStart(16, '0');
};

export const signature_of_text = (text: string): string[] => {
  const counts = frequencies(text);
  return [...counts.entries()]
    .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
    .slice(0, 256)
    .map(([term]) => term);
};

export const jaccard_similarity = (a: readonly string[], b: readonly string[]): number => {
  if (!a.length || !b.length) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const item of setA) if (setB.has(item)) intersection++;
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
};

export const hamming_distance_hex = (a: string, b: string): number => {
  try {
    let xor = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
    let count = 0;
    while (xor > 0n) {
      count += Number(xor & 1n);
      xor >>= 1n;
    }
    return count;
  } catch {
    return 64;
  }
};

const domain_of = (meta: Record<string, unknown>): string => {
  const raw = typeof meta.url === 'string' ? meta.url : typeof meta.requestedUrl === 'string' ? meta.requestedUrl : '';
  if (raw) {
    try { return new URL(raw).hostname.toLowerCase().replace(/^www\./, ''); } catch { /* ignore */ }
  }
  return typeof meta.domain === 'string' ? meta.domain.toLowerCase().replace(/^www\./, '') : '';
};

const publisher_type_for = (domain: string, sourceType: string): string => {
  if (!domain) return 'Local document (no web domain metadata)';
  if (domain.endsWith('.edu') || domain.endsWith('.ac.uk') || domain.endsWith('.edu.au')) return `Education domain (${domain})`;
  if (domain.endsWith('.gov') || domain.endsWith('.gov.uk')) return `Government domain (${domain})`;
  if (domain.endsWith('.org')) return `Nonprofit organization domain (${domain})`;
  if (/(^|\.)(arxiv\.org|biorxiv\.org|medrxiv\.org|ssrn\.com|preprints\.org)$/.test(domain)) return `Preprint repository (${domain})`;
  if (domain === 'youtube.com' || domain.endsWith('.youtube.com')) return `Video platform transcript (${domain})`;
  if (sourceType === 'web-article' || sourceType === 'web-clip') return `Website (${domain})`;
  return `Website (${domain})`;
};

export const heuristic_credibility = (input: {
  text: string;
  meta?: Record<string, unknown>;
  filename?: string;
}): SourceCredibility => {
  const meta = input.meta ?? {};
  const text = input.text.slice(0, 160000);
  const lower = text.toLowerCase();
  const wordCount = Math.max(1, (lower.match(/[a-z0-9]+/g) ?? []).length);
  const domain = domain_of(meta);
  const sourceType = typeof meta.sourceType === 'string' ? meta.sourceType : '';
  const publisher = publisher_type_for(domain, sourceType);
  const signals: CredibilitySignal[] = [];

  const scholarshipDomain = domain && (domain.endsWith('.edu') || domain.endsWith('.gov') || domain.endsWith('.ac.uk') || /(arxiv\.org|pubmed\.ncbi\.nlm\.nih\.gov|doi\.org|jstor\.org|springer\.com|sciencedirect\.com|wiley\.com|nature\.com|science\.org|tandfonline\.com|sagepub\.com|ieee\.org|acm\.org)$/.test(domain));
  signals.push({
    id: 'publisher',
    label: 'Publisher / domain type',
    detail: publisher,
    state: scholarshipDomain ? 'supporting' : 'neutral',
    weight: 10,
  });

  const doiMatch = /\b10\.\d{4,9}\/[^\s"<>),;]+/i.exec(text) ?? (typeof meta.doi === 'string' ? [meta.doi] as unknown as RegExpExecArray : null);
  const doi = doiMatch ? String(doiMatch[0]).replace(/[.,;]+$/, '') : null;
  signals.push({
    id: 'doi',
    label: 'DOI marker',
    detail: doi ? `DOI identifier detected: ${doi.slice(0, 80)}` : 'No DOI identifier detected in the extracted text or metadata.',
    state: doi ? 'supporting' : 'missing',
    weight: 20,
    ...(doi ? { evidence: doi.slice(0, 100) } : {}),
  });

  const referenceHeadingMatch = /(?:^|\n)\s*(?:references|bibliography|works cited|literature cited|citations)\s*(?:\n|$)/i.exec(text);
  const referenceHeading = Boolean(referenceHeadingMatch);
  const referenceTail = referenceHeadingMatch ? text.slice(referenceHeadingMatch.index + referenceHeadingMatch[0].length) : '';
  const referenceEntries = referenceTail
    ? referenceTail
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 25 && /(?:\(\d{4}\)|\b(?:18|19|20|21)\d{2}\b|doi:|https?:\/\/)/i.test(line)).length
    : 0;
  const inTextCitations = (text.match(/\([A-Z][A-Za-z-]+(?:\s+(?:et al\.?|&\s+[A-Z][A-Za-z-]+))?,?\s*(?:18|19|20|21)\d{2}[a-z]?(?:,\s*[^)]+)?\)/g) ?? []).length
    + (text.match(/\[\d{1,3}(?:[,–-]\s*\d{1,3})*\]/g) ?? []).length;
  const referenceDensity = (referenceEntries + inTextCitations) / (wordCount / 1000);
  const refsState: CredibilitySignal['state'] = referenceEntries >= 3 || inTextCitations >= 3 ? 'supporting' : (referenceEntries > 0 || inTextCitations > 0 ? 'neutral' : 'missing');
  signals.push({
    id: 'references',
    label: 'Citation / reference density',
    detail: referenceHeading || referenceEntries || inTextCitations
      ? `${referenceEntries} reference entr${referenceEntries === 1 ? 'y' : 'ies'} and ${inTextCitations} in-text citation marker${inTextCitations === 1 ? '' : 's'} (~${referenceDensity.toFixed(1)} per 1,000 words).`
      : 'No reference section, bibliography, or in-text citation markers detected.',
    state: refsState,
    weight: 20,
  });

  const venueMarker = typeof meta.container === 'string' ? meta.container : typeof meta.publisher === 'string' ? meta.publisher : '';
  const peerMarker = /\b(peer[- ]reviewed|journal|proceedings|volume\s+\d+|issue\s+\d+|issn|isbn)\b/i.test(`${venueMarker} ${text.slice(0, 4000)}`);
  const peerState: CredibilitySignal['state'] = doi && (referenceEntries > 0 || venueMarker) ? 'supporting' : peerMarker && (doi || referenceEntries > 0) ? 'neutral' : 'missing';
  signals.push({
    id: 'peer_markers',
    label: 'Peer-review markers (heuristic)',
    detail: peerState === 'missing'
      ? 'No journal, proceedings, ISSN, or DOI + reference combination detected.'
      : `Scholarly markers detected${venueMarker ? ` in venue metadata (${venueMarker.slice(0, 60)})` : ''}${doi ? ' with a DOI' : ''}${referenceEntries ? ' and a reference list' : ''}. Not independently verified.`,
    state: peerState,
    weight: 15,
  });

  const published = typeof meta.publishedAt === 'string' && meta.publishedAt.trim() ? meta.publishedAt.trim() : null;
  const yearMatches = [...new Set((text.match(/\b(1[5-9]\d{2}|20\d{2}|21\d{2})\b/g) ?? []).slice(0, 5))];
  signals.push({
    id: 'date',
    label: 'Publication date presence',
    detail: published ? `Publication date in metadata: ${published.slice(0, 40)}` : yearMatches.length ? `Year markers in text: ${yearMatches.join(', ')}` : 'No publication date or year markers detected.',
    state: published ? 'supporting' : yearMatches.length ? 'neutral' : 'missing',
    weight: 10,
    ...(published ? { evidence: published.slice(0, 60) } : {}),
  });

  const metaAuthor = typeof meta.author === 'string' && meta.author.trim() ? meta.author.trim() : null;
  const byline = /\bby\s+([A-Z][a-z]+(?:\s+[A-Z]\.)?\s+[A-Z][a-z]+)\b/.exec(text.slice(0, 3000))?.[1] ?? null;
  const author = metaAuthor || byline;
  signals.push({
    id: 'author',
    label: 'Author presence',
    detail: author ? `Author signal: ${author.slice(0, 80)}` : 'No author metadata or byline detected.',
    state: author ? 'supporting' : 'missing',
    weight: 15,
    ...(author ? { evidence: author.slice(0, 100) } : {}),
  });

  const supporting = signals.filter(signal => signal.state === 'supporting');
  const neutral = signals.filter(signal => signal.state === 'neutral');
  const totalWeight = signals.reduce((sum, signal) => sum + signal.weight, 0);
  const earned = supporting.reduce((sum, signal) => sum + signal.weight, 0) + neutral.reduce((sum, signal) => sum + signal.weight * 0.5, 0);
  const score = Math.max(0, Math.min(100, Math.round((earned / Math.max(1, totalWeight)) * 100)));
  const level: SourceCredibility['level'] = score >= 65 ? 'stronger' : score >= 35 ? 'moderate' : 'limited';
  return {
    heuristic: true,
    disclaimer: DISCLAIMER,
    level,
    score,
    publisherType: publisher,
    domain: domain || null,
    signals,
  };
};

const TYPE_TAGS: Record<string, string[]> = {
  pdf: ['pdf'],
  docx: ['document'],
  epub: ['epub', 'textbook'],
  pptx: ['pptx', 'slides'],
  xlsx: ['xlsx', 'spreadsheet'],
  csv: ['csv', 'spreadsheet'],
  bibliography: ['bibliography', 'citations'],
  youtube: ['youtube', 'transcript', 'video'],
  'web-article': ['web-article'],
  'web-clip': ['web-clip'],
  image: ['image', 'ocr'],
};

export const normalize_tag = (raw: unknown): string => {
  if (typeof raw !== 'string') throw new WorkspaceError('bad_request', 'invalid tag');
  const tag = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!tag || tag.length > 40) throw new WorkspaceError('bad_request', 'tags must be between 1 and 40 characters');
  if (has_injected_html(tag) || /[\u0000-\u001f\u007f]/.test(tag)) throw new WorkspaceError('bad_request', 'invalid tag');
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(tag)) throw new WorkspaceError('bad_request', 'tags may contain letters, numbers, spaces, hyphens and underscores');
  return tag;
};

export const derive_auto_tags = (input: {
  filename?: string;
  mime?: string | null;
  meta?: Record<string, unknown>;
  text: string;
  subject?: string | null;
}): string[] => {
  const meta = input.meta ?? {};
  const sourceType = typeof meta.sourceType === 'string' ? meta.sourceType : '';
  const tags: string[] = [];
  const push = (raw: string) => {
    try {
      const tag = normalize_tag(raw);
      if (!tags.includes(tag)) tags.push(tag);
    } catch { /* skip invalid derived tags */ }
  };
  for (const typeTag of TYPE_TAGS[sourceType] ?? []) push(typeTag);
  if (!TYPE_TAGS[sourceType] && input.filename) {
    const ext = input.filename.toLowerCase().split('.').pop() || '';
    if (ext === 'pdf') push('pdf');
    else if (['md', 'markdown', 'txt'].includes(ext)) push('notes');
    else if (ext) push(ext);
  }
  if (typeof input.subject === 'string' && input.subject.trim()) push(input.subject.slice(0, 30));
  if (typeof meta.channel === 'string') push('video');
  if (typeof meta.title === 'string' && /(textbook|handbook|introduction|guide)/i.test(meta.title)) push('textbook');
  if (Array.isArray(meta.keywords)) {
    for (const keyword of meta.keywords.slice(0, 4)) if (typeof keyword === 'string') push(keyword);
  }
  const headingsText = Array.isArray(meta.headings) ? meta.headings.filter(item => typeof item === 'string').join(' ').slice(0, 1200) : '';
  const titleText = typeof meta.title === 'string' ? meta.title : '';
  const weightCounts = new Map<string, number>();
  for (const term of terms_of(`${titleText} ${headingsText}`)) weightCounts.set(term, (weightCounts.get(term) ?? 0) + 4);
  for (const term of terms_of(input.text.slice(0, 6000))) weightCounts.set(term, (weightCounts.get(term) ?? 0) + 1);
  const topTerms = [...weightCounts.entries()]
    .filter(([term]) => term.length >= 4 && term.length <= 28 && !/^\d+$/.test(term))
    .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([term]) => term);
  for (const term of topTerms) push(term);
  return tags.slice(0, 9);
};

export const compute_source_intel = (input: {
  text: string;
  meta?: Record<string, unknown>;
  filename?: string;
  mime?: string | null;
  original?: Buffer | null;
  ocrStatus?: string;
  ocrDetail?: string | null;
  subject?: string | null;
  sourceTypeHint?: string;
}): ComputedIntel => {
  const meta: Record<string, unknown> = { ...(input.meta ?? {}) };
  if (!meta.sourceType) meta.sourceType = input.sourceTypeHint || (input.mime === 'application/pdf' ? 'pdf' : input.mime === 'text/markdown' || input.mime === 'text/plain' ? 'notes' : input.mime?.includes('wordprocessing') ? 'docx' : input.mime === 'text/csv' ? 'csv' : 'document');
  const contentSha256 = input.original && input.original.length
    ? sha256_hex(input.original)
    : sha256_hex(input.text);
  return {
    contentSha256,
    simhash: simhash_of_text(input.text),
    signature: signature_of_text(input.text),
    credibility: heuristic_credibility({ text: input.text, meta, filename: input.filename }),
    autoTags: derive_auto_tags({ filename: input.filename, mime: input.mime, meta, text: input.text, subject: input.subject }),
    meta,
    ocrStatus: input.ocrStatus ?? 'not_needed',
    ocrDetail: input.ocrDetail ?? null,
  };
};

export const write_source_intel_in_tx = (
  tx: DatabaseSync,
  owner: string,
  sourceId: UUID,
  intel: ComputedIntel,
  now = Date.now()
): void => {
  const safeOwner = assert_owner(owner);
  tx.prepare(
    `INSERT INTO source_intel (owner, source_id, content_sha256, simhash, signature_json, ocr_status, ocr_detail, meta_json, credibility_json, updated)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(owner, source_id) DO UPDATE SET
       content_sha256 = excluded.content_sha256,
       simhash = excluded.simhash,
       signature_json = excluded.signature_json,
       ocr_status = excluded.ocr_status,
       ocr_detail = excluded.ocr_detail,
       meta_json = excluded.meta_json,
       credibility_json = excluded.credibility_json,
       updated = excluded.updated`
  ).run(
    safeOwner,
    sourceId,
    intel.contentSha256,
    intel.simhash,
    JSON.stringify(intel.signature),
    intel.ocrStatus,
    intel.ocrDetail,
    JSON.stringify(intel.meta),
    JSON.stringify(intel.credibility),
    now
  );
  tx.prepare("DELETE FROM source_tags WHERE owner = ? AND source_id = ? AND kind = 'auto'").run(safeOwner, sourceId);
  const insertTag = tx.prepare(
    "INSERT OR IGNORE INTO source_tags (owner, source_id, tag, kind, created) VALUES (?, ?, ?, 'auto', ?)"
  );
  for (const tag of intel.autoTags) insertTag.run(safeOwner, sourceId, tag, now);
};

export const source_text_in_tx = (tx: DatabaseSync, owner: string, sourceId: UUID): string => {
  const rows = tx.prepare('SELECT text FROM source_segments WHERE owner = ? AND source_id = ? ORDER BY segment ASC').all(assert_owner(owner), sourceId);
  return rows.map(row => String(row.text)).join('\n\n');
};

export const ensure_source_intel_in_tx = (
  tx: DatabaseSync,
  owner: string,
  sourceId: UUID,
  options: { now?: number; refresh?: boolean } = {}
): boolean => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(sourceId)) return false;
  if (!options.refresh && tx.prepare('SELECT 1 FROM source_intel WHERE owner = ? AND source_id = ?').get(safeOwner, sourceId)) return true;
  const row = tx.prepare('SELECT filename, mime, original, state FROM library_sources WHERE owner = ? AND id = ?').get(safeOwner, sourceId);
  if (!row || String(row.state) === 'deleted') return false;
  const text = source_text_in_tx(tx, safeOwner, sourceId);
  const original = row.original instanceof Uint8Array ? Buffer.from(row.original) : null;
  const existing = tx.prepare('SELECT meta_json, ocr_status, ocr_detail FROM source_intel WHERE owner = ? AND source_id = ?').get(safeOwner, sourceId);
  let meta: Record<string, unknown> = {};
  if (existing) {
    try { meta = JSON.parse(String(existing.meta_json)) as Record<string, unknown>; } catch { meta = {}; }
  }
  const intel = compute_source_intel({
    text,
    meta,
    filename: String(row.filename),
    mime: row.mime === null ? null : String(row.mime),
    original,
    ocrStatus: existing ? String(existing.ocr_status) : undefined,
    ocrDetail: existing && existing.ocr_detail !== null ? String(existing.ocr_detail) : null,
  });
  write_source_intel_in_tx(tx, safeOwner, sourceId, intel, options.now ?? Date.now());
  return true;
};

export const ensure_owner_intel_backfill_in_tx = (tx: DatabaseSync, owner: string, limit = 100): void => {
  const safeOwner = assert_owner(owner);
  const rows = tx.prepare(
    `SELECT s.id AS id FROM library_sources s
     LEFT JOIN source_intel i ON i.owner = s.owner AND i.source_id = s.id
     WHERE s.owner = ? AND s.state = 'ready' AND i.source_id IS NULL
     ORDER BY s.updated DESC LIMIT ?`
  ).all(safeOwner, Math.max(1, Math.min(200, limit)));
  for (const row of rows) {
    try { ensure_source_intel_in_tx(tx, safeOwner, String(row.id)); } catch { /* individual malformed source should not break the list */ }
  }
};

const parse_signature = (raw: unknown): string[] => {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(item => typeof item === 'string') : [];
  } catch { return []; }
};

const parse_json_object = <T>(raw: unknown, fallback: T): T => {
  if (typeof raw !== 'string') return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as T : fallback;
  } catch { return fallback; }
};

const EMPTY_CREDIBILITY: SourceCredibility = {
  heuristic: true,
  disclaimer: DISCLAIMER,
  level: 'limited',
  score: 0,
  publisherType: null,
  domain: null,
  signals: [],
};

export type SourceIntelRow = {
  sourceId: UUID;
  filename: string;
  mime: string | null;
  revision: number;
  contentSha256: string | null;
  simhash: string | null;
  signature: string[];
  ocrStatus: string;
  ocrDetail: string | null;
  meta: Record<string, unknown>;
  credibility: SourceCredibility;
  updated: number;
};

export const read_source_intel_rows_in_tx = (tx: DatabaseSync, owner: string, options: { sourceId?: UUID; readyOnly?: boolean } = {}): SourceIntelRow[] => {
  const safeOwner = assert_owner(owner);
  if (options.sourceId && !is_uuid(options.sourceId)) return [];
  if (options.sourceId) ensure_source_intel_in_tx(tx, safeOwner, options.sourceId);
  else ensure_owner_intel_backfill_in_tx(tx, safeOwner);
  const params: string[] = [safeOwner];
  const filters = ["s.state <> 'deleted'"];
  if (options.readyOnly) filters.push("s.state = 'ready'");
  if (options.sourceId) { filters.push('s.id = ?'); params.push(options.sourceId); }
  const rows = tx.prepare(
    `SELECT s.id AS id, s.filename AS filename, s.mime AS mime, s.revision AS revision,
            i.content_sha256 AS content_sha256, i.simhash AS simhash, i.signature_json AS signature_json,
            i.ocr_status AS ocr_status, i.ocr_detail AS ocr_detail, i.meta_json AS meta_json,
            i.credibility_json AS credibility_json, i.updated AS updated
     FROM library_sources s
     LEFT JOIN source_intel i ON i.owner = s.owner AND i.source_id = s.id
     WHERE s.owner = ? AND ${filters.join(' AND ')}
     ORDER BY s.updated DESC, s.id ASC`
  ).all(...params);
  return rows.map(row => ({
    sourceId: String(row.id),
    filename: String(row.filename),
    mime: row.mime === null || row.mime === undefined ? null : String(row.mime),
    revision: Number(row.revision ?? 1),
    contentSha256: row.content_sha256 === null || row.content_sha256 === undefined ? null : String(row.content_sha256),
    simhash: row.simhash === null || row.simhash === undefined ? null : String(row.simhash),
    signature: parse_signature(row.signature_json),
    ocrStatus: row.ocr_status === null || row.ocr_status === undefined ? 'not_needed' : String(row.ocr_status),
    ocrDetail: row.ocr_detail === null || row.ocr_detail === undefined ? null : String(row.ocr_detail),
    meta: parse_json_object<Record<string, unknown>>(row.meta_json, {}),
    credibility: parse_json_object<SourceCredibility>(row.credibility_json, EMPTY_CREDIBILITY),
    updated: Number(row.updated ?? 0),
  }));
};

export const tags_by_source_in_tx = (tx: DatabaseSync, owner: string, sourceIds: readonly UUID[]): Map<UUID, SourceTag[]> => {
  const result = new Map<UUID, SourceTag[]>();
  if (!sourceIds.length) return result;
  const safeOwner = assert_owner(owner);
  const placeholders = sourceIds.map(() => '?').join(', ');
  const rows = tx.prepare(
    `SELECT source_id, tag, kind FROM source_tags WHERE owner = ? AND source_id IN (${placeholders}) ORDER BY kind DESC, tag ASC`
  ).all(safeOwner, ...sourceIds);
  const seen = new Map<string, Set<string>>();
  for (const row of rows) {
    const sourceId = String(row.source_id);
    const tag = String(row.tag);
    const set = seen.get(sourceId) ?? new Set<string>();
    if (set.has(tag)) continue;
    set.add(tag);
    seen.set(sourceId, set);
    const list = result.get(sourceId) ?? [];
    list.push({ tag, kind: String(row.kind) === 'user' ? 'user' : 'auto' });
    result.set(sourceId, list);
  }
  return result;
};

export const duplicate_warnings_for_rows = (rows: readonly SourceIntelRow[], sourceId: UUID): SourceDuplicateWarning[] => {
  const target = rows.find(row => row.sourceId === sourceId);
  if (!target) return [];
  const warnings: SourceDuplicateWarning[] = [];
  for (const other of rows) {
    if (other.sourceId === sourceId) continue;
    if (target.contentSha256 && other.contentSha256 && target.contentSha256 === other.contentSha256) {
      warnings.push({ sourceId: other.sourceId, filename: other.filename, kind: 'exact', similarity: 1 });
      continue;
    }
    if (target.simhash && other.simhash) {
      const distance = hamming_distance_hex(target.simhash, other.simhash);
      const jaccard = jaccard_similarity(target.signature, other.signature);
      if (distance <= 12 && jaccard >= 0.55) {
        const similarity = Math.round(((1 - distance / 64) * 0.5 + jaccard * 0.5) * 1000) / 1000;
        warnings.push({ sourceId: other.sourceId, filename: other.filename, kind: 'near', similarity });
      }
    }
  }
  return warnings.sort((a, b) => (a.kind === b.kind ? b.similarity - a.similarity : a.kind === 'exact' ? -1 : 1)).slice(0, 5);
};

export const detect_duplicates_in_tx = (
  tx: DatabaseSync,
  owner: string,
  candidate: { contentSha256: string; simhash: string; signature: string[] },
  excludeSourceId?: UUID
): SourceDuplicateWarning[] => {
  const rows = read_source_intel_rows_in_tx(tx, owner, { readyOnly: true }).filter(row => row.sourceId !== excludeSourceId);
  const warnings: SourceDuplicateWarning[] = [];
  for (const row of rows) {
    if (row.contentSha256 && row.contentSha256 === candidate.contentSha256) {
      warnings.push({ sourceId: row.sourceId, filename: row.filename, kind: 'exact', similarity: 1 });
      continue;
    }
    if (row.simhash) {
      const distance = hamming_distance_hex(row.simhash, candidate.simhash);
      const jaccard = jaccard_similarity(row.signature, candidate.signature);
      if (distance <= 12 && jaccard >= 0.55) {
        warnings.push({
          sourceId: row.sourceId,
          filename: row.filename,
          kind: 'near',
          similarity: Math.round(((1 - distance / 64) * 0.5 + jaccard * 0.5) * 1000) / 1000,
        });
      }
    }
  }
  return warnings.sort((a, b) => (a.kind === b.kind ? b.similarity - a.similarity : a.kind === 'exact' ? -1 : 1)).slice(0, 5);
};

export const check_duplicates = (
  owner: string,
  candidate: { text?: string; sha256?: string; mime?: string | null; filename?: string }
): { warnings: SourceDuplicateWarning[]; contentSha256: string } => {
  const safeOwner = assert_owner(owner);
  const text = (candidate.text ?? '').slice(0, 200000);
  if (!text.trim() && !candidate.sha256) throw new WorkspaceError('bad_request', 'provide text or sha256 to check duplicates');
  const contentSha256 = candidate.sha256 && /^[0-9a-f]{64}$/i.test(candidate.sha256)
    ? candidate.sha256.toLowerCase()
    : sha256_hex(text);
  const simhash = simhash_of_text(text);
  const signature = signature_of_text(text);
  return with_workspace_db(tx => ({
    contentSha256,
    warnings: detect_duplicates_in_tx(tx, safeOwner, { contentSha256, simhash, signature }),
  }));
};

const map_ocr_info = (row: SourceIntelRow): SourceOcrInfo => {
  let detail: { lowTextPages?: unknown; ocrPages?: unknown; engine?: unknown } = {};
  const meta = row.meta;
  if (Array.isArray(meta.ocrPages)) detail = { ...detail, ocrPages: meta.ocrPages };
  if (Array.isArray(meta.lowTextPages)) detail = { ...detail, lowTextPages: meta.lowTextPages };
  const lowTextPages = Array.isArray(detail.lowTextPages) ? detail.lowTextPages.filter((page): page is number => typeof page === 'number') : [];
  const ocrPages = Array.isArray(detail.ocrPages) ? detail.ocrPages.filter((page): page is number => typeof page === 'number') : [];
  return {
    status: row.ocrStatus,
    engine: typeof meta.ocrEngine === 'string' ? meta.ocrEngine : null,
    lowTextPages,
    ocrPages,
    detail: row.ocrDetail ?? (row.ocrStatus === 'not_needed' ? 'OCR was not required for this source.' : 'OCR status recorded.'),
  };
};

export const list_library_intelligence = (owner: string): {
  items: SourceInsight[];
  tags: { tag: string; count: number }[];
  ocrCapabilities: ReturnType<typeof ocr_capabilities>;
} => {
  const safeOwner = assert_owner(owner);
  return with_workspace_db(tx => {
    const rows = read_source_intel_rows_in_tx(tx, safeOwner);
    const tagsBySource = tags_by_source_in_tx(tx, safeOwner, rows.map(row => row.sourceId));
    const annotationCounts = new Map<string, number>();
    for (const row of tx.prepare('SELECT source_id, COUNT(*) AS n FROM source_annotations WHERE owner = ? GROUP BY source_id').all(safeOwner)) {
      annotationCounts.set(String(row.source_id), Number(row.n));
    }
    const versionCounts = new Map<string, number>();
    for (const row of tx.prepare('SELECT source_id, COUNT(*) AS n FROM source_versions WHERE owner = ? GROUP BY source_id').all(safeOwner)) {
      versionCounts.set(String(row.source_id), Number(row.n));
    }
    const items: SourceInsight[] = rows.map(row => ({
      sourceId: row.sourceId,
      filename: row.filename,
      contentSha256: row.contentSha256,
      simhash: row.simhash,
      ocr: map_ocr_info(row),
      meta: row.meta,
      credibility: row.credibility ?? EMPTY_CREDIBILITY,
      tags: tagsBySource.get(row.sourceId) ?? [],
      duplicateWarnings: duplicate_warnings_for_rows(rows, row.sourceId),
      annotations: annotationCounts.get(row.sourceId) ?? 0,
      versions: versionCounts.get(row.sourceId) ?? 0,
      revision: row.revision,
    }));
    const tagCounts = new Map<string, number>();
    for (const tags of tagsBySource.values()) for (const tag of tags) tagCounts.set(tag.tag, (tagCounts.get(tag.tag) ?? 0) + 1);
    return {
      items,
      tags: [...tagCounts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => (b.count - a.count) || a.tag.localeCompare(b.tag)),
      ocrCapabilities: ocr_capabilities(),
    };
  });
};

export const get_source_insight = (owner: string, sourceId: UUID): SourceInsight | null => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(sourceId)) return null;
  return with_workspace_db(tx => {
    const source = tx.prepare("SELECT 1 FROM library_sources WHERE owner = ? AND id = ? AND state <> 'deleted'").get(safeOwner, sourceId);
    if (!source) return null;
    const rows = read_source_intel_rows_in_tx(tx, safeOwner);
    const row = rows.find(item => item.sourceId === sourceId);
    if (!row) return null;
    const tags = tags_by_source_in_tx(tx, safeOwner, [sourceId]).get(sourceId) ?? [];
    const annotations = Number(tx.prepare('SELECT COUNT(*) AS n FROM source_annotations WHERE owner = ? AND source_id = ?').get(safeOwner, sourceId)?.n ?? 0);
    const versions = Number(tx.prepare('SELECT COUNT(*) AS n FROM source_versions WHERE owner = ? AND source_id = ?').get(safeOwner, sourceId)?.n ?? 0);
    return {
      sourceId: row.sourceId,
      filename: row.filename,
      contentSha256: row.contentSha256,
      simhash: row.simhash,
      ocr: map_ocr_info(row),
      meta: row.meta,
      credibility: row.credibility ?? EMPTY_CREDIBILITY,
      tags,
      duplicateWarnings: duplicate_warnings_for_rows(rows, sourceId),
      annotations,
      versions,
      revision: row.revision,
    };
  });
};

export const add_user_tag = (owner: string, sourceId: UUID, rawTag: unknown, now = Date.now()): SourceTag[] => {
  const safeOwner = assert_owner(owner);
  const tag = normalize_tag(rawTag);
  return with_workspace_db(tx => {
    const exists = tx.prepare("SELECT 1 FROM library_sources WHERE owner = ? AND id = ? AND state <> 'deleted'").get(safeOwner, sourceId);
    if (!is_uuid(sourceId) || !exists) throw new WorkspaceError('not_found', 'source not found');
    tx.prepare("INSERT OR IGNORE INTO source_tags (owner, source_id, tag, kind, created) VALUES (?, ?, ?, 'user', ?)").run(safeOwner, sourceId, tag, now);
    return tags_by_source_in_tx(tx, safeOwner, [sourceId]).get(sourceId) ?? [];
  });
};

export const remove_tag = (owner: string, sourceId: UUID, rawTag: unknown): SourceTag[] => {
  const safeOwner = assert_owner(owner);
  const tag = normalize_tag(rawTag);
  return with_workspace_db(tx => {
    const exists = tx.prepare("SELECT 1 FROM library_sources WHERE owner = ? AND id = ? AND state <> 'deleted'").get(safeOwner, sourceId);
    if (!is_uuid(sourceId) || !exists) throw new WorkspaceError('not_found', 'source not found');
    tx.prepare('DELETE FROM source_tags WHERE owner = ? AND source_id = ? AND tag = ?').run(safeOwner, sourceId, tag);
    return tags_by_source_in_tx(tx, safeOwner, [sourceId]).get(sourceId) ?? [];
  });
};

export const backfill_owner_intelligence = (owner: string): void => {
  const safeOwner = assert_owner(owner);
  with_workspace_db(tx => ensure_owner_intel_backfill_in_tx(tx, safeOwner));
};
