// API endpoints remain at their existing paths. Workspace pages have their own
// namespace. Fuck around with this mapping and every bookmark on earth breaks.
const coreWorkspaceRoutes = {
  learn: 'chat',
  notebooks: 'notebooks',
  history: 'sessions',
  library: 'sources',
  practice: 'studio',
  cards: 'flashcards',
  quiz: 'quiz',
  notes: 'smartnotes',
  report: 'report',
  video: 'video',
  learning: 'learning-profile',
  exam: 'exam',
  planner: 'planner',
  podcast: 'podcast',
  mindmap: 'mindmap',
  debate: 'debate',
  companion: 'study-companion',
  transcript: 'transcribe',
  models: 'models',
} as const;

export const studioLabRoutes = {
  simulations: 'simulations',
  slides: 'slides',
  infographics: 'infographics',
  whiteboard: 'whiteboard',
  'concept-atlas': 'concept-atlas',
  assignments: 'assignments',
  courses: 'courses',
  viva: 'viva',
  'math-lab': 'math-lab',
  'answer-evaluator': 'answer-evaluator',
  'code-lab': 'code-lab',
  collab: 'collab',
} as const;

export const workspaceRoutes: typeof coreWorkspaceRoutes = {
  ...coreWorkspaceRoutes,
  ...studioLabRoutes,
} as typeof coreWorkspaceRoutes;

export type WorkspaceRoute = keyof typeof workspaceRoutes;
export type ExtendedWorkspaceRoute = WorkspaceRoute | keyof typeof studioLabRoutes;

export function workspacePath(destination: string): string {
  if (destination === '/' || destination.startsWith('/workspace/')) {
    return destination;
  }
  const [route, rest] = destination.split('/');

  // Chat lives at the root because of course it does. Blame history, not me.
  if (route === 'learn') {
    return rest ? '/workspace/chat/' + rest : '/';
  }
  if (route === 'notebooks') {
    return rest ? '/workspace/notebooks/' + rest : '/workspace/notebooks';
  }
  if (route === 'library') {
    return rest ? '/workspace/sources/' + rest : '/workspace/sources';
  }

  const slug = (workspaceRoutes as Record<string, string | undefined>)[route];
  return slug ? '/workspace/' + slug : '/';
}

export function workspaceDestination(pathname: string, hash = ''): string {
  // Old hash links still get translated. Kept around so ancient links and
  // random documents don't silently dump people on the home page.
  if (hash.startsWith('#')) {
    const destination = hash.slice(1);
    if (Object.hasOwn(workspaceRoutes, destination.split('/')[0])) {
      return destination;
    }
  }

  const [, namespace, slug, sub] = pathname.split('/');
  if (namespace !== 'workspace') return 'learn';

  const entry = Object.entries(workspaceRoutes).find(
    ([, value]) => value === slug,
  );
  if (!entry) return 'learn';
  const [route] = entry;
  if ((route === 'learn' || route === 'notebooks' || route === 'library') && sub) {
    return route + '/' + sub;
  }
  return route;
}

export const STUDIO_SOURCE_WORKFLOWS = [
  { route: 'notes', kind: 'smartnotes', label: 'SmartNotes', icon: 'notes' },
  { route: 'mindmap', kind: 'mindmap', label: 'Mind map', icon: 'map' },
  { route: 'cards', kind: 'flashcards', label: 'Flashcards', icon: 'card' },
] as const;

export type StudioSourceWorkflow = (typeof STUDIO_SOURCE_WORKFLOWS)[number];
export type StudioSourceWorkflowRoute = StudioSourceWorkflow['route'];

export const NOTEBOOK_TABS = ['chats', 'sources', 'artifacts', 'progress'] as const;
export type NotebookTab = (typeof NOTEBOOK_TABS)[number];

export const MAX_STUDIO_SCOPE_SOURCES = 8;
const SCOPE_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ParsedStudioScopeQuery = {
  notebookId?: string;
  sourceIds: string[];
  invalidNotebook: boolean;
  orphanSources: boolean;
  droppedSources: number;
  hasScopeParams: boolean;
};

function toSearchParams(input: URLSearchParams | string | null | undefined): URLSearchParams {
  if (input instanceof URLSearchParams) return input;
  if (typeof input === 'string') return new URLSearchParams(input.startsWith('?') ? input.slice(1) : input);
  return new URLSearchParams();
}

export function buildStudioScopeQuery(scope: {
  notebookId: string;
  sourceIds: readonly string[];
}): URLSearchParams {
  const params = new URLSearchParams();
  const notebookId = typeof scope.notebookId === 'string' ? scope.notebookId.trim() : '';
  if (!SCOPE_UUID_PATTERN.test(notebookId)) return params;
  params.set('notebook', notebookId);
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const raw of scope.sourceIds) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (!SCOPE_UUID_PATTERN.test(id) || seen.has(id)) continue;
    seen.add(id);
    ordered.push(id);
    if (ordered.length >= MAX_STUDIO_SCOPE_SOURCES) break;
  }
  if (ordered.length > 0) params.set('sources', ordered.join(','));
  return params;
}

export function parseStudioScopeQuery(
  input: URLSearchParams | string | null | undefined,
): ParsedStudioScopeQuery {
  const params = toSearchParams(input);
  const hasNotebookParam = params.has('notebook');
  const hasSourceParam = params.has('sources') || params.has('source');
  if (!hasNotebookParam && !hasSourceParam) {
    return {
      notebookId: undefined,
      sourceIds: [],
      invalidNotebook: false,
      orphanSources: false,
      droppedSources: 0,
      hasScopeParams: false,
    };
  }

  const rawNotebook = (params.get('notebook') ?? '').trim();
  const validNotebook = rawNotebook.length > 0 && SCOPE_UUID_PATTERN.test(rawNotebook);
  const invalidNotebook = hasNotebookParam && !validNotebook;

  const rawTokens = [...params.getAll('sources'), ...params.getAll('source')]
    .flatMap(entry => entry.split(','))
    .map(token => token.trim())
    .filter(Boolean);

  if (!validNotebook) {
    return {
      notebookId: undefined,
      sourceIds: [],
      invalidNotebook,
      orphanSources: !hasNotebookParam && rawTokens.length > 0,
      droppedSources: rawTokens.length,
      hasScopeParams: true,
    };
  }

  const seen = new Set<string>();
  const sourceIds: string[] = [];
  let droppedSources = 0;
  for (const token of rawTokens) {
    if (!SCOPE_UUID_PATTERN.test(token)) {
      droppedSources++;
      continue;
    }
    if (seen.has(token)) continue;
    if (sourceIds.length >= MAX_STUDIO_SCOPE_SOURCES) {
      droppedSources++;
      continue;
    }
    seen.add(token);
    sourceIds.push(token);
  }

  return {
    notebookId: rawNotebook,
    sourceIds,
    invalidNotebook: false,
    orphanSources: false,
    droppedSources,
    hasScopeParams: true,
  };
}

export function parseNotebookTab(
  input: URLSearchParams | string | null | undefined,
): NotebookTab | null {
  const tab = (toSearchParams(input).get('tab') ?? '').trim();
  return (NOTEBOOK_TABS as readonly string[]).includes(tab) ? (tab as NotebookTab) : null;
}
