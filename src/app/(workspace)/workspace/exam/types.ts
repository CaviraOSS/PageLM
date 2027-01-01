export type QuestionType = 'mcq' | 'short' | 'free' | 'numerical' | 'assertion';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'adaptive';
export type Verdict = 'correct' | 'partial' | 'incorrect' | 'unanswered';
export type ConfidenceLevel = 'low' | 'medium' | 'high';
export type PresetKind = 'bank' | 'legacy' | 'preset';

export type AdaptivePlan = {
  source: 'bank' | 'ai';
  startDifficulty: 'easy' | 'medium' | 'hard';
  targetConcepts: string[];
  weakConcepts: string[];
  levels: ('easy' | 'medium' | 'hard')[];
};

export type SpeedAccuracyRow = {
  key: string;
  label: string;
  questions: number;
  correct: number;
  partial: number;
  incorrect: number;
  unanswered: number;
  earned: number;
  points: number;
  accuracy: number;
  timedQuestions: number;
  totalSec: number;
  avgSec: number | null;
};

export type ConfidenceBucket = {
  level: ConfidenceLevel;
  questions: number;
  correct: number;
  partial: number;
  incorrect: number;
  unanswered: number;
  earned: number;
  points: number;
  accuracy: number;
  timedQuestions: number;
  totalSec: number;
  avgSec: number | null;
};

export type ConfidenceCalibration = {
  enabled: boolean;
  tracked: number;
  buckets: ConfidenceBucket[];
  highConfidenceMistakes: number;
  lowConfidenceGuesses: number;
  lowConfidenceAnswers: number;
  confidenceAverage: number | null;
  trackedAccuracy: number | null;
  overconfidenceGap: number | null;
};

export type PerformanceAnalytics = {
  questions: number;
  timedQuestions: number;
  totalSec: number;
  avgSecPerQuestion: number | null;
  earned: number;
  points: number;
  accuracy: number;
  topics: SpeedAccuracyRow[];
  types: SpeedAccuracyRow[];
  confidence: ConfidenceCalibration;
};

export type AttemptAnalytics = PerformanceAnalytics;
export type HistoryAnalytics = PerformanceAnalytics & { attempts: number };

export type HistoryFocus = {
  attempts: number;
  accuracy: number | null;
  recommendedDifficulty: 'easy' | 'medium' | 'hard';
  weakConcepts: string[];
  strongConcepts: string[];
};

export type MarkingScheme = {
  correct: number;
  incorrect: number;
  blank: number;
};

export type PresetSectionSummary = {
  id: string;
  title: string;
  durationSec: number | null;
  questionCount: number;
  types: QuestionType[];
};

export type PresetSummary = {
  id: string;
  title: string;
  kind: PresetKind;
  generative: boolean;
  category: string;
  description: string;
  topics: string[];
  questionCount: number;
  difficulty: Difficulty | null;
  durationSec: number | null;
  sections: PresetSectionSummary[] | null;
  marking: MarkingScheme | null;
  difficultyDistribution?: { 1: number; 2: number; 3: number } | null;
  accent?: string | null;
  source?: 'shipped' | 'builtin' | 'local';
};

export type PresetDiagnosticSummary = {
  count: number;
  truncated: boolean;
  codes: Record<string, number>;
};

export type PresetListResponse = {
  ok: true;
  presets: PresetSummary[];
  total: number;
  nextCursor: string | null;
  categories: { category: string; count: number }[];
  diagnostics: PresetDiagnosticSummary;
};

export type ExamSectionPublic = {
  id: string;
  title: string;
  durationSec: number | null;
  marking: MarkingScheme | null;
  questionIds: number[];
  startedAt: number | null;
  deadline: number | null;
  locked: boolean;
};

export type ExamQuestion = {
  id: number;
  type: QuestionType;
  concept: string;
  question: string;
  options: string[];
  points: number;
  hints?: string[];
  assertion?: string;
  reason?: string;
  unit?: string;
  tolerance?: number;
  sectionId?: string;
};

export type Exam = {
  id: string;
  title: string;
  topic: string;
  difficulty: Difficulty | null;
  timeLimitSec: number;
  types: QuestionType[];
  createdAt: number;
  questions: ExamQuestion[];
  preset?: PresetSummary;
  syllabus?: string[] | null;
  durationSec?: number | null;
  marking?: MarkingScheme | null;
  startedAt?: number | null;
  sections?: ExamSectionPublic[];
  adaptive?: AdaptivePlan;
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
  assertion?: string;
  reason?: string;
  unit?: string;
  tolerance?: number;
  confidence?: ConfidenceLevel;
  elapsedSec?: number;
  sourceId?: string;
  sectionId?: string;
};

export type Attempt = {
  id: string;
  examId: string;
  title: string;
  topic: string;
  difficulty: Difficulty | null;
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
  analytics?: AttemptAnalytics;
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
  analytics?: AttemptAnalytics;
};

export type MistakeEntry = {
  key: string;
  concept: string;
  type: QuestionType;
  question: string;
  options: string[];
  correctIndex: number;
  correctAnswer: string;
  rubric: string[];
  explanation: string;
  hint: string;
  points: number;
  assertion?: string;
  reason?: string;
  unit?: string;
  tolerance?: number;
  sourceId?: string;
  missedCount: number;
  attemptsSeen: number;
  lastVerdict: Verdict;
  lastAttemptId: string;
  lastAttemptTitle: string;
  lastTopic: string;
  lastSeenAt: number;
  lastMissedAt: number;
  lastMissed: {
    attemptId: string;
    attemptTitle: string;
    submittedAt: number;
    userAnswer: number | string | null;
    verdict: Verdict;
    earned: number;
    points: number;
    feedback: string;
    matched: string[];
    missing: string[];
  };
};

export type MistakeConcept = {
  concept: string;
  missedQuestions: number;
  missedTotal: number;
  lastMissedAt: number;
  bankQuestionCount: number;
};

export type MistakeNotebookResponse = {
  ok: true;
  mistakes: MistakeEntry[];
  concepts: MistakeConcept[];
  summary: {
    attempts: number;
    missedAttempts: number;
    mistakes: number;
    missed: number;
    concepts: number;
    bankQuestions: number;
    truncated: boolean;
  };
  revision: { aiAvailable: boolean; offlineAvailable: boolean; bankAvailable: boolean };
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
