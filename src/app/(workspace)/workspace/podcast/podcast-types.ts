export type Option = [string, string, string];

export type EpisodeSegment = { spk: 'A' | 'B'; md: string; emotion?: string };

export type Episode = {
  title: string;
  summary: string;
  segments: EpisodeSegment[];
  starts?: number[];
  wordTimings?: { text: string; start: number; end: number }[][];
  duration?: number;
  revision?: number;
};

export type HostConfig = {
  name: string;
  role: string;
  persona: string;
  preset: string;
  provider: string;
  model: string;
  voice: string;
};

export type PodcastConfig = {
  language?: string;
  hosts?: { A?: Partial<HostConfig>; B?: Partial<HostConfig> };
  speech?: { provider?: string; model?: string; voiceA?: string; voiceB?: string };
  expressionTags?: boolean;
};

export type SavedEpisode = {
  id: string;
  title: string;
  topic: string;
  style: string;
  length: string;
  language?: string;
  created: number;
  updated?: number;
  size: number;
  path: string;
  artifactId?: string | null;
};

export type PodcastNote = {
  id: string;
  podcastId: string;
  kind: 'bookmark' | 'note';
  time: number;
  turn: number;
  text: string;
  created: number;
};

export type PlaylistItem = {
  podcastId: string;
  position: number;
  title: string;
  summary: string;
  created: number;
  size: number;
  available: boolean;
};

export type Playlist = {
  id: string;
  name: string;
  created: number;
  updated: number;
  items: PlaylistItem[];
};

export type SpeechCatalogModel = { id: string; name: string; source: string };
export type SpeechCatalogProvider = {
  id: string;
  label: string;
  configured: boolean;
  active: boolean;
  model: string;
  voiceA: string;
  voiceB: string;
  dialect: string;
  expressions: { dialect: string; nativeTags: string[]; cues: string[] };
  models: SpeechCatalogModel[];
  voices: SpeechCatalogModel[];
};
export type VoiceCatalog = { active: string; providers: SpeechCatalogProvider[] };

export type AskHostAnswer = {
  answer: string;
  speaker: 'A' | 'B';
  host: { name: string; role: string };
  audio?: { mime: string; base64: string; duration: number };
};

export type ChapterQuizItem = {
  question: string;
  options: string[];
  correct: number;
  explanation: string;
};

export type ChapterQuiz = {
  chapter: { index: number; turn: number; title: string; start: number };
  items: ChapterQuizItem[];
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
  episodeId: string;
  audioRevision: number;
  playRequest: number;
  language: string;
  hosts: { A: HostConfig; B: HostConfig };
  expressionTags: boolean;
  voices: VoiceCatalog | null;
  voicesBusy: boolean;
  voicesError: string;
  draft: Episode | null;
  editorOpen: boolean;
  sourceMode: 'topic' | 'lecture';
  lectureTranscript: string;
  lectureTitle: string;
  lectureBusy: boolean;
  lectureError: string;
  notes: PodcastNote[];
  notesBusy: boolean;
  notesError: string;
  playlists: Playlist[];
  playlistsLoaded: boolean;
  playlistsBusy: boolean;
  playlistsError: string;
  activePlaylistId: string;
  queue: string[];
  queueIndex: number;
  silenceSkip: boolean;
  quizEnabled: boolean;
  back: () => void;
  generate: (scope?: import('../../_components/useSourceScope').SourceScope) => void;
  draftScript: (scope?: import('../../_components/useSourceScope').SourceScope) => void;
  synthesizeDraft: (scope?: import('../../_components/useSourceScope').SourceScope) => void;
  cancelDraft: () => void;
  updateDraftSegment: (index: number, patch: Partial<EpisodeSegment>) => void;
  addDraftSegment: () => void;
  removeDraftSegment: (index: number) => void;
  updateDraftMeta: (patch: { title?: string; summary?: string }) => void;
  open: (id: string, autoplay?: boolean) => void;
  delete: (id: string) => void;
  load: (more: boolean) => void;
  copy: () => void;
  downloadTranscript: () => void;
  change: (field: string, value: string | number | boolean) => void;
  changeHost: (spk: 'A' | 'B', field: keyof HostConfig, value: string) => void;
  loadVoices: (discover?: boolean) => void;
  transcribeLecture: (file: File) => void;
  loadNotes: (legacyKey?: string) => void;
  createNote: (input: { text: string; time: number; turn: number; kind: 'bookmark' | 'note' }) => Promise<boolean>;
  removeNote: (noteId: string) => Promise<boolean>;
  regenerateSegment: (index: number, input: { spk: 'A' | 'B'; md: string; emotion?: string }) => Promise<boolean>;
  askHosts: (question: string, turn: number) => Promise<AskHostAnswer>;
  fetchChapterQuiz: (input: { chapterIndex?: number; turn?: number }) => Promise<ChapterQuiz>;
  loadPlaylists: () => void;
  createPlaylist: (name: string) => Promise<boolean>;
  addToPlaylist: (playlistId: string, episodeId: string) => Promise<boolean>;
  removeFromPlaylist: (playlistId: string, episodeId: string) => Promise<boolean>;
  reorderPlaylist: (playlistId: string, ids: string[]) => Promise<boolean>;
  deletePlaylist: (playlistId: string) => Promise<boolean>;
  playPlaylist: (playlistId: string) => void;
  playNow: (id: string) => void;
  nextQueue: () => void;
  prevQueue: () => void;
  onEpisodeEnded: () => void;
};
