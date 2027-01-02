'use client';

import type { FormEvent, SyntheticEvent } from 'react';
import { Icon } from '../../_components/Icon';
import SourcePicker from '../../_components/SourcePicker';
import { STYLES as C } from './styles';
import type { HistoryFocus, QuestionType } from './types';

const TYPE_OPTIONS: { value: QuestionType; label: string }[] = [
  { value: 'mcq', label: 'Multiple choice' },
  { value: 'short', label: 'Short answer' },
  { value: 'free', label: 'Free response' },
  { value: 'numerical', label: 'Numerical' },
  { value: 'assertion', label: 'Assertion-reason' }
];
const TIME_OPTIONS = [0, 5, 10, 15, 20, 30, 45, 60];
const PROVIDER_ERRORS = ['no_provider', 'provider_auth', 'provider_rate_limit', 'provider_unreachable', 'generation_failed'];

const stop = (event: SyntheticEvent) => {
  event.stopPropagation();
  event.nativeEvent.stopImmediatePropagation();
};

export default function AdaptivePanel({
  focus,
  count,
  onCount,
  topic,
  onTopic,
  timeLimitMin,
  onTimeLimit,
  types,
  onToggleType,
  source,
  onSource,
  busy,
  error,
  errorCode,
  onSubmit,
  onOpenModels,
  notebookId,
  onNotebookChange,
  sourceIds,
  onSourcesChange
}: {
  focus: HistoryFocus | null;
  count: number;
  onCount: (value: number) => void;
  topic: string;
  onTopic: (value: string) => void;
  timeLimitMin: number;
  onTimeLimit: (value: number) => void;
  types: QuestionType[];
  onToggleType: (value: QuestionType) => void;
  source: 'bank' | 'ai';
  onSource: (value: 'bank' | 'ai') => void;
  busy: boolean;
  error: string;
  errorCode: string;
  onSubmit: (event?: FormEvent) => void;
  onOpenModels: () => void;
  notebookId: string;
  onNotebookChange: (value: string) => void;
  sourceIds: string[];
  onSourcesChange: (values: string[]) => void;
}) {
  const providerProblem = PROVIDER_ERRORS.includes(errorCode);
  const startLabel = focus?.recommendedDifficulty
    ? focus.recommendedDifficulty[0].toUpperCase() + focus.recommendedDifficulty.slice(1)
    : 'Easy';

  return (
    <form className={C.card} onSubmit={onSubmit} data-adaptive-form="">
      <p className={C.eyebrow}>Adaptive exam</p>
      <h2 className={C.heading}>Practise at the right level</h2>
      <p className={C.sub}>
        Adaptive mode selects target concepts and orders difficulty using your past ExamLab attempts.
        Start offline with the local question bank, or use your AI provider for freshly written questions.
      </p>

      <div className={`${C.column} [&:where(*,#tw-sheet-practice)]:[margin-top:18px]`}>
        <div className={C.adaptiveSummary}>
          <div className={C.row}>
            <span className={`${C.pill} ${C.pillType}`}>
              <Icon name="focus" size={12} />
              {focus?.attempts ? `${focus.attempts} past attempt${focus.attempts === 1 ? '' : 's'} analysed` : 'No past attempts yet'}
            </span>
            {focus?.accuracy !== null && focus?.accuracy !== undefined && (
              <span className={C.pill}>Recent accuracy {Math.round(focus.accuracy)}%</span>
            )}
            <span className={C.pill}>Recommended start: {startLabel}</span>
          </div>
          {focus && focus.weakConcepts.length > 0 ? (
            <div className={C.field}>
              <span className={C.label}>Targeting weak concepts</span>
              <div className={C.row}>
                {focus.weakConcepts.map(concept => (
                  <span key={concept} className={`${C.chip} ${C.chipActive}`}>
                    <Icon name="quiz" size={12} />
                    <span>{concept}</span>
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <p className={C.muted}>
              {focus?.attempts
                ? 'No weak concepts recorded yet. Adaptive mode will ramp difficulty from accessible questions upward.'
                : 'Your first adaptive exam starts with accessible questions and increases difficulty across the set.'}
            </p>
          )}
          <p className={C.muted}>
            Difficulty plan ramps across the questions (for example easy → medium → hard) based on your recent accuracy, and weak concepts are prioritised first.
          </p>
        </div>

        <div className={C.grid2}>
          <div className={C.field}>
            <label className={C.label} htmlFor="adaptive-count">Questions</label>
            <input
              id="adaptive-count"
              name="adaptiveCount"
              type="number"
              min={1}
              max={20}
              step={1}
              className={C.input}
              value={count}
              onChange={event => {
                stop(event);
                const value = Number(event.target.value);
                onCount(Number.isFinite(value) ? Math.min(20, Math.max(1, Math.round(value))) : 8);
              }}
            />
            <span className={C.muted}>Between 1 and 20 questions.</span>
          </div>
          <div className={C.field}>
            <label className={C.label} htmlFor="adaptive-time">Time limit</label>
            <select
              id="adaptive-time"
              name="adaptiveTime"
              className={C.select}
              value={timeLimitMin}
              onChange={event => {
                stop(event);
                onTimeLimit(Number(event.target.value));
              }}
            >
              {TIME_OPTIONS.map(value => (
                <option key={value} value={value}>{value === 0 ? 'Untimed' : `${value} minutes`}</option>
              ))}
            </select>
            <span className={C.muted}>{timeLimitMin === 0 ? 'No countdown; submit whenever you are ready.' : 'Auto-submits when the timer ends.'}</span>
          </div>
        </div>

        <div className={C.field}>
          <span className={C.label}>Adaptive engine</span>
          <div className={C.segmentGroup} role="group" aria-label="Adaptive question source">
            <button
              type="button"
              className={`${C.segment} ${source === 'bank' ? C.segmentActive : ''}`}
              aria-pressed={source === 'bank'}
              disabled={busy}
              onClick={event => {
                stop(event);
                onSource('bank');
              }}
            >
              Local bank · offline
            </button>
            <button
              type="button"
              className={`${C.segment} ${source === 'ai' ? C.segmentActive : ''}`}
              aria-pressed={source === 'ai'}
              disabled={busy}
              onClick={event => {
                stop(event);
                onSource('ai');
              }}
            >
              AI provider
            </button>
          </div>
          <span className={C.muted}>
            {source === 'bank'
              ? 'Selects and orders multiple-choice questions from the 24-exam local bank. Works without any AI credentials.'
              : 'Writes new questions on your weak concepts or chosen topic with the configured provider, ordered from your recommended starting difficulty.'}
          </span>
        </div>

        <div className={C.field}>
          <label className={C.label} htmlFor="adaptive-topic">Topic focus (optional)</label>
          <input
            id="adaptive-topic"
            name="adaptiveTopic"
            type="text"
            className={C.input}
            value={topic}
            maxLength={400}
            placeholder={source === 'bank' ? 'e.g. Algebra — matching bank topics are prioritised' : 'e.g. Chemical bonding — anchors new questions'}
            autoComplete="off"
            disabled={busy}
            onChange={event => {
              stop(event);
              onTopic(event.target.value);
            }}
          />
          <span className={C.muted}>
            {topic.trim()
              ? 'Matching topics get priority while weak concepts still surface first.'
              : 'Leave blank to let your weak concepts from past attempts choose the focus.'}
          </span>
        </div>

        {source === 'ai' && (
          <>
            <div className={C.field}>
              <span className={C.label}>Question types</span>
              <div className={C.row} role="group" aria-label="Adaptive question types">
                {TYPE_OPTIONS.map(item => {
                  const active = types.includes(item.value);
                  return (
                    <button
                      key={item.value}
                      type="button"
                      className={`${C.chip} ${active ? C.chipActive : ''}`}
                      aria-pressed={active}
                      disabled={busy}
                      onClick={event => {
                        stop(event);
                        onToggleType(item.value);
                      }}
                    >
                      {active ? <Icon name="check" size={13} /> : <Icon name="plus" size={13} />}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
              <span className={C.muted}>Includes numerical (tolerance + units), assertion-reason and rubric-graded open questions.</span>
            </div>
            <SourcePicker
              compact
              notebookId={notebookId}
              onNotebookChange={onNotebookChange}
              selectedSourceIds={sourceIds}
              onSourcesChange={onSourcesChange}
              disabled={busy}
            />
          </>
        )}

        {error && (
          <div className={C.errorBanner} role="alert">
            <Icon name="info" size={17} />
            <div className="[&:where(*,#tw-sheet-practice)]:[display:flex] [&:where(*,#tw-sheet-practice)]:[flex:1] [&:where(*,#tw-sheet-practice)]:[flex-direction:column] [&:where(*,#tw-sheet-practice)]:[gap:8px] [&:where(*,#tw-sheet-practice)]:[min-width:0px]">
              <span>{error}</span>
              {providerProblem && (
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

        <button
          type="submit"
          className={`${C.btn} ${C.btnPrimary} ${C.btnWide} ${busy ? C.btnDisabled : ''} [&:where(*,#tw-sheet-practice)]:[min-height:46px] [&:where(*,#tw-sheet-practice)]:[font-size:14px]`}
          disabled={busy}
          data-start-adaptive=""
        >
          <Icon name={busy ? 'clock' : 'quiz'} size={17} />
          {busy ? 'Preparing adaptive exam…' : 'Start adaptive exam'}
        </button>
        <p className={`${C.muted} [&:where(*,#tw-sheet-practice)]:[text-align:center]`}>
          {source === 'bank'
            ? 'Starts instantly offline. One progressive hint per bank question; confidence tracking and per-question timing are available in the exam.'
            : 'New questions include progressive hints. Answer keys always stay hidden until you submit.'}
        </p>
      </div>
    </form>
  );
}
