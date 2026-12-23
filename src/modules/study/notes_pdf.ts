import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib';
import type { generated_image } from '../../providers/images/index.ts';
import type { notes } from './notes_schema.ts';

const W = 612, H = 792, MARGIN = 48, CONTENT_W = 516, CONTENT_BOTTOM = 72;

export type theme_name = 'ocean' | 'forest' | 'sunset' | 'violet' | 'graphite';
const themes: Record<theme_name, {
  bg: string; ink: string; muted: string; accent: string; accent_soft: string; accent2: string; card: string; border: string; line: string; table_alt: string;
  cover_bg: string; cover_ink: string; cover_muted: string; cover_accent: string; cover_secondary: string;
}> = {
  ocean: {
    bg: '#ffffff', ink: '#0f172a', muted: '#475569', accent: '#0369a1', accent_soft: '#e0f2fe', accent2: '#0ea5e9', card: '#f8fafc', border: '#dbe7f3', line: '#d7e3ee', table_alt: '#f1f7fc',
    cover_bg: '#071a2b', cover_ink: '#f4f9ff', cover_muted: '#a9c4dd', cover_accent: '#38bdf8', cover_secondary: '#fbbf24'
  },
  forest: {
    bg: '#ffffff', ink: '#10231a', muted: '#4b6355', accent: '#166534', accent_soft: '#dcfce7', accent2: '#16a34a', card: '#f7fbf8', border: '#d7e8dc', line: '#d5e5d9', table_alt: '#f1f8f2',
    cover_bg: '#0b241a', cover_ink: '#f3fff7', cover_muted: '#a8c9b5', cover_accent: '#4ade80', cover_secondary: '#facc15'
  },
  sunset: {
    bg: '#ffffff', ink: '#2a1710', muted: '#6b4a3e', accent: '#b45309', accent_soft: '#ffedd5', accent2: '#f97316', card: '#fffbf7', border: '#f1dccf', line: '#f2dfd4', table_alt: '#fdf6f0',
    cover_bg: '#2a1020', cover_ink: '#fff7ed', cover_muted: '#f0c6b8', cover_accent: '#fb923c', cover_secondary: '#f472b6'
  },
  violet: {
    bg: '#ffffff', ink: '#1e1236', muted: '#5b4b76', accent: '#6d28d9', accent_soft: '#ede9fe', accent2: '#8b5cf6', card: '#faf8ff', border: '#e4dcf5', line: '#e2d9f2', table_alt: '#f5f1fd',
    cover_bg: '#190b33', cover_ink: '#faf5ff', cover_muted: '#c9b8e8', cover_accent: '#a78bfa', cover_secondary: '#22d3ee'
  },
  graphite: {
    bg: '#ffffff', ink: '#111827', muted: '#4b5563', accent: '#334155', accent_soft: '#eef2f6', accent2: '#64748b', card: '#f8fafc', border: '#d7dee7', line: '#d8dfe7', table_alt: '#f4f6f9',
    cover_bg: '#111418', cover_ink: '#f8fafc', cover_muted: '#b6c0cc', cover_accent: '#94a3b8', cover_secondary: '#f59e0b'
  }
};

const tone_colors = {
  idea: { bg: '#e0f2fe', fg: '#075985' },
  caution: { bg: '#fef3c7', fg: '#92400e' },
  tip: { bg: '#ccfbf1', fg: '#115e59' }
};

const color = (value: string): RGB => {
  const n = parseInt(value.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const normalize = (value: string) => value.replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
const fit_text = (value: string, font: PDFFont, size: number, width: number) => {
  if (font.widthOfTextAtSize(value, size) <= width) return value;
  let out = value;
  while (out.length > 1 && font.widthOfTextAtSize(out + '...', size) > width) out = out.slice(0, -1);
  return out + '...';
};
const wrap = (value: string, font: PDFFont, size: number, width: number): string[] => {
  const lines: string[] = [];
  for (const paragraph of normalize(value).split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) { lines.push(''); continue; }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= width) { current = candidate; continue; }
      if (current) { lines.push(current); current = ''; }
      if (font.widthOfTextAtSize(word, size) <= width) { current = word; continue; }
      let piece = '';
      for (const char of word) {
        if (piece && font.widthOfTextAtSize(piece + char, size) > width) { lines.push(piece); piece = char; }
        else piece += char;
      }
      current = piece;
    }
    if (current) lines.push(current);
  }
  return lines.length ? lines : [''];
};
const clip = (lines: string[], max: number, font: PDFFont, size: number, width: number) => {
  if (lines.length <= max) return lines;
  const out = lines.slice(0, max);
  let last = out[max - 1];
  while (last.length > 1 && font.widthOfTextAtSize(last + '...', size) > width) last = last.slice(0, -1);
  out[max - 1] = last + '...';
  return out;
};
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const format_date = (date: Date) => `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
const theme_names: theme_name[] = ['ocean', 'forest', 'sunset', 'violet', 'graphite'];
export const pick_theme = (requested: string | undefined, title: string): theme_name => {
  if (requested && requested !== 'auto' && theme_names.includes(requested as theme_name)) return requested as theme_name;
  let hash = 0;
  for (const char of title) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return theme_names[hash % theme_names.length];
};

type toc_entry = { title: string; row_page?: PDFPage; row_y: number; content_page?: PDFPage };
type context = { label: string };

export const render_notes = async (note: notes, options: { theme?: string; image?: generated_image | null; images?: Map<string, generated_image>; sources?: { title: string; url: string }[]; date?: Date } = {}) => {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await readFile(join(process.cwd(), 'public', 'assets', 'fonts', 'opsans.ttf')));
  const supported = new Set(font.getCharacterSet());
  const theme = pick_theme(options.theme, note.title);
  const palette = themes[theme];
  const c = (value: string) => color(value);
  let page: PDFPage, top = 0;
  const toc: toc_entry[] = [];
  const visual_title = note.diagram.nodes.length >= 2 ? (note.diagram.title.trim() || 'Concept map') : 'Study path';
  const term_entries = note.keyTerms.length ? ['Key terms'] : [];
  const quiz_entries = note.questions.length ? ['Check your understanding'] : [];
  const has_inline_images = note.sections.some(section => section.blocks.some(block => block.type === 'image'));
  const sources = options.sources?.slice(0, 8) || [];
  const has_sources = sources.length > 0 || has_inline_images;
  for (const title of [...note.sections.map(section => section.heading), visual_title, ...term_entries, ...quiz_entries, ...(has_sources ? ['Sources consulted'] : [])]) toc.push({ title, row_y: 0 });
  const visual_index = note.sections.length, terms_index = visual_index + 1, quiz_index = terms_index + term_entries.length;
  const sources_index = quiz_index + quiz_entries.length;
  const used_credits: string[] = [];
  const embedded_inline = new Map<string, PDFImage | null>();
  let context: context = { label: 'SmartNotes' };

  const check = (value: string) => {
    for (const char of normalize(value)) {
      if (char !== '\n' && !supported.has(char.codePointAt(0) ?? 0)) throw new Error('unsupported characters');
    }
  };
  const lines = (value: string, size: number, width: number) => {
    check(value);
    return wrap(value, font, size, width);
  };
  const draw_text = (value: string, x: number, baseline: number, size: number, fill: RGB, target = page) => {
    check(value);
    target.drawText(value, { x, y: baseline, size, font, color: fill });
  };
  const draw_right = (value: string, right: number, baseline: number, size: number, fill: RGB, target = page) => {
    check(value);
    target.drawText(value, { x: right - font.widthOfTextAtSize(value, size), y: baseline, size, font, color: fill });
  };
  const add_page = () => doc.addPage([W, H]);
  const running_header = (label: string) => {
    const safe = fit_text(label.replace(/\s+/g, ' ').trim() || 'SmartNotes', font, 8, 430);
    page.drawText(safe, { x: MARGIN, y: H - 34, size: 8, font, color: c(palette.muted) });
    draw_right('SMARTNOTES', MARGIN + CONTENT_W, H - 34, 8, c(palette.accent));
    page.drawLine({ start: { x: MARGIN, y: H - 44 }, end: { x: MARGIN + CONTENT_W, y: H - 44 }, thickness: 0.7, color: c(palette.line) });
    top = H - 68;
  };
  const next_page = () => {
    page = add_page();
    running_header(context.label);
  };
  const ensure = (height: number) => {
    if (top - height < CONTENT_BOTTOM) next_page();
  };
  const flow_lines = (items: string[], x: number, size: number, leading: number, fill: RGB, target_font = font) => {
    for (const line of items) {
      ensure(leading);
      page.drawText(line, { x, y: top - size, size, font: target_font, color: fill });
      top -= leading;
    }
  };

  const draw_cover = async (image?: generated_image | null) => {
    page = add_page();
    context = { label: 'Cover' };
    const p = palette;
    page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: c(p.cover_bg) });
    page.drawCircle({ x: W - 50, y: H - 80, size: 155, color: c(p.cover_accent), opacity: 0.14 });
    page.drawCircle({ x: 26, y: 66, size: 190, color: c(p.cover_secondary), opacity: 0.1 });
    page.drawCircle({ x: W - 140, y: 130, size: 86, color: c(p.cover_accent), opacity: 0.09 });
    for (let row = 0; row < 4; row++) for (let col = 0; col < 7; col++) {
      page.drawCircle({ x: W - 190 + col * 16, y: 122 + row * 16, size: 1.5, color: c(p.cover_muted), opacity: 0.26 });
    }
    draw_text('PAGELM / SMARTNOTES', MARGIN, 744, 9.5, c(p.cover_accent));
    draw_right(format_date(options.date ?? new Date()), MARGIN + CONTENT_W, 744, 9.5, c(p.cover_muted));

    const panel = { x: MARGIN, y: 430, w: CONTENT_W, h: 246 };
    page.drawRectangle({ x: panel.x, y: panel.y, width: panel.w, height: panel.h, color: c(p.cover_ink), opacity: 0.05, borderColor: c(p.cover_muted), borderWidth: 0.7, borderOpacity: 0.35 });
    let embedded: PDFImage | undefined;
    if (image) {
      try { embedded = image.mime === 'image/png' ? await doc.embedPng(image.data) : await doc.embedJpg(image.data); } catch { embedded = undefined; }
    }
    if (embedded) {
      const scale = Math.min((panel.w - 16) / embedded.width, (panel.h - 16) / embedded.height);
      const w = embedded.width * scale, h = embedded.height * scale;
      const x = panel.x + (panel.w - w) / 2, y = panel.y + (panel.h - h) / 2;
      page.drawImage(embedded, { x, y, width: w, height: h });
      page.drawRectangle({ x, y, width: w, height: h, borderColor: c(p.cover_accent), borderWidth: 1, borderOpacity: 0.65 });
    } else {
      page.drawCircle({ x: 432, y: 602, size: 56, color: c(p.cover_accent), opacity: 0.3 });
      page.drawCircle({ x: 432, y: 602, size: 32, color: c(p.cover_bg), opacity: 0.75 });
      page.drawLine({ start: { x: 112, y: 636 }, end: { x: 192, y: 624 }, thickness: 1, color: c(p.cover_accent), opacity: 0.5 });
      page.drawLine({ start: { x: 192, y: 624 }, end: { x: 360, y: 640 }, thickness: 1, color: c(p.cover_secondary), opacity: 0.55 });
      page.drawCircle({ x: 112, y: 636, size: 4, color: c(p.cover_accent) });
      page.drawCircle({ x: 192, y: 624, size: 5, color: c(p.cover_secondary) });
      page.drawCircle({ x: 360, y: 640, size: 4, color: c(p.cover_accent) });
      page.drawRectangle({ x: 104, y: 486, width: 138, height: 122, color: c(p.cover_secondary), opacity: 0.88 });
      for (let i = 0; i < 3; i++) page.drawRectangle({ x: 120, y: 578 - i * 22, width: [94, 74, 52][i], height: 5, color: c(p.cover_bg), opacity: 0.5 });
      page.drawRectangle({ x: 198, y: 464, width: 176, height: 156, color: c(p.cover_ink), opacity: 0.95 });
      page.drawRectangle({ x: 198, y: 600, width: 176, height: 20, color: c(p.cover_accent) });
      for (let i = 0; i < 5; i++) page.drawRectangle({ x: 216, y: 566 - i * 21, width: [126, 104, 136, 88, 110][i], height: 5, color: c(p.cover_muted), opacity: 0.6 });
      page.drawRectangle({ x: 330, y: 512, width: 124, height: 94, color: c(p.cover_accent), opacity: 0.9 });
      for (let i = 0; i < 3; i++) page.drawRectangle({ x: 344, y: 580 - i * 19, width: [76, 60, 88][i], height: 5, color: c(p.cover_bg), opacity: 0.55 });
    }
    page.drawLine({ start: { x: 48, y: 404 }, end: { x: 78, y: 404 }, thickness: 2, color: c(p.cover_accent) });
    draw_text('STUDY GUIDE', 88, 400.5, 9, c(p.cover_accent));

    let size = 36;
    let title_lines = lines(note.title, size, CONTENT_W);
    while (size > 20 && (title_lines.length > 3 || title_lines.some(line => font.widthOfTextAtSize(line, size) > CONTENT_W))) {
      size -= 2; title_lines = lines(note.title, size, CONTENT_W);
    }
    let cover_top = 386;
    for (const line of title_lines.slice(0, 4)) {
      page.drawText(line, { x: MARGIN, y: cover_top - size, size, font, color: c(p.cover_ink) });
      cover_top -= size * 1.14;
    }
    if (note.subtitle) {
      cover_top -= 8;
      const subtitle_lines = clip(lines(note.subtitle, 13, CONTENT_W), 2, font, 13, CONTENT_W);
      for (const line of subtitle_lines) {
        page.drawText(line, { x: MARGIN, y: cover_top - 13, size: 13, font, color: c(p.cover_muted) });
        cover_top -= 18.5;
      }
    }
    if (note.summary) {
      cover_top -= 10;
      const available = Math.max(0, Math.floor((cover_top - 148) / 15));
      if (available >= 2) {
        const summary_lines = clip(lines(note.summary, 10, CONTENT_W), Math.min(4, available), font, 10, CONTENT_W);
        for (const line of summary_lines) {
          page.drawText(line, { x: MARGIN, y: cover_top - 10, size: 10, font, color: c(p.cover_muted) });
          cover_top -= 15;
        }
      }
    }

    const chips = [`${note.sections.length} ${note.sections.length === 1 ? 'section' : 'sections'}`];
    if (note.keyTerms.length) chips.push(`${note.keyTerms.length} key ${note.keyTerms.length === 1 ? 'term' : 'terms'}`);
    if (note.questions.length) chips.push(`${note.questions.length} ${note.questions.length === 1 ? 'question' : 'questions'}`);
    let chip_x = MARGIN;
    for (const label of chips) {
      const width = font.widthOfTextAtSize(label, 9) + 26;
      if (chip_x + width > MARGIN + CONTENT_W) break;
      page.drawRectangle({ x: chip_x, y: 96, width, height: 27, color: c(p.cover_ink), opacity: 0.06, borderColor: c(p.cover_accent), borderWidth: 0.8, borderOpacity: 0.8 });
      page.drawText(label, { x: chip_x + 13, y: 105, size: 9, font, color: c(p.cover_ink) });
      chip_x += width + 10;
    }
    page.drawLine({ start: { x: MARGIN, y: 68 }, end: { x: MARGIN + CONTENT_W, y: 68 }, thickness: 0.6, color: c(p.cover_muted), opacity: 0.8 });
    draw_text('Generated study guide', MARGIN, 50, 8, c(p.cover_muted));
    draw_right('PageLM', MARGIN + CONTENT_W, 50, 8, c(p.cover_muted));
  };

  const open_titled_page = (overline: string, title: string, subtitle?: string) => {
    page = add_page();
    top = H - 48;
    context = { label: title.replace(/\s+/g, ' ').slice(0, 90) };
    page.drawText(overline, { x: MARGIN, y: top - 8.5, size: 8.5, font, color: c(palette.accent) });
    top -= 18;
    const title_lines = clip(lines(title, 22, CONTENT_W), 2, font, 22, CONTENT_W);
    for (const line of title_lines) {
      page.drawText(line, { x: MARGIN, y: top - 22, size: 22, font, color: c(palette.ink) });
      top -= 27;
    }
    top -= 3;
    page.drawRectangle({ x: MARGIN, y: top - 3, width: 52, height: 3, color: c(palette.accent) });
    top -= 15;
    if (subtitle) {
      const subtitle_lines = lines(subtitle, 10.5, CONTENT_W);
      for (const line of subtitle_lines) {
        page.drawText(line, { x: MARGIN, y: top - 10.5, size: 10.5, font, color: c(palette.muted) });
        top -= 15;
      }
    }
  };
  const register_entry = (index: number) => { if (toc[index]) toc[index].content_page = page; };

  const draw_overview = () => {
    context = { label: 'Overview' };
    page = add_page();
    top = H - 48;
    page.drawText('OVERVIEW', { x: MARGIN, y: top - 8.5, size: 8.5, font, color: c(palette.accent) });
    top -= 18;
    page.drawText('Guide at a glance', { x: MARGIN, y: top - 22, size: 22, font, color: c(palette.ink) });
    top -= 27;
    top -= 3;
    page.drawRectangle({ x: MARGIN, y: top - 3, width: 52, height: 3, color: c(palette.accent) });
    top -= 18;

    if (note.summary) {
      const inner_width = CONTENT_W - 4 - 24;
      const pad = 12;
      let summary_lines = lines(note.summary, 10, inner_width);
      const max_lines = Math.max(3, Math.floor((top - CONTENT_BOTTOM - pad * 2 - 13 - 6) / 14.5));
      summary_lines = clip(summary_lines, Math.min(24, max_lines), font, 10, inner_width);
      const box_height = pad * 2 + 13 + 6 + summary_lines.length * 14.5 + 2;
      page.drawRectangle({ x: MARGIN, y: top - box_height, width: CONTENT_W, height: box_height, color: c(palette.accent_soft) });
      page.drawRectangle({ x: MARGIN, y: top - box_height, width: 4, height: box_height, color: c(palette.accent) });
      draw_text('SUMMARY', MARGIN + 16, top - pad - 8.5, 8.5, c(palette.accent));
      let y = top - pad - 13 - 6;
      for (const line of summary_lines) {
        draw_text(line, MARGIN + 16, y - 10, 10, c(palette.ink));
        y -= 14.5;
      }
      top -= box_height + 18;
    }

    context = { label: 'Contents' };
    ensure(56);
    const heading_lines = lines('Contents', 14, CONTENT_W);
    for (const line of heading_lines) {
      ensure(20);
      page.drawText(line, { x: MARGIN, y: top - 14, size: 14, font, color: c(palette.ink) });
      top -= 20;
    }
    top -= 4;
    for (let index = 0; index < toc.length; index++) {
      const entry = toc[index];
      const entry_lines = clip(lines(entry.title, 10.5, 442), 2, font, 10.5, 442);
      const row_height = entry_lines.length * 14.5 + 12;
      ensure(row_height);
      const baseline = top - 10.5;
      draw_text(String(index + 1).padStart(2, '0'), MARGIN, baseline, 8.5, c(palette.accent));
      let line_top = top;
      for (const line of entry_lines) {
        page.drawText(line, { x: 80, y: line_top - 10.5, size: 10.5, font, color: c(palette.ink) });
        line_top -= 14.5;
      }
      page.drawLine({ start: { x: MARGIN, y: top - row_height + 3 }, end: { x: MARGIN + CONTENT_W, y: top - row_height + 3 }, thickness: 0.5, color: c(palette.line) });
      entry.row_page = page; entry.row_y = baseline;
      top -= row_height;
    }
  };

  const draw_section_heading = (heading: string, index: number) => {
    page = add_page();
    top = H - 48;
    context = { label: heading.replace(/\s+/g, ' ').slice(0, 90) };
    page.drawText(`SECTION ${String(index + 1).padStart(2, '0')}`, { x: MARGIN, y: top - 8.5, size: 8.5, font, color: c(palette.accent) });
    top -= 19;
    const heading_lines = clip(lines(heading, 21, CONTENT_W), 3, font, 21, CONTENT_W);
    for (const line of heading_lines) {
      page.drawText(line, { x: MARGIN, y: top - 21, size: 21, font, color: c(palette.ink) });
      top -= 26;
    }
    top -= 4;
    page.drawRectangle({ x: MARGIN, y: top - 3, width: 64, height: 3, color: c(palette.accent) });
    top -= 19;
  };

  const draw_paragraph = (block: Extract<notes['sections'][number]['blocks'][number], { type: 'paragraph' }>) => {
    const para_lines = lines(block.text, 10.4, CONTENT_W);
    flow_lines(para_lines, MARGIN, 10.4, 15.1, c(palette.ink));
    top -= 7;
  };

  const draw_list = (block: Extract<notes['sections'][number]['blocks'][number], { type: 'list' }>) => {
    if (block.title) {
      const title_lines = lines(block.title, 11, CONTENT_W);
      flow_lines(title_lines, MARGIN, 11, 16, c(palette.ink));
      top -= 4;
    }
    for (const item of block.items) {
      const item_lines = lines(item, 10.2, CONTENT_W - 22);
      item_lines.forEach((line, index) => {
        ensure(14.8);
        if (index === 0) page.drawRectangle({ x: MARGIN + 4, y: top - 9.5, width: 4, height: 4, color: c(palette.accent2) });
        page.drawText(line, { x: MARGIN + 18, y: top - 10.2, size: 10.2, font, color: c(palette.ink) });
        top -= 14.8;
      });
      top -= 3;
    }
    top -= 5;
  };

  const draw_callout = (block: Extract<notes['sections'][number]['blocks'][number], { type: 'callout' }>) => {
    const colors = block.tone === 'caution' ? tone_colors.caution : block.tone === 'tip' ? tone_colors.tip : { bg: palette.accent_soft, fg: palette.accent };
    const label_lines = clip(lines(block.label, 8.5, 488), 1, font, 8.5, 488);
    const body_lines = lines(block.text, 10, 488);
    const pad = 13;
    const box_height = pad * 2 + 13 + 6 + body_lines.length * 15 + 2;
    ensure(box_height + 10);
    page.drawRectangle({ x: MARGIN, y: top - box_height, width: CONTENT_W, height: box_height, color: c(colors.bg) });
    page.drawRectangle({ x: MARGIN, y: top - box_height, width: 4, height: box_height, color: c(colors.fg) });
    draw_text(label_lines[0], 64, top - pad - 8.5, 8.5, c(colors.fg));
    let y = top - pad - 13 - 6;
    for (const line of body_lines) {
      draw_text(line, 64, y - 10, 10, c(palette.ink));
      y -= 15;
    }
    top -= box_height + 11;
  };

  const draw_table = (block: Extract<notes['sections'][number]['blocks'][number], { type: 'table' }>) => {
    const size = 9.2, leading = 12.6, pad_x = 6, pad_y = 6;
    const raw = block.columns.map((column, index) => {
      let max = font.widthOfTextAtSize(column, size);
      for (const row of block.rows) max = Math.max(max, font.widthOfTextAtSize(row[index] || '', size));
      return Math.min(280, Math.max(54, max + pad_x * 2 + 4));
    });
    const total = raw.reduce((sum, value) => sum + value, 0);
    const widths = raw.map(value => value / total * CONTENT_W);
    const diff = CONTENT_W - widths.reduce((sum, value) => sum + value, 0);
    widths[widths.indexOf(Math.max(...widths))] += diff;
    const header_cells = block.columns.map((column, index) => lines(column, size, widths[index] - pad_x * 2));
    const header_lines_count = Math.max(...header_cells.map(cell => cell.length));
    const header_height = header_lines_count * leading + pad_y * 2;
    const rows = block.rows.map(row => {
      const cells = row.map((cell, index) => lines(cell, size, widths[index] - pad_x * 2));
      const count = Math.max(...cells.map(item => item.length));
      return { cells, height: count * leading + pad_y * 2 };
    });
    const draw_header = (with_gap: boolean) => {
      ensure(header_height + 30);
      let x = MARGIN;
      for (let index = 0; index < widths.length; index++) {
        page.drawRectangle({ x, y: top - header_height, width: widths[index], height: header_height, color: c(palette.accent) });
        let y = top - pad_y;
        for (const line of header_cells[index]) {
          page.drawText(line, { x: x + pad_x, y: y - size, size, font, color: rgb(1, 1, 1) });
          y -= leading;
        }
        x += widths[index];
      }
      top -= header_height;
      if (with_gap) top -= 0;
    };
    draw_header(true);
    for (let row_index = 0; row_index < rows.length; row_index++) {
      const row = rows[row_index];
      if (top - row.height < CONTENT_BOTTOM) {
        next_page();
        draw_header(true);
      }
      if (row_index % 2 === 1) page.drawRectangle({ x: MARGIN, y: top - row.height, width: CONTENT_W, height: row.height, color: c(palette.table_alt) });
      let x = MARGIN;
      for (let col = 0; col < widths.length; col++) {
        let y = top - pad_y;
        for (const line of row.cells[col]) {
          page.drawText(line, { x: x + pad_x, y: y - size, size, font, color: c(palette.ink) });
          y -= leading;
        }
        x += widths[col];
      }
      page.drawLine({ start: { x: MARGIN, y: top - row.height }, end: { x: MARGIN + CONTENT_W, y: top - row.height }, thickness: 0.5, color: c(palette.line) });
      top -= row.height;
    }
    top -= 12;
  };

  const draw_example = (block: Extract<notes['sections'][number]['blocks'][number], { type: 'example' }>) => {
    const inner = CONTENT_W - 4 - 24;
    const question_lines = lines(block.question, 10.5, inner);
    const answer_lines = lines(block.explanation, 10, inner);
    const pad = 12;
    const box_height = pad * 2 + 12 + 6 + question_lines.length * 15 + 8 + 11 + 3 + answer_lines.length * 14.8 + 2;
    ensure(box_height + 10);
    page.drawRectangle({ x: MARGIN, y: top - box_height, width: CONTENT_W, height: box_height, color: c(palette.card), borderColor: c(palette.border), borderWidth: 0.7 });
    page.drawRectangle({ x: MARGIN, y: top - box_height, width: 4, height: box_height, color: c(palette.accent2) });
    let y = top - pad;
    draw_text('WORKED EXAMPLE', 64, y - 8, 8, c(palette.accent2));
    y -= 12 + 6;
    for (const line of question_lines) {
      draw_text(line, 64, y - 10.5, 10.5, c(palette.ink));
      y -= 15;
    }
    y -= 8;
    draw_text('HOW IT WORKS', 64, y - 7.5, 7.5, c(palette.muted));
    y -= 11 + 3;
    for (const line of answer_lines) {
      draw_text(line, 64, y - 10, 10, c(palette.ink));
      y -= 14.8;
    }
    top -= box_height + 11;
  };

  const draw_inline_image = (block: Extract<notes['sections'][number]['blocks'][number], { type: 'image' }>) => {
    const src = block.src || '';
    const media = src ? options.images?.get(src) : undefined;
    if (!media) {
      if (block.caption) {
        const caption_lines = lines(block.caption, 9.5, CONTENT_W);
        flow_lines(caption_lines, MARGIN, 9.5, 14, c(palette.muted));
        top -= 8;
      }
      return;
    }
    const embedded = embedded_inline.get(src) ?? null;
    if (!embedded) return;
    const max_h = 210;
    const scale = Math.min(CONTENT_W / embedded.width, max_h / embedded.height);
    const width = embedded.width * scale, height = embedded.height * scale;
    const x = MARGIN + (CONTENT_W - width) / 2;
    const caption_lines = block.caption ? lines(block.caption, 9.5, CONTENT_W - 24) : [];
    const credit = block.credit ? `Credit: ${block.credit}` : '';
    const credit_lines = credit ? clip(lines(credit, 8, CONTENT_W - 24), 2, font, 8, CONTENT_W - 24) : [];
    const total = height + 10 + (caption_lines.length ? caption_lines.length * 13.5 + 3 : 0) + (credit_lines.length ? credit_lines.length * 11 + 3 : 0) + 8;
    ensure(total + 8);
    page.drawImage(embedded, { x, y: top - height, width, height });
    page.drawRectangle({ x, y: top - height, width, height, borderColor: c(palette.border), borderWidth: 0.7 });
    let y = top - height - 10;
    for (const line of caption_lines) {
      draw_text(line, MARGIN + 12, y - 9.5, 9.5, c(palette.ink));
      y -= 13.5;
    }
    if (credit && block.credit) {
      if (!used_credits.includes(block.credit)) used_credits.push(block.credit);
      y -= 3;
      for (const line of credit_lines) {
        draw_text(line, MARGIN + 12, y - 8, 8, c(palette.muted));
        y -= 11;
      }
    }
    top = y - 8;
  };

  const render_block = (block: notes['sections'][number]['blocks'][number]) => {
    if (block.type === 'paragraph') draw_paragraph(block);
    else if (block.type === 'callout') draw_callout(block);
    else if (block.type === 'list') draw_list(block);
    else if (block.type === 'table') draw_table(block);
    else if (block.type === 'image') draw_inline_image(block);
    else draw_example(block);
  };

  const draw_visual = () => {
    register_entry(visual_index);
    if (note.diagram.nodes.length >= 2) {
      open_titled_page('VISUAL SUMMARY', visual_title, 'Connections between the key ideas');
      const nodes = note.diagram.nodes;
      const node_width = nodes.length <= 4 ? 150 : nodes.length <= 6 ? 132 : 118;
      const count = nodes.length;
      const area_top = top, area_bottom = CONTENT_BOTTOM + 10;
      const center_y = (area_top + area_bottom) / 2;
      const ry = Math.min(190, (area_top - area_bottom) / 2 - 38);
      const rx = 170;
      const placed = nodes.map((node, index) => {
        const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
        const cx = W / 2 + Math.cos(angle) * rx;
        const cy = center_y + Math.sin(angle) * ry;
        const label_lines = clip(lines(node.label, 9.2, node_width - 16), 2, font, 9.2, node_width - 16);
        const height = Math.max(40, label_lines.length * 12.2 + 18);
        return { node, cx, cy, label_lines, width: node_width, height };
      });
      const by_id = new Map(placed.map(item => [item.node.id, item]));
      for (const edge of note.diagram.edges) {
        const from = by_id.get(edge.from), to = by_id.get(edge.to);
        if (!from || !to || from === to) continue;
        page.drawLine({ start: { x: from.cx, y: from.cy }, end: { x: to.cx, y: to.cy }, thickness: 1.1, color: c(palette.accent), opacity: 0.45 });
        page.drawCircle({ x: to.cx, y: to.cy, size: 4, color: c(palette.accent2), opacity: 0.9 });
        if (edge.label) {
          const label = fit_text(normalize(edge.label).replace(/\s+/g, ' '), font, 7.3, 86);
          const mx = from.cx + (to.cx - from.cx) * 0.56, my = from.cy + (to.cy - from.cy) * 0.56;
          const width = font.widthOfTextAtSize(label, 7.3);
          page.drawRectangle({ x: mx - width / 2 - 4, y: my - 3, width: width + 8, height: 11, color: rgb(1, 1, 1), opacity: 0.92 });
          draw_text(label, mx - width / 2, my, 7.3, c(palette.muted));
        }
      }
      for (const item of placed) {
        const x = item.cx - item.width / 2, y = item.cy - item.height / 2;
        page.drawRectangle({ x, y, width: item.width, height: item.height, color: c(palette.accent_soft), borderColor: c(palette.accent), borderWidth: 1.1 });
        page.drawRectangle({ x, y: y + item.height - 4, width: item.width, height: 4, color: c(palette.accent) });
        let line_y = item.cy + (item.label_lines.length * 12.2) / 2 - 2.5;
        for (const line of item.label_lines) {
          const width = font.widthOfTextAtSize(line, 9.2);
          page.drawText(line, { x: item.cx - width / 2, y: line_y, size: 9.2, font, color: c(palette.ink) });
          line_y -= 12.2;
        }
      }
      return;
    }
    open_titled_page('VISUAL SUMMARY', 'Study path', 'Your route through the guide');
    for (let index = 0; index < note.sections.length; index++) {
      const heading = note.sections[index].heading;
      const heading_lines = clip(lines(heading, 11.5, CONTENT_W - 78), 2, font, 11.5, CONTENT_W - 78);
      const card_height = Math.max(54, heading_lines.length * 15.5 + 28);
      ensure(card_height + 12);
      const cx = MARGIN + 26, cy = top - card_height / 2;
      page.drawLine({ start: { x: cx, y: top }, end: { x: cx, y: top - card_height }, thickness: 2, color: c(palette.line) });
      if (index < note.sections.length - 1 && top - card_height - 12 > CONTENT_BOTTOM) {
        page.drawLine({ start: { x: cx, y: top - card_height }, end: { x: cx, y: top - card_height - 12 }, thickness: 2, color: c(palette.line) });
      }
      page.drawCircle({ x: cx, y: cy, size: 16, color: c(palette.accent) });
      const number = String(index + 1).padStart(2, '0');
      const number_width = font.widthOfTextAtSize(number, 8.5);
      page.drawText(number, { x: cx - number_width / 2, y: cy - 3, size: 8.5, font, color: rgb(1, 1, 1) });
      const card_x = MARGIN + 56, card_w = CONTENT_W - 56;
      page.drawRectangle({ x: card_x, y: top - card_height, width: card_w, height: card_height, color: c(palette.card), borderColor: c(palette.border), borderWidth: 0.7 });
      page.drawRectangle({ x: card_x, y: top - card_height, width: 4, height: card_height, color: c(palette.accent2) });
      let line_y = top - 14;
      for (const line of heading_lines) {
        draw_text(line, card_x + 16, line_y - 11.5, 11.5, c(palette.ink));
        line_y -= 15.5;
      }
      top -= card_height + 12;
    }
  };

  const draw_terms = () => {
    register_entry(terms_index);
    open_titled_page('GLOSSARY', 'Key terms', 'The vocabulary worth remembering');
    for (let index = 0; index < note.keyTerms.length; index++) {
      const item = note.keyTerms[index];
      const term_lines = lines(item.term, 11, CONTENT_W - 44);
      const definition_lines = lines(item.definition, 10, CONTENT_W - 44);
      const height = 20 + term_lines.length * 15 + 4 + definition_lines.length * 14.5 + 2;
      ensure(height + 9);
      page.drawRectangle({ x: MARGIN, y: top - height, width: CONTENT_W, height, color: c(palette.card), borderColor: c(palette.border), borderWidth: 0.6 });
      page.drawRectangle({ x: MARGIN, y: top - height, width: 3, height, color: c(palette.accent) });
      const number = String(index + 1).padStart(2, '0');
      draw_right(number, MARGIN + CONTENT_W - 12, top - 20, 8, c(palette.muted));
      let y = top - 10;
      for (const line of term_lines) {
        draw_text(line, MARGIN + 16, y - 11, 11, c(palette.accent));
        y -= 15;
      }
      y -= 4;
      for (const line of definition_lines) {
        draw_text(line, MARGIN + 16, y - 10, 10, c(palette.ink));
        y -= 14.5;
      }
      top -= height + 9;
    }
  };

  const draw_quiz = () => {
    register_entry(quiz_index);
    open_titled_page('RECALL', 'Check your understanding', 'Answer from memory, then check the solution');
    for (let index = 0; index < note.questions.length; index++) {
      const item = note.questions[index];
      const question_lines = lines(item.question, 10.5, CONTENT_W - 44 - 22 - 10 - 12);
      const solution_lines = lines(item.answer, 9.6, CONTENT_W - 24 - 24);
      const question_block = Math.max(24, question_lines.length * 15);
      const answer_box = 8 + 10 + 3 + solution_lines.length * 13.8 + 8;
      const height = 12 + question_block + 8 + answer_box + 12;
      ensure(height + 10);
      page.drawRectangle({ x: MARGIN, y: top - height, width: CONTENT_W, height, color: c(palette.card), borderColor: c(palette.border), borderWidth: 0.7 });
      page.drawRectangle({ x: MARGIN + 12, y: top - 12 - 24, width: 24, height: 24, color: c(palette.accent) });
      const number = String(index + 1).padStart(2, '0');
      const number_width = font.widthOfTextAtSize(number, 8.5);
      page.drawText(number, { x: MARGIN + 12 + 12 - number_width / 2, y: top - 12 - 24 + 8, size: 8.5, font, color: rgb(1, 1, 1) });
      let y = top - 12;
      for (const line of question_lines) {
        draw_text(line, MARGIN + 46, y - 10.5, 10.5, c(palette.ink));
        y -= 15;
      }
      const box_top = top - 12 - question_block - 8;
      page.drawRectangle({ x: MARGIN + 12, y: box_top - answer_box, width: CONTENT_W - 24, height: answer_box, color: c(palette.accent_soft) });
      draw_text('ANSWER', MARGIN + 24, box_top - 8 - 7.5, 7.5, c(palette.accent));
      let answer_y = box_top - 8 - 10 - 3;
      for (const line of solution_lines) {
        draw_text(line, MARGIN + 24, answer_y - 9.6, 9.6, c(palette.ink));
        answer_y -= 13.8;
      }
      top -= height + 10;
    }
  };

  const draw_sources = () => {
    register_entry(sources_index);
    open_titled_page('REFERENCES', 'Sources consulted', 'Material retrieved from the web and image credits');
    for (let index = 0; index < sources.length; index++) {
      const source = sources[index];
      const title_lines = clip(lines(source.title || 'Source', 10.5, CONTENT_W - 26), 2, font, 10.5, CONTENT_W - 26);
      const url_lines = clip(lines(source.url, 8.5, CONTENT_W - 26), 2, font, 8.5, CONTENT_W - 26);
      const height = title_lines.length * 14.5 + url_lines.length * 11.5 + 12;
      ensure(height + 6);
      draw_text(`${String(index + 1).padStart(2, '0')}`, MARGIN, top - 10.5, 8.5, c(palette.accent));
      let y = top;
      for (const line of title_lines) {
        draw_text(line, MARGIN + 26, y - 10.5, 10.5, c(palette.ink));
        y -= 14.5;
      }
      for (const line of url_lines) {
        draw_text(line, MARGIN + 26, y - 8.5, 8.5, c(palette.muted));
        y -= 11.5;
      }
      top = y - 10;
    }
    if (used_credits.length) {
      ensure(40);
      draw_text('IMAGE CREDITS', MARGIN, top - 9, 8.5, c(palette.accent));
      top -= 20;
      for (const credit of used_credits) {
        const credit_lines = clip(lines(credit, 9, CONTENT_W), 2, font, 9, CONTENT_W);
        flow_lines(credit_lines, MARGIN, 9, 12.5, c(palette.muted));
        top -= 4;
      }
    }
  };

  for (const section of note.sections) {
    for (const block of section.blocks) {
      if (block.type !== 'image' || !block.src || embedded_inline.has(block.src)) continue;
      const media = options.images?.get(block.src);
      let embedded: PDFImage | null = null;
      if (media) {
        try { embedded = media.mime === 'image/png' ? await doc.embedPng(media.data) : await doc.embedJpg(media.data); }
        catch { embedded = null; }
      }
      embedded_inline.set(block.src, embedded);
    }
  }

  await draw_cover(options.image);
  draw_overview();
  for (let index = 0; index < note.sections.length; index++) {
    const section = note.sections[index];
    register_entry(index);
    draw_section_heading(section.heading, index);
    for (const block of section.blocks) render_block(block);
  }
  draw_visual();
  if (note.keyTerms.length) draw_terms();
  if (note.questions.length) draw_quiz();
  if (has_sources) draw_sources();

  const pages = doc.getPages();
  const total = pages.length;
  const short_title = fit_text(note.title.replace(/\s+/g, ' '), font, 8, 370);
  for (let index = 1; index < total; index++) {
    const target = pages[index];
    target.drawLine({ start: { x: MARGIN, y: 50 }, end: { x: MARGIN + CONTENT_W, y: 50 }, thickness: 0.6, color: c(palette.line) });
    target.drawText(`${short_title} · SmartNotes`, { x: MARGIN, y: 34, size: 8, font, color: c(palette.muted) });
    const label = `Page ${index + 1} of ${total}`;
    target.drawText(label, { x: MARGIN + CONTENT_W - font.widthOfTextAtSize(label, 8), y: 34, size: 8, font, color: c(palette.muted) });
  }
  for (const entry of toc) {
    if (!entry.content_page || !entry.row_page) continue;
    const number = String(pages.indexOf(entry.content_page) + 1);
    const width = font.widthOfTextAtSize(number, 10.5);
    entry.row_page.drawText(number, { x: MARGIN + CONTENT_W - width, y: entry.row_y, size: 10.5, font, color: c(palette.accent) });
  }
  return await doc.save();
};
