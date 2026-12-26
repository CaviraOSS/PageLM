import { interactive_component_guide, interactive_component_prompt } from './components.ts';

export type lesson_skill = {
  id: string;
  title: string;
  when: string;
  core?: boolean;
  priority: number;
  match?: RegExp;
  content: string;
};

const lesson_design = `Design the lesson around one clear learning outcome.
- Open with a concrete introduction that answers the question directly in 2-3 sentences; no filler welcome or "in this lesson".
- Use 2-4 sections with specific headings named after the concept, not "Introduction" or "Overview". Each section adds a new idea.
- Connect blocks in a teaching order: explain (paragraph) -> make it visible (svg/canvas/interactive example/table) -> highlight the takeaway (callout) -> let the learner check themselves (example/question).
- Use tables only for real comparisons, lists only for genuinely parallel items, and callouts only for a key idea or a common misconception.
- Define important terms where they appear and end with 3-6 short active-recall questions that test understanding, not trivia.`;

const interactive_html = `EVERY response MUST include exactly one relevant interactive html block in a section — including greetings, brief replies, definitions, lists and timelines. Never omit the html block and never add more than one. Choose the most relevant component from the bundled catalog and build it around the actual question so the learner can manipulate an input, step through a process, sort/match ideas, or practise recall. A plain static card, decorative buttons, a generic placeholder or an off-topic widget is never acceptable.

PageLM's kit is bundled into every embed: window.PL plus polished dark components and tokens. Use it instead of rebuilding basic UI. Cards and buttons are borderless: separate surfaces with dark tone contrast and spacing, never white/gray outline borders; keep focus-visible outlines for accessibility:
- Tokens: var(--bg), var(--surface), var(--raised), var(--line), var(--ink), var(--muted), var(--accent), var(--good), var(--warn), var(--bad), var(--radius). Never set html/body background or global font; PageLM injects the dark base and kit stylesheet.
- Layout/content classes: .pl-card, .panel, .pl-grid, .pl-split, .pl-callout[data-tone="good|warn|bad"], .pl-kpi, .pl-meter, .pl-timeline, .pl-table-wrap, .pl-formula, .pl-badge, .pl-field / .pl-field-head, .pl-seg, .pl-toggle, .hint, .row, .stack.
- Declarative widgets (markup only; auto-mounted by the kit):
  * Stepper: <div data-pl="stepper"><div data-step>...</div><div data-step>...</div></div> — kit adds step counter, progress dots, Previous/Next/Restart.
  * Tabs: <div data-pl="tabs"><div class="pl-tablist"><button data-tab="a">A</button><button data-tab="b">B</button></div><section data-panel="a">...</section><section data-panel="b">...</section></div>.
  * Multiple-choice check: <div data-pl="choice" data-explain="Why the answer follows."><p class="pl-choice-q">Question</p><button data-option data-correct>Right</button><button data-option>Distractor</button></div> (optional data-feedback on a wrong option).
  * Reveal card: <div data-pl="reveal"><p class="pl-reveal-q">Prompt</p><div data-answer>Answer</div></div>.
  * Accordion: <details class="pl-accordion"><summary>Title</summary>...</details>; wrap several in <div data-pl="accordion" data-single> for one-open-at-a-time.
  * Hotspots: <div data-pl="hotspots"><!-- inline SVG diagram --><button data-hotspot style="left:40%;top:55%"><span class="pl-hotspot-tip">Label</span></button></div>.
- Preferred config-driven components (no JS needed; the kit runtime mounts them):
  * Markup: <section class="stack" data-pl="COMPONENT_ID"><script type="application/json" class="pl-config">{...JSON config...}</script></section>. Keep the JSON valid and escape any closing script tag. Every config needs a specific title and prompt plus real topic content.
  * Use the catalog below to pick the best id and the component guide for its exact config shape. Numeric and plot labs give designed sliders and explanations; the 3D scene components (molecule-viewer, solid-viewer, vector-3d, orbital-viewer, orbit-viewer, surface-3d) use the locally bundled Three.js for spatial structure and are preferred over custom scripts whenever 3D genuinely helps; choice/sort/sequence/match/flashcards/retrieval/confidence/steps/timeline/cloze/input/highlight/letter/checklist/priority/decision/proscons/concept labs cover recall, processes, sorting and evaluation; color-mixer, pixel-art and dice-lab cover playful exploration.
  * For greetings or brief replies, still emit one component — usually retrieval-practice or flashcards with real questions and answers from the reply and topic — and never use placeholder copy.
- Legacy declarative and scripted widgets remain available when no config component fits:
- Scripted widgets (call PL from your inline vanilla script):
  * PL.plot('#chart', { x:{min,max,label}, y:{min,max,label}, series:[{fn:x=>..., label, color}], points:[{x,y,label}], markers:[{x,label},{y,label}], height }) draws an accessible SVG chart with axes, ticks, legend and a hover probe; chart.update({...}) redraws live.
  * PL.bars('#bars', { labels:['A','B'], values:[3,5], format:v=>v+'%' }).
  * PL.three('#scene', (THREE, ctx) => { const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x58c7ff, roughness: .35, emissive: 0x58c7ff, emissiveIntensity: .12 })); ctx.add(mesh); return { update: (t) => { mesh.rotation.y = t * .45; } }; }, { height: 300, camera: [3, 2, 4], autoRotate: false, label: 'Icosahedron' }). ctx exposes scene, camera, renderer, add(), grid(), background(), onUpdate(), setCamera(); Three.js loads locally on demand — never add a script src or CDN, and use 3D only when spatial structure matters (molecules, orbitals, solids, geometry, vectors, fields). Use a vivid but harmonious palette (sky, amber, coral, violet, mint) with emissive accents on a deep dark stage. Match PageLM's design: dark graphite surfaces, no white/gray outline borders around cards or buttons (separate surfaces with background tones and spacing), and keep focus-visible outlines for accessibility.
  * PL.ticker((t, dt) => {...}, { root: '#sim' }) drives custom canvas/SVG animation and pauses offscreen/reduced-motion; PL.bind('#mass', '#massOut', { format: v => (+v).toFixed(1) + ' kg' }) wires inputs; PL.mount() re-runs declarative setup after changing DOM.

Single-file contract:
- Output one fragment with inline <style> and <script> only when needed and vanilla JavaScript only. No external URLs, imports, web fonts, images (only data: URIs), fetch/XHR, forms, iframes, links or storage APIs. Components come from the bundled window.PL kit.
- Required anatomy: (1) bold heading naming the actual concept + one-line instruction; (2) a visual workspace (PL.plot, PL.bars, PL.three, inline SVG/canvas/CSS diagram or clear data display); (3) 2-5 meaningful labelled controls (range, select, radio, toggle, step buttons, presets) with a <label> or aria-label, or a substantive kit widget such as stepper/choice/tabs; (4) live output values and a plain-language sentence explaining what changed and why; (5) a Reset button restoring defaults (stepper and choice include reset behavior).
- Interactions must start in a useful default state, update on input immediately, handle zero/negative/bounds safely, format units, and work on narrow screens. Keep it under 48 KB and support prefers-reduced-motion. Avoid setInterval loops; use PL.ticker or requestAnimationFrame only when needed.
- Make every label and explanation specific to the question topic. Never emit placeholder words such as "concept", "parameter", "example" or "item" as visible copy. Never title a widget "Interactive example", "<Concept> Explorer", "Simulation", "Visualizer" or "Playground"; the title must name the specific concept and the relationship shown. Include at least two meaningful input controls (not just a Reset button) or a substantial kit widget.

Reliable skeleton to adapt (replace all copy, the formula and visual with the real concept; this skeleton is not a finished lesson):
<section class="stack" aria-label="Slope explorer">
  <style>.meter{height:10px;border-radius:999px;background:var(--raised);overflow:hidden}.meter b{display:block;height:100%;background:var(--accent);transition:width .15s ease}</style>
  <div>
    <h2>Slope and steepness</h2>
    <p class="hint">Change the rise and run to see how the gradient responds.</p>
  </div>
  <div class="panel stack">
    <label for="rise">Rise (m)</label>
    <input id="rise" type="range" min="0" max="10" step="0.5" value="2">
    <label for="run">Run (m)</label>
    <input id="run" type="range" min="1" max="10" step="0.5" value="4">
    <div class="row"><output id="slope" aria-live="polite">0.50</output><span class="badge">gradient</span></div>
    <div class="meter" aria-hidden="true"><b id="bar"></b></div>
    <p class="hint" id="why"></p>
  </div>
  <div class="row"><button id="reset" class="primary" type="button">Reset</button></div>
  <script>
  (() => {
    const rise = document.getElementById('rise'), run = document.getElementById('run');
    const slope = document.getElementById('slope'), bar = document.getElementById('bar'), why = document.getElementById('why');
    const render = () => {
      const r = Number(rise.value), d = Number(run.value), m = r / d;
      slope.textContent = m.toFixed(2);
      bar.style.width = Math.min(100, m * 20) + '%';
      why.textContent = 'A rise of ' + r + ' m over a run of ' + d + ' m gives ' + r + ' / ' + d + ' = ' + m.toFixed(2) + '. Steeper lines have a larger gradient.';
    };
    rise.addEventListener('input', render);
    run.addEventListener('input', render);
    document.getElementById('reset').addEventListener('click', () => {
      rise.value = rise.defaultValue; run.value = run.defaultValue; render(); rise.focus();
    });
    render();
  })();
  </script>
</section>`;

const math_graph = `Math skill: for functions, equations, calculus, geometry and statistics, let parameters move and show the result live. Plot axes with labels/units on SVG or canvas, show the formula with substituted values, and include exact numeric readouts plus a one-sentence interpretation of the change (slope, area, intersection, spread). Use a prev/next step-through for symbolic derivations and show each step's rule. Use exact values for small cases and never invent random data.`;

const physics_science = `Science skill: model one core relationship with sliders or presets for physical inputs, display units, and update a diagram/canvas plus numeric outputs together. Show the governing formula, sign conventions and limiting cases, and explain the qualitative effect in plain language. For chemistry/biology, show particles, molecules, populations or feedback loops changing state, include reset, and avoid claiming false precision.`;

const cs_trace = `CS skill: use a deterministic step-through with Step, Back/Play and Reset controls, a highlighted array/tree/graph/stack showing the current state, a step counter, and a short note naming the invariant or operation at this step. Keep examples small enough to fit, show time/space complexity after the trace, and allow editing only a small safe input if validation is simple. Avoid unbounded loops and huge random tests.`;

const systems_timeline = `Systems and humanities skill: for economics/politics use manipulable curves, flows or balances with a visible equilibrium and a note explaining the shift; for history/philosophy use a stepped timeline or argument map with year/actor/claim and consequence at each step. Frame interpretations as perspectives where evidence is debated, never invent dates, quotes or statistics, and tie each step back to the lesson question.`;

export const lesson_skills: lesson_skill[] = [
  { id: 'lesson-design', title: 'Lesson design', when: 'every lesson', core: true, priority: 100, content: lesson_design },
  { id: 'interactive-html', title: 'Interactive HTML', when: 'every response; always include exactly one interactive html block', core: true, priority: 90, content: interactive_html },
  {
    id: 'math-graph', title: 'Math and graphs', when: 'math, algebra, calculus, geometry, statistics or plotting questions', priority: 80,
    match: /\b(?:math|maths|algebra|calculus|derivative|integral|function|equation|graph|geometry|triangle|circle|slope|parabola|polynomial|matrix|vector|trigonometry|sine|cosine|probability|statistics|mean|median|variance|distribution|theorem|fraction|logarithm|exponent|prime|ratio|percentage)\b/i,
    content: math_graph
  },
  {
    id: 'science-simulation', title: 'Science simulations', when: 'physics, chemistry or biology process questions', priority: 75,
    match: /\b(?:physics|force|motion|velocity|acceleration|projectile|momentum|gravity|pendulum|spring|energy|wave|frequency|circuit|voltage|current|resistance|optics|lens|magnet|pressure|temperature|gas|thermodynamics|chemistry|reaction|equilibrium|titration|acid|base|ph|bond|atom|molecule|mole|concentration|biology|cell|dna|gene|enzyme|photosynthesis|respiration|neuron|diffusion|osmosis|homeostasis|ecosystem|population|evolution|heart)\b/i,
    content: physics_science
  },
  {
    id: 'cs-trace', title: 'Algorithm traces', when: 'programming, algorithms, data structures or computer systems questions', priority: 70,
    match: /\b(?:algorithm|recursion|recursive|sort|sorting|search|binary search|data structure|array|stack|queue|tree|heap|hash|linked list|traversal|complexity|big o|programming|code|function call|pointer|memory|cache|thread|concurrency|database|sql|regex|compiler|state machine|network|packet|tcp|cpu|pipeline)\b/i,
    content: cs_trace
  },
  {
    id: 'systems-timeline', title: 'Systems and timelines', when: 'economics, history, politics, philosophy or ethics questions', priority: 60,
    match: /\b(?:economics|supply|demand|market|inflation|interest rate|gdp|tax|subsidy|tariff|trade|elasticity|opportunity cost|history|revolution|treaty|empire|civilization|war|election|constitution|politics|philosophy|ethics|argument|fallacy|rhetoric|timeline)\b/i,
    content: systems_timeline
  }
];

export const select_lesson_skills = (topic: string, limit = 1) => {
  const text = typeof topic === 'string' ? topic : '';
  const core = lesson_skills.filter(skill => skill.core);
  const matched = lesson_skills
    .filter(skill => !skill.core && skill.match)
    .map(skill => ({ skill, score: (text.match(new RegExp(skill.match!.source, 'gi')) || []).length }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score || b.skill.priority - a.skill.priority)
    .slice(0, limit)
    .map(item => item.skill);
  return [...core, ...matched];
};

export const lesson_skill_prompt = (topic: string) => {
  const skills = select_lesson_skills(topic);
  return `\n\nApply these study-lesson skills (${skills.map(skill => skill.id).join(', ')}):\n${skills.map(skill => `### ${skill.title}\n${skill.content}`).join('\n\n')}\n\n### Bundled interactive component catalog\n${interactive_component_guide()}\n\n${interactive_component_prompt()}`;
};
