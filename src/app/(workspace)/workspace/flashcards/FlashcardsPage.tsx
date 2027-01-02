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
import { Loader } from '../_studio/loader';
import { Skeleton } from '../_studio/shadcn/ui/skeleton';
import { Field, Notice, Toolbar } from '@/components/pagelm/page-kit';
import { Button } from '../../_components/ui-kit/components/motion/button/base';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../_components/ui-kit/components/motion/tabs';
import { RadioGroup, RadioGroupItem } from '../../_components/ui-kit/components/motion/radio';
import { StudyEmpty, StudyTool } from '../_study-tool/StudyTool';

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
    <StudyTool title="Flashcards" backLabel="Back to chat" back={() => navigate('learn')} className="fc-page">
      <div className="fc-worktop">
      <section className="fc-review" aria-label="Flashcard review">
        <header className="fc-review-head">
          <div>
            <h2>Review deck</h2>
            <p>{deck.length ? `${reviewedCount} of ${deck.length} reviewed · ${due} due today` : 'Reveal each answer, then rate your recall.'}</p>
          </div>
          {cards.length > 0 && <RadioGroup orientation="horizontal" aria-label="Deck presentation" value={viewMode} onValueChange={value => changeViewMode(value as DeckViewMode)} className="fc-presentation">
            <RadioGroupItem value="browse" label="Browse stack" />
            <RadioGroupItem value="focus" label="Focus card" />
          </RadioGroup>}
        </header>
        {error && (
          <Toolbar>
            <Notice tone="error">{error}</Notice>
            <button className="pl-btn" type="button" disabled={!ready || loading} onClick={() => void load()}>Try again</button>
          </Toolbar>
        )}
        {cards.length > 0 && (
          <RadioGroup orientation="horizontal" aria-label="Review mode" value={mode} onValueChange={value => changeMode(value as Mode)} className="fc-scope">
            {modes.map(([id, label]) => <RadioGroupItem key={id} value={id} label={`${label} (${id === 'all' ? cards.length : id === 'due' ? due : newCount})`} disabled={working} />)}
          </RadioGroup>
        )}

        {loading ? (
          <div className="fc-loading" role="status">
            <p className="pl-hint fc-loading-line"><Loader variant="dither" size={22} label="Loading flashcards" /> Loading flashcards…</p>
            <div className="fc-loading-skeleton" aria-hidden="true"><Skeleton className="fc-skeleton-card" /><Skeleton className="fc-skeleton-row" /><Skeleton className="fc-skeleton-row is-short" /></div>
          </div>
        ) : !error || cards.length > 0 ? (
          <>
            {done ? (
              <div className="fc-done">
                <div>
                  <h2>Deck reviewed</h2>
                  <p className="pl-hint">{due ? `${due} card${due === 1 ? ' is' : 's are'} still due today.` : 'Nothing else is due today.'}</p>
                </div>
                <dl className="fc-tally">
                  {ratings.map(rating => (
                    <div key={rating}><dt>{rating}</dt><dd className="am-tabular">{deck.filter(item => reviewed[item.id] === rating).length}</dd></div>
                  ))}
                </dl>
                <button className="pl-btn pl-btn--solid" type="button" onClick={restart}><Icon name="card" size={16} /> Go through again</button>
              </div>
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
                      className={`study-recall fc-recall${revealed ? ' is-revealed' : ''}`}
                      type="button"
                      aria-label={revealed ? 'Show question' : 'Reveal answer'}
                      aria-describedby="activeCardText"
                      aria-pressed={revealed}
                      onClick={reveal}
                    >
                      <span className="recall-top">
                        <span>{revealed ? 'Answer' : 'Question'} · <span className="fc-type-badge">{card.type === 'occlusion' ? 'Occlusion' : card.type === 'cloze' ? 'Cloze' : 'Basic'}</span></span>
                        <span>{card.tag} · {safeFocusIndex + 1} of {remaining.length}</span>
                      </span>
                      {card.type === 'occlusion' && card.occlusion ? (
                        <div id="activeCardText" className="recall-body" aria-live="polite">
                          <span className="fc-occlusion-prompt">{card.question}</span>
                          <span className="fc-occlusion-stage">
                            <img src={card.occlusion.image} alt="Occlusion diagram" />
                            {!revealed && card.occlusion.regions.map((region, position) => <span key={position} className="occlusion-mask" style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.w * 100}%`, height: `${region.h * 100}%` }} />)}
                          </span>
                          {revealed && <span className="fc-occlusion-answer">{card.answer}</span>}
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

                <div className="fc-controls">
                  <Toolbar>
                    <Button
                      ref={viewMode === 'browse' ? cardRef : undefined}
                      className="study-button"
                      data-primary
                      type="button"
                      disabled={disabled}
                      aria-pressed={revealed}
                      onClick={reveal}
                    >
                      {revealed ? 'Hide answer' : 'Show answer'} <kbd aria-hidden="true">Space</kbd>
                    </Button>
                    {viewMode === 'focus' && remaining.length > 1 && (
                      <>
                        <button className="pl-btn" type="button" disabled={disabled} onClick={prevFocusCard}><Icon name="left" size={15} /> Previous</button>
                        <button className="pl-btn" type="button" disabled={disabled} onClick={nextFocusCard}>Next <Icon name="right" size={15} /></button>
                      </>
                    )}
                    <button className="pl-btn pl-btn--danger" type="button" disabled={disabled} onClick={deleteCard}><Icon name="trash" size={15} /> Delete card</button>
                  </Toolbar>

                  {revealed && (
                    <div className="fc-fsrs" role="group" aria-label="Rate your recall with FSRS">
                      <p className="pl-hint">Rate recall to schedule your next FSRS review (browsing cards never grades automatically):</p>
                      <div className="fc-fsrs__buttons">
                        {ratings.map((rating, position) => (
                          <Button
                            type="button"
                            key={rating}
                            data-rating={rating}
                            className="study-button fc-fsrs__btn"
                            disabled={disabled}
                            onClick={() => rate(rating)}
                          >
                            {rating}
                            <kbd aria-hidden="true">{position + 1}</kbd>
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="fc-meta">
                    <span>{dueLabel(card, now)}</span>
                    {retentionLabel(card) && <span>{retentionLabel(card)}</span>}
                    {card.reps > 0 && <span>Reviewed {card.reps} time{card.reps === 1 ? '' : 's'}</span>}
                  </div>
                  <p className="pl-hint">
                    Swiping or clicking the stack cycles cards without grading · Use Show answer (or peel the top-right corner) then pick Again / Hard / Good / Easy.
                  </p>
                </div>
              </>
            ) : (
              <StudyEmpty icon="card" title={mode === 'new' ? 'No new flashcards' : mode === 'due' ? 'Nothing is due today' : 'No flashcards yet'}>
                {mode === 'all' ? 'Generate a deck from a topic, write a card, or import an existing deck.' : 'Choose All cards to review the rest of your deck.'}
              </StudyEmpty>
            )}
          </>
        ) : null}
      </section>
      <aside className="fc-tools" aria-labelledby="deck-tools">
        <h2 id="deck-tools">Deck tools</h2>
        <Tabs defaultValue="generate" variant="underline">
          <TabsList aria-label="Deck tools">
            <TabsTrigger value="generate">Generate</TabsTrigger>
            <TabsTrigger value="write">Write a card</TabsTrigger>
            <TabsTrigger value="import">Import / export</TabsTrigger>
          </TabsList>
          <TabsContent value="generate" className="fc-tools-panel">
            <form className="fc-form" onSubmit={event => { event.preventDefault(); if (ready) void generateFlashcards(generation.topic, scope); }}>
              <Field label="Flashcard topic"><input className="study-field" name="topic" placeholder="e.g. The citric acid cycle" maxLength={4000} value={generation.topic} required disabled={!ready || generation.busy} onChange={event => setFlashcardTopic(event.target.value)} /></Field>
              <SourcePicker compact {...picker} disabled={!ready || generation.busy} />
              <Button className="study-button" data-primary type="submit" disabled={!ready || generation.busy}>{generation.busy ? 'Generating…' : 'Generate 10+ cards'}</Button>
            </form>
            {generation.error ? <Notice tone="error">{generation.error}</Notice> : generation.notice && <Notice tone="info">{generation.notice}</Notice>}
          </TabsContent>
          <TabsContent value="write" className="fc-tools-panel">
        <div className="fc-modes" role="group" aria-label="Card type">
          {cardTypes.map(([id, label]) => (
            <button type="button" key={id} className="fc-mode" aria-pressed={cardType === id} disabled={disabled} onClick={() => changeCardType(id)}>{label}</button>
          ))}
        </div>
        <form className="fc-card-form" onSubmit={addCard}>
          {cardType === 'basic' && <>
            <Field label="Question"><textarea name="question" maxLength={10000} required value={draft.question} onChange={event => changeDraft('question', event.target.value)} /></Field>
            <Field label="Answer"><textarea name="answer" maxLength={10000} required value={draft.answer} onChange={event => changeDraft('answer', event.target.value)} /></Field>
          </>}
          {cardType === 'cloze' && <>
            <Field label="Cloze text"><textarea name="question" maxLength={10000} required placeholder="The capital of {{c1::France::country}} is Paris." value={draft.question} onChange={event => changeDraft('question', event.target.value)} /></Field>
            <small className="pl-hint">Wrap each answer with {'{{c1::answer::hint}}'}. Number multiple deletions c1, c2 and so on; the hint is optional.</small>
            {clozePreview && <div className="fc-cloze-preview" aria-label="Detected cloze answers"><strong>Answers:</strong> {clozePreview}</div>}
            <Field label="Optional note / extra answer context"><textarea name="answer" maxLength={10000} value={draft.answer} onChange={event => changeDraft('answer', event.target.value)} /></Field>
          </>}
          {cardType === 'occlusion' && <>
            <Field label="Prompt"><textarea name="question" maxLength={10000} placeholder="Name each masked structure." value={draft.question} onChange={event => changeDraft('question', event.target.value)} /></Field>
            <Field label="Answer labels"><textarea name="answer" maxLength={10000} required placeholder="Left ventricle, right atrium, aorta" value={draft.answer} onChange={event => changeDraft('answer', event.target.value)} /></Field>
            <div className="pl-field">
              <span className="pl-field__label">Diagram image</span>
              <div className="fc-file-row">
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={disabled} aria-label="Upload diagram image" onChange={event => { pickImage(event.target.files?.[0]); event.currentTarget.value = ''; }} />
                {occlusionImage && <button type="button" className="pl-btn pl-btn--sm" disabled={disabled} onClick={() => { setOcclusionImage(''); setOcclusionRegions([]); setPreviewRegion(null); }}>Remove image</button>}
              </div>
              {occlusionImage ? <>
                <div ref={ocrStageRef} className="fc-mask-editor" role="application" aria-label="Drag on the diagram to draw a rectangular mask" onPointerDown={startMask} onPointerMove={moveMask} onPointerUp={endMask} onPointerCancel={endMask}>
                  <img src={occlusionImage} alt="Occlusion diagram preview" draggable={false} />
                  {occlusionRegions.map((region, position) => <span key={position} className="fc-mask-region" style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.w * 100}%`, height: `${region.h * 100}%` }} />)}
                  {previewRegion && <span className="fc-mask-region is-preview" style={{ left: `${previewRegion.x * 100}%`, top: `${previewRegion.y * 100}%`, width: `${previewRegion.w * 100}%`, height: `${previewRegion.h * 100}%` }} />}
                </div>
                <small className="pl-hint">Drag rectangles over the parts you want to hide. {occlusionRegions.length} of 24 masks placed.</small>
                {occlusionRegions.length > 0 && <ul className="fc-mask-list">{occlusionRegions.map((region, position) => <li key={position} className="fc-mask-chip">Mask {position + 1} <button type="button" aria-label={`Remove mask ${position + 1}`} onClick={() => removeRegion(position)}>×</button></li>)}</ul>}
              </> : <small className="pl-hint">Upload a PNG, JPEG, WebP or GIF up to 2 MB, then drag to place masks.</small>}
            </div>
          </>}
          <Field label="Tag"><input name="tag" maxLength={200} required value={draft.tag} onChange={event => changeDraft('tag', event.target.value)} /></Field>
          <Toolbar>
            <button className="pl-btn pl-btn--solid" type="submit" disabled={disabled}>Save card</button>
          </Toolbar>
        </form>
          </TabsContent>
          <TabsContent value="import" className="fc-tools-panel fc-import">
          <form className="fc-card-form" onSubmit={importDeck}>
            <Field label="Paste cards (CSV, TSV, Anki text or JSON)">
              <textarea name="cards" maxLength={200000} placeholder={'#separator:tab\n#columns:front\tback\ttags\nWhy is the sky blue?\tRayleigh scattering\tPhysics'} value={importText} onChange={event => { importDraft = event.target.value; setImportText(importDraft); }} />
            </Field>
            <Toolbar>
              <button className="pl-btn" type="submit" disabled={disabled}>Import cards</button>
              <button className="pl-btn" type="button" disabled={!cards.length} onClick={exportDeck}>Export CSV</button>
              <a ref={exportRef} download="pagelm-flashcards.csv" hidden />
            </Toolbar>
            <small className="pl-hint">Each row needs a front/question and back/answer; tag defaults to Imported. Cloze rows with {'{{c1::...}}'} become cloze cards. Up to 500 cards per paste.</small>
          </form>
          <div className="fc-card-form">
            <div className="pl-field">
              <span className="pl-field__label">Anki deck file or package</span>
              <div className="fc-file-row">
                <input type="file" accept=".apkg,.txt,.tsv,.json,.csv" disabled={disabled} aria-label="Import Anki deck file" onChange={event => { importAnkiFile(event.target.files?.[0]); event.currentTarget.value = ''; }} />
              </div>
              <small className="pl-hint">Import a tab-separated Anki text export, a JSON deck, or a packaged .apkg collection (up to 1,000 cards). Cloze markup and tags are preserved.</small>
            </div>
            <Toolbar>
              <button className="pl-btn" type="button" disabled={!cards.length || !!exporting} onClick={() => void downloadExport('anki')}>{exporting === 'anki' ? 'Exporting…' : 'Export Anki text'}</button>
              <button className="pl-btn" type="button" disabled={!cards.length || !!exporting} onClick={() => void downloadExport('apkg')}>{exporting === 'apkg' ? 'Exporting…' : 'Export .apkg'}</button>
              <button className="pl-btn" type="button" disabled={!cards.length || !!exporting} onClick={() => void downloadExport('json')}>{exporting === 'json' ? 'Exporting…' : 'Export JSON'}</button>
            </Toolbar>
          </div>
          </TabsContent>
        </Tabs>
      </aside>
      </div>

      <style>{`
        .fc-worktop { display: grid; grid-template-columns: minmax(0, 1fr) minmax(275px, .55fr); align-items: start; gap: clamp(20px, 4vw, 44px); }
        .fc-review { min-width: 0; display: grid; gap: 12px; }
        .fc-review-head { display: flex; align-items: end; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
        .fc-review-head h2, .fc-tools h2 { margin: 0; font-size: 22px; font-weight: 600; letter-spacing: -.025em; }
        .fc-review-head p { margin: 5px 0 0; font-size: 13px; color: var(--study-muted); }
        .fc-scope { padding: 8px 0; border-bottom: 1px solid var(--study-line); }
        .fc-scope label, .fc-presentation label { align-items: center; gap: 5px; }
        .fc-page .fc-controls > .pl-row { justify-content: center; }
        .fc-tools { min-width: 0; background: var(--study-surface); border: 1px solid var(--study-line); border-radius: 12px; padding: 16px; }
        .fc-tools h2 { margin-bottom: 9px; }
        .fc-tools-panel:not([hidden]) { display: grid; gap: 14px; }
        .fc-tools input[type='file'] { max-width: 100%; }
        .fc-tools .fc-card-form :is(textarea, input:not([type='file'])) { width: 100%; min-width: 0; background: #0c0c0b; border: 1px solid #353330; border-radius: 7px; padding: 9px 11px; color: var(--study-ink); font: inherit; }
        .fc-tools .fc-card-form textarea { min-height: 76px; resize: vertical; }
        .fc-review .fc-recall { min-height: 270px; border: 1px solid #39342a; background: #1a1916; }
        .fc-review .fc-recall.is-revealed { background: #201d17; }
        .fc-page kbd { color: inherit; opacity: .75; }
        @media (max-width: 760px) { .fc-worktop { grid-template-columns: minmax(0, 1fr); } }
        .fc-form { display: grid; gap: 12px; }
        .fc-form > button { justify-self: start; }
        .fc-modes { display: inline-flex; flex-wrap: wrap; gap: 3px; padding: 3px; border: 1px solid #252525; border-radius: 10px; background: #050506; }
        .fc-mode { appearance: none; border: 0; background: transparent; color: #858585; font: inherit; font-size: 12px; font-weight: 500; padding: 6px 11px; border-radius: 7px; cursor: pointer; white-space: nowrap; }
        .fc-mode:hover:not(:disabled) { color: #f5f5f5; }
        .fc-mode[aria-pressed='true'] { background: var(--pl-accent); color: #060606; font-weight: 650; }
        .fc-done { display: grid; gap: 14px; }
        .fc-done h2 { font-size: 18px; }
        .fc-tally { margin: 0; display: flex; flex-wrap: wrap; gap: 14px; }
        .fc-tally dt { font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: #858585; }
        .fc-tally dd { margin: 2px 0 0; font-size: 18px; font-weight: 620; color: var(--pl-accent); }
        .fc-controls { display: grid; gap: 12px; }
        .fc-fsrs { display: grid; gap: 8px; padding: 12px 0 0; border-top: 1px solid #252525; }
        .fc-fsrs__buttons { display: flex; flex-wrap: wrap; gap: 8px; }
        .fc-fsrs__btn { display: inline-flex; align-items: center; gap: 8px; min-height: 38px; padding: 0 14px; border: 1px solid color-mix(in srgb, var(--pl-accent) 35%, #252525); border-radius: 9px; background: color-mix(in srgb, var(--pl-accent) 8%, transparent); color: #f5f5f5; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; }
        .fc-fsrs__btn:hover:not(:disabled) { background: color-mix(in srgb, var(--pl-accent) 16%, transparent); border-color: color-mix(in srgb, var(--pl-accent) 60%, #252525); }
        .fc-fsrs__btn kbd { font-size: 10px; color: #858585; border: 1px solid #252525; border-radius: 5px; padding: 1px 5px; }
        .fc-meta { display: flex; flex-wrap: wrap; gap: 12px; font-size: 11.5px; color: #858585; }
        .fc-type-badge { font-size: 10px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--pl-accent); }
        .fc-recall { width: 100%; display: grid; gap: 12px; padding: 22px; border: 1px solid #252525; border-left: 2px solid var(--pl-accent); border-radius: 12px; background: #050506; color: #f5f5f5; text-align: left; font: inherit; cursor: pointer; }
        .fc-recall :is(strong, .recall-body) { justify-self: center; text-align: center; font-size: clamp(1.1rem, 2.6vw, 1.5rem); line-height: 1.4; }
        .fc-recall small { justify-self: center; color: #858585; font-size: 12px; }
        .recall-top { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; font-size: 11px; color: #858585; }
        .fc-occlusion-stage { position: relative; display: inline-block; max-width: 100%; overflow: hidden; border: 1px solid #252525; border-radius: 10px; line-height: 0; }
        .fc-occlusion-stage img { display: block; max-width: 100%; max-height: 42vh; height: auto; width: auto; pointer-events: none; user-select: none; }
        .occlusion-mask { position: absolute; background: #050608; box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--pl-accent) 60%, #1c1c1c); pointer-events: none; }
        .fc-occlusion-prompt { color: #858585; font-size: 12px; }
        .fc-occlusion-answer { color: #f5f5f5; font-weight: 600; }
        .cloze-blank { padding: 1px 8px; border: 1px dashed color-mix(in srgb, var(--pl-accent) 50%, #252525); border-radius: 7px; background: color-mix(in srgb, var(--pl-accent) 10%, transparent); color: var(--pl-accent); font-weight: 600; }
        .cloze-answer { padding: 1px 7px; border-bottom: 2px solid var(--pl-accent); border-radius: 5px; background: color-mix(in srgb, var(--pl-accent) 16%, transparent); color: #f5f5f5; font-weight: 650; }
        .fc-mask-editor { position: relative; display: inline-block; max-width: 100%; overflow: hidden; border: 1px solid #252525; border-radius: 10px; line-height: 0; cursor: crosshair; touch-action: none; }
        .fc-mask-editor img { display: block; max-width: 100%; max-height: 320px; height: auto; width: auto; pointer-events: none; user-select: none; }
        .fc-mask-region { position: absolute; background: rgba(6,8,12,.9); box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--pl-accent) 70%, #252525); pointer-events: none; }
        .fc-mask-region.is-preview { background: color-mix(in srgb, var(--pl-accent) 30%, transparent); }
        .fc-mask-list { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
        .fc-mask-chip { display: inline-flex; align-items: center; gap: 5px; padding: 4px 8px; border: 1px solid #252525; border-radius: 8px; color: #858585; font-size: 11px; }
        .fc-mask-chip button { padding: 1px 5px; border: 0; background: transparent; color: #e5b3ac; font: inherit; cursor: pointer; }
        .fc-cloze-preview { padding: 8px 10px; border: 1px solid #252525; border-radius: 8px; background: #050506; color: #d4d4d8; font-size: 12.5px; }
        .fc-card-form { display: grid; gap: 12px; }
        .fc-file-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
        .fc-import { display: grid; gap: 12px; }
        .fc-import > div, .fc-import > form { margin-top: 14px; }
        .fc-loading-line { display: inline-flex; align-items: center; gap: 8px; }
        .fc-loading-skeleton { display: grid; gap: 10px; max-width: 420px; }
        .fc-skeleton-card { height: 160px; border-radius: 12px; }
        .fc-skeleton-row { height: 14px; }
        .fc-skeleton-row.is-short { width: 60%; }
      `}</style>
    </StudyTool>
  );
}
