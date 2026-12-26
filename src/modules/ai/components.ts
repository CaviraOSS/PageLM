// Catalog of every component bundled with the PageLM lesson kit.
// The browser runtime lives in public/workspace-preview/lesson-kit.js and
// lesson-kit-components.js, which mounts `[data-pl="<id>"]` from script.pl-config.
export type interactive_component_kind =
  | 'numeric' | 'plot' | 'choice' | 'sort' | 'sequence' | 'match' | 'flashcards'
  | 'steps' | 'cloze' | 'input' | 'timeline' | 'checklist' | 'priority' | 'decision'
  | 'proscons' | 'confidence' | 'retrieval' | 'concept' | 'letter' | 'color'
  | 'pixel' | 'dice' | 'highlight' | 'three' | 'legacy';

export type interactive_component = {
  id: string;
  name: string;
  group: string;
  kind: interactive_component_kind;
  hint: string;
  config_driven: boolean;
};

const entry = (id: string, name: string, group: string, kind: interactive_component_kind, hint: string): interactive_component => ({
  id, name, group, kind, hint, config_driven: kind !== 'legacy'
});

export const interactive_components: interactive_component[] = [
  // Numerical labs: fixed formula + sliders; config {title, prompt, values?}
  entry('slope-lab', 'Slope lab', 'Numerical labs', 'numeric', 'Rise and run sliders reveal gradient and angle.'),
  entry('ohms-law', 'Ohm’s law', 'Numerical labs', 'numeric', 'Voltage and resistance sliders reveal current and power.'),
  entry('density-lab', 'Density lab', 'Numerical labs', 'numeric', 'Mass and volume sliders reveal density and sinking or floating.'),
  entry('force-lab', 'Force and acceleration', 'Numerical labs', 'numeric', 'Force and mass sliders reveal acceleration.'),
  entry('kinetic-energy', 'Kinetic energy', 'Numerical labs', 'numeric', 'Mass and speed sliders reveal kinetic energy.'),
  entry('potential-energy', 'Gravitational potential energy', 'Numerical labs', 'numeric', 'Mass and height sliders reveal stored energy.'),
  entry('ideal-gas', 'Ideal gas law', 'Numerical labs', 'numeric', 'Moles, temperature and volume sliders reveal pressure.'),
  entry('dilution-lab', 'Dilution lab', 'Numerical labs', 'numeric', 'Stock concentration and volumes reveal final concentration.'),
  entry('ph-explorer', 'pH explorer', 'Numerical labs', 'numeric', 'A pH slider reveals hydrogen-ion concentration and acidity.'),
  entry('half-life-lab', 'Half-life lab', 'Numerical labs', 'numeric', 'Initial amount and elapsed half-lives reveal remaining material.'),
  entry('compound-interest', 'Compound interest', 'Numerical labs', 'numeric', 'Principal, rate and time sliders reveal interest and balance.'),
  entry('probability-lab', 'Probability lab', 'Numerical labs', 'numeric', 'Favourable and total outcomes reveal probability and odds.'),
  entry('speed-lab', 'Speed lab', 'Numerical labs', 'numeric', 'Distance and time sliders reveal speed and pace.'),
  entry('momentum-lab', 'Momentum lab', 'Numerical labs', 'numeric', 'Mass and velocity sliders reveal momentum and kinetic energy.'),
  entry('wave-speed-lab', 'Wave speed lab', 'Numerical labs', 'numeric', 'Frequency and wavelength sliders reveal wave speed and period.'),
  entry('lens-lab', 'Lens equation', 'Numerical labs', 'numeric', 'Object distance and focal length reveal image distance and magnification.'),
  entry('torque-lab', 'Torque lab', 'Numerical labs', 'numeric', 'Force and lever-arm sliders reveal torque.'),
  entry('pressure-lab', 'Pressure lab', 'Numerical labs', 'numeric', 'Force and area sliders reveal pressure.'),
  entry('molarity-lab', 'Molarity lab', 'Numerical labs', 'numeric', 'Moles and solution volume sliders reveal molarity.'),
  entry('rectangle-lab', 'Rectangle lab', 'Numerical labs', 'numeric', 'Width and height sliders reveal area, perimeter and diagonal.'),
  entry('circle-lab', 'Circle lab', 'Numerical labs', 'numeric', 'A radius slider reveals diameter, circumference and area.'),
  entry('triangle-angle-lab', 'Triangle angle sum', 'Numerical labs', 'numeric', 'Two angles reveal the third angle of a triangle.'),
  entry('pythagoras-lab', 'Pythagoras lab', 'Numerical labs', 'numeric', 'Two legs reveal the hypotenuse, perimeter and area.'),
  entry('percent-change-lab', 'Percent change', 'Numerical labs', 'numeric', 'Old and new values reveal change and percent change.'),
  entry('ratio-lab', 'Ratio scaler', 'Numerical labs', 'numeric', 'Two parts and a multiplier reveal scaled values and simplest ratio.'),
  entry('metric-converter', 'Metric converter', 'Numerical labs', 'numeric', 'Kilometres reveal miles, metres and feet.'),
  entry('temperature-lab', 'Temperature converter', 'Numerical labs', 'numeric', 'Celsius reveals Fahrenheit and Kelvin.'),
  entry('voltage-divider', 'Voltage divider', 'Numerical labs', 'numeric', 'Input voltage and two resistors reveal output voltage.'),
  entry('work-lab', 'Work at an angle', 'Numerical labs', 'numeric', 'Force, distance and angle sliders reveal work done.'),
  entry('spring-energy', 'Spring energy', 'Numerical labs', 'numeric', 'Spring constant and extension reveal force and stored energy.'),

  // Function plots: fixed function family + sliders; config {title, prompt, values?}
  entry('linear-grapher', 'Linear grapher', 'Function plots', 'plot', 'Slope and intercept sliders redraw a line.'),
  entry('quadratic-grapher', 'Quadratic grapher', 'Function plots', 'plot', 'Coefficients redraw a parabola and reveal roots and vertex.'),
  entry('sine-grapher', 'Sine grapher', 'Function plots', 'plot', 'Amplitude, frequency and phase sliders redraw a sine wave.'),
  entry('exponential-grapher', 'Exponential grapher', 'Function plots', 'plot', 'Initial value and rate sliders redraw exponential growth or decay.'),
  entry('logistic-grapher', 'Logistic grapher', 'Function plots', 'plot', 'Capacity, rate and starting value redraw an S-curve.'),
  entry('decay-grapher', 'Decay grapher', 'Function plots', 'plot', 'Initial value and rate sliders redraw exponential decay.'),
  entry('projectile-plot', 'Projectile trajectory', 'Function plots', 'plot', 'Speed, launch angle and gravity redraw the trajectory.'),
  entry('cooling-curve', 'Newton cooling curve', 'Function plots', 'plot', 'Temperatures and cooling rate redraw the temperature curve.'),
  entry('titration-curve', 'Titration curve', 'Function plots', 'plot', 'Concentration and pKa redraw the pH titration curve.'),
  entry('enzyme-curve', 'Enzyme activity curve', 'Function plots', 'plot', 'Temperature and optimum redraw the activity bell curve.'),
  entry('normal-curve', 'Normal distribution', 'Function plots', 'plot', 'Mean and standard deviation redraw the normal curve.'),
  entry('harmonic-plot', 'Damped harmonic motion', 'Function plots', 'plot', 'Amplitude, frequency and damping redraw the oscillation.'),
  entry('ohmic-plot', 'Ohmic current-voltage plot', 'Function plots', 'plot', 'Resistance and voltage redraw the current-voltage line.'),
  entry('population-plot', 'Population growth plot', 'Function plots', 'plot', 'Growth rate, starting population and capacity redraw the curve.'),

  // Choice engines: config {title, prompt, options:[{text, correct, feedback?}], explain}
  entry('quiz-check', 'Quick quiz check', 'Checks and quizzes', 'choice', 'One multiple-choice question with instant feedback.'),
  entry('exit-ticket', 'Exit ticket', 'Checks and quizzes', 'choice', 'A single end-of-lesson check with explanation.'),
  entry('true-false', 'True or false', 'Checks and quizzes', 'choice', 'A statement with true/false choices and explanation.'),
  entry('misconception-check', 'Misconception check', 'Checks and quizzes', 'choice', 'Spot the misconception among plausible statements.'),
  entry('vocab-quiz', 'Vocabulary quiz', 'Checks and quizzes', 'choice', 'Choose the best meaning for a key term.'),
  entry('formula-chooser', 'Formula chooser', 'Checks and quizzes', 'choice', 'Choose the formula that fits the situation.'),
  entry('cause-picker', 'Cause picker', 'Checks and quizzes', 'choice', 'Choose the best cause or explanation.'),
  entry('prediction-check', 'Prediction check', 'Checks and quizzes', 'choice', 'Predict an outcome, then check the reasoning.'),
  entry('multi-select', 'Select all that apply', 'Checks and quizzes', 'choice', 'Choose every correct option, then check.'),
  entry('odd-one-out', 'Odd one out', 'Checks and quizzes', 'choice', 'Find the item that does not belong and explain why.'),

  // Sorting: config {title, prompt, bins:[string], items:[{text, bin}]}
  entry('categorize', 'Categorize', 'Sorting and grouping', 'sort', 'Place each item in the correct category.'),
  entry('sort-bins', 'Sort into bins', 'Sorting and grouping', 'sort', 'Sort items into labelled groups.'),
  entry('evidence-sorter', 'Evidence sorter', 'Sorting and grouping', 'sort', 'Sort evidence into supporting and opposing groups.'),
  entry('pros-cons-sort', 'Pros and cons sorter', 'Sorting and grouping', 'sort', 'Sort points into benefits and drawbacks.'),
  entry('primary-secondary-sort', 'Primary vs secondary', 'Sorting and grouping', 'sort', 'Sort examples into primary and secondary groups.'),
  entry('fact-opinion-sort', 'Fact vs opinion', 'Sorting and grouping', 'sort', 'Sort statements into facts and opinions.'),
  entry('cause-effect-sort', 'Cause vs effect', 'Sorting and grouping', 'sort', 'Sort statements into causes and effects.'),
  entry('examples-non-examples', 'Examples vs non-examples', 'Sorting and grouping', 'sort', 'Sort cases into examples and non-examples.'),

  // Sequencing: config {title, prompt, items:[string]}
  entry('steps-sequencer', 'Order the steps', 'Ordering and sequences', 'sequence', 'Arrange process steps into the correct order.'),
  entry('timeline-order', 'Timeline order', 'Ordering and sequences', 'sequence', 'Arrange events chronologically.'),
  entry('pipeline-order', 'Pipeline order', 'Ordering and sequences', 'sequence', 'Arrange stages of a pipeline or workflow.'),
  entry('paragraph-order', 'Paragraph order', 'Ordering and sequences', 'sequence', 'Arrange sentences into a coherent paragraph.'),
  entry('event-order', 'Event order', 'Ordering and sequences', 'sequence', 'Put events in the order they occur.'),
  entry('derivation-order', 'Derivation order', 'Ordering and sequences', 'sequence', 'Arrange derivation steps logically.'),
  entry('sentence-builder', 'Sentence builder', 'Ordering and sequences', 'sequence', 'Arrange words into a correct sentence.'),
  entry('word-order', 'Word order', 'Ordering and sequences', 'sequence', 'Reorder words or phrases into the right sequence.'),

  // Matching: config {title, prompt, pairs:[{left, right}]}
  entry('matching-pairs', 'Matching pairs', 'Matching', 'match', 'Match each item on the left with its partner on the right.'),
  entry('match-terms', 'Match terms', 'Matching', 'match', 'Match terms with their meanings.'),
  entry('match-symbols', 'Match symbols', 'Matching', 'match', 'Match symbols with what they represent.'),
  entry('match-examples', 'Match examples', 'Matching', 'match', 'Match concepts with concrete examples.'),
  entry('match-causes', 'Match causes', 'Matching', 'match', 'Match causes with their effects.'),
  entry('match-formulas', 'Match formulas', 'Matching', 'match', 'Match quantities with their formulas.'),
  entry('match-meaning', 'Match meaning', 'Matching', 'match', 'Match words or phrases with their meaning.'),
  entry('match-processes', 'Match processes', 'Matching', 'match', 'Match processes with their descriptions.'),

  // Flashcards and self-assessment
  entry('flashcard-deck', 'Flashcard deck', 'Flashcards and recall', 'flashcards', 'Flip through cards, reveal answers and move at your own pace.'),
  entry('term-cards', 'Term cards', 'Flashcards and recall', 'flashcards', 'Flip cards pairing terms with definitions.'),
  entry('formula-cards', 'Formula cards', 'Flashcards and recall', 'flashcards', 'Flip cards pairing quantities with formulas.'),
  entry('qa-cards', 'Question and answer cards', 'Flashcards and recall', 'flashcards', 'Flip cards pairing questions with answers.'),
  entry('cloze-cards', 'Cloze cards', 'Flashcards and recall', 'flashcards', 'Flip cards with a missing-word prompt and answer.'),
  entry('rapid-recall', 'Rapid recall', 'Flashcards and recall', 'flashcards', 'A compact deck for quick retrieval practice.'),
  entry('retrieval-practice', 'Retrieval practice', 'Flashcards and recall', 'retrieval', 'Answer a question, reveal the answer and rate your recall.'),
  entry('confidence-check', 'Confidence check', 'Flashcards and recall', 'confidence', 'Rate confidence in each topic and find the weakest area.'),

  // Step-through components
  entry('worked-example', 'Worked example', 'Step-through', 'steps', 'Step through a worked solution one move at a time.'),
  entry('socratic-steps', 'Socratic steps', 'Step-through', 'steps', 'Step through guiding questions and reasoning.'),
  entry('derivation-steps', 'Derivation steps', 'Step-through', 'steps', 'Step through a derivation and see each rule.'),
  entry('debug-steps', 'Debugging steps', 'Step-through', 'steps', 'Step through finding and fixing a bug.'),
  entry('scenario-branch', 'Scenario steps', 'Step-through', 'steps', 'Step through a scenario and its consequences.'),
  entry('case-study-steps', 'Case study steps', 'Step-through', 'steps', 'Step through a case study and its analysis.'),
  entry('timeline-scrubber', 'Timeline scrubber', 'Step-through', 'timeline', 'Scrub a slider through a sequence of events.'),
  entry('event-chain', 'Event chain', 'Step-through', 'timeline', 'Click through a chain of connected events.'),

  // Cloze, input and word work
  entry('cloze-passage', 'Cloze passage', 'Cloze and input', 'cloze', 'Choose the missing words in a passage and check them.'),
  entry('fill-blanks', 'Fill the blanks', 'Cloze and input', 'cloze', 'Complete each blank in a short passage.'),
  entry('missing-word', 'Missing word', 'Cloze and input', 'cloze', 'Choose the word that completes the sentence.'),
  entry('short-answer', 'Short answer', 'Cloze and input', 'input', 'Type a short answer and check it against accepted forms.'),
  entry('spelling-practice', 'Spelling practice', 'Cloze and input', 'input', 'Type the word from its clue and check the spelling.'),
  entry('definition-builder', 'Definition builder', 'Cloze and input', 'input', 'Write a definition and compare it with the target.'),
  entry('formula-input', 'Formula input', 'Cloze and input', 'input', 'Enter a formula and check it for correctness.'),
  entry('unit-input', 'Unit input', 'Cloze and input', 'input', 'Enter a value with its unit and check it.'),
  entry('word-highlight', 'Highlight key terms', 'Cloze and input', 'highlight', 'Click words in a passage to mark the key terms.'),
  entry('letter-reveal', 'Letter reveal', 'Cloze and input', 'letter', 'Guess letters to reveal a key word from its clue.'),

  // Planning and thinking
  entry('checklist', 'Checklist', 'Planning and thinking', 'checklist', 'Check off items and watch progress update.'),
  entry('goal-tracker', 'Goal tracker', 'Planning and thinking', 'checklist', 'Track progress toward a set of goals.'),
  entry('study-plan-builder', 'Study plan builder', 'Planning and thinking', 'checklist', 'Check off a structured study plan.'),
  entry('rubric-check', 'Rubric check', 'Planning and thinking', 'checklist', 'Self-assess against criteria and see your score.'),
  entry('priority-matrix', 'Priority matrix', 'Planning and thinking', 'priority', 'Toggle urgency and importance to sort tasks into four quadrants.'),
  entry('decision-matrix', 'Decision matrix', 'Planning and thinking', 'decision', 'Weight criteria and compare options by weighted score.'),
  entry('pros-cons-weigh', 'Pros and cons scale', 'Planning and thinking', 'proscons', 'Weigh pros and cons by changing their importance.'),
  entry('concept-map', 'Concept map', 'Planning and thinking', 'concept', 'Select nodes around a central idea to see their connections.'),

  // Three.js 3D scenes: config {title, prompt, ...shape-specific 3D data}
  entry('molecule-viewer', 'Molecule viewer', '3D and spatial', 'three', 'Drag a rotatable ball-and-stick molecule and inspect its atoms and bonds.'),
  entry('solid-viewer', 'Solid viewer', '3D and spatial', 'three', 'Rotate a geometric solid and change its shape, edges and face opacity.'),
  entry('vector-3d', '3D vector field', '3D and spatial', 'three', 'Show labelled 3D vectors with resolved components and magnitude.'),
  entry('orbital-viewer', 'Atomic orbital viewer', '3D and spatial', 'three', 'Inspect s, p and d orbital shapes and see where electron density lies.'),
  entry('orbit-viewer', 'Orbital system', '3D and spatial', 'three', 'Watch bodies orbit a central mass with adjustable speed and orbit paths.'),
  entry('surface-3d', '3D surface plot', '3D and spatial', 'three', 'Rotate a 3D surface and change its family, scale and wireframe.'),

  // Play and explore
  entry('color-mixer', 'Colour mixer', 'Play and explore', 'color', 'Mix red, green and blue light and read the resulting colour.'),
  entry('pixel-art', 'Pixel canvas', 'Play and explore', 'pixel', 'Paint an 8×8 grid with a selectable palette.'),
  entry('dice-lab', 'Dice probability lab', 'Play and explore', 'dice', 'Roll a die repeatedly and watch the outcome distribution build.'),

  // Existing markup-driven kit widgets
  entry('tabs', 'Tabs', 'Core kit widgets', 'legacy', 'Markup: data-tab buttons and matching data-panel sections.'),
  entry('stepper', 'Stepper', 'Core kit widgets', 'legacy', 'Markup: child [data-step] elements with Previous/Next navigation.'),
  entry('choice', 'Multiple-choice check', 'Core kit widgets', 'legacy', 'Markup: [data-option] buttons, one with data-correct.'),
  entry('reveal', 'Reveal card', 'Core kit widgets', 'legacy', 'Markup: prompt plus [data-answer] content.'),
  entry('hotspots', 'Hotspot diagram', 'Core kit widgets', 'legacy', 'Markup: positioned [data-hotspot] buttons over a diagram.'),
  entry('accordion', 'Accordion', 'Core kit widgets', 'legacy', 'Markup: details.pl-accordion elements; add data-single for one-open mode.')
];

export const interactive_component_by_id = new Map(interactive_components.map(item => [item.id, item]));
export const interactive_component_ids = new Set(interactive_components.map(item => item.id));
export const interactive_config_component_ids = new Set(interactive_components.filter(item => item.config_driven).map(item => item.id));
export const interactive_legacy_component_ids = new Set(interactive_components.filter(item => !item.config_driven).map(item => item.id));

export const interactive_component_prompt = () => {
  const groups = new Map<string, interactive_component[]>();
  for (const item of interactive_components) {
    const list = groups.get(item.group) || [];
    list.push(item);
    groups.set(item.group, list);
  }
  return [...groups.entries()]
    .map(([group, items]) => `${group}:\n${items.map(item => `- ${item.id} — ${item.name}: ${item.hint}`).join('\n')}`)
    .join('\n');
};

export const interactive_component_guide = () => `Config-driven components are mounted by the bundled runtime. Emit an html block whose fragment is exactly:
<section class="stack" data-pl="COMPONENT_ID"><script type="application/json" class="pl-config">{...}</script></section>
Rules for every config: strict JSON (escape any </script> as <\\/script>), specific title and one-sentence prompt, and real content from the question — no placeholders. Never add script src, CDN links, stylesheets or JS for these components; the runtime builds the UI. Use exactly one component per response.
Config shapes by kind (field names are required unless marked ?):
- Numeric labs and plots: {"title":"...","prompt":"...","values"?:{"sliderKey":number}} — optional values override starting sliders; omit values to use designed defaults.
- color-mixer: {"title","prompt","values"?:{"r":0-255,"g":0-255,"b":0-255}}. pixel-art: {"title","prompt","size"?:4-12,"palette"?:["#rrggbb"]}. dice-lab: {"title","prompt","sides"?:2-20}.
- choice (quiz-check, exit-ticket, misconception-check, vocab-quiz, formula-chooser, cause-picker, prediction-check, odd-one-out): {"title","prompt","options":[{"text":"...","correct":true|false,"feedback"?:"..."}],"explain":"why the correct answer works"}. multi-select: same shape with one or more correct:true options. true-false: {"title","prompt","statement":"...","answer":true|false,"explain":"..."}.
- sort (categorize, sort-bins, evidence-sorter, pros-cons-sort, primary-secondary-sort, fact-opinion-sort, cause-effect-sort, examples-non-examples): {"title","prompt","bins":["Group A","Group B"],"items":[{"text":"...","bin":"Group A"}]}.
- sequence (steps-sequencer, timeline-order, pipeline-order, paragraph-order, event-order, derivation-order, sentence-builder, word-order): {"title","prompt","items":["correctly ordered step 1","step 2"]}.
- match (matching-pairs, match-terms, match-symbols, match-examples, match-causes, match-formulas, match-meaning, match-processes): {"title","prompt","pairs":[{"left":"...","right":"..."}]}.
- flashcards (flashcard-deck, term-cards, formula-cards, qa-cards, cloze-cards, rapid-recall): {"title","prompt","cards":[{"front":"...","back":"..."}]}.
- retrieval-practice: {"title","prompt","items":[{"question":"...","answer":"..."}]} (at least 2 items; include 3-6).
- confidence-check: {"title","prompt","topics":[{"name":"...","note"?:"..."}]} (at least 2 topics).
- steps (worked-example, socratic-steps, derivation-steps, debug-steps, scenario-branch, case-study-steps): {"title","prompt","steps":[{"title"?:"...","text":"..."}]} (at least 2).
- timeline (timeline-scrubber, event-chain): {"title","prompt","items":[{"when":"year/date","title":"...","text":"..."}]} (at least 2).
- cloze (cloze-passage, fill-blanks, missing-word): {"title","prompt","passage":"Text with {{answer}} blanks","choices"?:["..."],"distractors"?:["..."]}. Wrap each blank in {{...}}; choices may be one array or an array per blank.
- input (short-answer, spelling-practice, definition-builder, formula-input, unit-input): {"title","prompt","accepted":["accepted answer","synonym"],"explain":"..."}.
- word-highlight: {"title","prompt","text":"20+ character passage","terms":["key term"]}.
- letter-reveal: {"title","prompt","clue":"...","answer":"WORD"}.
- checklist (checklist, goal-tracker, study-plan-builder, rubric-check): {"title","prompt","items":["..."]} (at least 2).
- priority-matrix: {"title","prompt","items":[{"text":"...","urgent":true|false,"important":true|false}]} (at least 2).
- decision-matrix: {"title","prompt","criteria":[{"name":"...","weight":1-5}],"options":[{"name":"...","scores":[1-5 per criterion]}]} (at least 2 options).
- pros-cons-weigh: {"title","prompt","items":[{"text":"...","kind":"pro"|"con","weight":1-5}]} (at least 2).
- concept-map: {"title","prompt","central":"Central idea","nodes":[{"label":"...","detail":"...","connects"?":["other label"]}]} (at least 2 nodes).
- 3D scenes (rendered with bundled Three.js; drag or use arrow keys to rotate):
  * molecule-viewer: {"title","prompt","formula"?:"H2O","atoms":[{"element":"O","x":0,"y":0,"z":0,"label"?: "oxygen"}],"bonds":[{"a":0,"b":1,"order"?:1|2|3}]} — at least 2 atoms with finite x/y/z and at least one valid bond; use real geometry for the actual molecule (for example tetrahedral CH4, bent H2O or linear CO2).
  * solid-viewer: {"title","prompt","shapes"?:["cube","cylinder"] or "shape"?: "cube"|"sphere"|"tetrahedron"|"octahedron"|"icosahedron"|"torus"|"cone"|"cylinder"} — provide one valid shape or a list of 2-4 shapes to compare; use for geometry, solids and 3D figures.
  * vector-3d: {"title","prompt","vectors":[{"label":"F","x":3,"y":2,"z":1}]} — at least 1 labelled vector with finite components; use for forces, velocity, fields and 3D coordinates.
  * orbital-viewer: {"title","prompt","orbitals":["s","p","d"]} (or "orbital":"p") — compare electron orbital shapes and nodes in chemistry and atomic structure.
  * orbit-viewer: {"title","prompt","central"?:"Sun","bodies":[{"name":"Earth","radius":2.2,"size":0.28,"speed":0.7}]} — at least 2 orbiting bodies with positive radius/size and finite speed; use for planets, moons and satellites.
  * surface-3d: {"title","prompt","surfaces":["paraboloid","saddle","ripple"]} (or "surface":"gaussian") — choose from paraboloid, saddle, plane, ripple, gaussian; show how parameters change a 3D surface.
Choose the most relevant component for the question: formula/physics/chemistry/math numeric or plot labs; molecules, orbitals, solids, 3D vectors, orbits and surfaces molecule-viewer/solid-viewer/vector-3d/orbital-viewer/orbit-viewer/surface-3d; definitions and short checks quiz-check/cloze/true-false/reveal; processes steps/sequence/timeline/debug-steps; comparisons sort/match/decision-matrix/pros-cons-weigh; vocabulary flashcards/matching-pairs/word-highlight/letter-reveal; planning checklist/priority-matrix. For greetings or very brief replies, use retrieval-practice or flashcards with 2+ real questions and answers drawn from the reply and topic. Never omit the html block. If no config-driven component fits, fall back to the legacy declarative or scripted window.PL widgets documented in the skill.`;

const config_strings = (value: unknown, output: string[] = [], depth = 0): string[] => {
  if (depth > 6 || output.join(' ').length > 20000) return output;
  if (typeof value === 'string') { if (value.trim()) output.push(value.trim()); return output; }
  if (Array.isArray(value)) { for (const item of value) config_strings(item, output, depth + 1); return output; }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) config_strings(item, output, depth + 1);
  }
  return output;
};

export const kit_config_text = (config: unknown) => config_strings(config).join(' ');

const text_items = (value: unknown) => Array.isArray(value) ? value.filter(item =>
  typeof item === 'string' ? item.trim().length > 0 : !!item && typeof item === 'object' && Object.values(item as Record<string, unknown>).some(entry =>
    typeof entry === 'string' ? entry.trim().length > 0 : Array.isArray(entry) && entry.length > 0
  )
) : [];

export const kit_config_ready = (id: string, input: unknown): boolean => {
  const component = interactive_component_by_id.get(id);
  if (!component || !component.config_driven) return false;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const config = input as Record<string, unknown>;
  const content = kit_config_text(config);
  if (content.length < 20) return false;
  const title = typeof config.title === 'string' ? config.title.trim() : '';
  const prompt = typeof config.prompt === 'string' ? config.prompt.trim() : '';
  if (title.length < 3 && prompt.length < 12) return false;
  const options = text_items(config.options);
  const steps = text_items(config.steps);
  const items = text_items(config.items);
  const bins = text_items(config.bins);
  const pairs = text_items(config.pairs);
  const cards = text_items(config.cards);
  const topics = text_items(config.topics);
  const criteria = text_items(config.criteria);
  const nodes = text_items(config.nodes);
  const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
  const solid_shapes = new Set(['cube', 'sphere', 'tetrahedron', 'octahedron', 'icosahedron', 'torus', 'cone', 'cylinder']);
  const orbital_names = new Set(['s', 'p', 'd']);
  const surface_names = new Set(['paraboloid', 'saddle', 'plane', 'ripple', 'gaussian']);
  const valid_subset = (value: unknown, allowed: Set<string>, min = 1) => Array.isArray(value) && value.length >= min && value.every(item => typeof item === 'string' && allowed.has(item));
  switch (component.kind) {
    case 'numeric':
    case 'plot':
    case 'color':
    case 'pixel':
    case 'dice':
      return true;
    case 'choice': {
      if (options.length >= 2 && options.some(item => item && typeof item === 'object' && (item as { correct?: unknown }).correct === true)) return true;
      if (id === 'true-false' && typeof config.statement === 'string' && config.statement.trim().length >= 8 && typeof config.answer === 'boolean') return true;
      return false;
    }
    case 'sort': {
      if (bins.length < 2 || items.length < 2) return false;
      return items.every(item => item && typeof item === 'object' && typeof (item as { text?: unknown }).text === 'string' && (item as { bin?: unknown }).bin !== undefined);
    }
    case 'sequence':
      return items.length >= 2;
    case 'match':
      return pairs.length >= 2 && pairs.every(item => item && typeof item === 'object'
        && typeof (item as { left?: unknown }).left === 'string' && (item as { left: string }).left.trim().length > 0
        && typeof (item as { right?: unknown }).right === 'string' && (item as { right: string }).right.trim().length > 0);
    case 'flashcards':
      return cards.length >= 1 && cards.every(item => item && typeof item === 'object'
        && typeof (item as { front?: unknown }).front === 'string' && (item as { front: string }).front.trim().length > 0
        && typeof (item as { back?: unknown }).back === 'string' && (item as { back: string }).back.trim().length > 0);
    case 'steps':
      return steps.length >= 2;
    case 'cloze':
      return typeof config.passage === 'string' && /\{\{[^{}]+\}\}/.test(config.passage);
    case 'input':
      return (Array.isArray(config.accepted) && config.accepted.some(item => typeof item === 'string' && item.trim().length > 0))
        || (typeof config.answer === 'string' && config.answer.trim().length > 0);
    case 'timeline':
      return items.length >= 2;
    case 'checklist':
      return items.length >= 2;
    case 'priority':
      return items.length >= 2;
    case 'decision':
      return options.length >= 2 && criteria.length >= 1;
    case 'proscons':
      return items.length >= 2;
    case 'confidence':
      return topics.length >= 2;
    case 'retrieval':
      return items.length >= 2 && items.every(item => item && typeof item === 'object'
        && typeof (item as { question?: unknown }).question === 'string' && (item as { question: string }).question.trim().length > 0
        && typeof (item as { answer?: unknown }).answer === 'string' && (item as { answer: string }).answer.trim().length > 0);
    case 'concept':
      return nodes.length >= 2;
    case 'letter':
      return typeof config.answer === 'string' && config.answer.trim().length >= 2;
    case 'highlight':
      return typeof config.text === 'string' && config.text.trim().length >= 20
        && Array.isArray(config.terms) && config.terms.some(item => typeof item === 'string' && item.trim().length > 0);
    case 'three': {
      if (id === 'molecule-viewer') {
        const atoms = Array.isArray(config.atoms) ? config.atoms : [];
        const bonds = config.bonds === undefined ? [] : Array.isArray(config.bonds) ? config.bonds : null;
        if (atoms.length < 2 || !bonds || bonds.length < 1) return false;
        const atoms_ok = atoms.every(atom => atom && typeof atom === 'object'
          && typeof (atom as { element?: unknown }).element === 'string' && (atom as { element: string }).element.trim().length > 0
          && finite((atom as { x?: unknown }).x) && finite((atom as { y?: unknown }).y) && finite((atom as { z?: unknown }).z));
        if (!atoms_ok) return false;
        return bonds.every(bond => {
          if (!bond || typeof bond !== 'object') return false;
          const a = (bond as { a?: unknown }).a, b = (bond as { b?: unknown }).b;
          return Number.isInteger(a) && Number.isInteger(b) && (a as number) >= 0 && (b as number) >= 0 && (a as number) < atoms.length && (b as number) < atoms.length && a !== b;
        });
      }
      if (id === 'solid-viewer') {
        if (config.shapes !== undefined && !valid_subset(config.shapes, solid_shapes)) return false;
        if (config.shape !== undefined && !(typeof config.shape === 'string' && solid_shapes.has(config.shape))) return false;
        return config.shapes !== undefined || config.shape !== undefined;
      }
      if (id === 'vector-3d') {
        const vectors = Array.isArray(config.vectors) ? config.vectors : [];
        return vectors.length >= 1 && vectors.every(vector => vector && typeof vector === 'object'
          && typeof (vector as { label?: unknown }).label === 'string' && (vector as { label: string }).label.trim().length > 0
          && finite((vector as { x?: unknown }).x) && finite((vector as { y?: unknown }).y) && finite((vector as { z?: unknown }).z));
      }
      if (id === 'orbital-viewer') {
        if (config.orbitals !== undefined && !valid_subset(config.orbitals, orbital_names)) return false;
        if (config.orbital !== undefined && !(typeof config.orbital === 'string' && orbital_names.has(config.orbital))) return false;
        return config.orbitals !== undefined || config.orbital !== undefined;
      }
      if (id === 'orbit-viewer') {
        const bodies = Array.isArray(config.bodies) ? config.bodies : [];
        return bodies.length >= 2 && bodies.every(body => body && typeof body === 'object'
          && typeof (body as { name?: unknown }).name === 'string' && (body as { name: string }).name.trim().length > 0
          && finite((body as { radius?: unknown }).radius) && (body as { radius: number }).radius > 0
          && finite((body as { size?: unknown }).size) && (body as { size: number }).size > 0
          && finite((body as { speed?: unknown }).speed));
      }
      if (id === 'surface-3d') {
        if (config.surfaces !== undefined && !valid_subset(config.surfaces, surface_names)) return false;
        if (config.surface !== undefined && !(typeof config.surface === 'string' && surface_names.has(config.surface))) return false;
        return config.surfaces !== undefined || config.surface !== undefined;
      }
      return false;
    }
    default:
      return false;
  }
};
