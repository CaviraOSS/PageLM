'use client';

import dynamic from 'next/dynamic';
import { useMemo } from 'react';
import type { LyricLine } from '@applemusic-like-lyrics/core';
import '@applemusic-like-lyrics/core/style.css';

const LyricPlayer = dynamic(
  () => import('@applemusic-like-lyrics/react').then(mod => mod.LyricPlayer),
  { ssr: false },
);

export type WordTiming = { text: string; start: number; end: number };

type Segment = { spk: 'A' | 'B'; md: string };

const plain = (md: string) =>
  md
    .replace(/\[[a-z][a-z ]*\]/g, ' ')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

function estimatedWords(md: string, start: number, end: number): WordTiming[] {
  const words = plain(md).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const span = Math.max(0.2, end - start);
  const weights = words.map(word => {
    const letters = Math.max(1, word.replace(/[^\p{L}\p{N}]/gu, '').length) + 1;
    const tail = word.slice(-1);
    return letters + ('.?!'.includes(tail) ? 4 : ',;:'.includes(tail) ? 2 : 0);
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  let elapsed = 0;
  return words.map((word, index) => {
    const from = start + (elapsed / total) * span;
    elapsed += weights[index];
    const to = start + (elapsed / total) * span;
    return { text: word, start: from, end: to };
  });
}

function timedWords(timings: WordTiming[]): WordTiming[] {
  const out: WordTiming[] = [];
  for (const item of timings) {
    const pieces = item.text.trim().split(/\s+/).filter(Boolean);
    if (!pieces.length) continue;
    if (pieces.length === 1) {
      out.push({ text: pieces[0], start: item.start, end: item.end });
      continue;
    }
    const total = pieces.reduce((sum, word) => sum + Math.max(1, word.length), 0) || 1;
    let elapsed = 0;
    for (const piece of pieces) {
      const from = item.start + (elapsed / total) * (item.end - item.start);
      elapsed += Math.max(1, piece.length);
      const to = item.start + (elapsed / total) * (item.end - item.start);
      out.push({ text: piece, start: from, end: to });
    }
  }
  return out;
}

export function buildLyricLines({
  segments,
  starts,
  duration,
  wordTimings,
}: {
  segments: Segment[];
  starts: number[];
  duration: number;
  wordTimings?: WordTiming[][];
}): LyricLine[] {
  return segments.map((segment, index) => {
    const start = starts[index] ?? 0;
    const next = starts[index + 1];
    const end = next !== undefined ? next : Math.max(duration, start + 0.5);
    const timestamped = wordTimings?.[index];
    const words = timestamped?.length
      ? timedWords(timestamped)
      : estimatedWords(segment.md, start, end);
    const lyricWords = words
      .map(word => ({
        word: word.text + ' ',
        startTime: Math.max(0, Math.round(word.start * 1000)),
        endTime: Math.max(1, Math.round(word.end * 1000)),
      }))
      .filter(word => word.word.length > 0);
    for (let i = 1; i < lyricWords.length; i++) {
      if (lyricWords[i].startTime < lyricWords[i - 1].endTime) {
        lyricWords[i].startTime = lyricWords[i - 1].endTime;
      }
      if (lyricWords[i].endTime <= lyricWords[i].startTime) {
        lyricWords[i].endTime = lyricWords[i].startTime + 1;
      }
    }
    const lineStart = lyricWords[0]?.startTime ?? Math.round(start * 1000);
    const lineEnd = lyricWords.at(-1)?.endTime ?? Math.round(end * 1000);
    return {
      words: lyricWords,
      translatedLyric: '',
      romanLyric: '',
      startTime: lineStart,
      endTime: Math.max(lineStart + 1, lineEnd),
      isBG: false,
      isDuet: segment.spk === 'B',
    };
  });
}

type AmllLyricsProps = {
  segments: Segment[];
  starts: number[];
  duration: number;
  wordTimings?: WordTiming[][];
  currentTime: number;
  playing: boolean;
  onSeekTime: (seconds: number) => void;
};

export default function AmllLyrics({
  segments,
  starts,
  duration,
  wordTimings,
  currentTime,
  playing,
  onSeekTime,
}: AmllLyricsProps) {
  const lines = useMemo(
    () => buildLyricLines({ segments, starts, duration, wordTimings }),
    [segments, starts, duration, wordTimings],
  );

  return (
    <div className="amll-lyrics-host">
      <LyricPlayer
        lyricLines={lines}
        currentTime={Math.max(0, Math.round(currentTime * 1000))}
        playing={playing}
        enableSpring
        enableBlur
        enableScale
        wordFadeWidth={0.65}
        alignAnchor="center"
        alignPosition={0.46}
        onLyricLineClick={event => {
          const line = lines[event.lineIndex];
          if (!line) return;
          const target = typeof event.clientX === 'number' ? document.elementFromPoint(event.clientX, event.clientY) : null;
          const lineEl = target?.closest('[data-amll-role="line"]');
          const wordEl = target?.closest('.FmKaba_emphasizeWrapper');
          if (lineEl && wordEl) {
            const wrappers = Array.from(lineEl.querySelectorAll('.FmKaba_emphasizeWrapper'));
            const word = line.words[wrappers.indexOf(wordEl)];
            if (word) {
              onSeekTime(word.startTime / 1000);
              return;
            }
          }
          onSeekTime(line.startTime / 1000);
        }}
      />
    </div>
  );
}
