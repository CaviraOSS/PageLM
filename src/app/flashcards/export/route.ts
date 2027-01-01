import { NextResponse, type NextRequest } from 'next/server';
import { allowed, get_session, set_session, reply } from '../../../modules/next/http.ts';
import { list_cards } from '../../../modules/study/flashcards.ts';
import { anki_export_csv, export_anki_text, export_apkg, export_json_deck, type anki_card } from '../../../modules/study/anki.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ error: 'forbidden' }, 403);
  const session = get_session(req, true);
  if (!session) return reply({ error: 'session limit reached' }, 503);
  const format = (req.nextUrl.searchParams.get('format') || 'csv').toLowerCase();
  if (!['csv', 'anki', 'json', 'apkg'].includes(format)) return reply({ error: 'invalid format' }, 400);
  const cards: anki_card[] = list_cards(session.token).map(card => ({
    question: card.question, answer: card.answer, tag: card.tag, type: card.type, ...(card.occlusion ? { occlusion: card.occlusion } : {})
  }));
  const deckTitle = (req.nextUrl.searchParams.get('deck') || 'PageLM').trim().slice(0, 120) || 'PageLM';
  if (format === 'apkg') {
    const bytes = await export_apkg(cards, deckTitle);
    const response = new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        'content-type': 'application/octet-stream',
        'content-disposition': 'attachment; filename="pagelm-flashcards.apkg"',
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff'
      }
    });
    return set_session(response, req, session);
  }
  if (format === 'json') {
    const body = JSON.stringify(export_json_deck(cards, deckTitle), null, 2);
    const response = new NextResponse(body, {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': 'attachment; filename="pagelm-flashcards.json"', 'cache-control': 'private, no-store' }
    });
    return set_session(response, req, session);
  }
  const text = format === 'anki' ? export_anki_text(cards, deckTitle) : anki_export_csv(cards);
  const response = new NextResponse(text, {
    status: 200,
    headers: {
      'content-type': format === 'anki' ? 'text/tab-separated-values; charset=utf-8' : 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${format === 'anki' ? 'pagelm-flashcards-anki.txt' : 'pagelm-flashcards.csv'}"`,
      'cache-control': 'private, no-store'
    }
  });
  return set_session(response, req, session);
}
