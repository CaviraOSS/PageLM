import type { IncomingMessage as incoming } from 'node:http';

export const allowed_origin = (req: incoming): boolean => {
  try {
    const scheme = 'encrypted' in req.socket && req.socket.encrypted ? 'https' : 'http';
    const url = new URL(`${scheme}://${req.headers.host}`);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && Number(url.port || (scheme === 'https' ? 443 : 80)) === req.socket.localPort;
    const configured = process.env.PUBLIC_APP_HOST && new URL(process.env.PUBLIC_APP_HOST);
    if ((!local && (!configured || configured.host !== url.host)) || req.headers['sec-fetch-site'] === 'cross-site') return false;
    const origin = req.headers.origin;
    if (origin && origin !== url.origin && (!configured || origin !== configured.origin || configured.host !== url.host)) return false;
    return true;
  } catch {
    return false;
  }
};

export default (req: incoming & { path: string }, res: { status: (n: number) => { end: (s: string) => void } }, next: () => void) => {
  if (req.path !== '/flashcards' && !req.path.startsWith('/flashcards/') && !['/quiz', '/ws/quiz', '/chat', '/chats', '/ws/chat', '/tasks', '/ws/planner'].includes(req.path) && !req.path.startsWith('/chats/') && !req.path.startsWith('/tasks/') && !req.path.startsWith('/planner/') && !req.path.startsWith('/slots/') && !req.path.startsWith('/sessions/')) return next();
  if (!allowed_origin(req)) return res.status(403).end('Forbidden');
  return next();
};
