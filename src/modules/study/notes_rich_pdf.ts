import { degrees, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import type { notes } from './notes_schema.ts';
import { canonical_notes_component, notes_component_text } from './notes_kit.ts';
import { get_notes_recipe } from './notes_recipes.ts';
import { note_tones } from './notes_styles.ts';

type block = Extract<notes['sections'][number]['blocks'][number], { type: 'component' }>;
type html_block = Extract<notes['sections'][number]['blocks'][number], { type: 'html' }>;

export type rich_palette = {
  bg: string; ink: string; muted: string; accent: string; accent_soft: string; accent2: string; card: string; border: string; line: string; table_alt: string;
};

export type notes_rich_context = {
  page: () => PDFPage;
  top: () => number;
  set_top: (value: number) => void;
  ensure: (height: number) => void;
  next_page: () => void;
  margin: number;
  content_w: number;
  bottom: number;
  font: PDFFont;
  palette: rich_palette;
  on_accent: string;
  dark: boolean;
  rounded: boolean;
  color: (hex: string) => RGB;
  lines: (value: string, size: number, width: number) => string[];
  clip: (lines: string[], max: number, size: number, width: number) => string[];
  fit_text: (value: string, size: number, width: number) => string;
};

export const draw_notes_panel = (page: PDFPage, x: number, top: number, w: number, h: number, fill: RGB, border: RGB, border_width: number, opacity = 1) => {
  const r = Math.min(12, w / 4, h / 4);
  const path = `M ${r},0 H ${w - r} Q ${w},0 ${w},${r} V ${h - r} Q ${w},${h} ${w - r},${h} H ${r} Q 0,${h} 0,${h - r} V ${r} Q 0,0 ${r},0 Z`;
  page.drawSvgPath(path, { x, y: top, color: fill, borderColor: border, borderWidth: border_width, opacity });
};

const str = (value: unknown, max = 1000) => typeof value === 'string' ? value.trim().slice(0, max) : typeof value === 'number' ? String(value) : '';
const num = (value: unknown, fallback: number) => typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'string' && value.trim() && Number.isFinite(Number(value)) ? Number(value) : fallback;
const obj = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const item_text = (value: unknown, max = 500) => typeof value === 'string' ? value.trim().slice(0, max) : str(obj(value).title || obj(value).label || obj(value).text || obj(value).front || obj(value).question || obj(value).term, max);

const entity_map: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', times: '×', divide: '÷', deg: '°', plusmn: '±', copy: '©', reg: '®', trade: '™', rarr: '→', larr: '←', uarr: '↑', darr: '↓', bull: '•', micro: 'µ', pi: 'π', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', theta: 'θ', lambda: 'λ', mu: 'μ', sigma: 'σ', omega: 'ω', Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω', sum: '∑', radic: '√', infin: '∞', le: '≤', ge: '≥', ne: '≠', asymp: '≈' };
// Model-generated HTML loves to smuggle entities and tags into "plain" text. Strip the
// formatting shit and decode enough of the entity zoo that notes don't print "&amp;".
const decode_entities = (value: string) => value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
  if (body[0] === '#') {
    const point = body[1].toLowerCase() === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
    if (!Number.isFinite(point) || point < 32 || point > 0x10ffff) return ' ';
    try { return String.fromCodePoint(point); } catch { return ' '; }
  }
  return entity_map[body] ?? entity_map[body.toLowerCase()] ?? match;
});

export const html_visible_lines = (html: string): string[] => {
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|svg|canvas|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\s*li\b[^>]*>/gi, '\n• ')
    .replace(/<\s*\/\s*(?:li|p|div|section|article|header|footer|tr|h[1-6]|blockquote|pre)\s*>/gi, '\n')
    .replace(/<\s*\/?\s*(?:td|th)\b[^>]*>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, match => decode_entities(match));
  return decode_entities(cleaned)
    .split(/\r?\n/)
    .map(line => line.replace(/\s+/g, ' ').replace(/^(\s*\|\s*)+|(\s*\|\s*)+$/g, '').trim())
    .filter(Boolean)
    .slice(0, 120);
};

class Painter {
  ctx: notes_rich_context;
  constructor(ctx: notes_rich_context) { this.ctx = ctx; }
  get page() { return this.ctx.page(); }
  get top() { return this.ctx.top(); }
  set top(value: number) { this.ctx.set_top(value); }
  get p() { return this.ctx.palette; }
  get margin() { return this.ctx.margin; }
  get width() { return this.ctx.content_w; }
  col(hex: string) { return this.ctx.color(hex); }
  ensure(height: number) { this.ctx.ensure(height); }
  space(height: number) { this.ctx.set_top(this.ctx.top() - height); }
  new_page() { this.ctx.next_page(); }
  wrap(value: string, size: number, width: number) { return this.ctx.lines(value, size, width); }
  clip(value: string[], max: number, size: number, width: number) { return this.ctx.clip(value, max, size, width); }
  fit(value: string, size: number, width: number) { return this.ctx.fit_text(value, size, width); }
  text_width(value: string, size: number) { return this.ctx.font.widthOfTextAtSize(value, size); }
  text(value: string, x: number, topY: number, size: number, colorHex: string, opacity = 1) {
    if (!value) return;
    this.page.drawText(value, { x, y: topY - size, size, font: this.ctx.font, color: this.col(colorHex), opacity });
  }
  right(value: string, right: number, topY: number, size: number, colorHex: string) {
    if (!value) return;
    this.page.drawText(value, { x: right - this.text_width(value, size), y: topY - size, size, font: this.ctx.font, color: this.col(colorHex) });
  }
  center(value: string, cx: number, topY: number, size: number, colorHex: string) {
    if (!value) return;
    this.page.drawText(value, { x: cx - this.text_width(value, size) / 2, y: topY - size, size, font: this.ctx.font, color: this.col(colorHex) });
  }
  rect(x: number, topY: number, w: number, h: number, fillHex: string, borderHex?: string, borderWidth = 0.7, opacity = 1) {
    this.page.drawRectangle({ x, y: topY - h, width: w, height: h, color: this.col(fillHex), opacity, ...(borderHex ? { borderColor: this.col(borderHex), borderWidth } : {}) });
  }
  panel(x: number, topY: number, w: number, h: number, fillHex = this.p.card, borderHex = this.p.border, borderWidth = 0.7) {
    if (this.ctx.rounded) draw_notes_panel(this.page, x, topY, w, h, this.col(fillHex), this.col(borderHex), borderWidth);
    else this.rect(x, topY, w, h, fillHex, borderHex, borderWidth);
  }
  line(x1: number, y1: number, x2: number, y2: number, colorHex: string, thickness = 0.8, opacity = 1) {
    this.page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, color: this.col(colorHex), opacity });
  }
  circle(cx: number, cy: number, radius: number, fillHex: string, opacity = 1, borderHex?: string, borderWidth = 0.8) {
    this.page.drawCircle({ x: cx, y: cy, size: radius, color: this.col(fillHex), opacity, ...(borderHex ? { borderColor: this.col(borderHex), borderWidth } : {}) });
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, opts: { fill?: string; border?: string; borderWidth?: number; opacity?: number; rotate?: number } = {}) {
    this.page.drawEllipse({ x: cx, y: cy, xScale: rx, yScale: ry, ...(opts.fill ? { color: this.col(opts.fill), opacity: opts.opacity ?? 1 } : {}), ...(opts.border ? { borderColor: this.col(opts.border), borderWidth: opts.borderWidth ?? 1 } : {}), ...(opts.rotate ? { rotate: degrees(opts.rotate) } : {}) });
  }
  lines_at(items: string[], x: number, topY: number, size: number, leading: number, colorHex: string) {
    let y = topY;
    for (const line of items) { this.text(line, x, y, size, colorHex); y -= leading; }
    return topY - y;
  }
  title(value: string) {
    const raw = value.trim();
    if (!raw) return;
    const text_lines = this.clip(this.wrap(raw, 11, this.width - 12), 2, 11, this.width - 12);
    const height = 8 + text_lines.length * 14 + 2;
    this.ensure(height + 8);
    const y = this.top;
    this.page.drawRectangle({ x: this.margin, y: y - 11, width: 3, height: 11, color: this.col(this.p.accent) });
    this.lines_at(text_lines, this.margin + 10, y, 11, 14, this.p.ink);
    this.top = y - height;
  }
  pill_layout(labels: string[], maxWidth: number, size = 8.2) {
    const rows: Array<Array<{ label: string; x: number; w: number }>> = [];
    let row: Array<{ label: string; x: number; w: number }> = [];
    let x = 0;
    for (const raw of labels) {
      const label = this.fit(raw.replace(/\s+/g, ' '), size, Math.max(36, maxWidth - 16));
      const w = Math.min(maxWidth, this.text_width(label, size) + 14);
      if (row.length && x + w > maxWidth) { rows.push(row); row = []; x = 0; }
      row.push({ label, x, w }); x += w + 6;
    }
    if (row.length) rows.push(row);
    return { rows, height: rows.length ? rows.length * 20 - 4 : 0 };
  }
  draw_pills(layout: ReturnType<Painter['pill_layout']>, x: number, topY: number, theme: 'accent' | 'badge' = 'badge', size = 8.2) {
    let y = topY;
    for (const row of layout.rows) {
      for (const pill of row) {
        this.rect(x + pill.x, y, pill.w, 15, theme === 'accent' ? this.p.accent : this.p.accent_soft, theme === 'accent' ? undefined : this.p.accent, 0.6);
        this.text(pill.label, x + pill.x + 7, y - 1.5, size, theme === 'accent' ? this.ctx.on_accent : this.p.accent);
      }
      y -= 20;
    }
    return topY - y;
  }
  caption(value: string) {
    const raw = value.trim();
    if (!raw) return;
    const text_lines = this.clip(this.wrap(raw, 8.8, this.width - 24), 3, 8.8, this.width - 24);
    this.ensure(text_lines.length * 12.5 + 8);
    this.lines_at(text_lines, this.margin + 12, this.top, 8.8, 12.5, this.p.muted);
    this.space(text_lines.length * 12.5 + 4);
  }
}

const chart_palette = ['#0f766e', '#2563eb', '#d97706', '#db2777', '#7c3aed', '#0891b2', '#65a30d', '#dc2626'];
const element_colors: Record<string, string> = { H: '#94a3b8', C: '#334155', N: '#3b82f6', O: '#ef4444', S: '#eab308', Cl: '#22c55e', Na: '#a855f7', Fe: '#b45309', Ca: '#64748b' };

const draw_cards = (p: Painter, props: Record<string, unknown>, opts: { flash?: boolean; detail?: boolean } = {}) => {
  const items = list(props.items).slice(0, 12).map(obj);
  if (!items.length) return;
  const columns = opts.detail ? 1 : Math.max(2, Math.min(3, Math.round(num(props.columns, 2))));
  const gap = 10;
  const card_w = (p.width - gap * (columns - 1)) / columns;
  const inner = card_w - 22;
  for (let offset = 0; offset < items.length; offset += columns) {
    const row = items.slice(offset, offset + columns);
    const measured = row.map(raw => {
      const tag = str(raw.tag, 24);
      const front = str(raw.front, 160);
      const title = str(raw.title, 160);
      const heading = (opts.flash ? (front || title) : title) || (opts.detail ? str(raw.title, 160) : '');
      const body = str(opts.flash ? (raw.back || raw.text) : (raw.text || raw.back), 900);
      const title_lines = heading ? p.clip(p.wrap(heading, 10.2, inner), 2, 10.2, inner) : [];
      const body_lines = body ? p.clip(p.wrap(body, 9.2, inner), 6, 9.2, inner) : [];
      const height = 14 + (tag ? 18 : 0) + (opts.flash ? 12 : 0) + title_lines.length * 13.5 + (body_lines.length ? 5 + body_lines.length * 12.5 : 0) + 12;
      return { raw, tag, heading, body, title_lines, body_lines, height };
    });
    const row_h = Math.min(360, Math.max(...measured.map(item => item.height)));
    p.ensure(row_h + 12);
    let y = p.top;
    for (let index = 0; index < measured.length; index++) {
      const item = measured[index];
      const x = p.margin + index * (card_w + gap);
      p.panel(x, y, card_w, row_h, p.p.card, p.p.border);
      p.rect(x, y, 3, row_h, index % 2 ? p.p.accent2 : p.p.accent);
      let cursor = y - 11;
      if (item.tag) {
        const tag_layout = p.pill_layout([item.tag], inner, 7.4);
        p.draw_pills(tag_layout, x + 12, cursor, 'badge', 7.4);
        cursor -= tag_layout.height + 4;
      }
      if (opts.flash) {
        p.text(str(item.raw.front, 40) ? 'FRONT' : 'TERM', x + 12, cursor, 7, p.p.accent);
        cursor -= 11;
      }
      if (item.title_lines.length) {
        p.lines_at(item.title_lines, x + 12, cursor, 10.2, 13.5, p.p.ink);
        cursor -= item.title_lines.length * 13.5;
      }
      if (opts.flash) { cursor -= 5; p.text('BACK', x + 12, cursor, 7, p.p.accent2); cursor -= 11; }
      if (item.body_lines.length) p.lines_at(item.body_lines, x + 12, item.title_lines.length ? cursor - 5 : cursor, 9.2, 12.5, p.p.muted);
    }
    p.top = y - row_h - 10;
  }
};

const draw_table = (p: Painter, columns: string[], rows: string[][]) => {
  if (!columns.length) return;
  const size = 9.2, leading = 12.6, pad_x = 6, pad_y = 6;
  const raw = columns.map((column, index) => {
    let max = p.text_width(column, size);
    for (const row of rows) max = Math.max(max, p.text_width(row[index] || '', size));
    return Math.min(260, Math.max(50, max + pad_x * 2 + 4));
  });
  const total = raw.reduce((sum, value) => sum + value, 0);
  const widths = raw.map(value => value / total * p.width);
  const diff = p.width - widths.reduce((sum, value) => sum + value, 0);
  widths[widths.indexOf(Math.max(...widths))] += diff;
  const header_cells = columns.map((column, index) => p.wrap(column, size, widths[index] - pad_x * 2));
  const header_h = Math.max(...header_cells.map(cell => cell.length)) * leading + pad_y * 2;
  const row_cells = rows.map(row => row.map((cell, index) => p.wrap(cell || '', size, widths[index] - pad_x * 2)));
  const draw_header = () => {
    p.ensure(header_h + 26);
    let x = p.margin;
    for (let index = 0; index < widths.length; index++) {
      p.rect(x, p.top, widths[index], header_h, p.p.accent);
      let y = p.top - pad_y;
      for (const line of header_cells[index]) { p.text(line, x + pad_x, y - size, size, p.ctx.on_accent); y -= leading; }
      x += widths[index];
    }
    p.top = p.top - header_h;
  };
  draw_header();
  for (let row_index = 0; row_index < row_cells.length; row_index++) {
    const cells = row_cells[row_index];
    const height = Math.max(...cells.map(cell => cell.length)) * leading + pad_y * 2;
    if (p.top - height < p.ctx.bottom) { p.new_page(); draw_header(); }
    if (row_index % 2 === 1) p.rect(p.margin, p.top, p.width, height, p.p.table_alt);
    let x = p.margin;
    for (let col = 0; col < widths.length; col++) {
      let y = p.top - pad_y;
      for (const line of cells[col]) { p.text(line, x + pad_x, y - size, size, p.p.ink); y -= leading; }
      x += widths[col];
    }
    p.line(p.margin, p.top - height, p.margin + p.width, p.top - height, p.p.line, 0.5);
    p.top = p.top - height;
  }
  p.space(8);
};

const draw_qa = (p: Painter, props: Record<string, unknown>, quiz: boolean) => {
  const items = list(props.items).slice(0, 12).map(obj);
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const question = str(item.question || item.title, 500);
    const answer = str(item.answer || item.text, 1200);
    const options = list(item.options).slice(0, 6).map(option => str(option, 200)).filter(Boolean);
    const q_lines = p.clip(p.wrap(question, 10.2, p.width - 52), 4, 10.2, p.width - 52);
    const option_lines = options.map(option => p.clip(p.wrap(option, 9.2, p.width - 86), 2, 9.2, p.width - 86));
    const answer_lines = answer ? p.clip(p.wrap(answer, 9.4, p.width - 60), 8, 9.4, p.width - 60) : [];
    const answer_h = answer_lines.length ? 12 + answer_lines.length * 12.8 + 12 : 0;
    const height = 10 + Math.max(26, q_lines.length * 14) + (option_lines.length ? 8 + option_lines.reduce((sum, lines) => sum + lines.length * 11.5 + 4, 0) : 0) + (answer_h ? 8 + answer_h : 0) + 10;
    p.ensure(height + 10);
    const y = p.top;
    p.panel(p.margin, y, p.width, height, p.p.card, p.p.border);
    if (quiz) {
      p.circle(p.margin + 22, y - 22, 11, p.p.accent);
      p.center(String(index + 1).padStart(2, '0'), p.margin + 22, y - 15.5, 8, p.ctx.on_accent);
      p.lines_at(q_lines, p.margin + 42, y - 10, 10.2, 14, p.p.ink);
    } else {
      p.rect(p.margin + 10, y - 10, 22, 18, p.p.accent_soft, p.p.accent, 0.65);
      p.center('Q', p.margin + 21, y - 5, 9, p.p.accent);
      p.lines_at(q_lines, p.margin + 42, y - 10, 10.2, 14, p.p.ink);
    }
    let cursor = y - 10 - Math.max(26, q_lines.length * 14);
    for (let option_index = 0; option_index < option_lines.length; option_index++) {
      p.rect(p.margin + 42, cursor - 10, 15, 14, p.p.table_alt, p.p.border, 0.5);
      p.center(String.fromCharCode(65 + option_index), p.margin + 49.5, cursor - 6, 8, p.p.muted);
      p.lines_at(option_lines[option_index], p.margin + 64, cursor - 1, 9.2, 11.5, p.p.ink);
      cursor -= option_lines[option_index].length * 11.5 + 5;
    }
    cursor -= option_lines.length ? 6 : 0;
    if (answer_lines.length) {
      const box_top = cursor;
      p.rect(p.margin + 12, box_top, p.width - 24, answer_h, p.p.accent_soft);
      p.text('ANSWER', p.margin + 24, box_top - 7, 7.2, p.p.accent);
      p.lines_at(answer_lines, p.margin + 24, box_top - 18, 9.4, 12.8, p.p.ink);
    }
    p.top = y - height - 10;
  }
};

const draw_scene_panel = (p: Painter, title: string, note: string, draw: (cx: number, cy: number, y: number) => void) => {
  p.title(title);
  const has_note = Boolean(note);
  const scene_h = 200;
  const note_lines = has_note ? p.clip(p.wrap(note, 8.8, p.width - 26), 3, 8.8, p.width - 26) : [];
  const height = scene_h + (note_lines.length ? note_lines.length * 12 + 12 : 0);
  p.ensure(height + 8);
  const y = p.top;
  p.panel(p.margin, y, p.width, scene_h, p.p.card, p.p.border);
  draw(p.margin + p.width / 2, y - scene_h / 2, y);
  p.top = y - scene_h;
  if (note_lines.length) { p.lines_at(note_lines, p.margin + 12, p.top - 6, 8.8, 12, p.p.muted); p.top = p.top - note_lines.length * 12 - 6; }
};

const draw_sphere_scene = (p: Painter, props: Record<string, unknown>) => {
  const cx = p.margin + p.width / 2, cy = p.top - 100, R = 58;
  const title = str(props.title, 140) || 'Orbital model';
  const shells = list(props.shells).slice(0, 4).map(obj);
  const note = str(props.note, 500);
  draw_scene_panel(p, title, note, (scx, scy) => {
    p.circle(scx, scy, 8, p.p.accent);
    p.circle(scx, scy, 3, '#ffffff', 0.72);
    shells.forEach((shell, index) => {
      const orbit = Math.max(1, Math.min(4, Math.round(num(shell.orbit, index + 1))));
      const electrons = Math.max(1, Math.min(8, Math.round(num(shell.electrons, 2))));
      const rx = 42 + (orbit - 1) * 27, ry = rx * 0.42;
      const rotate = -18 + orbit * 11;
      p.ellipse(scx, scy, rx, ry, { border: orbit % 2 ? p.p.accent : p.p.accent2, borderWidth: 1.1, rotate });
      const rad = rotate * Math.PI / 180;
      for (let e = 0; e < electrons; e++) {
        const angle = (Math.PI * 2 * e) / electrons + orbit * 0.7;
        const ex = rx * Math.cos(angle), ey = ry * Math.sin(angle);
        const x = scx + ex * Math.cos(rad) - ey * Math.sin(rad);
        const y = scy + ex * Math.sin(rad) + ey * Math.cos(rad);
        p.circle(x, y, 2.7, orbit % 2 ? p.p.accent2 : p.p.accent, 1, '#ffffff', 0.7);
      }
    });
  });
  void cx; void cy; void R;
};

const draw_molecule_scene = (p: Painter, props: Record<string, unknown>) => {
  const title = str(props.title, 140) || 'Molecule model';
  const atoms = list(props.atoms).slice(0, 14).map((value, index) => {
    const atom = obj(value);
    return { index, element: str(atom.element, 4) || 'C', x: num(atom.x, 0), y: num(atom.y, 0), z: num(atom.z, 0) };
  });
  const bonds = list(props.bonds).slice(0, 20).map((value, index) => {
    const bond = obj(value);
    return { a: Math.round(num(bond.a, index)), b: Math.round(num(bond.b, index + 1)) };
  });
  const note = str(props.note, 500);
  draw_scene_panel(p, title, note, (scx, scy) => {
    const scale = 38;
    const project = (atom: { x: number; y: number; z: number }) => ({ x: scx + (atom.x - atom.z) * scale * 0.78, y: scy + atom.y * scale - (atom.x + atom.z) * scale * 0.28 });
    const points = atoms.map(atom => ({ ...atom, point: project(atom) }));
    for (const bond of bonds) {
      const a = points[bond.a], b = points[bond.b];
      if (!a || !b) continue;
      p.line(a.point.x, a.point.y, b.point.x, b.point.y, p.p.muted, 1.6, 0.55);
    }
    for (const atom of points) {
      const radius = atom.element === 'H' ? 7 : atom.element === 'O' || atom.element === 'N' ? 9.5 : 10.5;
      const fill = element_colors[atom.element] || p.p.accent2;
      p.circle(atom.point.x, atom.point.y, radius, fill, 1, '#ffffff', 0.8);
      p.center(atom.element, atom.point.x, atom.point.y - 2.7, 6.8, atom.element === 'H' ? '#0f172a' : '#ffffff');
    }
  });
};

const draw_geometry_scene = (p: Painter, props: Record<string, unknown>) => {
  const shape = str(props.shape, 24).toLowerCase() || 'cube';
  const title = str(props.title, 140) || '3D shape';
  const note = str(props.note, 500);
  draw_scene_panel(p, title, note, (scx, scy) => {
    const scale = 46;
    const project = (v: [number, number, number]) => ({ x: scx + (v[0] - v[2]) * scale * 0.78, y: scy + v[1] * scale - (v[0] + v[2]) * scale * 0.28 });
    const draw_edges = (vertices: Array<[number, number, number]>, edges: Array<[number, number]>) => {
      const pts = vertices.map(project);
      for (const [a, b] of edges) if (pts[a] && pts[b]) p.line(pts[a].x, pts[a].y, pts[b].x, pts[b].y, p.p.accent, 1.4, 0.85);
      for (const pt of pts) p.circle(pt.x, pt.y, 2.7, p.p.accent2, 1, '#ffffff', 0.7);
    };
    if (shape === 'sphere') {
      p.circle(scx, scy, 52, p.p.accent_soft, 1, p.p.accent, 1.3);
      p.ellipse(scx, scy, 52, 17, { border: p.p.accent, borderWidth: 0.9, opacity: 0.65 });
      p.ellipse(scx, scy, 52, 17, { border: p.p.accent2, borderWidth: 0.9, rotate: 90 });
      p.ellipse(scx, scy, 52, 17, { border: p.p.muted, borderWidth: 0.7, rotate: 35 });
    } else if (shape === 'cone') {
      p.ellipse(scx, scy - 48, 48, 15, { fill: p.p.accent_soft, border: p.p.accent, borderWidth: 1.2 });
      p.line(scx - 48, scy - 48, scx, scy + 54, p.p.accent, 1.4);
      p.line(scx + 48, scy - 48, scx, scy + 54, p.p.accent, 1.4);
      p.line(scx, scy + 54, scx, scy - 48, p.p.muted, 0.8, 0.55);
      p.ellipse(scx, scy - 48, 48, 15, { border: p.p.accent, borderWidth: 1.1 });
      p.ellipse(scx, scy - 48, 48, 15, { border: p.p.accent2, borderWidth: 0.7, rotate: 0 });
    } else if (shape === 'cylinder') {
      p.ellipse(scx, scy - 48, 40, 13, { fill: p.p.accent_soft, border: p.p.accent, borderWidth: 1.2 });
      p.ellipse(scx, scy + 48, 40, 13, { fill: p.p.accent_soft, border: p.p.accent, borderWidth: 1.2 });
      p.line(scx - 40, scy - 48, scx - 40, scy + 48, p.p.accent, 1.3);
      p.line(scx + 40, scy - 48, scx + 40, scy + 48, p.p.accent, 1.3);
      p.line(scx, scy - 48, scx, scy + 48, p.p.muted, 0.8, 0.45);
    } else if (shape === 'torus') {
      p.ellipse(scx, scy, 54, 30, { border: p.p.accent, borderWidth: 16, opacity: 0.35 });
      p.ellipse(scx, scy, 54, 30, { border: p.p.accent, borderWidth: 1.2 });
      p.ellipse(scx, scy, 27, 13, { border: p.p.accent2, borderWidth: 1.1 });
      p.ellipse(scx, scy, 54, 30, { border: p.p.muted, borderWidth: 0.7, rotate: 0 });
    } else if (shape === 'tetrahedron') {
      const s = 0.88;
      const vertices: Array<[number, number, number]> = [[s, s, s], [s, -s, -s], [-s, s, -s], [-s, -s, s]];
      draw_edges(vertices, [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]]);
      p.ellipse(scx, scy, 48, 48, { border: p.p.muted, borderWidth: 0.6, opacity: 0.35 });
    } else if (shape === 'octahedron') {
      const s = 1.05;
      const vertices: Array<[number, number, number]> = [[s, 0, 0], [-s, 0, 0], [0, s, 0], [0, -s, 0], [0, 0, s], [0, 0, -s]];
      draw_edges(vertices, [[0, 2], [0, 3], [0, 4], [0, 5], [1, 2], [1, 3], [1, 4], [1, 5], [2, 4], [2, 5], [3, 4], [3, 5]]);
    } else {
      const v = 0.82;
      const vertices: Array<[number, number, number]> = [
        [-v, -v, -v], [v, -v, -v], [v, v, -v], [-v, v, -v],
        [-v, -v, v], [v, -v, v], [v, v, v], [-v, v, v]
      ];
      draw_edges(vertices, [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]);
      p.ellipse(scx, scy, 56, 56, { border: p.p.muted, borderWidth: 0.6, opacity: 0.28 });
    }
  });
};

const draw_vector_scene = (p: Painter, props: Record<string, unknown>) => {
  const title = str(props.title, 140) || 'Vector diagram';
  const vectors = list(props.vectors).slice(0, 6).map(value => {
    const vector = obj(value);
    return { label: str(vector.label, 24), x: num(vector.x, 0), y: num(vector.y, 0), z: num(vector.z, 0), color: str(vector.color, 16) };
  });
  const note = str(props.note, 500);
  draw_scene_panel(p, title, note, (scx, scy) => {
    const scale = 68;
    const project = (v: [number, number, number]) => ({ x: scx + (v[0] - v[2]) * scale * 0.78, y: scy + v[1] * scale - (v[0] + v[2]) * scale * 0.28 });
    const origin = project([0, 0, 0]);
    const axes: Array<[string, [number, number, number]]> = [['x', [1, 0, 0]], ['y', [0, 1, 0]], ['z', [0, 0, 1]]];
    for (const [label, vector] of axes) {
      const end = project(vector);
      p.line(origin.x, origin.y, end.x, end.y, p.p.muted, 1, 0.55);
      p.circle(end.x, end.y, 2, p.p.muted);
      p.text(label, end.x + 5, end.y - 3, 8, p.p.muted);
    }
    vectors.forEach((vector, index) => {
      const end = project([vector.x, vector.y, vector.z]);
      const fill = vector.color && /^#[0-9a-f]{6}$/i.test(vector.color) ? vector.color : chart_palette[index % chart_palette.length];
      p.line(origin.x, origin.y, end.x, end.y, fill, 1.8, 0.95);
      p.circle(end.x, end.y, 3, fill, 1, '#ffffff', 0.6);
      p.text(vector.label || `v${index + 1}`, end.x + 6, end.y, 8, p.p.ink);
    });
    p.circle(origin.x, origin.y, 2.5, p.p.ink);
    p.text('O', origin.x - 12, origin.y + 2, 7.5, p.p.muted);
  });
};

const draw_surface_scene = (p: Painter, props: Record<string, unknown>) => {
  const shape = str(props.shape, 20).toLowerCase() || 'saddle';
  const title = str(props.title, 140) || 'Surface plot';
  const note = str(props.note, 500);
  const f = (x: number, y: number) => {
    if (shape === 'dome') return Math.sqrt(Math.max(0, 1 - x * x - y * y)) * 1.15 - 0.5;
    if (shape === 'wave') return Math.sin(x * 2.7) * Math.cos(y * 2.4) * 0.85;
    if (shape === 'cone') return 0.9 - Math.sqrt(x * x + y * y);
    return x * x - y * y;
  };
  draw_scene_panel(p, title, note, (scx, scy) => {
    const n = 11, span = 1, scale = 56;
    const project = (x: number, y: number, z: number) => ({
      x: scx + (x - y) * scale * 0.78,
      y: scy + z * scale * 0.86 - (x + y) * scale * 0.3
    });
    const grid: Array<Array<{ x: number; y: number }>> = [];
    for (let i = 0; i < n; i++) {
      const row: Array<{ x: number; y: number }> = [];
      for (let j = 0; j < n; j++) {
        const x = -span + (2 * span * j) / (n - 1);
        const y = -span + (2 * span * i) / (n - 1);
        row.push(project(x, y, f(x, y)));
      }
      grid.push(row);
    }
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n - 1; j++) p.line(grid[i][j].x, grid[i][j].y, grid[i][j + 1].x, grid[i][j + 1].y, i % 2 ? p.p.accent : p.p.accent2, 0.85, 0.6);
      for (let j = 0; j < n - 1; j++) p.line(grid[j][i].x, grid[j][i].y, grid[j + 1][i].x, grid[j + 1][i].y, i % 2 ? p.p.accent2 : p.p.accent, 0.85, 0.6);
    }
  });
};

const draw_lattice_scene = (p: Painter, props: Record<string, unknown>) => {
  const title = str(props.title, 140) || 'Crystal lattice';
  const rows = Math.max(1, Math.min(3, Math.round(num(props.rows, 2))));
  const cols = Math.max(1, Math.min(3, Math.round(num(props.cols, 2))));
  const layers = Math.max(1, Math.min(3, Math.round(num(props.layers, 2))));
  const element = str(props.element, 4) || 'Na';
  const note = str(props.note, 500);
  draw_scene_panel(p, title, note, (scx, scy) => {
    const spacing = 42, scale = 38;
    const project = (x: number, y: number, z: number) => ({
      x: scx + (x - z) * scale * 0.78,
      y: scy + y * scale - (x + z) * scale * 0.28
    });
    const points: Array<{ x: number; y: number; z: number; px: number; py: number }> = [];
    for (let l = 0; l < layers; l++) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = (c - (cols - 1) / 2) * spacing / 38;
      const y = (l - (layers - 1) / 2) * spacing / 38;
      const z = (r - (rows - 1) / 2) * spacing / 38;
      const pt = project(x, y, z);
      points.push({ x, y, z, px: pt.x, py: pt.y });
    }
    const by_key = new Map(points.map(point => [`${point.x.toFixed(2)}:${point.y.toFixed(2)}:${point.z.toFixed(2)}`, point]));
    for (const a of points) {
      const neighbors = [
        [a.x + spacing / 38, a.y, a.z], [a.x, a.y + spacing / 38, a.z], [a.x, a.y, a.z + spacing / 38]
      ];
      for (const [x, y, z] of neighbors) {
        const b = by_key.get(`${x.toFixed(2)}:${y.toFixed(2)}:${z.toFixed(2)}`);
        if (b) p.line(a.px, a.py, b.px, b.py, p.p.muted, 1, 0.45);
      }
    }
    points.sort((a, b) => (a.x + a.z) - (b.x + b.z));
    for (const point of points) {
      p.circle(point.px, point.py, 7.5, p.p.accent_soft, 1, p.p.accent, 1);
      p.center(element, point.px, point.py - 2.5, 6, p.p.accent);
    }
  });
};

const render_component = (p: Painter, id: string, props: Record<string, unknown>) => {
  if (id === 'hero') {
    const title = str(props.title, 180);
    const subtitle = str(props.subtitle, 600);
    const badges = list(props.badges).slice(0, 8).map(item => str(item, 40)).filter(Boolean);
    const title_lines = title ? p.clip(p.wrap(title, 19, p.width - 46), 3, 19, p.width - 46) : [];
    const subtitle_lines = subtitle ? p.clip(p.wrap(subtitle, 10.4, p.width - 46), 4, 10.4, p.width - 46) : [];
    const badge_layout = p.pill_layout(badges, p.width - 46, 8.2);
    const height = 22 + title_lines.length * 24 + (subtitle_lines.length ? 6 + subtitle_lines.length * 14.5 : 0) + (badge_layout.height ? 10 + badge_layout.height : 0) + 20;
    p.ensure(height + 10);
    const y = p.top;
    p.panel(p.margin, y, p.width, height, p.p.accent_soft, p.p.accent, 0.8);
    p.rect(p.margin, y, 5, height, p.p.accent);
    if (title_lines.length) p.lines_at(title_lines, p.margin + 22, y - 18, 19, 24, p.p.ink);
    let cursor = y - 18 - title_lines.length * 24;
    if (subtitle_lines.length) { cursor -= 6; p.lines_at(subtitle_lines, p.margin + 22, cursor, 10.4, 14.5, p.p.muted); cursor -= subtitle_lines.length * 14.5; }
    if (badge_layout.height) { cursor -= 10; p.draw_pills(badge_layout, p.margin + 22, cursor, 'badge', 8.2); }
    p.top = y - height - 12;
    return;
  }
  if (id === 'keypoints' || id === 'checklist') {
    p.title(str(props.title, 160));
    const items = list(props.items).slice(0, 14);
    for (const raw of items) {
      const title = typeof raw === 'string' ? '' : str(obj(raw).title, 160);
      const body = typeof raw === 'string' ? str(raw, 800) : str(obj(raw).text || obj(raw).title, 800);
      const text = title && str(obj(raw).text, 800) ? `${title}: ${str(obj(raw).text, 800)}` : (title || body);
      const maxWidth = p.width - 22;
      const lines = p.clip(p.wrap(text, 10, maxWidth), 6, 10, maxWidth);
      p.ensure(lines.length * 14.5 + 6);
      const y = p.top;
      if (id === 'checklist') {
        p.rect(p.margin + 2, y - 10, 9, 9, p.p.card, p.p.accent, 0.9);
        p.line(p.margin + 4, y - 6.2, p.margin + 5.8, y - 8.2, p.p.accent2, 1.2);
        p.line(p.margin + 5.8, y - 8.2, p.margin + 9.2, y - 4.2, p.p.accent2, 1.2);
      } else {
        p.circle(p.margin + 6, y - 5.5, 2.2, p.p.accent2);
      }
      p.lines_at(lines, p.margin + 20, y, 10, 14.5, p.p.ink);
      p.top = y - lines.length * 14.5 - 4;
    }
    p.space(6);
    return;
  }
  if (id === 'cards') { p.title(str(props.title, 160)); draw_cards(p, props); return; }
  if (id === 'callout') {
    const title = str(props.title, 100);
    const body = str(props.text, 1800);
    const tones = note_tones(p.ctx.dark), key = str(props.tone, 12).toLowerCase();
    const tone = key === 'caution' || key === 'tip' ? tones[key] : { bg: p.p.accent_soft, fg: p.p.accent };
    const lines = p.clip(p.wrap(body, 10, p.width - 52), 32, 10, p.width - 52);
    const height = 16 + (title ? 14 : 0) + lines.length * 14.5 + 14;
    p.ensure(height + 10);
    const y = p.top;
    p.panel(p.margin, y, p.width, height, tone.bg, tone.fg, 0.6);
    if (!p.ctx.rounded) p.rect(p.margin, y, 4, height, tone.fg);
    let cursor = y - 12;
    if (title) { p.text(title, p.margin + 16, cursor, 8.8, tone.fg); cursor -= 14; }
    p.lines_at(lines, p.margin + 16, cursor, 10, 14.5, p.p.ink);
    p.top = y - height - 11;
    return;
  }
  if (id === 'compare') {
    p.title(str(props.title, 160));
    const sides = [obj(props.left), obj(props.right)];
    const gap = 10, col_w = (p.width - gap) / 2;
    const measured = sides.map((side, index) => {
      const title = str(side.title, 100) || (index === 0 ? 'First' : 'Second');
      const items = list(side.items).slice(0, 10).map(item => item_text(item, 300)).filter(Boolean);
      const title_lines = p.clip(p.wrap(title, 10.4, col_w - 24), 2, 10.4, col_w - 24);
      const item_blocks = items.map(item => p.clip(p.wrap(item, 9.2, col_w - 38), 4, 9.2, col_w - 38));
      return { title_lines, item_blocks };
    });
    const maxItems = Math.max(...measured.map(side => side.item_blocks.reduce((sum, lines) => sum + lines.length * 12.5 + 4, 0)));
    const height = 14 + Math.max(...measured.map(side => side.title_lines.length * 14)) + 8 + Math.min(380, maxItems) + 12;
    p.ensure(height + 10);
    const y = p.top;
    measured.forEach((side, index) => {
      const x = p.margin + index * (col_w + gap);
      p.panel(x, y, col_w, height, p.p.card, p.p.border);
      p.rect(x, y, col_w, 3, index === 0 ? p.p.accent : p.p.accent2);
      p.lines_at(side.title_lines, x + 12, y - 12, 10.4, 14, index === 0 ? p.p.accent : p.p.accent2);
      let cursor = y - 12 - side.title_lines.length * 14 - 8;
      for (const block of side.item_blocks) {
        if (cursor - block.length * 12.5 < y - height + 8) break;
        p.circle(x + 15, cursor - 5, 1.8, index === 0 ? p.p.accent2 : p.p.accent);
        p.lines_at(block, x + 24, cursor, 9.2, 12.5, p.p.ink);
        cursor -= block.length * 12.5 + 4;
      }
    });
    p.top = y - height - 10;
    return;
  }
  if (id === 'steps') {
    p.title(str(props.title, 160));
    const items = list(props.items).slice(0, 12);
    for (let index = 0; index < items.length; index++) {
      const raw = items[index];
      const title = typeof raw === 'string' ? '' : str(obj(raw).title, 160);
      const body = typeof raw === 'string' ? str(raw, 800) : str(obj(raw).text, 800);
      const text = [title, body].filter(Boolean).join(': ') || item_text(raw, 800);
      const lines = p.clip(p.wrap(text, 10, p.width - 48), 5, 10, p.width - 48);
      const height = Math.max(28, lines.length * 14.5 + 4);
      p.ensure(height + 6);
      const y = p.top;
      p.line(p.margin + 15, y + 4, p.margin + 15, y - height + 4, p.p.line, 1.2);
      p.circle(p.margin + 15, y - 11, 11, p.p.accent);
      p.center(String(index + 1), p.margin + 15, y - 15, 8.5, p.ctx.on_accent);
      p.lines_at(lines, p.margin + 38, y, 10, 14.5, p.p.ink);
      p.top = y - height - 4;
    }
    p.space(6);
    return;
  }
  if (id === 'flow') {
    p.title(str(props.title, 160));
    const steps = list(props.steps).slice(0, 12);
    if (!steps.length) return;
    const cols = steps.length <= 2 ? Math.max(1, steps.length) : Math.min(3, steps.length);
    const gap = 10, w = (p.width - gap * (cols - 1)) / cols;
    for (let offset = 0; offset < steps.length; offset += cols) {
      const row = steps.slice(offset, offset + cols);
      const measured = row.map(raw => {
        const title = typeof raw === 'string' ? str(raw, 160) : str(obj(raw).title, 160);
        const body = typeof raw === 'string' ? '' : str(obj(raw).text, 500);
        const title_lines = p.clip(p.wrap(title || item_text(raw, 160), 9.6, w - 20), 3, 9.6, w - 20);
        const body_lines = body ? p.clip(p.wrap(body, 8.8, w - 20), 4, 8.8, w - 20) : [];
        return { title_lines, body_lines };
      });
      const row_h = Math.max(...measured.map(item => 14 + item.title_lines.length * 12.5 + (item.body_lines.length ? 3 + item.body_lines.length * 11.5 : 0) + 10));
      p.ensure(row_h + 10);
      const y = p.top;
      measured.forEach((item, index) => {
        const x = p.margin + index * (w + gap);
        p.panel(x, y, w, row_h, p.p.card, p.p.border);
        p.rect(x, y, w, 3, index % 2 ? p.p.accent2 : p.p.accent);
        if (offset + index > 0) p.line(x - gap + 1, y - row_h / 2, x - 2, y - row_h / 2, p.p.muted, 1, 0.55);
        p.lines_at(item.title_lines, x + 10, y - 11, 9.6, 12.5, p.p.ink);
        if (item.body_lines.length) p.lines_at(item.body_lines, x + 10, y - 11 - item.title_lines.length * 12.5 - 3, 8.8, 11.5, p.p.muted);
      });
      p.top = y - row_h - 10;
    }
    return;
  }
  if (id === 'timeline') {
    p.title(str(props.title, 160));
    const events = list(props.events).slice(0, 12).map(obj);
    for (const event of events) {
      const date = str(event.date, 60);
      const title = str(event.title, 140);
      const body = str(event.text, 700);
      const title_lines = p.clip(p.wrap(title || date, 10.2, p.width - 112), 2, 10.2, p.width - 112);
      const body_lines = body ? p.clip(p.wrap(body, 9.2, p.width - 112), 5, 9.2, p.width - 112) : [];
      const height = 12 + title_lines.length * 13.5 + (body_lines.length ? 3 + body_lines.length * 12.5 : 0) + 10;
      p.ensure(height + 8);
      const y = p.top;
      p.line(p.margin + 92, y + 2, p.margin + 92, y - height - 8, p.p.line, 1);
      p.circle(p.margin + 92, y - 12, 4, p.p.accent);
      if (date) {
        const date_lines = p.clip(p.wrap(date, 8.2, 78), 2, 8.2, 78);
        p.lines_at(date_lines, p.margin, y - 6, 8.2, 11.5, p.p.accent);
      }
      const x = p.margin + 106;
      p.panel(x, y, p.width - 106, height, p.p.card, p.p.border);
      p.lines_at(title_lines, x + 12, y - 11, 10.2, 13.5, p.p.ink);
      if (body_lines.length) p.lines_at(body_lines, x + 12, y - 11 - title_lines.length * 13.5 - 3, 9.2, 12.5, p.p.muted);
      p.top = y - height - 8;
    }
    return;
  }
  if (id === 'quote') {
    const text = str(props.text, 1400);
    if (!text) return;
    const source = str(props.source, 180);
    const lines = p.clip(p.wrap(text, 11.5, p.width - 48), 12, 11.5, p.width - 48);
    const height = 18 + lines.length * 16 + (source ? 10 : 0) + 16;
    p.ensure(height + 10);
    const y = p.top;
    p.panel(p.margin, y, p.width, height, p.p.accent_soft, p.p.accent, 0.7);
    p.rect(p.margin, y, 4, height, p.p.accent);
    p.lines_at(lines, p.margin + 20, y - 16, 11.5, 16, p.p.ink);
    if (source) p.right(`— ${source}`, p.margin + p.width - 16, y - 16 - lines.length * 16 - 8, 9, p.p.muted);
    p.top = y - height - 12;
    return;
  }
  if (id === 'glossary') {
    p.title(str(props.title, 160));
    const items = list(props.items).slice(0, 14).map(obj);
    for (const item of items) {
      const term = str(item.term, 140);
      const definition = str(item.definition, 600);
      if (!term && !definition) continue;
      const term_lines = p.clip(p.wrap(term || 'Term', 10.5, p.width - 30), 2, 10.5, p.width - 30);
      const def_lines = p.clip(p.wrap(definition, 9.5, p.width - 30), 5, 9.5, p.width - 30);
      const height = 12 + term_lines.length * 14 + (def_lines.length ? 3 + def_lines.length * 12.8 : 0) + 10;
      p.ensure(height + 8);
      const y = p.top;
      p.panel(p.margin, y, p.width, height, p.p.card, p.p.border);
      p.rect(p.margin, y, 3, height, p.p.accent);
      p.lines_at(term_lines, p.margin + 14, y - 10, 10.5, 14, p.p.accent);
      p.lines_at(def_lines, p.margin + 14, y - 10 - term_lines.length * 14 - 3, 9.5, 12.8, p.p.ink);
      p.top = y - height - 8;
    }
    return;
  }
  if (id === 'code') {
    p.title(str(props.title, 160) || str(props.caption, 160));
    const language = str(props.language, 30);
    const code = str(props.code, 6000);
    if (!code) return;
    const raw_lines = code.replace(/\r\n?/g, '\n').split('\n').flatMap(line => p.wrap(line || ' ', 8.4, p.width - 44)).slice(0, 90);
    const per_chunk = 42;
    for (let offset = 0; offset < raw_lines.length; offset += per_chunk) {
      const chunk = raw_lines.slice(offset, offset + per_chunk);
      const height = 22 + chunk.length * 12 + 12;
      p.ensure(height + 8);
      const y = p.top;
      p.rect(p.margin, y, p.width, height, '#0f172a');
      let cursor = y - 10;
      if (offset === 0 && language) { p.text(language.toUpperCase(), p.margin + 14, cursor, 7.2, '#94a3b8'); cursor -= 14; }
      for (let index = 0; index < chunk.length; index++) {
        p.text(String(offset + index + 1).padStart(2, '0'), p.margin + 12, cursor, 7, '#64748b');
        p.text(chunk[index], p.margin + 34, cursor, 8.4, '#e2e8f0');
        cursor -= 12;
      }
      p.top = y - height - 10;
    }
    return;
  }
  if (id === 'formula') {
    const expression = str(props.expression, 500);
    const note = str(props.note, 500);
    if (!expression) return;
    const expr_lines = p.clip(p.wrap(expression, 13.5, p.width - 40), 4, 13.5, p.width - 40);
    const note_lines = note ? p.clip(p.wrap(note, 9, p.width - 40), 4, 9, p.width - 40) : [];
    const height = 16 + expr_lines.length * 19 + (note_lines.length ? 7 + note_lines.length * 12.5 : 0) + 16;
    p.ensure(height + 10);
    const y = p.top;
    p.panel(p.margin, y, p.width, height, p.p.accent_soft, p.p.border);
    p.lines_at(expr_lines, p.margin + 20, y - 14, 13.5, 19, p.p.accent);
    if (note_lines.length) p.lines_at(note_lines, p.margin + 20, y - 14 - expr_lines.length * 19 - 7, 9, 12.5, p.p.muted);
    p.top = y - height - 11;
    return;
  }
  if (id === 'table') {
    p.title(str(props.title, 160));
    const columns = list(props.columns).slice(0, 4).map(item => str(item, 100));
    const rows = list(props.rows).slice(0, 12).map(row => list(row).slice(0, 4).map(cell => str(cell, 600)));
    if (columns.length) draw_table(p, columns, rows);
    return;
  }
  if (id === 'stats') {
    p.title(str(props.title, 160));
    const items = list(props.items).slice(0, 12).map(obj);
    if (!items.length) return;
    const cols = items.length <= 2 ? items.length : 3;
    const gap = 10, w = (p.width - gap * (cols - 1)) / cols;
    for (let offset = 0; offset < items.length; offset += cols) {
      const row = items.slice(offset, offset + cols);
      const measured = row.map(item => {
        const value = str(item.value, 40);
        const label = str(item.label, 140);
        const note = str(item.note, 200);
        const label_lines = p.clip(p.wrap(label, 8.8, w - 22), 2, 8.8, w - 22);
        const note_lines = note ? p.clip(p.wrap(note, 7.8, w - 22), 2, 7.8, w - 22) : [];
        return { value, label_lines, note_lines };
      });
      const height = Math.max(...measured.map(item => 15 + 23 + item.label_lines.length * 11.5 + (item.note_lines.length ? 3 + item.note_lines.length * 10 : 0) + 9));
      p.ensure(height + 10);
      const y = p.top;
      measured.forEach((item, index) => {
        const x = p.margin + index * (w + gap);
        p.panel(x, y, w, height, p.p.card, p.p.border);
        p.rect(x, y, w, 3, chart_palette[index % chart_palette.length]);
        p.text(p.fit(item.value, 19, w - 22), x + 11, y - 11, 19, p.p.accent);
        p.lines_at(item.label_lines, x + 11, y - 38, 8.8, 11.5, p.p.ink);
        if (item.note_lines.length) p.lines_at(item.note_lines, x + 11, y - 38 - item.label_lines.length * 11.5 - 3, 7.8, 10, p.p.muted);
      });
      p.top = y - height - 10;
    }
    return;
  }
  if (id === 'progress') {
    p.title(str(props.title, 160));
    const items = list(props.items).slice(0, 14).map(obj);
    for (const item of items) {
      const label = str(item.label, 140);
      const value = Math.max(0, Math.min(100, num(item.value, 0)));
      const note = str(item.note, 220);
      const label_lines = p.clip(p.wrap(label || 'Progress', 9.8, p.width - 62), 2, 9.8, p.width - 62);
      const note_lines = note ? p.clip(p.wrap(note, 8.2, p.width - 20), 2, 8.2, p.width - 20) : [];
      const height = label_lines.length * 13 + 12 + (note_lines.length ? 3 + note_lines.length * 10.5 : 0) + 10;
      p.ensure(height + 8);
      const y = p.top;
      p.lines_at(label_lines, p.margin, y - 2, 9.8, 13, p.p.ink);
      p.right(`${Math.round(value)}%`, p.margin + p.width, y - 2, 8.8, p.p.accent);
      const bar_y = y - label_lines.length * 13 - 4;
      p.rect(p.margin, bar_y, p.width, 8, p.p.table_alt, p.p.border, 0.5);
      if (value > 0) p.rect(p.margin, bar_y, Math.max(3, p.width * value / 100), 8, p.p.accent2, undefined, 0, 0.9);
      if (note_lines.length) p.lines_at(note_lines, p.margin, bar_y - 8 - 4, 8.2, 10.5, p.p.muted);
      p.top = bar_y - 8 - (note_lines.length ? 4 + note_lines.length * 10.5 : 0) - 10;
    }
    return;
  }
  if (id === 'tags') {
    p.title(str(props.title, 160));
    const items = list(props.items).slice(0, 24).map(item => str(item, 40)).filter(Boolean);
    if (!items.length) return;
    const layout = p.pill_layout(items, p.width, 8.6);
    p.ensure(layout.height + 8);
    const used = p.draw_pills(layout, p.margin, p.top, 'badge', 8.6);
    p.top = p.top - used - 6;
    return;
  }
  if (id === 'faq') { p.title(str(props.title, 160)); draw_qa(p, props, false); return; }
  if (id === 'quiz') { p.title(str(props.title, 160)); draw_qa(p, props, true); return; }
  if (id === 'flashcards') { p.title(str(props.title, 160)); draw_cards(p, props, { flash: true }); return; }
  if (id === 'details') { p.title(str(props.title, 160)); draw_cards(p, { ...props, columns: 1 }, { detail: true }); return; }
  if (id === 'bar-chart') {
    p.title(str(props.title, 160));
    const items = list(props.items).slice(0, 12).map(obj);
    const unit = str(props.unit, 16);
    const max = Math.max(1, ...items.map(item => num(item.value, 0)));
    for (const item of items) {
      const label = str(item.label, 100);
      const value = num(item.value, 0);
      const label_text = p.fit(label, 9.2, 130);
      p.ensure(27);
      const y = p.top;
      p.text(label_text, p.margin, y - 3, 9.2, p.p.ink);
      const track_x = p.margin + 138, track_w = p.width - 138 - 48;
      p.rect(track_x, y - 12, track_w, 10, p.p.table_alt, p.p.border, 0.4);
      const bar_w = Math.max(2, track_w * Math.max(0, value) / max);
      p.rect(track_x, y - 12, bar_w, 10, p.p.accent2);
      p.right(`${value}${unit}`, p.margin + p.width, y - 3, 8.8, p.p.muted);
      p.top = y - 26;
    }
    p.space(4);
    return;
  }
  if (id === 'line-chart') {
    p.title(str(props.title, 160));
    const points = list(props.points).slice(0, 16).map(obj);
    if (!points.length) return;
    const unit = str(props.unit, 16);
    const values = points.map(point => num(point.value, 0));
    const min = Math.min(0, ...values), max = Math.max(1, ...values);
    const height = 200;
    p.ensure(height + 10);
    const y = p.top;
    p.panel(p.margin, y, p.width, height, p.p.card, p.p.border);
    const plot = { x: p.margin + 42, top: y - 20, w: p.width - 64, h: 124 };
    const base_y = plot.top - plot.h;
    for (let tick = 0; tick <= 3; tick++) {
      const gy = plot.top - (plot.h * tick) / 3;
      p.line(plot.x, gy, plot.x + plot.w, gy, p.p.line, 0.5);
      const value = min + ((max - min) * tick) / 3;
      p.right(value >= 10 ? value.toFixed(0) : value.toFixed(1), plot.x - 6, gy - 1, 7.2, p.p.muted);
    }
    const coords = points.map((point, index) => ({
      x: plot.x + (points.length === 1 ? plot.w / 2 : (plot.w * index) / (points.length - 1)),
      y: base_y + ((num(point.value, 0) - min) / (max - min || 1)) * plot.h,
      label: str(point.label, 40),
      value: num(point.value, 0)
    }));
    for (let i = 0; i < coords.length - 1; i++) p.line(coords[i].x, coords[i].y, coords[i + 1].x, coords[i + 1].y, p.p.accent2, 1.8);
    for (const point of coords) p.circle(point.x, point.y, 3, p.p.accent, 1, '#ffffff', 0.8);
    const step = Math.max(1, Math.ceil(coords.length / 6));
    for (let i = 0; i < coords.length; i += step) p.center(p.fit(coords[i].label, 7.2, 54), coords[i].x, base_y - 18, 7.2, p.p.muted);
    if (unit) p.text(unit, plot.x, y - 10, 7.2, p.p.muted);
    p.top = y - height - 10;
    return;
  }
  if (id === 'donut-chart') {
    p.title(str(props.title, 160));
    const items = list(props.items).slice(0, 8).map(obj);
    const total = items.reduce((sum, item) => sum + Math.max(0, num(item.value, 0)), 0);
    if (!items.length || total <= 0) return;
    const unit = str(props.unit, 16);
    const height = 200;
    p.ensure(height + 10);
    const y = p.top;
    p.panel(p.margin, y, p.width, height, p.p.card, p.p.border);
    const cx = p.margin + 90, cy = y - 100, radius = 58, thickness = 15;
    let start = -Math.PI / 2;
    items.forEach((item, index) => {
      const value = Math.max(0, num(item.value, 0));
      const sweep = (value / total) * Math.PI * 2;
      const steps = Math.max(2, Math.ceil(sweep / 0.055));
      const color = chart_palette[index % chart_palette.length];
      for (let step = 0; step < steps; step++) {
        const a1 = start + (sweep * step) / steps;
        const a2 = start + (sweep * (step + 1)) / steps;
        p.line(cx + Math.cos(a1) * radius, cy + Math.sin(a1) * radius, cx + Math.cos(a2) * radius, cy + Math.sin(a2) * radius, color, thickness);
      }
      start += sweep;
    });
    p.circle(cx, cy, radius - thickness / 2 - 1, p.p.card);
    p.center(String(total), cx, cy + 6, 14, p.p.accent);
    p.center('total', cx, cy - 13, 7.5, p.p.muted);
    let ly = y - 25;
    items.forEach((item, index) => {
      const value = Math.max(0, num(item.value, 0));
      const color = chart_palette[index % chart_palette.length];
      p.circle(p.margin + 186, ly - 5, 4, color);
      p.text(p.fit(str(item.label, 80), 9, 150), p.margin + 196, ly - 10, 9, p.p.ink);
      p.right(`${value}${unit}  ${Math.round((value / total) * 100)}%`, p.margin + p.width - 14, ly - 10, 8.2, p.p.muted);
      ly -= 18;
    });
    p.top = y - height - 10;
    return;
  }
  if (id === 'concept-map') {
    p.title(str(props.title, 160));
    const nodes = list(props.nodes).slice(0, 8).map((item, index) => {
      const node = obj(item);
      return { id: str(node.id, 20) || `n${index}`, label: str(node.label, 80) || str(node.id, 20) || `Node ${index + 1}`, index };
    });
    if (!nodes.length) return;
    const edges = list(props.edges).slice(0, 14).map(obj);
    const height = 220;
    p.ensure(height + 10);
    const y = p.top;
    p.panel(p.margin, y, p.width, height, p.p.card, p.p.border);
    const cx = p.margin + p.width / 2, cy = y - height / 2;
    const rx = 168, ry = 76;
    const placed = nodes.map((node, index) => {
      const angle = (Math.PI * 2 * index) / nodes.length - Math.PI / 2;
      return { ...node, x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry * 1.25 };
    });
    const by_id = new Map(placed.map(node => [node.id, node]));
    for (const edge of edges) {
      const from = by_id.get(str(edge.from, 20)), to = by_id.get(str(edge.to, 20));
      if (!from || !to || from === to) continue;
      p.line(from.x, from.y, to.x, to.y, p.p.accent, 1, 0.45);
      p.circle(to.x, to.y, 2.5, p.p.accent2);
      const label = str(edge.label, 50);
      if (label) {
        const mx = (from.x + to.x) / 2, my = (from.y + to.y) / 2;
        const fitted = p.fit(label, 6.8, 70);
        const w = p.text_width(fitted, 6.8);
        p.rect(mx - w / 2 - 3, my + 5, w + 6, 10, p.ctx.dark ? p.p.bg : '#ffffff', undefined, 0, 0.92);
        p.text(fitted, mx - w / 2, my - 3, 6.8, p.p.muted);
      }
    }
    const box_w = nodes.length <= 4 ? 136 : 112;
    for (const node of placed) {
      const lines = p.clip(p.wrap(node.label, 8.8, box_w - 14), 2, 8.8, box_w - 14);
      const box_h = Math.max(26, lines.length * 11.5 + 12);
      p.rect(node.x - box_w / 2, node.y + box_h / 2, box_w, box_h, p.p.accent_soft, p.p.accent, 0.9);
      p.rect(node.x - box_w / 2, node.y + box_h / 2 - 3, box_w, 3, p.p.accent);
      let ly = node.y + box_h / 2 - 7;
      lines.forEach(line => { p.center(line, node.x, ly, 8.8, p.p.ink); ly -= 11.5; });
    }
    p.top = y - height - 10;
    return;
  }
  if (id === 'matrix') {
    p.title(str(props.title, 160));
    const cells = list(props.cells).slice(0, 4).map(obj);
    if (!cells.length) return;
    const x_label = str(props.xLabel, 60), y_label = str(props.yLabel, 60);
    const gap = 8, cell_w = (p.width - gap) / 2;
    const measured = cells.map(cell => {
      const title = str(cell.title, 100);
      const body = str(cell.text, 400);
      return { title, body, title_lines: p.clip(p.wrap(title, 10, cell_w - 24), 2, 10, cell_w - 24), body_lines: p.clip(p.wrap(body, 8.8, cell_w - 24), 4, 8.8, cell_w - 24) };
    });
    const row_height = 76;
    const header_h = x_label || y_label ? 18 : 0;
    p.ensure(header_h + row_height * 2 + gap + 16);
    const y = p.top;
    if (header_h) {
      if (y_label) p.text(y_label, p.margin, y - 3, 8.2, p.p.muted);
      if (x_label) p.right(x_label, p.margin + p.width, y - 3, 8.2, p.p.muted);
    }
    const grid_top = y - header_h;
    measured.forEach((cell, index) => {
      const col = index % 2, row = Math.floor(index / 2);
      const x = p.margin + col * (cell_w + gap);
      const top = grid_top - row * (row_height + gap);
      p.panel(x, top, cell_w, row_height, index % 3 === 0 ? p.p.accent_soft : p.p.card, p.p.border);
      p.rect(x, top, 3, row_height, index % 2 ? p.p.accent2 : p.p.accent);
      p.lines_at(cell.title_lines, x + 13, top - 10, 10, 13, p.p.accent);
      p.lines_at(cell.body_lines, x + 13, top - 10 - cell.title_lines.length * 13 - 3, 8.8, 11.5, p.p.ink);
    });
    p.top = grid_top - row_height * 2 - gap - 12;
    return;
  }
  if (id === 'venn') {
    p.title(str(props.title, 160));
    const sides = [obj(props.left), obj(props.right)];
    const both = obj(props.both);
    const height = 220;
    p.ensure(height + 10);
    const y = p.top;
    p.panel(p.margin, y, p.width, height, p.p.card, p.p.border);
    const cy = y - 85;
    const left_cx = p.margin + p.width / 2 - 58, right_cx = p.margin + p.width / 2 + 58;
    p.circle(left_cx, cy, 66, p.p.accent, 0.18, p.p.accent, 1.1);
    p.circle(right_cx, cy, 66, p.p.accent2, 0.18, p.p.accent2, 1.1);
    p.center(p.fit(str(sides[0].title, 60) || 'A', 9.5, 100), left_cx - 18, cy + 32, 9.5, p.p.accent);
    p.center(p.fit(str(sides[1].title, 60) || 'B', 9.5, 100), right_cx + 18, cy + 32, 9.5, p.p.accent2);
    p.center(p.fit(str(both.title, 60) || 'Both', 8.5, 74), p.margin + p.width / 2, cy + 32, 8.5, p.p.ink);
    const columns = [
      { title: str(sides[0].title, 60) || 'Left', items: list(sides[0].items).slice(0, 4).map(item => item_text(item, 120)), color: p.p.accent },
      { title: str(both.title, 60) || 'Shared', items: list(both.items).slice(0, 4).map(item => item_text(item, 120)), color: p.p.ink },
      { title: str(sides[1].title, 60) || 'Right', items: list(sides[1].items).slice(0, 4).map(item => item_text(item, 120)), color: p.p.accent2 }
    ];
    const col_w = (p.width - 40) / 3;
    columns.forEach((column, index) => {
      const x = p.margin + 14 + index * (col_w + 6);
      p.text(p.fit(column.title, 8.8, col_w), x, y - 166, 8.8, column.color);
      let line_y = y - 180;
      for (const item of column.items) {
        const fitted = p.fit(item, 7.8, col_w - 10);
        p.circle(x + 3, line_y - 4, 1.6, column.color);
        p.text(fitted, x + 10, line_y - 8, 7.8, p.p.ink);
        line_y -= 10;
      }
    });
    p.top = y - height - 10;
    return;
  }
  if (id === 'cycle') {
    p.title(str(props.title, 160));
    const stages = list(props.stages).slice(0, 8);
    if (!stages.length) return;
    const height = 210;
    p.ensure(height + 10);
    const y = p.top;
    p.panel(p.margin, y, p.width, height, p.p.card, p.p.border);
    const cx = p.margin + p.width / 2, cy = y - height / 2;
    const rx = Math.min(190, 70 + stages.length * 18), ry = 66;
    const positions = stages.map((raw, index) => {
      const angle = (Math.PI * 2 * index) / stages.length - Math.PI / 2;
      return { x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry, raw, index };
    });
    for (let i = 0; i < positions.length; i++) {
      const a = positions[i], b = positions[(i + 1) % positions.length];
      p.line(a.x, a.y, b.x, b.y, p.p.accent, 1, 0.4);
      p.circle(b.x, b.y, 2.4, p.p.accent2);
    }
    const box_w = 98, box_h = 30;
    for (const position of positions) {
      const raw = position.raw;
      const title = typeof raw === 'string' ? str(raw, 100) : str(obj(raw).title, 100) || item_text(raw, 100);
      p.rect(position.x - box_w / 2, position.y + box_h / 2, box_w, box_h, p.p.accent_soft, p.p.accent, 0.9);
      p.center(String(position.index + 1).padStart(2, '0'), position.x, position.y + 13, 6.8, p.p.accent);
      p.center(p.fit(title, 8, box_w - 10), position.x, position.y - 1, 8, p.p.ink);
    }
    p.center('CYCLE', cx, cy + 8, 8, p.p.muted);
    p.top = y - height;
    const descriptions = stages.map(raw => ({ title: item_text(raw, 100), text: typeof raw === 'string' ? '' : str(obj(raw).text, 500) })).filter(item => item.text);
    for (const item of descriptions) {
      const lines = p.clip(p.wrap(`${item.title}: ${item.text}`, 9, p.width - 18), 3, 9, p.width - 18);
      p.ensure(lines.length * 13 + 5);
      p.lines_at(lines, p.margin + 6, p.top - 4, 9, 13, p.p.muted);
      p.top = p.top - lines.length * 13 - 5;
    }
    p.space(6);
    return;
  }
  if (id === 'pyramid') {
    p.title(str(props.title, 160));
    const levels = list(props.levels).slice(0, 7);
    if (!levels.length) return;
    const height = levels.length * 30 + 8;
    p.ensure(height + 12);
    const y = p.top;
    p.panel(p.margin, y, p.width, height, p.p.card, p.p.border);
    const max_w = p.width - 44, min_w = Math.max(96, max_w * 0.28);
    let top = y - 10;
    levels.forEach((raw, index) => {
      const label = typeof raw === 'string' ? str(raw, 120) : str(obj(raw).label || obj(raw).title, 120) || item_text(raw, 120);
      const width = levels.length === 1 ? max_w : min_w + ((max_w - min_w) * index) / (levels.length - 1);
      const x = p.margin + (p.width - width) / 2;
      const fill = index === levels.length - 1 ? p.p.accent_soft : (index % 2 ? p.p.card : p.p.table_alt);
      p.rect(x, top, width, 25, fill, p.p.accent, 0.8);
      p.center(p.fit(label, 8.8, width - 16), p.margin + p.width / 2, top - 7, 8.8, p.p.ink);
      top -= 30;
    });
    p.top = y - height;
    const notes = levels.map(raw => typeof raw === 'string' ? '' : str(obj(raw).text, 500)).filter(Boolean);
    for (const note of notes.slice(0, 6)) {
      const lines = p.clip(p.wrap(note, 8.8, p.width - 18), 3, 8.8, p.width - 18);
      p.ensure(lines.length * 12.5 + 4);
      p.lines_at(lines, p.margin + 6, p.top - 3, 8.8, 12.5, p.p.muted);
      p.top = p.top - lines.length * 12.5 - 4;
    }
    p.space(6);
    return;
  }
  if (id === 'molecule-3d') { draw_molecule_scene(p, props); p.space(8); return; }
  if (id === 'geometry-3d') { draw_geometry_scene(p, props); p.space(8); return; }
  if (id === 'orbit-3d') { draw_sphere_scene(p, props); p.space(8); return; }
  if (id === 'vector-3d') { draw_vector_scene(p, props); p.space(8); return; }
  if (id === 'surface-3d') { draw_surface_scene(p, props); p.space(8); return; }
  if (id === 'lattice-3d') { draw_lattice_scene(p, props); p.space(8); return; }
};

export const render_rich_component = (block: block, ctx: notes_rich_context) => {
  const p = new Painter(ctx);
  const id = canonical_notes_component(block.name);
  if (!id) return;
  if (get_notes_recipe(id)) {
    const [title, ...lines] = notes_component_text(id, block.props);
    p.title(title);
    for (const line of lines) {
      const wrapped = p.wrap(line, 9.6, p.width - 18);
      p.ensure(wrapped.length * 13 + 5);
      p.lines_at(wrapped, p.margin + 10, p.top, 9.6, 13, p.p.ink);
      p.space(wrapped.length * 13 + 3);
    }
  } else render_component(p, id, obj(block.props));
  if (block.caption) p.caption(block.caption);
  p.space(10);
};

export const render_html_block = (block: html_block, ctx: notes_rich_context) => {
  const p = new Painter(ctx);
  if (block.title) p.title(block.title);
  const lines = html_visible_lines(block.html);
  if (lines.length) {
    const max_lines = 60;
    const chunks: string[][] = [];
    for (let offset = 0; offset < Math.min(lines.length, max_lines); offset += 28) chunks.push(lines.slice(offset, offset + 28));
    for (const chunk of chunks) {
      const measured: Array<{ lines: string[]; bullet: boolean }> = [];
      for (const line of chunk) {
        const bullet = /^•\s*/.test(line);
        const clean = bullet ? line.replace(/^•\s*/, '') : line;
        const wrapped = p.clip(p.wrap(clean, 9.6, p.width - (bullet ? 44 : 28)), 4, 9.6, p.width - (bullet ? 44 : 28));
        measured.push({ lines: wrapped, bullet });
      }
      const height = 16 + measured.reduce((sum, item) => sum + item.lines.length * 13.5 + 3, 0) + 8;
      p.ensure(height + 10);
      const y = p.top;
      p.panel(p.margin, y, p.width, height, p.p.card, p.p.border);
      p.rect(p.margin, y, 3, height, p.p.accent2);
      let cursor = y - 12;
      for (const item of measured) {
        if (item.bullet) p.circle(p.margin + 16, cursor - 5, 1.7, p.p.accent);
        p.lines_at(item.lines, p.margin + (item.bullet ? 26 : 14), cursor, 9.6, 13.5, p.p.ink);
        cursor -= item.lines.length * 13.5 + 3;
      }
      p.top = y - height - 10;
    }
  }
  if (block.caption) p.caption(block.caption);
  p.space(8);
};
