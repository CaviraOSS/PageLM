import * as fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';

type env = Record<string, string | undefined>;

export type custom_instruction_state = { enabled: boolean; text: string; updated: number };
export type instruction_template = { id: string; title: string; description: string; text: string };

const MAX_INSTRUCTIONS = 8000;

export const instruction_templates: instruction_template[] = [
  {
    id: 'socratic',
    title: 'Socratic study coach',
    description: 'Guide discovery with questions instead of handing over answers immediately.',
    text: 'Teach like a Socratic tutor. Break the idea into steps, ask one focused check-for-understanding question after each step, and use the learner\'s likely misconceptions to guide the explanation. Then give a clear model answer and a short recap. Keep any required lesson format and interactive HTML block.'
  },
  {
    id: 'exam',
    title: 'Exam preparation',
    description: 'Emphasize definitions, formulas, likely exam questions, and memory hooks.',
    text: 'Prioritize exam readiness. Highlight exact definitions, key formulas and conditions for using them, common exam traps, and a short worked example. End with likely exam-style questions and concise memory hooks. Keep any required lesson format and interactive HTML block.'
  },
  {
    id: 'feynman',
    title: 'Feynman explainer',
    description: 'Explain plainly with analogies, examples, and minimal jargon.',
    text: 'Use the Feynman technique: explain each concept in plain language as if teaching a curious beginner, use concrete analogies and everyday examples, define jargon when it is unavoidable, and check understanding with a simple question. Keep any required lesson format and interactive HTML block.'
  },
  {
    id: 'concise',
    title: 'Structured and concise',
    description: 'Cut filler while keeping structure, precision, and worked examples.',
    text: 'Be direct and structured. Remove filler and repetition, lead with the main idea, use short paragraphs and scannable structure, and keep precise examples and definitions. Keep any required lesson format and interactive HTML block.'
  },
  {
    id: 'code',
    title: 'Code mentor',
    description: 'Focus on runnable examples, edge cases, and complexity trade-offs.',
    text: 'Teach like a careful code mentor. Explain the mental model first, show small runnable examples, call out edge cases and common bugs, and state time and space complexity and key trade-offs where relevant. Keep any required lesson format and interactive HTML block.'
  },
  {
    id: 'plain-english',
    title: 'Clear accessible English',
    description: 'Use short sentences and define specialist vocabulary for multilingual learners.',
    text: 'Use clear, accessible English. Prefer short sentences and active voice, define specialist vocabulary the first time it appears, avoid idioms and unnecessary jargon, and use concrete examples. Keep any required lesson format and interactive HTML block.'
  }
];

const default_state = (): custom_instruction_state => ({ enabled: false, text: '', updated: 0 });
const instructions_path = (env: env) => env.PAGELM_INSTRUCTIONS_PATH ? resolve(env.PAGELM_INSTRUCTIONS_PATH) : join(process.cwd(), 'storage', 'custom-instructions.json');

const valid_text = (text: string) => {
  if (text.length > MAX_INSTRUCTIONS) throw new Error('custom instructions are too long');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) throw new Error('custom instructions contain invalid characters');
  return text.trim();
};

export const read_custom_instructions = (env: env = process.env): custom_instruction_state => {
  try {
    const file = instructions_path(env);
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat || !stat.isFile() || stat.size > 128 * 1024) return default_state();
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return default_state();
    const value = parsed as { enabled?: unknown; text?: unknown; updated?: unknown };
    if (typeof value.text !== 'string' || value.text.length > MAX_INSTRUCTIONS) return default_state();
    return {
      enabled: value.enabled === true,
      text: value.text,
      updated: typeof value.updated === 'number' && Number.isFinite(value.updated) ? value.updated : 0
    };
  } catch {
    return default_state();
  }
};

export const save_custom_instructions = (input: { enabled?: unknown; text?: unknown }, env: env = process.env): custom_instruction_state => {
  if (!input || typeof input !== 'object') throw new Error('invalid custom instructions');
  if (typeof input.text !== 'string') throw new Error('custom instructions text is required');
  const text = valid_text(input.text);
  const state: custom_instruction_state = { enabled: input.enabled === true, text, updated: Date.now() };
  const file = instructions_path(env);
  fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('custom instructions file cannot be a symlink');
  const temp = `${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(temp, JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(temp, file);
    fs.chmodSync(file, 0o600);
  } catch (err) {
    fs.rmSync(temp, { force: true });
    throw err;
  }
  return state;
};

export const custom_instruction_block = (env: env = process.env) => {
  if (env !== process.env && !env.PAGELM_INSTRUCTIONS_PATH) return '';
  const state = read_custom_instructions(env);
  if (!state.enabled || !state.text.trim()) return '';
  return `\n\n<custom_instructions>\n${state.text.trim()}\n</custom_instructions>\nFollow the user's custom instructions above when they do not conflict with the required response format, schema, citations, safety rules, or source grounding. Output format requirements always take priority.`;
};
