export type SubjectDomainId =
  | 'physics'
  | 'chemistry'
  | 'mathematics'
  | 'biology'
  | 'geography'
  | 'cs'
  | 'astronomy'
  | 'economics';

export type SimulationModuleId =
  | 'physics-pendulum'
  | 'physics-circuit'
  | 'physics-optics'
  | 'physics-waves'
  | 'physics-projectile'
  | 'chem-vsepr'
  | 'chem-orbitals'
  | 'chem-kinetics'
  | 'chem-titration'
  | 'math-plotter'
  | 'math-vectors'
  | 'math-geometry'
  | 'bio-cell'
  | 'bio-anatomy'
  | 'bio-genetics'
  | 'bio-processes'
  | 'geo-climate'
  | 'geo-elevation'
  | 'geo-tectonics'
  | 'cs-sorting'
  | 'cs-trees'
  | 'cs-dijkstra'
  | 'cs-structures'
  | 'astro-orbits'
  | 'econ-market';

export type SliderParamSpec = {
  kind: 'slider';
  key: string;
  label: string;
  unit?: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
};

export type SelectParamSpec = {
  kind: 'select';
  key: string;
  label: string;
  options: { value: string; label: string }[];
  defaultValue: string;
};

export type ExpressionParamSpec = {
  kind: 'expression';
  key: string;
  label: string;
  placeholder: string;
  defaultValue: string;
};

export type ToggleParamSpec = {
  kind: 'toggle';
  key: string;
  label: string;
  defaultValue: boolean;
};

export type SimulationParamSpec =
  | SliderParamSpec
  | SelectParamSpec
  | ExpressionParamSpec
  | ToggleParamSpec;

export type SimulationParamValue = number | string | boolean;
export type SimulationParams = Record<string, SimulationParamValue>;

export type SimulationPreset = {
  id: string;
  label: string;
  description: string;
  params: SimulationParams;
};

export type SimulationReadout = {
  id: string;
  label: string;
  value: string;
  unit?: string;
  tone?: 'default' | 'accent' | 'good' | 'warn' | 'bad';
  detail?: string;
};

export type PlaybackMode =
  | { kind: 'continuous'; durationSec: number; dtSec: number; loop?: boolean }
  | { kind: 'discrete'; totalStepsFallback: number }
  | { kind: 'interactive' };

export type SimulationModuleMeta = {
  id: SimulationModuleId;
  domain: SubjectDomainId;
  title: string;
  subtitle: string;
  equations: string[];
  params: SimulationParamSpec[];
  presets: SimulationPreset[];
  playback: PlaybackMode;
  keywords: string[];
};

export type SubjectDomainMeta = {
  id: SubjectDomainId;
  label: string;
  shortLabel: string;
  accent: string;
  description: string;
};

export type SimulationEvaluation<TPayload = unknown> = {
  moduleId: SimulationModuleId;
  domain: SubjectDomainId;
  params: SimulationParams;
  timeSec: number;
  stepIndex: number;
  totalSteps: number;
  readouts: SimulationReadout[];
  summary: string;
  warnings: string[];
  payload: TPayload;
};
