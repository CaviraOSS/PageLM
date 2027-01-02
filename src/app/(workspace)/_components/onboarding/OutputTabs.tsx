'use client';

import { useState } from 'react';
import { Icon } from '../Icon';
import { AnimatedTabs, type AnimatedTabItem } from '@/components/pagelm/AnimatedTabs';
import {
  sampleFlashcards,
  sampleMindMap,
  samplePodcast,
  sampleQuiz,
  sampleSlides,
  sampleSmartNoteSheet,
} from './data';

function SmartNotesPreview() {
  return (
    <div className="ob-out ob-out-notes">
      <header>
        <span><Icon name="notes" size={14} />SmartNotes</span>
        <span className="ob-sn-pdf-pill"><Icon name="file" size={11} />Printable PDF · 4 pp.</span>
      </header>
      <div className="ob-out-sn-grid">
        <div className="ob-out-sn-doc">
          <span className="ob-sn-kicker">{sampleSmartNoteSheet.chapter}</span>
          <strong>{sampleSmartNoteSheet.title}</strong>
          <p>{sampleSmartNoteSheet.summary}</p>
          <div className="ob-out-sn-diagram" aria-hidden="true">
            <span>Thylakoid · H₂O → O₂</span>
            <em>3 ATP · 2 NADPH →</em>
            <span>Stroma · CO₂ → G3P</span>
          </div>
          <code className="ob-out-sn-eq">{sampleSmartNoteSheet.equation}</code>
        </div>
        <div className="ob-out-sn-paper" aria-label="Printable PDF page sheet preview">
          <small>A4 PDF · p. 1/4</small>
          <b>{sampleSmartNoteSheet.title}</b>
          <span className="ob-out-sn-paper-diag">Light → ATP/NADPH → Calvin</span>
          <i className="ob-out-sn-paper-line" />
          <i className="ob-out-sn-paper-line is-short" />
          <em>{sampleSmartNoteSheet.pdfName}</em>
        </div>
      </div>
    </div>
  );
}

function FlashcardsPreview() {
  return (
    <div className="ob-out ob-out-cards">
      <header><span><Icon name="card" size={14} />Flashcards</span><small>8 cards</small></header>
      <div className="ob-out-deck">
        <div className="ob-out-card is-back">{sampleFlashcards[1].question}</div>
        <div className="ob-out-card is-mid">{sampleFlashcards[2].question}</div>
        <div className="ob-out-card is-front">
          <small>Card 1 of 8</small>
          <strong>{sampleFlashcards[0].question}</strong>
          <span>{sampleFlashcards[0].answer}</span>
        </div>
      </div>
    </div>
  );
}

function QuizPreview() {
  return (
    <div className="ob-out ob-out-quiz">
      <header><span><Icon name="quiz" size={14} />Practice</span><small>Question 2 of 6</small></header>
      <p className="ob-out-q">{sampleQuiz.question}</p>
      <ul>
        {sampleQuiz.options.map((option, index) => (
          <li key={option} data-correct={index === sampleQuiz.correct ? 'true' : 'false'}>
            <i>{String.fromCharCode(65 + index)}</i>
            {option}
            {index === sampleQuiz.correct && <Icon name="check" size={13} />}
          </li>
        ))}
      </ul>
      <p className="ob-out-hint">{sampleQuiz.explanation}</p>
    </div>
  );
}

function PodcastPreview() {
  const bars = [10, 22, 34, 18, 30, 46, 24, 38, 14, 28, 42, 20, 32, 12, 26, 40, 16, 30, 22, 12];
  return (
    <div className="ob-out ob-out-podcast">
      <header><span><Icon name="audio" size={14} />Podcast</span><small>{samplePodcast.meta}</small></header>
      <div className="ob-out-player">
        <span className="ob-out-play"><Icon name="play" size={14} /></span>
        <div>
          <strong>{samplePodcast.title}</strong>
          <span className="ob-out-wave" aria-hidden="true">
            {bars.map((height, index) => <i key={index} style={{ height: `${height}px` }} />)}
          </span>
        </div>
      </div>
      <ul className="ob-out-chapters">
        {samplePodcast.chapters.map(chapter => (
          <li key={chapter.label}>
            <b>{String(Math.floor(chapter.at / 60)).padStart(2, '0')}:{String(chapter.at % 60).padStart(2, '0')}</b>
            {chapter.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

function SlidesPreview() {
  const [index, setIndex] = useState(0);
  const slide = sampleSlides[index];
  return (
    <div className="ob-out ob-out-slides">
      <header><span><Icon name="slides" size={14} />Slides</span><small>{index + 1} / {sampleSlides.length}</small></header>
      <div className="ob-out-slide">
        <strong>{slide.title}</strong>
        <ul>{slide.points.map(point => <li key={point}>{point}</li>)}</ul>
      </div>
      <div className="ob-out-rail" role="group" aria-label="Slide thumbnails">
        {sampleSlides.map((item, i) => (
          <button
            key={item.title}
            type="button"
            aria-pressed={i === index}
            aria-label={`Slide ${i + 1}: ${item.title}`}
            onClick={() => setIndex(i)}
          >
            {String(i + 1).padStart(2, '0')}
          </button>
        ))}
      </div>
    </div>
  );
}

function MindMapPreview() {
  const { root, branches } = sampleMindMap;
  return (
    <div className="ob-out ob-out-map">
      <header><span><Icon name="map" size={14} />Mind map</span><small>5 nodes</small></header>
      <svg viewBox="0 0 360 168" role="img" aria-label={`Mind map of ${root}`}>
        <g className="ob-map-edges" fill="none">
          <path d="M118 84 C 154 84, 156 30, 196 30" />
          <path d="M118 84 C 154 84, 156 84, 196 84" />
          <path d="M118 84 C 154 84, 156 138, 196 138" />
          <path d="M284 30 C 310 30, 316 18, 338 18" />
          <path d="M284 30 C 310 30, 316 42, 338 42" />
          <path d="M284 84 C 310 84, 316 74, 338 74" />
          <path d="M284 84 C 310 84, 316 96, 338 96" />
          <path d="M284 138 C 310 138, 316 128, 338 128" />
          <path d="M284 138 C 310 138, 316 150, 338 150" />
        </g>
        <g className="ob-map-nodes">
          <rect x="8" y="68" width="110" height="32" rx="16" />
          <text x="63" y="88" textAnchor="middle">{root}</text>
          {branches.map((branch, i) => (
            <g key={branch.label}>
              <rect x="196" y={[16, 70, 124][i]} width="88" height="28" rx="14" />
              <text x="240" y={[34, 88, 142][i]} textAnchor="middle">{branch.label}</text>
              {branch.leaves.map((leaf, j) => (
                <text key={leaf} x="338" y={[22, 46, 78, 100, 132, 154][i * 2 + j]} className="ob-map-leaf">{leaf}</text>
              ))}
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}

const tabs: readonly AnimatedTabItem[] = [
  { id: 'notes', label: 'SmartNotes', title: 'Illustrated notes & PDFs', description: 'Rich formatted study notes with visual diagrams and one-click printable PDF export.', render: SmartNotesPreview },
  { id: 'cards', label: 'Flashcards', title: 'Active recall', description: 'Question and answer cards generated from the notes you just read.', render: FlashcardsPreview },
  { id: 'quiz', label: 'Quizzes', title: 'Checked practice', description: 'Multiple-choice questions with an explanation for every answer.', render: QuizPreview },
  { id: 'podcast', label: 'Podcasts', title: 'Listen back', description: 'A narrated summary with chapters that follow the notes.', render: PodcastPreview },
  { id: 'slides', label: 'Slides', title: 'Present it', description: 'A short deck you can present or export, one idea per slide.', render: SlidesPreview },
  { id: 'map', label: 'Mind maps', title: 'See the whole topic', description: 'A visual map of the concepts and how they connect.', render: MindMapPreview },
];

export default function OutputTabs() {
  const [selected, setSelected] = useState('notes');
  return (
    <section className="ob-outputs" aria-label="Example study outputs">
      <header className="ob-outputs-head">
        <p className="ob-kicker">From the same answer</p>
        <h1 className="ob-title">Six ways to study it.</h1>
        <p className="ob-lede">Every output is built from your own source. Switch between them or hover the deck to fan the stack.</p>
      </header>
      <AnimatedTabs tabs={tabs} value={selected} onValueChange={setSelected} className="ob-tabs" />
    </section>
  );
}
