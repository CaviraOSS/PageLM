import { assert_owner } from '../workspace/db.ts';
import { get_profile } from '../ai/learning.ts';
import { list_cards } from '../study/flashcards.ts';
import { listSmartNotesDocuments } from '../study/smartnotes-store.ts';
import { chapters_from_segments, clean_ws, concept_key_of, extract_key_terms, truncate_text } from './content.ts';
import { list_owned_notebooks, load_notebook_material } from './provenance.ts';
import { list_assignments } from './assignments.ts';
import { list_courses } from './courses.ts';
import { list_code_exercises } from './code-lab.ts';
import { list_math_runs } from './math-lab.ts';
import { list_answer_submissions } from './answer-evaluator.ts';
import { owner_of, safe_parse_json, with_suite_db } from './store.ts';

export type atlas_source_ref = { sourceId: string; filename: string; notebookId: string | null; notebookTitle: string; revision: number; page: number | null; excerpt: string };
export type atlas_artifact_ref = { kind: string; id: string; title: string; route: string };

export type atlas_node = {
  id: string;
  label: string;
  subject: string;
  subjects: string[];
  mastery: number;
  assessed: boolean;
  confidence: number;
  attempts: number;
  correct: number;
  total: number;
  sourceCount: number;
  artifactCount: number;
  sources: atlas_source_ref[];
  artifacts: atlas_artifact_ref[];
  keywords: string[];
  weak: boolean;
  score: number;
  layer: number;
  x: number;
  y: number;
};

export type atlas_edge = {
  from: string;
  to: string;
  kind: 'prerequisite' | 'related' | 'sequence';
  weight: number;
};

export type concept_atlas = {
  updatedAt: number;
  stats: {
    concepts: number;
    edges: number;
    assessed: number;
    weak: number;
    sources: number;
    artifacts: number;
    notebooks: number;
    averageMastery: number;
  };
  subjects: { name: string; concepts: number; mastery: number }[];
  nodes: atlas_node[];
  edges: atlas_edge[];
};

type node_acc = {
  id: string;
  label: string;
  subject: string;
  subjects: Set<string>;
  sources: Map<string, atlas_source_ref>;
  artifacts: Map<string, atlas_artifact_ref>;
  keywords: Set<string>;
  attempts: number;
  correct: number;
  total: number;
  frequency: number;
  weak: boolean;
};

const MAX_NODES = 220;
const MAX_EDGES = 1400;

const ensure_node = (map: Map<string, node_acc>, rawLabel: string, subject: string): node_acc | null => {
  const label = truncate_text(clean_ws(rawLabel), 96);
  if (label.length < 2) return null;
  const id = concept_key_of(label);
  if (!id) return null;
  const existing = map.get(id);
  if (existing) {
    existing.subjects.add(subject);
    if (subject !== 'General' && existing.subject === 'General') existing.subject = subject;
    return existing;
  }
  const acc: node_acc = {
    id, label, subject, subjects: new Set([subject]),
    sources: new Map(), artifacts: new Map(), keywords: new Set([id]),
    attempts: 0, correct: 0, total: 0, frequency: 0, weak: false,
  };
  map.set(id, acc);
  return acc;
};

const add_source = (node: node_acc | null, ref: atlas_source_ref): void => {
  if (!node || node.sources.has(ref.sourceId)) return;
  if (node.sources.size >= 8) return;
  node.sources.set(ref.sourceId, ref);
};

const add_artifact = (node: node_acc | null, ref: atlas_artifact_ref): void => {
  if (!node) return;
  const key = `${ref.kind}:${ref.id}`;
  if (node.artifacts.has(key) || node.artifacts.size >= 8) return;
  node.artifacts.set(key, ref);
};

export const build_concept_atlas = (token: string): concept_atlas => {
  const owner = owner_of(token);
  const nodes = new Map<string, node_acc>();
  const edges = new Map<string, atlas_edge>();
  const add_edge = (from: string, to: string, kind: atlas_edge['kind'], weight: number): void => {
    if (from === to || !from || !to) return;
    const key = `${kind}|${from}|${to}`;
    const existing = edges.get(key);
    if (existing) existing.weight = Math.min(3, Number((existing.weight + weight * 0.5).toFixed(2)));
    else if (edges.size < MAX_EDGES * 2) edges.set(key, { from, to, kind, weight: Math.round(weight * 100) / 100 });
  };

  const notebooks = list_owned_notebooks(owner);
  const sourceIdsSeen = new Set<string>();
  let notebookCount = 0;
  for (const notebook of notebooks) {
    let material: ReturnType<typeof load_notebook_material>;
    try { material = load_notebook_material(owner, notebook.id, { limit: 8 }); }
    catch { continue; }
    if (!material.sources.length) continue;
    notebookCount++;
    const subject = notebook.subject || 'General';
    for (const source of material.sources) {
      sourceIdsSeen.add(source.id);
      const chapters = chapters_from_segments(
        source.segments.length ? source.segments : [{ segment: 1, page: null, label: null, text: source.text }],
        source.filename.replace(/\.[a-z0-9]{1,6}$/i, ''),
        6,
      );
      const sourceRef: atlas_source_ref = {
        sourceId: source.id, filename: source.filename, notebookId: notebook.id, notebookTitle: notebook.title,
        revision: source.revision, page: chapters[0]?.page ?? null, excerpt: truncate_text(clean_ws(source.text), 240),
      };
      let previousPrimary: string | null = null;
      for (const chapter of chapters) {
        if (!chapter.text.trim()) continue;
        const terms = extract_key_terms(chapter.text, 5);
        const chapterTitle = chapter.title && chapter.title.length >= 3 && chapter.title.length <= 72 &&
          !/^(untitled|page\s+\d+|document|source)$/i.test(chapter.title) ? chapter.title : '';
        const chapterNodes: node_acc[] = [];
        if (chapterTitle) {
          const titleNode = ensure_node(nodes, chapterTitle, subject);
          if (titleNode) { titleNode.frequency += 1; add_source(titleNode, { ...sourceRef, page: chapter.page }); chapterNodes.push(titleNode); }
        }
        for (const term of terms) {
          const node = ensure_node(nodes, term, subject);
          if (!node) continue;
          node.frequency += 1;
          for (const word of term.toLowerCase().split(/\s+/)) if (word.length >= 3) node.keywords.add(word);
          add_source(node, { ...sourceRef, page: chapter.page });
          chapterNodes.push(node);
        }
        const uniqueChapter = [...new Map(chapterNodes.map(node => [node.id, node])).values()].slice(0, 5);
        for (let i = 0; i < uniqueChapter.length; i++) {
          for (let j = i + 1; j < uniqueChapter.length; j++) {
            add_edge(uniqueChapter[i].id, uniqueChapter[j].id, 'related', 0.35);
          }
        }
        const primary = uniqueChapter[0]?.id ?? null;
        if (primary && previousPrimary && primary !== previousPrimary) add_edge(previousPrimary, primary, 'sequence', 0.3);
        if (primary) previousPrimary = primary;
      }
    }
  }

  let profile: ReturnType<typeof get_profile> | null = null;
  try { profile = get_profile(token); } catch { profile = null; }
  if (profile) {
    const add_evidence = (topic: string, correct: number, total: number, attempts: number, weak?: boolean) => {
      const node = ensure_node(nodes, topic, 'General');
      if (!node) return;
      node.correct += Math.max(0, Number(correct) || 0);
      node.total += Math.max(0, Number(total) || 0);
      node.attempts += Math.max(1, Number(attempts) || 1);
      if (weak) node.weak = true;
    };
    for (const item of profile.mastery) {
      add_evidence(item.topic, item.correct, item.total, item.attempts, item.accuracy < 0.7);
    }
    const intelligence = profile.intelligence;
    if (intelligence?.topics) {
      for (const item of intelligence.topics) {
        if (item.total > 0) {
          const node = ensure_node(nodes, item.topic, 'General');
          if (node) {
            // card-only topics have no scored total; question topics already counted above, so only patch card exposure.
            if (node.total === 0 && item.attempts > 0) { node.attempts += item.attempts; node.correct += item.correct; node.total += item.total; }
            if (item.accuracy > 0 && item.accuracy < 0.7 && item.attempts > 0) node.weak = true;
          }
        }
      }
    }
    if (intelligence?.syllabus) {
      for (const item of intelligence.syllabus) {
        const target = ensure_node(nodes, item.topic, 'General');
        if (!target) continue;
        for (const prerequisite of item.prerequisites) {
          const req = ensure_node(nodes, prerequisite, 'General');
          if (!req) continue;
          add_edge(req.id, target.id, 'prerequisite', 1);
        }
      }
    }
    for (const weak of profile.weakTopics) {
      const node = ensure_node(nodes, weak.topic, 'General');
      if (node) node.weak = true;
    }
  }

  const suiteWeak = with_suite_db(db => db.prepare('select concept, detail from weak_concepts where owner = ? order by updated desc limit 120').all(owner));
  for (const row of suiteWeak) {
    const node = ensure_node(nodes, String(row.concept), 'General');
    if (node) { node.weak = true; node.attempts = Math.max(node.attempts, 1); }
  }

  for (const course of list_courses(token, 40)) {
    const subject = course.subject || 'General';
    const courseArtifact = (moduleTitle: string) => ({
      kind: 'course', id: `${course.id}:${concept_key_of(moduleTitle)}`, title: truncate_text(`${course.title} — ${moduleTitle}`, 110),
      route: `/workspace/courses?id=${encodeURIComponent(course.id)}`,
    });
    let previousModule: string | null = null;
    for (const module of course.modules) {
      const moduleLabel = module.concepts[0] || module.title;
      const moduleNode = ensure_node(nodes, moduleLabel, subject);
      add_artifact(moduleNode, courseArtifact(module.title));
      for (const prerequisite of module.prerequisites) {
        const req = ensure_node(nodes, prerequisite, subject);
        if (req && moduleNode) add_edge(req.id, moduleNode.id, 'prerequisite', 1);
      }
      if (previousModule && moduleNode) add_edge(previousModule, moduleNode.id, 'sequence', 0.5);
      for (const concept of module.concepts) {
        const node = ensure_node(nodes, concept, subject);
        add_artifact(node, courseArtifact(module.title));
        if (node && moduleNode && node.id !== moduleNode.id) add_edge(moduleNode.id, node.id, 'related', 0.4);
      }
      for (const lesson of module.lessons) {
        for (const term of lesson.keyTerms.slice(0, 4)) {
          const node = ensure_node(nodes, term, subject);
          add_artifact(node, courseArtifact(lesson.title));
          if (node && moduleNode && node.id !== moduleNode.id) add_edge(moduleNode.id, node.id, 'related', 0.3);
        }
      }
      if (moduleNode) previousModule = moduleNode.id;
    }
  }

  for (const assignment of list_assignments(token, 60)) {
    const subject = assignment.subject || 'General';
    const topicLabel = assignment.payload.topic || assignment.title;
    const node = ensure_node(nodes, topicLabel, subject);
    add_artifact(node, { kind: 'assignment', id: assignment.id, title: assignment.title, route: `/workspace/assignments?id=${encodeURIComponent(assignment.id)}` });
    const titleConcept = ensure_node(nodes, assignment.title, subject);
    add_artifact(titleConcept, { kind: 'assignment', id: assignment.id, title: assignment.title, route: `/workspace/assignments?id=${encodeURIComponent(assignment.id)}` });
    if (node && titleConcept && node.id !== titleConcept.id) add_edge(node.id, titleConcept.id, 'related', 0.4);
  }

  for (const exercise of list_code_exercises(token, 50)) {
    const parts = exercise.topic.split(/[·|/,]/).map(part => part.trim()).filter(part => part.length >= 3);
    for (const part of [exercise.title, ...parts]) {
      const node = ensure_node(nodes, part, 'Computer Science');
      add_artifact(node, { kind: 'code-exercise', id: exercise.id, title: exercise.title, route: `/workspace/code-lab?exercise=${encodeURIComponent(exercise.id)}` });
    }
    if (parts.length >= 2) {
      const a = ensure_node(nodes, parts[0], 'Computer Science');
      const b = ensure_node(nodes, parts[1], 'Computer Science');
      if (a && b) add_edge(a.id, b.id, 'related', 0.6);
    }
  }

  for (const run of list_math_runs(token, 40)) {
    if (run.topic && run.topic !== 'Mathematics') {
      const node = ensure_node(nodes, run.topic, 'Mathematics');
      add_artifact(node, { kind: 'math-run', id: run.id, title: truncate_text(`${run.operation}: ${run.result.summary}`, 110), route: `/workspace/math-lab?run=${encodeURIComponent(run.id)}` });
    }
  }

  for (const submission of list_answer_submissions(token, 30)) {
    for (const weak of submission.weakConcepts.slice(0, 6)) {
      const node = ensure_node(nodes, weak.concept, 'General');
      add_artifact(node, { kind: 'answer-sheet', id: submission.id, title: submission.title, route: `/workspace/answer-evaluator?id=${encodeURIComponent(submission.id)}` });
      if (node) node.weak = true;
    }
  }

  try {
    for (const doc of listSmartNotesDocuments(token).slice(0, 30)) {
      const terms = extract_key_terms(doc.title, 3);
      const matched = terms.map(term => nodes.get(concept_key_of(term))).filter((node): node is node_acc => !!node);
      const targets = matched.length ? matched : [ensure_node(nodes, doc.title, 'General')].filter((node): node is node_acc => !!node);
      for (const node of targets) {
        add_artifact(node, { kind: 'smartnotes', id: doc.id, title: doc.title, route: `/workspace/smartnotes?note=${encodeURIComponent(doc.id)}` });
      }
    }
  } catch { /* smartnotes store is optional */ }

  try {
    const cards = list_cards(token);
    const tagCounts = new Map<string, number>();
    for (const card of cards.slice(0, 300)) {
      const tag = clean_ws(card.tag || '');
      if (tag.length < 2 || tag.toLowerCase() === 'general') continue;
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
    for (const [tag, count] of [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)) {
      const node = ensure_node(nodes, tag, 'General');
      add_artifact(node, { kind: 'flashcards', id: `tag:${concept_key_of(tag)}`, title: `Flashcards · ${tag} (${count})`, route: `/workspace/flashcards?tag=${encodeURIComponent(tag)}` });
    }
  } catch { /* flashcard store is optional */ }

  // Drop placeholder nodes with no evidence at all.
  for (const [id, node] of nodes) {
    if (!node.sources.size && !node.artifacts.size && node.total === 0 && node.attempts === 0 && !node.weak && node.frequency === 0) nodes.delete(id);
  }

  const scored = [...nodes.values()].map(node => {
    const accuracy = node.total > 0 ? node.correct / node.total : null;
    const assessed = accuracy !== null;
    const mastery = assessed ? Math.max(0, Math.min(1, accuracy)) : node.weak ? 0.25 : 0;
    const evidence = Math.min(1, node.sources.size * 0.16 + node.frequency * 0.03 + node.artifacts.size * 0.12);
    const practiceConfidence = assessed ? Math.min(1, 0.35 + node.attempts * 0.12 + Math.min(0.25, node.total / 40)) : node.weak ? Math.max(0.35, evidence) : evidence * 0.8;
    const confidence = Math.max(0, Math.min(1, practiceConfidence));
    const score = (assessed ? 4 : 0) + (node.weak ? 3 : 0) + node.sources.size * 2 + node.artifacts.size * 1.5 + Math.min(6, node.frequency * 0.4) + Math.min(4, node.attempts * 0.3);
    return { node, mastery, assessed, confidence, score };
  }).sort((a, b) => b.score - a.score || a.node.label.localeCompare(b.node.label));

  const kept = scored.slice(0, MAX_NODES);
  const keptIds = new Set(kept.map(item => item.node.id));
  const edgeList = [...edges.values()]
    .filter(edge => keptIds.has(edge.from) && keptIds.has(edge.to))
    .sort((a, b) => b.weight - a.weight || a.from.localeCompare(b.from))
    .slice(0, MAX_EDGES);

  // Layer assignment from prerequisite edges (bounded relaxation keeps cycles harmless).
  const layers = new Map<string, number>();
  for (const item of kept) layers.set(item.node.id, 0);
  const prerequisites = edgeList.filter(edge => edge.kind === 'prerequisite');
  for (let iteration = 0; iteration < 14; iteration++) {
    let changed = false;
    for (const edge of prerequisites) {
      if (!keptIds.has(edge.from) || !keptIds.has(edge.to)) continue;
      const want = (layers.get(edge.from) ?? 0) + 1;
      if ((layers.get(edge.to) ?? 0) < want && want <= 10) {
        layers.set(edge.to, want);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const maxLayer = Math.max(0, ...[...layers.values()]);
  const grouped = new Map<number, typeof kept>();
  for (const item of kept) {
    const layer = layers.get(item.node.id) ?? 0;
    const bucket = grouped.get(layer) ?? [];
    bucket.push(item);
    grouped.set(layer, bucket);
  }

  const atlasNodes: atlas_node[] = [];
  for (const [layer, bucket] of [...grouped.entries()].sort((a, b) => a[0] - b[0])) {
    bucket.sort((a, b) => b.score - a.score || a.node.label.localeCompare(b.node.label));
    const width = Math.max(1, bucket.length);
    bucket.forEach((item, index) => {
      atlasNodes.push({
        id: item.node.id,
        label: item.node.label,
        subject: item.node.subject,
        subjects: [...item.node.subjects],
        mastery: Math.round(item.mastery * 1000) / 1000,
        assessed: item.assessed,
        confidence: Math.round(item.confidence * 1000) / 1000,
        attempts: item.node.attempts,
        correct: item.node.correct,
        total: item.node.total,
        sourceCount: item.node.sources.size,
        artifactCount: item.node.artifacts.size,
        sources: [...item.node.sources.values()],
        artifacts: [...item.node.artifacts.values()],
        keywords: [...item.node.keywords].slice(0, 10),
        weak: item.node.weak,
        score: Math.round(item.score * 100) / 100,
        layer: maxLayer > 0 ? Math.min(1, layer / maxLayer) : 0,
        x: Math.round(((index + 1) / (width + 1)) * 1000) / 1000,
        y: Math.round((1 - (maxLayer > 0 ? layer / maxLayer : 0)) * 1000) / 1000,
      });
    });
  }

  const subjectStats = new Map<string, { concepts: number; masterySum: number; assessed: number }>();
  for (const node of atlasNodes) {
    const entry = subjectStats.get(node.subject) ?? { concepts: 0, masterySum: 0, assessed: 0 };
    entry.concepts++;
    if (node.assessed) { entry.masterySum += node.mastery; entry.assessed++; }
    subjectStats.set(node.subject, entry);
  }
  const subjects = [...subjectStats.entries()].map(([name, entry]) => ({
    name,
    concepts: entry.concepts,
    mastery: entry.assessed ? Math.round((entry.masterySum / entry.assessed) * 1000) / 1000 : 0,
  })).sort((a, b) => b.concepts - a.concepts || a.name.localeCompare(b.name));
  const assessedNodes = atlasNodes.filter(node => node.assessed);
  const updatedAt = Date.now();
  const atlas: concept_atlas = {
    updatedAt,
    stats: {
      concepts: atlasNodes.length,
      edges: edgeList.length,
      assessed: assessedNodes.length,
      weak: atlasNodes.filter(node => node.weak || (node.assessed && node.mastery < 0.7)).length,
      sources: sourceIdsSeen.size,
      artifacts: atlasNodes.reduce((sum, node) => sum + node.artifactCount, 0),
      notebooks: notebookCount,
      averageMastery: assessedNodes.length ? Math.round((assessedNodes.reduce((sum, node) => sum + node.mastery, 0) / assessedNodes.length) * 1000) / 1000 : 0,
    },
    subjects,
    nodes: atlasNodes,
    edges: edgeList,
  };

  with_suite_db(db => {
    db.exec('begin immediate');
    try {
      db.prepare('delete from concept_edges where owner = ?').run(owner);
      db.prepare('delete from concept_nodes where owner = ?').run(owner);
      const insertNode = db.prepare(
        'insert into concept_nodes (owner, concept_key, label, subject, mastery, confidence, attempts, sources_json, artifacts_json, updated) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const node of atlasNodes) {
        insertNode.run(owner, node.id, node.label, node.subject, node.mastery, node.confidence, node.attempts, JSON.stringify(node.sources), JSON.stringify(node.artifacts), updatedAt);
      }
      const insertEdge = db.prepare('insert or replace into concept_edges (owner, from_key, to_key, kind, weight) values (?, ?, ?, ?, ?)');
      for (const edge of edgeList) insertEdge.run(owner, edge.from, edge.to, edge.kind, edge.weight);
      db.exec('commit');
    } catch (err) {
      if (db.isTransaction) db.exec('rollback');
      throw err;
    }
  });
  return atlas;
};

export const concept_atlas_detail = (token: string, conceptKey: string): { node: atlas_node | null; neighbors: { id: string; label: string; kind: atlas_edge['kind']; weight: number; direction: 'in' | 'out' }[] } => {
  const owner = owner_of(token);
  const key = concept_key_of(conceptKey);
  if (!key) return { node: null, neighbors: [] };
  return with_suite_db(db => {
    const row = db.prepare('select concept_key, label, subject, mastery, confidence, attempts, sources_json, artifacts_json, updated from concept_nodes where owner = ? and concept_key = ?').get(owner, key);
    if (!row) return { node: null, neighbors: [] };
    const neighbors: { id: string; label: string; kind: atlas_edge['kind']; weight: number; direction: 'in' | 'out' }[] = [];
    const edges = db.prepare(
      'select from_key, to_key, kind, weight from concept_edges where owner = ? and (from_key = ? or to_key = ?) order by weight desc limit 60'
    ).all(owner, key, key);
    for (const edge of edges) {
      const other = String(edge.from_key) === key ? String(edge.to_key) : String(edge.from_key);
      const otherRow = db.prepare('select label from concept_nodes where owner = ? and concept_key = ?').get(owner, other);
      neighbors.push({
        id: other,
        label: otherRow ? String(otherRow.label) : other,
        kind: String(edge.kind) as atlas_edge['kind'],
        weight: Number(edge.weight),
        direction: String(edge.from_key) === key ? 'out' : 'in',
      });
    }
    return {
      node: {
        id: key,
        label: String(row.label),
        subject: String(row.subject),
        subjects: [String(row.subject)],
        mastery: Number(row.mastery),
        assessed: Number(row.attempts) > 0,
        confidence: Number(row.confidence),
        attempts: Number(row.attempts),
        correct: 0,
        total: 0,
        sourceCount: safe_parse_json<unknown[]>(row.sources_json, []).length,
        artifactCount: safe_parse_json<unknown[]>(row.artifacts_json, []).length,
        sources: safe_parse_json<atlas_source_ref[]>(row.sources_json, []),
        artifacts: safe_parse_json<atlas_artifact_ref[]>(row.artifacts_json, []),
        keywords: [key],
        weak: Number(row.mastery) < 0.7 && Number(row.attempts) > 0,
        score: 0,
        layer: 0,
        x: 0.5,
        y: 0.5,
      },
      neighbors,
    };
  });
};
