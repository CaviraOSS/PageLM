// API endpoints remain at their existing paths. Workspace pages have their own
// namespace. Fuck around with this mapping and every bookmark on earth breaks.
export const workspaceRoutes = {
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

export type WorkspaceRoute = keyof typeof workspaceRoutes;

export function workspacePath(destination: string): string {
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

  const slug = workspaceRoutes[route as WorkspaceRoute];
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
