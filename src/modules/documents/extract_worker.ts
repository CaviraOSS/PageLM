import * as fs from 'node:fs';

const MAX_TEXT_CHARS = 200000;
const MAX_PDF_PAGES = 2000;
const MAX_DETAILED_WIRE_BYTES = 2 * 1048576;
const MAX_DOCX_ENTRIES = 1024;
const MAX_DOCX_EXPANDED_BYTES = 8 * 1048576;
const SINGLE_LINE_CTRL = /[\u0000-\u001f\u007f-\u009f]/;

type ExtractedSegment = {
  segment: number;
  page: number | null;
  label?: string;
  text: string;
};

const normalize_text = (raw: string): string => raw.replace(/\r\n?/g, '\n');

const extract_page_label = (page: unknown): string | undefined => {
  if (!page || typeof page !== 'object') return undefined;
  const candidate = (page as { label?: unknown; pageLabel?: unknown }).label ??
    (page as { pageLabel?: unknown }).pageLabel;
  if (typeof candidate !== 'string') return undefined;
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.length > 64 || SINGLE_LINE_CTRL.test(trimmed)) return undefined;
  return trimmed;
};

const data = fs.readFileSync(0);
const format = process.argv[2];
const mode = process.argv[3] === 'detailed' ? 'detailed' : 'text';

try {
  let text: string;
  let segments: ExtractedSegment[];
  let pageCount: number | null;

  if (format === 'pdf') {
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data, isEvalSupported: false, useSystemFonts: false, maxImageSize: 0 });
    try {
      const parsed = await parser.getText();
      const total = Number(parsed.total ?? parsed.pages?.length ?? 0);
      if (!Number.isInteger(total) || total < 1 || total > MAX_PDF_PAGES) {
        throw new Error('invalid pdf page count');
      }
      const byPage = new Map<number, { text: string; label?: string }>();
      const pages = Array.isArray(parsed.pages) ? parsed.pages : [];
      for (const page of pages) {
        const num = Number(page?.num);
        if (!Number.isInteger(num) || num < 1 || num > total || byPage.has(num)) {
          throw new Error('invalid pdf page numbering');
        }
        const rawPageText = typeof page?.text === 'string' ? page.text : '';
        if (rawPageText.includes('\0')) throw new Error('invalid document');
        const normalized = normalize_text(rawPageText);
        const label = extract_page_label(page);
        byPage.set(num, { text: normalized, ...(label ? { label } : {}) });
      }
      segments = [];
      let totalUnits = 0;
      for (let i = 1; i <= total; i++) {
        const entry = byPage.get(i);
        const pageText = entry?.text ?? '';
        totalUnits += pageText.length;
        if (totalUnits > MAX_TEXT_CHARS) throw new Error('document too large');
        segments.push({
          segment: i,
          page: i,
          ...(entry?.label ? { label: entry.label } : {}),
          text: pageText,
        });
      }
      text = segments.map(item => item.text).filter(item => item.trim().length > 0).join('\n\n');
      pageCount = total;
    } finally {
      await parser.destroy();
    }
  } else if (format === 'docx') {
    const [{ default: mammoth }, { default: JSZip }] = await Promise.all([import('mammoth'), import('jszip')]);
    const archive = await JSZip.loadAsync(data);
    const entries = Object.values(archive.files).filter(entry => !entry.dir);
    if (entries.length > MAX_DOCX_ENTRIES) throw new Error('too many document entries');
    let expanded = 0;
    for (const entry of entries) {
      await new Promise<void>((resolve, reject) => {
        const stream = entry.nodeStream();
        stream.on('data', (chunk: Buffer) => {
          expanded += chunk.length;
          if (expanded > MAX_DOCX_EXPANDED_BYTES) {
            stream.pause();
            reject(new Error('document expands too far'));
          }
        });
        stream.on('end', resolve);
        stream.on('error', reject);
      });
    }
    const raw = (await mammoth.extractRawText({ buffer: data })).value;
    if (raw.includes('\0')) throw new Error('invalid document');
    text = normalize_text(raw);
    segments = [{ segment: 1, page: null, text }];
    pageCount = null;
  } else {
    throw new Error('unsupported format');
  }

  if (text.length > MAX_TEXT_CHARS) throw new Error('invalid document');
  if (format !== 'pdf' && !text.trim()) throw new Error('invalid document');

  if (mode === 'detailed') {
    const payload = JSON.stringify({ text, segments, pageCount });
    if (Buffer.byteLength(payload, 'utf8') > MAX_DETAILED_WIRE_BYTES) {
      throw new Error('extracted payload too large');
    }
    process.stdout.write(payload);
  } else {
    process.stdout.write(text);
  }
} catch {
  process.exitCode = 1;
}
