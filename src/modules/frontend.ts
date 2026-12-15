import * as fs from 'node:fs/promises';
import * as path from 'node:path';

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf'
};

export const serve_frontend = async (parts: string[]) => {
  if (parts.some(part => !part || part.startsWith('.') || part.includes('/') || part.includes('\\'))) return new Response('not found', { status: 404 });
  if (['api', 'chats', 'flashcards', 'planner', 'quiz', 'sessions', 'slots', 'tasks', 'ws'].includes(parts[0])) return new Response('not found', { status: 404 });
  try {
    const root = await fs.realpath(path.resolve('build'));
    let file = path.join(root, ...parts);
    try {
      const info = await fs.stat(/* turbopackIgnore: true */ file);
      if (info.isDirectory()) file = path.join(file, 'index.html');
    } catch {
      if (parts[0] === '_app' || path.extname(file)) return new Response('not found', { status: 404 });
      file = path.join(root, 'index.html');
    }
    const real = await fs.realpath(/* turbopackIgnore: true */ file);
    const relative = path.relative(root, real);
    if (relative.startsWith('..') || path.isAbsolute(relative)) return new Response('not found', { status: 404 });
    const mime = types[path.extname(real).toLowerCase()] || 'application/octet-stream';
    return new Response(await fs.readFile(real), { headers: { 'content-type': mime, 'x-content-type-options': 'nosniff' } });
  } catch { return new Response('frontend build unavailable', { status: 503 }); }
};
