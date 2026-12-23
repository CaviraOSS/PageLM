import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, read_body, reply } from '../../../../modules/next/http.ts';
import { provider_summaries } from '../../../../providers/llm/models.ts';
import { resolve_task_models, task_ids, tasks_overview, type task_id } from '../../../../providers/llm/task-router.ts';
import { save_task_preference } from '../../../../providers/llm/task-state.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const preference_input = z.object({
  task: z.enum([...task_ids] as [task_id, ...task_id[]]),
  auto: z.boolean().optional(),
  provider: z.string().trim().min(1).max(60).optional(),
  model: z.string().trim().min(1).max(200).optional()
}).strict().refine(value => value.auto ? value.provider === undefined && value.model === undefined : !!value.provider && !!value.model, {
  message: 'provide provider and model, or auto:true'
});

const failure = (err: unknown) => {
  if (err instanceof Error && /invalid body|body too large|invalid json/i.test(err.message)) {
    return reply({ success: false, message: 'invalid request body' }, 400);
  }
  console.error('task routing request failed', err);
  return reply({ success: false, message: 'task routing request failed' }, 500);
};

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  try {
    return reply({ success: true, data: await tasks_overview(process.env) });
  } catch (err) {
    return failure(err);
  }
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ success: false, message: 'forbidden' }, 403);
  try {
    const raw = await read_body(req);
    const parsed = preference_input.safeParse(raw);
    if (!parsed.success) return reply({ success: false, message: 'invalid task preference' }, 400);
    const input = parsed.data;
    if (input.auto) {
      save_task_preference(input.task, null, process.env);
      return reply({ success: true, data: await resolve_task_models(input.task, process.env) });
    }
    const provider = provider_summaries(process.env).providers.find(item => item.id === input.provider && item.configured);
    if (!provider) return reply({ success: false, message: 'provider is not connected' }, 400);
    const view = await resolve_task_models(input.task, process.env, { refresh: true });
    const choice = view.choices.flatMap(group => group.models).find(candidate => candidate.provider === provider.id && candidate.model === input.model);
    if (!choice) return reply({ success: false, message: 'model is not available for this task' }, 400);
    save_task_preference(input.task, { provider: choice.provider, model: choice.model }, process.env);
    return reply({ success: true, data: await resolve_task_models(input.task, process.env) });
  } catch (err) {
    return failure(err);
  }
}
