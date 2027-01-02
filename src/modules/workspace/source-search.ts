import { open_workspace_db } from '../db/workspace-schema.ts';
import { anchor_for_chunk } from '../documents/chunks.ts';
import { rank_chunks_semantic, tokenize_terms, type MaterializedChunk, type RankedEvidenceChunk } from '../documents/retrieve.ts';
import { assert_owner, require_owned_notebook } from './db.ts';
import { load_chunks_for_sources } from './evidence.ts';
import { is_uuid, WorkspaceError, type EvidenceAnchor, type UUID } from './contracts.ts';

export type LibrarySearchHit = {
  chunkId: UUID;
  sourceId: UUID;
  filename: string;
  sourceRevision: number;
  notebookIds: UUID[];
  notebooks: { id: UUID; title: string }[];
  segment: number;
  page: number | null;
  label: string | null;
  ordinal: number;
  startChar: number;
  endChar: number;
  anchor: EvidenceAnchor;
  score: number;
  method: 'hybrid' | 'semantic' | 'lexical';
  snippet: string;
  snippetStart: number;
  snippetEnd: number;
  highlights: { start: number; end: number }[];
  citation: {
    sourceId: UUID;
    sourceRevision: number;
    chunkId: UUID;
    filename: string;
    target: string | null;
    anchor: EvidenceAnchor;
  };
  href: string;
};

export type LibrarySearchResult = {
  query: string;
  notebookId: UUID | null;
  method: 'hybrid' | 'semantic' | 'lexical';
  searchedSources: number;
  totalChunks: number;
  items: LibrarySearchHit[];
};

const MAX_SOURCES = 250;
const MAX_CHUNKS = 12000;

const merge_ranges = (ranges: { start: number; end: number }[]): { start: number; end: number }[] => {
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: { start: number; end: number }[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }
  return merged;
};

const highlights_in_snippet = (snippet: string, terms: readonly string[], phrase: string): { start: number; end: number }[] => {
  const lower = snippet.toLowerCase();
  const ranges: { start: number; end: number }[] = [];
  if (phrase.length >= 3 && lower.includes(phrase)) {
    let from = 0;
    while (ranges.length < 12) {
      const at = lower.indexOf(phrase, from);
      if (at < 0) break;
      ranges.push({ start: at, end: at + phrase.length });
      from = at + phrase.length;
    }
  }
  for (const term of terms) {
    if (ranges.length >= 16) break;
    let from = 0;
    while (ranges.length < 16) {
      const at = lower.indexOf(term, from);
      if (at < 0) break;
      ranges.push({ start: at, end: at + term.length });
      from = at + term.length;
    }
  }
  const significant = ranges.filter(range => range.end > range.start);
  return merge_ranges(significant).slice(0, 16);
};

const build_snippet = (
  text: string,
  terms: readonly string[],
  phrase: string
): { snippet: string; snippetStart: number; snippetEnd: number; highlights: { start: number; end: number }[] } => {
  const lower = text.toLowerCase();
  let anchor = -1;
  if (phrase.length >= 3) anchor = lower.indexOf(phrase);
  if (anchor < 0) {
    for (const term of terms) {
      const at = lower.indexOf(term);
      if (at >= 0 && (anchor < 0 || at < anchor)) anchor = at;
    }
  }
  if (anchor < 0) anchor = 0;
  let start = Math.max(0, anchor - 70);
  if (start > 0) {
    const space = text.indexOf(' ', start);
    if (space >= 0 && space < anchor) start = space + 1;
  }
  let end = Math.min(text.length, start + 240);
  if (end < text.length) {
    let cut = text.lastIndexOf(' ', end);
    if (cut > anchor + 40) end = cut;
  }
  let snippet = text.slice(start, end).trim();
  const leadingTrim = text.slice(start, end).length - text.slice(start, end).trimStart().length;
  start += leadingTrim;
  end = start + snippet.length;
  if (snippet.length > 300) {
    snippet = snippet.slice(0, 299) + '…';
    end = start + snippet.length;
  }
  if (!snippet) snippet = text.slice(0, 240);
  const highlights = highlights_in_snippet(snippet, terms, phrase);
  return { snippet, snippetStart: start, snippetEnd: end, highlights };
};

const lexical_score_chunks = (
  chunks: readonly MaterializedChunk[],
  query: string
): { scores: Map<UUID, number>; terms: string[]; phrase: string; totalMatches: number } => {
  const terms = [...new Set(tokenize_terms(query))].slice(0, 24);
  const phrase = query.trim().toLowerCase().replace(/\s+/g, ' ');
  const scores = new Map<UUID, number>();
  if (!terms.length) return { scores, terms, phrase, totalMatches: 0 };
  const lowerTexts = chunks.map(chunk => chunk.text.toLowerCase());
  const lowerFilenames = chunks.map(chunk => chunk.filename.toLowerCase());
  const df = new Map<string, number>();
  for (const term of terms) {
    let count = 0;
    for (const text of lowerTexts) if (text.includes(term)) count++;
    df.set(term, count);
  }
  const total = Math.max(1, chunks.length);
  let totalMatches = 0;
  for (let index = 0; index < chunks.length; index++) {
    const chunk = chunks[index];
    const lower = lowerTexts[index];
    const filenameLower = lowerFilenames[index];
    const words = Math.max(1, lower.match(/[a-z0-9]+/g)?.length ?? 1);
    let score = 0;
    let matched = 0;
    for (const term of terms) {
      const occurrences = lower.split(term).length - 1;
      if (occurrences > 0) {
        matched++;
        const idf = Math.log((1 + total) / (1 + (df.get(term) ?? 0))) + 1;
        score += (1 + Math.log(occurrences)) * idf / Math.sqrt(words / 120 + 1);
      }
      if (filenameLower.includes(term)) score += 1.5;
      if ((chunk.label ?? '').toLowerCase().includes(term)) score += 0.75;
    }
    const coverage = matched / terms.length;
    if (matched > 0 && (terms.length === 1 || coverage >= 0.34)) {
      score += coverage * 2;
      if (terms.length > 1 && matched === terms.length) score += 1.5;
      if (phrase.length >= 4 && lower.includes(phrase)) score += 4;
      if (phrase.length >= 4 && filenameLower.includes(phrase)) score += 2;
      scores.set(chunk.chunkId, score);
      totalMatches++;
    }
  }
  return { scores, terms, phrase, totalMatches };
};

export const search_library = async (
  owner: string,
  rawQuery: string,
  options: { notebookId?: UUID; limit?: number; preferSemantic?: boolean; signal?: AbortSignal } = {}
): Promise<LibrarySearchResult> => {
  const safeOwner = assert_owner(owner);
  const query = (rawQuery ?? '').trim();
  if (!query) throw new WorkspaceError('bad_request', 'search query is required');
  if (query.length > 240) throw new WorkspaceError('bad_request', 'search query is too long');
  const limit = Math.max(1, Math.min(50, Math.floor(options.limit ?? 20)));
  const notebookId = options.notebookId ?? null;
  if (notebookId !== null && !is_uuid(notebookId)) throw new WorkspaceError('not_found', 'notebook not found');

  const db = open_workspace_db();
  try {
    if (notebookId) require_owned_notebook(db, safeOwner, notebookId);
    const sourceRows = notebookId
      ? db.prepare(
          `SELECT s.id AS id, s.filename AS filename FROM library_sources s
           JOIN notebook_sources ns ON ns.owner = s.owner AND ns.source_id = s.id
           WHERE s.owner = ? AND s.state = 'ready' AND ns.notebook_id = ?
           ORDER BY s.updated DESC, s.id ASC LIMIT ?`
        ).all(safeOwner, notebookId, MAX_SOURCES)
      : db.prepare(
          `SELECT id, filename FROM library_sources
           WHERE owner = ? AND state = 'ready'
           ORDER BY updated DESC, id ASC LIMIT ?`
        ).all(safeOwner, MAX_SOURCES);
    const sourceIds = sourceRows.map(row => String(row.id));
    if (!sourceIds.length) {
      return { query, notebookId, method: 'lexical', searchedSources: 0, totalChunks: 0, items: [] };
    }
    const notebookRows = db.prepare(
      `SELECT ns.source_id AS source_id, n.id AS id, n.title AS title
       FROM notebook_sources ns JOIN notebooks n ON n.owner = ns.owner AND n.id = ns.notebook_id
       WHERE ns.owner = ? ORDER BY n.updated DESC`
    ).all(safeOwner);
    const notebooksBySource = new Map<string, { id: UUID; title: string }[]>();
    for (const row of notebookRows) {
      const sourceId = String(row.source_id);
      const list = notebooksBySource.get(sourceId) ?? [];
      list.push({ id: String(row.id), title: String(row.title) });
      notebooksBySource.set(sourceId, list);
    }
    const chunks = load_chunks_for_sources(db, safeOwner, sourceIds);
    const boundedChunks = chunks.length > MAX_CHUNKS ? chunks.slice(0, MAX_CHUNKS) : chunks;
    if (!boundedChunks.length) {
      return { query, notebookId, method: 'lexical', searchedSources: sourceIds.length, totalChunks: 0, items: [] };
    }

    const { scores: lexicalScores, terms, phrase, totalMatches } = lexical_score_chunks(boundedChunks, query);
    let semantic: RankedEvidenceChunk[] | null = null;
    if (options.preferSemantic !== false) {
      try {
        semantic = await rank_chunks_semantic(db, safeOwner, boundedChunks, query, { signal: options.signal });
      } catch (err) {
        if (err instanceof Error && err.message === 'embedding storage full') throw err;
        semantic = null;
      }
    }
    const semanticScores = new Map<UUID, number>();
    for (const item of semantic ?? []) semanticScores.set(item.chunkId, item.score);
    const semanticAvailable = Boolean(semantic && semantic.length);
    const maxLexical = Math.max(1, ...lexicalScores.values());

    type Candidate = { chunk: MaterializedChunk; score: number; lexical: number; semantic: number; method: LibrarySearchHit['method'] };
    const candidates: Candidate[] = [];
    for (const chunk of boundedChunks) {
      const lex = lexicalScores.get(chunk.chunkId) ?? 0;
      const sem = semanticScores.get(chunk.chunkId) ?? 0;
      if (lex <= 0 && sem <= 0) continue;
      const lexicalNorm = lex > 0 ? lex / maxLexical : 0;
      const semanticNorm = sem > 0 ? Math.max(0, Math.min(1, sem)) : 0;
      let score: number;
      let method: LibrarySearchHit['method'];
      if (semanticAvailable) {
        score = lexicalNorm * 0.55 + semanticNorm * 0.45;
        method = lex > 0 && sem > 0 ? 'hybrid' : lex > 0 ? 'lexical' : 'semantic';
      } else {
        score = lexicalNorm;
        method = 'lexical';
      }
      candidates.push({ chunk, score, lexical: lex, semantic: sem, method });
    }
    candidates.sort((a, b) =>
      (b.score - a.score) ||
      (a.chunk.sourceOrder - b.chunk.sourceOrder) ||
      (a.chunk.segment - b.chunk.segment) ||
      (a.chunk.ordinal - b.chunk.ordinal)
    );

    const items: LibrarySearchHit[] = [];
    const usedSegments = new Map<string, { count: number; ranges: [number, number][] }>();
    for (const candidate of candidates) {
      if (items.length >= limit) break;
      const chunk = candidate.chunk;
      const segmentKey = `${chunk.sourceId}:${chunk.segment}`;
      const usage = usedSegments.get(segmentKey) ?? { count: 0, ranges: [] };
      if (usage.count >= 3) continue;
      if (usage.ranges.some(([start, end]) => chunk.startChar < end && chunk.endChar > start)) continue;
      const { snippet, snippetStart, snippetEnd, highlights } = build_snippet(chunk.text, terms, phrase);
      const notebooks = notebooksBySource.get(chunk.sourceId) ?? [];
      items.push({
        chunkId: chunk.chunkId,
        sourceId: chunk.sourceId,
        filename: chunk.filename,
        sourceRevision: chunk.sourceRevision,
        notebookIds: notebooks.map(notebook => notebook.id),
        notebooks,
        segment: chunk.segment,
        page: chunk.page,
        label: chunk.label,
        ordinal: chunk.ordinal,
        startChar: chunk.startChar,
        endChar: chunk.endChar,
        anchor: chunk.anchor ?? anchor_for_chunk({
          page: chunk.page,
          label: chunk.label,
          segment: chunk.segment,
          startChar: chunk.startChar,
          endChar: chunk.endChar,
        }),
        score: Math.round(candidate.score * 10000) / 10000,
        method: candidate.method,
        snippet,
        snippetStart,
        snippetEnd,
        highlights,
        citation: {
          sourceId: chunk.sourceId,
          sourceRevision: chunk.sourceRevision,
          chunkId: chunk.chunkId,
          filename: chunk.filename,
          target: null,
          anchor: chunk.anchor,
        },
        href: `/workspace/sources/${chunk.sourceId}?chunk=${chunk.chunkId}`,
      });
      usage.count++;
      usage.ranges.push([chunk.startChar, chunk.endChar]);
      usedSegments.set(segmentKey, usage);
    }

    const method: LibrarySearchResult['method'] = semanticAvailable
      ? (items.some(item => item.method === 'hybrid') ? 'hybrid' : items.some(item => item.method === 'semantic') ? 'semantic' : 'lexical')
      : 'lexical';
    return {
      query,
      notebookId,
      method,
      searchedSources: sourceIds.length,
      totalChunks: boundedChunks.length,
      items,
    };
  } finally {
    db.close();
  }
};
