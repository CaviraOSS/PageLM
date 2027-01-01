export const CHAT_MODES = ['Chat', 'Explain', 'Summarize'] as const;
export type ChatModeOption = (typeof CHAT_MODES)[number];

export const CHAT_RESPONSE_LENGTHS = ['Concise', 'Balanced', 'Detailed', 'Short', 'Medium'] as const;
export type ChatResponseLength = (typeof CHAT_RESPONSE_LENGTHS)[number];

export const CHAT_ACADEMIC_LEVELS = ['High School', 'Undergraduate', 'Advanced'] as const;
export type ChatAcademicLevel = (typeof CHAT_ACADEMIC_LEVELS)[number];

export type ChatTutorControls = {
  mode?: ChatModeOption;
  length?: ChatResponseLength;
  level?: ChatAcademicLevel;
  socratic?: boolean;
  temporary?: boolean;
};

export const level_prompt_directive = (level?: ChatAcademicLevel): string => {
  switch (level) {
    case 'High School':
      return ' Pitch the explanation at a High School academic level: define technical terms plainly, connect abstract ideas to intuitive analogies, and show step-by-step reasoning without assuming advanced university prerequisites.';
    case 'Advanced':
      return ' Pitch the explanation at an Advanced (graduate / research) academic level: use formal definitions and rigorous notation, examine assumptions, boundary conditions, failure modes, and theoretical trade-offs without over-simplifying.';
    case 'Undergraduate':
      return ' Pitch the explanation at an Undergraduate academic level: use precise disciplinary terminology (defining specialized terms on first use), explain underlying mechanisms clearly, and include analytical reasoning.';
    default:
      return '';
  }
};

export const socratic_prompt_directive = (length?: ChatResponseLength): string => {
  const scope = length === 'Detailed'
    ? ' Write 2 to 4 structured scaffolding sections (~350-600 words) that unpack prerequisites, offer a guiding hint callout, and pose 2 to 3 layered Socratic questions.'
    : length === 'Concise' || length === 'Short'
      ? ' Keep the Socratic turn tight (1 to 2 short sections, ~140-260 words): brief framing, one hint callout, and 1 to 2 targeted guiding questions.'
      : ' Write 2 to 3 focused scaffolding sections (~220-420 words): acknowledge the learner’s question or reasoning, provide one conceptual hint callout, and pose 1 to 3 targeted guiding questions.';
  return ` Socratic tutoring mode is ACTIVE: guide the learner to reason toward the answer step by step instead of dumping the complete final solution immediately.${scope} Do NOT reveal the full final answer unless the learner explicitly demonstrates they already worked it out and asks for verification. Set "flashcards": [] on Socratic turns.`;
};

export const build_lesson_style_directive = (controls: ChatTutorControls = {}): string => {
  const modePart = controls.mode === 'Explain'
    ? ' Explain the reasoning step by step.'
    : controls.mode === 'Summarize'
      ? ' Summarize the key points while still teaching the essential mechanisms in depth.'
      : '';

  if (controls.socratic) {
    return modePart + socratic_prompt_directive(controls.length) + level_prompt_directive(controls.level);
  }

  let lengthPart: string;
  switch (controls.length) {
    case 'Short':
      lengthPart = ' Keep the lesson brief. Still write at least 3 substantive sections and roughly 500-700 words of real explanation.';
      break;
    case 'Concise':
      lengthPart = ' Keep the lesson concise and high-signal: write 2 to 3 focused sections and roughly 250-450 words of crisp, direct explanation without filler. Use "flashcards": [] or only essential terms.';
      break;
    case 'Detailed':
      lengthPart = ' Write a deep, comprehensive lesson of at least 6 sections and roughly 1400-1800 words.';
      break;
    case 'Balanced':
    case 'Medium':
    default:
      lengthPart = ' Write a thorough, richly developed lesson of 4-6 sections and roughly 900-1400 words.';
      break;
  }

  return modePart + lengthPart + level_prompt_directive(controls.level);
};

export const lesson_minimum_words = (controls: ChatTutorControls = {}): number => {
  if (controls.socratic) return 110;
  switch (controls.length) {
    case 'Concise': return 150;
    case 'Short': return 350;
    case 'Detailed': return 900;
    case 'Balanced':
    case 'Medium':
    default:
      return 650;
  }
};

export const build_artifact_control_directive = (controls: ChatTutorControls = {}): string => {
  const direction = controls.mode === 'Explain'
    ? ' Explain the reasoning.'
    : controls.mode === 'Summarize'
      ? ' Summarize the key points.'
      : '';
  const length = controls.length === 'Short' || controls.length === 'Concise'
    ? ' Use a few concise sentences.'
    : controls.length === 'Detailed'
      ? ' Explain the main patterns, relationships, and limitations thoroughly.'
      : '';
  const socratic = controls.socratic
    ? ' Socratic tutoring mode is ACTIVE: in "explanation", guide the learner with 1-2 targeted questions and a hint about how to interpret or trace the artifact rather than giving away every conclusion.'
    : '';
  return direction + length + level_prompt_directive(controls.level) + socratic;
};
