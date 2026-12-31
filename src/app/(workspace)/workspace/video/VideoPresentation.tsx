'use client';

import { useEffect, useRef, useState } from 'react';
import type { video_document } from '../../../../modules/study/video';
import type Reveal from 'reveal.js';
import 'reveal.js/reveal.css';

export default function VideoPresentation({
  video, startIndex, close,
}: {
  video: video_document;
  startIndex: number;
  close: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const deckRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    const host = deckRef.current;
    const bar = barRef.current;
    if (!dialog || !host || !bar) return;
    const previous = document.activeElement;
    dialog.showModal();
    closeRef.current?.focus();
    let disposed = false;
    let deck: InstanceType<typeof Reveal> | undefined;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const resize = () => {
      const width = Math.max(320, host.clientWidth);
      const height = Math.max(360, dialog.clientHeight - bar.offsetHeight);
      const compact = width <= 900;
      return { width: compact ? Math.round(width * 0.96) : 1180, height: compact ? Math.round(height * 0.94) : 680, margin: compact ? 0.03 : 0.08 };
    };
    const onResize = () => deck?.configure(resize());
    const onMotionChange = () => deck?.configure({ transition: reduced.matches ? 'none' : 'fade' });

    void import('reveal.js').then(async ({ default: RevealDeck }) => {
      if (disposed) return;
      deck = new RevealDeck(host, {
        ...resize(), embedded: true, hash: false, controls: true, controlsBackArrows: 'visible',
        progress: true, center: true, scrollActivationWidth: 0,
        transition: reduced.matches ? 'none' : 'fade', backgroundTransition: 'none',
        keyboard: true, keyboardCondition: () => dialog.contains(document.activeElement),
        touch: true, overview: true, help: true, slideNumber: false, focusBodyOnPageVisibilityChange: false,
        postMessage: false,
      });
      await deck.initialize();
      if (disposed) return;
      deck.slide(startIndex);
      window.addEventListener('resize', onResize);
      reduced.addEventListener('change', onMotionChange);
    }).catch(() => {
      if (disposed) return;
      deck?.destroy();
      deck = undefined;
      setFallback(true);
    });

    return () => {
      disposed = true;
      window.removeEventListener('resize', onResize);
      reduced.removeEventListener('change', onMotionChange);
      deck?.destroy();
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [startIndex]);

  const slides = video.slides.map((slide, index) => (
    <section key={index} className="studio-reveal-slide" aria-label={`Slide ${index + 1} of ${video.slides.length}`}>
      <p className="studio-reveal-kicker">{slide.visual || `Slide ${index + 1}`}</p>
      <h2>{slide.title}</h2>
      <ul>{slide.bullets.map((bullet, index) => <li key={index}>{bullet}</li>)}</ul>
      <p className="studio-reveal-narration">{slide.narration}</p>
    </section>
  ));

  return (
    <dialog ref={dialogRef} className="studio-reveal" aria-label={`${video.title} presentation`}
      onCancel={event => { event.preventDefault(); close(); }}
      onKeyDownCapture={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          event.nativeEvent.stopImmediatePropagation();
          close();
        }
      }}>
      <header ref={barRef} className="studio-reveal-bar">
        <div><strong>{video.title}</strong><small>{video.slides.length} slides · presentation view</small></div>
        <button ref={closeRef} className="action secondary studio-reveal-close" type="button" onClick={close}>Exit presentation</button>
      </header>
      {fallback ? <div className="studio-reveal-fallback">{slides}</div> : <div ref={deckRef} className="reveal studio-reveal-deck"><div className="slides">{slides}</div></div>}
    </dialog>
  );
}
