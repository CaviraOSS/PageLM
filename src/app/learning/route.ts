import { learning_delete, learning_get } from '../../modules/http/studios.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) { return learning_get(req); }
export async function DELETE(req: Request) { return learning_delete(req); }
