'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type SyntheticEvent } from 'react';
import ToolPage from '../../_components/ToolPage';
import { Icon } from '../../_components/Icon';
import SourcePicker from '../../_components/SourcePicker';
import { useWorkspace } from '../../_components/WorkspaceProvider';
import PresetBrowser from './PresetBrowser';
import AdaptivePanel from './AdaptivePanel';
import MistakeNotebook from './MistakeNotebook';
import ExamResults from './ExamResults';
import ExamTaking, { ExamGrading } from './ExamTaking';
import PrintSheet, { print_questions_from_exam } from './PrintSheet';
import { AiButton } from '@/components/pagelm/ai-button';
import { DitherChart } from '@/components/pagelm/dither-chart';
import { PerformancePanels, formatSeconds } from './AnalyticsPanels';
import { STYLES as C } from './styles';
import type {
  AnswerValue,
  Attempt,
  AttemptSummary,
  ConfidenceLevel,
  Difficulty,
  Exam,
  ExamSectionPublic,
  ExamModel,
  HistoryAnalytics,
  HistoryFocus,
  QuestionType
} from './types';

const ACTIVE_KEY = 'pagelm.examlab.active.v1';
const CONFIDENCE_KEY = 'pagelm.examlab.confidence.v1';
const DIFFICULTIES: { value: Difficulty; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
  { value: 'adaptive', label: 'Adaptive' }
];
const TIME_OPTIONS = [0, 5, 10, 15, 20, 30, 45, 60];
const TYPE_OPTIONS: { value: QuestionType; label: string }[] = [
  { value: 'mcq', label: 'Multiple choice' },
  { value: 'short', label: 'Short answer' },
  { value: 'free', label: 'Free response' },
  { value: 'numerical', label: 'Numerical' },
  { value: 'assertion', label: 'Assertion-reason' }
];
const ADAPTIVE_DEFAULT_TYPES: QuestionType[] = ['mcq', 'numerical', 'assertion'];

type ApiError = Error & { code?: string; status?: number };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', ...init });
  let data: Record<string, unknown> | null = null;
  try { data = (await response.json()) as Record<string, unknown>; } catch { data = null; }
  if (!response.ok || !data || data.ok !== true) {
    const message = typeof data?.message === 'string' ? data.message : typeof data?.error === 'string' ? data.error : 'Something went wrong. Try again.';
    const error = new Error(message) as ApiError;
    error.code = typeof data?.error === 'string' ? data.error : undefined;
    error.status = response.status;
    throw error;
  }
  return data as T;
}

const stop = (event: SyntheticEvent) => {
  event.stopPropagation();
  event.nativeEvent.stopImmediatePropagation();
};

function formatDate(ms: number) {
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

function formatDuration(seconds: number) {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs ? `${mins}m ${secs}s` : `${mins}m`;
}

function scoreTone(percentage: number) {
  return percentage >= 70 ? C.goodPill : percentage >= 50 ? C.warnPill : C.badPill;
}

export default function ExamPage({ model }: { model: ExamModel }) {
  const { activeNotebookId, ready } = useWorkspace();
  const [stage, setStage] = useState<'setup' | 'taking' | 'grading' | 'results'>('setup');
  const [mode, setMode] = useState<'presets' | 'create' | 'adaptive' | 'mistakes'>('presets');

  const [topic, setTopic] = useState('');
  const [material, setMaterial] = useState('');
  const [sourceMode, setSourceMode] = useState<'topic' | 'notes'>('topic');
  const [notebookId, setNotebookId] = useState('');
  const [sourceSelection, setSourceSelection] = useState<{ notebookId: string; ids: string[] }>();
  const scopeId = notebookId || activeNotebookId;
  const sourceIds = sourceSelection?.notebookId === scopeId ? sourceSelection?.ids ?? [] : [];
  const [questionCount, setQuestionCount] = useState(5);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [timeLimitMin, setTimeLimitMin] = useState(15);
  const [types, setTypes] = useState<QuestionType[]>(['mcq', 'short', 'free']);
  const [generating, setGenerating] = useState(false);
  const [setupError, setSetupError] = useState('');
  const [setupErrorCode, setSetupErrorCode] = useState('');

  const [adaptiveCount, setAdaptiveCount] = useState(8);
  const [adaptiveTopic, setAdaptiveTopic] = useState('');
  const [adaptiveTime, setAdaptiveTime] = useState(15);
  const [adaptiveTypes, setAdaptiveTypes] = useState<QuestionType[]>(ADAPTIVE_DEFAULT_TYPES);
  const [adaptiveSource, setAdaptiveSource] = useState<'bank' | 'ai'>('bank');
  const [startingAdaptive, setStartingAdaptive] = useState(false);
  const [adaptiveError, setAdaptiveError] = useState('');
  const [adaptiveErrorCode, setAdaptiveErrorCode] = useState('');

  const [exam, setExam] = useState<Exam | null>(null);
  const [answers, setAnswers] = useState<Record<number, AnswerValue>>({});
  const [flagged, setFlagged] = useState<Record<number, boolean>>({});
  const [index, setIndex] = useState(0);
  const [startedAt, setStartedAt] = useState(0);
  const [endsAt, setEndsAt] = useState(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [takingError, setTakingError] = useState('');
  const [autoSubmit, setAutoSubmit] = useState(false);
  const autoSubmitRef = useRef(false);
  const inFlightRef = useRef(false);
  const sectionWrites = useRef(Promise.resolve());
  const [clock, setClock] = useState(0);
  const activeSection = exam?.sections?.find(section => section.id === exam.questions[index]?.sectionId);

  const [confidenceOn, setConfidenceOn] = useState(false);
  const [confidence, setConfidence] = useState<Record<number, ConfidenceLevel>>({});
  const [hintsShown, setHintsShown] = useState<Record<number, number>>({});
  const [timings, setTimings] = useState<Record<number, number>>({});
  const [questionElapsed, setQuestionElapsed] = useState(0);
  const [printPaper, setPrintPaper] = useState(false);
  const timingsRef = useRef<Record<number, number>>({});
  const activeQuestionRef = useRef<number | null>(null);
  const activeSinceRef = useRef(0);

  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [resultsBusy, setResultsBusy] = useState(false);
  const [resultsError, setResultsError] = useState('');

  const [history, setHistory] = useState<AttemptSummary[]>([]);
  const [historyAnalytics, setHistoryAnalytics] = useState<HistoryAnalytics | null>(null);
  const [historyFocus, setHistoryFocus] = useState<HistoryFocus | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [openingId, setOpeningId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const restoredExamId = useRef<string | null>(null);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const data = await request<{ ok: true; attempts: AttemptSummary[]; analytics?: HistoryAnalytics; focus?: HistoryFocus }>('/exams/history');
      setHistory(Array.isArray(data.attempts) ? data.attempts : []);
      setHistoryAnalytics(data.analytics ?? null);
      setHistoryFocus(data.focus ?? null);
      setHistoryError('');
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Could not load your exam history.');
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
    try {
      if (window.localStorage.getItem(CONFIDENCE_KEY) === '1') setConfidenceOn(true);
    } catch { /* storage unavailable */ }
    try {
      const raw = window.localStorage.getItem(ACTIVE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        exam?: Exam;
        answers?: Record<number, AnswerValue>;
        flagged?: Record<number, boolean>;
        confidence?: Record<number, ConfidenceLevel>;
        hintsShown?: Record<number, number>;
        timings?: Record<number, number>;
        index?: number;
        startedAt?: number;
        endsAt?: number;
      };
      if (!saved?.exam || !Array.isArray(saved.exam.questions) || !saved.exam.questions.length) {
        window.localStorage.removeItem(ACTIVE_KEY);
        return;
      }
      const requestedId = new URLSearchParams(window.location.search).get('exam');
      if (requestedId && requestedId !== saved.exam.id) return;
      restoredExamId.current = saved.exam.id;
      const ends = Number(saved.endsAt) || 0;
      const left = ends ? Math.max(0, Math.ceil((ends - Date.now()) / 1000)) : 0;
      const restoredTimings = saved.timings && typeof saved.timings === 'object' ? saved.timings : {};
      timingsRef.current = { ...restoredTimings };
      setExam(saved.exam);
      setAnswers(saved.answers && typeof saved.answers === 'object' ? saved.answers : {});
      setFlagged(saved.flagged && typeof saved.flagged === 'object' ? saved.flagged : {});
      setConfidence(saved.confidence && typeof saved.confidence === 'object' ? saved.confidence : {});
      setHintsShown(saved.hintsShown && typeof saved.hintsShown === 'object' ? saved.hintsShown : {});
      setTimings({ ...restoredTimings });
      setIndex(Math.min(Math.max(0, Number(saved.index) || 0), saved.exam.questions.length - 1));
      setStartedAt(Number(saved.startedAt) || Date.now());
      setEndsAt(ends);
      setRemainingSec(left);
      autoSubmitRef.current = false;
      setStage('taking');
    } catch {
      try { window.localStorage.removeItem(ACTIVE_KEY); } catch { /* storage unavailable */ }
    }
  }, [loadHistory]);

  useEffect(() => {
    if (stage !== 'taking' || !exam) return;
    try {
      window.localStorage.setItem(ACTIVE_KEY, JSON.stringify({ exam, answers, flagged, confidence, hintsShown, timings, index, startedAt, endsAt }));
    } catch { /* storage unavailable */ }
  }, [stage, exam, answers, flagged, confidence, hintsShown, timings, index, startedAt, endsAt]);

  useEffect(() => {
    const scroller = document.querySelector('.page-scroll');
    if (scroller) scroller.scrollTop = 0;
  }, [stage, index]);

  const flushQuestionTime = useCallback(() => {
    const id = activeQuestionRef.current;
    const since = activeSinceRef.current;
    if (id === null || !since) return;
    const now = Date.now();
    const delta = Math.max(0, (now - since) / 1000);
    activeSinceRef.current = now;
    if (delta <= 0) return;
    const next = { ...timingsRef.current, [id]: Math.round(((timingsRef.current[id] ?? 0) + delta) * 10) / 10 };
    timingsRef.current = next;
    setTimings(next);
  }, []);

  const finishExam = useCallback(async (auto: boolean) => {
    if (!exam || inFlightRef.current) return;
    inFlightRef.current = true;
    setSubmitting(true);
    setConfirmSubmit(false);
    setTakingError('');
    flushQuestionTime();
    const finalTimings = { ...timingsRef.current };
    setStage('grading');
    setAutoSubmit(auto);
    try {
      await sectionWrites.current;
      const durationSec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      const data = await request<{ ok: true; attempt: Attempt }>(`/exams/${exam.id}/submit`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ answers, durationSec, autoSubmitted: auto, confidence, timings: finalTimings })
      });
      activeQuestionRef.current = null;
      activeSinceRef.current = 0;
      setAttempt(data.attempt);
      setResultsError('');
      setStage('results');
      try { window.localStorage.removeItem(ACTIVE_KEY); } catch { /* storage unavailable */ }
      const url = new URL(window.location.href);
      if (url.searchParams.has('exam')) {
        url.searchParams.delete('exam');
        window.history.replaceState(null, '', url);
      }
      void loadHistory();
    } catch (err) {
      setStage('taking');
      setTakingError(err instanceof Error ? err.message : 'Could not submit the exam. Try again.');
      setRemainingSec(endsAt ? Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)) : 0);
      if (activeQuestionRef.current !== null) activeSinceRef.current = Date.now();
      if (!auto) autoSubmitRef.current = false;
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }, [exam, startedAt, answers, endsAt, confidence, flushQuestionTime, loadHistory]);

  useEffect(() => {
    if (stage !== 'taking' || !exam) {
      if (stage !== 'grading') {
        activeQuestionRef.current = null;
        activeSinceRef.current = 0;
      }
      return;
    }
    const id = exam.questions[index]?.id ?? null;
    if (id === activeQuestionRef.current) return;
    flushQuestionTime();
    activeQuestionRef.current = id;
    activeSinceRef.current = id !== null ? Date.now() : 0;
    setQuestionElapsed(id !== null ? Math.round(timingsRef.current[id] ?? 0) : 0);
  }, [stage, exam, index, flushQuestionTime]);

  useEffect(() => {
    if (stage !== 'taking' || !exam) return;
    const tick = () => {
      const id = activeQuestionRef.current;
      if (id === null) {
        setQuestionElapsed(0);
        return;
      }
      const base = timingsRef.current[id] ?? 0;
      const live = activeSinceRef.current ? Math.max(0, (Date.now() - activeSinceRef.current) / 1000) : 0;
      setQuestionElapsed(Math.round((base + live) * 10) / 10);
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [stage, exam]);

  useEffect(() => {
    if (stage !== 'taking' || !exam) return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushQuestionTime();
        activeSinceRef.current = 0;
      } else if (activeQuestionRef.current !== null && !activeSinceRef.current) {
        activeSinceRef.current = Date.now();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [stage, exam, flushQuestionTime]);

  useEffect(() => {
    if (stage !== 'taking' || !exam || (!endsAt && !exam.sections?.length)) return;
    const tick = () => {
      const now = Date.now();
      setClock(now);
      setRemainingSec(endsAt ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : 0);
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [stage, exam, endsAt]);

  useEffect(() => {
    if (stage !== 'taking' || !exam || endsAt <= 0 || inFlightRef.current) return;
    if (remainingSec > 0 || Date.now() < endsAt - 800) return;
    if (autoSubmitRef.current) return;
    autoSubmitRef.current = true;
    void finishExam(true);
  }, [stage, exam, endsAt, remainingSec, finishExam]);

  const beginExam = useCallback((data: Exam) => {
    const started = data.startedAt ?? Date.now();
    const ends = data.timeLimitSec > 0 && (!data.sections?.length || data.startedAt) ? started + data.timeLimitSec * 1000 : 0;
    timingsRef.current = {};
    activeQuestionRef.current = null;
    activeSinceRef.current = 0;
    setExam(data);
    setAnswers({});
    setFlagged({});
    setConfidence({});
    setHintsShown({});
    setTimings({});
    setQuestionElapsed(0);
    setPrintPaper(false);
    setIndex(0);
    setStartedAt(started);
    setEndsAt(ends);
    setRemainingSec(data.timeLimitSec);
    setConfirmSubmit(false);
    setTakingError('');
    setResultsError('');
    autoSubmitRef.current = false;
    inFlightRef.current = false;
    setStage('taking');
  }, []);

  useEffect(() => {
    if (!ready) return;
    const id = new URLSearchParams(window.location.search).get('exam');
    if (!id || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) return;
    if (restoredExamId.current === id) return;
    const controller = new AbortController();
    void request<{ ok: true; exam: Exam }>(`/exams/${id}`, { signal: controller.signal }).then(({ exam }) => {
      if (!controller.signal.aborted) beginExam(exam);
    }).catch(error => {
      if (!controller.signal.aborted) {
        setMode('create');
        setSetupError(error.message);
      }
    });
    return () => controller.abort();
  }, [beginExam, ready]);

  const examId = exam?.id;
  const sectionId = activeSection?.id;
  const sectionStarted = activeSection?.startedAt;
  const sectionLocked = activeSection?.locked;
  const timeLimit = exam?.timeLimitSec ?? 0;
  useEffect(() => {
    if (stage !== 'taking' || !examId || !sectionId || sectionStarted || sectionLocked) return;
    let ignore = false;
    void request<{ ok: true; section: ExamSectionPublic }>(`/exams/${examId}/sections/${encodeURIComponent(sectionId)}`, { method: 'POST' })
      .then(({ section }) => {
        if (ignore) return;
        setExam(current => current?.id === examId ? { ...current, sections: current.sections?.map(item => item.id === section.id ? section : item) } : current);
        if (section.startedAt) {
          setStartedAt(current => Math.min(current, section.startedAt!));
          if (timeLimit) setEndsAt(current => current || section.startedAt! + timeLimit * 1000);
        }
      }, error => { if (!ignore) setTakingError(error.message); });
    return () => { ignore = true; };
  }, [stage, examId, sectionId, sectionStarted, sectionLocked, timeLimit]);

  const changeAnswer = (id: number, value: AnswerValue | undefined) => {
    if (!exam) return;
    const section = exam.sections?.find(item => item.questionIds.includes(id));
    if (section && (!section.startedAt || section.locked || (section.deadline !== null && section.deadline <= Date.now()))) return;
    setAnswers(current => {
      const next = { ...current };
      if (value === undefined) delete next[id];
      else next[id] = value;
      return next;
    });
    if (section) {
      sectionWrites.current = sectionWrites.current.then(async () => {
        await request(`/exams/${exam.id}/sections/${encodeURIComponent(section.id)}`, {
          method: 'PUT', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ answers: { [id]: value ?? '' } }),
        });
      }).catch(error => setTakingError(error.message));
    }
  };

  const toggleConfidence = () => {
    setConfidenceOn(current => {
      const next = !current;
      try { window.localStorage.setItem(CONFIDENCE_KEY, next ? '1' : '0'); } catch { /* storage unavailable */ }
      return next;
    });
  };

  const changeConfidence = (id: number, level: ConfidenceLevel | undefined) => {
    setConfidence(current => {
      const next = { ...current };
      if (level === undefined) delete next[id];
      else next[id] = level;
      return next;
    });
  };

  const revealHint = (id: number) => {
    if (!exam) return;
    const question = exam.questions.find(item => item.id === id);
    const total = question?.hints?.length ?? 0;
    if (!total) return;
    setHintsShown(current => ({ ...current, [id]: Math.min(total, (current[id] ?? 0) + 1) }));
  };

  const startAdaptive = async (event?: FormEvent) => {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
      event.nativeEvent.stopImmediatePropagation();
    }
    if (startingAdaptive) return;
    setAdaptiveError('');
    setAdaptiveErrorCode('');
    const count = Math.min(20, Math.max(1, Math.round(Number(adaptiveCount) || 8)));
    setAdaptiveCount(count);
    const payload: Record<string, unknown> = {
      questionCount: count,
      topic: adaptiveTopic.trim(),
      timeLimitMin: adaptiveTime,
      source: adaptiveSource,
      types: adaptiveTypes.length ? adaptiveTypes : ['mcq']
    };
    if (adaptiveSource === 'ai') {
      if (scopeId) payload.notebookId = scopeId;
      if (sourceIds.length) payload.sourceIds = sourceIds;
    }
    setStartingAdaptive(true);
    try {
      const data = await request<{ ok: true; exam: Exam }>('/exams/adaptive', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      beginExam(data.exam);
    } catch (err) {
      const apiError = err as ApiError;
      setAdaptiveErrorCode(apiError.code || '');
      setAdaptiveError(apiError.message || 'Could not start the adaptive exam.');
    } finally {
      setStartingAdaptive(false);
    }
  };

  const generate = async (event?: FormEvent) => {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
      event.nativeEvent.stopImmediatePropagation();
    }
    if (generating) return;
    setSetupError('');
    setSetupErrorCode('');
    const trimmedTopic = topic.trim();
    const trimmedMaterial = material.trim();
    if (sourceMode === 'topic' && trimmedTopic.length < 2 && !sourceIds.length) {
      setSetupError('Enter a topic for this exam.');
      return;
    }
    if (sourceMode === 'notes' && trimmedMaterial.length < 10 && trimmedTopic.length < 2 && !sourceIds.length) {
      setSetupError('Paste some notes or add a topic.');
      return;
    }
    if (!types.length) {
      setSetupError('Select at least one question type.');
      return;
    }
    const count = Math.min(20, Math.max(1, Math.round(Number(questionCount) || 5)));
    setQuestionCount(count);
    const payload: Record<string, unknown> = {
      topic: trimmedTopic,
      questionCount: count,
      difficulty,
      timeLimitMin,
      types,
      ...(scopeId ? { notebookId: scopeId } : {}),
      ...(sourceIds.length ? { sourceIds } : {})
    };
    if (sourceMode === 'notes') payload.material = trimmedMaterial;
    setGenerating(true);
    try {
      const data = await request<{ ok: true; exam: Exam }>('/exams/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      beginExam(data.exam);
    } catch (err) {
      const apiError = err as ApiError;
      setSetupError(apiError.message || 'Could not generate the exam. Try again.');
      setSetupErrorCode(apiError.code || '');
    } finally {
      setGenerating(false);
    }
  };

  const toggleType = (value: QuestionType) => {
    setTypes(current => {
      if (current.includes(value)) {
        if (current.length === 1) return current;
        return current.filter(item => item !== value);
      }
      return [...current, value];
    });
  };

  const toggleAdaptiveType = (value: QuestionType) => {
    setAdaptiveTypes(current => {
      if (current.includes(value)) {
        if (current.length === 1) return current;
        return current.filter(item => item !== value);
      }
      return [...current, value];
    });
  };

  const openAttempt = async (id: string) => {
    if (openingId) return;
    setOpeningId(id);
    setHistoryError('');
    try {
      const data = await request<{ ok: true; attempt: Attempt }>(`/exams/attempts/${id}`);
      setAttempt(data.attempt);
      setResultsError('');
      setStage('results');
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Could not open that attempt.');
    } finally {
      setOpeningId('');
    }
  };

  const retryExam = async (examId: string) => {
    if (resultsBusy) return;
    setResultsBusy(true);
    setResultsError('');
    try {
      const data = await request<{ ok: true; exam: Exam }>(`/exams/${examId}`);
      setAttempt(null);
      beginExam(data.exam);
    } catch (err) {
      setResultsError(err instanceof Error ? err.message : 'Could not reload this exam.');
    } finally {
      setResultsBusy(false);
    }
  };

  const deleteAttempt = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    setHistoryError('');
    setResultsError('');
    try {
      await request<{ ok: true }>(`/exams/attempts/${id}`, { method: 'DELETE' });
      setHistory(current => current.filter(item => item.id !== id));
      if (attempt?.id === id) {
        setAttempt(null);
        setStage('setup');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not delete this attempt.';
      if (stage === 'results') setResultsError(message);
      else setHistoryError(message);
    } finally {
      setDeletingId('');
    }
  };

  const newExam = () => {
    setAttempt(null);
    setResultsError('');
    setStage('setup');
    void loadHistory();
  };

  const selectSourceMode = (mode: 'topic' | 'notes') => {
    setSourceMode(mode);
    setSetupError('');
    setSetupErrorCode('');
  };

  const providerProblem = ['no_provider', 'provider_auth', 'provider_rate_limit', 'provider_unreachable', 'generation_failed'].includes(setupErrorCode);

  const header = {
    setup: {
      title: 'ExamLab',
      description: 'Create a timed exam, review your saved mistakes, and start focused revision.'
    },
    taking: {
      title: 'ExamLab',
      description: 'Your answers are saved locally as you go — reload the page and pick up where you left off.'
    },
    grading: {
      title: 'ExamLab',
      description: 'Grading your answers and saving the result.'
    },
    results: {
      title: 'ExamLab',
      description: 'Your score, explanations and focus areas.'
    }
  }[stage];

  const historyChartPoints = [...history].reverse().map(item => ({
    label: `${item.title} (${formatDate(item.submittedAt)})`,
    shortLabel: formatDate(item.submittedAt),
    value: Math.max(0, Math.min(100, Math.round(item.percentage))),
    detail: item.topic || 'General',
  }));

  return (
    <ToolPage accent="rose" icon={<Icon name="evaluator" size={20} />} back={model.back} title={header.title} description={header.description}>
      <style>{`
        .examlab-card, .examlab-hud, .examlab-review, .examlab-adaptive-summary, .examlab-hint-panel, .examlab-analytics-card {
          background: transparent !important;
          border: 0 !important;
          border-top: 1px solid #252525 !important;
          border-radius: 0 !important;
          box-shadow: none !important;
        }
        .examlab-review { border-left: 2px solid var(--pl-accent) !important; padding: 14px 0 0 !important; }
        .examlab-segment-active, .examlab-chip-active { background: var(--pl-accent) !important; color: #060606 !important; box-shadow: none !important; border-color: transparent !important; }
        .examlab-chip-active { color: #060606 !important; }
        .examlab-btn-primary { background: var(--pl-accent) !important; border-color: transparent !important; color: #060606 !important; }
        .examlab-btn:hover { border-color: color-mix(in srgb, var(--pl-accent) 45%, #252525) !important; }
        .examlab-input:focus, .examlab-textarea:focus, .examlab-select:focus { border-color: color-mix(in srgb, var(--pl-accent) 58%, #2a2a2a) !important; box-shadow: 0 0 0 3px color-mix(in srgb, var(--pl-accent) 14%, transparent) !important; }
        .examlab-timer { border-color: color-mix(in srgb, var(--pl-accent) 35%, #252525) !important; color: var(--pl-accent) !important; }
        .examlab-score-badge { border-color: color-mix(in srgb, var(--pl-accent) 32%, #252525) !important; color: var(--pl-accent) !important; }
        .examlab-error { border-color: #3a2327 !important; border-left: 2px solid #fb7185 !important; background: #0a0506 !important; color: #e5b3ac !important; }
        .examlab-notice { border-color: #252525 !important; background: #050506 !important; }
      `}</style>
      {stage === 'setup' && (
        <div className={C.wrap}>
          <div className={C.segmentGroup} role="group" aria-label="ExamLab mode">
            <button type="button" className={`${C.segment} ${mode === 'presets' ? C.segmentActive : ''}`} aria-pressed={mode === 'presets'} disabled={generating || startingAdaptive} data-exam-mode="presets" onClick={() => setMode('presets')}>Presets</button>
            <button type="button" className={`${C.segment} ${mode === 'create' ? C.segmentActive : ''}`} aria-pressed={mode === 'create'} data-exam-mode="create" onClick={() => setMode('create')}>Create</button>
            <button type="button" className={`${C.segment} ${mode === 'adaptive' ? C.segmentActive : ''}`} aria-pressed={mode === 'adaptive'} disabled={generating || startingAdaptive} data-exam-mode="adaptive" onClick={() => setMode('adaptive')}>Adaptive</button>
            <button type="button" className={`${C.segment} ${mode === 'mistakes' ? C.segmentActive : ''}`} aria-pressed={mode === 'mistakes'} disabled={generating || startingAdaptive} data-exam-mode="mistakes" onClick={() => setMode('mistakes')}>Mistakes</button>
          </div>
          {mode === 'presets' ? <PresetBrowser onStart={beginExam} onOpenModels={model.openModels} /> : mode === 'adaptive' ? (
            <AdaptivePanel
              focus={historyFocus}
              count={adaptiveCount}
              onCount={setAdaptiveCount}
              topic={adaptiveTopic}
              onTopic={setAdaptiveTopic}
              timeLimitMin={adaptiveTime}
              onTimeLimit={setAdaptiveTime}
              types={adaptiveTypes}
              onToggleType={toggleAdaptiveType}
              source={adaptiveSource}
              onSource={source => {
                setAdaptiveSource(source);
                setAdaptiveError('');
                setAdaptiveErrorCode('');
              }}
              busy={startingAdaptive}
              error={adaptiveError}
              errorCode={adaptiveErrorCode}
              onSubmit={startAdaptive}
              onOpenModels={model.openModels}
              notebookId={scopeId}
              onNotebookChange={setNotebookId}
              sourceIds={sourceIds}
              onSourcesChange={ids => setSourceSelection({ notebookId: scopeId, ids })}
            />
          ) : mode === 'mistakes' ? <MistakeNotebook onStart={beginExam} onOpenModels={model.openModels} /> : <form className={C.card} onSubmit={generate}>
            <p className={C.eyebrow}>New exam</p>
            <h2 className={C.heading}>Build your exam</h2>
            <p className={C.sub}>
              Pick a topic or ground the questions in your notes and uploaded sources. Choose the mix,
              difficulty and timer, then sit the exam.
            </p>

            <div className={`${C.column} [&:where(*,#tw-sheet-practice)]:[margin-top:18px]`}>
              <div className={C.field}>
                <label className={C.label} htmlFor="exam-topic">Topic or exam title</label>
                <input
                  id="exam-topic"
                  name="topic"
                  type="text"
                  className={C.input}
                  value={topic}
                  maxLength={400}
                  placeholder="e.g. Chemical bonding, Photosynthesis, World War II…"
                  autoComplete="off"
                  onChange={event => {
                    event.stopPropagation();
                    event.nativeEvent.stopImmediatePropagation();
                    setTopic(event.target.value);
                  }}
                />
              </div>

              <div className={C.field}>
                <span className={C.label}>Ground it in</span>
                <div className={C.segmentGroup} role="group" aria-label="Exam material source">
                  {(['topic', 'notes'] as const).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      className={`${C.segment} ${sourceMode === mode ? C.segmentActive : ''}`}
                      aria-pressed={sourceMode === mode}
                      onClick={event => {
                        stop(event);
                        selectSourceMode(mode);
                      }}
                    >
                      {mode === 'topic' ? 'Topic' : 'My notes'}
                    </button>
                  ))}
                </div>
              </div>

              {sourceMode === 'notes' && (
                <div className={C.field}>
                  <label className={C.label} htmlFor="exam-notes">Notes or study material</label>
                  <textarea
                    id="exam-notes"
                    name="material"
                    className={C.textarea}
                    rows={6}
                    maxLength={20000}
                    value={material}
                    placeholder="Paste a chapter summary, lecture notes, or key concepts…"
                    onChange={event => {
                      event.stopPropagation();
                      event.nativeEvent.stopImmediatePropagation();
                      setMaterial(event.target.value);
                    }}
                  />
                  <span className={C.muted}>Questions will be grounded in this text. Up to 20,000 characters.</span>
                </div>
              )}

              <SourcePicker compact notebookId={scopeId} onNotebookChange={setNotebookId}
                selectedSourceIds={sourceIds} onSourcesChange={ids => setSourceSelection({ notebookId: scopeId, ids })}
                disabled={generating} />

              <div className={C.grid2}>
                <div className={C.field}>
                  <label className={C.label} htmlFor="exam-count">Questions</label>
                  <input
                    id="exam-count"
                    name="questionCount"
                    type="number"
                    min={1}
                    max={20}
                    step={1}
                    className={C.input}
                    value={questionCount}
                    onChange={event => {
                      event.stopPropagation();
                      event.nativeEvent.stopImmediatePropagation();
                      const value = Number(event.target.value);
                      setQuestionCount(Number.isFinite(value) ? Math.min(20, Math.max(1, Math.round(value))) : 5);
                    }}
                  />
                  <span className={C.muted}>Between 1 and 20 questions.</span>
                </div>
                <div className={C.field}>
                  <label className={C.label} htmlFor="exam-time">Time limit</label>
                  <select
                    id="exam-time"
                    name="timeLimitMin"
                    className={C.select}
                    value={timeLimitMin}
                    onChange={event => {
                      event.stopPropagation();
                      event.nativeEvent.stopImmediatePropagation();
                      setTimeLimitMin(Number(event.target.value));
                    }}
                  >
                    {TIME_OPTIONS.map(value => (
                      <option key={value} value={value}>{value === 0 ? 'Untimed' : `${value} minutes`}</option>
                    ))}
                  </select>
                  <span className={C.muted}>{timeLimitMin === 0 ? 'No countdown; submit whenever you are ready.' : 'Auto-submits when the timer ends.'}</span>
                </div>
                <div className={C.field}>
                  <span className={C.label}>Difficulty</span>
                  <div className={C.segmentGroup} role="group" aria-label="Difficulty">
                    {DIFFICULTIES.map(item => (
                      <button
                        key={item.value}
                        type="button"
                        className={`${C.segment} ${difficulty === item.value ? C.segmentActive : ''}`}
                        aria-pressed={difficulty === item.value}
                        onClick={event => {
                          stop(event);
                          setDifficulty(item.value);
                        }}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className={C.field}>
                  <span className={C.label}>Question types</span>
                  <div className={C.row} role="group" aria-label="Question types">
                    {TYPE_OPTIONS.map(item => {
                      const active = types.includes(item.value);
                      return (
                        <button
                          key={item.value}
                          type="button"
                          className={`${C.chip} ${active ? C.chipActive : ''}`}
                          aria-pressed={active}
                          onClick={event => {
                            stop(event);
                            toggleType(item.value);
                          }}
                        >
                          {active ? <Icon name="check" size={13} /> : <Icon name="plus" size={13} />}
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <span className={C.muted}>Open answers are graded against a rubric.</span>
                </div>
              </div>

              {setupError && (
                <div className={C.errorBanner} role="alert">
                  <Icon name="info" size={17} />
                  <div className="[&:where(*,#tw-sheet-practice)]:[display:flex] [&:where(*,#tw-sheet-practice)]:[flex:1] [&:where(*,#tw-sheet-practice)]:[flex-direction:column] [&:where(*,#tw-sheet-practice)]:[gap:8px] [&:where(*,#tw-sheet-practice)]:[min-width:0px]">
                    <span>{setupError}</span>
                    {providerProblem && (
                      <button
                        type="button"
                        className={`${C.btn} ${C.btnSmall} [&:where(*,#tw-sheet-practice)]:[align-self:flex-start]`}
                        onClick={event => {
                          stop(event);
                          model.openModels();
                        }}
                      >
                        Open AI models
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <AiButton
                  variant="solid"
                  loadingLabel={['Drafting questions', 'Writing your exam']}
                  doneLabel="Exam ready"
                  disabled={generating}
                  onClick={() => generate()}
                >
                  Generate exam
                </AiButton>
              </div>
              <p className={`${C.muted} [&:where(*,#tw-sheet-practice)]:[text-align:center]`}>
                {generating ? `Drafting ${questionCount} question${questionCount === 1 ? '' : 's'} with your AI model. This can take a few seconds.` : 'Your exam stays available after a reload, and finished attempts are saved to history.'}
              </p>
            </div>
          </form>}

          {historyAnalytics && historyAnalytics.attempts > 0 && (
            <section className={C.card} aria-labelledby="exam-analytics-title">
              <div className={C.headingRow}>
                <div>
                  <p className={C.eyebrow}>Performance analytics</p>
                  <h2 id="exam-analytics-title" className={C.heading}>Speed, accuracy & calibration across history</h2>
                  <p className={C.sub}>
                    {historyAnalytics.attempts} saved attempt{historyAnalytics.attempts === 1 ? '' : 's'} · {historyAnalytics.questions} question{historyAnalytics.questions === 1 ? '' : 's'} analysed
                    {historyAnalytics.avgSecPerQuestion !== null ? ` · ${formatSeconds(historyAnalytics.avgSecPerQuestion)} per question on average` : ''}
                  </p>
                </div>
                {historyAnalytics.avgSecPerQuestion !== null && (
                  <span className={C.pill}>{formatSeconds(historyAnalytics.avgSecPerQuestion)} / question</span>
                )}
              </div>
              <div className={`[&:where(*,#tw-sheet-practice)]:[display:flex] [&:where(*,#tw-sheet-practice)]:[flex-direction:column] [&:where(*,#tw-sheet-practice)]:[gap:14px] [&:where(*,#tw-sheet-practice)]:[margin-top:16px]`}>
                <PerformancePanels analytics={historyAnalytics} compact />
              </div>
            </section>
          )}

          <section className={C.card} aria-labelledby="exam-history-title">
            <div className={C.headingRow}>
              <div>
                <p className={C.eyebrow}>History</p>
                <h2 id="exam-history-title" className={C.heading}>Recent attempts</h2>
                <p className={C.sub}>Open any attempt to review answers, explanations and focus areas.</p>
              </div>
              <button
                type="button"
                className={`${C.btn} ${C.btnGhost} ${C.btnSmall}`}
                disabled={historyLoading}
                onClick={event => {
                  stop(event);
                  void loadHistory();
                }}
              >
                Refresh
              </button>
            </div>

            {!historyLoading && !historyError && (
              <div style={{ marginTop: 14 }}>
                <DitherChart
                  title="Score trend across attempts"
                  data={historyChartPoints}
                  maxValue={100}
                  valueLabel="Score (%)"
                  formatValue={v => `${Math.round(v)}%`}
                  headline={
                    history.length
                      ? `${Math.round(history.reduce((sum, item) => sum + item.percentage, 0) / history.length)}% avg`
                      : undefined
                  }
                  subline={
                    history.length
                      ? `${history.length} completed attempt${history.length === 1 ? '' : 's'}`
                      : undefined
                  }
                  requireNonZero={false}
                  emptyTitle="No exam history yet"
                  emptyBody="Complete a preset or generated exam and your score progression will plot here."
                />
              </div>
            )}

            <div className={`${C.listStack} [&:where(*,#tw-sheet-practice)]:[margin-top:14px]`}>
              {historyLoading ? (
                <p className={C.muted} role="status">Loading your attempts…</p>
              ) : historyError ? (
                <div className={C.errorBanner} role="alert">
                  <Icon name="info" size={16} />
                  <span>{historyError}</span>
                </div>
              ) : history.length === 0 ? null : (
                history.map(item => (
                  <div key={item.id} className={C.historyRow}>
                    <button
                      type="button"
                      className={C.historyButton}
                      disabled={openingId === item.id}
                      onClick={event => {
                        stop(event);
                        void openAttempt(item.id);
                      }}
                    >
                      <span className={C.historyTitle}>{item.title}</span>
                      <span className={C.muted}>
                        {item.topic || 'General'} · {formatDate(item.submittedAt)} · {formatDuration(item.durationSec)}
                        {item.autoSubmitted ? ' · auto-submitted' : ''}
                        {item.analytics?.avgSecPerQuestion !== null && item.analytics?.avgSecPerQuestion !== undefined
                          ? ` · ${formatSeconds(item.analytics.avgSecPerQuestion)}/q`
                          : ''}
                        {item.analytics?.confidence.enabled
                          ? ` · calibration: ${item.analytics.confidence.highConfidenceMistakes} high-confidence mistake${item.analytics.confidence.highConfidenceMistakes === 1 ? '' : 's'}`
                          : ''}
                      </span>
                    </button>
                    <span className={`${C.scoreBadge} ${scoreTone(item.percentage)}`} aria-label={`Score ${item.percentage}%`}>
                      {item.percentage}%
                    </span>
                    <button
                      type="button"
                      className={`${C.btn} ${C.btnGhost} ${C.btnDanger} ${C.btnSmall} [&:where(*,#tw-sheet-practice)]:[padding:6px_7px]!`}
                      aria-label={`Delete attempt ${item.title}`}
                      title="Delete attempt"
                      disabled={deletingId === item.id}
                      onClick={event => {
                        stop(event);
                        void deleteAttempt(item.id);
                      }}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {stage === 'taking' && exam && (
        <ExamTaking
          exam={clock && exam.sections?.length ? { ...exam, sections: exam.sections.map(section => ({
            ...section, locked: section.locked || (section.deadline !== null && section.deadline <= clock),
          })) } : exam}
          answers={answers}
          flagged={flagged}
          index={index}
          remainingSec={remainingSec}
          submitting={submitting}
          error={takingError}
          confirmSubmit={confirmSubmit}
          onIndex={setIndex}
          onAnswer={changeAnswer}
          onClear={id => changeAnswer(id, undefined)}
          onFlag={id => setFlagged(current => ({ ...current, [id]: !current[id] }))}
          onNext={() => setIndex(current => Math.min(current + 1, exam.questions.length - 1))}
          onPrev={() => setIndex(current => Math.max(current - 1, 0))}
          onRequestSubmit={() => setConfirmSubmit(true)}
          onCancelSubmit={() => setConfirmSubmit(false)}
          onSubmit={() => void finishExam(false)}
          sectionRemainingSec={activeSection?.deadline == null ? null : Math.max(0, Math.ceil((activeSection.deadline - (clock || Date.now())) / 1000))}
          onSelectSection={id => {
            const first = exam.questions.findIndex(question => question.sectionId === id);
            if (first >= 0) setIndex(first);
          }}
          confidenceOn={confidenceOn}
          confidence={confidence}
          onToggleConfidence={toggleConfidence}
          onConfidence={changeConfidence}
          hintsShown={hintsShown}
          onRevealHint={revealHint}
          questionElapsed={questionElapsed}
          onPrintPaper={() => setPrintPaper(true)}
        />
      )}

      {stage === 'grading' && <ExamGrading auto={autoSubmit} />}

      {stage === 'results' && attempt && (
        <ExamResults
          attempt={attempt}
          busy={resultsBusy}
          error={resultsError}
          onNewExam={newExam}
          onRetry={examId => void retryExam(examId)}
          onDelete={id => void deleteAttempt(id)}
        />
      )}

      {printPaper && stage === 'taking' && exam && (
        <PrintSheet
          mode="paper"
          title={exam.title}
          topic={exam.topic}
          timeLimitSec={exam.timeLimitSec}
          questions={print_questions_from_exam(exam)}
          onClose={() => setPrintPaper(false)}
        />
      )}
    </ToolPage>
  );
}
