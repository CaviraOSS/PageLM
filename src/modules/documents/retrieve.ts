import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { embeddings } from '../embeddings/index.ts';
import { embedding_limit } from '../db/sqlite.ts';
import { owner_embedding_usage_bytes } from '../workspace/db.ts';
import type { EvidenceAnchor, UUID } from '../workspace/contracts.ts';
import { CHUNKER_VERSION } from './chunks.ts';

type document = { id: string; content: string };
type waiter = { start: () => void; cancel: () => void };
declare global { var __pagelm_embedding_slots: { active: number; waiting: waiter[] } | undefined; }
const slots = globalThis.__pagelm_embedding_slots ||= { active: 0, waiting: [] };

export type MaterializedChunk = {
  chunkId: UUID;
  sourceId: UUID;
  sourceRevision: number;
  sourceOrder: number;
  filename: string;
  segment: number;
  page: number | null;
  label: string | null;
  ordinal: number;
  startChar: number;
  endChar: number;
  text: string;
  anchor: EvidenceAnchor;
};

export type RankedEvidenceChunk = MaterializedChunk & {
  score: number;
  method: 'lexical' | 'semantic' | 'fallback';
};

const word_segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
const stop_words = new Set(
  'a an and are as at be been but by can could did do does for from had has have how in into is it its may of on or should that the their them then there these this those to was were what when where which who why will with would'.split(' ')
);

export const tokenize_terms = (text: string): string[] =>
  Array.from(word_segmenter.segment(text.toLowerCase()), part => (part.isWordLike ? part.segment : ''))
    .filter(word => word.length > 1 && !stop_words.has(word));

export const vector_cache_fingerprint = (
  providerFingerprint: string,
  chunkerVersion: string = CHUNKER_VERSION
): string =>
  createHash('sha256')
    .update(JSON.stringify([providerFingerprint, 'source_chunks', chunkerVersion]))
    .digest('hex');

const compare_ranked = (a: RankedEvidenceChunk, b: RankedEvidenceChunk): number =>
  (b.score - a.score) ||
  (a.sourceOrder - b.sourceOrder) ||
  (a.segment - b.segment) ||
  (a.ordinal - b.ordinal);

export const rank_chunks_lexical = (
  chunks: readonly MaterializedChunk[],
  question: string
): { ranked: RankedEvidenceChunk[]; threshold: number; terms: string[] } => {
  const terms = [...new Set(tokenize_terms(question))].slice(0, 30);
  const threshold = Math.min(2, terms.length);
  if (!terms.length || !chunks.length) {
    return { ranked: [], threshold, terms };
  }
  const ranked: RankedEvidenceChunk[] = [];
  for (const chunk of chunks) {
    const found = new Set(tokenize_terms(chunk.text));
    const score = terms.filter(term => found.has(term)).length;
    if (score > 0 && score >= threshold) {
      ranked.push({ ...chunk, score, method: 'lexical' });
    }
  }
  ranked.sort(compare_ranked);
  return { ranked, threshold, terms };
};

const acquire = (signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  signal.throwIfAborted();
  const entry: waiter = {
    start: () => { signal.removeEventListener('abort', entry.cancel); slots.active++; resolve(); },
    cancel: () => { const index = slots.waiting.indexOf(entry); if (index >= 0) slots.waiting.splice(index, 1); reject(signal.reason); }
  };
  if (slots.active < 4) entry.start();
  else { slots.waiting.push(entry); signal.addEventListener('abort', entry.cancel, { once: true }); }
});

export const rank_chunks_semantic = async (
  db: DatabaseSync,
  owner: string,
  chunks: readonly MaterializedChunk[],
  question: string,
  options: { chunkerVersion?: string; signal?: AbortSignal } = {}
): Promise<RankedEvidenceChunk[] | null> => {
  const provider = embeddings();
  if (!provider || !chunks.length) return null;
  const timeoutSignal = AbortSignal.timeout(120000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;
  await acquire(signal);
  try {
    const raw = process.env.EMB_MIN_SCORE || '0.3';
    const threshold = Number(raw);
    if (!Number.isFinite(threshold) || threshold < -1 || threshold > 1) {
      throw new Error('invalid EMB_MIN_SCORE');
    }
    const fingerprint = vector_cache_fingerprint(provider.fingerprint, options.chunkerVersion ?? CHUNKER_VERSION);
    const [query] = await provider.embed([question], true, signal);

    const stored = new Map<UUID, Float32Array>();
    const readVec = db.prepare('SELECT vector FROM source_vectors WHERE chunk_id = ? AND fingerprint = ?');
    for (const chunk of chunks) {
      const row = readVec.get(chunk.chunkId, fingerprint);
      if (row && row.vector instanceof Uint8Array && row.vector.byteLength === query.byteLength) {
        stored.set(chunk.chunkId, new Float32Array(Uint8Array.from(row.vector).buffer));
      }
    }

    const missing = chunks.filter(chunk => !stored.has(chunk.chunkId));
    const checkAlive = db.prepare(
      `SELECT 1
       FROM source_chunks c
       JOIN library_sources s ON s.owner = c.owner AND s.id = c.source_id
       WHERE c.id = ? AND c.owner = ? AND s.state = 'ready'`
    );
    const deleteStale = db.prepare('DELETE FROM source_vectors WHERE chunk_id = ? AND fingerprint <> ?');
    const insertVec = db.prepare(
      'INSERT OR REPLACE INTO source_vectors (chunk_id, fingerprint, vector) VALUES (?, ?, ?)'
    );

    for (let offset = 0; offset < missing.length; offset += 16) {
      const batch = missing.slice(offset, offset + 16);
      const vectors = await provider.embed(batch.map(item => item.text), false, signal);
      if (vectors.some(vector => vector.length !== query.length)) {
        throw new Error('inconsistent embedding dimensions');
      }
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const [i, item] of batch.entries()) {
          if (!checkAlive.get(item.chunkId, owner)) continue;
          const vector = vectors[i];
          deleteStale.run(item.chunkId, fingerprint);
          insertVec.run(item.chunkId, fingerprint, new Uint8Array(vector.buffer));
          stored.set(item.chunkId, vector);
        }
        if (owner_embedding_usage_bytes(db, owner) > embedding_limit()) {
          throw new Error('embedding storage full');
        }
        db.exec('COMMIT');
      } catch (err) {
        if (db.isTransaction) db.exec('ROLLBACK');
        throw err;
      }
    }

    const ranked: RankedEvidenceChunk[] = [];
    for (const chunk of chunks) {
      const vector = stored.get(chunk.chunkId);
      if (!vector) continue;
      let score = 0;
      for (let i = 0; i < query.length; i++) score += query[i] * vector[i];
      if (score >= threshold) {
        ranked.push({ ...chunk, score, method: 'semantic' });
      }
    }
    ranked.sort(compare_ranked);
    return ranked;
  } finally {
    slots.active--;
    slots.waiting.shift()?.start();
  }
};

const DOC_INTENT_PATTERN = /\b(documents?|files?|attachments?|materials?|sources?|notes|pdfs?)\b/i;

export const select_ranked_evidence = (input: {
  allChunks: readonly MaterializedChunk[];
  ranked: readonly RankedEvidenceChunk[];
  question: string;
  freshSourceIds?: readonly UUID[];
  maxChunks?: number;
  maxTotalChars?: number;
  alwaysIncludeCoverage?: boolean;
}): RankedEvidenceChunk[] => {
  const maxChunks = Math.max(1, Math.min(32, Math.floor(input.maxChunks ?? 8)));
  const maxTotalChars = Math.max(1000, Math.floor(input.maxTotalChars ?? 16000));
  if (!input.allChunks.length) return [];

  const chunksBySource = new Map<UUID, MaterializedChunk[]>();
  const sourceOrderList: UUID[] = [];
  for (const chunk of input.allChunks) {
    let list = chunksBySource.get(chunk.sourceId);
    if (!list) {
      list = [];
      chunksBySource.set(chunk.sourceId, list);
      sourceOrderList.push(chunk.sourceId);
    }
    list.push(chunk);
  }

  const selected: RankedEvidenceChunk[] = [];
  const seenChunkIds = new Set<UUID>();
  let totalChars = 0;

  const tryAdd = (chunk: RankedEvidenceChunk): boolean => {
    if (selected.length >= maxChunks || seenChunkIds.has(chunk.chunkId)) return false;
    if (selected.length > 0 && totalChars + chunk.text.length > maxTotalChars) return false;
    seenChunkIds.add(chunk.chunkId);
    selected.push(chunk);
    totalChars += chunk.text.length;
    return true;
  };

  const freshIds = (input.freshSourceIds ?? []).filter(id => chunksBySource.has(id));
  const reservedFreshChunks: MaterializedChunk[] = [];
  const reservedFreshChunkIds = new Set<UUID>();
  for (const sourceId of freshIds) {
    const first = chunksBySource.get(sourceId)?.[0];
    if (first && !reservedFreshChunkIds.has(first.chunkId)) {
      reservedFreshChunks.push(first);
      reservedFreshChunkIds.add(first.chunkId);
    }
  }

  // Place highest-scoring matches first (E01..) while reserving slots so every fresh upload keeps its opening chunk.
  let remainingFreshToReserve = reservedFreshChunks.length;
  for (const chunk of input.ranked) {
    const isReserved = reservedFreshChunkIds.has(chunk.chunkId);
    const maxAllowedNow = isReserved ? maxChunks : Math.max(0, maxChunks - remainingFreshToReserve);
    if (selected.length >= maxAllowedNow) continue;
    if (tryAdd(chunk) && isReserved) {
      remainingFreshToReserve = Math.max(0, remainingFreshToReserve - 1);
    }
  }

  for (const first of reservedFreshChunks) {
    if (selected.length >= maxChunks) break;
    tryAdd({ ...first, score: 0, method: 'fallback' });
  }

  const docIntent = input.alwaysIncludeCoverage || DOC_INTENT_PATTERN.test(input.question);
  const spreadSourceIds = freshIds.length
    ? freshIds
    : (selected.length === 0 && docIntent) || (input.alwaysIncludeCoverage && selected.length < maxChunks)
      ? sourceOrderList
      : [];

  if (!freshIds.length && selected.length === 0 && docIntent) {
    for (const sourceId of spreadSourceIds) {
      if (selected.length >= maxChunks) break;
      const first = chunksBySource.get(sourceId)?.[0];
      if (first) tryAdd({ ...first, score: 0, method: 'fallback' });
    }
  }

  if (spreadSourceIds.length && selected.length < maxChunks) {
    for (let round = 7; round >= 1 && selected.length < maxChunks; round--) {
      for (const sourceId of spreadSourceIds) {
        if (selected.length >= maxChunks) break;
        const list = chunksBySource.get(sourceId);
        if (!list?.length) continue;
        const pick = list[Math.floor(((list.length - 1) * round) / 7)];
        if (pick) tryAdd({ ...pick, score: 0, method: 'fallback' });
      }
    }
  }

  return selected;
};

// Legacy compatibility adapter for pre-P0 documents/embeddings callers.
export const semantic_chunks = async (db: DatabaseSync, owner: string, documents: document[], question: string) => {
  const provider = embeddings();
  if (!provider || !documents.length) return null;
  const signal = AbortSignal.timeout(120000);
  await acquire(signal);
  try {
    const raw = process.env.EMB_MIN_SCORE || '0.3', threshold = Number(raw);
    if (!Number.isFinite(threshold) || threshold < -1 || threshold > 1) throw new Error('invalid EMB_MIN_SCORE');
    const [query] = await provider.embed([question], true, signal), ranked: { text: string; score: number }[] = [];
    const read = db.prepare('select chunk, vector from embeddings where document = ? and fingerprint = ?');
    const insert = db.prepare('insert or replace into embeddings (document, fingerprint, chunk, vector) values (?, ?, ?, ?)');
    for (const document of documents) {
      const chunks = (document.content.match(/[\s\S]{1,2000}/g) || []).map((text, index) => ({ text, index })).filter(chunk => chunk.text.trim());
      const stored = new Map<number, Float32Array>();
      for (const row of read.all(document.id, provider.fingerprint)) {
        if (!(row.vector instanceof Uint8Array) || row.vector.byteLength !== query.byteLength) continue;
        stored.set(Number(row.chunk), new Float32Array(Uint8Array.from(row.vector).buffer));
      }
      const missing = chunks.filter(chunk => !stored.has(chunk.index));
      for (let offset = 0; offset < missing.length; offset += 16) {
        const batch = missing.slice(offset, offset + 16), vectors = await provider.embed(batch.map(item => item.text), false, signal);
        if (vectors.some(vector => vector.length !== query.length)) throw new Error('inconsistent embedding dimensions');
        db.exec('begin immediate');
        try {
          db.prepare('delete from embeddings where document = ? and fingerprint <> ?').run(document.id, provider.fingerprint);
          for (const [i, item] of batch.entries()) {
            const vector = vectors[i];
            insert.run(document.id, provider.fingerprint, item.index, new Uint8Array(vector.buffer));
            stored.set(item.index, vector);
          }
          const usage = db.prepare('select coalesce(sum(length(e.vector)), 0) as bytes from chats c join documents d on d.chat = c.id join embeddings e on e.document = d.id where c.owner = ?').get(owner);
          if (Number(usage?.bytes) > embedding_limit()) throw new Error('embedding storage full');
          db.exec('commit');
        } catch (err) { db.exec('rollback'); throw err; }
      }
      for (const { index, text } of chunks) {
        const vector = stored.get(index);
        if (!vector) throw new Error('missing embedding');
        let score = 0;
        for (let i = 0; i < query.length; i++) score += query[i] * vector[i];
        if (score >= threshold) ranked.push({ text, score });
      }
    }
    ranked.sort((a, b) => b.score - a.score);
    return ranked;
  } finally { slots.active--; slots.waiting.shift()?.start(); }
};
