'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Avatar,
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
  usePoll,
  type CollabUser,
  type GroupOption,
} from './collab-kit';

type DocSummary = {
  id: string;
  ownerId: string;
  groupId: string | null;
  title: string;
  content?: string;
  revision: number;
  moderationState: string;
  updatedAt: number;
  createdAt: number;
  myRole: string | null;
  canEdit: boolean;
  preview?: string;
  contributorCount?: number;
};
type Presence = { userId: string; displayName: string; cursor: number; selectionEnd: number | null; typing: boolean; updatedAt: number; isSelf?: boolean };
type Contributor = { userId: string | null; displayName: string; revisions: number; lastAt: number };
type DocDetail = DocSummary & {
  content: string;
  myRole: string | null;
  canEdit: boolean;
  canManage: boolean;
  presence: Presence[];
  contributors: Contributor[];
  revisionCount: number;
  serverNow: number;
};
type Revision = { revision: number; authorId: string | null; authorName: string; summary: string; content: string; createdAt: number };
type SyncResult = { sync: { docId: string; revision: number; content: string; changed: boolean; merged: boolean; updatedAt: number } };

export default function DocsPanel({ user }: { user: CollabUser }) {
  const [docs, setDocs] = useState<DocSummary[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<DocDetail | null>(null);
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [revision, setRevision] = useState(1);
  const [dirty, setDirty] = useState(false);
  const [remoteRevision, setRemoteRevision] = useState<number | null>(null);
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newGroup, setNewGroup] = useState('');
  const [newContent, setNewContent] = useState('');
  const dirtyRef = useRef(false);
  const revisionRef = useRef(1);
  const presenceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cursorRef = useRef({ cursor: 0, selectionEnd: 0 as number | null });

  dirtyRef.current = dirty;
  revisionRef.current = revision;

  const load_list = useCallback(async () => {
    try {
      const data = await api<{ docs: DocSummary[] }>('docs');
      setDocs(data.docs);
    } catch (err) {
      setError(error_message(err));
    }
  }, []);

  const load_revisions = useCallback(async (id: string) => {
    try {
      const data = await api<{ revisions: Revision[] }>(`docs/${id}/revisions?limit=20`);
      setRevisions(data.revisions);
    } catch {
      setRevisions([]);
    }
  }, []);

  const open_doc = useCallback(async (id: string) => {
    setError('');
    setNotice('');
    try {
      const data = await api<{ doc: DocDetail }>(`docs/${id}`);
      setDetail(data.doc);
      setTitle(data.doc.title);
      setContent(data.doc.content);
      setRevision(data.doc.revision);
      setDirty(false);
      setRemoteRevision(null);
      setSummary('');
      await load_revisions(id);
    } catch (err) {
      setError(error_message(err));
    }
  }, [load_revisions]);

  useEffect(() => {
    void load_list();
    void (async () => {
      try {
        const data = await api<{ groups: GroupOption[] }>('groups');
        setGroups(data.groups);
      } catch {
        setGroups([]);
      }
    })();
  }, [load_list]);

  useEffect(() => {
    if (selected) {
      void open_doc(selected);
    } else {
      setDetail(null);
      setRevisions([]);
    }
  }, [selected, open_doc]);

  useEffect(() => () => {
    if (presenceTimer.current) clearTimeout(presenceTimer.current);
  }, []);

  const refresh_detail = useCallback(async () => {
    if (!selected) return;
    try {
      const data = await api<{ doc: DocDetail }>(`docs/${selected}`);
      const remote = data.doc;
      setDetail(remote);
      if (!dirtyRef.current) {
        if (remote.revision !== revisionRef.current || remote.content !== content) {
          setContent(remote.content);
          setRevision(remote.revision);
          void load_revisions(selected);
        }
      } else if (remote.revision !== revisionRef.current) {
        setRemoteRevision(remote.revision);
      }
    } catch (err) {
      setError(error_message(err));
    }
  }, [selected, content, load_revisions]);

  usePoll(refresh_detail, 2200, Boolean(selected && detail));

  const schedule_presence = (cursor: number, selectionEnd: number | null, typing: boolean) => {
    cursorRef.current = { cursor, selectionEnd };
    if (!selected) return;
    if (presenceTimer.current) clearTimeout(presenceTimer.current);
    presenceTimer.current = setTimeout(() => {
      void api(`docs/${selected}/presence`, { body: { cursor, selectionEnd, typing } })
        .then(() => undefined)
        .catch(() => undefined);
    }, 450);
  };

  const create_doc = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    void (async () => {
      try {
        const data = await api<{ doc: DocDetail }>('docs', {
          body: { title: newTitle.trim(), content: newContent, ...(newGroup ? { groupId: newGroup } : {}) },
        });
        setNewTitle('');
        setNewContent('');
        await load_list();
        setSelected(data.doc.id);
      } catch (err) {
        setError(error_message(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  const save_doc = async () => {
    if (!detail || !selected) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const data = await api<SyncResult>(`docs/${selected}/sync`, {
        body: { baseRevision: revision, content, ...(summary.trim() ? { summary: summary.trim() } : {}) },
      });
      setContent(data.sync.content);
      setRevision(data.sync.revision);
      revisionRef.current = data.sync.revision;
      dirtyRef.current = false;
      setDirty(false);
      setRemoteRevision(null);
      setSummary('');
      setNotice(
        !data.sync.changed
          ? 'No changes to save.'
          : data.sync.merged
            ? `Saved with operational-transform conflict merge at revision ${data.sync.revision}.`
            : `Saved revision ${data.sync.revision}.`,
      );
      await refresh_detail();
      await load_revisions(selected);
      await load_list();
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const save_title = async () => {
    if (!selected || !title.trim()) return;
    setError('');
    setBusy(true);
    try {
      const data = await api<{ doc: DocDetail }>(`docs/${selected}`, { method: 'PATCH', body: { title: title.trim() } });
      setDetail(data.doc);
      setTitle(data.doc.title);
      setNotice('Title updated.');
      await load_list();
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const delete_doc = async () => {
    if (!selected) return;
    setError('');
    setBusy(true);
    try {
      await api(`docs/${selected}`, { method: 'DELETE' });
      setSelected(null);
      setDetail(null);
      setRevisions([]);
      await load_list();
      setNotice('Document deleted.');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="clb-col">
      {error && <Note tone="bad">{error}</Note>}
      {notice && <Note tone="good">{notice}</Note>}
      <div className="clb-grid clb-grid-main">
        <div className="clb-col">
          <Card title="Collaborative documents" subtitle="Revision-locked operational-transform editing with live presence cursors and author attribution. Shared/group documents pass moderation before changes are stored.">
            <ul className="clb-list" style={{ maxHeight: 280 }}>
              {docs.length === 0 && <li><Empty title="No documents yet"><p>Create a shared note for your group or study partner.</p></Empty></li>}
              {docs.map(doc => (
                <li key={doc.id}>
                  <button type="button" className="clb-item clb-click" data-active={selected === doc.id} onClick={() => setSelected(doc.id)}>
                    <div className="clb-item-title">
                      {doc.title}
                      <Badge tone="cyan">rev {doc.revision}</Badge>
                      {doc.groupId && <Badge tone="accent">group</Badge>}
                      {doc.myRole && <Badge>{doc.myRole}</Badge>}
                      {doc.moderationState !== 'approved' && <Badge tone="warn">{doc.moderationState}</Badge>}
                    </div>
                    <div className="clb-item-meta">{doc.preview || 'Empty document'} · updated {fmt_datetime(doc.updatedAt)}</div>
                  </button>
                </li>
              ))}
            </ul>
            <hr className="clb-divider" />
            <form className="clb-col" onSubmit={create_doc}>
              <div className="clb-row">
                <Field label="New document title">
                  <input className="clb-input" value={newTitle} maxLength={160} placeholder="e.g. Optics formula sheet" disabled={busy} onChange={event => setNewTitle(event.target.value)} />
                </Field>
                <Field label="Study group (optional)">
                  <select className="clb-select" value={newGroup} disabled={busy} onChange={event => setNewGroup(event.target.value)}>
                    <option value="">Personal document</option>
                    {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Starting content (optional)">
                <textarea className="clb-textarea" style={{ minHeight: 64 }} value={newContent} maxLength={20000} placeholder="Write the first draft or leave blank." disabled={busy} onChange={event => setNewContent(event.target.value)} />
              </Field>
              <div className="clb-row clb-row-end">
                <Btn variant="primary" type="submit" disabled={busy || !newTitle.trim()}>Create document</Btn>
              </div>
            </form>
          </Card>
        </div>

        <div className="clb-col">
          {detail ? (
            <>
              <Card
                title={detail.title}
                subtitle={`Revision ${detail.revision} · your role: ${detail.myRole ?? 'viewer'} · ID ${''}`}
                actions={<>
                  <CopyId value={detail.id} />
                  {detail.canEdit && <Badge tone="accent">can edit</Badge>}
                  {detail.canManage && <Btn size="sm" variant="danger" disabled={busy} onClick={() => void delete_doc()}>Delete</Btn>}
                </>}
              >
                <div className="clb-col">
                  {detail.canEdit && (
                    <div className="clb-row" style={{ alignItems: 'flex-end' }}>
                      <Field label="Document title">
                        <input className="clb-input" value={title} maxLength={160} disabled={busy} onChange={event => setTitle(event.target.value)} />
                      </Field>
                      <Btn size="sm" disabled={busy || title === detail.title || !title.trim()} onClick={() => void save_title()}>Rename</Btn>
                    </div>
                  )}
                  {remoteRevision !== null && (
                    <Note tone="warn">
                      Someone saved revision {remoteRevision} while you have unsaved edits. Press Save and the server will merge both edit streams with operational transform.
                    </Note>
                  )}
                  <textarea
                    className="clb-textarea clb-editor"
                    value={content}
                    readOnly={!detail.canEdit}
                    spellCheck={false}
                    onChange={event => {
                      if (!detail.canEdit) return;
                      setContent(event.target.value);
                      dirtyRef.current = true;
                      setDirty(true);
                      schedule_presence(event.target.selectionStart ?? 0, event.target.selectionEnd ?? null, true);
                    }}
                    onSelect={event => {
                      const target = event.currentTarget;
                      schedule_presence(target.selectionStart ?? 0, target.selectionEnd ?? null, false);
                    }}
                    onBlur={() => schedule_presence(cursorRef.current.cursor, cursorRef.current.selectionEnd, false)}
                    onKeyUp={event => {
                      const target = event.currentTarget;
                      schedule_presence(target.selectionStart ?? 0, target.selectionEnd ?? null, false);
                    }}
                  />
                  {detail.canEdit && (
                    <div className="clb-row" style={{ alignItems: 'flex-end' }}>
                      <Field label="Revision summary (optional)">
                        <input className="clb-input" value={summary} maxLength={200} placeholder="What changed?" disabled={busy} onChange={event => setSummary(event.target.value)} />
                      </Field>
                      <Btn variant="primary" disabled={busy || !dirty} onClick={() => void save_doc()}>
                        {busy ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}
                      </Btn>
                    </div>
                  )}
                  <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                    <span className="clb-muted">{content.length.toLocaleString()} characters · {detail.revisionCount} revisions · {detail.contributors.length} contributor{detail.contributors.length === 1 ? '' : 's'}</span>
                    <span className="clb-row" style={{ gap: 5 }}>
                      {detail.presence.filter(item => !item.isSelf).map(item => (
                        <span key={item.userId} className="clb-chip">
                          <Avatar name={item.displayName} /> {item.displayName} · {item.typing ? 'typing' : `cursor ${item.cursor}`}
                        </span>
                      ))}
                      {detail.presence.filter(item => !item.isSelf).length === 0 && <span className="clb-hint">No other active editors right now</span>}
                    </span>
                  </div>
                </div>
              </Card>

              <Card title="Revision history" subtitle="Every accepted operation is stored with author attribution and a point-in-time snapshot.">
                {revisions.length === 0 ? <p className="clb-muted">No revisions loaded.</p> : (
                  <div className="clb-col">
                    {revisions.map(item => (
                      <details key={item.revision} className="clb-item">
                        <summary style={{ cursor: 'pointer', fontSize: 12 }} className="clb-item-title">
                          <span className="clb-mono">r{item.revision}</span>
                          <Badge tone="neutral">{item.authorName}</Badge>
                          <span className="clb-muted">{item.summary || 'edit'} · {fmt_datetime(item.createdAt)}</span>
                        </summary>
                        <pre className="clb-pre" style={{ marginTop: 8 }}>{item.content.slice(0, 4000)}{item.content.length > 4000 ? '\n…' : ''}</pre>
                      </details>
                    ))}
                  </div>
                )}
              </Card>

              <Card title="Contributors">
                <div className="clb-row">
                  {detail.contributors.map(item => (
                    <span key={`${item.userId ?? 'unknown'}-${item.displayName}`} className="clb-chip">
                      <Avatar name={item.displayName} /> {item.displayName} · {item.revisions} rev{item.revisions === 1 ? '' : 's'}
                    </span>
                  ))}
                  {detail.contributors.length === 0 && <span className="clb-muted">No contributions recorded.</span>}
                </div>
              </Card>
            </>
          ) : (
            <Card title="Document editor">
              <Empty title="Select or create a document"><p>Open a shared note to edit collaboratively with OT merge and live presence.</p></Empty>
            </Card>
          )}
        </div>
      </div>
      <span className="clb-muted" style={{ display: 'none' }}>{user.id}</span>
    </div>
  );
}
