import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { assert_sqlite_identifier, open_db, owner_key } from '../db/sqlite.ts';
import { assert_owner } from '../workspace/db.ts';
import { is_uuid, WorkspaceError } from '../workspace/contracts.ts';
import {
  chapters_from_segments,
  clean_ws,
  extract_key_terms,
  pick_excerpt_around,
  sentence_split,
  strip_markup_text,
  truncate_text,
  type text_chunk,
} from '../studios-suite/content.ts';
import {
  list_owned_notebooks,
  load_notebook_material,
  load_source_material,
  type material_source,
} from '../studios-suite/provenance.ts';
import {
  getSmartNotesDocument,
  listSmartNotesDocuments,
} from '../study/smartnotes-store.ts';
import type { SmartNotesBlock, SmartNotesDocument } from '../study/smartnotes-blocks.ts';

export const owner_of = (token: string): string => assert_owner(owner_key(token));

export const STUDIOS_VISUAL_DDL = `
  create table if not exists slide_decks (
    id text primary key,
    owner text not null,
    title text not null,
    topic text not null default '',
    theme text not null default 'amoled-noir',
    notebook_id text,
    payload_json text not null,
    provenance_json text not null default '{}',
    created integer not null,
    updated integer not null
  );
  create index if not exists slide_decks_owner on slide_decks(owner, updated desc);

  create table if not exists infographics (
    id text primary key,
    owner text not null,
    title text not null,
    kind text not null default 'educational-overview',
    topic text not null default '',
    theme text not null default 'obsidian-blue',
    notebook_id text,
    payload_json text not null,
    provenance_json text not null default '{}',
    created integer not null,
    updated integer not null
  );
  create index if not exists infographics_owner on infographics(owner, updated desc);

  create table if not exists whiteboards (
    id text primary key,
    owner text not null,
    title text not null,
    topic text not null default '',
    notebook_id text,
    payload_json text not null,
    created integer not null,
    updated integer not null
  );
  create index if not exists whiteboards_owner on whiteboards(owner, updated desc);

  create table if not exists viva_sessions (
    id text primary key,
    owner text not null,
    title text not null,
    topic text not null default '',
    persona text not null default 'supportive',
    difficulty text not null default 'intermediate',
    status text not null default 'active',
    notebook_id text,
    payload_json text not null,
    provenance_json text not null default '{}',
    score_percent real not null default 0,
    created integer not null,
    updated integer not null
  );
  create index if not exists viva_sessions_owner on viva_sessions(owner, updated desc);
`;

let cachedDb: { cwd: string; db: DatabaseSync } | null = null;

export const visual_db = (): DatabaseSync => {
  const cwd = process.cwd();
  if (cachedDb && cachedDb.cwd === cwd) return cachedDb.db;
  const db = open_db('studios-visual.sqlite');
  db.exec(STUDIOS_VISUAL_DDL);
  cachedDb = { cwd, db };
  return db;
};

export const with_visual_db = <T>(fn: (db: DatabaseSync) => T): T => fn(visual_db());

export const safe_json = <T>(raw: unknown, fallback: T): T => {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

export const prune_visual_rows = (
  db: DatabaseSync,
  table: string,
  owner: string,
  keep: number,
  orderColumn = 'updated',
): void => {
  const safeTable = assert_sqlite_identifier(table, 'table');
  const safeCol = assert_sqlite_identifier(orderColumn, 'column');
  db.prepare(
    `delete from ${safeTable} where owner = ? and id not in (select id from ${safeTable} where owner = ? order by ${safeCol} desc, id desc limit ?)`,
  ).run(owner, owner, keep);
};

export const make_id = (prefix = 'vis'): string => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 14)}`;

export const esc_html = (raw: string): string =>
  String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const esc_xml = (raw: string): string =>
  String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

export const slugify_filename = (raw: string, fallback = 'pagelm-export'): string => {
  const slug = String(raw ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || fallback;
};

export type visual_source_ref = {
  sourceId: string;
  filename: string;
  revision: number;
  page: number | null;
  excerpt: string;
};

export type visual_provenance = {
  generatedBy: 'ai' | 'deterministic' | 'smartnotes';
  notebookId: string | null;
  notebookTitle: string | null;
  sourceIds: string[];
  sourceRevisions: Record<string, number>;
  sources: { id: string; filename: string; revision: number; pageCount: number | null; excerpt: string }[];
  smartNoteId: string | null;
  smartNoteTitle: string | null;
  createdAt: number;
};

export type resolved_visual_material = {
  title: string;
  subject: string;
  topic: string;
  notebookId: string | null;
  notebookTitle: string | null;
  sources: material_source[];
  smartNote: SmartNotesDocument | null;
  combinedText: string;
  chapters: text_chunk[];
  keyTerms: string[];
  sentences: string[];
  equations: { label: string; latex: string; notes: string }[];
  provenance: visual_provenance;
};

const smartnote_to_sections = (doc: SmartNotesDocument): {
  text: string;
  chapters: text_chunk[];
  equations: { label: string; latex: string; notes: string }[];
} => {
  const chapters: text_chunk[] = [];
  const equations: { label: string; latex: string; notes: string }[] = [];
  let currentTitle = doc.title;
  let currentLines: string[] = [];
  if (doc.summary?.trim()) currentLines.push(clean_ws(doc.summary));

  const flush = () => {
    const joined = currentLines.map(line => clean_ws(line)).filter(Boolean).join('\n');
    if (joined) {
      chapters.push({
        index: chapters.length + 1,
        title: truncate_text(currentTitle || doc.title, 90),
        text: joined.slice(0, 12000),
        excerpt: truncate_text(clean_ws(joined), 340),
        page: null,
      });
    }
    currentLines = [];
  };

  for (const block of doc.blocks) {
    switch (block.type) {
      case 'heading':
        if (block.level <= 2 && currentLines.length) flush();
        if (block.level <= 2) currentTitle = clean_ws(block.text) || currentTitle;
        else currentLines.push(clean_ws(block.text));
        break;
      case 'paragraph':
        currentLines.push(clean_ws(block.text));
        break;
      case 'callout':
        currentLines.push(`${block.label || block.tone.toUpperCase()}: ${clean_ws(block.text)}`);
        break;
      case 'list':
        if (block.title?.trim()) currentLines.push(clean_ws(block.title));
        for (const item of block.items) {
          if (item.text.trim()) currentLines.push(`• ${clean_ws(item.text)}`);
        }
        break;
      case 'table':
        if (block.caption?.trim()) currentLines.push(clean_ws(block.caption));
        currentLines.push(block.columns.join(' | '));
        for (const row of block.rows.slice(0, 8)) currentLines.push(row.join(' | '));
        break;
      case 'equation':
        equations.push({
          label: clean_ws(block.label || currentTitle || 'Key formula'),
          latex: block.latex.trim(),
          notes: clean_ws(block.notes || (block.variables ?? []).map(v => `${v.symbol}: ${v.meaning}${v.unit ? ` (${v.unit})` : ''}`).join('; ')),
        });
        currentLines.push(`Formula (${block.label || 'Equation'}): ${block.latex.trim()}`);
        break;
      case 'collapsible':
        currentLines.push(`${clean_ws(block.summary)}: ${clean_ws(block.body)}`);
        break;
      case 'quiz':
        currentLines.push(`Self-check: ${clean_ws(block.question)} — ${clean_ws(block.answer)}`);
        break;
      case 'code':
        currentLines.push(`${block.title || block.language || 'Code'}: ${clean_ws(block.code).slice(0, 400)}`);
        break;
      case 'component':
        if (block.caption?.trim()) currentLines.push(clean_ws(block.caption));
        break;
    }
  }
  flush();
  const fullText = chapters.map(ch => `${ch.title}\n${ch.text}`).join('\n\n');
  return { text: fullText, chapters, equations };
};

export const resolve_visual_material = (
  token: string,
  input: {
    topic?: string;
    title?: string;
    notebookId?: string;
    sourceIds?: readonly string[];
    smartNoteId?: string;
  },
): resolved_visual_material => {
  const owner = owner_of(token);
  const rawTopic = clean_ws(input.topic ?? '');
  const rawTitle = clean_ws(input.title ?? '');
  const notebookId = typeof input.notebookId === 'string' && input.notebookId.trim() ? input.notebookId.trim() : '';
  const requestedSources = Array.isArray(input.sourceIds)
    ? input.sourceIds.filter((id): id is string => typeof id === 'string' && is_uuid(id))
    : [];
  const smartNoteId = typeof input.smartNoteId === 'string' && input.smartNoteId.trim() ? input.smartNoteId.trim() : '';

  let resolvedNotebookId: string | null = null;
  let notebookTitle: string | null = null;
  let subject = 'General';
  let sources: material_source[] = [];

  if (notebookId) {
    const nb = load_notebook_material(owner, notebookId, {
      sourceIds: requestedSources.length ? requestedSources : undefined,
    });
    resolvedNotebookId = nb.id;
    notebookTitle = nb.title;
    subject = nb.subject || 'General';
    sources = nb.sources;
  } else if (requestedSources.length) {
    sources = load_source_material(owner, requestedSources);
  }

  let smartNote: SmartNotesDocument | null = null;
  if (smartNoteId) {
    const found = getSmartNotesDocument(token, smartNoteId);
    if (!found) throw new WorkspaceError('not_found', 'SmartNotes document not found');
    smartNote = found.document;
  }

  if (!rawTopic && !sources.length && !smartNote && !notebookTitle) {
    throw new WorkspaceError('bad_request', 'Provide a topic, select notebook sources, or choose a SmartNotes document');
  }

  const snData = smartNote ? smartnote_to_sections(smartNote) : null;
  const sourceSegments = sources.flatMap(source =>
    source.segments.map(seg => ({
      segment: seg.segment,
      page: seg.page,
      label: seg.label || source.filename,
      text: seg.text,
    })),
  );

  const baseFallbackTitle = rawTitle || rawTopic || smartNote?.title || notebookTitle || sources[0]?.filename || 'Study Topic';
  const sourceChapters = sourceSegments.length
    ? chapters_from_segments(sourceSegments, baseFallbackTitle, 12)
    : [];

  const chapters: text_chunk[] = [
    ...(snData?.chapters ?? []),
    ...sourceChapters,
  ].slice(0, 14);

  const combinedParts: string[] = [];
  if (rawTopic) combinedParts.push(rawTopic);
  if (snData?.text) combinedParts.push(snData.text);
  for (const src of sources) {
    if (src.text.trim()) combinedParts.push(`[Source: ${src.filename}]\n${src.text}`);
  }
  const combinedText = combinedParts.join('\n\n').slice(0, 120000);

  const plainForTerms = strip_markup_text(combinedText || baseFallbackTitle);
  const keyTerms = extract_key_terms(plainForTerms, 16);
  const sentences = sentence_split(plainForTerms);
  const equations = [...(snData?.equations ?? [])];

  // Also scan source text for inline/block equations like E = mc^2 or $$...$$
  if (equations.length < 4 && combinedText) {
    for (const match of combinedText.matchAll(/\$\$([^$]{3,160})\$\$/g)) {
      const latex = clean_ws(match[1]);
      if (latex && !equations.some(eq => eq.latex === latex)) {
        equations.push({ label: 'Extracted formula', latex, notes: '' });
      }
      if (equations.length >= 6) break;
    }
    if (!equations.length) {
      for (const s of sentences) {
        if (/[A-Za-z0-9_]\s*=\s*[A-Za-z0-9_+*/^()-]{2,}/.test(s) && s.length <= 120) {
          equations.push({ label: 'Key relation', latex: s, notes: '' });
          if (equations.length >= 3) break;
        }
      }
    }
  }

  const sourceRevisions: Record<string, number> = {};
  for (const src of sources) sourceRevisions[src.id] = src.revision;

  const topic = rawTopic || smartNote?.title || notebookTitle || sources[0]?.filename || 'Study Topic';
  const title = truncate_text(rawTitle || smartNote?.title || rawTopic || notebookTitle || 'Study Studio', 160);

  const provenance: visual_provenance = {
    generatedBy: smartNote && !sources.length ? 'smartnotes' : 'deterministic',
    notebookId: resolvedNotebookId,
    notebookTitle,
    sourceIds: sources.map(src => src.id),
    sourceRevisions,
    sources: sources.map(src => ({
      id: src.id,
      filename: src.filename,
      revision: src.revision,
      pageCount: src.pageCount,
      excerpt: truncate_text(clean_ws(src.text), 260),
    })),
    smartNoteId: smartNote?.id ?? null,
    smartNoteTitle: smartNote?.title ?? null,
    createdAt: Date.now(),
  };

  return {
    title,
    subject,
    topic,
    notebookId: resolvedNotebookId,
    notebookTitle,
    sources,
    smartNote,
    combinedText,
    chapters,
    keyTerms,
    sentences,
    equations,
    provenance,
  };
};

export const match_source_refs = (
  sources: readonly material_source[],
  needle: string,
  maxRefs = 2,
): visual_source_ref[] => {
  if (!sources.length) return [];
  const lowerNeedle = clean_ws(needle).toLowerCase();
  const needleWords = lowerNeedle.split(/\s+/).filter(w => w.length >= 4);
  const scored: { ref: visual_source_ref; score: number }[] = [];

  for (const src of sources) {
    let bestSeg = src.segments[0] ?? null;
    let bestScore = 0;
    for (const seg of src.segments.slice(0, 120)) {
      const lower = seg.text.toLowerCase();
      let score = 0;
      for (const word of needleWords) if (lower.includes(word)) score++;
      if (score > bestScore) {
        bestScore = score;
        bestSeg = seg;
      }
    }
    if (bestSeg) {
      scored.push({
        score: bestScore,
        ref: {
          sourceId: src.id,
          filename: src.filename,
          revision: src.revision,
          page: bestSeg.page,
          excerpt: truncate_text(
            pick_excerpt_around(bestSeg.text, needleWords[0] || '', 120) || clean_ws(bestSeg.text),
            220,
          ),
        },
      });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxRefs)
    .map(item => item.ref);
};

export const studio_grounding_catalog = (token: string) => {
  const owner = owner_of(token);
  const notebooks = list_owned_notebooks(owner).filter(nb => !nb.archivedAt);
  const smartNotes = listSmartNotesDocuments(token).slice(0, 40);
  return { notebooks, smartNotes };
};

export type { SmartNotesBlock, SmartNotesDocument };
