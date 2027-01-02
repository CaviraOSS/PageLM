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
  SubTabs,
  api,
  error_message,
  fmt_datetime,
  type CollabUser,
} from './collab-kit';

const REPORTABLE = ['group', 'doc', 'graph', 'deck', 'library_item', 'assignment', 'submission', 'user', 'study_session', 'quiz_room', 'voice_room', 'classroom'] as const;
const MODERATABLE = ['group', 'doc', 'graph', 'deck', 'library_item', 'assignment', 'submission', 'study_session', 'quiz_room', 'voice_room', 'classroom'] as const;

type Report = {
  id: string;
  reporterId: string;
  reporterName: string;
  targetKind: string;
  targetId: string;
  reason: string;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  resolution: string | null;
  resolvedBy: string | null;
  resolvedAt: number | null;
  createdAt: number;
  duplicate?: boolean;
};
type Queue = {
  reports: Report[];
  pendingLibrary: { id: string; authorId: string; authorName: string; kind: string; title: string; description: string; subject: string; status: string; createdAt: number }[];
  quarantined: { kind: string; id: string; title: string; state: string; updatedAt: number }[];
  recentActions: { id: string; actorName: string; action: string; targetKind: string; targetId: string; reason: string; notes: string; createdAt: number }[];
  counts: { openReports: number; pendingLibrary: number; quarantined: number };
};
type AuditEntry = { id: number; actorName: string; action: string; targetKind: string | null; targetId: string | null; metadata: unknown; createdAt: number };

export default function ModerationPanel({ user }: { user: CollabUser }) {
  const [subtab, setSubtab] = useState<'report' | 'queue' | 'audit'>('report');
  const [myReports, setMyReports] = useState<Report[]>([]);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [targetKind, setTargetKind] = useState<string>('library_item');
  const [targetId, setTargetId] = useState('');
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [actionForm, setActionForm] = useState({
    action: 'takedown',
    targetKind: 'group',
    targetId: '',
    reportId: '',
    userId: '',
    role: 'moderator',
    reason: '',
    notes: '',
  });

  const isMod = user.role === 'moderator' || user.role === 'admin';

  const load_my_reports = useCallback(async () => {
    try {
      const data = await api<{ reports: Report[] }>('reports');
      setMyReports(data.reports);
    } catch (err) {
      setError(error_message(err));
    }
  }, []);

  const load_queue = useCallback(async () => {
    if (!isMod) return;
    try {
      const data = await api<Queue>('moderation/queue');
      setQueue(data);
    } catch (err) {
      setError(error_message(err));
    }
  }, [isMod]);

  const load_audit = useCallback(async () => {
    if (!isMod) return;
    try {
      const data = await api<{ entries: AuditEntry[] }>('moderation/audit?limit=100');
      setAudit(data.entries);
    } catch (err) {
      setError(error_message(err));
    }
  }, [isMod]);

  useEffect(() => {
    void load_my_reports();
    void load_queue();
    void load_audit();
  }, [load_my_reports, load_queue, load_audit]);

  const run = async (action: () => Promise<void>, success?: string) => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await action();
      if (success) setNotice(success);
      await load_my_reports();
      if (isMod) {
        await load_queue();
        await load_audit();
      }
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const submit_report = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      const data = await api<{ report: Report }>('reports', { body: { targetKind, targetId: targetId.trim(), reason: reason.trim(), details: details.trim() } });
      setTargetId('');
      setReason('');
      setDetails('');
      if (data.report.duplicate) setNotice('You already have an open report for this target; it is in the queue.');
      else setNotice('Report submitted to the moderation queue.');
    });
  };

  const moderation_action = async (payload: Record<string, unknown>, success: string) => {
    await run(async () => {
      await api('moderation/actions', { body: { ...payload, notes: typeof payload.notes === 'string' ? payload.notes : '' } });
    }, success);
  };

  const submit_action_form = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const payload: Record<string, unknown> = { action: actionForm.action, reason: actionForm.reason.trim(), notes: actionForm.notes.trim() };
    if (actionForm.action === 'dismiss_report' || actionForm.action === 'resolve_report') payload.reportId = actionForm.reportId.trim();
    if (actionForm.action === 'suspend_user' || actionForm.action === 'unsuspend_user') payload.userId = actionForm.userId.trim();
    if (actionForm.action === 'set_user_role') { payload.userId = actionForm.userId.trim(); payload.role = actionForm.role; }
    if (['approve', 'restore', 'quarantine', 'takedown'].includes(actionForm.action)) { payload.targetKind = actionForm.targetKind; payload.targetId = actionForm.targetId.trim(); }
    void moderation_action(payload, `Moderation action "${actionForm.action}" recorded in the audit log.`);
  };

  const tabs: { id: 'report' | 'queue' | 'audit'; label: string }[] = [
    { id: 'report', label: 'Report & my reports' },
    ...(isMod ? [{ id: 'queue' as const, label: `Queue${queue ? ` (${queue.counts.openReports}/${queue.counts.pendingLibrary})` : ''}` }, { id: 'audit' as const, label: 'Audit log' }] : []),
  ];

  return (
    <div className="clb-col">
      {error && <Note tone="bad">{error}</Note>}
      {notice && <Note tone="good">{notice}</Note>}
      <SubTabs tabs={tabs} active={subtab} onChange={setSubtab} />
      {subtab === 'report' && (
        <div className="clb-grid clb-grid-main">
          <Card title="Report content" subtitle="Flag shared content or an account for moderator review. Reasons and details are checked for abusive markup; duplicate open reports are de-duplicated.">
            <form className="clb-col" onSubmit={submit_report}>
              <div className="clb-row">
                <Field label="Target kind">
                  <select className="clb-select" value={targetKind} disabled={busy} onChange={event => setTargetKind(event.target.value)}>
                    {REPORTABLE.map(kind => <option key={kind} value={kind}>{kind}</option>)}
                  </select>
                </Field>
                <Field label="Target ID">
                  <input className="clb-input clb-mono" value={targetId} placeholder="UUID of the resource or user" disabled={busy} onChange={event => setTargetId(event.target.value)} />
                </Field>
              </div>
              <Field label="Reason">
                <input className="clb-input" value={reason} maxLength={120} placeholder="e.g. harassment, spam, copyrighted material" disabled={busy} onChange={event => setReason(event.target.value)} />
              </Field>
              <Field label="Details (optional)">
                <textarea className="clb-textarea" style={{ minHeight: 80 }} value={details} maxLength={2000} placeholder="What should the moderator know?" disabled={busy} onChange={event => setDetails(event.target.value)} />
              </Field>
              <div className="clb-row clb-row-end">
                <Btn variant="primary" type="submit" disabled={busy || !targetId.trim() || !reason.trim()}>Submit report</Btn>
              </div>
            </form>
          </Card>
          <Card title={`My reports (${myReports.length})`}>
            {myReports.length === 0 ? <Empty title="No reports submitted"><p>Use the form to flag content for the moderation team.</p></Empty> : (
              <ul className="clb-list" style={{ maxHeight: 480 }}>
                {myReports.map(report => (
                  <li key={report.id} className="clb-item">
                    <div className="clb-item-title">
                      {report.targetKind} <CopyId value={report.targetId} />
                      <Badge tone={report.status === 'open' ? 'warn' : report.status === 'resolved' ? 'good' : 'neutral'}>{report.status}</Badge>
                    </div>
                    <div className="clb-item-meta">Reason: {report.reason} · {fmt_datetime(report.createdAt)}{report.resolution ? ` · resolution: ${report.resolution}` : ''}</div>
                    {report.details && <p style={{ margin: '5px 0 0', fontSize: 12, color: 'var(--lm-ink-soft, #b5b5b5)' }}>{report.details}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {subtab === 'queue' && isMod && (
        <div className="clb-col">
          {!queue ? <Card title="Moderation queue"><p className="clb-muted">Loading queue…</p></Card> : (
            <>
              <div className="clb-grid clb-grid-3">
                <div className="clb-stat"><b>{queue.counts.openReports}</b><span>Open reports</span></div>
                <div className="clb-stat"><b>{queue.counts.pendingLibrary}</b><span>Library held for review</span></div>
                <div className="clb-stat"><b>{queue.counts.quarantined}</b><span>Quarantined / removed</span></div>
              </div>
              <Card title="Open reports" subtitle="Dismiss or resolve individually, or use the action console to takedown/quarantine the target.">
                {queue.reports.length === 0 ? <p className="clb-muted">No open reports.</p> : (
                  <ul className="clb-list" style={{ maxHeight: 380 }}>
                    {queue.reports.map(report => (
                      <li key={report.id} className="clb-item">
                        <div className="clb-row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                          <div>
                            <div className="clb-item-title">
                              {report.targetKind} <CopyId value={report.targetId} />
                              <Badge tone="warn">open</Badge>
                            </div>
                            <div className="clb-item-meta">by {report.reporterName} · {report.reason} · {fmt_datetime(report.createdAt)}</div>
                            {report.details && <p style={{ margin: '5px 0 0', fontSize: 12, color: 'var(--lm-ink-soft, #b5b5b5)' }}>{report.details}</p>}
                          </div>
                          <div className="clb-row" style={{ gap: 5 }}>
                            <Btn size="sm" disabled={busy} onClick={() => void moderation_action({ action: 'dismiss_report', reportId: report.id, notes: 'Dismissed from queue' }, 'Report dismissed.')}>Dismiss</Btn>
                            {MODERATABLE.includes(report.targetKind as (typeof MODERATABLE)[number]) && (
                              <Btn size="sm" variant="danger" disabled={busy} onClick={() => void moderation_action({ action: 'takedown', targetKind: report.targetKind, targetId: report.targetId, reason: report.reason, notes: 'Takedown from moderation queue' }, 'Target taken down and report resolved.')}>Takedown</Btn>
                            )}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card title="Library items held for review" subtitle="Flagged submissions are stored as pending_review and never show up in discovery until approved.">
                {queue.pendingLibrary.length === 0 ? <p className="clb-muted">No pending library items.</p> : (
                  <ul className="clb-list" style={{ maxHeight: 300 }}>
                    {queue.pendingLibrary.map(item => (
                      <li key={item.id} className="clb-item">
                        <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                          <div>
                            <div className="clb-item-title">{item.title} <Badge tone="cyan">{item.kind}</Badge> <Badge tone="warn">{item.status}</Badge></div>
                            <div className="clb-item-meta">by {item.authorName} · {item.subject} · {fmt_datetime(item.createdAt)}</div>
                            {item.description && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--lm-ink-soft, #b5b5b5)' }}>{item.description}</p>}
                          </div>
                          <div className="clb-row" style={{ gap: 5 }}>
                            <Btn size="sm" variant="good" disabled={busy} onClick={() => void moderation_action({ action: 'approve', targetKind: 'library_item', targetId: item.id, notes: 'Approved after review' }, 'Library item approved and published.')}>Approve</Btn>
                            <Btn size="sm" variant="danger" disabled={busy} onClick={() => void moderation_action({ action: 'takedown', targetKind: 'library_item', targetId: item.id, reason: 'Rejected by moderator', notes: 'Rejected from queue' }, 'Library item rejected.')}>Reject</Btn>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card title="Quarantined / removed resources">
                {queue.quarantined.length === 0 ? <p className="clb-muted">No quarantined or removed resources.</p> : (
                  <ul className="clb-list" style={{ maxHeight: 260 }}>
                    {queue.quarantined.map(item => (
                      <li key={`${item.kind}-${item.id}`} className="clb-item">
                        <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                          <div>
                            <div className="clb-item-title">{item.title || item.id} <Badge tone="cyan">{item.kind}</Badge> <Badge tone="bad">{item.state}</Badge></div>
                            <div className="clb-item-meta">ID <CopyId value={item.id} /> · updated {fmt_datetime(item.updatedAt)}</div>
                          </div>
                          <Btn size="sm" variant="good" disabled={busy} onClick={() => void moderation_action({ action: 'restore', targetKind: item.kind, targetId: item.id, notes: 'Restored by moderator' }, 'Resource restored.')}>Restore</Btn>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card title="Moderation action console" subtitle="Apply takedown, quarantine, restore/approve, report resolution, suspensions or role changes. All actions are written to the audit log.">
                <form className="clb-col" onSubmit={submit_action_form}>
                  <div className="clb-row">
                    <Field label="Action">
                      <select className="clb-select" value={actionForm.action} disabled={busy} onChange={event => setActionForm(prev => ({ ...prev, action: event.target.value }))}>
                        <option value="takedown">takedown</option>
                        <option value="quarantine">quarantine</option>
                        <option value="restore">restore</option>
                        <option value="approve">approve</option>
                        <option value="dismiss_report">dismiss_report</option>
                        <option value="resolve_report">resolve_report</option>
                        <option value="suspend_user">suspend_user (admin/moderator)</option>
                        <option value="unsuspend_user">unsuspend_user</option>
                        <option value="set_user_role">set_user_role (admin only)</option>
                      </select>
                    </Field>
                    {['approve', 'restore', 'quarantine', 'takedown'].includes(actionForm.action) && (
                      <>
                        <Field label="Target kind">
                          <select className="clb-select" value={actionForm.targetKind} disabled={busy} onChange={event => setActionForm(prev => ({ ...prev, targetKind: event.target.value }))}>
                            {MODERATABLE.map(kind => <option key={kind} value={kind}>{kind}</option>)}
                          </select>
                        </Field>
                        <Field label="Target ID">
                          <input className="clb-input clb-mono" value={actionForm.targetId} placeholder="resource UUID" disabled={busy} onChange={event => setActionForm(prev => ({ ...prev, targetId: event.target.value }))} />
                        </Field>
                      </>
                    )}
                    {['dismiss_report', 'resolve_report'].includes(actionForm.action) && (
                      <Field label="Report ID">
                        <input className="clb-input clb-mono" value={actionForm.reportId} placeholder="report UUID" disabled={busy} onChange={event => setActionForm(prev => ({ ...prev, reportId: event.target.value }))} />
                      </Field>
                    )}
                    {['suspend_user', 'unsuspend_user', 'set_user_role'].includes(actionForm.action) && (
                      <Field label="User ID">
                        <input className="clb-input clb-mono" value={actionForm.userId} placeholder="user UUID" disabled={busy} onChange={event => setActionForm(prev => ({ ...prev, userId: event.target.value }))} />
                      </Field>
                    )}
                    {actionForm.action === 'set_user_role' && (
                      <Field label="Role">
                        <select className="clb-select" value={actionForm.role} disabled={busy} onChange={event => setActionForm(prev => ({ ...prev, role: event.target.value }))}>
                          <option value="user">user</option>
                          <option value="moderator">moderator</option>
                          <option value="admin">admin</option>
                        </select>
                      </Field>
                    )}
                  </div>
                  <div className="clb-row">
                    <Field label="Reason (required for takedown/suspension)">
                      <input className="clb-input" value={actionForm.reason} maxLength={300} disabled={busy} onChange={event => setActionForm(prev => ({ ...prev, reason: event.target.value }))} />
                    </Field>
                    <Field label="Notes">
                      <input className="clb-input" value={actionForm.notes} maxLength={2000} disabled={busy} onChange={event => setActionForm(prev => ({ ...prev, notes: event.target.value }))} />
                    </Field>
                  </div>
                  <div className="clb-row clb-row-end">
                    <Btn variant="primary" type="submit" disabled={busy}>Apply action</Btn>
                  </div>
                </form>
              </Card>
            </>
          )}
        </div>
      )}

      {subtab === 'audit' && isMod && (
        <Card title="Audit log" subtitle="Security and moderation events: registrations, sign-ins, shares, invites, moderation actions and library activity.">
          {audit.length === 0 ? <p className="clb-muted">No audit entries yet.</p> : (
            <ul className="clb-list" style={{ maxHeight: 620 }}>
              {audit.map(entry => (
                <li key={entry.id} className="clb-item">
                  <div className="clb-item-title">
                    <span className="clb-mono" style={{ fontSize: 11 }}>#{entry.id}</span>
                    {entry.action}
                    {entry.targetKind && <Badge tone="neutral">{entry.targetKind}</Badge>}
                    {entry.targetId && <CopyId value={entry.targetId} />}
                  </div>
                  <div className="clb-item-meta">{entry.actorName} · {fmt_datetime(entry.createdAt)}{entry.metadata ? ` · ${JSON.stringify(entry.metadata).slice(0, 180)}` : ''}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
