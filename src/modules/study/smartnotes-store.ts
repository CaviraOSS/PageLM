import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { open_db, owner_key } from '../db/sqlite.ts';
import type { EvidenceBundle } from '../workspace/evidence.ts';
import type { notes_appearance } from './notes_appearance.ts';
import { render_smartnotes_pdf } from './notes_export.ts';
import { render_notes, type notes_source, type theme_name } from './notes_pdf.ts';
import { resolve_notes_style } from './notes_styles.ts';
import {
  BUILTIN_SMARTNOTES_TEMPLATES,
  computeDocumentStats,
  editorDocumentToNotes,
  makeBlockId,
  smartnotes_document_schema,
  smartnotes_template_schema,
  study_format_schema,
  type SmartNotesDocument,
  type SmartNotesFootnote,
  type SmartNotesSnapshot,
  type SmartNotesTemplate,
  type StudyFormat,
} from './smartnotes-blocks.ts';
import {
  renderSmartNotesDocx,
  renderSmartNotesMarkdown,
  renderSmartNotesStandaloneHtml,
  slugifyFilename,
} from './smartnotes-exporters.ts';
import { sanitizeForPdfOpsans } from './smartnotes-math.ts';

export const SMARTNOTES_EDITOR_DDL = `
  create table if not exists notes_documents (
    id text primary key,
    owner text not null,
    title text not null,
    study_format text not null default 'standard',
    doc_json text not null,
    settings_json text not null default '{}',
    created integer not null,
    updated integer not null
  );
  create index if not exists notes_documents_owner on notes_documents(owner, updated);
  create table if not exists notes_versions (
    id text primary key,
    note_id text not null,
    owner text not null,
    label text not null,
    study_format text not null default 'standard',
    doc_json text not null,
    created integer not null
  );
  create index if not exists notes_versions_note on notes_versions(owner, note_id, created);
  create table if not exists notes_templates (
    id text primary key,
    owner text not null,
    name text not null,
    description text not null default '',
    study_format text not null default 'standard',
    template_json text not null,
    created integer not null
  );
  create index if not exists notes_templates_owner on notes_templates(owner, created);
`;

export function init_smartnotes_editor_tables(store: DatabaseSync): void {
  store.exec(SMARTNOTES_EDITOR_DDL);
}

let cachedDb: { cwd: string; store: DatabaseSync } | null = null;

function storeDb(): DatabaseSync {
  const cwd = process.cwd();
  if (cachedDb && cachedDb.cwd === cwd) return cachedDb.store;
  const store = open_db('smartnotes.sqlite');
  store.exec(
    'create table if not exists notes (id text primary key, owner text not null, pdf blob not null, created integer not null); create index if not exists notes_owner on notes(owner, created);',
  );
  init_smartnotes_editor_tables(store);
  cachedDb = { cwd, store };
  return store;
}

const MAX_SNAPSHOTS_PER_DOC = 35;
const MAX_TEMPLATES_PER_OWNER = 60;
const MAX_DOCS_PER_OWNER = 200;

export function buildFootnotesFromGeneration(
  bundle: EvidenceBundle | null | undefined,
  researchSources: readonly notes_source[] = [],
): SmartNotesFootnote[] {
  const footnotes: SmartNotesFootnote[] = [];
  let num = 1;

  if (bundle?.items?.length) {
    for (const item of bundle.items) {
      if (footnotes.length >= 40) break;
      const pageLabel =
        typeof item.chunk.page === 'number' && item.chunk.page > 0
          ? 'p. ' + item.chunk.page
          : item.chunk.label?.trim() || undefined;
      footnotes.push({
        id: makeBlockId('fn'),
        number: num++,
        citationId: item.refId,
        title: item.chunk.filename || 'Notebook source',
        ...(pageLabel ? { pageLabel } : {}),
        sourceId: item.chunk.sourceId,
        excerpt: item.chunk.text.replace(/\s+/g, ' ').trim().slice(0, 360),
      });
    }
  }

  for (const src of researchSources) {
    if (footnotes.length >= 60) break;
    footnotes.push({
      id: makeBlockId('fn'),
      number: num++,
      ...(src.id ? { citationId: src.id } : {}),
      title: src.title || src.domain || 'Web source',
      ...(src.domain ? { pageLabel: src.domain } : {}),
      ...(src.url ? { url: src.url } : {}),
      ...((src.snippet || src.excerpt) ? { excerpt: (src.snippet || src.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 360) } : {}),
    });
  }

  return footnotes;
}

export function saveSmartNotesDocInTx(
  tx: DatabaseSync,
  schema: string,
  owner: string,
  doc: SmartNotesDocument,
  settings: Record<string, unknown> = {},
  snapshotLabel = 'Generated guide',
): void {
  const now = Date.now();
  const normalized: SmartNotesDocument = { ...doc, updatedAt: now };
  const docJson = JSON.stringify(normalized);
  tx.prepare(
    'insert into ' + schema + '.notes_documents (id, owner, title, study_format, doc_json, settings_json, created, updated) ' +
    'values (?, ?, ?, ?, ?, ?, ?, ?) ' +
    'on conflict(id) do update set title = excluded.title, study_format = excluded.study_format, doc_json = excluded.doc_json, settings_json = excluded.settings_json, updated = excluded.updated where owner = excluded.owner',
  ).run(normalized.id, owner, normalized.title, normalized.studyFormat, docJson, JSON.stringify(settings), now, now);

  tx.prepare(
    'insert into ' + schema + '.notes_versions (id, note_id, owner, label, study_format, doc_json, created) values (?, ?, ?, ?, ?, ?, ?)',
  ).run(randomUUID(), normalized.id, owner, snapshotLabel.slice(0, 120), normalized.studyFormat, docJson, now);
}

export function getSmartNotesDocumentMetaMap(
  token: string,
  ids: readonly string[],
): Map<string, { title: string; studyFormat: StudyFormat }> {
  const map = new Map<string, { title: string; studyFormat: StudyFormat }>();
  if (!ids.length) return map;
  const owner = owner_key(token);
  const db = storeDb();
  const placeholders = ids.map(() => '?').join(', ');
  const rows = db
    .prepare('select id, title, study_format from notes_documents where owner = ? and id in (' + placeholders + ')')
    .all(owner, ...ids) as { id: string; title: string; study_format: string }[];
  for (const row of rows) {
    const parsedFmt = study_format_schema.safeParse(row.study_format);
    map.set(row.id, {
      title: row.title,
      studyFormat: parsedFmt.success ? parsedFmt.data : 'standard',
    });
  }
  return map;
}

export function listSmartNotesDocuments(token: string) {
  const owner = owner_key(token);
  const db = storeDb();
  const rows = db
    .prepare(
      'select id, title, study_format, created, updated from notes_documents where owner = ? order by updated desc limit 60',
    )
    .all(owner) as { id: string; title: string; study_format: string; created: number; updated: number }[];
  return rows.map(r => ({
    id: r.id,
    title: r.title,
    studyFormat: study_format_schema.safeParse(r.study_format).data ?? 'standard',
    created: Number(r.created),
    updated: Number(r.updated),
  }));
}

export function getSmartNotesDocument(token: string, id: string): {
  document: SmartNotesDocument;
  snapshots: Omit<SmartNotesSnapshot, 'document'>[];
} | null {
  const owner = owner_key(token);
  const db = storeDb();
  const row = db
    .prepare('select doc_json from notes_documents where id = ? and owner = ?')
    .get(id, owner) as { doc_json?: string } | undefined;
  if (!row?.doc_json) return null;
  let parsedDoc: SmartNotesDocument;
  try {
    parsedDoc = smartnotes_document_schema.parse(JSON.parse(row.doc_json));
  } catch {
    return null;
  }
  return {
    document: parsedDoc,
    snapshots: listSmartNotesSnapshots(token, id),
  };
}

export function upsertSmartNotesDocument(
  token: string,
  rawDoc: unknown,
  options: { snapshotLabel?: string } = {},
): { document: SmartNotesDocument; snapshotId?: string } {
  const owner = owner_key(token);
  const db = storeDb();
  const doc = smartnotes_document_schema.parse(rawDoc);
  const now = Date.now();
  const nextDoc: SmartNotesDocument = { ...doc, updatedAt: now };
  const docJson = JSON.stringify(nextDoc);

  const existing = db
    .prepare('select owner from notes_documents where id = ?')
    .get(nextDoc.id) as { owner?: string } | undefined;
  if (existing && existing.owner !== owner) {
    throw new Error('forbidden document id');
  }
  if (!existing) {
    const countRow = db
      .prepare('select count(*) as total from notes_documents where owner = ?')
      .get(owner) as { total?: number } | undefined;
    if (Number(countRow?.total ?? 0) >= MAX_DOCS_PER_OWNER) {
      // Evict oldest draft that has no saved PDF blob
      db.prepare(
        'delete from notes_documents where owner = ? and id in (' +
        'select d.id from notes_documents d left join notes n on n.id = d.id and n.owner = d.owner ' +
        'where d.owner = ? and n.id is null order by d.updated asc limit 1)',
      ).run(owner, owner);
    }
  }

  db.prepare(
    'insert into notes_documents (id, owner, title, study_format, doc_json, settings_json, created, updated) ' +
    'values (?, ?, ?, ?, ?, ?, ?, ?) ' +
    'on conflict(id) do update set title = excluded.title, study_format = excluded.study_format, doc_json = excluded.doc_json, updated = excluded.updated where owner = excluded.owner',
  ).run(nextDoc.id, owner, nextDoc.title, nextDoc.studyFormat, docJson, '{}', now, now);

  let snapshotId: string | undefined;
  if (options.snapshotLabel?.trim()) {
    snapshotId = createSmartNotesSnapshot(token, nextDoc.id, options.snapshotLabel.trim(), nextDoc)?.id;
  }
  return { document: nextDoc, ...(snapshotId ? { snapshotId } : {}) };
}

export function deleteSmartNotesDocumentOnly(token: string, id: string): boolean {
  const owner = owner_key(token);
  const db = storeDb();
  db.prepare('delete from notes_versions where note_id = ? and owner = ?').run(id, owner);
  const res = db.prepare('delete from notes_documents where id = ? and owner = ?').run(id, owner);
  return Number(res.changes) > 0;
}

export function listSmartNotesSnapshots(
  token: string,
  noteId: string,
): Omit<SmartNotesSnapshot, 'document'>[] {
  const owner = owner_key(token);
  const db = storeDb();
  const rows = db
    .prepare(
      'select id, label, study_format, doc_json, created from notes_versions where owner = ? and note_id = ? order by created desc limit ?',
    )
    .all(owner, noteId, MAX_SNAPSHOTS_PER_DOC) as {
    id: string;
    label: string;
    study_format: string;
    doc_json: string;
    created: number;
  }[];

  const out: Omit<SmartNotesSnapshot, 'document'>[] = [];
  for (const row of rows) {
    try {
      const parsed = smartnotes_document_schema.parse(JSON.parse(row.doc_json));
      const stats = computeDocumentStats(parsed);
      out.push({
        id: row.id,
        label: row.label,
        studyFormat: study_format_schema.safeParse(row.study_format).data ?? parsed.studyFormat,
        createdAt: Number(row.created),
        wordCount: stats.words,
        blockCount: stats.blocks,
      });
    } catch {}
  }
  return out;
}

export function createSmartNotesSnapshot(
  token: string,
  noteId: string,
  label: string,
  overrideDoc?: SmartNotesDocument,
): Omit<SmartNotesSnapshot, 'document'> | null {
  const owner = owner_key(token);
  const db = storeDb();
  let doc = overrideDoc;
  if (!doc) {
    const found = getSmartNotesDocument(token, noteId);
    if (!found) return null;
    doc = found.document;
  }
  const id = randomUUID();
  const now = Date.now();
  const cleanLabel = (label || 'Checkpoint').trim().slice(0, 120) || 'Checkpoint';
  db.prepare(
    'insert into notes_versions (id, note_id, owner, label, study_format, doc_json, created) values (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, noteId, owner, cleanLabel, doc.studyFormat, JSON.stringify(doc), now);

  // Prune older snapshots past MAX_SNAPSHOTS_PER_DOC
  db.prepare(
    'delete from notes_versions where owner = ? and note_id = ? and id not in (' +
    'select id from notes_versions where owner = ? and note_id = ? order by created desc limit ?)',
  ).run(owner, noteId, owner, noteId, MAX_SNAPSHOTS_PER_DOC);

  const stats = computeDocumentStats(doc);
  return {
    id,
    label: cleanLabel,
    studyFormat: doc.studyFormat,
    createdAt: now,
    wordCount: stats.words,
    blockCount: stats.blocks,
  };
}

export function restoreSmartNotesSnapshot(
  token: string,
  noteId: string,
  snapshotId: string,
): SmartNotesDocument | null {
  const owner = owner_key(token);
  const db = storeDb();
  const snapRow = db
    .prepare('select doc_json from notes_versions where id = ? and note_id = ? and owner = ?')
    .get(snapshotId, noteId, owner) as { doc_json?: string } | undefined;
  if (!snapRow?.doc_json) return null;

  let restored: SmartNotesDocument;
  try {
    restored = smartnotes_document_schema.parse(JSON.parse(snapRow.doc_json));
  } catch {
    return null;
  }

  // Save a safety snapshot of current document before overwriting
  createSmartNotesSnapshot(token, noteId, 'Auto-backup before restore');

  const updated = { ...restored, id: noteId, updatedAt: Date.now() };
  db.prepare(
    'update notes_documents set title = ?, study_format = ?, doc_json = ?, updated = ? where id = ? and owner = ?',
  ).run(updated.title, updated.studyFormat, JSON.stringify(updated), updated.updatedAt, noteId, owner);
  return updated;
}

export function deleteSmartNotesSnapshot(token: string, noteId: string, snapshotId: string): boolean {
  const owner = owner_key(token);
  const db = storeDb();
  const res = db
    .prepare('delete from notes_versions where id = ? and note_id = ? and owner = ?')
    .run(snapshotId, noteId, owner);
  return Number(res.changes) > 0;
}

export function listSmartNotesTemplates(token: string): SmartNotesTemplate[] {
  const owner = owner_key(token);
  const db = storeDb();
  const rows = db
    .prepare('select template_json from notes_templates where owner = ? order by created desc limit ?')
    .all(owner, MAX_TEMPLATES_PER_OWNER) as { template_json: string }[];
  const custom: SmartNotesTemplate[] = [];
  for (const row of rows) {
    try {
      custom.push({ ...smartnotes_template_schema.parse(JSON.parse(row.template_json)), builtin: false });
    } catch {}
  }
  return [...BUILTIN_SMARTNOTES_TEMPLATES, ...custom];
}

export function saveSmartNotesTemplate(token: string, rawTemplate: unknown): SmartNotesTemplate {
  const owner = owner_key(token);
  const db = storeDb();
  const parsed = smartnotes_template_schema.parse(rawTemplate);
  const id = parsed.builtin || parsed.id.startsWith('tpl_standard') || parsed.id.startsWith('tpl_cheat') || parsed.id.startsWith('tpl_formula') || parsed.id.startsWith('tpl_cornell') || parsed.id.startsWith('tpl_handwritten')
    ? makeBlockId('utpl')
    : parsed.id;
  const now = Date.now();
  const saved: SmartNotesTemplate = { ...parsed, id, builtin: false, createdAt: now };

  const countRow = db
    .prepare('select count(*) as total from notes_templates where owner = ?')
    .get(owner) as { total?: number } | undefined;
  if (Number(countRow?.total ?? 0) >= MAX_TEMPLATES_PER_OWNER) {
    db.prepare(
      'delete from notes_templates where owner = ? and id in (select id from notes_templates where owner = ? order by created asc limit 1)',
    ).run(owner, owner);
  }

  db.prepare(
    'insert into notes_templates (id, owner, name, description, study_format, template_json, created) ' +
    'values (?, ?, ?, ?, ?, ?, ?) ' +
    'on conflict(id) do update set name = excluded.name, description = excluded.description, study_format = excluded.study_format, template_json = excluded.template_json where owner = excluded.owner',
  ).run(saved.id, owner, saved.name, saved.description, saved.studyFormat, JSON.stringify(saved), now);
  return saved;
}

export function deleteSmartNotesTemplate(token: string, id: string): boolean {
  const owner = owner_key(token);
  const db = storeDb();
  const res = db.prepare('delete from notes_templates where id = ? and owner = ?').run(id, owner);
  return Number(res.changes) > 0;
}

export const export_request_schema = z.object({
  document: smartnotes_document_schema,
  format: z.enum(['pdf', 'md', 'html', 'docx']),
  style: z.string().max(100).optional(),
  theme: z.enum(['auto', 'ocean', 'forest', 'sunset', 'violet', 'graphite']).optional(),
  appearance: z
    .object({
      surface: z.enum(['white', 'mild-dark', 'dark']).optional(),
      design: z.enum(['liquid-glass', 'nothing', 'material']).optional(),
      accent: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
    })
    .strict()
    .optional(),
}).strict();

export type ExportArtifactResult = {
  bytes: Uint8Array;
  contentType: string;
  filename: string;
};

export async function renderExportFromDocument(
  doc: SmartNotesDocument,
  format: 'pdf' | 'md' | 'html' | 'docx',
  options: {
    style?: string;
    theme?: 'auto' | theme_name;
    appearance?: notes_appearance;
  } = {},
): Promise<ExportArtifactResult> {
  const baseName = slugifyFilename(doc.title, 'smartnotes');

  if (format === 'md') {
    const md = renderSmartNotesMarkdown(doc);
    return {
      bytes: new TextEncoder().encode(md),
      contentType: 'text/markdown; charset=utf-8',
      filename: baseName + '.md',
    };
  }

  if (format === 'html') {
    const html = renderSmartNotesStandaloneHtml(doc, {
      surface: options.appearance?.surface,
      accent: options.appearance?.accent,
    });
    return {
      bytes: new TextEncoder().encode(html),
      contentType: 'text/html; charset=utf-8',
      filename: baseName + '.html',
    };
  }

  if (format === 'docx') {
    const docx = await renderSmartNotesDocx(doc);
    return {
      bytes: docx,
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      filename: baseName + '.docx',
    };
  }

  // format === 'pdf'
  const projectedNote = editorDocumentToNotes(doc, { forPdf: true });
  const defaultStyle =
    options.style
      ? resolve_notes_style(options.style) ?? undefined
      : doc.studyFormat === 'handwritten'
        ? 'light-field-guide'
        : doc.studyFormat === 'cheat-sheet'
          ? 'editorial-compact'
          : undefined;

  const pdfSources: notes_source[] = doc.footnotes.map(fn => ({
    id: fn.citationId || String(fn.number),
    title: sanitizeForPdfOpsans(fn.title + (fn.pageLabel ? ' (' + fn.pageLabel + ')' : '')),
    url: sanitizeForPdfOpsans(fn.url || ('Source #' + fn.number)),
    ...(fn.excerpt ? { snippet: sanitizeForPdfOpsans(fn.excerpt) } : {}),
  }));

  const renderOptions = {
    theme: options.theme,
    style: defaultStyle,
    appearance: options.appearance,
    sources: pdfSources,
    preserveBody: true,
  };

  let pdfBytes: Uint8Array;
  try {
    pdfBytes = await render_smartnotes_pdf(projectedNote, renderOptions);
  } catch {
    pdfBytes = await render_notes(projectedNote, renderOptions);
  }

  return {
    bytes: pdfBytes,
    contentType: 'application/pdf',
    filename: baseName + '.pdf',
  };
}
