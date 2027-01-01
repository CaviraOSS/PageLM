import {
  clampNum,
  evaluateMathAst,
  fmtNum,
  numericalDerivative,
  numericalSecondDerivative,
  parseMathExpression,
  riemannSum,
  simpsonIntegral,
  type RiemannBar,
  type RiemannMethod,
} from './math-ast.ts';
import type {
  SimulationEvaluation,
  SimulationModuleMeta,
  SimulationParams,
  SimulationReadout,
} from './types.ts';

export type FunctionSeries = {
  id: 'f' | 'g' | 'h';
  label: string;
  expression: string;
  valid: boolean;
  error?: string;
  color: string;
  points: { x: number; y: number | null }[];
};

export type MathPlotterPayload = {
  kind: 'math-plotter';
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  traceX: number;
  traceY: number | null;
  deriv1: number | null;
  deriv2: number | null;
  tangentSegment: { x1: number; y1: number; x2: number; y2: number } | null;
  intA: number;
  intB: number;
  simpsonArea: number | null;
  riemannArea: number | null;
  riemannMethod: RiemannMethod;
  riemannBars: RiemannBar[];
  shadedPolygon: { x: number; y: number }[];
  roots: number[];
  intersectionsFG: { x: number; y: number }[];
  series: FunctionSeries[];
};

export type MathVectorsPayload = {
  kind: 'math-vectors';
  u: { x: number; y: number; mag: number; angleDeg: number };
  v: { x: number; y: number; mag: number; angleDeg: number };
  sum: { x: number; y: number; mag: number };
  diff: { x: number; y: number; mag: number };
  dot: number;
  cross2D: number;
  betweenDeg: number;
  projUOnV: { x: number; y: number; scalar: number };
  bound: number;
};

export type Point2D = { x: number; y: number };

export type MathGeometryPayload = {
  kind: 'math-geometry';
  A: Point2D;
  B: Point2D;
  C: Point2D;
  sides: { a: number; b: number; c: number };
  anglesDeg: { A: number; B: number; C: number };
  area: number;
  perimeter: number;
  classification: string;
  centroid: Point2D;
  circumcenter: Point2D | null;
  circumradius: number | null;
  incenter: Point2D;
  inradius: number;
  orthocenter: Point2D | null;
};

export const MATHEMATICS_MODULES: SimulationModuleMeta[] = [
  {
    id: 'math-plotter',
    domain: 'mathematics',
    title: 'Graph Studio (Functions, Calculus & Integrals)',
    subtitle: 'AST multi-function plotter with pan/zoom/trace, tangent f′(x), Riemann sums & Simpson integration',
    equations: [
      'Tangent at x₀:  L(x) = f(x₀) + f′(x₀)·(x − x₀)',
      '∫_a^b f(x) dx  via Composite Simpson 1/3 & Riemann Partitions',
    ],
    playback: { kind: 'interactive' },
    keywords: ['graph', 'plot', 'function', 'calculus', 'derivative', 'tangent', 'integral', 'riemann', 'simpson', 'math', 'ast'],
    params: [
      { kind: 'expression', key: 'fnF', label: 'Primary function f(x)', placeholder: 'sin(x) + 0.25*x', defaultValue: 'sin(x) + 0.25*cos(2*x)' },
      { kind: 'expression', key: 'fnG', label: 'Secondary function g(x)', placeholder: '0.35*x', defaultValue: '0.3*x' },
      { kind: 'expression', key: 'fnH', label: 'Tertiary function h(x) (optional)', placeholder: 'e.g. x^2 / 6 - 1', defaultValue: '' },
      { kind: 'slider', key: 'xCenter', label: 'Viewport center x_c', min: -12, max: 12, step: 0.25, defaultValue: 0 },
      { kind: 'slider', key: 'yCenter', label: 'Viewport center y_c', min: -12, max: 12, step: 0.25, defaultValue: 0 },
      { kind: 'slider', key: 'span', label: 'Zoom span (width)', min: 2, max: 32, step: 0.5, defaultValue: 12 },
      { kind: 'slider', key: 'traceX', label: 'Trace & tangent x₀', min: -12, max: 12, step: 0.05, defaultValue: 1.05 },
      { kind: 'slider', key: 'intA', label: 'Integral lower bound a', min: -10, max: 10, step: 0.1, defaultValue: 0 },
      { kind: 'slider', key: 'intB', label: 'Integral upper bound b', min: -10, max: 10, step: 0.1, defaultValue: 3.14 },
      {
        kind: 'select',
        key: 'riemannMethod',
        label: 'Riemann partition rule',
        defaultValue: 'midpoint',
        options: [
          { value: 'midpoint', label: 'Midpoint rule' },
          { value: 'left', label: 'Left-endpoint rule' },
          { value: 'right', label: 'Right-endpoint rule' },
          { value: 'trapezoid', label: 'Trapezoidal rule' },
        ],
      },
      { kind: 'slider', key: 'riemannN', label: 'Riemann subintervals N', min: 2, max: 60, step: 1, defaultValue: 16 },
    ],
    presets: [
      { id: 'fourier-wave', label: 'Harmonic & Linear Intersection', description: 'f(x) = sin(x) + 0.25cos(2x) vs g(x) = 0.3x with ∫₀^π f(x)dx', params: { fnF: 'sin(x) + 0.25*cos(2*x)', fnG: '0.3*x', fnH: '', xCenter: 0, yCenter: 0, span: 12, traceX: 1.05, intA: 0, intB: 3.14, riemannMethod: 'midpoint', riemannN: 16 } },
      { id: 'gaussian', label: 'Gaussian Bell Curve', description: 'Normal density exp(-x^2) integrated over [-1.5, 1.5]', params: { fnF: 'exp(-x^2)', fnG: '1 - x^2', fnH: '', xCenter: 0, yCenter: 0.4, span: 7, traceX: 0.7, intA: -1.5, intB: 1.5, riemannMethod: 'midpoint', riemannN: 20 } },
      { id: 'polynomial', label: 'Cubic Inflection & Extrema', description: 'f(x) = 0.25*x^3 - 1.5*x + 0.4 with derivative g(x) = 0.75*x^2 - 1.5', params: { fnF: '0.25*x^3 - 1.5*x + 0.4', fnG: '0.75*x^2 - 1.5', fnH: '', xCenter: 0, yCenter: 0, span: 10, traceX: -1.41, intA: -2, intB: 2, riemannMethod: 'trapezoid', riemannN: 16 } },
      { id: 'damped-sinc', label: 'Sinc Diffraction Envelope', description: 'f(x) = 3*sinc(2*x) with side-lobe cancellation', params: { fnF: '3*sinc(2*x)', fnG: '', fnH: '', xCenter: 0, yCenter: 0.8, span: 14, traceX: 0.8, intA: 0, intB: 3.14, riemannMethod: 'midpoint', riemannN: 24 } },
    ],
  },
  {
    id: 'math-vectors',
    domain: 'mathematics',
    title: '2D Vector Algebra, Dot Product & Projection',
    subtitle: 'Parallelogram addition u + v, dot product u·v, signed area det(u,v) & orthogonal projection',
    equations: [
      'u · v = |u|·|v|·cos(θ) = u_x·v_x + u_y·v_y',
      'proj_v(u) = ((u · v) / |v|²) · v,   Area = |u_x·v_y − u_y·v_x|',
    ],
    playback: { kind: 'interactive' },
    keywords: ['vector', 'dot product', 'projection', 'linear algebra', 'cross product', 'magnitude', 'orthogonal'],
    params: [
      { kind: 'slider', key: 'ux', label: 'Vector u_x', min: -8, max: 8, step: 0.25, defaultValue: 4.5 },
      { kind: 'slider', key: 'uy', label: 'Vector u_y', min: -8, max: 8, step: 0.25, defaultValue: 3.0 },
      { kind: 'slider', key: 'vx', label: 'Vector v_x', min: -8, max: 8, step: 0.25, defaultValue: 5.0 },
      { kind: 'slider', key: 'vy', label: 'Vector v_y', min: -8, max: 8, step: 0.25, defaultValue: -1.5 },
    ],
    presets: [
      { id: 'acute', label: 'Acute Parallelogram', description: 'Positive dot product and acute projection onto v', params: { ux: 4.5, uy: 3.0, vx: 5.0, vy: -1.5 } },
      { id: 'orthogonal', label: 'Orthogonal Basis (u ⊥ v)', description: 'u · v = 0 and θ = 90.0° with zero projection', params: { ux: 3.0, uy: 4.0, vx: 4.0, vy: -3.0 } },
      { id: 'obtuse', label: 'Obtuse Antipropagation', description: 'u · v < 0 flips orthogonal projection opposite to v', params: { ux: -3.5, uy: 3.5, vx: 5.0, vy: 1.0 } },
      { id: 'collinear', label: 'Collinear Parallel', description: 'det(u, v) = 0 collapses parallelogram area to zero', params: { ux: 2.5, uy: 1.5, vx: 5.0, vy: 3.0 } },
    ],
  },
  {
    id: 'math-geometry',
    domain: 'mathematics',
    title: 'Euclidean Geometry & Triangle Centers',
    subtitle: 'Interactive Heron area, Law of Cosines, Circumcircle, Incircle & Euler line (O–G–H)',
    equations: [
      'c² = a² + b² − 2ab·cos(C),   a/sin(A) = b/sin(B) = c/sin(C) = 2R',
      'Area = √(s(s−a)(s−b)(s−c)) = r · s,   Euler line: O, G, H collinear',
    ],
    playback: { kind: 'interactive' },
    keywords: ['geometry', 'euclidean', 'triangle', 'circumcircle', 'incircle', 'euler line', 'centroid', 'orthocenter', 'trigonometry'],
    params: [
      { kind: 'slider', key: 'baseB', label: 'Base length c (A→B)', min: 3, max: 12, step: 0.05, defaultValue: 8 },
      { kind: 'slider', key: 'cx', label: 'Apex C_x coordinate', min: -3, max: 13, step: 0.05, defaultValue: 3.2 },
      { kind: 'slider', key: 'cy', label: 'Apex C_y height', min: 1.0, max: 10, step: 0.01, defaultValue: 6.2 },
    ],
    presets: [
      { id: 'acute-euler', label: 'Acute Scalene (Euler Line)', description: 'Distinct O, G, I, H centers inside acute triangle', params: { baseB: 8.5, cx: 3.1, cy: 6.4 } },
      { id: 'right-345', label: '3–4–5 Pythagorean Right', description: '∠A = 90°: orthocenter H = A, circumcenter O at hypotenuse midpoint', params: { baseB: 4.0, cx: 0.0, cy: 3.0 } },
      { id: 'equilateral', label: 'Equilateral Symmetry', description: 'All sides equal (60°): O = G = I = H coincide at one point', params: { baseB: 8.0, cx: 4.0, cy: 6.93 } },
      { id: 'obtuse', label: 'Obtuse Triangle', description: 'Circumcenter O and orthocenter H move outside triangle boundary', params: { baseB: 7.5, cx: -1.6, cy: 4.8 } },
    ],
  },
];

export function evaluateMathPlotter(params: SimulationParams, timeSec: number): SimulationEvaluation<MathPlotterPayload> {
  const xCenter = clampNum(params.xCenter, -20, 20, 0);
  const yCenter = clampNum(params.yCenter, -20, 20, 0);
  const span = clampNum(params.span, 2, 32, 12);
  const halfX = span / 2;
  const halfY = (span * 0.58) / 2;
  const xMin = xCenter - halfX;
  const xMax = xCenter + halfX;
  const yMin = yCenter - halfY;
  const yMax = yCenter + halfY;

  const traceX = clampNum(params.traceX, -20, 20, 1.05);
  const intA = clampNum(params.intA, -20, 20, 0);
  const intB = clampNum(params.intB, -20, 20, 3.14);
  const rawMethod = String(params.riemannMethod ?? 'midpoint');
  const riemannMethod: RiemannMethod =
    rawMethod === 'left' || rawMethod === 'right' || rawMethod === 'trapezoid' ? rawMethod : 'midpoint';
  const riemannN = Math.round(clampNum(params.riemannN, 2, 60, 16));

  const defs: { id: 'f' | 'g' | 'h'; label: string; raw: string; color: string }[] = [
    { id: 'f', label: 'f(x)', raw: String(params.fnF ?? 'sin(x)'), color: '#c5b3ef' },
    { id: 'g', label: 'g(x)', raw: String(params.fnG ?? ''), color: '#7dd3c8' },
    { id: 'h', label: 'h(x)', raw: String(params.fnH ?? ''), color: '#e3ad87' },
  ];

  const samples = 280;
  const warnings: string[] = [];
  const evaluators: Record<string, ((x: number) => number) | null> = { f: null, g: null, h: null };
  const series: FunctionSeries[] = [];

  for (const def of defs) {
    if (!def.raw.trim()) {
      series.push({ id: def.id, label: def.label, expression: '', valid: true, color: def.color, points: [] });
      continue;
    }
    const parsed = parseMathExpression(def.raw);
    if (!parsed.ok) {
      warnings.push(`${def.label}: ${parsed.error}`);
      series.push({ id: def.id, label: def.label, expression: def.raw, valid: false, error: parsed.error, color: def.color, points: [] });
      continue;
    }
    const fn = (x: number) => evaluateMathAst(parsed.ast, x);
    evaluators[def.id] = fn;
    const points: { x: number; y: number | null }[] = [];
    const jumpCap = (yMax - yMin) * 3.5;
    let prevY: number | null = null;
    for (let i = 0; i <= samples; i++) {
      const x = xMin + (i / samples) * (xMax - xMin);
      const y = fn(x);
      if (!Number.isFinite(y) || Math.abs(y - yCenter) > (yMax - yMin) * 6) {
        points.push({ x, y: null });
        prevY = null;
      } else {
        if (prevY !== null && Math.abs(y - prevY) > jumpCap) {
          points.push({ x, y: null });
        }
        points.push({ x, y });
        prevY = y;
      }
    }
    series.push({ id: def.id, label: def.label, expression: parsed.source, valid: true, color: def.color, points });
  }

  const fnF = evaluators.f;
  const fnG = evaluators.g;
  const rawTraceY = fnF ? fnF(traceX) : Number.NaN;
  const traceY = Number.isFinite(rawTraceY) ? rawTraceY : null;
  const rawD1 = fnF ? numericalDerivative(fnF, traceX) : Number.NaN;
  const deriv1 = Number.isFinite(rawD1) ? rawD1 : null;
  const rawD2 = fnF ? numericalSecondDerivative(fnF, traceX) : Number.NaN;
  const deriv2 = Number.isFinite(rawD2) ? rawD2 : null;

  const tangentSpan = span * 0.22;
  const tangentSegment = traceY !== null && deriv1 !== null
    ? {
        x1: traceX - tangentSpan,
        y1: traceY - deriv1 * tangentSpan,
        x2: traceX + tangentSpan,
        y2: traceY + deriv1 * tangentSpan,
      }
    : null;

  const simpsonVal = fnF ? simpsonIntegral(fnF, intA, intB, 200) : Number.NaN;
  const simpsonArea = Number.isFinite(simpsonVal) ? simpsonVal : null;
  const riemannRes = fnF ? riemannSum(fnF, intA, intB, riemannN, riemannMethod) : { sum: Number.NaN, bars: [] };
  const riemannArea = Number.isFinite(riemannRes.sum) ? riemannRes.sum : null;

  const shadedPolygon: { x: number; y: number }[] = [];
  if (fnF && intA !== intB) {
    const lo = Math.min(intA, intB);
    const hi = Math.max(intA, intB);
    shadedPolygon.push({ x: lo, y: 0 });
    const steps = 90;
    for (let i = 0; i <= steps; i++) {
      const x = lo + (i / steps) * (hi - lo);
      const y = fnF(x);
      shadedPolygon.push({ x, y: Number.isFinite(y) ? y : 0 });
    }
    shadedPolygon.push({ x: hi, y: 0 });
  }

  const roots: number[] = [];
  const intersectionsFG: { x: number; y: number }[] = [];
  if (fnF) {
    const scanN = 200;
    for (let i = 0; i < scanN; i++) {
      const xa = xMin + (i / scanN) * (xMax - xMin);
      const xb = xMin + ((i + 1) / scanN) * (xMax - xMin);
      const ya = fnF(xa), yb = fnF(xb);
      if (Number.isFinite(ya) && Number.isFinite(yb) && ya * yb <= 0 && Math.abs(ya - yb) < (yMax - yMin) * 2) {
        let lo = xa, hi = xb;
        for (let k = 0; k < 24; k++) {
          const mid = 0.5 * (lo + hi);
          const ym = fnF(mid);
          if (!Number.isFinite(ym)) break;
          if (ya * ym <= 0) hi = mid;
          else lo = mid;
        }
        const r = 0.5 * (lo + hi);
        if (!roots.some(existing => Math.abs(existing - r) < 1e-3)) roots.push(r);
      }
      if (fnG) {
        const da = ya - fnG(xa);
        const db = yb - fnG(xb);
        if (Number.isFinite(da) && Number.isFinite(db) && da * db <= 0 && Math.abs(da - db) < (yMax - yMin) * 2) {
          let lo = xa, hi = xb;
          for (let k = 0; k < 24; k++) {
            const mid = 0.5 * (lo + hi);
            const dm = fnF(mid) - fnG(mid);
            if (!Number.isFinite(dm)) break;
            if (da * dm <= 0) hi = mid;
            else lo = mid;
          }
          const rx = 0.5 * (lo + hi);
          const ry = fnF(rx);
          if (Number.isFinite(ry) && !intersectionsFG.some(pt => Math.abs(pt.x - rx) < 1e-3)) {
            intersectionsFG.push({ x: rx, y: ry });
          }
        }
      }
    }
  }

  const readouts: SimulationReadout[] = [
    { id: 'fx0', label: `f(${fmtNum(traceX, 2)})`, value: traceY !== null ? fmtNum(traceY, 4) : 'undef', tone: 'accent' },
    { id: 'dfx0', label: `Derivative f′(${fmtNum(traceX, 2)})`, value: deriv1 !== null ? fmtNum(deriv1, 4) : 'undef', detail: deriv2 !== null ? `f″ = ${fmtNum(deriv2, 3)}` : undefined },
    { id: 'simpson', label: `∫ f(x)dx [${fmtNum(intA, 1)}, ${fmtNum(intB, 1)}]`, value: simpsonArea !== null ? fmtNum(simpsonArea, 4) : 'undef', tone: 'good', detail: 'Composite Simpson 1/3' },
    { id: 'riemann', label: `Riemann (${riemannMethod}, N=${riemannN})`, value: riemannArea !== null ? fmtNum(riemannArea, 4) : 'undef', detail: simpsonArea !== null && riemannArea !== null ? `|err| = ${fmtNum(Math.abs(simpsonArea - riemannArea), 4)}` : undefined },
  ];

  return {
    moduleId: 'math-plotter',
    domain: 'mathematics',
    params,
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: `At x₀ = ${fmtNum(traceX, 2)}, f(x₀) = ${traceY !== null ? fmtNum(traceY, 4) : 'undefined'} with slope f′(x₀) = ${deriv1 !== null ? fmtNum(deriv1, 4) : 'undefined'}; definite integral over [${fmtNum(intA, 2)}, ${fmtNum(intB, 2)}] is ${simpsonArea !== null ? fmtNum(simpsonArea, 4) : 'undefined'}.`,
    warnings,
    payload: {
      kind: 'math-plotter',
      xMin,
      xMax,
      yMin,
      yMax,
      traceX,
      traceY,
      deriv1,
      deriv2,
      tangentSegment,
      intA,
      intB,
      simpsonArea,
      riemannArea,
      riemannMethod,
      riemannBars: riemannRes.bars,
      shadedPolygon,
      roots: roots.slice(0, 8),
      intersectionsFG: intersectionsFG.slice(0, 8),
      series,
    },
  };
}

export function evaluateMathVectors(params: SimulationParams, timeSec: number): SimulationEvaluation<MathVectorsPayload> {
  const ux = clampNum(params.ux, -8, 8, 4.5);
  const uy = clampNum(params.uy, -8, 8, 3.0);
  const vx = clampNum(params.vx, -8, 8, 5.0);
  const vy = clampNum(params.vy, -8, 8, -1.5);

  const uMag = Math.hypot(ux, uy);
  const vMag = Math.hypot(vx, vy);
  const sx = ux + vx, sy = uy + vy;
  const dx = ux - vx, dy = uy - vy;
  const dot = ux * vx + uy * vy;
  const cross2D = ux * vy - uy * vx;
  const cosTheta = uMag > 1e-9 && vMag > 1e-9 ? Math.max(-1, Math.min(1, dot / (uMag * vMag))) : 1;
  const betweenDeg = (Math.acos(cosTheta) * 180) / Math.PI;
  const vSq = vx * vx + vy * vy;
  const projScale = vSq > 1e-9 ? dot / vSq : 0;
  const projScalar = vMag > 1e-9 ? dot / vMag : 0;
  const bound = Math.max(6, Math.ceil(Math.max(Math.abs(ux), Math.abs(uy), Math.abs(vx), Math.abs(vy), Math.abs(sx), Math.abs(sy)) + 1.5));

  const readouts: SimulationReadout[] = [
    { id: 'sum', label: 'Resultant u + v', value: `(${fmtNum(sx, 2)}, ${fmtNum(sy, 2)})`, tone: 'accent', detail: `|u + v| = ${fmtNum(Math.hypot(sx, sy), 2)}` },
    { id: 'dot', label: 'Dot product u · v', value: fmtNum(dot, 2), detail: Math.abs(dot) < 1e-3 ? 'Orthogonal (90°)' : dot > 0 ? 'Acute alignment' : 'Obtuse opposition' },
    { id: 'angle', label: 'Angle θ(u, v)', value: fmtNum(betweenDeg, 1), unit: '°' },
    { id: 'area', label: 'Parallelogram |u × v|', value: fmtNum(Math.abs(cross2D), 2), unit: 'u²', detail: `det = ${fmtNum(cross2D, 2)}` },
  ];

  return {
    moduleId: 'math-vectors',
    domain: 'mathematics',
    params,
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: `u = (${ux}, ${uy}) and v = (${vx}, ${vy}) span angle θ = ${fmtNum(betweenDeg, 1)}° with dot product ${fmtNum(dot, 2)}, resultant |u+v| = ${fmtNum(Math.hypot(sx, sy), 2)}, and parallelogram area ${fmtNum(Math.abs(cross2D), 2)}.`,
    warnings: [],
    payload: {
      kind: 'math-vectors',
      u: { x: ux, y: uy, mag: uMag, angleDeg: (Math.atan2(uy, ux) * 180) / Math.PI },
      v: { x: vx, y: vy, mag: vMag, angleDeg: (Math.atan2(vy, vx) * 180) / Math.PI },
      sum: { x: sx, y: sy, mag: Math.hypot(sx, sy) },
      diff: { x: dx, y: dy, mag: Math.hypot(dx, dy) },
      dot,
      cross2D,
      betweenDeg,
      projUOnV: { x: projScale * vx, y: projScale * vy, scalar: projScalar },
      bound,
    },
  };
}

export function evaluateMathGeometry(params: SimulationParams, timeSec: number): SimulationEvaluation<MathGeometryPayload> {
  const cLen = clampNum(params.baseB, 3, 12, 8);
  const cx = clampNum(params.cx, -3, 13, 3.2);
  const cy = clampNum(params.cy, 1.5, 10, 6.2);

  const A: Point2D = { x: 0, y: 0 };
  const B: Point2D = { x: cLen, y: 0 };
  const C: Point2D = { x: cx, y: cy };

  const a = Math.hypot(C.x - B.x, C.y - B.y);
  const b = Math.hypot(C.x - A.x, C.y - A.y);
  const c = cLen;

  const angleA = (Math.acos(Math.max(-1, Math.min(1, (b * b + c * c - a * a) / (2 * b * c)))) * 180) / Math.PI;
  const angleB = (Math.acos(Math.max(-1, Math.min(1, (a * a + c * c - b * b) / (2 * a * c)))) * 180) / Math.PI;
  const angleC = 180 - angleA - angleB;

  const perimeter = a + b + c;
  const s = perimeter / 2;
  const area = Math.sqrt(Math.max(0, s * (s - a) * (s - b) * (s - c)));

  const centroid: Point2D = { x: (A.x + B.x + C.x) / 3, y: (A.y + B.y + C.y) / 3 };
  const incenter: Point2D = {
    x: (a * A.x + b * B.x + c * C.x) / perimeter,
    y: (a * A.y + b * B.y + c * C.y) / perimeter,
  };
  const inradius = area / s;

  const D = 2 * (A.x * (B.y - C.y) + B.x * (C.y - A.y) + C.x * (A.y - B.y));
  let circumcenter: Point2D | null = null;
  let circumradius: number | null = null;
  let orthocenter: Point2D | null = null;
  if (Math.abs(D) > 1e-7) {
    const aSq = A.x * A.x + A.y * A.y;
    const bSq = B.x * B.x + B.y * B.y;
    const cSq = C.x * C.x + C.y * C.y;
    const ux = (aSq * (B.y - C.y) + bSq * (C.y - A.y) + cSq * (A.y - B.y)) / D;
    const uy = (aSq * (C.x - B.x) + bSq * (A.x - C.x) + cSq * (B.x - A.x)) / D;
    circumcenter = { x: ux, y: uy };
    circumradius = Math.hypot(ux - A.x, uy - A.y);
    orthocenter = { x: A.x + B.x + C.x - 2 * ux, y: A.y + B.y + C.y - 2 * uy };
  }

  const maxAng = Math.max(angleA, angleB, angleC);
  const byAngle = Math.abs(maxAng - 90) < 0.8 ? 'Right' : maxAng > 90 ? 'Obtuse' : 'Acute';
  const eqTol = 0.08;
  const bySide = Math.abs(a - b) < eqTol && Math.abs(b - c) < eqTol
    ? 'equilateral'
    : Math.abs(a - b) < eqTol || Math.abs(b - c) < eqTol || Math.abs(a - c) < eqTol
      ? 'isosceles'
      : 'scalene';
  const classification = `${byAngle} ${bySide}`;

  const readouts: SimulationReadout[] = [
    { id: 'type', label: 'Classification', value: classification, tone: 'accent', detail: `∠A=${fmtNum(angleA, 1)}° ∠B=${fmtNum(angleB, 1)}° ∠C=${fmtNum(angleC, 1)}°` },
    { id: 'area', label: 'Heron Area', value: fmtNum(area, 2), unit: 'u²', detail: `Perimeter = ${fmtNum(perimeter, 2)}` },
    { id: 'circum', label: 'Circumradius R', value: circumradius !== null ? fmtNum(circumradius, 2) : '∞', detail: circumcenter ? `O=(${fmtNum(circumcenter.x, 1)}, ${fmtNum(circumcenter.y, 1)})` : undefined },
    { id: 'inrad', label: 'Inradius r', value: fmtNum(inradius, 2), detail: `I=(${fmtNum(incenter.x, 1)}, ${fmtNum(incenter.y, 1)})` },
  ];

  return {
    moduleId: 'math-geometry',
    domain: 'mathematics',
    params,
    timeSec,
    stepIndex: 0,
    totalSteps: 1,
    readouts,
    summary: `${classification} triangle (sides a=${fmtNum(a, 2)}, b=${fmtNum(b, 2)}, c=${fmtNum(c, 2)}) has area ${fmtNum(area, 2)}, inradius r=${fmtNum(inradius, 2)}, and circumradius R=${fmtNum(circumradius ?? 0, 2)}.`,
    warnings: [],
    payload: {
      kind: 'math-geometry',
      A,
      B,
      C,
      sides: { a, b, c },
      anglesDeg: { A: angleA, B: angleB, C: angleC },
      area,
      perimeter,
      classification,
      centroid,
      circumcenter,
      circumradius,
      incenter,
      inradius,
      orthocenter,
    },
  };
}
