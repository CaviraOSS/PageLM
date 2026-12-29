// API endpoints remain at their existing paths. Workspace pages have their own namespace.
export const workspaceRoutes = {"learn": "chat", "history": "sessions", "library": "sources", "practice": "studio", "cards": "flashcards", "quiz": "quiz", "notes": "smartnotes", "report": "report", "video": "video", "learning": "learning-profile", "exam": "exam", "planner": "planner", "podcast": "podcast", "mindmap": "mindmap", "debate": "debate", "companion": "study-companion", "transcript": "transcribe", "models": "models"} as const;
export type WorkspaceRoute = keyof typeof workspaceRoutes;
export function workspacePath(destination: string): string {
  const [route, session] = destination.split('/');
  if (route === 'learn') return session ? '/workspace/chat/' + session : '/';
  const slug = workspaceRoutes[route as WorkspaceRoute];
  return slug ? '/workspace/' + slug : '/';
}
export function workspaceDestination(pathname: string, hash = ''): string {
  if (hash.startsWith('#')) {
    const destination = hash.slice(1);
    if (Object.hasOwn(workspaceRoutes, destination.split('/')[0])) return destination;
  }
  const [, namespace, slug, session] = pathname.split('/');
  if (namespace !== 'workspace') return 'learn';
  const entry = Object.entries(workspaceRoutes).find(([, value]) => value === slug);
  return entry ? entry[0] + (entry[0] === 'learn' && session ? '/' + session : '') : 'learn';
}
