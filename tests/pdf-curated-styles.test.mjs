import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFPage } from 'pdf-lib';
import { PDFParse } from 'pdf-parse';
import { notes_styles_payload, notes_style_layout_signature } from '../dist/modules/study/notes_styles.js';
import { notes_input, parse_notes, resolve_notes } from '../dist/modules/study/notes_schema.js';
import { render_notes } from '../dist/modules/study/notes_pdf.js';
import { research_assets_from } from '../dist/modules/ai/assets.js';

const featured = ['light-daylight', 'light-field-guide', 'dark-midnight', 'dark-carbon'];
const note = resolve_notes(parse_notes(JSON.stringify({
  format: 'html', title: 'The water cycle', subtitle: 'How water moves through Earth',
  summary: 'Water moves through the atmosphere, across the surface, and underground.',
  sections: [{ heading: 'From clouds to rivers', blocks: [
    { type: 'paragraph', text: 'Liquid water heats up and becomes water vapor. The difference matters.' },
    { type: 'callout', tone: 'tip', label: 'Remember', text: 'Evaporation can happen below boiling point.' },
    { type: 'table', columns: ['Process', 'Result'], rows: [['Condensation', 'Water droplets'], ['Precipitation', 'Rain or snow']] },
    { type: 'example', question: 'Why do clouds form?', explanation: 'Vapor cools and condenses on small particles.' },
    { type: 'component', name: 'table', props: { columns: ['Location', 'Example'], rows: [['Sea', 'Evaporation'], ['Land', 'Runoff']] } }
  ] }],
  keyTerms: [{ term: 'Condensation', definition: 'Change from a gas to a liquid.' }],
  questions: [{ question: 'What follows evaporation?', answer: 'Condensation.' }],
  imagePrompt: 'Water moving across a landscape.', diagram: { title: '', nodes: [], edges: [] }
})), research_assets_from(null));

test('curated Light and Dark styles are selectable and use different component layouts', () => {
  const catalog = notes_styles_payload();
  assert.deepEqual(catalog.styles.slice(0, featured.length).map(style => style.id), featured);
  assert.deepEqual(catalog.styles.slice(0, featured.length).map(style => style.category), ['Light', 'Light', 'Dark', 'Dark']);
  assert.equal(catalog.defaultStyle, featured[0]);
  assert.equal(new Set(featured.map(notes_style_layout_signature)).size, featured.length);
  for (const style of [...featured, 'editorial-classic']) assert.equal(notes_input.parse({ topic: 'Test topic', style }).style, style);
});

const luminance = ({ red, green, blue }) => [red, green, blue]
  .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
  .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);

test('light and dark PDF styles color every full page and keep table and callout text readable', async () => {
  const original = PDFPage.prototype.drawRectangle;
  const drawText = PDFPage.prototype.drawText;
  try {
    for (const style of featured) {
      const pages = new Map(), elements = [];
      PDFPage.prototype.drawRectangle = function (box) {
        if (box.color && (box.opacity ?? 1) === 1) {
          if (!pages.has(this)) pages.set(this, []);
          pages.get(this).push(box);
        }
        return original.call(this, box);
      };
      PDFPage.prototype.drawText = function (text, opts) {
        if (['Process', 'Result', 'Remember', 'Evaporation can happen below boiling point.', 'Location', 'Example'].includes(text)) {
          elements.push([this, text, opts]);
        }
        return drawText.call(this, text, opts);
      };
      const bytes = await render_notes(note, { theme: 'violet', style, date: new Date('2026-01-05T12:00:00Z') });
      for (const [page, boxes] of pages) {
        const background = boxes.findLast(box => box.x === 0 && box.y === 0 && box.width === page.getWidth() && box.height === page.getHeight());
        assert(background, `${style}: every page is painted`);
        const brightness = luminance(background.color);
        assert(style.startsWith('dark-') ? brightness < .06 : brightness > .8, `${style}: page luminance ${brightness}`);
      }
      assert.equal(elements.length, 6);
      for (const [page, text, { x, y, color, size }] of elements) {
        const py = y + size * .3;
        const fill = pages.get(page).findLast(box => x >= box.x && x <= box.x + box.width && py >= box.y && py <= box.y + box.height);
        assert(fill, `${style}: ${text} has a background`);
        const values = [luminance(fill.color), luminance(color)].sort((a, b) => a - b);
        assert((values[1] + .05) / (values[0] + .05) >= 4.5, `${style}: ${text} contrast`);
      }
      const parser = new PDFParse({ data: bytes });
      try {
        const { text } = await parser.getText();
        assert.match(text, /Evaporation can happen below boiling point/);
        assert.match(text, /The difference matters/);
      }
      finally { await parser.destroy(); }
    }
  } finally {
    Object.assign(PDFPage.prototype, { drawRectangle: original, drawText });
  }
});
