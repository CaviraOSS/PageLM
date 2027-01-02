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
import { AiButton } from '@/components/pagelm/ai-button';
import { ScrubbableVideoReveal } from '@/components/pagelm/scrubbable-video-reveal';

const VideoPresentation = dynamic(() => import('./VideoPresentation'), { ssr: false });

const styles = { editorial: 'Editorial', cinematic: 'Cinematic', classroom: 'Classroom', minimal: 'Minimal' };
type Style = keyof typeof styles;

const VIDEO_CSS = `
.vid-amoled-root{min-height:100%;background:#000000;color:#f5f5f5;}
.vid-amoled-root .studio-form{background:#080809 !important;border:1px solid #222225 !important;border-radius:14px !important;padding:16px !important;}
.vid-amoled-root .studio-form input,.vid-amoled-root .studio-form select{background:#050506 !important;border:1px solid #242428 !important;color:#f5f5f5 !important;border-radius:10px !important;}
.vid-amoled-root .report-empty{background:#080809 !important;border:1px solid #222225 !important;border-radius:14px !important;}
.vid-amoled-root .action.secondary{background:#101012 !important;border:1px solid #252529 !important;color:#ececf0 !important;}
.vid-amoled-root .action.secondary:hover:not(:disabled){background:#18181b !important;border-color:#3a3a42 !important;color:#ffffff !important;}
`;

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
    <div className="vid-amoled-root">
      <style>{VIDEO_CSS}</style>
      <ToolPage back={() => navigate('practice')} title="Video overview" description="Turn a topic into a narrated, frame-scrubbable storyboard" actions={actions}>
        <div className="video-studio react-study-tool">
          <SourcePicker compact {...picker} disabled={!!operation} />
          <form id="studioVideoForm" className="live-card-form studio-form" onSubmit={event => { event.preventDefault(); setPlayback(undefined); void state.generate(scope); }}>
            <label>Topic<input name="topic" maxLength={4000} value={topic} placeholder="e.g. Chemical bonding" required disabled={!ready || !!operation} onChange={event => state.setTopic(event.target.value)} /></label>
            <label>Style<select name="style" value={choice} disabled={!ready || !!operation} onChange={event => state.setChoice(event.target.value as Style)}>
              {Object.entries(styles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <AiButton
                variant="solid"
                loadingLabel={['Storyboarding', 'Writing narration']}
                doneLabel="Overview ready"
                disabled={!ready || !!operation || !topic.trim()}
                onClick={() => {
                  setPlayback(undefined);
                  return state.generate(scope);
                }}
              >
                Generate overview
              </AiButton>
              {busy && <GenStatus label="Storyboarding" />}
            </div>
            <small>Narration uses your browser’s speech synthesis and stays on this device.</small>
          </form>
          {busy && <p className="video-busy" role="status">Writing slides and narration…</p>}
          {error && <p role="alert">{error}</p>}
          {current && video ? (
            <ScrubbableVideoReveal
              title={video.title}
              subtitle={video.subtitle}
              styleLabel={styles[(video.style as Style) in styles ? (video.style as Style) : (current.choice as Style)] ?? current.choice}
              slides={video.slides}
              activeSlideIndex={index}
              onSlideChange={nextIndex => {
                lastSlide = { video, index: nextIndex };
                setPosition(lastSlide);
              }}
              playing={playing}
              onTogglePlaying={() => setPlayback(playing ? undefined : video)}
            />
          ) : !busy && (
            <div className="report-empty">
              <StudyGlyph route="video" accent="#f5f5f5" />
              <div>
                <h2>A narrated storyboard you can scrub frame by frame</h2>
                <p>Each slide renders real storyboard frames paired with narration and key takeaways. Scrub across frames with pointer or arrow keys, or play with browser speech.</p>
              </div>
            </div>
          )}
          <SavedArtifacts heading="Saved video overviews" label="Video overviews" rows={state.rows} loading={state.loading} error={state.listError}
            active={current?.id} operation={operation} describe={row => `${row.topic} · ${row.slides} slides · ${studioDate(row.created)}`}
            open={state.open} remove={state.remove} refresh={state.refresh} />
        </div>
        {presentation && <VideoPresentation video={presentation.video} startIndex={presentation.index} close={() => setPresentation(undefined)} />}
      </ToolPage>
    </div>
  );
}
