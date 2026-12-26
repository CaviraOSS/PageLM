import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFParse } from 'pdf-parse';
import { parse_notes, resolve_notes } from '../dist/modules/study/notes_schema.js';
import { research_assets_from } from '../dist/modules/ai/assets.js';
import { notes_html_safe } from '../dist/modules/study/notes_kit.js';
import { note_has_rich_blocks, note_uses_three, render_notes_html } from '../dist/modules/study/notes_html.js';
import { notes_validate_text, render_notes } from '../dist/modules/study/notes_pdf.js';
import { notes_text_values, vector_fallback_note } from '../dist/modules/study/smartnotes.js';
import { save_tts_settings, TtsSettingsError, tts_settings } from '../dist/modules/audio/tts_settings.js';

const tiny_png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lK3Y5wAAAABJRU5ErkJggg==', 'base64');

const rich_note = {
  format: 'html',
  title: 'Orbitals and bonding',
  subtitle: 'A visual revision guide',
  summary: 'Electron shells shape chemical bonding.',
  sections: [{
    heading: 'Structure',
    blocks: [
      { type: 'component', name: 'hero', props: { title: 'Atoms', subtitle: 'Inside the atom', badges: ['chemistry', '3D'] } },
      { type: 'component', name: 'orbit-viewer', props: { title: 'Shell model', shells: [{ orbit: 1, electrons: 2 }, { orbit: 2, electrons: 8 }] } },
      { type: 'component', name: 'bar-chart', props: { title: 'Electrons', items: [{ label: 'S', value: 2 }, { label: 'P', value: 6 }] } },
      { type: 'component', name: 'not-a-real-component', props: { title: 'Drop me' } },
      { type: 'html', title: 'Custom block', html: '<div style="border:1px solid #ccc;padding:8px"><strong>Custom HTML</strong><svg width="24" height="24"><circle cx="12" cy="12" r="9" fill="#0f766e"/></svg></div>' },
      { type: 'html', html: '<img src="file:///etc/passwd">' },
      { type: 'image', imageId: 'missing', caption: 'Missing image fallback caption' }
    ]
  }],
  keyTerms: [{ term: 'Orbital', definition: 'A region where an electron is likely found.' }],
  questions: [{ question: 'What is an orbital?', answer: 'A region of space around a nucleus.' }],
  imagePrompt: 'Abstract atomic orbitals illustration',
  diagram: { title: 'Concept map', nodes: [{ id: 'n', label: 'Nucleus' }, { id: 'e', label: 'Electrons' }], edges: [{ from: 'n', to: 'e', label: 'attract' }] }
};

test('rich smartnotes parses, canonicalizes components, and rejects unsafe content', () => {
  const parsed = parse_notes(JSON.stringify(rich_note));
  assert.ok(parsed);
  assert.equal(parsed.format, 'html');
  const resolved = resolve_notes(parsed, research_assets_from(null));
  const blocks = resolved.sections[0].blocks;
  const components = blocks.filter(block => block.type === 'component');
  assert.deepEqual(components.map(block => block.name), ['hero', 'orbit-3d', 'bar-chart']);
  assert.equal(blocks.filter(block => block.type === 'html').length, 1);
  assert.ok(blocks.some(block => block.type === 'paragraph' && block.text === 'Missing image fallback caption'));
  assert.equal(note_has_rich_blocks(resolved), true);
  assert.equal(note_uses_three(resolved), true);

  assert.equal(notes_html_safe('<div><strong>Safe</strong></div>'), true);
  assert.equal(notes_html_safe('<img src="file:///etc/passwd">'), false);
  assert.equal(notes_html_safe('<img src="https://example.com/a.png">'), false);
  assert.equal(notes_html_safe('<script>fetch("https://example.com")</script>'), false);
  assert.equal(notes_html_safe('<iframe src="about:blank"></iframe>'), false);
});

test('research assets keep detailed source metadata', () => {
  const assets = research_assets_from({
    query: 'orbitals', snippets: [], images: [], errors: [],
    sources: [{ id: 'S1', title: 'Orbitals', url: 'https://example.com/orbitals', domain: 'example.com', snippet: 'Short summary', excerpt: 'Longer excerpt of the source.' }]
  });
  assert.deepEqual(assets.sources[0], {
    id: 'S1', title: 'Orbitals', url: 'https://example.com/orbitals', domain: 'example.com',
    snippet: 'Short summary', excerpt: 'Longer excerpt of the source.'
  });
});

test('rich smartnotes HTML renders detailed sources and printable components', async () => {
  const parsed = parse_notes(JSON.stringify(rich_note));
  const resolved = resolve_notes(parsed, research_assets_from(null));
  const html = await render_notes_html(resolved, {
    theme: 'forest',
    image: { data: new Uint8Array(tiny_png), mime: 'image/png' },
    sources: [{ id: 'S1', title: 'Orbitals reference', url: 'https://example.com/orbitals', domain: 'example.com', snippet: 'A detailed source snippet.' }]
  });
  assert.match(html, /data-nk-three/);
  assert.match(html, /Custom HTML/);
  assert.match(html, /A detailed source snippet\./);
  assert.match(html, /example\.com/);
  assert.match(html, /Content-Security-Policy/);
});

test('native vector renderer typesets all rich components without a browser binary', async () => {
  const parsed = parse_notes(JSON.stringify(rich_note));
  const resolved = resolve_notes(parsed, research_assets_from(null));
  const bytes = Buffer.from(await render_notes(resolved, {
    theme: 'ocean',
    image: { data: new Uint8Array(tiny_png), mime: 'image/png' },
    sources: [{ id: 'S1', title: 'Orbitals reference', url: 'https://example.com/orbitals', domain: 'example.com', snippet: 'A detailed source snippet.' }]
  }));
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
  assert.match(bytes.toString('latin1'), /\/Subtype \/Image/);
  const parser = new PDFParse({ data: bytes, isEvalSupported: false, useSystemFonts: false });
  try {
    const text = (await parser.getText()).text;
    assert.match(text, /Orbitals and bonding/);
    assert.match(text, /Custom HTML/);
    assert.match(text, /A detailed source snippet/);
    assert.match(text, /Shell model/);
    assert.match(text, /Electrons/);
  } finally { await parser.destroy(); }
});

test('native renderer handles every notes component and paginates a large guide', async () => {
  const all_components = [
    { name: 'hero', props: { title: 'Complete kit', subtitle: 'Every layout', badges: ['one', 'two', 'three'] } },
    { name: 'keypoints', props: { title: 'Key points', items: ['Alpha', { title: 'Beta', text: 'Second point' }] } },
    { name: 'cards', props: { title: 'Cards', items: [{ title: 'Card A', text: 'Body A', tag: 'tag' }, { title: 'Card B', text: 'Body B' }, { title: 'Card C', text: 'Body C' }] } },
    { name: 'callout', props: { title: 'Careful', text: 'A caution note', tone: 'caution' } },
    { name: 'compare', props: { title: 'Compare', left: { title: 'Left', items: ['A', 'B'] }, right: { title: 'Right', items: ['C', 'D'] } } },
    { name: 'steps', props: { title: 'Steps', items: [{ title: 'First', text: 'Do one' }, { title: 'Second', text: 'Do two' }] } },
    { name: 'flow', props: { title: 'Flow', steps: ['Start', 'Middle', 'End', 'Finish'] } },
    { name: 'timeline', props: { title: 'Timeline', events: [{ date: '1900', title: 'Early', text: 'Start' }, { date: '2000', title: 'Modern', text: 'Later' }] } },
    { name: 'checklist', props: { title: 'Checklist', items: ['Alpha item', 'Beta item'] } },
    { name: 'quote', props: { text: 'A memorable line.', source: 'Author' } },
    { name: 'glossary', props: { title: 'Glossary', items: [{ term: 'Atom', definition: 'Basic unit.' }, { term: 'Bond', definition: 'Connection.' }] } },
    { name: 'code', props: { title: 'Code', language: 'js', code: 'const x = 1;\\nconsole.log(x);' } },
    { name: 'formula', props: { expression: 'E = mc²', note: 'Mass-energy equivalence.' } },
    { name: 'table', props: { title: 'Table', columns: ['A', 'B'], rows: [['1', '2'], ['3', '4']] } },
    { name: 'stats', props: { title: 'Stats', items: [{ value: '42', label: 'Answer', note: 'Meaning' }, { value: '7', label: 'Days' }, { value: '99%', label: 'Done' }] } },
    { name: 'progress', props: { title: 'Progress', items: [{ label: 'Reading', value: 65, note: 'Almost' }, { label: 'Review', value: 20 }] } },
    { name: 'tags', props: { title: 'Tags', items: ['alpha', 'beta', 'gamma', 'delta'] } },
    { name: 'faq', props: { title: 'FAQ', items: [{ question: 'Why?', answer: 'Because.' }] } },
    { name: 'quiz', props: { title: 'Quiz', items: [{ question: 'Pick one', options: ['Yes', 'No'], answer: 'Yes' }] } },
    { name: 'flashcards', props: { title: 'Cards', items: [{ front: 'Front', back: 'Back' }] } },
    { name: 'details', props: { title: 'Details', items: [{ title: 'Detail one', text: 'More text' }, { title: 'Detail two', text: 'More text' }] } },
    { name: 'bar-chart', props: { title: 'Bars', items: [{ label: 'A', value: 3 }, { label: 'B', value: 7 }], unit: 'u' } },
    { name: 'line-chart', props: { title: 'Line', points: [{ label: '1', value: 2 }, { label: '2', value: 5 }, { label: '3', value: 3 }], unit: 'u' } },
    { name: 'donut-chart', props: { title: 'Donut', items: [{ label: 'A', value: 3 }, { label: 'B', value: 7 }], unit: 'u' } },
    { name: 'concept-map', props: { title: 'Map', nodes: [{ id: 'a', label: 'One' }, { id: 'b', label: 'Two' }, { id: 'c', label: 'Three' }], edges: [{ from: 'a', to: 'b', label: 'links' }, { from: 'b', to: 'c' }] } },
    { name: 'matrix', props: { title: 'Matrix', xLabel: 'X', yLabel: 'Y', cells: [{ title: 'Q1', text: 'A' }, { title: 'Q2', text: 'B' }, { title: 'Q3', text: 'C' }, { title: 'Q4', text: 'D' }] } },
    { name: 'venn', props: { title: 'Venn', left: { title: 'Left', items: ['L1'] }, right: { title: 'Right', items: ['R1'] }, both: { title: 'Both', items: ['B1'] } } },
    { name: 'cycle', props: { title: 'Cycle', stages: [{ title: 'One', text: 'First phase' }, { title: 'Two', text: 'Second phase' }, { title: 'Three', text: 'Third phase' }] } },
    { name: 'pyramid', props: { title: 'Pyramid', levels: [{ label: 'Top', text: 'Peak' }, { label: 'Middle' }, { label: 'Base' }] } },
    { name: 'molecule-3d', props: { title: 'Molecule', atoms: [{ element: 'O', x: 0, y: 0, z: 0 }, { element: 'H', x: 1, y: 0.5, z: 0 }, { element: 'H', x: -1, y: 0.5, z: 0 }], bonds: [{ a: 0, b: 1 }, { a: 0, b: 2 }] } },
    { name: 'geometry-3d', props: { title: 'Solid', shape: 'cube', note: 'Wireframe' } },
    { name: 'orbit-3d', props: { title: 'Shells', shells: [{ orbit: 1, electrons: 2 }, { orbit: 2, electrons: 8 }] } },
    { name: 'vector-3d', props: { title: 'Vectors', vectors: [{ label: 'a', x: 1, y: 1, z: 0 }, { label: 'b', x: 0, y: 1, z: 1 }] } },
    { name: 'surface-3d', props: { title: 'Surface', shape: 'saddle' } },
    { name: 'lattice-3d', props: { title: 'Lattice', rows: 2, cols: 2, layers: 2, element: 'Na' } }
  ];
  const note = {
    format: 'html', title: 'Complete component kit', subtitle: 'All layouts', summary: 'Every component in one guide.',
    sections: (() => {
      const blocks = [...all_components.map(item => ({ type: 'component', ...item })), { type: 'html', title: 'Raw', html: '<div><h2>HTML heading</h2><p>HTML body text</p><ul><li>HTML item</li></ul></div>' }];
      return Array.from({ length: Math.ceil(blocks.length / 9) }, (_, index) => ({ heading: `Part ${index + 1}`, blocks: blocks.slice(index * 9, index * 9 + 9) }));
    })(),
    keyTerms: [{ term: 'Kit', definition: 'A set of components.' }], questions: [{ question: 'Does it render?', answer: 'Yes.' }],
    imagePrompt: 'Kit', diagram: { title: '', nodes: [], edges: [] }
  };
  const resolved = resolve_notes(parse_notes(JSON.stringify(note)), research_assets_from(null));
  assert.equal(resolved.sections.flatMap(section => section.blocks).filter(block => block.type === 'component').length, all_components.length);
  const bytes = Buffer.from(await render_notes(resolved, { theme: 'violet' }));
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
  assert.ok(bytes.length > 15000);
  const parser = new PDFParse({ data: bytes, isEvalSupported: false, useSystemFonts: false });
  try {
    const result = await parser.getText();
    assert.ok(result.total > 5, 'large guide should paginate across pages');
    for (const snippet of ['Complete component kit', 'Key points', 'Compare', 'Timeline', 'Donut', 'Matrix', 'Venn', 'Cycle', 'Pyramid', 'Molecule', 'Wireframe', 'Surface', 'La.{0,3}ice', 'HTML body text']) {
      assert.match(result.text, new RegExp(snippet, 'i'));
    }
  } finally { await parser.destroy(); }
});

test('rich smartnotes text validation includes visible raw HTML text and component props', async () => {
  const unsafeHtml = structuredClone(rich_note);
  unsafeHtml.sections[0].blocks = [{ type: 'html', html: '<div><strong>漢字</strong></div>' }];
  const htmlResolved = resolve_notes(parse_notes(JSON.stringify(unsafeHtml)), research_assets_from(null));
  assert.ok(notes_text_values(htmlResolved, []).includes('漢字'));
  await assert.rejects(() => notes_validate_text(notes_text_values(htmlResolved, [])), /unsupported characters/);

  const unsafeProp = structuredClone(rich_note);
  unsafeProp.sections[0].blocks = [{ type: 'component', name: 'hero', props: { title: '漢字' } }];
  const propResolved = resolve_notes(parse_notes(JSON.stringify(unsafeProp)), research_assets_from(null));
  await assert.rejects(() => notes_validate_text(notes_text_values(propResolved, [])), /unsupported characters/);
});

test('vector fallback converts rich components and raw HTML into printable blocks', async () => {
  const parsed = parse_notes(JSON.stringify(rich_note));
  assert.ok(parsed);
  const resolved = resolve_notes(parsed, research_assets_from(null));
  const fallback = vector_fallback_note(resolved);
  assert.equal('format' in fallback, false);
  const blocks = fallback.sections.flatMap(section => section.blocks);
  assert.ok(blocks.every(block => ['paragraph', 'callout', 'list', 'table', 'example', 'image'].includes(block.type)));
  const lists = blocks.filter(block => block.type === 'list');
  assert.ok(lists.some(block => block.items.some(item => item.includes('Atoms'))));
  assert.ok(lists.some(block => block.items.some(item => item.includes('Shell model'))));
  const paragraphs = blocks.filter(block => block.type === 'paragraph');
  const custom = paragraphs.find(block => block.text.includes('Custom HTML'));
  assert.ok(custom);
  assert.doesNotMatch(custom.text, /<strong>|<svg/);

  const bytes = Buffer.from(await render_notes(fallback, { theme: 'ocean' }));
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
  const parser = new PDFParse({ data: bytes, isEvalSupported: false, useSystemFonts: false });
  try {
    const text = (await parser.getText()).text;
    assert.match(text, /Orbitals and bonding/);
    assert.match(text, /Atoms/);
    assert.match(text, /Custom HTML/);
  } finally { await parser.destroy(); }
});

test('Gradium and other TTS providers can be configured without exposing secrets', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'pagelm-tts-'));
  try {
    const env = {};
    const initial = tts_settings(env);
    assert.equal(initial.active, 'edge');
    const gradium = initial.providers.find(provider => provider.id === 'gradium');
    assert.ok(gradium);
    assert.ok(gradium.fields.some(field => field.key === 'GRADIUM_API_KEY' && field.secret && field.required));
    assert.ok(gradium.fields.some(field => field.key === 'GRADIUM_VOICE_A' && field.required));
    assert.ok(gradium.fields.some(field => field.key === 'GRADIUM_VOICE_B' && field.required));
    assert.equal(gradium.configured, false);

    assert.throws(() => save_tts_settings({ provider: 'gradium', values: {} }, env, directory), TtsSettingsError);
    assert.throws(() => save_tts_settings({ provider: 'gradium', values: { GRADIUM_API_KEY: 'secret', GRADIUM_VOICE_A: 'bad voice!', GRADIUM_VOICE_B: 'voice_b' } }, env, directory), TtsSettingsError);

    const saved = save_tts_settings({
      provider: 'gradium',
      values: {
        GRADIUM_API_KEY: 'gradium-secret', GRADIUM_VOICE_A: 'voice_a', GRADIUM_VOICE_B: 'voice_b',
        GRADIUM_HOST: 'api.gradium.ai', GRADIUM_PADDING_BONUS: '-0.75', GRADIUM_TURN_GAP: '25',
        GRADIUM_REWRITE_RULES: 'en', GRADIUM_TIMEOUT_MS: '600000', GRADIUM_RETRIES: '5', GRADIUM_RETRY_DELAY_MS: '5000',
        IGNORED_KEY: 'drop me'
      }
    }, env, directory);
    assert.equal(saved.active, 'gradium');
    const active = saved.providers.find(provider => provider.id === 'gradium');
    assert.equal(active.configured, true);
    assert.equal(active.values.GRADIUM_API_KEY, null);
    assert.equal(active.values.GRADIUM_API_KEYSet, 'true');
    assert.equal(active.values.GRADIUM_VOICE_A, 'voice_a');
    assert.equal(active.values.GRADIUM_HOST, 'api.gradium.ai');
    const contents = await readFile(join(directory, '.env'), 'utf8');
    assert.match(contents, /^TTS_PROVIDER=gradium$/m);
    assert.match(contents, /^GRADIUM_API_KEY=gradium-secret$/m);
    assert.doesNotMatch(contents, /IGNORED_KEY/);

    // Leaving the password field blank keeps the stored key.
    const kept = save_tts_settings({ provider: 'gradium', values: { GRADIUM_API_KEY: '', GRADIUM_VOICE_A: 'voice_a', GRADIUM_VOICE_B: 'voice_b' } }, env, directory);
    assert.equal(kept.providers.find(provider => provider.id === 'gradium').configured, true);
    assert.match(await readFile(join(directory, '.env'), 'utf8'), /^GRADIUM_API_KEY=gradium-secret$/m);

    const edge = save_tts_settings({ provider: 'edge', values: { TTS_VOICE_EDGE: 'en-US-AvaNeural' } }, env, directory);
    assert.equal(edge.active, 'edge');
    assert.equal(edge.providers.find(provider => provider.id === 'edge').configured, true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
