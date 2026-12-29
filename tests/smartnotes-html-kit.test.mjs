import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFParse } from 'pdf-parse';
import { notes_recipes, render_notes_recipe, notes_recipe_guide } from '../dist/modules/study/notes_recipes.js';
import { notes_component_text, is_notes_component } from '../dist/modules/study/notes_kit.js';
import { parse_notes, resolve_notes } from '../dist/modules/study/notes_schema.js';
import { render_notes_html } from '../dist/modules/study/notes_html.js';
import { render_smartnotes_pdf } from '../dist/modules/study/notes_export.js';
import { research_assets_from } from '../dist/modules/ai/assets.js';

const guide = blocks => resolve_notes(parse_notes(JSON.stringify({
  format: 'html', title: 'Proof and evidence', subtitle: '', summary: '',
  sections: [{ heading: 'Reason it through', blocks }], keyTerms: [], questions: [],
  imagePrompt: 'A visual study of mathematical proofs', diagram: { title: '', nodes: [], edges: [] }
})), research_assets_from(null));

test('at least 1,000 non-palette recipes render unique data contracts', () => {
  assert(notes_recipes.length >= 1000);
  assert.equal(new Set(notes_recipes.map(recipe => recipe.id)).size, notes_recipes.length);
  assert.equal(new Set(notes_recipes.map(recipe => [recipe.field_names.join(','), recipe.form].join('|'))).size, notes_recipes.length);
  for (const recipe of notes_recipes) {
    const markup = render_notes_recipe(recipe.id, Object.fromEntries(recipe.field_names.map((name, index) => [name, `Domain detail ${index + 1}.`])));
    assert(markup.includes(`data-recipe="${recipe.id}"`), recipe.id);
    assert.match(markup, /Domain detail 1/);
    assert.match(markup, /Domain detail 2/);
    assert(is_notes_component(recipe.id), recipe.id);
  }
  assert(notes_recipe_guide('Euclidean geometric proof').length < 7500);
  assert.match(notes_recipe_guide('Euclidean geometric proof'), /proof/);
});

test('closing and paired smart tags expand without running model markup', async () => {
  const note = guide([
    { type: 'component', name: '</worked-proof>', props: { title: 'Why it holds', claim: 'All even numbers are divisible by two.', premises: 'An integer n is fixed.', steps: [{ action: 'Start from 2n', reasoning: 'n is an integer.' }], result: 'The quotient is n.' } },
    { type: 'html', html: '<checklist-lab>{"title":"Lab notes","objective":"Record the starting mass","controls":"Keep conditions constant","checks":[{"task":"Tare the scale","criterion":"The display reads zero"}]}</checklist-lab>' },
    { type: 'html', html: '<p>Visible prose</p><script>window.testMarker = "Excluded from print";</script>' }
  ]);
  assert.deepEqual(note.sections[0].blocks.map(block => block.name), ['worked-proof', 'checklist-lab', undefined]);
  const html = await render_notes_html(note, { print: true, style: 'dark-midnight' });
  assert.match(html, /data-recipe="worked-proof"/);
  assert.match(html, /data-recipe="checklist-lab"/);
  assert.match(html, /Start from 2n/);
  assert.match(html, /The display reads zero/);
  assert.match(html, /Visible prose/);
  assert.match(html, /script-src 'none'/);
  assert.doesNotMatch(html, /<script|Excluded from print/);
  assert.match(notes_component_text('worked-proof', note.sections[0].blocks[0].props).join('\n'), /Start from 2n/);
});

test('recipe data is escaped and diagrams use static HTML or SVG', () => {
  const markup = render_notes_recipe('chart-experiment', { title: 'Known < text', metric: '<literal>', points: [{ label: 'Case A', value: 12 }, { label: 'Case B', value: 24 }], unit: 'mL' });
  assert.match(markup, /Known &lt; text/);
  assert.match(markup, /&lt;literal&gt;/);
  assert.match(markup, /Case B/);
  assert.match(markup, /24 mL/);
});

test('the printed concept map retains long node labels and uses the paper palette', async () => {
  const note = guide([{ type: 'component', name: 'concept-map', props: {
    title: 'Water balance', nodes: [{ id: 'a', label: 'Groundwater and stream discharge' }, { id: 'b', label: 'Valley runoff' }],
    edges: [{ from: 'a', to: 'b', label: 'feeds' }]
  } }]);
  const html = await render_notes_html(note, { print: true, style: 'dark-midnight' });
  assert.match(html, /<svg[^]*?Groundwater[^]*?stream discharge[^]*?<\/svg>/);
  assert.match(html, /<polyline points=/);
  assert.match(html, /fill="var\(--ink, #0f172a\)"/);
});

test('every print structure lays out its primary data, not just its heading', () => {
  const cases = {
    brief: { overview: 'Example content' },
    worked: { steps: [{ action: 'Example content' }] },
    compare: { left: { title: 'Example content' } },
    timeline: { events: [{ date: '2026', title: 'Example content' }] },
    matrix: { columns: ['Observation', 'Cause'], rows: [['Example content', 'A test']] },
    glossary: { terms: [{ term: 'Example content', definition: 'A definition' }] },
    annotated: { annotations: [{ anchor: 'Example content', comment: 'A note' }] },
    rubric: { criteria: [{ criterion: 'Example content', meets: 'Verified' }] },
    quiz: { questions: [{ question: 'What happened?', answer: 'Example content' }] },
    checklist: { checks: [{ task: 'Example content', criterion: 'A measurable condition' }] },
    chart: { points: [{ label: 'Example content', value: -12 }] },
    map: { branches: [{ label: 'Example content', relationship: 'part of' }] },
    journal: { entries: [{ prompt: 'Why?', response: 'Example content' }] },
    'error-bank': { errors: [{ mistake: 'Example content', correction: 'A correction' }] },
    decision: { options: [{ name: 'Example content', tradeoff: 'A trade-off' }] },
    evidence: { sources: [{ source: 'Example content', observation: 'Something observed' }] }
  };
  assert.deepEqual(new Set(Object.keys(cases)), new Set(notes_recipes.map(recipe => recipe.form)));
  for (const [form, props] of Object.entries(cases)) {
    assert.match(render_notes_recipe(`${form}-problem`, props), /Example content/, form);
  }
});

test('legacy native export preserves the text of a new HTML recipe', async () => {
  const bytes = await render_smartnotes_pdf(guide([
    { type: 'component', name: '</worked-proof>', props: {
      title: 'Why even numbers stay even', claim: 'The claim is testable.',
      steps: [{ action: 'Factor out two.', reasoning: 'The terms share a common factor.' }],
      result: 'The sum is divisible by two.'
    } }
  ]), { style: 'editorial-classic' });
  const pdf = new PDFParse({ data: bytes, isEvalSupported: false });
  try {
    const { text } = await pdf.getText();
    assert.match(text, /Factor out two/);
    assert.match(text, /The terms share a common factor/);
    assert.match(text, /The sum is divisible by two/);
  } finally { await pdf.destroy(); }
});
