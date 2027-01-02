import { z } from 'zod';
import { notes_component_text } from './notes_kit.ts';
import type { notes } from './notes_schema.ts';
import { formatLatexAsUnicode, formatLatexForPdfFont, replaceInlineMath, sanitizeForPdfOpsans } from './smartnotes-math.ts';

export const STUDY_FORMATS = [
  {
    id: 'standard',
    label: 'Study Guide',
    shortLabel: 'Guide',
    description: 'Structured sections, worked examples, callouts, and interactive self-checks.',
  },
  {
    id: 'cheat-sheet',
    label: 'One-page Cheat Sheet',
    shortLabel: 'Cheat Sheet',
    description: 'High-density multi-column reference cards, core rules, micro-tables, and pitfalls.',
  },
  {
    id: 'formula-glossary',
    label: 'Formula Sheet & Glossary',
    shortLabel: 'Formulas & Terms',
    description: 'Numbered equations with variable/SI-unit breakdowns paired with a precision glossary.',
  },
  {
    id: 'cornell',
    label: 'Cornell Notes',
    shortLabel: 'Cornell',
    description: 'Cue column recall prompts on the left, structured notes on the right, and summary footer.',
  },
  {
    id: 'handwritten',
    label: 'Handwritten Revision Sheet',
    shortLabel: 'Handwritten',
    description: 'Ruled exam-eve notebook aesthetic with ink hierarchy, margin cues, and memory hooks.',
  },
] as const;

export const study_format_ids = ['standard', 'cheat-sheet', 'formula-glossary', 'cornell', 'handwritten'] as const;
export type StudyFormat = (typeof study_format_ids)[number];
export const study_format_schema = z.enum(study_format_ids);

export const CALLOUT_TONES = ['idea', 'tip', 'caution', 'definition', 'mnemonic'] as const;
export type CalloutTone = (typeof CALLOUT_TONES)[number];

export function makeBlockId(prefix = 'blk'): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return prefix + '_' + globalThis.crypto.randomUUID().slice(0, 12);
  }
  return prefix + '_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

const id_schema = z.string().trim().min(1).max(80);

export const equation_variable_schema = z.object({
  symbol: z.string().trim().min(1).max(80),
  meaning: z.string().trim().min(1).max(300),
  unit: z.string().trim().max(80).optional(),
}).strict();

export const list_item_schema = z.object({
  id: id_schema,
  text: z.string().max(1200),
  checked: z.boolean().optional(),
}).strict();

export const smartnotes_block_schema = z.discriminatedUnion('type', [
  z.object({
    id: id_schema,
    type: z.literal('heading'),
    level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    text: z.string().max(240),
    cue: z.string().max(240).optional(),
    collapsed: z.boolean().optional(),
  }).strict(),
  z.object({
    id: id_schema,
    type: z.literal('paragraph'),
    text: z.string().max(6000),
    cue: z.string().max(240).optional(),
  }).strict(),
  z.object({
    id: id_schema,
    type: z.literal('callout'),
    tone: z.enum(CALLOUT_TONES),
    label: z.string().max(120),
    text: z.string().max(3500),
  }).strict(),
  z.object({
    id: id_schema,
    type: z.literal('list'),
    style: z.enum(['bullet', 'numbered', 'checklist']),
    title: z.string().max(180),
    items: z.array(list_item_schema).min(1).max(40),
  }).strict(),
  z.object({
    id: id_schema,
    type: z.literal('table'),
    caption: z.string().max(240).optional(),
    columns: z.array(z.string().max(140)).min(2).max(8),
    rows: z.array(z.array(z.string().max(800)).min(2).max(8)).min(1).max(30),
  }).strict(),
  z.object({
    id: id_schema,
    type: z.literal('equation'),
    latex: z.string().max(4000),
    label: z.string().max(140).optional(),
    notes: z.string().max(1200).optional(),
    variables: z.array(equation_variable_schema).max(16).optional(),
  }).strict(),
  z.object({
    id: id_schema,
    type: z.literal('code'),
    language: z.string().max(40),
    title: z.string().max(140).optional(),
    code: z.string().max(12000),
  }).strict(),
  z.object({
    id: id_schema,
    type: z.literal('collapsible'),
    summary: z.string().max(240),
    body: z.string().max(6000),
    defaultOpen: z.boolean().optional(),
  }).strict(),
  z.object({
    id: id_schema,
    type: z.literal('quiz'),
    question: z.string().max(800),
    options: z.array(z.string().max(400)).max(6).optional(),
    correctIndex: z.number().int().min(0).max(5).optional(),
    answer: z.string().max(2500),
    hint: z.string().max(600).optional(),
  }).strict(),
  z.object({
    id: id_schema,
    type: z.literal('component'),
    name: z.string().trim().min(1).max(80),
    props: z.record(z.string(), z.unknown()),
    caption: z.string().max(400).optional(),
  }).strict(),
]);

export type SmartNotesBlock = z.infer<typeof smartnotes_block_schema>;
export type EquationVariable = z.infer<typeof equation_variable_schema>;
export type QuizBlock = Extract<SmartNotesBlock, { type: 'quiz' }>;

export const smartnotes_glossary_item_schema = z.object({
  id: id_schema,
  term: z.string().trim().min(1).max(140),
  definition: z.string().trim().min(1).max(1000),
  formula: z.string().max(400).optional(),
}).strict();

export type SmartNotesGlossaryItem = z.infer<typeof smartnotes_glossary_item_schema>;

export const smartnotes_footnote_schema = z.object({
  id: id_schema,
  number: z.number().int().min(1).max(200),
  citationId: z.string().max(32).optional(),
  title: z.string().trim().min(1).max(260),
  pageLabel: z.string().max(64).optional(),
  url: z.string().max(1200).optional(),
  sourceId: z.string().max(80).optional(),
  excerpt: z.string().max(1200).optional(),
}).strict();

export type SmartNotesFootnote = z.infer<typeof smartnotes_footnote_schema>;

export const smartnotes_document_schema = z.object({
  id: id_schema,
  title: z.string().trim().min(1).max(240),
  subtitle: z.string().max(320).default(''),
  summary: z.string().max(4000).default(''),
  studyFormat: study_format_schema.default('standard'),
  blocks: z.array(smartnotes_block_schema).max(250),
  glossary: z.array(smartnotes_glossary_item_schema).max(60).default([]),
  footnotes: z.array(smartnotes_footnote_schema).max(80).default([]),
  updatedAt: z.number().int().nonnegative().default(() => Date.now()),
}).strict();

export type SmartNotesDocument = z.infer<typeof smartnotes_document_schema>;

export type SmartNotesSnapshot = {
  id: string;
  label: string;
  studyFormat: StudyFormat;
  createdAt: number;
  wordCount: number;
  blockCount: number;
  document: SmartNotesDocument;
};

export const template_preset_settings_schema = z.object({
  style: z.string().max(100).optional(),
  palette: z.string().max(40).optional(),
  surface: z.string().max(40).optional(),
  design: z.string().max(40).optional(),
  accent: z.string().max(16).optional(),
  guideLength: z.string().max(32).optional(),
  guideDetail: z.string().max(32).optional(),
}).strict();

export type TemplatePresetSettings = z.infer<typeof template_preset_settings_schema>;

export const smartnotes_template_schema = z.object({
  id: id_schema,
  name: z.string().trim().min(1).max(120),
  description: z.string().max(320).default(''),
  studyFormat: study_format_schema.default('standard'),
  builtin: z.boolean().optional(),
  summaryPlaceholder: z.string().max(1500).optional(),
  blocks: z.array(smartnotes_block_schema).min(1).max(120),
  glossary: z.array(smartnotes_glossary_item_schema).max(40).default([]),
  presetSettings: template_preset_settings_schema.optional(),
  createdAt: z.number().int().nonnegative().default(() => Date.now()),
}).strict();

export type SmartNotesTemplate = z.infer<typeof smartnotes_template_schema>;

export type TocItem = {
  id: string;
  level: 1 | 2 | 3;
  text: string;
  numberLabel: string;
  collapsed: boolean;
  blockIndex: number;
};

export type CornellRow = {
  id: string;
  cue: string;
  heading?: string;
  headingId?: string;
  level?: 1 | 2 | 3;
  blocks: SmartNotesBlock[];
};

export type DraftFlashcard = {
  id: string;
  question: string;
  answer: string;
  tag: string;
};

export type BlockInsertSpec = {
  key: string;
  slash: string;
  label: string;
  badge: string;
  description: string;
  create: () => SmartNotesBlock;
};
export const BLOCK_INSERT_CATALOG: readonly BlockInsertSpec[] = [
  {
    key: 'h1',
    slash: '/h1',
    label: 'Section Heading',
    badge: 'H1',
    description: 'Top-level chapter or topic heading in TOC',
    create: () => ({ id: makeBlockId('h'), type: 'heading', level: 1, text: 'New section', cue: 'Key question?' }),
  },
  {
    key: 'h2',
    slash: '/h2',
    label: 'Subheading',
    badge: 'H2',
    description: 'Sub-topic heading nested in Table of Contents',
    create: () => ({ id: makeBlockId('h'), type: 'heading', level: 2, text: 'Subtopic', cue: '' }),
  },
  {
    key: 'h3',
    slash: '/h3',
    label: 'Minor Heading',
    badge: 'H3',
    description: 'Compact third-level heading',
    create: () => ({ id: makeBlockId('h'), type: 'heading', level: 3, text: 'Concept detail', cue: '' }),
  },
  {
    key: 'paragraph',
    slash: '/text',
    label: 'Paragraph',
    badge: '¶',
    description: 'Study prose with inline $LaTeX$ math and [1] footnotes',
    create: () => ({ id: makeBlockId('p'), type: 'paragraph', text: '' }),
  },
  {
    key: 'equation',
    slash: '/equation',
    label: 'Math Equation',
    badge: '∑',
    description: 'Display LaTeX formula with live preview and variables',
    create: () => ({
      id: makeBlockId('eq'),
      type: 'equation',
      label: 'Key Formula',
      latex: '\\eta = 1 - \\frac{T_C}{T_H}',
      notes: 'State conditions under which this relation holds.',
      variables: [
        { symbol: '\\eta', meaning: 'Thermal efficiency', unit: 'dimensionless' },
        { symbol: 'T_C, T_H', meaning: 'Cold and hot reservoir temperatures', unit: 'K' },
      ],
    }),
  },
  {
    key: 'callout',
    slash: '/callout',
    label: 'Callout Box',
    badge: '!',
    description: 'Highlighted key idea, tip, caution, definition, or mnemonic',
    create: () => ({ id: makeBlockId('cal'), type: 'callout', tone: 'idea', label: 'Core Principle', text: '' }),
  },
  {
    key: 'bullet',
    slash: '/list',
    label: 'Bullet List',
    badge: '•',
    description: 'Structured key points',
    create: () => ({
      id: makeBlockId('lst'),
      type: 'list',
      style: 'bullet',
      title: '',
      items: [{ id: makeBlockId('li'), text: '' }],
    }),
  },
  {
    key: 'checklist',
    slash: '/checklist',
    label: 'Revision Checklist',
    badge: '✓',
    description: 'Trackable study steps or exam mastery items',
    create: () => ({
      id: makeBlockId('chk'),
      type: 'list',
      style: 'checklist',
      title: 'Mastery checks',
      items: [{ id: makeBlockId('li'), text: 'Verify boundary conditions', checked: false }],
    }),
  },
  {
    key: 'table',
    slash: '/table',
    label: 'Comparison Table',
    badge: '⊞',
    description: 'Structured rows and columns with inline math support',
    create: () => ({
      id: makeBlockId('tbl'),
      type: 'table',
      caption: '',
      columns: ['Concept', 'Mechanism', 'Key Distinction'],
      rows: [
        ['Case A', '', ''],
        ['Case B', '', ''],
      ],
    }),
  },
  {
    key: 'code',
    slash: '/code',
    label: 'Code / Algorithm',
    badge: '</>',
    description: 'Syntax-labeled code, SQL, or pseudocode block',
    create: () => ({
      id: makeBlockId('cod'),
      type: 'code',
      language: 'python',
      title: 'Algorithm',
      code: 'def solve(x):\n    return x',
    }),
  },
  {
    key: 'collapsible',
    slash: '/toggle',
    label: 'Collapsible Section',
    badge: '▸',
    description: 'Foldable derivation, proof walkthrough, or deep dive',
    create: () => ({
      id: makeBlockId('col'),
      type: 'collapsible',
      summary: 'Derivation / Worked Proof',
      body: 'Step 1: Start from fundamental conservation law...',
      defaultOpen: false,
    }),
  },
  {
    key: 'quiz',
    slash: '/quiz',
    label: 'Quick Self-Check',
    badge: '?',
    description: 'Interactive recall question toggle embedded in web notes',
    create: () => ({
      id: makeBlockId('qz'),
      type: 'quiz',
      question: 'Why does this condition fail when the process is irreversible?',
      options: [
        'Entropy generation adds a positive term ΔS_gen > 0',
        'Internal energy ceases to be a state function',
        'Heat transfer becomes independent of path',
      ],
      correctIndex: 0,
      hint: 'Compare reversible dQ/T against Clausius inequality.',
      answer: 'Irreversibilities generate internal entropy (ΔS_gen > 0), reducing net work below the reversible bound.',
    }),
  },
] as const;

export function createStarterDocument(studyFormat: StudyFormat = 'standard'): SmartNotesDocument {
  const baseTemplate = BUILTIN_SMARTNOTES_TEMPLATES.find(t => t.studyFormat === studyFormat) ?? BUILTIN_SMARTNOTES_TEMPLATES[0];
  return applyTemplateToDocument(baseTemplate);
}

export function extractDocumentToc(doc: SmartNotesDocument): TocItem[] {
  const toc: TocItem[] = [];
  let h1 = 0;
  let h2 = 0;
  let h3 = 0;
  doc.blocks.forEach((block, index) => {
    if (block.type !== 'heading') return;
    if (block.level === 1) {
      h1++;
      h2 = 0;
      h3 = 0;
    } else if (block.level === 2) {
      if (h1 === 0) h1 = 1;
      h2++;
      h3 = 0;
    } else {
      if (h1 === 0) h1 = 1;
      if (h2 === 0) h2 = 1;
      h3++;
    }
    const numberLabel =
      block.level === 1 ? String(h1) : block.level === 2 ? h1 + '.' + h2 : h1 + '.' + h2 + '.' + h3;
    toc.push({
      id: block.id,
      level: block.level,
      text: block.text.trim() || 'Untitled heading',
      numberLabel,
      collapsed: Boolean(block.collapsed),
      blockIndex: index,
    });
  });
  return toc;
}

export function computeCollapsedBlockIds(blocks: readonly SmartNotesBlock[]): {
  hiddenIds: Set<string>;
  foldedCounts: Map<string, number>;
} {
  const hiddenIds = new Set<string>();
  const foldedCounts = new Map<string, number>();
  let collapseLevel: 1 | 2 | 3 | null = null;
  let collapseOwnerId: string | null = null;

  for (const block of blocks) {
    if (block.type === 'heading') {
      if (collapseLevel !== null && block.level <= collapseLevel) {
        collapseLevel = null;
        collapseOwnerId = null;
      }
      if (collapseLevel !== null && collapseOwnerId) {
        hiddenIds.add(block.id);
        foldedCounts.set(collapseOwnerId, (foldedCounts.get(collapseOwnerId) ?? 0) + 1);
        continue;
      }
      if (block.collapsed) {
        collapseLevel = block.level;
        collapseOwnerId = block.id;
        foldedCounts.set(block.id, 0);
      }
      continue;
    }
    if (collapseLevel !== null && collapseOwnerId) {
      hiddenIds.add(block.id);
      foldedCounts.set(collapseOwnerId, (foldedCounts.get(collapseOwnerId) ?? 0) + 1);
    }
  }
  return { hiddenIds, foldedCounts };
}

export function blockPlainText(block: SmartNotesBlock): string {
  switch (block.type) {
    case 'heading':
      return [block.text, block.cue].filter(Boolean).join(' — ');
    case 'paragraph':
      return block.text;
    case 'callout':
      return block.label + ': ' + block.text;
    case 'list':
      return [block.title, ...block.items.map(i => i.text)].filter(Boolean).join('\n');
    case 'table':
      return [block.caption || '', block.columns.join(' | '), ...block.rows.map(r => r.join(' | '))].filter(Boolean).join('\n');
    case 'equation':
      return [
        block.label || '',
        formatLatexAsUnicode(block.latex),
        block.notes || '',
        ...(block.variables ?? []).map(v => v.symbol + ': ' + v.meaning + (v.unit ? ' (' + v.unit + ')' : '')),
      ]
        .filter(Boolean)
        .join('\n');
    case 'code':
      return [block.title || '', block.code].filter(Boolean).join('\n');
    case 'collapsible':
      return block.summary + '\n' + block.body;
    case 'quiz':
      return block.question + '\n' + block.answer;
    case 'component':
      return [block.caption || '', ...notes_component_text(block.name, block.props)].filter(Boolean).join('\n');
  }
}

export function computeDocumentStats(doc: SmartNotesDocument): {
  words: number;
  blocks: number;
  equations: number;
  quizzes: number;
  footnotes: number;
  terms: number;
} {
  let words = 0;
  let equations = 0;
  let quizzes = 0;
  const countWords = (s: string) => {
    const trimmed = s.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  };
  words += countWords(doc.title) + countWords(doc.summary);
  for (const block of doc.blocks) {
    words += countWords(blockPlainText(block));
    if (block.type === 'equation') equations++;
    else if (block.type === 'quiz') quizzes++;
    else if (/\$\$[\s\S]+?\$\$|\$(?!\s)[^$\n]+?\$/.test(blockPlainText(block))) equations++;
  }
  for (const g of doc.glossary) words += countWords(g.term) + countWords(g.definition);
  return {
    words,
    blocks: doc.blocks.length,
    equations,
    quizzes,
    footnotes: doc.footnotes.length,
    terms: doc.glossary.length,
  };
}

export function buildFootnoteLookup(footnotes: readonly SmartNotesFootnote[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const fn of footnotes) {
    map.set(String(fn.number), fn.number);
    if (fn.citationId) map.set(fn.citationId.toUpperCase(), fn.number);
  }
  return map;
}

export function groupBlocksForCornell(blocks: readonly SmartNotesBlock[]): CornellRow[] {
  const rows: CornellRow[] = [];
  let current: CornellRow | null = null;

  const inferCue = (headingText: string, sectionBlocks: readonly SmartNotesBlock[]): string => {
    const firstQuiz = sectionBlocks.find((b): b is QuizBlock => b.type === 'quiz');
    if (firstQuiz?.question) return firstQuiz.question;
    const firstCallout = sectionBlocks.find(b => b.type === 'callout');
    if (firstCallout && firstCallout.type === 'callout' && firstCallout.label) {
      return firstCallout.label + ' — why & when?';
    }
    const firstEq = sectionBlocks.find(b => b.type === 'equation');
    if (firstEq && firstEq.type === 'equation' && firstEq.label) {
      return 'Formula: ' + firstEq.label;
    }
    const clean = headingText.trim().replace(/[?:.]+$/, '');
    if (!clean) return 'Core concept & recall cue';
    return /^(?:how|why|what|when|where|which)\b/i.test(clean) ? clean + '?' : 'How & why: ' + clean + '?';
  };

  for (const block of blocks) {
    if (block.type === 'heading' && (block.level === 1 || block.level === 2)) {
      if (current) {
        if (!current.cue.trim()) current.cue = inferCue(current.heading ?? '', current.blocks);
        rows.push(current);
      }
      current = {
        id: block.id,
        cue: block.cue?.trim() || '',
        heading: block.text,
        headingId: block.id,
        level: block.level,
        blocks: [],
      };
      continue;
    }
    if (!current) {
      current = {
        id: makeBlockId('cor'),
        cue: (block.type === 'paragraph' && block.cue?.trim()) || 'Core ideas & definitions',
        blocks: [],
      };
    } else if (!current.cue && block.type === 'paragraph' && block.cue?.trim()) {
      current.cue = block.cue.trim();
    }
    current.blocks.push(block);
  }
  if (current) {
    if (!current.cue.trim()) current.cue = inferCue(current.heading ?? '', current.blocks);
    rows.push(current);
  }
  return rows;
}

export function extractFlashcardsFromSelection(
  blocks: readonly SmartNotesBlock[],
  docTitle: string,
  options?: { selectedText?: string; nearestHeading?: string },
): DraftFlashcard[] {
  const tag = (docTitle || 'SmartNotes').trim().slice(0, 120) || 'SmartNotes';
  const cards: DraftFlashcard[] = [];
  const pushCard = (question: string, answer: string) => {
    const q = question.replace(/\s+/g, ' ').trim().slice(0, 2000);
    const a = answer.trim().slice(0, 4000);
    if (q.length >= 3 && a.length >= 2) {
      cards.push({ id: makeBlockId('fc'), question: q, answer: a, tag });
    }
  };

  const selected = options?.selectedText?.trim();
  if (selected) {
    const lines = selected.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    for (const line of lines) {
      const colonMatch = line.match(/^([^:—–-]{2,80})\s*(?::|—|–|\s-\s)\s*(.{6,})$/);
      if (colonMatch) {
        pushCard('Define or explain: ' + colonMatch[1].trim(), colonMatch[2].trim());
      }
    }
    if (!cards.length) {
      const sentences = selected
        .split(/(?<=[.!?])\s+/)
        .map(s => s.trim())
        .filter(Boolean);
      const context = options?.nearestHeading ? ' (' + options.nearestHeading + ')' : '';
      if (sentences.length >= 2) {
        pushCard('Explain the key claim regarding ' + sentences[0].slice(0, 90).replace(/[.!?]+$/, '') + context + '?', selected);
      } else {
        pushCard(
          options?.nearestHeading
            ? 'What is the key takeaway under "' + options.nearestHeading + '"?'
            : 'Recall key concept from ' + tag + ':',
          selected,
        );
      }
    }
    return cards.slice(0, 25);
  }

  let currentHeading = options?.nearestHeading || docTitle || 'this concept';
  for (const block of blocks) {
    if (block.type === 'heading') {
      currentHeading = block.text.trim() || currentHeading;
      if (block.cue?.trim()) {
        pushCard(block.cue.trim(), 'Section: ' + currentHeading);
      }
      continue;
    }
    if (block.type === 'quiz') {
      pushCard(block.question, block.answer);
      continue;
    }
    if (block.type === 'equation') {
      const label = block.label?.trim() || 'key equation in ' + currentHeading;
      const vars = (block.variables ?? [])
        .map(v => '• ' + v.symbol + ': ' + v.meaning + (v.unit ? ' [' + v.unit + ']' : ''))
        .join('\n');
      const eqText = formatLatexAsUnicode(block.latex) + ' (LaTeX: ' + block.latex + ')';
      pushCard(
        'State the formula and variables for: ' + label,
        [eqText, vars, block.notes?.trim() || ''].filter(Boolean).join('\n\n'),
      );
      continue;
    }
    if (block.type === 'callout') {
      const promptPrefix =
        block.tone === 'caution' ? 'What common pitfall or limitation applies to ' :
        block.tone === 'definition' ? 'Define ' :
        block.tone === 'mnemonic' ? 'What memory hook helps recall ' : 'Explain ';
      pushCard(promptPrefix + (block.label || currentHeading) + '?', block.text);
      continue;
    }
    if (block.type === 'collapsible') {
      pushCard(block.summary || 'Walk through: ' + currentHeading, block.body);
      continue;
    }
    if (block.type === 'list') {
      const nonEmpty = block.items.map(i => i.text.trim()).filter(Boolean);
      const colonPairs = nonEmpty
        .map(item => item.match(/^([^:—–-]{2,75})\s*(?::|—|–|\s-\s)\s*(.{4,})$/))
        .filter((m): m is RegExpMatchArray => Boolean(m));
      if (colonPairs.length >= 2) {
        for (const match of colonPairs) {
          pushCard(match[1].trim() + ' (' + (block.title || currentHeading) + ')', match[2].trim());
        }
      } else if (nonEmpty.length) {
        pushCard(
          block.title?.trim() ? 'List the key points for: ' + block.title.trim() : 'What are the key points under "' + currentHeading + '"?',
          nonEmpty.map((t, idx) => (idx + 1) + '. ' + t).join('\n'),
        );
      }
      continue;
    }
    if (block.type === 'table') {
      const [col0, ...restCols] = block.columns;
      for (const row of block.rows) {
        const key = row[0]?.trim();
        if (!key) continue;
        const details = restCols
          .map((col, idx) => col + ': ' + (row[idx + 1]?.trim() || '—'))
          .join('\n');
        pushCard((col0 || 'Item') + ': ' + key + ' (' + (block.caption || currentHeading) + ')', details);
      }
      continue;
    }
    if (block.type === 'code') {
      pushCard(
        'How is "' + (block.title || block.language + ' snippet') + '" implemented in ' + currentHeading + '?',
        block.code,
      );
      continue;
    }
    if (block.type === 'paragraph') {
      const text = block.text.trim();
      if (!text) continue;
      const defMatch = text.match(/^\*\*([^*]{2,80})\*\*\s*(?::|—|–|-|is\b|refers to\b)\s*(.{8,})$/i) ||
        text.match(/^([A-Z][A-Za-z0-9 ()/-]{2,65})\s*(?::|—|–)\s*(.{8,})$/);
      if (defMatch) {
        pushCard('What is ' + defMatch[1].trim() + '?', defMatch[2].trim());
      } else if (block.cue?.trim()) {
        pushCard(block.cue.trim(), text);
      } else {
        const firstSentence = text.split(/(?<=[.!?])\s+/)[0] || text.slice(0, 90);
        const prompt =
          currentHeading && currentHeading !== docTitle
            ? 'Explain "' + currentHeading + '": ' + firstSentence.slice(0, 75).replace(/[.!?]+$/, '') + '…'
            : 'Explain the concept: ' + firstSentence.slice(0, 85).replace(/[.!?]+$/, '') + '?';
        pushCard(prompt, text);
      }
      continue;
    }
    if (block.type === 'component') {
      const clines = notes_component_text(block.name, block.props);
      if (clines.length) {
        pushCard('Summarize ' + (block.caption || block.name) + ' (' + currentHeading + ')', clines.join('\n'));
      }
    }
  }
  return cards.slice(0, 40);
}

export function synthesizeSelfCheckBlocks(doc: SmartNotesDocument): QuizBlock[] {
  const existingQuestions = new Set(
    doc.blocks
      .filter((b): b is QuizBlock => b.type === 'quiz')
      .map(b => b.question.trim().toLowerCase()),
  );
  const generated: QuizBlock[] = [];
  const addQuiz = (question: string, answer: string, hint?: string) => {
    const key = question.trim().toLowerCase();
    if (!key || existingQuestions.has(key) || !answer.trim()) return;
    existingQuestions.add(key);
    generated.push({
      id: makeBlockId('qz'),
      type: 'quiz',
      question: question.trim().slice(0, 800),
      answer: answer.trim().slice(0, 2500),
      ...(hint ? { hint: hint.trim().slice(0, 600) } : {}),
    });
  };

  for (const block of doc.blocks) {
    if (generated.length >= 5) break;
    if (block.type === 'equation' && block.latex.trim()) {
      const name = block.label?.trim() || 'this relationship';
      const varsDesc = (block.variables ?? [])
        .map(v => v.symbol + ': ' + v.meaning + (v.unit ? ' (' + v.unit + ')' : ''))
        .join(' · ');
      addQuiz(
        'Self-check: Write down the governing equation for ' + name + ' and state what each term represents.',
        ('$$' + block.latex + '$$\n' + varsDesc + ' ' + (block.notes ?? '')).trim(),
        block.variables?.[0] ? 'Includes ' + block.variables[0].symbol + ' (' + block.variables[0].meaning + ').' : undefined,
      );
    } else if (block.type === 'callout' && block.text.trim()) {
      addQuiz(
        'Self-check (' + (block.label || block.tone) + '): Why does this rule or caution matter in practice?',
        block.text,
      );
    }
  }
  for (const term of doc.glossary) {
    if (generated.length >= 6) break;
    addQuiz(
      'Self-check term: Define "' + term.term + '" in your own words.',
      term.definition + (term.formula ? ' — Formula: $' + term.formula + '$' : ''),
    );
  }
  if (!generated.length) {
    let lastHeading = doc.title;
    for (const block of doc.blocks) {
      if (generated.length >= 3) break;
      if (block.type === 'heading') lastHeading = block.text || lastHeading;
      else if (block.type === 'paragraph' && block.text.trim().length > 40) {
        addQuiz('Self-check: Summarize the main mechanism in "' + lastHeading + '".', block.text);
      }
    }
  }
  return generated;
}

const STANDALONE_EQUATION_RE = /^\s*(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])\s*$/;

function normalizeCitationMarkers(text: string, lookup: ReadonlyMap<string, number>): string {
  if (!lookup.size || !text) return text;
  return text.replace(/\[(E\d{2}|s\d{1,2})\]/gi, (full, rawId: string) => {
    const num = lookup.get(rawId.toUpperCase());
    return num ? '[' + num + ']' : full;
  });
}

export function notesToEditorDocument(
  note: notes,
  options: {
    id?: string;
    studyFormat?: StudyFormat;
    footnotes?: SmartNotesFootnote[];
  } = {},
): SmartNotesDocument {
  const footnotes = options.footnotes ?? [];
  const lookup = buildFootnoteLookup(footnotes);
  const norm = (s: string) => normalizeCitationMarkers(s, lookup);
  const blocks: SmartNotesBlock[] = [];

  for (const section of note.sections) {
    const headingText = norm(section.heading);
    blocks.push({
      id: makeBlockId('h'),
      type: 'heading',
      level: 1,
      text: headingText,
      cue: /^(?:how|why|what|when)\b/i.test(headingText) ? headingText : 'Explain: ' + headingText,
    });

    for (const blk of section.blocks) {
      if (blk.type === 'paragraph') {
        const text = norm(blk.text);
        const eqMatch = text.match(STANDALONE_EQUATION_RE);
        if (eqMatch) {
          blocks.push({
            id: makeBlockId('eq'),
            type: 'equation',
            latex: (eqMatch[1] ?? eqMatch[2] ?? '').trim(),
            label: section.heading.slice(0, 80),
          });
        } else {
          blocks.push({ id: makeBlockId('p'), type: 'paragraph', text });
        }
      } else if (blk.type === 'callout') {
        blocks.push({
          id: makeBlockId('cal'),
          type: 'callout',
          tone: blk.tone,
          label: norm(blk.label),
          text: norm(blk.text),
        });
      } else if (blk.type === 'list') {
        blocks.push({
          id: makeBlockId('lst'),
          type: 'list',
          style: 'bullet',
          title: norm(blk.title),
          items: blk.items.map(item => ({ id: makeBlockId('li'), text: norm(item) })),
        });
      } else if (blk.type === 'table') {
        blocks.push({
          id: makeBlockId('tbl'),
          type: 'table',
          columns: blk.columns.map(norm),
          rows: blk.rows.map(row => row.map(norm)),
        });
      } else if (blk.type === 'example') {
        blocks.push({
          id: makeBlockId('col'),
          type: 'collapsible',
          summary: 'Worked Example: ' + norm(blk.question),
          body: norm(blk.explanation),
          defaultOpen: true,
        });
      } else if (blk.type === 'component') {
        blocks.push({
          id: makeBlockId('cmp'),
          type: 'component',
          name: blk.name,
          props: (blk.props as Record<string, unknown>) ?? {},
          ...(blk.caption ? { caption: norm(blk.caption) } : {}),
        });
      } else if (blk.type === 'html') {
        const clean = blk.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (clean) {
          blocks.push({
            id: makeBlockId('p'),
            type: 'paragraph',
            text: norm([blk.title, clean, blk.caption].filter(Boolean).join(' — ')),
          });
        }
      } else if (blk.type === 'image') {
        blocks.push({
          id: makeBlockId('cal'),
          type: 'callout',
          tone: 'idea',
          label: 'Figure',
          text: norm([blk.caption, blk.credit].filter(Boolean).join(' — ')),
        });
      }
    }
  }

  for (const q of note.questions) {
    blocks.push({
      id: makeBlockId('qz'),
      type: 'quiz',
      question: norm(q.question),
      answer: norm(q.answer),
    });
  }

  const glossary: SmartNotesGlossaryItem[] = note.keyTerms.map(t => ({
    id: makeBlockId('trm'),
    term: norm(t.term),
    definition: norm(t.definition),
  }));

  return {
    id: options.id || makeBlockId('doc'),
    title: norm(note.title) || 'Untitled SmartNotes',
    subtitle: norm(note.subtitle || ''),
    summary: norm(note.summary || ''),
    studyFormat: options.studyFormat ?? 'standard',
    blocks,
    glossary,
    footnotes,
    updatedAt: Date.now(),
  };
}

export function editorDocumentToNotes(
  doc: SmartNotesDocument,
  options: { forPdf?: boolean } = {},
): notes {
  const pdf = Boolean(options.forPdf);
  const clean = (value: string, max: number) => {
    const formatted = replaceInlineMath(value || '', pdf ? 'pdf' : 'unicode').trim();
    return (pdf ? sanitizeForPdfOpsans(formatted) : formatted).slice(0, max);
  };
  const nonEmpty = (value: string, fallback: string, max: number) => clean(value, max) || fallback;

  type SectionDraft = { heading: string; blocks: notes['sections'][number]['blocks'] };
  const sections: SectionDraft[] = [];
  const questions: notes['questions'] = [];

  const ensureSection = (defaultHeading?: string): SectionDraft => {
    if (!sections.length) {
      sections.push({
        heading: nonEmpty(defaultHeading || doc.title || 'Overview', 'Overview', 200),
        blocks: [],
      });
    }
    return sections[sections.length - 1];
  };

  for (const block of doc.blocks) {
    if (block.type === 'heading') {
      if (block.level === 1 || !sections.length) {
        if (sections.length < 15) {
          const cueNote = doc.studyFormat === 'cornell' && block.cue?.trim() ? ' (' + block.cue.trim() + ')' : '';
          sections.push({
            heading: nonEmpty(block.text + cueNote, 'Section', 200),
            blocks: [],
          });
        }
      } else {
        const sec = ensureSection();
        if (sec.blocks.length < 12) {
          sec.blocks.push({
            type: 'callout',
            tone: 'idea',
            label: nonEmpty(block.level === 2 ? 'Subtopic' : 'Detail', 'Subtopic', 100),
            text: nonEmpty(
              block.cue?.trim() ? block.text + ' — Cue: ' + block.cue : block.text,
              'Section detail',
              2500,
            ),
          });
        }
      }
      continue;
    }

    if (block.type === 'quiz') {
      if (questions.length < 12 && block.question.trim() && block.answer.trim()) {
        const opts = block.options?.filter(o => o.trim()).length
          ? ' Options: ' + block.options.filter(Boolean).map((o, idx) => '(' + String.fromCharCode(65 + idx) + ') ' + o).join('; ') + '.'
          : '';
        questions.push({
          question: nonEmpty(block.question + opts, 'Self-check question', 500),
          answer: nonEmpty(block.answer, 'Review the section.', 1500),
        });
      }
      continue;
    }

    let sec = ensureSection();
    if (sec.blocks.length >= 12 && sections.length < 15) {
      sec = { heading: nonEmpty(sec.heading + ' (cont.)', 'Continued', 200), blocks: [] };
      sections.push(sec);
    }
    if (sec.blocks.length >= 12) continue;

    if (block.type === 'paragraph') {
      const txt = clean(
        doc.studyFormat === 'cornell' && block.cue?.trim() ? '[Cue: ' + block.cue.trim() + '] ' + block.text : block.text,
        4000,
      );
      if (txt) sec.blocks.push({ type: 'paragraph', text: txt });
    } else if (block.type === 'callout') {
      const mappedTone: 'idea' | 'tip' | 'caution' =
        block.tone === 'caution' ? 'caution' : block.tone === 'tip' || block.tone === 'mnemonic' ? 'tip' : 'idea';
      sec.blocks.push({
        type: 'callout',
        tone: mappedTone,
        label: nonEmpty(block.label, block.tone.toUpperCase(), 100),
        text: nonEmpty(block.text, 'Key point.', 2500),
      });
    } else if (block.type === 'list') {
      const items = block.items
        .map((item, idx) => {
          const prefix =
            block.style === 'checklist' ? (item.checked ? '[x] ' : '[ ] ') :
            block.style === 'numbered' ? (idx + 1) + '. ' : '';
          return clean(prefix + item.text, 800);
        })
        .filter(Boolean)
        .slice(0, 12);
      if (items.length) {
        sec.blocks.push({
          type: 'list',
          title: clean(block.title, 160),
          items,
        });
      }
    } else if (block.type === 'table') {
      const colCount = Math.min(4, Math.max(2, block.columns.length));
      const columns = Array.from({ length: colCount }, (_, idx) =>
        nonEmpty(block.columns[idx] || 'Column ' + (idx + 1), 'Col ' + (idx + 1), 100),
      );
      const rows = block.rows
        .slice(0, 12)
        .map(row => Array.from({ length: colCount }, (_, idx) => clean(row[idx] ?? '', 600)));
      if (rows.length) {
        sec.blocks.push({ type: 'table', columns, rows });
      }
    } else if (block.type === 'equation') {
      const eqExpr = pdf ? formatLatexForPdfFont(block.latex) : formatLatexAsUnicode(block.latex);
      const varLines = (block.variables ?? [])
        .map(v => (pdf ? formatLatexForPdfFont(v.symbol) : formatLatexAsUnicode(v.symbol)) + ' = ' + v.meaning + (v.unit ? ' (' + v.unit + ')' : ''))
        .join('; ');
      const body = [eqExpr, varLines ? 'Where: ' + varLines : '', block.notes || ''].filter(Boolean).join('\n');
      sec.blocks.push({
        type: 'callout',
        tone: 'idea',
        label: nonEmpty(block.label || 'Formula', 'Formula', 100),
        text: nonEmpty(body, eqExpr || 'Equation', 2500),
      });
    } else if (block.type === 'code') {
      sec.blocks.push({
        type: 'callout',
        tone: 'tip',
        label: nonEmpty(block.title ? block.title + ' (' + block.language + ')' : 'Code · ' + (block.language || 'snippet'), 'Code', 100),
        text: nonEmpty(block.code, '// code', 2500),
      });
    } else if (block.type === 'collapsible') {
      const summaryPrompt = block.summary.replace(/^Worked Example:\s*/i, '').trim();
      sec.blocks.push({
        type: 'example',
        question: nonEmpty(summaryPrompt, 'Worked walkthrough', 800),
        explanation: nonEmpty(block.body, 'See steps.', 2500),
      });
    } else if (block.type === 'component') {
      sec.blocks.push({
        type: 'component',
        name: block.name.slice(0, 60),
        props: block.props,
        ...(block.caption ? { caption: nonEmpty(block.caption, 'Component', 400) } : {}),
      });
    }
  }

  const validSections = sections
    .filter(s => s.blocks.length > 0)
    .slice(0, 10);
  if (!validSections.length) {
    validSections.push({
      heading: 'Overview',
      blocks: [{ type: 'paragraph', text: nonEmpty(doc.summary || doc.title, 'Study notes.', 4000) }],
    });
  }

  const formatLabel = STUDY_FORMATS.find(f => f.id === doc.studyFormat)?.label;
  const subtitleText = doc.subtitle
    ? clean(doc.subtitle, 240)
    : doc.studyFormat !== 'standard' && formatLabel
      ? clean(formatLabel, 240)
      : '';

  return {
    format: 'html',
    title: nonEmpty(doc.title, 'SmartNotes Study Guide', 200),
    subtitle: subtitleText,
    summary: clean(doc.summary, 3000),
    sections: validSections,
    keyTerms: doc.glossary.slice(0, 16).map(g => ({
      term: nonEmpty(g.term, 'Term', 100),
      definition: nonEmpty(
        g.formula ? g.definition + ' (' + (pdf ? formatLatexForPdfFont(g.formula) : formatLatexAsUnicode(g.formula)) + ')' : g.definition,
        'Definition',
        600,
      ),
    })),
    questions,
    imagePrompt: nonEmpty('Editorial study illustration about ' + doc.title, 'Editorial study guide illustration', 500),
    diagram: { title: '', nodes: [], edges: [] },
  };
}

export function parseMarkdownOrTextToDocument(
  raw: string,
  fallbackTitle = 'SmartNotes Draft',
  studyFormat: StudyFormat = 'standard',
): SmartNotesDocument {
  const rawLines = raw.replace(/\r\n?/g, '\n').split('\n');
  const blocks: SmartNotesBlock[] = [];
  const footnotes: SmartNotesFootnote[] = [];
  let docTitle = fallbackTitle;
  let capturedDocTitle = false;

  let i = 0;
  while (i < rawLines.length) {
    const line = rawLines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i++;
      continue;
    }

    const fnDef = trimmed.match(/^\[\^?(\d{1,3})\]:\s*(.+)$/);
    if (fnDef) {
      const num = Number(fnDef[1]);
      const rest = fnDef[2].trim();
      const urlMatch = rest.match(/(https?:\/\/\S+)/);
      footnotes.push({
        id: makeBlockId('fn'),
        number: num,
        title: rest.replace(/(https?:\/\/\S+)/, '').replace(/[—–-]\s*$/, '').trim() || ('Source ' + num),
        ...(urlMatch ? { url: urlMatch[1] } : {}),
      });
      i++;
      continue;
    }

    const fence = trimmed.match(/^```([A-Za-z0-9_+-]*)\s*(.*)$/);
    if (fence) {
      const language = fence[1] || 'text';
      const title = fence[2] || '';
      const codeLines: string[] = [];
      i++;
      while (i < rawLines.length && !rawLines[i].trim().startsWith('```')) {
        codeLines.push(rawLines[i]);
        i++;
      }
      if (i < rawLines.length) i++;
      blocks.push({
        id: makeBlockId('cod'),
        type: 'code',
        language,
        ...(title ? { title } : {}),
        code: codeLines.join('\n'),
      });
      continue;
    }

    if (trimmed.startsWith('$$')) {
      if (trimmed.endsWith('$$') && trimmed.length > 4) {
        blocks.push({
          id: makeBlockId('eq'),
          type: 'equation',
          latex: trimmed.slice(2, -2).trim(),
        });
        i++;
        continue;
      }
      const eqLines: string[] = [trimmed.slice(2)];
      i++;
      while (i < rawLines.length && !rawLines[i].trim().endsWith('$$')) {
        eqLines.push(rawLines[i]);
        i++;
      }
      if (i < rawLines.length) {
        eqLines.push(rawLines[i].trim().slice(0, -2));
        i++;
      }
      blocks.push({
        id: makeBlockId('eq'),
        type: 'equation',
        latex: eqLines.join('\n').trim(),
      });
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const hashes = headingMatch[1].length;
      const headingText = headingMatch[2].trim();
      if (hashes === 1 && !capturedDocTitle && blocks.length === 0) {
        docTitle = headingText.slice(0, 240);
        capturedDocTitle = true;
        i++;
        continue;
      }
      const level: 1 | 2 | 3 = hashes <= 2 ? (hashes as 1 | 2) : 3;
      blocks.push({ id: makeBlockId('h'), type: 'heading', level, text: headingText.slice(0, 240) });
      i++;
      continue;
    }

    if (trimmed.startsWith('|') && trimmed.endsWith('|') && i + 1 < rawLines.length && /^\s*\|(?:\s*:?-{2,}:?\s*\|)+\s*$/.test(rawLines[i + 1])) {
      const parseCells = (rowLine: string) =>
        rowLine.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const columns = parseCells(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < rawLines.length && rawLines[i].trim().startsWith('|')) {
        const r = parseCells(rawLines[i]);
        rows.push(Array.from({ length: columns.length }, (_, idx) => r[idx] ?? ''));
        i++;
      }
      if (columns.length >= 2 && rows.length >= 1) {
        blocks.push({ id: makeBlockId('tbl'), type: 'table', columns, rows });
        continue;
      }
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < rawLines.length && rawLines[i].trim().startsWith('>')) {
        quoteLines.push(rawLines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const first = quoteLines[0] ?? '';
      const alertMatch = first.match(/^\[!(NOTE|IDEA|TIP|CAUTION|WARNING|IMPORTANT|DEFINITION|MNEMONIC)\]\s*(.*)$/i);
      const rawTone = (alertMatch?.[1] ?? 'IDEA').toUpperCase();
      const tone: CalloutTone =
        rawTone === 'CAUTION' || rawTone === 'WARNING' || rawTone === 'IMPORTANT' ? 'caution' :
        rawTone === 'TIP' ? 'tip' :
        rawTone === 'DEFINITION' ? 'definition' :
        rawTone === 'MNEMONIC' ? 'mnemonic' : 'idea';
      const label = alertMatch ? (alertMatch[2].trim() || rawTone[0] + rawTone.slice(1).toLowerCase()) : 'Key Note';
      const body = (alertMatch ? quoteLines.slice(1) : quoteLines).join('\n').trim() || label;
      blocks.push({ id: makeBlockId('cal'), type: 'callout', tone, label, text: body });
      continue;
    }

    if (/^(?:[-*•]\s+\[[ xX]\]\s+|[-*•]\s+|\d+[.)]\s+)/.test(trimmed)) {
      const isChecklist = /^[-*•]\s+\[[ xX]\]\s+/.test(trimmed);
      const isNumbered = /^\d+[.)]\s+/.test(trimmed);
      const style: 'checklist' | 'numbered' | 'bullet' = isChecklist ? 'checklist' : isNumbered ? 'numbered' : 'bullet';
      const items: { id: string; text: string; checked?: boolean }[] = [];
      while (i < rawLines.length) {
        const cur = rawLines[i].trim();
        if (isChecklist && /^[-*•]\s+\[[ xX]\]\s+/.test(cur)) {
          const checked = /^[-*•]\s+\[[xX]\]/.test(cur);
          items.push({ id: makeBlockId('li'), text: cur.replace(/^[-*•]\s+\[[ xX]\]\s+/, ''), checked });
          i++;
        } else if (!isChecklist && isNumbered && /^\d+[.)]\s+/.test(cur)) {
          items.push({ id: makeBlockId('li'), text: cur.replace(/^\d+[.)]\s+/, '') });
          i++;
        } else if (!isChecklist && !isNumbered && /^[-*•]\s+/.test(cur) && !/^[-*•]\s+\[[ xX]\]/.test(cur)) {
          items.push({ id: makeBlockId('li'), text: cur.replace(/^[-*•]\s+/, '') });
          i++;
        } else {
          break;
        }
      }
      if (items.length) {
        blocks.push({ id: makeBlockId('lst'), type: 'list', style, title: '', items });
        continue;
      }
    }

    const paraLines: string[] = [trimmed];
    i++;
    const stopRe = /^(?:#{1,4}\s+|```|\$\$|>|\|.+\||[-*•]\s+|\d+[.)]\s+|\[\^?\d{1,3}\]:)/;
    while (i < rawLines.length && rawLines[i].trim() && !stopRe.test(rawLines[i].trim())) {
      paraLines.push(rawLines[i].trim());
      i++;
    }
    blocks.push({ id: makeBlockId('p'), type: 'paragraph', text: paraLines.join(' ') });
  }

  if (!blocks.length) {
    blocks.push(
      { id: makeBlockId('h'), type: 'heading', level: 1, text: 'Core Concepts', cue: 'What is the main principle?' },
      { id: makeBlockId('p'), type: 'paragraph', text: '' },
    );
  }

  return {
    id: makeBlockId('doc'),
    title: docTitle,
    subtitle: '',
    summary: '',
    studyFormat,
    blocks,
    glossary: [],
    footnotes,
    updatedAt: Date.now(),
  };
}

export function serializeDocumentToPlainNotes(doc: SmartNotesDocument): string {
  const fenceTicks = '```';
  const parts: string[] = ['# ' + doc.title];
  if (doc.subtitle) parts.push(doc.subtitle);
  if (doc.summary) parts.push('\n' + doc.summary);

  for (const block of doc.blocks) {
    if (block.type === 'heading') {
      parts.push('\n' + '#'.repeat(block.level + 1) + ' ' + block.text);
    } else if (block.type === 'paragraph') {
      if (block.text.trim()) parts.push(block.text.trim());
    } else if (block.type === 'equation') {
      parts.push((block.label ? '**' + block.label + ':**\n' : '') + '$$\n' + block.latex + '\n$$');
    } else if (block.type === 'callout') {
      parts.push('> [!' + block.tone.toUpperCase() + '] ' + block.label + '\n> ' + block.text.replace(/\n/g, '\n> '));
    } else if (block.type === 'list') {
      if (block.title) parts.push('**' + block.title + '**');
      parts.push(
        block.items
          .map((item, idx) =>
            block.style === 'checklist' ? '- [' + (item.checked ? 'x' : ' ') + '] ' + item.text :
            block.style === 'numbered' ? (idx + 1) + '. ' + item.text : '- ' + item.text,
          )
          .join('\n'),
      );
    } else if (block.type === 'table') {
      parts.push('| ' + block.columns.join(' | ') + ' |\n| ' + block.columns.map(() => '---').join(' | ') + ' |');
      for (const row of block.rows) parts.push('| ' + row.join(' | ') + ' |');
    } else if (block.type === 'code') {
      parts.push(fenceTicks + block.language + (block.title ? ' ' + block.title : '') + '\n' + block.code + '\n' + fenceTicks);
    } else if (block.type === 'collapsible') {
      parts.push('**' + block.summary + '**\n' + block.body);
    } else if (block.type === 'quiz') {
      parts.push('**Q: ' + block.question + '**\nA: ' + block.answer);
    } else if (block.type === 'component') {
      parts.push(notes_component_text(block.name, block.props).join('\n'));
    }
  }
  return parts.filter(Boolean).join('\n\n').slice(0, 50000);
}

export function smartnotesFormatPrompt(studyFormat: StudyFormat | undefined): string {
  switch (studyFormat) {
    case 'cheat-sheet':
      return 'SPECIALIZED STUDY FORMAT — ONE-PAGE CHEAT SHEET:\nStructure the guide as a dense, high-yield rapid-reference cheat sheet optimized for scanning right before an exam:\n- Use crisp, compact section headings, bulleted rules, comparison tables (2 to 4 columns), key formulas written with inline LaTeX ($...$) or standalone $$...$$ paragraphs, and caution callouts naming top exam traps.\n- Eliminate verbose conversational transitions; pack concrete mechanisms, boundary conditions, decision criteria, and quick numerical sanity checks into every block.';
    case 'formula-glossary':
      return 'SPECIALIZED STUDY FORMAT — FORMULA SHEET & GLOSSARY:\nStructure the guide as an authoritative STEM/quantitative Formula Sheet & Precision Glossary:\n- Put governing mathematical equations in standalone $$...$$ LaTeX paragraphs or inline $...$ notation, followed immediately by a table or list defining every variable symbol, physical/conceptual meaning, and SI unit, plus a caution or tip callout stating validity assumptions and limiting cases.\n- Populate keyTerms generously (up to 16 precision glossary entries) with rigorous definitions and distinguishing criteria, and include worked substitution examples.';
    case 'cornell':
      return 'SPECIALIZED STUDY FORMAT — CORNELL NOTES:\nStructure the guide strictly around the Cornell Note-Taking System:\n- Phrase each section heading as a sharp Cue Question or Recall Prompt (for example, "Why does adiabatic expansion cool an ideal gas?") that belongs in the left Cue Column, while the section blocks deliver clear, structured right-column Notes (mechanisms, equations in $...$ / $$...$$, bullet takeaways, and worked examples).\n- Write "summary" as a cohesive 3-to-5 sentence Cornell Summary Footer synthesizing the entire topic cause-and-effect arc, and include targeted recall questions.';
    case 'handwritten':
      return 'SPECIALIZED STUDY FORMAT — HANDWRITTEN REVISION SHEET:\nStructure the guide like a top student personal exam-eve handwritten revision notebook:\n- Lead each section with intuition ("Big picture"), then the exact rule or equation ($...$), a memorable tip/mnemonic callout, and a quick worked check.\n- Use clear comparison tables, checklists, and concise callouts highlighting "Do not confuse X with Y" pitfalls.';
    default:
      return '';
  }
}

export const BUILTIN_SMARTNOTES_TEMPLATES: readonly SmartNotesTemplate[] = [
  {
    id: 'tpl_standard_guide',
    name: 'Comprehensive Study Guide',
    description: 'Balanced concept headings, governing equations, worked derivation, comparison table, and self-checks.',
    studyFormat: 'standard',
    builtin: true,
    summaryPlaceholder: 'High-level synthesis connecting the core mechanism, assumptions, and real-world implications.',
    blocks: [
      { id: 't_std_h1', type: 'heading', level: 1, text: '1. Core Mechanism & Intuition', cue: 'What drives the phenomenon?' },
      { id: 't_std_p1', type: 'paragraph', text: 'State the fundamental principle clearly. Reference inline math such as $\\Delta G = \\Delta H - T\\Delta S$ and link supporting evidence [1].' },
      {
        id: 't_std_eq1',
        type: 'equation',
        label: 'Governing Relation',
        latex: '\\Delta G = \\Delta H - T\\Delta S',
        notes: 'Spontaneous at constant temperature and pressure iff ΔG < 0.',
        variables: [
          { symbol: '\\Delta G', meaning: 'Gibbs free energy change', unit: 'J/mol' },
          { symbol: '\\Delta H', meaning: 'Enthalpy change', unit: 'J/mol' },
          { symbol: 'T', meaning: 'Absolute temperature', unit: 'K' },
          { symbol: '\\Delta S', meaning: 'Entropy change', unit: 'J/(mol·K)' },
        ],
      },
      { id: 't_std_cal1', type: 'callout', tone: 'caution', label: 'Common Misconception', text: 'Do not confuse thermodynamic spontaneity ($\\Delta G < 0$) with kinetic reaction rate — a spontaneous process can still have a high activation barrier $E_a$.' },
      { id: 't_std_h2', type: 'heading', level: 1, text: '2. Regime Comparison & Worked Check', cue: 'How do the regimes differ?' },
      {
        id: 't_std_tbl1',
        type: 'table',
        caption: 'Spontaneity across enthalpy and entropy signs',
        columns: ['ΔH', 'ΔS', 'Spontaneity Condition'],
        rows: [
          ['< 0 (Exothermic)', '> 0', 'Always spontaneous at all T'],
          ['> 0 (Endothermic)', '< 0', 'Never spontaneous (reverse is spontaneous)'],
          ['> 0 (Endothermic)', '> 0', 'Spontaneous at high T (T > ΔH / ΔS)'],
        ],
      },
      {
        id: 't_std_col1',
        type: 'collapsible',
        summary: 'Worked Example: Crossover Temperature',
        body: 'Set $\\Delta G = 0 \\implies T_{eq} = \\frac{\\Delta H}{\\Delta S}$. Always convert $\\Delta S$ from $\\text{J/(mol}\\cdot\\text{K)}$ to $\\text{kJ/(mol}\\cdot\\text{K)}$ before dividing.',
        defaultOpen: false,
      },
      {
        id: 't_std_qz1',
        type: 'quiz',
        question: 'At what temperature does an endothermic reaction with positive ΔS become spontaneous?',
        options: ['When T > ΔH / ΔS (in Kelvin)', 'When T < ΔH / ΔS', 'Never — endothermic reactions cannot be spontaneous'],
        correctIndex: 0,
        hint: 'Solve ΔH − TΔS < 0 for T with ΔS > 0.',
        answer: 'When $T > \\frac{\\Delta H}{\\Delta S}$ (with $T$ in Kelvin and consistent energy units), the $-T\\Delta S$ term outweighs $+\\Delta H$, making $\\Delta G < 0$.',
      },
    ],
    glossary: [
      { id: 't_std_g1', term: 'State Function', definition: 'A property whose value depends only on the current equilibrium state, independent of path.', formula: '\\oint dG = 0' },
    ],
    createdAt: 1767225600000,
  },
  {
    id: 'tpl_cheat_sheet',
    name: 'One-Page Exam Cheat Sheet',
    description: 'Ultra-compact multi-column cards: Must-Know Rules, Core Formulas, Edge Cases, and Rapid Checks.',
    studyFormat: 'cheat-sheet',
    builtin: true,
    summaryPlaceholder: 'One-page high-density reference sheet: core identities, decision table, and unit pitfalls.',
    blocks: [
      { id: 't_cs_h1', type: 'heading', level: 1, text: 'Core Rules & Identities', cue: 'High-yield laws' },
      {
        id: 't_cs_lst1',
        type: 'list',
        style: 'bullet',
        title: 'Fast Decision Rules',
        items: [
          { id: 't_cs_l1', text: '**Conservation first:** Identify closed vs. open boundary before writing balance equations.' },
          { id: 't_cs_l2', text: '**Linearity check:** Superposition holds iff operator $L(\\alpha u + \\beta v) = \\alpha L(u) + \\beta L(v)$.' },
          { id: 't_cs_l3', text: '**Asymptotic check:** Verify $x \\to 0$ and $x \\to \\infty$ limits on any closed-form answer.' },
        ],
      },
      { id: 't_cs_h2', type: 'heading', level: 1, text: 'Essential Equations', cue: 'Key equations' },
      {
        id: 't_cs_eq1',
        type: 'equation',
        label: 'Gaussian Integral & Variance',
        latex: '\\int_{-\\infty}^{\\infty} e^{-ax^2}\\,dx = \\sqrt{\\frac{\\pi}{a}}, \\quad \\text{Var}(X) = \\mathbb{E}[X^2] - (\\mathbb{E}[X])^2',
        variables: [{ symbol: 'a > 0', meaning: 'Precision / decay parameter', unit: '' }],
      },
      { id: 't_cs_h3', type: 'heading', level: 1, text: 'Comparison Matrix', cue: 'Contrast cases' },
      {
        id: 't_cs_tbl1',
        type: 'table',
        columns: ['Case', 'Complexity / Scale', 'When to Use'],
        rows: [
          ['Exact Solve', '$O(n^3)$', 'Small dense systems ($n \\leq 10^3$)'],
          ['Iterative', '$O(k \\cdot \\text{nnz})$', 'Large sparse SPD matrices'],
        ],
      },
      { id: 't_cs_h4', type: 'heading', level: 1, text: 'Exam Traps Checklist', cue: 'Avoid mistakes' },
      {
        id: 't_cs_chk1',
        type: 'list',
        style: 'checklist',
        title: 'Before Submitting',
        items: [
          { id: 't_cs_c1', text: 'Check dimensional homogeneity & SI prefixes', checked: false },
          { id: 't_cs_c2', text: 'Verify sign convention and domain boundaries', checked: false },
        ],
      },
    ],
    glossary: [],
    createdAt: 1767225600000,
  },
  {
    id: 'tpl_formula_glossary',
    name: 'Formula Sheet & Glossary',
    description: 'Numbered LaTeX equation cards with symbol/unit definitions paired with a structured terminology bank.',
    studyFormat: 'formula-glossary',
    builtin: true,
    summaryPlaceholder: 'Reference compendium of governing equations, SI units, validity domains, and core terminology.',
    blocks: [
      { id: 't_fg_h1', type: 'heading', level: 1, text: 'Fundamental Equations', cue: 'Primary laws & units' },
      {
        id: 't_fg_eq1',
        type: 'equation',
        label: '(1) Carnot Maximum Efficiency',
        latex: '\\eta_{\\max} = 1 - \\frac{T_C}{T_H}',
        notes: 'Valid only for reversible cycles operating between two isothermal reservoirs in Kelvin.',
        variables: [
          { symbol: '\\eta_{\\max}', meaning: 'Maximum thermal efficiency', unit: 'dimensionless' },
          { symbol: 'T_C', meaning: 'Cold sink temperature', unit: 'K' },
          { symbol: 'T_H', meaning: 'Hot source temperature', unit: 'K' },
        ],
      },
      {
        id: 't_fg_eq2',
        type: 'equation',
        label: '(2) First-Order Rate / Decay Law',
        latex: 'N(t) = N_0 e^{-\\lambda t}, \\quad t_{1/2} = \\frac{\\ln 2}{\\lambda}',
        notes: 'Constant hazard/decay rate independent of concentration.',
        variables: [
          { symbol: 'N(t)', meaning: 'Quantity remaining at time t', unit: 'mol or count' },
          { symbol: '\\lambda', meaning: 'Decay rate constant', unit: 's⁻¹' },
          { symbol: 't_{1/2}', meaning: 'Half-life duration', unit: 's' },
        ],
      },
      {
        id: 't_fg_qz1',
        type: 'quiz',
        question: 'Why must temperatures in η = 1 − T_C / T_H be expressed in Kelvin rather than Celsius?',
        answer: 'Thermodynamic temperature scales directly with reversible heat transfer ($Q_C / Q_H = T_C / T_H$); using Celsius shifts the zero point and can even yield unphysical efficiencies $> 1$.',
      },
    ],
    glossary: [
      { id: 't_fg_g1', term: 'Isothermal Process', definition: 'Thermodynamic change occurring at constant temperature ($\\Delta T = 0$).', formula: 'dT = 0' },
      { id: 't_fg_g2', term: 'Adiabatic Process', definition: 'Process with zero heat transfer across the system boundary ($\\delta Q = 0$).', formula: 'PV^\\gamma = \\text{const}' },
      { id: 't_fg_g3', term: 'Half-Life', definition: 'Time required for an exponentially decaying quantity to fall to half its initial value.', formula: '\\ln(2)/\\lambda' },
    ],
    createdAt: 1767225600000,
  },
  {
    id: 'tpl_cornell_notes',
    name: 'Cornell Lecture & Reading Notes',
    description: 'Two-column Cue prompts + structured Notes blocks with a bottom Cornell synthesis summary.',
    studyFormat: 'cornell',
    builtin: true,
    summaryPlaceholder: 'Cornell Summary: Synthesize the 2–3 overarching insights from today’s lecture/reading in your own words.',
    blocks: [
      { id: 't_cn_h1', type: 'heading', level: 1, text: 'Central Thesis & Mechanism', cue: 'What problem does this mechanism solve, and how?' },
      { id: 't_cn_p1', type: 'paragraph', text: 'Record the core explanation, causal steps, and evidence citations [1] in the right-hand Notes column while keeping active-recall questions in the Cue column.' },
      {
        id: 't_cn_eq1',
        type: 'equation',
        label: 'Key Relation',
        latex: 'P(A \\mid B) = \\frac{P(B \\mid A)\\,P(A)}{P(B)}',
        notes: 'Posterior = (Likelihood × Prior) / Marginal Evidence.',
      },
      { id: 't_cn_h2', type: 'heading', level: 1, text: 'Boundary Cases & Applications', cue: 'When does the naive intuition break down?' },
      { id: 't_cn_cal1', type: 'callout', tone: 'caution', label: 'Base-Rate Neglect', text: 'Even a 99% sensitive test can have low positive predictive value $P(A \\mid B)$ when prior prevalence $P(A)$ is rare.' },
      {
        id: 't_cn_qz1',
        type: 'quiz',
        question: 'Cover the Notes column: state Bayes’ theorem and explain why low prevalence lowers PPV.',
        answer: 'False positives from the large $(1 - P(A))$ population can outnumber true positives when $P(A) \\ll P(B \\mid \\neg A)$.',
      },
    ],
    glossary: [
      { id: 't_cn_g1', term: 'Posterior Probability', definition: 'Updated probability $P(A \\mid B)$ after observing evidence $B$.' },
    ],
    createdAt: 1767225600000,
  },
  {
    id: 'tpl_handwritten_revision',
    name: 'Handwritten Revision Sheet',
    description: 'Ruled notebook revision layout with intuition hooks, mnemonics, highlighted rules, and quick checks.',
    studyFormat: 'handwritten',
    builtin: true,
    summaryPlaceholder: 'Exam-eve revision sheet — read top-to-bottom in 3 minutes and test yourself on the quick check!',
    blocks: [
      { id: 't_hw_h1', type: 'heading', level: 1, text: 'Big Picture & Memory Hook', cue: '30-second intuition' },
      { id: 't_hw_cal1', type: 'callout', tone: 'mnemonic', label: 'Memory Hook', text: 'OIL RIG — Oxidation Is Loss (of $e^-$), Reduction Is Gain (of $e^-$). Red Cat & An Ox: Reduction at Cathode, Oxidation at Anode!' },
      { id: 't_hw_h2', type: 'heading', level: 1, text: 'Nernst Equation & Cell Potential', cue: 'Non-standard EMF' },
      {
        id: 't_hw_eq1',
        type: 'equation',
        label: 'Nernst Equation at 298 K',
        latex: 'E_{\\text{cell}} = E^{\\circ}_{\\text{cell}} - \\frac{0.0592}{n}\\log_{10} Q',
        variables: [
          { symbol: 'n', meaning: 'Moles of electrons transferred', unit: 'mol' },
          { symbol: 'Q', meaning: 'Reaction quotient [products]/[reactants]', unit: 'dimensionless' },
        ],
      },
      {
        id: 't_hw_lst1',
        type: 'list',
        style: 'checklist',
        title: 'Last-Minute Sanity Checks',
        items: [
          { id: 't_hw_c1', text: 'Never multiply standard reduction potential E° by stoichiometric coefficients!', checked: false },
          { id: 't_hw_c2', text: 'At equilibrium, E_cell = 0 (not E°_cell = 0) and Q = K.', checked: false },
        ],
      },
    ],
    glossary: [],
    createdAt: 1767225600000,
  },
] as const;

export function cloneBlocksWithFreshIds(blocks: readonly SmartNotesBlock[]): SmartNotesBlock[] {
  return blocks.map(block => {
    const id = makeBlockId(block.type.slice(0, 3));
    if (block.type === 'list') {
      return {
        ...block,
        id,
        items: block.items.map(item => ({ ...item, id: makeBlockId('li') })),
      };
    }
    if (block.type === 'table') {
      return {
        ...block,
        id,
        columns: [...block.columns],
        rows: block.rows.map(r => [...r]),
      };
    }
    if (block.type === 'equation') {
      return {
        ...block,
        id,
        ...(block.variables ? { variables: block.variables.map(v => ({ ...v })) } : {}),
      };
    }
    if (block.type === 'quiz') {
      return {
        ...block,
        id,
        ...(block.options ? { options: [...block.options] } : {}),
      };
    }
    return { ...block, id };
  });
}

export function applyTemplateToDocument(
  template: SmartNotesTemplate,
  existingId?: string,
  keepTitle?: string,
): SmartNotesDocument {
  return {
    id: existingId || makeBlockId('doc'),
    title: keepTitle?.trim() || template.name,
    subtitle: template.description,
    summary: template.summaryPlaceholder || '',
    studyFormat: template.studyFormat,
    blocks: cloneBlocksWithFreshIds(template.blocks),
    glossary: template.glossary.map(g => ({ ...g, id: makeBlockId('trm') })),
    footnotes: [],
    updatedAt: Date.now(),
  };
}

export function createTemplateFromDocument(
  doc: SmartNotesDocument,
  meta: { name: string; description?: string; presetSettings?: TemplatePresetSettings },
): SmartNotesTemplate {
  return {
    id: makeBlockId('tpl'),
    name: meta.name.trim().slice(0, 120) || (doc.title.slice(0, 80) + ' Template'),
    description: (meta.description?.trim() || ('Saved from "' + doc.title + '" (' + doc.blocks.length + ' blocks)')).slice(0, 320),
    studyFormat: doc.studyFormat,
    builtin: false,
    summaryPlaceholder: doc.summary.slice(0, 1500),
    blocks: cloneBlocksWithFreshIds(doc.blocks).slice(0, 120),
    glossary: doc.glossary.slice(0, 40).map(g => ({ ...g, id: makeBlockId('trm') })),
    ...(meta.presetSettings ? { presetSettings: meta.presetSettings } : {}),
    createdAt: Date.now(),
  };
}
