import type { EvidenceAnchor } from '../workspace/contracts.ts';

export const CHUNKER_VERSION = 'v1' as const;
export const CHUNK_MAX_CHARS = 2000;
export const CHUNK_OVERLAP_CHARS = 200;

export type SegmentInput = {
  segment: number;
  page: number | null;
  label?: string | null;
  text: string;
};

export type SegmentChunk = {
  segment: number;
  page: number | null;
  label?: string;
  ordinal: number;
  startChar: number;
  endChar: number;
  text: string;
  anchor: EvidenceAnchor;
};

export const normalize_document_text = (raw: string): string =>
  raw.replace(/\r\n?/g, '\n');

const is_high_surrogate = (code: number): boolean => code >= 0xd800 && code <= 0xdbff;
const is_low_surrogate = (code: number): boolean => code >= 0xdc00 && code <= 0xdfff;

const splits_surrogate_pair = (text: string, index: number): boolean =>
  index > 0 &&
  index < text.length &&
  is_high_surrogate(text.charCodeAt(index - 1)) &&
  is_low_surrogate(text.charCodeAt(index));

export const anchor_for_chunk = (chunk: {
  page: number | null;
  label?: string | null;
  segment: number;
  startChar: number;
  endChar: number;
}): EvidenceAnchor => {
  if (chunk.page !== null && Number.isInteger(chunk.page) && chunk.page >= 1) {
    const label = typeof chunk.label === 'string' && chunk.label.trim() ? chunk.label.trim() : undefined;
    return label
      ? { kind: 'page', page: chunk.page, label }
      : { kind: 'page', page: chunk.page };
  }
  return {
    kind: 'text',
    segment: chunk.segment,
    start: chunk.startChar,
    end: chunk.endChar,
  };
};

const choose_chunk_end = (text: string, start: number, maxChars: number): number => {
  if (text.length - start <= maxChars) return text.length;
  let hardEnd = start + maxChars;
  if (splits_surrogate_pair(text, hardEnd)) {
    hardEnd = hardEnd - 1 > start ? hardEnd - 1 : Math.min(text.length, hardEnd + 1);
  }
  const minBoundary = start + Math.max(1, Math.floor((hardEnd - start) * 0.6));

  const paraBreak = text.lastIndexOf('\n\n', hardEnd - 2);
  if (paraBreak >= minBoundary) {
    const candidate = paraBreak + 2;
    if (candidate <= hardEnd && !splits_surrogate_pair(text, candidate)) return candidate;
  }

  const lineBreak = text.lastIndexOf('\n', hardEnd - 1);
  if (lineBreak >= minBoundary) {
    const candidate = lineBreak + 1;
    if (candidate <= hardEnd && !splits_surrogate_pair(text, candidate)) return candidate;
  }

  for (let i = hardEnd; i > minBoundary; i--) {
    if (/\s/.test(text[i - 1]) && !splits_surrogate_pair(text, i)) {
      return i;
    }
  }

  return hardEnd;
};

export const chunk_segment = (
  input: SegmentInput,
  options: { maxChars?: number; overlap?: number } = {}
): SegmentChunk[] => {
  const maxChars = Math.max(2, Math.floor(options.maxChars ?? CHUNK_MAX_CHARS));
  const overlap = Math.max(0, Math.min(Math.floor(options.overlap ?? CHUNK_OVERLAP_CHARS), maxChars - 1));
  const text = input.text;
  if (!text || !text.trim()) return [];

  const label = typeof input.label === 'string' && input.label.trim() ? input.label.trim() : undefined;
  const chunks: SegmentChunk[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    while (cursor < text.length && /\s/.test(text[cursor])) cursor++;
    if (cursor >= text.length) break;

    if (splits_surrogate_pair(text, cursor)) {
      cursor++;
      if (cursor >= text.length) break;
    }

    const rawEnd = choose_chunk_end(text, cursor, maxChars);
    let end = rawEnd;
    while (end > cursor && /\s/.test(text[end - 1])) end--;
    if (splits_surrogate_pair(text, end)) {
      end = end - 1 > cursor ? end - 1 : Math.min(text.length, end + 1);
    }

    if (end > cursor) {
      const prev = chunks[chunks.length - 1];
      if (!prev || cursor > prev.startChar || end > prev.endChar) {
        const ordinal = chunks.length;
        chunks.push({
          segment: input.segment,
          page: input.page,
          ...(label ? { label } : {}),
          ordinal,
          startChar: cursor,
          endChar: end,
          text: text.slice(cursor, end),
          anchor: anchor_for_chunk({
            page: input.page,
            label,
            segment: input.segment,
            startChar: cursor,
            endChar: end,
          }),
        });
      }
    }

    if (rawEnd >= text.length) break;

    let nextCursor = Math.max(cursor + 1, rawEnd - overlap);
    if (splits_surrogate_pair(text, nextCursor)) nextCursor++;

    if (
      nextCursor < rawEnd &&
      nextCursor > 0 &&
      !/\s/.test(text[nextCursor - 1]) &&
      !/\s/.test(text[nextCursor])
    ) {
      const probeLimit = Math.min(rawEnd, nextCursor + Math.floor(overlap / 2));
      let probe = nextCursor;
      while (probe < probeLimit && !/\s/.test(text[probe])) probe++;
      if (probe < probeLimit) nextCursor = probe;
    }

    if (nextCursor <= cursor) nextCursor = Math.min(text.length, cursor + 1);
    if (splits_surrogate_pair(text, nextCursor)) nextCursor++;
    cursor = nextCursor;
  }

  return chunks;
};

export const chunk_segments = (
  segments: readonly SegmentInput[],
  options?: { maxChars?: number; overlap?: number }
): SegmentChunk[] => {
  const ordered = [...segments].sort((a, b) => a.segment - b.segment);
  const all: SegmentChunk[] = [];
  for (const segment of ordered) {
    all.push(...chunk_segment(segment, options));
  }
  return all;
};
