import { createHash } from 'node:crypto';
import type { verdict } from './examlab.ts';

export const CONCEPT_ATTEMPT_LIMIT = 100;

export type evidence_band = 'sparse' | 'moderate' | 'stronger';

export type concept_attempt_item = {
  type?: string;
  concept?: string;
  question?: string;
  options?: unknown;
  sourceId?: string;
  verdict?: string;
  earned?: number;
  points?: number;
};

export type concept_attempt_input = {
  id: string;
  submittedAt: number;
  items: concept_attempt_item[];
};

export type concept_item_evidence = {
  key: string;
  question: string;
  type: string;
  attempts: number;
  exposures: number;
  latestVerdict: verdict;
  latestEarned: number;
  latestPoints: number;
  latestScore: number;
  firstSeenAt: number;
  lastSeenAt: number;
};

export type concept_progress = {
  concept: string;
  evidenceBand: evidence_band;
  distinctItems: number;
  attempts: number;
  exposures: number;
  repeatedItems: number;
  correctItems: number;
  partialItems: number;
  missedItems: number;
  unansweredItems: number;
  accuracy: number;
  lastSeenAt: number;
  items: concept_item_evidence[];
};

export type concept_progress_summary = {
  attempts: number;
  concepts: number;
  distinctItems: number;
  truncated: boolean;
  attemptLimit: number;
};

export type concept_progress_result = {
  concepts: concept_progress[];
  summary: concept_progress_summary;
};

export const concept_key = (value: string) => value.trim().toLowerCase();

export const question_key = (item: { sourceId?: string; type?: string; concept?: string; question?: string; options?: unknown }): string => {
  if (item.sourceId) return `bank:${String(item.sourceId)}`;
  const options = Array.isArray(item.options) ? item.options.map(option => String(option)) : [];
  return `q:${createHash('sha256')
    .update([String(item.type ?? ''), String(item.concept ?? ''), String(item.question ?? ''), ...options].join('\u0000'))
    .digest('hex')
    .slice(0, 24)}`;
};

export const evidence_band_of = (distinct_items: number): evidence_band =>
  distinct_items >= 5 ? 'stronger' : distinct_items >= 3 ? 'moderate' : 'sparse';

const known_verdicts = new Set<verdict>(['correct', 'partial', 'incorrect', 'unanswered']);

const read_verdict = (value: unknown): verdict =>
  typeof value === 'string' && known_verdicts.has(value as verdict) ? value as verdict : 'incorrect';

type item_accumulator = {
  key: string;
  question: string;
  type: string;
  attemptIds: Set<string>;
  exposures: number;
  latestVerdict: verdict;
  latestEarned: number;
  latestPoints: number;
  latestScore: number;
  firstSeenAt: number;
  lastSeenAt: number;
};

type concept_accumulator = {
  key: string;
  concept: string;
  attemptIds: Set<string>;
  exposures: number;
  lastSeenAt: number;
  items: Map<string, item_accumulator>;
};

// Derives per-concept evidence from immutable attempt payloads. Each distinct question (stable key)
// counts once and uses its latest result, so retaking the same question updates that question instead
// of adding independent evidence. Only observed counts and accuracy are reported; there is no score
// predicting readiness.
export const derive_concept_progress = (
  attempts: concept_attempt_input[],
  options: { truncated?: boolean } = {}
): concept_progress_result => {
  const ordered = attempts
    .filter(attempt => attempt && typeof attempt.id === 'string' && Array.isArray(attempt.items))
    .map(attempt => ({
      ...attempt,
      submittedAt: Number.isFinite(Number(attempt.submittedAt)) ? Number(attempt.submittedAt) : 0
    }))
    .sort((a, b) => a.submittedAt - b.submittedAt || a.id.localeCompare(b.id));

  const concepts = new Map<string, concept_accumulator>();
  const seen_attempts = new Set<string>();

  for (const attempt of ordered) {
    seen_attempts.add(attempt.id);
    for (const item of attempt.items) {
      if (!item || typeof item !== 'object') continue;
      if (typeof item.question !== 'string' || !item.question.trim()) continue;
      if (typeof item.concept !== 'string' || !item.concept.trim()) continue;
      const key = concept_key(item.concept);
      const key_for_item = question_key(item);
      let concept = concepts.get(key);
      if (!concept) {
        concept = {
          key,
          concept: item.concept.trim().slice(0, 160),
          attemptIds: new Set(),
          exposures: 0,
          lastSeenAt: attempt.submittedAt,
          items: new Map()
        };
        concepts.set(key, concept);
      }
      concept.concept = item.concept.trim().slice(0, 160);
      concept.lastSeenAt = Math.max(concept.lastSeenAt, attempt.submittedAt);
      concept.attemptIds.add(attempt.id);
      concept.exposures += 1;

      const verdict = read_verdict(item.verdict);
      const points = Number(item.points);
      const earned = Number(item.earned);
      const score = Number.isFinite(points) && points > 0 && Number.isFinite(earned)
        ? Math.max(0, Math.min(1, earned / points))
        : verdict === 'correct' ? 1 : 0;
      let entry = concept.items.get(key_for_item);
      if (!entry) {
        entry = {
          key: key_for_item,
          question: item.question,
          type: typeof item.type === 'string' && item.type ? item.type : 'mcq',
          attemptIds: new Set(),
          exposures: 0,
          latestVerdict: verdict,
          latestEarned: Number.isFinite(earned) ? earned : 0,
          latestPoints: Number.isFinite(points) ? points : 0,
          latestScore: score,
          firstSeenAt: attempt.submittedAt,
          lastSeenAt: attempt.submittedAt
        };
        concept.items.set(key_for_item, entry);
      }
      entry.question = item.question;
      entry.type = typeof item.type === 'string' && item.type ? item.type : entry.type;
      entry.attemptIds.add(attempt.id);
      entry.exposures += 1;
      entry.latestVerdict = verdict;
      entry.latestEarned = Number.isFinite(earned) ? earned : 0;
      entry.latestPoints = Number.isFinite(points) ? points : 0;
      entry.latestScore = score;
      entry.firstSeenAt = Math.min(entry.firstSeenAt, attempt.submittedAt);
      entry.lastSeenAt = Math.max(entry.lastSeenAt, attempt.submittedAt);
    }
  }

  const list: concept_progress[] = [...concepts.values()].map(concept => {
    const items: concept_item_evidence[] = [...concept.items.values()].map(item => ({
      key: item.key,
      question: item.question,
      type: item.type,
      attempts: item.attemptIds.size,
      exposures: item.exposures,
      latestVerdict: item.latestVerdict,
      latestEarned: item.latestEarned,
      latestPoints: item.latestPoints,
      latestScore: item.latestScore,
      firstSeenAt: item.firstSeenAt,
      lastSeenAt: item.lastSeenAt
    })).sort((a, b) => b.lastSeenAt - a.lastSeenAt || a.question.localeCompare(b.question) || a.key.localeCompare(b.key));

    const correctItems = items.filter(item => item.latestVerdict === 'correct').length;
    const partialItems = items.filter(item => item.latestVerdict === 'partial').length;
    const missedItems = items.filter(item => item.latestVerdict === 'incorrect').length;
    const unansweredItems = items.filter(item => item.latestVerdict === 'unanswered').length;
    const accuracy = items.length ? items.reduce((sum, item) => sum + item.latestScore, 0) / items.length : 0;
    return {
      concept: concept.concept,
      evidenceBand: evidence_band_of(items.length),
      distinctItems: items.length,
      attempts: concept.attemptIds.size,
      exposures: concept.exposures,
      repeatedItems: items.filter(item => item.attempts > 1).length,
      correctItems,
      partialItems,
      missedItems,
      unansweredItems,
      accuracy,
      lastSeenAt: concept.lastSeenAt,
      items
    };
  }).sort((a, b) =>
    a.accuracy - b.accuracy
    || b.distinctItems - a.distinctItems
    || b.lastSeenAt - a.lastSeenAt
    || a.concept.localeCompare(b.concept)
  );

  return {
    concepts: list,
    summary: {
      attempts: seen_attempts.size,
      concepts: list.length,
      distinctItems: list.reduce((sum, concept) => sum + concept.distinctItems, 0),
      truncated: !!options.truncated,
      attemptLimit: CONCEPT_ATTEMPT_LIMIT
    }
  };
};
