export type fsrs_rating = 'again' | 'hard' | 'good' | 'easy';
export type fsrs_state_name = 'new' | 'learning' | 'review' | 'relearning';

export type fsrs_state = {
  reps: number;
  reps_total: number;
  lapses: number;
  state: fsrs_state_name;
  step: number;
  stability: number;
  difficulty: number;
  due: number;
  last_review: number | null;
  last_rating: fsrs_rating | null;
  elapsed_days: number;
  scheduled_days: number;
  interval_days: number;
  ease: number;
  retrievability?: number;
};

export type fsrs_previous = {
  reps?: number;
  reps_total?: number;
  lapses?: number;
  state?: string | null;
  step?: number;
  stability?: number;
  difficulty?: number;
  interval_days?: number;
  ease?: number;
  last_rated?: number | null;
  last_rating?: string | null;
  scheduled_days?: number;
  fsrs?: number;
};

// FSRS-4.5 default weights (open-spaced-repetition). Target retention 0.9.
export const FSRS_WEIGHTS = [
  0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031,
  1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755
] as const;
export const FSRS_RETENTION = 0.9;
export const FSRS_DECAY = -0.5;
export const FSRS_FACTOR = 19 / 81;
export const AGAIN_DELAY_MINUTES = 10;
const DAY = 86400000;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round4 = (value: number) => Math.round(value * 10000) / 10000;

export const is_fsrs_rating = (value: unknown): value is fsrs_rating =>
  value === 'again' || value === 'hard' || value === 'good' || value === 'easy';

export const retrievability = (elapsed_days: number, stability: number): number => {
  if (!Number.isFinite(stability) || stability <= 0) return 0;
  const elapsed = Math.max(0, Number(elapsed_days) || 0);
  return clamp(Math.pow(1 + FSRS_FACTOR * elapsed / stability, FSRS_DECAY), 0, 1);
};

export const forgetting_curve = (stability: number, days = 30): { day: number; retention: number }[] => {
  const safe_days = clamp(Math.trunc(days), 1, 180);
  return Array.from({ length: safe_days + 1 }, (_, day) => ({ day, retention: round4(retrievability(day, stability)) }));
};

export const interval_for_retention = (stability: number, retention = FSRS_RETENTION): number => {
  if (!Number.isFinite(stability) || stability <= 0) return 0;
  const target = clamp(retention, 0.7, 0.99);
  const raw = stability * (Math.pow(target, 1 / FSRS_DECAY) - 1) / FSRS_FACTOR;
  return Math.max(0, raw);
};

export const initial_difficulty = (rating: fsrs_rating): number => {
  const grade = rating === 'again' ? 1 : rating === 'hard' ? 2 : rating === 'good' ? 3 : 4;
  const value = FSRS_WEIGHTS[4] - Math.exp(FSRS_WEIGHTS[5] * (grade - 1)) + 1;
  return clamp(round4(value), 1, 10);
};

const next_difficulty = (difficulty: number, rating: fsrs_rating): number => {
  const grade = rating === 'again' ? 1 : rating === 'hard' ? 2 : rating === 'good' ? 3 : 4;
  const current = clamp(Number.isFinite(difficulty) && difficulty > 0 ? difficulty : initial_difficulty('good'), 1, 10);
  const mean = FSRS_WEIGHTS[7] * initial_difficulty('easy');
  const delta = current - FSRS_WEIGHTS[6] * (grade - 3);
  return clamp(round4(mean + (1 - FSRS_WEIGHTS[7]) * delta), 1, 10);
};

const next_stability_success = (stability: number, difficulty: number, rating: fsrs_rating, r: number): number => {
  const hard_penalty = rating === 'hard' ? FSRS_WEIGHTS[15] : 1;
  const easy_bonus = rating === 'easy' ? FSRS_WEIGHTS[16] : 1;
  const inc = Math.exp(FSRS_WEIGHTS[8])
    * (11 - difficulty)
    * Math.pow(Math.max(0.05, stability), -FSRS_WEIGHTS[9])
    * (Math.exp((1 - r) * FSRS_WEIGHTS[10]) - 1)
    * hard_penalty
    * easy_bonus;
  return clamp(round4(Math.max(0.1, stability * (1 + inc))), 0.1, 36500);
};

const next_stability_forget = (stability: number, difficulty: number, r: number): number => {
  const value = FSRS_WEIGHTS[11]
    * Math.pow(Math.max(1, difficulty), -FSRS_WEIGHTS[12])
    * (Math.pow(Math.max(0.1, stability) + 1, FSRS_WEIGHTS[13]) - 1)
    * Math.exp((1 - r) * FSRS_WEIGHTS[14]);
  return clamp(round4(Math.max(0.1, Math.min(Math.max(0.1, stability), value))), 0.1, 36500);
};

const legacy_ease = (rating: fsrs_rating, previous_ease: number): number => {
  const ease = clamp(Number.isFinite(previous_ease) && previous_ease > 0 ? previous_ease : 2.5, 1.3, 3.5);
  if (rating === 'again') return round4(Math.max(1.3, ease - 0.2));
  if (rating === 'hard') return round4(Math.max(1.3, ease - 0.15));
  if (rating === 'easy') return round4(Math.min(3.5, ease + 0.15));
  return round4(ease);
};

const grade_of = (rating: fsrs_rating) => rating === 'again' ? 1 : rating === 'hard' ? 2 : rating === 'good' ? 3 : 4;

// Converts a pre-FSRS review row into FSRS state without dropping its interval or review count.
export const migrate_legacy_state = (previous: fsrs_previous | null): fsrs_state => {
  const reps = Math.max(0, Math.trunc(Number(previous?.reps) || 0));
  const interval = Math.max(0, Number(previous?.interval_days) || 0);
  const ease = clamp(Number(previous?.ease) || 2.5, 1.3, 3.5);
  const stability = Number.isFinite(Number(previous?.stability)) && Number(previous?.stability) > 0
    ? Number(previous?.stability)
    : interval > 0 ? interval : reps > 0 ? 0.2 : 0;
  const difficulty = Number.isFinite(Number(previous?.difficulty)) && Number(previous?.difficulty) > 0
    ? Number(previous?.difficulty)
    : clamp(round4(8 - (ease - 1.3) * 2.5), 1, 10);
  const state: fsrs_state_name = reps > 0 && interval <= 0 ? 'relearning' : reps > 0 || interval > 0 ? 'review' : 'new';
  const last_rating = is_fsrs_rating(previous?.last_rating) ? previous!.last_rating! : null;
  return {
    reps, reps_total: Math.max(reps, Math.trunc(Number(previous?.reps_total) || 0)), lapses: Math.max(0, Math.trunc(Number(previous?.lapses) || 0)),
    state, step: Math.max(0, Math.trunc(Number(previous?.step) || 0)), stability, difficulty, due: 0,
    last_review: Number.isFinite(Number(previous?.last_rated)) ? Number(previous?.last_rated) : null,
    last_rating, elapsed_days: 0, scheduled_days: Math.max(0, Number(previous?.scheduled_days) || interval),
    interval_days: interval, ease, retrievability: stability > 0 && previous?.last_rated ? round4(retrievability((Date.now() - Number(previous.last_rated)) / DAY, stability)) : undefined
  };
};

export const fsrs_schedule = (
  previous: fsrs_previous | null,
  raw_rating: unknown,
  now = Date.now(),
  options: { retention?: number } = {}
): fsrs_state => {
  const rating = typeof raw_rating === 'string' ? raw_rating.toLowerCase() : raw_rating;
  if (!is_fsrs_rating(rating)) throw new Error('invalid rating');
  const retention = clamp(options.retention ?? FSRS_RETENTION, 0.7, 0.99);
  const base = previous && Number(previous.fsrs || 0) !== 0 ? previous : null;
  const state = base
    ? {
        reps: Math.max(0, Math.trunc(Number(base.reps) || 0)), reps_total: Math.max(0, Math.trunc(Number(base.reps_total ?? base.reps) || 0)),
        lapses: Math.max(0, Math.trunc(Number(base.lapses) || 0)),
        state: (['new', 'learning', 'review', 'relearning'].includes(String(base.state)) ? String(base.state) : 'new') as fsrs_state_name,
        step: Math.max(0, Math.trunc(Number(base.step) || 0)),
        stability: Math.max(0, Number(base.stability) || 0), difficulty: clamp(Number(base.difficulty) || initial_difficulty('good'), 1, 10),
        due: 0, last_review: Number.isFinite(Number(base.last_rated)) ? Number(base.last_rated) : null,
        last_rating: is_fsrs_rating(base.last_rating) ? base.last_rating : null,
        elapsed_days: 0, scheduled_days: Math.max(0, Number(base.scheduled_days) || 0),
        interval_days: Math.max(0, Number(base.interval_days) || 0), ease: clamp(Number(base.ease) || 2.5, 1.3, 3.5)
      }
    : migrate_legacy_state(previous);
  const ease = legacy_ease(rating, state.ease);
  const is_new = state.state === 'new' || (state.reps <= 0 && state.stability <= 0 && state.state !== 'relearning');

  if (is_new || (state.stability <= 0 && rating === 'again')) {
    const difficulty = base ? next_difficulty(state.difficulty, rating) : initial_difficulty(rating);
    if (rating === 'again') {
      return {
        ...state, reps: 0, reps_total: state.reps_total + 1, state: 'learning', step: 1,
        stability: 0.2, difficulty, due: now + AGAIN_DELAY_MINUTES * 60000, last_review: now, last_rating: rating,
        elapsed_days: 0, scheduled_days: 0, interval_days: 0, ease, retrievability: 0
      };
    }
    const days = rating === 'easy' ? 2 : 1;
    const stability = rating === 'easy' ? 2 : 1;
    return {
      ...state, reps: 1, reps_total: state.reps_total + 1, state: 'review', step: 0,
      stability, difficulty, due: now + days * DAY, last_review: now, last_rating: rating,
      elapsed_days: 0, scheduled_days: days, interval_days: days, ease, retrievability: 1
    };
  }

  const elapsed_days = state.last_review !== null ? Math.max(0, (now - state.last_review) / DAY) : 0;
  const r = retrievability(elapsed_days, state.stability);
  const difficulty = next_difficulty(state.difficulty, rating);
  if (rating === 'again') {
    const stability = next_stability_forget(state.stability, state.difficulty, r);
    return {
      ...state, reps: 0, reps_total: state.reps_total + 1, lapses: state.lapses + 1, state: 'relearning', step: 1,
      stability, difficulty, due: now + AGAIN_DELAY_MINUTES * 60000, last_review: now, last_rating: rating,
      elapsed_days: round4(elapsed_days), scheduled_days: 0, interval_days: 0, ease, retrievability: 0
    };
  }
  const stability = next_stability_success(state.stability, state.difficulty, rating, r);
  const raw_interval = interval_for_retention(stability, retention);
  const min_days = rating === 'easy' ? 2 : 1;
  const days = Math.max(min_days, Math.min(36500, Math.round(raw_interval)));
  const ease_after = ease;
  return {
    ...state, reps: state.reps + 1, reps_total: state.reps_total + 1, state: 'review', step: 0,
    stability, difficulty, due: now + days * DAY, last_review: now, last_rating: rating,
    elapsed_days: round4(elapsed_days), scheduled_days: days, interval_days: days, ease: ease_after,
    retrievability: round4(retrievability(0, stability))
  };
};

export const card_retrievability = (card: { stability?: number | null; last_rated?: number | null; due?: number | null; interval_days?: number | null }, now = Date.now()): number => {
  const stability = Number(card.stability) > 0 ? Number(card.stability) : Math.max(0.25, Number(card.interval_days) || 1);
  const last = Number(card.last_rated);
  if (!Number.isFinite(last) || last <= 0) return 0;
  return round4(retrievability(Math.max(0, (now - last) / DAY), stability));
};

export const rating_grade = grade_of;
