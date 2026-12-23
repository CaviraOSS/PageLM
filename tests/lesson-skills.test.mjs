import assert from 'node:assert/strict';
import { answer_schema, lesson_prompt, parse_answer, resolve_answer } from '../dist/modules/ai/answer.js';
import { interactive_html_quality, interactive_html_relevant, interactive_html_safe } from '../dist/modules/ai/assets.js';
import { lesson_skill_prompt, lesson_skills, select_lesson_skills } from '../dist/modules/ai/skills.js';
import { empty_assets } from '../dist/modules/ai/assets.js';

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
assert.equal(capped.sections.flatMap(section => section.blocks).filter(block => block.type === 'html').length, 2);

const invalid = JSON.stringify({ title: 'x', introduction: 'x', sections: [{ heading: 'x', blocks: [{ type: 'table', columns: ['a', 'b'], rows: [['a']] }] }], terms: [], questions: [] });
assert.equal(parse_answer(invalid, false), null);
console.log('lesson skills and html quality checks passed');
