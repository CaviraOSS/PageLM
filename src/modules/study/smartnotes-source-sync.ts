import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { assert_owner } from '../workspace/db.ts';
import { WorkspaceError, is_uuid } from '../workspace/contracts.ts';
import { clean_ws, jaccard, sentence_split, token_set, truncate_text } from '../studios-suite/content.ts';
import { source_snapshot_for_sync } from '../studios-suite/provenance.ts';
import { clamp_number, owner_of, safe_parse_json, with_suite_db } from '../studios-suite/store.ts';
import { makeBlockId, smartnotes_block_schema, type SmartNotesBlock, type SmartNotesDocument } from './smartnotes-blocks.ts';
import { getSmartNotesDocument, upsertSmartNotesDocument } from './smartnotes-store.ts';

export type sync_source_baseline = { revision: number; filename: string; contentKey: string; text: string; capturedAt: number };

export type sync_baseline = {
  version: 1;
  noteId: string;
  sources: Record<string, sync_source_baseline>;
  updatedAt: number;
};

export type sync_change = {
  id: string;
  blockId: string | null;
  afterBlockId: string | null;
  blockIndex: number | null;
  blockType: string;
  kind: 'update' | 'insert';
  title: string;
  currentBlock: SmartNotesBlock | null;
  proposedBlock: SmartNotesBlock;
  reason: string;
  sourceId: string;
  sourceFilename: string;
  fromRevision: number | null;
  toRevision: number;
  excerpt: string;
  diffPreview: { before: string; after: string; added: string };
  resolution?: 'accepted' | 'rejected';
};

export type sync_source_report = {
  sourceId: string;
  filename: string;
  fromRevision: number | null;
  toRevision: number;
  changed: boolean;
  addedChars: number;
  newExcerpts: string[];
  summary: string;
};

export type sync_proposal = {
  id: string;
  noteId: string;
  noteTitle: string;
  status: 'pending' | 'resolved' | 'superseded';
  createdAt: number;
  updatedAt: number;
  summary: string;
  sources: sync_source_report[];
  changes: sync_change[];
  baselineNext: Record<string, sync_source_baseline>;
};

export type source_update_state = {
  status: 'up_to_date' | 'updates_available' | 'baseline_created' | 'no_linked_sources';
  noteId: string;
  noteTitle: string;
  checkedAt: number;
  sources: sync_source_report[];
  proposal: sync_proposal | null;
  message: string;
};

const MAX_SOURCES = 8;
const MAX_BASELINE_TEXT = 14000;
const MAX_EXCERPTS_PER_SOURCE = 5;

const read_baseline = (owner: string, noteId: string): sync_baseline | null => with_suite_db(db => {
  const row = db.prepare('select baseline_json from smartnotes_sync where owner = ? and note_id = ?').get(owner, noteId);
  if (!row) return null;
  const parsed = safe_parse_json<sync_baseline | null>(row.baseline_json, null);
  if (!parsed || typeof parsed !== 'object' || !parsed.sources) return null;
  return parsed;
});

const write_baseline = (owner: string, noteId: string, baseline: sync_baseline): void => {
  const now = Date.now();
  with_suite_db(db => {
    db.prepare(
      `insert into smartnotes_sync (note_id, owner, baseline_json, created, updated) values (?, ?, ?, ?, ?)
       on conflict(note_id, owner) do update set baseline_json = excluded.baseline_json, updated = excluded.updated`
    ).run(noteId, owner, JSON.stringify(baseline), now, now);
  });
};

const baseline_source = (snapshot: NonNullable<ReturnType<typeof source_snapshot_for_sync>>, now: number): sync_source_baseline => ({
  revision: snapshot.revision,
  filename: snapshot.filename,
  contentKey: snapshot.contentKey,
  text: snapshot.text.slice(0, MAX_BASELINE_TEXT),
  capturedAt: now,
});

const linked_source_ids = (doc: SmartNotesDocument, baseline: sync_baseline | null, explicit?: readonly string[]): string[] => {
  const ids: string[] = [];
  const add = (id: unknown) => {
    if (typeof id !== 'string' || !is_uuid(id) || ids.includes(id) || ids.length >= MAX_SOURCES) return;
    ids.push(id);
  };
  for (const id of explicit ?? []) add(id);
  for (const footnote of doc.footnotes) add(footnote.sourceId);
  if (!ids.length && baseline) for (const id of Object.keys(baseline.sources)) add(id);
  return ids;
};

const block_text = (block: unknown): string => {
  const parts: string[] = [];
  const walk = (value: unknown, depth: number): void => {
    if (depth > 6 || value === null || value === undefined) return;
    if (typeof value === 'string') { parts.push(value); return; }
    if (Array.isArray(value)) { for (const item of value) walk(item, depth + 1); return; }
    if (typeof value === 'object') {
      for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
        if (key === 'id' || key === 'type' || key === 'tone' || key === 'style' || key === 'language' || key === 'url' || key === 'sourceId') continue;
        walk(entry, depth + 1);
      }
    }
  };
  walk(block, 0);
  return clean_ws(parts.filter(Boolean).join(' '));
};

const summarize_block = (block: unknown): string => {
  const text = block_text(block);
  if (text) return truncate_text(text, 84);
  const type = typeof block === 'object' && block && 'type' in block ? String((block as { type?: unknown }).type) : 'block';
  return `${type} block`;
};

const stable_json = (value: unknown): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable_json).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort((a, b) => a[0].localeCompare(b[0]));
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stable_json(entry)}`).join(',')}}`;
};

const new_excerpts_since = (oldText: string, newText: string): string[] => {
  const oldSentences = sentence_split(oldText);
  const oldTokens = oldSentences.map(sentence => token_set(sentence));
  const fresh: string[] = [];
  for (const sentence of sentence_split(newText)) {
    if (sentence.length < 24) continue;
    const tokens = token_set(sentence);
    if (!tokens.size) continue;
    const repeated = oldTokens.some(previous => jaccard(previous, tokens) >= 0.7);
    if (repeated) continue;
    if (fresh.some(existing => jaccard(token_set(existing), tokens) >= 0.65)) continue;
    fresh.push(truncate_text(clean_ws(sentence), 420));
    if (fresh.length >= MAX_EXCERPTS_PER_SOURCE) break;
  }
  return fresh;
};

const update_line = (filename: string, revision: number, excerpt: string): string =>
  `Source update (${filename}, revision ${revision}): ${excerpt}`;

const build_proposed_block = (
  block: SmartNotesBlock,
  blockIndex: number,
  filename: string,
  fromRevision: number | null,
  toRevision: number,
  excerpt: string,
): { kind: 'update' | 'insert'; proposedBlock: SmartNotesBlock; afterBlockId: string | null; reason: string } => {
  const addition = update_line(filename, toRevision, exact_excerpt(block, excerpt));
  const append_to = (text: string, max: number): string | null => {
    const next = `${text.trimEnd()}${text.trim() ? '\n\n' : ''}${addition}`;
    return next.length <= max ? next : next.slice(0, max);
  };
  switch (block.type) {
    case 'paragraph': {
      const text = append_to(block.text ?? '', 6000);
      if (text && !block.text.includes(exact_excerpt(block, excerpt))) {
        return { kind: 'update', proposedBlock: { ...block, text }, afterBlockId: null, reason: `New passage in ${filename} (revision ${fromRevision ?? '—'} → ${toRevision}) relates to this paragraph.` };
      }
      break;
    }
    case 'callout': {
      const text = append_to(block.text ?? '', 3500);
      if (text && !block.text.includes(exact_excerpt(block, excerpt))) {
        return { kind: 'update', proposedBlock: { ...block, text }, afterBlockId: null, reason: `New passage in ${filename} (revision ${fromRevision ?? '—'} → ${toRevision}) relates to this callout.` };
      }
      break;
    }
    case 'collapsible': {
      const body = append_to(block.body ?? '', 6000);
      if (body && !block.body.includes(exact_excerpt(block, excerpt))) {
        return { kind: 'update', proposedBlock: { ...block, body }, afterBlockId: null, reason: `New passage in ${filename} (revision ${fromRevision ?? '—'} → ${toRevision}) relates to this section.` };
      }
      break;
    }
    case 'list': {
      if (block.items.length < 40 && !block.items.some(item => item.text.includes(exact_excerpt(block, excerpt)))) {
        const line = addition.length <= 1200 ? addition : addition.slice(0, 1200);
        return {
          kind: 'update',
          proposedBlock: { ...block, items: [...block.items, { id: makeBlockId('li'), text: line }] },
          afterBlockId: null,
          reason: `New passage in ${filename} (revision ${fromRevision ?? '—'} → ${toRevision}) adds a point to this list.`,
        };
      }
      break;
    }
    default: break;
  }
  void blockIndex;
  const callout = smartnotes_block_schema.parse({
    id: makeBlockId('src'),
    type: 'callout',
    tone: 'idea',
    label: truncate_text(`Source update — ${filename}`, 110),
    text: truncate_text(`Revision ${fromRevision ?? '—'} → ${toRevision}. ${excerpt}`, 3400),
  } satisfies SmartNotesBlock);
  return {
    kind: 'insert',
    proposedBlock: callout,
    afterBlockId: block.id,
    reason: `New source passage from ${filename} (revision ${fromRevision ?? '—'} → ${toRevision}); inserted as a reviewable note after "${summarize_block(block)}".`,
  };
};

const exact_excerpt = (block: SmartNotesBlock, excerpt: string): string => {
  const text = block_text(block);
  // Keep inserted excerpts concise and non-redundant with the block.
  const clipped = truncate_text(excerpt, text.length > 200 ? 360 : 520);
  return clipped;
};

const excerpt_tokens = (excerpt: string): Set<string> => token_set(excerpt);

const footnote_source_markers = (doc: SmartNotesDocument): Map<string, { numbers: number[]; citationIds: string[] }> => {
  const map = new Map<string, { numbers: number[]; citationIds: string[] }>();
  for (const footnote of doc.footnotes) {
    if (!footnote.sourceId) continue;
    const entry = map.get(footnote.sourceId) ?? { numbers: [], citationIds: [] };
    entry.numbers.push(footnote.number);
    if (footnote.citationId) entry.citationIds.push(footnote.citationId);
    map.set(footnote.sourceId, entry);
  }
  return map;
};

const block_references_source = (text: string, markers: { numbers: number[]; citationIds: string[] } | undefined): boolean => {
  if (!markers) return false;
  for (const number of markers.numbers) if (new RegExp(`\\[${number}\\]|\\[\\^${number}\\]`).test(text)) return true;
  for (const citationId of markers.citationIds) if (citationId && text.includes(citationId)) return true;
  return false;
};

const build_proposal = (
  doc: SmartNotesDocument,
  baseline: sync_baseline | null,
  snapshots: { sourceId: string; snapshot: NonNullable<ReturnType<typeof source_snapshot_for_sync>> }[],
  noteId: string,
): { proposal: sync_proposal | null; sources: sync_source_report[]; baselineUpdated?: sync_baseline } => {
  const now = Date.now();
  const markers = footnote_source_markers(doc);
  const changes: sync_change[] = [];
  const reports: sync_source_report[] = [];
  const baselineNext: Record<string, sync_source_baseline> = { ...(baseline?.sources ?? {}) };
  let baselineChanged = false;
  for (const { sourceId, snapshot } of snapshots) {
    const previous = baseline?.sources[sourceId] ?? null;
    const next = baseline_source(snapshot, now);
    baselineNext[sourceId] = next;
    baselineChanged = true;
    const previousRevision = previous?.revision ?? null;
    const changed = !previous || previous.revision !== snapshot.revision || previous.contentKey !== snapshot.contentKey;
    const fresh = changed ? new_excerpts_since(previous?.text ?? '', snapshot.text) : [];
    const report: sync_source_report = {
      sourceId,
      filename: snapshot.filename,
      fromRevision: previousRevision,
      toRevision: snapshot.revision,
      changed,
      addedChars: changed ? Math.max(0, snapshot.text.length - (previous?.text.length ?? 0)) : 0,
      newExcerpts: fresh,
      summary: !previous
        ? `Now tracking ${snapshot.filename} at revision ${snapshot.revision}.`
        : changed
          ? `${snapshot.filename} advanced from revision ${previous.revision} to ${snapshot.revision} (${fresh.length} new passage${fresh.length === 1 ? '' : 's'} detected).`
          : `${snapshot.filename} is up to date at revision ${snapshot.revision}.`,
    };
    reports.push(report);
    if (!changed) continue;
    const changedExcerpts = fresh.length
      ? fresh
      : [truncate_text(clean_ws(snapshot.text.slice(0, 700)), 420)].filter(Boolean);
    const matchedBlockIds = new Set<string>();
    const blocks = doc.blocks;
    for (const excerpt of changedExcerpts) {
      const tokens = excerpt_tokens(excerpt);
      const ranked: { index: number; block: SmartNotesBlock; score: number }[] = [];
      blocks.forEach((block, index) => {
        const text = block_text(block);
        const blockTokens = token_set(text);
        const overlap = jaccard(tokens, blockTokens) + (block_references_source(text, markers.get(sourceId)) ? 0.25 : 0);
        if (overlap >= 0.16) ranked.push({ index, block, score: overlap });
      });
      ranked.sort((a, b) => b.score - a.score);
      const targets = ranked.slice(0, 2);
      for (const target of targets) {
        if (matchedBlockIds.has(target.block.id)) continue;
        if (blocks.some(block => block_text(block).includes(excerpt.slice(0, 60)))) continue;
        const built = build_proposed_block(target.block, target.index, snapshot.filename, previous?.revision ?? null, snapshot.revision, excerpt);
        if (!built.proposedBlock) continue;
        try { smartnotes_block_schema.parse(built.proposedBlock); } catch { continue; }
        matchedBlockIds.add(target.block.id);
        const before = block_text(target.block);
        const after = block_text(built.proposedBlock);
        changes.push({
          id: randomUUID(),
          blockId: built.kind === 'insert' && !built.afterBlockId ? null : target.block.id,
          afterBlockId: built.afterBlockId,
          blockIndex: target.index,
          blockType: target.block.type,
          kind: built.kind,
          title: summarize_block(target.block),
          currentBlock: target.block,
          proposedBlock: built.proposedBlock,
          reason: built.reason,
          sourceId,
          sourceFilename: snapshot.filename,
          fromRevision: previous?.revision ?? null,
          toRevision: snapshot.revision,
          excerpt,
          diffPreview: { before: truncate_text(before, 280), after: truncate_text(after, 280), added: excerpt },
        });
      }
    }
    if (!changes.some(change => change.sourceId === sourceId)) {
      const excerpt = changedExcerpts[0] ?? truncate_text(clean_ws(snapshot.text), 420);
      if (!excerpt) continue;
      const proposedBlock = smartnotes_block_schema.parse({
        id: makeBlockId('src'),
        type: 'callout',
        tone: 'tip',
        label: truncate_text(`Source update — ${snapshot.filename}`, 110),
        text: truncate_text(`Revision ${previous?.revision ?? '—'} → ${snapshot.revision}. ${excerpt}`, 3400),
      } satisfies SmartNotesBlock);
      const anchor = blocks[blocks.length - 1] ?? null;
      changes.push({
        id: randomUUID(),
        blockId: null,
        afterBlockId: anchor?.id ?? null,
        blockIndex: anchor ? blocks.length - 1 : null,
        blockType: 'callout',
        kind: 'insert',
        title: `Append source update from ${snapshot.filename}`,
        currentBlock: null,
        proposedBlock,
        reason: `Source ${snapshot.filename} advanced from revision ${previous?.revision ?? '—'} to ${snapshot.revision}; no existing block matched closely, so a reviewable callout can be inserted at the end.`,
        sourceId,
        sourceFilename: snapshot.filename,
        fromRevision: previous?.revision ?? null,
        toRevision: snapshot.revision,
        excerpt,
        diffPreview: { before: '', after: truncate_text(block_text(proposedBlock), 280), added: excerpt },
      });
    }
  }
  const changedSources = reports.filter(report => report.changed);
  if (!changedSources.length) {
    return { proposal: null, sources: reports, ...(baselineChanged && baselineNext ? { baselineUpdated: { version: 1, noteId, sources: baselineNext, updatedAt: now } } : {}) };
  }
  const proposal: sync_proposal = {
    id: randomUUID(),
    noteId,
    noteTitle: doc.title,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
    summary: `${changedSources.length} linked source${changedSources.length === 1 ? '' : 's'} changed since the last sync. ${changes.length} reviewable block change${changes.length === 1 ? '' : 's'} proposed — accept or reject each one; nothing is overwritten until you accept.`,
    sources: reports,
    changes,
    baselineNext,
  };
  return { proposal, sources: reports };
};

export const check_smartnotes_source_updates = (token: string, raw: unknown): source_update_state => {
  const owner = owner_of(token);
  const parsed = z_input.safeParse(raw);
  if (!parsed.success) throw new WorkspaceError('bad_request', 'invalid source sync request');
  const { noteId, sourceIds } = parsed.data;
  const found = getSmartNotesDocument(token, noteId);
  if (!found) throw new WorkspaceError('not_found', 'SmartNotes document not found');
  const doc = found.document;
  const baseline = read_baseline(owner, noteId);
  const sourceIdList = linked_source_ids(doc, baseline, sourceIds);
  if (!sourceIdList.length) {
    if (baseline) {
      return {
        status: 'no_linked_sources', noteId, noteTitle: doc.title, checkedAt: Date.now(), sources: [], proposal: null,
        message: 'This SmartNotes document has no linked sources. Use source-scoped generation or attach a source footnote to enable update tracking.',
      };
    }
    return {
      status: 'no_linked_sources', noteId, noteTitle: doc.title, checkedAt: Date.now(), sources: [], proposal: null,
      message: 'This SmartNotes document has no linked sources. Include sources when generating notes to track their revisions.',
    };
  }
  const snapshots: { sourceId: string; snapshot: NonNullable<ReturnType<typeof source_snapshot_for_sync>> }[] = [];
  for (const sourceId of sourceIdList) {
    const snapshot = source_snapshot_for_sync(owner, sourceId);
    if (!snapshot) continue;
    snapshots.push({ sourceId, snapshot });
  }
  if (!snapshots.length) {
    return {
      status: 'no_linked_sources', noteId, noteTitle: doc.title, checkedAt: Date.now(), sources: [], proposal: null,
      message: 'The linked sources are no longer available in your library.',
    };
  }
  if (!baseline) {
    const now = Date.now();
    const next: sync_baseline = {
      version: 1,
      noteId,
      sources: Object.fromEntries(snapshots.map(({ sourceId, snapshot }) => [sourceId, baseline_source(snapshot, now)])),
      updatedAt: now,
    };
    write_baseline(owner, noteId, next);
    const sources: sync_source_report[] = snapshots.map(({ sourceId, snapshot }) => ({
      sourceId, filename: snapshot.filename, fromRevision: null, toRevision: snapshot.revision, changed: false,
      addedChars: 0, newExcerpts: [], summary: `Baseline captured for ${snapshot.filename} at revision ${snapshot.revision}.`,
    }));
    return {
      status: 'baseline_created', noteId, noteTitle: doc.title, checkedAt: now, sources, proposal: null,
      message: `Captured the current revision of ${snapshots.length} linked source${snapshots.length === 1 ? '' : 's'}. Future source revisions will produce reviewable update proposals.`,
    };
  }
  const built = build_proposal(doc, baseline, snapshots, noteId);
  if (!built.proposal) {
    if (built.baselineUpdated) write_baseline(owner, noteId, built.baselineUpdated);
    return {
      status: 'up_to_date', noteId, noteTitle: doc.title, checkedAt: Date.now(), sources: built.sources, proposal: null,
      message: 'All linked sources match the revision this document was synced against.',
    };
  }
  with_suite_db(db => {
    db.prepare("update smartnotes_sync_proposals set status = 'superseded', updated = ? where owner = ? and note_id = ? and status = 'pending'")
      .run(built.proposal!.createdAt, owner, noteId);
    db.prepare('insert into smartnotes_sync_proposals (id, note_id, owner, status, proposal_json, created, updated) values (?, ?, ?, ?, ?, ?, ?)')
      .run(built.proposal!.id, noteId, owner, 'pending', JSON.stringify(built.proposal), built.proposal!.createdAt, built.proposal!.updatedAt);
  });
  return {
    status: 'updates_available', noteId, noteTitle: doc.title, checkedAt: Date.now(), sources: built.sources,
    proposal: built.proposal,
    message: built.proposal.summary,
  };
};

export const get_source_sync_state = (token: string, noteIdRaw: string | null) => {
  const owner = owner_of(token);
  const noteId = (noteIdRaw ?? '').trim();
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(noteId)) throw new WorkspaceError('bad_request', 'invalid note id');
  const found = getSmartNotesDocument(token, noteId);
  if (!found) throw new WorkspaceError('not_found', 'SmartNotes document not found');
  const baseline = read_baseline(owner, noteId);
  const proposals = with_suite_db(db => db.prepare(
    'select proposal_json from smartnotes_sync_proposals where owner = ? and note_id = ? order by created desc, id desc limit 8'
  ).all(owner, noteId).map(row => safe_parse_json<sync_proposal | null>(row.proposal_json, null)).filter((item): item is sync_proposal => !!item));
  const linkedIds = linked_source_ids(found.document, baseline);
  const tracked = linkedIds.map(sourceId => {
    const entry = baseline?.sources[sourceId];
    const current = source_snapshot_for_sync(owner, sourceId);
    return {
      sourceId,
      filename: current?.filename ?? entry?.filename ?? 'Source',
      trackedRevision: entry?.revision ?? null,
      currentRevision: current?.revision ?? null,
      pending: current ? (!entry || entry.revision !== current.revision || entry.contentKey !== current.contentKey) : false,
      available: !!current,
    };
  });
  return {
    noteId,
    noteTitle: found.document.title,
    linkedSources: tracked,
    proposals,
    pendingProposal: proposals.find(proposal => proposal.status === 'pending') ?? null,
    baselineUpdatedAt: baseline?.updatedAt ?? null,
  };
};

const load_pending_proposal = (owner: string, noteId: string, proposalId: string): sync_proposal => {
  if (!/^[a-f0-9-]{36}$/i.test(proposalId)) throw new WorkspaceError('not_found', 'source update proposal not found');
  const row = with_suite_db(db => db.prepare(
    'select status, proposal_json from smartnotes_sync_proposals where owner = ? and note_id = ? and id = ?'
  ).get(owner, noteId, proposalId));
  if (!row) throw new WorkspaceError('not_found', 'source update proposal not found');
  const proposal = safe_parse_json<sync_proposal | null>(row.proposal_json, null);
  if (!proposal) throw new WorkspaceError('not_found', 'source update proposal not found');
  if (String(row.status) !== 'pending' || proposal.status !== 'pending') throw new WorkspaceError('conflict', 'this source update proposal has already been resolved');
  return proposal;
};

const update_proposal = (owner: string, proposal: sync_proposal): sync_proposal => {
  const pending = proposal.changes.some(change => !change.resolution);
  const status: sync_proposal['status'] = pending ? 'pending' : 'resolved';
  const updated: sync_proposal = { ...proposal, status, updatedAt: Date.now() };
  with_suite_db(db => {
    db.prepare('update smartnotes_sync_proposals set status = ?, proposal_json = ?, updated = ? where owner = ? and id = ?')
      .run(status, JSON.stringify(updated), updated.updatedAt, owner, updated.id);
  });
  if (!pending) {
    const baseline: sync_baseline = {
      version: 1,
      noteId: updated.noteId,
      sources: updated.baselineNext,
      updatedAt: updated.updatedAt,
    };
    write_baseline(owner, updated.noteId, baseline);
  }
  return updated;
};

export const accept_source_sync_changes = (
  token: string,
  raw: unknown,
): { document: SmartNotesDocument; proposal: sync_proposal; applied: string[]; conflicts: { id: string; message: string }[] } => {
  const owner = owner_of(token);
  const parsed = z_decide.safeParse({ ...(raw as Record<string, unknown>), action: 'accept' });
  if (!parsed.success) throw new WorkspaceError('bad_request', 'invalid accept request');
  const { noteId, proposalId, changeIds } = parsed.data;
  const found = getSmartNotesDocument(token, noteId);
  if (!found) throw new WorkspaceError('not_found', 'SmartNotes document not found');
  const proposal = load_pending_proposal(owner, noteId, proposalId);
  const targetIds = [...new Set(changeIds)];
  if (!targetIds.length) throw new WorkspaceError('bad_request', 'select at least one change to accept');
  for (const id of targetIds) {
    if (!proposal.changes.some(change => change.id === id)) throw new WorkspaceError('bad_request', 'unknown change id in proposal');
  }
  const doc: SmartNotesDocument = JSON.parse(JSON.stringify(found.document)) as SmartNotesDocument;
  let blocks = doc.blocks;
  const applied: string[] = [];
  const conflicts: { id: string; message: string }[] = [];
  for (const change of proposal.changes) {
    if (change.resolution) continue;
    if (!targetIds.includes(change.id)) continue;
    if (change.kind === 'update') {
      const index = blocks.findIndex(block => block.id === change.blockId);
      if (index < 0) { conflicts.push({ id: change.id, message: 'Target block was deleted after the proposal was created.' }); continue; }
      if (stable_json(blocks[index]) !== stable_json(change.currentBlock)) {
        conflicts.push({ id: change.id, message: 'Target block was edited after the proposal was created; it was left untouched to preserve your edits. Re-run the check for a fresh suggestion.' });
        continue;
      }
      try { smartnotes_block_schema.parse(change.proposedBlock); } catch { conflicts.push({ id: change.id, message: 'Proposed block failed validation.' }); continue; }
      blocks = blocks.map((block, blockIndex) => blockIndex === index ? change.proposedBlock : block);
      applied.push(change.id);
    } else {
      if (blocks.some(block => block.id === change.proposedBlock.id)) { conflicts.push({ id: change.id, message: 'Suggested block id already exists in the document.' }); continue; }
      if (blocks.length >= 250) { conflicts.push({ id: change.id, message: 'Document reached the 250-block limit.' }); continue; }
      let insertAt = blocks.length;
      if (change.afterBlockId) {
        const index = blocks.findIndex(block => block.id === change.afterBlockId);
        if (index < 0) { conflicts.push({ id: change.id, message: 'Anchor block was removed after the proposal was created; it was not inserted.' }); continue; }
        insertAt = index + 1;
      }
      try { smartnotes_block_schema.parse(change.proposedBlock); } catch { conflicts.push({ id: change.id, message: 'Proposed block failed validation.' }); continue; }
      blocks = [...blocks.slice(0, insertAt), change.proposedBlock, ...blocks.slice(insertAt)];
      applied.push(change.id);
    }
  }
  let saved = found.document;
  if (applied.length) {
    doc.blocks = blocks;
    doc.updatedAt = Date.now();
    try {
      const result = upsertSmartNotesDocument(token, doc, { snapshotLabel: 'Source sync applied' });
      saved = result.document;
    } catch {
      throw new WorkspaceError('bad_request', 'updated document failed validation');
    }
  }
  const nextProposal: sync_proposal = {
    ...proposal,
    changes: proposal.changes.map(change => applied.includes(change.id) ? { ...change, resolution: 'accepted' as const } : change),
  };
  const updated = update_proposal(owner, nextProposal);
  return { document: saved, proposal: updated, applied, conflicts };
};

export const reject_source_sync_changes = (token: string, raw: unknown): sync_proposal => {
  const owner = owner_of(token);
  const parsed = z_decide.safeParse({ ...(raw as Record<string, unknown>), action: 'reject' });
  if (!parsed.success) throw new WorkspaceError('bad_request', 'invalid reject request');
  const { noteId, proposalId, changeIds } = parsed.data;
  const proposal = load_pending_proposal(owner, noteId, proposalId);
  const targetIds = [...new Set(changeIds)];
  if (!targetIds.length) throw new WorkspaceError('bad_request', 'select at least one change to reject');
  for (const id of targetIds) {
    if (!proposal.changes.some(change => change.id === id)) throw new WorkspaceError('bad_request', 'unknown change id in proposal');
  }
  const nextProposal: sync_proposal = {
    ...proposal,
    changes: proposal.changes.map(change => !change.resolution && targetIds.includes(change.id) ? { ...change, resolution: 'rejected' as const } : change),
  };
  return update_proposal(owner, nextProposal);
};

export const reset_source_sync_baseline = (token: string, raw: unknown): { noteId: string; tracked: number; updatedAt: number } => {
  const owner = owner_of(token);
  const parsed = z_reset.safeParse(raw);
  if (!parsed.success) throw new WorkspaceError('bad_request', 'invalid baseline request');
  const found = getSmartNotesDocument(token, parsed.data.noteId);
  if (!found) throw new WorkspaceError('not_found', 'SmartNotes document not found');
  const baseline = read_baseline(owner, parsed.data.noteId);
  const ids = linked_source_ids(found.document, baseline, parsed.data.sourceIds);
  const now = Date.now();
  const sources: Record<string, sync_source_baseline> = {};
  for (const sourceId of ids) {
    const snapshot = source_snapshot_for_sync(owner, sourceId);
    if (snapshot) sources[sourceId] = baseline_source(snapshot, now);
  }
  write_baseline(owner, parsed.data.noteId, { version: 1, noteId: parsed.data.noteId, sources, updatedAt: now });
  with_suite_db(db => {
    db.prepare("update smartnotes_sync_proposals set status = 'superseded', updated = ? where owner = ? and note_id = ? and status = 'pending'")
      .run(now, owner, parsed.data.noteId);
  });
  return { noteId: parsed.data.noteId, tracked: Object.keys(sources).length, updatedAt: now };
};

const z_input = z.object({
  noteId: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/),
  sourceIds: z.array(z.uuid()).max(MAX_SOURCES).optional(),
}).strict();

const z_decide = z.object({
  action: z.enum(['accept', 'reject']),
  noteId: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/),
  proposalId: z.uuid(),
  changeIds: z.array(z.uuid()).min(1).max(40),
}).strict();

const z_reset = z.object({
  action: z.literal('baseline'),
  noteId: z.string().trim().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/),
  sourceIds: z.array(z.uuid()).max(MAX_SOURCES).optional(),
}).strict();

void clamp_number;
