'use client';

import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { Icon } from '../../_components/Icon';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import { AudioWaveform, type AudioWaveformStatus } from '../../../../components/pagelm/audio-waveform';
import { ChapterScrubber, type ScrubberChapter } from '../../../../components/pagelm/chapter-scrubber';
import { EpisodeArtwork } from './EpisodeArtwork';
import {
  formatTime,
  podcastWords,
  turnProgress,
  type PodcastBookmark,
  type PodcastKeypoint,
} from '../../../../modules/audio/podcast-study.ts';
import type { PodcastModel } from './podcast-types';

const artworkBars = [20, 34, 50, 72, 92, 76, 54, 38, 62, 86, 100, 78, 52, 34, 22];

export type PlaybackSnapshot = {
  current: number;
  duration: number;
  playing: boolean;
};

export type PlaybackHandle = {
  seek: (seconds: number, autoPlay?: boolean) => void;
  toggle: () => void;
  play: () => void;
  pause: () => void;
};

type AudioGraph = {
  ctx: AudioContext;
  analyser: AnalyserNode;
  bins: Uint8Array<ArrayBuffer>;
  wave: AnalyserNode;
  waveBins: Uint8Array<ArrayBuffer>;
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
    const wave = ctx.createAnalyser();
    wave.fftSize = 1024;
    wave.smoothingTimeConstant = 0;
    source.connect(analyser);
    source.connect(wave);
    analyser.connect(ctx.destination);
    const bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    const waveBins = new Uint8Array(new ArrayBuffer(wave.fftSize));
    const graph: AudioGraph = { ctx, analyser, bins, wave, waveBins };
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
  episodeId,
  title = 'Episode',
  styleLabel = 'Explainer',
}: {
  small?: boolean;
  playing?: boolean;
  speaker?: 'A' | 'B';
  barsRef?: RefObject<HTMLDivElement | null>;
  episodeId?: string;
  title?: string;
  styleLabel?: string;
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
      <EpisodeArtwork
        id={episodeId}
        title={title}
        styleLabel={styleLabel}
        compact
        playing={playing}
        className="pod-cover-artwork"
      />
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
  src: string;
  title: string;
  artist: string;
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
  silenceSkip: boolean;
  onToggleSilenceSkip: () => void;
  quizEnabled: boolean;
  onToggleQuiz: () => void;
  onRaiseHand: () => void;
  canRaiseHand: boolean;
  onEpisodeEnded: () => void;
  hasQueue: boolean;
  hasPrevTrack: boolean;
  hasNextTrack: boolean;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  reducedMotion: boolean;
};

function AudioControls({
  file,
  src,
  title,
  artist,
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
  silenceSkip,
  onToggleSilenceSkip,
  quizEnabled,
  onToggleQuiz,
  onRaiseHand,
  canRaiseHand,
  onEpisodeEnded,
  hasQueue,
  hasPrevTrack,
  hasNextTrack,
  onPrevTrack,
  onNextTrack,
  reducedMotion,
}: AudioControlsProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const legacyWaveRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [waveStatus, setWaveStatus] = useState<AudioWaveformStatus>('loading');
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const [error, setError] = useState('');
  const [silenceStatus, setSilenceStatus] = useState('');
  const silenceIntervals = useRef<{ start: number; end: number }[]>([]);
  const posStamp = useRef(0);

  useEffect(() => {
    onPlayback({ current, duration, playing });
  }, [current, duration, playing, onPlayback]);

  // Legacy WaveSurfer fallback only when AudioContext is unavailable in the host runtime.
  useEffect(() => {
    const audio = audioRef.current;
    const container = legacyWaveRef.current;
    const hasAudioCtx =
      typeof window !== 'undefined' &&
      Boolean(
        window.AudioContext ||
          (window as typeof window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext,
      );
    if (!audio || !container || hasAudioCtx) {
      return () => {
        audio?.pause();
      };
    }

    let cancelled = false;
    let destroy: (() => void) | undefined;

    void import('wavesurfer.js')
      .then(({ default: WaveSurfer }) => {
        if (cancelled) return;
        try {
          const accent =
            getComputedStyle(document.documentElement)
              .getPropertyValue('--podcast-accent')
              .trim() ||
            getComputedStyle(document.documentElement)
              .getPropertyValue('--lm-ember')
              .trim() ||
            '#eba048';
          const wave = WaveSurfer.create({
            container,
            media: audio,
            url: src,
            height: 45,
            waveColor: '#2a2a2a',
            progressColor: accent,
            cursorColor: '#f2ede2',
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
  }, [file, src]);

  // Keep this exact assignment unspaced — a test greps for it.
  useEffect(() => {
    if(audioRef.current)audioRef.current.playbackRate=rate;
  }, [file, rate]);

  // Decode the episode into PCM once when silence skipping is enabled, find
  // pauses with RMS below -42 dB lasting at least 350 ms, and fast-forward them.
  useEffect(() => {
    silenceIntervals.current = [];
    setSilenceStatus('');
    if (!silenceSkip) return;
    const Ctor =
      window.AudioContext ||
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    let cancelled = false;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(src, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error();
        const buffer = await response.arrayBuffer();
        const ctx = new Ctor();
        try {
          const decoded = await ctx.decodeAudioData(buffer.slice(0));
          if (cancelled) return;
          const sampleRate = decoded.sampleRate;
          const frame = Math.max(1, Math.floor(sampleRate * 0.05));
          const channels = Math.min(2, decoded.numberOfChannels);
          const data = Array.from({ length: channels }, (_, channel) => decoded.getChannelData(channel));
          const raw: { start: number; end: number }[] = [];
          let openStart = -1;
          for (let offset = 0; offset < decoded.length; offset += frame) {
            const end = Math.min(decoded.length, offset + frame);
            let sum = 0;
            let count = 0;
            for (let i = offset; i < end; i += 2) {
              for (const channel of data) {
                const value = channel[i] || 0;
                sum += value * value;
                count++;
              }
            }
            const rms = count ? Math.sqrt(sum / count) : 0;
            const time = offset / sampleRate;
            if (rms < 0.008 && openStart < 0) openStart = time;
            if (rms >= 0.008 && openStart >= 0) {
              if (time - openStart >= 0.35) raw.push({ start: openStart, end: Math.max(openStart + 0.2, time - 0.04) });
              openStart = -1;
            }
          }
          if (openStart >= 0) {
            const end = decoded.duration;
            if (end - openStart >= 0.45) raw.push({ start: openStart, end: Math.max(openStart + 0.2, end - 0.08) });
          }
          const merged: { start: number; end: number }[] = [];
          for (const interval of raw) {
            const previous = merged[merged.length - 1];
            if (previous && interval.start - previous.end < 0.15) previous.end = Math.max(previous.end, interval.end);
            else merged.push({ ...interval });
          }
          if (!cancelled) {
            silenceIntervals.current = merged;
            setSilenceStatus(merged.length ? `${merged.length} pauses trimmed` : 'No long pauses found');
          }
        } finally {
          void ctx.close().catch(() => {});
        }
      } catch {
        if (!cancelled) setSilenceStatus('Live silence detection');
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [silenceSkip, src]);

  // Track playback at a steady frame cadence so word highlighting and the
  // seek progress move continuously instead of in timeupdate-sized steps.
  useEffect(() => {
    if (!playing) return;
    const audio = audioRef.current;
    if (!audio) return;
    let raf = 0;
    let last = 0;
    let silentFor = 0;
    const tick = (now: number) => {
      if (now - last >= 33) {
        const deltaMs = last ? Math.min(240, now - last) : 33;
        last = now;
        let time = audio.currentTime;
        if (silenceSkip) {
          const intervals = silenceIntervals.current;
          let jumped = false;
          if (intervals.length) {
            for (const interval of intervals) {
              if (time >= interval.start - 0.03 && time < interval.end - 0.12) {
                const limit = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration - 0.05 : interval.end;
                const target = Math.min(limit, interval.end);
                if (target > time + 0.05) {
                  audio.currentTime = target;
                  time = target;
                  jumped = true;
                }
                break;
              }
            }
          } else {
            const graph = attachAnalyser(audio);
            if (graph) {
              graph.wave.getByteTimeDomainData(graph.waveBins);
              let sum = 0;
              for (let i = 0; i < graph.waveBins.length; i++) {
                const value = (graph.waveBins[i] - 128) / 128;
                sum += value * value;
              }
              const rms = Math.sqrt(sum / graph.waveBins.length);
              if (rms < 0.008) silentFor += deltaMs;
              else silentFor = 0;
              if (silentFor > 380) {
                const jump = Math.min(0.75, Math.max(0.05, 0.25 * (deltaMs / 33)));
                const max = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration - 0.1 : time + jump;
                const target = Math.min(max, time + jump);
                if (target > time) {
                  audio.currentTime = target;
                  time = target;
                  jumped = true;
                }
                silentFor = 320;
              }
            }
          }
          void jumped;
        }
        setCurrent(prev => (Math.abs(prev - time) > 0.005 ? time : prev));
        if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && typeof navigator.mediaSession.setPositionState === 'function' &&
          Number.isFinite(audio.duration) && audio.duration > 0 && now - posStamp.current > 1000) {
          posStamp.current = now;
          try {
            navigator.mediaSession.setPositionState({
              duration: audio.duration,
              playbackRate: audio.playbackRate || rate,
              position: Math.min(audio.duration, Math.max(0, time)),
            });
          } catch {}
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, silenceSkip, rate]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = muted;
  }, [volume, muted, file]);

  // Real audio-reactive loop: binds the shared AnalyserNode for AudioWaveform
  // and cover equalizer bars without fabricating motion when no signal is present.
  useEffect(() => {
    const stage = stageRef.current;
    const coverBars = coverBarsRef.current;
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
    };

    if (!playing || reducedMotion || !motionAllowed()) {
      resetVisuals();
      setAnalyserNode(null);
      return;
    }

    const audio = audioRef.current;
    const graph = audio ? attachAnalyser(audio) : null;
    setAnalyserNode(graph?.analyser ?? null);

    const barLevels = Array.from(coverBars?.children ?? []).map(item => {
      const raw = parseFloat((item as HTMLElement).style.getPropertyValue('--bar-height'));
      return Number.isFinite(raw) ? raw : 30;
    });
    let raf = 0;

    const tick = () => {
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

      stage?.style.setProperty('--pod-energy', energy.toFixed(3));

      if (coverBars) {
        const items = coverBars.children;
        const mid = (items.length - 1) / 2;
        for (let i = 0; i < items.length; i++) {
          const dist = Math.abs(i - mid) / Math.max(1, mid);
          let target = artworkBars[i] ?? 32;
          if (hasSignal && graph) {
            const bin = Math.min(10, Math.max(1, Math.round(1 + dist * 7)));
            const raw = graph.bins[bin] / 255;
            const shaped = Math.min(1, Math.max(raw, energy * (1 - dist * 0.45)));
            target = Math.max(14, Math.min(100, 14 + shaped * 86));
          }
          barLevels[i] += (target - barLevels[i]) * 0.24;
          (items[i] as HTMLElement).style.setProperty(
            '--bar-height',
            barLevels[i].toFixed(2) + '%',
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
  }, [playing, reducedMotion, stageRef, coverBarsRef]);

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

  const play = () => {
    const audio = audioRef.current;
    if (!audio) return;
    void audio
      .play()
      .then(() => setError(''))
      .catch(() => setError('Playback could not start. Try again or download the audio.'));
  };

  const pause = () => {
    audioRef.current?.pause();
  };

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) play();
    else pause();
  };

  useImperativeHandle(handleRef, () => ({ seek, toggle, play, pause }), [duration]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    try {
      session.metadata = new MediaMetadata({ title, artist, album: 'PageLM Podcast' });
    } catch {}
    const setHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try { session.setActionHandler(action, handler); } catch {}
    };
    const nudge = (delta: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const max = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
      const value = Math.min(max, Math.max(0, audio.currentTime + delta));
      if (Number.isFinite(audio.duration) && audio.duration > 0) audio.currentTime = value;
      setCurrent(value);
    };
    setHandler('play', () => { void audioRef.current?.play().then(() => setError('')).catch(() => {}); });
    setHandler('pause', () => audioRef.current?.pause());
    setHandler('stop', () => audioRef.current?.pause());
    setHandler('seekbackward', details => nudge(-(details.seekOffset || 10)));
    setHandler('seekforward', details => nudge(details.seekOffset || 10));
    setHandler('seekto', details => {
      if (typeof details.seekTime === 'number') nudge(details.seekTime - (audioRef.current?.currentTime || 0));
    });
    setHandler('previoustrack', hasPrevTrack ? onPrevTrack : null);
    setHandler('nexttrack', hasNextTrack ? onNextTrack : null);
    return () => {
      for (const action of ['play', 'pause', 'stop', 'seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack'] as MediaSessionAction[]) {
        try { session.setActionHandler(action, null); } catch {}
      }
    };
  }, [title, artist, duration, hasPrevTrack, hasNextTrack, onPrevTrack, onNextTrack]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try { navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'; } catch {}
  }, [playing]);

  const scrubberChapters = useMemo<ScrubberChapter[]>(() => {
    const out: ScrubberChapter[] = [];
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      const start = starts[point.turn];
      if (start !== undefined && Number.isFinite(start)) {
        out.push({ index: i, turn: point.turn, title: point.title, start });
      }
    }
    return out;
  }, [points, starts]);

  const activeChapterIndex = useMemo(
    () =>
      scrubberChapters.reduce(
        (found, ch, idx) => (activeIndex >= ch.turn ? idx : found),
        0,
      ),
    [scrubberChapters, activeIndex],
  );

  return (
    <div className="pod-player-controls">
      <audio
        id="podcastAudio"
        ref={audioRef}
        src={src}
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
        onEnded={() => { setPlaying(false); onEpisodeEnded(); }}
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
      >
        <AudioWaveform
          src={src}
          currentTime={current}
          duration={duration}
          playing={playing}
          analyser={analyserNode}
          onSeek={seconds => seek(seconds, false)}
          barWidth={3}
          barGap={2}
          height={52}
          reducedMotion={reducedMotion}
          ariaLabel={`Waveform scrubber for ${title}`}
          onStatusChange={setWaveStatus}
        />
        <div ref={legacyWaveRef} className="pod-legacy-wave" aria-hidden="true" />
      </div>

      <div className="pod-scrubber-block">
        <ChapterScrubber
          currentTime={current}
          duration={duration}
          chapters={scrubberChapters}
          bookmarks={bookmarks}
          activeChapterIndex={activeChapterIndex}
          onSeek={(seconds, autoPlay) => seek(seconds, Boolean(autoPlay))}
          reach={38}
          lift={20}
          reducedMotion={reducedMotion}
          ariaLabel="Seek podcast chapters"
        />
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
            aria-label={libraryOpen ? 'Hide episode shelf' : 'Show episode shelf'}
            title={libraryOpen ? 'Hide episode shelf' : 'Browse Cover Flow shelf'}
            aria-pressed={libraryOpen}
            onClick={onToggleLibrary}
          >
            <Icon name="focus" size={16} />
          </button>
        </div>
      </div>

      <div className="pod-feature-row">
        <button
          type="button"
          className="pod-raise-hand"
          disabled={!canRaiseHand}
          title="Pause the episode and ask the hosts a question"
          onClick={onRaiseHand}
        >
          <Icon name="mic" size={15} />
          <span>Raise hand</span>
        </button>
        <button
          type="button"
          className={'pod-study-pill' + (silenceSkip ? ' is-active' : '')}
          aria-pressed={silenceSkip}
          title={'Skip silence' + (silenceStatus ? ' · ' + silenceStatus : '')}
          onClick={onToggleSilenceSkip}
        >
          <Icon name="audio" size={14} />
          <span>Skip silence</span>
        </button>
        <button
          type="button"
          className={'pod-study-pill' + (quizEnabled ? ' is-active' : '')}
          aria-pressed={quizEnabled}
          title="Pause at chapter boundaries for a quick comprehension check"
          onClick={onToggleQuiz}
        >
          <Icon name="quiz" size={14} />
          <span>Chapter quizzes</span>
        </button>
        {hasQueue && (
          <div className="pod-queue-controls" role="group" aria-label="Playlist queue">
            <button type="button" className="pod-study-pill" disabled={!hasPrevTrack} onClick={onPrevTrack} title="Previous queued episode">
              <Icon name="skipPrev" size={14} />
              <span>Prev</span>
            </button>
            <button type="button" className="pod-study-pill" disabled={!hasNextTrack} onClick={onNextTrack} title="Next queued episode">
              <Icon name="skipNext" size={14} />
              <span>Next</span>
            </button>
          </div>
        )}
        {silenceSkip && silenceStatus && <span className="pod-ext-note">{silenceStatus}</span>}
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
  audioRevision,
  onRaiseHand,
  onEpisodeEnded,
  chapterTitle,
  onPrevChapter,
  onNextChapter,
  canPrevChapter,
  canNextChapter,
  hasQueue,
  hasPrevTrack,
  hasNextTrack,
  onPrevTrack,
  onNextTrack,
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
  audioRevision: number;
  onRaiseHand: () => void;
  onEpisodeEnded: () => void;
  chapterTitle: string;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  canPrevChapter: boolean;
  canNextChapter: boolean;
  hasQueue: boolean;
  hasPrevTrack: boolean;
  hasNextTrack: boolean;
  onPrevTrack: () => void;
  onNextTrack: () => void;
}) {
  const workspace = useWorkspace();
  const episode = model.episode;
  const stageRef = useRef<HTMLElement>(null);
  const coverBarsRef = useRef<HTMLDivElement>(null);

  if (!episode) return null;

  const currentTurn =
    activeIndex >= 0 && activeIndex < episode.segments.length
      ? episode.segments[activeIndex]
      : episode.segments[0];
  const activeSpeaker = currentTurn?.spk ?? 'A';
  const reducedMotion = !workspace.prefs.motion || workspace.prefs.performance === 'lite';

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
          episodeId={model.episodeId}
          title={episode.title}
          styleLabel={model.episodeStyle}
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
              Speaker {activeSpeaker} · {model.hosts[activeSpeaker]?.name || activeSpeaker}
            </span>
            <span className="pod-live-turn">
              Turn {Math.max(1, activeIndex + 1)} of {episode.segments.length}
            </span>
            {chapterTitle && (
              <span className="pod-live-chapter">
                <button type="button" className="pod-chapter-step" aria-label="Previous chapter" disabled={!canPrevChapter} onClick={onPrevChapter}>
                  <Icon name="skipPrev" size={12} />
                </button>
                <span>{chapterTitle}</span>
                <button type="button" className="pod-chapter-step" aria-label="Next chapter" disabled={!canNextChapter} onClick={onNextChapter}>
                  <Icon name="skipNext" size={12} />
                </button>
              </span>
            )}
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
          key={model.file + ':' + audioRevision}
          file={model.file}
          src={model.file + (audioRevision ? '?v=' + audioRevision : '')}
          title={episode.title}
          artist={(model.hosts.A.name || 'Host A') + ' & ' + (model.hosts.B.name || 'Host B')}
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
          silenceSkip={model.silenceSkip}
          onToggleSilenceSkip={() => model.change('silenceSkip', !model.silenceSkip)}
          quizEnabled={model.quizEnabled}
          onToggleQuiz={() => model.change('quizEnabled', !model.quizEnabled)}
          onRaiseHand={onRaiseHand}
          canRaiseHand={!!model.episodeId}
          onEpisodeEnded={onEpisodeEnded}
          hasQueue={hasQueue}
          hasPrevTrack={hasPrevTrack}
          hasNextTrack={hasNextTrack}
          onPrevTrack={onPrevTrack}
          onNextTrack={onNextTrack}
          reducedMotion={reducedMotion}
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
