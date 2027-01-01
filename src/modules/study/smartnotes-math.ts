// Deterministic, XSS-safe LaTeX & mathematical expression AST parser and formatters.
// Produces structured AST nodes for React JSX rendering, escaped standalone HTML,
// Unicode DOCX text, and opsans.ttf-safe PDF strings without raw HTML execution.

export type MathNode =
  | { kind: 'row'; items: MathNode[] }
  | { kind: 'ident'; value: string }
  | { kind: 'num'; value: string }
  | { kind: 'op'; value: string; large?: boolean }
  | { kind: 'text'; value: string; style?: 'roman' | 'bold' | 'mono' | 'bb' | 'cal' }
  | { kind: 'space'; size: 'thin' | 'med' | 'thick' | 'quad' }
  | { kind: 'frac'; num: MathNode; den: MathNode; bar: boolean; display?: boolean }
  | { kind: 'sqrt'; body: MathNode; degree?: MathNode }
  | { kind: 'subsup'; base: MathNode; sub?: MathNode; sup?: MathNode; underover?: boolean }
  | { kind: 'delim'; left: string; right: string; body: MathNode }
  | { kind: 'accent'; accent: 'hat' | 'bar' | 'vec' | 'tilde' | 'dot' | 'ddot' | 'overline' | 'underline'; body: MathNode }
  | { kind: 'matrix'; env: 'matrix' | 'pmatrix' | 'bmatrix' | 'Bmatrix' | 'vmatrix' | 'Vmatrix' | 'cases' | 'aligned'; rows: MathNode[][] };

export type InlineToken =
  | { kind: 'text'; value: string }
  | { kind: 'bold'; value: string }
  | { kind: 'italic'; value: string }
  | { kind: 'code'; value: string }
  | { kind: 'math'; latex: string; display: boolean }
  | { kind: 'footnote'; label: string; number?: number };

export type MathSnippet = {
  id: string;
  label: string;
  preview: string;
  latex: string;
};

export const MATH_SNIPPETS: readonly MathSnippet[] = [
  { id: 'frac', label: 'Fraction', preview: 'a / b', latex: '\\frac{a}{b}' },
  { id: 'sqrt', label: 'Root', preview: '√x', latex: '\\sqrt{x^2 + y^2}' },
  { id: 'sum', label: 'Summation', preview: '∑', latex: '\\sum_{k=1}^{n} a_k' },
  { id: 'int', label: 'Integral', preview: '∫', latex: '\\int_{a}^{b} f(x)\\,dx' },
  { id: 'lim', label: 'Limit', preview: 'lim', latex: '\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1' },
  { id: 'deriv', label: 'Derivative', preview: '∂f/∂x', latex: '\\frac{\\partial f}{\\partial x}' },
  { id: 'matrix', label: 'Matrix', preview: '[a b]', latex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}' },
  { id: 'cases', label: 'Piecewise', preview: '{ f(x)', latex: 'f(x) = \\begin{cases} x^2 & x \\geq 0 \\\\ -x & x < 0 \\end{cases}' },
  { id: 'vec', label: 'Vector', preview: 'v⃗ · u⃗', latex: '\\vec{F} = m\\vec{a}' },
  { id: 'greek', label: 'Greek', preview: 'α β Δ', latex: '\\Delta G = \\Delta H - T\\Delta S' },
] as const;

const GREEK_AND_SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ',
  rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ',
  phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
  Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  infty: '∞', partial: '∂', nabla: '∇', triangle: '△', increment: '∆',
  hbar: 'ℏ', ell: 'ℓ', wp: '℘', Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ',
  emptyset: '∅', varnothing: '∅', forall: '∀', exists: '∃', nexists: '∄',
  neg: '¬', lnot: '¬', angle: '∠', perp: '⊥', parallel: '∥',
  degree: '°', circ: '∘', bullet: '•', star: '⋆', ast: '∗',
  therefore: '∴', because: '∵', dots: '…', cdots: '⋯', ldots: '…', vdots: '⋮', ddots: '⋱',
  prime: '′', backslash: '\\',
};

const OPERATORS: Record<string, string> = {
  pm: '±', mp: '∓', times: '×', div: '÷', cdot: '·',
  leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠',
  approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅', propto: '∝',
  ll: '≪', gg: '≫', prec: '≺', succ: '≻',
  in: '∈', notin: '∉', ni: '∋',
  subset: '⊂', supset: '⊃', subseteq: '⊆', supseteq: '⊇',
  cup: '∪', cap: '∩', setminus: '∖',
  land: '∧', wedge: '∧', lor: '∨', vee: '∨',
  oplus: '⊕', otimes: '⊗', odot: '⊙',
  to: '→', rightarrow: '→', gets: '←', leftarrow: '←',
  leftrightarrow: '↔', mapsto: '↦', longrightarrow: '⟶', longleftarrow: '⟵',
  Rightarrow: '⇒', implies: '⇒', Leftarrow: '⇐',
  Leftrightarrow: '⇔', iff: '⇔', uparrow: '↑', downarrow: '↓',
  mid: '∣', nmid: '∤', models: '⊨', vdash: '⊢',
};

const BIG_OPERATORS: Record<string, string> = {
  sum: '∑', prod: '∏', coprod: '∐',
  int: '∫', iint: '∬', iiint: '∭', oint: '∮',
  bigcup: '⋃', bigcap: '⋂', bigoplus: '⊕', bigotimes: '⊗',
};

const NAMED_FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh',
  'ln', 'log', 'exp', 'lim', 'limsup', 'liminf',
  'max', 'min', 'sup', 'inf', 'arg', 'argmax', 'argmin',
  'det', 'dim', 'ker', 'hom', 'deg', 'gcd', 'lcm', 'mod', 'Pr', 'Var', 'Cov',
]);

const LIMIT_FUNCTIONS = new Set(['lim', 'limsup', 'liminf', 'max', 'min', 'sup', 'inf', 'argmax', 'argmin']);

const DELIM_COMMANDS: Record<string, string> = {
  '(': '(', ')': ')', '[': '[', ']': ']',
  '{': '{', '}': '}', '\\{': '{', '\\}': '}',
  '|': '|', '\\|': '‖', '.': '',
  langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉',
  vert: '|', Vert: '‖',
};

const ACCENT_COMMANDS: Record<string, 'hat' | 'bar' | 'vec' | 'tilde' | 'dot' | 'ddot' | 'overline' | 'underline'> = {
  hat: 'hat', widehat: 'hat',
  bar: 'bar', overline: 'overline',
  underline: 'underline',
  vec: 'vec', overrightarrow: 'vec',
  tilde: 'tilde', widetilde: 'tilde',
  dot: 'dot', ddot: 'ddot',
};

const BLACKBOARD_MAP: Record<string, string> = {
  R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ', P: 'ℙ', E: '𝔼', F: '𝔽', H: 'ℍ', '1': '𝟙',
};

const MATRIX_ENVS = new Set(['matrix', 'pmatrix', 'bmatrix', 'Bmatrix', 'vmatrix', 'Vmatrix', 'cases', 'aligned', 'align', 'align*']);

class LatexParser {
  private pos = 0;
  private readonly src: string;

  constructor(input: string) {
    this.src = input.trim().slice(0, 8000);
  }

  parse(): MathNode {
    const items = this.parseSequence(() => this.eof());
    return items.length === 1 ? items[0] : { kind: 'row', items };
  }

  private eof(): boolean {
    return this.pos >= this.src.length;
  }

  private peek(offset = 0): string {
    return this.src[this.pos + offset] ?? '';
  }

  private skipSpaces(): void {
    while (!this.eof() && /\s/.test(this.peek())) this.pos++;
  }

  private parseSequence(stop: () => boolean): MathNode[] {
    const items: MathNode[] = [];
    let guard = 0;
    while (!this.eof() && !stop() && guard++ < 4000) {
      this.skipSpaces();
      if (this.eof() || stop()) break;
      const before = this.pos;
      const atom = this.parseScriptedAtom(stop);
      if (atom) items.push(atom);
      if (this.pos === before) this.pos++;
    }
    return items;
  }

  private parseScriptedAtom(stop: () => boolean): MathNode | null {
    const base = this.parseAtom(stop);
    if (!base) return null;
    let sub: MathNode | undefined;
    let sup: MathNode | undefined;
    let primes = '';
    while (!this.eof()) {
      this.skipSpaces();
      const ch = this.peek();
      if (ch === "'") {
        this.pos++;
        primes += '′';
        continue;
      }
      if (ch === '_' && !sub) {
        this.pos++;
        sub = this.parseRequiredArg();
        continue;
      }
      if (ch === '^' && !sup) {
        this.pos++;
        sup = this.parseRequiredArg();
        continue;
      }
      break;
    }
    if (primes) {
      const primeNode: MathNode = { kind: 'op', value: primes };
      sup = sup ? { kind: 'row', items: [primeNode, sup] } : primeNode;
    }
    if (!sub && !sup) return base;
    const underover =
      (base.kind === 'op' && Boolean(base.large)) ||
      (base.kind === 'text' && base.style === 'roman' && LIMIT_FUNCTIONS.has(base.value));
    return { kind: 'subsup', base, sub, sup, underover };
  }

  private parseRequiredArg(): MathNode {
    this.skipSpaces();
    if (this.eof()) return { kind: 'row', items: [] };
    if (this.peek() === '{') {
      this.pos++;
      const items = this.parseSequence(() => this.peek() === '}');
      if (this.peek() === '}') this.pos++;
      return items.length === 1 ? items[0] : { kind: 'row', items };
    }
    const single = this.parseAtom(() => false);
    return single ?? { kind: 'row', items: [] };
  }

  private parseOptionalBracketArg(): MathNode | undefined {
    this.skipSpaces();
    if (this.peek() !== '[') return undefined;
    this.pos++;
    const items = this.parseSequence(() => this.peek() === ']');
    if (this.peek() === ']') this.pos++;
    return items.length === 1 ? items[0] : { kind: 'row', items };
  }

  private readRawBraceText(): string {
    this.skipSpaces();
    if (this.peek() !== '{') {
      const ch = this.peek();
      if (ch) this.pos++;
      return ch;
    }
    this.pos++;
    let depth = 1;
    let out = '';
    while (!this.eof() && depth > 0) {
      const ch = this.src[this.pos++];
      if (ch === '{') {
        depth++;
        out += ch;
      } else if (ch === '}') {
        depth--;
        if (depth > 0) out += ch;
      } else {
        out += ch;
      }
    }
    return out;
  }

  private readDelimToken(): string {
    this.skipSpaces();
    if (this.eof()) return '';
    if (this.peek() === '\\') {
      this.pos++;
      const next = this.peek();
      if (next === '{' || next === '}' || next === '|') {
        this.pos++;
        return DELIM_COMMANDS['\\' + next] ?? next;
      }
      let cmd = '';
      while (!this.eof() && /[A-Za-z]/.test(this.peek())) cmd += this.src[this.pos++];
      return DELIM_COMMANDS[cmd] ?? '';
    }
    const ch = this.src[this.pos++];
    return DELIM_COMMANDS[ch] ?? ch;
  }

  private parseAtom(stop: () => boolean): MathNode | null {
    this.skipSpaces();
    if (this.eof() || stop()) return null;
    const ch = this.peek();

    if (ch === '{') {
      this.pos++;
      const items = this.parseSequence(() => this.peek() === '}');
      if (this.peek() === '}') this.pos++;
      return items.length === 1 ? items[0] : { kind: 'row', items };
    }
    if (ch === '}') {
      return null;
    }
    if (ch === '\\') {
      return this.parseCommand();
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(this.peek(1)))) {
      let num = '';
      while (!this.eof() && /[0-9.]/.test(this.peek())) num += this.src[this.pos++];
      return { kind: 'num', value: num };
    }
    if (/[A-Za-z]/.test(ch)) {
      this.pos++;
      return { kind: 'ident', value: ch };
    }
    this.pos++;
    if (ch === '-') return { kind: 'op', value: '−' };
    if (ch === '*') return { kind: 'op', value: '∗' };
    return { kind: 'op', value: ch };
  }

  private parseCommand(): MathNode {
    this.pos++; // consume '\'
    if (this.eof()) return { kind: 'op', value: '' };
    const first = this.peek();
    if (!/[A-Za-z]/.test(first)) {
      this.pos++;
      if (first === ',') return { kind: 'space', size: 'thin' };
      if (first === ':' || first === '>') return { kind: 'space', size: 'med' };
      if (first === ';') return { kind: 'space', size: 'thick' };
      if (first === ' ') return { kind: 'space', size: 'med' };
      if (first === '!') return { kind: 'row', items: [] };
      if (first === '{' || first === '}' || first === '%' || first === '$' || first === '#' || first === '_' || first === '&') {
        return { kind: 'op', value: first };
      }
      if (first === '|') return { kind: 'op', value: '‖' };
      return { kind: 'op', value: first };
    }

    let cmd = '';
    while (!this.eof() && /[A-Za-z*]/.test(this.peek())) cmd += this.src[this.pos++];

    if (cmd === 'quad' || cmd === 'qquad') return { kind: 'space', size: 'quad' };
    if (cmd === 'enspace' || cmd === 'nbsp') return { kind: 'space', size: 'med' };
    if (cmd === 'thinspace') return { kind: 'space', size: 'thin' };
    if (cmd === 'displaystyle' || cmd === 'textstyle' || cmd === 'scriptstyle' || cmd === 'limits' || cmd === 'nolimits') {
      return { kind: 'row', items: [] };
    }

    if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac' || cmd === 'cfrac') {
      const num = this.parseRequiredArg();
      const den = this.parseRequiredArg();
      return { kind: 'frac', num, den, bar: true, display: cmd === 'dfrac' || cmd === 'cfrac' };
    }
    if (cmd === 'binom' || cmd === 'dbinom' || cmd === 'tbinom') {
      const num = this.parseRequiredArg();
      const den = this.parseRequiredArg();
      return { kind: 'delim', left: '(', right: ')', body: { kind: 'frac', num, den, bar: false } };
    }
    if (cmd === 'sqrt') {
      const degree = this.parseOptionalBracketArg();
      const body = this.parseRequiredArg();
      return { kind: 'sqrt', body, degree };
    }
    if (cmd === 'left') {
      const left = this.readDelimToken();
      const items = this.parseSequence(() => this.matchRightCommand());
      let right = '';
      if (this.matchRightCommand()) {
        this.pos += 6; // '\right'
        right = this.readDelimToken();
      }
      const body: MathNode = items.length === 1 ? items[0] : { kind: 'row', items };
      return { kind: 'delim', left, right, body };
    }
    if (cmd === 'begin') {
      const rawEnv = this.readRawBraceText().trim();
      return this.parseEnvironment(rawEnv);
    }
    if (Object.hasOwn(ACCENT_COMMANDS, cmd)) {
      return { kind: 'accent', accent: ACCENT_COMMANDS[cmd], body: this.parseRequiredArg() };
    }
    if (cmd === 'text' || cmd === 'textrm' || cmd === 'mathrm' || cmd === 'operatorname') {
      return { kind: 'text', value: this.readRawBraceText(), style: 'roman' };
    }
    if (cmd === 'textbf' || cmd === 'mathbf' || cmd === 'boldsymbol' || cmd === 'bm') {
      return { kind: 'text', value: this.readRawBraceText(), style: 'bold' };
    }
    if (cmd === 'texttt' || cmd === 'mathtt') {
      return { kind: 'text', value: this.readRawBraceText(), style: 'mono' };
    }
    if (cmd === 'mathbb') {
      const raw = this.readRawBraceText().trim();
      const mapped = [...raw].map(c => BLACKBOARD_MAP[c] ?? c).join('');
      return { kind: 'text', value: mapped, style: 'bb' };
    }
    if (cmd === 'mathcal' || cmd === 'mathscr') {
      return { kind: 'text', value: this.readRawBraceText(), style: 'cal' };
    }
    if (cmd === 'boxed') {
      return { kind: 'delim', left: '[', right: ']', body: this.parseRequiredArg() };
    }
    if (Object.hasOwn(BIG_OPERATORS, cmd)) {
      return { kind: 'op', value: BIG_OPERATORS[cmd], large: true };
    }
    if (NAMED_FUNCTIONS.has(cmd)) {
      return { kind: 'text', value: cmd, style: 'roman' };
    }
    if (Object.hasOwn(GREEK_AND_SYMBOLS, cmd)) {
      return { kind: 'ident', value: GREEK_AND_SYMBOLS[cmd] };
    }
    if (Object.hasOwn(OPERATORS, cmd)) {
      return { kind: 'op', value: OPERATORS[cmd] };
    }
    if (Object.hasOwn(DELIM_COMMANDS, cmd)) {
      return { kind: 'op', value: DELIM_COMMANDS[cmd] };
    }
    return { kind: 'text', value: cmd, style: 'roman' };
  }

  private matchRightCommand(): boolean {
    return this.src.slice(this.pos, this.pos + 6) === '\\right' && !/[A-Za-z]/.test(this.src[this.pos + 6] ?? '');
  }

  private parseEnvironment(rawEnv: string): MathNode {
    const endMarker = `\\end{${rawEnv}}`;
    const endIdx = this.src.indexOf(endMarker, this.pos);
    const bodyText = endIdx >= 0 ? this.src.slice(this.pos, endIdx) : this.src.slice(this.pos);
    this.pos = endIdx >= 0 ? endIdx + endMarker.length : this.src.length;

    const normalizedEnv: Extract<MathNode, { kind: 'matrix' }>['env'] =
      rawEnv === 'align' || rawEnv === 'align*' || rawEnv === 'aligned'
        ? 'aligned'
        : MATRIX_ENVS.has(rawEnv)
          ? (rawEnv as 'matrix' | 'pmatrix' | 'bmatrix' | 'Bmatrix' | 'vmatrix' | 'Vmatrix' | 'cases')
          : 'matrix';

    const rawRows = splitLatexTopLevel(bodyText, '\\\\')
      .map(r => r.trim())
      .filter(Boolean);
    const rows = (rawRows.length ? rawRows : ['']).map(rowStr =>
      splitLatexTopLevel(rowStr, '&').map(cellStr => new LatexParser(cellStr).parse()),
    );
    return { kind: 'matrix', env: normalizedEnv, rows };
  }
}

function splitLatexTopLevel(input: string, sep: '\\\\' | '&'): string[] {
  const parts: string[] = [];
  let current = '';
  let braceDepth = 0;
  let envDepth = 0;
  for (let i = 0; i < input.length; i++) {
    if (input.startsWith('\\begin{', i)) {
      envDepth++;
    } else if (input.startsWith('\\end{', i) && envDepth > 0) {
      envDepth--;
    }
    const ch = input[i];
    if (ch === '{' && input[i - 1] !== '\\') braceDepth++;
    else if (ch === '}' && input[i - 1] !== '\\' && braceDepth > 0) braceDepth--;

    if (braceDepth === 0 && envDepth === 0) {
      if (sep === '\\\\' && ch === '\\' && input[i + 1] === '\\') {
        parts.push(current);
        current = '';
        i++;
        continue;
      }
      if (sep === '&' && ch === '&' && input[i - 1] !== '\\') {
        parts.push(current);
        current = '';
        continue;
      }
    }
    current += ch;
  }
  parts.push(current);
  return parts;
}

export function stripMathDelimiters(raw: string): { latex: string; display: boolean } {
  const trimmed = raw.trim();
  if (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length >= 4) {
    return { latex: trimmed.slice(2, -2).trim(), display: true };
  }
  if (trimmed.startsWith('\\[') && trimmed.endsWith('\\]') && trimmed.length >= 4) {
    return { latex: trimmed.slice(2, -2).trim(), display: true };
  }
  if (trimmed.startsWith('\\(') && trimmed.endsWith('\\)') && trimmed.length >= 4) {
    return { latex: trimmed.slice(2, -2).trim(), display: false };
  }
  if (trimmed.startsWith('$') && trimmed.endsWith('$') && trimmed.length >= 2) {
    return { latex: trimmed.slice(1, -1).trim(), display: false };
  }
  return { latex: trimmed, display: true };
}

export function parseLatexMath(raw: string): MathNode {
  const { latex } = stripMathDelimiters(raw);
  if (!latex) return { kind: 'row', items: [] };
  return new LatexParser(latex).parse();
}

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
};
const SUBSCRIPT_DIGITS: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
};

function renderNodeText(node: MathNode, pdfSafe: boolean): string {
  switch (node.kind) {
    case 'row':
      return node.items.map(item => renderNodeText(item, pdfSafe)).join('');
    case 'ident':
    case 'num':
    case 'op':
    case 'text': {
      const base = node.value;
      return pdfSafe ? sanitizeForPdfOpsans(base) : base;
    }
    case 'space':
      return node.size === 'quad' ? '  ' : ' ';
    case 'frac': {
      const n = renderNodeText(node.num, pdfSafe);
      const d = renderNodeText(node.den, pdfSafe);
      if (!node.bar) return `C(${n}, ${d})`;
      const nw = n.length > 1 && /[+\-− ]/.test(n) ? `(${n})` : n;
      const dw = d.length > 1 && /[+\-−/ ]/.test(d) ? `(${d})` : d;
      return `${nw}/${dw}`;
    }
    case 'sqrt': {
      const deg = node.degree ? renderNodeText(node.degree, pdfSafe) : '';
      const body = renderNodeText(node.body, pdfSafe);
      const prefix = deg === '3' && !pdfSafe ? '∛' : deg ? `root(${deg}, ` : '√(';
      return deg && deg !== '3' ? `${prefix}${body})` : `√(${body})`;
    }
    case 'subsup': {
      let out = renderNodeText(node.base, pdfSafe);
      if (node.sub) {
        const s = renderNodeText(node.sub, pdfSafe);
        if (/^[0-9]+$/.test(s)) out += [...s].map(c => SUBSCRIPT_DIGITS[c] ?? c).join('');
        else out += s.length === 1 ? `_${s}` : `_(${s})`;
      }
      if (node.sup) {
        const p = renderNodeText(node.sup, pdfSafe);
        if (/^[0-9]+$/.test(p)) out += [...p].map(c => SUPERSCRIPT_DIGITS[c] ?? c).join('');
        else out += p.length === 1 ? `^${p}` : `^(${p})`;
      }
      return out;
    }
    case 'delim':
      return `${pdfSafe ? sanitizeForPdfOpsans(node.left) : node.left}${renderNodeText(node.body, pdfSafe)}${pdfSafe ? sanitizeForPdfOpsans(node.right) : node.right}`;
    case 'accent': {
      const inner = renderNodeText(node.body, pdfSafe);
      if (pdfSafe) {
        if (node.accent === 'vec') return `vec(${inner})`;
        if (node.accent === 'hat') return `hat(${inner})`;
        if (node.accent === 'bar' || node.accent === 'overline') return `bar(${inner})`;
        return inner;
      }
      const combining: Record<typeof node.accent, string> = {
        hat: '\u0302', bar: '\u0304', vec: '\u20d7', tilde: '\u0303',
        dot: '\u0307', ddot: '\u0308', overline: '\u0305', underline: '\u0332',
      };
      return inner.length === 1 ? inner + combining[node.accent] : `${inner}`;
    }
    case 'matrix': {
      const rows = node.rows.map(r => r.map(c => renderNodeText(c, pdfSafe)).join(node.env === 'aligned' ? ' ' : ', '));
      if (node.env === 'cases') return `{ ${rows.join(' ; ')} }`;
      if (node.env === 'aligned') return rows.join(' ; ');
      return `[${rows.join(' ; ')}]`;
    }
  }
}

// Guaranteed replacement map for symbols not present in public/assets/fonts/opsans.ttf
const PDF_OPSANS_FALLBACKS: Record<string, string> = {
  '−': '-', '∓': '-/+', '∗': '*', '≡': '===', '∇': '∆', '↔': '<->',
  '⟶': '->', '⟵': '<-', '↦': '|->', '⇒': '=>', '⇐': '<=', '⇔': '<=>',
  '↑': '^', '↓': 'v', '∈': ' in ', '∉': ' not in ', '∋': ' has ',
  '⊂': ' subset ', '⊃': ' supset ', '⊆': ' subseteq ', '⊇': ' supseteq ',
  '∪': ' U ', '∩': ' cap ', '∖': ' \\ ', '∅': '{}',
  '∀': 'for all ', '∃': 'exists ', '∄': 'not exists ',
  '∧': ' and ', '∨': ' or ', '⊕': '(+)', '⊗': '(x)', '⊙': '(.)',
  '∼': '~', '≃': '~=', '≅': '~=', '∝': ' prop ', '≪': '<<', '≫': '>>',
  '≺': '<', '≻': '>', '∣': '|', '∤': '!|', '⊨': '|=', '⊢': '|-',
  '⟨': '<', '⟩': '>', '⌊': 'floor(', '⌋': ')', '⌈': 'ceil(', '⌉': ')',
  '‖': '||', '⊥': '_|_', '∥': '||', '∠': 'angle ', '△': '∆',
  '∴': 'therefore ', '∵': 'because ', '⋯': '...', '⋮': '...', '⋱': '...',
  '′': "'", 'ℏ': 'h-bar', 'ℓ': 'l', '℘': 'P', 'ℜ': 'Re', 'ℑ': 'Im', 'ℵ': 'aleph',
  '∬': '∫∫', '∭': '∫∫∫', '∮': '∫', '∐': '∏', '⋃': 'U', '⋂': 'cap',
  'ℝ': 'R', 'ℕ': 'N', 'ℤ': 'Z', 'ℚ': 'Q', 'ℂ': 'C', 'ℙ': 'P', '𝔼': 'E', '𝔽': 'F', 'ℍ': 'H', '𝟙': '1',
  'ϑ': 'θ', 'ϖ': 'π', 'ϱ': 'ρ', 'ς': 'σ', '∘': 'o', '⋆': '*',
};

const OPSANS_SAFE_EXTRA = new Set([
  ...'αβγδεζηθικλμνξοπρστυφχψωΑΒΓΔΘΛΞΠΣΦΨΩ±×÷·≤≥≠≈∞√∑∏∫∂∆→←¬⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉½⅓¼¾•…°–—‘’“”',
]);

export function sanitizeForPdfOpsans(input: string): string {
  let out = '';
  for (const ch of input.normalize('NFC')) {
    if (Object.hasOwn(PDF_OPSANS_FALLBACKS, ch)) {
      out += PDF_OPSANS_FALLBACKS[ch];
      continue;
    }
    const code = ch.codePointAt(0) ?? 0;
    if (
      ch === '\n' ||
      ch === '\t' ||
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0x00a0 && code <= 0x024f) || // Latin-1 & Latin Extended
      (code >= 0x0400 && code <= 0x04ff) || // Cyrillic
      OPSANS_SAFE_EXTRA.has(ch)
    ) {
      out += ch;
    } else if (code >= 0x0300 && code <= 0x036f) {
      // Drop combining diacritical marks that may not exist as standalone glyphs
      continue;
    } else {
      out += '?';
    }
  }
  return out.replace(/ {2,}/g, ' ');
}

export function formatLatexAsUnicode(raw: string): string {
  return renderNodeText(parseLatexMath(raw), false).trim();
}

export function formatLatexForPdfFont(raw: string): string {
  return renderNodeText(parseLatexMath(raw), true).trim();
}

export function replaceInlineMath(text: string, mode: 'unicode' | 'pdf'): string {
  const tokens = tokenizeInlineContent(text);
  return tokens
    .map(tok => {
      if (tok.kind === 'math') {
        const rendered = mode === 'pdf' ? formatLatexForPdfFont(tok.latex) : formatLatexAsUnicode(tok.latex);
        return tok.display ? ` ${rendered} ` : rendered;
      }
      if (tok.kind === 'bold' || tok.kind === 'italic' || tok.kind === 'code') {
        return mode === 'pdf' ? sanitizeForPdfOpsans(tok.value) : tok.value;
      }
      if (tok.kind === 'footnote') {
        return `[${tok.number ?? tok.label}]`;
      }
      return mode === 'pdf' ? sanitizeForPdfOpsans(tok.value) : tok.value;
    })
    .join('');
}

const escHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const SMARTNOTES_MATH_CSS = `
.sn-m{font-family:"Cambria Math","STIX Two Math","Latin Modern Math","Times New Roman",Georgia,serif;font-size:1.04em;line-height:1.35;display:inline-flex;align-items:baseline;flex-wrap:wrap;gap:.05em}
.sn-m-block{display:flex;justify-content:center;align-items:center;margin:.55em 0;overflow-x:auto;padding:.35em .5em}
.sn-m-row{display:inline-flex;align-items:baseline;flex-wrap:wrap;gap:.04em}
.sn-m-id{font-style:italic}
.sn-m-up,.sn-m-num{font-style:normal}
.sn-m-bb{font-weight:700;font-style:normal}
.sn-m-mono{font-family:ui-monospace,"SFMono-Regular",Consolas,monospace;font-size:.92em}
.sn-m-op{padding:0 .14em;font-style:normal}
.sn-m-big{font-size:1.42em;line-height:1;padding:0 .12em;font-style:normal}
.sn-m-frac{display:inline-grid;grid-template-rows:auto auto;align-items:center;justify-items:center;vertical-align:middle;margin:0 .16em;font-size:.92em;line-height:1.15}
.sn-m-frac-num{padding:0 .22em .08em;border-bottom:1.3px solid currentColor;width:100%;text-align:center}
.sn-m-frac-nobar{padding:0 .18em}
.sn-m-frac-den{padding:.08em .22em 0;width:100%;text-align:center}
.sn-m-sqrt{display:inline-flex;align-items:stretch;vertical-align:middle;margin:0 .08em}
.sn-m-sqrt-deg{font-size:.66em;align-self:flex-start;margin-right:-.18em;transform:translateY(-.2em)}
.sn-m-sqrt-sign{font-size:1.16em;line-height:1;padding-right:.03em;font-style:normal}
.sn-m-sqrt-body{border-top:1.25px solid currentColor;padding:.05em .16em 0 .08em}
.sn-m-scripts{display:inline-flex;align-items:baseline}
.sn-m-stack{display:inline-grid;grid-template-rows:auto auto;line-height:1;margin-left:.04em;font-size:.72em;vertical-align:middle}
.sn-m-sup{font-size:.73em;vertical-align:super;line-height:1;margin-left:.03em}
.sn-m-sub{font-size:.73em;vertical-align:sub;line-height:1;margin-left:.03em}
.sn-m-limits{display:inline-grid;justify-items:center;align-items:center;vertical-align:middle;margin:0 .14em;line-height:1.05}
.sn-m-lim-top,.sn-m-lim-bot{font-size:.68em}
.sn-m-delim{display:inline-flex;align-items:center;vertical-align:middle}
.sn-m-fence{font-size:1.22em;font-weight:400;padding:0 .04em;font-style:normal}
.sn-m-acc{display:inline-grid;justify-items:center;line-height:1.05}
.sn-m-acc-mark{font-size:.72em;line-height:.75}
.sn-m-overline{border-top:1.2px solid currentColor;padding-top:.04em}
.sn-m-underline{border-bottom:1.2px solid currentColor;padding-bottom:.04em}
.sn-m-mat{display:inline-grid;gap:.18em .65em;align-items:center;justify-items:center;padding:.12em .25em;vertical-align:middle}
.sn-m-mat-left{justify-items:start}
`;

export function renderMathNodeToHtml(node: MathNode): string {
  switch (node.kind) {
    case 'row':
      return `<span class="sn-m-row">${node.items.map(renderMathNodeToHtml).join('')}</span>`;
    case 'ident': {
      const upright = /^[ΓΔΘΛΞΠΣΥΦΨΩ∞∂∇∆∅∀∃∄¬∠⊥∥°∘•∴∵…⋯⋮⋱′]$/.test(node.value);
      return `<span class="${upright ? 'sn-m-up' : 'sn-m-id'}">${escHtml(node.value)}</span>`;
    }
    case 'num':
      return `<span class="sn-m-num">${escHtml(node.value)}</span>`;
    case 'op':
      return `<span class="${node.large ? 'sn-m-big' : 'sn-m-op'}">${escHtml(node.value)}</span>`;
    case 'text': {
      const cls =
        node.style === 'bold' ? 'sn-m-bb' :
        node.style === 'mono' ? 'sn-m-mono' :
        node.style === 'bb' ? 'sn-m-bb' :
        node.style === 'cal' ? 'sn-m-id' : 'sn-m-up';
      return `<span class="${cls}">${escHtml(node.value)}</span>`;
    }
    case 'space':
      return node.size === 'quad' ? '&emsp;' : node.size === 'thick' ? '&ensp;' : '&thinsp;';
    case 'frac':
      return `<span class="sn-m-frac"><span class="${node.bar ? 'sn-m-frac-num' : 'sn-m-frac-nobar'}">${renderMathNodeToHtml(node.num)}</span><span class="sn-m-frac-den">${renderMathNodeToHtml(node.den)}</span></span>`;
    case 'sqrt':
      return `<span class="sn-m-sqrt">${node.degree ? `<span class="sn-m-sqrt-deg">${renderMathNodeToHtml(node.degree)}</span>` : ''}<span class="sn-m-sqrt-sign">√</span><span class="sn-m-sqrt-body">${renderMathNodeToHtml(node.body)}</span></span>`;
    case 'subsup': {
      if (node.underover) {
        return `<span class="sn-m-limits">${node.sup ? `<span class="sn-m-lim-top">${renderMathNodeToHtml(node.sup)}</span>` : ''}${renderMathNodeToHtml(node.base)}${node.sub ? `<span class="sn-m-lim-bot">${renderMathNodeToHtml(node.sub)}</span>` : ''}</span>`;
      }
      if (node.sub && node.sup) {
        return `<span class="sn-m-scripts">${renderMathNodeToHtml(node.base)}<span class="sn-m-stack"><span>${renderMathNodeToHtml(node.sup)}</span><span>${renderMathNodeToHtml(node.sub)}</span></span></span>`;
      }
      if (node.sup) {
        return `<span class="sn-m-scripts">${renderMathNodeToHtml(node.base)}<sup class="sn-m-sup">${renderMathNodeToHtml(node.sup)}</sup></span>`;
      }
      return `<span class="sn-m-scripts">${renderMathNodeToHtml(node.base)}<sub class="sn-m-sub">${renderMathNodeToHtml(node.sub!)}</sub></span>`;
    }
    case 'delim':
      return `<span class="sn-m-delim">${node.left ? `<span class="sn-m-fence">${escHtml(node.left)}</span>` : ''}${renderMathNodeToHtml(node.body)}${node.right ? `<span class="sn-m-fence">${escHtml(node.right)}</span>` : ''}</span>`;
    case 'accent': {
      if (node.accent === 'overline') return `<span class="sn-m-overline">${renderMathNodeToHtml(node.body)}</span>`;
      if (node.accent === 'underline') return `<span class="sn-m-underline">${renderMathNodeToHtml(node.body)}</span>`;
      const marks: Record<string, string> = { hat: '^', bar: '¯', vec: '→', tilde: '~', dot: '˙', ddot: '¨' };
      return `<span class="sn-m-acc"><span class="sn-m-acc-mark">${escHtml(marks[node.accent] ?? '^')}</span><span>${renderMathNodeToHtml(node.body)}</span></span>`;
    }
    case 'matrix': {
      const cols = Math.max(1, ...node.rows.map(r => r.length));
      const fences: Record<typeof node.env, [string, string]> = {
        matrix: ['', ''],
        pmatrix: ['(', ')'],
        bmatrix: ['[', ']'],
        Bmatrix: ['{', '}'],
        vmatrix: ['|', '|'],
        Vmatrix: ['‖', '‖'],
        cases: ['{', ''],
        aligned: ['', ''],
      };
      const [l, r] = fences[node.env];
      const leftAlign = node.env === 'cases' || node.env === 'aligned';
      const cells = node.rows
        .map(row =>
          Array.from({ length: cols }, (_, idx) => `<span>${row[idx] ? renderMathNodeToHtml(row[idx]) : ''}</span>`).join(''),
        )
        .join('');
      const grid = `<span class="sn-m-mat${leftAlign ? ' sn-m-mat-left' : ''}" style="grid-template-columns:repeat(${cols},auto)">${cells}</span>`;
      return `<span class="sn-m-delim">${l ? `<span class="sn-m-fence">${escHtml(l)}</span>` : ''}${grid}${r ? `<span class="sn-m-fence">${escHtml(r)}</span>` : ''}</span>`;
    }
  }
}

export function renderLatexToHtml(raw: string, display = false): string {
  const parsed = parseLatexMath(raw);
  const inner = `<span class="sn-m" role="math" aria-label="${escHtml(raw)}">${renderMathNodeToHtml(parsed)}</span>`;
  return display ? `<div class="sn-m-block">${inner}</div>` : inner;
}

// Tokenizes inline prose into plain text, inline/display LaTeX math, code, bold, italic, and footnote markers [1] / [E01].
const INLINE_PATTERN =
  /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)(?:[^$\n]|\\\$)+?(?<!\s)\$(?!\d)|`[^`\n]+`|\*\*[^*\n]+\*\*|\*(?!\s)[^*\n]+?(?<!\s)\*|\[(?:\^?\d{1,3}|E\d{2}|s\d{1,2})\])/g;

export function tokenizeInlineContent(
  input: string,
  footnoteLookup?: ReadonlyMap<string, number>,
): InlineToken[] {
  if (!input) return [];
  const tokens: InlineToken[] = [];
  let lastIndex = 0;
  for (const match of input.matchAll(INLINE_PATTERN)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      tokens.push({ kind: 'text', value: input.slice(lastIndex, idx) });
    }
    const raw = match[0];
    if (raw.startsWith('$$') && raw.endsWith('$$')) {
      tokens.push({ kind: 'math', latex: raw.slice(2, -2).trim(), display: true });
    } else if (raw.startsWith('\\[') && raw.endsWith('\\]')) {
      tokens.push({ kind: 'math', latex: raw.slice(2, -2).trim(), display: true });
    } else if (raw.startsWith('\\(') && raw.endsWith('\\)')) {
      tokens.push({ kind: 'math', latex: raw.slice(2, -2).trim(), display: false });
    } else if (raw.startsWith('$') && raw.endsWith('$')) {
      tokens.push({ kind: 'math', latex: raw.slice(1, -1).trim(), display: false });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ kind: 'code', value: raw.slice(1, -1) });
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ kind: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push({ kind: 'italic', value: raw.slice(1, -1) });
    } else if (raw.startsWith('[') && raw.endsWith(']')) {
      const key = raw.slice(1, -1).replace(/^\^/, '');
      const mapped = footnoteLookup?.get(key.toUpperCase()) ?? (/^\d+$/.test(key) ? Number(key) : undefined);
      tokens.push({ kind: 'footnote', label: key, number: mapped });
    } else {
      tokens.push({ kind: 'text', value: raw });
    }
    lastIndex = idx + raw.length;
  }
  if (lastIndex < input.length) {
    tokens.push({ kind: 'text', value: input.slice(lastIndex) });
  }
  return tokens;
}
