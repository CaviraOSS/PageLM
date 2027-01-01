'use client';

import SourcePicker from '../../_components/SourcePicker';
import { useSourceScope } from '../../_components/useSourceScope';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { Icon } from '../../_components/Icon';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { cardsCsv, dueLabel, importCards, ratings, readRatings, saveRatings, type Card, type DraftCard, type Rating } from './flashcard-data';
import { flashcardJob, generateFlashcards, prepareFlashcardTopic, resumeFlashcardJob, setFlashcardTopic } from './flashcard-job';

const emptyDraft: DraftCard = { question: '', answer: '', tag: '' };
const emptyDeck: Card[] = [];
const modes = [['all', 'All cards'], ['due', 'Due'], ['new', 'New']] as const;
type Mode = typeof modes[number][0];
let deckDraft: DraftCard = emptyDraft;
let importDraft = '';
let savedMode: Mode = 'all';
let savedIndex = 0;
const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export default function FlashcardsPage() {
  const { navigate, toast, ready, dialog } = useWorkspace();
  const { scope, picker } = useSourceScope();
  const generation = useSyncExternalStore(flashcardJob.subscribe, flashcardJob.getSnapshot, flashcardJob.getServerSnapshot);
  const [cards, setCards] = useState(emptyDeck);
  const [reviewed, setReviewed] = useState<Record<string, Rating>>({});
  const [index, setIndex] = useState(savedIndex);
  const [mode, setMode] = useState(savedMode);
  const [revealed, setRevealed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(deckDraft);
  const [importText, setImportText] = useState(importDraft);
  const lock = useRef(false);
  const request = useRef<AbortController | null>(null);
  const generationRevision = useRef(generation.revision);
  const exportRef = useRef<HTMLAnchorElement>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const now = Date.now();
  const due = cards.filter(card => card.due === null || card.due <= now).length;
  const newCount = cards.filter(card => card.due === null).length;
  const deck = mode === 'all' ? cards : cards.filter(card => mode === 'new' ? card.due === null : card.due === null || card.due <= now);
  const activeIndex = Math.min(index, Math.max(0, deck.length - 1));
  const card = deck[activeIndex];
  const reviewedCount = deck.filter(item => Object.hasOwn(reviewed, item.id)).length;
  const done = deck.length > 0 && reviewedCount === deck.length;
  const disabled = !ready || loading || working;

  const load = useCallback(async (reset = false) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true); setError('');
    try {
      const response = await fetch('/flashcards', { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('load failed');
      const { flashcards }: { flashcards: Card[] } = await response.json();
      if (!Array.isArray(flashcards) || !flashcards.every(card => card && typeof card.id === 'string' && typeof card.question === 'string' && typeof card.answer === 'string' && typeof card.tag === 'string' && (card.due === null || Number.isFinite(card.due)))) throw new Error('invalid flashcards');
      if (controller.signal.aborted) return;
      setCards(flashcards.slice().sort((a, b) => (a.due ?? 0) - (b.due ?? 0)));
      if (reset) { savedIndex = 0; setIndex(0); }
      setRevealed(false);
    } catch {
      if (!controller.signal.aborted) setError('Could not load your flashcards. Try again.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setReviewed(readRatings());
    resumeFlashcardJob();
    const topic = new URLSearchParams(location.search).get('topic');
    if (topic) prepareFlashcardTopic(topic);
    return () => request.current?.abort();
  }, []);

  useEffect(() => {
    if (!ready) return;
    void load(generation.revision !== generationRevision.current);
    generationRevision.current = generation.revision;
  }, [ready, generation.revision, load]);

  function move(offset: number) {
    if (!deck.length || disabled || lock.current) return;
    savedIndex = (activeIndex + deck.length + offset) % deck.length;
    setIndex(savedIndex);
    setRevealed(false);
  }

  function reveal() {
    if (!disabled && !lock.current && card) setRevealed(value => !value);
  }

  function changeMode(next: Mode) {
    savedMode = next; setMode(next);
    savedIndex = 0; setIndex(0);
    setRevealed(false);
  }

  function updateRatings(next: Record<string, Rating>) {
    setReviewed(next);
    saveRatings(next);
  }

  function restart() {
    const next = { ...reviewed };
    for (const item of deck) delete next[item.id];
    updateRatings(next);
    changeMode(mode);
  }

  async function mutate(action: () => Promise<void>, message: string) {
    if (disabled || lock.current) return;
    lock.current = true;
    setWorking(true);
    try { await action(); } catch { toast(message); } finally { lock.current = false; setWorking(false); }
  }

  function rate(rating: Rating) {
    if (!card || !revealed) return;
    void mutate(async () => {
      const response = await fetch(`/flashcards/${encodeURIComponent(card.id)}/review`, json({ rating: rating.toLowerCase() }));
      if (!response.ok) throw new Error('review failed');
      const { review } = await response.json();
      if (!review || !Number.isFinite(review.due) || !Number.isInteger(review.reps)) throw new Error('invalid review');
      updateRatings({ ...reviewed, [card.id]: rating });
      setCards(previous => previous.map(item => item.id === card.id ? { ...item, due: review.due, reps: review.reps } : item));
      const cardLeavesMode = mode === 'new' || (mode === 'due' && review.due > Date.now());
      savedIndex = cardLeavesMode ? Math.min(activeIndex, Math.max(0, deck.length - 2)) : (activeIndex + 1) % deck.length;
      setIndex(savedIndex); setRevealed(false);
      cardRef.current?.focus();
      void fetch('/learning/events', json({ kind: 'flashcard', topic: card.tag || 'General', score: ['Good', 'Easy'].includes(rating) ? 1 : 0, total: 1, detail: `Reviewed card · ${rating}` })).catch(() => {});
    }, 'Could not save the review. Try again.');
  }

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.repeat || dialog || !card || done || disabled || lock.current) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"]')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault(); move(event.key === 'ArrowLeft' ? -1 : 1);
      } else if (event.key === ' ' || event.key.toLowerCase() === 'f') {
        if (target?.closest('button, a, summary, [role="button"]') && (event.key === ' ' || target !== cardRef.current)) return;
        event.preventDefault(); reveal();
      } else if (revealed && /^[1-4]$/.test(event.key) && (!target?.closest('button, a, summary, [role="button"], [role="tab"], [role="option"], [role="switch"]') || target === cardRef.current)) {
        event.preventDefault(); rate(ratings[Number(event.key) - 1]);
      }
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  });

  function deleteCard() {
    if (disabled || lock.current || !card || !window.confirm('Delete this flashcard?')) return;
    void mutate(async () => {
      const response = await fetch(`/flashcards/${encodeURIComponent(card.id)}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('delete failed');
      const next = { ...reviewed };
      delete next[card.id];
      updateRatings(next);
      await load();
    }, 'Could not delete the card. Try again.');
  }

  function addCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { question, answer, tag } = draft;
    if (!question.trim() || !answer.trim() || !tag.trim()) return;
    void mutate(async () => {
      const response = await fetch('/flashcards', json({ question: question.trim(), answer: answer.trim(), tag: tag.trim() }));
      if (!response.ok) throw new Error('save failed');
      if (deckDraft === draft) { deckDraft = emptyDraft; setDraft(emptyDraft); }
      await load(true);
    }, 'Could not save the card. Check the fields and try again.');
  }

  function importDeck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = importCards(importText);
    if (!parsed.length) { toast('Paste cards with a question and answer first.'); return; }
    if (parsed.length > 500) { toast('Import up to 500 cards at a time.'); return; }
    if (parsed.some(item => item.question.length > 10000 || item.answer.length > 10000 || item.tag.length > 200)) { toast('A card field is too long to import.'); return; }
    void mutate(async () => {
      const response = await fetch('/flashcards/import', json({ cards: parsed }));
      if (!response.ok) throw new Error('import failed');
      const data = await response.json();
      const count = Number(data.imported) || parsed.length;
      if (importDraft === importText) { importDraft = ''; setImportText(''); }
      toast(`Imported ${count} card${count === 1 ? '' : 's'}.`);
      await load();
    }, 'Could not import the cards. Check the format and try again.');
  }

  function exportDeck() {
    const url = URL.createObjectURL(new Blob([cardsCsv(cards)], { type: 'text/csv;charset=utf-8' }));
    if (exportRef.current) { exportRef.current.href = url; exportRef.current.click(); }
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function changeDraft(name: keyof DraftCard, value: string) {
    deckDraft = { ...deckDraft, [name]: value };
    setDraft(deckDraft);
  }

  return (
    <div className="study-scroll">
      <section className="study-page flashcards-shell" aria-labelledby="flashcardsTitle">
        <button type="button" className="study-back" onClick={() => navigate('learn')}><Icon name="left" size={16} /> Back to chat</button>
        <header className="study-head"><div><span className="study-kicker">Study tools</span><h1 id="flashcardsTitle">Flashcards</h1><p>Active recall</p></div></header>
        <SourcePicker compact {...picker} disabled={!ready || generation.busy} />
        <form className="study-row card-generator" onSubmit={event => { event.preventDefault(); if (ready) void generateFlashcards(generation.topic, scope); }}>
          <input name="topic" aria-label="Flashcard topic" placeholder="Topic or question to turn into flashcards" maxLength={4000} value={generation.topic} required disabled={!ready || generation.busy} onChange={event => setFlashcardTopic(event.target.value)} />
          <button className="action primary" type="submit" disabled={!ready || generation.busy}>{generation.busy ? 'Generating…' : 'Generate 10+ cards'}</button>
        </form>
        {generation.error ? <p role="alert" className="study-error">{generation.error}</p> : generation.notice && <p role="status" className="sn-hint">{generation.notice}</p>}
        {error && <div className="study-row"><p role="alert" className="study-error">{error}</p><button className="action secondary" type="button" disabled={!ready || loading} onClick={() => void load()}>Try again</button></div>}
        <section className="study-review" aria-label="Flashcard review">
          {cards.length > 0 && <div className="study-row study-modes" role="group" aria-label="Review mode">
            {modes.map(([id, label]) => <button type="button" className="action secondary" aria-pressed={mode === id} disabled={working} key={id} onClick={() => changeMode(id)}>{label} ({id === 'all' ? cards.length : id === 'due' ? due : newCount})</button>)}
          </div>}
          {loading ? <p className="sn-hint" role="status">Loading flashcards…</p> : !error || cards.length > 0 ? (
            <>
              {deck.length > 0 && <div className="card-progress"><span>{reviewedCount} of {deck.length} reviewed</span><span>{due} due today</span><progress aria-label="Cards reviewed" max={deck.length} value={reviewedCount} /></div>}
              {done ? (
                <section className="sn-panel deck-done">
                  <div><h2>Deck reviewed</h2><p>{due ? `${due} card${due === 1 ? ' is' : 's are'} still due today.` : 'Nothing else is due today.'}</p></div>
                  <dl className="deck-tally">{ratings.map(rating => <div key={rating}><dt>{rating}</dt><dd>{deck.filter(item => reviewed[item.id] === rating).length}</dd></div>)}</dl>
                  <button className="action primary" type="button" onClick={restart}><Icon name="card" size={17} /> Go through again</button>
                </section>
              ) : card ? (
                <>
                  <button ref={cardRef} className={`study-recall${revealed ? ' is-revealed' : ''}`} type="button" aria-label={revealed ? 'Show question' : 'Reveal answer'} aria-describedby="activeCardText" aria-pressed={revealed} onClick={reveal}>
                    <span className="recall-top"><span>{revealed ? 'Answer' : 'Question'}</span><span>{card.tag} · {activeIndex + 1} of {deck.length}</span></span>
                    <strong id="activeCardText" key={String(revealed)} aria-live="polite">{revealed ? card.answer : card.question}</strong>
                    <small>{revealed ? 'How well did you know it?' : 'Think of the answer, then turn the card'}</small>
                  </button>
                  {revealed ? <div className="study-row card-ratings" role="group" aria-label="Rate your recall">
                    {ratings.map((rating, position) => <button type="button" key={rating} className="action secondary" disabled={disabled} onClick={() => rate(rating)}>{rating}<kbd aria-hidden="true">{position + 1}</kbd></button>)}
                  </div> : <button className="action primary" type="button" disabled={disabled} onClick={() => { reveal(); cardRef.current?.focus(); }}>Show answer <kbd aria-hidden="true">Space</kbd></button>}
                  <div className="study-row sn-hint"><span>{dueLabel(card, now)}</span>{card.reps > 0 && <span>Reviewed {card.reps} time{card.reps === 1 ? '' : 's'}</span>}</div>
                  <div className="study-row card-navigation">
                    <button className="action secondary" type="button" disabled={disabled} onClick={() => move(-1)}><Icon name="left" size={16} /> Previous</button>
                    <button className="action secondary" type="button" disabled={disabled} onClick={deleteCard}><Icon name="trash" size={16} /> Delete card</button>
                    <button className="action primary" type="button" disabled={disabled} onClick={() => move(1)}>Next <Icon name="right" size={16} /></button>
                  </div>
                </>
              ) : (
                <section className="sn-panel">
                  <h2>{mode === 'new' ? 'No new flashcards' : mode === 'due' ? 'Nothing is due today' : 'No flashcards yet'}</h2>
                  <p className="sn-hint">{mode === 'all' ? 'Generate a deck from a topic above, or write your first card below.' : 'Choose All cards to review the rest of your deck.'}</p>
                </section>
              )}
            </>
          ) : null}
        </section>
        <section className="sn-panel" aria-labelledby="addCardTitle">
          <h2 id="addCardTitle">Add a card</h2>
          <form className="sn-form" onSubmit={addCard}>
            <label className="sn-field">Question<textarea name="question" maxLength={10000} required value={draft.question} onChange={event => changeDraft('question', event.target.value)} /></label>
            <label className="sn-field">Answer<textarea name="answer" maxLength={10000} required value={draft.answer} onChange={event => changeDraft('answer', event.target.value)} /></label>
            <label className="sn-field">Tag<input name="tag" maxLength={200} required value={draft.tag} onChange={event => changeDraft('tag', event.target.value)} /></label>
            <button className="action primary" type="submit" disabled={disabled}>Save card</button>
          </form>
        </section>
        <details className="sn-panel card-tools">
          <summary>Import or export deck</summary>
          <form className="sn-form" onSubmit={importDeck}>
            <label className="sn-field">Paste cards (CSV, TSV or JSON)<textarea name="cards" maxLength={200000} placeholder={'Question, Answer, Tag\nWhy is the sky blue?, Rayleigh scattering, Physics'} value={importText} onChange={event => { importDraft = event.target.value; setImportText(importDraft); }} /></label>
            <div className="study-row">
              <button className="action secondary" type="submit" disabled={disabled}>Import cards</button>
              <button className="action secondary" type="button" disabled={!cards.length} onClick={exportDeck}>Export CSV</button>
              <a ref={exportRef} download="pagelm-flashcards.csv" hidden />
            </div>
            <small className="sn-hint">Each row needs a question and answer; tag defaults to Imported. Up to 500 cards per import.</small>
          </form>
        </details>
      </section>
    </div>
  );
}
