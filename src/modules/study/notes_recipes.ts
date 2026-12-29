import { notes_recipe_domains } from './notes_recipe_domains.ts';

type props = Record<string, unknown>;
const object = (value: unknown): props => value && typeof value === 'object' && !Array.isArray(value) ? value as props : {};
const text = (value: unknown, max = 900) => typeof value === 'string' ? value.trim().slice(0, max)
  : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
const array = (value: unknown, max = 12): unknown[] => Array.isArray(value) ? value.slice(0, max) : [];
const esc = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const cell = (value: unknown, max?: number) => esc(text(value, max));
const human = (value: string) => value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/-/g, ' ').replace(/^./, char => char.toUpperCase());
const para = (value: unknown) => text(value) ? `<p>${cell(value)}</p>` : '';
const labelled = (label: string, value: unknown) => text(value) ? `<div><dt>${esc(label)}</dt><dd>${cell(value)}</dd></div>` : '';
const field = (label: string, value: unknown) => text(value) ? `<aside class="nr-note"><h5>${esc(label)}</h5>${para(value)}</aside>` : '';
const record_list = (value: unknown, write: (item: props) => string, max?: number) => array(value, max).map(item => write(object(item))).join('');
const list = (value: unknown) => array(value).map(item => text(item)).filter(Boolean).map(item => `<li>${esc(item)}</li>`).join('');
const unordered = (value: unknown) => list(value) ? `<ul>${list(value)}</ul>` : '';
const ordered = (markup: string, variant: string) => markup ? `<ol class="nr-${variant}">${markup}</ol>` : '';
const grouped = (title: unknown, body: string) => text(title) || body ? `<section>${text(title) ? `<h5>${cell(title, 150)}</h5>` : ''}${body}</section>` : '';

const table = (columns: string[], rows: string[][]) => rows.length ? `<table class="nr-table"><thead><tr>${columns.map(col => `<th scope="col">${esc(col)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '';
const short_mark = (value: unknown) => text(value, 30);

const forms = {
  brief: {
    guide: 'overview, highlights:[text], implication',
    html: (p: props) => `<div class="nr-brief">${para(p.overview)}${unordered(p.highlights)}</div>${field('Why it matters', p.implication)}`
  },
  worked: {
    guide: 'setup, steps:[{action,reasoning}], result',
    html: (p: props) => `${para(p.setup)}${ordered(record_list(p.steps, s => text(s.action) ? `<li><h5>${cell(s.action, 260)}</h5>${para(s.reasoning)}</li>` : ''), 'worked-steps')}${field('Result', p.result)}`
  },
  compare: {
    guide: 'left/right:{title,items:[text]}, distinction',
    html: (p: props) => `<div class="nr-compare">${[p.left, p.right].map(value => { const side = object(value); return grouped(side.title, unordered(side.items)); }).join('')}</div>${field('The distinction', p.distinction)}`
  },
  timeline: {
    guide: 'events:[{date,title,change}], turningPointNote',
    html: (p: props) => `${ordered(record_list(p.events, event => text(event.title) ? `<li><span>${cell(event.date, 50)}</span><section><h5>${cell(event.title, 180)}</h5>${para(event.change)}</section></li>` : ''), 'timeline-track')}${field('Turning point', p.turningPointNote)}`
  },
  matrix: {
    guide: 'columns:[text], rows:[[text]], interpretation',
    html: (p: props) => {
      const cols = array(p.columns, 5).map(val => text(val, 80)).filter(Boolean);
      const rows = array(p.rows).map(row => array(row, 5).map(val => text(val, 340))).filter(row => cols.length >= 2 && row.length === cols.length);
      return `${table(cols, rows)}${field('Reading the matrix', p.interpretation)}`;
    }
  },
  glossary: {
    guide: 'terms:[{term,definition,example?}]',
    html: (p: props) => `<dl class="nr-glossary">${record_list(p.terms, v => text(v.term) ? `<div><dt>${cell(v.term, 100)}</dt><dd>${cell(v.definition)}${text(v.example) ? `<span>Example: ${cell(v.example)}</span>` : ''}</dd></div>` : '')}</dl>`
  },
  annotated: {
    guide: 'excerpt, annotations:[{anchor,comment}]',
    html: (p: props) => `${text(p.excerpt) ? `<blockquote>${cell(p.excerpt, 1800)}</blockquote>` : ''}${ordered(record_list(p.annotations, v => text(v.anchor) ? `<li><h5>${cell(v.anchor, 180)}</h5>${para(v.comment)}</li>` : ''), 'annotations')}`
  },
  rubric: {
    guide: 'criteria:[{criterion,meets,exceeds}], nextStep',
    html: (p: props) => `${table(['Criterion', 'Meets the standard', 'Exceeds it'], array(p.criteria).map(item => object(item)).filter(row => text(row.criterion)).map(row => [text(row.criterion, 160), text(row.meets, 420), text(row.exceeds, 420)]))}${field('Next step', p.nextStep)}`
  },
  quiz: {
    guide: 'questions:[{question,choices?:[text],answer,explanation?}]',
    html: (p: props) => {
      const questions = array(p.questions, 8).map(object).filter(q => text(q.question));
      if (!questions.length) return '';
      return `<ol class="nr-questions">${questions.map(q => `<li><h5>${cell(q.question, 420)}</h5>${ordered(list(q.choices), 'choices')}</li>`).join('')}</ol>${questions.some(q => text(q.answer)) ? `<section class="nr-key"><h5>Answer key</h5><dl>${questions.map((q, i) => text(q.answer) ? `<div><dt>${i + 1}. ${cell(q.answer)}</dt>${text(q.explanation) ? `<dd>${cell(q.explanation)}</dd>` : ''}</div>` : '').join('')}</dl></section>` : ''}`;
    }
  },
  checklist: {
    guide: 'checks:[{task,criterion}], verificationNote',
    html: (p: props) => `${ordered(record_list(p.checks, v => text(v.task) ? `<li><span aria-hidden="true"></span><section><h5>${cell(v.task, 240)}</h5>${para(v.criterion)}</section></li>` : ''), 'checks')}${field('Verification', p.verificationNote)}`
  },
  chart: {
    guide: 'points:[{label,value:number}], unit, finding',
    html: (p: props) => {
      const points = array(p.points).map(object).flatMap(v => typeof v.value === 'number' && Number.isFinite(v.value) && text(v.label) ? [{ label: text(v.label, 100), value: v.value }] : []);
      const mixed = points.some(v => v.value < 0);
      const maximum = Math.max(...points.map(v => Math.abs(v.value)), Number.MIN_VALUE);
      const unit = text(p.unit, 30);
      const bars = points.map(point => {
        const width = (Math.abs(point.value) / maximum * (mixed ? 50 : 100)).toFixed(2);
        return `<li><span>${esc(point.label)}</span><span class="nr-bar-track${mixed ? ' nr-bar-zero' : ''}" aria-hidden="true"><i class="${point.value < 0 ? 'negative' : 'positive'}" style="--bar:${width}%"></i></span><strong>${esc(String(point.value))}${unit ? ` ${esc(unit)}` : ''}</strong></li>`;
      }).join('');
      return `${bars ? `<ul class="nr-bars">${bars}</ul>` : ''}${field('Finding', p.finding)}`;
    }
  },
  map: {
    guide: 'center, branches:[{label,relationship,detail}]',
    html: (p: props) => `${text(p.center) ? `<div class="nr-hub">${cell(p.center, 180)}</div>` : ''}<div class="nr-branches">${record_list(p.branches, b => text(b.label) ? `<div>${text(b.relationship) ? `<span>${cell(b.relationship, 90)}</span>` : ''}<h5>${cell(b.label, 180)}</h5>${para(b.detail)}</div>` : '', 8)}</div>`
  },
  journal: {
    guide: 'entries:[{prompt,response,followUp?}], reflection',
    html: (p: props) => `<div class="nr-journal">${record_list(p.entries, entry => grouped(entry.prompt, `${para(entry.response)}${field('Follow-up', entry.followUp)}`), 7)}</div>${field('Reflection', p.reflection)}`
  },
  'error-bank': {
    guide: 'errors:[{mistake,symptom,correction}]',
    html: (p: props) => `<div class="nr-error-bank">${record_list(p.errors, v => text(v.mistake) ? `<section><h5>${cell(v.mistake, 220)}</h5><dl>${labelled('What it looks like', v.symptom)}${labelled('Correction', v.correction)}</dl></section>` : '')}</div>`
  },
  decision: {
    guide: 'options:[{name,benefit,tradeoff}], recommendation, uncertaintyNote',
    html: (p: props) => `<div class="nr-options">${record_list(p.options, v => text(v.name) ? `<section><h5>${cell(v.name, 150)}</h5><dl>${labelled('Benefit', v.benefit)}${labelled('Trade-off', v.tradeoff)}</dl></section>` : '', 6)}</div>${field('Recommendation', p.recommendation)}${field('Uncertainty', p.uncertaintyNote)}`
  },
  evidence: {
    guide: 'sources:[{source,observation,limitation}], inference',
    html: (p: props) => `<div class="nr-evidence">${record_list(p.sources, v => text(v.source) ? `<section><h5>${cell(v.source, 180)}</h5><dl>${labelled('Observation', v.observation)}${labelled('Limitation', v.limitation)}</dl></section>` : '')}</div>${field('What the evidence supports', p.inference)}`
  }
};

type form = keyof typeof forms;
export const notes_recipes = notes_recipe_domains.flatMap(([domain, name, lead, context]) => (Object.keys(forms) as form[]).map(form => ({
  id: `${form}-${domain}`, domain, name, form, field_names: [lead, context]
})));
const registry = new Map(notes_recipes.map(recipe => [recipe.id, recipe]));
export const get_notes_recipe = (name: string) => registry.get(name);
export const normalize_notes_tag = (name: string) => {
  const id = name.trim().toLowerCase();
  return /^<\/?([a-z][a-z0-9-]{0,58})\s*\/?>$/.exec(id)?.[1] ?? id;
};

export const unpack_notes_recipe = (html: string) => {
  const paired = /^<([a-z][a-z0-9-]{0,58})>([\s\S]*?)<\/\1>$/i.exec(html.trim());
  if (!paired) return null;
  const name = paired[1].toLowerCase();
  if (!registry.has(name)) return null;
  const body = paired[2].trim();
  if (!body || body.length > 12000) return null;
  if (body.startsWith('{')) {
    try { return { name, props: object(JSON.parse(body)) }; }
    catch { return null; }
  }
  return { name, props: { text: body.slice(0, 1800) } };
};

export const render_notes_recipe = (name: string, value: unknown) => {
  const recipe = registry.get(name);
  if (!recipe) return '';
  const p = object(value);
  const lead = labelled(human(recipe.field_names[0]), p[recipe.field_names[0]]);
  const context = labelled(human(recipe.field_names[1]), p[recipe.field_names[1]]);
  return `<section data-recipe="${recipe.id}" class="nr-component nr-form-${recipe.form}"><header><p class="nr-label">${esc(recipe.name)}</p><h4>${cell(p.title, 160) || human(`${recipe.form} ${recipe.domain}`)}</h4></header>${lead || context ? `<dl class="nr-context">${lead}${context}</dl>` : ''}${para(p.text)}${forms[recipe.form].html(p)}</section>`;
};

export const notes_recipe_text = (name: string, value: unknown) => {
  const recipe = registry.get(name);
  if (!recipe) return [];
  const p = object(value), lines = [text(p.title, 160) || human(`${recipe.form} ${recipe.domain}`)];
  const visit = (raw: unknown, depth: number, key = '') => {
    if (depth > 5 || lines.length >= 60) return;
    const str = text(raw, 560);
    if (str) { lines.push(key ? `${human(key)}: ${str}` : str); return; }
    if (Array.isArray(raw)) { for (const item of array(raw)) visit(item, depth + 1); return; }
    for (const [field, item] of Object.entries(object(raw)).slice(0, 24)) visit(item, depth + 1, field);
  };
  for (const [key, value] of Object.entries(p).slice(0, 24)) if (key !== 'title') visit(value, 0, key);
  return lines;
};

export const notes_recipe_guide = (material = '') => {
  const tokens = new Set((material.toLowerCase().slice(0, 10000).match(/[a-z0-9]{3,}/g) || []));
  const domains = notes_recipe_domains.map(([id, name, a, b]) => {
    const words = new Set(`${id} ${name} ${human(a)} ${human(b)}`.toLowerCase().match(/[a-z0-9]{3,}/g));
    return { id, a, b, score: [...words].reduce((sum, word) => sum + Number(tokens.has(word)), 0) };
  }).sort((a, b) => b.score - a.score);
  const catalog = domains.map(({ id, a, b }) => `${id}(${a},${b})`).join('; ');
  return `HTML recipes: combine a form and a domain, e.g. worked-proof or chart-experiment. Use {"type":"component","name":"</worked-proof>","props":{"title":"...", "claim":"...", "premises":"...", "steps":[{"action":"...","reasoning":"..."}],"result":"..."}}. The angle brackets are optional. Supply a clear title, any domain fields relevant to the material, and the structure's actual content (not placeholder copy). A paired tag with a JSON object is also accepted in an html block. Forms and their fields: ${Object.entries(forms).map(([name, spec]) => `${name} {${spec.guide}}`).join('; ')}. Valid domains (optional subject fields, most relevant first): ${catalog}. Do not use more than one structure for the same facts unless it improves recall or understanding.`;
};
