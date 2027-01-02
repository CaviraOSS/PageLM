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

export {
  WIDGET_LIMITS,
  widget_slider_param_schema,
  widget_select_param_schema,
  widget_toggle_param_schema,
  widget_parameter_schema,
  widget_output_schema,
  widget_curve_schema,
  widget_preset_schema,
  widget_artifact_schema,
  parse_widget_artifact,
  defaultWidgetValues,
  evaluateWidgetOutputs,
  evaluateWidgetCurve,
  is_editable_widget,
} from '../../../../modules/ai/chat-widget-schema.ts';
export type {
  FormulaWidgetData,
  CalculatorWidgetData,
  EditableWidgetData,
  QuizWidgetData,
  ExplainerWidgetData,
  ComparisonWidgetData,
  ProgressWidgetData,
  ThreeMoleculeWidgetData,
  ThreeMathSurfaceWidgetData,
  ThreePhysicsLabWidgetData,
  ThreeAstronomyWidgetData,
  ThreeCrossSectionWidgetData,
  WidgetArtifactData,
  WidgetParameter,
  WidgetOutput,
  WidgetCurve,
  WidgetPreset,
} from '../../../../modules/ai/chat-widget-schema.ts';
