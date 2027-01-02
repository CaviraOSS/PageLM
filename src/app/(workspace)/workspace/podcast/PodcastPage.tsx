'use client';

import SourcePicker from '../../_components/SourcePicker';
import { useSourceScope } from '../../_components/useSourceScope';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { Icon } from '../../_components/Icon';
import { toolGlyph } from '../_studio/tool-glyphs';
import dynamic from 'next/dynamic';
import {
  type PlaybackHandle,
  type PlaybackSnapshot,
} from './PodcastPlayer';
import { CoverFlow, type CoverFlowItem } from '../../../../components/pagelm/cover-flow';
import { EpisodeArtwork } from './EpisodeArtwork';
import { podcastDesign } from './podcast-design';
import { podcastRedesignCss } from './podcast-redesign-css';

const PodcastPlayer = dynamic(() => import('./PodcastPlayer'), { ssr: false });
const AmllLyrics = dynamic(() => import('./AmllLyrics'), { ssr: false });
import SyncedTurnText from './SyncedTurnText';
import {
  activeTurn,
  episodeTimeline,
  formatTime,
  keypoints,
  podcastWords,
  studyMarkdown,
  turnProgress,
  type PodcastBookmark,
  type PodcastKeypoint,
} from '../../../../modules/audio/podcast-study.ts';
import { podcast_expression_catalog } from '../../../../modules/audio/podcast-presets.ts';
import type { Episode, Option, PodcastModel, SavedEpisode } from './podcast-types';
import {
  AskHostsPanel,
  ChapterQuizPanel,
  HostConfigPanel,
  LecturePanel,
  NoteComposer,
  PlaylistSection,
  ScriptEditorPanel,
  noteToBookmark,
  segmentPreview,
} from './PodcastExtensions';

export type { PodcastModel } from './podcast-types';

type StageTab = 'lyrics' | 'keypoints' | 'pinned';
type SpeakerFilter = 'all' | 'A' | 'B' | 'pinned';

const formatIcons: Record<string, string> = {
  explainer: 'learn',
  'deep-dive': 'notes',
  'quick-review': 'clock',
  'exam-prep': 'quiz',
  story: 'library',
  debate: 'learn',
};

function downloadMarkdown(filename: string, content: string) {
  if (typeof Blob !== 'function' || typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


const styleTints: Record<string, string> = {
  explainer: '#7ca0ff',
  'deep-dive': '#9fb1e8',
  'quick-review': '#aab8d9',
  'exam-prep': '#b9a8dd',
  story: '#c2a3c7',
  debate: '#8fb2c4',
};

const sculpturePaths = Array.from({ length: 70 }, (_, i) => {
  const t = (i / 70) * Math.PI * 2;
  let d = '';
  for (let j = 0; j <= 100; j++) {
    const a = (j / 100) * Math.PI * 2;
    const r = 51 + 19 * Math.cos(a * 3 + t);
    const x = 110 + Math.cos(a) * (r + 14 * Math.sin(t));
    const y = 88 + Math.sin(a) * r * 0.76 + 14 * Math.cos(t) + 8 * Math.sin(a * 2 + t);
    d += (j ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
  }
  return d + 'Z';
});

function PodcastSculpture() {
  return (
    <svg className="pod-sculpture" viewBox="0 0 220 176" aria-hidden="true">
      <defs>
        <radialGradient id="pod-sculpture-glow">
          <stop stopColor="#4b6bff" stopOpacity=".42" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="pod-sculpture-metal">
          <stop stopColor="#1b2b5c" />
          <stop offset=".3" stopColor="#c7d4ff" />
          <stop offset=".6" stopColor="#5a79d6" />
          <stop offset=".8" stopColor="#eef3ff" />
          <stop offset="1" stopColor="#152144" />
        </linearGradient>
      </defs>
      <ellipse cx="110" cy="88" rx="110" ry="88" fill="url(#pod-sculpture-glow)" />
      {sculpturePaths.map((d, index) => (
        <path
          key={index}
          d={d}
          stroke="url(#pod-sculpture-metal)"
          strokeWidth=".65"
          fill="none"
          opacity=".55"
        />
      ))}
    </svg>
  );
}

function CreateEpisode({ model }: { model: PodcastModel }) {
  const { scope, picker } = useSourceScope();
  const disabled = model.busy || !!model.opening;
  const [speech, setSpeech] = useState<{ label: string; expressiveTags: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/v1/tts', { cache: 'no-store', signal: controller.signal })
      .then(response => (response.ok ? response.json() : null))
      .then(result => {
        const selected = result?.data?.providers?.find(
          (provider: { id: string }) => provider.id === result.data.active,
        );
        if (selected && !controller.signal.aborted) {
          setSpeech({
            label: selected.label,
            expressiveTags: selected.expressiveTags === true,
          });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const activeStyle = model.styles.find(([id]) => id === model.style);
  const isLecture = model.sourceMode === 'lecture';
  const canCreate = isLecture ? model.lectureTranscript.trim().length >= 20 : !!model.topic.trim();

  return (
    <div className="pod-creator-view">
      <div className="pod-hero">
        <div>
          <h2>Learn by listening.</h2>
          <p>
            Turn your notes, chapters and questions
            <br />
            into conversations.
          </p>
        </div>
        <PodcastSculpture />
      </div>

      <div className="pod-source-toggle" role="group" aria-label="Episode source">
        <button
          type="button"
          className={'pod-study-pill' + (!isLecture ? ' is-active' : '')}
          aria-pressed={!isLecture}
          disabled={disabled || model.lectureBusy}
          onClick={() => model.change('sourceMode', 'topic')}
        >
          <Icon name="notes" size={14} />
          <span>From a topic</span>
        </button>
        <button
          type="button"
          className={'pod-study-pill' + (isLecture ? ' is-active' : '')}
          aria-pressed={isLecture}
          disabled={disabled || model.lectureBusy}
          onClick={() => model.change('sourceMode', 'lecture')}
        >
          <Icon name="audio" size={14} />
          <span>From a lecture recording</span>
        </button>
      </div>

      <SourcePicker compact {...picker} disabled={model.busy} />
      <form
        id="livePodcastForm"
        className="pod-create pod-composer"
        onSubmit={event => {
          event.preventDefault();
          model.generate(scope);
        }}
      >
        {!isLecture ? (
          <>
            <label className="pod-topic">
              <textarea
                name="topic"
                aria-label="Podcast topic"
                placeholder="What do you want to understand today?"
                maxLength={4000}
                rows={2}
                required
                value={model.topic}
                disabled={disabled}
                onChange={event => model.change('topic', event.target.value)}
              />
            </label>
            <div className="pod-composer-foot">
              <span>Two hosts · synced transcript</span>
              <small>
                {speech
                  ? speech.label + (speech.expressiveTags ? ' · expressive voice' : '')
                  : 'PageLM · Podcast studio'}
              </small>
            </div>
          </>
        ) : (
          <LecturePanel model={model} />
        )}
      </form>

      <h3 className="pod-learn-title">How would you like to learn?</h3>
      <div className="pod-format-grid pod-style-row" role="group" aria-label="Podcast format">
        {model.styles.map(([id, label, description]) => {
          const FormatGlyph = toolGlyph(formatIcons[id] || 'audio', 'audio');
          return (
            <button
              className={'pod-format pod-style' + (model.style === id ? ' selected' : '')}
              key={id}
              type="button"
              disabled={disabled}
              aria-pressed={model.style === id}
              title={description}
              onClick={() => model.change('style', id)}
            >
              <span
                className="pod-style-tile"
                style={{ '--tile-tint': styleTints[id] || '#7ca0ff' } as CSSProperties}
              >
                <FormatGlyph size={26} stroke={1.7} aria-hidden />
              </span>
              <span>{label}</span>
              <span className="pod-style-dot" aria-hidden="true" />
            </button>
          );
        })}
      </div>
      <p className="pod-style-description">{activeStyle?.[2] || ''}</p>

      <div className="pod-line pod-length-row">
        <div>
          <strong>Listening time</strong>
          <p>Choose how detailed it should be.</p>
        </div>
        <div className="pod-length-grid pod-seg" role="group" aria-label="Episode length">
          {model.lengths.map(([id, label, description]) => (
            <button
              className={'pod-length' + (model.length === id ? ' selected' : '')}
              key={id}
              type="button"
              disabled={disabled}
              aria-pressed={model.length === id}
              title={description}
              onClick={() => model.change('length', id)}
            >
              <strong>{label}</strong>
              <small>{description}</small>
            </button>
          ))}
        </div>
      </div>

      <HostConfigPanel model={model} />

      <div className="pod-line pod-generate-row">
        <div>
          <span className="pod-transcript-included">▤ &nbsp; Live transcript included</span>
          <p>
            {speech
              ? speech.label + ' · ' + (speech.expressiveTags ? 'Expressive audio tags enabled' : 'Natural dialogue')
              : 'Two speakers · Synced transcript'}
          </p>
        </div>
        <div className="pod-generate-actions">
          <button
            className="pod-study-pill pod-draft-btn"
            type="button"
            disabled={disabled || !canCreate}
            title="Generate an editable script first, then synthesize audio"
            onClick={() => model.draftScript(scope)}
          >
            <Icon name="edit" size={14} />
            <span>Draft script first</span>
          </button>
          <button
            className="pod-generate"
            type="button"
            disabled={disabled || !canCreate}
            onClick={() => model.generate(scope)}
          >
            {model.busy ? 'Generating…' : 'Create podcast'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Progress({ model }: { model: PodcastModel }) {
  if (!model.busy) return null;
  const recording = !!model.episode;

  return (
    <div className="pod-progress" role="status" aria-live="polite">
      <div>
        <span className="pod-progress-dot" />
        <strong>{model.status || 'Preparing your script…'}</strong>
        {recording && <small>{model.progress}%</small>}
      </div>
      <div className={'pod-progress-track' + (!recording ? ' indeterminate' : '')}>
        <i style={{ width: (recording ? model.progress : 35) + '%' }} />
      </div>
    </div>
  );
}

function StudyStage({
  model,
  episode,
  starts,
  estimated,
  activeIndex,
  currentTime,
  duration,
  playing,
  points,
  bookmarks,
  onSeekTurn,
  onSeekTime,
  onTogglePinTurn,
  onRemoveBookmark,
  onPinCurrent,
  onToast,
  sectionRef,
}: {
  model: PodcastModel;
  episode: Episode;
  starts: number[];
  estimated: boolean;
  activeIndex: number;
  currentTime: number;
  duration: number;
  playing: boolean;
  points: PodcastKeypoint[];
  bookmarks: PodcastBookmark[];
  onSeekTurn: (turnIndex: number) => void;
  onSeekTime: (seconds: number) => void;
  onTogglePinTurn: (turnIndex: number) => void;
  onRemoveBookmark: (index: number) => void;
  onPinCurrent: () => void;
  onToast: (message: string) => void;
  sectionRef: RefObject<HTMLElement | null>;
}) {
  const [tab, setTab] = useState<StageTab>('lyrics');
  const [speakerFilter, setSpeakerFilter] = useState<SpeakerFilter>('all');
  const [autoFollow, setAutoFollow] = useState(true);
  const [copiedKeypoints, setCopiedKeypoints] = useState(false);
  const [editTurn, setEditTurn] = useState<{ index: number; spk: 'A' | 'B'; md: string; emotion: string } | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const turnRefs = useRef<(HTMLElement | null)[]>([]);
  const programmaticScroll = useRef(false);

  const pinnedTurns = useMemo(() => new Set(bookmarks.map(item => item.turn)), [bookmarks]);
  const activeChapterIndex = useMemo(() => points.reduce((found, point, index) => activeIndex >= point.turn ? index : found, 0), [points, activeIndex]);

  const query = model.transcriptQuery.trim().toLowerCase();
  const words = useMemo(
    () =>
      episode.segments.reduce(
        (count, segment) =>
          count + podcastWords(segment.md).split(/\s+/).filter(Boolean).length,
        0,
      ),
    [episode.segments],
  );

  // Smoothly keep the active lyric turn centered during playback unless the
  // listener scrolled manually or switched tabs/filters.
  useEffect(() => {
    if (tab !== 'lyrics' || !autoFollow || activeIndex < 0) return;
    if (query || speakerFilter !== 'all') return;
    const list = listRef.current;
    const node = turnRefs.current[activeIndex];
    if (!list || !node) return;
    if (!playing && currentTime === 0) return;

    const reduced =
      document.documentElement.classList.contains('optical-still') ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const targetTop =
      node.offsetTop - list.offsetTop - list.clientHeight / 2 + node.clientHeight / 2;

    programmaticScroll.current = true;
    list.scrollTo({
      top: Math.max(0, targetTop),
      behavior: reduced ? 'auto' : 'smooth',
    });
    const timer = window.setTimeout(() => {
      programmaticScroll.current = false;
    }, 450);
    return () => window.clearTimeout(timer);
  }, [activeIndex, autoFollow, tab, playing, query, speakerFilter, currentTime]);

  const jumpToNextSpeaker = (speaker: 'A' | 'B') => {
    const startAt = Math.max(0, activeIndex + 1);
    for (let offset = 0; offset < episode.segments.length; offset++) {
      const idx = (startAt + offset) % episode.segments.length;
      if (episode.segments[idx].spk === speaker) {
        onSeekTurn(idx);
        setAutoFollow(true);
        return;
      }
    }
  };

  const handleCopyKeypoints = () => {
    const md = studyMarkdown(episode, starts, points, bookmarks, false);
    if (!navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(md).then(() => {
      setCopiedKeypoints(true);
      window.setTimeout(() => setCopiedKeypoints(false), 1800);
    });
  };

  const handleExportStudySheet = () => {
    const slug =
      episode.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'podcast';
    const md = studyMarkdown(episode, starts, points, bookmarks, true);
    downloadMarkdown(slug + '-study-notes.md', md);
  };

  const visibleCount = episode.segments.reduce((count, segment, index) => {
    if (speakerFilter === 'A' && segment.spk !== 'A') return count;
    if (speakerFilter === 'B' && segment.spk !== 'B') return count;
    if (speakerFilter === 'pinned' && !pinnedTurns.has(index)) return count;
    if (query && !('speaker ' + segment.spk + ' ' + segment.md).toLowerCase().includes(query)) {
      return count;
    }
    return count + 1;
  }, 0);

  return (
    <section ref={sectionRef} className="pod-transcript" aria-label="Transcript and keypoints">
      <div className="pod-stage-tabs-bar">
        <div className="pod-tabs" role="tablist" aria-label="Episode study views">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'lyrics'}
            className={'pod-tab' + (tab === 'lyrics' ? ' is-active' : '')}
            onClick={() => setTab('lyrics')}
          >
            <Icon name="audio" size={15} />
            <span>Lyrics</span>
            <small>{episode.segments.length}</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'keypoints'}
            className={'pod-tab' + (tab === 'keypoints' ? ' is-active' : '')}
            onClick={() => setTab('keypoints')}
          >
            <Icon name="chapters" size={15} />
            <span>Keypoints</span>
            <small>{points.length}</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'pinned'}
            className={'pod-tab' + (tab === 'pinned' ? ' is-active' : '')}
            onClick={() => setTab('pinned')}
          >
            <Icon name="bookmark" size={14} />
            <span>Notes</span>
            <small>{bookmarks.length}</small>
          </button>
        </div>

        <div className="pod-section-actions">
          <button
            type="button"
            className="pod-study-pill"
            onClick={handleCopyKeypoints}
            title="Copy keypoints as Markdown"
          >
            <Icon name={copiedKeypoints ? 'check' : 'copy'} size={14} />
            <span>{copiedKeypoints ? 'Copied' : 'Copy notes'}</span>
          </button>
          <button
            type="button"
            className="pod-icon-action"
            aria-label="Export study sheet"
            title="Export study sheet (.md)"
            onClick={handleExportStudySheet}
          >
            <Icon name="notes" size={17} />
          </button>
          <button
            type="button"
            className="pod-icon-action"
            aria-label="Copy transcript"
            title="Copy full transcript"
            onClick={model.copy}
          >
            <Icon name="copy" size={17} />
          </button>
          <button
            type="button"
            className="pod-icon-action"
            aria-label="Download transcript"
            title="Download transcript (.txt)"
            onClick={model.downloadTranscript}
          >
            <Icon name="download" size={17} />
          </button>
          {model.episodeId && (
            <>
              <a
                className="pod-icon-action pod-caption-export"
                href={`/podcast/${encodeURIComponent(model.episodeId)}/transcript?format=srt`}
                download
                aria-label="Download SRT captions"
                title="Download SRT captions"
              >
                SRT
              </a>
              <a
                className="pod-icon-action pod-caption-export"
                href={`/podcast/${encodeURIComponent(model.episodeId)}/transcript?format=vtt`}
                download
                aria-label="Download WebVTT captions"
                title="Download WebVTT captions"
              >
                VTT
              </a>
            </>
          )}
          <a
            className="pod-icon-action pod-caption-export"
            href="/podcasts/rss.xml"
            target="_blank"
            rel="noreferrer"
            aria-label="Open podcast RSS feed"
            title="RSS feed"
          >
            RSS
          </a>
        </div>
      </div>

      {points.length > 0 && tab === 'lyrics' && (
        <div className="pod-chapter-bar">
          <div className="pod-chapter-nav" role="group" aria-label="Chapter navigation">
            <button
              type="button"
              className="pod-study-pill"
              disabled={activeChapterIndex <= 0}
              onClick={() => {
                const target = points[Math.max(0, activeChapterIndex - 1)];
                if (target) { onSeekTurn(target.turn); setAutoFollow(true); }
              }}
            >
              <Icon name="skipPrev" size={13} />
              <span>Previous chapter</span>
            </button>
            <span className="pod-ext-note">
              {points.length} chapters · {activeChapterIndex + 1} of {points.length}
            </span>
            <button
              type="button"
              className="pod-study-pill"
              disabled={activeChapterIndex >= points.length - 1}
              onClick={() => {
                const target = points[Math.min(points.length - 1, activeChapterIndex + 1)];
                if (target) { onSeekTurn(target.turn); setAutoFollow(true); }
              }}
            >
              <span>Next chapter</span>
              <Icon name="skipNext" size={13} />
            </button>
          </div>
          <div className="pod-chapter-strip" aria-label="Jump to chapter">
            {points.map((point, index) => {
              const nextTurn = points[index + 1]?.turn ?? episode.segments.length;
              const currentChapter = activeIndex >= point.turn && activeIndex < nextTurn;
              const stamp = starts[point.turn];
              return (
                <button
                  key={index}
                  type="button"
                  className={'pod-chapter-chip' + (currentChapter ? ' is-current' : '')}
                  onClick={() => {
                    onSeekTurn(point.turn);
                    setAutoFollow(true);
                  }}
                >
                  {stamp !== undefined && <span className="pod-chip-time">{formatTime(stamp)}</span>}
                  <span className="pod-chip-title">{point.title}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'lyrics' && (
        <>
          <div className="pod-lyrics-toolbar">
            <label className="pod-search">
              <Icon name="search" size={16} />
              <input
                id="podcastTranscriptSearch"
                type="search"
                placeholder="Find in transcript"
                aria-label="Search transcript"
                value={model.transcriptQuery}
                onChange={event => model.change('transcriptQuery', event.target.value)}
              />
            </label>

            <div className="pod-filter-group" role="group" aria-label="Filter transcript turns">
              {(['all', 'A', 'B', 'pinned'] as SpeakerFilter[]).map(filter => (
                <button
                  key={filter}
                  type="button"
                  className={'pod-filter-pill' + (speakerFilter === filter ? ' is-active' : '')}
                  aria-pressed={speakerFilter === filter}
                  onClick={() => setSpeakerFilter(filter)}
                >
                  {filter === 'all'
                    ? 'All'
                    : filter === 'pinned'
                      ? 'Pinned'
                      : 'Speaker ' + filter}
                </button>
              ))}
            </div>
          </div>

          <div className="pod-lyrics-meta-row">
            <span>
              {episode.segments.length} turns · {words.toLocaleString()} words
              {estimated && duration > 0 ? ' · Estimated sync' : ''}
            </span>
            <div className="pod-speaker-jumps">
              <button
                type="button"
                className="pod-jump-link"
                onClick={() => jumpToNextSpeaker('A')}
              >
                Next Speaker A
              </button>
              <button
                type="button"
                className="pod-jump-link"
                onClick={() => jumpToNextSpeaker('B')}
              >
                Next Speaker B
              </button>
            </div>
          </div>

          <div className="pod-lyrics-shell">
            <AmllLyrics
              segments={episode.segments}
              starts={starts}
              duration={duration}
              wordTimings={episode.wordTimings}
              currentTime={currentTime}
              playing={playing}
              onSeekTime={onSeekTime}
            />
            <div
              ref={listRef}
              className="pod-transcript-list"
              onScroll={() => {
                if (!programmaticScroll.current && playing && autoFollow) {
                  setAutoFollow(false);
                }
              }}
            >
              {episode.segments.map((segment, index) => {
                const matchFilter =
                  speakerFilter === 'all' ||
                  (speakerFilter === 'pinned'
                    ? pinnedTurns.has(index)
                    : segment.spk === speakerFilter);
                const matchQuery =
                  !query ||
                  ('speaker ' + segment.spk + ' ' + segment.md).toLowerCase().includes(query);
                const visible = matchFilter && matchQuery;

                const isActive = index === activeIndex && (playing || currentTime > 0);
                const isPast = activeIndex > index && (playing || currentTime > 0);
                const isUpcoming = activeIndex >= 0 && index > activeIndex && (playing || currentTime > 0);
                const progress = isActive
                  ? turnProgress(starts, duration, index, currentTime)
                  : isPast
                    ? 1
                    : 0;
                const isPinned = pinnedTurns.has(index);

                return (
                  <article
                    key={index}
                    ref={node => {
                      turnRefs.current[index] = node;
                    }}
                    className={
                      'pod-turn speaker-' +
                      segment.spk.toLowerCase() +
                      (isActive ? ' is-active' : '') +
                      (isPast ? ' is-past' : '') +
                      (isUpcoming ? ' is-upcoming' : '')
                    }
                    style={{ '--turn-progress': Math.round(progress * 100) + '%' } as CSSProperties}
                    hidden={!visible}
                    onClick={() => {
                      onSeekTurn(index);
                      setAutoFollow(true);
                    }}
                    onKeyDown={event => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onSeekTurn(index);
                        setAutoFollow(true);
                      }
                    }}
                    role="button"
                    tabIndex={visible ? 0 : -1}
                    aria-current={isActive ? 'true' : undefined}
                  >
                    <span className="pod-turn-speaker">Speaker {segment.spk}</span>
                    <SyncedTurnText
                  md={segment.md}
                  start={starts[index] ?? 0}
                  end={starts[index + 1] ?? duration}
                  timings={episode.wordTimings?.[index]}
                  active={isActive}
                  currentTime={isActive ? currentTime : 0}
                  onSeekTime={onSeekTime}
                />
                    <button
                      type="button"
                      className={'pod-turn-pin' + (isPinned ? ' is-pinned' : '')}
                      aria-label={isPinned ? 'Unpin turn' : 'Pin turn'}
                      title={isPinned ? 'Remove pin' : 'Pin this moment'}
                      onClick={event => {
                        event.stopPropagation();
                        onTogglePinTurn(index);
                      }}
                    >
                      <Icon name={isPinned ? 'bookmarkFill' : 'bookmark'} size={14} />
                    </button>
                    <button
                      type="button"
                      className="pod-turn-edit"
                      aria-label={`Edit and regenerate turn ${index + 1}`}
                      title={model.episodeId ? 'Edit & regenerate this turn' : 'Regenerate unavailable'}
                      disabled={!model.episodeId}
                      onClick={event => {
                        event.stopPropagation();
                        setEditTurn(editTurn?.index === index ? null : { index, spk: segment.spk, md: segment.md, emotion: segment.emotion || '' });
                      }}
                    >
                      <Icon name="edit" size={13} />
                    </button>
                    {editTurn?.index === index && (
                      <div
                        className="pod-turn-editor"
                        onClick={event => event.stopPropagation()}
                        onKeyDown={event => event.stopPropagation()}
                      >
                        <div className="pod-turn-editor-top">
                          <label className="pod-ext-inline">
                            <span>Speaker</span>
                            <select
                              className="pod-ext-input pod-ext-compact"
                              aria-label={`Regenerate turn ${index + 1} speaker`}
                              value={editTurn.spk}
                              disabled={editSaving || model.busy}
                              onChange={event => setEditTurn({ ...editTurn, spk: event.target.value === 'B' ? 'B' : 'A' })}
                            >
                              <option value="A">A · {model.hosts.A.name}</option>
                              <option value="B">B · {model.hosts.B.name}</option>
                            </select>
                          </label>
                          <label className="pod-ext-inline">
                            <span>Emotion</span>
                            <select
                              className="pod-ext-input pod-ext-compact"
                              aria-label={`Regenerate turn ${index + 1} emotion`}
                              value={editTurn.emotion}
                              disabled={editSaving || model.busy}
                              onChange={event => setEditTurn({ ...editTurn, emotion: event.target.value })}
                            >
                              <option value="">None</option>
                              {podcast_expression_catalog.map(option => (
                                <option key={option.id} value={option.id}>{option.label} [{option.id}]</option>
                              ))}
                            </select>
                          </label>
                          <button
                            type="button"
                            className="pod-text-action"
                            disabled={editSaving || model.busy}
                            onClick={() => setEditTurn(null)}
                          >
                            Cancel
                          </button>
                        </div>
                        <textarea
                          className="pod-ext-input"
                          aria-label={`Turn ${index + 1} replacement text`}
                          rows={3}
                          maxLength={1600}
                          value={editTurn.md}
                          disabled={editSaving || model.busy}
                          onChange={event => setEditTurn({ ...editTurn, md: event.target.value })}
                        />
                        <div className="pod-turn-editor-actions">
                          <span className="pod-ext-note">Only this turn is re-voiced; later timings shift to stay in sync.</span>
                          <button
                            type="button"
                            className="pod-generate"
                            disabled={editSaving || model.busy || !editTurn.md.trim()}
                            onClick={async () => {
                              setEditSaving(true);
                              const ok = await model.regenerateSegment(index, {
                                spk: editTurn.spk,
                                md: editTurn.md.trim(),
                                ...(editTurn.emotion ? { emotion: editTurn.emotion } : {}),
                              });
                              setEditSaving(false);
                              if (ok) {
                                setEditTurn(null);
                                onToast('Turn ' + (index + 1) + ' regenerated.');
                              }
                            }}
                          >
                            {editSaving || model.busy ? 'Regenerating…' : 'Regenerate this turn'}
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
              {visibleCount === 0 && (
                <p className="pod-empty">No transcript lines match that filter.</p>
              )}
            </div>

            {!autoFollow && playing && (
              <button
                type="button"
                className="pod-resync-pill"
                onClick={() => setAutoFollow(true)}
              >
                <Icon name="audio" size={14} />
                <span>Resume live sync</span>
              </button>
            )}
          </div>
        </>
      )}

      {tab === 'keypoints' && (
        <div className="pod-keypoints-panel">
          <div className="pod-keypoints-intro">
            <div>
              <h2>Key takeaways</h2>
              <p>
                {points.length} structured moments extracted from this episode. Click any
                timestamp to jump directly to the discussion.
              </p>
            </div>
            <button
              type="button"
              className="pod-study-action"
              onClick={handleExportStudySheet}
            >
              <Icon name="download" size={15} />
              <span>Export study sheet</span>
            </button>
          </div>

          <div className="pod-keypoints-list">
            {points.map((point, index) => {
              const stamp = starts[point.turn];
              const nextTurn = points[index + 1]?.turn ?? episode.segments.length;
              const isCurrent = activeIndex >= point.turn && activeIndex < nextTurn;
              const isPinned = pinnedTurns.has(point.turn);
              const speaker = episode.segments[point.turn]?.spk ?? 'A';

              return (
                <article
                  key={index}
                  className={'pod-keypoint-card' + (isCurrent ? ' is-current' : '')}
                >
                  <div className="pod-kp-top">
                    <button
                      type="button"
                      className="pod-kp-jump"
                      onClick={() => {
                        onSeekTurn(point.turn);
                        setTab('lyrics');
                        setAutoFollow(true);
                      }}
                    >
                      <Icon name="play" size={12} />
                      <span>{stamp !== undefined ? formatTime(stamp) : 'Turn ' + (point.turn + 1)}</span>
                    </button>
                    <span className={'pod-kp-speaker spk-' + speaker.toLowerCase()}>
                      Speaker {speaker}
                    </span>
                    <button
                      type="button"
                      className={'pod-turn-pin' + (isPinned ? ' is-pinned' : '')}
                      aria-label={isPinned ? 'Remove pin' : 'Pin takeaway'}
                      onClick={() => onTogglePinTurn(point.turn)}
                    >
                      <Icon name={isPinned ? 'bookmarkFill' : 'bookmark'} size={14} />
                    </button>
                  </div>
                  <h3>{point.title}</h3>
                  <p>{point.text}</p>
                </article>
              );
            })}
            {!points.length && (
              <p className="pod-empty">Keypoints will appear as soon as the script is ready.</p>
            )}
          </div>
        </div>
      )}

      {tab === 'pinned' && (
        <div className="pod-pinned-panel">
          <div className="pod-keypoints-intro">
            <div>
              <h2>Notes &amp; pinned moments</h2>
              <p>Timestamped personal notes and highlights synced to this episode. Press B anytime during playback to pin.</p>
            </div>
            <button type="button" className="pod-study-action" onClick={onPinCurrent}>
              <Icon name="bookmark" size={15} />
              <span>Pin {formatTime(currentTime)}</span>
            </button>
          </div>

          <NoteComposer model={model} currentTime={currentTime} turn={Math.max(0, activeIndex)} onToast={onToast} />
          {model.notesError && <p className="pod-error" role="alert">{model.notesError}</p>}

          {bookmarks.length ? (
            <div className="pod-keypoints-list">
              {bookmarks.map((mark, index) => (
                <article key={mark.id || mark.turn + '-' + mark.time + '-' + index} className={'pod-keypoint-card' + (mark.kind === 'note' ? ' is-note' : '')}>
                  <div className="pod-kp-top">
                    <button
                      type="button"
                      className="pod-kp-jump"
                      onClick={() => {
                        onSeekTime(mark.time);
                        setTab('lyrics');
                        setAutoFollow(true);
                      }}
                    >
                      <Icon name="play" size={12} />
                      <span>{formatTime(mark.time)}</span>
                    </button>
                    <span className="pod-kp-speaker">{mark.kind === 'note' ? 'Personal note' : 'Bookmark'} · Turn {mark.turn + 1}</span>
                    <button
                      type="button"
                      className="pod-icon-action pod-delete"
                      aria-label="Remove pinned moment"
                      title="Remove pin"
                      onClick={() => onRemoveBookmark(index)}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                  <p>{mark.label}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="pod-pinned-empty">
              <Icon name="bookmark" size={24} />
              <strong>No notes or pinned moments yet</strong>
              <p>Add a personal note above, or click Pin in the player bar or next to any lyric line to save key timestamps.</p>
            </div>
          )}
        </div>
      )}

      {/* Always keep #podcastTranscriptSearch in DOM for test/shortcut continuity */}
      {tab !== 'lyrics' && (
        <input
          id="podcastTranscriptSearch"
          type="hidden"
          value={model.transcriptQuery}
          readOnly
        />
      )}
    </section>
  );
}

type LibraryViewMode = 'coverflow' | 'list';
type LibrarySort = 'newest' | 'title' | 'style';

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

function Library({
  model,
  playback,
  playbackRef,
  reducedMotion,
  compact = false,
}: {
  model: PodcastModel;
  playback: PlaybackSnapshot;
  playbackRef: RefObject<PlaybackHandle | null>;
  reducedMotion: boolean;
  compact?: boolean;
}) {
  const [viewMode, setViewMode] = useState<LibraryViewMode>('coverflow');
  const [sortBy, setSortBy] = useState<LibrarySort>('newest');
  const [coverIndex, setCoverIndex] = useState(() => (model.saved.length >= 3 ? Math.min(2, Math.floor(model.saved.length / 2)) : 0));
  const initializedCover = useRef(model.saved.length > 0);

  const query = model.libraryQuery.trim().toLowerCase();
  const rows = useMemo(() => {
    const filtered = model.saved.filter(
      file =>
        !query ||
        [
          file.title,
          file.topic,
          file.style,
          file.length,
          new Date(file.created).toLocaleDateString(),
        ]
          .join(' ')
          .toLowerCase()
          .includes(query),
    );
    const list = [...filtered];
    if (sortBy === 'title') {
      list.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    } else if (sortBy === 'style') {
      list.sort((a, b) => (a.style || '').localeCompare(b.style || '') || b.created - a.created);
    } else {
      list.sort((a, b) => (b.updated ?? b.created) - (a.updated ?? a.created));
    }
    return list;
  }, [model.saved, query, sortBy]);

  // Center the initial 3D cover deck once episodes arrive, and clamp cleanly on search/sort.
  useEffect(() => {
    if (!initializedCover.current && rows.length > 0) {
      initializedCover.current = true;
      const currentIdx = rows.findIndex(file => file.path === model.file || file.id === model.episodeId);
      setCoverIndex(currentIdx >= 0 ? currentIdx : rows.length >= 3 ? Math.min(2, Math.floor(rows.length / 2)) : 0);
      return;
    }
    if (coverIndex >= rows.length && rows.length > 0) {
      setCoverIndex(0);
    }
  }, [coverIndex, rows, model.file, model.episodeId]);

  const coverItems = useMemo<CoverFlowItem[]>(() => {
    return rows.map(file => {
      const isCurrent = file.path === model.file || file.id === model.episodeId;
      const isPlaying = isCurrent && playback.playing;
      const progress =
        isCurrent && playback.duration > 0
          ? Math.max(0, Math.min(1, playback.current / playback.duration))
          : 0;
      const durationLabel =
        isCurrent && playback.duration > 0
          ? formatTime(playback.duration)
          : formatBytes(file.size);
      const title = file.title || 'Audio-only episode';
      const subtitle = file.style + ' · ' + file.length;
      const dateLabel = file.created
        ? new Date(file.created).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
        : '';
      return {
        id: file.id,
        title,
        subtitle,
        meta: isCurrent
          ? isPlaying
            ? 'Playing now'
            : 'Loaded · Paused'
          : [subtitle, dateLabel].filter(Boolean).join(' · '),
        badge: isCurrent ? (isPlaying ? 'Playing' : 'Current') : undefined,
        durationLabel,
        isCurrent,
        isPlaying,
        progress,
        downloadHref: file.path,
        artwork: (
          <EpisodeArtwork
            id={file.id}
            title={title}
            styleLabel={file.style}
            playing={isPlaying}
          />
        ),
        artworkThumb: (
          <EpisodeArtwork
            id={file.id}
            title={title}
            styleLabel={file.style}
            compact
            playing={isPlaying}
          />
        ),
      };
    });
  }, [rows, model.file, model.episodeId, playback.playing, playback.current, playback.duration]);

  const disabled = model.busy || !!model.opening || model.savedBusy;

  const handleCoverPlayingChange = useCallback(
    (wantPlay: boolean, item: CoverFlowItem) => {
      if (disabled) return;
      if (item.isCurrent && model.file && playbackRef.current) {
        if (wantPlay) playbackRef.current.play();
        else playbackRef.current.pause();
        return;
      }
      if (wantPlay) {
        model.playNow(item.id);
      }
    },
    [disabled, model, playbackRef],
  );

  return (
    <aside
      className={'pod-library pod-continue' + (compact ? ' is-shelf' : '')}
      aria-label="Saved podcasts"
    >
      <div className="pod-continue-head">
        <div className="pod-continue-title">
          <h3>Continue listening</h3>
          <span className="pod-continue-count">{rows.length}</span>
        </div>
        <div className="pod-continue-tools">
          <label className="pod-archive-search">
            <Icon name="search" size={14} />
            <input
              id="podcastLibrarySearch"
              type="search"
              placeholder="Search episodes"
              aria-label="Search saved podcasts"
              value={model.libraryQuery}
              onChange={event => model.change('libraryQuery', event.target.value)}
            />
          </label>
          <select
            className="pod-sort-select"
            aria-label="Sort episodes"
            value={sortBy}
            onChange={event => setSortBy(event.target.value as LibrarySort)}
          >
            <option value="newest">Newest</option>
            <option value="title">Title</option>
            <option value="style">Format</option>
          </select>
          <div className="pod-view-switch" role="group" aria-label="Library view mode">
            <button
              type="button"
              className={'pod-view-btn' + (viewMode === 'coverflow' ? ' is-active' : '')}
              aria-pressed={viewMode === 'coverflow'}
              onClick={() => setViewMode('coverflow')}
            >
              Cover Flow
            </button>
            <button
              type="button"
              className={'pod-view-btn' + (viewMode === 'list' ? ' is-active' : '')}
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
            >
              List
            </button>
          </div>
          <a
            className="pod-icon-action pod-rss-link"
            href="/podcasts/rss.xml"
            target="_blank"
            rel="noreferrer"
            aria-label="Open podcast RSS feed"
            title="RSS feed"
          >
            RSS
          </a>
          <button
            type="button"
            className="pod-icon-action"
            aria-label="Refresh library"
            title="Refresh library"
            disabled={model.savedBusy}
            onClick={() => model.load(false)}
          >
            <Icon name="history" size={16} />
          </button>
        </div>
      </div>

      {model.savedError && (
        <div role="alert" className="pod-error">
          {model.savedError}{' '}
          <button type="button" className="pod-text-action" onClick={() => model.load(false)}>
            Retry
          </button>
        </div>
      )}

      {rows.length > 0 && viewMode === 'coverflow' && (
        <div className="pod-coverflow-wrap">
          <CoverFlow
            items={coverItems}
            activeIndex={coverIndex}
            defaultPlaying={false}
            playing={playback.playing}
            onActiveIndexChange={next => setCoverIndex(next)}
            onPlayingChange={handleCoverPlayingChange}
            onOpenItem={item => model.open(item.id, false)}
            onDeleteItem={item => model.delete(item.id)}
            disabled={disabled}
            reducedMotion={reducedMotion}
            ariaLabel="Saved podcast episodes Cover Flow"
          />
        </div>
      )}

      {rows.length > 0 && viewMode === 'list' && (
        <div className="pod-library-list pod-library-list--rows" role="list" aria-label="Episodes list">
          {rows.map(file => {
            const isCurrent = file.path === model.file || file.id === model.episodeId;
            const isPlaying = isCurrent && playback.playing;
            const title = file.title || 'Audio-only episode';
            const dateLabel = file.created
              ? new Date(file.created).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
              : '';
            const sizeLabel = formatBytes(file.size);
            return (
              <article
                key={file.id}
                role="listitem"
                className={'pod-library-item pod-library-row' + (isCurrent ? ' current' : '')}
              >
                <button
                  type="button"
                  className="pod-episode-card-main pod-row-main"
                  disabled={disabled}
                  aria-label={'Open ' + title}
                  onClick={() => model.open(file.id)}
                >
                  <span className="pod-row-thumb" aria-hidden="true">
                    <EpisodeArtwork
                      id={file.id}
                      title={title}
                      styleLabel={file.style}
                      compact
                      playing={isPlaying}
                    />
                  </span>
                  <span className="pod-row-copy">
                    <h4>{title}</h4>
                    <span className="pod-row-sub">
                      {isCurrent
                        ? isPlaying
                          ? 'Playing now'
                          : 'Current episode'
                        : model.opening === file.id
                          ? 'Opening…'
                          : file.style + ' · ' + file.length}
                      {dateLabel ? ' · ' + dateLabel : ''}
                      {isCurrent && playback.duration > 0
                        ? ' · ' + formatTime(playback.duration)
                        : sizeLabel
                          ? ' · ' + sizeLabel
                          : ''}
                    </span>
                  </span>
                </button>
                <div className="pod-library-meta-actions">
                  <button
                    type="button"
                    aria-label={(isPlaying ? 'Pause ' : 'Play ') + title}
                    title={isPlaying ? 'Pause' : 'Play'}
                    disabled={disabled}
                    onClick={() => {
                      if (isCurrent && model.file && playbackRef.current) {
                        playbackRef.current.toggle();
                      } else {
                        model.playNow(file.id);
                      }
                    }}
                  >
                    <Icon name={isPlaying ? 'pause' : 'play'} size={14} />
                  </button>
                  <a
                    href={file.path}
                    download
                    aria-label={'Download ' + title}
                    title="Download"
                  >
                    <Icon name="download" size={15} />
                  </a>
                  <button
                    type="button"
                    className="pod-delete"
                    disabled={disabled}
                    aria-label={'Delete ' + title}
                    title="Delete"
                    onClick={() => model.delete(file.id)}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {!rows.length && !model.savedError && (
        <div className="pod-library-empty">
          <Icon name="audio" size={26} />
          <strong>
            {model.savedBusy || !model.savedLoaded
              ? 'Loading episodes…'
              : model.saved.length
                ? 'No matching episodes'
                : 'No episodes yet'}
          </strong>
          <p>
            {model.savedBusy || !model.savedLoaded
              ? ''
              : model.saved.length
                ? 'Try a different search.'
                : 'Generated podcasts will appear here automatically.'}
          </p>
        </div>
      )}

      {model.more && (
        <button
          type="button"
          className="pod-load-more"
          disabled={model.savedBusy}
          onClick={() => model.load(true)}
        >
          {model.savedBusy ? 'Loading…' : 'Load more episodes'}
        </button>
      )}

      {!compact && <PlaylistSection model={model} />}
    </aside>
  );
}

export default function PodcastPage({ model }: { model: PodcastModel }) {
  const workspace = useWorkspace();
  const [creatorOpen, setCreatorOpen] = useState(
    !model.episode || model.createRequest > 0,
  );
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [playback, setPlayback] = useState<PlaybackSnapshot>({
    current: 0,
    duration: 0,
    playing: false,
  });
  const playbackRef = useRef<PlaybackHandle | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [askTurn, setAskTurn] = useState(0);
  const [quizState, setQuizState] = useState<{ chapterIndex: number; turn: number } | null>(null);
  const handledPlayRequest = useRef(model.playRequest);
  const chapterRef = useRef(0);

  useEffect(() => {
    if (model.episode && !model.busy) setCreatorOpen(false);
  }, [model.episode, model.busy]);

  useEffect(() => {
    if (model.createRequest) setCreatorOpen(true);
  }, [model.createRequest]);

  useEffect(() => {
    if (model.editorOpen) setCreatorOpen(true);
  }, [model.editorOpen]);

  const timeline = useMemo(() => {
    if (!model.episode) return { estimated: false, starts: [] as number[] };
    return episodeTimeline(
      model.episode.segments,
      playback.duration,
      model.episode.starts,
    );
  }, [model.episode, playback.duration]);

  const activeIndex = useMemo(() => {
    if (!timeline.starts.length) return model.episode ? 0 : -1;
    const found = activeTurn(timeline.starts, playback.current);
    return found >= 0 ? found : 0;
  }, [timeline.starts, playback.current, model.episode]);

  const points = useMemo(
    () => (model.episode ? keypoints(model.episode.segments) : []),
    [model.episode],
  );

  const bookmarks = useMemo<PodcastBookmark[]>(
    () => model.notes.map(noteToBookmark),
    [model.notes],
  );

  const activeChapterIndex = useMemo(
    () => points.reduce((found, point, index) => (activeIndex >= point.turn ? index : found), 0),
    [points, activeIndex],
  );
  const chapterTitle = points[activeChapterIndex]?.title || '';

  useEffect(() => {
    if (model.playRequest > handledPlayRequest.current) {
      handledPlayRequest.current = model.playRequest;
      if (model.file) {
        const timer = window.setTimeout(() => playbackRef.current?.play(), 120);
        return () => window.clearTimeout(timer);
      }
    }
  }, [model.playRequest, model.file]);

  // Opt-in comprehension check when playback crosses a chapter boundary.
  useEffect(() => {
    if (activeChapterIndex < 0) return;
    if (activeChapterIndex > chapterRef.current && model.quizEnabled && playback.playing && !askOpen && !quizState) {
      playbackRef.current?.pause();
      const targetTurn = points[activeChapterIndex]?.turn ?? activeIndex;
      setQuizState({ chapterIndex: activeChapterIndex, turn: targetTurn });
    }
    chapterRef.current = activeChapterIndex;
  }, [activeChapterIndex, model.quizEnabled, playback.playing, askOpen, quizState, points, activeIndex]);

  const handlePlayback = useCallback((snapshot: PlaybackSnapshot) => {
    setPlayback(prev =>
      prev.current === snapshot.current &&
      prev.duration === snapshot.duration &&
      prev.playing === snapshot.playing
        ? prev
        : snapshot,
    );
  }, []);

  const seekToTurn = useCallback(
    (turnIndex: number) => {
      const target = timeline.starts[turnIndex];
      if (target !== undefined) {
        playbackRef.current?.seek(target, true);
      }
    },
    [timeline.starts],
  );

  const seekToTime = useCallback((seconds: number) => {
    playbackRef.current?.seek(seconds, true);
  }, []);

  const stepTurn = useCallback(
    (delta: -1 | 1) => {
      if (!timeline.starts.length) return;
      const next = Math.max(
        0,
        Math.min(timeline.starts.length - 1, activeIndex + delta),
      );
      seekToTurn(next);
    },
    [timeline.starts.length, activeIndex, seekToTurn],
  );

  const stepChapter = useCallback(
    (delta: -1 | 1) => {
      if (!points.length) return;
      const next = Math.max(0, Math.min(points.length - 1, activeChapterIndex + delta));
      seekToTurn(points[next].turn);
    },
    [points, activeChapterIndex, seekToTurn],
  );

  const togglePinTurn = useCallback(
    (turnIndex: number) => {
      if (!model.episode) return;
      const existing = model.notes.find(note => note.turn === turnIndex && note.kind === 'bookmark');
      if (existing) {
        void model.removeNote(existing.id);
        return;
      }
      const segment = model.episode.segments[turnIndex];
      if (!segment) return;
      const label = segmentPreview(segment.md, 120) || 'Pinned moment';
      const time = timeline.starts[turnIndex] ?? playback.current;
      void model.createNote({ text: label, time, turn: turnIndex, kind: 'bookmark' });
    },
    [model.episode, model.notes, model.removeNote, model.createNote, timeline.starts, playback.current],
  );

  const pinCurrentMoment = useCallback(() => {
    if (!model.episode) return;
    const turn = Math.max(0, activeIndex);
    togglePinTurn(turn);
  }, [model.episode, activeIndex, togglePinTurn]);

  const removeBookmark = useCallback(
    (index: number) => {
      const note = model.notes[index];
      if (note) void model.removeNote(note.id);
    },
    [model.notes, model.removeNote],
  );

  const openAsk = useCallback(() => {
    if (!model.episode) return;
    playbackRef.current?.pause();
    setQuizState(null);
    setAskTurn(Math.max(0, activeIndex));
    setAskOpen(true);
  }, [model.episode, activeIndex]);

  const resumeFromOverlay = useCallback(() => {
    setAskOpen(false);
    setQuizState(null);
    window.setTimeout(() => playbackRef.current?.play(), 80);
  }, []);

  // Keyboard shortcuts for active episode playback.
  useEffect(() => {
    if (!model.episode || !model.file) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === 'Space') {
        event.preventDefault();
        playbackRef.current?.toggle();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        playbackRef.current?.seek(playback.current - 10);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        playbackRef.current?.seek(playback.current + 10);
      } else if (event.key === '[') {
        event.preventDefault();
        stepTurn(-1);
      } else if (event.key === ']') {
        event.preventDefault();
        stepTurn(1);
      } else if (event.key === 'b' || event.key === 'B') {
        event.preventDefault();
        pinCurrentMoment();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [model.episode, model.file, playback.current, stepTurn, pinCurrentMoment]);

  const showCreator = creatorOpen || !model.episode;
  const showEditor = model.editorOpen && !!model.draft;
  const isCurrentPinned = model.notes.some(note => note.kind === 'bookmark' && note.turn === activeIndex);
  const hasQueue = !!model.activePlaylistId && model.queue.length > 0;
  const hasPrevTrack = hasQueue && model.queueIndex > 0;
  const hasNextTrack = hasQueue && model.queueIndex < model.queue.length - 1;

  return (
    <div className="page-scroll [&:where(*,#tw-sheet-style)]:[height:100%] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[scrollbar-width:thin] [&:where(*,#tw-sheet-style)]:[scrollbar-color:#393939_transparent] [&:where(*,#tw-sheet-style)]:[overscroll-behavior:contain] [@media_print]:[&:where(*,#tw-sheet-style)]:[overflow:visible]! [@media_print]:[&:where(*,#tw-sheet-style)]:[height:auto]! [@media_print]:[&:where(*,#tw-sheet-style)]:[max-height:none]! [@media_print]:[&:where(*,#tw-sheet-style)]:[position:static]! [@media_print]:[&:where(*,#tw-sheet-style)]:[background:transparent]! [@media_print]:[&:where(*,#tw-sheet-style)]:[padding:0px]! [@media_print]:[&:where(*,#tw-sheet-style)]:[border:0]! [@media_print]:[&:where(*,#tw-sheet-style)]:[box-shadow:none]! [&:where(*,#tw-sheet-style)]:[max-width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[background:#000]" style={{ background: "#000" }}>
      <div className={'page pod-page podcast-redesign ' + podcastDesign} data-react-podcast="">
        <style>{podcastRedesignCss}</style>
        <button
          type="button"
          className="backlink [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:7px] [&:where(*,#tw-sheet-style)]:[color:#a7a7a7] [&:where(*,#tw-sheet-style)]:[margin-bottom:17px] [&:where(*,#tw-sheet-style)]:[min-height:35px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-amoled)]:[margin-bottom:16px] [&:where(*,#tw-sheet-amoled)]:[display:inline-flex] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:6px] [&:where(*,#tw-sheet-amoled)]:[padding:0px] [&:where(*,#tw-sheet-amoled)]:[color:#8d8d94] [&:where(*,#tw-sheet-amoled)]:[background:transparent] [&:where(*,#tw-sheet-amoled)]:[border:0] [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[font-size:12px] [&:where(*,#tw-sheet-amoled)]:[font-weight:600] [&:where(*,#tw-sheet-amoled):hover]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[position:relative] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden]"
          data-route="practice"
          onClick={() => model.back()}
        >
          <Icon name="left" size={17} /> Studio
        </button>

        <header className="pod-header">
          <div className="pod-titleblock">
            <span className="pod-window-dots" aria-hidden="true"><i /><i /><i /></span>
            <h1>Podcasts</h1>
            <p>Turn a topic or lecture into a two-host conversation with live lyrics, notes and chapter quizzes.</p>
          </div>
          <div className="pod-header-actions">
            {model.episode && (
              <button
                type="button"
                className={'pod-lib-toggle' + (libraryOpen ? ' is-open' : '')}
                aria-expanded={libraryOpen}
                onClick={() => {
                  if (showCreator) {
                    setCreatorOpen(false);
                    setLibraryOpen(true);
                  } else {
                    setLibraryOpen(value => !value);
                  }
                }}
              >
                <Icon name="panel" size={16} />
                <span>Library</span>
                <small>{model.saved.length}</small>
              </button>
            )}
            {model.episode && (
              <button
                type="button"
                className="pod-new"
                onClick={() => {
                  setCreatorOpen(value => !value);
                  setLibraryOpen(false);
                }}
                aria-expanded={showCreator}
              >
                <Icon name={showCreator ? 'close' : 'plus'} size={16} />
                <span>{showCreator ? 'Close creator' : 'New episode'}</span>
              </button>
            )}
          </div>
        </header>

        <div className={'pod-layout' + (!libraryOpen && model.episode ? ' is-focus' : '')}>
          <div className="pod-main">
            {showEditor ? <ScriptEditorPanel model={model} /> : showCreator && <CreateEpisode model={model} />}
            <Progress model={model} />
            {model.error && !showEditor && (
              <p role="alert" className="pod-error">
                {model.error}
              </p>
            )}
            {model.episode && !showCreator && !showEditor && libraryOpen && (
              <Library
                model={model}
                playback={playback}
                playbackRef={playbackRef}
                reducedMotion={!workspace.prefs.motion || workspace.prefs.performance === 'lite'}
                compact
              />
            )}
            {model.episode && !showCreator && !showEditor && (
              <div className="pod-deck">
                {askOpen && model.episode && (
                  <div className="pod-deck-wide">
                    <AskHostsPanel
                      model={model}
                      turn={askTurn}
                      currentTime={playback.current}
                      contextText={segmentPreview(model.episode.segments[askTurn]?.md || '', 200)}
                      onResume={resumeFromOverlay}
                      onClose={resumeFromOverlay}
                    />
                  </div>
                )}
                {quizState && model.episode && (
                  <div className="pod-deck-wide">
                    <ChapterQuizPanel
                      model={model}
                      chapterIndex={quizState.chapterIndex}
                      turn={quizState.turn}
                      onContinue={resumeFromOverlay}
                      onSkip={resumeFromOverlay}
                    />
                  </div>
                )}
                <PodcastPlayer
                  model={model}
                  starts={timeline.starts}
                  activeIndex={activeIndex}
                  currentTime={playback.current}
                  points={points}
                  bookmarks={bookmarks}
                  isCurrentPinned={isCurrentPinned}
                  playing={playback.playing}
                  duration={playback.duration}
                  onPinMoment={pinCurrentMoment}
                  onStepTurn={stepTurn}
                  onPlayback={handlePlayback}
                  handleRef={playbackRef}
                  libraryOpen={libraryOpen}
                  onToggleLibrary={() => setLibraryOpen(value => !value)}
                  onFocusLyrics={() => {
                    const target = sectionRef.current;
                    if (target) {
                      const reduced =
                        document.documentElement.classList.contains('optical-still') ||
                        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                      target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
                    }
                  }}
                  audioRevision={model.audioRevision}
                  onRaiseHand={openAsk}
                  onEpisodeEnded={model.onEpisodeEnded}
                  chapterTitle={chapterTitle}
                  onPrevChapter={() => stepChapter(-1)}
                  onNextChapter={() => stepChapter(1)}
                  canPrevChapter={activeChapterIndex > 0}
                  canNextChapter={activeChapterIndex < points.length - 1}
                  hasQueue={hasQueue}
                  hasPrevTrack={hasPrevTrack}
                  hasNextTrack={hasNextTrack}
                  onPrevTrack={model.prevQueue}
                  onNextTrack={model.nextQueue}
                />
                {model.episode && (
                  <StudyStage
                    model={model}
                    episode={model.episode}
                    starts={timeline.starts}
                    estimated={timeline.estimated}
                    activeIndex={activeIndex}
                    currentTime={playback.current}
                    duration={playback.duration}
                    playing={playback.playing}
                    points={points}
                    bookmarks={bookmarks}
                    onSeekTurn={seekToTurn}
                    onSeekTime={seekToTime}
                    onTogglePinTurn={togglePinTurn}
                    onRemoveBookmark={removeBookmark}
                    onPinCurrent={pinCurrentMoment}
                    onToast={workspace.toast}
                    sectionRef={sectionRef}
                  />
                )}
              </div>
            )}
            {(showCreator || showEditor) && (
              <Library
                model={model}
                playback={playback}
                playbackRef={playbackRef}
                reducedMotion={!workspace.prefs.motion || workspace.prefs.performance === 'lite'}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
