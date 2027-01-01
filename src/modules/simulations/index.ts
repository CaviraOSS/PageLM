import { clampNum, parseMathExpression } from './math-ast.ts';
import {
  PHYSICS_MODULES,
  evaluateCircuit,
  evaluateOptics,
  evaluatePendulum,
  evaluateProjectile,
  evaluateWaves,
} from './physics.ts';
import {
  CHEMISTRY_MODULES,
  evaluateKinetics,
  evaluateOrbitals,
  evaluateTitration,
  evaluateVsepr,
} from './chemistry.ts';
import {
  MATHEMATICS_MODULES,
  evaluateMathGeometry,
  evaluateMathPlotter,
  evaluateMathVectors,
} from './mathematics.ts';
import {
  BIOLOGY_MODULES,
  evaluateBioAnatomy,
  evaluateBioCell,
  evaluateBioGenetics,
  evaluateBioProcesses,
} from './biology.ts';
import {
  GEOGRAPHY_MODULES,
  evaluateGeoClimate,
  evaluateGeoElevation,
  evaluateGeoTectonics,
} from './geography.ts';
import {
  CS_MODULES,
  evaluateCsDijkstra,
  evaluateCsSorting,
  evaluateCsStructures,
  evaluateCsTrees,
} from './cs.ts';
import { ASTRONOMY_MODULES, evaluateAstroOrbits } from './astronomy.ts';
import { ECONOMICS_MODULES, evaluateEconMarket } from './economics.ts';
import type {
  SimulationEvaluation,
  SimulationModuleId,
  SimulationModuleMeta,
  SimulationParams,
  SubjectDomainId,
  SubjectDomainMeta,
} from './types.ts';

export * from './types.ts';
export * from './math-ast.ts';
export * from './physics.ts';
export * from './chemistry.ts';
export * from './mathematics.ts';
export * from './biology.ts';
export * from './geography.ts';
export * from './cs.ts';
export * from './astronomy.ts';
export * from './economics.ts';

export const SIMULATION_DOMAINS: SubjectDomainMeta[] = [
  {
    id: 'physics',
    label: 'Physics',
    shortLabel: 'Physics',
    accent: '#7ca0ff',
    description: 'RK4 mechanics, nodal Kirchhoff circuits, ray optics & wave superposition',
  },
  {
    id: 'chemistry',
    label: 'Chemistry',
    shortLabel: 'Chemistry',
    accent: '#7dd3c8',
    description: '3D VSEPR geometry, hydrogenic orbitals, Arrhenius kinetics & exact pH titrations',
  },
  {
    id: 'mathematics',
    label: 'Mathematics · Graph Studio',
    shortLabel: 'Math & Graphs',
    accent: '#c5b3ef',
    description: 'AST multi-function calculus plotter, vector linear algebra & Euclidean centers',
  },
  {
    id: 'biology',
    label: 'Biology',
    shortLabel: 'Biology',
    accent: '#8ad6a3',
    description: 'Cellular osmosis, organ physiology, Hardy-Weinberg genetics & enzyme kinetics',
  },
  {
    id: 'geography',
    label: 'Geography',
    shortLabel: 'Geography',
    accent: '#e3c58b',
    description: 'Köppen-Geiger climographs, marching-squares contours & subduction tectonics',
  },
  {
    id: 'cs',
    label: 'Computer Science',
    shortLabel: 'Comp Sci',
    accent: '#8bc9df',
    description: 'Step-by-step sorting, self-balancing AVL trees, Dijkstra routing & hash tables',
  },
  {
    id: 'astronomy',
    label: 'Astronomy',
    shortLabel: 'Astronomy',
    accent: '#a9b4ff',
    description: 'Newton-Raphson Keplerian orbits, vis-viva dynamics & stellar habitable zones',
  },
  {
    id: 'economics',
    label: 'Economics',
    shortLabel: 'Economics',
    accent: '#e3ad87',
    description: 'Supply-demand equilibrium, tax incidence, price controls, DWL & elasticity',
  },
];

export const SIMULATION_MODULES: SimulationModuleMeta[] = [
  ...PHYSICS_MODULES,
  ...CHEMISTRY_MODULES,
  ...MATHEMATICS_MODULES,
  ...BIOLOGY_MODULES,
  ...GEOGRAPHY_MODULES,
  ...CS_MODULES,
  ...ASTRONOMY_MODULES,
  ...ECONOMICS_MODULES,
];

const MODULE_MAP = new Map<SimulationModuleId, SimulationModuleMeta>(
  SIMULATION_MODULES.map(mod => [mod.id, mod]),
);

export function isSimulationModuleId(value: unknown): value is SimulationModuleId {
  return typeof value === 'string' && MODULE_MAP.has(value as SimulationModuleId);
}

export function getSimulationModule(moduleId: SimulationModuleId): SimulationModuleMeta {
  return MODULE_MAP.get(moduleId) ?? SIMULATION_MODULES[0];
}

export function getModulesByDomain(domain: SubjectDomainId): SimulationModuleMeta[] {
  return SIMULATION_MODULES.filter(mod => mod.domain === domain);
}

export function getDefaultParams(moduleId: SimulationModuleId): SimulationParams {
  const meta = getSimulationModule(moduleId);
  const out: SimulationParams = {};
  for (const spec of meta.params) {
    out[spec.key] = spec.defaultValue;
  }
  return out;
}

export function sanitizeSimulationParams(
  moduleId: SimulationModuleId,
  rawParams: Record<string, unknown> | null | undefined,
  options: { strictExpressions?: boolean } = {},
): SimulationParams {
  const meta = getSimulationModule(moduleId);
  const clean: SimulationParams = {};
  const src = rawParams && typeof rawParams === 'object' ? rawParams : {};

  for (const spec of meta.params) {
    const candidate = src[spec.key];
    if (spec.kind === 'slider') {
      const clamped = clampNum(candidate, spec.min, spec.max, spec.defaultValue);
      const steps = Math.round((clamped - spec.min) / spec.step);
      const snapped = Number((spec.min + steps * spec.step).toFixed(6));
      clean[spec.key] = Math.min(spec.max, Math.max(spec.min, snapped));
    } else if (spec.kind === 'select') {
      const str = typeof candidate === 'string' ? candidate : String(candidate ?? '');
      const valid = spec.options.some(opt => opt.value === str);
      clean[spec.key] = valid ? str : spec.defaultValue;
    } else if (spec.kind === 'toggle') {
      clean[spec.key] = typeof candidate === 'boolean' ? candidate : spec.defaultValue;
    } else {
      const rawExpr = typeof candidate === 'string' ? candidate.slice(0, 200) : spec.defaultValue;
      if (options.strictExpressions && rawExpr.trim()) {
        const parsed = parseMathExpression(rawExpr);
        clean[spec.key] = parsed.ok ? parsed.source : spec.defaultValue;
      } else {
        clean[spec.key] = rawExpr;
      }
    }
  }
  return clean;
}

export function evaluateSimulation(
  moduleId: SimulationModuleId,
  rawParams?: Record<string, unknown> | null,
  cursor = 0,
): SimulationEvaluation {
  const params = sanitizeSimulationParams(moduleId, rawParams);
  const safeCursor = Number.isFinite(cursor) && cursor >= 0 ? cursor : 0;

  switch (moduleId) {
    case 'physics-pendulum':
      return evaluatePendulum(params, safeCursor);
    case 'physics-circuit':
      return evaluateCircuit(params, safeCursor);
    case 'physics-optics':
      return evaluateOptics(params, safeCursor);
    case 'physics-waves':
      return evaluateWaves(params, safeCursor);
    case 'physics-projectile':
      return evaluateProjectile(params, safeCursor);
    case 'chem-vsepr':
      return evaluateVsepr(params, safeCursor);
    case 'chem-orbitals':
      return evaluateOrbitals(params, safeCursor);
    case 'chem-kinetics':
      return evaluateKinetics(params, safeCursor);
    case 'chem-titration':
      return evaluateTitration(params, safeCursor);
    case 'math-plotter':
      return evaluateMathPlotter(params, safeCursor);
    case 'math-vectors':
      return evaluateMathVectors(params, safeCursor);
    case 'math-geometry':
      return evaluateMathGeometry(params, safeCursor);
    case 'bio-cell':
      return evaluateBioCell(params, safeCursor);
    case 'bio-anatomy':
      return evaluateBioAnatomy(params, safeCursor);
    case 'bio-genetics':
      return evaluateBioGenetics(params, safeCursor);
    case 'bio-processes':
      return evaluateBioProcesses(params, safeCursor);
    case 'geo-climate':
      return evaluateGeoClimate(params, safeCursor);
    case 'geo-elevation':
      return evaluateGeoElevation(params, safeCursor);
    case 'geo-tectonics':
      return evaluateGeoTectonics(params, safeCursor);
    case 'cs-sorting':
      return evaluateCsSorting(params, safeCursor);
    case 'cs-trees':
      return evaluateCsTrees(params, safeCursor);
    case 'cs-dijkstra':
      return evaluateCsDijkstra(params, safeCursor);
    case 'cs-structures':
      return evaluateCsStructures(params, safeCursor);
    case 'astro-orbits':
      return evaluateAstroOrbits(params, safeCursor);
    case 'econ-market':
      return evaluateEconMarket(params, safeCursor);
  }
}
