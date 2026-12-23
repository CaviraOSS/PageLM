import { spawn } from 'node:child_process';

export const transcode = (input: Buffer, args: string[], limit: number, signal?: AbortSignal) => new Promise<Buffer>((resolve, reject) => {
  if (signal?.aborted) { reject(signal.reason); return; }
  // ffmpeg decodes untrusted media with native code; cap its address space where supported.
  const [command, prefix] = process.platform === 'linux' ? ['prlimit', ['--as=4294967296', '--core=0', '--', 'ffmpeg']] : ['ffmpeg', []];
  const child = spawn(command, [...prefix, '-v', 'error', ...args], { stdio: ['pipe', 'pipe', 'ignore'] });
  const out: Buffer[] = [];
  let size = 0, failure = '';
  // failed output is discarded, so a stuck decoder need not finish gracefully.
  const stop = (reason: string) => { failure ||= reason; child.kill('SIGKILL'); };
  const abort = () => stop('audio encoding aborted');
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  const timer = setTimeout(() => stop('audio encoding timed out'), 30000);
  child.stdout.on('data', (chunk: Buffer) => { size += chunk.length; if (size > limit) stop('audio too large'); else out.push(chunk); });
  child.stdin.on('error', () => stop('audio encoding failed'));
  child.on('error', () => { failure ||= 'audio encoder unavailable'; });
  child.on('close', code => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    if (signal?.aborted) return reject(signal.reason);
    if (failure || code !== 0 || !size) return reject(new Error(failure || 'audio encoding failed'));
    resolve(Buffer.concat(out));
  });
  child.stdin.end(input);
});
