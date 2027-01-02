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
  usePoll,
  type CollabUser,
  type GroupOption,
} from './collab-kit';

type RoomSummary = {
  id: string;
  code: string;
  title: string;
  description: string;
  state: 'lobby' | 'active' | 'ended';
  hostId: string;
  isHost: boolean;
  questionCount: number;
  playerCount: number;
  moderationState: string;
  createdAt: number;
  updatedAt: number;
};
type LeaderboardEntry = { rank: number; userId: string; displayName: string; score: number; joinedAt: number; answeredCurrent: boolean };
type QuestionView = { id: string; ordinal: number; prompt: string; options: string[]; concept: string; startedAt: number; endsAt: number; remainingMs: number; durationMs: number };
type QuestionReview = {
  id: string;
  ordinal: number;
  prompt: string;
  options: string[];
  correctIndex: number;
  concept: string;
  explanation: string;
  answered: number;
  correctCount: number;
  accuracy: number;
  myAnswer: { choice: number | null; correct: boolean; points: number; elapsedMs: number } | null;
};
type Breakdown = {
  concepts: { concept: string; attempts: number; correct: number; accuracy: number }[];
  players: { userId: string; displayName: string; concepts: { concept: string; correct: number; total: number; accuracy: number }[]; weakConcepts: string[] }[];
};
type QuizState = {
  room: {
    id: string;
    code: string;
    title: string;
    description: string;
    state: 'lobby' | 'active' | 'ended';
    hostId: string;
    hostName: string;
    questionCount: number;
    questionDurationMs: number;
    currentIndex: number;
    startedAt: number | null;
    endedAt: number | null;
    moderationState: string;
    serverNow: number;
  };
  players: LeaderboardEntry[];
  currentQuestion: QuestionView | null;
  lastQuestion: QuestionReview | null;
  myAnswerCurrent: { choice: number; answeredAt: number } | null;
  breakdown: Breakdown | null;
  review: QuestionReview[] | null;
};

type DraftQuestion = { prompt: string; options: string[]; correctIndex: number; concept: string; explanation: string };

const blank_question = (): DraftQuestion => ({
  prompt: '',
  options: ['', '', '', ''],
  correctIndex: 0,
  concept: '',
  explanation: '',
});

const demo_questions = (): DraftQuestion[] => [
  { prompt: 'What is 2x when x = 5?', options: ['7', '10', '12', '25'], correctIndex: 1, concept: 'Algebra', explanation: 'Double 5 to get 10.' },
  { prompt: 'Which gas do plants absorb for photosynthesis?', options: ['Oxygen', 'Nitrogen', 'Carbon dioxide', 'Helium'], correctIndex: 2, concept: 'Biology', explanation: 'Plants take in CO₂ and release oxygen.' },
];

const STATE_TONE: Record<string, 'good' | 'warn' | 'accent'> = { lobby: 'accent', active: 'good', ended: 'warn' };

export default function QuizPanel({ user }: { user: CollabUser }) {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [screen, setScreen] = useState<'rooms' | 'game'>('rooms');
  const [state, setState] = useState<QuizState | null>(null);
  const [fetchedAt, setFetchedAt] = useState(Date.now());
  const [nowMs, setNowMs] = useState(Date.now());
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [durationSeconds, setDurationSeconds] = useState('20');
  const [groupId, setGroupId] = useState('');
  const [questions, setQuestions] = useState<DraftQuestion[]>([blank_question()]);
  const [joinCode, setJoinCode] = useState('');
  const [displayName, setDisplayName] = useState('');

  const apply_state = useCallback((next: QuizState) => {
    setState(next);
    setFetchedAt(Date.now());
    setNowMs(Date.now());
  }, []);

  const load_rooms = useCallback(async () => {
    try {
      const data = await api<{ rooms: RoomSummary[] }>('quiz-rooms');
      setRooms(data.rooms);
    } catch (err) {
      setError(error_message(err));
    }
  }, []);

  useEffect(() => {
    void load_rooms();
    void (async () => {
      try {
        const data = await api<{ groups: GroupOption[] }>('groups');
        setGroups(data.groups);
      } catch {
        setGroups([]);
      }
    })();
  }, [load_rooms]);

  useEffect(() => {
    if (!state) return;
    const timer = setInterval(() => setNowMs(Date.now()), 200);
    return () => clearInterval(timer);
  }, [state]);

  const code = state?.room.code ?? null;

  const refresh_state = useCallback(async (quiet = false) => {
    if (!code) return;
    try {
      const data = await api<{ state: QuizState }>(`quiz-rooms/${code}`);
      apply_state(data.state);
    } catch (err) {
      if (!quiet) setError(error_message(err));
    }
  }, [code, apply_state]);

  usePoll(() => refresh_state(true), 1100, Boolean(code && state && state.room.state !== 'ended'));

  const open_room = async (room: RoomSummary) => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const data = await api<{ state: QuizState }>(`quiz-rooms/${room.code}`);
      apply_state(data.state);
      setScreen('game');
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const create_room = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    const payload_questions = questions.map((question, index) => {
      const options: string[] = [];
      let correctIndex = 0;
      question.options.forEach((option, optionIndex) => {
        const clean = option.trim();
        if (!clean) return;
        if (optionIndex === question.correctIndex) correctIndex = options.length;
        options.push(clean);
      });
      return {
        prompt: question.prompt.trim(),
        options,
        correctIndex,
        concept: question.concept.trim() || 'General',
        explanation: question.explanation.trim(),
        index,
      };
    });
    if (payload_questions.some(question => !question.prompt || question.options.length < 2)) {
      setError('Every question needs a prompt and at least two filled options.');
      return;
    }
    setBusy(true);
    void (async () => {
      try {
        const data = await api<{ state: QuizState }>('quiz-rooms', {
          body: {
            title: title.trim(),
            description: description.trim(),
            durationSeconds: Number(durationSeconds),
            questions: payload_questions.map(({ index, ...question }) => { void index; return question; }),
            ...(groupId ? { groupId } : {}),
          },
        });
        setTitle('');
        setDescription('');
        setQuestions([blank_question()]);
        apply_state(data.state);
        setScreen('game');
        await load_rooms();
      } catch (err) {
        setError(error_message(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  const join_room = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    void (async () => {
      try {
        const data = await api<{ state: QuizState }>('quiz-rooms/join', {
          body: { code: joinCode.trim().toUpperCase(), ...(displayName.trim() ? { displayName: displayName.trim() } : {}) },
        });
        setJoinCode('');
        apply_state(data.state);
        setScreen('game');
        await load_rooms();
      } catch (err) {
        setError(error_message(err));
      } finally {
        setBusy(false);
      }
    })();
  };

  const start_game = async () => {
    if (!state) return;
    setError('');
    setBusy(true);
    try {
      const data = await api<{ state: QuizState }>(`quiz-rooms/${state.room.code}/start`, { body: {} });
      apply_state(data.state);
    } catch (err) {
      setError(error_message(err));
    } finally {
      setBusy(false);
    }
  };

  const answer = async (choice: number) => {
    if (!state?.currentQuestion) return;
    setError('');
    setBusy(true);
    try {
      await api(`quiz-rooms/${state.room.code}/answer`, { body: { questionId: state.currentQuestion.id, choice } });
      await refresh_state(true);
    } catch (err) {
      setError(error_message(err));
      await refresh_state(true);
    } finally {
      setBusy(false);
    }
  };

  const back_to_rooms = () => {
    setScreen('rooms');
    setState(null);
    setNotice('');
    void load_rooms();
  };

  const update_question = (index: number, patch: Partial<DraftQuestion>) => {
    setQuestions(prev => prev.map((question, itemIndex) => itemIndex === index ? { ...question, ...patch } : question));
  };

  const update_option = (qIndex: number, optionIndex: number, value: string) => {
    setQuestions(prev => prev.map((question, index) => {
      if (index !== qIndex) return question;
      const options = question.options.map((option, i) => i === optionIndex ? value : option);
      return { ...question, options };
    }));
  };

  const timer_remaining = state?.currentQuestion
    ? Math.max(0, state.currentQuestion.remainingMs - Math.max(0, nowMs - fetchedAt))
    : 0;
  const timer_pct = state?.currentQuestion
    ? Math.max(0, Math.min(100, (timer_remaining / Math.max(1, state.currentQuestion.durationMs)) * 100))
    : 0;

  if (screen === 'game' && state) {
    const myId = user.id;
    const isHost = state.room.hostId === myId;
    const options = state.currentQuestion?.options ?? [];
    const isRevealed = state.room.state === 'ended';
    return (
      <div className="clb-col">
        {error && <Note tone="bad">{error}</Note>}
        {notice && <Note tone="good">{notice}</Note>}
        <Card
          title={state.room.title}
          subtitle={state.room.description || `Hosted by ${state.room.hostName}`}
          actions={<>
            <Badge tone={STATE_TONE[state.room.state]}>{state.room.state}</Badge>
            <Btn size="sm" onClick={back_to_rooms}>Back to rooms</Btn>
          </>}
        >
          <div className="clb-row" style={{ justifyContent: 'space-between' }}>
            <span className="clb-muted">Room code <b className="clb-mono" style={{ color: 'var(--clb-accent)', letterSpacing: '.12em' }}>{state.room.code}</b> · {state.room.questionCount} questions · {Math.round(state.room.questionDurationMs / 1000)}s per question</span>
            <CopyId value={state.room.code} />
          </div>
        </Card>
        <div className="clb-grid clb-grid-main">
          <div className="clb-col">
            {state.room.state === 'lobby' && (
              <Card title="Lobby" subtitle="Share the room code with classmates, then start when everyone has joined.">
                <div style={{ textAlign: 'center', padding: '12px 0 18px' }}>
                  <p className="clb-muted" style={{ marginBottom: 6 }}>Join code</p>
                  <p className="clb-quiz-code clb-mono">{state.room.code}</p>
                </div>
                <ul className="clb-list" style={{ maxHeight: 240 }}>
                  {state.players.map(player => (
                    <li key={player.userId} className="clb-item">
                      <div className="clb-row">
                        <Avatar name={player.displayName} />
                        <span className="clb-item-title">{player.displayName}</span>
                        {player.userId === state.room.hostId && <Badge tone="accent">host</Badge>}
                        {player.userId === myId && <Badge tone="cyan">you</Badge>}
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="clb-row" style={{ marginTop: 12, justifyContent: 'center' }}>
                  {isHost ? (
                    <Btn variant="primary" disabled={busy || state.players.length < 1} onClick={() => void start_game()}>Start quiz</Btn>
                  ) : (
                    <span className="clb-muted">Waiting for host {state.room.hostName} to start the game…</span>
                  )}
                </div>
              </Card>
            )}

            {state.room.state === 'active' && state.currentQuestion && (
              <Card
                title={`Question ${state.currentQuestion.ordinal + 1} of ${state.room.questionCount}`}
                subtitle={`Concept: ${state.currentQuestion.concept}`}
                actions={<Badge tone="cyan">{Math.ceil(timer_remaining / 1000)}s</Badge>}
              >
                <Progress value={timer_pct} tone={timer_pct < 25 ? 'warn' : 'good'} />
                <h3 style={{ margin: '16px 0 12px', fontSize: 18, lineHeight: 1.35, color: 'var(--lm-ink, #f5f5f5)', letterSpacing: '-.015em' }}>{state.currentQuestion.prompt}</h3>
                <div className="clb-col">
                  {options.map((option, index) => {
                    const picked = state.myAnswerCurrent?.choice === index;
                    const locked = Boolean(state.myAnswerCurrent);
                    return (
                      <button
                        key={`${state.currentQuestion!.id}-${index}`}
                        type="button"
                        className="clb-option"
                        data-picked={picked}
                        disabled={busy || locked}
                        onClick={() => void answer(index)}
                      >
                        <span className="clb-option-key">{String.fromCharCode(65 + index)}</span>
                        <span>{option}</span>
                        {picked && <Badge tone="cyan">your answer</Badge>}
                      </button>
                    );
                  })}
                </div>
                {state.myAnswerCurrent && (
                  <Note tone="info">Answer locked in. Results and the next question reveal when the round timer ends.</Note>
                )}
                {state.lastQuestion && <QuestionRevealCard question={state.lastQuestion} />}
              </Card>
            )}

            {state.room.state === 'ended' && state.breakdown && (
              <>
                <Card title="Final leaderboard">
                  <ol className="clb-list" style={{ maxHeight: 320 }}>
                    {state.players.map(player => (
                      <li key={player.userId} className="clb-item">
                        <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                          <div className="clb-row" style={{ gap: 8 }}>
                            <Badge tone={player.rank === 1 ? 'accent' : player.rank === 2 ? 'cyan' : 'neutral'}>#{player.rank}</Badge>
                            <Avatar name={player.displayName} />
                            <span className="clb-item-title">{player.displayName}</span>
                            {player.userId === myId && <Badge tone="cyan">you</Badge>}
                          </div>
                          <span className="clb-mono" style={{ fontSize: 13, color: 'var(--lm-ink, #f5f5f5)' }}>{player.score} pts</span>
                        </div>
                      </li>
                    ))}
                  </ol>
                </Card>
                <Card title="Post-game concept breakdown" subtitle="See which concepts the room mastered and where each player needs review.">
                  <div className="clb-col">
                    <span className="clb-label">Cohort accuracy by concept</span>
                    <div className="clb-bars">
                      {state.breakdown.concepts.map(item => (
                        <div key={item.concept} className="clb-bar-row">
                          <span className="clb-bar-label">{item.concept}</span>
                          <Progress value={item.accuracy} tone={item.accuracy >= 60 ? 'good' : 'warn'} />
                          <span className="clb-bar-value">{item.accuracy}% · {item.correct}/{item.attempts}</span>
                        </div>
                      ))}
                    </div>
                    <hr className="clb-divider" />
                    <span className="clb-label">Per-player breakdown</span>
                    <ul className="clb-list" style={{ maxHeight: 240 }}>
                      {state.breakdown.players.map(player => (
                        <li key={player.userId} className="clb-item">
                          <div className="clb-item-title">{player.displayName} {player.userId === myId && <Badge tone="cyan">you</Badge>}</div>
                          <div className="clb-item-meta">
                            {player.concepts.map(item => `${item.concept}: ${item.correct}/${item.total} (${item.accuracy}%)`).join(' · ') || 'No answers recorded'}
                          </div>
                          {player.weakConcepts.length > 0 && (
                            <div className="clb-row" style={{ marginTop: 6 }}>
                              <span className="clb-muted">Needs review:</span>
                              {player.weakConcepts.map(concept => <Badge key={concept} tone="warn">{concept}</Badge>)}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                </Card>
                {state.review && (
                  <Card title="Question review">
                    <div className="clb-col">
                      {state.review.map(question => <QuestionRevealCard key={question.id} question={question} />)}
                    </div>
                  </Card>
                )}
              </>
            )}
          </div>

          <div className="clb-col">
            <Card title={`Live leaderboard (${state.players.length})`} subtitle="Scores update as answers are accepted. Correctness is revealed only after each timed round closes.">
              <ol className="clb-list" style={{ maxHeight: 420 }}>
                {state.players.map(player => (
                  <li key={player.userId} className="clb-item">
                    <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                      <div className="clb-row" style={{ gap: 7 }}>
                        <Badge tone={player.rank === 1 ? 'accent' : 'neutral'}>#{player.rank}</Badge>
                        <Avatar name={player.displayName} />
                        <span className="clb-item-title">{player.displayName}</span>
                        {player.userId === myId && <Badge tone="cyan">you</Badge>}
                        {state.room.state === 'active' && player.answeredCurrent && <Badge tone="good">answered</Badge>}
                      </div>
                      <span className="clb-mono" style={{ fontSize: 12.5, color: 'var(--lm-ink, #f5f5f5)' }}>{player.score}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
            {state.room.state === 'active' && state.lastQuestion && (
              <Card title="Last round result">
                <QuestionRevealCard question={state.lastQuestion} />
              </Card>
            )}
            {state.room.state === 'ended' && (
              <Card title="Game complete" subtitle={`Ended ${fmt_datetime(state.room.endedAt)}`}>
                <p className="clb-muted">Concept mastery and weak areas are on the left. Start a new lobby from the rooms view to play again.</p>
                <div className="clb-row" style={{ marginTop: 10 }}>
                  <Btn variant="primary" onClick={back_to_rooms}>Back to rooms</Btn>
                </div>
              </Card>
            )}
          </div>
        </div>
        <span className="clb-muted" style={{ display: 'none' }}>{isRevealed ? 'revealed' : 'live'}</span>
      </div>
    );
  }

  return (
    <div className="clb-col">
      {error && <Note tone="bad">{error}</Note>}
      {notice && <Note tone="good">{notice}</Note>}
      <div className="clb-grid clb-grid-main">
        <div className="clb-col">
          <Card title="Multiplayer quiz rooms" subtitle="Host a synchronized timed quiz with a room code, lobby, live leaderboard and post-game concept breakdown. Questions pass moderation before the room is created.">
            <div className="clb-col">
              <Field label="Join with room code">
                <form className="clb-row" onSubmit={join_room} style={{ alignItems: 'flex-end' }}>
                  <input className="clb-input clb-mono" value={joinCode} maxLength={12} placeholder="ABC123" disabled={busy} onChange={event => setJoinCode(event.target.value.toUpperCase())} />
                  <input className="clb-input" value={displayName} maxLength={40} placeholder="Display name (optional)" disabled={busy} onChange={event => setDisplayName(event.target.value)} style={{ maxWidth: 190 }} />
                  <Btn variant="good" type="submit" disabled={busy || joinCode.trim().length < 4}>Join room</Btn>
                </form>
              </Field>
              <hr className="clb-divider" />
              <span className="clb-label">Your rooms</span>
              <ul className="clb-list" style={{ maxHeight: 230 }}>
                {rooms.length === 0 && <li><Empty title="No quiz rooms yet"><p>Create one below or enter a room code from a host.</p></Empty></li>}
                {rooms.map(room => (
                  <li key={room.id}>
                    <button type="button" className="clb-item clb-click" onClick={() => void open_room(room)} disabled={busy}>
                      <div className="clb-item-title">
                        {room.title}
                        <Badge tone={STATE_TONE[room.state]}>{room.state}</Badge>
                        <Badge tone="cyan">{room.questionCount} Q</Badge>
                        <Badge>{room.playerCount} player{room.playerCount === 1 ? '' : 's'}</Badge>
                        {room.isHost && <Badge tone="accent">host</Badge>}
                      </div>
                      <div className="clb-item-meta">code <span className="clb-mono">{room.code}</span> · updated {fmt_datetime(room.updatedAt)}</div>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </Card>

          <Card title="Create a quiz room" subtitle="Duration applies to every question. Correctness is hidden while a question is active and revealed when the timed round advances.">
            <form className="clb-col" onSubmit={create_room}>
              <div className="clb-row">
                <Field label="Quiz title">
                  <input className="clb-input" value={title} maxLength={120} placeholder="e.g. Friday Biology Rapid Round" disabled={busy} onChange={event => setTitle(event.target.value)} />
                </Field>
                <Field label="Seconds per question">
                  <input className="clb-input" type="number" min={3} max={600} value={durationSeconds} disabled={busy} onChange={event => setDurationSeconds(event.target.value)} />
                </Field>
                <Field label="Study group (optional)">
                  <select className="clb-select" value={groupId} disabled={busy} onChange={event => setGroupId(event.target.value)}>
                    <option value="">Open room</option>
                    {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Description (optional)">
                <input className="clb-input" value={description} maxLength={1000} placeholder="Topic or instructions" disabled={busy} onChange={event => setDescription(event.target.value)} />
              </Field>
              <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                <span className="clb-label">Questions ({questions.length})</span>
                <div className="clb-row">
                  <Btn size="sm" disabled={busy} onClick={() => setQuestions(demo_questions())}>Use demo questions</Btn>
                  <Btn size="sm" disabled={busy || questions.length >= 50} onClick={() => setQuestions(prev => [...prev, blank_question()])}>Add question</Btn>
                </div>
              </div>
              <div className="clb-col">
                {questions.map((question, qIndex) => (
                  <div key={qIndex} className="clb-item clb-col">
                    <div className="clb-row" style={{ justifyContent: 'space-between' }}>
                      <span className="clb-label">Question {qIndex + 1}</span>
                      {questions.length > 1 && <Btn size="sm" variant="danger" disabled={busy} onClick={() => setQuestions(prev => prev.filter((_, index) => index !== qIndex))}>Remove</Btn>}
                    </div>
                    <Field label="Prompt">
                      <input className="clb-input" value={question.prompt} maxLength={500} placeholder="Question text" disabled={busy} onChange={event => update_question(qIndex, { prompt: event.target.value })} />
                    </Field>
                    <div className="clb-col" style={{ gap: 6 }}>
                      <span className="clb-label">Options — select the correct answer</span>
                      {question.options.map((option, optionIndex) => (
                        <div key={optionIndex} className="clb-row" style={{ gap: 7 }}>
                          <label className="clb-row" style={{ gap: 5, flex: '0 0 auto', cursor: 'pointer' }}>
                            <input
                              type="radio"
                              name={`correct-${qIndex}`}
                              checked={question.correctIndex === optionIndex}
                              disabled={busy}
                              onChange={() => update_question(qIndex, { correctIndex: optionIndex })}
                            />
                            <span className="clb-mono" style={{ fontSize: 10.5, color: 'var(--clb-accent)' }}>{String.fromCharCode(65 + optionIndex)}</span>
                          </label>
                          <input className="clb-input" value={option} maxLength={200} placeholder={optionIndex < 2 ? 'Required option' : 'Option (leave blank to omit)'} disabled={busy} onChange={event => update_option(qIndex, optionIndex, event.target.value)} />
                        </div>
                      ))}
                    </div>
                    <div className="clb-row">
                      <Field label="Concept">
                        <input className="clb-input" value={question.concept} maxLength={80} placeholder="e.g. Algebra" disabled={busy} onChange={event => update_question(qIndex, { concept: event.target.value })} />
                      </Field>
                      <Field label="Explanation shown after reveal">
                        <input className="clb-input" value={question.explanation} maxLength={500} placeholder="Why the answer is correct" disabled={busy} onChange={event => update_question(qIndex, { explanation: event.target.value })} />
                      </Field>
                    </div>
                  </div>
                ))}
              </div>
              <div className="clb-row clb-row-end">
                <Btn variant="primary" type="submit" disabled={busy || !title.trim() || questions.length === 0}>Create quiz room</Btn>
              </div>
            </form>
          </Card>
        </div>
        <div className="clb-col">
          <Card title="How multiplayer quizzes work">
            <ul className="clb-feature-list" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
              <li className="clb-feature"><b>Lobby &amp; room code</b>Host creates the room; players join with the six-character code and display name.</li>
              <li className="clb-feature"><b>Synchronized timed rounds</b>The server owns the question clock; when a round ends every client advances to the same question and reveals the previous answer.</li>
              <li className="clb-feature"><b>Speed-aware scoring</b>Correct answers earn 100 points plus up to 50 speed bonus; wrong answers earn zero.</li>
              <li className="clb-feature"><b>Live leaderboard</b>Players are ranked by total score and show whether they locked in an answer for the active question.</li>
              <li className="clb-feature"><b>Concept breakdown</b>After the game, see cohort accuracy by concept, per-player weak concepts and a full question review.</li>
            </ul>
          </Card>
        </div>
      </div>
      <span className="clb-muted" style={{ display: 'none' }}>{user.id}</span>
    </div>
  );
}

function QuestionRevealCard({ question }: { question: QuestionReview }) {
  return (
    <div className="clb-item" style={{ marginTop: 10 }}>
      <div className="clb-item-title">
        Q{question.ordinal + 1} · {question.concept}
        <Badge tone="neutral">{question.answered} answered · {question.accuracy}% correct</Badge>
      </div>
      <p style={{ margin: '6px 0', fontSize: 12.5, color: 'var(--lm-ink-soft, #b5b5b5)', lineHeight: 1.5 }}>{question.prompt}</p>
      <div className="clb-col" style={{ gap: 4 }}>
        {question.options.map((option, index) => {
          const correct = index === question.correctIndex;
          const mine = question.myAnswer?.choice === index;
          return (
            <div key={index} className="clb-row" style={{ gap: 6, fontSize: 12, color: correct ? '#a9c9a4' : mine ? '#d99a8f' : '#858585' }}>
              <span className="clb-mono" style={{ fontSize: 10.5 }}>{String.fromCharCode(65 + index)}</span>
              <span>{option}</span>
              {correct && <Badge tone="good">correct</Badge>}
              {mine && <Badge tone={question.myAnswer?.correct ? 'good' : 'bad'}>{question.myAnswer?.correct ? `+${question.myAnswer.points} pts` : 'your pick'}</Badge>}
            </div>
          );
        })}
      </div>
      {question.explanation && <p className="clb-muted" style={{ marginTop: 6 }}>Why: {question.explanation}</p>}
      {question.myAnswer && (
        <div className="clb-item-meta">Your answer: {question.myAnswer.choice === null ? 'none' : String.fromCharCode(65 + question.myAnswer.choice)} · {question.myAnswer.correct ? 'correct' : 'incorrect'} · {question.myAnswer.points} pts · {Math.round(question.myAnswer.elapsedMs / 100) / 10}s</div>
      )}
    </div>
  );
}
