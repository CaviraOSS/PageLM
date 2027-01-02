'use client';

import { useEffect, useMemo, useRef } from 'react';
import { motion } from 'motion/react';
import { HandwritingAnimation } from '@/components/pagelm/HandwritingAnimation';
import { PerspectiveMarquee, type PerspectiveMarqueeImage } from '@/components/pagelm/PerspectiveMarquee';
import type { BackgroundFinish } from '../background-mode';
import Plate from '../../_design/Plate';
import { plates } from '../../_design/art';
import { EASE_OUT } from '../ui-kit/lib/ease';
import { sampleFlashcards, sampleMindMap, samplePodcast, sampleQuiz, sampleSlides, sampleSmartNotes } from './data';

const WAVE = [8, 16, 26, 14, 30, 38, 20, 32, 14, 24, 34, 18, 26, 12, 20, 28];

/**
 * Opening greeting: a single handwritten "Welcome to PageLM" (~2.6s stroke
 * reveal) over the tilted horizontal PerspectiveMarquee populated with PageLM's
 * original dither scenes and real local study artifacts. Skippable, never
 * replays after dismissal, and respects reduced-motion and Low-Resource modes.
 */
export default function Opening({
  finish,
  accent,
  reduce,
  lowResource,
  onDone,
}: {
  finish: BackgroundFinish;
  accent: string;
  reduce: boolean;
  lowResource: boolean;
  onDone: () => void;
}) {
  const finished = useRef(false);
  const settleTimer = useRef<number | null>(null);
  const fallbackTimer = useRef<number | null>(null);

  const done = () => {
    if (finished.current) return;
    finished.current = true;
    onDone();
  };

  useEffect(() => {
    if (reduce) {
      settleTimer.current = window.setTimeout(done, 900);
    } else {
      fallbackTimer.current = window.setTimeout(done, 4100);
    }
    const onKey = (event: KeyboardEvent) => {
      if (['Enter', ' ', 'Escape', 'ArrowRight', 'Tab'].includes(event.key)) {
        event.preventDefault();
        done();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (settleTimer.current) window.clearTimeout(settleTimer.current);
      if (fallbackTimer.current) window.clearTimeout(fallbackTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);

  const onStrokeComplete = () => {
    if (finished.current || reduce) return;
    if (fallbackTimer.current) window.clearTimeout(fallbackTimer.current);
    settleTimer.current = window.setTimeout(done, 720);
  };

  const marqueeItems = useMemo<PerspectiveMarqueeImage[]>(
    () => [
      {
        id: 'scene-ridge',
        render: () => (
          <div className="ob-mq-scene">
            <Plate plate={plates[0].id} finish={finish} accent={accent} intensity={88} motion={false} thumb lite quiet />
            <div className="ob-mq-scene-copy">
              <strong>{plates[0].name}</strong>
              <span>{plates[0].note}</span>
            </div>
          </div>
        ),
      },
      {
        id: 'art-notes',
        render: () => (
          <div className="ob-mq-artifact">
            <span className="ob-mq-tag">SmartNotes</span>
            <strong>{sampleSmartNotes[1].title}</strong>
            <p>{sampleSmartNotes[1].description}</p>
          </div>
        ),
      },
      {
        id: 'scene-thicket',
        render: () => (
          <div className="ob-mq-scene">
            <Plate plate={plates[1].id} finish={finish} accent={accent} intensity={88} motion={false} thumb lite quiet />
            <div className="ob-mq-scene-copy">
              <strong>{plates[1].name}</strong>
              <span>{plates[1].note}</span>
            </div>
          </div>
        ),
      },
      {
        id: 'art-card',
        render: () => (
          <div className="ob-mq-artifact">
            <span className="ob-mq-tag">Flashcard 1 of 8</span>
            <strong>{sampleFlashcards[0].question}</strong>
            <span className="ob-mq-answer">{sampleFlashcards[0].answer}</span>
          </div>
        ),
      },
      {
        id: 'scene-plains',
        render: () => (
          <div className="ob-mq-scene">
            <Plate plate={plates[2].id} finish={finish} accent={accent} intensity={88} motion={false} thumb lite quiet />
            <div className="ob-mq-scene-copy">
              <strong>{plates[2].name}</strong>
              <span>{plates[2].note}</span>
            </div>
          </div>
        ),
      },
      {
        id: 'art-quiz',
        render: () => (
          <div className="ob-mq-artifact">
            <span className="ob-mq-tag">Practice</span>
            <strong>{sampleQuiz.question}</strong>
            <span className="ob-mq-option is-right">{sampleQuiz.options[sampleQuiz.correct]}</span>
            <span className="ob-mq-option">{sampleQuiz.options[0]}</span>
          </div>
        ),
      },
      {
        id: 'scene-pines',
        render: () => (
          <div className="ob-mq-scene">
            <Plate plate={plates[3].id} finish={finish} accent={accent} intensity={88} motion={false} thumb lite quiet />
            <div className="ob-mq-scene-copy">
              <strong>{plates[3].name}</strong>
              <span>{plates[3].note}</span>
            </div>
          </div>
        ),
      },
      {
        id: 'art-podcast',
        render: () => (
          <div className="ob-mq-artifact">
            <span className="ob-mq-tag">Podcast</span>
            <strong>{samplePodcast.title}</strong>
            <span className="ob-wave" aria-hidden="true">
              {WAVE.map((height, idx) => <i key={idx} style={{ height: `${height}px` }} />)}
            </span>
          </div>
        ),
      },
      {
        id: 'scene-tide',
        render: () => (
          <div className="ob-mq-scene">
            <Plate plate={plates[4].id} finish={finish} accent={accent} intensity={88} motion={false} thumb lite quiet />
            <div className="ob-mq-scene-copy">
              <strong>{plates[4].name}</strong>
              <span>{plates[4].note}</span>
            </div>
          </div>
        ),
      },
      {
        id: 'art-slides',
        render: () => (
          <div className="ob-mq-artifact">
            <span className="ob-mq-tag">Slides · 3 cards</span>
            <strong>{sampleSlides[0].title}</strong>
            <p>{sampleSlides[0].points.join(' · ')}</p>
          </div>
        ),
      },
      {
        id: 'scene-orrery',
        render: () => (
          <div className="ob-mq-scene">
            <Plate plate={plates[5].id} finish={finish} accent={accent} intensity={88} motion={false} thumb lite quiet />
            <div className="ob-mq-scene-copy">
              <strong>{plates[5].name}</strong>
              <span>{plates[5].note}</span>
            </div>
          </div>
        ),
      },
      {
        id: 'art-map',
        render: () => (
          <div className="ob-mq-artifact">
            <span className="ob-mq-tag">Mind Map</span>
            <strong>{sampleMindMap.root}</strong>
            <p>{sampleMindMap.branches.map(b => b.label).join(' → ')}</p>
          </div>
        ),
      },
    ],
    [finish, accent],
  );

  return (
    <motion.div
      className="ob-opening"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to PageLM"
      onClick={done}
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, filter: 'blur(10px)', scale: 1.02 }}
      transition={{ duration: reduce ? 0.14 : 0.5, ease: EASE_OUT }}
    >
      <PerspectiveMarquee
        images={marqueeItems}
        rows={4}
        speed={42}
        rotateX={18}
        rotateZ={-22}
        gap={20}
        edgeFade
        gridLines
        staticMode={reduce || lowResource}
        className="ob-opening-mq"
      />
      <div className="ob-opening-veil" aria-hidden="true" />
      <div className="ob-opening-core">
        <HandwritingAnimation
          as="h1"
          text="Welcome to PageLM"
          trigger="mount"
          duration={2.6}
          strokeWidth={2.4}
          slant={10}
          reducedMotion={reduce}
          onComplete={onStrokeComplete}
          className="ob-opening-title"
        />
        <motion.p
          className="ob-opening-sub"
          initial={reduce ? { opacity: 1 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: reduce ? 0 : 0.45, duration: 0.45, ease: EASE_OUT }}
        >
          Your sources, grounded answers and study tools in one local workspace.
        </motion.p>
      </div>
      <button
        type="button"
        className="ob-opening-skip"
        onClick={event => {
          event.stopPropagation();
          done();
        }}
      >
        Click anywhere or press Enter to continue
      </button>
    </motion.div>
  );
}
