import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { allowed, reply } from '../../../../modules/next/http.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  try {
    const root = join(process.cwd(), 'src', 'providers');
    const entries = await readdir(root, { withFileTypes: true });
    const providers = await Promise.all(entries.filter(entry => entry.isDirectory()).map(async entry => {
      try { return { provider: entry.name, meta: JSON.parse(await readFile(join(root, entry.name, 'meta.json'), 'utf8')) }; }
      catch (err) { if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null; throw err; }
    }));
    return reply({ success: true, data: providers.filter(Boolean) });
  } catch (err) {
    console.error('failed to retrieve providers', err);
    return reply({ success: false, message: 'failed to retrieve providers' }, 500);
  }
}
