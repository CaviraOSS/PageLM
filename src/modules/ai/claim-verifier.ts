import type { answer } from './answer.ts';
import type { EvidenceBundle } from '../workspace/evidence.ts';

export type VerificationStatus = 'verified' | 'unverified' | 'check_math';

export type MathClaimCheck = {
  expression: string;
  claimed: string;
  expected: string;
  unit?: string;
  kind: 'arithmetic' | 'unit_conversion' | 'percentage' | 'algebra';
  status: 'verified' | 'check_math';
  detail: string;
};

export type FactualClaimCheck = {
  target: string;
  excerpt: string;
  citationIds: string[];
  groundingScore: number;
  quoteVerified?: boolean;
  status: 'verified' | 'unverified';
  detail: string;
};

export type ClaimVerificationReport = {
  overallStatus: VerificationStatus;
  badgeLabel: 'Verified' | 'Unverified' | 'Check Math';
  summary: string;
  checkedAt: number;
  mathChecks: MathClaimCheck[];
  claimChecks: FactualClaimCheck[];
  stats: {
    mathTotal: number;
    mathVerified: number;
    mathFlagged: number;
    claimsTotal: number;
    claimsVerified: number;
    claimsUnverified: number;
  };
};

// ---------------------------------------------------------------------------
// Deterministic Zero-Eval Recursive-Descent Math AST Parser & Evaluator
// ---------------------------------------------------------------------------

export type MathAstNode =
  | { type: 'number'; value: number }
  | { type: 'ident'; name: string }
  | { type: 'unary'; op: '+' | '-'; arg: MathAstNode }
  | { type: 'postfix'; op: '%' | '!'; arg: MathAstNode }
  | { type: 'binary'; op: '+' | '-' | '*' | '/' | '^'; left: MathAstNode; right: MathAstNode }
  | { type: 'call'; fn: string; args: MathAstNode[] };

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'id'; name: string }
  | { kind: 'op'; value: '+' | '-' | '*' | '/' | '^' | '%' | '!' }
  | { kind: 'lparen' }
  | { kind: 'rparen' }
  | { kind: 'comma' };

const BUILTIN_CONSTANTS: Readonly<Record<string, number>> = Object.freeze({
  pi: Math.PI,
  π: Math.PI,
  tau: Math.PI * 2,
  τ: Math.PI * 2,
  e: Math.E,
  g0: 9.80665,
  c0: 299792458,
  R_gas: 8.314462618,
  k_B: 1.380649e-23,
  N_A: 6.02214076e23,
  h_planck: 6.62607015e-34,
});

const BUILTIN_FUNCTIONS: Readonly<Record<string, (...args: number[]) => number>> = Object.freeze({
  sqrt: (x) => (x < 0 ? NaN : Math.sqrt(x)),
  cbrt: (x) => Math.cbrt(x),
  abs: (x) => Math.abs(x),
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  asin: (x) => Math.asin(x),
  acos: (x) => Math.acos(x),
  atan: (x) => Math.atan(x),
  atan2: (y, x) => Math.atan2(y, x),
  ln: (x) => (x <= 0 ? NaN : Math.log(x)),
  log: (x, base) => (x <= 0 ? NaN : base !== undefined ? Math.log(x) / Math.log(base) : Math.log10(x)),
  log10: (x) => (x <= 0 ? NaN : Math.log10(x)),
  log2: (x) => (x <= 0 ? NaN : Math.log2(x)),
  exp: (x) => Math.exp(x),
  round: (x) => Math.round(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  min: (...xs) => (xs.length ? Math.min(...xs) : NaN),
  max: (...xs) => (xs.length ? Math.max(...xs) : NaN),
  pow: (x, y) => Math.pow(x, y),
  clamp: (x, lo, hi) => Math.min(Math.max(x, lo), hi),
});

export const RESERVED_FORMULA_NAMES = new Set<string>([
  ...Object.keys(BUILTIN_CONSTANTS),
  ...Object.keys(BUILTIN_FUNCTIONS),
]);

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-',
};

function normalizeMathInput(raw: string): string {
  let s = raw
    .replace(/[−–—]/g, '-')
    .replace(/[×·⋅]/g, '*')
    .replace(/÷/g, '/')
    .replace(/\times\b/g, '*')
    .replace(/\cdot\b/g, '*')
    .replace(/\div\b/g, '/')
    .replace(/\pi\b/g, 'pi')
    .replace(/\sqrt\s*\{([^{}]+)\}/g, 'sqrt($1)')
    .replace(/\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '(($1)/($2))')
    .replace(/([0-9),a-zA-Zπ])([⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+)/g, (_m, base: string, sup: string) => {
      const digits = [...sup].map((ch) => SUPERSCRIPT_DIGITS[ch] ?? '').join('');
      return digits ? `${base}^(${digits})` : _m;
    });
  // Remove numeric thousands commas like 1,250.5 while preserving function argument commas f(a, b)
  s = s.replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1');
  return s.trim();
}

function tokenizeMath(input: string): Token[] | null {
  const s = normalizeMathInput(input);
  if (!s || s.length > 600) return null;
  const rawTokens: Token[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(') { rawTokens.push({ kind: 'lparen' }); i++; continue; }
    if (ch === ')') { rawTokens.push({ kind: 'rparen' }); i++; continue; }
    if (ch === ',') { rawTokens.push({ kind: 'comma' }); i++; continue; }
    if (ch === '*' && s[i + 1] === '*') {
      rawTokens.push({ kind: 'op', value: '^' });
      i += 2;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^' || ch === '%' || ch === '!') {
      rawTokens.push({ kind: 'op', value: ch });
      i++;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(s[i + 1] ?? ''))) {
      const match = s.slice(i).match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
      if (!match) return null;
      const value = Number(match[0]);
      if (!Number.isFinite(value)) return null;
      rawTokens.push({ kind: 'num', value });
      i += match[0].length;
      continue;
    }
    if (/[a-zA-Z_πτ]/.test(ch)) {
      const match = s.slice(i).match(/^[a-zA-Z_πτ][a-zA-Z0-9_πτ]*/);
      if (!match) return null;
      rawTokens.push({ kind: 'id', name: match[0] });
      i += match[0].length;
      continue;
    }
    return null;
  }

  // Insert implicit multiplication: e.g., 2x, 2(3+4), (x+1)(x-1), 3pi
  const out: Token[] = [];
  for (let idx = 0; idx < rawTokens.length; idx++) {
    const curr = rawTokens[idx];
    const prev = out.at(-1);
    if (prev) {
      const prevEndsValue =
        prev.kind === 'num' ||
        prev.kind === 'rparen' ||
        (prev.kind === 'op' && (prev.value === '%' || prev.value === '!')) ||
        (prev.kind === 'id' && !(curr.kind === 'lparen' && Object.hasOwn(BUILTIN_FUNCTIONS, prev.name)));
      const currStartsValue =
        curr.kind === 'lparen' ||
        curr.kind === 'id' ||
        (curr.kind === 'num' && prev.kind === 'rparen');
      if (prevEndsValue && currStartsValue) {
        out.push({ kind: 'op', value: '*' });
      }
    }
    out.push(curr);
  }
  return out;
}

export function parseFormulaAst(expression: string): MathAstNode | null {
  const tokens = tokenizeMath(expression);
  if (!tokens || !tokens.length) return null;
  let pos = 0;
  let depth = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token | undefined => tokens[pos++];

  function parseAddSub(): MathAstNode | null {
    let left = parseMulDiv();
    if (!left) return null;
    while (true) {
      const tok = peek();
      if (tok?.kind === 'op' && (tok.value === '+' || tok.value === '-')) {
        consume();
        const right = parseMulDiv();
        if (!right) return null;
        left = { type: 'binary', op: tok.value, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  function parseMulDiv(): MathAstNode | null {
    let left = parsePower();
    if (!left) return null;
    while (true) {
      const tok = peek();
      if (tok?.kind === 'op' && (tok.value === '*' || tok.value === '/')) {
        consume();
        const right = parsePower();
        if (!right) return null;
        left = { type: 'binary', op: tok.value, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  function parsePower(): MathAstNode | null {
    const base = parseUnary();
    if (!base) return null;
    const tok = peek();
    if (tok?.kind === 'op' && tok.value === '^') {
      consume();
      const exp = parsePower(); // Right-associative exponentiation
      if (!exp) return null;
      return { type: 'binary', op: '^', left: base, right: exp };
    }
    return base;
  }

  function parseUnary(): MathAstNode | null {
    if (++depth > 64) return null;
    try {
      const tok = peek();
      if (tok?.kind === 'op' && (tok.value === '+' || tok.value === '-')) {
        consume();
        const arg = parseUnary();
        if (!arg) return null;
        return { type: 'unary', op: tok.value, arg };
      }
      return parsePostfix();
    } finally {
      depth--;
    }
  }

  function parsePostfix(): MathAstNode | null {
    let node = parsePrimary();
    if (!node) return null;
    while (true) {
      const tok = peek();
      if (tok?.kind === 'op' && (tok.value === '%' || tok.value === '!')) {
        consume();
        node = { type: 'postfix', op: tok.value, arg: node };
      } else {
        break;
      }
    }
    return node;
  }

  function parsePrimary(): MathAstNode | null {
    const tok = peek();
    if (!tok) return null;
    if (tok.kind === 'num') {
      consume();
      return { type: 'number', value: tok.value };
    }
    if (tok.kind === 'id') {
      consume();
      if (peek()?.kind === 'lparen') {
        if (!Object.hasOwn(BUILTIN_FUNCTIONS, tok.name)) return null;
        consume(); // '('
        const args: MathAstNode[] = [];
        if (peek()?.kind !== 'rparen') {
          while (true) {
            const arg = parseAddSub();
            if (!arg) return null;
            args.push(arg);
            if (args.length > 8) return null;
            if (peek()?.kind === 'comma') {
              consume();
              continue;
            }
            break;
          }
        }
        if (peek()?.kind !== 'rparen') return null;
        consume();
        return { type: 'call', fn: tok.name, args };
      }
      return { type: 'ident', name: tok.name };
    }
    if (tok.kind === 'lparen') {
      consume();
      const inner = parseAddSub();
      if (!inner || peek()?.kind !== 'rparen') return null;
      consume();
      return inner;
    }
    return null;
  }

  const root = parseAddSub();
  if (!root || pos !== tokens.length) return null;
  return root;
}

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 170) return NaN;
  let acc = 1;
  for (let k = 2; k <= n; k++) acc *= k;
  return acc;
}

export function evaluateAst(node: MathAstNode, vars: Readonly<Record<string, number>> = {}): number {
  switch (node.type) {
    case 'number':
      return node.value;
    case 'ident': {
      if (Object.hasOwn(vars, node.name)) return vars[node.name];
      if (Object.hasOwn(BUILTIN_CONSTANTS, node.name)) return BUILTIN_CONSTANTS[node.name];
      return NaN;
    }
    case 'unary': {
      const v = evaluateAst(node.arg, vars);
      return node.op === '-' ? -v : v;
    }
    case 'postfix': {
      const v = evaluateAst(node.arg, vars);
      return node.op === '%' ? v / 100 : factorial(v);
    }
    case 'binary': {
      const l = evaluateAst(node.left, vars);
      const r = evaluateAst(node.right, vars);
      if (!Number.isFinite(l) || !Number.isFinite(r)) return NaN;
      switch (node.op) {
        case '+': return l + r;
        case '-': return l - r;
        case '*': return l * r;
        case '/': return r === 0 ? NaN : l / r;
        case '^': return Math.pow(l, r);
      }
      return NaN;
    }
    case 'call': {
      const fn = BUILTIN_FUNCTIONS[node.fn];
      if (!fn) return NaN;
      const evaluated = node.args.map((a) => evaluateAst(a, vars));
      if (evaluated.some((v) => !Number.isFinite(v))) return NaN;
      return fn(...evaluated);
    }
  }
}

export function collectAstVariables(node: MathAstNode, out = new Set<string>()): Set<string> {
  switch (node.type) {
    case 'number':
      break;
    case 'ident':
      if (!Object.hasOwn(BUILTIN_CONSTANTS, node.name)) out.add(node.name);
      break;
    case 'unary':
    case 'postfix':
      collectAstVariables(node.arg, out);
      break;
    case 'binary':
      collectAstVariables(node.left, out);
      collectAstVariables(node.right, out);
      break;
    case 'call':
      for (const arg of node.args) collectAstVariables(arg, out);
      break;
  }
  return out;
}

export function astHasOperatorOrCall(node: MathAstNode): boolean {
  return node.type === 'binary' || node.type === 'call' || node.type === 'postfix';
}

export function evaluateSafeFormula(expression: string, vars: Readonly<Record<string, number>> = {}): number | null {
  const ast = parseFormulaAst(expression);
  if (!ast) return null;
  const val = evaluateAst(ast, vars);
  return Number.isFinite(val) ? val : null;
}

export function validateFormulaAst(
  expression: string,
  allowedVars: ReadonlySet<string>,
): { ok: true; ast: MathAstNode; referencedVars: string[] } | { ok: false; error: string } {
  const ast = parseFormulaAst(expression);
  if (!ast) return { ok: false, error: 'Formula syntax is invalid' };
  const vars = collectAstVariables(ast);
  for (const name of vars) {
    if (!allowedVars.has(name)) {
      return { ok: false, error: `Unknown variable "${name}" in formula` };
    }
  }
  return { ok: true, ast, referencedVars: [...vars] };
}

// ---------------------------------------------------------------------------
// Deterministic Physical Unit Table & Conversion Verifier
// ---------------------------------------------------------------------------

type UnitSpec = {
  dim: string;
  toBase: (v: number) => number;
  fromBase: (v: number) => number;
  canonical: string;
};

const linearUnit = (dim: string, factor: number, canonical: string): UnitSpec => ({
  dim,
  canonical,
  toBase: (v) => v * factor,
  fromBase: (v) => v / factor,
});

const UNIT_TABLE: Readonly<Record<string, UnitSpec>> = Object.freeze({
  // Length (base: m)
  nm: linearUnit('length', 1e-9, 'm'),
  um: linearUnit('length', 1e-6, 'm'),
  'μm': linearUnit('length', 1e-6, 'm'),
  mm: linearUnit('length', 1e-3, 'm'),
  cm: linearUnit('length', 1e-2, 'm'),
  m: linearUnit('length', 1, 'm'),
  km: linearUnit('length', 1e3, 'm'),
  in: linearUnit('length', 0.0254, 'm'),
  ft: linearUnit('length', 0.3048, 'm'),
  yd: linearUnit('length', 0.9144, 'm'),
  mi: linearUnit('length', 1609.344, 'm'),
  // Mass (base: kg)
  mg: linearUnit('mass', 1e-6, 'kg'),
  g: linearUnit('mass', 1e-3, 'kg'),
  kg: linearUnit('mass', 1, 'kg'),
  oz: linearUnit('mass', 0.028349523125, 'kg'),
  lb: linearUnit('mass', 0.45359237, 'kg'),
  lbs: linearUnit('mass', 0.45359237, 'kg'),
  // Time (base: s)
  ms: linearUnit('time', 1e-3, 's'),
  s: linearUnit('time', 1, 's'),
  sec: linearUnit('time', 1, 's'),
  min: linearUnit('time', 60, 's'),
  mins: linearUnit('time', 60, 's'),
  h: linearUnit('time', 3600, 's'),
  hr: linearUnit('time', 3600, 's'),
  hrs: linearUnit('time', 3600, 's'),
  day: linearUnit('time', 86400, 's'),
  days: linearUnit('time', 86400, 's'),
  // Speed (base: m/s)
  'm/s': linearUnit('speed', 1, 'm/s'),
  'km/h': linearUnit('speed', 1 / 3.6, 'm/s'),
  kph: linearUnit('speed', 1 / 3.6, 'm/s'),
  mph: linearUnit('speed', 0.44704, 'm/s'),
  // Force (base: N)
  N: linearUnit('force', 1, 'N'),
  kN: linearUnit('force', 1e3, 'N'),
  // Energy (base: J)
  J: linearUnit('energy', 1, 'J'),
  kJ: linearUnit('energy', 1e3, 'J'),
  MJ: linearUnit('energy', 1e6, 'J'),
  cal: linearUnit('energy', 4.184, 'J'),
  kcal: linearUnit('energy', 4184, 'J'),
  Wh: linearUnit('energy', 3600, 'J'),
  kWh: linearUnit('energy', 3.6e6, 'J'),
  eV: linearUnit('energy', 1.602176634e-19, 'J'),
  // Power (base: W)
  mW: linearUnit('power', 1e-3, 'W'),
  W: linearUnit('power', 1, 'W'),
  kW: linearUnit('power', 1e3, 'W'),
  MW: linearUnit('power', 1e6, 'W'),
  // Pressure (base: Pa)
  Pa: linearUnit('pressure', 1, 'Pa'),
  kPa: linearUnit('pressure', 1e3, 'Pa'),
  MPa: linearUnit('pressure', 1e6, 'Pa'),
  bar: linearUnit('pressure', 1e5, 'Pa'),
  atm: linearUnit('pressure', 101325, 'Pa'),
  mmHg: linearUnit('pressure', 133.322387415, 'Pa'),
  torr: linearUnit('pressure', 101325 / 760, 'Pa'),
  psi: linearUnit('pressure', 6894.757293168, 'Pa'),
  // Frequency (base: Hz)
  Hz: linearUnit('frequency', 1, 'Hz'),
  kHz: linearUnit('frequency', 1e3, 'Hz'),
  MHz: linearUnit('frequency', 1e6, 'Hz'),
  GHz: linearUnit('frequency', 1e9, 'Hz'),
  // Volume (base: L)
  mL: linearUnit('volume', 1e-3, 'L'),
  ml: linearUnit('volume', 1e-3, 'L'),
  L: linearUnit('volume', 1, 'L'),
  'cm^3': linearUnit('volume', 1e-3, 'L'),
  'm^3': linearUnit('volume', 1e3, 'L'),
  // Amount (base: mol)
  mmol: linearUnit('amount', 1e-3, 'mol'),
  mol: linearUnit('amount', 1, 'mol'),
  // Electrical
  mV: linearUnit('voltage', 1e-3, 'V'),
  V: linearUnit('voltage', 1, 'V'),
  kV: linearUnit('voltage', 1e3, 'V'),
  mA: linearUnit('current', 1e-3, 'A'),
  A: linearUnit('current', 1, 'A'),
  ohm: linearUnit('resistance', 1, 'Ω'),
  'Ω': linearUnit('resistance', 1, 'Ω'),
  'kΩ': linearUnit('resistance', 1e3, 'Ω'),
  // Temperature (base: K)
  K: { dim: 'temperature', canonical: 'K', toBase: (v) => v, fromBase: (v) => v },
  '°C': { dim: 'temperature', canonical: 'K', toBase: (v) => v + 273.15, fromBase: (v) => v - 273.15 },
  '°F': { dim: 'temperature', canonical: 'K', toBase: (v) => (v - 32) * (5 / 9) + 273.15, fromBase: (v) => (v - 273.15) * (9 / 5) + 32 },
  // Angle (base: rad)
  rad: linearUnit('angle', 1, 'rad'),
  deg: linearUnit('angle', Math.PI / 180, 'rad'),
  // Data (base: B)
  B: linearUnit('data', 1, 'B'),
  KB: linearUnit('data', 1024, 'B'),
  MB: linearUnit('data', 1024 ** 2, 'B'),
  GB: linearUnit('data', 1024 ** 3, 'B'),
});

function lookupUnit(raw: string): UnitSpec | null {
  const cleaned = raw.trim().replace(/^deg\s*([CF])$/i, (_m, scale: string) => `°${scale.toUpperCase()}`);
  if (Object.hasOwn(UNIT_TABLE, cleaned)) return UNIT_TABLE[cleaned];
  const lower = cleaned.toLowerCase();
  for (const [key, spec] of Object.entries(UNIT_TABLE)) {
    if (key.length >= 2 && key.toLowerCase() === lower) return spec;
  }
  return null;
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return 'NaN';
  if (Math.abs(n) === 0) return '0';
  if (Math.abs(n) >= 1e7 || (Math.abs(n) < 1e-4 && Math.abs(n) > 0)) {
    return n.toExponential(4).replace(/\.?0+e/, 'e');
  }
  return Number(n.toPrecision(6)).toString();
}

function numbersAgree(expected: number, claimed: number, claimedRaw?: string): boolean {
  if (!Number.isFinite(expected) || !Number.isFinite(claimed)) return false;
  const diff = Math.abs(expected - claimed);
  if (diff <= 1e-9) return true;
  // Infer rounding precision from claimed string if plain decimal (e.g. "33.33" -> 0.0055 rounding tolerance)
  if (claimedRaw) {
    const clean = claimedRaw.trim().replace(/,/g, '');
    const decMatch = clean.match(/^[+-]?\d+(?:\.(\d+))?$/);
    if (decMatch) {
      const decimals = decMatch[1]?.length ?? 0;
      const halfUlp = 0.55 * Math.pow(10, -decimals);
      // Only allow integer rounding tolerance when decimals > 0 or value >= 10 and relative diff <= 2%
      if (decimals > 0 && diff <= halfUlp) return true;
    }
  }
  const scale = Math.max(Math.abs(expected), Math.abs(claimed), 1e-9);
  return diff / scale <= 0.015; // 1.5% relative tolerance for textbook rounded constants
}

// ---------------------------------------------------------------------------
// Prose Math, Percentage, Unit Conversion & Algebraic Claim Extraction
// ---------------------------------------------------------------------------

const PERCENT_PATTERN = /([+-]?\d+(?:\.\d+)?)\s*%\s+of\s+([+-]?\d[\d,]*(?:\.\d+)?)\s*(?:=|≈|\bis\b|\bequals\b)\s*([+-]?\d[\d,]*(?:\.\d+)?)/gi;

const UNIT_KEY_ALT = Object.keys(UNIT_TABLE)
  .sort((a, b) => b.length - a.length)
  .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');

const UNIT_CONV_PATTERN = new RegExp(
  `([+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?)\\s*(${UNIT_KEY_ALT})(?![a-zA-Z0-9_/])\\s*(?:=|≈)\\s*([+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?)\\s*(${UNIT_KEY_ALT})(?![a-zA-Z0-9_/])`,
  'g'
);

function extractVariableAssignments(text: string): Map<string, number> {
  const map = new Map<string, number>();
  const assignRe = /(?:^|[,;\s(]|=>|⇒|\bso\b|\bthus\b|\btherefore\b|\bwhere\b)\s*([a-zA-Z][a-zA-Z0-9_]{0,8})\s*=\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(?![a-zA-Z0-9_.])/gi;
  for (const m of text.matchAll(assignRe)) {
    const name = m[1];
    const val = Number(m[2]);
    if (!RESERVED_FORMULA_NAMES.has(name) && Number.isFinite(val)) {
      map.set(name, val);
    }
  }
  return map;
}

export function verifyMathInText(text: string): MathClaimCheck[] {
  const checks: MathClaimCheck[] = [];
  const seen = new Set<string>();
  const cleanedText = text.replace(/,/g, (m, offset, full) => {
    const prev = full[offset - 1] ?? '';
    const next = full.slice(offset + 1, offset + 5);
    return /\d/.test(prev) && /^\d{3}(?:\D|$)/.test(next) ? '' : m;
  });

  // 1. Percentage claims: "15% of 240 = 36" / "15% of 240 is 38"
  for (const match of cleanedText.matchAll(PERCENT_PATTERN)) {
    if (checks.length >= 16) break;
    const pct = Number(match[1]);
    const base = Number(match[2].replace(/,/g, ''));
    const claimed = Number(match[3].replace(/,/g, ''));
    if (!Number.isFinite(pct) || !Number.isFinite(base) || !Number.isFinite(claimed)) continue;
    const exprKey = `pct:${pct}:${base}:${claimed}`;
    if (seen.has(exprKey)) continue;
    seen.add(exprKey);
    const expected = (pct / 100) * base;
    const ok = numbersAgree(expected, claimed, match[3]);
    checks.push({
      expression: `${match[1]}% of ${match[2]}`,
      claimed: match[3],
      expected: formatNumber(expected),
      kind: 'percentage',
      status: ok ? 'verified' : 'check_math',
      detail: ok
        ? `Verified: ${match[1]}% of ${match[2]} = ${formatNumber(expected)}`
        : `Check math: ${match[1]}% of ${match[2]} evaluates to ${formatNumber(expected)}, but response claimed ${match[3]}`,
    });
  }

  // 2. Physical unit conversions: "120 km/h = 33.33 m/s", "5 kg = 50 m"
  for (const match of cleanedText.matchAll(UNIT_CONV_PATTERN)) {
    if (checks.length >= 16) break;
    const lhsVal = Number(match[1]);
    const lhsUnitRaw = match[2];
    const rhsVal = Number(match[3]);
    const rhsUnitRaw = match[4];
    if (lhsUnitRaw === rhsUnitRaw) continue;
    const lhsUnit = lookupUnit(lhsUnitRaw);
    const rhsUnit = lookupUnit(rhsUnitRaw);
    if (!lhsUnit || !rhsUnit) continue;
    const key = `unit:${lhsVal}${lhsUnitRaw}=${rhsVal}${rhsUnitRaw}`;
    if (seen.has(key)) continue;
    seen.add(key);

    if (lhsUnit.dim !== rhsUnit.dim) {
      checks.push({
        expression: `${match[1]} ${lhsUnitRaw}`,
        claimed: `${match[3]} ${rhsUnitRaw}`,
        expected: `incompatible dimensions (${lhsUnit.dim} vs ${rhsUnit.dim})`,
        unit: rhsUnitRaw,
        kind: 'unit_conversion',
        status: 'check_math',
        detail: `Check units: ${lhsUnitRaw} (${lhsUnit.dim}) cannot convert directly to ${rhsUnitRaw} (${rhsUnit.dim})`,
      });
      continue;
    }

    const expectedRhs = rhsUnit.fromBase(lhsUnit.toBase(lhsVal));
    const ok = numbersAgree(expectedRhs, rhsVal, match[3]);
    checks.push({
      expression: `${match[1]} ${lhsUnitRaw} → ${rhsUnitRaw}`,
      claimed: `${match[3]} ${rhsUnitRaw}`,
      expected: `${formatNumber(expectedRhs)} ${rhsUnitRaw}`,
      unit: rhsUnitRaw,
      kind: 'unit_conversion',
      status: ok ? 'verified' : 'check_math',
      detail: ok
        ? `Verified unit conversion: ${match[1]} ${lhsUnitRaw} ≈ ${formatNumber(expectedRhs)} ${rhsUnitRaw}`
        : `Check unit conversion: ${match[1]} ${lhsUnitRaw} is ${formatNumber(expectedRhs)} ${rhsUnitRaw}, not ${match[3]} ${rhsUnitRaw}`,
    });
  }

  // 3. Arithmetic & algebraic equations: mask already-verified % / unit conversion clauses, then split sentences/clauses
  const assignments = extractVariableAssignments(cleanedText);
  const assignObj = Object.fromEntries(assignments.entries());
  const equationSource = cleanedText
    .replace(PERCENT_PATTERN, ' ; ')
    .replace(UNIT_CONV_PATTERN, ' ; ');
  const segments = equationSource
    .split(/[\n;]|(?<!\d)\.(?!\d)|,\s+(?=[A-Za-z(0-9])|\s+\b(?:and|while|whereas|but)\b\s+/gi)
    .map((s) => s.trim())
    .filter((s) => s.includes('=') || s.includes('≈'));

  const PROBE_POINTS = [-2.3, -0.7, 0.5, 1.7, 3.1];

  for (const seg of segments) {
    if (checks.length >= 16) break;
    if (/[<>!=]=|===/.test(seg)) continue;
    // Strip leading prose words before the math expression starts
    const eqParts = seg.split(/\s*(?:=|≈)\s*/);
    if (eqParts.length < 2 || eqParts.length > 5) continue;

    // Trim prose prefix on first part and trailing unit/prose suffix on last part
    const trimMathLeft = (s: string): string => {
      // Keep trailing valid math substring
      const m = s.match(/([0-9a-zA-Z_πτ().+\-*/^%!×·÷\s]+)$/);
      if (!m) return '';
      let candidate = m[1].trim();
      // Drop leading English prose words ("is", "of", "Total", "yield") until remaining tokens form a valid formula AST
      const tokens = candidate.split(/\s+/);
      while (
        tokens.length > 1 &&
        /^[A-Za-z]+$/.test(tokens[0]) &&
        !parseFormulaAst(tokens.join(' '))
      ) {
        tokens.shift();
      }
      candidate = tokens.join(' ').trim();
      return candidate;
    };

    const trimMathRight = (s: string): { expr: string; trailingUnit?: string } => {
      const m = s.match(/^([0-9a-zA-Z_πτ().+\-*/^%!×·÷\s]+)/);
      if (!m) return { expr: '' };
      const tokens = m[1].trim().split(/\s+/);
      let trailingUnit: string | undefined;
      while (tokens.length > 1) {
        const last = tokens.at(-1)!;
        if (lookupUnit(last)) {
          trailingUnit = last;
          tokens.pop();
          break;
        }
        if (/^[A-Za-z]{2,}$/.test(last) && !Object.hasOwn(BUILTIN_CONSTANTS, last) && !assignments.has(last)) {
          tokens.pop();
        } else {
          break;
        }
      }
      return { expr: tokens.join(' ').trim(), trailingUnit };
    };

    for (let idx = 0; idx < eqParts.length - 1; idx++) {
      if (checks.length >= 16) break;
      const lhsStr = idx === 0 ? trimMathLeft(eqParts[idx]) : eqParts[idx].trim();
      const { expr: rhsStr, trailingUnit } = idx === eqParts.length - 2
        ? trimMathRight(eqParts[idx + 1])
        : { expr: eqParts[idx + 1].trim() };

      if (!lhsStr || !rhsStr || lhsStr.length > 140 || rhsStr.length > 140) continue;
      const lhsAst = parseFormulaAst(lhsStr);
      const rhsAst = parseFormulaAst(rhsStr);
      if (!lhsAst || !rhsAst) continue;

      const lhsVars = collectAstVariables(lhsAst);
      const rhsVars = collectAstVariables(rhsAst);
      const allVars = new Set([...lhsVars, ...rhsVars]);
      const hasCompound = astHasOperatorOrCall(lhsAst) || astHasOperatorOrCall(rhsAst);
      if (!hasCompound) continue;

      const dedupeKey = `eq:${lhsStr}=${rhsStr}`;
      if (seen.has(dedupeKey)) continue;

      // Case A: Pure numerical arithmetic (zero free variables)
      if (allVars.size === 0) {
        const lhsVal = evaluateAst(lhsAst);
        const rhsVal = evaluateAst(rhsAst);
        if (!Number.isFinite(lhsVal) || !Number.isFinite(rhsVal)) continue;
        seen.add(dedupeKey);
        const ok = numbersAgree(lhsVal, rhsVal, rhsStr);
        checks.push({
          expression: lhsStr,
          claimed: rhsStr,
          expected: formatNumber(lhsVal),
          ...(trailingUnit ? { unit: trailingUnit } : {}),
          kind: 'arithmetic',
          status: ok ? 'verified' : 'check_math',
          detail: ok
            ? `Verified calculation: ${lhsStr} = ${formatNumber(lhsVal)}`
            : `Check math: ${lhsStr} evaluates to ${formatNumber(lhsVal)}, but response states ${rhsStr}`,
        });
        continue;
      }

      // Case B: Variables present and all resolved by explicit assignments in context (e.g. "2x + 6 = 14, so x = 4")
      if (allVars.size <= 4 && [...allVars].every((v) => assignments.has(v))) {
        const lhsVal = evaluateAst(lhsAst, assignObj);
        const rhsVal = evaluateAst(rhsAst, assignObj);
        if (!Number.isFinite(lhsVal) || !Number.isFinite(rhsVal)) continue;
        seen.add(dedupeKey);
        const ok = numbersAgree(lhsVal, rhsVal, rhsStr);
        const bindings = [...allVars].map((v) => `${v}=${assignments.get(v)}`).join(', ');
        checks.push({
          expression: `${lhsStr} = ${rhsStr} (with ${bindings})`,
          claimed: formatNumber(rhsVal),
          expected: formatNumber(lhsVal),
          kind: 'algebra',
          status: ok ? 'verified' : 'check_math',
          detail: ok
            ? `Verified substitution (${bindings}): LHS = ${formatNumber(lhsVal)}, RHS = ${formatNumber(rhsVal)}`
            : `Check algebra (${bindings}): LHS evaluates to ${formatNumber(lhsVal)} ≠ RHS ${formatNumber(rhsVal)}`,
        });
        continue;
      }

      // Case C: Algebraic identity check when both sides are compound expressions over the same variables
      const sameVarSet =
        lhsVars.size >= 1 &&
        lhsVars.size <= 3 &&
        lhsVars.size === rhsVars.size &&
        [...lhsVars].every((v) => rhsVars.has(v));
      const bothCompound = astHasOperatorOrCall(lhsAst) && astHasOperatorOrCall(rhsAst);
      const identityCue = /\b(?:identit|simplif|expand|factor|equivalent)\w*\b/i.test(seg) || allVars.size >= 2;
      if (sameVarSet && bothCompound) {
        const varList = [...lhsVars];
        let validSamples = 0;
        let matchingSamples = 0;
        for (let pIdx = 0; pIdx < PROBE_POINTS.length; pIdx++) {
          const env: Record<string, number> = {};
          varList.forEach((v, vIdx) => {
            env[v] = PROBE_POINTS[(pIdx + vIdx * 2) % PROBE_POINTS.length] + vIdx * 0.37;
          });
          const lv = evaluateAst(lhsAst, env);
          const rv = evaluateAst(rhsAst, env);
          if (!Number.isFinite(lv) || !Number.isFinite(rv)) continue;
          validSamples++;
          if (Math.abs(lv - rv) <= 1e-6 * Math.max(1, Math.abs(lv), Math.abs(rv))) {
            matchingSamples++;
          }
        }
        if (validSamples >= 3) {
          if (matchingSamples === validSamples) {
            seen.add(dedupeKey);
            checks.push({
              expression: `${lhsStr} ≡ ${rhsStr}`,
              claimed: rhsStr,
              expected: lhsStr,
              kind: 'algebra',
              status: 'verified',
              detail: `Verified algebraic identity across ${validSamples} independent probe points.`,
            });
          } else if (identityCue && matchingSamples === 0) {
            seen.add(dedupeKey);
            checks.push({
              expression: `${lhsStr} = ${rhsStr}`,
              claimed: rhsStr,
              expected: `non-equivalent to ${lhsStr}`,
              kind: 'algebra',
              status: 'check_math',
              detail: `Check algebra: ${lhsStr} and ${rhsStr} disagree across substitution probe points.`,
            });
          }
        }
      }
    }
  }

  return checks;
}

// ---------------------------------------------------------------------------
// Cited Quote & Factual Claim Cross-Checker Against Retrieved Chunks
// ---------------------------------------------------------------------------

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'are', 'was', 'were', 'been', 'have', 'has', 'had',
  'not', 'but', 'what', 'when', 'where', 'which', 'who', 'whom', 'whose', 'why', 'how', 'can', 'could',
  'will', 'would', 'should', 'may', 'might', 'must', 'into', 'onto', 'upon', 'over', 'under', 'about',
  'than', 'then', 'them', 'they', 'their', 'there', 'here', 'such', 'only', 'also', 'very', 'more', 'most',
  'some', 'each', 'every', 'other', 'another', 'between', 'through', 'during', 'before', 'after', 'above',
  'below', 'because', 'while', 'does', 'did', 'its', 'your', 'our', 'these', 'those', 'both', 'just',
]);

function contentTokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((tok) => !STOP_WORDS.has(tok));
}

function normalizeWhitespace(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractQuotedSpans(text: string): string[] {
  const quotes: string[] = [];
  for (const m of text.matchAll(/(?:"([^"]{14,240})"|“([^”]{14,240})”)/g)) {
    const q = (m[1] || m[2] || '').trim();
    if (q.split(/\s+/).length >= 3) quotes.push(q);
  }
  return quotes.slice(0, 4);
}

export function verifyAnswerClaims(
  lesson: answer,
  options: {
    evidence?: EvidenceBundle;
    webSources?: ReadonlyArray<{ id?: string; title?: string; snippet?: string; excerpt?: string }>;
    scopedSourceCount?: number;
  } = {},
): ClaimVerificationReport {
  const checkedAt = Date.now();
  const evidenceByRef = new Map<string, string>();
  if (options.evidence?.items) {
    for (const item of options.evidence.items) {
      evidenceByRef.set(item.refId, `${item.chunk.filename} ${item.chunk.text}`);
    }
  }
  const webPool = (options.webSources ?? [])
    .map((src) => [src.title, src.snippet, src.excerpt].filter(Boolean).join(' '))
    .join('\n');

  // Collect all prose segments & citation claims from the structured answer
  const textBlocks: Array<{ target: string; text: string; citationIds: string[] }> = [
    { target: 'introduction', text: lesson.introduction, citationIds: lesson.citationIds ?? [] },
  ];

  lesson.sections.forEach((sec, sIdx) => {
    sec.blocks.forEach((blk, bIdx) => {
      const target = `section:${sIdx + 1}.block:${bIdx + 1}`;
      if (blk.type === 'paragraph' || blk.type === 'callout') {
        textBlocks.push({ target, text: blk.text, citationIds: blk.citationIds ?? [] });
      } else if (blk.type === 'list') {
        textBlocks.push({ target, text: blk.items.join('\n'), citationIds: blk.citationIds ?? [] });
      } else if (blk.type === 'example') {
        textBlocks.push({ target, text: `${blk.question}\n${blk.explanation}`, citationIds: blk.citationIds ?? [] });
      } else if (blk.type === 'table') {
        textBlocks.push({
          target,
          text: [blk.columns.join(' | '), ...blk.rows.map((r) => r.join(' | '))].join('\n'),
          citationIds: blk.citationIds ?? [],
        });
      }
    });
  });

  // 1. Run deterministic math, unit conversion, percentage, and algebra checks across all blocks
  const fullText = textBlocks.map((b) => b.text).join('\n');
  const mathChecks = verifyMathInText(fullText);

  // 2. Cross-check cited blocks & direct quotes against retrieved source chunks
  const claimChecks: FactualClaimCheck[] = [];
  const hasRetrievedEvidence = evidenceByRef.size > 0 || webPool.trim().length > 0;

  for (const blk of textBlocks) {
    if (claimChecks.length >= 20) break;
    const refs = blk.citationIds;
    const quotes = extractQuotedSpans(blk.text);
    if (!refs.length && !quotes.length) continue;

    const citedTexts = refs
      .map((id) => evidenceByRef.get(id) ?? '')
      .filter(Boolean);
    const supportCorpus = citedTexts.length
      ? citedTexts.join('\n')
      : webPool;

    if (!supportCorpus.trim()) {
      claimChecks.push({
        target: blk.target,
        excerpt: blk.text.slice(0, 140),
        citationIds: refs,
        groundingScore: 0,
        status: 'unverified',
        detail: refs.length
          ? `Referenced evidence (${refs.join(', ')}) was not found in active retrieved chunks.`
          : 'Direct quotation appears without retrieved source evidence.',
      });
      continue;
    }

    const claimTokens = contentTokens(blk.text);
    const supportSet = new Set(contentTokens(supportCorpus));
    const uniqueClaimTokens = [...new Set(claimTokens)];
    const matchedCount = uniqueClaimTokens.filter((tok) => supportSet.has(tok)).length;
    const lexicalOverlap = uniqueClaimTokens.length > 0
      ? matchedCount / Math.min(uniqueClaimTokens.length, 14)
      : 1;
    const groundingScore = Math.min(1, Number(lexicalOverlap.toFixed(2)));

    // If direct quotes exist, verify normalized substring or >= 70% quote-token overlap in cited chunk
    let quoteVerified: boolean | undefined;
    if (quotes.length > 0) {
      const normCorpus = normalizeWhitespace(supportCorpus);
      quoteVerified = quotes.every((q) => {
        const normQ = normalizeWhitespace(q);
        if (normQ && normCorpus.includes(normQ)) return true;
        const qTokens = [...new Set(contentTokens(q))];
        if (!qTokens.length) return true;
        const qHits = qTokens.filter((t) => supportSet.has(t)).length;
        return qHits / qTokens.length >= 0.7;
      });
    }

    const verified = groundingScore >= 0.25 && quoteVerified !== false;
    claimChecks.push({
      target: blk.target,
      excerpt: blk.text.replace(/\s+/g, ' ').trim().slice(0, 140),
      citationIds: refs,
      groundingScore,
      ...(quoteVerified !== undefined ? { quoteVerified } : {}),
      status: verified ? 'verified' : 'unverified',
      detail: verified
        ? `Grounded against ${refs.length ? refs.join(', ') : 'web research'} (${Math.round(groundingScore * 100)}% key-term match)`
        : quoteVerified === false
          ? 'Quoted text could not be confirmed verbatim in the cited source excerpt.'
          : `Low lexical overlap (${Math.round(groundingScore * 100)}%) between claim and cited source excerpt.`,
    });
  }

  // If scoped notebook sources were attached, check whether the answer cited any retrieved evidence
  const scopedCount = options.scopedSourceCount ?? 0;
  const totalCitationsUsed = textBlocks.reduce((acc, b) => acc + b.citationIds.length, 0);

  const mathFlagged = mathChecks.filter((m) => m.status === 'check_math').length;
  const mathVerified = mathChecks.filter((m) => m.status === 'verified').length;
  const claimsVerified = claimChecks.filter((c) => c.status === 'verified').length;
  const claimsUnverified = claimChecks.filter((c) => c.status === 'unverified').length;

  let overallStatus: VerificationStatus;
  let badgeLabel: ClaimVerificationReport['badgeLabel'];
  let summary: string;

  if (mathFlagged > 0) {
    overallStatus = 'check_math';
    badgeLabel = 'Check Math';
    summary = `${mathFlagged} calculation or unit discrepancy detected (${mathVerified} math check${mathVerified === 1 ? '' : 's'} passed).`;
  } else if (claimsUnverified > 0 && claimsVerified === 0) {
    overallStatus = 'unverified';
    badgeLabel = 'Unverified';
    summary = `${claimsUnverified} cited claim or quote could not be confirmed against retrieved source chunks.`;
  } else if ((scopedCount > 0 || hasRetrievedEvidence) && totalCitationsUsed === 0 && (options.evidence?.items.length ?? 0) > 0 && mathVerified === 0) {
    overallStatus = 'unverified';
    badgeLabel = 'Unverified';
    summary = 'Sources were retrieved for this turn, but the response did not anchor claims to source citations.';
  } else if (mathVerified > 0 || claimsVerified > 0) {
    overallStatus = 'verified';
    badgeLabel = 'Verified';
    const parts: string[] = [];
    if (claimsVerified > 0) parts.push(`${claimsVerified}/${claimChecks.length} cited claim${claimChecks.length === 1 ? '' : 's'} grounded`);
    if (mathVerified > 0) parts.push(`${mathVerified} calculation${mathVerified === 1 ? '' : 's'} verified`);
    summary = parts.join(' · ');
  } else {
    overallStatus = 'unverified';
    badgeLabel = 'Unverified';
    summary = 'General model synthesis without attached source citations or numerical equations to verify.';
  }

  return {
    overallStatus,
    badgeLabel,
    summary,
    checkedAt,
    mathChecks,
    claimChecks,
    stats: {
      mathTotal: mathChecks.length,
      mathVerified,
      mathFlagged,
      claimsTotal: claimChecks.length,
      claimsVerified,
      claimsUnverified,
    },
  };
}
