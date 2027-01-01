import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const dir = mkdtempSync(join(tmpdir(), 'pagelm-collab-'));
let collab, workspace, sqlite, collabDb, api;
const users = {};
const PASSWORD = 'correct-horse-battery';

const expect_error = async (fn, status, code) => {
  let caught;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `expected an error (${status || code || 'any'})`);
  if (status) assert.equal(caught.status, status, `expected status ${status}, got ${caught.status}: ${caught.message}`);
  if (code) assert.equal(caught.code, code, `expected code ${code}, got ${caught.code}: ${caught.message}`);
  return caught;
};

const register = (username, displayName, workspaceOwner) => {
  const result = collab.register_user({ username, password: PASSWORD, displayName }, { workspaceOwner });
  return { ...result.user, token: result.token };
};

before(async () => {
  process.chdir(dir);
  collab = await import('../dist/modules/collab/index.js');
  collabDb = await import('../dist/modules/collab/db.js');
  api = await import('../dist/modules/collab/api.js');
  workspace = await import('../dist/modules/workspace/notebooks.js');
  sqlite = await import('../dist/modules/db/sqlite.js');
});

after(() => {
  process.chdir(root);
  rmSync(dir, { recursive: true, force: true });
});

test('real authentication: scrypt hashing, sessions, owners, suspension', async () => {
  const aliceOwner = sqlite.owner_key('a'.repeat(43));
  users.alice = register('alice', 'Alice Teacher', aliceOwner);
  users.bob = register('bob', 'Bob Student', sqlite.owner_key('b'.repeat(43)));
  users.carol = register('carol', 'Carol Student');
  users.dave = register('dave', 'Dave Student');
  users.erin = register('erin', 'Erin Student');
  users.frank = register('frank', 'Frank Outsider');

  assert.equal(users.alice.role, 'admin', 'first account bootstraps as admin');
  assert.equal(users.bob.role, 'user');
  const rawRow = collabDb.with_db(db => db.prepare('select password_hash from users where id = ?').get(users.alice.id));
  assert.match(rawRow.password_hash, /^scrypt\$16384\$8\$1\$/);
  assert.ok(!rawRow.password_hash.includes(PASSWORD));
  assert.equal(collab.verify_password(PASSWORD, rawRow.password_hash), true);
  assert.equal(collab.verify_password('wrong-password', rawRow.password_hash), false);

  await expect_error(() => collab.register_user({ username: 'alice', password: PASSWORD }), 409, 'conflict');
  await expect_error(() => collab.register_user({ username: 'x', password: 'short' }), 400, 'bad_request');
  await expect_error(() => collab.login_user({ username: 'alice', password: 'nope-nope' }), 401, 'invalid_credentials');

  const login = collab.login_user({ username: 'ALICE', password: PASSWORD });
  assert.equal(login.user.id, users.alice.id);
  const resolved = collab.resolve_session(login.token);
  assert.equal(resolved.user.username, 'alice');
  assert.equal(resolved.suspended, false);
  assert.equal(collab.resolve_session('not-a-real-token'), null);

  const ownerKeys = collabDb.with_db(db => collab.list_workspace_owner_keys(db, users.alice.id));
  assert.deepEqual(ownerKeys, [aliceOwner]);

  collab.logout_session(login.token);
  assert.equal(collab.resolve_session(login.token), null);

  const troll = register('troll', 'Troll Account');
  const action = collab.apply_moderation_action(users.alice, {
    action: 'suspend_user',
    userId: troll.id,
    reason: 'Repeated policy violations',
  });
  assert.equal(action.ok, true);
  assert.equal(collab.resolve_session(troll.token), null);
  await expect_error(() => collab.login_user({ username: 'troll', password: PASSWORD }), 403, 'suspended');
  await expect_error(() => collab.get_group(troll, '00000000-0000-4000-8000-000000000000'), 403, 'suspended');
  collab.apply_moderation_action(users.alice, { action: 'unsuspend_user', userId: troll.id });
  assert.ok(collab.login_user({ username: 'troll', password: PASSWORD }).token);

  await expect_error(() => collab.apply_moderation_action(users.bob, { action: 'suspend_user', userId: troll.id, reason: 'nope' }), 403, 'forbidden');
});

test('study groups, invite expiry/revocation, roles and server-side ACLs', async () => {
  const group = collab.create_group(users.alice, { name: 'Physics Squad', description: 'Weekly problem sets', visibility: 'invite' });
  assert.equal(group.role, 'owner');
  assert.equal(group.members.length, 1);
  await expect_error(() => collab.create_group(users.bob, { name: 'Bad group', description: 'you fucking idiot' }), 422, 'content_rejected');
  await expect_error(() => collab.get_group(users.bob, group.id), 403, 'forbidden');

  const invite = collab.create_invite(users.alice, { kind: 'group', targetId: group.id, role: 'editor', maxUses: 1, expiresInMinutes: 30 });
  assert.equal(invite.role, 'editor');
  assert.equal(invite.active, true);
  await expect_error(() => collab.create_invite(users.bob, { kind: 'group', targetId: group.id }), 403, 'forbidden');
  const redeemed = collab.redeem_invite(users.bob, { code: invite.code });
  assert.equal(redeemed.role, 'editor');
  assert.equal(redeemed.alreadyMember, false);
  await expect_error(() => collab.redeem_invite(users.carol, { code: invite.code }), 400, 'bad_request');

  await expect_error(() => collab.redeem_invite(users.carol, { code: 'INVALIDCODE' }), 404, 'not_found');
  const revokedInvite = collab.create_invite(users.alice, { kind: 'group', targetId: group.id, role: 'viewer', maxUses: 5, expiresInMinutes: 30 });
  collab.revoke_invite(users.alice, revokedInvite.code);
  await expect_error(() => collab.redeem_invite(users.carol, { code: revokedInvite.code }), 400, 'bad_request');

  const future = Date.now() + 31 * 60000;
  await expect_error(() => collab.redeem_invite(users.carol, { code: invite.code }, future), 400, 'bad_request');
  const expiring = collab.create_invite(users.alice, { kind: 'group', targetId: group.id, role: 'viewer', maxUses: 3, expiresInMinutes: 1 });
  await expect_error(() => collab.redeem_invite(users.carol, { code: expiring.code }, Date.now() + 2 * 60000), 400, 'bad_request');

  await expect_error(() => collab.update_group(users.bob, group.id, { name: 'Renamed by editor' }), 403, 'forbidden');
  const bobMember = collab.add_group_member(users.alice, group.id, { username: 'carol', role: 'viewer' });
  assert.equal(bobMember.role, 'viewer');
  await expect_error(() => collab.add_group_member(users.bob, group.id, { username: 'dave', role: 'viewer' }), 403, 'forbidden');
  collab.update_group_member(users.alice, group.id, users.carol.id, { role: 'editor' });
  await expect_error(() => collab.remove_group_member(users.alice, group.id, users.alice.id), 400, 'bad_request');

  users.group = collab.get_group(users.alice, group.id).id;
  const groupInvites = collab.list_invites(users.alice, 'group', users.group);
  assert.ok(groupInvites.length >= 2);
});

test('shareable notebooks, revoke, and explicit viewer/editor permission enforcement', async () => {
  const ownerKey = sqlite.owner_key('a'.repeat(43));
  const notebook = workspace.create_notebook(ownerKey, { title: 'Astronomy Notes', subject: 'Astronomy' });
  const share = collab.create_share(users.alice, {
    resourceKind: 'notebook',
    resourceId: notebook.notebook.id,
    granteeType: 'user',
    granteeId: users.bob.id,
    permission: 'viewer',
  });
  assert.equal(share.permission, 'viewer');
  assert.equal(share.granteeName, 'Bob Student');
  const shared = collab.read_workspace_shared_resource(users.bob, 'notebook', notebook.notebook.id);
  assert.equal(shared.permission, 'viewer');
  assert.equal(shared.data.notebook.title, 'Astronomy Notes');
  await expect_error(() => collab.read_workspace_shared_resource(users.carol, 'notebook', notebook.notebook.id), 403, 'forbidden');
  await expect_error(() => collab.create_share(users.bob, {
    resourceKind: 'notebook',
    resourceId: notebook.notebook.id,
    granteeType: 'user',
    granteeId: users.carol.id,
    permission: 'viewer',
  }), 403, 'forbidden');

  const incoming = collab.list_shares(users.bob);
  assert.equal(incoming.incoming.length, 1);
  assert.equal(incoming.incoming[0].resourceId, notebook.notebook.id);
  await expect_error(() => collab.revoke_share(users.bob, share.id), 403, 'forbidden');
  collab.revoke_share(users.alice, share.id);
  await expect_error(() => collab.read_workspace_shared_resource(users.bob, 'notebook', notebook.notebook.id), 404, 'not_found');
});

test('moderation pipeline, reports queue, moderator actions, audit and rate limits', async () => {
  assert.equal(collab.moderate_content(['A clean study note']).decision, 'approved');
  assert.equal(collab.moderate_content(['shut up you idiot']).decision, 'flagged');
  assert.equal(collab.moderate_content(['please kill yourself']).decision, 'rejected');
  assert.equal(collab.moderate_content(['<script>alert(1)</script>']).decision, 'rejected');

  const report = collab.create_report(users.bob, {
    targetKind: 'group',
    targetId: users.group,
    reason: 'spam',
    details: 'Suspicious activity in group description',
  });
  const duplicate = collab.create_report(users.bob, {
    targetKind: 'group',
    targetId: users.group,
    reason: 'spam',
  });
  assert.equal(report.duplicate, undefined);
  assert.equal(duplicate.duplicate, true);

  await expect_error(() => collab.list_moderation_queue(users.bob), 403, 'forbidden');
  const queue = collab.list_moderation_queue(users.alice);
  assert.ok(queue.reports.some(item => item.id === report.id));
  assert.ok(queue.counts.openReports >= 1);

  collab.apply_moderation_action(users.alice, { action: 'dismiss_report', reportId: report.id, notes: 'No violation found' });
  const secondReport = collab.create_report(users.bob, { targetKind: 'group', targetId: users.group, reason: 'abuse' });
  collab.apply_moderation_action(users.alice, { action: 'takedown', targetKind: 'group', targetId: users.group, reason: 'Policy violation', notes: 'Removed pending review' });
  await expect_error(() => collab.get_group(users.bob, users.group), 404, 'not_found');
  collab.apply_moderation_action(users.alice, { action: 'restore', targetKind: 'group', targetId: users.group, notes: 'Restored' });
  assert.equal(collab.get_group(users.bob, users.group).moderationState, 'approved');
  const reportsForGroup = collab.list_my_reports(users.bob);
  assert.equal(reportsForGroup.find(item => item.id === secondReport.id).status, 'resolved');

  const audit = collab.list_audit_log(users.alice, { limit: 100 });
  assert.ok(audit.some(entry => entry.action === 'moderation.takedown'));
  assert.ok(audit.some(entry => entry.action === 'moderation.restore'));
  await expect_error(() => collab.list_audit_log(users.bob), 403, 'forbidden');

  collabDb.with_db(db => {
    const first = collab.enforce_rate_limit(db, 'smoke_bucket', 'subject', 2, 60000, 1_000_000);
    assert.equal(first.remaining, 1);
    collab.enforce_rate_limit(db, 'smoke_bucket', 'subject', 2, 60000, 1_000_000);
    assert.throws(() => collab.enforce_rate_limit(db, 'smoke_bucket', 'subject', 2, 60000, 1_000_000), err => err.status === 429 && err.code === 'rate_limited');
  });

  const reporter = register('reporter', 'Report Tester');
  for (let i = 0; i < 15; i++) collab.create_report(reporter, { targetKind: 'group', targetId: users.group, reason: 'rate test' });
  await expect_error(() => collab.create_report(reporter, { targetKind: 'group', targetId: users.group, reason: 'rate test' }), 429, 'rate_limited');
});

test('collaborative documents: OT conflict merge, revisions, presence, ACL and moderation', async () => {
  const doc = collab.create_doc(users.alice, { title: 'Group Notes', content: 'Hello world' });
  assert.equal(doc.revision, 1);
  const viewerShare = collab.create_share(users.alice, { resourceKind: 'doc', resourceId: doc.id, granteeType: 'user', granteeId: users.carol.id, permission: 'viewer' });
  await expect_error(() => collab.create_share(users.alice, { resourceKind: 'doc', resourceId: doc.id, granteeType: 'user', granteeId: users.dave.id, permission: 'viewer', title: 'fucking notes' }), 422, 'content_rejected');
  const editorShare = collab.create_share(users.alice, { resourceKind: 'doc', resourceId: doc.id, granteeType: 'user', granteeId: users.bob.id, permission: 'editor' });

  assert.equal(collab.get_doc(users.carol, doc.id).myRole, 'viewer');
  await expect_error(() => collab.sync_doc(users.carol, doc.id, { baseRevision: 1, content: 'Hack' }), 403, 'forbidden');
  await expect_error(() => collab.get_doc(users.dave, doc.id), 403, 'forbidden');

  const first = collab.sync_doc(users.alice, doc.id, { baseRevision: 1, ops: [{ retain: 11 }, { insert: ' beautiful' }], summary: 'appended adjective' });
  assert.equal(first.revision, 2);
  assert.equal(first.changed, true);
  assert.equal(first.merged, false);
  assert.equal(first.content, 'Hello world beautiful');

  const concurrent = collab.sync_doc(users.bob, doc.id, { baseRevision: 1, ops: [{ retain: 6 }, { delete: 5 }], summary: 'removed world' });
  assert.equal(concurrent.revision, 3);
  assert.equal(concurrent.merged, true);
  assert.equal(concurrent.content, 'Hello  beautiful');

  await expect_error(() => collab.sync_doc(users.bob, doc.id, { baseRevision: 99, content: 'ahead' }), 409, 'conflict');
  const noop = collab.sync_doc(users.bob, doc.id, { baseRevision: 3, content: concurrent.content });
  assert.equal(noop.changed, false);
  assert.equal(noop.revision, 3);

  const revisions = collab.list_doc_revisions(users.carol, doc.id);
  assert.equal(revisions.length, 3);
  assert.ok(revisions.some(item => item.authorName === 'Alice Teacher'));
  assert.ok(revisions.some(item => item.authorName === 'Bob Student'));
  const detail = collab.get_doc(users.carol, doc.id);
  assert.ok(detail.contributors.length >= 2);
  assert.equal(detail.canEdit, false);

  const presence = collab.update_doc_presence(users.bob, doc.id, { cursor: 5, selectionEnd: 8, typing: true });
  assert.ok(presence.participants.some(item => item.userId === users.bob.id && item.typing === true));
  const presenceSeen = collab.get_doc_presence(users.alice, doc.id);
  assert.ok(presenceSeen.participants.some(item => item.userId === users.bob.id && item.cursor === 5));

  const groupDoc = collab.create_doc(users.alice, { title: 'Shared Group Doc', groupId: users.group, content: 'Clean start' });
  assert.equal(groupDoc.groupId, users.group);
  await expect_error(() => collab.sync_doc(users.bob, groupDoc.id, { baseRevision: 1, content: 'This is fucking unacceptable' }), 422, 'content_rejected');
  await expect_error(() => collab.create_doc(users.alice, { title: 'Bad', groupId: users.group, content: 'kill yourself' }), 422, 'content_rejected');
  collab.delete_doc(users.alice, doc.id);
  await expect_error(() => collab.get_doc(users.carol, doc.id), 404, 'not_found');
  collab.revoke_share(users.alice, viewerShare.id);
  collab.revoke_share(users.alice, editorShare.id);
});

test('collaborative knowledge graphs: shared sync, contribution attribution, moderation', async () => {
  const graph = collab.create_graph(users.alice, { title: 'Cell Biology Map', description: 'Concept graph' });
  assert.equal(graph.revision, 1);
  const editor = collab.create_share(users.alice, { resourceKind: 'graph', resourceId: graph.id, granteeType: 'user', granteeId: users.bob.id, permission: 'editor' });
  const viewer = collab.create_share(users.alice, { resourceKind: 'graph', resourceId: graph.id, granteeType: 'user', granteeId: users.carol.id, permission: 'viewer' });

  const stepOne = collab.sync_graph(users.alice, graph.id, {
    baseRevision: 1,
    ops: [{ op: 'upsert-node', nodeId: 'n_cell', label: 'Cell', description: 'Basic unit of life', x: 10, y: 20 }],
  });
  assert.equal(stepOne.revision, 2);
  assert.equal(stepOne.nodes.length, 1);

  const stepTwo = collab.sync_graph(users.bob, graph.id, {
    baseRevision: 1,
    ops: [
      { op: 'upsert-node', nodeId: 'n_nucleus', label: 'Nucleus', description: 'Stores DNA', x: 50, y: 20 },
      { op: 'upsert-edge', edgeId: 'e_has', from: 'n_cell', to: 'n_nucleus', label: 'has' },
    ],
  });
  assert.equal(stepTwo.merged, true);
  assert.equal(stepTwo.revision, 3);
  assert.equal(stepTwo.nodes.length, 2);
  assert.equal(stepTwo.edges.length, 1);
  assert.ok(stepTwo.contributors.some(item => item.displayName === 'Alice Teacher'));
  assert.ok(stepTwo.contributors.some(item => item.displayName === 'Bob Student'));
  assert.equal(stepTwo.nodes.find(node => node.id === 'n_nucleus').updatedByName, 'Bob Student');

  await expect_error(() => collab.sync_graph(users.carol, graph.id, { baseRevision: 3, ops: [{ op: 'upsert-node', label: 'Nope' }] }), 403, 'forbidden');
  await expect_error(() => collab.sync_graph(users.bob, graph.id, { baseRevision: 3, ops: [{ op: 'upsert-node', label: 'Buy now free money' }] }), 422, 'content_rejected');
  await expect_error(() => collab.sync_graph(users.bob, graph.id, { baseRevision: 3, ops: [{ op: 'upsert-edge', from: 'n_cell', to: 'missing' }] }), 400, 'bad_request');

  const removed = collab.sync_graph(users.alice, graph.id, { baseRevision: 3, ops: [{ op: 'remove-node', nodeId: 'n_nucleus' }] });
  assert.equal(removed.nodes.length, 1);
  assert.equal(removed.edges.length, 0);
  assert.equal(collab.list_graphs(users.carol).some(item => item.id === graph.id), true);
  collab.revoke_share(users.alice, editor.id);
  collab.revoke_share(users.alice, viewer.id);
});

test('shared flashcard decks: subscribe/fork and private per-learner FSRS schedules', async () => {
  const deck = collab.create_deck(users.alice, { title: 'Physics Formulas', subject: 'Physics', groupId: users.group });
  assert.equal(deck.groupId, users.group);
  const cardA = collab.add_deck_card(users.alice, deck.id, { question: 'Speed formula?', answer: 'v = d / t', tag: 'Mechanics' });
  const cardB = collab.add_deck_card(users.bob, deck.id, { question: 'Unit of force?', answer: 'Newton', tag: 'Mechanics' });
  await expect_error(() => collab.add_deck_card(users.carol, deck.id, { question: 'Bad', answer: 'fuck this' }), 422, 'content_rejected');
  await expect_error(() => collab.add_deck_card(users.carol, deck.id, { question: 'Bad', answer: 'shit answer' }), 422, 'content_rejected');

  const viewer = register('viewer1', 'Viewer One');
  await expect_error(() => collab.get_deck(viewer, deck.id), 403, 'forbidden');

  collab.subscribe_deck(users.carol, deck.id);
  collab.subscribe_deck(users.bob, deck.id);
  const scheduleBefore = collab.get_deck_schedule(users.carol, deck.id);
  assert.equal(scheduleBefore.dueCount, 2);
  assert.equal(scheduleBefore.cards.every(item => item.schedule === null), true);
  await expect_error(() => collab.review_deck_card(users.alice, deck.id, cardA.id, { rating: 'good' }), 403, 'forbidden');

  const t0 = Date.UTC(2027, 0, 1, 10);
  const reviewedCarol = collab.review_deck_card(users.carol, deck.id, cardA.id, { rating: 'again' }, t0);
  const reviewedBob = collab.review_deck_card(users.bob, deck.id, cardA.id, { rating: 'easy' }, t0);
  assert.notEqual(reviewedCarol.schedule.stability, reviewedBob.schedule.stability);
  assert.ok(reviewedBob.schedule.due > reviewedCarol.schedule.due);
  assert.equal(reviewedCarol.schedule.repsTotal, 1);
  assert.equal(reviewedCarol.schedule.lastRating, 'again');

  const carolSchedule = collab.get_deck_schedule(users.carol, deck.id, t0);
  const bobSchedule = collab.get_deck_schedule(users.bob, deck.id, t0);
  assert.equal(carolSchedule.cards.find(item => item.id === cardA.id).schedule.lastRating, 'again');
  assert.equal(bobSchedule.cards.find(item => item.id === cardA.id).schedule.lastRating, 'easy');
  assert.equal(carolSchedule.dueCount, 1);
  assert.equal(bobSchedule.cards.find(item => item.id === cardA.id).schedule.reps, 1);
  await expect_error(() => collab.review_deck_card(users.carol, deck.id, cardA.id, { rating: 'terrible' }), 400, 'bad_request');
  await expect_error(() => collab.review_deck_card(users.carol, deck.id, '00000000-0000-4000-8000-000000000000', { rating: 'good' }), 404, 'not_found');

  const forked = collab.fork_deck(users.carol, deck.id, { title: 'My Physics Copy' });
  assert.equal(forked.ownerId, users.carol.id);
  assert.equal(forked.cards.length, 2);
  assert.ok(forked.cards.every(card => card.id !== cardA.id && card.id !== cardB.id));
  assert.equal(forked.forkedFrom, deck.id);
  assert.equal(collab.get_deck_schedule(users.carol, forked.id).dueCount, 2, 'forked deck starts with fresh private schedules');

  collab.unsubscribe_deck(users.carol, deck.id);
  await expect_error(() => collab.review_deck_card(users.carol, deck.id, cardB.id, { rating: 'good' }), 403, 'forbidden');
  assert.equal(collab.get_deck_schedule(users.carol, deck.id).cards[0].schedule, null);

  const updatedCard = collab.update_deck_card(users.bob, deck.id, cardB.id, { answer: 'Newton (N)' });
  assert.equal(updatedCard.answer, 'Newton (N)');
  await expect_error(() => collab.delete_deck(users.carol, deck.id), 403, 'forbidden');
});

test('collaborative study sessions: synchronized Pomodoro timer, goals and check-ins', async () => {
  const t0 = Date.UTC(2027, 0, 2, 9);
  const session = collab.create_study_session(users.alice, {
    title: 'Physics Focus Block',
    goal: 'Finish kinematics problem set',
    focusMinutes: 25,
    breakMinutes: 5,
    longBreakMinutes: 15,
    rounds: 2,
    groupId: users.group,
  });
  assert.equal(session.state, 'idle');
  assert.equal(session.remainingMs, 25 * 60000);
  assert.equal(session.joined, true);
  assert.equal(collab.join_study_session(users.carol, session.id, t0).joined, true);
  await expect_error(() => collab.join_study_session(users.frank, session.id, t0), 403, 'forbidden');
  await expect_error(() => collab.control_study_session(users.carol, session.id, { action: 'start' }, t0), 403, 'forbidden');

  const started = collab.control_study_session(users.alice, session.id, { action: 'start' }, t0);
  assert.equal(started.state, 'running');
  assert.equal(started.phase, 'focus');
  assert.equal(started.remainingMs, 25 * 60000);

  const checkin = collab.checkin_study_session(users.carol, session.id, { note: 'Solved 4 problems', focusSeconds: 600, completed: false }, t0 + 5 * 60000);
  assert.equal(checkin.checkin.focusSeconds, 600);
  assert.equal(checkin.session.checkins.at(-1).note, 'Solved 4 problems');
  assert.equal(checkin.session.participants.find(item => item.userId === users.carol.id).progressNote, 'Solved 4 problems');

  const paused = collab.control_study_session(users.alice, session.id, { action: 'pause' }, t0 + 5 * 60000);
  assert.equal(paused.state, 'paused');
  assert.equal(paused.remainingMs, 20 * 60000);
  const resumed = collab.control_study_session(users.alice, session.id, { action: 'resume' }, t0 + 6 * 60000);
  assert.equal(resumed.state, 'running');
  assert.equal(resumed.phaseEndsAt, t0 + 26 * 60000);

  const inBreak = collab.get_study_session(users.carol, session.id, t0 + 26 * 60000);
  assert.equal(inBreak.phase, 'break');
  assert.equal(inBreak.cycle, 1);
  assert.equal(inBreak.remainingMs, 5 * 60000);

  const skipped = collab.control_study_session(users.alice, session.id, { action: 'skip' }, t0 + 26 * 60000 + 10);
  assert.equal(skipped.phase, 'focus');
  assert.ok(skipped.remainingMs > 24 * 60000 && skipped.remainingMs <= 25 * 60000);
  await expect_error(() => collab.control_study_session(users.alice, session.id, { action: 'skip', focusMinutes: 50 }, t0 + 27 * 60000), 409, 'conflict');

  const ended = collab.control_study_session(users.alice, session.id, { action: 'end' }, t0 + 28 * 60000);
  assert.equal(ended.state, 'ended');
  assert.equal(ended.remainingMs, 0);
  await expect_error(() => collab.checkin_study_session(users.frank, session.id, { note: 'gatecrash' }, t0), 403, 'forbidden');
  assert.equal(collab.list_study_sessions(users.carol).some(item => item.id === session.id), true);
  await expect_error(() => collab.create_study_session(users.alice, { title: 'Profane session', goal: 'you idiot' }), 422, 'content_rejected');
});

test('voice rooms: WebRTC signaling, mute/kick moderation and kick expiry', async () => {
  const t0 = Date.UTC(2027, 0, 3, 12);
  const room = collab.create_voice_room(users.alice, { title: 'Physics Voice Room', groupId: users.group }, t0);
  assert.equal(room.joined, true);
  collab.join_voice_room(users.bob, room.id, t0);
  collab.join_voice_room(users.carol, room.id, t0);
  await expect_error(() => collab.join_voice_room(users.frank, room.id, t0), 403, 'forbidden');

  const signal = collab.post_voice_signal(users.bob, room.id, { to: users.alice.id, type: 'offer', payload: { sdp: 'v=0-test', type: 'offer' } }, t0);
  assert.ok(signal.id > 0);
  const offers = collab.list_voice_signals(users.alice, room.id, 0, t0);
  assert.equal(offers.signals.length, 1);
  assert.equal(offers.signals[0].payload.sdp, 'v=0-test');
  assert.equal(collab.list_voice_signals(users.carol, room.id, 0, t0).signals.length, 0);
  await expect_error(() => collab.post_voice_signal(users.bob, room.id, { to: users.alice.id, type: 'offer', payload: { sdp: 'x'.repeat(20000) } }, t0), 400, 'bad_request');
  await expect_error(() => collab.post_voice_signal(users.frank, room.id, { to: users.alice.id, type: 'offer', payload: {} }, t0), 403, 'forbidden');

  const selfMute = collab.set_voice_mute(users.carol, room.id, { userId: users.carol.id, muted: true }, t0);
  assert.equal(selfMute.participant.muted, true);
  await expect_error(() => collab.set_voice_mute(users.bob, room.id, { userId: users.alice.id, muted: true }, t0), 403, 'forbidden');
  const muted = collab.set_voice_mute(users.alice, room.id, { userId: users.bob.id, muted: true }, t0);
  assert.equal(muted.participant.muted, true);
  assert.equal(muted.participant.mutedBy, users.alice.id);

  const kicked = collab.kick_voice_participant(users.alice, room.id, { userId: users.bob.id, reason: 'Hot mic', minutes: 10 }, t0);
  assert.equal(kicked.kicked, true);
  assert.ok(kicked.expiresAt > t0);
  await expect_error(() => collab.join_voice_room(users.bob, room.id, t0 + 1000), 403, 'forbidden');
  const rejoined = collab.join_voice_room(users.bob, room.id, t0 + 11 * 60000);
  assert.equal(rejoined.joined, true);
  assert.equal(rejoined.participants.some(item => item.userId === users.bob.id), true);

  await expect_error(() => collab.create_voice_room(users.alice, { title: 'fucking room', groupId: users.group }), 422, 'content_rejected');
  collab.leave_voice_room(users.carol, room.id, t0 + 12 * 60000);
  assert.equal(collab.get_voice_room(users.alice, room.id, t0 + 12 * 60000).participants.some(item => item.userId === users.carol.id), false);
});

test('multiplayer quizzes: room code, synchronized timed rounds, leaderboard and concept breakdown', async () => {
  const t0 = Date.UTC(2027, 0, 4, 15);
  const created = collab.create_quiz_room(users.alice, {
    title: 'Algebra Rapid Round',
    durationSeconds: 20,
    questions: [
      { prompt: '2x = 10, x = ?', options: ['3', '5', '7', '10'], correctIndex: 1, concept: 'Algebra', explanation: 'Divide by 2.' },
      { prompt: 'Area of a 3x4 rectangle?', options: ['7', '12', '9'], correctIndex: 1, concept: 'Geometry', explanation: 'Length times width.' },
    ],
  });
  const code = created.room.code;
  assert.equal(created.room.state, 'lobby');
  assert.equal(created.currentQuestion, null);
  assert.equal(created.review, null);

  const joined = collab.join_quiz_room(users.bob, { code, displayName: 'Bobby' }, t0);
  assert.equal(joined.players.length, 2);
  await expect_error(() => collab.start_quiz_room(users.bob, { code }, t0), 403, 'forbidden');
  await expect_error(() => collab.get_quiz_room(users.carol, code, t0), 403, 'forbidden');

  const active = collab.start_quiz_room(users.alice, { code }, t0);
  assert.equal(active.room.state, 'active');
  assert.equal(active.currentQuestion.prompt, '2x = 10, x = ?');
  assert.equal(Object.hasOwn(active.currentQuestion, 'correctIndex'), false, 'correct answer is hidden during active round');
  assert.equal(active.room.remainingMs, undefined);

  await expect_error(() => collab.answer_quiz_room(users.bob, { code, questionId: active.currentQuestion.id, choice: 9 }, t0 + 1000), 400, 'bad_request');
  const bobAnswer = collab.answer_quiz_room(users.bob, { code, questionId: active.currentQuestion.id, choice: 1 }, t0 + 2000);
  assert.equal(bobAnswer.recorded, true);
  assert.equal(Object.hasOwn(bobAnswer, 'correct'), false, 'answer response does not reveal correctness prematurely');
  await expect_error(() => collab.answer_quiz_room(users.bob, { code, questionId: active.currentQuestion.id, choice: 0 }, t0 + 3000), 409, 'conflict');
  collab.answer_quiz_room(users.alice, { code, questionId: active.currentQuestion.id, choice: 0 }, t0 + 3000);

  const midway = collab.get_quiz_room(users.bob, code, t0 + 21000);
  assert.equal(midway.room.state, 'active');
  assert.equal(midway.room.currentIndex, 1);
  assert.equal(midway.lastQuestion.correctIndex, 1);
  assert.equal(midway.lastQuestion.myAnswer.correct, true);
  assert.ok(midway.lastQuestion.myAnswer.points >= 100);
  assert.equal(midway.players.find(player => player.userId === users.bob.id).score > midway.players.find(player => player.userId === users.alice.id).score, true);

  const secondQuestionId = midway.currentQuestion.id;
  collab.answer_quiz_room(users.bob, { code, questionId: secondQuestionId, choice: 0 }, t0 + 22000);
  collab.answer_quiz_room(users.alice, { code, questionId: secondQuestionId, choice: 1 }, t0 + 23000);

  const ended = collab.get_quiz_room(users.bob, code, t0 + 42000);
  assert.equal(ended.room.state, 'ended');
  assert.equal(ended.currentQuestion, null);
  assert.equal(ended.players[0].userId, users.bob.id);
  assert.equal(ended.breakdown.concepts.length, 2);
  const algebra = ended.breakdown.concepts.find(item => item.concept === 'Algebra');
  assert.equal(algebra.attempts, 2);
  assert.equal(algebra.correct, 1);
  assert.equal(algebra.accuracy, 50);
  const aliceBreakdown = ended.breakdown.players.find(item => item.userId === users.alice.id);
  assert.deepEqual(aliceBreakdown.weakConcepts.includes('Algebra'), true);
  assert.equal(aliceBreakdown.weakConcepts.includes('Geometry'), false);
  assert.equal(ended.review.length, 2);
  await expect_error(() => collab.join_quiz_room(users.carol, { code }, t0 + 43000), 409, 'conflict');
  await expect_error(() => collab.answer_quiz_room(users.bob, { code, questionId: secondQuestionId, choice: 1 }, t0 + 43000), 409, 'conflict');
  await expect_error(() => collab.create_quiz_room(users.alice, {
    title: 'Bad quiz',
    questions: [{ prompt: 'you fucking suck', options: ['a', 'b'], correctIndex: 0 }],
  }), 422, 'content_rejected');
});

test('classrooms: roster, assignments, submissions, anonymous peer rubric review, override and analytics', async () => {
  const classroom = collab.create_classroom(users.alice, { name: 'Algebra II', subject: 'Mathematics', description: 'Spring cohort' });
  assert.equal(classroom.role, 'owner');
  assert.equal(classroom.isTeacher, true);
  assert.match(classroom.joinCode, /^[A-Z0-9]{8}$/);

  collab.add_classroom_member(users.alice, classroom.id, { username: 'bob', role: 'teacher' });
  collab.add_classroom_member(users.alice, classroom.id, { username: 'carol', role: 'viewer' });
  collab.add_classroom_member(users.alice, classroom.id, { username: 'dave', role: 'viewer' });
  await expect_error(() => collab.add_classroom_member(users.bob, classroom.id, { username: 'erin', role: 'teacher' }), 403, 'forbidden');
  const joinInvite = collab.create_invite(users.alice, { kind: 'classroom', targetId: classroom.id, role: 'viewer', maxUses: 2, expiresInMinutes: 60 });
  const joinedErin = collab.join_classroom(users.erin, { code: joinInvite.code });
  assert.equal(joinedErin.joined, true);
  assert.equal(joinedErin.classroom.role, 'viewer');
  await expect_error(() => collab.add_classroom_member(users.carol, classroom.id, { username: 'frank' }), 403, 'forbidden');
  await expect_error(() => collab.get_classroom(users.frank, classroom.id), 403, 'forbidden');
  await expect_error(() => collab.classroom_analytics(users.carol, classroom.id), 403, 'forbidden');
  await expect_error(() => collab.create_classroom(users.alice, { name: 'Bad', description: 'you fucking idiot' }), 422, 'content_rejected');

  const assignment = collab.create_assignment(users.alice, classroom.id, {
    title: 'Fractions Problem Set',
    instructions: 'Show all working.',
    concept: 'Fractions',
    dueAt: Date.UTC(2027, 1, 1),
    rubric: [
      { id: 'accuracy', label: 'Mathematical accuracy', description: 'Correct final answers', maxPoints: 10 },
      { id: 'working', label: 'Working shown', description: 'Clear steps', maxPoints: 10 },
    ],
  });
  assert.equal(assignment.status, 'draft');
  assert.equal(assignment.rubric.length, 2);
  await expect_error(() => collab.get_assignment(users.carol, assignment.id), 404, 'not_found');
  const renamedByTeacher = collab.update_assignment(users.bob, assignment.id, { title: 'Fractions Problem Set' });
  assert.equal(renamedByTeacher.title, 'Fractions Problem Set');
  collab.publish_assignment(users.alice, assignment.id);
  assert.equal(collab.list_assignments(users.carol, classroom.id).length, 1);
  await expect_error(() => collab.submit_assignment(users.bob, assignment.id, { content: 'Teacher submission' }), 403, 'forbidden');

  const carolSub = collab.submit_assignment(users.carol, assignment.id, { content: '1/2 + 1/3 = 5/6 with steps' });
  await expect_error(() => collab.submit_assignment(users.carol, assignment.id, { content: 'Second try' }), 409, 'conflict');
  await expect_error(() => collab.submit_assignment(users.dave, assignment.id, { content: 'you fucking idiot' }), 422, 'content_rejected');
  const daveSub = collab.submit_assignment(users.dave, assignment.id, { content: '1/2 + 1/3 = 2/5', attachmentUrl: 'https://example.com/work.pdf' });
  const erinSub = collab.submit_assignment(users.erin, assignment.id, { content: '1/2 + 1/3 = 5/6' });
  assert.equal(carolSub.status, 'submitted');
  assert.equal(collab.list_submissions(users.carol, assignment.id).length, 1);
  assert.equal(collab.list_submissions(users.alice, assignment.id).length, 3);
  await expect_error(() => collab.get_submission(users.erin, carolSub.id), 403, 'forbidden');
  await expect_error(() => collab.update_submission(users.dave, carolSub.id, { content: 'tamper' }), 403, 'forbidden');
  const updatedCarol = collab.update_submission(users.carol, carolSub.id, { content: '1/2 + 1/3 = 5/6 (working shown)' });
  assert.equal(updatedCarol.content, '1/2 + 1/3 = 5/6 (working shown)');

  await expect_error(() => collab.assign_peer_reviews(users.carol, assignment.id, { anonymous: true, reviewsPerSubmission: 1 }), 403, 'forbidden');
  const assigned = collab.assign_peer_reviews(users.alice, assignment.id, { anonymous: true, reviewsPerSubmission: 2 });
  assert.ok(assigned.assigned >= 3);
  assert.equal(assigned.anonymous, true);

  const carolReviews = collab.list_my_peer_reviews(users.carol);
  assert.ok(carolReviews.length >= 1);
  assert.ok(carolReviews.every(review => review.submission.author === null), 'anonymous peer review hides submission author');
  assert.ok(carolReviews.every(review => review.submissionId !== carolSub.id), 'cannot review own submission');
  const myReview = carolReviews[0];
  await expect_error(() => collab.get_peer_review(users.dave, myReview.id), 403, 'forbidden');
  await expect_error(() => collab.submit_peer_review(users.carol, myReview.id, { scores: { accuracy: 8 }, comments: 'Missing criterion' }), 400, 'bad_request');
  const submittedReview = collab.submit_peer_review(users.carol, myReview.id, {
    scores: [
      { criterionId: 'accuracy', score: 8, comment: 'Good final answer' },
      { criterionId: 'working', score: 9 },
    ],
    comments: 'Clear working and correct result.',
  });
  assert.equal(submittedReview.status, 'submitted');
  assert.equal(submittedReview.computedScore, 85);
  await expect_error(() => collab.submit_peer_review(users.carol, myReview.id, {
    scores: { accuracy: 10, working: 10 },
  }), 409, 'conflict');

  for (const peerUser of [users.dave, users.erin]) {
    const assignedToPeer = collab.list_my_peer_reviews(peerUser).filter(review => review.submissionId === carolSub.id && review.status === 'assigned');
    for (const peerReview of assignedToPeer) {
      collab.submit_peer_review(peerUser, peerReview.id, {
        scores: { accuracy: 9, working: 8 },
        comments: 'Peer feedback on fractions work',
      });
    }
  }

  const receivedForCarol = collab.list_submission_peer_reviews(users.carol, carolSub.id);
  assert.ok(receivedForCarol.reviews.length >= 1);
  assert.ok(receivedForCarol.reviews.every(review => review.reviewer === null), 'anonymous reviewer identity hidden from author');
  assert.ok(receivedForCarol.averageScore !== null);
  const teacherView = collab.list_submission_peer_reviews(users.alice, carolSub.id);
  assert.ok(teacherView.reviews.every(review => review.reviewer && review.reviewer.displayName));
  await expect_error(() => collab.list_submission_peer_reviews(users.dave, carolSub.id), 403, 'forbidden');

  const gradedCarol = collab.grade_submission(users.alice, carolSub.id, { score: 72, feedback: 'Solid work' });
  assert.equal(gradedCarol.score, 72);
  assert.equal(gradedCarol.status, 'graded');
  await expect_error(() => collab.update_submission(users.carol, carolSub.id, { content: 'edited after grade' }), 409, 'conflict');
  const overridden = collab.grade_submission(users.alice, carolSub.id, { score: 55, feedback: 'Adjusted after moderation', override: true });
  assert.equal(overridden.teacherOverride, 55);
  assert.equal(overridden.effectiveScore, 55);
  assert.equal(overridden.overriddenBy, users.alice.id);
  collab.grade_submission(users.alice, daveSub.id, { score: 30, feedback: 'Needs fraction review' });
  collab.grade_submission(users.alice, erinSub.id, { score: 90, feedback: 'Excellent' });
  await expect_error(() => collab.grade_submission(users.carol, daveSub.id, { score: 100 }), 403, 'forbidden');
  await expect_error(() => collab.grade_submission(users.alice, daveSub.id, { score: 120 }), 400, 'bad_request');

  const analytics = collab.classroom_analytics(users.alice, classroom.id);
  assert.equal(analytics.students.length, 3);
  assert.equal(analytics.cohort.completionRate, 100);
  assert.equal(analytics.cohort.averageScore, 58.33);
  const fractions = analytics.cohort.concepts.find(item => item.concept === 'Fractions');
  assert.equal(fractions.struggling, true);
  assert.equal(fractions.studentsStruggling, 2);
  assert.ok(analytics.alerts.some(alert => alert.type === 'student_struggling' && alert.studentId === users.dave.id));
  assert.ok(analytics.alerts.some(alert => alert.type === 'cohort_struggling' && alert.concept === 'Fractions'));
  assert.ok(analytics.alerts.some(alert => alert.type === 'student_struggling' && alert.studentId === users.carol.id));

  await expect_error(() => collab.assign_peer_reviews(users.carol, assignment.id, { reviewsPerSubmission: 1 }), 403, 'forbidden');
  const noRubric = collab.create_assignment(users.alice, classroom.id, { title: 'No rubric task', concept: 'Decimals' });
  collab.publish_assignment(users.alice, noRubric.id);
  await expect_error(() => collab.assign_peer_reviews(users.alice, noRubric.id, {}), 400, 'bad_request');
  await expect_error(() => collab.remove_classroom_member(users.alice, classroom.id, users.alice.id), 400, 'bad_request');
  await expect_error(() => collab.delete_classroom(users.bob, classroom.id), 403, 'forbidden');
});

test('moderated public course/resource library: publish, review queue, clone and takedown', async () => {
  const published = collab.publish_library_item(users.alice, {
    kind: 'deck',
    title: 'Calculus Flashcards',
    description: 'Limits and derivatives deck',
    subject: 'Mathematics',
    tags: ['calculus', 'flashcards'],
    payload: { cards: [{ question: 'd/dx x^2?', answer: '2x', tag: 'Derivatives' }, { question: 'Limit of 1/x as x→infinity?', answer: '0', tag: 'Limits' }] },
  });
  assert.equal(published.status, 'published');
  assert.equal(published.cloneCount, 0);

  const flagged = collab.publish_library_item(users.carol, {
    kind: 'template',
    title: 'Study Planner Template',
    description: 'Buy now and get rich quick with this template',
    subject: 'Study Skills',
    payload: { content: 'Plan weekly.' },
  });
  assert.equal(flagged.status, 'pending_review', 'flagged content is held for moderation instead of published');
  const listedBefore = collab.list_library(users.bob, { q: 'Study Planner' });
  assert.equal(listedBefore.total, 0);
  await expect_error(() => collab.clone_library_item(users.bob, flagged.id), 404, 'not_found');
  await expect_error(() => collab.publish_library_item(users.alice, {
    kind: 'template',
    title: 'Evil Template',
    description: 'please kill yourself',
    payload: {},
  }), 422, 'content_rejected');

  const queue = collab.list_moderation_queue(users.alice);
  assert.ok(queue.pendingLibrary.some(item => item.id === flagged.id));
  collab.apply_moderation_action(users.alice, { action: 'approve', targetKind: 'library_item', targetId: flagged.id, notes: 'Approved after review' });
  const reviewed = collab.get_library_item(users.bob, flagged.id);
  assert.equal(reviewed.status, 'published');

  const found = collab.list_library(users.bob, { kind: 'deck', q: 'Calculus' });
  assert.equal(found.total, 1);
  assert.equal(found.items[0].id, published.id);
  const cloned = collab.clone_library_item(users.bob, published.id);
  assert.equal(cloned.clone.kind, 'deck');
  assert.ok(cloned.clone.deckId);
  const clonedDeck = collab.get_deck(users.bob, cloned.clone.deckId);
  assert.equal(clonedDeck.ownerId, users.bob.id);
  assert.equal(clonedDeck.cards.length, 2);
  assert.equal(collab.get_library_item(users.bob, published.id).cloneCount, 1);
  assert.ok(collab.list_library_clones(users.bob).some(item => item.id === cloned.clone.id));

  const clonedTemplate = collab.clone_library_item(users.bob, flagged.id);
  assert.ok(clonedTemplate.clone.docId);
  assert.equal(collab.get_doc(users.bob, clonedTemplate.clone.docId).content, 'Plan weekly.');

  const template = collab.publish_library_item(users.alice, {
    kind: 'course',
    title: 'Linear Algebra Primer',
    description: 'Vectors, matrices and eigenvalues',
    subject: 'Mathematics',
    payload: { modules: [{ title: 'Vectors', minutes: 30 }] },
  });
  assert.equal(template.status, 'published');
  await expect_error(() => collab.delete_library_item(users.bob, template.id), 403, 'forbidden');
  const report = collab.create_report(users.bob, { targetKind: 'library_item', targetId: template.id, reason: 'copyright', details: 'Copied material' });
  assert.equal(collab.list_moderation_queue(users.alice).reports.some(item => item.id === report.id), true);
  collab.apply_moderation_action(users.alice, { action: 'quarantine', targetKind: 'library_item', targetId: template.id, reason: 'Under review' });
  assert.equal(collab.list_library(users.bob, { q: 'Linear Algebra Primer' }).total, 0);
  await expect_error(() => collab.clone_library_item(users.bob, template.id), 404, 'not_found');
  collab.apply_moderation_action(users.alice, { action: 'restore', targetKind: 'library_item', targetId: template.id });
  assert.equal(collab.list_library(users.bob, { q: 'Linear Algebra Primer' }).total, 1);
  collab.delete_library_item(users.alice, template.id);
  assert.equal(collab.list_library(users.bob, { q: 'Linear Algebra Primer' }).total, 0);
});

test('HTTP API layer: cookies, auth gating, CSRF origin checks and error envelopes', async () => {
  const call = async (method, path, { cookie, json, origin = 'http://localhost:3000', host = 'localhost:3000' } = {}) => {
    const headers = { host };
    if (origin) headers.origin = origin;
    if (cookie) headers.cookie = cookie;
    if (json !== undefined) headers['content-type'] = 'application/json';
    const req = new Request(`http://localhost:3000/api/v1/collab/${path}`, {
      method,
      headers,
      body: json === undefined ? undefined : JSON.stringify(json),
    });
    const segments = path.split('/').filter(Boolean);
    const res = await api.handle_collab(req, segments);
    const body = await res.json();
    return { status: res.status, body, setCookie: res.headers.getSetCookie ? res.headers.getSetCookie() : [] };
  };

  const unauthorizedRes = await call('GET', 'groups');
  assert.equal(unauthorizedRes.status, 401);
  assert.equal(unauthorizedRes.body.code, 'unauthorized');

  const crossSite = await call('GET', 'auth/me', { origin: 'https://evil.example' });
  assert.equal(crossSite.status, 403);

  const registered = await call('POST', 'auth/register', { json: { username: 'api_alice', password: PASSWORD, displayName: 'API Alice' } });
  assert.equal(registered.status, 201);
  assert.equal(registered.body.authenticated, undefined);
  assert.ok(registered.body.user.id);
  const authCookie = registered.setCookie.find(header => header.startsWith('pagelm.collab='));
  assert.ok(authCookie, 'sets HttpOnly collab auth cookie');
  assert.match(authCookie, /HttpOnly/);
  const cookiePair = authCookie.split(';')[0];

  const me = await call('GET', 'auth/me', { cookie: cookiePair });
  assert.equal(me.status, 200);
  assert.equal(me.body.authenticated, true);
  assert.equal(me.body.user.username, 'api_alice');

  const createdGroup = await call('POST', 'groups', { cookie: cookiePair, json: { name: 'API Study Group' } });
  assert.equal(createdGroup.status, 201);
  const groupId = createdGroup.body.group.id;

  const other = await call('POST', 'auth/register', { json: { username: 'api_bob', password: PASSWORD } });
  const otherCookie = other.setCookie.find(header => header.startsWith('pagelm.collab=')).split(';')[0];
  const forbiddenRes = await call('GET', `groups/${groupId}`, { cookie: otherCookie });
  assert.equal(forbiddenRes.status, 403);
  assert.equal(forbiddenRes.body.code, 'forbidden');

  const inviteRes = await call('POST', `groups/${groupId}/invites`, { cookie: cookiePair, json: { role: 'viewer', maxUses: 1 } });
  assert.equal(inviteRes.status, 201);
  const joinRes = await call('POST', 'groups/join', { cookie: otherCookie, json: { code: inviteRes.body.invite.code } });
  assert.equal(joinRes.status, 200);
  assert.equal(joinRes.body.group.id, groupId);

  const logout = await call('POST', 'auth/logout', { cookie: cookiePair });
  assert.equal(logout.status, 200);
  assert.ok(logout.setCookie.some(header => /^pagelm\.collab=;/.test(header)));
  const afterLogout = await call('GET', 'groups', { cookie: cookiePair });
  assert.equal(afterLogout.status, 401);
  const meAfter = await call('GET', 'auth/me', { cookie: cookiePair });
  assert.equal(meAfter.body.authenticated, false);

  const rootInfo = await call('GET', '');
  assert.equal(rootInfo.status, 200);
  assert.equal(rootInfo.body.service, 'pagelm-collab');
  const missing = await call('GET', 'does-not-exist');
  assert.equal(missing.status, 404);
});
