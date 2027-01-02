import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { bad_request, conflict, forbidden, not_found } from './errors.ts';
import { new_id, parse_json, with_db, with_tx } from './db.ts';
import {
  group_role,
  is_platform_moderator,
  require_active,
  require_group_editor,
} from './acl.ts';
import { assert_content_approved, record_audit } from './moderation.ts';
import { enforce_rate_limit } from './rate-limit.ts';
import type { PublicUser } from './auth.ts';
import { is_object, is_uuid, object_input, read_int, read_optional_string, read_string, sanitize_inline } from './validate.ts';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const MAX_QUESTIONS = 50;
const BASE_POINTS = 100;
const SPEED_BONUS = 50;

type QuizRoomRow = {
  id: string;
  code: string;
  host_id: string;
  group_id: string | null;
  title: string;
  description: string;
  question_duration_ms: number;
  state: 'lobby' | 'active' | 'ended';
  current_index: number;
  question_started_at: number | null;
  question_ends_at: number | null;
  moderation_state: string;
  created_at: number;
  updated_at: number;
  started_at: number | null;
  ended_at: number | null;
};

type QuizQuestionRow = {
  id: string;
  room_id: string;
  ordinal: number;
  prompt: string;
  options_json: string;
  correct_index: number;
  concept: string;
  explanation: string;
};

type QuizPlayerRow = {
  room_id: string;
  user_id: string;
  display_name: string;
  joined_at: number;
  total_score: number;
  last_seen: number;
};

type QuestionInput = {
  prompt: string;
  options: string[];
  correctIndex: number;
  concept: string;
  explanation: string;
};

export type QuizRoomSummary = {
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

export type QuizLeaderboardEntry = {
  rank: number;
  userId: string;
  displayName: string;
  score: number;
  joinedAt: number;
  answeredCurrent: boolean;
};

export type QuizQuestionView = {
  id: string;
  ordinal: number;
  prompt: string;
  options: string[];
  concept: string;
  startedAt?: number;
  endsAt?: number;
  remainingMs?: number;
  durationMs?: number;
};

export type QuizQuestionReview = {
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

export type QuizConceptBreakdown = {
  concepts: { concept: string; attempts: number; correct: number; accuracy: number }[];
  players: {
    userId: string;
    displayName: string;
    concepts: { concept: string; correct: number; total: number; accuracy: number }[];
    weakConcepts: string[];
  }[];
};

export type QuizRoomState = {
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
  players: QuizLeaderboardEntry[];
  currentQuestion: QuizQuestionView | null;
  lastQuestion: QuizQuestionReview | null;
  myAnswerCurrent: { choice: number; answeredAt: number } | null;
  breakdown: QuizConceptBreakdown | null;
  review: QuizQuestionReview[] | null;
};

const generate_code = (db: DatabaseSync): string => {
  for (let attempt = 0; attempt < 25; attempt++) {
    const bytes = randomBytes(CODE_LENGTH);
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    if (!db.prepare('select 1 from quiz_rooms where code = ?').get(code)) return code;
  }
  throw new Error('unable to allocate quiz room code');
};

const load_questions = (db: DatabaseSync, roomId: string): (QuizQuestionRow & { options: string[] })[] => {
  const rows = db.prepare('select * from quiz_questions where room_id = ? order by ordinal asc').all(roomId) as QuizQuestionRow[];
  return rows.map(row => ({ ...row, options: parse_json<string[]>(row.options_json, []) }));
};

const question_view = (question: QuizQuestionRow & { options: string[] }, reveal = false): QuizQuestionView | QuizQuestionReview => {
  const base = { id: question.id, ordinal: question.ordinal, prompt: question.prompt, options: question.options, concept: question.concept };
  if (!reveal) return base;
  return { ...base, correctIndex: question.correct_index, explanation: question.explanation, answered: 0, correctCount: 0, accuracy: 0, myAnswer: null };
};

const advance_if_due = (db: DatabaseSync, room: QuizRoomRow, now: number): QuizRoomRow => {
  if (room.state !== 'active' || room.question_ends_at === null) return room;
  const count = Number((db.prepare('select count(*) as n from quiz_questions where room_id = ?').get(room.id) as { n?: number })?.n ?? 0);
  if (count === 0) return room;
  let state: QuizRoomRow['state'] = room.state;
  let index = room.current_index;
  let started = room.question_started_at;
  let ends = Number(room.question_ends_at);
  let ended = room.ended_at;
  let changed = false;
  let guard = 0;
  while (state === 'active' && ends <= now && guard++ < 1000) {
    const next = index + 1;
    if (next >= count) {
      state = 'ended';
      ended = ends;
      index = count;
      started = null;
      ends = 0;
      changed = true;
      break;
    }
    index = next;
    started = ends;
    ends = ends + Number(room.question_duration_ms);
    changed = true;
  }
  if (!changed) return room;
  db.prepare(
    'update quiz_rooms set state = ?, current_index = ?, question_started_at = ?, question_ends_at = ?, ended_at = ?, updated_at = ? where id = ?'
  ).run(state, index, started, state === 'ended' ? null : ends, ended ?? null, now, room.id);
  return db.prepare('select * from quiz_rooms where id = ?').get(room.id) as QuizRoomRow;
};

const player_rows = (db: DatabaseSync, roomId: string): QuizPlayerRow[] =>
  db.prepare('select * from quiz_players where room_id = ? order by total_score desc, joined_at asc, user_id asc').all(roomId) as QuizPlayerRow[];

const build_question_review = (
  db: DatabaseSync,
  question: QuizQuestionRow & { options: string[] },
  userId: string
): QuizQuestionReview => {
  const answers = db.prepare('select user_id, choice, correct, points, elapsed_ms from quiz_answers where room_id = ? and question_id = ?').all(question.room_id, question.id) as {
    user_id: string;
    choice: number;
    correct: number;
    points: number;
    elapsed_ms: number;
  }[];
  const mine = answers.find(answer => answer.user_id === userId);
  const correctCount = answers.filter(answer => Number(answer.correct) === 1).length;
  return {
    id: question.id,
    ordinal: question.ordinal,
    prompt: question.prompt,
    options: question.options,
    correctIndex: question.correct_index,
    concept: question.concept || 'General',
    explanation: question.explanation,
    answered: answers.length,
    correctCount,
    accuracy: answers.length ? Math.round((correctCount / answers.length) * 100) : 0,
    myAnswer: mine ? { choice: Number(mine.choice), correct: Number(mine.correct) === 1, points: Number(mine.points), elapsedMs: Number(mine.elapsed_ms) } : null,
  };
};

const build_breakdown = (db: DatabaseSync, roomId: string, questions: (QuizQuestionRow & { options: string[] })[], players: QuizPlayerRow[], userId: string): QuizConceptBreakdown => {
  const answerRows = db.prepare('select * from quiz_answers where room_id = ?').all(roomId) as {
    question_id: string;
    user_id: string;
    correct: number;
  }[];
  const questionById = new Map(questions.map(question => [question.id, question]));
  const conceptTotals = new Map<string, { attempts: number; correct: number }>();
  const byPlayer = new Map<string, Map<string, { correct: number; total: number }>>();
  for (const answer of answerRows) {
    const question = questionById.get(answer.question_id);
    if (!question) continue;
    const concept = question.concept || 'General';
    const totals = conceptTotals.get(concept) || { attempts: 0, correct: 0 };
    totals.attempts++;
    if (Number(answer.correct) === 1) totals.correct++;
    conceptTotals.set(concept, totals);
    const playerMap = byPlayer.get(answer.user_id) || new Map<string, { correct: number; total: number }>();
    const entry = playerMap.get(concept) || { correct: 0, total: 0 };
    entry.total++;
    if (Number(answer.correct) === 1) entry.correct++;
    playerMap.set(concept, entry);
    byPlayer.set(answer.user_id, playerMap);
  }
  const concepts = [...conceptTotals.entries()]
    .map(([concept, totals]) => ({
      concept,
      attempts: totals.attempts,
      correct: totals.correct,
      accuracy: totals.attempts ? Math.round((totals.correct / totals.attempts) * 100) : 0,
    }))
    .sort((a, b) => a.concept.localeCompare(b.concept));
  const playerBreakdown = players.map(player => {
    const map = byPlayer.get(player.user_id) || new Map();
    const conceptList = [...map.entries()].map(([concept, totals]) => ({
      concept,
      correct: totals.correct,
      total: totals.total,
      accuracy: totals.total ? Math.round((totals.correct / totals.total) * 100) : 0,
    }));
    const weakConcepts = conceptList.filter(item => item.total > 0 && item.accuracy < 60).map(item => item.concept);
    return { userId: player.user_id, displayName: player.display_name, concepts: conceptList, weakConcepts };
  });
  void userId;
  return { concepts, players: playerBreakdown };
};

const build_state = (db: DatabaseSync, room: QuizRoomRow, user: PublicUser, now: number): QuizRoomState => {
  const questions = load_questions(db, room.id);
  const players = player_rows(db, room.id);
  const host = db.prepare('select display_name from users where id = ?').get(room.host_id) as { display_name?: string } | undefined;
  const currentQuestionRow = room.state === 'active' ? questions[room.current_index] : undefined;
  const currentQuestion: QuizQuestionView | null = currentQuestionRow && room.question_ends_at !== null && room.question_started_at !== null
    ? {
        id: currentQuestionRow.id,
        ordinal: currentQuestionRow.ordinal,
        prompt: currentQuestionRow.prompt,
        options: currentQuestionRow.options,
        concept: currentQuestionRow.concept,
        startedAt: Number(room.question_started_at),
        endsAt: Number(room.question_ends_at),
        remainingMs: Math.max(0, Number(room.question_ends_at) - now),
        durationMs: Number(room.question_duration_ms),
      }
    : null;
  const answeredCurrentIds = new Set<string>();
  if (currentQuestionRow) {
    const answered = db.prepare('select user_id from quiz_answers where room_id = ? and question_id = ?').all(room.id, currentQuestionRow.id) as { user_id: string }[];
    for (const row of answered) answeredCurrentIds.add(row.user_id);
  }
  const leaderboard: QuizLeaderboardEntry[] = players.map((player, index) => ({
    rank: index + 1,
    userId: player.user_id,
    displayName: player.display_name,
    score: Number(player.total_score),
    joinedAt: Number(player.joined_at),
    answeredCurrent: answeredCurrentIds.has(player.user_id),
  }));
  let lastQuestion: QuizQuestionReview | null = null;
  if (room.state === 'active' && room.current_index > 0) {
    const prev = questions[room.current_index - 1];
    if (prev) lastQuestion = build_question_review(db, prev, user.id);
  } else if (room.state === 'ended') {
    const last = questions[questions.length - 1];
    if (last) lastQuestion = build_question_review(db, last, user.id);
  }
  let myAnswerCurrent: QuizRoomState['myAnswerCurrent'] = null;
  if (currentQuestionRow) {
    const mine = db.prepare('select choice, answered_at from quiz_answers where room_id = ? and question_id = ? and user_id = ?').get(room.id, currentQuestionRow.id, user.id) as { choice?: number; answered_at?: number } | undefined;
    if (mine) myAnswerCurrent = { choice: Number(mine.choice), answeredAt: Number(mine.answered_at) };
  }
  const ended = room.state === 'ended';
  return {
    room: {
      id: room.id,
      code: room.code,
      title: room.title,
      description: room.description,
      state: room.state,
      hostId: room.host_id,
      hostName: host?.display_name || 'Host',
      questionCount: questions.length,
      questionDurationMs: Number(room.question_duration_ms),
      currentIndex: Number(room.current_index),
      startedAt: room.started_at === null ? null : Number(room.started_at),
      endedAt: room.ended_at === null ? null : Number(room.ended_at),
      moderationState: room.moderation_state,
      serverNow: now,
    },
    players: leaderboard,
    currentQuestion,
    lastQuestion,
    myAnswerCurrent,
    breakdown: ended ? build_breakdown(db, room.id, questions, players, user.id) : null,
    review: ended ? questions.map(question => build_question_review(db, question, user.id)) : null,
  };
};

const normalize_code = (raw: unknown): string => {
  if (typeof raw !== 'string') throw bad_request('room code is required');
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(code)) throw bad_request('invalid room code');
  return code;
};

const load_room_by_code = (db: DatabaseSync, code: string): QuizRoomRow => {
  const room = db.prepare('select * from quiz_rooms where code = ?').get(code) as QuizRoomRow | undefined;
  if (!room || room.moderation_state === 'removed') throw not_found('Quiz room');
  return room;
};

const require_player = (db: DatabaseSync, user: PublicUser, room: QuizRoomRow): QuizPlayerRow => {
  const player = db.prepare('select * from quiz_players where room_id = ? and user_id = ?').get(room.id, user.id) as QuizPlayerRow | undefined;
  if (!player) {
    if (room.host_id === user.id || is_platform_moderator(user)) {
      return db.prepare('select * from quiz_players where room_id = ? order by joined_at asc limit 1').get(room.id) as QuizPlayerRow ?? {
        room_id: room.id,
        user_id: user.id,
        display_name: user.displayName,
        joined_at: room.created_at,
        total_score: 0,
        last_seen: room.updated_at,
      };
    }
    throw forbidden('Join this quiz room before viewing the game.');
  }
  return player;
};

const parse_questions = (raw: unknown): QuestionInput[] => {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_QUESTIONS) throw bad_request(`questions must contain 1-${MAX_QUESTIONS} items`);
  const out: QuestionInput[] = [];
  for (let index = 0; index < raw.length; index++) {
    const item = raw[index];
    if (!is_object(item)) throw bad_request(`question ${index + 1} is invalid`);
    const prompt = read_string(item, 'prompt', { min: 1, max: 500 });
    if (!Array.isArray(item.options) || item.options.length < 2 || item.options.length > 6) throw bad_request(`question ${index + 1} needs 2-6 options`);
    const options: string[] = [];
    for (let optionIndex = 0; optionIndex < item.options.length; optionIndex++) {
      const rawOption = item.options[optionIndex];
      if (typeof rawOption !== 'string') throw bad_request(`question ${index + 1} option ${optionIndex + 1} must be text`);
      const option = sanitize_inline(rawOption, 200);
      if (!option) throw bad_request(`question ${index + 1} option ${optionIndex + 1} cannot be empty`);
      options.push(option);
    }
    const correctIndex = read_int(item, 'correctIndex', { min: 0, max: options.length - 1, label: 'correctIndex' });
    const concept = read_string(item, 'concept', { optional: true, max: 80, default: 'General' });
    const explanation = read_string(item, 'explanation', { optional: true, multiline: true, max: 500, default: '' });
    assert_content_approved([prompt, ...options, concept, explanation], ['prompt', 'options', 'concept', 'explanation']);
    out.push({ prompt, options, correctIndex, concept, explanation });
  }
  return out;
};

export const create_quiz_room = (userInput: PublicUser, rawInput: unknown, now = Date.now()): QuizRoomState => {
  const input = object_input(rawInput);
  const title = read_string(input, 'title', { min: 1, max: 120 });
  const description = read_string(input, 'description', { optional: true, multiline: true, max: 1000, default: '' });
  const durationSeconds = read_int(input, 'durationSeconds', { min: 3, max: 600, optional: true, default: 20 });
  const groupId = read_optional_string(input, 'groupId', { max: 120 });
  const questions = parse_questions(input.questions);
  assert_content_approved([title, description], ['title', 'description']);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'quiz_create', user.id, 20, 10 * 60 * 1000, now);
    if (groupId) {
      if (!is_uuid(groupId)) throw not_found('Study group');
      require_group_editor(db, user, groupId, now);
    }
    const id = new_id();
    const code = generate_code(db);
    const durationMs = durationSeconds * 1000;
    db.prepare(
      `insert into quiz_rooms (id, code, host_id, group_id, title, description, question_duration_ms, state, current_index, moderation_state, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, 'lobby', 0, 'approved', ?, ?)`
    ).run(id, code, user.id, groupId || null, title, description, durationMs, now, now);
    const insertQuestion = db.prepare(
      `insert into quiz_questions (id, room_id, ordinal, prompt, options_json, correct_index, concept, explanation)
       values (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    questions.forEach((question, ordinal) => {
      insertQuestion.run(new_id(), id, ordinal, question.prompt, JSON.stringify(question.options), question.correctIndex, question.concept, question.explanation);
    });
    db.prepare(
      'insert into quiz_players (room_id, user_id, display_name, joined_at, total_score, last_seen) values (?, ?, ?, ?, 0, ?)'
    ).run(id, user.id, user.displayName, now, now);
    record_audit(db, user.id, 'quiz_room.created', 'quiz_room', id, { code, questionCount: questions.length }, now);
    const room = db.prepare('select * from quiz_rooms where id = ?').get(id) as QuizRoomRow;
    return build_state(db, room, user, now);
  }));
};

export const list_quiz_rooms = (userInput: PublicUser): QuizRoomSummary[] => {
  return with_db(db => {
    const user = require_active(userInput);
    const modFlag = is_platform_moderator(user) ? 1 : 0;
    const rows = db.prepare(
      `select r.* from quiz_rooms r
       where r.host_id = ?
         or (r.group_id is not null and r.group_id in (select group_id from group_members where user_id = ?))
         or exists (select 1 from quiz_players p where p.room_id = r.id and p.user_id = ?)
         or ? = 1
       order by r.updated_at desc limit 100`
    ).all(user.id, user.id, user.id, modFlag) as QuizRoomRow[];
    const out: QuizRoomSummary[] = [];
    for (const room of rows) {
      if (room.moderation_state !== 'approved' && room.host_id !== user.id && !is_platform_moderator(user)) continue;
      const questionCount = Number((db.prepare('select count(*) as n from quiz_questions where room_id = ?').get(room.id) as { n?: number })?.n ?? 0);
      const playerCount = Number((db.prepare('select count(*) as n from quiz_players where room_id = ?').get(room.id) as { n?: number })?.n ?? 0);
      out.push({
        id: room.id,
        code: room.code,
        title: room.title,
        description: room.description,
        state: room.state,
        hostId: room.host_id,
        isHost: room.host_id === user.id,
        questionCount,
        playerCount,
        moderationState: room.moderation_state,
        createdAt: Number(room.created_at),
        updatedAt: Number(room.updated_at),
      });
    }
    return out;
  });
};

export const join_quiz_room = (userInput: PublicUser, rawInput: unknown, now = Date.now()): QuizRoomState => {
  const input = object_input(rawInput);
  const code = normalize_code(input.code);
  const displayNameInput = read_optional_string(input, 'displayName', { min: 1, max: 40 });
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    enforce_rate_limit(db, 'quiz_join', user.id, 60, 10 * 60 * 1000, now);
    const room = load_room_by_code(db, code);
    if (room.moderation_state !== 'approved' && room.host_id !== user.id && !is_platform_moderator(user)) throw not_found('Quiz room');
    if (room.state === 'ended') throw conflict('This quiz game has ended.');
    const displayName = displayNameInput ? sanitize_inline(displayNameInput, 40) : user.displayName;
    if (displayNameInput) assert_content_approved([displayName], ['displayName']);
    db.prepare(
      `insert into quiz_players (room_id, user_id, display_name, joined_at, total_score, last_seen)
       values (?, ?, ?, ?, 0, ?)
       on conflict(room_id, user_id) do update set display_name = excluded.display_name, last_seen = excluded.last_seen`
    ).run(room.id, user.id, displayName, now, now);
    return build_state(db, room, user, now);
  }));
};

export const start_quiz_room = (userInput: PublicUser, rawInput: unknown, now = Date.now()): QuizRoomState => {
  const input = typeof rawInput === 'string' ? { code: rawInput } : object_input(rawInput);
  const code = normalize_code(input.code);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const room = load_room_by_code(db, code);
    if (room.host_id !== user.id) throw forbidden('Only the quiz host can start the game.');
    if (room.state !== 'lobby') throw conflict(room.state === 'ended' ? 'This quiz game has ended.' : 'This quiz game has already started.');
    const questions = load_questions(db, room.id);
    if (!questions.length) throw bad_request('Quiz room has no questions.');
    const players = player_rows(db, room.id);
    if (!players.length) throw bad_request('At least one player is required.');
    const endsAt = now + Number(room.question_duration_ms);
    db.prepare(
      `update quiz_rooms set state = 'active', current_index = 0, question_started_at = ?, question_ends_at = ?,
         started_at = ?, updated_at = ? where id = ?`
    ).run(now, endsAt, now, now, room.id);
    record_audit(db, user.id, 'quiz_room.started', 'quiz_room', room.id, { code }, now);
    const updated = db.prepare('select * from quiz_rooms where id = ?').get(room.id) as QuizRoomRow;
    return build_state(db, updated, user, now);
  }));
};

export const get_quiz_room = (userInput: PublicUser, rawCode: string, now = Date.now()): QuizRoomState => {
  const code = normalize_code(rawCode);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    let room = load_room_by_code(db, code);
    if (room.moderation_state !== 'approved' && room.host_id !== user.id && !is_platform_moderator(user)) throw not_found('Quiz room');
    require_player(db, user, room);
    room = advance_if_due(db, room, now);
    return build_state(db, room, user, now);
  }));
};

export const answer_quiz_room = (
  userInput: PublicUser,
  rawInput: unknown,
  now = Date.now()
): { recorded: true; questionId: string; choice: number; elapsedMs: number; serverNow: number } => {
  const input = object_input(rawInput);
  const code = normalize_code(input.code);
  const questionId = read_string(input, 'questionId', { max: 120 });
  const choice = read_int(input, 'choice', { min: 0, max: 20, label: 'choice' });
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    let room = load_room_by_code(db, code);
    if (room.moderation_state !== 'approved' && room.host_id !== user.id && !is_platform_moderator(user)) throw not_found('Quiz room');
    require_player(db, user, room);
    room = advance_if_due(db, room, now);
    if (room.state !== 'active') throw conflict(room.state === 'ended' ? 'This quiz game has ended.' : 'The quiz game has not started yet.');
    const questions = load_questions(db, room.id);
    const question = questions[room.current_index];
    if (!question) throw conflict('Question is closed.');
    if (question.id !== questionId) throw conflict('Question is closed.', { currentQuestionId: question.id });
    if (room.question_ends_at === null || now >= Number(room.question_ends_at)) throw conflict('Question is closed.');
    if (choice >= question.options.length) throw bad_request('choice is out of range');
    const existing = db.prepare('select 1 from quiz_answers where room_id = ? and question_id = ? and user_id = ?').get(room.id, question.id, user.id);
    if (existing) throw conflict('You already answered this question.');
    const duration = Number(room.question_duration_ms);
    const started = Number(room.question_started_at ?? now);
    const elapsed = Math.max(0, Math.min(duration, now - started));
    const correct = choice === question.correct_index;
    const points = correct ? BASE_POINTS + Math.round(SPEED_BONUS * Math.max(0, (duration - elapsed) / duration)) : 0;
    db.prepare(
      `insert into quiz_answers (room_id, question_id, user_id, choice, correct, elapsed_ms, points, answered_at)
       values (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(room.id, question.id, user.id, choice, correct ? 1 : 0, elapsed, points, now);
    db.prepare('update quiz_players set total_score = total_score + ?, last_seen = ? where room_id = ? and user_id = ?').run(
      points,
      now,
      room.id,
      user.id
    );
    return { recorded: true as const, questionId: question.id, choice, elapsedMs: elapsed, serverNow: now };
  }));
};

export const delete_quiz_room = (userInput: PublicUser, rawCode: string, now = Date.now()): { deleted: true } => {
  const code = normalize_code(rawCode);
  return with_db(db => with_tx(db, () => {
    const user = require_active(userInput, now);
    const room = load_room_by_code(db, code);
    if (room.host_id !== user.id && !is_platform_moderator(user)) throw forbidden('Only the quiz host can delete this room.');
    db.prepare('delete from quiz_rooms where id = ?').run(room.id);
    record_audit(db, user.id, 'quiz_room.deleted', 'quiz_room', room.id, { code }, now);
    return { deleted: true as const };
  }));
};

export const QUIZ_HELPERS = { group_role, question_view };
