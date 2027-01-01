// Deterministic symbolic & numerical math engine for Math Lab.
// Everything is computed locally from parsed ASTs; nothing invents results.
// On unsupported or ill-formed input the engine throws MathEngineError.

export class MathEngineError extends Error {
  readonly code = 'invalid_math';
  constructor(message: string) {
    super(message);
    this.name = 'MathEngineError';
  }
}

export type MathExpr =
  | { kind: 'num'; value: number }
  | { kind: 'const'; name: 'pi' | 'e' }
  | { kind: 'var'; name: string }
  | { kind: 'add'; left: MathExpr; right: MathExpr }
  | { kind: 'sub'; left: MathExpr; right: MathExpr }
  | { kind: 'mul'; left: MathExpr; right: MathExpr }
  | { kind: 'div'; left: MathExpr; right: MathExpr }
  | { kind: 'pow'; base: MathExpr; exponent: MathExpr }
  | { kind: 'neg'; inner: MathExpr }
  | { kind: 'call'; name: string; args: MathExpr[] };

export type math_step = { title: string; detail: string };

export type math_result = {
  operation: string;
  summary: string;
  result: Record<string, unknown>;
  steps: math_step[];
};

type token = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };

const UNICODE_REPLACEMENTS: Record<string, string> = {
  '×': '*', '·': '*', '÷': '/', '−': '-', '–': '-', '^': '^', '²': '^2', '³': '^3',
  'π': 'pi', '√': 'sqrt', '∞': 'Infinity',
};

const normalize_input = (raw: string): string =>
  String(raw ?? '')
    .replace(/\s+/g, ' ')
    .replace(/[×·÷−–]/g, ch => UNICODE_REPLACEMENTS[ch] ?? ch)
    .replace(/π/g, 'pi')
    .replace(/([a-zA-Z0-9)])\s*\^\s*\{?([^{}\s]+)\}?/g, '$1^$2')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .trim();

const tokenize = (input: string): token[] => {
  const out: token[] = [];
  let i = 0;
  const s = input;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let start = i;
      let dots = 0;
      while (i < s.length && /[0-9.]/.test(s[i])) {
        if (s[i] === '.') dots++;
        i++;
      }
      const raw = s.slice(start, i);
      if (dots > 1 || raw === '.') throw new MathEngineError(`invalid number "${raw}"`);
      if (i < s.length && /[a-zA-Z]/.test(s[i]) && s[i] !== 'e' && s[i] !== 'E') {
        // allow 2x implicit multiplication without consuming the identifier
      } else if (s[i] === 'e' || s[i] === 'E') {
        const save = i;
        i++;
        if (s[i] === '+' || s[i] === '-') i++;
        const expStart = i;
        while (i < s.length && /[0-9]/.test(s[i])) i++;
        if (i === expStart) { i = save; } else {
          out.push({ t: 'num', v: Number(s.slice(start, i)) });
          continue;
        }
      }
      out.push({ t: 'num', v: Number(raw) });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let start = i;
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) i++;
      const name = s.slice(start, i);
      if (name === 'Infinity') throw new MathEngineError('infinite values are not supported');
      out.push({ t: 'id', v: name });
      continue;
    }
    if ('+-*/^(),'.includes(ch)) {
      out.push({ t: 'op', v: ch });
      i++;
      continue;
    }
    throw new MathEngineError(`unsupported character "${ch}"`);
  }
  return out;
};

const KNOWN_CONSTANTS = new Set(['pi', 'e']);
const FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'arcsin', 'arccos', 'arctan',
  'sinh', 'cosh', 'tanh', 'ln', 'log', 'log10', 'log2', 'exp', 'sqrt', 'cbrt', 'abs',
  'floor', 'ceil', 'round', 'sign', 'min', 'max',
]);
const CANONICAL_FN: Record<string, string> = {
  arcsin: 'asin', arccos: 'acos', arctan: 'atan', log: 'log10',
};

class Parser {
  private pos = 0;
  constructor(private readonly tokens: token[]) {}

  parse(): MathExpr {
    if (!this.tokens.length) throw new MathEngineError('empty expression');
    const expr = this.parse_add();
    if (this.pos < this.tokens.length) {
      const tok = this.tokens[this.pos];
      throw new MathEngineError(`unexpected "${tok.v}"`);
    }
    return expr;
  }

  private peek(): token | undefined { return this.tokens[this.pos]; }
  private take(): token | undefined { return this.tokens[this.pos++]; }
  private is_op(value: string): boolean {
    const tok = this.peek();
    return !!tok && tok.t === 'op' && tok.v === value;
  }
  private expect_op(value: string): void {
    if (!this.is_op(value)) throw new MathEngineError(`expected "${value}"`);
    this.pos++;
  }

  private parse_add(): MathExpr {
    let left = this.parse_mul();
    for (;;) {
      if (this.is_op('+')) { this.pos++; left = { kind: 'add', left, right: this.parse_mul() }; }
      else if (this.is_op('-')) { this.pos++; left = { kind: 'sub', left, right: this.parse_mul() }; }
      else return left;
    }
  }

  private starts_primary(): boolean {
    const tok = this.peek();
    if (!tok) return false;
    if (tok.t === 'num' || tok.t === 'id') return true;
    return tok.t === 'op' && tok.v === '(';
  }

  private parse_mul(): MathExpr {
    let left = this.parse_unary();
    for (;;) {
      if (this.is_op('*')) { this.pos++; left = { kind: 'mul', left, right: this.parse_unary() }; }
      else if (this.is_op('/')) { this.pos++; left = { kind: 'div', left, right: this.parse_unary() }; }
      else if (this.starts_primary()) { left = { kind: 'mul', left, right: this.parse_unary() }; }
      else return left;
    }
  }

  private parse_unary(): MathExpr {
    if (this.is_op('-')) { this.pos++; return { kind: 'neg', inner: this.parse_unary() }; }
    if (this.is_op('+')) { this.pos++; return this.parse_unary(); }
    return this.parse_power();
  }

  private parse_power(): MathExpr {
    const base = this.parse_primary();
    if (this.is_op('^')) {
      this.pos++;
      return { kind: 'pow', base, exponent: this.parse_unary() };
    }
    return base;
  }

  private parse_primary(): MathExpr {
    const tok = this.take();
    if (!tok) throw new MathEngineError('unexpected end of expression');
    if (tok.t === 'num') return { kind: 'num', value: tok.v };
    if (tok.t === 'op' && tok.v === '(') {
      const inner = this.parse_add();
      this.expect_op(')');
      return inner;
    }
    if (tok.t === 'id') {
      const lower = tok.v;
      if (FUNCTIONS.has(lower) || FUNCTIONS.has(lower.toLowerCase())) {
        const name = CANONICAL_FN[lower.toLowerCase()] ?? lower.toLowerCase();
        if (!this.is_op('(')) throw new MathEngineError(`function "${lower}" requires parentheses`);
        this.pos++;
        const args: MathExpr[] = [];
        if (!this.is_op(')')) {
          args.push(this.parse_add());
          while (this.is_op(',')) { this.pos++; args.push(this.parse_add()); }
        }
        this.expect_op(')');
        if (args.length < 1) throw new MathEngineError(`function "${lower}" needs an argument`);
        if ((name === 'min' || name === 'max') && args.length < 2) throw new MathEngineError(`function "${lower}" needs at least two arguments`);
        if (args.length > 1 && name !== 'min' && name !== 'max') throw new MathEngineError(`function "${lower}" accepts one argument`);
        return { kind: 'call', name, args };
      }
      if (KNOWN_CONSTANTS.has(lower)) return { kind: 'const', name: lower as 'pi' | 'e' };
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(lower)) throw new MathEngineError(`invalid identifier "${lower}"`);
      if (lower.length > 40) throw new MathEngineError('identifier too long');
      return { kind: 'var', name: lower };
    }
    throw new MathEngineError(`unexpected "${tok.v}"`);
  }
}

export const parse_expr = (raw: string): MathExpr => {
  const normalized = normalize_input(raw);
  if (!normalized) throw new MathEngineError('empty expression');
  if (normalized.length > 4000) throw new MathEngineError('expression is too long');
  return new Parser(tokenize(normalized)).parse();
};

// ---------- formatting ----------

const fmt_number = (value: number): string => {
  if (!Number.isFinite(value)) throw new MathEngineError('result is not a finite number');
  if (Object.is(value, -0) || Math.abs(value) < 1e-12) return '0';
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return String(value);
  const rounded = Number(value.toPrecision(12));
  return String(rounded);
};

const PRECEDENCE: Record<MathExpr['kind'], number> = {
  add: 1, sub: 1, mul: 2, div: 2, neg: 3, pow: 4, num: 5, const: 5, var: 5, call: 5,
};

export const format_expr = (expr: MathExpr, parent = 0): string => {
  const p = PRECEDENCE[expr.kind];
  let out: string;
  switch (expr.kind) {
    case 'num': out = fmt_number(expr.value); break;
    case 'const': out = expr.name === 'pi' ? 'pi' : 'e'; break;
    case 'var': out = expr.name; break;
    case 'add': out = `${format_expr(expr.left, 1)} + ${format_expr(expr.right, 1)}`; break;
    case 'sub': out = `${format_expr(expr.left, 1)} - ${format_expr(expr.right, 2)}`; break;
    case 'neg': out = `-${format_expr(expr.inner, 3)}`; break;
    case 'mul': out = `${format_expr(expr.left, 2)} * ${format_expr(expr.right, 2)}`; break;
    case 'div': out = `${format_expr(expr.left, 2)} / ${format_expr(expr.right, 3)}`; break;
    case 'pow': out = `${format_expr(expr.base, 5)}^${format_expr(expr.exponent, 4)}`; break;
    case 'call': out = `${expr.name}(${expr.args.map(arg => format_expr(arg, 0)).join(', ')})`; break;
  }
  return p < parent ? `(${out})` : out;
};

// ---------- evaluation ----------

const evaluate_call = (name: string, values: number[]): number => {
  const x = values[0];
  switch (name) {
    case 'sin': return Math.sin(x);
    case 'cos': return Math.cos(x);
    case 'tan': return Math.tan(x);
    case 'asin': return Math.asin(x);
    case 'acos': return Math.acos(x);
    case 'atan': return Math.atan(x);
    case 'sinh': return Math.sinh(x);
    case 'cosh': return Math.cosh(x);
    case 'tanh': return Math.tanh(x);
    case 'ln': if (x <= 0) throw new MathEngineError('ln is undefined for non-positive values'); return Math.log(x);
    case 'log10': if (x <= 0) throw new MathEngineError('log is undefined for non-positive values'); return Math.log10(x);
    case 'log2': if (x <= 0) throw new MathEngineError('log2 is undefined for non-positive values'); return Math.log2(x);
    case 'exp': return Math.exp(x);
    case 'sqrt': if (x < 0) throw new MathEngineError('sqrt is undefined for negative values'); return Math.sqrt(x);
    case 'cbrt': return Math.cbrt(x);
    case 'abs': return Math.abs(x);
    case 'floor': return Math.floor(x);
    case 'ceil': return Math.ceil(x);
    case 'round': return Math.round(x);
    case 'sign': return Math.sign(x);
    case 'min': return Math.min(...values);
    case 'max': return Math.max(...values);
    default: throw new MathEngineError(`unknown function "${name}"`);
  }
};

export const eval_expr = (expr: MathExpr, env: Record<string, number> = {}): number => {
  const run = (node: MathExpr): number => {
    switch (node.kind) {
      case 'num': return node.value;
      case 'const': return node.name === 'pi' ? Math.PI : Math.E;
      case 'var': {
        if (!(node.name in env)) throw new MathEngineError(`no value provided for "${node.name}"`);
        const value = env[node.name];
        if (!Number.isFinite(value)) throw new MathEngineError(`invalid value for "${node.name}"`);
        return value;
      }
      case 'neg': return -run(node.inner);
      case 'add': return run(node.left) + run(node.right);
      case 'sub': return run(node.left) - run(node.right);
      case 'mul': return run(node.left) * run(node.right);
      case 'div': {
        const den = run(node.right);
        if (Math.abs(den) < 1e-15) throw new MathEngineError('division by zero');
        return run(node.left) / den;
      }
      case 'pow': {
        const base = run(node.base);
        const exp = run(node.exponent);
        const value = Math.pow(base, exp);
        if (!Number.isFinite(value)) throw new MathEngineError('invalid exponentiation');
        return value;
      }
      case 'call': return evaluate_call(node.name, node.args.map(run));
    }
  };
  const value = run(expr);
  if (!Number.isFinite(value)) throw new MathEngineError('expression is not finite');
  return value;
};

export const list_variables = (expr: MathExpr): string[] => {
  const found = new Set<string>();
  const walk = (node: MathExpr): void => {
    if (node.kind === 'var') found.add(node.name);
    else if (node.kind === 'add' || node.kind === 'sub' || node.kind === 'mul' || node.kind === 'div') { walk(node.left); walk(node.right); }
    else if (node.kind === 'neg') walk(node.inner);
    else if (node.kind === 'pow') { walk(node.base); walk(node.exponent); }
    else if (node.kind === 'call') node.args.forEach(walk);
  };
  walk(expr);
  return [...found].sort();
};

export const depends_on = (expr: MathExpr, name: string): boolean => list_variables(expr).includes(name);

// ---------- simplification ----------

const key_of = (expr: MathExpr): string => {
  switch (expr.kind) {
    case 'num': return `n:${expr.value}`;
    case 'const': return `c:${expr.name}`;
    case 'var': return `v:${expr.name}`;
    case 'add': return `a(${key_of(expr.left)},${key_of(expr.right)})`;
    case 'sub': return `s(${key_of(expr.left)},${key_of(expr.right)})`;
    case 'mul': return `m(${key_of(expr.left)},${key_of(expr.right)})`;
    case 'div': return `d(${key_of(expr.left)},${key_of(expr.right)})`;
    case 'pow': return `p(${key_of(expr.base)},${key_of(expr.exponent)})`;
    case 'neg': return `-(${key_of(expr.inner)})`;
    case 'call': return `f:${expr.name}(${expr.args.map(key_of).join(',')})`;
  }
};

type term_factor = { expr: MathExpr; exp: number };
type term = { coeff: number; factors: Map<string, term_factor> };
const MAX_TERMS = 320;

const make_term = (coeff: number, factors: Map<string, term_factor> = new Map()): term => ({ coeff, factors });

const term_factor_key = (t: term): string => {
  const parts = [...t.factors.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  return parts.map(([key, value]) => `${key}^${value.exp}`).join('*') || '1';
};

const mul_factor_maps = (a: Map<string, term_factor>, b: Map<string, term_factor>): Map<string, term_factor> => {
  const out = new Map(a);
  for (const [key, value] of b) {
    const existing = out.get(key);
    if (existing) out.set(key, { expr: existing.expr, exp: existing.exp + value.exp });
    else out.set(key, value);
  }
  return out;
};

const terms_mul = (a: term[], b: term[], depth = 0): term[] => {
  if (depth > 40) throw new MathEngineError('expression is too deeply nested');
  if (a.length * b.length > MAX_TERMS) throw new MathEngineError('expression expansion is too large');
  const out: term[] = [];
  for (const x of a) for (const y of b) {
    if (Math.abs(x.coeff * y.coeff) < 1e-15) continue;
    out.push({ coeff: x.coeff * y.coeff, factors: mul_factor_maps(x.factors, y.factors) });
    if (out.length > MAX_TERMS) throw new MathEngineError('expression expansion is too large');
  }
  return out;
};

const combine_terms = (terms: term[]): term[] => {
  const map = new Map<string, term>();
  for (const item of terms) {
    if (Math.abs(item.coeff) < 1e-12) continue;
    const key = term_factor_key(item);
    const existing = map.get(key);
    if (existing) existing.coeff += item.coeff;
    else map.set(key, { coeff: item.coeff, factors: new Map(item.factors) });
  }
  return [...map.values()].filter(item => Math.abs(item.coeff) >= 1e-12);
};

const numeric_value_of = (expr: MathExpr): number | null => {
  if (list_variables(expr).length > 0) return null;
  try {
    const value = eval_expr(expr, {});
    return Number.isFinite(value) ? value : null;
  } catch { return null; }
};

const terms_of = (expr: MathExpr): term[] => {
  switch (expr.kind) {
    case 'num': return Math.abs(expr.value) < 1e-15 ? [] : [make_term(expr.value)];
    case 'const': return [make_term(1, new Map([[key_of(expr), { expr, exp: 1 }]]))];
    case 'var': return [make_term(1, new Map([[key_of(expr), { expr, exp: 1 }]]))];
    case 'neg': return terms_of(expr.inner).map(item => ({ coeff: -item.coeff, factors: new Map(item.factors) }));
    case 'add': return combine_terms([...terms_of(expr.left), ...terms_of(expr.right)]);
    case 'sub': return combine_terms([...terms_of(expr.left), ...terms_of(expr.right).map(item => ({ coeff: -item.coeff, factors: new Map(item.factors) }))]);
    case 'mul': return combine_terms(terms_mul(terms_of(expr.left), terms_of(expr.right)));
    case 'div': {
      const denValue = numeric_value_of(expr.right);
      if (denValue !== null) {
        if (Math.abs(denValue) < 1e-15) throw new MathEngineError('division by zero');
        return terms_of(expr.left).map(item => ({ coeff: item.coeff / denValue, factors: new Map(item.factors) }));
      }
      return combine_terms(terms_mul(terms_of(expr.left), terms_of({ kind: 'pow', base: expr.right, exponent: { kind: 'num', value: -1 } })));
    }
    case 'pow': {
      const expValue = numeric_value_of(expr.exponent);
      if (expValue !== null && Math.abs(expValue - Math.round(expValue)) < 1e-12 && Math.abs(expValue) <= 12) {
        const n = Math.round(expValue);
        if (n === 0) {
          // 0^0 stays undefined only for numeric zero bases; symbolic bases simplify to 1.
          const baseValue = numeric_value_of(expr.base);
          if (baseValue !== null && Math.abs(baseValue) < 1e-15) throw new MathEngineError('0^0 is undefined');
          return [make_term(1)];
        }
        const baseTerms = terms_of(expr.base);
        if (n < 0) {
          const single = baseTerms.length === 1 && baseTerms[0].factors.size === 1 ? baseTerms[0] : null;
          if (single) {
            const [[key, factor]] = [...single.factors.entries()];
            const outCoeff = Math.pow(single.coeff, n);
            return [make_term(outCoeff, new Map([[key, { expr: factor.expr, exp: factor.exp * n }]]))];
          }
          const baseExpr = build_from_terms(baseTerms);
          return [make_term(1, new Map([[key_of(baseExpr), { expr: baseExpr, exp: n }]]))];
        }
        let acc: term[] = [make_term(1)];
        for (let i = 0; i < n; i++) acc = terms_mul(acc, baseTerms);
        return combine_terms(acc);
      }
      const baseTerms = terms_of(expr.base);
      const single = baseTerms.length === 1 && baseTerms[0].factors.size === 1 ? baseTerms[0] : null;
      if (single && expValue !== null) {
        const [[key, factor]] = [...single.factors.entries()];
        return [make_term(Math.pow(single.coeff, expValue), new Map([[key, { expr: factor.expr, exp: factor.exp * expValue }]]))];
      }
      return [make_term(1, new Map([[key_of(expr), { expr, exp: 1 }]]))];
    }
    case 'call': {
      const concrete = expr.args.map(numeric_value_of);
      if (concrete.every((value): value is number => value !== null)) {
        const value = evaluate_call(expr.name, concrete);
        return Math.abs(value) < 1e-15 ? [] : [make_term(value)];
      }
      const args = expr.args.map(arg => simplify_expr(arg));
      const rebuilt: MathExpr = { kind: 'call', name: expr.name, args };
      return [make_term(1, new Map([[key_of(rebuilt), { expr: rebuilt, exp: 1 }]]))];
    }
  }
};

const build_term_expr = (item: term): MathExpr => {
  const parts: MathExpr[] = [];
  const coeff = item.coeff;
  const absCoeff = Math.abs(coeff);
  const factors = [...item.factors.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, value]) => {
    if (Math.abs(value.exp - 1) < 1e-12) return value.expr;
    return { kind: 'pow', base: value.expr, exponent: { kind: 'num', value: value.exp } } as MathExpr;
  });
  if (!factors.length) return { kind: 'num', value: coeff };
  if (Math.abs(absCoeff - 1) > 1e-12) parts.push({ kind: 'num', value: absCoeff });
  parts.push(...factors);
  let product = parts[0];
  for (let i = 1; i < parts.length; i++) product = { kind: 'mul', left: product, right: parts[i] };
  if (coeff < 0 && item.factors.size > 0) return { kind: 'neg', inner: product };
  if (coeff < 0) return { kind: 'num', value: coeff };
  return product;
};

const term_degree = (item: term): number => {
  let degree = 0;
  for (const [key, value] of item.factors) if (key.startsWith('v:')) degree += value.exp;
  return degree;
};

const build_from_terms = (terms: term[]): MathExpr => {
  const cleaned = combine_terms(terms);
  if (!cleaned.length) return { kind: 'num', value: 0 };
  const sorted = [...cleaned].sort((a, b) => term_degree(b) - term_degree(a) || term_factor_key(a).localeCompare(term_factor_key(b)));
  const exprs = sorted.map(build_term_expr);
  let acc = exprs[0];
  for (let i = 1; i < exprs.length; i++) acc = { kind: 'add', left: acc, right: exprs[i] };
  return acc;
};

const simplify_basic = (expr: MathExpr): MathExpr => {
  switch (expr.kind) {
    case 'num': case 'const': case 'var': return expr;
    case 'neg': {
      const inner = simplify_basic(expr.inner);
      if (inner.kind === 'num') return { kind: 'num', value: -inner.value };
      if (inner.kind === 'neg') return inner.inner;
      return { kind: 'neg', inner };
    }
    case 'add': {
      const left = simplify_basic(expr.left), right = simplify_basic(expr.right);
      if (left.kind === 'num' && right.kind === 'num') return { kind: 'num', value: left.value + right.value };
      if (left.kind === 'num' && left.value === 0) return right;
      if (right.kind === 'num' && right.value === 0) return left;
      return { kind: 'add', left, right };
    }
    case 'sub': {
      const left = simplify_basic(expr.left), right = simplify_basic(expr.right);
      if (left.kind === 'num' && right.kind === 'num') return { kind: 'num', value: left.value - right.value };
      if (right.kind === 'num' && right.value === 0) return left;
      return { kind: 'sub', left, right };
    }
    case 'mul': {
      const left = simplify_basic(expr.left), right = simplify_basic(expr.right);
      if (left.kind === 'num' && right.kind === 'num') return { kind: 'num', value: left.value * right.value };
      if ((left.kind === 'num' && left.value === 0) || (right.kind === 'num' && right.value === 0)) return { kind: 'num', value: 0 };
      if (left.kind === 'num' && left.value === 1) return right;
      if (right.kind === 'num' && right.value === 1) return left;
      return { kind: 'mul', left, right };
    }
    case 'div': {
      const left = simplify_basic(expr.left), right = simplify_basic(expr.right);
      if (right.kind === 'num') {
        if (right.value === 0) throw new MathEngineError('division by zero');
        if (left.kind === 'num') return { kind: 'num', value: left.value / right.value };
        if (right.value === 1) return left;
      }
      return { kind: 'div', left, right };
    }
    case 'pow': {
      const base = simplify_basic(expr.base), exponent = simplify_basic(expr.exponent);
      if (base.kind === 'num' && exponent.kind === 'num') {
        const value = Math.pow(base.value, exponent.value);
        if (!Number.isFinite(value)) throw new MathEngineError('invalid exponentiation');
        return { kind: 'num', value };
      }
      if (exponent.kind === 'num' && exponent.value === 1) return base;
      if (exponent.kind === 'num' && exponent.value === 0) return { kind: 'num', value: 1 };
      return { kind: 'pow', base, exponent };
    }
    case 'call': {
      const args = expr.args.map(simplify_basic);
      const values = args.map(numeric_value_of);
      if (values.every((value): value is number => value !== null)) {
        return { kind: 'num', value: evaluate_call(expr.name, values) };
      }
      return { kind: 'call', name: expr.name, args };
    }
  }
};

export const simplify_expr = (expr: MathExpr): MathExpr => {
  try {
    const expanded = build_from_terms(terms_of(expr));
    return expanded;
  } catch (err) {
    if (err instanceof MathEngineError && /expansion|deeply/.test(err.message)) return simplify_basic(expr);
    throw err;
  }
};

// ---------- differentiation ----------

const deriv_call = (name: string, arg: MathExpr): MathExpr => {
  const v: MathExpr = { kind: 'var', name: '__arg' };
  const rewrite = (node: MathExpr): MathExpr => {
    if (node.kind === 'var' && node.name === '__arg') return arg;
    if (node.kind === 'add') return { kind: 'add', left: rewrite(node.left), right: rewrite(node.right) };
    if (node.kind === 'sub') return { kind: 'sub', left: rewrite(node.left), right: rewrite(node.right) };
    if (node.kind === 'mul') return { kind: 'mul', left: rewrite(node.left), right: rewrite(node.right) };
    if (node.kind === 'div') return { kind: 'div', left: rewrite(node.left), right: rewrite(node.right) };
    if (node.kind === 'pow') return { kind: 'pow', base: rewrite(node.base), exponent: rewrite(node.exponent) };
    if (node.kind === 'neg') return { kind: 'neg', inner: rewrite(node.inner) };
    if (node.kind === 'call') return { kind: 'call', name: node.name, args: node.args.map(rewrite) };
    return node;
  };
  const num = (value: number): MathExpr => ({ kind: 'num', value });
  let template: MathExpr;
  switch (name) {
    case 'sin': template = { kind: 'call', name: 'cos', args: [v] }; break;
    case 'cos': template = { kind: 'neg', inner: { kind: 'call', name: 'sin', args: [v] } }; break;
    case 'tan': template = { kind: 'div', left: num(1), right: { kind: 'pow', base: { kind: 'call', name: 'cos', args: [v] }, exponent: num(2) } }; break;
    case 'asin': template = { kind: 'div', left: num(1), right: { kind: 'call', name: 'sqrt', args: [{ kind: 'sub', left: num(1), right: { kind: 'pow', base: v, exponent: num(2) } }] } }; break;
    case 'acos': template = { kind: 'neg', inner: { kind: 'div', left: num(1), right: { kind: 'call', name: 'sqrt', args: [{ kind: 'sub', left: num(1), right: { kind: 'pow', base: v, exponent: num(2) } }] } } }; break;
    case 'atan': template = { kind: 'div', left: num(1), right: { kind: 'add', left: num(1), right: { kind: 'pow', base: v, exponent: num(2) } } }; break;
    case 'sinh': template = { kind: 'call', name: 'cosh', args: [v] }; break;
    case 'cosh': template = { kind: 'call', name: 'sinh', args: [v] }; break;
    case 'tanh': template = { kind: 'div', left: num(1), right: { kind: 'pow', base: { kind: 'call', name: 'cosh', args: [v] }, exponent: num(2) } }; break;
    case 'ln': template = { kind: 'div', left: num(1), right: v }; break;
    case 'log10': template = { kind: 'div', left: num(1), right: { kind: 'mul', left: v, right: { kind: 'call', name: 'ln', args: [num(10)] } } }; break;
    case 'log2': template = { kind: 'div', left: num(1), right: { kind: 'mul', left: v, right: { kind: 'call', name: 'ln', args: [num(2)] } } }; break;
    case 'exp': template = { kind: 'call', name: 'exp', args: [v] }; break;
    case 'sqrt': template = { kind: 'div', left: num(1), right: { kind: 'mul', left: num(2), right: { kind: 'call', name: 'sqrt', args: [v] } } }; break;
    case 'cbrt': template = { kind: 'div', left: num(1), right: { kind: 'mul', left: num(3), right: { kind: 'pow', base: { kind: 'call', name: 'cbrt', args: [v] }, exponent: num(2) } } }; break;
    case 'abs': template = { kind: 'div', left: v, right: { kind: 'call', name: 'abs', args: [v] } }; break;
    default: throw new MathEngineError(`derivative of "${name}" is not supported`);
  }
  return rewrite(template);
};

export const differentiate = (expr: MathExpr, variable: string): MathExpr => {
  const key = `v:${variable}`;
  const d = (node: MathExpr): MathExpr => {
    switch (node.kind) {
      case 'num': return { kind: 'num', value: 0 };
      case 'const': return { kind: 'num', value: 0 };
      case 'var': return { kind: 'num', value: node.name === variable ? 1 : 0 };
      case 'neg': return { kind: 'neg', inner: d(node.inner) };
      case 'add': return { kind: 'add', left: d(node.left), right: d(node.right) };
      case 'sub': return { kind: 'sub', left: d(node.left), right: d(node.right) };
      case 'mul': {
        const left = node.left, right = node.right;
        if (!depends_on(left, variable) && !depends_on(right, variable)) return { kind: 'num', value: 0 };
        return {
          kind: 'add',
          left: { kind: 'mul', left: d(left), right },
          right: { kind: 'mul', left, right: d(right) },
        };
      }
      case 'div': {
        const u = node.left, v = node.right;
        if (!depends_on(v, variable)) {
          return { kind: 'div', left: d(u), right: v };
        }
        if (!depends_on(u, variable)) {
          return { kind: 'neg', inner: { kind: 'div', left: { kind: 'mul', left: u, right: d(v) }, right: { kind: 'pow', base: v, exponent: { kind: 'num', value: 2 } } } };
        }
        return {
          kind: 'div',
          left: {
            kind: 'sub',
            left: { kind: 'mul', left: d(u), right: v },
            right: { kind: 'mul', left: u, right: d(v) },
          },
          right: { kind: 'pow', base: v, exponent: { kind: 'num', value: 2 } },
        };
      }
      case 'pow': {
        const base = node.base, exponent = node.exponent;
        const baseHas = depends_on(base, variable);
        const expHas = depends_on(exponent, variable);
        if (!baseHas && !expHas) return { kind: 'num', value: 0 };
        if (!expHas) {
          return {
            kind: 'mul',
            left: { kind: 'mul', left: exponent, right: { kind: 'pow', base, exponent: { kind: 'sub', left: exponent, right: { kind: 'num', value: 1 } } } },
            right: d(base),
          };
        }
        if (!baseHas) {
          return {
            kind: 'mul',
            left: { kind: 'mul', left: node, right: { kind: 'call', name: 'ln', args: [base] } },
            right: d(exponent),
          };
        }
        return {
          kind: 'mul',
          left: node,
          right: {
            kind: 'add',
            left: { kind: 'mul', left: d(exponent), right: { kind: 'call', name: 'ln', args: [base] } },
            right: { kind: 'mul', left: exponent, right: { kind: 'div', left: d(base), right: base } },
          },
        };
      }
      case 'call': {
        if (node.args.length !== 1) throw new MathEngineError(`derivative of ${node.name} is not supported`);
        const arg = node.args[0];
        if (!depends_on(arg, variable)) return { kind: 'num', value: 0 };
        return { kind: 'mul', left: deriv_call(node.name, arg), right: d(arg) };
      }
    }
  };
  void key;
  return simplify_expr(d(expr));
};

// ---------- polynomial helpers ----------

export const poly_coefficients = (expr: MathExpr, variable: string): Map<number, number> | null => {
  let terms: term[];
  try { terms = terms_of(expr); } catch { return null; }
  const coeffs = new Map<number, number>();
  for (const item of terms) {
    let coeff = item.coeff;
    let degree = 0;
    for (const [key, factor] of item.factors) {
      if (key === `v:${variable}`) {
        if (!Number.isInteger(factor.exp) || factor.exp < 0) return null;
        degree += factor.exp;
        continue;
      }
      if (depends_on(factor.expr, variable)) return null;
      const value = (() => { try { return eval_expr(factor.expr, {}); } catch { return null; } })();
      if (value === null) return null;
      const powered = Math.pow(value, factor.exp);
      if (!Number.isFinite(powered)) return null;
      coeff *= powered;
    }
    coeffs.set(degree, (coeffs.get(degree) ?? 0) + coeff);
  }
  return coeffs;
};

const polynomial_expr = (coeffs: Map<number, number>, variable: string): MathExpr => {
  const terms: term[] = [];
  for (const [degree, coeff] of coeffs) {
    if (Math.abs(coeff) < 1e-12) continue;
    if (degree === 0) terms.push(make_term(coeff));
    else {
      const factors = new Map<string, term_factor>();
      const varExpr: MathExpr = { kind: 'var', name: variable };
      factors.set(`v:${variable}`, { expr: varExpr, exp: degree });
      terms.push(make_term(coeff, factors));
    }
  }
  return build_from_terms(terms);
};

// ---------- operations ----------

export type solve_result = {
  kind: 'linear' | 'quadratic' | 'polynomial' | 'numeric' | 'identity' | 'contradiction';
  variable: string;
  roots: { value: string; numeric: number | null; complex: boolean }[];
  steps: math_step[];
};

const bisect_root = (f: (x: number) => number, a: number, b: number): number => {
  let left = a, right = b;
  let fa = f(left), fb = f(right);
  for (let i = 0; i < 120; i++) {
    const mid = (left + right) / 2;
    let fm: number;
    try { fm = f(mid); } catch { return mid; }
    if (!Number.isFinite(fm)) return mid;
    if (Math.abs(fm) < 1e-12 || Math.abs(right - left) < 1e-12) return mid;
    if (fa * fm <= 0) { right = mid; fb = fm; }
    else { left = mid; fa = fm; }
  }
  return (left + right) / 2;
};

const numeric_roots = (expr: MathExpr, variable: string, on_side: MathExpr): number[] => {
  const f = (x: number): number => { try { return eval_expr(on_side, { [variable]: x }); } catch { return NaN; } };
  const roots: number[] = [];
  const push = (root: number) => {
    if (!Number.isFinite(root)) return;
    if (roots.some(existing => Math.abs(existing - root) < 1e-6)) return;
    roots.push(root);
  };
  const steps = 4000;
  const min = -60, max = 60;
  let prevX = min, prevV = f(prevX);
  for (let i = 1; i <= steps; i++) {
    const x = min + ((max - min) * i) / steps;
    const v = f(x);
    if (Number.isFinite(v) && Math.abs(v) < 1e-9) push(x);
    if (Number.isFinite(prevV) && Number.isFinite(v) && prevV * v < 0) {
      push(bisect_root(f, prevX, x));
    }
    prevX = x;
    prevV = v;
  }
  // refine with Newton when a derivative is available
  for (let i = 0; i < roots.length; i++) {
    let x = roots[i];
    for (let k = 0; k < 12; k++) {
      try {
        const fx = eval_expr(on_side, { [variable]: x });
        const d = differentiate(on_side, variable);
        const dfx = eval_expr(d, { [variable]: x });
        if (Math.abs(dfx) < 1e-12) break;
        const next = x - fx / dfx;
        if (!Number.isFinite(next)) break;
        if (Math.abs(next - x) < 1e-12) { x = next; break; }
        x = next;
      } catch { break; }
    }
    const fx = f(x);
    if (Number.isFinite(fx) && Math.abs(fx) < 1e-6) roots[i] = x;
  }
  void expr;
  return roots.sort((a, b) => a - b);
};

export const solve_equation = (equation: string, variableHint?: string): solve_result => {
  const raw = normalize_input(equation);
  if (!raw) throw new MathEngineError('empty equation');
  const parts = raw.split('=');
  if (parts.length > 2) throw new MathEngineError('use a single "=" in an equation');
  const lhs = parse_expr(parts[0]);
  const rhs = parts.length === 2 ? parse_expr(parts[1]) : { kind: 'num', value: 0 } as MathExpr;
  const steps: math_step[] = [];
  steps.push({ title: 'Start from the equation', detail: `${format_expr(lhs)} = ${format_expr(rhs)}` });
  const moved: MathExpr = { kind: 'sub', left: lhs, right: rhs };
  const simplified = simplify_expr(moved);
  steps.push({ title: 'Move every term to one side', detail: `${format_expr(simplified)} = 0` });
  const vars = list_variables(simplified);
  let variable = variableHint?.trim();
  if (variable) {
    if (!vars.includes(variable)) throw new MathEngineError(`variable "${variable}" does not appear in the equation`);
  } else if (vars.length === 1) variable = vars[0];
  else if (vars.length === 0) {
    const value = eval_expr(simplified, {});
    if (Math.abs(value) < 1e-12) {
      steps.push({ title: 'Analyse the result', detail: 'Both sides simplify to the same value, so every value satisfies the equation.' });
      return { kind: 'identity', variable: 'x', roots: [], steps };
    }
    steps.push({ title: 'Analyse the result', detail: `The equation simplifies to ${fmt_number(value)} = 0, which is false.` });
    return { kind: 'contradiction', variable: 'x', roots: [], steps };
  } else throw new MathEngineError(`equation has multiple variables (${vars.join(', ')}); specify one variable`);
  const v = variable as string;
  const coeffs = poly_coefficients(simplified, v);
  if (coeffs) {
    const trimmed = new Map([...coeffs.entries()].filter(([, c]) => Math.abs(c) >= 1e-12));
    const degrees = [...trimmed.keys()].sort((a, b) => b - a);
    const degree = degrees.length ? degrees[0] : 0;
    if (degree === 0) {
      const c = trimmed.get(0) ?? 0;
      if (Math.abs(c) < 1e-12) return { kind: 'identity', variable: v, roots: [], steps };
      steps.push({ title: 'Analyse the result', detail: `There is no ${v} term, so the equation is a contradiction.` });
      return { kind: 'contradiction', variable: v, roots: [], steps };
    }
    if (degree === 1) {
      const a = trimmed.get(1) ?? 0, b = trimmed.get(0) ?? 0;
      steps.push({ title: 'Recognise a linear equation', detail: `${format_expr(polynomial_expr(trimmed, v))} = 0` });
      steps.push({ title: 'Isolate the variable', detail: `${v} = -(${fmt_number(b)}) / (${fmt_number(a)})` });
      const root = -b / a;
      steps.push({ title: 'Simplify', detail: `${v} = ${fmt_number(root)}` });
      return { kind: 'linear', variable: v, roots: [{ value: fmt_number(root), numeric: root, complex: false }], steps };
    }
    if (degree === 2) {
      const a = trimmed.get(2) ?? 0, b = trimmed.get(1) ?? 0, c = trimmed.get(0) ?? 0;
      steps.push({ title: 'Recognise a quadratic equation', detail: `${fmt_number(a)}${v}^2 + ${fmt_number(b)}${v} + ${fmt_number(c)} = 0` });
      const disc = b * b - 4 * a * c;
      steps.push({ title: 'Compute the discriminant', detail: `Δ = b^2 - 4ac = (${fmt_number(b)})^2 - 4(${fmt_number(a)})(${fmt_number(c)}) = ${fmt_number(disc)}` });
      if (disc > 1e-12) {
        const r1 = (-b - Math.sqrt(disc)) / (2 * a), r2 = (-b + Math.sqrt(disc)) / (2 * a);
        steps.push({ title: 'Apply the quadratic formula', detail: `${v} = (-b ± √Δ) / (2a)` });
        const sorted = [Math.min(r1, r2), Math.max(r1, r2)].map(value => ({ value: fmt_number(value), numeric: value, complex: false }));
        steps.push({ title: 'Write both real roots', detail: `${v} = ${sorted[0].value} or ${v} = ${sorted[1].value}` });
        return { kind: 'quadratic', variable: v, roots: sorted, steps };
      }
      if (Math.abs(disc) <= 1e-12) {
        const root = -b / (2 * a);
        steps.push({ title: 'Discriminant is zero', detail: 'There is one repeated real root.' });
        steps.push({ title: 'Solve', detail: `${v} = -b / (2a) = ${fmt_number(root)}` });
        return { kind: 'quadratic', variable: v, roots: [{ value: fmt_number(root), numeric: root, complex: false }], steps };
      }
      const real = -b / (2 * a), imag = Math.sqrt(-disc) / (2 * a);
      const re = fmt_number(real), im = fmt_number(Math.abs(imag));
      steps.push({ title: 'Discriminant is negative', detail: `The roots are complex conjugates: ${v} = ${re} ± ${im}i` });
      return {
        kind: 'quadratic', variable: v,
        roots: [
          { value: `${re} - ${im}i`, numeric: real, complex: true },
          { value: `${re} + ${im}i`, numeric: real, complex: true },
        ],
        steps,
      };
    }
    steps.push({ title: 'Solve the degree-' + degree + ' polynomial', detail: 'Look for sign changes and refine each real root numerically.' });
    const roots = numeric_roots(simplified, v, simplified);
    for (const root of roots) steps.push({ title: 'Verified root', detail: `${v} ≈ ${fmt_number(root)}` });
    if (!roots.length) steps.push({ title: 'No real roots found', detail: 'No sign changes were detected on [-60, 60].' });
    return { kind: 'polynomial', variable: v, roots: roots.map(root => ({ value: fmt_number(root), numeric: root, complex: false })), steps };
  }
  steps.push({ title: 'Solve numerically', detail: 'The equation is not polynomial; scan for sign changes and refine with Newton\'s method.' });
  const roots = numeric_roots(simplified, v, simplified);
  for (const root of roots) steps.push({ title: 'Verified root', detail: `${v} ≈ ${fmt_number(root)}` });
  if (!roots.length) throw new MathEngineError('no real solution was found within [-60, 60]');
  return { kind: 'numeric', variable: v, roots: roots.map(root => ({ value: fmt_number(root), numeric: root, complex: false })), steps };
};

// ---------- linear systems ----------

type matrix = number[][];

const matrix_to_text = (m: matrix): string => m.map(row => '[' + row.map(value => fmt_number(value)).join(', ') + ']').join('\n');

const rref_with_steps = (input: matrix, maxSteps = 24): { rref: matrix; rank: number; steps: math_step[] } => {
  const rows = input.length, cols = input[0]?.length ?? 0;
  const m = input.map(row => [...row]);
  const steps: math_step[] = [];
  let pivotRow = 0, rank = 0;
  for (let col = 0; col < cols && pivotRow < rows; col++) {
    let best = pivotRow;
    for (let r = pivotRow + 1; r < rows; r++) if (Math.abs(m[r][col]) > Math.abs(m[best][col])) best = r;
    if (Math.abs(m[best][col]) < 1e-12) continue;
    if (best !== pivotRow) {
      [m[pivotRow], m[best]] = [m[best], m[pivotRow]];
      steps.push({ title: `Swap R${pivotRow + 1} ↔ R${best + 1}`, detail: matrix_to_text(m) });
    }
    const pivot = m[pivotRow][col];
    if (Math.abs(pivot - 1) > 1e-12) {
      for (let c = 0; c < cols; c++) m[pivotRow][c] /= pivot;
      steps.push({ title: `Divide R${pivotRow + 1} by ${fmt_number(pivot)}`, detail: matrix_to_text(m) });
    }
    for (let r = 0; r < rows; r++) {
      if (r === pivotRow) continue;
      const factor = m[r][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let c = 0; c < cols; c++) m[r][c] -= factor * m[pivotRow][c];
      if (steps.length < maxSteps) steps.push({ title: `R${r + 1} ← R${r + 1} - (${fmt_number(factor)})R${pivotRow + 1}`, detail: matrix_to_text(m) });
    }
    pivotRow++; rank++;
  }
  for (const row of m) for (let c = 0; c < cols; c++) if (Math.abs(row[c]) < 1e-10) row[c] = 0;
  return { rref: m, rank, steps };
};

export const solve_linear_system = (system: { equations?: string[]; matrix?: matrix; vector?: number[]; variables?: string[] }): { variables: string[]; solution: Record<string, number> | null; kind: 'unique' | 'infinite' | 'inconsistent'; steps: math_step[] } => {
  let vars: string[] = system.variables?.map(item => item.trim()).filter(Boolean) ?? [];
  let A: matrix = [];
  let b: number[] = [];
  const steps: math_step[] = [];
  if (system.equations?.length) {
    if (system.equations.length > 8) throw new MathEngineError('too many equations');
    const parsed: { lhs: MathExpr; vars: string[] }[] = [];
    const varSet = new Set<string>(vars);
    for (const equation of system.equations) {
      const raw = normalize_input(equation);
      const parts = raw.split('=');
      if (parts.length !== 2) throw new MathEngineError('each system equation must contain one "="');
      const expr = simplify_expr({ kind: 'sub', left: parse_expr(parts[0]), right: parse_expr(parts[1]) });
      const rowVars = list_variables(expr);
      for (const name of rowVars) varSet.add(name);
      parsed.push({ lhs: expr, vars: rowVars });
      steps.push({ title: 'Equation', detail: format_expr(expr) + ' = 0' });
    }
    vars = varSet.size ? [...varSet].sort() : vars;
    if (!vars.length) throw new MathEngineError('no variables found in the system');
    for (const item of parsed) {
      const coeffs = poly_coefficients(item.lhs, vars[0]);
      // Extract linear coefficients in every variable generically from terms.
      const row = new Array(vars.length).fill(0);
      let constant = 0;
      let terms: term[];
      try { terms = terms_of(item.lhs); } catch { throw new MathEngineError('system equations must be polynomial and linear'); }
      for (const t of terms) {
        let coeff = t.coeff;
        let activeVar = -1;
        let totalDegree = 0;
        for (const [key, factor] of t.factors) {
          if (key.startsWith('v:')) {
            totalDegree += factor.exp;
            const index = vars.indexOf(key.slice(2));
            if (index < 0) throw new MathEngineError('unknown variable in system');
            if (activeVar !== -1) throw new MathEngineError('only linear systems are supported');
            activeVar = index;
          } else {
            const value = (() => { try { return eval_expr(factor.expr, {}); } catch { return null; } })();
            if (value === null) throw new MathEngineError('only linear systems are supported');
            coeff *= Math.pow(value, factor.exp);
          }
        }
        if (totalDegree > 1) throw new MathEngineError('only linear systems are supported');
        if (activeVar === -1) constant += coeff;
        else row[activeVar] += coeff;
      }
      void coeffs;
      A.push(row);
      b.push(-constant);
    }
  } else if (system.matrix?.length) {
    A = system.matrix.map(row => row.map(value => {
      const num = Number(value);
      if (!Number.isFinite(num)) throw new MathEngineError('matrix entries must be finite numbers');
      return num;
    }));
    if (!system.vector || system.vector.length !== A.length) throw new MathEngineError('vector must match the matrix row count');
    b = system.vector.map(value => {
      const num = Number(value);
      if (!Number.isFinite(num)) throw new MathEngineError('vector entries must be finite numbers');
      return num;
    });
    if (!vars.length) vars = A[0].map((_, index) => `x${index + 1}`);
    if (vars.length !== A[0].length) throw new MathEngineError('variable count must match the matrix columns');
  } else throw new MathEngineError('provide equations or a matrix and vector');
  const cols = A[0]?.length ?? 0;
  if (!cols || A.some(row => row.length !== cols)) throw new MathEngineError('matrix rows must have equal length');
  if (A.length > 10 || cols > 10) throw new MathEngineError('system is too large');
  const augmented = A.map((row, index) => [...row, b[index]]);
  steps.push({ title: 'Write the augmented matrix', detail: matrix_to_text(augmented) });
  const { rref, rank, steps: elimination } = rref_with_steps(augmented, 14);
  steps.push(...elimination.map(step => ({ title: 'Row operation: ' + step.title, detail: step.detail })));
  const coefficientRank = rref_with_steps(A, 1).rank;
  if (coefficientRank < rank) {
    steps.push({ title: 'Conclusion', detail: `rank(A) = ${coefficientRank} but rank([A|b]) = ${rank}, so the system is inconsistent (no solution).` });
    return { variables: vars, solution: null, kind: 'inconsistent', steps };
  }
  if (coefficientRank < cols) {
    steps.push({ title: 'Conclusion', detail: `rank(A) = ${coefficientRank} < ${cols} variables, so there are infinitely many solutions.` });
    return { variables: vars, solution: null, kind: 'infinite', steps };
  }
  const solution: Record<string, number> = {};
  for (let i = 0; i < cols; i++) solution[vars[i]] = rref[i][cols];
  steps.push({ title: 'Read the solution', detail: vars.map(name => `${name} = ${fmt_number(solution[name])}`).join(', ') });
  return { variables: vars, solution, kind: 'unique', steps };
};

// ---------- matrix operations ----------

const validate_matrix = (raw: unknown, label: string): matrix => {
  if (!Array.isArray(raw) || !raw.length) throw new MathEngineError(`${label} must be a non-empty matrix`);
  if (raw.length > 40) throw new MathEngineError(`${label} is too large`);
  const rows = raw.map(row => {
    if (!Array.isArray(row) || !row.length) throw new MathEngineError(`${label} rows must be non-empty arrays`);
    if (row.length > 40) throw new MathEngineError(`${label} is too large`);
    return row.map(value => {
      const num = Number(value);
      if (!Number.isFinite(num)) throw new MathEngineError(`${label} entries must be finite numbers`);
      return num;
    });
  });
  const width = rows[0].length;
  if (rows.some(row => row.length !== width)) throw new MathEngineError(`${label} rows must all have the same length`);
  return rows;
};

const determinant = (input: matrix): { value: number; steps: math_step[] } => {
  const n = input.length;
  if (input[0].length !== n) throw new MathEngineError('determinant requires a square matrix');
  if (n > 8) throw new MathEngineError('determinant supports matrices up to 8×8');
  const steps: math_step[] = [];
  const m = input.map(row => [...row]);
  if (n === 1) {
    steps.push({ title: '1×1 determinant', detail: `det = ${fmt_number(m[0][0])}` });
    return { value: m[0][0], steps };
  }
  let sign = 1;
  let det = 1;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (Math.abs(m[pivot][col]) < 1e-12) {
      steps.push({ title: 'Zero pivot', detail: 'A zero column pivot means the determinant is zero.' });
      return { value: 0, steps };
    }
    if (pivot !== col) {
      [m[col], m[pivot]] = [m[pivot], m[col]];
      sign *= -1;
      steps.push({ title: `Swap R${col + 1} ↔ R${pivot + 1} (sign flips)`, detail: matrix_to_text(m) });
    }
    const pivotValue = m[col][col];
    det *= pivotValue;
    for (let r = col + 1; r < n; r++) {
      const factor = m[r][col] / pivotValue;
      for (let c = col; c < n; c++) m[r][c] -= factor * m[col][c];
    }
  }
  const value = sign * det;
  steps.push({ title: 'Multiply the pivots', detail: `det = ${fmt_number(value)}` });
  return { value: Math.abs(value) < 1e-12 ? 0 : value, steps };
};

const inverse_matrix = (input: matrix): { value: matrix; steps: math_step[] } => {
  const n = input.length;
  if (input[0].length !== n) throw new MathEngineError('inverse requires a square matrix');
  if (n > 7) throw new MathEngineError('inverse supports matrices up to 7×7');
  const det = determinant(input);
  if (Math.abs(det.value) < 1e-12) throw new MathEngineError('matrix is singular and has no inverse');
  const augmented: matrix = input.map((row, index) => [...row, ...Array.from({ length: n }, (_, c) => (c === index ? 1 : 0))]);
  const steps: math_step[] = [{ title: 'Augment with the identity', detail: matrix_to_text(augmented) }];
  let row = 0;
  for (let col = 0; col < n; col++, row++) {
    let pivot = row;
    for (let r = row + 1; r < n; r++) if (Math.abs(augmented[r][col]) > Math.abs(augmented[pivot][col])) pivot = r;
    if (Math.abs(augmented[pivot][col]) < 1e-12) throw new MathEngineError('matrix is singular and has no inverse');
    if (pivot !== row) [augmented[row], augmented[pivot]] = [augmented[pivot], augmented[row]];
    const value = augmented[row][col];
    for (let c = 0; c < 2 * n; c++) augmented[row][c] /= value;
    for (let r = 0; r < n; r++) {
      if (r === row) continue;
      const factor = augmented[r][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let c = 0; c < 2 * n; c++) augmented[r][c] -= factor * augmented[row][c];
    }
  }
  const value = augmented.map(r => r.slice(n).map(entry => (Math.abs(entry) < 1e-12 ? 0 : Number(entry.toPrecision(12)))));
  steps.push({ title: 'Read the inverse from the right block', detail: matrix_to_text(value) });
  return { value, steps };
};

export const compute_matrix = (op: string, aRaw: unknown, bRaw?: unknown): math_result => {
  const a = validate_matrix(aRaw, 'matrix a');
  const steps: math_step[] = [];
  if (op === 'determinant') {
    const det = determinant(a);
    return { operation: 'matrix', summary: `det(A) = ${fmt_number(det.value)}`, result: { op, determinant: det.value, matrix: a, formatted: fmt_number(det.value) }, steps: det.steps };
  }
  if (op === 'inverse') {
    const inv = inverse_matrix(a);
    return { operation: 'matrix', summary: 'Inverse computed by Gauss-Jordan elimination.', result: { op, inverse: inv.value, matrix: a, formatted: matrix_to_text(inv.value) }, steps: inv.steps };
  }
  if (op === 'transpose') {
    const value = a[0].map((_, col) => a.map(row => row[col]));
    steps.push({ title: 'Swap rows and columns', detail: matrix_to_text(value) });
    return { operation: 'matrix', summary: 'Transpose computed.', result: { op, matrix: value, formatted: matrix_to_text(value) }, steps };
  }
  if (op === 'rref') {
    const { rref, rank, steps: rowSteps } = rref_with_steps(a, 18);
    return { operation: 'matrix', summary: `Reduced row echelon form found (rank ${rank}).`, result: { op, rref, rank, formatted: matrix_to_text(rref) }, steps: rowSteps };
  }
  if (op === 'rank') {
    const { rank, steps: rowSteps } = rref_with_steps(a, 18);
    return { operation: 'matrix', summary: `rank(A) = ${rank}`, result: { op, rank, formatted: String(rank) }, steps: rowSteps };
  }
  if (op === 'add' || op === 'subtract') {
    const b = validate_matrix(bRaw, 'matrix b');
    if (a.length !== b.length || a[0].length !== b[0].length) throw new MathEngineError('matrices must have the same dimensions');
    const sign = op === 'add' ? 1 : -1;
    const value = a.map((row, r) => row.map((entry, c) => entry + sign * b[r][c]));
    steps.push({ title: op === 'add' ? 'Add entry-wise' : 'Subtract entry-wise', detail: matrix_to_text(value) });
    return { operation: 'matrix', summary: `${op === 'add' ? 'Sum' : 'Difference'} computed.`, result: { op, matrix: value, formatted: matrix_to_text(value) }, steps };
  }
  if (op === 'multiply') {
    const b = validate_matrix(bRaw, 'matrix b');
    if (a[0].length !== b.length) throw new MathEngineError(`inner dimensions do not match (${a[0].length} vs ${b.length})`);
    const value = a.map(row => b[0].map((_, c) => row.reduce((sum, entry, k) => sum + entry * b[k][c], 0)));
    steps.push({ title: 'Row × column dot products', detail: matrix_to_text(value) });
    return { operation: 'matrix', summary: 'Matrix product computed.', result: { op, matrix: value, formatted: matrix_to_text(value) }, steps };
  }
  throw new MathEngineError(`unsupported matrix operation "${op}"`);
};

// ---------- units ----------

type unit_def = { category: string; factor: number };
type temp_def = { category: 'temperature'; toKelvin: (value: number) => number; fromKelvin: (value: number) => number };

const LINEAR_UNITS: Record<string, unit_def> = {
  m: { category: 'length', factor: 1 }, meter: { category: 'length', factor: 1 }, meters: { category: 'length', factor: 1 },
  cm: { category: 'length', factor: 0.01 }, mm: { category: 'length', factor: 0.001 }, km: { category: 'length', factor: 1000 },
  in: { category: 'length', factor: 0.0254 }, inch: { category: 'length', factor: 0.0254 }, ft: { category: 'length', factor: 0.3048 },
  foot: { category: 'length', factor: 0.3048 }, yd: { category: 'length', factor: 0.9144 }, mi: { category: 'length', factor: 1609.344 },
  mile: { category: 'length', factor: 1609.344 }, nmi: { category: 'length', factor: 1852 },
  kg: { category: 'mass', factor: 1 }, g: { category: 'mass', factor: 0.001 }, mg: { category: 'mass', factor: 1e-6 },
  lb: { category: 'mass', factor: 0.45359237 }, lbs: { category: 'mass', factor: 0.45359237 }, oz: { category: 'mass', factor: 0.028349523125 },
  t: { category: 'mass', factor: 1000 }, tonne: { category: 'mass', factor: 1000 },
  s: { category: 'time', factor: 1 }, sec: { category: 'time', factor: 1 }, ms: { category: 'time', factor: 0.001 },
  min: { category: 'time', factor: 60 }, minute: { category: 'time', factor: 60 }, h: { category: 'time', factor: 3600 },
  hr: { category: 'time', factor: 3600 }, hour: { category: 'time', factor: 3600 }, day: { category: 'time', factor: 86400 },
  d: { category: 'time', factor: 86400 }, week: { category: 'time', factor: 604800 },
  l: { category: 'volume', factor: 1 }, liter: { category: 'volume', factor: 1 }, litre: { category: 'volume', factor: 1 },
  ml: { category: 'volume', factor: 0.001 }, m3: { category: 'volume', factor: 1000 }, gal: { category: 'volume', factor: 3.785411784 },
  qt: { category: 'volume', factor: 0.946352946 }, pt: { category: 'volume', factor: 0.473176473 }, cup: { category: 'volume', factor: 0.2365882365 },
  m2: { category: 'area', factor: 1 }, cm2: { category: 'area', factor: 1e-4 }, km2: { category: 'area', factor: 1e6 },
  ha: { category: 'area', factor: 10000 }, ft2: { category: 'area', factor: 0.09290304 }, acre: { category: 'area', factor: 4046.8564224 },
  'm/s': { category: 'speed', factor: 1 }, 'km/h': { category: 'speed', factor: 1 / 3.6 }, kmh: { category: 'speed', factor: 1 / 3.6 },
  mph: { category: 'speed', factor: 0.44704 }, knot: { category: 'speed', factor: 0.514444 },
  j: { category: 'energy', factor: 1 }, kj: { category: 'energy', factor: 1000 }, cal: { category: 'energy', factor: 4.184 },
  kcal: { category: 'energy', factor: 4184 }, wh: { category: 'energy', factor: 3600 }, kwh: { category: 'energy', factor: 3.6e6 },
  b: { category: 'data', factor: 1 }, bytes: { category: 'data', factor: 1 }, kb: { category: 'data', factor: 1024 },
  mb: { category: 'data', factor: 1048576 }, gb: { category: 'data', factor: 1073741824 }, tb: { category: 'data', factor: 1099511627776 },
  pa: { category: 'pressure', factor: 1 }, kpa: { category: 'pressure', factor: 1000 }, atm: { category: 'pressure', factor: 101325 },
  bar: { category: 'pressure', factor: 100000 }, psi: { category: 'pressure', factor: 6894.757293168 },
};
const TEMP_UNITS: Record<string, temp_def> = {
  c: { category: 'temperature', toKelvin: value => value + 273.15, fromKelvin: value => value - 273.15 },
  celsius: { category: 'temperature', toKelvin: value => value + 273.15, fromKelvin: value => value - 273.15 },
  f: { category: 'temperature', toKelvin: value => (value - 32) * (5 / 9) + 273.15, fromKelvin: value => (value - 273.15) * (9 / 5) + 32 },
  fahrenheit: { category: 'temperature', toKelvin: value => (value - 32) * (5 / 9) + 273.15, fromKelvin: value => (value - 273.15) * (9 / 5) + 32 },
  k: { category: 'temperature', toKelvin: value => value, fromKelvin: value => value },
  kelvin: { category: 'temperature', toKelvin: value => value, fromKelvin: value => value },
};

export const convert_units = (raw: { value: number; from: string; to: string }): math_result => {
  const value = Number(raw.value);
  if (!Number.isFinite(value)) throw new MathEngineError('value must be a finite number');
  const from = String(raw.from ?? '').trim().toLowerCase().replace(/\s+/g, ' ').replace('°', '');
  const to = String(raw.to ?? '').trim().toLowerCase().replace(/\s+/g, ' ').replace('°', '');
  if (!from || !to) throw new MathEngineError('both units are required');
  const fTemp = TEMP_UNITS[from], tTemp = TEMP_UNITS[to];
  let resultValue: number;
  let relation: string;
  if (fTemp || tTemp) {
    if (!fTemp || !tTemp) throw new MathEngineError('cannot convert between temperature and another unit category');
    const kelvin = fTemp.toKelvin(value);
    resultValue = tTemp.fromKelvin(kelvin);
    relation = `${fmt_number(value)} ${from} → ${fmt_number(kelvin)} K → ${fmt_number(resultValue)} ${to}`;
  } else {
    const f = LINEAR_UNITS[from], t = LINEAR_UNITS[to];
    if (!f || !t) throw new MathEngineError(`unknown unit "${f ? to : from}"`);
    if (f.category !== t.category) throw new MathEngineError(`cannot convert ${f.category} (${from}) to ${t.category} (${to})`);
    const base = value * f.factor;
    resultValue = base / t.factor;
    relation = `1 ${from} = ${fmt_number(f.factor / t.factor)} ${to}`;
  }
  const rounded = Number(resultValue.toPrecision(12));
  const steps: math_step[] = [
    { title: 'Identify the conversion', detail: `${from} → ${to}` },
    { title: 'Apply the conversion relation', detail: relation },
    { title: 'Result', detail: `${fmt_number(value)} ${from} = ${fmt_number(rounded)} ${to}` },
  ];
  return {
    operation: 'convert',
    summary: `${fmt_number(value)} ${from} = ${fmt_number(rounded)} ${to}`,
    result: { value: rounded, from, to },
    steps,
  };
};

// ---------- Taylor series ----------

export const taylor_series = (raw: { expression: string; variable?: string; center?: number; order?: number }): math_result => {
  const expr = parse_expr(raw.expression);
  const variables = list_variables(expr);
  const variable = raw.variable?.trim() || (variables.length === 1 ? variables[0] : 'x');
  if (variables.length > 1 || (variables.length === 1 && variables[0] !== variable)) {
    throw new MathEngineError(`expression must depend only on "${variable}"`);
  }
  const center = raw.center === undefined ? 0 : Number(raw.center);
  if (!Number.isFinite(center) || Math.abs(center) > 1e6) throw new MathEngineError('invalid expansion center');
  const order = raw.order === undefined ? 4 : Math.round(Number(raw.order));
  if (!Number.isInteger(order) || order < 0 || order > 12) throw new MathEngineError('order must be an integer from 0 to 12');
  const steps: math_step[] = [];
  const derivatives: string[] = [];
  const coefficients: { order: number; coefficient: number; term: string }[] = [];
  let current = simplify_expr(expr);
  let factorial = 1;
  for (let k = 0; k <= order; k++) {
    if (k > 0) {
      current = differentiate(current, variable);
      factorial *= k;
    }
    derivatives.push(format_expr(current));
    let value: number;
    try { value = eval_expr(current, { [variable]: center }); }
    catch (err) {
      throw new MathEngineError(`cannot evaluate derivative ${k} at ${variable} = ${fmt_number(center)}: ${err instanceof Error ? err.message : 'invalid'}`);
    }
    const coefficient = value / factorial;
    const rounded = Number(coefficient.toPrecision(10));
    const term = k === 0
      ? fmt_number(rounded)
      : `${fmt_number(rounded)} * (${variable} - ${fmt_number(center)})^${k}`;
    coefficients.push({ order: k, coefficient: rounded, term });
    steps.push({
      title: `Term ${k} (derivative order ${k})`,
      detail: `f^(${k})(${variable}) = ${format_expr(current)}; f^(${k})(${fmt_number(center)}) = ${fmt_number(value)}; coefficient = ${fmt_number(value)}/${factorial} = ${fmt_number(rounded)}`,
    });
  }
  const polynomial = coefficients.map(item => item.term).join(' + ').replace(/\+ -/g, '- ');
  const shifted = center === 0 ? variable : `(${variable} - ${fmt_number(center)})`;
  const summary = `Taylor polynomial of degree ${order}: P${order}(${variable}) = ${polynomial}`;
  return {
    operation: 'taylor',
    summary,
    result: {
      variable,
      center,
      order,
      derivatives,
      coefficients,
      polynomial,
      formatted: `P${order}(${variable}) ≈ ${polynomial} (about ${variable} = ${fmt_number(center)} with basis ${shifted})`,
    },
    steps,
  };
};

// ---------- top-level compute ----------

export type math_input = {
  operation: 'simplify' | 'differentiate' | 'taylor' | 'solve' | 'linear_system' | 'matrix' | 'convert' | 'evaluate';
  expression?: string;
  variable?: string;
  center?: number;
  order?: number;
  equation?: string;
  equations?: string[];
  matrix?: unknown;
  vector?: number[];
  variables?: string[];
  matrix_op?: string;
  a?: unknown;
  b?: unknown;
  value?: number;
  from?: string;
  to?: string;
  values?: Record<string, number>;
};

export const compute_math = (input: math_input): math_result => {
  switch (input.operation) {
    case 'simplify': {
      if (!input.expression) throw new MathEngineError('expression is required');
      const original = parse_expr(input.expression);
      const simplified = simplify_expr(original);
      const steps: math_step[] = [
        { title: 'Parse the expression', detail: format_expr(original) },
        { title: 'Expand and combine like terms', detail: format_expr(simplified) },
      ];
      return {
        operation: 'simplify',
        summary: `${format_expr(original)} = ${format_expr(simplified)}`,
        result: { input: format_expr(original), simplified: format_expr(simplified), variables: list_variables(simplified) },
        steps,
      };
    }
    case 'evaluate': {
      if (!input.expression) throw new MathEngineError('expression is required');
      const expr = simplify_expr(parse_expr(input.expression));
      const vars = list_variables(expr);
      const values: Record<string, number> = {};
      for (const name of vars) {
        const assigned = input.values?.[name];
        if (assigned === undefined || !Number.isFinite(Number(assigned))) throw new MathEngineError(`value for "${name}" is required`);
        values[name] = Number(assigned);
      }
      const value = eval_expr(expr, values);
      const steps: math_step[] = [
        { title: 'Simplify', detail: format_expr(expr) },
        ...(vars.length ? [{ title: 'Substitute values', detail: vars.map(name => `${name} = ${fmt_number(values[name])}`).join(', ') }] : []),
        { title: 'Evaluate', detail: fmt_number(value) },
      ];
      return { operation: 'evaluate', summary: `${format_expr(expr)} = ${fmt_number(value)}`, result: { expression: format_expr(expr), value, formatted: fmt_number(value) }, steps };
    }
    case 'differentiate': {
      if (!input.expression) throw new MathEngineError('expression is required');
      const expr = parse_expr(input.expression);
      const vars = list_variables(expr);
      const variable = input.variable?.trim() || (vars.length === 1 ? vars[0] : 'x');
      const derivative = differentiate(expr, variable);
      const steps: math_step[] = [
        { title: 'Differentiate with respect to ' + variable, detail: `d/d${variable} [${format_expr(simplify_expr(expr))}]` },
        { title: 'Apply the differentiation rules', detail: format_expr(derivative) },
        { title: 'Simplify', detail: format_expr(derivative) },
      ];
      return {
        operation: 'differentiate',
        summary: `d/d${variable} (${format_expr(simplify_expr(expr))}) = ${format_expr(derivative)}`,
        result: { variable, derivative: format_expr(derivative), expression: format_expr(simplify_expr(expr)) },
        steps,
      };
    }
    case 'taylor': return taylor_series({ expression: input.expression ?? '', variable: input.variable, center: input.center, order: input.order });
    case 'solve': {
      if (!input.equation) throw new MathEngineError('equation is required');
      const solved = solve_equation(input.equation, input.variable);
      const rootsText = solved.roots.map(root => `${solved.variable} = ${root.value}`);
      const summary = solved.roots.length ? rootsText.join(', ') : solved.kind === 'identity' ? 'Identity: every value satisfies the equation.' : 'No solution.';
      return {
        operation: 'solve',
        summary,
        result: { variable: solved.variable, kind: solved.kind, roots: solved.roots, formatted: summary },
        steps: solved.steps,
      };
    }
    case 'linear_system': {
      const solved = solve_linear_system({ equations: input.equations, matrix: input.matrix as matrix | undefined, vector: input.vector, variables: input.variables });
      const summary = solved.kind === 'unique' && solved.solution
        ? solved.variables.map(name => `${name} = ${fmt_number(solved.solution![name])}`).join(', ')
        : solved.kind === 'infinite' ? 'The system has infinitely many solutions.' : 'The system is inconsistent (no solution).';
      return {
        operation: 'linear_system',
        summary,
        result: { variables: solved.variables, solution: solved.solution, kind: solved.kind, formatted: summary },
        steps: solved.steps,
      };
    }
    case 'matrix': {
      const op = (input.matrix_op ?? '').trim().toLowerCase();
      if (!op) throw new MathEngineError('matrix_op is required');
      return compute_matrix(op, input.a ?? input.matrix, input.b);
    }
    case 'convert': {
      if (input.value === undefined) throw new MathEngineError('value is required');
      return convert_units({ value: input.value, from: input.from ?? '', to: input.to ?? '' });
    }
    default: throw new MathEngineError('unsupported math operation');
  }
};
