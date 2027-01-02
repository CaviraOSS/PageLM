import { z } from 'zod';
import {
  evaluateAst,
  parseFormulaAst,
  RESERVED_FORMULA_NAMES,
  validateFormulaAst,
} from './claim-verifier.ts';
import { has_injected_html } from '../workspace/contracts.ts';

export const WIDGET_LIMITS = Object.freeze({
  MAX_PARAMS: 6,
  MAX_OUTPUTS: 6,
  MAX_PRESETS: 4,
  MAX_SELECT_OPTIONS: 6,
  MAX_CURVE_SAMPLES: 48,
  MIN_CURVE_SAMPLES: 8,
  MAX_MAGNITUDE: 1e12,
  MAX_QUIZ_QUESTIONS: 10,
  MAX_QUIZ_OPTIONS: 5,
  MAX_EXPLAINER_SECTIONS: 6,
  MAX_COMPARISON_COLUMNS: 4,
  MAX_COMPARISON_ROWS: 12,
  MAX_PROGRESS_ITEMS: 8,
  MAX_MOLECULE_ATOMS: 40,
  MAX_MOLECULE_BONDS: 60,
  MAX_ASTRONOMY_BODIES: 10,
  MAX_CROSS_SECTION_LAYERS: 8,
});

export const clean_plain_text = (max: number, min = 1) =>
  z.string()
    .trim()
    .min(min)
    .max(max)
    .refine((v) => !/[\u0000-\u001f\u007f-\u009f]/u.test(v), 'control characters are not allowed')
    .refine((v) => !has_injected_html(v), 'HTML markup is not allowed');

const widget_ident = z.string()
  .trim()
  .regex(/^[a-zA-Z][a-zA-Z0-9_]{0,23}$/, 'invalid identifier')
  .refine((v) => !RESERVED_FORMULA_NAMES.has(v), 'identifier collides with built-in math symbol');

const finite_bounded = z.number().finite().refine((v) => Math.abs(v) <= WIDGET_LIMITS.MAX_MAGNITUDE, 'magnitude out of range');
const positive_bounded = finite_bounded.refine((v) => v > 0, 'must be positive');
const nonnegative_bounded = finite_bounded.refine((v) => v >= 0, 'must be non-negative');
const color_hex = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'expected #rrggbb colour');

export const widget_slider_param_schema = z.object({
  kind: z.literal('slider'),
  id: widget_ident,
  label: clean_plain_text(64),
  unit: clean_plain_text(24, 0).optional(),
  min: finite_bounded,
  max: finite_bounded,
  step: finite_bounded.refine((v) => v > 0, 'step must be positive'),
  defaultValue: finite_bounded,
}).strict().refine((p) => p.max > p.min && p.defaultValue >= p.min && p.defaultValue <= p.max, 'invalid slider bounds');

export const widget_select_param_schema = z.object({
  kind: z.literal('select'),
  id: widget_ident,
  label: clean_plain_text(64),
  unit: clean_plain_text(24, 0).optional(),
  options: z.array(z.object({
    label: clean_plain_text(48),
    value: finite_bounded,
  }).strict()).min(2).max(WIDGET_LIMITS.MAX_SELECT_OPTIONS),
  defaultValue: finite_bounded,
}).strict().refine((p) => p.options.some((opt) => Math.abs(opt.value - p.defaultValue) <= 1e-9), 'defaultValue must match an option');

export const widget_toggle_param_schema = z.object({
  kind: z.literal('toggle'),
  id: widget_ident,
  label: clean_plain_text(64),
  offValue: finite_bounded,
  onValue: finite_bounded,
  defaultOn: z.boolean(),
}).strict();

export const widget_parameter_schema = z.discriminatedUnion('kind', [
  widget_slider_param_schema,
  widget_select_param_schema,
  widget_toggle_param_schema,
]);
export type WidgetParameter = z.infer<typeof widget_parameter_schema>;
export type WidgetSliderParameter = z.infer<typeof widget_slider_param_schema>;

export const widget_output_schema = z.object({
  id: widget_ident,
  label: clean_plain_text(64),
  unit: clean_plain_text(24, 0).optional(),
  formula: clean_plain_text(200),
  precision: z.number().int().min(0).max(6).default(2),
  description: clean_plain_text(180, 0).optional(),
}).strict();
export type WidgetOutput = z.infer<typeof widget_output_schema>;

export const widget_curve_schema = z.object({
  sweepParamId: widget_ident,
  outputId: widget_ident,
  label: clean_plain_text(80),
  samples: z.number().int().min(WIDGET_LIMITS.MIN_CURVE_SAMPLES).max(WIDGET_LIMITS.MAX_CURVE_SAMPLES).default(25),
}).strict();
export type WidgetCurve = z.infer<typeof widget_curve_schema>;

export const widget_preset_schema = z.object({
  label: clean_plain_text(48),
  values: z.record(z.string(), finite_bounded),
}).strict();
export type WidgetPreset = z.infer<typeof widget_preset_schema>;

const formula_artifact_fields = {
  version: z.literal(1),
  format: z.literal('widget'),
  subtitle: clean_plain_text(240),
  parameters: z.array(widget_parameter_schema).min(1).max(WIDGET_LIMITS.MAX_PARAMS),
  outputs: z.array(widget_output_schema).min(1).max(WIDGET_LIMITS.MAX_OUTPUTS),
  curve: widget_curve_schema.optional(),
  presets: z.array(widget_preset_schema).max(WIDGET_LIMITS.MAX_PRESETS).optional(),
};

const refine_formula_artifact = (
  data: {
    parameters: WidgetParameter[];
    outputs: WidgetOutput[];
    curve?: WidgetCurve;
    presets?: WidgetPreset[];
  },
  ctx: z.RefinementCtx,
) => {
  const paramIds = new Set<string>();
  const defaults: Record<string, number> = {};
  for (const p of data.parameters) {
    if (paramIds.has(p.id)) {
      ctx.addIssue({ code: 'custom', message: `Duplicate parameter id: ${p.id}` });
      return;
    }
    paramIds.add(p.id);
    defaults[p.id] = p.kind === 'toggle' ? (p.defaultOn ? p.onValue : p.offValue) : p.defaultValue;
  }

  const availableVars = new Set<string>(paramIds);
  const outputIds = new Set<string>();
  for (const out of data.outputs) {
    if (paramIds.has(out.id) || outputIds.has(out.id)) {
      ctx.addIssue({ code: 'custom', message: `Duplicate output id: ${out.id}` });
      return;
    }
    const check = validateFormulaAst(out.formula, availableVars);
    if (!check.ok) {
      ctx.addIssue({ code: 'custom', message: `Output "${out.id}": ${check.error}` });
      return;
    }
    const val = evaluateAst(check.ast, defaults);
    if (!Number.isFinite(val)) {
      ctx.addIssue({ code: 'custom', message: `Output "${out.id}" does not evaluate to a finite value at defaults` });
      return;
    }
    outputIds.add(out.id);
    availableVars.add(out.id);
    defaults[out.id] = val;
  }

  if (data.curve) {
    const sweepParam = data.parameters.find((p) => p.id === data.curve!.sweepParamId);
    if (!sweepParam || sweepParam.kind !== 'slider') {
      ctx.addIssue({ code: 'custom', message: 'curve.sweepParamId must reference a slider parameter' });
    }
    if (!outputIds.has(data.curve.outputId)) {
      ctx.addIssue({ code: 'custom', message: 'curve.outputId must reference a declared output' });
    }
  }

  if (data.presets) {
    for (const preset of data.presets) {
      const keys = Object.keys(preset.values);
      if (!keys.length || keys.length > WIDGET_LIMITS.MAX_PARAMS) {
        ctx.addIssue({ code: 'custom', message: 'preset values must specify 1..6 valid parameter ids' });
        return;
      }
      for (const k of keys) {
        if (!paramIds.has(k)) {
          ctx.addIssue({ code: 'custom', message: `Unknown parameter "${k}" in preset` });
          return;
        }
      }
    }
  }
};

export const formula_widget_schema = z.object({
  ...formula_artifact_fields,
  widgetType: z.literal('formula').optional(),
}).strict().superRefine(refine_formula_artifact);
export type FormulaWidgetData = z.infer<typeof formula_widget_schema>;

export const calculator_widget_schema = z.object({
  ...formula_artifact_fields,
  widgetType: z.literal('calculator'),
}).strict().superRefine(refine_formula_artifact);
export type CalculatorWidgetData = z.infer<typeof calculator_widget_schema>;

export type EditableWidgetData = FormulaWidgetData | CalculatorWidgetData;

export function is_editable_widget(data: WidgetArtifactData): data is EditableWidgetData {
  return !('widgetType' in data) || data.widgetType === undefined || data.widgetType === 'formula' || data.widgetType === 'calculator';
}

const quiz_question_schema = z.object({
  prompt: clean_plain_text(400),
  options: z.array(clean_plain_text(180)).min(2).max(WIDGET_LIMITS.MAX_QUIZ_OPTIONS),
  correctIndex: z.number().int().min(0).max(WIDGET_LIMITS.MAX_QUIZ_OPTIONS - 1),
  explanation: clean_plain_text(600, 0).optional(),
}).strict().refine((q) => q.correctIndex < q.options.length, 'correctIndex must point at an option');

export const quiz_widget_schema = z.object({
  version: z.literal(1),
  format: z.literal('widget'),
  widgetType: z.literal('quiz'),
  subtitle: clean_plain_text(240),
  questions: z.array(quiz_question_schema).min(1).max(WIDGET_LIMITS.MAX_QUIZ_QUESTIONS),
  passPercent: z.number().int().min(0).max(100).optional(),
}).strict();
export type QuizWidgetData = z.infer<typeof quiz_widget_schema>;

export const explainer_widget_schema = z.object({
  version: z.literal(1),
  format: z.literal('widget'),
  widgetType: z.literal('explainer'),
  subtitle: clean_plain_text(240),
  sections: z.array(z.object({
    title: clean_plain_text(100),
    summary: clean_plain_text(900),
    bullets: z.array(clean_plain_text(240)).max(6).optional(),
    equation: clean_plain_text(160).optional(),
    example: z.object({
      question: clean_plain_text(320),
      walkthrough: clean_plain_text(900),
    }).strict().optional(),
  }).strict()).min(1).max(WIDGET_LIMITS.MAX_EXPLAINER_SECTIONS),
}).strict();
export type ExplainerWidgetData = z.infer<typeof explainer_widget_schema>;

export const comparison_widget_schema = z.object({
  version: z.literal(1),
  format: z.literal('widget'),
  widgetType: z.literal('comparison'),
  subtitle: clean_plain_text(240),
  columns: z.array(z.object({
    label: clean_plain_text(60),
    hint: clean_plain_text(160, 0).optional(),
  }).strict()).min(2).max(WIDGET_LIMITS.MAX_COMPARISON_COLUMNS),
  rows: z.array(z.object({
    criterion: clean_plain_text(80),
    values: z.array(clean_plain_text(240, 0)).min(2).max(WIDGET_LIMITS.MAX_COMPARISON_COLUMNS),
  }).strict()).min(1).max(WIDGET_LIMITS.MAX_COMPARISON_ROWS),
  takeaway: clean_plain_text(420, 0).optional(),
}).strict().superRefine((data, ctx) => {
  if (data.rows.some((row) => row.values.length !== data.columns.length)) {
    ctx.addIssue({ code: 'custom', message: 'Each comparison row needs exactly one value per column' });
  }
});
export type ComparisonWidgetData = z.infer<typeof comparison_widget_schema>;

export const progress_widget_schema = z.object({
  version: z.literal(1),
  format: z.literal('widget'),
  widgetType: z.literal('progress'),
  subtitle: clean_plain_text(240),
  items: z.array(z.object({
    label: clean_plain_text(80),
    completed: nonnegative_bounded,
    total: positive_bounded.refine((v) => v <= 1e9, 'total is too large'),
    unit: clean_plain_text(24, 0).optional(),
  }).strict().refine((item) => item.completed <= item.total, 'completed cannot exceed total')).min(1).max(WIDGET_LIMITS.MAX_PROGRESS_ITEMS),
  note: clean_plain_text(320, 0).optional(),
}).strict();
export type ProgressWidgetData = z.infer<typeof progress_widget_schema>;

const molecule_atom_schema = z.object({
  element: clean_plain_text(3).refine((v) => /^[A-Za-z][A-Za-z0-9]{0,2}$/.test(v), 'use an element symbol like C, H, O'),
  x: finite_bounded.refine((v) => Math.abs(v) <= 100, 'coordinate out of range'),
  y: finite_bounded.refine((v) => Math.abs(v) <= 100, 'coordinate out of range'),
  z: finite_bounded.refine((v) => Math.abs(v) <= 100, 'coordinate out of range'),
  color: color_hex.optional(),
  radius: finite_bounded.optional().refine((v) => v === undefined || (v >= 0.05 && v <= 3), 'radius out of range'),
}).strict();

const molecule_bond_schema = z.object({
  from: z.number().int().min(0),
  to: z.number().int().min(0),
  order: z.number().int().min(1).max(3).optional(),
}).strict();

export const three_molecule_widget_schema = z.object({
  version: z.literal(1),
  format: z.literal('widget'),
  widgetType: z.literal('three-molecule'),
  subtitle: clean_plain_text(240),
  atoms: z.array(molecule_atom_schema).max(WIDGET_LIMITS.MAX_MOLECULE_ATOMS).optional(),
  bonds: z.array(molecule_bond_schema).max(WIDGET_LIMITS.MAX_MOLECULE_BONDS).optional(),
  atom: z.object({
    symbol: clean_plain_text(4).refine((v) => /^[A-Za-z][A-Za-z0-9]{0,2}$/.test(v), 'use an element symbol'),
    name: clean_plain_text(60, 0).optional(),
    protons: z.number().int().min(1).max(120).optional(),
    neutrons: z.number().int().min(0).max(180).optional(),
    electronShells: z.array(z.number().int().min(1).max(32)).min(1).max(7),
  }).strict().optional(),
  notation: clean_plain_text(40, 0).optional(),
}).strict().superRefine((data, ctx) => {
  const atoms = data.atoms ?? [];
  if (!atoms.length && !data.atom) {
    ctx.addIssue({ code: 'custom', message: 'Provide atoms/bonds for a molecule or an atom electron-shell model' });
    return;
  }
  for (const bond of data.bonds ?? []) {
    if (bond.from === bond.to) {
      ctx.addIssue({ code: 'custom', message: 'A bond cannot connect an atom to itself' });
      return;
    }
    if (bond.from >= atoms.length || bond.to >= atoms.length) {
      ctx.addIssue({ code: 'custom', message: 'Bond indices must reference declared atoms' });
      return;
    }
  }
});
export type ThreeMoleculeWidgetData = z.infer<typeof three_molecule_widget_schema>;

const math_domain_schema = z.object({
  xMin: finite_bounded,
  xMax: finite_bounded,
  yMin: finite_bounded,
  yMax: finite_bounded,
}).strict().refine(
  (d) => d.xMax > d.xMin && d.yMax > d.yMin
    && d.xMax - d.xMin <= 40 && d.yMax - d.yMin <= 40
    && Math.abs(d.xMin) <= 50 && Math.abs(d.xMax) <= 50 && Math.abs(d.yMin) <= 50 && Math.abs(d.yMax) <= 50,
  'domain must be a valid box within [-50, 50] with span at most 40',
);

const validate_expression_for = (
  expression: string,
  allowed: Set<string>,
  samples: Array<Record<string, number>>,
  label: string,
  ctx: z.RefinementCtx,
) => {
  const check = validateFormulaAst(expression, allowed);
  if (!check.ok) {
    ctx.addIssue({ code: 'custom', message: `${label}: ${check.error}` });
    return false;
  }
  for (const vars of samples) {
    const val = evaluateAst(check.ast, vars);
    if (!Number.isFinite(val)) {
      ctx.addIssue({ code: 'custom', message: `${label} must produce finite values across the domain and default parameters` });
      return false;
    }
  }
  return true;
};

export const three_math_surface_widget_schema = z.object({
  version: z.literal(1),
  format: z.literal('widget'),
  widgetType: z.literal('three-math-surface'),
  subtitle: clean_plain_text(240),
  expression: clean_plain_text(160),
  mode: z.enum(['surface', 'vector-field', 'both']).optional(),
  parameters: z.array(widget_slider_param_schema).max(4).optional(),
  domain: math_domain_schema.optional(),
  vectorField: z.object({
    fx: clean_plain_text(140),
    fy: clean_plain_text(140),
    fz: clean_plain_text(140).optional(),
  }).strict().optional(),
}).strict().superRefine((data, ctx) => {
  const mode = data.mode ?? 'surface';
  const params = data.parameters ?? [];
  const defaults: Record<string, number> = {};
  const paramIds = new Set<string>();
  for (const p of params) {
    if (paramIds.has(p.id) || p.id === 'x' || p.id === 'y' || p.id === 'z') {
      ctx.addIssue({ code: 'custom', message: `Parameter id "${p.id}" is duplicated or conflicts with x/y/z` });
      return;
    }
    paramIds.add(p.id);
    defaults[p.id] = p.defaultValue;
  }
  const domain = data.domain ?? { xMin: -3, xMax: 3, yMin: -3, yMax: 3 };
  const midX = (domain.xMin + domain.xMax) / 2;
  const midY = (domain.yMin + domain.yMax) / 2;
  const allowed = new Set<string>(['x', 'y', ...paramIds]);
  const samples = [
    { ...defaults, x: midX, y: midY },
    { ...defaults, x: domain.xMin, y: domain.yMin },
    { ...defaults, x: domain.xMax, y: domain.yMax },
  ];
  if (mode === 'surface' || mode === 'both') {
    validate_expression_for(data.expression, allowed, samples, 'expression', ctx);
  }
  if (mode === 'vector-field' || mode === 'both') {
    if (!data.vectorField) {
      ctx.addIssue({ code: 'custom', message: 'vectorField is required for vector-field mode' });
      return;
    }
    validate_expression_for(data.vectorField.fx, allowed, samples, 'vectorField.fx', ctx);
    validate_expression_for(data.vectorField.fy, allowed, samples, 'vectorField.fy', ctx);
    if (data.vectorField.fz) {
      validate_expression_for(data.vectorField.fz, allowed, samples, 'vectorField.fz', ctx);
    }
  }
});
export type ThreeMathSurfaceWidgetData = z.infer<typeof three_math_surface_widget_schema>;

const PHYSICS_SIMULATION_PARAMS: Record<'wave' | 'pendulum' | 'projectile' | 'orbit', ReadonlySet<string>> = {
  wave: new Set(['amplitude', 'frequency', 'wavelength', 'separation']),
  pendulum: new Set(['length', 'gravity', 'damping', 'initialAngle']),
  projectile: new Set(['speed', 'angle', 'gravity', 'drag']),
  orbit: new Set(['speed', 'gravity', 'eccentricity']),
};

export const three_physics_lab_widget_schema = z.object({
  version: z.literal(1),
  format: z.literal('widget'),
  widgetType: z.literal('three-physics-lab'),
  subtitle: clean_plain_text(240),
  simulation: z.enum(['wave', 'pendulum', 'projectile', 'orbit']),
  parameters: z.array(widget_slider_param_schema).max(4).optional(),
}).strict().superRefine((data, ctx) => {
  const allowed = PHYSICS_SIMULATION_PARAMS[data.simulation];
  const seen = new Set<string>();
  for (const param of data.parameters ?? []) {
    if (!allowed.has(param.id)) {
      ctx.addIssue({ code: 'custom', message: `Unsupported ${data.simulation} parameter "${param.id}". Use: ${[...allowed].join(', ')}` });
      return;
    }
    if (seen.has(param.id)) {
      ctx.addIssue({ code: 'custom', message: `Duplicate parameter id: ${param.id}` });
      return;
    }
    seen.add(param.id);
  }
});
export type ThreePhysicsLabWidgetData = z.infer<typeof three_physics_lab_widget_schema>;

export const three_astronomy_widget_schema = z.object({
  version: z.literal(1),
  format: z.literal('widget'),
  widgetType: z.literal('three-astronomy'),
  subtitle: clean_plain_text(240),
  star: z.object({
    name: clean_plain_text(40, 0).optional(),
    color: color_hex.optional(),
  }).strict().optional(),
  bodies: z.array(z.object({
    name: clean_plain_text(40),
    orbitRadius: finite_bounded.refine((v) => v >= 0.2 && v <= 20, 'orbitRadius must be between 0.2 and 20'),
    radius: finite_bounded.refine((v) => v >= 0.05 && v <= 3, 'radius must be between 0.05 and 3'),
    period: finite_bounded.refine((v) => v >= 0.1 && v <= 400, 'period must be between 0.1 and 400'),
    color: color_hex.optional(),
    inclination: finite_bounded.optional().refine((v) => v === undefined || Math.abs(v) <= 90, 'inclination must be within ±90 degrees'),
    description: clean_plain_text(200, 0).optional(),
  }).strict()).min(1).max(WIDGET_LIMITS.MAX_ASTRONOMY_BODIES),
  tilt: finite_bounded.optional().refine((v) => v === undefined || Math.abs(v) <= 90, 'tilt must be within ±90 degrees'),
}).strict();
export type ThreeAstronomyWidgetData = z.infer<typeof three_astronomy_widget_schema>;

export const three_cross_section_widget_schema = z.object({
  version: z.literal(1),
  format: z.literal('widget'),
  widgetType: z.literal('three-cross-section'),
  subtitle: clean_plain_text(240),
  layers: z.array(z.object({
    name: clean_plain_text(60),
    color: color_hex.optional(),
    description: clean_plain_text(240, 0).optional(),
  }).strict()).min(1).max(WIDGET_LIMITS.MAX_CROSS_SECTION_LAYERS),
  orientation: z.enum(['stack', 'concentric']).optional(),
}).strict();
export type ThreeCrossSectionWidgetData = z.infer<typeof three_cross_section_widget_schema>;

export const widget_artifact_schema = z.union([
  formula_widget_schema,
  calculator_widget_schema,
  quiz_widget_schema,
  explainer_widget_schema,
  comparison_widget_schema,
  progress_widget_schema,
  three_molecule_widget_schema,
  three_math_surface_widget_schema,
  three_physics_lab_widget_schema,
  three_astronomy_widget_schema,
  three_cross_section_widget_schema,
]);

export type WidgetArtifactData = z.infer<typeof widget_artifact_schema>;

export function parse_widget_artifact(raw: unknown): WidgetArtifactData | null {
  const parsed = widget_artifact_schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function defaultWidgetValues(widget: EditableWidgetData): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of widget.parameters) {
    out[p.id] = p.kind === 'toggle' ? (p.defaultOn ? p.onValue : p.offValue) : p.defaultValue;
  }
  return out;
}

export function evaluateWidgetOutputs(
  widget: EditableWidgetData,
  paramValues: Readonly<Record<string, number>>,
): { env: Record<string, number>; results: Array<{ id: string; label: string; unit?: string; value: number | null; formatted: string; formula: string; description?: string }> } {
  const env: Record<string, number> = {};
  for (const p of widget.parameters) {
    const raw = paramValues[p.id];
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      env[p.id] = p.kind === 'slider' ? Math.min(p.max, Math.max(p.min, raw)) : raw;
    } else {
      env[p.id] = p.kind === 'toggle' ? (p.defaultOn ? p.onValue : p.offValue) : p.defaultValue;
    }
  }

  const results = widget.outputs.map((out) => {
    const ast = parseFormulaAst(out.formula);
    const val = ast ? evaluateAst(ast, env) : NaN;
    const finite = Number.isFinite(val) ? val : null;
    if (finite !== null) env[out.id] = finite;
    const formatted = finite === null
      ? 'Undefined'
      : Math.abs(finite) >= 1e6 || (Math.abs(finite) > 0 && Math.abs(finite) < 1e-4)
        ? finite.toExponential(Math.max(1, out.precision))
        : finite.toFixed(out.precision);
    return {
      id: out.id,
      label: out.label,
      ...(out.unit ? { unit: out.unit } : {}),
      value: finite,
      formatted,
      formula: out.formula,
      ...(out.description ? { description: out.description } : {}),
    };
  });

  return { env, results };
}

export function evaluateWidgetCurve(
  widget: EditableWidgetData,
  paramValues: Readonly<Record<string, number>>,
): Array<{ x: number; y: number }> {
  if (!widget.curve) return [];
  const slider = widget.parameters.find((p) => p.id === widget.curve!.sweepParamId);
  if (!slider || slider.kind !== 'slider') return [];
  const count = Math.max(WIDGET_LIMITS.MIN_CURVE_SAMPLES, Math.min(WIDGET_LIMITS.MAX_CURVE_SAMPLES, widget.curve.samples ?? 25));
  const points: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1);
    const x = slider.min + t * (slider.max - slider.min);
    const { results } = evaluateWidgetOutputs(widget, { ...paramValues, [slider.id]: x });
    const target = results.find((r) => r.id === widget.curve!.outputId);
    if (target && target.value !== null && Number.isFinite(target.value)) {
      points.push({ x, y: target.value });
    }
  }
  return points;
}
