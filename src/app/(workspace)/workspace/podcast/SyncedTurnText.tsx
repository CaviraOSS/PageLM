'use client';

import { memo, useMemo, type CSSProperties, type SyntheticEvent } from 'react';
import { formatTime } from '../../../../modules/audio/podcast-study.ts';

const CUE_SPLIT = /(\[[a-z][a-z ]*\])/g;
const CUE_SHAPE = /^\[[a-z][a-z ]*\]$/;

type CueToken = { kind: 'cue'; text: string };
type SpaceToken = { kind: 'space'; text: string };
type WordToken = {
  kind: 'word';
  text: string;
  index: number;
  time: number;
  end: number;
};
type Token = CueToken | SpaceToken | WordToken;
export type WordTiming = { text: string; start: number; end: number };

function buildTimedTokens(timings: WordTiming[]) {
  const tokens: Token[] = [];
  const words: WordToken[] = [];
  timings.forEach((item, index) => {
    const text = item.text.trim();
    if (!text) return;
    if (tokens.length) tokens.push({ kind: 'space', text: ' ' });
    const word: WordToken = {
      kind: 'word',
      text,
      index: words.length,
      time: item.start,
      end: item.end,
    };
    words.push(word);
    tokens.push(word);
  });
  return { tokens, words };
}

function buildTokens(md: string, start: number, end: number) {
  const tokens: Token[] = [];
  const words: WordToken[] = [];
  let wordIndex = 0;

  for (const part of md.split(CUE_SPLIT)) {
    if (!part) continue;
    if (CUE_SHAPE.test(part)) {
      tokens.push({ kind: 'cue', text: part.slice(1, -1) });
      continue;
    }
    for (const chunk of part.replace(/\*/g, '').split(/(\s+)/)) {
      if (!chunk) continue;
      if (/^\s+$/.test(chunk)) {
        tokens.push({ kind: 'space', text: chunk });
        continue;
      }
      const word: WordToken = {
        kind: 'word',
        text: chunk,
        index: wordIndex++,
        time: start,
        end,
      };
      words.push(word);
      tokens.push(word);
    }
  }

  const weights = words.map(word => {
    const letters = Math.max(1, word.text.replace(/[^\p{L}\p{N}]/gu, '').length) + 1;
    const tail = word.text.slice(-1);
    return letters + ('.?!'.includes(tail) ? 4 : ',;:'.includes(tail) ? 2 : 0);
  });
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  const span = Math.max(0, end - start);
  let elapsed = 0;
  words.forEach((word, index) => {
    const from = start + (elapsed / total) * span;
    elapsed += weights[index];
    const to = start + (elapsed / total) * span;
    word.time = from;
    word.end = to;
  });

  return { tokens, words };
}

type SyncedTurnTextProps = {
  md: string;
  start: number;
  end: number;
  timings?: WordTiming[];
  active: boolean;
  currentTime: number;
  onSeekTime: (seconds: number) => void;
};

function SyncedTurnTextComponent({
  md,
  start,
  end,
  timings,
  active,
  currentTime,
  onSeekTime,
}: SyncedTurnTextProps) {
  const { tokens, words } = useMemo(
    () => (timings && timings.length ? buildTimedTokens(timings) : buildTokens(md, start, end)),
    [md, start, end, timings],
  );

  let activeWord = -1;
  let wordProgress = 0;
  if (active && end > start && currentTime >= start && currentTime < end) {
    activeWord = words.findIndex(
      word => currentTime >= word.time && currentTime < word.end,
    );
    if (activeWord >= 0) {
      const word = words[activeWord];
      wordProgress = Math.max(
        0,
        Math.min(1, (currentTime - word.time) / Math.max(0.001, word.end - word.time)),
      );
    }
  }

  return (
    <p>
      {tokens.map((token, tokenIndex) => {
        if (token.kind === 'cue') {
          return (
            <span className="pod-cue" key={'cue-' + tokenIndex}>
              {token.text}
            </span>
          );
        }
        if (token.kind === 'space') {
          return token.text;
        }
        const isCurrent = active && token.index === activeWord;
        const isSpoken = active && activeWord >= 0 && token.index < activeWord;
        return (
          <span
            key={'word-' + token.index}
            className={
              'pod-word' +
              (isSpoken ? ' is-spoken' : '') +
              (isCurrent ? ' is-current' : '')
            }
            role="button"
            title={'Play from ' + formatTime(token.time)}
            style={
              isCurrent
                ? ({ '--word-progress': Math.round(wordProgress * 100) + '%' } as CSSProperties)
                : undefined
            }
            onClick={(event: SyntheticEvent) => {
              event.stopPropagation();
              event.nativeEvent.stopImmediatePropagation();
              onSeekTime(token.time);
            }}
          >
            {token.text}
          </span>
        );
      })}
    </p>
  );
}

export default memo(SyncedTurnTextComponent);
