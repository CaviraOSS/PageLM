// Deterministic text-understanding helpers shared by the studio suite engines.
// No external services: everything here is local, bounded and repeatable.

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'any', 'can', 'had', 'her', 'was', 'one', 'our', 'out', 'has',
  'his', 'how', 'its', 'may', 'new', 'now', 'old', 'see', 'two', 'way', 'who', 'did', 'get', 'let', 'put', 'say', 'she',
  'too', 'use', 'that', 'with', 'have', 'this', 'will', 'your', 'from', 'they', 'know', 'want', 'been', 'good', 'much',
  'some', 'time', 'very', 'when', 'come', 'here', 'just', 'like', 'long', 'make', 'many', 'more', 'only', 'over', 'such',
  'take', 'than', 'them', 'well', 'were', 'what', 'which', 'their', 'about', 'would', 'there', 'could', 'other', 'into',
  'more', 'most', 'also', 'then', 'these', 'those', 'being', 'where', 'after', 'before', 'between', 'through', 'during',
  'under', 'while', 'should', 'because', 'however', 'therefore', 'thus', 'using', 'used', 'uses', 'each', 'both', 'very',
  'same', 'does', 'done', 'here', 'upon', 'within', 'without', 'across', 'along', 'among', 'around', 'since', 'until',
  'figure', 'fig', 'table', 'chapter', 'section', 'example', 'equation', 'page', 'pages', 'note', 'notes', 'shows',
  'shown', 'given', 'based', 'following', 'first', 'second', 'third', 'next', 'last', 'part', 'one', 'two', 'three',
]);

export const clean_ws = (raw: string): string => String(raw ?? '').replace(/\s+/g, ' ').trim();

export const truncate_text = (raw: string, max: number): string => {
  const text = String(raw ?? '');
  if (text.length <= max) return text;
  return text.slice(0, Math.max(0, max - 1)).trimEnd() + '…';
};

export const strip_markup_text = (raw: string): string =>
  String(raw ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const token_list = (raw: string): string[] => {
  const cleaned = String(raw ?? '').toLowerCase().replace(/[^a-z0-9\s'-]/g, ' ');
  const tokens = cleaned.split(/[\s-]+/).map(token => token.replace(/^'+|'+$/g, '')).filter(Boolean);
  return tokens.filter(token => token.length >= 3 && token.length <= 40 && !STOPWORDS.has(token));
};

export const token_set = (raw: string): Set<string> => new Set(token_list(raw));

export const overlap_count = (a: Set<string>, b: Set<string>): number => {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared++;
  return shared;
};

export const jaccard = (a: Set<string>, b: Set<string>): number => {
  if (!a.size || !b.size) return 0;
  const shared = overlap_count(a, b);
  return shared / (a.size + b.size - shared);
};

export const sentence_split = (raw: string): string[] => {
  const text = String(raw ?? '').replace(/\r\n?/g, '\n');
  const parts: string[] = [];
  for (const paragraph of text.split(/\n{2,}/)) {
    const collapsed = clean_ws(paragraph);
    if (!collapsed) continue;
    const sentences = collapsed.split(/(?<=[.!?])\s+(?=[A-Z0-9("'[])/);
    for (const sentence of sentences) {
      const trimmed = sentence.trim();
      if (trimmed.length >= 24 && trimmed.length <= 480) parts.push(trimmed);
      else if (trimmed.length > 480) {
        let cursor = 0;
        while (cursor < trimmed.length) {
          parts.push(trimmed.slice(cursor, cursor + 320).trim());
          cursor += 320;
        }
      }
    }
  }
  return parts;
};

const TITLE_STOP = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'for', 'to', 'and', 'or', 'with', 'from', 'by', 'at', 'as']);

export const extract_key_terms = (raw: string, limit = 12): string[] => {
  const text = clean_ws(strip_markup_text(raw)).slice(0, 40000);
  if (!text) return [];
  const words = text.match(/[A-Za-z][A-Za-z0-9'-]{2,}/g) ?? [];
  const counts = new Map<string, { count: number; display: string; weighted: number }>();
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const lower = word.toLowerCase();
    if (STOPWORDS.has(lower) || lower.length < 4) continue;
    const entry = counts.get(lower) ?? { count: 0, display: word, weighted: 0 };
    entry.count += 1;
    entry.weighted += i < 3 ? 2 : 1;
    if (word[0] === word[0].toUpperCase() && entry.display[0] !== entry.display[0].toUpperCase()) entry.display = word;
    counts.set(lower, entry);
  }
  const ranked = [...counts.entries()]
    .filter(([, value]) => value.count >= 1)
    .sort((a, b) => b[1].weighted - a[1].weighted || b[0].length - a[0].length)
    .slice(0, limit * 2);
  const phrases: string[] = [];
  const phrasePattern = /\b([A-Z][a-z]{2,}(?:\s+(?:of|the|and)?\s*[A-Z][a-z]{2,}){1,2})\b/g;
  const seen = new Set<string>();
  for (const match of text.matchAll(phrasePattern)) {
    const phrase = clean_ws(match[1]);
    const wordsIn = phrase.toLowerCase().split(' ').filter(part => !TITLE_STOP.has(part));
    if (phrase.length < 6 || phrase.length > 64 || wordsIn.length < 2) continue;
    const key = phrase.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    phrases.push(phrase);
    if (phrases.length >= limit) break;
  }
  const result: string[] = [];
  for (const phrase of phrases) result.push(phrase);
  for (const [, value] of ranked) {
    if (result.length >= limit) break;
    const display = value.display.replace(/'s$/, '');
    if (display.length < 3) continue;
    if (result.some(item => item.toLowerCase() === display.toLowerCase())) continue;
    result.push(display);
  }
  return result.slice(0, limit);
};

export type text_chunk = {
  index: number;
  title: string;
  text: string;
  excerpt: string;
  page: number | null;
};

export type text_segment = { segment: number; page: number | null; label: string | null; text: string };

const HEADING_PATTERN = /^(?:#{1,4}\s+(.+)|(?:chapter|unit|module|topic|lesson|section)\s+[\dIVXivx]+[.:)\s-]+(.+)|(\d+(?:\.\d+)*[.)]?\s+[A-Z][^.!?]{2,70}))$/i;

export const is_heading_line = (line: string): boolean => {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 90) return false;
  if (HEADING_PATTERN.test(trimmed)) return true;
  const words = trimmed.split(/\s+/);
  if (words.length >= 2 && words.length <= 10 && /^[A-Z0-9]/.test(trimmed) && !/[.!?,;:]$/.test(trimmed)) {
    const titleish = words.filter(word => /^[A-Z0-9]/.test(word) || TITLE_STOP.has(word.toLowerCase())).length;
    return titleish / words.length >= 0.7;
  }
  return false;
};

export const chapters_from_segments = (segments: readonly text_segment[], fallback_title: string, max_chapters = 12): text_chunk[] => {
  const chunks: { title: string; parts: string[]; page: number | null }[] = [];
  let current: { title: string; parts: string[]; page: number | null } | null = null;
  let pending_heading = '';
  for (const segment of segments) {
    const text = String(segment.text ?? '').trim();
    if (!text) continue;
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const first = lines[0] || '';
    const label = segment.label ? clean_ws(segment.label) : '';
    if (label && (!current || current.title !== label) && label.length <= 90) {
      if (current && current.parts.length) chunks.push(current);
      current = { title: label, parts: [], page: segment.page };
    }
    if (!current) current = { title: pending_heading || fallback_title, parts: [], page: segment.page };
    let heading_found = '';
    for (const line of lines) {
      if (is_heading_line(line)) heading_found = line.replace(/^#{1,4}\s+/, '').replace(/^\d+(?:\.\d+)*[.)]?\s*/, '').trim();
      else current.parts.push(line);
    }
    if (heading_found) pending_heading = heading_found;
    if (current.parts.join(' ').length > 9000) {
      chunks.push(current);
      current = { title: pending_heading || `${fallback_title} (continued)`, parts: [], page: segment.page };
    }
  }
  if (pending_heading && chunks.length && !chunks.some(chunk => chunk.title.toLowerCase() === pending_heading.toLowerCase())) {
    chunk_pending_heading(chunks, pending_heading);
  }
  if (current && current.parts.length) chunks.push(current);
  if (!chunks.length) {
    const merged = segments.map(seg => seg.text).join('\n').trim();
    if (merged) chunks.push({ title: fallback_title, parts: [merged], page: segments[0]?.page ?? null });
  }
  if (chunks.length > max_chapters) {
    const grouped: typeof chunks = [];
    const per = Math.ceil(chunks.length / max_chapters);
    for (let i = 0; i < chunks.length; i += per) {
      const slice = chunks.slice(i, i + per);
      grouped.push({ title: slice[0].title, parts: slice.flatMap(item => [item.title, ...item.parts]), page: slice[0].page });
    }
    return grouped.slice(0, max_chapters).map((chunk, index) => ({
      index: index + 1,
      title: truncate_text(clean_ws(chunk.title) || `${fallback_title} ${index + 1}`, 90),
      text: chunk.parts.join('\n').slice(0, 16000),
      excerpt: truncate_text(clean_ws(chunk.parts.join(' ')), 360),
      page: chunk.page,
    }));
  }
  return chunks.map((chunk, index) => ({
    index: index + 1,
    title: truncate_text(clean_ws(chunk.title) || `${fallback_title} ${index + 1}`, 90),
    text: chunk.parts.join('\n').slice(0, 16000),
    excerpt: truncate_text(clean_ws(chunk.parts.join(' ')), 360),
    page: chunk.page,
  }));
};

const chunk_pending_heading = (chunks: { title: string; parts: string[]; page: number | null }[], heading: string) => {
  const last = chunks[chunks.length - 1];
  if (!last) return;
  last.parts.push(heading);
};

export const slugify_key = (raw: string): string =>
  clean_ws(String(raw ?? '').toLowerCase()).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'concept';

export const concept_key_of = (raw: string): string => clean_ws(String(raw ?? '').toLowerCase()).replace(/\s+/g, ' ').slice(0, 120);

export const pick_excerpt_around = (text: string, needle: string, radius = 160): string => {
  const source = clean_ws(text);
  if (!source) return '';
  const lowerSource = source.toLowerCase();
  const lowerNeedle = clean_ws(String(needle ?? '').toLowerCase());
  const at = lowerNeedle ? lowerSource.indexOf(lowerNeedle) : -1;
  if (at < 0) return truncate_text(source, radius * 2);
  const start = Math.max(0, at - radius);
  const end = Math.min(source.length, at + lowerNeedle.length + radius);
  return (start > 0 ? '…' : '') + source.slice(start, end).trim() + (end < source.length ? '…' : '');
};
