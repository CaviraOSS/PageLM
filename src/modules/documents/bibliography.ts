import type { ExtractedDocument, ExtractedSegment } from './extract.ts';

export type CitationEntry = {
  id: string;
  type: string;
  title: string;
  authors: string[];
  year: string | null;
  date: string | null;
  container: string | null;
  publisher: string | null;
  volume: string | null;
  issue: string | null;
  pages: string | null;
  doi: string | null;
  url: string | null;
  abstract: string | null;
  notes: string[];
  keywords: string[];
};

const clean = (value: string): string => value
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

const clean_multiline = (value: string): string => value
  .replace(/\r\n?/g, '\n')
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
  .replace(/[ \t]+/g, ' ')
  .trim();

const empty_entry = (id: string, type: string): CitationEntry => ({
  id,
  type,
  title: '',
  authors: [],
  year: null,
  date: null,
  container: null,
  publisher: null,
  volume: null,
  issue: null,
  pages: null,
  doi: null,
  url: null,
  abstract: null,
  notes: [],
  keywords: [],
});

const year_of = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const match = /\b(1[5-9]\d{2}|20\d{2}|21\d{2})\b/.exec(value);
  return match ? match[1] : null;
};

const split_keywords = (raw: string | null | undefined): string[] => {
  if (!raw) return [];
  return raw.split(/[;,]/).map(item => clean(item)).filter(item => item.length > 1 && item.length <= 60).slice(0, 20);
};

const normalize_authors = (raw: string): string[] => {
  return raw
    .split(/\s+and\s+|\s*;\s*/i)
    .map(author => clean(author))
    .filter(Boolean)
    .slice(0, 50);
};

const parse_bibtex_fields = (body: string): Map<string, string> => {
  const fields = new Map<string, string>();
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /[\s,]/.test(body[i])) i++;
    const nameMatch = /^([A-Za-z][A-Za-z0-9_-]*)\s*=/.exec(body.slice(i));
    if (!nameMatch) break;
    const key = nameMatch[1].toLowerCase();
    i += nameMatch[0].length;
    while (i < body.length && /\s/.test(body[i])) i++;
    let value = '';
    while (i < body.length) {
      while (i < body.length && /\s/.test(body[i])) i++;
      const ch = body[i];
      if (ch === '{') {
        let depth = 0;
        let j = i;
        for (; j < body.length; j++) {
          if (body[j] === '\\') { j++; continue; }
          if (body[j] === '{') depth++;
          else if (body[j] === '}') {
            depth--;
            if (depth === 0) { j++; break; }
          }
        }
        value += body.slice(i + 1, Math.max(i + 1, j - 1));
        i = j;
      } else if (ch === '"') {
        let j = i + 1;
        for (; j < body.length; j++) {
          if (body[j] === '\\') { j++; continue; }
          if (body[j] === '"') break;
        }
        value += body.slice(i + 1, j);
        i = j + 1;
      } else {
        let j = i;
        while (j < body.length && !/[,}]/.test(body[j])) j++;
        value += body.slice(i, j).trim();
        i = j;
      }
      while (i < body.length && /\s/.test(body[i])) i++;
      if (body[i] === '#') { i++; continue; }
      break;
    }
    fields.set(key, value);
    while (i < body.length && body[i] !== ',') {
      if (body[i] === '}') break;
      i++;
    }
    if (body[i] === ',') i++;
  }
  return fields;
};

export const parse_bibtex = (raw: string): CitationEntry[] => {
  const entries: CitationEntry[] = [];
  let cursor = 0;
  while (cursor < raw.length) {
    const at = raw.indexOf('@', cursor);
    if (at < 0) break;
    const header = /^@([A-Za-z]+)\s*([{(])/.exec(raw.slice(at));
    if (!header) { cursor = at + 1; continue; }
    const type = header[1].toLowerCase();
    const open = header[2];
    const close = open === '{' ? '}' : ')';
    const bodyStart = at + header[0].length;
    let depth = 1;
    let j = bodyStart;
    for (; j < raw.length; j++) {
      if (raw[j] === '\\') { j++; continue; }
      if (raw[j] === open) depth++;
      else if (raw[j] === close) {
        depth--;
        if (depth === 0) break;
      }
    }
    const inner = raw.slice(bodyStart, j);
    cursor = j + 1;
    if (['comment', 'preamble', 'string'].includes(type)) continue;
    const comma = inner.indexOf(',');
    if (comma < 0) continue;
    const key = clean(inner.slice(0, comma)) || `entry-${entries.length + 1}`;
    const fields = parse_bibtex_fields(inner.slice(comma + 1));
    const entry = empty_entry(key, type);
    entry.title = clean(fields.get('title') ?? '');
    const authors = fields.get('author');
    if (authors) entry.authors = normalize_authors(authors);
    if (!entry.authors.length && fields.get('editor')) entry.authors = normalize_authors(fields.get('editor')!);
    entry.date = clean(fields.get('date') ?? '') || null;
    entry.year = year_of(fields.get('year') ?? fields.get('date'));
    entry.container = clean(fields.get('journal') ?? fields.get('booktitle') ?? fields.get('journaltitle') ?? '') || null;
    entry.publisher = clean(fields.get('publisher') ?? fields.get('school') ?? fields.get('institution') ?? '') || null;
    entry.volume = clean(fields.get('volume') ?? '') || null;
    entry.issue = clean(fields.get('number') ?? fields.get('issue') ?? '') || null;
    entry.pages = clean(fields.get('pages') ?? '') || null;
    entry.doi = clean(fields.get('doi') ?? '').replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '') || null;
    entry.url = clean(fields.get('url') ?? '') || null;
    entry.abstract = fields.get('abstract') ? clean_multiline(fields.get('abstract')!) : null;
    const notes = [fields.get('note'), fields.get('annote')].filter((value): value is string => Boolean(value && clean_multiline(value))).map(value => clean_multiline(value));
    entry.notes = notes;
    entry.keywords = split_keywords(fields.get('keywords') ?? fields.get('keyword'));
    if (entry.title || entry.authors.length) entries.push(entry);
  }
  return entries;
};

const csl_author = (author: unknown): string => {
  if (!author || typeof author !== 'object') return '';
  const record = author as { family?: unknown; given?: unknown; literal?: unknown; name?: unknown };
  if (typeof record.literal === 'string') return clean(record.literal);
  if (typeof record.name === 'string') return clean(record.name);
  const family = typeof record.family === 'string' ? clean(record.family) : '';
  const given = typeof record.given === 'string' ? clean(record.given) : '';
  return clean([family, given].filter(Boolean).join(', '));
};

const csl_date = (value: unknown): string | null => {
  if (typeof value === 'string') return clean(value) || null;
  if (!value || typeof value !== 'object') return null;
  const record = value as { 'date-parts'?: unknown; raw?: unknown };
  if (typeof record.raw === 'string') return clean(record.raw) || null;
  if (Array.isArray(record['date-parts']) && Array.isArray(record['date-parts'][0])) {
    return record['date-parts'][0].map(part => String(part)).join('-');
  }
  return null;
};

export const parse_csl_json = (raw: string): CitationEntry[] => {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error('invalid document'); }
  const items = Array.isArray(parsed)
    ? parsed
    : (parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items) ? (parsed as { items: unknown[] }).items : [parsed]);
  const entries: CitationEntry[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const id = typeof record.id === 'string' && record.id.trim() ? clean(record.id) : `entry-${entries.length + 1}`;
    const type = typeof record.type === 'string' ? record.type : 'document';
    const entry = empty_entry(id, type);
    entry.title = typeof record.title === 'string' ? clean(record.title) : '';
    entry.authors = Array.isArray(record.author) ? record.author.map(csl_author).filter(Boolean) : [];
    entry.date = csl_date(record.issued) ?? csl_date(record.published) ?? null;
    entry.year = year_of(entry.date ?? (typeof record.year === 'number' ? String(record.year) : null));
    const container = record['container-title'] ?? record['collection-title'] ?? record.journalAbbreviation;
    entry.container = typeof container === 'string' ? clean(container) || null : null;
    entry.publisher = typeof record.publisher === 'string' ? clean(record.publisher) || null : null;
    entry.volume = typeof record.volume === 'string' ? clean(record.volume) || null : null;
    entry.issue = typeof record.issue === 'string' ? clean(record.issue) || null : null;
    entry.pages = typeof record.page === 'string' ? clean(record.page) || null : null;
    entry.doi = typeof record.DOI === 'string' ? clean(record.DOI).replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '') || null : null;
    entry.url = typeof record.URL === 'string' ? clean(record.URL) || null : null;
    const abstract = record.abstract;
    entry.abstract = typeof abstract === 'string' ? clean_multiline(abstract) || null : null;
    const notes: string[] = [];
    if (typeof record.note === 'string' && clean_multiline(record.note)) notes.push(clean_multiline(record.note));
    if (typeof record['extra'] === 'string' && clean_multiline(record['extra'])) notes.push(clean_multiline(record['extra']));
    entry.notes = notes;
    if (Array.isArray(record.keyword)) entry.keywords = record.keyword.map(value => clean(String(value))).filter(Boolean).slice(0, 20);
    else if (typeof record.keyword === 'string') entry.keywords = split_keywords(record.keyword);
    else if (Array.isArray(record.tags)) entry.keywords = record.tags.map(tag => clean(String(tag))).filter(Boolean).slice(0, 20);
    if (entry.title || entry.authors.length || entry.doi || entry.url) entries.push(entry);
  }
  return entries;
};

export const parse_ris = (raw: string): CitationEntry[] => {
  const entries: CitationEntry[] = [];
  let current: CitationEntry | null = null;
  let lastTag = '';
  const ensure = (): CitationEntry => {
    if (!current) current = empty_entry(`entry-${entries.length + 1}`, 'journal-article');
    return current;
  };
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  for (const line of lines) {
    const match = /^([A-Z][A-Z0-9])  - ?(.*)$/.exec(line);
    if (!match) {
      if (current && lastTag && line.trim()) {
        const target = ensure();
        if (lastTag === 'AB' && target.abstract) target.abstract += ' ' + clean_multiline(line);
        else if (lastTag === 'N1' && target.notes.length) target.notes[target.notes.length - 1] += ' ' + clean_multiline(line);
        else if (lastTag === 'TI' || lastTag === 'T1') target.title += ' ' + clean(line);
      }
      continue;
    }
    const tag = match[1];
    const value = clean(match[2]);
    lastTag = tag;
    if (tag === 'TY') {
      if (current && (current.title || current.authors.length)) entries.push(current);
      current = empty_entry(`entry-${entries.length + 1}`, value.toLowerCase());
      continue;
    }
    if (tag === 'ER') {
      if (current && (current.title || current.authors.length)) entries.push(current);
      current = null;
      lastTag = '';
      continue;
    }
    const entry = ensure();
    if (tag === 'TI' || tag === 'T1') entry.title = clean([entry.title, value].filter(Boolean).join(' '));
    else if (tag === 'AU' || tag === 'A1' || tag === 'A2' || tag === 'A3') { if (value) entry.authors.push(value); }
    else if (tag === 'PY' || tag === 'Y1') { entry.year = year_of(value); entry.date = value || entry.date; }
    else if (tag === 'DA') { entry.date = value || entry.date; entry.year ||= year_of(value); }
    else if (tag === 'JO' || tag === 'JF' || tag === 'T2' || tag === 'T3' || tag === 'JA') { if (!entry.container) entry.container = value || null; }
    else if (tag === 'PB') entry.publisher = value || null;
    else if (tag === 'VL') entry.volume = value || null;
    else if (tag === 'IS') entry.issue = value || null;
    else if (tag === 'SP' || tag === 'EP') entry.pages = entry.pages ? `${entry.pages}-${value}` : value || null;
    else if (tag === 'DO') entry.doi = value.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '') || null;
    else if (tag === 'UR' || tag === 'L2') { if (!entry.url) entry.url = value || null; }
    else if (tag === 'AB' || tag === 'N2') entry.abstract = clean_multiline([entry.abstract, value].filter(Boolean).join(' ')) || null;
    else if (tag === 'N1') { if (value) entry.notes.push(value); }
    else if (tag === 'KW') { if (value) entry.keywords.push(...split_keywords(value)); }
    else if (tag === 'ID') entry.id = value || entry.id;
  }
  if (current && ((current as CitationEntry).title || (current as CitationEntry).authors.length)) entries.push(current);
  return entries;
};

export const parse_bibliography = (raw: string, format?: 'bibtex' | 'ris' | 'csl-json'): CitationEntry[] => {
  const trimmed = raw.trim().replace(/^\uFEFF/, '');
  if (!trimmed) return [];
  const kind = format ?? (trimmed.startsWith('[') || trimmed.startsWith('{') ? 'csl-json' : /^TY  - /m.test(trimmed) ? 'ris' : 'bibtex');
  if (kind === 'csl-json') return parse_csl_json(trimmed);
  if (kind === 'ris') return parse_ris(trimmed);
  return parse_bibtex(trimmed);
};

const author_label = (entry: CitationEntry): string => {
  const first = entry.authors[0];
  if (!first) return 'Untitled';
  const surname = first.includes(',') ? first.split(',')[0] : first.split(/\s+/).slice(-1)[0];
  const coauthors = entry.authors.length > 1 ? ' et al.' : '';
  return `${surname}${coauthors}${entry.year ? ` (${entry.year})` : ''}`;
};

export const format_citation_entry = (entry: CitationEntry, index: number): string => {
  const lines: string[] = [];
  const authors = entry.authors.length ? entry.authors.join('; ') : 'Unknown author';
  const year = entry.year ? ` (${entry.year})` : '';
  lines.push(`[${index + 1}] ${authors}${year}. ${entry.title || 'Untitled'}.`);
  const container = [entry.container, entry.publisher].filter(Boolean).join(' · ');
  if (container) lines.push(`Publication: ${container}`);
  const ids = [
    entry.volume ? `Vol. ${entry.volume}` : '',
    entry.issue ? `Issue ${entry.issue}` : '',
    entry.pages ? `pp. ${entry.pages}` : '',
  ].filter(Boolean).join(', ');
  if (ids) lines.push(ids);
  if (entry.doi) lines.push(`DOI: ${entry.doi}`);
  if (entry.url) lines.push(`URL: ${entry.url}`);
  if (entry.keywords.length) lines.push(`Keywords: ${entry.keywords.join(', ')}`);
  if (entry.abstract) lines.push(`Abstract: ${entry.abstract}`);
  if (entry.notes.length) lines.push(`Notes: ${entry.notes.join(' | ')}`);
  return lines.join('\n');
};

export const bibliography_to_extracted = (entries: CitationEntry[], meta: Record<string, unknown> = {}): ExtractedDocument => {
  if (!entries.length) throw new Error('invalid document');
  const segments: ExtractedSegment[] = entries.map((entry, index) => ({
    segment: index + 1,
    page: null,
    label: `${author_label(entry)}`.slice(0, 64),
    text: format_citation_entry(entry, index),
  }));
  const text = segments.map(segment => segment.text).join('\n\n');
  if (text.length > 200000) throw new Error('document too large');
  return {
    text,
    segments,
    pageCount: null,
    meta: {
      sourceType: 'bibliography',
      entryCount: entries.length,
      entries: entries.slice(0, 200),
      ...meta,
    },
  };
};

export const extract_bibliography_file = (raw: string, filename = ''): ExtractedDocument => {
  const ext = filename.toLowerCase().split('.').pop();
  const format = ext === 'ris' ? 'ris' : ext === 'json' ? 'csl-json' : ext === 'bib' ? 'bibtex' : undefined;
  const entries = parse_bibliography(raw, format);
  return bibliography_to_extracted(entries, { ...(filename ? { title: filename } : {}) });
};

export const zotero_item_to_entry = (item: unknown): CitationEntry | null => {
  if (!item || typeof item !== 'object') return null;
  const record = item as { key?: unknown; data?: unknown };
  const data = record.data && typeof record.data === 'object' ? record.data as Record<string, unknown> : null;
  if (!data) return null;
  const itemType = typeof data.itemType === 'string' ? data.itemType : 'document';
  if (itemType === 'attachment' || itemType === 'note') {
    if (itemType === 'note' && typeof data.note === 'string') {
      const entry = empty_entry(typeof record.key === 'string' ? record.key : 'note', 'note');
      entry.title = clean(data.note.replace(/<[^>]+>/g, ' ')).slice(0, 300) || 'Zotero note';
      entry.notes = [clean_multiline(data.note.replace(/<[^>]+>/g, ' '))];
      return entry.title ? entry : null;
    }
    return null;
  }
  const entry = empty_entry(typeof record.key === 'string' ? record.key : `zotero-${Math.random().toString(36).slice(2, 8)}`, itemType);
  entry.title = typeof data.title === 'string' ? clean(data.title) : '';
  const creators = Array.isArray(data.creators) ? data.creators : [];
  entry.authors = creators.map(creator => {
    if (!creator || typeof creator !== 'object') return '';
    const c = creator as { creatorType?: unknown; lastName?: unknown; firstName?: unknown; name?: unknown };
    if (typeof c.name === 'string') return clean(c.name);
    const last = typeof c.lastName === 'string' ? clean(c.lastName) : '';
    const first = typeof c.firstName === 'string' ? clean(c.firstName) : '';
    return clean([last, first].filter(Boolean).join(', '));
  }).filter(Boolean);
  const date = typeof data.date === 'string' ? clean(data.date) : null;
  entry.date = date;
  entry.year = year_of(date);
  entry.container = typeof data.publicationTitle === 'string' ? clean(data.publicationTitle) || null
    : typeof data.bookTitle === 'string' ? clean(data.bookTitle) || null
      : typeof data.proceedingsTitle === 'string' ? clean(data.proceedingsTitle) || null : null;
  entry.publisher = typeof data.publisher === 'string' ? clean(data.publisher) || null : null;
  entry.volume = typeof data.volume === 'string' ? clean(data.volume) || null : null;
  entry.issue = typeof data.issue === 'string' ? clean(data.issue) || null : null;
  entry.pages = typeof data.pages === 'string' ? clean(data.pages) || null : null;
  entry.doi = typeof data.DOI === 'string' ? clean(data.DOI) || null : null;
  entry.url = typeof data.url === 'string' ? clean(data.url) || null : null;
  entry.abstract = typeof data.abstractNote === 'string' ? clean_multiline(data.abstractNote) || null : null;
  entry.notes = typeof data.extra === 'string' && clean_multiline(data.extra) ? [clean_multiline(data.extra)] : [];
  if (typeof data.note === 'string' && clean_multiline(data.note)) entry.notes.push(clean_multiline(data.note.replace(/<[^>]+>/g, ' ')));
  const tags = Array.isArray(data.tags) ? data.tags : [];
  entry.keywords = tags.map(tag => (tag && typeof tag === 'object' && typeof (tag as { tag?: unknown }).tag === 'string' ? clean((tag as { tag: string }).tag) : '')).filter(Boolean).slice(0, 20);
  return entry.title || entry.authors.length || entry.doi ? entry : null;
};
