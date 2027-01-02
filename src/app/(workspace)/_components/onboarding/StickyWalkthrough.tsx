'use client';

import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Icon } from '../Icon';
import { AppleStickyScrollSequence, type StickyScrollFrame } from '@/components/pagelm/AppleStickyScrollSequence';
import { EASE_OUT } from '../ui-kit/lib/ease';
import {
  sampleAnswer,
  sampleFlashcards,
  samplePodcast,
  sampleQuestion,
  sampleSmartNoteSheet,
  sampleSource,
} from './data';

function Waveform({ active, reduce }: { active: boolean; reduce: boolean }) {
  const bars = useMemo(
    () => [8, 16, 26, 18, 34, 44, 22, 38, 14, 30, 42, 20, 32, 12, 24, 36, 18, 10, 28, 42, 22, 14, 30, 20],
    [],
  );
  return (
    <span className="ob-podcast-wave" aria-hidden="true">
      {bars.map((height, index) => (
        <i
          key={index}
          data-live={active && !reduce ? 'true' : 'false'}
          style={{ height: `${height}px`, animationDelay: `${index * 0.08}s` }}
        />
      ))}
    </span>
  );
}

function ImportVisual() {
  return (
    <div className="ob-visual-card ob-visual-import">
      <header className="ob-visual-head">
        <span><Icon name="folder" size={14} />Sources</span>
        <small>{sampleSource.meta}</small>
      </header>
      <div className="ob-visual-doc">
        <strong><Icon name="file" size={14} />{sampleSource.name}</strong>
        <p className="ob-doc-excerpt">
          <strong>Page 12 · Light reactions &amp; stroma coupling</strong>
          <span>
            Within the thylakoid membrane, photosystems II and I drive a chain of electron transfers.{' '}
            <mark>Each turn of the Calvin cycle consumes three ATP and two NADPH per CO₂ fixed</mark>, so the
            stroma depends on the light reactions twice over.
          </span>
        </p>
        <div className="ob-doc-badges">
          <span>6 pages indexed</span>
          <span>Page citations ready</span>
          <span>Local copy in files/</span>
        </div>
        <span className="ob-doc-scan" aria-hidden="true" />
      </div>
      <footer className="ob-visual-foot">
        <span className="ob-visual-chip"><Icon name="plus" size={13} />PDF, Markdown or web clip</span>
        <span className="ob-visual-note">Stored locally · original untouched</span>
      </footer>
    </div>
  );
}

function AnswerVisual() {
  return (
    <div className="ob-visual-card ob-visual-answer">
      <p className="ob-visual-question">{sampleQuestion}</p>
      <div className="ob-visual-answer">
        {sampleAnswer.map(line => <p key={line}>{line}</p>)}
        <div className="ob-visual-cites">
          <span><i>1</i>{sampleSource.citation}</span>
          <span><i>2</i>Campbell · Chapter 8</span>
        </div>
      </div>
      <blockquote className="ob-visual-quote">
        <mark>Each turn of the Calvin cycle consumes three ATP and two NADPH per CO₂ fixed</mark>
        <cite>{sampleSource.citation}</cite>
      </blockquote>
    </div>
  );
}

function NotesVisual() {
  const [view, setView] = useState<'sheet' | 'pdf'>('sheet');
  return (
    <div className="ob-visual-card ob-visual-notes">
      <header className="ob-visual-head">
        <span><Icon name="notes" size={14} />SmartNotes</span>
        <div className="ob-sn-tabs" role="tablist" aria-label="SmartNotes preview mode">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'sheet'}
            className="ob-sn-tab"
            onClick={() => setView('sheet')}
          >
            Study note
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'pdf'}
            className="ob-sn-tab"
            onClick={() => setView('pdf')}
          >
            Print PDF
          </button>
        </div>
      </header>

      {view === 'sheet' ? (
        <article className="ob-sn-sheet" aria-label="Generated SmartNotes study sheet">
          <div className="ob-sn-sheet__top">
            <span className="ob-sn-kicker">{sampleSmartNoteSheet.chapter}</span>
            <span className="ob-sn-pdf-pill"><Icon name="file" size={11} />PDF · 4 pages</span>
          </div>
          <h4 className="ob-sn-heading">{sampleSmartNoteSheet.title}</h4>
          <p className="ob-sn-prose">{sampleSmartNoteSheet.summary}</p>

          <figure className="ob-sn-diagram" aria-label="Illustrated coupling diagram from light reactions to Calvin cycle">
            <svg viewBox="0 0 360 72" role="img" aria-label="Thylakoid light reactions supply 3 ATP and 2 NADPH to the Stroma Calvin cycle">
              <rect x="4" y="10" width="106" height="52" rx="9" className="ob-sn-box" />
              <text x="57" y="31" textAnchor="middle" className="ob-sn-box-title">Thylakoid</text>
              <text x="57" y="48" textAnchor="middle" className="ob-sn-box-sub">H₂O → O₂ + e⁻</text>

              <line x1="114" y1="36" x2="244" y2="36" className="ob-sn-arrow" />
              <polygon points="246,36 239,32 239,40" className="ob-sn-arrowhead" />
              <rect x="134" y="19" width="90" height="20" rx="10" className="ob-sn-pill-bg" />
              <text x="179" y="32" textAnchor="middle" className="ob-sn-pill-text">3 ATP · 2 NADPH</text>
              <text x="179" y="55" textAnchor="middle" className="ob-sn-box-sub">energy carriers</text>

              <rect x="250" y="10" width="106" height="52" rx="9" className="ob-sn-box ob-sn-box--right" />
              <text x="303" y="31" textAnchor="middle" className="ob-sn-box-title">Stroma</text>
              <text x="303" y="48" textAnchor="middle" className="ob-sn-box-sub">CO₂ → G3P sugar</text>
            </svg>
          </figure>

          <div className="ob-sn-callout">
            <code>{sampleSmartNoteSheet.equation}</code>
          </div>
        </article>
      ) : (
        <div className="ob-sn-pdf-stage" aria-label="Printable PDF page preview">
          <div className="ob-sn-paper">
            <div className="ob-sn-paper__head">
              <span>{sampleSmartNoteSheet.chapter}</span>
              <span>Page 1 / 4</span>
            </div>
            <strong>{sampleSmartNoteSheet.title}</strong>
            <p>{sampleSmartNoteSheet.summary}</p>
            <div className="ob-sn-paper__diagram">
              <span>Thylakoid (Light)</span>
              <em>→ 3 ATP · 2 NADPH →</em>
              <span>Stroma (Calvin)</span>
            </div>
            <div className="ob-sn-paper__note">
              <b>Key mechanism:</b> {sampleSmartNoteSheet.calloutBody}
            </div>
            <div className="ob-sn-paper__foot">
              <span>{sampleSmartNoteSheet.pdfName}</span>
              <span>A4 Print Ready</span>
            </div>
          </div>
        </div>
      )}

      <footer className="ob-sn-export">
        <div className="ob-sn-export__meta">
          <span className="ob-sn-mini-page" aria-hidden="true">PDF</span>
          <div>
            <strong>{sampleSmartNoteSheet.pdfName}</strong>
            <small>{sampleSmartNoteSheet.pdfMeta}</small>
          </div>
        </div>
        <button
          type="button"
          className="ob-sn-export__btn"
          onClick={() => setView(current => (current === 'sheet' ? 'pdf' : 'sheet'))}
        >
          {view === 'sheet' ? 'Preview PDF' : 'Back to note'}
        </button>
      </footer>
    </div>
  );
}

function CardsVisual() {
  const [front, setFront] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const card = sampleFlashcards[front];
  const next = sampleFlashcards[(front + 1) % sampleFlashcards.length];
  return (
    <div className="ob-visual-card ob-visual-cards">
      <header className="ob-visual-head">
        <span><Icon name="card" size={14} />Flashcards</span>
        <small>{front + 1} of {sampleFlashcards.length}</small>
      </header>
      <div className="ob-cards-deck">
        <div className="ob-card-back" aria-hidden="true">{next.question}</div>
        <motion.button
          type="button"
          key={`${card.id}-${flipped ? 'a' : 'q'}`}
          className="ob-card-front"
          initial={{ y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.28, ease: EASE_OUT }}
          onClick={() => {
            if (!flipped) setFlipped(true);
            else {
              setFlipped(false);
              setFront(value => (value + 1) % sampleFlashcards.length);
            }
          }}
        >
          <small>{flipped ? 'Answer · click for next card' : 'Question · click to reveal'}</small>
          <span>{flipped ? card.answer : card.question}</span>
        </motion.button>
      </div>
      <span className="ob-visual-note">Active recall · missed cards return in the next round</span>
    </div>
  );
}

function PodcastVisual({ reduce }: { reduce: boolean }) {
  const [playing, setPlaying] = useState(true);
  return (
    <div className="ob-visual-card ob-visual-podcast">
      <header className="ob-visual-head">
        <span><Icon name="audio" size={14} />Podcast</span>
        <small>{samplePodcast.meta}</small>
      </header>
      <div className="ob-podcast-player">
        <button
          type="button"
          className="ob-podcast-play"
          aria-label={playing ? 'Pause preview' : 'Play preview'}
          onClick={() => setPlaying(value => !value)}
        >
          <Icon name={playing ? 'pause' : 'play'} size={15} />
        </button>
        <div className="ob-podcast-main">
          <strong>{samplePodcast.title}</strong>
          <Waveform active={playing} reduce={reduce} />
        </div>
      </div>
      <ul className="ob-podcast-chapters">
        {samplePodcast.chapters.map((chapter, index) => (
          <li key={chapter.label}>
            <span>{String(Math.floor(chapter.at / 60)).padStart(2, '0')}:{String(chapter.at % 60).padStart(2, '0')}</span>
            <b>{chapter.label}</b>
            {index === 1 && <em>Now</em>}
          </li>
        ))}
      </ul>
      <p className="ob-visual-transcript">“{samplePodcast.transcript}”</p>
    </div>
  );
}

export default function StickyWalkthrough({
  reduce,
  onSkip,
  onContinue,
}: {
  reduce: boolean;
  onSkip: () => void;
  onContinue: () => void;
}) {
  const frames = useMemo<StickyScrollFrame[]>(
    () => [
      {
        id: 'import',
        kicker: 'Import',
        title: 'Source Import',
        description:
          'Drop in a PDF, paste lecture notes or clip a web page. PageLM copies it into your local library and indexes every page for search.',
        points: ['PDF, Markdown and web pages', 'Indexed locally on this device', 'Originals on disk stay untouched'],
        renderVisual: () => <ImportVisual />,
      },
      {
        id: 'answer',
        kicker: 'Answer',
        title: 'Grounded Answer',
        description:
          'PageLM retrieves the exact passages that answer your question first, then writes a clear response linked back to every cited page.',
        points: ['Retrieval runs before generation', 'Every claim links to its page', 'Follow-ups keep the source in scope'],
        renderVisual: () => <AnswerVisual />,
      },
      {
        id: 'notes',
        kicker: 'SmartNotes',
        title: 'SmartNotes',
        description:
          'Generate rich, illustrated study notes directly from your sources — complete with visual diagrams, key callouts, and one-click printable PDFs.',
        points: ['Formatted chapters with illustrated diagrams', 'Key equations and concept callouts built in', 'Export clean A4 / Letter printable PDFs'],
        renderVisual: () => <NotesVisual />,
      },
      {
        id: 'cards',
        kicker: 'Flashcards',
        title: 'Flashcards',
        description:
          'Turn key concepts into active-recall decks. Cards you already know move on while tricky ones cycle back next round.',
        points: ['Built straight from your notes', 'Flip and review at your own pace', 'Missed cards return automatically'],
        renderVisual: () => <CardsVisual />,
      },
      {
        id: 'podcast',
        kicker: 'Podcast',
        title: 'Podcast',
        description:
          'Listen to a narrated audio summary with chapters synced to your outline so you can revise away from the desk.',
        points: ['Chapters follow your SmartNotes', 'Searchable local transcript', 'Uses your configured speech provider'],
        renderVisual: ({ reduced }) => <PodcastVisual reduce={reduced} />,
      },
    ],
    [],
  );

  return (
    <section className="ob-walk" aria-label="Guided walkthrough">
      <div className="ob-walk-lead">
        <p className="ob-kicker">Guided walkthrough</p>
        <h1 className="ob-title">One source, start to finish.</h1>
        <p className="ob-lede">Scroll or step through a complete local study loop — real sample material, zero API calls.</p>
      </div>

      <AppleStickyScrollSequence
        height="340vh"
        frames={frames}
        reducedMotion={reduce}
        onSkip={onSkip}
        onComplete={onContinue}
        skipLabel="Skip"
        completeLabel="Continue"
        className="ob-walk-seq"
      />
    </section>
  );
}
