import { video_get, video_post } from '../../modules/http/studios.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) { return video_get(req); }
export async function POST(req: Request) { return video_post(req); }
