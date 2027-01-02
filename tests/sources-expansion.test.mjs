import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-sources-expansion-'));

let extract, formats, bibliography, ocr, webImport, sources, notebooks, intel, store, compare, search, zotero, sqlite;

before(async () => {
  process.chdir(dir);
  extract = await import('../dist/modules/documents/extract.js');
  formats = await import('../dist/modules/documents/formats.js');
  bibliography = await import('../dist/modules/documents/bibliography.js');
  ocr = await import('../dist/modules/documents/ocr.js');
  webImport = await import('../dist/modules/documents/web-import.js');
  sources = await import('../dist/modules/workspace/sources.js');
  notebooks = await import('../dist/modules/workspace/notebooks.js');
  intel = await import('../dist/modules/workspace/source-intel.js');
  store = await import('../dist/modules/workspace/source-store.js');
  compare = await import('../dist/modules/workspace/source-compare.js');
  search = await import('../dist/modules/workspace/source-search.js');
  zotero = await import('../dist/modules/workspace/source-zotero.js');
  sqlite = await import('../dist/modules/db/sqlite.js');
});

after(() => {
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

const ownerA = 'owner-a';
const ownerB = 'owner-b';

const zipOf = async files => {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) zip.file(name, content);
  return zip.generateAsync({ type: 'nodebuffer' });
};

test('EPUB, PPTX, XLSX and CSV importers produce ordered, labeled segments', async () => {
  const epub = await zipOf({
    'META-INF/container.xml': '<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>',
    'OEBPS/content.opf': `<?xml version="1.0"?><package><metadata><dc:title>Cells &amp; Energy</dc:title><dc:creator>Ada Author</dc:creator></metadata>
      <manifest><item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="ch2.xhtml" media-type="application/xhtml+xml"/></manifest>
      <spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>`,
    'OEBPS/ch1.xhtml': '<html><body><h1>Chapter One</h1><p>Photosynthesis stores light energy.</p></body></html>',
    'OEBPS/ch2.xhtml': '<html><body><h1>Chapter Two</h1><p>Mitochondria release energy.</p></body></html>',
  });
  const epubDoc = await extract.extractDetailed({ mime: 'application/epub+zip', data: epub, filename: 'cells.epub' });
  assert.equal(epubDoc.segments.length, 2);
  assert.ok(epubDoc.segments[0].text.includes('Photosynthesis stores light energy'));
  assert.ok(epubDoc.segments[1].text.includes('Mitochondria release energy'));
  assert.equal(epubDoc.meta.sourceType, 'epub');

  const pptx = await zipOf({
    'ppt/presentation.xml': '<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels': '<Relationships><Relationship Id="rId1" Type="slide" Target="slides/slide1.xml"/><Relationship Id="rId2" Type="slide" Target="slides/slide2.xml"/></Relationships>',
    'ppt/slides/slide1.xml': '<p:sld><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Lecture title</a:t></a:r></a:p><a:p><a:r><a:t>First bullet</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
    'ppt/slides/slide2.xml': '<p:sld><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Second slide content</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
  });
  const pptxDoc = await extract.extractDetailed({ mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', data: pptx });
  assert.deepEqual(pptxDoc.segments.map(segment => segment.label), ['Slide 1', 'Slide 2']);
  assert.ok(pptxDoc.segments[0].text.includes('First bullet'));

  const xlsx = await zipOf({
    'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="Grades &amp; Scores" sheetId="1" r:id="rId1"/><sheet name="Notes" sheetId="2" r:id="rId2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="worksheet" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>Student</t></si><si><t>Score</t></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Mira</t></is></c><c r="B2"><v>94</v></c></row></sheetData></worksheet>',
    'xl/worksheets/sheet2.xml': '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Review chapter 4</t></is></c></row></sheetData></worksheet>',
  });
  const xlsxDoc = await extract.extractDetailed({ mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', data: xlsx });
  assert.deepEqual(xlsxDoc.segments.map(segment => segment.label), ['Grades & Scores', 'Notes']);
  assert.ok(xlsxDoc.segments[0].text.includes('Student\tScore'));
  assert.ok(xlsxDoc.segments[0].text.includes('Mira\t94'));

  const csvDoc = await extract.extractDetailed({ mime: 'text/csv', data: Buffer.from('name,score\n"Ada, A.",91\nLinus,88\n'), filename: 'grades.csv' });
  assert.ok(csvDoc.text.includes('name\tscore'));
  assert.ok(csvDoc.text.includes('Ada, A.\t91'));
});

test('bibliography parsers preserve citation metadata across BibTeX, RIS and CSL-JSON', () => {
  const bib = bibliography.parse_bibliography('@article{smith2020, title={Photosynthesis in Plants}, author={Smith, Jane and Doe, John}, year={2020}, journal={Journal of Biology}, doi={10.1000/abc123}, abstract={Plants convert light.}}', 'bibtex');
  assert.equal(bib.length, 1);
  assert.equal(bib[0].title, 'Photosynthesis in Plants');
  assert.deepEqual(bib[0].authors, ['Smith, Jane', 'Doe, John']);
  assert.equal(bib[0].doi, '10.1000/abc123');
  const ris = bibliography.parse_bibliography('TY  - JOUR\nTI  - Cell Respiration\nAU  - Lin, Mei\nPY  - 2019\nDO  - 10.1000/ris1\nER  - ', 'ris');
  assert.equal(ris.length, 1);
  assert.equal(ris[0].title, 'Cell Respiration');
  assert.equal(ris[0].year, '2019');
  const csl = bibliography.parse_bibliography(JSON.stringify([{ id: 'c1', type: 'article-journal', title: 'Light Reactions', author: [{ family: 'Patel', given: 'Riya' }], issued: { 'date-parts': [[2021, 4]] }, DOI: '10.1000/csl1' }]), 'csl-json');
  assert.equal(csl.length, 1);
  assert.equal(csl[0].year, '2021');
  assert.equal(csl[0].doi, '10.1000/csl1');
});

test('upload, duplicate detection, tags, version history, annotations, compare and cross-notebook search work owner-scoped', async () => {
  const textX = Buffer.from('Photosynthesis converts light energy into chemical energy in chloroplasts. Plant cells use chloroplasts for photosynthesis. '.repeat(8));
  const sourceX = await sources.create_upload_source(ownerA, { filename: 'photosynthesis.md', mime: 'text/markdown', data: textX });
  assert.equal(sourceX.revision, 1);
  const insightX = intel.get_source_insight(ownerA, sourceX.id);
  assert.ok(insightX.tags.some(tag => tag.kind === 'auto'));
  assert.equal(insightX.credibility.heuristic, true);
  assert.ok(Array.isArray(insightX.credibility.signals));

  const duplicate = await sources.create_upload_source(ownerA, { filename: 'photosynthesis-copy.md', mime: 'text/markdown', data: textX });
  assert.equal(duplicate.ingestWarnings?.[0]?.kind, 'exact');
  assert.equal(duplicate.ingestWarnings?.[0]?.sourceId, sourceX.id);

  const textY = Buffer.from('Photosynthesis converts light energy into chemical energy in chloroplasts. Plant cells do not use chloroplasts for photosynthesis. '.repeat(8));
  const sourceY = await sources.create_upload_source(ownerA, { filename: 'photosynthesis-conflict.md', mime: 'text/markdown', data: textY });

  const tagResult = intel.add_user_tag(ownerA, sourceX.id, 'Exam Prep');
  assert.ok(tagResult.some(tag => tag.kind === 'user' && tag.tag === 'exam prep'));
  const filtered = sources.list_sources(ownerA, { tag: 'exam prep' });
  assert.deepEqual(filtered.items.map(item => item.id), [sourceX.id]);
  intel.remove_tag(ownerA, sourceX.id, 'exam prep');
  assert.equal(sources.list_sources(ownerA, { tag: 'exam prep' }).items.length, 0);

  const annotation = store.create_annotation(ownerA, sourceX.id, {
    kind: 'highlight', color: 'blue', segment: 1, startChar: 0, endChar: 12, quote: 'Photosynth', note: 'Key definition',
  });
  assert.equal(annotation.color, 'blue');
  const updated = store.update_annotation(ownerA, sourceX.id, annotation.id, { note: 'Updated margin note' });
  assert.equal(updated.note, 'Updated margin note');
  const exported = store.export_annotations_markdown(ownerA, sourceX.id);
  assert.ok(exported.markdown.includes('Updated margin note'));
  const stored = sources.get_source_record(ownerA, sourceX.id);
  assert.ok(stored);

  const comparison = await compare.compare_sources(ownerA, [sourceX.id, sourceY.id], { synthesize: false });
  assert.equal(comparison.method, 'deterministic-lexical');
  assert.equal(comparison.sources.length, 2);
  assert.equal(comparison.matrix.length, 1);
  assert.ok(comparison.agreements.length >= 1);
  assert.ok(comparison.contradictions.length >= 1);
  assert.ok(comparison.uniqueClaims.length === 2);
  assert.equal(comparison.aiSynthesis, null);

  const physics = notebooks.create_notebook(ownerA, { title: 'Biology', subject: 'Cells' });
  const linked = notebooks.put_notebook_source(ownerA, physics.notebook.id, sourceX.id, { instructions: 'Focus on chloroplasts' });
  assert.equal(linked.id, sourceX.id);
  const result = await search.search_library(ownerA, 'photosynthesis chloroplasts', { notebookId: physics.notebook.id, preferSemantic: false });
  assert.equal(result.notebookId, physics.notebook.id);
  assert.ok(result.items.length >= 1);
  assert.equal(result.items[0].sourceId, sourceX.id);
  assert.ok(result.items[0].highlight ?? result.items[0].highlights.length >= 0);
  assert.ok(result.items[0].snippet.toLowerCase().includes('photosynthesis'));
  const all = await search.search_library(ownerA, 'chloroplasts', { preferSemantic: false });
  assert.ok(all.items.some(item => item.sourceId === sourceY.id));
  await assert.rejects(() => search.search_library(ownerB, 'photosynthesis', { notebookId: physics.notebook.id, preferSemantic: false }), err => err.code === 'not_found');
  assert.equal(intel.get_source_insight(ownerB, sourceX.id), null);

  const updatedSource = await sources.update_source_version(ownerA, sourceX.id, {
    filename: 'photosynthesis.md',
    mime: 'text/markdown',
    data: Buffer.from('Photosynthesis converts light energy into chemical energy in chloroplasts. Updated addition: chlorophyll absorbs red and blue light.'),
  });
  assert.equal(updatedSource.revision, 2);
  const versions = store.list_source_versions(ownerA, sourceX.id);
  assert.equal(versions.length, 2);
  assert.ok(versions.some(version => version.revision === 1));
  assert.ok(versions[0].diff.summary.length > 0);
  const oldSnapshot = store.get_source_version(ownerA, sourceX.id, 1);
  assert.ok(oldSnapshot.text.includes('Plant cells use chloroplasts'));

  const removed = store.delete_annotation(ownerA, sourceX.id, annotation.id);
  assert.equal(removed.deleted, true);
  assert.equal(store.list_annotations(ownerA, sourceX.id).length, 0);
  const deleted = sources.delete_source(ownerA, sourceX.id);
  assert.equal(deleted.deleted, true);
});

test('Zotero credential isolation, bibliography file import, OCR capability reporting and SSRF guards', async () => {
  const bib = Buffer.from('@article{smith2020, title={Photosynthesis in Plants}, author={Smith, Jane}, year={2020}, journal={Journal of Biology}, doi={10.1000/abc123}, abstract={Plants convert light.}}');
  const imported = zotero.import_zotero_file(ownerA, { filename: 'zotero-export.bib', mime: 'application/x-bibtex', data: bib });
  assert.equal(imported.revision, 1);
  const importedInsight = intel.get_source_insight(ownerA, imported.id);
  assert.equal(importedInsight.meta.entryCount, 1);
  assert.ok(importedInsight.tags.some(tag => tag.tag === 'bibliography' || tag.tag === 'citations'));
  assert.ok(importedInsight.credibility.signals.some(signal => signal.id === 'doi' && signal.state === 'supporting'));

  const saved = zotero.save_zotero_integration(ownerA, { libraryType: 'user', libraryId: '12345', collectionKey: 'ABCD1234', apiKey: 'zotero-secret-key' });
  assert.equal(saved.connected, true);
  assert.equal(saved.hasKey, true);
  assert.ok(!JSON.stringify(saved).includes('zotero-secret-key'));
  assert.ok(!JSON.stringify(zotero.get_zotero_status(ownerA)).includes('zotero-secret-key'));
  assert.equal(zotero.get_zotero_status(ownerB).connected, false);
  assert.equal(zotero.clear_zotero_integration(ownerA).cleared, true);

  const capabilities = ocr.ocr_capabilities();
  assert.equal(typeof capabilities.local.available, 'boolean');
  assert.equal(typeof capabilities.pdfRaster.available, 'boolean');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  if (!capabilities.local.available && !capabilities.vision.configured) {
    await assert.rejects(() => sources.create_upload_source(ownerA, { filename: 'scan.png', mime: 'image/png', data: png }), err => err.status === 422 && /OCR is not available/.test(err.message));
  } else {
    const result = await sources.create_upload_source(ownerA, { filename: 'scan.png', mime: 'image/png', data: png }).then(detail => ({ ok: true, detail }), err => ({ ok: false, err }));
    if (result.ok) assert.equal(result.detail.state, 'ready');
    else assert.match(result.err.message || '', /OCR|no readable text/);
  }

  assert.equal(webImport.parse_youtube_video_id('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(webImport.parse_youtube_video_id('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(webImport.parse_youtube_video_id('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  for (const bad of ['http://127.0.0.1/', 'http://localhost:3000/', 'http://[::1]/', 'http://169.254.169.254/latest/meta-data', 'file:///etc/passwd', 'http://10.0.0.5/']) {
    await assert.rejects(() => webImport.resolve_public_url(bad), err => err.code === 'blocked_url' || err.code === 'invalid_url', bad);
  }
});
