import type { SourceScope } from '../../_components/useSourceScope';
import { useEffect } from 'react';
import type { useWorkspace } from '../../_components/WorkspaceProvider';
import { createToolState, downloadToolText, toolFilename, toolIdPattern, toolSocketUrl, useTopicPrefill } from '../studio/tool-state';
import type { PodcastModel } from './PodcastPage';

type Episode = NonNullable<PodcastModel['episode']>;
type SavedEpisode = Omit<PodcastModel['saved'][number], 'path'>;
type Options = PodcastModel['styles'];

const styles: Options = [
  ['explainer', 'Explainer', 'Clear, structured walkthrough of the core ideas'],
  ['deep-dive', 'Deep dive', 'Mechanisms, evidence, examples and misconceptions'],
  ['quick-review', 'Quick review', 'Focused, high-yield revision of the essentials'],
  ['exam-prep', 'Exam prep', 'Likely exam questions, model answers and traps'],
  ['story', 'Story', 'A narrative thread with concrete scenes and examples'],
  ['debate', 'Debate', 'Two hosts test interpretations and weigh evidence'],
];
const lengths: Options = [
  ['short', 'Short', '8 tight segments'], ['standard', 'Standard', '10–12 segments'], ['long', 'Long', '14–16 segments'],
];
const audioPath = (id: string) => `/podcast/download/${id}/podcast.mp3`;
const label = (options: Options, id: string, fallback: string) => options.find(item => item[0] === id)?.[1] ?? fallback;
const storageFull = 'Generated-file storage is full. Delete saved files or contact the administrator.';

const podcast = createToolState({
  topic: '', style: 'explainer', length: 'standard', createRequest: 0,
  episodeStyle: 'explainer', episodeLength: 'standard', episode: null as Episode | null, file: '',
  busy: false, error: '', status: '', progress: 0, rate: 1,
  transcriptQuery: '', libraryQuery: '', opening: '',
  saved: [] as SavedEpisode[], savedBusy: false, savedError: '', savedLoaded: false, next: null as string | null,
});
let refreshSaved = false;
let episodeRevision = 0;

function prefill(topic: string) {
  const { busy, createRequest } = podcast.read();
  if (!busy) podcast.update({ topic, createRequest: createRequest + 1 });
}

function change(field: string, value: string | number) {
  if (field === 'topic' || field === 'transcriptQuery' || field === 'libraryQuery') podcast.update({ [field]: String(value) });
  if (field === 'style' && styles.some(item => item[0] === value)) podcast.update({ style: String(value) });
  if (field === 'length' && lengths.some(item => item[0] === value)) podcast.update({ length: String(value) });
  if (field === 'rate' && typeof value === 'number' && [0.8, 1, 1.25, 1.5, 1.75, 2].includes(value)) podcast.update({ rate: value });
}

function starts(value: unknown): Episode['starts'] {
  return Array.isArray(value) && value.every(item => Number.isFinite(item)) ? value : undefined;
}

function timings(value: unknown, total: number, requireWords = false): Episode['wordTimings'] {
  if (!Array.isArray(value) || value.length !== total || !value.every(list => Array.isArray(list) &&
    (!requireWords || list.length > 0) && list.every(word => word && typeof word.text === 'string' &&
      Number.isFinite(word.start) && Number.isFinite(word.end)))) return undefined;
  return value;
}

function parseEpisode(value: Episode | undefined): Episode | null {
  if (!value || typeof value.title !== 'string' || typeof value.summary !== 'string' ||
    !Array.isArray(value.segments) || !value.segments.length || value.segments.length > 16 ||
    !value.segments.every(item => item && (item.spk === 'A' || item.spk === 'B') && typeof item.md === 'string')) return null;
  return {
    title: value.title, summary: value.summary, segments: value.segments,
    starts: starts(value.starts), wordTimings: timings(value.wordTimings, value.segments.length),
  };
}

async function load(more = false) {
  const { savedBusy, next } = podcast.read();
  if (savedBusy) { if (!more) refreshSaved = true; return; }
  if (more && !next) return;
  podcast.update({ savedBusy: true, savedError: '' });
  try {
    const response = await fetch('/podcast' + (more && next ? `?after=${encodeURIComponent(next)}` : ''), { cache: 'no-store' });
    if (!response.ok) throw new Error();
    const { files, next: cursor } = await response.json() as { files: SavedEpisode[]; next?: string | null };
    if (!Array.isArray(files) || !files.every(file => file && typeof file.id === 'string' && toolIdPattern.test(file.id) &&
      Number.isFinite(file.created) && Number.isFinite(file.size)) || (cursor != null && typeof cursor !== 'string')) throw new Error();
    const previous = podcast.read().saved;
    const known = new Set(previous.map(file => file.id));
    podcast.update({ saved: more ? [...previous, ...files.filter(file => !known.has(file.id))] : files,
      savedLoaded: true, next: cursor || null });
  } catch {
    podcast.update({ savedError: 'Could not load saved files.' });
  } finally {
    podcast.update({ savedBusy: false });
    if (refreshSaved) { refreshSaved = false; void load(); }
  }
}

async function deleteEpisode(id: string) {
  if (podcast.read().savedBusy || !toolIdPattern.test(id) || !window.confirm('Delete this saved file?')) return;
  podcast.update({ savedBusy: true, savedError: '' });
  try {
    const path = audioPath(id);
    const response = await fetch(path, { method: 'DELETE' });
    if (!response.ok) throw new Error();
    const { file, saved } = podcast.read();
    podcast.update({ saved: saved.filter(item => item.id !== id), ...(
      file === path ? { file: '', episode: null, status: '', progress: 0 } : {}) });
    refreshSaved = true;
  } catch {
    podcast.update({ savedError: 'Could not delete the file.' });
  } finally {
    podcast.update({ savedBusy: false });
    if (refreshSaved) { refreshSaved = false; void load(); }
  }
}

async function loadTimings(id: string, episode: Episode, revision: number) {
  try {
    const response = await fetch(`/podcast/${encodeURIComponent(id)}/timings`, { method: 'POST', cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json();
    const wordTimings = timings(data.wordTimings, episode.segments.length, true);
    if (revision === episodeRevision && podcast.read().file === audioPath(id) && wordTimings) {
      podcast.update({ episode: { ...episode, starts: starts(data.starts) ?? episode.starts, wordTimings } });
    }
  } catch {}
}

async function open(id: string) {
  const current = podcast.read();
  if (current.busy || current.opening || !toolIdPattern.test(id)) return;
  podcast.update({ opening: id, error: '' });
  try {
    const response = await fetch(`/podcast/${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(response.status === 404 ? 'This saved episode has no transcript metadata.' : 'Could not open this saved podcast.');
    const { podcast: record } = await response.json() as { podcast?: Pick<SavedEpisode, 'topic' | 'style' | 'length'> & { script: Episode } };
    const episode = parseEpisode(record?.script);
    if (!record || !episode) throw new Error('Could not read this saved podcast.');
    const style = styles.some(item => item[0] === record.style) ? record.style : 'explainer';
    const length = lengths.some(item => item[0] === record.length) ? record.length : 'standard';
    const topic = typeof record.topic === 'string' ? record.topic : '';
    podcast.update({ episode, file: audioPath(id), topic, style, length, episodeStyle: style, episodeLength: length,
      status: 'Ready to listen.', progress: 100, transcriptQuery: '' });
    const revision = ++episodeRevision;
    if (!episode.wordTimings) void loadTimings(id, episode, revision);
  } catch (error) {
    podcast.update({ error: error instanceof Error ? error.message : 'Could not open this saved podcast.' });
  } finally {
    podcast.update({ opening: '' });
  }
}

async function generate(scope?: SourceScope) {
  const state = podcast.read();
  const topic = state.topic.trim();
  const { style, length } = state;
  if (!topic || state.busy || state.opening) return;
  episodeRevision++;
  podcast.update({ topic, episodeStyle: style, episodeLength: length, busy: true, episode: null, file: '',
    error: '', status: 'Preparing your script…', progress: 0, transcriptQuery: '' });
  try {
    const response = await fetch('/podcast', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic, style, length, scope }),
    });
    if (!response.ok) throw new Error(response.status === 409 ? storageFull
      : response.status === 429 ? 'Podcast generation is busy. Try again shortly.' : 'Could not start the podcast.');
    const job = await response.json() as Record<string, unknown>;
    const url = toolSocketUrl('/ws/podcast', 'pid', job);
    if (!url || typeof job.pid !== 'string') throw new Error('Invalid podcast stream.');
    const path = audioPath(job.pid);
    const socket = new WebSocket(url);
    let received = false;
    let failed = false;
    socket.onmessage = event => {
      try {
        const value = JSON.parse(event.data);
        if (value.type === 'script') {
          const episode = parseEpisode(value.data);
          if (!episode) throw new Error();
          podcast.update({ episode, status: 'Recording audio…' });
        } else if (value.type === 'audio_progress' && Number.isInteger(value.i) && Number.isInteger(value.len) && value.len > 0) {
          podcast.update({ progress: Math.max(0, Math.min(100, Math.round((value.i + 1) / value.len * 100))),
            status: `Recording part ${value.i + 1} of ${value.len}…` });
        } else if (value.type === 'audio') {
          if (value.file !== path) throw new Error();
          received = true;
          const { episode } = podcast.read();
          podcast.update({ file: path, progress: 100, status: 'Ready to listen.',
            episode: episode ? { ...episode, starts: starts(value.starts) ?? episode.starts,
              wordTimings: timings(value.wordTimings, episode.segments.length) ?? episode.wordTimings } : null });
          void load();
          socket.close();
        } else if (value.type === 'error') {
          failed = true;
          podcast.update({ error: value.error === 'storage full' ? storageFull
            : 'Could not generate the podcast. Check your model and speech settings.', status: '', progress: 0 });
          socket.close();
        }
      } catch {
        failed = true;
        podcast.update({ error: 'Could not read the podcast response.', status: '' });
        socket.close();
      }
    };
    socket.onerror = () => {
      failed = true;
      podcast.update({ error: 'The podcast connection was interrupted.', status: '' });
    };
    socket.onclose = () => {
      podcast.update({ busy: false, ...(!received && !failed ? { error: 'The connection closed before the podcast was ready.', status: '' } : {}) });
    };
  } catch (error) {
    podcast.update({ busy: false, status: '', error: error instanceof Error ? error.message : 'Could not start the podcast.' });
  }
}

function transcript(episode: Episode) {
  return `${episode.title}\n${episode.summary}\n\n${episode.segments.map(segment => `Speaker ${segment.spk}: ${segment.md}`).join('\n\n')}`;
}

export function usePodcastModel({ navigate, toast, ready }: Pick<ReturnType<typeof useWorkspace>, 'navigate' | 'toast' | 'ready'>): PodcastModel {
  const model = podcast.useSnapshot();
  const prefillTopic = useTopicPrefill(prefill);
  useEffect(() => {
    if (ready && !podcast.read().savedLoaded && !podcast.read().savedBusy) void load();
  }, [ready]);
  return {
    ...model, styles, lengths, createRequest: prefillTopic ? model.createRequest : 0,
    episodeStyle: label(styles, model.episodeStyle, 'Explainer'),
    episodeLength: label(lengths, model.episodeLength, 'Standard'),
    saved: model.saved.map(file => ({
      ...file, title: typeof file.title === 'string' ? file.title : '', topic: typeof file.topic === 'string' ? file.topic : '',
      style: label(styles, file.style, 'Explainer'), length: label(lengths, file.length, 'Standard'), path: audioPath(file.id),
    })),
    more: !!model.next, back: () => navigate('practice'), generate, open, delete: deleteEpisode, load, change,
    copy: () => {
      if (!model.episode) return;
      if (!navigator.clipboard?.writeText) { toast('Clipboard is unavailable in this browser.'); return; }
      void navigator.clipboard.writeText(transcript(model.episode))
        .then(() => toast('Transcript copied.'), () => toast('Could not copy the transcript.'));
    },
    downloadTranscript: () => {
      if (model.episode) downloadToolText(`${toolFilename(model.episode.title, 'podcast')}-transcript.txt`, transcript(model.episode), toast);
    },
  };
}
