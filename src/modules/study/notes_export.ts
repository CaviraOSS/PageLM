import { render_notes_html } from './notes_html.ts';
import { render_notes } from './notes_pdf.ts';
import { print_notes_html } from './notes_print.ts';
import type { notes } from './notes_schema.ts';
import { resolve_notes_style } from './notes_styles.ts';

type pdf_options = NonNullable<Parameters<typeof render_notes>[1]>;

const print_styles = new Set(['light-daylight', 'light-field-guide', 'dark-midnight', 'dark-carbon']);
export const is_notes_print_style = (style: string) => print_styles.has(style);

export const render_smartnotes_html_pdf = async (note: notes, options: pdf_options = {}) => {
  const style = resolve_notes_style(options.style);
  if (!style || (!is_notes_print_style(style) && !options.appearance?.design)) return null;
  return await print_notes_html(await render_notes_html(note, { ...options, style, print: true }));
};

export const render_smartnotes_pdf = async (note: notes, options: pdf_options = {}) => {
  let printed: Uint8Array | null = null;
  try { printed = await render_smartnotes_html_pdf(note, options); }
  catch { console.warn('SmartNotes could not build the HTML PDF; using the native renderer'); }
  return printed ?? await render_notes(note, options);
};
