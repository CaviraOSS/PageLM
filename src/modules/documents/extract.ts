import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

declare global { var __pagelm_extract_worker: string | undefined; }

type file = { mime: string; data: Buffer };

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

export const extract = async (file: file, signal?: AbortSignal): Promise<string> => {
  if (signal?.aborted) throw new Error('extraction aborted');
  if (file.data.length > 1048576) throw new Error('document too large');
  if (['text/plain', 'text/markdown'].includes(file.mime)) {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(file.data);
    if (!text.trim() || text.length > 200000 || text.includes('\0')) throw new Error('invalid document');
    return text;
  }
  const format = file.mime === 'application/pdf' && file.data.subarray(0, 5).toString() === '%PDF-' ? 'pdf'
    : file.mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' && file.data.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) ? 'docx' : '';
  if (!format) throw new Error('unsupported document');
  if (format === 'pdf' && process.platform !== 'linux') throw new Error('PDF extraction requires Linux memory limits');
  const release = await acquire_worker(signal);
  return new Promise((resolve, reject) => {
    const worker_path = globalThis.__pagelm_extract_worker || join(dirname(fileURLToPath(import.meta.url)), 'extract_worker.js');
    const node_args = ['--max-old-space-size=128', worker_path, format];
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
      if (size > 800000) abort();
      else chunks.push(chunk);
    });
    worker.stdin.on('error', () => { failed = true; });
    worker.on('error', () => finish(new Error('document extraction failed')));
    worker.on('close', code => {
      if (signal?.aborted) return finish(new Error('extraction aborted'));
      if (failed || code !== 0) return finish(new Error('document extraction failed'));
      finish(undefined, Buffer.concat(chunks).toString('utf8'));
    });
    worker.stdin.end(file.data);
  });
};
