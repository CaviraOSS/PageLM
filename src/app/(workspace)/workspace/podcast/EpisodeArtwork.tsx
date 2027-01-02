'use client';

import type { CSSProperties } from 'react';

type EpisodeArtworkProps = {
  id?: string;
  title: string;
  styleLabel?: string;
  compact?: boolean;
  playing?: boolean;
  className?: string;
};

type MotifKind = 'explainer' | 'deep-dive' | 'quick-review' | 'exam-prep' | 'story' | 'debate';

const MOTIF_PALETTES: Record<MotifKind, { deep: string; mid: string; light: string }> = {
  explainer: { deep: '#0b141a', mid: '#2f5d6b', light: '#cfe2d9' },
  'deep-dive': { deep: '#0d111a', mid: '#3a4f78', light: '#d7e0f2' },
  'quick-review': { deep: '#17110a', mid: '#70512a', light: '#f0d7b4' },
  'exam-prep': { deep: '#141118', mid: '#56476d', light: '#dfd5ec' },
  story: { deep: '#17100e', mid: '#74483a', light: '#f1d3c3' },
  debate: { deep: '#0d1613', mid: '#356050', light: '#d2e6dc' },
};

function resolveMotif(styleLabel?: string): MotifKind {
  const s = (styleLabel || '').toLowerCase();
  if (s.includes('deep')) return 'deep-dive';
  if (s.includes('quick')) return 'quick-review';
  if (s.includes('exam')) return 'exam-prep';
  if (s.includes('story')) return 'story';
  if (s.includes('debate')) return 'debate';
  return 'explainer';
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

export function EpisodeArtwork({
  id = '',
  title,
  styleLabel = 'Explainer',
  compact = false,
  playing = false,
  className = '',
}: EpisodeArtworkProps) {
  const motif = resolveMotif(styleLabel);
  const palette = MOTIF_PALETTES[motif];
  const seed = hashSeed(`${id}:${title}`);
  const angle = 115 + (seed % 50);
  const shiftX = ((seed >> 3) % 24) - 12;
  const shiftY = ((seed >> 7) % 18) - 9;

  const words = title.trim().split(/\s+/).filter(Boolean);
  const lead = words.slice(0, 2).join(' ') || 'Untitled';
  const tail = words.slice(2, 5).join(' ');

  return (
    <div
      className={`pod-ep-art ${compact ? 'is-compact' : ''} ${playing ? 'is-playing' : ''} ${className}`}
      style={
        {
          '--ep-deep': palette.deep,
          '--ep-mid': palette.mid,
          '--ep-light': palette.light,
          '--ep-angle': `${angle}deg`,
        } as CSSProperties
      }
      aria-hidden="true"
    >
      <svg className="pod-ep-art__svg" viewBox="0 0 240 240" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id={`ep-glow-${seed}`} cx="72%" cy="28%" r="78%">
            <stop offset="0%" stopColor={palette.light} stopOpacity="0.34" />
            <stop offset="42%" stopColor={palette.mid} stopOpacity="0.28" />
            <stop offset="100%" stopColor="#050506" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="240" height="240" fill={palette.deep} />
        <rect width="240" height="240" fill={`url(#ep-glow-${seed})`} />

        {motif === 'explainer' &&
          Array.from({ length: 14 }, (_, i) => (
            <ellipse
              key={i}
              cx={146 + shiftX}
              cy={104 + shiftY}
              rx={18 + i * 9}
              ry={12 + i * 6.4}
              transform={`rotate(${i * 7 + (seed % 20)} ${146 + shiftX} ${104 + shiftY})`}
              fill="none"
              stroke={i % 3 === 0 ? palette.light : palette.mid}
              strokeWidth={i % 4 === 0 ? '1' : '0.65'}
              opacity={0.48 - i * 0.022}
            />
          ))}

        {motif === 'deep-dive' &&
          Array.from({ length: 13 }, (_, i) => {
            const y = 34 + i * 15;
            const amp = 10 + (i % 4) * 5;
            return (
              <path
                key={i}
                d={`M -10 ${y} Q 60 ${y - amp} 120 ${y + amp * 0.5} T 250 ${y - amp * 0.3}`}
                fill="none"
                stroke={i > 7 ? palette.light : palette.mid}
                strokeWidth={i === 8 ? '1.3' : '0.75'}
                opacity={0.22 + i * 0.04}
              />
            );
          })}

        {motif === 'quick-review' &&
          Array.from({ length: 18 }, (_, i) => {
            const h = 24 + ((seed + i * 37) % 110);
            const x = 16 + i * 12;
            return (
              <rect
                key={i}
                x={x}
                y={120 - h / 2 + shiftY * 0.4}
                width="4"
                height={h}
                rx="2"
                fill={i % 4 === 0 ? palette.light : palette.mid}
                opacity={0.34 + (i % 5) * 0.1}
              />
            );
          })}

        {motif === 'exam-prep' && (
          <g opacity="0.52">
            {Array.from({ length: 9 }, (_, i) => (
              <g key={i}>
                <line x1={24 + i * 24} y1="0" x2={24 + i * 24} y2="240" stroke={palette.mid} strokeWidth="0.6" />
                <line x1="0" y1={24 + i * 24} x2="240" y2={24 + i * 24} stroke={palette.mid} strokeWidth="0.6" />
              </g>
            ))}
            <circle cx={150 + shiftX} cy={92 + shiftY} r="44" fill="none" stroke={palette.light} strokeWidth="1.2" />
            <circle cx={150 + shiftX} cy={92 + shiftY} r="18" fill="none" stroke={palette.light} strokeWidth="0.9" strokeDasharray="3 4" />
          </g>
        )}

        {motif === 'story' && (
          <g>
            <circle cx={164 + shiftX} cy={78 + shiftY} r="36" fill={palette.light} opacity="0.16" />
            <circle cx={164 + shiftX} cy={78 + shiftY} r="22" fill={palette.light} opacity="0.34" />
            {Array.from({ length: 8 }, (_, i) => (
              <path
                key={i}
                d={`M -20 ${136 + i * 14} C 54 ${110 + i * 10}, 152 ${168 + i * 6}, 260 ${126 + i * 12}`}
                fill="none"
                stroke={i < 3 ? palette.light : palette.mid}
                strokeWidth="0.95"
                opacity={0.55 - i * 0.04}
              />
            ))}
          </g>
        )}

        {motif === 'debate' && (
          <g>
            {Array.from({ length: 10 }, (_, i) => (
              <g key={i}>
                <circle
                  cx={72 + shiftX * 0.4}
                  cy={118 + shiftY * 0.5}
                  r={18 + i * 10}
                  fill="none"
                  stroke={palette.light}
                  strokeWidth="0.7"
                  opacity={0.44 - i * 0.03}
                />
                <circle
                  cx={168 - shiftX * 0.4}
                  cy={118 - shiftY * 0.5}
                  r={18 + i * 10}
                  fill="none"
                  stroke={palette.mid}
                  strokeWidth="0.8"
                  opacity={0.48 - i * 0.03}
                />
              </g>
            ))}
          </g>
        )}

        {/* Fine ordered dot dither texture on the lower-right horizon */}
        {Array.from({ length: 40 }, (_, i) => {
          const col = i % 8;
          const row = Math.floor(i / 8);
          return (
            <circle
              key={i}
              cx={140 + col * 12}
              cy={172 + row * 12}
              r={(col + row) % 2 === 0 ? 1.2 : 0.7}
              fill={palette.light}
              opacity={0.14 + (row / 5) * 0.16}
            />
          );
        })}
      </svg>

      {!compact && (
        <div className="pod-ep-art__overlay">
          <span className="pod-ep-art__tag">{styleLabel}</span>
          <strong className="pod-ep-art__title">
            {lead}
            {tail ? (
              <>
                <br />
                {tail}
              </>
            ) : null}
          </strong>
        </div>
      )}
    </div>
  );
}

export default EpisodeArtwork;
