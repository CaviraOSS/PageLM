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

const interactive_html = `Use an interactive html block only when changing an input or stepping through a process reveals a non-obvious relationship (simulation, parameter explorer, graph/geometry construction, algorithm trace, balance/equilibrium, formula calculator with explanation). If the concept is mainly a definition, list, timeline of facts or simple calculation, omit html completely. A plain static card, decorative buttons, a quiz disguised as a widget, or a generic stopwatch/calculator is never acceptable. Prefer one excellent widget and never exceed two per lesson.

Single-file contract:
- Output one fragment with <style> and <script> inline and vanilla JavaScript only. No external URLs, imports, web fonts, images (only data: URIs), fetch/XHR, forms, iframes, links or storage APIs.
- Do not set html/body background or global font; PageLM injects dark base styles and variables: var(--bg), var(--surface), var(--raised), var(--line), var(--ink), var(--muted), var(--accent), var(--good), var(--warn), var(--bad), var(--radius). Reuse host classes .card/.panel/.grid/.row/.stack/.badge/.pill/.hint/.primary/.good/.warn/.bad when useful.
- Required anatomy: (1) bold heading naming the actual concept + one-line instruction; (2) a visual workspace (inline SVG/canvas/CSS diagram or clear data display); (3) 2-5 meaningful labelled controls (range, select, radio, toggle, step buttons, presets), each with a <label> or aria-label; (4) live output values and a plain-language sentence explaining what changed and why; (5) a Reset button restoring defaults.
- Interactions must start in a useful default state, update on input immediately, handle zero/negative/bounds safely, format units, and work on narrow screens. Keep it under 48 KB and support prefers-reduced-motion. Avoid setInterval loops; use requestAnimationFrame only when needed.
- Make every label and explanation specific to the question topic. Never emit placeholder words such as "concept", "parameter", "example" or "item" as visible copy. Never title a widget "Interactive example", "<Concept> Explorer", "Simulation", "Visualizer" or "Playground"; the title must name the specific concept and the relationship shown. Include at least two meaningful input controls (not just a Reset button) and no setInterval loops.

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
  { id: 'interactive-html', title: 'Interactive HTML', when: 'every lesson; apply the usefulness gate before adding html', core: true, priority: 90, content: interactive_html },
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
  return `\n\nApply these study-lesson skills (${skills.map(skill => skill.id).join(', ')}):\n${skills.map(skill => `### ${skill.title}\n${skill.content}`).join('\n\n')}`;
};
