import { NextRequest } from 'next/server';
import { debates } from '../../modules/next/debate.ts';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = (req: NextRequest) => debates(req, [], true);
