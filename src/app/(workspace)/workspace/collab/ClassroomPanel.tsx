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
  Stat,
  SubTabs,
  api,
  error_message,
  fmt_datetime,
  type CollabUser,
} from './collab-kit';

type Member = { userId: string; username: string; displayName: string; role: 'owner' | 'teacher' | 'viewer'; joinedAt: number };
type Classroom = {
  id: string;
  ownerId: string;
  name: string;
  subject: string;
  description: string;
  joinCode: string;
  moderationState: string;
  role: 'owner' | 'teacher' | 'viewer';
  isTeacher: boolean;
  memberCount: number;
  studentCount: number;
  assignmentCount: number;
  createdAt: number;
  updatedAt: number;
  archivedAt: number | null;
  members: Member[];
  canManage: boolean;
};
type RubricCriterion = { id: string; label: string; description: string; maxPoints: number };
type Submission = {
  id: string;
  assignmentId: string;
  studentId: string;
  studentName?: string;
  studentUsername?: string;
  content: string;
  attachmentUrl: string | null;
  submittedAt: number;
  updatedAt: number;
  status: 'submitted' | 'in_review' | 'graded';
  moderationState: string;
  score: number | null;
  feedback: string | null;
  teacherOverride: number | null;
  teacherOverrideFeedback: string | null;
  effectiveScore: number | null;
  peerReviewAverage: number | null;
  peerReviewCount: number;
  overriddenBy: string | null;
  overriddenAt: number | null;
};
type Assignment = {
  id: string;
  classroomId: string;
  teacherId: string;
  title: string;
  instructions: string;
  concept: string;
  resourceKind: string;
  resourceId: string | null;
  dueAt: number | null;
  rubric: RubricCriterion[];
  status: 'draft' | 'published' | 'archived';
  moderationState: string;
  peerReviewAnonymous: boolean;
  createdAt: number;
  updatedAt: number;
  publishedAt: number | null;
  classroomName: string;
  submissionCount: number;
  peerReviewAssigned: number;
  peerReviewSubmitted: number;
  mySubmission: Submission | null;
};
type PeerReviewView = {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  classroomId: string;
  classroomName: string;
  submissionId: string;
  status: 'assigned' | 'submitted';
  anonymous: boolean;
  rubric: RubricCriterion[];
  submission: { content: string; attachmentUrl: string | null; author: { id: string; displayName: string } | null };
  reviewer: { id: string; displayName: string } | null;
  scores: { criterionId: string; label: string; score: number; maxPoints: number; comment?: string }[];
  comments: string;
  computedScore: number | null;
  submittedAt: number | null;
  createdAt: number;
  dueAt: number | null;
};

type ClassroomSubTab = 'roster' | 'assignments' | 'peers' | 'analytics';

const ROLE_TONE: Record<string, 'accent' | 'cyan' | 'neutral'> = { owner: 'accent', teacher: 'cyan', viewer: 'neutral' };

export default function ClassroomPanel({ user }: { user: CollabUser }) {
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Classroom | null>(null);
  const [subtab, setSubtab] = useState<ClassroomSubTab>('assignments');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [joinCode, setJoinCode] = useState('');

  const load_classrooms = useCallback(async () => {
    try {
      const data = await api<{ classrooms: Classroom[] }>('classrooms');
      setClassrooms(data.classrooms);
    } catch (err) {
      setError(error_message(err));
    }
  }, []);

  const load_detail = useCallback(async (id: string) => {
    try {
      const data = await api<{ classroom: Classroom }>(`classrooms/${id}`);
      setDetail(data.classroom);
    } catch (err) {
      setError(error_message(err));
    }
  }, []);

  useEffect(() => {
    void load_classrooms();
  }, [load_classrooms]);

  useEffect(() => {
    if (selected) {
      void load_detail(selected);
    } else {
      setDetail(null);
    }
  }, [selected, load_detail]);

  const create_classroom = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    void (async () => {
      try {
        const data = await api<{ classroom: Classroom }>('classrooms', {
          body: { name: name.trim(), subject: subject.trim() || 'General', description: description.trim() },
        });
        setName('');
        setSubject('');
        setDescription('');
        await load_classrooms();
        setSelected(data.classroom.id);
        setSubtab('roster');
        setNotice('Classroom created. Add students or share an invite code.');
      } catch (err) {
        setError(error_message(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  const join_classroom = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    void (async () => {
      try {
        const data = await api<{ classroom: Classroom; joined: boolean; via: string }>('classrooms/join', { body: { code: joinCode.trim() } });
        setJoinCode('');
        await load_classrooms();
        setSelected(data.classroom.id);
        setSubtab('assignments');
        setNotice(data.joined ? `Joined ${data.classroom.name}.` : `You are already a member of ${data.classroom.name}.`);
      } catch (err) {
        setError(error_message(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  const tabs: { id: ClassroomSubTab; label: string }[] = [
    { id: 'roster', label: 'Roster & invites' },
    { id: 'assignments', label: 'Assignments & submissions' },
    { id: 'peers', label: 'My peer reviews' },
    ...(detail?.isTeacher ? [{ id: 'analytics' as const, label: 'Teacher analytics' }] : []),
  ];

  return (
    <div className="clb-col">
      {error && <Note tone="bad">{error}</Note>}
      {notice && <Note tone="good">{notice}</Note>}
      <div className="clb-grid clb-grid-main">
        <div className="clb-col">
          <Card title="Classrooms" subtitle="Teacher-owned classroom workspaces with rosters, assignment distribution, student submissions, structured rubric peer review, teacher overrides and cohort mastery analytics.">
            <ul className="clb-list" style={{ maxHeight: 240 }}>
              {classrooms.length === 0 && <li><Empty title="No classrooms yet"><p>Create a classroom as a teacher or join with a code/invite.</p></Empty></li>}
              {classrooms.map(item => (
                <li key={item.id}>
                  <button type="button" className="clb-item clb-click" data-active={selected === item.id} onClick={() => { setSelected(item.id); setSubtab(item.isTeacher ? 'assignments' : 'assignments'); }}>
                    <div className="clb-item-title">
                      {item.name}
                      <Badge tone={ROLE_TONE[item.role]}>{item.role}</Badge>
                      <Badge tone="neutral">{item.studentCount} student{item.studentCount === 1 ? '' : 's'}</Badge>
                    </div>
                    <div className="clb-item-meta">{item.subject} · {item.assignmentCount} published assignment{item.assignmentCount === 1 ? '' : 's'}</div>
                  </button>
                </li>
              ))}
            </ul>
            <hr className="clb-divider" />
            <form className="clb-row" onSubmit={join_classroom} style={{ alignItems: 'flex-end' }}>
              <Field label="Join classroom by code">
                <input className="clb-input clb-mono" value={joinCode} maxLength={32} placeholder="Join or invite code" disabled={busy} onChange={event => setJoinCode(event.target.value.toUpperCase())} />
              </Field>
              <Btn type="submit" disabled={busy || !joinCode.trim()}>Join</Btn>
            </form>
          </Card>

          <Card title="Create a classroom" subtitle="You become the classroom owner (teacher). Students join with the join code or expiring invite codes.">
            <form className="clb-col" onSubmit={create_classroom}>
              <Field label="Classroom name">
                <input className="clb-input" value={name} maxLength={100} placeholder="e.g. Year 12 Calculus" disabled={busy} onChange={event => setName(event.target.value)} />
              </Field>
              <div className="clb-row">
                <Field label="Subject">
                  <input className="clb-input" value={subject} maxLength={80} placeholder="Mathematics" disabled={busy} onChange={event => setSubject(event.target.value)} />
                </Field>
                <Field label="Description">
                  <input className="clb-input" value={description} maxLength={1500} placeholder="Cohort description" disabled={busy} onChange={event => setDescription(event.target.value)} />
                </Field>
              </div>
              <div className="clb-row clb-row-end">
                <Btn variant="primary" type="submit" disabled={busy || name.trim().length < 2}>Create classroom</Btn>
              </div>
            </form>
          </Card>
        </div>

        <div className="clb-col">
          {detail ? (
            <>
              <Card
                title={detail.name}
                subtitle={detail.description || `${detail.subject} cohort`}
                actions={<>
                  <Badge tone={ROLE_TONE[detail.role]}>{detail.role}</Badge>
                  <Badge tone="neutral">{detail.joinCode}</Badge>
                </>}
              >
                <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                  <span className="clb-muted">Join code <CopyId value={detail.joinCode} /> · classroom ID <CopyId value={detail.id} /></span>
                  <span className="clb-muted">{detail.memberCount} member{detail.memberCount === 1 ? '' : 's'}</span>
                </div>
              </Card>
              <SubTabs tabs={tabs} active={subtab} onChange={setSubtab} />
              {subtab === 'roster' && <RosterSection classroom={detail} user={user} onRefresh={async () => { await load_detail(detail.id); await load_classrooms(); }} />}
              {subtab === 'assignments' && <AssignmentsSection classroom={detail} user={user} onRefreshClassroom={async () => { await load_detail(detail.id); await load_classrooms(); }} />}
              {subtab === 'peers' && <PeerReviewSection />}
              {subtab === 'analytics' && detail.isTeacher && <AnalyticsSection classroomId={detail.id} />}
            </>
          ) : (
            <Card title="Classroom workspace">
              <Empty title="Select or create a classroom"><p>Manage your roster, distribute assignments, run anonymous peer review and spot struggling concepts early.</p></Empty>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function RosterSection({ classroom, user, onRefresh }: { classroom: Classroom; user: CollabUser; onRefresh: () => Promise<void> }) {
  const [invites, setInvites] = useState<{ code: string; role: string; active: boolean; uses: number; maxUses: number; expiresAt: number | null; revokedAt: number | null }[]>([]);
  const [username, setUsername] = useState('');
  const [role, setRole] = useState('viewer');
  const [inviteRole, setInviteRole] = useState('viewer');
  const [maxUses, setMaxUses] = useState('20');
  const [minutes, setMinutes] = useState('1440');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load_invites = useCallback(async () => {
    if (!classroom.canManage) return;
    try {
      const data = await api<{ invites: typeof invites }>(`classrooms/${classroom.id}/invites`);
      setInvites(data.invites);
    } catch {
      setInvites([]);
    }
  }, [classroom.canManage, classroom.id]);

  useEffect(() => {
    void load_invites();
  }, [load_invites]);

  const run = async (action: () => Promise<void>, success?: string) => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await action();
      if (success) setNotice(success);
      await onRefresh();
      await load_invites();
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const add_member = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      await api(`classrooms/${classroom.id}/roster`, { body: { username: username.trim(), role } });
      setUsername('');
    }, 'Roster updated.');
  };

  const remove_member = (memberId: string) => {
    void run(async () => {
      await api(`classrooms/${classroom.id}/roster/${memberId}`, { method: 'DELETE' });
    }, 'Member removed from classroom.');
  };

  const create_invite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(async () => {
      const data = await api<{ invite: { code: string } }>(`classrooms/${classroom.id}/invites`, {
        body: { role: inviteRole, maxUses: Number(maxUses), expiresInMinutes: Number(minutes) },
      });
      setNotice(`Invite code ${data.invite.code} created.`);
    });
  };

  const revoke_invite = (code: string) => {
    void run(async () => {
      await api(`invites/${code}`, { method: 'DELETE' });
    }, 'Invite revoked.');
  };

  const rotate_code = () => {
    void run(async () => {
      await api(`classrooms/${classroom.id}`, { method: 'PATCH', body: { rotateJoinCode: true } });
    }, 'Join code rotated.');
  };

  return (
    <div className="clb-col">
      {error && <Note tone="bad">{error}</Note>}
      {notice && <Note tone="good">{notice}</Note>}
      <Card title={`Roster (${classroom.members.length})`} subtitle={classroom.canManage ? 'Teachers can add/remove members and manage invites.' : 'Classroom members and roles.'} actions={classroom.canManage ? <Btn size="sm" disabled={busy} onClick={rotate_code}>Rotate join code</Btn> : undefined}>
        <ul className="clb-list" style={{ maxHeight: 300 }}>
          {classroom.members.map(member => (
            <li key={member.userId} className="clb-item">
              <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                <div className="clb-row" style={{ gap: 7 }}>
                  <Avatar name={member.displayName} />
                  <span className="clb-item-title">{member.displayName}</span>
                  <span className="clb-muted">@{member.username}</span>
                  <Badge tone={ROLE_TONE[member.role]}>{member.role}</Badge>
                  {member.userId === user.id && <Badge tone="cyan">you</Badge>}
                </div>
                {(classroom.canManage && member.role !== 'owner' && (member.role !== 'teacher' || classroom.role === 'owner')) && (
                  <Btn size="sm" variant="danger" disabled={busy} onClick={() => void remove_member(member.userId)}>Remove</Btn>
                )}
                {!classroom.canManage && member.userId === user.id && classroom.role !== 'owner' && (
                  <Btn size="sm" variant="danger" disabled={busy} onClick={() => void remove_member(member.userId)}>Leave</Btn>
                )}
              </div>
            </li>
          ))}
        </ul>
        {classroom.canManage && (
          <>
            <hr className="clb-divider" />
            <form className="clb-row" onSubmit={add_member} style={{ alignItems: 'flex-end' }}>
              <Field label="Add member by username">
                <input className="clb-input" value={username} placeholder="username" disabled={busy} onChange={event => setUsername(event.target.value)} />
              </Field>
              <Field label="Role">
                <select className="clb-select" value={role} disabled={busy} onChange={event => setRole(event.target.value)}>
                  <option value="viewer">Student (viewer)</option>
                  {classroom.role === 'owner' && <option value="teacher">Co-teacher</option>}
                </select>
              </Field>
              <Btn type="submit" disabled={busy || !username.trim()}>Add / update</Btn>
            </form>
            <hr className="clb-divider" />
            <span className="clb-label">Expiring invite codes</span>
            <form className="clb-row" onSubmit={create_invite} style={{ alignItems: 'flex-end', marginTop: 8 }}>
              <Field label="Role">
                <select className="clb-select" value={inviteRole} disabled={busy} onChange={event => setInviteRole(event.target.value)}>
                  <option value="viewer">Student</option>
                  {classroom.role === 'owner' && <option value="teacher">Co-teacher</option>}
                </select>
              </Field>
              <Field label="Max uses">
                <input className="clb-input" type="number" min={1} max={1000} value={maxUses} disabled={busy} onChange={event => setMaxUses(event.target.value)} />
              </Field>
              <Field label="Expires (min)">
                <input className="clb-input" type="number" min={1} max={43200} value={minutes} disabled={busy} onChange={event => setMinutes(event.target.value)} />
              </Field>
              <Btn variant="primary" type="submit" disabled={busy}>Create invite</Btn>
            </form>
            <ul className="clb-list" style={{ marginTop: 10, maxHeight: 180 }}>
              {invites.length === 0 && <li><p className="clb-muted">No classroom invite codes yet.</p></li>}
              {invites.map(invite => (
                <li key={invite.code} className="clb-item">
                  <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                    <div className="clb-row">
                      <span className="clb-mono" style={{ fontWeight: 700, letterSpacing: '.08em' }}>{invite.code}</span>
                      <Badge tone={invite.active ? 'good' : 'bad'}>{invite.revokedAt ? 'revoked' : invite.active ? 'active' : 'expired'}</Badge>
                      <span className="clb-muted">role {invite.role} · {invite.uses}/{invite.maxUses} uses · expires {fmt_datetime(invite.expiresAt)}</span>
                    </div>
                    {invite.active && <Btn size="sm" variant="danger" disabled={busy} onClick={() => revoke_invite(invite.code)}>Revoke</Btn>}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}

function AssignmentsSection({ classroom, user, onRefreshClassroom }: { classroom: Classroom; user: CollabUser; onRefreshClassroom: () => Promise<void> }) {
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [receivedReviews, setReceivedReviews] = useState<{ averageScore: number | null; count: number; reviews: PeerReviewView[] } | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [concept, setConcept] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [anonymous, setAnonymous] = useState(true);
  const [rubric, setRubric] = useState<{ label: string; description: string; maxPoints: string }[]>([{ label: 'Accuracy', description: 'Correct final answer', maxPoints: '10' }]);
  const [content, setContent] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [reviewsPerSubmission, setReviewsPerSubmission] = useState('2');
  const [gradeInputs, setGradeInputs] = useState<Record<string, { score: string; feedback: string; override: boolean }>>({});

  const load_assignments = useCallback(async () => {
    try {
      const data = await api<{ assignments: Assignment[] }>(`classrooms/${classroom.id}/assignments`);
      setAssignments(data.assignments);
    } catch (err) {
      setError(error_message(err));
    }
  }, [classroom.id]);

  useEffect(() => {
    void load_assignments();
  }, [load_assignments]);

  const selected = assignments.find(item => item.id === selectedId) ?? null;

  const load_selected_side = useCallback(async (assignment: Assignment | null) => {
    if (!assignment) {
      setSubmissions([]);
      setReceivedReviews(null);
      return;
    }
    try {
      if (classroom.isTeacher) {
        const data = await api<{ submissions: Submission[] }>(`assignments/${assignment.id}/submissions`);
        setSubmissions(data.submissions);
        setReceivedReviews(null);
      } else {
        setSubmissions([]);
        if (assignment.mySubmission) {
          const data = await api<{ averageScore: number | null; count: number; reviews: PeerReviewView[] }>(`submissions/${assignment.mySubmission.id}/peer-reviews`);
          setReceivedReviews(data);
        } else {
          setReceivedReviews(null);
        }
      }
    } catch (err) {
      setError(error_message(err));
    }
  }, [classroom.isTeacher]);

  useEffect(() => {
    void load_selected_side(selected);
    if (selected?.mySubmission) {
      setContent(selected.mySubmission.content);
      setAttachmentUrl(selected.mySubmission.attachmentUrl ?? '');
    } else {
      setContent('');
      setAttachmentUrl('');
    }
  }, [selectedId, assignments, selected, load_selected_side]);

  const create_assignment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    void (async () => {
      try {
        const due = dueAt ? new Date(dueAt).getTime() : null;
        const payload = {
          title: title.trim(),
          instructions: instructions.trim(),
          concept: concept.trim(),
          ...(due && Number.isFinite(due) ? { dueAt: due } : {}),
          peerReviewAnonymous: anonymous,
          rubric: rubric
            .filter(item => item.label.trim())
            .map((item, index) => ({
              id: `c${index + 1}`,
              label: item.label.trim(),
              description: item.description.trim(),
              maxPoints: Number(item.maxPoints) || 10,
            })),
        };
        const data = await api<{ assignment: Assignment }>(`classrooms/${classroom.id}/assignments`, { body: payload });
        setTitle('');
        setInstructions('');
        setConcept('');
        setDueAt('');
        setRubric([{ label: 'Accuracy', description: 'Correct final answer', maxPoints: '10' }]);
        await load_assignments();
        setSelectedId(data.assignment.id);
        await onRefreshClassroom();
        setNotice('Assignment saved as draft. Publish it when students should see it.');
      } catch (err) {
        setError(error_message(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  const publish = async (assignmentId: string) => {
    setError('');
    setBusy(true);
    try {
      await api(`assignments/${assignmentId}/publish`, { body: {} });
      await load_assignments();
      await onRefreshClassroom();
      setNotice('Assignment published. Students in the classroom can now see and submit it.');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const remove_assignment = async (assignmentId: string) => {
    setError('');
    setBusy(true);
    try {
      await api(`assignments/${assignmentId}`, { method: 'DELETE' });
      setSelectedId(null);
      await load_assignments();
      await onRefreshClassroom();
      setNotice('Assignment deleted.');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const assign_reviews = async (assignmentId: string) => {
    setError('');
    setBusy(true);
    try {
      const data = await api<{ assigned: number; pending: number; submitted: number }>(`assignments/${assignmentId}/peer-reviews/assign`, {
        body: { anonymous, reviewsPerSubmission: Number(reviewsPerSubmission) },
      });
      await load_assignments();
      setNotice(`Peer reviews assigned: ${data.assigned} newly assigned, ${data.pending} pending, ${data.submitted} submitted.`);
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const submit_work = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    setError('');
    setBusy(true);
    try {
      await api(`assignments/${selected.id}/submissions`, { body: { content: content.trim(), ...(attachmentUrl.trim() ? { attachmentUrl: attachmentUrl.trim() } : {}) } });
      setContent('');
      setAttachmentUrl('');
      await load_assignments();
      setNotice('Submission received.');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const update_work = async () => {
    if (!selected?.mySubmission) return;
    setError('');
    setBusy(true);
    try {
      await api(`submissions/${selected.mySubmission.id}`, { method: 'PATCH', body: { content: content.trim(), attachmentUrl: attachmentUrl.trim() || null } });
      await load_assignments();
      setNotice('Submission updated.');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const grade = async (submission: Submission) => {
    const inputs = gradeInputs[submission.id];
    const rawScore = inputs?.score !== undefined && inputs.score !== '' ? Number(inputs.score) : submission.effectiveScore;
    if (rawScore === null || rawScore === undefined || !Number.isFinite(rawScore)) {
      setError('Enter a score between 0 and 100.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await api(`submissions/${submission.id}/grade`, {
        body: { score: rawScore, feedback: inputs?.feedback ?? '', override: Boolean(inputs?.override) },
      });
      await load_selected_side(selected);
      await load_assignments();
      setNotice(inputs?.override ? 'Teacher override saved.' : 'Grade saved.');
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
          <Card title={`Assignments (${assignments.length})`} subtitle={classroom.isTeacher ? 'Draft assignments are hidden from students until published. Rubrics power structured peer review.' : 'Published assignments for your classroom.'}>
            <ul className="clb-list" style={{ maxHeight: 300 }}>
              {assignments.length === 0 && <li><Empty title="No assignments yet"><p>{classroom.isTeacher ? 'Create an assignment below.' : 'Your teacher has not published any assignments yet.'}</p></Empty></li>}
              {assignments.map(assignment => (
                <li key={assignment.id}>
                  <button type="button" className="clb-item clb-click" data-active={selectedId === assignment.id} onClick={() => setSelectedId(assignment.id)}>
                    <div className="clb-item-title">
                      {assignment.title}
                      <Badge tone={assignment.status === 'published' ? 'good' : 'warn'}>{assignment.status}</Badge>
                      {assignment.concept && <Badge tone="cyan">{assignment.concept}</Badge>}
                      {assignment.mySubmission && <Badge tone={assignment.mySubmission.status === 'graded' ? 'accent' : 'neutral'}>submitted</Badge>}
                    </div>
                    <div className="clb-item-meta">
                      {assignment.dueAt ? `Due ${fmt_datetime(assignment.dueAt)}` : 'No due date'} · {classroom.isTeacher ? `${assignment.submissionCount} submission${assignment.submissionCount === 1 ? '' : 's'} · ${assignment.peerReviewSubmitted}/${assignment.peerReviewAssigned} peer reviews` : assignment.instructions.slice(0, 80) || 'No instructions'}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </Card>

          {classroom.isTeacher && (
            <Card title="Create assignment" subtitle="Saved as a draft first. Content and rubric are checked by the moderation pipeline.">
              <form className="clb-col" onSubmit={create_assignment}>
                <div className="clb-row">
                  <Field label="Title">
                    <input className="clb-input" value={title} maxLength={160} placeholder="e.g. Fractions problem set" disabled={busy} onChange={event => setTitle(event.target.value)} />
                  </Field>
                  <Field label="Concept">
                    <input className="clb-input" value={concept} maxLength={80} placeholder="e.g. Fractions" disabled={busy} onChange={event => setConcept(event.target.value)} />
                  </Field>
                </div>
                <Field label="Instructions">
                  <textarea className="clb-textarea" style={{ minHeight: 70 }} value={instructions} maxLength={4000} placeholder="Show all working. Submit by Friday." disabled={busy} onChange={event => setInstructions(event.target.value)} />
                </Field>
                <div className="clb-row" style={{ alignItems: 'flex-end' }}>
                  <Field label="Due date (optional)">
                    <input className="clb-input" type="datetime-local" value={dueAt} disabled={busy} onChange={event => setDueAt(event.target.value)} />
                  </Field>
                  <label className="clb-check" style={{ paddingBottom: 9 }}>
                    <input type="checkbox" checked={anonymous} disabled={busy} onChange={event => setAnonymous(event.target.checked)} /> Anonymous peer review
                  </label>
                </div>
                <div className="clb-col">
                  <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                    <span className="clb-label">Rubric criteria</span>
                    <Btn size="sm" disabled={busy || rubric.length >= 12} onClick={() => setRubric(prev => [...prev, { label: '', description: '', maxPoints: '10' }])}>Add criterion</Btn>
                  </div>
                  {rubric.map((criterion, index) => (
                    <div key={index} className="clb-rubric-row">
                      <input className="clb-input" value={criterion.label} maxLength={120} placeholder="Criterion label" disabled={busy} onChange={event => setRubric(prev => prev.map((row, i) => i === index ? { ...row, label: event.target.value } : row))} />
                      <input className="clb-input" value={criterion.description} maxLength={500} placeholder="What earns points?" disabled={busy} onChange={event => setRubric(prev => prev.map((row, i) => i === index ? { ...row, description: event.target.value } : row))} />
                      <input className="clb-input" type="number" min={1} max={100} value={criterion.maxPoints} disabled={busy} onChange={event => setRubric(prev => prev.map((row, i) => i === index ? { ...row, maxPoints: event.target.value } : row))} />
                      <Btn size="sm" variant="danger" disabled={busy || rubric.length <= 1} onClick={() => setRubric(prev => prev.filter((_, i) => i !== index))}>Remove</Btn>
                    </div>
                  ))}
                </div>
                <div className="clb-row clb-row-end">
                  <Btn variant="primary" type="submit" disabled={busy || !title.trim()}>Save draft</Btn>
                </div>
              </form>
            </Card>
          )}
        </div>

        <div className="clb-col">
          {selected ? (
            <>
              <Card
                title={selected.title}
                subtitle={`${selected.concept || classroom.subject} · ${selected.status} · ${selected.dueAt ? `due ${fmt_datetime(selected.dueAt)}` : 'no due date'}`}
                actions={<>
                  <Badge tone={selected.peerReviewAnonymous ? 'cyan' : 'neutral'}>{selected.peerReviewAnonymous ? 'anonymous peer review' : 'named peer review'}</Badge>
                  {classroom.isTeacher && selected.status === 'draft' && <Btn size="sm" variant="primary" disabled={busy} onClick={() => void publish(selected.id)}>Publish</Btn>}
                  {classroom.isTeacher && <Btn size="sm" variant="danger" disabled={busy} onClick={() => void remove_assignment(selected.id)}>Delete</Btn>}
                </>}
              >
                <div className="clb-col">
                  {selected.instructions && <p style={{ margin: 0, fontSize: 12.8, lineHeight: 1.55, color: 'var(--lm-ink-soft, #b5b5b5)', whiteSpace: 'pre-wrap' }}>{selected.instructions}</p>}
                  {selected.rubric.length > 0 && (
                    <div className="clb-col" style={{ gap: 6 }}>
                      <span className="clb-label">Rubric</span>
                      <ul className="clb-list">
                        {selected.rubric.map(criterion => (
                          <li key={criterion.id} className="clb-item">
                            <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                              <span className="clb-item-title">{criterion.label}</span>
                              <Badge tone="accent">{criterion.maxPoints} pts</Badge>
                            </div>
                            {criterion.description && <div className="clb-item-meta">{criterion.description}</div>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {classroom.isTeacher && (
                    <>
                      <hr className="clb-divider" />
                      <div className="clb-row" style={{ alignItems: 'flex-end' }}>
                        <Field label="Reviews per submission">
                          <input className="clb-input" type="number" min={1} max={5} value={reviewsPerSubmission} disabled={busy} onChange={event => setReviewsPerSubmission(event.target.value)} style={{ maxWidth: 110 }} />
                        </Field>
                        <Btn disabled={busy || selected.status !== 'published' || selected.rubric.length === 0} onClick={() => void assign_reviews(selected.id)}>Assign peer reviews</Btn>
                        <span className="clb-hint">{selected.status !== 'published' ? 'Publish first.' : selected.rubric.length === 0 ? 'Add a rubric criterion first.' : selected.peerReviewAssigned > 0 ? `${selected.peerReviewAssigned} assigned · ${selected.peerReviewSubmitted} submitted` : 'Uses classroom students as reviewers.'}</span>
                      </div>
                    </>
                  )}
                </div>
              </Card>

              {classroom.isTeacher ? (
                <Card title={`Submissions (${submissions.length})`} subtitle="Grade directly or override peer-review scores. Quarantined or removed submissions are managed in Moderation.">
                  {submissions.length === 0 ? <p className="clb-muted">No student submissions yet.</p> : (
                    <ul className="clb-list" style={{ maxHeight: 560 }}>
                      {submissions.map(submission => {
                        const inputs = gradeInputs[submission.id] ?? { score: '', feedback: '', override: false };
                        return (
                          <li key={submission.id} className="clb-item">
                            <div className="clb-item-title">
                              {submission.studentName || 'Student'} <span className="clb-muted">@{submission.studentUsername || 'student'}</span>
                              <Badge tone={submission.status === 'graded' ? 'good' : 'neutral'}>{submission.status}</Badge>
                              {submission.teacherOverride !== null && <Badge tone="accent">override {submission.teacherOverride}</Badge>}
                              {submission.moderationState !== 'approved' && <Badge tone="warn">{submission.moderationState}</Badge>}
                            </div>
                            <p style={{ margin: '7px 0 4px', fontSize: 12.5, lineHeight: 1.55, color: 'var(--lm-ink-soft, #b5b5b5)', whiteSpace: 'pre-wrap' }}>{submission.content || '(no text)'}</p>
                            {submission.attachmentUrl && (
                              <p style={{ margin: '0 0 4px' }}><a href={submission.attachmentUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--clb-accent)', fontSize: 11.5 }}>Open attachment</a></p>
                            )}
                            <div className="clb-item-meta">
                              submitted {fmt_datetime(submission.submittedAt)} · peer avg {submission.peerReviewAverage !== null ? `${submission.peerReviewAverage}% (${submission.peerReviewCount})` : '—'} · effective {submission.effectiveScore !== null ? `${submission.effectiveScore}%` : 'ungraded'}
                            </div>
                            <div className="clb-row" style={{ alignItems: 'flex-end', marginTop: 9 }}>
                              <Field label="Score (0-100)">
                                <input
                                  className="clb-input"
                                  type="number"
                                  min={0}
                                  max={100}
                                  value={inputs.score}
                                  placeholder={submission.effectiveScore !== null ? String(submission.effectiveScore) : 'e.g. 85'}
                                  disabled={busy}
                                  onChange={event => setGradeInputs(prev => ({ ...prev, [submission.id]: { ...inputs, score: event.target.value } }))}
                                  style={{ maxWidth: 110 }}
                                />
                              </Field>
                              <Field label="Feedback">
                                <input
                                  className="clb-input"
                                  value={inputs.feedback}
                                  placeholder={submission.teacherOverrideFeedback ?? submission.feedback ?? 'Feedback for the student'}
                                  disabled={busy}
                                  onChange={event => setGradeInputs(prev => ({ ...prev, [submission.id]: { ...inputs, feedback: event.target.value } }))}
                                />
                              </Field>
                              <label className="clb-check" style={{ paddingBottom: 9 }}>
                                <input type="checkbox" checked={inputs.override} disabled={busy} onChange={event => setGradeInputs(prev => ({ ...prev, [submission.id]: { ...inputs, override: event.target.checked } }))} /> Teacher override
                              </label>
                              <Btn variant="primary" size="sm" disabled={busy} onClick={() => void grade(submission)}>Save grade</Btn>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Card>
              ) : (
                <>
                  <Card title="Your submission" subtitle="Submit written work or an https attachment link. You can edit before grading or before peer review starts.">
                    {selected.mySubmission ? (
                      <div className="clb-col">
                        <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                          <div className="clb-row">
                            <Badge tone={selected.mySubmission.status === 'graded' ? 'good' : 'neutral'}>{selected.mySubmission.status}</Badge>
                            {selected.mySubmission.effectiveScore !== null && <Badge tone="accent">score {selected.mySubmission.effectiveScore}%</Badge>}
                            {selected.mySubmission.teacherOverride !== null && <Badge tone="accent">teacher override</Badge>}
                            {selected.mySubmission.moderationState !== 'approved' && <Badge tone="warn">{selected.mySubmission.moderationState}</Badge>}
                          </div>
                          <span className="clb-muted">submitted {fmt_datetime(selected.mySubmission.submittedAt)}</span>
                        </div>
                        {selected.mySubmission.effectiveScore !== null && (
                          <Note tone="good">
                            Effective score: {selected.mySubmission.effectiveScore}%{selected.mySubmission.teacherOverride !== null ? ' (teacher override)' : selected.mySubmission.score !== null ? ' (teacher grade)' : ` (peer average × ${selected.mySubmission.peerReviewCount})`}
                            {(selected.mySubmission.teacherOverrideFeedback || selected.mySubmission.feedback) && ` · Feedback: ${selected.mySubmission.teacherOverrideFeedback ?? selected.mySubmission.feedback}`}
                          </Note>
                        )}
                        {selected.mySubmission.status !== 'graded' && (
                          <form className="clb-col" onSubmit={event => { event.preventDefault(); void update_work(); }}>
                            <Field label="Written response">
                              <textarea className="clb-textarea" style={{ minHeight: 120 }} value={content} maxLength={12000} disabled={busy} onChange={event => setContent(event.target.value)} />
                            </Field>
                            <Field label="Attachment URL (https, optional)">
                              <input className="clb-input" value={attachmentUrl} maxLength={500} placeholder="https://..." disabled={busy} onChange={event => setAttachmentUrl(event.target.value)} />
                            </Field>
                            <div className="clb-row clb-row-end">
                              <Btn variant="primary" type="submit" disabled={busy || (!content.trim() && !attachmentUrl.trim())}>Update submission</Btn>
                            </div>
                          </form>
                        )}
                        {selected.mySubmission.status === 'graded' && (
                          <p className="clb-muted" style={{ whiteSpace: 'pre-wrap' }}>{selected.mySubmission.content}</p>
                        )}
                      </div>
                    ) : (
                      <form className="clb-col" onSubmit={submit_work}>
                        <Field label="Written response">
                          <textarea className="clb-textarea" style={{ minHeight: 130 }} value={content} maxLength={12000} placeholder="Write your answer, working or reflection…" disabled={busy} onChange={event => setContent(event.target.value)} />
                        </Field>
                        <Field label="Attachment URL (https, optional)">
                          <input className="clb-input" value={attachmentUrl} maxLength={500} placeholder="https://..." disabled={busy} onChange={event => setAttachmentUrl(event.target.value)} />
                        </Field>
                        <div className="clb-row clb-row-end">
                          <Btn variant="primary" type="submit" disabled={busy || (!content.trim() && !attachmentUrl.trim())}>Submit assignment</Btn>
                        </div>
                      </form>
                    )}
                  </Card>

                  {selected.mySubmission && (
                    <Card title="Received peer reviews" subtitle="Reviewer identities are hidden for anonymous peer reviews.">
                      {receivedReviews ? (
                        <div className="clb-col">
                          <div className="clb-row">
                            <Badge tone="accent">{receivedReviews.count} submitted review{receivedReviews.count === 1 ? '' : 's'}</Badge>
                            {receivedReviews.averageScore !== null && <Badge tone="cyan">average {receivedReviews.averageScore}%</Badge>}
                          </div>
                          {receivedReviews.reviews.length === 0 ? <p className="clb-muted">No peer reviews have been submitted yet.</p> : (
                            <ul className="clb-list">
                              {receivedReviews.reviews.map(review => (
                                <li key={review.id} className="clb-item">
                                  <div className="clb-item-title">
                                    {review.reviewer ? review.reviewer.displayName : 'Anonymous peer'}
                                    {review.status === 'submitted' && review.computedScore !== null && <Badge tone="accent">{review.computedScore}%</Badge>}
                                    <Badge tone="neutral">{review.status}</Badge>
                                  </div>
                                  {review.scores.length > 0 && (
                                    <div className="clb-item-meta">
                                      {review.scores.map(score => `${score.label}: ${score.score}/${score.maxPoints}`).join(' · ')}
                                    </div>
                                  )}
                                  {review.comments && <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--lm-ink-soft, #b5b5b5)', lineHeight: 1.5 }}>{review.comments}</p>}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ) : <p className="clb-muted">No peer reviews yet.</p>}
                    </Card>
                  )}
                </>
              )}
            </>
          ) : (
            <Card title="Assignment detail">
              <Empty title="Select an assignment"><p>Open an assignment to submit work, grade submissions or assign peer review.</p></Empty>
            </Card>
          )}
        </div>
      </div>
      <span className="clb-muted" style={{ display: 'none' }}>{user.id}</span>
    </div>
  );
}

function PeerReviewSection() {
  const [reviews, setReviews] = useState<PeerReviewView[]>([]);
  const [scores, setScores] = useState<Record<string, Record<string, string>>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<{ reviews: PeerReviewView[] }>('peer-reviews');
      setReviews(data.reviews);
    } catch (err) {
      setError(error_message(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (review: PeerReviewView) => {
    setError('');
    setNotice('');
    const reviewScores = scores[review.id] ?? {};
    const payloadScores = review.rubric.map(criterion => ({
      criterionId: criterion.id,
      score: reviewScores[criterion.id] !== undefined && reviewScores[criterion.id] !== '' ? Number(reviewScores[criterion.id]) : NaN,
    }));
    if (payloadScores.some(item => !Number.isFinite(item.score))) {
      setError('Enter a numeric score for every rubric criterion.');
      return;
    }
    setBusy(true);
    try {
      await api(`peer-reviews/${review.id}/submit`, {
        body: { scores: payloadScores, comments: comments[review.id] ?? '' },
      });
      setNotice('Peer review submitted. Thank you for the structured feedback.');
      await load();
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const pending = reviews.filter(review => review.status === 'assigned');
  const submitted = reviews.filter(review => review.status === 'submitted');

  return (
    <div className="clb-col">
      {error && <Note tone="bad">{error}</Note>}
      {notice && <Note tone="good">{notice}</Note>}
      <Card title={`Assigned peer reviews (${pending.length})`} subtitle="Score each rubric criterion and leave constructive comments. You never review your own submission.">
        {pending.length === 0 ? <p className="clb-muted">No peer reviews are waiting for you.</p> : (
          <ul className="clb-list" style={{ maxHeight: 620 }}>
            {pending.map(review => (
              <li key={review.id} className="clb-item">
                <div className="clb-item-title">
                  {review.assignmentTitle}
                  <Badge tone="cyan">{review.classroomName}</Badge>
                  <Badge tone={review.anonymous ? 'accent' : 'neutral'}>{review.anonymous ? 'anonymous review' : 'named review'}</Badge>
                  {review.dueAt && <Badge tone="warn">due {fmt_datetime(review.dueAt)}</Badge>}
                </div>
                <div className="clb-item-meta">Submission by {review.submission.author ? review.submission.author.displayName : 'Anonymous classmate'} · submitted to review</div>
                <div className="clb-item" style={{ marginTop: 8, background: '#050506' }}>
                  <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--lm-ink-soft, #b5b5b5)', whiteSpace: 'pre-wrap' }}>{review.submission.content || '(no written content)'}</p>
                  {review.submission.attachmentUrl && (
                    <p style={{ margin: '6px 0 0' }}><a href={review.submission.attachmentUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--clb-accent)', fontSize: 11.5 }}>Open attachment</a></p>
                  )}
                </div>
                <div className="clb-col" style={{ marginTop: 9 }}>
                  <span className="clb-label">Rubric scores</span>
                  {review.rubric.map(criterion => (
                    <div key={criterion.id} className="clb-row" style={{ alignItems: 'flex-end' }}>
                      <Field label={`${criterion.label} (0-${criterion.maxPoints})`} hint={criterion.description || undefined}>
                        <input
                          className="clb-input"
                          type="number"
                          min={0}
                          max={criterion.maxPoints}
                          value={scores[review.id]?.[criterion.id] ?? ''}
                          disabled={busy}
                          onChange={event => setScores(prev => ({
                            ...prev,
                            [review.id]: { ...(prev[review.id] ?? {}), [criterion.id]: event.target.value },
                          }))}
                          style={{ maxWidth: 120 }}
                        />
                      </Field>
                      <span className="clb-hint" style={{ paddingBottom: 9 }}>Max {criterion.maxPoints} points</span>
                    </div>
                  ))}
                  <Field label="Overall comments">
                    <textarea className="clb-textarea" style={{ minHeight: 68 }} value={comments[review.id] ?? ''} maxLength={3000} placeholder="What was strong? What should be improved?" disabled={busy} onChange={event => setComments(prev => ({ ...prev, [review.id]: event.target.value }))} />
                  </Field>
                  <div className="clb-row clb-row-end">
                    <Btn variant="primary" disabled={busy} onClick={() => void submit(review)}>Submit peer review</Btn>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title={`Completed peer reviews (${submitted.length})`}>
        {submitted.length === 0 ? <p className="clb-muted">You have not submitted any peer reviews yet.</p> : (
          <ul className="clb-list" style={{ maxHeight: 400 }}>
            {submitted.map(review => (
              <li key={review.id} className="clb-item">
                <div className="clb-item-title">
                  {review.assignmentTitle}
                  <Badge tone="good">submitted</Badge>
                  {review.computedScore !== null && <Badge tone="accent">{review.computedScore}%</Badge>}
                </div>
                <div className="clb-item-meta">{review.scores.map(score => `${score.label}: ${score.score}/${score.maxPoints}`).join(' · ')}</div>
                {review.comments && <p style={{ margin: '5px 0 0', fontSize: 12, color: 'var(--lm-ink-soft, #b5b5b5)' }}>{review.comments}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

type Analytics = {
  classroom: { id: string; name: string; subject: string; joinCode: string };
  strugglingThreshold: number;
  students: {
    userId: string;
    username: string;
    displayName: string;
    submittedCount: number;
    gradedCount: number;
    completionRate: number;
    averageScore: number | null;
    concepts: { concept: string; attempts: number; averageScore: number }[];
    strugglingConcepts: string[];
  }[];
  cohort: {
    assignmentsCount: number;
    totalStudents: number;
    totalPossibleSubmissions: number;
    totalSubmissions: number;
    completionRate: number;
    averageScore: number | null;
    concepts: { concept: string; attempts: number; studentsAttempted: number; averageScore: number; mastery: number; struggling: boolean; studentsStruggling: number }[];
  };
  alerts: { type: string; severity: 'high' | 'medium'; concept: string; mastery: number; studentId?: string; studentName?: string; studentsStruggling?: number; message: string }[];
  assignments: { id: string; title: string; concept: string; status: string; dueAt: number | null; publishedAt: number | null; submissionCount: number; gradedCount: number; averageScore: number | null }[];
};

function AnalyticsSection({ classroomId }: { classroomId: string }) {
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const data = await api<{ analytics: Analytics }>(`classrooms/${classroomId}/analytics`);
      setAnalytics(data.analytics);
    } catch (err) {
      setError(error_message(err));
    } finally {
      setLoading(false);
    }
  }, [classroomId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <Note tone="bad">{error}</Note>;
  if (!analytics) return <Card title="Teacher analytics"><p className="clb-muted">{loading ? 'Computing cohort analytics…' : 'No analytics available.'}</p></Card>;

  return (
    <div className="clb-col">
      <Card
        title="Teacher dashboard"
        subtitle={`Cohort mastery, completion and struggling-concept alerts · struggling threshold ${analytics.strugglingThreshold}%`}
        actions={<Btn size="sm" disabled={loading} onClick={() => void load()}>{loading ? 'Refreshing…' : 'Refresh'}</Btn>}
      >
        <div className="clb-grid clb-grid-3">
          <Stat value={analytics.cohort.totalStudents} label="Students" />
          <Stat value={analytics.cohort.assignmentsCount} label="Published assignments" />
          <Stat value={`${analytics.cohort.completionRate}%`} label="Submission completion" />
          <Stat value={analytics.cohort.averageScore !== null ? `${analytics.cohort.averageScore}%` : '—'} label="Cohort average score" />
          <Stat value={analytics.cohort.totalSubmissions} label="Submissions received" />
          <Stat value={analytics.alerts.length} label="Active alerts" />
        </div>
      </Card>

      <Card title={`Struggling-concept alerts (${analytics.alerts.length})`} subtitle="Generated when a student's or the cohort's average mastery on a concept falls below the threshold.">
        {analytics.alerts.length === 0 ? <Note tone="good">No struggling-concept alerts right now. All recorded mastery is above {analytics.strugglingThreshold}%.</Note> : (
          <ul className="clb-list">
            {analytics.alerts.map((alert, index) => (
              <li key={`${alert.type}-${alert.concept}-${alert.studentId ?? 'cohort'}-${index}`} className="clb-item">
                <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                  <div className="clb-row">
                    <Badge tone={alert.severity === 'high' ? 'bad' : 'warn'}>{alert.severity}</Badge>
                    <Badge tone={alert.type === 'cohort_struggling' ? 'warn' : 'accent'}>{alert.type === 'cohort_struggling' ? 'cohort' : 'student'}</Badge>
                    <span className="clb-item-title">{alert.concept}</span>
                  </div>
                  <span className="clb-mono" style={{ fontSize: 12, color: '#d99a8f' }}>{alert.mastery}%</span>
                </div>
                <div className="clb-item-meta">{alert.message}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Cohort concept mastery">
        {analytics.cohort.concepts.length === 0 ? <p className="clb-muted">No graded or peer-reviewed submissions yet. Mastery appears after submissions receive scores.</p> : (
          <div className="clb-bars">
            {analytics.cohort.concepts.map(concept => (
              <div key={concept.concept} className="clb-bar-row">
                <span className="clb-bar-label">{concept.concept}</span>
                <Progress value={concept.mastery} tone={concept.struggling ? 'warn' : 'good'} />
                <span className="clb-bar-value">{concept.mastery}% · {concept.attempts} attempt{concept.attempts === 1 ? '' : 's'}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title={`Students (${analytics.students.length})`}>
        {analytics.students.length === 0 ? <p className="clb-muted">No students (viewer accounts) are in this classroom yet.</p> : (
          <ul className="clb-list" style={{ maxHeight: 460 }}>
            {analytics.students.map(student => (
              <li key={student.userId} className="clb-item">
                <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                  <div className="clb-row" style={{ gap: 7 }}>
                    <Avatar name={student.displayName} />
                    <span className="clb-item-title">{student.displayName}</span>
                    <span className="clb-muted">@{student.username}</span>
                    {student.strugglingConcepts.length > 0 && <Badge tone="warn">{student.strugglingConcepts.length} struggling</Badge>}
                  </div>
                  <span className="clb-mono" style={{ fontSize: 12, color: 'var(--lm-ink, #f5f5f5)' }}>{student.averageScore !== null ? `${student.averageScore}%` : 'ungraded'}</span>
                </div>
                <div className="clb-row" style={{ marginTop: 6 }}>
                  <span className="clb-muted">Completion {student.completionRate}% ({student.submittedCount}/{analytics.cohort.assignmentsCount})</span>
                  <span className="clb-muted">· Graded {student.gradedCount}</span>
                </div>
                <div style={{ marginTop: 6 }}>
                  <Progress value={student.completionRate} tone={student.completionRate >= 80 ? 'good' : 'warn'} />
                </div>
                {student.concepts.length > 0 && (
                  <div className="clb-row" style={{ marginTop: 8 }}>
                    {student.concepts.map(concept => (
                      <span key={concept.concept} className="clb-chip">{concept.concept}: {concept.averageScore}%</span>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Assignments overview">
        <ul className="clb-list" style={{ maxHeight: 300 }}>
          {analytics.assignments.map(assignment => (
            <li key={assignment.id} className="clb-item">
              <div className="clb-item-title">
                {assignment.title}
                <Badge tone="cyan">{assignment.concept}</Badge>
                <Badge tone="neutral">{assignment.submissionCount} submitted · {assignment.gradedCount} scored</Badge>
                {assignment.averageScore !== null && <Badge tone="accent">avg {assignment.averageScore}%</Badge>}
              </div>
              <div className="clb-item-meta">{assignment.dueAt ? `Due ${fmt_datetime(assignment.dueAt)}` : 'No due date'}</div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
