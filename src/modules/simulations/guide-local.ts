import {
  SIMULATION_MODULES,
  getDefaultParams,
  parseMathExpression,
  sanitizeSimulationParams,
  type SimulationEvaluation,
  type SimulationModuleId,
  type SimulationModuleMeta,
  type SimulationParams,
} from './index.ts';

export type SimulationGuidePayload = {
  source: 'ai' | 'deterministic';
  moduleId: SimulationModuleId;
  params: SimulationParams;
  headline: string;
  explanation: string;
  equations: string[];
  tryNext: string[];
};

export function matchTopicDeterministically(topic: string): {
  moduleId: SimulationModuleId;
  params: SimulationParams;
} {
  const lower = topic.toLowerCase();
  let bestMod: SimulationModuleMeta = SIMULATION_MODULES[0];
  let bestScore = -1;

  for (const mod of SIMULATION_MODULES) {
    let score = 0;
    if (lower.includes(mod.id)) score += 12;
    if (lower.includes(mod.domain)) score += 3;
    for (const kw of mod.keywords) {
      if (lower.includes(kw)) score += kw.includes(' ') ? 5 : 3;
    }
    for (const preset of mod.presets) {
      if (lower.includes(preset.id.replace('-', ' ')) || lower.includes(preset.label.toLowerCase())) {
        score += 5;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestMod = mod;
    }
  }

  let baseParams = getDefaultParams(bestMod.id);
  for (const preset of bestMod.presets) {
    const tokens = preset.label.toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length >= 4);
    if (tokens.some(tok => lower.includes(tok))) {
      baseParams = { ...baseParams, ...preset.params };
      break;
    }
  }

  if (bestMod.id === 'physics-optics' && (lower.includes('snell') || lower.includes('refraction') || lower.includes('critical') || lower.includes('diamond'))) {
    baseParams.mode = 'snell';
    if (lower.includes('diamond')) { baseParams.n1 = 2.42; baseParams.n2 = 1.0; baseParams.incidentDeg = 32; }
  }
  if (bestMod.id === 'physics-circuit') {
    if (lower.includes('wheatstone') || lower.includes('bridge')) baseParams.topology = 'wheatstone';
    else if (lower.includes('parallel') && !lower.includes('series')) baseParams.topology = 'parallel';
    else if (lower.includes('series') && !lower.includes('parallel')) baseParams.topology = 'series';
  }
  if (bestMod.id === 'cs-sorting') {
    if (lower.includes('merge')) baseParams.algorithm = 'mergesort';
    else if (lower.includes('heap')) baseParams.algorithm = 'heapsort';
  }
  if (bestMod.id === 'cs-trees' && lower.includes('bst') && !lower.includes('avl')) {
    baseParams.mode = 'bst';
  }
  if (bestMod.id === 'cs-structures') {
    if (lower.includes('stack') || lower.includes('lifo')) baseParams.structure = 'stack';
    else if (lower.includes('queue') || lower.includes('fifo')) baseParams.structure = 'queue';
    else if (lower.includes('chain')) baseParams.structure = 'hash-chaining';
  }
  if (bestMod.id === 'econ-market') {
    if (lower.includes('ceiling') || lower.includes('rent')) { baseParams.policy = 'ceiling'; baseParams.taxPerUnit = 0; baseParams.regulatedPrice = 42; }
    else if (lower.includes('floor') || lower.includes('minimum')) { baseParams.policy = 'floor'; baseParams.taxPerUnit = 0; baseParams.regulatedPrice = 82; }
  }
  if (bestMod.id === 'math-plotter') {
    const fnMatch = topic.match(/(?:f\(x\)\s*=|plot|integrate|graph)\s*([0-9a-zA-Z_+\-*/^().\s]{2,48})/i);
    if (fnMatch) {
      const candidate = fnMatch[1].replace(/\b(from|to|over|between|with)\b.*$/i, '').trim();
      const parsed = parseMathExpression(candidate);
      if (parsed.ok) baseParams.fnF = parsed.source;
    }
  }

  return {
    moduleId: bestMod.id,
    params: sanitizeSimulationParams(bestMod.id, baseParams, { strictExpressions: true }),
  };
}

export function buildDeterministicExplanation(
  meta: SimulationModuleMeta,
  evaluation: SimulationEvaluation,
  question?: string,
): Omit<SimulationGuidePayload, 'source' | 'moduleId' | 'params'> {
  const readoutSummary = evaluation.readouts
    .map(r => `${r.label}: ${r.value}${r.unit ? ' ' + r.unit : ''}${r.detail ? ' (' + r.detail + ')' : ''}`)
    .join(' · ');

  const tryNext = meta.presets.slice(0, 3).map(
    p => `Load preset "${p.label}" — ${p.description}.`,
  );
  if (!tryNext.length) {
    tryNext.push('Sweep the primary slider across its bounds and observe how the live readouts scale.');
  }

  const qNote = question?.trim()
    ? ` Regarding your prompt ("${question.trim().slice(0, 120)}"), compare how each readout responds to the governing relations below.`
    : '';

  return {
    headline: `${meta.title} — Deterministic State Analysis`,
    explanation: `${evaluation.summary} Active telemetry: ${readoutSummary}.${evaluation.warnings.length ? ' Note: ' + evaluation.warnings.join(' ') : ''}${qNote}`,
    equations: meta.equations,
    tryNext,
  };
}
