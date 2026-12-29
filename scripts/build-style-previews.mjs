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
import { render_smartnotes_html_pdf } from '../dist/modules/study/notes_export.js';
import { parse_notes, resolve_notes } from '../dist/modules/study/notes_schema.js';
import { notes_styles } from '../dist/modules/study/notes_styles.js';

const run = promisify(execFile);
const out = 'public/workspace-preview/style-previews';
const requested = new Set(process.argv.slice(2));
const targets = requested.size ? notes_styles.filter(({ id }) => requested.has(id)) : notes_styles;
if (requested.size && targets.length !== requested.size) throw new Error('Unknown SmartNotes style ID');
const sampleThemes = new Map([['light-daylight', 'ocean'], ['light-field-guide', 'forest'], ['dark-midnight', 'violet'], ['dark-carbon', 'graphite']]);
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
const curated = resolve_notes(parse_notes(JSON.stringify({
  ...sample,
  sections: [
    { heading: 'The three stages', blocks: [
      { type: 'component', name: '</worked-mechanism>', props: {
        title: 'Follow the energy', trigger: 'A cell has access to glucose and oxygen.',
        steps: [
          { action: 'Split glucose', reasoning: 'Glycolysis begins in the cytoplasm and yields a little ATP.' },
          { action: 'Transfer electrons', reasoning: 'The Krebs cycle loads electron carriers as carbon dioxide is released.' },
          { action: 'Make most of the ATP', reasoning: 'The electron transport chain builds a proton gradient that powers ATP synthase.' }
        ],
        result: 'The energy stored in glucose is transferred to ATP in stages.'
      } },
      { type: 'component', name: 'compare-physical-system', props: {
        title: 'Location changes what can happen',
        left: { title: 'Cytoplasm', items: ['Glycolysis', 'No mitochondrion required'] },
        right: { title: 'Mitochondrion', items: ['Krebs cycle and electron transport', 'A proton gradient drives ATP production'] },
        distinction: 'Stages in the mitochondrion depend on oxygen indirectly or directly.'
      } }
    ] },
    { heading: 'Check your understanding', blocks: [
      { type: 'component', name: 'quiz-retrieval', props: {
        title: 'Recall and explain', questions: [{ question: 'What drives ATP synthase?', answer: 'A proton gradient across the inner mitochondrial membrane.' }]
      } }
    ] }
  ]
})), research_assets_from(null));
const work = await mkdtemp(join(tmpdir(), 'style-previews-'));
await mkdir(out, { recursive: true });
const page = async (pdf, number, name) => {
  await run('pdftoppm', ['-r', '110', '-f', String(number), '-l', String(number), '-singlefile', '-png', pdf, name]);
  return sharp(await readFile(`${name}.png`)).resize(width, height).toBuffer();
};
try {
  for (const { id } of targets) {
    const pdf = join(work, `${id}.pdf`);
    const pickedTheme = sampleThemes.get(id);
    const options = { theme: pickedTheme ?? 'graphite', style: id, date: new Date(2026, 0, 5) };
    const bytes = pickedTheme ? await render_smartnotes_html_pdf(curated, options) : await render_notes(note, options);
    if (!bytes) throw new Error(`Chrome or Chromium is required to print ${id}; no substitute preview was written.`);
    await writeFile(pdf, bytes);
    const cover = await page(pdf, 1, join(work, `${id}-cover`)), inside = await page(pdf, pickedTheme ? 2 : 3, join(work, `${id}-inside`));
    await sharp({ create: { width: width * 2, height, channels: 3, background: '#fff' } })
      .composite([{ input: cover, left: 0, top: 0 }, { input: inside, left: width, top: 0 }])
      .webp({ quality: 80 }).toFile(join(out, `${id}.webp`));
  }
} finally { await rm(work, { recursive: true, force: true }); }
console.log(`${targets.length} style previews written to ${out}`);
