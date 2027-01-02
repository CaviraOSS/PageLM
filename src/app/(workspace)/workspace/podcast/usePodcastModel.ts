import type { SourceScope } from '../../_components/useSourceScope';
import { useEffect } from 'react';
import type { useWorkspace } from '../../_components/WorkspaceProvider';
import { createToolState, downloadToolText, toolFilename, toolIdPattern, toolSocketUrl, useTopicPrefill } from '../studio/tool-state';
import { default_podcast_hosts, podcast_persona_presets } from '../../../../modules/audio/podcast-presets.ts';
import type {
  AskHostAnswer,
  ChapterQuiz,
  Episode,
  EpisodeSegment,
  HostConfig,
  Playlist,
  PodcastConfig,
  PodcastModel,
  PodcastNote,
  SavedEpisode,
  VoiceCatalog,
} from './podcast-types';

type Options = PodcastModel['styles'];
type Vocab = { styles: Options; lengths: Options };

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
const vocab: Vocab = { styles, lengths };
const audioPath = (id: string) => `/podcast/download/${id}/podcast.mp3`;
const label = (options: Options, id: string, fallback: string) => options.find(item => item[0] === id)?.[1] ?? fallback;
const storageFull = 'Generated-file storage is full. Delete saved files or contact the administrator.';
const defaultHosts = (): { A: HostConfig; B: HostConfig } => ({
  A: { ...default_podcast_hosts.A, provider: '', model: '', voice: '' },
  B: { ...default_podcast_hosts.B, provider: '', model: '', voice: '' },
});

const podcast = createToolState({
  topic: '', style: 'explainer', length: 'standard', createRequest: 0,
  episodeStyle: 'explainer', episodeLength: 'standard', episode: null as Episode | null, file: '',
  busy: false, error: '', status: '', progress: 0, rate: 1,
  transcriptQuery: '', libraryQuery: '', opening: '',
  saved: [] as SavedEpisode[], savedBusy: false, savedError: '', savedLoaded: false, next: null as string | null,
  episodeId: '', audioRevision: 0, playRequest: 0,
  language: 'en', hosts: defaultHosts(), expressionTags: true,
  voices: null as VoiceCatalog | null, voicesBusy: false, voicesError: '',
  draft: null as Episode | null, editorOpen: false,
  sourceMode: 'topic' as 'topic' | 'lecture', lectureTranscript: '', lectureTitle: '', lectureBusy: false, lectureError: '',
  notes: [] as PodcastNote[], notesBusy: false, notesError: '',
  playlists: [] as Playlist[], playlistsLoaded: false, playlistsBusy: false, playlistsError: '', activePlaylistId: '', queue: [] as string[], queueIndex: 0,
  silenceSkip: false, quizEnabled: false,
});
let refreshSaved = false;
let refreshPlaylists = false;
let episodeRevision = 0;

function prefill(topic: string) {
  const { busy, createRequest } = podcast.read();
  if (!busy) podcast.update({ topic, createRequest: createRequest + 1 });
}

function change(field: string, value: string | number | boolean) {
  if (field === 'topic' || field === 'transcriptQuery' || field === 'libraryQuery') podcast.update({ [field]: String(value) });
  if (field === 'lectureTranscript' || field === 'lectureTitle') podcast.update({ [field]: String(value), lectureError: '' });
  if (field === 'style' && styles.some(item => item[0] === value)) podcast.update({ style: String(value) });
  if (field === 'length' && lengths.some(item => item[0] === value)) podcast.update({ length: String(value) });
  if (field === 'language' && typeof value === 'string') podcast.update({ language: value });
  if (field === 'sourceMode' && (value === 'topic' || value === 'lecture')) podcast.update({ sourceMode: value, error: '' });
  if (field === 'rate' && typeof value === 'number' && [0.8, 1, 1.25, 1.5, 1.75, 2].includes(value)) podcast.update({ rate: value });
  if (field === 'expressionTags' || field === 'silenceSkip' || field === 'quizEnabled') podcast.update({ [field]: !!value });
}

function changeHost(spk: 'A' | 'B', field: keyof HostConfig, value: string) {
  const state = podcast.read();
  const current = state.hosts[spk];
  let next: HostConfig = { ...current, [field]: value };
  if (field === 'provider') next = { ...current, provider: value, model: '', voice: '' };
  if (field === 'preset') {
    const preset = podcast_persona_presets.find(item => item.id === value);
    if (preset) next = { ...next, preset: preset.id, role: preset.role, persona: preset.persona };
  }
  podcast.update({ hosts: { ...state.hosts, [spk]: next } });
}

const hostPayload = (host: HostConfig) => ({
  name: host.name.trim() || 'Host',
  role: host.role.trim(),
  persona: host.persona.trim(),
  ...(host.preset ? { preset: host.preset } : {}),
  ...(host.provider ? { provider: host.provider } : {}),
  ...(host.model ? { model: host.model } : {}),
  ...(host.voice ? { voice: host.voice } : {}),
});

const customHosts = (hosts: { A: HostConfig; B: HostConfig }) => {
  const baseline = defaultHosts();
  return JSON.stringify({ A: hostPayload(hosts.A), B: hostPayload(hosts.B) }) !==
    JSON.stringify({ A: hostPayload(baseline.A), B: hostPayload(baseline.B) });
};

function configExtras(state: ReturnType<typeof podcast.read>) {
  return {
    language: state.language,
    hosts: { A: hostPayload(state.hosts.A), B: hostPayload(state.hosts.B) },
    expressionTags: state.expressionTags,
  };
}

function hasCustomConfig(state: ReturnType<typeof podcast.read>) {
  return state.language !== 'en' || state.expressionTags === false || customHosts(state.hosts);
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
    !Array.isArray(value.segments) || !value.segments.length || value.segments.length > 40 ||
    !value.segments.every(item => item && (item.spk === 'A' || item.spk === 'B') && typeof item.md === 'string')) return null;
  return {
    title: value.title, summary: value.summary,
    segments: value.segments.map(item => ({ spk: item.spk, md: item.md, ...(typeof item.emotion === 'string' && item.emotion ? { emotion: item.emotion } : {}) })),
    starts: starts(value.starts), wordTimings: timings(value.wordTimings, value.segments.length),
    ...(typeof value.duration === 'number' && Number.isFinite(value.duration) ? { duration: value.duration } : {}),
    ...(typeof value.revision === 'number' && Number.isFinite(value.revision) ? { revision: value.revision } : {}),
  };
}

function parseHost(spk: 'A' | 'B', saved?: Partial<HostConfig>): HostConfig {
  const base = defaultHosts()[spk];
  const clean = (value: unknown) => typeof value === 'string' ? value : '';
  return {
    name: clean(saved?.name) || base.name,
    role: clean(saved?.role) || base.role,
    persona: clean(saved?.persona) || base.persona,
    preset: clean(saved?.preset) || base.preset,
    provider: clean(saved?.provider),
    model: clean(saved?.model),
    voice: clean(saved?.voice),
  };
}

function serverError(value: unknown) {
  if (value === 'storage full') return storageFull;
  if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 220);
  return 'Could not generate the podcast. Check your model and speech settings.';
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
    const { file, saved, playlists, activePlaylistId, queue } = podcast.read();
    podcast.update({
      saved: saved.filter(item => item.id !== id),
      playlists: playlists.map(playlist => ({ ...playlist, items: playlist.items.filter(item => item.podcastId !== id) })),
      queue: queue.filter(item => item !== id),
      ...(activePlaylistId && queue.filter(item => item !== id).length === 0 ? { activePlaylistId: '' } : {}),
      ...(file === path ? { file: '', episode: null, episodeId: '', status: '', progress: 0, notes: [] } : {}),
    });
    refreshSaved = true;
    if (refreshPlaylists) void loadPlaylists();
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

async function open(id: string, autoplay = false) {
  const current = podcast.read();
  if (current.busy || current.opening || !toolIdPattern.test(id)) return;
  podcast.update({ opening: id, error: '' });
  try {
    const response = await fetch(`/podcast/${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(response.status === 404 ? 'This saved episode has no transcript metadata.' : 'Could not open this saved podcast.');
    const { podcast: record } = await response.json() as {
      podcast?: { topic?: string; style?: string; length?: string; language?: string; config?: PodcastConfig; updated?: number; script: Episode };
    };
    const episode = parseEpisode(record?.script);
    if (!record || !episode) throw new Error('Could not read this saved podcast.');
    const style = styles.some(item => item[0] === record.style) ? record.style : 'explainer';
    const length = lengths.some(item => item[0] === record.length) ? record.length : 'standard';
    const topic = typeof record.topic === 'string' ? record.topic : '';
    const config = (record.config && typeof record.config === 'object' ? record.config : {}) as PodcastConfig;
    const savedHosts = config.hosts || {};
    const hosts = { A: parseHost('A', savedHosts.A), B: parseHost('B', savedHosts.B) };
    const language = typeof record.language === 'string' ? record.language : (typeof config.language === 'string' ? config.language : 'en');
    const latest = podcast.read();
    const queueIndex = latest.queue.indexOf(id);
    podcast.update({
      episode, file: audioPath(id), episodeId: id, audioRevision: Number(record.updated) || episode.revision || Date.now(),
      topic, style, length, episodeStyle: style, episodeLength: length,
      language, hosts, expressionTags: config.expressionTags !== false,
      status: 'Ready to listen.', progress: 100, transcriptQuery: '', notes: [],
      ...(queueIndex >= 0 ? { queueIndex } : {}),
      ...(autoplay ? { playRequest: latest.playRequest + 1 } : {}),
    });
    const revision = ++episodeRevision;
    if (!episode.wordTimings) void loadTimings(id, episode, revision);
    void loadNotes('pagelm.podcast.pins:' + audioPath(id));
  } catch (error) {
    podcast.update({ error: error instanceof Error ? error.message : 'Could not open this saved podcast.' });
  } finally {
    podcast.update({ opening: '' });
  }
}

async function voicesLoad(discover = false) {
  if (podcast.read().voicesBusy) return;
  podcast.update({ voicesBusy: true, voicesError: '' });
  try {
    const response = await fetch('/podcast/voices' + (discover ? '?discover=1' : ''), { cache: 'no-store' });
    if (!response.ok) throw new Error();
    const data = await response.json() as { ok?: boolean; active?: string; providers?: unknown };
    if (!data?.ok || typeof data.active !== 'string' || !Array.isArray(data.providers)) throw new Error();
    podcast.update({ voices: { active: data.active, providers: data.providers as VoiceCatalog['providers'] }, voicesBusy: false });
  } catch {
    podcast.update({ voicesBusy: false, voicesError: 'Could not load speech providers from settings.' });
  }
}

function draftScript(scope?: SourceScope) {
  const state = podcast.read();
  const topic = state.topic.trim();
  if (state.busy || state.opening) return;
  if (state.sourceMode === 'lecture' && state.lectureTranscript.trim().length < 20) {
    podcast.update({ error: 'Add a lecture transcript or upload a recording first.' });
    return;
  }
  if (state.sourceMode === 'topic' && !topic) return;
  episodeRevision++;
  podcast.update({ busy: true, error: '', status: 'Drafting your script…', progress: 0, draft: null, editorOpen: false });
  void (async () => {
    try {
      const endpoint = state.sourceMode === 'lecture' ? '/podcast/lecture' : '/podcast';
      const body = state.sourceMode === 'lecture'
        ? { transcript: state.lectureTranscript.trim(), title: state.lectureTitle.trim() || undefined, style: state.style, length: state.length, scope, mode: 'draft', ...configExtras(state) }
        : { topic, style: state.style, length: state.length, scope, mode: 'draft', ...configExtras(state) };
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(response.status === 429 ? 'Podcast generation is busy. Try again shortly.' : payload?.error || 'Could not draft the script.');
      }
      const job = await response.json() as Record<string, unknown>;
      const url = toolSocketUrl('/ws/podcast', 'pid', job);
      if (!url || typeof job.pid !== 'string') throw new Error('Invalid podcast stream.');
      const socket = new WebSocket(url);
      let got = false, failed = false;
      socket.onmessage = event => {
        try {
          const value = JSON.parse(event.data) as Record<string, unknown>;
          if (value.type === 'script') {
            const drafted = parseEpisode(value.data as Episode | undefined);
            if (!drafted) throw new Error();
            got = true;
            podcast.update({ draft: drafted, editorOpen: true, busy: false, status: 'Script ready to edit.', progress: 0, error: '' });
          } else if (value.type === 'draft' || value.type === 'done') {
            socket.close();
          } else if (value.type === 'error') {
            failed = true;
            podcast.update({ busy: false, error: serverError(value.error), status: '', progress: 0 });
            socket.close();
          }
        } catch {
          failed = true;
          podcast.update({ busy: false, error: 'Could not read the drafted script.', status: '' });
          socket.close();
        }
      };
      socket.onerror = () => {
        failed = true;
        podcast.update({ busy: false, error: 'The podcast connection was interrupted.', status: '' });
      };
      socket.onclose = () => {
        podcast.update({ busy: false, ...(!got && !failed ? { error: 'The connection closed before the script was ready.', status: '' } : {}) });
      };
    } catch (error) {
      podcast.update({ busy: false, status: '', error: error instanceof Error ? error.message : 'Could not draft the script.' });
    }
  })();
}

function updateDraftMeta(patch: { title?: string; summary?: string }) {
  const { draft } = podcast.read();
  if (!draft) return;
  podcast.update({ draft: { ...draft, ...(patch.title !== undefined ? { title: patch.title } : {}), ...(patch.summary !== undefined ? { summary: patch.summary } : {}) } });
}

function updateDraftSegment(index: number, patch: Partial<EpisodeSegment>) {
  const { draft } = podcast.read();
  if (!draft || !draft.segments[index]) return;
  const segments = draft.segments.map((segment, idx) => idx === index ? {
    ...segment, ...patch,
    ...(patch.emotion === '' ? { emotion: undefined } : {}),
  } : segment);
  podcast.update({ draft: { ...draft, segments } });
}

function addDraftSegment() {
  const { draft } = podcast.read();
  if (!draft || draft.segments.length >= 40) return;
  const last = draft.segments.at(-1);
  const nextSpk: 'A' | 'B' = last?.spk === 'A' ? 'B' : 'A';
  podcast.update({ draft: { ...draft, segments: [...draft.segments, { spk: nextSpk, md: '' }] } });
}

function removeDraftSegment(index: number) {
  const { draft } = podcast.read();
  if (!draft || draft.segments.length <= 1) return;
  podcast.update({ draft: { ...draft, segments: draft.segments.filter((_, idx) => idx !== index) } });
}

function cancelDraft() {
  podcast.update({ draft: null, editorOpen: false, busy: false, status: '', progress: 0, error: '' });
}

function synthesizeDraft(scope?: SourceScope) {
  const state = podcast.read();
  const draft = state.draft;
  if (!draft || state.busy || state.opening) return;
  if (!draft.title.trim() || draft.segments.some(segment => !segment.md.trim())) {
    podcast.update({ error: 'Every segment needs spoken text and the episode needs a title.' });
    return;
  }
  episodeRevision++;
  podcast.update({
    busy: true, error: '', status: 'Synthesizing audio…', progress: 0,
    episode: null, file: '', episodeId: '', transcriptQuery: '', notes: [], editorOpen: true,
  });
  void (async () => {
    try {
      const response = await fetch('/podcast/synthesize', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          topic: state.topic.trim() || draft.title,
          title: draft.title,
          style: state.style, length: state.length, scope,
          ...configExtras(state),
          script: {
            title: draft.title.trim(),
            summary: draft.summary.trim(),
            segments: draft.segments.map(segment => ({
              spk: segment.spk, md: segment.md.trim(),
              ...(segment.emotion ? { emotion: segment.emotion } : {}),
            })),
          },
        }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(response.status === 409 ? storageFull : response.status === 429 ? 'Podcast generation is busy. Try again shortly.' : payload?.error || 'Could not start synthesis.');
      }
      const job = await response.json() as Record<string, unknown>;
      const url = toolSocketUrl('/ws/podcast', 'pid', job);
      if (!url || typeof job.pid !== 'string') throw new Error('Invalid podcast stream.');
      const pid = job.pid;
      const path = audioPath(pid);
      const socket = new WebSocket(url);
      let received = false, failed = false;
      socket.onmessage = event => {
        try {
          const value = JSON.parse(event.data) as Record<string, unknown>;
          if (value.type === 'script') {
            const episode = parseEpisode(value.data as Episode | undefined);
            if (!episode) throw new Error();
            podcast.update({ episode, status: 'Recording audio…' });
          } else if (value.type === 'audio_progress' && Number.isInteger(value.i) && Number.isInteger(value.len) && (value.len as number) > 0) {
            podcast.update({ progress: Math.max(0, Math.min(100, Math.round(((value.i as number) + 1) / (value.len as number) * 100))),
              status: `Recording part ${(value.i as number) + 1} of ${value.len as number}…` });
          } else if (value.type === 'audio') {
            if (value.file !== path) throw new Error();
            received = true;
            const { episode } = podcast.read();
            const revision = typeof value.revision === 'number' ? value.revision : Date.now();
            podcast.update({
              file: path, episodeId: pid, audioRevision: revision, progress: 100, status: 'Ready to listen.',
              editorOpen: false, draft: null,
              episode: episode ? {
                ...episode,
                starts: starts(value.starts) ?? episode.starts,
                wordTimings: timings(value.wordTimings, episode.segments.length) ?? episode.wordTimings,
                ...(typeof value.duration === 'number' && Number.isFinite(value.duration) ? { duration: value.duration } : {}),
              } : null,
            });
            void load();
            void loadNotes();
            socket.close();
          } else if (value.type === 'error') {
            failed = true;
            podcast.update({ error: serverError(value.error), status: '', progress: 0, busy: false, editorOpen: true });
            socket.close();
          }
        } catch {
          failed = true;
          podcast.update({ error: 'Could not read the podcast response.', status: '', busy: false, editorOpen: true });
          socket.close();
        }
      };
      socket.onerror = () => {
        failed = true;
        podcast.update({ error: 'The podcast connection was interrupted.', status: '', editorOpen: true });
      };
      socket.onclose = () => {
        podcast.update({ busy: false, ...(!received && !failed ? { error: 'The connection closed before the podcast was ready.', status: '', editorOpen: true } : {}) });
      };
    } catch (error) {
      podcast.update({ busy: false, status: '', error: error instanceof Error ? error.message : 'Could not start synthesis.', editorOpen: true });
    }
  })();
}

function transcribeLecture(file: File) {
  if (podcast.read().lectureBusy) return;
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    podcast.update({ lectureError: 'Recordings must be 10 MB or smaller.' });
    return;
  }
  podcast.update({ lectureBusy: true, lectureError: '' });
  void (async () => {
    try {
      const form = new FormData();
      form.set('file', file, file.name);
      const response = await fetch('/podcast/lecture/audio', { method: 'POST', body: form });
      const data = await response.json().catch(() => null) as { ok?: boolean; transcription?: string; error?: string } | null;
      if (!response.ok || !data?.ok || typeof data.transcription !== 'string') {
        throw new Error(data?.error === 'transcriber busy' ? 'Transcription is busy. Try again shortly.' : data?.error || 'Could not transcribe that recording.');
      }
      podcast.update({ lectureTranscript: data.transcription.slice(0, 60000), lectureBusy: false, lectureError: '' });
    } catch (error) {
      podcast.update({ lectureBusy: false, lectureError: error instanceof Error ? error.message : 'Could not transcribe that recording.' });
    }
  })();
}

async function loadNotes(legacyKey?: string) {
  const { episodeId } = podcast.read();
  if (!episodeId || !toolIdPattern.test(episodeId)) return;
  podcast.update({ notesBusy: true, notesError: '' });
  try {
    const response = await fetch(`/podcast/${encodeURIComponent(episodeId)}/notes`, { cache: 'no-store' });
    if (!response.ok) throw new Error();
    const data = await response.json() as { notes?: PodcastNote[] };
    if (!Array.isArray(data.notes)) throw new Error();
    let notes = data.notes.filter(note => note && typeof note.id === 'string' && typeof note.text === 'string' && Number.isFinite(note.time));
    if (legacyKey && typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(legacyKey);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            for (const item of parsed) {
              if (!item || typeof item !== 'object') continue;
              const time = Number((item as { time?: unknown }).time);
              const turn = Number((item as { turn?: unknown }).turn);
              const text = String((item as { label?: unknown }).label || '').trim();
              if (!Number.isFinite(time) || !Number.isFinite(turn) || !text) continue;
              if (notes.some(note => note.kind === 'bookmark' && Math.abs(note.time - time) < 0.5 && note.text === text)) continue;
              const migrated = await fetch(`/podcast/${encodeURIComponent(episodeId)}/notes`, {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ kind: 'bookmark', time: Math.max(0, time), turn: Math.max(0, Math.round(turn)), text: text.slice(0, 2000) }),
              });
              if (migrated.ok) {
                const payload = await migrated.json().catch(() => null) as { note?: PodcastNote } | null;
                if (payload?.note) notes = [...notes, payload.note];
              }
            }
            window.localStorage.removeItem(legacyKey);
          }
        }
      } catch {}
    }
    podcast.update({ notes: notes.sort((a, b) => a.time - b.time), notesBusy: false });
  } catch {
    podcast.update({ notesBusy: false, notesError: 'Could not load your notes.' });
  }
}

async function createNote(input: { text: string; time: number; turn: number; kind: 'bookmark' | 'note' }): Promise<boolean> {
  const { episodeId } = podcast.read();
  const text = input.text.replace(/\s+/g, ' ').trim().slice(0, 2000);
  if (!episodeId || !text) return false;
  try {
    const response = await fetch(`/podcast/${encodeURIComponent(episodeId)}/notes`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: input.kind, time: Math.max(0, input.time), turn: Math.max(0, Math.round(input.turn)), text }),
    });
    const data = await response.json().catch(() => null) as { note?: PodcastNote; error?: string } | null;
    if (!response.ok || !data?.note) throw new Error(data?.error || 'Could not save that note.');
    const { notes } = podcast.read();
    podcast.update({ notes: [...notes, data.note].sort((a, b) => a.time - b.time), notesError: '' });
    return true;
  } catch (error) {
    podcast.update({ notesError: error instanceof Error ? error.message : 'Could not save that note.' });
    return false;
  }
}

async function removeNote(noteId: string): Promise<boolean> {
  const { episodeId } = podcast.read();
  if (!episodeId || !toolIdPattern.test(noteId)) return false;
  try {
    const response = await fetch(`/podcast/${encodeURIComponent(episodeId)}/notes/${encodeURIComponent(noteId)}`, { method: 'DELETE' });
    if (!response.ok) throw new Error();
    podcast.update({ notes: podcast.read().notes.filter(note => note.id !== noteId), notesError: '' });
    return true;
  } catch {
    podcast.update({ notesError: 'Could not delete that note.' });
    return false;
  }
}

async function regenerateSegment(index: number, input: { spk: 'A' | 'B'; md: string; emotion?: string }): Promise<boolean> {
  const state = podcast.read();
  if (!state.episode || !state.episodeId || state.busy) return false;
  podcast.update({ busy: true, error: '', status: `Regenerating turn ${index + 1}…` });
  try {
    const response = await fetch(`/podcast/${encodeURIComponent(state.episodeId)}/segments/${index}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ spk: input.spk, md: input.md, ...(input.emotion ? { emotion: input.emotion } : {}) }),
    });
    const payload = await response.json().catch(() => null) as { ok?: boolean; error?: string; podcast?: { script: Episode; updated?: number }; revision?: number } | null;
    if (!response.ok || !payload?.ok || !payload.podcast) throw new Error(payload?.error || 'Could not regenerate this segment.');
    const episode = parseEpisode(payload.podcast.script);
    if (!episode) throw new Error('Could not read the updated episode.');
    podcast.update({
      episode,
      audioRevision: typeof payload.revision === 'number' ? payload.revision : (payload.podcast.updated || Date.now()),
      status: 'Segment updated.', progress: 100, busy: false, error: '',
    });
    return true;
  } catch (error) {
    podcast.update({ busy: false, status: '', error: error instanceof Error ? error.message : 'Could not regenerate this segment.' });
    return false;
  }
}

async function askHosts(question: string, turn: number): Promise<AskHostAnswer> {
  const { episodeId } = podcast.read();
  if (!episodeId) throw new Error('Open a saved episode first.');
  const response = await fetch(`/podcast/${encodeURIComponent(episodeId)}/ask`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ question: question.trim(), turn: Math.max(0, turn) }),
  });
  const payload = await response.json().catch(() => null) as ({ ok?: boolean; error?: string } & Partial<AskHostAnswer>) | null;
  if (!response.ok || !payload?.ok || typeof payload.answer !== 'string' || (payload.speaker !== 'A' && payload.speaker !== 'B')) {
    throw new Error(payload?.error || 'Could not answer right now.');
  }
  return {
    answer: payload.answer,
    speaker: payload.speaker,
    host: payload.host && typeof payload.host.name === 'string' ? payload.host : { name: payload.speaker === 'A' ? 'Host A' : 'Host B', role: '' },
    ...(payload.audio && typeof payload.audio.base64 === 'string' ? { audio: payload.audio } : {}),
  };
}

async function fetchChapterQuiz(input: { chapterIndex?: number; turn?: number }): Promise<ChapterQuiz> {
  const { episodeId } = podcast.read();
  if (!episodeId) throw new Error('Open a saved episode first.');
  const response = await fetch(`/podcast/${encodeURIComponent(episodeId)}/quiz`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...(input.chapterIndex !== undefined ? { chapterIndex: input.chapterIndex } : {}), ...(input.turn !== undefined ? { turn: input.turn } : {}) }),
  });
  const payload = await response.json().catch(() => null) as ({ ok?: boolean; error?: string } & Partial<ChapterQuiz>) | null;
  if (!response.ok || !payload?.ok || !payload.chapter || !Array.isArray(payload.items)) {
    throw new Error(payload?.error || 'Could not build a quiz for this chapter.');
  }
  return { chapter: payload.chapter, items: payload.items };
}

async function loadPlaylists() {
  const { playlistsBusy } = podcast.read();
  if (playlistsBusy) { refreshPlaylists = true; return; }
  podcast.update({ playlistsBusy: true, playlistsError: '' });
  try {
    const response = await fetch('/podcast/playlists', { cache: 'no-store' });
    if (!response.ok) throw new Error();
    const data = await response.json() as { playlists?: Playlist[] };
    if (!Array.isArray(data.playlists)) throw new Error();
    podcast.update({ playlists: data.playlists.filter(playlist => playlist && typeof playlist.id === 'string' && Array.isArray(playlist.items)), playlistsLoaded: true, playlistsBusy: false });
  } catch {
    podcast.update({ playlistsBusy: false, playlistsLoaded: true, playlistsError: 'Could not load playlists.' });
  }
  if (refreshPlaylists) { refreshPlaylists = false; void loadPlaylists(); }
}

async function createPlaylist(name: string): Promise<boolean> {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!clean) return false;
  try {
    const response = await fetch('/podcast/playlists', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: clean }) });
    const data = await response.json().catch(() => null) as { playlist?: Playlist; error?: string } | null;
    if (!response.ok || !data?.playlist) throw new Error(data?.error || 'Could not create the playlist.');
    podcast.update({ playlists: [data.playlist, ...podcast.read().playlists.filter(item => item.id !== data.playlist!.id)], playlistsLoaded: true, playlistsError: '' });
    return true;
  } catch (error) {
    podcast.update({ playlistsError: error instanceof Error ? error.message : 'Could not create the playlist.' });
    return false;
  }
}

async function patchPlaylist(playlistId: string, patch: { name?: string; add?: string; remove?: string; order?: string[] }): Promise<boolean> {
  try {
    const response = await fetch(`/podcast/playlists/${encodeURIComponent(playlistId)}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(patch),
    });
    const data = await response.json().catch(() => null) as { playlist?: Playlist; error?: string } | null;
    if (!response.ok || !data?.playlist) throw new Error(data?.error || 'Could not update the playlist.');
    podcast.update({ playlists: podcast.read().playlists.map(item => item.id === data.playlist!.id ? data.playlist! : item), playlistsError: '' });
    return true;
  } catch (error) {
    podcast.update({ playlistsError: error instanceof Error ? error.message : 'Could not update the playlist.' });
    return false;
  }
}

async function deletePlaylist(playlistId: string): Promise<boolean> {
  try {
    const response = await fetch(`/podcast/playlists/${encodeURIComponent(playlistId)}`, { method: 'DELETE' });
    if (!response.ok) throw new Error();
    const state = podcast.read();
    podcast.update({
      playlists: state.playlists.filter(item => item.id !== playlistId),
      playlistsError: '',
      ...(state.activePlaylistId === playlistId ? { activePlaylistId: '', queue: [], queueIndex: 0 } : {}),
    });
    return true;
  } catch {
    podcast.update({ playlistsError: 'Could not delete the playlist.' });
    return false;
  }
}

function playNow(id: string) {
  const { queue } = podcast.read();
  const index = queue.indexOf(id);
  if (index >= 0) podcast.update({ queueIndex: index });
  void open(id, true);
}

function playPlaylist(playlistId: string) {
  const playlist = podcast.read().playlists.find(item => item.id === playlistId);
  if (!playlist) return;
  const ids = playlist.items.filter(item => item.available).map(item => item.podcastId);
  podcast.update({ activePlaylistId: playlistId, queue: ids, queueIndex: 0 });
  if (ids[0]) void open(ids[0], true);
}

function nextQueue() {
  const state = podcast.read();
  if (!state.queue.length) return;
  const nextIndex = Math.min(state.queue.length - 1, state.queueIndex + 1);
  if (nextIndex <= state.queueIndex) return;
  podcast.update({ queueIndex: nextIndex });
  const id = state.queue[nextIndex];
  if (id) void open(id, true);
}

function prevQueue() {
  const state = podcast.read();
  if (!state.queue.length || state.queueIndex <= 0) return;
  const nextIndex = state.queueIndex - 1;
  podcast.update({ queueIndex: nextIndex });
  const id = state.queue[nextIndex];
  if (id) void open(id, true);
}

function onEpisodeEnded() {
  const state = podcast.read();
  if (state.activePlaylistId && state.queueIndex + 1 < state.queue.length) nextQueue();
}

async function generate(scope?: SourceScope) {
  const state = podcast.read();
  const topic = state.topic.trim();
  const isLecture = state.sourceMode === 'lecture';
  const lectureTranscript = state.lectureTranscript.trim();
  const { style, length } = state;
  if ((isLecture ? lectureTranscript.length < 20 : !topic) || state.busy || state.opening) return;
  episodeRevision++;
  podcast.update({ ...(isLecture ? {} : { topic }), episodeStyle: style, episodeLength: length, busy: true, episode: null, file: '', episodeId: '', draft: null, editorOpen: false,
    error: '', status: isLecture ? 'Turning your lecture into a podcast…' : 'Preparing your script…', progress: 0, transcriptQuery: '', notes: [] });
  try {
    const extras = configExtras(state);
    let response: Response;
    if (isLecture) {
      response = await fetch('/podcast/lecture', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          transcript: lectureTranscript,
          ...(state.lectureTitle.trim() ? { title: state.lectureTitle.trim() } : {}),
          style, length, scope, mode: 'full', ...extras,
        }),
      });
    } else if (hasCustomConfig(state)) {
      response = await fetch('/podcast', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic, style, length, scope, ...extras }) });
    } else {
      response = await fetch('/podcast', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic, style, length, scope }),
      });
    }
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      throw new Error(response.status === 409 ? storageFull
        : response.status === 429 ? 'Podcast generation is busy. Try again shortly.' : payload?.error || 'Could not start the podcast.');
    }
    const job = await response.json() as Record<string, unknown>;
    const url = toolSocketUrl('/ws/podcast', 'pid', job);
    if (!url || typeof job.pid !== 'string') throw new Error('Invalid podcast stream.');
    const pid = job.pid;
    const path = audioPath(pid);
    const socket = new WebSocket(url);
    let received = false;
    let failed = false;
    socket.onmessage = event => {
      try {
        const value = JSON.parse(event.data) as Record<string, unknown>;
        if (value.type === 'script') {
          const episode = parseEpisode(value.data as Episode | undefined);
          if (!episode) throw new Error();
          podcast.update({ episode, status: 'Recording audio…' });
        } else if (value.type === 'audio_progress' && Number.isInteger(value.i) && Number.isInteger(value.len) && (value.len as number) > 0) {
          podcast.update({ progress: Math.max(0, Math.min(100, Math.round(((value.i as number) + 1) / (value.len as number) * 100))),
            status: `Recording part ${(value.i as number) + 1} of ${value.len as number}…` });
        } else if (value.type === 'audio') {
          if (value.file !== path) throw new Error();
          received = true;
          const { episode } = podcast.read();
          const revision = typeof value.revision === 'number' ? value.revision : Date.now();
          podcast.update({ file: path, episodeId: pid, audioRevision: revision, progress: 100, status: 'Ready to listen.',
            episode: episode ? {
              ...episode,
              starts: starts(value.starts) ?? episode.starts,
              wordTimings: timings(value.wordTimings, episode.segments.length) ?? episode.wordTimings,
              ...(typeof value.duration === 'number' && Number.isFinite(value.duration) ? { duration: value.duration } : {}),
            } : null });
          void load();
          void loadNotes();
          socket.close();
        } else if (value.type === 'error') {
          failed = true;
          podcast.update({ error: serverError(value.error), status: '', progress: 0 });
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
    if (ready && !podcast.read().playlistsLoaded && !podcast.read().playlistsBusy) void loadPlaylists();
    if (ready && !podcast.read().voices && !podcast.read().voicesBusy) void voicesLoad(false);
  }, [ready]);
  void vocab;
  return {
    ...model, styles, lengths, createRequest: prefillTopic ? model.createRequest : 0,
    episodeStyle: label(styles, model.episodeStyle, 'Explainer'),
    episodeLength: label(lengths, model.episodeLength, 'Standard'),
    saved: model.saved.map(file => ({
      ...file, title: typeof file.title === 'string' ? file.title : '', topic: typeof file.topic === 'string' ? file.topic : '',
      style: label(styles, file.style, 'Explainer'), length: label(lengths, file.length, 'Standard'), path: audioPath(file.id),
    })),
    more: !!model.next, back: () => navigate('practice'), generate, open, delete: deleteEpisode, load, change,
    changeHost, loadVoices: voicesLoad, draftScript, synthesizeDraft, cancelDraft,
    updateDraftSegment, addDraftSegment, removeDraftSegment, updateDraftMeta,
    transcribeLecture, loadNotes, createNote, removeNote, regenerateSegment,
    askHosts, fetchChapterQuiz,
    loadPlaylists, createPlaylist,
    addToPlaylist: (playlistId, episodeId) => patchPlaylist(playlistId, { add: episodeId }),
    removeFromPlaylist: (playlistId, episodeId) => patchPlaylist(playlistId, { remove: episodeId }),
    reorderPlaylist: (playlistId, ids) => patchPlaylist(playlistId, { order: ids }),
    deletePlaylist,
    playPlaylist, playNow, nextQueue, prevQueue, onEpisodeEnded,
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
