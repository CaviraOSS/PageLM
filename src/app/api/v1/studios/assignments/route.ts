import { NextRequest } from 'next/server';
import { read_body } from '../../../../../modules/next/http.ts';
import { fail, read_session, send } from '../../notebooks/notebook-http.ts';
import {
  assignment_to_markdown,
  assignment_to_print_html,
  create_assignment,
  delete_assignment,
  get_assignment,
  list_assignments,
} from '../../../../../modules/studios-suite/assignments.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (id) {
      const record = get_assignment(access.session.token, id);
      if (!record) return send(req, access.session, { ok: false, error: 'not found' }, 404);
      const format = req.nextUrl.searchParams.get('format');
      if (format === 'markdown' || format === 'md') {
        const body = assignment_to_markdown(record);
        return new Response(body, {
          status: 200,
          headers: {
            'content-type': 'text/markdown; charset=utf-8',
            'content-disposition': `inline; filename="${record.kind}-${record.id}.md"`,
            'cache-control': 'no-store',
          },
        });
      }
      if (format === 'html' || format === 'print') {
        const includeScheme = req.nextUrl.searchParams.get('scheme') !== '0';
        const body = assignment_to_print_html(record, { includeMarkingScheme: includeScheme });
        return new Response(body, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
        });
      }
      return send(req, access.session, { ok: true, assignment: record });
    }
    return send(req, access.session, { ok: true, assignments: list_assignments(access.session.token, 40) });
  } catch (err) {
    return fail(err, 'assignments');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = await read_body(req);
    const assignment = await create_assignment(access.session.token, body);
    return send(req, access.session, { ok: true, assignment }, 201);
  } catch (err) {
    return fail(err, 'assignments');
  }
}

export async function DELETE(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id') ?? '';
    const removed = delete_assignment(access.session.token, id);
    return removed ? send(req, access.session, { ok: true }) : send(req, access.session, { ok: false, error: 'not found' }, 404);
  } catch (err) {
    return fail(err, 'assignments');
  }
}
