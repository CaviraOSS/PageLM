'use client';

import { useEffect, useState, type SyntheticEvent } from 'react';
import { Icon } from '../../_components/Icon';
import PodcastPlayer, { PodcastCover } from './PodcastPlayer';

type Option = [string, string, string];

type Episode = {
  title: string;
  summary: string;
  segments: { spk: 'A' | 'B'; md: string }[];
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

// Kill the event before the old document-level click handlers see it or every
// little click fires twice. Fucking legacy listeners, man.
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

function CreateEpisode({ model }: { model: PodcastModel }) {
  const disabled = model.busy || !!model.opening;
  const style = model.styles.find(option => option[0] === model.style);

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
      <h2>Create an episode</h2>

      <label className="pod-topic">
        <span>Topic</span>
        <textarea
          name="topic"
          aria-label="Podcast topic"
          placeholder="What would you like to listen to?"
          maxLength={4000}
          rows={3}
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
        <div
          className="pod-format-grid"
          role="group"
          aria-label="Podcast format"
        >
          {model.styles.map(([id, label, description]) => (
            <button
              className={
                'pod-format' + (model.style === id ? ' selected' : '')
              }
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
              <span>{label}</span>
              {model.style === id && <Icon name="check" size={15} />}
            </button>
          ))}
        </div>
        <p className="pod-format-hint">{style?.[2]}</p>
      </fieldset>

      <fieldset className="pod-fieldset">
        <legend>Episode length</legend>
        <div
          className="pod-length-grid"
          role="group"
          aria-label="Episode length"
        >
          {model.lengths.map(([id, label, description]) => (
            <button
              className={
                'pod-length' + (model.length === id ? ' selected' : '')
              }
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

      <div className="pod-create-footer">
        <span>
          <Icon name="mic" size={16} /> Two-host audio & transcript
        </span>
        <button
          className="pod-generate"
          type="submit"
          disabled={disabled || !model.topic.trim()}
        >
          <Icon name="audio" size={18} />
          {model.busy ? 'Generating…' : 'Generate podcast'}
          <Icon name="right" size={17} />
        </button>
      </div>
    </form>
  );
}

function Progress({ model }: { model: PodcastModel }) {
  if (!model.busy) return null;

  // Once there's an episode object the backend is actually rendering audio and
  // gives us a real percentage. Before that it's all lies and indeterminate CSS.
  const recording = !!model.episode;

  return (
    <div className="pod-progress" role="status" aria-live="polite">
      <div>
        <span className="pod-progress-dot" />
        <strong>{model.status || 'Preparing your script…'}</strong>
        {recording && <small>{model.progress}%</small>}
      </div>
      <div
        className={
          'pod-progress-track' + (!recording ? ' indeterminate' : '')
        }
      >
        <i style={{ width: (recording ? model.progress : 35) + '%' }} />
      </div>
    </div>
  );
}

function Transcript({ model }: { model: PodcastModel }) {
  const episode = model.episode;
  if (!episode) return null;

  const query = model.transcriptQuery.trim().toLowerCase();
  const matches = episode.segments.filter(
    segment =>
      !query ||
      ('Speaker ' + segment.spk + ' ' + segment.md)
        .toLowerCase()
        .includes(query),
  );
  const words = episode.segments.reduce(
    (count, segment) =>
      count +
      (segment.md.trim() ? segment.md.trim().split(/\s+/).length : 0),
    0,
  );

  return (
    <section className="pod-transcript" aria-label="Transcript">
      <div className="pod-section-head">
        <div>
          <h2>Transcript</h2>
          <p>
            {episode.segments.length} turns · {words.toLocaleString()} words
          </p>
        </div>
        <div className="pod-section-actions">
          <button
            type="button"
            className="pod-icon-action"
            aria-label="Copy transcript"
            title="Copy transcript"
            onClick={model.copy}
          >
            <Icon name="copy" size={18} />
          </button>
          <button
            type="button"
            className="pod-icon-action"
            aria-label="Download transcript"
            title="Download transcript"
            onClick={model.downloadTranscript}
          >
            <Icon name="download" size={18} />
          </button>
        </div>
      </div>

      <label className="pod-search">
        <Icon name="search" size={17} />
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

      <div className="pod-transcript-list">
        {episode.segments.map((segment, index) => {
          const match =
            !query ||
            ('Speaker ' + segment.spk + ' ' + segment.md)
              .toLowerCase()
              .includes(query);
          return (
            <article
              key={index}
              className={'pod-turn speaker-' + segment.spk.toLowerCase()}
              hidden={!match}
            >
              <span className="pod-speaker-avatar">{segment.spk}</span>
              <div>
                <h3>Speaker {segment.spk}</h3>
                <p>{segment.md}</p>
              </div>
            </article>
          );
        })}
        {matches.length === 0 && (
          <p className="pod-empty">No transcript lines match that search.</p>
        )}
      </div>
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
            {model.more ? '+' : ''} saved episodes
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
          <Icon name="history" size={18} />
        </button>
      </div>

      <label className="pod-search">
        <Icon name="search" size={17} />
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
              <PodcastCover small />
              {file.title ? (
                <button
                  type="button"
                  className="pod-episode-link"
                  disabled={
                    model.busy || !!model.opening || model.savedBusy
                  }
                  onClick={() => model.open(file.id)}
                >
                  <strong>{file.title}</strong>
                  <span>
                    {file.path === model.file
                      ? 'Selected episode'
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
                  <Icon name="download" size={16} />
                </a>
                <button
                  type="button"
                  className="pod-icon-action pod-delete"
                  disabled={
                    model.savedBusy || model.busy || !!model.opening
                  }
                  aria-label={'Delete ' + (file.title || 'episode')}
                  title="Delete"
                  onClick={() => model.delete(file.id)}
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            </div>
          </article>
        ))}

        {!rows.length && !model.savedError && (
          <div className="pod-library-empty">
            <Icon name="audio" size={28} />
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

  // The legacy toolbar can ask for the compose form by bumping createRequest.
  // Once an episode exists the creator closes itself; the request effect only
  // fires when that counter actually changes, so it won't fight the user.
  useEffect(() => {
    if (model.episode) setCreatorOpen(false);
  }, [model.episode]);
  useEffect(() => {
    if (model.createRequest) setCreatorOpen(true);
  }, [model.createRequest]);

  const showCreator = creatorOpen || !model.episode;

  return (
    <div className="page-scroll [&:where(*,#tw-sheet-style)]:[height:100%] [&:where(*,#tw-sheet-style)]:[overflow:auto] [&:where(*,#tw-sheet-style)]:[scrollbar-width:thin] [&:where(*,#tw-sheet-style)]:[scrollbar-color:#393939_transparent] [&:where(*,#tw-sheet-style)]:[overscroll-behavior:contain] [@mediaprint]:[&:where(*,#tw-sheet-style)]:[overflow:visible]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[height:auto]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[max-height:none]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[position:static]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[background:transparent]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[padding:0px]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[border:0]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[box-shadow:none]! [&:where(*,#tw-sheet-style)]:[max-width:100%] [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)]:[background:transparent] [&:where(*,#tw-sheet-style)_.practice-tile]:[background:#050505] [&:where(*,#tw-sheet-style)_.practice-tile]:[border-color:#ffffff1c] [&:where(*,#tw-sheet-style)_.practice-tile]:[box-shadow:none] [&:where(*,#tw-sheet-style)_.practice-tile]:[backdrop-filter:none] [&:where(*,#tw-sheet-style)_.practice-tile]:[-webkit-backdrop-filter:none] [&:where(*,#tw-sheet-style)_.practice-tile:hover]:[background:#0b0b0b] [&:where(*,#tw-sheet-style)_.practice-tile:hover]:[border-color:#ffffff4a] [&:where(*,#tw-sheet-style)_.practice-tile:hover]:[box-shadow:none] [&:where(*,#tw-sheet-style)_.live-card-form_input]:[background:#030303] [&:where(*,#tw-sheet-style)_.live-card-form_input]:[border-color:#ffffff24] [&:where(*,#tw-sheet-style)_.live-card-form_input]:[box-shadow:none] [&:where(*,#tw-sheet-style)_.live-card-form_select]:[background:#030303] [&:where(*,#tw-sheet-style)_.live-card-form_select]:[border-color:#ffffff24] [&:where(*,#tw-sheet-style)_.live-card-form_select]:[box-shadow:none] [&:where(*,#tw-sheet-style)_.live-card-form_textarea]:[background:#030303] [&:where(*,#tw-sheet-style)_.live-card-form_textarea]:[border-color:#ffffff24] [&:where(*,#tw-sheet-style)_.live-card-form_textarea]:[box-shadow:none]">
      <div className="page pod-page [&:where(*,#tw-sheet-style)]:[max-width:100%] [&:where(*,#tw-sheet-style)]:[margin:auto] [&:where(*,#tw-sheet-style)]:[padding:33px_30px_85px] [@media(max-width:780px)]:[&:where(*,#tw-sheet-style)]:[padding:28px_23px_70px] [@media(max-width:600px)]:[&:where(*,#tw-sheet-style)]:[padding:25px_16px_45px] [@media(max-width:740px)]:[&:where(*,#tw-sheet-style)]:[padding:16px_16px_28px] [@mediaprint]:[&:where(*,#tw-sheet-style)]:[overflow:visible]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[height:auto]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[max-height:none]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[position:static]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[background:transparent]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[padding:0px]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[border:0]! [@mediaprint]:[&:where(*,#tw-sheet-style)]:[box-shadow:none]! [&:where(*,#tw-sheet-style)]:[min-width:0px] [&:where(*,#tw-sheet-style)_>_*]:[max-width:100%] [&:where(*,#tw-sheet-style)_>_*]:[min-width:0px] [&:where(*,#tw-sheet-style)_:is(img,svg,canvas,video,iframe)]:[max-width:100%] [&:where(*,#tw-sheet-style)_:is(p,h1,h2,h3,h4,h5,h6,li,dd,dt,blockquote,figcaption,code,span,strong,a,small)]:[overflow-wrap:anywhere] [&:where(*,#tw-sheet-style)_input]:[max-width:100%] [&:where(*,#tw-sheet-style)_input]:[min-width:0px] [&:where(*,#tw-sheet-style)_select]:[max-width:100%] [&:where(*,#tw-sheet-style)_select]:[min-width:0px] [&:where(*,#tw-sheet-style)_textarea]:[max-width:100%] [&:where(*,#tw-sheet-style)_textarea]:[min-width:0px] [&:where(*,#tw-sheet-style)_pre]:[max-width:100%] [&:where(*,#tw-sheet-style)_pre]:[overflow-x:auto] [&:where(*,#tw-sheet-style)_table]:[max-width:100%] [&:where(*,#tw-sheet-style)_td]:[min-width:0px] [&:where(*,#tw-sheet-style)_td]:[overflow-wrap:anywhere] [&:where(*,#tw-sheet-style)_th]:[min-width:0px] [&:where(*,#tw-sheet-style)_th]:[overflow-wrap:anywhere] [&:where(*,#tw-sheet-amoled)]:[max-width:980px] [&:where(*,#tw-sheet-amoled)]:[padding:32px_32px_88px] [@media(max-width:960px)]:[&:where(*,#tw-sheet-amoled)]:[padding:26px_20px_84px] [@media(max-width:760px)]:[&:where(*,#tw-sheet-amoled)]:[padding:22px_16px_84px]" data-react-podcast="">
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
            <p>Turn a topic into a two-host conversation.</p>
          </div>
          {model.episode && (
            <button
              type="button"
              className="pod-new"
              onClick={() => setCreatorOpen(value => !value)}
              aria-expanded={showCreator}
            >
              <Icon name={showCreator ? 'close' : 'plus'} size={18} />
              {showCreator ? 'Close creator' : 'New episode'}
            </button>
          )}
        </header>

        <div className="pod-layout">
          <div className="pod-main">
            {showCreator && <CreateEpisode model={model} />}
            <Progress model={model} />
            {model.error && (
              <p role="alert" className="pod-error">
                {model.error}
              </p>
            )}
            <PodcastPlayer model={model} />
            <Transcript model={model} />
          </div>
          <Library model={model} />
        </div>
      </div>
    </div>
  );
}
