export type MathAstNode =
  | { kind: 'number'; value: number }
  | { kind: 'variable'; name: 'x' }
  | { kind: 'unary'; op: '+' | '-'; arg: MathAstNode }
  | { kind: 'binary'; op: '+' | '-' | '*' | '/' | '^'; left: MathAstNode; right: MathAstNode }
  | { kind: 'call'; fn: MathFunctionName; arg: MathAstNode };

export type MathFunctionName =
  | 'sin' | 'cos' | 'tan' | 'asin' | 'acos' | 'atan'
  | 'sinh' | 'cosh' | 'tanh' | 'sec' | 'csc' | 'cot' | 'sinc'
  | 'exp' | 'ln' | 'log' | 'log10' | 'log2'
  | 'sqrt' | 'cbrt' | 'abs' | 'floor' | 'ceil' | 'round' | 'sign';

const FUNCTIONS = new Set<MathFunctionName>([
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan',
  'sinh', 'cosh', 'tanh', 'sec', 'csc', 'cot', 'sinc',
  'exp', 'ln', 'log', 'log10', 'log2',
  'sqrt', 'cbrt', 'abs', 'floor', 'ceil', 'round', 'sign',
]);

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  tau: Math.PI * 2,
  e: Math.E,
  phi: (1 + Math.sqrt(5)) / 2,
};

type Token =
  | { type: 'num'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '^' }
  | { type: 'lparen' }
  | { type: 'rparen' };

export type ParsedMathExpression = {
  ok: true;
  source: string;
  ast: MathAstNode;
} | {
  ok: false;
  source: string;
  error: string;
};

function tokenize(input: string): Token[] {
  const raw: Token[] = [];
  const src = input.trim();
  if (src.length > 240) throw new Error('Expression exceeds 240 characters.');
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\n') {
      i++;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || (ch === '.' && src[i + 1] >= '0' && src[i + 1] <= '9')) {
      let start = i;
      let dots = 0;
      while (i < src.length && ((src[i] >= '0' && src[i] <= '9') || src[i] === '.')) {
        if (src[i] === '.') dots++;
        if (dots > 1) throw new Error('Malformed numeric literal.');
        i++;
      }
      if (i < src.length && (src[i] === 'e' || src[i] === 'E') && /[0-9+-]/.test(src[i + 1] ?? '')) {
        const next = src[i + 1];
        const afterSign = (next === '+' || next === '-') ? src[i + 2] : next;
        if (afterSign && afterSign >= '0' && afterSign <= '9') {
          i++;
          if (src[i] === '+' || src[i] === '-') i++;
          while (i < src.length && src[i] >= '0' && src[i] <= '9') i++;
        }
      }
      const value = Number(src.slice(start, i));
      if (!Number.isFinite(value)) throw new Error('Numeric literal out of range.');
      raw.push({ type: 'num', value });
      continue;
    }
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === 'π') {
      if (ch === 'π') {
        raw.push({ type: 'ident', value: 'pi' });
        i++;
        continue;
      }
      let start = i;
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i++;
      raw.push({ type: 'ident', value: src.slice(start, i).toLowerCase() });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      raw.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      raw.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      raw.push({ type: 'rparen' });
      i++;
      continue;
    }
    throw new Error(`Unexpected character "${ch}".`);
  }

  const withImplicitMul: Token[] = [];
  for (let idx = 0; idx < raw.length; idx++) {
    const curr = raw[idx];
    withImplicitMul.push(curr);
    const next = raw[idx + 1];
    if (!next) continue;
    const currIsValue =
      curr.type === 'num' ||
      curr.type === 'rparen' ||
      (curr.type === 'ident' && !FUNCTIONS.has(curr.value as MathFunctionName));
    const nextStartsFactor =
      next.type === 'lparen' ||
      next.type === 'ident' ||
      next.type === 'num';
    if (currIsValue && nextStartsFactor && !(curr.type === 'num' && next.type === 'num')) {
      withImplicitMul.push({ type: 'op', value: '*' });
    }
  }
  return withImplicitMul;
}

export function parseMathExpression(source: string): ParsedMathExpression {
  const trimmed = source.trim();
  if (!trimmed) return { ok: false, source, error: 'Empty expression.' };
  try {
    const tokens = tokenize(trimmed);
    if (!tokens.length) return { ok: false, source, error: 'Empty expression.' };
    let pos = 0;
    let depth = 0;

    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    const parseAddSub = (): MathAstNode => {
      let node = parseMulDiv();
      while (true) {
        const tok = peek();
        if (tok && tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
          consume();
          node = { kind: 'binary', op: tok.value, left: node, right: parseMulDiv() };
        } else {
          break;
        }
      }
      return node;
    };

    const parseMulDiv = (): MathAstNode => {
      let node = parseUnary();
      while (true) {
        const tok = peek();
        if (tok && tok.type === 'op' && (tok.value === '*' || tok.value === '/')) {
          consume();
          node = { kind: 'binary', op: tok.value, left: node, right: parseUnary() };
        } else {
          break;
        }
      }
      return node;
    };

    const parseUnary = (): MathAstNode => {
      const tok = peek();
      if (tok && tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        consume();
        return { kind: 'unary', op: tok.value, arg: parseUnary() };
      }
      return parsePower();
    };

    const parsePower = (): MathAstNode => {
      const base = parsePrimary();
      const tok = peek();
      if (tok && tok.type === 'op' && tok.value === '^') {
        consume();
        return { kind: 'binary', op: '^', left: base, right: parseUnary() };
      }
      return base;
    };

    const parsePrimary = (): MathAstNode => {
      if (++depth > 64) throw new Error('Expression nesting is too deep.');
      try {
        const tok = peek();
        if (!tok) throw new Error('Unexpected end of expression.');
        if (tok.type === 'num') {
          consume();
          return { kind: 'number', value: tok.value };
        }
        if (tok.type === 'lparen') {
          consume();
          const inner = parseAddSub();
          const closing = consume();
          if (!closing || closing.type !== 'rparen') throw new Error('Missing closing parenthesis.');
          return inner;
        }
        if (tok.type === 'ident') {
          consume();
          if (tok.value === 'x') return { kind: 'variable', name: 'x' };
          if (Object.hasOwn(CONSTANTS, tok.value)) {
            return { kind: 'number', value: CONSTANTS[tok.value] };
          }
          if (FUNCTIONS.has(tok.value as MathFunctionName)) {
            const fn = tok.value as MathFunctionName;
            const open = peek();
            if (open && open.type === 'lparen') {
              consume();
              const arg = parseAddSub();
              const close = consume();
              if (!close || close.type !== 'rparen') throw new Error(`Missing ")" after ${fn}(`);
              return { kind: 'call', fn, arg };
            }
            return { kind: 'call', fn, arg: parseUnary() };
          }
          throw new Error(`Unknown identifier "${tok.value}". Use variable x, constants pi/e, or standard math functions.`);
        }
        throw new Error('Unexpected token in expression.');
      } finally {
        depth--;
      }
    };

    const ast = parseAddSub();
    if (pos < tokens.length) {
      throw new Error('Unexpected trailing tokens.');
    }
    return { ok: true, source: trimmed, ast };
  } catch (err) {
    return { ok: false, source, error: err instanceof Error ? err.message : 'Invalid expression.' };
  }
}

export function evaluateMathAst(node: MathAstNode, x: number): number {
  switch (node.kind) {
    case 'number':
      return node.value;
    case 'variable':
      return x;
    case 'unary': {
      const v = evaluateMathAst(node.arg, x);
      return node.op === '-' ? -v : v;
    }
    case 'binary': {
      const l = evaluateMathAst(node.left, x);
      const r = evaluateMathAst(node.right, x);
      if (!Number.isFinite(l) || !Number.isFinite(r)) return Number.NaN;
      switch (node.op) {
        case '+': return l + r;
        case '-': return l - r;
        case '*': return l * r;
        case '/': return r === 0 ? Number.NaN : l / r;
        case '^': return Math.pow(l, r);
      }
      return Number.NaN;
    }
    case 'call': {
      const v = evaluateMathAst(node.arg, x);
      if (!Number.isFinite(v)) return Number.NaN;
      switch (node.fn) {
        case 'sin': return Math.sin(v);
        case 'cos': return Math.cos(v);
        case 'tan': return Math.abs(Math.cos(v)) < 1e-12 ? Number.NaN : Math.tan(v);
        case 'asin': return v < -1 || v > 1 ? Number.NaN : Math.asin(v);
        case 'acos': return v < -1 || v > 1 ? Number.NaN : Math.acos(v);
        case 'atan': return Math.atan(v);
        case 'sinh': return Math.sinh(v);
        case 'cosh': return Math.cosh(v);
        case 'tanh': return Math.tanh(v);
        case 'sec': return Math.abs(Math.cos(v)) < 1e-12 ? Number.NaN : 1 / Math.cos(v);
        case 'csc': return Math.abs(Math.sin(v)) < 1e-12 ? Number.NaN : 1 / Math.sin(v);
        case 'cot': return Math.abs(Math.sin(v)) < 1e-12 ? Number.NaN : Math.cos(v) / Math.sin(v);
        case 'sinc': return Math.abs(v) < 1e-9 ? 1 : Math.sin(v) / v;
        case 'exp': return Math.exp(v);
        case 'ln':
        case 'log': return v <= 0 ? Number.NaN : Math.log(v);
        case 'log10': return v <= 0 ? Number.NaN : Math.log10(v);
        case 'log2': return v <= 0 ? Number.NaN : Math.log2(v);
        case 'sqrt': return v < 0 ? Number.NaN : Math.sqrt(v);
        case 'cbrt': return Math.cbrt(v);
        case 'abs': return Math.abs(v);
        case 'floor': return Math.floor(v);
        case 'ceil': return Math.ceil(v);
        case 'round': return Math.round(v);
        case 'sign': return Math.sign(v);
      }
    }
  }
}

export function numericalDerivative(fn: (x: number) => number, x: number, h = 1e-5): number {
  const f1 = fn(x - 2 * h);
  const f2 = fn(x - h);
  const f3 = fn(x + h);
  const f4 = fn(x + 2 * h);
  if (Number.isFinite(f1) && Number.isFinite(f2) && Number.isFinite(f3) && Number.isFinite(f4)) {
    return (f1 - 8 * f2 + 8 * f3 - f4) / (12 * h);
  }
  if (Number.isFinite(f2) && Number.isFinite(f3)) {
    return (f3 - f2) / (2 * h);
  }
  return Number.NaN;
}

export function numericalSecondDerivative(fn: (x: number) => number, x: number, h = 1e-4): number {
  const fm = fn(x - h);
  const f0 = fn(x);
  const fp = fn(x + h);
  if (!Number.isFinite(fm) || !Number.isFinite(f0) || !Number.isFinite(fp)) return Number.NaN;
  return (fp - 2 * f0 + fm) / (h * h);
}

export function simpsonIntegral(fn: (x: number) => number, a: number, b: number, intervals = 240): number {
  if (a === b) return 0;
  const sign = b >= a ? 1 : -1;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const n = Math.max(4, intervals % 2 === 0 ? intervals : intervals + 1);
  const h = (hi - lo) / n;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const x = lo + i * h;
    const y = fn(x);
    if (!Number.isFinite(y)) {
      return midpointFallback(fn, lo, hi, n) * sign;
    }
    const weight = i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2;
    sum += weight * y;
  }
  return sign * (h / 3) * sum;
}

function midpointFallback(fn: (x: number) => number, lo: number, hi: number, n: number): number {
  const h = (hi - lo) / n;
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const xm = lo + (i + 0.5) * h;
    const y = fn(xm);
    if (Number.isFinite(y)) acc += y * h;
  }
  return acc;
}

export type RiemannMethod = 'left' | 'midpoint' | 'right' | 'trapezoid';

export type RiemannBar = {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  sampleY: number;
};

export function riemannSum(
  fn: (x: number) => number,
  a: number,
  b: number,
  partitions: number,
  method: RiemannMethod,
): { sum: number; bars: RiemannBar[] } {
  const n = Math.max(1, Math.min(120, Math.round(partitions)));
  if (a === b) return { sum: 0, bars: [] };
  const sign = b >= a ? 1 : -1;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const dx = (hi - lo) / n;
  const bars: RiemannBar[] = [];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const x0 = lo + i * dx;
    const x1 = x0 + dx;
    const y0 = fn(x0);
    const y1 = fn(x1);
    const ym = fn((x0 + x1) * 0.5);
    let sampleY = 0;
    if (method === 'left') sampleY = Number.isFinite(y0) ? y0 : 0;
    else if (method === 'right') sampleY = Number.isFinite(y1) ? y1 : 0;
    else if (method === 'midpoint') sampleY = Number.isFinite(ym) ? ym : 0;
    else sampleY = (Number.isFinite(y0) && Number.isFinite(y1)) ? 0.5 * (y0 + y1) : (Number.isFinite(ym) ? ym : 0);
    sum += sampleY * dx;
    bars.push({
      x0,
      x1,
      y0: Number.isFinite(y0) ? y0 : sampleY,
      y1: Number.isFinite(y1) ? y1 : sampleY,
      sampleY,
    });
  }
  return { sum: sum * sign, bars };
}

export function rk4Step(
  state: readonly number[],
  t: number,
  dt: number,
  deriv: (s: readonly number[], time: number) => number[],
): number[] {
  const n = state.length;
  const k1 = deriv(state, t);
  const s2 = new Array<number>(n);
  for (let i = 0; i < n; i++) s2[i] = state[i] + 0.5 * dt * k1[i];
  const k2 = deriv(s2, t + 0.5 * dt);
  const s3 = new Array<number>(n);
  for (let i = 0; i < n; i++) s3[i] = state[i] + 0.5 * dt * k2[i];
  const k3 = deriv(s3, t + 0.5 * dt);
  const s4 = new Array<number>(n);
  for (let i = 0; i < n; i++) s4[i] = state[i] + dt * k3[i];
  const k4 = deriv(s4, t + dt);
  const next = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    next[i] = state[i] + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  }
  return next;
}

export function solveLinearSystem(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  const a = matrix.map((row, idx) => [...row, rhs[idx]]);
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(a[col][col]);
    for (let row = col + 1; row < n; row++) {
      const candidate = Math.abs(a[row][col]);
      if (candidate > maxAbs) {
        maxAbs = candidate;
        pivotRow = row;
      }
    }
    if (maxAbs < 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = a[col];
      a[col] = a[pivotRow];
      a[pivotRow] = tmp;
    }
    const pivot = a[col][col];
    for (let j = col; j <= n; j++) a[col][j] /= pivot;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = a[row][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j++) {
        a[row][j] -= factor * a[col][j];
      }
    }
  }
  return a.map(row => row[n]);
}

export function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function fmtNum(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs === 0) return (0).toFixed(Math.min(digits, 2));
  if (abs >= 1e5 || (abs > 0 && abs < 1e-3)) return value.toExponential(Math.max(1, digits - 1));
  return value.toFixed(digits);
}
