import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { normalize_document_text } from './chunks.ts';

declare global { var __pagelm_extract_worker: string | undefined; }

export const MAX_DOCUMENT_BYTES = 1048576;
export const MAX_EXTRACTED_CHARS = 200000;
export const MAX_PDF_PAGES = 2000;
export const MAX_TEXT_WIRE_BYTES = 800000;
export const MAX_DETAILED_WIRE_BYTES = 2 * 1048576;

type file = { mime: string; data: Buffer };

export type ExtractedSegment = {
  segment: number;
  page: number | null;
  label?: string;
  text: string;
};

export type ExtractedDocument = {
  text: string;
  segments: ExtractedSegment[];
  pageCount: number | null;
};

const concurrency_limit = () => {
  const raw = process.env.PAGELM_EXTRACT_CONCURRENCY;
  if (raw === undefined || raw === '') return 2;
  const value = Number(raw);
  if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(value)) throw new Error('invalid PAGELM_EXTRACT_CONCURRENCY');
  return value;
};

// Each worker is capped at 4 GiB of virtual address space, so limiter bounds aggregate memory.
let running = 0;
const waiters: (() => void)[] = [];
const acquire_worker = (signal?: AbortSignal): Promise<() => void> => new Promise((resolve, reject) => {
  if (signal?.aborted) { reject(new Error('extraction aborted')); return; }
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    running--;
    waiters.shift()?.();
  };
  const grant = () => {
    running++;
    signal?.removeEventListener('abort', cancel);
    resolve(release);
  };
  const cancel = () => {
    const at = waiters.indexOf(grant);
    if (at >= 0) waiters.splice(at, 1);
    reject(new Error('extraction aborted'));
  };
  if (running < concurrency_limit()) grant();
  else {
    waiters.push(grant);
    signal?.addEventListener('abort', cancel, { once: true });
  }
});

const detect_binary_format = (file: file): 'pdf' | 'docx' | '' =>
  file.mime === 'application/pdf' && file.data.subarray(0, 5).toString() === '%PDF-'
    ? 'pdf'
    : file.mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' &&
      file.data.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))
      ? 'docx'
      : '';

const spawn_worker = async (
  format: 'pdf' | 'docx',
  mode: 'text' | 'detailed',
  data: Buffer,
  signal?: AbortSignal
): Promise<string> => {
  if (format === 'pdf' && process.platform !== 'linux') throw new Error('PDF extraction requires Linux memory limits');
  const maxWireBytes = mode === 'detailed' ? MAX_DETAILED_WIRE_BYTES : MAX_TEXT_WIRE_BYTES;
  const release = await acquire_worker(signal);
  return new Promise((resolve, reject) => {
    const worker_path = globalThis.__pagelm_extract_worker || join(dirname(fileURLToPath(import.meta.url)), 'extract_worker.js');
    const node_args = mode === 'detailed'
      ? ['--max-old-space-size=128', worker_path, format, 'detailed']
      : ['--max-old-space-size=128', worker_path, format];
    // pdf.js can allocate decompressed buffers outside V8's heap limit.
    const command = format === 'pdf' ? 'prlimit' : process.execPath;
    const args = format === 'pdf' ? ['--as=4294967296', '--core=0', '--', process.execPath, ...node_args] : node_args;
    const worker = spawn(command, args, { env: { NODE_ENV: 'production', PATH: process.env.PATH }, stdio: ['pipe', 'pipe', 'ignore'] });
    const chunks: Buffer[] = [];
    let size = 0, failed = false, settled = false, timer: NodeJS.Timeout | undefined;
    const abort = () => { failed = true; worker.kill('SIGKILL'); };
    const finish = (error?: Error, output?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      release();
      if (error) reject(error);
      else resolve(output ?? '');
    };
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    timer = setTimeout(abort, 10000);
    worker.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxWireBytes) abort();
      else chunks.push(chunk);
    });
    worker.stdin.on('error', () => { failed = true; });
    worker.on('error', () => finish(new Error('document extraction failed')));
    worker.on('close', code => {
      if (signal?.aborted) return finish(new Error('extraction aborted'));
      if (failed || code !== 0) return finish(new Error('document extraction failed'));
      finish(undefined, Buffer.concat(chunks).toString('utf8'));
    });
    worker.stdin.end(data);
  });
};

const validate_detailed_payload = (raw: string, format: 'pdf' | 'docx'): ExtractedDocument => {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error('document extraction failed'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('document extraction failed');
  }
  const obj = parsed as { text?: unknown; segments?: unknown; pageCount?: unknown };
  if (typeof obj.text !== 'string' || !Array.isArray(obj.segments) || obj.segments.length === 0) {
    throw new Error('document extraction failed');
  }
  if (obj.text.includes('\0') || !obj.text.trim() || obj.text.length > MAX_EXTRACTED_CHARS) {
    throw new Error('invalid document');
  }
  const pageCount = obj.pageCount === null ? null : Number(obj.pageCount);
  if (format === 'pdf') {
    if (pageCount === null || !Number.isInteger(pageCount) || pageCount < 1 || pageCount > MAX_PDF_PAGES || obj.segments.length !== pageCount) {
      throw new Error('document extraction failed');
    }
  } else if (pageCount !== null) {
    throw new Error('document extraction failed');
  }

  let totalCodeUnits = 0;
  const segments: ExtractedSegment[] = [];
  for (let i = 0; i < obj.segments.length; i++) {
    const entry = obj.segments[i] as { segment?: unknown; page?: unknown; label?: unknown; text?: unknown };
    const expectedSeg = i + 1;
    if (!entry || typeof entry !== 'object' || entry.segment !== expectedSeg || typeof entry.text !== 'string') {
      throw new Error('document extraction failed');
    }
    if (entry.text.includes('\0')) throw new Error('invalid document');
    totalCodeUnits += entry.text.length;
    if (totalCodeUnits > MAX_EXTRACTED_CHARS) throw new Error('invalid document');

    const page = entry.page === null ? null : Number(entry.page);
    if (format === 'pdf') {
      if (page !== expectedSeg) throw new Error('document extraction failed');
    } else if (page !== null) {
      throw new Error('document extraction failed');
    }

    const label = typeof entry.label === 'string' && entry.label.trim() ? entry.label.trim().slice(0, 64) : undefined;
    segments.push({
      segment: expectedSeg,
      page,
      ...(label ? { label } : {}),
      text: entry.text,
    });
  }

  return { text: obj.text, segments, pageCount };
};

export const extractTextFallback = (raw: string): ExtractedDocument => {
  const text = normalize_document_text(raw);
  return {
    text,
    segments: [{ segment: 1, page: null, text }],
    pageCount: null,
  };
};

export const extractDetailed = async (file: file, signal?: AbortSignal): Promise<ExtractedDocument> => {
  if (signal?.aborted) throw new Error('extraction aborted');
  if (file.data.length > MAX_DOCUMENT_BYTES) throw new Error('document too large');
  if (['text/plain', 'text/markdown'].includes(file.mime)) {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(file.data);
    if (decoded.includes('\0')) throw new Error('invalid document');
    const text = normalize_document_text(decoded);
    if (!text.trim() || text.length > MAX_EXTRACTED_CHARS) throw new Error('invalid document');
    return {
      text,
      segments: [{ segment: 1, page: null, text }],
      pageCount: null,
    };
  }
  const format = detect_binary_format(file);
  if (!format) throw new Error('unsupported document');
  const raw = await spawn_worker(format, 'detailed', file.data, signal);
  return validate_detailed_payload(raw, format);
};

export const extract = async (file: file, signal?: AbortSignal): Promise<string> => {
  if (signal?.aborted) throw new Error('extraction aborted');
  if (file.data.length > MAX_DOCUMENT_BYTES) throw new Error('document too large');
  if (['text/plain', 'text/markdown'].includes(file.mime)) {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(file.data);
    if (decoded.includes('\0')) throw new Error('invalid document');
    const text = normalize_document_text(decoded);
    if (!text.trim() || text.length > MAX_EXTRACTED_CHARS) throw new Error('invalid document');
    return text;
  }
  const format = detect_binary_format(file);
  if (!format) throw new Error('unsupported document');
  return await spawn_worker(format, 'text', file.data, signal);
};
