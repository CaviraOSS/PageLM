import { report_item_delete, report_item_get } from '../../../modules/http/studios.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  return report_item_get(req, (await context.params).id);
}
export async function DELETE(req: Request, context: { params: Promise<{ id: string }> }) {
  return report_item_delete(req, (await context.params).id);
}
