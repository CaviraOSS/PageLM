export type UUID = string;

export type NotebookRecord = {
  id: UUID;
  title: string;
  subject: string;
  isDefault: boolean;
  createdAt: number;
  updatedAt: number;
  archivedAt: number | null;
};

export type NotebookSummary = NotebookRecord & {
  chats: number;
  sources: number;
};

export type SourceState = 'pending' | 'ready' | 'unavailable' | 'deleted';
export type SourceOrigin = 'upload' | 'legacy-chat' | 'planner';

export type LibrarySource = {
  id: UUID;
  filename: string;
  mime: string | null;
  state: SourceState;
  origin: SourceOrigin;
  revision: number;
  pageCount: number | null;
  hasOriginal: boolean;
  bytes?: number;
  createdAt?: number;
  updatedAt?: number;
};

export type NotebookSourceRecord = LibrarySource & {
  instructions: string;
  instructionsRev: number;
};

export type SourceNotebookMembership = {
  id: UUID;
  title: string;
  archivedAt: number | null;
  instructions: string;
  instructionsRev: number;
};

export type LibrarySourceDetail = LibrarySource & {
  notebooks: SourceNotebookMembership[];
  chats: number;
};

export type NotebookChatItem = {
  id: UUID;
  title: string;
  at: number;
  notebookId: UUID;
  sourceIds: UUID[];
};

export type EvidenceAnchor =
  | { kind: 'page'; page: number; label?: string }
  | { kind: 'text'; segment: number; start: number; end: number };

export type CitationItem = {
  id: string;
  sourceId: UUID;
  sourceRevision: number;
  chunkId: UUID;
  filename: string;
  target: string | null;
  anchor: EvidenceAnchor;
  excerpt: string | null;
  available: boolean;
};

export type SourceEvidenceResponse = {
  ok: true;
  source: LibrarySource;
  chunkId: UUID | null;
  anchor: EvidenceAnchor;
  segment: {
    segment: number;
    page: number | null;
    label: string | null;
    text: string;
  };
  span: { start: number; end: number } | null;
  excerpt: string | null;
};

export type ArtifactKind = import('../../../modules/workspace/contracts.ts').ArtifactKind;

export type ArtifactConfigV1 = {
  version: 1;
  topic?: string;
  provider?: string;
  model?: string;
  settings: Record<string, string | number | boolean | string[]>;
  parentArtifactId?: UUID;
};

export type ArtifactSourceRef = {
  id: UUID;
  filename: string;
  revision: number;
  instructionsRev: number;
  available: boolean;
};

export type ArtifactSummaryItem = {
  id: UUID;
  kind: ArtifactKind;
  notebookId: UUID;
  title: string;
  description: string;
  provenance: 'legacy' | 'recorded';
  config: ArtifactConfigV1;
  createdAt: number;
  updatedAt: number;
  revision: number;
  sources: ArtifactSourceRef[];
  citationCount: number;
};

export type ArtifactDetailItem = Omit<ArtifactSummaryItem, 'citationCount'> & {
  citations: CitationItem[];
  payload: unknown;
  downloadUrl: string | null;
  notebookArchived?: true;
};

export type ConceptProgressItem = {
  key: string;
  question: string;
  type: string;
  attempts: number;
  exposures: number;
  latestVerdict: 'correct' | 'partial' | 'incorrect' | 'unanswered';
  latestEarned: number;
  latestPoints: number;
  latestScore: number;
  firstSeenAt: number;
  lastSeenAt: number;
};

export type ConceptProgressEntry = {
  concept: string;
  evidenceBand: 'sparse' | 'moderate' | 'stronger';
  distinctItems: number;
  attempts: number;
  exposures: number;
  repeatedItems: number;
  correctItems: number;
  partialItems: number;
  missedItems: number;
  unansweredItems: number;
  accuracy: number;
  lastSeenAt: number;
  items: ConceptProgressItem[];
};

export type NotebookProgressResponse = {
  ok: true;
  notebook: NotebookRecord;
  events: number;
  scored: { correct: number; total: number; accuracy: number; attempts: number };
  byKind: Record<string, number>;
  mastery: { topic: string; accuracy: number; attempts: number }[];
  concepts: ConceptProgressEntry[];
  conceptSummary: { attempts: number; concepts: number; distinctItems: number; truncated: boolean; attemptLimit: number };
  activity: {
    today: number;
    goal: number;
    streak: number;
    best_streak: number;
    days: { date: string; count: number }[];
  };
  recent: { id: string; kind: string; topic: string; score: number | null; total: number | null; detail: string | null; created: number }[];
  chats: number;
  sources: number;
};

export class ApiClientError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export async function apiRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'same-origin',
    ...init,
  });
  let data: Record<string, unknown> | null = null;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }
  if (!response.ok || !data || data.ok === false) {
    const message =
      typeof data?.message === 'string' && data.message
        ? data.message
        : typeof data?.error === 'string' && data.error
          ? data.error
          : 'Request failed (' + response.status + ')';
    const code =
      typeof data?.code === 'string' && data.code
        ? data.code
        : typeof data?.error === 'string' && data.error
          ? data.error
          : 'request_failed';
    throw new ApiClientError(message, response.status, code);
  }
  return data as T;
}

export function jsonInit(
  body: unknown,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'POST',
  extraHeaders?: Record<string, string>
): RequestInit {
  return {
    method,
    headers: { 'content-type': 'application/json', ...extraHeaders },
    body: JSON.stringify(body),
  };
}

export function citationHref(sourceId: string, chunkId?: string | null): string {
  return chunkId
    ? '/workspace/sources/' + encodeURIComponent(sourceId) + '?chunk=' + encodeURIComponent(chunkId)
    : '/workspace/sources/' + encodeURIComponent(sourceId);
}

export function formatShortDate(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

export function formatBytes(bytes: number | undefined): string {
  const safe = Number(bytes) || 0;
  if (safe < 1024) return safe + ' B';
  if (safe < 1024 * 1024) return Math.max(1, Math.round(safe / 1024)) + ' KB';
  return (safe / (1024 * 1024)).toFixed(1) + ' MB';
}

export const ARTIFACT_KIND_LABELS: Record<ArtifactKind, string> = {
  smartnotes: 'SmartNotes',
  podcast: 'Podcast',
  mindmap: 'Mind map',
  flashcards: 'Flashcards',
  exam: 'Exam',
  quiz: 'Quiz',
  report: 'Report',
  video: 'Video',
  chart: 'Bar chart',
  table: 'Table',
};
