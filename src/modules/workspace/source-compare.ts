import { assert_owner, with_workspace_db } from './db.ts';
import { is_uuid, WorkspaceError, type UUID } from './contracts.ts';
import { tokenize_terms } from '../documents/retrieve.ts';

export type CompareAnchor = {
  sourceId: UUID;
  filename: string;
  segment: number;
  page: number | null;
  label: string | null;
  start: number;
  end: number;
  excerpt: string;
};

export type ComparisonAgreement = {
  sharedTerms: string[];
  similarity: number;
  a: CompareAnchor;
  b: CompareAnchor;
};

export type ComparisonContradiction = {
  sharedTerms: string[];
  contrast: string;
  similarity: number;
  a: CompareAnchor;
  b: CompareAnchor;
};

export type ComparisonCoverageGap = {
  term: string;
  presentIn: { sourceId: UUID; filename: string }[];
  missingIn: { sourceId: UUID; filename: string }[];
};

export type ComparisonUniqueClaims = {
  sourceId: UUID;
  filename: string;
  uniqueTerms: string[];
  claims: CompareAnchor[];
};

export type SourceComparison = {
  method: 'deterministic-lexical';
  heuristicNote: string;
  sources: {
    id: UUID;
    filename: string;
    pageCount: number | null;
    segmentCount: number;
    wordCount: number;
    topTerms: string[];
  }[];
  matrix: {
    aId: UUID;
    bId: UUID;
    sharedTerms: number;
    tokenJaccard: number;
    sentenceOverlap: number;
  }[];
  sharedTerms: string[];
  agreements: ComparisonAgreement[];
  contradictions: ComparisonContradiction[];
  coverageGaps: ComparisonCoverageGap[];
  uniqueClaims: ComparisonUniqueClaims[];
  summary: {
    sharedTerms: number;
    agreements: number;
    potentialContradictions: number;
    coverageGaps: number;
    uniqueClaimCount: number;
  };
  aiSynthesis: { available: boolean; text: string | null; note: string | null } | null;
};

type InternalSentence = {
  anchor: CompareAnchor;
  text: string;
  terms: string[];
  termSet: Set<string>;
};

type InternalSource = {
  id: UUID;
  filename: string;
  pageCount: number | null;
  segments: { segment: number; page: number | null; label: string | null; text: string }[];
  sentences: InternalSentence[];
  termCounts: Map<string, number>;
  wordCount: number;
};

const EXTRA_STOP = new Set([
  'about', 'above', 'after', 'again', 'against', 'also', 'although', 'among', 'another', 'because', 'before', 'being',
  'below', 'between', 'both', 'chapter', 'could', 'document', 'during', 'each', 'example', 'figure', 'first', 'following',
  'from', 'further', 'have', 'including', 'into', 'like', 'more', 'most', 'notes', 'only', 'other', 'over', 'page', 'part',
  'present', 'section', 'should', 'show', 'some', 'such', 'than', 'their', 'them', 'there', 'these', 'they', 'this', 'those',
  'through', 'under', 'using', 'very', 'were', 'what', 'when', 'where', 'which', 'while', 'with', 'within', 'without', 'would',
  'your', 'abstract', 'keywords', 'references', 'text', 'source', 'these', 'those', 'been', 'than', 'then', 'them',
]);

const NEGATION_PATTERN = /\b(not|no|never|none|neither|nor|cannot|can't|don't|doesn't|didn't|isn't|aren't|wasn't|weren't|without|denies|denied|unlike|false|incorrect|contradicts|opposite|absent|lacks)\b/gi;

const ANTONYM_PAIRS: [string, string][] = [
  ['increase', 'decrease'], ['increases', 'decreases'], ['increased', 'decreased'], ['increasing', 'decreasing'],
  ['higher', 'lower'], ['more', 'less'], ['positive', 'negative'], ['before', 'after'], ['always', 'never'],
  ['allow', 'deny'], ['allows', 'denies'], ['supports', 'opposes'], ['support', 'oppose'], ['maximum', 'minimum'],
  ['maximize', 'minimize'], ['true', 'false'], ['possible', 'impossible'], ['required', 'optional'], ['direct', 'indirect'],
];

const terms_of = (text: string): string[] => tokenize_terms(text).filter(term => term.length >= 3 && !/^\d+$/.test(term) && !EXTRA_STOP.has(term));

const split_sentences = (segment: { segment: number; page: number | null; label: string | null; text: string }, sourceId: UUID, filename: string, maxSentences: number): InternalSentence[] => {
  const text = segment.text;
  const sentences: InternalSentence[] = [];
  const regex = /[^.!?\n]+(?:[.!?]+(?=\s|$)|$)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (sentences.length >= maxSentences) break;
    const raw = match[0];
    const trimmed = raw.trim();
    if (trimmed.length < 16) continue;
    const leading = raw.indexOf(trimmed[0]);
    const start = match.index + Math.max(0, leading);
    const end = Math.min(text.length, start + trimmed.length);
    if (end <= start) continue;
    const terms = terms_of(trimmed);
    if (terms.length < 2) continue;
    const uniqueTerms = [...new Set(terms)];
    sentences.push({
      anchor: {
        sourceId,
        filename,
        segment: segment.segment,
        page: segment.page,
        label: segment.label,
        start,
        end,
        excerpt: trimmed.slice(0, 320),
      },
      text: trimmed,
      terms,
      termSet: new Set(uniqueTerms),
    });
  }
  return sentences;
};

const agreement_similarity = (a: InternalSentence, b: InternalSentence): { shared: string[]; similarity: number } => {
  const shared: string[] = [];
  for (const term of a.termSet) if (b.termSet.has(term)) shared.push(term);
  if (!shared.length) return { shared, similarity: 0 };
  const union = a.termSet.size + b.termSet.size - shared.length;
  return { shared: shared.sort(), similarity: union > 0 ? shared.length / union : 0 };
};

const contrast_marker = (a: string, b: string): string | null => {
  const negA = (a.match(NEGATION_PATTERN) ?? []).length;
  const negB = (b.match(NEGATION_PATTERN) ?? []).length;
  if ((negA > 0) !== (negB > 0)) return 'negation difference';
  const lowerA = a.toLowerCase();
  const lowerB = b.toLowerCase();
  for (const [left, right] of ANTONYM_PAIRS) {
    const aLeft = new RegExp(`\\b${left}\\b`).test(lowerA);
    const bRight = new RegExp(`\\b${right}\\b`).test(lowerB);
    const aRight = new RegExp(`\\b${right}\\b`).test(lowerA);
    const bLeft = new RegExp(`\\b${left}\\b`).test(lowerB);
    if ((aLeft && bRight && !(aRight && bLeft)) || (aRight && bLeft && !(aLeft && bRight))) return `opposing terms (${left} / ${right})`;
  }
  return null;
};

const evenly_sample = <T>(items: T[], max: number): T[] => {
  if (items.length <= max) return items;
  const result: T[] = [];
  const step = (items.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) result.push(items[Math.round(i * step)]);
  return result;
};

const load_sources = (owner: string, sourceIds: UUID[]): InternalSource[] => {
  const safeOwner = assert_owner(owner);
  if (!Array.isArray(sourceIds) || sourceIds.length < 2 || sourceIds.length > 4) {
    throw new WorkspaceError('bad_request', 'select between 2 and 4 sources to compare');
  }
  if (sourceIds.some(id => !is_uuid(id))) throw new WorkspaceError('bad_request', 'invalid source id');
  if (new Set(sourceIds).size !== sourceIds.length) throw new WorkspaceError('bad_request', 'source ids must be unique');
  return with_workspace_db(tx => {
    const placeholders = sourceIds.map(() => '?').join(', ');
    const rows = tx.prepare(
      `SELECT id, filename, page_count FROM library_sources WHERE owner = ? AND state = 'ready' AND id IN (${placeholders})`
    ).all(safeOwner, ...sourceIds);
    const byId = new Map(rows.map(row => [String(row.id), row]));
    if (byId.size !== sourceIds.length) throw new WorkspaceError('not_found', 'source not found');
    const sources: InternalSource[] = [];
    for (const sourceId of sourceIds) {
      const row = byId.get(sourceId)!;
      const filename = String(row.filename);
      const segments = tx.prepare(
        'SELECT segment, page, label, text FROM source_segments WHERE owner = ? AND source_id = ? ORDER BY segment ASC'
      ).all(safeOwner, sourceId).map(seg => ({
        segment: Number(seg.segment),
        page: seg.page === null || seg.page === undefined ? null : Number(seg.page),
        label: seg.label === null || seg.label === undefined ? null : String(seg.label),
        text: String(seg.text),
      }));
      const termCounts = new Map<string, number>();
      let wordCount = 0;
      let allSentences: InternalSentence[] = [];
      for (const segment of segments) {
        wordCount += (segment.text.match(/\S+/g) ?? []).length;
        for (const term of terms_of(segment.text)) termCounts.set(term, (termCounts.get(term) ?? 0) + 1);
        allSentences.push(...split_sentences(segment, sourceId, filename, 220));
      }
      if (allSentences.length > 450) allSentences = evenly_sample(allSentences, 450);
      sources.push({
        id: sourceId,
        filename,
        pageCount: row.page_count === null || row.page_count === undefined ? null : Number(row.page_count),
        segments,
        sentences: allSentences,
        termCounts,
        wordCount,
      });
    }
    return sources;
  });
};

export const compare_sources = async (
  owner: string,
  sourceIds: UUID[],
  options: { synthesize?: boolean; signal?: AbortSignal } = {}
): Promise<SourceComparison> => {
  const sources = load_sources(owner, sourceIds);
  const n = sources.length;
  const globalDf = new Map<string, number>();
  for (const source of sources) for (const term of source.termCounts.keys()) globalDf.set(term, (globalDf.get(term) ?? 0) + 1);

  const topTermsBySource = new Map<UUID, string[]>();
  for (const source of sources) {
    const top = [...source.termCounts.entries()]
      .filter(([term]) => term.length >= 4)
      .map(([term, count]) => {
        const df = globalDf.get(term) ?? 1;
        const idf = Math.log((1 + n) / (1 + df)) + 1;
        return { term, score: count * idf };
      })
      .sort((a, b) => (b.score - a.score) || a.term.localeCompare(b.term))
      .slice(0, 18)
      .map(item => item.term);
    topTermsBySource.set(source.id, top);
  }

  const sharedTermsAll = [...globalDf.entries()]
    .filter(([term, df]) => df === n && term.length >= 4)
    .map(([term]) => ({ term, total: sources.reduce((sum, source) => sum + (source.termCounts.get(term) ?? 0), 0) }))
    .sort((a, b) => (b.total - a.total) || a.term.localeCompare(b.term))
    .slice(0, 18)
    .map(item => item.term);

  const tokenSets = new Map<UUID, Set<string>>();
  for (const source of sources) {
    tokenSets.set(source.id, new Set([...source.termCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 250).map(([term]) => term)));
  }

  const agreements: ComparisonAgreement[] = [];
  const agreementUseCounts = new Map<string, number>();
  const contradictions: ComparisonContradiction[] = [];
  const contradictionKeys = new Set<string>();
  const pairOverlap = new Map<string, number>();
  const matrix: SourceComparison['matrix'] = [];

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = sources[i];
      const b = sources[j];
      const setA = tokenSets.get(a.id)!;
      const setB = tokenSets.get(b.id)!;
      let shared = 0;
      for (const term of setA) if (setB.has(term)) shared++;
      const union = setA.size + setB.size - shared;
      const pairKey = `${a.id}:${b.id}`;
      let overlapPairs = 0;

      const pairAgreements: { pair: [InternalSentence, InternalSentence]; shared: string[]; similarity: number }[] = [];
      for (const sentenceA of a.sentences) {
        for (const sentenceB of b.sentences) {
          const { shared: sharedTerms, similarity } = agreement_similarity(sentenceA, sentenceB);
          if (sharedTerms.length >= 3 && similarity >= 0.28) {
            pairAgreements.push({ pair: [sentenceA, sentenceB], shared: sharedTerms, similarity });
          } else if (sharedTerms.length >= 2 && similarity >= 0.12) {
            const marker = contrast_marker(sentenceA.text, sentenceB.text);
            if (marker) {
              const anchorKey = [sentenceA.anchor.sourceId, sentenceA.anchor.segment, sentenceA.anchor.start, sentenceB.anchor.sourceId, sentenceB.anchor.segment, sentenceB.anchor.start].join(':');
              if (!contradictionKeys.has(anchorKey) && contradictions.length < 10) {
                contradictionKeys.add(anchorKey);
                contradictions.push({ sharedTerms: sharedTerms.slice(0, 8), contrast: marker, similarity: Math.round(similarity * 1000) / 1000, a: sentenceA.anchor, b: sentenceB.anchor });
              }
            }
          }
        }
      }
      pairAgreements.sort((x, y) => (y.similarity - x.similarity) || (y.shared.length - x.shared.length));
      for (const candidate of pairAgreements) {
        if (agreements.length >= 16) break;
        const [sentenceA, sentenceB] = candidate.pair;
        const keyA = `${sentenceA.anchor.sourceId}:${sentenceA.anchor.segment}:${sentenceA.anchor.start}`;
        const keyB = `${sentenceB.anchor.sourceId}:${sentenceB.anchor.segment}:${sentenceB.anchor.start}`;
        if ((agreementUseCounts.get(keyA) ?? 0) >= 2 || (agreementUseCounts.get(keyB) ?? 0) >= 2) continue;
        // Avoid near-identical agreement rows repeating the same excerpt pair.
        if (agreements.some(existing =>
          (existing.a.sourceId === sentenceA.anchor.sourceId && existing.a.segment === sentenceA.anchor.segment && existing.a.start === sentenceA.anchor.start) ||
          (existing.b.sourceId === sentenceB.anchor.sourceId && existing.b.segment === sentenceB.anchor.segment && existing.b.start === sentenceB.anchor.start))) continue;
        agreementUseCounts.set(keyA, (agreementUseCounts.get(keyA) ?? 0) + 1);
        agreementUseCounts.set(keyB, (agreementUseCounts.get(keyB) ?? 0) + 1);
        overlapPairs++;
        agreements.push({
          sharedTerms: candidate.shared.slice(0, 10),
          similarity: Math.round(candidate.similarity * 1000) / 1000,
          a: sentenceA.anchor,
          b: sentenceB.anchor,
        });
      }
      contradictions.sort((x, y) => y.similarity - x.similarity);
      pairOverlap.set(pairKey, overlapPairs);
      matrix.push({
        aId: a.id,
        bId: b.id,
        sharedTerms: shared,
        tokenJaccard: union > 0 ? Math.round((shared / union) * 1000) / 1000 : 0,
        sentenceOverlap: overlapPairs,
      });
    }
  }
  agreements.sort((x, y) => (y.similarity - x.similarity) || (y.sharedTerms.length - x.sharedTerms.length));
  contradictions.sort((x, y) => (y.sharedTerms.length - x.sharedTerms.length) || (y.similarity - x.similarity));

  const keyTerms = new Set<string>();
  for (const source of sources) {
    for (const term of topTermsBySource.get(source.id) ?? []) if (term.length >= 4) keyTerms.add(term);
  }
  const coverageGaps: ComparisonCoverageGap[] = [];
  for (const term of keyTerms) {
    const present = sources.filter(source => (source.termCounts.get(term) ?? 0) > 0);
    if (present.length === 0 || present.length === n) continue;
    const totalCount = present.reduce((sum, source) => sum + (source.termCounts.get(term) ?? 0), 0);
    coverageGaps.push({
      term,
      presentIn: present.map(source => ({ sourceId: source.id, filename: source.filename })),
      missingIn: sources.filter(source => !present.includes(source)).map(source => ({ sourceId: source.id, filename: source.filename })),
    });
    void totalCount;
  }
  coverageGaps.sort((a, b) => {
    const score = (gap: ComparisonCoverageGap) => gap.presentIn.length * (n - gap.presentIn.length) * Math.log((sources.reduce((sum, source) => sum + (source.termCounts.get(gap.term) ?? 0), 0)) + 1);
    return (score(b) - score(a)) || a.term.localeCompare(b.term);
  });
  const limitedGaps = coverageGaps.slice(0, 14);

  const uniqueClaims: ComparisonUniqueClaims[] = sources.map(source => {
    const uniqueTerms = [...source.termCounts.entries()]
      .filter(([term, count]) => (globalDf.get(term) ?? 0) === 1 && term.length >= 4 && count >= 1)
      .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
      .slice(0, 8)
      .map(([term]) => term);
    const uniqueSet = new Set(uniqueTerms);
    const claims: CompareAnchor[] = [];
    if (uniqueSet.size) {
      const scored = source.sentences
        .map(sentence => {
          let score = 0;
          for (const term of uniqueSet) if (sentence.termSet.has(term)) score += 1;
          return { sentence, score };
        })
        .filter(item => item.score > 0)
        .sort((a, b) => (b.score - a.score) || (b.sentence.anchor.start - a.sentence.anchor.start));
      for (const item of scored) {
        if (claims.length >= 3) break;
        if (claims.some(claim => claim.segment === item.sentence.anchor.segment && Math.abs(claim.start - item.sentence.anchor.start) < 120)) continue;
        claims.push(item.sentence.anchor);
      }
    }
    return { sourceId: source.id, filename: source.filename, uniqueTerms, claims };
  });

  const result: SourceComparison = {
    method: 'deterministic-lexical',
    heuristicNote: 'Deterministic lexical comparison: agreements use sentence term overlap, potential contradictions are flagged from shared-topic sentences with negation or opposing-term markers, and gaps/unique claims use term presence across the selected sources. Review every quote in context before treating it as a factual contradiction.',
    sources: sources.map(source => ({
      id: source.id,
      filename: source.filename,
      pageCount: source.pageCount,
      segmentCount: source.segments.length,
      wordCount: source.wordCount,
      topTerms: (topTermsBySource.get(source.id) ?? []).slice(0, 10),
    })),
    matrix,
    sharedTerms: sharedTermsAll,
    agreements: agreements.slice(0, 12),
    contradictions: contradictions.slice(0, 8),
    coverageGaps: limitedGaps,
    uniqueClaims,
    summary: {
      sharedTerms: sharedTermsAll.length,
      agreements: Math.min(agreements.length, 12),
      potentialContradictions: Math.min(contradictions.length, 8),
      coverageGaps: limitedGaps.length,
      uniqueClaimCount: uniqueClaims.reduce((sum, item) => sum + item.claims.length, 0),
    },
    aiSynthesis: null,
  };

  if (options.synthesize) {
    result.aiSynthesis = await synthesize_comparison_result(result, options.signal);
  }
  return result;
};

export const synthesize_comparison_result = async (
  comparison: SourceComparison,
  signal?: AbortSignal
): Promise<{ available: boolean; text: string | null; note: string | null }> => {
  try {
    const { provider_state } = await import('../study/examlab.ts');
    if (!provider_state().available) {
      return { available: false, text: null, note: 'No AI provider is configured. Configure one in Settings → AI models to enable optional AI synthesis.' };
    }
    const { study_model } = await import('../ai/route.ts');
    const evidence = {
      sources: comparison.sources.map(source => ({ filename: source.filename, topTerms: source.topTerms })),
      sharedTerms: comparison.sharedTerms,
      agreements: comparison.agreements.slice(0, 8).map(item => ({ a: item.a.excerpt, b: item.b.excerpt, similarity: item.similarity })),
      contradictions: comparison.contradictions.slice(0, 6).map(item => ({ a: item.a.excerpt, b: item.b.excerpt, contrast: item.contrast })),
      coverageGaps: comparison.coverageGaps.slice(0, 10).map(gap => ({ term: gap.term, missingIn: gap.missingIn.map(source => source.filename) })),
      uniqueClaims: comparison.uniqueClaims.map(item => ({ filename: item.filename, claims: item.claims.map(claim => claim.excerpt) })),
    };
    const prompt = [
      'Compare the following study sources using ONLY the provided deterministic lexical evidence.',
      'Summarize agreements, flag possible contradictions cautiously (say they need manual context review), identify coverage gaps, and list unique claims per source.',
      'Use concise markdown with one short section per category. Cite source filenames. Do not invent facts beyond the excerpts.',
      JSON.stringify(evidence),
    ].join('\n\n');
    const text = await study_model(prompt, comparison.sources.map(source => source.filename).join(', ').slice(0, 120), process.env, [], undefined, signal);
    return { available: true, text: text.trim().slice(0, 12000), note: 'AI synthesis generated from the deterministic lexical comparison result. Verify quotes against the sources.' };
  } catch (err) {
    const message = err instanceof Error && /abort/i.test(err.message) ? 'AI synthesis was cancelled.' : 'AI synthesis could not be completed right now.';
    return { available: false, text: null, note: message };
  }
};
