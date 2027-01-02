import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import JSZip from 'jszip';
import { WebSocket } from 'ws';

import { open_workspace_db } from '../dist/modules/db/workspace-schema.js';
import { owner_key } from '../dist/modules/db/sqlite.js';
import {
  attach_source_to_chat_in_tx,
  ensure_default_notebook_in_tx,
  link_chat_to_notebook_in_tx,
  link_source_to_notebook_in_tx,
  with_workspace_tx,
} from '../dist/modules/workspace/db.js';
import {
  CHUNKER_VERSION,
  chunk_segment,
  chunk_segments,
  citation_link_for,
  create_chat_upload_source_in_tx,
  ensure_legacy_chat_sources_in_tx,
  extractDetailed,
  extractTextFallback,
  hydrate_citations,
  load_chunks_for_sources,
  materialize_source_segments_in_tx,
  rank_chunks_lexical,
  rank_chunks_semantic,
  resolve_citation_refs,
  resolve_source_evidence,
  select_evidence_for_sources,
  verify_stored_citations_before_commit_in_tx,
} from '../dist/modules/workspace/evidence.js';
import { answer_schema, resolve_answer_with_citations } from '../dist/modules/ai/answer.js';
import { sanitize_replay_events } from '../dist/modules/realtime/jobs.js';
import { stored_citation_schema } from '../dist/modules/workspace/contracts.js';

const root = process.cwd();
const worker_js = join(root, 'dist', 'modules', 'documents', 'extract_worker.js');

const build_synthetic_pdf = async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  // Page 1: shared text also repeated on page 4
  const p1 = doc.addPage();
  p1.drawText('Shared introductory statement across repeated pages.', { x: 40, y: 720, font, size: 12 });

  // Page 2: unique evidence
  const p2 = doc.addPage();
  p2.drawText(
    'Unique page two evidence: ATP synthase proton gradient drives oxidative phosphorylation.',
    { x: 40, y: 720, font, size: 12 }
  );

  // Page 3: intentionally blank page
  doc.addPage();

  // Page 4: identical text to page 1
  const p4 = doc.addPage();
  p4.drawText('Shared introductory statement across repeated pages.', { x: 40, y: 720, font, size: 12 });

  return Buffer.from(await doc.save());
};

const build_synthetic_docx = async (paragraphs) => {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '</Types>'
  );
  zip.file(
    '_rels/.rels',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '</Relationships>'
  );
  const body = paragraphs
    .map(p => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`)
    .join('');
  zip.file(
    'word/document.xml',
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`
  );
  return await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
};

const has_lone_surrogate = (str) => {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < str.length ? str.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
};

test('PDF extraction preserves real physical page numbers, blank pages, and prevents cross-page chunks', async () => {
  const prevWorker = globalThis.__pagelm_extract_worker;
  globalThis.__pagelm_extract_worker = worker_js;
  try {
    const pdfBytes = await build_synthetic_pdf();
    const extracted = await extractDetailed({ mime: 'application/pdf', data: pdfBytes });

    assert.equal(extracted.pageCount, 4);
    assert.equal(extracted.segments.length, 4);
    assert.deepEqual(extracted.segments.map(s => s.segment), [1, 2, 3, 4]);
    assert.deepEqual(extracted.segments.map(s => s.page), [1, 2, 3, 4]);

    assert.match(extracted.segments[0].text, /Shared introductory statement/);
    assert.match(extracted.segments[1].text, /ATP synthase proton gradient/);
    assert.equal(extracted.segments[2].text.trim(), '', 'blank page 3 must remain empty');
    assert.equal(extracted.segments[3].text, extracted.segments[0].text, 'page 1 and page 4 have identical text');

    const chunks = chunk_segments(extracted.segments);
    // Blank page 3 produces zero chunks.
    assert.equal(chunks.filter(c => c.page === 3).length, 0);
    // Pages 1, 2, and 4 each produce their own chunk without merging across pages.
    assert.deepEqual(chunks.map(c => c.page), [1, 2, 4]);
    assert.deepEqual(chunks.map(c => c.anchor), [
      { kind: 'page', page: 1 },
      { kind: 'page', page: 2 },
      { kind: 'page', page: 4 },
    ]);
    for (const chunk of chunks) {
      const seg = extracted.segments.find(s => s.segment === chunk.segment);
      assert.ok(seg);
      assert.equal(seg.text.slice(chunk.startChar, chunk.endChar), chunk.text);
      assert.ok(!chunk.text.includes('-- 1 of 4 --'), 'must not rely on parser delimiter strings');
    }
  } finally {
    globalThis.__pagelm_extract_worker = prevWorker;
  }
});

test('non-Latin scripts and UTF-16 surrogate pairs preserve exact offsets without splitting surrogate pairs', () => {
  // Position an emoji surrogate pair directly across the 2000-code-unit boundary and overlap boundary.
  const prefix = '日本語テスト العربية परीक्षण '.repeat(78); // ~1872 UTF-16 units
  const boundaryEmojis = 'a' + '🌟🧬📚'.repeat(60); // odd offset puts high surrogate at even/odd boundaries
  const suffix = ' 細胞呼吸のメカニズムと酸化反応 '.repeat(40);
  const fullText = prefix + boundaryEmojis + suffix;
  assert.ok(fullText.length > 2600);

  const chunks = chunk_segment({ segment: 1, page: null, text: fullText });
  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) {
    assert.ok(chunk.text.length <= 2000, `chunk length ${chunk.text.length} exceeded 2000`);
    assert.ok(chunk.endChar > chunk.startChar);
    assert.equal(fullText.slice(chunk.startChar, chunk.endChar), chunk.text);
    assert.equal(has_lone_surrogate(chunk.text), false, 'chunk must not split a UTF-16 surrogate pair');
    assert.deepEqual(chunk.anchor, {
      kind: 'text',
      segment: 1,
      start: chunk.startChar,
      end: chunk.endChar,
    });
  }

  // Dense surrogate-only text spanning multiple chunks without whitespace.
  const pureEmoji = 'a' + '🌟'.repeat(1500);
  const emojiChunks = chunk_segment({ segment: 1, page: null, text: pureEmoji });
  assert.ok(emojiChunks.length >= 2);
  for (const chunk of emojiChunks) {
    assert.ok(chunk.text.length <= 2000);
    assert.equal(pureEmoji.slice(chunk.startChar, chunk.endChar), chunk.text);
    assert.equal(has_lone_surrogate(chunk.text), false);
  }
});

test('DOCX, TXT/Markdown, and legacy flattened uploads produce page-null text anchors (never Page 1)', async () => {
  const prevWorker = globalThis.__pagelm_extract_worker;
  globalThis.__pagelm_extract_worker = worker_js;
  const dir = mkdtempSync(join(tmpdir(), 'pagelm-ev-fallback-'));
  try {
    const docxBytes = await build_synthetic_docx([
      'First paragraph about thermodynamics.',
      'Second paragraph about Gibbs free energy.',
    ]);
    const docxExtracted = await extractDetailed({
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      data: docxBytes,
    });
    assert.equal(docxExtracted.pageCount, null);
    assert.equal(docxExtracted.segments.length, 1);
    assert.equal(docxExtracted.segments[0].page, null);
    const docxChunks = chunk_segments(docxExtracted.segments);
    assert.equal(docxChunks.length, 1);
    assert.equal(docxChunks[0].anchor.kind, 'text');
    assert.equal(docxExtracted.segments[0].text.slice(docxChunks[0].anchor.start, docxChunks[0].anchor.end), docxChunks[0].text);

    // TXT with CRLF normalization preserves exact UTF-16 offsets against stored segment text.
    const txtExtracted = await extractDetailed({
      mime: 'text/markdown',
      data: Buffer.from('# Heading\r\n\r\nBody line with 日本語 and 🌟 emoji.\r\n', 'utf8'),
    });
    assert.equal(txtExtracted.pageCount, null);
    assert.equal(txtExtracted.segments[0].page, null);
    assert.ok(!txtExtracted.segments[0].text.includes('\r'));
    const txtChunks = chunk_segments(txtExtracted.segments);
    assert.equal(txtChunks[0].anchor.kind, 'text');
    assert.equal(txtExtracted.segments[0].text.slice(txtChunks[0].anchor.start, txtChunks[0].anchor.end), txtChunks[0].text);

    // Legacy flattened chat document projection keeps same ID, no original bytes, text anchor (not Page 1).
    const dbPath = join(dir, 'chats.sqlite');
    const db = open_workspace_db(dbPath);
    try {
      const owner = owner_key('legacy-owner');
      const chatId = randomUUID();
      const docId = randomUUID();
      db.prepare('INSERT INTO chats (id, owner, title, at) VALUES (?, ?, ?, ?)').run(chatId, owner, 'Old chat', 1000);
      db.prepare('INSERT INTO documents (chat, filename, content, id) VALUES (?, ?, ?, ?)').run(
        chatId,
        'old-notes.txt',
        'Legacy flattened upload text about enzyme kinetics.',
        docId
      );
      with_workspace_tx(db, tx => ensure_legacy_chat_sources_in_tx(tx, owner, chatId, 2000));

      const chunks = load_chunks_for_sources(db, owner, [docId]);
      assert.equal(chunks.length, 1);
      assert.equal(chunks[0].sourceId, docId);
      assert.equal(chunks[0].page, null);
      assert.equal(chunks[0].anchor.kind, 'text');
      const resolved = resolve_source_evidence(db, owner, docId, { chunkId: chunks[0].chunkId });
      assert.ok(resolved);
      assert.equal(resolved.source.origin, 'legacy-chat');
      assert.equal(resolved.source.hasOriginal, false);
      assert.equal(resolved.source.pageCount, null);
      assert.equal(resolved.anchor.kind, 'text');
      assert.equal(resolved.excerpt, 'Legacy flattened upload text about enzyme kinetics.');
    } finally {
      db.close();
    }
  } finally {
    globalThis.__pagelm_extract_worker = prevWorker;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('lexical and semantic retrieval return identical EvidenceAnchors, preserve duplicate text across pages, support cache version rollover, and fall back to lexical on embedding failure', async () => {
  const prevWorker = globalThis.__pagelm_extract_worker;
  const prevFetch = globalThis.fetch;
  const prevEnv = {
    EMB_PROVIDER: process.env.EMB_PROVIDER,
    OPENAI_EMBED_API_KEY: process.env.OPENAI_EMBED_API_KEY,
  };
  globalThis.__pagelm_extract_worker = worker_js;
  const dir = mkdtempSync(join(tmpdir(), 'pagelm-ev-retrieve-'));
  try {
    const db = open_workspace_db(join(dir, 'chats.sqlite'));
    try {
      const owner = owner_key('owner-retrieve');
      const otherOwner = owner_key('owner-other');
      const pdfBytes = await build_synthetic_pdf();
      const extracted = await extractDetailed({ mime: 'application/pdf', data: pdfBytes });
      const sourceId = randomUUID();
      const unrelatedSourceId = randomUUID();

      with_workspace_tx(db, tx => {
        const nb = ensure_default_notebook_in_tx(tx, owner, 1000);
        tx.prepare(
          `INSERT INTO library_sources (id, owner, filename, mime, origin, state, original, bytes, page_count, revision, created, updated)
           VALUES (?, ?, 'biology.pdf', 'application/pdf', 'upload', 'ready', ?, ?, ?, 1, 1000, 1000)`
        ).run(sourceId, owner, new Uint8Array(pdfBytes), pdfBytes.length, extracted.pageCount);
        materialize_source_segments_in_tx(tx, owner, sourceId, extracted);
        link_source_to_notebook_in_tx(tx, owner, nb.id, sourceId, { now: 1000 });

        // Second unrequested source to verify fallback never expands scope.
        tx.prepare(
          `INSERT INTO library_sources (id, owner, filename, mime, origin, state, original, bytes, page_count, revision, created, updated)
           VALUES (?, ?, 'secret-unselected.txt', 'text/plain', 'upload', 'ready', NULL, 0, NULL, 1, 1000, 1000)`
        ).run(unrelatedSourceId, owner);
        materialize_source_segments_in_tx(tx, owner, unrelatedSourceId, extractTextFallback('ATP synthase proton gradient secret unselected file'));
        link_source_to_notebook_in_tx(tx, owner, nb.id, unrelatedSourceId, { now: 1000 });
      });

      const chunks = load_chunks_for_sources(db, owner, [sourceId]);
      assert.equal(chunks.length, 3); // pages 1, 2, 4 (blank page 3 skipped)

      // 1. Identical text on page 1 and page 4 must BOTH survive lexical ranking with distinct anchors & chunk IDs.
      const dupLex = rank_chunks_lexical(chunks, 'Shared introductory statement repeated pages');
      assert.equal(dupLex.ranked.length, 2);
      assert.deepEqual(dupLex.ranked.map(c => c.anchor), [
        { kind: 'page', page: 1 },
        { kind: 'page', page: 4 },
      ]);
      assert.notEqual(dupLex.ranked[0].chunkId, dupLex.ranked[1].chunkId);

      // 2. Lexical retrieval for unique p.2 evidence.
      const p2Lex = rank_chunks_lexical(chunks, 'ATP synthase proton gradient');
      assert.equal(p2Lex.ranked.length, 1);
      assert.deepEqual(p2Lex.ranked[0].anchor, { kind: 'page', page: 2 });

      // 3. Semantic retrieval returns the exact same chunkId and EvidenceAnchor.
      process.env.EMB_PROVIDER = 'openai';
      process.env.OPENAI_EMBED_API_KEY = 'test-key';
      let embedCalls = 0;
      let shouldFail = false;
      globalThis.fetch = async (_url, options) => {
        embedCalls++;
        if (shouldFail) return new Response('upstream unavailable', { status: 503 });
        const body = JSON.parse(options.body);
        return Response.json({
          data: body.input.map((text, index) => ({
            index,
            embedding: /ATP synthase|proton gradient/i.test(text) ? [1, 0] : [0, 1],
          })),
        });
      };

      const sem1 = await rank_chunks_semantic(db, owner, chunks, 'ATP synthase proton gradient');
      assert.ok(sem1 && sem1.length === 1);
      assert.equal(sem1[0].chunkId, p2Lex.ranked[0].chunkId);
      assert.deepEqual(sem1[0].anchor, p2Lex.ranked[0].anchor);
      assert.equal(embedCalls, 2); // 1 query + 1 doc batch

      // Second call uses source_vectors cache (only 1 query call).
      const sem2 = await rank_chunks_semantic(db, owner, chunks, 'ATP synthase proton gradient');
      assert.equal(sem2[0].chunkId, p2Lex.ranked[0].chunkId);
      assert.equal(embedCalls, 3);

      const v1Fingerprints = db.prepare('SELECT DISTINCT fingerprint FROM source_vectors').all().map(r => String(r.fingerprint));
      assert.equal(v1Fingerprints.length, 1);

      // 4. Cache version rollover invalidates stale fingerprint and replaces rows under new fingerprint.
      const semV2 = await rank_chunks_semantic(db, owner, chunks, 'ATP synthase proton gradient', {
        chunkerVersion: `${CHUNKER_VERSION}-rollover-v2`,
      });
      assert.equal(semV2[0].chunkId, p2Lex.ranked[0].chunkId);
      assert.equal(embedCalls, 5); // 1 query + 1 doc batch re-embedded under new version
      const v2Fingerprints = db.prepare('SELECT DISTINCT fingerprint FROM source_vectors').all().map(r => String(r.fingerprint));
      assert.equal(v2Fingerprints.length, 1);
      assert.notEqual(v2Fingerprints[0], v1Fingerprints[0], 'old cache fingerprint must be replaced on rollover');

      // 5. Embedding failure falls back cleanly to lexical WITHOUT expanding scope to unselected sources.
      shouldFail = true;
      const fallbackBundle = await select_evidence_for_sources(db, owner, {
        sourceIds: [sourceId],
        query: 'ATP synthase proton gradient',
        purpose: 'chat',
      });
      assert.equal(fallbackBundle.method, 'lexical');
      assert.equal(fallbackBundle.items.length, 1);
      assert.equal(fallbackBundle.items[0].chunk.sourceId, sourceId);
      assert.deepEqual(fallbackBundle.items[0].chunk.anchor, { kind: 'page', page: 2 });
      assert.ok(!fallbackBundle.promptText.includes('secret unselected'));

      // Foreign owner gets zero chunks.
      assert.deepEqual(load_chunks_for_sources(db, otherOwner, [sourceId]), []);
    } finally {
      db.close();
    }
  } finally {
    globalThis.__pagelm_extract_worker = prevWorker;
    globalThis.fetch = prevFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('citation validation rejects unknown/foreign refs, blocks model-supplied page/URLs, preserves web sources, and enforces commit-time deletion checks', async () => {
  const prevWorker = globalThis.__pagelm_extract_worker;
  globalThis.__pagelm_extract_worker = worker_js;
  const dir = mkdtempSync(join(tmpdir(), 'pagelm-ev-citations-'));
  try {
    const db = open_workspace_db(join(dir, 'chats.sqlite'));
    try {
      const owner = owner_key('owner-cite');
      const pdfBytes = await build_synthetic_pdf();
      const extracted = await extractDetailed({ mime: 'application/pdf', data: pdfBytes });
      const sourceId = randomUUID();

      with_workspace_tx(db, tx => {
        const nb = ensure_default_notebook_in_tx(tx, owner, 1000);
        tx.prepare(
          `INSERT INTO library_sources (id, owner, filename, mime, origin, state, original, bytes, page_count, revision, created, updated)
           VALUES (?, ?, 'cells.pdf', 'application/pdf', 'upload', 'ready', ?, ?, ?, 1, 1000, 1000)`
        ).run(sourceId, owner, new Uint8Array(pdfBytes), pdfBytes.length, extracted.pageCount);
        materialize_source_segments_in_tx(tx, owner, sourceId, extracted);
        link_source_to_notebook_in_tx(tx, owner, nb.id, sourceId, { now: 1000 });
      });

      const bundle = await select_evidence_for_sources(db, owner, {
        sourceIds: [sourceId],
        query: 'ATP synthase proton gradient',
        preferSemantic: false,
      });
      assert.equal(bundle.items.length, 1);
      assert.equal(bundle.items[0].refId, 'E01');

      const assets = {
        images: new Map(),
        sources: [
          {
            id: 'S1',
            title: 'Oxidative Phosphorylation Overview',
            url: 'https://example.org/oxphos',
            domain: 'example.org',
          },
        ],
      };

      // Strict Zod rejects model-fabricated page/sourceId/url on blocks.
      const forgedBlockAttempt = {
        title: 'ATP Synthase',
        introduction: 'Intro',
        sections: [
          {
            heading: 'Mechanism',
            blocks: [
              { type: 'paragraph', text: 'Proton motive force.', page: 2, sourceId },
            ],
          },
        ],
        terms: [],
        questions: [],
      };
      assert.equal(answer_schema.safeParse(forgedBlockAttempt).success, false);

      const rawModelJson = JSON.stringify({
        title: 'ATP Synthase and Proton Gradients',
        introduction: 'ATP synthase uses the electrochemical proton gradient.',
        citationIds: ['E01', 'E99'],
        sections: [
          {
            heading: 'Chemiosmotic Coupling',
            blocks: [
              {
                type: 'paragraph',
                text: 'The proton gradient drives oxidative phosphorylation in mitochondria.',
                citationIds: ['E01', 'E01', 'FOREIGN-REF'],
              },
              {
                type: 'callout',
                label: 'Key idea',
                text: 'Only verified citations survive.',
                tone: 'idea',
                citationIds: ['E404'],
              },
            ],
          },
        ],
        terms: ['ATP synthase'],
        questions: [{ question: 'What drives ATP synthase?', answer: 'The proton gradient.' }],
        flashcards: [],
      });

      const resolved = resolve_answer_with_citations(rawModelJson, assets, 'ATP synthase', bundle);
      assert.ok(resolved);
      // Web sources remain completely independent and intact.
      assert.deepEqual(resolved.answer.sources, assets.sources);
      // Valid refs mapped to deterministic StoredCitation IDs; unknown/foreign refs rejected and stripped.
      assert.deepEqual(resolved.rejectedRefIds.sort(), ['E404', 'E99', 'FOREIGN-REF']);
      assert.equal(resolved.citations.length, 2); // introduction + section:0.block:0
      assert.deepEqual(resolved.answer.citationIds, ['c1']);
      assert.deepEqual(resolved.answer.sections[0].blocks[0].citationIds, ['c2']);
      assert.equal('citationIds' in resolved.answer.sections[0].blocks[1], false);

      for (const cite of resolved.citations) {
        assert.equal(stored_citation_schema.safeParse(cite).success, true);
        assert.equal('excerpt' in cite, false, 'StoredCitation must not duplicate excerpts');
        assert.equal('available' in cite, false, 'StoredCitation must not store availability');
        assert.deepEqual(cite.anchor, { kind: 'page', page: 2 });
        assert.equal(citation_link_for(cite.sourceId, cite.chunkId), `/workspace/sources/${sourceId}?chunk=${cite.chunkId}`);
      }

      // Live hydration succeeds while source is ready.
      const hydrated = hydrate_citations(db, owner, resolved.citations);
      assert.equal(hydrated.length, 2);
      assert.equal(hydrated[0].available, true);
      assert.match(hydrated[0].excerpt, /ATP synthase proton gradient/);

      // Simulate source deletion mid-generation before commit: commit-time verification drops it.
      with_workspace_tx(db, tx => {
        tx.prepare('DELETE FROM source_segments WHERE owner = ? AND source_id = ?').run(owner, sourceId);
        tx.prepare("UPDATE library_sources SET state = 'deleted', original = NULL, bytes = 0, page_count = NULL WHERE owner = ? AND id = ?").run(owner, sourceId);
      });

      const verifiedAfterDelete = with_workspace_tx(db, tx =>
        verify_stored_citations_before_commit_in_tx(tx, owner, resolved.citations, [sourceId])
      );
      assert.deepEqual(verifiedAfterDelete, [], 'commit-time verification must drop citations to deleted sources');

      // Hydrating previously saved citations after deletion returns available:false, excerpt:null.
      const hydratedDeleted = hydrate_citations(db, owner, resolved.citations);
      assert.equal(hydratedDeleted.length, 2);
      for (const item of hydratedDeleted) {
        assert.equal(item.available, false);
        assert.equal(item.excerpt, null);
      }

      // Replay sanitizer also strips/marks citations unavailable after source deletion.
      const rawJobEvents = [
        { type: 'answer', answer: '{}', structured: {}, citations: [{ ...resolved.citations[0], excerpt: 'SHOULD NOT LEAK', available: true }] },
      ];
      const sanitized = sanitize_replay_events(rawJobEvents, owner, join(dir, 'chats.sqlite'));
      assert.equal(sanitized[0].citations[0].available, false);
      assert.equal(sanitized[0].citations[0].excerpt, null);
      assert.ok(!JSON.stringify(sanitized).includes('SHOULD NOT LEAK'));
    } finally {
      db.close();
    }
  } finally {
    globalThis.__pagelm_extract_worker = prevWorker;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('end-to-end chat citations, evidence endpoint owner isolation, notebook/source scoping, and deleted-source WS replay safety', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pagelm-ev-e2e-'));
  let mockModelServer;
  let appServer;
  let appExit;

  const capturedPrompts = [];
  const buildLesson = (citationIds = ['E01', 'E99']) => JSON.stringify({
    title: 'Oxidative Phosphorylation Lesson',
    introduction: 'Mitochondrial ATP synthesis depends on the proton gradient across the inner membrane.',
    citationIds: ['E01'],
    sections: [
      {
        heading: 'ATP Synthase Mechanism',
        blocks: [
          {
            type: 'paragraph',
            text: 'Page two explains how the ATP synthase proton gradient drives oxidative phosphorylation directly.',
            citationIds,
          },
        ],
      },
    ],
    terms: ['ATP synthase', 'proton gradient'],
    questions: [{ question: 'What powers ATP synthase?', answer: 'The proton gradient across the inner membrane.' }],
    flashcards: [],
  });

  try {
    mkdirSync(join(dir, 'storage'), { recursive: true });
    for (const name of ['.next', 'node_modules', 'public', 'src', 'dist']) {
      symlinkSync(join(root, name), join(dir, name));
    }

    mockModelServer = createServer((req, res) => {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        if (req.url === '/api/chat') {
          const parsed = JSON.parse(body);
          const userMsg = parsed.messages?.at(-1)?.content || '';
          capturedPrompts.push(userMsg);
          const content = buildLesson(['E01', 'E99']);
          res.writeHead(200, { 'content-type': 'application/x-ndjson' });
          res.end(JSON.stringify({ message: { content }, done: true }) + '\n');
          return;
        }
        res.writeHead(404);
        res.end('{}');
      });
    });
    await new Promise(resolve => mockModelServer.listen(0, '127.0.0.1', resolve));
    const modelPort = mockModelServer.address().port;

    const probeServer = createServer();
    await new Promise(resolve => probeServer.listen(0, '127.0.0.1', resolve));
    const appPort = probeServer.address().port;
    await new Promise(resolve => probeServer.close(resolve));
    const appUrl = `http://127.0.0.1:${appPort}`;

    appServer = spawn(process.execPath, [join(root, 'next-server.mjs')], {
      cwd: dir,
      env: {
        ...process.env,
        APP_PORT: String(appPort),
        PUBLIC_APP_HOST: '',
        WEB_RESEARCH: 'off',
        LLM_PROVIDER: 'ollama',
        OLLAMA_BASE_URL: `http://127.0.0.1:${modelPort}`,
        OLLAMA_MODEL: 'test-model',
        EMB_PROVIDER: 'none',
      },
      stdio: 'ignore',
    });
    appExit = once(appServer, 'exit');

    let ready;
    for (let i = 0; i < 600 && !ready && appServer.exitCode === null; i++) {
      try { ready = await fetch(`${appUrl}/api/v1/providers`); }
      catch { await new Promise(resolve => setTimeout(resolve, 25)); }
    }
    assert.equal(ready?.status, 200, 'next-server did not become ready');

    // Mint two independent sessions (Owner A and Owner B).
    const cookieA = (await fetch(`${appUrl}/chats`)).headers.get('set-cookie').split(';')[0];
    const cookieB = (await fetch(`${appUrl}/chats`)).headers.get('set-cookie').split(';')[0];
    assert.notEqual(cookieA, cookieB);

    const libraryCookie = (await fetch(`${appUrl}/chats`)).headers.get('set-cookie').split(';')[0];
    const libraryUpload = new FormData();
    libraryUpload.append('file', new Blob([await build_synthetic_pdf()], { type: 'application/pdf' }), 'library-pages.pdf');
    const libraryResponse = await fetch(`${appUrl}/api/v1/sources`, { method: 'POST', headers: { cookie: libraryCookie }, body: libraryUpload });
    assert.equal(libraryResponse.status, 201);
    const { source: libraryPdf } = await libraryResponse.json();
    assert.equal(libraryPdf.pageCount, 4);
    const secondPage = await fetch(`${appUrl}/api/v1/sources/${libraryPdf.id}/evidence?page=2`, { headers: { cookie: libraryCookie } });
    assert.equal(secondPage.status, 200);
    const libraryEvidence = await secondPage.json();
    assert.deepEqual(libraryEvidence.anchor, { kind: 'page', page: 2 });
    assert.match(libraryEvidence.excerpt, /Unique page two evidence/);

    // 1. Upload 4-page synthetic PDF to /chat and stream the answer.
    const pdfBytes = await build_synthetic_pdf();
    const form = new FormData();
    form.set('q', 'Explain ATP synthase proton gradient');
    form.set('file', new Blob([pdfBytes], { type: 'application/pdf' }), 'bio-study.pdf');

    const chatRes = await fetch(`${appUrl}/chat`, { method: 'POST', headers: { cookie: cookieA }, body: form });
    assert.equal(chatRes.status, 202);
    const chatJob = await chatRes.json();
    assert.ok(chatJob.chatId);
    assert.ok(chatJob.notebookId);
    assert.equal(chatJob.documents.length, 1);
    const pdfSourceId = chatJob.documents[0].id;

    const readStream = async (streamPath, cookie) => {
      const ws = new WebSocket(`ws://127.0.0.1:${appPort}${streamPath}`, {
        headers: { cookie, origin: appUrl },
      });
      const events = [];
      ws.on('message', data => events.push(JSON.parse(String(data))));
      await once(ws, 'close');
      return events;
    };

    const wsEvents = await readStream(chatJob.stream, cookieA);
    const answerEvent = wsEvents.find(e => e.type === 'answer');
    assert.ok(answerEvent, 'expected WS answer event');
    assert.ok(Array.isArray(answerEvent.citations) && answerEvent.citations.length === 2);
    assert.equal(answerEvent.citations[0].sourceId, pdfSourceId);
    assert.deepEqual(answerEvent.citations[0].anchor, { kind: 'page', page: 2 });
    assert.equal(answerEvent.citations[0].available, true);
    assert.match(answerEvent.citations[0].excerpt, /ATP synthase proton gradient/);
    // Unknown ref E99 was rejected and not included on block citationIds.
    assert.deepEqual(answerEvent.structured.sections[0].blocks[0].citationIds, ['c2']);

    const citedChunkId = answerEvent.citations[0].chunkId;

    // Verify neither messages.citations_json nor jobs.sqlite persisted raw excerpts.
    const chatsDb = new DatabaseSync(join(dir, 'storage', 'chats.sqlite'));
    const jobsDb = new DatabaseSync(join(dir, 'storage', 'jobs.sqlite'));
    try {
      const msgRow = chatsDb.prepare("SELECT citations_json FROM messages WHERE chat = ? AND role = 'assistant'").get(chatJob.chatId);
      assert.ok(msgRow && typeof msgRow.citations_json === 'string');
      assert.ok(!msgRow.citations_json.includes('excerpt'), 'messages.citations_json must not duplicate excerpts');
      assert.ok(!msgRow.citations_json.includes('available'), 'messages.citations_json must not store availability');

      // Insert a pre-P0 assistant message with citations_json = NULL and verify GET /chats/:id omits citations on it.
      chatsDb.prepare("INSERT INTO messages (chat, role, content, at, citations_json) VALUES (?, 'assistant', 'Legacy pre-P0 message', ?, NULL)").run(
        chatJob.chatId,
        Date.now() + 10
      );

      const jobId = new URL(chatJob.stream, appUrl).searchParams.get('jobId');
      const jobRow = jobsDb.prepare('SELECT events FROM jobs WHERE id = ?').get(jobId);
      assert.ok(jobRow);
      assert.ok(!String(jobRow.events).includes('Unique page two evidence'), 'jobs.sqlite must not persist raw excerpts');
    } finally {
      chatsDb.close();
      jobsDb.close();
    }

    // 2. GET /chats/:id returns hydrated citations on P0 message and omits citations on pre-P0 message.
    const historyRes = await fetch(`${appUrl}/chats/${chatJob.chatId}`, { headers: { cookie: cookieA } });
    assert.equal(historyRes.status, 200);
    const historyData = await historyRes.json();
    const p0Assistant = historyData.messages.find(m => m.role === 'assistant' && m.citations);
    const preP0Assistant = historyData.messages.find(m => m.content === 'Legacy pre-P0 message');
    assert.ok(p0Assistant);
    assert.equal(p0Assistant.citations[0].available, true);
    assert.deepEqual(p0Assistant.citations[0].anchor, { kind: 'page', page: 2 });
    assert.match(p0Assistant.citations[0].excerpt, /ATP synthase proton gradient/);
    assert.ok(preP0Assistant);
    assert.equal('citations' in preP0Assistant, false, 'pre-P0 message must omit citations');

    // 3. GET /api/v1/sources/:id/evidence strict owner isolation & validation.
    const evOwn = await fetch(`${appUrl}/api/v1/sources/${pdfSourceId}/evidence?chunkId=${citedChunkId}`, {
      headers: { cookie: cookieA },
    });
    assert.equal(evOwn.status, 200);
    assert.equal(evOwn.headers.get('cache-control'), 'private, no-store');
    assert.equal(evOwn.headers.get('x-content-type-options'), 'nosniff');
    const evBody = await evOwn.json();
    assert.equal(evBody.ok, true);
    assert.equal(evBody.chunkId, citedChunkId);
    assert.deepEqual(evBody.anchor, { kind: 'page', page: 2 });
    assert.equal(evBody.segment.page, 2);
    assert.equal(evBody.segment.text.slice(evBody.span.start, evBody.span.end), evBody.excerpt);
    assert.match(evBody.excerpt, /ATP synthase proton gradient/);

    // Foreign owner gets 404 with zero excerpt disclosure.
    const evForeign = await fetch(`${appUrl}/api/v1/sources/${pdfSourceId}/evidence?chunkId=${citedChunkId}`, {
      headers: { cookie: cookieB },
    });
    assert.equal(evForeign.status, 404);
    const foreignText = await evForeign.text();
    assert.ok(!foreignText.includes('ATP synthase'));
    assert.ok(!foreignText.includes('bio-study.pdf'));

    // Unauthenticated returns 401; malformed chunkId returns 400.
    assert.equal((await fetch(`${appUrl}/api/v1/sources/${pdfSourceId}/evidence?chunkId=${citedChunkId}`)).status, 401);
    assert.equal(
      (await fetch(`${appUrl}/api/v1/sources/${pdfSourceId}/evidence?chunkId=not-a-uuid`, { headers: { cookie: cookieA } })).status,
      400
    );

    // 4. Notebook & source scoping on POST /chat and GET /chats?notebookId=...
    const nbRes = await fetch(`${appUrl}/api/v1/notebooks`, {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Cell Biology', subject: 'Biology' }),
    });
    assert.equal(nbRes.status, 201);
    const { notebook: bioNb } = await nbRes.json();

    const artifactHeaders = { cookie: cookieA, 'content-type': 'application/json' };
    const createArtifact = await fetch(`${appUrl}/api/v1/artifacts`, {
      method: 'POST',
      headers: artifactHeaders,
      body: JSON.stringify({
        kind: 'mindmap', title: 'Cell overview', scope: { notebookId: bioNb.id },
        content: {
          topic: 'Cell', summary: 'Cell structure',
          branches: ['Nucleus', 'Cytosol', 'Membrane'].map(title => ({ title, description: `Review the ${title}.` })),
        },
      }),
    });
    assert.equal(createArtifact.status, 200);
    const { artifact: original } = await createArtifact.json();
    const patchArtifact = (body, revision) => fetch(`${appUrl}/api/v1/artifacts/${original.id}`, {
      method: 'PATCH',
      headers: { ...artifactHeaders, 'if-match': `"${revision}"` },
      body: JSON.stringify(body),
    });
    assert.equal((await patchArtifact(null, original.revision)).status, 400);
    assert.equal((await patchArtifact({}, original.revision)).status, 400);
    const rename = await patchArtifact({ title: 'Reviewed cell overview' }, original.revision);
    assert.equal(rename.status, 200);
    assert.equal((await rename.json()).artifact.title, 'Reviewed cell overview');
    assert.equal((await patchArtifact({ title: 'Stale rename' }, original.revision)).status, 409);

    // Link existing PDF source to Cell Biology notebook with custom instructions.
    const linkRes = await fetch(`${appUrl}/api/v1/notebooks/${bioNb.id}/sources/${pdfSourceId}`, {
      method: 'PUT',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ instructions: 'Focus strictly on chemiosmotic mechanisms.' }),
    });
    assert.equal(linkRes.status, 200);

    // Explicit mismatch of notebookId on existing chat returns 409.
    const mismatchRes = await fetch(`${appUrl}/chat`, {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ q: 'Follow up', chatId: chatJob.chatId, notebookId: bioNb.id }),
    });
    assert.equal(mismatchRes.status, 409);

    // Foreign notebook/source scope returns 404.
    const foreignScopeRes = await fetch(`${appUrl}/chat`, {
      method: 'POST',
      headers: { cookie: cookieB, 'content-type': 'application/json' },
      body: JSON.stringify({ q: 'Steal source', notebookId: bioNb.id, sourceIds: [pdfSourceId] }),
    });
    assert.equal(foreignScopeRes.status, 404);

    // New scoped chat in Cell Biology notebook attaches shared source via chat_sources (no copy into documents).
    const scopedRes = await fetch(`${appUrl}/chat`, {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ q: 'Explain ATP synthase proton gradient', notebookId: bioNb.id, sourceIds: [pdfSourceId] }),
    });
    assert.equal(scopedRes.status, 202);
    const scopedJob = await scopedRes.json();
    assert.equal(scopedJob.notebookId, bioNb.id);
    await readStream(scopedJob.stream, cookieA);

    const lastPrompt = capturedPrompts.at(-1) || '';
    assert.match(lastPrompt, /<source_instructions>[\s\S]*Focus strictly on chemiosmotic mechanisms/);
    assert.match(lastPrompt, /<evidence_excerpts>[\s\S]*\[E01 \| p\.2\]/);

    // Multipart POST /chat also accepts bounded notebookId and JSON sourceIds fields.
    const scopedMultipart = new FormData();
    scopedMultipart.set('q', 'Explain ATP synthase proton gradient');
    scopedMultipart.set('notebookId', bioNb.id);
    scopedMultipart.set('sourceIds', JSON.stringify([pdfSourceId]));
    scopedMultipart.set('file', new Blob(['Supplementary note on mitochondria.'], { type: 'text/plain' }), 'supp.txt');
    const mpScopedRes = await fetch(`${appUrl}/chat`, { method: 'POST', headers: { cookie: cookieA }, body: scopedMultipart });
    assert.equal(mpScopedRes.status, 202);
    const mpScopedJob = await mpScopedRes.json();
    assert.equal(mpScopedJob.notebookId, bioNb.id);
    assert.equal(mpScopedJob.documents.length, 2);
    await readStream(mpScopedJob.stream, cookieA);

    // GET /chats?notebookId= groups chats by notebook and enforces owner isolation.
    const bioChats = await (await fetch(`${appUrl}/chats?notebookId=${bioNb.id}`, { headers: { cookie: cookieA } })).json();
    assert.deepEqual(new Set(bioChats.chats.map(c => c.id)), new Set([scopedJob.chatId, mpScopedJob.chatId]));
    assert.equal((await fetch(`${appUrl}/chats?notebookId=${bioNb.id}`, { headers: { cookie: cookieB } })).status, 404);

    // Detaching source from chat removes chat_sources link without globally deleting library source.
    const detachRes = await fetch(`${appUrl}/chats/${scopedJob.chatId}/documents/${pdfSourceId}`, {
      method: 'DELETE',
      headers: { cookie: cookieA },
    });
    assert.equal(detachRes.status, 200);
    assert.equal((await fetch(`${appUrl}/api/v1/sources/${pdfSourceId}`, { headers: { cookie: cookieA } })).status, 200);

    // 5. Global source delete strips excerpts everywhere: evidence endpoint 404, chat history unavailable, WS replay unavailable.
    const delRes = await fetch(`${appUrl}/api/v1/sources/${pdfSourceId}`, {
      method: 'DELETE',
      headers: { cookie: cookieA },
    });
    assert.equal(delRes.status, 200);

    // Evidence endpoint now returns 404 without leaking excerpts.
    const evAfterDel = await fetch(`${appUrl}/api/v1/sources/${pdfSourceId}/evidence?chunkId=${citedChunkId}`, {
      headers: { cookie: cookieA },
    });
    assert.equal(evAfterDel.status, 404);
    assert.ok(!(await evAfterDel.text()).includes('ATP synthase'));

    // Chat history preserves lesson prose, marks citation unavailable with null excerpt.
    const historyAfterDel = await (await fetch(`${appUrl}/chats/${chatJob.chatId}`, { headers: { cookie: cookieA } })).json();
    const citedMsgAfterDel = historyAfterDel.messages.find(m => m.role === 'assistant' && m.citations);
    assert.ok(citedMsgAfterDel);
    assert.ok(citedMsgAfterDel.content.includes('Oxidative Phosphorylation Lesson'), 'lesson prose must not be silently rewritten');
    for (const c of citedMsgAfterDel.citations) {
      assert.equal(c.available, false);
      assert.equal(c.excerpt, null);
    }

    // Replaying the completed WS job stream after source deletion does NOT disclose any deleted excerpt!
    const replayedEvents = await readStream(chatJob.stream, cookieA);
    const replayedAnswer = replayedEvents.find(e => e.type === 'answer');
    assert.ok(replayedAnswer);
    assert.ok(Array.isArray(replayedAnswer.citations) && replayedAnswer.citations.length === 2);
    for (const c of replayedAnswer.citations) {
      assert.equal(c.available, false);
      assert.equal(c.excerpt, null);
    }
    assert.ok(!JSON.stringify(replayedAnswer.citations).includes('Unique page two evidence'));
  } finally {
    if (appServer && appServer.exitCode === null && appServer.signalCode === null) appServer.kill('SIGTERM');
    if (appExit) await appExit;
    if (mockModelServer) await new Promise(resolve => mockModelServer.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  }
});
