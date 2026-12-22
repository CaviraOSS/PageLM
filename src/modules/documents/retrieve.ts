import type { DatabaseSync } from 'node:sqlite';
import { embeddings } from '../../providers/embeddings/index.ts';
import { embedding_limit } from '../db/sqlite.ts';

type document = { id: string; content: string };
type waiter = { start: () => void; cancel: () => void };
declare global { var __pagelm_embedding_slots: { active: number; waiting: waiter[] } | undefined; }
const slots = globalThis.__pagelm_embedding_slots ||= { active: 0, waiting: [] };

const acquire = (signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  signal.throwIfAborted();
  const entry: waiter = {
    start: () => { signal.removeEventListener('abort', entry.cancel); slots.active++; resolve(); },
    cancel: () => { const index = slots.waiting.indexOf(entry); if (index >= 0) slots.waiting.splice(index, 1); reject(signal.reason); }
  };
  if (slots.active < 4) entry.start();
  else { slots.waiting.push(entry); signal.addEventListener('abort', entry.cancel, { once: true }); }
});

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
