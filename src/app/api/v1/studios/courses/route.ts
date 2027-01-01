import { NextRequest } from 'next/server';
import { read_body } from '../../../../../modules/next/http.ts';
import { fail, read_session, send } from '../../notebooks/notebook-http.ts';
import {
  create_course,
  delete_course,
  get_course,
  list_courses,
  update_course_progress,
} from '../../../../../modules/studios-suite/courses.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const access = read_session(req, true);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (id) {
      const course = get_course(access.session.token, id);
      return course ? send(req, access.session, { ok: true, course }) : send(req, access.session, { ok: false, error: 'not found' }, 404);
    }
    return send(req, access.session, { ok: true, courses: list_courses(access.session.token, 40) });
  } catch (err) {
    return fail(err, 'courses');
  }
}

export async function POST(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const body = (await read_body(req)) as Record<string, unknown>;
    if (body && typeof body === 'object' && body.action === 'progress') {
      const course = update_course_progress(access.session.token, body);
      return send(req, access.session, { ok: true, course });
    }
    const course = await create_course(access.session.token, body);
    return send(req, access.session, { ok: true, course }, 201);
  } catch (err) {
    return fail(err, 'courses');
  }
}

export async function DELETE(req: NextRequest) {
  const access = read_session(req, false);
  if ('response' in access) return access.response;
  try {
    const id = req.nextUrl.searchParams.get('id') ?? '';
    const removed = delete_course(access.session.token, id);
    return removed ? send(req, access.session, { ok: true }) : send(req, access.session, { ok: false, error: 'not found' }, 404);
  } catch (err) {
    return fail(err, 'courses');
  }
}
