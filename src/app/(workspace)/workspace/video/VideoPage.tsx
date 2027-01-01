'use client';

import SourcePicker from '../../_components/SourcePicker';
import { useSourceScope } from '../../_components/useSourceScope';
import { useEffect, useState } from 'react';
import type { video_document, video_summary } from '../../../../modules/study/video';
import { Icon } from '../../_components/Icon';
import { StudyGlyph } from '../_studio/tool-glyphs';
import ToolPage from '../../_components/ToolPage';
import dynamic from 'next/dynamic';
import { createStudioArtifacts, exportStudioText, SavedArtifacts, studioDate, useTopicPrefill, type StudioWorkspace } from '../report/studio-artifacts';
import { GenStatus } from '../_studio/gen-status';

const VideoPresentation = dynamic(() => import('./VideoPresentation'), { ssr: false });

const styles = { editorial: 'Editorial', cinematic: 'Cinematic', classroom: 'Classroom', minimal: 'Minimal' };
type Style = keyof typeof styles;

const useVideos = createStudioArtifacts<video_document, Style, video_summary>({
  path: '/video',
  field: 'video',
  choiceField: 'style',
  label: 'video overview',
  busyLabel: 'Video',
  defaultChoice: 'editorial',
  read(value) {
    const video = value as video_document | undefined;
    return video && typeof video.title === 'string' && Array.isArray(video.slides) && video.slides.length ? video : null;
  },
});

let lastSlide: { video: video_document; index: number } | undefined;

function videoScript(video: video_document) {
  return [video.title, video.subtitle || '', '', ...video.slides.flatMap((slide, index) => [
    `Slide ${index + 1}: ${slide.title}`, `Narration: ${slide.narration}`, 'Key points:',
    ...slide.bullets.map(bullet => `- ${bullet}`), `Visual: ${slide.visual || 'Concept slide'}`, '',
  ])].join('\n');
}

function VideoStage({
  video, style, index, changeSlide, playing, togglePlaying,
}: {
  video: video_document;
  style: string;
  index: number;
  changeSlide: (index: number) => void;
  playing: boolean;
  togglePlaying: () => void;
}) {
  const slide = video.slides[index];
  return (
    <div className="video-stage" data-playing={playing}>
      <div className="video-frame">
        <div className="video-meta"><span>Slide {index + 1} of {video.slides.length}</span><span>{video.style || style}</span></div>
        <p className="video-scene">{slide.visual || slide.title}</p>
        <div className="video-copy"><h2>{slide.title}</h2><ul>{slide.bullets.map((bullet, index) => <li key={index}>{bullet}</li>)}</ul></div>
      </div>
      <div className="video-narration"><span>Narration</span><p>{slide.narration}</p></div>
      <div className="video-controls">
        <div className="video-dots" aria-label="Slides">
          {video.slides.map((item, position) => <button key={position} type="button" className={`video-dot${position === index ? ' active' : ''}`}
            onClick={() => changeSlide(position)} aria-label={`Slide ${position + 1}: ${item.title}`} aria-current={position === index} />)}
        </div>
        <div className="video-buttons">
          <button className="action secondary" type="button" disabled={index === 0} onClick={() => changeSlide(index - 1)}><Icon name="left" size={17} /> Previous</button>
          <button className="action primary" type="button" aria-pressed={playing} onClick={togglePlaying}><Icon name={playing ? 'pause' : 'play'} size={17} /> {playing ? 'Pause' : 'Play narration'}</button>
          <button className="action secondary" type="button" disabled={index === video.slides.length - 1} onClick={() => changeSlide(index + 1)}>Next <Icon name="right" size={17} /></button>
        </div>
      </div>
    </div>
  );
}

export default function VideoPage(workspace: StudioWorkspace) {
  const { ready, navigate } = workspace;
  const { scope, picker } = useSourceScope();
  const state = useVideos(workspace);
  useTopicPrefill(state.setTopic);
  const { choice, current, error, operation, topic } = state;
  const video = current?.content;
  const busy = operation?.type === 'generate';
  const [position, setPosition] = useState(lastSlide);
  const [playback, setPlayback] = useState<video_document>();
  const [presentation, setPresentation] = useState<{ video: video_document; index: number }>();
  const index = video && video === position?.video ? position.index : 0;
  const playing = !!video && playback === video;

  useEffect(() => {
    if (!playing || !video) return;
    const slide = video.slides[index];
    const advance = () => {
      if (index === video.slides.length - 1) setPlayback(undefined);
      else {
        lastSlide = { video, index: index + 1 };
        setPosition(lastSlide);
      }
    };
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      const timer = setTimeout(advance, Math.min(18000, Math.max(5000, slide.narration.length * 55)));
      return () => clearTimeout(timer);
    }
    const speech = new SpeechSynthesisUtterance(slide.narration);
    speech.lang = 'en-US';
    speech.rate = 0.98;
    speech.onend = advance;
    speech.onerror = () => setPlayback(undefined);
    window.speechSynthesis.speak(speech);
    return () => {
      speech.onend = null;
      speech.onerror = null;
      window.speechSynthesis.cancel();
    };
  }, [video, index, playing]);

  const actions = current && video && (
    <div className="studio-actions react-study-actions">
      <button className="action secondary" type="button" onClick={() => { setPlayback(undefined); setPresentation({ video, index }); }}><Icon name="play" size={17} /> Present</button>
      <button className="action secondary" type="button" onClick={() => exportStudioText(current.topic || video.title, 'video-script.txt', videoScript(video))}>
        <Icon name="download" size={17} /> Export script
      </button>
    </div>
  );

  return (
    <ToolPage back={() => navigate('practice')} title="Video overview" description="Turn a topic into a narrated slide deck" actions={actions}>
      <div className="video-studio react-study-tool">
        <SourcePicker compact {...picker} disabled={!!operation} />
        <form id="studioVideoForm" className="live-card-form studio-form" onSubmit={event => { event.preventDefault(); setPlayback(undefined); void state.generate(scope); }}>
          <label>Topic<input name="topic" maxLength={4000} value={topic} placeholder="e.g. Chemical bonding" required disabled={!ready || !!operation} onChange={event => state.setTopic(event.target.value)} /></label>
          <label>Style<select name="style" value={choice} disabled={!ready || !!operation} onChange={event => state.setChoice(event.target.value as Style)}>
            {Object.entries(styles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <button className="action primary" type="submit" disabled={!ready || !!operation}>{busy ? 'Storyboarding…' : 'Generate overview'}</button>
          {busy && <GenStatus label="Storyboarding" />}
          <small>Narration uses your browser’s speech synthesis and stays on this device.</small>
        </form>
        {busy && <p className="video-busy" role="status">Writing slides and narration…</p>}
        {error && <p role="alert">{error}</p>}
        {current && video ? (
          <VideoStage video={video} style={current.choice} index={index} playing={playing}
            togglePlaying={() => setPlayback(playing ? undefined : video)}
            changeSlide={index => { lastSlide = { video, index }; setPosition(lastSlide); }} />
        ) : !busy && <div className="report-empty"><StudyGlyph route="video" accent="#e6a1a3" /><div><h2>A narrated overview, built from a topic</h2><p>Each slide pairs a short narration with the key points to remember. Play it with your browser voice, or step through at your own pace.</p></div></div>}
        <SavedArtifacts heading="Saved video overviews" label="Video overviews" rows={state.rows} loading={state.loading} error={state.listError}
          active={current?.id} operation={operation} describe={row => `${row.topic} · ${row.slides} slides · ${studioDate(row.created)}`}
          open={state.open} remove={state.remove} refresh={state.refresh} />
      </div>
      {presentation && <VideoPresentation video={presentation.video} startIndex={presentation.index} close={() => setPresentation(undefined)} />}
    </ToolPage>
  );
}
