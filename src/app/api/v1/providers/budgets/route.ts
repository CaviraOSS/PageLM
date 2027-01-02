import { NextRequest } from 'next/server';
import { admin_only, fail, optional_owner, read_json, reply } from '../_lib.ts';
import { budget_status, clear_task_budget, read_policy, set_task_budget } from '../../../../../modules/providers/policy.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    return reply({ success: true, data: { ...budget_status(optional_owner(req), process.env), policy_enabled: read_policy(process.env).budgets.enabled } });
  } catch (err) {
    return fail(err, 'budget status failed');
  }
}

export async function POST(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    const body = await read_json(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ success: false, message: 'invalid request body' }, 400);
    const input = body as Record<string, unknown>;
    const rule = input.rule && typeof input.rule === 'object' ? input.rule : input;
    const policy = set_task_budget(input.task, rule, process.env);
    return reply({ success: true, data: { policy, budget_status: budget_status(optional_owner(req), process.env) } });
  } catch (err) {
    if (err instanceof Error && err.name === 'PolicyError') return reply({ success: false, message: err.message }, 400);
    return fail(err, 'budget update failed');
  }
}

export async function DELETE(req: NextRequest) {
  const denied = admin_only(req);
  if (denied) return denied;
  try {
    const task = req.nextUrl.searchParams.get('task') || '';
    const policy = clear_task_budget(task, process.env);
    return reply({ success: true, data: { policy, budget_status: budget_status(optional_owner(req), process.env) } });
  } catch (err) {
    if (err instanceof Error && err.name === 'PolicyError') return reply({ success: false, message: err.message }, 400);
    return fail(err, 'budget reset failed');
  }
}
