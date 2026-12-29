// Concise, offline component kit for SmartNotes.
// The model emits short component names + props; this module expands them into
// print-safe HTML and SVG. Three.js components add a canvas runtime on top of
// the SVG fallback so the same HTML prints well when WebGL is unavailable.

import { get_notes_recipe, normalize_notes_tag, notes_recipe_text, render_notes_recipe } from './notes_recipes.ts';

export type notes_props = Record<string, unknown>;

export type notes_component = {
  id: string;
  name: string;
  hint: string;
  three?: boolean;
};

const entry = (id: string, name: string, hint: string, three = false): notes_component => ({ id, name, hint, three });

export const notes_components: notes_component[] = [
  entry('hero', 'Hero', '{title, subtitle?, badges?:[string]}'),
  entry('keypoints', 'Key points', '{title?, items:[string|{title?,text}]}'),
  entry('cards', 'Cards', '{title?, items:[{title, text, tag?}], columns?:2|3}'),
  entry('callout', 'Callout', '{title?, text, tone?:"idea"|"tip"|"caution"}'),
  entry('compare', 'Compare', '{title?, left:{title,items:[string]}, right:{title,items:[string]}}'),
  entry('steps', 'Steps', '{title?, items:[{title, text}]}'),
  entry('flow', 'Flow', '{title?, steps:[string|{title,text}]}'),
  entry('timeline', 'Timeline', '{title?, events:[{date, title, text?}]}'),
  entry('checklist', 'Checklist', '{title?, items:[string]}'),
  entry('quote', 'Quote', '{text, source?}'),
  entry('glossary', 'Glossary', '{title?, items:[{term, definition}]}'),
  entry('code', 'Code', '{language?, code, caption?}'),
  entry('formula', 'Formula', '{expression, note?}'),
  entry('table', 'Table', '{title?, columns:[string], rows:[[string]]}'),
  entry('stats', 'Stats', '{title?, items:[{value, label, note?}]}'),
  entry('progress', 'Progress', '{title?, items:[{label, value (0-100), note?}]}'),
  entry('tags', 'Tags', '{title?, items:[string]}'),
  entry('faq', 'FAQ', '{title?, items:[{question, answer}]}'),
  entry('quiz', 'Quiz', '{title?, items:[{question, options?:[string], answer}]}'),
  entry('flashcards', 'Flashcards', '{title?, items:[{front, back}]}'),
  entry('details', 'Details', '{title?, items:[{title, text}]}'),
  entry('bar-chart', 'Bar chart', '{title?, items:[{label, value}], unit?}'),
  entry('line-chart', 'Line chart', '{title?, points:[{label, value}], unit?}'),
  entry('donut-chart', 'Donut chart', '{title?, items:[{label, value}], unit?}'),
  entry('concept-map', 'Concept map', '{title?, nodes:[{id,label}], edges:[{from,to,label?}]}'),
  entry('matrix', 'Matrix', '{title?, xLabel?, yLabel?, cells:[{title,text},...4]}'),
  entry('venn', 'Venn', '{title?, left:{title,items?:[string]}, right:{title,items?:[string]}, both?:{title,items?:[string]}}'),
  entry('cycle', 'Cycle', '{title?, stages:[string|{title,text}]}'),
  entry('pyramid', 'Pyramid', '{title?, levels:[{label,text?}]}'),
  entry('molecule-3d', 'Molecule 3D', '{title?, atoms:[{element,x,y,z}], bonds:[{a,b}]}', true),
  entry('geometry-3d', 'Geometry 3D', '{title?, shape:"cube"|"sphere"|"cone"|"cylinder"|"torus"|"tetrahedron"|"octahedron", note?}', true),
  entry('orbit-3d', 'Orbit 3D', '{title?, shells:[{orbit (1-4), electrons (1-8)}], note?}', true),
  entry('vector-3d', 'Vector 3D', '{title?, vectors:[{label,x,y,z,color?}]}', true),
  entry('surface-3d', 'Surface 3D', '{title?, shape:"saddle"|"dome"|"wave"|"cone", note?}', true),
  entry('lattice-3d', 'Lattice 3D', '{title?, rows?:1-3, cols?:1-3, layers?:1-3, element?}', true)
];

const aliases: Record<string, string> = {
  'molecule-viewer': 'molecule-3d',
  'solid-viewer': 'geometry-3d',
  'orbital-viewer': 'orbit-3d',
  'orbit-viewer': 'orbit-3d',
  'geometry-viewer': 'geometry-3d',
  'vector-viewer': 'vector-3d',
  'surface-viewer': 'surface-3d'
};

export const notes_component_ids = new Set<string>(notes_components.map(item => item.id));
export const notes_three_components = new Set<string>(notes_components.filter(item => item.three).map(item => item.id));
export const canonical_notes_component = (name: string) => {
  const id = normalize_notes_tag(name);
  return Object.hasOwn(aliases, id) ? aliases[id] : id;
};
export const is_notes_component = (name: string) => {
  const id = canonical_notes_component(name);
  return notes_component_ids.has(id) || !!get_notes_recipe(id);
};
export const is_three_component = (name: string) => notes_three_components.has(canonical_notes_component(name));

// Compact guide: one line per component keeps the generation prompt small.
export const notes_component_guide = () => notes_components
  .map(item => `${item.id}${item.hint}`)
  .join('; ');

const esc = (value: unknown, max = 1200) => String(value ?? '')
  .replace(/\r\n?/g, '\n')
  .slice(0, max)
  .replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] as string));

const str = (value: unknown, max = 600) => typeof value === 'string' ? value.trim().slice(0, max)
  : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
const num = (value: unknown, fallback = 0) => {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : fallback;
};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value.slice(0, 40) : [];
const obj = (value: unknown): notes_props => value && typeof value === 'object' && !Array.isArray(value) ? value as notes_props : {};
const text_of = (value: unknown, max = 800) => typeof value === 'string' ? value.trim().slice(0, max)
  : value && typeof value === 'object' ? str((value as notes_props).text ?? (value as notes_props).label ?? (value as notes_props).title ?? (value as notes_props).answer, max)
  : str(value, max);
const items_text = (value: unknown): string[] => list(value).map(item => text_of(item, 500)).filter(Boolean);
const title_html = (value: unknown) => {
  const title = str(value, 160);
  return title ? `<h4 class="nk-c-title">${esc(title, 160)}</h4>` : '';
};
const wrap = (body: string, caption?: unknown, extra = '') => `<figure class="nk-comp nk-${extra || 'block'}">${body}${caption ? `<figcaption>${esc(caption, 400)}</figcaption>` : ''}</figure>`;

const svg = (width: number, height: number, body: string, label: string) =>
  `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label, 160)}" class="nk-chart-svg" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;

const palette = ['#0f766e', '#2563eb', '#d97706', '#db2777', '#7c3aed', '#0891b2', '#65a30d', '#dc2626'];

const bar_svg = (props: notes_props) => {
  const items = list(props.items).map(item => obj(item)).map(item => ({ label: str(item.label, 60) || 'Item', value: num(item.value, 0) })).slice(0, 14);
  if (!items.length) return '<p class="nk-muted">No chart data.</p>';
  const max = Math.max(...items.map(item => item.value), 1);
  const w = 560, h = 230, left = 22, bottom = 34, top = 18, usable = w - left * 2, bar = Math.min(46, usable / items.length - 8);
  const unit = str(props.unit, 20);
  const bars = items.map((item, index) => {
    const x = left + (usable / items.length) * index + (usable / items.length - bar) / 2;
    const bh = Math.max(2, (Math.max(0, item.value) / max) * (h - bottom - top));
    const y = h - bottom - bh;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bar.toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="${palette[index % palette.length]}"/>` +
      `<text x="${(x + bar / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" font-size="11" fill="#334155">${esc(item.value)}${esc(unit, 20)}</text>` +
      `<text x="${(x + bar / 2).toFixed(1)}" y="${h - 12}" text-anchor="middle" font-size="10" fill="#64748b">${esc(item.label.slice(0, 11), 30)}</text>`;
  }).join('');
  return svg(w, h, bars, str(props.title, 120) || 'Bar chart');
};

const line_svg = (props: notes_props) => {
  const points = list(props.points).map(item => obj(item)).map(item => ({ label: str(item.label, 40), value: num(item.value, 0) })).slice(0, 30);
  if (points.length < 2) return bar_svg({ ...props, items: points });
  const values = points.map(item => item.value);
  const min = Math.min(...values, 0), max = Math.max(...values, 1);
  const w = 560, h = 230, left = 30, right = 20, top = 20, bottom = 36;
  const px = (index: number) => left + (index / (points.length - 1)) * (w - left - right);
  const py = (value: number) => top + (1 - (value - min) / (max - min || 1)) * (h - top - bottom);
  const path = points.map((item, index) => `${index ? 'L' : 'M'}${px(index).toFixed(1)},${py(item.value).toFixed(1)}`).join(' ');
  const area = `${path} L${px(points.length - 1).toFixed(1)},${h - bottom} L${px(0).toFixed(1)},${h - bottom} Z`;
  const dots = points.map((item, index) =>
    `<circle cx="${px(index).toFixed(1)}" cy="${py(item.value).toFixed(1)}" r="3.5" fill="#2563eb"/>` +
    `<text x="${px(index).toFixed(1)}" y="${h - 12}" text-anchor="middle" font-size="9" fill="#64748b">${esc(item.label.slice(0, 9), 24)}</text>`
  ).join('');
  const grid = [0, 0.5, 1].map(fraction => {
    const y = top + fraction * (h - top - bottom);
    return `<line x1="${left}" x2="${w - right}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>`;
  }).join('');
  return svg(w, h, `<path d="${area}" fill="#2563eb18"/>${grid}<path d="${path}" fill="none" stroke="#2563eb" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>${dots}`, str(props.title, 120) || 'Line chart');
};

const donut_svg = (props: notes_props) => {
  const items = list(props.items).map(item => obj(item)).map(item => ({ label: str(item.label, 60) || 'Item', value: Math.max(0, num(item.value, 0)) })).slice(0, 10);
  const total = items.reduce((sum, item) => sum + item.value, 0);
  if (!items.length || total <= 0) return '<p class="nk-muted">No chart data.</p>';
  const r = 64, c = 2 * Math.PI * r;
  let offset = 0;
  const arcs = items.map((item, index) => {
    const length = (item.value / total) * c;
    const arc = `<circle cx="90" cy="90" r="${r}" fill="none" stroke="${palette[index % palette.length]}" stroke-width="30" stroke-dasharray="${length.toFixed(2)} ${(c - length).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 90 90)"/>`;
    offset += length;
    return arc;
  }).join('');
  const legend = items.map((item, index) => `<div class="nk-legend-row"><i style="background:${palette[index % palette.length]}"></i><span>${esc(item.label, 70)}</span><strong>${esc(item.value)}${esc(str(props.unit, 12), 12)}</strong></div>`).join('');
  return `<div class="nk-donut">${svg(180, 180, `${arcs}<text x="90" y="95" text-anchor="middle" font-size="18" font-weight="700" fill="#0f172a">${esc(total)}</text>`, str(props.title, 120) || 'Donut chart')}<div class="nk-legend">${legend}</div></div>`;
};

const concept_svg = (props: notes_props) => {
  const nodes = list(props.nodes).map(item => obj(item)).filter(node => str(node.id, 30)).slice(0, 10)
    .map(node => ({ id: str(node.id, 30), label: str(node.label, 60) || str(node.id, 30) }));
  if (!nodes.length) return '<p class="nk-muted">No map nodes.</p>';
  const w = 580, h = nodes.length <= 5 ? 246 : 330, cx = w / 2, cy = h / 2;
  const rx = Math.min(215, 60 + nodes.length * 17), ry = h / 2 - 42, half_width = nodes.length <= 5 ? 64 : 56;
  const positions = new Map<string, { x: number; y: number; height: number; lines: string[] }>();
  nodes.forEach((node, index) => {
    const angle = -Math.PI / 2 + (index / nodes.length) * Math.PI * 2;
    const characters = Array.from(node.label.replace(/\s+/g, ' ')), lines: string[] = [];
    while (characters.length > 21) {
      const gap = characters.slice(0, 22).lastIndexOf(' ');
      lines.push(characters.splice(0, gap > 9 ? gap : 21).join('').trim());
      if (characters[0] === ' ') characters.shift();
    }
    if (characters.length) lines.push(characters.join(''));
    positions.set(node.id, {
      x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry,
      height: Math.max(38, lines.length * 13 + 12), lines
    });
  });
  const edges = list(props.edges).map(item => obj(item)).filter(edge => positions.has(str(edge.from, 30)) && positions.has(str(edge.to, 30))).slice(0, 16);
  const edge_html = edges.map(edge => {
    const a = positions.get(str(edge.from, 30))!, b = positions.get(str(edge.to, 30))!;
    const label = str(edge.label, 40);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    if (!length) return '';
    const end_dist = Math.min((half_width + 2) / Math.abs(dx), (b.height / 2 + 2) / Math.abs(dy));
    const x = b.x - end_dist * dx, y = b.y - end_dist * dy;
    const ux = dx / length, uy = dy / length;
    const arrow = [[x - 7 * ux + 3 * uy, y - 7 * uy - 3 * ux], [x, y], [x - 7 * ux - 3 * uy, y - 7 * uy + 3 * ux]];
    return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--muted, #64748b)" stroke-opacity=".7" stroke-width="1.5"/>` +
      `<polyline points="${arrow.map(point => point.map(value => value.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="var(--muted, #64748b)" stroke-width="1.5"/>` +
      (label ? `<text x="${mx.toFixed(1)}" y="${(my - 5).toFixed(1)}" text-anchor="middle" font-size="9" fill="var(--muted, #64748b)" stroke="var(--card, #fff)" stroke-width="3" paint-order="stroke">${esc(label, 40)}</text>` : '');
  }).join('');
  const node_html = nodes.map((node, index) => {
    const point = positions.get(node.id)!;
    const { height, lines } = point;
    const x = point.x.toFixed(1);
    const text = lines.map((line, i) => `<text x="${x}" y="${(point.y + 4 + (i - (lines.length - 1) / 2) * 13).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--ink, #0f172a)"${line.length > 18 ? ` textLength="${half_width * 2 - 16}" lengthAdjust="spacingAndGlyphs"` : ''}>${esc(line, 42)}</text>`).join('');
    return `<g><rect x="${(point.x - half_width).toFixed(1)}" y="${(point.y - height / 2).toFixed(1)}" width="${half_width * 2}" height="${height}" rx="12" fill="var(--card, #fff)" stroke="${palette[index % palette.length]}" stroke-width="1.4"/>${text}</g>`;
  }).join('');
  return svg(w, h, `${edge_html}${node_html}`, str(props.title, 120) || 'Concept map');
};

const three_svg = (kind: string, props: notes_props) => {
  const w = 560, h = 260, cx = w / 2, cy = h / 2;
  const label = str(props.title, 120) || kind;
  if (kind === 'molecule-3d') {
    const atoms = list(props.atoms).map(atom => obj(atom)).slice(0, 18);
    const projected = atoms.map(atom => ({
      x: cx + num(atom.x) * 42 + num(atom.z) * 9,
      y: cy - num(atom.y) * 42 + num(atom.z) * 5,
      element: str(atom.element, 4) || 'C'
    }));
    const bonds = list(props.bonds).map(bond => obj(bond)).slice(0, 28)
      .filter(bond => projected[num(bond.a)] && projected[num(bond.b)])
      .map(bond => {
        const a = projected[num(bond.a)], b = projected[num(bond.b)];
        return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="#94a3b8" stroke-width="3"/>`;
      }).join('');
    const circles = projected.map((atom, index) => `<circle cx="${atom.x.toFixed(1)}" cy="${atom.y.toFixed(1)}" r="12" fill="${palette[index % palette.length]}"/><text x="${atom.x.toFixed(1)}" y="${(atom.y + 4).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">${esc(atom.element, 4)}</text>`).join('');
    return svg(w, h, `<g class="nk-fallback">${bonds}${circles}</g>`, label);
  }
  if (kind === 'orbit-3d') {
    const shells = list(props.shells).map(shell => obj(shell)).slice(0, 4);
    const rings = shells.map((shell, index) => {
      const r = 40 + (num(shell.orbit, index + 1) * 22);
      const electrons = Math.max(1, Math.min(8, Math.round(num(shell.electrons, 2))));
      const dots = Array.from({ length: electrons }, (_, i) => {
        const angle = (i / electrons) * Math.PI * 2 + index;
        return `<circle cx="${(cx + Math.cos(angle) * r).toFixed(1)}" cy="${(cy + Math.sin(angle) * r * 0.72).toFixed(1)}" r="4" fill="${palette[index % palette.length]}"/>`;
      }).join('');
      return `<ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${(r * 0.72).toFixed(1)}" fill="none" stroke="#94a3b8" stroke-width="1.4"/>${dots}`;
    }).join('');
    return svg(w, h, `<g class="nk-fallback"><circle cx="${cx}" cy="${cy}" r="15" fill="#d97706"/>${rings}</g>`, label);
  }
  if (kind === 'vector-3d') {
    const axis = `<line x1="${cx - 120}" y1="${cy}" x2="${cx + 120}" y2="${cy}" stroke="#94a3b8"/><line x1="${cx}" y1="${cy + 100}" x2="${cx}" y2="${cy - 100}" stroke="#94a3b8"/>`;
    const arrows = list(props.vectors).map(item => obj(item)).slice(0, 6).map((vector, index) => {
      const x = cx + num(vector.x) * 36 + num(vector.z) * 12, y = cy - num(vector.y) * 36 + num(vector.z) * 8;
      return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${palette[index % palette.length]}" stroke-width="2.5"/><text x="${(x + 4).toFixed(1)}" y="${(y - 4).toFixed(1)}" font-size="11" fill="#0f172a">${esc(str(vector.label, 16) || `v${index + 1}`, 20)}</text>`;
    }).join('');
    return svg(w, h, `<g class="nk-fallback">${axis}${arrows}</g>`, label);
  }
  if (kind === 'surface-3d') {
    const shape = str(props.shape, 20) || 'wave';
    const lines: string[] = [];
    for (let i = 0; i < 7; i++) {
      let path = '';
      for (let j = 0; j < 11; j++) {
        const u = (j / 10 - 0.5) * 4, v = (i / 6 - 0.5) * 4;
        const z = shape === 'saddle' ? (u * u - v * v) / 8 : shape === 'dome' ? Math.max(0, 1 - (u * u + v * v) / 14) : shape === 'cone' ? Math.max(0, 1 - Math.hypot(u, v) / 3) : Math.sin(u * 1.6) * Math.cos(v * 1.6);
        const x = cx + u * 36 + v * 14, y = cy + v * 15 - z * 38;
        path += `${j ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
      }
      lines.push(`<path d="${path}" fill="none" stroke="${palette[i % palette.length]}" stroke-width="1.5"/>`);
    }
    return svg(w, h, `<g class="nk-fallback">${lines.join('')}</g>`, label);
  }
  if (kind === 'lattice-3d') {
    const cols = Math.max(1, Math.min(3, Math.round(num(props.cols, 2)))), rows = Math.max(1, Math.min(3, Math.round(num(props.rows, 2)))), layers = Math.max(1, Math.min(3, Math.round(num(props.layers, 2))));
    let dots = '';
    for (let l = 0; l < layers; l++) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = cx + (c - (cols - 1) / 2) * 52 + l * 24, y = cy + (r - (rows - 1) / 2) * 44 - l * 24;
      dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9" fill="${palette[(c + r + l) % palette.length]}" opacity="0.9"/>`;
    }
    return svg(w, h, `<g class="nk-fallback">${dots}</g>`, label);
  }
  return svg(w, h, `<g class="nk-fallback"><polygon points="${cx},${cy - 80} ${cx + 80},${cy + 65} ${cx - 80},${cy + 65}" fill="#2563eb22" stroke="#2563eb" stroke-width="2"/></g>`, label);
};

const three_runtime = (kind: string, props: notes_props) => JSON.stringify({ kind, props }).replace(/</g, '\\u003c');
const three_block = (kind: string, props: notes_props, caption?: unknown) => {
  const title = str(props.title, 120) || kind.replace(/-3d$/, '');
  const fallback = three_svg(kind, props).replace('<g class="nk-fallback">', `<text x="280" y="250" text-anchor="middle" font-size="11" fill="#94a3b8">${esc(title, 80)}</text><g class="nk-fallback">`);
  return `<figure class="nk-comp nk-three"><canvas class="nk-three-canvas" data-nk-three="${esc(three_runtime(kind, props), 20000)}" width="1120" height="520" aria-label="${esc(title, 120)}"></canvas><div class="nk-three-fallback">${fallback}</div>${caption ? `<figcaption>${esc(caption, 400)}</figcaption>` : ''}</figure>`;
};

const chart_block = (body: string, caption?: unknown) => `<figure class="nk-comp nk-chart">${body}${caption ? `<figcaption>${esc(caption, 400)}</figcaption>` : ''}</figure>`;

const render_component_inner = (id: string, props: notes_props): string => {
  switch (id) {
    case 'hero': {
      const badges = items_text(props.badges).slice(0, 6).map(item => `<span>${esc(item, 50)}</span>`).join('');
      return `<header class="nk-hero"><h3>${esc(str(props.title, 200) || 'Study guide', 200)}</h3>${props.subtitle ? `<p>${esc(props.subtitle, 500)}</p>` : ''}${badges ? `<div class="nk-tags">${badges}</div>` : ''}</header>`;
    }
    case 'keypoints':
      return `${title_html(props.title)}<ul class="nk-keypoints">${list(props.items).slice(0, 12).map(item => `<li>${esc(text_of(item, 700), 700)}</li>`).join('')}</ul>`;
    case 'cards': {
      const columns = Math.max(1, Math.min(3, Math.round(num(props.columns, 2))));
      return `${title_html(props.title)}<div class="nk-card-grid" style="--cols:${columns}">${list(props.items).slice(0, 9).map(item => {
        const card = obj(item);
        return `<article class="nk-card">${card.tag ? `<span class="nk-chip">${esc(card.tag, 40)}</span>` : ''}<h5>${esc(str(card.title, 120), 120)}</h5><p>${esc(str(card.text, 900), 900)}</p></article>`;
      }).join('')}</div>`;
    }
    case 'callout': {
      const tone = ['idea', 'tip', 'caution'].includes(str(props.tone, 20)) ? str(props.tone, 20) : 'idea';
      return `<aside class="nk-callout nk-${tone}">${props.title ? `<strong>${esc(props.title, 120)}</strong>` : ''}<p>${esc(props.text, 1600)}</p></aside>`;
    }
    case 'compare': {
      const side = (value: unknown, cls: string) => {
        const data = obj(value);
        return `<div class="nk-compare-side ${cls}"><h5>${esc(str(data.title, 120), 120)}</h5><ul>${items_text(data.items).slice(0, 10).map(item => `<li>${esc(item, 400)}</li>`).join('')}</ul></div>`;
      };
      return `${title_html(props.title)}<div class="nk-compare">${side(props.left, 'nk-left')}${side(props.right, 'nk-right')}</div>`;
    }
    case 'steps':
      return `${title_html(props.title)}<ol class="nk-steps">${list(props.items).slice(0, 10).map((item, index) => {
        const step = obj(item);
        return `<li><span class="nk-step-n">${index + 1}</span><div><h5>${esc(str(step.title, 120), 120)}</h5><p>${esc(str(step.text, 1000), 1000)}</p></div></li>`;
      }).join('')}</ol>`;
    case 'flow':
      return `${title_html(props.title)}<div class="nk-flow">${list(props.steps).slice(0, 8).map((item, index) => {
        const step = obj(item);
        return `<div class="nk-flow-step"><span>${index + 1}</span><strong>${esc(str(item, 80) || str(step.title, 80), 80)}</strong>${step.text ? `<small>${esc(step.text, 300)}</small>` : ''}</div>`;
      }).join('<i aria-hidden="true">→</i>')}</div>`;
    case 'timeline':
      return `${title_html(props.title)}<ol class="nk-timeline">${list(props.events).slice(0, 12).map(item => {
        const event = obj(item);
        return `<li><time>${esc(str(event.date, 60), 60)}</time><div><h5>${esc(str(event.title, 120), 120)}</h5>${event.text ? `<p>${esc(event.text, 800)}</p>` : ''}</div></li>`;
      }).join('')}</ol>`;
    case 'checklist':
      return `${title_html(props.title)}<ul class="nk-checklist">${items_text(props.items).slice(0, 14).map(item => `<li>${esc(item, 500)}</li>`).join('')}</ul>`;
    case 'quote':
      return `<blockquote class="nk-quote"><p>${esc(props.text, 1000)}</p>${props.source ? `<cite>— ${esc(props.source, 120)}</cite>` : ''}</blockquote>`;
    case 'glossary':
      return `${title_html(props.title)}<dl class="nk-glossary">${list(props.items).slice(0, 16).map(item => {
        const term = obj(item);
        return `<div><dt>${esc(str(term.term, 100), 100)}</dt><dd>${esc(str(term.definition, 600), 600)}</dd></div>`;
      }).join('')}</dl>`;
    case 'code':
      return `<figure class="nk-comp nk-code">${props.language ? `<figcaption class="nk-code-lang">${esc(props.language, 30)}</figcaption>` : ''}<pre><code>${esc(str(props.code, 6000), 6000)}</code></pre>${props.caption ? `<figcaption>${esc(props.caption, 400)}</figcaption>` : ''}</figure>`;
    case 'formula':
      return `<figure class="nk-comp nk-formula"><div>${esc(props.expression, 400)}</div>${props.note ? `<figcaption>${esc(props.note, 400)}</figcaption>` : ''}</figure>`;
    case 'table': {
      const columns = list(props.columns).map(item => str(item, 80)).filter(Boolean).slice(0, 6);
      const rows = list(props.rows).slice(0, 20);
      if (!columns.length) return '';
      return `${title_html(props.title)}<div class="nk-table-wrap"><table class="nk-table"><thead><tr>${columns.map(column => `<th>${esc(column, 80)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${list(row).slice(0, columns.length).map(cell => `<td>${esc(cell, 600)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    case 'stats':
      return `${title_html(props.title)}<div class="nk-stats">${list(props.items).slice(0, 6).map(item => {
        const stat = obj(item);
        return `<div class="nk-stat"><strong>${esc(str(stat.value, 40), 40)}</strong><span>${esc(str(stat.label, 120), 120)}</span>${stat.note ? `<small>${esc(stat.note, 160)}</small>` : ''}</div>`;
      }).join('')}</div>`;
    case 'progress':
      return `${title_html(props.title)}<div class="nk-progress">${list(props.items).slice(0, 10).map(item => {
        const bar = obj(item), value = Math.max(0, Math.min(100, Math.round(num(bar.value, 0))));
        return `<div class="nk-progress-row"><div><span>${esc(str(bar.label, 100), 100)}</span><strong>${value}%</strong></div><div class="nk-progress-track"><i style="width:${value}%"></i></div>${bar.note ? `<small>${esc(bar.note, 200)}</small>` : ''}</div>`;
      }).join('')}</div>`;
    case 'tags':
      return `${title_html(props.title)}<div class="nk-tags">${items_text(props.items).slice(0, 20).map(item => `<span>${esc(item, 60)}</span>`).join('')}</div>`;
    case 'faq':
      return `${title_html(props.title)}<div class="nk-faq">${list(props.items).slice(0, 10).map(item => {
        const qa = obj(item);
        return `<div class="nk-faq-item"><h5>${esc(str(qa.question, 300), 300)}</h5><p>${esc(str(qa.answer, 1200), 1200)}</p></div>`;
      }).join('')}</div>`;
    case 'quiz':
      return `${title_html(props.title)}<ol class="nk-quiz">${list(props.items).slice(0, 10).map(item => {
        const qa = obj(item);
        const options = Array.isArray(qa.options) ? qa.options.map(option => str(option, 200)).filter(Boolean) : [];
        return `<li><p class="nk-question">${esc(str(qa.question, 500), 500)}</p>${options.length ? `<ul class="nk-options">${options.map(option => `<li>${esc(option, 200)}</li>`).join('')}</ul>` : ''}<p class="nk-answer"><strong>Answer:</strong> ${esc(str(qa.answer, 1000), 1000)}</p></li>`;
      }).join('')}</ol>`;
    case 'flashcards':
      return `${title_html(props.title)}<div class="nk-flashcards">${list(props.items).slice(0, 12).map(item => {
        const card = obj(item);
        return `<div class="nk-flashcard"><strong>${esc(str(card.front, 300), 300)}</strong><p>${esc(str(card.back, 600), 600)}</p></div>`;
      }).join('')}</div>`;
    case 'details':
      return `${title_html(props.title)}<div class="nk-details">${list(props.items).slice(0, 12).map(item => {
        const detail = obj(item);
        return `<div class="nk-detail"><h5>${esc(str(detail.title, 160), 160)}</h5><p>${esc(str(detail.text, 1200), 1200)}</p></div>`;
      }).join('')}</div>`;
    case 'bar-chart': return chart_block(bar_svg(props), props.caption);
    case 'line-chart': return chart_block(line_svg(props), props.caption);
    case 'donut-chart': return chart_block(`${title_html(props.title)}${donut_svg(props)}`, props.caption);
    case 'concept-map': return chart_block(`${title_html(props.title)}${concept_svg(props)}`, props.caption);
    case 'matrix': {
      const labels = list(props.cells).slice(0, 4);
      const cell = (index: number) => {
        const data = obj(labels[index]);
        return `<div class="nk-matrix-cell"><h5>${esc(str(data.title, 100), 100)}</h5><p>${esc(str(data.text, 600), 600)}</p></div>`;
      };
      const axes = Array.isArray(props.xLabel) || Array.isArray(props.yLabel) ? `<div class="nk-matrix-axes"><span>${esc(text_of(props.yLabel), 60)}</span><span>${esc(text_of(props.xLabel), 60)}</span></div>` : '';
      return `${title_html(props.title)}${axes}<div class="nk-matrix">${cell(0)}${cell(1)}${cell(2)}${cell(3)}</div>`;
    }
    case 'venn': {
      const side = (value: unknown) => obj(value);
      const left = side(props.left), right = side(props.right), both = side(props.both);
      const points = (value: unknown) => items_text(value).slice(0, 5).map(item => `<li>${esc(item, 200)}</li>`).join('');
      return `${title_html(props.title)}<div class="nk-venn"><div class="nk-venn-circles"><span class="nk-v-left"><strong>${esc(str(left.title, 80), 80)}</strong><ul>${points(left.items)}</ul></span><span class="nk-v-right"><strong>${esc(str(right.title, 80), 80)}</strong><ul>${points(right.items)}</ul></span></div>${both.title || items_text(both.items).length ? `<div class="nk-venn-both"><strong>${esc(str(both.title, 80) || 'Shared', 80)}</strong><ul>${points(both.items)}</ul></div>` : ''}</div>`;
    }
    case 'cycle': {
      const stages = list(props.stages).slice(0, 8);
      return `${title_html(props.title)}<div class="nk-cycle">${stages.map((item, index) => {
        const stage = obj(item);
        return `<div class="nk-cycle-stage"><span>${index + 1}</span><strong>${esc(str(item, 90) || str(stage.title, 90), 90)}</strong>${stage.text ? `<small>${esc(stage.text, 260)}</small>` : ''}</div>`;
      }).join('')}</div>`;
    }
    case 'pyramid': {
      const levels = list(props.levels).slice(0, 6);
      return `${title_html(props.title)}<div class="nk-pyramid">${levels.map((item, index) => {
        const level = obj(item);
        const width = 40 + ((index + 1) / levels.length) * 60;
        return `<div class="nk-pyramid-level" style="width:${width.toFixed(0)}%"><strong>${esc(str(level.label, 100) || str(item, 100), 100)}</strong>${level.text ? `<small>${esc(level.text, 260)}</small>` : ''}</div>`;
      }).join('')}</div>`;
    }
    case 'molecule-3d': return three_block(id, props, props.caption);
    case 'geometry-3d': return three_block(id, props, props.caption);
    case 'orbit-3d': return three_block(id, props, props.caption);
    case 'vector-3d': return three_block(id, props, props.caption);
    case 'surface-3d': return three_block(id, props, props.caption);
    case 'lattice-3d': return three_block(id, props, props.caption);
    default: return '';
  }
};

export const render_notes_component = (name: string, raw_props: unknown): string => {
  const id = canonical_notes_component(name);
  if (get_notes_recipe(id)) return render_notes_recipe(id, raw_props);
  if (!notes_component_ids.has(id)) return '';
  const html = render_component_inner(id, obj(raw_props));
  if (!html) return '';
  const wrap_caps = ['hero', 'callout', 'quote', 'code', 'formula', 'bar-chart', 'line-chart', 'donut-chart', 'concept-map', 'molecule-3d', 'geometry-3d', 'orbit-3d', 'vector-3d', 'surface-3d', 'lattice-3d'].includes(id);
  return wrap_caps ? html : `<div class="nk-comp nk-panel">${html}</div>`;
};

// Plain-text projection used when a rich note has to fall back to the vector PDF renderer.
export const notes_component_text = (name: string, raw_props: unknown): string[] => {
  const id = canonical_notes_component(name);
  if (get_notes_recipe(id)) return notes_recipe_text(id, raw_props);
  const p = obj(raw_props);
  const lines: string[] = [];
  const add = (value: unknown, max = 500) => { const text = text_of(value, max); if (text) lines.push(text); };
  add(p.title, 160);
  switch (id) {
    case 'hero': add(p.subtitle, 400); lines.push(...items_text(p.badges)); break;
    case 'keypoints': case 'checklist': case 'tags': lines.push(...items_text(p.items).map(item => `• ${item}`)); break;
    case 'cards': case 'details': case 'flashcards': for (const item of list(p.items)) { const data = obj(item); add(data.title || data.front || data.tag); add(data.text || data.back); } break;
    case 'callout': add(p.text, 1500); break;
    case 'compare': for (const value of [p.left, p.right]) { const side = obj(value); add(side.title); lines.push(...items_text(side.items).map(item => `• ${item}`)); } break;
    case 'steps': case 'flow': for (const item of list(p.items ?? p.steps)) { const step = obj(item); add(str(item, 200) || step.title); add(step.text); } break;
    case 'timeline': for (const item of list(p.events)) { const event = obj(item); lines.push(`${str(event.date, 60)} — ${str(event.title, 120)}`); add(event.text); } break;
    case 'quote': add(p.text, 1000); add(p.source); break;
    case 'glossary': for (const item of list(p.items)) { const term = obj(item); lines.push(`${str(term.term, 100)}: ${str(term.definition, 500)}`); } break;
    case 'code': add(p.caption); add(p.code, 2500); break;
    case 'formula': add(p.expression, 400); add(p.note); break;
    case 'table': { const cols = list(p.columns).map(item => str(item, 80)); lines.push(cols.join(' | ')); for (const row of list(p.rows).slice(0, 20)) lines.push(list(row).map(item => str(item, 200)).join(' | ')); break; }
    case 'stats': for (const item of list(p.items)) { const stat = obj(item); lines.push(`${str(stat.value, 40)} — ${str(stat.label, 120)}`); add(stat.note); } break;
    case 'progress': for (const item of list(p.items)) { const bar = obj(item); lines.push(`${str(bar.label, 100)}: ${Math.round(num(bar.value, 0))}%`); add(bar.note); } break;
    case 'faq': case 'quiz': for (const item of list(p.items)) { const qa = obj(item); add(qa.question || qa.title, 500); lines.push(...(Array.isArray(qa.options) ? qa.options.map(option => `- ${str(option, 200)}`) : [])); if (qa.answer) lines.push(`Answer: ${str(qa.answer, 1000)}`); if (qa.text) add(qa.text, 1000); } break;
    case 'bar-chart': case 'donut-chart': for (const item of list(p.items)) { const point = obj(item); lines.push(`${str(point.label, 80)}: ${num(point.value, 0)}${str(p.unit, 16)}`); } break;
    case 'line-chart': for (const item of list(p.points)) { const point = obj(item); lines.push(`${str(point.label, 80)}: ${num(point.value, 0)}${str(p.unit, 16)}`); } break;
    case 'concept-map': { const nodes = list(p.nodes).map(item => str(obj(item).label, 60) || str(obj(item).id, 30)); lines.push(nodes.join(' → ')); for (const edge of list(p.edges)) { const e = obj(edge); lines.push(`${str(e.from, 30)} → ${str(e.to, 30)}${e.label ? ` (${str(e.label, 60)})` : ''}`); } break; }
    case 'matrix': lines.push(...list(p.cells).map(item => { const cell = obj(item); return `${str(cell.title, 100)}: ${str(cell.text, 400)}`; })); break;
    case 'venn': for (const value of [p.left, p.right, p.both]) { const side = obj(value); add(side.title); lines.push(...items_text(side.items).map(item => `• ${item}`)); } break;
    case 'cycle': lines.push(...list(p.stages).map(item => text_of(item, 300)).filter(Boolean)); break;
    case 'pyramid': lines.push(...list(p.levels).map(item => text_of(item, 300)).filter(Boolean)); break;
    case 'molecule-3d': lines.push(...list(p.atoms).map(atom => str(obj(atom).element, 8)).filter(Boolean)); break;
    case 'geometry-3d': case 'surface-3d': add(p.shape); add(p.note); break;
    case 'orbit-3d': lines.push(...list(p.shells).map(shell => `${num(obj(shell).orbit, 1)}/${num(obj(shell).electrons, 2)}`)); add(p.note); break;
    case 'vector-3d': lines.push(...list(p.vectors).map(vector => { const v = obj(vector); return `${str(v.label, 30)} (${num(v.x)}, ${num(v.y)}, ${num(v.z)})`; })); break;
    case 'lattice-3d': lines.push(`${num(p.rows, 2)}×${num(p.cols, 2)}×${num(p.layers, 2)} ${str(p.element, 8)}`); break;
    default: break;
  }
  return lines.filter(Boolean).slice(0, 80);
};

// Raw HTML block safety: self-contained markup only. Inline scripts/styles are
// allowed for the optional HTML preview, while network-capable tags, external
// resources and form controls are rejected before any renderer sees them.
export const notes_html_safe = (html: string) => {
  if (typeof html !== 'string' || !html.trim() || html.length > 100000) return false;
  if (/<\s*\/?\s*(?:iframe|object|embed|base|form|link|meta|frame|frameset|applet)\b/i.test(html)) return false;
  if (/<\s*script\b[^>]*\bsrc\s*=/i.test(html)) return false;
  if (/\bon[a-z]+\s*=\s*["']?\s*(?:fetch|XMLHttpRequest|WebSocket|importScripts)/i.test(html)) return false;
  if (/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\s*\(/i.test(html)) return false;
  if (/\b(?:window\.open|document\.cookie|localStorage|sessionStorage|indexedDB)\b/i.test(html)) return false;
  if (/\b(?:src|href|action|poster|data|srcset)\s*=\s*["']?\s*(?:https?:|file:|ftp:|blob:|\/\/|data:text\/html|javascript:)/i.test(html)) return false;
  if (/\b(?:javascript|vbscript)\s*:/i.test(html)) return false;
  if (/(?:@import\b|url\s*\(\s*["']?\s*(?:https?:|file:|ftp:|blob:|\/\/))/i.test(html)) return false;
  if (/\b(?:srcdoc)\s*=/i.test(html)) return false;
  return true;
};

export const notes_block_text_parts = (props: unknown): string[] => {
  const out: string[] = [];
  const walk = (value: unknown, depth: number) => {
    if (out.length > 200 || depth > 6) return;
    if (typeof value === 'string') { if (value.trim()) out.push(value); return; }
    if (typeof value === 'number' || typeof value === 'boolean') { out.push(String(value)); return; }
    if (Array.isArray(value)) { for (const item of value.slice(0, 60)) walk(item, depth + 1); return; }
    if (value && typeof value === 'object') {
      for (const [key, item] of Object.entries(value as notes_props).slice(0, 60)) {
        if (['color', 'tone', 'language', 'shape', 'element', 'unit', 'caption'].includes(key)) continue;
        walk(item, depth + 1);
      }
    }
  };
  walk(props, 0);
  return out;
};
