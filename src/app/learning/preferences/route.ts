import { learning_preferences_post } from '../../../modules/http/studios.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(req: Request) { return learning_preferences_post(req); }
