import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib';
import type { generated_image } from '../../providers/images/index.ts';
import type { notes } from './notes_schema.ts';
import { has_notes_appearance, notes_appearance_palette, type notes_appearance } from './notes_appearance.ts';
import { draw_notes_panel, render_html_block, render_rich_component, type notes_rich_context } from './notes_rich_pdf.ts';
import { note_tones, notes_style_spec, style_metrics, style_palette, type notes_style_spec as notes_style } from './notes_styles.ts';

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

const color = (value: string): RGB => {
  const n = parseInt(value.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const luminance = ({ red, green, blue }: RGB) => {
  const [r, g, b] = [red, green, blue].map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: RGB, b: RGB) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};
const min_title_contrast = 3; // WCAG minimum for large text
const normalize = (value: string) => value.replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
let opsans_supported: Promise<Set<number>> | undefined;
const supported_codepoints = () => opsans_supported ||= (async () => {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await readFile(join(process.cwd(), 'public', 'assets', 'fonts', 'opsans.ttf')));
  return new Set(font.getCharacterSet());
})();
export const notes_validate_text = async (values: string[]) => {
  const supported = await supported_codepoints();
  for (const value of values) for (const char of normalize(value)) {
    if (char !== '\n' && !supported.has(char.codePointAt(0) ?? 0)) throw new Error('unsupported characters');
  }
};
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

export type notes_source = { id?: string; title: string; url: string; domain?: string; snippet?: string; excerpt?: string };

export const render_notes = async (note: notes, options: { theme?: string; style?: string; appearance?: notes_appearance; image?: generated_image | null; images?: Map<string, generated_image>; sources?: notes_source[]; date?: Date; preserveBody?: boolean; book?: boolean } = {}) => {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await readFile(join(process.cwd(), 'public', 'assets', 'fonts', 'opsans.ttf')), { features: { liga: false, clig: false } });
  const supported = new Set(font.getCharacterSet());
  const theme = pick_theme(options.theme, note.title);
  const base_style = notes_style_spec(options.style);
  const style: notes_style = options.appearance?.design === 'liquid-glass'
    ? { ...base_style, panel: 'soft', title: 'plain', cover: 'folio', table: 'zebra', callout: 'box', edge: 'none' }
    : options.appearance?.design === 'nothing'
      ? { ...base_style, panel: 'outline', title: 'side', cover: 'grid', table: 'grid', callout: 'side', edge: 'frame' }
      : options.appearance?.design === 'material'
        ? { ...base_style, panel: 'soft', title: 'tabs', cover: 'stack', table: 'headerbar', callout: 'topbar', edge: 'none' }
        : base_style;
  const metrics = style_metrics(style);
  const base = style_palette(themes[theme], style);
  const custom = options.appearance && has_notes_appearance(options.appearance)
    ? notes_appearance_palette(base.bg, base.accent, options.appearance, options.theme !== undefined && options.theme !== 'auto') : null;
  const palette = custom ?? base;
  const dark = custom?.dark ?? (style.surface === 'night');
  const tone_colors = note_tones(dark);
  const on_accent = custom?.on_accent ?? (dark ? palette.bg : '#ffffff');
  const accent_ink = color(on_accent);
  const scale = metrics.scale, density = metrics.density;
  const sz = (value: number) => value * scale;
  const gap = (value: number) => value * density;
  const c = (value: string) => color(value);
  const display_upper = style.display === 'upper' || style.display === 'tracked' || style.display === 'wide' || style.display === 'boxed' || style.display === 'inverse';
  const tracking = style.display === 'tracked' ? (style.scale === 'xs' || style.scale === 'sm' ? 1.1 : 1.6) : style.display === 'wide' ? 0.8 : 0;
  const display_text = (value: string) => display_upper ? value.toUpperCase() : value;
  const measure_text = (value: string, size: number) => font.widthOfTextAtSize(value, size) + (tracking ? Math.max(0, Array.from(value).length - 1) * tracking : 0);
  const draw_line_text = (target: PDFPage, value: string, x: number, baseline: number, size: number, fill: RGB, opacity = 1) => {
    if (!value) return;
    if (!tracking) { target.drawText(value, { x, y: baseline, size, font, color: fill, opacity }); return; }
    let cursor = x;
    for (const char of Array.from(value)) {
      target.drawText(char, { x: cursor, y: baseline, size, font, color: fill, opacity });
      cursor += font.widthOfTextAtSize(char, size) + tracking;
    }
  };
  const display_fill = (fill: RGB = c(palette.ink), on: RGB = c(palette.bg), fallback: RGB = fill) => {
    const styled = style.display === 'accent' ? c(palette.accent) : style.display === 'light' ? c(palette.muted) : fill;
    return contrast(styled, on) < min_title_contrast ? fallback : styled;
  };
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
  const dashed_line = (target: PDFPage, x1: number, y1: number, x2: number, y2: number, fill: RGB, thickness = 0.7, dash = 5, space = 4, opacity = 1) => {
    const dx = x2 - x1, dy = y2 - y1, length = Math.hypot(dx, dy);
    if (length <= 0) return;
    const ux = dx / length, uy = dy / length;
    for (let pos = 0; pos < length; pos += dash + space) {
      const end = Math.min(length, pos + dash);
      target.drawLine({ start: { x: x1 + ux * pos, y: y1 + uy * pos }, end: { x: x1 + ux * end, y: y1 + uy * end }, thickness, color: fill, opacity });
    }
  };
  const dashed_rect = (target: PDFPage, x: number, y: number, w: number, h: number, fill: RGB, thickness = 0.7, dash = 6, space = 4) => {
    dashed_line(target, x, y, x + w, y, fill, thickness, dash, space);
    dashed_line(target, x, y + h, x + w, y + h, fill, thickness, dash, space);
    dashed_line(target, x, y, x, y + h, fill, thickness, dash, space);
    dashed_line(target, x + w, y, x + w, y + h, fill, thickness, dash, space);
  };
  const draw_divider = (x: number, y: number, width: number, fill: RGB, thickness = 1, target = page) => {
    const left = x, right = x + width;
    const style_name = style.divider;
    if (style_name === 'none') return;
    if (style_name === 'double') {
      target.drawLine({ start: { x: left, y: y + 1.6 }, end: { x: right, y: y + 1.6 }, thickness: Math.max(0.6, thickness * 0.7), color: fill });
      target.drawLine({ start: { x: left, y: y - 1.4 }, end: { x: right, y: y - 1.4 }, thickness: Math.max(0.8, thickness), color: fill });
    } else if (style_name === 'dashed') dashed_line(target, left, y, right, y, fill, thickness, 6, 4);
    else if (style_name === 'dotted') {
      for (let px = left; px <= right; px += 5) target.drawCircle({ x: px, y, size: 0.9, color: fill });
    } else if (style_name === 'thick') target.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: thickness * 2.3, color: fill });
    else if (style_name === 'short') target.drawLine({ start: { x: left, y }, end: { x: left + Math.min(width, Math.max(24, width * 0.35)), y }, thickness, color: fill });
    else if (style_name === 'center') {
      const span = Math.min(width, Math.max(28, width * 0.5));
      const mid = left + width / 2;
      target.drawLine({ start: { x: mid - span / 2, y }, end: { x: mid + span / 2, y }, thickness, color: fill });
      target.drawCircle({ x: mid - span / 2 - 5, y, size: 1.2, color: fill });
      target.drawCircle({ x: mid + span / 2 + 5, y, size: 1.2, color: fill });
    } else if (style_name === 'slashes') {
      for (let px = left; px + 6 <= right; px += 10) target.drawLine({ start: { x: px, y: y - 2.5 }, end: { x: px + 5, y: y + 2.5 }, thickness, color: fill });
    } else if (style_name === 'zigzag') {
      const step = 8;
      let prevX = left, prevY = y;
      let up = true;
      for (let px = left + step; px <= right; px += step) {
        const nextY = y + (up ? 2.2 : -2.2);
        target.drawLine({ start: { x: prevX, y: prevY }, end: { x: px, y: nextY }, thickness, color: fill });
        prevX = px; prevY = nextY; up = !up;
      }
    } else if (style_name === 'wave') {
      const step = 6;
      let prevX = left, prevY = y;
      for (let px = left + step, i = 1; px <= right; px += step, i++) {
        const nextY = y + Math.sin(i * 1.15) * 2.4;
        target.drawLine({ start: { x: prevX, y: prevY }, end: { x: px, y: nextY }, thickness, color: fill });
        prevX = px; prevY = nextY;
      }
    } else if (style_name === 'blocks') {
      const blockW = 16, blockGap = 5;
      for (let px = left; px < right; px += blockW + blockGap) {
        target.drawRectangle({ x: px, y: y - thickness / 2, width: Math.min(blockW, right - px), height: Math.max(1.5, thickness), color: fill });
      }
    } else target.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness, color: fill });
  };
  const draw_decor = (target: PDFPage, cover = false) => {
    const accent = c(palette.accent), muted = c(palette.muted), secondary = c(palette.accent2);
    const opacity = cover ? 0.22 : 0.12;
    const spec = style.decor;
    if (spec === 'none') return;
    if (spec === 'dots') {
      for (let row = 0; row < 4; row++) for (let col = 0; col < 6; col++) target.drawCircle({ x: W - 82 + col * 9 - row * 4, y: (cover ? H - 92 : H - 52) - row * 9, size: 1.1, color: accent, opacity });
      for (let row = 0; row < 3; row++) for (let col = 0; col < 5; col++) target.drawCircle({ x: 28 + col * 9, y: 34 + row * 9, size: 1, color: muted, opacity });
    } else if (spec === 'grid') {
      for (let x = 24; x <= W - 24; x += 32) target.drawLine({ start: { x, y: 24 }, end: { x, y: H - 24 }, thickness: 0.35, color: muted, opacity: cover ? 0.18 : 0.09 });
      for (let y = 24; y <= H - 24; y += 32) target.drawLine({ start: { x: 24, y }, end: { x: W - 24, y }, thickness: 0.35, color: muted, opacity: cover ? 0.18 : 0.09 });
    } else if (spec === 'stripes') {
      for (let i = 0; i < 6; i++) {
        target.drawLine({ start: { x: W - 28 - i * 10, y: cover ? H - 28 : H - 26 }, end: { x: W - 78 - i * 10, y: cover ? H - 78 : H - 70 }, thickness: 3, color: accent, opacity: opacity * 0.8 });
      }
      for (let i = 0; i < 5; i++) target.drawLine({ start: { x: 22 + i * 9, y: 22 }, end: { x: 60 + i * 9, y: 60 }, thickness: 2, color: secondary, opacity: opacity * 0.6 });
    } else if (spec === 'corners') {
      const inset = 26, arm = 18;
      for (const [cx, cy, dx, dy] of [[inset, inset, 1, 1], [W - inset, inset, -1, 1], [inset, H - inset, 1, -1], [W - inset, H - inset, -1, -1]]) {
        target.drawLine({ start: { x: cx, y: cy }, end: { x: cx + arm * dx, y: cy }, thickness: 1.2, color: accent, opacity: opacity * 1.4 });
        target.drawLine({ start: { x: cx, y: cy }, end: { x: cx, y: cy + arm * dy }, thickness: 1.2, color: accent, opacity: opacity * 1.4 });
      }
    } else if (spec === 'rail') {
      target.drawRectangle({ x: 22, y: 28, width: 5, height: H - 56, color: accent, opacity: opacity * 0.8 });
      for (let y = 64; y < H - 40; y += 44) target.drawLine({ start: { x: 22, y }, end: { x: 34, y }, thickness: 0.8, color: accent, opacity });
    } else if (spec === 'diagonal') {
      for (let i = 0; i < 7; i++) target.drawLine({ start: { x: 24, y: 26 + i * 11 }, end: { x: 58 + i * 11, y: 26 }, thickness: 0.8, color: accent, opacity });
      for (let i = 0; i < 5; i++) target.drawLine({ start: { x: W - 26 - i * 11, y: H - 26 }, end: { x: W - 26, y: H - 26 - i * 11 }, thickness: 0.8, color: secondary, opacity });
    } else if (spec === 'ticks') {
      for (let i = 0; i < 18; i++) target.drawLine({ start: { x: MARGIN + i * 25, y: 20 }, end: { x: MARGIN + i * 25, y: 20 + (i % 4 === 0 ? 8 : 4) }, thickness: 0.6, color: muted, opacity });
      for (let i = 0; i < 10; i++) target.drawLine({ start: { x: W - 20, y: 90 + i * 22 }, end: { x: W - 26, y: 90 + i * 22 }, thickness: 0.6, color: accent, opacity });
    } else if (spec === 'frame') {
      target.drawRectangle({ x: 18, y: 18, width: W - 36, height: H - 36, borderColor: accent, borderWidth: 0.8, borderOpacity: opacity });
      target.drawRectangle({ x: 24, y: 24, width: W - 48, height: H - 48, borderColor: muted, borderWidth: 0.4, borderOpacity: opacity * 0.8 });
    } else if (spec === 'waves') {
      for (let row = 0; row < 3; row++) {
        let prevX = 28, prevY = 28 + row * 11;
        for (let i = 1; i <= 16; i++) {
          const px = 28 + i * 10, py = 28 + row * 11 + Math.sin(i * 1.2) * 4;
          target.drawLine({ start: { x: prevX, y: prevY }, end: { x: px, y: py }, thickness: 0.7, color: accent, opacity });
          prevX = px; prevY = py;
        }
      }
    } else if (spec === 'stars') {
      for (const [cx, cy, r] of [[W - 52, H - 70, 7], [46, H - 120, 5], [W - 90, 62, 6], [60, 56, 4]]) {
        target.drawLine({ start: { x: cx - r, y: cy }, end: { x: cx + r, y: cy }, thickness: 0.9, color: accent, opacity: opacity * 1.5 });
        target.drawLine({ start: { x: cx, y: cy - r }, end: { x: cx, y: cy + r }, thickness: 0.9, color: accent, opacity: opacity * 1.5 });
        target.drawLine({ start: { x: cx - r * 0.55, y: cy - r * 0.55 }, end: { x: cx + r * 0.55, y: cy + r * 0.55 }, thickness: 0.6, color: secondary, opacity });
        target.drawLine({ start: { x: cx - r * 0.55, y: cy + r * 0.55 }, end: { x: cx + r * 0.55, y: cy - r * 0.55 }, thickness: 0.6, color: secondary, opacity });
      }
    } else if (spec === 'leaves') {
      for (const [cx, cy] of [[W - 46, H - 76], [W - 68, 58], [42, 70], [58, H - 100]]) {
        target.drawEllipse({ x: cx, y: cy, xScale: 8, yScale: 3.2, color: accent, opacity });
        target.drawLine({ start: { x: cx - 9, y: cy }, end: { x: cx + 9, y: cy }, thickness: 0.5, color: muted, opacity: Math.min(1, opacity * 2) });
      }
    }
  };
  const draw_edge = (target: PDFPage, cover = false) => {
    const spec = style.edge;
    const line = c(palette.accent), soft = c(palette.muted);
    const opacity = cover ? 0.55 : 0.28;
    const inset = 18, x = inset, y = inset, w = W - inset * 2, h = H - inset * 2;
    if (spec === 'none') return;
    if (spec === 'sharp') {
      for (const [cx, cy, dx, dy] of [[x, y + h, 1, -1], [x + w, y + h, -1, -1], [x, y, 1, 1], [x + w, y, -1, 1]]) {
        target.drawLine({ start: { x: cx, y: cy }, end: { x: cx + 9 * dx, y: cy }, thickness: 0.8, color: line, opacity });
        target.drawLine({ start: { x: cx, y: cy }, end: { x: cx, y: cy + 9 * dy }, thickness: 0.8, color: line, opacity });
      }
    } else if (spec === 'frame') target.drawRectangle({ x, y, width: w, height: h, borderColor: line, borderWidth: 0.8, borderOpacity: opacity });
    else if (spec === 'double') {
      target.drawRectangle({ x, y, width: w, height: h, borderColor: line, borderWidth: 0.9, borderOpacity: opacity });
      target.drawRectangle({ x: x + 4, y: y + 4, width: w - 8, height: h - 8, borderColor: soft, borderWidth: 0.4, borderOpacity: opacity });
    } else if (spec === 'bracket') {
      const arm = 15;
      for (const [cx, cy, dx, dy] of [[x + 6, y + h - 6, 1, -1], [x + w - 6, y + h - 6, -1, -1], [x + 6, y + 6, 1, 1], [x + w - 6, y + 6, -1, 1]]) {
        target.drawLine({ start: { x: cx, y: cy }, end: { x: cx + arm * dx, y: cy }, thickness: 1.1, color: line, opacity });
        target.drawLine({ start: { x: cx, y: cy }, end: { x: cx, y: cy + arm * dy }, thickness: 1.1, color: line, opacity });
      }
    } else if (spec === 'tick') {
      for (let i = 0; i < 24; i++) {
        const px = x + (w * i) / 23;
        target.drawLine({ start: { x: px, y: y + h }, end: { x: px, y: y + h - (i % 4 === 0 ? 9 : 5) }, thickness: 0.6, color: soft, opacity });
        target.drawLine({ start: { x: px, y }, end: { x: px, y: y + (i % 4 === 0 ? 9 : 5) }, thickness: 0.6, color: soft, opacity });
      }
    } else if (spec === 'notch') {
      target.drawLine({ start: { x: x + 12, y: y + h }, end: { x: x + w - 12, y: y + h }, thickness: 0.8, color: line, opacity });
      target.drawLine({ start: { x: x + 12, y }, end: { x: x + w - 12, y }, thickness: 0.8, color: line, opacity });
      target.drawLine({ start: { x, y: y + 12 }, end: { x, y: y + h - 12 }, thickness: 0.8, color: line, opacity });
      target.drawLine({ start: { x: x + w, y: y + 12 }, end: { x: x + w, y: y + h - 12 }, thickness: 0.8, color: line, opacity });
      for (const [nx, ny] of [[x + w / 2, y], [x + w / 2, y + h], [x, y + h / 2], [x + w, y + h / 2]]) target.drawCircle({ x: nx, y: ny, size: 2.4, color: c(palette.bg), borderColor: line, borderWidth: 0.7 });
    } else if (spec === 'cut') {
      const c0 = 16;
      target.drawLine({ start: { x: x + c0, y: y + h }, end: { x: x + w - c0, y: y + h }, thickness: 0.8, color: line, opacity });
      target.drawLine({ start: { x: x + c0, y }, end: { x: x + w - c0, y }, thickness: 0.8, color: line, opacity });
      target.drawLine({ start: { x, y: y + c0 }, end: { x, y: y + h - c0 }, thickness: 0.8, color: line, opacity });
      target.drawLine({ start: { x: x + w, y: y + c0 }, end: { x: x + w, y: y + h - c0 }, thickness: 0.8, color: line, opacity });
      target.drawLine({ start: { x, y: y + c0 }, end: { x: x + c0, y: y + h }, thickness: 0.8, color: line, opacity });
      target.drawLine({ start: { x: x + w - c0, y: y + h }, end: { x: x + w, y: y + c0 }, thickness: 0.8, color: line, opacity });
      target.drawLine({ start: { x, y: y + h - c0 }, end: { x: x + c0, y }, thickness: 0.8, color: line, opacity });
      target.drawLine({ start: { x: x + w - c0, y }, end: { x: x + w, y: y + h - c0 }, thickness: 0.8, color: line, opacity });
    }
  };
  const panel = (x: number, topY: number, w: number, h: number, opts: { fill?: string; border?: string; accent?: string; opacity?: number } = {}) => {
    const y = topY - h;
    const fill = opts.fill ?? palette.card, border = opts.border ?? palette.border, accent = opts.accent ?? palette.accent, opacity = opts.opacity ?? 1;
    switch (style.panel) {
      case 'soft':
        draw_notes_panel(page, x, topY, w, h, c(fill), c(border), 0.8, opacity);
        break;
      case 'flat': page.drawRectangle({ x, y, width: w, height: h, color: c(fill), opacity }); break;
      case 'shadow':
        page.drawRectangle({ x: x + 3.5, y: y - 3.5, width: w, height: h, color: c(palette.ink), opacity: 0.09 * opacity });
        page.drawRectangle({ x, y, width: w, height: h, color: c(fill), borderColor: c(border), borderWidth: 0.7, opacity });
        break;
      case 'double':
        page.drawRectangle({ x, y, width: w, height: h, color: c(fill), borderColor: c(border), borderWidth: 1.2, opacity });
        page.drawRectangle({ x: x + 3, y: y + 3, width: w - 6, height: h - 6, borderColor: c(border), borderWidth: 0.4, opacity });
        break;
      case 'leftbar':
        page.drawRectangle({ x, y, width: w, height: h, color: c(fill), borderColor: c(border), borderWidth: 0.6, opacity });
        page.drawRectangle({ x, y, width: 4, height: h, color: c(accent), opacity });
        break;
      case 'topbar':
        page.drawRectangle({ x, y, width: w, height: h, color: c(fill), borderColor: c(border), borderWidth: 0.6, opacity });
        page.drawRectangle({ x, y: y + h - 4, width: w, height: 4, color: c(accent), opacity });
        break;
      case 'corner': {
        page.drawRectangle({ x, y, width: w, height: h, color: c(fill), borderColor: c(border), borderWidth: 0.7, opacity });
        const arm = 11;
        for (const [cx, cy, dx, dy] of [[x, y + h, 1, -1], [x + w, y + h, -1, -1], [x, y, 1, 1], [x + w, y, -1, 1]]) {
          page.drawLine({ start: { x: cx, y: cy }, end: { x: cx + arm * dx, y: cy }, thickness: 1.2, color: c(accent), opacity });
          page.drawLine({ start: { x: cx, y: cy }, end: { x: cx, y: cy + arm * dy }, thickness: 1.2, color: c(accent), opacity });
        }
        break;
      }
      case 'inset':
        page.drawRectangle({ x, y, width: w, height: h, color: c(fill), borderColor: c(border), borderWidth: 0.7, opacity });
        page.drawRectangle({ x: x + 5, y: y + 5, width: Math.max(1, w - 10), height: Math.max(1, h - 10), borderColor: c(accent), borderWidth: 0.45, opacity });
        break;
      case 'stripe': {
        page.drawRectangle({ x, y, width: w, height: h, color: c(fill), borderColor: c(border), borderWidth: 0.6, opacity });
        const count = Math.min(8, Math.max(2, Math.floor(h / 18)));
        for (let i = 0; i < count; i++) page.drawLine({ start: { x: x + w - 20 + i * 2.5, y: y + 5 }, end: { x: x + w - 5, y: y + 5 + i * 4 }, thickness: 0.8, color: c(accent), opacity: 0.25 * opacity });
        break;
      }
      case 'ticket':
        page.drawRectangle({ x, y, width: w, height: h, color: c(fill), borderColor: c(border), borderWidth: 0.7, opacity });
        page.drawCircle({ x, y: y + h / 2, size: 5, color: c(palette.bg), opacity });
        page.drawCircle({ x: x + w, y: y + h / 2, size: 5, color: c(palette.bg), opacity });
        dashed_line(page, x + 12, y + 6, x + 12, y + h - 6, c(border), 0.5, 3, 3, opacity);
        dashed_line(page, x + w - 12, y + 6, x + w - 12, y + h - 6, c(border), 0.5, 3, 3, opacity);
        break;
      case 'dashed':
        page.drawRectangle({ x, y, width: w, height: h, color: c(fill), opacity });
        dashed_rect(page, x, y, w, h, c(border), 0.9, 7, 4);
        break;
      case 'solid':
        page.drawRectangle({ x, y, width: w, height: h, color: c(fill), borderColor: c(accent), borderWidth: 1.6, opacity });
        page.drawRectangle({ x: x + 1.4, y: y + 1.4, width: w - 2.8, height: h - 2.8, borderColor: c(palette.border), borderWidth: 0.4, opacity });
        break;
      default:
        page.drawRectangle({ x, y, width: w, height: h, color: c(fill), borderColor: c(border), borderWidth: 0.7, opacity });
    }
  };
  const draw_list_marker = (index: number, x: number, lineTop: number, size: number) => {
    const fill = c(palette.accent2), accent = c(palette.accent), baseline = lineTop - size;
    const cy = lineTop - size * 0.42;
    switch (style.list) {
      case 'dot': page.drawCircle({ x: x + 5, y: cy, size: 2.1, color: fill }); break;
      case 'dash': page.drawLine({ start: { x: x + 1, y: cy }, end: { x: x + 9, y: cy }, thickness: 1.5, color: fill }); break;
      case 'square': page.drawRectangle({ x: x + 3, y: lineTop - 9.6, width: 4.4, height: 4.4, color: fill }); break;
      case 'arrow':
        page.drawLine({ start: { x: x + 1, y: cy }, end: { x: x + 10, y: cy }, thickness: 1.2, color: fill });
        page.drawLine({ start: { x: x + 6.5, y: cy + 3.2 }, end: { x: x + 10, y: cy }, thickness: 1.2, color: fill });
        page.drawLine({ start: { x: x + 6.5, y: cy - 3.2 }, end: { x: x + 10, y: cy }, thickness: 1.2, color: fill });
        break;
      case 'check':
        page.drawLine({ start: { x: x + 1, y: cy + 0.5 }, end: { x: x + 4.5, y: cy - 3.5 }, thickness: 1.4, color: fill });
        page.drawLine({ start: { x: x + 4.5, y: cy - 3.5 }, end: { x: x + 11, y: cy + 4 }, thickness: 1.4, color: fill });
        break;
      case 'number':
        page.drawText(`${index + 1}.`, { x, y: baseline, size: Math.min(size, 9.8), font, color: accent });
        break;
      case 'diamond':
        page.drawLine({ start: { x: x + 5.5, y: cy + 4 }, end: { x: x + 10, y: cy }, thickness: 1.1, color: fill });
        page.drawLine({ start: { x: x + 10, y: cy }, end: { x: x + 5.5, y: cy - 4 }, thickness: 1.1, color: fill });
        page.drawLine({ start: { x: x + 5.5, y: cy - 4 }, end: { x: x + 1, y: cy }, thickness: 1.1, color: fill });
        page.drawLine({ start: { x: x + 1, y: cy }, end: { x: x + 5.5, y: cy + 4 }, thickness: 1.1, color: fill });
        break;
      case 'ring': page.drawCircle({ x: x + 5, y: cy, size: 3.3, borderColor: fill, borderWidth: 1.1 }); break;
      case 'plus':
        page.drawLine({ start: { x: x + 5, y: cy + 4 }, end: { x: x + 5, y: cy - 4 }, thickness: 1.4, color: fill });
        page.drawLine({ start: { x: x + 1, y: cy }, end: { x: x + 9, y: cy }, thickness: 1.4, color: fill });
        break;
      case 'bar': page.drawRectangle({ x: x + 2, y: lineTop - 12, width: 2.6, height: 10.5, color: fill }); break;
      case 'star':
        page.drawLine({ start: { x: x + 5.5, y: cy + 5 }, end: { x: x + 5.5, y: cy - 5 }, thickness: 1.1, color: fill });
        page.drawLine({ start: { x: x + 0.5, y: cy }, end: { x: x + 10.5, y: cy }, thickness: 1.1, color: fill });
        page.drawLine({ start: { x: x + 2, y: cy + 3.5 }, end: { x: x + 9, y: cy - 3.5 }, thickness: 0.9, color: fill });
        page.drawLine({ start: { x: x + 2, y: cy - 3.5 }, end: { x: x + 9, y: cy + 3.5 }, thickness: 0.9, color: fill });
        break;
      case 'leaf':
        page.drawEllipse({ x: x + 5, y: cy + 1, xScale: 5, yScale: 2.5, color: fill });
        page.drawLine({ start: { x: x + 1, y: cy - 2.5 }, end: { x: x + 9, y: cy + 3.5 }, thickness: 0.8, color: accent });
        break;
      default: page.drawRectangle({ x: x + 4, y: lineTop - 9.5, width: 4, height: 4, color: fill });
    }
  };
  const styled_heading = (items: string[], x: number, startTop: number, size: number, maxW: number, opts: { align?: 'left' | 'center'; fill?: RGB; on?: RGB; fallback?: RGB; lineHeight?: number } = {}) => {
    let y = startTop;
    const align = opts.align ?? 'left', lineHeight = opts.lineHeight ?? size * 1.24;
    for (const raw of items) {
      const value = display_text(raw);
      let fitSize = size;
      while (fitSize > size * 0.62 && measure_text(value, fitSize) > maxW) fitSize -= 0.5;
      const line = measure_text(value, fitSize) <= maxW ? value : fit_text(value, font, fitSize, maxW);
      const width = measure_text(line, fitSize);
      const left = align === 'center' ? x - width / 2 : x;
      if (style.display === 'inverse') page.drawRectangle({ x: left - 4, y: y - fitSize - 3, width: width + 8, height: fitSize + 7, color: c(palette.accent) });
      else if (style.display === 'boxed') page.drawRectangle({ x: left - 4, y: y - fitSize - 3, width: width + 8, height: fitSize + 7, borderColor: c(palette.accent), borderWidth: 0.9 });
      draw_line_text(page, line, left, y - fitSize, fitSize, style.display === 'inverse' ? accent_ink : display_fill(opts.fill, opts.on, opts.fallback), 1);
      y -= lineHeight;
    }
    return y;
  };
  const add_page = () => {
    const created = doc.addPage([W, H]);
    created.drawRectangle({ x: 0, y: 0, width: W, height: H, color: c(palette.bg) });
    draw_decor(created);
    draw_edge(created);
    return created;
  };
  const running_top = H - 68;
  const running_header = (label: string) => {
    const safe = fit_text(display_text(label.replace(/\s+/g, ' ').trim() || 'SmartNotes'), font, 8, 430);
    page.drawText(safe, { x: MARGIN, y: H - 34, size: 8, font, color: c(palette.muted) });
    draw_right(display_text('SMARTNOTES'), MARGIN + CONTENT_W, H - 34, 8, c(palette.accent));
    draw_divider(MARGIN, H - 44, CONTENT_W, c(palette.line), 0.7);
    top = running_top;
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
    const variant = style.cover;
    const use_page_palette = !!options.appearance?.surface || dark || variant === 'minimal' || variant === 'ledger' || variant === 'folio' || variant === 'field';
    const has_sidebar = variant === 'sidebar' || variant === 'index';
    const cover_bg = use_page_palette ? palette.bg : palette.cover_bg;
    const cover_ink = use_page_palette ? palette.ink : palette.cover_ink;
    const cover_muted = use_page_palette ? palette.muted : palette.cover_muted;
    const cover_accent = use_page_palette ? palette.accent : palette.cover_accent;
    const cover_secondary = use_page_palette ? palette.accent2 : palette.cover_secondary;
    page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: c(cover_bg) });

    const draw_art = async (x: number, y: number, w: number, h: number) => {
      if (variant === 'folio' || variant === 'field' || variant === 'index') draw_notes_panel(page, x, y + h, w, h, c(palette.accent_soft), c(palette.border), 0.9);
      else page.drawRectangle({ x, y, width: w, height: h, color: c(cover_ink), opacity: 0.05, borderColor: c(cover_muted), borderWidth: 0.8, borderOpacity: 0.4 });
      let embedded: PDFImage | undefined;
      if (image) {
        try { embedded = image.mime === 'image/png' ? await doc.embedPng(image.data) : await doc.embedJpg(image.data); } catch { embedded = undefined; }
      }
      if (embedded) {
        const scale_img = Math.min((w - 14) / embedded.width, (h - 14) / embedded.height);
        const iw = embedded.width * scale_img, ih = embedded.height * scale_img;
        const ix = x + (w - iw) / 2, iy = y + (h - ih) / 2;
        page.drawImage(embedded, { x: ix, y: iy, width: iw, height: ih });
        page.drawRectangle({ x: ix, y: iy, width: iw, height: ih, borderColor: c(cover_accent), borderWidth: 1, borderOpacity: 0.7 });
        return;
      }
      if (variant === 'folio') {
        const unit = Math.min(w, h), radius = unit * .35;
        const cx = x + w * .57, cy = y + h * .5;
        page.drawCircle({ x: cx, y: cy, size: radius * .62, color: c(cover_secondary), opacity: .58 });
        page.drawCircle({ x: cx, y: cy, size: radius * .39, color: c(cover_accent), opacity: .8 });
        for (let i = 0; i < 4; i++) {
          page.drawEllipse({ x: cx - i * unit * .11, y: cy, xScale: radius * (1.05 + i * .12), yScale: radius * (.7 + i * .13), borderColor: c(cover_accent), borderWidth: 1.05, borderOpacity: .42 + i * .1 });
        }
        page.drawCircle({ x: cx + radius * .94, y: cy + radius * .32, size: 4.5, color: c(cover_ink) });
        return;
      }
      if (variant === 'field') {
        for (let i = 0; i < 6; i++) {
          const t = i * .075;
          const path = `M ${w * .07},${h * (.44 + t)} C ${w * .24},${h * (.25 + t)} ${w * .26},${h * (.89 - t)} ${w * .48},${h * (.69 - t)} S ${w * .74},${h * (.05 + t)} ${w * .93},${h * (.35 + t)}`;
          page.drawSvgPath(path, { x, y: y + h, borderColor: c(cover_accent), borderWidth: 1, borderOpacity: .3 + i * .09 });
        }
        return;
      }
      if (variant === 'index') {
        for (let i = 1; i < 11; i++) for (let j = 1; j < 7; j++) {
          page.drawCircle({ x: x + w * i / 11, y: y + h * j / 7, size: 1.25, color: c(cover_muted), opacity: .24 });
        }
        for (const [i, j, k] of [[2, 5, 7], [3, 4, 8], [4, 3, 9]]) {
          const start = w * i / 11, end = w * k / 11, row = h * j / 7;
          page.drawSvgPath(`M ${start},${row} H ${w / 2} L ${w * .62},${row - h / 7} H ${end}`, { x, y: y + h, borderColor: c(cover_accent), borderWidth: 1.6 });
          page.drawCircle({ x: x + start, y: y + h - row, size: 3.4, color: c(cover_secondary) });
          page.drawCircle({ x: x + end, y: y + h - row + h / 7, size: 3.4, color: c(cover_secondary) });
        }
        return;
      }
      const unit = Math.min(w, h);
      page.drawCircle({ x: x + w * 0.7, y: y + h * 0.64, size: unit * 0.23, color: c(cover_accent), opacity: 0.3 });
      page.drawCircle({ x: x + w * 0.7, y: y + h * 0.64, size: unit * 0.13, color: c(cover_bg), opacity: 0.75 });
      page.drawLine({ start: { x: x + w * 0.14, y: y + h * 0.68 }, end: { x: x + w * 0.38, y: y + h * 0.63 }, thickness: 1, color: c(cover_accent), opacity: 0.55 });
      page.drawLine({ start: { x: x + w * 0.38, y: y + h * 0.63 }, end: { x: x + w * 0.68, y: y + h * 0.7 }, thickness: 1, color: c(cover_secondary), opacity: 0.6 });
      page.drawCircle({ x: x + w * 0.14, y: y + h * 0.68, size: 3.5, color: c(cover_accent) });
      page.drawCircle({ x: x + w * 0.38, y: y + h * 0.63, size: 4.5, color: c(cover_secondary) });
      page.drawCircle({ x: x + w * 0.68, y: y + h * 0.7, size: 3.5, color: c(cover_accent) });
      page.drawRectangle({ x: x + w * 0.12, y: y + h * 0.18, width: w * 0.28, height: h * 0.44, color: c(cover_secondary), opacity: 0.88 });
      for (let i = 0; i < 3; i++) page.drawRectangle({ x: x + w * 0.16, y: y + h * (0.5 - i * 0.09), width: w * [0.18, 0.14, 0.1][i], height: 4.5, color: c(cover_bg), opacity: 0.55 });
      page.drawRectangle({ x: x + w * 0.4, y: y + h * 0.22, width: w * 0.36, height: h * 0.5, color: c(cover_ink), opacity: 0.95 });
      page.drawRectangle({ x: x + w * 0.4, y: y + h * 0.65, width: w * 0.36, height: h * 0.07, color: c(cover_accent) });
      for (let i = 0; i < 4; i++) page.drawRectangle({ x: x + w * 0.44, y: y + h * (0.57 - i * 0.075), width: w * [0.26, 0.21, 0.28, 0.17][i], height: 4.5, color: c(cover_muted), opacity: 0.62 });
      page.drawRectangle({ x: x + w * 0.62, y: y + h * 0.3, width: w * 0.25, height: h * 0.22, color: c(cover_accent), opacity: 0.9 });
      for (let i = 0; i < 2; i++) page.drawRectangle({ x: x + w * 0.66, y: y + h * (0.44 - i * 0.065), width: w * [0.15, 0.12][i], height: 4.5, color: c(cover_bg), opacity: 0.55 });
    };

    let cx = MARGIN, cw = CONTENT_W, title_top = 386;
    let align: 'left' | 'center' = 'left';
    let panel_rect = { x: MARGIN, y: 430, w: CONTENT_W, h: 246 };

    if (variant === 'folio') {
      title_top = 392;
      panel_rect = { x: MARGIN, y: 448, w: CONTENT_W, h: 238 };
      page.drawLine({ start: { x: MARGIN, y: 728 }, end: { x: W - MARGIN, y: 728 }, color: c(palette.line), thickness: 0.9 });
    } else if (variant === 'classic') {
      page.drawCircle({ x: W - 50, y: H - 80, size: 155, color: c(cover_accent), opacity: 0.14 });
      page.drawCircle({ x: 26, y: 66, size: 190, color: c(cover_secondary), opacity: 0.1 });
      page.drawCircle({ x: W - 140, y: 130, size: 86, color: c(cover_accent), opacity: 0.09 });
      for (let row = 0; row < 4; row++) for (let col = 0; col < 7; col++) {
        page.drawCircle({ x: W - 190 + col * 16, y: 122 + row * 16, size: 1.5, color: c(cover_muted), opacity: 0.26 });
      }
    } else if (variant === 'split') {
      page.drawRectangle({ x: 0, y: 0, width: 190, height: H, color: c(cover_accent), opacity: 0.17 });
      page.drawRectangle({ x: 186, y: 0, width: 4, height: H, color: c(cover_accent) });
      page.drawRectangle({ x: 34, y: H - 180, width: 122, height: 122, color: c(cover_secondary), opacity: 0.22 });
      page.drawText('PAGELM', { x: 48, y: 724, size: 10, font, color: c(cover_accent) });
      page.drawText('SMART', { x: 48, y: 118, size: 22, font, color: c(cover_ink), opacity: 0.5 });
      page.drawText('NOTES', { x: 48, y: 92, size: 22, font, color: c(cover_ink), opacity: 0.5 });
      cx = 214; cw = 350; title_top = 386; panel_rect = { x: 214, y: 452, w: 350, h: 226 };
    } else if (variant === 'band') {
      page.drawRectangle({ x: 0, y: H - 24, width: W, height: 24, color: c(cover_accent), opacity: 0.95 });
      page.drawRectangle({ x: 0, y: 0, width: W, height: 16, color: c(cover_secondary), opacity: 0.9 });
      page.drawRectangle({ x: MARGIN, y: 144, width: 120, height: 5, color: c(cover_accent), opacity: 0.8 });
      panel_rect = { x: MARGIN, y: 440, w: CONTENT_W, h: 225 };
    } else if (variant === 'poster') {
      page.drawCircle({ x: W - 118, y: H - 168, size: 148, color: c(cover_accent), opacity: 0.18 });
      page.drawRectangle({ x: 28, y: 116, width: 94, height: 94, color: c(cover_secondary), opacity: 0.2 });
      page.drawRectangle({ x: 0, y: 0, width: W, height: 10, color: c(cover_accent) });
      panel_rect = { x: 306, y: 438, w: 258, h: 248 };
      title_top = 392;
    } else if (variant === 'field') {
      title_top = 650;
      panel_rect = { x: MARGIN, y: 179, w: CONTENT_W, h: 175 };
      page.drawLine({ start: { x: MARGIN, y: 726 }, end: { x: W - MARGIN, y: 726 }, color: c(palette.line), thickness: 0.9 });
    } else if (variant === 'minimal') {
      page.drawRectangle({ x: MARGIN, y: H - 62, width: CONTENT_W, height: 1.2, color: c(cover_accent), opacity: 0.55 });
      page.drawRectangle({ x: MARGIN, y: H - 62, width: 46, height: 1.2, color: c(cover_secondary) });
      title_top = 640;
      panel_rect = { x: W - 196, y: 108, w: 148, h: 138 };
    } else if (variant === 'frame') {
      page.drawRectangle({ x: 22, y: 22, width: W - 44, height: H - 44, borderColor: c(cover_accent), borderWidth: 1.4, borderOpacity: 0.8 });
      page.drawRectangle({ x: 31, y: 31, width: W - 62, height: H - 62, borderColor: c(cover_muted), borderWidth: 0.5, borderOpacity: 0.65 });
      panel_rect = { x: MARGIN + 8, y: 436, w: CONTENT_W - 16, h: 236 };
    } else if (variant === 'grid') {
      for (let gx = 24; gx <= W - 24; gx += 36) page.drawLine({ start: { x: gx, y: 24 }, end: { x: gx, y: H - 24 }, thickness: 0.35, color: c(cover_muted), opacity: 0.16 });
      for (let gy = 24; gy <= H - 24; gy += 36) page.drawLine({ start: { x: 24, y: gy }, end: { x: W - 24, y: gy }, thickness: 0.35, color: c(cover_muted), opacity: 0.16 });
      page.drawRectangle({ x: MARGIN - 6, y: 418, width: CONTENT_W + 12, height: 266, borderColor: c(cover_accent), borderWidth: 0.7 });
      panel_rect = { x: MARGIN, y: 438, w: CONTENT_W, h: 238 };
    } else if (has_sidebar) {
      page.drawRectangle({ x: 0, y: 0, width: 146, height: H, color: c(cover_accent), opacity: 0.17 });
      page.drawRectangle({ x: 142, y: 0, width: 4, height: H, color: c(cover_accent) });
      page.drawText('PAGELM', { x: 32, y: 724, size: 10, font, color: c(cover_accent) });
      page.drawText('STUDY', { x: 32, y: 118, size: 20, font, color: c(cover_ink), opacity: 0.5 });
      page.drawText('GUIDE', { x: 32, y: 92, size: 20, font, color: c(cover_ink), opacity: 0.5 });
      cx = 178; cw = 386; title_top = 386; panel_rect = { x: 178, y: 452, w: 386, h: 232 };
    } else if (variant === 'stack') {
      page.drawRectangle({ x: MARGIN + 20, y: 424, width: CONTENT_W - 20, height: 244, borderColor: c(cover_accent), borderWidth: 0.8, borderOpacity: 0.35 });
      page.drawRectangle({ x: MARGIN + 10, y: 432, width: CONTENT_W - 20, height: 244, borderColor: c(cover_secondary), borderWidth: 0.8, borderOpacity: 0.45 });
      panel_rect = { x: MARGIN, y: 440, w: CONTENT_W - 10, h: 236 };
      title_top = 392;
    } else if (variant === 'arch') {
      page.drawEllipse({ x: W - 172, y: 586, xScale: 122, yScale: 146, color: c(cover_accent), opacity: 0.15 });
      page.drawRectangle({ x: W - 294, y: 440, width: 244, height: 150, color: c(cover_accent), opacity: 0.15 });
      page.drawEllipse({ x: W - 172, y: 586, xScale: 112, yScale: 136, borderColor: c(cover_accent), borderWidth: 0.9, borderOpacity: 0.7 });
      panel_rect = { x: W - 286, y: 446, w: 228, h: 226 };
      title_top = 390;
    } else if (variant === 'ledger') {
      for (let ly = 146; ly <= 740; ly += 24) page.drawLine({ start: { x: 24, y: ly }, end: { x: W - 24, y: ly }, thickness: 0.45, color: c(palette.line), opacity: 0.8 });
      page.drawLine({ start: { x: MARGIN + 22, y: 44 }, end: { x: MARGIN + 22, y: 742 }, thickness: 1, color: c(cover_secondary), opacity: 0.55 });
      page.drawCircle({ x: W - 104, y: 118, size: 42, borderColor: c(cover_accent), borderWidth: 1.3, borderOpacity: 0.75 });
      page.drawCircle({ x: W - 104, y: 118, size: 34, borderColor: c(cover_accent), borderWidth: 0.5, borderOpacity: 0.65 });
      draw_right(`NO. ${String(note.sections.length).padStart(2, '0')}`, W - 76, 112, 8, c(cover_accent));
      panel_rect = { x: MARGIN + 30, y: 430, w: CONTENT_W - 30, h: 246 };
    } else if (variant === 'badge') {
      page.drawCircle({ x: W / 2, y: 586, size: 108, color: c(cover_accent), opacity: 0.18 });
      page.drawCircle({ x: W / 2, y: 586, size: 108, borderColor: c(cover_accent), borderWidth: 1.6, borderOpacity: 0.8 });
      page.drawCircle({ x: W / 2, y: 586, size: 96, borderColor: c(cover_secondary), borderWidth: 0.6, borderOpacity: 0.6 });
      align = 'center'; title_top = 432;
      panel_rect = { x: W / 2 - 134, y: 492, w: 268, h: 196 };
    }

    draw_decor(page, true);
    draw_edge(page, true);

    const label_x = cx;
    const label_right = MARGIN + CONTENT_W;
    draw_text(display_text('PAGELM / SMARTNOTES'), label_x, 744, 9.5, c(cover_accent));
    draw_right(format_date(options.date ?? new Date()), label_right, 744, 9.5, c(cover_muted));

    await draw_art(panel_rect.x, panel_rect.y, panel_rect.w, panel_rect.h);
    draw_divider(panel_rect.x, panel_rect.y - 9, panel_rect.w, c(cover_accent), 0.9);

    const eyebrow_y = title_top + 20;
    if (align === 'center') {
      const eyebrow = display_text('STUDY GUIDE');
      const ew = measure_text(eyebrow, 9);
      draw_line_text(page, eyebrow, W / 2 - ew / 2, eyebrow_y, 9, c(cover_accent));
      draw_divider(W / 2 - 34, eyebrow_y - 12, 68, c(cover_accent), 1.2);
    } else if (variant === 'poster') {
      page.drawRectangle({ x: cx, y: eyebrow_y - 2, width: 54, height: 5, color: c(cover_secondary) });
      draw_line_text(page, display_text('STUDY GUIDE'), cx + 64, eyebrow_y - 3, 9.5, c(cover_accent));
    } else {
      page.drawLine({ start: { x: cx, y: eyebrow_y + 3 }, end: { x: cx + 30, y: eyebrow_y + 3 }, thickness: 2, color: c(cover_accent) });
      draw_line_text(page, display_text('STUDY GUIDE'), cx + 40, eyebrow_y, 9, c(cover_accent));
    }

    const max_title = variant === 'folio' ? 43 : variant === 'poster' ? 40 : variant === 'minimal' ? 31 : has_sidebar || variant === 'split' ? 29 : 36;
    let title_size = Math.min(50, max_title * scale);
    const wrap_w = cw / (1 + (tracking ? 0.035 : 0));
    let title_lines = lines(display_text(note.title), title_size, wrap_w);
    while (title_size > 17 && (title_lines.length > 4 || title_lines.some(line => measure_text(line, title_size) > cw))) {
      title_size -= 2;
      title_lines = lines(display_text(note.title), title_size, wrap_w);
    }
    let cover_top = title_top;
    cover_top = styled_heading(title_lines, align === 'center' ? cx + cw / 2 : cx, cover_top, title_size, cw, { align, fill: c(cover_ink), on: c(cover_bg), fallback: c(style.display === 'accent' ? cover_accent : style.display === 'light' ? cover_muted : cover_ink), lineHeight: title_size * 1.14 });

    if (note.subtitle) {
      cover_top -= gap(8);
      const subtitle_size = 13 * Math.min(1.05, scale + 0.02);
      const subtitle_lines = clip(lines(note.subtitle, subtitle_size, cw), 2, font, subtitle_size, cw);
      for (const line of subtitle_lines) {
        const width = font.widthOfTextAtSize(line, subtitle_size);
        page.drawText(line, { x: align === 'center' ? cx + (cw - width) / 2 : cx, y: cover_top - subtitle_size, size: subtitle_size, font, color: c(cover_muted) });
        cover_top -= subtitle_size * 1.42;
      }
    }
    if (note.summary) {
      cover_top -= gap(10);
      const summary_size = 10 * Math.min(1.04, scale + 0.01);
      const available = Math.max(0, Math.floor((cover_top - 148) / (summary_size * 1.5)));
      if (available >= 2) {
        const summary_lines = clip(lines(note.summary, summary_size, cw), Math.min(4, available), font, summary_size, cw);
        for (const line of summary_lines) {
          const width = font.widthOfTextAtSize(line, summary_size);
          page.drawText(line, { x: align === 'center' ? cx + (cw - width) / 2 : cx, y: cover_top - summary_size, size: summary_size, font, color: c(cover_muted) });
          cover_top -= summary_size * 1.5;
        }
      }
    }

    const unit = options.book ? 'chapter' : 'section';
    const chips = [`${note.sections.length} ${unit}${note.sections.length === 1 ? '' : 's'}`];
    if (note.keyTerms.length) chips.push(`${note.keyTerms.length} key ${note.keyTerms.length === 1 ? 'term' : 'terms'}`);
    if (note.questions.length) chips.push(`${note.questions.length} ${note.questions.length === 1 ? 'question' : 'questions'}`);
    let chip_x = cx, chip_y = 130;
    for (const label of chips) {
      const width = font.widthOfTextAtSize(label, 9) + 26;
      if (chip_x + width > cx + cw && chip_x > cx) { chip_x = cx; chip_y -= 34; }
      if (chip_y < 88) break;
      page.drawRectangle({ x: chip_x, y: chip_y - 14, width, height: 27, color: c(cover_ink), opacity: 0.06, borderColor: c(cover_accent), borderWidth: 0.8, borderOpacity: 0.8 });
      page.drawText(label, { x: chip_x + 13, y: chip_y - 5, size: 9, font, color: c(cover_ink) });
      chip_x += width + 10;
    }
    draw_divider(cx, 68, cw, c(cover_muted), 0.6);
    draw_text('Generated study guide', cx, 50, 8, c(cover_muted));
    draw_right('PageLM', cx + cw, 50, 8, c(cover_muted));
  };

  const open_titled_page = (overline: string, title: string, subtitle?: string, tone: 'accent' | 'ink' = 'accent') => {
    page = add_page();
    top = H - 48;
    context = { label: title.replace(/\s+/g, ' ').slice(0, 90) };
    const heading_size = 22 * Math.min(1.12, scale);
    const centered = style.title === 'center' || style.title === 'pill' || style.section === 'center' || style.title === 'highlight';
    const title_width = CONTENT_W - (style.title === 'side' ? 14 : 0);
    const title_lines = clip(lines(display_text(title), heading_size, title_width), 2, font, heading_size, title_width);
    const overline_text = display_text(overline);
    if (style.section === 'band' || style.section === 'tab') {
      const band_height = 25;
      page.drawRectangle({ x: style.section === 'tab' ? MARGIN : 0, y: top - band_height + 4, width: style.section === 'tab' ? Math.min(CONTENT_W, measure_text(overline_text, 8.5) + 28) : W, height: band_height, color: c(palette.accent) });
      draw_line_text(page, overline_text, MARGIN + (style.section === 'tab' ? 12 : 0), top - 12.5, 8.5, accent_ink);
    } else if (style.section === 'numbered') {
      page.drawCircle({ x: MARGIN + 8, y: top - 4, size: 7.5, color: c(palette.accent) });
      page.drawText(String(Math.min(99, note.sections.length)).padStart(2, '0').slice(-1), { x: MARGIN + 5, y: top - 8, size: 8, font, color: accent_ink });
      draw_line_text(page, overline_text, MARGIN + 22, top - 7.5, 8.5, c(palette.accent));
    } else if (style.section === 'margin') {
      page.drawRectangle({ x: MARGIN, y: top - 12, width: 3, height: 12, color: c(palette.accent) });
      draw_line_text(page, overline_text, MARGIN + 10, top - 7.5, 8.5, c(palette.accent));
    } else {
      draw_line_text(page, overline_text, centered ? W / 2 - measure_text(overline_text, 8.5) / 2 : MARGIN, top - 8.5, 8.5, c(palette.accent));
    }
    top -= 18;
    const title_top = top;
    if (style.title === 'box' || style.title === 'tabs' || style.title === 'bracket') {
      const measure = Math.max(...title_lines.map(line => measure_text(display_text(line), heading_size)));
      const bx = centered ? W / 2 - measure / 2 - 10 : MARGIN - 6;
      const bh = title_lines.length * heading_size * 1.24 + 10;
      if (style.title === 'box') page.drawRectangle({ x: bx, y: top - bh, width: measure + 20, height: bh, color: c(palette.accent_soft), borderColor: c(palette.accent), borderWidth: 0.9 });
      else if (style.title === 'tabs') page.drawRectangle({ x: bx, y: top - bh, width: measure + 20, height: bh, color: c(palette.accent) });
      else {
        page.drawRectangle({ x: bx, y: top - bh, width: 3, height: bh, color: c(palette.accent) });
        page.drawRectangle({ x: bx + measure + 17, y: top - bh, width: 3, height: bh, color: c(palette.accent) });
      }
    } else if (style.title === 'side') {
      page.drawRectangle({ x: MARGIN, y: top - title_lines.length * heading_size * 1.24, width: 4, height: title_lines.length * heading_size * 1.24, color: c(palette.accent) });
    }
    const title_fill = style.title === 'tabs' ? accent_ink : c(style.title === 'highlight' ? palette.accent : tone === 'ink' ? palette.ink : palette.ink);
    if (centered && style.title === 'highlight') {
      const widest = Math.max(...title_lines.map(line => measure_text(display_text(line), heading_size)));
      const title_bottom = top - title_lines.length * heading_size * 1.24;
      page.drawRectangle({ x: W / 2 - widest / 2 - 4, y: title_bottom + heading_size * 0.18, width: widest + 8, height: heading_size * 0.36, color: c(palette.accent_soft), opacity: 0.7 });
    }
    top = styled_heading(title_lines, centered ? W / 2 : MARGIN + (style.title === 'side' ? 14 : 0), top, heading_size, title_width, { align: centered ? 'center' : 'left', fill: title_fill, on: c(style.title === 'tabs' ? palette.accent : palette.bg), lineHeight: heading_size * 1.24 });
    top -= 3;
    if (style.title !== 'plain') {
      if (style.title === 'underline' || style.title === 'center') draw_divider(centered ? W / 2 - 32 : MARGIN, top - 3, 64, c(palette.accent), 1.6);
      else if (style.title === 'highlight' || style.title === 'pill') page.drawRectangle({ x: centered ? W / 2 - 32 : MARGIN, y: top - 5, width: 64, height: 5, color: c(palette.accent2) });
      else if (style.section === 'rule' || style.section === 'underline') draw_divider(MARGIN, top - 3, CONTENT_W, c(palette.accent), 0.9);
      else if (style.section === 'split') {
        page.drawLine({ start: { x: MARGIN, y: top - 3 }, end: { x: MARGIN + 38, y: top - 3 }, thickness: 3, color: c(palette.accent) });
        page.drawLine({ start: { x: MARGIN + 42, y: top - 3 }, end: { x: MARGIN + CONTENT_W, y: top - 3 }, thickness: 0.7, color: c(palette.line) });
      } else if (style.section === 'boxed') page.drawRectangle({ x: MARGIN, y: top - 8, width: CONTENT_W, height: 9, borderColor: c(palette.accent), borderWidth: 0.8 });
      else draw_divider(centered ? W / 2 - 26 : MARGIN, top - 3, 52, c(palette.accent), 2);
    }
    top -= 15;
    if (subtitle) {
      const subtitle_lines = lines(subtitle, 10.5 * Math.min(1.08, scale), CONTENT_W);
      for (const line of subtitle_lines) {
        draw_text(line, MARGIN, top - 10.5, 10.5, c(palette.muted));
        top -= 15 * Math.min(1.2, density + 0.2);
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
    const badge = `${options.book ? 'CHAPTER' : 'SECTION'} ${String(index + 1).padStart(2, '0')}`;
    const heading_size = 21 * Math.min(1.15, scale);
    const centered = style.section === 'center' || style.section === 'band' || style.title === 'center';
    const heading_lines = clip(lines(display_text(heading), heading_size, CONTENT_W), 3, font, heading_size, CONTENT_W);
    const block_h = heading_lines.length * heading_size * 1.24;
    if (style.section === 'band') {
      page.drawRectangle({ x: 0, y: top - block_h - 36, width: W, height: block_h + 48, color: c(palette.accent_soft) });
      page.drawRectangle({ x: 0, y: top - block_h - 36, width: 5, height: block_h + 48, color: c(palette.accent) });
      draw_line_text(page, badge, MARGIN, top - 8.5, 8.5, c(palette.accent));
      top -= 19;
      top = styled_heading(heading_lines, MARGIN, top, heading_size, CONTENT_W, { align: 'left', fill: c(palette.ink), lineHeight: heading_size * 1.24 });
      top -= 17;
    } else if (style.section === 'numbered') {
      page.drawCircle({ x: MARGIN + 15, y: top - 15, size: 15, color: c(palette.accent) });
      const number = String(index + 1).padStart(2, '0');
      const nw = font.widthOfTextAtSize(number, 10);
      page.drawText(number, { x: MARGIN + 15 - nw / 2, y: top - 18.5, size: 10, font, color: accent_ink });
      draw_line_text(page, badge, MARGIN + 38, top - 8.5, 8, c(palette.muted));
      top -= 19;
      top = styled_heading(heading_lines, MARGIN + 38, top, heading_size, CONTENT_W - 38, { align: 'left', fill: c(palette.ink), lineHeight: heading_size * 1.24 });
      top -= 16;
    } else if (style.section === 'boxed' || style.section === 'tab') {
      const box_top = top + 4;
      const width = Math.min(CONTENT_W, Math.max(...heading_lines.map(line => measure_text(display_text(line), heading_size))) + 28);
      page.drawRectangle({ x: MARGIN, y: top - block_h - 30, width, height: block_h + 34, color: c(style.section === 'tab' ? palette.accent_soft : palette.card), borderColor: c(palette.accent), borderWidth: 0.9 });
      page.drawRectangle({ x: MARGIN, y: box_top - 13, width: Math.min(width, measure_text(badge, 8) + 20), height: 15, color: c(palette.accent) });
      draw_line_text(page, badge, MARGIN + 8, box_top - 9, 8, accent_ink);
      top -= 20;
      top = styled_heading(heading_lines, MARGIN + 12, top, heading_size, CONTENT_W - 24, { align: 'left', fill: c(palette.ink), lineHeight: heading_size * 1.24 });
      top -= 19;
    } else if (style.section === 'margin') {
      draw_line_text(page, badge, MARGIN, top - 8.5, 8.5, c(palette.accent));
      top -= 19;
      page.drawRectangle({ x: MARGIN, y: top - block_h, width: 4, height: block_h, color: c(palette.accent) });
      top = styled_heading(heading_lines, MARGIN + 16, top, heading_size, CONTENT_W - 16, { align: 'left', fill: c(palette.ink), lineHeight: heading_size * 1.24 });
      top -= 14;
    } else if (style.section === 'center') {
      draw_line_text(page, badge, W / 2 - measure_text(badge, 8.5) / 2, top - 8.5, 8.5, c(palette.accent));
      top -= 22;
      top = styled_heading(heading_lines, W / 2, top, heading_size, CONTENT_W, { align: 'center', fill: c(palette.ink), lineHeight: heading_size * 1.24 });
      top -= 8;
      draw_divider(W / 2 - 34, top, 68, c(palette.accent), 1.4);
      top -= 14;
    } else {
      draw_line_text(page, badge, MARGIN, top - 8.5, 8.5, c(palette.accent));
      top -= 19;
      top = styled_heading(heading_lines, MARGIN, top, heading_size, CONTENT_W, { align: 'left', fill: c(palette.ink), lineHeight: heading_size * 1.24 });
      top -= 4;
      if (style.section === 'rule' || style.section === 'underline') draw_divider(MARGIN, top - 3, CONTENT_W, c(palette.accent), 1.2);
      else if (style.section === 'split') {
        page.drawRectangle({ x: MARGIN, y: top - 4, width: 64, height: 4, color: c(palette.accent) });
        page.drawLine({ start: { x: MARGIN + 68, y: top - 2 }, end: { x: MARGIN + CONTENT_W, y: top - 2 }, thickness: 0.6, color: c(palette.line) });
      } else page.drawRectangle({ x: MARGIN, y: top - 3, width: 64, height: 3, color: c(palette.accent) });
      top -= 19;
    }
  };
  const draw_paragraph = (block: Extract<notes['sections'][number]['blocks'][number], { type: 'paragraph' }>) => {
    const size = 10.4 * Math.min(1.12, scale);
    const para_lines = lines(block.text, size, CONTENT_W);
    flow_lines(para_lines, MARGIN, size, 15.1 * density, c(palette.ink));
    top -= 7 * density;
  };
  const flow_body_text = (...parts: string[]) =>
    draw_paragraph({ type: 'paragraph', text: parts.join('\n').replace(/\n{3,}/g, '\n\n') });
  const oversized_body = (height: number) => options.preserveBody && height > running_top - CONTENT_BOTTOM;

  const draw_list = (block: Extract<notes['sections'][number]['blocks'][number], { type: 'list' }>) => {
    if (block.title) {
      const title_lines = lines(display_text(block.title), 11 * Math.min(1.1, scale), CONTENT_W);
      flow_lines(title_lines, MARGIN, 11, 16 * density, c(palette.ink));
      top -= 4 * density;
    }
    for (const [item_index, item] of block.items.entries()) {
      const size = 10.2 * Math.min(1.1, scale);
      const item_lines = lines(item, size, CONTENT_W - 26);
      item_lines.forEach((line, index) => {
        ensure(14.8 * density);
        if (index === 0) draw_list_marker(item_index, MARGIN + 1, top, size);
        page.drawText(line, { x: MARGIN + 20, y: top - size, size, font, color: c(palette.ink) });
        top -= 14.8 * density;
      });
      top -= 3 * density;
    }
    top -= 5 * density;
  };

  const draw_callout = (block: Extract<notes['sections'][number]['blocks'][number], { type: 'callout' }>) => {
    const colors = block.tone === 'caution' ? tone_colors.caution : block.tone === 'tip' ? tone_colors.tip : { bg: palette.accent_soft, fg: palette.accent };
    const variant = style.callout;
    const label_x = variant === 'banner' || variant === 'topbar' || variant === 'stripe' ? MARGIN + 12 : 64;
    const inner_w = CONTENT_W - (label_x - MARGIN) - 18;
    const label_lines = clip(lines(block.label, 8.5, inner_w), 1, font, 8.5, inner_w);
    const body_lines = lines(block.text, 10, inner_w);
    const pad = 13;
    const extra = variant === 'banner' || variant === 'topbar' ? 7 : 0;
    const box_height = pad * 2 + 13 + 6 + body_lines.length * 15 + 2 + extra;
    if (oversized_body(box_height + 12 + body_lines.length * Math.max(0, 15 * (Math.min(1.2, density) - 1)))) {
      flow_body_text(block.label, block.text);
      return;
    }
    ensure(box_height + 12);
    if (variant === 'quote') {
      draw_text('“', MARGIN + 2, top - 20, 24, c(colors.fg));
    }
    if (variant === 'outline' || variant === 'frame') {
      page.drawRectangle({ x: MARGIN, y: top - box_height, width: CONTENT_W, height: box_height, borderColor: c(colors.fg), borderWidth: variant === 'frame' ? 1.3 : 0.8 });
    } else if (variant === 'box') {
      page.drawRectangle({ x: MARGIN, y: top - box_height, width: CONTENT_W, height: box_height, color: c(colors.bg), borderColor: c(colors.fg), borderWidth: 0.8 });
    } else if (variant === 'ticket') {
      page.drawRectangle({ x: MARGIN, y: top - box_height, width: CONTENT_W, height: box_height, color: c(colors.bg), borderColor: c(colors.fg), borderWidth: 0.8 });
      dashed_line(page, MARGIN + 46, top - 5, MARGIN + 46, top - box_height + 5, c(colors.fg), 0.5, 3, 3, 0.8);
      page.drawCircle({ x: MARGIN, y: top - box_height / 2, size: 4.5, color: c(palette.bg) });
      page.drawCircle({ x: MARGIN + CONTENT_W, y: top - box_height / 2, size: 4.5, color: c(palette.bg) });
    } else if (variant === 'stripe') {
      page.drawRectangle({ x: MARGIN, y: top - box_height, width: CONTENT_W, height: box_height, color: c(colors.bg) });
      for (let sx = MARGIN; sx < MARGIN + CONTENT_W; sx += 14) page.drawLine({ start: { x: sx, y: top - box_height }, end: { x: sx + 5, y: top - box_height + 5 }, thickness: 1.2, color: c(colors.fg), opacity: 0.6 });
    } else if (variant === 'side') {
      page.drawRectangle({ x: MARGIN, y: top - box_height, width: CONTENT_W, height: box_height, color: c(colors.bg) });
      page.drawRectangle({ x: MARGIN, y: top - box_height, width: 6, height: box_height, color: c(colors.fg) });
      page.drawRectangle({ x: MARGIN + CONTENT_W - 3, y: top - box_height, width: 3, height: box_height, color: c(colors.fg), opacity: 0.5 });
    } else if (variant === 'underline') {
      page.drawLine({ start: { x: MARGIN, y: top - 2 }, end: { x: MARGIN + CONTENT_W, y: top - 2 }, thickness: 2, color: c(colors.fg) });
    } else if (variant === 'banner') {
      page.drawRectangle({ x: MARGIN, y: top - 23, width: CONTENT_W, height: 23, color: c(colors.fg) });
      page.drawRectangle({ x: MARGIN, y: top - box_height, width: CONTENT_W, height: box_height - 23, color: c(colors.bg) });
    } else if (variant === 'topbar') {
      page.drawRectangle({ x: MARGIN, y: top - box_height, width: CONTENT_W, height: box_height, color: c(colors.bg) });
      page.drawRectangle({ x: MARGIN, y: top - 6, width: CONTENT_W, height: 6, color: c(colors.fg) });
      page.drawLine({ start: { x: MARGIN, y: top - box_height }, end: { x: MARGIN + CONTENT_W, y: top - box_height }, thickness: 0.8, color: c(colors.fg) });
    } else {
      page.drawRectangle({ x: MARGIN, y: top - box_height, width: CONTENT_W, height: box_height, color: c(colors.bg) });
      page.drawRectangle({ x: MARGIN, y: top - box_height, width: 4, height: box_height, color: c(colors.fg) });
      if (variant === 'tag') page.drawRectangle({ x: MARGIN + 12, y: top - pad - 13, width: Math.min(inner_w, font.widthOfTextAtSize(label_lines[0] || '', 8.5) + 12), height: 14, color: c(colors.fg) });
    }
    const label_fill = variant === 'banner' || variant === 'tag' ? accent_ink : c(colors.fg);
    draw_text(label_lines[0] || '', label_x + (variant === 'tag' ? 6 : 0), top - pad - 8.5 - (variant === 'banner' ? 0 : 0), 8.5, label_fill);
    let y = top - pad - 13 - 6 - (variant === 'banner' || variant === 'topbar' ? extra : 0);
    for (const line of body_lines) {
      draw_text(line, label_x, y - 10, 10 * Math.min(1.08, scale), c(palette.ink));
      y -= 15 * Math.min(1.2, density);
    }
    top -= box_height + 11 * density;
  };

  const draw_table = (block: Extract<notes['sections'][number]['blocks'][number], { type: 'table' }>) => {
    const size = 9.2 * Math.min(1.08, scale), leading = 12.6 * Math.min(1.15, density), pad_x = 6, pad_y = 6;
    const variant = style.table;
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
    if (rows.some(row => oversized_body(header_height + Math.max(row.height, 30)))) {
      flow_body_text(block.columns.join(' | '), ...block.rows.map(row => row.join(' | ')));
      return;
    }
    const draw_header = (with_gap: boolean) => {
      ensure(header_height + 30);
      let x = MARGIN;
      for (let index = 0; index < widths.length; index++) {
        const filled = variant === 'solid' || variant === 'headerbar' || variant === 'band' || variant === 'striped' || (variant === 'tabs' && index % 2 === 0);
        if (filled) {
          page.drawRectangle({ x, y: top - header_height, width: widths[index], height: header_height, color: c(palette.accent) });
        } else if (variant === 'grid' || variant === 'boxed') {
          page.drawRectangle({ x, y: top - header_height, width: widths[index], height: header_height, color: c(palette.accent_soft) });
        }
        let y = top - pad_y;
        const header_text = filled ? accent_ink : c(variant === 'grid' || variant === 'boxed' || variant === 'tabs' ? palette.ink : palette.accent);
        for (const line of header_cells[index]) {
          page.drawText(line, { x: x + pad_x, y: y - size, size, font, color: header_text });
          y -= leading;
        }
        if (variant === 'grid' || variant === 'boxed' || variant === 'tabs') page.drawRectangle({ x, y: top - header_height, width: widths[index], height: header_height, borderColor: c(palette.accent), borderWidth: 0.5 });
        x += widths[index];
      }
      if (variant === 'solid' || variant === 'tabs' || variant === 'headerbar') page.drawLine({ start: { x: MARGIN, y: top - header_height }, end: { x: MARGIN + CONTENT_W, y: top - header_height }, thickness: 1.4, color: c(palette.accent) });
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
      if ((variant === 'zebra' || variant === 'striped' || variant === 'grid' || variant === 'boxed' || variant === 'solid' || variant === 'headerbar') && row_index % 2 === 1) {
        page.drawRectangle({ x: MARGIN, y: top - row.height, width: CONTENT_W, height: row.height, color: c(palette.table_alt) });
      }
      if (variant === 'band' && row_index === 0) page.drawRectangle({ x: MARGIN, y: top - row.height, width: CONTENT_W, height: row.height, color: c(palette.accent_soft) });
      let x = MARGIN;
      for (let col = 0; col < widths.length; col++) {
        let y = top - pad_y;
        for (const line of row.cells[col]) {
          page.drawText(line, { x: x + pad_x, y: y - size, size, font, color: c(palette.ink) });
          y -= leading;
        }
        if (variant === 'grid' || variant === 'boxed' || variant === 'tabs' || variant === 'outline') {
          page.drawLine({ start: { x: x + widths[col], y: top }, end: { x: x + widths[col], y: top - row.height }, thickness: 0.4, color: c(palette.line) });
        }
        x += widths[col];
      }
      if (variant === 'grid' || variant === 'rules' || variant === 'outline' || variant === 'boxed' || variant === 'ledger') {
        page.drawLine({ start: { x: MARGIN, y: top - row.height }, end: { x: MARGIN + CONTENT_W, y: top - row.height }, thickness: 0.5, color: variant === 'ledger' ? c(palette.accent) : c(palette.line) });
      } else if (variant === 'zebra' || variant === 'striped' || variant === 'band' || variant === 'minimal') {
        page.drawLine({ start: { x: MARGIN, y: top - row.height }, end: { x: MARGIN + CONTENT_W, y: top - row.height }, thickness: 0.35, color: c(palette.line) });
      }
      top -= row.height;
    }
    if (variant === 'outline' || variant === 'boxed' || variant === 'grid' || variant === 'ledger') {
      page.drawRectangle({ x: MARGIN, y: top - 1, width: CONTENT_W, height: 1, color: c(palette.line) });
    }
    top -= 12 * density;
  };

  const draw_example = (block: Extract<notes['sections'][number]['blocks'][number], { type: 'example' }>) => {
    const inner = CONTENT_W - 4 - 24;
    const question_size = 10.5 * Math.min(1.1, scale);
    const answer_size = 10 * Math.min(1.08, scale);
    const question_lines = lines(block.question, question_size, inner);
    const answer_lines = lines(block.explanation, answer_size, inner);
    const pad = 12;
    const box_height = pad * 2 + 12 + 6 + question_lines.length * 15 * density + 8 + 11 + 3 + answer_lines.length * 14.8 * density + 2;
    if (oversized_body(box_height + 10)) {
      flow_body_text('Worked example', block.question, 'How it works', block.explanation);
      return;
    }
    ensure(box_height + 10);
    panel(MARGIN, top, CONTENT_W, box_height, { fill: palette.card, border: palette.border, accent: palette.accent2 });
    let y = top - pad;
    draw_text(display_text('WORKED EXAMPLE'), 64, y - 8, 8, contrast(c(palette.accent2), c(palette.card)) < 4.5 ? c(palette.accent) : c(palette.accent2));
    y -= 12 + 6;
    for (const line of question_lines) {
      draw_text(line, 64, y - question_size, question_size, c(palette.ink));
      y -= 15 * density;
    }
    y -= 8;
    draw_text('HOW IT WORKS', 64, y - 7.5, 7.5, c(palette.muted));
    y -= 11 + 3;
    for (const line of answer_lines) {
      draw_text(line, 64, y - answer_size, answer_size, c(palette.ink));
      y -= 14.8 * density;
    }
    top -= box_height + 11 * density;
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

  const rich_context = (): notes_rich_context => ({
    page: () => page,
    top: () => top,
    set_top: value => { top = value; },
    ensure,
    next_page,
    margin: MARGIN,
    content_w: CONTENT_W,
    bottom: CONTENT_BOTTOM,
    font,
    palette,
    on_accent,
    dark,
    rounded: style.panel === 'soft',
    color: c,
    lines,
    clip: (items, max, size, width) => clip(items, max, font, size, width),
    fit_text: (value, size, width) => fit_text(value, font, size, width)
  });

  const render_block = (block: notes['sections'][number]['blocks'][number]) => {
    if (block.type === 'paragraph') draw_paragraph(block);
    else if (block.type === 'callout') draw_callout(block);
    else if (block.type === 'list') draw_list(block);
    else if (block.type === 'table') draw_table(block);
    else if (block.type === 'image') draw_inline_image(block);
    else if (block.type === 'example') draw_example(block);
    else if (block.type === 'component') render_rich_component(block, rich_context());
    else if (block.type === 'html') render_html_block(block, rich_context());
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
          page.drawRectangle({ x: mx - width / 2 - 4, y: my - 3, width: width + 8, height: 11, color: c(dark ? palette.bg : '#ffffff'), opacity: 0.92 });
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
      page.drawText(number, { x: cx - number_width / 2, y: cy - 3, size: 8.5, font, color: accent_ink });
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
      page.drawText(number, { x: MARGIN + 12 + 12 - number_width / 2, y: top - 12 - 24 + 8, size: 8.5, font, color: accent_ink });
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
      const domain = source.domain?.trim() || (() => { try { return new URL(source.url).hostname; } catch { return ''; } })();
      const meta_text = [source.id ? `[${source.id}]` : '', domain, source.url].filter(Boolean).join(' · ');
      const meta_lines = clip(lines(meta_text, 8.5, CONTENT_W - 26), 2, font, 8.5, CONTENT_W - 26);
      const detail = source.snippet?.trim() || source.excerpt?.trim() || '';
      const detail_lines = detail ? clip(lines(detail, 9, CONTENT_W - 26), 4, font, 9, CONTENT_W - 26) : [];
      const height = title_lines.length * 14.5 + meta_lines.length * 11.5 + detail_lines.length * 12.5 + 12;
      ensure(height + 6);
      draw_text(`${String(index + 1).padStart(2, '0')}`, MARGIN, top - 10.5, 8.5, c(palette.accent));
      let y = top;
      for (const line of title_lines) {
        draw_text(line, MARGIN + 26, y - 10.5, 10.5, c(palette.ink));
        y -= 14.5;
      }
      for (const line of meta_lines) {
        draw_text(line, MARGIN + 26, y - 8.5, 8.5, c(palette.muted));
        y -= 11.5;
      }
      for (const line of detail_lines) {
        draw_text(line, MARGIN + 26, y - 9, 9, c(palette.muted));
        y -= 12.5;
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
    draw_section_heading(section.heading, index);
    register_entry(index);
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
