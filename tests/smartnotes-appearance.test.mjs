import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFPage } from 'pdf-lib';
import { notes_input, parse_notes } from '../dist/modules/study/notes_schema.js';
import { render_notes_html } from '../dist/modules/study/notes_html.js';
import { render_notes } from '../dist/modules/study/notes_pdf.js';
import { notes_appearance_palette, notes_color_contrast } from '../dist/modules/study/notes_appearance.js';

const note = parse_notes(JSON.stringify({
  format: 'html', title: 'City wind patterns', subtitle: '', summary: 'Comparing streets at the same time of day.',
  sections: [{ heading: 'Street observations', blocks: [{ type: 'callout', label: 'Check conditions', tone: 'tip', text: 'Record the wind direction.' }] }],
  imagePrompt: 'A plan view of city streets', diagram: { title: '', nodes: [], edges: [] }, keyTerms: [], questions: []
}));

test('PDF appearance options validate independently of the selected layout', () => {
  const appearance = { surface: 'mild-dark', design: 'nothing', accent: '#2277FF' };
  const result = notes_input.parse({ topic: 'City wind', style: 'editorial-classic', appearance });
  assert.equal(result.style, 'editorial-classic');
  assert.deepEqual(result.appearance, { ...appearance, accent: '#2277ff' });
  for (const bad of [{ accent: 'red' }, { accent: '#444' }, { accent: '#125698\n' }, { surface: 'system' }, { design: 'unknown' }, { extra: true }]) {
    assert(!notes_input.safeParse({ topic: 'City wind', appearance: bad }).success);
  }
  assert(notes_input.safeParse({ topic: 'City wind' }).success);
});

test('chosen colors remain visible and meet text contrast even at the extremes', () => {
  for (const surface of ['white', 'mild-dark', 'dark']) {
    for (const accent of ['#ffffff', '#000000', '#ff00ff', '#ffff00', '#4f86f7']) {
      const palette = notes_appearance_palette('#ffffff', '#174d9a', { surface, accent });
      assert.equal(palette.accent_raw, accent);
      assert(notes_color_contrast(palette.accent, palette.bg) >= 4.5);
      assert(notes_color_contrast(palette.accent, palette.card) >= 4.5);
      assert(notes_color_contrast(palette.accent, palette.accent_soft) >= 4.5);
      assert(notes_color_contrast(palette.on_accent, palette.accent) >= 4.5);
    }
  }
});

test('the three design families render in HTML and white and mild-dark change the PDF paper', async () => {
  const designs = [
    { design: 'liquid-glass', surface: 'mild-dark', motif: 'print-glass-arches', paper: '#242830' },
    { design: 'nothing', surface: 'dark', motif: 'print-nothing-dots', paper: '#0f1115' },
    { design: 'material', surface: 'white', motif: 'print-material-shapes', paper: '#ffffff' }
  ];
  for (const { design, surface, motif, paper } of designs) {
    const html = await render_notes_html(note, { print: true, style: 'dark-carbon', appearance: { design, surface, accent: '#e85185' } });
    assert.match(html, new RegExp(`data-notes-design="${design}"`));
    assert.match(html, new RegExp(`class="${motif}"`));
    assert.match(html, new RegExp(`@page[^}]*background:${paper}`));
    assert.match(html, /--custom-accent:#e85185/);
  }
  const fill = PDFPage.prototype.drawRectangle;
  const fills = [];
  PDFPage.prototype.drawRectangle = function (box) {
    if (box.x === 0 && box.y === 0 && box.width === this.getWidth() && box.height === this.getHeight()) fills.push(box.color);
    return fill.call(this, box);
  };
  try {
    await render_notes(note, { style: 'editorial-classic', appearance: { surface: 'mild-dark' } });
    assert(fills.length >= 2);
    assert(fills.every(c => Math.round(c.red * 255) === 36 && Math.round(c.green * 255) === 40 && Math.round(c.blue * 255) === 48));
  } finally { PDFPage.prototype.drawRectangle = fill; }
});
