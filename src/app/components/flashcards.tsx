'use client';

import { useEffect, useState } from 'react';

type card = { id: string; question: string; answer: string; tag: string };

export default function Flashcards() {
  const [cards, set_cards] = useState<card[]>([]), [index, set_index] = useState(0), [revealed, set_revealed] = useState(false);
  const [question, set_question] = useState(''), [answer, set_answer] = useState(''), [tag, set_tag] = useState('');
  const [loading, set_loading] = useState(true), [saving, set_saving] = useState(false), [error, set_error] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/flashcards', { cache: 'no-store', signal: controller.signal }).then(async res => {
      if (!res.ok) throw new Error('load failed');
      const data = await res.json(); set_cards(data.flashcards);
    }).catch(() => { if (!controller.signal.aborted) set_error('Could not load your flashcards.'); }).finally(() => { if (!controller.signal.aborted) set_loading(false); });
    return () => controller.abort();
  }, []);
  const add = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (saving) return;
    set_saving(true); set_error('');
    try {
      const res = await fetch('/flashcards', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question, answer, tag }) });
      if (!res.ok) throw new Error('save failed');
      const data = await res.json(); set_cards(current => [data.flashcard, ...current]); set_index(0); set_revealed(false); set_question(''); set_answer(''); set_tag('');
    } catch { set_error('Could not save the card. Check the fields and try again.'); }
    finally { set_saving(false); }
  };
  const remove = async (id: string) => {
    set_saving(true); set_error('');
    try {
      const res = await fetch(`/flashcards/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('delete failed');
      set_cards(current => current.filter(card => card.id !== id)); set_index(0); set_revealed(false);
    } catch { set_error('Could not delete the card. Try again.'); }
    finally { set_saving(false); }
  };
  const card = cards[index];
  const move = (next: number) => { set_index((next + cards.length) % cards.length); set_revealed(false); };
  return <div className="study-page"><div className="study-heading"><div><p>Study tools</p><h1>Flashcards</h1><span>Make ideas easier to recall, one question at a time.</span></div><span className="card-count">{cards.length} {cards.length === 1 ? 'card' : 'cards'}</span></div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="flash-layout"><section className="flash-main" aria-label="Card review">
      {loading ? <p role="status">Loading cards…</p> : card ? <><div className="flash-progress"><span>Card {index + 1} of {cards.length}</span><span>{card.tag}</span></div><button className="recall-card" onClick={() => set_revealed(!revealed)} aria-label={revealed ? 'Show question' : 'Reveal answer'}><small>{revealed ? 'Answer' : 'Question'}</small><strong>{revealed ? card.answer : card.question}</strong><span>{revealed ? 'Show question' : 'Tap to reveal answer'}</span></button><div className="flash-controls"><button type="button" onClick={() => move(index - 1)} disabled={cards.length < 2}>← Previous</button><button type="button" onClick={() => void remove(card.id)} disabled={saving}>Delete card</button><button type="button" onClick={() => move(index + 1)} disabled={cards.length < 2}>Next →</button></div></> : <div className="empty-cards"><b>Your deck is empty</b><p>Add a question and answer to start reviewing.</p></div>}
    </section><aside className="card-editor"><h2>Add a card</h2><p>Write a question you want to remember.</p><form onSubmit={add}><label>Question<textarea required maxLength={10000} value={question} onChange={event => set_question(event.target.value)} rows={3} /></label><label>Answer<textarea required maxLength={10000} value={answer} onChange={event => set_answer(event.target.value)} rows={3} /></label><label>Tag<input required maxLength={200} value={tag} onChange={event => set_tag(event.target.value)} placeholder="e.g. Biology" /></label><button type="submit" disabled={saving || loading || !question.trim() || !answer.trim() || !tag.trim()}>Save card</button></form></aside></div>
  </div>;
}
