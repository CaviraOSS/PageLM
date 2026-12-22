import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

declare global { var __pagelm_extract_worker: string | undefined; }

type file = { mime: string; data: Buffer };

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
  return new Promise((resolve, reject) => {
    const worker_path = globalThis.__pagelm_extract_worker || join(dirname(fileURLToPath(import.meta.url)), 'extract_worker.js');
    const worker = spawn(process.execPath, ['--max-old-space-size=128', worker_path, format], { env: { NODE_ENV: 'production' }, stdio: ['pipe', 'pipe', 'ignore'] });
    const chunks: Buffer[] = [];
    let size = 0, failed = false;
    const abort = () => { failed = true; worker.kill('SIGKILL'); };
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    const timer = setTimeout(() => { failed = true; worker.kill('SIGKILL'); }, 10000);
    worker.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 800000) { failed = true; worker.kill('SIGKILL'); }
      else chunks.push(chunk);
    });
    worker.stdin.on('error', () => { failed = true; });
    worker.on('error', () => { failed = true; });
    worker.on('close', code => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (signal?.aborted) return reject(new Error('extraction aborted'));
      if (failed || code !== 0) return reject(new Error('document extraction failed'));
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    worker.stdin.end(file.data);
  });
};
