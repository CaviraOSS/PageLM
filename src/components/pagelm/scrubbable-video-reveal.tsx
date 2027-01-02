// ScrubbableVideoReveal — clean-room PageLM canvas frame scrubber inspired by
// Wensity Scrubbable Video Reveal (https://ui.wensity.com/components/scrubbable-video-reveal).
// Observable behaviour matched:
// - Aspect-locked canvas stage rendering real slide frames sequentially with bottom-left
//   frame counter (`frame XXX / YYY`) and bottom-right scrub percentage HUD.
// - User-controlled frame progression via pointer drag on canvas or tactile chapter scrubber
//   rail + keyboard arrows (NO scroll hijacking, NO fake stock film sequence).
// - Respects reduced motion and responsive desktop/tablet/mobile widths.
'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { useReducedMotion } from 'motion/react';
import './scrubbable-video-reveal.css';

export type ScrubbableSlide = {
  title: string;
  visual?: string;
  bullets: string[];
  narration: string;
};

export type ScrubbableVideoRevealProps = {
  title: string;
  subtitle?: string;
  styleLabel?: string;
  slides: ScrubbableSlide[];
  activeSlideIndex: number;
  onSlideChange: (index: number) => void;
  playing: boolean;
  onTogglePlaying: () => void;
  framesPerSlide?: number;
  className?: string;
};

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

export function ScrubbableVideoReveal({
  title,
  styleLabel = 'Editorial',
  slides,
  activeSlideIndex,
  onSlideChange,
  playing,
  onTogglePlaying,
  framesPerSlide = 10,
  className = '',
}: ScrubbableVideoRevealProps) {
  const reduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const safeSlides = useMemo(() => (slides.length ? slides : []), [slides]);
  const totalFrames = Math.max(1, safeSlides.length * framesPerSlide);

  // Local fractional frame [0, totalFrames - 1]
  const [frame, setFrame] = useState<number>(() => Math.min(totalFrames - 1, Math.max(0, activeSlideIndex * framesPerSlide + Math.floor(framesPerSlide * 0.6))));
  const [dragging, setDragging] = useState(false);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const lastExternalSlideRef = useRef(activeSlideIndex);

  // Sync when parent changes activeSlideIndex (e.g. voice playback advances slide or prev/next clicked)
  useEffect(() => {
    if (lastExternalSlideRef.current !== activeSlideIndex) {
      lastExternalSlideRef.current = activeSlideIndex;
      const target = Math.min(totalFrames - 1, activeSlideIndex * framesPerSlide + Math.floor(framesPerSlide * 0.65));
      setFrame(target);
    }
  }, [activeSlideIndex, framesPerSlide, totalFrames]);

  // Keep frame within bounds if slide count changes
  useEffect(() => {
    setFrame(prev => Math.max(0, Math.min(totalFrames - 1, prev)));
  }, [totalFrames]);

  // Gentle frame advance while narration is playing
  useEffect(() => {
    if (!playing || reduced || !safeSlides.length) return;
    const slideEnd = Math.min(totalFrames - 1, (activeSlideIndex + 1) * framesPerSlide - 1);
    const id = window.setInterval(() => {
      setFrame(prev => (prev < slideEnd ? prev + 1 : prev));
    }, 340);
    return () => window.clearInterval(id);
  }, [playing, reduced, safeSlides.length, activeSlideIndex, framesPerSlide, totalFrames]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(150, Math.floor(rect.height));
      setStageSize(prev => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const commitFrame = useCallback(
    (nextFrame: number) => {
      const clamped = Math.max(0, Math.min(totalFrames - 1, Math.round(nextFrame)));
      setFrame(clamped);
      const slideIdx = Math.min(safeSlides.length - 1, Math.floor(clamped / framesPerSlide));
      if (slideIdx !== activeSlideIndex && slideIdx >= 0) {
        lastExternalSlideRef.current = slideIdx;
        onSlideChange(slideIdx);
      }
    },
    [totalFrames, safeSlides.length, framesPerSlide, activeSlideIndex, onSlideChange],
  );

  // Paint real rendered slide frame onto canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !stageSize.w || !safeSlides.length) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(stageSize.w * dpr);
    canvas.height = Math.round(stageSize.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = stageSize.w;
    const h = stageSize.h;
    const slideIdx = Math.min(safeSlides.length - 1, Math.floor(frame / framesPerSlide));
    const localFrame = frame - slideIdx * framesPerSlide;
    const localProgress = framesPerSlide <= 1 ? 1 : localFrame / (framesPerSlide - 1);
    const slide = safeSlides[slideIdx];
    const ember = '#f5f5f5';

    // Pure AMOLED stage background with subtle neutral depth sheen
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    const glowX = w * (0.72 + (localProgress - 0.5) * 0.08);
    const glowY = h * 0.24;
    const grad = ctx.createRadialGradient(glowX, glowY, 12, glowX, glowY, Math.max(w, h) * 0.72);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.07)');
    grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.02)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle geometric dither dot accent on right margin
    ctx.fillStyle = 'rgba(242, 237, 226, 0.045)';
    const dotStep = Math.max(10, Math.round(w / 68));
    for (let x = Math.round(w * 0.62); x < w - 18; x += dotStep) {
      for (let y = 24; y < h - 48; y += dotStep) {
        if (((x + y) / dotStep) % 2 === 0) {
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }

    const padX = Math.max(20, Math.round(w * 0.06));
    const padY = Math.max(18, Math.round(h * 0.09));
    const compact = w < 520;
    const fontFamily = "'PageLM OPSans', OPSans, Inter, -apple-system, sans-serif";

    const introT = reduced ? 1 : easeOutCubic(Math.min(1, localProgress * 3.2 + 0.15));
    const yShift = reduced ? 0 : (1 - introT) * 10;

    // Top metadata line: Deck title + Style tag
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.font = `600 ${compact ? 10 : 11}px ${fontFamily}`;
    ctx.fillStyle = ember;
    ctx.fillText(`SLIDE ${String(slideIdx + 1).padStart(2, '0')} / ${String(safeSlides.length).padStart(2, '0')}  ·  ${styleLabel.toUpperCase()}`, padX, padY + 6);

    ctx.fillStyle = 'rgba(242, 237, 226, 0.45)';
    const deckLabel = title.length > 44 ? `${title.slice(0, 41)}…` : title;
    const deckWidth = ctx.measureText(deckLabel).width;
    if (!compact && w - padX * 2 - deckWidth > 220) {
      ctx.fillText(deckLabel, w - padX - deckWidth, padY + 6);
    }
    ctx.restore();

    // Hairline rule under header
    ctx.fillStyle = 'rgba(242, 237, 226, 0.10)';
    ctx.fillRect(padX, padY + 18, w - padX * 2, 1);

    // Visual scene cue pill
    let cursorY = padY + (compact ? 38 : 46) + yShift;
    if (slide.visual) {
      ctx.save();
      ctx.globalAlpha = introT * 0.85;
      ctx.font = `500 ${compact ? 11 : 12}px ${fontFamily}`;
      ctx.fillStyle = '#aba598';
      const cueLines = wrapText(ctx, slide.visual, w - padX * 2, 1);
      if (cueLines[0]) {
        ctx.fillText(cueLines[0], padX, cursorY);
        cursorY += compact ? 22 : 26;
      }
      ctx.restore();
    }

    // Slide headline
    ctx.save();
    ctx.globalAlpha = introT;
    const titleSize = compact ? 18 : Math.min(30, Math.max(20, Math.round(w * 0.031)));
    ctx.font = `600 ${titleSize}px ${fontFamily}`;
    ctx.fillStyle = '#f2ede2';
    const titleLines = wrapText(ctx, slide.title, w - padX * 2, 2);
    for (const line of titleLines) {
      ctx.fillText(line, padX, cursorY);
      cursorY += titleSize * 1.24;
    }
    ctx.restore();

    cursorY += compact ? 8 : 14;

    // Progressive bullet points revealing across the slide's frames
    const bullets = slide.bullets.slice(0, compact ? 3 : 5);
    const bulletFontSize = compact ? 12 : Math.min(15, Math.max(13, Math.round(w * 0.016)));
    ctx.font = `400 ${bulletFontSize}px ${fontFamily}`;

    bullets.forEach((bullet, idx) => {
      const revealStart = (idx / Math.max(1, bullets.length)) * 0.55;
      const itemT = reduced ? 1 : easeOutCubic((localProgress - revealStart) / 0.35);
      if (itemT <= 0.02 || cursorY > h - 62) return;

      ctx.save();
      ctx.globalAlpha = itemT;
      const offset = reduced ? 0 : (1 - itemT) * 8;

      // Bullet marker
      ctx.fillStyle = ember;
      ctx.beginPath();
      ctx.arc(padX + 4, cursorY - bulletFontSize * 0.32 + offset, 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#d6d0c4';
      const wrapped = wrapText(ctx, bullet, w - padX * 2 - 20, 2);
      for (const line of wrapped) {
        if (cursorY > h - 54) break;
        ctx.fillText(line, padX + 16, cursorY + offset);
        cursorY += bulletFontSize * 1.42;
      }
      cursorY += 4;
      ctx.restore();
    });

    // Subtle top progress bar across total deck
    const totalPct = totalFrames <= 1 ? 1 : frame / (totalFrames - 1);
    ctx.fillStyle = 'rgba(242, 237, 226, 0.08)';
    ctx.fillRect(0, 0, w, 2);
    ctx.fillStyle = ember;
    ctx.fillRect(0, 0, Math.round(w * totalPct), 2);
  }, [frame, stageSize, safeSlides, framesPerSlide, totalFrames, title, styleLabel, reduced]);

  const scrubFromClientX = useCallback(
    (clientX: number, targetEl: HTMLElement | null) => {
      if (!targetEl) return;
      const rect = targetEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      commitFrame(ratio * (totalFrames - 1));
    },
    [commitFrame, totalFrames],
  );

  const onStagePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    scrubFromClientX(event.clientX, stageRef.current);
  };

  const onStagePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    scrubFromClientX(event.clientX, stageRef.current);
  };

  const onStagePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onRailPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    scrubFromClientX(event.clientX, railRef.current);
  };

  const onRailPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    scrubFromClientX(event.clientX, railRef.current);
  };

  const onRailKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      commitFrame(frame + (event.shiftKey ? framesPerSlide : 1));
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      commitFrame(frame - (event.shiftKey ? framesPerSlide : 1));
    } else if (event.key === 'Home') {
      event.preventDefault();
      commitFrame(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      commitFrame(totalFrames - 1);
    } else if (event.key === ' ') {
      event.preventDefault();
      onTogglePlaying();
    }
  };

  if (!safeSlides.length) return null;

  const currentSlideIdx = Math.min(safeSlides.length - 1, Math.floor(frame / framesPerSlide));
  const currentSlide = safeSlides[currentSlideIdx];
  const progressPct = totalFrames <= 1 ? 100 : Math.round((frame / (totalFrames - 1)) * 100);
  const frameDigits = String(totalFrames).length;

  return (
    <div ref={rootRef} className={`pg-svr ${className}`.trim()}>
      <div
        ref={stageRef}
        className="pg-svr-stage"
        data-dragging={dragging}
        onPointerDown={onStagePointerDown}
        onPointerMove={onStagePointerMove}
        onPointerUp={onStagePointerUp}
        onPointerCancel={onStagePointerUp}
        title="Drag horizontally to scrub frames"
      >
        <canvas
          ref={canvasRef}
          className="pg-svr-canvas"
          role="img"
          aria-label={`Slide ${currentSlideIdx + 1} of ${safeSlides.length}: ${currentSlide.title}`}
        />
        <div className="pg-svr-hud" aria-hidden="true">
          <span className="pg-svr-hud-pill">
            <span className="pg-svr-hud-dot" />
            frame {String(frame + 1).padStart(frameDigits, '0')} / {totalFrames}
          </span>
          <span className="pg-svr-hud-pill">scrub · {progressPct}%</span>
        </div>
      </div>

      <div className="pg-svr-scrubber-bar">
        <div
          ref={railRef}
          className="pg-svr-rail"
          role="slider"
          tabIndex={0}
          aria-label="Scrub video overview frames"
          aria-valuemin={1}
          aria-valuemax={totalFrames}
          aria-valuenow={frame + 1}
          aria-valuetext={`Frame ${frame + 1} of ${totalFrames}, Slide ${currentSlideIdx + 1}: ${currentSlide.title}`}
          onPointerDown={onRailPointerDown}
          onPointerMove={onRailPointerMove}
          onPointerUp={onStagePointerUp}
          onPointerCancel={onStagePointerUp}
          onKeyDown={onRailKeyDown}
        >
          <div className="pg-svr-track">
            <div className="pg-svr-fill" style={{ width: `${progressPct}%` }} />
          </div>
          <div className="pg-svr-ticks" aria-hidden="true">
            {safeSlides.map((s, idx) => {
              const tickPos = safeSlides.length <= 1 ? 0 : (idx / (safeSlides.length - 1)) * 100;
              return (
                <span
                  key={`${s.title}-${idx}`}
                  className="pg-svr-tick"
                  data-active={idx === currentSlideIdx}
                  style={{ left: `${tickPos}%` }}
                />
              );
            })}
          </div>
          <span className="pg-svr-thumb" style={{ left: `${progressPct}%` }} aria-hidden="true" />
        </div>

        <div className="pg-svr-controls">
          <div className="pg-svr-btn-row">
            <button
              type="button"
              className="pg-svr-btn pg-svr-btn--primary"
              onClick={onTogglePlaying}
            >
              {playing ? 'Stop narration' : 'Play narration'}
            </button>
            <button
              type="button"
              className="pg-svr-btn"
              disabled={currentSlideIdx <= 0}
              onClick={() => commitFrame((currentSlideIdx - 1) * framesPerSlide + Math.floor(framesPerSlide * 0.65))}
            >
              Previous
            </button>
            <button
              type="button"
              className="pg-svr-btn"
              disabled={currentSlideIdx >= safeSlides.length - 1}
              onClick={() => commitFrame((currentSlideIdx + 1) * framesPerSlide + Math.floor(framesPerSlide * 0.65))}
            >
              Next
            </button>
          </div>
          <span style={{ fontSize: 11.5, color: '#858585' }}>
            Drag stage or rail · Arrow keys step frames
          </span>
        </div>

        <div className="pg-svr-chapters" role="tablist" aria-label="Storyboard slides">
          {safeSlides.map((slide, idx) => (
            <button
              key={`${slide.title}-${idx}`}
              type="button"
              role="tab"
              className="pg-svr-chapter"
              aria-selected={idx === currentSlideIdx}
              aria-current={idx === currentSlideIdx ? 'true' : undefined}
              onClick={() => commitFrame(idx * framesPerSlide + Math.floor(framesPerSlide * 0.65))}
            >
              {idx + 1}. {slide.title}
            </button>
          ))}
        </div>

        <p className="pg-svr-narration">{currentSlide.narration}</p>
      </div>
    </div>
  );
}

export default ScrubbableVideoReveal;
