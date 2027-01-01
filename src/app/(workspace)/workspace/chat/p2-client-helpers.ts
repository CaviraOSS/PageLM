import { z } from 'zod';
import {
  evaluateAst,
  parseFormulaAst,
  RESERVED_FORMULA_NAMES,
  validateFormulaAst,
} from '../../../../modules/ai/claim-verifier.ts';

const HTML_MARKUP_PATTERN = /<(?:!--|!doctype\b|\?|[a-z][a-z0-9:-]*(?:[\s/][^>]*>|>)|\/[a-z][a-z0-9:-]*\s*>)/i;
const DANGEROUS_UNCLOSED_TAG = /<(?:script|iframe|svg|object|embed|style|link|meta|base|form)\b/i;
const has_injected_html = (value: string): boolean =>
  HTML_MARKUP_PATTERN.test(value) || DANGEROUS_UNCLOSED_TAG.test(value);

type PromptCategory = 'Concept Mastery' | 'Problem Solving' | 'Exam Prep' | 'Research & Synthesis' | 'Writing & Critique' | 'Custom';
type PromptVariable = { name: string; label: string; defaultValue?: string };
type TutorPedagogy = 'first-principles' | 'socratic' | 'worked-examples' | 'exam-coach' | 'essay-mentor';
type TutorTone = 'rigorous' | 'encouraging' | 'concise' | 'conversational';

export const PROMPT_CATEGORIES: readonly PromptCategory[] = [
  'Concept Mastery',
  'Problem Solving',
  'Exam Prep',
  'Research & Synthesis',
  'Writing & Critique',
  'Custom',
] as const;

export const TUTOR_PEDAGOGIES: readonly TutorPedagogy[] = [
  'first-principles',
  'socratic',
  'worked-examples',
  'exam-coach',
  'essay-mentor',
] as const;

export const TUTOR_TONES: readonly TutorTone[] = [
  'rigorous',
  'encouraging',
  'concise',
  'conversational',
] as const;

const VAR_PATTERN = /\{\{\s*([a-zA-Z][a-zA-Z0-9_]{0,31})(?:\s*=\s*([^{}]{1,80}))?\s*\}\}/g;

export function extractPromptVariables(template: string): PromptVariable[] {
  const seen = new Map<string, PromptVariable>();
  for (const match of template.matchAll(VAR_PATTERN)) {
    const name = match[1].trim();
    const def = match[2]?.trim();
    if (!seen.has(name)) {
      const human = name
        .replace(/_/g, ' ')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/^\w/, (c) => c.toUpperCase());
      seen.set(name, {
        name,
        label: human,
        ...(def ? { defaultValue: def } : {}),
      });
    }
  }
  return [...seen.values()].slice(0, 12);
}

export function interpolatePromptTemplate(
  template: string,
  values: Readonly<Record<string, string>>,
): string {
  return template.replace(VAR_PATTERN, (_whole, rawName: string, rawDefault?: string) => {
    const key = rawName.trim();
    const provided = values[key]?.trim();
    if (provided) return provided;
    if (rawDefault?.trim()) return rawDefault.trim();
    return `{{${key}}}`;
  });
}

export const WIDGET_LIMITS = Object.freeze({
  MAX_PARAMS: 6,
  MAX_OUTPUTS: 6,
  MAX_PRESETS: 4,
  MAX_SELECT_OPTIONS: 6,
  MAX_CURVE_SAMPLES: 48,
  MIN_CURVE_SAMPLES: 8,
  MAX_MAGNITUDE: 1e12,
});

const clean_plain_text = (max: number, min = 1) =>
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

export const widget_artifact_schema = z.object({
  version: z.literal(1),
  format: z.literal('widget'),
  subtitle: clean_plain_text(240),
  parameters: z.array(widget_parameter_schema).min(1).max(WIDGET_LIMITS.MAX_PARAMS),
  outputs: z.array(widget_output_schema).min(1).max(WIDGET_LIMITS.MAX_OUTPUTS),
  curve: widget_curve_schema.optional(),
  presets: z.array(widget_preset_schema).max(WIDGET_LIMITS.MAX_PRESETS).optional(),
}).strict().superRefine((data, ctx) => {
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
});

export type WidgetArtifactData = z.infer<typeof widget_artifact_schema>;

export function parse_widget_artifact(raw: unknown): WidgetArtifactData | null {
  const parsed = widget_artifact_schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function defaultWidgetValues(widget: WidgetArtifactData): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of widget.parameters) {
    out[p.id] = p.kind === 'toggle' ? (p.defaultOn ? p.onValue : p.offValue) : p.defaultValue;
  }
  return out;
}

export function evaluateWidgetOutputs(
  widget: WidgetArtifactData,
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
  widget: WidgetArtifactData,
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
