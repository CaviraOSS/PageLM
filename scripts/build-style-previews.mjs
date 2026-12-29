// Renders the SmartNotes style pictures from the real PDF renderer, so each one shows what that style produces.
// Run after changing notes_styles.ts or notes_pdf.ts: npm run build:backend && node scripts/build-style-previews.mjs
// Needs pdftoppm (poppler-utils).
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { research_assets_from } from '../dist/modules/ai/assets.js';
import { render_notes } from '../dist/modules/study/notes_pdf.js';
import { parse_notes, resolve_notes } from '../dist/modules/study/notes_schema.js';
import { notes_styles } from '../dist/modules/study/notes_styles.js';

const run = promisify(execFile);
const out = 'public/workspace-preview/style-previews';
const width = 360, height = 466;
const sample = {
  format: 'html', title: 'Cell respiration', subtitle: 'A compact revision guide', summary: 'Cells release energy from glucose in three controlled stages.',
  sections: [{
    heading: 'The three stages',
    blocks: [
      { type: 'paragraph', text: 'Respiration moves energy from glucose to ATP through a series of controlled reactions, each in its own part of the cell.' },
      { type: 'list', title: 'Key stages', items: ['Glycolysis happens in the cytoplasm.', 'The Krebs cycle runs in the matrix.', 'Electron transport uses the inner membrane.'] },
      { type: 'callout', label: 'Exam tip', text: 'Say where each stage happens as well as what it makes.', tone: 'tip' },
      { type: 'table', columns: ['Stage', 'Location', 'Yield'], rows: [['Glycolysis', 'Cytoplasm', '2 ATP'], ['Krebs cycle', 'Matrix', '2 ATP'], ['Electron transport', 'Inner membrane', '34 ATP']] },
      { type: 'example', question: 'Why does cyanide stop aerobic respiration?', explanation: 'It blocks the electron transport chain, so protons cannot be pumped.' }
    ]
  }],
  keyTerms: [{ term: 'ATP', definition: 'The energy currency of cells.' }],
  questions: [{ question: 'Where does glycolysis occur?', answer: 'In the cytoplasm.' }],
  imagePrompt: 'A mitochondrion.',
  diagram: { title: 'Map', nodes: [{ id: 'g', label: 'Glucose' }, { id: 'a', label: 'ATP' }], edges: [{ from: 'g', to: 'a', label: 'makes' }] }
};
const note = resolve_notes(parse_notes(JSON.stringify(sample)), research_assets_from(null));
const work = await mkdtemp(join(tmpdir(), 'style-previews-'));
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const page = async (pdf, number, name) => {
  await run('pdftoppm', ['-r', '110', '-f', String(number), '-l', String(number), '-singlefile', '-png', pdf, name]);
  return sharp(await readFile(`${name}.png`)).resize(width, height).toBuffer();
};
try {
  for (const { id } of notes_styles) {
    const pdf = join(work, `${id}.pdf`);
    await writeFile(pdf, await render_notes(note, { theme: 'graphite', style: id, date: new Date(2026, 0, 5) }));
    const cover = await page(pdf, 1, join(work, `${id}-cover`)), inside = await page(pdf, 3, join(work, `${id}-inside`));
    await sharp({ create: { width: width * 2, height, channels: 3, background: '#fff' } })
      .composite([{ input: cover, left: 0, top: 0 }, { input: inside, left: width, top: 0 }])
      .webp({ quality: 80 }).toFile(join(out, `${id}.webp`));
  }
} finally { await rm(work, { recursive: true, force: true }); }
console.log(`${notes_styles.length} style previews written to ${out}`);
