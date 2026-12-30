'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type SyntheticEvent,
} from 'react';
import { Icon } from '../../_components/Icon';
import PodcastPlayer, {
  PodcastCover,
  type PlaybackHandle,
  type PlaybackSnapshot,
} from './PodcastPlayer';
import { podcastDesign } from './podcast-design';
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

type Option = [string, string, string];

type Episode = {
  title: string;
  summary: string;
  segments: { spk: 'A' | 'B'; md: string }[];
  starts?: number[];
};

type SavedEpisode = {
  id: string;
  title: string;
  topic: string;
  style: string;
  length: string;
  created: number;
  size: number;
  path: string;
};

export type PodcastModel = {
  topic: string;
  style: string;
  length: string;
  createRequest: number;
  episodeStyle: string;
  episodeLength: string;
  styles: Option[];
  lengths: Option[];
  episode: Episode | null;
  file: string;
  busy: boolean;
  error: string;
  status: string;
  progress: number;
  rate: number;
  transcriptQuery: string;
  libraryQuery: string;
  opening: string;
  saved: SavedEpisode[];
  savedBusy: boolean;
  savedError: string;
  savedLoaded: boolean;
  more: boolean;
  back: () => void;
  generate: () => void;
  open: (id: string) => void;
  delete: (id: string) => void;
  load: (more: boolean) => void;
  copy: () => void;
  downloadTranscript: () => void;
  change: (field: string, value: string | number) => void;
};

type StageTab = 'lyrics' | 'keypoints' | 'pinned';
type SpeakerFilter = 'all' | 'A' | 'B' | 'pinned';

// Kill the event before the legacy document-level click handlers see it.
const stop = (event: SyntheticEvent) => {
  event.stopPropagation();
  event.nativeEvent.stopImmediatePropagation();
};

const formatIcons: Record<string, string> = {
  explainer: 'learn',
  'deep-dive': 'notes',
  'quick-review': 'clock',
  'exam-prep': 'quiz',
  story: 'library',
  debate: 'learn',
};

function pinStorageKey(file: string, title: string) {
  return 'pagelm.podcast.pins:' + (file || title || 'current');
}

function readStoredPins(key: string): PodcastBookmark[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PodcastBookmark =>
        !!item &&
        typeof item === 'object' &&
        typeof (item as PodcastBookmark).turn === 'number' &&
        typeof (item as PodcastBookmark).time === 'number' &&
        typeof (item as PodcastBookmark).label === 'string',
    );
  } catch {
    return [];
  }
}

function downloadMarkdown(filename: string, content: string) {
  if (typeof Blob !== 'function' || typeof URL.createObjectURL !== 'function') return;
  const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderCueText(md: string) {
  return md.split(/(\[[a-z][a-z ]*\])/g).map((part, index) =>
    /^\[[a-z][a-z ]*\]$/.test(part) ? (
      <span className="pod-cue" key={index}>
        {part.slice(1, -1)}
      </span>
    ) : (
      part
    ),
  );
}

function CreateEpisode({ model }: { model: PodcastModel }) {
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

  return (
    <form
      id="livePodcastForm"
      className="pod-create"
      onSubmit={event => {
        event.preventDefault();
        stop(event);
        model.generate();
      }}
    >
      <div className="pod-creator-title">
        <span className="podcast-mark">
          <Icon name="audio" size={23} />
        </span>
        <div>
          <h2>Create an episode</h2>
          <p className="pod-creator-sub">Generate a synced two-host podcast with keypoints and study notes.</p>
        </div>
      </div>

      <label className="pod-topic">
        <span>Topic</span>
        <textarea
          name="topic"
          aria-label="Podcast topic"
          placeholder="What would you like to listen to?"
          maxLength={4000}
          rows={2}
          required
          value={model.topic}
          disabled={disabled}
          onChange={event => {
            stop(event);
            model.change('topic', event.target.value);
          }}
        />
      </label>

      <fieldset className="pod-fieldset">
        <legend>Format</legend>
        <div className="pod-format-grid" role="group" aria-label="Podcast format">
          {model.styles.map(([id, label, description]) => (
            <button
              className={'pod-format' + (model.style === id ? ' selected' : '')}
              key={id}
              type="button"
              disabled={disabled}
              aria-pressed={model.style === id}
              title={description}
              onClick={event => {
                stop(event);
                model.change('style', id);
              }}
            >
              <Icon name={formatIcons[id] || 'audio'} size={17} />
              <span className="pod-format-copy">
                <strong>{label}</strong>
                <small>{description}</small>
              </span>
              {model.style === id && <Icon name="check" size={15} />}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="pod-fieldset">
        <legend>Episode length</legend>
        <div className="pod-length-grid" role="group" aria-label="Episode length">
          {model.lengths.map(([id, label, description]) => (
            <button
              className={'pod-length' + (model.length === id ? ' selected' : '')}
              key={id}
              type="button"
              disabled={disabled}
              aria-pressed={model.length === id}
              onClick={event => {
                stop(event);
                model.change('length', id);
              }}
            >
              <strong>{label}</strong>
              <small>{description}</small>
            </button>
          ))}
        </div>
      </fieldset>

      {speech && (
        <div className="pod-voice-info">
          <Icon name="mic" size={16} />
          <strong>{speech.label}</strong>
          <span>
            · {speech.expressiveTags ? 'Expressive audio tags enabled' : 'Natural dialogue'}
          </span>
        </div>
      )}

      <div className="pod-create-footer">
        <span>Two hosts · Synced lyrics · Keypoints</span>
        <button
          className="pod-generate"
          type="submit"
          disabled={disabled || !model.topic.trim()}
        >
          <Icon name="audio" size={17} />
          {model.busy ? 'Generating…' : 'Generate podcast'}
          <Icon name="right" size={16} />
        </button>
      </div>
    </form>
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
}) {
  const [tab, setTab] = useState<StageTab>('lyrics');
  const [speakerFilter, setSpeakerFilter] = useState<SpeakerFilter>('all');
  const [autoFollow, setAutoFollow] = useState(true);
  const [copiedKeypoints, setCopiedKeypoints] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const turnRefs = useRef<(HTMLElement | null)[]>([]);
  const programmaticScroll = useRef(false);

  const pinnedTurns = useMemo(() => new Set(bookmarks.map(item => item.turn)), [bookmarks]);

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
    <section className="pod-transcript" aria-label="Transcript and keypoints">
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
            <span>Live lyrics</span>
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
            <span>Pinned</span>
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
        </div>
      </div>

      {points.length > 0 && tab === 'lyrics' && (
        <div className="pod-chapter-strip" aria-label="Jump to keypoint">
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
                onChange={event => {
                  stop(event);
                  model.change('transcriptQuery', event.target.value);
                }}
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
                const stamp = starts[index];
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
                    <div className="pod-turn-rail" aria-hidden="true">
                      <i />
                    </div>
                    <span className="pod-speaker-avatar">{segment.spk}</span>
                    <div className="pod-turn-body">
                      <div className="pod-turn-head">
                        <h3>Speaker {segment.spk}</h3>
                        {stamp !== undefined && (
                          <span className="pod-turn-time">{formatTime(stamp)}</span>
                        )}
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
                      </div>
                      <p>{renderCueText(segment.md)}</p>
                    </div>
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
              <h2>Pinned moments</h2>
              <p>Saved highlights for this episode. Press B anytime during playback to pin.</p>
            </div>
            <button type="button" className="pod-study-action" onClick={onPinCurrent}>
              <Icon name="bookmark" size={15} />
              <span>Pin {formatTime(currentTime)}</span>
            </button>
          </div>

          {bookmarks.length ? (
            <div className="pod-keypoints-list">
              {bookmarks.map((mark, index) => (
                <article key={mark.turn + '-' + mark.time + '-' + index} className="pod-keypoint-card">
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
                    <span className="pod-kp-speaker">Turn {mark.turn + 1}</span>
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
              <strong>No pinned moments yet</strong>
              <p>Click Pin in the player bar or next to any lyric line to save key timestamps.</p>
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

function Library({ model }: { model: PodcastModel }) {
  const query = model.libraryQuery.trim().toLowerCase();
  const rows = model.saved.filter(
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

  return (
    <aside className="pod-library" aria-label="Saved podcasts">
      <div className="pod-section-head">
        <div>
          <h2>Your library</h2>
          <p>
            {model.saved.length}
            {model.more ? '+' : ''} saved {model.saved.length === 1 ? 'episode' : 'episodes'}
          </p>
        </div>
        <button
          type="button"
          className="pod-icon-action"
          aria-label="Refresh library"
          title="Refresh library"
          disabled={model.savedBusy}
          onClick={() => model.load(false)}
        >
          <Icon name="history" size={17} />
        </button>
      </div>

      <label className="pod-search">
        <Icon name="search" size={16} />
        <input
          id="podcastLibrarySearch"
          type="search"
          placeholder="Search episodes"
          aria-label="Search saved podcasts"
          value={model.libraryQuery}
          onChange={event => {
            stop(event);
            model.change('libraryQuery', event.target.value);
          }}
        />
      </label>

      {model.savedError && (
        <div role="alert" className="pod-error">
          {model.savedError}{' '}
          <button
            type="button"
            className="pod-text-action"
            onClick={() => model.load(false)}
          >
            Retry
          </button>
        </div>
      )}

      <div className="pod-library-list">
        {rows.map(file => (
          <article
            key={file.id}
            className={
              'pod-library-item' + (file.path === model.file ? ' current' : '')
            }
          >
            <div className="pod-library-title">
              <PodcastCover small playing={false} />
              {file.title ? (
                <button
                  type="button"
                  className="pod-episode-link"
                  disabled={model.busy || !!model.opening || model.savedBusy}
                  onClick={() => model.open(file.id)}
                >
                  <strong>{file.title}</strong>
                  <span>
                    {file.path === model.file
                      ? 'Now open'
                      : model.opening === file.id
                        ? 'Opening…'
                        : file.style + ' · ' + file.length}
                  </span>
                </button>
              ) : (
                <div className="pod-episode-link">
                  <strong>Audio-only episode</strong>
                  <span>Saved audio</span>
                </div>
              )}
            </div>

            <div className="pod-library-foot">
              <span>
                {new Date(file.created).toLocaleDateString(undefined, {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}{' '}
                · {Math.max(1, Math.ceil(file.size / 1024))} KB
              </span>
              <div>
                <a
                  className="pod-icon-action"
                  href={file.path}
                  download
                  aria-label={'Download ' + (file.title || 'episode')}
                  title="Download"
                >
                  <Icon name="download" size={15} />
                </a>
                <button
                  type="button"
                  className="pod-icon-action pod-delete"
                  disabled={model.savedBusy || model.busy || !!model.opening}
                  aria-label={'Delete ' + (file.title || 'episode')}
                  title="Delete"
                  onClick={() => model.delete(file.id)}
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </div>
          </article>
        ))}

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
      </div>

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
    </aside>
  );
}

export default function PodcastPage({ model }: { model: PodcastModel }) {
  const [creatorOpen, setCreatorOpen] = useState(
    !model.episode || model.createRequest > 0,
  );
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [playback, setPlayback] = useState<PlaybackSnapshot>({
    current: 0,
    duration: 0,
    playing: false,
  });
  const playbackRef = useRef<PlaybackHandle | null>(null);

  const storageKey = model.episode
    ? pinStorageKey(model.file, model.episode.title)
    : '';
  const [bookmarks, setBookmarks] = useState<PodcastBookmark[]>([]);

  useEffect(() => {
    setBookmarks(storageKey ? readStoredPins(storageKey) : []);
  }, [storageKey]);

  const saveBookmarks = useCallback(
    (updater: (prev: PodcastBookmark[]) => PodcastBookmark[]) => {
      setBookmarks(prev => {
        const next = updater(prev);
        if (storageKey) {
          try {
            window.localStorage.setItem(storageKey, JSON.stringify(next));
          } catch {}
        }
        return next;
      });
    },
    [storageKey],
  );

  useEffect(() => {
    if (model.episode && !model.busy) setCreatorOpen(false);
  }, [model.episode, model.busy]);

  useEffect(() => {
    if (model.createRequest) setCreatorOpen(true);
  }, [model.createRequest]);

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

  const togglePinTurn = useCallback(
    (turnIndex: number) => {
      if (!model.episode) return;
      const segment = model.episode.segments[turnIndex];
      if (!segment) return;
      saveBookmarks(prev => {
        if (prev.some(item => item.turn === turnIndex)) {
          return prev.filter(item => item.turn !== turnIndex);
        }
        const raw = podcastWords(segment.md);
        const label = raw.length > 120 ? raw.slice(0, 117).trimEnd() + '…' : raw;
        const time = timeline.starts[turnIndex] ?? playback.current;
        return [...prev, { turn: turnIndex, time, label }].sort(
          (a, b) => a.time - b.time,
        );
      });
    },
    [model.episode, saveBookmarks, timeline.starts, playback.current],
  );

  const pinCurrentMoment = useCallback(() => {
    if (!model.episode) return;
    const turn = Math.max(0, activeIndex);
    togglePinTurn(turn);
  }, [model.episode, activeIndex, togglePinTurn]);

  const removeBookmark = useCallback(
    (index: number) => {
      saveBookmarks(prev => prev.filter((_, idx) => idx !== index));
    },
    [saveBookmarks],
  );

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
  const isCurrentPinned = bookmarks.some(item => item.turn === activeIndex);

  return (
    <div className="page-scroll [&:where(*,#tw-sheet-style)]:[height:100%] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[scrollbar-width:thin] [&:where(*,#tw-sheet-style)]:[scrollbar-color:#393939_transparent] [&:where(*,#tw-sheet-style)]:[overscroll-behavior:contain] [@media_print]:[&:where(*,#tw-sheet-style)]:[overflow:visible]! [@media_print]:[&:where(*,#tw-sheet-style)]:[height:auto]! [@media_print]:[&:where(*,#tw-sheet-style)]:[max-height:none]! [@media_print]:[&:where(*,#tw-sheet-style)]:[position:static]! [@media_print]:[&:where(*,#tw-sheet-style)]:[background:transparent]! [@media_print]:[&:where(*,#tw-sheet-style)]:[padding:0px]! [@media_print]:[&:where(*,#tw-sheet-style)]:[border:0]! [@media_print]:[&:where(*,#tw-sheet-style)]:[box-shadow:none]! [&:where(*,#tw-sheet-style)]:[max-width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[background:transparent]">
      <div className={'page pod-page ' + podcastDesign} data-react-podcast="">
        <button
          type="button"
          className="backlink [&:where(*,#tw-sheet-style)]:[display:flex] [&:where(*,#tw-sheet-style)]:[align-items:center] [&:where(*,#tw-sheet-style)]:[gap:7px] [&:where(*,#tw-sheet-style)]:[color:#a7a7a7] [&:where(*,#tw-sheet-style)]:[margin-bottom:17px] [&:where(*,#tw-sheet-style)]:[min-height:35px] [&:where(*,#tw-sheet-style)]:[font-size:13px] [&:where(*,#tw-sheet-amoled)]:[margin-bottom:16px] [&:where(*,#tw-sheet-amoled)]:[display:inline-flex] [&:where(*,#tw-sheet-amoled)]:[align-items:center] [&:where(*,#tw-sheet-amoled)]:[gap:6px] [&:where(*,#tw-sheet-amoled)]:[padding:0px] [&:where(*,#tw-sheet-amoled)]:[color:#8d8d94] [&:where(*,#tw-sheet-amoled)]:[background:transparent] [&:where(*,#tw-sheet-amoled)]:[border:0] [&:where(*,#tw-sheet-amoled)]:[cursor:pointer] [&:where(*,#tw-sheet-amoled)]:[font-size:12px] [&:where(*,#tw-sheet-amoled)]:[font-weight:600] [&:where(*,#tw-sheet-amoled):hover]:[color:#fff] [&:where(*,#tw-sheet-amoled)]:[-webkit-tap-highlight-color:transparent] [&:where(*,#tw-sheet-amoled)]:[position:relative] [&:where(*,#tw-sheet-amoled)]:[overflow:hidden]"
          data-route="practice"
          onClick={event => {
            stop(event);
            model.back();
          }}
        >
          <Icon name="left" size={17} /> Studio
        </button>

        <header className="pod-header">
          <div>
            <h1>Podcast</h1>
            <p>Turn a topic into a two-host conversation with live lyrics and keypoints.</p>
          </div>
          <div className="pod-header-actions">
            {model.episode && (
              <button
                type="button"
                className={'pod-lib-toggle' + (libraryOpen ? ' is-open' : '')}
                aria-expanded={libraryOpen}
                onClick={() => setLibraryOpen(value => !value)}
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
                onClick={() => setCreatorOpen(value => !value)}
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
            {showCreator && <CreateEpisode model={model} />}
            <Progress model={model} />
            {model.error && (
              <p role="alert" className="pod-error">
                {model.error}
              </p>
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
                const target = document.querySelector('.pod-transcript');
                if (target) {
                  const reduced =
                    document.documentElement.classList.contains('optical-still') ||
                    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                  target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
                }
              }}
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
              />
            )}
          </div>
          <Library model={model} />
        </div>
      </div>
    </div>
  );
}
