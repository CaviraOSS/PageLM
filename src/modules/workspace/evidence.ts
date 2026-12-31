import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  anchor_for_chunk,
  chunk_segment,
  chunk_segments,
  CHUNKER_VERSION,
  CHUNK_MAX_CHARS,
  CHUNK_OVERLAP_CHARS,
  normalize_document_text,
} from '../documents/chunks.ts';
import {
  extractDetailed,
  extractTextFallback,
  type ExtractedDocument,
  type ExtractedSegment,
} from '../documents/extract.ts';
import {
  rank_chunks_lexical,
  rank_chunks_semantic,
  select_ranked_evidence,
  tokenize_terms,
  vector_cache_fingerprint,
  type MaterializedChunk,
  type RankedEvidenceChunk,
} from '../documents/retrieve.ts';
import {
  assert_owner,
  assert_owner_source_quota_in_tx,
  attach_source_to_chat_in_tx,
  ensure_default_notebook_in_tx,
  get_owned_source,
  link_source_to_notebook_in_tx,
  require_owned_chat,
  require_owned_notebook,
} from './db.ts';
import {
  is_uuid,
  stored_citation_schema,
  WORKSPACE_LIMITS,
  WorkspaceError,
  type Citation,
  type EvidenceAnchor,
  type Source,
  type StoredCitation,
  type UUID,
} from './contracts.ts';

export {
  anchor_for_chunk,
  chunk_segment,
  chunk_segments,
  CHUNKER_VERSION,
  CHUNK_MAX_CHARS,
  CHUNK_OVERLAP_CHARS,
  extractDetailed,
  extractTextFallback,
  normalize_document_text,
  rank_chunks_lexical,
  rank_chunks_semantic,
  select_ranked_evidence,
  tokenize_terms,
  vector_cache_fingerprint,
};
export type { ExtractedDocument, ExtractedSegment, MaterializedChunk, RankedEvidenceChunk };

export type EvidencePurpose =
  | 'chat'
  | 'smartnotes'
  | 'podcast'
  | 'mindmap'
  | 'flashcards'
  | 'exam'
  | 'quiz'
  | 'report'
  | 'video';

export type EvidencePromptItem = {
  refId: string;
  chunk: RankedEvidenceChunk;
};

export type EvidenceBundle = {
  items: EvidencePromptItem[];
  byRef: ReadonlyMap<string, RankedEvidenceChunk>;
  byChunkId: ReadonlyMap<UUID, RankedEvidenceChunk>;
  promptText: string;
  method: 'semantic' | 'lexical' | 'none';
};

export type ClaimCitationInput = {
  target: string | null;
  refIds: readonly string[];
};

export type CitationResolutionResult = {
  citations: StoredCitation[];
  rejectedRefIds: string[];
  citationIdsByTarget: Map<string | null, string[]>;
};

export type SourceEvidencePayload = {
  source: Source;
  chunkId: UUID | null;
  anchor: EvidenceAnchor;
  segment: {
    segment: number;
    page: number | null;
    label: string | null;
    text: string;
  };
  span: {
    start: number;
    end: number;
  } | null;
  excerpt: string | null;
};

export type ChatUploadInput = {
  id?: UUID;
  filename: string;
  mime: string | null;
  original: Buffer;
  extracted: ExtractedDocument;
  now?: number;
};

export const PURPOSE_BUDGETS: Readonly<
  Record<EvidencePurpose, { maxChunks: number; maxTotalChars: number; alwaysIncludeCoverage: boolean }>
> = Object.freeze({
  chat: { maxChunks: 8, maxTotalChars: 15500, alwaysIncludeCoverage: false },
  smartnotes: { maxChunks: 12, maxTotalChars: 24000, alwaysIncludeCoverage: true },
  podcast: { maxChunks: 10, maxTotalChars: 20000, alwaysIncludeCoverage: true },
  mindmap: { maxChunks: 10, maxTotalChars: 18000, alwaysIncludeCoverage: true },
  flashcards: { maxChunks: 10, maxTotalChars: 20000, alwaysIncludeCoverage: true },
  exam: { maxChunks: 12, maxTotalChars: 22000, alwaysIncludeCoverage: true },
  quiz: { maxChunks: 10, maxTotalChars: 18000, alwaysIncludeCoverage: true },
  report: { maxChunks: 12, maxTotalChars: 24000, alwaysIncludeCoverage: true },
  video: { maxChunks: 10, maxTotalChars: 18000, alwaysIncludeCoverage: true },
});

export const page_aware_source_extractor = async (
  file: { mime: string; data: Buffer },
  signal?: AbortSignal
): Promise<{
  text: string;
  segments: { segment: number; page: number | null; label: string | null; text: string }[];
  pageCount: number | null;
}> => {
  const result = await extractDetailed(file, signal);
  return {
    text: result.text,
    pageCount: result.pageCount,
    segments: result.segments.map(seg => ({
      segment: seg.segment,
      page: seg.page,
      label: seg.label ?? null,
      text: seg.text,
    })),
  };
};

export const citation_link_for = (sourceId: UUID, chunkId?: UUID | null): string =>
  chunkId ? `/workspace/sources/${sourceId}?chunk=${chunkId}` : `/workspace/sources/${sourceId}`;

const safe_slice_max = (text: string, max: number): string => {
  if (text.length <= max) return text;
  let end = max;
  const code = text.charCodeAt(end - 1);
  if (code >= 0xd800 && code <= 0xdbff) end--;
  return text.slice(0, Math.max(0, end));
};

const format_ref_id = (index: number): string => `E${String(index + 1).padStart(2, '0')}`;

export const materialize_source_segments_in_tx = (
  db: DatabaseSync,
  owner: string,
  sourceId: UUID,
  extracted: ExtractedDocument
): { segmentCount: number; chunkCount: number; textBytes: number } => {
  if (!db.isTransaction) {
    throw new Error('materialize_source_segments_in_tx requires an active transaction');
  }
  const safeOwner = assert_owner(owner);
  if (!is_uuid(sourceId)) throw new WorkspaceError('bad_request', 'invalid source id');

  db.prepare('DELETE FROM source_segments WHERE owner = ? AND source_id = ?').run(safeOwner, sourceId);

  const insertSegment = db.prepare(
    `INSERT INTO source_segments (owner, source_id, segment, page, label, text)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const insertChunk = db.prepare(
    `INSERT INTO source_chunks (id, owner, source_id, segment, ordinal, start_char, end_char)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  let textBytes = 0;
  for (const seg of extracted.segments) {
    const normalized = normalize_document_text(seg.text);
    textBytes += Buffer.byteLength(normalized, 'utf8');
    insertSegment.run(
      safeOwner,
      sourceId,
      seg.segment,
      seg.page,
      seg.label ?? null,
      normalized
    );
  }

  const normalizedSegments = extracted.segments.map(seg => ({
    ...seg,
    text: normalize_document_text(seg.text),
  }));
  const chunks = chunk_segments(normalizedSegments);
  for (const chunk of chunks) {
    insertChunk.run(
      randomUUID(),
      safeOwner,
      sourceId,
      chunk.segment,
      chunk.ordinal,
      chunk.startChar,
      chunk.endChar
    );
  }

  return {
    segmentCount: extracted.segments.length,
    chunkCount: chunks.length,
    textBytes,
  };
};

export const ensure_legacy_chat_sources_in_tx = (
  db: DatabaseSync,
  owner: string,
  chatId: string,
  now = Date.now()
): { notebookId: UUID } => {
  if (!db.isTransaction) {
    throw new Error('ensure_legacy_chat_sources_in_tx requires an active transaction');
  }
  const safeOwner = assert_owner(owner);
  const chat = require_owned_chat(db, safeOwner, chatId);

  let notebookId = chat.notebookId;
  if (!notebookId) {
    const defaultNotebook = ensure_default_notebook_in_tx(db, safeOwner, now);
    db.prepare(
      `INSERT INTO notebook_chats (owner, notebook_id, chat_id)
       VALUES (?, ?, ?)
       ON CONFLICT(owner, chat_id) DO NOTHING`
    ).run(safeOwner, defaultNotebook.id, chatId);
    notebookId = defaultNotebook.id;
  }

  const missingDocIds = db.prepare(
    'SELECT rowid FROM documents WHERE chat = ? AND id IS NULL ORDER BY rowid ASC'
  ).all(chatId);
  const assignDocId = db.prepare('UPDATE documents SET id = ? WHERE rowid = ? AND chat = ? AND id IS NULL');
  for (const row of missingDocIds) {
    assignDocId.run(randomUUID(), Number(row.rowid), chatId);
  }

  const legacyDocs = db.prepare(
    'SELECT id, filename, content FROM documents WHERE chat = ? AND id IS NOT NULL ORDER BY rowid ASC'
  ).all(chatId);

  const findSourceById = db.prepare(
    'SELECT id, state FROM library_sources WHERE owner = ? AND id = ?'
  );
  const insertSource = db.prepare(
    `INSERT INTO library_sources (
       id, owner, filename, mime, origin, origin_id, origin_parent,
       state, original, bytes, page_count, revision, created, updated
     ) VALUES (?, ?, ?, NULL, 'legacy-chat', ?, ?, 'ready', NULL, 0, NULL, 1, ?, ?)
     ON CONFLICT DO NOTHING`
  );
  const countSegments = db.prepare(
    'SELECT COUNT(*) AS n FROM source_segments WHERE owner = ? AND source_id = ?'
  );
  const linkNotebookSource = db.prepare(
    `INSERT INTO notebook_sources (owner, notebook_id, source_id, instructions, instructions_rev, added, updated)
     VALUES (?, ?, ?, '', 1, ?, ?)
     ON CONFLICT(owner, notebook_id, source_id) DO NOTHING`
  );
  const linkChatSource = db.prepare(
    `INSERT INTO chat_sources (owner, chat_id, source_id, attached)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(owner, chat_id, source_id) DO NOTHING`
  );

  for (const doc of legacyDocs) {
    const docId = String(doc.id);
    if (!is_uuid(docId)) continue;
    const filename = String(doc.filename).slice(0, WORKSPACE_LIMITS.FILENAME_MAX) || 'document.txt';
    const content = String(doc.content);
    const existing = findSourceById.get(safeOwner, docId);
    if (existing && String(existing.state) === 'deleted') {
      continue;
    }
    if (!existing) {
      insertSource.run(docId, safeOwner, filename, docId, chatId, now, now);
    }
    const current = findSourceById.get(safeOwner, docId);
    if (!current || String(current.state) !== 'ready') continue;
    if (Number(countSegments.get(safeOwner, docId)?.n ?? 0) === 0 && content.trim()) {
      materialize_source_segments_in_tx(db, safeOwner, docId, extractTextFallback(content));
    }
    linkNotebookSource.run(safeOwner, notebookId, docId, now, now);
    linkChatSource.run(safeOwner, chatId, docId, now);
  }

  return { notebookId };
};

export const create_chat_upload_source_in_tx = (
  db: DatabaseSync,
  owner: string,
  notebookId: UUID,
  chatId: string,
  upload: ChatUploadInput
): Source => {
  if (!db.isTransaction) {
    throw new Error('create_chat_upload_source_in_tx requires an active transaction');
  }
  const safeOwner = assert_owner(owner);
  require_owned_notebook(db, safeOwner, notebookId, { requireActive: true });
  require_owned_chat(db, safeOwner, chatId);

  const sourceId = upload.id ?? randomUUID();
  const now = upload.now ?? Date.now();
  const filename = upload.filename.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, WORKSPACE_LIMITS.FILENAME_MAX) || 'document';
  const mime = upload.mime ? upload.mime.trim().toLowerCase().split(';')[0].trim().slice(0, WORKSPACE_LIMITS.MIME_MAX) : null;
  const textBytes = upload.extracted.segments.reduce(
    (sum, seg) => sum + Buffer.byteLength(normalize_document_text(seg.text), 'utf8'),
    0
  );

  // Logical owner source quota counts original bytes + retained UTF-8 segment text,
  // excluding legacy compatibility duplication in documents.
  assert_owner_source_quota_in_tx(db, safeOwner, upload.original.length + textBytes);

  db.prepare(
    `INSERT INTO library_sources (
       id, owner, filename, mime, origin, origin_id, origin_parent,
       state, original, bytes, page_count, revision, created, updated
     ) VALUES (?, ?, ?, ?, 'upload', NULL, ?, 'ready', ?, ?, ?, 1, ?, ?)`
  ).run(
    sourceId,
    safeOwner,
    filename,
    mime,
    chatId,
    new Uint8Array(upload.original.buffer, upload.original.byteOffset, upload.original.byteLength),
    upload.original.length,
    upload.extracted.pageCount,
    now,
    now
  );

  materialize_source_segments_in_tx(db, safeOwner, sourceId, upload.extracted);
  link_source_to_notebook_in_tx(db, safeOwner, notebookId, sourceId, { now });
  attach_source_to_chat_in_tx(db, safeOwner, chatId, sourceId, now);

  // Legacy compatibility document row for actual new uploads (same ID).
  db.prepare(
    'INSERT INTO documents (chat, filename, content, id) VALUES (?, ?, ?, ?)'
  ).run(chatId, filename, upload.extracted.text, sourceId);

  const created = get_owned_source(db, safeOwner, sourceId);
  if (!created) throw new Error('failed to read created upload source');
  return created;
};

export const load_chunks_for_sources = (
  db: DatabaseSync,
  owner: string,
  sourceIds: readonly UUID[]
): MaterializedChunk[] => {
  const safeOwner = assert_owner(owner);
  const validIds: UUID[] = [];
  const orderById = new Map<UUID, number>();
  for (const id of sourceIds) {
    if (!is_uuid(id) || orderById.has(id)) continue;
    orderById.set(id, validIds.length);
    validIds.push(id);
  }
  if (!validIds.length) return [];

  const placeholders = validIds.map(() => '?').join(', ');
  const rows = db.prepare(
    `SELECT c.id AS chunk_id, c.source_id AS source_id, c.segment AS segment,
            c.ordinal AS ordinal, c.start_char AS start_char, c.end_char AS end_char,
            seg.page AS page, seg.label AS label, seg.text AS seg_text,
            s.filename AS filename, s.revision AS source_revision
     FROM source_chunks c
     JOIN source_segments seg
       ON seg.owner = c.owner AND seg.source_id = c.source_id AND seg.segment = c.segment
     JOIN library_sources s
       ON s.owner = c.owner AND s.id = c.source_id
     WHERE c.owner = ? AND s.state = 'ready' AND c.source_id IN (${placeholders})
     ORDER BY c.segment ASC, c.ordinal ASC`
  ).all(safeOwner, ...validIds);

  const chunks: MaterializedChunk[] = [];
  for (const row of rows) {
    const sourceId = String(row.source_id);
    const sourceOrder = orderById.get(sourceId);
    if (sourceOrder === undefined) continue;
    const segText = String(row.seg_text);
    const startChar = Number(row.start_char);
    const endChar = Number(row.end_char);
    if (startChar < 0 || endChar <= startChar || endChar > segText.length) continue;
    const text = segText.slice(startChar, endChar);
    if (!text.trim()) continue;
    const page = row.page === null || row.page === undefined ? null : Number(row.page);
    const label = row.label === null || row.label === undefined ? null : String(row.label);
    const segment = Number(row.segment);
    chunks.push({
      chunkId: String(row.chunk_id),
      sourceId,
      sourceRevision: Number(row.source_revision),
      sourceOrder,
      filename: String(row.filename),
      segment,
      page,
      label,
      ordinal: Number(row.ordinal),
      startChar,
      endChar,
      text,
      anchor: anchor_for_chunk({ page, label, segment, startChar, endChar }),
    });
  }

  chunks.sort(
    (a, b) =>
      (a.sourceOrder - b.sourceOrder) ||
      (a.segment - b.segment) ||
      (a.ordinal - b.ordinal)
  );
  return chunks;
};

const format_anchor_tag = (anchor: EvidenceAnchor): string =>
  anchor.kind === 'page'
    ? (anchor.label ? `p.${anchor.page} (${anchor.label})` : `p.${anchor.page}`)
    : 'Extracted text';

export const format_evidence_prompt = (
  items: readonly EvidencePromptItem[],
  options: {
    instructionsBySource?: ReadonlyMap<UUID, { filename: string; instructions: string }>;
  } = {}
): string => {
  const parts: string[] = [];

  if (options.instructionsBySource && options.instructionsBySource.size > 0) {
    const instructionLines: string[] = [];
    for (const { filename, instructions } of options.instructionsBySource.values()) {
      const trimmed = instructions.trim();
      if (!trimmed) continue;
      instructionLines.push(`- ${filename}: ${trimmed.slice(0, WORKSPACE_LIMITS.INSTRUCTIONS_MAX)}`);
    }
    if (instructionLines.length > 0) {
      parts.push(`<source_instructions>\n${instructionLines.join('\n')}\n</source_instructions>`);
    }
  }

  if (items.length > 0) {
    const blocks = items.map(
      ({ refId, chunk }) =>
        `[${refId} | ${format_anchor_tag(chunk.anchor)}]\n${chunk.text}`
    );
    parts.push(`<evidence_excerpts>\n${blocks.join('\n\n')}\n</evidence_excerpts>`);
  }

  return parts.join('\n\n');
};

export const select_evidence_for_sources = async (
  db: DatabaseSync,
  owner: string,
  options: {
    sourceIds: readonly UUID[];
    query: string;
    freshSourceIds?: readonly UUID[];
    purpose?: EvidencePurpose;
    maxChunks?: number;
    maxTotalChars?: number;
    preferSemantic?: boolean;
    chunkerVersion?: string;
    instructionsBySource?: ReadonlyMap<UUID, { filename: string; instructions: string }>;
    signal?: AbortSignal;
  }
): Promise<EvidenceBundle> => {
  const safeOwner = assert_owner(owner);
  const budget = PURPOSE_BUDGETS[options.purpose ?? 'chat'];
  const maxChunks = options.maxChunks ?? budget.maxChunks;
  const maxTotalChars = options.maxTotalChars ?? budget.maxTotalChars;
  const allChunks = load_chunks_for_sources(db, safeOwner, options.sourceIds);

  if (!allChunks.length) {
    return {
      items: [],
      byRef: new Map(),
      byChunkId: new Map(),
      promptText: format_evidence_prompt([], { instructionsBySource: options.instructionsBySource }),
      method: 'none',
    };
  }

  let semantic: RankedEvidenceChunk[] | null = null;
  if (options.preferSemantic !== false) {
    try {
      semantic = await rank_chunks_semantic(db, safeOwner, allChunks, options.query, {
        chunkerVersion: options.chunkerVersion,
        signal: options.signal,
      });
    } catch (err) {
      // Storage quota errors surface explicitly; transient provider/network/timeout errors fall back to lexical.
      if (err instanceof Error && err.message === 'embedding storage full') throw err;
      semantic = null;
    }
  }

  const useSemantic = !!(semantic && semantic.length > 0);
  const ranked = useSemantic ? semantic! : rank_chunks_lexical(allChunks, options.query).ranked;

  const selected = select_ranked_evidence({
    allChunks,
    ranked,
    question: options.query,
    freshSourceIds: options.freshSourceIds,
    maxChunks,
    maxTotalChars,
    alwaysIncludeCoverage: budget.alwaysIncludeCoverage,
  });

  const items: EvidencePromptItem[] = [];
  const byRef = new Map<string, RankedEvidenceChunk>();
  const byChunkId = new Map<UUID, RankedEvidenceChunk>();

  for (let i = 0; i < selected.length; i++) {
    const refId = format_ref_id(i);
    const chunk = selected[i];
    items.push({ refId, chunk });
    byRef.set(refId, chunk);
    byChunkId.set(chunk.chunkId, chunk);
  }

  const promptText = format_evidence_prompt(items, {
    instructionsBySource: options.instructionsBySource,
  });

  return {
    items,
    byRef,
    byChunkId,
    promptText,
    method: items.length === 0 ? 'none' : useSemantic ? 'semantic' : 'lexical',
  };
};

export const resolve_citation_refs = (
  bundle: EvidenceBundle | null | undefined,
  claims: readonly ClaimCitationInput[],
  options: { maxCitations?: number } = {}
): CitationResolutionResult => {
  const maxCitations = Math.max(
    1,
    Math.min(WORKSPACE_LIMITS.CITATIONS_MAX, Math.floor(options.maxCitations ?? WORKSPACE_LIMITS.CITATIONS_MAX))
  );
  const citations: StoredCitation[] = [];
  const rejectedRefIds: string[] = [];
  const citationIdsByTarget = new Map<string | null, string[]>();
  const seenPairs = new Set<string>();

  for (const claim of claims) {
    const target = claim.target === null ? null : claim.target.trim() || null;
    const validForTarget: string[] = [];
    for (const rawRef of claim.refIds) {
      const refId = typeof rawRef === 'string' ? rawRef.trim() : '';
      const matched = refId && bundle ? bundle.byRef.get(refId) : undefined;
      if (!matched) {
        if (refId) rejectedRefIds.push(refId);
        continue;
      }
      const pairKey = `${target ?? ''}\0${matched.chunkId}`;
      if (seenPairs.has(pairKey)) continue;
      if (citations.length >= maxCitations) break;

      const id = `c${citations.length + 1}`;
      const candidate: StoredCitation = {
        id,
        sourceId: matched.sourceId,
        sourceRevision: matched.sourceRevision,
        chunkId: matched.chunkId,
        filename: matched.filename,
        target,
        anchor: matched.anchor,
      };
      const parsed = stored_citation_schema.safeParse(candidate);
      if (!parsed.success) {
        rejectedRefIds.push(refId);
        continue;
      }
      seenPairs.add(pairKey);
      citations.push(parsed.data);
      validForTarget.push(parsed.data.id);
    }
    if (validForTarget.length > 0) {
      const prev = citationIdsByTarget.get(target);
      citationIdsByTarget.set(target, prev ? [...prev, ...validForTarget] : validForTarget);
    }
  }

  return { citations, rejectedRefIds, citationIdsByTarget };
};

export const verify_stored_citations_before_commit_in_tx = (
  db: DatabaseSync,
  owner: string,
  citations: readonly StoredCitation[],
  allowedSourceIds?: readonly UUID[]
): StoredCitation[] => {
  if (!db.isTransaction) {
    throw new Error('verify_stored_citations_before_commit_in_tx requires an active transaction');
  }
  const safeOwner = assert_owner(owner);
  if (!citations.length) return [];
  const allowedSet = allowedSourceIds ? new Set(allowedSourceIds) : null;

  const checkChunk = db.prepare(
    `SELECT c.id AS chunk_id, c.source_id AS source_id, s.revision AS source_revision, s.state AS state
     FROM source_chunks c
     JOIN library_sources s ON s.owner = c.owner AND s.id = c.source_id
     WHERE c.id = ? AND c.owner = ?`
  );

  const verified: StoredCitation[] = [];
  for (const item of citations) {
    const parsed = stored_citation_schema.safeParse(item);
    if (!parsed.success) continue;
    const citation = parsed.data;
    if (allowedSet && !allowedSet.has(citation.sourceId)) continue;
    const row = checkChunk.get(citation.chunkId, safeOwner);
    if (!row) continue;
    if (String(row.source_id) !== citation.sourceId) continue;
    if (String(row.state) !== 'ready') continue;
    verified.push(citation);
  }
  return verified;
};

export const parse_stored_citations_json = (raw: string | null | undefined): StoredCitation[] => {
  if (!raw || typeof raw !== 'string') return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const valid: StoredCitation[] = [];
  for (const entry of parsed) {
    const checked = stored_citation_schema.safeParse(entry);
    if (checked.success) valid.push(checked.data);
  }
  return valid;
};

export const hydrate_citations = (
  db: DatabaseSync,
  owner: string,
  stored: readonly StoredCitation[]
): Citation[] => {
  const safeOwner = assert_owner(owner);
  if (!stored.length) return [];

  const lookupChunk = db.prepare(
    `SELECT c.source_id AS source_id, c.segment AS segment, c.start_char AS start_char, c.end_char AS end_char,
            seg.page AS page, seg.label AS label, seg.text AS seg_text,
            s.state AS state
     FROM source_chunks c
     JOIN source_segments seg
       ON seg.owner = c.owner AND seg.source_id = c.source_id AND seg.segment = c.segment
     JOIN library_sources s
       ON s.owner = c.owner AND s.id = c.source_id
     WHERE c.id = ? AND c.owner = ?`
  );

  return stored.map(item => {
    const row = lookupChunk.get(item.chunkId, safeOwner);
    if (!row || String(row.source_id) !== item.sourceId || String(row.state) !== 'ready') {
      return {
        ...item,
        excerpt: null,
        available: false,
      };
    }
    const segText = String(row.seg_text);
    const startChar = Number(row.start_char);
    const endChar = Number(row.end_char);
    if (startChar < 0 || endChar <= startChar || endChar > segText.length) {
      return {
        ...item,
        excerpt: null,
        available: false,
      };
    }
    const excerpt = safe_slice_max(segText.slice(startChar, endChar), WORKSPACE_LIMITS.CITATION_EXCERPT_MAX);
    return {
      ...item,
      excerpt,
      available: true,
    };
  });
};

export const resolve_source_evidence = (
  db: DatabaseSync,
  owner: string,
  sourceId: UUID,
  options: { chunkId?: UUID; page?: number; segment?: number } = {}
): SourceEvidencePayload | null => {
  const safeOwner = assert_owner(owner);
  if (!is_uuid(sourceId)) return null;

  const source = get_owned_source(db, safeOwner, sourceId, { includeDeleted: false });
  if (!source || source.state !== 'ready') return null;

  if (options.chunkId !== undefined) {
    if (!is_uuid(options.chunkId)) return null;
    const row = db.prepare(
      `SELECT c.id AS chunk_id, c.segment AS segment, c.start_char AS start_char, c.end_char AS end_char,
              seg.page AS page, seg.label AS label, seg.text AS seg_text
       FROM source_chunks c
       JOIN source_segments seg
         ON seg.owner = c.owner AND seg.source_id = c.source_id AND seg.segment = c.segment
       WHERE c.owner = ? AND c.source_id = ? AND c.id = ?`
    ).get(safeOwner, sourceId, options.chunkId);
    if (!row) return null;

    const segText = String(row.seg_text);
    const start = Number(row.start_char);
    const end = Number(row.end_char);
    if (start < 0 || end <= start || end > segText.length) return null;
    const page = row.page === null || row.page === undefined ? null : Number(row.page);
    const label = row.label === null || row.label === undefined ? null : String(row.label);
    const segment = Number(row.segment);

    return {
      source,
      chunkId: String(row.chunk_id),
      anchor: anchor_for_chunk({ page, label, segment, startChar: start, endChar: end }),
      segment: { segment, page, label, text: segText },
      span: { start, end },
      excerpt: segText.slice(start, end),
    };
  }

  let segRow: Record<string, unknown> | undefined;
  if (options.page !== undefined) {
    segRow = db.prepare(
      `SELECT segment, page, label, text
       FROM source_segments
       WHERE owner = ? AND source_id = ? AND page = ?`
    ).get(safeOwner, sourceId, options.page);
  } else {
    const targetSegment = options.segment ?? 1;
    segRow = db.prepare(
      `SELECT segment, page, label, text
       FROM source_segments
       WHERE owner = ? AND source_id = ? AND segment = ?`
    ).get(safeOwner, sourceId, targetSegment);
  }
  if (!segRow) return null;

  const segNum = Number(segRow.segment);
  const page = segRow.page === null || segRow.page === undefined ? null : Number(segRow.page);
  const label = segRow.label === null || segRow.label === undefined ? null : String(segRow.label);
  const segText = String(segRow.text);

  const firstChunk = db.prepare(
    `SELECT id, start_char, end_char
     FROM source_chunks
     WHERE owner = ? AND source_id = ? AND segment = ?
     ORDER BY ordinal ASC
     LIMIT 1`
  ).get(safeOwner, sourceId, segNum);

  const start = firstChunk ? Number(firstChunk.start_char) : 0;
  const end = firstChunk ? Number(firstChunk.end_char) : segText.length;
  const hasSpan = !!firstChunk && start >= 0 && end > start && end <= segText.length;

  const anchor: EvidenceAnchor = page !== null
    ? (label ? { kind: 'page', page, label } : { kind: 'page', page })
    : { kind: 'text', segment: segNum, start: hasSpan ? start : 0, end: hasSpan ? end : Math.max(1, segText.length) };

  return {
    source,
    chunkId: hasSpan ? String(firstChunk!.id) : null,
    anchor,
    segment: { segment: segNum, page, label, text: segText },
    span: hasSpan ? { start, end } : null,
    excerpt: hasSpan ? segText.slice(start, end) : null,
  };
};
