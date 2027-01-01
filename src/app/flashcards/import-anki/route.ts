import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, get_session, set_session, reply } from '../../../modules/next/http.ts';
import { FlashcardError, import_cards } from '../../../modules/study/flashcards.ts';
import { AnkiError, import_apkg, parse_import_document } from '../../../modules/study/anki.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_JSON_BYTES = 2 * 1024 * 1024;
const json_input = z.object({
  content: z.string().min(1),
  filename: z.string().max(200).optional(),
  tag: z.string().trim().min(1).max(200).optional(),
  deck: z.string().trim().min(1).max(120).optional()
}).strict();

const read_json = async (req: NextRequest): Promise<unknown> => {
  if (!req.body) throw new Error('invalid body');
  const reader = req.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > MAX_JSON_BYTES) throw new Error('body too large');
      chunks.push(part.value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
};

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ error: 'unauthorized' }, 401);
  const content_type = req.headers.get('content-type')?.toLowerCase() || '';
  try {
    let document;
    let deck_name: string | undefined;
    if (content_type.startsWith('multipart/form-data')) {
      const form = await req.formData();
      const file = form.get('file');
      if (!file || typeof file === 'string') return reply({ error: 'missing deck file' }, 400);
      const filename = typeof file.name === 'string' ? file.name : 'deck';
      const default_tag = String(form.get('tag') || 'Anki').trim().slice(0, 200) || 'Anki';
      deck_name = String(form.get('deck') || '').trim().slice(0, 120) || undefined;
      if (filename.toLowerCase().endsWith('.apkg')) {
        const buffer = Buffer.from(await file.arrayBuffer());
        document = await import_apkg(buffer, default_tag);
      } else {
        const text = await file.text();
        document = parse_import_document(text, filename, default_tag);
      }
    } else if (content_type.startsWith('application/json')) {
      const parsed = json_input.safeParse(await read_json(req));
      if (!parsed.success) return reply({ error: 'invalid import request' }, 400);
      deck_name = parsed.data.deck;
      document = parse_import_document(parsed.data.content, parsed.data.filename || '', parsed.data.tag || 'Anki');
      if (parsed.data.filename?.toLowerCase().endsWith('.apkg')) return reply({ error: 'upload .apkg files as multipart form data' }, 400);
    } else return reply({ error: 'invalid body' }, 400);
    if (!document.cards.length) return reply({ error: 'no importable cards found' }, 400);
    const title = (deck_name || document.deckName || 'Anki import').slice(0, 120);
    const result = import_cards(session.token, { cards: document.cards }, {
      title, topic: document.deckName || title,
      settings: { format: document.format, importedFrom: 'anki', count: document.cards.length }
    });
    return set_session(reply({
      ok: true, imported: result.imported, flashcards: result.flashcards,
      deckName: document.deckName || title, format: document.format, ...(result.artifactId ? { artifactId: result.artifactId } : {})
    }), req, session);
  } catch (err) {
    if (err instanceof FlashcardError) return reply({ error: err.code }, err.status);
    if (err instanceof AnkiError) return reply({ error: err.message }, err.status);
    return reply({ error: 'invalid deck file' }, 400);
  }
}
