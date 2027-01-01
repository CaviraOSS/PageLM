import { NextRequest } from 'next/server';
import { z } from 'zod';
import { owner_key } from '../../../../modules/db/sqlite.ts';
import { open_workspace_db } from '../../../../modules/db/workspace-schema.ts';
import { runDeepResearch } from '../../../../modules/ai/deep-research.ts';
import { verifyMathInText } from '../../../../modules/ai/claim-verifier.ts';
import { allowed, get_session, read_body, reply } from '../../../../modules/next/http.ts';
import { get_owned_notebook, resolve_scoped_sources } from '../../../../modules/workspace/db.ts';
import { hydrate_citations } from '../../../../modules/workspace/evidence.ts';
import { uuid_schema, WORKSPACE_LIMITS, WorkspaceError, type UUID } from '../../../../modules/workspace/contracts.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const research_body = z.object({
  query: z.string().trim().min(1).max(6000).optional(),
  verifyText: z.string().trim().min(1).max(20000).optional(),
  notebookId: uuid_schema.optional(),
  sourceIds: z.array(uuid_schema).max(WORKSPACE_LIMITS.SCOPE_MAX_SOURCES).optional(),
  web: z.boolean().optional(),
}).strict().refine((v) => Boolean(v.query || v.verifyText), 'query or verifyText is required');

export async function POST(req: NextRequest) {
  if (!allowed(req)) return reply({ ok: false, error: 'forbidden' }, 403);
  const session = get_session(req);
  if (!session) return reply({ ok: false, error: 'unauthorized' }, 401);
  let body: unknown;
  try {
    body = await read_body(req);
  } catch {
    return reply({ ok: false, error: 'invalid request' }, 400);
  }
  const parsed = research_body.safeParse(body);
  if (!parsed.success) {
    return reply({ ok: false, error: 'invalid research request' }, 400);
  }

  // Fast deterministic standalone calculation/unit verification mode
  if (parsed.data.verifyText && !parsed.data.query) {
    const mathChecks = verifyMathInText(parsed.data.verifyText);
    const flagged = mathChecks.filter((m) => m.status === 'check_math').length;
    return reply({
      ok: true,
      status: flagged > 0 ? 'check_math' : mathChecks.length > 0 ? 'verified' : 'unverified',
      mathChecks,
    });
  }

  const owner = owner_key(session.token);
  const db = open_workspace_db();
  try {
    let scopedSourceIds: UUID[] = [];
    if (parsed.data.notebookId) {
      const nb = get_owned_notebook(db, owner, parsed.data.notebookId);
      if (!nb) return reply({ ok: false, code: 'not_found', error: 'notebook not found' }, 404);
      if (parsed.data.sourceIds !== undefined) {
        scopedSourceIds = resolve_scoped_sources(db, owner, nb.id, parsed.data.sourceIds).map((s) => s.id);
      } else {
        scopedSourceIds = db
          .prepare(
            `SELECT ns.source_id AS id
             FROM notebook_sources ns
             JOIN library_sources s ON s.owner = ns.owner AND s.id = ns.source_id
             WHERE ns.owner = ? AND ns.notebook_id = ? AND s.state = 'ready'
             ORDER BY ns.added ASC LIMIT ?`,
          )
          .all(owner, nb.id, WORKSPACE_LIMITS.SCOPE_MAX_SOURCES)
          .map((r) => String(r.id));
      }
    }

    const res = await runDeepResearch({
      db,
      owner,
      question: parsed.data.query!,
      scopedSourceIds,
      webEnabled: parsed.data.web !== false,
      signal: req.signal,
    });

    return reply({
      ok: true,
      report: res.answer,
      citations: hydrate_citations(db, owner, res.citations),
      trace: res.trace,
      verification: res.verification,
    });
  } catch (err) {
    if (err instanceof WorkspaceError) return reply(err.toApiError(), err.status);
    return reply({ ok: false, error: 'deep research failed' }, 502);
  } finally {
    db.close();
  }
}
