'use client';

import type { SyntheticEvent } from 'react';
import { Icon } from '../../_components/Icon';
import { STYLES as C } from './styles';
import type { Attempt, GradedItem, QuestionType, Verdict } from './types';

const TYPE_LABEL: Record<QuestionType, string> = {
  mcq: 'Multiple choice',
  short: 'Short answer',
  free: 'Free response'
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

function verdictTone(verdict: Verdict) {
  if (verdict === 'correct') return C.reviewCorrect;
  if (verdict === 'partial') return C.reviewPartial;
  if (verdict === 'incorrect') return C.reviewWrong;
  return C.reviewUnanswered;
}

function verdictPill(verdict: Verdict) {
  if (verdict === 'correct') return `${C.pill} ${C.goodPill}`;
  if (verdict === 'partial') return `${C.pill} ${C.warnPill}`;
  if (verdict === 'incorrect') return `${C.pill} ${C.badPill}`;
  return C.pill;
}

function ReviewItem({ item, index }: { item: GradedItem; index: number }) {
  const selectedIndex = typeof item.userAnswer === 'number' ? item.userAnswer : -1;
  const open = item.type !== 'mcq';
  const gradedLabel = item.gradedBy === 'ai' ? 'AI graded' : item.gradedBy === 'rubric' ? 'Rubric graded' : '';
  return (
    <article className={`${C.reviewCard} ${verdictTone(item.verdict)}`}>
      <div className={C.reviewHead}>
        <div className={C.row}>
          <span className={C.pill}>Question {index + 1}</span>
          <span className={`${C.pill} ${C.pillType}`}>{TYPE_LABEL[item.type]}</span>
          <span className={C.muted}>{item.concept}</span>
        </div>
        <div className={C.row}>
          <span className={verdictPill(item.verdict)}>{VERDICT_LABEL[item.verdict]}</span>
          <span className={C.pill}>{item.earned} / {item.points} pt{item.points === 1 ? '' : 's'}</span>
        </div>
      </div>

      <h3 className={C.reviewQuestion}>{item.question}</h3>

      {item.type === 'mcq' ? (
        <div className={C.options}>
          {item.options.map((option, optionIndex) => {
            const isCorrect = optionIndex === item.correctIndex;
            const isPicked = optionIndex === selectedIndex;
            const wrongPick = isPicked && !isCorrect;
            return (
              <div
                key={optionIndex}
                className={`${C.option} ${isCorrect ? C.optionCorrect : wrongPick ? C.optionWrong : ''}`}
              >
                <span className={`${C.letter} ${isCorrect ? C.letterSelected : ''}`}>
                  {isCorrect || wrongPick ? <Icon name={isCorrect ? 'check' : 'close'} size={15} /> : String.fromCharCode(65 + optionIndex)}
                </span>
                <span className="[&:where(*,#tw-sheet-practice)]:[flex:1] [&:where(*,#tw-sheet-practice)]:[min-width:0px] [&:where(*,#tw-sheet-practice)]:[overflow-wrap:anywhere]">{option}</span>
                {isPicked && <span className={C.srOnly}>{isCorrect ? 'Your answer, correct' : 'Your answer, incorrect'}</span>}
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <div className={C.answerBlock}>
            <span className={C.answerLabel}>Your answer</span>
            {typeof item.userAnswer === 'string' && item.userAnswer.trim() ? item.userAnswer.trim() : 'No answer submitted.'}
          </div>
          <div className={C.answerBlock}>
            <span className={C.answerLabel}>Model answer</span>
            {item.correctAnswer}
          </div>
          {(item.feedback || item.matched.length > 0 || item.missing.length > 0) && (
            <div className={C.answerBlock}>
              <span className={C.answerLabel}>Grader feedback{gradedLabel ? ` · ${gradedLabel}` : ''}</span>
              {item.feedback && (
                <p className="[&:where(*,#tw-sheet-practice)]:[margin:0_0_8px] [&:where(*,#tw-sheet-practice)]:[color:#c3c3c9]">{item.feedback}</p>
              )}
              {(item.matched.length > 0 || item.missing.length > 0) && (
                <div className={C.rubricWrap}>
                  {item.matched.map(point => (
                    <span key={`hit-${point}`} className={`${C.rubricChip} ${C.rubricHit}`}>
                      <Icon name="check" size={12} />
                      {point}
                    </span>
                  ))}
                  {item.missing.map(point => (
                    <span key={`miss-${point}`} className={`${C.rubricChip} ${C.rubricMiss}`}>
                      <Icon name="close" size={12} />
                      {point}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      <div className={C.explanation}>
        <span className={C.answerLabel}>Explanation</span>
        {item.explanation}
      </div>
      {open && item.rubric.length > 0 && item.verdict === 'correct' && (
        <span className={C.muted}>Rubric: {item.rubric.join(' · ')}</span>
      )}
    </article>
  );
}

export default function ExamResults({
  attempt,
  busy,
  error,
  onNewExam,
  onRetry,
  onDelete
}: {
  attempt: Attempt;
  busy?: boolean;
  error?: string;
  onNewExam: () => void;
  onRetry: (examId: string) => void;
  onDelete: (attemptId: string) => void;
}) {
  const pct = Math.max(0, Math.min(100, attempt.percentage));
  const verdict = pct >= 85 ? 'Excellent' : pct >= 70 ? 'Good work' : pct >= 50 ? 'Keep practising' : 'Needs review';
  const pillTone = pct >= 70 ? C.goodPill : pct >= 50 ? C.warnPill : C.badPill;
  const questionCount = attempt.items.length;
  const gradingNote =
    attempt.grading === 'rubric'
      ? 'Short and free-response answers were scored with rubric matching because the AI grader was unavailable.'
      : attempt.grading === 'mixed'
        ? 'Some open answers were scored with rubric matching because the AI grader was unavailable for them.'
        : '';

  return (
    <div className={C.wrap}>
      <div className={C.card}>
        <div className={C.scoreRow}>
          <div>
            <p className={C.eyebrow}>Exam complete</p>
            <h2 className={C.heading}>{attempt.title}</h2>
            <p className={C.sub}>
              {attempt.topic} · {questionCount} question{questionCount === 1 ? '' : 's'} · {formatDate(attempt.submittedAt)} · {formatDuration(attempt.durationSec)}
              {attempt.autoSubmitted ? ' · auto-submitted when time expired' : ''}
            </p>
          </div>
          <div className={C.scoreMeta}>
            <span className={`${C.pill} ${pillTone}`}>{verdict}</span>
            <div className={C.scoreBig}>
              {pct}
              <span className="[&:where(*,#tw-sheet-practice)]:[font-size:20px] [&:where(*,#tw-sheet-practice)]:[font-weight:600] [&:where(*,#tw-sheet-practice)]:[letter-spacing:0] [&:where(*,#tw-sheet-practice)]:[color:#8f8f98]">%</span>
            </div>
            <span className={C.muted}>{attempt.earned} / {attempt.total} points</span>
          </div>
        </div>

        <div className={`${C.progress} [&:where(*,#tw-sheet-practice)]:[margin:16px_0_14px]`}>
          <span className={C.progressFill} style={{ width: `${pct}%` }} />
        </div>

        <div className={C.statsGrid}>
          {attempt.breakdown.map(group => (
            <div key={group.type} className={C.statBox}>
              <span className={C.statLabel}>{TYPE_LABEL[group.type]}</span>
              <span className={C.statValue}>{group.earned} / {group.total} pts</span>
              <span className={C.muted}>{group.count} question{group.count === 1 ? '' : 's'}</span>
            </div>
          ))}
        </div>

        {gradingNote && (
          <p className={`${C.notice} [&:where(*,#tw-sheet-practice)]:[margin:14px_0_0]`}>
            <Icon name="info" size={15} />
            <span>{gradingNote}</span>
          </p>
        )}

        <div className={C.divider + ' [&:where(*,#tw-sheet-practice)]:[margin:18px_0_14px]'} />

        <div>
          <p className={C.label}>Focus areas</p>
          {attempt.weakTopics.length ? (
            <div className={C.focusList}>
              {attempt.weakTopics.map(topic => (
                <div key={topic.concept} className={C.focusItem}>
                  <span>{topic.concept}</span>
                  <span className={C.muted}>
                    missed {topic.missed} of {topic.total} · {Math.round((topic.points - topic.earned) * 10) / 10} pt{Math.round((topic.points - topic.earned) * 10) / 10 === 1 ? '' : 's'} lost
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className={C.sub}>No weak areas this time — every concept scored full points.</p>
          )}
        </div>

        {error && (
          <div className={`${C.errorBanner} [&:where(*,#tw-sheet-practice)]:[margin-top:14px]`} role="alert">
            <Icon name="info" size={16} />
            <span>{error}</span>
          </div>
        )}

        <div className={`${C.actionsRow} [&:where(*,#tw-sheet-practice)]:[margin-top:18px]`}>
          <div className={C.actionsGroup}>
            <button
              type="button"
              className={`${C.btn} ${C.btnPrimary}`}
              disabled={busy}
              onClick={event => {
                stop(event);
                onNewExam();
              }}
            >
              <Icon name="plus" size={15} />
              New exam
            </button>
            <button
              type="button"
              className={C.btn}
              disabled={busy}
              onClick={event => {
                stop(event);
                onRetry(attempt.examId);
              }}
            >
              <Icon name="history" size={15} />
              Retry this exam
            </button>
          </div>
          <button
            type="button"
            className={`${C.btn} ${C.btnGhost} ${C.btnDanger} ${C.btnSmall}`}
            disabled={busy}
            onClick={event => {
              stop(event);
              onDelete(attempt.id);
            }}
          >
            <Icon name="trash" size={14} />
            Delete result
          </button>
        </div>
      </div>

      <div className={C.card}>
        <div className={C.headingRow}>
          <div>
            <p className={C.eyebrow}>Answer review</p>
            <h2 className={C.heading}>What you got right and where to improve</h2>
          </div>
          <span className={C.pill}>{attempt.items.filter(item => item.verdict === 'correct').length} / {attempt.items.length} correct</span>
        </div>
        <div className={`${C.listStack} [&:where(*,#tw-sheet-practice)]:[margin-top:16px]`}>
          {attempt.items.map((item, index) => (
            <ReviewItem key={item.id} item={item} index={index} />
          ))}
        </div>
      </div>
    </div>
  );
}
