import { learning_event_post } from '../../../modules/http/studios.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(req: Request) { return learning_event_post(req); }
