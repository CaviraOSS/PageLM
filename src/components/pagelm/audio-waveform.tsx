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
import './audio-waveform.css';

export type AudioWaveformStatus = 'loading' | 'ready' | 'unavailable';

export type AudioWaveformProps = {
  /** Audio URL to decode real PCM peaks from. */
  src: string;
  currentTime: number;
  duration: number;
  playing: boolean;
  onSeek: (seconds: number) => void;
  /** Optional shared AnalyserNode for live playhead modulation during playback. */
  analyser?: AnalyserNode | null;
  barWidth?: number;
  barGap?: number;
  height?: number;
  variant?: 'bars' | 'reflection';
  disabled?: boolean;
  reducedMotion?: boolean;
  ariaLabel?: string;
  className?: string;
  onStatusChange?: (status: AudioWaveformStatus) => void;
};

type CachedDecode = {
  rawPeaks: Float32Array;
  duration: number;
};

const decodedCache = new Map<string, CachedDecode>();
const RAW_BUCKET_COUNT = 256;

function formatClock(seconds: number) {
  const total = Number.isFinite(seconds) ? Math.floor(Math.max(0, seconds)) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : String(m)) + ':' + String(s).padStart(2, '0');
}

function extractRawPeaks(buffer: AudioBuffer, buckets = RAW_BUCKET_COUNT): Float32Array {
  const channels = Math.min(2, buffer.numberOfChannels);
  const data = Array.from({ length: channels }, (_, ch) => buffer.getChannelData(ch));
  const totalSamples = buffer.length;
  const out = new Float32Array(buckets);
  if (totalSamples === 0 || channels === 0) return out;

  const step = Math.max(1, Math.floor(totalSamples / buckets));
  let globalMax = 0.001;

  for (let b = 0; b < buckets; b++) {
    const start = b * step;
    const end = b === buckets - 1 ? totalSamples : Math.min(totalSamples, start + step);
    const stride = Math.max(1, Math.floor((end - start) / 160));
    let sumSq = 0;
    let peak = 0;
    let count = 0;
    for (let i = start; i < end; i += stride) {
      let sample = 0;
      for (let c = 0; c < channels; c++) {
        sample += Math.abs(data[c][i] || 0);
      }
      sample /= channels;
      if (sample > peak) peak = sample;
      sumSq += sample * sample;
      count++;
    }
    const rms = count ? Math.sqrt(sumSq / count) : 0;
    const combined = rms * 0.65 + peak * 0.35;
    out[b] = combined;
    if (combined > globalMax) globalMax = combined;
  }

  for (let b = 0; b < buckets; b++) {
    out[b] = Math.min(1, Math.max(0.06, Math.pow(out[b] / globalMax, 0.85)));
  }
  return out;
}

function resamplePeaks(raw: Float32Array, targetCount: number): number[] {
  if (targetCount <= 0) return [];
  const result = new Array<number>(targetCount);
  const ratio = raw.length / targetCount;
  for (let i = 0; i < targetCount; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.max(start + 1, Math.floor((i + 1) * ratio));
    let acc = 0;
    let count = 0;
    for (let j = start; j < end && j < raw.length; j++) {
      acc += raw[j];
      count++;
    }
    result[i] = count ? acc / count : 0.14;
  }
  return result;
}

/**
 * PageLM AudioWaveform — clean-room SVG bar waveform scrubber inspired by
 * Wensity Audio Waveform. Decodes real audio PCM via AudioContext.decodeAudioData,
 * modulates only the active playhead region with a real AnalyserNode when available,
 * and shows an honest neutral bar track while loading or when decoding is unavailable.
 */
export function AudioWaveform({
  src,
  currentTime,
  duration,
  playing,
  onSeek,
  analyser = null,
  barWidth = 3,
  barGap = 2,
  height = 54,
  variant = 'bars',
  disabled = false,
  reducedMotion = false,
  ariaLabel = 'Audio waveform scrubber',
  className,
  onStatusChange,
}: AudioWaveformProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [trackWidth, setTrackWidth] = useState(320);
  const [status, setStatus] = useState<AudioWaveformStatus>('loading');
  const [rawPeaks, setRawPeaks] = useState<Float32Array | null>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [liveBoost, setLiveBoost] = useState(0);

  const reportStatus = useCallback(
    (next: AudioWaveformStatus) => {
      setStatus(next);
      onStatusChange?.(next);
    },
    [onStatusChange],
  );

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 20) setTrackWidth(w);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!src) {
      setRawPeaks(null);
      reportStatus('unavailable');
      return;
    }

    const cached = decodedCache.get(src);
    if (cached) {
      setRawPeaks(cached.rawPeaks);
      reportStatus('ready');
      return;
    }

    const Ctor =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as typeof window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext
        : undefined;

    if (!Ctor) {
      setRawPeaks(null);
      reportStatus('unavailable');
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setRawPeaks(null);
    reportStatus('loading');

    void (async () => {
      let ctx: AudioContext | null = null;
      try {
        const res = await fetch(src, { signal: controller.signal, cache: 'force-cache' });
        if (!res.ok) throw new Error('Audio fetch failed');
        const arrayBuf = await res.arrayBuffer();
        if (cancelled) return;
        ctx = new Ctor();
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        if (cancelled) return;
        const extracted = extractRawPeaks(decoded, RAW_BUCKET_COUNT);
        if (decodedCache.size > 16) {
          const oldest = decodedCache.keys().next().value;
          if (oldest) decodedCache.delete(oldest);
        }
        decodedCache.set(src, { rawPeaks: extracted, duration: decoded.duration });
        setRawPeaks(extracted);
        reportStatus('ready');
      } catch {
        if (!cancelled) {
          setRawPeaks(null);
          reportStatus('unavailable');
        }
      } finally {
        if (ctx) void ctx.close().catch(() => {});
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [src, reportStatus]);

  useEffect(() => {
    if (!playing || !analyser || reducedMotion) {
      setLiveBoost(0);
      return;
    }
    const sysReduced =
      typeof window !== 'undefined' &&
      (document.documentElement.classList.contains('optical-still') ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (sysReduced) {
      setLiveBoost(0);
      return;
    }

    const bins = new Uint8Array(analyser.frequencyBinCount);
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      if (now - last >= 50) {
        last = now;
        analyser.getByteFrequencyData(bins);
        let sum = 0;
        for (let i = 0; i < bins.length; i++) sum += bins[i];
        const energy = bins.length ? Math.min(1, sum / (bins.length * 145)) : 0;
        setLiveBoost(energy > 0.02 ? energy : 0);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setLiveBoost(0);
    };
  }, [playing, analyser, reducedMotion]);

  const barCount = useMemo(() => {
    const pitch = Math.max(2, barWidth + barGap);
    return Math.max(24, Math.min(112, Math.floor((trackWidth + barGap) / pitch)));
  }, [trackWidth, barWidth, barGap]);

  const bars = useMemo(() => {
    if (status === 'ready' && rawPeaks) {
      return resamplePeaks(rawPeaks, barCount);
    }
    const neutralLevel = status === 'loading' ? 0.15 : 0.18;
    return Array.from({ length: barCount }, () => neutralLevel);
  }, [status, rawPeaks, barCount]);

  const canSeek = !disabled && duration > 0;
  const progressRatio = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

  const ratioFromClientX = useCallback((clientX: number) => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }, []);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!canSeek) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {}
    setDragging(true);
    const ratio = ratioFromClientX(event.clientX);
    setHoverRatio(ratio);
    onSeek(ratio * duration);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const ratio = ratioFromClientX(event.clientX);
    setHoverRatio(ratio);
    if (dragging && canSeek) {
      onSeek(ratio * duration);
    }
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging) {
      setDragging(false);
      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {}
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!canSeek) return;
    const step = event.shiftKey ? 15 : 5;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      event.stopPropagation();
      onSeek(Math.max(0, currentTime - step));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      onSeek(Math.min(duration, currentTime + step));
    } else if (event.key === 'Home') {
      event.preventDefault();
      event.stopPropagation();
      onSeek(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      event.stopPropagation();
      onSeek(duration);
    }
  };

  const totalSvgWidth = barCount * barWidth + Math.max(0, barCount - 1) * barGap;
  const playheadBar = progressRatio * barCount;
  const hoverBar = hoverRatio !== null ? hoverRatio * barCount : -1;
  const rx = barWidth / 2;
  const midY = variant === 'reflection' ? height * 0.64 : height / 2;

  return (
    <div
      className={`pg-aw ${status === 'ready' ? 'is-ready' : 'is-neutral'} ${className ?? ''}`}
      data-waveform-status={status}
    >
      <div
        ref={trackRef}
        className="pg-aw__track"
        style={{ height }}
        role="slider"
        tabIndex={canSeek ? 0 : -1}
        aria-label={ariaLabel}
        aria-disabled={!canSeek}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(currentTime)}
        aria-valuetext={`${formatClock(currentTime)} of ${formatClock(duration)}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          if (!dragging) setHoverRatio(null);
        }}
        onKeyDown={handleKeyDown}
      >
        <svg
          className="pg-aw__svg"
          viewBox={`0 0 ${totalSvgWidth} ${height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {bars.map((amp, index) => {
            const x = index * (barWidth + barGap);
            const isPlayed = index + 0.5 <= playheadBar;
            const isHovered =
              hoverBar >= 0 &&
              ((index + 0.5 > playheadBar && index + 0.5 <= hoverBar) ||
                (index + 0.5 < playheadBar && index + 0.5 >= hoverBar));
            const distFromHead = Math.abs(index - playheadBar);
            const boost =
              status === 'ready' && liveBoost > 0 && distFromHead < 2.2
                ? liveBoost * (1 - distFromHead / 2.2) * 0.24
                : 0;
            const effectiveAmp = Math.min(1, amp + boost);
            const fill = isPlayed
              ? 'var(--pg-aw-accent)'
              : isHovered
                ? 'var(--pg-aw-hover)'
                : 'var(--pg-aw-unplayed)';

            if (variant === 'reflection') {
              const upperH = Math.max(3, effectiveAmp * (height * 0.58));
              const lowerH = Math.max(2, upperH * 0.42);
              return (
                <g key={index}>
                  <rect
                    className="pg-aw__bar"
                    x={x}
                    y={midY - upperH}
                    width={barWidth}
                    height={upperH}
                    rx={rx}
                    fill={fill}
                  />
                  <rect
                    className="pg-aw__bar"
                    x={x}
                    y={midY + 2}
                    width={barWidth}
                    height={lowerH}
                    rx={rx}
                    fill={fill}
                    opacity={0.35}
                  />
                </g>
              );
            }

            const barH = Math.max(3, effectiveAmp * (height - 8));
            const y = (height - barH) / 2;
            return (
              <rect
                key={index}
                className="pg-aw__bar"
                x={x}
                y={y}
                width={barWidth}
                height={barH}
                rx={rx}
                fill={fill}
              />
            );
          })}
        </svg>

        {duration > 0 && (
          <span
            className="pg-aw__cursor"
            style={{ left: `${progressRatio * 100}%` }}
            aria-hidden="true"
          />
        )}

        {hoverRatio !== null && duration > 0 && (
          <span
            className="pg-aw__hover-tip"
            style={{ left: `${Math.max(8, Math.min(92, hoverRatio * 100))}%` }}
            aria-hidden="true"
          >
            {formatClock(hoverRatio * duration)}
          </span>
        )}
      </div>

      {status !== 'ready' && (
        <span className="pg-aw__status" aria-live="polite">
          {status === 'loading' ? 'Decoding waveform…' : duration > 0 ? 'Neutral track' : 'Ready to play'}
        </span>
      )}
    </div>
  );
}

export default AudioWaveform;
