'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ApiError,
  Avatar,
  Badge,
  Btn,
  Card,
  CollabStyles,
  Field,
  Note,
  api,
  error_message,
  type CollabUser,
} from './collab-kit';
import GroupsPanel from './GroupsPanel';
import DocsPanel from './DocsPanel';
import GraphsPanel from './GraphsPanel';
import DecksPanel from './DecksPanel';
import StudyPanel from './StudyPanel';
import VoicePanel from './VoicePanel';
import QuizPanel from './QuizPanel';
import ClassroomPanel from './ClassroomPanel';
import LibraryPanel from './LibraryPanel';
import ModerationPanel from './ModerationPanel';

const TABS = [
  { id: 'groups', label: 'Groups & Sharing' },
  { id: 'docs', label: 'Docs' },
  { id: 'graphs', label: 'Concept Graphs' },
  { id: 'decks', label: 'Shared Decks' },
  { id: 'study', label: 'Study Sessions' },
  { id: 'voice', label: 'Voice Rooms' },
  { id: 'quiz', label: 'Multiplayer Quiz' },
  { id: 'classroom', label: 'Classrooms' },
  { id: 'library', label: 'Public Library' },
  { id: 'moderation', label: 'Moderation' },
] as const;

type TabId = (typeof TABS)[number]['id'];

type MeResponse = {
  authenticated: boolean;
  user: CollabUser | null;
  suspended: boolean;
  suspendedReason: string | null;
  workspaceSession: boolean;
};

export default function CollabPage() {
  const [tab, setTab] = useState<TabId>('groups');
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authError, setAuthError] = useState('');
  const [busy, setBusy] = useState(false);

  const load_me = useCallback(async () => {
    try {
      const data = await api<MeResponse>('auth/me');
      setMe(data);
    } catch (err) {
      setMe({ authenticated: false, user: null, suspended: false, suspendedReason: null, workspaceSession: false });
      setAuthError(error_message(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load_me();
  }, [load_me]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const requested = params.get('tab');
      if (requested && TABS.some(item => item.id === requested)) setTab(requested as TabId);
    } catch {
      // ignore URL parsing issues
    }
  }, []);

  const submit_auth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthError('');
    if (!username.trim() || !password) {
      setAuthError('Username and password are required.');
      return;
    }
    setBusy(true);
    try {
      if (authMode === 'register') {
        await api('auth/register', { body: { username: username.trim(), password, ...(displayName.trim() ? { displayName: displayName.trim() } : {}) } });
      } else {
        await api('auth/login', { body: { username: username.trim(), password } });
      }
      setPassword('');
      await load_me();
    } catch (err) {
      setAuthError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    try {
      await api('auth/logout', { method: 'POST', body: {} });
    } catch {
      // clearing local state is still safe
    }
    setMe({ authenticated: false, user: null, suspended: false, suspendedReason: null, workspaceSession: Boolean(me?.workspaceSession) });
  };

  const user = me?.authenticated && me.user ? me.user : null;

  return (
    <div className="clb-page">
      <CollabStyles />
      <header className="clb-head">
        <div>
          <span className="clb-kicker">Collaboration &amp; Classrooms</span>
          <h1 className="clb-title">Shared study, live rooms, real access control</h1>
          <p className="clb-sub">
            Real accounts with salted password hashing, ownership and ACL checks on every resource, content moderation before sharing, collaborative notes and graphs, shared decks with private FSRS schedules, multiplayer quizzes, classrooms, peer review and moderated voice rooms.
          </p>
        </div>
        <div className="clb-head-actions">
          {user ? (
            <>
              <span className="clb-userpill">
                <Avatar name={user.displayName} />
                <b>{user.displayName}</b>
                <Badge tone={user.role === 'admin' ? 'bad' : user.role === 'moderator' ? 'accent' : 'neutral'}>{user.role}</Badge>
              </span>
              <Btn size="sm" onClick={() => void logout()}>Sign out</Btn>
            </>
          ) : (
            <span className="clb-userpill">
              <span className="clb-dot" style={{ background: me?.workspaceSession ? '#3de08a' : '#555' }} />
              {me?.workspaceSession ? 'Local workspace session active' : 'Local mode'}
            </span>
          )}
        </div>
      </header>

      {loading ? (
        <Card><p className="clb-muted">Checking collaboration session…</p></Card>
      ) : !user ? (
        <AuthGate
          suspended={Boolean(me?.suspended)}
          suspendedReason={me?.suspendedReason ?? null}
          authMode={authMode}
          setAuthMode={mode => { setAuthMode(mode); setAuthError(''); }}
          username={username}
          setUsername={setUsername}
          password={password}
          setPassword={setPassword}
          displayName={displayName}
          setDisplayName={setDisplayName}
          error={authError}
          busy={busy}
          onSubmit={submit_auth}
          onLogout={() => void logout()}
        />
      ) : (
        <>
          <div className="clb-tabs" role="tablist" aria-label="Collaboration sections">
            {TABS.map(item => (
              <button
                key={item.id}
                type="button"
                role="tab"
                className="clb-tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {tab === 'groups' && <GroupsPanel user={user} />}
          {tab === 'docs' && <DocsPanel user={user} />}
          {tab === 'graphs' && <GraphsPanel user={user} />}
          {tab === 'decks' && <DecksPanel user={user} />}
          {tab === 'study' && <StudyPanel user={user} />}
          {tab === 'voice' && <VoicePanel user={user} />}
          {tab === 'quiz' && <QuizPanel user={user} />}
          {tab === 'classroom' && <ClassroomPanel user={user} />}
          {tab === 'library' && <LibraryPanel user={user} />}
          {tab === 'moderation' && <ModerationPanel user={user} />}
        </>
      )}
    </div>
  );
}

function AuthGate({
  suspended,
  suspendedReason,
  authMode,
  setAuthMode,
  username,
  setUsername,
  password,
  setPassword,
  displayName,
  setDisplayName,
  error,
  busy,
  onSubmit,
  onLogout,
}: {
  suspended: boolean;
  suspendedReason: string | null;
  authMode: 'login' | 'register';
  setAuthMode: (mode: 'login' | 'register') => void;
  username: string;
  setUsername: (value: string) => void;
  password: string;
  setPassword: (value: string) => void;
  displayName: string;
  setDisplayName: (value: string) => void;
  error: string;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onLogout: () => void;
}) {
  return (
    <div className="clb-auth-wrap">
      <Card title="Sign in to collaborate" subtitle="Your local PageLM workspace continues to work without signing in. Sharing, groups, classrooms, multiplayer rooms and the public library require an authenticated account.">
        <div className="clb-auth-tabs" role="tablist" aria-label="Authentication mode">
          <button type="button" role="tab" className="clb-auth-tab" aria-selected={authMode === 'login'} onClick={() => setAuthMode('login')}>Sign in</button>
          <button type="button" role="tab" className="clb-auth-tab" aria-selected={authMode === 'register'} onClick={() => setAuthMode('register')}>Create account</button>
        </div>
        {suspended && (
          <div className="clb-col" style={{ marginBottom: 12 }}>
            <Note tone="bad">
              Account suspended{suspendedReason ? `: ${suspendedReason}` : '.'} Sign out or contact a moderator.
            </Note>
            <div><Btn size="sm" onClick={onLogout}>Sign out</Btn></div>
          </div>
        )}
        <form className="clb-col" onSubmit={onSubmit}>
          <Field label="Username" hint="3–32 characters: letters, numbers, dot, dash or underscore.">
            <input
              className="clb-input"
              value={username}
              autoComplete="username"
              maxLength={64}
              placeholder="e.g. ada.lovelace"
              disabled={busy}
              onChange={event => setUsername(event.target.value)}
            />
          </Field>
          <Field label="Password" hint="At least 8 characters. Stored as a salted scrypt hash.">
            <input
              className="clb-input"
              type="password"
              value={password}
              autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
              maxLength={200}
              placeholder="••••••••"
              disabled={busy}
              onChange={event => setPassword(event.target.value)}
            />
          </Field>
          {authMode === 'register' && (
            <Field label="Display name (optional)">
              <input
                className="clb-input"
                value={displayName}
                maxLength={60}
                placeholder="Shown on shared content and leaderboards"
                disabled={busy}
                onChange={event => setDisplayName(event.target.value)}
              />
            </Field>
          )}
          {error && <Note tone="bad">{error}</Note>}
          <div className="clb-row">
            <Btn variant="primary" type="submit" disabled={busy}>
              {busy ? 'Please wait…' : authMode === 'register' ? 'Create account' : 'Sign in'}
            </Btn>
            <span className="clb-hint">Cookies are HttpOnly + SameSite=Strict.</span>
          </div>
        </form>
      </Card>
      <div className="clb-col">
        <Card title="What unlocks after sign-in" subtitle="Everything is gated by server-side ownership, role and moderation checks.">
          <ul className="clb-feature-list">
            <li className="clb-feature"><b>Private study groups</b>Explicit viewer/editor roles, expiring and revocable invite codes.</li>
            <li className="clb-feature"><b>Shareable notebooks</b>Share owned notebooks, sources, artifacts, docs, graphs and decks with revoke.</li>
            <li className="clb-feature"><b>Live docs &amp; graphs</b>Revision-locked OT merge, presence cursors and contributor attribution.</li>
            <li className="clb-feature"><b>Shared decks</b>Fork or subscribe to decks while your FSRS schedule stays private.</li>
            <li className="clb-feature"><b>Group micro-sessions</b>Synchronized Pomodoro timer, goals and progress check-ins.</li>
            <li className="clb-feature"><b>WebRTC voice rooms</b>Authenticated signaling with mute and kick moderation controls.</li>
            <li className="clb-feature"><b>Multiplayer quizzes</b>Room codes, synchronized timed rounds, live leaderboards and concept breakdowns.</li>
            <li className="clb-feature"><b>Classrooms</b>Rosters, assignments, anonymous rubric peer review, overrides and mastery alerts.</li>
            <li className="clb-feature"><b>Moderated library</b>Courses, decks and templates pass content moderation before going public.</li>
            <li className="clb-feature"><b>Safety pipeline</b>Abuse filter, report queue, takedown/quarantine/suspend and audit log.</li>
          </ul>
        </Card>
        <Note tone="info">
          The first account created on this PageLM installation becomes the platform administrator so local owners can manage moderation. Ensure you start PageLM from a trusted local origin.
        </Note>
      </div>
    </div>
  );
}

export const CollabApiError = ApiError;
