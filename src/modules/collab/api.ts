import { CollabError, bad_request, forbidden, not_found, unauthorized } from './errors.ts';
import { owner_key } from '../db/sqlite.ts';
import { session_store } from '../auth/sessions.ts';
import {
  AUTH_COOKIE,
  AUTH_SESSION_LIFETIME_SECONDS,
  login_user,
  logout_session,
  register_user,
  resolve_session,
  type PublicUser,
} from './auth.ts';
import {
  add_group_member,
  create_group,
  delete_group,
  get_group,
  list_groups,
  remove_group_member,
  update_group,
  update_group_member,
} from './groups.ts';
import { create_invite, list_invites, redeem_invite, revoke_invite } from './invites.ts';
import {
  WORKSPACE_RESOURCE_KINDS,
  create_share,
  list_shares,
  read_workspace_shared_resource,
  revoke_share,
  type ShareableKind,
} from './shares.ts';
import {
  create_doc,
  delete_doc,
  get_doc,
  get_doc_presence,
  list_doc_revisions,
  list_docs,
  sync_doc,
  update_doc,
  update_doc_presence,
} from './docs.ts';
import {
  create_graph,
  delete_graph,
  get_graph,
  list_graph_revisions,
  list_graphs,
  sync_graph,
  update_graph,
} from './graphs.ts';
import {
  add_deck_card,
  create_deck,
  delete_deck,
  delete_deck_card,
  fork_deck,
  get_deck,
  get_deck_schedule,
  list_decks,
  review_deck_card,
  subscribe_deck,
  unsubscribe_deck,
  update_deck,
  update_deck_card,
} from './decks.ts';
import {
  checkin_study_session,
  control_study_session,
  create_study_session,
  delete_study_session,
  get_study_session,
  join_study_session,
  leave_study_session,
  list_study_sessions,
} from './study-sessions.ts';
import {
  create_voice_room,
  delete_voice_room,
  get_voice_room,
  join_voice_room,
  kick_voice_participant,
  leave_voice_room,
  list_voice_rooms,
  list_voice_signals,
  post_voice_signal,
  set_voice_mute,
} from './voice.ts';
import {
  answer_quiz_room,
  create_quiz_room,
  delete_quiz_room,
  get_quiz_room,
  join_quiz_room,
  list_quiz_rooms,
  start_quiz_room,
} from './quizzes.ts';
import {
  add_classroom_member,
  assign_peer_reviews,
  classroom_analytics,
  create_assignment,
  create_classroom,
  delete_assignment,
  delete_classroom,
  get_assignment,
  get_classroom,
  get_peer_review,
  get_submission,
  grade_submission,
  join_classroom,
  list_assignments,
  list_classrooms,
  list_my_peer_reviews,
  list_submissions,
  list_submission_peer_reviews,
  publish_assignment,
  remove_classroom_member,
  submit_assignment,
  submit_peer_review,
  update_assignment,
  update_classroom,
  update_classroom_member,
  update_submission,
} from './classrooms.ts';
import {
  clone_library_item,
  delete_library_item,
  get_library_item,
  list_library,
  list_library_clones,
  publish_library_item,
} from './library.ts';
import {
  apply_moderation_action,
  create_report,
  list_audit_log,
  list_moderation_queue,
  list_my_reports,
} from './moderation.ts';
import { is_object, type JsonObject } from './validate.ts';

const MAX_API_BODY_BYTES = 1_500_000;

type ApiResult = { body: Record<string, unknown>; status: number };

const ok = (body: Record<string, unknown>, status = 200): ApiResult => ({ body, status });

type Handler = (ctx: ApiContext) => ApiResult | Response | Promise<ApiResult | Response>;

type Route = { method: string; parts: string[]; handler: Handler };

const routes: Route[] = [];
const add = (method: string, pattern: string, handler: Handler) => {
  routes.push({ method, parts: pattern.split('/').filter(Boolean), handler });
};

const parse_cookies = (raw: string | null): Record<string, string> => {
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!name) continue;
    try {
      out[name] = decodeURIComponent(value);
    } catch {
      out[name] = value;
    }
  }
  return out;
};

const cookie_header = (name: string, value: string, options: { maxAge: number; secure: boolean }) =>
  `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${options.maxAge}${options.secure ? '; Secure' : ''}`;

const origin_allowed = (req: Request): boolean => {
  try {
    const url = new URL(req.url);
    if (url.username || url.password) return false;
    if (req.headers.get('sec-fetch-site') === 'cross-site') return false;
    const host = req.headers.get('host') || url.host;
    const configured = process.env.PUBLIC_APP_HOST ? new URL(process.env.PUBLIC_APP_HOST) : null;
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (!local && configured?.host !== host) return false;
    const origin = req.headers.get('origin');
    return !origin || origin === url.origin || (configured?.host === host && origin === configured.origin);
  } catch {
    return false;
  }
};

let workspace_store: ReturnType<typeof session_store> | undefined;
const get_workspace_store = () => (workspace_store ||= session_store());

class ApiContext {
  readonly req: Request;
  readonly url: URL;
  readonly segments: string[];
  readonly params: Record<string, string>;
  readonly query: URLSearchParams;
  readonly cookies_out: string[] = [];
  readonly secure: boolean;
  readonly ip: string;
  private readonly cookies_in: Record<string, string>;
  private auth_checked = false;
  private resolution: ReturnType<typeof resolve_session> | null = null;
  private body_cached: unknown = undefined;
  private body_loaded = false;
  private workspace_token_state: { token: string | null; fresh: boolean } | null = null;

  constructor(req: Request, segments: string[], params: Record<string, string>) {
    this.req = req;
    this.url = new URL(req.url);
    this.segments = segments;
    this.params = params;
    this.query = this.url.searchParams;
    this.secure = this.url.protocol === 'https:';
    this.ip = (req.headers.get('x-forwarded-for') || '').split(',')[0]?.trim() || 'local';
    this.cookies_in = parse_cookies(req.headers.get('cookie'));
  }

  auth_resolution() {
    if (!this.auth_checked) {
      this.auth_checked = true;
      const token = this.cookies_in[AUTH_COOKIE] || '';
      this.resolution = token ? resolve_session(token) : null;
    }
    return this.resolution;
  }

  user(required = true): PublicUser | null {
    const resolution = this.auth_resolution();
    if (resolution?.suspended) {
      if (required) throw new CollabError('suspended', resolution.user.suspendedReason ? `Account suspended: ${resolution.user.suspendedReason}` : 'Account suspended.', 403);
      return null;
    }
    const user = resolution?.user ?? null;
    if (!user && required) throw unauthorized();
    return user;
  }

  requireUser(): PublicUser {
    const user = this.user(true);
    if (!user) throw unauthorized();
    return user;
  }

  set_auth_cookie(token: string, maxAgeSeconds = AUTH_SESSION_LIFETIME_SECONDS) {
    this.cookies_out.push(cookie_header(AUTH_COOKIE, token, { maxAge: maxAgeSeconds, secure: this.secure }));
  }

  clear_auth_cookie() {
    this.cookies_out.push(cookie_header(AUTH_COOKIE, '', { maxAge: 0, secure: this.secure }));
  }

  workspace_owner(create: boolean): string | null {
    if (!this.workspace_token_state) {
      const store = get_workspace_store();
      const existing = this.cookies_in['fubelt.ss'] || '';
      if (store.valid(existing)) {
        this.workspace_token_state = { token: existing, fresh: false };
      } else if (create) {
        const token = store.create();
        if (token) {
          this.workspace_token_state = { token, fresh: true };
          this.cookies_out.push(cookie_header('fubelt.ss', token, { maxAge: 30 * 86400, secure: this.secure }));
        } else {
          this.workspace_token_state = { token: null, fresh: false };
        }
      } else {
        this.workspace_token_state = { token: null, fresh: false };
      }
    }
    return this.workspace_token_state.token ? owner_key(this.workspace_token_state.token) : null;
  }

  has_workspace_session(): boolean {
    const token = this.workspace_token_state?.token ?? this.cookies_in['fubelt.ss'] ?? '';
    return !!token && get_workspace_store().valid(token);
  }

  async body(): Promise<JsonObject> {
    if (this.body_loaded) {
      if (!is_object(this.body_cached)) throw bad_request('request body must be a JSON object');
      return this.body_cached;
    }
    const type = (this.req.headers.get('content-type') || '').toLowerCase();
    if (!type.startsWith('application/json')) throw bad_request('content-type must be application/json');
    const text = await this.req.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_API_BODY_BYTES) throw bad_request('request body is too large');
    if (!text.trim()) throw bad_request('request body is required');
    try {
      this.body_cached = JSON.parse(text);
    } catch {
      throw bad_request('invalid JSON body');
    }
    this.body_loaded = true;
    if (!is_object(this.body_cached)) throw bad_request('request body must be a JSON object');
    return this.body_cached;
  }

  limit(defaultValue = 30, max = 100): number {
    const raw = this.query.get('limit');
    if (raw === null || raw === '') return defaultValue;
    if (!/^\d{1,4}$/.test(raw)) throw bad_request('invalid limit');
    return Math.min(max, Math.max(1, Number(raw)));
  }

  since(): number {
    const raw = this.query.get('since');
    if (!raw) return 0;
    if (!/^\d{1,12}$/.test(raw)) throw bad_request('invalid since cursor');
    return Number(raw);
  }
}

const json_response = (data: unknown, status: number, ctx: ApiContext) => {
  const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  for (const cookie of ctx.cookies_out) headers.append('set-cookie', cookie);
  return new Response(JSON.stringify(data), { status, headers });
};

const require_share_resource_kind = (raw: string): ShareableKind => {
  if (!['notebook', 'source', 'artifact', 'deck', 'doc', 'graph', 'course', 'template'].includes(raw)) throw bad_request('invalid resource kind');
  return raw as ShareableKind;
};

// ---------------- auth ----------------
add('POST', 'auth/register', async ctx => {
  const body = await ctx.body();
  const workspaceOwner = ctx.workspace_owner(true);
  const result = register_user(body, { workspaceOwner, ip: ctx.ip });
  ctx.set_auth_cookie(result.token);
  return ok({ user: result.user, expiresAt: result.expiresAt, workspaceBound: !!workspaceOwner }, 201);
});

add('POST', 'auth/login', async ctx => {
  const body = await ctx.body();
  const workspaceOwner = ctx.workspace_owner(true);
  const result = login_user(body, { workspaceOwner, ip: ctx.ip });
  ctx.set_auth_cookie(result.token);
  return ok({ user: result.user, expiresAt: result.expiresAt, workspaceBound: !!workspaceOwner });
});

add('POST', 'auth/logout', ctx => {
  const token = parse_cookies(ctx.req.headers.get('cookie'))[AUTH_COOKIE] || '';
  logout_session(token);
  ctx.clear_auth_cookie();
  return ok({ loggedOut: true });
});

add('GET', 'auth/me', ctx => {
  const resolution = ctx.auth_resolution();
  const suspended = !!resolution?.suspended;
  const user = suspended ? null : resolution?.user ?? null;
  return ok({
    authenticated: !!user,
    user,
    suspended,
    suspendedReason: suspended ? resolution?.user.suspendedReason ?? 'Account suspended.' : null,
    workspaceSession: ctx.has_workspace_session(),
  });
});

// ---------------- groups, invites, shares ----------------
add('GET', 'groups', ctx => ok({ groups: list_groups(ctx.requireUser()) }));
add('POST', 'groups', async ctx => ok({ group: create_group(ctx.requireUser(), await ctx.body()) }, 201));
add('POST', 'groups/join', async ctx => {
  const user = ctx.requireUser();
  const redemption = redeem_invite(user, await ctx.body());
  if (redemption.kind === 'group') return ok({ ...redemption, group: get_group(user, redemption.targetId) });
  return ok({ ...redemption, classroom: get_classroom(user, redemption.targetId) });
});
add('GET', 'groups/:id', ctx => ok({ group: get_group(ctx.requireUser(), ctx.params.id) }));
add('PATCH', 'groups/:id', async ctx => ok({ group: update_group(ctx.requireUser(), ctx.params.id, await ctx.body()) }));
add('DELETE', 'groups/:id', ctx => ok(delete_group(ctx.requireUser(), ctx.params.id)));
add('POST', 'groups/:id/members', async ctx => ok({ member: add_group_member(ctx.requireUser(), ctx.params.id, await ctx.body()) }, 201));
add('PATCH', 'groups/:id/members/:userId', async ctx => ok({ member: update_group_member(ctx.requireUser(), ctx.params.id, ctx.params.userId, await ctx.body()) }));
add('DELETE', 'groups/:id/members/:userId', ctx => ok(remove_group_member(ctx.requireUser(), ctx.params.id, ctx.params.userId)));
add('GET', 'groups/:id/invites', ctx => ok({ invites: list_invites(ctx.requireUser(), 'group', ctx.params.id) }));
add('POST', 'groups/:id/invites', async ctx => {
  const body = await ctx.body();
  return ok({ invite: create_invite(ctx.requireUser(), { ...body, kind: 'group', targetId: ctx.params.id }) }, 201);
});

add('POST', 'invites', async ctx => ok({ invite: create_invite(ctx.requireUser(), await ctx.body()) }, 201));
add('POST', 'invites/redeem', async ctx => {
  const user = ctx.requireUser();
  const redemption = redeem_invite(user, await ctx.body());
  if (redemption.kind === 'group') return ok({ ...redemption, group: get_group(user, redemption.targetId) });
  return ok({ ...redemption, classroom: get_classroom(user, redemption.targetId) });
});
add('DELETE', 'invites/:code', ctx => ok(revoke_invite(ctx.requireUser(), ctx.params.code)));

add('GET', 'shares', ctx => ok(list_shares(ctx.requireUser())));
add('POST', 'shares', async ctx => ok({ share: create_share(ctx.requireUser(), await ctx.body()) }, 201));
add('DELETE', 'shares/:id', ctx => ok(revoke_share(ctx.requireUser(), ctx.params.id)));
add('GET', 'shares/resource', ctx => {
  const user = ctx.requireUser();
  const kind = require_share_resource_kind(ctx.query.get('kind') || '');
  const id = ctx.query.get('id') || '';
  if (!id) throw bad_request('id is required');
  if (WORKSPACE_RESOURCE_KINDS.includes(kind)) {
    return ok({ resource: read_workspace_shared_resource(user, kind, id) });
  }
  if (kind === 'deck') return ok({ resource: get_deck(user, id) });
  if (kind === 'doc') return ok({ resource: get_doc(user, id) });
  if (kind === 'graph') return ok({ resource: get_graph(user, id) });
  return ok({ resource: get_library_item(user, id) });
});

// ---------------- collaborative documents ----------------
add('GET', 'docs', ctx => ok({ docs: list_docs(ctx.requireUser(), { groupId: ctx.query.get('groupId') }) }));
add('POST', 'docs', async ctx => ok({ doc: create_doc(ctx.requireUser(), await ctx.body()) }, 201));
add('GET', 'docs/:id', ctx => ok({ doc: get_doc(ctx.requireUser(), ctx.params.id) }));
add('PATCH', 'docs/:id', async ctx => ok({ doc: update_doc(ctx.requireUser(), ctx.params.id, await ctx.body()) }));
add('DELETE', 'docs/:id', ctx => ok(delete_doc(ctx.requireUser(), ctx.params.id)));
add('POST', 'docs/:id/sync', async ctx => ok({ sync: sync_doc(ctx.requireUser(), ctx.params.id, await ctx.body()) }));
add('GET', 'docs/:id/revisions', ctx => ok({ revisions: list_doc_revisions(ctx.requireUser(), ctx.params.id, ctx.limit(30, 100)) }));
add('GET', 'docs/:id/presence', ctx => ok(get_doc_presence(ctx.requireUser(), ctx.params.id)));
add('POST', 'docs/:id/presence', async ctx => ok(update_doc_presence(ctx.requireUser(), ctx.params.id, await ctx.body())));

// ---------------- collaborative concept graphs ----------------
add('GET', 'graphs', ctx => ok({ graphs: list_graphs(ctx.requireUser(), { groupId: ctx.query.get('groupId') }) }));
add('POST', 'graphs', async ctx => ok({ graph: create_graph(ctx.requireUser(), await ctx.body()) }, 201));
add('GET', 'graphs/:id', ctx => ok({ graph: get_graph(ctx.requireUser(), ctx.params.id) }));
add('PATCH', 'graphs/:id', async ctx => ok({ graph: update_graph(ctx.requireUser(), ctx.params.id, await ctx.body()) }));
add('DELETE', 'graphs/:id', ctx => ok(delete_graph(ctx.requireUser(), ctx.params.id)));
add('POST', 'graphs/:id/sync', async ctx => ok({ graph: sync_graph(ctx.requireUser(), ctx.params.id, await ctx.body()) }));
add('GET', 'graphs/:id/revisions', ctx => ok({ revisions: list_graph_revisions(ctx.requireUser(), ctx.params.id, ctx.limit(30, 100)) }));

// ---------------- shared flashcard decks ----------------
add('GET', 'decks', ctx => ok({ decks: list_decks(ctx.requireUser(), { groupId: ctx.query.get('groupId') }) }));
add('POST', 'decks', async ctx => ok({ deck: create_deck(ctx.requireUser(), await ctx.body()) }, 201));
add('GET', 'decks/:id', ctx => ok({ deck: get_deck(ctx.requireUser(), ctx.params.id) }));
add('PATCH', 'decks/:id', async ctx => ok({ deck: update_deck(ctx.requireUser(), ctx.params.id, await ctx.body()) }));
add('DELETE', 'decks/:id', ctx => ok(delete_deck(ctx.requireUser(), ctx.params.id)));
add('POST', 'decks/:id/cards', async ctx => ok({ card: add_deck_card(ctx.requireUser(), ctx.params.id, await ctx.body()) }, 201));
add('PATCH', 'decks/:id/cards/:cardId', async ctx => ok({ card: update_deck_card(ctx.requireUser(), ctx.params.id, ctx.params.cardId, await ctx.body()) }));
add('DELETE', 'decks/:id/cards/:cardId', ctx => ok(delete_deck_card(ctx.requireUser(), ctx.params.id, ctx.params.cardId)));
add('POST', 'decks/:id/cards/:cardId/review', async ctx => ok(review_deck_card(ctx.requireUser(), ctx.params.id, ctx.params.cardId, await ctx.body())));
add('POST', 'decks/:id/subscribe', ctx => ok(subscribe_deck(ctx.requireUser(), ctx.params.id)));
add('DELETE', 'decks/:id/subscribe', ctx => ok(unsubscribe_deck(ctx.requireUser(), ctx.params.id)));
add('POST', 'decks/:id/fork', async ctx => ok({ deck: fork_deck(ctx.requireUser(), ctx.params.id, await ctx.body()) }, 201));
add('GET', 'decks/:id/schedule', ctx => ok(get_deck_schedule(ctx.requireUser(), ctx.params.id)));

// ---------------- collaborative study sessions ----------------
add('GET', 'study-sessions', ctx => ok({ sessions: list_study_sessions(ctx.requireUser(), { groupId: ctx.query.get('groupId') }) }));
add('POST', 'study-sessions', async ctx => ok({ session: create_study_session(ctx.requireUser(), await ctx.body()) }, 201));
add('GET', 'study-sessions/:id', ctx => ok({ session: get_study_session(ctx.requireUser(), ctx.params.id) }));
add('DELETE', 'study-sessions/:id', ctx => ok(delete_study_session(ctx.requireUser(), ctx.params.id)));
add('POST', 'study-sessions/:id/join', ctx => ok({ session: join_study_session(ctx.requireUser(), ctx.params.id) }));
add('POST', 'study-sessions/:id/leave', ctx => ok(leave_study_session(ctx.requireUser(), ctx.params.id)));
add('POST', 'study-sessions/:id/control', async ctx => ok({ session: control_study_session(ctx.requireUser(), ctx.params.id, await ctx.body()) }));
add('POST', 'study-sessions/:id/checkin', async ctx => ok(checkin_study_session(ctx.requireUser(), ctx.params.id, await ctx.body())));

// ---------------- WebRTC voice rooms & signaling ----------------
add('GET', 'voice/rooms', ctx => ok({ rooms: list_voice_rooms(ctx.requireUser(), { groupId: ctx.query.get('groupId') }) }));
add('POST', 'voice/rooms', async ctx => ok({ room: create_voice_room(ctx.requireUser(), await ctx.body()) }, 201));
add('GET', 'voice/rooms/:id', ctx => ok({ room: get_voice_room(ctx.requireUser(), ctx.params.id) }));
add('DELETE', 'voice/rooms/:id', ctx => ok(delete_voice_room(ctx.requireUser(), ctx.params.id)));
add('POST', 'voice/rooms/:id/join', ctx => ok({ room: join_voice_room(ctx.requireUser(), ctx.params.id) }));
add('POST', 'voice/rooms/:id/leave', ctx => ok(leave_voice_room(ctx.requireUser(), ctx.params.id)));
add('POST', 'voice/rooms/:id/mute', async ctx => ok(set_voice_mute(ctx.requireUser(), ctx.params.id, await ctx.body())));
add('POST', 'voice/rooms/:id/kick', async ctx => ok(kick_voice_participant(ctx.requireUser(), ctx.params.id, await ctx.body())));
add('GET', 'voice/rooms/:id/signals', ctx => ok(list_voice_signals(ctx.requireUser(), ctx.params.id, ctx.since())));
add('POST', 'voice/rooms/:id/signals', async ctx => ok(post_voice_signal(ctx.requireUser(), ctx.params.id, await ctx.body()), 201));

// ---------------- multiplayer quizzes ----------------
add('GET', 'quiz-rooms', ctx => ok({ rooms: list_quiz_rooms(ctx.requireUser()) }));
add('POST', 'quiz-rooms', async ctx => ok({ state: create_quiz_room(ctx.requireUser(), await ctx.body()) }, 201));
add('POST', 'quiz-rooms/join', async ctx => ok({ state: join_quiz_room(ctx.requireUser(), await ctx.body()) }));
add('GET', 'quiz-rooms/:code', ctx => ok({ state: get_quiz_room(ctx.requireUser(), ctx.params.code) }));
add('POST', 'quiz-rooms/:code/start', async ctx => ok({ state: start_quiz_room(ctx.requireUser(), { code: ctx.params.code }) }));
add('POST', 'quiz-rooms/:code/answer', async ctx => {
  const body = await ctx.body();
  return ok(answer_quiz_room(ctx.requireUser(), { ...body, code: ctx.params.code }));
});
add('DELETE', 'quiz-rooms/:code', ctx => ok(delete_quiz_room(ctx.requireUser(), ctx.params.code)));

// ---------------- classrooms, assignments, submissions, peer review ----------------
add('GET', 'classrooms', ctx => ok({ classrooms: list_classrooms(ctx.requireUser()) }));
add('POST', 'classrooms', async ctx => ok({ classroom: create_classroom(ctx.requireUser(), await ctx.body()) }, 201));
add('POST', 'classrooms/join', async ctx => ok(join_classroom(ctx.requireUser(), await ctx.body())));
add('GET', 'classrooms/:id', ctx => ok({ classroom: get_classroom(ctx.requireUser(), ctx.params.id) }));
add('PATCH', 'classrooms/:id', async ctx => ok({ classroom: update_classroom(ctx.requireUser(), ctx.params.id, await ctx.body()) }));
add('DELETE', 'classrooms/:id', ctx => ok(delete_classroom(ctx.requireUser(), ctx.params.id)));
add('GET', 'classrooms/:id/roster', ctx => {
  const classroom = get_classroom(ctx.requireUser(), ctx.params.id);
  return ok({ members: classroom.members, canManage: classroom.canManage });
});
add('POST', 'classrooms/:id/roster', async ctx => ok({ member: add_classroom_member(ctx.requireUser(), ctx.params.id, await ctx.body()) }, 201));
add('PATCH', 'classrooms/:id/roster/:userId', async ctx => ok({ member: update_classroom_member(ctx.requireUser(), ctx.params.id, ctx.params.userId, await ctx.body()) }));
add('DELETE', 'classrooms/:id/roster/:userId', ctx => ok(remove_classroom_member(ctx.requireUser(), ctx.params.id, ctx.params.userId)));
add('GET', 'classrooms/:id/invites', ctx => ok({ invites: list_invites(ctx.requireUser(), 'classroom', ctx.params.id) }));
add('POST', 'classrooms/:id/invites', async ctx => {
  const body = await ctx.body();
  return ok({ invite: create_invite(ctx.requireUser(), { ...body, kind: 'classroom', targetId: ctx.params.id }) }, 201);
});
add('GET', 'classrooms/:id/analytics', ctx => ok({ analytics: classroom_analytics(ctx.requireUser(), ctx.params.id) }));
add('GET', 'classrooms/:id/assignments', ctx => ok({ assignments: list_assignments(ctx.requireUser(), ctx.params.id) }));
add('POST', 'classrooms/:id/assignments', async ctx => ok({ assignment: create_assignment(ctx.requireUser(), ctx.params.id, await ctx.body()) }, 201));

add('GET', 'assignments/:id', ctx => ok({ assignment: get_assignment(ctx.requireUser(), ctx.params.id) }));
add('PATCH', 'assignments/:id', async ctx => ok({ assignment: update_assignment(ctx.requireUser(), ctx.params.id, await ctx.body()) }));
add('DELETE', 'assignments/:id', ctx => ok(delete_assignment(ctx.requireUser(), ctx.params.id)));
add('POST', 'assignments/:id/publish', ctx => ok({ assignment: publish_assignment(ctx.requireUser(), ctx.params.id) }));
add('GET', 'assignments/:id/submissions', ctx => ok({ submissions: list_submissions(ctx.requireUser(), ctx.params.id) }));
add('POST', 'assignments/:id/submissions', async ctx => ok({ submission: submit_assignment(ctx.requireUser(), ctx.params.id, await ctx.body()) }, 201));
add('POST', 'assignments/:id/peer-reviews/assign', async ctx => ok(assign_peer_reviews(ctx.requireUser(), ctx.params.id, await ctx.body())));

add('GET', 'submissions/:id', ctx => ok({ submission: get_submission(ctx.requireUser(), ctx.params.id) }));
add('PATCH', 'submissions/:id', async ctx => ok({ submission: update_submission(ctx.requireUser(), ctx.params.id, await ctx.body()) }));
add('POST', 'submissions/:id/grade', async ctx => ok({ submission: grade_submission(ctx.requireUser(), ctx.params.id, await ctx.body()) }));
add('POST', 'submissions/:id/override', async ctx => {
  const body = await ctx.body();
  return ok({ submission: grade_submission(ctx.requireUser(), ctx.params.id, { ...body, override: true }) });
});
add('GET', 'submissions/:id/peer-reviews', ctx => ok(list_submission_peer_reviews(ctx.requireUser(), ctx.params.id)));

add('GET', 'peer-reviews', ctx => ok({ reviews: list_my_peer_reviews(ctx.requireUser()) }));
add('GET', 'peer-reviews/:id', ctx => ok({ review: get_peer_review(ctx.requireUser(), ctx.params.id) }));
add('POST', 'peer-reviews/:id/submit', async ctx => ok({ review: submit_peer_review(ctx.requireUser(), ctx.params.id, await ctx.body()) }));

// ---------------- moderated public library ----------------
add('GET', 'library', ctx => ok(list_library(ctx.requireUser(), {
  kind: ctx.query.get('kind') || undefined,
  subject: ctx.query.get('subject') || undefined,
  q: ctx.query.get('q') || undefined,
  limit: ctx.limit(20, 50),
  offset: ctx.query.get('offset') && /^\d{1,6}$/.test(ctx.query.get('offset')!) ? Number(ctx.query.get('offset')) : 0,
})));
add('POST', 'library', async ctx => ok({ item: publish_library_item(ctx.requireUser(), await ctx.body()) }, 201));
add('GET', 'library/clones', ctx => ok({ clones: list_library_clones(ctx.requireUser()) }));
add('GET', 'library/:id', ctx => ok({ item: get_library_item(ctx.requireUser(), ctx.params.id) }));
add('DELETE', 'library/:id', ctx => ok(delete_library_item(ctx.requireUser(), ctx.params.id)));
add('POST', 'library/:id/clone', ctx => ok(clone_library_item(ctx.requireUser(), ctx.params.id), 201));

// ---------------- reports & moderation ----------------
add('POST', 'reports', async ctx => ok({ report: create_report(ctx.requireUser(), await ctx.body()) }, 201));
add('GET', 'reports', ctx => ok({ reports: list_my_reports(ctx.requireUser()) }));
add('GET', 'moderation/queue', ctx => ok(list_moderation_queue(ctx.requireUser())));
add('POST', 'moderation/actions', async ctx => ok(apply_moderation_action(ctx.requireUser(), await ctx.body())));
add('GET', 'moderation/audit', ctx => ok({ entries: list_audit_log(ctx.requireUser(), { limit: ctx.limit(100, 200), before: ctx.query.get('before') && /^\d{1,12}$/.test(ctx.query.get('before')!) ? Number(ctx.query.get('before')) : undefined }) }));

// ---------------- SSE event stream (authenticated) ----------------
add('GET', 'events', ctx => {
  const user = ctx.requireUser();
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  const cleanup = () => {
    if (timer) clearInterval(timer);
    timer = undefined;
  };
  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          cleanup();
        }
      };
      send('ready', { userId: user.id, now: Date.now(), heartbeatMs: 5000 });
      let ticks = 0;
      timer = setInterval(() => {
        ticks++;
        send('ping', { ticks, now: Date.now() });
        if (ticks >= 6) {
          cleanup();
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      }, 5000);
      ctx.req.signal.addEventListener('abort', () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-store',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    },
  });
});

// ---------------- dispatch ----------------
const match_route = (segments: string[], method: string): { route: Route; params: Record<string, string> } | null => {
  let path_matched = false;
  for (const route of routes) {
    if (route.parts.length !== segments.length) continue;
    const params: Record<string, string> = {};
    let ok_match = true;
    for (let index = 0; index < route.parts.length; index++) {
      const part = route.parts[index];
      if (part.startsWith(':')) {
        params[part.slice(1)] = segments[index];
      } else if (part !== segments[index]) {
        ok_match = false;
        break;
      }
    }
    if (!ok_match) continue;
    path_matched = true;
    if (route.method === method) return { route, params };
  }
  if (path_matched) throw new CollabError('bad_request', 'Method not allowed for this endpoint.', 405);
  return null;
};

export const handle_collab = async (req: Request, rawSegments: string[] = []): Promise<Response> => {
  const segments: string[] = [];
  for (const segment of rawSegments) {
    try {
      segments.push(decodeURIComponent(segment));
    } catch {
      const fallback = new ApiContext(req, rawSegments, {});
      return json_response({ ok: false, code: 'bad_request', error: 'invalid URL encoding' }, 400, fallback);
    }
  }
  const method = req.method.toUpperCase();
  if (!origin_allowed(req)) {
    const ctx = new ApiContext(req, segments, {});
    return json_response({ ok: false, code: 'forbidden', error: 'forbidden' }, 403, ctx);
  }
  const ctx = new ApiContext(req, segments, {});
  try {
    if (segments.length === 0) {
      if (method !== 'GET') throw new CollabError('bad_request', 'Method not allowed for this endpoint.', 405);
      const resolution = ctx.auth_resolution();
      return json_response({
        ok: true,
        service: 'pagelm-collab',
        version: 1,
        authenticated: !!resolution && !resolution.suspended,
        endpoints: routes.length,
      }, 200, ctx);
    }
    const matched = match_route(segments, method);
    if (!matched) return json_response({ ok: false, code: 'not_found', error: 'Endpoint not found.' }, 404, ctx);
    const active = new ApiContext(req, segments, matched.params);
    // Re-use parsing state from ctx for cookies etc. by copying? Simpler: handlers use active; copy nothing.
    const result = await matched.route.handler(active);
    if (result instanceof Response) return result;
    const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    for (const cookie of active.cookies_out) headers.append('set-cookie', cookie);
    return new Response(JSON.stringify({ ok: true, ...result.body }), { status: result.status, headers });
  } catch (err) {
    if (err instanceof CollabError) {
      return json_response(err.toApiError(), err.status, ctx);
    }
    if (err instanceof SyntaxError) {
      return json_response({ ok: false, code: 'bad_request', error: 'invalid JSON body' }, 400, ctx);
    }
    console.error('collab api request failed', err);
    return json_response({ ok: false, code: 'internal_error', error: 'request failed' }, 500, ctx);
  }
};

export const COLLAB_ROUTE_COUNT = routes.length;

export const collab_api_helpers = { forbidden, not_found, unauthorized, ok };
