'use client';

import * as React from 'react';

export type HandwritingTrigger = 'view' | 'mount';

export interface HandwritingAnimationProps {
  /** Outer host element tag. Default: "span". */
  as?: keyof React.JSX.IntrinsicElements;
  /** Phrase to draw progressively in cursive strokes. */
  text: string;
  /** Total stroke animation duration in seconds. Default: 2.6. */
  duration?: number;
  /** Pen stroke width in px at a 100px nominal em-height. Default: 2.4. */
  strokeWidth?: number;
  /** Replay the stroke draw whenever the element re-enters the viewport. Default: false. */
  replayOnView?: boolean;
  /** Delay before the first stroke starts, in seconds. Default: 0. */
  delay?: number;
  /** Forward slant in degrees. Default: 10. */
  slant?: number;
  /** Start on mount or when scrolled into view. Default: "view". */
  trigger?: HandwritingTrigger;
  /** Force instant static completion (e.g. from app-level reduced motion). */
  reducedMotion?: boolean;
  /** Fired once the final stroke completes. */
  onComplete?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Original PageLM single-line cursive vector alphabet on a 100-unit x-height
 * grid (baseline y = 0, x-height y = -92, ascender y = -195, descender y = 90).
 * Each glyph defines horizontal advance, primary pen strokes, and optional
 * delayed accent strokes (dots and crossbars drawn after the word finishes).
 */
type GlyphDef = {
  advance: number;
  strokes: readonly string[];
  extras?: readonly string[];
};

const ALPHABET: Record<string, GlyphDef> = {
  // Uppercase
  A: { advance: 118, strokes: ['M 12,0 C 26,-62 46,-142 62,-190 C 76,-140 94,-58 106,0'], extras: ['M 28,-66 C 52,-70 78,-70 98,-64'] },
  B: { advance: 114, strokes: ['M 22,-188 L 16,0', 'M 22,-184 C 66,-194 96,-172 92,-136 C 88,-108 58,-96 24,-96 C 68,-96 100,-76 96,-38 C 92,-4 58,4 18,-2'] },
  C: { advance: 98, strokes: ['M 92,-154 C 82,-184 58,-194 36,-184 C 12,-170 4,-126 6,-78 C 8,-26 24,4 54,2 C 74,0 88,-14 96,-32'] },
  D: { advance: 118, strokes: ['M 22,-188 L 16,0', 'M 14,-184 C 64,-196 108,-162 106,-94 C 104,-28 66,6 16,-2'] },
  E: { advance: 96, strokes: ['M 88,-162 C 76,-188 52,-194 32,-182 C 14,-170 12,-138 22,-116 C 32,-98 54,-94 74,-96 C 36,-96 10,-72 10,-36 C 10,-4 32,6 60,2 C 76,0 88,-12 94,-28'] },
  F: { advance: 98, strokes: ['M 92,-186 C 64,-192 38,-188 26,-176 L 16,0'], extras: ['M 18,-98 C 44,-100 66,-100 84,-98'] },
  G: { advance: 110, strokes: ['M 94,-154 C 84,-184 58,-194 36,-182 C 12,-168 6,-122 8,-74 C 10,-22 28,4 56,2 C 78,0 92,-18 96,-52 C 98,-72 86,-82 64,-82 L 96,-82 L 88,-2'] },
  H: { advance: 120, strokes: ['M 22,-188 L 14,0', 'M 98,-188 L 90,0'], extras: ['M 18,-96 C 46,-100 72,-100 94,-96'] },
  I: { advance: 66, strokes: ['M 16,-186 C 34,-188 50,-188 60,-186', 'M 38,-186 L 28,0', 'M 10,0 C 26,2 44,2 58,-2'] },
  J: { advance: 86, strokes: ['M 68,-186 L 56,-12 C 54,36 38,68 18,64 C 4,60 -2,44 6,28'] },
  K: { advance: 114, strokes: ['M 22,-188 L 14,0', 'M 98,-184 C 72,-152 44,-118 20,-96 C 48,-82 76,-42 104,-6'] },
  L: { advance: 96, strokes: ['M 44,-188 C 36,-142 26,-62 18,-10 C 16,2 28,4 48,0 C 66,-4 82,-10 94,-24'] },
  M: { advance: 158, strokes: ['M 12,0 C 22,-66 34,-140 44,-188 C 54,-138 66,-72 76,-34 C 92,-82 112,-140 128,-188 C 134,-132 140,-56 146,-6 C 148,2 154,-8 158,-22'] },
  N: { advance: 122, strokes: ['M 14,0 C 22,-64 32,-138 40,-188 C 60,-130 82,-64 102,-4 C 108,-66 114,-132 120,-188'] },
  O: { advance: 112, strokes: ['M 64,-188 C 30,-192 8,-148 8,-88 C 8,-28 28,4 58,2 C 92,0 108,-46 106,-106 C 104,-158 84,-186 58,-186'] },
  P: { advance: 102, strokes: ['M 24,-188 L 14,0', 'M 14,-174 C 34,-192 78,-196 92,-166 C 106,-138 90,-96 56,-90 C 40,-86 24,-88 18,-92'] },
  Q: { advance: 114, strokes: ['M 64,-188 C 30,-192 8,-148 8,-88 C 8,-28 28,4 58,2 C 92,0 108,-46 106,-106 C 104,-158 84,-186 58,-186'], extras: ['M 68,-34 C 84,-16 98,0 112,12'] },
  R: { advance: 112, strokes: ['M 22,-188 L 14,0', 'M 16,-178 C 44,-194 90,-192 94,-154 C 98,-122 68,-98 22,-94 C 52,-88 76,-48 104,-8'] },
  S: { advance: 96, strokes: ['M 88,-162 C 78,-188 52,-194 32,-180 C 14,-166 14,-136 32,-116 C 50,-98 86,-82 88,-44 C 90,-8 62,6 32,2 C 16,0 6,-10 4,-22'] },
  T: { advance: 102, strokes: ['M 10,-184 C 38,-190 70,-190 98,-184', 'M 54,-186 L 40,0'] },
  U: { advance: 114, strokes: ['M 20,-186 C 16,-116 14,-48 24,-18 C 34,8 66,8 82,-22 C 94,-48 100,-118 104,-186 L 96,-12 C 96,4 106,4 114,-18'] },
  V: { advance: 110, strokes: ['M 14,-186 C 28,-116 42,-48 54,0 C 70,-54 90,-124 106,-186'] },
  W: { advance: 158, strokes: ['M 10,-186 C 18,-112 28,-40 40,-2 C 56,-56 72,-118 82,-158 C 92,-112 104,-46 116,-2 C 132,-56 146,-126 156,-186'] },
  X: { advance: 108, strokes: ['M 18,-184 C 46,-122 74,-62 100,0', 'M 98,-184 C 70,-122 42,-62 12,0'] },
  Y: { advance: 106, strokes: ['M 16,-186 C 32,-142 46,-104 58,-80 C 74,-114 90,-152 102,-186', 'M 58,-80 L 42,0'] },
  Z: { advance: 100, strokes: ['M 14,-184 C 44,-188 72,-188 94,-184 C 66,-124 38,-60 10,0 C 40,2 70,2 98,-2'] },

  // Lowercase (cursive baseline join at y = -28)
  a: { advance: 82, strokes: ['M 60,-78 C 52,-94 34,-96 20,-82 C 6,-66 4,-32 14,-10 C 24,8 46,2 58,-28 C 62,-42 64,-68 62,-86 L 58,-18 C 58,4 70,4 82,-28'] },
  b: { advance: 78, strokes: ['M 0,-28 C 14,-74 36,-154 34,-188 C 32,-206 16,-204 16,-178 L 14,-22 C 14,4 32,6 48,-8 C 62,-22 66,-56 54,-78 C 44,-92 26,-84 22,-64 C 20,-50 38,-36 78,-48'] },
  c: { advance: 66, strokes: ['M 58,-76 C 48,-94 28,-96 16,-80 C 4,-62 4,-26 16,-8 C 28,8 50,2 66,-28'] },
  d: { advance: 84, strokes: ['M 60,-78 C 50,-94 32,-96 18,-80 C 6,-64 4,-28 14,-8 C 24,8 46,2 58,-28 C 64,-64 70,-138 72,-196 L 60,-20 C 58,4 72,4 84,-28'] },
  e: { advance: 66, strokes: ['M 0,-28 C 18,-40 50,-56 50,-76 C 50,-92 38,-96 26,-90 C 10,-80 4,-48 10,-20 C 16,4 36,6 52,-8 C 58,-14 62,-20 66,-28'] },
  f: { advance: 58, strokes: ['M 4,-28 C 18,-76 42,-154 42,-186 C 42,-206 24,-206 22,-180 L 14,52 C 12,86 30,90 36,62 C 40,42 28,8 16,-8 C 30,-8 44,-14 58,-28'] },
  g: { advance: 82, strokes: ['M 60,-78 C 50,-94 32,-96 18,-80 C 6,-64 4,-28 14,-8 C 24,8 46,2 58,-28 L 62,-84 L 52,48 C 48,86 30,96 16,86 C 4,76 6,54 22,36 C 38,18 64,-8 82,-28'] },
  h: { advance: 84, strokes: ['M 0,-28 C 14,-74 36,-154 34,-188 C 32,-206 16,-204 16,-178 L 12,0 C 18,-48 30,-92 48,-92 C 60,-92 64,-76 62,-54 L 58,-18 C 58,4 72,4 84,-28'] },
  i: { advance: 44, strokes: ['M 0,-28 C 10,-48 18,-70 22,-90 L 18,-18 C 18,4 32,4 44,-28'], extras: ['M 24,-128 L 26,-126'] },
  j: { advance: 48, strokes: ['M 0,-28 C 10,-48 18,-70 22,-90 L 14,48 C 10,84 -4,94 -16,84 C -24,76 -20,56 -6,40 C 10,20 32,-8 48,-28'], extras: ['M 24,-128 L 26,-126'] },
  k: { advance: 78, strokes: ['M 0,-28 C 14,-74 36,-154 34,-188 C 32,-206 16,-204 16,-178 L 12,0 C 20,-48 36,-92 52,-90 C 64,-88 62,-68 48,-58 C 38,-50 26,-48 20,-48 C 38,-46 50,-32 54,-16 C 58,4 68,4 78,-28'] },
  l: { advance: 48, strokes: ['M 0,-28 C 14,-74 36,-154 34,-188 C 32,-206 16,-204 16,-178 L 14,-18 C 14,4 32,4 48,-28'] },
  m: { advance: 122, strokes: ['M 0,-28 C 10,-52 16,-78 20,-90 L 14,0 C 20,-50 32,-92 48,-92 C 60,-92 64,-74 60,-46 L 56,0 C 62,-50 74,-92 90,-92 C 102,-92 104,-74 102,-50 L 98,-18 C 98,4 110,4 122,-28'] },
  n: { advance: 86, strokes: ['M 0,-28 C 10,-52 16,-78 20,-90 L 14,0 C 20,-50 32,-92 50,-92 C 62,-92 66,-74 62,-48 L 58,-18 C 58,4 72,4 86,-28'] },
  o: { advance: 76, strokes: ['M 54,-82 C 42,-96 22,-94 12,-76 C 2,-56 4,-20 18,-4 C 32,10 54,0 60,-28 C 66,-54 60,-78 48,-84 C 54,-66 64,-52 76,-48'] },
  p: { advance: 82, strokes: ['M 0,-28 C 10,-52 18,-78 22,-92 L 10,82 L 18,-52 C 26,-84 44,-94 58,-86 C 72,-78 72,-44 60,-18 C 50,2 30,4 20,-10 C 32,2 62,-6 82,-28'] },
  q: { advance: 82, strokes: ['M 60,-78 C 50,-94 32,-96 18,-80 C 6,-64 4,-28 14,-8 C 24,8 46,2 58,-28 L 62,-84 L 50,82 C 56,54 68,6 82,-28'] },
  r: { advance: 66, strokes: ['M 0,-28 C 12,-50 22,-78 26,-92 C 30,-78 46,-76 54,-88 C 46,-62 42,-36 42,-16 C 42,4 54,4 66,-28'] },
  s: { advance: 64, strokes: ['M 0,-28 C 14,-50 28,-74 36,-92 C 44,-74 56,-48 52,-22 C 48,4 22,8 12,-8 C 24,2 48,-6 64,-28'] },
  t: { advance: 56, strokes: ['M 0,-28 C 12,-66 24,-128 30,-166 L 20,-18 C 20,4 38,4 56,-28'], extras: ['M 8,-122 C 24,-124 40,-124 52,-120'] },
  u: { advance: 84, strokes: ['M 0,-28 C 10,-50 18,-72 22,-90 L 18,-22 C 18,4 36,6 50,-16 C 58,-30 64,-58 66,-90 L 60,-18 C 60,4 72,4 84,-28'] },
  v: { advance: 74, strokes: ['M 0,-28 C 10,-52 16,-78 20,-90 C 24,-54 30,-16 38,0 C 50,-24 62,-58 68,-88 C 66,-68 68,-54 74,-48'] },
  w: { advance: 112, strokes: ['M 0,-28 C 8,-52 14,-76 18,-90 C 20,-50 26,-16 34,0 C 44,-24 54,-56 60,-84 C 62,-48 68,-16 76,0 C 88,-24 100,-58 106,-88 C 104,-68 106,-54 112,-48'] },
  x: { advance: 74, strokes: ['M 8,-86 C 28,-56 48,-24 64,0'], extras: ['M 64,-86 C 44,-56 24,-24 8,0'] },
  y: { advance: 82, strokes: ['M 0,-28 C 10,-50 18,-72 22,-90 L 18,-24 C 18,4 38,4 52,-20 C 58,-34 64,-62 66,-90 L 54,48 C 50,86 32,96 18,86 C 6,76 8,54 24,36 C 40,18 64,-8 82,-28'] },
  z: { advance: 70, strokes: ['M 6,-78 C 24,-92 44,-92 58,-84 C 42,-58 26,-28 12,-2 C 30,-4 52,-10 70,-28'] },

  // Digits & punctuation
  '0': { advance: 84, strokes: ['M 48,-164 C 22,-164 8,-126 8,-78 C 8,-28 22,4 46,2 C 70,0 82,-38 80,-90 C 78,-136 66,-164 46,-164'] },
  '1': { advance: 60, strokes: ['M 18,-134 C 28,-146 38,-158 44,-166 L 34,0'] },
  '2': { advance: 82, strokes: ['M 16,-136 C 28,-164 62,-168 72,-140 C 80,-116 58,-80 12,0 L 78,-2'] },
  '3': { advance: 82, strokes: ['M 18,-146 C 34,-168 68,-166 72,-136 C 76,-112 56,-92 34,-86 C 62,-84 78,-62 74,-30 C 70,2 38,8 14,-8'] },
  '4': { advance: 86, strokes: ['M 64,-164 L 12,-54 L 82,-54', 'M 64,-164 L 54,0'] },
  '5': { advance: 82, strokes: ['M 76,-162 L 26,-162 L 18,-96 C 46,-106 78,-88 76,-46 C 74,-6 44,8 14,-8'] },
  '6': { advance: 82, strokes: ['M 66,-160 C 32,-154 12,-108 12,-52 C 12,-8 32,6 54,2 C 74,-2 82,-30 74,-54 C 66,-76 40,-80 16,-56'] },
  '7': { advance: 82, strokes: ['M 14,-162 L 78,-162 L 30,0'] },
  '8': { advance: 82, strokes: ['M 48,-164 C 24,-164 16,-142 22,-120 C 30,-94 74,-78 74,-38 C 74,-6 52,6 32,2 C 10,-2 6,-32 18,-58 C 32,-86 72,-102 72,-136 C 72,-156 60,-164 46,-164'] },
  '9': { advance: 82, strokes: ['M 72,-118 C 66,-150 44,-168 24,-154 C 6,-140 8,-102 26,-88 C 44,-74 66,-86 74,-114 L 56,0'] },
  '.': { advance: 30, strokes: ['M 14,-10 L 16,-8'] },
  ',': { advance: 32, strokes: ['M 16,-14 C 18,-2 14,12 8,22'] },
  '!': { advance: 36, strokes: ['M 24,-176 L 16,-44'], extras: ['M 14,-10 L 16,-8'] },
  '?': { advance: 74, strokes: ['M 16,-148 C 26,-176 62,-176 66,-144 C 70,-118 46,-96 36,-76 L 34,-46'], extras: ['M 32,-10 L 34,-8'] },
  "'": { advance: 32, strokes: ['M 20,-182 C 18,-166 14,-154 10,-144'] },
  '-': { advance: 54, strokes: ['M 10,-62 L 46,-62'] },
};

const WORD_GAP = 64;
const VIEW_TOP = -224;
const VIEW_BOTTOM = 114;
const VIEW_HEIGHT = VIEW_BOTTOM - VIEW_TOP;

type LaidOutStroke = {
  id: string;
  d: string;
  wordIndex: number;
  isExtra: boolean;
};

type LaidOutPhrase = {
  width: number;
  strokes: LaidOutStroke[];
};

function normalizePhrase(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014]/g, '-')
    .trim();
}

function translatePath(d: string, dx: number): string {
  const tokens = d.match(/[MLC]|-?\d+(?:\.\d+)?/g);
  if (!tokens) return d;
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const cmd = tokens[i++];
    out.push(cmd);
    const pairs = cmd === 'C' ? 3 : 1;
    for (let p = 0; p < pairs && i + 1 < tokens.length; p++) {
      const x = Number(tokens[i++]) + dx;
      const y = Number(tokens[i++]);
      out.push(`${Number(x.toFixed(1))},${Number(y.toFixed(1))}`);
    }
  }
  return out.join(' ');
}

function layoutPhrase(text: string): LaidOutPhrase {
  const words = normalizePhrase(text).split(/\s+/).filter(Boolean);
  const strokes: LaidOutStroke[] = [];
  let cursor = 16;

  words.forEach((word, wordIndex) => {
    const wordExtras: string[] = [];
    for (let c = 0; c < word.length; c++) {
      const ch = word[c];
      const def = ALPHABET[ch] ?? ALPHABET[ch.toLowerCase()];
      if (!def) {
        cursor += 44;
        continue;
      }
      def.strokes.forEach((raw, sIdx) => {
        strokes.push({
          id: `w${wordIndex}-c${c}-s${sIdx}`,
          d: translatePath(raw, cursor),
          wordIndex,
          isExtra: false,
        });
      });
      if (def.extras) {
        def.extras.forEach(extra => wordExtras.push(translatePath(extra, cursor)));
      }
      cursor += def.advance;
    }
    wordExtras.forEach((d, eIdx) => {
      strokes.push({
        id: `w${wordIndex}-x${eIdx}`,
        d,
        wordIndex,
        isExtra: true,
      });
    });
    if (wordIndex < words.length - 1) cursor += WORD_GAP;
  });

  return { width: Math.max(80, cursor + 28), strokes };
}

function easePen(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

export function HandwritingAnimation({
  as = 'span',
  text,
  duration = 2.6,
  strokeWidth = 2.4,
  replayOnView = false,
  delay = 0,
  slant = 10,
  trigger = 'view',
  reducedMotion,
  onComplete,
  className,
  style,
}: HandwritingAnimationProps) {
  const hostRef = React.useRef<HTMLElement | null>(null);
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const [run, setRun] = React.useState(trigger === 'mount' ? 1 : 0);
  const [osReduced, setOsReduced] = React.useState(false);
  const armedRef = React.useRef(trigger !== 'mount');

  const onCompleteRef = React.useRef(onComplete);
  onCompleteRef.current = onComplete;

  React.useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setOsReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const isReduced = Boolean(reducedMotion) || osReduced;
  const layout = React.useMemo(() => layoutPhrase(text), [text]);

  React.useEffect(() => {
    if (isReduced) {
      setRun(1);
      return;
    }
    if (trigger === 'mount' && !replayOnView) {
      setRun(prev => prev || 1);
      return;
    }
    const host = hostRef.current;
    if (!host || typeof IntersectionObserver === 'undefined') {
      setRun(prev => prev || 1);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.intersectionRatio >= 0.3 && armedRef.current) {
          armedRef.current = false;
          setRun(prev => prev + 1);
          if (!replayOnView) observer.disconnect();
        } else if (!entry.isIntersecting && replayOnView && !armedRef.current) {
          armedRef.current = true;
          setRun(0);
        }
      },
      { threshold: [0, 0.3] },
    );
    observer.observe(host);
    return () => observer.disconnect();
  }, [trigger, replayOnView, isReduced]);

  React.useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const paths = Array.from(svg.querySelectorAll<SVGPathElement>('path[data-stroke]'));
    if (!paths.length) return;

    if (isReduced) {
      for (const path of paths) {
        path.style.visibility = 'visible';
        path.style.strokeDasharray = 'none';
        path.style.strokeDashoffset = '0';
      }
      if (run > 0) onCompleteRef.current?.();
      return;
    }

    if (run === 0) {
      for (const path of paths) path.style.visibility = 'hidden';
      return;
    }

    const lengths = paths.map(p => Math.max(2, p.getTotalLength()));
    const totalMs = Math.max(200, duration * 1000);
    const liftGapMs = Math.min(48, totalMs * 0.018);
    const wordGapMs = Math.min(110, totalMs * 0.045);

    const gaps: number[] = layout.strokes.map((s, idx) => {
      if (idx === 0) return 0;
      const prev = layout.strokes[idx - 1];
      if (s.wordIndex !== prev.wordIndex) return wordGapMs;
      return s.isExtra ? liftGapMs * 1.15 : liftGapMs * 0.45;
    });
    const gapSum = gaps.reduce((a, b) => a + b, 0);
    const drawBudget = Math.max(120, totalMs - Math.min(gapSum, totalMs * 0.28));
    const gapScale = gapSum > totalMs * 0.28 ? (totalMs * 0.28) / gapSum : 1;

    const weights = lengths.map(len => Math.pow(len, 0.86));
    const weightSum = weights.reduce((a, b) => a + b, 0) || 1;

    const spans: Array<{ start: number; span: number; length: number }> = [];
    let tCursor = delay * 1000;
    for (let i = 0; i < paths.length; i++) {
      tCursor += gaps[i] * gapScale;
      const span = (weights[i] / weightSum) * drawBudget;
      spans.push({ start: tCursor, span: Math.max(18, span), length: lengths[i] });
      tCursor += span;
    }
    const endMs = tCursor;

    for (let i = 0; i < paths.length; i++) {
      const len = lengths[i];
      paths[i].style.visibility = 'hidden';
      paths[i].style.strokeDasharray = `${len} ${len}`;
      paths[i].style.strokeDashoffset = `${len}`;
    }

    let rafId = 0;
    let startTime = 0;
    let finished = false;

    const frame = (now: number) => {
      if (!startTime) startTime = now;
      const elapsed = now - startTime;
      for (let i = 0; i < paths.length; i++) {
        const s = spans[i];
        const path = paths[i];
        if (elapsed < s.start) {
          path.style.visibility = 'hidden';
          continue;
        }
        path.style.visibility = 'visible';
        const p = (elapsed - s.start) / s.span;
        if (p >= 1) {
          path.style.strokeDasharray = 'none';
          path.style.strokeDashoffset = '0';
        } else {
          const eased = easePen(p);
          path.style.strokeDashoffset = String((1 - eased) * s.length);
        }
      }
      if (elapsed >= endMs) {
        if (!finished) {
          finished = true;
          onCompleteRef.current?.();
        }
        return;
      }
      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [run, layout, duration, delay, isReduced]);

  const Host = as as React.ElementType;
  const svgStroke = Math.max(1.2, strokeWidth * 2.55);
  const skewX = -Math.max(-22, Math.min(22, slant));

  return (
    <Host
      ref={hostRef}
      className={className}
      data-handwriting-reduced={isReduced ? 'true' : 'false'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        position: 'relative',
        lineHeight: 1,
        ...style,
      }}
    >
      <span
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          padding: 0,
          margin: -1,
          overflow: 'hidden',
          clip: 'rect(0, 0, 0, 0)',
          whiteSpace: 'nowrap',
          border: 0,
        }}
      >
        {text}
      </span>
      <svg
        ref={svgRef}
        aria-hidden="true"
        viewBox={`0 ${VIEW_TOP} ${layout.width} ${VIEW_HEIGHT}`}
        style={{
          height: '1.32em',
          width: 'auto',
          maxWidth: '100%',
          overflow: 'visible',
          display: 'block',
        }}
      >
        <g transform={`skewX(${skewX})`}>
          {layout.strokes.map(stroke => (
            <path
              key={stroke.id}
              data-stroke="true"
              d={stroke.d}
              fill="none"
              stroke="currentColor"
              strokeWidth={svgStroke}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </g>
      </svg>
    </Host>
  );
}

export default HandwritingAnimation;
