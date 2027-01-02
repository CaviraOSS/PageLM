'use client';

/* ══ AI Image Loading Animation — Original PageLM recreation ═══════════════
 * Clean-room original implementation matching the observable choreography of
 * https://ui.wensity.com/components/ai-image-generator:
 *   1. Dark AMOLED stage with a 3D perspective receding dot-grid floor
 *   2. Dots lift from the floor into a suspended neutral swirling cloud while
 *      the real backend job runs (asymptotic progress, never faking 100%)
 *   3. When the real image arrives, an offscreen canvas samples its true RGB
 *      pixels; particles shift to sampled colors and converge into the picture
 *   4. Crisp final image crossfades in cleanly, rAF halts, header reads Ready.
 * Stops immediately on cancel/error/unmount; pauses on hidden tabs; honours
 * prefers-reduced-motion and Low-Resource mode.
 */

import './ai-image-generator.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, X } from 'lucide-react';

export type AiImageStatus = 'idle' | 'generating' | 'revealing' | 'ready' | 'error' | 'cancelled';

export interface AiImageGeneratorProps {
  /** Lifecycle status bound to a real generation job. */
  status: AiImageStatus;
  /** Real arrived image URL (SVG blob URL, data URL, or same-origin URL). */
  imageSrc?: string | null;
  imageAlt?: string;
  /** Aspect ratio width/height (e.g. 16 / 9 for slides, 4 / 3 or 0.75 for posters). */
  aspectRatio?: number;
  /** Object fit mode for sampling and displaying the final graphic. */
  fit?: 'cover' | 'contain';
  /** Header copy while running (shimmering). */
  label?: string;
  /** Header copy once revealed. */
  readyLabel?: string;
  /** Optional error copy when status === 'error'. */
  errorMessage?: string;
  /** Neutral hex tint for particles prior to image pixel sampling. */
  shade?: string;
  /** Optional external real progress (0..100). Omit to use smooth asymptotic wait + true reveal completion. */
  progress?: number | null;
  /** Real cancel callback (wired to AbortController.abort()). */
  onCancel?: () => void;
  /** Optional dismiss button shown once status === 'ready' (e.g. to close preview and edit on canvas). */
  onDismiss?: () => void;
  dismissLabel?: string;
  /** Fires once the convergence reveal completes and the sharp image is visible. */
  onRevealComplete?: () => void;
  /** Force reduced motion (in addition to OS prefers-reduced-motion). */
  reducedMotion?: boolean;
  /** Compact density for smaller preview slots. */
  compact?: boolean;
  className?: string;
}

interface Particle {
  // Floor perspective coordinates (normalized 0..1)
  fx: number;
  fy: number;
  fAlpha: number;
  // Swirling cloud anchor (normalized 0..1)
  cx: number;
  cy: number;
  phase: number;
  speed: number;
  orbitR: number;
  // Target image grid position (normalized 0..1)
  tx: number;
  ty: number;
  // Stagger delays (0..1)
  liftDelay: number;
  settleDelay: number;
  size: number;
  // Sampled target RGB once real image arrives
  r: number;
  g: number;
  b: number;
  lum: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [242, 237, 226];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeInOutQuad(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildParticles(cols: number, rows: number): Particle[] {
  const rand = seededRand(20270102);
  const particles: Particle[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      // Normalized grid coordinates for final image sampling
      const u = (col + 0.5) / cols;
      const v = (row + 0.5) / rows;
      const jx = (rand() - 0.5) * (0.55 / cols);
      const jy = (rand() - 0.5) * (0.55 / rows);
      const tx = clamp01(u + jx);
      const ty = clamp01(v + jy);

      // Perspective receding floor projection in lower ~40% of stage:
      // depth z = 0 (foreground bottom) .. 1 (distant horizon)
      const z = 1 - row / Math.max(1, rows - 1);
      const lateral = (col / Math.max(1, cols - 1)) * 2 - 1; // -1..1
      const perspScale = 1 / (1 + z * 1.48);
      const fx = 0.5 + lateral * 0.52 * perspScale;
      const fy = 0.62 + 0.36 * perspScale;
      const fAlpha = 0.28 + 0.68 * (1 - z * 0.72);

      // Organic cloud target (slightly denser toward center, fills frame)
      const angle = rand() * Math.PI * 2;
      const radial = Math.pow(rand(), 0.68);
      const cx = clamp01(0.5 + Math.cos(angle) * radial * 0.49);
      const cy = clamp01(0.5 + Math.sin(angle) * radial * 0.49);

      particles.push({
        fx,
        fy,
        fAlpha,
        cx,
        cy,
        phase: rand() * Math.PI * 2,
        speed: 0.7 + rand() * 0.9,
        orbitR: 0.008 + rand() * 0.022,
        tx,
        ty,
        // Foreground dots lift slightly earlier than distant horizon dots
        liftDelay: clamp01((1 - z) * 0.45 + rand() * 0.35),
        settleDelay: clamp01(rand() * 0.32),
        size: 1.05 + rand() * 0.95,
        r: 242,
        g: 237,
        b: 226,
        lum: 0.85,
      });
    }
  }
  return particles;
}

function useReducedMotion(force?: boolean): boolean {
  const [osReduced, setOsReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setOsReduced(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);
  return Boolean(force || osReduced);
}

export function AiImageGenerator({
  status,
  imageSrc,
  imageAlt = 'Generated visual',
  aspectRatio = 16 / 10,
  fit = 'contain',
  label = 'Creating image',
  readyLabel = 'Image ready',
  errorMessage,
  shade = '#f2ede2',
  progress: externalProgress = null,
  onCancel,
  onDismiss,
  dismissLabel = 'Done',
  onRevealComplete,
  reducedMotion,
  compact = false,
  className,
}: AiImageGeneratorProps) {
  const reduce = useReducedMotion(reducedMotion);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onRevealCompleteRef = useRef(onRevealComplete);
  onRevealCompleteRef.current = onRevealComplete;

  const [elapsedSec, setElapsedSec] = useState(0);
  const [displayPct, setDisplayPct] = useState(0);
  const [revealRatio, setRevealRatio] = useState(0);
  const [imageReadyForDom, setImageReadyForDom] = useState(false);
  const [sampledOk, setSampledOk] = useState(false);

  const particlesRef = useRef<Particle[] | null>(null);
  const startedAtRef = useRef<number>(0);
  const revealStartAtRef = useRef<number>(0);
  const basePctAtRevealRef = useRef<number>(48);
  const revealDoneNotifiedRef = useRef<boolean>(false);
  const sampledSrcRef = useRef<string | null>(null);
  const shadeRgb = useMemo(() => hexToRgb(shade), [shade]);

  const active = status === 'generating' || status === 'revealing';

  // Reset timers whenever a fresh generation job starts.
  useEffect(() => {
    if (status === 'generating') {
      startedAtRef.current = performance.now();
      revealStartAtRef.current = 0;
      revealDoneNotifiedRef.current = false;
      sampledSrcRef.current = null;
      setElapsedSec(0);
      setDisplayPct(2);
      setRevealRatio(0);
      setImageReadyForDom(false);
      setSampledOk(false);
    } else if (status === 'ready') {
      setDisplayPct(100);
      setRevealRatio(1);
      if (imageSrc) setImageReadyForDom(true);
    } else if (status === 'idle' || status === 'error' || status === 'cancelled') {
      setRevealRatio(0);
    }
  }, [status, imageSrc]);

  // Track real elapsed seconds while active.
  useEffect(() => {
    if (!active) return;
    if (!startedAtRef.current) startedAtRef.current = performance.now();
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((performance.now() - startedAtRef.current) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [active]);

  // Sample real image pixels into the particle array as soon as imageSrc arrives during 'revealing'.
  useEffect(() => {
    if (!imageSrc || (status !== 'revealing' && status !== 'ready')) return;
    if (sampledSrcRef.current === imageSrc) {
      if (status === 'revealing') {
        if (reduce) {
          setDisplayPct(100);
          setRevealRatio(1);
          if (!revealDoneNotifiedRef.current) {
            revealDoneNotifiedRef.current = true;
            onRevealCompleteRef.current?.();
          }
          return;
        }
        revealDoneNotifiedRef.current = false;
        startedAtRef.current = performance.now();
        revealStartAtRef.current = performance.now() + 720;
        basePctAtRevealRef.current = 24;
        setElapsedSec(0);
        setDisplayPct(4);
        setRevealRatio(0);
      }
      return;
    }

    let cancelled = false;
    const img = new Image();
    if (!imageSrc.startsWith('blob:') && !imageSrc.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }

    img.onload = () => {
      if (cancelled) return;
      sampledSrcRef.current = imageSrc;
      setImageReadyForDom(true);

      // Under reduced motion, immediately jump to final revealed state with no particle loop.
      if (reduce) {
        setDisplayPct(100);
        setRevealRatio(1);
        if (!revealDoneNotifiedRef.current && status === 'revealing') {
          revealDoneNotifiedRef.current = true;
          onRevealCompleteRef.current?.();
        }
        return;
      }

      // Sample RGB pixels onto a compact offscreen canvas
      try {
        const sampleW = 160;
        const sampleH = Math.max(80, Math.round(sampleW / Math.max(0.4, aspectRatio)));
        const off = document.createElement('canvas');
        off.width = sampleW;
        off.height = sampleH;
        const ctx = off.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, sampleW, sampleH);
          const iw = img.naturalWidth || sampleW;
          const ih = img.naturalHeight || sampleH;
          const scale =
            fit === 'cover'
              ? Math.max(sampleW / iw, sampleH / ih)
              : Math.min(sampleW / iw, sampleH / ih);
          const dw = iw * scale;
          const dh = ih * scale;
          const dx = (sampleW - dw) / 2;
          const dy = (sampleH - dh) / 2;
          ctx.drawImage(img, dx, dy, dw, dh);
          const data = ctx.getImageData(0, 0, sampleW, sampleH).data;

          if (!particlesRef.current) {
            particlesRef.current = buildParticles(compact ? 36 : 48, compact ? 26 : 36);
          }
          for (const p of particlesRef.current) {
            const px = Math.min(sampleW - 1, Math.max(0, Math.floor(p.tx * sampleW)));
            const py = Math.min(sampleH - 1, Math.max(0, Math.floor(p.ty * sampleH)));
            const idx = (py * sampleW + px) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            p.r = r;
            p.g = g;
            p.b = b;
            p.lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          }
          setSampledOk(true);
        }
      } catch {
        // Cross-origin taint or SVG raster edge case: fall back smoothly to tinted convergence + crisp crossfade.
        setSampledOk(false);
      }

      if (status === 'revealing') {
        // Give the floor-to-cloud lift a brief visible beat even if local synthesis answered in <30ms
        const sinceStart = startedAtRef.current ? performance.now() - startedAtRef.current : 0;
        const liftLeadMs = sinceStart < 500 ? 620 : 0;
        if (!startedAtRef.current) startedAtRef.current = performance.now();
        revealStartAtRef.current = performance.now() + liftLeadMs;
        basePctAtRevealRef.current = Math.max(20, Math.min(76, displayPct || 28));
      }
    };

    img.onerror = () => {
      if (cancelled) return;
      setSampledOk(false);
      if (status === 'revealing' && !revealDoneNotifiedRef.current) {
        revealDoneNotifiedRef.current = true;
        onRevealCompleteRef.current?.();
      }
    };

    img.src = imageSrc;
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageSrc, status, reduce, aspectRatio, fit, compact]);

  // Main 2D canvas particle rAF simulation — runs ONLY while status is 'generating' or 'revealing' and !reduce.
  useEffect(() => {
    if (!active || reduce) return;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!particlesRef.current) {
      particlesRef.current = buildParticles(compact ? 36 : 48, compact ? 26 : 36);
    }
    const particles = particlesRef.current;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let lastPctCommit = 0;

    const resize = () => {
      const rect = stage.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(stage);

    const REVEAL_MS = 1450;

    const frame = (now: number) => {
      if (document.hidden) {
        rafId = window.requestAnimationFrame(frame);
        return;
      }

      const elapsedMs = Math.max(0, now - (startedAtRef.current || now));
      const tSec = elapsedMs / 1000;

      // Lift from perspective floor into floating swarm over the first 2.2s
      const liftGlobal = clamp01(tSec / 2.2);

      // Reveal convergence (0..1) runs ONLY after the real image arrives and the brief floor-lift beat completes
      let conv = 0;
      if (status === 'revealing' && revealStartAtRef.current > 0 && now >= revealStartAtRef.current) {
        conv = clamp01((now - revealStartAtRef.current) / REVEAL_MS);
      }

      // Compute honest progress readout
      let nextPct: number;
      if (typeof externalProgress === 'number' && Number.isFinite(externalProgress) && status === 'generating') {
        nextPct = Math.max(1, Math.min(96, Math.round(externalProgress)));
      } else if (status === 'generating' || (status === 'revealing' && now < revealStartAtRef.current)) {
        // Smooth asymptotic approach while awaiting real server completion or lifting from the perspective floor
        nextPct = Math.max(2, Math.min(74, Math.round(2 + 72 * (1 - Math.exp(-tSec / 4.2)))));
      } else {
        const startPct = basePctAtRevealRef.current;
        nextPct = Math.min(100, Math.round(startPct + (100 - startPct) * easeOutCubic(conv)));
      }

      if (now - lastPctCommit > 60 || nextPct === 100) {
        lastPctCommit = now;
        setDisplayPct(nextPct);
        if (status === 'revealing') setRevealRatio(conv);
      }

      // Paint pure AMOLED #000 ground
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);

      const [sr, sg, sb] = shadeRgb;
      const colorMix = easeInOutQuad(clamp01((conv - 0.08) / 0.62));
      const baseDotRadius = Math.max(1.05, Math.min(2.15, width / 380));

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        // 1) Floor → floating swarm interpolation
        const pLift = easeOutCubic(clamp01((liftGlobal - p.liftDelay * 0.65) / 0.45));

        // Gentle organic drift inside the floating cloud
        const driftX = Math.cos(tSec * p.speed + p.phase) * p.orbitR;
        const driftY = Math.sin(tSec * p.speed * 0.85 + p.phase * 1.3) * p.orbitR;
        const swarmX = p.cx + driftX;
        const swarmY = p.cy + driftY;

        let nx = p.fx + (swarmX - p.fx) * pLift;
        let ny = p.fy + (swarmY - p.fy) * pLift;

        // 2) Cloud → sampled target image convergence
        if (conv > 0) {
          const pSettle = easeOutCubic(clamp01((conv - p.settleDelay * 0.42) / 0.58));
          nx = nx + (p.tx - nx) * pSettle;
          ny = ny + (p.ty - ny) * pSettle;
        }

        // Color transition: neutral shade → true sampled pixel RGB
        let r = sr;
        let g = sg;
        let b = sb;
        let alpha = p.fAlpha * (1 - pLift) + (0.45 + 0.5 * (0.5 + 0.5 * Math.sin(tSec * 2.2 + p.phase))) * pLift;

        if (conv > 0 && sampledOk) {
          r = Math.round(sr + (p.r - sr) * colorMix);
          g = Math.round(sg + (p.g - sg) * colorMix);
          b = Math.round(sb + (p.b - sb) * colorMix);
          // Slightly dim pitch-black image pixels as dots settle so highlights sparkle vividly
          const settledAlpha = Math.max(0.14, Math.min(0.98, 0.25 + p.lum * 0.8));
          alpha = alpha * (1 - colorMix) + settledAlpha * colorMix;
        }

        const radius = baseDotRadius * p.size * (1 - 0.15 * conv);
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(nx * width, ny * height, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      if (status === 'revealing' && conv >= 1) {
        if (!revealDoneNotifiedRef.current) {
          revealDoneNotifiedRef.current = true;
          setRevealRatio(1);
          setDisplayPct(100);
          onRevealCompleteRef.current?.();
        }
        return; // Halt rAF loop once reveal finishes
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [active, reduce, status, shadeRgb, externalProgress, compact, sampledOk]);

  if (status === 'idle') return null;

  const ringCirc = 2 * Math.PI * 5.2;
  const ringOffset = ringCirc * (1 - clamp01(displayPct / 100));

  const glowOpacity =
    status === 'revealing' && imageReadyForDom
      ? clamp01((revealRatio - 0.42) / 0.42) * 0.55
      : 0;

  const finalOpacity =
    status === 'ready'
      ? 1
      : status === 'revealing' && imageReadyForDom
        ? clamp01((revealRatio - 0.72) / 0.28)
        : 0;

  const canvasOpacity =
    status === 'ready'
      ? 0
      : status === 'revealing'
        ? 1 - clamp01((revealRatio - 0.76) / 0.24)
        : 1;

  return (
    <div
      className={`aig-root${className ? ` ${className}` : ''}`}
      data-status={status}
      aria-live="polite"
    >
      <div className="aig-header">
        <div className="aig-status">
          {status === 'ready' && (
            <>
              <span className="aig-status-dot is-ready" aria-hidden="true">
                <Check size={11} strokeWidth={2.5} />
              </span>
              <span>{readyLabel}</span>
            </>
          )}
          {(status === 'generating' || status === 'revealing') && (
            <span className="aig-shimmer">{label}</span>
          )}
          {status === 'error' && (
            <>
              <span className="aig-status-dot is-error" aria-hidden="true">
                <AlertCircle size={12} strokeWidth={2.1} />
              </span>
              <span>{errorMessage || 'Generation failed'}</span>
            </>
          )}
          {status === 'cancelled' && (
            <>
              <span className="aig-status-dot is-cancelled" aria-hidden="true">
                <X size={11} strokeWidth={2.2} />
              </span>
              <span>Generation cancelled</span>
            </>
          )}
        </div>

        <div className="aig-meta">
          {status === 'generating' && onCancel && (
            <button type="button" className="aig-cancel" onClick={onCancel}>
              <X size={12} strokeWidth={2} aria-hidden="true" />
              Cancel
            </button>
          )}
          {status === 'ready' && onDismiss && (
            <button type="button" className="aig-cancel" onClick={onDismiss}>
              {dismissLabel}
            </button>
          )}
          <span className="aig-elapsed">{elapsedSec}s</span>
        </div>
      </div>

      <div
        ref={stageRef}
        className="aig-stage"
        style={{ aspectRatio: String(aspectRatio) }}
      >
        {imageSrc && (status === 'revealing' || status === 'ready') && (
          <>
            {!reduce && glowOpacity > 0.01 && (
              <img
                src={imageSrc}
                alt=""
                aria-hidden="true"
                className="aig-glow-img"
                style={{ objectFit: fit, opacity: glowOpacity }}
              />
            )}
            <img
              src={imageSrc}
              alt={imageAlt}
              className="aig-final-img"
              style={{ objectFit: fit, opacity: finalOpacity }}
            />
          </>
        )}

        {active && !reduce && (
          <canvas
            ref={canvasRef}
            className="aig-canvas"
            style={{ opacity: canvasOpacity }}
            aria-hidden="true"
          />
        )}

        {active && reduce && (
          <div className="aig-fallback" role="status">
            <div className="aig-fallback-grid" aria-hidden="true" />
            <span>{label}…</span>
          </div>
        )}

        {status === 'error' && (
          <div className="aig-fallback" role="alert">
            <span>{errorMessage || 'Could not generate visual. Adjust your prompt or try again.'}</span>
          </div>
        )}

        {status === 'cancelled' && (
          <div className="aig-fallback" role="status">
            <span>Stopped before completion. Ready for another run.</span>
          </div>
        )}

        {active && (
          <div className="aig-pill" aria-label={`Generation progress ${displayPct} percent`}>
            <svg className="aig-ring" viewBox="0 0 14 14" aria-hidden="true">
              <circle className="aig-ring-track" cx="7" cy="7" r="5.2" />
              <circle
                className="aig-ring-fill"
                cx="7"
                cy="7"
                r="5.2"
                strokeDasharray={ringCirc}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <span>{displayPct}%</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default AiImageGenerator;
