import { serve_frontend } from '../../modules/frontend.ts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(_req: Request, context: { params: Promise<{ path?: string[] }> }) {
  return serve_frontend((await context.params).path || []);
}
