'use client';

import SourcePicker from '../../_components/SourcePicker';
import { useSourceScope } from '../../_components/useSourceScope';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon } from '../../_components/Icon';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { parse_cloze } from '../../../../modules/study/flashcards-cloze';
import { cardsCsv, clozeAnswer, dueLabel, importCards, isCloze, ratings, readRatings, retentionLabel, saveRatings, type Card, type CardType, type DraftCard, type Occlusion, type OcclusionRegion, type Rating } from './flashcard-data';
import { flashcardJob, generateFlashcards, prepareFlashcardTopic, resumeFlashcardJob, setFlashcardTopic } from './flashcard-job';
import { CardSwap, PagePeelCorner } from '@/components/pagelm/card-swap';
import './flashcards-card-swap.css';
import { StudyGlyph } from '../_studio/tool-glyphs';
import { Loader } from '../_studio/loader';
import { Progress } from '../_studio/shadcn/ui/progress';
import { Skeleton } from '../_studio/shadcn/ui/skeleton';

const emptyDraft: DraftCard = { question: '', answer: '', tag: '' };
const emptyDeck: Card[] = [];
const modes = [['all', 'All cards'], ['due', 'Due'], ['new', 'New']] as const;
type Mode = typeof modes[number][0];
type DeckViewMode = 'browse' | 'focus';
const cardTypes: [CardType, string][] = [['basic', 'Basic'], ['cloze', 'Cloze'], ['occlusion', 'Image occlusion']];
let deckDraft: DraftCard = emptyDraft;
let importDraft = '';
let savedMode: Mode = 'all';
let savedViewMode: DeckViewMode = 'browse';
let savedCardType: CardType = 'basic';
const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

export default function FlashcardsPage() {
  const { navigate, toast, ready, dialog, prefs, lite } = useWorkspace();
  const reducedMotion = !prefs.motion || prefs.performance === 'lite';
  const { scope, picker } = useSourceScope();
  const generation = useSyncExternalStore(flashcardJob.subscribe, flashcardJob.getSnapshot, flashcardJob.getServerSnapshot);
  const [cards, setCards] = useState(emptyDeck);
  const [reviewed, setReviewed] = useState<Record<string, Rating>>({});
  const [mode, setMode] = useState(savedMode);
  const [viewMode, setViewMode] = useState<DeckViewMode>(savedViewMode);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [focusIndex, setFocusIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(deckDraft);
  const [cardType, setCardType] = useState<CardType>(savedCardType);
  const [occlusionImage, setOcclusionImage] = useState('');
  const [occlusionRegions, setOcclusionRegions] = useState<OcclusionRegion[]>([]);
  const [previewRegion, setPreviewRegion] = useState<OcclusionRegion | null>(null);
  const [importText, setImportText] = useState(importDraft);
  const [exporting, setExporting] = useState('');
  const lock = useRef(false);
  const request = useRef<AbortController | null>(null);
  const generationRevision = useRef(generation.revision);
  const exportRef = useRef<HTMLAnchorElement>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const ocrStageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number } | null>(null);
  const now = Date.now();
  const due = cards.filter(card => card.due === null || card.due <= now).length;
  const newCount = cards.filter(card => card.due === null).length;
  const deck = mode === 'all' ? cards : cards.filter(card => mode === 'new' ? card.due === null : card.due === null || card.due <= now);
  // Only cards explicitly graded via FSRS leave the active pass. Swiping/browsing never silently grades a card.
  const remaining = deck.filter(item => !Object.hasOwn(reviewed, item.id));
  const safeFocusIndex = remaining.length ? ((focusIndex % remaining.length) + remaining.length) % remaining.length : 0;
  const card = viewMode === 'browse'
    ? (remaining.find(item => item.id === activeCardId) ?? remaining[0])
    : remaining[safeFocusIndex];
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
      setCards(flashcards.slice().sort((a, b) => (a.due ?? 0) - (b.due ?? 0)).map(item => ({ ...item, type: item.type || 'basic' })));
      if (reset) {
        setActiveCardId(null);
        setFocusIndex(0);
      }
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

  const handleSwapActive = useCallback((nextCard: Card) => {
    setActiveCardId(prev => {
      if (prev !== nextCard.id) setRevealed(false);
      return nextCard.id;
    });
  }, []);

  function prevFocusCard() {
    if (disabled || lock.current || remaining.length <= 1) return;
    setFocusIndex(idx => (idx - 1 + remaining.length) % remaining.length);
    setRevealed(false);
  }

  function nextFocusCard() {
    if (disabled || lock.current || remaining.length <= 1) return;
    setFocusIndex(idx => (idx + 1) % remaining.length);
    setRevealed(false);
  }

  function reveal() {
    if (!disabled && !lock.current && card) setRevealed(value => !value);
  }

  function changeMode(next: Mode) {
    savedMode = next; setMode(next);
    setActiveCardId(null);
    setFocusIndex(0);
    setRevealed(false);
  }

  function changeViewMode(next: DeckViewMode) {
    savedViewMode = next;
    setViewMode(next);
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
    const target = card;
    void mutate(async () => {
      const response = await fetch(`/flashcards/${encodeURIComponent(target.id)}/review`, json({ rating: rating.toLowerCase() }));
      if (!response.ok) throw new Error('review failed');
      const { review } = await response.json();
      if (!review || !Number.isFinite(review.due) || !Number.isInteger(review.reps)) throw new Error('invalid review');
      updateRatings({ ...reviewed, [target.id]: rating });
      setCards(previous => previous.map(item => item.id === target.id ? {
        ...item, due: review.due, reps: review.reps, interval_days: review.interval_days, stability: review.stability,
        difficulty: review.difficulty, state: review.state, lapses: review.lapses, retrievability: review.retrievability
      } : item));
      setRevealed(false);
      cardRef.current?.focus();
      void fetch('/learning/events', json({ kind: 'flashcard', topic: target.tag || 'General', score: ['Good', 'Easy'].includes(rating) ? 1 : 0, total: 1, detail: `Reviewed card · ${rating} · FSRS ${review.state || 'review'} · retention ${Math.round((review.retrievability ?? 0) * 100)}%` })).catch(() => {});
    }, 'Could not save the review. Try again.');
  }

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.repeat || dialog || !card || done || disabled || lock.current) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"]')) return;
      if (viewMode === 'focus' && event.key === 'ArrowLeft') {
        event.preventDefault(); prevFocusCard();
      } else if (viewMode === 'focus' && event.key === 'ArrowRight') {
        event.preventDefault(); nextFocusCard();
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

  function resetComposer() {
    deckDraft = emptyDraft;
    setDraft(emptyDraft);
    setOcclusionImage('');
    setOcclusionRegions([]);
    setPreviewRegion(null);
  }

  function addCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = draft.question.trim(), answer = draft.answer.trim(), tag = draft.tag.trim();
    if (!tag) return;
    let payload: Record<string, unknown>;
    if (cardType === 'basic') {
      if (!question || !answer) return;
      payload = { question, answer, tag };
    } else if (cardType === 'cloze') {
      if (!question || !isCloze(question)) { toast('Add at least one cloze deletion like {{c1::answer::hint}}.'); return; }
      payload = { type: 'cloze', question, answer: answer || clozeAnswer(question), tag };
    } else {
      if (!answer) { toast('Add an answer label for the masked region.'); return; }
      if (!occlusionImage || !occlusionRegions.length) { toast('Add a diagram and draw at least one mask.'); return; }
      payload = { type: 'occlusion', question: question || 'Identify the masked region', answer, tag, occlusion: { image: occlusionImage, regions: occlusionRegions } };
    }
    void mutate(async () => {
      const response = await fetch('/flashcards', json(payload));
      if (!response.ok) throw new Error('save failed');
      if (deckDraft === draft) resetComposer();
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
      await load(true);
    }, 'Could not import the cards. Check the format and try again.');
  }

  function importAnkiFile(file: File | undefined) {
    if (!file || disabled || lock.current) return;
    if (file.size > 24 * 1024 * 1024) { toast('Choose a deck file smaller than 24 MB.'); return; }
    void mutate(async () => {
      const form = new FormData();
      form.append('file', file);
      form.append('deck', file.name.replace(/\.(apkg|txt|tsv|json|csv)$/i, '').slice(0, 120) || 'Anki import');
      const response = await fetch('/flashcards/import-anki', { method: 'POST', body: form });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(payload?.error || 'import failed');
      }
      const data = await response.json();
      toast(`Imported ${Number(data.imported) || 0} card${Number(data.imported) === 1 ? '' : 's'} from ${data.format === 'apkg' ? 'Anki package' : 'Anki deck'}.`);
      await load(true);
    }, 'Could not import that Anki deck. Check the file and try again.');
  }

  function exportDeck() {
    const url = URL.createObjectURL(new Blob([cardsCsv(cards)], { type: 'text/csv;charset=utf-8' }));
    if (exportRef.current) { exportRef.current.href = url; exportRef.current.click(); }
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function downloadExport(format: 'anki' | 'apkg' | 'json') {
    if (!cards.length || exporting) return;
    setExporting(format);
    try {
      const response = await fetch(`/flashcards/export?format=${format}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('export failed');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = format === 'apkg' ? 'pagelm-flashcards.apkg' : format === 'json' ? 'pagelm-flashcards.json' : 'pagelm-flashcards-anki.txt';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(format === 'apkg' ? 'Exported Anki package.' : format === 'json' ? 'Exported JSON deck.' : 'Exported Anki text deck.');
    } catch { toast('Could not export the deck. Try again.'); } finally { setExporting(''); }
  }

  function changeDraft(name: keyof DraftCard, value: string) {
    deckDraft = { ...deckDraft, [name]: value };
    setDraft(deckDraft);
  }

  function changeCardType(next: CardType) {
    savedCardType = next;
    setCardType(next);
  }

  function pickImage(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) { toast('Use a PNG, JPEG, WebP or GIF image.'); return; }
    if (file.size > 2 * 1024 * 1024) { toast('Use a diagram image smaller than 2 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        setOcclusionImage(reader.result);
        setOcclusionRegions([]);
        setPreviewRegion(null);
      } else toast('Could not read that image.');
    };
    reader.onerror = () => toast('Could not read that image.');
    reader.readAsDataURL(file);
  }

  function pointInImage(event: ReactPointerEvent<HTMLDivElement>) {
    const rect = ocrStageRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return null;
    return { x: clamp01((event.clientX - rect.left) / rect.width), y: clamp01((event.clientY - rect.top) / rect.height) };
  }

  function startMask(event: ReactPointerEvent<HTMLDivElement>) {
    if (disabled || !occlusionImage) return;
    const point = pointInImage(event);
    if (!point) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startX: point.x, startY: point.y };
    setPreviewRegion({ x: point.x, y: point.y, w: 0, h: 0 });
  }

  function moveMask(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const point = pointInImage(event);
    if (!point) return;
    event.preventDefault();
    const x = Math.min(drag.startX, point.x), y = Math.min(drag.startY, point.y);
    setPreviewRegion({ x, y, w: Math.abs(point.x - drag.startX), h: Math.abs(point.y - drag.startY) });
  }

  function endMask(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const point = pointInImage(event) || { x: drag.startX, y: drag.startY };
    const x = Math.min(drag.startX, point.x), y = Math.min(drag.startY, point.y);
    const w = Math.abs(point.x - drag.startX), h = Math.abs(point.y - drag.startY);
    setPreviewRegion(null);
    if (w < 0.015 || h < 0.015) return;
    setOcclusionRegions(previous => previous.length >= 24 ? previous : [...previous, { x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000, w: Math.round(w * 10000) / 10000, h: Math.round(h * 10000) / 10000 }]);
  }

  function removeRegion(indexToRemove: number) {
    setOcclusionRegions(previous => previous.filter((_, position) => position !== indexToRemove));
  }

  const clozePreview = cardType === 'cloze' ? clozeAnswer(draft.question) : '';

  return (
    <div className="study-scroll">
      <style>{`
        .flashcards-shell .card-type-switch { display: flex; flex-wrap: wrap; gap: 6px; }
        .flashcards-shell .card-type-switch .action { min-height: 34px; padding: 6px 11px; font-size: .78rem; }
        .flashcards-shell .recall-body { align-self: center; display: grid; justify-items: center; gap: 8px; font-size: clamp(1.05rem, 3.4cqi, 1.6rem); line-height: 1.35; white-space: pre-wrap; }
        .flashcards-shell .cloze-blank { padding: 1px 8px; border: 1px dashed #5c6484; border-radius: 7px; background: #141826; color: #b9c4ec; font-weight: 600; }
        .flashcards-shell .cloze-answer { padding: 1px 7px; border-bottom: 2px solid #7dddba; border-radius: 5px; background: #10231d; color: #d5f6ea; font-weight: 650; }
        .flashcards-shell .occlusion-stage { position: relative; display: inline-block; max-width: 100%; overflow: hidden; border: 1px solid var(--study-border); border-radius: 10px; line-height: 0; }
        .flashcards-shell .occlusion-stage img { display: block; max-width: 100%; max-height: 42vh; height: auto; width: auto; user-select: none; pointer-events: none; }
        .flashcards-shell .occlusion-mask { position: absolute; background: #07090b; box-shadow: 0 0 0 2px #5e6b92 inset; pointer-events: none; }
        .flashcards-shell .occlusion-prompt { color: var(--study-muted); font-size: .8rem; }
        .flashcards-shell .occlusion-answer { margin: 0; color: #d5f6ea; font-weight: 600; }
        .flashcards-shell .mask-editor { position: relative; display: inline-block; max-width: 100%; overflow: hidden; border: 1px solid var(--study-border); border-radius: 10px; line-height: 0; cursor: crosshair; touch-action: none; }
        .flashcards-shell .mask-editor img { display: block; max-width: 100%; max-height: 320px; height: auto; width: auto; pointer-events: none; user-select: none; }
        .flashcards-shell .mask-region { position: absolute; background: #050608e6; box-shadow: 0 0 0 2px #8194d1 inset; pointer-events: none; }
        .flashcards-shell .mask-region.is-preview { background: #24305acc; box-shadow: 0 0 0 2px #a9baf2 inset; }
        .flashcards-shell .mask-list { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
        .flashcards-shell .mask-chip { display: inline-flex; align-items: center; gap: 5px; padding: 4px 7px; border: 1px solid var(--study-border); border-radius: 8px; color: var(--study-muted); font-size: .72rem; }
        .flashcards-shell .mask-chip button { padding: 1px 5px; border: 0; background: transparent; color: #ffc7c2; font: inherit; }
        .flashcards-shell .type-badge { padding: 2px 6px; border: 1px solid var(--study-border); border-radius: 6px; color: var(--study-muted); font-size: .65rem; text-transform: uppercase; letter-spacing: .05em; }
        .flashcards-shell .cloze-preview { padding: 8px 10px; border: 1px solid var(--study-border); border-radius: 8px; background: #0b0c11; color: #d5d9e8; font-size: .8rem; }
        .flashcards-shell .export-row { display: flex; flex-wrap: wrap; gap: 8px; }
        .flashcards-shell .anki-file-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      `}</style>
      <section className="study-page flashcards-shell" aria-labelledby="flashcardsTitle">
        <button type="button" className="study-back" onClick={() => navigate('learn')}><Icon name="left" size={16} /> Back to chat</button>
        <header className="study-head"><div><span className="study-kicker">Study tools</span><h1 id="flashcardsTitle">Flashcards</h1><p>Active recall · FSRS spaced repetition · cloze and occlusion cards</p></div></header>
        <SourcePicker compact {...picker} disabled={!ready || generation.busy} />
        <form className="study-row card-generator" onSubmit={event => { event.preventDefault(); if (ready) void generateFlashcards(generation.topic, scope); }}>
          <input name="topic" aria-label="Flashcard topic" placeholder="Topic or question to turn into flashcards" maxLength={4000} value={generation.topic} required disabled={!ready || generation.busy} onChange={event => setFlashcardTopic(event.target.value)} />
          <button className="action primary" type="submit" disabled={!ready || generation.busy}>{generation.busy ? 'Generating…' : 'Generate 10+ cards'}</button>
        </form>
        {generation.error ? <p role="alert" className="study-error">{generation.error}</p> : generation.notice && <p role="status" className="sn-hint">{generation.notice}</p>}
        {error && <div className="study-row"><p role="alert" className="study-error">{error}</p><button className="action secondary" type="button" disabled={!ready || loading} onClick={() => void load()}>Try again</button></div>}
        <section className="study-review" aria-label="Flashcard review">
          {cards.length > 0 && (
            <div className="fc-toolbar-split">
              <div className="study-row study-modes" role="group" aria-label="Review mode">
                {modes.map(([id, label]) => <button type="button" className="action secondary" aria-pressed={mode === id} disabled={working} key={id} onClick={() => changeMode(id)}>{label} ({id === 'all' ? cards.length : id === 'due' ? due : newCount})</button>)}
              </div>
              <div className="fc-view-toggle" role="group" aria-label="Deck presentation">
                <button type="button" className="fc-view-btn" aria-pressed={viewMode === 'browse'} onClick={() => changeViewMode('browse')}>Browse stack</button>
                <button type="button" className="fc-view-btn" aria-pressed={viewMode === 'focus'} onClick={() => changeViewMode('focus')}>Focus card</button>
              </div>
            </div>
          )}
          {loading ? <div className="fc-loading" role="status">
              <p className="sn-hint fc-loading-line"><Loader variant="dither" size={22} label="Loading flashcards" /> Loading flashcards…</p>
              <div className="fc-loading-skeleton" aria-hidden="true"><Skeleton className="fc-skeleton-card" /><Skeleton className="fc-skeleton-row" /><Skeleton className="fc-skeleton-row is-short" /></div>
            </div> : !error || cards.length > 0 ? (
            <>
              {deck.length > 0 && <div className="card-progress"><span>{reviewedCount} of {deck.length} reviewed</span><span>{due} due today</span><Progress aria-label="Cards reviewed" value={deck.length ? (reviewedCount / deck.length) * 100 : 0} /></div>}
              {done ? (
                <section className="sn-panel deck-done">
                  <div><h2>Deck reviewed</h2><p>{due ? `${due} card${due === 1 ? ' is' : 's are'} still due today.` : 'Nothing else is due today.'}</p></div>
                  <dl className="deck-tally">{ratings.map(rating => <div key={rating}><dt>{rating}</dt><dd>{deck.filter(item => reviewed[item.id] === rating).length}</dd></div>)}</dl>
                  <button className="action primary" type="button" onClick={restart}><Icon name="card" size={17} /> Go through again</button>
                </section>
              ) : card ? (
                <>
                  {viewMode === 'browse' ? (
                    <div className="fc-stage-shell" key={`browse:${mode}`}>
                      <CardSwap
                        items={remaining}
                        variant="study"
                        auto={false}
                        reducedMotion={reducedMotion}
                        ariaLabel="Flashcards browse stack"
                        onActiveChange={handleSwapActive}
                        renderCard={(item, meta) => {
                          const show = meta.isFront && revealed;
                          const parts = item.type === 'cloze' ? parse_cloze(item.question) : [];
                          return (
                            <div className={`fc-swap-card${show ? ' is-revealed' : ''}`}>
                              {meta.isFront && (
                                <PagePeelCorner
                                  peeled={show}
                                  reducedMotion={reducedMotion}
                                  label={show ? 'Hide peeled answer' : 'Peel corner to reveal answer'}
                                  onToggle={reveal}
                                />
                              )}
                              <div className="fc-swap-top">
                                <span className={`fc-swap-badge${show ? ' is-answer' : ''}`}>
                                  {show ? 'Answer' : item.type === 'occlusion' ? 'Occlusion' : item.type === 'cloze' ? 'Cloze' : 'Question'}
                                </span>
                                <span className="fc-swap-tag">{item.tag}</span>
                              </div>
                              <div className="fc-swap-body" id={meta.isFront ? 'activeCardText' : undefined} aria-live={meta.isFront ? 'polite' : undefined}>
                                {item.type === 'occlusion' && item.occlusion ? (
                                  <>
                                    <p className="fc-swap-question">{item.question}</p>
                                    <div className="fc-swap-occ-img">
                                      <img src={item.occlusion.image} alt="Occlusion diagram" draggable={false} />
                                      {!show && item.occlusion.regions.map((region, position) => (
                                        <span
                                          key={position}
                                          className="occlusion-mask"
                                          style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.w * 100}%`, height: `${region.h * 100}%` }}
                                        />
                                      ))}
                                    </div>
                                    {show && (
                                      <div className="fc-swap-answer-box">
                                        <span className="fc-swap-answer-label">Revealed answer</span>
                                        {item.answer}
                                      </div>
                                    )}
                                  </>
                                ) : item.type === 'cloze' ? (
                                  <p className="fc-swap-question">
                                    {parts.map((part, position) => part.kind === 'text'
                                      ? <span key={position}>{part.text}</span>
                                      : <span key={position} className={show ? 'cloze-answer' : 'cloze-blank'}>{show ? part.text : part.hint ? `[${part.hint}]` : '[…]'}</span>)}
                                  </p>
                                ) : (
                                  <>
                                    <p className="fc-swap-question">{item.question}</p>
                                    {show && (
                                      <div className="fc-swap-answer-box">
                                        <span className="fc-swap-answer-label">Answer</span>
                                        {item.answer}
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>
                              <div className="fc-swap-foot">
                                <span>{meta.isFront ? (show ? 'Grade with FSRS below' : 'Peel corner or press Show answer') : `Card ${meta.indexInDeck + 1} of ${meta.total}`}</span>
                                <span>{meta.isFront ? 'Click or fling to browse' : ''}</span>
                              </div>
                            </div>
                          );
                        }}
                      />
                    </div>
                  ) : (
                    <div className="fc-deck" key={`focus:${mode}:${card.id}`}>
                      <button
                        ref={cardRef}
                        className={`study-recall${revealed ? ' is-revealed' : ''}`}
                        type="button"
                        aria-label={revealed ? 'Show question' : 'Reveal answer'}
                        aria-describedby="activeCardText"
                        aria-pressed={revealed}
                        onClick={reveal}
                      >
                        <span className="recall-top"><span>{revealed ? 'Answer' : 'Question'} · <span className="type-badge">{card.type === 'occlusion' ? 'Occlusion' : card.type === 'cloze' ? 'Cloze' : 'Basic'}</span></span><span>{card.tag} · {safeFocusIndex + 1} of {remaining.length}</span></span>
                        {card.type === 'occlusion' && card.occlusion ? (
                          <div id="activeCardText" className="recall-body" aria-live="polite">
                            <span className="occlusion-prompt">{card.question}</span>
                            <span className="occlusion-stage">
                              <img src={card.occlusion.image} alt="Occlusion diagram" />
                              {!revealed && card.occlusion.regions.map((region, position) => <span key={position} className="occlusion-mask" style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.w * 100}%`, height: `${region.h * 100}%` }} />)}
                            </span>
                            {revealed && <span className="occlusion-answer">{card.answer}</span>}
                          </div>
                        ) : card.type === 'cloze' ? (
                          <strong id="activeCardText" key={String(revealed)} aria-live="polite">
                            {parse_cloze(card.question).map((part, position) => part.kind === 'text'
                              ? <span key={position}>{part.text}</span>
                              : <span key={position} className={revealed ? 'cloze-answer' : 'cloze-blank'}>{revealed ? part.text : part.hint ? `[${part.hint}]` : '[…]'}</span>)}
                          </strong>
                        ) : (
                          <strong id="activeCardText" key={String(revealed)} aria-live="polite">{revealed ? card.answer : card.question}</strong>
                        )}
                        <small>{revealed ? 'How well did you know it?' : card.type === 'occlusion' ? 'Picture what sits under each mask, then turn the card' : 'Think of the answer, then turn the card'}</small>
                      </button>
                    </div>
                  )}

                  <div className="fc-explicit-controls">
                    <div className="fc-reveal-bar">
                      <button
                        ref={viewMode === 'browse' ? cardRef : undefined}
                        className="action primary"
                        type="button"
                        disabled={disabled}
                        aria-pressed={revealed}
                        onClick={reveal}
                      >
                        {revealed ? 'Hide answer' : 'Show answer'} <kbd aria-hidden="true">Space</kbd>
                      </button>
                      {viewMode === 'focus' && remaining.length > 1 && (
                        <>
                          <button className="action secondary" type="button" disabled={disabled} onClick={prevFocusCard}><Icon name="left" size={16} /> Previous</button>
                          <button className="action secondary" type="button" disabled={disabled} onClick={nextFocusCard}>Next <Icon name="right" size={16} /></button>
                        </>
                      )}
                      <button className="action secondary" type="button" disabled={disabled} onClick={deleteCard}><Icon name="trash" size={16} /> Delete card</button>
                    </div>

                    {revealed && (
                      <div className="fc-fsrs-panel" role="group" aria-label="Rate your recall with FSRS">
                        <p className="fc-fsrs-caption">Rate recall to schedule your next FSRS review (browsing cards never grades automatically):</p>
                        <div className="fc-fsrs-buttons">
                          {ratings.map((rating, position) => (
                            <button
                              type="button"
                              key={rating}
                              data-rating={rating}
                              className="fc-fsrs-btn"
                              disabled={disabled}
                              onClick={() => rate(rating)}
                            >
                              {rating}
                              <kbd aria-hidden="true">{position + 1}</kbd>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="study-row sn-hint">
                      <span>{dueLabel(card, now)}</span>
                      {retentionLabel(card) && <span>{retentionLabel(card)}</span>}
                      {card.reps > 0 && <span>Reviewed {card.reps} time{card.reps === 1 ? '' : 's'}</span>}
                    </div>
                    <p className="fc-browse-note">
                      Swiping or clicking the stack cycles cards without grading · Use Show answer (or peel the top-right corner) then pick Again / Hard / Good / Easy.
                    </p>
                  </div>
                </>
              ) : (
                <section className="sn-panel">
                  <div className="report-empty">
                    <StudyGlyph route="cards" accent="#c2b0ea" />
                    <div>
                      <h2>{mode === 'new' ? 'No new flashcards' : mode === 'due' ? 'Nothing is due today' : 'No flashcards yet'}</h2>
                      <p className="sn-hint">{mode === 'all' ? 'Generate a deck from a topic above, or write your first card below.' : 'Choose All cards to review the rest of your deck.'}</p>
                    </div>
                  </div>
                </section>
              )}
            </>
          ) : null}
        </section>
        <section className="sn-panel" aria-labelledby="addCardTitle">
          <h2 id="addCardTitle">Add a card</h2>
          <div className="study-row study-modes card-type-switch" role="group" aria-label="Card type">
            {cardTypes.map(([id, label]) => <button type="button" key={id} className="action secondary" aria-pressed={cardType === id} disabled={disabled} onClick={() => changeCardType(id)}>{label}</button>)}
          </div>
          <form className="sn-form" onSubmit={addCard}>
            {cardType === 'basic' && <>
              <label className="sn-field">Question<textarea name="question" maxLength={10000} required value={draft.question} onChange={event => changeDraft('question', event.target.value)} /></label>
              <label className="sn-field">Answer<textarea name="answer" maxLength={10000} required value={draft.answer} onChange={event => changeDraft('answer', event.target.value)} /></label>
            </>}
            {cardType === 'cloze' && <>
              <label className="sn-field">Cloze text<textarea name="question" maxLength={10000} required placeholder="The capital of {{c1::France::country}} is Paris." value={draft.question} onChange={event => changeDraft('question', event.target.value)} /></label>
              <small className="sn-hint">Wrap each answer with {'{{c1::answer::hint}}'}. Number multiple deletions c1, c2 and so on; the hint is optional.</small>
              {clozePreview && <div className="cloze-preview" aria-label="Detected cloze answers"><strong>Answers:</strong> {clozePreview}</div>}
              <label className="sn-field">Optional note / extra answer context<textarea name="answer" maxLength={10000} value={draft.answer} onChange={event => changeDraft('answer', event.target.value)} /></label>
            </>}
            {cardType === 'occlusion' && <>
              <label className="sn-field">Prompt<textarea name="question" maxLength={10000} placeholder="Name each masked structure." value={draft.question} onChange={event => changeDraft('question', event.target.value)} /></label>
              <label className="sn-field">Answer labels<textarea name="answer" maxLength={10000} required placeholder="Left ventricle, right atrium, aorta" value={draft.answer} onChange={event => changeDraft('answer', event.target.value)} /></label>
              <div className="sn-field">
                <span>Diagram image</span>
                <div className="anki-file-row">
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={disabled} aria-label="Upload diagram image" onChange={event => { pickImage(event.target.files?.[0]); event.currentTarget.value = ''; }} />
                  {occlusionImage && <button type="button" className="action secondary" disabled={disabled} onClick={() => { setOcclusionImage(''); setOcclusionRegions([]); setPreviewRegion(null); }}>Remove image</button>}
                </div>
                {occlusionImage ? <>
                  <div ref={ocrStageRef} className="mask-editor" role="application" aria-label="Drag on the diagram to draw a rectangular mask" onPointerDown={startMask} onPointerMove={moveMask} onPointerUp={endMask} onPointerCancel={endMask}>
                    <img src={occlusionImage} alt="Occlusion diagram preview" draggable={false} />
                    {occlusionRegions.map((region, position) => <span key={position} className="mask-region" style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.w * 100}%`, height: `${region.h * 100}%` }} />)}
                    {previewRegion && <span className="mask-region is-preview" style={{ left: `${previewRegion.x * 100}%`, top: `${previewRegion.y * 100}%`, width: `${previewRegion.w * 100}%`, height: `${previewRegion.h * 100}%` }} />}
                  </div>
                  <small className="sn-hint">Drag rectangles over the parts you want to hide. {occlusionRegions.length} of 24 masks placed.</small>
                  {occlusionRegions.length > 0 && <ul className="mask-list">{occlusionRegions.map((region, position) => <li key={position} className="mask-chip">Mask {position + 1} <button type="button" aria-label={`Remove mask ${position + 1}`} onClick={() => removeRegion(position)}>×</button></li>)}</ul>}
                </> : <small className="sn-hint">Upload a PNG, JPEG, WebP or GIF up to 2 MB, then drag to place masks.</small>}
              </div>
            </>}
            <label className="sn-field">Tag<input name="tag" maxLength={200} required value={draft.tag} onChange={event => changeDraft('tag', event.target.value)} /></label>
            <button className="action primary" type="submit" disabled={disabled}>Save card</button>
          </form>
        </section>
        <details className="sn-panel card-tools">
          <summary>Import or export deck</summary>
          <form className="sn-form" onSubmit={importDeck}>
            <label className="sn-field">Paste cards (CSV, TSV, Anki text or JSON)<textarea name="cards" maxLength={200000} placeholder={'#separator:tab\n#columns:front\tback\ttags\nWhy is the sky blue?\tRayleigh scattering\tPhysics'} value={importText} onChange={event => { importDraft = event.target.value; setImportText(importDraft); }} /></label>
            <div className="study-row">
              <button className="action secondary" type="submit" disabled={disabled}>Import cards</button>
              <button className="action secondary" type="button" disabled={!cards.length} onClick={exportDeck}>Export CSV</button>
              <a ref={exportRef} download="pagelm-flashcards.csv" hidden />
            </div>
            <small className="sn-hint">Each row needs a front/question and back/answer; tag defaults to Imported. Cloze rows with {'{{c1::...}}'} become cloze cards. Up to 500 cards per paste.</small>
          </form>
          <div className="sn-form">
            <div className="sn-field">
              <span>Anki deck file or package</span>
              <div className="anki-file-row">
                <input type="file" accept=".apkg,.txt,.tsv,.json,.csv" disabled={disabled} aria-label="Import Anki deck file" onChange={event => { importAnkiFile(event.target.files?.[0]); event.currentTarget.value = ''; }} />
              </div>
              <small className="sn-hint">Import a tab-separated Anki text export, a JSON deck, or a packaged .apkg collection (up to 1,000 cards). Cloze markup and tags are preserved.</small>
            </div>
            <div className="export-row">
              <button className="action secondary" type="button" disabled={!cards.length || !!exporting} onClick={() => void downloadExport('anki')}>{exporting === 'anki' ? 'Exporting…' : 'Export Anki text'}</button>
              <button className="action secondary" type="button" disabled={!cards.length || !!exporting} onClick={() => void downloadExport('apkg')}>{exporting === 'apkg' ? 'Exporting…' : 'Export .apkg'}</button>
              <button className="action secondary" type="button" disabled={!cards.length || !!exporting} onClick={() => void downloadExport('json')}>{exporting === 'json' ? 'Exporting…' : 'Export JSON'}</button>
            </div>
          </div>
        </details>
      </section>
    </div>
  );
}
