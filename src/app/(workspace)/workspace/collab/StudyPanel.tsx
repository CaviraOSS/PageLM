'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Avatar,
  Badge,
  Btn,
  Card,
  CopyId,
  Empty,
  Field,
  Note,
  Progress,
  api,
  error_message,
  fmt_datetime,
  fmt_duration,
  usePoll,
  type CollabUser,
  type GroupOption,
} from './collab-kit';

type SessionSummary = {
  id: string;
  ownerId: string;
  groupId: string | null;
  title: string;
  goal: string;
  focusMinutes: number;
  breakMinutes: number;
  longBreakMinutes: number;
  rounds: number;
  state: 'idle' | 'running' | 'paused' | 'ended';
  phase: 'focus' | 'break' | 'long_break';
  cycle: number;
  moderationState: string;
  remainingMs: number;
  phaseEndsAt: number | null;
  participantCount: number;
  createdAt: number;
  updatedAt: number;
};
type Participant = {
  userId: string;
  displayName: string;
  joinedAt: number;
  focusSeconds: number;
  goal: string;
  progressNote: string;
  checkinAt: number | null;
  completed: boolean;
  isOwner: boolean;
};
type Checkin = { id: number; userId: string; displayName: string; goal: string; note: string; focusSeconds: number; completed: boolean; createdAt: number };
type SessionDetail = SessionSummary & {
  phaseStartedAt: number | null;
  pausedRemainingMs: number | null;
  myRole: 'owner' | 'controller' | 'participant' | 'viewer';
  canControl: boolean;
  joined: boolean;
  participants: Participant[];
  checkins: Checkin[];
  serverNow: number;
};

const PHASE_LABEL: Record<string, string> = { focus: 'Focus', break: 'Short break', long_break: 'Long break' };
const STATE_TONE: Record<string, 'good' | 'warn' | 'accent' | 'neutral'> = { running: 'good', paused: 'warn', idle: 'accent', ended: 'neutral' };

export default function StudyPanel({ user }: { user: CollabUser }) {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [fetchedAt, setFetchedAt] = useState(Date.now());
  const [nowMs, setNowMs] = useState(Date.now());
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [focusMinutes, setFocusMinutes] = useState('25');
  const [breakMinutes, setBreakMinutes] = useState('5');
  const [longBreakMinutes, setLongBreakMinutes] = useState('15');
  const [rounds, setRounds] = useState('4');
  const [groupId, setGroupId] = useState('');
  const [note, setNote] = useState('');
  const [checkGoal, setCheckGoal] = useState('');
  const [focusSeconds, setFocusSeconds] = useState('');
  const [completed, setCompleted] = useState(false);

  const apply_detail = useCallback((next: SessionDetail) => {
    setDetail(next);
    setFetchedAt(Date.now());
  }, []);

  const load_list = useCallback(async () => {
    try {
      const data = await api<{ sessions: SessionSummary[] }>('study-sessions');
      setSessions(data.sessions);
    } catch (err) {
      setError(error_message(err));
    }
  }, []);

  const load_detail = useCallback(async (id: string, quiet = false) => {
    try {
      const data = await api<{ session: SessionDetail }>(`study-sessions/${id}`);
      apply_detail(data.session);
      if (!quiet) setNotice('');
    } catch (err) {
      if (!quiet) setError(error_message(err));
    }
  }, [apply_detail]);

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
      void load_detail(selected);
    } else {
      setDetail(null);
    }
  }, [selected, load_detail]);

  useEffect(() => {
    if (!detail) return;
    const timer = setInterval(() => setNowMs(Date.now()), 400);
    return () => clearInterval(timer);
  }, [detail]);

  usePoll(() => {
    if (selected && detail) void load_detail(selected, true);
  }, 2200, Boolean(selected && detail));

  const create_session = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    void (async () => {
      try {
        const data = await api<{ session: SessionDetail }>('study-sessions', {
          body: {
            title: title.trim(),
            goal: goal.trim(),
            focusMinutes: Number(focusMinutes),
            breakMinutes: Number(breakMinutes),
            longBreakMinutes: Number(longBreakMinutes),
            rounds: Number(rounds),
            ...(groupId ? { groupId } : {}),
          },
        });
        setTitle('');
        setGoal('');
        await load_list();
        setSelected(data.session.id);
      } catch (err) {
        setError(error_message(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  const join = async () => {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      const data = await api<{ session: SessionDetail }>(`study-sessions/${selected}/join`, { body: {} });
      apply_detail(data.session);
      setNotice('Joined the synchronized focus session.');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      await api(`study-sessions/${selected}/leave`, { body: {} });
      await load_detail(selected);
      await load_list();
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const control = async (action: string, extra: Record<string, unknown> = {}) => {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      const data = await api<{ session: SessionDetail }>(`study-sessions/${selected}/control`, { body: { action, ...extra } });
      apply_detail(data.session);
      await load_list();
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const checkin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      const body: Record<string, unknown> = {
        note: note.trim(),
        completed,
        ...(checkGoal.trim() ? { goal: checkGoal.trim() } : {}),
        ...(focusSeconds.trim() !== '' ? { focusSeconds: Number(focusSeconds) } : {}),
      };
      const data = await api<{ checkin: Checkin; session: SessionDetail }>(`study-sessions/${selected}/checkin`, { body });
      apply_detail(data.session);
      setNote('');
      setFocusSeconds('');
      setCompleted(false);
      setNotice('Progress check-in recorded.');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const delete_session = async () => {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      await api(`study-sessions/${selected}`, { method: 'DELETE' });
      setSelected(null);
      await load_list();
      setNotice('Study session ended and deleted.');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  let remaining = 0;
  if (detail) {
    remaining = detail.state === 'running'
      ? Math.max(0, detail.remainingMs - Math.max(0, nowMs - fetchedAt))
      : detail.remainingMs;
  }
  const totalPhaseMs = detail
    ? (detail.phase === 'focus' ? detail.focusMinutes : detail.phase === 'long_break' ? detail.longBreakMinutes : detail.breakMinutes) * 60000
    : 1;
  const progressPct = detail ? Math.max(0, Math.min(100, 100 - (remaining / Math.max(1, totalPhaseMs)) * 100)) : 0;

  return (
    <div className="clb-col">
      {error && <Note tone="bad">{error}</Note>}
      {notice && <Note tone="good">{notice}</Note>}
      <div className="clb-grid clb-grid-main">
        <div className="clb-col">
          <Card title="Collaborative study sessions" subtitle="Synchronized group Pomodoro/focus timer with shared goals, focus rounds and progress check-ins. Server timestamps keep every participant on the same phase.">
            <ul className="clb-list" style={{ maxHeight: 240 }}>
              {sessions.length === 0 && <li><Empty title="No study sessions yet"><p>Start a synchronized focus block for yourself or a group.</p></Empty></li>}
              {sessions.map(session => (
                <li key={session.id}>
                  <button type="button" className="clb-item clb-click" data-active={selected === session.id} onClick={() => setSelected(session.id)}>
                    <div className="clb-item-title">
                      {session.title}
                      <Badge tone={STATE_TONE[session.state]}>{session.state}</Badge>
                      <Badge tone="cyan">{PHASE_LABEL[session.phase]}</Badge>
                      {session.groupId && <Badge tone="accent">group</Badge>}
                    </div>
                    <div className="clb-item-meta">{session.participantCount} participant{session.participantCount === 1 ? '' : 's'} · {fmt_duration(session.remainingMs)} left · updated {fmt_datetime(session.updatedAt)}</div>
                  </button>
                </li>
              ))}
            </ul>
            <hr className="clb-divider" />
            <form className="clb-col" onSubmit={create_session}>
              <div className="clb-row">
                <Field label="Session title">
                  <input className="clb-input" value={title} maxLength={120} placeholder="e.g. Evening Calculus Focus" disabled={busy} onChange={event => setTitle(event.target.value)} />
                </Field>
                <Field label="Study group (optional)">
                  <select className="clb-select" value={groupId} disabled={busy} onChange={event => setGroupId(event.target.value)}>
                    <option value="">Solo session</option>
                    {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Shared session goal">
                <input className="clb-input" value={goal} maxLength={600} placeholder="What should everyone finish?" disabled={busy} onChange={event => setGoal(event.target.value)} />
              </Field>
              <div className="clb-row">
                <Field label="Focus (min)">
                  <input className="clb-input" type="number" min={1} max={180} value={focusMinutes} disabled={busy} onChange={event => setFocusMinutes(event.target.value)} />
                </Field>
                <Field label="Break (min)">
                  <input className="clb-input" type="number" min={1} max={60} value={breakMinutes} disabled={busy} onChange={event => setBreakMinutes(event.target.value)} />
                </Field>
                <Field label="Long break (min)">
                  <input className="clb-input" type="number" min={1} max={120} value={longBreakMinutes} disabled={busy} onChange={event => setLongBreakMinutes(event.target.value)} />
                </Field>
                <Field label="Rounds">
                  <input className="clb-input" type="number" min={1} max={12} value={rounds} disabled={busy} onChange={event => setRounds(event.target.value)} />
                </Field>
              </div>
              <div className="clb-row clb-row-end">
                <Btn variant="primary" type="submit" disabled={busy || !title.trim()}>Create session</Btn>
              </div>
            </form>
          </Card>

          {detail && detail.joined && (
            <Card title="Progress check-in" subtitle="Share a quick note with everyone in the session. Notes are moderated before being stored.">
              <form className="clb-col" onSubmit={checkin}>
                <Field label="Progress note">
                  <textarea className="clb-textarea" style={{ minHeight: 68 }} value={note} maxLength={800} placeholder="e.g. Finished 6 integration problems, starting series next." disabled={busy} onChange={event => setNote(event.target.value)} />
                </Field>
                <div className="clb-row" style={{ alignItems: 'flex-end' }}>
                  <Field label="Goal update (optional)">
                    <input className="clb-input" value={checkGoal} maxLength={600} placeholder="Update your personal goal" disabled={busy} onChange={event => setCheckGoal(event.target.value)} />
                  </Field>
                  <Field label="Focus seconds total">
                    <input className="clb-input" type="number" min={0} max={86400} value={focusSeconds} placeholder="e.g. 1500" disabled={busy} onChange={event => setFocusSeconds(event.target.value)} />
                  </Field>
                  <label className="clb-check" style={{ paddingBottom: 9 }}>
                    <input type="checkbox" checked={completed} disabled={busy} onChange={event => setCompleted(event.target.checked)} /> Goal completed
                  </label>
                  <Btn variant="primary" type="submit" disabled={busy || !note.trim()}>Check in</Btn>
                </div>
              </form>
            </Card>
          )}
        </div>

        <div className="clb-col">
          {detail ? (
            <>
              <Card
                title={detail.title}
                subtitle={detail.goal || 'Synchronized focus session'}
                actions={<>
                  <Badge tone={STATE_TONE[detail.state]}>{detail.state}</Badge>
                  <Badge tone="cyan">{PHASE_LABEL[detail.phase]} · round {Math.min(detail.cycle + 1, detail.rounds)}/{detail.rounds}</Badge>
                  {detail.canControl && <Btn size="sm" variant="danger" disabled={busy} onClick={() => void delete_session()}>Delete</Btn>}
                </>}
              >
                <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                  <span className="clb-muted">ID <CopyId value={detail.id} /> · your role: {detail.myRole}</span>
                  <span className="clb-muted">synced {fmt_datetime(detail.serverNow)}</span>
                </div>
                <hr className="clb-divider" />
                <div className="clb-col" style={{ alignItems: 'center', padding: '10px 0' }}>
                  <div className="clb-timer">{fmt_duration(remaining)}</div>
                  <span className="clb-muted" style={{ marginTop: 6 }}>
                    {detail.state === 'running'
                      ? `${PHASE_LABEL[detail.phase]} ends at ${fmt_datetime(nowMs + remaining)}`
                      : detail.state === 'paused'
                        ? `Paused with ${fmt_duration(remaining)} remaining`
                        : detail.state === 'ended'
                          ? 'Session ended'
                          : `${detail.focusMinutes} minute focus block ready`}
                  </span>
                  <div style={{ width: '100%', marginTop: 12 }}>
                    <Progress value={progressPct} tone={detail.phase === 'focus' ? 'info' : 'good'} />
                  </div>
                </div>
                <div className="clb-row" style={{ justifyContent: 'center' }}>
                  {!detail.joined && <Btn variant="good" disabled={busy} onClick={() => void join()}>Join session</Btn>}
                  {detail.joined && (
                    <>
                      {detail.canControl && (detail.state === 'idle' || detail.state === 'ended') && (
                        <Btn variant="primary" disabled={busy} onClick={() => void control('start')}>Start focus</Btn>
                      )}
                      {detail.canControl && detail.state === 'running' && (
                        <>
                          <Btn variant="primary" disabled={busy} onClick={() => void control('pause')}>Pause</Btn>
                          <Btn disabled={busy} onClick={() => void control('skip')}>Skip phase</Btn>
                          <Btn variant="danger" disabled={busy} onClick={() => void control('end')}>End</Btn>
                        </>
                      )}
                      {detail.canControl && detail.state === 'paused' && (
                        <>
                          <Btn variant="primary" disabled={busy} onClick={() => void control('resume')}>Resume</Btn>
                          <Btn disabled={busy} onClick={() => void control('skip')}>Skip phase</Btn>
                          <Btn variant="danger" disabled={busy} onClick={() => void control('end')}>End</Btn>
                        </>
                      )}
                      {detail.canControl && detail.state === 'ended' && (
                        <Btn disabled={busy} onClick={() => void control('reset')}>Reset</Btn>
                      )}
                      <Btn size="sm" disabled={busy} onClick={() => void leave()}>Leave</Btn>
                    </>
                  )}
                </div>
                {!detail.canControl && <p className="clb-hint" style={{ textAlign: 'center', marginTop: 8 }}>Only the session owner or a group moderator can start, pause or skip the shared timer.</p>}
              </Card>

              <Card title={`Participants (${detail.participants.length})`}>
                <ul className="clb-list" style={{ maxHeight: 260 }}>
                  {detail.participants.map(participant => (
                    <li key={participant.userId} className="clb-item">
                      <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                        <div className="clb-row" style={{ gap: 7 }}>
                          <Avatar name={participant.displayName} />
                          <span className="clb-item-title">{participant.displayName}</span>
                          {participant.isOwner && <Badge tone="accent">host</Badge>}
                          {participant.completed && <Badge tone="good">goal done</Badge>}
                        </div>
                        <span className="clb-muted">{Math.round(participant.focusSeconds / 60)} min focus</span>
                      </div>
                      {(participant.goal || participant.progressNote) && (
                        <div className="clb-item-meta">
                          {participant.goal && <span>Goal: {participant.goal} </span>}
                          {participant.progressNote && <span>· Latest: {participant.progressNote}</span>}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>

              <Card title="Check-in timeline" subtitle="Shared progress notes from this session.">
                {detail.checkins.length === 0 ? <p className="clb-muted">No check-ins yet.</p> : (
                  <ul className="clb-list" style={{ maxHeight: 240 }}>
                    {detail.checkins.slice().reverse().map(item => (
                      <li key={item.id} className="clb-item">
                        <div className="clb-item-title">
                          {item.displayName}
                          <Badge tone="neutral">{Math.round(item.focusSeconds / 60)} min</Badge>
                          {item.completed && <Badge tone="good">completed</Badge>}
                        </div>
                        <div className="clb-item-meta">{item.note || '(no note)'} · {fmt_datetime(item.createdAt)}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </>
          ) : (
            <Card title="Session timer">
              <Empty title="Select or create a study session"><p>Keep a group synchronized on the same focus and break phases with check-ins.</p></Empty>
            </Card>
          )}
        </div>
      </div>
      <span className="clb-muted" style={{ display: 'none' }}>{user.id}</span>
    </div>
  );
}
