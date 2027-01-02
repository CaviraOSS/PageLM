import { clampNum, fmtNum } from './math-ast.ts';
import type {
  SimulationEvaluation,
  SimulationModuleMeta,
  SimulationParams,
  SimulationReadout,
} from './types.ts';

export type VseprSite3D = {
  id: string;
  kind: 'central' | 'ligand' | 'lone-pair';
  symbol: string;
  x: number;
  y: number;
  z: number;
  screenX: number;
  screenY: number;
  depthScale: number;
};

export type VseprPayload = {
  kind: 'chem-vsepr';
  formula: string;
  stericNumber: number;
  bondingPairs: number;
  lonePairs: number;
  electronGeometry: string;
  molecularGeometry: string;
  hybridization: string;
  bondAngleDeg: string;
  polar: boolean;
  dipoleMagnitude: number;
  sites: VseprSite3D[];
};

export type OrbitalPayload = {
  kind: 'chem-orbitals';
  orbital: '1s' | '2s' | '2p' | '3s' | '3p' | '3d';
  n: number;
  l: number;
  zEff: number;
  radialNodes: number;
  angularNodes: number;
  energyEv: number;
  mostProbableA0: number;
  meanRadiusA0: number;
  radialCurve: { rA0: number; psi: number; radialProb: number }[];
  angularLobe: { angleRad: number; radius: number; phase: 1 | -1 }[];
};

export type KineticsPayload = {
  kind: 'chem-kinetics';
  order: 0 | 1 | 2;
  eaKjMol: number;
  catalystDropKj: number;
  deltaHKjMol: number;
  tempK: number;
  kUncat: number;
  kCat: number;
  halfLifeSec: number;
  energyProfile: { coord: number; uncatKj: number; catKj: number }[];
  timeSeries: { t: number; concA: number; concP: number; concACat: number }[];
  currentTime: number;
  currentA: number;
};

export type TitrationPayload = {
  kind: 'chem-titration';
  system: 'weak-acid-strong-base' | 'strong-acid-strong-base' | 'weak-base-strong-acid';
  analyteM: number;
  analyteMl: number;
  titrantM: number;
  pKa: number;
  addedMl: number;
  equivMl: number;
  currentPh: number;
  equivPh: number;
  halfEquivPh: number;
  indicatorColor: string;
  indicatorName: string;
  regionLabel: string;
  curve: { volMl: number; ph: number; dPhDVol: number }[];
};

export const CHEMISTRY_MODULES: SimulationModuleMeta[] = [
  {
    id: 'chem-vsepr',
    domain: 'chemistry',
    title: '3D Molecular Structure & VSEPR',
    subtitle: 'Interactive 3D-projected steric domains, lone-pair repulsion, hybridization & polarity',
    equations: [
      'SN = Bonding Domains (BP) + Lone Pairs (LP)',
      'LP–LP > LP–BP > BP–BP repulsion compresses ideal bond angles',
    ],
    playback: { kind: 'continuous', durationSec: 12, dtSec: 0.04, loop: true },
    keywords: ['vsepr', 'molecule', 'geometry', 'tetrahedral', 'hybridization', 'bond angle', 'dipole', 'lone pair', '3d'],
    params: [
      { kind: 'slider', key: 'bondingPairs', label: 'Bonding domains (BP)', min: 2, max: 6, step: 1, defaultValue: 4 },
      { kind: 'slider', key: 'lonePairs', label: 'Lone pairs (LP)', min: 0, max: 3, step: 1, defaultValue: 0 },
      { kind: 'slider', key: 'electronegDiff', label: 'Δχ bond polarity', min: 0, max: 2.0, step: 0.1, defaultValue: 0.9 },
      { kind: 'slider', key: 'yawDeg', label: '3D Yaw rotation', unit: '°', min: 0, max: 360, step: 2, defaultValue: 32 },
      { kind: 'slider', key: 'pitchDeg', label: '3D Pitch tilt', unit: '°', min: -75, max: 75, step: 2, defaultValue: 20 },
    ],
    presets: [
      { id: 'ch4', label: 'CH₄ Tetrahedral', description: 'SN=4 (4 BP, 0 LP) · sp³ · 109.5° nonpolar', params: { bondingPairs: 4, lonePairs: 0, electronegDiff: 0.4, yawDeg: 32, pitchDeg: 20 } },
      { id: 'nh3', label: 'NH₃ Trigonal Pyramidal', description: 'SN=4 (3 BP, 1 LP) · sp³ · 107.0° polar', params: { bondingPairs: 3, lonePairs: 1, electronegDiff: 0.9, yawDeg: 38, pitchDeg: 18 } },
      { id: 'h2o', label: 'H₂O Bent', description: 'SN=4 (2 BP, 2 LP) · sp³ · 104.5° polar', params: { bondingPairs: 2, lonePairs: 2, electronegDiff: 1.2, yawDeg: 25, pitchDeg: 15 } },
      { id: 'sf6', label: 'SF₆ Octahedral', description: 'SN=6 (6 BP, 0 LP) · sp³d² · 90° / 180°', params: { bondingPairs: 6, lonePairs: 0, electronegDiff: 1.4, yawDeg: 28, pitchDeg: 22 } },
      { id: 'xef4', label: 'XeF₄ Square Planar', description: 'SN=6 (4 BP, 2 axial LP) · sp³d² · 90° nonpolar', params: { bondingPairs: 4, lonePairs: 2, electronegDiff: 1.4, yawDeg: 40, pitchDeg: 28 } },
    ],
  },
  {
    id: 'chem-orbitals',
    domain: 'chemistry',
    title: 'Atomic Orbitals & Radial Probability',
    subtitle: 'Exact hydrogenic wavefunctions R_nl(r), P(r) = 4πr²R² & polar angular contours',
    equations: [
      'P_nl(r) = 4π·r²·|R_nl(r)|²,   Nodes: radial = n − l − 1, angular = l',
      'E_n = −13.6 · Z_eff² / n²  eV',
    ],
    playback: { kind: 'interactive' },
    keywords: ['orbital', 'quantum', 'wavefunction', 'radial', 'probability', '1s', '2p', '3d', 'bohr', 'node'],
    params: [
      {
        kind: 'select',
        key: 'orbital',
        label: 'Quantum state (n, l)',
        defaultValue: '2p',
        options: [
          { value: '1s', label: '1s  (n=1, l=0 · spherical)' },
          { value: '2s', label: '2s  (n=2, l=0 · 1 radial node)' },
          { value: '2p', label: '2p  (n=2, l=1 · dumbbell)' },
          { value: '3s', label: '3s  (n=3, l=0 · 2 radial nodes)' },
          { value: '3p', label: '3p  (n=3, l=1 · 1 radial + 1 angular)' },
          { value: '3d', label: '3d  (n=3, l=2 · cloverleaf)' },
        ],
      },
      { kind: 'slider', key: 'zEff', label: 'Effective nuclear charge Z_eff', min: 1.0, max: 4.0, step: 0.1, defaultValue: 1.0 },
    ],
    presets: [
      { id: 'h-1s', label: 'Hydrogen 1s Ground', description: 'Peak radial probability exactly at Bohr radius r = 1.00 a₀', params: { orbital: '1s', zEff: 1.0 } },
      { id: 'h-2s', label: 'Hydrogen 2s Penetration', description: 'Inner lobe penetration + radial node at r = 2.00 a₀', params: { orbital: '2s', zEff: 1.0 } },
      { id: 'h-2p', label: '2p_z Dumbbell', description: 'Nodal plane (l = 1) through nucleus, peak at r = 4.00 a₀', params: { orbital: '2p', zEff: 1.0 } },
      { id: 'h-3d', label: '3d Cloverleaf', description: 'Two angular nodal cones (l = 2), zero radial nodes', params: { orbital: '3d', zEff: 1.0 } },
    ],
  },
  {
    id: 'chem-kinetics',
    domain: 'chemistry',
    title: 'Reaction Energy Profile & Kinetics',
    subtitle: 'Arrhenius transition-state barrier, catalysis & integrated 0th/1st/2nd-order rate laws',
    equations: [
      'k = A · exp(−E_a / (R·T))',
      '0th: [A]=[A]₀−kt · 1st: [A]=[A]₀e^(−kt) · 2nd: 1/[A]=1/[A]₀+kt',
    ],
    playback: { kind: 'continuous', durationSec: 20, dtSec: 0.1, loop: false },
    keywords: ['kinetics', 'arrhenius', 'activation energy', 'catalyst', 'enthalpy', 'rate law', 'half-life', 'exothermic'],
    params: [
      {
        kind: 'select',
        key: 'order',
        label: 'Reaction order',
        defaultValue: '1',
        options: [
          { value: '0', label: 'Zero-order  (rate = k)' },
          { value: '1', label: 'First-order  (rate = k[A])' },
          { value: '2', label: 'Second-order  (rate = k[A]²)' },
        ],
      },
      { kind: 'slider', key: 'eaKjMol', label: 'Activation energy E_a', unit: 'kJ/mol', min: 20, max: 110, step: 1, defaultValue: 58 },
      { kind: 'slider', key: 'catalystDropKj', label: 'Catalyst ΔE_a reduction', unit: 'kJ/mol', min: 0, max: 40, step: 1, defaultValue: 14 },
      { kind: 'slider', key: 'deltaHKjMol', label: 'Enthalpy ΔH_rxn', unit: 'kJ/mol', min: -80, max: 60, step: 2, defaultValue: -32 },
      { kind: 'slider', key: 'tempK', label: 'Temperature T', unit: 'K', min: 260, max: 500, step: 5, defaultValue: 330 },
      { kind: 'slider', key: 'conc0', label: 'Initial [A]₀', unit: 'M', min: 0.2, max: 2.5, step: 0.1, defaultValue: 1.2 },
    ],
    presets: [
      { id: 'exo-first', label: 'Exothermic 1st-Order', description: 'Constant half-life t_½ = ln(2)/k with catalytic pathway', params: { order: '1', eaKjMol: 58, catalystDropKj: 14, deltaHKjMol: -32, tempK: 330, conc0: 1.2 } },
      { id: 'endo-second', label: 'Endothermic 2nd-Order', description: 'ΔH > 0 endothermic reaction with concentration-dependent half-life', params: { order: '2', eaKjMol: 68, catalystDropKj: 18, deltaHKjMol: 28, tempK: 375, conc0: 1.5 } },
      { id: 'surface-zero', label: 'Surface-Saturated 0th-Order', description: 'Linear depletion [A](t) = [A]₀ − kt on saturated catalyst', params: { order: '0', eaKjMol: 48, catalystDropKj: 10, deltaHKjMol: -24, tempK: 315, conc0: 1.4 } },
    ],
  },
  {
    id: 'chem-titration',
    domain: 'chemistry',
    title: 'Acid-Base Titration & Equivalence Solver',
    subtitle: 'Exact charge-balance cubic [H⁺] solver, Henderson-Hasselbalch buffer & equivalence pH',
    equations: [
      '[H⁺]³ + (K_a + C_b)[H⁺]² + (K_a(C_b − C_a) − K_w)[H⁺] − K_a·K_w = 0',
      'Buffer region: pH ≈ pK_a + log₁₀([A⁻] / [HA])',
    ],
    playback: { kind: 'interactive' },
    keywords: ['titration', 'ph', 'pka', 'acid', 'base', 'buffer', 'henderson', 'hasselbalch', 'equivalence', 'indicator'],
    params: [
      {
        kind: 'select',
        key: 'system',
        label: 'Titration system',
        defaultValue: 'weak-acid-strong-base',
        options: [
          { value: 'weak-acid-strong-base', label: 'Weak Acid + Strong Base (e.g. CH₃COOH + NaOH)' },
          { value: 'strong-acid-strong-base', label: 'Strong Acid + Strong Base (HCl + NaOH)' },
          { value: 'weak-base-strong-acid', label: 'Weak Base + Strong Acid (NH₃ + HCl)' },
        ],
      },
      { kind: 'slider', key: 'analyteM', label: 'Analyte conc. C₀', unit: 'M', min: 0.02, max: 0.5, step: 0.01, defaultValue: 0.1 },
      { kind: 'slider', key: 'analyteMl', label: 'Analyte volume V₀', unit: 'mL', min: 10, max: 50, step: 1, defaultValue: 25 },
      { kind: 'slider', key: 'titrantM', label: 'Titrant conc. C_t', unit: 'M', min: 0.02, max: 0.5, step: 0.01, defaultValue: 0.1 },
      { kind: 'slider', key: 'pKa', label: 'Weak pK_a (or pK_b)', min: 2.0, max: 10.5, step: 0.05, defaultValue: 4.76 },
      { kind: 'slider', key: 'addedMl', label: 'Burette titrant V_added', unit: 'mL', min: 0, max: 60, step: 0.25, defaultValue: 12.5 },
    ],
    presets: [
      { id: 'acetic-half', label: 'Acetic Acid @ Half-Equivalence', description: 'pK_a = 4.76, V = 12.5 mL → maximum buffer capacity (pH = pK_a)', params: { system: 'weak-acid-strong-base', analyteM: 0.1, analyteMl: 25, titrantM: 0.1, pKa: 4.76, addedMl: 12.5 } },
      { id: 'acetic-eq', label: 'Acetic Acid @ Equivalence', description: 'Conjugate base hydrolysis yields basic equivalence pH = 8.73', params: { system: 'weak-acid-strong-base', analyteM: 0.1, analyteMl: 25, titrantM: 0.1, pKa: 4.76, addedMl: 25.0 } },
      { id: 'strong-neutral', label: 'Strong HCl + NaOH', description: 'Sharp vertical jump with exact equivalence pH = 7.00', params: { system: 'strong-acid-strong-base', analyteM: 0.1, analyteMl: 25, titrantM: 0.1, pKa: 4.76, addedMl: 25.0 } },
      { id: 'ammonia', label: 'Ammonia + HCl (Weak Base)', description: 'pK_b = 4.75 titrated with strong acid → acidic equivalence pH = 5.28', params: { system: 'weak-base-strong-acid', analyteM: 0.1, analyteMl: 25, titrantM: 0.1, pKa: 4.75, addedMl: 25.0 } },
    ],
  },
];

type Vec3 = [number, number, number];

function domainVectors(sn: number): Vec3[] {
  const s3 = Math.sqrt(3) / 2;
  switch (sn) {
    case 2:
      return [[1, 0, 0], [-1, 0, 0]];
    case 3:
      return [[0, 1, 0], [s3, -0.5, 0], [-s3, -0.5, 0]];
    case 4: {
      const k = 1 / Math.sqrt(3);
      return [[k, k, k], [k, -k, -k], [-k, k, -k], [-k, -k, k]];
    }
    case 5:
      return [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-0.5, s3, 0], [-0.5, -s3, 0]];
    default:
      return [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  }
}

export function evaluateVsepr(params: SimulationParams, timeSec: number): SimulationEvaluation<VseprPayload> {
  const bp = Math.round(clampNum(params.bondingPairs, 2, 6, 4));
  const maxLp = Math.max(0, Math.min(3, 6 - bp));
  const lp = Math.round(clampNum(params.lonePairs, 0, maxLp, 0));
  const sn = bp + lp;
  const dChi = clampNum(params.electronegDiff, 0, 2.0, 0.9);
  const baseYaw = clampNum(params.yawDeg, 0, 360, 32) + timeSec * 18;
  const pitch = (clampNum(params.pitchDeg, -75, 75, 20) * Math.PI) / 180;
  const yaw = ((baseYaw % 360) * Math.PI) / 180;

  const table: Record<string, { eGeom: string; mGeom: string; hyb: string; angle: string; formula: string; lpIndices: number[] }> = {
    '2-0': { eGeom: 'Linear', mGeom: 'Linear', hyb: 'sp', angle: '180°', formula: 'AX₂ (e.g. CO₂)', lpIndices: [] },
    '3-0': { eGeom: 'Trigonal planar', mGeom: 'Trigonal planar', hyb: 'sp²', angle: '120°', formula: 'AX₃ (e.g. BF₃)', lpIndices: [] },
    '2-1': { eGeom: 'Trigonal planar', mGeom: 'Bent (angular)', hyb: 'sp²', angle: '~119° (<120°)', formula: 'AX₂E (e.g. SO₂)', lpIndices: [0] },
    '4-0': { eGeom: 'Tetrahedral', mGeom: 'Tetrahedral', hyb: 'sp³', angle: '109.5°', formula: 'AX₄ (e.g. CH₄)', lpIndices: [] },
    '3-1': { eGeom: 'Tetrahedral', mGeom: 'Trigonal pyramidal', hyb: 'sp³', angle: '~107.0°', formula: 'AX₃E (e.g. NH₃)', lpIndices: [0] },
    '2-2': { eGeom: 'Tetrahedral', mGeom: 'Bent', hyb: 'sp³', angle: '~104.5°', formula: 'AX₂E₂ (e.g. H₂O)', lpIndices: [0, 1] },
    '5-0': { eGeom: 'Trigonal bipyramidal', mGeom: 'Trigonal bipyramidal', hyb: 'sp³d', angle: '90° axial, 120° eq.', formula: 'AX₅ (e.g. PCl₅)', lpIndices: [] },
    '4-1': { eGeom: 'Trigonal bipyramidal', mGeom: 'Seesaw', hyb: 'sp³d', angle: '<90°, <120°', formula: 'AX₄E (e.g. SF₄)', lpIndices: [2] },
    '3-2': { eGeom: 'Trigonal bipyramidal', mGeom: 'T-shaped', hyb: 'sp³d', angle: '~87.5°', formula: 'AX₃E₂ (e.g. ClF₃)', lpIndices: [2, 3] },
    '2-3': { eGeom: 'Trigonal bipyramidal', mGeom: 'Linear', hyb: 'sp³d', angle: '180°', formula: 'AX₂E₃ (e.g. XeF₂)', lpIndices: [2, 3, 4] },
    '6-0': { eGeom: 'Octahedral', mGeom: 'Octahedral', hyb: 'sp³d²', angle: '90°, 180°', formula: 'AX₆ (e.g. SF₆)', lpIndices: [] },
    '5-1': { eGeom: 'Octahedral', mGeom: 'Square pyramidal', hyb: 'sp³d²', angle: '~84.8°', formula: 'AX₅E (e.g. BrF₅)', lpIndices: [5] },
    '4-2': { eGeom: 'Octahedral', mGeom: 'Square planar', hyb: 'sp³d²', angle: '90°, 180°', formula: 'AX₄E₂ (e.g. XeF₄)', lpIndices: [4, 5] },
    '3-3': { eGeom: 'Octahedral', mGeom: 'T-shaped (oct.)', hyb: 'sp³d²', angle: '~90°', formula: 'AX₃E₃', lpIndices: [1, 4, 5] },
  };
  const meta = table[`${bp}-${lp}`] ?? table['4-0'];
  const vecs = domainVectors(sn);
  const lpSet = new Set(meta.lpIndices);

  const rotate = ([vx, vy, vz]: Vec3): Vec3 => {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const x1 = vx * cy + vz * sy;
    const z1 = -vx * sy + vz * cy;
    const y2 = vy * cp - z1 * sp;
    const z2 = vy * sp + z1 * cp;
    return [x1, y2, z2];
  };

  let dx = 0, dy = 0, dz = 0;
  const sites: VseprSite3D[] = [
    { id: 'central', kind: 'central', symbol: 'A', x: 0, y: 0, z: 0, screenX: 0, screenY: 0, depthScale: 1 },
  ];

  vecs.forEach((vec, idx) => {
    const isLp = lpSet.has(idx);
    if (!isLp) {
      dx += vec[0] * dChi;
      dy += vec[1] * dChi;
      dz += vec[2] * dChi;
    }
    const [rx, ry, rz] = rotate(vec);
    const radius = isLp ? 102 : 126;
    const persp = 420 / (420 - rz * 110);
    sites.push({
      id: isLp ? `LP${idx}` : `X${idx}`,
      kind: isLp ? 'lone-pair' : 'ligand',
      symbol: isLp ? '··' : 'X',
      x: rx,
      y: ry,
      z: rz,
      screenX: rx * radius * persp,
      screenY: -ry * radius * persp,
      depthScale: persp,
    });
  });

  sites.sort((a, b) => a.z - b.z);
  const dipoleMagnitude = Math.hypot(dx, dy, dz);
  const polar = dipoleMagnitude > 0.05;

  const readouts: SimulationReadout[] = [
    { id: 'geom', label: 'Molecular shape', value: meta.mGeom, tone: 'accent', detail: `Electron: ${meta.eGeom}` },
    { id: 'hyb', label: 'Hybridization', value: meta.hyb, detail: `SN = ${sn} (${bp} BP + ${lp} LP)` },
    { id: 'angle', label: 'Bond angle(s)', value: meta.angle },
    { id: 'dipole', label: 'Net dipole μ', value: fmtNum(dipoleMagnitude, 2), unit: 'D', tone: polar ? 'warn' : 'good', detail: polar ? 'Polar molecule' : 'Symmetric nonpolar' },
  ];

  return {
    moduleId: 'chem-vsepr',
    domain: 'chemistry',
    params: { ...params, bondingPairs: bp, lonePairs: lp },
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: `${meta.formula} has steric number ${sn} (${meta.hyb}), ${meta.mGeom.toLowerCase()} molecular geometry with bond angle ${meta.angle}, and is ${polar ? 'polar' : 'nonpolar'} (μ ≈ ${fmtNum(dipoleMagnitude, 2)} D).`,
    warnings: Number(params.lonePairs) > maxLp ? [`Clamped lone pairs to ${maxLp} so steric number stays ≤ 6.`] : [],
    payload: {
      kind: 'chem-vsepr',
      formula: meta.formula,
      stericNumber: sn,
      bondingPairs: bp,
      lonePairs: lp,
      electronGeometry: meta.eGeom,
      molecularGeometry: meta.mGeom,
      hybridization: meta.hyb,
      bondAngleDeg: meta.angle,
      polar,
      dipoleMagnitude,
      sites,
    },
  };
}

function hydrogenRadial(orbital: OrbitalPayload['orbital'], r: number, z: number): number {
  const rho = z * r;
  const z32 = Math.pow(z, 1.5);
  switch (orbital) {
    case '1s':
      return 2 * z32 * Math.exp(-rho);
    case '2s':
      return (1 / Math.sqrt(2)) * z32 * (1 - 0.5 * rho) * Math.exp(-rho / 2);
    case '2p':
      return (1 / (2 * Math.sqrt(6))) * z32 * rho * Math.exp(-rho / 2);
    case '3s':
      return (2 / (3 * Math.sqrt(3))) * z32 * (1 - (2 / 3) * rho + (2 / 27) * rho * rho) * Math.exp(-rho / 3);
    case '3p':
      return (8 / (27 * Math.sqrt(6))) * z32 * (1 - rho / 6) * rho * Math.exp(-rho / 3);
    case '3d':
      return (4 / (81 * Math.sqrt(30))) * z32 * rho * rho * Math.exp(-rho / 3);
  }
}

export function evaluateOrbitals(params: SimulationParams, timeSec: number): SimulationEvaluation<OrbitalPayload> {
  const rawOrb = String(params.orbital ?? '2p');
  const orbital: OrbitalPayload['orbital'] =
    rawOrb === '1s' || rawOrb === '2s' || rawOrb === '2p' || rawOrb === '3s' || rawOrb === '3p' || rawOrb === '3d'
      ? rawOrb
      : '2p';
  const zEff = clampNum(params.zEff, 1.0, 4.0, 1.0);
  const n = Number(orbital[0]);
  const l = orbital[1] === 's' ? 0 : orbital[1] === 'p' ? 1 : 2;
  const radialNodes = n - l - 1;
  const angularNodes = l;
  const energyEv = (-13.6 * zEff * zEff) / (n * n);

  const rMax = (n * n * 4.2) / zEff;
  const samples = 220;
  const dr = rMax / samples;
  const radialCurve: OrbitalPayload['radialCurve'] = [];
  let maxProb = -1;
  let mostProbableA0 = 0;
  let meanRadiusA0 = 0;
  let normSum = 0;

  for (let i = 0; i <= samples; i++) {
    const r = i * dr;
    const psi = hydrogenRadial(orbital, r, zEff);
    const radialProb = r * r * psi * psi;
    if (radialProb > maxProb) {
      maxProb = radialProb;
      mostProbableA0 = r;
    }
    meanRadiusA0 += r * radialProb * dr;
    normSum += radialProb * dr;
    radialCurve.push({ rA0: r, psi, radialProb });
  }
  if (normSum > 0) meanRadiusA0 /= normSum;

  const angularLobe: OrbitalPayload['angularLobe'] = [];
  for (let deg = 0; deg <= 360; deg += 3) {
    const th = (deg * Math.PI) / 180;
    let amp = 1;
    if (l === 1) amp = Math.cos(th);
    else if (l === 2) amp = Math.sin(2 * th);
    angularLobe.push({
      angleRad: th,
      radius: Math.abs(amp),
      phase: amp >= 0 ? 1 : -1,
    });
  }

  const readouts: SimulationReadout[] = [
    { id: 'energy', label: 'Orbital energy E_n', value: fmtNum(energyEv, 2), unit: 'eV', tone: 'accent' },
    { id: 'rmp', label: 'Most probable r_mp', value: fmtNum(mostProbableA0, 2), unit: 'a₀', detail: `⟨r⟩ = ${fmtNum(meanRadiusA0, 2)} a₀` },
    { id: 'rnodes', label: 'Radial nodes', value: String(radialNodes), detail: 'n − l − 1' },
    { id: 'anodes', label: 'Angular nodes', value: String(angularNodes), detail: `l = ${l} (${orbital[1]} subshell)` },
  ];

  return {
    moduleId: 'chem-orbitals',
    domain: 'chemistry',
    params,
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: `${orbital} orbital (Z_eff = ${fmtNum(zEff, 1)}) has energy ${fmtNum(energyEv, 2)} eV, ${radialNodes} radial node(s), ${angularNodes} angular node(s), and peak radial probability at r = ${fmtNum(mostProbableA0, 2)} a₀.`,
    warnings: [],
    payload: {
      kind: 'chem-orbitals',
      orbital,
      n,
      l,
      zEff,
      radialNodes,
      angularNodes,
      energyEv,
      mostProbableA0,
      meanRadiusA0,
      radialCurve,
      angularLobe,
    },
  };
}

export function evaluateKinetics(params: SimulationParams, timeSec: number): SimulationEvaluation<KineticsPayload> {
  const rawOrder = Number(params.order ?? 1);
  const order: 0 | 1 | 2 = rawOrder === 0 ? 0 : rawOrder === 2 ? 2 : 1;
  const ea = clampNum(params.eaKjMol, 20, 110, 58);
  const catDrop = Math.min(ea - 8, clampNum(params.catalystDropKj, 0, 40, 14));
  const dH = clampNum(params.deltaHKjMol, -80, 60, -32);
  const T = clampNum(params.tempK, 260, 500, 330);
  const A0 = clampNum(params.conc0, 0.2, 2.5, 1.2);

  const R = 8.314462e-3;
  const preExp = 1.8e8;
  const kUncat = preExp * Math.exp(-ea / (R * T));
  const kCat = preExp * Math.exp(-(ea - catDrop) / (R * T));

  const energyProfile: KineticsPayload['energyProfile'] = [];
  for (let i = 0; i <= 80; i++) {
    const xi = i / 80;
    const smoothStep = xi * xi * (3 - 2 * xi);
    const bell = Math.exp(-Math.pow((xi - 0.5) / 0.16, 2));
    const base = dH * smoothStep;
    const barrierUncat = (ea - Math.max(0, dH * 0.5)) * bell;
    const barrierCat = (ea - catDrop - Math.max(0, dH * 0.5)) * bell;
    energyProfile.push({
      coord: xi,
      uncatKj: base + Math.max(0, barrierUncat),
      catKj: base + Math.max(0, barrierCat),
    });
  }

  const concAt = (k: number, t: number) => {
    if (order === 0) return Math.max(0, A0 - k * t);
    if (order === 1) return A0 * Math.exp(-k * t);
    return A0 / (1 + A0 * k * t);
  };

  const halfLifeSec = order === 0
    ? A0 / (2 * Math.max(kUncat, 1e-9))
    : order === 1
      ? Math.LN2 / Math.max(kUncat, 1e-9)
      : 1 / (A0 * Math.max(kUncat, 1e-9));

  const tHorizon = Math.max(4, Math.min(1e5, halfLifeSec * 4));
  const scaledTime = (Math.min(timeSec, 20) / 20) * tHorizon;
  const timeSeries: KineticsPayload['timeSeries'] = [];
  for (let i = 0; i <= 100; i++) {
    const t = (i / 100) * tHorizon;
    const cA = concAt(kUncat, t);
    timeSeries.push({
      t,
      concA: cA,
      concP: A0 - cA,
      concACat: concAt(kCat, t),
    });
  }

  const currentA = concAt(kUncat, scaledTime);
  const speedup = kCat / Math.max(kUncat, 1e-18);

  const readouts: SimulationReadout[] = [
    { id: 'k', label: 'Rate constant k', value: fmtNum(kUncat, 3), unit: order === 0 ? 'M/s' : order === 1 ? 's⁻¹' : 'M⁻¹s⁻¹', tone: 'accent' },
    { id: 't12', label: 'Half-life t_½', value: fmtNum(halfLifeSec, 2), unit: 's' },
    { id: 'cat', label: 'Catalyst speedup', value: fmtNum(speedup, 1), unit: '×', tone: speedup > 1.1 ? 'good' : 'default', detail: `E_a,cat = ${fmtNum(ea - catDrop, 0)} kJ/mol` },
    { id: 'thermo', label: 'Enthalpy ΔH', value: fmtNum(dH, 0), unit: 'kJ/mol', detail: dH < 0 ? 'Exothermic' : dH > 0 ? 'Endothermic' : 'Thermoneutral' },
  ];

  return {
    moduleId: 'chem-kinetics',
    domain: 'chemistry',
    params,
    timeSec,
    stepIndex: Math.round(timeSec / 0.1),
    totalSteps: 200,
    readouts,
    summary: `Order-${order} reaction at ${T} K has k = ${fmtNum(kUncat, 3)}, half-life ${fmtNum(halfLifeSec, 2)} s, and ${fmtNum(speedup, 1)}× catalytic rate enhancement.`,
    warnings: [],
    payload: {
      kind: 'chem-kinetics',
      order,
      eaKjMol: ea,
      catalystDropKj: catDrop,
      deltaHKjMol: dH,
      tempK: T,
      kUncat,
      kCat,
      halfLifeSec,
      energyProfile,
      timeSeries,
      currentTime: scaledTime,
      currentA,
    },
  };
}

function solveTitrationPh(
  system: TitrationPayload['system'],
  Ca0: number,
  Va: number,
  Ct: number,
  Vt: number,
  pK: number,
): number {
  const Kw = 1e-14;
  const vTot = Va + Vt;
  const Ca = (Ca0 * Va) / vTot;
  const Cb = (Ct * Vt) / vTot;

  if (system === 'strong-acid-strong-base') {
    const netAcid = Ca - Cb;
    const h = 0.5 * (netAcid + Math.sqrt(netAcid * netAcid + 4 * Kw));
    return -Math.log10(Math.max(1e-15, h));
  }

  if (system === 'weak-acid-strong-base') {
    const Ka = Math.pow(10, -pK);
    const f = (logH: number) => {
      const h = Math.pow(10, logH);
      const oh = Kw / h;
      const alpha1 = Ka / (h + Ka);
      return h + Cb - oh - Ca * alpha1;
    };
    let lo = -14.5;
    let hi = 0.5;
    for (let iter = 0; iter < 64; iter++) {
      const mid = 0.5 * (lo + hi);
      if (f(mid) > 0) hi = mid;
      else lo = mid;
    }
    return -0.5 * (lo + hi);
  }

  const Kb = Math.pow(10, -pK);
  const fBase = (logH: number) => {
    const h = Math.pow(10, logH);
    const oh = Kw / h;
    const bhPlus = Ca * (Kb / (oh + Kb));
    return h + bhPlus - oh - Cb;
  };
  let lo = -14.5;
  let hi = 0.5;
  for (let iter = 0; iter < 64; iter++) {
    const mid = 0.5 * (lo + hi);
    if (fBase(mid) > 0) hi = mid;
    else lo = mid;
  }
  return -0.5 * (lo + hi);
}

export function evaluateTitration(params: SimulationParams, timeSec: number): SimulationEvaluation<TitrationPayload> {
  const rawSys = String(params.system ?? 'weak-acid-strong-base');
  const system: TitrationPayload['system'] =
    rawSys === 'strong-acid-strong-base' || rawSys === 'weak-base-strong-acid'
      ? rawSys
      : 'weak-acid-strong-base';
  const Ca0 = clampNum(params.analyteM, 0.02, 0.5, 0.1);
  const Va = clampNum(params.analyteMl, 10, 50, 25);
  const Ct = clampNum(params.titrantM, 0.02, 0.5, 0.1);
  const pK = clampNum(params.pKa, 2.0, 10.5, 4.76);
  const addedMl = clampNum(params.addedMl, 0, 60, 12.5);

  const equivMl = (Ca0 * Va) / Ct;
  const maxVol = Math.max(60, Math.ceil(equivMl * 1.8));
  const samples = 160;
  const rawPts: { volMl: number; ph: number }[] = [];
  for (let i = 0; i <= samples; i++) {
    const v = (i / samples) * maxVol;
    rawPts.push({ volMl: v, ph: solveTitrationPh(system, Ca0, Va, Ct, v, pK) });
  }
  if (!rawPts.some(p => Math.abs(p.volMl - equivMl) < 0.02) && equivMl <= maxVol) {
    rawPts.push({ volMl: equivMl, ph: solveTitrationPh(system, Ca0, Va, Ct, equivMl, pK) });
    rawPts.sort((a, b) => a.volMl - b.volMl);
  }

  const curve: TitrationPayload['curve'] = rawPts.map((pt, idx) => {
    const prev = rawPts[Math.max(0, idx - 1)];
    const next = rawPts[Math.min(rawPts.length - 1, idx + 1)];
    const dv = Math.max(1e-4, next.volMl - prev.volMl);
    return { volMl: pt.volMl, ph: pt.ph, dPhDVol: Math.abs((next.ph - prev.ph) / dv) };
  });

  const currentPh = solveTitrationPh(system, Ca0, Va, Ct, addedMl, pK);
  const equivPh = solveTitrationPh(system, Ca0, Va, Ct, equivMl, pK);
  const halfEquivPh = solveTitrationPh(system, Ca0, Va, Ct, equivMl * 0.5, pK);

  const indicatorName = system === 'weak-acid-strong-base'
    ? 'Phenolphthalein (8.2–10.0)'
    : system === 'weak-base-strong-acid'
      ? 'Methyl Red (4.4–6.2)'
      : 'Bromothymol Blue (6.0–7.6)';

  const indicatorColor = system === 'weak-acid-strong-base'
    ? (currentPh < 8.2 ? '#8b93a7' : currentPh > 9.8 ? '#e868a2' : '#c97da8')
    : system === 'weak-base-strong-acid'
      ? (currentPh > 6.2 ? '#e5c46b' : currentPh < 4.4 ? '#e06c75' : '#e2966f')
      : (currentPh < 6.0 ? '#e5c46b' : currentPh > 7.6 ? '#6798f5' : '#6dc797');

  const ratio = addedMl / Math.max(1e-6, equivMl);
  const regionLabel = Math.abs(ratio - 1) < 0.025
    ? 'Equivalence Point'
    : ratio < 0.02
      ? 'Initial Analyte'
      : ratio < 1
        ? (system === 'strong-acid-strong-base' ? 'Pre-equivalence Excess Acid' : 'Henderson-Hasselbalch Buffer Region')
        : 'Post-equivalence Excess Titrant';

  const readouts: SimulationReadout[] = [
    { id: 'ph', label: 'Current pH', value: fmtNum(currentPh, 2), tone: 'accent', detail: regionLabel },
    { id: 'veq', label: 'Equivalence V_eq', value: fmtNum(equivMl, 2), unit: 'mL', detail: `pH_eq = ${fmtNum(equivPh, 2)}` },
    { id: 'half', label: 'Half-equiv. pH', value: fmtNum(halfEquivPh, 2), detail: `@ ${fmtNum(equivMl * 0.5, 1)} mL` },
    { id: 'ind', label: 'Indicator', value: indicatorName.split(' ')[0], detail: indicatorName },
  ];

  return {
    moduleId: 'chem-titration',
    domain: 'chemistry',
    params,
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: `At V = ${fmtNum(addedMl, 2)} mL titrant, solution pH = ${fmtNum(currentPh, 2)} (${regionLabel}); equivalence occurs at V_eq = ${fmtNum(equivMl, 2)} mL with pH_eq = ${fmtNum(equivPh, 2)}.`,
    warnings: [],
    payload: {
      kind: 'chem-titration',
      system,
      analyteM: Ca0,
      analyteMl: Va,
      titrantM: Ct,
      pKa: pK,
      addedMl,
      equivMl,
      currentPh,
      equivPh,
      halfEquivPh,
      indicatorColor,
      indicatorName,
      regionLabel,
      curve,
    },
  };
}
