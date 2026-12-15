import { z } from 'zod';
import { card_input, flashcard_store } from './flashcard_store.ts';

type req = { body?: unknown; params: { id: string }; session: { session: { identifier: string } } };
type res = { status: (code: number) => res; json: (data: unknown) => void };
type handler = (req: req, res: res) => void;
type app = { get: (path: string, fn: handler) => void; post: (path: string, fn: handler) => void; delete: (path: string, fn: handler) => void };

export default (app: app) => {
  const store = flashcard_store();
  app.get('/flashcards', (req, res) => res.json({ ok: true, flashcards: store.list(req.session.session.identifier) }));
  app.post('/flashcards', (req, res) => {
    const parsed = card_input.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'invalid flashcard' });
    const card = store.add(req.session.session.identifier, parsed.data);
    return card ? res.json({ ok: true, flashcard: card }) : res.status(429).json({ error: 'flashcard limit reached' });
  });
  app.delete('/flashcards/:id', (req, res) => {
    if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ error: 'invalid id' });
    store.remove(req.session.session.identifier, req.params.id);
    return res.json({ ok: true });
  });
};
