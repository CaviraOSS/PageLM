import JSZip from 'jszip';
import type { ExtractedDocument, ExtractedSegment } from './extract.ts';

export const MAX_ARCHIVE_ENTRIES = 2048;
export const MAX_ARCHIVE_EXPANDED_BYTES = 16 * 1048576;
export const MAX_FORMAT_TEXT_CHARS = 200000;

const decode_entities = (raw: string): string => raw
  .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
    const code = Number.parseInt(hex, 16);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  })
  .replace(/&#(\d+);/g, (_, dec: string) => {
    const code = Number(dec);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  })
  .replace(/&nbsp;/gi, ' ')
  .replace(/&quot;/gi, '"')
  .replace(/&apos;|&#39;/gi, "'")
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&amp;/gi, '&');

const clean_text = (raw: string): string => raw
  .replace(/\r\n?/g, '\n')
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
  .replace(/[ \t]+\n/g, '\n')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

const xml_attr = (attrs: string, name: string): string | null => {
  const re = new RegExp(`(?:^|\\s)${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = re.exec(attrs);
  if (!match) return null;
  return decode_entities(match[1] ?? match[2] ?? '');
};

const local_path = (baseDir: string, href: string): string | null => {
  let decoded = href;
  try { decoded = decodeURIComponent(href); } catch { /* keep literal */ }
  decoded = decoded.replace(/\\/g, '/').split('#')[0];
  if (!decoded) return null;
  const parts = (decoded.startsWith('/') ? decoded.slice(1) : `${baseDir}${baseDir && !baseDir.endsWith('/') ? '/' : ''}${decoded}`).split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!out.length) return null;
      out.pop();
      continue;
    }
    out.push(part);
  }
  return out.join('/');
};

const dirname_of = (path: string): string => {
  const at = path.lastIndexOf('/');
  return at < 0 ? '' : path.slice(0, at);
};

export const load_safe_zip = async (data: Buffer, label: string): Promise<JSZip> => {
  let archive: JSZip;
  try {
    archive = await JSZip.loadAsync(data);
  } catch {
    throw new Error('invalid document');
  }
  const entries = Object.values(archive.files).filter(entry => !entry.dir);
  if (entries.length > MAX_ARCHIVE_ENTRIES) throw new Error('too many document entries');
  let expanded = 0;
  for (const entry of entries) {
    await new Promise<void>((resolve, reject) => {
      const stream = entry.nodeStream();
      stream.on('data', (chunk: Buffer) => {
        expanded += chunk.length;
        if (expanded > MAX_ARCHIVE_EXPANDED_BYTES) {
          stream.pause();
          reject(new Error('document expands too far'));
        }
      });
      stream.on('end', resolve);
      stream.on('error', () => reject(new Error(label === 'epub' ? 'invalid document' : 'document extraction failed')));
    });
  }
  return archive;
};

const read_zip_text = async (archive: JSZip, path: string): Promise<string | null> => {
  const entry = archive.file(path);
  if (!entry) return null;
  const bytes = await entry.async('uint8array');
  return new TextDecoder('utf-8').decode(bytes);
};

const strip_markup = (raw: string): string => {
  const without = raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|math|head)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|hr)\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|section|article|li|tr|blockquote|h[1-6]|header|footer|figure|figcaption|table|ul|ol|pre)>/gi, '\n')
    .replace(/<h([1-6])\b[^>]*>/gi, (_, level: string) => `\n${'#'.repeat(Number(level))} `)
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t\f\v]+/g, ' ');
  return clean_text(decode_entities(without));
};

const label_of = (raw: string, fallback: string): string => {
  const trimmed = raw.replace(/\s+/g, ' ').trim().slice(0, 64);
  return trimmed || fallback;
};

const finish_segments = (segments: ExtractedSegment[]): ExtractedDocument => {
  const kept = segments.filter(seg => seg.text.trim().length > 0);
  if (!kept.length) throw new Error('invalid document');
  const normalized = kept.map((seg, index) => ({ ...seg, segment: index + 1, page: null }));
  const total = normalized.reduce((sum, seg) => sum + seg.text.length, 0);
  if (total > MAX_FORMAT_TEXT_CHARS) throw new Error('document too large');
  return {
    text: normalized.map(seg => seg.text).join('\n\n'),
    segments: normalized,
    pageCount: null,
  };
};

const first_heading = (html: string): string | null => {
  const match = /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(html);
  if (!match) return null;
  const text = decode_entities(match[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, 64) : null;
};

export const extract_epub = async (data: Buffer): Promise<ExtractedDocument> => {
  const archive = await load_safe_zip(data, 'epub');
  const container = await read_zip_text(archive, 'META-INF/container.xml');
  if (!container) throw new Error('invalid document');
  const rootfile = /<rootfile\b([^>]*)\/?>/i.exec(container);
  const opf_path = rootfile ? xml_attr(rootfile[1], 'full-path') : null;
  if (!opf_path) throw new Error('invalid document');
  const opf = await read_zip_text(archive, opf_path);
  if (!opf) throw new Error('invalid document');
  const base = dirname_of(opf_path);

  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
  for (const match of opf.matchAll(/<item\b([^>]*)\/?>/gi)) {
    const id = xml_attr(match[1], 'id');
    const href = xml_attr(match[1], 'href');
    if (!id || !href) continue;
    manifest.set(id, {
      href,
      mediaType: (xml_attr(match[1], 'media-type') || '').toLowerCase(),
      properties: (xml_attr(match[1], 'properties') || '').toLowerCase(),
    });
  }
  const spineIds: string[] = [];
  for (const match of opf.matchAll(/<itemref\b([^>]*)\/?>/gi)) {
    const idref = xml_attr(match[1], 'idref');
    if (idref && manifest.has(idref)) spineIds.push(idref);
  }
  const orderedIds = spineIds.length
    ? spineIds
    : [...manifest.entries()].filter(([, item]) => item.mediaType.includes('html')).map(([id]) => id);
  if (!orderedIds.length) throw new Error('invalid document');

  const bookTitle = /<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/i.exec(opf)
    ? clean_text(decode_entities(opf.match(/<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/i)![1].replace(/<[^>]+>/g, ' ')))
    : '';
  const creatorMatch = /<dc:creator\b[^>]*>([\s\S]*?)<\/dc:creator>/i.exec(opf);
  const author = creatorMatch ? clean_text(decode_entities(creatorMatch[1].replace(/<[^>]+>/g, ' '))) : '';

  const segments: ExtractedSegment[] = [];
  let total = 0;
  for (const id of orderedIds) {
    const item = manifest.get(id);
    if (!item) continue;
    if (!item.mediaType.includes('html') && !item.mediaType.includes('xml') && !/\.(xhtml?|html?)$/i.test(item.href)) continue;
    const path = local_path(base, item.href);
    if (!path) continue;
    const html = await read_zip_text(archive, path);
    if (!html) continue;
    const body = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html)?.[1] ?? html;
    const text = strip_markup(body);
    if (!text) continue;
    total += text.length;
    if (total > MAX_FORMAT_TEXT_CHARS) throw new Error('document too large');
    const heading = first_heading(body) || (/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.replace(/<[^>]+>/g, ' ').trim() ?? null);
    const fallback = `Chapter ${segments.length + 1}`;
    const label = label_of(heading || '', bookTitle && segments.length === 0 ? bookTitle : fallback);
    segments.push({ segment: segments.length + 1, page: null, label, text });
  }
  const result = finish_segments(segments);
  result.meta = { sourceType: 'epub', ...(bookTitle ? { title: bookTitle } : {}), ...(author ? { author } : {}) };
  return result;
};

const slide_text = (xml: string): string => {
  const paragraphs: string[] = [];
  for (const p of xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi)) {
    const runs: string[] = [];
    for (const t of p[1].matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi)) {
      runs.push(decode_entities(t[1].replace(/<[^>]+>/g, '')));
    }
    const line = runs.join('').replace(/\s+/g, ' ').trim();
    if (line) paragraphs.push(line);
  }
  return clean_text(paragraphs.join('\n'));
};

export const extract_pptx = async (data: Buffer): Promise<ExtractedDocument> => {
  const archive = await load_safe_zip(data, 'pptx');
  const presentation = await read_zip_text(archive, 'ppt/presentation.xml');
  const relsXml = await read_zip_text(archive, 'ppt/_rels/presentation.xml.rels') || '';
  const rels = new Map<string, string>();
  for (const match of relsXml.matchAll(/<Relationship\b([^>]*)\/?>/gi)) {
    const id = xml_attr(match[1], 'Id');
    const target = xml_attr(match[1], 'Target');
    if (id && target) rels.set(id, target);
  }
  const slidePaths: string[] = [];
  if (presentation) {
    for (const match of presentation.matchAll(/<p:sldId\b([^>]*)\/?>/gi)) {
      const rid = xml_attr(match[1], 'r:id') || (match[1].match(/r:id\s*=\s*["']([^"']+)["']/i)?.[1] ?? null);
      const target = rid ? rels.get(rid) : null;
      const path = target ? local_path('ppt', target) : null;
      if (path && archive.file(path)) slidePaths.push(path);
    }
  }
  if (!slidePaths.length) {
    const discovered = Object.keys(archive.files)
      .filter(name => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => Number(a.match(/(\d+)\.xml$/)?.[1]) - Number(b.match(/(\d+)\.xml$/)?.[1]));
    slidePaths.push(...discovered);
  }
  if (!slidePaths.length) throw new Error('invalid document');
  if (slidePaths.length > 500) throw new Error('too many document entries');
  const segments: ExtractedSegment[] = [];
  let total = 0;
  for (let index = 0; index < slidePaths.length; index++) {
    const xml = await read_zip_text(archive, slidePaths[index]);
    if (!xml) continue;
    let text = slide_text(xml);
    const baseName = slidePaths[index].split('/').pop() || '';
    const relPath = `ppt/slides/_rels/${baseName}.rels`;
    const slideRels = await read_zip_text(archive, relPath);
    if (slideRels) {
      for (const match of slideRels.matchAll(/<Relationship\b([^>]*)\/?>/gi)) {
        const type = xml_attr(match[1], 'Type') || '';
        if (!/\/notesSlide$/i.test(type)) continue;
        const target = xml_attr(match[1], 'Target');
        const path = target ? local_path('ppt/slides', target) : null;
        if (!path) continue;
        const notesXml = await read_zip_text(archive, path);
        if (!notesXml) continue;
        const notes = slide_text(notesXml);
        if (notes) text = `${text}${text ? '\n\n' : ''}Speaker notes:\n${notes}`;
      }
    }
    if (!text) continue;
    total += text.length;
    if (total > MAX_FORMAT_TEXT_CHARS) throw new Error('document too large');
    segments.push({ segment: segments.length + 1, page: null, label: `Slide ${index + 1}`, text });
  }
  const result = finish_segments(segments);
  result.meta = { sourceType: 'pptx', slideCount: slidePaths.length };
  return result;
};

const column_index = (ref: string): number | null => {
  const match = /^([A-Z]+)\d+$/i.exec(ref);
  if (!match) return null;
  let value = 0;
  for (const ch of match[1].toUpperCase()) value = value * 26 + (ch.charCodeAt(0) - 64);
  return value - 1;
};

const column_letters = (index: number): string => {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
};

const shared_strings_from = (xml: string): string[] => {
  const list: string[] = [];
  for (const si of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/gi)) {
    const parts: string[] = [];
    for (const t of si[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gi)) {
      parts.push(decode_entities(t[1].replace(/<[^>]+>/g, '')));
    }
    list.push(parts.join(''));
  }
  return list;
};

export const extract_xlsx = async (data: Buffer): Promise<ExtractedDocument> => {
  const archive = await load_safe_zip(data, 'xlsx');
  const workbook = await read_zip_text(archive, 'xl/workbook.xml');
  const relsXml = await read_zip_text(archive, 'xl/_rels/workbook.xml.rels') || '';
  if (!workbook) throw new Error('invalid document');
  const rels = new Map<string, string>();
  for (const match of relsXml.matchAll(/<Relationship\b([^>]*)\/?>/gi)) {
    const id = xml_attr(match[1], 'Id');
    const target = xml_attr(match[1], 'Target');
    if (id && target) rels.set(id, target);
  }
  const sheets: { name: string; path: string }[] = [];
  for (const match of workbook.matchAll(/<sheet\b([^>]*)\/?>/gi)) {
    const name = xml_attr(match[1], 'name') || `Sheet ${sheets.length + 1}`;
    const rid = xml_attr(match[1], 'r:id') || (match[1].match(/r:id\s*=\s*["']([^"']+)["']/i)?.[1] ?? null);
    const target = rid ? rels.get(rid) : null;
    const path = target ? local_path('xl', target) : null;
    if (path && archive.file(path)) sheets.push({ name, path });
  }
  if (!sheets.length) {
    const discovered = Object.keys(archive.files)
      .filter(name => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
      .sort((a, b) => Number(a.match(/(\d+)\.xml$/)?.[1]) - Number(b.match(/(\d+)\.xml$/)?.[1]));
    discovered.forEach((path, index) => sheets.push({ name: `Sheet ${index + 1}`, path }));
  }
  if (!sheets.length) throw new Error('invalid document');
  const sharedXml = await read_zip_text(archive, 'xl/sharedStrings.xml') || '';
  const shared = shared_strings_from(sharedXml);

  const segments: ExtractedSegment[] = [];
  let total = 0;
  for (const sheet of sheets) {
    const xml = await read_zip_text(archive, sheet.path);
    if (!xml) continue;
    const lines: string[] = [];
    for (const row of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/gi)) {
      const cells: string[] = [];
      let auto = 0;
      for (const cell of row[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gi)) {
        const attrs = cell[1];
        const body = cell[2] ?? '';
        const ref = xml_attr(attrs, 'r');
        const idx = (ref ? column_index(ref) : null) ?? auto;
        auto = idx + 1;
        if (idx < 0 || idx > 300) continue;
        const type = (xml_attr(attrs, 't') || '').toLowerCase();
        let value = '';
        if (type === 's') {
          const v = /<v\b[^>]*>([\s\S]*?)<\/v>/i.exec(body)?.[1] ?? '';
          value = shared[Number(v.trim())] ?? '';
        } else if (type === 'inlinestr') {
          value = [...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gi)].map(m => decode_entities(m[1].replace(/<[^>]+>/g, ''))).join('');
        } else if (type === 'b') {
          const v = /<v\b[^>]*>([\s\S]*?)<\/v>/i.exec(body)?.[1]?.trim();
          value = v === '1' ? 'TRUE' : v === '0' ? 'FALSE' : '';
        } else {
          const v = /<v\b[^>]*>([\s\S]*?)<\/v>/i.exec(body)?.[1] ?? '';
          value = decode_entities(v.replace(/<[^>]+>/g, ''));
        }
        value = value.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
        while (cells.length < idx) cells.push('');
        cells[idx] = value;
      }
      while (cells.length && !cells[cells.length - 1]) cells.pop();
      if (cells.some(cell => cell.length > 0)) lines.push(cells.join('\t'));
      if (lines.length > 5000) throw new Error('document too large');
    }
    const text = clean_text(lines.join('\n'));
    if (!text) continue;
    total += text.length;
    if (total > MAX_FORMAT_TEXT_CHARS) throw new Error('document too large');
    segments.push({ segment: segments.length + 1, page: null, label: label_of(sheet.name, `Sheet ${segments.length + 1}`), text });
  }
  const result = finish_segments(segments);
  result.meta = { sourceType: 'xlsx', sheets: sheets.map(sheet => sheet.name) };
  return result;
};

export const parse_csv_rows = (raw: string, maxRows = 5000): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const text = raw.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') { quoted = true; continue; }
    if (ch === ',') { row.push(cell); cell = ''; continue; }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      if (rows.length > maxRows) throw new Error('document too large');
      continue;
    }
    cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows
    .map(cells => cells.map(value => value.replace(/\s+/g, ' ').trim()))
    .filter(cells => cells.some(value => value.length > 0));
};

export const extract_csv = (data: Buffer, filename = ''): ExtractedDocument => {
  const decoded = new TextDecoder('utf-8', { fatal: true }).decode(data);
  if (decoded.includes('\0')) throw new Error('invalid document');
  const rows = parse_csv_rows(decoded);
  if (!rows.length) throw new Error('invalid document');
  const lines = rows.map(cells => cells.join('\t'));
  const text = clean_text(lines.join('\n'));
  if (text.length > MAX_FORMAT_TEXT_CHARS) throw new Error('document too large');
  const base = filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  const result: ExtractedDocument = {
    text,
    segments: [{ segment: 1, page: null, label: label_of(base, 'CSV'), text }],
    pageCount: null,
  };
  result.meta = { sourceType: 'csv', rows: rows.length, ...(filename ? { title: filename } : {}) };
  return result;
};

export const spread_column_label = (index: number): string => column_letters(index);
