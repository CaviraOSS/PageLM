import { clampNum, fmtNum } from './math-ast.ts';
import type {
  SimulationEvaluation,
  SimulationModuleMeta,
  SimulationParams,
  SimulationReadout,
} from './types.ts';

export type AstroOrbitsPayload = {
  kind: 'astro-orbits';
  semiMajorAu: number;
  eccentricity: number;
  starMassSolar: number;
  luminositySolar: number;
  periodYr: number;
  perihelionAu: number;
  aphelionAu: number;
  radiusAu: number;
  trueAnomalyRad: number;
  speedKmS: number;
  planetXAu: number;
  planetYAu: number;
  velUnitX: number;
  velUnitY: number;
  hzInnerAu: number;
  hzOuterAu: number;
  eqTempK: number;
  habitability: 'Inside Habitable Zone' | 'Too Hot (Inner)' | 'Too Cold (Outer)';
  orbitPath: { xAu: number; yAu: number }[];
  sweptSector: { xAu: number; yAu: number }[];
};

export const ASTRONOMY_MODULES: SimulationModuleMeta[] = [
  {
    id: 'astro-orbits',
    domain: 'astronomy',
    title: 'Keplerian Orbital Mechanics & Habitable Zone',
    subtitle: 'Newton-Raphson Kepler solver, vis-viva velocity vector, equal-area sweep & stellar HZ',
    equations: [
      'M = E − e·sin(E),   r = a·(1 − e·cos E),   T² = a³ / M_★',
      'v = √(G·M_★·(2/r − 1/a)),   HZ: [√(L_★/1.1), √(L_★/0.53)] AU',
    ],
    playback: { kind: 'continuous', durationSec: 12, dtSec: 0.04, loop: true },
    keywords: ['astronomy', 'orbit', 'kepler', 'planet', 'eccentricity', 'perihelion', 'aphelion', 'habitable zone', 'gravity', 'exoplanet'],
    params: [
      { kind: 'slider', key: 'semiMajorAu', label: 'Semi-major axis a', unit: 'AU', min: 0.25, max: 5.5, step: 0.05, defaultValue: 1.0 },
      { kind: 'slider', key: 'eccentricity', label: 'Eccentricity e', min: 0.0, max: 0.88, step: 0.01, defaultValue: 0.35 },
      { kind: 'slider', key: 'starMassSolar', label: 'Stellar mass M_★', unit: 'M_☉', min: 0.4, max: 2.0, step: 0.05, defaultValue: 1.0 },
      { kind: 'slider', key: 'albedo', label: 'Planetary Bond albedo A', min: 0.05, max: 0.75, step: 0.05, defaultValue: 0.3 },
    ],
    presets: [
      { id: 'earth', label: 'Earth–Sun Reference', description: 'a = 1.00 AU, e = 0.017 inside G-dwarf habitable zone (T = 1.00 yr)', params: { semiMajorAu: 1.0, eccentricity: 0.02, starMassSolar: 1.0, albedo: 0.3 } },
      { id: 'mercury', label: 'Eccentric Inner Planet', description: 'a = 0.39 AU, e = 0.21 inside hot inner boundary with fast perihelion sprint', params: { semiMajorAu: 0.39, eccentricity: 0.21, starMassSolar: 1.0, albedo: 0.12 } },
      { id: 'comet', label: 'High-Eccentricity Comet', description: 'e = 0.78 demonstrates dramatic Kepler 2nd-law perihelion acceleration', params: { semiMajorAu: 2.4, eccentricity: 0.78, starMassSolar: 1.0, albedo: 0.05 } },
      { id: 'mdwarf', label: 'Cool Sub-Solar Star (0.6 M_☉)', description: 'Lower stellar luminosity pulls habitable zone inward near 0.42 AU', params: { semiMajorAu: 0.44, eccentricity: 0.08, starMassSolar: 0.6, albedo: 0.3 } },
    ],
  },
];

function solveKeplerE(meanAnomaly: number, e: number): number {
  const M = ((meanAnomaly % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  let E = e > 0.8 ? Math.PI : M;
  for (let i = 0; i < 18; i++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    const dE = f / fp;
    E -= dE;
    if (Math.abs(dE) < 1e-12) break;
  }
  return E;
}

export function evaluateAstroOrbits(params: SimulationParams, timeSec: number): SimulationEvaluation<AstroOrbitsPayload> {
  const a = clampNum(params.semiMajorAu, 0.25, 5.5, 1.0);
  const e = clampNum(params.eccentricity, 0.0, 0.88, 0.35);
  const mStar = clampNum(params.starMassSolar, 0.4, 2.0, 1.0);
  const albedo = clampNum(params.albedo, 0.05, 0.75, 0.3);

  const periodYr = Math.sqrt((a * a * a) / mStar);
  const lumSolar = Math.pow(mStar, 3.5);
  const hzInnerAu = Math.sqrt(lumSolar / 1.1);
  const hzOuterAu = Math.sqrt(lumSolar / 0.53);

  const phase = (timeSec / 12) * 2 * Math.PI;
  const E = solveKeplerE(phase, e);
  const b = a * Math.sqrt(1 - e * e);
  const planetXAu = a * (Math.cos(E) - e);
  const planetYAu = b * Math.sin(E);
  const radiusAu = a * (1 - e * Math.cos(E));
  const trueAnomalyRad = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(E), Math.cos(E) - e);

  const vEarthKmS = 29.7847;
  const speedKmS = vEarthKmS * Math.sqrt(mStar * (2 / radiusAu - 1 / a));

  const vxRaw = -a * Math.sin(E);
  const vyRaw = b * Math.cos(E);
  const vNorm = Math.hypot(vxRaw, vyRaw) || 1;
  const velUnitX = vxRaw / vNorm;
  const velUnitY = vyRaw / vNorm;

  const eqTempK = 278.5 * Math.pow(lumSolar * (1 - albedo), 0.25) / Math.sqrt(radiusAu);
  const habitability: AstroOrbitsPayload['habitability'] =
    radiusAu < hzInnerAu ? 'Too Hot (Inner)' : radiusAu > hzOuterAu ? 'Too Cold (Outer)' : 'Inside Habitable Zone';

  const orbitPath: { xAu: number; yAu: number }[] = [];
  for (let i = 0; i <= 120; i++) {
    const u = (i / 120) * 2 * Math.PI;
    orbitPath.push({ xAu: a * (Math.cos(u) - e), yAu: b * Math.sin(u) });
  }

  const sweptSector: { xAu: number; yAu: number }[] = [{ xAu: 0, yAu: 0 }];
  const dM = 0.42;
  for (let i = 0; i <= 18; i++) {
    const mSub = phase - dM + (i / 18) * dM;
    const eSub = solveKeplerE(mSub, e);
    sweptSector.push({ xAu: a * (Math.cos(eSub) - e), yAu: b * Math.sin(eSub) });
  }

  const perihelionAu = a * (1 - e);
  const aphelionAu = a * (1 + e);

  const readouts: SimulationReadout[] = [
    { id: 'period', label: 'Orbital period T', value: fmtNum(periodYr, 2), unit: 'yr', tone: 'accent', detail: `${fmtNum(periodYr * 365.25, 0)} Earth days` },
    { id: 'speed', label: 'Vis-viva speed v', value: fmtNum(speedKmS, 2), unit: 'km/s', detail: `r = ${fmtNum(radiusAu, 2)} AU` },
    { id: 'apsides', label: 'Peri / Aphelion', value: `${fmtNum(perihelionAu, 2)} / ${fmtNum(aphelionAu, 2)}`, unit: 'AU' },
    { id: 'hz', label: 'Equilibrium T_eq', value: fmtNum(eqTempK, 0), unit: 'K', tone: habitability === 'Inside Habitable Zone' ? 'good' : 'warn', detail: habitability },
  ];

  return {
    moduleId: 'astro-orbits',
    domain: 'astronomy',
    params,
    timeSec,
    stepIndex: Math.round(timeSec / 0.04),
    totalSteps: 300,
    readouts,
    summary: `Planet at r = ${fmtNum(radiusAu, 2)} AU (a=${a} AU, e=${e}) orbits ${mStar} M_☉ star in T = ${fmtNum(periodYr, 2)} yr at v = ${fmtNum(speedKmS, 2)} km/s (${habitability}).`,
    warnings: [],
    payload: {
      kind: 'astro-orbits',
      semiMajorAu: a,
      eccentricity: e,
      starMassSolar: mStar,
      luminositySolar: lumSolar,
      periodYr,
      perihelionAu,
      aphelionAu,
      radiusAu,
      trueAnomalyRad,
      speedKmS,
      planetXAu,
      planetYAu,
      velUnitX,
      velUnitY,
      hzInnerAu,
      hzOuterAu,
      eqTempK,
      habitability,
      orbitPath,
      sweptSector,
    },
  };
}
