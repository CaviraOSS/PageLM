import type { NextRequest } from 'next/server';
import { handle_collab } from '../../../../modules/collab/api.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return handle_collab(req, []);
}

export async function POST(req: NextRequest) {
  return handle_collab(req, []);
}

export async function PATCH(req: NextRequest) {
  return handle_collab(req, []);
}

export async function PUT(req: NextRequest) {
  return handle_collab(req, []);
}

export async function DELETE(req: NextRequest) {
  return handle_collab(req, []);
}
