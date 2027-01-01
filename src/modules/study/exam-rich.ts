export const assertion_options = [
  'Both A and R are true and R is the correct explanation of A',
  'Both A and R are true but R is NOT the correct explanation of A',
  'A is true but R is false',
  'A is false but R is true'
] as const;

export const normalize_hints = (hint: string, hints?: unknown): string[] => {
  const list: string[] = [];
  const add = (value: unknown) => {
    if (typeof value !== 'string') return;
    const cleaned = value.replace(/\s+/g, ' ').trim().slice(0, 800);
    if (cleaned.length < 3) return;
    if (list.some(item => item.toLowerCase() === cleaned.toLowerCase())) return;
    if (list.length < 6) list.push(cleaned);
  };
  if (Array.isArray(hints)) {
    for (const value of hints) add(value);
  }
  if (!list.length) add(hint);
  return list;
};

export const sanitize_hints = (type: string, hints: string[], answer: string): string[] => {
  const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, ' ').trim();
  const answer_norm = normalize(answer);
  if (!answer_norm) return hints;
  const expected = type === 'numerical' ? Number(answer) : NaN;
  return hints.filter(hint => {
    const text = normalize(hint);
    if (!text) return false;
    if (answer_norm.length >= 4 && text.includes(answer_norm)) return false;
    if (type === 'numerical' && Number.isFinite(expected)) {
      const numbers = text.match(/[+-]?(?:\d+(?:\.\d+)?|\.\d+)/g) ?? [];
      if (numbers.some(token => Math.abs(Number(token) - expected) <= 1e-9 * Math.max(1, Math.abs(expected)))) return false;
    }
    return true;
  });
};

export const normalize_unit = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/[°º]/g, 'deg')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁻/g, '^-')
    .replace(/[−–—]/g, '-')
    .replace(/[·×]/g, '*')
    .replace(/[µμ]/g, 'u')
    .replace(/\s+/g, '')
    .replace(/([a-z])([23])(?![0-9.])/g, '$1^$2')
    .replace(/\^\+/g, '^')
    .replace(/\.$/, '');

export const format_numeric = (value: number): string => {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 1e6) / 1e6;
  return String(rounded);
};

export type numeric_parse = {
  value: number | null;
  unit: string;
  raw_unit: string;
  raw: string;
};

export const parse_numeric_answer = (raw: string | number | null | undefined): numeric_parse => {
  const text = typeof raw === 'number' && Number.isFinite(raw)
    ? String(raw)
    : typeof raw === 'string'
      ? raw.trim()
      : '';
  if (!text) return { value: null, unit: '', raw_unit: '', raw: '' };
  const cleaned = text
    .replace(/\u2212/g, '-')
    .replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1');
  const match = cleaned.match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(.*)$/);
  if (!match) return { value: null, unit: '', raw_unit: cleaned.trim().slice(0, 60), raw: text };
  const value = Number(match[1]);
  const suffix = (match[2] ?? '').trim();
  return {
    value: Number.isFinite(value) ? value : null,
    unit: normalize_unit(suffix),
    raw_unit: suffix,
    raw: text
  };
};

export type numeric_grade = {
  answered: boolean;
  correct: boolean;
  feedback: string;
};

export const grade_numerical = (
  question: { answer: string; tolerance?: number; unit?: string },
  raw: string | number | null | undefined
): numeric_grade => {
  const parsed = parse_numeric_answer(raw);
  if (!parsed.raw) return { answered: false, correct: false, feedback: 'No answer submitted.' };
  if (parsed.value === null) {
    return {
      answered: true,
      correct: false,
      feedback: `Could not read a number from “${parsed.raw.slice(0, 60)}”. Enter a value such as 12.5.`
    };
  }
  const expected = Number(question.answer);
  if (!Number.isFinite(expected)) {
    return { answered: true, correct: false, feedback: 'This question has an invalid answer key.' };
  }
  const tolerance = Math.max(0, Number.isFinite(Number(question.tolerance)) ? Number(question.tolerance) : 0);
  const margin = tolerance + 1e-9 * Math.max(1, Math.abs(expected));
  const difference = Math.abs(parsed.value - expected);
  const within = difference <= margin;
  const expected_unit = question.unit ? normalize_unit(question.unit) : '';
  const unit_ok = expected_unit ? parsed.unit === expected_unit : parsed.raw_unit.length === 0;
  if (within && unit_ok) return { answered: true, correct: true, feedback: '' };
  const tolerance_note = tolerance > 0 ? ` Accepted tolerance is ±${format_numeric(tolerance)}.` : ' Exact value required.';
  if (!within && !unit_ok) {
    const unit_note = expected_unit
      ? ` The unit should be “${question.unit}”.`
      : ' Enter only the numeric value, with no unit.';
    return {
      answered: true,
      correct: false,
      feedback: `Your value is ${format_numeric(difference)} away from the expected answer.${tolerance_note}${unit_note}`
    };
  }
  if (!within) {
    return {
      answered: true,
      correct: false,
      feedback: `Your value is ${format_numeric(difference)} away from the expected answer.${tolerance_note}`
    };
  }
  return {
    answered: true,
    correct: false,
    feedback: expected_unit
      ? `Your value is within tolerance, but include the unit “${question.unit}”.`
      : 'Enter only the numeric value, with no unit.'
  };
};
