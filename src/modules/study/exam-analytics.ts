import type { confidence_level, question_type } from './examlab.ts';

export type analytics_verdict = 'correct' | 'partial' | 'incorrect' | 'unanswered';

export type analytics_item = {
  type: question_type;
  concept: string;
  points: number;
  earned: number;
  verdict: analytics_verdict;
  confidence?: confidence_level;
  elapsedSec?: number;
};

export type analytics_attempt_input = {
  durationSec?: number;
  items: analytics_item[];
};

export type speed_accuracy_row = {
  key: string;
  label: string;
  questions: number;
  correct: number;
  partial: number;
  incorrect: number;
  unanswered: number;
  earned: number;
  points: number;
  accuracy: number;
  timedQuestions: number;
  totalSec: number;
  avgSec: number | null;
};

export type confidence_bucket = {
  level: confidence_level;
  questions: number;
  correct: number;
  partial: number;
  incorrect: number;
  unanswered: number;
  earned: number;
  points: number;
  accuracy: number;
  timedQuestions: number;
  totalSec: number;
  avgSec: number | null;
};

export type confidence_calibration = {
  enabled: boolean;
  tracked: number;
  buckets: confidence_bucket[];
  highConfidenceMistakes: number;
  lowConfidenceGuesses: number;
  lowConfidenceAnswers: number;
  confidenceAverage: number | null;
  trackedAccuracy: number | null;
  overconfidenceGap: number | null;
};

export type performance_analytics = {
  questions: number;
  timedQuestions: number;
  totalSec: number;
  avgSecPerQuestion: number | null;
  earned: number;
  points: number;
  accuracy: number;
  topics: speed_accuracy_row[];
  types: speed_accuracy_row[];
  confidence: confidence_calibration;
};

export type attempt_analytics = performance_analytics;
export type history_analytics = performance_analytics & { attempts: number };

const round1 = (value: number) => Math.round(value * 10) / 10;
const accuracy_of = (earned: number, points: number) =>
  points > 0 ? round1(Math.max(0, Math.min(100, (earned / points) * 100))) : 0;

const type_order: question_type[] = ['mcq', 'short', 'free', 'numerical', 'assertion'];
const type_label: Record<question_type, string> = {
  mcq: 'Multiple choice',
  short: 'Short answer',
  free: 'Free response',
  numerical: 'Numerical',
  assertion: 'Assertion-reason'
};
const confidence_order: confidence_level[] = ['low', 'medium', 'high'];
const confidence_score: Record<confidence_level, number> = { low: 0.33, medium: 0.66, high: 1 };
const verdict_values = new Set<analytics_verdict>(['correct', 'partial', 'incorrect', 'unanswered']);
const confidence_values = new Set<confidence_level>(['low', 'medium', 'high']);

type accumulator = {
  questions: number;
  correct: number;
  partial: number;
  incorrect: number;
  unanswered: number;
  earned: number;
  points: number;
  timedQuestions: number;
  totalSec: number;
};

const empty_acc = (): accumulator => ({
  questions: 0, correct: 0, partial: 0, incorrect: 0, unanswered: 0, earned: 0, points: 0, timedQuestions: 0, totalSec: 0
});

const add_item = (acc: accumulator, item: NormalizedItem) => {
  acc.questions++;
  if (item.verdict === 'correct') acc.correct++;
  else if (item.verdict === 'partial') acc.partial++;
  else if (item.verdict === 'incorrect') acc.incorrect++;
  else acc.unanswered++;
  acc.earned += item.earned;
  acc.points += item.points;
  if (item.elapsedSec !== null) {
    acc.timedQuestions++;
    acc.totalSec += item.elapsedSec;
  }
};

type NormalizedItem = {
  type: question_type;
  concept: string;
  points: number;
  earned: number;
  verdict: analytics_verdict;
  confidence: confidence_level | null;
  elapsedSec: number | null;
};

const normalize_item = (raw: analytics_item): NormalizedItem | null => {
  if (!raw || typeof raw !== 'object') return null;
  const type = type_order.includes(raw.type) ? raw.type : null;
  if (!type) return null;
  const concept = typeof raw.concept === 'string' && raw.concept.trim() ? raw.concept.trim().slice(0, 160) : 'General';
  const points = Number.isFinite(Number(raw.points)) ? Math.max(0, Number(raw.points)) : 0;
  const earned = Number.isFinite(Number(raw.earned)) ? Number(raw.earned) : 0;
  const verdict = verdict_values.has(raw.verdict) ? raw.verdict : 'incorrect';
  const confidence = typeof raw.confidence === 'string' && confidence_values.has(raw.confidence as confidence_level)
    ? raw.confidence as confidence_level
    : null;
  const elapsed = typeof raw.elapsedSec === 'number' && Number.isFinite(raw.elapsedSec) && raw.elapsedSec >= 0
    ? raw.elapsedSec
    : null;
  return { type, concept, points, earned, verdict, confidence, elapsedSec: elapsed };
};

const row_of = (key: string, label: string, acc: accumulator): speed_accuracy_row => ({
  key,
  label,
  questions: acc.questions,
  correct: acc.correct,
  partial: acc.partial,
  incorrect: acc.incorrect,
  unanswered: acc.unanswered,
  earned: round1(acc.earned),
  points: round1(acc.points),
  accuracy: accuracy_of(acc.earned, acc.points),
  timedQuestions: acc.timedQuestions,
  totalSec: round1(acc.totalSec),
  avgSec: acc.timedQuestions ? round1(acc.totalSec / acc.timedQuestions) : null
});

const build_performance = (raw_items: analytics_item[]): performance_analytics => {
  const items = (Array.isArray(raw_items) ? raw_items : [])
    .map(normalize_item)
    .filter((item): item is NormalizedItem => item !== null);

  const overall = empty_acc();
  const topic_acc = new Map<string, { label: string; acc: accumulator }>();
  const type_acc = new Map<question_type, accumulator>();
  const bucket_acc = new Map<confidence_level, accumulator>();
  let highConfidenceMistakes = 0;
  let lowConfidenceGuesses = 0;
  let lowConfidenceAnswers = 0;
  let confidence_total = 0;
  let tracked_earned = 0;
  let tracked_points = 0;

  for (const item of items) {
    add_item(overall, item);
    const topic_key = item.concept.toLowerCase();
    let topic = topic_acc.get(topic_key);
    if (!topic) {
      topic = { label: item.concept, acc: empty_acc() };
      topic_acc.set(topic_key, topic);
    }
    add_item(topic.acc, item);

    let typed = type_acc.get(item.type);
    if (!typed) {
      typed = empty_acc();
      type_acc.set(item.type, typed);
    }
    add_item(typed, item);

    if (item.confidence) {
      let bucket = bucket_acc.get(item.confidence);
      if (!bucket) {
        bucket = empty_acc();
        bucket_acc.set(item.confidence, bucket);
      }
      add_item(bucket, item);
      confidence_total += confidence_score[item.confidence];
      tracked_earned += item.earned;
      tracked_points += item.points;
      if (item.confidence === 'high' && item.verdict !== 'correct' && item.verdict !== 'unanswered') highConfidenceMistakes++;
      if (item.confidence === 'low') {
        lowConfidenceAnswers++;
        if (item.verdict === 'correct') lowConfidenceGuesses++;
      }
    }
  }

  const topics = [...topic_acc.values()]
    .map(entry => row_of(entry.label.toLowerCase(), entry.label, entry.acc))
    .sort((a, b) => a.accuracy - b.accuracy || b.questions - a.questions || a.label.localeCompare(b.label));
  const types = type_order
    .filter(type => type_acc.has(type))
    .map(type => row_of(type, type_label[type], type_acc.get(type)!));
  const buckets = confidence_order
    .filter(level => bucket_acc.has(level))
    .map(level => {
      const row = row_of(level, level, bucket_acc.get(level)!);
      return {
        level,
        questions: row.questions,
        correct: row.correct,
        partial: row.partial,
        incorrect: row.incorrect,
        unanswered: row.unanswered,
        earned: row.earned,
        points: row.points,
        accuracy: row.accuracy,
        timedQuestions: row.timedQuestions,
        totalSec: row.totalSec,
        avgSec: row.avgSec
      };
    });

  const tracked = buckets.reduce((sum, bucket) => sum + bucket.questions, 0);
  const confidenceAverage = tracked ? round1((confidence_total / tracked) * 100) : null;
  const trackedAccuracy = tracked_points > 0 ? Math.max(0, Math.min(100, (tracked_earned / tracked_points) * 100)) : null;
  const overconfidenceGap = confidenceAverage !== null && trackedAccuracy !== null
    ? round1(confidenceAverage - trackedAccuracy)
    : null;

  return {
    questions: overall.questions,
    timedQuestions: overall.timedQuestions,
    totalSec: round1(overall.totalSec),
    avgSecPerQuestion: overall.timedQuestions ? round1(overall.totalSec / overall.timedQuestions) : null,
    earned: round1(overall.earned),
    points: round1(overall.points),
    accuracy: accuracy_of(overall.earned, overall.points),
    topics,
    types,
    confidence: {
      enabled: tracked > 0,
      tracked,
      buckets,
      highConfidenceMistakes,
      lowConfidenceGuesses,
      lowConfidenceAnswers,
      confidenceAverage,
      trackedAccuracy: trackedAccuracy === null ? null : round1(trackedAccuracy),
      overconfidenceGap
    }
  };
};

export const analyze_attempt = (attempt: analytics_attempt_input): attempt_analytics =>
  build_performance(attempt && Array.isArray(attempt.items) ? attempt.items : []);

export const aggregate_analytics = (attempts: analytics_attempt_input[]): history_analytics => {
  const valid = (Array.isArray(attempts) ? attempts : []).filter(attempt => attempt && Array.isArray(attempt.items));
  const base = build_performance(valid.flatMap(attempt => attempt.items));
  return { attempts: valid.length, ...base };
};
