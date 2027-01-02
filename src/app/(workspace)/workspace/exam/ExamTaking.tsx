'use client';

import type { SyntheticEvent } from 'react';
import { Icon } from '../../_components/Icon';
import { STYLES as C } from './styles';
import { StudyProgress } from '../_study-tool/StudyTool';
import type { AnswerValue, ConfidenceLevel, Exam, QuestionType } from './types';

const TYPE_LABEL: Record<QuestionType, string> = {
  mcq: 'Multiple choice',
  short: 'Short answer',
  free: 'Free response',
  numerical: 'Numerical',
  assertion: 'Assertion-reason'
};

const CONFIDENCE_OPTIONS: { value: ConfidenceLevel; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' }
];

const stop = (event: SyntheticEvent) => {
  event.stopPropagation();
  event.nativeEvent.stopImmediatePropagation();
};

export function formatClock(totalSeconds: number) {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function answeredQuestion(answer: AnswerValue | undefined) {
  return typeof answer === 'number' || (typeof answer === 'string' && answer.trim().length > 0);
}

export function ExamGrading({ auto }: { auto: boolean }) {
  return (
    <div className={C.wrap}>
      <div className={C.card}>
        <div className={C.spinner} role="status" aria-live="polite">
          <span className={C.eyebrow}>{auto ? 'Time is up' : 'Submitting'}</span>
          <div className={C.heading}>Grading your answers…</div>
          <p className={C.sub}>
            Multiple-choice, assertion-reason and numerical answers are scored instantly. Short and
            free-response answers are checked against the rubric.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function ExamTaking({
  exam,
  answers,
  flagged,
  index,
  remainingSec,
  submitting,
  error,
  confirmSubmit,
  onIndex,
  onAnswer,
  onClear,
  onFlag,
  onNext,
  onPrev,
  onRequestSubmit,
  onCancelSubmit,
  onSubmit,
  sectionRemainingSec,
  onSelectSection,
  confidenceOn,
  confidence,
  onToggleConfidence,
  onConfidence,
  hintsShown,
  onRevealHint,
  questionElapsed,
  onPrintPaper
}: {
  exam: Exam;
  answers: Record<number, AnswerValue>;
  flagged: Record<number, boolean>;
  index: number;
  remainingSec: number;
  submitting: boolean;
  error: string;
  confirmSubmit: boolean;
  onIndex: (index: number) => void;
  onAnswer: (id: number, value: AnswerValue) => void;
  onClear: (id: number) => void;
  onFlag: (id: number) => void;
  onNext: () => void;
  onPrev: () => void;
  onRequestSubmit: () => void;
  onCancelSubmit: () => void;
  onSubmit: () => void;
  sectionRemainingSec?: number | null;
  onSelectSection?: (sectionId: string) => void;
  confidenceOn: boolean;
  confidence: Record<number, ConfidenceLevel>;
  onToggleConfidence: () => void;
  onConfidence: (id: number, level: ConfidenceLevel | undefined) => void;
  hintsShown: Record<number, number>;
  onRevealHint: (id: number) => void;
  questionElapsed: number;
  onPrintPaper: () => void;
}) {
  const total = exam.questions.length;
  const totalPoints = exam.questions.reduce((sum, item) => sum + item.points, 0);
  const safeIndex = Math.min(Math.max(index, 0), total - 1);
  const question = exam.questions[safeIndex];
  const answeredCount = exam.questions.filter(item => answeredQuestion(answers[item.id])).length;
  const flaggedCount = exam.questions.filter(item => flagged[item.id]).length;
  const activeSection = question.sectionId && exam.sections
    ? exam.sections.find(sec => sec.id === question.sectionId) ?? null
    : null;
  const sectionLocked = Boolean(activeSection?.locked);
  const canAnswer = !activeSection || (!!activeSection.startedAt && !sectionLocked);
  const sectionTimed = Boolean(activeSection?.durationSec && activeSection.durationSec > 0 && activeSection.deadline);
  const timed = exam.timeLimitSec > 0;
  const displayedSec = sectionTimed && typeof sectionRemainingSec === 'number' ? sectionRemainingSec : remainingSec;
  const showTimer = timed || sectionTimed;
  const warning = showTimer && displayedSec <= 60;
  const isLast = safeIndex === total - 1;
  const current = answers[question.id];
  const unanswered = total - answeredCount;
  const hints = question.hints ?? [];
  const revealed = Math.min(hintsShown[question.id] ?? 0, hints.length);
  const difficultyLabel = !exam.difficulty
    ? 'Topics covered'
    : exam.difficulty === 'adaptive'
      ? 'Adaptive difficulty'
      : exam.difficulty[0].toUpperCase() + exam.difficulty.slice(1) + ' difficulty';

  return (
    <div className="exam-taking-layout">
      <aside className={C.hud} aria-label="Exam controls">
        <div className={C.hudTop}>
          <div>
            <p className={C.eyebrow}>Exam in progress</p>
            <h2 className={C.hudTitle}>{exam.title}</h2>
            <p className={C.sub}>
              {total} question{total === 1 ? '' : 's'} · {totalPoints} pt{totalPoints === 1 ? '' : 's'} ·{' '}
              {difficultyLabel}
            </p>
          </div>
          <div className={C.row}>
            <span className={`${C.timer} ${warning ? C.timerWarn : ''}`} role="timer" aria-label={showTimer ? `Time remaining ${formatClock(displayedSec)}` : 'No time limit'}>
              <Icon name="clock" size={16} />
              {showTimer ? formatClock(displayedSec) : 'Untimed'}
            </span>
            <button
              type="button"
              className={`${C.btn} ${C.btnSmall}`}
              onClick={event => {
                stop(event);
                onRequestSubmit();
              }}
              disabled={submitting}
            >
              Submit
            </button>
          </div>
        </div>
        <StudyProgress count={answeredCount} label="Questions answered" states={exam.questions.map((item, itemIndex) =>
          itemIndex === safeIndex && !answeredQuestion(answers[item.id]) ? 'active' : answeredQuestion(answers[item.id]) ? 'done' : 'waiting')} />
        <div className="exam-question-index">
          <span className={C.muted}>
            {answeredCount} of {total} answered{flaggedCount ? ` · ${flaggedCount} flagged` : ''}
          </span>
          <div className={C.row}>
            <button
              type="button"
              className={`${C.chip} ${confidenceOn ? C.chipActive : ''}`}
              aria-pressed={confidenceOn}
              onClick={event => {
                stop(event);
                onToggleConfidence();
              }}
            >
              <Icon name="focus" size={13} />
              <span>Confidence check: {confidenceOn ? 'On' : 'Off'}</span>
            </button>
            <button
              type="button"
              className={C.chip}
              onClick={event => {
                stop(event);
                onPrintPaper();
              }}
            >
              <Icon name="file" size={13} />
              <span>Print question paper</span>
            </button>
          </div>
        </div>
        <div className={C.flexBetween}>
          <div className={C.row}>
            {exam.adaptive ? (
              <>
                <span className={C.pill}>Adaptive · start {exam.adaptive.startDifficulty}</span>
                {exam.adaptive.targetConcepts.slice(0, 4).map(concept => (
                  <span key={concept} className={`${C.pill} ${C.pillType}`}>{concept}</span>
                ))}
              </>
            ) : <span className={C.muted} />}
          </div>
          <div className={C.navGrid} role="group" aria-label="Jump to question">
            {exam.questions.map((item, itemIndex) => {
              const done = answeredQuestion(answers[item.id]);
              const isCurrent = itemIndex === safeIndex;
              const isFlagged = !!flagged[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`${C.navBtn} ${isCurrent ? C.navBtnCurrent : done ? C.navBtnAnswered : ''}`}
                  aria-label={`Question ${itemIndex + 1}${done ? ', answered' : ''}${isFlagged ? ', flagged' : ''}`}
                  aria-current={isCurrent ? 'step' : undefined}
                  onClick={event => {
                    stop(event);
                    onIndex(itemIndex);
                  }}
                >
                  {itemIndex + 1}
                  {isFlagged && <span className={C.navDot} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
        <p className={C.muted}>Answers are saved locally while you work.</p>
      </aside>

      <div className="exam-answer-sheet">
      {exam.sections && exam.sections.length > 0 && (
        <div className="exam-sections-bar" role="tablist" aria-label="Exam sections">
          {exam.sections.map(sec => {
            const isCurrentSec = activeSection?.id === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                role="tab"
                aria-selected={isCurrentSec}
                className={'sp-pill' + (isCurrentSec ? ' active' : '') + (sec.locked ? ' locked' : '')}
                onClick={event => {
                  stop(event);
                  onSelectSection?.(sec.id);
                }}
              >
                <span>{sec.title}</span>
                {sec.locked && <span className="sp-tag sp-tag-warn">Locked</span>}
              </button>
            );
          })}
        </div>
      )}

      {sectionLocked && (
        <div className={C.errorBanner} role="status">
          <Icon name="info" size={17} />
          <span>Time for “{activeSection?.title}” has expired. Saved answers for this section are locked; you can still answer open sections or submit.</span>
        </div>
      )}

      {error && (
        <div className={C.errorBanner} role="alert">
          <Icon name="info" size={17} />
          <span>{error}</span>
        </div>
      )}

      <div className={C.questionCard}>
        <div className={C.questionTop}>
          <div className={C.row}>
            <span className={C.pill}>Question {safeIndex + 1} of {total}</span>
            <span className={`${C.pill} ${C.pillType}`}>{TYPE_LABEL[question.type]}</span>
            <span className={C.pill}>{question.points} pt{question.points === 1 ? '' : 's'}</span>
            <span className={C.pill} aria-label={`Time on this question: ${Math.max(0, Math.round(questionElapsed))} seconds`}>
              <Icon name="clock" size={12} />
              {Math.max(0, Math.round(questionElapsed))}s
            </span>
          </div>
          <button
            type="button"
            className={`${C.chip} ${flagged[question.id] ? C.chipActive : ''}`}
            aria-pressed={!!flagged[question.id]}
            onClick={event => {
              stop(event);
              onFlag(question.id);
            }}
          >
            <Icon name={flagged[question.id] ? 'bookmarkFill' : 'bookmark'} size={14} />
            <span>{flagged[question.id] ? 'Flagged' : 'Flag for review'}</span>
          </button>
        </div>

        <h3 className={C.questionText}>{question.question}</h3>

        {question.type === 'assertion' && (
          <div className={C.assertionGrid}>
            <div className={C.assertionBlock}>
              <span className={C.answerLabel}>Assertion (A)</span>
              {question.assertion}
            </div>
            <div className={C.assertionBlock}>
              <span className={C.answerLabel}>Reason (R)</span>
              {question.reason}
            </div>
          </div>
        )}

        {question.type === 'mcq' || question.type === 'assertion' ? (
          <div className={C.options} role="radiogroup" aria-label="Answer options">
            {question.options.map((option, optionIndex) => {
              const selected = current === optionIndex;
              return (
                <button
                  key={optionIndex}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={!canAnswer}
                  className={`${C.option} ${selected ? C.optionSelected : ''}`}
                  onClick={event => {
                    stop(event);
                    onAnswer(question.id, optionIndex);
                  }}
                >
                  <span className={`${C.letter} ${selected ? C.letterSelected : ''}`}>{String.fromCharCode(65 + optionIndex)}</span>
                  <span className="exam-flex-1 exam-min-width-0px exam-overflow-wrap-anywhere">{option}</span>
                  {selected && <Icon name="check" size={16} />}
                </button>
              );
            })}
          </div>
        ) : question.type === 'numerical' ? (
          <div className={C.field}>
            <label className={C.label} htmlFor={`exam-answer-${question.id}`}>
              Your answer{question.unit ? ` (include unit: ${question.unit})` : ''}
            </label>
            <input
              id={`exam-answer-${question.id}`}
              name={`exam-answer-${question.id}`}
              type="text"
              inputMode="decimal"
              className={C.input}
              value={typeof current === 'string' ? current : ''}
              maxLength={120}
              placeholder={question.unit ? `e.g. 12.5 ${question.unit}` : 'e.g. 12.5'}
              autoComplete="off"
              disabled={!canAnswer}
              onChange={event => {
                event.stopPropagation();
                event.nativeEvent.stopImmediatePropagation();
                onAnswer(question.id, event.target.value);
              }}
            />
            <span className={C.muted}>
              {question.tolerance !== undefined && question.tolerance > 0 ? `Accepted tolerance ±${question.tolerance}. ` : ''}
              {question.unit ? `Include the unit “${question.unit}”.` : 'Enter a numeric value only.'}
            </span>
          </div>
        ) : question.type === 'short' ? (
          <div className={C.field}>
            <label className={C.label} htmlFor={`exam-answer-${question.id}`}>Your answer</label>
            <input
              id={`exam-answer-${question.id}`}
              name={`exam-answer-${question.id}`}
              type="text"
              className={C.input}
              value={typeof current === 'string' ? current : ''}
              maxLength={2000}
              placeholder="Type a concise answer…"
              autoComplete="off"
              disabled={!canAnswer}
              onChange={event => {
                event.stopPropagation();
                event.nativeEvent.stopImmediatePropagation();
                onAnswer(question.id, event.target.value);
              }}
            />
            <span className={C.muted}>Aim for one or two clear sentences covering the key idea.</span>
          </div>
        ) : (
          <div className={C.field}>
            <label className={C.label} htmlFor={`exam-answer-${question.id}`}>Your answer</label>
            <textarea
              id={`exam-answer-${question.id}`}
              name={`exam-answer-${question.id}`}
              className={C.textarea}
              value={typeof current === 'string' ? current : ''}
              maxLength={4000}
              rows={5}
              placeholder="Write your explanation…"
              disabled={!canAnswer}
              onChange={event => {
                event.stopPropagation();
                event.nativeEvent.stopImmediatePropagation();
                onAnswer(question.id, event.target.value);
              }}
            />
            <span className={C.muted}>
              {typeof current === 'string' && current.trim() ? `${current.trim().split(/\s+/).length} words` : 'Explain your reasoning clearly; partial credit is possible.'}
            </span>
          </div>
        )}

        {confidenceOn && (
          <div className={C.confidenceRow}>
            <span className={C.label}>How confident are you on this question?</span>
            <div className={C.segmentGroup} role="group" aria-label="Confidence level for this question">
              {CONFIDENCE_OPTIONS.map(option => {
                const selected = confidence[question.id] === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    className={`${C.segment} ${selected ? C.segmentActive : ''}`}
                    aria-pressed={selected}
                    disabled={!canAnswer}
                    onClick={event => {
                      stop(event);
                      onConfidence(question.id, selected ? undefined : option.value);
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {hints.length > 0 && (
          <div className={C.hintPanel}>
            <div className={C.flexBetween}>
              <span className={C.label}>Hints</span>
              <span className={C.muted}>{revealed} of {hints.length} revealed</span>
            </div>
            {revealed > 0 && (
              <div className={C.hintList}>
                {hints.slice(0, revealed).map((hint, hintIndex) => (
                  <div key={hintIndex} className={C.hintItem}>
                    <span className={C.hintIndex}>Hint {hintIndex + 1}</span>
                    {hint}
                  </div>
                ))}
              </div>
            )}
            {revealed < hints.length ? (
              <button
                type="button"
                className={`${C.btn} ${C.btnSmall} exam-align-self-flex-start`}
                onClick={event => {
                  stop(event);
                  onRevealHint(question.id);
                }}
              >
                <Icon name="info" size={14} />
                {revealed === 0 ? 'Reveal a hint' : `Reveal hint ${revealed + 1} of ${hints.length}`}
              </button>
            ) : (
              <span className={C.muted}>No more hints for this question.</span>
            )}
          </div>
        )}

        <div className={C.divider} />

        <div className={C.actionsRow}>
          <div className={C.actionsGroup}>
            <button
              type="button"
              className={`${C.btn} ${safeIndex === 0 ? C.btnDisabled : ''}`}
              disabled={safeIndex === 0}
              onClick={event => {
                stop(event);
                onPrev();
              }}
            >
              <Icon name="left" size={15} />
              Previous
            </button>
            {canAnswer && answeredQuestion(current) && (
              <button
                type="button"
                className={`${C.btn} ${C.btnGhost} ${C.btnSmall}`}
                onClick={event => {
                  stop(event);
                  onClear(question.id);
                }}
              >
                Clear answer
              </button>
            )}
          </div>
          <div className={C.actionsGroup}>
            {!isLast ? (
              <button
                type="button"
                className={`${C.btn} ${C.btnPrimary}`}
                onClick={event => {
                  stop(event);
                  onNext();
                }}
              >
                Next
                <Icon name="right" size={15} />
              </button>
            ) : (
              <button
                type="button"
                className={`${C.btn} ${C.btnPrimary}`}
                onClick={event => {
                  stop(event);
                  onRequestSubmit();
                }}
                disabled={submitting}
              >
                Review &amp; submit
                <Icon name="check" size={15} />
              </button>
            )}
          </div>
        </div>
      </div>

      </div>
      {confirmSubmit && (
        <div
          className={C.modalBackdrop}
          role="presentation"
          onClick={event => {
            stop(event);
            if (!submitting) onCancelSubmit();
          }}
        >
          <div
            className={C.modalCard}
            role="dialog"
            aria-modal="true"
            aria-labelledby="exam-submit-title"
            onClick={event => stop(event)}
          >
            <p className={C.eyebrow}>Submit exam</p>
            <h2 id="exam-submit-title" className={C.heading}>Grade this attempt?</h2>
            <p className={C.sub}>
              You answered {answeredCount} of {total} question{total === 1 ? '' : 's'}.
              {unanswered > 0 ? ` ${unanswered} will be marked unanswered.` : ' Every question has an answer.'}
              {flaggedCount > 0 ? ` ${flaggedCount} flagged for review.` : ''}
            </p>
            <p className={C.sub}>
              Your score and answer review are saved to ExamLab history.
            </p>
            <div className={`${C.actionsRow} exam-margin-top-16px`}>
              <button
                type="button"
                className={C.btn}
                onClick={event => {
                  stop(event);
                  if (!submitting) onCancelSubmit();
                }}
                disabled={submitting}
              >
                Keep working
              </button>
              <button
                type="button"
                className={`${C.btn} ${C.btnPrimary}`}
                onClick={event => {
                  stop(event);
                  onSubmit();
                }}
                disabled={submitting}
              >
                {submitting ? 'Grading…' : 'Submit & grade'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
