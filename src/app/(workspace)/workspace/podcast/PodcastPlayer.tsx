'use client';

import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { Icon } from '../../_components/Icon';
import {
  formatTime,
  podcastWords,
  turnProgress,
  type PodcastBookmark,
  type PodcastKeypoint,
} from '../../../../modules/audio/podcast-study.ts';
import type { PodcastModel } from './PodcastPage';

const artworkBars = [20, 34, 50, 72, 92, 76, 54, 38, 62, 86, 100, 78, 52, 34, 22];
const stageEqCount = 24;

export type PlaybackSnapshot = {
  current: number;
  duration: number;
  playing: boolean;
};

export type PlaybackHandle = {
  seek: (seconds: number, autoPlay?: boolean) => void;
  toggle: () => void;
};

type AudioGraph = {
  ctx: AudioContext;
  analyser: AnalyserNode;
  bins: Uint8Array<ArrayBuffer>;
};

const audioGraphs = new WeakMap<HTMLAudioElement, AudioGraph>();

function motionAllowed() {
  if (typeof window === 'undefined') return false;
  if (document.documentElement.classList.contains('optical-still')) return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function attachAnalyser(audio: HTMLAudioElement): AudioGraph | null {
  const existing = audioGraphs.get(audio);
  if (existing) {
    if (existing.ctx.state === 'suspended') void existing.ctx.resume().catch(() => {});
    return existing;
  }
  const Ctor =
    window.AudioContext ||
    (window as typeof window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  try {
    const ctx = new Ctor();
    const source = ctx.createMediaElementSource(audio);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.78;
    source.connect(analyser);
    analyser.connect(ctx.destination);
    const bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    const graph: AudioGraph = { ctx, analyser, bins };
    audioGraphs.set(audio, graph);
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    return graph;
  } catch {
    return null;
  }
}

export function PodcastCover({
  small = false,
  playing = false,
  speaker,
  barsRef,
}: {
  small?: boolean;
  playing?: boolean;
  speaker?: 'A' | 'B';
  barsRef?: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      className={
        'pod-cover' +
        (small ? ' pod-cover-small' : '') +
        (playing ? ' is-playing' : '') +
        (speaker ? ' spk-' + speaker.toLowerCase() : '')
      }
      aria-hidden="true"
    >
      <div className="pod-cover-ring" />
      {!small && <div className="pod-cover-ring pod-cover-ring-outer" />}
      <div className="pod-cover-bars" ref={barsRef}>
        {artworkBars.map((height, index) => (
          <i
            key={index}
            style={{ '--bar-height': height + '%' } as CSSProperties}
          />
        ))}
      </div>
    </div>
  );
}

type AudioControlsProps = {
  file: string;
  rate: number;
  setRate: (rate: number) => void;
  starts: number[];
  activeIndex: number;
  points: PodcastKeypoint[];
  bookmarks: PodcastBookmark[];
  isCurrentPinned: boolean;
  onPinMoment: () => void;
  onStepTurn: (delta: -1 | 1) => void;
  onPlayback: (snapshot: PlaybackSnapshot) => void;
  handleRef?: RefObject<PlaybackHandle | null>;
  stageRef: RefObject<HTMLElement | null>;
  coverBarsRef: RefObject<HTMLDivElement | null>;
  libraryOpen: boolean;
  onToggleLibrary: () => void;
};

function AudioControls({
  file,
  rate,
  setRate,
  starts,
  activeIndex,
  points,
  bookmarks,
  isCurrentPinned,
  onPinMoment,
  onStepTurn,
  onPlayback,
  handleRef,
  stageRef,
  coverBarsRef,
  libraryOpen,
  onToggleLibrary,
}: AudioControlsProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const waveRef = useRef<HTMLDivElement>(null);
  const eqRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [waveStatus, setWaveStatus] = useState<
    'loading' | 'ready' | 'unavailable'
  >('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    onPlayback({ current, duration, playing });
  }, [current, duration, playing, onPlayback]);

  useEffect(() => {
    const audio = audioRef.current;
    const container = waveRef.current;
    if (!audio || !container) return;

    let cancelled = false;
    let destroy: (() => void) | undefined;

    void import('wavesurfer.js')
      .then(({ default: WaveSurfer }) => {
        if (cancelled) return;
        try {
          const accent =
            getComputedStyle(document.documentElement)
              .getPropertyValue('--podcast-accent')
              .trim() || '#5b8cff';
          const wave = WaveSurfer.create({
            container,
            media: audio,
            url: file,
            height: 45,
            waveColor: '#2a2a2a',
            progressColor: accent,
            cursorColor: '#e6eeff',
            cursorWidth: 2,
            barWidth: 2,
            barGap: 3,
            barRadius: 2,
            normalize: true,
            dragToSeek: true,
            hideScrollbar: true,
          });
          destroy = () => wave.destroy();
          wave.on('ready', () => {
            if (!cancelled) setWaveStatus('ready');
          });
          wave.on('error', () => {
            if (!cancelled) setWaveStatus('unavailable');
          });
        } catch {
          if (!cancelled) setWaveStatus('unavailable');
        }
      })
      .catch(() => {
        if (!cancelled) setWaveStatus('unavailable');
      });

    return () => {
      cancelled = true;
      audio.pause();
      destroy?.();
    };
  }, [file]);

  // Keep this exact assignment unspaced — a test greps for it.
  useEffect(() => {
    if(audioRef.current)audioRef.current.playbackRate=rate;
  }, [file, rate]);

  // Track playback at a steady frame cadence so word highlighting and the
  // seek progress move continuously instead of in timeupdate-sized steps.
  useEffect(() => {
    if (!playing) return;
    const audio = audioRef.current;
    if (!audio) return;
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      if (now - last >= 33) {
        last = now;
        const time = audio.currentTime;
        setCurrent(prev => (Math.abs(prev - time) > 0.005 ? time : prev));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = muted;
  }, [volume, muted, file]);

  // Audio-reactive kinetic loop: drives cover bars, ambient stage aura, and
  // the subtle live spectrum strip via direct style updates (zero React churn).
  useEffect(() => {
    const stage = stageRef.current;
    const coverBars = coverBarsRef.current;
    const eq = eqRef.current;
    const resetVisuals = () => {
      stage?.style.setProperty('--pod-energy', '0');
      if (coverBars) {
        const items = coverBars.children;
        for (let i = 0; i < items.length; i++) {
          (items[i] as HTMLElement).style.setProperty(
            '--bar-height',
            (artworkBars[i] ?? 40) + '%',
          );
        }
      }
      if (eq) {
        const items = eq.children;
        for (let i = 0; i < items.length; i++) {
          const base = 18 + Math.round(Math.sin((i / stageEqCount) * Math.PI) * 32);
          (items[i] as HTMLElement).style.setProperty('--eq-h', base + '%');
        }
      }
    };

    if (!playing || !motionAllowed()) {
      resetVisuals();
      return;
    }

    const audio = audioRef.current;
    const graph = audio ? attachAnalyser(audio) : null;
    const barLevels = Array.from(coverBars?.children ?? []).map(item => {
      const raw = parseFloat((item as HTMLElement).style.getPropertyValue('--bar-height'));
      return Number.isFinite(raw) ? raw : 30;
    });
    const eqLevels = Array.from(eq?.children ?? []).map(item => {
      const raw = parseFloat((item as HTMLElement).style.getPropertyValue('--eq-h'));
      return Number.isFinite(raw) ? raw : 30;
    });
    let raf = 0;

    const tick = (now: number) => {
      if (!motionAllowed()) {
        resetVisuals();
        return;
      }
      let energy = 0;
      let hasSignal = false;
      if (graph) {
        graph.analyser.getByteFrequencyData(graph.bins);
        let sum = 0;
        for (let i = 0; i < graph.bins.length; i++) sum += graph.bins[i];
        if (sum > 8) {
          hasSignal = true;
          energy = Math.min(1, sum / (graph.bins.length * 140));
        }
      }
      const t = now * 0.0042;
      if (!hasSignal) {
        energy = 0.38 + 0.24 * Math.sin(t * 1.15) + 0.14 * Math.cos(t * 2.1);
      }

      stage?.style.setProperty('--pod-energy', energy.toFixed(3));

      const bandEnergy = (normDist: number, phaseIndex: number) => {
        if (hasSignal && graph) {
          const bin = Math.min(10, Math.max(1, Math.round(1 + normDist * 7)));
          const raw = graph.bins[bin] / 255;
          const shimmer = 0.82 + 0.18 * Math.sin(t * 2.2 + phaseIndex * 0.7);
          const shaped = Math.max(raw, energy * (1 - normDist * 0.45)) * shimmer;
          return Math.min(1, shaped);
        }
        return (
          (0.45 + 0.55 * (1 - normDist * 0.5)) *
          (0.56 + 0.3 * Math.sin(t * 1.9 + phaseIndex * 0.55) + 0.14 * Math.cos(t * 2.8 - phaseIndex * 0.38))
        );
      };

      if (coverBars) {
        const items = coverBars.children;
        const mid = (items.length - 1) / 2;
        for (let i = 0; i < items.length; i++) {
          const dist = Math.abs(i - mid) / Math.max(1, mid);
          const target = Math.max(16, Math.min(100, 18 + bandEnergy(dist, i) * 82));
          barLevels[i] += (target - barLevels[i]) * 0.22;
          (items[i] as HTMLElement).style.setProperty(
            '--bar-height',
            barLevels[i].toFixed(2) + '%',
          );
        }
      }

      if (eq) {
        const items = eq.children;
        const mid = (items.length - 1) / 2;
        for (let i = 0; i < items.length; i++) {
          const dist = Math.abs(i - mid) / Math.max(1, mid);
          const target = Math.max(16, Math.min(100, 18 + bandEnergy(dist, i * 0.8) * 82));
          eqLevels[i] += (target - eqLevels[i]) * 0.22;
          (items[i] as HTMLElement).style.setProperty(
            '--eq-h',
            eqLevels[i].toFixed(2) + '%',
          );
        }
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      resetVisuals();
    };
  }, [playing, stageRef, coverBarsRef]);

  const seek = (value: number, autoPlay = false) => {
    const audio = audioRef.current;
    if (!audio) return;
    const max = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
    const clamped = max > 0 ? Math.min(max, Math.max(0, value)) : Math.max(0, value);
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = clamped;
    }
    setCurrent(clamped);
    if (autoPlay && audio.paused) {
      void audio
        .play()
        .then(() => setError(''))
        .catch(() => {});
    }
  };

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio
        .play()
        .then(() => setError(''))
        .catch(() =>
          setError('Playback could not start. Try again or download the audio.'),
        );
    } else {
      audio.pause();
    }
  };

  useImperativeHandle(handleRef, () => ({ seek, toggle }), [duration]);

  const playedPct = duration > 0 ? Math.min(100, Math.max(0, (current / duration) * 100)) : 0;

  return (
    <div className="pod-player-controls">
      <audio
        id="podcastAudio"
        ref={audioRef}
        src={file}
        preload="metadata"
        onLoadedMetadata={event => {
          const audio = event.currentTarget;
          setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
          audio.playbackRate=rate;
        }}
        onDurationChange={event =>
          setDuration(
            Number.isFinite(event.currentTarget.duration)
              ? event.currentTarget.duration
              : 0,
          )
        }
        onTimeUpdate={event => setCurrent(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() =>
          setError('Audio could not be loaded. Try downloading it instead.')
        }
      />

      <div
        className={
          'pod-wave ' +
          (waveStatus === 'ready' ? 'pod-wave-ready' : '') +
          (playing ? ' is-playing' : '')
        }
        aria-hidden="true"
      >
        <div ref={waveRef} />
        <div className="pod-eq-ribbon" ref={eqRef}>
          {Array.from({ length: stageEqCount }, (_, index) => (
            <i
              key={index}
              style={
                {
                  '--eq-h':
                    18 + Math.round(Math.sin((index / stageEqCount) * Math.PI) * 32) + '%',
                } as CSSProperties
              }
            />
          ))}
        </div>
        {waveStatus !== 'ready' && (
          <span className="pod-wave-status">
            {waveStatus === 'loading'
              ? 'Loading waveform…'
              : 'Ready to play'}
          </span>
        )}
      </div>

      <div className="pod-seek-row">
        <span className="pod-time">{formatTime(current)}</span>
        <div className="pod-seek-track-wrap">
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={Math.min(current, duration || 1)}
            aria-label="Seek podcast"
            aria-valuetext={formatTime(current) + ' of ' + formatTime(duration)}
            disabled={!duration}
            onChange={event => seek(Number(event.target.value))}
            style={{ '--played': playedPct + '%' } as CSSProperties}
          />
          {duration > 0 && (
            <div className="pod-seek-ticks" aria-label="Chapter and bookmark markers">
              {points.map((point, index) => {
                const start = starts[point.turn];
                if (start === undefined) return null;
                const left = Math.min(98.5, Math.max(1.5, (start / duration) * 100));
                return (
                  <button
                    key={'kp-' + index}
                    type="button"
                    className={
                      'pod-tick pod-tick-kp' +
                      (activeIndex >= point.turn ? ' is-reached' : '')
                    }
                    style={{ left: left + '%' }}
                    title={point.title + ' · ' + formatTime(start)}
                    aria-label={'Jump to keypoint ' + point.title + ' at ' + formatTime(start)}
                    onClick={() => seek(start, true)}
                  />
                );
              })}
              {bookmarks.map((mark, index) => {
                const left = Math.min(98.5, Math.max(1.5, (mark.time / duration) * 100));
                return (
                  <button
                    key={'pin-' + index}
                    type="button"
                    className="pod-tick pod-tick-pin"
                    style={{ left: left + '%' }}
                    title={'Pinned · ' + formatTime(mark.time) + ' — ' + mark.label}
                    aria-label={'Jump to pinned moment at ' + formatTime(mark.time)}
                    onClick={() => seek(mark.time, true)}
                  />
                );
              })}
            </div>
          )}
        </div>
        <span className="pod-time">{formatTime(duration)}</span>
      </div>

      <div className="pod-control-row">
        <div className="pod-play-buttons">
          <button
            type="button"
            className="pod-skip pod-turn-step"
            aria-label="Previous turn"
            title="Previous turn ([)"
            onClick={() => onStepTurn(-1)}
            disabled={!starts.length || activeIndex <= 0}
          >
            <Icon name="skipPrev" size={16} />
          </button>
          <button
            type="button"
            className="pod-skip"
            aria-label="Back 10 seconds"
            title="Back 10 seconds (←)"
            onClick={() => seek(current - 10)}
            disabled={!duration}
          >
            <Icon name="left" size={17} />
            <span>10</span>
          </button>
          <button
            type="button"
            className={'pod-play' + (playing ? ' is-playing' : '')}
            aria-label={playing ? 'Pause podcast' : 'Play podcast'}
            title={playing ? 'Pause (Space)' : 'Play (Space)'}
            onClick={toggle}
          >
            <Icon name={playing ? 'pause' : 'play'} size={22} />
          </button>
          <button
            type="button"
            className="pod-skip"
            aria-label="Forward 10 seconds"
            title="Forward 10 seconds (→)"
            onClick={() => seek(current + 10)}
            disabled={!duration}
          >
            <Icon name="right" size={17} />
            <span>10</span>
          </button>
          <button
            type="button"
            className="pod-skip pod-turn-step"
            aria-label="Next turn"
            title="Next turn (])"
            onClick={() => onStepTurn(1)}
            disabled={!starts.length || activeIndex >= starts.length - 1}
          >
            <Icon name="skipNext" size={16} />
          </button>
        </div>

        <div className="pod-play-actions">
          <button
            type="button"
            className={'pod-pin-btn' + (isCurrentPinned ? ' is-pinned' : '')}
            aria-pressed={isCurrentPinned}
            title="Pin current moment (B)"
            onClick={onPinMoment}
          >
            <Icon name={isCurrentPinned ? 'bookmarkFill' : 'bookmark'} size={15} />
            <span>{isCurrentPinned ? 'Pinned' : 'Pin'}</span>
          </button>

          <label className="pod-speed">
            <span className="sr-only [&:where(*,#tw-sheet-amoled)]:[position:absolute] [&:where(*,#tw-sheet-amoled)]:[margin:-1px] [&:where(*,#tw-sheet-amoled)]:[height:1px] [&:where(*,#tw-sheet-amoled)]:[width:1px] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden] [&:where(*,#tw-sheet-amoled)]:[padding:0px] [&:where(*,#tw-sheet-amoled)]:[clip:rect(0_0_0_0)] [&:where(*,#tw-sheet-amoled)]:[white-space:nowrap] [&:where(*,#tw-sheet-amoled)]:[border:0]">Playback speed</span>
            <select
              aria-label="Playback speed"
              value={rate}
              onChange={event => setRate(Number(event.target.value))}
            >
              {[0.8, 1, 1.25, 1.5, 1.75, 2].map(value => (
                <option key={value} value={value}>
                  {value}×
                </option>
              ))}
            </select>
          </label>

          <div className="pod-volume">
            <button
              type="button"
              className="pod-icon-action"
              aria-label={muted || volume === 0 ? 'Unmute audio' : 'Mute audio'}
              title={muted || volume === 0 ? 'Unmute' : 'Mute'}
              onClick={() => setMuted(value => !value)}
            >
              <Icon name={muted || volume === 0 ? 'mute' : 'volume'} size={17} />
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              aria-label="Volume"
              onChange={event => {
                const next = Number(event.target.value);
                setVolume(next);
                if (next > 0 && muted) setMuted(false);
              }}
            />
          </div>

          <a
            className="pod-icon-action"
            href={file}
            download
            aria-label="Download audio"
            title="Download audio"
          >
            <Icon name="download" size={17} />
          </a>

          <button
            type="button"
            className={'pod-icon-action pod-focus-toggle' + (!libraryOpen ? ' is-active' : '')}
            aria-label={libraryOpen ? 'Expand stage (hide library)' : 'Show library'}
            title={libraryOpen ? 'Focus mode (hide library)' : 'Show library'}
            aria-pressed={!libraryOpen}
            onClick={onToggleLibrary}
          >
            <Icon name="focus" size={16} />
          </button>
        </div>
      </div>

      {error && (
        <p className="pod-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default function PodcastPlayer({
  model,
  starts,
  activeIndex,
  currentTime,
  points,
  bookmarks,
  isCurrentPinned,
  playing,
  duration,
  onPinMoment,
  onStepTurn,
  onPlayback,
  handleRef,
  libraryOpen,
  onToggleLibrary,
  onFocusLyrics,
}: {
  model: PodcastModel;
  starts: number[];
  activeIndex: number;
  currentTime: number;
  points: PodcastKeypoint[];
  bookmarks: PodcastBookmark[];
  isCurrentPinned: boolean;
  playing: boolean;
  duration: number;
  onPinMoment: () => void;
  onStepTurn: (delta: -1 | 1) => void;
  onPlayback: (snapshot: PlaybackSnapshot) => void;
  handleRef?: RefObject<PlaybackHandle | null>;
  libraryOpen: boolean;
  onToggleLibrary: () => void;
  onFocusLyrics: () => void;
}) {
  const episode = model.episode;
  const stageRef = useRef<HTMLElement>(null);
  const coverBarsRef = useRef<HTMLDivElement>(null);

  if (!episode) return null;

  const currentTurn =
    activeIndex >= 0 && activeIndex < episode.segments.length
      ? episode.segments[activeIndex]
      : episode.segments[0];
  const activeSpeaker = currentTurn?.spk ?? 'A';

  return (
    <section
      ref={stageRef}
      className={
        'pod-player' +
        (playing ? ' is-playing' : '') +
        ' spk-' +
        activeSpeaker.toLowerCase()
      }
      aria-label="Episode player"
      style={{ '--pod-energy': '0' } as CSSProperties}
    >
      <div className="pod-stage-aura" aria-hidden="true" />

      <div className="pod-episode-top">
        <PodcastCover
          playing={playing}
          speaker={activeSpeaker}
          barsRef={coverBarsRef}
        />
        <div className="pod-episode-copy">
          <div className="pod-episode-meta">
            <span>{model.episodeStyle}</span>
            <span className="pod-dot">·</span>
            <span>{model.episodeLength}</span>
            <span className="pod-dot">·</span>
            <span>{episode.segments.length} turns</span>
            {duration > 0 && (
              <>
                <span className="pod-dot">·</span>
                <span>{formatTime(duration)}</span>
              </>
            )}
          </div>
          <h2>{episode.title}</h2>
          <p>{episode.summary}</p>
          <div className="pod-live-bar">
            <span className={'pod-live-speaker spk-' + activeSpeaker.toLowerCase()}>
              <i className={'pod-live-dot' + (playing ? ' is-live' : '')} />
              Speaker {activeSpeaker}
            </span>
            <span className="pod-live-turn">
              Turn {Math.max(1, activeIndex + 1)} of {episode.segments.length}
            </span>
          </div>
        </div>
      </div>

      {currentTurn && (
        <button
          type="button"
          key={activeIndex}
          className={'pod-stage-caption spk-' + activeSpeaker.toLowerCase() + (playing ? ' is-live' : '')}
          style={
            {
              '--caption-progress':
                Math.round(
                  turnProgress(starts, duration, Math.max(0, activeIndex), currentTime) * 100,
                ) + '%',
            } as CSSProperties
          }
          onClick={onFocusLyrics}
          title="Jump to full synced lyrics"
        >
          <span className="pod-caption-spk">{activeSpeaker}</span>
          <span className="pod-caption-text">{podcastWords(currentTurn.md)}</span>
          <span className="pod-caption-bar" aria-hidden="true">
            <i />
          </span>
        </button>
      )}

      {model.file ? (
        <AudioControls
          key={model.file}
          file={model.file}
          rate={model.rate}
          setRate={rate => model.change('rate', rate)}
          starts={starts}
          activeIndex={activeIndex}
          points={points}
          bookmarks={bookmarks}
          isCurrentPinned={isCurrentPinned}
          onPinMoment={onPinMoment}
          onStepTurn={onStepTurn}
          onPlayback={onPlayback}
          handleRef={handleRef}
          stageRef={stageRef}
          coverBarsRef={coverBarsRef}
          libraryOpen={libraryOpen}
          onToggleLibrary={onToggleLibrary}
        />
      ) : (
        <div className="pod-audio-wait">
          <Icon name="audio" size={19} />
          <span>
            {model.busy
              ? 'Recording your episode…'
              : 'Audio is not available. The transcript is ready below.'}
          </span>
        </div>
      )}
    </section>
  );
}
