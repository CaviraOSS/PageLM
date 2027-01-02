'use client';

import { useCallback, useEffect, useMemo, useState, type SyntheticEvent } from 'react';
import { Icon } from '../../_components/Icon';
import SourcePicker from '../../_components/SourcePicker';
import { useSourceScope } from '../../_components/useSourceScope';
import { STYLES as C } from './styles';
import type { Exam, MistakeEntry, MistakeNotebookResponse, QuestionType, Verdict } from './types';

const TYPE_LABEL: Record<QuestionType, string> = {
  mcq: 'Multiple choice',
  short: 'Short answer',
  free: 'Free response',
  numerical: 'Numerical',
  assertion: 'Assertion-reason'
};

const VERDICT_LABEL: Record<Verdict, string> = {
  correct: 'Correct',
  partial: 'Partial credit',
  incorrect: 'Incorrect',
  unanswered: 'Unanswered'
};

const stop = (event: SyntheticEvent) => {
  event.stopPropagation();
  event.nativeEvent.stopImmediatePropagation();
};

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

function formatDate(ms: number) {
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

function verdictTone(verdict: Verdict) {
  if (verdict === 'partial') return C.reviewPartial;
  if (verdict === 'incorrect') return C.reviewWrong;
  if (verdict === 'unanswered') return C.reviewUnanswered;
  return C.reviewCorrect;
}

function verdictPill(verdict: Verdict) {
  if (verdict === 'partial') return `${C.pill} ${C.warnPill}`;
  if (verdict === 'incorrect') return `${C.pill} ${C.badPill}`;
  if (verdict === 'unanswered') return C.pill;
  return `${C.pill} ${C.goodPill}`;
}

function MistakeCard({ mistake }: { mistake: MistakeEntry }) {
  const last = mistake.lastMissed;
  const selectedIndex = typeof last.userAnswer === 'number' ? last.userAnswer : -1;
  const missedLabel = `Missed ${mistake.missedCount} of ${mistake.attemptsSeen} attempt${mistake.attemptsSeen === 1 ? '' : 's'}`;
  return (
    <article className={`${C.reviewCard} ${verdictTone(last.verdict)}`} data-mistake-key={mistake.key}>
      <div className={C.reviewHead}>
        <div className={C.row}>
          <span className={C.pill}>{mistake.concept}</span>
          <span className={`${C.pill} ${C.pillType}`}>{TYPE_LABEL[mistake.type]}</span>
          <span className={C.muted}>Last missed {formatDate(mistake.lastMissedAt)}</span>
        </div>
        <div className={C.row}>
          <span className={verdictPill(last.verdict)}>{VERDICT_LABEL[last.verdict]}</span>
          <span className={C.pill}>{missedLabel}</span>
        </div>
      </div>

      <h3 className={C.reviewQuestion}>{mistake.question}</h3>

      {mistake.type === 'assertion' && (
        <div className={C.assertionGrid}>
          <div className={C.assertionBlock}>
            <span className={C.answerLabel}>Assertion (A)</span>
            {mistake.assertion}
          </div>
          <div className={C.assertionBlock}>
            <span className={C.answerLabel}>Reason (R)</span>
            {mistake.reason}
          </div>
        </div>
      )}

      {mistake.type === 'mcq' || mistake.type === 'assertion' ? (
        <div className={C.options}>
          {mistake.options.map((option, optionIndex) => {
            const isCorrect = optionIndex === mistake.correctIndex;
            const isPicked = optionIndex === selectedIndex;
            const wrongPick = isPicked && !isCorrect;
            return (
              <div key={optionIndex} className={`${C.option} ${isCorrect ? C.optionCorrect : wrongPick ? C.optionWrong : ''}`}>
                <span className={`${C.letter} ${isCorrect ? C.letterSelected : ''}`}>
                  {isCorrect || wrongPick ? <Icon name={isCorrect ? 'check' : 'close'} size={15} /> : String.fromCharCode(65 + optionIndex)}
                </span>
                <span className="[&:where(*,#tw-sheet-practice)]:[flex:1] [&:where(*,#tw-sheet-practice)]:[min-width:0px] [&:where(*,#tw-sheet-practice)]:[overflow-wrap:anywhere]">{option}</span>
                {isPicked && <span className={C.srOnly}>{isCorrect ? 'Your last answer, correct' : 'Your last answer, incorrect'}</span>}
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <div className={C.answerBlock}>
            <span className={C.answerLabel}>Your answer on that attempt</span>
            {typeof last.userAnswer === 'string' && last.userAnswer.trim() ? last.userAnswer.trim() : 'No answer submitted.'}
          </div>
          <div className={C.answerBlock}>
            <span className={C.answerLabel}>{mistake.type === 'numerical' ? 'Correct answer' : 'Model answer'}</span>
            {mistake.type === 'numerical'
              ? `${mistake.correctAnswer}${mistake.unit ? ` ${mistake.unit}` : ''}${mistake.tolerance !== undefined && mistake.tolerance > 0 ? ` (±${mistake.tolerance})` : ''}`
              : mistake.correctAnswer}
          </div>
          {last.feedback && last.verdict !== 'unanswered' && (
            <div className={C.answerBlock}>
              <span className={C.answerLabel}>Grader feedback</span>
              {last.feedback}
            </div>
          )}
        </>
      )}

      <div className={C.explanation}>
        <span className={C.answerLabel}>Explanation</span>
        {mistake.explanation}
      </div>
      <span className={C.muted}>
        Last missed in {last.attemptTitle} · {formatDate(last.submittedAt)} · {last.earned} / {last.points} pt{last.points === 1 ? '' : 's'}
      </span>
    </article>
  );
}

export default function MistakeNotebook({
  onStart,
  onOpenModels
}: {
  onStart: (exam: Exam) => void;
  onOpenModels: () => void;
}) {
  const { scope, picker } = useSourceScope();
  const [data, setData] = useState<MistakeNotebookResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [concept, setConcept] = useState('');
  const [starting, setStarting] = useState<'' | 'missed' | 'bank' | 'generate'>('');
  const [startError, setStartError] = useState('');
  const [startErrorCode, setStartErrorCode] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await request<MistakeNotebookResponse>('/exams/mistakes');
      setData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your mistake notebook.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!concept || !data) return;
    if (!data.concepts.some(item => item.concept === concept)) setConcept('');
  }, [concept, data]);

  const activeConcept = data?.concepts.some(item => item.concept === concept) ? concept : '';
  const shown = useMemo(() => {
    if (!data) return [];
    if (!activeConcept) return data.mistakes;
    const wanted = activeConcept.toLowerCase();
    return data.mistakes.filter(item => item.concept.toLowerCase() === wanted);
  }, [activeConcept, data]);

  const retryCount = Math.min(20, shown.length);
  const bankCount = activeConcept
    ? data?.concepts.find(item => item.concept === activeConcept)?.bankQuestionCount ?? 0
    : data?.summary.bankQuestions ?? 0;
  const bankStartCount = Math.min(20, bankCount);
  const isProviderError = ['no_provider', 'provider_auth', 'provider_rate_limit', 'provider_unreachable', 'generation_failed'].includes(startErrorCode);

  const startRevision = async (mode: 'missed' | 'bank' | 'generate') => {
    if (!data || starting) return;
    const concepts = activeConcept ? [activeConcept] : data.concepts.map(item => item.concept);
    if (!concepts.length) return;
    setStarting(mode);
    setStartError('');
    setStartErrorCode('');
    const payload: Record<string, unknown> = { mode, concepts };
    if (mode === 'missed') payload.count = Math.max(1, retryCount);
    if (mode === 'bank') payload.count = Math.max(1, bankStartCount);
    if (mode === 'generate') payload.count = 5;
    if (scope?.notebookId) payload.notebookId = scope.notebookId;
    if (mode === 'generate' && scope?.sourceIds?.length) payload.sourceIds = scope.sourceIds;
    try {
      const response = await request<{ ok: true; exam: Exam }>('/exams/revision', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      onStart(response.exam);
    } catch (err) {
      const apiError = err as ApiError;
      setStartErrorCode(apiError.code || '');
      setStartError(apiError.message || 'Could not start the revision session.');
    } finally {
      setStarting('');
    }
  };

  const hasMistakes = Boolean(data && data.mistakes.length > 0);

  return (
    <div className={C.wrap} data-mistake-notebook="">
      <div className={C.card}>
        <div className={C.headingRow}>
          <div>
            <p className={C.eyebrow}>Mistake notebook</p>
            <h2 className={C.heading}>Review saved mistakes</h2>
            <p className={C.sub}>
              Built only from your submitted attempts. Counts show what was answered incorrectly, partially, or left blank — nothing is predicted.
            </p>
          </div>
          <button
            type="button"
            className={`${C.btn} ${C.btnGhost} ${C.btnSmall}`}
            disabled={loading}
            onClick={event => {
              stop(event);
              void load();
            }}
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <p className={`${C.muted} [&:where(*,#tw-sheet-practice)]:[margin-top:14px]`} role="status">Loading saved mistakes…</p>
        ) : error ? (
          <div className={`${C.errorBanner} [&:where(*,#tw-sheet-practice)]:[margin-top:14px]`} role="alert">
            <Icon name="info" size={16} />
            <div className={C.stack8}>
              <span>{error}</span>
              <button
                type="button"
                className={`${C.btn} ${C.btnSmall} [&:where(*,#tw-sheet-practice)]:[align-self:flex-start]`}
                onClick={event => {
                  stop(event);
                  void load();
                }}
              >
                Retry
              </button>
            </div>
          </div>
        ) : data && !hasMistakes ? (
          <div className={`${C.empty} [&:where(*,#tw-sheet-practice)]:[margin-top:14px]`} data-mistakes-empty="">
            <Icon name="history" size={18} />
            <span>
              {data.summary.attempts === 0
                ? 'No attempts yet. Finish a preset or custom exam and any missed questions will appear here for review.'
                : 'No missed questions in your saved attempts. Every question was answered correctly; future mistakes will appear here.'}
            </span>
          </div>
        ) : data ? (
          <>
            <div className={`${C.statsGrid} [&:where(*,#tw-sheet-practice)]:[margin-top:14px]`}>
              <div className={C.statBox}>
                <span className={C.statLabel}>Missed questions</span>
                <span className={C.statValue}>{data.summary.mistakes}</span>
                <span className={C.muted}>{data.summary.missed} missed occurrence{data.summary.missed === 1 ? '' : 's'}</span>
              </div>
              <div className={C.statBox}>
                <span className={C.statLabel}>Concepts</span>
                <span className={C.statValue}>{data.summary.concepts}</span>
                <span className={C.muted}>Across your saved mistakes</span>
              </div>
              <div className={C.statBox}>
                <span className={C.statLabel}>Attempts with mistakes</span>
                <span className={C.statValue}>{data.summary.missedAttempts}</span>
                <span className={C.muted}>Out of {data.summary.attempts} saved attempt{data.summary.attempts === 1 ? '' : 's'}</span>
              </div>
            </div>
            {data.summary.truncated && (
              <p className={`${C.muted} [&:where(*,#tw-sheet-practice)]:[margin-top:10px]`}>
                Showing the 500 most recently missed questions.
              </p>
            )}
            <div className={`${C.field} [&:where(*,#tw-sheet-practice)]:[margin-top:14px]`}>
              <span className={C.label}>Focus on</span>
              <div className={C.row} role="group" aria-label="Filter mistakes by concept">
                <button
                  type="button"
                  className={`${C.mistakeChip} ${!activeConcept ? C.chipActive : ''}`}
                  aria-pressed={!activeConcept}
                  data-mistake-concept=""
                  onClick={event => {
                    stop(event);
                    setConcept('');
                  }}
                >
                  All concepts ({data.summary.mistakes})
                </button>
                {data.concepts.map(item => {
                  const active = activeConcept === item.concept;
                  return (
                    <button
                      key={item.concept}
                      type="button"
                      className={`${C.mistakeChip} ${active ? C.chipActive : ''}`}
                      aria-pressed={active}
                      data-mistake-concept={item.concept}
                      onClick={event => {
                        stop(event);
                        setConcept(item.concept);
                      }}
                    >
                      <span>{item.concept}</span>
                      <span>({item.missedQuestions})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        ) : null}
      </div>

      {hasMistakes && data && (
        <>
          <div className={C.card}>
            <p className={C.eyebrow}>Focused revision</p>
            <h2 className={C.heading}>{activeConcept ? `Revise ${activeConcept}` : 'Revise all missed concepts'}</h2>
            <p className={C.sub}>
              Starts a new practice exam targeting this selection. Your original attempts and scores are never changed.
            </p>

            <div className={C.revisionGrid}>
              <div className={C.revisionOption}>
                <span className={C.label}>Offline retry</span>
                <button
                  type="button"
                  className={`${C.btn} ${C.btnPrimary} ${C.btnWide} ${starting ? C.btnDisabled : ''}`}
                  disabled={!!starting}
                  data-revision-mode="missed"
                  onClick={event => {
                    stop(event);
                    void startRevision('missed');
                  }}
                >
                  <Icon name="history" size={15} />
                  {starting === 'missed' ? 'Preparing…' : `Retry ${retryCount} missed question${retryCount === 1 ? '' : 's'}`}
                </button>
                <span className={C.muted}>Re-asks the exact questions you missed. Works without an AI provider.</span>
                {shown.length > 20 && <span className={C.muted}>Starts with the 20 most recently missed.</span>}
              </div>

              <div className={C.revisionOption}>
                <span className={C.label}>Local question bank</span>
                <button
                  type="button"
                  className={`${C.btn} ${C.btnWide} ${starting || bankCount === 0 ? C.btnDisabled : ''}`}
                  disabled={!!starting || bankCount === 0}
                  data-revision-mode="bank"
                  onClick={event => {
                    stop(event);
                    void startRevision('bank');
                  }}
                >
                  <Icon name="library" size={15} />
                  {starting === 'bank' ? 'Preparing…' : 'Practice bank questions'}
                </button>
                <span className={C.muted}>
                  {bankCount > 0
                    ? `${bankCount} fresh local-bank question${bankCount === 1 ? '' : 's'} match this focus. Works without an AI provider.`
                    : 'No fresh local-bank questions match this focus yet.'}
                </span>
              </div>

              <div className={C.revisionOption}>
                <span className={C.label}>AI revision</span>
                {data.revision.aiAvailable ? (
                  <>
                    <button
                      type="button"
                      className={`${C.btn} ${C.btnWide} ${starting ? C.btnDisabled : ''}`}
                      disabled={!!starting}
                      data-revision-mode="generate"
                      onClick={event => {
                        stop(event);
                        void startRevision('generate');
                      }}
                    >
                      <Icon name="brain" size={15} />
                      {starting === 'generate' ? 'Generating…' : 'Generate AI revision'}
                    </button>
                    <span className={C.muted}>Writes new questions on this focus using your configured provider.</span>
                  </>
                ) : (
                  <div className={C.stack8} data-ai-revision-unavailable="">
                    <span className={C.muted}>
                      No AI provider is configured. Add a key or local model in Settings → AI models to generate new revision questions.
                    </span>
                    <button
                      type="button"
                      className={`${C.btn} ${C.btnSmall} [&:where(*,#tw-sheet-practice)]:[align-self:flex-start]`}
                      onClick={event => {
                        stop(event);
                        onOpenModels();
                      }}
                    >
                      Open AI models
                    </button>
                  </div>
                )}
              </div>
            </div>

            {data.revision.aiAvailable && (
              <div className={`${C.stack8} [&:where(*,#tw-sheet-practice)]:[margin-top:12px]`}>
                <SourcePicker
                  compact
                  {...picker}
                  disabled={!!starting}
                  label="Ground AI revision in notebook sources"
                />
              </div>
            )}

            {startError && (
              <div className={`${C.errorBanner} [&:where(*,#tw-sheet-practice)]:[margin-top:14px]`} role="alert" data-revision-error="">
                <Icon name="info" size={16} />
                <div className={C.stack8}>
                  <span>{startError}</span>
                  {(isProviderError || startErrorCode === 'no_provider') && (
                    <button
                      type="button"
                      className={`${C.btn} ${C.btnSmall} [&:where(*,#tw-sheet-practice)]:[align-self:flex-start]`}
                      onClick={event => {
                        stop(event);
                        onOpenModels();
                      }}
                    >
                      Open AI models
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className={C.card}>
            <div className={C.headingRow}>
              <div>
                <p className={C.eyebrow}>Saved mistakes</p>
                <h2 className={C.heading}>{activeConcept || 'All missed questions'}</h2>
                <p className={C.sub}>
                  {shown.length} question{shown.length === 1 ? '' : 's'} to review from your submitted attempts.
                </p>
              </div>
              <span className={C.pill}>{shown.length} shown</span>
            </div>
            <div className={`${C.listStack} [&:where(*,#tw-sheet-practice)]:[margin-top:16px]`}>
              {shown.map(mistake => <MistakeCard key={mistake.key} mistake={mistake} />)}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
