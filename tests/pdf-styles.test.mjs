import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFParse } from 'pdf-parse';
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
