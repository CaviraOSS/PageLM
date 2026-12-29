import type { IncomingMessage } from 'node:http';

// Keep random websites and DNS-rebinding assholes from talking to localhost: Origin and
// Host are checked against the actual local socket, and cross-site browser fetches are
// rejected outright. Boring, paranoid, exactly what this needs.
export const allowed_origin = (req: IncomingMessage) => {
  try {
    const scheme = 'encrypted' in req.socket && req.socket.encrypted ? 'https' : 'http';
    const url = new URL(`${scheme}://${req.headers.host}`);
    if (url.username || url.password || req.headers['sec-fetch-site'] === 'cross-site') return false;
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && Number(url.port || (scheme === 'https' ? 443 : 80)) === req.socket.localPort;
    const configured = process.env.PUBLIC_APP_HOST ? new URL(process.env.PUBLIC_APP_HOST) : null;
    if (!local && configured?.host !== url.host) return false;
    return !req.headers.origin || req.headers.origin === url.origin || (configured?.host === url.host && req.headers.origin === configured.origin);
  } catch { return false; }
};

export default (req: IncomingMessage & { path: string }, res: { status: (code: number) => { end: (text: string) => void } }, next: () => void) => {
  if (!req.path.startsWith('/api/')) return next();
  if (!allowed_origin(req)) return res.status(403).end('Forbidden');
  return next();
};
