export type QuestionType = 'mcq' | 'short' | 'free';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'adaptive';
export type Verdict = 'correct' | 'partial' | 'incorrect' | 'unanswered';

export type ExamQuestion = {
  id: number;
  type: QuestionType;
  concept: string;
  question: string;
  options: string[];
  points: number;
};

export type Exam = {
  id: string;
  title: string;
  topic: string;
  difficulty: Difficulty;
  timeLimitSec: number;
  types: QuestionType[];
  createdAt: number;
  questions: ExamQuestion[];
};

export type AnswerValue = number | string;

export type GradedItem = {
  id: number;
  type: QuestionType;
  concept: string;
  question: string;
  options: string[];
  correctIndex: number;
  correctAnswer: string;
  rubric: string[];
  userAnswer: number | string | null;
  earned: number;
  points: number;
  verdict: Verdict;
  feedback: string;
  matched: string[];
  missing: string[];
  explanation: string;
  hint: string;
  gradedBy: 'objective' | 'ai' | 'rubric' | 'none';
};

export type Attempt = {
  id: string;
  examId: string;
  title: string;
  topic: string;
  difficulty: Difficulty;
  timeLimitSec: number;
  createdAt: number;
  submittedAt: number;
  durationSec: number;
  autoSubmitted: boolean;
  earned: number;
  total: number;
  percentage: number;
  breakdown: { type: QuestionType; count: number; earned: number; total: number }[];
  weakTopics: { concept: string; missed: number; total: number; earned: number; points: number }[];
  grading: 'objective' | 'ai' | 'rubric' | 'mixed';
  items: GradedItem[];
};

export type AttemptSummary = {
  id: string;
  examId: string;
  title: string;
  topic: string;
  percentage: number;
  earned: number;
  total: number;
  durationSec: number;
  autoSubmitted: boolean;
  submittedAt: number;
};

export type SourceItem = {
  id: string;
  chatId: string;
  filename: string;
  chatTitle: string;
};

export type ExamModel = {
  back: () => void;
  openModels: () => void;
  openSources: () => void;
};
