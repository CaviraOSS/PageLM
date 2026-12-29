import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFParse } from 'pdf-parse';
import { PDFPage } from 'pdf-lib';
import {
  default_notes_style, notes_style_ids, notes_style_layout_signature, notes_style_spec,
  notes_styles, notes_styles_payload, resolve_notes_style
} from '../dist/modules/study/notes_styles.js';
import { notes_input, parse_notes, resolve_notes } from '../dist/modules/study/notes_schema.js';
import { research_assets_from } from '../dist/modules/ai/assets.js';
import { render_notes } from '../dist/modules/study/notes_pdf.js';

const base_note = {
  format: 'html', title: 'Cell respiration', subtitle: 'A compact revision guide', summary: 'Cells release energy through glycolysis, the Krebs cycle and oxidative phosphorylation.',
  sections: [{
    heading: 'The three stages',
    blocks: [
      { type: 'paragraph', text: 'Respiration transfers energy from glucose to ATP through a series of controlled reactions.' },
      { type: 'list', title: 'Key stages', items: ['Glycolysis happens in the cytoplasm.', 'The Krebs cycle runs in the mitochondrial matrix.', 'Oxidative phosphorylation uses the electron transport chain.'] },
      { type: 'callout', label: 'Exam tip', text: 'Always state where each stage occurs as well as what it produces.', tone: 'tip' },
      { type: 'table', columns: ['Stage', 'Location', 'Yield'], rows: [['Glycolysis', 'Cytoplasm', '2 ATP'], ['Krebs cycle', 'Matrix', '2 ATP'], ['Electron transport', 'Inner membrane', '34 ATP']] },
      { type: 'example', question: 'Why does cyanide stop aerobic respiration?', explanation: 'It blocks cytochrome oxidase in the electron transport chain, so protons cannot be pumped.' }
    ]
  }],
  keyTerms: [{ term: 'ATP', definition: 'The universal energy currency of cells.' }],
  questions: [{ question: 'Where does glycolysis occur?', answer: 'In the cytoplasm.' }],
  imagePrompt: 'A clean editorial diagram of a mitochondrion.',
  diagram: { title: 'Respiration map', nodes: [{ id: 'g', label: 'Glucose' }, { id: 'p', label: 'Pyruvate' }, { id: 'a', label: 'ATP' }], edges: [{ from: 'g', to: 'p', label: 'glycolysis' }, { from: 'p', to: 'a', label: 'oxidation' }] }
};

const resolved = resolve_notes(parse_notes(JSON.stringify(base_note)), research_assets_from(null));

test('notes style catalog exposes at least one hundred distinct selectable styles', () => {
  const payload = notes_styles_payload();
  assert.equal(payload.ok, true);
  assert.ok(notes_styles.length >= 100, `expected >=100 styles, got ${notes_styles.length}`);
  assert.equal(new Set(notes_styles.map(style => style.id)).size, notes_styles.length);
  assert.equal(new Set(notes_styles.map(style => style.name)).size, notes_styles.length);
  assert.equal(payload.styles.length, notes_styles.length);
  assert.ok(payload.styles.every(style => style.id && style.name && style.category && style.description));
  assert.ok(payload.styles.some(style => style.id === payload.defaultStyle));
  assert.ok(new Set(notes_styles.map(style => style.category)).size >= 10);
  assert.ok(new Set(notes_styles.map(style => notes_style_layout_signature(notes_style_spec(style.id)))).size >= 100);
});

test('notes input resolves default, auto and explicit style ids and rejects unknown ones', () => {
  assert.equal(notes_input.parse({ topic: 'Photosynthesis' }).style, default_notes_style);
  assert.equal(notes_input.parse({ topic: 'Photosynthesis', style: 'auto' }).style, default_notes_style);
  const chosen = notes_styles.find(style => style.id !== default_notes_style).id;
  assert.equal(notes_input.parse({ topic: 'Photosynthesis', style: chosen }).style, chosen);
  assert.equal(notes_input.safeParse({ topic: 'Photosynthesis', style: 'not-a-real-style' }).success, false);
  assert.equal(resolve_notes_style(''), default_notes_style);
  assert.ok(notes_style_ids.has(chosen));
});

test('styles materially change rendered PDF output while preserving note content', async () => {
  const tokens = [...notes_style_ids];
  const samples = [default_notes_style, tokens[Math.floor(tokens.length * 0.25)], tokens[Math.floor(tokens.length * 0.5)], tokens[Math.floor(tokens.length * 0.75)], tokens[tokens.length - 1]];
  const outputs = new Map();
  for (const style of samples) {
    const bytes = await render_notes(resolved, { theme: 'ocean', style });
    assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), '%PDF');
    outputs.set(style, Buffer.from(bytes));
  }
  assert.equal(new Set([...outputs.values()].map(bytes => bytes.toString('base64'))).size, samples.length);
  const parser = new PDFParse({ data: outputs.get(samples[0]) });
  const text = (await parser.getText()).text;
  await parser.destroy();
  assert.match(text, /Cell respiration/);
  assert.match(text, /The three stages/);
  assert.match(text, /Exam tip/);
  assert.match(text, /Electron transport/);
  assert.match(text, /Where does glycolysis occur/);
});

const luminance = ({ red, green, blue }) => [red, green, blue]
  .map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);

// Records every line of text with its position and the opaque fill behind it.
const record_text = async render => {
  const { drawText, drawRectangle } = PDFPage.prototype, fills = new Map(), texts = [];
  PDFPage.prototype.drawRectangle = function (options) {
    if (options.color && (options.opacity ?? 1) === 1) fills.set(this, [...(fills.get(this) || []), options]);
    return drawRectangle.call(this, options);
  };
  PDFPage.prototype.drawText = function (text, options) {
    const { x, y, size, font, color, opacity = 1 } = options, px = x + 1, py = y + size * 0.3;
    const behind = (fills.get(this) || []).findLast(fill => px >= fill.x && px <= fill.x + fill.width && py >= fill.y && py <= fill.y + fill.height);
    texts.push({ text, size, opacity, x, right: x + font.widthOfTextAtSize(text, size), page_width: this.getWidth(), ratio: contrast(color, behind?.color ?? { red: 1, green: 1, blue: 1 }) });
    return drawText.call(this, text, options);
  };
  try { await render(); } finally { Object.assign(PDFPage.prototype, { drawText, drawRectangle }); }
  return texts;
};

test('every style keeps text on the page, and titles and table headers readable', async () => {
  const columns = base_note.sections[0].blocks.find(block => block.type === 'table').columns;
  const off_page = [], faint = [], rendered = new Map();
  for (const style of notes_style_ids) {
    const texts = await record_text(() => render_notes(resolved, { theme: 'graphite', style }));
    rendered.set(style, texts);
    for (const { text, x, right, page_width } of texts) if (x < 0 || right > page_width) off_page.push(`${style}: ${text}`);
    const headers = texts.filter(({ text }) => columns.includes(text));
    assert.equal(headers.length, columns.length, `${style} draws each table header once`);
    for (const { text, ratio } of headers) if (ratio < 4.5) faint.push(`${style}: ${text} ${ratio.toFixed(1)}:1`);
  }
  const faint_titles = texts => texts.filter(({ size, opacity, ratio }) => size >= 15 && opacity === 1 && ratio < 3).map(({ text }) => text).join('');
  for (const style of notes_style_ids) {
    const tinted = ['accent', 'light'].includes(notes_style_spec(style).display);
    for (const theme of tinted ? ['graphite', 'ocean', 'forest', 'sunset', 'violet'] : ['graphite']) {
      const title = faint_titles(theme === 'graphite' ? rendered.get(style) : await record_text(() => render_notes(resolved, { theme, style })));
      if (title) faint.push(`${style} (${theme}): ${title}`);
    }
  }
  assert.deepEqual(off_page, []);
  assert.deepEqual(faint, []);
});
