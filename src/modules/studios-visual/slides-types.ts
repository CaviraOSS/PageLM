export type visual_source_ref = {
  sourceId: string;
  filename: string;
  revision: number;
  page: number | null;
  excerpt: string;
};

export type visual_provenance = {
  generatedBy: 'ai' | 'deterministic' | 'smartnotes';
  notebookId: string | null;
  notebookTitle: string | null;
  sourceIds: string[];
  sourceRevisions: Record<string, number>;
  sources: { id: string; filename: string; revision: number; pageCount: number | null; excerpt: string }[];
  smartNoteId: string | null;
  smartNoteTitle: string | null;
  createdAt: number;
};

// ============================================================================
// 1. SLIDE STUDIO TYPES & THEME PRESETS
// ============================================================================

export const SLIDE_LAYOUT_IDS = [
  'title',
  'two-column',
  'visual-bullets',
  'comparison',
  'timeline',
  'quote-formula',
  'diagram',
] as const;

export type SlideLayout = (typeof SLIDE_LAYOUT_IDS)[number];

export const SLIDE_LAYOUT_META: readonly { id: SlideLayout; label: string; summary: string }[] = [
  { id: 'title', label: 'Title & Hero', summary: 'Opening or section cover with thesis statement and key takeaway' },
  { id: 'two-column', label: 'Two-Column', summary: 'Balanced dual-column synthesis for paired concepts or theory vs practice' },
  { id: 'visual-bullets', label: 'Visual + Bullets', summary: 'Spotlight metric/callout card paired with structured teaching points' },
  { id: 'comparison', label: 'Comparison', summary: 'Side-by-side contrast matrix with synthesis verdict' },
  { id: 'timeline', label: 'Timeline', summary: 'Sequential milestones, derivations, or chronological phases' },
  { id: 'quote-formula', label: 'Quote / Formula', summary: 'Mathematical law or primary-source quotation with analytical breakdown' },
  { id: 'diagram', label: 'Diagram', summary: 'Vector node-and-edge concept flow, cycle, or hierarchy' },
];

export const SLIDE_THEME_IDS = [
  'amoled-noir',
  'academic-slate',
  'ivory-editorial',
  'emerald-seminar',
  'crimson-keynote',
] as const;

export type SlideThemeId = (typeof SLIDE_THEME_IDS)[number];

export type SlideThemeSpec = {
  id: SlideThemeId;
  label: string;
  dark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  ink: string;
  muted: string;
  accent: string;
  accentSoft: string;
  headingFont: string;
  bodyFont: string;
};

export const SLIDE_THEMES: Record<SlideThemeId, SlideThemeSpec> = {
  'amoled-noir': {
    id: 'amoled-noir',
    label: 'AMOLED Noir',
    dark: true,
    bg: '#060609',
    surface: '#0f1017',
    surfaceAlt: '#151722',
    border: '#252838',
    ink: '#f5f6fa',
    muted: '#9ca1b4',
    accent: '#9db4ff',
    accentSoft: '#192038',
    headingFont: 'Calibri',
    bodyFont: 'Calibri',
  },
  'academic-slate': {
    id: 'academic-slate',
    label: 'Academic Slate',
    dark: true,
    bg: '#0b1220',
    surface: '#121d33',
    surfaceAlt: '#192742',
    border: '#283a5e',
    ink: '#f1f5f9',
    muted: '#94a3b8',
    accent: '#38bdf8',
    accentSoft: '#122c44',
    headingFont: 'Georgia',
    bodyFont: 'Calibri',
  },
  'ivory-editorial': {
    id: 'ivory-editorial',
    label: 'Ivory Editorial',
    dark: false,
    bg: '#faf7f2',
    surface: '#ffffff',
    surfaceAlt: '#f2ece1',
    border: '#ded5c5',
    ink: '#1c1917',
    muted: '#57534e',
    accent: '#b45309',
    accentSoft: '#f7e8d4',
    headingFont: 'Georgia',
    bodyFont: 'Calibri',
  },
  'emerald-seminar': {
    id: 'emerald-seminar',
    label: 'Emerald Seminar',
    dark: true,
    bg: '#06110e',
    surface: '#0c1d18',
    surfaceAlt: '#122922',
    border: '#1f4237',
    ink: '#ecfdf5',
    muted: '#91b4a8',
    accent: '#6ee7b7',
    accentSoft: '#113328',
    headingFont: 'Calibri',
    bodyFont: 'Calibri',
  },
  'crimson-keynote': {
    id: 'crimson-keynote',
    label: 'Crimson Keynote',
    dark: true,
    bg: '#10080c',
    surface: '#1b0f15',
    surfaceAlt: '#26151e',
    border: '#3f2231',
    ink: '#fff1f2',
    muted: '#bfa3ae',
    accent: '#fb7185',
    accentSoft: '#351521',
    headingFont: 'Georgia',
    bodyFont: 'Calibri',
  },
};

export type SlideMilestone = {
  id: string;
  label: string;
  title: string;
  detail: string;
};

export type SlideDiagramNode = {
  id: string;
  label: string;
  detail: string;
};

export type SlideDiagramEdge = {
  from: string;
  to: string;
  label?: string;
};

export type SlideItem = {
  id: string;
  layout: SlideLayout;
  kicker: string;
  title: string;
  subtitle: string;
  takeaway: string;
  bullets: string[];
  leftTitle: string;
  leftBullets: string[];
  rightTitle: string;
  rightBullets: string[];
  visualMetric: string;
  visualCaption: string;
  visualItems: string[];
  verdict: string;
  milestones: SlideMilestone[];
  formulaLatex: string;
  quote: string;
  attribution: string;
  diagramKind: 'flow' | 'cycle' | 'hierarchy';
  nodes: SlideDiagramNode[];
  edges: SlideDiagramEdge[];
  speakerNotes: string;
  sourceRefs: visual_source_ref[];
};

export type SlideDeckRecord = {
  id: string;
  title: string;
  subtitle: string;
  topic: string;
  subject: string;
  theme: SlideThemeId;
  slides: SlideItem[];
  warnings: string[];
  provenance: visual_provenance;
  created: number;
  updated: number;
};

// ============================================================================
// 2. INFOGRAPHIC STUDIO TYPES & PALETTES
// ============================================================================

export const INFOGRAPHIC_KIND_IDS = [
  'educational-overview',
  'chronological-timeline',
  'process-blueprint',
  'comparison-matrix',
  'study-poster',
] as const;

export type InfographicKind = (typeof INFOGRAPHIC_KIND_IDS)[number];

export const INFOGRAPHIC_KIND_META: readonly { id: InfographicKind; label: string; summary: string }[] = [
  { id: 'educational-overview', label: 'Educational Overview', summary: 'KPI metric strip, concept grid, and synthesis callouts' },
  { id: 'chronological-timeline', label: 'Chronological Timeline', summary: 'Alternating milestone spine with dates, phases, and causal links' },
  { id: 'process-blueprint', label: 'Process Flow Blueprint', summary: 'Directional mechanism pipeline with inputs, stages, and outputs' },
  { id: 'comparison-matrix', label: 'Comparison Matrix', summary: 'Multi-criterion contrast grid with synthesis verdict' },
  { id: 'study-poster', label: 'Visual Study Poster', summary: 'High-density exam revision poster with core pillars and formulas' },
];

export const INFOGRAPHIC_THEME_IDS = [
  'obsidian-blue',
  'emerald-atlas',
  'amber-chronicle',
  'crimson-signal',
  'ivory-blueprint',
] as const;

export type InfographicThemeId = (typeof INFOGRAPHIC_THEME_IDS)[number];

export type InfographicPalette = {
  id: InfographicThemeId;
  label: string;
  dark: boolean;
  bg: string;
  panel: string;
  panelAlt: string;
  border: string;
  grid: string;
  ink: string;
  muted: string;
  accent: string;
  accentSecondary: string;
};

export const INFOGRAPHIC_THEMES: Record<InfographicThemeId, InfographicPalette> = {
  'obsidian-blue': {
    id: 'obsidian-blue',
    label: 'Obsidian Blue',
    dark: true,
    bg: '#06070b',
    panel: '#0e111a',
    panelAlt: '#141826',
    border: '#242b3d',
    grid: '#141824',
    ink: '#f4f6fb',
    muted: '#949cb3',
    accent: '#8ab4ff',
    accentSecondary: '#5eead4',
  },
  'emerald-atlas': {
    id: 'emerald-atlas',
    label: 'Emerald Atlas',
    dark: true,
    bg: '#050d0a',
    panel: '#0c1a15',
    panelAlt: '#12261f',
    border: '#1f3d32',
    grid: '#0f201a',
    ink: '#ecfdf5',
    muted: '#8fb3a5',
    accent: '#6ee7b7',
    accentSecondary: '#93c5fd',
  },
  'amber-chronicle': {
    id: 'amber-chronicle',
    label: 'Amber Chronicle',
    dark: true,
    bg: '#0b0805',
    panel: '#16110b',
    panelAlt: '#211910',
    border: '#382a1b',
    grid: '#1b140d',
    ink: '#fef7ed',
    muted: '#baa68e',
    accent: '#f5be6b',
    accentSecondary: '#fda4af',
  },
  'crimson-signal': {
    id: 'crimson-signal',
    label: 'Crimson Signal',
    dark: true,
    bg: '#0d0609',
    panel: '#180c12',
    panelAlt: '#23121a',
    border: '#3d1f2d',
    grid: '#1c0f16',
    ink: '#fff1f2',
    muted: '#bca0ab',
    accent: '#fb7185',
    accentSecondary: '#c4b5fd',
  },
  'ivory-blueprint': {
    id: 'ivory-blueprint',
    label: 'Ivory Blueprint',
    dark: false,
    bg: '#f8f6f0',
    panel: '#ffffff',
    panelAlt: '#efeae0',
    border: '#d5cdbd',
    grid: '#ebe5d8',
    ink: '#191816',
    muted: '#5c574f',
    accent: '#1d4ed8',
    accentSecondary: '#b45309',
  },
};

export type InfographicStat = {
  id: string;
  value: string;
  unit: string;
  label: string;
  note: string;
};

export type InfographicNode = {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  detail: string;
  tag: string;
  accent: string;
};

export type InfographicCallout = {
  id: string;
  tone: 'insight' | 'warning' | 'formula' | 'takeaway';
  title: string;
  body: string;
};

export type InfographicMatrixRow = {
  id: string;
  criterion: string;
  values: string[];
};

export type InfographicGeometry = {
  aspect: 'poster' | 'widescreen' | 'tall';
  columns: 2 | 3;
  density: 'compact' | 'balanced' | 'spacious';
  cornerRadius: number;
  showGrid: boolean;
};

export type InfographicRecord = {
  id: string;
  title: string;
  subtitle: string;
  topic: string;
  subject: string;
  kind: InfographicKind;
  theme: InfographicThemeId;
  accentOverride: string;
  geometry: InfographicGeometry;
  stats: InfographicStat[];
  nodes: InfographicNode[];
  callouts: InfographicCallout[];
  matrix: {
    subjects: string[];
    rows: InfographicMatrixRow[];
    verdict: string;
  };
  warnings: string[];
  provenance: visual_provenance;
  created: number;
  updated: number;
};

// ============================================================================
// 3. WHITEBOARD TYPES
// ============================================================================

export type WhiteboardStroke = {
  id: string;
  tool: 'pen' | 'highlighter';
  color: string;
  width: number;
  opacity: number;
  points: [number, number, number][];
};

export type WhiteboardShape = {
  id: string;
  kind: 'rect' | 'ellipse' | 'diamond' | 'line' | 'arrow';
  x: number;
  y: number;
  w: number;
  h: number;
  x2?: number;
  y2?: number;
  stroke: string;
  fill: string;
  strokeWidth: number;
  label: string;
};

export type StickyColor = 'amber' | 'cyan' | 'emerald' | 'violet' | 'rose' | 'slate';

export type WhiteboardSticky = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: StickyColor;
  title: string;
  text: string;
};

export type WhiteboardEquation = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  latex: string;
  notes: string;
};

export type WhiteboardImage = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  caption: string;
  dataUrl: string;
};

export type WhiteboardSolutionCard = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  mode: 'deterministic-math' | 'ai-tutor' | 'hybrid';
  prompt: string;
  expression: string;
  summary: string;
  finalAnswer: string;
  steps: { title: string; detail: string }[];
  verification: string;
  created: number;
};

export type WhiteboardViewport = {
  panX: number;
  panY: number;
  zoom: number;
  grid: 'dots' | 'grid' | 'none';
};

export type WhiteboardRecord = {
  id: string;
  title: string;
  topic: string;
  notebookId: string | null;
  viewport: WhiteboardViewport;
  strokes: WhiteboardStroke[];
  shapes: WhiteboardShape[];
  stickies: WhiteboardSticky[];
  equations: WhiteboardEquation[];
  images: WhiteboardImage[];
  solutions: WhiteboardSolutionCard[];
  created: number;
  updated: number;
};

// ============================================================================
// 4. VIVA STUDIO TYPES & PERSONA METADATA
// ============================================================================

export const VIVA_PERSONAS = ['supportive', 'rigorous', 'clinical'] as const;
export type VivaPersona = (typeof VIVA_PERSONAS)[number];

export const VIVA_DIFFICULTIES = ['foundational', 'intermediate', 'advanced', 'doctoral'] as const;
export type VivaDifficulty = (typeof VIVA_DIFFICULTIES)[number];

export const VIVA_PERSONA_META: readonly { id: VivaPersona; label: string; title: string; summary: string }[] = [
  {
    id: 'supportive',
    label: 'Supportive Mentor',
    title: 'Dr. Elena Vance (Academic Advisor)',
    summary: 'Encouraging oral coach who scaffolds vague answers with constructive clarifying follow-ups.',
  },
  {
    id: 'rigorous',
    label: 'Rigorous Viva Committee',
    title: 'Prof. Arthur Sterling (Thesis Defence Chair)',
    summary: 'Demanding viva panel testing causal precision, edge-case boundary proofs, and source evidence.',
  },
  {
    id: 'clinical',
    label: 'Structured Practical Examiner',
    title: 'Dr. Priya Nair (Applied Oral Examiner)',
    summary: 'Crisp, structured competency check probing diagnostic reasoning and applied mechanisms.',
  },
];

export type VivaRubricDimension = {
  score: number;
  max: 5;
  feedback: string;
};

export type VivaTurnRubric = {
  clarity: VivaRubricDimension;
  conceptualAccuracy: VivaRubricDimension;
  depth: VivaRubricDimension;
  evidenceUse: VivaRubricDimension;
  total: number;
  maxTotal: 20;
  percent: number;
  strengths: string[];
  gaps: string[];
  examinerFeedback: string;
};

export type VivaAnswerRecord = {
  text: string;
  inputMode: 'voice' | 'typed';
  submittedAt: number;
};

export type VivaCompetencyItem = {
  id: string;
  number: number;
  concept: string;
  question: string;
  expectedPoints: string[];
  defenceAngle: string;
  modelAnswer: string;
  sourceRefs: visual_source_ref[];
  primaryAnswer: VivaAnswerRecord | null;
  followUpQuestion: string | null;
  followUpReason: string | null;
  followUpAnswer: VivaAnswerRecord | null;
  rubric: VivaTurnRubric | null;
};

export type VivaSummaryReport = {
  overallPercent: number;
  verdict: 'Distinction' | 'Merit' | 'Pass' | 'Developing — Needs Revision';
  averages: {
    clarity: number;
    conceptualAccuracy: number;
    depth: number;
    evidenceUse: number;
  };
  commendedStrengths: string[];
  priorityRevisionConcepts: string[];
  committeeClosingStatement: string;
  masteryLoggedCount: number;
  completedAt: number;
};

export type VivaSessionRecord = {
  id: string;
  title: string;
  topic: string;
  subject: string;
  persona: VivaPersona;
  difficulty: VivaDifficulty;
  status: 'active' | 'completed';
  currentQuestionIndex: number;
  awaitingFollowUp: boolean;
  openingStatement: string;
  items: VivaCompetencyItem[];
  summary: VivaSummaryReport | null;
  warnings: string[];
  provenance: visual_provenance;
  created: number;
  updated: number;
};
