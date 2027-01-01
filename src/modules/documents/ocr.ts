import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ExtractedDocument } from './extract.ts';

export type OcrCapabilities = {
  local: { available: boolean; binary: 'tesseract'; version: string | null };
  pdfRaster: { available: boolean; binary: 'pdftoppm'; version: string | null };
  vision: { configured: boolean; model: string | null };
};

export type OcrReport = {
  status: 'not_needed' | 'applied' | 'partial' | 'unavailable' | 'failed';
  engine: 'tesseract' | 'vision' | null;
  lowTextPages: number[];
  ocrPages: number[];
  detail: string;
  capabilities: OcrCapabilities;
};

export class OcrUnavailableError extends Error {
  readonly code = 'ocr_unavailable';
  constructor(message: string, readonly capabilities: OcrCapabilities) {
    super(message);
    this.name = 'OcrUnavailableError';
  }
}

const probe_binary = (command: string, args: string[]): { available: boolean; version: string | null } => {
  try {
    const result = spawnSync(command, args, { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'pipe'] });
    if (result.error || result.status !== 0) return { available: false, version: null };
    const raw = `${result.stdout || ''}\n${result.stderr || ''}`.trim();
    const first = raw.split('\n').map(line => line.trim()).find(Boolean) || null;
    return { available: true, version: first ? first.slice(0, 120) : null };
  } catch {
    return { available: false, version: null };
  }
};

export const ocr_capabilities = (): OcrCapabilities => {
  const tesseract = probe_binary('tesseract', ['--version']);
  const raster = probe_binary('pdftoppm', ['-v']);
  const url = (process.env.PAGELM_OCR_VISION_URL || '').trim();
  const model = (process.env.PAGELM_OCR_VISION_MODEL || '').trim();
  let visionConfigured = false;
  if (url && model) {
    try {
      const parsed = new URL(url);
      visionConfigured = parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch { visionConfigured = false; }
  }
  return {
    local: { available: tesseract.available, binary: 'tesseract', version: tesseract.version },
    pdfRaster: { available: raster.available, binary: 'pdftoppm', version: raster.version },
    vision: { configured: visionConfigured, model: visionConfigured ? model.slice(0, 120) : null },
  };
};

const run_process = (
  command: string,
  args: string[],
  options: { timeoutMs?: number; maxBytes?: number; signal?: AbortSignal; input?: Buffer } = {}
): Promise<{ stdout: Buffer; stderr: string }> => new Promise((resolve, reject) => {
  if (options.signal?.aborted) { reject(new Error('extraction aborted')); return; }
  const maxBytes = options.maxBytes ?? 8 * 1048576;
  const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  const out: Buffer[] = [];
  const err: Buffer[] = [];
  let outSize = 0;
  let failed = false;
  let settled = false;
  const finish = (error?: Error) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', abort);
    if (error) reject(error);
    else resolve({ stdout: Buffer.concat(out), stderr: Buffer.concat(err).toString('utf8').slice(0, 500) });
  };
  const abort = () => { failed = true; child.kill('SIGKILL'); };
  const timer = setTimeout(abort, options.timeoutMs ?? 30000);
  options.signal?.addEventListener('abort', abort, { once: true });
  child.stdout.on('data', (chunk: Buffer) => {
    outSize += chunk.length;
    if (outSize > maxBytes) abort();
    else out.push(chunk);
  });
  child.stderr.on('data', (chunk: Buffer) => { if (err.reduce((sum, item) => sum + item.length, 0) < 4096) err.push(chunk); });
  child.stdin.on('error', () => { /* child may exit before consuming input */ });
  child.on('error', () => finish(new Error('ocr tool unavailable')));
  child.on('close', code => {
    if (options.signal?.aborted) return finish(new Error('extraction aborted'));
    if (failed) return finish(new Error('ocr tool failed'));
    if (code !== 0) return finish(new Error('ocr tool failed'));
    finish();
  });
  if (options.input) child.stdin.end(options.input);
  else child.stdin.end();
});

const local_tesseract_image = async (image: Buffer, mime: string, signal?: AbortSignal): Promise<string> => {
  const ext = mime.includes('png') ? '.png' : mime.includes('jpeg') || mime.includes('jpg') ? '.jpg' : mime.includes('tiff') ? '.tiff' : mime.includes('webp') ? '.webp' : '.png';
  const dir = mkdtempSync(join(tmpdir(), 'pagelm-ocr-'));
  try {
    const file = join(dir, `page${ext}`);
    writeFileSync(file, image);
    const result = await run_process('tesseract', [file, 'stdout', '--psm', '6', '-l', 'eng'], { timeoutMs: 45000, maxBytes: 4 * 1048576, signal });
    return result.stdout.toString('utf8').replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const vision_ocr_image = async (image: Buffer, mime: string, signal?: AbortSignal): Promise<string> => {
  const url = (process.env.PAGELM_OCR_VISION_URL || '').trim();
  const model = (process.env.PAGELM_OCR_VISION_MODEL || '').trim();
  const key = (process.env.PAGELM_OCR_VISION_API_KEY || '').trim();
  if (!url || !model) throw new Error('vision OCR is not configured');
  const body = {
    model,
    temperature: 0,
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: 'Transcribe all visible text from this document page. Preserve line breaks and reading order. Output only the transcribed text.' },
        { type: 'image_url', image_url: { url: `data:${mime || 'image/png'};base64,${image.toString('base64')}` } },
      ],
    }],
  };
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(90000)]) : AbortSignal.timeout(90000),
  });
  if (!response.ok) throw new Error(`vision OCR failed (${response.status})`);
  const data = await response.json() as { text?: unknown; choices?: { message?: { content?: unknown } }[] };
  const candidate = typeof data.text === 'string'
    ? data.text
    : data.choices?.[0]?.message?.content;
  if (typeof candidate !== 'string') throw new Error('vision OCR returned no text');
  return candidate.replace(/\u0000/g, '').replace(/\r\n?/g, '\n').trim();
};

export const ocr_image_file = async (
  data: Buffer,
  mime: string,
  signal?: AbortSignal
): Promise<{ text: string; engine: 'tesseract' | 'vision'; capabilities: OcrCapabilities }> => {
  const capabilities = ocr_capabilities();
  const errors: string[] = [];
  if (capabilities.local.available) {
    try {
      const text = await local_tesseract_image(data, mime, signal);
      if (text) return { text, engine: 'tesseract', capabilities };
      errors.push('tesseract returned no text');
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'tesseract failed');
    }
  }
  if (capabilities.vision.configured) {
    try {
      const text = await vision_ocr_image(data, mime, signal);
      if (text) return { text, engine: 'vision', capabilities };
      errors.push('vision OCR returned no text');
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'vision OCR failed');
    }
  }
  const parts = [
    capabilities.local.available ? 'local tesseract present' : 'local tesseract binary not found',
    capabilities.pdfRaster.available ? 'PDF rasterizer present' : 'PDF rasterizer (pdftoppm) not found',
    capabilities.vision.configured ? 'vision OCR configured' : 'vision OCR not configured (PAGELM_OCR_VISION_URL / PAGELM_OCR_VISION_MODEL)',
  ];
  const detail = parts.join('; ');
  throw new OcrUnavailableError(
    `OCR is not available for this image: ${detail}${errors.length ? ` (${errors.join('; ')})` : ''}`,
    capabilities
  );
};

const rasterize_pdf_page = async (pdfPath: string, page: number, dir: string, signal?: AbortSignal): Promise<Buffer | null> => {
  const prefix = join(dir, `page-${page}`);
  await run_process('pdftoppm', ['-png', '-r', '150', '-f', String(page), '-l', String(page), '-singlefile', pdfPath, prefix], {
    timeoutMs: 45000,
    maxBytes: 1048576,
    signal,
  }).catch(() => null);
  try {
    return readFileSync(`${prefix}.png`);
  } catch {
    return null;
  }
};

export const low_text_pdf_pages = (document: ExtractedDocument): number[] => {
  if (document.pageCount === null) return [];
  const low: number[] = [];
  for (const segment of document.segments) {
    if (segment.page === null) continue;
    const compact = segment.text.replace(/\s+/g, '');
    if (compact.length < 24) low.push(segment.page);
  }
  return low;
};

export const augment_pdf_with_ocr = async (
  document: ExtractedDocument,
  data: Buffer,
  options: { signal?: AbortSignal; maxPages?: number } = {}
): Promise<{ document: ExtractedDocument; report: OcrReport }> => {
  const capabilities = ocr_capabilities();
  const lowTextPages = low_text_pdf_pages(document);
  if (!lowTextPages.length) {
    return {
      document,
      report: {
        status: 'not_needed',
        engine: null,
        lowTextPages: [],
        ocrPages: [],
        detail: 'All extracted pages contain readable text.',
        capabilities,
      },
    };
  }
  const maxPages = Math.max(1, Math.min(100, options.maxPages ?? 20));
  const targets = lowTextPages.slice(0, maxPages);
  const canLocal = capabilities.local.available && capabilities.pdfRaster.available;
  const canVision = capabilities.vision.configured && capabilities.pdfRaster.available;
  if (!canLocal && !canVision) {
    return {
      document,
      report: {
        status: 'unavailable',
        engine: null,
        lowTextPages,
        ocrPages: [],
        detail: `Detected ${lowTextPages.length} low-text page${lowTextPages.length === 1 ? '' : 's'} (scanned or image-only). No OCR engine is available: ${capabilities.local.available ? '' : 'tesseract missing; '}${capabilities.pdfRaster.available ? '' : 'pdftoppm missing; '}${capabilities.vision.configured ? '' : 'vision OCR not configured'}. No text was fabricated.`,
        capabilities,
      },
    };
  }
  const dir = mkdtempSync(join(tmpdir(), 'pagelm-pdf-ocr-'));
  try {
    const pdfPath = join(dir, 'source.pdf');
    writeFileSync(pdfPath, data);
    const byPage = new Map<number, string>();
    let engine: 'tesseract' | 'vision' | null = canLocal ? 'tesseract' : 'vision';
    const failedPages: number[] = [];
    for (const page of targets) {
      if (options.signal?.aborted) throw new Error('extraction aborted');
      const image = await rasterize_pdf_page(pdfPath, page, dir, options.signal);
      if (!image) { failedPages.push(page); continue; }
      let text = '';
      if (canLocal) {
        try { text = await local_tesseract_image(image, 'image/png', options.signal); } catch { text = ''; }
      }
      if (!text && canVision) {
        try { text = await vision_ocr_image(image, 'image/png', options.signal); if (text) engine = 'vision'; } catch { text = ''; }
      }
      if (text) byPage.set(page, text);
      else failedPages.push(page);
    }
    const segments = document.segments.map(segment => {
      if (segment.page === null) return segment;
      const ocrText = byPage.get(segment.page);
      if (!ocrText) return segment;
      const merged = segment.text.trim().length >= 24 ? `${segment.text}\n${ocrText}` : ocrText;
      return { ...segment, text: merged };
    });
    const text = segments.map(segment => segment.text).filter(part => part.trim().length > 0).join('\n\n');
    const ocrPages = [...byPage.keys()].sort((a, b) => a - b);
    const status: OcrReport['status'] = !ocrPages.length ? 'failed' : failedPages.length || ocrPages.length < lowTextPages.length ? 'partial' : 'applied';
    const detail = status === 'applied'
      ? `OCR applied to ${ocrPages.length} low-text page${ocrPages.length === 1 ? '' : 's'} using ${engine}.`
      : `OCR processed ${ocrPages.length} of ${lowTextPages.length} low-text pages${failedPages.length ? `; ${failedPages.length} page${failedPages.length === 1 ? '' : 's'} could not be read` : ''}.`;
    return {
      document: { ...document, text, segments, meta: { ...(document.meta ?? {}), ocrPages, lowTextPages, ocrEngine: engine } },
      report: { status, engine, lowTextPages, ocrPages, detail, capabilities },
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

export const ocr_report_payload = (report: OcrReport | undefined): {
  status: string;
  engine: string | null;
  lowTextPages: number[];
  ocrPages: number[];
  detail: string;
} => ({
  status: report?.status ?? 'not_needed',
  engine: report?.engine ?? null,
  lowTextPages: report?.lowTextPages ?? [],
  ocrPages: report?.ocrPages ?? [],
  detail: report?.detail ?? 'OCR was not required for this source.',
});
