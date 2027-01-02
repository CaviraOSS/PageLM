import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { get_profile } from '../ai/learning.ts';
import { open_db } from '../db/sqlite.ts';
import { ensure_planner_schema } from '../planner/index.ts';
import { card_retrievability } from '../study/fsrs.ts';
import { list_cards } from '../study/flashcards.ts';
import { assert_owner, require_owned_notebook, with_workspace_db } from '../workspace/db.ts';
import { WorkspaceError } from '../workspace/contracts.ts';
import { chapters_from_segments, clean_ws, concept_key_of, extract_key_terms, token_list, token_set, truncate_text } from './content.ts';
import { load_notebook_material, type material_source } from './provenance.ts';
import { list_courses } from './courses.ts';
import { list_answer_submissions } from './answer-evaluator.ts';
import { owner_of, prune_owner_rows, safe_parse_json, with_suite_db } from './store.ts';

export type loop_source_ref = { sourceId: string; filename: string; revision: number; page: number | null; excerpt: string };

export type loop_step = {
  step: number;
  title: string;
  summary: string;
  details: string[];
  data?: Record<string, unknown>;
};

export type loop_recommendation = {
  type: 'review-flashcards' | 'practice-quiz' | 'smartnotes' | 'read-source' | 'math-lab' | 'code-lab' | 'answer-evaluator';
  title: string;
  reason: string;
  route: string;
  estimatedMinutes: number;
  concept: string | null;
  leverageScore: number;
  provenance: {
    notebookId: string;
    notebookTitle: string;
    sourceIds: string[];
    sources: loop_source_ref[];
    evidence: string[];
  };
};

export type planner_proposal_task = {
  title: string;
  concept: string | null;
  reason: string;
  estMins: number;
  priority: number;
  dueInDays: number;
  sourceRefs: loop_source_ref[];
};

export type planner_proposal = {
  id: string;
  notebookId: string;
  notebookTitle: string;
  status: 'pending' | 'accepted' | 'rejected' | 'superseded';
  summary: string;
  tasks: planner_proposal_task[];
  createdAt: number;
  updatedAt: number;
  acceptedTaskIds?: string[];
};

export type connected_loop_run = {
  id: string;
  notebookId: string;
  notebookTitle: string;
  notebookSubject: string;
  createdAt: number;
  steps: loop_step[];
  recommendation: loop_recommendation;
  alternates: loop_recommendation[];
  plannerProposal: planner_proposal | null;
  chapters: { title: string; sourceId: string; filename: string; page: number | null; excerpt: string; concepts: string[]; prerequisites: string[] }[];
  mastery: { concept: string; accuracy: number | null; attempts: number; status: 'weak' | 'learning' | 'mastered' | 'unassessed'; dueCards: number; retention: number | null }[];
  forgetting: { dueCards: number; atRiskCards: number; averageRetention: number | null; lowRetentionConcepts: string[] };
  warnings: string[];
};

type concept_signals = {
  label: string;
  key: string;
  sourceRefs: loop_source_ref[];
  chapters: string[];
  accuracy: number | null;
  attempts: number;
  dueCards: number;
  retention: number | null;
  weakEvidence: string[];
  dependents: number;
  isPrerequisite: boolean;
  frequency: number;
};

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const round2 = (value: number): number => Math.round(value * 100) / 100;

const matches_text = (needle: string, haystack: Set<string>): number => {
  const tokens = token_set(needle);
  if (!tokens.size) return 0;
  let hits = 0;
  for (const token of tokens) if (haystack.has(token)) hits++;
  return hits / tokens.size;
};

const chapter_plan = (sources: material_source[], syllabus: { topic: string; prerequisites: string[] }[]) => {
  const chapters: connected_loop_run['chapters'] = [];
  const conceptOrder: string[] = [];
  const prerequisiteMap = new Map<string, string[]>();
  for (const item of syllabus) {
    prerequisiteMap.set(concept_key_of(item.topic), item.prerequisites.map(concept_key_of));
  }
  for (const source of sources) {
    const built = chapters_from_segments(
      source.segments.length ? source.segments : [{ segment: 1, page: null, label: null, text: source.text }],
      source.filename.replace(/\.[a-z0-9]{1,6}$/i, ''),
      8,
    );
    let previousPrimary = '';
    for (const chapter of built) {
      if (!chapter.text.trim()) continue;
      const terms = extract_key_terms(chapter.text, 4);
      const primary = terms[0] ?? chapter.title;
      const chapterConcepts = [chapter.title, ...terms].map(clean_ws).filter(label => label.length >= 3).slice(0, 5);
      const prerequisites = prerequisiteMap.get(concept_key_of(primary)) ?? (previousPrimary ? [previousPrimary] : []);
      chapters.push({
        title: chapter.title,
        sourceId: source.id,
        filename: source.filename,
        page: chapter.page,
        excerpt: chapter.excerpt || truncate_text(clean_ws(chapter.text), 260),
        concepts: chapterConcepts,
        prerequisites,
      });
      for (const concept of chapterConcepts) if (!conceptOrder.includes(concept)) conceptOrder.push(concept);
      if (primary) previousPrimary = primary;
    }
  }
  return { chapters, conceptOrder };
};

type loop_context = {
  token: string;
  owner: string;
  notebookId: string;
  notebookTitle: string;
  notebookSubject: string;
  material: ReturnType<typeof load_notebook_material>;
  profile: ReturnType<typeof get_profile> | null;
  cards: ReturnType<typeof list_cards>;
  weakLedger: { concept: string; detail: string; attempts: number }[];
  answerWeak: string[];
  chapters: connected_loop_run['chapters'];
  conceptOrder: string[];
  conceptHaystack: Set<string>;
  signals: Map<string, concept_signals>;
};

const gather_signals = (token: string, owner: string, notebookId: string) => {
  const material = load_notebook_material(owner, notebookId, { limit: 12 });
  let profile: ReturnType<typeof get_profile> | null = null;
  try { profile = get_profile(token); } catch { profile = null; }
  let cards: ReturnType<typeof list_cards> = [];
  try { cards = list_cards(token); } catch { cards = []; }
  const weakLedger = with_suite_db(db => db.prepare('select concept, detail, attempts from weak_concepts where owner = ? order by updated desc limit 100').all(owner)
    .map(row => ({ concept: String(row.concept), detail: String(row.detail), attempts: Number(row.attempts) })));
  const answerWeak = list_answer_submissions(token, 20).flatMap(submission => submission.weakConcepts.map(weak => weak.concept));
  const { chapters, conceptOrder } = chapter_plan(material.sources, profile?.intelligence?.syllabus ?? []);
  const conceptHaystack = new Set<string>();
  for (const chapter of chapters) for (const value of [chapter.title, ...chapter.concepts, chapter.excerpt]) for (const token of token_list(value)) conceptHaystack.add(token);
  for (const source of material.sources) for (const token of token_list(source.filename)) conceptHaystack.add(token);
  const corpusText = [chapters.map(chapter => `${chapter.title} ${chapter.concepts.join(' ')} ${chapter.excerpt}`).join(' '), material.sources.map(source => source.filename).join(' ')].join(' ');
  const corpusTokens = token_set(corpusText);
  const now = Date.now();
  const signals = new Map<string, concept_signals>();
  const ensure = (label: string): concept_signals => {
    const key = concept_key_of(label);
    const existing = signals.get(key);
    if (existing) return existing;
    const signal: concept_signals = {
      label: truncate_text(clean_ws(label), 96), key, sourceRefs: [], chapters: [],
      accuracy: null, attempts: 0, dueCards: 0, retention: null, weakEvidence: [], dependents: 0, isPrerequisite: false, frequency: 0,
    };
    signals.set(key, signal);
    return signal;
  };
  for (const chapter of chapters) {
    const nodeLabel = chapter.concepts[0] || chapter.title;
    const node = ensure(nodeLabel);
    node.frequency++;
    node.chapters.push(chapter.title);
    if (!node.sourceRefs.some(ref => ref.sourceId === chapter.sourceId) && node.sourceRefs.length < 4) {
      node.sourceRefs.push({ sourceId: chapter.sourceId, filename: chapter.filename, revision: material.sources.find(source => source.id === chapter.sourceId)?.revision ?? 1, page: chapter.page, excerpt: chapter.excerpt });
    }
    for (const prerequisite of chapter.prerequisites) {
      const req = ensure(prerequisite);
      req.isPrerequisite = true;
      req.dependents++;
      if (node.sourceRefs[0] && !req.sourceRefs.some(ref => ref.sourceId === node.sourceRefs[0].sourceId)) req.sourceRefs.push({ ...node.sourceRefs[0] });
    }
    for (const concept of chapter.concepts) {
      const item = ensure(concept);
      item.chapters.push(chapter.title);
      if (!item.sourceRefs.length && node.sourceRefs[0]) item.sourceRefs.push({ ...node.sourceRefs[0] });
    }
  }
  if (!signals.size) {
    for (const term of extract_key_terms(corpusText, 6)) ensure(term);
  }
  const allHaystack = new Set([...conceptHaystack, ...corpusTokens]);
  const attach_mastery = (topic: string, accuracy: number, attempts: number, weak: boolean) => {
    const key = concept_key_of(topic);
    let target = signals.get(key);
    if (!target) {
      const similarity = matches_text(topic, allHaystack);
      if (similarity < 0.5) return;
      target = ensure(topic);
      for (const chapter of chapters) {
        const overlap = matches_text(topic, token_set(`${chapter.title} ${chapter.excerpt}`));
        if (overlap >= 0.5) {
          target.chapters.push(chapter.title);
          const source = material.sources.find(item => item.id === chapter.sourceId);
          if (source && !target.sourceRefs.some(ref => ref.sourceId === source.id)) {
            target.sourceRefs.push({ sourceId: source.id, filename: source.filename, revision: source.revision, page: chapter.page, excerpt: chapter.excerpt });
          }
          break;
        }
      }
    }
    target.attempts += attempts;
    target.accuracy = target.accuracy === null ? accuracy : (target.accuracy * (target.attempts - attempts) + accuracy * attempts) / Math.max(1, target.attempts);
    if (weak) target.weakEvidence.push(`Practice accuracy ${Math.round(accuracy * 100)}% across ${attempts} attempt${attempts === 1 ? '' : 's'}.`);
  };
  if (profile) {
    for (const item of profile.mastery) {
      if (item.total > 0) attach_mastery(item.topic, item.accuracy, item.attempts, item.accuracy < 0.7);
    }
    for (const topic of profile.intelligence?.topics ?? []) {
      if (topic.attempts > 0 && topic.total > 0) attach_mastery(topic.topic, topic.accuracy, topic.attempts, topic.accuracy < 0.7);
      if (topic.accuracy > 0 && topic.accuracy < 0.7 && topic.evidenceBand !== 'none') attach_mastery(topic.topic, topic.accuracy, Math.max(1, topic.attempts), true);
    }
    for (const item of profile.intelligence?.misconceptions ?? []) {
      const similarity = matches_text(item.topic, allHaystack);
      if (similarity < 0.4) continue;
      const target = ensure(item.topic);
      target.weakEvidence.push(`Misconception (${item.kind}): ${truncate_text(clean_ws(item.evidence || item.suggestion || item.topic), 160)}`);
    }
  }
  for (const weak of answerWeak) {
    const key = concept_key_of(weak);
    let target = signals.get(key);
    if (!target) {
      if (matches_text(weak, allHaystack) < 0.4) continue;
      target = ensure(weak);
    }
    target.weakEvidence.push('Answer Evaluator flagged this concept as weak.');
  }
  for (const row of weakLedger) {
    const key = concept_key_of(row.concept);
    let target = signals.get(key);
    if (!target) {
      if (matches_text(row.concept, allHaystack) < 0.4) continue;
      target = ensure(row.concept);
    }
    target.weakEvidence.push(truncate_text(clean_ws(row.detail || `Weak concept recorded ${row.attempts}×.`), 180));
  }
  const relevantCards = cards.filter(card => {
    if (!signals.size) return true;
    const cardText = `${card.tag} ${card.question}`;
    return matches_text(cardText, allHaystack) >= 0.34 || [...signals.values()].some(signal => matches_text(card.tag, token_set(signal.label)) >= 0.5);
  });
  for (const card of relevantCards) {
    const haystackKey = [...signals.values()].sort((a, b) => matches_text(card.tag, token_set(b.label)) - matches_text(card.tag, token_set(a.label)))[0];
    const similarityTag = haystackKey ? matches_text(card.tag, token_set(haystackKey.label)) : 0;
    const questionTarget = [...signals.values()].sort((a, b) => matches_text(card.question, token_set(b.label)) - matches_text(card.question, token_set(a.label)))[0];
    const similarityQuestion = questionTarget ? matches_text(card.question, token_set(questionTarget.label)) : 0;
    const similarity = Math.max(similarityTag, similarityQuestion);
    if (similarity < 0.34 && signals.size) continue;
    const target = similarityTag >= similarityQuestion ? (haystackKey ?? [...signals.values()][0]) : questionTarget;
    if (!target) continue;
    const due = card.due === null || card.due <= now;
    if (due) target.dueCards++;
    let retention: number | null = card.retrievability ?? null;
    if (retention === null) {
      try { retention = card_retrievability(card, now); } catch { retention = null; }
    }
    if (retention !== null && Number.isFinite(retention)) {
      target.retention = target.retention === null ? retention : Math.min(target.retention, retention);
    }
  }
  void corpusText;
  return { material, profile, cards, weakLedger, answerWeak, chapters, conceptOrder, conceptHaystack, signals, relevantCards, now };
};

// Build a compact, deterministic recommendation from gathered signals.
const build_recommendations = (context: {
  notebookId: string; notebookTitle: string; subject: string;
  sources: material_source[]; chapters: connected_loop_run['chapters'];
  signals: Map<string, concept_signals>; relevantCards: { due: number | null }[];
}): { recommendation: loop_recommendation; alternates: loop_recommendation[]; mastery: connected_loop_run['mastery']; forgetting: connected_loop_run['forgetting'] } => {
  const signals = [...context.signals.values()];
  const masteryList: connected_loop_run['mastery'] = signals.map(signal => {
    const accuracy = signal.accuracy === null ? null : clamp01(signal.accuracy);
    const status: connected_loop_run['mastery'][number]['status'] = accuracy === null
      ? (signal.weakEvidence.length ? 'weak' : 'unassessed')
      : accuracy < 0.6 ? 'weak' : accuracy < 0.85 ? 'learning' : 'mastered';
    return { concept: signal.label, accuracy, attempts: signal.attempts, status, dueCards: signal.dueCards, retention: signal.retention };
  }).sort((a, b) => {
    const rank = { weak: 0, learning: 1, unassessed: 2, mastered: 3 };
    return rank[a.status] - rank[b.status] || (a.accuracy ?? 1) - (b.accuracy ?? 1);
  });
  const dueCards = context.relevantCards.filter(card => card.due === null || card.due <= Date.now()).length;
  const retentions = signals.map(signal => signal.retention).filter((value): value is number => value !== null);
  const averageRetention = retentions.length ? round2(retentions.reduce((sum, value) => sum + value, 0) / retentions.length) : null;
  const atRiskCards = context.relevantCards.filter(card => card.due !== null && card.due <= Date.now()).length;
  const lowRetentionConcepts = signals.filter(signal => signal.retention !== null && signal.retention < 0.75).map(signal => signal.label).slice(0, 6);
  const forgetting = { dueCards, atRiskCards, averageRetention, lowRetentionConcepts };

  const totalSources = context.sources.length;
  const candidateSource = (signal: concept_signals): material_source | null =>
    context.sources.find(source => signal.sourceRefs.some(ref => ref.sourceId === source.id)) ?? context.sources[0] ?? null;

  const build_one = (type: loop_recommendation['type'], signal: concept_signals | null, chapterTitle: string | null, title: string, reason: string, route: string, minutes: number, leverage: number, evidence: string[]): loop_recommendation => {
    const source = signal ? candidateSource(signal) : context.sources[0] ?? null;
    const refs = signal?.sourceRefs?.length ? signal.sourceRefs.slice(0, 4) : (source ? [{ sourceId: source.id, filename: source.filename, revision: source.revision, page: null, excerpt: truncate_text(clean_ws(source.text), 220) }] : []);
    const provenanceSources = refs.filter(ref => context.sources.some(item => item.id === ref.sourceId) || true);
    return {
      type, title, reason, route, estimatedMinutes: Math.round(minutes), concept: signal?.label ?? null,
      leverageScore: round2(leverage),
      provenance: {
        notebookId: context.notebookId,
        notebookTitle: context.notebookTitle,
        sourceIds: provenanceSources.map(ref => ref.sourceId).length ? [...new Set(provenanceSources.map(ref => ref.sourceId))] : context.sources.map(source => source.id).slice(0, 6),
        sources: provenanceSources,
        evidence,
      },
    };
  };

  const candidates: loop_recommendation[] = [];
  for (const signal of signals) {
    const mastery = signal.accuracy === null ? (signal.weakEvidence.length ? 0.25 : 0.45) : clamp01(signal.accuracy);
    const weakness = 1 - mastery;
    const centrality = 1 + signal.dependents * 0.35 + (signal.isPrerequisite ? 0.25 : 0) + Math.min(0.3, signal.frequency * 0.08);
    const forgettingFactor = signal.dueCards > 0 ? 1 + Math.min(0.6, signal.dueCards * 0.12) : 1;
    const retentionPenalty = signal.retention !== null && signal.retention < 0.8 ? 1 + (0.8 - signal.retention) * 0.8 : 1;
    const base = weakness * centrality * forgettingFactor * retentionPenalty;
    const evidence = [
      signal.accuracy !== null ? `Practice accuracy ${Math.round(signal.accuracy * 100)}% over ${signal.attempts} attempt${signal.attempts === 1 ? '' : 's'}.` : signal.weakEvidence.length ? 'No recent scored practice; concept was flagged weak elsewhere.' : 'No practice evidence yet; this concept comes from the notebook sources.',
      signal.dueCards > 0 ? `${signal.dueCards} flashcard${signal.dueCards === 1 ? '' : 's'} due now.` : '',
      signal.retention !== null ? `Estimated retention ${Math.round(signal.retention * 100)}%.` : '',
      signal.dependents > 0 ? `Prerequisite for ${signal.dependents} later concept${signal.dependents === 1 ? '' : 's'}.` : '',
      ...signal.weakEvidence.slice(0, 2),
    ].filter(Boolean);
    const chapter = signal.chapters[0] ?? context.chapters.find(entry => entry.concepts.includes(signal.label))?.title ?? null;
    const scopeParams = `notebook=${encodeURIComponent(context.notebookId)}` + (signal.sourceRefs[0]?.sourceId ? `&sources=${encodeURIComponent(signal.sourceRefs[0].sourceId)}` : '');
    if (signal.dueCards > 0) {
      candidates.push(build_one(
        'review-flashcards', signal, chapter,
        `Review ${signal.dueCards} due flashcard${signal.dueCards === 1 ? '' : 's'} on ${signal.label}`,
        `Forgetting-curve check shows ${signal.dueCards} due card${signal.dueCards === 1 ? '' : 's'} for this concept${signal.retention !== null ? ` and retention near ${Math.round(signal.retention * 100)}%` : ''}.`,
        `/workspace/flashcards?topic=${encodeURIComponent(signal.label)}&${scopeParams}`,
        Math.max(6, Math.min(20, signal.dueCards * 1.5)),
        base * 1.18, evidence,
      ));
    }
    if (signal.accuracy === null || signal.accuracy < 0.85) {
      candidates.push(build_one(
        'practice-quiz', signal, chapter,
        `Targeted practice quiz on ${signal.label}`,
        signal.accuracy !== null ? `${signal.label} is your weakest active concept in this notebook at ${Math.round(signal.accuracy * 100)}% accuracy.` : `Build measurable mastery of ${signal.label} with a short diagnostic quiz.`,
        `/workspace/quiz?topic=${encodeURIComponent(signal.label)}&${scopeParams}`,
        signal.accuracy !== null && signal.accuracy < 0.5 ? 20 : 12,
        base * (signal.accuracy !== null && signal.accuracy < 0.5 ? 1.25 : 1.0), evidence,
      ));
    }
    if (signal.weakEvidence.length || (signal.accuracy !== null && signal.accuracy < 0.7)) {
      candidates.push(build_one(
        'smartnotes', signal, chapter,
        `Rebuild ${signal.label} with a SmartNotes guide`,
        `Weak evidence and mistakes cluster around ${signal.label}; a structured guide with source footnotes repairs the gap faster than more questions alone.`,
        `/workspace/smartnotes?topic=${encodeURIComponent(signal.label)}&${scopeParams}`,
        18, base * 0.95, evidence,
      ));
    }
    if (signal.weakEvidence.length && signal.isPrerequisite) {
      candidates.push(build_one(
        'answer-evaluator', signal, chapter,
        `Write and grade a worked answer on ${signal.label}`,
        `This prerequisite concept has recorded misconceptions; writing a full answer and grading it against a rubric surfaces exactly what is missing.`,
        `/workspace/answer-evaluator?topic=${encodeURIComponent(signal.label)}&${scopeParams}`,
        20, base * 0.9, evidence,
      ));
    }
    const source = candidateSource(signal);
    if (source && chapter) {
      candidates.push(build_one(
        'read-source', signal, chapter,
        `Re-read "${truncate_text(chapter, 70)}" in ${source.filename}`,
        `The source section is the provenance for ${signal.label}; revisit the exact excerpt before practising.`,
        `/workspace/sources/${encodeURIComponent(source.id)}`,
        10, base * 0.72, evidence,
      ));
    }
  }
  if (!candidates.length && context.chapters.length) {
    const chapter = context.chapters[0];
    const source = context.sources[0];
    candidates.push({
      type: 'read-source',
      title: `Start studying "${truncate_text(chapter.title, 80)}"`,
      reason: 'No practice evidence exists for this notebook yet. Read the first source chapter, then take a diagnostic quiz.',
      route: source ? `/workspace/sources/${encodeURIComponent(source.id)}` : `/workspace/notebooks/${encodeURIComponent(context.notebookId)}`,
      estimatedMinutes: 12, concept: chapter.concepts[0] ?? null, leverageScore: 0.5,
      provenance: {
        notebookId: context.notebookId, notebookTitle: context.notebookTitle,
        sourceIds: source ? [source.id] : [], evidence: ['No chapters or concepts have practice evidence yet.'],
        sources: source ? [{ sourceId: source.id, filename: source.filename, revision: source.revision, page: chapter.page, excerpt: chapter.excerpt }] : [],
      },
    });
  }
  if (!candidates.length) {
    candidates.push({
      type: 'read-source',
      title: 'Add study sources to this notebook',
      reason: 'The connected loop needs at least one readable source in this notebook to extract chapters, concepts and prerequisites.',
      route: `/workspace/notebooks/${encodeURIComponent(context.notebookId)}`,
      estimatedMinutes: 5, concept: null, leverageScore: 0.1,
      provenance: { notebookId: context.notebookId, notebookTitle: context.notebookTitle, sourceIds: [], sources: [], evidence: ['Notebook has no readable source text yet.'] },
    });
  }
  candidates.sort((a, b) => b.leverageScore - a.leverageScore || a.title.localeCompare(b.title));
  const deduped: loop_recommendation[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const key = `${candidate.type}|${candidate.concept}|${candidate.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(candidate);
  }
  const recommendation = deduped[0];
  const alternates = deduped.slice(1, 5);
  return { recommendation, alternates, mastery: masteryList.slice(0, 40), forgetting };
};

const build_planner_proposal = (
  context: { owner: string; notebookId: string; notebookTitle: string },
  recommendation: loop_recommendation,
  mastery: connected_loop_run['mastery'],
  forgetting: connected_loop_run['forgetting'],
): planner_proposal | null => {
  const weak = mastery.filter(item => item.status === 'weak').slice(0, 4);
  const tasks: planner_proposal_task[] = [];
  const addTask = (title: string, concept: string | null, reason: string, estMins: number, priority: number, dueInDays: number, sourceRefs: loop_source_ref[]) => {
    if (tasks.length >= 4) return;
    if (tasks.some(task => task.concept === concept && task.title === title)) return;
    tasks.push({ title: truncate_text(title, 110), concept, reason: truncate_text(reason, 220), estMins: Math.max(5, Math.min(90, Math.round(estMins))), priority, dueInDays, sourceRefs: sourceRefs.slice(0, 2) });
  };
  for (const item of weak) {
    const sourceRefs = recommendation.provenance.sources.filter(ref => ref.excerpt.toLowerCase().includes(item.concept.toLowerCase())).slice(0, 2);
    addTask(
      `Revise ${item.concept}`,
      item.concept,
      item.accuracy !== null ? `Accuracy ${Math.round(item.accuracy * 100)}% over ${item.attempts} attempt${item.attempts === 1 ? '' : 's'}.` : 'Flagged weak from earlier practice or answer grading.',
      20, 2, tasks.length === 0 ? 0 : 1, sourceRefs,
    );
  }
  if (forgetting.dueCards > 0) {
    addTask(
      `Review ${forgetting.dueCards} due flashcard${forgetting.dueCards === 1 ? '' : 's'} for ${context.notebookTitle.slice(0, 50)}`,
      recommendation.concept,
      `Forgetting-curve check found ${forgetting.dueCards} due card${forgetting.dueCards === 1 ? '' : 's'}${forgetting.averageRetention !== null ? `; average retention ${Math.round(forgetting.averageRetention * 100)}%` : ''}.`,
      Math.max(8, Math.min(25, forgetting.dueCards * 1.5)), 3, 0, recommendation.provenance.sources.slice(0, 2),
    );
  }
  if (recommendation.type !== 'read-source' || !tasks.length) {
    addTask(
      recommendation.title,
      recommendation.concept,
      recommendation.reason,
      recommendation.estimatedMinutes, 4, tasks.length === 0 ? 0 : 1,
      recommendation.provenance.sources.slice(0, 2),
    );
  }
  if (!tasks.length) return null;
  const now = Date.now();
  const proposal: planner_proposal = {
    id: randomUUID(),
    notebookId: context.notebookId,
    notebookTitle: context.notebookTitle,
    status: 'pending',
    summary: `Reviewable revision plan from the Connected Learning Loop: ${tasks.length} task${tasks.length === 1 ? '' : 's'} (${tasks.reduce((sum, task) => sum + task.estMins, 0)} min). Nothing is added to your Planner until you accept.`,
    tasks,
    createdAt: now,
    updatedAt: now,
  };
  with_suite_db(db => {
    db.prepare("update planner_proposals set status = 'superseded', updated = ? where owner = ? and notebook_id = ? and status = 'pending'")
      .run(now, context.owner, context.notebookId);
    db.prepare('insert into planner_proposals (id, owner, notebook_id, status, payload_json, created, updated) values (?, ?, ?, ?, ?, ?, ?)')
      .run(proposal.id, context.owner, context.notebookId, proposal.status, JSON.stringify(proposal), now, now);
    prune_owner_rows(db, 'planner_proposals', context.owner, 60, 'updated');
  });
  return proposal;
};

export const run_connected_loop = (token: string, raw: unknown): connected_loop_run => {
  const owner = owner_of(token);
  const parsed = z.object({ notebookId: z.uuid() }).strict().safeParse(raw);
  if (!parsed.success) throw new WorkspaceError('bad_request', 'notebookId is required');
  const notebookId = parsed.data.notebookId;
  const notebook = with_workspace_db(db => require_owned_notebook(db, owner, notebookId));
  const gathered = gather_signals(token, owner, notebookId);
  const warnings: string[] = [];
  if (!gathered.material.sources.length) warnings.push('This notebook has no readable sources yet; concepts were limited to practice history.');
  const built = build_recommendations({
    notebookId, notebookTitle: notebook.title, subject: notebook.subject || 'General',
    sources: gathered.material.sources, chapters: gathered.chapters, signals: gathered.signals, relevantCards: gathered.relevantCards,
  });
  const plannerProposal = build_planner_proposal({ owner, notebookId, notebookTitle: notebook.title }, built.recommendation, built.mastery, built.forgetting);
  const weakCount = built.mastery.filter(item => item.status === 'weak').length;
  const masteredCount = built.mastery.filter(item => item.status === 'mastered').length;
  const steps: loop_step[] = [
    {
      step: 1,
      title: 'Extract structure from notebook sources',
      summary: `${gathered.chapters.length} chapter${gathered.chapters.length === 1 ? '' : 's'} and ${built.mastery.length} concept${built.mastery.length === 1 ? '' : 's'} extracted from ${gathered.material.sources.length} source${gathered.material.sources.length === 1 ? '' : 's'}.`,
      details: gathered.chapters.slice(0, 8).map(chapter => `${chapter.title} (${chapter.filename}${chapter.page ? `, p. ${chapter.page}` : ''})${chapter.prerequisites.length ? ` — after: ${chapter.prerequisites.join(', ')}` : ''}`),
      data: { chapters: gathered.chapters.length, concepts: built.mastery.length, sources: gathered.material.sources.length },
    },
    {
      step: 2,
      title: 'Check mastery and forgetting curve',
      summary: `${built.mastery.length} concepts checked · ${masteredCount} mastered · ${weakCount} weak · ${built.forgetting.dueCards} due card${built.forgetting.dueCards === 1 ? '' : 's'}${built.forgetting.averageRetention !== null ? ` · avg retention ${Math.round(built.forgetting.averageRetention * 100)}%` : ''}.`,
      details: built.mastery.slice(0, 8).map(item => `${item.concept}: ${item.status}${item.accuracy !== null ? ` (${Math.round(item.accuracy * 100)}%, ${item.attempts} attempts)` : ''}${item.dueCards ? ` · ${item.dueCards} due` : ''}`),
      data: { dueCards: built.forgetting.dueCards, averageRetention: built.forgetting.averageRetention, weak: weakCount },
    },
    {
      step: 3,
      title: 'Review mistakes and misconceptions',
      summary: `${gathered.weakLedger.length} weak-concept record${gathered.weakLedger.length === 1 ? '' : 's'} and ${gathered.answerWeak.length} answer-evaluator flag${gathered.answerWeak.length === 1 ? '' : 's'} available.`,
      details: [
        ...built.mastery.filter(item => item.status === 'weak').slice(0, 4).map(item => `Weak concept: ${item.concept}${item.accuracy !== null ? ` (${Math.round(item.accuracy * 100)}%)` : ''}`),
        ...gathered.profile?.intelligence?.misconceptions?.slice(0, 3).map(item => `Misconception (${item.kind}): ${truncate_text(clean_ws(item.evidence || item.suggestion || item.topic), 140)}`) ?? [],
      ],
    },
    {
      step: 4,
      title: 'Identify prerequisite gaps',
      summary: `${[...gathered.signals.values()].filter(signal => signal.isPrerequisite).length} prerequisite concept${[...gathered.signals.values()].filter(signal => signal.isPrerequisite).length === 1 ? '' : 's'} mapped to later chapters.`,
      details: built.mastery.filter(item => item.status === 'weak').slice(0, 5).map(item => {
        const signal = gathered.signals.get(concept_key_of(item.concept));
        return `${item.concept}${signal?.isPrerequisite ? ` unlocks ${signal.dependents} later concept${signal.dependents === 1 ? '' : 's'}` : ''}.`;
      }).filter(Boolean),
    },
    {
      step: 5,
      title: 'Prepare reviewable Planner revision proposal',
      summary: plannerProposal
        ? `${plannerProposal.tasks.length} task${plannerProposal.tasks.length === 1 ? '' : 's'} staged for review (${plannerProposal.tasks.reduce((sum, task) => sum + task.estMins, 0)} min). Accept to add them to your Planner.`
        : 'No revision tasks needed right now.',
      details: plannerProposal?.tasks.map(task => `${task.title} · ${task.estMins} min · due in ${task.dueInDays} day${task.dueInDays === 1 ? '' : 's'} — ${task.reason}`) ?? [],
      data: plannerProposal ? { proposalId: plannerProposal.id, tasks: plannerProposal.tasks.length } : {},
    },
    {
      step: 6,
      title: 'Recommend the highest-leverage next activity',
      summary: `${built.recommendation.title} (~${built.recommendation.estimatedMinutes} min, leverage ${built.recommendation.leverageScore}).`,
      details: [built.recommendation.reason, ...built.recommendation.provenance.evidence, built.recommendation.route],
      data: { type: built.recommendation.type, leverage: built.recommendation.leverageScore },
    },
    {
      step: 7,
      title: 'Persist the loop state with provenance',
      summary: 'Loop run stored with notebook, source revisions and evidence so the recommendation stays auditable.',
      details: [
        `Notebook: ${notebook.title} · Subject: ${notebook.subject || 'General'}`,
        ...gathered.material.sources.slice(0, 5).map(source => `Source: ${source.filename} (revision ${source.revision})`),
      ],
    },
  ];
  const id = randomUUID();
  const createdAt = Date.now();
  const run: connected_loop_run = {
    id,
    notebookId,
    notebookTitle: notebook.title,
    notebookSubject: notebook.subject || 'General',
    createdAt,
    steps,
    recommendation: built.recommendation,
    alternates: built.alternates,
    plannerProposal,
    chapters: gathered.chapters,
    mastery: built.mastery,
    forgetting: built.forgetting,
    warnings,
  };
  with_suite_db(db => {
    db.prepare('insert into connected_loop_runs (id, owner, notebook_id, recommendation_json, steps_json, created) values (?, ?, ?, ?, ?, ?)')
      .run(id, owner, notebookId, JSON.stringify(built.recommendation), JSON.stringify(run), createdAt);
    prune_owner_rows(db, 'connected_loop_runs', owner, 60, 'created');
  });
  return run;
};

export const list_connected_loop_runs = (token: string, limit = 12): connected_loop_run[] => {
  const owner = owner_of(token);
  const capped = Math.max(1, Math.min(40, Math.floor(limit)));
  return with_suite_db(db => db.prepare(
    'select id, steps_json, created from connected_loop_runs where owner = ? order by created desc, id desc limit ?'
  ).all(owner, capped).map(row => safe_parse_json<connected_loop_run>(row.steps_json, {
    id: String(row.id), notebookId: '', notebookTitle: '', notebookSubject: 'General', createdAt: Number(row.created),
    steps: [], recommendation: {
      type: 'read-source', title: '', reason: '', route: '', estimatedMinutes: 0, concept: null, leverageScore: 0,
      provenance: { notebookId: '', notebookTitle: '', sourceIds: [], sources: [], evidence: [] },
    },
    alternates: [], plannerProposal: null, chapters: [], mastery: [], forgetting: { dueCards: 0, atRiskCards: 0, averageRetention: null, lowRetentionConcepts: [] }, warnings: [],
  })));
};

const map_proposal_row = (row: Record<string, unknown>): planner_proposal => safe_parse_json<planner_proposal>(row.payload_json, {
  id: String(row.id), notebookId: String(row.notebook_id), notebookTitle: '', status: 'pending', summary: '', tasks: [],
  createdAt: Number(row.created), updatedAt: Number(row.updated),
});

export const list_planner_proposals = (token: string, notebookId?: string): planner_proposal[] => {
  const owner = owner_of(token);
  return with_suite_db(db => {
    const rows = notebookId
      ? db.prepare('select id, notebook_id, payload_json, created, updated from planner_proposals where owner = ? and notebook_id = ? order by updated desc, id desc limit 30').all(owner, notebookId)
      : db.prepare('select id, notebook_id, payload_json, created, updated from planner_proposals where owner = ? order by updated desc, id desc limit 30').all(owner);
    return rows.map(map_proposal_row);
  });
};

export const connected_loop_overview = (token: string) => {
  const owner = owner_of(token);
  const runs = list_connected_loop_runs(token, 8);
  const proposals = list_planner_proposals(token).slice(0, 12);
  const notebooks = with_workspace_db(db => db.prepare(
    'SELECT id, title, subject, is_default, created, updated, archived FROM notebooks WHERE owner = ? ORDER BY archived IS NOT NULL, updated DESC LIMIT 40'
  ).all(owner).map(row => ({ id: String(row.id), title: String(row.title), subject: String(row.subject || 'General'), archived: row.archived !== null && row.archived !== undefined })));
  return { notebooks, runs, proposals };
};

export const accept_planner_proposal = (token: string, raw: unknown) => {
  const owner = owner_of(token);
  const parsed = z.object({ action: z.literal('accept-plan'), proposalId: z.uuid(), dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).strict().safeParse(raw);
  if (!parsed.success) throw new WorkspaceError('bad_request', 'invalid planner proposal action');
  const proposal = with_suite_db(db => {
    const row = db.prepare('select id, notebook_id, status, payload_json, created, updated from planner_proposals where owner = ? and id = ?').get(owner, parsed.data.proposalId);
    return row ? { status: String(row.status), payload: map_proposal_row(row) } : null;
  });
  if (!proposal) throw new WorkspaceError('not_found', 'planner proposal not found');
  if (proposal.status !== 'pending') throw new WorkspaceError('conflict', `proposal is already ${proposal.status}`);
  if (!proposal.payload.tasks.length) throw new WorkspaceError('bad_request', 'proposal has no tasks');
  const now = Date.now();
  const planner = ensure_planner_schema(open_db('planner.sqlite'));
  const existingCount = Number(planner.prepare('select count(*) as total from tasks where owner = ?').get(owner)?.total ?? 0);
  if (existingCount + proposal.payload.tasks.length > 1000) {
    planner.close();
    throw new WorkspaceError('conflict', 'planner task limit reached');
  }
  const createdTaskIds: string[] = [];
  try {
    planner.exec('begin immediate');
    try {
      for (const task of proposal.payload.tasks) {
        const id = randomUUID();
        const baseDay = parsed.data.dueDate ? new Date(`${parsed.data.dueDate}T23:59:00`) : new Date(now);
        if (Number.isNaN(baseDay.getTime())) throw new WorkspaceError('bad_request', 'invalid due date');
        const dueDate = new Date(baseDay);
        dueDate.setDate(dueDate.getDate() + task.dueInDays);
        dueDate.setHours(23, 59, 0, 0);
        const dueAt = dueDate.toISOString();
        const createdAt = new Date(now).toISOString();
        const record = {
          id, title: task.title, course: 'Revision', status: 'todo', dueAt,
          estMins: task.estMins, priority: task.priority, notes: `Connected Learning Loop · ${task.reason}`,
          steps: ['Open the linked notebook or activity', 'Work through the focus concept', 'Mark what still feels shaky'],
          createdAt, updatedAt: createdAt, revision: true, revisionSource: `connected-loop:${proposal.payload.notebookId}`,
          revisionReason: task.reason,
        };
        planner.prepare('insert into tasks (id, owner, due, data) values (?, ?, ?, ?)').run(id, owner, dueAt, JSON.stringify(record));
        planner.prepare('insert into planner_events (owner, at, data) values (?, ?, ?)').run(owner, now, JSON.stringify({ type: 'task.created', task: record }));
        createdTaskIds.push(id);
      }
      planner.exec('commit');
    } catch (err) {
      if (planner.isTransaction) planner.exec('rollback');
      throw err;
    }
  } finally {
    planner.close();
  }
  const updatedAt = Date.now();
  const accepted: planner_proposal = { ...proposal.payload, status: 'accepted', updatedAt, acceptedTaskIds: createdTaskIds };
  with_suite_db(db => {
    db.prepare('update planner_proposals set status = ?, payload_json = ?, updated = ? where owner = ? and id = ?')
      .run('accepted', JSON.stringify(accepted), updatedAt, owner, accepted.id);
  });
  return { proposal: accepted, createdTaskIds };
};

export const reject_planner_proposal = (token: string, raw: unknown): planner_proposal => {
  const owner = owner_of(token);
  const parsed = z.object({ action: z.literal('reject-plan'), proposalId: z.uuid() }).strict().safeParse(raw);
  if (!parsed.success) throw new WorkspaceError('bad_request', 'invalid planner proposal action');
  const existing = with_suite_db(db => {
    const row = db.prepare('select id, notebook_id, status, payload_json, created, updated from planner_proposals where owner = ? and id = ?').get(owner, parsed.data.proposalId);
    return row ? map_proposal_row(row) : null;
  });
  if (!existing) throw new WorkspaceError('not_found', 'planner proposal not found');
  if (existing.status !== 'pending') throw new WorkspaceError('conflict', `proposal is already ${existing.status}`);
  const rejected: planner_proposal = { ...existing, status: 'rejected', updatedAt: Date.now() };
  with_suite_db(db => {
    db.prepare('update planner_proposals set status = ?, payload_json = ?, updated = ? where owner = ? and id = ?')
      .run('rejected', JSON.stringify(rejected), rejected.updatedAt, owner, rejected.id);
  });
  return rejected;
};

export const get_connected_loop_run = (token: string, id: string): connected_loop_run | null => {
  const owner = owner_of(token);
  if (!/^[a-f0-9-]{36}$/i.test(id)) return null;
  return with_suite_db(db => {
    const row = db.prepare('select steps_json from connected_loop_runs where owner = ? and id = ?').get(owner, id);
    return row ? safe_parse_json<connected_loop_run>(row.steps_json, null as unknown as connected_loop_run) : null;
  });
};


