import assert from 'node:assert/strict';
import { answer_schema, lesson_prompt, parse_answer, resolve_answer } from '../dist/modules/ai/answer.js';
import { interactive_html_quality, interactive_html_relevant, interactive_html_safe } from '../dist/modules/ai/assets.js';
import { lesson_skill_prompt, lesson_skills, select_lesson_skills } from '../dist/modules/ai/skills.js';
import { empty_assets } from '../dist/modules/ai/assets.js';
import { research_context } from '../dist/modules/web/research.js';
import { interactive_component_ids, interactive_config_component_ids, interactive_component_guide, interactive_component_prompt } from '../dist/modules/ai/components.js';

const good_html = `<section class="stack" aria-label="Slope explorer">
<style>.meter{height:10px}.meter b{display:block;height:100%;background:var(--accent)}</style>
<div><h2>Slope and steepness</h2><p class="hint">Change rise and run to see how gradient responds.</p></div>
<div class="panel stack">
<label for="rise">Rise (m)</label><input id="rise" type="range" min="0" max="10" step="0.5" value="2">
<label for="run">Run (m)</label><input id="run" type="range" min="1" max="10" step="0.5" value="4">
<div class="row"><output id="slope" aria-live="polite">0.50</output><span class="badge">gradient</span></div>
<div class="meter" aria-hidden="true"><b id="bar"></b></div><p class="hint" id="why"></p>
</div>
<div class="row"><button id="reset" class="primary" type="button">Reset</button></div>
<script>(() => {
const rise = document.getElementById('rise'), run = document.getElementById('run');
const slope = document.getElementById('slope'), bar = document.getElementById('bar'), why = document.getElementById('why');
const render = () => { const r = Number(rise.value), d = Number(run.value), m = r / d;
slope.textContent = m.toFixed(2); bar.style.width = Math.min(100, m * 20) + '%';
why.textContent = 'A rise of ' + r + ' m over a run of ' + d + ' m gives ' + r + ' / ' + d + ' = ' + m.toFixed(2) + '.';
};
rise.addEventListener('input', render); run.addEventListener('input', render);
document.getElementById('reset').addEventListener('click', () => { rise.value = rise.defaultValue; run.value = run.defaultValue; render(); rise.focus(); });
render(); })();</script></section>`;

const static_card = `<div class="card"><h2>Slope</h2><p>Slope is rise over run. This is an important concept in mathematics.</p><button>Reset</button></div>`;
const tiny_script = `<div class="card"><h2>Slope</h2><p>Slope is rise over run and measures steepness of a line in geometry.</p><input type="range" aria-label="Rise"><button>Reset</button><script>console.log(1)</script></div>`;

assert.equal(interactive_html_safe(good_html), true);
assert.equal(interactive_html_safe('<a href="javascript:alert(1)">x</a>'), false);
assert.equal(interactive_html_quality(good_html), true);
assert.equal(interactive_html_quality(static_card), false);
assert.equal(interactive_html_quality(tiny_script), false);
assert.equal(interactive_html_relevant(good_html, 'Explain derivative slope and steepness'), true);
assert.equal(interactive_html_relevant(good_html, 'Explain photosynthesis light reactions'), false);

const kit_declarative = `<section class="stack" aria-label="Projectile launch angles">
<div><span class="pl-badge">Kinematics</span><h2>Projectile launch angles</h2><p class="hint">Step through the launch process and check which angle maximises range on level ground without air resistance.</p></div>
<div data-pl="stepper"><div data-step><h3>Resolve the launch</h3><p>Horizontal velocity stays constant while gravity changes only the vertical velocity.</p></div><div data-step><h3>Compare ranges</h3><p>Range depends on sin(2θ), so 45 degrees maximises range when air resistance is ignored.</p></div></div>
<div data-pl="choice" data-explain="Range peaks at 45 degrees."><p class="pl-choice-q">Which launch angle gives maximum range?</p><button type="button" data-option>30°</button><button type="button" data-option data-correct>45°</button><button type="button" data-option>60°</button></div>
<details class="pl-accordion"><summary>Effect of gravity</summary><p>Gravity accelerates the projectile downward at about 9.8 m/s².</p></details>
</section>`;
const kit_incomplete = `<section class="stack"><div><h2>Projectile launch angles</h2><p>${'This widget has a single tab and no live controls, so it cannot be interactive. '.repeat(10)}</p></div><div data-pl="tabs"><button type="button" data-tab="only">Only tab</button><section data-panel="only"><p>Projectile range depends on the launch angle and speed.</p></section></div></section>`;
const kit_three = `<section class="stack" aria-label="Hydrogen orbital shapes">
<div><span class="pl-badge">Atomic structure</span><h2>Hydrogen orbital shapes</h2><p class="hint">Change the principal quantum number and orbital tilt to compare the size and orientation of the orbital.</p></div>
<div id="orbital-scene"></div>
<div class="panel stack">
<label for="level">Principal quantum number</label><input id="level" type="range" min="1" max="4" step="1" value="2">
<label for="tilt">Orbital tilt (degrees)</label><input id="tilt" type="range" min="0" max="90" step="5" value="30">
<div class="row"><output id="radius" aria-live="polite">2.0 a0</output><span class="badge">orbital</span></div>
</div>
<script>(() => {
const level = document.getElementById('level'), tilt = document.getElementById('tilt'), radius = document.getElementById('radius');
let mesh = null;
const render = () => { radius.textContent = Number(level.value).toFixed(1) + ' a0'; if (mesh) { mesh.scale.setScalar(Number(level.value)); mesh.rotation.z = Number(tilt.value) * Math.PI / 180; } };
const scene = PL.three('#orbital-scene', (THREE, ctx) => { mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshStandardMaterial({ color: ctx.colors[0], roughness: 0.4 })); ctx.add(mesh, ctx.grid(8, 12)); return { update: render }; }, { height: 280, label: 'Hydrogen orbital surface' });
level.addEventListener('input', render); tilt.addEventListener('input', render); render();
})();</script></section>`;
assert.equal(interactive_html_quality(kit_declarative), true);
assert.equal(interactive_html_quality(kit_incomplete), false);
assert.equal(interactive_html_quality(kit_three), true);
assert.equal(interactive_html_safe(kit_three), true);
assert.equal(interactive_html_safe(kit_declarative), true);

const kit_config = `<section class="stack" data-pl="cloze-passage"><script type="application/json" class="pl-config">{"title":"Photosynthesis light reactions","prompt":"Fill each blank to trace how chloroplasts capture light energy and build glucose.","passage":"Chlorophyll absorbs {{light energy}} in the {{thylakoid}} membrane, while the Calvin cycle fixes {{carbon dioxide}}.","choices":["light energy","thylakoid","carbon dioxide","glycolysis"]}</script></section>`;
const kit_malformed = kit_config.replace('"choices"', '"choices": bad');
const kit_missing_answer = `<section class="stack" data-pl="quiz-check"><script type="application/json" class="pl-config">{"title":"Photosynthesis check","prompt":"Choose the site of the light-dependent reactions.","options":[{"text":"Thylakoid membrane"},{"text":"Stroma"}]}</script></section>`;
const kit_script_mismatch = `<section class="stack" data-pl="retrieval-practice"></section><section class="stack" data-pl="quiz-check"><script type="application/json" class="pl-config">{"title":"Photosynthesis","prompt":"Test recall of chloroplast structure and glucose production.","items":[{"question":"Where is chlorophyll?","answer":"In the thylakoid membrane."},{"question":"What does the Calvin cycle make?","answer":"Glucose."}]}</script></section>`;
assert.equal(interactive_html_safe(kit_config), true);
assert.equal(interactive_html_quality(kit_config), true);
assert.equal(interactive_html_relevant(kit_config, 'Explain photosynthesis light-dependent reactions and the Calvin cycle'), true);
assert.equal(interactive_html_relevant(kit_config, 'Explain derivative slope and steepness'), false);
assert.equal(interactive_html_quality(kit_malformed), false);
assert.equal(interactive_html_quality(kit_missing_answer), false);
assert.equal(interactive_html_quality(kit_script_mismatch), false);
assert.equal(interactive_component_ids.size >= 100, true);
assert.equal(interactive_config_component_ids.size >= 100, true);
const catalog = interactive_component_prompt();
assert.match(catalog, /slope-lab/);
assert.match(catalog, /retrieval-practice/);
assert.match(catalog, /concept-map/);
assert.match(interactive_component_guide(), /data-pl="COMPONENT_ID"/);
assert.match(interactive_component_guide(), /Never omit the html block/);

assert.equal(lesson_skills.length >= 5, true);
assert.deepEqual(select_lesson_skills('Explain projectile motion').map(skill => skill.id), ['lesson-design', 'interactive-html', 'science-simulation']);
assert.deepEqual(select_lesson_skills('Trace quicksort recursion').map(skill => skill.id), ['lesson-design', 'interactive-html', 'cs-trace']);
assert.deepEqual(select_lesson_skills('Derivative of x squared').map(skill => skill.id), ['lesson-design', 'interactive-html', 'math-graph']);
assert.deepEqual(select_lesson_skills('Supply and demand equilibrium').map(skill => skill.id), ['lesson-design', 'interactive-html', 'systems-timeline']);
const prompt = lesson_prompt('Explain projectile motion');
assert.ok(prompt.startsWith('Return only a JSON object for a study lesson'));
assert.match(prompt, /Apply these study-lesson skills \(lesson-design, interactive-html, science-simulation\)/);
assert.match(prompt, /var\(--accent\)/);
assert.match(prompt, /Reliable skeleton to adapt/);
assert.match(prompt, /window\.PL/);
assert.match(prompt, /PL\.three/);
assert.match(prompt, /Bundled interactive component catalog/);
assert.match(prompt, /EVERY response MUST include exactly one relevant interactive html block/i);
const kit_solid = `<section class="stack" data-pl="solid-viewer"><script type="application/json" class="pl-config">{"title":"Platonic solids","prompt":"Rotate the cube, tetrahedron and octahedron to compare faces, edges and vertices.","shapes":["cube","tetrahedron","octahedron"]}</script><p>Compare how each solid's faces meet at corners.</p></section>`;
const kit_molecule_bad = `<section class="stack" data-pl="molecule-viewer"><script type="application/json" class="pl-config">{"title":"Methane geometry","prompt":"Inspect the tetrahedral arrangement of hydrogen atoms around carbon.","atoms":[{"element":"C","x":0,"y":0,"z":0},{"element":"H","x":1,"y":1,"z":1}],"bonds":[{"a":0,"b":5}]}</script><p>Bond index out of range should be rejected.</p></section>`;
const kit_orbit_good = `<section class="stack" data-pl="orbit-viewer"><script type="application/json" class="pl-config">{"title":"Inner solar system","prompt":"Watch Earth and Mars orbit the Sun and compare their orbital periods.","central":"Sun","bodies":[{"name":"Earth","radius":2.2,"size":0.28,"speed":0.7},{"name":"Mars","radius":3.3,"size":0.22,"speed":0.42}]}</script><p>Raise time speed to compare the two orbits.</p></section>`;
assert.equal(interactive_html_quality(kit_solid), true);
assert.equal(interactive_html_quality(kit_orbit_good), true);
assert.equal(interactive_html_quality(kit_molecule_bad), false);
assert.equal(interactive_component_ids.has('molecule-viewer'), true);
assert.equal(interactive_component_ids.has('solid-viewer'), true);
assert.equal(interactive_component_ids.has('vector-3d'), true);
assert.equal(interactive_component_ids.has('orbital-viewer'), true);
assert.equal(interactive_component_ids.has('orbit-viewer'), true);
assert.equal(interactive_component_ids.has('surface-3d'), true);
assert.match(interactive_component_prompt(), /molecule-viewer/);
assert.match(interactive_component_prompt(), /surface-3d/);
assert.match(interactive_component_guide(), /three/i);
assert.match(prompt, /1-3 of the most relevant candidates/);
assert.match(prompt, /clickable source link/);
assert.match(prompt, /molecule-viewer/);

const multi_image_assets = {
  images: new Map([
    ['I1', { imageId: 'I1', src: '/api/v1/media/a.jpg', alt: 'Slope diagram', caption: 'A steep slope diagram', credit: 'Example', sourceUrl: 'https://example.com/a' }],
    ['I2', { imageId: 'I2', src: '/api/v1/media/b.jpg', alt: 'Gradient triangle', caption: 'Gradient triangle', credit: 'Example', sourceUrl: 'https://example.com/b' }],
    ['I3', { imageId: 'I3', src: '/api/v1/media/c.jpg', alt: 'Rise over run', caption: 'Rise over run', credit: 'Example', sourceUrl: 'https://example.com/c' }],
    ['I4', { imageId: 'I4', src: '/api/v1/media/d.jpg', alt: 'Extra slope', caption: 'Extra slope', credit: 'Example', sourceUrl: 'https://example.com/d' }]
  ]),
  sources: []
};
const plain_answer = {
  title: 'Slope lesson', introduction: 'Slope is rise over run.', terms: ['slope'],
  sections: [{ heading: 'Gradient', blocks: [{ type: 'paragraph', text: 'Rise over run measures steepness.' }] }],
  questions: []
};
const with_images = resolve_answer(JSON.stringify(plain_answer), multi_image_assets, 'Explain slope and gradient');
const attached = with_images.sections.flatMap(section => section.blocks).filter(block => block.type === 'image');
assert.equal(attached.length, 3);
assert.equal(new Set(attached.map(block => block.imageId)).size, 3);
assert.equal(attached.every(block => block.sourceUrl && block.src.startsWith('/api/v1/media/')), true);
const already_has_two = { ...plain_answer, sections: [{ heading: 'Gradient', blocks: [
  { type: 'paragraph', text: 'Rise over run measures steepness.' },
  { type: 'image', imageId: 'I1', caption: 'First annotated slope' },
  { type: 'image', imageId: 'I2', caption: 'Second annotated slope' }
] }] };
const topped_up = resolve_answer(JSON.stringify(already_has_two), multi_image_assets, 'Explain slope and gradient');
const topped_images = topped_up.sections.flatMap(section => section.blocks).filter(block => block.type === 'image');
assert.equal(topped_images.length, 3);
assert.equal(new Set(topped_images.map(block => block.imageId)).size, 3);
assert.equal(topped_images[0].caption, 'First annotated slope');

assert.match(lesson_skill_prompt('photosynthesis'), /science-simulation/);

const answer = {
  title: 'Slope lesson', introduction: 'Slope is rise over run.', terms: ['slope'],
  sections: [{
    heading: 'Gradient', blocks: [
      { type: 'paragraph', text: 'Rise over run.' },
      { type: 'html', title: 'Slope and steepness', html: good_html, caption: 'Move the sliders.' },
      { type: 'html', title: 'Off topic widget', html: good_html.replaceAll('Slope and steepness', 'Photosynthesis light reactions').replaceAll('slope', 'photosynthesis').replaceAll('gradient', 'chlorophyll').replaceAll('steepness', 'light reactions'), caption: 'Wrong topic.' },
      { type: 'html', title: 'Interactive example', html: good_html },
      { type: 'html', title: 'Static slope card', html: static_card }
    ]
  }],
  questions: []
};
assert.equal(answer_schema.safeParse(answer).success, true);
const resolved = resolve_answer(JSON.stringify(answer), empty_assets(), 'Explain slope and gradient');
assert.equal(resolved.sections[0].blocks.filter(block => block.type === 'html').length, 1);
assert.equal(resolved.sections[0].blocks.find(block => block.type === 'html').title, 'Slope and steepness');

const two_sections = {
  ...answer,
  sections: [answer.sections[0], { ...answer.sections[0], heading: 'Second gradient' }]
};
const capped = resolve_answer(JSON.stringify(two_sections), empty_assets(), 'Explain slope and gradient');
assert.equal(capped.sections.flatMap(section => section.blocks).filter(block => block.type === 'html').length, 1);

assert.match(prompt, /interactive html block/i);
assert.match(prompt, /image_candidates/);

const no_html_answer = { ...answer, sections: [{ heading: 'Gradient', blocks: [{ type: 'paragraph', text: 'Rise over run measures steepness.' }] }] };
const ensured = resolve_answer(JSON.stringify(no_html_answer), empty_assets(), 'Explain slope and gradient');
const ensured_html = ensured.sections[0].blocks.filter(block => block.type === 'html');
assert.equal(ensured_html.length, 1);
assert.equal(interactive_html_safe(ensured_html[0].html), true);
assert.equal(interactive_html_quality(ensured_html[0].html), true);
assert.match(ensured_html[0].html, /data-pl="retrieval-practice"/);
assert.match(ensured_html[0].html, /class="pl-config"/);
assert.equal(interactive_html_relevant(ensured_html[0].html, 'Explain slope and gradient Slope lesson Rise over run measures steepness. Gradient slope', ensured_html[0].title), true);

const image_assets = {
  images: new Map([['I1', { imageId: 'I1', src: '/api/v1/media/a.jpg', alt: 'Slope diagram', caption: 'A steep slope diagram', credit: 'Example' }]]),
  sources: [{ title: 'Slope reference', url: 'https://example.com/slope' }]
};
const with_image = resolve_answer(JSON.stringify(no_html_answer), image_assets, 'Explain slope and gradient');
assert.equal(with_image.sections[0].blocks.some(block => block.type === 'image' && block.src === '/api/v1/media/a.jpg'), true);
assert.equal(with_image.sources[0].url, 'https://example.com/slope');

const long_context = research_context({
  query: 'slope',
  snippets: [],
  sources: Array.from({ length: 4 }, (_, i) => ({ id: `S${i + 1}`, title: `Source ${i + 1}`, url: `https://example.com/${i + 1}`, domain: 'example.com', snippet: 'snippet '.repeat(80), excerpt: 'excerpt '.repeat(240) })),
  images: [{ id: 'img', mime: 'image/jpeg', data: new Uint8Array(), src: '/api/v1/media/img.jpg', title: 'Slope diagram', description: 'A graph of slope', creator: 'Author', credit: 'Author', license: 'CC', licenseUrl: 'https://example.com/license', sourceUrl: 'https://example.com/source', source: 'example', refId: 'I1' }],
  errors: []
}, { maxChars: 900 });
assert.match(long_context, /<image_candidates/);
assert.match(long_context, /\[I1\] Slope diagram/);
assert.match(long_context, /<\/web_research>/);

const invalid = JSON.stringify({ title: 'x', introduction: 'x', sections: [{ heading: 'x', blocks: [{ type: 'table', columns: ['a', 'b'], rows: [['a']] }] }], terms: [], questions: [] });
assert.equal(parse_answer(invalid, false), null);

const deck = count => Array.from({ length: count }, (_, index) => ({ question: `Question ${index}`, answer: `Answer ${index}` }));
assert.equal(answer_schema.safeParse({ ...answer, flashcards: [] }).success, true);
assert.equal(answer_schema.safeParse({ ...answer, flashcards: deck(10) }).success, true);
assert.equal(answer_schema.safeParse({ ...answer, flashcards: deck(9) }).success, false);
assert.equal(answer_schema.safeParse({ ...answer, flashcards: deck(16) }).success, false);
assert.equal(answer_schema.safeParse({ ...answer, flashcards: [...deck(9), { question: 'Question 0', answer: 'Duplicate' }] }).success, false);
assert.match(prompt, /flashcards/i);
const with_cards = resolve_answer(JSON.stringify({ ...answer, flashcards: deck(10) }), empty_assets(), 'Explain slope and gradient');
assert.equal(with_cards.flashcards.length, 10);
assert.equal(with_cards.flashcards[0].tag, 'Slope lesson');
console.log('lesson skills and html quality checks passed');

assert.match(prompt, /4 to 6 focused sections/);
assert.match(prompt, /900 to 1400 words/);
assert.match(prompt, /Never answer with only a brief summary/);
assert.match(prompt, /borderless/i);
assert.doesNotMatch(prompt, /true-black monochrome look/);
