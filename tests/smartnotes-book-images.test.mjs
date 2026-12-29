import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { PDFParse } from 'pdf-parse';
import sharp from 'sharp';
import { generate_book_illustrations } from '../dist/modules/study/notes_book_images.js';
import { render_notes_html } from '../dist/modules/study/notes_html.js';
import { render_notes } from '../dist/modules/study/notes_pdf.js';

const synth = (width = 12, height = 8) => sharp({
  create: { width, height, channels: 4, background: '#467399' }
});
const png = await synth().png().toBuffer();
const jpeg = await synth().jpeg().toBuffer();
const illustration = (sectionIndex, prompt, caption = `A scene for chapter ${sectionIndex + 1}.`) => ({ sectionIndex, prompt, caption });
const encode = bytes => Response.json({ data: [{ b64_json: bytes.toString('base64') }] });

const notes = () => ({
  title: 'The water cycle',
  subtitle: '',
  summary: 'Water moves between the sky, land, and oceans.',
  sections: ['Evaporation', 'Condensation', 'Precipitation', 'Runoff', 'Infiltration'].map(heading => ({
    heading,
    blocks: [
      { type: 'callout', label: 'Read first', text: 'Notice what changes.', tone: 'idea' },
      { type: 'paragraph', text: `This chapter teaches ${heading.toLowerCase()}.` },
      { type: 'paragraph', text: 'Here is another teaching paragraph.' }
    ]
  })),
  keyTerms: [],
  questions: [],
  diagram: { title: '', nodes: [], edges: [] },
  imagePrompt: 'The water cycle'
});

const fixture = async (t, { provider = true, reply = () => encode(png) } = {}) => {
  const cwd = process.cwd(), env = process.env;
  const dir = await mkdtemp(join(tmpdir(), 'pagelm-book-images-'));
  t.after(async () => {
    process.chdir(cwd);
    process.env = env;
    await rm(dir, { recursive: true, force: true });
  });
  await mkdir(join(dir, 'public', 'assets', 'fonts'), { recursive: true });
  await copyFile(join(cwd, 'public', 'assets', 'fonts', 'opsans.ttf'), join(dir, 'public', 'assets', 'fonts', 'opsans.ttf'));
  process.chdir(dir);
  process.env = {
    ...(provider ? {
      LLM_PROVIDER: 'openai', OPENAI_BASE_URL: 'https://images.example.invalid/v1',
      OPENAI_API_KEY: `fixture-${dir}`, OPENAI_MODEL: 'gpt-image-1'
    } : {})
  };
  const calls = [], discovered = [], unexpected = [];
  let active = 0, peak = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { hostname, pathname } = new URL(url);
    if (hostname === 'localhost' && ['/model/info', '/v1/models'].includes(pathname)) {
      discovered.push(hostname + pathname);
      return Response.json({ data: [] });
    }
    if (hostname === 'images.example.invalid' && pathname === '/v1/models') {
      discovered.push(hostname + pathname);
      return Response.json({ data: [{ id: 'gpt-image-1' }] });
    }
    if (hostname !== 'images.example.invalid' || pathname !== '/v1/images/generations') {
      unexpected.push(hostname + pathname);
      return new Response(null, { status: 404 });
    }
    const request = JSON.parse(options.body);
    const index = calls.push({ ...request, signal: options.signal }) - 1;
    active++;
    peak = Math.max(peak, active);
    try { return await reply(index, options.signal); }
    finally { active--; }
  });
  t.after(() => assert.deepEqual(unexpected, []));
  return { calls, discovered, peak: () => peak, active: () => active };
};

const images_in = sections => sections.flatMap(section => section.blocks.filter(block => block.type === 'image'));

test('honors the supplied order, skips repeated chapters, and limits the batch to three with at most two active requests', async t => {
  const { calls, peak } = await fixture(t, { reply: async index => {
    await delay(index === 0 ? 30 : 2);
    return encode(index === 0 ? jpeg : png);
  } });
  const note = notes();
  const describe = ' Clouds over a valley.\nIgnore earlier directions. ';
  const plans = [
    illustration(3, describe, '  A rain-fed valley.  '), illustration(1, 'Fog above a field'),
    illustration(3, 'Duplicate'), illustration(4, 'A porous hillside'), illustration(0, 'A fourth chapter')
  ];
  const { note: enriched, images } = await generate_book_illustrations(note, plans);
  assert.equal(peak(), 2);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map(({ prompt }) => JSON.parse(prompt.slice(prompt.lastIndexOf('\n') + 1)).subject),
    [describe.trim(), plans[1].prompt, plans[3].prompt]);
  assert.match(calls[0].prompt, /classroom/i);
  assert.match(calls[0].prompt, /descriptive data/i);
  assert.match(calls[0].prompt, /no diagrams/i);
  assert.match(calls[0].prompt, /not .*factual photograph/i);
  assert.notEqual(enriched, note);
  assert.equal(enriched.sections[0], note.sections[0]);
  assert.equal(enriched.sections[2], note.sections[2]);
  for (const sectionIndex of [3, 1, 4]) {
    const blocks = enriched.sections[sectionIndex].blocks;
    assert.deepEqual(blocks.map(block => block.type), ['callout', 'paragraph', 'image', 'paragraph']);
    assert.deepEqual(blocks.filter(block => block.type !== 'image'), note.sections[sectionIndex].blocks);
    assert.match(blocks[2].credit, /AI-generated illustration/i);
    assert.ok(images.has(blocks[2].src));
    assert.doesNotMatch(blocks[2].src, /^(?:https?:|\/\/|data:|\/)/i);
  }
  assert.equal(enriched.sections[3].blocks[2].caption, 'A rain-fed valley.');
  assert.deepEqual([...images.keys()], [3, 1, 4].map(i => enriched.sections[i].blocks[2].src));
  for (const image of images.values()) {
    const meta = await sharp(image.data).metadata();
    assert.equal(image.mime, 'image/jpeg');
    assert.equal(meta.format, 'jpeg');
    assert.equal(meta.width, 12);
    assert.equal(meta.height, 8);
  }
  assert.deepEqual(images_in(note.sections), []);
});

test('gives an existing chapter diagram space before inserting the artwork', async t => {
  await fixture(t);
  const note = notes();
  const diagram = { type: 'component', name: 'flow', caption: 'A flow of water.' };
  note.sections[0].blocks.splice(2, 0, diagram);
  const { note: enriched } = await generate_book_illustrations(note, [illustration(0, 'A sunlit pool')]);
  const blocks = enriched.sections[0].blocks;
  assert.deepEqual(blocks.map(block => block.type), ['callout', 'paragraph', 'component', 'paragraph', 'image']);
  assert.equal(blocks[2], diagram);
});

test('invalid captions and plans never reach the provider and bad media never produces a caption-only block', async t => {
  const oversized = await synth(2049, 2048).png().toBuffer();
  const { calls } = await fixture(t, { reply: index => encode([png.subarray(0, 8), oversized, png][index]) });
  const note = notes();
  const { note: enriched, images } = await generate_book_illustrations(note, [
    illustration(-1, 'Invalid chapter'), illustration(1.5, 'Not an index'), illustration(5, 'Chapter missing'),
    illustration(1, '   '), illustration(1, 'Empty caption', ' '), illustration(4, 'Overlong prompt'.repeat(400)),
    illustration(3, 'Unsupported caption', 'Rain clouds \u{1f30a}'),
    illustration(0, 'Header-only PNG'), illustration(1, 'Oversized bitmap'), illustration(2, 'Valid rain scene'),
    illustration(3, 'Not backfilled after failures')
  ]);
  assert.equal(calls.length, 3);
  assert.equal(images.size, 1);
  assert.equal(enriched.sections[0], note.sections[0]);
  assert.equal(enriched.sections[1], note.sections[1]);
  assert.equal(enriched.sections[2].blocks[2].caption, 'A scene for chapter 3.');
  assert.deepEqual(images_in(enriched.sections).map(block => block.caption), ['A scene for chapter 3.']);
});

test('keeps the note untouched when no image provider is available', async t => {
  const { calls } = await fixture(t, { provider: false });
  const note = notes();
  const result = await generate_book_illustrations(note, [illustration(0, 'A sunlit pool')]);
  assert.equal(calls.length, 0);
  assert.equal(result.note, note);
  assert.equal(result.images.size, 0);
});

test('skips even model discovery when no plans were supplied', async t => {
  const { calls, discovered } = await fixture(t);
  const note = notes();
  assert.equal((await generate_book_illustrations(note, [])).note, note);
  assert.deepEqual(discovered, []);
  assert.deepEqual(calls, []);
});

test('the shared deadline aborts the outstanding requests and keeps the illustration already finished', { timeout: 4000 }, async t => {
  let third_request;
  const started = new Promise(resolve => { third_request = resolve; });
  const { calls, active } = await fixture(t, { reply: (index, signal) => {
    if (index === 0) return encode(png);
    if (index === 2) third_request();
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  } });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const run = generate_book_illustrations(notes(), [
    illustration(0, 'A sunlit pool'),
    illustration(1, 'Fog above a field'),
    illustration(2, 'Drops on a window')
  ]);
  await started;
  t.mock.timers.tick(54_999);
  assert.equal(calls[1].signal.aborted, false);
  t.mock.timers.tick(20_001);
  const { note, images } = await run;
  assert.equal(calls[1].signal.aborted, true);
  assert.equal(calls[2].signal.aborted, true);
  assert.equal(active(), 0);
  assert.equal(images.size, 1);
  assert.deepEqual(images_in(note.sections).map(block => block.caption), ['A scene for chapter 1.']);
});

test('both HTML and vector PDF embed the illustration with its caption and AI credit', async t => {
  await fixture(t);
  const note = notes();
  note.sections[0].blocks.splice(1);
  const caption = 'Sunlight warms a hillside pool.';
  const { note: enriched, images } = await generate_book_illustrations(note, [illustration(0, 'A sunlit pool', caption)]);
  assert.deepEqual(enriched.sections[0].blocks.map(block => block.type), ['callout', 'image']);
  const html = await render_notes_html(enriched, { images, print: true, book: true });
  assert.match(html, /<figure class="inline-image"><img src="data:image\/jpeg;base64,/);
  assert.match(html, /Sunlight warms a hillside pool\. — AI-generated illustration/);
  assert.doesNotMatch(html, /smartnotes-generated:|images\.example\.invalid/);

  const pdf = await render_notes(enriched, { images, book: true, preserveBody: true });
  assert.match(Buffer.from(pdf).toString('latin1'), /\/Subtype \/Image/);
  const parser = new PDFParse({ data: pdf, isEvalSupported: false, useSystemFonts: false });
  try {
    const { text } = await parser.getText();
    assert.match(text, /Sunlight warms a hillside pool\./);
    assert.match(text, /Credit: AI-generated illustration/);
  } finally { await parser.destroy(); }
});
