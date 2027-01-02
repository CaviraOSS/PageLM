'use client';

import { useState } from 'react';
import { Icon } from '../../_components/Icon';
import type { SourceScope } from '../../_components/useSourceScope';
import { makeBlockId, type DraftFlashcard } from '../../../../modules/study/smartnotes-blocks.ts';
import { sn } from './styles';

export default function FlashcardConvertModal({
  initialCards,
  defaultTag,
  scope,
  onClose,
  onImported,
  onOpenFlashcards,
}: {
  initialCards: DraftFlashcard[];
  defaultTag: string;
  scope?: SourceScope;
  onClose: () => void;
  onImported: (count: number) => void;
  onOpenFlashcards: () => void;
}) {
  const [tag, setTag] = useState(defaultTag.trim().slice(0, 120) || 'SmartNotes');
  const [cards, setCards] = useState<DraftFlashcard[]>(() =>
    initialCards.length
      ? initialCards
      : [{ id: makeBlockId('fc'), question: '', answer: '', tag: defaultTag || 'SmartNotes' }],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [doneCount, setDoneCount] = useState<number | null>(null);

  function updateCard(id: string, patch: Partial<DraftFlashcard>) {
    setCards(prev => prev.map(c => (c.id === id ? { ...c, ...patch } : c)));
  }

  function removeCard(id: string) {
    setCards(prev => (prev.length > 1 ? prev.filter(c => c.id !== id) : prev));
  }

  function addBlankCard() {
    setCards(prev => [...prev, { id: makeBlockId('fc'), question: '', answer: '', tag }]);
  }

  async function saveToDeck() {
    if (busy) return;
    const cleanTag = tag.trim().slice(0, 200) || 'SmartNotes';
    const validCards = cards
      .map(c => ({
        question: c.question.trim().slice(0, 10000),
        answer: c.answer.trim().slice(0, 10000),
        tag: cleanTag,
      }))
      .filter(c => c.question.length > 0 && c.answer.length > 0);

    if (!validCards.length) {
      setError('Add at least one card with both a question and an answer.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const hasScope = Boolean(scope?.notebookId || scope?.sourceIds?.length);
      const body =
        validCards.length === 1 && !hasScope
          ? validCards[0]
          : {
              cards: validCards,
              deck: {
                title: `${cleanTag} — SmartNotes Cards`.slice(0, 120),
                description: `Converted ${validCards.length} card${validCards.length === 1 ? '' : 's'} from SmartNotes blocks.`,
                ...(hasScope ? { scope } : {}),
              },
            };
      const endpoint = validCards.length === 1 && !hasScope ? '/flashcards' : '/flashcards/import';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        throw new Error('Could not save flashcards to your deck.');
      }
      setDoneCount(validCards.length);
      onImported(validCards.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save flashcards.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={sn.drawer} role="region" aria-labelledby="snFlashcardConvertHeading">
      <div className={sn.rowBetween}>
        <div>
          <span className={sn.badge}>
            <Icon name="card" size={13} /> Block → Flashcards
          </span>
          <h3 id="snFlashcardConvertHeading" style={{ marginTop: '6px', fontSize: '0.96rem' }}>
            Convert selection to Flashcards ({cards.length})
          </h3>
        </div>
        <button type="button" className={sn.iconBtn} onClick={onClose} aria-label="Close flashcard converter">
          <Icon name="close" size={15} />
        </button>
      </div>

      {doneCount !== null ? (
        <div className={sn.rowBetween}>
          <p role="status" style={{ color: '#a8f0cf', fontWeight: 600 }}>
            Added {doneCount} {doneCount === 1 ? 'card' : 'cards'} to your Flashcards deck.
          </p>
          <div className={sn.rowWrap}>
            <button type="button" className={`${sn.pillBtn} ${sn.pillBtnAccent}`} onClick={onOpenFlashcards}>
              <Icon name="card" size={14} /> Open Flashcards
            </button>
            <button type="button" className={sn.pillBtn} onClick={onClose}>
              Continue editing
            </button>
          </div>
        </div>
      ) : (
        <>
          <label className="sn-field">
            Deck tag
            <input
              type="text"
              value={tag}
              maxLength={120}
              placeholder="e.g. Thermodynamics"
              onChange={event => setTag(event.target.value)}
            />
          </label>

          <div className={sn.blockStack}>
            {cards.map((card, idx) => (
              <div key={card.id} className={sn.blockCard}>
                <div className={sn.rowBetween}>
                  <span className={sn.badge}>Card {idx + 1}</span>
                  {cards.length > 1 && (
                    <button
                      type="button"
                      className={sn.iconBtn}
                      onClick={() => removeCard(card.id)}
                      aria-label={`Remove card ${idx + 1}`}
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  )}
                </div>
                <label className="sn-field">
                  Front (Question / Cue)
                  <input
                    type="text"
                    value={card.question}
                    maxLength={2000}
                    placeholder="Recall prompt or question…"
                    onChange={event => updateCard(card.id, { question: event.target.value })}
                  />
                </label>
                <label className="sn-field">
                  Back (Answer / Formula)
                  <textarea
                    rows={2}
                    value={card.answer}
                    maxLength={4000}
                    placeholder="Answer, explanation, or equation…"
                    onChange={event => updateCard(card.id, { answer: event.target.value })}
                  />
                </label>
              </div>
            ))}
          </div>

          {error && (
            <p role="alert" style={{ color: '#ffb4bc', fontSize: '0.82rem' }}>
              {error}
            </p>
          )}

          <div className={sn.rowBetween}>
            <button type="button" className={sn.pillBtn} onClick={addBlankCard} disabled={busy}>
              <Icon name="plus" size={14} /> Add card
            </button>
            <div className={sn.rowWrap}>
              <button type="button" className={sn.pillBtn} onClick={onClose} disabled={busy}>
                Cancel
              </button>
              <button
                type="button"
                className={`${sn.pillBtn} ${sn.pillBtnAccent}`}
                onClick={() => void saveToDeck()}
                disabled={busy}
              >
                <Icon name="card" size={14} /> {busy ? 'Adding…' : `Add ${cards.length} to Flashcards`}
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
