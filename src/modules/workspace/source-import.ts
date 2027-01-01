import { WorkspaceError, has_injected_html, type UUID } from './contracts.ts';
import { clip_to_extracted, fetch_youtube_transcript, import_article_url, WebImportError } from '../documents/web-import.ts';
import { create_extracted_source, type CreatedSourceDetail, type ExtractedSource } from './sources.ts';

const to_workspace_error = (err: unknown): never => {
  if (err instanceof WebImportError) throw new WorkspaceError('bad_request', err.message, err.status);
  if (err instanceof WorkspaceError) throw err;
  const message = err instanceof Error ? err.message : '';
  if (message === 'document too large' || message === 'document expands too far') throw new WorkspaceError('payload_too_large', 'document too large');
  throw new WorkspaceError('bad_request', message || 'import failed', 422);
};

const safe_filename = (raw: string, fallback: string): string => {
  const cleaned = raw.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
  return `${cleaned || fallback}`;
};

const assert_instructions = (raw: string | undefined): string => {
  const instructions = (raw ?? '').trim();
  if (instructions.length > 2000 || has_injected_html(instructions)) throw new WorkspaceError('bad_request', 'invalid source instructions');
  return instructions;
};

const assert_notebook = (notebookId?: string): UUID | undefined => {
  if (notebookId === undefined || notebookId === '') return undefined;
  if (typeof notebookId !== 'string') throw new WorkspaceError('not_found', 'notebook not found');
  return notebookId;
};

export const import_youtube_source = async (
  owner: string,
  input: { url: string; notebookId?: string; instructions?: string; signal?: AbortSignal }
): Promise<CreatedSourceDetail> => {
  const instructions = assert_instructions(input.instructions);
  const notebookId = assert_notebook(input.notebookId);
  if (!input.url || typeof input.url !== 'string' || input.url.length > 2048) throw new WorkspaceError('bad_request', 'YouTube URL is required');
  try {
    const doc = await fetch_youtube_transcript(input.url, { signal: input.signal });
    const meta = doc.meta ?? {};
    const title = typeof meta.title === 'string' && meta.title ? meta.title : 'YouTube transcript';
    const extracted: ExtractedSource = {
      text: doc.text,
      segments: doc.segments.map(segment => ({ segment: segment.segment, page: null, label: segment.label ?? null, text: segment.text })),
      pageCount: null,
      meta: { ...meta, sourceType: 'youtube', title },
    };
    return create_extracted_source(owner, {
      filename: `${safe_filename(title, 'YouTube video')} (YouTube transcript).txt`.slice(0, 255),
      mime: 'text/plain',
      extracted,
      meta: extracted.meta,
      notebookId,
      instructions,
      sourceTypeHint: 'youtube',
    });
  } catch (err) {
    return to_workspace_error(err);
  }
};

export const import_web_source = async (
  owner: string,
  input: { mode?: 'url' | 'clip'; url?: string; title?: string; text?: string; notebookId?: string; instructions?: string; signal?: AbortSignal }
): Promise<CreatedSourceDetail> => {
  const instructions = assert_instructions(input.instructions);
  const notebookId = assert_notebook(input.notebookId);
  const mode = input.mode ?? (input.text && input.text.trim() ? 'clip' : 'url');
  if (mode !== 'url' && mode !== 'clip') throw new WorkspaceError('bad_request', 'invalid web import mode');
  try {
    if (mode === 'url' || (!input.text || !input.text.trim()) && input.url) {
      if (!input.url || typeof input.url !== 'string' || input.url.length > 2048) throw new WorkspaceError('bad_request', 'article URL is required');
      const article = await import_article_url(input.url, { signal: input.signal });
      const meta = article.document.meta ?? {};
      const extracted: ExtractedSource = {
        text: article.document.text,
        segments: article.document.segments.map(segment => ({ segment: segment.segment, page: null, label: segment.label ?? null, text: segment.text })),
        pageCount: null,
        meta,
      };
      return create_extracted_source(owner, {
        filename: `${safe_filename(article.title, 'Web article')}.md`.slice(0, 255),
        mime: 'text/markdown',
        extracted,
        meta,
        notebookId,
        instructions,
        sourceTypeHint: 'web-article',
      });
    }
    if (typeof input.text !== 'string' || input.text.length > 200000) throw new WorkspaceError('bad_request', 'clip text is required and must be at most 200,000 characters');
    if (input.url !== undefined && (typeof input.url !== 'string' || input.url.length > 2048)) throw new WorkspaceError('bad_request', 'invalid clip URL');
    if (input.title !== undefined && (typeof input.title !== 'string' || input.title.length > 300)) throw new WorkspaceError('bad_request', 'invalid clip title');
    const doc = clip_to_extracted({ title: input.title, url: input.url, text: input.text });
    const meta = doc.meta ?? {};
    const title = typeof meta.title === 'string' && meta.title ? meta.title : 'Web clip';
    const extracted: ExtractedSource = {
      text: doc.text,
      segments: doc.segments.map(segment => ({ segment: segment.segment, page: null, label: segment.label ?? null, text: segment.text })),
      pageCount: null,
      meta,
    };
    return create_extracted_source(owner, {
      filename: `${safe_filename(title, 'Web clip')} (clip).txt`.slice(0, 255),
      mime: 'text/plain',
      extracted,
      meta,
      notebookId,
      instructions,
      sourceTypeHint: 'web-clip',
    });
  } catch (err) {
    return to_workspace_error(err);
  }
};
