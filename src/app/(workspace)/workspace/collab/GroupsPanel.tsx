'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Badge,
  Btn,
  Card,
  CopyId,
  Empty,
  Field,
  Note,
  api,
  error_message,
  fmt_datetime,
  type CollabUser,
} from './collab-kit';

type Member = { userId: string; username: string; displayName: string; role: string; joinedAt: number };
type Group = {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  visibility: 'private' | 'invite';
  moderationState: string;
  role: string;
  memberCount: number;
  createdAt: number;
  updatedAt: number;
  members?: Member[];
  canManage?: boolean;
};
type Invite = {
  code: string;
  kind: string;
  role: string;
  expiresAt: number | null;
  maxUses: number;
  uses: number;
  revokedAt: number | null;
  active: boolean;
  createdAt: number;
};
type Share = {
  id: string;
  resourceKind: string;
  resourceId: string;
  title: string;
  ownerId: string;
  ownerName: string;
  granteeType: 'user' | 'group';
  granteeId: string;
  granteeName: string;
  permission: 'viewer' | 'editor';
  createdAt: number;
};

const SHARE_KINDS = ['notebook', 'source', 'artifact', 'deck', 'doc', 'graph', 'course', 'template'] as const;

export default function GroupsPanel({ user }: { user: CollabUser }) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Group | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [outgoing, setOutgoing] = useState<Share[]>([]);
  const [incoming, setIncoming] = useState<Share[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'invite'>('invite');
  const [joinCode, setJoinCode] = useState('');
  const [memberUsername, setMemberUsername] = useState('');
  const [memberRole, setMemberRole] = useState('viewer');
  const [inviteRole, setInviteRole] = useState('viewer');
  const [inviteMaxUses, setInviteMaxUses] = useState('10');
  const [inviteMinutes, setInviteMinutes] = useState('1440');
  const [shareKind, setShareKind] = useState<string>('notebook');
  const [shareResourceId, setShareResourceId] = useState('');
  const [shareGranteeType, setShareGranteeType] = useState<'user' | 'group'>('user');
  const [shareGrantee, setShareGrantee] = useState('');
  const [sharePermission, setSharePermission] = useState<'viewer' | 'editor'>('viewer');

  const load_groups = useCallback(async () => {
    try {
      const data = await api<{ groups: Group[] }>('groups');
      setGroups(data.groups);
    } catch (err) {
      setError(error_message(err));
    }
  }, []);

  const load_shares = useCallback(async () => {
    try {
      const data = await api<{ outgoing: Share[]; incoming: Share[] }>('shares');
      setOutgoing(data.outgoing);
      setIncoming(data.incoming);
    } catch (err) {
      setError(error_message(err));
    }
  }, []);

  const load_detail = useCallback(async (id: string) => {
    try {
      const data = await api<{ group: Group }>(`groups/${id}`);
      setDetail(data.group);
      if (data.group.canManage) {
        const inv = await api<{ invites: Invite[] }>(`groups/${id}/invites`);
        setInvites(inv.invites);
      } else {
        setInvites([]);
      }
    } catch (err) {
      setError(error_message(err));
    }
  }, []);

  useEffect(() => {
    void load_groups();
    void load_shares();
  }, [load_groups, load_shares]);

  useEffect(() => {
    if (!selected) {
      setDetail(null);
      return;
    }
    void load_detail(selected);
  }, [selected, load_detail]);

  const run = async (action: () => Promise<void>, success?: string) => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await action();
      if (success) setNotice(success);
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const create_group = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      const data = await api<{ group: Group }>('groups', { body: { name: name.trim(), description: description.trim(), visibility } });
      setName('');
      setDescription('');
      await load_groups();
      setSelected(data.group.id);
    }, 'Study group created.');
  };

  const join_group = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      const data = await api<{ kind: string; targetId: string; group?: Group }>('groups/join', { body: { code: joinCode.trim() } });
      setJoinCode('');
      await load_groups();
      if (data.kind === 'group' && data.targetId) setSelected(data.targetId);
      await load_shares();
    }, 'Joined using invite code.');
  };

  const add_member = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    void run(async () => {
      await api(`groups/${selected}/members`, { body: { username: memberUsername.trim(), role: memberRole } });
      setMemberUsername('');
      await load_detail(selected);
      await load_groups();
    }, 'Member added or role updated.');
  };

  const remove_member = (memberId: string) => {
    if (!selected) return;
    void run(async () => {
      await api(`groups/${selected}/members/${memberId}`, { method: 'DELETE' });
      await load_detail(selected);
      await load_groups();
    }, 'Member removed.');
  };

  const change_role = (memberId: string, role: string) => {
    if (!selected) return;
    void run(async () => {
      await api(`groups/${selected}/members/${memberId}`, { method: 'PATCH', body: { role } });
      await load_detail(selected);
    }, 'Role updated.');
  };

  const create_invite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    void run(async () => {
      const data = await api<{ invite: Invite }>(`groups/${selected}/invites`, {
        body: { role: inviteRole, maxUses: Number(inviteMaxUses), expiresInMinutes: Number(inviteMinutes) },
      });
      setNotice(`Invite ${data.invite.code} created. Share it before it expires.`);
      await load_detail(selected);
    });
  };

  const revoke_invite = (code: string) => {
    void run(async () => {
      await api(`invites/${code}`, { method: 'DELETE' });
      if (selected) await load_detail(selected);
    }, 'Invite revoked.');
  };

  const create_share = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      const granteeId = shareGranteeType === 'group' ? shareGrantee : shareGrantee.trim();
      await api('shares', {
        body: {
          resourceKind: shareKind,
          resourceId: shareResourceId.trim(),
          granteeType: shareGranteeType,
          granteeId,
          permission: sharePermission,
        },
      });
      setShareResourceId('');
      await load_shares();
    }, 'Share saved.');
  };

  const revoke_share = (id: string) => {
    void run(async () => {
      await api(`shares/${id}`, { method: 'DELETE' });
      await load_shares();
    }, 'Share revoked.');
  };

  return (
    <div className="clb-col">
      {error && <Note tone="bad">{error}</Note>}
      {notice && <Note tone="good">{notice}</Note>}
      <div className="clb-grid clb-grid-main">
        <div className="clb-col">
          <Card title="Private study groups" subtitle="Create a group, manage roles, and hand out expiring or revocable invite codes. Viewer and editor permissions are enforced server-side.">
            <ul className="clb-list" style={{ maxHeight: 250 }}>
              {groups.length === 0 && <li><Empty title="No groups yet"><p>Create your first private study group below.</p></Empty></li>}
              {groups.map(group => (
                <li key={group.id}>
                  <button type="button" className="clb-item clb-click" data-active={selected === group.id} onClick={() => setSelected(group.id)}>
                    <div className="clb-item-title">
                      {group.name}
                      <Badge tone={group.role === 'owner' ? 'accent' : group.role === 'moderator' ? 'cyan' : 'neutral'}>{group.role}</Badge>
                      {group.moderationState !== 'approved' && <Badge tone="warn">{group.moderationState}</Badge>}
                    </div>
                    <div className="clb-item-meta">
                      {group.memberCount} member{group.memberCount === 1 ? '' : 's'} · {group.visibility === 'invite' ? 'Invite-ready' : 'Private'} · updated {fmt_datetime(group.updatedAt)}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
            <hr className="clb-divider" />
            <form className="clb-col" onSubmit={create_group}>
              <Field label="New group name">
                <input className="clb-input" value={name} maxLength={80} placeholder="e.g. Organic Chemistry Study Circle" disabled={busy} onChange={event => setName(event.target.value)} />
              </Field>
              <Field label="Description">
                <textarea className="clb-textarea" style={{ minHeight: 64 }} value={description} maxLength={1200} placeholder="What will this group study?" disabled={busy} onChange={event => setDescription(event.target.value)} />
              </Field>
              <div className="clb-row" style={{ alignItems: 'flex-end' }}>
                <Field label="Visibility">
                  <select className="clb-select" value={visibility} disabled={busy} onChange={event => setVisibility(event.target.value === 'private' ? 'private' : 'invite')}>
                    <option value="invite">Invite-ready</option>
                    <option value="private">Private</option>
                  </select>
                </Field>
                <Btn variant="primary" type="submit" disabled={busy || name.trim().length < 2}>Create group</Btn>
              </div>
            </form>
            <hr className="clb-divider" />
            <form className="clb-row" onSubmit={join_group} style={{ alignItems: 'flex-end' }}>
              <Field label="Join with invite code">
                <input className="clb-input clb-mono" value={joinCode} maxLength={32} placeholder="ABC123DEF4" disabled={busy} onChange={event => setJoinCode(event.target.value.toUpperCase())} />
              </Field>
              <Btn type="submit" disabled={busy || !joinCode.trim()}>Join</Btn>
            </form>
          </Card>

          <Card title="Share a resource" subtitle="Share owned notebooks, sources, artifacts, collaborative docs, graphs, decks or published library items with a user or group. Content is re-checked by the moderation pipeline before sharing.">
            <form className="clb-col" onSubmit={create_share}>
              <div className="clb-row">
                <Field label="Resource kind">
                  <select className="clb-select" value={shareKind} disabled={busy} onChange={event => setShareKind(event.target.value)}>
                    {SHARE_KINDS.map(kind => <option key={kind} value={kind}>{kind}</option>)}
                  </select>
                </Field>
                <Field label="Resource ID">
                  <input className="clb-input clb-mono" value={shareResourceId} placeholder="Paste resource UUID" disabled={busy} onChange={event => setShareResourceId(event.target.value)} />
                </Field>
              </div>
              <div className="clb-row">
                <Field label="Share with">
                  <select className="clb-select" value={shareGranteeType} disabled={busy} onChange={event => { setShareGranteeType(event.target.value === 'group' ? 'group' : 'user'); setShareGrantee(''); }}>
                    <option value="user">User</option>
                    <option value="group">Group</option>
                  </select>
                </Field>
                <Field label={shareGranteeType === 'group' ? 'Group' : 'Username or user ID'}>
                  {shareGranteeType === 'group' ? (
                    <select className="clb-select" value={shareGrantee} disabled={busy || !groups.length} onChange={event => setShareGrantee(event.target.value)}>
                      <option value="">Select a group…</option>
                      {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
                    </select>
                  ) : (
                    <input className="clb-input" value={shareGrantee} placeholder="username or UUID" disabled={busy} onChange={event => setShareGrantee(event.target.value)} />
                  )}
                </Field>
                <Field label="Permission">
                  <select className="clb-select" value={sharePermission} disabled={busy} onChange={event => setSharePermission(event.target.value === 'editor' ? 'editor' : 'viewer')}>
                    <option value="viewer">Viewer</option>
                    <option value="editor">Editor</option>
                  </select>
                </Field>
              </div>
              <div className="clb-row clb-row-end">
                <Btn variant="primary" type="submit" disabled={busy || !shareResourceId.trim() || !shareGrantee.trim()}>Save share</Btn>
              </div>
            </form>
          </Card>
        </div>

        <div className="clb-col">
          {detail ? (
            <>
              <Card
                title={detail.name}
                subtitle={detail.description || 'No description provided.'}
                actions={<>
                  <Badge tone="accent">{detail.role}</Badge>
                  <Badge tone={detail.moderationState === 'approved' ? 'good' : 'warn'}>{detail.moderationState}</Badge>
                </>}
              >
                <p className="clb-muted">Group ID <CopyId value={detail.id} /> · {detail.memberCount} member{detail.memberCount === 1 ? '' : 's'}</p>
                <hr className="clb-divider" />
                <div className="clb-col">
                  <span className="clb-label">Members</span>
                  <ul className="clb-list" style={{ maxHeight: 240 }}>
                    {(detail.members ?? []).map(member => (
                      <li key={member.userId} className="clb-item">
                        <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                          <div className="clb-row" style={{ gap: 7 }}>
                            <span className="clb-item-title">{member.displayName}</span>
                            <span className="clb-muted">@{member.username}</span>
                            <Badge tone={member.role === 'owner' ? 'accent' : member.role === 'moderator' ? 'cyan' : 'neutral'}>{member.role}</Badge>
                          </div>
                          {detail.canManage && member.role !== 'owner' && (
                            <div className="clb-row" style={{ gap: 5 }}>
                              <select className="clb-select clb-btn-sm" style={{ width: 'auto', minHeight: 28, padding: '4px 26px 4px 8px', fontSize: 11 }} value={member.role} disabled={busy} onChange={event => change_role(member.userId, event.target.value)}>
                                {['viewer', 'editor', 'moderator'].map(role => <option key={role} value={role}>{role}</option>)}
                              </select>
                              <Btn size="sm" variant="danger" disabled={busy} onClick={() => remove_member(member.userId)}>Remove</Btn>
                            </div>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                  {detail.canManage && (
                    <>
                      <hr className="clb-divider" />
                      <form className="clb-row" onSubmit={add_member} style={{ alignItems: 'flex-end' }}>
                        <Field label="Add by username">
                          <input className="clb-input" value={memberUsername} placeholder="username" disabled={busy} onChange={event => setMemberUsername(event.target.value)} />
                        </Field>
                        <Field label="Role">
                          <select className="clb-select" value={memberRole} disabled={busy} onChange={event => setMemberRole(event.target.value)}>
                            <option value="viewer">Viewer</option>
                            <option value="editor">Editor</option>
                            {detail.role === 'owner' && <option value="moderator">Moderator</option>}
                          </select>
                        </Field>
                        <Btn type="submit" disabled={busy || !memberUsername.trim()}>Add / update</Btn>
                      </form>
                    </>
                  )}
                </div>
              </Card>

              {detail.canManage && (
                <Card title="Invite codes" subtitle="Codes carry a role, usage limit and expiry. Revocation takes effect immediately.">
                  <form className="clb-row" onSubmit={create_invite} style={{ alignItems: 'flex-end' }}>
                    <Field label="Role">
                      <select className="clb-select" value={inviteRole} disabled={busy} onChange={event => setInviteRole(event.target.value)}>
                        <option value="viewer">Viewer</option>
                        <option value="editor">Editor</option>
                        {detail.role === 'owner' && <option value="moderator">Moderator</option>}
                      </select>
                    </Field>
                    <Field label="Max uses">
                      <input className="clb-input" type="number" min={1} max={1000} value={inviteMaxUses} disabled={busy} onChange={event => setInviteMaxUses(event.target.value)} />
                    </Field>
                    <Field label="Expires (min)">
                      <input className="clb-input" type="number" min={1} max={43200} value={inviteMinutes} disabled={busy} onChange={event => setInviteMinutes(event.target.value)} />
                    </Field>
                    <Btn variant="primary" type="submit" disabled={busy}>Create invite</Btn>
                  </form>
                  <hr className="clb-divider" />
                  <ul className="clb-list" style={{ maxHeight: 200 }}>
                    {invites.length === 0 && <li><p className="clb-muted">No invite codes yet.</p></li>}
                    {invites.map(invite => (
                      <li key={invite.code} className="clb-item">
                        <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                          <div className="clb-row">
                            <span className="clb-mono" style={{ fontSize: 13, fontWeight: 700, letterSpacing: '.08em' }}>{invite.code}</span>
                            <Badge tone={invite.active ? 'good' : 'bad'}>{invite.revokedAt ? 'revoked' : invite.active ? 'active' : 'expired'}</Badge>
                            <span className="clb-muted">role {invite.role} · {invite.uses}/{invite.maxUses} uses · expires {fmt_datetime(invite.expiresAt)}</span>
                          </div>
                          {invite.active && <Btn size="sm" variant="danger" disabled={busy} onClick={() => revoke_invite(invite.code)}>Revoke</Btn>}
                        </div>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          ) : (
            <Card title="Group details">
              <Empty title="Select or create a group"><p>Pick a study group to manage members, invites and shared resources.</p></Empty>
            </Card>
          )}

          <Card title="Shares" subtitle="Outgoing grants you control and resources shared with you or your groups.">
            <div className="clb-col">
              <span className="clb-label">Shared with me</span>
              {incoming.length === 0 ? <p className="clb-muted">Nothing has been shared with you yet.</p> : (
                <ul className="clb-list" style={{ maxHeight: 180 }}>
                  {incoming.map(share => (
                    <li key={share.id} className="clb-item">
                      <div className="clb-item-title">
                        {share.title || share.resourceKind}
                        <Badge tone="cyan">{share.resourceKind}</Badge>
                        <Badge tone={share.permission === 'editor' ? 'accent' : 'neutral'}>{share.permission}</Badge>
                      </div>
                      <div className="clb-item-meta">from {share.ownerName} · resource <CopyId value={share.resourceId} /></div>
                    </li>
                  ))}
                </ul>
              )}
              <hr className="clb-divider" />
              <span className="clb-label">Outgoing shares</span>
              {outgoing.length === 0 ? <p className="clb-muted">You have not shared anything yet.</p> : (
                <ul className="clb-list" style={{ maxHeight: 200 }}>
                  {outgoing.map(share => (
                    <li key={share.id} className="clb-item">
                      <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                        <div>
                          <div className="clb-item-title">
                            {share.title || share.resourceKind}
                            <Badge tone="cyan">{share.resourceKind}</Badge>
                            <Badge tone={share.permission === 'editor' ? 'accent' : 'neutral'}>{share.permission}</Badge>
                          </div>
                          <div className="clb-item-meta">
                            {share.granteeType} · {share.granteeName} · <CopyId value={share.resourceId} />
                          </div>
                        </div>
                        <Btn size="sm" variant="danger" disabled={busy} onClick={() => revoke_share(share.id)}>Revoke</Btn>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
