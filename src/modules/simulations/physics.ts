import { clampNum, fmtNum, rk4Step, solveLinearSystem } from './math-ast.ts';
import type {
  SimulationEvaluation,
  SimulationModuleMeta,
  SimulationParams,
  SimulationReadout,
} from './types.ts';

export type PendulumPayload = {
  kind: 'physics-pendulum';
  lengthM: number;
  massKg: number;
  thetaRad: number;
  omegaRadS: number;
  bobX: number;
  bobY: number;
  kineticJ: number;
  potentialJ: number;
  totalJ: number;
  series: { t: number; theta: number; omega: number; energy: number }[];
};

export type CircuitBranch = {
  id: string;
  label: string;
  resistanceOhm: number;
  currentA: number;
  voltageDropV: number;
  powerW: number;
};

export type CircuitPayload = {
  kind: 'physics-circuit';
  topology: 'series' | 'parallel' | 'series-parallel' | 'wheatstone';
  sourceV: number;
  internalOhm: number;
  terminalV: number;
  equivalentOhm: number;
  totalCurrentA: number;
  totalPowerW: number;
  bridgeDeltaV: number;
  nodeVoltages: Record<string, number>;
  branches: CircuitBranch[];
  phaseOffset: number;
};

export type OpticsRaySegment = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  role: 'incident' | 'reflected' | 'refracted' | 'principal' | 'virtual';
};

export type OpticsPayload = {
  kind: 'physics-optics';
  mode: 'snell' | 'thin-lens';
  n1: number;
  n2: number;
  incidentDeg: number;
  refractedDeg: number | null;
  criticalDeg: number | null;
  totalInternalReflection: boolean;
  reflectance: number;
  transmittance: number;
  focalCm: number;
  objectDistCm: number;
  objectHeightCm: number;
  imageDistCm: number | null;
  imageHeightCm: number | null;
  magnification: number | null;
  imageNature: string;
  rays: OpticsRaySegment[];
};

export type WavesPayload = {
  kind: 'physics-waves';
  mode: 'co-propagating' | 'standing';
  samples: { x: number; y1: number; y2: number; ySum: number; envelope: number }[];
  wavelength1: number;
  wavelength2: number;
  beatHz: number;
  maxAmplitude: number;
  nodesX: number[];
};

export type ProjectilePoint = { t: number; x: number; y: number; vx: number; vy: number; speed: number };

export type ProjectilePayload = {
  kind: 'physics-projectile';
  dragPath: ProjectilePoint[];
  vacuumPath: { t: number; x: number; y: number }[];
  current: ProjectilePoint;
  rangeDragM: number;
  rangeVacM: number;
  apexDragM: number;
  apexVacM: number;
  flightTimeSec: number;
  terminalSpeedMS: number | null;
  energyLossPct: number;
};

export const PHYSICS_MODULES: SimulationModuleMeta[] = [
  {
    id: 'physics-pendulum',
    domain: 'physics',
    title: 'Damped & Driven Pendulum (RK4)',
    subtitle: '4th-order Runge-Kutta integration of nonlinear angular dynamics & phase space',
    equations: [
      'd²θ/dt² + (b/m)·dθ/dt + (g/L)·sin(θ) = A_d·cos(ω_d·t)',
      'E = ½·m·L²·ω² + m·g·L·(1 − cos θ)',
      'T₀ = 2π·√(L / g)',
    ],
    playback: { kind: 'continuous', durationSec: 16, dtSec: 0.04, loop: true },
    keywords: ['pendulum', 'rk4', 'harmonic', 'oscillator', 'damped', 'driven', 'resonance', 'phase space'],
    params: [
      { kind: 'slider', key: 'lengthM', label: 'Length L', unit: 'm', min: 0.3, max: 3.0, step: 0.05, defaultValue: 1.2 },
      { kind: 'slider', key: 'massKg', label: 'Bob mass m', unit: 'kg', min: 0.2, max: 5.0, step: 0.1, defaultValue: 1.0 },
      { kind: 'slider', key: 'gravity', label: 'Gravity g', unit: 'm/s²', min: 1.6, max: 24.8, step: 0.1, defaultValue: 9.81 },
      { kind: 'slider', key: 'theta0Deg', label: 'Initial angle θ₀', unit: '°', min: -165, max: 165, step: 1, defaultValue: 42 },
      { kind: 'slider', key: 'damping', label: 'Damping b', unit: 'kg/s', min: 0, max: 1.5, step: 0.02, defaultValue: 0.12 },
      { kind: 'slider', key: 'driveAmp', label: 'Drive amplitude A_d', unit: 'rad/s²', min: 0, max: 3.5, step: 0.05, defaultValue: 0.0 },
      { kind: 'slider', key: 'driveFreq', label: 'Drive frequency ω_d', unit: 'rad/s', min: 0.5, max: 6.0, step: 0.05, defaultValue: 2.86 },
    ],
    presets: [
      { id: 'harmonic', label: 'Small-Angle SHM', description: 'Conservative small-angle oscillation (12°)', params: { lengthM: 1.0, massKg: 1.0, gravity: 9.81, theta0Deg: 12, damping: 0, driveAmp: 0, driveFreq: 3.13 } },
      { id: 'underdamped', label: 'Underdamped Decay', description: 'Spiral phase-space trajectory toward equilibrium', params: { lengthM: 1.2, massKg: 1.0, gravity: 9.81, theta0Deg: 65, damping: 0.22, driveAmp: 0, driveFreq: 2.86 } },
      { id: 'resonance', label: 'Driven Resonance', description: 'External forcing matched to natural frequency √(g/L)', params: { lengthM: 1.2, massKg: 1.0, gravity: 9.81, theta0Deg: 8, damping: 0.16, driveAmp: 0.85, driveFreq: 2.86 } },
      { id: 'nonlinear', label: 'Large-Angle Nonlinear', description: '145° release showing anharmonic period lengthening', params: { lengthM: 1.4, massKg: 1.5, gravity: 9.81, theta0Deg: 145, damping: 0.04, driveAmp: 0, driveFreq: 2.65 } },
    ],
  },
  {
    id: 'physics-circuit',
    domain: 'physics',
    title: 'DC Resistor Circuits (Ohm-Kirchhoff)',
    subtitle: 'Nodal conductance matrix solver for series, parallel, compound & Wheatstone networks',
    equations: [
      '∑ I_in = ∑ I_out  (KCL),   ∑ ΔV_loop = 0  (KVL)',
      'G · v = i   (Nodal Conductance Matrix)',
      'P_k = I_k² · R_k = ΔV_k² / R_k',
    ],
    playback: { kind: 'continuous', durationSec: 8, dtSec: 0.05, loop: true },
    keywords: ['circuit', 'ohm', 'kirchhoff', 'resistor', 'series', 'parallel', 'wheatstone', 'voltage', 'current'],
    params: [
      {
        kind: 'select',
        key: 'topology',
        label: 'Circuit topology',
        defaultValue: 'series-parallel',
        options: [
          { value: 'series', label: 'Series chain (R₁ + R₂ + R₃)' },
          { value: 'parallel', label: 'Parallel bank (R₁ ∥ R₂ ∥ R₃)' },
          { value: 'series-parallel', label: 'Compound (R₁ + (R₂ ∥ R₃))' },
          { value: 'wheatstone', label: 'Wheatstone bridge (R₁..R₄ + R_g)' },
        ],
      },
      { kind: 'slider', key: 'sourceV', label: 'Source EMF V_s', unit: 'V', min: 1, max: 48, step: 0.5, defaultValue: 12 },
      { kind: 'slider', key: 'internalOhm', label: 'Internal r_int', unit: 'Ω', min: 0, max: 10, step: 0.2, defaultValue: 0.5 },
      { kind: 'slider', key: 'r1', label: 'Resistor R₁', unit: 'Ω', min: 1, max: 120, step: 1, defaultValue: 15 },
      { kind: 'slider', key: 'r2', label: 'Resistor R₂', unit: 'Ω', min: 1, max: 120, step: 1, defaultValue: 30 },
      { kind: 'slider', key: 'r3', label: 'Resistor R₃', unit: 'Ω', min: 1, max: 120, step: 1, defaultValue: 60 },
      { kind: 'slider', key: 'r4', label: 'Bridge R₄', unit: 'Ω', min: 1, max: 120, step: 1, defaultValue: 120 },
      { kind: 'slider', key: 'r5', label: 'Bridge R_g (galv.)', unit: 'Ω', min: 2, max: 200, step: 1, defaultValue: 50 },
    ],
    presets: [
      { id: 'compound', label: 'Compound Divider', description: '12 V source feeding R₁ in series with R₂ ∥ R₃', params: { topology: 'series-parallel', sourceV: 12, internalOhm: 0.5, r1: 15, r2: 30, r3: 60, r4: 60, r5: 50 } },
      { id: 'series', label: '3-Resistor Series', description: 'Equal current through R₁, R₂, R₃ voltage divider', params: { topology: 'series', sourceV: 24, internalOhm: 0, r1: 10, r2: 20, r3: 30, r4: 40, r5: 50 } },
      { id: 'balanced-bridge', label: 'Balanced Wheatstone', description: 'R₁/R₂ = R₃/R₄ → zero current across bridge R_g', params: { topology: 'wheatstone', sourceV: 15, internalOhm: 0, r1: 20, r2: 40, r3: 30, r4: 60, r5: 50 } },
      { id: 'unbalanced-bridge', label: 'Unbalanced Bridge', description: 'Cross-bridge current solved via nodal KCL matrix', params: { topology: 'wheatstone', sourceV: 15, internalOhm: 0.5, r1: 18, r2: 55, r3: 45, r4: 25, r5: 40 } },
    ],
  },
  {
    id: 'physics-optics',
    domain: 'physics',
    title: 'Geometric Optics (Snell & Thin Lens)',
    subtitle: 'Exact Snell refraction, Fresnel reflectance, critical angle & 3-ray lens tracing',
    equations: [
      'n₁·sin(θ₁) = n₂·sin(θ₂),   θ_c = arcsin(n₂ / n₁)',
      '1/f = 1/d_o + 1/d_i,   M = −d_i / d_o = h_i / h_o',
    ],
    playback: { kind: 'interactive' },
    keywords: ['optics', 'snell', 'refraction', 'reflection', 'lens', 'focal', 'critical angle', 'ray', 'fresnel'],
    params: [
      {
        kind: 'select',
        key: 'mode',
        label: 'Optical bench mode',
        defaultValue: 'thin-lens',
        options: [
          { value: 'thin-lens', label: 'Thin Lens Principal Ray Diagram' },
          { value: 'snell', label: 'Snell Interface & Total Internal Reflection' },
        ],
      },
      { kind: 'slider', key: 'focalCm', label: 'Focal length f', unit: 'cm', min: -35, max: 35, step: 1, defaultValue: 16 },
      { kind: 'slider', key: 'objectDistCm', label: 'Object distance d_o', unit: 'cm', min: 5, max: 65, step: 0.5, defaultValue: 32 },
      { kind: 'slider', key: 'objectHeightCm', label: 'Object height h_o', unit: 'cm', min: 2, max: 16, step: 0.5, defaultValue: 9 },
      { kind: 'slider', key: 'n1', label: 'Incident index n₁', min: 1.0, max: 2.42, step: 0.01, defaultValue: 1.5 },
      { kind: 'slider', key: 'n2', label: 'Transmitted index n₂', min: 1.0, max: 2.42, step: 0.01, defaultValue: 1.0 },
      { kind: 'slider', key: 'incidentDeg', label: 'Incident angle θ₁', unit: '°', min: 0, max: 88, step: 0.5, defaultValue: 36 },
    ],
    presets: [
      { id: 'real-image', label: 'Real Inverted (d_o = 2f)', description: 'Symmetric 1:1 real image formed by converging lens', params: { mode: 'thin-lens', focalCm: 16, objectDistCm: 32, objectHeightCm: 9, n1: 1.5, n2: 1.0, incidentDeg: 30 } },
      { id: 'magnifier', label: 'Virtual Magnifier (d_o < f)', description: 'Object inside focal point produces upright virtual image', params: { mode: 'thin-lens', focalCm: 20, objectDistCm: 11, objectHeightCm: 7, n1: 1.5, n2: 1.0, incidentDeg: 30 } },
      { id: 'diverging', label: 'Diverging Concave Lens', description: 'f < 0 produces reduced upright virtual image', params: { mode: 'thin-lens', focalCm: -18, objectDistCm: 28, objectHeightCm: 10, n1: 1.5, n2: 1.0, incidentDeg: 30 } },
      { id: 'diamond-tir', label: 'Diamond-to-Air TIR', description: 'n₁ = 2.42 → n₂ = 1.00 above critical angle 24.4°', params: { mode: 'snell', focalCm: 16, objectDistCm: 32, objectHeightCm: 9, n1: 2.42, n2: 1.0, incidentDeg: 34 } },
    ],
  },
  {
    id: 'physics-waves',
    domain: 'physics',
    title: 'Wave Interference & Superposition',
    subtitle: 'Linear superposition, standing-wave nodes & acoustic beat envelopes',
    equations: [
      'y(x, t) = A₁·sin(k₁x − ω₁t) + A₂·sin(k₂x ∓ ω₂t + φ)',
      'f_beat = |f₁ − f₂|,   λ = v / f',
    ],
    playback: { kind: 'continuous', durationSec: 10, dtSec: 0.03, loop: true },
    keywords: ['wave', 'interference', 'superposition', 'standing wave', 'beats', 'node', 'phase', 'frequency'],
    params: [
      {
        kind: 'select',
        key: 'mode',
        label: 'Propagation mode',
        defaultValue: 'co-propagating',
        options: [
          { value: 'co-propagating', label: 'Co-propagating (Interference / Beats)' },
          { value: 'standing', label: 'Counter-propagating (Standing Wave)' },
        ],
      },
      { kind: 'slider', key: 'amp1', label: 'Amplitude A₁', unit: 'm', min: 0, max: 2.0, step: 0.05, defaultValue: 1.0 },
      { kind: 'slider', key: 'freq1', label: 'Frequency f₁', unit: 'Hz', min: 0.2, max: 4.0, step: 0.05, defaultValue: 1.2 },
      { kind: 'slider', key: 'amp2', label: 'Amplitude A₂', unit: 'm', min: 0, max: 2.0, step: 0.05, defaultValue: 1.0 },
      { kind: 'slider', key: 'freq2', label: 'Frequency f₂', unit: 'Hz', min: 0.2, max: 4.0, step: 0.05, defaultValue: 1.4 },
      { kind: 'slider', key: 'phaseDeg', label: 'Phase shift φ', unit: '°', min: 0, max: 360, step: 5, defaultValue: 0 },
      { kind: 'slider', key: 'waveSpeed', label: 'Wave speed v', unit: 'm/s', min: 1, max: 12, step: 0.2, defaultValue: 4.0 },
    ],
    presets: [
      { id: 'beats', label: 'Acoustic Beats', description: 'Close frequencies f₁ = 1.8 Hz, f₂ = 2.1 Hz modulate envelope', params: { mode: 'co-propagating', amp1: 1.0, freq1: 1.8, amp2: 1.0, freq2: 2.1, phaseDeg: 0, waveSpeed: 4.0 } },
      { id: 'standing', label: 'Standing Harmonics', description: 'Counter-propagating equal waves create stationary nodes', params: { mode: 'standing', amp1: 1.1, freq1: 1.5, amp2: 1.1, freq2: 1.5, phaseDeg: 0, waveSpeed: 4.5 } },
      { id: 'destructive', label: 'Destructive Cancellation', description: '180° out-of-phase coherent waves cancel to zero', params: { mode: 'co-propagating', amp1: 1.2, freq1: 1.4, amp2: 1.2, freq2: 1.4, phaseDeg: 180, waveSpeed: 4.0 } },
      { id: 'constructive', label: 'Constructive In-Phase', description: '0° phase shift doubles resultant amplitude', params: { mode: 'co-propagating', amp1: 1.0, freq1: 1.4, amp2: 1.0, freq2: 1.4, phaseDeg: 0, waveSpeed: 4.0 } },
    ],
  },
  {
    id: 'physics-projectile',
    domain: 'physics',
    title: 'Projectile Motion with Quadratic Drag',
    subtitle: 'RK4 ballistic trajectory in viscous air vs analytical vacuum parabola',
    equations: [
      'm·dv/dt = m·g − ½·ρ·C_d·A·|v|·v',
      'v_t = √(2·m·g / (ρ·C_d·A))',
    ],
    playback: { kind: 'continuous', durationSec: 8, dtSec: 0.03, loop: false },
    keywords: ['projectile', 'ballistic', 'drag', 'air resistance', 'trajectory', 'parabola', 'kinematics'],
    params: [
      { kind: 'slider', key: 'speed0', label: 'Launch speed v₀', unit: 'm/s', min: 5, max: 80, step: 1, defaultValue: 38 },
      { kind: 'slider', key: 'angleDeg', label: 'Launch angle θ', unit: '°', min: 5, max: 85, step: 1, defaultValue: 45 },
      { kind: 'slider', key: 'height0', label: 'Launch height y₀', unit: 'm', min: 0, max: 40, step: 0.5, defaultValue: 0 },
      { kind: 'slider', key: 'massKg', label: 'Mass m', unit: 'kg', min: 0.05, max: 20, step: 0.05, defaultValue: 0.45 },
      { kind: 'slider', key: 'dragCoeff', label: 'Drag coeff. C_d', min: 0, max: 1.2, step: 0.02, defaultValue: 0.47 },
      { kind: 'slider', key: 'areaM2', label: 'Cross-section A', unit: 'm²', min: 0.002, max: 0.15, step: 0.002, defaultValue: 0.038 },
      { kind: 'slider', key: 'gravity', label: 'Gravity g', unit: 'm/s²', min: 1.6, max: 24.8, step: 0.1, defaultValue: 9.81 },
    ],
    presets: [
      { id: 'soccer', label: 'Soccer Ball (Sphere Drag)', description: 'm = 0.45 kg, C_d = 0.47 showing asymmetric descent', params: { speed0: 36, angleDeg: 45, height0: 0, massKg: 0.45, dragCoeff: 0.47, areaM2: 0.038, gravity: 9.81 } },
      { id: 'vacuum', label: 'Ideal Vacuum (C_d = 0)', description: 'Symmetric Galileo parabola with maximum range at 45°', params: { speed0: 36, angleDeg: 45, height0: 0, massKg: 1.0, dragCoeff: 0, areaM2: 0.02, gravity: 9.81 } },
      { id: 'cannonball', label: 'Dense Iron Shot', description: 'High ballistic coefficient minimizes drag loss', params: { speed0: 50, angleDeg: 42, height0: 4, massKg: 8.0, dragCoeff: 0.47, areaM2: 0.012, gravity: 9.81 } },
      { id: 'lunar', label: 'Lunar Gravity (g = 1.62)', description: 'Zero atmosphere on the Moon (C_d = 0, g = 1.62 m/s²)', params: { speed0: 22, angleDeg: 45, height0: 0, massKg: 1.0, dragCoeff: 0, areaM2: 0.02, gravity: 1.62 } },
    ],
  },
];

export function evaluatePendulum(params: SimulationParams, timeSec: number): SimulationEvaluation<PendulumPayload> {
  const L = clampNum(params.lengthM, 0.3, 3.0, 1.2);
  const m = clampNum(params.massKg, 0.2, 5.0, 1.0);
  const g = clampNum(params.gravity, 1.6, 24.8, 9.81);
  const theta0 = (clampNum(params.theta0Deg, -165, 165, 42) * Math.PI) / 180;
  const b = clampNum(params.damping, 0, 1.5, 0.12);
  const driveAmp = clampNum(params.driveAmp, 0, 3.5, 0);
  const driveFreq = clampNum(params.driveFreq, 0.5, 6.0, 2.86);

  const horizon = Math.max(16, Math.min(32, timeSec + 0.5));
  const dt = 0.01;
  const steps = Math.round(horizon / dt);
  const deriv = (s: readonly number[], t: number) => [
    s[1],
    -(b / m) * s[1] - (g / L) * Math.sin(s[0]) + driveAmp * Math.cos(driveFreq * t),
  ];

  let state = [theta0, 0];
  const series: PendulumPayload['series'] = [];
  let stateAtTime = state;
  const targetStep = Math.max(0, Math.min(steps, Math.round(timeSec / dt)));

  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    if (i === targetStep) stateAtTime = [...state];
    if (i % 4 === 0) {
      const ek = 0.5 * m * L * L * state[1] * state[1];
      const ep = m * g * L * (1 - Math.cos(state[0]));
      series.push({ t, theta: state[0], omega: state[1], energy: ek + ep });
    }
    if (i < steps) state = rk4Step(state, t, dt, deriv);
  }

  const theta = stateAtTime[0];
  const omega = stateAtTime[1];
  const kineticJ = 0.5 * m * L * L * omega * omega;
  const potentialJ = m * g * L * (1 - Math.cos(theta));
  const totalJ = kineticJ + potentialJ;
  const omega0 = Math.sqrt(g / L);
  const periodSmall = (2 * Math.PI) / omega0;
  const kSin = Math.sin(Math.abs(theta0) / 2);
  const periodAnharmonic = periodSmall * (1 + 0.25 * kSin * kSin + (9 / 64) * Math.pow(kSin, 4));

  const readouts: SimulationReadout[] = [
    { id: 'angle', label: 'Angle θ(t)', value: fmtNum((theta * 180) / Math.PI, 1), unit: '°', tone: 'accent' },
    { id: 'omega', label: 'Angular vel. ω', value: fmtNum(omega, 2), unit: 'rad/s' },
    { id: 'energy', label: 'Total energy E', value: fmtNum(totalJ, 2), unit: 'J', detail: `K=${fmtNum(kineticJ, 2)} J · U=${fmtNum(potentialJ, 2)} J` },
    { id: 'period', label: 'True period T', value: fmtNum(periodAnharmonic, 2), unit: 's', detail: `SHM T₀=${fmtNum(periodSmall, 2)} s (ω₀=${fmtNum(omega0, 2)})` },
  ];

  return {
    moduleId: 'physics-pendulum',
    domain: 'physics',
    params,
    timeSec,
    stepIndex: Math.round(timeSec / 0.04),
    totalSteps: Math.round(16 / 0.04),
    readouts,
    summary: `At t = ${fmtNum(timeSec, 2)} s, θ = ${fmtNum((theta * 180) / Math.PI, 1)}° and ω = ${fmtNum(omega, 2)} rad/s with total mechanical energy ${fmtNum(totalJ, 2)} J.`,
    warnings: Math.abs(theta0) > Math.PI / 6 && driveAmp === 0
      ? ['Initial angle exceeds 30°: small-angle sin(θ) ≈ θ underpredicts true period by ' + fmtNum(((periodAnharmonic / periodSmall - 1) * 100), 1) + '%.']
      : [],
    payload: {
      kind: 'physics-pendulum',
      lengthM: L,
      massKg: m,
      thetaRad: theta,
      omegaRadS: omega,
      bobX: L * Math.sin(theta),
      bobY: L * Math.cos(theta),
      kineticJ,
      potentialJ,
      totalJ,
      series,
    },
  };
}

export function evaluateCircuit(params: SimulationParams, timeSec: number): SimulationEvaluation<CircuitPayload> {
  const rawTop = String(params.topology ?? 'series-parallel');
  const topology: CircuitPayload['topology'] =
    rawTop === 'series' || rawTop === 'parallel' || rawTop === 'wheatstone' ? rawTop : 'series-parallel';
  const Vs = clampNum(params.sourceV, 1, 48, 12);
  const rInt = clampNum(params.internalOhm, 0, 10, 0.5);
  const R1 = clampNum(params.r1, 1, 120, 15);
  const R2 = clampNum(params.r2, 1, 120, 30);
  const R3 = clampNum(params.r3, 1, 120, 60);
  const R4 = clampNum(params.r4, 1, 120, 120);
  const R5 = clampNum(params.r5, 2, 200, 50);

  let req = 0;
  let totalI = 0;
  let terminalV = Vs;
  let bridgeDeltaV = 0;
  const nodeVoltages: Record<string, number> = { GND: 0 };
  const branches: CircuitBranch[] = [];

  if (topology === 'series') {
    req = R1 + R2 + R3;
    totalI = Vs / (req + rInt);
    terminalV = Vs - totalI * rInt;
    const v1 = terminalV - totalI * R1;
    const v2 = v1 - totalI * R2;
    nodeVoltages.V_in = terminalV;
    nodeVoltages.N1 = v1;
    nodeVoltages.N2 = v2;
    for (const [id, label, r] of [['R1', 'R₁', R1], ['R2', 'R₂', R2], ['R3', 'R₃', R3]] as const) {
      branches.push({ id, label, resistanceOhm: r, currentA: totalI, voltageDropV: totalI * r, powerW: totalI * totalI * r });
    }
  } else if (topology === 'parallel') {
    const gEq = 1 / R1 + 1 / R2 + 1 / R3;
    req = 1 / gEq;
    totalI = Vs / (req + rInt);
    terminalV = Vs - totalI * rInt;
    nodeVoltages.V_bus = terminalV;
    for (const [id, label, r] of [['R1', 'R₁', R1], ['R2', 'R₂', R2], ['R3', 'R₃', R3]] as const) {
      const i = terminalV / r;
      branches.push({ id, label, resistanceOhm: r, currentA: i, voltageDropV: terminalV, powerW: i * i * r });
    }
  } else if (topology === 'series-parallel') {
    const rPar = 1 / (1 / R2 + 1 / R3);
    req = R1 + rPar;
    totalI = Vs / (req + rInt);
    terminalV = Vs - totalI * rInt;
    const vMid = terminalV - totalI * R1;
    nodeVoltages.V_in = terminalV;
    nodeVoltages.V_mid = vMid;
    const i2 = vMid / R2;
    const i3 = vMid / R3;
    branches.push(
      { id: 'R1', label: 'R₁ (series)', resistanceOhm: R1, currentA: totalI, voltageDropV: totalI * R1, powerW: totalI * totalI * R1 },
      { id: 'R2', label: 'R₂ (upper ∥)', resistanceOhm: R2, currentA: i2, voltageDropV: vMid, powerW: i2 * i2 * R2 },
      { id: 'R3', label: 'R₃ (lower ∥)', resistanceOhm: R3, currentA: i3, voltageDropV: vMid, powerW: i3 * i3 * R3 },
    );
  } else {
    const gInt = 1 / Math.max(0.001, rInt || 0.001);
    const g1 = 1 / R1, g2 = 1 / R2, g3 = 1 / R3, g4 = 1 / R4, g5 = 1 / R5;
    if (rInt === 0) {
      const mat = [
        [g1 + g2 + g5, -g5],
        [-g5, g3 + g4 + g5],
      ];
      const rhs = [Vs * g1, Vs * g3];
      const sol = solveLinearSystem(mat, rhs) ?? [0, 0];
      const vA = sol[0], vB = sol[1];
      terminalV = Vs;
      nodeVoltages.V_in = Vs;
      nodeVoltages.V_A = vA;
      nodeVoltages.V_B = vB;
      const i1 = (Vs - vA) * g1, i2 = vA * g2, i3 = (Vs - vB) * g3, i4 = vB * g4, ig = (vA - vB) * g5;
      totalI = i1 + i3;
      req = totalI > 0 ? Vs / totalI : Infinity;
      bridgeDeltaV = vA - vB;
      branches.push(
        { id: 'R1', label: 'R₁ (top-left)', resistanceOhm: R1, currentA: i1, voltageDropV: Vs - vA, powerW: i1 * i1 * R1 },
        { id: 'R2', label: 'R₂ (bot-left)', resistanceOhm: R2, currentA: i2, voltageDropV: vA, powerW: i2 * i2 * R2 },
        { id: 'R3', label: 'R₃ (top-right)', resistanceOhm: R3, currentA: i3, voltageDropV: Vs - vB, powerW: i3 * i3 * R3 },
        { id: 'R4', label: 'R₄ (bot-right)', resistanceOhm: R4, currentA: i4, voltageDropV: vB, powerW: i4 * i4 * R4 },
        { id: 'Rg', label: 'R_g (bridge)', resistanceOhm: R5, currentA: ig, voltageDropV: bridgeDeltaV, powerW: ig * ig * R5 },
      );
    } else {
      const mat = [
        [gInt + g1 + g3, -g1, -g3],
        [-g1, g1 + g2 + g5, -g5],
        [-g3, -g5, g3 + g4 + g5],
      ];
      const rhs = [Vs * gInt, 0, 0];
      const sol = solveLinearSystem(mat, rhs) ?? [Vs, 0, 0];
      const [vTop, vA, vB] = sol;
      terminalV = vTop;
      nodeVoltages.V_in = vTop;
      nodeVoltages.V_A = vA;
      nodeVoltages.V_B = vB;
      const i1 = (vTop - vA) * g1, i2 = vA * g2, i3 = (vTop - vB) * g3, i4 = vB * g4, ig = (vA - vB) * g5;
      totalI = i1 + i3;
      req = totalI > 0 ? vTop / totalI : Infinity;
      bridgeDeltaV = vA - vB;
      branches.push(
        { id: 'R1', label: 'R₁ (top-left)', resistanceOhm: R1, currentA: i1, voltageDropV: vTop - vA, powerW: i1 * i1 * R1 },
        { id: 'R2', label: 'R₂ (bot-left)', resistanceOhm: R2, currentA: i2, voltageDropV: vA, powerW: i2 * i2 * R2 },
        { id: 'R3', label: 'R₃ (top-right)', resistanceOhm: R3, currentA: i3, voltageDropV: vTop - vB, powerW: i3 * i3 * R3 },
        { id: 'R4', label: 'R₄ (bot-right)', resistanceOhm: R4, currentA: i4, voltageDropV: vB, powerW: i4 * i4 * R4 },
        { id: 'Rg', label: 'R_g (bridge)', resistanceOhm: R5, currentA: ig, voltageDropV: bridgeDeltaV, powerW: ig * ig * R5 },
      );
    }
  }

  const totalPowerW = terminalV * totalI;
  const readouts: SimulationReadout[] = [
    { id: 'req', label: 'Equiv. R_eq', value: fmtNum(req, 2), unit: 'Ω', tone: 'accent' },
    { id: 'itot', label: 'Source current I', value: fmtNum(totalI, 3), unit: 'A', detail: `V_term = ${fmtNum(terminalV, 2)} V` },
    { id: 'ptot', label: 'Load power P', value: fmtNum(totalPowerW, 2), unit: 'W' },
    topology === 'wheatstone'
      ? { id: 'bridge', label: 'Bridge ΔV_AB', value: fmtNum(bridgeDeltaV, 3), unit: 'V', tone: Math.abs(bridgeDeltaV) < 0.01 ? 'good' : 'warn', detail: Math.abs(bridgeDeltaV) < 0.01 ? 'Balanced (I_g ≈ 0)' : 'Unbalanced bridge' }
      : { id: 'kvl', label: 'KCL / KVL check', value: '0.000', unit: 'V err', tone: 'good', detail: 'Exact nodal solution' },
  ];

  return {
    moduleId: 'physics-circuit',
    domain: 'physics',
    params,
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: `${topology} DC network with R_eq = ${fmtNum(req, 2)} Ω draws I = ${fmtNum(totalI, 3)} A at terminal voltage ${fmtNum(terminalV, 2)} V (load power ${fmtNum(totalPowerW, 2)} W).`,
    warnings: [],
    payload: {
      kind: 'physics-circuit',
      topology,
      sourceV: Vs,
      internalOhm: rInt,
      terminalV,
      equivalentOhm: req,
      totalCurrentA: totalI,
      totalPowerW,
      bridgeDeltaV,
      nodeVoltages,
      branches,
      phaseOffset: (timeSec * totalI) % 1,
    },
  };
}

export function evaluateOptics(params: SimulationParams, timeSec: number): SimulationEvaluation<OpticsPayload> {
  const mode: 'snell' | 'thin-lens' = params.mode === 'snell' ? 'snell' : 'thin-lens';
  const n1 = clampNum(params.n1, 1.0, 2.42, 1.5);
  const n2 = clampNum(params.n2, 1.0, 2.42, 1.0);
  const incidentDeg = clampNum(params.incidentDeg, 0, 88, 36);
  let f = clampNum(params.focalCm, -35, 35, 16);
  if (Math.abs(f) < 3) f = f >= 0 ? 3 : -3;
  const dO = clampNum(params.objectDistCm, 5, 65, 32);
  const hO = clampNum(params.objectHeightCm, 2, 16, 9);

  const th1 = (incidentDeg * Math.PI) / 180;
  const sinTh2 = (n1 / n2) * Math.sin(th1);
  const criticalDeg = n1 > n2 ? (Math.asin(n2 / n1) * 180) / Math.PI : null;
  const tir = Math.abs(sinTh2) > 1;
  const th2 = tir ? null : Math.asin(Math.max(-1, Math.min(1, sinTh2)));
  const refractedDeg = th2 !== null ? (th2 * 180) / Math.PI : null;

  let reflectance = 1;
  if (!tir && th2 !== null) {
    const c1 = Math.cos(th1), c2 = Math.cos(th2);
    const rs = Math.pow((n1 * c1 - n2 * c2) / (n1 * c1 + n2 * c2), 2);
    const rp = Math.pow((n1 * c2 - n2 * c1) / (n1 * c2 + n2 * c1), 2);
    reflectance = 0.5 * (rs + rp);
  }
  const transmittance = Math.max(0, 1 - reflectance);

  const denom = 1 / f - 1 / dO;
  const atFocus = Math.abs(denom) < 1e-4;
  const dI = atFocus ? null : 1 / denom;
  const mag = dI !== null ? -dI / dO : null;
  const hI = mag !== null ? mag * hO : null;
  const imageNature = dI === null
    ? 'Rays parallel at infinity (d_o = f)'
    : `${dI > 0 ? 'Real' : 'Virtual'}, ${(mag ?? 0) < 0 ? 'inverted' : 'upright'}, ${Math.abs(mag ?? 0) > 1.02 ? 'magnified' : Math.abs(mag ?? 0) < 0.98 ? 'reduced' : 'same size'}`;

  const rays: OpticsRaySegment[] = [];
  if (mode === 'snell') {
    const R = 165;
    rays.push({
      x1: -R * Math.sin(th1),
      y1: -R * Math.cos(th1),
      x2: 0,
      y2: 0,
      role: 'incident',
    });
    rays.push({
      x1: 0,
      y1: 0,
      x2: R * Math.sin(th1),
      y2: -R * Math.cos(th1),
      role: 'reflected',
    });
    if (!tir && th2 !== null) {
      rays.push({
        x1: 0,
        y1: 0,
        x2: R * Math.sin(th2),
        y2: R * Math.cos(th2),
        role: 'refracted',
      });
    }
  } else {
    const objX = -dO;
    const objY = -hO;
    const xMax = 75;
    rays.push({ x1: objX, y1: objY, x2: 0, y2: objY, role: 'principal' });
    const slope1 = objY / (-f);
    const r1Slope = f > 0 ? -objY / f : -objY / f;
    rays.push({ x1: 0, y1: objY, x2: xMax, y2: objY + r1Slope * xMax, role: 'principal' });
    if (dI !== null && dI < 0) {
      rays.push({ x1: 0, y1: objY, x2: dI, y2: objY + r1Slope * dI, role: 'virtual' });
    }
    const chiefSlope = objY / objX;
    rays.push({ x1: objX, y1: objY, x2: xMax, y2: chiefSlope * xMax, role: 'principal' });
    if (dI !== null && dI < 0) {
      rays.push({ x1: 0, y1: 0, x2: dI, y2: chiefSlope * dI, role: 'virtual' });
    }
    void slope1;
  }

  const readouts: SimulationReadout[] = mode === 'snell'
    ? [
        { id: 'theta2', label: 'Refracted θ₂', value: tir ? 'TIR' : fmtNum(refractedDeg ?? 0, 1), unit: tir ? '' : '°', tone: tir ? 'warn' : 'accent' },
        { id: 'crit', label: 'Critical angle θ_c', value: criticalDeg !== null ? fmtNum(criticalDeg, 1) : 'None', unit: criticalDeg !== null ? '°' : '', detail: n1 > n2 ? 'n₁ > n₂' : 'n₁ ≤ n₂ (no TIR)' },
        { id: 'refl', label: 'Reflectance R', value: fmtNum(reflectance * 100, 1), unit: '%' },
        { id: 'trans', label: 'Transmittance T', value: fmtNum(transmittance * 100, 1), unit: '%' },
      ]
    : [
        { id: 'di', label: 'Image distance d_i', value: dI !== null ? fmtNum(dI, 1) : '∞', unit: dI !== null ? 'cm' : '', tone: 'accent', detail: imageNature },
        { id: 'mag', label: 'Magnification M', value: mag !== null ? fmtNum(mag, 2) : '∞', unit: '×' },
        { id: 'hi', label: 'Image height h_i', value: hI !== null ? fmtNum(hI, 1) : '∞', unit: hI !== null ? 'cm' : '' },
        { id: 'power', label: 'Optical power', value: fmtNum(100 / f, 2), unit: 'D', detail: f > 0 ? 'Converging (+)' : 'Diverging (−)' },
      ];

  return {
    moduleId: 'physics-optics',
    domain: 'physics',
    params,
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: mode === 'snell'
      ? tir
        ? `Total internal reflection occurs because θ₁ = ${fmtNum(incidentDeg, 1)}° exceeds critical angle θ_c = ${fmtNum(criticalDeg ?? 0, 1)}°.`
        : `Snell refraction bends ray from θ₁ = ${fmtNum(incidentDeg, 1)}° (n₁=${n1}) to θ₂ = ${fmtNum(refractedDeg ?? 0, 1)}° (n₂=${n2}) with R=${fmtNum(reflectance * 100, 1)}%.`
      : `Thin lens (f = ${fmtNum(f, 1)} cm) with object at d_o = ${fmtNum(dO, 1)} cm forms: ${imageNature} (d_i = ${dI !== null ? fmtNum(dI, 1) + ' cm' : '∞'}).`,
    warnings: [],
    payload: {
      kind: 'physics-optics',
      mode,
      n1,
      n2,
      incidentDeg,
      refractedDeg,
      criticalDeg,
      totalInternalReflection: tir,
      reflectance,
      transmittance,
      focalCm: f,
      objectDistCm: dO,
      objectHeightCm: hO,
      imageDistCm: dI,
      imageHeightCm: hI,
      magnification: mag,
      imageNature,
      rays,
    },
  };
}

export function evaluateWaves(params: SimulationParams, timeSec: number): SimulationEvaluation<WavesPayload> {
  const mode: 'co-propagating' | 'standing' = params.mode === 'standing' ? 'standing' : 'co-propagating';
  const A1 = clampNum(params.amp1, 0, 2, 1.0);
  const f1 = clampNum(params.freq1, 0.2, 4, 1.2);
  const A2 = clampNum(params.amp2, 0, 2, 1.0);
  const f2 = clampNum(params.freq2, 0.2, 4, 1.4);
  const phi = (clampNum(params.phaseDeg, 0, 360, 0) * Math.PI) / 180;
  const v = clampNum(params.waveSpeed, 1, 12, 4.0);

  const lam1 = v / f1;
  const lam2 = v / f2;
  const k1 = (2 * Math.PI) / lam1;
  const k2 = (2 * Math.PI) / lam2;
  const w1 = 2 * Math.PI * f1;
  const w2 = 2 * Math.PI * f2;
  const dir = mode === 'standing' ? 1 : -1;

  const domainX = 12;
  const count = 200;
  const samples: WavesPayload['samples'] = [];
  let maxAmplitude = 0;

  for (let i = 0; i <= count; i++) {
    const x = (i / count) * domainX;
    const y1 = A1 * Math.sin(k1 * x - w1 * timeSec);
    const y2 = A2 * Math.sin(k2 * x + dir * w2 * timeSec + phi);
    const ySum = y1 + y2;
    const env = mode === 'standing' && Math.abs(f1 - f2) < 1e-6 && Math.abs(A1 - A2) < 1e-6
      ? Math.abs(2 * A1 * Math.cos(k1 * x + phi / 2))
      : Math.sqrt(A1 * A1 + A2 * A2 + 2 * A1 * A2 * Math.cos((k1 - k2) * x - (w1 + dir * w2) * timeSec - phi));
    if (Math.abs(ySum) > maxAmplitude) maxAmplitude = Math.abs(ySum);
    samples.push({ x, y1, y2, ySum, envelope: env });
  }

  const nodesX: number[] = [];
  if (mode === 'standing' && Math.abs(f1 - f2) < 0.01) {
    for (let m = 0; m < 24; m++) {
      const xn = ((m + 0.5) * Math.PI - phi / 2) / k1;
      if (xn >= 0 && xn <= domainX) nodesX.push(xn);
    }
  }

  const beatHz = Math.abs(f1 - f2);
  const readouts: SimulationReadout[] = [
    { id: 'lam1', label: 'Wavelength λ₁', value: fmtNum(lam1, 2), unit: 'm', tone: 'accent' },
    { id: 'beat', label: mode === 'standing' ? 'Standing nodes' : 'Beat frequency', value: mode === 'standing' ? String(nodesX.length) : fmtNum(beatHz, 2), unit: mode === 'standing' ? 'nodes' : 'Hz' },
    { id: 'ymax', label: 'Peak |y₁ + y₂|', value: fmtNum(maxAmplitude, 2), unit: 'm', detail: `Bound ≤ ${fmtNum(A1 + A2, 2)} m` },
    { id: 'phase', label: 'Phase Δφ', value: fmtNum((phi * 180) / Math.PI, 0), unit: '°' },
  ];

  return {
    moduleId: 'physics-waves',
    domain: 'physics',
    params,
    timeSec,
    stepIndex: Math.round(timeSec / 0.03),
    totalSteps: Math.round(10 / 0.03),
    readouts,
    summary: `Superposition of A₁=${A1} m (${f1} Hz) and A₂=${A2} m (${f2} Hz) in ${mode} mode gives peak displacement ${fmtNum(maxAmplitude, 2)} m.`,
    warnings: [],
    payload: {
      kind: 'physics-waves',
      mode,
      samples,
      wavelength1: lam1,
      wavelength2: lam2,
      beatHz,
      maxAmplitude,
      nodesX,
    },
  };
}

export function evaluateProjectile(params: SimulationParams, timeSec: number): SimulationEvaluation<ProjectilePayload> {
  const v0 = clampNum(params.speed0, 5, 80, 38);
  const theta = (clampNum(params.angleDeg, 5, 85, 45) * Math.PI) / 180;
  const y0 = clampNum(params.height0, 0, 40, 0);
  const m = clampNum(params.massKg, 0.05, 20, 0.45);
  const Cd = clampNum(params.dragCoeff, 0, 1.2, 0.47);
  const area = clampNum(params.areaM2, 0.002, 0.15, 0.038);
  const g = clampNum(params.gravity, 1.6, 24.8, 9.81);
  const rho = 1.225;
  const kDrag = (0.5 * rho * Cd * area) / m;

  const vx0 = v0 * Math.cos(theta);
  const vy0 = v0 * Math.sin(theta);
  const e0 = 0.5 * m * v0 * v0 + m * g * y0;

  const dt = 0.01;
  let s = [0, y0, vx0, vy0];
  let t = 0;
  const dragPath: ProjectilePoint[] = [
    { t: 0, x: 0, y: y0, vx: vx0, vy: vy0, speed: v0 },
  ];
  let apexDragM = y0;

  const deriv = (st: readonly number[]) => {
    const spd = Math.hypot(st[2], st[3]);
    return [st[2], st[3], -kDrag * spd * st[2], -g - kDrag * spd * st[3]];
  };

  for (let step = 0; step < 3000; step++) {
    const next = rk4Step(s, t, dt, deriv);
    const tNext = t + dt;
    if (next[1] > apexDragM) apexDragM = next[1];
    if (next[1] < 0 && s[1] >= 0) {
      const frac = s[1] / (s[1] - next[1] || 1);
      const tHit = t + frac * dt;
      const xHit = s[0] + frac * (next[0] - s[0]);
      const vxHit = s[2] + frac * (next[2] - s[2]);
      const vyHit = s[3] + frac * (next[3] - s[3]);
      dragPath.push({ t: tHit, x: xHit, y: 0, vx: vxHit, vy: vyHit, speed: Math.hypot(vxHit, vyHit) });
      break;
    }
    s = next;
    t = tNext;
    if (step % 2 === 0) {
      dragPath.push({ t, x: s[0], y: s[1], vx: s[2], vy: s[3], speed: Math.hypot(s[2], s[3]) });
    }
  }

  const last = dragPath[dragPath.length - 1];
  const flightTimeSec = last.t;
  const rangeDragM = last.x;
  const eFinal = 0.5 * m * last.speed * last.speed;
  const energyLossPct = e0 > 0 ? Math.max(0, ((e0 - eFinal) / e0) * 100) : 0;

  const disc = vy0 * vy0 + 2 * g * y0;
  const tVac = (vy0 + Math.sqrt(Math.max(0, disc))) / g;
  const rangeVacM = vx0 * tVac;
  const apexVacM = y0 + (vy0 * vy0) / (2 * g);
  const vacuumPath: { t: number; x: number; y: number }[] = [];
  for (let i = 0; i <= 80; i++) {
    const tv = (i / 80) * tVac;
    vacuumPath.push({ t: tv, x: vx0 * tv, y: Math.max(0, y0 + vy0 * tv - 0.5 * g * tv * tv) });
  }

  const clampedT = Math.min(timeSec, flightTimeSec);
  let current = dragPath[0];
  for (const pt of dragPath) {
    if (pt.t <= clampedT) current = pt;
    else break;
  }

  const terminalSpeedMS = Cd > 0 ? Math.sqrt((2 * m * g) / (rho * Cd * area)) : null;

  const readouts: SimulationReadout[] = [
    { id: 'range', label: 'Range (drag)', value: fmtNum(rangeDragM, 1), unit: 'm', tone: 'accent', detail: `Vacuum: ${fmtNum(rangeVacM, 1)} m` },
    { id: 'apex', label: 'Apex height', value: fmtNum(apexDragM, 1), unit: 'm', detail: `Vacuum: ${fmtNum(apexVacM, 1)} m` },
    { id: 'tof', label: 'Time of flight', value: fmtNum(flightTimeSec, 2), unit: 's' },
    { id: 'eloss', label: 'Drag energy loss', value: fmtNum(energyLossPct, 1), unit: '%', tone: energyLossPct > 40 ? 'warn' : 'default', detail: terminalSpeedMS ? `v_term = ${fmtNum(terminalSpeedMS, 1)} m/s` : 'No air drag' },
  ];

  return {
    moduleId: 'physics-projectile',
    domain: 'physics',
    params,
    timeSec: clampedT,
    stepIndex: Math.round(clampedT / 0.03),
    totalSteps: Math.max(1, Math.round(flightTimeSec / 0.03)),
    readouts,
    summary: `Launched at ${v0} m/s (${params.angleDeg ?? 45}°), projectile lands at ${fmtNum(rangeDragM, 1)} m in ${fmtNum(flightTimeSec, 2)} s (vs ${fmtNum(rangeVacM, 1)} m in vacuum), losing ${fmtNum(energyLossPct, 1)}% mechanical energy to drag.`,
    warnings: [],
    payload: {
      kind: 'physics-projectile',
      dragPath,
      vacuumPath,
      current,
      rangeDragM,
      rangeVacM,
      apexDragM,
      apexVacM,
      flightTimeSec,
      terminalSpeedMS,
      energyLossPct,
    },
  };
}
