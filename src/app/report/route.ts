import { report_get, report_post } from '../../modules/http/studios.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) { return report_get(req); }
export async function POST(req: Request) { return report_post(req); }
