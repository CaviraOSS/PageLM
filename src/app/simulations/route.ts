import { NextRequest } from 'next/server';
import { z } from 'zod';
import { allowed, get_session, read_body, reply, set_session } from '../../modules/next/http.ts';
import {
  SIMULATION_DOMAINS,
  SIMULATION_MODULES,
  isSimulationModuleId,
  type SimulationModuleId,
} from '../../modules/simulations/index.ts';
import {
  configureSimulationFromTopic,
  explainSimulationState,
} from '../../modules/simulations/ai.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const configure_input = z.object({
  action: z.literal('configure'),
  topic: z.string().trim().min(1).max(1000),
}).strict();

const explain_input = z.object({
  action: z.literal('explain'),
  moduleId: z.string().refine(isSimulationModuleId, { message: 'unknown simulation module' }),
  params: z.record(z.string().max(60), z.union([z.number().finite(), z.string().max(240), z.boolean()])).default({}),
  cursor: z.number().finite().min(0).max(100000).optional(),
  question: z.string().trim().max(500).optional(),
}).strict();

const request_schema = z.discriminatedUnion('action', [configure_input, explain_input]);

const inflightByToken = new Map<string, number>();

export async function GET(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req, true);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  return set_session(
    reply({
      ok: true,
      domains: SIMULATION_DOMAINS,
      modules: SIMULATION_MODULES.map(m => ({
        id: m.id,
        domain: m.domain,
        title: m.title,
        subtitle: m.subtitle,
      })),
    }),
    req,
    session,
  );
}

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);

  let body: unknown;
  try {
    body = await read_body(req);
  } catch {
    return reply({ ok: false, error: 'invalid request body' }, 400);
  }

  const parsed = request_schema.safeParse(body);
  if (!parsed.success) {
    return reply({ ok: false, error: 'invalid simulation request' }, 400);
  }

  const active = inflightByToken.get(session.token) ?? 0;
  if (active >= 3) {
    return reply({ ok: false, error: 'simulation assistant busy' }, 429);
  }
  inflightByToken.set(session.token, active + 1);

  try {
    if (parsed.data.action === 'configure') {
      const guide = await configureSimulationFromTopic(parsed.data.topic, { signal: req.signal });
      return reply({ ok: true, guide });
    }
    const guide = await explainSimulationState(
      parsed.data.moduleId as SimulationModuleId,
      parsed.data.params,
      parsed.data.cursor ?? 0,
      parsed.data.question,
      { signal: req.signal },
    );
    return reply({ ok: true, guide });
  } catch {
    return reply({ ok: false, error: 'simulation request failed' }, 502);
  } finally {
    const next = (inflightByToken.get(session.token) ?? 1) - 1;
    if (next <= 0) inflightByToken.delete(session.token);
    else inflightByToken.set(session.token, next);
  }
}
