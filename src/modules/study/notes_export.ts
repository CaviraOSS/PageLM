import { PDFDocument } from 'pdf-lib';
import { render_notes_html } from './notes_html.ts';
import { render_notes } from './notes_pdf.ts';
import { print_notes_html } from './notes_print.ts';
import type { notes } from './notes_schema.ts';
import { resolve_notes_style } from './notes_styles.ts';

type pdf_options = NonNullable<Parameters<typeof render_notes>[1]>;

const print_styles = new Set(['light-daylight', 'light-field-guide', 'dark-midnight', 'dark-carbon']);
export const is_notes_print_style = (style: string) => print_styles.has(style);

const minimum_book_pages = 20;

export class ShortSmartNotesBookError extends Error {
  constructor(count: number) {
    super(`In-depth guides need at least ${minimum_book_pages} PDF pages, but this one rendered ${count}. No PDF was saved. Try a broader topic, more source material, or a longer length.`);
  }
}

const pdf_pages = async (bytes: Uint8Array) =>
  (await PDFDocument.load(bytes, { updateMetadata: false })).getPageCount();

export const smartnotes_book_page_count = async (bytes: Uint8Array) => {
  const count = await pdf_pages(bytes);
  if (count < minimum_book_pages) throw new ShortSmartNotesBookError(count);
  return count;
};

export const render_smartnotes_html_pdf = async (note: notes, options: pdf_options = {}) => {
  const style = resolve_notes_style(options.style);
  if (!style || (!is_notes_print_style(style) && !options.appearance?.design)) return null;
  return await print_notes_html(await render_notes_html(note, { ...options, style, print: true }));
};

export const render_smartnotes_pdf = async (note: notes, options: pdf_options = {}) => {
  try {
    const printed = await render_smartnotes_html_pdf(note, options);
    if (printed && (!options.book || await pdf_pages(printed) >= minimum_book_pages)) return printed;
  } catch { console.warn('SmartNotes could not build the HTML PDF; using the native renderer'); }
  return await render_notes(note, options);
};
