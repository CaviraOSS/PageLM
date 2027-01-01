import { NextRequest } from 'next/server';
import { admin_only, fail, optional_owner, read_json, reply } from '../_lib.ts';
import { budget_status, read_policy, TASK_CATEGORIES, update_policy, type task_category } from '../../../../../modules/providers/policy.ts';
import { preview_routing, RouteError } from '../../../../../modules/providers/routing.ts';
import { sanitize_error_text } from '../../../../../modules/providers/crypto.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const safe_preview = (task: string | null) => {
  const category = (TASK_CATEGORIES.includes(task as task_category) ? task : 'chat') as task_category;
  try {
    return { preview: preview_routing({ task: category, env: process.env }), error: null };
  } catch (err) {
    if (err instanceof RouteError) return { preview: null, error: err.message };
    return { preview: null, error: sanitize_error_text(err, 'routing preview unavailable') };
  }
};

export async function GET(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    const task = req.nextUrl.searchParams.get('preview');
    const owner = optional_owner(req);
    const policy = read_policy(process.env);
    const preview = task ? safe_preview(task) : { preview: null, error: null };
    return reply({
      success: true,
      data: {
        policy,
        preview: preview.preview,
        preview_error: preview.error,
        budget_status: budget_status(owner, process.env)
      }
    });
  } catch (err) {
    return fail(err, 'routing policy read failed');
  }
}

export async function POST(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ success: false, message: 'invalid request body' }, 400);
    const policy = update_policy(body, process.env);
    const task = req.nextUrl.searchParams.get('preview') || 'chat';
    const preview = safe_preview(task);
    return reply({
      success: true,
      data: {
        policy,
        preview: preview.preview,
        preview_error: preview.error,
        budget_status: budget_status(optional_owner(req), process.env)
      }
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'PolicyError') return reply({ success: false, message: err.message }, 400);
    return fail(err, 'routing policy update failed');
  }
}
